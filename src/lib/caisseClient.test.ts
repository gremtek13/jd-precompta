import { issueDeLaCoupureDeCaisse, type OperationDuClient as OperationRelue } from './caisseClient'
import { montantsOuRien } from './montantsDesRefus'
import { describe, expect, it } from 'vitest'
import {
  ensembleDuJour, fluxDeLaCaisse, jugerLaSaisie, jugerLaSaisieDUnMois, jugerLeRemplacement, jugerLeRetrait, MOTS_DE_LA_CAISSE, refus,
  soldesDeLaCaisse,
  type DossierDeLaCaisse, type EtatDeLaCaisse, type OperationDeLaCaisse, type SaisieDeCaisse,
} from './caisse'
import { MONTANT_ILLISIBLE_AU_CABINET, soldeAuJour } from './caisseEcran'
import {
  anneeFigee, auteurPourLeClient, caisseRejouee, confirmationDeLaCorrection, confirmationDeLaSaisie, confirmationDuRetrait,
  corrigeableParLeClient, devenirDeLaRetiree, dossierDuClient, GENRES_DU_CLIENT, horsDeLAnnee, jourLu, joursDuMois,
  libelleDeLaLigne, maCaisseOuverte, nomPourLeClient, PLAN_QUE_LE_CLIENT_NE_LIT_PAS, RAPPEL_DU_BROUILLARD, SOLDE_NON_EXPLIQUE,
  refusDuRetraitDuClient, retireesDuMois, saisieDuClient, saisieDuFormulaire, soldeDeLaVeilleDuMois, soldeLuAu, verdictDuFormulaire,
  confirmationDuMois, operationDuMois, verdictDuMoisDuClient,
  type DossierDuClient, type JourDeLaCaisseDuClient, type NatureDesRecettesLue, type OperationDuClient,
  MONTANT_ILLISIBLE_DU_CLIENT,
} from './caisseClient'
import { motsDuCabinet } from './espaceVentes'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../test/modeles'

// « MA CAISSE » : CE QUE L'ÉCRAN DU PRATICIEN DIT ET ENVOIE (ligne 26.6, étape C12a). Ce que ces cas gardent :
//  1. la route ne s'offre qu'avec la case et la migration ; une ligne de `caisse_du_client` se juge à sa forme ;
//  2. la saisie du client fermée, sous les mots de la base, dans son ordre : le statut, la trésorerie, la nature ;
//  3. LA CAISSE REJOUÉE SUR CE QUE LE CLIENT LIT JUGE COMME LA CAISSE ENTIÈRE : sur des caisses tirées au hasard, ce que
//     `caisse_du_client` rendrait (simulé ici sur les flux de lib/caisse.ts, que `caisseDuClient.test.ts` confronte à la
//     fonction), rejoué par le module, rend pour chaque saisie, chaque retrait et chaque correction LE MÊME refus, sous les
//     mêmes mots, que `jugerLaSaisie`, `jugerLeRetrait` et `jugerLeRemplacement` sur la caisse entière — et le même solde ;
//  4. une lecture qui ne se recompose pas se dit, et le module n'y rejoue rien ;
//  5. aucun de ces jugements n'ouvre le plan du dossier, que le client ne lit pas ;
//  6. les mots du client : aucune forme du cabinet (`motsDuCabinet`).
// Données FICTIVES.

const MOI = 'u-client'
const DOSSIER = 'd1'
const NATURE = 'cat-honoraires'
const CAISSE = PLAN_PAR_DEFAUT.caisse
const AUJOURDHUI = '2026-11-02'

function dossierLu(o: Partial<DossierDuClient> = {}): DossierDuClient {
  return { id: DOSSIER, statut_tva: 'exonere', mode_comptable: 'tresorerie', assujetti_tva: false, categorie_recettes_client: NATURE, ...o }
}
const NATURE_LUE: NatureDesRecettesLue = { etat: 'lue', categorie: { id: NATURE, dossier_id: null, compte_comptable: '706000' } }

function operation(o: Partial<OperationRelue>): OperationRelue {
  return {
    id: 'o0', dossier_id: DOSSIER, genre: 'recette', date: '2026-03-12', montant: 100, categorie_id: NATURE, taux_tva: null,
    encaissements_du_jour: [], piece_id: null, origine: 'client', remplace_id: null, cree_le: '2026-03-12T18:00:00Z',
    cree_par: MOI, retire_le: null, ...o,
  }
}

function jour(o: Partial<JourDeLaCaisseDuClient>): JourDeLaCaisseDuClient {
  return {
    jour: '2026-03-12', report: 0, ouverture: 0, operations: 0, releve: 0, especes_des_factures: 0, encaissements_du_jour: [],
    solde: 0, fige: false, ...o,
  }
}

// ── `caisse_du_client`, simulée sur la caisse ENTIÈRE ───────────────────────────────────────────────────────────────
// Les flux de `fluxDeLaCaisse` (ceux de `premier_jour_negatif_de_la_caisse`, que la fonction réunit), rangés par source et
// par jour comme la fonction les rend : le report des années d'avant au 1er janvier quand il n'est pas nul, chaque jour de
// l'année qui porte un flux, l'ensemble du jour (`ensembleDuJour`), le solde cumulé, le jour figé par la frontière.
function caisseDuClientSimulee(etat: EtatDeLaCaisse, annee: number, frontiere: string | null = null): JourDeLaCaisseDuClient[] {
  const debut = `${annee}-01-01`
  const fin = `${annee}-12-31`
  const flux = fluxDeLaCaisse(etat)
  const report = flux.filter((f) => f.jour < debut).reduce((s, f) => s + f.centimes, 0)
  const jours = new Set(flux.filter((f) => f.jour >= debut && f.jour <= fin).map((f) => f.jour))
  if (report !== 0) jours.add(debut)
  let solde = report
  return [...jours].sort().map((j) => {
    const du = (source: string) => flux.filter((f) => f.jour === j && f.source === source).reduce((s, f) => s + f.centimes, 0)
    const [ouverture, operations, releve, especes] = ['ouverture', 'operation', 'mouvement', 'encaissement'].map(du)
    const r = j === debut ? report : 0
    solde += ouverture + operations + releve + especes
    return {
      jour: j, report: r / 100, ouverture: ouverture / 100, operations: operations / 100, releve: releve / 100,
      especes_des_factures: especes / 100, encaissements_du_jour: ensembleDuJour(etat, j), solde: solde / 100,
      fige: frontiere != null && j <= frontiere,
    }
  })
}

// Le dossier tel que la BASE le juge pour le client, sur sa caisse entière.
function dossierReel(etat: EtatDeLaCaisse, o: Partial<DossierDeLaCaisse> = {}): DossierDeLaCaisse {
  return {
    quiEcrit: 'client', utilisateur: MOI, modele: { mode: 'tresorerie', compteNotesDeFrais: '', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT },
    assujetti: false, aujourdhui: AUJOURDHUI, ouverture: null, anneesValidees: [],
    categories: [{ id: NATURE, dossier_id: null, libelle: 'Honoraires', compte_comptable: '706000' }], caisse: etat,
    natureDesRecettesDuClient: NATURE, ...o,
  }
}

// Le plan que le client ne lit pas, PIÉGÉ : tout accès lève.
const PLAN_PIEGE = new Proxy(PLAN_QUE_LE_CLIENT_NE_LIT_PAS, {
  get(cible, cle) {
    if (typeof cle === 'string' && cle in cible) throw new Error(`le plan du dossier a été lu (${cle})`)
    return Reflect.get(cible, cle)
  },
})

// Ce que l'écran rejoue de ce qu'il lit, pour une année : les jours de cette année et des suivantes, ses opérations.
function rejoue(etat: EtatDeLaCaisse, annee: number): DossierDeLaCaisse {
  const jours = [annee, 2026].filter((a, i, t) => t.indexOf(a) === i).flatMap((a) => caisseDuClientSimulee(etat, a))
  const r = caisseRejouee(jours, etat.operations as OperationDuClient[], annee)
  if (r.motif !== null) throw new Error(`la caisse ne se rejoue pas : ${r.motif}`)
  const d = dossierDuClient({ dossier: dossierLu(), moi: MOI, aujourdhui: AUJOURDHUI }, NATURE_LUE, r.etat)
  return { ...d, modele: { ...d.modele, plan: PLAN_PIEGE } }
}

describe('la route, et ce que la base rend', () => {
  it('« Ma caisse » ne s’offre qu’avec la case et la migration', () => {
    expect(maCaisseOuverte(true, true)).toBe(true)
    expect(maCaisseOuverte(true, false)).toBe(false)
    expect(maCaisseOuverte(false, true)).toBe(false)
    expect(maCaisseOuverte(false, false)).toBe(false)
  })

  it('juge une ligne de `caisse_du_client` à sa forme', () => {
    const bonne = { ...jour({ encaissements_du_jour: ['e1'], solde: 12.5 }) }
    expect(jourLu(bonne)).toEqual(bonne)
    // Un numeric rendu en texte se lit ; tout le reste se refuse.
    expect(jourLu({ ...bonne, solde: '12.50' })?.solde).toBe(12.5)
    expect(jourLu({ ...bonne, solde: 'douze' })).toBeNull()
    expect(jourLu({ ...bonne, report: null })).toBeNull()
    expect(jourLu({ ...bonne, jour: '12/03/2026' })).toBeNull()
    expect(jourLu({ ...bonne, fige: 'non' })).toBeNull()
    expect(jourLu({ ...bonne, encaissements_du_jour: null })).toBeNull()
    expect(jourLu({ ...bonne, encaissements_du_jour: [1] })).toBeNull()
    expect(jourLu([bonne])).toBeNull()
    expect(jourLu(null)).toBeNull()
  })
})

describe('la saisie du client, ouverte ou fermée, sous les mots de la base', () => {
  it('s’ouvre sur un dossier exonéré ou en franchise, en trésorerie, à la nature de produit fixée', () => {
    expect(saisieDuClient(dossierLu(), NATURE_LUE)).toEqual({ ouverte: true })
    expect(saisieDuClient(dossierLu({ statut_tva: 'franchise' }), NATURE_LUE)).toEqual({ ouverte: true })
    // Une nature du dossier lui-même, aussi.
    expect(saisieDuClient(dossierLu(), { etat: 'lue', categorie: { id: NATURE, dossier_id: DOSSIER, compte_comptable: '706100' } }))
      .toEqual({ ouverte: true })
  })

  it('se ferme dans l’ordre de la base : le statut, la trésorerie, la nature', () => {
    const fermee = (d: DossierDuClient, n: NatureDesRecettesLue = NATURE_LUE) => {
      const s = saisieDuClient(d, n)
      return s.ouverte ? null : s.raison
    }
    const horsStatut = refus('acces_hors_statut').message
    expect(fermee(dossierLu({ statut_tva: 'redevable' }))).toBe(horsStatut)
    expect(fermee(dossierLu({ statut_tva: null }))).toBe(horsStatut)
    // Le statut d'abord, même en engagement et sans nature.
    expect(fermee(dossierLu({ statut_tva: 'redevable', mode_comptable: 'engagement', categorie_recettes_client: null }))).toBe(horsStatut)
    expect(fermee(dossierLu({ mode_comptable: 'engagement', categorie_recettes_client: null }))).toBe(refus('tresorerie').message)
    expect(fermee(dossierLu({ categorie_recettes_client: null }), { etat: 'lue', categorie: null })).toBe(refus('nature_absente').message)
    const sansProduit = refus('nature_sans_produit').message
    expect(fermee(dossierLu(), { etat: 'lue', categorie: null })).toBe(sansProduit)
    expect(fermee(dossierLu(), { etat: 'lue', categorie: { id: NATURE, dossier_id: null, compte_comptable: '626000' } })).toBe(sansProduit)
    expect(fermee(dossierLu(), { etat: 'lue', categorie: { id: NATURE, dossier_id: null, compte_comptable: null } })).toBe(sansProduit)
    expect(fermee(dossierLu(), { etat: 'lue', categorie: { id: NATURE, dossier_id: 'd-autre', compte_comptable: '706000' } })).toBe(sansProduit)
    expect(fermee(dossierLu(), { etat: 'lue', categorie: { id: 'autre', dossier_id: null, compte_comptable: '706000' } })).toBe(sansProduit)
    expect(fermee(dossierLu(), { etat: 'illisible', motif: 'refusée' })).toContain('n’a pas pu être lue (refusée)')
  })
})

// ── Une caisse fictive écrite à la main ──────────────────────────────────────────────────────────────────────────────
// Ouverte au 1er janvier 2025 (80 €), des recettes, un versement en banque, les espèces d'une facture source, un paiement
// d'une pièce de vente par la caisse, une opération du cabinet, une retirée.
function caisseFictive(): EtatDeLaCaisse {
  return {
    compteCaisse: CAISSE,
    ouvertures: [{ date: '2025-01-01', compte: CAISSE, sens: 'debit', montant: 80 }, { date: '2025-01-01', compte: '512000', sens: 'debit', montant: 900 }],
    operations: [
      operation({ id: 'o1', date: '2025-06-03', montant: 40, cree_le: '2025-06-03T18:00:00Z' }),
      operation({ id: 'o2', date: '2026-03-12', montant: 100, cree_le: '2026-03-12T18:00:00Z' }),
      operation({ id: 'o3', date: '2026-03-12', genre: 'prelevement', montant: 30, categorie_id: null, origine: 'cabinet', cree_par: 'u-cabinet', cree_le: '2026-03-12T19:00:00Z' }),
      operation({ id: 'o4', date: '2026-03-20', montant: 60, retire_le: '2026-03-21T08:00:00Z' }),
      operation({ id: 'o5', date: '2026-03-20', montant: 55, remplace_id: 'o4', cree_le: '2026-03-21T08:00:00Z' }),
      operation({ id: 'o6', date: '2026-04-02', genre: 'paiement', montant: 25, categorie_id: null, piece_id: 'p-vente', origine: 'cabinet', cree_par: 'u-cabinet' }),
    ],
    mouvements: [{ id: 'm1', date: '2026-03-25', montant: 150, compte_bilan: CAISSE }, { id: 'm2', date: '2026-03-25', montant: 10, compte_bilan: '580000' }],
    encaissements: [
      { id: 'e1', facture_id: 'f1', date_encaissement: '2026-04-02', montant: 45, moyen: 'especes', ligne_bancaire_id: null, annule_id: null, retire_le: null },
      { id: 'e2', facture_id: 'f1', date_encaissement: '2026-04-03', montant: 45, moyen: 'cheque', ligne_bancaire_id: null, annule_id: null, retire_le: null },
    ],
    factures: [{ id: 'f1', numero: 'F2026-0001', source_de_la_vente: true }],
    piecesDeVente: ['p-vente'],
  }
}

describe('la caisse rejouée sur ce que le client lit', () => {
  it('se recompose, et rend les soldes et l’ensemble du jour de la caisse entière', () => {
    const etat = caisseFictive()
    const jours = [...caisseDuClientSimulee(etat, 2025), ...caisseDuClientSimulee(etat, 2026)]
    const r = caisseRejouee(jours, etat.operations as OperationDuClient[], 2025)
    expect(r.motif).toBeNull()
    for (const j of jours) expect(soldeAuJour(r.etat!, j.jour), j.jour).toBe(soldeAuJour(etat, j.jour))
    expect(ensembleDuJour(r.etat!, '2026-04-02')).toEqual(ensembleDuJour(etat, '2026-04-02'))
    expect(ensembleDuJour(etat, '2026-04-02')).toEqual(['e1', 'o6'])
    // Depuis 2026 : le report de 2025 (80 + 40 = 120 €) porte ce qui précède.
    const de2026 = caisseDuClientSimulee(etat, 2026)
    expect(de2026[0]).toMatchObject({ jour: '2026-01-01', report: 120, solde: 120 })
    const r2026 = caisseRejouee(de2026, etat.operations as OperationDuClient[], 2026)
    expect(r2026.motif).toBeNull()
    for (const j of de2026) expect(soldeAuJour(r2026.etat!, j.jour)).toBe(soldeAuJour(etat, j.jour))
  })

  it('ne compte le report que de la première année lue : celui d’une suivante est le solde de la précédente', () => {
    const etat = caisseFictive()
    const jours = [...caisseDuClientSimulee(etat, 2025), ...caisseDuClientSimulee(etat, 2026)]
    expect(jours.find((j) => j.jour === '2026-01-01')?.report).toBe(120)
    const r = caisseRejouee(jours, etat.operations as OperationDuClient[], 2025)
    expect(soldeAuJour(r.etat!, '2026-12-31')).toBe(soldeAuJour(etat, '2026-12-31'))
  })

  it('dit une lecture qui ne se recompose pas, sans rien rejouer', () => {
    const etat = caisseFictive()
    const jours = caisseDuClientSimulee(etat, 2026)
    const ops = etat.operations as OperationDuClient[]
    // Une opération que la lecture des opérations ne rend pas.
    expect(caisseRejouee(jours, ops.filter((o) => o.id !== 'o5'), 2026).motif)
      .toBe('le total des opérations du 20/03/2026 ne se retrouve pas dans tes opérations lues')
    expect(caisseRejouee(jours, ops.filter((o) => o.id !== 'o2'), 2026).motif)
      .toBe('les opérations du 12/03/2026 ne se retrouvent pas dans le total que la base a compté')
    // Une opération lue que la base n'a pas comptée (une borne qu'elle pose, une saisie entre les deux lectures).
    expect(caisseRejouee(jours, [...ops, operation({ id: 'o9', date: '2026-05-05', montant: 12 })], 2026).motif)
      .toBe('les opérations du 05/05/2026 ne se retrouvent pas dans le total que la base a compté')
    // Un solde qui ne se recompose pas.
    const faux = jours.map((j) => (j.jour === '2026-03-25' ? { ...j, solde: j.solde + 1 } : j))
    expect(caisseRejouee(faux, ops, 2026).motif).toBe('le solde du 25/03/2026 ne se recompose pas')
    // Une opération retirée ne compte pas.
    expect(caisseRejouee(jours, ops.map((o) => (o.id === 'o4' ? { ...o, retire_le: null } : o)), 2026).motif).not.toBeNull()
  })

  // Relecture d'écran du 24/12/2026 : le premier « Caisse le soir » d'un mois se lisait sans le solde d'où il part.
  it('dit le solde de la veille du mois, tiré de la caisse rejouée, et se tait au mois de l’ouverture ou sans recomposition', () => {
    const jours = [
      jour({ jour: '2026-01-01', report: 50, solde: 50 }),
      jour({ jour: '2026-03-12', operations: 100, solde: 150 }),
      jour({ jour: '2026-05-04', operations: -30, solde: 120 }),
    ]
    const ops = [operation({ id: 'a' }), operation({ id: 'b', genre: 'prelevement', date: '2026-05-04', montant: 30, categorie_id: null })]
    const r = caisseRejouee(jours, ops, 2026)
    expect(r.motif).toBeNull()
    expect(soldeDeLaVeilleDuMois(r.etat, jours, '2026-03')).toEqual({ veille: '2026-02-28', centimes: 5000 })
    expect(soldeDeLaVeilleDuMois(r.etat, jours, '2026-05')).toEqual({ veille: '2026-04-30', centimes: 15000 })
    expect(soldeDeLaVeilleDuMois(r.etat, jours, '2026-12')).toEqual({ veille: '2026-11-30', centimes: 12000 })
    expect(soldeDeLaVeilleDuMois(r.etat, jours, '2028-03')).toEqual({ veille: '2028-02-29', centimes: 12000 })
    // Janvier : la ligne du report dit déjà d'où part la caisse ; rien de lu ne le précède.
    expect(soldeDeLaVeilleDuMois(r.etat, jours, '2026-01')).toBeNull()
    // Le mois de l'ouverture : la ligne de l'ouverture le dit, rien ne la précède.
    const ouverte = [jour({ jour: '2026-06-15', ouverture: 80, solde: 80 })]
    const r2 = caisseRejouee(ouverte, [], 2026)
    expect(soldeDeLaVeilleDuMois(r2.etat, ouverte, '2026-06')).toBeNull()
    expect(soldeDeLaVeilleDuMois(r2.etat, ouverte, '2026-07')).toEqual({ veille: '2026-06-30', centimes: 8000 })
    // Une caisse qui ne se recompose pas : rien.
    expect(soldeDeLaVeilleDuMois(null, jours, '2026-05')).toBeNull()
  })

  it('dit l’année figée d’après les jours lus, ou ne dit rien', () => {
    expect(anneeFigee([jour({ jour: '2025-06-03', fige: true }), jour({ jour: '2026-03-12' })], 2025)).toBe(true)
    // Un jour figé d'une année suivante fige celle-ci : la frontière est un 31 décembre.
    expect(anneeFigee([jour({ jour: '2026-03-12', fige: true })], 2025)).toBe(true)
    expect(anneeFigee([jour({ jour: '2026-03-12', fige: false })], 2026)).toBe(false)
    // Rien de lu de l'année, et rien de figé après : la base en juge seule.
    expect(anneeFigee([jour({ jour: '2026-03-12', fige: false })], 2025)).toBeNull()
    expect(anneeFigee([], 2026)).toBeNull()
  })
})

describe('la caisse rejouée juge comme la caisse entière', () => {
  const formulaire = (genre: 'recette' | 'apport' | 'prelevement', date: string, montant: string) => ({ genre, date, montant })

  it('sur des cas écrits : la recette, le prélèvement qui viderait la caisse, la date à venir, le montant', () => {
    const etat = caisseFictive()
    const synth = rejoue(etat, 2026)
    const jours = caisseDuClientSimulee(etat, 2026)
    const cas: [ReturnType<typeof formulaire>, string | null][] = [
      [formulaire('recette', '2026-04-02', '50'), null],
      [formulaire('prelevement', '2026-03-12', '500'), 'Ce prélèvement de 500,00\u00a0€ rendrait la caisse négative le 12/03/2026 (−310,00\u00a0€) : saisis d’abord les recettes en espèces qui le précèdent.'],
      [formulaire('apport', '2026-12-01', '10'), 'Une opération de caisse ne se date pas dans l’avenir : nous sommes le 02/11/2026.'],
      [formulaire('recette', '2026-03-12', '10,005'), MOTS_DE_LA_CAISSE.montant_centime.gabarit],
      [formulaire('apport', '2026-03-12', '-5'), MOTS_DE_LA_CAISSE.montant_negatif.gabarit],
      [formulaire('recette', '2026-03-12', '0'), MOTS_DE_LA_CAISSE.montant_nul.gabarit],
    ]
    for (const [f, attendu] of cas) {
      const v = verdictDuFormulaire(f, 2026, jours, synth, null)
      const reel = jugerLaSaisie({ ...saisieDuFormulaire(f, jours), encaissements_du_jour: f.genre === 'recette' ? ensembleDuJour(etat, f.date) : null },
        dossierReel(etat), false, 'saisie')
      expect(v.etat === 'refuse' ? v.message.replace(/'/g, '’') : null, JSON.stringify(f)).toBe(attendu?.replace(/'/g, '’') ?? null)
      expect(v.etat === 'refuse' ? v.message : null).toBe(montantsOuRien(reel.refus?.message ?? null))
    }
    // Permis : la recette du 2 avril reconnaît les espèces de ce jour, et la caisse passe à 50 € de plus.
    const v = verdictDuFormulaire(formulaire('recette', '2026-04-02', '50'), 2026, jours, synth, null)
    expect(v.etat).toBe('permis')
    if (v.etat !== 'permis') return
    expect(v.saisie).toEqual({ genre: 'recette', date: '2026-04-02', montant: 50, categorie_id: null, taux_tva: null, encaissements_du_jour: ['e1', 'o6'], ecritures: null })
    expect(v.soldeApres).toBe(soldeAuJour(etat, '2026-04-02') + 5000)
  })

  it('refuse une date hors de l’année affichée, et ne juge rien sur rien de tapé', () => {
    const etat = caisseFictive()
    const synth = rejoue(etat, 2026)
    const jours = caisseDuClientSimulee(etat, 2026)
    expect(verdictDuFormulaire(formulaire('recette', '2025-12-31', '10'), 2026, jours, synth, null))
      .toMatchObject({ etat: 'refuse', message: horsDeLAnnee(2026) })
    expect(verdictDuFormulaire(formulaire('recette', '', '10'), 2026, jours, synth, null)).toEqual({ etat: 'vide' })
    expect(verdictDuFormulaire(formulaire('recette', '2026-03-12', '  '), 2026, jours, synth, null)).toEqual({ etat: 'vide' })
    expect(verdictDuFormulaire(formulaire('recette', '2026-03-12', 'douze'), 2026, jours, synth, null).etat).toBe('illisible')
  })

  it('sur une batterie tirée : chaque saisie, chaque retrait, chaque correction, le même refus et le même solde', () => {
    const t = tirage(20261102)
    const entier = (n: number) => entierTire(t, n)
    const jourTire = (annee: number) => {
      const max = annee === 2026 ? 306 : 365
      const d = new Date(Date.UTC(annee, 0, 1 + entier(max)))
      return d.toISOString().slice(0, 10)
    }
    let comparees = 0
    let refusees = 0
    let negatives = 0
    for (let n = 0; n < 60; n++) {
      // Une caisse : une ouverture (ou aucune), des opérations du client et du cabinet, des retirées, des versements, des
      // retraits au distributeur, des espèces de factures, des paiements de pièces de vente.
      const operations: OperationDeLaCaisse[] = []
      for (let i = 0; i < 2 + entier(12); i++) {
        const genre = (['recette', 'recette', 'apport', 'prelevement', 'paiement'] as const)[entier(5)]
        const annee = entier(3) === 0 ? 2025 : 2026
        operations.push(operation({
          id: `o${n}-${i}`, genre, date: jourTire(annee), montant: (genre === 'recette' && entier(6) === 0 ? -1 : 1) * (1 + entier(30000)) / 100,
          categorie_id: genre === 'recette' ? NATURE : null, piece_id: genre === 'paiement' ? (entier(2) ? 'p-vente' : 'p-achat') : null,
          origine: entier(3) === 0 ? 'cabinet' : 'client', cree_par: entier(3) === 0 ? 'u-cabinet' : entier(5) === 0 ? 'u-autre' : MOI,
          retire_le: entier(6) === 0 ? '2026-10-01T08:00:00Z' : null, cree_le: `2026-0${1 + entier(9)}-01T08:00:00Z`,
        }))
      }
      const etat: EtatDeLaCaisse = {
        compteCaisse: CAISSE,
        ouvertures: entier(2) ? [{ date: '2025-01-01', compte: CAISSE, sens: 'debit', montant: entier(50000) / 100 }] : [],
        operations,
        mouvements: Array.from({ length: entier(4) }, (_, i) => ({
          id: `m${n}-${i}`, date: jourTire(entier(2) ? 2026 : 2025), montant: (entier(3) === 0 ? -1 : 1) * (1 + entier(20000)) / 100,
          compte_bilan: entier(4) ? CAISSE : '580000',
        })),
        encaissements: Array.from({ length: entier(4) }, (_, i) => ({
          id: `e${n}-${i}`, facture_id: entier(2) ? 'f-source' : 'f-avant', date_encaissement: jourTire(2026), montant: (1 + entier(20000)) / 100,
          moyen: entier(4) ? 'especes' as const : 'cheque' as const, ligne_bancaire_id: entier(5) === 0 ? 'm-x' : null, annule_id: null, retire_le: null,
        })),
        factures: [{ id: 'f-source', numero: 'F2026-0007', source_de_la_vente: true }, { id: 'f-avant', numero: 'F2025-0009', source_de_la_vente: false }],
        piecesDeVente: ['p-vente'],
      }
      // La base garde la caisse jamais négative : une caisse tirée qui le serait reçoit, au premier jour, l'apport qui manque.
      const plusBas = Math.min(0, ...soldesDeLaCaisse(etat).map((x) => x.centimes))
      if (plusBas < 0) {
        operations.push(operation({ id: `o${n}-apport`, genre: 'apport', date: '2025-01-01', montant: -plusBas / 100, categorie_id: null, origine: 'cabinet', cree_par: 'u-cabinet' }))
      }
      expect(soldesDeLaCaisse(etat).every((x) => x.centimes >= 0)).toBe(true)
      for (const annee of [2025, 2026]) {
        const jours = [annee, 2026].filter((a, i, l) => l.indexOf(a) === i).flatMap((a) => caisseDuClientSimulee(etat, a))
        const synth = rejoue(etat, annee)
        const reel = dossierReel(etat)
        // Les saisies.
        for (let k = 0; k < 8; k++) {
          const genre = GENRES_DU_CLIENT[entier(3)].genre
          const montant = ['0', '10,005', '-3', String((1 + entier(80000)) / 100).replace('.', ',')][entier(8) < 5 ? 3 : entier(3)]
          const f = formulaire(genre, jourTire(annee), montant)
          const v = verdictDuFormulaire(f, annee, jours, synth, null)
          const saisie: SaisieDeCaisse = { ...saisieDuFormulaire(f, jours), encaissements_du_jour: genre === 'recette' ? ensembleDuJour(etat, f.date) : null }
          const juge = jugerLaSaisie(saisie, reel, false, 'saisie')
          expect(v.etat === 'refuse' ? v.message : null, `${n} ${JSON.stringify(f)}`).toBe(montantsOuRien(juge.refus?.message ?? null))
          if (v.etat === 'permis' && !juge.refus) expect(v.soldeApres).toBe(soldeAuJour(juge.caisse, f.date))
          comparees++
          if (v.etat === 'refuse') refusees++
          if (v.etat === 'refuse' && v.message.includes('négative')) negatives++
        }
        // Les retraits et les corrections : chaque opération de l'année.
        for (const o of operations.filter((x) => x.date >= `${annee}-01-01`)) {
          expect(refusDuRetraitDuClient(o.id, synth), `retrait ${o.id}`).toBe(montantsOuRien(jugerLeRetrait(o.id, reel, 'maintenant').refus?.message ?? null))
          const f = formulaire(GENRES_DU_CLIENT[entier(3)].genre, jourTire(annee), String((1 + entier(40000)) / 100).replace('.', ','))
          const v = verdictDuFormulaire(f, annee, jours, synth, o.id)
          const saisie: SaisieDeCaisse = { ...saisieDuFormulaire(f, jours), encaissements_du_jour: f.genre === 'recette' ? ensembleDuJour(etat, f.date) : null }
          const juge = jugerLeRemplacement(o.id, saisie, reel, 'maintenant', 'saisie')
          expect(v.etat === 'refuse' ? v.message : null, `correction ${o.id} ${JSON.stringify(f)}`).toBe(montantsOuRien(juge.refus?.message ?? null))
          if (v.etat === 'permis' && !juge.refus) expect(v.soldeApres).toBe(soldeAuJour(juge.caisse, f.date))
          comparees++
        }
      }
    }
    // Les témoins : la batterie touche chaque issue.
    expect(comparees).toBeGreaterThan(1000)
    expect(refusees).toBeGreaterThan(100)
    expect(negatives).toBeGreaterThan(5)
  })
})

describe('les mots et le mois', () => {
  const etat = caisseFictive()
  const jours = caisseDuClientSimulee(etat, 2026)
  const ops = etat.operations as OperationDuClient[]

  it('nomme une opération sans sa nature, et dit qui l’a saisie', () => {
    expect(nomPourLeClient(ops[1])).toMatch(/^la recette du 12\/03\/2026 de 100,00\s€$/)
    expect(auteurPourLeClient(ops[1], MOI)).toBe('saisie par toi')
    expect(auteurPourLeClient(ops[2], MOI)).toBe('saisie par ton cabinet')
    expect(auteurPourLeClient({ origine: 'client', cree_par: 'u-autre' }, MOI)).toBe('saisie depuis un autre accès')
    expect(corrigeableParLeClient(ops[1], MOI)).toBe(true)
    expect(corrigeableParLeClient(ops[2], MOI)).toBe(false)
    expect(corrigeableParLeClient(ops[3], MOI)).toBe(false)
    expect(corrigeableParLeClient(operation({ cree_par: 'u-autre' }), MOI)).toBe(false)
    expect(corrigeableParLeClient(operation({ genre: 'paiement' }), MOI)).toBe(false)
  })

  it('confirme en nommant ce qui part, et ce que devient la caisse du jour', () => {
    const synth = rejoue(etat, 2026)
    const v = verdictDuFormulaire({ genre: 'recette', date: '2026-03-12', montant: '20' }, 2026, jours, synth, null)
    if (v.etat !== 'permis') throw new Error('permis attendu')
    expect(confirmationDeLaSaisie(v.saisie, v.soldeApres)).toMatch(/^Enregistrer une recette du 12\/03\/2026 de 20,00\s€ \? Ta caisse du 12\/03\/2026 passera à 210,00\s€\./)
    const c = verdictDuFormulaire({ genre: 'recette', date: '2026-03-12', montant: '90' }, 2026, jours, synth, 'o2')
    if (c.etat !== 'permis') throw new Error('permis attendu')
    expect(confirmationDeLaCorrection(ops[1], c.saisie, c.soldeApres))
      .toMatch(/^Remplacer la recette du 12\/03\/2026 de 100,00\s€ par une recette du 12\/03\/2026 de 90,00\s€ \? .* passera à 180,00\s€\.$/)
    expect(confirmationDuRetrait(ops[1], synth.caisse)).toMatch(/^Retirer la recette du 12\/03\/2026 de 100,00\s€ \? .* passera à 90,00\s€\.$/)
  })

  it('range le mois jour par jour, sous le solde lu', () => {
    const mars = joursDuMois(jours, ops, '2026-03')
    expect(mars.map((j) => j.jour)).toEqual(['2026-03-12', '2026-03-20', '2026-03-25'])
    expect(mars[0].lignes.map((l) => (l.nature === 'operation' ? l.operation.id : l.nature))).toEqual(['o2', 'o3'])
    expect(mars[0].lignes.map((l) => l.centimes)).toEqual([10000, -3000])
    expect(mars[2].lignes).toEqual([{ nature: 'releve', centimes: -15000 }])
    expect(mars.map((j) => j.solde)).toEqual([19000, 24500, 9500])
    expect(joursDuMois(jours, ops, '2026-01')[0].lignes).toEqual([{ nature: 'report', centimes: 12000 }])
    expect(joursDuMois(jours, ops, '2026-04')[0].lignes.map((l) => l.nature)).toEqual(['operation', 'especes'])
    expect(soldeLuAu(jours, '2026-03-31')).toBe(9500)
    expect(soldeLuAu(jours, '2025-12-31')).toBe(0)
    expect(retireesDuMois(ops, '2026-03').map((o) => o.id)).toEqual(['o4'])
    expect(devenirDeLaRetiree(ops[3], ops)).toMatch(/^remplacée par une recette du 20\/03\/2026 de 55,00/)
  })

  it('ne dit aucune forme du cabinet', () => {
    const textes = [
      RAPPEL_DU_BROUILLARD, SOLDE_NON_EXPLIQUE, horsDeLAnnee(2026), ...GENRES_DU_CLIENT.map((g) => g.libelle),
      ...(['report', 'ouverture', 'releve', 'especes'] as const).flatMap((nature) => [-1, 1].map((s) => libelleDeLaLigne({ nature, centimes: s }, '2026-01-01'))),
      ...Object.keys(MOTS_DE_LA_CAISSE).map((k) => refus(k as keyof typeof MOTS_DE_LA_CAISSE, 'x', 'y').message),
    ]
    for (const t of textes) expect(motsDuCabinet(t), t).toEqual([])
  })
})

// ── LA SAISIE D'UN MOIS (C12A-Q1, le 04/11/2026, « L'ajouter maintenant ») ─────────────────────────────────────────────
// Ce que ces cas gardent : le tableau part TEL QUE la base l'attend du client — ni catégorie, ni taux, ni écriture ; l'ensemble
// du jour d'une recette seulement — ; il se juge par `jugerLaSaisieDUnMois`, tout ou rien, sur la caisse REJOUÉE, et rend le
// même refus, sous les mêmes mots, et la même caisse que sur la caisse entière ; la confirmation nomme ce qui part.

// Les identifiants que la base rend sont des uuid, et la saisie d'un mois les relit comme tels (`::uuid`) : les jeux d'ici
// les portent.
const uuidDe = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`

function caisseAuxUuid(etat: EtatDeLaCaisse): EtatDeLaCaisse {
  const ids = new Map<string, string>()
  const u = (id: string) => { if (!ids.has(id)) ids.set(id, uuidDe(ids.size + 1)); return ids.get(id)! }
  return {
    ...etat,
    operations: etat.operations.map((o) => ({ ...o, id: u(o.id), remplace_id: o.remplace_id == null ? null : u(o.remplace_id) })),
    encaissements: etat.encaissements.map((e) => ({ ...e, id: u(e.id), annule_id: e.annule_id == null ? null : u(e.annule_id) })),
  }
}

// Le même tableau, tel que la BASE le recevrait de la caisse entière : l'ensemble du jour de chaque recette, le vrai.
function tableauReel(lignes: readonly { genre: string; date: string; montant: string }[], etat: EtatDeLaCaisse): Record<string, unknown>[] {
  return lignes.map((l) => {
    const o = operationDuMois(l as Parameters<typeof operationDuMois>[0], [])
    if (o.genre === 'recette') o.encaissements_du_jour = l.date === '' ? [] : ensembleDuJour(etat, l.date)
    return o
  })
}

describe('la saisie d’un mois (C12A-Q1)', () => {
  const ligne = (genre: 'recette' | 'apport' | 'prelevement', date: string, montant: string) => ({ genre, date, montant })

  it('le tableau part sans catégorie, sans taux, sans écriture ; une recette porte l’ensemble de son jour, et elle seule', () => {
    const etat = caisseAuxUuid(caisseFictive())
    const jours = caisseDuClientSimulee(etat, 2026)
    expect(operationDuMois(ligne('apport', '2026-03-02', '50'), jours)).toEqual({ genre: 'apport', date: '2026-03-02', montant: 50 })
    expect(operationDuMois(ligne('prelevement', '2026-03-04', '100,5'), jours)).toEqual({ genre: 'prelevement', date: '2026-03-04', montant: 100.5 })
    expect(operationDuMois(ligne('recette', '2026-03-03', '85'), jours))
      .toEqual({ genre: 'recette', date: '2026-03-03', montant: 85, encaissements_du_jour: [] })
    expect(operationDuMois(ligne('recette', '2026-04-02', '85'), jours).encaissements_du_jour).toEqual(ensembleDuJour(etat, '2026-04-02'))
    expect(ensembleDuJour(etat, '2026-04-02')).toHaveLength(2)
    // Une ligne à moitié tapée part telle quelle : la base, et le module, en disent le manque.
    expect(operationDuMois(ligne('apport', '', '10'), jours)).toEqual({ genre: 'apport', date: null, montant: 10 })
    // Ce que la base attend du client — aucune écriture, aucune catégorie — : relu dans l'export.
    expect(MOTS_DE_LA_CAISSE.ecriture_du_client.gabarit).toBe('Une saisie depuis ton espace n\'envoie pas d\'écriture : la base compose la sienne.')
  })

  it('permis : le module juge comme la base, et la confirmation nomme le nombre, ce qui entre et sort, et la caisse du dernier jour', () => {
    const etat = caisseAuxUuid(caisseFictive())
    const jours = caisseDuClientSimulee(etat, 2026)
    const synth = rejoue(etat, 2026)
    // Un prélèvement placé avant l'apport qui le couvre : la caisse se juge à la fin.
    const lignes = [
      ligne('prelevement', '2026-04-03', '300'), ligne('apport', '2026-04-02', '200'), ligne('recette', '2026-04-02', '85'),
      ligne('recette', '2026-04-03', '40,50'), ligne('recette', '2026-04-05', '-5'), ligne('apport', '', ''),
    ]
    const v = verdictDuMoisDuClient(lignes, 2026, jours, synth)
    if (v.etat !== 'permis') throw new Error(`permis attendu : ${JSON.stringify(v)}`)
    // La ligne vide en fin ne part pas.
    expect(v.operations).toHaveLength(5)
    expect(v.operations.every((o) => !('categorie_id' in o) && !('taux_tva' in o) && !('ecritures' in o))).toBe(true)
    const juge = jugerLaSaisieDUnMois(tableauReel(lignes.slice(0, 5), etat), dossierReel(etat))
    expect(juge.refus).toBeNull()
    if (juge.refus) return
    expect(v.resume).toEqual({
      nombre: 5, entree: 20000 + 8500 + 4050, sortie: 30000 + 500, dernierJour: '2026-04-05', soldeApres: soldeAuJour(juge.caisse, '2026-04-05'),
    })
    expect(confirmationDuMois(v.resume)).toMatch(new RegExp('^Enregistrer 5 opérations d’un coup \\? Elles font entrer 325,50\\s€ dans ta caisse '
      + 'et en sortir 305,00\\s€ ; ta caisse du 05/04/2026 passera à [0-9 \\s]+,[0-9]{2}\\s€\\. Tout part ensemble, ou rien\\. Ton cabinet les retrouve dans ta caisse\\.$'))
    expect(confirmationDuMois({ nombre: 1, entree: 1000, sortie: 0, dernierJour: '2026-04-02', soldeApres: 1000 }))
      .toMatch(/^Enregistrer 1 opération d’un coup \? Elle fait entrer 10,00\s€ .* Ton cabinet la retrouve dans ta caisse\.$/)
  })

  it('refusé : le rang et le jour, sous les mots de la base ; la caisse jugée à la fin ; rien de tapé, rien jugé', () => {
    const etat = caisseAuxUuid(caisseFictive())
    const jours = caisseDuClientSimulee(etat, 2026)
    const synth = rejoue(etat, 2026)
    const cas: [ReturnType<typeof ligne>[], string][] = [
      [[ligne('apport', '2026-03-02', '10'), ligne('recette', '2026-03-03', '10,005')],
        `Opération n° 2, du 03/03/2026 : ${MOTS_DE_LA_CAISSE.montant_centime.gabarit}`],
      [[ligne('apport', '2026-03-02', '10'), ligne('apport', '', '10')], `Opération n° 2 : ${MOTS_DE_LA_CAISSE.date_absente.gabarit}`],
      [[ligne('apport', '2026-12-01', '10')], 'Opération n° 1, du 01/12/2026 : Une opération de caisse ne se date pas dans l\'avenir : nous sommes le 02/11/2026.'],
      [[ligne('apport', '2026-03-02', '-5')], `Opération n° 1, du 02/03/2026 : ${MOTS_DE_LA_CAISSE.montant_negatif.gabarit}`],
      [[ligne('recette', '2026-01-02', '10'), ligne('prelevement', '2026-01-03', '500')],
        'La caisse serait négative le 03/01/2026 (−370,00 €) : saisis d\'abord les recettes en espèces qui précèdent ce jour.'],
    ]
    for (const [lignes, attendu] of cas) {
      const v = verdictDuMoisDuClient(lignes, 2026, jours, synth)
      const forme = (x: string) => x.replace(/'/g, '’').replace(/\s€/g, ' €')
      expect(v.etat === 'refuse' ? forme(v.message) : v.etat, JSON.stringify(lignes)).toBe(forme(attendu))
      // Le même refus que celui de la base sur la caisse entière.
      expect(v.etat === 'refuse' ? v.message : null).toBe(montantsOuRien(jugerLaSaisieDUnMois(tableauReel(lignes, etat), dossierReel(etat)).refus?.message ?? null))
    }
    // Les règles du formulaire, qui ne sont pas celles de la base : l'année affichée, un montant illisible.
    expect(verdictDuMoisDuClient([ligne('apport', '2026-03-02', '10'), ligne('apport', '2025-12-31', '10')], 2026, jours, synth))
      .toMatchObject({ etat: 'refuse', message: `Opération n° 2, du 31/12/2025 : ${horsDeLAnnee(2026)}` })
    expect(verdictDuMoisDuClient([ligne('apport', '2026-03-02', 'dix')], 2026, jours, synth))
      .toEqual({ etat: 'illisible', message: `Opération n° 1 : ${MONTANT_ILLISIBLE_DU_CLIENT}` })
    // Le client lit le montant illisible tutoyé ; le cabinet, vouvoyé (lib/caisseEcran.ts, relevé des impératifs du 12/12/2026).
    expect(MONTANT_ILLISIBLE_DU_CLIENT).toContain('écris par exemple')
    expect(MONTANT_ILLISIBLE_AU_CABINET).toContain('écrivez par exemple')
    expect(verdictDuMoisDuClient([ligne('recette', '', ''), ligne('apport', '', '  ')], 2026, jours, synth)).toEqual({ etat: 'vide' })
    // Une ligne vide AU MILIEU est une ligne : son rang la nomme.
    expect(verdictDuMoisDuClient([ligne('apport', '2026-03-02', '10'), ligne('apport', '', ''), ligne('apport', '2026-03-04', '10')], 2026, jours, synth))
      .toMatchObject({ etat: 'refuse', message: `Opération n° 2 : ${MOTS_DE_LA_CAISSE.date_absente.gabarit}` })
  })

  it('un dossier où la saisie est fermée, ou dont le plan est piégé : le module ne l’ouvre pas', () => {
    const etat = caisseAuxUuid(caisseFictive())
    const jours = caisseDuClientSimulee(etat, 2026)
    // Le plan piégé de `rejoue` : aucun jugement du mois ne le lit.
    expect(() => verdictDuMoisDuClient([ligne('recette', '2026-03-03', '10'), ligne('prelevement', '2026-03-04', '5')], 2026, jours, rejoue(etat, 2026))).not.toThrow()
    // Un dossier en engagement : la base refuse la première opération.
    const engagement = { ...rejoue(etat, 2026), modele: { mode: 'engagement' as const, compteNotesDeFrais: '', plan: PLAN_QUE_LE_CLIENT_NE_LIT_PAS, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT } }
    expect(verdictDuMoisDuClient([ligne('apport', '2026-03-02', '10')], 2026, jours, engagement))
      .toMatchObject({ etat: 'refuse', message: `Opération n° 1, du 02/03/2026 : ${MOTS_DE_LA_CAISSE.tresorerie.gabarit}` })
  })

  it('sur une batterie tirée : chaque mois, le même refus et la même caisse que sur la caisse entière', () => {
    const t = tirage(20261104)
    const entier = (n: number) => entierTire(t, n)
    const jourTire = (annee: number) => new Date(Date.UTC(annee, 0, 1 + entier(annee === 2026 ? 306 : 365))).toISOString().slice(0, 10)
    let compares = 0
    let permis = 0
    let negatifs = 0
    for (let n = 0; n < 60; n++) {
      const brut: EtatDeLaCaisse = {
        compteCaisse: CAISSE,
        ouvertures: entier(2) ? [{ date: '2025-01-01', compte: CAISSE, sens: 'debit', montant: entier(50000) / 100 }] : [],
        operations: Array.from({ length: 1 + entier(10) }, (_, i) => {
          const genre = (['recette', 'apport', 'prelevement', 'paiement'] as const)[entier(4)]
          return operation({
            id: `o${n}-${i}`, genre, date: jourTire(entier(3) === 0 ? 2025 : 2026), montant: (1 + entier(30000)) / 100,
            categorie_id: genre === 'recette' ? NATURE : null, piece_id: genre === 'paiement' ? 'p-vente' : null,
            origine: entier(3) === 0 ? 'cabinet' : 'client', cree_par: entier(3) === 0 ? 'u-cabinet' : MOI,
          })
        }),
        mouvements: Array.from({ length: entier(3) }, (_, i) => ({
          id: `m${n}-${i}`, date: jourTire(2026), montant: (entier(3) === 0 ? -1 : 1) * (1 + entier(20000)) / 100, compte_bilan: CAISSE,
        })),
        encaissements: Array.from({ length: entier(4) }, (_, i) => ({
          id: `e${n}-${i}`, facture_id: 'f-source', date_encaissement: jourTire(2026), montant: (1 + entier(20000)) / 100,
          moyen: 'especes' as const, ligne_bancaire_id: null, annule_id: null, retire_le: null,
        })),
        factures: [{ id: 'f-source', numero: 'F2026-0007', source_de_la_vente: true }],
        piecesDeVente: ['p-vente'],
      }
      const plusBas = Math.min(0, ...soldesDeLaCaisse(brut).map((x) => x.centimes))
      if (plusBas < 0) brut.operations = [...brut.operations, operation({ id: `o${n}-apport`, genre: 'apport', date: '2025-01-01', montant: -plusBas / 100, categorie_id: null })]
      const etat = caisseAuxUuid(brut)
      for (const annee of [2025, 2026]) {
        const jours = [annee, 2026].filter((a, i, l) => l.indexOf(a) === i).flatMap((a) => caisseDuClientSimulee(etat, a))
        const synth = rejoue(etat, annee)
        const reel = dossierReel(etat)
        for (let k = 0; k < 6; k++) {
          // Un mois : de une à huit lignes, le plus souvent bien formées, parfois un montant au millième, nul, ou un jour vide.
          const jourDuMois = (j: number) => `${annee}-${String(1 + (j % 10)).padStart(2, '0')}-${String(1 + entier(28)).padStart(2, '0')}`
          const mois = entier(10)
          const lignes = Array.from({ length: 1 + entier(8) }, () => {
            const genre = GENRES_DU_CLIENT[entier(3)].genre
            const montant = entier(12) === 0 ? ['0', '10,005', '-3'][entier(3)] : String((1 + entier(60000)) / 100).replace('.', ',')
            return ligne(genre, entier(25) === 0 ? '' : jourDuMois(mois), montant)
          })
          const v = verdictDuMoisDuClient(lignes, annee, jours, synth)
          const juge = jugerLaSaisieDUnMois(tableauReel(lignes, etat), reel)
          expect(v.etat === 'refuse' ? v.message : null, `${n} ${annee} ${JSON.stringify(lignes)}`).toBe(montantsOuRien(juge.refus?.message ?? null))
          if (v.etat === 'permis' && !juge.refus) {
            expect(v.resume.soldeApres).toBe(soldeAuJour(juge.caisse, v.resume.dernierJour))
            permis++
          }
          if (v.etat === 'refuse' && v.message.startsWith('La caisse serait négative')) negatifs++
          compares++
        }
      }
    }
    expect(compares).toBe(720)
    expect(permis).toBeGreaterThan(100)
    expect(negatifs).toBeGreaterThan(20)
  })

  it('ses mots ne disent aucune forme du cabinet', () => {
    for (const t of [confirmationDuMois({ nombre: 3, entree: 100, sortie: 50, dernierJour: '2026-03-04', soldeApres: 50 })]) {
      expect(motsDuCabinet(t), t).toEqual([])
    }
  })
})

// CAISSE-COUPE-Q1 (A), COUP-Q2 (A), 14/12/2026 : la caisse relue tranche un geste coupé.
describe('l’issue d’un geste de caisse coupé, d’après la caisse relue', () => {
  const op = (o: Partial<OperationRelue>): OperationRelue => ({
    id: 'x', dossier_id: 'd1', genre: 'recette', date: '2026-10-20', montant: 100, categorie_id: 'n1', taux_tva: null,
    encaissements_du_jour: [], piece_id: null, origine: 'client', remplace_id: null, cree_le: '2026-12-14T08:00:00Z',
    cree_par: 'moi', retire_le: null, ...o,
  })
  const avant = new Set(['a'])
  const recette = { genre: 'recette', date: '2026-10-20', montant: 100 }

  it('une saisie : toutes les opérations envoyées, neuves et de ce compte, sinon aucune, sinon rien', () => {
    expect(issueDeLaCoupureDeCaisse({ geste: 'saisie', operations: [recette] }, avant, null, 'moi')).toBe('inconnu')
    expect(issueDeLaCoupureDeCaisse({ geste: 'saisie', operations: [recette] }, avant, [op({ id: 'a' })], 'moi')).toBe('pas-fait')
    expect(issueDeLaCoupureDeCaisse({ geste: 'saisie', operations: [recette] }, avant, [op({ id: 'n' })], 'moi')).toBe('fait')
    // Deux recettes identiques en demandent deux : une seule retrouvée ne tranche rien.
    expect(issueDeLaCoupureDeCaisse({ geste: 'saisie', operations: [recette, recette] }, avant, [op({ id: 'n' })], 'moi')).toBe('inconnu')
    expect(issueDeLaCoupureDeCaisse({ geste: 'saisie', operations: [recette, recette] }, avant, [op({ id: 'n' }), op({ id: 'm' })], 'moi')).toBe('fait')
    // Ni d'un autre compte, ni du cabinet, ni retirée, ni d'un autre montant au centime.
    expect(issueDeLaCoupureDeCaisse({ geste: 'saisie', operations: [recette] }, avant, [op({ id: 'n', cree_par: 'autre' })], 'moi')).toBe('pas-fait')
    expect(issueDeLaCoupureDeCaisse({ geste: 'saisie', operations: [recette] }, avant, [op({ id: 'n', origine: 'cabinet' })], 'moi')).toBe('pas-fait')
    expect(issueDeLaCoupureDeCaisse({ geste: 'saisie', operations: [recette] }, avant, [op({ id: 'n', retire_le: '2026-12-14T09:00:00Z' })], 'moi')).toBe('pas-fait')
    expect(issueDeLaCoupureDeCaisse({ geste: 'saisie', operations: [recette] }, avant, [op({ id: 'n', montant: 100.01 })], 'moi')).toBe('pas-fait')
    expect(issueDeLaCoupureDeCaisse({ geste: 'saisie', operations: [recette] }, avant, [op({ id: 'n', genre: 'apport' })], 'moi')).toBe('pas-fait')
  })

  it('une correction et un retrait', () => {
    const correction = { geste: 'correction' as const, remplace: 'a', operation: recette }
    expect(issueDeLaCoupureDeCaisse(correction, avant, [op({ id: 'a', retire_le: 't' }), op({ id: 'n', remplace_id: 'a' })], 'moi')).toBe('fait')
    expect(issueDeLaCoupureDeCaisse(correction, avant, [op({ id: 'a' })], 'moi')).toBe('pas-fait')
    expect(issueDeLaCoupureDeCaisse(correction, avant, [op({ id: 'a', retire_le: 't' })], 'moi')).toBe('inconnu')
    expect(issueDeLaCoupureDeCaisse({ geste: 'retrait', operationId: 'a' }, avant, [op({ id: 'a', retire_le: 't' })], 'moi')).toBe('fait')
    expect(issueDeLaCoupureDeCaisse({ geste: 'retrait', operationId: 'a' }, avant, [op({ id: 'a' })], 'moi')).toBe('pas-fait')
    expect(issueDeLaCoupureDeCaisse({ geste: 'retrait', operationId: 'a' }, avant, [], 'moi')).toBe('inconnu')
  })
})

// ── Filet du 01/01/2027 — « Ma caisse » (lot filet2-G14) ───────────────────────────────────────────────────────────────
// Ce que ces cas épinglent : le solde « Au <jour> » compte le jour de la borne quand il porte un mouvement (le jour même, le
// dernier jour du mois, le 1er) ; une correction coupée dont la remplaçante relue diffère de l'envoi ne se dit pas faite ; la
// confirmation d'un mois nomme le jour le plus TARDIF saisi, pas celui de la dernière ligne ; « Retirées ou remplacées » va de
// la plus récemment retirée à la plus ancienne. Montants recalculés à la main, en centimes entiers. Données FICTIVES.
describe('Filet du 01/01/2027 — « Ma caisse »', () => {
  it('filet-caisse-client#1 : le solde lu au jour de la borne compte ce jour, quand il porte un mouvement', () => {
    // La caisse fictive : 120 € reportés au 01/01 ; le 12/03 100 − 30 = 190 € ; le 20/03 + 55 = 245 € ; le 25/03 − 150 = 95 €.
    const jours = caisseDuClientSimulee(caisseFictive(), 2026)
    expect(soldeLuAu(jours, '2026-01-01')).toBe(12000)
    expect(soldeLuAu(jours, '2026-03-12')).toBe(19000)
    expect(soldeLuAu(jours, '2026-03-25')).toBe(9500)
    // Le jour même, le dernier jour d'un mois, le 1er du suivant, chacun portant une opération ; lus dans le désordre.
    const bornes = [
      jour({ jour: '2026-04-01', operations: 10, solde: 85 }),
      jour({ jour: '2026-01-01', report: 50, solde: 50 }),
      jour({ jour: '2026-03-31', operations: 25, solde: 75 }),
      jour({ jour: '2026-11-02', operations: 25, solde: 110 }),
    ]
    expect(soldeLuAu(bornes, '2026-01-01')).toBe(5000)
    expect(soldeLuAu(bornes, '2026-03-30')).toBe(5000)
    expect(soldeLuAu(bornes, '2026-03-31')).toBe(7500)
    expect(soldeLuAu(bornes, '2026-04-01')).toBe(8500)
    expect(soldeLuAu(bornes, '2026-11-02')).toBe(11000)
    // « À la fin de décembre » d'une année passée : la borne AAAA-12-31, un jour lu ce jour-là.
    expect(soldeLuAu([jour({ jour: '2025-12-31', operations: 50, solde: 50 })], '2025-12-31')).toBe(5000)
  })

  it('filet-caisse-client#2 : une correction coupée dont la remplaçante relue diffère de l’envoi reste « inconnu »', () => {
    const op = (o: Partial<OperationRelue>): OperationRelue => ({
      id: 'x', dossier_id: 'd1', genre: 'recette', date: '2026-10-20', montant: 100, categorie_id: 'n1', taux_tva: null,
      encaissements_du_jour: [], piece_id: null, origine: 'client', remplace_id: null, cree_le: '2026-12-14T08:00:00Z',
      cree_par: 'moi', retire_le: null, ...o,
    })
    const avant = new Set(['a'])
    const correction = { geste: 'correction' as const, remplace: 'a', operation: { genre: 'recette', date: '2026-10-20', montant: 100 } }
    const relue = (remplacante: Partial<OperationRelue>) => [op({ id: 'a', retire_le: 't' }), op({ id: 'n', remplace_id: 'a', ...remplacante })]
    expect(issueDeLaCoupureDeCaisse(correction, avant, relue({}), 'moi')).toBe('fait')
    expect(issueDeLaCoupureDeCaisse(correction, avant, relue({ montant: 90 }), 'moi')).toBe('inconnu')
    expect(issueDeLaCoupureDeCaisse(correction, avant, relue({ genre: 'apport' }), 'moi')).toBe('inconnu')
    expect(issueDeLaCoupureDeCaisse(correction, avant, relue({ date: '2026-10-21' }), 'moi')).toBe('inconnu')
  })

  it('filet-caisse-client#3 : la confirmation d’un mois nomme le jour le plus tardif saisi, pas celui de la dernière ligne', () => {
    const etat = caisseAuxUuid(caisseFictive())
    const jours = caisseDuClientSimulee(etat, 2026)
    const lignes = [
      { genre: 'recette' as const, date: '2026-04-05', montant: '40' },
      { genre: 'apport' as const, date: '2026-04-02', montant: '200' },
      { genre: 'recette' as const, date: '2026-04-03', montant: '10' },
    ]
    const v = verdictDuMoisDuClient(lignes, 2026, jours, rejoue(etat, 2026))
    if (v.etat !== 'permis') throw new Error(`permis attendu : ${JSON.stringify(v)}`)
    const juge = jugerLaSaisieDUnMois(tableauReel(lignes, etat), dossierReel(etat))
    if (juge.refus) throw new Error(juge.refus.message)
    // Avant la saisie, la caisse du 05/04 : 95 € au 25/03, + 25 € (le paiement de la pièce de vente) + 45 € (les espèces de la
    // facture) le 02/04 = 165 € ; la saisie y ajoute 200 + 10 + 40 = 250 € : 415 €. Au 03/04, sans les 40 € du 05/04 : 375 €.
    expect(v.resume.dernierJour).toBe('2026-04-05')
    expect(v.resume.soldeApres).toBe(41500)
    expect(soldeAuJour(juge.caisse, '2026-04-05')).toBe(41500)
    expect(soldeAuJour(juge.caisse, '2026-04-03')).toBe(37500)
    expect(confirmationDuMois(v.resume)).toMatch(/ta caisse du 05\/04\/2026 passera à 415,00\s€\./)
  })

  it('filet-caisse-client#4 : « Retirées ou remplacées » de la plus récemment retirée à la plus ancienne, puis par identifiant', () => {
    const ops = [
      operation({ id: 'o4', date: '2026-03-20', retire_le: '2026-03-21T08:00:00Z' }),
      operation({ id: 'o7', date: '2026-03-22', retire_le: '2026-03-25T10:00:00Z' }),
      operation({ id: 'o8', date: '2026-03-23' }),
      operation({ id: 'o9', date: '2026-04-01', retire_le: '2026-04-02T10:00:00Z' }),
    ]
    expect(retireesDuMois(ops, '2026-03').map((o) => o.id)).toEqual(['o7', 'o4'])
    const egales = [
      operation({ id: 'b', retire_le: '2026-03-21T08:00:00Z' }), operation({ id: 'a', retire_le: '2026-03-21T08:00:00Z' }),
    ]
    expect(retireesDuMois(egales, '2026-03').map((o) => o.id)).toEqual(['a', 'b'])
  })
})
