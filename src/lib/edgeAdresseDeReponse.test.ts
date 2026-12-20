import { beforeAll, describe, expect, it } from 'vitest'
import {
  CONTRATS, SCENARIOS_RELANCES, SCENARIOS_RELANCES_DE_DEMANDES, jouerScenario, jugerScenario, type Contexte, type ContratFonction,
  type Scenario,
} from '../test/contratsFonctions'
import {
  ADRESSE_CONFIRMEE_BAISSEE, ADRESSE_CONFIRMEE_LEVEE, ADRESSE_DE_REPONSE_BAISSEE, ADRESSE_DE_REPONSE_LEVEE, ID, PERSONNES,
  adresseConfirmeeLevee, adresseDeReponseBaissee, decrire, depensesDe, prechauffer, sourceDe, type Monde,
} from '../test/fonctionsEdge'
import { ADRESSE_DE_REPONSE_PREVUE } from './adresseDeReponse'
import { ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE } from './adresseDeReponseConfirmee'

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

const confirmeeLevee = () => adresseConfirmeeLevee(servie())
const lectures = (m: Monde) => m.journal.filter((e) => e.genre === 'rpc'
  && (e.nom === 'adresse_de_reponse_du_dossier' || e.nom === 'adresse_de_reponse_de_l_envoi'))

beforeAll(() => { for (const s of [servie(), baissee(), confirmeeLevee()]) prechauffer(s) })

describe('la constante de send-email et son jumeau de l’application', () => {
  it('servie, levée, une fois exactement ; baissée en mémoire, rien d’autre ne change ; le drapeau la redit', () => {
    expect(servie().split(ADRESSE_DE_REPONSE_LEVEE)).toHaveLength(2)
    expect(servie()).not.toContain(ADRESSE_DE_REPONSE_BAISSEE)
    expect(baissee().replace(ADRESSE_DE_REPONSE_BAISSEE, ADRESSE_DE_REPONSE_LEVEE)).toBe(servie())
    expect(servie().includes(ADRESSE_DE_REPONSE_LEVEE)).toBe(ADRESSE_DE_REPONSE_PREVUE)
  })

  it('l’adresse se lit avant le plafond, qui reste le dernier contrôle, et elle seule part en `replyTo`', () => {
    const gestionnaire = servie().slice(servie().indexOf('Deno.serve('))
    const lecture = gestionnaire.indexOf('await adresseDeReponse(admin, dossierId, type, callerData.user.email ?? null, callerData.user.id)')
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

// ── MAIL-REPONSE-Q2 (C) : l'adresse posée par le client ne vaut que pour ses propres envois tant que le cabinet ne l'a pas
// confirmée (la préparée 66, `adresse_de_reponse_confirmee`, PAS APPLIQUÉE). La constante `ADRESSE_DE_REPONSE_CONFIRMEE_EN_BASE`
// servie BAISSÉE ; levée en mémoire (la source d'après la migration). Le faux modélise la base d'après : une version qui porte
// l'état de son adresse, l'adresse en vigueur remonte la chaîne tant qu'elle est proposée.

const ADRESSE_CONFIRMEE = 'cabinet.factures@example.test'
const ADRESSE_PROPOSEE = 'praticien.propose@example.test'
const CLIENT_VENTES_FACTURE = scenario('client « Ventes » : le 30e e-mail du jour part, et il est journalisé à son nom')

/** Ce que Resend a reçu, gardé ; et deux versions : le cabinet a posé une adresse (confirmée), le client l'a changée (proposée). */
function preparerLaChaine(envois: Record<string, unknown>[]) {
  return (m: Monde) => {
    m.resend.envoyer = (message) => { envois.push(message as Record<string, unknown>); return { data: { id: 'courriel-envoye' }, error: null } }
    const versions = (m.base.parametres_facturation ??= [])
    versions.push(
      { id: 'pf000000-0000-4000-8000-0000000000b1', dossier_id: ID.dossier, remplace_id: null, adresse_de_reponse: ADRESSE_CONFIRMEE,
        adresse_de_reponse_etat: 'confirmee', adresse_de_reponse_posee_par: PERSONNES.chef.id },
      { id: 'pf000000-0000-4000-8000-0000000000b2', dossier_id: ID.dossier, remplace_id: 'pf000000-0000-4000-8000-0000000000b1',
        adresse_de_reponse: ADRESSE_PROPOSEE, adresse_de_reponse_etat: 'proposee', adresse_de_reponse_posee_par: PERSONNES.client.id },
    )
  }
}

describe('MAIL-REPONSE-Q2 (C) : la constante de send-email et son jumeau', () => {
  it('servie, baissée, une fois exactement ; levée en mémoire, rien d’autre ne change ; le drapeau de l’application la redit', () => {
    expect(servie().split(ADRESSE_CONFIRMEE_BAISSEE)).toHaveLength(2)
    expect(servie()).not.toContain(ADRESSE_CONFIRMEE_LEVEE)
    expect(confirmeeLevee().replace(ADRESSE_CONFIRMEE_LEVEE, ADRESSE_CONFIRMEE_BAISSEE)).toBe(servie())
    expect(servie().includes(ADRESSE_CONFIRMEE_LEVEE)).toBe(ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE)
  })
})

describe('MAIL-REPONSE-Q2 (C) : baissée (servie)', () => {
  it('l’adresse se lit par la lecture de 323, qui rend, la migration en base, l’adresse en vigueur à tous — le client compris', async () => {
    for (const s of [FACTURE_DU_CABINET, CLIENT_VENTES_FACTURE]) {
      const envois: Record<string, unknown>[] = []
      const { monde, r } = await jouerScenario(SEND, s, contexte, { source: servie(), apres: preparerLaChaine(envois) })
      expect(r.statut, s.nom).toBe(200)
      expect(envois.map((e) => e.replyTo), s.nom).toEqual([ADRESSE_CONFIRMEE])
      expect(lectures(monde).map((e) => decrire(e)), s.nom).toEqual(['rpc adresse_de_reponse_du_dossier (service)'])
    }
  })
})

describe('MAIL-REPONSE-Q2 (C) : levée (la source d’après la migration)', () => {
  it('tout ce que send-email joue passe encore', async () => {
    const source = confirmeeLevee()
    const fautes: string[] = []
    for (const s of TOUS) {
      for (const f of await jugerScenario(SEND, s, contexte, source)) fautes.push(`${s.nom} — ${f}`)
    }
    expect(fautes).toEqual([])
  })

  it('le client qui l’a posée envoie sous l’adresse proposée ; le cabinet sous la confirmée ; l’expéditeur part en base', async () => {
    const cas = [
      { s: CLIENT_VENTES_FACTURE, attendu: ADRESSE_PROPOSEE },
      { s: FACTURE_DU_CABINET, attendu: ADRESSE_CONFIRMEE },
      { s: RELANCE_DU_CABINET, attendu: ADRESSE_CONFIRMEE },
    ]
    for (const { s, attendu } of cas) {
      const envois: Record<string, unknown>[] = []
      const { monde, r } = await jouerScenario(SEND, s, contexte, { source: confirmeeLevee(), apres: preparerLaChaine(envois) })
      expect(r.statut, s.nom).toBe(200)
      expect(envois.map((e) => e.replyTo), s.nom).toEqual([attendu])
      // L'adresse rendue dépend du compte que la fonction reçoit (le faux le lit, comme la base) : elle prouve qu'il part.
      expect(lectures(monde).map((e) => decrire(e)), s.nom).toEqual(['rpc adresse_de_reponse_de_l_envoi (service)'])
    }
  })

  it('une lecture qui échoue : 503, rien d’envoyé ni dépensé', async () => {
    const envois: Record<string, unknown>[] = []
    const { monde, r } = await jouerScenario(SEND, CLIENT_VENTES_FACTURE, contexte, {
      source: confirmeeLevee(),
      apres: (m) => {
        preparerLaChaine(envois)(m)
        m.pannes.push({ rpc: 'adresse_de_reponse_de_l_envoi', erreur: { message: `délai dépassé pour ${ADRESSE_PROPOSEE}`, code: '57014' } })
      },
    })
    expect(r.statut).toBe(503)
    expect(envois).toEqual([])
    expect(depensesDe(monde.journal).map(decrire)).toEqual([])
    expect(monde.journaux.some((j) => j.texte.includes(ADRESSE_PROPOSEE))).toBe(false)
  })

  it('un défaut planté : la lecture de 323 gardée, levée — le client perdrait l’adresse qu’il a posée', async () => {
    const plante = confirmeeLevee().replace('await admin.rpc("adresse_de_reponse_de_l_envoi", { p_dossier: dossierId, p_expediteur: expediteur })',
      'await admin.rpc("adresse_de_reponse_du_dossier", { p_dossier: dossierId })')
    expect(plante).not.toBe(confirmeeLevee())
    const envois: Record<string, unknown>[] = []
    await jouerScenario(SEND, CLIENT_VENTES_FACTURE, contexte, { source: plante, apres: preparerLaChaine(envois) })
    expect(envois.map((e) => e.replyTo)).toEqual([ADRESSE_CONFIRMEE])
  })
})
