import { beforeAll, describe, expect, it } from 'vitest'
import { CONTRATS, jugerScenario, type Contexte, type ContratFonction, type Scenario } from '../test/contratsFonctions'
import { muter, prechauffer, sourceDe, type Monde, type Resultat } from '../test/fonctionsEdge'

// FILET DU 01/01/2027 — SUPERPDP-EMIT (lot edge-E05). Le relevé adverse du 01/01/2027 a nommé quatre chemins de l'envoi d'une facture
// à Super PDP qu'aucun scénario du contrat ne traversait : tous faisaient répondre Super PDP « comme il faut » (la validation en 200 et
// valide, l'envoi en 201 sous le numéro 43, la réservation acceptée). Chaque cas part du scénario du contrat où le chef envoie sa
// facture, et change UNE réponse de Super PDP ou de la base ; chacun est éprouvé par le défaut planté qui le fait tomber (plus bas).
//  - envoi#1 : une issue INCONNUE de l'envoi (5xx, aucune réponse, 2xx sans numéro) laisse la transmission « envoi » — active, l'index
//    `transmissions_factures_une_active` refuse le second clic, et la facture ne repart pas ; un refus 4xx la range « echec ».
//  - envoi#2 : un validateur qui répond hors de 2xx arrête l'envoi avant toute réservation.
//  - envoi#3 : un rapport `is_valid: false` bloque sur un message qui n'est pas un avertissement, et laisse partir un rapport
//    d'avertissements seuls (BR-FR-05, observé en bac à sable).
//  - envoi#4 : le 23505 de la réservation (une transmission déjà active) se dit en 409 « elle ne repart pas », jamais en panne.

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'superpdp-emit')
  if (!c) throw new Error('aucun contrat pour superpdp-emit')
  return c
})()
/** Le chef envoie sa facture validée : Super PDP la valide, l'accepte sous le numéro 43 et la dit déposée. */
const ENVOI_DU_CHEF = (() => {
  const s = contrat.scenarios.find((x) => x.nom === 'le chef : sa facture part, et la transmission réservée porte son compte (cree_par)')
  if (!s?.preparer) throw new Error('le scénario de l’envoi du chef manque au contrat de superpdp-emit')
  return s
})()
const servie = () => sourceDe('superpdp-emit')
beforeAll(() => { prechauffer(servie()) })

const corpsDe = (r: Resultat) => (r.json && typeof r.json === 'object' ? r.json : {}) as Record<string, unknown>
const table = (m: Monde, nom: string) => m.base[nom] ?? []
const JETON = 'réseau POST api.superpdp.tech/oauth2/token'
const VALIDATION = 'réseau POST api.superpdp.tech/v1.beta/validation_reports'
const ENVOI = 'réseau POST api.superpdp.tech/v1.beta/invoices'
const SANS_ENVOI = [JETON, VALIDATION]

/**
 * Le monde de l'envoi du chef, une réponse de Super PDP remplacée : `remplacer` rend la réponse à donner, ou `null` pour laisser
 * répondre le Super PDP du contrat ; une exception qu'il lève est une connexion coupée (`fetch` rejette : aucune réponse). Chaque
 * POST /v1.beta/invoices qui atteint Super PDP se compte dans `m.notes.envois`, d'un clic à l'autre.
 */
function envoiDuChef(remplacer: (requete: Request, chemin: string) => Response | null): Scenario['preparer'] {
  return (m, voisine) => {
    ENVOI_DU_CHEF.preparer?.(m, voisine)
    const suite = m.hotes['api.superpdp.tech']
    m.hotes['api.superpdp.tech'] = async (requete) => {
      const chemin = new URL(requete.url).pathname
      if (requete.method === 'POST' && chemin === '/v1.beta/invoices') (m.notes.envois ??= []).push(chemin)
      return remplacer(requete, chemin) ?? suite(requete)
    }
  }
}
const requeteDuChef = ENVOI_DU_CHEF.requete

/**
 * L'index unique partiel `transmissions_factures_une_active` (etat in envoi, depose, accepte), que le faux PostgREST ne modélise
 * pas : posé entre deux clics, il refuse la seconde réservation en 23505 tant qu'une transmission de la facture reste active.
 */
function indexDesTransmissionsActives(m: Monde): void {
  if (table(m, 'transmissions_factures').some((t) => ['envoi', 'depose', 'accepte'].includes(String(t.etat)))) {
    m.pannes.push({
      table: 'transmissions_factures', operation: 'insert', fois: 1,
      erreur: { code: '23505', message: 'duplicate key value violates unique constraint "transmissions_factures_une_active"', status: 409 },
    })
  }
}

/** La transmission unique de la facture, réservée et laissée « envoi », sans numéro ; la facture sans numéro non plus. */
const resteeEnEnvoi = (m: Monde): string[] => {
  const t = table(m, 'transmissions_factures')
  const facture = table(m, 'factures_emises')[0]
  return [
    ...(t.length === 1 && t[0].etat === 'envoi' && t[0].flux_id == null ? [] : [`transmissions : ${JSON.stringify(t.map((x) => [x.etat, x.flux_id]))}`]),
    ...(facture?.superpdp_invoice_id == null ? [] : [`la facture porte le numéro ${String(facture?.superpdp_invoice_id)}`]),
  ]
}
const unSeulEnvoi = (m: Monde): string[] => (m.notes.envois?.length === 1 ? [] : [`${m.notes.envois?.length ?? 0} POST /v1.beta/invoices chez Super PDP`])

// envoi#1 : trois issues inconnues. Le premier clic rend 502 « peut-être partie » et laisse la transmission « envoi » ; le second
// clic heurte l'index des transmissions actives (409, `deja`), sans second POST — la facture n'est déposée qu'une fois.
const ISSUES_INCONNUES: readonly (readonly [string, (requete: Request, chemin: string) => Response | null, RegExp])[] = [
  ['un 503', (q, c) => (q.method === 'POST' && c === '/v1.beta/invoices' ? Response.json({ error: 'indisponible' }, { status: 503 }) : null),
    /^Super PDP a répondu 503 : la facture est peut-être partie\. Vérifiez sur Super PDP avant toute nouvelle tentative\.$/],
  ['aucune réponse (la connexion coupée)', (q, c) => {
    if (q.method === 'POST' && c === '/v1.beta/invoices') throw new TypeError('connexion coupée par le harnais')
    return null
  }, /^Super PDP n'a pas répondu à temps : la facture est peut-être partie\. Vérifiez sur Super PDP avant toute nouvelle tentative\.$/],
  ['un 201 sans numéro', (q, c) => (q.method === 'POST' && c === '/v1.beta/invoices' ? Response.json({}, { status: 201 }) : null),
    /^Super PDP a répondu 201 sans identifiant de facture : elle est peut-être partie\./],
]
const SCENARIOS_DE_L_ISSUE_INCONNUE: readonly Scenario[] = ISSUES_INCONNUES.map(([quoi, remplacer]): Scenario => ({
  nom: `envoi#1 — l’envoi rend ${quoi} : la transmission reste « envoi », et le second clic est refusé sans second dépôt`,
  preparer: envoiDuChef(remplacer),
  requete: requeteDuChef,
  precedentes: [{
    statut: 502,
    verifier: (m) => [...resteeEnEnvoi(m), ...unSeulEnvoi(m)],
    ensuite: indexDesTransmissionsActives,
  }],
  attendu: {
    statut: 409, refusEnFrancais: true, depenses: [...SANS_ENVOI, 'écriture insert transmissions_factures'],
    verifier: (r, m) => [
      ...(corpsDe(r).deja === true ? [] : [`le refus du second clic : ${r.texte.slice(0, 200)}`]),
      ...resteeEnEnvoi(m), ...unSeulEnvoi(m),
    ],
  },
}))
/** Le premier clic d'une issue inconnue, seul : la phrase « peut-être partie » de la fonction. */
const SCENARIOS_DE_LA_PHRASE_INCONNUE: readonly Scenario[] = ISSUES_INCONNUES.map(([quoi, remplacer, phrase]): Scenario => ({
  nom: `envoi#1 — l’envoi rend ${quoi} : 502 « peut-être partie »`,
  preparer: envoiDuChef(remplacer),
  requete: requeteDuChef,
  attendu: {
    statut: 502, refusEnFrancais: true, depenses: [...SANS_ENVOI, 'écriture insert transmissions_factures', ENVOI, 'écriture update transmissions_factures'],
    verifier: (r, m) => [...(phrase.test(String(corpsDe(r).error)) ? [] : [`la réponse : ${r.texte.slice(0, 200)}`]), ...resteeEnEnvoi(m)],
  },
}))
const REFUS_4XX: Scenario = {
  nom: 'envoi#1 — l’envoi refusé en 422 : 502 « Rien n’a été envoyé », la transmission rangée « echec »',
  preparer: envoiDuChef((q, c) => (q.method === 'POST' && c === '/v1.beta/invoices' ? Response.json({ http_status_code: 422, message: 'BR-01' }, { status: 422 }) : null)),
  requete: requeteDuChef,
  attendu: {
    statut: 502, refusEnFrancais: true, depenses: [...SANS_ENVOI, 'écriture insert transmissions_factures', ENVOI, 'écriture update transmissions_factures'],
    verifier: (r, m) => {
      const t = table(m, 'transmissions_factures')
      return [
        ...(String(corpsDe(r).error) === "Super PDP a refusé la facture (statut 422). Rien n'a été envoyé : la raison du refus se lit sur Super PDP."
          ? [] : [`la réponse : ${r.texte.slice(0, 200)}`]),
        ...(t.length === 1 && t[0].etat === 'echec' ? [] : [`transmissions : ${JSON.stringify(t.map((x) => x.etat))}`]),
      ]
    },
  },
}

// envoi#2 : le validateur en panne (500 avec un corps JSON) : 502 « (validation) », rien de réservé ni d'envoyé.
const VALIDATEUR_EN_PANNE: Scenario = {
  nom: 'envoi#2 — le validateur répond 500 : 502 « (validation) », rien de réservé ni d’envoyé',
  preparer: envoiDuChef((q, c) => (q.method === 'POST' && c === '/v1.beta/validation_reports' ? Response.json({ error: 'down' }, { status: 500 }) : null)),
  requete: requeteDuChef,
  attendu: {
    statut: 502, refusEnFrancais: true, depenses: SANS_ENVOI,
    verifier: (r, m) => [
      ...(String(corpsDe(r).error) === "Super PDP a répondu 500 (validation). Rien n'a été envoyé." ? [] : [`la réponse : ${r.texte.slice(0, 200)}`]),
      ...(table(m, 'transmissions_factures').length === 0 ? [] : ['une transmission réservée']),
      ...(m.notes.envois === undefined ? [] : ['la facture envoyée']),
    ],
  },
}

// envoi#3 : un rapport non valide. Un échec qui n'est pas un avertissement bloque (400, la règle nommée) ; des avertissements seuls
// laissent partir la facture.
const rapport = (sousRapports: unknown[]) => (q: Request, c: string) =>
  (q.method === 'POST' && c === '/v1.beta/validation_reports' ? Response.json({ data: [{ is_valid: false, subreports: sousRapports }] }) : null)
const RAPPORT_BLOQUANT: Scenario = {
  nom: 'envoi#3 — un rapport non valide sur une règle de la norme : 400 qui la nomme, rien de réservé ni d’envoyé',
  preparer: envoiDuChef(rapport([{ failures: [{ message: 'BR-16 manquant', raw: '<x flag="fatal">' }] }, { messages: [{ message: 'BR-FR-05', raw: '<x flag="warning">' }] }])),
  requete: requeteDuChef,
  attendu: {
    statut: 400, refusEnFrancais: true, depenses: SANS_ENVOI,
    verifier: (r, m) => [
      ...(String(corpsDe(r).error) === 'Facture non conforme selon le validateur Super PDP : BR-16 manquant' ? [] : [`la réponse : ${r.texte.slice(0, 200)}`]),
      ...(table(m, 'transmissions_factures').length === 0 ? [] : ['une transmission réservée']),
    ],
  },
}
const RAPPORT_D_AVERTISSEMENTS: Scenario = {
  nom: 'envoi#3 — un rapport non valide fait d’avertissements seuls : la facture part, déposée sous le numéro 43',
  preparer: envoiDuChef(rapport([{ messages: [{ message: 'BR-FR-05', raw: '<x flag="warning">' }], failures: [{ message: 'BR-FR-08', raw: '<y flag="warning"/>' }] }])),
  requete: requeteDuChef,
  attendu: {
    statut: 200,
    verifier: (r, m) => {
      const t = table(m, 'transmissions_factures')
      return corpsDe(r).superpdp_invoice_id === 43 && t.length === 1 && t[0].etat === 'depose' && m.notes.envois?.length === 1
        ? [] : [`${r.texte.slice(0, 200)} ; transmissions : ${JSON.stringify(t.map((x) => x.etat))}`]
    },
  },
}

// envoi#4 : la réservation heurte une transmission déjà active (23505) : 409 « elle ne repart pas », jamais une panne.
const MARQUEUR = 'MARQUEUR-DE-LA-BASE-UNE-ACTIVE-vorquel'
const RESERVATION_EN_DOUBLE: Scenario = {
  nom: 'envoi#4 — une transmission déjà active (23505 à la réservation) : 409 « elle ne repart pas », rien d’envoyé',
  preparer: (m, voisine) => {
    envoiDuChef(() => null)?.(m, voisine)
    m.pannes.push({
      table: 'transmissions_factures', operation: 'insert',
      erreur: { code: '23505', message: `duplicate key value violates unique constraint "transmissions_factures_une_active" ${MARQUEUR}`, status: 409 },
    })
  },
  requete: requeteDuChef,
  attendu: {
    statut: 409, refusEnFrancais: true, depenses: [...SANS_ENVOI, 'écriture insert transmissions_factures'],
    verifier: (r, m) => [
      ...(corpsDe(r).error === 'Cette facture a déjà une transmission en cours ou faite : elle ne repart pas.' && corpsDe(r).deja === true
        ? [] : [`la réponse : ${r.texte.slice(0, 200)}`]),
      ...(m.notes.envois === undefined ? [] : ['la facture envoyée']),
    ],
  },
}

const SCENARIOS: readonly Scenario[] = [
  ...SCENARIOS_DE_L_ISSUE_INCONNUE, ...SCENARIOS_DE_LA_PHRASE_INCONNUE, REFUS_4XX, VALIDATEUR_EN_PANNE, RAPPORT_BLOQUANT,
  RAPPORT_D_AVERTISSEMENTS, RESERVATION_EN_DOUBLE,
]
const juger = (s: Scenario, source?: string) => jugerScenario(contrat, s, contexte, source)

describe('Filet du 01/01/2027 — superpdp-emit : la source servie', () => {
  it.each(SCENARIOS.map((s) => [s.nom, s] as const))('%s', async (_nom, s) => {
    expect(await juger(s)).toEqual([])
  })
})

// Les défauts PLANTÉS du relevé : chacun fait tomber les cas qui le gardent.
const SUIVI = ': issue.etat === "echec" ? { etat: issue.etat, detail: issue.detail } : { detail: issue.detail }'
const GARDE_DE_LA_VALIDATION = 'if (!("corps" in validation) || validation.statut < 200 || validation.statut >= 300) {'
const FILTRE_DES_AVERTISSEMENTS = `        .filter((m) => !(typeof m?.raw === "string" && m.raw.includes('flag="warning"')))\n`
const REFUS_DU_DOUBLON = '      return json({ error: "Cette facture a déjà une transmission en cours ou faite : elle ne repart pas.", deja: true }, 409)\n'
// Chaque source mutée se transpile une fois, d'avance (un test n'a pas à payer le compilateur).
const MUTEES = {
  toutEnEchec: () => muter(servie(), [[SUIVI, ': { etat: "echec" as const, detail: issue.detail }']]),
  echecLaisseEnEnvoi: () => muter(servie(), [[SUIVI, ': { detail: issue.detail }']]),
  validationSansStatut: () => muter(servie(), [[GARDE_DE_LA_VALIDATION, 'if (!("corps" in validation)) {']]),
  bloquantsIgnores: () => muter(servie(), [['if (messagesBloquants.length > 0) {', 'if (messagesBloquants.length > 1000) {']]),
  avertissementsBloquants: () => muter(servie(), [[FILTRE_DES_AVERTISSEMENTS, '']]),
  doublonOte: () => muter(servie(), [[REFUS_DU_DOUBLON, '']]),
  doublonEn500: () => muter(servie(), [[REFUS_DU_DOUBLON, REFUS_DU_DOUBLON.replace('deja: true }, 409)', 'deja: true }, 500)')]]),
} as const
beforeAll(() => { for (const mutee of Object.values(MUTEES)) prechauffer(mutee()) })
describe('Filet du 01/01/2027 — superpdp-emit : les défauts plantés tombent', () => {
  it('envoi#1 : toute issue non déposée rangée « echec » — la transmission sort de l’index, le second clic redépose', async () => {
    const mutee = MUTEES.toutEnEchec()
    for (const s of [...SCENARIOS_DE_L_ISSUE_INCONNUE, ...SCENARIOS_DE_LA_PHRASE_INCONNUE]) expect(await juger(s, mutee), s.nom).not.toEqual([])
    expect(await juger(REFUS_4XX, mutee)).toEqual([])
  })

  it('envoi#1, la variante : un refus 4xx laissé « envoi », la transmission réservée pour rien', async () => {
    const mutee = MUTEES.echecLaisseEnEnvoi()
    expect(await juger(REFUS_4XX, mutee)).not.toEqual([])
  })

  it('envoi#2 : le statut du validateur ignoré — l’envoi part sans validation', async () => {
    const mutee = MUTEES.validationSansStatut()
    expect(await juger(VALIDATEUR_EN_PANNE, mutee)).not.toEqual([])
  })

  it('envoi#3 : les messages bloquants ignorés — la facture non conforme part', async () => {
    const mutee = MUTEES.bloquantsIgnores()
    expect(await juger(RAPPORT_BLOQUANT, mutee)).not.toEqual([])
  })

  it('envoi#3, la variante : les avertissements rendus bloquants — plus aucune facture ne part', async () => {
    const mutee = MUTEES.avertissementsBloquants()
    expect(await juger(RAPPORT_D_AVERTISSEMENTS, mutee)).not.toEqual([])
  })

  it('envoi#4 : le 409 du doublon ôté, ou rendu en 500 — un refus définitif dit comme une panne', async () => {
    for (const mutee of [MUTEES.doublonOte(), MUTEES.doublonEn500()]) expect(await juger(RESERVATION_EN_DOUBLE, mutee)).not.toEqual([])
  })
})
