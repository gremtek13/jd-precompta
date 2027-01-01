import { describe, expect, it } from 'vitest'
import { arrondirPourFormulaire, valeursDesCases } from './cases2035'
import { concordance2035, ouAgir, phraseDeLEcart, SORTIES_ABSENTES_DE_LA_CONCORDANCE } from './concordance2035'
import { calculerDeclaration2035 } from './declaration2035'
import { calculerCa3, type DonneesTva } from './declarationTva'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { chargesParPostePourAnnee } from './estimation'
import { paiementsParLaCaisseSelon } from './paiementParLaCaisse'
import { fractionDuPourcentage, PART_NON_DEDUCTIBLE_PREVUE, partDesRepas, partDUsageMixte } from './partNonDeductible'
import {
  PARTS_PERSONNELLES_ABSENTES, partageDansLesMoteurs, partsPersonnellesPourLesMoteurs, partsPersonnellesSelon, phraseDesPartsNonPartagees,
  type PartsPersonnelles,
} from './partsPersonnellesDesMoteurs'
import { banquesDuDossier } from './banqueDuMouvement'
import { lignesPourPiece } from './ecritures'
import type { ModeleComptable } from './engagement'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../test/modeles'
import { AUCUN_PAIEMENT_PAR_LA_CAISSE, paiementsDesPieces, type PaiementsDesPieces } from './rattachement'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import { calculerSituationIntermediaire } from './situationIntermediaire'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import type { Categorie, EcritureBrouillon, LigneBancaire, OperationCaisse, Piece } from './types'
import { NON_VALIDEE } from '../test/ecritures'
import { ventesFactureesVides } from '../test/ventesFacturees'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'

// LA PART PERSONNELLE D'UNE PIÈCE DANS LES MOTEURS (conception 64, § 8, point 2). Le drapeau `PART_NON_DEDUCTIBLE_PREVUE` reste
// baissé : ses deux états se jouent par `partsPersonnellesSelon`. Baissé, les mêmes entrées, parts posées, rendent la 2035, la
// situation, l'estimation et la CA3 d'hier au centime ; levé, la part déductible seule va au poste de la pièce, répartie par date
// de paiement, la part personnelle dans aucune case, et la TVA déductible est celle de la part professionnelle. Les cas chiffrés
// sont ceux du BOFiP que partNonDeductible.test.ts tient (un repas de 25 € en 2026 et en 2025, un usage mixte à 60 %).
// Toutes les données sont fictives.

const D = 'd-parts'
const categorie = (o: Partial<Categorie>): Categorie => ({
  id: 'c-achats', dossier_id: D, code: 'achats', libelle: 'Achats fictifs', ordre: 1, compte_comptable: '606100', poste_2035: 'Achats', ...o,
})
const CATEGORIES: Categorie[] = [categorie({})]
const piece = (o: Partial<Piece> = {}): Piece => ({
  id: 'p-achat', dossier_id: D, uploaded_by: null, source: 'upload', storage_path: `${D}/fictif.pdf`, nom_fichier: 'fictif.pdf',
  storage_hash: null, date_piece: '2026-03-10', tiers: 'Fournisseur fictif', montant_ht: null, montant_tva: null, montant_ttc: 25,
  devise: 'EUR', montant_devise: null, taux_change: null, conversion_source: null, categorie_id: 'c-achats', sous_dossier_id: null,
  type_piece: 'achat', statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null,
  lisible_path: null, identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null,
  vente_hors_des_factures: false, created_at: '2026-03-11T09:00:00Z', updated_at: '2026-03-11T09:00:00Z', ...o,
})
const mouvement = (o: Partial<LigneBancaire>): LigneBancaire => ({
  id: 'm-1', dossier_id: D, compte_bancaire_id: 'cb-essai', date: '2026-03-12', libelle: 'MOUVEMENT FICTIF', montant: -25, statut: 'rapprochee',
  piece_id: 'p-achat', cotisation_id: null, categorie_id: null, taux_tva: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null,
  emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null,
  prelevement_personnel: false, source_fichier: null, libelle_brut: null, id_externe: null, created_at: '2026-03-13T08:00:00Z',
  encaissements_de_factures: false, ...o,
})
const operation = (o: Partial<OperationCaisse> & Pick<OperationCaisse, 'id'>): OperationCaisse => ({
  dossier_id: D, genre: 'paiement', date: '2026-01-05', montant: -300, categorie_id: null, taux_tva: null, encaissements_du_jour: null,
  piece_id: 'p-achat', origine: 'cabinet', remplace_id: null, cree_le: '2026-01-05T18:00:00Z', cree_par: 'u-cabinet', retire_le: null,
  retire_par: null, ...o,
})
const ecriture = (o: Partial<EcritureBrouillon>): EcritureBrouillon => ({
  id: 'e-1', dossier_id: D, piece_id: 'p-achat', ligne_bancaire_id: 'm-1', operation_caisse_id: null, date: '2026-03-12', compte: '606100',
  libelle: 'Pièce fictive', montant: 25, sens: 'debit', statut: 'proposee', created_at: '2026-03-13T09:00:00Z', immobilisation_id: null,
  vehicule_id: null, declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE, encaissement_id: null, facture_id: null, ...o,
})

const releve = (lignes: readonly LigneBancaire[]): PaiementsDesPieces => paiementsDesPieces(lignes, [], [], AUCUN_PAIEMENT_PAR_LA_CAISSE)
const lues = (pieces: readonly Piece[]): PartsPersonnelles => partsPersonnellesSelon(pieces, true)!
const sansPart = (p: Piece): Piece => {
  const { part_personnelle_centimes: _part, ...reste } = p
  return reste
}
// Un résultat sans la colonne de la part, que les pièces citées portent : tout le reste se compare au centime.
const sansLaColonne = (x: unknown): unknown => JSON.parse(JSON.stringify(x, (k, v: unknown) => (k === 'part_personnelle_centimes' ? undefined : v)))
const d2035 = (annee: number, pieces: Piece[], p: PaiementsDesPieces, parts: PartsPersonnelles, assujetti = false) =>
  calculerDeclaration2035(annee, pieces, CATEGORIES, [], [], [], assujetti, p, [], [], PLAN_PAR_DEFAUT, ventesFactureesVides(D),
    { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, parts, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS)
// La forme d'hier, sans les parts (la surcharge que gardent les tests d'un autre lot).
const d2035Hier = (annee: number, pieces: Piece[], p: PaiementsDesPieces) =>
  calculerDeclaration2035(annee, pieces, CATEGORIES, [], [], [], false, p, [], [], PLAN_PAR_DEFAUT, ventesFactureesVides(D),
    { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS)
const achats = (d: ReturnType<typeof d2035>) => d.depenses.find((l) => l.poste === 'Achats')?.montant ?? 0
const situation = (pieces: Piece[], p: PaiementsDesPieces, parts: PartsPersonnelles) =>
  calculerSituationIntermediaire(pieces, CATEGORIES, [], [], '2026-01-01', '2026-12-31', false, p, 'tresorerie', [], ventesFactureesVides(D),
    PLAN_PAR_DEFAUT, { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, parts)
const reperes = (pieces: Piece[], p: PaiementsDesPieces, parts: PartsPersonnelles) =>
  [...chargesParPostePourAnnee(pieces, CATEGORIES, new Set(), 2026, false, p, 'tresorerie', [], PLAN_PAR_DEFAUT, { etat: 'sans_bascule' }, parts)]
const T1 = { debut: '2026-01-01', fin: '2026-03-31' }
const donneesTva = (pieces: Piece[], p: PaiementsDesPieces, parts: PartsPersonnelles): DonneesTva => ({
  pieces, paiements: p, pieceIdsImmobilisees: new Set(), releve: [], ventesFacturees: ventesFactureesVides(D), caisse: CAISSE_ABSENTE,
  partsPersonnelles: parts,
})
const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
const CONTEXTE = (ids: string[]) => ({ piecesValidees: new Set(ids), piecesImmobilisees: new Set<string>(), mouvementsDesVentesFacturees: new Set<string>() })

// Le repas du BOFiP (BOI-BNC-BASE-40-60-60) : 25 € TTC, une personne, en 2026 — 15,90 € déductibles, 9,10 € personnels.
const REPAS_2026 = partDesRepas({ ttcCentimes: 2500, nombreDeRepas: 1, millesime: 2026 })
const REPAS_2025 = partDesRepas({ ttcCentimes: 2500, nombreDeRepas: 1, millesime: 2025 })
const USAGE_60 = partDUsageMixte({ ttcCentimes: 6000, fraction: fractionDuPourcentage(60)! })
if (!REPAS_2026.ok || !REPAS_2025.ok || !USAGE_60.ok) throw new Error('les cas du BOFiP ne se calculent plus')
const repas = piece({ part_personnelle_centimes: REPAS_2026.personnelleCentimes })
const PAYE_LE_12_MARS = releve([mouvement({})])

describe('les parts des pièces, selon le drapeau', () => {
  it('baissé, absentes ; levé, lues par pièce, et nulles quand la colonne n’a pas été lue', () => {
    expect(PART_NON_DEDUCTIBLE_PREVUE).toBe(true)
    expect(partsPersonnellesPourLesMoteurs([repas])).toEqual({ etat: 'lues', parPiece: new Map([['p-achat', 910]]) })
    expect(partsPersonnellesSelon([repas], false)).toBe(PARTS_PERSONNELLES_ABSENTES)
    expect(partsPersonnellesSelon([repas, piece({ id: 'p-2', part_personnelle_centimes: null }), piece({ id: 'p-3', part_personnelle_centimes: 0 })], true))
      .toEqual({ etat: 'lues', parPiece: new Map([['p-achat', 910]]) })
    // Une lecture sans la colonne ne prouve pas qu'aucune part n'existe.
    expect(partsPersonnellesSelon([repas, piece({ id: 'p-2' })], true)).toBeNull()
  })

  it('le partage d’une pièce : entière sans part, la charge du TTC hors de la part, la TVA professionnelle d’un assujetti', () => {
    expect(partageDansLesMoteurs(repas, PARTS_PERSONNELLES_ABSENTES, false)).toEqual({ etat: 'entiere' })
    expect(partageDansLesMoteurs(piece({ id: 'p-2' }), lues([repas]), false)).toEqual({ etat: 'entiere' })
    expect(partageDansLesMoteurs(repas, lues([repas]), false))
      .toEqual({ etat: 'partagee', chargeCentimes: 1590, tvaDeductibleCentimes: 0, personnelleCentimes: 910 })
    const assujetti = piece({ montant_ht: 100, montant_tva: 20, montant_ttc: 120, part_personnelle_centimes: 3000 })
    expect(partageDansLesMoteurs(assujetti, lues([assujetti]), true))
      .toEqual({ etat: 'partagee', chargeCentimes: 7500, tvaDeductibleCentimes: 1500, personnelleCentimes: 3000 })
    // Le hors taxe lu sans TVA : le TTC moins la TVA lue, comme l'écriture (lib/montantRetenu.ts).
    const sansHt = piece({ montant_tva: 20, montant_ttc: 120, part_personnelle_centimes: 3000 })
    expect(partageDansLesMoteurs(sansHt, lues([sansHt]), true)).toMatchObject({ etat: 'partagee', chargeCentimes: 7500 })
    const faux = piece({ montant_ht: 100, montant_tva: 19, montant_ttc: 120, part_personnelle_centimes: 3000 })
    expect(partageDansLesMoteurs(faux, lues([faux]), true)).toMatchObject({ etat: 'refusee' })
  })
})

describe('la 2035', () => {
  it('drapeau baissé, les mêmes entrées, parts posées, rendent la 2035 d’hier au centime', () => {
    const hier = sansLaColonne(d2035Hier(2026, [sansPart(repas)], PAYE_LE_12_MARS))
    expect(sansLaColonne(d2035(2026, [repas], PAYE_LE_12_MARS, PARTS_PERSONNELLES_ABSENTES))).toEqual(hier)
    expect(sansLaColonne(d2035(2026, [repas], PAYE_LE_12_MARS, partsPersonnellesSelon([repas], false)!))).toEqual(hier)
    expect(sansLaColonne(d2035Hier(2026, [repas], PAYE_LE_12_MARS))).toEqual(hier)
    expect(achats(d2035Hier(2026, [repas], PAYE_LE_12_MARS))).toBe(25)
    const exclusions = d2035(2026, [repas], PAYE_LE_12_MARS, PARTS_PERSONNELLES_ABSENTES).exclusions
    expect(exclusions).not.toHaveProperty('partsPersonnellesHorsDeLa2035')
    expect(exclusions).not.toHaveProperty('partsNonPartagees')
  })

  it('les repas du BOFiP : 15,90 € en 2026, 15,65 € en 2025, et la part personnelle dans aucune case', () => {
    const d = d2035(2026, [repas], PAYE_LE_12_MARS, lues([repas]))
    expect(achats(d)).toBe(15.9)
    expect(d.totalDepenses).toBe(15.9)
    expect(d.exclusions.partsPersonnellesHorsDeLa2035).toEqual([
      { piece: repas, poste: 'Achats', nature: 'depense', compte: '606100', centimes: 910 },
    ])
    expect(d.exclusions.partsNonPartagees).toEqual([])
    // Les cases : BA (les achats) et celles qui la totalisent portaient 25 €, elles portent 15,90 € — 16 € sur le formulaire ;
    // aucune autre ne change, aucune n'augmente : la part personnelle n'est nulle part.
    const hier = valeursDesCases(d2035Hier(2026, [sansPart(repas)], PAYE_LE_12_MARS), AUCUNE_SAISIE_2035).valeurs
    const aujourdhui = valeursDesCases(d, AUCUNE_SAISIE_2035).valeurs
    const changees = [...hier.keys()].filter((k) => hier.get(k) !== aujourdhui.get(k))
    expect(changees).toContain('BA')
    expect(changees.length).toBeGreaterThanOrEqual(2)
    for (const k of changees) expect([k, hier.get(k), aujourdhui.get(k)]).toEqual([k, 25, 15.9])
    expect([...aujourdhui.keys()].sort()).toEqual([...hier.keys()].sort())
    expect(arrondirPourFormulaire(aujourdhui, 2026).get('BA')).toBe(16)
    expect(arrondirPourFormulaire(hier, 2026).get('BA')).toBe(25)
    const repas2025 = piece({ date_piece: '2025-03-10', part_personnelle_centimes: REPAS_2025.personnelleCentimes })
    expect(achats(d2035(2025, [repas2025], releve([mouvement({ date: '2025-03-12' })]), lues([repas2025])))).toBe(15.65)
  })

  it('un usage mixte à 60 % : 36 € d’un téléphone de 60 €', () => {
    const telephone = piece({ montant_ttc: 60, part_personnelle_centimes: USAGE_60.personnelleCentimes })
    expect(achats(d2035(2026, [telephone], releve([mouvement({ montant: -60 })]), lues([telephone])))).toBe(36)
  })

  it('un paiement partiel sur deux exercices : la part déductible répartie au centime, le cumul exact', () => {
    // 120 € dont 10 € personnels, payés 50 € en décembre et 70 € en janvier : 110 € × 50/120 = 45,833… → 45,83, le reste en
    // janvier (64,17) ; la part hors de la 2035, 4,17 € puis 5,83 € — 10 € au cumul.
    const p = piece({ date_piece: '2025-12-01', montant_ttc: 120, part_personnelle_centimes: 1000 })
    const paiements = releve([
      mouvement({ id: 'm-dec', date: '2025-12-20', montant: -50 }), mouvement({ id: 'm-jan', date: '2026-01-10', montant: -70 }),
    ])
    const [d25, d26] = [2025, 2026].map((a) => d2035(a, [p], paiements, lues([p])))
    expect([achats(d25), achats(d26)]).toEqual([45.83, 64.17])
    expect([d25, d26].map((d) => d.exclusions.partsPersonnellesHorsDeLa2035?.[0]?.centimes)).toEqual([417, 583])
    expect([2025, 2026].map((a) => achats(d2035Hier(a, [sansPart(p)], paiements)))).toEqual([50, 70])
  })

  it('un prélèvement rejeté puis repris : rien en décembre, la part déductible en janvier', () => {
    const p = piece({ date_piece: '2025-12-01', montant_ttc: 100, part_personnelle_centimes: 2000 })
    const paiements = releve([
      mouvement({ id: 'm-preleve', date: '2025-12-10', montant: -100 }), mouvement({ id: 'm-rejet', date: '2025-12-24', montant: 100 }),
      mouvement({ id: 'm-repris', date: '2026-01-15', montant: -100 }),
    ])
    expect([2025, 2026].map((a) => achats(d2035(a, [p], paiements, lues([p]))))).toEqual([0, 80])
    expect([2025, 2026].map((a) => achats(d2035Hier(a, [sansPart(p)], paiements)))).toEqual([0, 100])
  })

  it('un paiement par la caisse : compté à sa date, la part déductible seule', () => {
    const p = piece({ date_piece: '2025-12-20', montant_ttc: 300, part_personnelle_centimes: 6000 })
    const paiements = paiementsDesPieces([], [], [], paiementsParLaCaisseSelon(true, [operation({ id: 'o-1' })]))
    expect([2025, 2026].map((a) => achats(d2035(a, [p], paiements, lues([p]))))).toEqual([0, 240])
  })

  it('sans paiement connu : la part déductible à la date de la pièce, et dite telle', () => {
    const p = piece({ date_piece: '2026-02-01', montant_ttc: 50, part_personnelle_centimes: 1000 })
    const d = d2035(2026, [p], releve([]), lues([p]))
    expect(achats(d)).toBe(40)
    expect(d.sansPaiementConnu.map((s) => s.montant)).toEqual([40])
  })

  it('un assujetti : la charge hors de la TVA professionnelle ; une part qui ne se partage pas, la pièce ne compte pas et se dit', () => {
    const p = piece({ montant_ht: 100, montant_tva: 20, montant_ttc: 120, part_personnelle_centimes: 3000 })
    const paye = releve([mouvement({ montant: -120 })])
    expect(achats(d2035(2026, [p], paye, lues([p]), true))).toBe(75)
    const faux = piece({ montant_ht: 100, montant_tva: 19, montant_ttc: 120, part_personnelle_centimes: 3000 })
    const d = d2035(2026, [faux], paye, lues([faux]), true)
    expect(achats(d)).toBe(0)
    expect(d.exclusions.partsNonPartagees?.map((x) => x.piece.id)).toEqual(['p-achat'])
  })
})

describe('la situation intermédiaire et les repères de l’estimation', () => {
  it('la charge déductible seule ; drapeau baissé, celles d’hier', () => {
    const hier = situation([sansPart(repas)], PAYE_LE_12_MARS, PARTS_PERSONNELLES_ABSENTES)
    expect(situation([repas], PAYE_LE_12_MARS, PARTS_PERSONNELLES_ABSENTES)).toEqual(hier)
    expect(hier).not.toHaveProperty('partsNonPartagees')
    expect(hier.charges).toBe(25)
    const s = situation([repas], PAYE_LE_12_MARS, lues([repas]))
    expect(s.charges).toBeCloseTo(15.9, 10)
    expect(s.partsNonPartagees).toEqual([])
    expect(reperes([repas], PAYE_LE_12_MARS, PARTS_PERSONNELLES_ABSENTES)).toEqual([['Achats', 25]])
    expect(reperes([repas], PAYE_LE_12_MARS, lues([repas]))).toEqual([['Achats', 15.9]])
  })

  it('une part qui ne se partage pas : la situation la dit, les repères ne la comptent pas', () => {
    const faux = piece({ montant_ht: 20, montant_tva: 4, montant_ttc: 25, part_personnelle_centimes: 910 })
    const s = calculerSituationIntermediaire([faux], CATEGORIES, [], [], '2026-01-01', '2026-12-31', true, PAYE_LE_12_MARS, 'tresorerie', [],
      ventesFactureesVides(D), PLAN_PAR_DEFAUT, { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, lues([faux]))
    expect(s.partsNonPartagees?.map((x) => x.piece.id)).toEqual(['p-achat'])
    expect(s.charges).toBe(0)
    expect([...chargesParPostePourAnnee([faux], CATEGORIES, new Set(), 2026, true, PAYE_LE_12_MARS, 'tresorerie', [], PLAN_PAR_DEFAUT,
      { etat: 'sans_bascule' }, lues([faux]))]).toEqual([])
  })
})

describe('la CA3 d’un assujetti (hypothèse H5)', () => {
  const p = piece({ montant_ht: 100, montant_tva: 20, montant_ttc: 120, part_personnelle_centimes: 3000 })
  const paye = releve([mouvement({ montant: -120 })])
  it('la TVA déductible de la part professionnelle seule ; drapeau baissé, celle d’hier', () => {
    expect(calculerCa3(donneesTva([p], paye, PARTS_PERSONNELLES_ABSENTES), T1, false, 0, 0).cases.l20).toBe(20)
    expect(sansLaColonne(calculerCa3(donneesTva([p], paye, PARTS_PERSONNELLES_ABSENTES), T1, false, 0, 0)))
      .toEqual(sansLaColonne(calculerCa3(donneesTva([sansPart(p)], paye, PARTS_PERSONNELLES_ABSENTES), T1, false, 0, 0)))
    expect(calculerCa3(donneesTva([p], paye, lues([p])), T1, false, 0, 0).cases.l20).toBe(15)
  })

  it('une part qui ne se partage pas écarte la pièce, avec son motif', () => {
    // Une pièce dont la TVA se lit (HT + TVA = TTC, que `tva_impossible` juge avant) et dont la part dépasse le TTC.
    const faux = piece({ montant_ht: 100, montant_tva: 20, montant_ttc: 120, part_personnelle_centimes: 13000 })
    const ca3 = calculerCa3(donneesTva([faux], paye, lues([faux])), T1, false, 0, 0)
    expect(ca3.ecartees.map((e) => e.motif)).toEqual(['part_personnelle_non_partagee'])
    expect(ca3.cases.l20).toBe(0)
  })
})

describe('la concordance : l’écriture partagée concorde, celle d’hier est à régénérer (§ 8, point 3)', () => {
  // L'écriture d'hier : la pièce entière au compte de sa catégorie, face à la banque.
  const ecritures = [ecriture({}), ecriture({ id: 'e-2', compte: '512000', sens: 'credit' })]
  // L'écriture partagée, telle que la génération la compose : 15,90 € de charge, 9,10 € au compte de l'exploitant.
  const partagees = (parts: PartsPersonnelles) => lignesPourPiece(D, repas, { compte: '606100', immobilisation: false }, false,
    PAYE_LE_12_MARS.get('p-achat') ?? [], TRESORERIE, banquesDuDossier({ etat: 'sans_objet' }, PLAN_PAR_DEFAUT), parts)
    .map((l, i) => ecriture({ ...l, id: `e-${i}`, ligne_bancaire_id: l.ligne_bancaire_id ?? null }))

  it('l’écriture d’hier : un écart « à régénérer », qui retient la validation, sans écart déclaré', () => {
    const c = concordance2035(d2035(2026, [repas], PAYE_LE_12_MARS, lues([repas])), ecritures, CONTEXTE(['p-achat']), null, SORTIES_ABSENTES_DE_LA_CONCORDANCE)
    expect(c.ecarts.map((e) => [e.motif, e.declaration, e.ecritures])).toEqual([['part_personnelle_a_regenerer', -15.9, -25]])
    expect(c.concorde).toBe(false)
    expect(c).not.toHaveProperty('ecartsDeclares')
    expect(phraseDeLEcart(c.ecarts[0])).toContain('À régénérer')
    expect(ouAgir(c.ecarts[0])).toBe('Écritures')
  })

  it('l’écriture partagée : la source concorde, rien à dire', () => {
    const lignes = partagees(lues([repas]))
    expect(lignes.map((l) => [l.compte, l.sens, l.montant])).toEqual([['606100', 'debit', 15.9], ['108000', 'debit', 9.1], ['512000', 'credit', 25]])
    const c = concordance2035(d2035(2026, [repas], PAYE_LE_12_MARS, lues([repas])), lignes, CONTEXTE(['p-achat']), null, SORTIES_ABSENTES_DE_LA_CONCORDANCE)
    expect(c.ecarts).toEqual([])
    expect(c.concorde).toBe(true)
  })

  it('une écriture qui diffère autrement suit les motifs de toute pièce', () => {
    const autre = [ecriture({ montant: 20 }), ecriture({ id: 'e-2', compte: '512000', sens: 'credit', montant: 20 })]
    const c = concordance2035(d2035(2026, [repas], PAYE_LE_12_MARS, lues([repas])), autre, CONTEXTE(['p-achat']), null, SORTIES_ABSENTES_DE_LA_CONCORDANCE)
    expect(c.ecarts.map((e) => e.motif)).toEqual(['montant_different'])
  })

  it('drapeau baissé : la concordance d’hier, sans écart', () => {
    const c = concordance2035(d2035(2026, [repas], PAYE_LE_12_MARS, PARTS_PERSONNELLES_ABSENTES), ecritures, CONTEXTE(['p-achat']), null, SORTIES_ABSENTES_DE_LA_CONCORDANCE)
    expect(c.concorde).toBe(true)
    expect(c).not.toHaveProperty('ecartsDeclares')
    expect(partagees(PARTS_PERSONNELLES_ABSENTES).map((l) => [l.compte, l.montant])).toEqual([['606100', 25], ['512000', 25]])
  })

  it('une part qui ne se partage pas reste un écart, sous son motif', () => {
    const faux = piece({ montant_ht: 100, montant_tva: 19, montant_ttc: 120, part_personnelle_centimes: 3000 })
    const ecrites = [ecriture({ montant: 100 }), ecriture({ id: 'e-2', compte: '445660', montant: 19 })]
    const c = concordance2035(d2035(2026, [faux], releve([mouvement({ montant: -120 })]), lues([faux]), true), ecrites, CONTEXTE(['p-achat']), null, SORTIES_ABSENTES_DE_LA_CONCORDANCE)
    expect(c.ecarts.map((e) => e.motif)).toEqual(['part_personnelle_non_partagee'])
    expect(c.concorde).toBe(false)
  })
})

describe('Filet du 01/01/2027 — la phrase des parts qui ne se partagent pas (PARTNDM-Q4 (B))', () => {
  // Une pièce refusée : HT 100 + TVA 19 ne font pas le TTC de 120 €, le partage ne se fait pas sans deviner.
  const refusee = (jour: number) => piece({
    id: `p-${jour}`, date_piece: `2026-03-0${jour}`, montant_ht: 100, montant_tva: 19, montant_ttc: 120, part_personnelle_centimes: 3000,
  })
  const sept = [7, 3, 5, 1, 6, 2, 4].map(refusee)

  it('rien à dire quand aucune pièce n’est refusée — une pièce partagée ou entière n’y entre pas — ni sur des parts absentes', () => {
    const entiere = piece({ id: 'p-2', part_personnelle_centimes: null })
    expect(phraseDesPartsNonPartagees([repas, entiere], lues([repas, entiere]), false)).toBeNull()
    expect(phraseDesPartsNonPartagees(sept, PARTS_PERSONNELLES_ABSENTES, true)).toBeNull()
    expect(phraseDesPartsNonPartagees(sept, null, true)).toBeNull()
  })

  it('sept refusées : comptées, triées par date, six nommées puis « … », les partagées hors de la phrase', () => {
    const phrase = phraseDesPartsNonPartagees([repas, ...sept], lues([repas, ...sept]), true)
    expect(phrase).toMatch(/^7 pièces dont la part personnelle ne se partage pas \(01\/03\/2026, 120,00\s€ ; 02\/03\/2026, /)
    expect(phrase).toContain('06/03/2026')
    expect(phrase).not.toContain('07/03/2026')
    expect(phrase).not.toContain('10/03/2026')
    expect(phrase).toContain(' ; …) : elles ne comptent dans aucun repère calculé ici, ni dans la 2035 — l’estimation se fait sans elles.')
  })

  it('six refusées sont toutes nommées, sans « … » ; une seule se dit au singulier', () => {
    const six = sept.filter((p) => p.id !== 'p-7')
    const phrase = phraseDesPartsNonPartagees(six, lues(six), true)
    expect(phrase).toContain('06/03/2026, 120,00')
    expect(phrase).not.toContain('…')
    expect(phraseDesPartsNonPartagees([refusee(4)], lues([refusee(4)]), true)).toMatch(
      /^1 pièce dont la part personnelle ne se partage pas \(04\/03\/2026, 120,00\s€\) : elle ne compte dans aucun repère calculé ici, ni dans la 2035 — l’estimation se fait sans elle\./,
    )
  })
})
