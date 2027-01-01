import { describe, expect, it } from 'vitest'
import { banquesDuDossier } from './banqueDuMouvement'
import { calculerDeclaration2035 } from './declaration2035'
import type { ModeleComptable } from './engagement'
import {
  analyserEcritures, ecrituresAGenerer, lignesChargeProduitPourPiece, lignesPourPiece, refusDeLaPartPersonnelle, type LigneAGenerer,
} from './ecritures'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { formatMoney } from './format'
import { refusDeLaNoteRembourseeAvecSaPart } from './noteDeFraisEnTresorerie'
import { partDesRepas } from './partNonDeductible'
import { PARTS_PERSONNELLES_ABSENTES, partageDansLesMoteurs, partsPersonnellesSelon, type PartsPersonnelles } from './partsPersonnellesDesMoteurs'
import { PLAN_PAR_DEFAUT, type PlanComptable } from './planComptable'
import { AUCUN_PAIEMENT_PAR_LA_CAISSE, paiementsDesPieces, type PaiementsDesPieces } from './rattachement'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'
import type { Categorie, EcritureBrouillon, LigneBancaire, Piece } from './types'
import { NON_VALIDEE } from '../test/ecritures'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../test/modeles'
import { ventesFactureesVides } from '../test/ventesFacturees'

// LA PART PERSONNELLE D'UNE PIÈCE DANS SON ÉCRITURE (conception 64, § 8, point 3). La pièce qui en porte une s'écrit en trois
// parts : la charge déductible au compte de sa catégorie, la TVA de la part professionnelle au compte de TVA, la part personnelle,
// TVA comprise, au compte de l'exploitant DU PLAN ; la banque de chaque paiement en face, l'écriture équilibrée au centime ; la
// charge de chaque exercice est celle que la 2035 compte. Les parts absentes (le drapeau baissé), ou une pièce sans part :
// l'écriture d'hier, à l'octet. Les cas chiffrés : le repas du BOFiP (BOI-BNC-BASE-40-60-60), 25 € en 2026, 9,10 € personnels.
// Toutes les données sont fictives.

const D = 'd-parts-ecritures'
const CATEGORIES: Categorie[] = [
  { id: 'c-repas', dossier_id: D, code: 'repas', libelle: 'Repas fictifs', ordre: 1, compte_comptable: '625700', poste_2035: 'Frais de réception, de représentation' },
]
const CIBLE = { compte: '625700', immobilisation: false }
const piece = (o: Partial<Piece> = {}): Piece => ({
  id: 'p-repas', dossier_id: D, uploaded_by: null, source: 'upload', storage_path: `${D}/fictif.pdf`, nom_fichier: 'fictif.pdf',
  storage_hash: null, date_piece: '2026-03-10', tiers: 'Restaurant fictif', montant_ht: null, montant_tva: null, montant_ttc: 25,
  devise: 'EUR', montant_devise: null, taux_change: null, conversion_source: null, categorie_id: 'c-repas', sous_dossier_id: null,
  type_piece: 'achat', statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null,
  lisible_path: null, identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null,
  vente_hors_des_factures: false, created_at: '2026-03-11T09:00:00Z', updated_at: '2026-03-11T09:00:00Z',
  part_personnelle_centimes: null, ...o,
})
const mouvement = (o: Partial<LigneBancaire>): LigneBancaire => ({
  id: 'm-1', dossier_id: D, compte_bancaire_id: 'cb-essai', date: '2026-03-12', libelle: 'MOUVEMENT FICTIF', montant: -25, statut: 'rapprochee',
  piece_id: 'p-repas', cotisation_id: null, categorie_id: null, taux_tva: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null,
  emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null,
  prelevement_personnel: false, source_fichier: null, libelle_brut: null, id_externe: null, created_at: '2026-03-13T08:00:00Z',
  encaissements_de_factures: false, ...o,
})
const releve = (lignes: readonly LigneBancaire[]): PaiementsDesPieces => paiementsDesPieces(lignes, [], [], AUCUN_PAIEMENT_PAR_LA_CAISSE)
const lues = (pieces: readonly Piece[]): PartsPersonnelles => partsPersonnellesSelon(pieces, true)!
const modele = (mode: 'tresorerie' | 'engagement', plan: PlanComptable = PLAN_PAR_DEFAUT): ModeleComptable =>
  ({ mode, compteNotesDeFrais: '455000', plan, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT })
const TRESORERIE = modele('tresorerie')
const BANQUES = banquesDuDossier({ etat: 'sans_objet' }, PLAN_PAR_DEFAUT)
// Ce que la génération écrit, tel que le brouillon le rend.
const auBrouillon = (lignes: readonly LigneAGenerer[]): EcritureBrouillon[] => lignes.map((l, i) => ({
  ...NON_VALIDEE, id: `e-${i}`, created_at: '2026-04-01T09:00:00Z', immobilisation_id: null, vehicule_id: null, declaration_tva_id: null,
  cotisation_id: null, encaissement_id: null, facture_id: null, ...l, ligne_bancaire_id: l.ligne_bancaire_id ?? null,
  operation_caisse_id: l.operation_caisse_id ?? null,
}))
const centimesSignes = (lignes: readonly Pick<LigneAGenerer, 'sens' | 'montant'>[]) =>
  lignes.reduce((s, l) => s + (l.sens === 'debit' ? 1 : -1) * Math.round(l.montant * 100), 0)
const ecrire = (p: Piece, paiements: PaiementsDesPieces, parts: PartsPersonnelles, assujetti = false, m = TRESORERIE, cible = CIBLE) =>
  lignesPourPiece(D, p, cible, assujetti, paiements.get(p.id) ?? [], m, banquesDuDossier({ etat: 'sans_objet' }, m.plan), parts)
const analyser = (brouillon: EcritureBrouillon[], p: Piece, paiements: PaiementsDesPieces, parts: PartsPersonnelles, assujetti = false, m = TRESORERIE, cible = CIBLE) =>
  analyserEcritures(brouillon, [{ piece: p, ...cible }], assujetti, paiements, m, null, new Set(), BANQUES, parts)
const charge2035 = (annee: number, p: Piece, paiements: PaiementsDesPieces, parts: PartsPersonnelles) =>
  calculerDeclaration2035(annee, [p], CATEGORIES, [], [], [], false, paiements, [], [], PLAN_PAR_DEFAUT, ventesFactureesVides(D),
    { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, parts, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS).depenses
    .reduce((s, l) => s + Math.round(l.montant * 100), 0)

const REPAS = partDesRepas({ ttcCentimes: 2500, nombreDeRepas: 1, millesime: 2026 })
if (!REPAS.ok) throw new Error('le repas du BOFiP ne se calcule plus')
const repas = piece({ part_personnelle_centimes: REPAS.personnelleCentimes })
const PAYE_LE_12_MARS = releve([mouvement({})])

describe('l’écriture d’une pièce qui porte une part personnelle, en trésorerie', () => {
  it('le repas du BOFiP : 15,90 € en charge, 9,10 € au compte de l’exploitant, la banque en face', () => {
    const lignes = ecrire(repas, PAYE_LE_12_MARS, lues([repas]))
    expect(lignes.map((l) => [l.date, l.compte, l.sens, l.montant])).toEqual([
      ['2026-03-12', '625700', 'debit', 15.9], ['2026-03-12', '108000', 'debit', 9.1], ['2026-03-12', '512000', 'credit', 25],
    ])
    expect(centimesSignes(lignes)).toBe(0)
    // À jour, elle n'est ni à régénérer, ni déséquilibrée, ni sans contrepartie.
    const analyse = analyser(auBrouillon(lignes), repas, PAYE_LE_12_MARS, lues([repas]))
    expect([analyse.piecesDesynchronisees, analyse.groupesDesequilibres, analyse.piecesSansContrepartie]).toEqual([[], [], []])
  })

  it('l’écriture d’hier — la pièce entière en charge — se dit à régénérer ; « Générer » écrit l’écriture partagée', () => {
    const hier = ecrire(repas, PAYE_LE_12_MARS, PARTS_PERSONNELLES_ABSENTES)
    expect(analyser(auBrouillon(hier), repas, PAYE_LE_12_MARS, lues([repas])).piecesDesynchronisees.map((p) => p.id)).toEqual(['p-repas'])
    expect(analyser(auBrouillon(hier), repas, PAYE_LE_12_MARS, PARTS_PERSONNELLES_ABSENTES).piecesDesynchronisees).toEqual([])
    const generation = ecrituresAGenerer(D, [{ piece: repas, ...CIBLE }], [], false, PAYE_LE_12_MARS, TRESORERIE, null, BANQUES, lues([repas]))
    expect(generation.lignes).toEqual(ecrire(repas, PAYE_LE_12_MARS, lues([repas])))
    expect(generation.partsRetenues).toEqual([])
  })

  it('un assujetti : la TVA de la part professionnelle seule au 44566, la TVA de la part personnelle avec elle', () => {
    const p = piece({ montant_ht: 100, montant_tva: 20, montant_ttc: 120, part_personnelle_centimes: 3000 })
    const paiements = releve([mouvement({ montant: -120 })])
    const partage = partageDansLesMoteurs(p, lues([p]), true)
    if (partage.etat !== 'partagee') throw new Error('le partage de la pièce assujettie ne se fait plus')
    const lignes = ecrire(p, paiements, lues([p]), true)
    expect(lignes.map((l) => [l.compte, l.sens, Math.round(l.montant * 100)])).toEqual([
      ['625700', 'debit', partage.chargeCentimes], ['445660', 'debit', partage.tvaDeductibleCentimes],
      ['108000', 'debit', partage.personnelleCentimes], ['512000', 'credit', 12000],
    ])
    expect(partage.chargeCentimes + partage.tvaDeductibleCentimes + partage.personnelleCentimes).toBe(12000)
    expect(analyser(auBrouillon(lignes), p, paiements, lues([p]), true).piecesDesynchronisees).toEqual([])
  })

  it('payée sur deux exercices : chaque date équilibrée face à sa banque, la charge de chaque exercice celle de la 2035', () => {
    const p = piece({ date_piece: '2025-12-01', montant_ttc: 100, part_personnelle_centimes: 3333 })
    const paiements = releve([
      mouvement({ id: 'm-dec', date: '2025-12-20', montant: -40 }), mouvement({ id: 'm-jan', date: '2026-01-10', montant: -60 }),
    ])
    const lignes = ecrire(p, paiements, lues([p]))
    for (const date of ['2025-12-20', '2026-01-10']) expect([date, centimesSignes(lignes.filter((l) => l.date === date))]).toEqual([date, 0])
    const charge = (annee: number) => lignes.filter((l) => l.compte === '625700' && l.date.startsWith(String(annee)))
      .reduce((s, l) => s + Math.round(l.montant * 100), 0)
    for (const annee of [2025, 2026]) expect([annee, charge(annee)]).toEqual([annee, charge2035(annee, p, paiements, lues([p]))])
    expect(charge(2025) + charge(2026)).toBe(10000 - 3333)
    expect(lignes.filter((l) => l.compte === '108000').reduce((s, l) => s + Math.round(l.montant * 100), 0)).toBe(3333)
    expect(analyser(auBrouillon(lignes), p, paiements, lues([p])).piecesDesynchronisees).toEqual([])
  })

  it('le compte de l’exploitant est celui du plan du dossier, jamais un compte écrit', () => {
    const plan: PlanComptable = { ...PLAN_PAR_DEFAUT, exploitant: '108900' }
    const lignes = ecrire(repas, PAYE_LE_12_MARS, lues([repas]), false, modele('tresorerie', plan))
    expect(lignes.map((l) => l.compte)).toEqual(['625700', '108900', '512000'])
    expect(lignesChargeProduitPourPiece(D, repas, CIBLE, false, PAYE_LE_12_MARS.get('p-repas') ?? [], plan, lues([repas])).map((l) => l.compte))
      .toEqual(['625700', '108900'])
  })
})

describe('la note de frais de l’exploitant qui porte une part personnelle', () => {
  const note = piece({ type_piece: 'note_frais', part_personnelle_centimes: REPAS.personnelleCentimes })

  it('sa part personnelle se compense au compte de l’exploitant : seule la part déductible reste, face à lui', () => {
    const lignes = ecrire(note, releve([]), lues([note]))
    expect(lignes.map((l) => [l.date, l.compte, l.sens, l.montant])).toEqual([
      ['2026-03-10', '625700', 'debit', 15.9], ['2026-03-10', '108000', 'credit', 15.9],
    ])
    const analyse = analyser(auBrouillon(lignes), note, releve([]), lues([note]))
    expect([analyse.piecesDesynchronisees, analyse.groupesDesequilibres, analyse.piecesSansContrepartie]).toEqual([[], [], []])
    // Écrite avant la part : la charge entière et sa contrepartie, à régénérer.
    const hier = ecrire(note, releve([]), PARTS_PERSONNELLES_ABSENTES)
    expect(analyser(auBrouillon(hier), note, releve([]), lues([note])).piecesDesynchronisees.map((p) => p.id)).toEqual(['p-repas'])
  })

  it('remboursée en partie par la banque : chaque date équilibrée, l’écriture à jour ne se dit pas à régénérer', () => {
    const paiements = releve([mouvement({ id: 'm-remb', date: '2026-03-20', montant: -10 })])
    const lignes = ecrire(note, paiements, lues([note]))
    expect(centimesSignes(lignes)).toBe(0)
    for (const date of new Set(lignes.map((l) => l.date))) expect([date, centimesSignes(lignes.filter((l) => l.date === date))]).toEqual([date, 0])
    expect(lignes.filter((l) => l.compte === '625700').reduce((s, l) => s + Math.round(l.montant * 100), 0)).toBe(1590)
    const analyse = analyser(auBrouillon(lignes), note, paiements, lues([note]))
    expect([analyse.piecesDesynchronisees, analyse.groupesDesequilibres]).toEqual([[], []])
  })
})

describe('la pièce que sa part personnelle retient', () => {
  it('une part qui ne se partage pas : rien ne s’écrit, la génération la nomme, l’analyse ne la juge pas', () => {
    const faux = piece({ montant_ht: 100, montant_tva: 19, montant_ttc: 120, part_personnelle_centimes: 3000 })
    const paiements = releve([mouvement({ montant: -120 })])
    expect(refusDeLaPartPersonnelle(faux, lues([faux]), true, TRESORERIE)).toMatch(/^Sa part personnelle ne se partage pas/)
    expect(ecrire(faux, paiements, lues([faux]), true)).toEqual([])
    const generation = ecrituresAGenerer(D, [{ piece: faux, ...CIBLE }], [], true, paiements, TRESORERIE, null, BANQUES, lues([faux]))
    expect([generation.lignes, generation.pieces, generation.partsRetenues.map((r) => r.piece.id)]).toEqual([[], [], ['p-repas']])
    const hier = auBrouillon(ecrire(faux, paiements, PARTS_PERSONNELLES_ABSENTES, true))
    expect(analyser(hier, faux, paiements, lues([faux]), true).piecesDesynchronisees).toEqual([])
  })

  it('en engagement, une pièce partagée ne s’écrit pas encore (PARTNDE3-Q1) ; sans part, comme hier', () => {
    const ENGAGEMENT = modele('engagement')
    expect(refusDeLaPartPersonnelle(repas, lues([repas]), false, ENGAGEMENT)).toMatch(/engagement/)
    expect(ecrire(repas, PAYE_LE_12_MARS, lues([repas]), false, ENGAGEMENT)).toEqual([])
    const sansPart = piece({ id: 'p-sans' })
    expect(ecrire(sansPart, releve([mouvement({ piece_id: 'p-sans' })]), lues([repas, sansPart]), false, ENGAGEMENT)).toEqual(ecrire(sansPart, releve([mouvement({ piece_id: 'p-sans' })]), PARTS_PERSONNELLES_ABSENTES, false, ENGAGEMENT))
    expect(refusDeLaPartPersonnelle(repas, PARTS_PERSONNELLES_ABSENTES, false, ENGAGEMENT)).toBeNull()
  })
})

// PARTNDF-Q1 (A), réponse du cabinet du 07/12/2026 : « Retenir la pièce et le dire. » La note de l'exploitant qui porte une part et
// qu'un ancien rapprochement fait payer par le relevé ne s'écrit pas (son écriture ne s'équilibrerait pas au FEC,
// `partsPersonnellesDuFec.test.ts`) : la génération la retient et nomme le remède de NDF-Q1.
describe('la note de frais de l’exploitant à part qu’un ancien rapprochement fait payer par le relevé (PARTNDF-Q1)', () => {
  const note = piece({ type_piece: 'note_frais', part_personnelle_centimes: REPAS.personnelleCentimes })
  const remboursee = releve([mouvement({ id: 'm-remb', date: '2026-03-20', montant: -10 }), mouvement({ id: 'm-remb2', date: '2026-03-15', montant: -15 })])
  const generer = (p: Piece, paiements: PaiementsDesPieces, parts: PartsPersonnelles, m: ModeleComptable = TRESORERIE) =>
    ecrituresAGenerer(D, [{ piece: p, ...CIBLE }], [], false, paiements, m, null, BANQUES, parts)

  it('la génération la retient et dit la note, ses mouvements et le remède', () => {
    const generation = generer(note, remboursee, lues([note]))
    expect([generation.lignes, generation.pieces, generation.enAttenteDePaiement]).toEqual([[], [], []])
    expect(generation.partsRetenues.map((r) => r.piece.id)).toEqual(['p-repas'])
    expect(generation.partsRetenues[0].refus).toBe(`La note de frais de l’exploitant du 10/03/2026 (${formatMoney(25)}) porte une part `
      + 'personnelle, et un ancien rapprochement la fait payer par le mouvement du 15/03/2026 et du 20/03/2026 : son écriture ne '
      + 's’équilibrerait pas dans le FEC. Dans Banque, annulez le rapprochement, puis classez le mouvement en mouvement personnel ; '
      + 'la note s’écrira alors à sa date, face au compte de l’exploitant.')
    expect(refusDeLaNoteRembourseeAvecSaPart({ ...note, date_piece: null }, remboursee.get('p-repas') ?? [], lues([note]), false, 'tresorerie'))
      .toMatch(/^La note de frais de l’exploitant \(25,00/)
  })

  it('rien ne la retient sans rapprochement, sans part, les parts absentes, en engagement, ni pour un achat', () => {
    const paiements = remboursee.get('p-repas') ?? []
    expect(generer(note, releve([]), lues([note])).pieces.map((p) => p.id)).toEqual(['p-repas'])
    expect(refusDeLaNoteRembourseeAvecSaPart(note, [], lues([note]), false, 'tresorerie')).toBeNull()
    const sansPart = piece({ type_piece: 'note_frais' })
    expect(refusDeLaNoteRembourseeAvecSaPart(sansPart, paiements, lues([sansPart]), false, 'tresorerie')).toBeNull()
    expect(refusDeLaNoteRembourseeAvecSaPart(note, paiements, PARTS_PERSONNELLES_ABSENTES, false, 'tresorerie')).toBeNull()
    expect(generer(note, remboursee, PARTS_PERSONNELLES_ABSENTES).pieces.map((p) => p.id)).toEqual(['p-repas'])
    expect(refusDeLaNoteRembourseeAvecSaPart(note, paiements, lues([note]), false, 'engagement')).toBeNull()
    expect(refusDeLaNoteRembourseeAvecSaPart({ ...note, type_piece: 'achat' }, paiements, lues([note]), false, 'tresorerie')).toBeNull()
    // Une part qui ne se partage pas est retenue par sa propre raison, dite d'abord.
    const faux = piece({ type_piece: 'note_frais', montant_ht: 100, montant_tva: 19, montant_ttc: 120, part_personnelle_centimes: 3000 })
    expect(refusDeLaNoteRembourseeAvecSaPart(faux, paiements, lues([faux]), true, 'tresorerie')).toBeNull()
    expect(ecrituresAGenerer(D, [{ piece: faux, ...CIBLE }], [], true, remboursee, TRESORERIE, null, BANQUES, lues([faux])).partsRetenues[0].refus)
      .toMatch(/^Sa part personnelle ne se partage pas/)
  })
})

describe('les parts absentes, ou une pièce sans part : l’écriture d’hier, à l’octet', () => {
  // Les formes de paiement du lot : payée d'un coup, sur deux exercices, sans paiement, la note de frais en partie remboursée, un
  // assujetti, un avoir. Les parts lues sans part pour ces pièces, ou absentes, composent exactement la même chose.
  const cas: [string, Piece, PaiementsDesPieces, boolean][] = [
    ['payée d’un coup', piece(), PAYE_LE_12_MARS, false],
    ['sur deux exercices', piece({ date_piece: '2025-12-01', montant_ttc: 100 }), releve([
      mouvement({ id: 'm-dec', date: '2025-12-20', montant: -40 }), mouvement({ id: 'm-jan', date: '2026-01-10', montant: -60 })]), false],
    ['sans paiement', piece(), releve([]), false],
    ['note de frais remboursée en partie', piece({ type_piece: 'note_frais' }), releve([mouvement({ montant: -10 })]), false],
    ['assujetti', piece({ montant_ht: 100, montant_tva: 20, montant_ttc: 120 }), releve([mouvement({ montant: -120 })]), true],
    ['un avoir', piece({ montant_ttc: -30 }), releve([mouvement({ montant: 30 })]), false],
  ]
  const autrePiece = piece({ id: 'p-autre', part_personnelle_centimes: 500 })

  for (const [nom, p, paiements, assujetti] of cas) {
    it(nom, () => {
      const hier = ecrire(p, paiements, PARTS_PERSONNELLES_ABSENTES, assujetti)
      expect(JSON.stringify(ecrire(p, paiements, lues([p, autrePiece]), assujetti))).toBe(JSON.stringify(hier))
      expect(JSON.stringify(lignesChargeProduitPourPiece(D, p, CIBLE, assujetti, paiements.get(p.id) ?? [], PLAN_PAR_DEFAUT, PARTS_PERSONNELLES_ABSENTES)))
        .toBe(JSON.stringify(lignesChargeProduitPourPiece(D, p, CIBLE, assujetti, paiements.get(p.id) ?? [], PLAN_PAR_DEFAUT)))
      const brouillon = auBrouillon(hier)
      expect(analyser(brouillon, p, paiements, lues([p, autrePiece]), assujetti)).toEqual(analyser(brouillon, p, paiements, PARTS_PERSONNELLES_ABSENTES, assujetti))
    })
  }
})

// Filet du 01/01/2027 — la note de frais d'un repas entièrement personnel (filet-ecritures#1). Un repas de 5,20 € en 2026 : le seuil
// de 5,50 € (BOI-BNC-BASE-40-60-60) n'est pas atteint, rien n'est déductible, la part personnelle est le TTC entier. Au compte de
// l'exploitant, la part (débit) et la contrepartie (crédit) se compensent en un solde nul : aucune ligne, car la base refuse un
// montant nul, et une ligne à zéro ferait tomber tout le lot de « Générer », l'insertion étant d'un seul tenant.
describe('Filet du 01/01/2027 — la note de frais d’un repas entièrement personnel', () => {
  const SANDWICH = partDesRepas({ ttcCentimes: 520, nombreDeRepas: 1, millesime: 2026 })
  if (!SANDWICH.ok) throw new Error('le repas de 5,20 € ne se calcule plus')
  const sandwich = piece({ id: 'p-sandwich', type_piece: 'note_frais', montant_ttc: 5.2, part_personnelle_centimes: SANDWICH.personnelleCentimes })
  const note = piece({ id: 'p-note', type_piece: 'note_frais', part_personnelle_centimes: REPAS.personnelleCentimes })

  it('la part personnelle est le TTC entier, et le solde nul au 108000 ne fait aucune ligne', () => {
    expect(SANDWICH.personnelleCentimes).toBe(520)
    expect(ecrire(sandwich, releve([]), lues([sandwich]))).toEqual([])
  })

  it('« Générer » écarte la pièce sans ligne et écrit les autres du lot', () => {
    const parts = lues([sandwich, note])
    const generation = ecrituresAGenerer(D, [{ piece: sandwich, ...CIBLE }, { piece: note, ...CIBLE }], [], false, releve([]), TRESORERIE, null, BANQUES, parts)
    expect(generation.lignes.map((l) => [l.piece_id, l.compte, l.sens, l.montant])).toEqual([
      ['p-note', '625700', 'debit', 15.9], ['p-note', '108000', 'credit', 15.9],
    ])
    expect(generation.lignes.every((l) => l.montant > 0)).toBe(true)
    expect([generation.pieces.map((p) => p.id), generation.enAttenteDePaiement, generation.partsRetenues]).toEqual([['p-note'], [], []])
  })
})
