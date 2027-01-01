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
