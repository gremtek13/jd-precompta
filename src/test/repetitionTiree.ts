import { PARTS_DES_BIENS_DES_CONTROLES_ABSENTES } from '../lib/partProfessionnelleDesBiensDesMoteurs'
import { VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS } from '../lib/vehiculesAuReelDesMoteurs'
// LA RÉPÉTITION TIRÉE D'UNE ANNÉE (MVP-D6, troisième passe) — l'année 2025 FICTIVE d'un praticien de santé BNC en trésorerie,
// exonéré de TVA, dossier basculé « ventes par les factures », TIRÉE d'une graine fixe (`tirage`) au lieu d'être écrite à la
// main : les montants et les dates changent avec la graine, la forme de l'année non. Le test (src/lib/repetitionDUneAnnee3.test.ts)
// n'y pose aucun chiffre attendu écrit à la main : il croise ce que deux modules disent de la même année (les invariants).
//
// Ce que la première passe (src/test/repetitionDUneAnnee.ts) n'a pas : une note de frais de l'exploitant remboursée par un
// virement personnel, une échéance Urssaf payée du compte PERSONNEL, la CARPIMKO et une régularisation datée (organisme, année
// payée, nature), un bien REPRIS sans pièce porté par la balance reprise, un emprunt et ses échéances, les paiements de
// l'assurance maladie importés et associés à leurs crédits, douze relevés mensuels (onze CSV et un OFX) dont un importé deux
// fois. Aucun nom : un patient dit « Particulier », un fournisseur « Fournisseur n ».
//
// `composer` rejoue la chaîne des écrans par les vrais moteurs, avec leurs vrais paramètres obligatoires (la façon de la
// première passe et de outils/charge/annee.mts) ; `Perturbation` retire un geste du cabinet, pour que le test vérifie que ce
// qu'il laisse « à faire » se dit, et cesse de se dire quand le geste est fait.

import type {
  ANouveau, Categorie, ControleReleveBancaire, CotisationDeclaree, EcritureBrouillon, Immobilisation, LigneBancaire, NatureImmobilisation,
  OperationCaisse, Piece, ImportAssuranceMaladie, PaiementAssuranceMaladie, VehiculeDossier,
} from '../lib/types'
import type { AssociationAssuranceMaladie } from '../lib/rapprochementAssuranceMaladie'
import type { EncaissementDesEcritures, FactureDesEcritures, SourcesDesEcrituresDeVente } from '../lib/ecrituresVentesFactureesEcran'
import { ecrituresDesVentesPourLa2035, etatsDesVentesFacturees, mouvementsClassesParEncaissements } from '../lib/ecrituresVentesFactureesEcran'
import type { LigneDeFacture } from '../lib/encaissementsFactures'
import type { PartVendue } from '../lib/ventesFacturees'
import { SANS_ACOMPTE, ventesFacturees } from '../lib/ventesFacturees'
import { genererEcheancier, type Emprunt, type LigneEcheancier } from '../lib/emprunts'
import { dotationDeLExercice, acquisitionsDesBiens, ecritureDeLaDotation } from '../lib/amortissements'
import { entierTire, tirage } from './encaissementsBatterie'
import { factureVendue } from './ventesFacturees'
import { modeleDeTest } from './modeles'
import { NON_VALIDEE } from './ecritures'
import { detectColumnMapping, lignesDeDonnees, parseCsv } from '../lib/csv'
import { AUCUNE_DECISION, interpreterReleve, partagerParMultiplicite, type ReglageDeLImport } from '../lib/importReleve'
import { decoderReleve, lireReleveOfxQif, REGLAGE_OFX_QIF } from '../lib/releveOfxQif'
import { controlerSolde, type ControleSolde } from '../lib/soldeReleve'
import { cotisationsComptees, ecritureDeLaCotisation } from '../lib/cotisationRapprochee'
import { ecritureDuPaiementPersonnel } from '../lib/cotisationPersonnelle'
import { concordance2035, type Concordance2035, SORTIES_ABSENTES_DE_LA_CONCORDANCE, sortiesDeLaConcordance } from '../lib/concordance2035'
import { calculerDeclaration2035, type Declaration2035 } from '../lib/declaration2035'
import { valeursDesCases } from '../lib/cases2035'
import { calculerBalance, ecrituresAGenerer, piecesAComptabiliser, type LigneBalance } from '../lib/ecritures'
import { ecritureDuMouvement } from '../lib/affectationBanque'
import { ecritureDuVirementPersonnel } from '../lib/virementPersonnel'
import { ecritureDuCompteDeBilan } from '../lib/compteDeBilan'
import { ecritureDuForfait } from '../lib/forfaitKilometrique'
import { ecritureDeLEcheance } from '../lib/echeanceEmprunt'
import { ecritureDeLOperation } from '../lib/caisse'
import { CHAMPS_BNC_NON_EXPORTES, formaterFec, numeroterFec, type ChampsBncDuFec, type NumerotationFec } from '../lib/fec'
import { CHAMPS_BNC_EXPORTES } from '../lib/champsBncExportes'
import type { FactureDuClient } from '../lib/champsBncDuFec'
import type { ModeDUnMouvement } from '../lib/modeDeReglement'
import { partsDuReleve } from '../lib/partsDuReleve'
import { pisteAudit, type LignePisteAudit } from '../lib/pisteAudit'
import { pointsDeLaChecklist, type PointATraiter } from '../lib/pointsDeLaChecklist'
import { prealablesDeValidation, type EtatDeValidation } from '../lib/prealablesValidation'
import { AUCUNE_SAISIE_2035 } from '../lib/saisies2035'
import { ventesDeLaChecklist } from '../lib/ventesDeLaChecklist'
import { paiementsDesPieces } from '../lib/rattachement'
import { lignesAuBrouillon, ecrituresDesVentesFacturees } from '../lib/ecrituresVentesFacturees'
import { recettesDeCaisseDuDossier, recettesPourLesMoteurs, type CaisseLue } from '../lib/recettesDeCaisse'
import { operationsDeCaisseDuDossier, operationsPourLesControles } from '../lib/controlesDeLaCaisse'
import { paiementsParLaCaisseDuDossier } from '../lib/paiementParLaCaisse'
import { ECRITURES_LIBRES_ABSENTES } from '../lib/ecrituresLibresDesExports'
import { AUCUNE_PIECE_CITEE } from '../lib/facturesSources'
import { banquesDuDossier } from '../lib/banqueDuMouvement'
import { INVENTAIRE_SANS_OBJET } from '../lib/inventaireDeLaValidation'
import { AUCUNE_CONSERVATION } from '../lib/departDuClient'
import { CONDITIONS_DES_SORTIES_SANS_OBJET, SORTIES_SANS_OBJET } from '../lib/sortiesDeLaValidation'
import { ouvertureBanque } from '../lib/aNouveaux'
import type { LectureDesControles } from '../lib/controlesAssuranceMaladie'
import { SORTIES_ABSENTES, type SortiesDuRegistre } from '../lib/sortieDImmobilisation'
import type { SortieEnBase } from '../lib/sortieDImmobilisationEnBase'
import { ecrituresAEnvoyer, etatDeLaSortieEcrite } from '../lib/etatDeLaSortieEcrite'
import { ROLES_DE_LA_SORTIE } from '../lib/rolesDeLaSortie'
import { VEHICULES_AU_REEL_ABSENTS } from '../lib/vehiculesAuReelDeLa2035'
import { PARTS_PERSONNELLES_ABSENTES, type PartsPersonnelles } from '../lib/partsPersonnellesDesMoteurs'
import type { EcritureLibreDesExports, EcrituresLibresDesExports } from '../lib/ecrituresLibresDesExports'
import type { VehiculesAuReel } from '../lib/vehiculesAuReelDeLa2035'
import type { VentilationBancaire, VehiculeAuReel } from '../lib/types'
import { ecritureDeLaVentilation } from '../lib/ventilationBanque'
import { dateDeLExtourne } from '../lib/ecrituresLibresDeLa2035'

export const D = '00000000-0000-4000-8000-000000003025'
export const ANNEE = 2025
export const OUVERTURE = `${ANNEE}-01-01`
export const FIN = `${ANNEE}-12-31`
export const MODELE = modeleDeTest('tresorerie')
export const PLAN = MODELE.plan
const ASSUJETTI = false
const BANQUES = banquesDuDossier({ etat: 'sans_objet' }, PLAN)
const deux = (n: number) => String(n).padStart(2, '0')
const idsCites = (lignes: readonly { ligne_bancaire_id: string | null }[]): Set<string> =>
  new Set(lignes.map((l) => l.ligne_bancaire_id).filter((id): id is string => id !== null))
const uuid = (genre: number, n: number) => `00000000-0000-4000-8${String(genre).padStart(3, '0')}-${String(n).padStart(12, '0')}`
const jour = (m: number, j: number) => `${ANNEE}-${deux(m)}-${deux(j)}`
const dernierJour = (m: number) => new Date(Date.UTC(ANNEE, m, 0)).getUTCDate()
export const c = (n: number) => Math.round(n * 100)

// ── Les catégories communes de la base (relevées le 08/11/2026, comme la première passe) ──────────────────────────────────
const categorie = (id: string, code: string, libelle: string, compte: string, poste: string, ordre: number): Categorie => ({
  id, dossier_id: null, code, libelle, ordre, compte_comptable: compte, poste_2035: poste,
})
export const ACHATS = categorie('a8bd39e8-2516-4fc1-ab4b-ae9b84800cfe', 'achats_fournisseurs', 'Achats fournisseurs', '606100', 'Achats', 10)
export const LOYER = categorie('bd740958-525d-4a6c-b214-aeb2e74742b5', 'loyer', 'Loyer', '613200', 'Loyers et charges locatives', 20)
export const FRAIS_BANCAIRES = categorie('bbb992f7-d8fe-44b8-a091-ae48fe654c15', 'frais_bancaires', 'Frais bancaires', '627000', 'Frais financiers', 70)
export const RECETTES = categorie('0373f5b5-28d2-4b9d-9737-086aa29ded59', 'ventes_prestations', 'Ventes / prestations', '706000', 'Recettes', 80)
export const AUTRE = categorie('e6d427ff-e012-4414-afd0-c8347e5b2911', 'autre', 'Autre', '628000', 'Divers', 90)
export const CATEGORIES: Categorie[] = [ACHATS, LOYER, FRAIS_BANCAIRES, RECETTES, AUTRE]
export const NATURE_MATERIEL: NatureImmobilisation = {
  id: uuid(9, 1), dossier_id: null, libelle: 'Matériel médical', duree_annees_defaut: 5, ordre: 1, compte_immobilisation: '215400',
}

// ── L'année ───────────────────────────────────────────────────────────────────────────────────────────────────────────
export type Classement =
  | { type: 'piece'; pieceId: string }
  | { type: 'categorie'; categorie: Categorie }
  | { type: 'cotisation'; cotisationId: string }
  | { type: 'encaissements'; factureId: string }
  | { type: 'caisse' }
  | { type: 'personnel' }
  | { type: 'emprunt'; echeance: LigneEcheancier; assurance: number }
  /** Un mouvement VENTILÉ (lib/ventilationBanque.ts) : une part par catégorie, ou la part personnelle (`categorie` nulle), signées
   *  comme le mouvement ; leur somme fait le mouvement. */
  | { type: 'ventile'; parts: readonly { categorie: Categorie | null; montant: number }[] }

export interface MouvementTire { date: string; libelle: string; montant: number; classement: Classement }
export interface FactureTiree { facture: FactureDesEcritures; ligne: LigneDeFacture; paiement: { moyen: 'virement' | 'especes'; date: string } | null }

export interface AnneeTiree {
  graine: number
  soldeOuverture: number
  pieces: Piece[]
  /** Les pièces de dépense que l'année compte (achats, note de frais, appareil), hors du doublon et de la pièce à valider. */
  noteDeFrais: Piece
  doublon: Piece
  aValider: Piece
  immobilisations: Immobilisation[]
  vehicules: VehiculeDossier[]
  cotisations: CotisationDeclaree[]
  factures: FactureTiree[]
  mouvements: MouvementTire[]
  operationsDeCaisse: OperationCaisse[]
  aNouveaux: ANouveau[]
  emprunts: Emprunt[]
  importAm: ImportAssuranceMaladie
  paiementsAm: PaiementAssuranceMaladie[]
  /** Pour chaque crédit de l'assurance maladie (son rang dans `mouvements`), les paiements qu'il règle. */
  paiementsDuCredit: Map<number, string[]>
  /** Des catégories que l'année cite en plus des cinq communes du tirage (le dossier de démonstration : ses charges courantes,
   *  outils/demonstration/chargesDuPraticien.mts) ; absentes, les cinq seules, comme hier. */
  categoriesEnPlus?: readonly Categorie[]
}

export function tirerLAnnee(graine: number): AnneeTiree {
  const suivant = tirage(graine)
  const entre = (a: number, b: number) => a + entierTire(suivant, b - a + 1)
  const euros = (a: number, b: number) => entre(c(a), c(b)) / 100

  // Les pièces.
  let rangPiece = 0
  const piece = (date: string, ttc: number, categorieId: string | null, tiers: string, o: Partial<Piece> = {}): Piece => {
    const n = rangPiece++
    return {
      id: uuid(1, n), dossier_id: D, uploaded_by: null, source: 'upload', storage_path: `${D}/piece-${n}.pdf`, nom_fichier: `piece-${n}.pdf`,
      storage_hash: `empreinte-${graine}-${n}`, date_piece: date, tiers, montant_ht: ttc, montant_tva: 0, montant_ttc: ttc, devise: 'EUR',
      montant_devise: null, taux_change: null, conversion_source: null, categorie_id: categorieId, sous_dossier_id: null, type_piece: 'achat',
      statut: 'validee', confiance: 'haute', superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
      identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null,
      part_personnelle_centimes: null, vente_hors_des_factures: false, updated_at: `${date}T10:00:00Z`, created_at: `${date}T10:00:00Z`, ...o,
    }
  }
  const mouvements: MouvementTire[] = []
  const m = (date: string, libelle: string, montant: number, classement: Classement) => mouvements.push({ date, libelle, montant, classement })

  // Des achats, chacun payé par une carte quelques jours après sa date ; le fournisseur tiré parmi six.
  const pieces: Piece[] = []
  const nbAchats = entre(18, 26)
  for (let i = 0; i < nbAchats; i++) {
    const mois = entre(1, 12)
    const j = entre(1, Math.min(24, dernierJour(mois) - 4))
    const p = piece(jour(mois, j), euros(12, 380), ACHATS.id, `Fournisseur ${entre(1, 6)}`)
    pieces.push(p)
    m(jour(mois, j + entre(0, 4)), `CB FOURNISSEUR ${i}`, -p.montant_ttc!, { type: 'piece', pieceId: p.id })
  }
  // Une pièce payée en espèces par la caisse (C8).
  const achatEnEspeces = piece(jour(3, 12), euros(20, 60), ACHATS.id, 'Fournisseur 7')
  pieces.push(achatEnEspeces)
  // La note de frais de l'exploitant : payée de sa poche, remboursée par un virement personnel du compte professionnel.
  const noteDeFrais = piece(jour(6, entre(2, 14)), euros(40, 160), AUTRE.id, 'Fournisseur 8', { type_piece: 'note_frais' })
  pieces.push(noteDeFrais)
  m(jour(6, 25), 'VIR REMBOURSEMENT FRAIS', -noteDeFrais.montant_ttc!, { type: 'personnel' })
  // Une seconde note, de décembre, remboursée en janvier 2026 : elle compte en 2025, à sa date (L1), sans mouvement de 2025.
  pieces.push(piece(jour(12, entre(10, 22)), euros(20, 90), AUTRE.id, 'Fournisseur 11', { type_piece: 'note_frais' }))
  // Une facture de fin décembre 2024, d'avant l'ouverture, payée le 3 janvier 2025 : en trésorerie, elle compte en 2025.
  const facture2024 = piece(`${ANNEE - 1}-12-${entre(25, 30)}`, euros(30, 200), ACHATS.id, 'Fournisseur 12')
  pieces.push(facture2024)
  m(jour(1, 3), 'CB FOURNISSEUR 2024', -facture2024.montant_ttc!, { type: 'piece', pieceId: facture2024.id })
  // L'appareil acheté dans l'année, immobilisé.
  const appareil = piece(jour(4, 1), euros(2400, 4800), null, 'Fournisseur 9')
  pieces.push(appareil)
  m(jour(4, 3), 'VIR FOURNISSEUR APPAREIL', -appareil.montant_ttc!, { type: 'piece', pieceId: appareil.id })
  // Le doublon probable : la photo du même ticket qu'un achat, déposée aussi (même fournisseur, même montant, deux jours
  // après) — et une pièce encore « à valider ». Ni l'une ni l'autre n'entrent dans l'année que le test valide.
  const premierAchat = pieces[0]
  const doublon = piece(premierAchat.date_piece!, premierAchat.montant_ttc!, ACHATS.id, premierAchat.tiers!, { storage_hash: `photo-${graine}` })
  const aValider = piece(jour(9, 9), euros(30, 90), ACHATS.id, 'Fournisseur 10', { statut: 'a_valider', confiance: 'moyenne' })

  const immobilisations: Immobilisation[] = [
    { id: uuid(7, 1), dossier_id: D, piece_id: appareil.id, nature_id: NATURE_MATERIEL.id, libelle: 'Appareil fictif', valeur: appareil.montant_ttc!,
      date_acquisition: jour(4, 1), date_mise_en_service: jour(4, 1), duree_annees: 5, created_at: `${jour(4, 2)}T10:00:00Z` },
    // Le bien REPRIS : acquis avant l'ouverture, sans pièce ; la balance reprise porte sa valeur et son amortissement cumulé.
    { id: uuid(7, 2), dossier_id: D, piece_id: null, nature_id: NATURE_MATERIEL.id, libelle: 'Table fictive reprise', valeur: euros(1500, 6000),
      date_acquisition: `${ANNEE - 3}-03-01`, date_mise_en_service: `${ANNEE - 3}-03-01`, duree_annees: 5, created_at: `${ANNEE}-01-05T10:00:00Z` },
  ]
  const vehicules: VehiculeDossier[] = [{
    id: uuid(10, 1), dossier_id: D, annee: ANNEE, modele: 'Voiture fictive', type: 'voiture', puissance_fiscale: entre(3, 7), bareme: 'bnc',
    motorisation: 'thermique', carburant: 'diesel', km_professionnel: entre(3000, 15000), inscrit_immobilisations: false,
    amortissements_a_reintegrer: null, created_at: `${FIN}T10:00:00Z`, updated_at: `${FIN}T10:00:00Z`,
  }]

  // Les cotisations : l'Urssaf chaque mois (CSG-CRDS au tiers environ), la CARPIMKO deux fois l'an, la régularisation de
  // l'année d'avant en novembre ; l'échéance d'octobre payée du compte personnel (aucun mouvement du relevé).
  let rangCotisation = 0
  const cotisation = (echeance: string, montant: number, csg: number, o: Partial<CotisationDeclaree> = {}): CotisationDeclaree => ({
    id: uuid(3, rangCotisation++), dossier_id: D, echeance, montant_appele: montant, montant_verse: montant, montant_csg_crds: csg,
    previsionnel: false, created_at: `${echeance}T08:00:00Z`, paiement_personnel_le: null, organisme: null, annee_payee: null, nature: null, ...o,
  })
  const cotisations: CotisationDeclaree[] = []
  for (let i = 1; i <= 12; i++) {
    const montant = euros(450, 850)
    const k = cotisation(jour(i, 5), montant, c(montant * 0.3) / 100, { organisme: 'urssaf', annee_payee: ANNEE, nature: 'provisionnelle' })
    if (i === 10) k.paiement_personnel_le = jour(10, 7)
    cotisations.push(k)
  }
  const regularisation = cotisation(jour(11, 20), euros(150, 600), euros(40, 140), { organisme: 'urssaf', annee_payee: ANNEE - 1, nature: 'regularisation' })
  const carpimko = [cotisation(jour(2, 10), euros(1200, 2200), 0, { organisme: 'carpimko', annee_payee: ANNEE, nature: 'provisionnelle' }),
    cotisation(jour(8, 10), euros(1200, 2200), 0, { organisme: 'carpimko', annee_payee: ANNEE, nature: 'provisionnelle' })]
  cotisations.push(regularisation, ...carpimko)
  for (const k of cotisations) {
    if (k.paiement_personnel_le) continue
    m(k.echeance, k.organisme === 'carpimko' ? 'PRLV CARPIMKO' : 'PRLV URSSAF', -k.montant_appele, { type: 'cotisation', cotisationId: k.id })
  }

  // Les factures aux patients : trois à cinq par mois, payées par virement (le plus souvent) ou en espèces ; la dernière de
  // décembre impayée au 31/12.
  let rangFacture = 0
  const factures: FactureTiree[] = []
  for (let i = 1; i <= 12; i++) {
    const nb = entre(3, 5)
    for (let k = 0; k < nb; k++) {
      const n = rangFacture++
      const date = jour(i, entre(1, 20))
      const montant = euros(40, 160)
      const f = factureVendue({ id: uuid(4, n), dossier_id: D, numero: `F${ANNEE}-${String(n + 1).padStart(4, '0')}`, date_emission: date, tiers_nom: 'Particulier' })
      const impayee = i === 12 && k === nb - 1
      const especes = !impayee && suivant() < 0.25
      const paiement = impayee ? null : { moyen: especes ? 'especes' as const : 'virement' as const, date: especes ? date : jour(i, Number(date.slice(8)) + entre(1, 6)) }
      factures.push({ facture: { ...f, montant_ttc: montant, tiers_siret: null }, ligne: { facture_id: f.id, ordre: 1, designation: 'Séance', quantite: 1, prix_unitaire_ht: montant, taux_tva: 0 }, paiement })
      if (paiement?.moyen === 'virement') m(paiement.date, `VIR SEPA HONORAIRES ${n}`, montant, { type: 'encaissements', factureId: f.id })
    }
  }

  // L'assurance maladie : deux à quatre journées comptables par mois, la part obligatoire et parfois la complémentaire, le
  // crédit de la journée deux jours après, classé en recette et associé à ses paiements.
  const importAm: ImportAssuranceMaladie = {
    id: uuid(13, 0), dossier_id: D, periode_du: OUVERTURE, periode_au: FIN, nombre_de_rejets: 0, montant_rejete_centimes: 0,
    importe_par: 'cabinet', importe_le: `${ANNEE + 1}-01-06T10:00:00Z`,
  }
  const paiementsAm: PaiementAssuranceMaladie[] = []
  const paiementsDuCredit = new Map<number, string[]>()
  let pa = 0
  for (let i = 1; i <= 12; i++) {
    const nb = entre(2, 4)
    const jours = [...new Set(Array.from({ length: nb }, () => entre(1, dernierJour(i) - 3)))].sort((a, b) => a - b)
    for (const j of jours) {
      const journee = jour(i, j)
      const dela: PaiementAssuranceMaladie[] = []
      const part = (genre: 'obligatoire' | 'complementaire', centimes: number): PaiementAssuranceMaladie => ({
        id: uuid(14, pa++), dossier_id: D, import_id: importAm.id, date_journee_comptable: journee, regime: 1, caisse: 751,
        organisme_complementaire: null, part: genre, montant_centimes: centimes, regularisations_centimes: 0, nombre_de_factures: entre(1, 9),
      })
      dela.push(part('obligatoire', entre(20_000, 260_000)))
      if (suivant() < 0.4) dela.push(part('complementaire', entre(2_000, 30_000)))
      paiementsAm.push(...dela)
      paiementsDuCredit.set(mouvements.length, dela.map((p) => p.id))
      m(jour(i, j + 2), `VIR CPAM 751 ${journee.slice(2).replaceAll('-', '')}`, dela.reduce((s, p) => s + p.montant_centimes, 0) / 100,
        { type: 'categorie', categorie: RECETTES })
    }
  }

  // Le loyer, les frais bancaires, le virement personnel de chaque mois.
  const loyer = euros(600, 1100)
  for (let i = 1; i <= 12; i++) {
    m(jour(i, 3), 'PRLV LOYER CABINET', -loyer, { type: 'categorie', categorie: LOYER })
    m(jour(i, 28), 'FRAIS TENUE DE COMPTE', -euros(4, 12), { type: 'categorie', categorie: FRAIS_BANCAIRES })
    m(jour(i, 27), 'VIR COMPTE PERSONNEL', -euros(1200, 2600), { type: 'personnel' })
  }

  // L'emprunt, débloqué le 15/07/2024 : les douze échéances de 2025, avec une assurance fixe.
  const emprunt: Emprunt = {
    id: uuid(15, 1), dossier_id: D, nom: 'Prêt fictif', organisme_preteur: null, capital_initial: entre(80, 300) * 100, taux_annuel: entre(20, 50) / 10,
    date_debut: `${ANNEE - 1}-07-15`, duree_mois: 60, created_at: `${ANNEE - 1}-07-15T10:00:00Z`, updated_at: `${ANNEE - 1}-07-15T10:00:00Z`,
  }
  const echeancier = genererEcheancier(emprunt)
  const assurance = euros(5, 15)
  for (const e of echeancier.filter((x) => x.date.startsWith(`${ANNEE}-`))) {
    m(e.date, 'PRLV ECHEANCE PRET', -(c(e.mensualite) + c(assurance)) / 100, { type: 'emprunt', echeance: e, assurance })
  }
  const capitalAu3112 = echeancier.filter((x) => x.date < OUVERTURE).at(-1)?.capitalRestant ?? emprunt.capital_initial

  // La caisse : une recette en espèces sans facture chaque mois, le paiement de l'achat en espèces, un prélèvement de
  // l'exploitant, et trois versements en banque qui ne la vident jamais sous zéro.
  let rangOperation = 0
  const operation = (o: Pick<OperationCaisse, 'genre' | 'date' | 'montant'> & Partial<OperationCaisse>): OperationCaisse => ({
    id: uuid(6, rangOperation++), dossier_id: D, categorie_id: null, taux_tva: null, encaissements_du_jour: null, piece_id: null,
    origine: 'client', remplace_id: null, cree_le: `${o.date}T18:00:00Z`, cree_par: null, retire_le: null, retire_par: null, ...o,
  })
  const operationsDeCaisse: OperationCaisse[] = [
    ...Array.from({ length: 12 }, (_, i) => operation({ genre: 'recette', date: jour(i + 1, 26), montant: euros(30, 120), categorie_id: RECETTES.id, encaissements_du_jour: [] })),
    operation({ genre: 'paiement', date: achatEnEspeces.date_piece!, montant: -achatEnEspeces.montant_ttc!, piece_id: achatEnEspeces.id }),
    operation({ genre: 'prelevement', date: jour(7, 30), montant: euros(10, 25) }),
  ]
  // Les entrées et sorties d'espèces, dans l'ordre des jours, pour verser en banque ce qui reste sans passer sous zéro.
  const mouvementsDeCaisse: { date: string; centimes: number }[] = [
    ...operationsDeCaisse.map((o) => ({ date: o.date, centimes: o.genre === 'prelevement' ? -c(o.montant) : c(o.montant) })),
    ...factures.filter((f) => f.paiement?.moyen === 'especes').map((f) => ({ date: f.paiement!.date, centimes: c(f.facture.montant_ttc) })),
  ]
  for (const versement of [jour(4, 30), jour(9, 30), jour(12, 29)]) {
    const solde = mouvementsDeCaisse.filter((x) => x.date <= versement).reduce((s, x) => s + x.centimes, 0)
    const verse = Math.floor(solde * 0.6 / 100) * 100
    if (verse <= 0) continue
    mouvementsDeCaisse.push({ date: versement, centimes: -verse })
    m(versement, 'VERSEMENT ESPECES', verse / 100, { type: 'caisse' })
  }

  // La balance reprise : la banque, le bien repris et son amortissement cumulé au 31/12/2024, l'emprunt restant dû, le
  // compte de l'exploitant pour solde.
  const soldeOuverture = euros(2000, 9000)
  const repris = immobilisations[1]
  const cumulRepris = [ANNEE - 3, ANNEE - 2, ANNEE - 1].reduce((s, a) => s + c(dotationDeLExercice(repris, a)), 0)
  const aNouveau = (n: number, compte: string, sens: 'debit' | 'credit', centimes: number, libelle: string): ANouveau => ({
    id: uuid(11, n), dossier_id: D, date: OUVERTURE, compte, compte_origine: compte, libelle, sens, montant: centimes / 100,
    source_nom: 'balance-2024.csv', source_empreinte: 'empreinte-balance', created_at: `${OUVERTURE}T09:00:00Z`, compte_lib: null, ecriture_lib: null,
  })
  const exploitant = c(soldeOuverture) + c(repris.valeur) - cumulRepris - c(capitalAu3112)
  const aNouveaux: ANouveau[] = [
    aNouveau(1, PLAN.banque, 'debit', c(soldeOuverture), 'Banque'),
    aNouveau(2, NATURE_MATERIEL.compte_immobilisation, 'debit', c(repris.valeur), 'Matériel'),
    aNouveau(3, '281540', 'credit', cumulRepris, 'Amortissements du matériel'),
    aNouveau(4, PLAN.emprunt, 'credit', c(capitalAu3112), 'Emprunt'),
    aNouveau(5, PLAN.exploitant, exploitant >= 0 ? 'credit' : 'debit', Math.abs(exploitant), "Compte de l'exploitant"),
  ]

  return {
    graine, soldeOuverture, pieces, noteDeFrais, doublon, aValider, immobilisations, vehicules, cotisations, factures,
    mouvements: [...mouvements].sort((a, b) => a.date.localeCompare(b.date)), operationsDeCaisse, aNouveaux, emprunts: [emprunt],
    importAm, paiementsAm, paiementsDuCredit: remapper(mouvements, paiementsDuCredit),
  }
}

// Les rangs des crédits de l'assurance maladie, du tableau d'écriture au relevé trié par date.
function remapper(ecrits: MouvementTire[], parRang: Map<number, string[]>): Map<number, string[]> {
  const tries = [...ecrits].sort((a, b) => a.date.localeCompare(b.date))
  return new Map([...parRang].map(([rang, ids]) => [tries.indexOf(ecrits[rang]), ids]))
}

// ── Les relevés mensuels, tels qu'une banque les exporte, et leur import par le chemin de l'onglet Banque ────────────────
const dateFr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
const francais = (centimes: number) => (Math.abs(centimes) / 100).toFixed(2).replace('.', ',')

export function releveDuMois(a: AnneeTiree, mois: number, forme: 'csv' | 'ofx'): string {
  const du = jour(mois, 1)
  const au = jour(mois, dernierJour(mois))
  const ouverture = c(a.soldeOuverture) + a.mouvements.filter((x) => x.date < du).reduce((s, x) => s + c(x.montant), 0)
  const ops = a.mouvements.filter((x) => x.date >= du && x.date <= au)
  const cloture = ouverture + ops.reduce((s, x) => s + c(x.montant), 0)
  if (forme === 'csv') {
    const solde = (date: string, centimes: number) => `${dateFr(date)};SOLDE AU ${dateFr(date)};${centimes < 0 ? francais(centimes) : ''};${centimes >= 0 ? francais(centimes) : ''}`
    return ['Date;Libellé;Débit;Crédit', solde(du, ouverture),
      ...ops.map((x) => `${dateFr(x.date)};${x.libelle};${x.montant < 0 ? francais(c(x.montant)) : ''};${x.montant > 0 ? francais(c(x.montant)) : ''}`),
      solde(au, cloture)].join('\r\n')
  }
  const entete = ['OFXHEADER:100', 'DATA:OFXSGML', 'VERSION:102', 'SECURITY:NONE', 'ENCODING:USASCII', 'CHARSET:1252',
    'COMPRESSION:NONE', 'OLDFILEUID:NONE', 'NEWFILEUID:NONE', ''].join('\r\n')
  const operations = ops.flatMap((x, i) => ['<STMTTRN>', `<TRNTYPE>${x.montant < 0 ? 'DEBIT' : 'CREDIT'}`, `<DTPOSTED>${x.date.replaceAll('-', '')}`,
    `<TRNAMT>${x.montant.toFixed(2)}`, `<FITID>M${mois}-${i}`, `<NAME>${x.libelle}`, '</STMTTRN>'])
  const stmtrs = ['<STMTRS>', '<CURDEF>EUR', '<BANKACCTFROM>', '<BANKID>99999', '<BRANCHID>00001', '<ACCTID>00012345678', '<ACCTTYPE>CHECKING',
    '</BANKACCTFROM>', '<BANKTRANLIST>', `<DTSTART>${du.replaceAll('-', '')}`, `<DTEND>${au.replaceAll('-', '')}`, ...operations, '</BANKTRANLIST>',
    '<LEDGERBAL>', `<BALAMT>${(cloture / 100).toFixed(2)}`, `<DTASOF>${au.replaceAll('-', '')}`, '</LEDGERBAL>', '</STMTRS>'].join('\r\n')
  return `${entete}\r\n<OFX>\r\n<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS><DTSERVER>20261105<LANGUAGE>FRA</SONRS></SIGNONMSGSRSV1>\r\n`
    + `<BANKMSGSRSV1>\r\n<STMTTRNRS><TRNUID>0<STATUS><CODE>0<SEVERITY>INFO</STATUS>\r\n${stmtrs}\r\n</STMTTRNRS>\r\n</BANKMSGSRSV1>\r\n</OFX>\r\n`
}

export interface LigneImportee { date: string; libelle: string; montant: number; source_fichier: string; libelle_brut: string | null }
export interface CompteRenduDImport { inserees: number; doublons: number; ecartees: number; controle: ControleSolde | null }

/** Le relevé en base d'un dossier, et l'import d'un fichier dans l'ordre de `ImportCsv` (BanqueTab.tsx). */
export class ReleveEnBase {
  lignes: LigneImportee[] = []
  controles = new Map<string, ControleSolde>()
  importer(nom: string, texte: string): CompteRenduDImport {
    const { texte: decode } = decoderReleve(new TextEncoder().encode(texte))
    const ofx = lireReleveOfxQif(decode)
    let rows: string[][]
    let reglage: ReglageDeLImport
    let ligneEnTete: number | null = null
    if (ofx) {
      if (ofx.refus !== null) throw new Error(`${nom} refusé : ${ofx.refus}`)
      rows = ofx.lignes as string[][]
      reglage = REGLAGE_OFX_QIF
    } else {
      rows = parseCsv(decode)
      const d = detectColumnMapping(rows)
      reglage = { colDate: d.colDate, colLibelle: d.colLibelle, hasHeader: d.hasHeader, format: d.format, colMontant: d.colMontant, colDebit: d.colDebit, colCredit: d.colCredit, colSolde: d.colSolde }
      ligneEnTete = d.ligneEnTete
    }
    const { donnees, retirees } = lignesDeDonnees(rows, reglage.hasHeader, ligneEnTete)
    const interpretation = interpreterReleve(donnees, reglage, AUCUNE_DECISION, retirees, '2099-12-31')
    const toInsert = interpretation.operations.map((o) => ({ date: o.date, libelle: o.libelle, montant: o.montant, source_fichier: nom, libelle_brut: o.brut }))
    const { nouvelles, dejaPresentes } = partagerParMultiplicite(toInsert, this.lignes)
    this.lignes.push(...nouvelles)
    const controle = controlerSolde(interpretation.soldesDuControle, toInsert)
    if (controle) this.controles.set(nom, controle)
    return { inserees: nouvelles.length, doublons: dejaPresentes, ecartees: interpretation.ecartees.length, controle }
  }
}

// ── La composition : la chaîne des écrans, par les vrais moteurs ───────────────────────────────────────────────────────
/** Un geste du cabinet laissé à faire, pour vérifier que la Vue d'ensemble le dit, et le tait une fois fait. */
export type Perturbation =
  | 'mouvement-libre' | 'piece-a-valider' | 'credit-am-non-associe' | 'doublon-valide' | 'aout-non-importe' | 'cotisation-non-rapprochee'
  | 'dotation-non-ecrite' | 'note-de-frais-rapprochee'

export interface Composition {
  releve: ReleveEnBase
  lignes: LigneBancaire[]
  /** Pour chaque ligne en base, le mouvement tiré qu'elle porte. */
  mouvementDeLaLigne: Map<string, MouvementTire>
  brouillon: EcritureBrouillon[]
  numerotation: NumerotationFec
  declaration: Declaration2035
  cases: Map<string, number>
  concordance: Concordance2035
  checklist: PointATraiter[]
  validation: EtatDeValidation
  fec: string
  piste: LignePisteAudit[]
  balance: LigneBalance[]
  /** LE FEC À VINGT-DEUX CHAMPS d'un BNC en trésorerie (`CHAMPS_BNC_EXPORTES` levé, ses entrées comme l'onglet Écritures les passe :
   *  les paiements des pièces, le registre des encaissements, les factures sans fiche, les cotisations, les ventilations, les
   *  acquisitions), sur le même brouillon que `fec` ; calculé à la demande (le FEC de l'expert-comptable, 24/12/2026). */
  vingtDeux: () => { numerotation: NumerotationFec; fec: string; paiements: ReturnType<typeof paiementsDesPieces> }
  /** Les entrées que les moteurs ont reçues, telles quelles : de quoi rejouer un autre écran ou une autre année sur la même
   *  année tirée (la quatrième passe, src/lib/repetitionDUneAnnee4.test.ts). */
  entrees: EntreesDeLaComposition
}

export interface EntreesDeLaComposition {
  encaissements: EncaissementDesEcritures[]
  parts: PartVendue[]
  sourcesEcritures: SourcesDesEcrituresDeVente
  caisseLue: CaisseLue
  paiementsDeLaCaisse: NonNullable<ReturnType<typeof paiementsParLaCaisseDuDossier>>
  recettesDeCaisse: NonNullable<ReturnType<typeof recettesPourLesMoteurs>>
  associations: AssociationAssuranceMaladie[]
  ventes: ReturnType<typeof ventesFacturees>
  ecrituresDesVentes: Extract<ReturnType<typeof ecrituresDesVentesPourLa2035>, { etat: 'pret' }>['ecritures']
  piecesValidees: Piece[]
}

export interface Options {
  perturbation?: Perturbation
  /** AVRIL RÉIMPORTÉ SOUS UN AUTRE FORMAT, ses doublons classés (la variante a2 de outils/repetition/enBase.mts, VALID-BANQUE-Q1) :
   *  chaque mouvement d'avril une seconde fois, en OFX, son libellé tronqué — le dédoublonnage de l'import ne le reconnaît pas —,
   *  classé par la catégorie de son original, ignoré sinon. Aucun contrôle pour cet OFX : la base n'en garde pas dans la variante. */
  avrilReimporte?: boolean
  /** L'ordre des entrées : une permutation des listes que les moteurs reçoivent (même contenu, autre ordre). */
  melanger?: <T>(liste: readonly T[]) => T[]
  /** LES SORTIES DU REGISTRE plantées dans l'année (le contre-calcul de la 2035, src/lib/contreCalcul2035.test.ts) : chaque bien
   *  sorti perd sa dotation du 31 décembre, l'écriture de sa sortie la porte jusqu'à la veille (comme outils/repetition/enBase.mts,
   *  12e) ; la 2035 et la concordance reçoivent les sorties lues. Absentes, l'année d'hier à l'octet. */
  sorties?: readonly SortieEnBase[]
  /** LES DERNIERS LOTS plantés dans l'année (le contre-calcul de la 2035, 24/12/2026) ; absents, l'année d'hier à l'octet.
   *  La part personnelle de pièces (PARTND, par pièce, en centimes TTC signés comme la pièce) : la génération la porte au compte
   *  de l'exploitant, la 2035 et la piste la lisent. */
  partsPersonnelles?: ReadonlyMap<string, number>
  /** Des écritures libres de l'expert (EL2) : leurs lignes au brouillon comme la base les pose (la constatation à sa date,
   *  l'extourne au 1er janvier suivant), la 2035, le FEC et la piste les lisent. */
  ecrituresLibres?: readonly EcritureLibreDesExports[]
  /** Des véhicules aux frais réels de l'année (la préparée 28) : la 2035 les lit (CC). */
  vehiculesAuReel?: readonly VehiculeAuReel[]
  /** Le mode de règlement que le cabinet pose sur un mouvement (EXP58-Q1, `lignes_bancaires.mode_reglement`) ; absent, aucun. */
  modeDeReglement?: (x: MouvementTire) => ModeDUnMouvement | null
}
/** Le plan de l'année tirée et les rôles de la sortie (657, 757, 462), que l'écran lit du catalogue. */
export const PLAN_DES_SORTIES = { ...PLAN, ...Object.fromEntries(ROLES_DE_LA_SORTIE.map((r) => [r.role, r.compteDefaut])) } as typeof PLAN

export function composer(a: AnneeTiree, o: Options = {}): Composition {
  const p = o.perturbation
  const categoriesDeLAnnee: Categorie[] = [...CATEGORIES, ...(a.categoriesEnPlus ?? [])]
  const mel = o.melanger ?? (<T,>(l: readonly T[]) => [...l])

  // Douze relevés mensuels, juin en OFX, mars importé deux fois (le second ne doit rien ajouter).
  const releve = new ReleveEnBase()
  for (let mois = 1; mois <= 12; mois++) {
    if (p === 'aout-non-importe' && mois === 8) continue
    const forme = mois === 6 ? 'ofx' : 'csv'
    releve.importer(`releve-${ANNEE}-${deux(mois)}.${forme}`, releveDuMois(a, mois, forme))
    if (mois === 3) releve.importer(`releve-${ANNEE}-03-bis.csv`, releveDuMois(a, 3, 'csv'))
  }

  // Chaque ligne importée retrouve son mouvement tiré par (date, libellé, montant), au plus une fois chacun.
  const restants = [...a.mouvements]
  const mouvementDeLaLigne = new Map<string, MouvementTire>()
  const lignesTirees = releve.lignes.map((l, i) => {
    const k = restants.findIndex((x) => x.date === l.date && x.libelle === l.libelle && c(x.montant) === c(l.montant))
    if (k < 0) throw new Error(`Ligne importée sans mouvement : ${l.date} ${l.libelle} ${l.montant}`)
    const x = restants.splice(k, 1)[0]
    return { l, x, id: uuid(2, i) }
  })
  const libre = (x: MouvementTire) => (p === 'mouvement-libre' && x === a.mouvements.find((y) => y.classement.type === 'categorie' && y.classement.categorie === LOYER))
    || (p === 'cotisation-non-rapprochee' && x === a.mouvements.find((y) => y.classement.type === 'cotisation'))
  const lignes: LigneBancaire[] = lignesTirees.map(({ l, x, id }) => {
    mouvementDeLaLigne.set(id, x)
    const k = libre(x) ? null : x.classement
    // La note de frais rapprochée à tort de son remboursement : le mouvement tient la pièce, rapproché, comme avant L1.
    const noteRapprochee = p === 'note-de-frais-rapprochee' && x.libelle === 'VIR REMBOURSEMENT FRAIS'
    return {
      id, dossier_id: D, compte_bancaire_id: 'cb-essai', date: l.date, libelle: l.libelle, montant: l.montant,
      statut: k === null ? 'non_rapprochee' : k.type === 'personnel' && !noteRapprochee ? 'ignoree' : 'rapprochee',
      piece_id: k?.type === 'piece' ? k.pieceId : noteRapprochee ? a.noteDeFrais.id : null,
      cotisation_id: k?.type === 'cotisation' ? k.cotisationId : null,
      categorie_id: k?.type === 'categorie' ? k.categorie.id : null, taux_tva: null, prelevement_personnel: k?.type === 'personnel' && !noteRapprochee,
      emprunt_id: k?.type === 'emprunt' ? a.emprunts[0].id : null, emprunt_echeance: k?.type === 'emprunt' ? k.echeance.numero : null,
      emprunt_interets: k?.type === 'emprunt' ? k.echeance.interets : null, emprunt_assurance: k?.type === 'emprunt' ? k.assurance : null,
      ventilee: k?.type === 'ventile', reglement_groupe: false, compte_bilan: k?.type === 'caisse' ? PLAN.caisse : null, declaration_tva_id: null,
      id_externe: null, source_fichier: l.source_fichier, libelle_brut: l.libelle_brut, created_at: `${ANNEE + 1}-01-05T10:00:00Z`,
      encaissements_de_factures: k?.type === 'encaissements',
      ...(o.modeDeReglement ? { mode_reglement: o.modeDeReglement(x) } : {}),
    }
  })
  const ventilations: VentilationBancaire[] = lignes.flatMap((l) => {
    const x = mouvementDeLaLigne.get(l.id)?.classement
    if (x?.type !== 'ventile') return []
    return x.parts.map((part, i) => ({
      id: uuid(20, lignes.indexOf(l) * 10 + i), dossier_id: D, ligne_bancaire_id: l.id, categorie_id: part.categorie?.id ?? null,
      part_personnelle: part.categorie === null, montant: part.montant, taux_tva: null, created_at: `${ANNEE + 1}-01-05T10:00:00Z`,
    }))
  })
  const partsPersonnelles: PartsPersonnelles = o.partsPersonnelles === undefined ? PARTS_PERSONNELLES_ABSENTES : { etat: 'lues', parPiece: o.partsPersonnelles }
  const ecrituresLibres: EcrituresLibresDesExports = o.ecrituresLibres === undefined ? ECRITURES_LIBRES_ABSENTES : { etat: 'lues', ecritures: o.ecrituresLibres, auteurs: new Map() }
  const vehiculesAuReel: VehiculesAuReel = o.vehiculesAuReel === undefined ? VEHICULES_AU_REEL_ABSENTS : { etat: 'lus', vehicules: o.vehiculesAuReel }
  const doublonsDAvril = !o.avrilReimporte ? [] : lignes.filter((l) => l.date.startsWith(`${ANNEE}-04`)).map((l, i) => {
    const categorie = l.categorie_id === null ? null : categoriesDeLAnnee.find((k) => k.id === l.categorie_id) ?? null
    const ligne: LigneBancaire = {
      ...l, id: uuid(19, i), libelle: `${l.libelle.toUpperCase().slice(0, 16)} OFX`, source_fichier: `releve-${ANNEE}-04.ofx`, libelle_brut: null,
      statut: categorie === null ? 'ignoree' : 'rapprochee', piece_id: null, cotisation_id: null, categorie_id: categorie?.id ?? null,
      prelevement_personnel: false, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, compte_bilan: null,
      encaissements_de_factures: false,
    }
    return { ligne, categorie }
  })
  lignes.push(...doublonsDAvril.map((x) => x.ligne))
  const ligneDuMouvement = (x: MouvementTire) => lignes.find((l) => mouvementDeLaLigne.get(l.id) === x) ?? null

  // Les pièces : le doublon validé, ou la pièce à valider, selon la perturbation.
  const piecesValidees = mel([...a.pieces, ...(p === 'doublon-valide' ? [a.doublon] : [])])
  const piecesAValider = p === 'piece-a-valider' ? [a.aValider] : []

  // Les encaissements des factures.
  const encaissements: EncaissementDesEcritures[] = []
  const parts: PartVendue[] = []
  a.factures.forEach((f, n) => {
    if (!f.paiement) return
    const mouvement = a.mouvements.find((x) => x.classement.type === 'encaissements' && x.classement.factureId === f.facture.id)
    const e: EncaissementDesEcritures = {
      id: uuid(5, n), dossier_id: D, facture_id: f.facture.id, date_encaissement: f.paiement.date, montant: f.facture.montant_ttc,
      moyen: f.paiement.moyen, ligne_bancaire_id: mouvement ? ligneDuMouvement(mouvement)?.id ?? null : null,
      annule_id: null, cree_le: `${f.paiement.date}T19:00:00Z`, retire_le: null, cree_par: null, compte_contrepartie: null,
    }
    encaissements.push(e)
    parts.push({ encaissement_id: e.id, dossier_id: D, taux: 0, montant: e.montant })
  })
  const factures = mel(a.factures.map((f) => f.facture))
  const lignesDeFacture = mel(a.factures.map((f) => f.ligne))
  const lignesMelangees = mel(lignes)

  // La chaîne de l'onglet Clôture, sur des lectures faites en entier.
  const caisseLue: CaisseLue = { dossierId: D, enBase: true, lignes: mel(a.operationsDeCaisse), complete: true, motif: null }
  const recettesDeCaisse = recettesPourLesMoteurs(recettesDeCaisseDuDossier(caisseLue, D, categoriesDeLAnnee, ASSUJETTI))
  const operationsDeCaisse = operationsPourLesControles(operationsDeCaisseDuDossier(caisseLue, D))
  const paiementsDeLaCaisse = paiementsParLaCaisseDuDossier(caisseLue, D)
  if (recettesDeCaisse === null || operationsDeCaisse === null || paiementsDeLaCaisse === null) throw new Error('La caisse ne se lit pas.')
  const paiements = paiementsDesPieces(lignesMelangees, [], [], paiementsDeLaCaisse)
  const partsReleve = partsDuReleve(lignesMelangees, categoriesDeLAnnee, mel(ventilations), ASSUJETTI)
  const cotisations = mel(a.cotisations)
  const comptees = cotisationsComptees(cotisations, lignesMelangees, MODELE.mode)
  const ventes = ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE, dossierId: D, factures, lignes: lignesDeFacture, encaissements: mel(encaissements), parts: mel(parts), acomptes: SANS_ACOMPTE })
  // TOUS les mouvements du relevé, comme `lireLesSourcesDesEcrituresDeVente` les lit (lib/ecrituresVentesFactureesLecture.ts) :
  // un mouvement réservé à un encaissement, pas encore classé, en est — sans lui, les préalables ne disent pas
  // `mouvements-reserves`, le refus que la base oppose (la répétition en base, outils/repetition/enBase.mts, 01/12/2026).
  const mouvementsDesEncaissements = lignesMelangees
  const sourcesEcritures: SourcesDesEcrituresDeVente = {
    piecesCitees: AUCUNE_PIECE_CITEE, dossierId: D, factures, lignes: lignesDeFacture, encaissements, parts, mouvements: mouvementsDesEncaissements, exemplaires: [], reprises: [],
  }
  const pourLa2035 = ecrituresDesVentesPourLa2035({
    dossierId: D, ventesParLesFactures: true, facturesSources: ventes.sources, lecture: { dossierId: D, etat: 'lue', sources: sourcesEcritures },
    mode: MODELE.mode, plan: PLAN, banques: BANQUES,
  })
  if (pourLa2035.etat !== 'pret') throw new Error(`Les écritures des ventes ne sont pas prêtes : ${pourLa2035.etat}`)

  // Le brouillon, composé par les moteurs, comme chaque geste l'écrit (dans l'ordre de la première passe).
  let e = 0
  const ecriture = (x: Pick<EcritureBrouillon, 'date' | 'compte' | 'libelle' | 'montant' | 'sens'> & Partial<EcritureBrouillon>): EcritureBrouillon => ({
    ...NON_VALIDEE, id: uuid(8, e++), dossier_id: D, statut: 'proposee',
    created_at: `${ANNEE + 1}-01-10T10:00:00Z`, piece_id: null, ligne_bancaire_id: null, immobilisation_id: null, vehicule_id: null,
    declaration_tva_id: null, cotisation_id: null, encaissement_id: null, facture_id: null, operation_caisse_id: null, ...x,
  })
  const immobilisations = mel(a.immobilisations)
  const acquisitions = acquisitionsDesBiens(immobilisations, [NATURE_MATERIEL], OUVERTURE)
  const generation = ecrituresAGenerer(D, piecesAComptabiliser(piecesValidees, categoriesDeLAnnee, acquisitions, ventes.sources), [], ASSUJETTI, paiements, MODELE, null, BANQUES, partsPersonnelles)
  const brouillon: EcritureBrouillon[] = generation.lignes.map((l) => ecriture(l))
  for (const l of lignes) {
    const tire = mouvementDeLaLigne.get(l.id)
    if (l.statut === 'non_rapprochee' || tire === undefined) continue
    const x = tire.classement
    const composees = x.type === 'categorie' ? ecritureDuMouvement(l, x.categorie.compte_comptable!, null, PLAN)
      : x.type === 'cotisation' ? ecritureDeLaCotisation(l, a.cotisations.find((k) => k.id === x.cotisationId)!, MODELE.mode, PLAN)
        : x.type === 'personnel' ? (l.piece_id ? [] : ecritureDuVirementPersonnel(l, MODELE))
          : x.type === 'caisse' ? ecritureDuCompteDeBilan(l, PLAN.caisse, PLAN)
            : x.type === 'emprunt' ? ecritureDeLEcheance(l, { echeance: x.echeance.numero, interets: x.echeance.interets, assurance: x.assurance }, PLAN)
              : x.type === 'ventile' ? ecritureDeLaVentilation(l, ventilations.filter((v) => v.ligne_bancaire_id === l.id), categoriesDeLAnnee, MODELE, ASSUJETTI) ?? []
                : []
    for (const k of composees) brouillon.push(ecriture({ date: l.date, ...k, ligne_bancaire_id: l.id }))
  }
  // Les doublons d'avril classés comme leur original : l'écriture d'`affecter_mouvement_bancaire`, que la variante a2 passe.
  for (const { ligne, categorie } of doublonsDAvril) {
    if (categorie !== null) for (const k of ecritureDuMouvement(ligne, categorie.compte_comptable!, null, PLAN)) brouillon.push(ecriture({ date: ligne.date, ...k, ligne_bancaire_id: ligne.id }))
  }
  // L'échéance payée du compte personnel : l'écriture que `enregistrer_paiement_personnel_cotisation` vérifie, à la date saisie.
  for (const k of a.cotisations.filter((x) => x.paiement_personnel_le)) {
    for (const l of ecritureDuPaiementPersonnel(k, MODELE)) brouillon.push(ecriture({ date: k.paiement_personnel_le!, ...l, cotisation_id: k.id }))
  }
  for (const op of a.operationsDeCaisse) {
    if (op.genre === 'paiement') continue
    const aEcrire = { genre: op.genre, date: op.date, montant: op.montant, taux_tva: op.taux_tva, categorie: op.genre === 'recette' ? categoriesDeLAnnee.find((k) => k.id === op.categorie_id)! : null }
    for (const k of ecritureDeLOperation(aEcrire, MODELE)) brouillon.push(ecriture({ date: op.date, ...k, operation_caisse_id: op.id }))
  }
  const composition = ecrituresDesVentesFacturees({
    sources: { dossierId: D, factures, lignes: lignesDeFacture, encaissements, parts },
    mouvements: mouvementsDesEncaissements, comptesDeContrepartie: new Map(), exemplaires: [], mode: MODELE.mode, plan: PLAN, banques: BANQUES,
  })
  for (const v of composition.ecritures) for (const k of lignesAuBrouillon(D, v)) brouillon.push(ecriture(k))
  const sortiesPlantees = o.sorties ?? []
  for (const bien of a.immobilisations) {
    if (p === 'dotation-non-ecrite' && bien.piece_id === null) continue
    if (sortiesPlantees.some((x) => x.immobilisation_id === bien.id)) continue
    for (const k of ecritureDeLaDotation(bien, NATURE_MATERIEL.compte_immobilisation, ANNEE, OUVERTURE, PLAN)) brouillon.push(ecriture({ date: FIN, ...k, immobilisation_id: bien.id }))
  }
  for (const sortie of sortiesPlantees) {
    const bien = a.immobilisations.find((b) => b.id === sortie.immobilisation_id)!
    const etat = etatDeLaSortieEcrite({
      sortie, bien, compteImmobilisation: NATURE_MATERIEL.compte_immobilisation, mode: MODELE.mode, ouverture: OUVERTURE, frontiere: null, aujourdhui: FIN,
      plan: PLAN_DES_SORTIES, lignesDesSorties: [], dotationsDuBien: [],
    })
    const lignesDeLaSortie = ecrituresAEnvoyer(etat)
    if (lignesDeLaSortie === null) throw new Error(`La sortie ne s’écrit pas : ${JSON.stringify(etat)}`)
    for (const k of lignesDeLaSortie) brouillon.push(ecriture({ date: sortie.date_sortie, ...k, sortie_id: sortie.id }))
  }
  const sortiesLues: SortiesDuRegistre = o.sorties === undefined ? SORTIES_ABSENTES : { etat: 'lues', sorties: o.sorties }
  for (const v of a.vehicules) for (const k of ecritureDuForfait(v, MODELE, null) ?? []) brouillon.push(ecriture({ date: FIN, ...k, vehicule_id: v.id }))
  // Les écritures libres, comme `enregistrer_ecriture_libre` les pose : la constatation à sa date, l'extourne au lendemain du 31/12.
  for (const el of o.ecrituresLibres ?? []) {
    const dates: [string, boolean][] = [[el.date, false], ...(el.avec_extourne ? [[dateDeLExtourne(el.date), true] as [string, boolean]] : [])]
    for (const [date, inverse] of dates) {
      if (date > FIN) continue // l'extourne appartient à l'exercice suivant, hors du FEC de l'année
      for (const l of el.lignes) {
        const sens = inverse ? (l.sens === 'debit' ? 'credit' : 'debit') : l.sens
        brouillon.push(ecriture({ date, compte: l.compte, sens, montant: l.centimes / 100, libelle: inverse ? `Extourne — ${el.libelle}` : el.libelle, ecriture_libre_id: el.id }))
      }
    }
  }
  const brouillonMelange = mel(brouillon)

  const declaration = calculerDeclaration2035(ANNEE, piecesValidees, categoriesDeLAnnee, immobilisations, comptees, a.vehicules, ASSUJETTI, paiements, partsReleve, [], PLAN, ventes, pourLa2035.ecritures, recettesDeCaisse, ecrituresLibres, partsPersonnelles, sortiesLues, vehiculesAuReel)
  const contexteConcordance = {
    piecesValidees: new Set(piecesValidees.map((x) => x.id)), piecesImmobilisees: new Set(a.immobilisations.map((i) => i.piece_id ?? '')),
    mouvementsDesVentesFacturees: mouvementsClassesParEncaissements(lignesMelangees),
  }
  const concordance = concordance2035(declaration, brouillonMelange, contexteConcordance, null,
    o.sorties === undefined ? SORTIES_ABSENTES_DE_LA_CONCORDANCE : sortiesDeLaConcordance(sortiesLues, immobilisations, PLAN_DES_SORTIES, null))
  const lectureDesSources = { dossierId: D, etat: 'lue' as const, sources: sourcesEcritures }
  const facturesEmises = factures.map((f) => ({ ...f, emetteur_siret: null, superpdp_invoice_id: null }))
  const controlesReleves: ControleReleveBancaire[] = [...releve.controles].map(([nom, k], i) => ({
    id: uuid(12, i), dossier_id: D, compte_bancaire_id: 'cb-essai', source_fichier: nom, solde_initial: k.soldeInitial,
    solde_final: k.soldeFinal, somme_mouvements: k.sommeMouvements, ecart: k.ecart, coherent: k.coherent,
    periode_debut: k.dateInitiale, periode_fin: k.dateFinale, created_at: `${ANNEE + 1}-01-05T10:00:00Z`,
  }))
  const associations: AssociationAssuranceMaladie[] = []
  for (const [rang, ids] of a.paiementsDuCredit) {
    const ligne = ligneDuMouvement(a.mouvements[rang])
    if (!ligne) continue
    if (p === 'credit-am-non-associe' && rang === [...a.paiementsDuCredit.keys()][0]) continue
    for (const pid of ids) associations.push({ id: uuid(16, associations.length), dossier_id: D, paiement_id: pid, ligne_bancaire_id: ligne.id, associe_par: 'cabinet', associe_le: `${ANNEE + 1}-01-07T10:00:00Z` })
  }
  const luAm: LectureDesControles = {
    etat: 'lus', imports: { lignes: [a.importAm], complete: true, motif: null },
    paiements: { lignes: mel(a.paiementsAm), complete: true, motif: null }, associations: { lignes: mel(associations), complete: true, motif: null },
  }
  const offre = { codeNaf: '86.90E', moduleOuvert: true }

  const checklist = pointsDeLaChecklist({
    notesDeFrais: { etat: 'sans_objet' as const }, facturesDejaPayees: { etat: 'sans_objet' as const },
    piecesValidees, piecesAValider, cotisations, lignes: lignesMelangees, relevesIncoherents: controlesReleves.filter((k) => !k.coherent), controlesReleves, comptesBancaires: { etat: 'sans_objet' }, doublonsTexte: [],
    immobilisations, natures: [NATURE_MATERIEL], categories: categoriesDeLAnnee, ecritures: brouillonMelange, emprunts: a.emprunts, ventilations,
    ventilationsPartielles: false, reglements: [], reglementsPartiels: false, paiementsPartiels: false, lettragesManuels: [], vehicules: a.vehicules,
    declarationsTva: [], declarationsPartielles: false, facturesEmises, transmissions: [], jumellesPartielles: false,
    facturesSources: ventes.sources, info: null, infoInconnue: null, anneesCloturees: [], ouverture: ouvertureBanque(a.aNouveaux, new Set([PLAN.banque])), ouvertureIncomplete: null,
    aNouveaux: a.aNouveaux, soldesReportes: [], entreesDeLOuvertureIncompletes: null, ventesFacturees: lectureDesSources, caisse: caisseLue,
    entreesDeLaCaisseIncompletes: null, entreesDeLaDas2Incompletes: null, entreesDesRapprochementsIncompletes: null, entreesDeLaRepriseDesBiensIncompletes: null, entreesDesCumulsApresLaValidationIncompletes: null, inventaire: { etat: 'sans_objet' },
    assuranceMaladie: { lu: luAm, releveComplet: true }, bordereauxDeposes: null, numerosDeSecuriteSociale: null, facturesHorsPlateforme: null, libellesARegenererEnSante: null, franchise: null, fichesHorsDeFrance: null, vehiculesAuReel: VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS, partsDesBiens: PARTS_DES_BIENS_DES_CONTROLES_ABSENTES, ecrituresLibres, sorties: SORTIES_ABSENTES, conditionsDesSorties: CONDITIONS_DES_SORTIES_SANS_OBJET,
  }, {
    assujettiTva: ASSUJETTI, periodiciteTva: 'mensuelle', statutTva: 'exonere', modele: MODELE, frontiere: null, anneesValidees: [],
    aujourdHui: FIN, anneeCourante: ANNEE, moisEcoules: 12, premierJourDuMois: `${ANNEE}-12-01`, premiereAnneeTenue: null, offreAssuranceMaladie: offre,
  }).tousLesPointsATraiter

  const validation = prealablesDeValidation({
    notesDeFrais: { etat: 'sans_objet' as const }, facturesDejaPayees: { etat: 'sans_objet' as const },
    annee: ANNEE, anneeCourante: ANNEE + 1, aujourdHui: `${ANNEE + 1}-01-20`, modele: MODELE, assujettiTva: ASSUJETTI, anneesValidees: [],
    lectureIncomplete: null, ecrituresLibres, piecesValidees, piecesAValider, categories: categoriesDeLAnnee, immobilisations,
    natures: [NATURE_MATERIEL], ecritures: brouillonMelange, lignes: lignesMelangees, ventilations, reglements: [], encaissees: [], cotisations,
    vehicules: a.vehicules, emprunts: a.emprunts, aNouveaux: a.aNouveaux, soldesReportes: [], declarationsTva: [], periodiciteTva: 'mensuelle',
    comptesBancaires: { etat: 'sans_objet' }, controlesReleves, doublonsTexte: [], facturesEmises, transmissions: [], facturesSources: ventes.sources, piecesCitees: ventes.piecesCitees,
    etatsDesVentes: etatsDesVentesFacturees({ sources: sourcesEcritures, brouillon: brouillonMelange, mode: MODELE.mode, plan: PLAN, banques: BANQUES, anneesValidees: [], ventesParLesFactures: true }),
    ventesDeLaChecklist: ventesDeLaChecklist(lectureDesSources, null), operationsDeCaisse, champsBnc: CHAMPS_BNC_NON_EXPORTES,
    declaration, saisies2035: AUCUNE_SAISIE_2035, inventaire: INVENTAIRE_SANS_OBJET, conservation: AUCUNE_CONSERVATION, sorties: SORTIES_SANS_OBJET, conditionsDesSorties: CONDITIONS_DES_SORTIES_SANS_OBJET, concordance,
    // Ce qui cite les mouvements (VALID-RELEVE-Q2 (A)) : ce que l'année tirée porte — les écritures, les encaissements et les
    // ventilations ; ni précision, ni pièce proposée, ni association à l'assurance maladie, ni règlement groupé.
    citationsDuRemede: {
      encaissements: idsCites(encaissements), ecritures: idsCites(brouillonMelange), precisions: new Set(), justificatifs: new Set(),
      assuranceMaladie: new Set(), ventilations: idsCites(ventilations), reglementsGroupes: new Set(),
    },
  })

  const numerotation = numeroterFec(brouillonMelange, piecesValidees, categoriesDeLAnnee, a.aNouveaux, MODELE, lignesMelangees, composition.ecritures, operationsDeCaisse, CHAMPS_BNC_NON_EXPORTES, ecrituresLibres)
  const fec = formaterFec(numerotation, new Map(), MODELE.mode)
  const vingtDeux = () => {
    // Aucune fiche de client dans l'année tirée (EXP58-Q2) : chaque facture garde l'identification d'hier.
    const facturesDuClient: FactureDuClient[] = factures.map((f) => ({
      id: f.id, numero: f.numero, statut: f.statut, tiers_siret: f.tiers_siret, source_de_la_vente: f.source_de_la_vente, codeDuClient: null,
    }))
    if (CHAMPS_BNC_EXPORTES === null) throw new Error('Le drapeau des quatre champs est baissé.')
    const champs: ChampsBncDuFec = { etat: 'exportes', entrees: {
      choix: CHAMPS_BNC_EXPORTES, paiements, registre: encaissements, factures: facturesDuClient, cotisations, ventilations, acquisitions, plan: PLAN,
    } }
    const n = numeroterFec(brouillonMelange, piecesValidees, categoriesDeLAnnee, a.aNouveaux, MODELE, lignesMelangees, composition.ecritures, operationsDeCaisse, champs, ecrituresLibres)
    return { numerotation: n, fec: formaterFec(n, new Map(), MODELE.mode), paiements }
  }
  const piste = pisteAudit(brouillonMelange, piecesValidees, lignesMelangees, a.aNouveaux, {
        ouverture: OUVERTURE,
    immobilisations, factures: piecesValidees, vehicules: a.vehicules, caisse: operationsDeCaisse, plan: PLAN, banques: BANQUES,
    ventes: { ecritures: composition.ecritures, factures, encaissements, exemplaires: [], transmissions: [], piecesCitees: AUCUNE_PIECE_CITEE },
    ecrituresLibres,
  }, partsPersonnelles)
  return {
    releve, lignes, mouvementDeLaLigne, brouillon, numerotation, declaration, cases: valeursDesCases(declaration, AUCUNE_SAISIE_2035).valeurs, concordance,
    checklist, validation, fec, vingtDeux, piste, balance: calculerBalance(brouillon, categoriesDeLAnnee, a.aNouveaux),
    entrees: {
      encaissements, parts, sourcesEcritures, caisseLue, paiementsDeLaCaisse, recettesDeCaisse, associations, ventes,
      ecrituresDesVentes: pourLa2035.ecritures, piecesValidees,
    },
  }
}
