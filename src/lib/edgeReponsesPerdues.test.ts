import { beforeAll, describe, expect, it } from 'vitest'
import { CONTRATS, jouerScenario, jugerScenario, type Contexte, type ContratFonction, type Scenario } from '../test/contratsFonctions'
import { prechauffer, sourceDe } from '../test/fonctionsEdge'

// LES RÉPONSES PERDUES DES EDGE FUNCTIONS (relecture adverse du 01/01/2027, lot « edge-reponses ») : un appel sortant sous un délai,
// et une réponse qui ne revient pas dite comme une issue INCONNUE, jamais comme un échec certain (CLAUDE.md, « Une réponse perdue
// n'est pas un échec »). Chaque panne se joue en HTTP sur la vraie source, devant le monde factice du harnais.

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat = (slug: string): ContratFonction => {
  const c = CONTRATS.find((x) => x.slug === slug)
  if (!c) throw new Error(`le contrat de ${slug} manque`)
  return c
}
const scenarioDe = (c: ContratFonction, nom: string): Scenario => {
  const s = c.scenarios.find((x) => x.nom === nom)
  if (!s) throw new Error(`le scénario « ${nom} » manque au contrat de ${c.slug}`)
  return s
}

// ── send-email : l'envoi par Resend sous un délai (edge-send-email-821#1, edge-send-email-1#1) ─────────────────────────────
const SEND = contrat('send-email')
const RESEND_EN_ERREUR = scenarioDe(SEND, 'Resend en erreur interne (500) : 502 qui dit l’issue inconnue, l’envoi noté comme tel au journal (MAIL-ISSUE-Q1)')
const RESEND_SANS_REPONSE: Scenario = {
  ...RESEND_EN_ERREUR,
  nom: 'Resend ne répond pas à l’envoi : l’envoi s’abandonne à son délai, 502 qui dit l’issue inconnue, noté comme tel au journal',
  preparer: (m, voisine) => {
    RESEND_EN_ERREUR.preparer?.(m, voisine)
    m.resend.envoiSansReponse = true
    // Le délai de l'envoi tombe tout de suite : le scénario ne dure pas vingt-cinq secondes.
    m.minuteriesImmediates = true
  },
}

beforeAll(() => { prechauffer(sourceDe('send-email')) })

describe('send-email : Resend qui ne répond pas à l’envoi', () => {
  it('l’envoi part sous un signal, s’abandonne, et l’issue inconnue se note ; la réservation reste comptée', async () => {
    expect(await jugerScenario(SEND, RESEND_SANS_REPONSE, contexte)).toEqual([])
    const { monde, r } = await jouerScenario(SEND, RESEND_SANS_REPONSE, contexte)
    expect(monde.notes.envoiSansDelai).toBeUndefined()
    expect(r.statut).toBe(502)
    expect(monde.journal.filter((e) => e.genre === 'rpc' && e.nom === 'rendre_un_envoi')).toEqual([])
    // Un seul envoi : jamais un second à l'aveugle.
    expect(monde.journal.filter((e) => e.genre === 'resend' && e.operation === 'envoyer')).toHaveLength(1)
  })

  it('le SDK est épinglé à la 6.50, qui passe le signal à son fetch', () => {
    const source = sourceDe('send-email')
    expect(source.match(/npm:resend@[^"\s]*/g)).toEqual(['npm:resend@6.50.0'])
    expect(source).toMatch(/resend\.emails\.send\(\{[\s\S]*?\}, \{ signal \}\)\)/)
  })
})

// ── create-client-access : l'insertion de l'accès d'un compte existant, sa réponse perdue (edge-create-client-access-1#1) ─────
const ACCES = contrat('create-client-access')
const RATTACHE = scenarioDe(ACCES, 'un compte déjà lié au cabinet (le client d’un autre de ses dossiers), rattachement confirmé : repris comme sans confirmation')
// Ce que postgrest-js rend quand son `fetch` lève : un message, aucun code, le statut 0.
const REPONSE_PERDUE = { message: 'TypeError: fetch failed', code: '', status: 0 }
const insertionPerdue = (apresEcriture: boolean): Scenario => ({
  ...RATTACHE,
  nom: `l’insertion de l’accès ${apresEcriture ? 'écrite, ' : ''}sans réponse, pour un compte existant`,
  preparer: (m, voisine) => {
    RATTACHE.preparer?.(m, voisine)
    m.pannes.push({ table: 'memberships', operation: 'insert', erreur: { ...REPONSE_PERDUE }, apresEcriture })
  },
})
const phrase = (r: { json: unknown }) => String((r.json as { error?: unknown } | null)?.error ?? '')

beforeAll(() => { prechauffer(sourceDe('create-client-access')) })

describe('create-client-access : une insertion de l’accès sans réponse', () => {
  it('écrite malgré la réponse perdue : l’accès se relit, s’atteste, et la réponse dit ok — jamais « Rien n’a changé »', async () => {
    const s = insertionPerdue(true)
    expect(await jugerScenario(ACCES, s, contexte)).toEqual([])
    const { monde, r } = await jouerScenario(ACCES, s, contexte)
    expect(r.statut).toBe(200)
    expect((r.json as { ouvertureAttestee?: unknown }).ouvertureAttestee).toBe(true)
    expect(monde.journal.filter((e) => e.genre === 'rpc' && e.nom === 'attester_ouverture_d_acces')).toHaveLength(1)
  })

  it('pas écrite : la relecture ne la trouve pas, et « Rien n’a changé » est vrai', async () => {
    const { monde, r } = await jouerScenario(ACCES, insertionPerdue(false), contexte)
    expect(r.statut).toBe(500)
    expect(phrase(r)).toContain('Rien n\'a changé')
    // La relecture est bien partie (la dernière lecture de `memberships`, après l'insertion).
    const apres = monde.journal.slice(monde.journal.findIndex((e) => e.genre === 'ecriture' && e.table === 'memberships'))
    expect(apres.some((e) => e.genre === 'lecture' && e.table === 'memberships')).toBe(true)
  })

  it('la relecture elle-même en échec : l’issue est dite inconnue, 503, jamais « Rien n’a changé »', async () => {
    const s = insertionPerdue(true)
    // Les lectures de `memberships` d'avant l'insertion, comptées sur le même scénario : la relecture est la suivante.
    const { monde: temoin } = await jouerScenario(ACCES, s, contexte)
    const insertion = temoin.journal.findIndex((e) => e.genre === 'ecriture' && e.table === 'memberships')
    const LECTURES_AVANT_L_INSERTION = temoin.journal.slice(0, insertion).filter((e) => e.genre === 'lecture' && e.table === 'memberships').length
    const { r } = await jouerScenario(ACCES, {
      ...s,
      preparer: (m, voisine) => {
        s.preparer?.(m, voisine)
        // La relecture est la dernière lecture de `memberships` : toutes celles d'avant passent.
        m.pannes.push({ table: 'memberships', operation: 'select', erreur: { ...REPONSE_PERDUE }, sauter: LECTURES_AVANT_L_INSERTION })
      },
    }, contexte)
    expect(r.statut).toBe(503)
    expect(phrase(r)).toContain('il a peut-être été écrit')
    expect(phrase(r)).not.toContain('Rien n\'a changé')
  })
})
