import { beforeAll, describe, expect, it } from 'vitest'
import {
  CONTRATS, SCENARIOS_RELANCES, SCENARIOS_RELANCES_DE_DEMANDES, jouerScenario, jugerScenario, type Contexte, type ContratFonction,
  type Scenario,
} from '../test/contratsFonctions'
import {
  ADRESSE_DE_REPONSE_BAISSEE, ADRESSE_DE_REPONSE_LEVEE, ID, PERSONNES, adresseDeReponseBaissee, decrire, depensesDe, prechauffer,
  sourceDe, type Monde,
} from '../test/fonctionsEdge'
import { ADRESSE_DE_REPONSE_PREVUE } from './adresseDeReponse'

// L'ADRESSE DE RÉPONSE DU DOSSIER (MAIL-REPONSE-Q1 (A)), en HTTP, sur la vraie source de send-email : servie (la constante LEVÉE
// depuis que la migration `adresse_de_reponse` est en production, 323, MAILREPONSE-migration (A)) et baissée en mémoire (l'état
// d'avant, celui du retour de la migration, éprouvé tant que son code existe). Ce que ce fichier établit :
//   - servie, la constante est levée, une fois, et le drapeau jumeau de l'application le redit ;
//   - baissée, tout ce que send-email joue passe encore, et l'adresse de réponse est celle du compte qui envoie sans que la base
//     soit lue : la fonction d'hier ;
//   - levée, la facture, le devis et la relance d'une facture répondent à l'adresse du dossier, lue en base (la version courante),
//     sous la clé du service ; sans adresse, celle du compte qui envoie ; la relance de pièces, qui part au praticien, répond
//     toujours à qui l'envoie ;
//   - levée, une lecture qui échoue, ou une valeur mal formée, ne laisse rien partir (503), sans rien dépenser ni réserver.
// Servie, tout ce que send-email joue se juge ailleurs : son contrat dans edgeFunctionsHttp.test.ts, les relances d'une facture et
// d'une demande dans relancesHttp.test.ts et relancesDeDemandesHttp.test.ts (un dossier sans adresse y répond comme hier).

const ADRESSE_DU_DOSSIER = 'praticien.factures@example.test'

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat = (slug: string): ContratFonction => {
  const c = CONTRATS.find((x) => x.slug === slug)
  if (!c) throw new Error(`le contrat de ${slug} manque`)
  return c
}
const SEND = contrat('send-email')
const TOUS = [...SEND.scenarios, ...SCENARIOS_RELANCES, ...SCENARIOS_RELANCES_DE_DEMANDES]
const scenario = (nom: string | RegExp): Scenario => {
  const s = TOUS.find((x) => (typeof nom === 'string' ? x.nom === nom : nom.test(x.nom)))
  if (!s) throw new Error(`le scénario « ${String(nom)} » manque aux scénarios de send-email`)
  return s
}
const servie = () => sourceDe('send-email')
const baissee = () => adresseDeReponseBaissee(servie())
const rpcs = (m: Monde) => m.journal.filter((e) => e.genre === 'rpc' && e.nom === 'adresse_de_reponse_du_dossier')

const FACTURE_DU_CABINET = scenario('le cabinet n’est pas plafonné : trente e-mails déjà partis, le sien part, sans même les compter')
const RELANCE_DU_CABINET = scenario('relance — le cabinet n’est pas plafonné : trente e-mails déjà partis, sa relance part')
const DEVIS_ADMIS = scenario(/^devis — .* : admis$/)
const RELANCE_DE_PIECES = scenario(/^relance_pieces — .* : admis$/)

/** Ce que Resend a reçu, gardé ; et, si `adresse` n'est pas `undefined`, une version courante des paramètres qui la porte. */
function preparer(envois: Record<string, unknown>[], adresse?: unknown) {
  return (m: Monde) => {
    m.resend.envoyer = (message) => { envois.push(message as Record<string, unknown>); return { data: { id: 'courriel-envoye' }, error: null } }
    if (adresse === undefined) return
    const versions = (m.base.parametres_facturation ??= [])
    const courante = versions.find((p) => p.dossier_id === ID.dossier && !versions.some((s) => s.remplace_id === p.id))
    versions.push({ id: 'pf000000-0000-4000-8000-0000000000a8', dossier_id: ID.dossier, remplace_id: courante?.id ?? null, adresse_de_reponse: adresse })
  }
}

beforeAll(() => { for (const s of [servie(), baissee()]) prechauffer(s) })

describe('la constante de send-email et son jumeau de l’application', () => {
  it('servie, levée, une fois exactement ; baissée en mémoire, rien d’autre ne change ; le drapeau la redit', () => {
    expect(servie().split(ADRESSE_DE_REPONSE_LEVEE)).toHaveLength(2)
    expect(servie()).not.toContain(ADRESSE_DE_REPONSE_BAISSEE)
    expect(baissee().replace(ADRESSE_DE_REPONSE_BAISSEE, ADRESSE_DE_REPONSE_LEVEE)).toBe(servie())
    expect(servie().includes(ADRESSE_DE_REPONSE_LEVEE)).toBe(ADRESSE_DE_REPONSE_PREVUE)
  })

  it('l’adresse se lit avant le plafond, qui reste le dernier contrôle, et elle seule part en `replyTo`', () => {
    const gestionnaire = servie().slice(servie().indexOf('Deno.serve('))
    const lecture = gestionnaire.indexOf('await adresseDeReponse(admin, dossierId, type, callerData.user.email ?? null)')
    expect(lecture).toBeGreaterThan(0)
    expect(lecture).toBeLessThan(gestionnaire.indexOf('if (!lus.droits.cabinet || relanceDeDemande) {'))
    expect(gestionnaire.match(/replyTo:/g)).toHaveLength(1)
    expect(gestionnaire).toContain('      replyTo: reponse.adresse,\n')
  })
})

describe('baissée (l’état d’avant, celui du retour) : la fonction d’hier', () => {
  it('tout ce que send-email joue passe encore', async () => {
    const source = baissee()
    const fautes: string[] = []
    for (const s of TOUS) {
      for (const f of await jugerScenario(SEND, s, contexte, source)) fautes.push(`${s.nom} — ${f}`)
    }
    expect(fautes).toEqual([])
  })

  it('l’adresse de réponse est celle du compte qui envoie, même quand le dossier en porte une ; la base n’est pas lue', async () => {
    for (const s of [FACTURE_DU_CABINET, DEVIS_ADMIS, RELANCE_DU_CABINET]) {
      const envois: Record<string, unknown>[] = []
      const { monde, r } = await jouerScenario(SEND, s, contexte, { source: baissee(), apres: preparer(envois, ADRESSE_DU_DOSSIER) })
      expect(r.statut, s.nom).toBe(200)
      expect(envois.map((e) => e.replyTo), s.nom).toEqual([PERSONNES.chef.email])
      expect(rpcs(monde), s.nom).toEqual([])
    }
  })
})

describe('levée (servie)', () => {
  it('sans adresse au dossier : celle du compte qui envoie, la base lue sous la clé du service', async () => {
    const envois: Record<string, unknown>[] = []
    const { monde, r } = await jouerScenario(SEND, FACTURE_DU_CABINET, contexte, { source: servie(), apres: preparer(envois) })
    expect(r.statut).toBe(200)
    expect(envois.map((e) => e.replyTo)).toEqual([PERSONNES.chef.email])
    expect(rpcs(monde).map((e) => decrire(e))).toEqual(['rpc adresse_de_reponse_du_dossier (service)'])
  })

  it('la facture, le devis et la relance d’une facture répondent à l’adresse du dossier', async () => {
    for (const s of [FACTURE_DU_CABINET, DEVIS_ADMIS, RELANCE_DU_CABINET]) {
      const envois: Record<string, unknown>[] = []
      const { r } = await jouerScenario(SEND, s, contexte, { source: servie(), apres: preparer(envois, ADRESSE_DU_DOSSIER) })
      expect(r.statut, s.nom).toBe(200)
      expect(envois.map((e) => e.replyTo), s.nom).toEqual([ADRESSE_DU_DOSSIER])
    }
  })

  it('la relance de pièces part au praticien : elle répond à qui l’envoie, sans lire l’adresse du dossier', async () => {
    const envois: Record<string, unknown>[] = []
    const { monde, r } = await jouerScenario(SEND, RELANCE_DE_PIECES, contexte, { source: servie(), apres: preparer(envois, ADRESSE_DU_DOSSIER) })
    expect(r.statut).toBe(200)
    expect(envois).toHaveLength(1)
    expect(envois[0].replyTo).not.toBe(ADRESSE_DU_DOSSIER)
    expect(Object.values(PERSONNES).map((p) => p.email)).toContain(envois[0].replyTo)
    expect(rpcs(monde)).toEqual([])
  })

  it('une lecture qui échoue : 503, rien d’envoyé — le code seul au journal, jamais le message de la base', async () => {
    const envois: Record<string, unknown>[] = []
    const { monde, r } = await jouerScenario(SEND, FACTURE_DU_CABINET, contexte, {
      source: servie(),
      apres: (m) => {
        preparer(envois, ADRESSE_DU_DOSSIER)(m)
        m.pannes.push({ rpc: 'adresse_de_reponse_du_dossier', erreur: { message: `délai dépassé pour ${ADRESSE_DU_DOSSIER}`, code: '57014' } })
      },
    })
    expect(r.statut).toBe(503)
    expect(String((r.json as { error?: unknown }).error)).toMatch(/^L'adresse de réponse des e-mails de ce dossier/)
    expect(envois).toEqual([])
    expect(depensesDe(monde.journal).map(decrire)).toEqual([])
    expect(monde.journaux.some((j) => j.texte.includes('57014'))).toBe(true)
    expect(monde.journaux.some((j) => j.texte.includes(ADRESSE_DU_DOSSIER))).toBe(false)
  })

  it('une valeur que la base n’aurait pas admise (deux adresses, un retour à la ligne) : 503, rien d’envoyé', async () => {
    for (const valeur of ['a@example.test, b@example.test', 'a@example.test\r\nBcc: b@example.test', 42]) {
      const envois: Record<string, unknown>[] = []
      const { r } = await jouerScenario(SEND, FACTURE_DU_CABINET, contexte, { source: servie(), apres: preparer(envois, valeur) })
      expect(r.statut, String(valeur)).toBe(503)
      expect(envois, String(valeur)).toEqual([])
    }
  })

  it('un défaut planté : l’adresse du dossier pour toute relance — la relance de pièces la prendrait', async () => {
    const plante = servie().replace('const TYPES_A_L_ADRESSE_DU_DOSSIER: readonly string[] = ["facture", "devis", "relance_facture"]',
      'const TYPES_A_L_ADRESSE_DU_DOSSIER: readonly string[] = ["facture", "devis", "relance_facture", "relance_pieces"]')
    expect(plante).not.toBe(servie())
    const envois: Record<string, unknown>[] = []
    await jouerScenario(SEND, RELANCE_DE_PIECES, contexte, { source: plante, apres: preparer(envois, ADRESSE_DU_DOSSIER) })
    expect(envois.map((e) => e.replyTo)).toEqual([ADRESSE_DU_DOSSIER])
  })
})
