import {
  detailDesPartsDesBiensAReprendre, MESSAGE_DES_PARTS_DES_BIENS_A_REPRENDRE, partsDesBiensAReprendre,
} from './partProfessionnelleDesBiensDesMoteurs'
import { refusDuDossierConserve, type ConservationDeLaValidation } from './departDuClient'
import { detailDesVehiculesAReprendre, MESSAGE_DES_VEHICULES_A_REPRENDRE, vehiculesAReprendre } from './vehiculesAuReelDesMoteurs'
import type { Saisie2035 } from './saisies2035'
import { banquesDuDossier, planDuMouvement } from './banqueDuMouvement'
import type { ModeleComptable } from './engagement'
import type { DossierTab } from './ongletsDossier'
import { effetDesEcartsDeclares, type Concordance2035 } from './concordance2035'
import { partCsgNonDeductible, type Declaration2035 } from './declaration2035'
import { carburantSousLeBareme, casesNegatives, doublonFraisVehicules, incoherencesDesCases, valeursDesCases } from './cases2035'
import { depassementDesFacultatives, messageDuDepassementDesFacultatives } from './plafondDesFacultatives'
import type { DoublonDeTexte } from './doublonsTexte'
import type { Emprunt } from './emprunts'
import {
  CHAMPS_BNC_NON_EXPORTES, type ChampsBncDuFec, type EntreesDesChampsBnc, type NumerotationFec, numeroterFec,
} from './fec'
import { refusDesChampsBnc, type LigneAJuger } from './champsBncFiges'
import { liquidationsDesynchronisees, paiementsTvaDesynchronises, periodesNonDeclarees } from './liquidationTva'
import { confronterLOuverture, ouvertureEnEcart } from './ouvertureConfrontee'
import {
  DETAIL_DES_SOLDES_D_OUVERTURE_A_REPRENDRE, MESSAGE_DES_SOLDES_D_OUVERTURE_A_REPRENDRE, ouvertureDuComptePorteeParLeGeste,
  retenuesDesSoldesDOuverture, soldesDOuvertureDesComptes, SOLDE_D_OUVERTURE_PREVU, type SoldeDOuvertureDUnCompte,
} from './soldeDOuvertureDUnCompteAjoute'
import {
  detailDeLaBanquePartagee, detailDeLOuvertureSuivante, eclatementDeLExercice, refusALaValidation, refusDeLaBanquePartagee, refusDeLOuvertureSuivante,
} from './ouvertureEclatee'
import { MODELES_DE_LA_VALIDATION, prealablesDeLInventaire, type InventaireDeLaValidation } from './inventaireDeLaValidation'
import {
  CONDITIONS_DES_SORTIES_SANS_OBJET, detailDesSortiesAReprendre, detailDesSortiesARetenir, exonerationsNonRetenues, MESSAGE_DES_EXONERATIONS_NON_RETENUES, MESSAGE_DES_SORTIES_A_ECRIRE, MESSAGE_DES_SORTIES_A_REPRENDRE, sortiesAReprendre,
  sortiesDesDotations, sortiesQuiRetiennentLaValidation, type ConditionsDesSorties, type SortiesDeLaValidation,
} from './sortiesDeLaValidation'
import { cibleDesPrealablesDeLInventaire } from './inventaireDesControles'
import { INVENTAIRE_EXPORTE } from './inventaire'
import { analyserEcritures, attendSonPaiement, ecrituresSansObjet, piecesAComptabiliser, type PieceAComptabiliser } from './ecritures'
import {
  immobilisationsSansJustificatif, moisEnDoubleSurAbonnement, montantsDesMouvementsIgnores, mouvementsIgnoresHorsFec,
  mouvementsRapprochesSansObjet, piecesADateImpossible, piecesDeviseNonConvertie, piecesPayeesEnPartie, piecesTvaImpossible,
  piecesValideesSansCategorie, piecesValideesSansCompte,
} from './controles'
import { mouvementsSurUnCompteDeBilanDesynchronises } from './compteDeBilan'
import { mouvementsAffectes, mouvementsAffectesDesynchronises, recettesAffecteesSansTaux } from './affectationBanque'
import { mouvementsVentilesDesynchronises, partsDesVentilations, recettesVentileesSansTaux, ventilationsIncoherentes } from './ventilationBanque'
import { virementsPersonnelsAEcrire } from './virementPersonnel'
import { cotisationsAEcrire, cotisationsComptees, jugeeDansLExercice, rapprochementsCotisationRefuses } from './cotisationRapprochee'
import { paiementsPersonnelsAReprendre } from './cotisationPersonnelle'
import { cotisationsClasseesParCategorie, detailDesCotisationsClassees } from './cotisationsClasseesParCategorie'
import { couvertureDuReleve, echeancesDesynchronisees, echeancesNonRapprochees } from './echeanceEmprunt'
import { acquisitionsDesBiens, dotationDeLExercice, dotationsDuRegistre, dotationsEnDefaut } from './amortissements'
import { amortissementsSousLeBareme, avisDuBaremeDesVehicules, forfaitsDuCadre7, forfaitsEnDefaut } from './forfaitKilometrique'
import { piecesPayeesEnTrop, reglementsGroupesIncoherents, signeReglant } from './reglementGroupe'
import { sansLesEcartsDeChange } from './ecartsDeReglement'
import { paiementsDesPieces, rattachementsTresorerie, type PaiementParLeReleve, type PaiementsDesPieces, type PartEncaissee } from './rattachement'
import { paiementNet } from './alignementBanque'
import { PAIEMENT_PAR_LA_CAISSE_EXPORTE, paiementsParLaCaisse } from './paiementParLaCaisse'
import { CORRECTION_DU_PAIEMENT_EXPORTEE, motsDuRemedeSelon } from './correctionDuPaiement'
import { defautsDeNumerotation, demandeDeValidation, estFigee, frontiereDeValidation } from './validationExercice'
import { mouvementsDeCloture, ouvertureDeLExercice, soldesAReporter, type ReportDesSoldes } from './reportDesSoldes'
import { jumellesDuDossier, ventesEnDouble, type FacturePourJumelle, type TransmissionPourJumelle } from './ventesJumelles'
import {
  AUCUNE_PIECE_CITEE, exemplairesDesSources, horsDesExemplairesDesSources, marquerLesPiecesCitees, rattachementsQuiComptent,
  type FacturesSources, type PiecesCitees,
} from './facturesSources'
import { memeEcritureQueLeBrouillon } from './ecrituresVentesFacturees'
import type { EcrituresLibresDesExports } from './ecrituresLibresDesExports'
import { LIBELLE_ETAT_SOURCE, type EtatsDesVentes, type SourceDeVenteEtat } from './ecrituresVentesFactureesEcran'
import { MOYENS_ENCAISSEMENT } from './encaissementsFactures'
import { anneeDe, formatDate, formatMoney } from './format'
import {
  biensReprisPayesApresLOuverture, detailDesBiensReprisPayesApresLOuverture, jugerLesBiensReprisPayes,
  MESSAGE_DES_BIENS_REPRIS_PAYES_APRES_L_OUVERTURE, MESSAGE_DES_BIENS_REPRIS_PAYES_RETENUS, messageDesBiensReprisSansDette,
  messageDesPaiementsHorsDeLaDetteReprise,
} from './biensReprisPayesApresLOuverture'
import { PAIEMENT_DE_LA_DETTE_REPRISE_PREVU, paiementsHorsDeLaDetteReprise, piecesDesBiensRepris } from './paiementDeLaDetteReprise'
import { montantsAuFormatDeLApplication } from './montantsDesRefus'
import { exerciceDesDates } from './pointsDeLaChecklist'
import { accorder, formeDuGroupe } from './pluriel'
import {
  DANS_BANQUE_LES_RAPPROCHES, MESSAGE_DES_PRIX_DE_CESSION_ENCAISSES, detailDuPrixDeCessionAuDela, detailDuPrixDeCessionEncaisse,
  gabaritDesPrixDeCession, nombreDeSourcesDuPrix,
} from './prixDeCessionEncaisse'
import { detailDesDoublonsProbables, doublonsProbables, piecesRegleesPourLesDoublons } from './doublonsProbables'
import { MESSAGE_PIECES_SANS_EMPREINTE, sansEmpreinteDeDepot } from './empreinteDeDepot'
import {
  AVERTISSEMENT_COMPTES_SUR_PLUSIEURS_POSTES, comptesSurPlusieursPostesDeLExercice, detailDesComptesSurPlusieursPostes,
} from './unCompteUnPoste'
import {
  AVERTISSEMENT_JUSTIFICATIFS_A_RANGER, detailDesJustificatifsARanger, justificatifsARanger, type NotesDeFraisDesControles,
} from './notesDeFraisEnComptabilite'
import {
  AVERTISSEMENT_DEJA_PAYEES_SANS_ENCAISSEMENT, dejaPayeesSansEncaissement, detailDesDejaPayeesSansEncaissement, type DejaPayeesDesControles,
} from './dejaPayeesSansEncaissement'
import type { RelevesAuTrenteEtUn, SoldeDuReleve } from './releveAuTrenteEtUn'
import type { LectureDesComptes } from './importParCompte'
import { banquesAuTrenteEtUn, duCompte, premiersRelevesParCompte, releveParCompte, type BanqueDUnCompteDuPlan, type PartDuReleve } from './releveParCompte'
import { BANQUE_AU_RELEVE_BLOQUANTE_PREVUE, phraseDeLaRetenue, remedeDeLaRetenue, retenueDeLaBanque } from './banqueAuReleveRetenue'
import { COUVERTURE_RELUE_PREVUE } from './couvertureRelue'
import {
  detailDuPrealable, MESSAGE_DES_RELEVES_QUI_NE_TIENNENT_PLUS, RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU, relevesQuiRetiennentLaValidation,
} from './relevesQuiNeTiennentPlus'
import type { CitationsDesMouvements } from './remedeDuReleve'
import {
  complementDuReleveRetenu, detailDesRelevesSansGeste, jugerParLeRemede, MESSAGE_DES_RELEVES_SANS_GESTE,
} from './relevesRetenusParLeRemede'
import { soldeEnMots } from './revisionPreuves'
import type { VentesDeLaChecklist } from './ventesDeLaChecklist'
import {
  caisseNegative, caisseNegativeDite, detailDesOperationsAReprendre, detailDesPaiementsARetirer, detailDesPaiementsDePiecesAValider,
  detailDesRecettesARevoir, etatDeLaCaisseLue, operationsDe, operationsDeCaisseAReprendre, paiementsDePiecesAValider,
  paiementsParLaCaisseARetirer, piecesDeVenteDe, recettesDeCaisseARevoir, type EspecesDesFactures, type OperationsDeCaisse,
} from './controlesDeLaCaisse'
import type {
  ANouveau, Categorie, ControleReleveBancaire, CotisationDeclaree, DeclarationTva, EcritureBrouillon, Immobilisation,
  LigneBancaire, NatureImmobilisation, PeriodiciteTva, Piece, ReglementGroupe, SoldeReporte, VehiculeDossier, VentilationBancaire,
} from './types'
import { MOTIF_DES_PARTS_PERSONNELLES, partsPersonnellesPourLesMoteurs } from './partsPersonnellesDesMoteurs'
import { MOTIF_DU_TIERS_NON_LU, phraseDuTiersNonLu } from './tiersDesPiecesEnSante'

// CE QUI EMPÊCHE DE VALIDER UN EXERCICE, DIT AVANT LE CLIC (ligne 26.6, étape d). Une validation ne se défait
// pas : ce qu'elle fige d'incomplet ou de faux le reste. Deux familles de préalables, et un principe pour chacune.
//
// CE QUE LA BASE REFUSERA, dans l'ordre où elle le refuse et avec ses mots (`valider_exercice`) : un exercice en
// cours, déjà validé, pris hors de l'ordre ou antérieur à l'ouverture ; des écritures antérieures non validées ;
// des mouvements à traiter. Les dire ici évite un clic qui échoue — et la base reste le seul juge : un préalable
// que l'écran aurait manqué, elle le refuse quand même.
//
// LA VALIDATION FIGE TOUT CE QUI PRÉCÈDE LE 31 DÉCEMBRE, pas seulement l'exercice : la frontière de la base est
// une date. Un exercice antérieur que rien n'a validé serait donc figé sans l'avoir été — ses pièces, ses
// mouvements, son forfait ou sa dotation à jamais sans écriture, et sa 2035 à jamais sans concordance. Sans
// ouverture ni exercice validé, le premier exercice qui porte quelque chose se valide donc d'abord ; ensuite,
// la base impose l'ordre, et chaque validation ne fige plus qu'un exercice. Les contrôles qui suivent ne
// regardent donc que l'exercice.
//
// CE QUE LA BASE NE VOIT PAS, et que l'application refuse à sa place — décision du cabinet le 04/10/2026 : on ne
// valide pas tant que la 2035 et les écritures ne concordent pas au centime, ni tant qu'une écriture est en
// anomalie. Une base qui ne sait pas calculer une 2035 ne peut pas le vérifier. L'anomalie se lit ici dans les
// DEUX modèles — en trésorerie aussi, au-delà de la concordance : la concordance compare les comptes de RÉSULTAT,
// et un virement personnel sans écriture, une ligne de banque mal datée ou une TVA sur le mauvais compte la
// laissent juste pendant que le FEC est faux. CE SONT LES CONTRÔLES EN ERREUR DE LA CHECKLIST, ramenés à
// l'exercice : un défaut que l'application signale en erreur ne se fige pas. `prealablesValidation.test.ts` vérifie
// que chaque point en erreur de la Checklist est repris ici ou écarté avec sa raison.
//
// L'OUVERTURE DE L'EXERCICE, CONFRONTÉE À LA CLÔTURE DU PRÉCÉDENT, en est aussi (O33-Q1, décision du cabinet du
// 18/10/2026) : « le bilan d'ouverture d'un exercice doit correspondre au bilan de clôture de l'exercice précédent »
// (code de commerce, art. L123-19, al. 3 ; PCG, art. 112-2). La base ne calcule pas de bilan, comme elle ne calcule pas
// de 2035 : l'onglet Bilan les confronte (lib/ouvertureConfrontee.ts), et un écart retient la validation.
// La Checklist le dit aussi, avant le geste (O33-Q3, lib/pointsDeLaChecklist.ts) : ses mots sont écrits une fois, dans
// lib/ouvertureConfrontee.ts (`ouvertureEnEcart`), et dits pareils là et ici.
//
// ET CE QUI RESTERAIT EN SUSPENS : une pièce à valider de l'exercice, une pièce sans date, une date impossible.
// Après la validation, aucune écriture ne se passe plus dans l'exercice : une pièce qu'on validerait ensuite ne
// pourrait plus y être comptabilisée.

export interface PrealableDeValidation {
  id: string
  // Le nombre d'éléments en cause, quand le préalable en compte ; nul pour une condition (un exercice en cours).
  nb: number | null
  // Avec un nombre, ce qu'il compte, accordé avec lui, à la manière de la Checklist (« pièces à valider … ») ; sans, une
  // phrase qui se lit seule — celle de la base quand elle refuserait de même.
  message: string
  cible: DossierTab
  // Un préalable bloquant refuse la validation ; un avertissement se lit avant de valider, sans la refuser.
  bloquant: boolean
  detail?: string
  // L'exercice qui se valide d'abord, quand le préalable tient à l'ordre des exercices : l'écran y mène d'un clic.
  // Sans cela, il nommerait un exercice que rien n'affiche peut-être — une année qui ne porte qu'une échéance de
  // cotisation, ou rien du tout, n'est pas dans la liste des exercices de l'en-tête.
  exercice?: number
  // L'exercice où les éléments comptés se voient dans l'onglet `cible`, quand ce n'est pas celui qui se valide : Banque et
  // Justificatifs filtrent sur l'exercice de l'en-tête, et quelques préalables comptent au-delà de lui (un mouvement d'avant
  // l'ouverture, une pièce sans date, une date impossible, une pièce de 2024 payée par la caisse en 2025). Le bouton de
  // l'onglet y règle l'en-tête avant d'y mener — sinon il menait à un onglet qui ne montrait pas ce que le préalable comptait
  // (relecture adverse du 12/12/2026, la règle des points de la Checklist, `exerciceDesDates`). Absent, l'exercice ne change pas.
  exerciceDeLaCible?: number | 'toutes'
}

export interface DonneesDeValidation {
  annee: number
  // L'année en cours À PARIS (`aujourdHuiAParis`) : la base la lit ainsi, et la nuit du Nouvel An ne doit pas
  // faire diverger l'écran et la base.
  anneeCourante: number
  // Aujourd'hui À PARIS (AAAA-MM-JJ, `aujourdHuiAParis`), le même instant : l'onglet Bilan le reçoit, et l'ouverture se
  // confronte ici sur ses entrées à lui (`confronterLOuverture`).
  aujourdHui: string
  modele: ModeleComptable
  assujettiTva: boolean
  anneesValidees: readonly number[]
  // Le motif d'une lecture partielle de l'une des collections ci-dessous, ou rien. Une lecture partielle ne
  // commande pas d'écriture (CLAUDE.md) — et une validation est l'écriture la plus définitive qui soit.
  lectureIncomplete: string | null
  piecesValidees: readonly Piece[]
  piecesAValider: readonly Piece[]
  categories: readonly Categorie[]
  immobilisations: readonly Immobilisation[]
  natures: readonly NatureImmobilisation[]
  // Tout le brouillon et tout le relevé du dossier : une écriture antérieure non validée et un mouvement d'un
  // exercice précédent comptent aussi.
  ecritures: readonly EcritureBrouillon[]
  lignes: readonly LigneBancaire[]
  ventilations: readonly VentilationBancaire[]
  reglements: readonly ReglementGroupe[]
  // Ce que les virements mixtes paient de leurs exemplaires (étape VF5h ; lib/encaissementsFactures.ts,
  // `partsEncaissees`) : sans eux, la pièce qu'un tel virement paie s'attendrait à sa date de facture, et ses écritures,
  // datées par lui, se diraient désynchronisées.
  encaissees: readonly PartEncaissee[]
  cotisations: readonly CotisationDeclaree[]
  vehicules: readonly VehiculeDossier[]
  emprunts: readonly Emprunt[]
  // L'ouverture REPRISE d'un autre logiciel (`a_nouveaux`) : sa date décide de l'ordre des exercices et de ce que la
  // balance reprise porte déjà.
  aNouveaux: readonly ANouveau[]
  // Les soldes REPORTÉS par la validation de chaque exercice (ligne 34, lib/reportDesSoldes.ts) : ceux du 1er janvier
  // ouvrent l'exercice à valider, et sa numérotation les reçoit avec la reprise — la base exige qu'elle couvre exactement
  // l'une et les autres.
  soldesReportes: readonly SoldeReporte[]
  // Les déclarations de TVA enregistrées, et la périodicité du dossier : une liquidation ou un paiement qui ne suit plus
  // sa déclaration se refuse, une période sans déclaration se dit (ligne 26.8).
  declarationsTva: readonly DeclarationTva[]
  periodiciteTva: PeriodiciteTva
  // Nuls quand on n'a pas pu les lire : ils ne se taisent pas, ils deviennent un préalable.
  // TOUS les contrôles des relevés importés (`controles_releves_bancaires`), qu'ils bouclent ou non : ceux qui ne bouclent
  // pas retiennent la validation (`releve-incoherent`) ; les autres disent le solde de la banque au 31 décembre, confronté au
  // compte de banque (`banque-au-releve`), et le premier dit d'où part la banque du dossier (`ouverture-sans-reprise`) —
  // MVPD7-Q2. Lus EN ENTIER, ou nuls.
  controlesReleves: readonly ControleReleveBancaire[] | null
  // LES COMPTES BANCAIRES DU DOSSIER (ligne 26.6, MCB4 ; lib/comptesBancairesLecture.ts) : `sans_objet` tant que le drapeau
  // `COMPTES_BANCAIRES_PREVUS` est baissé — le relevé est un seul compte, et tout se juge comme avant MCB. Lus, la banque se
  // juge compte par compte (lib/releveParCompte.ts) : le premier relevé de chaque compte (`ouverture-sans-reprise`), et le
  // solde de chaque 512 contre les relevés au 31 décembre des comptes qui s'y écrivent (`banque-au-releve`). En cours ou
  // illisibles, la validation se suspend, comme sur toute lecture partielle. Sans valeur par défaut.
  comptesBancaires: LectureDesComptes
  doublonsTexte: readonly DoublonDeTexte[] | null
  // Les factures émises VALIDÉES du dossier et leurs transmissions (ligne 28.6, lib/ventesJumelles.ts) : une vente que
  // plusieurs pièces portent compte deux fois dans la 2035, la CA3 et les écritures. Lues en partie, elles suspendent la
  // validation comme les autres collections (`lectureIncomplete`).
  facturesEmises: readonly FacturePourJumelle[]
  transmissions: readonly TransmissionPourJumelle[]
  // Les factures SOURCES de leur vente (étape VF6a, lib/facturesSources.ts ; `VentesFacturees.sources`) : leur exemplaire ne
  // compte nulle part, et les préalables qui jugent une pièce comme une pièce qui compte l'écartent — sinon la validation
  // attendrait son écriture, sa catégorie ou sa conversion, que rien ne lit. NULLES quand on ne les a pas lues en entier :
  // la validation se suspend, comme sur toute lecture partielle. Sans valeur par défaut.
  facturesSources: FacturesSources | null
  // Les pièces citées par une facture reprise, lien actif (étape A8c4 ; `VentesFacturees.piecesCitees`) : en trésorerie,
  // elles ne s'écrivent qu'à leurs paiements — la pièce jamais payée n'a pas d'écriture à attendre, ni d'exercice à
  // ouvrir par sa date. NULLES quand elles ne sont pas lues en entier : la validation se suspend. Sans valeur par défaut.
  piecesCitees: PiecesCitees | null
  // LES VENTES FACTURÉES D'UN DOSSIER BASCULÉ (chantier EC-Q3, étape VF7c), sur la lecture que Clôture fait déjà
  // (lib/ecrituresVentesFactureesLecture.ts) et le brouillon entier : les états de la section « Ventes facturées » de
  // l'onglet Écritures (`etatsDesVentesFacturees` — la composition que la numérotation reçoit, et chaque source à écrire,
  // à réécrire, à retirer ou qui ne s'écrit pas) et ce que la Vue d'ensemble en dit (`ventesDeLaChecklist` — les mouvements
  // réservés, les encaissements sans mouvement). « Sans objet » pour un dossier qui n'a pas basculé ; NULS tant qu'ils ne
  // sont pas revenus pour ce dossier — la validation se suspend alors, comme sur toute lecture partielle. Sans valeur par
  // défaut : oubliés, les écritures d'un dossier basculé sortiraient de la numérotation que la base exige entière.
  etatsDesVentes: EtatsDesVentesDeLaValidation | null
  ventesDeLaChecklist: VentesDeLaChecklist | null
  // LA CAISSE DU DOSSIER (ligne 26.6, étape C3b ; lib/controlesDeLaCaisse.ts) : ses opérations lues EN ENTIER, retirées
  // comprises, ou la caisse ABSENTE (le drapeau `CAISSE_EXPORTEE` baissé : rien ne change). NULLES tant qu'elles ne sont pas
  // revenues entières pour ce dossier : la validation se suspend, comme sur toute lecture partielle. Sans valeur par défaut :
  // oubliées, les écritures de la caisse sortiraient de la numérotation que la base exige entière, et les trois préalables
  // de la caisse se tairaient.
  operationsDeCaisse: OperationsDeCaisse | null
  // LES QUATRE CHAMPS DU FEC D'UN BNC EN TRÉSORERIE (lot FEC22c2) : `non_exportes` — le drapeau `CHAMPS_BNC_EXPORTES` baissé,
  // ou un dossier en engagement : la numérotation d'hier, que la base valide comme hier —, ou les MÊMES entrées que l'export
  // de l'onglet Écritures, toutes lues en entier pour ce dossier, les paiements exceptés (la validation tire les siens,
  // `paiementsDeLaValidation`, ceux qui datent ses écritures). NULS tant qu'ils ne sont pas revenus entiers : la validation se
  // suspend, comme sur toute lecture partielle. Sans valeur par défaut : oubliés, l'exercice se figerait sans les quatre
  // champs qu'aucune validation ne pourra plus lui donner (FEC22-Q6).
  champsBnc: ChampsBncDeLaValidation | null
  // Les écritures libres de l'expert-comptable (EL3, EL5 ; lib/ecrituresLibresDesExports.ts), lues en entier, ou absentes (le
  // drapeau baissé) : la numérotation que la validation enverra les porte au journal OD. SANS VALEUR PAR DÉFAUT : oubliées, leurs
  // lignes tomberaient hors du FEC et la validation se refuserait sous « écritures que rien ne rattache ».
  ecrituresLibres: EcrituresLibresDesExports
  // LES NOTES DE FRAIS DU CLIENT (L3-Q3 (A) ; lib/notesDeFraisEnComptabilite.ts) : sans objet le drapeau `NOTES_DE_FRAIS_PREVUES`
  // baissé, ou les lectures de la section. Un justificatif rangé sous un autre type se dit en avertissement. Sans valeur par défaut.
  notesDeFrais: NotesDeFraisDesControles
  // LES FACTURES DÉJÀ PAYÉES À LEUR ÉMISSION ET LEUR REGISTRE (MANQ2Q1-Q5 (A) ; lib/dejaPayeesSansEncaissement.ts) : sans objet le
  // drapeau `FACTURE_DEJA_PAYEE_PREVUE` baissé, ou les listes de l'onglet Factures. Une facture dite déjà payée que le registre ne
  // solde pas se dit en avertissement, jamais un refus. Sans valeur par défaut.
  facturesDejaPayees: DejaPayeesDesControles
  // En trésorerie, la 2035 de l'exercice et sa concordance avec les écritures ; RIEN en engagement, où la 2035 ne se
  // produit pas — l'appelant ne la calcule pas, et la base refuserait de la recevoir.
  declaration: Declaration2035 | null
  // LES SAISIES DU CABINET de la 2035 de l'exercice (étapes 2035S3 à S5) : `AUCUNE_SAISIE_2035` tant que leur drapeau est
  // baissé ou en engagement, NULLES tant qu'elles ne sont pas revenues entières — la validation se suspend alors, comme sur
  // toute lecture partielle : la 2035 figée les porterait, ou les tairait.
  saisies2035: readonly Saisie2035[] | null
  concordance: Concordance2035 | null
  // L'INVENTAIRE DU DOSSIER (ligne 35, INV3 ; lib/inventaireDeLaValidation.ts) : `INVENTAIRE_SANS_OBJET` tant que le drapeau
  // `INVENTAIRE_PREVU` est baissé — les migrations ne sont pas en base, la validation d'hier au caractère près —, ou ses
  // régularisations, ses déclarations et ses provisions, lues en entier (lib/inventaireLecture.ts). NUL tant qu'il n'est pas
  // revenu entier : la validation se suspend, comme sur toute lecture partielle — un exercice d'engagement se figerait sans
  // son inventaire. Sans valeur par défaut.
  inventaire: InventaireDeLaValidation | null
  // LA CONSERVATION DIX ANS DU DOSSIER (ligne 44, INAL5 ; lib/departDuClient.ts) : `AUCUNE_CONSERVATION` le drapeau
  // `DEPART_DU_CLIENT_PREVU` baissé, ou la lecture revenue sans conservation en cours ; en cours, la validation se refuse
  // (`dossier-conserve`, aux mots de `garder_dossier_conserve`). NULLE tant qu'elle n'est pas revenue, ou illisible : la
  // validation se suspend, comme sur toute lecture partielle. Sans valeur par défaut : oubliée, la base refuserait au clic.
  conservation: ConservationDeLaValidation | null
  // LES SORTIES DU REGISTRE (conception 63, SORTIE4 ; lib/sortiesDeLaValidation.ts) : `SORTIES_SANS_OBJET` le drapeau
  // `ECRITURES_DES_SORTIES_PREVUES` baissé — la colonne `sortie_id` n'est pas en base, la validation d'hier au caractère près —, ou
  // les sorties du dossier, lues en entier : une sortie de l'exercice dont l'écriture n'est pas à jour retient la validation
  // (`sorties-a-ecrire`). NULLES tant qu'elles ne sont pas revenues entières : la validation se suspend. Sans valeur par défaut.
  sorties: SortiesDeLaValidation | null
  // LES CONDITIONS DE L'ARTICLE 151 SEPTIES, lues avec les sorties (conception 63 ; lib/sortiesDeLaValidation.ts, `sorties-a-reprendre`) :
  // `CONDITIONS_DES_SORTIES_SANS_OBJET` le drapeau `SORTIE_D_IMMOBILISATION_PREVUE` baissé, ou lues (une condition qui manque À LA
  // LECTURE se dit dans leur motif) : une exonération gardée que l'exercice ne propose plus retient la validation. NULLES tant
  // qu'elles ne sont pas revenues : la validation se suspend. Sans valeur par défaut.
  conditionsDesSorties: ConditionsDesSorties | null
  // CE QUI CITE LES MOUVEMENTS EN TROP D'UN RELEVÉ QUI NE TIENT PLUS (VALID-RELEVE-Q2 (A), préparée le 24/12/2026 ;
  // lib/relevesRetenusParLeRemede.ts) : la lecture de la carte de Banque (`lireLesCitations`, sur `identifiantsACiterPourLaValidation`),
  // pour juger par son calcul si elle offre un retrait. Lu seulement sous `RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU`, levé le 25/12/2026 : NUL = pas
  // lu (le drapeau baissé, ou lu en partie, ou refusé), et un relevé dont un retrait n'attend que ces citations retient, du côté
  // fermé. Sans valeur par défaut : useClotureDuDossier.ts les lit dans la relecture du relevé (`lireLesCitationsDeLaValidation`),
  // drapeau levé seulement.
  citationsDuRemede: CitationsDesMouvements | null
}

/** Ce que la validation reçoit pour les quatre champs d'un BNC en trésorerie : rien, ou les entrées de l'export sans les paiements. */
export type ChampsBncDeLaValidation =
  | { etat: 'non_exportes' }
  | { etat: 'exportes'; entrees: Omit<EntreesDesChampsBnc, 'paiements'> }

export interface EtatDeValidation {
  prealables: PrealableDeValidation[]
  // La numérotation de l'exercice, celle que la validation enverra — nulle quand une lecture est partielle.
  numerotation: NumerotationFec | null
  // L'ouverture de l'exercice suivant, telle que la validation l'écrira dans le même clic (ligne 34) — nulle quand une
  // lecture est partielle.
  report: ReportDesSoldes | null
  // Vrai quand aucun préalable bloquant ne reste.
  validable: boolean
  // L'exercice se figerait SANS LES QUATRE CHAMPS d'un BNC en trésorerie (MVPD7-Q3) : un dossier en trésorerie, le drapeau
  // `CHAMPS_BNC_EXPORTES` baissé. La confirmation le dit (`phraseDuFecSansChampsBnc`) : aucune validation ultérieure ne les lui
  // donnera (FEC22-Q6), et son FEC restera à dix-huit colonnes. Faux en engagement, où ces champs ne s'appliquent pas, et le
  // drapeau levé, où la demande les porte.
  fecSansChampsBnc: boolean
}

/**
 * CE QUE LA VALIDATION D'UN BNC EN TRÉSORERIE FIGE SANS LES QUATRE CHAMPS (MVPD7-Q3, sur la recommandation : valider sans
 * attendre FEC22-E2). LPF, art. A47 A-1, VIII, 7° : le FEC d'un BNC en trésorerie porte vingt-deux informations, dont la date
 * et le mode de règlement, la nature de l'opération et l'identification du client ; le drapeau baissé, la demande ne les porte
 * pas, la base les fige nuls, et le FEC relu de l'exercice validé garde dix-huit colonnes — aucune validation ne pourra plus les
 * lui donner (FEC22-Q6). Dit avant le clic, dans la carte et dans la confirmation.
 */
/** Ce que la validation dit des écritures libres hors de la 2035 (EL-Q6 (A)), après leur nombre : un avertissement, jamais un
 *  refus. `resultat` : ce dont le résultat du FEC dépasse celui de la 2035 par leur fait (`effetDesEcartsDeclares`). */
export function messageDesEcrituresLibresHorsDeLa2035(resultat: number): string {
  return `écriture[s] libre[s] hors de la 2035 : le FEC et la 2035 diffèrent de ${formatMoney(Math.abs(resultat))}, par décision de l’expert-comptable. Le détail est dans la carte « Concordance avec les écritures » ci-dessus.`
}

export function phraseDuFecSansChampsBnc(annee: number): string {
  return `L'exercice ${annee} se fige sans les quatre champs du FEC d'un BNC en trésorerie — la date et le mode de règlement, `
    + "la nature de l'opération, l'identification du client (LPF, art. A47 A-1, VIII, 7°) — : aucune validation ne pourra plus "
    + 'les lui donner, et son FEC restera à dix-huit colonnes.'
}

// Le message d'un préalable qui compte s'écrit en gabarit (« pièce[s] validée[s] … », lib/pluriel.ts) et s'accorde ici avec son
// nombre, une fois pour tous : l'écran écrit « 1 pièce validée », jamais « pièce(s) ». Une condition (sans nombre) se lit seule.
function accordeAvecSonNombre(p: PrealableDeValidation): PrealableDeValidation {
  return p.nb === null ? p : { ...p, message: formeDuGroupe(p.nb, p.message) }
}

// Un préalable dit avec les mots de la base porte ses montants à la manière de la base (« 5000,00 € », `to_char`) — l'éclatement de
// l'ouverture, le paiement en espèces sans sa contrepartie, l'écart d'une écriture : l'écran les lit au format de l'application
// (`montantsDesRefus.ts`), une fois pour tous, dans le message et le détail ; les fonctions qui redisent la base restent à l'octet.
function montantsDuPrealable(p: PrealableDeValidation): PrealableDeValidation {
  return {
    ...p, message: montantsAuFormatDeLApplication(p.message),
    ...(p.detail === undefined ? {} : { detail: montantsAuFormatDeLApplication(p.detail) }),
  }
}

// Les lignes de la demande telles que la base les juge (`refusDesChampsBnc`) : leur écriture, le compte de leur ligne du
// brouillon et leurs cinq valeurs, la règle même de la demande (`champsDeLaLigneDemandee`, que `demandeDeValidation` appelle).
function lignesAJugerDe(n: NumerotationFec): LigneAJuger[] {
  return demandeDeValidation(n, null).p_lignes.map((l, i) => {
    if (!('nature_operation' in l)) throw new Error(`La ligne ${l.id} n'a pas les quatre champs que sa numérotation calcule.`)
    return {
      journal: l.journal, numero: l.numero, compte: n.lignes[i].ecriture.compte, date_reglement: l.date_reglement,
      mode_reglement: l.mode_reglement, nature_operation: l.nature_operation, poste_rattache: l.poste_rattache,
      identification_client: l.identification_client,
    }
  })
}

// Les dates où une pièce s'écrit, ou s'écrira : en trésorerie, celles de ses paiements et, pour le reste, sa date
// de facture (lib/rattachement.ts) ; en engagement, sa facture à sa date et chacun de ses règlements à la sienne.
//
// LA PIÈCE CITÉE PAR UNE FACTURE REPRISE (étape A8c4 ; lib/facturesSources.ts) : en trésorerie, les dates de ses seuls
// paiements, comme le brouillon l'écrit — sa date de facture n'attend aucune écriture, le registre de sa facture reprise
// règle son reste.
function datesDesEcrituresAttendues(
  piece: Piece, paiements: PaiementsDesPieces, modele: ModeleComptable, citees: PiecesCitees,
): string[] {
  const p = paiements.get(piece.id) ?? []
  const dates = modele.mode === 'engagement'
    ? [piece.date_piece, ...p.map((m) => m.date)]
    : rattachementsQuiComptent(piece, rattachementsTresorerie(piece, p), citees, modele.mode).map((r) => r.date)
  return dates.filter((d): d is string => d !== null)
}

// Les paiements de chaque pièce que la validation juge : le relevé, les parts des virements groupés et mixtes, et les
// paiements par la caisse (étape C9a), tirés des opérations lues — aucun d'une caisse pas encore revenue, que
// `lectureIncomplete` suspend déjà, ni tant que la migration n'est pas en base (`paiementsParLaCaisse`).
/** Ce que le mouvement d'exemple fait de la pièce, jugé sur le net de l'exercice : la paie (« payée », « encaissée »,
 *  « remboursée » pour un avoir), ou défait son paiement quand le net va à contre-sens de celui qui la règle. */
function faitDeLaPiece(piece: Pick<Piece, 'type_piece' | 'montant_ttc'>, sens: -1 | 0 | 1): 'payee' | 'encaissee' | 'remboursee' | 'defait' {
  const reglant = signeReglant(piece)
  if (reglant !== 0 && sens !== reglant) return 'defait'
  if ((piece.montant_ttc ?? 0) < 0) return 'remboursee'
  return piece.type_piece === 'vente' ? 'encaissee' : 'payee'
}

/** Le détail des pièces à valider qu'un mouvement de l'exercice paie (VALID-RAPP-Q2) : chacune par sa date, le jour du mouvement
 *  et son montant, comme la caisse nomme les siennes — jamais le libellé de la banque ni le tiers. */
function detailDesPiecesAValiderPayeesParLeReleve(
  liste: readonly { piece: Pick<Piece, 'date_piece'>; paiement: PaiementParLeReleve; fait: ReturnType<typeof faitDeLaPiece> }[],
): string {
  const datee = (p: Pick<Piece, 'date_piece'>) => (p.date_piece ? `une pièce du ${formatDate(p.date_piece)}` : 'une pièce sans date')
  const dit = (x: (typeof liste)[number]) => {
    const somme = `(${formatMoney(Math.abs(x.paiement.montant))})`
    if (x.fait === 'defait') return `un mouvement du ${formatDate(x.paiement.date)} ${somme} y défait son paiement`
    const verbe = { payee: 'payée', encaissee: 'encaissée', remboursee: 'remboursée' }[x.fait]
    return `${verbe} le ${formatDate(x.paiement.date)} ${somme}`
  }
  const tous = (fait: (typeof liste)[number]['fait']) => liste.every((x) => x.fait === fait)
  const tete = tous('payee') ? `Payée${liste.length > 1 ? 's' : ''} par le relevé` : 'Par le relevé'
  const suite = tous('payee')
    ? 'sa charge ne compte dans aucune 2035 : validée, elle compte à la date de son paiement'
    : tous('encaissee')
      ? 'sa recette ne compte dans aucune 2035 : validée, elle compte à la date de son encaissement'
      : 'elle ne compte dans aucune 2035 : validée, elle compte à la date de ses mouvements au relevé'
  return `${tete} : ${liste.map((x) => `${datee(x.piece)}, ${dit(x)}`).join(' ; ')}. `
    + `Remise « à valider » après son rapprochement, ${suite} ; sinon, annulez son rapprochement dans Banque.`
}

function paiementsDeLaValidation(
  d: Pick<DonneesDeValidation, 'lignes' | 'reglements' | 'encaissees' | 'operationsDeCaisse'>,
): PaiementsDesPieces {
  return paiementsDesPieces(d.lignes, d.reglements, d.encaissees,
    paiementsParLaCaisse(d.operationsDeCaisse === null ? [] : operationsDe(d.operationsDeCaisse)))
}

// Ce qui décide de l'ordre des exercices : ce qui est validé, l'ouverture, et ce que chaque année porte.
export type SuiteDesExercices = Pick<DonneesDeValidation,
  'anneeCourante' | 'modele' | 'anneesValidees' | 'aNouveaux' | 'ecritures' | 'lignes' | 'reglements' | 'encaissees'
  | 'operationsDeCaisse' | 'piecesValidees' | 'piecesAValider' | 'cotisations' | 'vehicules' | 'immobilisations' | 'etatsDesVentes'
  | 'piecesCitees'>

// Les années qui portent quelque chose : une écriture, un mouvement qui n'est pas ignoré (un virement personnel
// l'est, et s'écrit), une pièce validée à la date où elle s'écrit, une pièce à valider, une échéance de
// cotisation là où elle compte — au prélèvement qui la paie, sinon à son échéance (lib/cotisationRapprochee.ts) :
// une échéance de décembre prélevée en janvier ne fait pas de décembre un exercice à valider —, un forfait
// kilométrique, la mise en service d'un bien. Et, d'un dossier basculé (étape VF7c), les dates des ventes facturées :
// l'émission d'une facture ou d'un avoir source, un encaissement — contre-passation comprise —, un mouvement que ses
// encaissements classent ; un exercice qui n'a qu'elles se valide d'abord, comme un autre.
function anneesActives(d: SuiteDesExercices, paiements: PaiementsDesPieces): Set<number> {
  const annees = new Set<number>()
  const noter = (date: string | null) => { if (date) annees.add(anneeDe(date)) }
  for (const e of d.ecritures) noter(e.date)
  for (const l of d.lignes) if (l.statut !== 'ignoree' || l.prelevement_personnel) noter(l.date)
  // Les pièces citées, non lues : aucune — la date de leur reste ouvre au pire un exercice, que la validation suspend
  // ensuite faute de les avoir lues (`lecture-partielle`).
  const citees = d.piecesCitees ?? AUCUNE_PIECE_CITEE
  for (const p of d.piecesValidees) for (const date of datesDesEcrituresAttendues(p, paiements, d.modele, citees)) noter(date)
  for (const p of d.piecesAValider) noter(p.date_piece)
  for (const c of cotisationsComptees(d.cotisations, d.lignes, d.modele.mode)) noter(c.date)
  for (const v of d.vehicules) if (v.km_professionnel > 0) annees.add(v.annee)
  for (const i of d.immobilisations) noter(i.date_mise_en_service ?? i.date_acquisition)
  for (const date of datesDesVentesFacturees(d.etatsDesVentes)) noter(date)
  return annees
}

// Les dates des ventes facturées d'un dossier basculé, sur la composition de ses états : l'émission de chaque facture ou avoir
// source (ses documents), chaque encaissement et contre-passation (ses parts), chaque écriture composée — un mouvement que ses
// encaissements classent compris —, et la date de chaque source que les états nomment (une vente écartée, qui n'a ni
// document ni part). Aucune pour un dossier qui n'a pas basculé, ni sur des états qui ne sont pas lus.
function datesDesVentesFacturees(etats: EtatsDesVentesDeLaValidation | null): string[] {
  if (etats?.etat !== 'lus') return []
  const { ventes, ecritures } = etats.contexte.composition
  return [
    ...ventes.documents.map((x) => x.date), ...ventes.parts.map((x) => x.date), ...ecritures.map((e) => e.date),
    ...etats.sources.map((s) => s.date),
  ]
}

// LE PROCHAIN EXERCICE À VALIDER, celui que les préalables d'ordre réclament : l'exercice qui suit le dernier
// validé ; sans validation, celui de l'ouverture d'un dossier repris ; sans ouverture, le premier qui porte quelque
// chose. Nul quand il n'est pas encore terminé, ou que rien n'est à valider. Une ouverture ne se pose plus après une
// validation (la base le refuse), donc le dernier exercice validé la suit toujours.
//
// Clôture le montre même quand rien ne l'y ferait paraître — une année vide entre deux autres, ou qui ne porte
// qu'une échéance de cotisation : sinon la validation de tous les exercices suivants attendrait un exercice que
// l'écran ne propose pas.
export function prochainExerciceAValider(d: SuiteDesExercices): number | null {
  const ouverture = d.aNouveaux.length === 0 ? null : d.aNouveaux.map((a) => a.date).sort()[0]
  const prochain = d.anneesValidees.length > 0
    ? Math.max(...d.anneesValidees) + 1
    : ouverture !== null
      ? anneeDe(ouverture)
      : Math.min(...anneesActives(d, paiementsDeLaValidation(d)))
  return Number.isFinite(prochain) && prochain < d.anneeCourante ? prochain : null
}

// CE QUE LA BASE REFUSE AUSSI POUR LES VENTES FACTURÉES D'UN DOSSIER BASCULÉ (chantier EC-Q3, étape VF7b ; migration
// `validation_des_ventes_facturees`) : les refus que `valider_exercice` y ajoute, DANS L'ORDRE DE SON TEXTE, SOUS SES MOTS
// ET SON CODE. Un mouvement RÉSERVÉ à des encaissements de factures sources (un crédit ; un débit, à leurs
// contre-passations), dit AVANT les mouvements à traiter, sous son nom ; puis, après eux, un encaissement par virement ou
// par prélèvement sans son mouvement ; puis la PREMIÈRE source en défaut de l'exercice (`ventes_facturees_de_l_exercice`,
// de la frontière au 31 décembre), sous les mots de son état. Chaque « % » est une valeur de la base : l'exercice, une date
// (JJ/MM/AAAA), un numéro de facture, le nom du moyen (`NOM_DU_MOYEN_SANS_MOUVEMENT`), ou le nom de la source (« la
// facture F2025-0001 », « l'encaissement du 10/03/2025 de la facture F2025-0001 », « la contre-passation du … », « le
// mouvement du … »). Ses MOTS SEULEMENT : les préalables les diront avant le clic à l'étape VF7c ; jusque-là, la base
// refuse seule, et `prealablesValidation.test.ts` confronte cette liste au texte exporté et à l'essai
// (supabase/essais/validationDesVentesFacturees.sql).
export const REFUS_VENTES_FACTUREES_DE_LA_VALIDATION = [
  {
    cle: 'mouvement_reserve_credit',
    modele: "L'exercice % porte un mouvement du % réservé à l'encaissement de la facture % : le classer par ses encaissements avant la validation.",
    code: '23514',
  },
  {
    cle: 'mouvement_reserve_debit',
    modele: "L'exercice % porte un mouvement du % réservé à la contre-passation d'un encaissement de la facture % : le classer par ses contre-passations avant la validation.",
    code: '23514',
  },
  {
    cle: 'encaissement_sans_mouvement',
    modele: "L'exercice % porte un encaissement de la facture % par % du %, sans son mouvement : il manque au relevé, ou n'y est pas rattaché — le rattacher avant la validation.",
    code: '23514',
  },
  { cle: 'a_ecrire', modele: "L'exercice % porte une vente facturée qui n'est pas écrite : % — l'écrire avant la validation.", code: '23514' },
  {
    cle: 'a_reecrire',
    modele: "L'exercice % porte une vente facturée dont l'écriture proposée n'est plus celle que sa source commande : % — la réécrire avant la validation.",
    code: '23514',
  },
  {
    cle: 'a_retirer',
    modele: "L'exercice % porte l'écriture proposée d'une vente facturée qui n'a plus rien à écrire : % — la retirer avant la validation.",
    code: '23514',
  },
  {
    cle: 'ne_s_ecrit_pas',
    modele: "L'exercice % porte une vente facturée qui ne s'écrit pas : % — lever ce qui la retient avant la validation.",
    code: '23514',
  },
] as const

export type CleRefusVentesFactureesDeLaValidation = (typeof REFUS_VENTES_FACTUREES_DE_LA_VALIDATION)[number]['cle']

// Les moyens d'un encaissement qui, sans mouvement au 31 décembre, retiennent la validation — encaissé à l'inscription au
// crédit, son mouvement est de son exercice —, et leur nom dans le refus. Un chèque, une carte ou un effet sans mouvement
// est un en-cours, aux valeurs à l'encaissement (EC3-Q7) : il ne retient pas.
export const NOM_DU_MOYEN_SANS_MOUVEMENT = { virement: 'virement', prelevement: 'prélèvement' } as const

// ── LES VENTES FACTURÉES D'UN DOSSIER BASCULÉ, DITES AVANT LE CLIC (chantier EC-Q3, étape VF7c) ─────────────────────────
// La conception : HISTORIQUE.md, « VF7, LA VALIDATION FIGE LA SOURCE : LA CONCEPTION », § 3 (d). Trois préalables neufs,
// sous les mots de la base et dans son ordre (`REFUS_VENTES_FACTUREES_DE_LA_VALIDATION`) : `mouvements-reserves` (avant les
// mouvements à traiter, qui ne les comptent plus), puis `encaissements-sans-mouvement` (un virement ou un prélèvement ; un
// chèque, une carte ou un effet sans mouvement est un en-cours au 511, dit en AVERTISSEMENT sous
// `encaissements-en-cours`), puis `ventes-facturees-a-ecrire`. La numérotation reçoit la composition : les lignes
// rattachées prennent le journal, la pièce et l'auxiliaire du FEC, celles qui ne le sont plus vont à
// `ventes-facturees-a-ecrire` et non plus à `ecritures-orphelines`. Pour un dossier qui n'a pas basculé, rien ne change :
// aucun de ces trois préalables, une composition vide, les orphelines comptées comme hier.

/** Ce que la validation reçoit de la section « Ventes facturées » de l'onglet Écritures : ses états, ou pourquoi il n'y en a pas. */
export type EtatsDesVentesDeLaValidation =
  // Le dossier n'a pas basculé : rien n'est lu de plus, rien ne change.
  | { etat: 'sans_objet' }
  // Basculé, les sources lues en partie ou refusées.
  | { etat: 'incomplete'; motif: string }
  // Basculé : les états (lib/ecrituresVentesFactureesEcran.ts), ou des lectures qui ne se tiennent pas (« incohérent »).
  | EtatsDesVentes

type EtatEnDefaut = Extract<CleRefusVentesFactureesDeLaValidation, 'a_ecrire' | 'a_reecrire' | 'a_retirer' | 'ne_s_ecrit_pas'>

/** Une source d'une vente facturée que la validation de l'exercice refuserait, et pourquoi. */
export interface VenteFactureeEnDefaut {
  source: SourceDeVenteEtat
  etat: EtatEnDefaut
  /** Le jour que la base nomme : la première date qui diffère, sinon celle de la source. */
  jour: string
  /** Les lignes PROPOSÉES de la source jusqu'au 31 décembre : celles qui se réécrivent ou se retirent. */
  lignes: readonly string[]
}

const ORDRE_DES_GENRES: Readonly<Record<SourceDeVenteEtat['source']['genre'], number>> = { facture: 0, avoir: 1, encaissement: 2, mouvement: 3 }

const premiere = (dates: readonly string[]) => dates.reduce((a, b) => (b < a ? b : a))

/**
 * LES SOURCES EN DÉFAUT JUSQU'AU 31 DÉCEMBRE DE L'EXERCICE, comme `ventes_facturees_de_l_exercice` les juge (migration
 * `validation_des_ventes_facturees`) : ce que la composition écrit après la frontière et jusqu'à `fin`, confronté aux lignes
 * proposées de la source dans la même fenêtre, date par date (`memeEcritureQueLeBrouillon`) — à écrire, à réécrire, à
 * retirer ; ou une source qui ne s'écrit pas, quand SA date y tombe. Une source « à écrire » en janvier suivant ne retient
 * pas l'exercice. Dans l'ordre de la base : le jour, le genre, puis la clé.
 */
export function ventesFactureesEnDefaut(
  sources: readonly SourceDeVenteEtat[], fin: string, frontiere: string | null,
): VenteFactureeEnDefaut[] {
  const defauts: VenteFactureeEnDefaut[] = []
  for (const s of sources) {
    if (s.etat === 'ne_s_ecrit_pas') {
      if (s.date <= fin && !estFigee(s.date, frontiere)) defauts.push({ source: s, etat: 'ne_s_ecrit_pas', jour: s.date, lignes: [] })
      continue
    }
    const attendues = s.aEcrire.filter((e) => e.date <= fin)
    const proposees = s.proposees.filter((l) => l.date <= fin)
    const lignes = proposees.map((l) => l.id)
    if (attendues.length === 0 && proposees.length === 0) continue
    if (proposees.length === 0) {
      defauts.push({ source: s, etat: 'a_ecrire', jour: premiere(attendues.map((e) => e.date)), lignes })
    } else if (attendues.length === 0) {
      defauts.push({ source: s, etat: 'a_retirer', jour: premiere(proposees.map((l) => l.date)), lignes })
    } else {
      const datesAttendues = new Set(attendues.map((e) => e.date))
      const differentes = [
        ...attendues.filter((e) => !memeEcritureQueLeBrouillon(e, proposees.filter((l) => l.date === e.date))).map((e) => e.date),
        ...proposees.filter((l) => !datesAttendues.has(l.date)).map((l) => l.date),
      ]
      if (differentes.length > 0) defauts.push({ source: s, etat: 'a_reecrire', jour: premiere(differentes), lignes })
    }
  }
  return defauts.sort((a, b) => (a.jour < b.jour ? -1 : a.jour > b.jour ? 1 : 0)
    || ORDRE_DES_GENRES[a.source.source.genre] - ORDRE_DES_GENRES[b.source.source.genre]
    || (a.source.cle < b.source.cle ? -1 : a.source.cle > b.source.cle ? 1 : 0))
}

/** Les mots d'un refus de la base, chaque « % » remplacé dans l'ordre par sa valeur. */
export function motsDeLaBase(cle: CleRefusVentesFactureesDeLaValidation, valeurs: readonly (string | number)[]): string {
  const modele = REFUS_VENTES_FACTUREES_DE_LA_VALIDATION.find((r) => r.cle === cle)!.modele
  let i = 0
  return modele.replace(/%/g, () => String(valeurs[i++]))
}

// Ce qui suspend la validation d'un dossier basculé : ses ventes facturées pas encore revenues, lues en partie, ou des
// lectures qui ne se tiennent pas — entre elles (un état « sans objet » et l'autre non), ou avec le brouillon.
function ventesIllisibles(d: Pick<DonneesDeValidation, 'etatsDesVentes' | 'ventesDeLaChecklist'>): string | null {
  const e = d.etatsDesVentes
  const c = d.ventesDeLaChecklist
  if (e === null || c === null) return 'les ventes facturées ne sont pas encore lues'
  if (e.etat === 'incomplete' || e.etat === 'incoherent') return `les ventes facturées : ${e.motif}`
  if (c.etat === 'incomplete') return `les ventes facturées : ${c.motif}`
  if ((e.etat === 'sans_objet') !== (c.etat === 'sans_objet')) return 'les ventes facturées lues ne se tiennent pas entre elles'
  return null
}

const AU_PLUS = 6
const libelleDuMoyen = (moyen: string) => (MOYENS_ENCAISSEMENT.find((m) => m.moyen === moyen)?.libelle ?? moyen).toLowerCase()
function enumeration(noms: readonly string[]): string {
  const cites = noms.slice(0, AU_PLUS)
  return `${cites.join(' ; ')}${noms.length > cites.length ? ` ; et ${accorder(noms.length - cites.length, 'autre')}` : ''}`
}

export function prealablesDeValidation(d: DonneesDeValidation): EtatDeValidation {
  const debut = `${d.annee}-01-01`
  const fin = `${d.annee}-12-31`
  const dansLExercice = (date: string | null | undefined) => !!date && date >= debut && date <= fin
  const ouverture = d.aNouveaux.length === 0 ? null : d.aNouveaux.map((a) => a.date).sort()[0]
  const anneeOuverture = ouverture ? anneeDe(ouverture) : null
  const prealables: PrealableDeValidation[] = []
  const bloque = (p: Omit<PrealableDeValidation, 'bloquant'>) => { if (p.nb === null || p.nb > 0) prealables.push({ ...p, bloquant: true }) }
  // L'exercice de l'en-tête qui montre ces dates, quand ce n'est pas celui qui se valide (`exerciceDeLaCible`).
  const ouSeVoient = (dates: readonly (string | null | undefined)[]): { exerciceDeLaCible?: number | 'toutes' } => {
    const exercice = exerciceDesDates(dates)
    return exercice === undefined || exercice === d.annee ? {} : { exerciceDeLaCible: exercice }
  }

  // ── Une lecture partielle d'abord : rien de ce qui suit ne vaudrait. ─────────────────────────────────────
  // Les factures sources non lues en entier en sont une : un exemplaire qu'on ne saurait pas reconnaître serait jugé comme
  // une pièce qui compte.
  // Les ventes facturées d'un dossier basculé aussi (étape VF7c) : sans elles, la numérotation laisserait leurs écritures
  // dehors, et les trois préalables qui les disent se tairaient.
  // La caisse pas encore revenue entière aussi (étape C3b) : sans ses opérations, ses écritures seraient « que rien ne
  // rattache », et ses préalables se tairaient.
  // Le relevé partagé entre les comptes bancaires du dossier (MCB4) : une part, sans nom, drapeau baissé ou à un compte.
  const releve = releveParCompte(d.comptesBancaires, d.lignes, d.controlesReleves ?? [])
  const lectureIncomplete = d.lectureIncomplete
    ?? (d.facturesSources === null ? 'les factures sources de leurs ventes ne sont pas lues en entier' : null)
    ?? (d.piecesCitees === null ? 'les pièces citées par les factures reprises ne sont pas lues en entier' : null)
    ?? ventesIllisibles(d)
    ?? (d.operationsDeCaisse === null ? 'la caisse du dossier n’est pas lue en entier' : null)
    ?? (d.champsBnc === null ? 'les factures et les cotisations que le FEC d’un BNC en trésorerie lit ne sont pas lues en entier' : null)
    ?? (d.saisies2035 === null ? 'les saisies du cabinet de la 2035 ne sont pas lues en entier' : null)
    ?? (d.inventaire === null ? 'l’inventaire du dossier n’est pas lu en entier' : null)
    ?? (d.conservation === null ? 'la conservation du dossier n’est pas lue' : null)
    ?? (d.sorties === null ? 'les sorties du registre des immobilisations ne sont pas lues en entier' : null)
    ?? (d.conditionsDesSorties === null ? 'les conditions de l’exonération des sorties du registre ne sont pas lues' : null)
    ?? (releve.etat === 'retenu' ? releve.raison : null)
  if (lectureIncomplete !== null || d.facturesSources === null || d.piecesCitees === null || d.etatsDesVentes === null || d.ventesDeLaChecklist === null
    || d.operationsDeCaisse === null || d.champsBnc === null || d.saisies2035 === null || d.inventaire === null || d.conservation === null
    || d.sorties === null || d.conditionsDesSorties === null
    || releve.etat === 'retenu') {
    prealables.push({
      id: 'lecture-partielle', nb: null, cible: 'cloture', bloquant: true,
      // La règle du tiers des pièces pas encore lue (PATIENT-FEC-Q1, le drapeau levé) n'est pas une lecture restée partielle : elle se
      // lève d'elle-même au retour des comptes des imports, sans rien recharger (lib/tiersDesPiecesEnSante.ts).
      message: lectureIncomplete === MOTIF_DU_TIERS_NON_LU
        ? `La validation attend : ${phraseDuTiersNonLu(MOTIF_DU_TIERS_NON_LU)}`
        : `La lecture du dossier est restée partielle (${lectureIncomplete}) : une validation ne se fait que sur tout le dossier. Recharger la page.`,
    })
    return { prealables, numerotation: null, report: null, validable: false, fecSansChampsBnc: false }
  }
  const sources = d.facturesSources
  const partsDuReleve = releve.parts
  const piecesCitees = d.piecesCitees
  // Les états de la section « Ventes facturées » et ce que la Vue d'ensemble en dit, lus pour un dossier basculé ; rien
  // pour un autre (`ventesIllisibles` a écarté tout le reste).
  const etatsDesVentes = d.etatsDesVentes.etat === 'lus' ? d.etatsDesVentes : null
  const ventesDuReleve = d.ventesDeLaChecklist.etat === 'lue' ? d.ventesDeLaChecklist : null

  // ── Ce que la base refusera, avec ses mots. ─────────────────────────────────────────────────────────────
  // LE DOSSIER CONSERVÉ D'ABORD (04/12/2026) : la garde `garder_dossier_conserve` refuse l'insertion de l'exercice validé,
  // quoi que le reste dise. La conservation se lève dans l'onglet Informations, où ce préalable mène.
  if (d.conservation.etat === 'conserve') {
    bloque({
      id: 'dossier-conserve', nb: null, cible: 'informations',
      message: refusDuDossierConserve('exercices_valides', d.conservation.jusquAu),
    })
  }
  const derniere = d.anneesValidees.length > 0 ? Math.max(...d.anneesValidees) : null
  // HORS DE 2000 À 2100 (`valider_exercice`, « Exercice invalide. », 22023 ; `exercices_valides_annee`) : rien ne borne la date
  // d'une pièce, d'un mouvement ni d'une écriture, et l'exercice d'une date mal lue (1999) se propose à la validation — la base
  // le refuserait au clic, d'un mot que personne ne relierait à cette date (confrontation du 28/11/2026, refusDeLaValidation.test.ts).
  if (d.annee < 2000 || d.annee > 2100) {
    bloque({
      id: 'exercice-hors-bornes', nb: null, cible: 'pieces', message: 'Exercice invalide.',
      detail: `Un exercice ne se valide qu’entre 2000 et 2100. Une pièce, un mouvement ou une écriture daté de ${d.annee} porte `
        + 'sans doute une date mal lue : la corriger, et cet exercice ne se proposera plus.',
    })
  }
  if (d.annee >= d.anneeCourante) {
    bloque({ id: 'exercice-en-cours', nb: null, cible: 'cloture', message: `L'exercice ${d.annee} n'est pas terminé : il se valide une fois clos.` })
  }
  if (derniere !== null && d.annee <= derniere) {
    bloque({ id: 'deja-valide', nb: null, cible: 'cloture', message: `L'exercice ${d.annee} est déjà validé, ou un exercice postérieur l'est.` })
  } else if (derniere !== null && d.annee !== derniere + 1) {
    bloque({
      id: 'ordre', nb: null, cible: 'cloture', exercice: derniere + 1,
      message: `L'exercice ${derniere + 1} n'est pas validé : les exercices se valident dans l'ordre.`,
    })
  }
  if (anneeOuverture !== null && d.annee < anneeOuverture) {
    bloque({ id: 'avant-ouverture', nb: null, cible: 'cloture', message: `L'exercice ${d.annee} précède l'ouverture du dossier : il est dans les comptes repris.` })
  } else if (anneeOuverture !== null && anneeOuverture < d.annee && !d.anneesValidees.includes(anneeOuverture)) {
    bloque({
      id: 'ouverture-d-abord', nb: null, cible: 'cloture', exercice: anneeOuverture,
      message: `L'exercice ${anneeOuverture} porte les à-nouveaux du dossier : il se valide d'abord.`,
    })
  }
  const anterieures = d.ecritures.filter((e) => e.statut === 'proposee' && e.date < debut)
  const premiereAnterieure = anterieures.length > 0 ? Math.min(...anterieures.map((e) => anneeDe(e.date))) : null
  if (premiereAnterieure !== null) {
    const premiere = premiereAnterieure
    const avantOuverture = anneeOuverture !== null && premiere < anneeOuverture
    bloque({
      id: 'ecritures-anterieures', nb: null, cible: 'ecritures', detail: accorder(anterieures.length, 'écriture concernée', 'écritures concernées'),
      // Avant l'ouverture, aucun exercice ne se valide : les écritures se retirent ou se redatent.
      ...(avantOuverture ? {} : { exercice: premiere }),
      message: avantOuverture
        ? "Des écritures antérieures à l'ouverture du dossier ne sont pas validées : cette période est dans les comptes repris, les retirer ou les redater avant la validation."
        : `L'exercice ${premiere} porte des écritures qui ne sont pas validées : les exercices se valident dans l'ordre.`,
    })
  }
  // LES MOUVEMENTS RÉSERVÉS À DES ENCAISSEMENTS DE FACTURES SOURCES (G2 ; étape VF7c) : la base les refuse AVANT les
  // mouvements à traiter, sous leur nom — ils ne se traitent que par leurs encaissements, un débit par ses
  // contre-passations. Ceux que la Vue d'ensemble compte (`ventesDeLaChecklist`, hors des exercices figés), datés jusqu'au
  // 31 décembre ; et les mouvements à traiter ne les comptent plus. Un dossier qui n'a pas basculé n'en a aucun.
  const dateDuMouvement = new Map(d.lignes.map((l) => [l.id, l.date]))
  const idsReserves = new Set((ventesDuReleve?.reserves ?? []).map((m) => m.id))
  // Un réservé que le relevé lu n'aurait pas — défensif : les deux lectures sont faites ensemble — se compte, sans date.
  const reserves = (ventesDuReleve?.reserves ?? [])
    .map((m) => ({ m, date: dateDuMouvement.get(m.id) ?? '' }))
    .filter((r) => r.date <= fin)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || (a.m.id < b.m.id ? -1 : a.m.id > b.m.id ? 1 : 0))
  if (reserves.length > 0) {
    const { m, date } = reserves[0]
    bloque({
      id: 'mouvements-reserves', nb: null, cible: 'banque', ...ouSeVoient(reserves.map((r) => r.date || null)),
      message: motsDeLaBase(m.montant >= 0 ? 'mouvement_reserve_credit' : 'mouvement_reserve_debit', [
        date === '' ? d.annee : anneeDe(date), formatDate(date || null), m.factures[0] ?? 'sans numéro',
      ]),
      detail: `${accorder(reserves.length, 'mouvement concerné', 'mouvements concernés')} : ${enumeration(reserves.map((r) =>
        `le ${formatDate(r.date || null)}, ${formatMoney(r.m.montant)} (${r.m.factures.join(', ') || 'sans numéro'})`))}. Dans Banque, sa fiche le classe par ses encaissements.`,
    })
  }
  const aTraiter = d.lignes.filter((l) => l.statut === 'non_rapprochee' && l.date <= fin && !idsReserves.has(l.id))
  if (aTraiter.length > 0) {
    const premiere = Math.min(...aTraiter.map((l) => anneeDe(l.date)))
    bloque({
      id: 'mouvements-a-traiter', nb: null, cible: 'banque', ...ouSeVoient(aTraiter.map((l) => l.date)), detail: accorder(aTraiter.length, 'mouvement concerné', 'mouvements concernés'),
      message: anneeOuverture !== null && premiere < anneeOuverture
        ? "Des mouvements bancaires antérieurs à l'ouverture du dossier restent à traiter : les ignorer avant la validation."
        : `L'exercice ${premiere} porte des mouvements bancaires à traiter : ils se traitent avant la validation.`,
    })
  }
  // UN ENCAISSEMENT PAR VIREMENT OU PAR PRÉLÈVEMENT SANS SON MOUVEMENT (étape VF7c) : encaissé à l'inscription au crédit, son
  // mouvement est de son exercice — il manque au relevé, ou n'y est pas rattaché. La base le refuse après les mouvements à
  // traiter ; un chèque, une carte ou un effet n'en est pas (un en-cours au 511, EC3-Q7), dit plus bas en avertissement.
  const sansMouvement = (ventesDuReleve?.sansMouvement ?? []).filter((e) => e.date_encaissement <= fin)
    .sort((a, b) => (a.date_encaissement < b.date_encaissement ? -1 : a.date_encaissement > b.date_encaissement ? 1 : 0)
      || (a.cree_le < b.cree_le ? -1 : a.cree_le > b.cree_le ? 1 : 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const numeroDeLaFacture = (factureId: string) => ventesDuReleve?.numeros.get(factureId) ?? 'sans numéro'
  const nomDeLEncaissement = (e: (typeof sansMouvement)[number]) =>
    `${numeroDeLaFacture(e.facture_id)} (${libelleDuMoyen(e.moyen)} du ${formatDate(e.date_encaissement)}, ${formatMoney(e.montant)})`
  const sansMouvementQuiRetient = sansMouvement.filter((e) => e.moyen === 'virement' || e.moyen === 'prelevement')
  if (sansMouvementQuiRetient.length > 0) {
    const e = sansMouvementQuiRetient[0]
    bloque({
      id: 'encaissements-sans-mouvement', nb: null, cible: 'banque',
      // Le crédit qui le porte n'est pas connu : la date de l'encaissement est celle qui doit l'avoir au relevé.
      ...ouSeVoient(sansMouvementQuiRetient.map((e) => e.date_encaissement)),
      message: motsDeLaBase('encaissement_sans_mouvement', [
        anneeDe(e.date_encaissement), numeroDeLaFacture(e.facture_id),
        NOM_DU_MOYEN_SANS_MOUVEMENT[e.moyen as keyof typeof NOM_DU_MOYEN_SANS_MOUVEMENT], formatDate(e.date_encaissement),
      ]),
      detail: `${accorder(sansMouvementQuiRetient.length, 'encaissement concerné', 'encaissements concernés')} : `
        + `${enumeration(sansMouvementQuiRetient.map(nomDeLEncaissement))}. Le crédit qui le porte se rattache depuis sa fiche, dans `
        + 'Banque — remis d’abord à traiter s’il a été ignoré. Un virement reçu sur un compte bancaire que le dossier ne suit '
        + 'pas s’enregistre par le moyen « autre », sur le compte de contrepartie de ce compte.',
    })
  }
  // UNE VENTE FACTURÉE QUI N'EST PAS ÉCRITE À JOUR (étape VF7c) : à écrire, à réécrire, à retirer, ou qui ne s'écrit pas —
  // jusqu'au 31 décembre, de la frontière, comme la base la juge ; chacune nommée, la première sous les mots de la base.
  const ventesEnDefaut = etatsDesVentes === null ? [] : ventesFactureesEnDefaut(etatsDesVentes.sources, fin, frontiereDeValidation(d.anneesValidees))
  if (ventesEnDefaut.length > 0) {
    const v = ventesEnDefaut[0]
    bloque({
      id: 'ventes-facturees-a-ecrire', nb: null, cible: 'ecritures',
      message: motsDeLaBase(v.etat, [anneeDe(v.jour), v.source.nom]),
      detail: `${accorder(ventesEnDefaut.length, 'vente facturée concernée', 'ventes facturées concernées')} : `
        + `${enumeration(ventesEnDefaut.map((x) => `${x.source.nom} (${LIBELLE_ETAT_SOURCE[x.etat]})`))}. Dans Écritures, la `
        + 'section « Ventes facturées » écrit, réécrit ou retire chacune d’un clic, et dit ce qui retient celle qui ne s’écrit pas.',
    })
  }
  const paiements = paiementsDeLaValidation(d)
  // Le premier exercice qui porte quelque chose, quand rien ne le fige encore — et que les écritures
  // antérieures ne l'ont pas déjà nommé.
  if (derniere === null && anneeOuverture === null) {
    const premiere = Math.min(...[...anneesActives(d, paiements)].filter((a) => a < d.annee))
    if (Number.isFinite(premiere) && premiere !== premiereAnterieure) {
      bloque({
        id: 'exercice-anterieur-d-abord', nb: null, cible: 'cloture', exercice: premiere,
        message: `L'exercice ${premiere} porte déjà des pièces, des mouvements ou des écritures : il se valide d'abord. Valider ${d.annee} le figerait sans qu'il l'ait été.`,
      })
    }
  }

  // ── Ce qui resterait en suspens. ──────────────────────────────────────────────────────────────────────
  // Une pièce à valider de l'exercice : validée ensuite, son écriture ne pourrait plus s'y passer. Avant
  // l'ouverture d'un dossier repris, la période est dans les comptes repris : rien ne s'y écrit de toute façon.
  const dansLaPeriodeTenue = (date: string | null) => dansLExercice(date) && (ouverture === null || date! >= ouverture)
  // ET LA PIÈCE À VALIDER QU'UN PAIEMENT PAR LA CAISSE DE L'EXERCICE CITE, quelle que soit sa date (conception reprise, § 8 ;
  // le défaut 1 de la relecture du 01/11/2026) : sa sortie d'espèces ne s'écrit qu'avec les écritures de la pièce, et la
  // caisse reportée au 1er janvier ne serait pas celle de ses opérations. Comptée une fois, datée de l'exercice ou non ; la
  // base le refuse aussi (`validation_des_paiements_par_la_caisse`). Sans un tel paiement, le préalable d'hier, au caractère
  // près.
  const payeesParLaCaisse = paiementsDePiecesAValider(operationsDe(d.operationsDeCaisse), d.piecesAValider, frontiereDeValidation(d.anneesValidees))
    .filter((x) => dansLaPeriodeTenue(x.paiement.date))
  // ET LA PIÈCE À VALIDER QU'UN MOUVEMENT DE L'EXERCICE PAIE, quelle que soit sa date (VALID-RAPP-Q2, 25/12/2026) : validée,
  // rapprochée, puis remise « à valider » et redatée d'un autre exercice depuis sa fiche, avant que ses écritures ne soient
  // générées, elle ne se voyait nulle part — la 2035 de l'exercice ne compte pas une pièce à valider, aucune écriture ne la
  // contredit, et la base ne juge que les pièces validées (le filet de la n° 75, en base depuis le 25/12/2026) ; l'exercice
  // validé, sa charge, payée là, ne comptait plus dans aucune 2035. Un rapprochement, la part d'un virement groupé ou d'un
  // virement mixte (`paiementsDesPieces`), dans la période tenue ; une pièce comptée une fois, par son premier paiement de
  // l'exercice. Sans un tel paiement, le préalable d'hier, au caractère près. Payée puis rejetée dans l'exercice (le rejet d'un
  // prélèvement, `paiementNet`, 25/12/2026), plus rien ne la paie là : le paiement NET de l'exercice, en centimes entiers, décide,
  // jamais le premier seul.
  const payeesParLeReleve = d.piecesAValider.flatMap((piece) => {
    const deLExercice = (paiements.get(piece.id) ?? [])
      .filter((x): x is PaiementParLeReleve => x.origine !== 'caisse' && dansLaPeriodeTenue(x.date))
    const net = paiementNet(deLExercice)
    if (net.centimes === 0 || dansLaPeriodeTenue(piece.date_piece)) return []
    // L'exemple est un mouvement du sens du net : un rejet repris ne se dit pas à la place du paiement.
    const paiement = deLExercice.find((x) => Math.sign(x.montant) === net.sens) ?? deLExercice[0]
    return [{ piece, paiement, fait: faitDeLaPiece(piece, net.sens) }]
  })
  const piecesAValiderComptees = new Map([
    ...d.piecesAValider.filter((p) => dansLaPeriodeTenue(p.date_piece)).map((p) => [p.id, p] as const),
    ...payeesParLaCaisse.map((x) => [x.piece.id, x.piece] as const),
    ...payeesParLeReleve.map((x) => [x.piece.id, x.piece] as const),
  ])
  const parLeReleve = payeesParLeReleve.length === 0
    ? ''
    : payeesParLeReleve.some((x) => x.fait === 'defait')
      ? ', ou citée[s] par un mouvement du relevé de cet exercice'
      : ', ou payée[s] par le relevé dans cet exercice'
  const details = [
    ...(payeesParLeReleve.length === 0 ? [] : [detailDesPiecesAValiderPayeesParLeReleve(payeesParLeReleve)]),
    ...(payeesParLaCaisse.length === 0 ? [] : [detailDesPaiementsDePiecesAValider(payeesParLaCaisse)]),
  ]
  bloque({
    id: 'pieces-a-valider', cible: 'pieces', nb: piecesAValiderComptees.size,
    ...ouSeVoient([...piecesAValiderComptees.values()].map((p) => p.date_piece)),
    message: payeesParLaCaisse.length === 0
      ? `pièce[s] à valider datée[s] de l'exercice ${d.annee}${parLeReleve} : [la|les] valider, ou [la|les] retirer, avant la validation — ensuite, [son|leur] écriture ne pourrait plus s'y passer.`
      : `pièce[s] à valider datée[s] de l'exercice ${d.annee}${parLeReleve}, ou payée[s] par la caisse dans cet exercice : [la|les] valider, ou [la|les] retirer, avant la validation — ensuite, [son|leur] écriture ne pourrait plus s'y passer, ni la sortie d'espèces de [son|leur] paiement.`,
    ...(details.length === 0 ? {} : { detail: details.join(' ') }),
  })
  // Une pièce sans date appartient peut-être à cet exercice : on ne fige pas un exercice qu'elle pourrait compléter.
  bloque({
    id: 'pieces-sans-date', nb: [...d.piecesValidees, ...d.piecesAValider].filter((p) => !p.date_piece).length, cible: 'pieces',
    // Une pièce sans date ne se voit que sous « toutes les années ».
    exerciceDeLaCible: 'toutes',
    message: "pièce[s] sans date : [elle appartient|elles appartiennent] peut-être à cet exercice. [La|Les] dater avant la validation.",
    detail: "Dans Justificatifs, le filtre « Sans date » les montre.",
  })
  // Une date impossible cache la vraie, qui peut être dans cet exercice.
  bloque({
    id: 'date-impossible', nb: piecesADateImpossible([...d.piecesValidees, ...d.piecesAValider]).length, cible: 'pieces',
    // Comme le point de la Checklist : sa date est d'un exercice que l'en-tête ne propose peut-être pas.
    exerciceDeLaCible: 'toutes',
    message: "pièce[s] datée[s] après [son|leur] dépôt : [sa|leur] vraie date est peut-être dans cet exercice. [La|Les] corriger avant la validation.",
    detail: "Choisir « toutes les années » dans l'en-tête du dossier pour les voir : elles portent le badge « Date impossible ».",
  })

  // ── La numérotation de l'exercice : celle que la validation enverra. ────────────────────────────────────
  const ecrituresDeLExercice = d.ecritures.filter((e) => dansLExercice(e.date))
  // AVEC LES VENTES FACTURÉES d'un dossier basculé (étape VF7c) : la composition même de la section « Ventes facturées »,
  // et chaque ligne qui la porte telle quelle (`rattachementDesVentes`) prend le journal, la pièce et l'auxiliaire du FEC —
  // le FEC d'après la validation est celui d'avant, ValidDate près. Une ligne qui ne la porte plus reste hors de la
  // numérotation, comme la base la refuserait ; elle se dit sous `ventes-facturees-a-ecrire`, qui nomme sa source, et non
  // parmi les écritures que rien ne rattache. Un dossier qui n'a pas basculé n'a aucune composition : rien ne change.
  // Et les opérations de la caisse (étape C3b) : chacune fait son écriture, au journal de son genre (CAISSE-Q3, (A)), la
  // pièce le récapitulatif de son jour — celle que la validation fige. La caisse absente n'en numérote aucune.
  // ET LES QUATRE CHAMPS D'UN BNC EN TRÉSORERIE (lot FEC22c2) : le drapeau levé, la numérotation reçoit les MÊMES entrées que
  // l'export de l'onglet Écritures — sinon le FEC relu d'un exercice validé ne serait pas celui qu'on exportait la veille —,
  // ses paiements étant ceux de la validation ; la demande en porte alors les cinq clés, que la base fige (FEC22b). Le
  // drapeau baissé, la numérotation d'hier, au caractère près.
  const champsBnc: ChampsBncDuFec = d.champsBnc.etat === 'non_exportes' ? CHAMPS_BNC_NON_EXPORTES
    : { etat: 'exportes', entrees: { ...d.champsBnc.entrees, paiements } }
  const numerotation = numeroterFec(
    ecrituresDeLExercice, d.piecesValidees, [...d.categories], ouvertureDeLExercice(d.aNouveaux, d.soldesReportes, d.annee),
    d.modele, d.lignes, etatsDesVentes?.contexte.composition.ecritures ?? [], d.operationsDeCaisse, champsBnc, d.ecrituresLibres,
  )
  // Les lignes que `ventes-facturees-a-ecrire` nomme — à réécrire ou à retirer —, et elles seules : une ligne d'une vente
  // facturée qu'aucune source en défaut ne porterait (défensif) reste une écriture que rien ne rattache.
  const lignesDesVentesEnDefaut = new Set(ventesEnDefaut.flatMap((v) => v.lignes))
  bloque({
    id: 'ecritures-orphelines', nb: numerotation.horsFec.filter((e) => !lignesDesVentesEnDefaut.has(e.id)).length, cible: 'ecritures',
    message: "écriture[s] que rien ne rattache — ni pièce, ni mouvement, ni bien, ni véhicule, ni déclaration de TVA (le reste d'une pièce supprimée) : [la|les] retirer avant la validation.",
  })
  const defauts = defautsDeNumerotation(numerotation)
  const desequilibres = defauts.filter((x) => x.type === 'desequilibre')
  bloque({
    id: 'ecritures-desequilibrees', nb: desequilibres.length, cible: d.modele.mode === 'tresorerie' ? 'banque' : 'ecritures',
    message: d.modele.mode === 'tresorerie'
      ? "écriture[s] déséquilibrée[s] — le plus souvent une pièce dont le paiement n'est pas rapproché, ou dont le hors taxe et la TVA ne font pas le TTC : rapprocher son paiement, ou corriger la pièce (hors taxe, TVA ou TTC), puis la régénérer."
      : "écriture[s] déséquilibrée[s] : corriger la pièce dont le hors taxe et la TVA ne font pas le TTC (hors taxe, TVA ou TTC), puis [la|les] régénérer avant la validation.",
    detail: desequilibres.slice(0, 5).map((x) => x.type === 'desequilibre'
      ? `${x.pieceRef} (écart de ${(Math.abs(x.ecartCentimes) / 100).toFixed(2).replace('.', ',')} €)` : '').join(' ; ') || undefined,
  })
  // UNE LIGNE NUMÉROTÉE DEUX FOIS (lot FEC22c2) : la charge d'une pièce payée le même jour par deux modes, générée d'une
  // seule ligne avant que la génération ne la répartisse entre ses règlements. La base la refuse d'un message général (« La
  // numérotation proposée ne couvre pas exactement les … écritures ») ; ici, la pièce est nommée, et le geste qui la répare
  // aussi. Le drapeau baissé, la numérotation ne scinde rien : ce préalable ne se dit jamais.
  const lignesEnDeux = defauts.filter((x) => x.type === 'ligne_numerotee_deux_fois')
  bloque({
    id: 'ecritures-a-repartir', nb: new Set(lignesEnDeux.map((x) => x.type === 'ligne_numerotee_deux_fois' ? x.pieceRef : '')).size,
    cible: 'ecritures',
    message: "pièce[s] payée[s] le même jour par deux modes dont l'écriture n'a qu'une ligne de charge pour deux règlements : la validation fige un mode de règlement par ligne. [La|Les] régénérer (onglet Écritures, « Régénérer ») avant la validation.",
    detail: [...new Set(lignesEnDeux.map((x) => x.type === 'ligne_numerotee_deux_fois' ? x.pieceRef : ''))].slice(0, 5).join(' ; ') || undefined,
  })
  // UNE ÉCRITURE D'INVENTAIRE HORS DE SA FORME (ligne 35, INV3) : la base la refuse sous ses mots, le premier refus de
  // l'inventaire. `numeroterFec` la numérote dans sa forme par construction : ce préalable ne devrait jamais se dire.
  const inventaireMalNumerote = defauts.filter((x) => x.type === 'inventaire')
  if (inventaireMalNumerote.length > 0) {
    bloque({ id: 'inventaire-mal-numerote', nb: null, cible: 'ecritures', message: MODELES_DE_LA_VALIDATION.numerotation })
  }
  bloque({
    id: 'numerotation', nb: defauts.length - desequilibres.length - lignesEnDeux.length - inventaireMalNumerote.length, cible: 'ecritures',
    message: "défaut[s] de numérotation : un compte qui porte deux libellés, des numéros qui ne se suivent pas, ou une écriture à deux pièces ou à deux dates.",
  })
  // LES QUATRE CHAMPS, JUGÉS COMME LA BASE LES JUGE (lot FEC22c2 ; `refusDesChampsBnc`, lib/champsBncFiges.ts) : sur la demande
  // telle qu'elle part, le premier refus de `valider_exercice` — ses mots, dans son ordre, après ceux d'hier —, les factures
  // et avoirs du dossier lus en entier, le jour de Paris. Rien quand la numérotation ne les calcule pas.
  if (numerotation.champsBnc === 'calcules' && d.champsBnc.etat === 'exportes' && lignesEnDeux.length === 0) {
    const refus = refusDesChampsBnc(lignesAJugerDe(numerotation), d.champsBnc.entrees.factures, d.aujourdHui)
    if (refus !== null) bloque({ id: 'champs-bnc', nb: null, cible: 'ecritures', message: refus.message })
  }

  // ── L'inventaire (ligne 35, INV3 ; lib/inventaireDeLaValidation.ts). ──────────────────────────────────────────────────────
  // Ce que `valider_exercice` refuse de l'inventaire après tous ses refus d'hier, ses mots dans son ordre : l'inventaire non
  // déclaré d'un exercice d'engagement (INV-Q9 (A)), une régularisation de l'exercice qui n'est plus à jour, une de l'exercice
  // précédent sans son extourne entière, des provisions reprises non ventilées (INV-Q11 (A)). La base ne dit que le premier ;
  // l'écran les dit tous. Sans objet le drapeau `INVENTAIRE_PREVU` baissé, et en trésorerie, où rien ne s'écrit : rien ne se
  // dit. L'écran de l'inventaire (INV5) les écrit : ils y mènent quand il est offert (INV6), sinon aux écritures.
  for (const p of prealablesDeLInventaire({
    annee: d.annee, mode: d.modele.mode, aNouveaux: d.aNouveaux, ecritures: d.ecritures, inventaire: d.inventaire,
  })) {
    bloque({ id: p.id, nb: null, cible: cibleDesPrealablesDeLInventaire(INVENTAIRE_EXPORTE), message: p.message })
  }

  // ── L'ouverture de l'exercice suivant, que la validation écrit dans le même clic (ligne 34). ────────────────────
  // La base la calcule sur l'exercice validé (`soldes_a_reporter`) et refuse deux choses, dites ici avec ses mots : un
  // compte qui n'est ni de bilan ni de résultat et porte un solde — il ne se reporterait pas —, et une ouverture qui ne
  // s'équilibre pas. Celle-ci ne se dit pas à côté d'une écriture déséquilibrée, qui en est la cause et se dit déjà ;
  // seule, elle ne peut venir que d'une ouverture de l'exercice elle-même déséquilibrée (défensif : la reprise et le
  // report de l'exercice précédent sont refusés déséquilibrés).
  const report = soldesAReporter(mouvementsDeCloture(numerotation), d.modele, d.annee)
  bloque({
    id: 'report-hors-classes', nb: report.horsClasses.length, cible: 'ecritures',
    message: `compte[s] qui ne [est|sont] ni de bilan ni de résultat [porte|portent] un solde à la fin de l'exercice ${d.annee} : il ne se reporterait pas sur l'exercice suivant. Corriger [ses|leurs] écritures — le compte de leur catégorie — avant la validation.`,
    detail: report.horsClasses.length > 0 ? `Comptes : ${report.horsClasses.join(', ')}.` : undefined,
  })
  if (report.ecartCentimes !== 0 && desequilibres.length === 0) {
    bloque({
      id: 'report-desequilibre', nb: null, cible: 'ecritures',
      message: `Les soldes de l'exercice ${d.annee} ne s'équilibrent pas, à-nouveaux compris : l'ouverture de l'exercice suivant ne peut pas s'écrire.`,
      detail: `Écart de ${(Math.abs(report.ecartCentimes) / 100).toFixed(2).replace('.', ',')} € entre les débits et les crédits.`,
    })
  }

  // ── La banque du dossier sans balance reprise (MVPD7-Q2, D2 de la relecture du 03/11/2026). ─────────────────────────
  // Le premier exercice d'un dossier qui s'ouvre sans balance reprise part d'un compte de banque NUL : le 512 ne cumule que
  // les flux de l'exercice. Si le premier relevé de la tenue part d'un solde non nul, ce 512 est faux — et la validation le
  // reporterait sur l'exercice suivant, son bilan et son FEC, sans que rien ne le dise : la confrontation de l'ouverture n'a
  // rien à confronter pour un premier exercice. Bloquant (sur la recommandation) : la balance reprise se pose tant qu'aucun
  // exercice n'est validé (la base refuse ensuite), et c'est le seul geste qui donne au 512 son point de départ. Un relevé
  // qui part de zéro (un compte ouvert avec l'activité) ne retient rien, ni un premier relevé qui commence après l'exercice :
  // il ne dit rien de son début — la confrontation au 31 décembre, plus bas, dit alors l'écart. Les contrôles illisibles se
  // disent plus bas (`releves-inconnus`).
  // COMPTE PAR COMPTE (MCB4) : le premier relevé de chaque compte bancaire, nommé dès deux comptes ; drapeau baissé ou à un
  // compte, le premier relevé du dossier, comme hier au caractère près.
  // LE SOLDE D'OUVERTURE D'UN COMPTE BANCAIRE AJOUTÉ (BANQUE-NEUF-Q1 (A), conception 72, § 4 ; lot 3), le drapeau de la préparée 69
  // levé : chaque compte ajouté, recomposé sur les entrées de la validation elles-mêmes (le brouillon `select('*')` rend la
  // colonne avec la migration). Drapeau baissé, ou les comptes non lus : rien, la validation d'hier au caractère près.
  const soldesDOuverture: readonly SoldeDOuvertureDUnCompte[] = SOLDE_D_OUVERTURE_PREVU && d.comptesBancaires.etat === 'lus' && d.controlesReleves !== null
    ? soldesDOuvertureDesComptes({
      comptes: d.comptesBancaires.comptes, modeComptable: d.modele.mode, anneesValidees: d.anneesValidees,
      datesDeLaReprise: d.aNouveaux.map((a) => a.date), releves: d.controlesReleves, compteDeLaBanque: d.modele.plan.banque,
      compteDeLExploitant: d.modele.plan.exploitant, brouillon: d.ecritures,
    })
    : []
  if (d.controlesReleves !== null && d.aNouveaux.length === 0 && d.anneesValidees.length === 0) {
    // Un compte dont le geste porte l'ouverture, au jour même où son premier relevé commence, n'est plus nommé ici : son solde
    // d'ouverture le remédie, et `soldes-d-ouverture-a-reprendre` le retient tant qu'il n'est pas écrit (conception 72, § 4).
    const porteParLeGeste = (compteId: string | undefined, debut: string | null) => soldesDOuverture.some((s) =>
      s.compte.id === compteId && s.compte.ouvert_le === debut && ouvertureDuComptePorteeParLeGeste(s.etat))
    const premiers = premiersRelevesParCompte(partsDuReleve, null)
      .filter(({ premier }) => (premier.periode_debut as string) <= fin && Math.round(premier.solde_initial * 100) !== 0)
      .filter(({ part, premier }) => !porteParLeGeste(part.compte?.id, premier.periode_debut))
    if (premiers.length > 0) {
      const dits = premiers.map(({ part, premier }, i) =>
        `${i > 0 ? 'celui' : part.nom === null ? 'son premier relevé' : 'le premier relevé'}${duCompte(part.nom)}, du `
        + `${formatDate(premier.periode_debut)} au ${formatDate(premier.periode_fin)}, part d'un solde de ${formatMoney(premier.solde_initial)} au `
        + formatDate(premier.periode_debut))
      bloque({
        id: 'ouverture-sans-reprise', nb: null, cible: 'informations',
        message: `Le dossier s'ouvre sans balance reprise, alors que ${dits.length > 1 ? `${dits.slice(0, -1).join(', ')} et ${dits[dits.length - 1]}` : dits[0]} : `
          + `le ${d.modele.plan.banque} part de zéro, et l'exercice ${d.annee + 1} s'ouvrirait sur une banque fausse. Reprendre la `
          + `balance d'ouverture du dossier, la banque au solde de ${premiers.length > 1 ? 'ces relevés' : 'ce relevé'}, avant la validation.`,
        detail: 'Dans Informations du dossier, la carte « Balance d’un autre logiciel » : la banque, avec les autres comptes de bilan du dossier '
          + 'à la date de l’ouverture — la caisse, les biens et leurs amortissements, l’emprunt — et leur contrepartie au capital.',
      })
    }
  }

  // ── Le solde d'ouverture d'un compte bancaire ajouté (BANQUE-NEUF-Q1 (A), conception 72, § 4). ──────────────────────────
  // À écrire, à réécrire ou à retirer dans l'exercice : bloquant, une règle d'ÉCRAN (BANQUENEUF-Q4, recommandation (B) suivie :
  // aucun filet en base). Un refus sans ligne écrite (`retenu`) ne retient rien de plus : la couverture et le 31 décembre le disent.
  const retenuesDesSoldes = retenuesDesSoldesDOuverture(soldesDOuverture, d.ecritures, d.annee)
  // Un solde d'ouverture `retenu` d'un compte ouvert dans l'exercice ne retient rien de lui-même, mais le 512 s'écarte alors du relevé
  // du 31 décembre : l'écart qui retient le nomme, et renvoie à la carte qui dit son remède (relecture adverse du 01/01/2027,
  // scen-second-compte#1 ; la règle ne change pas). Vide sinon : les détails d'hier au caractère près.
  const soldesRetenusDits = soldesDOuverture.flatMap((s) =>
    s.etat.etat === 'retenu' && (s.compte.ouvert_le ?? '').startsWith(`${d.annee}-`) ? [s.etat.refus.message] : [])
  const phraseDesSoldesRetenus = soldesRetenusDits.length === 0 ? ''
    : ` Le solde d’ouverture ${soldesRetenusDits.length > 1 ? 'de comptes ajoutés dans l’exercice ne s’écrit' : 'd’un compte ajouté dans l’exercice ne s’écrit'} pas : `
      + `${soldesRetenusDits.join(' ')} Dans Informations du dossier, la carte « Comptes bancaires » le dit : l’écart peut venir de là.`
  if (retenuesDesSoldes.length > 0) {
    bloque({
      id: 'soldes-d-ouverture-a-reprendre', nb: retenuesDesSoldes.length, cible: 'informations',
      message: MESSAGE_DES_SOLDES_D_OUVERTURE_A_REPRENDRE, detail: `${retenuesDesSoldes.join(' ')} ${DETAIL_DES_SOLDES_D_OUVERTURE_A_REPRENDRE}`,
    })
  }

  // ── L'ouverture de l'exercice, confrontée à la clôture du précédent (O33-Q1). ─────────────────────────────────
  // Le calcul de l'onglet Bilan, sur ses entrées, toutes lues en entier (une lecture partielle s'est arrêtée plus haut,
  // et l'onglet ne confronte rien sur une lecture partielle non plus) : tout le brouillon, les catégories, la reprise,
  // les soldes reportés, les exercices validés, les pièces des deux piles (leur tiers) et le modèle. Sans confrontation
  // — premier exercice, ouverture par une balance reprise (O33-Q2, plus tard), ouverture qui attend la validation du
  // précédent (l'ordre la refuse déjà) —, rien ne se retient et rien ne se dit : ni écart, ni « concorde ».
  const confrontation = confronterLOuverture({
    exercice: d.annee, ecritures: d.ecritures, categories: d.categories, reprise: d.aNouveaux, reportes: d.soldesReportes,
    anneesValidees: d.anneesValidees, pieces: [...d.piecesValidees, ...d.piecesAValider], modele: d.modele,
    aujourdHui: d.aujourdHui,
  }, 'complete')
  if (confrontation.etat === 'ecarts') {
    bloque({ id: 'ouverture-en-ecart', nb: null, cible: 'bilan', ...ouvertureEnEcart(confrontation) })
  }

  // ── L'ouverture de la banque éclatée entre les comptes bancaires (MCB5, sixième partie ; lib/ouvertureEclatee.ts). ──────
  // L'exercice qui s'ouvre au 512 du rôle avec l'argent de tous les comptes, dont un tient son 512 propre depuis ce 1er
  // janvier, ne se valide qu'avec l'écriture qui l'éclate À JOUR : sans elle, le 512 du principal partirait trop haut et celui
  // de l'autre compte de zéro, et la validation figerait les deux. À écrire, à réécrire, à retirer, ou retenue par un relevé
  // qui manque ou qui contredit l'autre — les mots de la base, que la carte de l'onglet Écritures dit aussi. DERRIÈRE
  // `COMPTES_BANCAIRES_PREVUS` : drapeau baissé, la lecture des comptes est `sans_objet`, une part sans compte, rien à éclater —
  // et rien ne se dit. Sur des contrôles de relevés illisibles, rien non plus : `releves-inconnus` le dit plus bas. La base le
  // refuse aussi, aux mêmes mots (`refusALaValidation`), une fois sa migration en base : le filet de MCB5G-Q2, un déclencheur sur
  // `exercices_valides` (supabase/schema/20261127142727_ouverture_eclatee_a_la_validation.sql, en production depuis le 27/11/2026).
  if (d.comptesBancaires.etat === 'lus' && d.controlesReleves !== null) {
    const eclatement = eclatementDeLExercice({
      annee: d.annee, role: d.modele.plan.banque, parts: partsDuReleve, reprise: d.aNouveaux, reportes: d.soldesReportes,
      anneesValidees: d.anneesValidees, datesDesEcritures: d.ecritures.map((e) => e.date), datesDesMouvements: d.lignes.map((l) => l.date),
    }, d.ecritures)
    const refus = refusALaValidation(eclatement, d.annee)
    if (refus !== null) {
      bloque({
        id: 'ouverture-a-eclater', nb: null, cible: 'ecritures',
        message: refus.message,
        detail: 'Dans Écritures, la carte « Ouverture de la banque par compte » l’écrit, la réécrit ou la retire d’un clic.',
      })
    }
  }

  // ── L'ouverture de l'exercice SUIVANT, que cette validation figerait sans remède (MCBR-Q2 (A), le 27/11/2026). ────────────
  // Un compte bancaire qui tient son propre 512 depuis le 1er janvier qui suit l'exercice : son solde au relevé du 31 décembre
  // qui ne se lit pas, deux relevés qui se contredisent, ou la somme des soldes des comptes qui ne fait pas le 512 du rôle que la
  // validation reporte — l'éclatement de l'exercice suivant se refuserait à jamais, l'exercice validé n'y pouvant plus rien
  // changer. Dans CE SEUL CAS, la validation se refuse, aux mots du refus de l'éclatement : le MÊME calcul
  // (`refusDeLOuvertureSuivante`, lib/ouvertureEclatee.ts), sur l'exercice suivant tel que cette validation le laissera — ses
  // soldes reportés, ceux de `report`. Pour tout autre dossier, le 512 confronté au relevé reste un avertissement
  // (`banque-au-releve`, MVPD7-Q2). Comme `ouverture-a-eclater` : rien drapeau baissé (aucun compte lu), rien sur des contrôles
  // illisibles (`releves-inconnus` retient la validation), et une lecture partielle s'est arrêtée plus haut ; rien pour un
  // exercice que la reprise précède (`avant-ouverture` le retient). La base le refuse aussi, aux mêmes mots, depuis le
  // 27/11/2026 (261) : supabase/schema/20261127214813_ouverture_suivante_a_la_validation.sql.
  if (d.comptesBancaires.etat === 'lus' && d.controlesReleves !== null && !(anneeOuverture !== null && d.annee < anneeOuverture)) {
    const refus = refusDeLOuvertureSuivante({
      annee: d.annee, role: d.modele.plan.banque, parts: partsDuReleve, reprise: d.aNouveaux, reportes: d.soldesReportes,
      anneesValidees: d.anneesValidees, datesDesEcritures: d.ecritures.map((e) => e.date), datesDesMouvements: d.lignes.map((l) => l.date),
    }, report)
    if (refus !== null) {
      bloque({ id: 'ouverture-suivante-retenue', nb: null, cible: 'banque', message: refus.message, detail: detailDeLOuvertureSuivante(d.annee, d.modele.plan.banque) })
    }
  }

  // ── Le 512 du principal partagé au 31 décembre (MCBR2-Q2 (A), le 27/11/2026). ──────────────────────────────────────────────
  // Dès qu'un second compte bancaire s'écrit au 512 du principal au 31 décembre de l'exercice — même s'il ne prend son 512 propre
  // que plus tard, ou jamais —, chaque compte de ce 512 dit son solde sur ses relevés, et leur somme fait le 512 que la validation
  // reporte ; sinon la validation se refuse, aux mots du refus de l'éclatement (`refusDeLaBanquePartagee`, lib/ouvertureEclatee.ts).
  // Hors du cas de `ouverture-suivante-retenue` : la base dit ce refus-là d'abord (son filet tire avant celui-ci), et tout ce qu'il
  // refuse, celui-ci le refuserait aussi — rien ne se dit deux fois. Un dossier à un seul compte, ou dont aucun second compte ne
  // s'écrit au 512 du principal ce jour-là : `banque-au-releve`, un avertissement (MVPD7-Q2), qui chiffre aussi l'écart ici. Comme
  // `ouverture-suivante-retenue` : rien drapeau baissé, rien sur des contrôles illisibles (`releves-inconnus` retient la validation),
  // une lecture partielle s'est arrêtée plus haut, rien pour un exercice que la reprise précède. La base le refuse aussi, aux mêmes
  // mots, depuis le 28/11/2026 (264) : supabase/schema/20261128112707_banque_partagee_a_la_validation.sql.
  if (d.comptesBancaires.etat === 'lus' && d.controlesReleves !== null && !(anneeOuverture !== null && d.annee < anneeOuverture)
    && !prealables.some((p) => p.id === 'ouverture-suivante-retenue')) {
    const refus = refusDeLaBanquePartagee({
      annee: d.annee, role: d.modele.plan.banque, parts: partsDuReleve, reprise: d.aNouveaux, reportes: d.soldesReportes,
    }, report)
    if (refus !== null) {
      bloque({ id: 'banque-partagee-retenue', nb: null, cible: 'banque', message: refus.message, detail: `${detailDeLaBanquePartagee(d.annee, d.modele.plan.banque)}${phraseDesSoldesRetenus}` })
    }
  }

  // ── La 2035 et les écritures (trésorerie). ──────────────────────────────────────────────────────────────
  // UNE 2035 VALIDÉE EST CELLE QUE LA BASE GARDE (lib/validationExercice.ts), et les cartes de Clôture qui disent ce
  // qu'elle a de faux se taisent une fois l'exercice validé — ce qu'elles demandent, la base le refuserait. Ce qu'elles
  // signalent se refuse donc ICI, avant, ou se lit : chaque carte de Clôture est reprise ou écartée avec sa raison
  // (`CARTES_DE_CLOTURE`, en fin de fichier). Les cartes sont au-dessus de celle de la validation, sur le même écran.
  const saisies2035 = d.saisies2035
  if (d.declaration) {
    const e = d.declaration.exclusions
    bloque({
      id: 'concordance', nb: d.concordance ? d.concordance.ecarts.length : 0, cible: 'cloture',
      message: "écart[s] entre la 2035 et les écritures : la validation attend une concordance au centime. Le détail est dans la carte « Concordance avec les écritures » ci-dessus.",
    })
    // LES ÉCARTS DÉCLARÉS PAR L'EXPERT-COMPTABLE (EL4, EL-Q6 (A) ; conception 54, § 5.2) : les écritures libres qu'il a mises
    // hors de la 2035. Ils ne sont pas dans `ecarts` — la concordance les range à part —, et ne retiennent pas la validation :
    // ils se disent avant le clic, chiffrés. Sans écriture libre lue, ou sans écart déclaré, rien ne s'ajoute.
    const declares = d.concordance ? effetDesEcartsDeclares(d.concordance) : null
    if (declares !== null) {
      prealables.push({
        id: 'ecritures-libres-hors-2035', nb: declares.ecritures, cible: 'cloture', bloquant: false,
        message: messageDesEcrituresLibresHorsDeLa2035(declares.resultat),
      })
    }
    // LES RECETTES DE CAISSE QUE LA 2035 NE COMPTE PAS (étape C3b ; la carte « Recettes de caisse absentes du
    // récapitulatif », étape C3a) : une catégorie sans poste, ou qui n'est plus un produit. Leur écriture est passée avec
    // l'opération, et la concordance les dit aussi en écart ; ici, elles sont nommées comme ce qu'elles sont. Sans recette
    // de caisse exclue — la caisse absente, ou toutes comptées —, le préalable est celui d'hier, au caractère près.
    const recettesDeCaisseExclues = e.recettesDeCaisseSansPoste.length + e.recettesDeCaisseSansProduit.length
    // PARTNDM-Q1 (A) : une pièce dont la part personnelle ne se partage pas (conception 64) ne compte pas dans la 2035 et ne
    // s'écrit pas — elle retient la validation, comme une pièce sans montant, et le détail la nomme. Les parts absentes (le
    // drapeau baissé), la liste n'existe pas : le préalable d'hier, au caractère près.
    const partsNonPartagees = e.partsNonPartagees ?? []
    const detailDesParts = partsNonPartagees.length === 0 ? null
      : `Dont ${accorder(partsNonPartagees.length, 'pièce dont la part personnelle ne se partage pas', 'pièces dont la part personnelle ne se partage pas')} (${partsNonPartagees.slice(0, 6).map((p) => `${p.piece.date_piece ? formatDate(p.piece.date_piece) : 'sans date'}, ${p.piece.montant_ttc === null || p.piece.montant_ttc === undefined ? 'sans montant' : formatMoney(p.piece.montant_ttc)}`).join(' ; ')}${partsNonPartagees.length > 6 ? ' ; …' : ''}) : la reprendre dans la fiche de la pièce, sous « Part non déductible ».`
    const detailDeLaCaisse = recettesDeCaisseExclues === 0 ? null
      : `Dont ${accorder(recettesDeCaisseExclues, 'recette de caisse', 'recettes de caisse')} : la carte « Recettes de caisse absentes du récapitulatif » ci-dessus les nomme.`
    // LE PRIX D'UNE CESSION ENCAISSÉ AU RELEVÉ (CONC-SORTIE-Q1 (A) ; lib/prixDeCessionEncaisse.ts) : dans la limite des prix des
    // cessions de l'exercice, la 2035 le range à part — hors de `mouvementsSansPoste`, il ne retient plus la validation et se dit plus
    // bas ; au-delà, ses mouvements y restent, comptés ici, et le détail dit de combien. Sans classement, le préalable d'hier.
    const prixDeCession = d.declaration.prixDeCessionEncaisses
    const detailDuPrix = prixDeCession?.etat === 'au_dela' ? detailDuPrixDeCessionAuDela(prixDeCession) : null
    const detailDesExclusions = [detailDeLaCaisse, detailDesParts, detailDuPrix].filter((x): x is string => x !== null).join(' ')
    bloque({
      id: 'exclusions-2035',
      nb: e.sansPoste.length + e.sansMontant.length + e.mouvementsSansPoste.length + e.mouvementsHorsResultat.length + e.fraisSansPoste.length
        + recettesDeCaisseExclues + partsNonPartagees.length,
      cible: 'cloture',
      message: recettesDeCaisseExclues === 0
        ? "pièce[s] ou mouvement[s] que la 2035 ne compte pas (sans poste, sans montant, un compte sorti des comptes de résultat, ou les frais d'un mouvement d'encaissements sans poste) : les compléter avant la validation."
        : "pièce[s], mouvement[s] ou recette[s] en espèces de la caisse que la 2035 ne compte pas (sans poste, sans montant, un compte sorti des comptes de résultat, les frais d'un mouvement d'encaissements sans poste, ou une recette de caisse dont la catégorie n'a pas de poste ou n'est plus un produit) : les compléter avant la validation — une recette de caisse sous une catégorie qui n'est plus un produit se retire et se saisit de nouveau.",
      ...(detailDesExclusions === '' ? {} : { detail: detailDesExclusions }),
    })
    if (prixDeCession?.etat === 'acceptes') {
      prealables.push({
        id: 'prix-de-cession-encaisses', nb: nombreDeSourcesDuPrix(prixDeCession), cible: 'banque', bloquant: false,
        message: gabaritDesPrixDeCession([prixDeCession], MESSAGE_DES_PRIX_DE_CESSION_ENCAISSES), detail: `${detailDuPrixDeCessionEncaisse(prixDeCession)} ${DANS_BANQUE_LES_RAPPROCHES}`,
      })
    }
    // Un poste qu'aucune case ne porte : son montant est compté, et n'apparaît nulle part sur le formulaire — la 2035
    // validée serait fausse de ce montant, et ses totaux aussi. Une recette sous un libellé de dépense (ou l'inverse) en
    // est : la case de ce libellé la refuse, et la ligne se corrige par le poste de sa catégorie, ou en changeant de
    // catégorie la pièce rangée à contresens.
    bloque({
      id: 'postes-sans-case', nb: valeursDesCases(d.declaration, saisies2035).postesSansCase.length, cible: 'cloture',
      message: "poste[s] de la 2035 qu'aucune case du formulaire ne porte — [son|leur] montant n'y paraîtrait pas : donner à [sa|leur] catégorie un poste du formulaire, ou changer de catégorie une pièce rangée à contresens (carte « Postes sans case du formulaire » ci-dessus).",
    })
    // Le formulaire n'admet pas de montant négatif : une case que des avoirs ou des remboursements font passer sous zéro
    // ne se dépose pas telle quelle.
    bloque({
      id: 'cases-negatives', nb: casesNegatives(d.declaration).length, cible: 'cloture',
      message: "case[s] négative[s] de la 2035 — des avoirs ou des remboursements y dépassent ce que la case compte, et le formulaire n'admet pas de montant négatif : arbitrer [sa|leur] place avant la validation (carte « Case négative » ci-dessus).",
    })
    // Une case « dont » ne dépasse pas sa porteuse : BT + BZ + BU ne passent pas BK. Le moteur remplit ces cases d'une part de
    // leur porteuse, mais un remboursement de cotisations classé dans une catégorie de charge (au lieu d'une échéance négative
    // de l'onglet Cotisations) fait baisser BK sans toucher BT : la 2035 figée porterait un « dont » plus fort que son total.
    // Le MÊME calcul que la carte « Cases « dont » incohérentes » de Clôture (`incoherencesDesCases`), sur l'exercice validé.
    bloque({
      id: 'cases-dont-incoherentes', nb: incoherencesDesCases(valeursDesCases(d.declaration, saisies2035).valeurs).length, cible: 'cloture',
      message: "case[s] « dont » supérieure[s] à [sa|leur] case porteuse — le plus souvent un remboursement de cotisations classé en charge : le saisir en échéance négative dans l'onglet Cotisations avant la validation (carte « Cases « dont » incohérentes » ci-dessus).",
    })
    // LES COTISATIONS FACULTATIVES AU-DELÀ DES PLAFONDS DE L'ARTICLE 154 BIS, II DU CGI (MADELIN-Q2 (A), 02/12/2026 ;
    // lib/plafondDesFacultatives.ts) : BZ + BU comparés à la somme des trois plafonds, sur le bénéfice d'avant elles. Une
    // attention, jamais un refus — les revenus exonérés qui relèvent le plafond ne sont pas connus ici ; muette sans PASS connu.
    const facultatives = depassementDesFacultatives(d.annee, valeursDesCases(d.declaration, saisies2035).valeurs)
    if (facultatives !== null) {
      prealables.push({
        id: 'cotisations-facultatives-au-dela-du-plafond', nb: null, cible: 'cloture', bloquant: false,
        message: messageDuDepassementDesFacultatives(facultatives),
      })
    }
    // Le barème kilométrique et les frais au réel du véhicule dans la même case BJ : la même dépense deux fois.
    bloque({
      id: 'frais-vehicule-en-double', nb: doublonFraisVehicules(d.declaration)?.postes.length ?? 0, cible: 'cloture',
      message: "poste[s] de frais de véhicule au réel à côté du barème kilométrique : la même dépense compterait deux fois en case BJ. Retirer l'un ou l'autre avant la validation (carte « Frais de véhicule comptés deux fois » ci-dessus).",
    })
    // LES VÉHICULES AUX FRAIS RÉELS (conception 65, § 8) : un véhicule de l'exercice que le calcul refuse, ou dont une part reste à
    // saisir, tait la réintégration ENTIÈRE de CC (`reintegrationDeCC`, VEH2035-Q2) — la 2035 validée déduirait la dotation d'une
    // berline au-delà du plafond. Le même calcul que la 2035 (`reintegrationsDesVehicules`, posé par le moteur sur des véhicules
    // lus) ; les véhicules absents (le drapeau `VEHICULES_AU_REEL_PREVUS` baissé) n'en portent aucun : rien, la liste d'hier.
    const vehiculesARevoir = vehiculesAReprendre(d.declaration.reintegrationsDesVehicules)
    bloque({
      id: 'vehicules-au-reel-a-reprendre', nb: vehiculesARevoir.length, cible: 'informations',
      message: MESSAGE_DES_VEHICULES_A_REPRENDRE, detail: detailDesVehiculesAReprendre(vehiculesARevoir),
    })
    // LES PARTS PROFESSIONNELLES DES BIENS À USAGE MIXTE (conception 71, § 7 ; MIXTE3) : une part de l'exercice que le calcul refuse
    // (le bien hors du registre, un bien suivi aux frais réels comme véhicule, deux parts d'une année) tait la réintégration ENTIÈRE
    // des biens mixtes dans CC (`reintegrationDesBiensMixtesDeCC`) — la 2035 validée déduirait en silence la part personnelle de
    // leurs dotations. Le même calcul que la 2035 (`reintegrationsDesBiensMixtes`, posé par le moteur sur des parts lues) ; les
    // parts absentes (le drapeau `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` baissé) n'en portent aucune : rien, la liste d'hier. Des
    // parts illisibles ne laissent pas calculer la 2035 (`lecture-partielle`).
    const partsDesBiensARevoir = partsDesBiensAReprendre(d.declaration.reintegrationsDesBiensMixtes)
    bloque({
      id: 'parts-des-biens-a-reprendre', nb: partsDesBiensARevoir.length, cible: 'immobilisations',
      message: MESSAGE_DES_PARTS_DES_BIENS_A_REPRENDRE, detail: detailDesPartsDesBiensAReprendre(partsDesBiensARevoir),
    })
    // LES SORTIES DU REGISTRE À REPRENDRE (conception 63, § 10) : une sortie de l'exercice que le module refuse tait CB et CK pour
    // tout l'exercice ; une exonération de l'article 151 septies gardée que l'exercice ne propose plus serait déduite en CL dont CQ
    // et figée avec la 2035. Le même calcul que la 2035 (`plusEtMoinsValues`, posé par le moteur sur des sorties lues) ; les sorties
    // absentes (le drapeau `SORTIE_D_IMMOBILISATION_PREVUE` baissé) n'en portent aucune : rien, la liste d'hier. Des conditions
    // nulles (pas revenues) suspendent déjà la validation (`lecture-partielle`) : les refus seuls se disent alors.
    const sortiesARevoir = sortiesAReprendre(d.declaration.plusEtMoinsValues, d.conditionsDesSorties ?? CONDITIONS_DES_SORTIES_SANS_OBJET)
    bloque({
      id: 'sorties-a-reprendre', nb: sortiesARevoir.length, cible: 'immobilisations',
      message: MESSAGE_DES_SORTIES_A_REPRENDRE, detail: detailDesSortiesAReprendre(sortiesARevoir),
    })
    // L'EXONÉRATION DE L'ARTICLE 151 SEPTIES PROPOSÉE MAIS NON RETENUE (SORTIE2Q1-Q2 (A)) : un avertissement, jamais un refus — elle
    // s'applique de plein droit, mais le cabinet peut l'écarter (des conditions que l'application ne juge pas).
    const nonRetenues = exonerationsNonRetenues(d.declaration.plusEtMoinsValues, d.conditionsDesSorties ?? CONDITIONS_DES_SORTIES_SANS_OBJET)
    if (nonRetenues.length > 0) {
      prealables.push({
        id: 'exonerations-non-retenues', nb: nonRetenues.length, cible: 'immobilisations', bloquant: false,
        message: MESSAGE_DES_EXONERATIONS_NON_RETENUES, detail: detailDesSortiesAReprendre(nonRetenues),
      })
    }
  }

  // ── Les anomalies du brouillon, ramenées à l'exercice — les points en erreur de la Checklist. ───────────
  const ouvertureDate = ouverture
  const acquisitions = acquisitionsDesBiens(d.immobilisations, d.natures, ouvertureDate)
  // LE BIEN REPRIS PAYÉ APRÈS L'OUVERTURE (relecture adverse de la préparée 75 ; lib/biensReprisPayesApresLOuverture.ts) : sa
  // facture n'écrit rien, donc le mouvement rapproché d'elle n'a pas d'écriture de banque, et aucun préalable ne nommait la pièce
  // (`banque-au-releve` dit l'écart sans sa cause). Un avertissement : le remède dépend du cas, et l'un d'eux attend le cabinet
  // (BIENREPRIS-Q1).
  const biensReprisPayes = biensReprisPayesApresLOuverture({ lignes: d.lignes, immobilisations: d.immobilisations, ouverture: ouvertureDate, annee: d.annee })
  // BIENREPRIS-Q1 (C) : retenu quand le geste qui écrit le paiement de la dette reprise s'offre (drapeau levé, la balance reprise
  // portant la dette au compte du rôle) et que cette écriture manque ; averti sinon — retenir avant le geste enfermerait le
  // dossier (lib/biensReprisPayesApresLOuverture.ts, `jugerLesBiensReprisPayes`).
  const banquesDesBiensRepris = banquesDuDossier(d.comptesBancaires, d.modele.plan)
  const biensRepris = jugerLesBiensReprisPayes({
    cas: biensReprisPayes, ecritures: d.ecritures, aNouveaux: d.aNouveaux, dette: d.modele.plan.fournisseurs_immobilisations,
    banqueDe: (m) => {
      const duMouvement = planDuMouvement(d.modele.plan, m, banquesDesBiensRepris)
      return 'refus' in duMouvement ? null : duMouvement.plan.banque
    },
    paiementPrevu: PAIEMENT_DE_LA_DETTE_REPRISE_PREVU,
  })
  bloque({
    id: 'biens-repris-payes-apres-l-ouverture-retenus', nb: biensRepris.retenus.length, cible: 'banque',
    message: MESSAGE_DES_BIENS_REPRIS_PAYES_RETENUS,
    detail: biensRepris.retenus.length > 0 ? detailDesBiensReprisPayesApresLOuverture(biensRepris.retenus) : undefined,
  })
  // La borne du geste rejugée au 31 décembre (la troisième phrase du filet de la 131 ; la relecture adverse du 25/12/2026) : la
  // balance reprise baissée après un paiement, ou vidée de sa dette, et la base refuserait la validation que l'écran offrait. Le
  // brouillon et les à-nouveaux lus sont ceux du dossier entier, comme la base les somme.
  if (PAIEMENT_DE_LA_DETTE_REPRISE_PREVU) {
    const horsDeLaDette = paiementsHorsDeLaDetteReprise({
      ecritures: d.ecritures, aNouveaux: d.aNouveaux, piecesReprises: piecesDesBiensRepris(d.immobilisations, ouvertureDate),
      dette: d.modele.plan.fournisseurs_immobilisations, ouverture: ouvertureDate, fin: `${d.annee}-12-31`,
    })
    if (horsDeLaDette !== null) {
      bloque({
        id: 'paiements-hors-de-la-dette-reprise', nb: null, cible: 'banque',
        message: messageDesPaiementsHorsDeLaDetteReprise({ annee: d.annee, dette: d.modele.plan.fournisseurs_immobilisations, ...horsDeLaDette }),
      })
    }
  }
  if (biensRepris.avertis.length > 0) {
    prealables.push({
      id: 'biens-repris-payes-apres-l-ouverture', nb: biensRepris.avertis.length, cible: 'banque', bloquant: false,
      message: PAIEMENT_DE_LA_DETTE_REPRISE_PREVU
        ? messageDesBiensReprisSansDette(d.modele.plan.fournisseurs_immobilisations)
        : MESSAGE_DES_BIENS_REPRIS_PAYES_APRES_L_OUVERTURE,
      detail: detailDesBiensReprisPayesApresLOuverture(biensRepris.avertis),
    })
  }
  const pieceIdsImmobilisees = new Set(acquisitions.keys())
  const ecrituresParPiece = new Map<string, EcritureBrouillon[]>()
  for (const e of d.ecritures) if (e.piece_id) ecrituresParPiece.set(e.piece_id, [...(ecrituresParPiece.get(e.piece_id) ?? []), e])
  // Une pièce concerne l'exercice si l'une de ses écritures y est datée, ou si l'une de celles qu'elle doit
  // produire y tombera.
  const pieceDeLExercice = (p: Piece) =>
    (ecrituresParPiece.get(p.id) ?? []).some((e) => dansLExercice(e.date))
    || datesDesEcrituresAttendues(p, paiements, d.modele, piecesCitees).some(dansLExercice)
  const mouvementDeLExercice = (l: { date: string }) => dansLExercice(l.date)

  // Ce que les exercices déjà validés ont figé ne se compare plus (lib/validationExercice.ts) : une pièce payée dans
  // l'exercice à valider mais facturée dans le précédent n'est jugée que sur sa part encore ouverte.
  const frontiere = frontiereDeValidation(d.anneesValidees)
  // Ni l'écriture, ni la catégorie, ni la conversion, ni la TVA, ni le paiement de l'exemplaire d'une facture source (étape
  // VF6a) : sa facture compte la vente. Son écriture déjà passée, elle, est sans objet — et refusée comme telle.
  // La pièce citée par une facture reprise (A8c4) : la cible de la génération, marquée comme l'onglet Écritures la marque.
  const aComptabiliser = marquerLesPiecesCitees(
    piecesAComptabiliser([...d.piecesValidees], [...d.categories], acquisitions, sources), piecesCitees,
  )
  const validesQuiComptent = horsDesExemplairesDesSources(d.piecesValidees, sources)
  // La banque de chaque mouvement (MCB5) : les détecteurs recomposent l'écriture attendue au 512 de son compte bancaire, et la
  // contrepartie d'une pièce s'attend au 512 du compte de son mouvement ; des comptes lus en partie suspendent déjà la
  // validation.
  const banques = banquesDuDossier(d.comptesBancaires, d.modele.plan)
  // La part personnelle des pièces (conception 64, § 8, point 3) : l'écriture attendue d'une pièce qui en porte une est partagée.
  // Nulle — le drapeau levé, des pièces lues sans la colonne —, aucune écriture ne se juge : le préalable des écritures à
  // régénérer le dit, et retient la validation (Clôture la retient déjà sur le même motif).
  const partsDesPieces = partsPersonnellesPourLesMoteurs(d.piecesValidees)
  const { piecesDesynchronisees } = partsDesPieces === null ? { piecesDesynchronisees: [] } : analyserEcritures(
    [...d.ecritures], aComptabiliser, d.assujettiTva, paiements, d.modele, frontiere, exemplairesDesSources(d.piecesValidees, sources),
    banques, partsDesPieces,
  )
  // UNE PIÈCE QUI ATTEND SON PAIEMENT (DEMO2-Q4 (A) ; `attendSonPaiement`, lib/ecritures.ts) ne s'écrit pas : « Générer » ne
  // l'écrit plus, et la dire « à générer » enverrait au bouton pour rien. Elle RETIENT la validation, comme sa charge seule la
  // retenait hier, déséquilibrée : validée ainsi, elle se figerait, son paiement de janvier ne la trouverait plus
  // (`piecesFigeesHorsRapprochement`) et une règle compterait la dépense une seconde fois l'année suivante. La base ne la
  // retient pas d'elle-même (`valider_exercice` ne lit pas les pièces sans écriture : la question GEN-Q1).
  const sansEcriture = aComptabiliser.filter(({ piece }) => !ecrituresParPiece.has(piece.id) && pieceDeLExercice(piece))
  const attendLeur = ({ piece, ...cible }: PieceAComptabiliser) => attendSonPaiement(piece, cible, paiements.get(piece.id) ?? [], d.modele)
  bloque({
    id: 'ecritures-a-generer', cible: 'ecritures', nb: sansEcriture.filter((x) => !attendLeur(x)).length,
    message: "pièce[s] validée[s] de l'exercice sans écriture : générer [ses|leurs] écritures avant la validation.",
  })
  bloque({
    id: 'pieces-en-attente-de-paiement', cible: 'banque', nb: sansEcriture.filter(attendLeur).length,
    message: "pièce[s] validée[s] de l'exercice qu'aucun paiement ne règle — en trésorerie, rien ne s'écrit pour [elle|elles] avant [son|leur] paiement : rapprocher [son|leur] paiement dans Banque (le relevé de janvier, pour une facture réglée après le 31 décembre) ou [la|les] régler par la caisse, puis générer [ses|leurs] écritures.",
  })
  bloque(partsDesPieces === null
    ? { id: 'desynchronisees', nb: null, cible: 'ecritures', message: MOTIF_DES_PARTS_PERSONNELLES }
    : {
      id: 'desynchronisees', nb: piecesDesynchronisees.filter(pieceDeLExercice).length, cible: 'ecritures',
      message: "écriture[s] à régénérer (pièce modifiée depuis) : [la|les] régénérer avant la validation.",
    })
  bloque({
    id: 'ecritures-sans-objet', cible: 'ecritures',
    nb: ecrituresSansObjet([...d.ecritures], [...d.piecesValidees], [...d.categories], acquisitions, frontiere, d.modele.plan, sources)
      .filter((s) => (ecrituresParPiece.get(s.piece.id) ?? []).some((e) => dansLExercice(e.date))).length,
    message: "écriture[s] que la pièce ne justifie plus : retirer l'écriture ou corriger la pièce.",
  })
  bloque({
    id: 'sans-categorie', nb: piecesValideesSansCategorie([...d.piecesValidees], pieceIdsImmobilisees, sources).filter(pieceDeLExercice).length, cible: 'pieces',
    message: "pièce[s] validée[s] de l'exercice sans catégorie — invisible[s] en comptabilité : [la|les] catégoriser.",
  })
  // VALID-RAPP-Q4 (A), réponse du cabinet du 25/12/2026 : en engagement, la pièce validée de l'exercice dont la catégorie est sans
  // compte n'écrit pas sa charge — retenue, aux mots du point « comptes-manquants » de la Vue d'ensemble (lib/controles.ts). Une
  // règle d'écran : la base ne lit pas les catégories des pièces. En trésorerie, rien ne change.
  if (d.modele.mode === 'engagement') {
    const sansCompte = piecesValideesSansCompte([...d.piecesValidees], d.categories, pieceIdsImmobilisees, sources).filter(pieceDeLExercice)
    const libelles = [...new Set(sansCompte.flatMap((p) => d.categories.filter((c) => c.id === p.categorie_id).map((c) => c.libelle)))]
    bloque({
      id: 'comptes-manquants-retenus', nb: sansCompte.length, cible: 'ecritures',
      message: "pièce[s] validée[s] de l'exercice dont la catégorie est sans compte comptable — invisible[s] en comptabilité d'engagement : compléter le compte comptable de [sa|leur] catégorie avant la validation.",
      detail: sansCompte.length > 0 ? `Catégorie${libelles.length > 1 ? 's' : ''} sans compte : ${libelles.map((n) => `« ${n} »`).join(', ')}.` : undefined,
    })
  }
  bloque({
    id: 'devise-non-convertie', nb: piecesDeviseNonConvertie([...d.piecesValidees], sources).filter(pieceDeLExercice).length, cible: 'pieces',
    message: "pièce[s] en devise étrangère non convertie[s] en euros : [la|les] convertir.",
  })
  bloque({
    id: 'tva-impossible', nb: piecesTvaImpossible(validesQuiComptent).filter((t) => pieceDeLExercice(t.piece)).length, cible: 'pieces',
    message: "pièce[s] dont la TVA est arithmétiquement impossible : corriger [ses|leurs] montants.",
  })
  // LE MOIS D'ABONNEMENT EN DOUBLE (MVPD7-Q5, D6 de la relecture du 03/11/2026, sur la recommandation) : un AVERTISSEMENT. Le
  // contrôle est une heuristique — deux pièces d'un même fournisseur dans un mois, aucune dans un mois voisin —, et une facture
  // datée du dernier jour du mois d'avant le déclenche à juste titre comme à tort : bloquant, il n'avait d'autre issue que de
  // fausser la date d'une pièce. Le cabinet regarde les deux pièces ; la validation ne s'en empêche plus. La Checklist le dit
  // en attention, de même.
  const moisEnDouble = moisEnDoubleSurAbonnement([...d.piecesValidees, ...d.piecesAValider])
    .filter((m) => anneeDe(`${m.mois}-01`) === d.annee || anneeDe(`${m.moisProbable}-01`) === d.annee)
  if (moisEnDouble.length > 0) {
    prealables.push({
      id: 'mois-en-double', nb: moisEnDouble.length, cible: 'pieces', bloquant: false,
      message: "mois d'abonnement en double, avec un mois voisin vide — une pièce mal datée, ou en double : regarder ces pièces avant de valider. Une fois l'exercice validé, leur date et leur montant ne se corrigeront plus.",
    })
  }
  // LE DOUBLON PROBABLE (relecture du 04/11/2026, D1 ; PIECES-Q2, sur la recommandation ; lib/doublonsProbables.ts) : un
  // AVERTISSEMENT, jamais un refus — deux achats identiques existent, et seul le cabinet sait si la seconde pièce est la même.
  // Mais une fois l'exercice validé, la pièce en trop ne se supprime plus et sa charge reste comptée deux fois dans la 2035 :
  // c'est donc ici, avant le clic, qu'il se regarde. De l'exercice quand l'une des deux pièces l'est, comme les doublons de
  // texte ; les paiements de la validation décident de ce qui est réglé.
  const doublonsDeLExercice = doublonsProbables([...d.piecesValidees, ...d.piecesAValider], d.assujettiTva, piecesRegleesPourLesDoublons(paiements))
    .paires.filter((p) => [p.a, p.b].some((x) => dansLExercice(x.date_piece) || pieceDeLExercice(x)))
  if (doublonsDeLExercice.length > 0) {
    prealables.push({
      id: 'doublons-probables', nb: doublonsDeLExercice.length, cible: 'pieces', bloquant: false,
      message: 'paire[s] de pièces de dépense au même montant, du même fournisseur, à sept jours au plus — le même achat entré '
        + 'deux fois ? Si c’est le cas, supprimer la pièce en trop avant de valider : après, elle ne se supprimera plus et sa '
        + 'charge restera comptée deux fois.',
      detail: detailDesDoublonsProbables(doublonsDeLExercice),
    })
  }
  // LA PIÈCE SANS EMPREINTE DE FICHIER (INAL12-Q2, réponse du cabinet du 11/11/2026 : « la signaler » ; lib/empreinteDeDepot.ts) :
  // déposée avant que l'application calcule l'empreinte de son fichier, elle se valide comme une autre, mais la forme 2 de
  // l'empreinte de l'exercice ne scellera pas son fichier, et le paquet d'archive la marquera « non vérifiée » (INAL3-Q1). Un
  // AVERTISSEMENT, jamais un refus : rien ne se corrige ici, le cabinet le sait avant le clic. Les pièces validées de
  // l'exercice, celles que ses écritures citeront.
  const sansEmpreinte = d.piecesValidees.filter((p) => sansEmpreinteDeDepot(p) && pieceDeLExercice(p))
  if (sansEmpreinte.length > 0) {
    prealables.push({
      id: 'pieces-sans-empreinte', nb: sansEmpreinte.length, cible: 'pieces', bloquant: false, message: MESSAGE_PIECES_SANS_EMPREINTE,
    })
  }
  // UN COMPTE, UN SEUL POSTE DE LA 2035 (L1-Q1 (A), réponse du cabinet du 18/11/2026 ; lib/unCompteUnPoste.ts) : le point
  // `comptes-sur-plusieurs-postes` de la Vue d'ensemble, ramené à l'exercice par le même module. Un AVERTISSEMENT, jamais un
  // refus : le cabinet sait seul si deux postes sur un compte sont voulus ; mais le FEC part avec la validation, et le logiciel
  // de l'expert-comptable range chaque compte sur une seule ligne. Les pièces des deux piles (une pièce à valider retient déjà
  // la validation, ses écritures peuvent exister) ; la caisse lue en entier seulement — absente, aucune opération. Une lecture
  // partielle a suspendu la validation plus haut : l'avertissement ne se dit que sur tout le dossier.
  const comptesMultiPostes = comptesSurPlusieursPostesDeLExercice({
    ecritures: d.ecritures, categories: d.categories, pieces: [...d.piecesValidees, ...d.piecesAValider], mouvements: d.lignes,
    ventilations: d.ventilations, operationsDeCaisse: operationsDe(d.operationsDeCaisse), ecrituresLibres: d.ecrituresLibres,
    plan: d.modele.plan,
  }, d.annee)
  if (comptesMultiPostes.length > 0) {
    prealables.push({
      id: 'comptes-sur-plusieurs-postes', nb: comptesMultiPostes.length, cible: 'cloture', bloquant: false,
      message: AVERTISSEMENT_COMPTES_SUR_PLUSIEURS_POSTES, detail: detailDesComptesSurPlusieursPostes(comptesMultiPostes),
    })
  }
  // LE JUSTIFICATIF D'UNE NOTE DE FRAIS À RANGER (L3-Q3 (A)) : le point de la Vue d'ensemble, par le même calcul que la section
  // des notes de frais. Un avertissement, jamais un refus ; muet sur une lecture partielle des notes ou de leurs justificatifs. Le
  // dossier entier, comme la Vue d'ensemble : la pièce se reprend dans sa fiche, et une pièce d'un autre exercice se dit aussi.
  const justificatifsDeNotesARanger = justificatifsARanger(d.notesDeFrais, d.modele.mode)
  if (justificatifsDeNotesARanger.length > 0) {
    prealables.push({
      id: 'justificatifs-de-notes-a-ranger', nb: justificatifsDeNotesARanger.length, cible: 'pieces', bloquant: false,
      message: AVERTISSEMENT_JUSTIFICATIFS_A_RANGER, detail: detailDesJustificatifsARanger(justificatifsDeNotesARanger),
    })
  }
  // LA FACTURE DITE DÉJÀ PAYÉE SANS SON PAIEMENT AU REGISTRE (MANQ2Q1-Q5 (A)) : le point de la Vue d'ensemble, par le même calcul
  // (la pastille de l'onglet Factures). Un avertissement, jamais un refus ; muet sur une lecture partielle. Le dossier entier après
  // le dernier exercice validé, comme la Vue d'ensemble : le paiement s'enregistre dans l'onglet Factures.
  const dejaPayeesARegistrer = dejaPayeesSansEncaissement(d.facturesDejaPayees, d.anneesValidees)
  if (dejaPayeesARegistrer.length > 0) {
    prealables.push({
      id: 'factures-deja-payees-sans-encaissement', nb: dejaPayeesARegistrer.length, cible: 'factures', bloquant: false,
      message: AVERTISSEMENT_DEJA_PAYEES_SANS_ENCAISSEMENT, detail: detailDesDejaPayeesSansEncaissement(dejaPayeesARegistrer),
    })
  }
  if (d.doublonsTexte === null) {
    prealables.push({
      id: 'doublons-inconnus', nb: null, cible: 'pieces', bloquant: true,
      message: "Les doublons de contenu n'ont pas pu être vérifiés : réessayer avant la validation.",
    })
  } else {
    const piecesDuDossier = new Map([...d.piecesValidees, ...d.piecesAValider].map((p) => [p.id, p]))
    bloque({
      id: 'doublon-texte', cible: 'pieces',
      nb: d.doublonsTexte.filter((g) => g.pieceIds.some((id) => {
        const p = piecesDuDossier.get(id)
        return !!p && (dansLExercice(p.date_piece) || pieceDeLExercice(p))
      })).length,
      message: "pièce[s] déposée[s] plusieurs fois sous des fichiers différents : retirer le doublon.",
    })
  }
  // LA MÊME VENTE PORTÉE PAR PLUSIEURS PIÈCES (ligne 28.6) : sur les deux piles, comme la Checklist ; de l'exercice
  // quand l'une de ses pièces l'est. En trésorerie, la pièce restée sans paiement serait aussi refusée par ses écritures ;
  // en engagement, chacune s'écrit à sa date, équilibrée, et rien d'autre ne la voit. PAR RÉGIME (étape VF6e), comme la
  // Checklist : une facture source compte sa vente elle-même, et c'est une pièce VALIDÉE qui n'est pas son exemplaire qui la
  // compte une seconde fois ; deux exemplaires désignés d'une facture source ne comptent ni l'un ni l'autre.
  const piecesDesDeuxPiles = new Map([...d.piecesValidees, ...d.piecesAValider].map((p) => [p.id, p]))
  bloque({
    id: 'ventes-en-double', cible: 'pieces',
    nb: ventesEnDouble(
      d.facturesEmises, jumellesDuDossier(d.facturesEmises, d.transmissions, [...piecesDesDeuxPiles.values()]), sources,
      [...piecesDesDeuxPiles.values()],
    )
      .filter((v) => v.pieceIds.some((id) => {
        const p = piecesDesDeuxPiles.get(id)
        return !!p && (dansLExercice(p.date_piece) || pieceDeLExercice(p))
      })).length,
    message: "vente[s] portée[s] par plusieurs pièces — la même facture émise comptée plusieurs fois : n'en garder qu'une.",
  })
  if (d.controlesReleves === null) {
    prealables.push({
      id: 'releves-inconnus', nb: null, cible: 'banque', bloquant: true,
      message: "Le contrôle des relevés bancaires n'a pas pu être lu : réessayer avant la validation.",
    })
  } else {
    // Un relevé sans période connue peut couvrir l'exercice : il compte.
    bloque({
      id: 'releve-incoherent', cible: 'banque',
      nb: d.controlesReleves.filter((r) => !r.coherent
        && (r.periode_debut === null || r.periode_fin === null || (r.periode_debut <= fin && r.periode_fin >= debut))).length,
      message: "relevé[s] bancaire[s] de l'exercice qui ne [boucle|bouclent] pas — des mouvements manquent : [le|les] compléter.",
    })
    // ET CELUI QUI A CESSÉ DE BOUCLER DEPUIS SON IMPORT (VALID-RELEVE-Q1, tranchée le 19/12/2026 : « Bloquer la validation, comme un
    // relevé qui ne boucle pas à l'import » ; lib/relevesQuiNeTiennentPlus.ts) : un relevé contrôlé dont un mouvement de sa période a
    // été ajouté, retiré ou changé, et dont un jour qu'il couvrirait est de l'exercice. Derrière `RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU`,
    // levé le 25/12/2026 sur VALID-RELEVE-Q2 (A) (le remède de REL-BQ1-Q10 laisse des impasses, lib/relevesQuiNeTiennentPlus.ts) :
    // baissé, rien ne change. Muet sur une part qu'il manque de quoi relire ; une lecture partielle a déjà retenu plus haut. Rien en base : règle d'écran (refusDeLaValidation.test.ts).
    // VALID-RELEVE-Q2 (A), préparée le 24/12/2026 sous le même drapeau, tranchée le 25/12/2026 (lib/relevesRetenusParLeRemede.ts) : ne retient que le relevé
    // dont la carte « Un relevé ne tient plus depuis son import » offre un retrait, par le calcul de la carte (`mouvementsEnTrop`) sur
    // les mêmes entrées — le relevé du dossier, ses contrôles, la frontière, ce qui cite les mouvements ; les autres se disent en
    // avertissement, avec la raison de la carte.
    const quiNeTiennentPlus = !RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU || !COUVERTURE_RELUE_PREVUE ? []
      : relevesQuiRetiennentLaValidation(partsDuReleve.map((p) => ({ nom: p.nom, lignes: p.lignes, controles: p.controles })), d.annee) ?? []
    const jugements = quiNeTiennentPlus.length === 0 ? [] : jugerParLeRemede(quiNeTiennentPlus, {
      lignes: d.lignes, controles: d.controlesReleves, frontiere: frontiereDeValidation(d.anneesValidees), citations: d.citationsDuRemede,
    })
    const retenus = jugements.filter((j) => j.etat !== 'sans_geste')
    const sansGeste = jugements.filter((j) => j.etat === 'sans_geste')
    bloque({
      id: 'releves-qui-ne-tiennent-plus-retenus', cible: 'banque', nb: retenus.length,
      message: MESSAGE_DES_RELEVES_QUI_NE_TIENNENT_PLUS,
      detail: retenus.length > 0
        ? detailDuPrealable(retenus.map((j) => ({ ...j.remede.releve, jugement: j })), (r) => complementDuReleveRetenu(r.jugement))
        : undefined,
    })
    if (sansGeste.length > 0) {
      prealables.push({
        id: 'releves-qui-ne-tiennent-plus-sans-geste', nb: sansGeste.length, cible: 'banque', bloquant: false,
        message: MESSAGE_DES_RELEVES_SANS_GESTE, detail: detailDesRelevesSansGeste(sansGeste),
      })
    }
  }

  const affectes = mouvementsAffectes(d.lignes, d.categories, d.assujettiTva)
  bloque({
    id: 'affectes-perimes', nb: mouvementsAffectesDesynchronises(d.ecritures, affectes, frontiere, d.modele.plan, banques).filter((a) => mouvementDeLExercice(a.ligne)).length, cible: 'ecritures',
    message: "mouvement[s] affecté[s] dont l'écriture ne suit plus la catégorie : [le|les] réaffecter.",
  })
  bloque({
    id: 'recettes-affectees-assujetti', cible: 'banque',
    nb: recettesAffecteesSansTaux(affectes, d.assujettiTva, frontiere).filter((a) => mouvementDeLExercice(a.ligne)).length
      + recettesVentileesSansTaux(partsDesVentilations(d.lignes, d.ventilations, d.categories, d.assujettiTva), d.assujettiTva, frontiere)
        .filter(mouvementDeLExercice).length,
    message: "encaissement[s] affecté[s] ou ventilé[s] en recette sans taux de TVA, sur un dossier assujetti : choisir [son|leur] taux.",
  })
  bloque({
    id: 'ventiles-perimes', cible: 'ecritures',
    nb: mouvementsVentilesDesynchronises(d.ecritures, d.lignes, d.ventilations, d.categories, d.modele, d.assujettiTva, frontiere, banques).filter(mouvementDeLExercice).length,
    message: "mouvement[s] ventilé[s] dont l'écriture ne suit plus les parts : [le|les] réécrire.",
  })
  bloque({
    id: 'ventilations-incoherentes', nb: ventilationsIncoherentes(d.lignes, d.ventilations).filter((v) => mouvementDeLExercice(v.ligne)).length, cible: 'banque',
    message: "mouvement[s] ventilé[s] dont les parts ne font plus le mouvement : modifier ou annuler ces ventilations.",
  })
  bloque({
    id: 'comptes-de-bilan-perimes', nb: mouvementsSurUnCompteDeBilanDesynchronises(d.ecritures, d.lignes, frontiere, d.modele.plan, banques).filter(mouvementDeLExercice).length,
    cible: 'ecritures',
    message: "mouvement[s] écrit[s] sur un compte de bilan dont l'écriture ne suit plus le compte : [le|les] réécrire.",
  })
  // LA TVA LIQUIDÉE (lib/liquidationTva.ts) : la liquidation d'une déclaration s'écrit avec elle, son paiement et son
  // remboursement avec leur rapprochement — la base les écrit ensemble. Une écriture qui ne suit plus (défensif) se refuse
  // comme toute écriture en anomalie : validée, elle le resterait. La liquidation compte dans l'exercice où finit sa
  // période, le paiement dans celui de son mouvement.
  bloque({
    id: 'liquidations-tva-perimees', cible: 'ecritures',
    nb: liquidationsDesynchronisees(d.ecritures, d.declarationsTva.filter((x) => dansLExercice(x.periode_fin)), frontiere, d.modele.plan).length,
    message: "déclaration[s] de TVA de l'exercice dont l'écriture de liquidation manque ou ne suit plus la déclaration : la réécrire.",
  })
  bloque({
    id: 'paiements-tva-perimes', cible: 'ecritures',
    nb: paiementsTvaDesynchronises(d.ecritures, d.lignes, frontiere, d.modele.plan, banques).filter(mouvementDeLExercice).length,
    message: "paiement[s] ou remboursement[s] de TVA dont l'écriture ne suit plus le mouvement : [le|les] réécrire.",
  })
  bloque({
    id: 'virements-sans-ecriture', nb: virementsPersonnelsAEcrire(d.ecritures, d.lignes, d.modele, frontiere, banques).filter(mouvementDeLExercice).length, cible: 'virements',
    message: "virement[s] personnel[s] sans écriture — absent[s] du FEC : [l'écrire|les écrire].",
  })
  bloque({
    id: 'echeances-emprunt-perimees', nb: echeancesDesynchronisees(d.ecritures, d.lignes, d.modele.plan, banques).filter(mouvementDeLExercice).length, cible: 'banque',
    message: "échéance[s] d'emprunt dont l'écriture ne suit plus le découpage : [la|les] rapprocher de nouveau.",
  })
  // L'écriture d'une échéance rapprochée se juge avec l'exercice de son mouvement, et, drapeau levé, aussi avec celui où une
  // ligne propre du mouvement est datée — comme le filet de la base (`jugeeDansLExercice`, lib/cotisationRapprochee.ts).
  const cotisationDeLExercice = jugeeDansLExercice(d.ecritures, dansLExercice)
  bloque({
    id: 'cotisations-sans-ecriture', nb: cotisationsAEcrire(d.ecritures, d.lignes, d.cotisations, d.modele.mode, frontiere, d.modele.plan, banques).filter((c) => cotisationDeLExercice(c.ligne)).length,
    cible: 'cotisations',
    message: "échéance[s] de cotisation payée[s] dont l'écriture manque ou n'est plus à jour : [l'écrire|les écrire].",
  })
  // UN PRÉLÈVEMENT DE COTISATIONS CLASSÉ PAR UNE CATÉGORIE AU POSTE DES ÉCHÉANCES (COT-Q2, en erreur ;
  // lib/cotisationsClasseesParCategorie.ts) : la 2035 le compte en BK pour son montant entier, sa CSG-CRDS comprise, et la
  // part non déductible serait déduite sur la 2035 validée. En trésorerie seulement, où la 2035 se produit — en engagement,
  // toute la cotisation va au 646000 et la liasse réintègre. Le même calcul que le point de la Checklist, à l'exercice.
  if (d.modele.mode === 'tresorerie') {
    const classees = cotisationsClasseesParCategorie(d.lignes, d.categories, d.ventilations, d.assujettiTva, frontiere)
      .filter((c) => mouvementDeLExercice(c.ligne))
    bloque({
      id: 'cotisations-classees-par-categorie', nb: classees.length, cible: 'banque',
      message: "mouvement[s] de cotisations classé[s] par une catégorie au poste « Cotisations sociales personnelles » — la 2035 [le|les] compte en BK CSG-CRDS comprise, sa part non déductible déduite : annuler ce classement dans Banque, puis [le|les] rapprocher d'une échéance de l'onglet Cotisations, où [sa|leur] CSG-CRDS se saisit.",
      detail: classees.length > 0 ? detailDesCotisationsClassees(classees) : undefined,
    })
  }
  bloque({
    id: 'cotisations-rapprochement-refuse', cible: 'banque',
    nb: rapprochementsCotisationRefuses(d.lignes, d.cotisations, d.modele.mode, frontiere).filter((c) => cotisationDeLExercice(c.ligne)).length,
    message: "rapprochement[s] d'une échéance de cotisation qui ne [peut|peuvent] pas s'écrire : [l'annuler|les annuler].",
  })
  // LES PAIEMENTS DEPUIS LE COMPTE PERSONNEL (lib/cotisationPersonnelle.ts) : la base écrit le paiement et son écriture
  // ensemble et fige les montants de l'échéance tant qu'il tient — ce préalable est DÉFENSIF, et il vaut dans les deux
  // modèles : en engagement, aucune concordance ne verrait une écriture qui manque. Un paiement compte dans l'exercice
  // de sa date, celle de son écriture.
  bloque({
    id: 'paiements-personnels-a-reprendre', cible: 'cotisations',
    nb: paiementsPersonnelsAReprendre(d.ecritures, d.cotisations, d.modele, frontiere)
      .filter((p) => dansLExercice(p.cotisation.paiement_personnel_le)).length,
    message: "échéance[s] de cotisation payée[s] depuis le compte personnel dont l'écriture manque, ne suit plus l'échéance ou ne peut pas s'écrire : retirer le paiement, puis le déclarer de nouveau.",
  })
  // ── LA CAISSE (ligne 26.6, étape C3b ; lib/controlesDeLaCaisse.ts ; conception, § 4 et § 5). ─────────────────────────────
  // Trois préalables BLOQUANTS, que la base ne refuse pas — `valider_exercice` fige les écritures de la caisse avec les autres,
  // sans rien savoir d'elle : ce qu'ils signalent, validé, le resterait. Ils regardent l'exercice, hors des exercices figés.
  // La caisse absente (le drapeau baissé) n'a aucune opération : aucun ne se dit, et rien de plus n'est calculé. Ils mènent à
  // l'onglet Caisse (étape C4), qui retire l'opération et la saisit de nouveau, et leur détail nomme chaque opération.
  const operationsDeLaCaisse = operationsDe(d.operationsDeCaisse)
  if (operationsDeLaCaisse.length > 0) {
    const dossierDeLaCaisse = {
      modele: d.modele, assujettiTva: d.assujettiTva, categories: d.categories, ecritures: d.ecritures, frontiere,
      ouvertures: d.aNouveaux, mouvements: d.lignes,
      // Les espèces des factures d'un dossier basculé : le registre et ses factures, sur la lecture même des ventes facturées
      // (lues en entier : `ventesIllisibles` a suspendu tout le reste). Aucune pour un autre dossier : aucune facture source.
      especes: (etatsDesVentes === null ? { etat: 'sans_objet' } : {
        etat: 'lues', encaissements: etatsDesVentes.contexte.encaissements, factures: etatsDesVentes.contexte.factures,
      }) satisfies EspecesDesFactures,
      // Les pièces de vente, des deux piles : l'ensemble du jour d'une recette compte leurs paiements par la caisse (étape C9b).
      piecesDeVente: piecesDeVenteDe([...d.piecesValidees, ...d.piecesAValider]),
    }
    // UNE OPÉRATION DONT L'ÉCRITURE MANQUE OU NE SUIT PLUS SA COMPOSITION — un plan ou un statut de TVA changé depuis la saisie,
    // une restauration : défensif, la base écrivant l'une avec l'autre. Validée, l'écriture fausse le resterait.
    const aReprendre = operationsDeCaisseAReprendre(operationsDeLaCaisse, dossierDeLaCaisse).filter((x) => dansLExercice(x.date))
    bloque({
      id: 'caisse-a-reprendre', nb: aReprendre.length, cible: 'caisse',
      // Depuis C9b, aussi le paiement d'une pièce écrite dont la contrepartie manque ou ne suit plus (le détail le nomme).
      message: PAIEMENT_PAR_LA_CAISSE_EXPORTE
        ? "opération[s] de caisse de l'exercice dont l'écriture manque, ne suit plus l'opération ou ne peut plus s'écrire — un plan ou un statut de TVA changé depuis la saisie : retirer l'opération et la saisir de nouveau avant la validation ; pour le paiement d'une pièce, régénérer les écritures de la pièce."
        : "opération[s] de caisse de l'exercice dont l'écriture manque, ne suit plus l'opération ou ne peut plus s'écrire — un plan ou un statut de TVA changé depuis la saisie : retirer l'opération et la saisir de nouveau avant la validation.",
      detail: aReprendre.length > 0 ? detailDesOperationsAReprendre(aReprendre) : undefined,
    })
    const etatDeLaCaisse = etatDeLaCaisseLue(operationsDeLaCaisse, dossierDeLaCaisse)!
    // UNE CAISSE LUE NÉGATIVE (PCG, art. 1215-53 : son solde est débiteur ou nul) : défensif, la base refusant toute écriture
    // qui la rendrait négative — seule une restauration d'un état fautif la laisserait ainsi. Son premier jour négatif, s'il
    // tombe dans l'exercice ou avant lui sans être figé : validé, il le resterait.
    const negative = caisseNegative(etatDeLaCaisse, frontiere)
    if (negative !== null && negative.jour <= fin) {
      bloque({
        id: 'caisse-negative', nb: null, cible: 'caisse',
        message: `La caisse est négative le ${caisseNegativeDite(negative)} : son solde est débiteur ou nul. Saisir les recettes en espèces qui manquent, ou retirer la sortie d'espèces qui la vide, avant la validation.`,
      })
    }
    // UNE RECETTE DONT LE JOUR A CHANGÉ DEPUIS SA SAISIE (CAISSE-Q2, (A)) : un encaissement en espèces d'une facture, de son
    // jour, enregistré, retiré ou rattaché depuis — son total compte peut-être deux fois les espèces de la facture, ou en
    // oublie. Levé en retirant la recette et en la saisissant de nouveau, sur le jour tel qu'il est.
    const aRevoir = recettesDeCaisseARevoir(operationsDeLaCaisse, etatDeLaCaisse, frontiere).filter((r) => dansLExercice(r.operation.date))
    bloque({
      id: 'recettes-de-caisse-a-revoir', nb: aRevoir.length, cible: 'caisse',
      message: "recette[s] en espèces de l'exercice dont le jour a changé depuis la saisie — un encaissement en espèces d'une facture de ce jour enregistré, retiré ou rattaché depuis : vérifier que [son|leur] total ne compte pas les espèces de la facture, puis [la|les] retirer et [la|les] saisir de nouveau avant la validation.",
      detail: aRevoir.length > 0 ? detailDesRecettesARevoir(aRevoir, etatDeLaCaisse) : undefined,
    })
    // UN PAIEMENT D'UNE PIÈCE QUE SA PIÈCE CONTREDIT DEPUIS (les défauts 2 et 4 de la relecture du 01/11/2026) : un type changé
    // (ses espèces ne vont plus dans le sens de la pièce) ou un montant changé (la pièce à quelques centimes de son total). Son
    // écriture ne s'équilibrerait pas, et la numérotation se refuserait sans dire pourquoi. Le point de la Vue d'ensemble,
    // sous le même identifiant ; aucun le drapeau du paiement baissé.
    const aRetirer = paiementsParLaCaisseARetirer(operationsDeLaCaisse, [...d.piecesValidees, ...d.piecesAValider], paiements, frontiere)
      .filter((x) => dansLExercice(x.paiement.date))
    bloque({
      id: 'caisse-paiements-a-retirer', nb: aRetirer.length, cible: 'caisse',
      // Le remède, selon la migration de C12B-Q1 : retirer puis payer de nouveau, ou corriger d'un seul geste.
      message: `paiement[s] en espèces de l'exercice que [sa|leur] pièce contredit depuis — un type ou un montant changé : son écriture ne s'équilibrerait pas. ${motsDuRemedeSelon(CORRECTION_DU_PAIEMENT_EXPORTEE).prealable}`,
      detail: aRetirer.length > 0 ? detailDesPaiementsARetirer(aRetirer) : undefined,
    })
  }
  bloque({
    id: 'rapproches-sans-objet', nb: mouvementsRapprochesSansObjet([...d.lignes]).filter(mouvementDeLExercice).length, cible: 'banque',
    message: "mouvement[s] bancaire[s] rapproché[s] sans justificatif : annuler ou refaire [ce rapprochement|ces rapprochements].",
  })
  bloque({
    id: 'reglements-groupes-incoherents', cible: 'banque',
    nb: new Set(reglementsGroupesIncoherents(d.lignes, d.reglements).filter((r) => mouvementDeLExercice(r.ligne)).map((r) => r.ligne.id)).size,
    message: "virement[s] groupé[s] dont une part ne justifie plus rien ou dont les parts ne font plus le mouvement : [le|les] régler de nouveau ou [l'annuler|les annuler].",
  })
  // Ni l'exemplaire d'une facture source (étape VF6e) : il ne se règle pas, sa facture s'encaisse.
  bloque({
    id: 'pieces-payees-en-trop', cible: 'banque',
    // Le drapeau du change levé, ni la facture en devise que le change seul fait payer plus (lib/ecartsDeReglement.ts).
    nb: sansLesEcartsDeChange(piecesPayeesEnTrop(validesQuiComptent, paiements), d.modele.mode).filter((p) => pieceDeLExercice(p.piece)).length,
    message: "pièce[s] payée[s] plus que [son|leur] montant — un paiement en double ? Annuler le paiement en trop.",
  })
  // Jugé sur le TOTAL payé de chaque pièce, jamais mouvement par mouvement (lib/controles.ts) : une facture réglée
  // en deux fois n'a rien à reprendre. En trésorerie seulement — en engagement, le reste court au 401 ou au 411.
  bloque({
    id: 'pieces-payees-en-partie', cible: 'banque',
    nb: piecesPayeesEnPartie(validesQuiComptent, paiements, d.modele.mode).filter((x) => pieceDeLExercice(x.piece)).length,
    message: "pièce[s] payée[s] en partie — [son|leur] écriture reste déséquilibrée : rapprocher le paiement qui manque, ou vérifier le montant de la pièce.",
  })
  // Un bien dont le justificatif a disparu, s'il s'amortit dans l'exercice : sa dotation partirait sans pièce. Pas un bien repris
  // (IMMO-Q2) : acquis avant l'ouverture, il s'inscrit sans pièce, la balance reprise portant sa valeur.
  bloque({
    id: 'immos-sans-justificatif', cible: 'immobilisations',
    nb: immobilisationsSansJustificatif(d.immobilisations, ouvertureDate)
      .filter((i) => dotationDeLExercice(i, d.annee) > 0 || d.ecritures.some((e) => e.immobilisation_id === i.id && dansLExercice(e.date))).length,
    message: "immobilisation[s] dont le justificatif a été supprimé : retrouver le justificatif ou retirer le bien.",
  })
  bloque({
    id: 'dotations-a-ecrire', cible: 'immobilisations',
    nb: dotationsEnDefaut(dotationsDuRegistre(d.immobilisations, d.natures, d.ecritures, ouvertureDate, d.anneeCourante, frontiere, d.modele.plan, sortiesDesDotations(d.sorties)), d.anneeCourante)
      .filter((x) => x.annee === d.annee).length,
    message: "dotation[s] aux amortissements de l'exercice à écrire, ou qui ne [suit|suivent] plus le registre : [l'écrire|les écrire].",
  })
  // UNE SORTIE DU REGISTRE DONT L'ÉCRITURE N'EST PAS À JOUR (conception 63, SORTIE4) : à écrire, à réécrire, à retirer, ou que la
  // composition refuse — jusqu'au 31 décembre, hors des exercices validés. Le drapeau baissé, aucune (`SORTIES_SANS_OBJET`).
  const sortiesARetenir = sortiesQuiRetiennentLaValidation({
    annee: d.annee, sorties: d.sorties, anneesValidees: d.anneesValidees, immobilisations: d.immobilisations, natures: d.natures,
    ecritures: d.ecritures, mode: d.modele.mode, ouverture: ouvertureDate, aujourdhui: d.aujourdHui, plan: d.modele.plan,
  })
  bloque({
    id: 'sorties-a-ecrire', cible: 'immobilisations', nb: sortiesARetenir.length, message: MESSAGE_DES_SORTIES_A_ECRIRE,
    detail: sortiesARetenir.length > 0 ? detailDesSortiesARetenir(sortiesARetenir) : undefined,
  })
  // Un forfait que le barème ne sait pas calculer (puissance hors barème, kilométrage invalide) en est : la 2035 n'en
  // compte rien non plus (la carte « Véhicules absents de la case BJ » de Clôture), et c'est la ligne du cadre 7 qui se
  // corrige.
  bloque({
    id: 'forfaits-a-ecrire', cible: 'informations',
    nb: forfaitsEnDefaut(forfaitsDuCadre7(d.vehicules, d.ecritures, d.modele, ouvertureDate, d.anneeCourante, frontiere), d.anneeCourante)
      .filter((f) => f.vehicule.annee === d.annee).length,
    message: "forfait[s] kilométrique[s] de l'exercice à écrire, qui ne [suit|suivent] plus le cadre 7, ou que le barème ne sait pas calculer — la ligne du cadre 7 est alors à corriger : [l'écrire|les écrire].",
  })

  // ── Le 512 qui ne concorde pas avec le relevé contrôlé du 31 décembre (VALID-BANQUE-Q1, tranché par le cabinet et
  // levé le 19/12/2026 ; lib/banqueAuReleveRetenue.ts). Le drapeau levé, l'écart de la confrontation ci-dessous (MVPD7-Q2) RETIENT la
  // validation quand le solde du compte du plan au 31 décembre est prouvé par un relevé contrôlé qui finit ce jour-là (et
  // qu'aucun relevé suivant ne contredit), hors du
  // 512 partagé (`banque-partagee-retenue` le retient déjà) et hors de l'écart hérité d'une ouverture figée, que rien ne répare
  // dans l'exercice. Le compte retenu ne se redit pas en avertissement. Rien en base : la base ne confronte pas le relevé à la
  // banque (refusDeLaValidation.test.ts, `ECRAN_SEUL`). Le drapeau baissé, rien ne change, au caractère près.
  const confrontations = d.controlesReleves !== null && !prealables.some((p) => p.id === 'ouverture-sans-reprise')
    ? confrontationsDeLaBanque(d, numerotation, partsDuReleve, mouvementDeLExercice) : []
  let groupesALaVeille: BanqueDUnCompteDuPlan<LigneBancaire, ControleReleveBancaire>[] | null = null
  const retenues = !BANQUE_AU_RELEVE_BLOQUANTE_PREVUE ? [] : confrontations.flatMap((x) => {
    const r = retenueDeLaBanque({
      groupe: x.groupe, role: d.modele.plan.banque, soldeCentimes: x.soldeCentimes, ouvertureCentimes: x.ouvertureCentimes,
      ouvertureFigee: d.anneesValidees.includes(d.annee - 1),
      groupesALaVeille: () => (groupesALaVeille ??= banquesAuTrenteEtUn(partsDuReleve, d.annee - 1, d.modele.plan.banque)),
      aTraiterCentimes: x.groupe.soldes.flatMap((s) => s.part.lignes)
        .filter((l) => l.statut === 'non_rapprochee' && mouvementDeLExercice(l))
        .reduce((t, l) => t + Math.round(l.montant * 100), 0),
    })
    return r.retenue ? [{ ...x, retenue: r }] : []
  })
  if (retenues.length > 0) {
    bloque({
      id: 'banque-au-releve-retenue', nb: null, cible: 'banque',
      message: retenues.map((x) => `${x.message}${phraseDeLaRetenue(x.retenue, d.annee)}`).join(' '),
      detail: `${remedeDeLaRetenue(retenues.flatMap((x) => x.groupe.soldes.map((s) => s.part)), d.annee)} `
        + [...new Set(retenues.map((x) => x.detail))].join(' ') + phraseDesSoldesRetenus,
    })
  }

  // ── Les avertissements : à lire avant de valider, sans refuser. ────────────────────────────────────────
  // LA BANQUE DES COMPTES CONFRONTÉE AU RELEVÉ DU 31 DÉCEMBRE (MVPD7-Q2, D2 de la relecture du 03/11/2026, sur la
  // recommandation) : le solde du compte de banque tel que la validation le reportera — l'ouverture de l'exercice, puis ses
  // écritures numérotées — contre le solde que les relevés contrôlés disent au 31 décembre (lib/releveAuTrenteEtUn.ts, la
  // règle de la preuve du relevé de la Révision). Un avertissement et non un refus : l'écart a des causes que l'application
  // ne départage pas (une ouverture fausse, un mouvement ignoré ou à traiter, une écriture sans mouvement, un relevé
  // incomplet), et la Révision les compte. Mais validé, l'exercice reporte ce 512 sur le suivant. Rien quand l'ouverture
  // sans reprise retient déjà la validation : son écart est ce solde initial.
  // Le drapeau de VALID-BANQUE-Q1 levé, sans les comptes que `banque-au-releve-retenue` retient (ci-dessus).
  {
    const banque = confrontationsReunies(confrontations.filter((x) => !retenues.some((r) => r.groupe === x.groupe)))
    if (banque !== null) prealables.push({ id: 'banque-au-releve', nb: null, cible: 'banque', bloquant: false, ...banque })
  }
  const couverture = couvertureDuReleve(d.lignes, frontiere)
  const echeancesManquantes = couverture
    ? echeancesNonRapprochees(d.emprunts, d.lignes, couverture.debut, couverture.fin).filter((x) => dansLExercice(x.echeance.date))
    : []
  if (echeancesManquantes.length > 0) {
    prealables.push({
      id: 'echeances-emprunt-non-rapprochees', nb: echeancesManquantes.length, cible: 'banque', bloquant: false,
      message: "échéance[s] d'emprunt de l'exercice qu'aucun mouvement ne paie — [ses|leurs] intérêts ne sont pas comptés. Ils ne pourront plus l'être une fois l'exercice validé.",
    })
  }
  // UN CHÈQUE, UNE CARTE OU UN EFFET SANS MOUVEMENT AU 31 DÉCEMBRE (étape VF7c ; EC3-Q7) : un en-cours, écrit au 511, que la
  // base ne refuse pas — le mouvement de l'exercice suivant le soldera en s'y rattachant. Un avertissement, nommé : un
  // chèque remis et jamais crédité est aussi un impayé à reprendre.
  const enCours = sansMouvement.filter((e) => e.moyen !== 'virement' && e.moyen !== 'prelevement')
  if (enCours.length > 0) {
    prealables.push({
      id: 'encaissements-en-cours', nb: enCours.length, cible: 'banque', bloquant: false,
      message: `encaissement[s] de factures par chèque, carte ou effet sans mouvement du relevé au 31 décembre ${d.annee} : un en-cours, au 511, que le mouvement de son crédit soldera en s'y rattachant, même après la validation. Un chèque jamais crédité est un impayé, à contre-passer.`,
      detail: `${enumeration(enCours.map(nomDeLEncaissement))}.`,
    })
  }
  // LES MOUVEMENTS IGNORÉS DE L'EXERCICE ne sont écrits nulle part (lib/controles.ts) : juste pour un doublon, faux pour un
  // mouvement réel, qui manque alors au FEC. Rien ne les distingue d'ici : un avertissement, pas un refus — refuser
  // ferait reclasser un doublon pour valider. Mais validé, l'exercice fige ses mouvements : un oubli le resterait.
  const ignores = mouvementsIgnoresHorsFec(d.lignes, ouvertureDate, frontiere).filter(mouvementDeLExercice)
  if (ignores.length > 0) {
    const montants = montantsDesMouvementsIgnores(ignores)
    prealables.push({
      id: 'mouvements-ignores', nb: ignores.length, cible: 'banque', bloquant: false,
      message: "mouvement[s] ignoré[s] de l'exercice, absent[s] du FEC : un doublon le reste, un mouvement réel se remet à traiter et se classe. Il ne pourra plus l'être une fois l'exercice validé.",
      detail: `${montants ? `${montants}. ` : ''}Dans Banque, filtre « Ignorés ».`,
    })
  }
  // LES PÉRIODES DE TVA DE L'EXERCICE QU'AUCUNE DÉCLARATION NE COUVRE (lib/liquidationTva.ts) : leur TVA reste aux comptes
  // 4457 et 4456, que rien ne soldera — une déclaration ne s'enregistre plus dans un exercice validé, et son paiement ne
  // trouvera rien à quoi se rapprocher. Un avertissement et non un refus : jusqu'aux exercices de 2026, un dossier au
  // régime simplifié dépose une CA12 que l'application ne prépare pas, et un cabinet peut déclarer ailleurs.
  if (d.assujettiTva) {
    const nonDeclarees = periodesNonDeclarees(d.declarationsTva, d.annee, d.periodiciteTva, `${d.anneeCourante}-01-01`, ouvertureDate)
    if (nonDeclarees.length > 0) {
      prealables.push({
        id: 'periodes-tva-non-declarees', nb: nonDeclarees.length, cible: 'tva', bloquant: false,
        message: "période[s] de TVA de l'exercice sans déclaration enregistrée : [sa|leur] TVA reste aux comptes 4457 et 4456, que rien ne soldera. Une déclaration ne pourra plus s'y enregistrer une fois l'exercice validé.",
        detail: nonDeclarees.map((p) => p.libelle).join(', '),
      })
    }
  }
  if (d.declaration) {
    // UNE CSG-CRDS NON SAISIE : la part non déductible de ces cotisations part en déduction (ligne 25), et aucun calcul
    // ne peut la retrouver. Un avertissement et non un refus : une échéance de retraite n'en porte pas, et les refuser
    // ferait saisir un zéro sur chacune. Mais validé, l'exercice fige ses échéances : elle ne se saisira plus.
    const csg = partCsgNonDeductible(cotisationsComptees(d.cotisations, d.lignes, d.modele.mode), d.annee)
    if (csg && csg.nbSansVentilation > 0) {
      prealables.push({
        id: 'csg-non-saisie', nb: csg.nbSansVentilation, cible: 'cotisations', bloquant: false,
        message: "cotisation[s] de l'exercice dont la CSG-CRDS n'est pas saisie : [sa|leur] part non déductible part en déduction, en ligne 25. Elle ne pourra plus l'être une fois l'exercice validé.",
      })
    }
    // UN VÉHICULE DU REGISTRE AMORTI L'ANNÉE OÙ LE BARÈME EST RETENU : le barème couvre déjà son amortissement, et la
    // notice veut la dotation réintégrée — ce que l'application ne fait pas. Un avertissement et non un refus : le
    // véhicule peut légitimement figurer au registre, et rien dans l'application ne sait le réintégrer ; refuser
    // rendrait l'exercice invalidable. Il se dit donc avant, puisque la carte se tait après.
    const amortis = amortissementsSousLeBareme(d.immobilisations, d.natures, d.vehicules, d.annee)
    if (amortis.length > 0) {
      prealables.push({
        id: 'vehicule-amorti-sous-bareme', nb: amortis.length, cible: 'cloture', bloquant: false,
        message: "bien[s] du matériel de transport amorti[s] l'année où le barème kilométrique est retenu : la 2035 validée comptera [sa|leur] dotation en case CH. La réintégrer sur la déclaration déposée (cadre B du tableau des immobilisations), ou retirer le bien du registre s'il n'est pas le véhicule du cadre 7.",
      })
    }
    // LE CARBURANT SOUS LE BARÈME (VEH-Q1, sur la recommandation) : une dépense de la catégorie commune « Carburant /
    // déplacements » l'année où le barème est retenu. Un avertissement et non un refus : la catégorie mêle le carburant, que le
    // barème couvre, et les péages, le stationnement ou le train, qui restent déductibles — seul le cabinet sait lequel est
    // lequel. Le MÊME calcul que la carte « Carburant sous le barème kilométrique » de Clôture.
    const carburant = carburantSousLeBareme(d.declaration, [...d.categories], [...d.ventilations], d.assujettiTva)
    if (carburant) {
      prealables.push({
        id: 'carburant-sous-bareme', nb: carburant.depenses.length, cible: 'cloture', bloquant: false,
        message: "dépense[s] de la catégorie « Carburant / déplacements » l'année où le barème kilométrique est retenu : le barème couvre déjà le carburant, l'entretien, les pneus, l'assurance et les réparations du véhicule. Reclasser en prélèvement de l'exploitant ce qu'il couvre ; les péages, le stationnement et les autres déplacements restent (carte « Carburant sous le barème kilométrique » ci-dessus).",
      })
    }
  }

  // LE BARÈME KILOMÉTRIQUE DE L'EXERCICE PAS ENCORE PUBLIÉ (an-bareme-km#1) : le forfait du cadre 7 se fige avec l'exercice, sur
  // un barème repris de l'année d'avant. Un avertissement et non un refus : la reprise est la décision du cabinet ; la dire là
  // où l'exercice se valide. La phrase de la carte Véhicules et de Clôture (`avisDuBaremeDesVehicules`).
  const baremeAConfirmer = avisDuBaremeDesVehicules(d.vehicules, d.annee)
  if (baremeAConfirmer !== null) {
    prealables.push({ id: 'bareme-kilometrique-a-confirmer', nb: null, cible: 'informations', bloquant: false, message: baremeAConfirmer })
  }
  return {
    prealables: prealables.map((p) => montantsDuPrealable(accordeAvecSonNombre(p))), numerotation, report, validable: !prealables.some((p) => p.bloquant),
    fecSansChampsBnc: d.modele.mode === 'tresorerie' && d.champsBnc.etat === 'non_exportes',
  }
}

// CE QUE LE RELEVÉ DIT DU 31 DÉCEMBRE, ET LE COMPTE DE BANQUE EN FACE (MVPD7-Q2). En centimes entiers : le compte de banque du
// plan du dossier, débit moins crédit, sur les lignes que la validation figera (l'ouverture, puis les écritures numérotées) ;
// le relevé, son solde au 31 décembre (positif : un compte créditeur à la banque, un 512 débiteur). Plusieurs relevés d'un
// même compte qui disent le même solde ne font qu'un (le mensuel et l'annuel) ; des soldes différents se nomment, sans que
// rien ne soit confronté. Nul quand le compte concorde, ou quand il n'y a rien à confronter — aucun relevé, un 512 nul et
// aucun mouvement de l'exercice.
//
// COMPTE BANCAIRE PAR COMPTE BANCAIRE (MCB4, MCB-Q7 ; lib/releveParCompte.ts, `banquesAuTrenteEtUn`) : chaque 512 se confronte
// à la somme des soldes au 31 décembre des comptes bancaires dont la banque s'y écrit dans l'exercice — tant qu'un compte autre
// que le principal ne tient pas son propre 512, celui du principal les réunit tous (2025 se valide à un seul 512) ; depuis son
// 1er janvier, il tient le sien, confronté à lui seul. Drapeau baissé, ou un seul compte : la règle d'hier, au caractère près.
interface ConfrontationDUnCompte {
  groupe: BanqueDUnCompteDuPlan<LigneBancaire, ControleReleveBancaire>
  message: string
  detail: string
  /** Le compte du plan tel que la validation le reportera, et son ouverture, en centimes. */
  soldeCentimes: number
  ouvertureCentimes: number
}

function confrontationsDeLaBanque(
  d: Pick<DonneesDeValidation, 'annee' | 'modele' | 'lignes'>,
  numerotation: NumerotationFec,
  parts: readonly PartDuReleve<LigneBancaire, ControleReleveBancaire>[],
  mouvementDeLExercice: (l: { date: string }) => boolean,
): ConfrontationDUnCompte[] {
  return banquesAuTrenteEtUn(parts, d.annee, d.modele.plan.banque).flatMap((g) => {
    const dite = confrontationDUnCompteDuPlan(d, numerotation, g, mouvementDeLExercice)
    if (dite === null) return []
    const { ouverture, solde } = soldeDuCompteDuPlan(numerotation, g.compte)
    return [{ groupe: g, ...dite, soldeCentimes: solde, ouvertureCentimes: ouverture }]
  })
}

/** Les confrontations réunies sous un seul préalable : leurs phrases à la suite, leurs détails sans redite. */
function confrontationsReunies(dites: readonly ConfrontationDUnCompte[]): { message: string; detail: string } | null {
  if (dites.length === 0) return null
  return { message: dites.map((x) => x.message).join(' '), detail: [...new Set(dites.map((x) => x.detail))].join(' ') }
}

/** Le compte du plan au 31 décembre, tel que la validation le reportera : son ouverture, puis ses écritures numérotées. */
function soldeDuCompteDuPlan(numerotation: NumerotationFec, compte: string): { ouverture: number; ecritures: number; solde: number } {
  const signe = (sens: 'debit' | 'credit') => (sens === 'debit' ? 1 : -1)
  const ouverture = numerotation.aNouveaux.filter((a) => a.aNouveau.compte === compte)
    .reduce((s, a) => s + signe(a.aNouveau.sens) * Math.round(a.aNouveau.montant * 100), 0)
  const ecritures = numerotation.lignes.filter((l) => l.ecriture.compte === compte)
    .reduce((s, l) => s + signe(l.ecriture.sens) * Math.round(l.ecriture.montant * 100), 0)
  return { ouverture, ecritures, solde: ouverture + ecritures }
}

function confrontationDUnCompteDuPlan(
  d: Pick<DonneesDeValidation, 'annee' | 'modele' | 'lignes'>,
  numerotation: NumerotationFec,
  g: BanqueDUnCompteDuPlan<LigneBancaire, ControleReleveBancaire>,
  mouvementDeLExercice: (l: { date: string }) => boolean,
): { message: string; detail: string } | null {
  const { compte } = g
  const { ouverture, ecritures, solde } = soldeDuCompteDuPlan(numerotation, compte)
  const fin = `31/12/${d.annee}`
  const leCompte = `Le ${compte} au ${fin} — ${soldeEnMots(ouverture)} à l’ouverture, ${soldeEnMots(ecritures)} d’écritures dans `
    + `l’exercice, ${soldeEnMots(solde)} au total`
  const periodeDe = (c: ControleReleveBancaire) => `du ${formatDate(c.periode_debut)} au ${formatDate(c.periode_fin)}`
  const ceQuIlDit = (l: Extract<SoldeDuReleve, { centimes: number }>) => {
    const montant = formatMoney(l.centimes / 100)
    return l.lu === 'solde_final' ? `le relevé ${periodeDe(l.controle)}, de solde final ${montant}`
      : l.lu === 'solde_initial' ? `le relevé ${periodeDe(l.controle)}, de solde initial ${montant}`
        : `le relevé ${periodeDe(l.controle)}, ${montant} au ${fin} (son solde initial et ses mouvements jusqu’à ce jour)`
  }
  // Le compte bancaire qui tient ce 512 en propre (MCB-Q1) le dit : ses écritures et son ouverture s'y portent depuis son
  // 1er janvier, et non plus au 512 du principal.
  const enPropre = g.soldes.find((s) => s.part.compte !== null && !s.part.compte.principal && s.part.compte.compte === compte)
  const CAUSES = 'Le relevé fait foi : une ouverture fausse (la balance reprise, ou l’exercice précédent), un mouvement ignoré ou '
    + 'encore à traiter, une écriture de banque sans mouvement, ou un relevé incomplet en sont les causes possibles — dans Révision, '
    + `la preuve du ${compte} les compte. Validé, l’exercice ${d.annee} reporterait ce ${compte} sur l’exercice ${d.annee + 1}.`
    + (enPropre?.part.compte?.compte_propre_depuis
      ? ` Le ${compte} est celui du compte « ${enPropre.part.nom ?? enPropre.part.compte.libelle} » depuis le `
        + `${formatDate(enPropre.part.compte.compte_propre_depuis)} : ses écritures et son ouverture s’y portent.`
      : '')

  // UN SEUL COMPTE (le drapeau baissé, ou le dossier n'en tient qu'un) : la règle d'hier.
  if (g.soldes.length === 1 && g.soldes[0].part.nom === null) {
    const seul = g.soldes[0]
    if (seul.etat === 'connu' || seul.etat === 'clos') {
      if (seul.centimes === solde) return null
      return {
        message: `${leCompte} — ne concorde pas avec ${seul.etat === 'connu' ? ceQuIlDit(seul.lu)
          : `la clôture du compte bancaire le ${formatDate(seul.closLe)}, un solde nul`} : un écart de ${formatMoney(Math.abs(solde - seul.centimes) / 100)}.`,
        detail: CAUSES,
      }
    }
    if (seul.etat === 'plusieurs') {
      return {
        message: `${leCompte} — n’est confronté à aucun relevé : ${seul.lus.length} relevés disent des soldes différents au ${fin}, `
          + `${seul.lus.map(ceQuIlDit).join(' ; ')}. `
          + (seul.part.compte === null
            ? 'L’application ne tient qu’un compte bancaire par dossier : l’un d’eux est d’un autre compte, ou ne dit pas le bon solde.'
            : 'Le dossier ne tient qu’un compte bancaire : l’un d’eux est d’un autre compte, à créer et sous lequel le réimporter, '
              + 'ou ne dit pas le bon solde.'),
        detail: CAUSES,
      }
    }
    // Rien à comparer : se dit seulement quand la banque porte quelque chose dans l'exercice.
    if (solde === 0 && ouverture === 0 && !seul.part.lignes.some(mouvementDeLExercice)) return null
    return {
      message: `${leCompte} — n’est confronté à aucun relevé : ${pourquoiAucunSolde(seul.releves, '', fin, periodeDe)}.`,
      detail: `Importer le relevé de décembre ${d.annee} avec ses soldes, ou celui de janvier ${d.annee + 1} : l’import contrôle son `
        + `solde, et la validation confronte alors le ${compte} au relevé. ${CAUSES}`,
    }
  }

  // PLUSIEURS COMPTES : chaque compte bancaire dit son solde, nommé ; le 512 se confronte à leur somme.
  const dit = (s: (typeof g.soldes)[number]) => {
    const nom = `le compte « ${s.part.nom ?? s.part.compte?.libelle ?? ''} »`
    return s.etat === 'connu' ? `${nom}, ${ceQuIlDit(s.lu)}` : s.etat === 'clos' ? `${nom}, clos le ${formatDate(s.closLe)} (un solde nul)` : nom
  }
  if (g.centimes !== null) {
    if (g.centimes === solde) return null
    const ceQuIlsDisent = g.soldes.length > 1
      ? `les ${g.soldes.length} comptes bancaires dont la banque s’y écrit, ${soldeEnMots(g.centimes)} à eux tous au ${fin} — ${g.soldes.map(dit).join(' ; ')}`
      : dit(g.soldes[0])
    return { message: `${leCompte} — ne concorde pas avec ${ceQuIlsDisent} : un écart de ${formatMoney(Math.abs(solde - g.centimes) / 100)}.`, detail: CAUSES }
  }
  if (solde === 0 && ouverture === 0 && !g.soldes.some((s) => s.part.lignes.some(mouvementDeLExercice))) return null
  const pourquoi = g.soldes.flatMap((s) => {
    const du = duCompte(s.part.nom ?? s.part.compte?.libelle ?? null)
    if (s.etat === 'plusieurs') {
      return [`les relevés${du} disent des soldes différents au ${fin}, ${s.lus.map(ceQuIlDit).join(' ; ')} — l’un d’eux ne dit pas le bon solde, ou est d’un autre compte`]
    }
    return s.etat === 'inconnu' ? [pourquoiAucunSolde(s.releves, du, fin, periodeDe)] : []
  })
  return {
    message: `${leCompte} — n’est confronté à aucun relevé : la somme des soldes au ${fin} des comptes bancaires dont la banque s’y `
      + `écrit (${g.soldes.map((s) => `« ${s.part.nom ?? s.part.compte?.libelle ?? ''} »`).join(', ')}) ne se calcule pas — ${pourquoi.join(' ; ')}.`,
    detail: `Importer, pour chaque compte bancaire, le relevé de décembre ${d.annee} avec ses soldes, ou celui de janvier ${d.annee + 1} : `
      + `l’import contrôle son solde, et la validation confronte alors le ${compte} aux relevés. ${CAUSES}`,
  }
}

// Pourquoi aucun relevé d'un compte (`du`, « du compte « … » », vide pour un dossier à un compte) ne dit son solde au 31 décembre :
// les mots d'hier.
function pourquoiAucunSolde(
  releves: RelevesAuTrenteEtUn,
  du: string,
  fin: string,
  periodeDe: (c: ControleReleveBancaire) => string,
): string {
  const { regardes, soldes } = releves
  return soldes.length > 0
    ? soldes.map((l) => `le relevé${du} ${periodeDe(l.controle)} couvre le ${fin}, mais ses mouvements ne font plus en base la somme contrôlée à son import`).join(' ; ')
    : regardes.length > 0
      ? `${regardes.map((c) => `le relevé${du} ${periodeDe(c)}`).join(', ')} ne ${regardes.length > 1 ? 'bouclent' : 'boucle'} pas`
      : `aucun relevé contrôlé${du} ne finit le ${fin} ni ne couvre la fin de ce jour`
}

// LES POINTS EN ERREUR DE LA CHECKLIST, et ce que la validation en fait. Chacun est repris ici (son
// identifiant figure dans `prealablesDeValidation`) ou écarté avec sa raison — `prealablesValidation.test.ts`
// lit la Checklist et refuse un point en erreur qui ne figure dans aucune des deux listes : un contrôle ajouté
// demain à la Checklist doit se poser la question ici.
export const POINTS_DE_LA_CHECKLIST_ECARTES: Readonly<Record<string, string>> = {
  'montant-suspect': "en trésorerie une pièce non payée n'a pas d'écriture (DEMO2-Q4), refusée sous « pieces-en-attente-de-paiement » — ou, écrite avant, une écriture déséquilibrée, refusée par la numérotation ; en engagement une facture impayée à la clôture est une dette, pas une anomalie",
  'piste-rompue': "ce sont les écritures que rien ne rattache, refusées sous « ecritures-orphelines »",
  desequilibrees: "jugé écriture par écriture sur la numérotation de l'exercice, sous « ecritures-desequilibrees »",
  // Étape C9b : le mouvement précède l'ouverture du dossier, donc tout exercice que l'application valide ; ses espèces sont
  // dans les comptes repris, et sa fiche le retire de la caisse.
  'caisse-mouvements-avant-ouverture': "le mouvement précède l'ouverture du dossier : il n'appartient à aucun exercice que l'application valide, et la Vue d'ensemble le dit jusqu'à ce que sa fiche le retire de la caisse",
  // CONC-SORTIE-Q1 (A) : ses mouvements restent sans poste pour la 2035 — comptés sous « exclusions-2035 », dont le détail dit de
  // combien le total est dépassé, et sous « concordance » (`prix_de_cession_au_dela`).
  'prix-de-cession-au-dela': "ses mouvements restent sans poste pour la 2035 : refusés sous « exclusions-2035 », dont le détail dit de combien les prix des cessions de l'exercice sont dépassés, et sous « concordance »",
}

// LES CARTES DE CLÔTURE QUI DISENT CE QUE LA 2035 OU SES SOURCES ONT DE FAUX, et ce que la validation en fait. Une fois
// l'exercice validé elles se taisent — ce qu'elles demandent, la base le refuserait (ClotureTab, `ouvert`) — : ce
// qu'elles signalent doit donc être refusé ou lu AVANT. Chacune est reprise (l'identifiant d'un préalable) ou écartée
// avec sa raison ; `prealablesValidation.test.ts` lit les titres des cartes de Clôture et refuse une carte qui ne
// figure pas ici. Une carte ajoutée demain doit se poser la question.
export const CARTES_DE_CLOTURE: Readonly<Record<string, { prealable: string } | { ecartee: string }>> = {
  'Pièces validées sans catégorie': { prealable: 'sans-categorie' },
  'Postes manquants': { prealable: 'exclusions-2035' },
  'Pièces validées absentes du récapitulatif': { prealable: 'exclusions-2035' },
  'Mouvements affectés absents du récapitulatif': { prealable: 'exclusions-2035' },
  'Frais d’encaissements absents du récapitulatif': { prealable: 'exclusions-2035' },
  // Étape C3a : une recette de caisse que la 2035 ne compte pas a son écriture au brouillon, écrite avec l'opération — la
  // concordance la dit en écart (`sans_poste`, `caisse_a_reprendre`). Depuis l'étape C3b, `exclusions-2035` la compte aussi,
  // sous une phrase qui la nomme.
  'Recettes de caisse absentes du récapitulatif': { prealable: 'exclusions-2035' },
  'Échéances d’emprunt non rapprochées': { prealable: 'echeances-emprunt-non-rapprochees' },
  'Pièces comptées à leur date de facture': {
    ecartee: "une pièce dont aucun paiement n'est rapproché n'a pas d'écriture (DEMO2-Q4), refusée sous « pieces-en-attente-de-paiement » — ou, écrite avant, une écriture sans banque, déséquilibrée, refusée sous « ecritures-desequilibrees » ; une pièce payée en partie a une écriture déséquilibrée, refusée de même ; une note de frais compte à sa date, qui est celle de son paiement",
  },
  'Cotisations comptées à leur échéance': {
    ecartee: "une échéance qu'aucun prélèvement ni paiement depuis le compte personnel ne date n'a pas d'écriture : la concordance la dit en écart, refusée sous « concordance »",
  },
  // Étape 2035S2, 2035S-Q4 (A) : en attention, comme la Checklist. Une prévisionnelle peut avoir été payée hors du relevé
  // (un prélèvement d'un autre compte) : elle se dit, elle ne retient pas la validation.
  'Prévisionnelles qu’aucun prélèvement ne paie': {
    ecartee: "une prévisionnelle qu'aucun prélèvement ne paie n'est pas forcément remplacée — payée d'un autre compte, elle compte à juste titre ; la dire suffit (2035S-Q4, (A)), et la concordance dit déjà son écriture qui manque",
  },
  'Postes sans case du formulaire': { prealable: 'postes-sans-case' },
  'Cotisations dont la CSG-CRDS n’est pas saisie': { prealable: 'csg-non-saisie' },
  'Amortissements sans justificatif': { prealable: 'immos-sans-justificatif' },
  'Frais de véhicule comptés deux fois': { prealable: 'frais-vehicule-en-double' },
  'Amortissement d’un véhicule déduit avec le barème': { prealable: 'vehicule-amorti-sous-bareme' },
  // VEH-Q1 : en attention, comme le véhicule amorti sous le barème — la catégorie mêle ce que le barème couvre et ce qu'il ne
  // couvre pas.
  'Carburant sous le barème kilométrique': { prealable: 'carburant-sous-bareme' },
  // an-bareme-km#1 : le barème de l'exercice repris de l'année d'avant, dit dans Clôture et avant la validation, en attention.
  'Barème kilométrique à confirmer': { prealable: 'bareme-kilometrique-a-confirmer' },
  'Véhicules absents de la case BJ': { prealable: 'forfaits-a-ecrire' },
  // Elle PEUT paraître : un remboursement de cotisations classé en charge fait baisser BK sans toucher BT, et BT + BZ + BU
  // dépassent alors BK (relecture du 03/11/2026, D4). Le préalable est calculé par la même fonction que la carte.
  'Cases « dont » incohérentes': { prealable: 'cases-dont-incoherentes' },
  // Étape 2035S1, 2035S-Q2 (A) : la part de BK que rien ne qualifie se DIT, elle ne retient pas la validation — BK est juste,
  // seul son détail en BT, BZ, BU reste à dire sur le formulaire.
  'Charges sociales personnelles sans nature dite': {
    ecartee: "BK est juste : seule sa part obligatoire ou facultative n'est pas dite (BT ne compte que les échéances de l'onglet Cotisations), un détail du formulaire que le cabinet complète, sans effet sur le résultat",
  },
  'Case négative': { prealable: 'cases-negatives' },
  'La 2035 n’est pas produite pour ce dossier': { ecartee: "carte d'un dossier tenu en engagement, qui n'a pas de 2035" },
}
