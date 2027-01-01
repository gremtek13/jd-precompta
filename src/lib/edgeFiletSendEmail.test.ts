import { beforeAll, describe, expect, it, vi } from 'vitest'
import {
  CONTRATS, SCENARIOS_RELANCES, jouerScenario, jugerScenario, type Contexte, type ContratFonction, type Scenario,
} from '../test/contratsFonctions'
import { facture as factureEnBase, ligne as ligneDeFacture } from '../test/facturesCii'
import { ID, PERSONNES, identifiantGenere, prechauffer, sourceDe, type Monde, type Resultat } from '../test/fonctionsEdge'

// Filet du 01/01/2027 — send-email (lot edge-E03). Des modifications de la source qu'aucun cas ne voyait : les filtres qui bornent
// à LA facture demandée ce que la fonction lit sous la clé du service (les lignes de l'e-mail d'une facture ; les lignes, les
// encaissements et les avoirs du reste dû d'une relance), les colonnes de la ligne notée d'un envoi à l'issue inconnue (la
// facture, le devis et l'auteur qu'elle cite), et le délai de l'envoi à Resend, tenu sous le mur de 150 s. Chaque monde porte ce
// qui rendrait la mutation visible : les lignes de DEUX autres factures (une du dossier, une d'un autre cabinet), une seconde
// facture du dossier avec ses propres encaissements et l'avoir qui la corrige. Les cas partent des scénarios du contrat (leur
// monde, leur appelant), les juges communs compris (ni secret ni valeur au journal, aucun hôte non déclaré).

const contexte: Contexte = { entetesDuNavigateur: [] }
const SEND: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'send-email')
  if (!c) throw new Error('aucun contrat pour send-email')
  return c
})()
const TOUS = [...SEND.scenarios, ...SCENARIOS_RELANCES]
const scenario = (nom: string): Scenario => {
  const s = TOUS.find((x) => x.nom === nom)
  if (!s) throw new Error(`le scénario « ${nom} » manque aux scénarios de send-email`)
  return s
}
const servie = () => sourceDe('send-email')
beforeAll(() => { prechauffer(servie()) })

const D = ID.dossier
/** La facture F2026-0001 du harnais (une ligne, 1 × 100 € HT à 20 % : 120 € TTC), celle que les corps des scénarios nomment. */
const FACTURE = 'fa000000-0000-4000-8000-00000000000a'
const AUTRE_FACTURE_DU_DOSSIER = 'fa000000-0000-4000-8000-0000000000e1'
const FACTURE_D_UN_AUTRE_CABINET = 'fa000000-0000-4000-8000-0000000000e2'
const AVOIR_DE_L_AUTRE_FACTURE = 'fa000000-0000-4000-8000-0000000000e3'
const DEVIS = 'de000000-0000-4000-8000-00000000000d'
const DESIGNATION_DE_L_AUTRE_FACTURE = 'Ligne-d-une-autre-facture-du-dossier'
const DESIGNATION_D_UN_AUTRE_CABINET = 'Ligne-d-un-dossier-d-un-autre-cabinet'

const lignesDe = (m: Monde, table: string) => m.base[table] ?? []
const envoisDe = (m: Monde) => (m.notes.envois ?? []) as { html?: unknown; subject?: unknown }[]
const erreurDe = (r: Resultat) => String((r.json as { error?: unknown } | null)?.error)

/** La facture demandée est bien celle du monde du scénario : sinon le cas jugerait un autre monde que celui qu'il croit. */
function factureDemandee(m: Monde) {
  const f = lignesDe(m, 'factures_emises').find((x) => x.id === FACTURE)
  if (!f || f.dossier_id !== D || f.montant_ttc !== 120) throw new Error('la facture du harnais a changé : ce filet est à revoir')
}

/**
 * Les lignes de DEUX autres factures, en base avec leur facture : F2026-0002 du même dossier (777 € HT) et une facture d'un
 * dossier d'un autre cabinet (555 € HT). `facture_lignes` n'a pas de `dossier_id` et se lit sous la clé du service : seul le
 * filtre sur la facture les tient hors de l'e-mail.
 */
function lignesDAutresFactures(m: Monde) {
  factureDemandee(m)
  const duDossier = ligneDeFacture({ designation: DESIGNATION_DE_L_AUTRE_FACTURE, prix_unitaire_ht: 777 })
  const dUnAutreCabinet = ligneDeFacture({ designation: DESIGNATION_D_UN_AUTRE_CABINET, prix_unitaire_ht: 555 })
  m.base.factures_emises.push(
    { ...factureEnBase([duDossier], { id: AUTRE_FACTURE_DU_DOSSIER, dossier_id: D, numero: 'F2026-0002' }), mentions_figees: false, denomination_imprimee: null },
    { ...factureEnBase([dUnAutreCabinet], { id: FACTURE_D_UN_AUTRE_CABINET, dossier_id: ID.dossierAutreCabinet, numero: 'F2026-0099' }), mentions_figees: false, denomination_imprimee: null },
  )
  m.base.facture_lignes.push(
    { id: identifiantGenere(), facture_id: AUTRE_FACTURE_DU_DOSSIER, ...duDossier },
    { id: identifiantGenere(), facture_id: FACTURE_D_UN_AUTRE_CABINET, ...dUnAutreCabinet },
  )
}

/** Le scénario `base`, son monde amendé de `ajout`, jugé par `verifier` en plus des juges communs. */
function amende(base: Scenario, nom: string, ajout: (m: Monde) => void, attendu: Scenario['attendu']): Scenario {
  return { ...base, nom, preparer: (m, voisine) => { base.preparer?.(m, voisine); ajout(m) }, attendu }
}

// ── edge-envoi-contenu#1 : l'e-mail d'une facture ne porte que les lignes de CETTE facture ────────────────────────────────────

/** Le corps envoyé : la ligne de F2026-0001 seule, son HT et les totaux de son en-tête ; rien des deux autres factures. */
function seulesLesLignesDeLaFacture(_r: Resultat, m: Monde): string[] {
  const envois = envoisDe(m)
  if (envois.length !== 1) return [`${envois.length} envoi(s)`]
  const html = String(envois[0].html)
  const corpsDuTableau = html.slice(html.indexOf('<tbody>'), html.indexOf('</tbody>'))
  const fautes: string[] = []
  const rangees = corpsDuTableau.match(/<tr>/g)?.length ?? 0
  if (rangees !== 1) fautes.push(`${rangees} ligne(s) au tableau de l’e-mail, attendu 1`)
  for (const attendu of ['>Prestation de conseil</td>', '>100,00 €</td>', 'Total HT : 100,00 €', 'Total TVA : 20,00 €', 'Total TTC : 120,00 €']) {
    if (!html.includes(attendu)) fautes.push(`le corps ne dit pas « ${attendu} »`)
  }
  for (const interdit of [DESIGNATION_DE_L_AUTRE_FACTURE, DESIGNATION_D_UN_AUTRE_CABINET, '777,00', '555,00', 'F2026-0002', 'F2026-0099']) {
    if (html.includes(interdit)) fautes.push(`le corps porte « ${interdit} »`)
  }
  return fautes
}

describe('edge-envoi-contenu#1 — l’e-mail d’une facture lit les lignes de cette facture seule', () => {
  it.each([
    ['le cabinet', 'le cabinet : l’e-mail d’une facture figée part sous sa dénomination figée — objet, signature, expéditeur (FACT-Q2)'],
    ['le client « Ventes »', 'client « Ventes » : l’e-mail d’une facture figée part sous sa dénomination figée — objet, signature, expéditeur (FACT-Q2)'],
  ])('%s : deux autres factures en base, l’e-mail ne détaille que la sienne', async (_qui, nom) => {
    const base = scenario(nom)
    const s = amende(base, `${nom}, deux autres factures en base`, lignesDAutresFactures, {
      statut: 200, depenses: ['Resend envoyer', 'écriture insert emails_envoyes', 'écriture update factures_emises'],
      verifier: seulesLesLignesDeLaFacture,
    })
    expect(await jugerScenario(SEND, s, contexte, servie())).toEqual([])
  })
})

// ── edge-envoi-contenu#2 à #4 : le reste dû d'une relance, borné à la facture relancée ────────────────────────────────────────

/**
 * Le dossier porte DEUX factures, chacune avec ses encaissements : F2026-0001 (la relancée, 120,00 € TTC) encaissée de 30,00 € ;
 * F2026-0002 (240,00 € TTC, 1 × 200 € HT) encaissée de 80,00 € et de 0,45 €, et corrigée par l'avoir validé A2026-0001 de
 * −60,00 € TTC (−50 € HT), ses lignes en base. Plus les lignes d'une facture d'un autre cabinet.
 *
 * Le reste dû de F2026-0001, à la main, en centimes : 12 000 − 3 000 = 9 000, soit 90,00 €. Ce que dirait chaque mutation :
 *   #2, les encaissements sans filtre sur la facture : 12 000 − 3 000 − 8 000 − 45 = 955, soit 9,55 € ;
 *   #3, les avoirs sans filtre sur la facture : 12 000 − 3 000 − 6 000 = 3 000, soit 30,00 € ;
 *   #4, les lignes sans filtre sur la facture : le TTC recalculé (120 + 240 − 60 + 666 = 966 €) ne retrouve plus l'en-tête, 500.
 */
function deuxFacturesEtUnAvoir(m: Monde) {
  factureDemandee(m)
  const encaissement = (facture: string, montant: number) => ({
    id: identifiantGenere(), dossier_id: D, facture_id: facture, montant, retire_le: null,
  })
  ;(m.base.encaissements_factures ??= []).push(encaissement(FACTURE, 30))
  const ligneB = ligneDeFacture({ prix_unitaire_ht: 200, designation: 'Seconde facture du dossier' })
  const ligneAvoir = ligneDeFacture({ quantite: -1, prix_unitaire_ht: 50, designation: 'Avoir sur la seconde facture' })
  const ligneAilleurs = ligneDeFacture({ prix_unitaire_ht: 555, designation: DESIGNATION_D_UN_AUTRE_CABINET })
  const avoir = factureEnBase([ligneAvoir], {
    id: AVOIR_DE_L_AUTRE_FACTURE, dossier_id: D, type: 'avoir', facture_origine_id: AUTRE_FACTURE_DU_DOSSIER, numero: 'A2026-0001', date_echeance: null,
  })
  if (avoir.montant_ttc !== -60) throw new Error(`l’avoir de la seconde facture vaut ${avoir.montant_ttc} € TTC, attendu −60`)
  m.base.factures_emises.push(
    { ...factureEnBase([ligneB], { id: AUTRE_FACTURE_DU_DOSSIER, dossier_id: D, numero: 'F2026-0002' }), mentions_figees: false, denomination_imprimee: null },
    { ...avoir, mentions_figees: false, denomination_imprimee: null },
    { ...factureEnBase([ligneAilleurs], { id: FACTURE_D_UN_AUTRE_CABINET, dossier_id: ID.dossierAutreCabinet, numero: 'F2026-0099' }), mentions_figees: false, denomination_imprimee: null },
  )
  m.base.facture_lignes.push(
    { id: identifiantGenere(), facture_id: AUTRE_FACTURE_DU_DOSSIER, ...ligneB },
    { id: identifiantGenere(), facture_id: AVOIR_DE_L_AUTRE_FACTURE, ...ligneAvoir },
    { id: identifiantGenere(), facture_id: FACTURE_D_UN_AUTRE_CABINET, ...ligneAilleurs },
  )
  m.base.encaissements_factures.push(encaissement(AUTRE_FACTURE_DU_DOSSIER, 80), encaissement(AUTRE_FACTURE_DU_DOSSIER, 0.45))
}

const resteDit = (euros: string) => (_r: Resultat, m: Monde): string[] => {
  const envois = envoisDe(m)
  if (envois.length !== 1) return [`${envois.length} envoi(s)`]
  const html = String(envois[0].html)
  const fautes: string[] = []
  for (const attendu of ['F2026-0001', 'd\'un montant total de <strong>120,00 €</strong> TTC', `il en reste <strong>${euros}</strong> à régler`]) {
    if (!html.includes(attendu)) fautes.push(`le corps ne dit pas « ${attendu} »`)
  }
  if (html.includes('F2026-0002') || html.includes('A2026-0001')) fautes.push('le corps nomme une autre facture')
  const journal = lignesDe(m, 'emails_envoyes').filter((e) => e.type === 'relance_facture')
  if (journal.length !== 1 || journal[0].facture_id !== FACTURE) fautes.push(`journal : ${JSON.stringify(journal.map((e) => e.facture_id))}`)
  return fautes
}

describe('edge-envoi-contenu#2, #3 et #4 — le reste dû d’une relance ne compte que la facture relancée', () => {
  it.each([
    ['le cabinet', 'relance_facture — le chef : admis'],
    ['le client « Ventes »', 'relance_facture — client « Ventes » : admis'],
  ])('%s : les encaissements, l’avoir et les lignes d’une autre facture ne soldent rien — il reste 90,00 €', async (_qui, nom) => {
    const s = amende(scenario(nom), `${nom}, deux factures et l’avoir de l’autre`, deuxFacturesEtUnAvoir, {
      statut: 200, depenses: ['Resend envoyer', 'écriture insert emails_envoyes'], verifier: resteDit('90,00 €'),
    })
    expect(await jugerScenario(SEND, s, contexte, servie())).toEqual([])
  })

  it('les trois lectures du reste dû portent le filtre de la facture relancée, et le dossier de la requête', async () => {
    const s = amende(scenario('relance_facture — le chef : admis'), 'relance, les lectures du reste dû', deuxFacturesEtUnAvoir, {
      statut: 200,
    })
    const { monde, r } = await jouerScenario(SEND, s, contexte, { source: servie() })
    expect(r.statut).toBe(200)
    const filtres = (table: string) => monde.journal.flatMap((e) => (e.genre === 'lecture' && e.table === table ? [e.filtres] : []))
    expect(filtres('facture_lignes')).toEqual([expect.arrayContaining([`eq facture_id ${FACTURE}`])])
    expect(filtres('encaissements_factures')).toEqual([expect.arrayContaining([`eq dossier_id ${D}`, `eq facture_id ${FACTURE}`])])
    expect(filtres('factures_emises')).toContainEqual(expect.arrayContaining([`eq dossier_id ${D}`, `eq facture_origine_id ${FACTURE}`, 'eq type avoir', 'eq statut validee']))
  })
})

// ── edge-envoi-droits#1 : la ligne notée d'un envoi à l'issue inconnue cite sa facture, son devis et son auteur ───────────────

const resendEnErreurInterne = (m: Monde) => {
  m.resend.envoyer = () => ({ data: null, error: { name: 'internal_server_error', statusCode: 500, message: 'Internal server error' } })
}

describe('edge-envoi-droits#1 — l’envoi à l’issue inconnue noté au journal avec ce qu’il cite et qui l’a fait', () => {
  it.each([
    ['la facture, par le cabinet', 'Resend en erreur interne (500) : 502 qui dit l’issue inconnue, l’envoi noté comme tel au journal (MAIL-ISSUE-Q1)',
      { type: 'facture', facture_id: FACTURE, envoye_par: PERSONNES.chef.id }],
    ['la relance d’une facture, par le cabinet', 'relance_facture — le chef : admis',
      { type: 'relance_facture', facture_id: FACTURE, envoye_par: PERSONNES.chef.id }],
    ['la relance d’une facture, par le client « Ventes »', 'relance_facture — client « Ventes » : admis',
      { type: 'relance_facture', facture_id: FACTURE, envoye_par: PERSONNES.client.id }],
    ['un devis, par le cabinet', 'devis — le chef : admis',
      { type: 'devis', devis_id: DEVIS, facture_id: null, envoye_par: PERSONNES.chef.id }],
  ] as const)('%s : 502, une ligne qui cite ce qui est parti et son auteur, la réservation comptée', async (_quoi, nom, attendu) => {
    const { monde, r } = await jouerScenario(SEND, scenario(nom), contexte, { source: servie(), apres: resendEnErreurInterne })
    expect(r.statut).toBe(502)
    expect(erreurDe(r)).toMatch(/l'issue de l'envoi n'est pas connue\. Il est noté comme tel au journal des envois/)
    const journal = lignesDe(monde, 'emails_envoyes')
    expect(journal).toHaveLength(1)
    expect(journal[0]).toMatchObject({ dossier_id: D, ...attendu, resend_id: null, issue_inconnue: true })
    expect(monde.envoisDuJour[D]).toBe(1)
  })
})

// ── edge-envoi-droits#2 : le délai de l'envoi à Resend, armé sous le mur de 150 s ─────────────────────────────────────────────

describe('edge-envoi-droits#2 — l’envoi à Resend s’abandonne à son délai, au plus 25 s', () => {
  it('Resend ne répond pas : une minuterie de 25 s au plus est armée, et l’issue inconnue se note à son terme', async () => {
    // La minuterie de la fonction passe par le `setTimeout` global (le harnais le lui prête) : on note le délai demandé et on la
    // fait tomber tout de suite. Seules les minuteries d'au moins une seconde sont celles de la fonction : le reste passe tel quel.
    const delais: number[] = []
    const original = globalThis.setTimeout
    const espion = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((rappel: () => void, delai?: number, ...args: unknown[]) => {
      if (typeof delai === 'number' && delai >= 1000) {
        delais.push(delai)
        return original(rappel, 0, ...args)
      }
      return original(rappel, delai, ...args)
    }) as unknown as typeof setTimeout)
    try {
      const { monde, r } = await jouerScenario(
        SEND, scenario('Resend en erreur interne (500) : 502 qui dit l’issue inconnue, l’envoi noté comme tel au journal (MAIL-ISSUE-Q1)'),
        contexte, { source: servie(), apres: (m) => { m.resend.envoyer = () => ({ data: { id: 'jamais' }, error: null }); m.resend.envoiSansReponse = true } },
      )
      expect(delais).toHaveLength(1)
      expect(delais[0]).toBeGreaterThan(0)
      expect(delais[0]).toBeLessThanOrEqual(25_000)
      expect(monde.notes.envoiSansDelai).toBeUndefined()
      expect(r.statut).toBe(502)
      expect(erreurDe(r)).toMatch(/l'issue de l'envoi n'est pas connue\. Il est noté comme tel au journal des envois/)
      expect(lignesDe(monde, 'emails_envoyes')).toEqual([expect.objectContaining({ issue_inconnue: true, facture_id: FACTURE })])
      expect(monde.envoisDuJour[D]).toBe(1)
    } finally {
      espion.mockRestore()
    }
  })
})
