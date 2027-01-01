import { analyserEcritures, attendSonPaiement, ecrituresSansObjet, piecesAComptabiliser, refusDeLaPartPersonnelle } from './ecritures'
import { estOuvert, MODULE_DE_L_ONGLET, type Module, type ModuleOptionnel } from './modulesDuCabinet'
import { banquesDuDossier, refusDesBanquesDesPaiements } from './banqueDuMouvement'
import {
  detailDesNotesRapprochees, estNoteDeLExploitant, horsDesNotesDeLExploitant, LIBELLE_NOTES_RAPPROCHEES, notesDeFraisRapprochees,
  refusDeLaNoteRembourseeAvecSaPart,
} from './noteDeFraisEnTresorerie'
import {
  detailDesJustificatifsARanger, justificatifsARanger, LIBELLE_JUSTIFICATIFS_A_RANGER, type NotesDeFraisDesControles,
} from './notesDeFraisEnComptabilite'
import {
  dejaPayeesSansEncaissement, detailDesDejaPayeesSansEncaissement, LIBELLE_DEJA_PAYEES_SANS_ENCAISSEMENT, type DejaPayeesDesControles,
} from './dejaPayeesSansEncaissement'
import {
  detailDesVehiculesAReprendre, MESSAGE_DES_VEHICULES_A_REPRENDRE, vehiculesAReprendreDuDossier, vehiculesAuReelDeLaRevue,
  type VehiculesAuReelDesControles,
} from './vehiculesAuReelDesMoteurs'
import {
  detailDesPartsDesBiensAReprendre, MESSAGE_DES_PARTS_DES_BIENS_A_REPRENDRE, partsDesBiensAReprendreDuDossier, partsDesBiensDeLaRevue,
  type PartsDesBiensDesControles,
} from './partProfessionnelleDesBiensDesMoteurs'
import { comptesSurPlusieursPostes, detailDesComptesSurPlusieursPostes, LIBELLE_COMPTES_SUR_PLUSIEURS_POSTES } from './unCompteUnPoste'
import type { ModeleComptable } from './engagement'
import { DETAIL_PDF_NON_LUS_RECUS_PAR_EMAIL, LIBELLE_PDF_NON_LUS_RECUS_PAR_EMAIL, pdfNonLusRecusParEmail } from './pdfNonLusRecusParEmail'
import { categoriesSansCompte, categoriesSansPoste, detailPiecesSansDate, immobilisationsSansJustificatif, moisEnDoubleSurAbonnement, montantsDesMouvementsIgnores, mouvementsIgnoresHorsFec, mouvementsRapprochesSansObjet, piecesADateImpossible, piecesDeviseNonConvertie, piecesPayeesEnPartie, piecesSansTva, piecesTvaImpossible, piecesValideesSansCategorie } from './controles'
import { mouvementsSurUnCompteDeBilanDesynchronises } from './compteDeBilan'
import { piecesMontantIntrouvableEnBanque } from './appariementBanque'
import { rupturesPisteAudit } from './pisteAudit'
import { ligneDUneVenteFacturee, mouvementsClassesParEncaissements } from './ecrituresVentesFactureesEcran'
import { idsMouvementsJustifiesParLeReleve, mouvementsAffectes, mouvementsAffectesDesynchronises, recettesAffecteesSansTaux } from './affectationBanque'
import { virementsPersonnelsAEcrire } from './virementPersonnel'
import { horsDeLAvantOuverture } from './avantLOuverture'
import { mouvementsRapprochesSansContrepartie } from './rapprochesSansContrepartie'
import {
  detailDesLibellesFiges, LIBELLE_DU_POINT_DES_LIBELLES, libellesARegenererEnSante, type PointDesLibellesARegenerer,
} from './libellesARegenererEnSante'
import { couvertureDuReleve, echeancesDesynchronisees, echeancesNonRapprochees } from './echeanceEmprunt'
import { cotisationsAEcrire, rapprochementsCotisationRefuses } from './cotisationRapprochee'
import { cotisationsClasseesParCategorie, detailDesCotisationsClassees } from './cotisationsClasseesParCategorie'
import { previsionnellesSansPaiement } from './previsionnelles'
import { AUTRES_IMPOTS_DES_COTISATIONS_PREVUS } from './autresImpotsDesCotisations'
import {
  detailDeLaFormationProfessionnelleNonSaisie, exercicesSansFormationProfessionnelle, LIBELLE_FORMATION_PROFESSIONNELLE_NON_SAISIE,
} from './formationProfessionnelleNonSaisie'
import { acquisitionsDesBiens, dotationsDuRegistre, dotationsEnDefaut } from './amortissements'
import type { SortiesDuRegistre } from './sortieDImmobilisation'
import { partsDuReleve } from './partsDuReleve'
import {
  DANS_BANQUE_LES_RAPPROCHES, MESSAGE_DES_PRIX_DE_CESSION_AU_DELA, detailDuPrixDeCessionAuDela, detailDuPrixDeCessionEncaisse,
  prixDeCessionDuDossier, sourcesHorsDuPrixDeCession, piecesDuPrixDeCession, gabaritDesPrixDeCession, nombreDeSourcesDuPrix,
  datesDesSourcesDuPrix,
} from './prixDeCessionEncaisse'
import {
  detailDesSortiesAReprendre, exonerationsNonRetenuesDuDossier, MESSAGE_DES_EXONERATIONS_NON_RETENUES, MESSAGE_DES_SORTIES_A_REPRENDRE,
  sortiesAReprendreDuDossier, sortiesDesDotationsHorsDeLaValidation, type ConditionsDesSorties,
} from './sortiesDeLaValidation'
import { ECRITURES_DES_SORTIES_PREVUES } from './rolesDeLaSortie'
import { forfaitsDuCadre7, forfaitsEnDefaut } from './forfaitKilometrique'
import { liquidationsDesynchronisees, paiementsTvaDesynchronises, periodesEnRetard } from './liquidationTva'
import type { Emprunt } from './emprunts'
import type { DoublonDeTexte } from './doublonsTexte'
import { anneeDe } from './format'
import { accorder, accorderLeGroupe, formeDuGroupe } from './pluriel'
import {
  detailDeLaFranchise, jugerLaFranchise, LIBELLE_DE_LA_FRANCHISE_DEPASSEE, nombreDeConstats, type SourcesDeLaFranchise,
} from './seuilsDeLaFranchise'
import {
  detailParNature, jugerLaFranchiseParNatureSelon, NATURES_ABSENTES, NATURES_ET_SEUILS_PROPRES_PREVUS, nombreDeConstatsParNature,
  type FranchiseParNatureLue,
} from './franchiseParNature'
import {
  detailDesRecettesTaxables, jugerLesRecettesTaxablesSelon, LIBELLE_DES_RECETTES_TAXABLES, NATURE_TAXABLE_PREVUE,
  nombreDeConstatsTaxables,
} from './franchiseDesRecettesTaxables'
import { detailDesRuptures, rupturesDesReleves } from './suiteDesReleves'
import { COUVERTURE_RELUE_PREVUE } from './couvertureRelue'
import { detailDesRelevesQuiNeTiennentPlus, relevesQuiNeTiennentPlus } from './relevesQuiNeTiennentPlus'
import type { LectureDesComptes } from './importParCompte'
import type { LectureDesParametres } from './parametresDesCotisations'
import { jonctionsParCompte, moisManquantsParCompte, releveParCompte, type MoisManquantsDuReleve } from './releveParCompte'
import { detailDesDoublonsProbables, doublonsProbables, piecesRegleesPourLesDoublons } from './doublonsProbables'
import { estFigee } from './validationExercice'
import { MESSAGE_PIECES_SANS_EMPREINTE, sansEmpreinteDeDepot } from './empreinteDeDepot'
import { confronterLOuverture, exerciceAConfronter, ouvertureEnEcart } from './ouvertureConfrontee'
import { eclatementsAFaire } from './ouvertureEclatee'
import {
  exercicesEnMots, inventaireDesControles, pointsDeLInventaire, premierExerciceDuDossier, type InventaireDesControles,
} from './inventaireDesControles'
import {
  confronterLesCumulsApresLaValidation, detailDesCumulsApresLaValidation, LIBELLE_DES_CUMULS_APRES_LA_VALIDATION,
} from './cumulsApresLaValidationConfrontes'
import { confronterLesAmortissementsRepris, detailDesAmortissementsSousUnAutreNumero, detailDesEcartsDeLaReprise } from './repriseDesAmortissements'
import { CUMUL_REPRIS_PREVU } from './cumulRepris'
import type { OuvertureBanque } from './planTresorerie'
import type {
  ANouveau, ControleReleveBancaire, Categorie, CotisationDeclaree, DeclarationTva, EcritureBrouillon, Immobilisation, InformationsDossier,
  FactureEmise, LigneBancaire, LettrageManuel, NatureImmobilisation, PeriodiciteTva, Piece, ReglementGroupe, SoldeReporte, StatutTva, VehiculeDossier, VentilationBancaire,
} from './types'
import { etatsDesLettragesManuels, piecesLettreesALaMain } from './lettrage'
import { mouvementsVentilesDesynchronises, partsDesVentilations, recettesVentileesSansTaux, ventilationsIncoherentes } from './ventilationBanque'
import { estParLeReleve, paiementsDesPieces, piecesPayees } from './rattachement'
import { piecesEnAttenteDeLeurReprise } from './rejetDuPaiement'
import { nomDuFiltreDesStatuts } from './filtreDeBanqueDemande'
import { partsEncaissees } from './encaissementsFactures'
import { PAIEMENT_PAR_LA_CAISSE_EXPORTE, paiementsParLaCaisseDuDossierSelon } from './paiementParLaCaisse'
import { CORRECTION_DU_PAIEMENT_EXPORTEE, motsDuRemedeSelon } from './correctionDuPaiement'
import { estContrepartieCaisse } from './ecritures'
import {
  detailJumellesIncoherentes, detailPiecesADesigner, detailVentesEnDouble, detailVentesHorsFacturesAVerifier,
  jumellesDuDossier, piecesADesigner, ventesEnDouble, ventesHorsFacturesAVerifier,
  type FacturePourJumelle, type TransmissionPourJumelle,
} from './ventesJumelles'
import { piecesPayeesEnTrop, reglementsGroupesIncoherents } from './reglementGroupe'
import { sansLesEcartsDeChange } from './ecartsDeReglement'
import type { DossierTab } from './ongletsDossier'
import {
  cibleDesBordereaux, DETAIL_DES_BORDEREAUX_DEPOSES, LIBELLE_BORDEREAUX_DEPOSES, nombreDeBordereauxDeposes,
  type RechercheDesBordereaux,
} from './bordereauxDeposes'
import {
  cibleDesNumerosDeSecuriteSociale, DETAIL_DES_NUMEROS_DE_SECURITE_SOCIALE_DEPOSES, LIBELLE_NUMEROS_DE_SECURITE_SOCIALE_DEPOSES,
  nombreDeNumerosDeSecuriteSocialeDeposes, type RechercheDesNumerosDeSecuriteSociale,
} from './numerosDeSecuriteSocialeDeposes'
import { REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE } from './numerosDeSecuriteSocialeDrapeau'
import {
  datesDesFacturesHorsPlateforme, DETAIL_DES_FACTURES_HORS_PLATEFORME, LIBELLE_FACTURES_HORS_PLATEFORME, nombreDeFacturesHorsPlateforme,
  type RechercheHorsPlateforme,
} from './facturesRecuesHorsPlateforme'
import type { EcrituresLibresDesExports } from './ecrituresLibresDesExports'
import { detailDesExercicesAClore, exercicesAClore, LIBELLE_EXERCICES_A_CLORE } from './delaiDeCloture'
import {
  anneesQuiNeSeReclamentPlus, exercicesAReclamer, moisManquantsDe, piecesEtAppelsReclames, pointsUtiles, type ExerciceAReclamer,
} from './resteAEnvoyer'
import type { LectureDesVentesDuReleve } from './mouvementsDesVentes'
import { detailDesEncaissementsSansMouvement, ventesDeLaChecklist } from './ventesDeLaChecklist'
import { lignesNonRapprochees as lignesNonRapprocheesDuReleve } from './mouvementsNonClassesDeLExercice'
import { detailDeLaCaisseDUnRedevable, joursDeRecettesDUnRedevable, LIBELLE_CAISSE_D_UN_REDEVABLE } from './caisseDUnRedevable'
import {
  achatsAAutoliquider, detailDesAchatsAAutoliquider, LIBELLE_AUTOLIQUIDATION_HORS_DE_FRANCE, libelleDesFichesPartielles,
  type FichesDeLAutoliquidation,
} from './autoliquidationHorsDeFrance'
import { detailDesPiecesAExclusionProbable, LIBELLE_TVA_EXCLUE_DU_DROIT_A_DEDUCTION, piecesAExclusionProbable } from './tvaExclueDuDroitADeduction'
import {
  AUCUNE_PIECE_CITEE, exemplairesDesSources, horsDesExemplairesDesSources, marquerLesPiecesCitees, resteRegleParSaReprise,
  type FacturesSources,
} from './facturesSources'
import { recetteDeCaisse, recettesVivantes, type CaisseLue } from './recettesDeCaisse'
import {
  LIBELLE_DU_POINT_DAS2, beneficiairesADeclarerAvantLaDateLimite, calculerEtatDas2, detailDuPointDas2,
} from './etatDas2'
import { amendesEnCharge, cibleDesAmendes, detailDesAmendesEnCharge, LIBELLE_AMENDES_EN_CHARGE } from './amendesEnCharge'
import {
  cibleDesIndemnitesJournalieres, detailDesIndemnitesJournalieres, indemnitesJournalieresAVerifier, LIBELLE_INDEMNITES_JOURNALIERES_A_VERIFIER,
} from './indemnitesJournalieresDUneAld'
import {
  cibleDesIndemnitesEnGainsDivers, detailDesIndemnitesEnGainsDivers, indemnitesJournalieresEnGainsDivers, LIBELLE_INDEMNITES_EN_GAINS_DIVERS,
} from './indemnitesJournalieresEnGainsDivers'
import { detailDesTerrainsAmortis, LIBELLE_TERRAINS_AMORTIS, terrainsAmortis } from './terrainAmorti'
import { detailDesDureesEcarteesDeLeurNature, dureesEcarteesDeLeurNature, LIBELLE_DUREES_ECARTEES_DE_LEUR_NATURE } from './dureeEcarteeDeSaNature'
import {
  assurancesVieAConfirmer, assurancesVieEnCharge, cibleDesAssurancesVie, detailDesAssurancesVieAConfirmer, detailDesAssurancesVieEnCharge,
  LIBELLE_ASSURANCES_VIE_A_CONFIRMER, LIBELLE_ASSURANCES_VIE_EN_CHARGE,
} from './assurancesVieEnCharge'
import { cibleDesImpotsPersonnels, detailDesImpotsPersonnelsEnCharge, impotsPersonnelsEnCharge, LIBELLE_IMPOTS_PERSONNELS_EN_CHARGE } from './impotsPersonnelsEnCharge'
import { detailDuPetitOutillageAuDelaDuSeuil, LIBELLE_PETIT_OUTILLAGE_AU_DELA_DU_SEUIL, petitOutillageAuDelaDuSeuil } from './petitOutillageAuDelaDuSeuil'
import { detailDesLoyersAvecUnePart, LIBELLE_LOYERS_DE_VEHICULES_AVEC_UNE_PART, loyersAvecUnePart } from './loyersDesVehiculesLoues'
import { detailDeLaMiseEnServiceAvantLAcquisition, LIBELLE_MISE_EN_SERVICE_AVANT_L_ACQUISITION, miseEnServiceAvantLAcquisition } from './miseEnServiceAvantLAcquisition'
import { biensInscritsSousLeSeuil, detailDesBiensInscritsSousLeSeuil, LIBELLE_BIEN_INSCRIT_SOUS_LE_SEUIL } from './bienInscritSousLeSeuil'
import {
  anneeDesSalairesAExaminer, detailDeLaTaxeSurLesSalaires, LIBELLE_TAXE_SUR_LES_SALAIRES, nombreDeTaxeSurLesSalaires, taxeSurLesSalaires,
} from './taxeSurLesSalaires'
import {
  chequesDuPassageDAnnee, detailDesChequesDuPassage, LIBELLE_CHEQUES_DU_PASSAGE, mouvementsCitesParLeRegistre,
} from './chequesDuPassageDAnnee'
import { detailDesMontantsInhabituels, LIBELLE_MONTANTS_INHABITUELS, montantsInhabituels } from './montantsInhabituels'
import {
  caisseNegative, caisseNegativeDite, detailDesOperationsAReprendre, detailDesPaiementsARetirer, detailDesPaiementsDePiecesAValider,
  detailDesRecettesARevoir, detailDesVersementsEnRecette, dossierTientUneCaisse, etatDeLaCaisseLue, mouvementsDAvantLOuverture,
  operationsDeCaisseAReprendre, operationsDeCaisseDuDossier, paiementsDePiecesAValider, paiementsParLaCaisseARetirer, piecesDeVenteDe,
  recettesDeCaisseARevoir, versementsDEspecesEnRecette, type EspecesDesFactures,
} from './controlesDeLaCaisse'
import {
  CONTROLES_ASSURANCE_MALADIE_PREVUS, LIBELLE_ASSOCIATIONS_A_REVOIR, LIBELLE_CREDITS_HORS_DES_IMPORTS, LIBELLE_CREDITS_SANS_PAIEMENT, LIBELLE_EXERCICES_EN_ECART,
  LIBELLE_PAIEMENTS_SANS_CREDIT, controlesDeLAssuranceMaladie, detailDesAssociationsARevoir, detailDesCreditsHorsDesImports,
  detailDesCreditsSansPaiement, detailDesExercicesEnEcart, detailDesPaiementsSansCredit, nombresDesControles, retenusDeLaChecklist,
  type ControlesDeLAssuranceMaladie, type LectureDesControles, type OffreDeLAssuranceMaladie,
} from './controlesAssuranceMaladie'
import { PARTS_PERSONNELLES_ABSENTES, partsPersonnellesPourLesMoteurs } from './partsPersonnellesDesMoteurs'

// LES POINTS DE LA VUE D'ENSEMBLE (pages/dossier/ChecklistTab.tsx) : les points à traiter, rangés en paramétrage et en
// travail, et les documents attendus du client. Ils étaient calculés DANS l'écran, et l'onglet de la révision (ligne 41,
// étape R3) en a besoin : il range chacun dans le cycle qu'il concerne (lib/revisionCycles.ts). Recomposés ailleurs, ils
// auraient divergé au premier point ajouté — comme l'arithmétique d'exercice de `lib/resteAEnvoyer.ts`, écrite trois
// fois. Ils vivent donc ici, une fois, et les deux écrans les lisent ; leurs lectures, dans lib/checklistLecture.ts.
//
// Un module PUR : il ne lit rien et ne lit pas l'horloge — l'écran lui donne l'année, les mois écoulés et le premier
// jour du mois en cours, lus au rendu (« maintenant » ne se lit jamais au chargement d'un module).
//
// Le texte de chaque point est celui de l'écran, mot pour mot : `ChecklistTab.test.tsx` le garde. Et deux gardes lisent
// CETTE source comme du texte pour y trouver les identifiants : `revisionCycles.test.ts` (chaque point a son cycle) et
// `prealablesValidation.test.ts` (chaque point en erreur est repris par la validation, ou écarté) — un point s'écrit donc
// toujours `{ id: '…', …, severite: '…' }`.

const NOMS_MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

// "action" : le libellé du bouton, propre à chaque point plutôt qu'un "Aller à l'onglet" générique
// répété sur toute la liste — dit ce que l'onglet cible va permettre de faire, pas juste où il est.
// `detail` : une ligne d'instruction sous le libellé, pour les points dont le bouton ne suffit pas
// à trouver ce qu'ils annoncent. Le cas qui l'a rendu nécessaire est `date-impossible`.
// `sansNombre` : un point qui ne compte rien — le dossier entier est concerné ou ne l'est pas —, dont le libellé
// se lit donc sans le « 1 » qui le précéderait.
// `exercice` : l'exercice où les éléments comptés se voient, pour un point qui mène à un onglet que l'exercice de l'en-tête
// filtre (Pièces, Banque) — leur année quand ils en ont une seule, « toutes » quand ils sont de plusieurs exercices ou sans
// date. Les points comptent TOUT le dossier, l'onglet ne montre que l'exercice choisi : sans lui, le point d'une pièce de 2025
// menait à l'onglet ouvert sur 2026, qui ne la montrait pas (relecture adverse du 28/11/2026). Absent, l'exercice ne change pas.
export interface PointATraiter { id: string; label: string; action: string; nb: number; cible: DossierTab; severite: 'erreur' | 'attention'; detail?: string; sansNombre?: boolean; exercice?: number | 'toutes' }

/** L'exercice qui montre tous ces éléments : leur année commune, « toutes » dès deux années ou une date absente, rien sans élément. */
export function exerciceDesDates(dates: readonly (string | null | undefined)[]): number | 'toutes' | undefined {
  if (dates.length === 0) return undefined
  const annees = new Set<number>()
  for (const date of dates) {
    if (!date) return 'toutes'
    annees.add(anneeDe(date))
  }
  return annees.size === 1 ? [...annees][0] : 'toutes'
}

// Un document attendu du client. `coche` : le justificatif qu'il marque reçu d'un clic (une case des informations du
// dossier) — l'écran en fait le geste ; ce module ne fait que le nommer.
export interface DocumentAttendu {
  id: string
  label: string
  ok: boolean
  detail?: string
  cible?: DossierTab
  // Libellé du bouton d'action quand `cible` est renseigné — jamais le générique "Aller à l'onglet".
  action?: string
  coche?: 'justificatif_tickets_restaurant_recu' | 'justificatif_cheques_vacances_recu'
  // L'exercice du document (« Relevés bancaires 2026 ») : son bouton règle l'en-tête dessus avant d'ouvrir l'onglet, qui ne
  // montre que l'exercice choisi (relecture adverse du 12/12/2026). Absent, l'en-tête reste tel quel.
  annee?: number
  // Un document qui manque se dit en pastille rouge ; « attention » seulement là où le manque n'est pas encore une faute —
  // aucune pièce datée d'un exercice EN COURS dont moins de deux mois sont écoulés (`piecesPasEncoreAttendues`).
  severite?: 'attention'
  // Les relevés d'une année qui n'attend encore aucun mois — une tenue qui commence plus tard (CABNEUF-Q5), ou janvier (JANV-Q6) :
  // dits, ni reçus ni manquants, hors du compte de l'anneau — jamais « reçus » d'une année qui n'attend rien.
  rienAReclamer?: true
}

/** Janvier ou février de l'exercice en cours (moins de deux mois écoulés) : l'absence de pièce datée n'y est pas encore un
 *  manque à réclamer en rouge (banc de la démonstration du 03/12/2026, une Vue d'ensemble ouverte en janvier). Un exercice
 *  passé garde son rouge ; les préalables de la validation n'en savent rien. */
export function piecesPasEncoreAttendues(annee: number, anneeCourante: number, moisEcoules: number): boolean {
  return annee === anneeCourante && moisEcoules < 2
}

/** Ce que la Vue d'ensemble a lu du dossier (lib/checklistLecture.ts), avec les drapeaux de ses lectures partielles. */
export interface DonneesDeLaChecklist {
  // Le nom dit le filtre : cette liste ne porte QUE les validées.
  piecesValidees: Piece[]
  piecesAValider: Piece[]
  cotisations: CotisationDeclaree[]
  lignes: LigneBancaire[]
  relevesIncoherents: ControleReleveBancaire[]
  // TOUS les contrôles des relevés, pour la suite des soldes d'un relevé à l'autre (RELEVE-Q1, lib/suiteDesReleves.ts). Nul
  // quand eux, ou le relevé (`lignes`), n'ont pas été lus en entier : une rupture se calcule sur les deux, et le point se tait.
  controlesReleves: ControleReleveBancaire[] | null
  // LES COMPTES BANCAIRES DU DOSSIER (ligne 26.6, MCB4 ; lib/comptesBancairesLecture.ts), qui partagent le relevé : la suite des
  // soldes et les mois manquants se jugent compte par compte (lib/releveParCompte.ts), et se disent sous le nom de chaque
  // compte dès deux. `sans_objet` le drapeau `COMPTES_BANCAIRES_PREVUS` baissé : tout comme avant MCB. Illisibles, la lecture
  // le dit (`lectureIncomplete`), les ruptures se taisent, et les mois manquants suivent la règle d'hier, celle du dossier.
  comptesBancaires: LectureDesComptes
  doublonsTexte: DoublonDeTexte[]
  immobilisations: Immobilisation[]
  natures: NatureImmobilisation[]
  categories: Categorie[]
  ecritures: EcritureBrouillon[]
  emprunts: Emprunt[]
  ventilations: VentilationBancaire[]
  // Lues en partie, une part non lue ferait passer sa ventilation pour incohérente : ce point-là se tait.
  ventilationsPartielles: boolean
  reglements: ReglementGroupe[]
  reglementsPartiels: boolean
  // Le relevé ou les parts des virements groupés lus en partie : un paiement non lu ferait passer une pièce réglée
  // pour payée en partie, donc ce point-là se tait.
  paiementsPartiels: boolean
  lettragesManuels: LettrageManuel[]
  vehicules: VehiculeDossier[]
  declarationsTva: DeclarationTva[]
  declarationsPartielles: boolean
  // Avec leur montant (étape VF6e) : le symptôme d'une pièce déclarée à tort compare son TTC à celui d'une facture source.
  facturesEmises: (FacturePourJumelle & Pick<FactureEmise, 'montant_ttc'>)[]
  transmissions: TransmissionPourJumelle[]
  jumellesPartielles: boolean
  // Les factures SOURCES de leur vente parmi les factures émises lues (étape VF6a, lib/facturesSources.ts) : leur exemplaire
  // ne compte nulle part, et les points qui jugent une pièce comme une pièce qui compte l'écartent — le brouillon (à
  // générer, à régénérer, sans objet, sans contrepartie, déséquilibré), la catégorie et son compte ou son poste, la devise,
  // la TVA, le montant introuvable en banque, le paiement partiel ou en trop. Lues avec les factures émises : en partie,
  // `lectureIncomplete` le dit. Le pont juge aussi par elles (étape VF6e) : une facture source compte sa vente elle-même.
  facturesSources: FacturesSources
  info: InformationsDossier | null
  // Non nul = on ne SAIT PAS ce que le dossier porte comme informations : les points qui en dépendent se taisent.
  infoInconnue: string | null
  anneesCloturees: number[]
  ouverture: OuvertureBanque | null
  ouvertureIncomplete: string | null
  // L'ouverture REPRISE d'un autre logiciel, telle que lue (la révision en tire l'ouverture de ses exercices), et les soldes
  // REPORTÉS par la validation de chaque exercice : de quoi confronter l'ouverture de l'exercice qui suit le dernier validé à la
  // clôture du précédent (O33-Q3, lib/ouvertureConfrontee.ts).
  aNouveaux: ANouveau[]
  soldesReportes: SoldeReporte[]
  // Le motif de la première des lectures de cette confrontation (brouillon, catégories, pièces, reprise, soldes reportés) qui
  // n'est pas entière, ou rien. Sans valeur par défaut : lue en partie, la confrontation se tait — jamais « aucun écart ».
  entreesDeLOuvertureIncompletes: string | null
  // Le motif de la première des lectures de l'état de la DAS2 (lib/etatDas2.ts) qui n'est pas entière — les pièces validées et
  // les CATÉGORIES (le poste qui fait une pièce d'honoraires ou de rétrocessions), ou rien. Sans valeur par défaut : une catégorie
  // non lue ferait manquer un bénéficiaire, et le point se tait plutôt que de compter moins.
  entreesDeLaDas2Incompletes: string | null
  // Le motif de la première des lectures dont le point `rapproches-sans-contrepartie` dépend (BANQUE-SANSCONTRE-Q1 (A), conception 70,
  // § 1) — le relevé, les pièces validées et à valider, le brouillon, les factures émises (les exemplaires des sources) — qui n'est
  // pas entière, ou rien. Sans valeur par défaut : une contrepartie non lue paraîtrait manquer, et le point se tait.
  entreesDesRapprochementsIncompletes: string | null
  // Les ventes facturées d'un dossier qui a basculé (ligne 28.65, étape VF5f ; lib/ventesDeLaChecklist.ts) : la lecture de
  // l'onglet Banque, lue ou incomplète ; NULLE pour un dossier qui n'a pas basculé, qui ne lit rien de plus. Incomplète, les
  // deux points qui en dépendent se taisent, et l'écran le dit.
  ventesFacturees: LectureDesVentesDuReleve | null
  // LA CAISSE DU DOSSIER (ligne 26.6, étape C3b ; lib/controlesDeLaCaisse.ts), telle que lue (lib/caisseLecture.ts) : absente
  // (le drapeau `CAISSE_EXPORTEE` baissé — aucun point de plus, la liste est celle d'hier), lue en entier, ou lue en partie —
  // ses quatre points se taisent alors, et l'écran le dit.
  caisse: CaisseLue
  // Le motif de la première des lectures dont les points de la caisse dépendent — ses opérations, le brouillon, les
  // catégories, le relevé, la reprise, les ventilations — qui n'est pas entière, ou rien ; rien aussi pour une caisse absente.
  // Sans valeur par défaut : lue en partie, une entrée les tait — jamais « rien à reprendre » sur ce qu'on n'a pas lu en
  // entier.
  entreesDeLaCaisseIncompletes: string | null
  // Le motif de la première des lectures dont la confrontation de la reprise au registre dépend — le registre, les natures, la
  // reprise — qui n'est pas entière, ou rien (IMMO-Q1, lib/repriseDesAmortissements.ts). Sans valeur par défaut : lue en
  // partie, une entrée tait ses deux points — jamais « aucun écart » sur ce qu'on n'a pas lu en entier.
  entreesDeLaRepriseDesBiensIncompletes: string | null
  // Le motif de la première des lectures dont la confrontation des cumuls des biens oubliés à la reprise au compte 28 dépend — le
  // registre, les natures, la reprise, le brouillon — qui n'est pas entière, ou rien (BIENREPRIS4-Q1 (A),
  // lib/cumulsApresLaValidationConfrontes.ts ; les sorties, illisibles, la taisent aussi). Sans valeur par défaut.
  entreesDesCumulsApresLaValidationIncompletes: string | null
  // L'INVENTAIRE DU DOSSIER (ligne 35, INV6 ; lib/inventaireDesControles.ts) : sans objet le drapeau `INVENTAIRE_EXPORTE` baissé
  // (aucun point de plus, la liste est celle d'hier) ou lu en partie — la lecture le dit alors dans `lectureIncomplete` —, ou lu
  // EN ENTIER. En trésorerie, il est sans objet quoi qu'on lise (§ 3.6). Sans valeur par défaut.
  inventaire: { etat: 'sans_objet' } | Extract<InventaireDesControles, { etat: 'lu' }>
  // LES PAIEMENTS DE L'ASSURANCE MALADIE ET LEURS ASSOCIATIONS AU RELEVÉ (conception 53, NOE6 ; lib/controlesAssuranceMaladie.ts),
  // tels que lus, et si le relevé l'est en entier : NULS le drapeau `CONTROLES_ASSURANCE_MALADIE_PREVUS` baissé (aucun point de
  // plus, la liste est celle d'hier). Sans valeur par défaut.
  assuranceMaladie: { lu: LectureDesControles; releveComplet: boolean } | null
  // LES NOTES DE FRAIS DU CLIENT (lot L3, L3-Q3 (A) ; lib/notesDeFraisEnComptabilite.ts) : sans objet le drapeau
  // `NOTES_DE_FRAIS_PREVUES` baissé (aucun point de plus), ou les lectures de la section. Sans valeur par défaut.
  notesDeFrais: NotesDeFraisDesControles
  // LES FACTURES DÉJÀ PAYÉES À LEUR ÉMISSION ET LEUR REGISTRE (MANQ2Q1-Q5 (A) ; lib/dejaPayeesSansEncaissement.ts) : sans objet le
  // drapeau `FACTURE_DEJA_PAYEE_PREVUE` baissé (aucun point de plus), ou les listes de l'onglet Factures. Sans valeur par défaut.
  facturesDejaPayees: DejaPayeesDesControles
  // LES BORDEREAUX DE TÉLÉTRANSMISSION DÉJÀ DÉPOSÉS (BOR6T-Q2 (A) ; lib/bordereauxDeposes.ts) : la recherche du cabinet, faite
  // d'un clic dans la Vue d'ensemble, pour CE dossier — nulle tant qu'elle n'est pas faite (la lecture de la Vue d'ensemble et
  // la révision ne la font pas : aucun point de plus), muette lue en partie. Sans valeur par défaut.
  bordereauxDeposes: RechercheDesBordereaux | null
  // LES NUMÉROS DE SÉCURITÉ SOCIALE DÉJÀ DÉPOSÉS (PATIENT-DOC-Q1 (A) ; lib/numerosDeSecuriteSocialeDeposes.ts) : la recherche du
  // cabinet, d'un clic dans la Vue d'ensemble, comme celle des bordereaux — nulle tant qu'elle n'est pas faite, muette lue en partie.
  // Le point n'existe que le drapeau levé (lib/numerosDeSecuriteSocialeDrapeau.ts, lu à l'appel). Sans valeur par défaut.
  numerosDeSecuriteSociale: RechercheDesNumerosDeSecuriteSociale | null
  // LES FACTURES D'ACHAT REÇUES HORS DE LA PLATEFORME DEPUIS LE 01/09/2026 (FE-007 ; lib/facturesRecuesHorsPlateforme.ts) : la
  // recherche du cabinet, faite d'un clic dans la Vue d'ensemble, comme celle des bordereaux — nulle tant qu'elle n'est pas faite,
  // muette lue en partie. Sans valeur par défaut.
  facturesHorsPlateforme: RechercheHorsPlateforme | null
  // LES LIBELLÉS D'AVANT LA RÈGLE DU TIERS EN SANTÉ (PATIENT-FEC-Q2 (A) ; lib/libellesARegenererEnSante.ts) : la règle du tiers telle
  // que l'écran la tient et le motif d'une lecture du dossier qui n'est pas entière, ou rien. NULS le drapeau
  // `LIBELLES_A_REGENERER_EN_SANTE_PREVUS` baissé (`pointDesLibellesSelon`), et chez un appelant qui ne tient pas la règle (la
  // révision) : aucun point de plus, la liste est celle d'hier. Sans valeur par défaut.
  libellesARegenererEnSante: PointDesLibellesARegenerer | null
  // LES RECETTES QUE LA FRANCHISE EN BASE CONFRONTE À SES SEUILS (TVA-179 à TVA-182 ; lib/seuilsDeLaFranchise.ts), lues par la Vue
  // d'ensemble pour un dossier en franchise seulement (lib/seuilsDeLaFranchiseLecture.ts) ; nulles ailleurs, et dans la révision.
  // Le drapeau `NATURES_ET_SEUILS_PROPRES_PREVUS` levé (TVA4-Q1 (A), TVA3-Q1 (A)), la Vue d'ensemble lit à la place les recettes
  // avant leur réduction et les natures du dossier (`par_nature`, lib/franchiseParNatureLecture.ts), jugées par nature de recette.
  franchise: SourcesDeLaFranchise | FranchiseParNatureLue | null
  // LES FICHES « FOURNISSEUR ÉTABLI HORS DE FRANCE » DU DOSSIER (TVACMP-Q2 (B) ; lib/autoliquidationHorsDeFrance.ts), pour le seul point
  // `autoliquidation-hors-de-france` : lues par la Vue d'ensemble seule (lib/piecesHorsDeFranceLecture.ts), quel que soit le statut —
  // le point ne parle que d'un dossier exonéré ou en franchise ; nulles dans la révision. Lues en partie, le point dit son silence.
  fichesHorsDeFrance: FichesDeLAutoliquidation | null
  // LES ÉCRITURES LIBRES DE L'EXPERT-COMPTABLE (REL2035-Q3 (A) ; lib/ecrituresLibresLecture.ts), pour le seul point
  // `comptes-sur-plusieurs-postes` : absentes (le drapeau baissé), lues en entier, ou NULLES — une lecture qui n'est pas entière,
  // et le point se tait. Sans valeur par défaut.
  ecrituresLibres: EcrituresLibresDesExports | null
  // LES VÉHICULES AUX FRAIS RÉELS (conception 65, § 8 ; lib/vehiculesAuReelDesMoteurs.ts), pour le point
  // `vehicules-au-reel-a-reprendre` et la 2035 de la revue analytique : absents (le drapeau `VEHICULES_AU_REEL_PREVUS` baissé —
  // aucun point de plus à l'écran), lus en entier avec les sorties que la 2035 lit, ou illisibles — le point le dit, en attention,
  // et la revue ne calcule pas. Sans valeur par défaut.
  vehiculesAuReel: VehiculesAuReelDesControles
  // LES PARTS PROFESSIONNELLES DES BIENS (conception 71, MIXTE3 ; lib/partProfessionnelleDesBiensDesMoteurs.ts), pour le point
  // `parts-des-biens-a-reprendre` et la 2035 de la revue analytique : absentes (le drapeau `PART_PROFESSIONNELLE_DES_BIENS_PREVUE`
  // baissé — aucun point de plus à l'écran), lues en entier, ou illisibles — le point le dit, en attention, et la revue ne calcule
  // pas. Sans valeur par défaut.
  partsDesBiens: PartsDesBiensDesControles
  // LES SORTIES DU REGISTRE (conception 63, SORTIE6 ; lib/sortiesDImmobilisationsLecture.ts, `sortiesPourLesMoteurs`) : absentes le
  // drapeau `SORTIE_D_IMMOBILISATION_PREVUE` baissé (sans un appel), lues en entier, ou NULLES — illisibles : `lectureIncomplete` le
  // dit, et le point des dotations se tait. Les dotations les reçoivent sous le drapeau de la migration n° 30
  // (`sortiesDesDotationsHorsDeLaValidation`) ; la revue analytique de la Révision, sa 2035. Sans valeur par défaut.
  sorties: SortiesDuRegistre | null
  // LES CONDITIONS DE L'ARTICLE 151 SEPTIES, lues avec les sorties (conception 63, § 10), pour le point `sorties-a-reprendre` :
  // sans objet le drapeau `SORTIE_D_IMMOBILISATION_PREVUE` baissé, lues, ou NULLES — pas revenues : le point se tait. Sans valeur
  // par défaut.
  conditionsDesSorties: ConditionsDesSorties | null
}

/** Ce que l'écran sait du dossier et du moment, lu au rendu. */
export interface ContexteDeLaChecklist {
  assujettiTva: boolean
  periodiciteTva: PeriodiciteTva
  statutTva: StatutTva | null
  modele: ModeleComptable
  // La frontière des exercices validés (lib/validationExercice.ts).
  frontiere: string | null
  // Les exercices validés, dont la frontière est le dernier : l'exercice dont l'ouverture se confronte est celui qui le suit.
  anneesValidees: readonly number[]
  // Aujourd'hui À PARIS (AAAA-MM-JJ, `aujourdHuiAParis`), lu au rendu : le bilan d'un exercice qui n'est pas clos est provisoire.
  aujourdHui: string
  // L'année et les mois écoulés, d'un même instant (`anneeEtMoisEcoules`).
  anneeCourante: number
  moisEcoules: number
  // La première année que le cabinet tient pour ce dossier (NEUF3-Q3 (A), lib/premiereAnneeTenue.ts) : l'exercice précédent qui lui est
  // antérieur ne se réclame pas. Nulle quand le cabinet ne l'a pas dite — ou le drapeau baissé — : tout se réclame comme hier.
  // Sans valeur par défaut : le tableau de bord suit la même règle, et un appelant qui l'oublierait ferait diverger les deux.
  premiereAnneeTenue: number | null
  // `premierJourDuMoisCourant()`, lu au rendu : il dit quelles périodes de TVA sont échues.
  premierJourDuMois: string
  // Ce que l'écran sait de l'offre des paiements de l'assurance maladie (NOE6) : le code NAF du dossier, lu au rendu
  // (`undefined` tant qu'il ne l'est pas), et le module du cabinet. Les points ne se disent que là où la section s'offre.
  offreAssuranceMaladie: OffreDeLAssuranceMaladie
}

export interface PointsDeLaChecklist {
  tousLesPointsATraiter: PointATraiter[]
  // Ceux qui comptent quelque chose — les seuls que l'écran montre.
  pointsATraiter: PointATraiter[]
  pointsParametrage: PointATraiter[]
  pointsTravail: PointATraiter[]
  documentsAttendus: DocumentAttendu[]
  exerciceCourant: ExerciceAReclamer
  moisManquants: number[]
  moisRecus: number
  // LA TUILE « RELEVÉS » (JANV-Q2, décision du cabinet du 19/12/2026) : l'exercice que le cabinet clôt encore — le précédent tant
  // qu'il se réclame, sinon l'année en cours (`exerciceEncoreReclame`, la même règle que la liste) —, ses mois attendus, manquants
  // et reçus ; hier l'année en cours, qui disait « — » tout janvier.
  relevesDeLaTuile: { exercice: ExerciceAReclamer; moisManquants: number[]; moisRecus: number }
  piecesConfianceBasse: Piece[]
  // Les contrôles des paiements de l'assurance maladie (NOE6), tels que calculés : la Vue d'ensemble dit le motif d'un calcul
  // muet sous sa lecture partielle.
  assuranceMaladie: ControlesDeLAssuranceMaladie
}

// LES POINTS SOUS LES MODULES DU CABINET (conception 56, § 1.5, lot OPT3) : un point ne se dit que si le module de ce qu'il
// demande est ouvert — celui de l'onglet où il mène (`MODULE_DE_L_ONGLET`), sauf les points nommés ici, dont l'onglet est du
// socle et l'acte d'un autre module : la déclaration de TVA d'une période (la CA3, de la tenue ; l'onglet TVA porte aussi le
// statut, du socle). Le calcul ne change pas : le moteur ne lit pas les options, l'écran filtre ce qu'il montre. Tous les
// modules ouverts, la liste revient identique.
export const MODULE_DU_POINT_HORS_DE_SON_ONGLET: Readonly<Record<string, Module>> = {
  'periodes-tva-non-declarees': 'tenue',
  // Le début d'activité se dit dans l'onglet Cotisations (du socle) depuis COT-DEBUT-Q1 (A), mais il ne sert que l'estimation des
  // cotisations, de la tenue : sous elle, comme quand il menait à Clôture (relecture adverse du 18/12/2026).
  'debut-d-activite-non-dit': 'tenue',
  // Les contrôles des paiements de l'assurance maladie (NOE6) : l'onglet Banque est du socle, l'import et l'association non.
  'assurance-maladie-credits-sans-paiement': 'assurance_maladie',
  'assurance-maladie-credits-hors-des-imports': 'assurance_maladie',
  'assurance-maladie-paiements-sans-credit': 'assurance_maladie',
  'assurance-maladie-associations-a-revoir': 'assurance_maladie',
  'assurance-maladie-exercices-en-ecart': 'assurance_maladie',
}

// LE PARAMÉTRAGE D'UN DOSSIER NEUF (relecture du 12/12/2026 : les premières minutes d'un dossier réel). Trois réglages qu'un
// dossier qui commence n'a souvent pas, et que la Vue d'ensemble taisait : le début d'activité de l'onglet Cotisations (sans lui,
// l'estimation des cotisations se tait), la première année tenue (non dite, l'exercice précédent se réclame en entier), et le compte
// bancaire (aucun : le premier relevé importé crée le principal). Trois attentions du cadre « Paramétrage à compléter », jamais
// bloquantes ; chacune mène à l'onglet où elle se règle. Elles ne parlent que de ce qui a été LU : une lecture partielle, refusée,
// pas revenue, ou un drapeau baissé (les tables absentes), et le point se tait — rien ne s'affirme. La Vue d'ensemble seule les dit
// (les mêmes lectures que son écran ; la révision n'en fait pas des contrôles, `CONTROLES_HORS_CYCLE`).
export interface ParametrageDUnDossierNeuf {
  /** La lecture de l'onglet Cotisations (`lireLesParametresDesCotisations`), nulle tant qu'elle n'est pas revenue. */
  parametresDesCotisations: LectureDesParametres | null
  /** La première année tenue telle que la page a lu la colonne : `undefined` pas lue (ou le drapeau baissé), nulle « non dite ». */
  premiereAnneeTenueLue: number | null | undefined
  /** Les comptes bancaires du dossier, tels que la lecture de la Vue d'ensemble les a rendus. */
  comptesBancaires: LectureDesComptes
}

export function pointsDuParametrageDUnDossierNeuf(dossierId: string, p: ParametrageDUnDossierNeuf): PointATraiter[] {
  const debutLu = p.parametresDesCotisations !== null && p.parametresDesCotisations.dossierId === dossierId
    && p.parametresDesCotisations.etat === 'lus' ? p.parametresDesCotisations : null
  const points: PointATraiter[] = [
    // Il se dit dans la carte des paramètres des cotisations, que l'onglet Cotisations monte aussi depuis COT-DEBUT-Q1 (A) (réponse
    // du cabinet du 18/12/2026), même sans 2035 : le point y mène ; le volet social de Clôture la garde.
    // Le commentaire reste AU-DESSUS de l'objet : deux tests lisent `{ id: '…'` comme texte (revisionCycles.test.ts).
    {
      id: 'debut-d-activite-non-dit',
      label: 'Début d’activité non dit — sans lui, l’estimation des cotisations se tait ; il se dit dans l’onglet Cotisations',
      action: 'Dire le début d’activité', nb: debutLu !== null && debutLu.debutActivite === null ? 1 : 0, cible: 'cotisations',
      severite: 'attention', sansNombre: true,
    },
    {
      id: 'premiere-annee-tenue-non-dite',
      label: 'Première année tenue non dite — l’exercice précédent se réclame en entier, ses relevés, ses cotisations, ses pièces',
      action: 'Dire la première année tenue', nb: p.premiereAnneeTenueLue === null ? 1 : 0, cible: 'informations', severite: 'attention',
      sansNombre: true,
    },
    {
      id: 'aucun-compte-bancaire', label: 'Aucun compte bancaire — le premier relevé importé crée le compte principal',
      action: 'Voir les comptes bancaires', nb: p.comptesBancaires.etat === 'lus' && p.comptesBancaires.comptes.length === 0 ? 1 : 0,
      cible: 'informations', severite: 'attention', sansNombre: true,
    },
  ]
  return points.filter((point) => point.nb > 0)
}

export function pointsSousLesModules(points: readonly PointATraiter[], ouverts: readonly ModuleOptionnel[]): PointATraiter[] {
  return points.filter((p) => estOuvert(MODULE_DU_POINT_HORS_DE_SON_ONGLET[p.id] ?? MODULE_DE_L_ONGLET[p.cible], ouverts))
}

export function pointsDeLaChecklist(d: DonneesDeLaChecklist, c: ContexteDeLaChecklist): PointsDeLaChecklist {
  const {
    piecesValidees, piecesAValider, cotisations, lignes, relevesIncoherents, controlesReleves, comptesBancaires, doublonsTexte, immobilisations, natures,
    categories, ecritures, emprunts, ventilations, ventilationsPartielles, reglements, reglementsPartiels, paiementsPartiels,
    lettragesManuels, vehicules, declarationsTva, declarationsPartielles, facturesEmises, transmissions, jumellesPartielles,
    info, infoInconnue, anneesCloturees, ouverture, ouvertureIncomplete, ventesFacturees, facturesSources, aNouveaux, soldesReportes,
    entreesDeLOuvertureIncompletes, caisse, entreesDeLaCaisseIncompletes, entreesDeLaRepriseDesBiensIncompletes, entreesDesCumulsApresLaValidationIncompletes,
    entreesDesRapprochementsIncompletes,
  } = d
  const { assujettiTva, periodiciteTva, statutTva, modele, frontiere, anneesValidees, aujourdHui, anneeCourante, moisEcoules, premierJourDuMois } = c

  // LES CONTRÔLES DES PAIEMENTS DE L'ASSURANCE MALADIE (conception 53, NOE6 ; lib/controlesAssuranceMaladie.ts) : cinq
  // attentions, jamais bloquantes, sous la règle de la section et le module du cabinet. Le drapeau baissé (`assuranceMaladie`
  // nul), rien n'est calculé ; une lecture partielle, ils se taisent.
  const assuranceMaladie = controlesDeLAssuranceMaladie({
    drapeau: CONTROLES_ASSURANCE_MALADIE_PREVUS && d.assuranceMaladie !== null, offre: c.offreAssuranceMaladie, lu: d.assuranceMaladie?.lu ?? null,
    releve: { lignes, complete: d.assuranceMaladie?.releveComplet ?? false },
    retenusParLesVentes: retenusDeLaChecklist(ventesFacturees), categories,
    ventilations: { lignes: ventilations, complete: !ventilationsPartielles }, anneesValidees, jour: aujourdHui,
  })
  const nombresAssuranceMaladie = nombresDesControles(assuranceMaladie)
  const controlesAM = assuranceMaladie.etat === 'calcules' ? assuranceMaladie : null

  // L'ARITHMÉTIQUE D'EXERCICE VIT DANS `lib/resteAEnvoyer.ts`, partagée avec les deux écrans client :
  // elle était écrite trois fois et avait déjà divergé deux fois. Ce qui reste ici est ce qui diffère
  // légitimement — le critère de comptage des pièces (voir plus bas) et le registre des libellés.
  // Un exercice validé ne se réclame plus, sans marque posée ni purge (VUE-Q1 (A), `anneesQuiNeSeReclamentPlus`).
  // L'exercice précédent antérieur à la première année tenue ne se réclame pas non plus (NEUF3-Q3 (A)) : le même paramètre que le
  // tableau de bord (`relevesPrecedentsManquants`), la même règle.
  const exercices = exercicesAReclamer(
    anneeCourante, moisEcoules, anneesQuiNeSeReclamentPlus(anneesCloturees, anneesValidees), c.premiereAnneeTenue,
  )
  // L'exercice en cours est toujours le dernier rendu (le révolu vient avant, dans l'ordre
  // chronologique) — et il est toujours rendu, même marqué clos.
  const exerciceCourant = exercices[exercices.length - 1]
  // Les mois manquants, compte par compte dès deux comptes (MCB4) : un mois que l'un couvre ne couvre plus le trou de l'autre.
  // Une part (drapeau baissé, un compte) : `moisManquantsDe`, au mois près. Les comptes illisibles : la règle d'hier.
  const releveDesComptes = releveParCompte(comptesBancaires, lignes, controlesReleves ?? [])
  // La banque de chaque mouvement (MCB5) : les détecteurs recomposent l'écriture attendue au 512 de son compte bancaire.
  const banques = banquesDuDossier(comptesBancaires, modele.plan)
  const manquantsDe = (ex: ExerciceAReclamer): MoisManquantsDuReleve => (releveDesComptes.etat === 'parts'
    ? moisManquantsParCompte(ex, releveDesComptes.parts) : { mois: moisManquantsDe(ex, lignes), comptes: new Map() })
  const manquantsCourants = manquantsDe(exerciceCourant)
  const moisManquants = manquantsCourants.mois
  // Reçus PARMI LES MOIS RÉVOLUS, et non « mois présents » : un relevé daté d'un mois à venir
  // gonflait le numérateur et affichait « 13/8 ».
  const moisRecus = exerciceCourant.moisAttendus.length - moisManquants.length
  // Le premier exercice rendu est celui que le cabinet clôt encore (`exerciceEncoreReclame` le lit de la même liste) : le précédent
  // s'il se réclame, sinon l'exercice en cours.
  const exerciceDeLaTuile = exercices[0]
  const manquantsDeLaTuile = exerciceDeLaTuile === exerciceCourant ? moisManquants : manquantsDe(exerciceDeLaTuile).mois
  const relevesDeLaTuile = {
    exercice: exerciceDeLaTuile, moisManquants: manquantsDeLaTuile,
    moisRecus: exerciceDeLaTuile.moisAttendus.length - manquantsDeLaTuile.length,
  }
  // Les pièces DATÉES de cette année, validées ou non — se limiter aux validées faisait dire "aucune
  // pièce déposée" alors que des pièces fraîchement importées, encore à valider, étaient déjà bien là.
  //
  // C'EST LA DATE DU DOCUMENT, PAS CELLE DU DÉPÔT, et le commentaire qui vivait ici disait l'inverse
  // (« toutes les pièces REÇUES cette année »). Les deux ne se ressemblent pas : mesuré sur le dossier
  // vivant, 43 pièces déposées en 2026 et UNE SEULE datée de 2026, le dépôt suivant la date de pièce
  // de 549 jours en médiane. La date du document est le bon critère ICI — le point demande si le
  // cabinet a de quoi travailler sur l'exercice, et le bouton mène à Pièces, dont le filtre d'exercice
  // lit lui aussi `date_piece`. Les écrans CLIENT posent l'autre question (« ai-je envoyé quelque
  // chose ? ») et comptent donc les dépôts : deux questions voisines, désormais dites distinctement.
  //
  // ET UNE PIÈCE SANS DATE N'EST SOUS AUCUN EXERCICE, donc comptée ici pour aucune année. Le taire
  // ferait afficher « Aucune pièce déposée » alors que le client a bien envoyé — et le cabinet le
  // relancerait pour des documents déjà reçus, pendant que l'écran du client les compte.
  const toutesPieces = [...piecesValidees, ...piecesAValider]
  const piecesSansDate = toutesPieces.filter((p) => !p.date_piece)
  const mentionSansDate = piecesSansDate.length > 0
    ? ` — ${accorderLeGroupe(piecesSansDate.length, 'pièce[s] sans date, rattachée[s] à aucun exercice')}`
    : ''

  // "Points à traiter" — regroupe en un seul endroit les anomalies déjà détectées séparément dans
  // Pièces (confiance basse), Écritures (comptes manquants, TVA, désynchronisation, déséquilibre) et
  // Clôture (postes manquants), pour ne pas avoir à visiter chaque onglet pour savoir si quelque chose
  // a besoin d'attention. Toujours les mêmes calculs (lib/controles.ts, lib/ecritures.ts) — rien de
  // recalculé différemment ici, juste rassemblé.
  // La facture d'un bien s'écrit sur le compte d'immobilisation de sa nature — ou rien : un bien sans
  // nature, et un bien acquis avant l'ouverture d'un dossier repris, que la balance reprise porte déjà
  // (lib/amortissements.ts). C'est l'OUVERTURE qui dit si un bien est repris : lue à moitié, les points qui
  // jugent l'écriture d'une facture de bien se taisent sur ces pièces-là, comme celui des dotations — ils
  // réclameraient sinon l'acquisition d'un bien que les à-nouveaux portent peut-être.
  const acquisitions = acquisitionsDesBiens(immobilisations, natures, ouverture?.date ?? null)
  const pieceIdsImmobilisees = new Set(acquisitions.keys())
  const piecesJugees = ouvertureIncomplete !== null
    ? piecesValidees.filter((p) => !pieceIdsImmobilisees.has(p.id))
    : piecesValidees
  // L'exemplaire d'une facture source ne s'écrit pas (étape VF6a) : sa facture écrit la vente. Les validées, pour les
  // contrôles qui partent de l'écriture : celles que `ecrituresSansObjet` juge, où son écriture se dit et se retire.
  // La pièce citée par une facture reprise (étape A8c4) : en trésorerie, elle ne s'écrit qu'à ses paiements — la cible de
  // la génération, que les contrôles du brouillon jugent. Lue avec les ventes facturées ; sans elles, aucune.
  const piecesCitees = ventesFacturees?.etat === 'lue' ? ventesFacturees.sources.piecesCitees : AUCUNE_PIECE_CITEE
  const reglesParLeurFactureReprise = piecesValidees.filter((p) => resteRegleParSaReprise(p, piecesCitees, modele.mode))
  const aComptabiliser = marquerLesPiecesCitees(
    piecesAComptabiliser(piecesJugees, categories, acquisitions, facturesSources), piecesCitees,
  )
  const exemplaires = exemplairesDesSources(piecesValidees, facturesSources)
  // Les pièces qui COMPTENT, pour les points qui jugent une pièce par ses montants ou ses paiements : l'exemplaire d'une
  // facture source n'en est plus une — sa TVA, son montant et son règlement sont ceux de sa facture.
  const validesQuiComptent = horsDesExemplairesDesSources(piecesValidees, facturesSources)
  const aValiderQuiComptent = horsDesExemplairesDesSources(piecesAValider, facturesSources)
  // Les paiements de chaque pièce — mouvements rapprochés, parts des virements groupés, et, depuis l'étape VF5h, ce que
  // les virements mixtes paient des exemplaires (`partsEncaissees`, sur les ventes facturées lues en entier d'un dossier
  // basculé ; aucun ailleurs : sans facture source, aucun mouvement n'est classé par ses encaissements) — décident de la
  // date qu'une écriture doit porter et de ses lignes de banque (lib/rattachement.ts). `lignes` porte tout le relevé, et
  // `paiementsDesPieces` n'en retient que les rapprochés.
  const encaissees = ventesFacturees?.etat === 'lue'
    ? partsEncaissees(ventesFacturees.dossierId, ventesFacturees.sources.encaissements, ventesFacturees.sources,
      ventesFacturees.sources.exemplaires)
    : []
  // Et les paiements par la caisse (étape C9a), tirés des opérations lues : aucun tant que la migration n'est pas en base.
  // UNE CAISSE LUE EN PARTIE (étape C9b) ne rend aucun paiement — `paiementsDeLaCaisseInconnus` : une pièce payée en espèces y
  // paraîtrait sans paiement. Les points qui jugent une pièce par ses paiements se taisent alors, plutôt que de crier sur ce qu'on
  // n'a pas lu : la pièce dont l'écriture porte la contrepartie d'un paiement par la caisse ne se dit pas « à régénérer », et
  // « en attente de rapprochement », « payée en partie » et « montant introuvable » se taisent — le bandeau de la caisse le dit.
  const paiementsDeLaCaisse = paiementsParLaCaisseDuDossierSelon(PAIEMENT_PAR_LA_CAISSE_EXPORTE, caisse, caisse.dossierId)
  const paiementsDeLaCaisseInconnus = paiementsDeLaCaisse === null
  const paiements = paiementsDesPieces(lignes, reglements, encaissees, paiementsDeLaCaisse ?? [])
  // LA PART PERSONNELLE DES PIÈCES (conception 64, § 8, point 3) : l'écriture attendue d'une pièce qui en porte une est partagée.
  // Nulle — le drapeau levé, des pièces lues sans la colonne —, « à régénérer » se tait : une écriture juste s'y dirait fausse.
  const partsDesPieces = partsPersonnellesPourLesMoteurs(piecesValidees)
  const analyse = analyserEcritures(ecritures, aComptabiliser, assujettiTva, paiements, modele, frontiere, exemplaires, banques,
    partsDesPieces ?? PARTS_PERSONNELLES_ABSENTES)
  const { groupesDesequilibres } = analyse
  const payeesParLaCaisseAuBrouillon = new Set(ecritures.flatMap((e) => (estContrepartieCaisse(e) ? [e.piece_id!] : [])))
  // VUE-AVANTOUV-Q1 (A) : ce qui précède l'ouverture du dossier se tait (lib/avantLOuverture.ts) ; l'ouverture lue en partie,
  // rien ne se tait.
  const dateDeLOuverture = ouvertureIncomplete !== null ? null : ouverture?.date ?? null
  const datesDesEcrituresDeLaPiece = new Map<string, string[]>()
  for (const e of ecritures) {
    if (!e.piece_id) continue
    const dates = datesDesEcrituresDeLaPiece.get(e.piece_id)
    if (dates) dates.push(e.date)
    else datesDesEcrituresDeLaPiece.set(e.piece_id, [e.date])
  }
  const piecesDesynchronisees = horsDeLAvantOuverture(partsDesPieces === null ? []
    : paiementsDeLaCaisseInconnus
      ? analyse.piecesDesynchronisees.filter((p) => !payeesParLaCaisseAuBrouillon.has(p.id))
      : analyse.piecesDesynchronisees,
  (p) => [...(datesDesEcrituresDeLaPiece.get(p.id) ?? []), ...(paiements.get(p.id) ?? []).map((x) => x.date)], dateDeLOuverture)
  const piecesSansContrepartie = paiementsDeLaCaisseInconnus ? [] : analyse.piecesSansContrepartie
  // LES LIBELLÉS D'AVANT LA RÈGLE DU TIERS EN SANTÉ (PATIENT-FEC-Q2 (A), lib/libellesARegenererEnSante.ts) : les pièces que la
  // génération compose, celles que la règle tait, dont une ligne ouverte du brouillon porte un autre libellé que celui qu'elle écrit
  // aujourd'hui. Ce que l'ouverture précède se tait (VUE-AVANTOUV-Q1 (A)), comme les écritures à régénérer. UN SEUL SIGNAL PAR PIÈCE :
  // une pièce déjà dite « à régénérer » est écartée — « Régénérer » récrit aussi son libellé. Nul : aucun point.
  const libellesDHier = d.libellesARegenererEnSante === null ? null : libellesARegenererEnSante({
    ecritures, pieces: aComptabiliser.map(({ piece }) => piece), tiers: d.libellesARegenererEnSante.tiers,
    incompletes: d.libellesARegenererEnSante.incompletes, frontiere,
  })
  const ditesARegenerer = new Set(piecesDesynchronisees.map((p) => p.id))
  const piecesAuxLibellesDHier = libellesDHier?.etat === 'lu'
    ? horsDeLAvantOuverture(libellesDHier.pieces.filter((id) => !ditesARegenerer.has(id)), (id) => datesDesEcrituresDeLaPiece.get(id) ?? [],
      dateDeLOuverture)
    : []
  // LES MOUVEMENTS RAPPROCHÉS SANS CONTREPARTIE (BANQUE-SANSCONTRE-Q1 (A), conception 70, § 1 ; lib/rapprochesSansContrepartie.ts) :
  // un mouvement « rapproché » d'une pièce validée dont aucune ligne du brouillon ne porte la banque — « Tout rapprocher » coupé
  // entre ses deux temps, ou une pièce que la trésorerie n'écrivait pas avant son paiement (DEMO2-Q4). Ne se jugent pas les pièces
  // que la génération retient et dit déjà (la banque d'un paiement qui ne se sait pas, la part personnelle, la note de l'exploitant
  // que le relevé ne justifie pas, dite par `notes-de-frais-rapprochees`), ni ce que l'ouverture précède. UN SEUL SIGNAL PAR PIÈCE
  // (BANQUE-SANSCONTRE2-Q1 (A)) : une pièce déjà « à régénérer » (`analyse.piecesDesynchronisees`, avant ses propres filtres) est
  // écartée — ce qui reste n'a encore aucune écriture, et « Générer les écritures manquantes » la pose. Muet sur une lecture
  // partielle (le relevé, les pièces, le brouillon, les factures émises), sur des parts personnelles non lues et sur une caisse lue
  // en partie : une contrepartie ou une retenue non lue ferait crier à tort.
  const rapprochesSansContrepartie = entreesDesRapprochementsIncompletes !== null || partsDesPieces === null || paiementsDeLaCaisseInconnus
    ? []
    : (() => {
      const aRegenerer = new Set(analyse.piecesDesynchronisees.map((p) => p.id))
      const retenues = new Set(aComptabiliser.flatMap(({ piece }) => {
        const paiementsDeLaPiece = paiements.get(piece.id) ?? []
        const retenue = aRegenerer.has(piece.id)
          || estNoteDeLExploitant(piece, modele.mode)
          || refusDesBanquesDesPaiements(paiementsDeLaPiece, banques) !== null
          || refusDeLaPartPersonnelle(piece, partsDesPieces, assujettiTva, modele) !== null
          || refusDeLaNoteRembourseeAvecSaPart(piece, paiementsDeLaPiece, partsDesPieces, assujettiTva, modele.mode) !== null
        return retenue ? [piece.id] : []
      }))
      return horsDeLAvantOuverture(mouvementsRapprochesSansContrepartie({
        lignes, pieces: aComptabiliser.map(({ piece }) => piece), ecritures, exemplaires, retenues, frontiere,
      }), (l) => [l.date], dateDeLOuverture)
    })()
  // Les lettrages faits à la main (lib/lettrage.ts), revérifiés sur TOUTES les pièces lues, comme la carte des comptes
  // de tiers qui les montre : la liste qu'on y défait et ces points disent la même chose. En trésorerie, rien ne se
  // lettre et la liste est vide. Une facture qu'un lettrage qui tient solde avec son avoir n'attend plus de règlement :
  // la compter « sans règlement rapproché » enverrait chercher dans Banque un paiement qui n'existera jamais.
  const etatsLettrages = etatsDesLettragesManuels(ecritures, toutesPieces, lettragesManuels, modele)
  const lettreesALaMain = piecesLettreesALaMain(etatsLettrages)
  const nbSansContrepartie = piecesSansContrepartie.filter((id) => !lettreesALaMain.has(id)).length
  // LES PIÈCES QUI ATTENDENT LEUR PAIEMENT (GEN-Q4 (A), réponse du cabinet du 03/12/2026) : en trésorerie, « Générer » n'écrit
  // plus une pièce validée qu'aucun paiement ne règle (DEMO2-Q4, `attendSonPaiement`), et la Vue d'ensemble, qui la disait hier
  // « en attente de rapprochement bancaire » par son écriture, ne la disait plus. Le même calcul que la génération et que le
  // préalable de la validation (`pieces-en-attente-de-paiement`), en attention : la validation seule retient. Muet quand les
  // paiements ne sont pas lus en entier (le relevé, les parts, la caisse) : une pièce payée y paraîtrait sans paiement.
  const piecesEcrites = new Set(ecritures.flatMap((e) => (e.piece_id ? [e.piece_id] : [])))
  // Les ventes facturées lues en partie le taisent aussi (checklist-1#1) : la part d'un virement mixte y manque.
  const enAttenteDePaiement = paiementsPartiels || reglementsPartiels || paiementsDeLaCaisseInconnus || ventesFacturees?.etat === 'incomplete'
    ? []
    : aComptabiliser.filter(({ piece, ...cible }) =>
      !piecesEcrites.has(piece.id) && attendSonPaiement(piece, cible, paiements.get(piece.id) ?? [], modele)).map((x) => x.piece)
  const ecrituresSansObjetDuDossier = ecrituresSansObjet(ecritures, piecesJugees, categories, acquisitions, frontiere, modele.plan, facturesSources)
  // Les mouvements du relevé affectés à une catégorie sans justificatif (ligne 26.6) : leur écriture n'a
  // pas de pièce, par construction, et n'est pas une rupture de la piste d'audit.
  const affectes = mouvementsAffectes(lignes, categories, assujettiTva)
  // Les écritures d'une VENTE FACTURÉE (étape VF4c1) n'ont pas de pièce par construction : leur justification est leur
  // facture, leur encaissement, ou le mouvement que ses encaissements classent. L'onglet Écritures, où ce point renvoie, ne
  // les compte pas parmi les ruptures — ce point non plus, sur la même règle (lib/ecrituresVentesFactureesEcran.ts).
  const mouvementsDesVentes = mouvementsClassesParEncaissements(lignes)
  const ruptures = rupturesPisteAudit(
    ecritures.filter((e) => !ligneDUneVenteFacturee(e, mouvementsDesVentes)), idsMouvementsJustifiesParLeReleve(lignes), modele.plan, banques,
  )
  // L'écriture d'un mouvement affecté que son affectation ne produirait plus — la catégorie a changé de
  // compte depuis, ou la recette d'un dossier qui a cessé d'être assujetti porte encore sa TVA. Même
  // famille que les pièces « à régénérer », invisible de la même façon.
  const affectesPerimes = horsDeLAvantOuverture(mouvementsAffectesDesynchronises(ecritures, affectes, frontiere, modele.plan, banques),
    (m) => [m.ligne.date], dateDeLOuverture)
  // Des encaissements affectés en recette SANS TAUX alors que le dossier est assujetti — affectés avant
  // qu'il le devienne : leur TVA collectée n'est dans aucune CA3, et la 2035 compte la taxe en recette.
  // Pas d'un exercice validé : la base refuse de les réaffecter (lib/validationExercice.ts).
  const recettesSansTva = recettesAffecteesSansTaux(affectes, assujettiTva, frontiere)
  // Les mêmes, par une part d'un mouvement ventilé : un seul point, les deux se réparent pareil.
  const recettesVentileesSansTva = recettesVentileesSansTaux(partsDesVentilations(lignes, ventilations, categories, assujettiTva), assujettiTva, frontiere)
  // Une ventilation dont les parts ne font plus le mouvement (défensif, la base vérifie la somme), et une
  // écriture de mouvement ventilé qui ne suit plus ses parts — le compte d'une catégorie a changé depuis.
  const ventilationsFausses = ventilationsPartielles ? [] : ventilationsIncoherentes(lignes, ventilations)
  const ventilesPerimes = mouvementsVentilesDesynchronises(ecritures, lignes, ventilations, categories, modele, assujettiTva, frontiere, banques)
  // Les virements personnels sans leur écriture — classés avant que ce classement s'écrive
  // (lib/virementPersonnel.ts). Ils ont l'air traités, et manquent au FEC comme à la trésorerie. Pas d'un
  // exercice validé : la base refuse d'y écrire.
  const virementsAEcrire = virementsPersonnelsAEcrire(ecritures, lignes, modele, frontiere, banques)
  // Les échéances de cotisation payées par un mouvement rapproché dont l'écriture manque ou n'est plus
  // celle du rapprochement — rapprochées avant qu'il s'écrive, ou une CSG-CRDS saisie depuis
  // (lib/cotisationRapprochee.ts). Elles ont l'air payées, et manquent au FEC comme à la trésorerie. Pas d'un
  // exercice validé : la base refuse d'y écrire.
  const cotisationsSansEcriture = cotisationsAEcrire(ecritures, lignes, cotisations, modele.mode, frontiere, modele.plan, banques)
  // Un rapprochement d'échéance qui ne PEUT pas s'écrire — un encaissement rapproché d'un appel, posé
  // quand l'écran ne regardait pas le sens : il ne date rien et n'a pas d'écriture. Pas d'un exercice validé : ni le
  // mouvement ni l'échéance n'y changent plus.
  const cotisationsRefusees = rapprochementsCotisationRefuses(lignes, cotisations, modele.mode, frontiere)
  // Les prélèvements de cotisations classés par une catégorie au poste des échéances (COT-Q2, lib/cotisationsClasseesParCategorie.ts) :
  // leur CSG-CRDS reste en BK. En trésorerie, où la 2035 se produit ; tus sur des ventilations lues en partie — une part non
  // lue en cacherait un, et un compte ne se dit que de listes lues en entier.
  const cotisationsClassees = modele.mode !== 'tresorerie' || ventilationsPartielles
    ? []
    : cotisationsClasseesParCategorie(lignes, categories, ventilations, assujettiTva, frontiere)
  // Les échéances d'emprunt que le relevé COUVRE — du premier mouvement au dernier, moins la marge laissée
  // au prélèvement — et qu'aucun mouvement ne paie : leurs intérêts manquent aux comptes, et le
  // prélèvement attend quelque part dans le relevé. Hors de cette fenêtre, on ne réclame rien : avant le
  // premier relevé rien n'a été importé, après le dernier le prélèvement n'est peut-être pas passé. Ni rien
  // d'un exercice validé : ses mouvements ne se rapprochent plus.
  const couverture = couvertureDuReleve(lignes, frontiere)
  const echeancesManquantes = couverture ? echeancesNonRapprochees(emprunts, lignes, couverture.debut, couverture.fin) : []
  // LES PRÉVISIONNELLES QU'AUCUN PRÉLÈVEMENT NE PAIE dans la fenêtre que le relevé couvre (étape 2035S2,
  // lib/previsionnelles.ts) : l'appel définitif d'une autre date l'a peut-être remplacée, et les deux comptent alors dans la
  // 2035. En attention, sans retenir la validation (2035S-Q4, (A)) ; la réponse (B), en erreur, demanderait son préalable
  // (prealablesValidation.test.ts le réclamerait). Le relevé lu en partie la tait : un prélèvement non lu la ferait paraître
  // impayée.
  const previsionnellesImpayees = paiementsPartiels ? [] : previsionnellesSansPaiement(cotisations, lignes, modele.mode, frontiere)
  // L'écriture d'une échéance rapprochée qui n'est plus celle de son découpage : défensif, la base les
  // écrivant ensemble — mais une écriture retirée par un autre chemin sortirait du FEC en silence.
  const echeancesPerimees = horsDeLAvantOuverture(echeancesDesynchronisees(ecritures, lignes, modele.plan, banques), (l) => [l.date], dateDeLOuverture)
  const piecesConfianceBasse = piecesAValider.filter((p) => p.confiance === 'basse')
  // Les parts d'un mouvement ventilé désignent des catégories comme les mouvements affectés.
  // La facture d'un bien n'y compte pas : elle s'écrit sur le compte de sa nature, et la 2035 l'écarte.
  // Ni l'exemplaire d'une facture source (étape VF6e) : il ne s'écrit pas et la 2035 l'écarte — sa catégorie ne décide de
  // rien. Écarté ici, chez l'appelant, et non dans les deux fonctions : `agent-comptable` en porte une copie gardée
  // (agentComptableAffectation.test.ts), que ce lot ne redéploie pas.
  const catSansCompte = categoriesSansCompte(categories, validesQuiComptent, [...lignes, ...ventilations], pieceIdsImmobilisees)
  // LES RECETTES DE CAISSE (ligne 26.6, étape C4) rangent leur catégorie comme un mouvement affecté : sans poste, la 2035 ne les
  // compte nulle part (Clôture les dit déjà, `recettesDeCaisseSansPoste`). Sur une caisse lue en entier seulement ; absente ou
  // lue en partie, la liste est celle d'hier.
  const caisseDuDossier = operationsDeCaisseDuDossier(caisse, caisse.dossierId)
  const caisseLue = caisseDuDossier.etat === 'lue' ? caisseDuDossier : null
  const recettesDeLaCaisse = caisseLue === null ? [] : recettesVivantes(caisseLue.operations)
  // LE PRIX D'UNE CESSION ENCAISSÉ AU RELEVÉ (CONC-SORTIE-Q1 (A) ; lib/prixDeCessionEncaisse.ts) : en trésorerie, sur des sorties et
  // des ventilations lues en entier, le classement de chaque exercice, par le calcul même de la 2035. Les mouvements qu'il couvre —
  // accepté ou au-delà — ne disent pas leur catégorie « sans poste » : elle n'en a pas par construction, et « Compléter le poste
  // 2035 » compterait le prix deux fois ; ils ont leurs points à eux, plus bas. Sans classement, la liste d'hier.
  // Toutes sources (CONC-SORTIE-Q3) : les recettes de caisse et les pièces de vente au compte des prix s'y additionnent, par le
  // calcul même de la 2035 ; sur une caisse lue en partie, ou des paiements de la caisse inconnus, aucun classement.
  const compteDesPrix = modele.plan.produits_des_cessions ?? null
  const caisseJugeable = caisseDuDossier.etat === 'lue' || caisseDuDossier.etat === 'absente'
  const classementsDuPrix = modele.mode === 'tresorerie' && d.sorties !== null && !ventilationsPartielles && caisseJugeable && !paiementsDeLaCaisseInconnus
    ? prixDeCessionDuDossier(partsDuReleve(lignes, categories, ventilations, assujettiTva), d.sorties, compteDesPrix, [], {
      recettesDeCaisse: recettesDeLaCaisse.map((o) => recetteDeCaisse(o, categories, assujettiTva)),
      pieces: piecesDuPrixDeCession(validesQuiComptent.filter((p) => !pieceIdsImmobilisees.has(p.id)), categories, paiements, assujettiTva,
        compteDesPrix, (p) => resteRegleParSaReprise(p, piecesCitees, modele.mode)),
    })
    : []
  const prixDeCessionOuverts = classementsDuPrix.filter((c) => !anneesValidees.includes(c.annee))
  const prixAcceptes = prixDeCessionOuverts.filter((c) => c.etat === 'acceptes')
  const prixAuDela = prixDeCessionOuverts.filter((c) => c.etat === 'au_dela')
  const horsDuPrix = sourcesHorsDuPrixDeCession(classementsDuPrix, lignes, ventilations, categories, validesQuiComptent, recettesDeLaCaisse)
  const catSansPoste = categoriesSansPoste(categories, horsDuPrix.pieces, [...horsDuPrix.lignes, ...horsDuPrix.ventilations, ...horsDuPrix.operationsDeCaisse], pieceIdsImmobilisees)
  // UN COMPTE, UN SEUL POSTE DE LA 2035 (conception 58, § 1.3 ; lib/unCompteUnPoste.ts) : le logiciel de l'expert-comptable range
  // chaque COMPTE sur une ligne de la 2035. Un compte qui en alimente deux dans un même exercice ne redonnerait pas notre 2035.
  // Les opérations de la caisse lue en entier seulement ; lue en partie, leurs lignes n'apportent aucun poste. Un exercice validé
  // est figé, son FEC remis : il ne se dit plus.
  // Les notes de frais de l'exploitant qu'un ancien rapprochement fait payer par le relevé, en trésorerie (conception 58, § 2.1).
  const notesRapprochees = notesDeFraisRapprochees(piecesValidees, paiements, modele.mode, anneesValidees)
  // L3-Q3 (A) : le justificatif d'une note de frais rangé sous un autre type que celui de la note, par le calcul de la section.
  const justificatifsDeNotesARanger = justificatifsARanger(d.notesDeFrais, modele.mode)
  // MANQ2Q1-Q5 (A) : une facture dite déjà payée à son émission que le registre ne solde pas, par la pastille de l'onglet Factures.
  const dejaPayeesARegistrer = dejaPayeesSansEncaissement(d.facturesDejaPayees, anneesValidees)
  const comptesMultiPostes = comptesSurPlusieursPostes({
    ecritures, categories, pieces: toutesPieces, mouvements: lignes, ventilations,
    operationsDeCaisse: caisseLue === null ? [] : caisseLue.operations, ecrituresLibres: d.ecrituresLibres, plan: modele.plan,
  }).filter((c) => !anneesValidees.includes(c.annee))
  // Les véhicules aux frais réels que la 2035 d'un exercice non validé ne sait pas calculer, ou dont une part reste à saisir :
  // par le calcul même de la 2035, sur le registre et le cadre 7 lus ici ; nuls sur des véhicules illisibles.
  const vehiculesARevoir = vehiculesAReprendreDuDossier(d.vehiculesAuReel, immobilisations, vehicules, anneesValidees)
  // Les parts professionnelles des biens qu'un exercice non validé ne sait pas compter (conception 71) : par le calcul même de la
  // 2035, sur le registre, les sorties et les véhicules lus ici ; nulles sur des parts, des sorties ou des véhicules illisibles.
  const partsDesBiensARevoir = d.sorties === null ? null
    : partsDesBiensAReprendreDuDossier(d.partsDesBiens, immobilisations, d.sorties, vehiculesAuReelDeLaRevue(d.vehiculesAuReel), anneesValidees)
  // Les sorties du registre qu'un exercice non validé ne sait pas calculer, ou dont l'exonération gardée n'est plus proposée : par
  // le calcul même de la 2035 (`plusEtMoinsValuesPourLa2035`) ; nulles sur des sorties ou des conditions illisibles.
  const sortiesARevoir = sortiesAReprendreDuDossier(d.sorties, d.conditionsDesSorties, immobilisations, anneesValidees, partsDesBiensDeLaRevue(d.partsDesBiens))
  // L'exonération de l'article 151 septies proposée mais qu'aucune sortie ne retient (SORTIE2Q1-Q2 (A)) : le même calcul que l'écran
  // de la sortie ; nulle sur des sorties ou des conditions illisibles.
  const exonerationsARevoir = exonerationsNonRetenuesDuDossier(d.sorties, d.conditionsDesSorties, immobilisations, anneesValidees, partsDesBiensDeLaRevue(d.partsDesBiens))
  const sansTva = piecesSansTva(validesQuiComptent, assujettiTva)
  const sansCategorie = piecesValideesSansCategorie(piecesValidees, pieceIdsImmobilisees, facturesSources)
  // Une pièce datée après son dépôt n'est pas « en attente » : elle est dans un autre exercice, donc
  // absente de Clôture, de la 2035 et de la Balance sans être comptée nulle part comme manquante.
  //
  // SUR LES DEUX PILES, comme ses trois voisins ci-dessous — et il était le seul des quatre à ne pas
  // l'être. Ce n'était pas un arbitrage, c'était un oubli, et il rendait le contrôle AVEUGLE en
  // production : la seule pièce de la base à porter une date impossible (27/09/2028, déposée le
  // 16/09/2026, sans tiers ni montant, confiance basse) est « à valider » — c'est-à-dire le cas même
  // qui a fait écrire ce contrôle, cité dans son propre commentaire.
  //
  // La règle qui départage les contrôles de cet écran, et qu'il faut appliquer au prochain :
  // un contrôle qui signale une donnée ABSENTE ne vise que les validées (l'absence est normale dans
  // la corbeille d'arrivée, et les signaler noierait le signal) ; un contrôle qui signale une donnée
  // DÉMONTRÉE FAUSSE vise les deux piles, parce qu'une donnée fausse n'est jamais normale et qu'elle
  // se corrige d'autant mieux qu'on la voit avant la validation. Une date postérieure au dépôt est
  // démontrée fausse.
  const dateImpossible = piecesADateImpossible([...piecesValidees, ...piecesAValider])
  // Sur TOUTES les pièces, validées ET à valider — et ce n'est pas un détail : `piecesValidees` ne porte ici
  // que les validées. Les deux pièces qui ont fait naître ce contrôle sont toutes deux « à valider »,
  // donc le brancher sur `piecesValidees` seul le rendrait muet sur le cas même qu'il est fait pour voir.
  // Une date fausse se corrige d'autant mieux qu'on la voit AVANT la validation ; après, plus
  // personne ne regarde la pièce.
  const moisEnDouble = moisEnDoubleSurAbonnement([...piecesValidees, ...piecesAValider])
  // LE DOUBLON PROBABLE (relecture du 04/11/2026, D1 ; PIECES-Q2, sur la recommandation ; lib/doublonsProbables.ts) : deux
  // pièces de dépense au même montant retenu, du même fournisseur, à sept jours au plus, dont l'une au moins n'est pas réglée.
  // Sur les deux piles, comme les doublons de texte : un doublon se corrige mieux avant la validation. En « attention » et
  // jamais en erreur : deux achats identiques existent. Les paiements lus en partie, aucune pièce ne se dit payée — le point
  // en dit plus, jamais moins. Une paire qu'un exercice validé fige entière ne se dit plus : rien ne s'y corrige.
  const doublonsDuDossier = doublonsProbables(
    toutesPieces, assujettiTva,
    paiementsPartiels || paiementsDeLaCaisseInconnus ? null : piecesRegleesPourLesDoublons(paiements),
  ).paires.filter((p) => !estFigee(p.a.date_piece ?? '', frontiere) || !estFigee(p.b.date_piece ?? '', frontiere))
  // LA MÊME VENTE PORTÉE PAR PLUSIEURS PIÈCES (ligne 28.6, lib/ventesJumelles.ts), sur les deux piles comme les doublons
  // de texte : un doublon est un fait, et il se corrige mieux avant la validation. Muets sur une lecture partielle.
  // PAR RÉGIME (étape VF6e) : une facture source compte sa vente elle-même — ses exemplaires désignés ne la doublent pas,
  // une pièce validée qui n'en est pas l'exemplaire, si. Dans un dossier basculé, la pièce que le pont rattache à une facture
  // sans être désignée est à désigner ; et une pièce déclarée hors des factures dont le TTC est celui d'une facture source
  // sans exemplaire validé, la même année, se vérifie (VF6-Q4). Le dossier a basculé quand il lit ses ventes facturées :
  // `ventesFacturees` n'est nulle QUE pour un dossier qui n'a pas basculé (lib/checklistLecture.ts), lue ou non.
  const regime = { dossierBascule: ventesFacturees !== null, sources: facturesSources }
  const jumelles = jumellesPartielles ? null : jumellesDuDossier(facturesEmises, transmissions, toutesPieces)
  const enDouble = jumelles ? ventesEnDouble(facturesEmises, jumelles, regime.sources, toutesPieces) : []
  const jumellesIncoherentes = jumelles?.incoherentes ?? []
  const aDesigner = jumelles ? piecesADesigner(jumelles, regime, enDouble) : []
  const horsFacturesAVerifier = jumellesPartielles ? [] : ventesHorsFacturesAVerifier(toutesPieces, facturesEmises, regime.sources)
  // Sur les deux piles, validées comme à valider : une TVA arithmétiquement impossible l'est à tout
  // stade, et c'est avant la validation qu'il faut la voir — après, le chiffre est figé dans
  // l'écriture. Sans filtre sur l'assujettissement non plus : un montant impossible signale une
  // lecture ratée du document, et sur un dossier non assujetti c'est le TTC — donc la charge — qui
  // peut être faux (voir lib/controles.ts).
  const tvaImpossible = piecesTvaImpossible([...validesQuiComptent, ...aValiderQuiComptent])
  const deviseNonConvertie = piecesDeviseNonConvertie([...piecesValidees, ...piecesAValider], facturesSources)
  // LA PIÈCE VALIDÉE SANS EMPREINTE DE FICHIER (INAL12-Q2 ; lib/empreinteDeDepot.ts) : le même avertissement que la validation,
  // pour ce qu'aucun exercice validé ne fige encore — l'empreinte de l'exercice ne scellera pas son fichier, et le paquet
  // d'archive la marquera « non vérifiée ». En « attention » : rien ne se corrige, rien ne bloque.
  // Une pièce sans date n'appartient à aucun exercice validé : son détail est fait pour la nommer (checklist-1#2).
  const sansEmpreinte = piecesValidees.filter((p) => sansEmpreinteDeDepot(p) && !(p.date_piece && estFigee(p.date_piece, frontiere)))
  // Le pendant côté Banque de "en attente de rapprochement bancaire" ci-dessous (qui part des
  // écritures) : un mouvement bancaire importé mais jamais rattaché à une pièce, une cotisation, ou
  // marqué personnel/à ignorer — le seul cycle du dossier qui manquait encore à ce tableau de bord.
  //
  // LES VENTES FACTURÉES D'UN DOSSIER QUI A BASCULÉ (étape VF5f) : un mouvement RÉSERVÉ à des encaissements de factures
  // n'attend pas de pièce, il attend que le cabinet le classe par eux — il se compte à part, comme l'onglet Banque le compte
  // (`comptesDuReleve`), jamais deux fois. Figé par la validation, rien ne le classe plus : il reste où il était. Sur une
  // lecture incomplète, on ne sait pas lesquels le sont : les lignes non rapprochées comptent tout, comme hier.
  const ventes = ventesDeLaChecklist(ventesFacturees, frontiere)
  const mouvementsReserves = ventes.etat === 'lue' ? ventes.reserves : []
  const encaissementsSansMouvement = ventes.etat === 'lue' ? ventes.sansMouvement : []
  // La règle même que Clôture redit au-dessus de la 2035, exercice par exercice (CLOT-VIDE-Q1 (A),
  // lib/mouvementsNonClassesDeLExercice.ts) : écrite une fois, là-bas.
  const lignesNonRapprochees = lignesNonRapprocheesDuReleve(lignes, ventes)
  // L'AUTRE MOITIÉ, et celle qui ne se voyait nulle part : un mouvement que le dossier DIT rapproché
  // et qui ne désigne plus rien. Le point ci-dessus ne compte que les `non_rapprochee`, donc il se
  // tait exactement dessus — sur l'écran dont le métier est de dire ce qui manque. Voir
  // `mouvementsRapprochesSansObjet` : les deux clés du côté banque sont en `ON DELETE SET NULL`.
  const rapprochesSansObjet = mouvementsRapprochesSansObjet(lignes)
  // LES MOUVEMENTS IGNORÉS, que rien n'écrit (lib/controles.ts) : « Ignorer » convient à un doublon, ou à un mouvement
  // antérieur aux à-nouveaux d'un dossier repris — la balance reprise le porte déjà. Un mouvement réel ignoré manque au
  // FEC, et le 512 du brouillon s'écarte du relevé d'autant. Tus sur une lecture partielle de l'ouverture : un mouvement
  // antérieur aux à-nouveaux y serait réclamé. Ni rien d'un exercice validé, que plus rien ne réécrit.
  const ignoresHorsFec = ouvertureIncomplete !== null ? [] : mouvementsIgnoresHorsFec(lignes, ouverture?.date ?? null, frontiere)
  const montantsIgnores = montantsDesMouvementsIgnores(ignoresHorsFec)
  // Un mouvement écrit sur un compte de bilan dont l'écriture ne suit plus le compte. Défensif : la base écrit le compte
  // et l'écriture ensemble (lib/compteDeBilan.ts).
  const bilanPerimes = mouvementsSurUnCompteDeBilanDesynchronises(ecritures, lignes, frontiere, modele.plan, banques)
  // L'AUTRE MOITIÉ DE « LA BANQUE FAIT FOI » (décision du cabinet, 23/09/2026) : sous le seuil la
  // pièce est ALIGNÉE au rapprochement et il n'y a rien à dire ; au-dessus, un écart large est
  // presque toujours un paiement partiel, donc on le signale sans rien écraser. Jugé sur le TOTAL
  // payé de la pièce, pas mouvement par mouvement : une facture réglée en deux fois n'a rien à
  // reprendre. En trésorerie seulement — voir `piecesPayeesEnPartie`.
  // Des ventes facturées lues en partie taisent aussi ce point : un virement mixte non lu ferait passer son exemplaire pour
  // payé en partie.
  const payeesEnPartie = paiementsPartiels || ventesFacturees?.etat === 'incomplete' || paiementsDeLaCaisseInconnus ? []
    : piecesPayeesEnPartie(validesQuiComptent, paiements, modele.mode)
  // LA PIÈCE DONT LE PAIEMENT A ÉTÉ REJETÉ ET JAMAIS REPRIS (2035-REJET-Q1 (A)) : en attente de paiement, comme celle qu'aucun
  // paiement ne règle, dite en attention seulement — son écriture déséquilibrée retient déjà la validation. Muette sur les mêmes
  // lectures partielles que « payée en partie » : un paiement non lu ferait passer une pièce reprise pour rejetée.
  const auPaiementRejete = paiementsPartiels || ventesFacturees?.etat === 'incomplete' || paiementsDeLaCaisseInconnus ? []
    : piecesEnAttenteDeLeurReprise(validesQuiComptent, paiements, modele.mode)
  // La TROISIÈME clé en `ON DELETE SET NULL` de `pieces` : supprimer une pièce immobilisée détache
  // son immobilisation sans un mot, et la dotation continue de partir en case CH d'une 2035 signée.
  // Sauf un bien repris, inscrit sans pièce (IMMO-Q2) : c'est l'OUVERTURE qui le dit, et lue à moitié, le point se tait — il
  // dirait sinon « justificatif supprimé » d'un bien que la balance reprise porte.
  const immosSansJustificatif = ouvertureIncomplete !== null ? [] : immobilisationsSansJustificatif(immobilisations, ouverture?.date ?? null)
  // Les dotations aux amortissements qui manquent au brouillon : celle d'un exercice FINI qui n'est pas
  // écrite, et celle qui ne suit plus le registre (lib/amortissements.ts). La 2035 compte la dotation depuis
  // le registre, le FEC depuis le brouillon : sans elle, les deux livrables diffèrent de la case CH. La
  // dotation de l'exercice EN COURS ne manque pas encore — l'onglet Immobilisations la propose sans la
  // réclamer. Elle dépend de l'ouverture du dossier, avant laquelle l'amortissement est dans les
  // à-nouveaux : lue à moitié, le point se tait plutôt que de réclamer un exercice repris.
  // Les sorties du registre (SORTIE5, SORTIE6) : la migration n° 30 en base, la dotation du 31 décembre d'un bien sorti ne se
  // réclame plus — l'écriture de sa sortie porte la dotation jusqu'à la veille. Illisibles, le point se tait (`lectureIncomplete`
  // dit le motif) ; le drapeau baissé, la dotation d'hier.
  const sortiesDesBiens = sortiesDesDotationsHorsDeLaValidation(d.sorties, ECRITURES_DES_SORTIES_PREVUES)
  const dotationsManquantes = ouvertureIncomplete !== null || sortiesDesBiens === null
    ? []
    : dotationsEnDefaut(dotationsDuRegistre(immobilisations, natures, ecritures, ouverture?.date ?? null, anneeCourante, frontiere, modele.plan, sortiesDesBiens), anneeCourante)
  const exercicesDesDotations = [...new Set(dotationsManquantes.map((d) => d.annee))].sort((a, b) => a - b)
  // LA REPRISE CONFRONTÉE AU REGISTRE (IMMO-Q1, lib/repriseDesAmortissements.ts) : le cumul des amortissements que le registre
  // calcule au 31 décembre qui précède l'ouverture, compte par compte, face au compte 28 de la balance reprise. Muette sans
  // balance reprise, dès qu'un exercice de la reprise est validé (les biens ne se modifient plus), et sur une lecture partielle.
  const repriseDesBiens = entreesDeLaRepriseDesBiensIncompletes !== null ? null
    : confronterLesAmortissementsRepris(immobilisations, natures, aNouveaux, anneesValidees, modele.plan)
  // LE CUMUL D'UN BIEN OUBLIÉ À LA REPRISE CONFRONTÉ AU COMPTE 28 (BIENREPRIS4-Q1 (A), lib/cumulsApresLaValidationConfrontes.ts) :
  // celle d'IMMO-Q1 se tait dès qu'un exercice est validé ; celle-ci dit, compte par compte à la frontière, l'écart que laisse le
  // cumul de l'ancien tableau d'un bien inscrit après la validation. Muette le drapeau de la n° 142 baissé, et sur une lecture
  // partielle (les sorties comprises).
  const cumulsApresLaValidation = entreesDesCumulsApresLaValidationIncompletes !== null || sortiesDesBiens === null ? null
    : confronterLesCumulsApresLaValidation({
      immobilisations, natures, reprise: aNouveaux, ecritures, frontiere, sorties: sortiesDesBiens, plan: modele.plan,
    })
  // Les forfaits kilométriques qui manquent au brouillon, sur la même règle (lib/forfaitKilometrique.ts) : celui
  // d'un exercice FINI qui n'est pas écrit, et celui qui ne suit plus le cadre 7. La 2035 compte le forfait en
  // case BJ depuis le cadre 7, le FEC depuis le brouillon. Il dépend lui aussi de l'ouverture du dossier, avant
  // laquelle l'exercice est dans les comptes repris : lue à moitié, le point se tait.
  const forfaitsManquants = ouvertureIncomplete !== null
    ? []
    : forfaitsEnDefaut(forfaitsDuCadre7(vehicules, ecritures, modele, ouverture?.date ?? null, anneeCourante, frontiere), anneeCourante)
  const exercicesDesForfaits = [...new Set(forfaitsManquants.map((f) => f.vehicule.annee))].sort((a, b) => a - b)
  // LA TVA LIQUIDÉE ET PAYÉE (lib/liquidationTva.ts) : une liquidation qui ne suit plus ce que sa déclaration a
  // enregistré, un paiement dont l'écriture ne suit plus son mouvement — défensifs tous deux, la base les écrit
  // ensemble —, et les périodes dont la déclaration manque, une fois son échéance passée. Celles-ci sur les exercices où
  // le dossier a une activité, hors des exercices validés et des périodes reprises : elles se taisent sur une lecture
  // partielle des déclarations ou de l'ouverture, qui ferait réclamer une période déclarée ou reprise.
  const liquidationsPerimees = liquidationsDesynchronisees(ecritures, declarationsTva, frontiere, modele.plan)
  const paiementsTvaPerimes = paiementsTvaDesynchronises(ecritures, lignes, frontiere, modele.plan, banques)
  const anneesActives = [
    ...lignes.map((l) => anneeDe(l.date)),
    ...piecesValidees.flatMap((p) => (p.date_piece ? [anneeDe(p.date_piece)] : [])),
  ]
  const periodesTvaEnRetard = !assujettiTva || declarationsPartielles || ouvertureIncomplete !== null
    ? []
    : periodesEnRetard(declarationsTva, periodiciteTva, anneesActives, premierJourDuMois, ouverture?.date ?? null, frontiere)
  const libellesEnRetard = periodesTvaEnRetard.length > 6
    ? `${periodesTvaEnRetard.slice(0, 6).map((p) => p.libelle).join(', ')} et ${accorder(periodesTvaEnRetard.length - 6, 'autre')}`
    : periodesTvaEnRetard.map((p) => p.libelle).join(', ')
  // Signal plus grave que « en attente de rapprochement » : un montant qui n'apparaît nulle part dans
  // le relevé importé, à aucune date, révèle soit un relevé incomplet soit un montant faux — voir
  // lib/appariementBanque.ts. Ne porte que sur les pièces jamais rattachées à un mouvement, comme
  // BanqueTab.
  // Réglées par un rapprochement simple OU par la part d'un virement groupé : une pièce payée avec d'autres
  // n'a pas son montant sur une ligne du relevé, et ce n'est pas un montant suspect.
  const piecesRapprocheesIds = piecesPayees(paiements)
  // Un virement groupé dont une part ne justifie plus rien — sa pièce supprimée depuis —, ou dont les parts
  // ne font plus le mouvement (défensif, la base vérifie la somme). Et une pièce payée plus que son montant :
  // la 2035 la compte une fois, l'argent versé en trop n'y est nulle part (lib/reglementGroupe.ts).
  // Compté par MOUVEMENT : une part sans pièce et une somme qui ne tombe plus juste sont deux raisons pour un
  // seul virement à reprendre.
  const reglementsFaux = reglementsPartiels ? [] : [...new Set(reglementsGroupesIncoherents(lignes, reglements).map((r) => r.ligne.id))]
  // Ni l'exemplaire d'une facture source (étape VF6e) : il ne se règle pas, sa facture s'encaisse (G4 refuse son
  // rapprochement, la part d'un virement groupé et son écriture).
  // Le drapeau du change levé, ni la facture en devise que le change seul fait payer plus (lib/ecartsDeReglement.ts) : son
  // écart va au 656 ou au 756, elle garde le montant du jour de la facture.
  const payeesEnTrop = sansLesEcartsDeChange(piecesPayeesEnTrop(validesQuiComptent, paiements), modele.mode)
  const lettragesQuiNeTiennentPlus = etatsLettrages.filter((e) => e.motif !== null)
  // `piecesValidees` et non `pieces` : ce contrôle ne vise que les pièces VALIDÉES, et son libellé le
  // dit. L'état s'appelait `pieces` quand ce point a été écrit, alors qu'il ne portait déjà que les
  // validées — c'est exactement le nom trompeur que le renommage a supprimé.
  // Ni une pièce qu'un lettrage fait à la main qui tient solde : une facture lettrée avec son avoir n'attend aucun
  // mouvement, et son montant ne sera jamais dans le relevé. Le même critère que l'onglet Banque, où mène ce point.
  // Ni l'exemplaire d'une facture source (étape VF6a) : il ne se règle pas, sa facture s'encaisse — l'envoyer chercher dans
  // le relevé mènerait à le rapprocher, ce que G4 (VF6b) refusera.
  // Une caisse lue en partie le tait aussi : une pièce payée en espèces n'a, par construction, aucun mouvement du relevé.
  // Ni, en trésorerie, la note de frais de l'exploitant (L1, lib/noteDeFraisEnTresorerie.ts) : elle compte à sa date, face au
  // compte de l'exploitant, et ne justifie aucun mouvement — une note jamais remboursée, ou remboursée l'année suivante,
  // n'a pas de montant à trouver dans le relevé, et ce point en erreur la disait « suspecte » (la troisième passe de la
  // répétition, src/lib/repetitionDUneAnnee3.test.ts).
  // Tu sur des ventes facturées lues en partie, comme ses voisins (checklist-1#1) : une part de virement mixte non lue la ferait
  // paraître introuvable.
  const montantSuspect = paiementsDeLaCaisseInconnus || ventesFacturees?.etat === 'incomplete' ? [] : piecesMontantIntrouvableEnBanque(
    horsDesNotesDeLExploitant(validesQuiComptent, modele.mode).filter((p) => !piecesRapprocheesIds.has(p.id) && !lettreesALaMain.has(p.id)),
    lignes,
  )

  // L'OUVERTURE DE L'EXERCICE QUI SUIT LE DERNIER VALIDÉ, CONFRONTÉE À LA CLÔTURE DU PRÉCÉDENT (O33-Q3) : le calcul de l'onglet
  // Bilan et du préalable de la validation (`ouverture-en-ecart`, O33-Q1), sur les mêmes entrées — tout le brouillon, les
  // catégories, la reprise, les soldes reportés, les exercices validés, les pièces des deux piles (leur tiers) et le modèle —,
  // et les mêmes mots (`ouvertureEnEcart`). Sans exercice à confronter (rien de validé : premier exercice, ou balance reprise
  // que son import a contrôlée), sans confrontation (l'ouverture attend la validation du précédent, que l'ordre refuse déjà)
  // ou sur concordance, le point se tait ; lue en partie, une entrée le tait aussi, et l'écran le dit : jamais « aucun écart »
  // sur ce qu'on n'a pas lu en entier.
  // L'INVENTAIRE DE CHAQUE EXERCICE QUE RIEN NE FIGE (ligne 35, INV6) : sans objet le drapeau baissé ou en trésorerie, aucun
  // point. Lu en partie, la lecture l'a dit (`lectureIncomplete`) et rendu sans objet : rien ne s'affirme.
  const inventaire = pointsDeLInventaire({
    inventaire: inventaireDesControles(d.inventaire, modele.mode), brouillon: ecritures, anneesValidees, anneeCourante,
    premierExercice: premierExerciceDuDossier(aNouveaux, ecritures),
  })
  const exerciceDeLOuverture = exerciceAConfronter(anneesValidees)
  const confrontation = exerciceDeLOuverture === null || entreesDeLOuvertureIncompletes !== null
    ? null
    : confronterLOuverture({
      exercice: exerciceDeLOuverture, ecritures, categories, reprise: aNouveaux, reportes: soldesReportes, anneesValidees,
      pieces: toutesPieces, modele, aujourdHui,
    }, 'complete')
  const ecartDOuverture = confrontation?.etat === 'ecarts' ? ouvertureEnEcart(confrontation) : null

  // L'OUVERTURE DE LA BANQUE ÉCLATÉE ENTRE LES COMPTES BANCAIRES (ligne 26.6, MCB5g ; lib/ouvertureEclatee.ts) : l'écriture du
  // 1er janvier qui passe à chaque compte bancaire son solde au relevé de la veille, dite à écrire, à réécrire ou à retirer pour
  // chaque exercice ouvert, aux mots de la carte de l'onglet Écritures et du préalable de la validation (`phraseDeLEclatement`) —
  // dite ici avant le geste. Les comptes lus en entier seulement : drapeau `COMPTES_BANCAIRES_PREVUS` baissé (`sans_objet`) ou
  // comptes illisibles, rien ; le relevé ou ses contrôles lus en partie (`controlesReleves` nul), rien ; le brouillon, la reprise
  // ou les soldes reportés lus en partie (`entreesDeLOuvertureIncompletes`), rien — jamais « rien à éclater » sur ce qu'on n'a
  // pas lu en entier, et l'écran le dit (`lectureIncomplete`).
  const eclatements = comptesBancaires.etat !== 'lus' || controlesReleves === null || releveDesComptes.etat !== 'parts'
    || entreesDeLOuvertureIncompletes !== null
    ? []
    : eclatementsAFaire({
      role: modele.plan.banque, parts: releveDesComptes.parts, reprise: aNouveaux, reportes: soldesReportes, anneesValidees,
      datesDesEcritures: ecritures.map((e) => e.date), datesDesMouvements: lignes.map((l) => l.date),
    }, ecritures)
  const exercicesAEclater = eclatements.map((x) => x.annee)

  // LA CAISSE DU DOSSIER (ligne 26.6, étape C3b ; lib/controlesDeLaCaisse.ts ; conception, § 4 et § 5) : quatre points, que
  // la caisse lue EN ENTIER fait paraître. ABSENTE (le drapeau baissé), rien n'est calculé et la liste est celle d'hier, au
  // caractère près. Lue en partie, ou une de ses entrées (`entreesDeLaCaisseIncompletes`), ils se taisent — leur silence ne
  // prouverait rien —, et l'écran le dit. Les espèces des factures d'un dossier basculé (la lecture des ventes facturées) ne
  // servent qu'à deux d'entre eux : lues en partie, ces deux-là se taisent seuls, sous le bandeau des ventes facturées.
  // Trois points mènent à l'onglet Caisse (étape C4), où l'opération se retire et se saisit de nouveau, et leur détail nomme
  // chaque opération ; le quatrième mène à Banque, où le mouvement se voit sous « Rapprochés ».
  const caisseJugee = caisseLue !== null && entreesDeLaCaisseIncompletes === null ? caisseLue.operations : null
  const especes: EspecesDesFactures = ventesFacturees === null ? { etat: 'sans_objet' }
    : ventesFacturees.etat === 'incomplete' ? { etat: 'incomplete', motif: ventesFacturees.motif }
      : { etat: 'lues', encaissements: ventesFacturees.sources.encaissements, factures: ventesFacturees.sources.factures }
  const dossierDeLaCaisse = {
    modele, assujettiTva, categories, ecritures, frontiere, ouvertures: aNouveaux, mouvements: lignes, especes,
    // Les pièces de vente : l'ensemble du jour d'une recette compte leurs paiements par la caisse (étape C9b).
    piecesDeVente: piecesDeVenteDe(toutesPieces),
  }
  const caisseAReprendre = caisseJugee === null ? [] : operationsDeCaisseAReprendre(caisseJugee, dossierDeLaCaisse)
  const etatDeLaCaisse = caisseJugee === null ? null : etatDeLaCaisseLue(caisseJugee, dossierDeLaCaisse)
  const caisseEnNegatif = etatDeLaCaisse === null ? null : caisseNegative(etatDeLaCaisse, frontiere)
  const recettesARevoir = etatDeLaCaisse === null || caisseJugee === null ? [] : recettesDeCaisseARevoir(caisseJugee, etatDeLaCaisse, frontiere)
  // Un symptôme, dans un dossier qui tient une caisse — une opération vivante, les espèces d'une facture source (§ 4 a ;
  // C6-Q1), un solde repris ou un mouvement classé sur la caisse (la relecture du 31/10/2026 : le relevé importé avant le
  // brouillard) : un crédit libellé « VERSEMENT ESPECES » rangé en recette compte peut-être deux fois les espèces que la caisse
  // a déjà comptées. La reprise et le relevé sont lus en entier quand la caisse est jugée (`entreesDeLaCaisseIncompletes`).
  const repriseEtReleve = {
    compteCaisse: modele.plan.caisse,
    ouvertures: caisseJugee === null ? null : aNouveaux,
    mouvements: caisseJugee === null ? null : lignes,
  }
  const versementsEnRecette = caisseJugee === null || dossierTientUneCaisse(caisseDuDossier, especes, repriseEtReleve) !== 'oui' ? []
    : versementsDEspecesEnRecette(lignes, ventilations, categories, assujettiTva, frontiere)
  // UN MOUVEMENT D'AVANT L'OUVERTURE CLASSÉ SUR LA CAISSE (étape C9b ; le défaut K1) : ses espèces sont dans les comptes repris,
  // et le classement les compte une seconde fois. La migration `paiement_par_la_caisse` en refuse le classement et borne la
  // caisse en base : le point vient avec elle (`PAIEMENT_PAR_LA_CAISSE_EXPORTE`), sur la caisse jugée (la reprise et le relevé
  // lus en entier). Celui qui y est se retire depuis sa fiche, dans Banque.
  const avantLOuverture = caisseJugee === null || !PAIEMENT_PAR_LA_CAISSE_EXPORTE ? []
    : mouvementsDAvantLOuverture(lignes, aNouveaux, modele.plan.caisse, frontiere)
  // LA RELECTURE DU 01/11/2026. Le paiement d'une pièce que sa pièce contredit depuis — son type, ou son montant changé
  // (les défauts 2 et 4) : jugé sur la caisse jugée et sur TOUS les paiements de la pièce, que le relevé, ses parts et les
  // ventes facturées lus en partie rendraient faux — ils taisent alors le point, comme « payée en partie ». Et la pièce à
  // valider qu'un paiement cite (le défaut 1), que la validation de l'exercice du paiement attend.
  const paiementsARetirer = caisseJugee === null || !PAIEMENT_PAR_LA_CAISSE_EXPORTE ? []
    : paiementsParLaCaisseARetirer(caisseJugee, toutesPieces, paiements, frontiere)
      .filter((x) => x.raison === 'sens' || !(paiementsPartiels || ventesFacturees?.etat === 'incomplete'))
  const piecesAValiderPayees = caisseJugee === null || !PAIEMENT_PAR_LA_CAISSE_EXPORTE ? []
    : paiementsDePiecesAValider(caisseJugee, piecesAValider, frontiere)

  // La suite des soldes, compte après compte (MCB4) : deux relevés de deux comptes ne se suivent jamais. Muette quand les
  // contrôles, le relevé ou les comptes ne sont pas lus en entier.
  const rupturesDuReleve = controlesReleves === null || releveDesComptes.etat !== 'parts' ? []
    : rupturesDesReleves(jonctionsParCompte(releveDesComptes.parts))
  // REL-BQ1-Q4 (A) : les relevés qui ne tiennent plus depuis leur import (lib/relevesQuiNeTiennentPlus.ts), le drapeau
  // `COUVERTURE_RELUE_PREVUE` levé seulement. Muets sur une lecture partielle des contrôles ou du relevé, comme les ruptures, et
  // sur une part qu'il manque de quoi relire.
  const quiNeTiennentPlus = !COUVERTURE_RELUE_PREVUE || controlesReleves === null || releveDesComptes.etat !== 'parts' ? []
    : relevesQuiNeTiennentPlus(releveDesComptes.parts) ?? []
  // L'exercice de chaque point qui mène à Pièces ou à Banque (voir `exercice`) : la date de ses pièces, ou celle de ses mouvements.
  const datesDesPieces = (pieces: readonly Pick<Piece, 'date_piece'>[]) => exerciceDesDates(pieces.map((p) => p.date_piece))
  const datesDesMouvements = (mouvements: readonly { date: string }[]) => exerciceDesDates(mouvements.map((l) => l.date))
  const dateDuMouvement = new Map(lignes.map((l) => [l.id, l.date]))
  const datesDesIdsDeMouvements = (ids: readonly string[]) => exerciceDesDates(ids.map((id) => dateDuMouvement.get(id) ?? null))
  // LE FILTRE DE BANQUE QUI MONTRE CE QU'UN POINT COMPTE (VUE-Q3 (A) ; relecture adverse de la Vue d'ensemble du 12/12/2026) :
  // le bouton tire le filtre de la phrase (lib/filtreDeBanqueDemande.ts), et sans filtre nommé Banque s'ouvre sur « Non
  // rapprochés », qui ne montre ni un mouvement rapproché ni un ignoré. Le nom se tire des statuts des mouvements comptés : le
  // statut commun, sinon « Tous » — jamais un filtre deviné de la nature du point.
  const statutDuMouvement = new Map(lignes.map((l) => [l.id, l.statut]))
  const filtreDesMouvements = (ids: readonly string[]) =>
    `Dans Banque, filtre « ${nomDuFiltreDesStatuts(ids.map((id) => statutDuMouvement.get(id)))} »`
  // Les mouvements du relevé qui paient ces pièces (un rapprochement, une part d'un virement groupé ou d'encaissements) ; la
  // caisse n'est pas un mouvement de Banque.
  const mouvementsQuiPaient = (pieceIds: readonly string[]) =>
    [...new Set(pieceIds.flatMap((id) => (paiements.get(id) ?? []).filter(estParLeReleve).map((p) => p.id)))]
  const pointsEcrits: PointATraiter[] = [
    // En tête, et en « erreur » : c'est le seul point de cette liste qui ne se voit nulle part
    // ailleurs. Une pièce validée sans catégorie a l'air traitée — elle ne produit pourtant ni
    // écriture ni ligne de 2035, et aucun autre contrôle ne la voit (voir lib/controles.ts).
    // Avant tout le reste : si le relevé lui-même est incomplet, les mouvements manquants faussent le
    // rapprochement, les totaux et la clôture. Corriger en aval ce qui vient d'une source amputée
    // revient à bâtir sur du sable.
    { id: 'releve-incoherent', label: 'relevé[s] bancaire[s] qui ne [boucle|bouclent] pas — mouvements manquants', action: 'Voir les relevés en écart', nb: relevesIncoherents.length, cible: 'banque', severite: 'erreur' },
    // RELEVE-Q1 : deux relevés qui se suivent, le solde de clôture de l'un n'est pas le solde d'ouverture de l'autre — un relevé
    // exporté en partie, que son propre contrôle ne voit pas (il boucle). « Attention » : une alerte, jamais un blocage ; l'onglet
    // Banque montre chaque rupture. Muet sur une lecture partielle des contrôles ou du relevé (`controlesReleves` nul).
    { id: 'releves-en-rupture', label: 'paire[s] de relevés bancaires qui ne se [suit|suivent] pas — le solde de clôture de l’un n’est pas l’ouverture du suivant', action: 'Voir ces relevés', nb: rupturesDuReleve.length, cible: 'banque', severite: 'attention', detail: detailDesRuptures(rupturesDuReleve) },
    // REL-BQ1-Q4 (A), décision du cabinet du 17/12/2026 : un relevé contrôlé dont un mouvement de sa période a changé depuis son
    // import ; l'onglet Banque montre chacun, avec son écart. « Attention », sous les deux états de `RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU` :
    // levé, la validation n'est retenue que par le relevé dont la carte de Banque offre un retrait (VALID-RELEVE-Q2 (A), préparée le
    // 24/12/2026, `releves-qui-ne-tiennent-plus-retenus`, lib/relevesRetenusParLeRemede.ts), un calcul qui lit ce qui cite les
    // mouvements, que la Vue d'ensemble ne lit pas — le préalable dit lesquels, la tuile « Anomalies » les compte ; une « erreur » ici
    // aurait dit bloquant un relevé qui ne retient rien. Le drapeau `COUVERTURE_RELUE_PREVUE` baissé, le point n'existe pas : la liste
    // d'hier, à l'octet.
    ...(COUVERTURE_RELUE_PREVUE ? [{ id: 'releves-qui-ne-tiennent-plus', label: 'relevé[s] bancaire[s] qui ne [tient|tiennent] plus depuis [son|leur] import — un mouvement de [sa|leur] période a changé', action: 'Voir ces relevés', nb: quiNeTiennentPlus.length, cible: 'banque', severite: 'attention', detail: detailDesRelevesQuiNeTiennentPlus(quiNeTiennentPlus) } satisfies PointATraiter] : []),
    // Un montant qui n'apparaît nulle part dans le relevé, à aucune date : relevé incomplet ou montant
    // faux, deux causes qu'aucune règle interne au document ne peut départager (voir CLAUDE.md,
    // « Fiabilité de l'extraction OCR sur les montants »).
    { id: 'montant-suspect', label: 'pièce[s] validée[s] dont le montant ne correspond à aucun mouvement bancaire', action: 'Voir ces montants', nb: montantSuspect.length, cible: 'banque', severite: 'erreur' },
    // UNE INFORMATION, JAMAIS UN BLOCAGE (étape A8c4) : la pièce de vente citée par une facture reprise ne compte plus, en
    // trésorerie, que ses paiements d'avant la reprise ; son reste est réglé par le registre de sa facture reprise. La
    // Checklist n'a que deux sévérités : « attention », la plus douce, sans rien retenir.
    { id: 'reglee-par-sa-facture-reprise', label: 'pièce[s] de vente réglée[s] par le registre de [sa|leur] facture reprise — seuls [ses|leurs] paiements d’avant la reprise comptent', action: 'Voir ces pièces', nb: reglesParLeurFactureReprise.length, cible: 'pieces', severite: 'attention', exercice: datesDesPieces(reglesParLeurFactureReprise) },
    { id: 'piste-rompue', label: "écriture[s] sans justificatif ou sans mouvement — piste d'audit rompue", action: 'Voir les écritures concernées', nb: ruptures.length, cible: 'ecritures', severite: 'erreur' },
    { id: 'sans-categorie', label: 'pièce[s] validée[s] sans catégorie — invisible[s] en compta', action: 'Catégoriser ces pièces', nb: sansCategorie.length, cible: 'pieces', severite: 'erreur', detail: detailPiecesSansDate(sansCategorie), exercice: datesDesPieces(sansCategorie) },
    // « Erreur » et non « attention » : ce n'est pas une TVA douteuse, c'est une TVA dont le calcul
    // démontre qu'elle est fausse. Elle part telle quelle en TVA déductible et dans la charge.
    { id: 'tva-impossible', label: 'pièce[s] dont la TVA est arithmétiquement impossible', action: 'Corriger ces montants', nb: tvaImpossible.length, cible: 'pieces', severite: 'erreur', detail: detailPiecesSansDate(tvaImpossible.map((t) => t.piece)), exercice: datesDesPieces(tvaImpossible.map((t) => t.piece)) },
    // Le bouton ne suffit PAS à trouver la pièce : elle est par définition dans un exercice futur,
    // donc écartée par le sélecteur d'exercice de l'en-tête, qui s'ouvre toujours sur une année
    // précise. « Corrigez ces dates » menait donc vers une liste où la pièce n'apparaît même pas —
    // et un point qui compte sans pouvoir montrer se paie en crédit.
    // Ce détail-ci reste ÉCRIT EN DUR, contrairement à ses voisins : la pièce a bien une date, elle
    // est seulement dans une autre année, donc `detailPiecesSansDate` n'aurait rien à en dire. Ce
    // point s'annonçait « le seul » dans ce cas ; il ne l'était que parmi les pièces DATÉES.
    { id: 'date-impossible', label: 'pièce[s] datée[s] après [son|leur] dépôt — rangée[s] dans le mauvais exercice', action: 'Corriger ces dates', nb: dateImpossible.length, cible: 'pieces', severite: 'erreur', detail: "Choisir « toutes les années » dans l'en-tête du dossier pour les voir : elles portent le badge « Date impossible ».", exercice: dateImpossible.length > 0 ? 'toutes' : undefined },
    // « Attention », et non plus « erreur » (MVPD7-Q5, sur la recommandation) : la pièce part peut-être
    // dans le mauvais mois, parfois le mauvais exercice, mais le contrôle est une heuristique — une
    // facture datée du dernier jour du mois d'avant le déclenche à tort, et la seule issue d'une erreur
    // était de fausser sa date. Le cabinet regarde les deux pièces ; la validation l'avertit de même, sans
    // s'en empêcher (lib/prealablesValidation.ts). Il bloque encore un rapprochement bancaire qui était
    // certain (voir lib/controles.ts) — le rapprochement, lui, n'annonce qu'un doute.
    { id: 'mois-en-double', label: "mois d'abonnement en double, avec un mois voisin vide — une pièce mal datée ou en double", action: 'Vérifier ces pièces', nb: moisEnDouble.length, cible: 'pieces', severite: 'attention', exercice: exerciceDesDates(moisEnDouble.map((m) => `${m.mois}-01`)) },
    // Le même achat entré deux fois (D1 de la relecture du 04/11/2026) : sa charge compte deux fois dans la 2035.
    { id: 'pieces-sans-empreinte', label: MESSAGE_PIECES_SANS_EMPREINTE, action: 'Voir ces pièces', nb: sansEmpreinte.length, cible: 'pieces', severite: 'attention', detail: detailPiecesSansDate(sansEmpreinte), exercice: datesDesPieces(sansEmpreinte) },
    { id: 'doublons-probables', label: 'paire[s] de pièces de dépense au même montant, du même fournisseur, à sept jours au plus — le même achat entré deux fois ?', action: 'Voir ces pièces', nb: doublonsDuDossier.length, cible: 'pieces', severite: 'attention', detail: detailDesDoublonsProbables(doublonsDuDossier), exercice: datesDesPieces(doublonsDuDossier.flatMap((p) => [p.a, p.b])) },
    // « Erreur » : si les deux sont validées et catégorisées, la même charge est comptée deux fois —
    // dans la 2035 comme dans la balance. Et l'empreinte du FICHIER ne peut pas le voir (voir
    // lib/doublonsTexte.ts), donc aucun autre écran ne le signale.
    //
    // La destination suit le doublon, elle n'est pas écrite en dur. `cible: 'pieces'` était juste
    // tant que seules les pièces portaient un texte OCR ; depuis que les documents en ont un
    // (20/09/2026), un groupe peut n'être fait que de documents — et l'onglet Pièces n'a alors
    // aucune ligne à montrer. Un point qui annonce « 1 » et renvoie vers un écran vide est pire
    // qu'un point absent : l'opérateur cherche, ne trouve pas, et cesse de croire le suivant.
    { id: 'doublon-texte', label: 'document[s] déposé[s] plusieurs fois sous des fichiers différents', action: 'Voir les doublons', nb: doublonsTexte.length, cible: doublonsTexte.some((d) => d.pieceIds.length > 0) ? 'pieces' : 'documents', severite: 'erreur' },
    // LA MÊME FACTURE ÉMISE PORTÉE PAR PLUSIEURS PIÈCES (ligne 28.6) : revenue de la plateforme du client ET de Super PDP,
    // chacune la compte dans la 2035, la CA3 et le brouillon. Le point du dessus ne la voit pas : les deux pièces n'ont ni
    // le même fichier ni le même texte. Le PDF de la même vente déposé à la main ne se reconnaît pas ici — rien ne le relie
    // à sa facture sans rapprocher un montant, une date et un client.
    { id: 'ventes-en-double', label: 'vente[s] portée[s] par plusieurs pièces — la même facture émise comptée plusieurs fois', action: 'Voir ces pièces', nb: enDouble.length, cible: 'pieces', severite: 'erreur', detail: detailVentesEnDouble(enDouble, facturesEmises, toutesPieces) },
    // En « erreur » : la pièce n'a AUCUN montant en euros tant que le taux manque, donc elle ne
    // compte nulle part — ni en charge, ni en TVA, ni dans la 2035. Exactement l'effet d'une pièce
    // sans catégorie, par un autre chemin.
    { id: 'devise-non-convertie', label: 'pièce[s] en devise étrangère non convertie[s] en euros', action: 'Convertir ces pièces', nb: deviseNonConvertie.length, cible: 'pieces', severite: 'erreur', detail: detailPiecesSansDate(deviseNonConvertie), exercice: datesDesPieces(deviseNonConvertie) },
    { id: 'desequilibrees', label: 'écriture[s] déséquilibrée[s]', action: 'Voir les écritures déséquilibrées', nb: groupesDesequilibres.length, cible: 'ecritures', severite: 'erreur' },
    { id: 'desynchronisees', label: 'écriture[s] à régénérer (pièce modifiée depuis)', action: 'Régénérer les écritures concernées', nb: piecesDesynchronisees.length, cible: 'ecritures', severite: 'erreur' },
    // PATIENT-FEC-Q2 (A) : une attention, jamais un préalable — un compte de pièces, jamais un tiers ni un libellé. Le bouton mène à
    // Écritures, dont la section « Écritures à régénérer » les liste, le même drapeau levé, avec « Régénérer ».
    ...(libellesDHier === null ? [] : [{ id: 'libelles-a-regenerer-en-sante', label: LIBELLE_DU_POINT_DES_LIBELLES, action: 'Régénérer ces écritures', nb: piecesAuxLibellesDHier.length, cible: 'ecritures', severite: 'attention', detail: detailDesLibellesFiges(libellesDHier) } satisfies PointATraiter]),
    // Le pendant côté relevé : un mouvement affecté dont l'écriture n'est plus celle de sa catégorie.
    { id: 'affectes-perimes', label: 'mouvement[s] affecté[s] dont l’écriture ne suit plus la catégorie', action: 'Réaffecter ces mouvements', nb: affectesPerimes.length, cible: 'ecritures', severite: 'erreur' },
    // Le pendant pour un emprunt : rapprocher de nouveau l'échéance (fiche du mouvement, « Corriger le
    // découpage ») réécrit son écriture.
    {
      id: 'echeances-emprunt-perimees', label: 'échéance[s] d’emprunt dont l’écriture ne suit plus le découpage', action: 'Rapprocher de nouveau ces échéances', nb: echeancesPerimees.length, cible: 'banque', severite: 'erreur',
      detail: echeancesPerimees.length > 0 ? `${filtreDesMouvements(echeancesPerimees.map((l) => l.id))}.` : undefined, exercice: datesDesMouvements(echeancesPerimees),
    },
    // Le pendant pour un mouvement ventilé : « Réécrire », dans Écritures, reprend l'écriture depuis ses parts.
    { id: 'ventiles-perimes', label: 'mouvement[s] ventilé[s] dont l’écriture ne suit plus les parts', action: 'Réécrire ces ventilations', nb: ventilesPerimes.length, cible: 'ecritures', severite: 'erreur' },
    // Le pendant pour un mouvement écrit sur un compte de bilan : « Réécrire », dans Écritures. Défensif — la base écrit
    // le compte et l'écriture ensemble —, mais une écriture retirée par un autre chemin sortirait du FEC en silence.
    { id: 'comptes-de-bilan-perimes', label: 'mouvement[s] écrit[s] sur un compte de bilan dont l’écriture ne suit plus le compte', action: 'Réécrire ces mouvements', nb: bilanPerimes.length, cible: 'ecritures', severite: 'erreur' },
    // Le pendant pour la TVA : une liquidation qui ne suit plus ce que sa déclaration a enregistré, un paiement dont
    // l'écriture ne suit plus son mouvement. « Réécrire », dans Écritures, les reprend — la liquidation depuis la
    // déclaration déposée, sans la retirer.
    { id: 'liquidations-tva-perimees', label: 'déclaration[s] de TVA dont l’écriture de liquidation manque ou ne suit plus la déclaration', action: 'Réécrire ces liquidations', nb: liquidationsPerimees.length, cible: 'ecritures', severite: 'erreur' },
    { id: 'paiements-tva-perimes', label: 'paiement[s] ou remboursement[s] de TVA dont l’écriture ne suit plus le mouvement', action: 'Réécrire ces paiements', nb: paiementsTvaPerimes.length, cible: 'ecritures', severite: 'erreur' },
    // « Erreur » : la 2035 compte ce que disent les parts, l'écriture autre chose. Défensif — la base
    // vérifie la somme —, mais une part écrite ou retirée par un autre chemin ne se verrait nulle part.
    { id: 'ventilations-incoherentes', label: 'mouvement[s] ventilé[s] dont les parts ne font plus le mouvement', action: 'Modifier ou annuler ces ventilations', nb: ventilationsFausses.length, cible: 'banque', severite: 'erreur', exercice: datesDesMouvements(ventilationsFausses.map((v) => v.ligne)),
      detail: ventilationsFausses.length > 0 ? `${filtreDesMouvements(ventilationsFausses.map((v) => v.ligne.id))}.` : undefined },
    // « Erreur » : la TVA collectée d'un assujetti manque à sa CA3 — l'onglet TVA écarte ces recettes —, et
    // la 2035 compte la taxe comme du chiffre d'affaires. Rien ne choisit le taux à la place du cabinet : la
    // fiche du mouvement le demande, et réaffecter (ou ventiler de nouveau) l'écrit. Dans la liste de Banque,
    // ces mouvements portent la pastille « TVA à choisir » — sous le filtre « Rapprochés » : le filtre par
    // défaut, « Non rapprochés », ne les montre pas.
    { id: 'recettes-affectees-assujetti', label: 'encaissement[s] affecté[s] ou ventilé[s] en recette sans taux de TVA, sur un dossier assujetti', action: 'Choisir leur taux de TVA', nb: recettesSansTva.length + recettesVentileesSansTva.length, cible: 'banque', severite: 'erreur', detail: 'Dans Banque, filtre « Rapprochés » : ils portent la pastille « TVA à choisir ».', exercice: datesDesMouvements([...recettesSansTva.map((m) => m.ligne), ...recettesVentileesSansTva]) },
    // « Erreur » comme une pièce validée sans catégorie : le virement a l'air traité — il est classé —,
    // donc plus personne ne le regarde, et il manque au FEC. L'onglet Virements les montre et les écrit.
    { id: 'virements-sans-ecriture', label: 'virement[s] personnel[s] sans écriture — absent[s] du FEC et de la trésorerie', action: 'Écrire ces virements', nb: virementsAEcrire.length, cible: 'virements', severite: 'erreur' },
    // « Erreur » pour la même raison : l'échéance a l'air payée, son prélèvement est rapproché, et rien ne
    // l'écrit. L'onglet Cotisations les montre et les écrit.
    { id: 'cotisations-sans-ecriture', label: 'échéance[s] de cotisation payée[s] dont l’écriture manque ou n’est plus à jour — absente[s] du FEC', action: 'Écrire ces échéances', nb: cotisationsSansEcriture.length, cible: 'cotisations', severite: 'erreur' },
    // « Erreur » : un encaissement rapproché d'un appel compterait un remboursement comme une charge ; il
    // ne s'écrit pas, et l'échéance reste comptée à sa date. Le geste est d'annuler le rapprochement.
    // « Erreur » (COT-Q2) : la 2035 déduirait la part non déductible de leur CSG-CRDS, et la validation les refuse. Le geste
    // commence dans Banque (annuler le classement) et finit dans Cotisations (rapprocher d'une échéance, CSG-CRDS saisie).
    {
      id: 'cotisations-classees-par-categorie', label: 'mouvement[s] de cotisations classé[s] par une catégorie au poste « Cotisations sociales personnelles » — leur CSG-CRDS reste dans la ligne 25 (BK) de la 2035',
      action: 'Les passer par l’onglet Cotisations', nb: cotisationsClassees.length, cible: 'banque', severite: 'erreur',
      exercice: datesDesMouvements(cotisationsClassees.map((c) => c.ligne)),
      detail: cotisationsClassees.length > 0
        ? `${detailDesCotisationsClassees(cotisationsClassees)} ${filtreDesMouvements(cotisationsClassees.map((c) => c.ligne.id))} : annulez leur classement, puis rapprochez chacun d’une échéance de l’onglet Cotisations, où sa CSG-CRDS se saisit.`
        : undefined,
    },
    { id: 'cotisations-rapprochement-refuse', label: 'rapprochement[s] d’une échéance de cotisation qui ne [peut|peuvent] pas s’écrire', action: 'Annuler ces rapprochements', nb: cotisationsRefusees.length, cible: 'banque', severite: 'erreur', detail: 'Dans Banque, filtre « Rapprochés » : ils portent la pastille « Ne s’écrit pas ».', exercice: datesDesMouvements(cotisationsRefusees.map((r) => r.ligne)) },
    // Avant les autres points d'Écritures : ceux-là disent qu'il MANQUE quelque chose, celui-ci que
    // le brouillon compte quelque chose de faux — une charge immobilisée y est comptée deux fois.
    { id: 'ecritures-sans-objet', label: 'écriture[s] que la pièce ne justifie plus', action: "Retirer l'écriture ou corriger la pièce", nb: ecrituresSansObjetDuDossier.length, cible: 'ecritures', severite: 'erreur' },
    // Même famille qu'« écriture(s) que la pièce ne justifie plus », de l'autre côté de la relation :
    // là c'est le brouillon qui compte quelque chose de faux, ici c'est le relevé qui AFFIRME être
    // justifié. En « erreur » parce que ce n'est pas un travail en retard mais une donnée démontrée
    // fausse — et parce que le mouvement est sorti de tous les écrans qui auraient pu le rattraper.
    // En « erreur » et non « attention » : ce n'est pas un travail en retard, c'est une déduction
    // qui part sur un document signé sans pièce derrière — et le registre est le seul écran qui
    // puisse encore la montrer, la piste d'audit ne couvrant pas les immobilisations.
    { id: 'immos-sans-justificatif', label: 'immobilisation[s] dont le justificatif a été supprimé', action: "Retrouver le justificatif ou retirer l'immobilisation", nb: immosSansJustificatif.length, cible: 'immobilisations', severite: 'erreur' },
    // « Erreur » : la 2035 compte la dotation depuis le registre, le FEC ne la porte que si elle est écrite —
    // les deux livrables diffèrent de la case CH, comme pour un virement personnel sans écriture.
    {
      id: 'dotations-a-ecrire', label: 'dotation[s] aux amortissements à écrire ou qui ne [suit|suivent] plus le registre',
      action: 'Écrire les dotations', nb: dotationsManquantes.length, cible: 'immobilisations', severite: 'erreur',
      detail: exercicesDesDotations.length > 0 ? `Exercice${exercicesDesDotations.length > 1 ? 's' : ''} : ${exercicesDesDotations.join(', ')}.` : undefined,
    },
    // « Erreur », pour la même raison : la 2035 compte le forfait en case BJ depuis le cadre 7, le FEC ne le porte
    // que s'il est écrit. Le cadre 7 vit dans l'onglet Informations, avec la carte qui écrit les forfaits.
    {
      id: 'forfaits-a-ecrire', label: 'forfait[s] kilométrique[s] à écrire ou qui ne [suit|suivent] plus le cadre 7',
      action: 'Écrire les forfaits', nb: forfaitsManquants.length, cible: 'informations', severite: 'erreur',
      detail: exercicesDesForfaits.length > 0 ? `Exercice${exercicesDesForfaits.length > 1 ? 's' : ''} : ${exercicesDesForfaits.join(', ')}.` : undefined,
    },
    // « Erreur » : en trésorerie, l'écriture d'une pièce payée en partie reste déséquilibrée, et le FEC la refuse.
    { id: 'pieces-payees-en-partie', label: 'pièce[s] payée[s] en partie — un paiement manque ?', action: 'Rapprocher le paiement qui manque', nb: payeesEnPartie.length, cible: 'banque', severite: 'erreur', detail: 'Le mouvement qui paie le reste se rapproche depuis sa fiche, dans Banque : la pièce y est offerte pour son reste. Sous « Rapprochés », ses paiements portent la pastille « Reste … à payer ».' },
    {
      id: 'paiements-rejetes-non-repris',
      label: 'pièce[s] validée[s] dont le paiement a été rejeté sans être repris — en attente de paiement',
      action: 'Rapprocher [sa|leur] reprise', nb: auPaiementRejete.length, cible: 'banque', severite: 'attention',
      detail: auPaiementRejete.length > 0
        ? ['Une dépense ne compte que payée (CGI, art. 93, 1) : le mouvement qui reprend le paiement se rapproche depuis sa fiche, dans Banque, où la pièce est offerte pour son montant entier. D’ici là, son écriture reste déséquilibrée et retient la validation.',
          detailPiecesSansDate(auPaiementRejete)].filter((x): x is string => x !== undefined).join(' ')
        : undefined,
      exercice: datesDesPieces(auPaiementRejete),
    },
    // Le pendant du point ci-dessous, de l'autre côté : le mouvement rapproché d'une pièce validée dont la banque manque au
    // brouillon (BANQUE-SANSCONTRE-Q1 (A)). Une attention, jamais un préalable : la pièce n'a encore aucune écriture, et la
    // génération la pose. La phrase nomme le filtre de Banque qui montre ces mouvements ; le bouton mène à Écritures, où est le geste,
    // sans exercice (exerciceDesPoints.test.ts : seuls Pièces et Banque le portent).
    {
      id: 'rapproches-sans-contrepartie',
      label: 'mouvement[s] rapproché[s] dont l’écriture de banque manque — « Générer les écritures manquantes » (Écritures) la pose',
      action: 'Générer les écritures manquantes', nb: rapprochesSansContrepartie.length, cible: 'ecritures', severite: 'attention',
      detail: rapprochesSansContrepartie.length > 0
        ? `${accorderLeGroupe(rapprochesSansContrepartie.length, 'mouvement[s] [est|sont] [rapproché|rapprochés]')} d’une pièce validée qui n’a encore aucune écriture. ${filtreDesMouvements(rapprochesSansContrepartie.map((l) => l.id))} : les mouvements concernés.`
        : undefined,
    },
    { id: 'rapproches-sans-objet', label: 'mouvement[s] bancaire[s] rapproché[s] sans justificatif', action: 'Annuler ou refaire ce rapprochement', nb: rapprochesSansObjet.length, cible: 'banque', severite: 'erreur', exercice: datesDesMouvements(rapprochesSansObjet),
      detail: rapprochesSansObjet.length > 0 ? `${filtreDesMouvements(rapprochesSansObjet.map((l) => l.id))}.` : undefined },
    // La forme groupée du point ci-dessus : une part d'un virement qui règle plusieurs pièces a perdu la
    // sienne, ou les parts ne font plus le mouvement. « Erreur » pour la même raison.
    { id: 'reglements-groupes-incoherents', label: 'virement[s] groupé[s] dont une part ne justifie plus rien ou dont les parts ne font plus le mouvement', action: 'Régler de nouveau ou annuler ces virements', nb: reglementsFaux.length, cible: 'banque', severite: 'erreur', exercice: datesDesIdsDeMouvements(reglementsFaux),
      detail: reglementsFaux.length > 0 ? `${filtreDesMouvements(reglementsFaux)}.` : undefined },
    // « Erreur » : la 2035 compte la pièce une fois, et l'argent versé en trop n'y est nulle part.
    ...(() => {
      const mouvements = mouvementsQuiPaient(payeesEnTrop.map((p) => p.piece.id))
      return [{
        id: 'pieces-payees-en-trop', label: 'pièce[s] payée[s] plus que [son|leur] montant — un paiement en double ?', action: 'Annuler le paiement en trop',
        nb: payeesEnTrop.length, cible: 'banque' as const, severite: 'erreur' as const,
        detail: mouvements.length > 0 ? `${filtreDesMouvements(mouvements)} : les mouvements qui les paient.` : undefined,
        exercice: datesDesIdsDeMouvements(mouvements),
      }]
    })(),
    // LA CAISSE (étape C3b) : trois points en « erreur », que la validation reprend sous les mêmes identifiants — ils ne
    // paraissent que sur une caisse lue ; absente, la liste est celle d'hier.
    ...(caisseLue === null ? [] : [
      // Défensif : la base écrit l'opération et son écriture d'un tenant. Un plan ou un statut de TVA changé depuis la saisie,
      // ou une restauration, la ferait diverger : la 2035 et le FEC ne diraient plus la même caisse.
      {
        // Depuis C9b, aussi le paiement d'une pièce écrite dont la contrepartie manque ou ne suit plus : son remède est
        // « Régénérer » — le libellé le dit avec la migration, celui d'hier sans elle.
        id: 'caisse-a-reprendre', label: PAIEMENT_PAR_LA_CAISSE_EXPORTE
          ? 'opération[s] de caisse dont l’écriture manque, ne suit plus l’opération ou ne peut plus s’écrire — à retirer et saisir de nouveau ; pour le paiement d’une pièce, à régénérer avec ses écritures'
          : 'opération[s] de caisse dont l’écriture manque, ne suit plus l’opération ou ne peut plus s’écrire — à retirer et saisir de nouveau',
        action: 'Voir la caisse', nb: caisseAReprendre.length, cible: 'caisse' as const, severite: 'erreur' as const,
        detail: caisseAReprendre.length > 0 ? detailDesOperationsAReprendre(caisseAReprendre) : undefined,
      },
      // Défensif aussi : la base refuse toute écriture qui rendrait la caisse négative (PCG, art. 1215-53). Seule une
      // restauration d'un état fautif la laisserait ainsi. Un point qui ne compte rien : la caisse l'est ou non.
      {
        id: 'caisse-negative', label: caisseEnNegatif === null ? '' : `La caisse est négative le ${caisseNegativeDite(caisseEnNegatif)} — son solde est débiteur ou nul`,
        action: 'Voir la caisse', nb: caisseEnNegatif === null ? 0 : 1, cible: 'caisse' as const, severite: 'erreur' as const,
        detail: caisseEnNegatif === null ? undefined : 'Une recette en espèces manque avant ce jour, ou une sortie d’espèces est de trop : la saisir, ou la retirer.',
        sansNombre: true,
      },
      // Le défaut K1 (étape C9b) : un mouvement d'avant l'ouverture du dossier, classé sur la caisse — les espèces comptées deux
      // fois. « Erreur » : le bilan de l'exercice porterait la caisse en double.
      ...(!PAIEMENT_PAR_LA_CAISSE_EXPORTE ? [] : [{
        id: 'caisse-mouvements-avant-ouverture',
        label: 'mouvement[s] du relevé classé[s] sur la caisse et daté[s] d’avant l’ouverture du dossier — [ses|leurs] espèces sont déjà dans les comptes repris : à retirer de la caisse',
        action: 'Voir ces mouvements', nb: avantLOuverture.length, cible: 'banque' as const, severite: 'erreur' as const,
        exercice: datesDesMouvements(avantLOuverture),
        detail: avantLOuverture.length > 0
          ? `${detailDesVersementsEnRecette(avantLOuverture)} Dans Banque, filtre « Rapprochés » : sa fiche le remet à traiter.`
          : undefined,
      }]),
      // CAISSE-Q2, (A) : la saisie d'une recette reconnaît les espèces des factures de son jour ; un encaissement enregistré,
      // retiré ou rattaché depuis change ce jour-là, et le total saisi se revoit.
      {
        id: 'recettes-de-caisse-a-revoir', label: 'recette[s] en espèces dont le jour a changé depuis la saisie — un encaissement en espèces d’une facture enregistré, retiré ou rattaché depuis',
        action: 'Voir la caisse', nb: recettesARevoir.length, cible: 'caisse' as const, severite: 'erreur' as const,
        detail: recettesARevoir.length > 0 && etatDeLaCaisse !== null ? detailDesRecettesARevoir(recettesARevoir, etatDeLaCaisse) : undefined,
      },
      // Les défauts 2 et 4 de la relecture du 01/11/2026 : « erreur », son écriture ne s'équilibrerait pas — la validation le
      // reprend sous le même identifiant. Avec la migration seulement : sans elle, aucun paiement par la caisse.
      ...(!PAIEMENT_PAR_LA_CAISSE_EXPORTE ? [] : [{
        id: 'caisse-paiements-a-retirer',
        label: `paiement[s] en espèces que [sa|leur] pièce contredit depuis — un type ou un montant changé : ${motsDuRemedeSelon(CORRECTION_DU_PAIEMENT_EXPORTEE).point}`,
        action: 'Voir la caisse', nb: paiementsARetirer.length, cible: 'caisse' as const, severite: 'erreur' as const,
        detail: paiementsARetirer.length > 0 ? detailDesPaiementsARetirer(paiementsARetirer) : undefined,
      }]),
    ]),
    // « Erreur » : la validation de cet exercice se refuse sur cet écart (même identifiant que son préalable), et le dire ici, c'est
    // le dire AVANT le geste. Rien ne s'y corrige — les soldes reportés sont figés avec l'exercice validé — : le point renvoie
    // à l'onglet Bilan, à la ligne « Ouverture », qui montre l'écart compte par compte. Un point qui ne compte rien : l'exercice
    // entier est concerné ou ne l'est pas, d'où `sansNombre`.
    {
      id: 'ouverture-en-ecart', label: ecartDOuverture?.message ?? '', action: 'Voir l’ouverture dans le bilan',
      nb: ecartDOuverture === null ? 0 : 1, cible: 'bilan', severite: 'erreur', detail: ecartDOuverture?.detail, sansNombre: true,
    },
    // « Erreur » : la validation de l'exercice se refuse tant que son éclatement n'est pas à jour (même identifiant que son
    // préalable ; en base, le filet de MCB5G-Q2). Le point renvoie à l'onglet Écritures, dont la carte « Ouverture de la banque
    // par compte » MONTRE l'éclatement de l'exercice affiché et l'écrit, le réécrit ou le retire d'un clic : le détail nomme
    // l'exercice à choisir. Le libellé, la phrase du plus ancien ; `nb`, le nombre d'exercices, que le libellé ne compte pas.
    {
      id: 'ouverture-a-eclater', label: eclatements[0]?.phrase ?? '', action: 'Éclater l’ouverture dans Écritures',
      nb: eclatements.length, cible: 'ecritures', severite: 'erreur', sansNombre: true,
      detail: eclatements.length === 0 ? undefined
        : `Dans Écritures, sur ${exercicesAEclater.length > 1 ? `les exercices ${exercicesAEclater.slice(0, -1).join(', ')} et ${exercicesAEclater[exercicesAEclater.length - 1]}` : `l’exercice ${exercicesAEclater[0]}`}, `
          + 'la carte « Ouverture de la banque par compte » l’écrit, la réécrit ou la retire d’un clic.',
    },
    // L'INVENTAIRE (ligne 35, INV6 ; lib/inventaireDesControles.ts) : en engagement, l'onglet Inventaire offert. Trois points en
    // ATTENTION — la validation retient déjà l'exercice qu'elle valide, sous ses mots (`inventaire-non-declare`,
    // `inventaire-a-recomposer`, `extourne-manquante`) ; ici ils se voient avant, pour tout exercice que rien ne fige encore.
    // L'onglet Inventaire MONTRE ce qu'ils comptent : la déclaration de l'exercice affiché, et chaque régularisation « à jour »
    // ou « à recomposer » par le même juge ; le détail nomme les exercices à choisir. Sans objet, aucun ne compte.
    {
      id: 'inventaire-a-declarer', label: 'exercice[s] clos dont l’inventaire n’est pas déclaré', action: 'Déclarer l’inventaire',
      nb: inventaire.aDeclarer.length, cible: 'inventaire', severite: 'attention',
      detail: inventaire.aDeclarer.length === 0 ? undefined
        : `Exercice${inventaire.aDeclarer.length > 1 ? 's' : ''} ${exercicesEnMots(inventaire.aDeclarer)} : la validation attend `
          + 'l’inventaire déclaré, même sans aucune régularisation.',
    },
    {
      id: 'regularisations-a-recomposer', label: 'régularisation[s] d’inventaire dont les écritures ne sont plus à jour',
      action: 'Recomposer dans l’inventaire', nb: inventaire.aRecomposer.length, cible: 'inventaire', severite: 'attention',
      detail: inventaire.aRecomposer.length === 0 ? undefined
        : `Dans l’onglet Inventaire, sur ${inventaire.aRecomposer.length > 1 ? 'les exercices' : 'l’exercice'} `
          + `${exercicesEnMots(inventaire.aRecomposer.map((o) => o.exercice))} : chacune s’y dit « à recomposer ».`,
    },
    {
      id: 'extournes-a-reprendre', label: 'régularisation[s] d’un exercice validé sans [son|leur] extourne entière au 1er janvier suivant',
      action: 'Voir l’inventaire', nb: inventaire.extournesAReprendre.length, cible: 'inventaire', severite: 'attention',
      detail: inventaire.extournesAReprendre.length === 0 ? undefined
        : `Constatées en ${exercicesEnMots(inventaire.extournesAReprendre.map((o) => o.exercice))} : l’exercice suivant ne se `
          + 'validera pas sans elles.',
    },
    // Plus de point « déclaration de TVA en écart avec le brouillon » (retiré le 28/09/2026) : le
    // brouillon date la TVA à la PIÈCE et ne porte aucune écriture pour un bien immobilisé, donc il
    // ne pouvait pas dire ce qu'une CA3 déposée sur les encaissements devait contenir — il aurait
    // crié à l'erreur sur des déclarations justes. L'onglet TVA compare chaque déclaration déposée au
    // calcul de SA période (lib/declarationTva.ts). Ne pas le remettre ici tant que la régularisation
    // d'une période déjà déposée (lignes 5B et 2C) n'est pas modélisée : l'écart y resterait
    // signalé en erreur même une fois régularisé.
    { id: 'confiance-basse', label: 'pièce[s] à faible confiance d\'extraction, à vérifier', action: 'Vérifier ces pièces', nb: piecesConfianceBasse.length, cible: 'pieces', severite: 'attention', detail: detailPiecesSansDate(piecesConfianceBasse), exercice: datesDesPieces(piecesConfianceBasse) },
    // RECEP2-Q1b (A) (14/12/2026 ; lib/pdfNonLusRecusParEmail.ts) : un PDF reçu par e-mail qu'aucune lecture n'a lu — au-delà du
    // plafond des lectures du jour, ou sur une lecture ratée —, où un bordereau de télétransmission n'a pas été cherché. Une
    // attention, jamais un préalable.
    ...((pdf) => [{
      id: 'pdf-non-lus-recus-par-email', label: LIBELLE_PDF_NON_LUS_RECUS_PAR_EMAIL, action: 'Ouvrir ces pièces', nb: pdf.length,
      cible: 'pieces' as const, severite: 'attention' as const, detail: DETAIL_PDF_NON_LUS_RECUS_PAR_EMAIL, exercice: datesDesPieces(pdf),
    }])(pdfNonLusRecusParEmail(piecesAValider)),
    // Une pièce reçue que ses preuves rattachent à deux factures émises, ou dont l'identité dit une autre nature que la
    // facture qu'elle désigne : elle n'est la jumelle d'aucune, donc d'aucun des deux contrôles du dessus (ligne 28.6).
    { id: 'jumelles-incoherentes', label: 'pièce[s] reçue[s] dont les preuves contredisent une facture émise', action: 'Vérifier ces pièces', nb: jumellesIncoherentes.length, cible: 'pieces', severite: 'attention', detail: detailJumellesIncoherentes(jumellesIncoherentes, facturesEmises, toutesPieces) },
    // LA JUMELLE INVERSÉE (ligne 28.65, étape VF6e ; lib/ventesJumelles.ts). « Attention » : rien n'est faux tant que la pièce
    // n'est pas validée — la base refuse de la valider sans sa marque (G3) —, et une pièce validée avant la bascule compte
    // comme hier ; dans Justificatifs, elle porte la pastille « À désigner : c’est la facture … », et sa fiche la désigne.
    { id: 'exemplaires-a-designer', label: 'pièce[s] de vente qui [correspond|correspondent] à une facture émise : à désigner comme l’exemplaire de cette facture', action: 'Désigner ces pièces', nb: aDesigner.length, cible: 'pieces', severite: 'attention', detail: detailPiecesADesigner(aDesigner, facturesEmises, toutesPieces) },
    // Le symptôme d'une déclaration à tort (VF6-Q4) : un montant égal ne prouve rien — deux prestations du même prix sont
    // possibles —, d'où l'« attention ». Le détail nomme chaque pièce, que la recherche de Justificatifs retrouve.
    { id: 'ventes-hors-factures-a-verifier', label: 'pièce[s] déclarée[s] vente hors des factures dont le montant est celui d’une facture source sans exemplaire validé', action: 'Vérifier ces pièces', nb: horsFacturesAVerifier.length, cible: 'pieces', severite: 'attention', detail: detailVentesHorsFacturesAVerifier(horsFacturesAVerifier, facturesEmises, toutesPieces) },
    // Un statut à préciser n'est pas une erreur : le dossier retient ses pièces TVA comprise, comme avant que le
    // statut existe. Mais la mention de ses factures et ce qu'il doit à la facturation électronique en dépendent
    // (lib/statutTva.ts), et c'est un réglage à faire une fois — d'où le bloc « Paramétrage ».
    {
      id: 'statut-tva', label: 'Statut de TVA à préciser — la mention de ses factures et ce qu’il doit à la facturation électronique en dépendent',
      action: 'Préciser le statut', nb: statutTva == null ? 1 : 0, cible: 'tva', severite: 'attention', sansNombre: true,
    },
    { id: 'comptes-manquants', label: 'catégorie[s] sans compte comptable', action: 'Compléter le compte comptable', nb: catSansCompte.length, cible: 'ecritures', severite: 'attention' },
    { id: 'postes-manquants', label: 'catégorie[s] sans poste 2035', action: 'Compléter le poste 2035', nb: catSansPoste.length, cible: 'cloture', severite: 'attention' },
    // Le prix d'une cession encaissé, rangé à part dans la limite des prix des cessions de l'exercice (CONC-SORTIE-Q1 (A)) : une
    // attention, jamais un refus — le préalable `prix-de-cession-encaisses` de la validation le redit. Au-delà, une erreur : la
    // validation le retient sous `exclusions-2035`.
    {
      id: 'prix-de-cession-encaisses',
      label: gabaritDesPrixDeCession(prixAcceptes, 'mouvement[s] du relevé rangé[s] en « prix de cession encaissé » — ni recette ni exclusion de la 2035, la plus ou moins-value de la sortie [le|les] porte (CB ou CK)'),
      action: 'Voir ces mouvements', nb: prixAcceptes.reduce((t, c) => t + nombreDeSourcesDuPrix(c), 0), cible: 'banque',
      exercice: exerciceDesDates(prixAcceptes.flatMap(datesDesSourcesDuPrix)),
      detail: prixAcceptes.length === 0 ? undefined : [...prixAcceptes.map(detailDuPrixDeCessionEncaisse), DANS_BANQUE_LES_RAPPROCHES].join(' '),
      severite: 'attention',
    },
    {
      id: 'prix-de-cession-au-dela', label: gabaritDesPrixDeCession(prixAuDela, MESSAGE_DES_PRIX_DE_CESSION_AU_DELA), action: 'Revoir le registre ou le classement',
      nb: prixAuDela.reduce((t, c) => t + nombreDeSourcesDuPrix(c), 0), cible: 'banque',
      exercice: exerciceDesDates(prixAuDela.flatMap(datesDesSourcesDuPrix)),
      detail: prixAuDela.length === 0 ? undefined : [...prixAuDela.map(detailDuPrixDeCessionAuDela), DANS_BANQUE_LES_RAPPROCHES].join(' '),
      severite: 'erreur',
    },
    {
      id: 'comptes-sur-plusieurs-postes', label: LIBELLE_COMPTES_SUR_PLUSIEURS_POSTES, action: 'Revoir le poste de ces catégories',
      nb: comptesMultiPostes.length, cible: 'cloture', severite: 'attention', detail: detailDesComptesSurPlusieursPostes(comptesMultiPostes),
    },
    // Un véhicule refusé ou à saisir tait la réintégration entière de CC (VEH2035-Q2) : le même calcul que le préalable
    // `vehicules-au-reel-a-reprendre` de la validation. Illisibles, les véhicules se disent ici, sans compte.
    d.vehiculesAuReel.etat === 'illisibles'
      ? { id: 'vehicules-au-reel-a-reprendre', label: d.vehiculesAuReel.motif, action: 'Voir les véhicules', nb: 1, sansNombre: true, cible: 'informations', severite: 'attention' }
      : {
        id: 'vehicules-au-reel-a-reprendre', label: MESSAGE_DES_VEHICULES_A_REPRENDRE, action: 'Reprendre ces véhicules',
        // Aucun exercice : l'onglet Informations ne se filtre pas par celui de l'en-tête (exerciceDesPoints.test.ts) ; l'année de
        // chaque véhicule est dans le détail.
        nb: vehiculesARevoir?.length ?? 0, cible: 'informations', severite: 'erreur', detail: detailDesVehiculesAReprendre(vehiculesARevoir ?? []),
      },
    // Une part professionnelle d'un bien que la 2035 refuse tait la réintégration entière des biens mixtes dans CC : le même calcul
    // que le préalable `parts-des-biens-a-reprendre` de la validation. Illisibles, les parts se disent ici, sans compte. Absentes
    // (le drapeau baissé), aucun point : la liste d'avant, à l'octet (l'empreinte `checklist` de chargeEmpreintes.test.ts).
    ...(d.partsDesBiens.etat === 'absentes' ? [] : [d.partsDesBiens.etat === 'illisibles'
      ? { id: 'parts-des-biens-a-reprendre', label: d.partsDesBiens.motif, action: 'Voir le registre', nb: 1, sansNombre: true, cible: 'immobilisations', severite: 'attention' } satisfies PointATraiter
      : {
        id: 'parts-des-biens-a-reprendre', label: MESSAGE_DES_PARTS_DES_BIENS_A_REPRENDRE, action: 'Reprendre ces parts',
        nb: partsDesBiensARevoir?.length ?? 0, cible: 'immobilisations', severite: 'erreur', detail: detailDesPartsDesBiensAReprendre(partsDesBiensARevoir ?? []),
      } satisfies PointATraiter]),
    // Une sortie que la 2035 refuse, ou dont l'exonération gardée n'est plus proposée (conception 63, § 10) : le même calcul que le
    // préalable `sorties-a-reprendre` de la validation. Illisibles, les sorties se taisent ici (`lectureIncomplete` le dit).
    {
      id: 'sorties-a-reprendre', label: MESSAGE_DES_SORTIES_A_REPRENDRE, action: 'Reprendre ces sorties',
      // Aucun exercice : l'année de chaque sortie est dans le détail.
      nb: sortiesARevoir?.length ?? 0, cible: 'immobilisations', severite: 'erreur', detail: detailDesSortiesAReprendre(sortiesARevoir ?? []),
    },
    // L'exonération de l'article 151 septies proposée mais non retenue (SORTIE2Q1-Q2 (A)) : une attention, jamais un refus — elle
    // s'applique de plein droit, le cabinet pouvant l'écarter. L'avertissement `exonerations-non-retenues` de la validation la redit.
    {
      id: 'exonerations-non-retenues', label: MESSAGE_DES_EXONERATIONS_NON_RETENUES, action: 'Voir ces sorties',
      // Aucun exercice : l'année de chaque sortie est dans le détail.
      nb: exonerationsARevoir?.length ?? 0, cible: 'immobilisations', severite: 'attention', detail: detailDesSortiesAReprendre(exonerationsARevoir ?? []),
    },
    { id: 'sans-tva', label: 'pièce[s] validée[s] sans TVA renseignée', action: 'Compléter la TVA', nb: sansTva.length, cible: 'ecritures', severite: 'attention' },
    {
      id: 'sans-contrepartie',
      // En engagement, une facture sans règlement est une dette ou une créance qui court encore : le
      // point dit ce qui manque — un paiement rapproché —, pas une écriture incomplète.
      label: modele.mode === 'engagement' ? 'facture[s] sans règlement rapproché' : 'écriture[s] en attente de rapprochement bancaire',
      action: 'Voir les écritures à rapprocher', nb: nbSansContrepartie, cible: 'banque', severite: 'attention',
    },
    {
      id: 'pieces-en-attente-de-paiement',
      label: 'pièce[s] validée[s] qu’aucun paiement ne règle — rien ne s’écrit pour [elle|elles] avant [son|leur] paiement',
      action: 'Rapprocher [son|leur] paiement', nb: enAttenteDePaiement.length, cible: 'banque', severite: 'attention',
      detail: detailPiecesSansDate(enAttenteDePaiement), exercice: datesDesPieces(enAttenteDePaiement),
    },
    { id: 'lignes-non-rapprochees', label: 'ligne[s] bancaire[s] non rapprochée[s]', action: 'Voir les opérations à rapprocher', nb: lignesNonRapprochees.length, cible: 'banque', severite: 'attention', exercice: datesDesMouvements(lignesNonRapprochees) },
    // En trésorerie, la note de frais de l'exploitant rapprochée de son remboursement (conception 58, § 2.1 ;
    // lib/noteDeFraisEnTresorerie.ts) : sa charge tombe à la date du virement. Dit, à reclasser, jamais réécrit seul.
    {
      id: 'notes-de-frais-rapprochees', label: LIBELLE_NOTES_RAPPROCHEES, action: 'Voir ces mouvements',
      nb: notesRapprochees.length, cible: 'banque', severite: 'attention',
      detail: notesRapprochees.length > 0
        ? `${detailDesNotesRapprochees(notesRapprochees)} ${filtreDesMouvements(mouvementsQuiPaient(notesRapprochees.map((n) => n.piece.id)))}.`
        : undefined,
      exercice: datesDesIdsDeMouvements(mouvementsQuiPaient(notesRapprochees.map((n) => n.piece.id))),
    },
    // Le justificatif d'une note de frais approuvée ou remboursée rangé sous un autre type (L3-Q3 (A)) : à reprendre dans la
    // fiche de la pièce, jamais changé d'ici.
    {
      id: 'justificatifs-de-notes-a-ranger', label: LIBELLE_JUSTIFICATIFS_A_RANGER, action: 'Voir les justificatifs',
      nb: justificatifsDeNotesARanger.length, cible: 'pieces', severite: 'attention',
      detail: detailDesJustificatifsARanger(justificatifsDeNotesARanger),
    },
    // La facture dite déjà payée à son émission sans son paiement au registre (MANQ2Q1-Q5 (A)) : elle reste « À encaisser »,
    // relançable, sans le statut « Encaissée ». Dite, jamais refusée : le paiement s'enregistre dans l'onglet Factures.
    {
      id: 'factures-deja-payees-sans-encaissement', label: LIBELLE_DEJA_PAYEES_SANS_ENCAISSEMENT, action: 'Voir les factures',
      nb: dejaPayeesARegistrer.length, cible: 'factures', severite: 'attention',
      detail: detailDesDejaPayeesSansEncaissement(dejaPayeesARegistrer),
    },
    // LES VENTES FACTURÉES D'UN DOSSIER QUI A BASCULÉ (ligne 28.65, étape VF5f ; lib/ventesDeLaChecklist.ts). « Attention »
    // jusqu'à VF7, qui les rendra préalables à la validation (conception d'EC-Q3, § 11) ; prealablesValidation.test.ts les
    // tient pour écartés d'ici là. Un mouvement réservé se voit dans Banque, sous sa pastille, et sa fiche le classe.
    {
      id: 'mouvements-reserves', label: 'mouvement[s] réservé[s] à des encaissements de factures, à classer',
      action: 'Classer ces mouvements', nb: mouvementsReserves.length, cible: 'banque', severite: 'attention',
      exercice: datesDesIdsDeMouvements(mouvementsReserves.map((m) => m.id)),
      detail: 'Dans Banque, filtre « Non rapprochés » : ils portent la pastille « Réservé à l’encaissement de la facture … ». Leur fiche les classe par leurs encaissements.',
    },
    // L'onglet Banque ne LISTE pas un encaissement sans mouvement — il ne le propose que dans la fiche d'un crédit libre —,
    // la vue « Règlements » de l'onglet Factures, si : une ligne par encaissement, et sa colonne « Mouvement ». Le point y
    // mène, et son détail les nomme (un point qui compte doit pouvoir montrer ce qu'il compte). Un chèque remis le 31
    // décembre et crédité en janvier est un en-cours légitime : d'où l'« attention », que VF7 ne durcira que pour un
    // virement ou un prélèvement.
    {
      id: 'encaissements-sans-mouvement', label: 'encaissement[s] de factures par virement, prélèvement, chèque, carte ou effet sans mouvement du relevé',
      action: 'Voir ces règlements', nb: encaissementsSansMouvement.length, cible: 'factures', severite: 'attention',
      detail: ventes.etat === 'lue' && encaissementsSansMouvement.length > 0 ? detailDesEncaissementsSansMouvement(ventes) : undefined,
    },
    // LE VERSEMENT D'ESPÈCES RANGÉ EN RECETTE (étape C3b ; conception, § 4 a). « Attention » : un libellé est un symptôme,
    // jamais une preuve — mais un vrai versement rangé en recette compte deux fois des espèces que la caisse compte déjà. Le
    // point mène à Banque, où le mouvement se voit sous « Rapprochés », et son détail les nomme ; sa fiche le remet à traiter,
    // puis le classe sur la caisse. Il ne paraît que sur une caisse lue.
    ...(caisseLue === null ? [] : [
      {
        id: 'versements-especes-en-recette', label: 'crédit[s] du relevé dont le libellé dit un versement d’espèces, rangé[s] en recette — des espèces que la caisse compte peut-être déjà',
        action: 'Voir ces mouvements', nb: versementsEnRecette.length, cible: 'banque' as const, severite: 'attention' as const,
        exercice: datesDesMouvements(versementsEnRecette),
        detail: versementsEnRecette.length > 0
          ? `Dans Banque, filtre « Rapprochés » : ${detailDesVersementsEnRecette(versementsEnRecette)} Un versement se remet à traiter, puis se classe sur la caisse.`
          : undefined,
      },
      // LA PIÈCE À VALIDER QU'UN PAIEMENT PAR LA CAISSE CITE (conception reprise, § 8 ; le défaut 1 de la relecture du
      // 01/11/2026). « Attention » : une pièce à valider est un travail en cours, pas une anomalie — mais sa sortie d'espèces
      // n'est nulle part au brouillon tant qu'elle ne l'est pas, et la validation de l'exercice du paiement l'attend
      // (`pieces-a-valider`, qui la compte quelle que soit sa date). Avec la migration seulement.
      ...(!PAIEMENT_PAR_LA_CAISSE_EXPORTE ? [] : [{
        id: 'pieces-a-valider-payees-par-la-caisse',
        label: 'pièce[s] à valider payée[s] par la caisse — [sa|leur] sortie d’espèces ne s’écrit qu’une fois la pièce validée et ses écritures générées',
        action: 'Valider ces pièces', nb: new Set(piecesAValiderPayees.map((x) => x.piece.id)).size, cible: 'pieces' as const,
        severite: 'attention' as const, exercice: datesDesPieces(piecesAValiderPayees.map((x) => x.piece)),
        detail: piecesAValiderPayees.length > 0 ? detailDesPaiementsDePiecesAValider(piecesAValiderPayees) : undefined,
      }]),
    ]),
    // « Attention » et non « erreur » : ignorer est le bon geste pour un doublon, et rien ne les distingue d'ici d'un
    // mouvement réel oublié. Le point les montre avec ce qu'ils emportent, le cabinet tranche.
    {
      id: 'mouvements-ignores', label: 'mouvement[s] ignoré[s], absent[s] du FEC — un doublon, ou un mouvement à classer ?',
      action: 'Voir les mouvements ignorés', nb: ignoresHorsFec.length, cible: 'banque', severite: 'attention',
      exercice: datesDesMouvements(ignoresHorsFec),
      detail: `Dans Banque, filtre « Ignorés »${montantsIgnores ? ` : ${montantsIgnores}` : ''}. Un doublon reste ignoré ; un mouvement réel se remet à traiter et se classe.`,
    },
    // « Attention » : un lettrage qui ne tient plus n'est pas porté au FEC, donc rien de faux n'en sort — la facture
    // qu'il soldait reparaît simplement ouverte. La liste qui dit pourquoi, et d'où le défaire, est sous les comptes de
    // tiers de la Balance des comptes.
    {
      id: 'lettrages-qui-ne-tiennent-plus', label: 'lettrage[s] fait[s] à la main qui ne se [solde|soldent] plus',
      action: 'Voir les comptes de tiers', nb: lettragesQuiNeTiennentPlus.length, cible: 'statistiques', severite: 'attention',
      detail: 'Ils ne sont pas portés au FEC : la liste « Lettrages faits à la main », sous les comptes de tiers, dit pourquoi et les défait.',
    },
    // « Attention » : une CA3 en retard, ou déposée sans être enregistrée ici. Sa TVA reste aux comptes 4457 et 4456,
    // que rien ne solde, et son prélèvement ne trouve aucune déclaration à laquelle se rapprocher. Un dossier au régime
    // simplifié dépose jusqu'aux exercices de 2026 une CA12 que l'application ne prépare pas : le détail le dit.
    {
      id: 'periodes-tva-non-declarees', label: 'période[s] de TVA dont la déclaration n’est pas enregistrée — [sa|leur] TVA reste aux comptes 4457 et 4456',
      action: 'Préparer ces déclarations', nb: periodesTvaEnRetard.length, cible: 'tva', severite: 'attention',
      detail: `${libellesEnRetard}. Une CA3 déposée ailleurs s’enregistre dans l’onglet TVA ; jusqu’aux exercices de 2026, un dossier au régime simplifié dépose une CA12, que l’application ne prépare pas.`,
    },
    // « Attention » et non « erreur » : c'est un travail en retard — le prélèvement est dans le relevé, à
    // traiter —, pas une donnée démontrée fausse. Mais il dit ce que le retard coûte.
    { id: 'echeances-emprunt-non-rapprochees', label: 'échéance[s] d’emprunt couverte[s] par le relevé sans mouvement rapproché — intérêts non comptés', action: 'Rapprocher ces prélèvements', nb: echeancesManquantes.length, cible: 'banque', severite: 'attention' },
    {
      id: 'previsionnelles-sans-paiement', label: 'échéance[s] prévisionnelle[s] de cotisation qu’aucun prélèvement ne paie alors que le relevé couvre [sa|leur] date — l’appel définitif l’a peut-être remplacée',
      action: 'Retirer ou rapprocher ces échéances', nb: previsionnellesImpayees.length, cible: 'cotisations', severite: 'attention',
      detail: 'Comptées à leur échéance, elles s’ajoutent dans la 2035 à l’appel qui les a remplacées. Dans Cotisations, elles portent le badge « Prévisionnel ».',
    },
    // IMMO-Q1 (04/11/2026, sur la recommandation) : « attention » et non « erreur » — l'écart vient souvent d'un autre calcul
    // (jours réels, arrondis) que le cabinet peut accepter ; mais une valeur, une mise en service ou une durée qui ne sont pas
    // celles de l'ancien tableau faussent la case CH, chaque année. Le détail nomme chaque compte, ses deux cumuls, l'écart.
    {
      id: 'amortissements-repris-en-ecart', label: 'compte[s] d’amortissement dont la balance reprise ne porte pas le cumul que le registre calcule à l’ouverture',
      action: 'Vérifier ces biens', nb: repriseDesBiens?.ecarts.length ?? 0, cible: 'immobilisations', severite: 'attention',
      detail: repriseDesBiens !== null && repriseDesBiens.ecarts.length > 0 ? detailDesEcartsDeLaReprise(repriseDesBiens, CUMUL_REPRIS_PREVU) : undefined,
    },
    // À part, et sans être pris pour un écart : un compte 28 de la reprise sous un autre numéro que celui que l'application écrit
    // (un 28183 pour le 281830) — le comparer au registre n'aurait pas de sens, et le compte repris ne se soldera jamais.
    // LES PAIEMENTS DE L'ASSURANCE MALADIE (NOE6) : des attentions — un crédit sans paiement importé, un paiement sans crédit,
    // une association qui ne se tient plus, un exercice dont les totaux se séparent. Aucun n'est un préalable de la validation.
    {
      id: 'assurance-maladie-credits-sans-paiement', label: LIBELLE_CREDITS_SANS_PAIEMENT, action: 'Voir ces crédits',
      nb: nombresAssuranceMaladie.creditsSansPaiement, cible: 'banque', severite: 'attention',
      detail: controlesAM ? detailDesCreditsSansPaiement(controlesAM, modele.mode) : undefined,
    },
    {
      id: 'assurance-maladie-credits-hors-des-imports', label: LIBELLE_CREDITS_HORS_DES_IMPORTS, action: 'Importer ces paiements',
      nb: nombresAssuranceMaladie.creditsHorsDesImports, cible: 'banque', severite: 'attention',
      detail: controlesAM ? detailDesCreditsHorsDesImports(controlesAM, modele.mode) : undefined,
    },
    {
      id: 'assurance-maladie-paiements-sans-credit', label: LIBELLE_PAIEMENTS_SANS_CREDIT, action: 'Voir le relevé',
      nb: nombresAssuranceMaladie.paiementsSansCredit, cible: 'banque', severite: 'attention',
      detail: controlesAM ? detailDesPaiementsSansCredit(controlesAM) : undefined,
    },
    {
      id: 'assurance-maladie-associations-a-revoir', label: LIBELLE_ASSOCIATIONS_A_REVOIR, action: 'Revoir ces associations',
      nb: nombresAssuranceMaladie.associationsARevoir, cible: 'banque', severite: 'attention',
      detail: controlesAM ? detailDesAssociationsARevoir(controlesAM) : undefined,
    },
    {
      id: 'assurance-maladie-exercices-en-ecart', label: LIBELLE_EXERCICES_EN_ECART, action: 'Voir ces crédits',
      nb: nombresAssuranceMaladie.exercicesEnEcart, cible: 'banque', severite: 'attention',
      detail: controlesAM ? detailDesExercicesEnEcart(controlesAM) : undefined,
    },
    // LES BORDEREAUX DE TÉLÉTRANSMISSION DÉJÀ DÉPOSÉS (BOR6T-Q2 (A)) : une attention, jamais un préalable de la validation, hors du
    // module de l'assurance maladie (lib/bordereauxDeposes.ts dit pourquoi). Zéro tant que la recherche n'est pas faite.
    {
      id: 'bordereaux-deposes', label: LIBELLE_BORDEREAUX_DEPOSES, action: 'Voir les pièces',
      nb: nombreDeBordereauxDeposes(d.bordereauxDeposes), cible: cibleDesBordereaux(d.bordereauxDeposes), severite: 'attention',
      detail: DETAIL_DES_BORDEREAUX_DEPOSES,
    },
    // LES NUMÉROS DE SÉCURITÉ SOCIALE DÉJÀ DÉPOSÉS (PATIENT-DOC-Q1 (A)) : une attention, jamais un préalable, sur le modèle des
    // bordereaux ; le drapeau baissé, le point n'entre pas dans la liste (rien ne change à l'octet).
    ...(REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE ? [{
      id: 'numeros-de-securite-sociale-deposes', label: LIBELLE_NUMEROS_DE_SECURITE_SOCIALE_DEPOSES, action: 'Voir les pièces',
      nb: nombreDeNumerosDeSecuriteSocialeDeposes(d.numerosDeSecuriteSociale), cible: cibleDesNumerosDeSecuriteSociale(d.numerosDeSecuriteSociale), severite: 'attention',
      detail: DETAIL_DES_NUMEROS_DE_SECURITE_SOCIALE_DEPOSES,
    } as const] : []),
    // FE-007 : une attention, jamais un préalable — la taille du fournisseur n'est pas connue, et une PME envoie encore
    // légitimement un PDF jusqu'au 01/09/2027. Zéro tant que la recherche n'est pas faite ou qu'elle n'a pas tout lu.
    {
      id: 'achats-recus-hors-de-la-plateforme', label: LIBELLE_FACTURES_HORS_PLATEFORME, action: 'Voir ces pièces',
      nb: nombreDeFacturesHorsPlateforme(d.facturesHorsPlateforme), cible: 'pieces', severite: 'attention',
      detail: DETAIL_DES_FACTURES_HORS_PLATEFORME, exercice: exerciceDesDates(datesDesFacturesHorsPlateforme(d.facturesHorsPlateforme)),
    },
    {
      id: 'amortissements-repris-sous-un-autre-numero', label: 'compte[s] d’amortissement de la balance reprise sous un autre numéro que celui de l’application — non confronté[s] au registre',
      action: 'Voir le registre', nb: repriseDesBiens?.sousUnAutreNumero.length ?? 0, cible: 'immobilisations', severite: 'attention',
      detail: repriseDesBiens !== null && repriseDesBiens.sousUnAutreNumero.length > 0 ? detailDesAmortissementsSousUnAutreNumero(repriseDesBiens) : undefined,
    },
    // BIENREPRIS4-Q1 (A) : « attention », jamais un préalable — le tableau fait foi, l'écart se dit ; aucun chiffre ne change.
    {
      id: 'cumuls-apres-la-validation-en-ecart', label: LIBELLE_DES_CUMULS_APRES_LA_VALIDATION,
      action: 'Voir le registre', nb: cumulsApresLaValidation?.ecarts.length ?? 0, cible: 'immobilisations', severite: 'attention',
      detail: cumulsApresLaValidation !== null && cumulsApresLaValidation.ecarts.length > 0 ? detailDesCumulsApresLaValidation(cumulsApresLaValidation) : undefined,
    },
    // LE DÉPASSEMENT DES SEUILS DE LA FRANCHISE EN BASE (TVA-179 à TVA-182 ; lib/seuilsDeLaFranchise.ts) : une attention, jamais un
    // préalable — le statut de TVA se change dans l'onglet TVA, par le cabinet. Muette hors de la franchise, sur une lecture
    // partielle, et pour une année validée ; elle ne dit jamais « sous les seuils ».
    // Lue par nature de recette (le drapeau levé) : le jugement de lib/franchiseParNature.ts, au drapeau passé ici ; ses natures
    // absentes ou le drapeau baissé, il rend celui d'hier à l'octet. Lue comme hier : le jugement d'hier, inchangé.
    ...(() => {
      if (d.franchise !== null && d.franchise.etat === 'par_nature') {
        const parNature = jugerLaFranchiseParNatureSelon({
          statut: statutTva, mode: modele.mode, aujourdHui, anneesValidees, recettes: d.franchise.recettes, natures: d.franchise.natures,
        }, NATURES_ET_SEUILS_PROPRES_PREVUS)
        return [{
          id: 'franchise-en-base-depassee', label: LIBELLE_DE_LA_FRANCHISE_DEPASSEE, action: 'Revoir le statut de TVA',
          nb: nombreDeConstatsParNature(parNature), cible: 'tva' as const, severite: 'attention' as const,
          detail: detailParNature(parNature),
        }]
      }
      const franchise = jugerLaFranchise({ statut: statutTva, mode: modele.mode, aujourdHui, anneesValidees, sources: d.franchise })
      return [{
        id: 'franchise-en-base-depassee', label: LIBELLE_DE_LA_FRANCHISE_DEPASSEE, action: 'Revoir le statut de TVA',
        nb: nombreDeConstats(franchise), cible: 'tva' as const, severite: 'attention' as const,
        detail: detailDeLaFranchise(franchise),
      }]
    })(),
    // LES RECETTES TAXABLES D'UN DOSSIER EXONÉRÉ (TVACMP-Q1 (A) ; lib/franchiseDesRecettesTaxables.ts) : les catégories dites
    // « taxable » confrontées aux seuils de la franchise en base, une attention, jamais un préalable. Sous le drapeau de la migration
    // préparée 43 : baissé, aucun point — la liste d'hier à l'octet (son empreinte compte aussi les points à zéro). Muette hors d'un
    // dossier exonéré, sans catégorie « taxable », sur une lecture partielle, et pour une année validée ; jamais « sous les seuils ».
    ...(NATURE_TAXABLE_PREVUE ? (() => {
      const parNature = d.franchise !== null && d.franchise.etat === 'par_nature' ? d.franchise : null
      const taxables = jugerLesRecettesTaxablesSelon({
        statut: statutTva, mode: modele.mode, aujourdHui, anneesValidees,
        recettes: parNature?.recettes ?? null, natures: parNature?.natures ?? NATURES_ABSENTES,
      }, NATURE_TAXABLE_PREVUE)
      return [{
        id: 'franchise-des-recettes-taxables-depassee', label: LIBELLE_DES_RECETTES_TAXABLES, action: 'Voir le statut de TVA',
        nb: nombreDeConstatsTaxables(taxables), cible: 'tva' as const, severite: 'attention' as const,
        detail: detailDesRecettesTaxables(taxables),
      }]
    })() : []),
    // ── LA DAS2 DE L'AN DERNIER (lib/etatDas2.ts) : une attention, la plus basse, tant que la date limite retenue n'est pas
    // passée et que les versements de l'année précédente portent un bénéficiaire au-delà du seuil. Muette sur des pièces, des
    // paiements, une caisse, des ventilations, des écritures libres ou des CATÉGORIES lus en partie : elle n'affirme rien qu'elle
    // n'a pas lu. Ce que la 2035 compte sans pièce (das2#1), son détail le rappelle. Bloc isolé, en fin de liste.
    ...(() => {
      const etatDas2 = calculerEtatDas2({
        annee: anneeCourante - 1, pieces: piecesValidees, categories, paiements,
        partsDuReleve: partsDuReleve(lignes, categories, ventilations, assujettiTva), ecrituresLibres: d.ecrituresLibres,
        motifDeLecture: d.entreesDeLaDas2Incompletes
          ?? (jumellesPartielles || paiementsPartiels || paiementsDeLaCaisseInconnus || ventilationsPartielles ? 'lecture partielle' : null),
      })
      return [{
        id: 'das2-a-deposer', label: LIBELLE_DU_POINT_DAS2, action: 'Voir l’état préparatoire',
        nb: beneficiairesADeclarerAvantLaDateLimite(etatDas2, aujourdHui), cible: 'cloture' as const, severite: 'attention' as const,
        detail: detailDuPointDas2(etatDas2),
      }]
    })(),
    // ── LES CHÈQUES DU PASSAGE D'ANNÉE (BNC-027, BNC-136 ; lib/chequesDuPassageDAnnee.ts) : les chèques du relevé passés entre
    // le 1er et le 15 janvier, qui comptent dans l'exercice précédent s'ils datent de décembre. Une attention, jamais un
    // préalable : le relevé ne dit pas la date de remise. Rien en engagement, rien sous un exercice précédent validé, ni sous
    // celui du mouvement (figé, plus aucun geste ne l'éteindrait).
    ...(() => {
      const cheques = chequesDuPassageDAnnee({
        lignes, mode: modele.mode, anneesValidees, citesParLeRegistre: mouvementsCitesParLeRegistre(ventesFacturees),
      })
      return [{
        id: 'cheques-du-passage-d-annee', label: LIBELLE_CHEQUES_DU_PASSAGE, action: 'Voir ces mouvements',
        nb: cheques.length, cible: 'banque' as const, severite: 'attention' as const,
        detail: cheques.length > 0 ? `${detailDesChequesDuPassage(cheques)} ${filtreDesMouvements(cheques.map((c) => c.id))}.` : undefined,
        exercice: exerciceDesDates(cheques.map((c) => c.date)),
      }]
    })(),
    // ── LE MONTANT INHABITUEL D'UN MOUVEMENT DU RELEVÉ (OEC9-Q2 (B), OEC9Q2-Q1 (A) ; lib/montantsInhabituels.ts) : au-delà de dix
    // fois la médiane des mouvements du même sens de son exercice, dès trente mouvements de ce sens. Une attention, jamais un
    // préalable, aucun soupçon énoncé ; rien dans un exercice validé ; muette sur le relevé ou ses contrôles lus en partie
    // (`controlesReleves` nul, le signal des ruptures du relevé).
    ...(() => {
      const inhabituels = montantsInhabituels({ lignes, releveComplet: controlesReleves !== null, anneesValidees })
      return [{
        id: 'montants-inhabituels', label: LIBELLE_MONTANTS_INHABITUELS, action: 'Voir ces mouvements',
        nb: inhabituels.length, cible: 'banque' as const, severite: 'attention' as const,
        detail: inhabituels.length > 0 ? `${detailDesMontantsInhabituels(inhabituels)} ${filtreDesMouvements(inhabituels.map((m) => m.id))}.` : undefined,
        exercice: exerciceDesDates(inhabituels.map((m) => m.date)),
      }]
    })(),
    // ── LES AMENDES CLASSÉES EN CHARGE (BNC-048 ; lib/amendesEnCharge.ts) : un mouvement ou une pièce qui porte la marque d'un avis
    // de contravention, sous une catégorie de charge, que la 2035 déduirait. Une attention, jamais un préalable : un mot ne prouve
    // rien. Rien en engagement ni dans un exercice validé ; tu sur des ventilations lues en partie (une part non lue en cacherait une).
    ...(() => {
      const amendes = ventilationsPartielles ? [] : amendesEnCharge({
        mode: modele.mode, lignes, ventilations, categories, assujettiTva, frontiere,
        pieces: validesQuiComptent.filter((p) => !pieceIdsImmobilisees.has(p.id)),
      })
      return [{
        id: 'amendes-en-charge', label: LIBELLE_AMENDES_EN_CHARGE, action: 'Voir ces amendes',
        nb: amendes.length, cible: cibleDesAmendes(amendes), severite: 'attention' as const,
        detail: detailDesAmendesEnCharge(amendes), exercice: exerciceDesDates(amendes.map((a) => a.date)),
      }]
    })(),
    // ── LES ASSURANCES-VIE CLASSÉES EN CHARGE (BNC-066, FRA-048 ; lib/assurancesVieEnCharge.ts) : un mouvement ou une pièce qui
    // porte la marque d'un versement à une assurance-vie, sous une catégorie de charge, que la 2035 déduirait (BOI-BNC-BASE-40-60-30,
    // § 340). Une attention, jamais un préalable, par la règle des amendes : rien en engagement ni dans un exercice validé ; tu sur des
    // ventilations lues en partie.
    ...(() => {
      const versements = ventilationsPartielles ? [] : assurancesVieEnCharge({
        mode: modele.mode, lignes, ventilations, categories, assujettiTva, frontiere,
        pieces: validesQuiComptent.filter((p) => !pieceIdsImmobilisees.has(p.id)),
      })
      return [{
        id: 'assurances-vie-en-charge', label: LIBELLE_ASSURANCES_VIE_EN_CHARGE, action: 'Voir ces versements',
        nb: versements.length, cible: cibleDesAssurancesVie(versements), severite: 'attention' as const,
        detail: detailDesAssurancesVieEnCharge(versements), exercice: exerciceDesDates(versements.map((v) => v.date)),
      }]
    })(),
    // ── ASSVIE-Q1 (B) : l'assurance-vie adossée à une prévoyance, une retraite ou un emprunt, dite à part, « à confirmer » : la
    // prime peut se déduire. Même règle et mêmes entrées que le point précédent ; les deux ne nomment jamais le même versement.
    ...(() => {
      const versements = ventilationsPartielles ? [] : assurancesVieAConfirmer({
        mode: modele.mode, lignes, ventilations, categories, assujettiTva, frontiere,
        pieces: validesQuiComptent.filter((p) => !pieceIdsImmobilisees.has(p.id)),
      })
      return [{
        id: 'assurances-vie-a-confirmer', label: LIBELLE_ASSURANCES_VIE_A_CONFIRMER, action: 'Voir ces versements',
        nb: versements.length, cible: cibleDesAssurancesVie(versements), severite: 'attention' as const,
        detail: detailDesAssurancesVieAConfirmer(versements), exercice: exerciceDesDates(versements.map((v) => v.date)),
      }]
    })(),
    // ── UN ACHAT RANGÉ EN PETIT OUTILLAGE AU-DELÀ DE 500 € HT (BNC-064 ; lib/petitOutillageAuDelaDuSeuil.ts) : la ligne 19 de la
    // 2035-A ne porte que ce qui reste sous le seuil, au-delà le bien s'immobilise (BOI-BNC-BASE-40-60-30, § 150). Une attention,
    // jamais un préalable : une pièce peut réunir plusieurs articles sous le seuil. Rien d'un exercice validé, rien des biens au
    // registre ; lue en partie, la Vue d'ensemble le dit (`lectureIncomplete`), comme pour les amendes.
    ...(() => {
      const achats = petitOutillageAuDelaDuSeuil({
        pieces: validesQuiComptent.filter((p) => !pieceIdsImmobilisees.has(p.id)), categories, frontiere,
      })
      return [{
        id: 'petit-outillage-au-dela-du-seuil', label: LIBELLE_PETIT_OUTILLAGE_AU_DELA_DU_SEUIL, action: 'Voir les candidates à l’immobilisation',
        nb: achats.length, cible: 'immobilisations' as const, severite: 'attention' as const,
        detail: detailDuPetitOutillageAuDelaDuSeuil(achats),
      }]
    })(),
    // ── LES PIÈCES DE LOYER D'UN VÉHICULE LOUÉ AUX FRAIS RÉELS (VEHLOC-Q1 (B), 07/12/2026 ; lib/loyersDesVehiculesLoues.ts) : une
    // pièce rangée en location qui porte une part personnelle, dans une année qui tient un véhicule loué au réel — la part des loyers
    // se tire de la ligne du véhicule, la pièce la retirerait une seconde fois. Une attention, jamais un préalable ; muette tant que
    // les véhicules ne sont pas lus (le drapeau baissé ; illisibles, `vehicules-au-reel-a-reprendre` le dit).
    ...(() => {
      const loyers = loyersAvecUnePart({
        pieces: validesQuiComptent, categories, frontiere,
        vehicules: d.vehiculesAuReel.etat === 'lus' ? d.vehiculesAuReel.vehicules : [],
        // L'année où la 2035 compte la pièce : celle de ses paiements en trésorerie, lus en entier (nl-13#1).
        paiements: modele.mode === 'tresorerie' && !paiementsPartiels && !reglementsPartiels && !paiementsDeLaCaisseInconnus ? paiements : null,
      })
      return [{
        id: 'loyers-de-vehicules-avec-une-part', label: LIBELLE_LOYERS_DE_VEHICULES_AVEC_UNE_PART, action: 'Voir ces pièces',
        nb: loyers.length, cible: 'pieces' as const, severite: 'attention' as const, detail: detailDesLoyersAvecUnePart(loyers),
      }]
    })(),
    // ── LA CONTRIBUTION À LA FORMATION PROFESSIONNELLE RESTÉE EN BK (comparaison n° 6, SOC-043, PAMC-023 ;
    // lib/formationProfessionnelleNonSaisie.ts) : l'échéance de novembre de l'Urssaf est là et aucune échéance de l'exercice ne
    // porte la part « autres impôts ». Une attention, jamais un préalable : la CFP a pu être payée à part. Rien en engagement ni
    // dans un exercice validé ; tu sur un relevé lu en partie, comme les prévisionnelles. Il mène à Cotisations : pas d'`exercice`.
    ...(() => {
      const exercicesSansCfp = paiementsPartiels ? [] : exercicesSansFormationProfessionnelle({
        cotisations, lignes, mode: modele.mode, frontiere, autresImpotsPrevus: AUTRES_IMPOTS_DES_COTISATIONS_PREVUS,
      })
      return [{
        id: 'formation-professionnelle-non-saisie', label: LIBELLE_FORMATION_PROFESSIONNELLE_NON_SAISIE,
        action: 'Saisir la part dans Cotisations', nb: exercicesSansCfp.length, cible: 'cotisations' as const, severite: 'attention' as const,
        detail: detailDeLaFormationProfessionnelleNonSaisie(exercicesSansCfp),
      }]
    })(),
    // ── LA TAXE SUR LES SALAIRES À EXAMINER (TS-001 à TS-003 ; lib/taxeSurLesSalaires.ts) : un dossier exonéré de TVA dont l'année
    // de la prochaine 2502-SD porte des salaires (BB) ou des charges sociales sur salaires (BC), lus comme la 2035. Une attention,
    // jamais un préalable : le statut ne prouve pas la taxe due (la dispense du § 180, la franchise de 1 200 €), et rien ne la
    // calcule. Sans exercice : elle mène à l'onglet TVA, que l'exercice ne filtre pas. Muette sur une lecture partielle.
    ...(() => {
      const taxe = taxeSurLesSalaires({
        statut: statutTva, mode: modele.mode, annee: anneeDesSalairesAExaminer(aujourdHui), lignes, ventilations, categories,
        pieces: validesQuiComptent, paiements,
        motifDeLecture: d.entreesDeLaDas2Incompletes
          ?? (ventilationsPartielles || jumellesPartielles || paiementsPartiels || paiementsDeLaCaisseInconnus ? 'lecture partielle' : null),
      })
      return [{
        id: 'taxe-sur-les-salaires-a-examiner', label: LIBELLE_TAXE_SUR_LES_SALAIRES, action: 'Voir le statut de TVA',
        nb: nombreDeTaxeSurLesSalaires(taxe), cible: 'tva' as const, severite: 'attention' as const,
        detail: detailDeLaTaxeSurLesSalaires(taxe), sansNombre: true,
      }]
    })(),
    // ── LE DÉLAI DE CLÔTURE (comparaison n° 7, PCG-104 ; lib/delaiDeCloture.ts) : un exercice écrit et non validé, dont la clôture
    // doit se faire au plus tard avant la fin de l'exercice suivant (PCG, art. 1031-4 ; BOI-BIC-DECLA-30-10-20-40, § 130), dit dès
    // le 1er octobre de l'exercice suivant ou le délai passé. Une attention, jamais un préalable. Muette sur un brouillon ou un
    // relevé lus en partie. Il mène à Clôture, que l'exercice de l'en-tête ne filtre pas ici : pas d'`exercice`.
    ...(() => {
      const aClore = exercicesAClore({
        ecritures, lignes, anneesValidees, premiereAnneeTenue: c.premiereAnneeTenue, aujourdHui,
        motifDeLecture: entreesDeLOuvertureIncompletes ?? (paiementsPartiels ? 'le relevé lu en partie' : null),
      })
      return [{
        id: 'exercices-a-clore', label: LIBELLE_EXERCICES_A_CLORE, action: 'Valider dans Clôture',
        nb: aClore.length, cible: 'cloture' as const, severite: 'attention' as const,
        detail: detailDesExercicesAClore(aClore),
      }]
    })(),
    // ── LE REGISTRE DES BIENS RELU (comparaison n° 4, 04/12/2026, sans migration) : deux attentions, jamais des préalables, vers
    // l'onglet Immobilisations, que l'exercice de l'en-tête ne filtre pas (pas d'`exercice`) ; muettes quand le registre ou ses
    // natures ne sont pas lus en entier (`entreesDeLaRepriseDesBiensIncompletes`), et la seconde aussi sur une ouverture lue en partie.
    // Rien d'un bien acquis dans un exercice validé.
    // Un bien mis en service avant son acquisition (lib/miseEnServiceAvantLAcquisition.ts ; BOI-BIC-AMT-20-10, § 120 et § 140).
    ...(() => {
      const biens = entreesDeLaRepriseDesBiensIncompletes !== null ? []
        : miseEnServiceAvantLAcquisition({ biens: immobilisations, frontiere })
      return [{
        id: 'mise-en-service-avant-l-acquisition', label: LIBELLE_MISE_EN_SERVICE_AVANT_L_ACQUISITION, action: 'Corriger la date dans le registre',
        nb: biens.length, cible: 'immobilisations' as const, severite: 'attention' as const,
        detail: detailDeLaMiseEnServiceAvantLAcquisition(biens),
      }]
    })(),
    // Un bien inscrit au registre pour 500 € ou moins, que la tolérance couvrait (lib/bienInscritSousLeSeuil.ts ;
    // BOI-BNC-BASE-40-60-30, § 150, § 160, § 180, § 190, § 210) : un choix, dit en mots neutres. En trésorerie seule : le détail
    // cite le BOFiP des BNC (la déduction l'année du paiement), qui ne dit pas la règle d'un dossier d'engagement (relecture
    // fiscale du 06/12/2026) ; le point reste dans la liste, à zéro.
    ...(() => {
      const biens = modele.mode !== 'tresorerie' || entreesDeLaRepriseDesBiensIncompletes !== null || ouvertureIncomplete !== null ? []
        : biensInscritsSousLeSeuil({ biens: immobilisations, natures, ouverture: ouverture?.date ?? null, frontiere })
      return [{
        id: 'bien-inscrit-sous-le-seuil', label: LIBELLE_BIEN_INSCRIT_SOUS_LE_SEUIL, action: 'Voir le registre',
        nb: biens.length, cible: 'immobilisations' as const, severite: 'attention' as const,
        detail: detailDesBiensInscritsSousLeSeuil(biens),
      }]
    })(),
    // ── LA CAISSE D'UN DOSSIER REDEVABLE (comparaison n° 2, ERP-001 ; lib/caisseDUnRedevable.ts) : les jours de recettes en espèces
    // saisis dans la caisse d'un dossier redevable de la TVA, après la frontière — le logiciel de caisse certifié ou attesté dit
    // (CGI, art. 286, I, 3° bis ; BOI-TVA-DECLA-30-10-30). Une attention, jamais un préalable ; muette sur une caisse absente ou
    // lue en partie (`caisseLue` nulle), et hors du statut `redevable`. La Caisse ne suit pas l'exercice de l'en-tête : pas d'`exercice`.
    ...(() => {
      const jours = joursDeRecettesDUnRedevable({
        statutTva, operations: caisseLue === null ? [] : caisseLue.operations, frontiere,
      })
      return [{
        id: 'caisse-d-un-dossier-redevable', label: LIBELLE_CAISSE_D_UN_REDEVABLE, action: 'Voir la caisse',
        nb: jours.length, cible: 'caisse' as const, severite: 'attention' as const,
        detail: detailDeLaCaisseDUnRedevable(jours),
      }]
    })(),
    // ── L'AUTOLIQUIDATION D'UN SERVICE ACHETÉ HORS DE FRANCE (TVACMP-Q2 (B) ; lib/autoliquidationHorsDeFrance.ts) : la fiche courante
    // d'un achat de services que le dossier autoliquide, dans un dossier exonéré ou en franchise, et sa TVA au taux normal quand
    // elle se chiffre (CGI, art. 283, 2 ; BOI-TVA-DECLA-20-10-20, § 40). Une attention, jamais un préalable, sans écriture ; rien
    // d'un exercice validé. Les fiches lues en partie, le point dit qu'il ne sait pas, sans nombre.
    ...(() => {
      if (d.fichesHorsDeFrance !== null && d.fichesHorsDeFrance.etat === 'partielles'
        && (statutTva === 'exonere' || statutTva === 'franchise')) {
        return [{
          id: 'autoliquidation-hors-de-france', label: libelleDesFichesPartielles(d.fichesHorsDeFrance.motif), action: 'Voir les pièces',
          nb: 1, sansNombre: true, cible: 'pieces' as const, severite: 'attention' as const,
        }]
      }
      const achats = achatsAAutoliquider({
        statut: statutTva, fiches: d.fichesHorsDeFrance, pieces: [...validesQuiComptent, ...aValiderQuiComptent], frontiere,
      })
      return [{
        id: 'autoliquidation-hors-de-france', label: LIBELLE_AUTOLIQUIDATION_HORS_DE_FRANCE, action: 'Voir ces pièces',
        nb: achats.length, cible: 'pieces' as const, severite: 'attention' as const,
        detail: detailDesAchatsAAutoliquider(achats), exercice: exerciceDesDates(achats.map((a) => a.date)),
      }]
    })(),
    // ── LA TVA PEUT-ÊTRE EXCLUE DU DROIT À DÉDUCTION (TVACMP-Q3 (B) ; lib/tvaExclueDuDroitADeduction.ts) : une pièce d'un dossier
    // redevable qui porte une TVA et dont la catégorie, le tiers ou le nom du fichier porte un mot d'une exclusion (CGI, ann. II,
    // art. 206, IV-2 ; art. 298, 4). La CA3 n'est pas changée. Une attention, jamais un préalable ; rien d'un exercice validé ; les
    // immobilisées comprises (la TVA d'une voiture se déduirait en ligne 19). Lue en partie, la Vue d'ensemble le dit
    // (`lectureIncomplete`), comme pour les amendes.
    ...(() => {
      const pieces = piecesAExclusionProbable({ statut: statutTva, pieces: validesQuiComptent, categories, frontiere })
      return [{
        id: 'tva-exclue-du-droit-a-deduction', label: LIBELLE_TVA_EXCLUE_DU_DROIT_A_DEDUCTION, action: 'Voir ces pièces',
        nb: pieces.length, cible: 'pieces' as const, severite: 'attention' as const,
        detail: detailDesPiecesAExclusionProbable(pieces), exercice: exerciceDesDates(pieces.map((p) => p.date)),
      }]
    })(),
    // ── LES IMPÔTS PERSONNELS CLASSÉS EN CHARGE (NOT-084, comparaison n° 8 ; lib/impotsPersonnelsEnCharge.ts) : un mouvement ou une
    // pièce qui porte la marque de l'impôt sur le revenu (son prélèvement à la source compris) ou de la taxe d'habitation, sous une
    // catégorie de charge, que la 2035 déduirait (BOI-BNC-BASE-40-60-20, § 10). Une attention, jamais un préalable, par la règle des
    // amendes : rien en engagement ni dans un exercice validé ; tu sur des ventilations lues en partie.
    ...(() => {
      const impots = ventilationsPartielles ? [] : impotsPersonnelsEnCharge({
        mode: modele.mode, lignes, ventilations, categories, assujettiTva, frontiere,
        pieces: validesQuiComptent.filter((p) => !pieceIdsImmobilisees.has(p.id)),
      })
      return [{
        id: 'impots-personnels-en-charge', label: LIBELLE_IMPOTS_PERSONNELS_EN_CHARGE, action: 'Voir ces prélèvements',
        nb: impots.length, cible: cibleDesImpotsPersonnels(impots), severite: 'attention' as const,
        detail: detailDesImpotsPersonnelsEnCharge(impots), exercice: exerciceDesDates(impots.map((i) => i.date)),
      }]
    })(),
    // ── LES INDEMNITÉS JOURNALIÈRES À VÉRIFIER (NOT-075, SAN-044, comparaison n° 8 ; lib/indemnitesJournalieresDUneAld.ts) : un
    // mouvement ou une pièce que la 2035 compte au poste « Indemnités journalières » (AF), alors que celle d'une affection de longue
    // durée n'est pas imposable (CGI, art. 154 bis A). Une attention, jamais un préalable : rien ne dit l'affection, aucun chiffre ne
    // change. Rien en engagement ni dans un exercice validé ; tu sur des ventilations lues en partie.
    ...(() => {
      const indemnites = ventilationsPartielles ? [] : indemnitesJournalieresAVerifier({
        mode: modele.mode, lignes, ventilations, categories, assujettiTva, frontiere, pieces: validesQuiComptent,
      })
      return [{
        id: 'indemnites-journalieres-a-verifier', label: LIBELLE_INDEMNITES_JOURNALIERES_A_VERIFIER, action: 'Voir ces indemnités',
        nb: indemnites.length, cible: cibleDesIndemnitesJournalieres(indemnites), severite: 'attention' as const,
        detail: detailDesIndemnitesJournalieres(indemnites), exercice: exerciceDesDates(indemnites.map((i) => i.date)),
      }]
    })(),
    // ── LES INDEMNITÉS JOURNALIÈRES RANGÉES EN « GAINS DIVERS » (IJ-GAINS-Q1 (A) ; lib/indemnitesJournalieresEnGainsDivers.ts) : un
    // mouvement ou une pièce au poste « Gains divers » que la marque de la CPAM ou d'une indemnité journalière désigne ; la 2035 le
    // compte en AF, pas en DB. Une attention, jamais un préalable : un mot ne prouve rien. Rien en engagement ni dans un exercice
    // validé ; tu sur des ventilations lues en partie. Le point d'à côté lit l'autre poste : ils ne se doublent pas.
    ...(() => {
      const enGainsDivers = ventilationsPartielles ? [] : indemnitesJournalieresEnGainsDivers({
        mode: modele.mode, lignes, ventilations, categories, assujettiTva, frontiere, pieces: validesQuiComptent,
      })
      return [{
        id: 'indemnites-journalieres-en-gains-divers', label: LIBELLE_INDEMNITES_EN_GAINS_DIVERS, action: 'Voir ces recettes',
        nb: enGainsDivers.length, cible: cibleDesIndemnitesEnGainsDivers(enGainsDivers), severite: 'attention' as const,
        detail: detailDesIndemnitesEnGainsDivers(enGainsDivers), exercice: exerciceDesDates(enGainsDivers.map((i) => i.date)),
      }]
    })(),
    // ── UN TERRAIN AMORTI PAR LE REGISTRE (AMT-003, comparaison n° 4 ; lib/terrainAmorti.ts) : un bien sous une nature au 211 dont le
    // plan porte une dotation hors des exercices validés (BOI-BIC-AMT-10-20, § 230). Une attention, jamais un préalable, vers
    // Immobilisations, que l'exercice de l'en-tête ne filtre pas (pas d'`exercice`) ; muette sur un registre lu en partie.
    ...(() => {
      // Les sorties illisibles, le point se tait : un terrain sorti s'y nommerait à vie (nl-23#1).
      const terrains = entreesDeLaRepriseDesBiensIncompletes !== null || d.sorties === null ? []
        : terrainsAmortis({ biens: immobilisations, natures, frontiere, sorties: d.sorties })
      return [{
        id: 'terrains-amortis', label: LIBELLE_TERRAINS_AMORTIS, action: 'Voir le registre',
        nb: terrains.length, cible: 'immobilisations' as const, severite: 'attention' as const,
        detail: detailDesTerrainsAmortis(terrains),
      }]
    })(),
    // ── UNE DURÉE D'AMORTISSEMENT ÉCARTÉE DE SA NATURE (AMT-009, comparaison n° 4 ; IMMO5-Q1 (A) ; lib/dureeEcarteeDeSaNature.ts) :
    // un bien dont la durée s'écarte de plus de 20 % de celle de sa nature (BOI-BIC-AMT-10-40-10, § 40), la nature seule référence.
    // Une attention, jamais un préalable, vers Immobilisations, sans exercice ; muette sur un registre ou des natures lus en partie.
    ...(() => {
      const biens = entreesDeLaRepriseDesBiensIncompletes !== null ? []
        : dureesEcarteesDeLeurNature({ biens: immobilisations, natures, frontiere })
      return [{
        id: 'durees-ecartees-de-leur-nature', label: LIBELLE_DUREES_ECARTEES_DE_LEUR_NATURE, action: 'Voir le registre',
        nb: biens.length, cible: 'immobilisations' as const, severite: 'attention' as const,
        detail: detailDesDureesEcarteesDeLeurNature(biens),
      }]
    })(),
  ]
  // Chaque libellé s'accorde avec son nombre (lib/pluriel.ts) : écrit en gabarit, « pièce[s] validée[s] », il se dit
  // « 1 pièce validée » ou « 3 pièces validées », jamais « pièce(s) ». Un point sans nombre n'en porte pas. Son bouton aussi :
  // « Rapprocher son paiement » pour une pièce, « leur paiement » pour plusieurs (04/12/2026).
  const tousLesPointsATraiter = pointsEcrits.map((p) => ({ ...p, label: formeDuGroupe(p.nb, p.label), action: formeDuGroupe(p.nb, p.action) }))
  const pointsATraiter = tousLesPointsATraiter.filter((p) => p.nb > 0)
  // Trois groupes distincts (voir audit ergonomie) plutôt qu'un seul total mélangeant des natures très
  // différentes ("315 à vérifier" ne dit rien d'actionnable si 312 sont des lignes bancaires courantes
  // et 3 des vraies erreurs) : paramétrage (config à finir une fois, ne dépend pas du client), travail
  // courant du cabinet (à traiter au fil de l'eau), documents attendus (dépend du client, voir `items`
  // plus bas). Un déséquilibre ou une désynchronisation reste plus urgent qu'une case de paramétrage,
  // d'où la sévérité conservée à l'intérieur du groupe "Travail à effectuer".
  const IDS_PARAMETRAGE = new Set(['statut-tva', 'franchise-en-base-depassee', 'franchise-des-recettes-taxables-depassee', 'comptes-manquants', 'postes-manquants', 'comptes-sur-plusieurs-postes'])
  const pointsParametrage = pointsATraiter.filter((p) => IDS_PARAMETRAGE.has(p.id))
  const pointsTravail = pointsATraiter.filter((p) => !IDS_PARAMETRAGE.has(p.id))

  // UN JEU DE POINTS PAR EXERCICE RÉCLAMÉ. Au 1er janvier, l'exercice révolu reste réclamé en entier
  // tant que sa clôture n'est pas cochée — c'est le moment précis où le cabinet court après ses
  // pièces, et où cette liste repartait à zéro en annonçant qu'il ne restait rien.
  //
  // LES APPELS ET LES PIÈCES DE L'EXERCICE QUI COMMENCE NE SE RÉCLAMENT QU'APRÈS SON PREMIER MOIS (JANV-Q5) : la règle même des
  // écrans du client (JANV-Q4), par la même fonction (`piecesEtAppelsReclames`), jamais recopiée — jusqu'au 31 janvier inclus, jour
  // de Paris, ni « Appels de cotisation » ni « Factures / pièces » de l'année qui commence ; dès le 1er février comme hier.
  // La mention des pièces sans date se porte sur le dernier exercice dont les pièces se réclament (en janvier, l'exercice révolu),
  // et le garde affiché même satisfait : elle n'appartient à aucun exercice, et la taire en janvier ferait relancer le client
  // pour des documents déjà reçus.
  const exerciceDeLaMention = [...exercices].reverse().find((ex) => piecesEtAppelsReclames(ex))?.annee ?? null
  const pointsParExercice = exercices.flatMap((ex): (DocumentAttendu & { annee: number; mention?: true })[] => {
    const manquantsDuReleve = ex.annee === anneeCourante ? manquantsCourants : manquantsDe(ex)
    const manquants = manquantsDuReleve.mois
    // Dès deux comptes, chaque mois dit les comptes qui l'attendent sans mouvement (MCB4).
    const nomme = (m: number) => {
      const comptes = manquantsDuReleve.comptes.get(m) ?? []
      return comptes.length === 0 ? '' : ` (${comptes.length > 1 ? 'comptes' : 'compte'} ${comptes.map((c) => `« ${c} »`).join(', ')})`
    }
    const cotisationsEx = cotisations.filter((c) => anneeDe(c.echeance) === ex.annee)
    const piecesEx = toutesPieces.filter((p) => p.date_piece && anneeDe(p.date_piece) === ex.annee)
    const recus = ex.moisAttendus.length - manquants.length
    const releves: DocumentAttendu & { annee: number } = {
      annee: ex.annee,
      id: `banque-${ex.annee}`,
      label: `Relevés bancaires ${ex.annee}`,
      ok: manquants.length === 0,
      // Aucun mois attendu (janvier, aucun mois encore révolu) : rien à réclamer pour l'instant,
      // pas un "0/0" qui se lirait comme un compte à rebours étrange. Une tenue qui commence plus tard (CABNEUF-Q5) le dit.
      detail: ex.tenueDes !== undefined
        ? `Tenue à partir de ${ex.tenueDes} : rien à réclamer avant`
        : ex.moisAttendus.length === 0
          ? "Aucun mois encore révolu cette année"
          : manquants.length > 0
            ? `Mois manquants : ${manquants.map((m) => `${NOMS_MOIS[m - 1]}${nomme(m)}`).join(', ')}`
            : `${recus}/${ex.moisAttendus.length} mois reçus`,
      cible: 'banque',
      action: 'Importer le relevé manquant',
      // Aucun mois attendu — une tenue qui commence plus tard, ou janvier (relecture adverse du 19/12/2026) : ni « reçu » ni compté,
      // la règle de l'accueil du client (`pasEncoreAttendu`, JANV-Q6) ; sinon l'anneau disait « 1 sur 1 reçus » d'une année qui
      // n'attend encore rien.
      ...(ex.moisAttendus.length === 0 ? { rienAReclamer: true as const } : {}),
    }
    if (!piecesEtAppelsReclames(ex)) return [releves]
    const porteLaMention = ex.annee === exerciceDeLaMention && mentionSansDate !== ''
    return [
      releves,
      {
        annee: ex.annee,
        id: `cotisations-${ex.annee}`,
        label: `Appels de cotisation ${ex.annee}`,
        ok: cotisationsEx.length > 0,
        detail: cotisationsEx.length > 0 ? accorderLeGroupe(cotisationsEx.length, 'échéance[s] enregistrée[s]') : 'Aucune échéance enregistrée pour cet exercice',
        cible: 'cotisations',
        action: 'Voir les cotisations',
      },
      {
        annee: ex.annee,
        id: `factures-${ex.annee}`,
        label: `Factures / pièces ${ex.annee}`,
        ok: piecesEx.length > 0,
        // La mention des pièces sans date ne se porte qu'UNE fois, sur l'exercice en cours : elles
        // n'appartiennent à aucun exercice, et la répéter sous chacun ferait croire à un manque par
        // exercice.
        detail: (piecesEx.length > 0
          ? accorderLeGroupe(piecesEx.length, 'pièce[s] datée[s] de cet exercice')
          : 'Aucune pièce datée de cet exercice') + (porteLaMention ? mentionSansDate : ''),
        cible: 'pieces',
        action: 'Voir les pièces',
        ...(piecesEx.length === 0 && piecesPasEncoreAttendues(ex.annee, anneeCourante, moisEcoules) ? { severite: 'attention' as const } : {}),
        ...(porteLaMention ? { mention: true as const } : {}),
      },
    ]
  })
  // Un point SATISFAIT d'un exercice révolu n'apprend rien : la liste dit ce qu'il reste à envoyer,
  // pas ce qui a déjà été reçu il y a un an (voir pointsUtiles) — sauf celui qui porte la mention des pièces sans date.
  const utiles = new Set(pointsUtiles(pointsParExercice, anneeCourante))
  const items: DocumentAttendu[] = pointsParExercice
    .filter((p) => utiles.has(p) || p.mention)
    .map(({ mention: _mention, ...p }) => p)

  // `!info && !infoInconnue` : « il n'y a rien » et « on n'a pas lu » ne donnent pas le même point.
  // Le second est dit à part (voir le bandeau), parce que le contraire — réclamer des informations
  // déjà saisies — enverrait le cabinet relancer un client pour rien, sur l'écran dont c'est
  // justement le métier de dire ce qui manque.
  if (!info) {
    // Le point n'est poussé QUE si l'absence est démontrée. Une lecture refusée se dit dans le
    // bandeau, jamais ici : les deux se ressembleraient trop dans une liste de points à traiter.
    if (!infoInconnue) {
      items.push({
        id: 'informations',
        label: 'Informations complémentaires du client',
        ok: false,
        detail: 'Véhicule, tickets restaurant, chèques vacances… à renseigner une fois',
        cible: 'informations',
        action: 'Compléter les informations',
      })
    }
  } else {
    if (info.vehicule_type === 'societe') {
      const vehiculeTrouve = immobilisations.some((i) => {
        const nature = natures.find((n) => n.id === i.nature_id)
        return nature && /v[eé]hicule|voiture/i.test(nature.libelle)
      })
      items.push({
        id: 'vehicule',
        label: "Facture d'achat du véhicule de société",
        ok: vehiculeTrouve,
        detail: vehiculeTrouve ? undefined : 'Aucune immobilisation de type véhicule enregistrée',
        cible: 'immobilisations',
        action: 'Enregistrer le véhicule',
      })
    }
    if (info.tickets_restaurant) {
      items.push({
        id: 'tickets',
        label: 'Justificatif titres-restaurant reçu',
        ok: info.justificatif_tickets_restaurant_recu,
        detail: 'À cocher une fois le justificatif obtenu du client',
        coche: 'justificatif_tickets_restaurant_recu',
      })
    }
    if (info.cheques_vacances) {
      items.push({
        id: 'vacances',
        label: 'Justificatif chèques-vacances reçu',
        ok: info.justificatif_cheques_vacances_recu,
        detail: 'À cocher une fois le justificatif obtenu du client',
        coche: 'justificatif_cheques_vacances_recu',
      })
    }
  }

  return {
    tousLesPointsATraiter, pointsATraiter, pointsParametrage, pointsTravail, documentsAttendus: items, exerciceCourant,
    moisManquants, moisRecus, relevesDeLaTuile, piecesConfianceBasse, assuranceMaladie,
  }
}
