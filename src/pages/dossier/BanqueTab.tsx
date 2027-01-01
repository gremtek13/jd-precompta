import AvisDuModuleFerme from '../../components/AvisDuModuleFerme'
import ChampNombre from '../../components/ChampNombre'
import { lireLaSaisie, MONTANT_SIGNE, refusDesSaisies } from '../../lib/saisieDecimale'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useModulesOuverts } from '../../context/ModulesOuverts'
import { useFocusRenduDansLOnglet } from '../../lib/focusApresGeste'
import { estOuvert } from '../../lib/modulesDuCabinet'
import { createPortal } from 'react-dom'
import { supabase } from '../../lib/supabase'
import { retenirLaVersionLue } from '../../lib/versionLue'
import { colonnesRetenues } from '../../lib/versionTenueParLaBase'
import { cheminDuDossier, MOTIF_CHEMIN_HORS_DU_DOSSIER } from '../../lib/cheminDuDossier'
import { colonneDeLaDateDeValeur, detectColumnMapping, lignesDeDonnees, parseCsv, refusDeLaDevise, refusDuDecoupage, type FormatDesMontants } from '../../lib/csv'
import { DATE_DE_VALEUR_PREVUE, ECART_MAXIMAL_DE_LA_DATE_DE_VALEUR, phraseDesDatesDeValeur } from '../../lib/dateDeValeur'
import { argumentsDuMode, MODE_DE_REGLEMENT_PREVU, modeDeLaFiche, type ModeDUnMouvement } from '../../lib/modeDeReglement'
import {
  AUCUNE_DECISION, douteDeLaDerniereLigne, douteDuSens, interpreterReleve, operationsDuPdf, partagerParMultiplicite, phraseDeLOrigineDesSoldes,
  phraseDesMontantsIllisiblesDuPdf,
  phraseDesDatesAVenir, phraseDuControleSansLesDatesAVenir, phraseDesDatesUniverselles, phraseDesEcartees, phraseDuSoldeCourant, phraseDesRecouvrements, recouvrements, refusDesLignesATrancher, refusDesTableauxSuivants, refusDuReglage, type DecisionDeSolde, type Recouvrement,
  type MouvementSigne, type ReglageDeLImport,
} from '../../lib/importReleve'
import {
  JUMEAUX_A_L_IMPORT_PREVUS, ligneDUnJumeau, partagerAvecLesJumeaux, periodesDesRelevesQuiTiennent, phraseDesJumeaux, phraseDesJumeauxRetenus,
  rangsDesChoix,
  type JumeauALImport, type PartageAvecLesJumeaux,
} from '../../lib/jumeauxALImport'
import { extractPdfLignes } from '../../lib/pdfText'
import { octetsDuFichierPdf } from '../../lib/octetsDuFichierPdf'
import { parseLignesFromPdf, type FormatMontant, type LigneExtraite, type LignePdf } from '../../lib/relevePdf'
import { ajouterJours, anneeDe, aujourdHuiAParis, formatDate, formatMoney, moisDe } from '../../lib/format'
import { useJourDeParis } from '../../lib/jourDeParis'
import { concurrentesDuLot } from '../../lib/concurrentesDuLot'
import { accorder, accorderLeGroupe, formeDuGroupe } from '../../lib/pluriel'
import { CONNEXION_COUPEE, estUneCoupureDuReseau, gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { rendreAuxDatesDeFacture, retirerContrepartieBanque, synchroniserContrepartieBanque } from '../../lib/contrepartieBanque'
import type { ModeleComptable } from '../../lib/engagement'
import type {
  Categorie, ControleReleveBancaire, CotisationDeclaree, DeclarationTva, DocumentDivers, LigneBancaire, Piece, RegleAffectationBancaire,
  RegleBancaireIgnoree, ReglementGroupe, StatutLigneBancaire, StatutTva, VentilationBancaire,
} from '../../lib/types'
import { paiementsDesPieces, piecesPayees } from '../../lib/rattachement'
import { partsEncaissees } from '../../lib/encaissementsFactures'
import { nomDeLaPiece, piecesPayeesEnTrop, refusReglementGroupe, refusSecondPaiement, rejetAccepte, type PartReglement } from '../../lib/reglementGroupe'
import { useAnnee, useRelectureDesAnnees } from '../../context/AnneeContext'
import { useExercicesValides } from '../../context/ExercicesValidesContext'
import { dateFigee, estFigee } from '../../lib/validationExercice'
import { avisDuChangementDExercice, exercicesDesEcheances } from '../../lib/gestesDesEcheances'
import BarreRecherche from '../../components/BarreRecherche'
import { correspondALaRecherche } from '../../lib/recherche'
import { propositionsDuReleve } from '../../lib/propositionsDuReleve'
import { EnTeteTriable, SelecteurDeTri } from '../../components/EnTeteTriable'
import { trierLignes, type ColonneTriable } from '../../lib/triDesTableaux'
import { useTriDuTableau } from '../../lib/useTriDuTableau'
import { useTranchesDuTableau } from '../../lib/useTranchesDuTableau'
import SuiteDuTableau from '../../components/SuiteDuTableau'
import { controlerSolde, phraseDesSoldesDuControle, phraseDuReleveQuiNeBouclePas, phraseDuSoldeAuJourDeLImport, type ControleSolde } from '../../lib/soldeReleve'
import {
  colonneDeLaDateDeValeurDuReleve, decoderReleve, lireReleveOfxQif, NOM_DU_FORMAT, phraseDesSensDouteux, phraseDuSoldeAnnonce,
  REGLAGE_OFX_QIF, type EncodageDuReleve, type ReleveOfxQifLu,
} from '../../lib/releveOfxQif'
import { releveAImporterDepuisLesDocuments } from '../../lib/releveOfxQifDuPraticien'
import { chargerControlesReleves, enregistrerControleReleve } from '../../lib/controlesReleves'
import { EMPREINTE_DU_RELEVE_PREVUE, empreinteDuFichierDuReleve } from '../../lib/empreinteDuReleve'
import { importsDuReleve, RETRAIT_D_UN_IMPORT_PREVU } from '../../lib/retraitDUnImport'
import {
  COUVERTURE_RELUE_PREVUE, conventionAGarder, conventionALImport, REFUS_SANS_CONVENTION, type ConventionALImport,
  type ConventionDuSolde, type PeriodeCouverte, type ReponseDeLaConvention,
} from '../../lib/couvertureRelue'
import { ceQueRetientLeReleve, phraseDuReleveQuiNeTientPlus, RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU, relevesQuiNeTiennentPlus } from '../../lib/relevesQuiNeTiennentPlus'
import { QuestionDeLaConvention } from './QuestionDeLaConvention'
import { JOUR_LAISSE_OUVERT_DIT_PREVU } from '../../lib/jourLaisseOuvertDrapeau'
import { PHRASE_DES_CONTROLES_NON_LUS, phraseDesRelevesControlesAtteints, relevesControlesAtteints } from '../../lib/importDansUnMoisCouvert'
import { joursSansReleve, joursSansReleveAvant, phraseDesJoursSansReleve, phraseDuJourLaisseOuvert } from '../../lib/jourLaisseOuvertDeLOfx'
import {
  CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU, controleDeLOfx, ofxAuJourDeLImport, ouvertureDeLOfxAuJourDeLImport, phraseDeLOuverture, phraseDesOperationsDeLaJonction, phraseDuSoldeSaisi,
  refusDeLOuverture, sansLesOperationsDeLaJonction,
  phraseDuSoldeDeLOfxAuJourDeLImport, type OfxAuJourDeLImport, type ReponseDeLOuverture,
} from '../../lib/controleDeLOfxParLEnchainement'
import { QuestionDeLOuvertureDeLOfx } from './QuestionDeLOuvertureDeLOfx'
import { REMEDE_DU_RELEVE_PREVU } from '../../lib/remedeDuReleve'
import { RemedeDuReleve } from './RemedeDuReleve'
import { RetraitDUnImport } from './RetraitDUnImport'

import {
  compteAEcrire, compteDeLImport, finAPoser, partDuCompte, refusDeLIdentifiant, refusDesDatesHorsDuCompte, refusDuCompte, refusDuNomDuFichier,
  refusDuNomDUnAutreReleve,
  type LectureDesComptes,
} from '../../lib/importParCompte'
import { lireLesComptesDuDossier } from '../../lib/comptesBancairesLecture'
import { useComptesDuDossier } from '../../lib/useBanquesDuDossier'
import { banquesDuDossier, modeleDuMouvement, planDuMouvement } from '../../lib/banqueDuMouvement'
import { jonctionsParCompte, releveParCompte } from '../../lib/releveParCompte'
import { COMPTES_BANCAIRES_PREVUS } from '../../lib/comptesBancaires'
import {
  controleDuFichier, phraseDeLaRupture, phraseDeLaSuiteDuFichier, relevesIncoherentsDe, rupturesDesReleves,
} from '../../lib/suiteDesReleves'
import {
  analyserAppariements, JOURS_TOLERANCE,
  libelleExploitable, lotDesCertains, piecesMontantIntrouvableEnBanque, planRapprochementAutomatique, sousLesEcheancesEnFace,
} from '../../lib/appariementBanque'
import {
  horsDesNotesDeLExploitant, notesRembourseesPeutEtre, RAISON_REMBOURSEMENT_D_UNE_NOTE, refusNoteDeFraisAuReleve,
} from '../../lib/noteDeFraisEnTresorerie'
import { mouvementRapprocheSansObjet, pastillesDePaiement, piecesPayeesEnPartie, piecesPayeesPar, restesAReglerDesPieces } from '../../lib/controles'
import { ecritureDuMouvement, mouvementsAffectes, recettesAffecteesSansTaux, refusAffectation } from '../../lib/affectationBanque'
import { compteDuDirigeant, ecritureDuVirementPersonnel, refusVirementPersonnel } from '../../lib/virementPersonnel'
import { ecritureDuCompteDeBilan, libelleDuCompteDeBilan, refusCompteDeBilanDuMouvement } from '../../lib/compteDeBilan'
import {
  echeancesOccupees, ecritureDeLEcheance, empruntPlausible, raisonEmpruntPlausible, refusDecoupage, refusEcheanceEmprunt,
  type DecoupageEcheance,
} from '../../lib/echeanceEmprunt'
import type { Emprunt } from '../../lib/emprunts'
import {
  envoisDuLot, motifPropose, normaliserPourRegle, planAffectationParRegles, refusMotif, sensDuMouvement, signalDuJustificatifPossible, totauxParCategorie,
} from '../../lib/reglesAffectation'
import { reglerPieceSurBanque, type ReglementDeLaPiece } from '../../lib/reglementBanque'
import { sansLesEcartsDeChange, seRegleSansReecriture } from '../../lib/ecartsDeReglement'
import { lirePiecesFigees, type LecturePiecesFigees } from '../../lib/piecesFigeesLecture'
import { AUCUN_LETTRAGE_MANUEL, lireLettragesManuels, type LectureLettragesManuels } from '../../lib/lettragesLecture'
import { etatsDesLettragesManuels, piecesLettreesALaMain } from '../../lib/lettrage'
import { ecritureDeLaVentilation, partsDesVentilations, recettesVentileesSansTaux, refusVentilation, type PartSaisie } from '../../lib/ventilationBanque'
import { libelleTaux } from '../../lib/tvaDuReleve'
import { ecritureDeLaCotisation, rapprochementsCotisationRefuses, refusRapprochementCotisation } from '../../lib/cotisationRapprochee'
import { lireTout } from '../../lib/lectureComplete'
import { RELEVE_CHANGE_DEPUIS_L_APERCU, memesLignes, phraseDeLaRelectureIncomplete } from '../../lib/relectureAvantDEcrire'
import { phraseDuMontantQuiNAPasSuivi } from '../../lib/alignementBanque'
import { COLONNES_DU_MOUVEMENT_RELU, mouvementTelQueLu, refusDuMouvementRelu, type EtatDuMouvement } from '../../lib/mouvementDUneEcheanceRelu'
import { libellePeriode } from '../../lib/declarationTva'
import {
  ecritureDuPaiementTva, paiementTvaPlausible, raisonPaiementTvaPlausible, refusPaiementTva, suiviDesDeclarations,
} from '../../lib/liquidationTva'
import {
  autreSensReconnu, ignoresParLaRegle, partDesJustificatifsEnFace, phraseDesIgnores, regleOperante, statutPourMouvement,
} from '../../lib/reglesIgnorees'
import { motsDuSens, refusDeLaRegleNeuveSelon, SENS_DES_REGLES_IGNOREES_EXPORTE, sensDeLaRegleSelon } from '../../lib/sensDesReglesIgnorees'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import PaiementsAssuranceMaladie from '../../components/PaiementsAssuranceMaladie'
import FactureAssuranceMaladie from '../../components/FactureAssuranceMaladie'
import DuContrePaye from '../../components/DuContrePaye'
import { AssociationDansLaSection } from '../../components/AssociationsAssuranceMaladie'
import { useLesPaiementsAssuranceMaladie } from '../../lib/lecturePaiementsAssuranceMaladie'
import {
  ASSOCIATIONS_ASSURANCE_MALADIE_PREVUES, PAIRES_PAR_ASSOCIATION_MAX, tranchesDuLot, type GroupeAAssocier,
} from '../../lib/rapprochementAssuranceMaladie'
import {
  arretDuLot, assuranceMaladieDeLaFiche, associesPourLesVentes, rapprochementDeLOnglet, type AssuranceMaladieDeLaFiche,
} from '../../lib/associationsAssuranceMaladieVue'
import { importsDeLaLecture, sectionAssuranceMaladie } from '../../lib/sectionAssuranceMaladie'
import { useRegleDuTiersDesPieces } from '../../lib/regleDuTiersDesPiecesLecture'
import { phraseDuTiersNonLu, pieceAuxEcritures } from '../../lib/tiersDesPiecesEnSante'
import { categorieHabituelleDuCredit } from '../../lib/categorieHabituelleAssuranceMaladie'
import PanneauDroit, { EntetePanneau } from '../../components/PanneauDroit'
import ConnexionBancaireCard from './ConnexionBancaireCard'
import { usePanneauDroit } from '../../lib/panneauDroit'
import FicheMouvement from './FicheMouvement'
import { echecDuGeste, finDePhrase, messageErreur } from '../../lib/messageErreur'
import { motifDuRefusDeLaContrepartie, phraseDuRefusALaContrepartie } from '../../lib/refusDeLaBanquePropre'
import { typo } from '../../lib/typographie'
import {
  ACCES_DU_RELEVE_EN_COURS, AIDE_FILTRE_PROPOSES, ENVOIS_EN_COURS, LIBELLE_FILTRE_PROPOSES, PASTILLE_PROPOSE, etatDuFiltreProposes,
  gardeParLeFiltre, mouvementsProposesParLeClient, type AccesDuReleve, type EnvoisDuClient,
} from '../../lib/banqueCabinet'
import { lireLesAccesDuReleve, lireLesEnvoisDuClient } from '../../lib/banqueCabinetLecture'
import { argumentsDeLaPrecision, argumentsDeRetirer } from '../../lib/banqueClient'
import { lireLesVentesDuReleve, type LectureDesVentesEtDeclarations } from '../../lib/ventesDuReleveLecture'
import { lireLaCaisse, type LectureDeLaCaisse } from '../../lib/caisseLecture'
import { gesteDuPaiementDeLaDetteReprise, type DetteRepriseDeLEcran } from '../../lib/paiementDeLaDetteReprise'
import { lireLaDetteReprise } from '../../lib/paiementDeLaDetteRepriseLecture'
import { paiementsParLaCaisseDuDossier } from '../../lib/paiementParLaCaisse'
import { operationsDeCaisseDuDossier, versementsDEspecesHorsDesLots, type EspecesDesFactures } from '../../lib/controlesDeLaCaisse'
import { caisseDeBanque, caisseDeLaFiche, repriseEtReleveDeBanque } from '../../lib/caisseEcran'
import { lireLaRepriseDeLaCaisse, type LectureDeLaReprise } from '../../lib/caisseDuDossierLecture'
import {
  candidatsDeLaVente, comptesDuReleve, ecartDuLot, gestesDuCredit, gestesDuDebit, horsDesLotsAvecLesCandidats,
  mouvementsHorsDesLots, PASTILLE_CLASSE, pastilleDeVente, retenueDuReleve, texteDesNonRapproches, venteDuMouvement,
  ventesDuReleve, type EcartDuLot, type FactureDesGestes,
} from '../../lib/mouvementsDesVentes'
import EncaissementsFactureModal, { type ContrePassationImposee } from './EncaissementsFactureModal'
import { exemplaireDUneSource } from '../../lib/facturesSources'
import {
  AUCUN_EXEMPLAIRE_DE_SOURCE, AUCUN_REFUS_DE_VALIDATION, exemplairesDesSourcesDe, jugeDeLaValidation, refusDeValidationDesPieces, resumeDesPairesEcartees,
} from '../../lib/lotsDeLaJumelleInversee'
import { lireVentesEmises, type LectureVentesEmises } from '../../lib/ventesJumellesLecture'
import {
  compteDeLaFiche, ecritureDuVirementInterne, messageDuVirementInacheve, virementsInternes, virementsInternesHorsDesLots,
} from '../../lib/virementsInternes'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { AUCUNE_LIGNE_RETIREE } from '../../lib/versionLue'
import {
  jugerLesRelectures, phraseDeLaCoupureDuLot, phraseDesPiecesEcarteesDuLot, refusDeLaPieceRelue, refusDuReglementGroupeRelu,
  VERSION_DE_LA_PIECE_ASSOCIEE, type RelectureDUnePiece,
} from '../../lib/versionDeLaPieceAssociee'
import type { FiltreDeBanqueDemande } from '../../lib/filtreDeBanqueDemande'
import { GESTE_NE_PAS_COMPTABILISER } from '../../lib/motsDuGesteIgnorer'

// Le remède ne se monte que sur des contrôles lus (la carte se tait sinon) : une liste vide stable, pour ses mémos.
const AUCUN_CONTROLE_DU_REMEDE: readonly ControleReleveBancaire[] = []

const NOMS_MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']

// Signature (date, libellé, montant) d'un mouvement bancaire — sert à repérer un doublon d'import
// (le même relevé déposé deux fois, CSV ou PDF) avant l'insertion. Le montant est arrondi à 2
// décimales pour éviter qu'un écart d'arrondi flottant sans intérêt (12.1 vs 12.10) fasse manquer un
// vrai doublon.
// Ce qu'un import dit des lignes qu'un exercice validé a écartées : un relevé qui en porte, c'est un exercice validé
// auquel il manque des mouvements — rien ne peut plus les y ajouter, et une opération oubliée se corrige sur
// l'exercice suivant. `toutes` : aucune autre ligne n'était à importer ; `doublons` : celles déjà au relevé.
function phraseLignesFigees(nb: number, frontiere: string, toutes: boolean, doublons = 0): string {
  const sujet = nb > 1 ? `${nb} lignes datées` : toutes ? 'une ligne datée' : 'Une ligne datée'
  const autres = !toutes || doublons === 0 ? '' : doublons === 1 ? ' L’autre est déjà au relevé.' : ` Les ${doublons} autres sont déjà au relevé.`
  return `${toutes ? 'Rien à importer : ' : ''}${sujet} d’un exercice validé, au plus tard le ${formatDate(frontiere)}, `
    + `${nb > 1 ? 'ne s’importent' : 'ne s’importe'} pas — un exercice validé ne reçoit plus de mouvement. Le relevé de cet `
    + `exercice ne ${nb > 1 ? 'les' : 'la'} porte pas : une opération oubliée se corrige sur l’exercice suivant.${autres}`
}

// LA CORRECTION D'UN MONTANT LU DANS UN RELEVÉ PDF : le texte tapé est gardé avec la ligne (`montantTape`), et le montant ne
// change que sur une saisie que la règle commune lit (lib/saisieDecimale.ts) ; vide, zéro, comme hier — une ligne nulle ne
// s'importe pas. Refusée, la ligne garde son montant d'avant, et l'import est retenu sous la raison (`refusDesMontantsPdf`).
interface LignePdfCorrigee extends LigneExtraite {
  montantTape?: string
}
function montantCorrige(texte: string): Partial<LignePdfCorrigee> {
  const lu = lireLaSaisie(texte, MONTANT_SIGNE)
  return lu.etat === 'lu' ? { montant: lu.valeur, montantTape: texte } : lu.etat === 'vide' ? { montant: 0, montantTape: texte } : { montantTape: texte }
}
// Le montant lu, à la française dans le champ (« -45,9 »), sans séparateur de milliers qu'on retaperait.
const montantPourLaCorrection = (montant: number) => String(montant).replace('.', ',')

// CE QUI ENTRERA, DIT AVANT LE CLIC (relecture adverse de l'écran d'import, 12/12/2026) : les opérations déjà au relevé et celles
// d'un exercice validé ne se disaient qu'après le clic, et un relevé déjà importé en entier offrait « Importer 30 lignes » pour
// répondre ensuite « Ce relevé semble déjà importé ». Le MÊME partage que l'import (`partagerParMultiplicite`, puis la frontière),
// sur le relevé du compte : ce que l'écran dit est ce que le clic fera.
// `jumeaux` : les opérations probablement déjà au relevé sous un autre libellé, qui ne s'importeront pas (lib/jumeauxALImport.ts,
// `JUMEAUX_A_L_IMPORT_PREVUS`, levé le 20/12/2026 sur JUMEAUX-Q1 (A) ; baissé : toujours zéro, et l'écran d'hier).
type PartDeLImport = { entrent: number; doublons: number; figees: number; jumeaux: number }
function partDuPartage(partage: Pick<PartageAvecLesJumeaux<{ date: string }, unknown>, 'nouvelles' | 'dejaPresentes' | 'retenus'>,
  frontiere: string | null): PartDeLImport {
  const entrent = partage.nouvelles.filter((o) => !estFigee(o.date, frontiere)).length
  return { entrent, doublons: partage.dejaPresentes, figees: partage.nouvelles.length - entrent, jumeaux: partage.retenus }
}
// LE PARTAGE D'UN FICHIER CONTRE LE RELEVÉ DU COMPTE, celui de l'aperçu et celui de l'import. Drapeau `JUMEAUX_A_L_IMPORT_PREVUS`
// (levé le 20/12/2026) baissé : le dédoublonnage d'hier (`partagerParMultiplicite`), sans aucun jumeau. Levé : les jumeaux d'un même mouvement entré
// sous un autre format (lib/jumeauxALImport.ts), les probables retenus sauf ceux que le cabinet coche, les possibles importés
// sauf ceux qu'il décoche — `choix` garde ce qu'il a voulu (importer ou non) par l'objet de l'opération de l'APERÇU (`apercu`),
// dont `fichier` suit l'ordre (l'import CSV en recopie chaque opération dans une ligne à insérer, au même rang). Un choix, et non
// le fait d'avoir changé le défaut : sous une autre nature du jumeau, la case reste ce que le cabinet a coché (jumeaux-import#1).
function partageDuFichier<T extends MouvementSigne>(
  fichier: readonly T[], apercu: readonly object[], existantes: readonly LigneBancaire[], couvertes: readonly PeriodeCouverte[],
  choix: ReadonlyMap<object, boolean>,
): PartageAvecLesJumeaux<T, LigneBancaire> {
  if (!JUMEAUX_A_L_IMPORT_PREVUS) return { ...partagerParMultiplicite(fichier, existantes), jumeaux: [], retenus: 0 }
  const parDefaut = partagerAvecLesJumeaux(fichier, existantes, couvertes, new Set())
  const rangs = rangsDesChoix(parDefaut.jumeaux, apercu, choix)
  return rangs.size === 0 ? parDefaut : partagerAvecLesJumeaux(fichier, existantes, couvertes, rangs)
}
// Le refus d'un fichier dont rien n'entrerait : les mots que l'import disait après le clic. `aucune` : rien à lire du tout.
function refusDeLaPart(part: PartDeLImport, frontiere: string | null, aucune: string): string | null {
  if (part.entrent > 0) return null
  return part.figees > 0 && frontiere ? phraseLignesFigees(part.figees, frontiere, true, part.doublons)
    : part.jumeaux > 0 ? refusDesJumeaux(part)
    : part.doublons > 0 ? 'Ce relevé semble déjà importé (mêmes date, libellé et montant).' : aucune
}
// Un fichier dont chaque opération est déjà au relevé, certaines sous un autre libellé (lib/jumeauxALImport.ts).
function refusDesJumeaux(part: PartDeLImport): string {
  const exacts = part.doublons > 0 ? `${accorderLeGroupe(part.doublons, 'opération[s]')} sous les mêmes date, libellé et montant, ` : ''
  return `Ce relevé semble déjà importé : ${exacts}${accorderLeGroupe(part.jumeaux, 'opération[s]')} sous un autre libellé (non `
    + `${formeDuGroupe(part.jumeaux, 'cochée[s]')} ci-dessus). Cochez la case de celles qui n’y sont pas.`
}
// Ce qui ne s'importera pas d'un fichier dont une partie entre ; rien quand tout entre.
function phraseDeLaPart(part: PartDeLImport, frontiere: string | null): string | null {
  if (part.entrent === 0 || (part.doublons === 0 && part.figees === 0 && part.jumeaux === 0)) return null
  const parties = [
    ...(part.doublons > 0 ? [`${part.doublons} déjà au relevé`] : []),
    ...(part.jumeaux > 0 ? [`${part.jumeaux} déjà au relevé sous un autre libellé (non ${formeDuGroupe(part.jumeaux, 'cochée[s]')} ci-dessus)`] : []),
    ...(part.figees > 0 && frontiere ? [`${accorderLeGroupe(part.figees, 'datée[s] d’un exercice validé')} (au plus tard le ${formatDate(frontiere)})`] : []),
  ]
  return `Ne s’importeront pas : ${parties.join(', ')}. ${accorderLeGroupe(part.entrent, 'ligne[s] [entrera|entreront]')}.`
}
// LE BOUTON DIT CE QUI ENTRERA (banc du 19/12/2026) : il comptait les opérations du FICHIER — « Importer 6 lignes » sous « 1 ligne
// entrera » —, les doubles exacts et les lignes d'un exercice validé comprises, et, jumeaux à l'import levés, les cases ne le
// changeaient pas. Le même `entrent` que la phrase (`partDuPartage`, le partage de l'import). Rien n'entre : l'import se refuse
// avant toute écriture (ni ligne, ni contrôle de solde, ni fin d'identifiant d'un OFX : `refusDeLaPart`, au début du clic) ; le
// bouton, grisé, le dit, la raison écrite au-dessus.
function libelleDuBoutonDImport(part: PartDeLImport | null): string {
  const entrent = part?.entrent ?? 0
  return entrent > 0 ? `Importer ${accorder(entrent, 'ligne')}` : 'Aucune ligne à importer'
}
// UNE CONNEXION COUPÉE PENDANT L'IMPORT (même relecture) : l'écran recopiait « TypeError: Failed to fetch » sous « L'import a
// échoué », et l'aperçu restait, le bouton actif, devant un relevé que la base avait peut-être écrit — un second clic le
// dédoublonnait contre la liste d'AVANT, et le doublait. L'écran relit le relevé, et le dit.
// Le nom du fichier relie un contrôle à ses mouvements (le retrait d'un import, le relevé au 31 décembre) : aucun import ne part sans lui.
const REFUS_SANS_NOM_DE_FICHIER = 'Le nom de ce fichier n’est pas connu : choisissez de nouveau le fichier avant de l’importer.'
// Ce qu'un mouvement ignoré devient, dit dans la question et la confirmation de « Ne jamais comptabiliser ce libellé… ».
const MOUVEMENT_IGNORE_HORS_DES_COMPTES = 'Un mouvement ignoré ne compte ni au FEC ni dans la 2035.'
const IMPORT_PEUT_ETRE_FAIT = `${CONNEXION_COUPEE.charAt(0).toUpperCase()}${CONNEXION_COUPEE.slice(1)} avant la réponse : le relevé est `
  + 'peut-être importé. Le relevé du dossier se relit ; une fois le réseau revenu, « Importer » écartera comme déjà présent ce qui '
  + 'est entré.'
// Le contrôle de solde que la base n'a pas gardé (même relecture) : il n'était que journalisé, et un relevé qui ne boucle pas
// n'était plus redit nulle part. Le relevé, lui, est importé.
const controleNonGarde = (refus: string) => `\n\nLe contrôle de solde de ce relevé n’a pas pu être gardé (${refus}) : `
  + 'l’application ne redira pas son résultat, et ce message en est la seule trace.'

// Ce qu'une carte de lot dit des mouvements des ventes facturées qu'elle écarte (étape VF5a2) : combien, et pourquoi — les
// mots de la garde G2, tirés de lib/mouvementsDesVentes.ts, jamais recopiés. Repliée, comme les autres listes des cartes.
function EcartDesVentes({ lot, ecart }: { lot: string; ecart: EcartDuLot<LigneBancaire> }) {
  return (
    <details style={{ marginTop: 10 }}>
      <summary>{`${lot} — ${ecart.resume}`}</summary>
      <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
        {ecart.mouvements.map((e) => (
          <li key={e.ligne.id}>
            {`${formatDate(e.ligne.date)} — ${libelleExploitable(e.ligne)} — ${formatMoney(e.ligne.montant)} : ${e.raison}`}
          </li>
        ))}
      </ul>
    </details>
  )
}

// Ce que la carte « Valider et rapprocher » dit des paires dont la pièce ne se validerait pas (étape VF6d) : combien, et
// pourquoi — les mots de la garde G3, tirés de lib/exemplairesDesFactures.ts. Repliée, comme `EcartDesVentes`.
function EcartDeLaValidation({ resume, paires }: {
  resume: string; paires: readonly { piece: Piece; ligne: LigneBancaire; raison: string }[]
}) {
  return (
    <details style={{ marginTop: 10 }}>
      <summary>{`Validation en lot — ${resume}`}</summary>
      <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
        {paires.map((a) => (
          <li key={a.piece.id}>
            {`${formatDate(a.ligne.date)} — ${libelleExploitable(a.ligne)} — ${formatMoney(a.ligne.montant)} : ${a.raison}`}
          </li>
        ))}
      </ul>
    </details>
  )
}

const AUCUNE_PIECE_FIGEE: LecturePiecesFigees = { figees: new Map(), avecEcritureValidee: new Set(), piecesDesBiens: null, motif: null }

// `modele` : le modèle comptable du dossier (lib/engagement.ts). En trésorerie, un rapprochement
// écrit la contrepartie banque de la pièce ; en engagement, le RÈGLEMENT de la facture — le compte de
// tiers contre la banque —, et l'annuler retire ce règlement-là et lui seul.
// `assujettiTva` : une recette sans facture ne s'affecte pas sur un dossier assujetti, sa TVA ne se
// lisant pas sur un relevé (lib/affectationBanque.ts).
// `ventesParLesFactures` : le réglage du dossier (`dossiers.ventes_par_les_factures`, chantier EC-Q3), sans valeur par défaut.
// Basculé, l'onglet lit ses ventes facturées avec le relevé et reconnaît les mouvements qu'elles classent ou réservent
// (étape VF5a1, lib/mouvementsDesVentes.ts) ; sinon il ne lit rien de plus et ne change en rien.
// `statutTva` : le statut de TVA du dossier, sans valeur par défaut — la fenêtre des encaissements qu'une fiche de crédit
// ouvre sur une facture (étape VF5c) en tire l'obligation de déclarer et son échéance, comme depuis l'onglet Factures.
// Les colonnes triables de la liste des mouvements (16/11/2026) : le statut dans l'ordre du travail — à rapprocher d'abord.
const COLONNES_DES_MOUVEMENTS: ColonneTriable<LigneBancaire>[] = [
  { cle: 'date', libelle: 'Date', type: 'date', valeur: (l) => l.date },
  { cle: 'libelle', libelle: 'Libellé', type: 'texte', valeur: (l) => l.libelle },
  { cle: 'montant', libelle: 'Montant', type: 'montant', valeur: (l) => l.montant },
  { cle: 'statut', libelle: 'Statut', type: 'rang', valeur: (l) => l.statut, ordre: ['non_rapprochee', 'rapprochee', 'ignoree'] },
]

/** Le mouvement ouvert que la relecture du relevé ne rend plus : supprimé depuis un autre écran, ou hors d'une lecture partielle.
 *  La fiche le dit au lieu de disparaître sans un mot (relecture adverse du 12/12/2026). */
export const MOUVEMENT_ABSENT_DU_RELEVE =
  'Ce mouvement n’est plus dans le relevé lu : il a été supprimé depuis un autre écran, ou la lecture du relevé est partielle (voir le bandeau). Aucun geste ne s’y fait d’ici ; fermez ce panneau, ou ouvrez un autre mouvement.'

/** Un mouvement qu'une remise « à traiter » n'a pas rendu : changé depuis la lecture du relevé, ou écarté par la base. */
export const MOUVEMENT_CHANGE_DEPUIS =
  'Le mouvement n’a pas été remis à traiter : il a changé depuis la lecture du relevé (rapproché, classé ou remis ailleurs), ou la base ne l’a pas laissé écrire. Relisez le relevé, puis recommencez.'

export default function BanqueTab({ dossierId, modele, assujettiTva, ventesParLesFactures, statutTva, codeNaf, filtreDemande, onFiltreDemandePris }: {
  dossierId: string; modele: ModeleComptable; assujettiTva: boolean; ventesParLesFactures: boolean; statutTva: StatutTva | null
  /** `dossiers.code_naf` tel que la page l'a lu (`undefined` : pas encore lu) : la section des paiements de l'assurance
   *  maladie et leur association ne s'offrent que sur un code de santé (NOE4-Q1 (C)). */
  codeNaf: string | null | undefined
  /** Le filtre qu'un point de la Vue d'ensemble désigne (VUE-Q3 (A), lib/filtreDeBanqueDemande.ts), pris une fois. */
  filtreDemande?: FiltreDeBanqueDemande | null
  onFiltreDemandePris?: () => void
}) {
  // LES MODULES DU CABINET (conception 56, OPT3) : la connexion bancaire et les paiements de l'assurance maladie sous le leur.
  const { ouverts: modulesOuverts } = useModulesOuverts()
  const [lignes, setLignes] = useState<LigneBancaire[]>([])
  // Ce que le rapprochement écrit au brouillon, nommé comme le modèle le nomme dans les messages.
  const ecritureDeBanque = modele.mode === 'engagement' ? "l'écriture de règlement" : "l'écriture de contrepartie banque"
  // Non nul quand le relevé n'a pas pu être lu en entier — voir lib/lectureComplete.ts.
  const [lignesIncompletes, setLignesIncompletes] = useState<string | null>(null)
  // Les PIÈCES sont l'autre moitié du rapprochement, et leur lecture était restée en `select('*')`
  // nu quand celle des mouvements est passée par `lireTout` — la copie oubliée du portage.
  const [piecesIncompletes, setPiecesIncompletes] = useState<string | null>(null)
  // À part des deux autres : une cotisation ou une règle manquante ne rend pas le relevé
  // partiel, elle laisse un mouvement à traiter que quelque chose couvrait déjà.
  const [referencesIncompletes, setReferencesIncompletes] = useState<string | null>(null)
  const [pieces, setPieces] = useState<Piece[]>([])
  const [cotisations, setCotisations] = useState<CotisationDeclaree[]>([])
  // Les catégories, pour affecter un mouvement sans justificatif (ligne 26.6). Leur drapeau est à part :
  // lues en partie, elles n'effacent aucun mouvement — elles en laissent un sans le nom de sa catégorie,
  // et manquent à la liste de choix.
  const [categories, setCategories] = useState<Categorie[]>([])
  const [categoriesIncompletes, setCategoriesIncompletes] = useState<string | null>(null)
  const [regles, setRegles] = useState<RegleBancaireIgnoree[]>([])
  // Les règles d'affectation apprises par libellé (lib/reglesAffectation.ts). Leur drapeau est à part :
  // tronquée, la liste ne cache aucun mouvement, mais une règle plus précise qu'on n'a pas lue aurait pu
  // changer la catégorie proposée — le lot est alors suspendu.
  const [reglesAffectation, setReglesAffectation] = useState<RegleAffectationBancaire[]>([])
  const [reglesAffectationIncompletes, setReglesAffectationIncompletes] = useState<string | null>(null)
  // Les emprunts du dossier (lib/echeanceEmprunt.ts) : de quoi rapprocher une échéance ou un déblocage.
  // Leur drapeau est à part : lus en partie, ils ne changent aucun mouvement — un emprunt manque au choix
  // de la fiche, et un paiement qui ressemble à l'une de ses échéances n'est plus reconnu comme tel, donc
  // pourrait entrer dans le lot des règles d'affectation, qui est alors suspendu.
  const [emprunts, setEmprunts] = useState<Emprunt[]>([])
  const [empruntsIncomplets, setEmpruntsIncomplets] = useState<string | null>(null)
  // Les parts des mouvements ventilés sur plusieurs comptes (lib/ventilationBanque.ts). Leur drapeau est à
  // part : lues en partie, elles ne changent aucun mouvement — un mouvement ventilé s'affiche sans toutes
  // ses parts, et les modifier est suspendu, puisque la modification repartirait des seules parts lues.
  const [ventilations, setVentilations] = useState<VentilationBancaire[]>([])
  const [ventilationsIncompletes, setVentilationsIncompletes] = useState<string | null>(null)
  // Les parts des virements qui règlent plusieurs pièces (lib/reglementGroupe.ts, ligne 26). Chacune est un
  // PAIEMENT de sa pièce : lues en partie, elles laissent une pièce payée paraître sans paiement — donc de
  // nouveau candidate au rapprochement, jusque dans les lots —, et le mouvement sans toutes ses pièces. Le
  // règlement groupé et les lots qui rapprochent des pièces sont alors suspendus.
  const [reglements, setReglements] = useState<ReglementGroupe[]>([])
  // LES PIÈCES QU'UN EXERCICE VALIDÉ A FIGÉES (lib/piecesFigeesLecture.ts). Aucune ne se règle plus sur le montant de
  // la banque — la base refuserait d'en changer les montants (`garder_piece_validee`) —, et en trésorerie celles qui
  // portent elles-mêmes une écriture validée ne se rapprochent plus (voir `piecesHorsRapprochement`). Leur drapeau est à
  // part : lues en partie, elles laissent une pièce figée paraître à rapprocher.
  const [piecesFigees, setPiecesFigees] = useState<LecturePiecesFigees>(AUCUNE_PIECE_FIGEE)
  // LES LETTRAGES FAITS À LA MAIN (lib/lettragesLecture.ts), et les lignes des comptes de tiers qui les revérifient : en
  // engagement, une facture qu'un lettrage qui tient solde avec son avoir n'attend plus de mouvement bancaire. Leur
  // drapeau est à part : lus en partie, ils laissent une pièce lettrée paraître sans mouvement.
  const [lettragesManuels, setLettragesManuels] = useState<LectureLettragesManuels>(AUCUN_LETTRAGE_MANUEL)
  // LES DÉCLARATIONS DE TVA (lib/liquidationTva.ts, ligne 26.8) : de quoi rapprocher un prélèvement de la déclaration qu'il
  // paie, ou le virement du Trésor du crédit qu'il rembourse. Leur drapeau est à part : lues en partie, elles ne changent
  // aucun mouvement — une déclaration manque au choix de la fiche, et un prélèvement qui la paie exactement n'est plus
  // reconnu comme tel, donc pourrait entrer dans le lot des règles d'affectation, qui est alors suspendu.
  const [declarationsTva, setDeclarationsTva] = useState<DeclarationTva[]>([])
  const [declarationsTvaIncompletes, setDeclarationsTvaIncompletes] = useState<string | null>(null)
  const [reglementsIncomplets, setReglementsIncomplets] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'toutes' | StatutLigneBancaire>('non_rapprochee')
  // Le focus perdu après un geste — la fiche fermée ou remontée, un bouton de lot — se rend dans l'onglet (GESTES-Q1 (A)).
  const focusDeLOnglet = useFocusRenduDansLOnglet<HTMLDivElement>()
  // Le filtre demandé par un point de la Vue d'ensemble (VUE-Q3 (A)) : posé, puis rendu — une seule fois. Aucune écriture.
  useEffect(() => {
    if (!filtreDemande || filtreDemande.dossierId !== dossierId) return
    setFilter(filtreDemande.filtre)
    onFiltreDemandePris?.()
  }, [filtreDemande, dossierId, onFiltreDemandePris])
  // Exercice partagé avec Pièces/Écritures/Statistiques/Clôture, sélectionné dans l'en-tête du
  // dossier (voir AnneeContext) — pas de sélecteur local ici.
  const { annee: anneeFilter } = useAnnee()
  // Un relevé importé peut porter la PREMIÈRE année du dossier : la page la relit avec lui (`useRelectureDesAnnees`).
  const relireLesAnnees = useRelectureDesAnnees()
  const apresLImport = () => {
    relireLesAnnees()
    return load()
  }
  // CE QU'UN EXERCICE VALIDÉ A FIGÉ (lib/validationExercice.ts) : un mouvement daté au plus tard à la frontière ne
  // s'importe, ne se rapproche, ne se classe et ne se modifie plus — la base le refuse (`garder_mouvement_valide`).
  // Les imports l'écartent et le comptent, la fiche ne propose plus rien, et les points qui réclameraient un geste
  // impossible se taisent.
  const { frontiere, anneesValidees } = useExercicesValides()
  // 'tous' ou un mois 0-11 — remis à 'tous' à chaque changement d'année pour ne jamais rester bloqué
  // sur un mois qui n'existe plus dans la nouvelle année sélectionnée.
  const [moisFilter, setMoisFilter] = useState<'tous' | number>('tous')
  useEffect(() => { setMoisFilter('tous') }, [anneeFilter])
  const [recherche, setRecherche] = useState('')
  // LA RECHERCHE DIFFÉRÉE (28/11/2026, outils/captures/charge.mjs) : le champ suit la frappe, la liste filtrée la suit dans un rendu
  // que React peut interrompre — une année entière ne fige plus le champ à chaque lettre. Elle ne filtre toujours que l'AFFICHAGE.
  const rechercheDifferee = useDeferredValue(recherche)
  // Le tri choisi d'un clic sur un en-tête (16/11/2026) : l'affichage seul, remis à l'ordre d'origine au changement de dossier.
  const { tri: triMouvements, trierPar: trierMouvementsPar, choisirTri: choisirTriMouvements } = useTriDuTableau(dossierId)
  const [rapprochementAuto, setRapprochementAuto] = useState(false)
  // Le mouvement ouvert dans le panneau de droite (voir FicheMouvement) — le tableau lui-même reste
  // compact (date/libellé/montant/statut) : sur un dossier de plusieurs centaines de mouvements, les
  // boutons et menus de rapprochement répétés sur chaque ligne rendaient l'écran interminable (voir
  // audit ergonomie). Retenu par son IDENTIFIANT, jamais par une copie de la ligne : le panneau relit
  // le mouvement dans `lignes` à chaque rendu, donc montre son état APRÈS une action (« Rapproché
  // avec… ») au lieu de celui du clic. `rang` est sa place dans la liste affichée à l'ouverture — il
  // la quitte souvent (rapproché sous le filtre « Non rapprochés »), et « Suivant » mène alors au
  // mouvement qui l'a prise.
  const panneauMouvement = usePanneauDroit('mouvement')
  const [mouvementOuvert, setMouvementOuvert] = useState<{ id: string; rang: number } | null>(null)
  // Relevés dont l'arithmétique ne tombe pas juste. Affichés en permanence, pas seulement à l'import :
  // c'est toute la raison d'être de leur conservation en base (voir lib/controlesReleves.ts).
  // TOUS les contrôles des relevés (RELEVE-Q1) : ceux qui ne bouclent pas s'en tirent, et la suite des soldes d'un relevé à
  // l'autre aussi. `null` : illisibles — l'import le dit, et aucune rupture ne s'affirme.
  const [controlesReleves, setControlesReleves] = useState<ControleReleveBancaire[] | null>(null)
  const relevesIncoherents = useMemo(() => relevesIncoherentsDe(controlesReleves ?? []), [controlesReleves])
  // « MA BANQUE », CÔTÉ CABINET (espace client, étape P9b ; lib/banqueCabinet.ts) : les pièces que le client a proposées et
  // le fil des mouvements, lus ENSEMBLE, et les accès du dossier. Remis « en cours » à CHAQUE lecture, la première comme
  // une relecture : pendant qu'ils reviennent, la fiche n'en dit rien et n'offre ni « Associer » ni « Demander ».
  const [envoisDuClient, setEnvoisDuClient] = useState<EnvoisDuClient>(ENVOIS_EN_COURS)
  const [accesDuReleve, setAccesDuReleve] = useState<AccesDuReleve>(ACCES_DU_RELEVE_EN_COURS)
  // La case « Proposés par le client » : une préférence d'AFFICHAGE, qui ne vaut que sur des envois lus en entier.
  const [filtreProposes, setFiltreProposes] = useState(false)
  // LES VENTES FACTURÉES D'UN DOSSIER QUI A BASCULÉ (ligne 28.65, chantier EC-Q3, étape VF5a1 ;
  // lib/mouvementsDesVentes.ts) : la lecture de l'onglet Écritures et, depuis l'étape VF5d, les déclarations des
  // encaissements (lib/ventesDuReleveLecture.ts, tout ou rien), faites dans la même relecture que le relevé, et remises
  // « pas encore revenues » à CHAQUE lecture. Elles disent quels mouvements ses encaissements classent ou réservent (la
  // garde G2) ; pas encore revenues, incomplètes ou d'un autre dossier, l'onglet ne le sait pas : la fiche d'un
  // mouvement n'offre aucun geste, et les lots sont retenus. Nulle, et jamais lue, pour un dossier qui n'a pas basculé.
  const [lectureVentes, setLectureVentes] = useState<LectureDesVentesEtDeclarations | null>(null)
  // LE PONT D'UN DOSSIER QUI A BASCULÉ (étape VF6d ; lib/ventesJumellesLecture.ts) : ses factures émises validées et leurs
  // transmissions, lues dans la même relecture, et remises « pas encore revenues » à chacune. De quoi dire avant le clic ce que
  // la garde G3 refuserait à « Valider et rapprocher » : la validation d'une pièce de vente que le pont rattache à une
  // facture qu'elle ne désigne pas, ou qui n'est ni désignée ni déclarée. Nul, et jamais lu, pour un dossier qui n'a pas basculé.
  const [pontDuReleve, setPontDuReleve] = useState<LectureVentesEmises | null>(null)
  // LA CAISSE DU DOSSIER (ligne 26.6, étape C3b ; lib/caisseLecture.ts) : un crédit dont le libellé dit un versement d'espèces
  // n'entre dans aucun lot d'un dossier qui tient une caisse (conception, § 4 a). Lue avec le relevé, gardée avec le dossier
  // qui l'a demandée, et JAMAIS remise à nul d'une relecture à l'autre : pas encore revenue, elle vaudrait « peut-être une
  // caisse » et écarterait ces crédits des lots. Le drapeau baissé, rien n'est lu (sans appel au réseau) : la caisse est
  // absente, et les lots sont ceux d'hier.
  const [lectureCaisse, setLectureCaisse] = useState<LectureDeLaCaisse | null>(null)
  // BIENREPRIS-Q1 (C) : ce que le geste du paiement de la dette reprise lit (lib/paiementDeLaDetteRepriseLecture.ts) ; « sans objet »
  // tant que `PAIEMENT_DE_LA_DETTE_REPRISE_PREVU` est baissé.
  const [detteReprise, setDetteReprise] = useState<DetteRepriseDeLEcran>({ etat: 'en_cours' })
  // LA REPRISE DU DOSSIER (étape C4 ; lib/caisseDuDossierLecture.ts) : l'ouverture de la caisse, le 53 des à-nouveaux. Avec la
  // caisse, le relevé entier et les espèces des factures, elle donne à la fiche d'un mouvement le solde de la caisse ce jour-là.
  // Lue avec la caisse, gardée avec le dossier qui l'a demandée ; nulle quand la caisse n'est pas en base (rien n'est lu).
  const [repriseDeLaCaisse, setRepriseDeLaCaisse] = useState<LectureDeLaReprise | null>(null)
  // La fenêtre des encaissements ouverte depuis la fiche d'un mouvement : la facture choisie, telle que la lecture des
  // ventes l'a rendue — gardée ici, car la relecture qui suit chaque geste remet cette lecture à « pas encore revenue »
  // —, et ce qu'elle impose : le crédit d'un encaissement (étape VF5c), ou la contre-passation d'un encaissement
  // déclaré et le débit qu'elle cite (étape VF5d).
  const [fenetreSurMouvement, setFenetreSurMouvement] = useState<{
    facture: FactureDesGestes; mouvementImpose: string | null; contrePassationImposee: ContrePassationImposee | null
  } | null>(null)

  // Les comptes bancaires du dossier (MCB3, ci-dessous), relus par `load` avec le relevé.
  const { lecture: lectureDesComptesDuReleve, relire: relireLesComptesDuReleve } = useComptesDuDossier(dossierId)
  // Seule la dernière lecture partie écrit : une relecture plus ancienne, revenue après, ne remplace rien (lib/derniereLecture.ts).
  const commencerLecture = useDerniereLecture()
  async function load() {
    const courante = commencerLecture()
    setLoading(true)
    setEnvoisDuClient(ENVOIS_EN_COURS)
    setAccesDuReleve(ACCES_DU_RELEVE_EN_COURS)
    setLectureVentes(null)
    setPontDuReleve(null)
    // Lue par tranches, triée sur un ordre TOTAL (`date` n'est pas unique) : PostgREST plafonne le
    // nombre de lignes rendues sans le signaler, et c'est la plus grosse table du projet — le total
    // non rapproché, le contrôle de solde et tout le rapprochement porteraient alors sur une partie
    // du relevé (voir lib/lectureComplete.ts).
    const lecture = await lireTout<LigneBancaire>((debut, fin) =>
      supabase.from('lignes_bancaires').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId)
        .order('date', { ascending: false }).order('id').range(debut, fin),
    )
    if (!courante()) return
    const lignesData = lecture.lignes
    setLignesIncompletes(lecture.complete ? null : lecture.motif)
    // Ne rejette jamais : refusée ou partielle, elle revient « incomplète », avec son motif.
    const lectureDesVentes = ventesParLesFactures ? await lireLesVentesDuReleve(dossierId) : null
    const lectureDuPont = ventesParLesFactures ? await lireVentesEmises(dossierId) : null
    // Ne rejette jamais ; le drapeau baissé, ne touche pas au réseau. Posée AVANT le relevé lu (`setLignes`, plus bas) : aucun
    // rendu ne voit les mouvements de ce dossier avec la caisse d'un autre, ou pas encore revenue.
    const lectureDeLaCaisse = await lireLaCaisse(dossierId)
    if (!courante()) return
    setLectureCaisse(lectureDeLaCaisse)
    // La caisse hors de la base, elle ne lit rien (`null`) : la fiche d'un mouvement est celle d'hier.
    const repriseLue = await lireLaRepriseDeLaCaisse(dossierId, lectureDeLaCaisse.enBase)
    if (!courante()) return
    setRepriseDeLaCaisse(repriseLue)
    // Ne rejette jamais ; le drapeau baissé, « sans objet » sans toucher au réseau. Posée, elle aussi, avant le relevé lu.
    const detteLue = await lireLaDetteReprise(dossierId)
    if (!courante()) return
    setDetteReprise(detteLue)

    // Les pièces encore à valider sont chargées elles aussi : c'est justement sur elles que porte
    // l'appariement certain (voir lib/appariementBanque.ts), qui sert à les valider plutôt qu'à
    // attendre qu'elles le soient. Les propositions ligne à ligne existantes restent, elles,
    // limitées aux pièces déjà validées — voir `piecesValidees`.
    // Lue par tranches, triée sur un ordre TOTAL (voir lib/lectureComplete.ts). Tronquée, cette
    // liste ne rend pas « moins de pièces » : elle retire des CANDIDATS au rapprochement, donc des
    // mouvements restent sans pièce en face alors que la pièce existe — et l'écran ne dit rien,
    // parce qu'un mouvement non rapproché est exactement ce qu'il affiche quand tout va bien.
    const lecturePieces = await lireTout<Piece>((debut, fin) =>
      supabase.from('pieces').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).in('statut', ['a_valider', 'validee'])
        .order('id').range(debut, fin),
    )
    if (!courante()) return
    const piecesData = lecturePieces.lignes
    setPiecesIncompletes(lecturePieces.complete ? null : lecturePieces.motif)

    const lectureCotisations = await lireTout<CotisationDeclaree>((debut, fin) =>
      supabase.from('cotisations_declarees').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    )

    // Une règle par motif ajouté à la main : la liste ne se vide jamais et grandit à chaque
    // import. Tri TOTAL — `motif` est saisi, donc pas unique.
    const lectureRegles = await lireTout<RegleBancaireIgnoree>((debut, fin) =>
      supabase.from('regles_bancaires_ignorees').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('motif').order('id').range(debut, fin),
    )
    if (!courante()) return
    // Troisième drapeau, et sa conséquence n'est celle d'aucun des deux autres. Les cotisations sont
    // des CANDIDATES au rapprochement automatique et alimentent le compte « sans mouvement » ; les
    // règles, elles, décident du `statut` ÉCRIT EN BASE à l'import d'un relevé
    // (`statutPourMouvement`). Une liste de règles tronquée n'affiche donc pas seulement de travers :
    // elle importe des mouvements « à traiter » qu'une règle couvre, et aucun rechargement ne le
    // répare ensuite.
    setReferencesIncompletes(
      [lectureCotisations, lectureRegles].find((l) => !l.complete)?.motif ?? null,
    )

    // Les catégories du dossier et celles de tout le cabinet (`dossier_id` nul) : un `eq` seul écarterait
    // les secondes, qui sont justement celles par défaut.
    const lectureCategories = await lireTout<Categorie>((debut, fin) =>
      supabase.from('categories').select('*', { count: 'exact' })
        .or(`dossier_id.eq.${dossierId},dossier_id.is.null`).order('ordre').order('id').range(debut, fin),
    )
    if (!courante()) return
    setCategoriesIncompletes(lectureCategories.complete ? null : lectureCategories.motif)

    // Une règle par motif et par sens : la liste grandit à chaque règle retenue. Tri TOTAL.
    const lectureReglesAffectation = await lireTout<RegleAffectationBancaire>((debut, fin) =>
      supabase.from('regles_affectation_bancaire').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('motif').order('sens').order('id').range(debut, fin),
    )
    if (!courante()) return
    setReglesAffectationIncompletes(lectureReglesAffectation.complete ? null : lectureReglesAffectation.motif)

    // Un emprunt par ligne de la carte Financement. Tri TOTAL : deux emprunts peuvent commencer le même jour.
    const lectureEmprunts = await lireTout<Emprunt>((debut, fin) =>
      supabase.from('emprunts').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('date_debut').order('id').range(debut, fin),
    )
    if (!courante()) return
    setEmpruntsIncomplets(lectureEmprunts.complete ? null : lectureEmprunts.motif)

    // Deux parts ou plus par mouvement ventilé. Tri TOTAL sur l'identifiant.
    const lectureVentilations = await lireTout<VentilationBancaire>((debut, fin) =>
      supabase.from('ventilations_bancaires').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    )
    if (!courante()) return
    setVentilationsIncompletes(lectureVentilations.complete ? null : lectureVentilations.motif)

    // Deux parts ou plus par virement qui règle plusieurs pièces. Tri TOTAL sur l'identifiant.
    const lectureReglements = await lireTout<ReglementGroupe>((debut, fin) =>
      supabase.from('reglements_groupes').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    )
    if (!courante()) return
    setReglementsIncomplets(lectureReglements.complete ? null : lectureReglements.motif)

    // Une déclaration par période déposée. Tri TOTAL : deux déclarations ne partagent pas une période, mais l'ordre de
    // départage ne doit dépendre de rien.
    const lectureDeclarations = await lireTout<DeclarationTva>((debut, fin) =>
      supabase.from('declarations_tva').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('periode_debut').order('id').range(debut, fin),
    )
    if (!courante()) return
    setDeclarationsTvaIncompletes(lectureDeclarations.complete ? null : lectureDeclarations.motif)

    const lectureFigees = await lirePiecesFigees(dossierId)
    const lectureLettrages = await lireLettragesManuels(dossierId, modele.plan)

    // Best-effort : un contrôle illisible ne doit pas empêcher l'écran de s'afficher, mais l'échec
    // est journalisé plutôt qu'avalé — une liste vide se lirait sinon « aucun écart ».
    const controles = await chargerControlesReleves(dossierId).catch((err) => {
      console.error(err)
      return null
    })
    if (!courante()) return

    setLignes(lignesData)
    // Les comptes bancaires se relisent avec le relevé, après lui (relecture adverse du 27/11/2026, lib/useBanquesDuDossier.ts).
    relireLesComptesDuReleve()
    setPieces(piecesData ?? [])
    setCotisations(lectureCotisations.lignes)
    setCategories(lectureCategories.lignes)
    setRegles(lectureRegles.lignes)
    setReglesAffectation(lectureReglesAffectation.lignes)
    setEmprunts(lectureEmprunts.lignes)
    setVentilations(lectureVentilations.lignes)
    setReglements(lectureReglements.lignes)
    setPiecesFigees(lectureFigees)
    setLettragesManuels(lectureLettrages)
    setDeclarationsTva(lectureDeclarations.lignes)
    const envois = await lireLesEnvoisDuClient(dossierId)
    const accesLus = await lireLesAccesDuReleve(dossierId)
    if (!courante()) return

    setControlesReleves(controles)
    setEnvoisDuClient(envois)
    setAccesDuReleve(accesLus)
    setLectureVentes(lectureDesVentes)
    setPontDuReleve(lectureDuPont)
    setLoading(false)
  }

  useEffect(() => {
    load()
  }, [dossierId, ventesParLesFactures])

  // Ce que l'onglet sait des ventes facturées de son relevé, et ce qui retient alors tout geste et tout lot (nul : rien).
  const ventes = useMemo(
    () => ventesDuReleve(ventesParLesFactures, dossierId, lectureVentes, accesDuReleve.acces),
    [ventesParLesFactures, dossierId, lectureVentes, accesDuReleve],
  )
  const ventesRetenues = retenueDuReleve(ventes)
  const venteDe = (id: string) => (ventes.etat === 'lue' ? ventes.mouvements.get(id) ?? null : null)
  // Les mouvements qu'aucun lot ne prend (étape VF5a2) : classés par leurs encaissements ou réservés à eux, chacun avec les
  // mots de la garde. Vide tant que les ventes ne sont pas lues en entier — `ventesRetenues` suspend alors chaque lot.
  // Et, depuis l'étape C3b, les crédits dont le libellé dit un versement d'espèces, dans un dossier qui tient une caisse — ou
  // peut-être : lue en partie, ou pas encore revenue, ne rien savoir écarte, ce qui ne perd rien (lib/controlesDeLaCaisse.ts).
  // Un symptôme, jamais une preuve : le versement se classe sur la caisse depuis sa fiche. La caisse absente n'écarte rien.
  // Les espèces des factures d'un dossier basculé, telles que ses ventes lues en entier les rendent : elles disent aussi que le
  // dossier tient une caisse (C6-Q1), même sans opération saisie — pour les lots ici, et pour la fiche plus bas.
  const caisseDuReleve = useMemo(() => operationsDeCaisseDuDossier(lectureCaisse, dossierId), [lectureCaisse, dossierId])
  const especesDeLaCaisse = useMemo((): EspecesDesFactures => !ventesParLesFactures ? { etat: 'sans_objet' }
    : lectureVentes?.etat === 'lue' && lectureVentes.dossierId === dossierId
      ? { etat: 'lues', encaissements: lectureVentes.sources.encaissements, factures: lectureVentes.sources.factures }
      : { etat: 'incomplete', motif: lectureVentes?.etat === 'incomplete' ? lectureVentes.motif : 'les ventes facturées ne sont pas encore lues' },
  [ventesParLesFactures, lectureVentes, dossierId])
  // Et la reprise et le relevé (la relecture du 31/10/2026) : un solde repris au compte de la caisse DU PLAN, ou un mouvement
  // classé sur ce compte, disent aussi que le dossier tient une caisse — le relevé importé avant le brouillard. Chacun lu en
  // entier, sinon il ne dit rien (« peut-être »). Les mêmes pour les lots ici et pour la fiche plus bas.
  const repriseEtReleve = useMemo(() => repriseEtReleveDeBanque({
    dossierId, ouvertures: repriseDeLaCaisse, releve: lignes, releveIncomplet: lignesIncompletes, modele,
  }), [dossierId, repriseDeLaCaisse, lignes, lignesIncompletes, modele])
  // PLUSIEURS COMPTES BANCAIRES (lot MCB3 ; lib/virementsInternes.ts) : les comptes du dossier, lus pour que la fiche d'un
  // mouvement dise le sien, et le virement entre deux comptes du praticien — un débit sur l'un, le crédit du même montant sur
  // l'autre, à trois jours au plus —, reconnu au relevé SEUL, proposé dans la fiche et écarté de tout lot tant qu'il n'est pas
  // confirmé. Drapeau `COMPTES_BANCAIRES_PREVUS` baissé : `sans_objet`, rien ne se lit, aucune paire, la fiche d'hier. La
  // lecture est gardée avec le dossier qu'elle lit, et se refait à chaque relecture du relevé, après lui (`load`, plus haut,
  // où le hook est appelé) — lue une fois au montage, elle ne connaissait pas un compte créé ailleurs ensuite (relecture
  // adverse du 27/11/2026).
  // La jambe de banque d'un mouvement (MCB5, lib/banqueDuMouvement.ts) : celle de son compte bancaire quand il tient son
  // propre 512 à sa date, celle du rôle sinon. Drapeau baissé, ou aucun compte qui tienne le sien : le modèle lui-même,
  // l'écriture d'hier. Des comptes illisibles retiennent l'écriture, dite avant l'appel.
  const banquesDesMouvements = useMemo(() => banquesDuDossier(lectureDesComptesDuReleve, modele.plan), [lectureDesComptesDuReleve, modele.plan])
  // Le refus que la fiche d'un mouvement dit avant le clic quand sa banque ne se sait pas (nul : elle se sait) — un compte que
  // la lecture ne rend pas, ou des comptes illisibles. Tus pendant la première lecture des comptes, l'affaire d'un instant :
  // un geste s'y refuse encore au clic.
  function refusDeLaBanqueDe(ligne: LigneBancaire): string | null {
    if (lectureDesComptesDuReleve.etat === 'en_cours') return null
    const p = planDuMouvement(modele.plan, ligne, banquesDesMouvements)
    return 'refus' in p ? p.refus : null
  }
  function modeleDe(ligne: LigneBancaire): ModeleComptable | null {
    const m = modeleDuMouvement(modele, ligne, banquesDesMouvements)
    if ('refus' in m) { window.alert(m.refus); return null }
    return m.modele
  }
  // Les ruptures de la suite des soldes, sur un relevé lu en entier seulement : un mouvement non lu ferait dire une rupture.
  // Compte après compte (MCB4, lib/releveParCompte.ts) : deux relevés de deux comptes ne se suivent jamais, et la rupture dit
  // son compte dès deux. Muettes tant que les comptes ne sont pas lus en entier ; drapeau baissé, une part, comme hier.
  const rupturesDuReleve = useMemo(() => {
    if (controlesReleves === null || lignesIncompletes) return []
    const releve = releveParCompte(lectureDesComptesDuReleve, lignes, controlesReleves)
    return releve.etat === 'parts' ? rupturesDesReleves(jonctionsParCompte(releve.parts)) : []
  }, [controlesReleves, lignes, lignesIncompletes, lectureDesComptesDuReleve])
  // REL-BQ1-Q4 (A) : les relevés qui ne tiennent plus depuis leur import (lib/relevesQuiNeTiennentPlus.ts), sur un relevé et des
  // contrôles lus en entier, compte après compte, le drapeau `COUVERTURE_RELUE_PREVUE` levé seulement ; baissé, rien (l'écran
  // d'hier). Une part qu'il manque de quoi relire tait tout.
  const relevesQuiNeTiennentPlusDuReleve = useMemo(() => {
    if (!COUVERTURE_RELUE_PREVUE || controlesReleves === null || lignesIncompletes) return []
    const releve = releveParCompte(lectureDesComptesDuReleve, lignes, controlesReleves)
    return releve.etat === 'parts' ? relevesQuiNeTiennentPlus(releve.parts) ?? [] : []
  }, [controlesReleves, lignes, lignesIncompletes, lectureDesComptesDuReleve])
  const virements = useMemo(
    () => virementsInternes(lignes, lectureDesComptesDuReleve, modele.plan.virements_internes, mouvementsHorsDesLots(ventes), anneesValidees),
    [lignes, lectureDesComptesDuReleve, modele.plan.virements_internes, ventes, anneesValidees],
  )
  const horsDesLots = useMemo(
    () => virementsInternesHorsDesLots(
      versementsDEspecesHorsDesLots(mouvementsHorsDesLots(ventes), caisseDuReleve, especesDeLaCaisse, repriseEtReleve, lignes),
      virements,
    ),
    [ventes, caisseDuReleve, especesDeLaCaisse, repriseEtReleve, lignes, virements],
  )
  // LA CAISSE QUE LA FICHE D'UN MOUVEMENT JUGE (étape C4 ; lib/caisseEcran.ts) : absente tant que la table n'est pas en base ;
  // sinon rejouée sur la caisse, la reprise, le relevé ENTIER de l'onglet et — pour un dossier basculé — les espèces des factures
  // (plus haut) que ses ventes lues en entier rendent. Une entrée pas lue en entier, et la fiche ne classe rien sur la caisse.
  const caisseDuRelevePourLaFiche = useMemo(() => caisseDeBanque({
    dossierId, caisse: lectureCaisse, ouvertures: repriseDeLaCaisse, releve: lignes, releveIncomplet: lignesIncompletes,
    especes: especesDeLaCaisse, modele,
  }), [dossierId, lectureCaisse, repriseDeLaCaisse, lignes, lignesIncompletes, especesDeLaCaisse, modele])
  // LES PAIEMENTS DE L'ASSURANCE MALADIE ET LEURS ASSOCIATIONS AU RELEVÉ (conception 53, NOE5b) : une lecture, tenue ici,
  // que la section NOEMIE, la fiche d'un crédit et les candidats d'une vente lisent ensemble. Rien ne se lit sous le drapeau
  // de NOE3 baissé ; sous celui de NOE5 baissé, aucune association n'existe (la table non plus), et rien ne se calcule. Un
  // crédit associé n'est candidat d'aucune vente (NOE5-Q4 (A)) ; des associations illisibles, et aucun crédit ne se propose
  // à une vente. Le relevé ne se dit lu en entier qu'hors d'une lecture en vol : avant, tout paiement paraîtrait sans crédit.
  const paiementsAssuranceMaladie = useLesPaiementsAssuranceMaladie(dossierId, 'cabinet')
  // Sur un code NAF de santé ou de la liste fermée (NOE4-Q1 (C), NOE4Q1-Q1 (B)), ou dès qu'un import est lu (NOE4Q1-Q2 (A)) :
  // hors de là, ni la section ni la fiche d'un crédit n'OFFRENT l'association ; la lecture, elle, continue — un crédit déjà
  // associé reste hors des candidats d'une vente.
  // L'association d'un crédit dans sa fiche suit la section : sous le module de l'assurance maladie seul (OPT3), comme la
  // section de l'onglet ; fermé, la fiche n'en dit rien (sectionsDesModules.test.ts, l'exception AssociationDansLaFiche).
  const importsDeLaSection = importsDeLaLecture(paiementsAssuranceMaladie.lu, dossierId)
  const associationOfferte = estOuvert('assurance_maladie', modulesOuverts)
    && sectionAssuranceMaladie(codeNaf, importsDeLaSection).offerte
  // LE TIERS D'UNE PIÈCE « AUTRE » D'UN DOSSIER DE SANTÉ (PATIENT-FEC-Q1, lib/tiersDesPiecesEnSante.ts) : la contrepartie qu'un
  // rapprochement écrit se compose sur la pièce préparée (`pieceAuxEcritures`). La règle reçoit le code NAF de la page et ce que
  // la section a lu des imports (un import fait ici le prouve) ; le drapeau baissé, la règle d'hier, rien de lu de plus. Levée et
  // pas encore lue, aucun rapprochement ne part (les deux lots retenus, « Associer » et le règlement groupé refusés au clic).
  const tiersDesPieces = useRegleDuTiersDesPieces(dossierId, codeNaf, importsDeLaSection)
  const associesAssuranceMaladie = useMemo(
    () => associesPourLesVentes(ASSOCIATIONS_ASSURANCE_MALADIE_PREVUES, paiementsAssuranceMaladie.lu),
    [paiementsAssuranceMaladie.lu],
  )
  const rapprochementAssuranceMaladie = useMemo(
    () => rapprochementDeLOnglet(ASSOCIATIONS_ASSURANCE_MALADIE_PREVUES, paiementsAssuranceMaladie.lu,
      { lignes, complet: !loading && lignesIncompletes === null }, ventes, anneesValidees, aujourdHuiAParis()),
    [paiementsAssuranceMaladie.lu, lignes, loading, lignesIncompletes, ventes, anneesValidees],
  )

  // LES CANDIDATS DE LA VENTE (étape VF5e ; lib/mouvementsDesVentes.ts) : les factures sources ouvertes et les encaissements
  // enregistrés sans mouvement, jugés sur la même lecture. Aucun tant que les ventes ne sont pas lues en entier. Le lot des
  // règles les apprend par `justificatifPossible` (« à rapprocher ») ; les trois autres lots — le rapprochement automatique,
  // « Valider et rapprocher », la règle d'ignorance — ne prennent pas un mouvement qu'ils justifient peut-être : rapproché
  // d'une pièce ou ignoré, il ne pourrait plus être cité par l'encaissement qui l'attend.
  const candidats = useMemo(
    () => candidatsDeLaVente(ventes, lectureVentes, anneesValidees, associesAssuranceMaladie),
    [ventes, lectureVentes, anneesValidees, associesAssuranceMaladie],
  )
  const horsDesLotsEtCandidats = useMemo(
    () => horsDesLotsAvecLesCandidats(horsDesLots, candidats, lignes),
    [horsDesLots, candidats, lignes],
  )

  // Les propositions ligne à ligne et le bouton « tout rapprocher » historiques ne portent que sur
  // des pièces déjà relues par le cabinet : rapprocher sur de l'OCR non validé reviendrait à écrire
  // une écriture comptable sur un montant que personne n'a confirmé.
  const piecesValidees = useMemo(() => pieces.filter((p) => p.statut === 'validee'), [pieces])
  // EN TRÉSORERIE, LA NOTE DE FRAIS DE L'EXPLOITANT NE JUSTIFIE AUCUN MOUVEMENT (conception 58, § 2.1 ;
  // lib/noteDeFraisEnTresorerie.ts) : ni proposée, ni rapprochée par un lot. Son remboursement est un mouvement personnel.
  const justificatifsDuReleve = useMemo(() => horsDesNotesDeLExploitant(piecesValidees, modele.mode), [piecesValidees, modele.mode])
  // Les paiements de chaque pièce : les mouvements rapprochés d'elle, les parts des virements qui en
  // règlent plusieurs, et ce que les virements mixtes paient des exemplaires (étape VF5h) (lib/rattachement.ts). Une
  // pièce payée, en tout ou en partie, n'est plus candidate : une pièce réglée par la part d'un virement groupé se
  // laisserait sinon rapprocher d'un second mouvement. Les parts des virements mixtes viennent des ventes facturées lues
  // en entier de CE dossier ; aucune pour un dossier qui n'a pas basculé — sans facture source, aucun mouvement n'est
  // classé par ses encaissements —, ni tant qu'elles ne sont pas lues : l'onglet retient alors tout geste et tout lot
  // (`retenueDuReleve`).
  const encaissees = useMemo(() => (lectureVentes?.etat === 'lue' && lectureVentes.dossierId === dossierId
    ? partsEncaissees(dossierId, lectureVentes.sources.encaissements, lectureVentes.sources, lectureVentes.sources.exemplaires)
    : []), [lectureVentes, dossierId])
  // Et les paiements de pièces par la caisse (étape C9a), de la même lecture de la caisse : AUCUN tant que la migration
  // n'est pas en base (`PAIEMENT_PAR_LA_CAISSE_EXPORTE`). Nuls — la caisse pas encore revenue, ou lue en partie —, une pièce
  // payée en espèces paraîtrait sans paiement : les lots qui jugent un paiement se suspendent (`paiementsDeLaCaisseIncomplets`).
  const paiementsDeLaCaisse = useMemo(() => paiementsParLaCaisseDuDossier(lectureCaisse, dossierId), [lectureCaisse, dossierId])
  const paiementsDeLaCaisseIncomplets = paiementsDeLaCaisse === null
    ? 'les paiements de pièces par la caisse ne sont pas encore lus en entier' : null
  const paiements = useMemo(
    () => paiementsDesPieces(lignes, reglements, encaissees, paiementsDeLaCaisse ?? []),
    [lignes, reglements, encaissees, paiementsDeLaCaisse],
  )
  // L'EXEMPLAIRE D'UNE FACTURE SOURCE NE JUSTIFIE AUCUN MOUVEMENT (étape VF6d ; lib/lotsDeLaJumelleInversee.ts) : la base refuse
  // qu'il soit rapproché ou réglé par une part d'un virement groupé (G4). Les factures sont celles des ventes facturées lues en
  // entier de CE dossier ; aucune pour un dossier qui n'a pas basculé — la base y refuse toute facture source —, ni tant
  // qu'elles ne sont pas lues : l'onglet retient alors tout geste et tout lot (`retenueDuReleve`).
  const facturesDesVentes = lectureVentes?.etat === 'lue' && lectureVentes.dossierId === dossierId ? lectureVentes.sources.factures : null
  const exemplairesDesSources = useMemo(
    () => (facturesDesVentes ? exemplairesDesSourcesDe(pieces, facturesDesVentes) : AUCUN_EXEMPLAIRE_DE_SOURCE),
    [facturesDesVentes, pieces],
  )
  const facturesSources = exemplairesDesSources.sources
  // CE QUE G3 REFUSERAIT À « VALIDER ET RAPPROCHER » (étape VF6d) : dans un dossier basculé, la validation d'une pièce de vente
  // que le pont rattache à une facture qu'elle ne désigne pas, dont les preuves se contredisent, ou qui n'est ni désignée ni
  // déclarée. Jugé sur les factures des ventes et le pont lus en entier ; sinon, la pièce de vente ne part pas, et la carte
  // dit quelle lecture manque.
  const jugeDeValidation = useMemo(() => jugeDeLaValidation(
    ventesParLesFactures,
    lectureVentes === null ? null
      : facturesDesVentes !== null ? { lignes: [...facturesDesVentes], complete: true, motif: null }
        : { lignes: [], complete: false, motif: lectureVentes.etat === 'incomplete' ? lectureVentes.motif : 'une lecture d’un autre dossier' },
    pontDuReleve,
    pieces,
  ), [ventesParLesFactures, lectureVentes, facturesDesVentes, pontDuReleve, pieces])
  // Sur des ventes facturées qui ne sont pas lues en entier, le lot est retenu (`retenueDuReleve`) et son plan d'hier s'affiche,
  // suspendu, sans rien en écarter — comme pour les mouvements réservés (étape VF5a2).
  const refusDeValidation = useMemo(
    () => (ventesRetenues !== null
      ? AUCUN_REFUS_DE_VALIDATION
      : refusDeValidationDesPieces(pieces.filter((p) => p.statut !== 'validee'), jugeDeValidation)),
    [ventesRetenues, pieces, jugeDeValidation],
  )
  const piecesRapprochees = useMemo(() => piecesPayees(paiements), [paiements])
  // UNE PIÈCE QU'UN LETTRAGE FAIT À LA MAIN SOLDE N'ATTEND PLUS DE MOUVEMENT BANCAIRE : en engagement, une facture lettrée
  // avec son avoir est réglée sans paiement. Comptée « sans mouvement », et surtout parmi les montants introuvables en
  // banque, elle porterait une alerte en erreur qu'aucun paiement ne viendrait éteindre. Seul un lettrage qui TIENT compte
  // — revérifié sur les écritures, sur les mêmes pièces que la Checklist (validées et à valider) : un lettrage qui ne se
  // solde plus laisse sa facture attendre son paiement. Rien en trésorerie, où rien ne se lettre.
  const lettreesALaMain = useMemo(
    () => piecesLettreesALaMain(etatsDesLettragesManuels(lettragesManuels.ecritures, pieces, lettragesManuels.lettrages, modele)),
    [lettragesManuels, pieces, modele],
  )
  // L'exemplaire d'une facture source n'attend aucun mouvement : sa vente se règle par les encaissements de sa facture.
  // Mémoïsée parce que `piecesMontantSuspect` en dépend : recréée à chaque rendu, elle relançait la recherche de chaque
  // montant dans le relevé entier à chaque frappe dans la recherche (le banc de charge, 27/11/2026).
  // Hors des notes de frais de l'exploitant en trésorerie (`justificatifsDuReleve`, L1) : elles ne se rapprochent d'aucun
  // mouvement, et leur montant n'a pas à se trouver dans le relevé — la Vue d'ensemble les écarte de même (`montant-suspect`).
  const piecesSansMouvement = useMemo(() => justificatifsDuReleve.filter((p) =>
    !piecesRapprochees.has(p.id) && !lettreesALaMain.has(p.id) && !exemplaireDUneSource(p, facturesSources)),
  [justificatifsDuReleve, piecesRapprochees, lettreesALaMain, facturesSources])
  // EN TRÉSORERIE, UNE PIÈCE QUI PORTE ELLE-MÊME UNE ÉCRITURE VALIDÉE NE SE RAPPROCHE PLUS. Son écriture s'équilibre déjà
  // sans paiement — une note de frais, face au compte de l'exploitant —, et la rapprocher la redaterait au paiement, ce
  // que la base refuse, pendant que la 2035 de l'exercice suivant la compterait une seconde fois. Le remboursement d'une
  // telle note est un mouvement personnel. EN ENGAGEMENT, une facture validée se règle normalement : son règlement
  // s'écrit à la date du mouvement, sans toucher à la facture. Une pièce figée seulement par le bien qu'elle justifie
  // reste proposée : son paiement, quand il vient après, s'écrit après la frontière.
  const piecesFigeesHorsRapprochement = useMemo(
    () => (modele.mode === 'tresorerie' ? piecesFigees.avecEcritureValidee : new Set<string>()),
    [modele.mode, piecesFigees],
  )
  const piecesHorsRapprochement = useMemo(
    () => (piecesFigeesHorsRapprochement.size === 0
      ? piecesRapprochees
      : new Set([...piecesRapprochees, ...piecesFigeesHorsRapprochement])),
    [piecesRapprochees, piecesFigeesHorsRapprochement],
  )
  // Sous-ensemble plus grave que la simple absence de rapprochement : un montant qui n'apparaît nulle
  // part dans le relevé, à AUCUNE date, signale soit un relevé incomplet soit un montant faux — voir
  // lib/appariementBanque.ts. Calculé sur TOUTES les lignes importées, pas seulement les non
  // rapprochées : le contrôle porte sur l'existence du montant dans le fichier, pas sur sa disponibilité.
  const piecesMontantSuspect = useMemo(
    () => piecesMontantIntrouvableEnBanque(piecesSansMouvement, lignes),
    [piecesSansMouvement, lignes],
  )
  const cotisationsRapprochees = useMemo(
    () => new Set(lignes.map((l) => l.cotisation_id).filter((id): id is string => id != null)),
    [lignes],
  )
  const cotisationsSansMouvement = cotisations.filter((c) => !cotisationsRapprochees.has(c.id))
  // L'ÉCHÉANCE QUI CHANGERAIT D'EXERCICE DE COMPTE (COTISR-Q1 (B), suite du 02/12/2026) : la phrase de l'onglet Cotisations, par la
  // même fonction et sur la même règle des exercices (`exercicesDesEcheances`), dite dans la fiche avant le geste. Sur un relevé et
  // des échéances lus EN ENTIER seulement — un paiement non lu ferait paraître une échéance libre — ; nulle sinon, rien d'affirmé.
  const changementDExercice = useMemo(() => {
    if (loading || lignesIncompletes !== null || referencesIncompletes !== null) return null
    const paiementDe = new Map(lignes.flatMap((l) => (l.cotisation_id ? [[l.cotisation_id, l] as const] : [])))
    const exercices = exercicesDesEcheances((c) => paiementDe.get(c.id) ?? null, anneesValidees)
    return (c: CotisationDeclaree) => avisDuChangementDExercice(c, exercices)
  }, [loading, lignesIncompletes, referencesIncompletes, lignes, anneesValidees])
  // LES PROPOSITIONS DE CHAQUE MOUVEMENT À TRAITER (lib/propositionsDuReleve.ts) : la pièce, l'échéance et la récurrence que la
  // liste et la fiche disent, par les critères de lib/appariementBanque.ts — les mêmes que « Tout rapprocher », par
  // construction. La pièce proposée est la première candidate ; la fiche montre de toute façon TOUTES les pièces triées par
  // score, et propose de voir le justificatif avant de confirmer. Calculées une fois par changement de leurs données : la
  // liste les posait ligne à ligne à chaque rendu, donc à chaque frappe dans la recherche (le banc de charge, 27/11/2026).
  const propositions = useMemo(
    () => propositionsDuReleve({
      lignes, justificatifs: justificatifsDuReleve, piecesHorsRapprochement, facturesSources, cotisations, cotisationsRapprochees,
    }),
    [lignes, justificatifsDuReleve, piecesHorsRapprochement, facturesSources, cotisations, cotisationsRapprochees],
  )
  const recurrenceDe = (ligne: LigneBancaire) => propositions.get(ligne.id)?.recurrence ?? null
  // Les pièces, les échéances, les catégories et les emprunts par identifiant, pour la pastille de chaque ligne de la liste.
  const piecesParId = useMemo(() => new Map(pieces.map((p) => [p.id, p])), [pieces])
  const cotisationsParId = useMemo(() => new Map(cotisations.map((c) => [c.id, c])), [cotisations])
  const categoriesParId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const empruntsParId = useMemo(() => new Map(emprunts.map((e) => [e.id, e])), [emprunts])
  // Ce que le relevé a payé de chaque déclaration de TVA, et ce qu'il lui a remboursé — calculé une fois, pour la liste,
  // la fiche d'un mouvement et le lot des règles.
  const suivisTva = useMemo(() => suiviDesDeclarations(declarationsTva, lignes), [declarationsTva, lignes])
  // La période de la déclaration qu'un mouvement paie, pour sa pastille — rien quand elle n'a pas été lue.
  const periodesDesDeclarations = useMemo(
    () => new Map(declarationsTva.map((d) => [d.id, libellePeriode(d.periode_debut, d.periode_fin)])),
    [declarationsTva],
  )
  const declarationPayee = (l: LigneBancaire) => (l.declaration_tva_id ? periodesDesDeclarations.get(l.declaration_tva_id) ?? null : null)


  // Mois proposés dans le filtre : seulement ceux qui existent réellement dans l'année déjà
  // sélectionnée (et le statut déjà filtré) — jamais les 12 mois de l'année par défaut, dont la
  // plupart seraient vides sur un dossier récent.
  const lignesAnneeEtStatut = lignes.filter((l) => {
    if (filter !== 'toutes' && l.statut !== filter) return false
    if (anneeFilter !== 'toutes' && anneeDe(l.date) !== anneeFilter) return false
    return true
  })
  // Le mois CHOISI y reste, même quand plus aucun mouvement du statut filtré n'y tombe (le dernier mouvement de juin traité sous
  // « Non rapprochés ») : retiré des boutons, il restait en vigueur, caché, et la liste se disait vide sans montrer pourquoi
  // (relecture adverse du 12/12/2026).
  const moisDisponibles = [...new Set([
    ...lignesAnneeEtStatut.map((l) => (moisDe(l.date) - 1)), ...(moisFilter === 'tous' ? [] : [moisFilter]),
  ])].sort((a, b) => a - b)

  // Le compteur de la barre de recherche compare ce qui est comparable : `avantRecherche` porte déjà
  // les filtres Statut/Année/Mois, la recherche ne fait que réduire cet ensemble-là.
  // « Proposés par le client » s'ajoute aux filtres de l'écran, AVANT la recherche : il ne filtre que l'affichage — ni les
  // totaux, ni le contrôle de solde, ni les lots, qui partent du relevé entier — et « N sur M » compte M après lui.
  const filtreDesProposes = etatDuFiltreProposes(envoisDuClient)
  const proposesParLeClient = useMemo(() => mouvementsProposesParLeClient(envoisDuClient), [envoisDuClient])
  const avantRecherche = lignesAnneeEtStatut.filter(
    (l) => (moisFilter === 'tous' || (moisDe(l.date) - 1) === moisFilter)
      && gardeParLeFiltre(envoisDuClient, filtreProposes, proposesParLeClient, l.id),
  )
  const filtered = avantRecherche.filter((l) =>
    correspondALaRecherche([l.libelle, l.montant, l.date, formatDate(l.date)], rechercheDifferee),
  )
  // LE TRI CHOISI PAR UN CLIC SUR UN EN-TÊTE (16/11/2026) : il ordonne les lignes dessinées et le « précédent / suivant »
  // de la fiche d'un mouvement, rien d'autre — les lots, les totaux et le compteur restent sur les listes d'avant.
  const affiches = trierLignes(filtered, COLONNES_DES_MOUVEMENTS, triMouvements)

  // UN SEUL verrou pour toutes les écritures de rapprochement de l'écran : le lot « sans doute
  // possible », « Tout rapprocher automatiquement » et les actions du panneau d'un mouvement. Tant que
  // le rapprochement vivait dans une fenêtre qui recouvrait l'écran, on ne pouvait pas lancer un lot
  // en arbitrant une ligne. Le panneau de droite laisse la liste cliquable à côté — c'est tout son
  // intérêt — donc les deux peuvent désormais se croiser sur le même mouvement, et deux écritures qui
  // se croisent laissent une contrepartie banque pour une pièce que le mouvement ne désigne plus.
  //
  // Un `useRef` posé avant tout `await` (un état React ne prend effet qu'au rendu suivant, deux clics
  // du même rendu passeraient), relâché dans un `finally` — et APRÈS la relecture du relevé : relâché
  // avant, le panneau montrerait encore « Associer cette pièce » sur un mouvement déjà rapproché le
  // temps que la relecture revienne, et un second clic referait le rapprochement.
  const ecritureEnCours = useRef(false)
  const [actionMouvementEnCours, setActionMouvementEnCours] = useState(false)
  // Le reflet à l'écran du verrou unique, quelle que soit l'écriture qui le tient : la section des paiements de l'assurance
  // maladie se dit occupée pendant toute écriture du relevé (BANQ-VERROU-Q1 (A)).
  const [ecritureDuReleveEnCours, setEcritureDuReleveEnCours] = useState(false)

  // `ecrire` rend `true` quand il a écrit quelque chose, OU quand la base a refusé — c'est alors seulement qu'on relit le
  // relevé. Un refus de la base dit le plus souvent une fiche en retard (le mouvement changé ou supprimé depuis un autre
  // écran) : restée sur l'état lu, elle offrait les mêmes gestes, refusés de nouveau jusqu'au rechargement de la page
  // (relecture adverse du 12/12/2026). Seul un refus de l'écran, dit avant tout appel, rend `false`.
  // Une exception est dite, et suivie d'une relecture : une écriture interrompue a pu aller à mi-chemin,
  // et le panneau ne doit pas rester sur un état qu'on ne connaît plus. Elle ne remonte pas au-delà :
  // un gestionnaire de clic d'où s'échappe une exception n'affiche rien (voir CLAUDE.md, les deux
  // modales d'import qui avalaient celle de `chargerHashsExistants`).
  async function sousVerrou(marquer: (enCours: boolean) => void, ecrire: () => Promise<boolean>) {
    if (ecritureEnCours.current) return
    ecritureEnCours.current = true
    marquer(true)
    setEcritureDuReleveEnCours(true)
    try {
      if (await ecrire()) await load()
    } catch (err) {
      window.alert(echecDuGeste(`L'opération n'a pas pu aller à son terme`, err))
      await load()
    } finally {
      ecritureEnCours.current = false
      marquer(false)
      setEcritureDuReleveEnCours(false)
    }
  }

  function agirSurMouvement(ecrire: () => Promise<boolean>) {
    return sousVerrou(setActionMouvementEnCours, ecrire)
  }

  // « DEMANDER AU CLIENT » (espace client, étape P9b) : la question s'écrit par `ecrire_precision_mouvement` SEULE — la base
  // en déduit l'origine (« cabinet ») et l'auteur —, sous le verrou des écritures de l'écran, relâché après la relecture qui
  // remet le fil à l'écran. Rend vrai quand elle est écrite : la fiche n'efface son brouillon qu'alors ; un second clic
  // pendant l'écriture ne part pas (`sousVerrou`), et son brouillon reste.
  async function demanderAuClient(ligneId: string, texte: string): Promise<boolean> {
    let ecrite = false
    await sousVerrou(setActionMouvementEnCours, async () => {
      const { error } = await supabase.rpc('ecrire_precision_mouvement', argumentsDeLaPrecision(dossierId, ligneId, texte))
      if (error) {
        window.alert(echecDuGeste(`La question n’a pas été enregistrée`, error, 'raison inconnue'))
        return false
      }
      ecrite = true
      return true
    })
    return ecrite
  }

  // « ÉCARTER CETTE PROPOSITION » (P9B-Q1) : `retirer_proposition` SEULE (accès, proposition du dossier, auteur ou cabinet,
  // pas déjà retirée), sous le verrou des écritures de l'écran, relâché après la relecture qui remet la fiche à jour.
  // Un refus de la base est dit ET suivi d'une relecture : le plus probable est une fiche en retard (la proposition déjà
  // retirée par le client entre-temps), et la relecture la remet d'aplomb.
  // ASSOCIER ET DÉFAIRE UN PAIEMENT DE L'ASSURANCE MALADIE (NOE5b) : le cabinet seul, par les deux fonctions de la base, tout
  // ou rien. Un groupe de la fiche, ou le lot de la section — le même appel : le i-ème paiement au i-ème mouvement. Le refus
  // de la base se dit sous ses mots, puis on relit : le plus probable est une fiche en retard.
  // SOUS LE VERROU UNIQUE DU RELEVÉ (BANQ-VERROU-Q1 (A), BANQUE-AMVERROU-Q1 (A), 12/12/2026) : ils tenaient un verrou à eux, et
  // une association lancée au même instant qu'un « Affecter » sur le même crédit partaient toutes deux ; après elle, seuls les
  // paiements étaient relus, jamais le relevé. Désormais `sousVerrou`, comme toute écriture de l'onglet : les associations PUIS
  // le relevé relus, après un succès comme après un refus ou une coupure, avant que le verrou ne se relâche.
  const [associationAssuranceMaladieOccupee, setAssociationAssuranceMaladieOccupee] = useState(false)
  const [erreurAssuranceMaladie, setErreurAssuranceMaladie] = useState<string | null>(null)
  const [messageAssuranceMaladie, setMessageAssuranceMaladie] = useState<string | null>(null)

  async function ecrireAssuranceMaladie(fonction: string, parametres: Record<string, unknown>, repli: string, apres: string, peutEtre: string) {
    if (ecritureEnCours.current) return
    setErreurAssuranceMaladie(null)
    setMessageAssuranceMaladie(null)
    await sousVerrou(setAssociationAssuranceMaladieOccupee, async () => {
      try {
        const { error } = await supabase.rpc(fonction, parametres)
        // Une connexion coupée n'est pas un échec : la base a pu écrire sans que sa réponse revienne (le lot entier, ou rien :
        // un seul appel). La phrase le dit, et la relecture qui suit montre ce qu'il en est ; un second geste ne part pas sur
        // la fiche d'avant (relecture adverse, 12/12/2026).
        if (error) setErreurAssuranceMaladie(gesteDuCabinetCoupe(error, peutEtre) ?? messageErreur(error, repli))
        else setMessageAssuranceMaladie(apres)
      } catch (e) {
        setErreurAssuranceMaladie(gesteDuCabinetCoupe(e, peutEtre) ?? messageErreur(e, repli))
      }
      // Les associations relues, puis le relevé (`sousVerrou`, sur ce `true`) : après un succès comme après un échec, la fiche
      // et la section sont remises d'aplomb avant que le verrou ne se relâche.
      await paiementsAssuranceMaladie.relire()
      return true
    })
  }

  // Le lot part en tranches que la base accepte (au plus 1 000 paires par appel, `tranchesDuLot` ; scen-noemie-annee#1), l'une
  // après l'autre, sous le même verrou : chacune tout ou rien. La première refusée ou coupée arrête les suivantes, et la phrase
  // dit combien de crédits étaient associés avant elle, sur combien (« N sur M »), puis la relecture montre ce qu'il en est.
  function associerAssuranceMaladie(groupes: readonly GroupeAAssocier[]) {
    const n = groupes.length
    const tranches = tranchesDuLot(groupes, PAIRES_PAR_ASSOCIATION_MAX)
    if (tranches.length === 0 || ecritureEnCours.current) return
    setErreurAssuranceMaladie(null)
    setMessageAssuranceMaladie(null)
    void sousVerrou(setAssociationAssuranceMaladieOccupee, async () => {
      let faits = 0
      for (const tranche of tranches) {
        const paires = tranche.flatMap((g) => g.paiementIds.map((paiementId) => ({ paiementId, ligneId: g.mouvementId })))
        const peutEtre = tranche.length > 1 ? 'les associations sont peut-être faites, toutes ou aucune' : 'l’association est peut-être faite'
        const dire = (e: unknown) => {
          const coupe = gesteDuCabinetCoupe(e, peutEtre)
          // Coupée, la tranche est partie : l'arrêt ne la dit pas « non partie » (jour-15#2).
          const arret = arretDuLot(faits, n, coupe === null ? null : tranche.length)
          setErreurAssuranceMaladie([coupe ?? messageErreur(e, 'L’association n’a pas pu se faire.'), arret].filter(Boolean).join(' '))
        }
        try {
          const { error } = await supabase.rpc('associer_paiements_assurance_maladie', {
            p_dossier_id: dossierId, p_paiements: paires.map((p) => p.paiementId), p_lignes: paires.map((p) => p.ligneId),
          })
          if (error) { dire(error); break }
        } catch (e) {
          dire(e)
          break
        }
        faits += tranche.length
      }
      if (faits === n) {
        setMessageAssuranceMaladie(n > 1 ? `${n} crédits associés à leur paiement de l’assurance maladie.` : 'Crédit associé à son paiement de l’assurance maladie.')
      }
      // Les associations relues, puis le relevé (`sousVerrou`, sur ce `true`), après un succès comme après un arrêt.
      await paiementsAssuranceMaladie.relire()
      return true
    })
  }

  function defaireAssuranceMaladie(mouvementId: string) {
    void ecrireAssuranceMaladie('defaire_association_assurance_maladie', { p_dossier_id: dossierId, p_ligne_bancaire_id: mouvementId },
      'L’association n’a pas pu se défaire.', 'Association défaite : ses paiements sont de nouveau libres.', 'l’association est peut-être défaite')
  }

  // LE MODE DE RÈGLEMENT D'UN MOUVEMENT (EXP58-Q1 ; lib/modeDeReglement.ts) : posé, corrigé ou retiré par
  // `poser_modes_de_reglement` SEULE — la base refuse toute autre écriture du mode —, sur le clic du cabinet, sous le verrou
  // des écritures du relevé, relâché après la relecture. L'état se rejuge au clic sur ce que l'onglet a lu (un mouvement figé
  // ou lu sans sa colonne n'écrit rien) ; un refus de la base se dit dans la fiche, sous ses mots, et la relecture suit — le
  // plus probable est une fiche en retard (un exercice validé entre-temps).
  const [erreurModeDeReglement, setErreurModeDeReglement] = useState<{ ligneId: string; message: string } | null>(null)

  async function poserModeDeReglement(ligne: LigneBancaire, mode: ModeDUnMouvement | null) {
    if (ecritureEnCours.current) return
    if (modeDeLaFiche(ligne, dateFigee(ligne.date, anneesValidees), modele.mode, MODE_DE_REGLEMENT_PREVU).etat !== 'ouvert') return
    setErreurModeDeReglement(null)
    await sousVerrou(setActionMouvementEnCours, async () => {
      const { error } = await supabase.rpc('poser_modes_de_reglement', argumentsDuMode(dossierId, ligne.id, mode))
      if (error) setErreurModeDeReglement({ ligneId: ligne.id, message: messageErreur(error, 'raison inconnue') })
      return true
    })
  }

  async function ecarterLaProposition(propositionId: string) {
    await sousVerrou(setActionMouvementEnCours, async () => {
      const { error } = await supabase.rpc('retirer_proposition', argumentsDeRetirer(dossierId, propositionId))
      if (error) window.alert(echecDuGeste(`La proposition n’a pas été écartée`, error, 'raison inconnue'))
      return true
    })
  }

  // LES GESTES DU CABINET SUR UN CRÉDIT D'UN DOSSIER BASCULÉ (ligne 28.65, chantier EC-Q3, étape VF5c ;
  // lib/mouvementsDesVentes.ts, `gestesDuCredit`). Chacun se rejuge au clic sur ce que l'onglet a lu — un geste que la base
  // refuserait a déjà grisé son bouton, et rien ne s'offre sur des ventes facturées qui ne sont pas lues en entier —, se
  // confirme par une phrase qui nomme ce qu'il fait, passe la fonction de la base SEULE, sous le verrou des écritures de
  // l'écran, relâché après la relecture. Un refus de la base est dit ET suivi d'une relecture : le plus probable est une
  // fiche en retard (un encaissement retiré, un classement posé ailleurs), et la relecture la remet d'aplomb.
  //
  // ET SUR UN DÉBIT (étape VF5d ; `gestesDuDebit`) : classer par ses contre-passations, retirer ce classement,
  // rattacher une contre-passation — par les MÊMES fonctions —, ou ouvrir la fenêtre des encaissements sur la
  // contre-passation d'un encaissement — déclaré, ou, depuis l'étape VF5d2, jamais déclaré —, ce débit imposé. L'une des
  // deux fiches rend toujours « aucun » : un mouvement est l'un ou l'autre.
  const gestesDuCreditDe = (ligne: LigneBancaire) =>
    gestesDuCredit(ventes, lectureVentes, ligne, anneesValidees, modele.plan, associesAssuranceMaladie)
  const gestesDuDebitDe = (ligne: LigneBancaire) =>
    gestesDuDebit(ventes, lectureVentes, ligne, anneesValidees, modele.plan, aujourdHuiAParis())
  const gestesDe = (ligne: LigneBancaire) => {
    const credit = gestesDuCreditDe(ligne)
    return credit.etat === 'aucun' ? gestesDuDebitDe(ligne) : credit
  }

  async function classerParEncaissements(ligne: LigneBancaire) {
    const gestes = gestesDe(ligne)
    if (ecritureEnCours.current || gestes.etat !== 'reserve' || gestes.classement.refus !== null) return
    if (!window.confirm(gestes.classement.confirmation)) return
    await sousVerrou(setActionMouvementEnCours, async () => {
      const { error } = await supabase.rpc('classer_mouvement_par_encaissements', { p_dossier_id: dossierId, p_ligne_bancaire_id: ligne.id })
      if (error) window.alert(echecDuGeste(`Le mouvement n’a pas été classé par ses encaissements`, error, 'raison inconnue'))
      return true
    })
  }

  async function retirerClassementParEncaissements(ligne: LigneBancaire) {
    const gestes = gestesDe(ligne)
    if (ecritureEnCours.current || gestes.etat !== 'classe' || gestes.retrait.refus !== null) return
    if (!window.confirm(gestes.retrait.confirmation)) return
    await sousVerrou(setActionMouvementEnCours, async () => {
      const { error } = await supabase.rpc('retirer_classement_par_encaissements', { p_dossier_id: dossierId, p_ligne_bancaire_id: ligne.id })
      if (error) window.alert(echecDuGeste(`Le classement n’a pas été retiré`, error, 'raison inconnue'))
      return true
    })
  }

  async function rattacherEncaissement(ligne: LigneBancaire, encaissementId: string) {
    const gestes = gestesDe(ligne)
    const complement = gestes.etat === 'libre' || gestes.etat === 'reserve' ? gestes.complement : null
    const candidat = complement?.rattachables.find((e) => e.id === encaissementId)
    if (ecritureEnCours.current || !candidat || candidat.refus !== null) return
    if (!window.confirm(candidat.confirmation)) return
    await sousVerrou(setActionMouvementEnCours, async () => {
      const { error } = await supabase.rpc('rattacher_mouvement_encaissement', {
        p_dossier_id: dossierId, p_encaissement_id: candidat.id, p_ligne_bancaire_id: ligne.id,
      })
      if (error) window.alert(echecDuGeste(`L’encaissement n’a pas été rattaché`, error, 'raison inconnue'))
      return true
    })
  }

  // Ouvrir la fenêtre n'écrit rien : c'est elle qui enregistre, sous son propre verrou, et l'onglet relit après elle.
  function ouvrirEncaissementSurCredit(ligne: LigneBancaire, factureId: string) {
    const gestes = gestesDuCreditDe(ligne)
    const complement = gestes.etat === 'libre' || gestes.etat === 'reserve' ? gestes.complement : null
    const aEncaisser = complement?.factures.find((f) => f.facture.id === factureId)
    if (ecritureEnCours.current || !aEncaisser) return
    setFenetreSurMouvement({ facture: aEncaisser.facture, mouvementImpose: ligne.id, contrePassationImposee: null })
  }

  // De même sur un débit : c'est la fenêtre qui contre-passe, par `annuler_encaissement` seule, ce débit cité.
  function ouvrirContrePassationSurDebit(ligne: LigneBancaire, encaissementId: string) {
    const gestes = gestesDuDebitDe(ligne)
    const complement = gestes.etat === 'libre' || gestes.etat === 'reserve' ? gestes.complement : null
    const aContrePasser = complement?.aContrePasser.find((e) => e.id === encaissementId)
    if (ecritureEnCours.current || !aContrePasser) return
    setFenetreSurMouvement({
      facture: aContrePasser.facture, mouvementImpose: null,
      contrePassationImposee: { encaissementId: aContrePasser.id, ligneBancaireId: ligne.id },
    })
  }

  // « SUPPRIMER CE MESSAGE » (P9B-Q2) : suppression directe, que la policy `precisions_mouvements_suppression_cabinet`
  // ouvre au cabinet du dossier, filtrée sur l'identifiant ET le dossier. Zéro ligne n'est pas une erreur pour PostgREST
  // (la policy écarte sans lever) : la ligne supprimée est RELUE, et son absence se dit « rien n'a été supprimé ». Même
  // verrou, même relecture que l'écart.
  async function supprimerLeMessage(messageId: string) {
    await sousVerrou(setActionMouvementEnCours, async () => {
      const { data, error } = await supabase.from('precisions_mouvements').delete()
        .eq('id', messageId).eq('dossier_id', dossierId).select('id').maybeSingle()
      if (error) window.alert(echecDuGeste(`Le message n’a pas été supprimé`, error, 'raison inconnue'))
      else if (!data) window.alert('Rien n’a été supprimé : le message n’existe plus, ou n’est pas un message de ce dossier.')
      return true
    })
  }

  // Une pièce figée par un exercice validé ne se règle plus sur le montant de la banque : la base refuserait d'en changer
  // les montants. Son rapprochement s'écrit quand même, au montant du mouvement. Les quatre chemins de rapprochement y
  // passent, « Valider et rapprocher » compris, qui ne porte pourtant que des pièces à valider — qu'aucune validation ne
  // fige : la règle ne doit pas dépendre de ce que chaque lot sélectionne.
  //
  // Et elle se règle sur le TOTAL que la banque aura payé pour elle une fois ce paiement posé : ses autres paiements — un
  // mouvement déjà rapproché d'elle, la part d'un virement groupé — et celui-ci (lib/reglementBanque.ts). Un paiement
  // seul n'en est qu'une fraction.
  //
  // JAMAIS SUR UN REJET (REJET-Q1) : le mouvement de l'autre sens qui défait un paiement qu'elle a reçu (`rejetAccepte`) ne
  // paie pas la pièce — un premier paiement de l'autre sens, le remboursement rangé sur un achat, se règle comme hier. Réglée sur le
  // total, une pièce en devise dont le rejet ne défait qu'une partie de ce qu'elle a reçu passerait au montant de ce reste,
  // et une pièce en euros pourrait s'aligner, sous le seuil, sur un rejet de quelques centimes. La reprise, elle, la règle :
  // son total est ce que la banque a payé, net.
  //
  // CE QUI N'A PAS SUIVI LA BANQUE SE DIT (sql-15#1) : `nonAlignee`, la raison — une pièce qui porte une part personnelle, que la
  // base garde sur son TTC et qu'on n'essaie pas d'aligner, ou un refus rendu par la base —, que chaque chemin dit.
  function reglerSiLibre(piece: Piece, ligneId: string, montant: number): Promise<ReglementDeLaPiece> {
    const telle = Promise.resolve({ piece, nonAlignee: null })
    if (piecesFigees.figees.has(piece.id)) return telle
    // Un paiement par la caisse en est toujours un autre (étape C9a) : il n'a pas de mouvement.
    const autres = (paiements.get(piece.id) ?? []).filter((paiement) => paiement.origine === 'caisse' || paiement.id !== ligneId)
    if (rejetAccepte(piece, autres, montant)) return telle
    // EN ENGAGEMENT, le drapeau du change levé (ligne 31) : une facture garde son montant, et le règlement qui la solde
    // écrit l'écart à part (lib/ecartsDeReglement.ts). Toujours faux en trésorerie.
    if (seRegleSansReecriture(piece, modele.mode)) return telle
    return reglerPieceSurBanque(piece, [...autres, { montant }])
  }

  // Correctif audit sécurité (rapprochements, Importante) : le résultat de la mise à jour de
  // lignes_bancaires était ignoré — en cas d'échec (RLS, réseau...), le code créait quand même la
  // contrepartie banque comme si le rapprochement avait réussi, laissant une écriture de contrepartie
  // pour un mouvement qui, en base, n'est pas réellement marqué rapproché. On vérifie maintenant
  // l'erreur avant d'enchaîner sur l'opération dépendante, et on la signale plutôt que de la taire.
  //
  // Le lien vers une échéance de cotisation n'est PAS remis à zéro ici : rapprochée d'une échéance, une
  // ligne porte une écriture que seule la base retire (`retirer_rapprochement_cotisation`). Si un autre
  // onglet l'a rapprochée entre-temps, la contrainte `lignes_bancaires_un_seul_rapprochement` refuse
  // cette mise à jour, au lieu d'en défaire le lien en silence et de laisser son écriture derrière.
  // La relecture d'une pièce sous la version que l'écran a lue (VERROU57-Q2, Q4 ; lib/versionDeLaPieceAssociee.ts) : une ligne au plus.
  // Une pièce que l'écran n'a pas (ou plus) se rend sans ligne : elle s'écarte comme une pièce changée.
  async function relireLaPiece(pieceId: string): Promise<RelectureDUnePiece> {
    const lue = pieces.find((p) => p.id === pieceId)
    if (!lue) return { pieceId, erreur: null, ligne: null }
    const { data, error } = await supabase.from('pieces').select('id')
      .eq('id', lue.id).eq('dossier_id', dossierId).eq(VERSION_DE_LA_PIECE_ASSOCIEE, lue.updated_at).maybeSingle()
    return { pieceId, erreur: error, ligne: data }
  }

  // Le mouvement d'une échéance relu juste avant `rapprocher_cotisation` (sql-5#1, lib/mouvementDUneEcheanceRelu.ts) : son statut
  // et l'échéance qui le rapproche, une ligne au plus.
  async function relireLeMouvement(ligneId: string): Promise<{ erreur: unknown; ligne: EtatDuMouvement | null }> {
    const { data, error } = await supabase.from('lignes_bancaires').select(COLONNES_DU_MOUVEMENT_RELU)
      .eq('id', ligneId).eq('dossier_id', dossierId).maybeSingle()
    return { erreur: error, ligne: data ? { id: data.id, statut: data.statut, cotisation_id: data.cotisation_id } : null }
  }

  async function rapprocher(ligneId: string, pieceId: string): Promise<boolean> {
    // La règle du tiers des pièces pas encore lue (le drapeau levé) : la contrepartie se composerait sur une provision.
    if (tiersDesPieces.nonLue !== null) { window.alert(phraseDuTiersNonLu(tiersDesPieces.nonLue)); return false }
    const ligne = lignes.find((l) => l.id === ligneId)
    const pieceAvant = pieces.find((p) => p.id === pieceId)
    // Le second paiement d'une pièce déjà payée en partie : ce que la fiche refuse avant le clic se refuse ici aussi —
    // le mauvais sens, ou plus que ce qu'il reste à régler (`refusSecondPaiement`). Une seconde ceinture : aucun clic ne
    // l'atteint aujourd'hui, la fiche grisant « Associer » sur ce refus et n'offrant une pièce déjà payée qu'au rejet qu'elle
    // accepte (REJET-Q1), que ce refus laisse passer.
    // L'exemplaire d'une facture source ne se rapproche pas (G4, étape VF6d) : la fiche ne l'offre pas, ni au choix ni dans une
    // proposition du client — une seconde ceinture, que les mots de la garde disent.
    const exemplaire = exemplairesDesSources.raisons.get(pieceId)
    if (exemplaire !== undefined) { window.alert(exemplaire); return false }
    // En trésorerie, la note de frais de l'exploitant (conception 58, § 2.1) : la fiche ne l'offre pas, ni au choix ni au
    // règlement groupé — une seconde ceinture, pour une proposition du client.
    const refusNote = refusNoteDeFraisAuReleve(pieceAvant, modele.mode)
    if (refusNote) { window.alert(refusNote); return false }
    // La banque du mouvement qui ne se sait pas (MCB5, quatrième partie) : sa contrepartie ne saurait sur quel 512 s'écrire,
    // et rien ne se lie plutôt qu'un rapprochement sans son écriture. Jamais drapeau baissé.
    const banqueInconnue = ligne ? planDuMouvement(modele.plan, ligne, banquesDesMouvements) : null
    if (banqueInconnue && 'refus' in banqueInconnue) { window.alert(banqueInconnue.refus); return false }
    const dejaPayee = paiements.get(pieceId) ?? []
    if (ligne && pieceAvant && dejaPayee.length > 0) {
      const refus = refusSecondPaiement(ligne, pieceAvant, dejaPayee)
      if (refus) { window.alert(refus); return false }
    }
    // La pièce encore telle que l'écran l'a lue (VERROU57-Q2 (A) ; lib/versionDeLaPieceAssociee.ts) : l'écriture de banque se compose
    // sur elle, et une pièce changée depuis dans un autre onglet ou une autre session ne s'associe pas — la phrase le dit, l'écran se
    // relit. Une relecture refusée ou coupée retient le geste de même.
    if (pieceAvant) {
      const relue = await relireLaPiece(pieceAvant.id)
      const refusDeVersion = refusDeLaPieceRelue(relue.erreur, relue.ligne, pieceAvant.id)
      if (refusDeVersion) { window.alert(refusDeVersion); return true }
    }
    // Sur un mouvement encore « à traiter » seulement, comme « Tout rapprocher » : ignoré ou classé depuis un autre onglet,
    // il ne s'écrase pas, et la relecture montre ce qu'il est devenu.
    const { data: ecrites, error } = await supabase.from('lignes_bancaires').update({ statut: 'rapprochee', piece_id: pieceId })
      .eq('id', ligneId).eq('statut', 'non_rapprochee').select('id').maybeSingle()
    if (error) { window.alert(echecDuGeste(`Le rapprochement n'a pas pu être enregistré`, error)); return true }
    if (ecrites == null) {
      window.alert('Le rapprochement n’a pas été enregistré : ce mouvement n’est plus à traiter (ignoré ou classé entre-temps, depuis un autre écran).')
      return true
    }
    // Le règlement AVANT la contrepartie : celle-ci reprend les montants de la pièce, et les
    // écrirait donc avec la valeur provisoire si l'ordre était inversé (voir lib/reglementBanque.ts).
    // Une réponse perdue pendant l'alignement (jourc-7#2) : le montant de la pièce a peut-être suivi la banque, et l'écriture de
    // banque ne se compose pas sur des montants qu'on ne connaît plus ; la phrase le dit, l'écran se relit.
    let reglee: ReglementDeLaPiece | null = null
    try {
      reglee = ligne && pieceAvant ? await reglerSiLibre(pieceAvant, ligne.id, ligne.montant) : null
    } catch (err) {
      window.alert(gesteDuCabinetCoupe(err, `le rapprochement est enregistré, et le montant de la pièce a peut-être suivi la banque ; ${ecritureDeBanque} n’est pas encore écrite — le contrôle des écritures (Écritures) la signale, « Régénérer » la remet en place`, 'le relevé')
        ?? `Le rapprochement est enregistré, mais le montant de la pièce n'a pas pu suivre la banque : ${messageErreur(err, 'raison inconnue')}`)
      return true
    }
    const piece = reglee?.piece ?? pieceAvant
    // Le rapprochement est enregistré ; seule la contrepartie comptable a pu échouer. On le dit sans
    // annuler ce qui a réussi — la contrepartie se recréera au prochain passage, elle est idempotente.
    if (ligne && piece) {
      try {
        await synchroniserContrepartieBanque(dossierId, pieceAuxEcritures(piece, tiersDesPieces.regle), ligne, modele, banquesDesMouvements)
      } catch (err) {
        window.alert(gesteDuCabinetCoupe(err, `le rapprochement est enregistré, ${ecritureDeBanque} peut-être créée`)
          ?? phraseDuRefusALaContrepartie(err, banquesDesMouvements, ecritureDeBanque)
          ?? `Le rapprochement est enregistré, mais ${ecritureDeBanque} n'a pas pu être créée : ${messageErreur(err, 'raison inconnue')}`)
      }
    }
    if (reglee?.nonAlignee) window.alert(phraseDuMontantQuiNAPasSuivi([reglee.nonAlignee]))
    return true
  }

  // LIGNE 26.6, ÉTAPE (b) : une échéance de cotisation rapprochée S'ÉCRIT. L'écriture est composée ici
  // (lib/cotisationRapprochee.ts, testé) — la cotisation au 646000, sa CSG-CRDS au 108000 en trésorerie,
  // face à la banque — et `rapprocher_cotisation` la VÉRIFIE contre le mouvement, l'échéance et le mode
  // du dossier, puis l'écrit AVEC le rapprochement, dans une transaction. Rejouée sur un mouvement déjà
  // rapproché d'une échéance, elle remplace son rapprochement et son écriture.
  async function rapprocherCotisation(ligneId: string, cotisationId: string): Promise<boolean> {
    const ligne = lignes.find((l) => l.id === ligneId)
    const cotisation = cotisations.find((c) => c.id === cotisationId)
    if (!ligne || !cotisation) return false
    const refus = refusRapprochementCotisation(ligne, cotisation, modele.mode)
    if (refus) { window.alert(refus); return false }
    const duMouvement = modeleDe(ligne)
    if (!duMouvement) return false
    // Le mouvement encore tel que lu (sql-5#1) : la fonction REMPLACE sans refus le rapprochement d'un mouvement rapproché d'une
    // autre échéance depuis, dans un autre onglet ou une autre session. Changé, ou illisible, rien ne part et l'écran se relit.
    const relu = await relireLeMouvement(ligne.id)
    const refusDuRelu = refusDuMouvementRelu(relu.erreur, relu.ligne, ligne)
    if (refusDuRelu) { window.alert(refusDuRelu); return true }
    const { error } = await supabase.rpc('rapprocher_cotisation', {
      p_ligne_bancaire_id: ligne.id,
      p_cotisation_id: cotisation.id,
      p_ecritures: ecritureDeLaCotisation(ligne, cotisation, modele.mode, duMouvement.plan),
    })
    if (error) { window.alert(echecDuGeste(`Le rapprochement n'a pas pu être enregistré`, error)); return true }
    return true
  }

  // Défait un rapprochement comme un classement (ignoré, mouvement personnel) : dans les trois cas le
  // mouvement redevient « à traiter », sans rien qui le rattache.
  async function remettreATraiter(ligneId: string): Promise<boolean> {
    const ligne = lignes.find((l) => l.id === ligneId)
    // Un règlement groupé part avec ses parts et ses écritures, par la base : une simple remise à « à
    // traiter », la contrainte `lignes_bancaires_reglement_groupe_rapproche` la refuserait.
    if (ligne?.reglement_groupe) return retirerReglementGroupe(ligneId)
    // Un mouvement écrit sur un compte de bilan part avec son écriture, par la base, pour la même raison
    // (`lignes_bancaires_compte_bilan_rapproche`).
    if (ligne?.compte_bilan) return retirerCompteBilan(ligneId)
    // Le paiement d'une déclaration de TVA aussi (`lignes_bancaires_declaration_tva_rapprochee`).
    if (ligne?.declaration_tva_id) return retirerDeclarationTva(ligneId)
    // Un mouvement personnel part avec son écriture, par la base (`retirer_virement_personnel`) : une
    // simple remise à « à traiter » la laisserait au brouillon sans plus rien qui la justifie — une
    // rupture de la piste d'audit, et un prélèvement compté dans la trésorerie d'un mouvement à traiter.
    if (ligne?.prelevement_personnel) {
      const { error } = await supabase.rpc('retirer_virement_personnel', { p_ligne_bancaire_id: ligneId })
      if (error) { window.alert(echecDuGeste(`Le mouvement personnel n'a pas pu être remis à traiter`, error)); return true }
      return true
    }
    // Une échéance de cotisation part avec son écriture, par la base, pour la même raison.
    if (ligne?.cotisation_id) {
      const { error } = await supabase.rpc('retirer_rapprochement_cotisation', { p_ligne_bancaire_id: ligneId })
      if (error) { window.alert(echecDuGeste(`Le rapprochement n'a pas pu être annulé`, error)); return true }
      return true
    }
    // Le mouvement n'est plus dans le relevé lu : rien ne dit ce qu'il porte, rien ne part.
    if (!ligne) { window.alert(MOUVEMENT_CHANGE_DEPUIS); return false }
    const ancienPieceId = ligne.piece_id ?? null
    // Les 512 du dossier qui ne se savent pas (contrepartie-banque#1) : rien ne dirait si un autre compte paie encore la pièce, et
    // `retirerContrepartieBanque` refuse de juger son écriture. Rien n'est défait, plutôt qu'un rapprochement annulé à moitié.
    if (ancienPieceId && modele.mode !== 'engagement' && banquesDesMouvements.cas === 'retenu') {
      window.alert(`Le rapprochement n’a pas été annulé : rien n’a changé. ${banquesDesMouvements.raison}`)
      return false
    }
    // Sans `cotisation_id` : un rapprochement d'échéance posé entre-temps ailleurs fait refuser cette mise à
    // jour (`lignes_bancaires_cotisation_rapprochee`), au lieu d'en orpheliner l'écriture.
    // LE MOUVEMENT TEL QUE LU (audit du 28/11/2026) : son statut et sa pièce. Rapproché d'une AUTRE pièce depuis un autre
    // onglet, il était délié sans un mot, et l'écriture de banque retirée était celle de la pièce lue ici ; une mise à jour
    // que la base n'applique pas ne lève rien. Aucune ligne rendue : rien n'est défait, et c'est dit.
    const { data: remis, error } = await retenirLaVersionLue(
      supabase.from('lignes_bancaires').update({ statut: 'non_rapprochee', piece_id: null, prelevement_personnel: false }).eq('id', ligneId),
      { statut: ligne.statut, piece_id: ancienPieceId }, ['statut', 'piece_id'],
    ).select('id').maybeSingle()
    if (error) { window.alert(echecDuGeste(`Le mouvement n'a pas pu être remis à traiter`, error)); return true }
    if (!remis) { window.alert(MOUVEMENT_CHANGE_DEPUIS); return true }
    // Ici l'échec compte double : l'annulation est enregistrée mais la contrepartie banque reste,
    // donc une écriture de paiement subsiste pour un mouvement qui n'est plus rapproché.
    if (ancienPieceId) {
      try {
        await retirerContrepartieBanque(ligneId, ancienPieceId, pieces.find((p) => p.id === ancienPieceId) ?? null, modele, banquesDesMouvements)
      } catch (err) {
        window.alert(gesteDuCabinetCoupe(err, `le rapprochement est annulé, ${ecritureDeBanque} peut-être retirée`)
          ?? `Le rapprochement est annulé, mais ${ecritureDeBanque} n'a pas pu être retirée : ${messageErreur(err, 'raison inconnue')}\n\nElle reste dans le brouillon d'écritures.`)
      }
    }
    return true
  }

  // LIGNE 26.6 : un mouvement sans justificatif affecté à une catégorie. L'écriture est composée ici
  // (lib/affectationBanque.ts, testé) ; `affecter_mouvement_bancaire` la VÉRIFIE contre le mouvement et
  // la catégorie, puis l'écrit AVEC l'affectation, dans une seule transaction — un mouvement affecté
  // sans écriture compterait dans la 2035 et pas dans le FEC. Réaffecter passe par le même appel : la
  // base remplace l'écriture précédente.
  //
  // `motifRegle` : l'affectation se retient aussi en RÈGLE (lib/reglesAffectation.ts), écrite APRÈS
  // l'affectation — une règle sans l'affectation qui l'a fait naître proposerait une catégorie que
  // personne n'a encore choisie. Remplacée si elle existe déjà pour ce motif et ce sens (contrainte
  // totale `regles_affectation_bancaire_unique`, que l'`onConflict` vise).
  //
  // `taux` : celui d'une recette d'un dossier assujetti (lib/tvaDuReleve.ts), choisi dans la fiche ; la
  // base l'exige là et le refuse ailleurs. La règle retenue le garde, pour que le lot le reprenne.
  async function affecter(ligne: LigneBancaire, categorieId: string, motifRegle: string | null, taux: number | null): Promise<boolean> {
    const categorie = categories.find((c) => c.id === categorieId)
    if (!categorie) return false
    const refus = refusAffectation(ligne, categorie, assujettiTva, taux)
    if (refus || !categorie.compte_comptable) {
      window.alert(refus ?? `La catégorie « ${categorie.libelle} » n’a pas de compte.`)
      return false
    }
    const duMouvement = modeleDe(ligne)
    if (!duMouvement) return false
    const { error } = await supabase.rpc('affecter_mouvement_bancaire', {
      p_ligne_bancaire_id: ligne.id,
      p_categorie_id: categorie.id,
      p_ecritures: ecritureDuMouvement(ligne, categorie.compte_comptable, taux, duMouvement.plan),
      p_taux_tva: taux,
    })
    if (error) { window.alert(echecDuGeste(`L'affectation n'a pas pu être enregistrée`, error)); return true }
    const sens = sensDuMouvement(ligne)
    if (motifRegle !== null && sens && !refusMotif(motifRegle) && !reglesAffectationIncompletes) {
      const { error: erreurRegle } = await supabase.from('regles_affectation_bancaire').upsert(
        { dossier_id: dossierId, motif: normaliserPourRegle(motifRegle), sens, categorie_id: categorie.id, taux_tva: taux },
        { onConflict: 'dossier_id,motif,sens' },
      )
      if (erreurRegle) {
        window.alert(gesteDuCabinetCoupe(erreurRegle, 'le mouvement est affecté, et la règle peut-être enregistrée')
          ?? `Le mouvement est affecté, mais la règle n'a pas pu être enregistrée : ${messageErreur(erreurRegle, 'raison inconnue')}`)
      }
    }
    return true
  }

  // Retirer une règle ne touche à AUCUN mouvement : ceux qu'elle a fait affecter le restent, ceux qui
  // restent à traiter ne sont simplement plus proposés. La confirmation le dit, et l'échec aussi — un
  // geste confirmé qui échoue en silence se reconfirme, et rend le même silence.
  async function retirerRegleAffectation(regle: RegleAffectationBancaire) {
    const categorie = categories.find((c) => c.id === regle.categorie_id)
    const confirme = window.confirm(
      `Retirer la règle « ${regle.motif} » (${regle.sens === 'encaissement' ? 'encaissements' : 'paiements'} → ${categorie?.libelle ?? 'catégorie non lue'}) ?\n\n` +
      'Les mouvements déjà affectés le restent ; ceux qui restent à traiter ne seront plus proposés.',
    )
    if (!confirme) return
    // Sous le verrou des écritures de l'écran, relâché après la relecture (relecture du 12/12/2026) : le retrait lit la ligne
    // retirée, et le second envoi du même rendu, ne la trouvant plus, disait un refus d'une règle bien partie.
    await sousVerrou(() => {}, async () => {
      const { data: retire, error: erreurRetrait } = await supabase.from('regles_affectation_bancaire').delete().eq('id', regle.id).select('id').maybeSingle()
      const error = erreurRetrait ?? (retire ? null : AUCUNE_LIGNE_RETIREE)
      if (error) window.alert(echecDuGeste(`La règle n'a pas pu être retirée`, error))
      return true
    })
  }

  // L'affectation et son écriture partent ENSEMBLE, par la base : remettre le mouvement « à traiter »
  // par une simple mise à jour laisserait l'écriture derrière lui — et la contrainte
  // `lignes_bancaires_affectation_rapprochee` la refuserait de toute façon.
  async function retirerAffectation(ligneId: string): Promise<boolean> {
    const { error } = await supabase.rpc('retirer_affectation_mouvement_bancaire', { p_ligne_bancaire_id: ligneId })
    if (error) { window.alert(echecDuGeste(`L'affectation n'a pas pu être annulée`, error)); return true }
    return true
  }

  // LIGNE 26.7 : un mouvement vers un compte de bilan — un virement entre comptes au 580000, un dépôt de garantie au
  // 275000, ou un compte au choix. L'écriture est composée ici (lib/compteDeBilan.ts, testé) ;
  // `ecrire_mouvement_compte_bilan` refait les refus dans le même ordre, la VÉRIFIE contre le mouvement et le compte,
  // puis l'écrit AVEC le compte, dans une seule transaction. Rejouée sur un mouvement déjà écrit sur un compte de
  // bilan, elle remplace le compte et l'écriture. Les refus de la base sont refaits ici, pour qu'on ne clique pas pour
  // rien.
  async function ecrireCompteBilan(ligne: LigneBancaire, compte: string): Promise<boolean> {
    const refus = refusCompteDeBilanDuMouvement(ligne, compte, modele)
    if (refus) { window.alert(refus); return false }
    const duMouvement = modeleDe(ligne)
    if (!duMouvement) return false
    const { error } = await supabase.rpc('ecrire_mouvement_compte_bilan', {
      p_ligne_bancaire_id: ligne.id,
      p_compte: compte,
      p_ecritures: ecritureDuCompteDeBilan(ligne, compte, duMouvement.plan),
    })
    if (error) { window.alert(echecDuGeste(`Le mouvement n'a pas pu être écrit au compte ${compte}`, error)); return true }
    return true
  }

  // « ÉCRIRE LE PAIEMENT DE LA DETTE REPRISE » (BIENREPRIS-Q1 (C), derrière `PAIEMENT_DE_LA_DETTE_REPRISE_PREVU`) : la facture d'un
  // bien acquis avant l'ouverture, rapprochée d'un mouvement d'après elle, n'écrit rien ; ce geste écrit le paiement de sa dette
  // reprise (le compte du rôle `fournisseurs_immobilisations` face à la banque du mouvement) par `ecrire_paiement_de_la_dette_reprise`
  // seule (la préparée n° 131), qui recompose l'écriture et la refuse si elle diffère. Le refus qu'elle opposerait est dit avant le
  // clic ; un échec est dit, une coupure dite « peut-être fait » (`echecDuGeste`) ; la relecture, sous le verrou, tranche.
  function gesteDeLaDetteReprise(ligne: LigneBancaire) {
    const duMouvement = planDuMouvement(modele.plan, ligne, banquesDesMouvements)
    return gesteDuPaiementDeLaDetteReprise({
      lecture: detteReprise, mouvement: ligne, dette: modele.plan.fournisseurs_immobilisations,
      banque: 'refus' in duMouvement ? null : duMouvement.plan.banque,
    })
  }
  async function ecrirePaiementDeLaDetteReprise(ligne: LigneBancaire): Promise<boolean> {
    const geste = gesteDeLaDetteReprise(ligne)
    if (geste === null || geste.etat !== 'offert') return false
    if (geste.refus) { window.alert(geste.refus); return false }
    const { error } = await supabase.rpc('ecrire_paiement_de_la_dette_reprise', {
      p_ligne_bancaire_id: ligne.id,
      p_ecritures: geste.ecriture,
    })
    if (error) window.alert(echecDuGeste('Le paiement de la dette reprise n’a pas pu être écrit', error))
    return true
  }

  // LE VIREMENT ENTRE DEUX COMPTES DU DOSSIER (lot MCB3 ; MCB-Q3) : chaque mouvement libre de la paire s'écrit au compte des
  // virements internes par la même fonction, l'un après l'autre — ce mouvement-ci d'abord. Le second refusé, le premier reste
  // écrit, ce qui est juste : l'alerte dit le virement inachevé, et la fiche du second propose de le compléter. Les refus sont
  // dits avant tout appel, pour les deux mouvements. La jambe de banque reste le compte du rôle `banque` (MCB5 la changera).
  async function ecrireVirementInterne(ligne: LigneBancaire, autreId: string): Promise<boolean> {
    const candidat = (virements.candidats.get(ligne.id) ?? []).find((c) => c.autre.id === autreId)
    if (!candidat) { window.alert('Ce mouvement n’est plus en face de celui-ci : la fiche a changé depuis l’affichage.'); return false }
    const plan = ecritureDuVirementInterne(ligne, candidat, modele, banquesDesMouvements)
    if (plan.cas === 'refus') { window.alert(plan.refus); return false }
    let ecrit: Pick<LigneBancaire, 'date' | 'montant'> | null = null
    for (const { ligne: m, ecriture } of plan.mouvements) {
      const { error } = await supabase.rpc('ecrire_mouvement_compte_bilan', {
        p_ligne_bancaire_id: m.id,
        p_compte: modele.plan.virements_internes,
        p_ecritures: ecriture,
      })
      if (error) {
        // Une coupure n'est pas un refus (relecture adverse du 12/12/2026) : ni « n'a pas pu être écrit », ni « ne l'est pas ».
        const coupure = gesteDuCabinetCoupe(error, ecrit === null
          ? `le mouvement du ${formatDate(m.date)} est peut-être écrit au compte des virements internes, l’autre ne l’est pas`
          : `le mouvement du ${formatDate(ecrit.date)} est écrit, celui du ${formatDate(m.date)} l’est peut-être`)
        const raison = messageErreur(error, 'raison inconnue')
        window.alert(coupure ?? (ecrit === null ? `Le virement entre comptes n'a pas pu être écrit : ${raison}` : messageDuVirementInacheve(ecrit, m, raison)))
        return true
      }
      ecrit = ecrit ?? m
    }
    return true
  }

  // Le compte et son écriture partent ENSEMBLE, par la base.
  async function retirerCompteBilan(ligneId: string): Promise<boolean> {
    const { error } = await supabase.rpc('retirer_mouvement_compte_bilan', { p_ligne_bancaire_id: ligneId })
    if (error) { window.alert(echecDuGeste(`Le mouvement n'a pas pu être remis à traiter`, error)); return true }
    return true
  }

  // LIGNE 26.8 : le prélèvement de la TVA, ou le remboursement d'un crédit. L'écriture est composée ici
  // (lib/liquidationTva.ts, testé) — la TVA à décaisser (445510) au débit pour un prélèvement, le remboursement demandé
  // (445830) au crédit pour un encaissement, face à la banque — ; `rapprocher_declaration_tva` refait les refus dans le
  // même ordre, la VÉRIFIE, puis l'écrit AVEC le lien, dans une seule transaction. Rejouée sur un mouvement déjà
  // rapproché d'une déclaration, elle remplace le lien et l'écriture.
  async function rapprocherDeclarationTva(ligne: LigneBancaire, declarationId: string): Promise<boolean> {
    const declaration = declarationsTva.find((d) => d.id === declarationId)
    if (!declaration) return false
    const refus = refusPaiementTva(ligne, declaration)
    if (refus) { window.alert(refus); return false }
    const duMouvement = modeleDe(ligne)
    if (!duMouvement) return false
    const { error } = await supabase.rpc('rapprocher_declaration_tva', {
      p_ligne_bancaire_id: ligne.id,
      p_declaration_id: declaration.id,
      p_ecriture: ecritureDuPaiementTva(ligne, duMouvement.plan),
    })
    if (error) { window.alert(echecDuGeste(`Le rapprochement n'a pas pu être enregistré`, error)); return true }
    return true
  }

  // Le lien et son écriture partent ENSEMBLE, par la base.
  async function retirerDeclarationTva(ligneId: string): Promise<boolean> {
    const { error } = await supabase.rpc('retirer_rapprochement_declaration_tva', { p_ligne_bancaire_id: ligneId })
    if (error) { window.alert(echecDuGeste(`Le rapprochement n'a pas pu être annulé`, error)); return true }
    return true
  }

  // LIGNE 26.6 : une échéance d'emprunt — capital au 164, intérêts au 661, assurance au 616 — ou un
  // déblocage. L'écriture est composée ici (lib/echeanceEmprunt.ts, testé) ; `rapprocher_echeance_emprunt`
  // la VÉRIFIE contre le mouvement et le découpage validé, puis l'écrit AVEC le rapprochement, dans une
  // seule transaction. Rapprocher de nouveau un mouvement déjà rapproché d'un emprunt remplace son
  // découpage et son écriture. Les refus de la base sont refaits ici, pour qu'on ne clique pas pour rien.
  async function rapprocherEmprunt(ligne: LigneBancaire, empruntId: string, d: DecoupageEcheance): Promise<boolean> {
    const emprunt = emprunts.find((e) => e.id === empruntId)
    if (!emprunt) return false
    const refus = refusEcheanceEmprunt(ligne) ?? refusDecoupage(ligne, emprunt, d, echeancesOccupees(lignes, emprunt.id, ligne.id))
    if (refus) { window.alert(refus); return false }
    const duMouvement = modeleDe(ligne)
    if (!duMouvement) return false
    const { error } = await supabase.rpc('rapprocher_echeance_emprunt', {
      p_ligne_bancaire_id: ligne.id,
      p_emprunt_id: emprunt.id,
      p_echeance: d.echeance,
      p_interets: d.interets,
      p_assurance: d.assurance,
      p_ecritures: ecritureDeLEcheance(ligne, d, duMouvement.plan),
    })
    if (error) { window.alert(echecDuGeste(`Le rapprochement de l'emprunt n'a pas pu être enregistré`, error)); return true }
    return true
  }

  // Le rapprochement et son écriture partent ENSEMBLE, par la base.
  async function retirerEmprunt(ligneId: string): Promise<boolean> {
    const { error } = await supabase.rpc('retirer_echeance_emprunt', { p_ligne_bancaire_id: ligneId })
    if (error) { window.alert(echecDuGeste(`Le rapprochement de l'emprunt n'a pas pu être annulé`, error)); return true }
    return true
  }

  // LIGNE 26.6 : un mouvement ventilé sur plusieurs comptes. L'écriture est composée ici
  // (lib/ventilationBanque.ts, testé) ; `ventiler_mouvement_bancaire` la VÉRIFIE contre le mouvement et les
  // parts, puis écrit la ventilation, ses parts et son écriture dans une seule transaction. Ventiler de
  // nouveau un mouvement ventilé remplace ses parts et son écriture. Les refus de la base sont refaits ici.
  async function ventiler(ligne: LigneBancaire, parts: PartSaisie[]): Promise<boolean> {
    const refus = refusVentilation(ligne, parts, categories, assujettiTva)
    const duMouvement = refus ? null : modeleDe(ligne)
    if (!refus && !duMouvement) return false
    const ecriture = refus || !duMouvement ? null : ecritureDeLaVentilation(ligne, parts, categories, duMouvement, assujettiTva)
    if (!ecriture) {
      window.alert(refus ?? 'Une part n’a pas de compte de charge ou de produit : la ventilation ne peut pas s’écrire.')
      return false
    }
    const { error } = await supabase.rpc('ventiler_mouvement_bancaire', {
      p_ligne_bancaire_id: ligne.id,
      p_parts: parts.map((part) => ({
        categorie_id: part.categorie_id, part_personnelle: part.part_personnelle, montant: part.montant, taux_tva: part.taux_tva,
      })),
      p_ecritures: ecriture,
    })
    if (error) { window.alert(echecDuGeste(`La ventilation n'a pas pu être enregistrée`, error)); return true }
    return true
  }

  // La ventilation, ses parts et son écriture partent ENSEMBLE, par la base.
  async function retirerVentilation(ligneId: string): Promise<boolean> {
    const { error } = await supabase.rpc('retirer_ventilation_mouvement_bancaire', { p_ligne_bancaire_id: ligneId })
    if (error) { window.alert(echecDuGeste(`La ventilation n'a pas pu être annulée`, error)); return true }
    return true
  }

  // LIGNE 26 : un virement qui règle plusieurs pièces. Les parts sont vérifiées ici (lib/reglementGroupe.ts,
  // testé) ; `regler_pieces_par_mouvement` refait les refus de la base, écrit le règlement et ses parts —
  // en remplaçant celles d'un règlement précédent — et retire les écritures du mouvement, dans une seule
  // transaction. Les écritures se refont ENSUITE, pièce par pièce, par le chemin d'un rapprochement simple :
  // la contrepartie banque de chaque part (le règlement du compte de tiers en engagement), à la date du
  // mouvement. Un échec n'y défait pas le règlement, déjà écrit : il est dit, et le contrôle des écritures
  // le signale jusqu'à « Régénérer ».
  //
  // Suspendu sur une lecture partielle des parts : une pièce payée par une part non lue paraîtrait à régler,
  // et le refus d'un second paiement ne la verrait pas.
  async function reglerEnGroupe(ligne: LigneBancaire, parts: PartReglement[]): Promise<boolean> {
    if (tiersDesPieces.nonLue !== null) { window.alert(phraseDuTiersNonLu(tiersDesPieces.nonLue)); return false }
    if (reglementsIncomplets) {
      window.alert(`Les parts des règlements groupés n'ont pas pu être lues en entier (${reglementsIncomplets}) : rechargez la page avant de régler plusieurs pièces.`)
      return false
    }
    const refus = refusReglementGroupe(ligne, parts, pieces, paiements)
      ?? parts.map((part) => exemplairesDesSources.raisons.get(part.piece_id)).find((r) => r !== undefined)
      ?? parts.map((part) => refusNoteDeFraisAuReleve(pieces.find((p) => p.id === part.piece_id), modele.mode)).find((r) => r !== null)
    if (refus) { window.alert(refus); return false }
    // Chaque pièce encore telle que l'écran l'a lue (VERROU57-Q4 (A)) : ses écritures se composent sur elle, et les parts font
    // ensemble le mouvement — une seule pièce changée (ou illisible) retient tout le règlement ; la phrase dit combien, l'écran se
    // relit. Une relecture coupée l'arrête de même, rien n'étant encore écrit.
    const relectures = await Promise.all(parts.map((part) => relireLaPiece(part.piece_id)))
    const refusDeVersion = refusDuReglementGroupeRelu(jugerLesRelectures(relectures), parts.length)
    if (refusDeVersion) { window.alert(refusDeVersion); return true }
    const avant = reglements.flatMap((r) => (r.ligne_bancaire_id === ligne.id && r.piece_id ? [r.piece_id] : []))
    const { error } = await supabase.rpc('regler_pieces_par_mouvement', {
      p_ligne_bancaire_id: ligne.id,
      p_parts: parts.map((part) => ({ piece_id: part.piece_id, montant: part.montant })),
    })
    if (error) { window.alert(echecDuGeste(`Le règlement groupé n'a pas pu être enregistré`, error)); return true }

    const echecs: string[] = []
    // Les pièces dont le montant n'a pas suivi la banque (sql-15#1), dites après le règlement.
    const nonAlignees: string[] = []
    // Une coupure arrête la suite (relecture adverse du 12/12/2026) : les écritures qui suivent tomberaient sur le même réseau absent,
    // et « n'ont pas pu suivre » dirait l'échec d'écritures peut-être faites.
    const coupure = (err: unknown) => gesteDuCabinetCoupe(err,
      'le règlement groupé est enregistré, et les écritures de ses pièces sont peut-être en partie écrites — le contrôle des écritures (Écritures) les signale, « Régénérer » les remet en place')
    // La base vient de retirer les écritures de ce mouvement : les pièces qu'il réglait AVANT retournent
    // d'abord à la date de leur facture quand plus rien ne les date ; chaque part reçoit ensuite sa
    // contrepartie, qui redate sa pièce au mouvement quand elle la règle à elle seule.
    try {
      await rendreAuxDatesDeFacture(pieces.filter((p) => avant.includes(p.id)), modele, banquesDesMouvements)
    } catch (err) {
      const coupee = coupure(err)
      if (coupee !== null) { window.alert(coupee); return true }
      echecs.push(`retour à la date de facture : ${messageErreur(err, 'raison inconnue')}`)
    }
    for (const part of parts) {
      const pieceAvant = pieces.find((p) => p.id === part.piece_id)
      if (!pieceAvant) continue
      try {
        // Réglée sur le TOTAL que la banque a payé pour elle — cette part, et ses autres paiements : payée aussi
        // ailleurs, la part n'en est qu'une fraction, et l'aligner sur elle seule fausserait la pièce (voir
        // lib/reglementBanque.ts). Une pièce en devise quitte ainsi son cours provisoire.
        const { piece, nonAlignee } = await reglerSiLibre(pieceAvant, ligne.id, part.montant)
        if (nonAlignee) nonAlignees.push(`${nomDeLaPiece(pieceAvant)} : ${nonAlignee}`)
        await synchroniserContrepartieBanque(dossierId, pieceAuxEcritures(piece, tiersDesPieces.regle), { id: ligne.id, date: ligne.date, montant: part.montant, compte_bancaire_id: ligne.compte_bancaire_id }, modele, banquesDesMouvements)
      } catch (err) {
        const coupee = coupure(err)
        if (coupee !== null) { window.alert(coupee); return true }
        echecs.push(`${nomDeLaPiece(pieceAvant)} : ${motifDuRefusDeLaContrepartie(err, banquesDesMouvements, 'raison inconnue')}`)
      }
    }
    if (echecs.length > 0) {
      window.alert(
        `Le règlement groupé est enregistré, mais des écritures n'ont pas pu suivre :\n${echecs.join('\n')}\n\n`
        + 'Le contrôle des écritures (Écritures) les signale : « Régénérer » les remet en place.',
      )
    }
    if (nonAlignees.length > 0) window.alert(phraseDuMontantQuiNAPasSuivi(nonAlignees))
    return true
  }

  // Le règlement, ses parts et les écritures du mouvement partent ENSEMBLE, par la base
  // (`retirer_reglement_groupe`). Les pièces qu'il réglait retournent ensuite à la date de leur facture quand
  // plus rien ne les date. Suspendu sur une lecture partielle des parts : celles qu'on n'a pas lues n'y
  // retourneraient pas.
  async function retirerReglementGroupe(ligneId: string): Promise<boolean> {
    if (reglementsIncomplets) {
      window.alert(`Les parts des règlements groupés n'ont pas pu être lues en entier (${reglementsIncomplets}) : rechargez la page avant d'annuler ce règlement.`)
      return false
    }
    const reglees = reglements.flatMap((r) => (r.ligne_bancaire_id === ligneId && r.piece_id ? [r.piece_id] : []))
    const { error } = await supabase.rpc('retirer_reglement_groupe', { p_ligne_bancaire_id: ligneId })
    if (error) { window.alert(echecDuGeste(`Le règlement groupé n'a pas pu être annulé`, error)); return true }
    try {
      await rendreAuxDatesDeFacture(pieces.filter((p) => reglees.includes(p.id)), modele, banquesDesMouvements)
    } catch (err) {
      window.alert(gesteDuCabinetCoupe(err, 'le règlement groupé est annulé, et les écritures de ses pièces sont peut-être revenues à la date de leur facture — le contrôle des écritures (Écritures) les signale, « Régénérer » les remet en place')
        ?? (`Le règlement groupé est annulé, mais les écritures de ses pièces n'ont pas pu revenir à la date de leur facture : ${messageErreur(err, 'raison inconnue')}\n\n`
          + 'Le contrôle des écritures (Écritures) les signale : « Régénérer » les remet en place.'))
    }
    return true
  }

  // L'erreur est lue, et plus seulement suivie d'une relecture : le panneau reste sur le mouvement
  // après l'action, donc un échec muet laisserait l'opérateur croire le mouvement classé.
  // Sur un mouvement encore « à traiter » seulement, comme « Tout rapprocher » et « Associer » : la fiche l'a jugé sur le relevé
  // LU, et un autre onglet a pu, entre-temps, le rapprocher d'une pièce — la mise à jour sans condition l'aurait remis
  // « ignoré » et aurait délié sa pièce sans un mot. Rien d'écrit : on le dit, et la relecture montre ce qu'il est devenu.
  async function ignorer(ligneId: string): Promise<boolean> {
    const { data: ecrite, error } = await supabase.from('lignes_bancaires').update({ statut: 'ignoree', piece_id: null })
      .eq('id', ligneId).eq('statut', 'non_rapprochee').select('id').maybeSingle()
    if (error) { window.alert(echecDuGeste(`Le mouvement n'a pas pu être ignoré`, error)); return true }
    if (ecrite == null) {
      window.alert('Le mouvement n’a pas été ignoré : il n’est plus à traiter (ignoré ou classé entre-temps, depuis un autre écran). Rien n’y a été écrit.')
      return true
    }
    return true
  }

  // Virement entre le compte pro et le compte personnel de l'exploitant — un prélèvement, ou un apport.
  // Ni pièce ni échéance à rattacher, ni charge ni recette : il s'ÉCRIT sur le compte du dirigeant face
  // à la banque (lib/virementPersonnel.ts, testé), par `classer_virement_personnel`, qui VÉRIFIE
  // l'écriture contre le mouvement et le compte du dossier puis l'écrit AVEC le classement, dans une
  // seule transaction — classé sans écriture, il manquait au FEC et à la trésorerie. Le mouvement reste
  // « ignoré », avec le drapeau qui le range dans l'onglet Virements.
  async function marquerVirementPersonnel(ligneId: string): Promise<boolean> {
    const ligne = lignes.find((l) => l.id === ligneId)
    if (!ligne) return false
    const refus = refusVirementPersonnel(ligne)
    if (refus) { window.alert(refus); return false }
    const duMouvement = modeleDe(ligne)
    if (!duMouvement) return false
    const { error } = await supabase.rpc('classer_virement_personnel', {
      p_ligne_bancaire_id: ligne.id,
      p_ecritures: ecritureDuVirementPersonnel(ligne, duMouvement),
    })
    if (error) { window.alert(echecDuGeste(`Le mouvement n'a pas pu être classé en mouvement personnel`, error)); return true }
    return true
  }

  // Ignore cette ligne ET mémorise un mot-clé pour que toutes les lignes similaires (déjà importées
  // ou futures) soient automatiquement classées "ignorées" — utile pour les prélèvements récurrents
  // (assurance, cotisations) qui n'ont pas de pièce à fournir à chaque échéance.
  //
  // LES MOUVEMENTS DES VENTES FACTURÉES (étape VF5a2) : la mise à jour des mouvements déjà importés n'en prend aucun — la
  // garde G2 la refuserait ENTIÈRE —, et l'écran dit combien la règle en a laissés, et pourquoi. Sur des ventes facturées
  // pas encore lues en entier, on ne sait pas lesquels : RIEN ne part, ni la règle ni la mise à jour. La règle seule
  // laisserait à traiter des mouvements qu'elle couvre, sans que rien ne les reprenne (elle ne joue qu'à l'import), et
  // l'opérateur croirait le motif appliqué. La fiche, alors, n'offre déjà plus ce geste (`venteDuMouvement`) : ceci en est
  // la seconde ceinture.
  async function toujoursIgnorer(ligne: LigneBancaire): Promise<boolean> {
    if (ventesRetenues) {
      window.alert(`La règle n’a pas été enregistrée : ${ventesRetenues}. Rechargez la page.`)
      return false
    }
    // LE SENS (REGLES-Q1, lib/sensDesReglesIgnorees.ts) : le drapeau levé, la règle retient celui du mouvement qui la crée,
    // et le dit dès la question ; baissé, la table ne le retient pas, et la question d'hier.
    const parSens = SENS_DES_REGLES_IGNOREES_EXPORTE
    const sens = sensDuMouvement(ligne)
    // Un mouvement de zéro euro n'a pas de sens à retenir : dit avant de demander le motif, levé (le refus d'après le motif,
    // plus bas, le redit — la même fonction).
    const sansSens = refusDeLaRegleNeuveSelon(parSens, sens, '', [])
    if (sansSens) { window.alert(`La règle n’a pas été enregistrée. ${sansSens}`); return false }
    // Le motif proposé est celui des règles d'affectation (`motifPropose`), le premier mot qui nomme le tiers — jamais le
    // libellé entier, qui ne reconnaîtrait que ce mouvement-là. Il se juge comme elles (`refusMotif`) et s'enregistre sous
    // leur forme normalisée, celle que l'import compare (lib/reglesIgnorees.ts).
    const motif = window.prompt(
      parSens && sens !== null
        ? `Mot-clé stable qui identifie ce type de mouvement récurrent, sans pièce à fournir. Les ${sens === 'encaissement' ? 'encaissements' : 'paiements'} déjà importés encore à traiter dont le libellé contient un mot commençant ainsi seront ignorés tout de suite, sauf ceux qui ont peut-être leur justificatif en face (la confirmation qui suit les nomme), et tout futur ${sens === 'encaissement' ? 'encaissement' : 'paiement'} dont le libellé contient un mot commençant ainsi sera automatiquement ignoré ; les ${sens === 'encaissement' ? 'paiements' : 'encaissements'}, non. ${MOUVEMENT_IGNORE_HORS_DES_COMPTES}`
        : `Mot-clé stable qui identifie ce type de mouvement récurrent, sans pièce à fournir. Les lignes déjà importées encore à traiter dont le libellé contient un mot commençant ainsi seront ignorées tout de suite, sauf celles qui ont peut-être leur justificatif en face (la confirmation qui suit les nomme), et toute future ligne dont le libellé contient un mot commençant ainsi sera automatiquement ignorée. ${MOUVEMENT_IGNORE_HORS_DES_COMPTES}`,
      motifPropose(ligne, lignes) ?? ligne.libelle,
    )
    if (!motif || !motif.trim()) return false
    const refus = refusMotif(motif)
    if (refus) { window.alert(`La règle n’a pas été enregistrée. ${refus}`); return false }
    const motifNormalise = normaliserPourRegle(motif)
    // Levé : un mouvement de zéro euro n'a pas de sens à retenir, et la même règle — même motif, même sens — se refuserait
    // (la clé `regles_bancaires_ignorees_unique`) ; dits avant d'écrire. Baissé : rien de plus qu'hier.
    const refusDeLaRegle = refusDeLaRegleNeuveSelon(parSens, sens, motifNormalise, regles)
    if (refusDeLaRegle) { window.alert(`La règle n’a pas été enregistrée. ${refusDeLaRegle}`); return false }
    // LE MOTIF RECONNAÎT CE MOUVEMENT-CI, par le jugement même de l'import (relecture adverse du 12/12/2026) : un motif tapé à
    // la place du proposé qui ne le reconnaît pas écrivait la règle et laissait ce mouvement à traiter, sans un mot.
    const ceMouvement = ignoresParLaRegle([ligne], { motif: motifNormalise, sens }, horsDesLotsEtCandidats)
    if (ceMouvement.aIgnorer.length + ceMouvement.ecartesParLesVentes.length === 0) {
      window.alert(`La règle n’a pas été enregistrée : le motif « ${motifNormalise} » ne reconnaît pas ce mouvement — son libellé ne contient aucun mot qui commence ainsi${parSens ? ', dans son sens' : ''}. Reprenez le mot-clé proposé, ou un mot de ce libellé.`)
      return false
    }
    // LE SENS, que la table ne retient pas tant que le drapeau est baissé : une règle née d'un débit ferait ignorer aussi les
    // crédits qu'elle reconnaît — ceux déjà importés et ceux des prochains relevés. Nommés avant le clic, jamais tus. Levé,
    // la règle ne prend que son sens : rien à nommer.
    const autreSens = parSens ? [] : autreSensReconnu(ligne, motifNormalise, lignes)
    if (autreSens.length > 0) {
      const lesquels = ligne.montant < 0 ? 'encaissement' : 'paiement'
      const exemples = autreSens.slice(0, 5).map((l) => `${formatDate(l.date)} — ${libelleExploitable(l)} — ${formatMoney(l.montant)}`)
      if (!window.confirm(
        `Ce motif reconnaît aussi ${autreSens.length} ${lesquels}${autreSens.length > 1 ? 's' : ''} du relevé :\n${exemples.join('\n')}`
        + `${autreSens.length > 5 ? '\n…' : ''}\n\nUne règle « toujours ignorer » ne retient pas encore le sens du mouvement : elle les ferait ignorer aussi, `
        + `et ceux des prochains relevés — ${ligne.montant < 0 ? 'un encaissement ignoré sort des recettes' : 'un paiement ignoré sort des dépenses'}. `
        + 'Créer la règle quand même ?',
      )) return false
    }

    // LES MOUVEMENTS DÉJÀ IMPORTÉS QUE LA RÈGLE IGNORE TOUT DE SUITE (vague du 26/12/2026) : nommés avant d'écrire — leur nombre et
    // cinq exemples. Ceux qu'un justificatif attend peut-être (le signal du lot des règles, `justificatifEnFace`) restent HORS de la
    // règle, à traiter, et se comptent à part avant le clic (REGLEIGNORE-Q2 (A), 27/12/2026) : ignorés, ils sortaient du FEC et de
    // la 2035, et leur pièce restait sans paiement. Le mouvement d'où naît la règle, lui, s'ignore : c'est le choix du cabinet.
    const reconnus = ignoresParLaRegle(lignes, { motif: motifNormalise, sens }, horsDesLotsEtCandidats)
    const { ecartesParLesVentes } = reconnus
    const { aIgnorer: aMettreAJour, laissesParUnJustificatif } = partDesJustificatifsEnFace(reconnus.aIgnorer, justificatifEnFace, ligne.id)
    const autresIgnores = aMettreAJour.filter((l) => l.id !== ligne.id)
    if (autresIgnores.length > 0 || laissesParUnJustificatif.length > 0) {
      const exemple = (l: LigneBancaire) => `${formatDate(l.date)} — ${libelleExploitable(l)} — ${formatMoney(l.montant)}`
      const liste = (lignesDites: string[]) => `${lignesDites.slice(0, 5).join('\n')}${lignesDites.length > 5 ? '\n…' : ''}`
      if (!window.confirm(
        (autresIgnores.length > 0
          ? `Cette règle fait aussi ignorer, tout de suite, ${accorderLeGroupe(autresIgnores.length, 'autre[s] mouvement[s] déjà importé[s] encore à traiter')}. `
            + `${MOUVEMENT_IGNORE_HORS_DES_COMPTES}\n${liste(autresIgnores.map(exemple))}`
          : 'Cette règle ne fait ignorer tout de suite aucun autre mouvement déjà importé.')
        + (laissesParUnJustificatif.length > 0
          ? `\n\n${accorderLeGroupe(laissesParUnJustificatif.length, 'autre[s] mouvement[s] qu’elle reconnaît [a|ont] peut-être [son|leur] justificatif en face — une pièce, une échéance ou une déclaration : [il reste|ils restent] hors de la règle, à traiter')} :\n`
            + liste(laissesParUnJustificatif.map((e) => `${exemple(e.ligne)} : ${e.raison}`))
          : '')
        + '\n\nCréer la règle ?',
      )) return false
    }

    // Baissé, la ligne d'hier, sans la clé `sens` : la base d'avant la migration refuserait une colonne qu'elle n'a pas.
    const { error } = await supabase.from('regles_bancaires_ignorees').insert(
      parSens ? { dossier_id: dossierId, motif: motifNormalise, sens } : { dossier_id: dossierId, motif: motifNormalise },
    )
    if (error) {
      // UNE RÈGLE PEUT-ÊTRE ÉCRITE (relecture adverse du 12/12/2026) : la base a pu l'enregistrer sans que la réponse revienne, et
      // les mouvements déjà importés qu'elle reconnaît, eux, n'ont pas été ignorés. Le geste ne se refait pas (la même règle se
      // refuse) et rien ne les reprend (une règle ne joue qu'à l'import) : l'écran le dit, avec le remède.
      const coupure = gesteDuCabinetCoupe(error, aMettreAJour.length === 0 ? 'la règle est peut-être enregistrée'
        : `la règle est peut-être enregistrée, mais ${accorderLeGroupe(aMettreAJour.length, 'mouvement[s] déjà importé[s] qu’elle reconnaît n’[a|ont] pas été ignoré[s] — [s’il reste|s’ils restent] à traiter, « ' + GESTE_NE_PAS_COMPTABILISER + ' » [l’ignore|les ignore un à un]')}`)
      window.alert(coupure ?? echecDuGeste(`La règle n'a pas pu être enregistrée`, error))
      return true
    }

    if (aMettreAJour.length > 0) {
      // Sur les mouvements encore « à traiter » seulement, comme « Tout rapprocher » : `aMettreAJour` a été jugé sur le relevé
      // LU, et un mouvement rapproché d'une pièce depuis un autre onglet redeviendrait « ignoré », sa pièce déliée sans un mot.
      // Le nombre écrit se lit (`count`, sans `.select` : une collection ne se lit qu'avec son compte) et se compare à ce que
      // visait la mise à jour — la règle, elle, est déjà écrite et vaut pour les prochains imports.
      const visees = aMettreAJour.length
      const { error: errMaj, count: ignores } = await supabase.from('lignes_bancaires').update({ statut: 'ignoree', piece_id: null }, { count: 'exact' })
        .in('id', aMettreAJour.map((l) => l.id)).eq('statut', 'non_rapprochee')
      // Une coupure n'est pas un refus : la mise à jour a pu s'écrire, la relecture qui suit le montre (relecture adverse du 12/12/2026).
      const coupure = errMaj ? gesteDuCabinetCoupe(errMaj, `la règle est enregistrée, et ${accorderLeGroupe(visees, 'mouvement[s] déjà importé[s] [est|sont] peut-être ignoré[s]')}`) : null
      if (coupure !== null) window.alert(coupure)
      else if (errMaj) window.alert(`La règle est enregistrée, mais les mouvements déjà importés n'ont pas pu être ignorés : ${messageErreur(errMaj, 'raison inconnue')}`)
      else if (ignores == null) {
        // Un échec tombe du côté qui SIGNALE : sans nombre rendu, on ne sait pas combien de mouvements ont été écrits.
        window.alert('La règle est enregistrée, mais la base n’a pas rendu le nombre de mouvements ignorés : la relecture montre leur état.')
      } else if (ignores < visees) {
        const reste = visees - ignores
        const pluriel = reste > 1
        window.alert(`La règle est enregistrée, mais ${reste} mouvement${pluriel ? 's' : ''} sur ${visees} n’${pluriel ? 'ont' : 'a'} pas été ignoré${pluriel ? 's' : ''} : `
          + `${pluriel ? 'ils ne sont' : 'il n’est'} plus à traiter (ignoré${pluriel ? 's' : ''} ou classé${pluriel ? 's' : ''} entre-temps, depuis un autre écran). Rien n’y a été écrit.`)
      }
    }
    const ecart = ecartDuLot(ecartesParLesVentes, horsDesLotsEtCandidats)
    if (ecart) {
      window.alert(`La règle est enregistrée, mais ne fait pas ignorer tous les mouvements qu’elle reconnaît. ${ecart.resume}\n\n`
        + ecart.mouvements.map((e) => `${formatDate(e.ligne.date)} — ${libelleExploitable(e.ligne)} — ${formatMoney(e.ligne.montant)} : ${e.raison}`).join('\n'))
    }
    return true
  }

  async function retirerRegle(id: string) {
    // Sous le verrou des écritures de l'écran, relâché après la relecture (relecture du 12/12/2026) : le retrait lit la ligne
    // retirée, et le second envoi du même rendu, ne la trouvant plus, disait un refus d'une règle bien partie.
    await sousVerrou(() => {}, async () => {
      const { data: retiree, error: erreurDuRetrait } = await supabase.from('regles_bancaires_ignorees').delete().eq('id', id).select('id').maybeSingle()
      const erreurRetrait = erreurDuRetrait ?? (retiree ? null : AUCUNE_LIGNE_RETIREE)
      // Refusé, le retrait se DIT : la règle resterait active, et continuerait d'ignorer les prochains mouvements
      // importés que l'opérateur croit désormais à traiter.
      if (erreurRetrait) window.alert(finDePhrase(echecDuGeste(`La règle n’a pas pu être retirée`, erreurRetrait, 'refus de la base')))
      return true
    })
  }

  // Les parts de chaque mouvement ventilé : la pastille de la liste en dit le nombre, la fiche les montre.
  const partsParLigne = useMemo(() => {
    const m = new Map<string, VentilationBancaire[]>()
    for (const v of ventilations) m.set(v.ligne_bancaire_id, [...(m.get(v.ligne_bancaire_id) ?? []), v])
    return m
  }, [ventilations])

  // Les recettes du relevé écrites SANS TAUX sur un dossier assujetti — affectées ou ventilées avant qu'il le
  // devienne : leur TVA n'est dans aucune CA3, et la 2035 compte la taxe en recette. La Checklist les compte et
  // envoie ici ; la pastille « TVA à choisir » les montre dans la liste, la fiche dit quoi faire.
  const idsRecettesSansTaux = useMemo(() => {
    if (!assujettiTva) return new Set<string>()
    return new Set([
      ...recettesAffecteesSansTaux(mouvementsAffectes(lignes, categories, true), true, frontiere).map((m) => m.ligne.id),
      ...recettesVentileesSansTaux(partsDesVentilations(lignes, ventilations, categories, true), true, frontiere).map((l) => l.id),
    ])
  }, [assujettiTva, lignes, categories, ventilations, frontiere])

  // Les mouvements rapprochés d'une échéance de cotisation qui ne PEUVENT pas s'écrire — un encaissement
  // rapproché d'un appel, posé quand l'écran ne regardait pas le sens (lib/cotisationRapprochee.ts). La
  // Checklist les compte et envoie ici ; la pastille « Ne s’écrit pas » les montre, la fiche dit pourquoi. Pas d'un
  // exercice validé : ni le mouvement ni l'échéance n'y changent plus, et la pastille appellerait un geste refusé.
  const idsCotisationsRefusees = useMemo(
    () => new Set(rapprochementsCotisationRefuses(lignes, cotisations, modele.mode, frontiere).map((r) => r.ligne.id)),
    [lignes, cotisations, modele.mode, frontiere],
  )

  // Les parts de chaque virement qui règle plusieurs pièces : la pastille de la liste en dit le nombre, la
  // fiche les montre.
  const reglementsParLigne = useMemo(() => {
    const m = new Map<string, ReglementGroupe[]>()
    for (const r of reglements) m.set(r.ligne_bancaire_id, [...(m.get(r.ligne_bancaire_id) ?? []), r])
    return m
  }, [reglements])

  // CE QUE LES PAIEMENTS D'UNE PIÈCE LAISSENT À PAYER, OU ONT PAYÉ DE TROP — jugé sur le TOTAL de ses paiements
  // (lib/controles.ts), comme la Checklist : comparés un à un à la pièce, les deux paiements d'une facture réglée
  // en deux fois s'en écartaient chacun, et l'écran criait deux fois sur une pièce payée. Sur le relevé ou les
  // parts lus en partie, un paiement non lu ferait paraître une pièce réglée payée en partie : ce reste-là se tait.
  const restesAPayer = useMemo(
    () => (lignesIncompletes || reglementsIncomplets || paiementsDeLaCaisseIncomplets
      ? new Map<string, number>()
      : new Map(piecesPayeesEnPartie(pieces, paiements, modele.mode).map((x) => [x.piece.id, x.reste]))),
    [pieces, paiements, modele.mode, lignesIncompletes, reglementsIncomplets, paiementsDeLaCaisseIncomplets],
  )
  const payeesEnTrop = useMemo(
    () => new Map(sansLesEcartsDeChange(piecesPayeesEnTrop(pieces, paiements), modele.mode).map((x) => [x.piece.id, x.enTrop])),
    [pieces, paiements, modele.mode],
  )
  // CE QU'UN SECOND PAIEMENT PEUT ENCORE RÉGLER, DANS LES DEUX MODÈLES (lib/controles.ts) : la fiche d'un mouvement
  // propose au choix une pièce payée en partie pour son reste, et une règle d'affectation n'affecte pas en lot le
  // mouvement qui en est peut-être le solde. Même silence que le reste à payer sur une lecture partielle : rien n'est
  // alors offert.
  const restesARegler = useMemo(
    () => (lignesIncompletes || reglementsIncomplets || paiementsDeLaCaisseIncomplets
      ? new Map<string, number>() : restesAReglerDesPieces(pieces, paiements)),
    [pieces, paiements, lignesIncompletes, reglementsIncomplets, paiementsDeLaCaisseIncomplets],
  )

  // Mémoïsée parce que `planAuto` en dépend : recréée à chaque rendu, elle relançait le plan — un
  // produit mouvements × pièces — à chaque frappe dans la recherche, et rendait son `useMemo` inopérant.
  const nonRapprochees = useMemo(() => lignes.filter((l) => l.statut === 'non_rapprochee'), [lignes])
  // Un mouvement réservé à des encaissements de factures n'attend pas de pièce : il se compte à part, et seulement sur des
  // ventes lues en entier (étape VF5a2, `comptesDuReleve`).
  const comptesNonRapproches = comptesDuReleve(nonRapprochees, ventes)
  // Les trois comptes des « Écarts à vérifier » : le relevé, les pièces, les échéances et ce qui paie une pièce hors du relevé.
  const comptesDesEcartsTus = lignesIncompletes ?? piecesIncompletes ?? referencesIncompletes ?? reglementsIncomplets ?? paiementsDeLaCaisseIncomplets

  // Le plan vit dans lib/appariementBanque.ts, testé. Il REFUSE de trancher quand deux pièces
  // conviennent aussi bien l'une que l'autre, dans les deux sens — la version précédente parcourait
  // les lignes en « consommant » les pièces au passage, si bien que le premier mouvement rencontré
  // emportait la pièce : pas un choix, un effet de l'ordre de tri, en masse et sur un seul clic.
  // LES CONCURRENTES QUI NE SONT JAMAIS RETENUES (RAPP2-Q2 (A)) : un second dépôt resté « à valider », et une pièce validée dont
  // les paiements se soldent à zéro (un rejet pas encore repris, REJET-Q1) — du même montant, elles rendent le mouvement
  // ambigu, et il sort du lot ; le lot n'écrit jamais sur elles.
  const concurrentes = useMemo(() => concurrentesDuLot(pieces, paiements, modele.mode), [pieces, paiements, modele.mode])
  const planAuto = useMemo(
    () => planRapprochementAutomatique(nonRapprochees, justificatifsDuReleve, cotisations, {
      pieces: piecesHorsRapprochement, cotisations: cotisationsRapprochees,
    }, horsDesLotsEtCandidats, facturesSources, concurrentes),
    [nonRapprochees, justificatifsDuReleve, cotisations, piecesHorsRapprochement, cotisationsRapprochees, horsDesLotsEtCandidats, facturesSources, concurrentes],
  )
  const suggestionsAutomatiques = planAuto.retenus
  const ecartDuLotAutomatique = ecartDuLot(planAuto.ecartesParLesVentes, horsDesLotsEtCandidats)

  // Appariements où le montant, la date ET le fournisseur concordent — le seul cas où valider une
  // pièce n'apprend rien à personne. Le tri vit dans lib/appariementBanque.ts, testé ; ici il ne
  // reste que l'écriture en base. Voir ce module pour pourquoi trois signaux et pas deux.
  //
  // Seules les pièces que rien ne paie encore y entrent : une pièce réglée par la part d'un virement groupé
  // — ou déjà rapprochée — que le lot « Valider et rapprocher » rattacherait à un second mouvement du même
  // montant serait payée deux fois.
  // Un mouvement qu'une échéance de cotisation attend aussi n'est pas certain (`sousLesEcheancesEnFace`, comme RAPP-Q1 pour
  // « Tout rapprocher ») : sa paire passe « à trancher », sous sa raison.
  const { certains: appariementsCertains, aArbitrer: appariementsDouteux } = useMemo(
    () => sousLesEcheancesEnFace(analyserAppariements(
      horsDesNotesDeLExploitant(pieces, modele.mode).filter((p) => !piecesHorsRapprochement.has(p.id)), lignes, facturesSources,
    ), cotisations, cotisationsRapprochees),
    [pieces, lignes, piecesHorsRapprochement, facturesSources, modele.mode, cotisations, cotisationsRapprochees],
  )
  // Sans les paires dont le mouvement porte des encaissements de factures (étape VF5a2), ni celles dont la pièce ne se
  // validerait pas (G3, étape VF6d), que la carte dit à part.
  const lotCertain = lotDesCertains(appariementsCertains.filter((a) => a.piece.statut !== 'validee'), horsDesLotsEtCandidats, refusDeValidation)
  const certainsAValider = lotCertain.aEcrire
  const ecartDuLotCertain = ecartDuLot(lotCertain.ecartesParLesVentes.map((a) => a.ligne), horsDesLotsEtCandidats)
  const resumeDeLaValidation = resumeDesPairesEcartees(lotCertain.ecartesParLaValidation.length)

  // UNE LECTURE PARTIELLE NE COMMANDE PAS D'ÉCRITURE. Les deux lots ci-dessous n'écrivent que ce
  // qu'aucun doute ne sépare, et « aucun doute » veut dire UN SEUL candidat de part et d'autre. Or une
  // unicité se juge sur ce qu'on a LU : que la jumelle d'une pièce (deux factures mensuelles
  // identiques) ou d'un mouvement tombe au-delà d'une lecture tronquée, et l'autre paraît seule —
  // le lot rattache alors le mauvais justificatif, et le second lot VALIDE la pièce sur cette
  // fausse certitude. Le rapprochement ligne à ligne, lui, reste ouvert : c'est l'opérateur qui y
  // tranche, bandeaux sous les yeux.
  // Les parts des règlements groupés en font partie : une pièce payée par une part non lue paraîtrait seule
  // candidate, et le lot la rapprocherait d'un second mouvement.
  // En trésorerie, les pièces figées aussi : une pièce figée qu'on n'a pas lue comme telle paraîtrait seule candidate.
  // Et les ventes facturées d'un dossier basculé (étape VF5a1) : sans elles, un mouvement réservé à l'encaissement d'une
  // facture paraît à rapprocher, et la base refuserait le lot entier (G2).
  const lotAutomatiqueSuspendu = lignesIncompletes ?? piecesIncompletes ?? referencesIncompletes ?? reglementsIncomplets
    ?? (modele.mode === 'tresorerie' ? piecesFigees.motif : null) ?? ventesRetenues ?? paiementsDeLaCaisseIncomplets
    ?? tiersDesPieces.nonLue
  // Les échéances de cotisation aussi : une échéance non lue laisserait certaine une paire que son mouvement lui dispute.
  const lotCertainSuspendu = lignesIncompletes ?? piecesIncompletes ?? referencesIncompletes ?? reglementsIncomplets ?? ventesRetenues
    ?? paiementsDeLaCaisseIncomplets ?? tiersDesPieces.nonLue
  // ET UNE LECTURE PAS ENCORE REVENUE NON PLUS. Pendant une relecture — celle qui suit l'import d'un relevé, le retrait
  // d'une règle —, les deux lots restent à l'écran sur le plan d'AVANT : un mouvement tout juste importé, jumeau de
  // celui que le plan rapproche, n'y est pas encore, et la pièce y paraît seule candidate. Ils attendent la fin de la
  // lecture (`loading`, qui repasse à vrai à chaque relecture). À la première, ils n'existent pas : leurs listes sont vides.
  const lotsEnAttenteDeLecture = loading

  // LES AFFECTATIONS QUE LES RÈGLES PROPOSENT (lib/reglesAffectation.ts). Un mouvement qui a peut-être
  // son justificatif — une pièce ou une échéance du même montant, une pièce du même tiers — en est
  // écarté : affecté, il compterait dans la 2035 à côté de sa pièce. De même un mouvement qui ressemble
  // à une échéance d'emprunt (`empruntPlausible`) : affecté à une catégorie de charge, son CAPITAL
  // compterait en charge — une règle au nom de la banque les désigne aussi bien que ses frais. Ni un
  // prélèvement qui paie exactement une déclaration de TVA (`paiementTvaPlausible`) : la TVA compterait en
  // charge, et la déclaration resterait impayée au 445510.
  //
  // Et en trésorerie, un débit du même montant qu'une NOTE DE FRAIS de l'exploitant (conception 58, § 2.1) : il en est peut-être
  // le remboursement, un mouvement personnel. Affecté à une charge, la dépense compterait deux fois — à la date de la note et à
  // celle du remboursement. La note n'est pas un justificatif possible du mouvement : la raison dite est le mouvement personnel.
  // La raison qui retient un mouvement du lot des règles, et que « Ne jamais comptabiliser ce libellé… » nomme avant d'écrire.
  const justificatifEnFace = useMemo(() => {
    const justificatifs = {
      pieces: horsDesNotesDeLExploitant(pieces, modele.mode), piecesRapprochees: piecesHorsRapprochement, restesARegler, paiements, cotisations, cotisationsRapprochees, ventes: candidats,
      facturesSources,
    }
    // Le signal préparé une fois pour tout le relevé (`signalDuJustificatifPossible`), puis posé à chaque mouvement que le lot prend.
    const signal = signalDuJustificatifPossible(justificatifs)
    return (l: LigneBancaire): string | null => {
      const justificatif = signal(l)
      if (justificatif) return justificatif
      // La question large (`notesRembourseesPeutEtre`, les quatre-vingt-douze jours qui suivent la note, NDF-Q1) : un remboursement
      // POSSIBLE retient le lot.
      if (notesRembourseesPeutEtre(l, pieces, piecesRapprochees, facturesSources, modele.mode).length > 0) return RAISON_REMBOURSEMENT_D_UNE_NOTE
      const emprunt = empruntPlausible(l, emprunts, lignes)
      if (emprunt) return raisonEmpruntPlausible(emprunt)
      // Un prélèvement qui paie exactement une déclaration de TVA : une règle au nom du Trésor le rangerait en charge.
      return raisonPaiementTvaPlausible(l, suivisTva)
    }
  }, [lignes, pieces, piecesHorsRapprochement, restesARegler, paiements, modele.mode, piecesRapprochees, cotisations, cotisationsRapprochees, emprunts, suivisTva, candidats, facturesSources])
  const planRegles = useMemo(() => planAffectationParRegles(lignes, reglesAffectation, categories, assujettiTva, justificatifEnFace, horsDesLots),
    [lignes, reglesAffectation, categories, assujettiTva, justificatifEnFace, horsDesLots])
  const ecartDuLotDesRegles = ecartDuLot(planRegles.ecartesParLesVentes, horsDesLots)
  const idsProposesParRegle = useMemo(() => new Set(planRegles.propositions.map((p) => p.ligne.id)), [planRegles])
  const idsEmpruntPlausible = useMemo(
    () => new Set(nonRapprochees.filter((l) => empruntPlausible(l, emprunts, lignes)).map((l) => l.id)),
    [nonRapprochees, emprunts, lignes],
  )
  // Un mouvement qui règle exactement une déclaration de TVA : la fiche la propose — jamais sur un relevé lu en partie,
  // où un paiement non lu ferait passer une déclaration payée pour une déclaration qui attend ce montant.
  const idsPaiementTvaPlausible = useMemo(
    () => (lignesIncompletes
      ? new Set<string>()
      : new Set(nonRapprochees.filter((l) => paiementTvaPlausible(l, suivisTva)).map((l) => l.id))),
    [lignesIncompletes, nonRapprochees, suivisTva],
  )
  // Toutes les lectures dont le plan dépend : un mouvement tronqué, une pièce ou une échéance non lue
  // (le mouvement paraîtrait sans justificatif), une catégorie ou une règle manquante (une règle plus
  // précise aurait changé la catégorie), un emprunt ou une déclaration de TVA non lus (un prélèvement qui
  // les paie paraîtrait à affecter). Une lecture partielle ne commande pas d'écriture.
  // Et les parts des virements groupés comme les paiements par la caisse (relecture adverse du 12/12/2026) : lus en partie, ils
  // vident les restes à régler (`restesARegler`), et « une pièce payée en partie attend son solde » ne retenait plus le solde,
  // affecté en lot à côté de sa pièce ; un paiement non lu taisait aussi le rejet qu'un crédit défait peut-être.
  const lotReglesSuspendu = lignesIncompletes ?? piecesIncompletes ?? referencesIncompletes
    ?? categoriesIncompletes ?? reglesAffectationIncompletes ?? empruntsIncomplets ?? declarationsTvaIncompletes ?? ventesRetenues
    ?? reglementsIncomplets ?? paiementsDeLaCaisseIncomplets
  const [affectationLotEnCours, setAffectationLotEnCours] = useState(false)
  const [progressionLot, setProgressionLot] = useState<string | null>(null)

  // Écrit le lot par envois (TAILLE_ENVOI_AFFECTATION), chacun tout ou rien : `affecter_mouvements_bancaires`
  // refait pour chaque mouvement les vérifications de l'affectation à l'unité, et refuse l'envoi entier
  // si l'un d'eux n'est plus à traiter. Sous le verrou partagé des écritures de l'écran.
  async function affecterSelonLesRegles() {
    // Ni pendant une relecture (`lotsEnAttenteDeLecture`), comme les deux autres lots : celle qui suit le retrait d'une règle
    // laissait son plan à l'écran, et le lot l'écrivait selon la règle retirée (relecture adverse du 12/12/2026).
    if (planRegles.propositions.length === 0 || lotReglesSuspendu || lotsEnAttenteDeLecture) return
    const lot = envoisDuLot(planRegles.propositions, modele.plan, banquesDesMouvements)
    if ('refus' in lot) { window.alert(lot.refus); return }
    const envois = lot.envois
    const total = planRegles.propositions.length
    await sousVerrou(setAffectationLotEnCours, async () => {
      let faits = 0
      try {
        for (const envoi of envois) {
          setProgressionLot(`${faits} / ${total}`)
          const { error } = await supabase.rpc('affecter_mouvements_bancaires', { p_affectations: envoi })
          // UNE COUPURE N'EST PAS UN REFUS (relecture adverse du 12/12/2026, l'année d'un praticien rapprochée sous un réseau qui
          // tombe) : l'envoi a pu s'écrire sans que la réponse revienne. Le lot s'arrête, dit ce qui est confirmé et ce qui l'est
          // peut-être, et le relevé se relit — même au premier envoi, que « rien de cet envoi n'a été écrit » disait à tort.
          const coupure = error ? gesteDuCabinetCoupe(error, accorderLeGroupe(envoi.length, 'mouvement[s] de l’envoi en cours [est|sont] peut-être affecté[s]')) : null
          if (coupure !== null) {
            window.alert(`${accorderLeGroupe(faits, 'mouvement[s] affecté[s]')} sur ${total} avant la coupure. ${coupure}`)
            return true
          }
          if (error) {
            window.alert(
              `${faits > 0 ? `${faits} mouvement${faits > 1 ? 's' : ''} affecté${faits > 1 ? 's' : ''}, puis l'envoi suivant` : 'Le lot'} a été refusé, et rien de cet envoi n'a été écrit : ${messageErreur(error, 'raison inconnue')}`,
            )
            // Un refus de la base relit le relevé, même au premier envoi (le contrat de `sousVerrou`) : un mouvement traité depuis un
            // autre onglet laissait sinon la carte réoffrir le même lot, refusé à chaque clic.
            return true
          }
          faits += envoi.length
        }
        return true
      } finally {
        setProgressionLot(null)
      }
    })
  }

  // Valide la pièce ET rapproche le mouvement, en une passe. Les deux vont ensemble : c'est la
  // concordance avec la banque qui justifie la validation, la séparer n'aurait pas de sens.
  // Sous le verrou partagé (voir `sousVerrou`) : un double clic enverrait sinon deux fois les mêmes
  // écritures de contrepartie (voir ImportDossierModal, même correctif).
  async function validerEtRapprocherLot() {
    if (certainsAValider.length === 0 || lotCertainSuspendu || lotsEnAttenteDeLecture) return
    await sousVerrou(setRapprochementAuto, async () => {
      const echecs: string[] = []
      // Les pièces validées et rapprochées dont seule l'écriture de banque a été refusée : comptées parmi les faites, dites à part.
      const sansEcritureDeBanque: string[] = []
      // Les pièces dont le montant n'a pas suivi la banque (sql-15#1), dites après le lot.
      const nonAlignees: string[] = []
      // UNE COUPURE ARRÊTE LE LOT (relecture adverse du 12/12/2026) : il continuait, chaque pièce suivante tombant sur le même
      // réseau absent, et disait en anglais (« TypeError: Failed to fetch ») l'échec d'une pièce que la base avait peut-être
      // validée ou rapprochée. Il s'arrête, dit ce qui est confirmé et ce qui l'est peut-être, et le relevé se relit.
      let faits = 0
      const arreterSurLaCoupure = (err: unknown, peutEtre: string): boolean => {
        const coupure = gesteDuCabinetCoupe(err, peutEtre)
        if (coupure === null) return false
        window.alert(`${accorderLeGroupe(faits, 'pièce[s] validée[s] et rapprochée[s]')} sur ${certainsAValider.length} avant la coupure. ${coupure}`
          + (sansEcritureDeBanque.length > 0 ? `\n\nValidées et rapprochées avant la coupure, sans ${ecritureDeBanque} :\n${sansEcritureDeBanque.join('\n')}` : '')
          + (echecs.length > 0 ? `\n\nÉchecs avant la coupure :\n${echecs.join('\n')}` : ''))
        return true
      }
      for (const a of certainsAValider) {
        const nom = a.piece.tiers ?? a.piece.nom_fichier
        // La pièce telle que lue (audit du 28/11/2026) : ses trois signaux — montant, date, tiers — sont ceux que le lot a
        // jugés ; changée depuis, elle ne se valide pas sur eux, et la ligne rendue le dit.
        const { data: valide, error: errPiece } = await retenirLaVersionLue(
          supabase.from('pieces').update({ statut: 'validee' }).eq('id', a.piece.id),
          a.piece as unknown as Record<string, unknown>, colonnesRetenues('pieces', ['montant_ttc', 'date_piece', 'tiers']),
        ).select('id').maybeSingle()
        if (errPiece) {
          if (arreterSurLaCoupure(errPiece, `« ${nom} » est peut-être validée`)) return true
          echecs.push(`${nom} : ${messageErreur(errPiece, 'raison inconnue')}`)
          continue
        }
        if (valide == null) {
          echecs.push(`${a.piece.tiers ?? a.piece.nom_fichier} : changée depuis la lecture, ou écartée par la base — ni validée ni rapprochée`)
          continue
        }

        // Le rapprochement n'est tenté qu'une fois la validation réellement écrite : l'inverse
        // laisserait un mouvement rapproché sur une pièce restée « à valider ».
        // Sur un mouvement encore « à traiter » seulement (voir `rapprocherTout`) : la pièce reste validée — la banque en a
        // confirmé les trois signaux —, sans mouvement, et l'échec le dit.
        const { data: ecrites, error: errLigne } = await supabase
          .from('lignes_bancaires')
          .update({ statut: 'rapprochee', piece_id: a.piece.id })
          .eq('id', a.ligne.id)
          .eq('statut', 'non_rapprochee')
          .select('id')
          .maybeSingle()
        if (errLigne) {
          if (arreterSurLaCoupure(errLigne, `« ${nom} » est validée, et peut-être rapprochée`)) return true
          echecs.push(`${nom} : ${messageErreur(errLigne, 'raison inconnue')}`)
          continue
        }
        if (ecrites == null) {
          echecs.push(`${a.piece.tiers ?? a.piece.nom_fichier} : validée, mais son mouvement n’est plus à traiter (ignoré ou classé entre-temps) — non rapprochée`)
          continue
        }
        faits += 1

        try {
          const { piece, nonAlignee } = await reglerSiLibre(a.piece, a.ligne.id, a.ligne.montant)
          if (nonAlignee) nonAlignees.push(`${a.piece.tiers ?? a.piece.nom_fichier} : ${nonAlignee}`)
          await synchroniserContrepartieBanque(dossierId, pieceAuxEcritures(piece, tiersDesPieces.regle), a.ligne, modele, banquesDesMouvements)
        } catch (err) {
          // La pièce est validée et le mouvement rapproché ; seule la contrepartie comptable manque.
          // On le dit plutôt que de laisser croire que tout est passé.
          if (arreterSurLaCoupure(err, `« ${nom} » est validée et rapprochée, ${ecritureDeBanque} peut-être créée`)) return true
          sansEcritureDeBanque.push(`${a.piece.tiers ?? a.piece.nom_fichier} : ${motifDuRefusDeLaContrepartie(err, banquesDesMouvements, 'raison inconnue')}`)
        }
      }
      if (echecs.length > 0 || sansEcritureDeBanque.length > 0) {
        window.alert(`${accorderLeGroupe(faits, 'pièce[s] validée[s] et rapprochée[s]')}.`
          + (sansEcritureDeBanque.length > 0
            ? `\n\nValidées et rapprochées, sans ${ecritureDeBanque} — « Régénérer » (Écritures) la remet en place :\n${sansEcritureDeBanque.join('\n')}` : '')
          + (echecs.length > 0 ? `\n\nÉchecs :\n${echecs.join('\n')}` : ''))
      }
      if (nonAlignees.length > 0) window.alert(phraseDuMontantQuiNAPasSuivi(nonAlignees))
      return true
    })
  }

  // Applique en une fois tous les rapprochements sûrs (montant + date proches, un seul candidat
  // disponible DE PART ET D'AUTRE) — rien n'est écrit sans ce clic explicite, et le tableau reste
  // modifiable/annulable ligne par ligne ensuite comme n'importe quel rapprochement.
  //
  // Sous le verrou partagé : ce bouton ne portait d'abord que `rapprochementAuto`, un ÉTAT React, pour
  // se désactiver — or un état ne prend effet qu'au rendu suivant, donc un double clic passait les
  // deux dans le même rendu et enverrait deux fois les mêmes écritures de contrepartie. Même défaut
  // que VehiculesCard, ImportDossierModal et « C'est une facture » (DocumentsTab), trouvé en écrivant
  // le test de cet onglet plutôt qu'en le relisant.
  //
  // « Un seul candidat disponible » était annoncé ici bien avant d'être vrai : le tri décidait à la
  // place de l'opérateur quand plusieurs pièces convenaient. C'est `planRapprochementAutomatique`
  // qui le garantit maintenant, et `appariementBanque.test.ts` le fige (describe
  // `planRapprochementAutomatique`, avec ses gardes symétriques). La phrase était au FUTUR
  // alors que le test existait déjà — une promesse qu'on ne peut pas vérifier en la lisant.
  async function rapprocherTout() {
    const maj = planAuto.retenus
    if (maj.length === 0 || lotAutomatiqueSuspendu || lotsEnAttenteDeLecture) return
    await sousVerrou(setRapprochementAuto, async () => {
      // Une échéance de cotisation passe par la base, qui écrit son écriture avec le rapprochement ; une
      // pièce, par une mise à jour suivie de sa contrepartie, comme à la main.
      // UN MOUVEMENT QUI N'EST PLUS À TRAITER NE SE RAPPROCHE PAS : le plan a été calculé sur le relevé LU, et un autre
      // onglet a pu, entre-temps, ignorer ce mouvement ou le classer. La mise à jour sans condition l'écrasait en silence ;
      // elle ne vise plus qu'un mouvement encore « à traiter », et rend la ligne qu'elle a écrite (une au plus : l'identifiant). Rien d'écrit : il est compté
      // à part (`plusATraiter`), sans contrepartie, et l'écran le dit.
      // `coupe` : la réponse perdue (connexion coupée) — l'écriture a pu se faire ; jamais comptée parmi les refus.
      // CHAQUE PIÈCE DU LOT EST RELUE SOUS SA VERSION D'ABORD (VERROU57-Q4 (A), comme « Associer ») : l'écriture de banque se
      // compose sur la pièce lue ; changée depuis (un autre onglet, une autre session) ou illisible, elle s'écarte, comptée et
      // dite « N sur M », les autres s'écrivent, et l'écran se relit. Une relecture coupée arrête le lot avant toute écriture.
      // LE MOUVEMENT D'UNE ÉCHÉANCE AUSSI (sql-5#1) : `rapprocher_cotisation` remplace sans refus le rapprochement d'un mouvement
      // rapproché d'une autre échéance depuis la lecture ; relu changé, il est compté à part (`plusATraiter`), rien n'y part ;
      // illisible, il s'écarte comme un refus ; une relecture coupée arrête le lot avant toute écriture, comme celle d'une pièce.
      const [relectures, mouvementsRelus] = await Promise.all([
        Promise.all(maj.flatMap((m) => (m.cotisationId || !m.pieceId ? [] : [relireLaPiece(m.pieceId)]))),
        Promise.all(maj.flatMap((m) => (m.cotisationId ? [relireLeMouvement(m.ligneId).then((r) => [m.ligneId, r] as const)] : []))),
      ])
      const relues = jugerLesRelectures(relectures)
      const mouvementsRelusParId = new Map(mouvementsRelus)
      if (relues.coupe || mouvementsRelus.some(([, r]) => r.erreur && estUneCoupureDuReseau(r.erreur))) {
        window.alert(phraseDeLaCoupureDuLot(maj.length)); return true
      }
      const ecartees = phraseDesPiecesEcarteesDuLot(relues, maj.length)
      if (ecartees) window.alert(ecartees)
      const aEcrire = maj.filter((m) => m.cotisationId || (m.pieceId !== undefined && relues.telles.has(m.pieceId)))
      const resultats: { error: { message: string } | null; plusATraiter?: boolean; coupe?: boolean }[] = await Promise.all(
        aEcrire.map(async (m) => {
          if (m.cotisationId) {
            const ligne = lignes.find((l) => l.id === m.ligneId)
            const cotisation = cotisations.find((c) => c.id === m.cotisationId)
            if (!ligne || !cotisation) return { error: { message: 'mouvement ou échéance introuvable' } }
            const duMouvement = modeleDuMouvement(modele, ligne, banquesDesMouvements)
            if ('refus' in duMouvement) return { error: { message: duMouvement.refus } }
            const relu = mouvementsRelusParId.get(ligne.id)
            if (!relu || relu.erreur) return { error: { message: `le mouvement n’a pas pu être relu avant d’écrire (${messageErreur(relu?.erreur, 'raison inconnue')})` } }
            if (!mouvementTelQueLu(ligne, relu.ligne)) return { error: null, plusATraiter: true }
            const { error } = await supabase.rpc('rapprocher_cotisation', {
              p_ligne_bancaire_id: ligne.id,
              p_cotisation_id: cotisation.id,
              p_ecritures: ecritureDeLaCotisation(ligne, cotisation, modele.mode, duMouvement.modele.plan),
            })
            return { error: error ? { message: messageErreur(error, 'raison inconnue') } : null, coupe: estUneCoupureDuReseau(error) }
          }
          const { data, error } = await supabase.from('lignes_bancaires').update({ statut: 'rapprochee', piece_id: m.pieceId })
            .eq('id', m.ligneId).eq('statut', 'non_rapprochee').select('id').maybeSingle()
          if (error) return { error: { message: messageErreur(error, 'raison inconnue') }, coupe: estUneCoupureDuReseau(error) }
          return { error: null, plusATraiter: data == null }
        }),
      )
      const plusATraiter = resultats.filter((r) => r.plusATraiter).length
      if (plusATraiter > 0) {
        window.alert(`${plusATraiter} mouvement${plusATraiter > 1 ? 's' : ''} sur ${maj.length} n’${plusATraiter > 1 ? 'ont' : 'a'} pas été rapproché${plusATraiter > 1 ? 's' : ''} : `
          + `${plusATraiter > 1 ? 'ils ne sont' : 'il n’est'} plus à traiter (ignoré${plusATraiter > 1 ? 's' : ''} ou classé${plusATraiter > 1 ? 's' : ''} entre-temps, depuis un autre écran). Rien n’y a été écrit.`)
      }
      // Correctif audit sécurité (rapprochements, Importante) : seules les lignes réellement mises à
      // jour reçoivent leur contrepartie banque — jamais toutes en bloc, sinon un échec isolé (une
      // ligne verrouillée, une erreur réseau au milieu du lot...) laisserait une écriture de
      // contrepartie pour un mouvement qui, en base, n'est en réalité pas rapproché.
      // UNE COUPURE N'EST PAS UN REFUS (relecture adverse du 12/12/2026) : les rapprochements partis sans réponse sont peut-être
      // écrits, sans leur contrepartie, que rien n'écrit ici sur une issue inconnue (« Régénérer », dans Écritures, la pose) ;
      // ils se disent à part des refus, et le relevé se relit.
      const coupes = resultats.filter((r) => r.error && r.coupe)
      const echecs = resultats.filter((r) => r.error && !r.coupe)
      const reussies = aEcrire.filter((_, i) => !resultats[i].error && !resultats[i].plusATraiter)
      // Le compte des confirmés, jamais « les autres ont bien été appliqués » (relecture adverse du 24/12/2026) : une pièce écartée
      // par sa relecture, un mouvement plus à traiter ou une réponse perdue n'en font pas partie.
      if (echecs.length > 0) {
        window.alert(
          `${echecs.length} rapprochement${echecs.length > 1 ? 's' : ''} sur ${maj.length} n'${echecs.length > 1 ? 'ont' : 'a'} pas pu être enregistré${echecs.length > 1 ? 's' : ''} (${echecs[0].error!.message}) — ${accorderLeGroupe(reussies.length, 'rapprochement[s] confirmé[s]')} sur ${maj.length}.`,
        )
      }
      if (coupes.length > 0) {
        window.alert(`${accorderLeGroupe(reussies.length, 'rapprochement[s] confirmé[s]')} sur ${maj.length}. `
          + (gesteDuCabinetCoupe(coupes[0].error, `${accorderLeGroupe(coupes.length, 'rapprochement[s] parti[s] sans réponse [est|sont] peut-être enregistré[s]')} ; une pièce ainsi rapprochée attend alors ${ecritureDeBanque}, que « Régénérer » (Écritures) remet en place`) ?? ''))
      }
      // `allSettled` et non `all` : une contrepartie en échec ne doit pas empêcher les autres d'être
      // créées. Les échecs sont comptés et annoncés en une fois, comme les rapprochements ci-dessus.
      //
      // Le règlement sur le montant bancaire AVANT la contrepartie, comme les deux autres chemins de
      // rapprochement de cet écran. Il manquait à celui-ci depuis qu'il existe : une pièce en devise
      // rapprochée par le lot restait « provisoire » au cours BCE alors que la banque venait de donner
      // son montant réel — un jumeau qu'on corrige d'un seul côté (voir lib/reglementBanque.ts).
      // Les pièces dont le montant n'a pas suivi la banque (sql-15#1), dites en une fois.
      const nonAlignees: string[] = []
      const contreparties = await Promise.allSettled(
        reussies
          .filter((m): m is { ligneId: string; pieceId: string } => !!m.pieceId)
          .map(async (m) => {
            const ligne = lignes.find((l) => l.id === m.ligneId)
            const pieceAvant = pieces.find((p) => p.id === m.pieceId)
            if (!ligne || !pieceAvant) return
            const { piece, nonAlignee } = await reglerSiLibre(pieceAvant, ligne.id, ligne.montant)
            if (nonAlignee) nonAlignees.push(`${pieceAvant.tiers ?? pieceAvant.nom_fichier} : ${nonAlignee}`)
            await synchroniserContrepartieBanque(dossierId, pieceAuxEcritures(piece, tiersDesPieces.regle), ligne, modele, banquesDesMouvements)
          }),
      )
      if (nonAlignees.length > 0) window.alert(phraseDuMontantQuiNAPasSuivi(nonAlignees))
      // Une contrepartie partie sans réponse est peut-être en base (lot 4) : dite à part des refus rendus, jamais « pas pu être créée ».
      const rejetees = contreparties.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      const contrepartiesCoupees = rejetees.filter((r) => estUneCoupureDuReseau(r.reason))
      const contrepartiesEnEchec = rejetees.filter((r) => !estUneCoupureDuReseau(r.reason))
      const genreDeLEcriture = modele.mode === 'engagement' ? 'de règlement' : 'de contrepartie banque'
      if (contrepartiesEnEchec.length > 0) {
        const premier = contrepartiesEnEchec[0]
        window.alert(
          `${contrepartiesEnEchec.length} écriture${contrepartiesEnEchec.length > 1 ? 's' : ''} ${genreDeLEcriture} n'${contrepartiesEnEchec.length > 1 ? 'ont' : 'a'} pas pu être créée${contrepartiesEnEchec.length > 1 ? 's' : ''} (${motifDuRefusDeLaContrepartie(premier.reason, banquesDesMouvements, 'raison inconnue')}) — les rapprochements, eux, sont enregistrés.`,
        )
      }
      if (contrepartiesCoupees.length > 0) {
        window.alert(gesteDuCabinetCoupe(contrepartiesCoupees[0].reason,
          `${accorderLeGroupe(contrepartiesCoupees.length, `écriture[s] ${genreDeLEcriture} [est|sont] peut-être créée[s]`)} — sinon « Régénérer » (Écritures) `
          + `${contrepartiesCoupees.length > 1 ? 'les' : 'la'} remet en place ; les rapprochements, eux, sont enregistrés`) ?? '')
      }
      return true
    })
  }

  // Le mouvement ouvert, relu dans `lignes` à chaque rendu — voir `mouvementOuvert`.
  const ligneOuverte = mouvementOuvert ? lignes.find((l) => l.id === mouvementOuvert.id) ?? null : null
  const mouvementVisible = ligneOuverte !== null && panneauMouvement.ouvert
  // Ce que le mouvement ouvert est pour l'assurance maladie (NOE5b), hors d'un code qui n'offre pas l'association.
  const ficheAssuranceMaladie: AssuranceMaladieDeLaFiche = ligneOuverte && associationOfferte
    ? assuranceMaladieDeLaFiche(rapprochementAssuranceMaladie, ligneOuverte) : { genre: 'rien' }

  function ouvrirMouvement(ligne: LigneBancaire, rang: number) {
    if (!panneauMouvement.ouvrir()) return
    setMouvementOuvert({ id: ligne.id, rang })
  }

  function fermerMouvement() {
    if (panneauMouvement.fermer()) setMouvementOuvert(null)
  }

  // « Mouvement N sur M » sur la liste AFFICHÉE, comme la fiche d'une pièce. Un mouvement qui en est
  // sorti — rapproché sous le filtre « Non rapprochés », le cas courant — a laissé sa place à son
  // suivant : « Suivant » mène à celui-là, et on enchaîne sans revenir à la liste.
  const rangAffiche = ligneOuverte ? affiches.findIndex((l) => l.id === ligneOuverte.id) : -1
  const rangRepere = rangAffiche !== -1 ? rangAffiche : mouvementOuvert?.rang ?? -1
  // Le RENDU par tranches (lib/useTranchesDuTableau.ts) : `affiches` reste entière pour la fiche, les lots et les comptes ;
  // seules ses premières lignes se rendent, le mouvement ouvert toujours compris.
  const tranches = useTranchesDuTableau(affiches, dossierId, mouvementVisible ? rangAffiche : -1)
  const rangPrecedent = rangRepere - 1
  const rangSuivant = rangAffiche !== -1 ? rangAffiche + 1 : rangRepere
  const navigationMouvement = {
    position: rangAffiche === -1 ? 'Mouvement hors de la liste affichée' : `Mouvement ${rangAffiche + 1} sur ${affiches.length}`,
    precedent: rangPrecedent >= 0 && rangPrecedent < affiches.length
      ? () => ouvrirMouvement(affiches[rangPrecedent], rangPrecedent)
      : null,
    suivant: rangSuivant >= 0 && rangSuivant < affiches.length
      ? () => ouvrirMouvement(affiches[rangSuivant], rangSuivant)
      : null,
  }

  return (
    <div ref={focusDeLOnglet.ref} onFocusCapture={focusDeLOnglet.onFocusCapture}>
      <BandeauLecturePartielle
        quoi="Les mouvements bancaires"
        accord="lus"
        motif={lignesIncompletes}
        consequence={
          'Les totaux, le contrôle de solde et le rapprochement ci-dessous portent donc sur une ' +
          'partie du relevé, et l’import comme les rapprochements en lot sont suspendus. Rechargez ' +
          'la page avant de vous appuyer dessus.'
        }
      />

      {/* Deux bandeaux et non un seul : la `consequence` est ce qui distingue « lecture partielle »
          d'un avertissement utile, et les deux manques ne produisent pas la même erreur. */}
      <BandeauLecturePartielle
        quoi="Les pièces à rapprocher"
        motif={piecesIncompletes}
        consequence={
          'Des justificatifs manquent donc dans les candidats au rapprochement : un mouvement peut ' +
          'ressortir « sans pièce » alors que la pièce existe, et les rapprochements en lot sont ' +
          'suspendus. Rechargez la page avant d’arbitrer.'
        }
      />

      <BandeauLecturePartielle
        quoi="Les cotisations et les règles « toujours ignorer »"
        motif={referencesIncompletes}
        consequence={
          'Un mouvement peut donc rester « à traiter » alors qu’une cotisation ou une règle le ' +
          'couvre. L’import d’un relevé, dont le statut écrit en base suivrait cette liste tronquée, ' +
          'et le rapprochement automatique sont suspendus. Rechargez la page.'
        }
      />

      <BandeauLecturePartielle
        quoi="Les catégories"
        motif={categoriesIncompletes}
        consequence={
          'Un mouvement affecté peut donc s’afficher sans le nom de sa catégorie, et la liste de choix ' +
          'de la fiche d’un mouvement peut en manquer. Rechargez la page avant d’affecter.'
        }
      />

      <BandeauLecturePartielle
        quoi="Les emprunts"
        accord="lus"
        motif={empruntsIncomplets}
        consequence={
          'Un emprunt peut donc manquer au choix de la fiche d’un mouvement, et un paiement qui ressemble à ' +
          'l’une de ses échéances n’être pas reconnu : l’affectation en lot est suspendue. Rechargez la page.'
        }
      />

      <BandeauLecturePartielle
        quoi="Les parts des mouvements ventilés"
        motif={ventilationsIncompletes}
        consequence={
          'Un mouvement ventilé peut donc s’afficher sans toutes ses parts, et modifier une ventilation est ' +
          'suspendu. Rechargez la page.'
        }
      />

      <BandeauLecturePartielle
        quoi="Les parts des virements qui règlent plusieurs pièces"
        motif={reglementsIncomplets}
        consequence={
          'Une pièce déjà payée peut donc paraître sans paiement, et un virement groupé s’afficher sans toutes ses ' +
          'pièces. Régler plusieurs pièces et les rapprochements en lot sont suspendus. Rechargez la page.'
        }
      />

      <BandeauLecturePartielle
        quoi="Les écritures validées et les immobilisations du dossier"
        motif={piecesFigees.motif}
        consequence={modele.mode === 'tresorerie'
          ? 'Une pièce qu’un exercice validé a figée peut donc être proposée au rapprochement : l’application refuserait d’en ' +
            'redater les écritures validées. Le rapprochement automatique est suspendu. Rechargez la page.'
          : 'Une pièce qu’un exercice validé a figée peut donc paraître encore alignable sur le montant de la banque : la ' +
            'base refusera d’en changer le montant, et son règlement s’écrira au montant du mouvement. Rechargez la page.'}
      />

      <BandeauLecturePartielle
        quoi="Les déclarations de TVA"
        motif={declarationsTvaIncompletes}
        consequence={
          'Une déclaration peut donc manquer au choix de la fiche d’un mouvement, et un prélèvement qui la paie n’être pas ' +
          'reconnu : l’affectation en lot est suspendue. Rechargez la page.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les lettrages faits à la main"
        accord="lus"
        motif={modele.mode === 'engagement' ? lettragesManuels.motif : null}
        consequence={
          'Une facture qu’un lettrage solde avec son avoir peut donc paraître sans mouvement bancaire, et son montant ' +
          'introuvable dans le relevé. Rechargez la page.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les ventes facturées du dossier"
        motif={ventes.etat === 'incomplete' ? ventes.motif : null}
        consequence={
          'Un mouvement réservé à l’encaissement d’une facture, ou classé par ses encaissements, ne se reconnaît donc pas : la ' +
          'fiche d’un mouvement n’offre aucun geste, et les rapprochements et l’affectation en lot sont suspendus. Rechargez la page.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les règles d’affectation"
        motif={reglesAffectationIncompletes}
        consequence={
          'Une règle plus précise peut donc manquer, et la catégorie proposée à un mouvement être fausse. ' +
          'L’affectation en lot et l’enregistrement d’une nouvelle règle sont suspendus. Rechargez la page.'
        }
      />

      {/* `lectureEnCours` : pendant la lecture de l'onglet — la première comme chaque relecture —, `lignes` et `regles` sont
          vides ou d'avant la dernière écriture. Un import y dédoublonnerait contre rien : la sœur de la lecture tronquée. */}
      {/* La connexion bancaire, sous son module (conception 56, OPT3) ; l'import par fichier reste au socle. */}
      {estOuvert('connexion_bancaire', modulesOuverts) ? <ConnexionBancaireCard
        dossierId={dossierId}
        lignes={lignes}
        regles={regles}
        suspension={lignesIncompletes ?? referencesIncompletes}
        lectureEnCours={loading}
        frontiere={frontiere}
        lectureDesComptes={lectureDesComptesDuReleve}
        controlesReleves={controlesReleves}
        onImported={apresLImport}
      /> : <AvisDuModuleFerme quoi="La connexion bancaire, qui importe le relevé depuis la banque," module="connexion_bancaire" cadre="dossier" />}

      <ImportCsv
        dossierId={dossierId}
        onImported={apresLImport}
        regles={regles}
        lignesExistantes={lignes}
        lectureIncomplete={lignesIncompletes ?? referencesIncompletes}
        lectureEnCours={loading}
        frontiere={frontiere}
        controlesReleves={controlesReleves}
      />

      {rupturesDuReleve.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            {rupturesDuReleve.length === 1 ? 'Deux relevés ne se suivent pas' : `${rupturesDuReleve.length} paires de relevés ne se suivent pas`}
            <span className="badge badge-warning">à regarder</span>
          </h3>
          <p className="muted" style={{ marginTop: -8 }}>
            Chaque relevé boucle en lui-même, mais le solde de clôture de l’un n’est pas le solde d’ouverture du suivant : un
            relevé exporté en partie, ou une période qui n’a pas été importée. Rien n’est bloqué.
          </p>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {rupturesDuReleve.map((j) => (
              <li key={`${j.precedent.id}|${j.suivant.id}`} style={{ marginBottom: 4 }}>{phraseDeLaRupture(j)}</li>
            ))}
          </ul>
        </div>
      )}

      {relevesIncoherents.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            {relevesIncoherents.length === 1 ? 'Un relevé ne boucle pas' : `${relevesIncoherents.length} relevés ne bouclent pas`}
            <span className="badge badge-danger">à traiter</span>
          </h3>
          <p className="muted" style={{ marginTop: -8 }}>
            Solde d'ouverture + somme des mouvements ne donne pas le solde de clôture : il manque
            probablement des opérations dans le fichier importé. Tant que l'écart n'est pas expliqué,
            les totaux bancaires de ce dossier — et tout ce qui en découle — sont incomplets.
          </p>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {relevesIncoherents.map((c) => (
              <li key={c.id} style={{ marginBottom: 4 }}>
                {c.source_fichier ?? 'Relevé sans nom de fichier'}
                {c.periode_debut && c.periode_fin ? ` (${formatDate(c.periode_debut)} → ${formatDate(c.periode_fin)})` : ''}
                {' — écart de '}<strong>{formatMoney(Math.abs(c.ecart))}</strong>
                {' : '}{formatMoney(c.solde_initial)} + {formatMoney(c.somme_mouvements)} ={' '}
                {formatMoney(c.solde_initial + c.somme_mouvements)}, alors que la clôture indique {formatMoney(c.solde_final)}.
              </li>
            ))}
          </ul>
        </div>
      )}

      {relevesQuiNeTiennentPlusDuReleve.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            {relevesQuiNeTiennentPlusDuReleve.length === 1 ? 'Un relevé ne tient plus depuis son import'
              : `${relevesQuiNeTiennentPlusDuReleve.length} relevés ne tiennent plus depuis leur import`}
            <span className="badge badge-warning">à regarder</span>
          </h3>
          <p className="muted" style={{ marginTop: -8 }}>
            Chaque relevé bouclait à son import. Depuis, un mouvement de sa période a été retiré, ajouté ou changé : la somme des
            mouvements de sa période n’est plus celle du fichier, et ses jours ne comptent plus comme couverts. {ceQueRetientLeReleve(RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU)}
          </p>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {relevesQuiNeTiennentPlusDuReleve.map((r) => (
              <li key={r.controle.id} style={{ marginBottom: 4 }}>{typo(phraseDuReleveQuiNeTientPlus(r))}</li>
            ))}
          </ul>
          {/* REL-BQ1-Q10 (A), tranchée le 20/12/2026 (lib/remedeDuReleve.ts) : les mouvements que l'import du relevé n'a pas écrits, et
              leur retrait. La carte ne se montre que sur un relevé et des contrôles lus en entier ; pendant une relecture, aucun
              geste, mais le remède reste monté : la phrase qui dit l'issue d'un retrait survit à la relecture qui le suit.
              Drapeau baissé (son état d'avant, gardé par les tests), la carte d'hier. */}
          {REMEDE_DU_RELEVE_PREVU && (
            <RemedeDuReleve dossierId={dossierId} releves={relevesQuiNeTiennentPlusDuReleve} controles={controlesReleves ?? AUCUN_CONTROLE_DU_REMEDE}
              lignes={lignes} frontiere={frontiere}
              enRelecture={loading} onRelire={load} />
          )}
        </div>
      )}

      {/* IMPORT-COMPTE-Q1 (A) (lib/retraitDUnImport.ts, la préparée n° 128) : les relevés contrôlés du dossier et « Retirer cet
          import », pour un relevé importé sous le mauvais compte. Drapeau baissé tant que la fonction n'est pas en base : rien. */}
      {RETRAIT_D_UN_IMPORT_PREVU && (
        <RetraitDUnImport dossierId={dossierId} controles={controlesReleves} lignes={lignes} lignesIncompletes={lignesIncompletes}
          frontiere={frontiere} lectureDesComptes={lectureDesComptesDuReleve} enRelecture={loading} onRelire={load} />
      )}

      {piecesMontantSuspect.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            {piecesMontantSuspect.length === 1
              ? 'Un montant ne correspond à aucun mouvement bancaire'
              : `${piecesMontantSuspect.length} montants ne correspondent à aucun mouvement bancaire`}
            <span className="badge badge-danger">à vérifier</span>
          </h3>
          <p className="muted" style={{ marginTop: -8 }}>
            Ce montant n'apparaît nulle part dans le relevé importé, à aucune date. Deux causes
            possibles, qu'aucune règle ne peut départager à votre place : soit le relevé est incomplet
            (l'opération n'a jamais été déposée sur ce compte), soit le montant lu sur la pièce est
            faux — l'extraction a pu prendre un sous-total, un solde antérieur ou un montant déjà réglé
            au lieu du total du document.
          </p>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {piecesMontantSuspect.map((p) => (
              <li key={p.id} style={{ marginBottom: 4 }}>
                {p.tiers ?? 'Fournisseur non lu'} — {formatMoney(p.montant_ttc ?? 0)}
                {p.date_piece ? ` (${formatDate(p.date_piece)})` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="card" style={{ marginBottom: 20 }}>
        <h3 style={{ marginTop: 0 }}>Écarts à vérifier</h3>
        {/* Ces trois comptes se calculent sur le relevé, les pièces et les cotisations : avant leur lecture, ils disaient
            « 0 mouvement(s) non rapproché(s) (0,00 €) · 0 pièce(s)… » d'un dossier qui en a peut-être des centaines. Ils
            suivent la règle du tableau plus bas — `loading` repasse à vrai à chaque relecture. */}
        <p className="muted" style={{ margin: 0 }}>
          {/* Ni sur une lecture partielle (relecture adverse du 12/12/2026) : « 0 mouvement bancaire non rapproché (0,00 €) » d'un
              relevé dont rien n'est revenu, ou des pièces « sans mouvement » dont le mouvement n'a pas été lu — un compte ne se
              dit que de listes toutes lues en entier. Les bandeaux plus haut disent laquelle. */}
          {loading ? 'Chargement…' : comptesDesEcartsTus !== null ? `Ces comptes se taisent tant qu’une lecture reste partielle (voir plus haut) : ${comptesDesEcartsTus}.` : (
            // Rien à confronter, toutes les listes lues en entier : trois « 0 » de suite se lisaient comme un contrôle passé
            // d'un dossier où rien n'est encore entré (relecture du dossier neuf, 18/12/2026).
            comptesNonRapproches.etat === 'connus' && comptesNonRapproches.aRapprocher.nombre === 0 && comptesNonRapproches.reserves.nombre === 0
              && piecesSansMouvement.length === 0 && cotisationsSansMouvement.length === 0
              ? 'Aucun écart : aucun mouvement à rapprocher, aucune pièce validée ni échéance de cotisation qui attende le sien.'
              : (
                <>
                  {texteDesNonRapproches(comptesNonRapproches)}
                  {' · '}
                  {accorderLeGroupe(piecesSansMouvement.length, 'pièce[s] validée[s] sans mouvement bancaire correspondant')}
                  {' · '}
                  {accorderLeGroupe(cotisationsSansMouvement.length, 'échéance[s] de cotisation sans mouvement bancaire correspondant')}
                </>
              )
          )}
        </p>
        {suggestionsAutomatiques.length > 0 && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ marginTop: 10 }}
            disabled={rapprochementAuto || actionMouvementEnCours || affectationLotEnCours || lotAutomatiqueSuspendu !== null || lotsEnAttenteDeLecture}
            onClick={rapprocherTout}
          >
            {rapprochementAuto ? 'Rapprochement…' : `Tout rapprocher automatiquement (${suggestionsAutomatiques.length})`}
          </button>
        )}
        {suggestionsAutomatiques.length > 0 && lotsEnAttenteDeLecture && (
          <p className="muted" style={{ marginTop: 8, marginBottom: 0 }}>
            Le relevé du dossier est en cours de lecture : le rapprochement automatique attend la fin de la lecture. Un
            mouvement qui paraît n'avoir qu'une pièce possible peut en avoir une seconde tout juste importée.
          </p>
        )}
        {/* La règle du tiers des pièces pas encore lue (PATIENT-FEC-Q1, le drapeau levé) n'est pas une lecture incomplète : elle se lève
            d'elle-même au retour des comptes, sans rien recharger. Sa phrase dit ce qui attend, jamais « Rechargez la page ». */}
        {suggestionsAutomatiques.length > 0 && lotAutomatiqueSuspendu && lotAutomatiqueSuspendu === tiersDesPieces.nonLue && (
          <p className="muted" style={{ marginTop: 8, marginBottom: 0 }}>
            Le rapprochement automatique attend : {phraseDuTiersNonLu(lotAutomatiqueSuspendu)}
          </p>
        )}
        {suggestionsAutomatiques.length > 0 && lotAutomatiqueSuspendu && lotAutomatiqueSuspendu !== tiersDesPieces.nonLue && (
          <p className="error-text" style={{ marginTop: 8, marginBottom: 0 }}>
            Rapprochement automatique suspendu : une lecture est incomplète ({lotAutomatiqueSuspendu}).
            Un mouvement qui paraît n'avoir qu'une pièce possible peut en avoir une seconde qu'on n'a
            pas lue. Rechargez la page.
          </p>
        )}
        {/* Un bouton qui annonce N en en traitant moins ne dit pas où sont passées les autres — même
            règle que la feuille « Pièces manquantes » d'un pack. Ces lignes-là ont bien des
            candidates, mais plusieurs conviennent aussi bien : les départager demande d'ouvrir les
            documents, et c'est le travail de l'opérateur, pas celui d'un tri. */}
        {planAuto.ecartesPourAmbiguite > 0 && (
          <p className="muted" style={{ marginTop: 8, marginBottom: 0 }}>
            {accorderLeGroupe(planAuto.ecartesPourAmbiguite, 'mouvement[s] [a|ont] plusieurs pièces ou échéances possibles et ne [est|sont] pas rapproché[s] automatiquement')}
            {' — ouvrez la ligne pour choisir.'}
          </p>
        )}
        {ecartDuLotAutomatique && <EcartDesVentes lot="Rapprochement automatique" ecart={ecartDuLotAutomatique} />}
        {reglesAffectation.length > 0 && (
          <p className="muted" style={{ marginTop: 8, marginBottom: 0 }}>
            Règles d'affectation :{' '}
            {reglesAffectation.map((r) => (
              <span key={r.id} className="badge badge-neutral" style={{ marginRight: 6 }}>
                {typo(`« ${r.motif} »`)} · {r.sens === 'encaissement' ? 'encaissements' : 'paiements'} →{' '}
                {categories.find((c) => c.id === r.categorie_id)?.libelle ?? 'catégorie non lue'}
                <button
                  type="button"
                  onClick={() => retirerRegleAffectation(r)}
                  style={{ marginLeft: 6, border: 'none', background: 'none', cursor: 'pointer', color: 'inherit', fontWeight: 700 }}
                  title="Retirer cette règle"
                  aria-label={`Retirer la règle « ${r.motif} »`}
                >
                  ×
                </button>
              </span>
            ))}
          </p>
        )}
        {regles.length > 0 && (
          <p className="muted" style={{ marginTop: 8, marginBottom: 0 }}>
            Ignorés automatiquement :{' '}
            {regles.map((r) => (
              <span key={r.id} className="badge badge-neutral" style={{ marginRight: 6 }}>
                {/* Inopérante (`regleOperante`) : son motif ne désigne pas un tiers, elle ne fait plus rien ignorer. Le
                    drapeau levé (REGLES-Q1), le sens qu'elle retient, comme une règle d'affectation : « les deux sens »
                    pour une règle d'avant, qui fait ignorer aussi les encaissements. */}
                {regleOperante(r) ? r.motif : `${r.motif} (inopérante : motif trop commun)`}
                {SENS_DES_REGLES_IGNOREES_EXPORTE && ` · ${motsDuSens(sensDeLaRegleSelon(true, r))}`}
                <button
                  type="button"
                  onClick={() => retirerRegle(r.id)}
                  style={{ marginLeft: 6, border: 'none', background: 'none', cursor: 'pointer', color: 'inherit', fontWeight: 700 }}
                  title="Retirer cette règle"
                >
                  ×
                </button>
              </span>
            ))}
          </p>
        )}
      </div>

      {(certainsAValider.length > 0 || ecartDuLotCertain || resumeDeLaValidation) && (
        <div className="card" style={{ marginBottom: 14, borderLeft: '3px solid var(--color-primary)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <h3 style={{ margin: 0 }}>Rapprochements certains ({certainsAValider.length})</h3>
              <p className="muted" style={{ margin: '4px 0 0' }}>
                {/* La fenêtre de `analyserAppariements`, qui forme ce lot : l'écran annonçait celle, plus étroite, de
                    « Tout rapprocher ». */}
                Pour ces pièces, la banque confirme les trois : le montant au centime, la date à
                {' '}{JOURS_TOLERANCE} jours près avec un seul rapprochement possible, et le fournisseur dans
                le libellé du mouvement. Les relire une par une n'apprendrait rien.
              </p>
            </div>
            {certainsAValider.length > 0 && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={rapprochementAuto || actionMouvementEnCours || affectationLotEnCours || lotCertainSuspendu !== null || lotsEnAttenteDeLecture}
                onClick={validerEtRapprocherLot}
              >
                {rapprochementAuto ? 'Traitement…' : certainsAValider.length === 1 ? 'Valider et rapprocher cette pièce' : `Valider et rapprocher les ${certainsAValider.length}`}
              </button>
            )}
          </div>
          {lotsEnAttenteDeLecture && (
            <p className="muted" style={{ marginTop: 8, marginBottom: 0 }}>
              Le relevé du dossier est en cours de lecture : la validation en lot attend la fin de la lecture. « Un seul
              rapprochement possible » ne se juge que sur tout le relevé, mouvements tout juste importés compris.
            </p>
          )}
          {lotCertainSuspendu && lotCertainSuspendu === tiersDesPieces.nonLue && (
            <p className="muted" style={{ marginTop: 8, marginBottom: 0 }}>
              La validation en lot attend : {phraseDuTiersNonLu(lotCertainSuspendu)}
            </p>
          )}
          {lotCertainSuspendu && lotCertainSuspendu !== tiersDesPieces.nonLue && (
            <p className="error-text" style={{ marginTop: 8, marginBottom: 0 }}>
              Validation en lot suspendue : une lecture est incomplète ({lotCertainSuspendu}). « Un seul
              rapprochement possible » ne se juge que sur tout le relevé et toutes les pièces. Rechargez
              la page.
            </p>
          )}
          {/* Repliée en fiches sous 520 pixels de carte (08/10/2026) : sur téléphone, le mouvement apparié — sa date et son écart — était
              coupé au bord, et le libellé bancaire hors de vue ; c'est lui qui dit à quoi la pièce a été appariée. La carte a sa marge.
              Enveloppée sans être réindentée : la carte peut ne dire que ce qu'elle écarte (étape VF5a2). */}
          {/* Le nom d'un fournisseur se coupe entre ses mots, jamais au milieu : seul un nom de fichier, un seul « mot », porte
              `.nom-fichier`. Posée sur la cellule entière, la classe laissait le libellé bancaire, insécable, réduire la colonne
              « Pièce » à 64 px à 1 024 px de large — « Médi|fourn|i », « Hygi|ène » (démonstration rejouée, 17/12/2026). */}
          {certainsAValider.length > 0 && (
          <div className="table-scroll tableau-adaptable" style={{ marginTop: 12 }}>
            <table className="table-empilable-etroite table-empilable-sans-jeu">
              <thead>
                <tr>
                  <th>Pièce</th>
                  <th style={{ textAlign: 'right' }}>Montant</th>
                  <th>Date pièce</th>
                  <th>Mouvement</th>
                  <th>Libellé bancaire</th>
                </tr>
              </thead>
              <tbody>
                {certainsAValider.map((a) => (
                  <tr key={a.piece.id}>
                    <td data-libelle="Pièce">{a.piece.tiers ?? <span className="nom-fichier">{a.piece.nom_fichier}</span>}</td>
                    <td data-libelle="Montant" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{formatMoney(a.piece.montant_ttc ?? 0)}</td>
                    <td data-libelle="Date pièce">{formatDate(a.piece.date_piece!)}</td>
                    <td data-libelle="Mouvement">
                      <div>
                        {formatDate(a.ligne.date)}
                        <span className="muted" style={{ marginLeft: 6, whiteSpace: 'nowrap' }}>({a.ecartJours} j)</span>
                      </div>
                    </td>
                    <td data-libelle="Libellé bancaire" className="muted">
                      {/* La coupe à points de suspension est sur une `div`, pas sur la cellule : voir les mouvements proposés par les règles. */}
                      <div style={{ maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {libelleExploitable(a.ligne)}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
          {ecartDuLotCertain && <EcartDesVentes lot="Validation en lot" ecart={ecartDuLotCertain} />}
          {resumeDeLaValidation && <EcartDeLaValidation resume={resumeDeLaValidation} paires={lotCertain.ecartesParLaValidation} />}
        </div>
      )}

      {appariementsDouteux.length > 0 && (
        <div className="card" style={{ marginBottom: 14, borderLeft: '3px solid var(--color-warning)' }}>
          <h3 style={{ marginTop: 0 }}>À trancher par vous ({appariementsDouteux.length})</h3>
          <p className="muted" style={{ marginTop: -8 }}>
            Le montant et la date collent, mais quelque chose empêche de conclure.
          </p>
          {/* Repliée en fiches, comme les pièces certaines plus haut : « Pourquoi » — ce qui empêche de conclure — est la colonne que
              l'opérateur vient lire, et elle passait derrière un défilement latéral. */}
          <div className="table-scroll tableau-adaptable">
            <table className="table-empilable-etroite table-empilable-sans-jeu">
              <thead>
                <tr>
                  <th>Pièce</th>
                  <th style={{ textAlign: 'right' }}>Montant</th>
                  <th>Date pièce</th>
                  <th>Pourquoi</th>
                  <th>Libellé bancaire</th>
                </tr>
              </thead>
              <tbody>
                {appariementsDouteux.map((a) => (
                  <tr key={`${a.piece.id}-${a.ligne.id}`}>
                    <td data-libelle="Pièce">{a.piece.tiers ?? <span className="nom-fichier">{a.piece.nom_fichier}</span>}</td>
                    <td data-libelle="Montant" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{formatMoney(a.piece.montant_ttc ?? 0)}</td>
                    <td data-libelle="Date pièce">{formatDate(a.piece.date_piece!)}</td>
                    {/* Le mouvement d'une paire que les ventes facturées réservent, ou qu'un de leurs candidats justifie peut-être
                        (étape VF5e) : ce qui empêche aussi de conclure se dit, sous leurs mots. */}
                    <td data-libelle="Pourquoi" style={{ color: 'var(--color-warning)' }}>
                      {horsDesLotsEtCandidats.has(a.ligne.id) ? `${a.motif} — ${horsDesLotsEtCandidats.get(a.ligne.id)}` : a.motif}
                    </td>
                    <td data-libelle="Libellé bancaire" className="muted">
                      <div style={{ maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {libelleExploitable(a.ligne)}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Après les pièces, et c'est voulu : un mouvement qui a son justificatif se rapproche, il ne
          s'affecte pas — le plan les écarte, et les montre à part. */}
      {(planRegles.propositions.length + planRegles.aRapprocher.length + planRegles.refus.length + planRegles.conflits.length
        + planRegles.ecartesParLesVentes.length) > 0 && (
        <div className="card" style={{ marginBottom: 14, borderLeft: '3px solid var(--color-primary)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <h3 style={{ margin: 0 }}>Affectations proposées par vos règles ({planRegles.propositions.length})</h3>
              <p className="muted" style={{ margin: '4px 0 0' }}>
                Chaque mouvement ci-dessous porte un libellé qu'une de vos règles reconnaît. Rien n'est écrit
                sans ce clic : chacun le sera sur le compte de sa catégorie face à la banque, comme une
                affectation faite à la main — une recette d'un dossier assujetti au hors taxe, sa TVA à côté,
                au taux de sa règle —, et compté dans la 2035 à sa date.
              </p>
            </div>
            {planRegles.propositions.length > 0 && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={affectationLotEnCours || rapprochementAuto || actionMouvementEnCours || lotReglesSuspendu !== null || lotsEnAttenteDeLecture}
                onClick={affecterSelonLesRegles}
              >
                {affectationLotEnCours
                  ? `Affectation…${progressionLot ? ` (${progressionLot})` : ''}`
                  : planRegles.propositions.length === 1 ? 'Affecter ce mouvement' : `Affecter les ${planRegles.propositions.length}`}
              </button>
            )}
          </div>
          {lotReglesSuspendu && planRegles.propositions.length > 0 && (
            <p className="error-text" style={{ marginTop: 8, marginBottom: 0 }}>
              Affectation en lot suspendue : une lecture est incomplète ({lotReglesSuspendu}). Un mouvement
              peut avoir un justificatif qu'on n'a pas lu, ou une règle plus précise qu'on n'a pas lue.
              Rechargez la page.
            </p>
          )}
          {planRegles.propositions.length > 0 && (
            <ul style={{ margin: '10px 0 0', paddingLeft: 20 }}>
              {totauxParCategorie(planRegles.propositions).map((t) => (
                <li key={t.categorie.id}>
                  <strong>{t.categorie.libelle}</strong> ({t.categorie.compte_comptable}) : {t.nombre} mouvement{t.nombre > 1 ? 's' : ''},{' '}
                  {formatMoney(t.montant)}
                </li>
              ))}
            </ul>
          )}
          {planRegles.propositions.length > 0 && (
            <details style={{ marginTop: 10 }}>
              <summary>Voir les {planRegles.propositions.length} mouvement{planRegles.propositions.length > 1 ? 's' : ''}</summary>
              {/* Repliée en fiches sous 520 pixels d'enveloppe (08/10/2026) : sur téléphone, le montant et la catégorie — ce que
                  la règle va écrire — passaient derrière un défilement latéral. La carte a sa marge : les fiches n'ont pas de jeu. */}
              <div className="table-scroll tableau-adaptable" style={{ marginTop: 8 }}>
                <table className="table-empilable-etroite table-empilable-sans-jeu">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Libellé bancaire</th>
                      <th style={{ textAlign: 'right' }}>Montant</th>
                      <th>Catégorie</th>
                      <th>Règle</th>
                    </tr>
                  </thead>
                  <tbody>
                    {planRegles.propositions.map((p) => (
                      <tr key={p.ligne.id}>
                        <td data-libelle="Date">{formatDate(p.ligne.date)}</td>
                        <td className="muted" data-libelle="Libellé bancaire">
                          {/* La coupe à points de suspension est sur une `div` : repliée, la cellule est une rangée flex, dont
                              le texte ne se coupe pas — alors que la `div` rétrécit à la fiche et s'y termine par « … ». */}
                          <div style={{ maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {libelleExploitable(p.ligne)}
                          </div>
                        </td>
                        <td data-libelle="Montant" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{formatMoney(p.ligne.montant)}</td>
                        <td data-libelle="Catégorie">
                          {p.categorie.libelle}
                          {p.taux != null ? ` (TVA ${libelleTaux(p.taux)})` : ''}
                        </td>
                        <td data-libelle="Règle">« {p.regle.motif} »</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
          {/* Ce que les règles reconnaissent sans le proposer, et pourquoi — un lot qui en traite moins
              qu'il n'en reconnaît dit où sont passés les autres. */}
          {planRegles.aRapprocher.length > 0 && (
            <details style={{ marginTop: 10 }}>
              <summary>
                {planRegles.aRapprocher.length} mouvement{planRegles.aRapprocher.length > 1 ? 's' : ''} à rapprocher plutôt qu'affecter
              </summary>
              {/* Accordé au nombre (relecture au navigateur du 18/12/2026 : « Une règle les reconnaît… Ouvrez-les » sous un seul
                  mouvement), et chaque mouvement s'ouvre d'ici : la phrase dit de l'ouvrir, la liste ne le permettait pas. */}
              <p className="muted" style={{ margin: '6px 0' }}>
                {formeDuGroupe(planRegles.aRapprocher.length, 'Une règle [le|les] reconnaît, mais [son|leur] justificatif est peut-être au dossier : [affecté|affectés], [il|ils] compterai[t|ent] dans la 2035 à côté de [sa|leur] pièce. Ouvrez-[le|les] pour [le|les] rapprocher.')}
              </p>
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {planRegles.aRapprocher.map((r) => (
                  <li key={r.ligne.id} style={{ marginBottom: 4 }}>
                    {formatDate(r.ligne.date)} — {libelleExploitable(r.ligne)} — {formatMoney(r.ligne.montant)} : {r.raison}{' '}
                    <button
                      type="button" className="btn btn-outline btn-sm"
                      onClick={() => ouvrirMouvement(r.ligne, affiches.findIndex((l) => l.id === r.ligne.id))}
                    >
                      Ouvrir
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {planRegles.refus.length > 0 && (
            <details style={{ marginTop: 10 }}>
              <summary>
                {planRegles.refus.length} mouvement{planRegles.refus.length > 1 ? 's' : ''} que l'affectation refuserait
              </summary>
              <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
                {planRegles.refus.map((r) => (
                  <li key={r.ligne.id}>
                    {formatDate(r.ligne.date)} — {libelleExploitable(r.ligne)} — {formatMoney(r.ligne.montant)} {typo(`(règle « ${r.regle.motif} ») :`)} {r.raison}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {planRegles.conflits.length > 0 && (
            <details style={{ marginTop: 10 }}>
              <summary>
                {planRegles.conflits.length} mouvement{planRegles.conflits.length > 1 ? 's' : ''} où des règles se contredisent
              </summary>
              <p className="muted" style={{ margin: '6px 0' }}>
                {formeDuGroupe(planRegles.conflits.length, "Plusieurs règles reconnaissent [son|leur] libellé sans s'accorder sur la catégorie, et aucune ne contient les autres : rien n'est proposé. Retirez la règle qui n'a pas lieu d'être, ou affectez-[le|les] à la main.")}
              </p>
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {planRegles.conflits.map((c) => (
                  <li key={c.ligne.id}>
                    {formatDate(c.ligne.date)} — {libelleExploitable(c.ligne)} : {c.regles.map((r) => typo(`« ${r.motif} »`)).join(', ')}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {ecartDuLotDesRegles && <EcartDesVentes lot="Affectation par les règles" ecart={ecartDuLotDesRegles} />}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        {(['toutes', 'non_rapprochee', 'rapprochee', 'ignoree'] as const).map((s) => (
          <button
            key={s}
            className={`btn btn-sm ${filter === s ? 'btn-primary' : 'btn-outline'}`}
            aria-pressed={filter === s}
            onClick={() => setFilter(s)}
          >
            {s === 'toutes' ? 'Tous' : s === 'non_rapprochee' ? 'Non rapprochés' : s === 'rapprochee' ? 'Rapprochés' : 'Ignorés'}
          </button>
        ))}
      </div>

      {moisDisponibles.length > 0 && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
          <button className={`btn btn-sm ${moisFilter === 'tous' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setMoisFilter('tous')}>
            Tous les mois
          </button>
          {moisDisponibles.map((m) => (
            <button key={m} className={`btn btn-sm ${moisFilter === m ? 'btn-primary' : 'btn-outline'}`} onClick={() => setMoisFilter(m)}>
              {NOMS_MOIS[m]}
            </button>
          ))}
        </div>
      )}

      {/* « Proposés par le client » (espace client, étape P9b) : grisée avec sa raison tant que les pièces proposées et le
          fil ne sont pas lus en entier ; l'aide dit qu'elle ne change que la liste affichée. */}
      <div style={{ marginBottom: 14 }}>
        <label className="filtre-a-cocher" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <input
            type="checkbox" checked={filtreProposes && filtreDesProposes.disponible} disabled={!filtreDesProposes.disponible}
            aria-describedby="aide-filtre-proposes" onChange={(e) => setFiltreProposes(e.target.checked)}
          />
          {LIBELLE_FILTRE_PROPOSES}
        </label>
        <p id="aide-filtre-proposes" className="muted" style={{ margin: '4px 0 0', fontSize: '0.82rem' }}>
          {filtreDesProposes.disponible ? AIDE_FILTRE_PROPOSES : filtreDesProposes.raison}
        </p>
      </div>

      <div style={{ marginBottom: 14 }}>
        <BarreRecherche
          valeur={recherche}
          onChange={setRecherche}
          placeholder="Libellé, montant, date…"
          affiches={filtered.length}
          total={avantRecherche.length}
        />
      </div>

      {/* Tableau volontairement compact (date/libellé/montant/statut) — les boutons et menus de
          rapprochement vivent dans le panneau de détail ouvert au clic sur une ligne, pas ici : avec
          plusieurs centaines de mouvements, les répéter sur chaque ligne rendait l'écran interminable
          (voir audit ergonomie). */}
      {/* Repliée en fiches sous 520 pixels de carte (08/10/2026) : sur téléphone, la colonne du statut — ses pastilles disent
          ce que le mouvement est devenu — sortait de la vue, de trois à quatre-vingt-dix pixels selon les mouvements. */}
      <div className="card table-scroll" style={{ padding: 0 }}>
        {loading ? (
          <p className="muted" style={{ padding: 20 }}>Chargement…</p>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            {/* Un dossier dont le relevé, lu EN ENTIER, ne porte encore aucun mouvement : le filtre « Non rapprochés », ouvert
                d'emblée, disait « dans ce filtre » d'un dossier neuf, sans le remède (relecture du dossier neuf, 18/12/2026). */}
            {recherche.trim()
              ? typo(`Aucun mouvement ne correspond à « ${recherche.trim()} ».`)
              : lignes.length === 0 && lignesIncompletes === null
                ? typo('Aucun mouvement bancaire dans le dossier : importez le premier relevé dans « Importer un relevé bancaire », plus haut.')
                : filter !== 'toutes' || moisFilter !== 'tous' || (filtreProposes && filtreDesProposes.disponible)
                ? 'Aucun mouvement bancaire dans ce filtre.'
                : typo(`Aucun mouvement bancaire${anneeFilter !== 'toutes' ? ' pour cet exercice' : ''} : importez un relevé dans « Importer un relevé bancaire », plus haut.`)}
          </div>
        ) : (
          <div className="tableau-adaptable">
            <SelecteurDeTri colonnes={COLONNES_DES_MOUVEMENTS} etat={triMouvements} onChoisir={choisirTriMouvements} etroite />
            <table className="table-empilable-etroite">
              <thead>
                <tr>
                  <EnTeteTriable colonne="date" etat={triMouvements} onTrier={trierMouvementsPar}>Date</EnTeteTriable>
                  <EnTeteTriable colonne="libelle" etat={triMouvements} onTrier={trierMouvementsPar}>Libellé</EnTeteTriable>
                  <EnTeteTriable colonne="montant" etat={triMouvements} onTrier={trierMouvementsPar}>Montant</EnTeteTriable>
                  <EnTeteTriable colonne="statut" etat={triMouvements} onTrier={trierMouvementsPar}>Statut</EnTeteTriable>
                </tr>
              </thead>
              <tbody>
                {tranches.visibles.map((l, rang) => {
                  const piecePayee = l.piece_id ? piecesParId.get(l.piece_id) : null
                  const pastillesPaiement = pastillesDePaiement(piecesPayeesPar(l, reglementsParLigne.get(l.id) ?? []), restesAPayer, payeesEnTrop, l.reglement_groupe)
                  const cotisationPayee = l.cotisation_id ? cotisationsParId.get(l.cotisation_id) : null
                  const categorieAffectee = l.statut === 'rapprochee' && l.categorie_id
                    ? categoriesParId.get(l.categorie_id) ?? null
                    : null
                  const empruntDuMouvement = l.statut === 'rapprochee' && l.emprunt_id
                    ? empruntsParId.get(l.emprunt_id) ?? null
                    : null
                  const proposition = propositions.get(l.id)
                  const aUneSuggestion = l.statut === 'non_rapprochee' && (!!(proposition && (proposition.piece || proposition.cotisation || proposition.recurrence))
                    || idsProposesParRegle.has(l.id) || idsEmpruntPlausible.has(l.id) || idsPaiementTvaPlausible.has(l.id))
                  // Classé par ses encaissements de factures, ou réservé à eux (étape VF5a1) : sa pastille le dit, avec ses factures.
                  const vente = venteDe(l.id)
                  const pastilleVente = vente ? pastilleDeVente(vente) : null
                  return (
                    <tr
                      key={l.id}
                      className={`clickable${mouvementVisible && ligneOuverte?.id === l.id ? ' ligne-ouverte' : ''}`}
                      onClick={() => ouvrirMouvement(l, rang)}
                    >
                      <td data-libelle="Date">{formatDate(l.date)}</td>
                      <td data-libelle="Libellé">{l.libelle}</td>
                      <td data-libelle="Montant">{formatMoney(l.montant)}</td>
                      <td data-libelle="Statut">
                        {/* Une `div` : repliée, la cellule est une rangée flex, et chaque pastille y serait une pièce à part. */}
                        <div>
                          {l.prelevement_personnel && <span className="badge badge-neutral">Mouvement personnel</span>}
                          {/* Une pastille VERTE sur un mouvement qui ne désigne plus rien est une
                              affirmation fausse, et elle est indiscernable d'un vrai rapprochement : une
                              pièce sans tiers rend exactement le même libellé nu. Voir
                              `mouvementRapprocheSansObjet` pour ce qui la produit. */}
                          {!l.prelevement_personnel && mouvementRapprocheSansObjet(l) && (
                            <span className="badge badge-danger">Rapproché sans justificatif</span>
                          )}
                          {/* Affecté, il n'est pas « Rapproché » d'une pièce : sa preuve est le relevé, et la
                              pastille le dit plutôt que de laisser un « Rapproché » nu. */}
                          {!l.prelevement_personnel && l.statut === 'rapprochee' && l.categorie_id && (
                            <span className="badge badge-ok">
                              Affecté{categorieAffectee ? ` — ${categorieAffectee.libelle}` : ''}
                              {assujettiTva && l.taux_tva != null ? ` · TVA ${libelleTaux(l.taux_tva)}` : ''}
                            </span>
                          )}
                          {/* Rapproché d'un emprunt : l'échéance qu'il paie, ou son déblocage — pas un « Rapproché » nu. */}
                          {l.statut === 'rapprochee' && l.emprunt_id && (
                            <span className="badge badge-ok">
                              {l.montant > 0 ? 'Déblocage d’emprunt' : `Échéance n° ${l.emprunt_echeance}`}
                              {empruntDuMouvement ? ` — ${empruntDuMouvement.nom}` : ''}
                            </span>
                          )}
                          {/* Ventilé : ses parts vivent à part, et la pastille en dit le nombre plutôt qu'un « Rapproché » nu. */}
                          {l.statut === 'rapprochee' && l.ventilee && (
                            <span className="badge badge-ok">
                              {(partsParLigne.get(l.id)?.length ?? 0) >= 2 ? `Ventilé sur ${partsParLigne.get(l.id)!.length} comptes` : 'Ventilé'}
                            </span>
                          )}
                          {/* Règle plusieurs pièces : ses parts vivent à part, et la pastille en dit le nombre — pas
                              sur une lecture partielle des parts, où il serait faux. */}
                          {l.statut === 'rapprochee' && l.reglement_groupe && (
                            <span className="badge badge-ok">
                              {!reglementsIncomplets && (reglementsParLigne.get(l.id)?.length ?? 0) >= 2
                                ? `Règle ${reglementsParLigne.get(l.id)!.length} pièces`
                                : 'Règle plusieurs pièces'}
                            </span>
                          )}
                          {/* Écrit sur un compte de bilan : son compte, pas un « Rapproché » nu — sa preuve est le relevé. */}
                          {l.statut === 'rapprochee' && l.compte_bilan && (
                            <span className="badge badge-ok">
                              Écrit au {l.compte_bilan}
                              {libelleDuCompteDeBilan(l.compte_bilan) ? ` — ${libelleDuCompteDeBilan(l.compte_bilan)}` : ''}
                            </span>
                          )}
                          {/* Le paiement d'une déclaration de TVA — ou le remboursement d'un crédit : sa période, pas un
                              « Rapproché » nu. */}
                          {l.statut === 'rapprochee' && l.declaration_tva_id && (
                            <span className="badge badge-ok">
                              {l.montant > 0 ? 'Remboursement de TVA' : 'Paiement de TVA'}
                              {declarationPayee(l) ? ` — ${declarationPayee(l)}` : ''}
                            </span>
                          )}
                          {/* Classé par ses encaissements de factures, ou réservé à eux : ses factures, pas un « Rapproché » nu. Classé
                              sans que ses ventes soient lues, la ligne le dit d'elle-même, sans les numéros. */}
                          {pastilleVente && (
                            <span className={`badge ${pastilleVente.ton === 'ok' ? 'badge-ok' : 'badge-warning'}`} title={pastilleVente.titre ?? undefined}>
                              {pastilleVente.texte}
                            </span>
                          )}
                          {!pastilleVente && l.encaissements_de_factures && <span className="badge badge-ok">{PASTILLE_CLASSE}</span>}
                          {!l.prelevement_personnel && l.statut === 'rapprochee' && !l.categorie_id && !l.emprunt_id && !l.ventilee && !l.reglement_groupe && !l.compte_bilan && !l.declaration_tva_id && !l.encaissements_de_factures && !mouvementRapprocheSansObjet(l) && (
                            <span className="badge badge-ok">
                              Rapproché
                              {piecePayee ? ` — ${piecePayee.tiers ?? ''}` : ''}
                              {cotisationPayee ? ` — Cotisation du ${formatDate(cotisationPayee.echeance)}` : ''}
                            </span>
                          )}
                          {/* Une recette écrite sans taux sur un dossier assujetti : sa TVA n'est dans aucune CA3. */}
                          {idsRecettesSansTaux.has(l.id) && <span className="badge badge-danger">TVA à choisir</span>}
                          {/* Un rapprochement d'échéance qui ne peut pas s'écrire : ni au FEC, ni dans la 2035 à sa date. */}
                          {idsCotisationsRefusees.has(l.id) && <span className="badge badge-danger">Ne s’écrit pas</span>}
                          {/* Sous le seuil la pièce a été ALIGNÉE sur la banque, donc il ne reste aucun
                              écart à montrer. Au-dessus, on n'a rien écrasé — et sans cette pastille la
                              seule chose qui le dirait est le déséquilibre des écritures, qui n'existe
                              pas tant qu'elles n'ont pas été générées. Jugé sur le total payé de la pièce. */}
                          {pastillesPaiement.map((texte) => <span key={texte} className="badge badge-danger">{texte}</span>)}
                          {!l.prelevement_personnel && l.statut === 'non_rapprochee' && vente?.etat !== 'reserve' && (
                            <span className="badge badge-warning">Non rapproché{aUneSuggestion ? ' · suggestion' : ''}</span>
                          )}
                          {!l.prelevement_personnel && l.statut === 'ignoree' && <span className="badge badge-neutral">Ignoré</span>}
                          {/* Une pièce envoyée depuis l'espace client, à arbitrer dans la fiche — sur des envois lus en entier. */}
                          {proposesParLeClient.has(l.id) && <span className="badge badge-neutral">{PASTILLE_PROPOSE}</span>}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <SuiteDuTableau restantes={tranches.restantes} afficherLaSuite={tranches.afficherLaSuite} sentinelle={tranches.sentinelle} />
          </div>
        )}
      </div>

      {/* Le mouvement ouvert que la relecture ne rend plus (supprimé ailleurs) : la fiche le dit, jamais pendant une lecture. */}
      {mouvementOuvert && ligneOuverte === null && panneauMouvement.ouvert && !loading && (
        <PanneauDroit nom="mouvement">
          <div className="fiche-mouvement">
            <EntetePanneau titre="Mouvement absent du relevé" onFermer={fermerMouvement} />
            <div className="fiche-mouvement-corps">
              <p className="fiche-mouvement-note" role="status">{MOUVEMENT_ABSENT_DU_RELEVE}</p>
            </div>
          </div>
        </PanneauDroit>
      )}

      {ligneOuverte && mouvementVisible && (
        <PanneauDroit nom="mouvement">
          {/* `key` : un panneau par mouvement. Passer au suivant repart de SON état — le choix fait à
              la main dans la liste déroulante du précédent ne le suit pas. */}
          <FicheMouvement
            key={ligneOuverte.id}
            ligne={ligneOuverte}
            plan={modele.plan}
            figeePar={dateFigee(ligneOuverte.date, anneesValidees)}
            venteDuMouvement={venteDuMouvement(ventes, ligneOuverte)}
            gestesDeVente={gestesDuCreditDe(ligneOuverte)}
            gestesDuDebit={gestesDuDebitDe(ligneOuverte)}
            onClasserParEncaissements={() => { void classerParEncaissements(ligneOuverte) }}
            onRetirerClassementParEncaissements={() => { void retirerClassementParEncaissements(ligneOuverte) }}
            onRattacherEncaissement={(encaissementId) => { void rattacherEncaissement(ligneOuverte, encaissementId) }}
            onEnregistrerEncaissement={(factureId) => ouvrirEncaissementSurCredit(ligneOuverte, factureId)}
            onContrePasserEncaissement={(encaissementId) => ouvrirContrePassationSurDebit(ligneOuverte, encaissementId)}
            pieces={pieces}
            piecesValidees={piecesValidees}
            cotisations={cotisations}
            categories={categories}
            regles={reglesAffectation}
            reglesIncompletes={reglesAffectationIncompletes}
            lignes={lignes}
            horsDesLots={horsDesLots}
            candidatsDeLaVente={candidats}
            exemplairesDesSources={exemplairesDesSources}
            assujettiTva={assujettiTva}
            compteDirigeant={compteDuDirigeant(modele)}
            modeComptable={modele.mode}
            piecesRapprochees={piecesRapprochees}
            piecesFigees={piecesFigeesHorsRapprochement}
            piecesDesBiens={piecesFigees.piecesDesBiens}
            cotisationsRapprochees={cotisationsRapprochees}
            changementDExercice={changementDExercice}
            recurrence={recurrenceDe(ligneOuverte)}
            navigation={navigationMouvement}
            occupe={actionMouvementEnCours || rapprochementAuto || affectationLotEnCours || associationAssuranceMaladieOccupee}
            onFermer={fermerMouvement}
            onRapprocher={(pieceId) => agirSurMouvement(() => rapprocher(ligneOuverte.id, pieceId))}
            onRapprocherCotisation={(cotisationId) => agirSurMouvement(() => rapprocherCotisation(ligneOuverte.id, cotisationId))}
            onVirementPersonnel={() => agirSurMouvement(() => marquerVirementPersonnel(ligneOuverte.id))}
            onIgnorer={() => agirSurMouvement(() => ignorer(ligneOuverte.id))}
            onToujoursIgnorer={() => agirSurMouvement(() => toujoursIgnorer(ligneOuverte))}
            onRemettreATraiter={() => agirSurMouvement(() => remettreATraiter(ligneOuverte.id))}
            onAffecter={(categorieId, motifRegle, taux) => agirSurMouvement(() => affecter(ligneOuverte, categorieId, motifRegle, taux))}
            onRetirerAffectation={() => agirSurMouvement(() => retirerAffectation(ligneOuverte.id))}
            emprunts={emprunts}
            empruntsIncomplets={empruntsIncomplets}
            onRapprocherEmprunt={(empruntId, decoupage) => agirSurMouvement(() => rapprocherEmprunt(ligneOuverte, empruntId, decoupage))}
            onRetirerEmprunt={() => agirSurMouvement(() => retirerEmprunt(ligneOuverte.id))}
            ventilations={partsParLigne.get(ligneOuverte.id) ?? []}
            ventilationsIncompletes={ventilationsIncompletes}
            onVentiler={(parts) => agirSurMouvement(() => ventiler(ligneOuverte, parts))}
            onRetirerVentilation={() => agirSurMouvement(() => retirerVentilation(ligneOuverte.id))}
            reglements={reglementsParLigne.get(ligneOuverte.id) ?? []}
            reglementsIncomplets={reglementsIncomplets}
            paiements={paiements}
            onReglerEnGroupe={(parts) => agirSurMouvement(() => reglerEnGroupe(ligneOuverte, parts))}
            onRetirerReglementGroupe={() => agirSurMouvement(() => retirerReglementGroupe(ligneOuverte.id))}
            restesAPayer={restesAPayer}
            payeesEnTrop={payeesEnTrop}
            restesARegler={restesARegler}
            paiementsDeLaCaisseIncomplets={paiementsDeLaCaisseIncomplets}
            caisse={caisseDeLaFiche(ligneOuverte, caisseDuRelevePourLaFiche, caisseDuReleve, especesDeLaCaisse, repriseEtReleve)}
            onEcrireCompteBilan={(compte) => agirSurMouvement(() => ecrireCompteBilan(ligneOuverte, compte))}
            paiementDeLaDetteReprise={gesteDeLaDetteReprise(ligneOuverte)}
            onEcrirePaiementDeLaDetteReprise={() => agirSurMouvement(() => ecrirePaiementDeLaDetteReprise(ligneOuverte))}
            onRetirerCompteBilan={() => agirSurMouvement(() => retirerCompteBilan(ligneOuverte.id))}
            compteBancaire={compteDeLaFiche(ligneOuverte, lectureDesComptesDuReleve, virements)}
            refusDeLaBanque={refusDeLaBanqueDe(ligneOuverte)}
            onConfirmerVirementInterne={(autreId) => agirSurMouvement(() => ecrireVirementInterne(ligneOuverte, autreId))}
            suivisTva={suivisTva}
            declarationsTvaIncompletes={declarationsTvaIncompletes}
            releveIncomplet={lignesIncompletes}
            onRapprocherDeclarationTva={(declarationId) => agirSurMouvement(() => rapprocherDeclarationTva(ligneOuverte, declarationId))}
            onRetirerDeclarationTva={() => agirSurMouvement(() => retirerDeclarationTva(ligneOuverte.id))}
            dossierId={dossierId}
            envoisDuClient={envoisDuClient}
            accesDuReleve={accesDuReleve}
            piecesIncompletes={piecesIncompletes}
            onDemanderAuClient={(texte) => demanderAuClient(ligneOuverte.id, texte)}
            onEcarterProposition={(propositionId) => { void ecarterLaProposition(propositionId) }}
            onSupprimerMessage={(messageId) => { void supprimerLeMessage(messageId) }}
            assuranceMaladie={{
              fiche: ficheAssuranceMaladie,
              // NOE5B-Q1 (B) : la catégorie la plus fréquente des autres crédits associés, PROPOSÉE ; la choisir remplit la liste
              // de la fiche, et seul « Affecter » écrit. Sur les catégories lues en entier seulement.
              categorieHabituelle: categorieHabituelleDuCredit(ficheAssuranceMaladie, ligneOuverte, lignes,
                loading || categoriesIncompletes !== null ? null : { lignes: categories, complete: true }),
              occupe: ecritureDuReleveEnCours,
              erreur: erreurAssuranceMaladie,
              onAssocier: (groupe) => associerAssuranceMaladie([groupe]),
              onDefaire: defaireAssuranceMaladie,
            }}
            modeDeReglement={{
              erreur: erreurModeDeReglement?.ligneId === ligneOuverte.id ? erreurModeDeReglement.message : null,
              onPoser: (mode) => { void poserModeDeReglement(ligneOuverte, mode) },
            }}
          />
        </PanneauDroit>
      )}

      {/* Posée sur le corps du document : ouverte depuis la fiche, la fenêtre doit passer AU-DESSUS du panneau de droite,
          qui se superpose sous 1 280 px et flotte sur le téléphone — dans le panneau central, elle passait dessous (le banc,
          `banque-basculee/encaissement-impose`, à 390 et 720 px). */}
      {fenetreSurMouvement && fenetreSurMouvement.facture.dossier_id === dossierId && createPortal(
        <EncaissementsFactureModal
          key={[
            fenetreSurMouvement.facture.id, fenetreSurMouvement.mouvementImpose, fenetreSurMouvement.contrePassationImposee?.encaissementId,
            fenetreSurMouvement.contrePassationImposee?.ligneBancaireId,
          ].join('-')}
          espace="cabinet"
          acces={accesDuReleve.acces}
          compteCaisse={modele.plan.caisse}
          dossierId={dossierId}
          facture={fenetreSurMouvement.facture}
          mouvementImpose={fenetreSurMouvement.mouvementImpose}
          contrePassationImposee={fenetreSurMouvement.contrePassationImposee}
          statutTva={statutTva}
          onClose={() => setFenetreSurMouvement(null)}
          onUpdated={() => { void load() }}
        />,
        document.body,
      )}

      {/* Les paiements de l'assurance maladie (NOE4) : une section à part, sous son drapeau, sur la lecture de l'onglet ; sous
          les imports, l'association au relevé (NOE5b) : ses contrôles et le lot des concordances. Elle ne touche ni au
          classement des crédits ni au rapprochement des pièces. */}
      {estOuvert('assurance_maladie', modulesOuverts) && <PaiementsAssuranceMaladie espace="cabinet" dossierId={dossierId} codeNaf={codeNaf} anneesValidees={anneesValidees} partagee={paiementsAssuranceMaladie}>
        <AssociationDansLaSection
          rapprochement={rapprochementAssuranceMaladie} occupe={ecritureDuReleveEnCours}
          erreur={erreurAssuranceMaladie} message={messageAssuranceMaladie} onAssocierLeLot={associerAssuranceMaladie}
        />
      </PaiementsAssuranceMaladie>}
      {/* Le facturé à l'assurance maladie (BOR4) : les bordereaux de télétransmission lus dans ce navigateur, sous son drapeau, sous
          le même module et la même règle d'offre que les paiements ; il ne compte dans aucun moteur. */}
      {estOuvert('assurance_maladie', modulesOuverts) && <FactureAssuranceMaladie espace="cabinet" dossierId={dossierId} codeNaf={codeNaf} />}
      {/* Ce que l'assurance maladie doit (BOR5) : le facturé confronté au payé, estimé, en lecture seule, au cabinet seul, sous son
          drapeau baissé et le même module ; il ne compte dans aucun moteur. */}
      {estOuvert('assurance_maladie', modulesOuverts) && <DuContrePaye espace="cabinet" dossierId={dossierId} codeNaf={codeNaf} />}
      {/* Fermées par leur module, les sections de l'assurance maladie le disent une fois, là seulement où le code NAF les offrirait
          (la règle de lib/sectionAssuranceMaladie.ts, sans les imports, qu'un module fermé ne lit pas ; NEUF-Q2 (A)). */}
      {!estOuvert('assurance_maladie', modulesOuverts) && sectionAssuranceMaladie(codeNaf, 'inconnu').offerte && (
        <AvisDuModuleFerme quoi="L’import des paiements de l’assurance maladie" module="assurance_maladie" cadre="dossier" />
      )}
    </div>
  )
}

// `lectureIncomplete` : ce que l'import ne peut pas voir. Le dédoublonnage compare le relevé aux
// mouvements LUS, et le statut de chaque ligne suit les règles LUES : sur une lecture tronquée, un
// mouvement déjà importé le serait une seconde fois — et aucun écran ne permet de retirer un
// mouvement bancaire. L'import se refuse donc, comme `chargerHashsExistants` lève plutôt que de
// laisser passer un fichier « pas encore importé » sur une liste d'empreintes incomplète.
//
// `lectureEnCours` : ce que l'import ne voit PAS ENCORE. Pendant la lecture de l'onglet, le relevé et les règles sont vides
// (la première) ou d'avant la dernière écriture (une relecture) : tout le fichier paraîtrait nouveau. L'import attend la
// fin de la lecture, et le dit.
//
// Un relevé dont la période recouvre celle d'un relevé déjà importé se confirme avant d'écrire (`lib/importReleve.ts`,
// `recouvrements`) : le même mois en PDF puis en CSV n'a pas les mêmes libellés, et le dédoublonnage ne le reconnaît pas.
function confirmerRecouvrement(liste: readonly Recouvrement[]): boolean {
  const phrase = phraseDesRecouvrements(liste, JUMEAUX_A_L_IMPORT_PREVUS)
  return phrase === null || window.confirm(`${phrase}\n\nImporter quand même ?`)
}

// IMPORT-TARDIF-Q1 (A), 25/12/2026 (lib/importDansUnMoisCouvert.ts) : une opération qui partirait dans un jour qu'un relevé contrôlé
// du compte couvre encore le ferait cesser de tenir ; l'aperçu le dit, et l'import se confirme comme un recouvrement, rien d'écrit
// sans le oui.
function confirmerDansUnReleveControle(phrase: string | null): boolean {
  return phrase === null || window.confirm(`${phrase}\n\nImporter quand même ?`)
}

// L'avis, sur les seules opérations qui partent (après le dédoublonnage et les jumeaux écartés, hors des jours figés), contre les
// contrôles et le relevé du COMPTE ; la couverture relue baissée : rien. Les contrôles non lus (relecture adverse du 25/12/2026,
// avant fusion) : l'avis dit qu'il ne sait pas, et l'import se confirme — il partait sans un mot, du côté ouvert.
function avisDansUnReleveControle(
  dates: readonly string[], controles: readonly ControleReleveBancaire[] | null, lignes: readonly LigneBancaire[], fichier: string | null,
): string | null {
  if (!COUVERTURE_RELUE_PREVUE || dates.length === 0) return null
  if (controles === null) return PHRASE_DES_CONTROLES_NON_LUS
  return phraseDesRelevesControlesAtteints(relevesControlesAtteints(dates, controles, lignes, fichier), 'fichier')
}

const AVERTISSEMENT = { color: 'var(--color-warning)', fontSize: '0.875rem' } as const

// L'aperçu des montants INTERPRÉTÉS, signés, des premières lignes, à côté des lignes brutes : ce que l'import écrira, et
// non ce que le fichier porte. Un export Crédit Agricole laissé en montant signé montrait ses lignes brutes justes, et
// faisait entrer chaque débit en encaissement ; ici le premier débit se lit « +45,20 € », avant le clic.
// Il NOMME aussi ce qui ne s'importera pas comme un mouvement : les lignes retirées avant les données (préambule, en-tête),
// les soldes retenus — « SOLDE DU COMPTE » pris pour un solde serait une opération perdue —, et les lignes qui disent
// « solde » sans en avoir la forme, que le cabinet tranche une à une (`onDecider`) avant que l'import parte.
// L'UTF-16 lu par sa marque d'ordre se dit au-dessus de l'aperçu, comme le windows-1252 (IMPREL-Q1).
const UTF16_ANNONCE: Partial<Record<EncodageDuReleve, string>> = {
  'utf-16le': 'Fichier lu en UTF-16 (petit-boutiste), annoncé par sa marque d’ordre.',
  'utf-16be': 'Fichier lu en UTF-16 (gros-boutiste), annoncé par sa marque d’ordre.',
}

// LES JUMEAUX D'UN FICHIER, DITS AVANT LE CLIC (lib/jumeauxALImport.ts) : la phrase, puis chaque opération avec le mouvement
// déjà au relevé qu'elle retrouve, sous une case — décochée pour un jumeau probable (« Importer quand même »), cochée pour un
// possible (« Importer ») —, que le cabinet change ligne par ligne. Rien sans jumeau (et toujours rien, drapeau baissé).
function JumeauxDuFichier({ jumeaux, onBasculer }: {
  jumeaux: readonly JumeauALImport<MouvementSigne & object, LigneBancaire>[]; onBasculer: (operation: object, importee: boolean) => void
}) {
  const phrase = phraseDesJumeaux(jumeaux)
  if (phrase === null) return null
  return (
    <div className="field">
      <p style={AVERTISSEMENT}>{phrase}</p>
      <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none' }}>
        {jumeaux.map((j) => (
          <li key={j.rang} style={{ marginBottom: 6 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <input type="checkbox" checked={j.importee} onChange={() => onBasculer(j.operation, j.importee)} />
              <span><strong>{j.nature === 'probable' ? 'Importer quand même' : 'Importer'}</strong> — {ligneDUnJumeau(j)}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ApercuInterprete({ interpretation, jour, phraseSoldes, doute, recouvrement, suite, retirees, enteteReconnu, onDecider }: {
  interpretation: ReturnType<typeof interpreterReleve>; phraseSoldes: string | null; doute: string | null; recouvrement: string | null
  // Le jour de Paris sur lequel l'interprétation a été faite : la phrase des dates à venir dit le même.
  jour: string
  // La suite des soldes avec les relevés déjà importés (RELEVE-Q1) : une rupture, ou ce qui ne se compare pas.
  suite: string | null
  retirees: readonly string[][]; enteteReconnu: boolean
  onDecider: (ligne: readonly string[], decision: DecisionDeSolde | null) => void
}) {
  const { lignes, operations, soldes, soldesNommes, aTrancher, ecartees } = interpretation
  const debits = operations.filter((o) => o.montant < 0)
  const credits = operations.filter((o) => o.montant > 0)
  const somme = (l: readonly { montant: number }[]) => l.reduce((s, o) => s + o.montant, 0)
  const phraseEcartees = phraseDesEcartees(ecartees)
  const phraseAVenir = phraseDesDatesAVenir(interpretation, jour)
  const nommer = (l: { date: string; libelle: string; montant: number }) => `${formatDate(l.date)} — « ${l.libelle} » — ${formatMoney(l.montant)}`
  const aTrancherSolde = aTrancher.some((l) => l.genre === 'solde')
  const aTrancherTotal = aTrancher.some((l) => l.genre === 'total')
  return (
    <div className="field">
      <label>Ce que l’import lira</label>
      <p className="muted" style={{ marginTop: 0 }}>
        {`${accorder(operations.length, 'opération')} : ${accorder(debits.length, 'débit')} pour ${formatMoney(somme(debits))}, `
          + `${accorder(credits.length, 'crédit')} pour ${formatMoney(somme(credits))} ; ${accorder(soldes.length, 'ligne')} de solde`
          + (phraseEcartees ? ` ; ${phraseEcartees}` : '') + '.'}
      </p>
      {/* Un en-tête reconnu en première ligne n'a rien à dire ; un préambule, ou une première ligne retirée sans être
          reconnue comme en-tête, se disent. */}
      {(retirees.length > 1 || (retirees.length === 1 && !enteteReconnu)) && (
        <p className="muted">
          {enteteReconnu
            ? `${formeDuGroupe(retirees.length, 'Non lue[s]')} avant les données : ${accorder(retirees.length, 'ligne')}, préambule et en-tête (« ${retirees[retirees.length - 1].join(' ; ')} »).`
            : `La ligne 1 est retirée comme en-tête sans être reconnue comme tel (« ${retirees[0].join(' ; ')} ») : décochez la case si c’est une opération.`}
        </p>
      )}
      {doute && <p style={AVERTISSEMENT}>{doute}</p>}
      {phraseAVenir && <p style={AVERTISSEMENT}>{phraseAVenir}</p>}
      {/* Ce que les opérations écartées « date à venir » font au contrôle de solde, quand le solde de clôture les compte : le
          contrôle se fait sans elles, côté fermé (IMPORT-FUTUR-Q1 (A)). */}
      {phraseDuControleSansLesDatesAVenir(interpretation) && <p style={AVERTISSEMENT}>{phraseDuControleSansLesDatesAVenir(interpretation)}</p>}
      {/* Un solde de clôture daté après aujourd'hui : le contrôle s'arrête au jour de l'import (IMPORT-FUTUR-Q2 (A)). */}
      {phraseDuSoldeAuJourDeLImport(interpretation.soldesAuJour) && (
        <p style={AVERTISSEMENT} data-testid="solde-au-jour-de-l-import">{phraseDuSoldeAuJourDeLImport(interpretation.soldesAuJour)}</p>
      )}
      {aTrancher.length > 0 && (
        <div style={{ ...AVERTISSEMENT, marginBottom: 8 }}>
          <p style={{ margin: '0 0 4px' }}>
            {[
              aTrancherSolde ? 'Ces lignes disent « solde » sans en avoir la forme' : null,
              aTrancherTotal ? `${aTrancherSolde ? 'd’autres' : 'Ces lignes'} ont la forme d’un total (la somme des opérations, ou un vrai mouvement)` : null,
            ].filter(Boolean).join(' ; ')}
            {' : dites pour chacune si c’est une opération (importée), un solde (non importé, il sert au contrôle) ou une ligne à ignorer.'}
          </p>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {aTrancher.map((l) => (
              <li key={`${l.date}|${l.libelle}|${l.montant}|${l.ligne.join('|')}`} style={{ marginBottom: 4 }}>
                {nommer(l)}{' '}
                <select
                  aria-label={`Ligne du ${formatDate(l.date)} « ${l.libelle} » : opération, solde ou ligne à ignorer`}
                  value={l.decision ?? ''}
                  onChange={(e) => onDecider(l.ligne, e.target.value === '' ? null : e.target.value as DecisionDeSolde)}
                >
                  <option value="">À trancher</option>
                  <option value="solde">C’est un solde</option>
                  <option value="operation">C’est une opération</option>
                  <option value="ignorer">Ignorer la ligne</option>
                </select>
              </li>
            ))}
          </ul>
        </div>
      )}
      {soldesNommes.length > 0 && (
        <p className="muted">{`${formeDuGroupe(soldesNommes.length, 'Prise[s] pour des soldes, non importée[s]')} : ${soldesNommes.map(nommer).join(' ; ')}.`}</p>
      )}
      {interpretation.datesDeValeur && phraseDesDatesDeValeur(interpretation.datesDeValeur) && (
        <p className={interpretation.datesDeValeur.illisibles + interpretation.datesDeValeur.eloignees > 0 ? undefined : 'muted'}
          style={interpretation.datesDeValeur.illisibles + interpretation.datesDeValeur.eloignees > 0 ? AVERTISSEMENT : undefined}>
          {phraseDesDatesDeValeur(interpretation.datesDeValeur)}
        </p>
      )}
      {phraseDesDatesUniverselles(interpretation.datesEnTempsUniversel) && (
        <p className="muted">{phraseDesDatesUniverselles(interpretation.datesEnTempsUniversel)}</p>
      )}
      {phraseDeLOrigineDesSoldes(interpretation) && <p className="muted">{phraseDeLOrigineDesSoldes(interpretation)}</p>}
      {phraseSoldes && <p style={AVERTISSEMENT}>{phraseSoldes}</p>}
      {recouvrement && <p style={AVERTISSEMENT}>{recouvrement}</p>}
      {suite && <p style={{ ...AVERTISSEMENT, whiteSpace: 'pre-line' }}>{suite}</p>}
      <div className="table-scroll" style={{ marginBottom: 6, border: '1px solid var(--color-border)', borderRadius: 8 }}>
        <table>
          <thead><tr><th>Date</th>{interpretation.datesDeValeur && <th>Date de valeur</th>}<th>Libellé</th><th>Montant lu</th><th>Ligne</th></tr></thead>
          <tbody>
            {lignes.slice(0, 6).map((l) => (
              <tr key={l.index}>
                <td>{l.nature === 'ecartee' ? '—' : formatDate(l.date)}</td>
                {interpretation.datesDeValeur && <td>{celluleDeLaDateDeValeur(l)}</td>}
                <td>{l.libelle}</td>
                <td style={{ textAlign: 'right' }}>{l.nature === 'ecartee' ? '—' : formatMoney(l.montant)}</td>
                <td>{l.nature === 'ecartee' ? `Écartée : ${l.raison}` : l.nature === 'solde' ? 'Solde, non importée'
                  : l.nature === 'a trancher' ? 'À trancher' : l.montant < 0 ? 'Débit' : 'Crédit'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// Ce que l'aperçu dit de la date de valeur d'une ligne : la date gardée, la raison qui l'écarte, ou un tiret (pas de date de
// valeur, ou une ligne qui ne s'importe pas comme opération).
function celluleDeLaDateDeValeur(l: ReturnType<typeof interpreterReleve>['lignes'][number]): string {
  if (l.nature !== 'operation' || !l.valeur) return '—'
  if ('date' in l.valeur) return formatDate(l.valeur.date)
  return l.valeur.ecart === 'illisible' ? 'Illisible, non gardée' : `À plus de ${ECART_MAXIMAL_DE_LA_DATE_DE_VALEUR} jours, non gardée`
}

// REL-BQ1-Q3 et Q6 (A) : ce que l'import fait de la date du solde d'ouverture d'un fichier (lib/couvertureRelue.ts,
// `conventionALImport`) — prouvée par le fichier, sinon par l'enchaînement avec le relevé précédent du compte (`controlesDuCompte`,
// lus en entier, ou `null` : rien ne s'enchaîne, la question se pose), sinon demandée —, et la clé de sa question — le fichier, ses
// dates, ses soldes et sa somme, et le compte du relevé : une réponse ne vaut que pour le fichier qui l'a reçue, sous le compte qui
// l'a reçue (relecture adverse du 18/12/2026 : choisir un autre compte après avoir répondu gardait la réponse, qui partait sous un
// compte dont l'enchaînement n'avait pas été jugé). `compte` : l'identifiant du compte du relevé, '' sans compte à choisir (un seul
// compte, ou le dossier entier), `null` tant qu'il n'est pas connu — deux comptes et aucun choisi, ou les comptes pas encore lus :
// rien ne se juge ni ne se demande alors, `controlesDuCompte` étant vide, et l'import est retenu par le refus du compte, qui le dit.
// Drapeau `COUVERTURE_RELUE_PREVUE` baissé, rien : l'import d'hier.
interface ConventionDuFichier { a: ConventionALImport; cle: string }
function conventionDuFichier(
  soldes: { date: string; montant: number }[], operations: { date: string; montant: number }[], fichier: string | null,
  controlesDuCompte: ControleReleveBancaire[] | null, compte: string | null,
): ConventionDuFichier | null {
  if (!COUVERTURE_RELUE_PREVUE || compte === null) return null
  const controle = controlerSolde(soldes, operations)
  if (controle === null) return { a: { etat: 'sans_objet' }, cle: '' }
  return {
    a: conventionALImport(controle, operations, controlesDuCompte === null ? null : { controles: controlesDuCompte, fichier }),
    cle: [fichier ?? '', controle.dateInitiale, controle.dateFinale, controle.soldeInitial, controle.soldeFinal, controle.sommeMouvements, compte].join('|'),
  }
}
/** Le jour qu'une question demande, ou nul : le fichier prouve sa convention, ou n'a rien à demander. */
const jourDeLaQuestion = (q: ConventionDuFichier | null) => (q !== null && q.a.etat === 'a_demander' ? q.a.jour : null)

// `frontiere` : un mouvement daté d'un exercice validé ne s'importe plus — la base refuserait le lot entier. Il est
// écarté et compté, comme un doublon, et l'alerte de fin d'import le dit : un relevé qui en porte, c'est un exercice
// validé auquel il manque des mouvements, et rien ne peut plus les y ajouter.
// `controlesReleves` : les contrôles des relevés déjà importés, lus en entier, ou `null` — la suite des soldes avec le fichier
// (RELEVE-Q1) se dit dans l'aperçu et dans l'alerte de fin d'import, et une lecture ratée le dit au lieu de se taire.
function ImportCsv({ dossierId, onImported, regles, lignesExistantes, lectureIncomplete, lectureEnCours, frontiere, controlesReleves }: {
  dossierId: string; onImported: () => void; regles: RegleBancaireIgnoree[]; lignesExistantes: LigneBancaire[]
  lectureIncomplete: string | null; lectureEnCours: boolean; frontiere: string | null; controlesReleves: ControleReleveBancaire[] | null
}) {
  const [source, setSource] = useState<'csv' | 'pdf'>('csv')
  const [rows, setRows] = useState<string[][] | null>(null)
  const [colDate, setColDate] = useState(0)
  const [colLibelle, setColLibelle] = useState(1)
  const [mode, setMode] = useState<FormatDesMontants>('signe')
  const [colMontant, setColMontant] = useState(2)
  const [colDebit, setColDebit] = useState(2)
  const [colCredit, setColCredit] = useState(3)
  // La colonne du solde courant (export CIC ou Crédit Mutuel), que la détection reconnaît à son en-tête ou à son
  // arithmétique : elle n'est jamais un montant, et l'import se refuse si on la choisit comme tel (`refusDuReglage`).
  const [colSolde, setColSolde] = useState<number | null>(null)
  // La colonne de la DATE DE VALEUR (EXP58-Q4, `lib/dateDeValeur.ts`), facultative : nommée par l'en-tête ou choisie par le
  // cabinet (un CSV), DTAVAIL (un OFX). Drapeau baissé, elle reste nulle et n'entre pas dans le réglage : l'import d'hier.
  const [colDateValeur, setColDateValeur] = useState<number | null>(null)
  // Ce que la détection n'a pas pu établir, et l'encodage lu : dits au-dessus de l'aperçu.
  const [doute, setDoute] = useState<string | null>(null)
  const [encodage, setEncodage] = useState<EncodageDuReleve | null>(null)
  const [finSansRetour, setFinSansRetour] = useState(false)
  // Un relevé OFX ou QIF (`lib/releveOfxQif.ts`) : un format normalisé, lu sous un réglage FIXE — l'écran n'offre aucun
  // réglage de colonnes, et dit le format lu, le solde que la banque donne et les opérations au sens douteux. `null` : un CSV.
  const [ofxQif, setOfxQif] = useState<ReleveOfxQifLu | null>(null)
  const [hasHeader, setHasHeader] = useState(true)
  // La ligne qui nomme les colonnes, si la détection en a trouvé une : les données commencent après elle, son préambule
  // compris (`lignesDeDonnees`).
  const [ligneEnTete, setLigneEnTete] = useState<number | null>(null)
  // Ce que le cabinet a tranché des lignes qui disent « solde » sans en avoir la forme, par ligne du fichier.
  const [decisions, setDecisions] = useState<ReadonlyMap<readonly string[], DecisionDeSolde>>(AUCUNE_DECISION)
  const [importing, setImporting] = useState(false)
  // Verrou d'exécution des deux imports : `importing` est un état React, qui ne prend effet qu'au
  // rendu suivant — deux clics du même rendu importaient deux fois le relevé entier, chacun
  // dédoublonnant contre la même liste d'avant.
  const importEnCours = useRef(false)
  const [error, setError] = useState<string | null>(null)

  const [pdfRows, setPdfRows] = useState<LignePdfCorrigee[] | null>(null)
  // Les lignes brutes du PDF sont gardées telles quelles : changer le format du montant doit
  // pouvoir relire le relevé sans le redemander, et sans perdre les corrections déjà saisies moins
  // que de faire redéposer le fichier.
  const [pdfLignes, setPdfLignes] = useState<LignePdf[] | null>(null)
  const [pdfFormat, setPdfFormat] = useState<FormatMontant>('signe')
  const [pdfExtracting, setPdfExtracting] = useState(false)
  const [documentsReleve, setDocumentsReleve] = useState<DocumentDivers[]>([])
  // Tronquée, cette liste ne ment pas sur un montant : elle CACHE un relevé déjà classé, qu'on croit
  // alors devoir redemander au client ou redéposer.
  const [motifReleves, setMotifReleves] = useState<string | null>(null)
  // Nom du fichier en cours d'import (voir audit ergonomie) — persisté sur chaque ligne créée
  // (source_fichier) pour pouvoir retrouver le relevé d'origine plus tard, notamment quand le libellé
  // est retombé sur le générique "Mouvement bancaire".
  // Un nom PAR APERÇU (vague du 26/12/2026) : les aperçus du CSV et du PDF survivent tous deux au changement de sous-onglet, et un
  // seul nom faisait partir l'un sous le nom de l'autre, puis le suivant sans nom — or le nom relie un contrôle à ses mouvements.
  const [nomDuCsv, setNomDuCsv] = useState<string | null>(null)
  const [nomDuPdf, setNomDuPdf] = useState<string | null>(null)
  // BANQUENEUF4-Q1 (A), la préparée n° 191 : l'empreinte du fichier de chaque aperçu, posée avec ses lignes (dans le même temps qu'elles,
  // pour qu'un fichier lu après un autre n'emporte jamais l'empreinte de l'autre), écrite avec le contrôle du relevé. Le drapeau
  // `EMPREINTE_DU_RELEVE_PREVUE` baissé, rien ne se calcule : elle reste nulle, et l'écriture du contrôle ne la nomme pas.
  const [empreinteDuCsv, setEmpreinteDuCsv] = useState<string | null>(null)
  const [empreinteDuPdf, setEmpreinteDuPdf] = useState<string | null>(null)
  // REL-BQ1-Q3 (A) : la réponse du cabinet à la date du solde d'ouverture, pour la question qu'elle a reçue (sa clé) — un autre
  // fichier, ou le même aux soldes changés, la repose.
  const [reponseDeLaConvention, setReponseDeLaConvention] = useState<{ cle: string; reponse: ReponseDeLaConvention } | null>(null)
  // OFX-COUV-Q1 (A), tranchée le 20/12/2026 : le solde d'ouverture d'un OFX saisi par le cabinet, pour la question qu'il a reçue (sa
  // clé) — un autre fichier, ou le même aux opérations changées, la repose. Drapeau baissé, jamais posée.
  const [reponseDeLOuverture, setReponseDeLOuverture] = useState<{ cle: string; reponse: ReponseDeLOuverture } | null>(null)
  // PLUSIEURS COMPTES BANCAIRES (MCB2, `lib/importParCompte.ts`) : le relevé entre sous un compte, jamais deviné quand le
  // dossier en tient deux ou plus ; le dédoublonnage, le recouvrement et la suite des soldes se jugent sur la part du relevé
  // de CE compte. Drapeau baissé : `sans_objet`, rien ne se lit, tout le relevé est un compte comme avant. La lecture est
  // gardée avec le dossier qu'elle lit, et se refait après chaque import (le principal créé, la fin d'identifiant posée).
  const [comptesLus, setComptesLus] = useState<{ dossierId: string; lecture: LectureDesComptes } | null>(null)
  const [relectureDesComptes, setRelectureDesComptes] = useState(0)
  // LE COMPTE CHOISI VAUT POUR UN RELEVÉ (relecture adverse du 27/11/2026) : il restait choisi pour le fichier suivant, et le
  // relevé d'après — souvent celui de l'autre compte — entrait sous lui sans qu'on le choisisse, dédoublonné contre le
  // mauvais relevé, alors qu'un mouvement importé sous le mauvais compte ne se retire pas. Il s'efface donc quand son relevé
  // s'importe, et quand un autre fichier prend la place de celui pour lequel il a été fait ; choisi avant tout fichier, il
  // vaut pour le premier déposé (choisir le compte, puis le fichier).
  const [compteChoisi, setCompteChoisi] = useState<string | null>(null)
  useEffect(() => {
    let annule = false
    lireLesComptesDuDossier(dossierId).then((lecture) => { if (!annule) setComptesLus({ dossierId, lecture }) })
    return () => { annule = true }
  }, [dossierId, relectureDesComptes])
  const lectureDesComptes = useMemo<LectureDesComptes>(() => (!COMPTES_BANCAIRES_PREVUS ? { etat: 'sans_objet' }
    : comptesLus && comptesLus.dossierId === dossierId ? comptesLus.lecture : { etat: 'en_cours' }), [comptesLus, dossierId])
  const compteImport = useMemo(() => compteDeLImport(lectureDesComptes, compteChoisi), [lectureDesComptes, compteChoisi])
  const compteEcrit = compteAEcrire(compteImport)
  // La part du relevé et des contrôles du compte : ce contre quoi le fichier se juge.
  const lignesDuCompte = useMemo(() => partDuCompte(lignesExistantes, compteImport), [lignesExistantes, compteImport])
  const controlesDuCompte = useMemo(() => (controlesReleves ? partDuCompte(controlesReleves, compteImport) : null), [controlesReleves, compteImport])
  // Les imports que la carte « Relevés importés » liste (RETRAITIMPORT-Q7 (A)) : le refus d'un nom pris sous un autre compte dit
  // combien le tiennent. Tirés des seules lectures entières, et sous le drapeau de la carte ; sinon nuls, la phrase d'hier.
  const importsDeLaCarte = useMemo(
    () => (RETRAIT_D_UN_IMPORT_PREVU && controlesReleves !== null && lectureIncomplete === null && !lectureEnCours
      ? importsDuReleve(controlesReleves, lignesExistantes) : null),
    [controlesReleves, lignesExistantes, lectureIncomplete, lectureEnCours])
  // LES JUMEAUX À L'IMPORT (lib/jumeauxALImport.ts, `JUMEAUX_A_L_IMPORT_PREVUS`, levé le 20/12/2026) : les jours que les relevés contrôlés du
  // compte couvrent encore, relevé par relevé (relus, lib/couvertureRelue.ts ; la concordance du fichier se juge sur chacun) — sans
  // eux, aucun jumeau n'est probable ; et les opérations dont le
  // cabinet a changé le défaut, par l'objet de l'aperçu (un autre fichier, un autre réglage refont les objets : le défaut revient).
  const couvertesDuCompte = useMemo(() => (JUMEAUX_A_L_IMPORT_PREVUS && COUVERTURE_RELUE_PREVUE && controlesDuCompte !== null
    ? periodesDesRelevesQuiTiennent(controlesDuCompte, lignesDuCompte) : []), [controlesDuCompte, lignesDuCompte])
  // Le choix du cabinet sur chaque jumeau, gardé avec le compte du relevé pour lequel il a été fait (jumeaux-import#1) : sous un
  // autre compte, le jumeau n'est plus le même mouvement en base, et le défaut revient.
  const cleDesJumeaux = compteEcrit ?? compteImport.cas
  const [choixDesJumeaux, setChoixDesJumeaux] = useState<{ cle: string; choix: ReadonlyMap<object, boolean> }>(() => ({ cle: '', choix: new Map() }))
  const jumeauxChoisis = useMemo(() => (choixDesJumeaux.cle === cleDesJumeaux ? choixDesJumeaux.choix : new Map<object, boolean>()),
    [choixDesJumeaux, cleDesJumeaux])
  function basculerUnJumeau(operation: object, importee: boolean) {
    setChoixDesJumeaux((avant) => {
      const choix = new Map(avant.cle === cleDesJumeaux ? avant.choix : [])
      choix.set(operation, !importee)
      return { cle: cleDesJumeaux, choix }
    })
  }

  useEffect(() => {
    // Lue par tranches (voir lib/lectureComplete.ts) : un dossier accumule un relevé par mois et
    // par compte, et cette liste est celle où l'on vient rechercher un fichier à importer. Une réponse revenue après le
    // démontage ne s'écrit pas (audit des courses du 28/11/2026).
    let annule = false
    lireTout<DocumentDivers>((debut, fin) =>
      supabase.from('documents_divers').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).eq('categorie', 'releve_bancaire').order('id').range(debut, fin),
    ).then((lecture) => {
      if (annule) return
      setDocumentsReleve(lecture.lignes)
      setMotifReleves(lecture.complete ? null : lecture.motif)
    })
    return () => { annule = true }
  }, [dossierId])

  // Même Blob générique que handlePdfBlob ci-dessous : un fichier fraîchement déposé (File) ou un CSV
  // déjà classé dans l'archive Documents (Blob téléchargé du storage) suivent le même traitement.
  async function handleFile(blob: Blob, nom: string) {
    setError(null)
    // Un fichier à la place d'un autre : le compte choisi l'était pour l'autre (MCB2, le choix vaut pour un relevé).
    if (rows !== null || pdfRows !== null) setCompteChoisi(null)
    setNomDuCsv(nom)
    // Les OCTETS, décodés en UTF-8 strict, sinon en windows-1252 (`lib/decodageTexte.ts`) : `blob.text()` lisait en UTF-8
    // indulgent, et le « € » d'un export windows-1252 (octet 0x80) devenait U+FFFD — montant illisible, ligne écartée,
    // libellés accentués abîmés. Un OFX 1.x dit son encodage dans son en-tête, qui fait foi (`decoderReleve`).
    // Un UTF-16 annoncé par sa marque se lit ; démenti par ses octets, ou un caractère nul sans marque, il se refuse (IMPREL-Q1).
    const octets = new Uint8Array(await blob.arrayBuffer())
    // L'empreinte des octets que l'aperçu lit (BANQUENEUF4-Q1 (A)), le drapeau levé seulement ; posée avec les lignes, plus bas.
    const empreinte = EMPREINTE_DU_RELEVE_PREVUE ? await empreinteDuFichierDuReleve(octets) : null
    const { texte, encodage: lu, refus: refusDeLEncodage } = decoderReleve(octets)
    if (refusDeLEncodage) {
      setRows(null)
      setOfxQif(null)
      setError(refusDeLEncodage)
      return
    }
    // Un fichier qui ne finit pas par une fin de ligne a peut-être été coupé en route (IMPREL-Q2) : sa dernière ligne se juge.
    setFinSansRetour(texte.length > 0 && !/[\r\n]$/.test(texte))
    // Un OFX ou un QIF se reconnaît au CONTENU, jamais à l'extension : il saute la détection des colonnes, son réglage est
    // fixe, et tout l'aval (l'interprétation, l'aperçu signé, le dédoublonnage, le recouvrement, le contrôle de solde) reste
    // celui du CSV. Un fichier refusé (deux comptes, une carte, une autre devise, une date dont l'ordre se devinerait) ne
    // laisse aucun aperçu.
    const releveNormalise = lireReleveOfxQif(texte)
    if (releveNormalise) {
      if (releveNormalise.refus !== null) {
        setRows(null)
        setOfxQif(null)
        setError(`Fichier ${NOM_DU_FORMAT[releveNormalise.format]} refusé : ${releveNormalise.refus}`)
        return
      }
      if (releveNormalise.lignes.length === 0) {
        setRows(null)
        setOfxQif(null)
        setError(`Fichier ${NOM_DU_FORMAT[releveNormalise.format]} sans aucune opération.`)
        return
      }
      setRows(releveNormalise.lignes)
      setEmpreinteDuCsv(empreinte)
      setEncodage(lu)
      setOfxQif(releveNormalise)
      setColDate(REGLAGE_OFX_QIF.colDate)
      setColLibelle(REGLAGE_OFX_QIF.colLibelle)
      setColMontant(REGLAGE_OFX_QIF.colMontant)
      setColDebit(REGLAGE_OFX_QIF.colDebit)
      setColCredit(REGLAGE_OFX_QIF.colCredit)
      setMode(REGLAGE_OFX_QIF.format)
      setHasHeader(REGLAGE_OFX_QIF.hasHeader)
      setColSolde(REGLAGE_OFX_QIF.colSolde)
      setColDateValeur(colonneDeLaDateDeValeurDuReleve(releveNormalise.format))
      setDoute(null)
      setLigneEnTete(null)
      setDecisions(AUCUNE_DECISION)
      return
    }
    setOfxQif(null)
    // Un découpage qui perdrait des opérations sans rien dire (un guillemet jamais fermé, des montants coupés à la virgule) se
    // refuse avant tout aperçu (`refusDuDecoupage`).
    const refusDuFichier = refusDuDecoupage(texte)
    if (refusDuFichier) {
      setRows(null)
      setError(refusDuFichier)
      return
    }
    const parsed = parseCsv(texte)
    if (parsed.length === 0) {
      // L'aperçu du fichier d'avant ne reste pas sous le nom de celui-ci (relecture du 12/12/2026) : « Importer » l'aurait écrit.
      setRows(null)
      setError('Fichier vide ou illisible.')
      return
    }
    setRows(parsed)
    setEmpreinteDuCsv(empreinte)
    setEncodage(lu)

    // Détection automatique du mapping de colonnes à partir du contenu et de l'en-tête — reste modifiable ensuite
    // si la banque a un format inhabituel que la détection n'aurait pas bien reconnu. Le format (une colonne signée, ou
    // Débit / Crédit) et la colonne du solde courant en font partie : laissé en montant signé, un export Crédit Agricole
    // (« Débit euros;Crédit euros », débits positifs) faisait entrer chaque débit comme un encaissement.
    const detected = detectColumnMapping(parsed)
    setColDate(detected.colDate)
    setColMontant(detected.colMontant)
    setColLibelle(detected.colLibelle)
    setHasHeader(detected.hasHeader)
    setMode(detected.format)
    setColDebit(detected.colDebit)
    setColCredit(detected.colCredit)
    setColSolde(detected.colSolde)
    setColDateValeur(DATE_DE_VALEUR_PREVUE ? colonneDeLaDateDeValeur(parsed) : null)
    setDoute(detected.doute)
    setLigneEnTete(detected.ligneEnTete)
    setDecisions(AUCUNE_DECISION)
  }

  // Les données commencent après la ligne d'en-tête reconnue (le préambule d'une banque n'est ni lu ni compté comme des
  // opérations), ou après la première ligne si la case le dit sans en-tête reconnu.
  const { donnees: dataRows, retirees } = useMemo(
    () => (rows ? lignesDeDonnees(rows, hasHeader, ligneEnTete) : { donnees: [], retirees: [] }), [rows, hasHeader, ligneEnTete],
  )
  // Le nom d'une colonne dans les listes de choix (28/11/2026, parcours du MVP) : son numéro, celui que les refus citent (« La
  // colonne 3 est déjà lue comme le libellé »), suivi de son titre quand le fichier a une ligne d'en-tête — la même que
  // `lignesDeDonnees` retire. Sans lui, le cabinet comptait les colonnes de l'aperçu pour savoir laquelle est « Colonne 3 ».
  const ligneDesTitres = rows && hasHeader ? rows[ligneEnTete ?? 0] ?? null : null
  const nomDeColonne = (i: number) => {
    const titre = (ligneDesTitres?.[i] ?? '').trim()
    return titre === '' ? `Colonne ${i + 1}` : `Colonne ${i + 1} — ${titre.length > 40 ? `${titre.slice(0, 40)}…` : titre}`
  }
  const reglage: ReglageDeLImport = {
    colDate, colLibelle, hasHeader, format: mode, colMontant, colDebit, colCredit, colSolde,
    ...(DATE_DE_VALEUR_PREVUE ? { colDateValeur } : {}),
  }
  // La même interprétation pour l'aperçu et pour l'import : ce que l'écran montre est ce qui s'écrit.
  // Le jour de Paris, lu au calcul et jamais au chargement du module : au-delà, une opération est « date à venir »
  // (IMPORT-FUTUR-Q1 (A)).
  // Le jour se relit au retour sur l'onglet et au passage de minuit (lib/jourDeParis.ts), pour le CSV et l'OFX comme pour le PDF :
  // un fichier choisi la veille écartait encore, le lendemain, l'opération du jour comme « à venir ».
  const jourDeParis = useJourDeParis()
  const interpretation = useMemo(
    () => (rows ? interpreterReleve(dataRows, {
      colDate, colLibelle, hasHeader, format: mode, colMontant, colDebit, colCredit, colSolde,
      ...(DATE_DE_VALEUR_PREVUE ? { colDateValeur } : {}),
    }, decisions, retirees, jourDeParis) : null),
    [rows, dataRows, retirees, colDate, colLibelle, hasHeader, mode, colMontant, colDebit, colCredit, colSolde, colDateValeur, decisions, jourDeParis],
  )
  // Deux refus dits avant le clic, le bouton grisé : un réglage qui ferait entrer de faux montants, et une ligne qui dit
  // « solde » sans que le cabinet ait tranché ce qu'elle est.
  // Deux refus du fichier lui-même (28/11/2026) : un second tableau sous son propre en-tête (un autre compte, une carte), et
  // une colonne « Devise » qui dit une autre monnaie que l'euro.
  const refusReglage = rows
    ? (refusDesTableauxSuivants(dataRows) ?? refusDeLaDevise(rows, dataRows) ?? refusDuReglage(reglage)
      ?? (interpretation ? refusDesLignesATrancher(interpretation.aTrancher) : null))
    : null
  function decider(ligne: readonly string[], decision: DecisionDeSolde | null) {
    setDecisions((avant) => {
      const apres = new Map(avant)
      if (decision === null) apres.delete(ligne)
      else apres.set(ligne, decision)
      return apres
    })
  }
  // Le compte du relevé (MCB2) : à choisir dès deux comptes, un fichier au nom d'un relevé d'un autre compte, un OFX dont
  // l'identifiant contredit le compte choisi — dits avant le clic, le bouton grisé, pour le CSV comme pour le PDF.
  const finDuFichier = ofxQif?.finDIdentifiant ?? null
  const refusCompte = refusDuCompte(compteImport)
    ?? refusDuNomDuFichier(source === 'csv' ? nomDuCsv : nomDuPdf, compteImport, lignesExistantes, controlesReleves, lectureDesComptes, lectureIncomplete === null && !lectureEnCours,
      importsDeLaCarte)
    ?? (source === 'csv' ? refusDeLIdentifiant(finDuFichier, compteImport, lectureDesComptes) : null)
  // Le compte du relevé d'abord (relecture adverse du 18/12/2026) : tant qu'il n'est pas connu — deux comptes et aucun choisi, ou
  // les comptes pas encore lus —, `controlesDuCompte` est vide, et l'écran jugeait l'enchaînement contre aucun relevé : il disait
  // « aucun relevé contrôlé de ce compte ne se termine la veille » d'un compte qu'il ne connaissait pas, puis demandait ce que
  // l'enchaînement donnerait peut-être (le solde d'ouverture d'un OFX, la convention du solde d'un CSV ou d'un PDF). Rien ne se juge
  // ni ne se demande alors ; l'import est retenu par `refusCompte`, qui le dit. La clé d'une question porte le compte : une réponse
  // donnée sous un compte ne vaut pas sous un autre.
  const compteConnu = refusCompte === null
  const compteDeLaQuestion = compteConnu ? (compteEcrit ?? '') : null
  // OFX-COUV-Q1 (A), tranchée le 20/12/2026 (lib/controleDeLOfxParLEnchainement.ts) : un OFX ne donne que son solde de clôture ; son
  // solde d'ouverture se tire du relevé précédent du compte (`controlesDuCompte`, lus en entier), sinon se demande avant le clic, et
  // le contrôle qu'il donne est celui que l'import garde. Sur les opérations du fichier, la même interprétation que l'aperçu.
  // Drapeau baissé, tout est nul : l'import d'un OFX d'hier, à l'octet (aucun contrôle, aucune question). Jugé AVANT le partage du
  // fichier : enchaîné « veille au soir », les opérations du jour de jonction ne s'importent pas (OFXV-Q1 (A)), et le partage, la
  // part qui entre et l'import ne voient que `operationsDuFichier`.
  // IMPORT-FUTUR-Q3 (A), tranchée le 28/12/2026 : le solde comptable daté après aujourd'hui est ramené au jour de l'import, comme
  // celui d'un CSV (`ofxAuJourDeLImport`) ; tout ce qui suit lit le fichier ramené, et l'aperçu le dit avant le clic.
  const ofxAuJour = useMemo<OfxAuJourDeLImport | null>(() => (CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU && ofxQif && ofxQif.format !== 'qif'
    && interpretation ? ofxAuJourDeLImport({
      debut: ofxQif.periodeDeLaListe?.debut ?? null,
      fin: ofxQif.periodeDeLaListe?.fin ?? null,
      serveur: ofxQif.periodeDeLaListe?.serveur ?? null,
      solde: ofxQif.soldeAnnonce?.nature === 'comptable' ? { date: ofxQif.soldeAnnonce.date, montant: ofxQif.soldeAnnonce.montant } : null,
      operations: interpretation.operations,
    }, jourDeParis) : null), [ofxQif, interpretation, jourDeParis])
  const ofxAControler = ofxAuJour?.ofx ?? null
  // Le compte du relevé d'abord (`compteConnu`, plus haut).
  const ouvertureOfx = useMemo(() => (ofxAuJour && compteConnu ? ouvertureDeLOfxAuJourDeLImport(ofxAuJour, controlesDuCompte, nomDuCsv) : null),
    [ofxAuJour, compteConnu, controlesDuCompte, nomDuCsv])
  const operationsDuFichier = useMemo(() => (interpretation ? sansLesOperationsDeLaJonction(interpretation.operations, ouvertureOfx) : null),
    [interpretation, ouvertureOfx])
  // Avant l'import : ce qui s'importerait vraiment (le relevé en base retiré, par multiplicité), et les relevés déjà
  // importés dont la période le recouvre.
  const partageCsv = useMemo(() => (operationsDuFichier
    ? partageDuFichier(operationsDuFichier, operationsDuFichier, lignesDuCompte, couvertesDuCompte, jumeauxChoisis) : null),
  [operationsDuFichier, lignesDuCompte, couvertesDuCompte, jumeauxChoisis])
  const recouvrementsCsv = useMemo(() => {
    if (!partageCsv) return []
    return recouvrements(partageCsv.nouvelles.map((o) => o.date), lignesDuCompte)
  }, [partageCsv, lignesDuCompte])
  // La suite des soldes, avant l'import (RELEVE-Q1) : le contrôle du fichier, confronté aux relevés déjà importés, le relevé
  // en base augmenté des opérations du fichier sous son nom (le dédoublonnage n'en écarte que celles déjà en base). Un fichier
  // sans ses deux soldes : la phrase des soldes le dit déjà, rien de plus.
  const suiteCsv = useMemo(() => {
    if (!interpretation) return null
    const controle = controlerSolde(interpretation.soldesDuControle, interpretation.operations)
    if (!controle || !partageCsv) return null
    return phraseDeLaSuiteDuFichier(controlesDuCompte, [...lignesDuCompte, ...partageCsv.nouvelles.map((o) => ({ ...o, source_fichier: nomDuCsv }))], controleDuFichier(nomDuCsv, controle))
  }, [interpretation, partageCsv, lignesDuCompte, controlesDuCompte, nomDuCsv])
  const partCsv = useMemo(() => (partageCsv ? partDuPartage(partageCsv, frontiere) : null), [partageCsv, frontiere])
  const refusPartCsv = partCsv ? refusDeLaPart(partCsv, frontiere, 'Aucune ligne exploitable — vérifiez le réglage des colonnes.') : null
  // Les lignes du PDF telles que l'import les lira, au jour de Paris : une opération datée à venir s'écarte et se compte avant le
  // clic, par la règle du CSV (IMPORT-FUTUR-PDF (A), `operationsDuPdf`).
  // Le jour se relit au retour sur l'onglet et au passage de minuit (lib/jourDeParis.ts, 19/12/2026) : un fichier choisi la
  // veille écartait encore, le lendemain, l'opération du jour comme « à venir ». L'aperçu et l'import lisent le même objet : ce
  // qui part reste ce qui est montré.
  const lecturePdf = useMemo(() => (pdfRows ? operationsDuPdf(pdfRows, jourDeParis) : null), [pdfRows, jourDeParis])
  const partagePdf = useMemo(() => (lecturePdf
    ? partageDuFichier(lecturePdf.operations, lecturePdf.operations, lignesDuCompte, couvertesDuCompte, jumeauxChoisis) : null),
  [lecturePdf, lignesDuCompte, couvertesDuCompte, jumeauxChoisis])
  const recouvrementsPdf = useMemo(() => {
    if (!partagePdf) return []
    return recouvrements(partagePdf.nouvelles.map((r) => r.date), lignesDuCompte)
  }, [partagePdf, lignesDuCompte])
  const partPdf = useMemo(() => (partagePdf ? partDuPartage(partagePdf, frontiere) : null), [partagePdf, frontiere])
  // Ce que l'aperçu d'un PDF dit des opérations datées à venir et de leur effet sur le contrôle de solde : les deux phrases du
  // CSV, lues sur le même objet (IMPORT-FUTUR-PDF (A)).
  const phraseAVenirPdf = lecturePdf ? phraseDesDatesAVenir(lecturePdf, jourDeParis) : null
  const controleAVenirPdf = lecturePdf
    ? phraseDuControleSansLesDatesAVenir({ soldesDuControle: lecturePdf.soldesDuControle, operations: lecturePdf.operations, operationsAVenir: lecturePdf.operationsAVenir })
    : null
  const soldeAuJourPdf = lecturePdf ? phraseDuSoldeAuJourDeLImport(lecturePdf.soldesAuJour) : null
  // Un montant corrigé que la règle commune ne lit pas (lib/saisieDecimale.ts) retient l'import, sous son numéro de ligne :
  // la ligne garde sinon le montant d'avant la correction, qui partirait à sa place.
  const refusDesMontantsPdf = pdfRows === null ? null
    : refusDesSaisies(pdfRows.map((r, i) => [`Ligne ${i + 1}, montant`, r.montantTape ?? '', MONTANT_SIGNE] as const))
  const refusPartPdf = partPdf ? refusDeLaPart(partPdf, frontiere, 'Aucune opération à importer : leurs montants sont nuls ou leurs dates vides.') : null
  // REL-BQ1-Q3 et Q6 (A) : la date du solde d'ouverture que le fichier prouve, sinon l'enchaînement avec le relevé précédent du
  // compte, sinon demandée avant le clic (lib/couvertureRelue.ts, `conventionALImport`), sur les soldes et les opérations que le
  // contrôle somme. Drapeau `COUVERTURE_RELUE_PREVUE` baissé, rien.
  const conventionCsv = useMemo(() => (interpretation
    ? conventionDuFichier(interpretation.soldesDuControle, interpretation.operations, nomDuCsv, controlesDuCompte, compteDeLaQuestion) : null),
  [interpretation, nomDuCsv, controlesDuCompte, compteDeLaQuestion])
  const conventionPdf = useMemo(() => (lecturePdf
    ? conventionDuFichier(lecturePdf.soldesDuControle, lecturePdf.operations, nomDuPdf, controlesDuCompte, compteDeLaQuestion) : null),
  [lecturePdf, nomDuPdf, controlesDuCompte, compteDeLaQuestion])
  const reponseDuFichier = (q: ConventionDuFichier | null) => (q !== null && reponseDeLaConvention?.cle === q.cle ? reponseDeLaConvention.reponse : null)
  const refusDeLaConvention = (q: ConventionDuFichier | null) => (q?.a.etat === 'a_demander' && reponseDuFichier(q) === null ? REFUS_SANS_CONVENTION : null)
  // La question ne se pose que sur un fichier que l'import accepterait d'ailleurs (banc, 18/12/2026) : sous un réglage refusé ou une
  // part refusée (le relevé déjà importé, une date d'un exercice validé, rien d'exploitable), une réponse ne rendrait pas le bouton,
  // et « l'import l'attend » mentait — l'écran posait la question et redisait sa raison sous celle qui retient vraiment l'import.
  const questionCsv = refusReglage === null && refusPartCsv === null ? conventionCsv : null
  const questionPdf = refusPartPdf === null ? conventionPdf : null
  const refusConventionCsv = refusDeLaConvention(questionCsv)
  const refusConventionPdf = refusDeLaConvention(questionPdf)
  // La clé de la question : le fichier, le jour demandé, le solde de clôture, la somme des opérations et le compte du relevé.
  const cleDeLOuverture = ofxAControler && ouvertureOfx?.etat === 'a_demander'
    ? [nomDuCsv ?? '', ouvertureOfx.jour, ofxAControler.solde?.date ?? '', ofxAControler.solde?.montant ?? '',
      ofxAControler.operations.reduce((s, o) => s + Math.round(o.montant * 100), 0), compteDeLaQuestion ?? ''].join('|') : null
  const reponseOuverture = cleDeLOuverture !== null && reponseDeLOuverture?.cle === cleDeLOuverture ? reponseDeLOuverture.reponse : null
  // Comme la question de la convention : posée sur un fichier que l'import accepterait d'ailleurs, jamais sous un autre refus.
  const ouvertureOfxDite = refusReglage === null && refusPartCsv === null ? ouvertureOfx : null
  const refusOuvertureOfx = ofxAControler ? refusDeLOuverture(ouvertureOfxDite, ofxAControler, reponseOuverture) : null
  const controleOfx = ofxAControler ? controleDeLOfx(ouvertureOfx, ofxAControler, reponseOuverture) : null
  // LA RÉPÉTITION EN BASE (25/12/2026, outils/repetition/importsEnBase.mts ; lib/importParCompte.ts) : deux refus que la base ne
  // disait qu'après le clic, ou pas du tout. Le nom d'un fichier déjà pris par un autre relevé du dossier (l'upsert du contrôle
  // remplaçait en silence le contrôle de janvier par celui de février, « telechargement.csv » chaque mois) ; une opération datée hors
  // de la période du compte choisi (la base refusait tout le lot, 23514). Sur le contrôle et les lignes que le clic écrira.
  const controleCsvALImport = interpretation
    ? (controleOfx ? controleOfx.controle : controlerSolde(interpretation.soldesDuControle, operationsDuFichier ?? interpretation.operations)) : null
  const controlePdfALImport = lecturePdf ? controlerSolde(lecturePdf.soldesDuControle, lecturePdf.operations) : null
  const refusDuFichierALImport = (nom: string | null, controle: ControleSolde | null, nouvelles: readonly { date: string }[] | null) => (compteConnu
    ? refusDuNomDUnAutreReleve(nom, controle ? { du: controle.dateInitiale, au: controle.dateFinale } : null, controlesReleves)
      ?? refusDesDatesHorsDuCompte((nouvelles ?? []).filter((o) => !estFigee(o.date, frontiere)).map((o) => o.date), compteImport)
    : null)
  const refusDuFichierCsv = refusDuFichierALImport(nomDuCsv, controleCsvALImport, partageCsv?.nouvelles ?? null)
  const refusDuFichierPdf = refusDuFichierALImport(nomDuPdf, controlePdfALImport, partagePdf?.nouvelles ?? null)
  // L'avis IMPORT-TARDIF (import-par-compte#1, relecture adverse du 26/12/2026) : le relevé du fichier ne s'écarte que si l'import
  // écrit son contrôle, qui remplace l'ancien sous le même nom ; sans contrôle, l'ancien reste, et ses jours se jugent comme les autres.
  const fichierCsvRemplace = controleCsvALImport ? nomDuCsv : null
  const fichierPdfRemplace = controlePdfALImport ? nomDuPdf : null
  const dansUnReleveControleCsv = useMemo(() => (partageCsv
    ? avisDansUnReleveControle(partageCsv.nouvelles.filter((o) => !estFigee(o.date, frontiere)).map((o) => o.date), controlesDuCompte, lignesDuCompte, fichierCsvRemplace) : null),
  [partageCsv, controlesDuCompte, lignesDuCompte, fichierCsvRemplace, frontiere])
  const dansUnReleveControlePdf = useMemo(() => (partagePdf
    ? avisDansUnReleveControle(partagePdf.nouvelles.filter((r) => !estFigee(r.date, frontiere)).map((r) => r.date), controlesDuCompte, lignesDuCompte, fichierPdfRemplace) : null),
  [partagePdf, controlesDuCompte, lignesDuCompte, fichierPdfRemplace, frontiere])
  // OFXJOUR-Q1 (B), préparée le 24/12/2026 (lib/jourLaisseOuvertDeLOfx.ts) : le jour que le contrôle laisse ouvert, puis, au fichier
  // suivant, les jours qu'aucun relevé contrôlé du compte ne couvre — deux attentions avant le clic, jamais un refus. Le drapeau
  // `JOUR_LAISSE_OUVERT_DIT_PREVU` baissé, rien ne se calcule : l'aperçu d'hier.
  const phraseDuJourOuvert = JOUR_LAISSE_OUVERT_DIT_PREVU ? phraseDuJourLaisseOuvert(ouvertureOfxDite, controleOfx?.controle ?? null) : null
  // Un CSV, un QIF ou un PDF (vague du 26/12/2026) : sur le premier jour que son contrôle couvre — le lendemain de la date du solde
  // d'ouverture quand il est gardé « la veille au soir », sinon cette date —, sous les mêmes conditions que la question de la
  // convention (le compte connu, aucun autre refus). Sans contrôle, le fichier ne couvre aucun jour : rien ne se dit.
  const premierJourCouvert = (controle: ControleSolde | null, convention: ConventionDuSolde | null) => (controle === null ? null
    : convention === 'veille_au_soir' ? ajouterJours(controle.dateInitiale, 1) : controle.dateInitiale)
  const joursSansReleveDuFichier = !JOUR_LAISSE_OUVERT_DIT_PREVU ? null
    : ofxAControler ? joursSansReleve(ofxAControler, ouvertureOfxDite, controlesDuCompte, nomDuCsv)
      : compteConnu && refusReglage === null && refusPartCsv === null
        ? joursSansReleveAvant(premierJourCouvert(controleCsvALImport,
          conventionCsv === null ? null : conventionAGarder(conventionCsv.a, reponseDuFichier(conventionCsv))), controlesDuCompte, nomDuCsv)
        : null
  const joursSansReleveDuPdf = JOUR_LAISSE_OUVERT_DIT_PREVU && compteConnu && refusPartPdf === null
    ? joursSansReleveAvant(premierJourCouvert(controlePdfALImport,
      conventionPdf === null ? null : conventionAGarder(conventionPdf.a, reponseDuFichier(conventionPdf))), controlesDuCompte, nomDuPdf)
    : null
  // Les lignes peuvent avoir des longueurs différentes selon les banques (ex. ligne de solde plus
  // courte que les lignes d'opérations) — on prend le plus grand nombre de colonnes observé.
  const nbColonnes = rows ? rows.reduce((max, r) => Math.max(max, r.length), 0) : 0

  // Point d'entrée commun, qu'il s'agisse d'un fichier fraîchement déposé (Blob = File) ou d'un
  // relevé déjà classé dans l'archive Documents (Blob téléchargé du storage) — même traitement.
  async function handlePdfBlob(blob: Blob, nom: string) {
    setError(null)
    if (rows !== null || pdfRows !== null) setCompteChoisi(null)
    setNomDuPdf(nom)
    setPdfRows(null)
    setPdfLignes(null)
    setPdfExtracting(true)
    try {
      // L'empreinte du PDF lu (BANQUENEUF4-Q1 (A)), le drapeau levé seulement, de ses propres octets : pdf.js lit le Blob à part.
      // Sous la garde de la lecture (jourc-24#1) : un fichier que le navigateur ne lit plus se dit en français.
      const empreinte = EMPREINTE_DU_RELEVE_PREVUE ? await empreinteDuFichierDuReleve(new Uint8Array(await octetsDuFichierPdf(blob))) : null
      const lignes = await extractPdfLignes(blob)
      const extraites = parseLignesFromPdf(lignes, pdfFormat, 'tous')
      if (extraites.length === 0) {
        throw new Error("Aucune opération détectée dans ce PDF — la mise en page n'est peut-être pas reconnue. Essayez l'export CSV si la banque le propose.")
      }
      setPdfLignes(lignes)
      setPdfRows(extraites)
      setEmpreinteDuPdf(empreinte)
    } catch (err) {
      setError(messageErreur(err, 'Lecture du PDF impossible.'))
    } finally {
      setPdfExtracting(false)
    }
  }

  async function utiliserDocument(doc: DocumentDivers) {
    setError(null)
    // Un document qu'un client a pu poser hors de ce dossier ne se lit pas aux droits du cabinet (CFCS-Q1).
    if (!cheminDuDossier(doc.storage_path, dossierId)) {
      setError(`Impossible de récupérer ce document : ${MOTIF_CHEMIN_HORS_DU_DOSSIER}.`)
      return
    }
    setPdfExtracting(true)
    const { data, error: downloadError } = await supabase.storage.from('pieces').download(doc.storage_path)
    if (downloadError || !data) {
      setError("Impossible de récupérer ce document.")
      setPdfExtracting(false)
      return
    }
    await handlePdfBlob(data, doc.nom_fichier)
  }

  async function utiliserDocumentCsv(doc: DocumentDivers) {
    setError(null)
    if (!cheminDuDossier(doc.storage_path, dossierId)) {
      setError(`Impossible de récupérer ce document : ${MOTIF_CHEMIN_HORS_DU_DOSSIER}.`)
      return
    }
    const { data, error: downloadError } = await supabase.storage.from('pieces').download(doc.storage_path)
    if (downloadError || !data) {
      setError("Impossible de récupérer ce document.")
      return
    }
    await handleFile(data, doc.nom_fichier)
  }

  // Une même catégorie "relevé bancaire" peut désormais contenir des CSV et des PDF (classification
  // automatique par extension pour les CSV, voir DocumentsTab/ImportDossierModal) — chaque sous-onglet
  // ne doit proposer que les fichiers qu'il sait effectivement traiter. Celui du CSV lit aussi un OFX ou un QIF, que le praticien
  // dépose depuis « Mes pièces » (PRAT-OFX-Q1 (A), `releveAImporterDepuisLesDocuments`) : il les propose avec les CSV.
  const documentsReleveCsv = documentsReleve.filter((d) => releveAImporterDepuisLesDocuments(d.nom_fichier))
  const documentsRelevePdf = documentsReleve.filter((d) => d.nom_fichier.toLowerCase().endsWith('.pdf'))

  function updatePdfRow(index: number, patch: Partial<LignePdfCorrigee>) {
    setPdfRows((prev) => prev && prev.map((r, i) => (i === index ? { ...r, ...patch } : r)))
  }

  function removePdfRow(index: number) {
    setPdfRows((prev) => prev && prev.filter((_, i) => i !== index))
  }

  // Changer de format relit le relevé depuis les lignes brutes gardées en mémoire, plutôt que de
  // demander à nouveau le fichier. Les corrections déjà saisies dans le tableau sont perdues — le
  // format se choisit avant de corriger, pas après, et le dire vaut mieux que de tenter une fusion
  // qui donnerait un mélange des deux.
  function changerFormatPdf(format: FormatMontant) {
    setPdfFormat(format)
    if (pdfLignes) setPdfRows(parseLignesFromPdf(pdfLignes, format, 'tous'))
  }

  // LE RELEVÉ RELU JUSTE AVANT D'IMPORTER (les courses du 24/12/2026, lib/relectureAvantDEcrire.ts). Le dédoublonnage compare le
  // fichier aux mouvements que l'onglet a LUS, et `lignes_bancaires` n'a, à dessein, aucune clé qui refuserait un mouvement
  // entré deux fois : le même relevé importé d'un autre onglet, ou par un autre membre du cabinet, depuis cette lecture entrait
  // une seconde fois — établi à deux sessions sur une réplique. Les mouvements du dossier se relisent donc en entier et se
  // comparent à ceux de l'aperçu : changés depuis, rien n'est importé, et l'onglet se relit (l'aperçu, refait sur le relevé
  // relu, dit alors ce qui reste à importer). Nul quand l'import peut partir ; sinon la phrase à dire.
  async function releveReluAvantLImport(): Promise<string | null> {
    const relu = await lireTout<{ id: string }>((debut, fin) =>
      supabase.from('lignes_bancaires').select('id', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    )
    if (!relu.complete) return phraseDeLaRelectureIncomplete('importer', relu.motif ?? '')
    if (memesLignes(lignesExistantes, relu.lignes)) return null
    onImported()
    return RELEVE_CHANGE_DEPUIS_L_APERCU
  }

  async function handleImportPdfRows() {
    if (!pdfRows || pdfRows.length === 0 || importEnCours.current) return
    if (lectureIncomplete || lectureEnCours || refusCompte) return
    if (refusDesMontantsPdf) { setError(refusDesMontantsPdf); return }
    if (nomDuPdf === null) { setError(REFUS_SANS_NOM_DE_FICHIER); return }
    importEnCours.current = true
    setImporting(true)
    setError(null)
    try {
      // Même dédoublonnage que l'import CSV (voir handleImport) — un relevé PDF redéposé par erreur
      // ne doit pas dupliquer chaque mouvement déjà en base.
      // Les lignes cochées « solde » ne sont pas des opérations : elles ne s'importent pas, elles
      // servent à contrôler le relevé. Le drapeau vit sur la ligne et non dans un jeu d'indices à
      // côté — retirer une ligne de l'aperçu décalerait sinon les suivantes, et le contrôle porterait
      // en silence sur les mauvais montants.
      // Une opération à 0,00 € (un montant effacé dans l'aperçu) ou sans date s'écarte et se compte (`operationsDuPdf`).
      // Une opération datée à venir aussi, par la règle du CSV (IMPORT-FUTUR-PDF (A)) : ni au relevé, ni au contrôle.
      // Une ligne au montant illisible dont le montant n'a pas été saisi s'écarte et se compte à part (R1-colle).
      const { operations, soldes: soldesDesignes, soldesDuControle: soldesDuControlePdf, soldesAuJour: soldesAuJourPdf, nulles, sansDate, illisibles, operationsAVenir } = operationsDuPdf(pdfRows, aujourdHuiAParis())
      // REL-BQ1-Q3 (A) : la date du solde d'ouverture demandée et sans réponse retient l'import, avant toute écriture.
      if (refusConventionPdf) throw new Error(refusConventionPdf)
      if (refusDuFichierPdf) throw new Error(refusDuFichierPdf)
      const conventionGardeePdf = conventionPdf === null ? null : conventionAGarder(conventionPdf.a, reponseDuFichier(conventionPdf))

      // Par multiplicité (`partagerParMultiplicite`) : deux opérations identiques du même relevé s'importent toutes deux.
      // Les jumeaux (lib/jumeauxALImport.ts) : ceux que l'aperçu a montrés, le choix du cabinet compris ; drapeau baissé, aucun.
      const { nouvelles, dejaPresentes: doublons, retenus: jumeauxRetenus } = partageDuFichier(operations, operations, lignesDuCompte, couvertesDuCompte, jumeauxChoisis)
      const aInserer = nouvelles.filter((r) => !estFigee(r.date, frontiere))
      const figees = nouvelles.length - aInserer.length
      if (aInserer.length === 0) {
        throw new Error(refusDeLaPart({ entrent: 0, doublons, figees, jumeaux: jumeauxRetenus }, frontiere, 'Aucune opération à importer : leurs montants sont nuls ou leurs dates vides.') ?? '')
      }
      if (!confirmerRecouvrement(recouvrements(aInserer.map((r) => r.date), lignesDuCompte))) return
      if (!confirmerDansUnReleveControle(avisDansUnReleveControle(aInserer.map((r) => r.date), controlesDuCompte, lignesDuCompte, fichierPdfRemplace))) return
      // Le relevé relu juste avant d'importer, comme un CSV (`releveReluAvantLImport`, plus haut).
      const changement = await releveReluAvantLImport()
      if (changement !== null) { setError(changement); return }

      const { error } = await supabase.from('lignes_bancaires').insert(
        aInserer.map((r) => ({
          dossier_id: dossierId, date: r.date, libelle: r.libelle, montant: r.montant,
          statut: statutPourMouvement(r, regles), source_fichier: nomDuPdf,
          ...(compteEcrit === null ? {} : { compte_bancaire_id: compteEcrit }),
        })),
      )
      if (error) throw error

      // Le chemin PDF n'avait AUCUN contrôle d'arithmétique : les lignes de solde étaient jetées au
      // parsing, donc rien ne vérifiait que le relevé bouclait. Elles sont maintenant relues à part.
      // `pdfRows` et non `aInserer` : le contrôle porte sur l'arithmétique DU RELEVÉ, donc les lignes
      // écartées comme déjà présentes en base en font partie — les retirer ferait apparaître un écart
      // qui n'existe pas dès qu'un relevé chevauche un import précédent (même raison que côté CSV).
      // `operations` et non `aInserer` : le contrôle porte sur l'arithmétique DU RELEVÉ, donc les
      // lignes écartées comme déjà présentes en base en font partie — les retirer ferait apparaître
      // un écart qui n'existe pas dès qu'un relevé chevauche un import précédent (comme côté CSV).
      const controlePdf = controlerSolde(soldesDuControlePdf, operations)
      const controlePdfNonGarde = controlePdf ? await enregistrerControleReleve(dossierId, nomDuPdf, controlePdf, compteEcrit, conventionGardeePdf, empreinteDuPdf) : null
      // La suite des soldes (RELEVE-Q1), comme pour un CSV : le contrôle du relevé, confronté aux relevés déjà importés.
      const insereesPdf = aInserer.map((r) => ({ date: r.date, montant: r.montant, source_fichier: nomDuPdf }))
      const suitePdf = controlePdf ? phraseDeLaSuiteDuFichier(controlesDuCompte, [...lignesDuCompte, ...insereesPdf], controleDuFichier(nomDuPdf, controlePdf))
        // Deux soldes datés à venir, écartés du contrôle : le relevé les a, l'aperçu a dit pourquoi rien ne se contrôle (jour-12#1).
        : soldesDesignes.length > 0 && !soldesAuJourPdf.sansControle ? phraseDeLaSuiteDuFichier(controlesDuCompte, lignesDuCompte, null) : null
      // L'écart que font les opérations datées à venir se dit pour ce qu'il est, avec son remède, comme pour un CSV.
      const aVenirDitPdf = phraseDuControleSansLesDatesAVenir({ soldesDuControle: soldesDuControlePdf, operations, operationsAVenir })
      const alertePdf = (controlePdf && !controlePdf.coherent
        ? `\n\n${phraseDuReleveQuiNeBouclePas(controlePdf)}${aVenirDitPdf ? `\n\n${aVenirDitPdf}` : ''}`
        : '') + (controlePdfNonGarde ? controleNonGarde(controlePdfNonGarde) : '')

      setPdfRows(null)
      setPdfLignes(null)
      setNomDuPdf(null)
      setEmpreinteDuPdf(null)
      setReponseDeLaConvention(null)
      setChoixDesJumeaux({ cle: '', choix: new Map() })
      // Le relevé est importé : le compte choisi l'était pour lui seul, le suivant se choisit de nouveau.
      setCompteChoisi(null)
      setRelectureDesComptes((n) => n + 1)
      onImported()
      const ignoresDites = phraseDesIgnores(aInserer, regles)
      const jumeauxDitsPdf = phraseDesJumeauxRetenus(jumeauxRetenus)
      if (doublons > 0 || jumeauxDitsPdf || figees > 0 || alertePdf || nulles > 0 || sansDate > 0 || illisibles > 0 || operationsAVenir.length > 0 || ignoresDites || suitePdf) {
        window.alert(`${accorderLeGroupe(aInserer.length, 'ligne[s] importée[s]')}${doublons > 0 ? `, ${accorderLeGroupe(doublons, 'déjà présente[s] ignorée[s]')}` : ''}`
          + `${jumeauxDitsPdf ? `, ${jumeauxDitsPdf}` : ''}`
          + `${nulles > 0 ? `, ${accorderLeGroupe(nulles, 'à 0,00 € ignorée[s]')}` : ''}${sansDate > 0 ? `, ${accorderLeGroupe(sansDate, 'sans date ignorée[s]')}` : ''}`
          + `${illisibles > 0 ? `, ${accorderLeGroupe(illisibles, 'au montant illisible ignorée[s]')}` : ''}`
          + `${operationsAVenir.length > 0 ? `, ${accorderLeGroupe(operationsAVenir.length, 'datée[s] à venir ignorée[s]')}` : ''}`
          + `${soldesDesignes.length > 0 ? `, ${accorderLeGroupe(soldesDesignes.length, 'ligne[s] de solde écartée[s]')}` : ''}.`
          + (figees > 0 && frontiere ? `\n\n${phraseLignesFigees(figees, frontiere, false)}` : '') + alertePdf + (suitePdf ? `\n\n${suitePdf}` : '') + ignoresDites)
      }
    } catch (err) {
      if (estUneCoupureDuReseau(err)) {
        setError(IMPORT_PEUT_ETRE_FAIT)
        onImported()
      } else setError(messageErreur(err, "L'import a échoué."))
    } finally {
      importEnCours.current = false
      setImporting(false)
    }
  }

  async function handleImport() {
    if (!rows || importEnCours.current) return
    if (lectureIncomplete || lectureEnCours || refusCompte) return
    if (nomDuCsv === null) { setError(REFUS_SANS_NOM_DE_FICHIER); return }
    importEnCours.current = true
    setImporting(true)
    setError(null)
    try {
      if (!interpretation) return
      // Un réglage qui ferait entrer de faux montants (le solde courant pris pour un montant) se refuse, et le dit.
      const refus = (rows ? refusDesTableauxSuivants(dataRows) ?? refusDeLaDevise(rows, dataRows) : null)
        ?? refusDuReglage(reglage) ?? refusDesLignesATrancher(interpretation.aTrancher)
      if (refus) throw new Error(refus)
      // REL-BQ1-Q3 (A) : la date du solde d'ouverture demandée et sans réponse retient l'import, avant toute écriture.
      if (refusConventionCsv) throw new Error(refusConventionCsv)
      // OFX-COUV-Q1 (A) : le solde d'ouverture d'un OFX demandé et sans réponse lisible retient l'import, de même.
      if (refusOuvertureOfx) throw new Error(refusOuvertureOfx)
      if (refusDuFichierCsv) throw new Error(refusDuFichierCsv)
      const conventionGardee = conventionCsv === null ? null : conventionAGarder(conventionCsv.a, reponseDuFichier(conventionCsv))
      // Les opérations d'un OFX dont le signe contredit le type, dites dans l'aperçu, se confirment encore au clic : elles
      // entrent avec le signe du montant, jamais retourné, et aucun écran ne retire un mouvement importé.
      const sensDouteux = ofxQif ? phraseDesSensDouteux(ofxQif.sensDouteux) : null
      if (sensDouteux && !window.confirm(`${sensDouteux}\n\nImporter quand même ?`)) return

      // Un relevé ne contient pas que des opérations : il porte aussi le solde d'ouverture et le
      // solde de clôture. Importées comme des mouvements, ces lignes faussent tous les totaux et ne
      // pourront jamais être rapprochées. Elles sont écartées de l'import — et servent juste après à
      // contrôler le relevé lui-même. Les lignes dont la date ou le montant ne se lit pas sont écartées et
      // comptées, leur raison dite (`interpreterReleve`) : un montant illisible ne vaut jamais zéro.
      // OFXV-Q1 (A) : enchaîné « veille au soir », les opérations du jour de jonction, que le relevé précédent compte déjà, n'entrent
      // pas — les mêmes que l'aperçu a écartées (`operationsDuFichier`).
      const { soldes, soldesDuControle, ecartees } = interpretation
      const operations = operationsDuFichier ?? interpretation.operations
      const toInsert = operations.map((o) => ({
        dossier_id: dossierId, date: o.date, libelle: o.libelle, montant: o.montant, statut: statutPourMouvement(o, regles),
        source_fichier: nomDuCsv, libelle_brut: o.brut,
        ...(compteEcrit === null ? {} : { compte_bancaire_id: compteEcrit }),
        // Sous le drapeau, chaque ligne du lot nomme la date de valeur, nulle ou non : un lot d'une seule forme.
        ...(o.dateValeur === undefined ? {} : { date_valeur: o.dateValeur }),
      }))

      // Un relevé déposé deux fois (nouvelle tentative après un doute, mauvais fichier repris par
      // erreur...) dupliquerait sinon silencieusement chaque mouvement — même signature (date,
      // libellé, montant) qu'une ligne déjà en base. Par MULTIPLICITÉ, jamais à l'intérieur du fichier :
      // deux opérations identiques du même relevé (deux passages à la pharmacie le même jour) s'importent toutes deux.
      // Les jumeaux (lib/jumeauxALImport.ts) : ceux que l'aperçu a montrés, le choix du cabinet compris (`toInsert` suit l'ordre des
      // opérations de l'aperçu) ; drapeau baissé, aucun.
      const { nouvelles, dejaPresentes: doublons, retenus: jumeauxRetenus } = partageDuFichier(toInsert, operations, lignesDuCompte, couvertesDuCompte, jumeauxChoisis)
      const aInserer = nouvelles.filter((l) => !estFigee(l.date, frontiere))
      const figees = nouvelles.length - aInserer.length
      if (aInserer.length === 0) {
        throw new Error(refusDeLaPart({ entrent: 0, doublons, figees, jumeaux: jumeauxRetenus }, frontiere, 'Aucune ligne exploitable — vérifiez le réglage des colonnes.') ?? '')
      }
      if (!confirmerRecouvrement(recouvrements(aInserer.map((l) => l.date), lignesDuCompte))) return
      if (!confirmerDansUnReleveControle(avisDansUnReleveControle(aInserer.map((l) => l.date), controlesDuCompte, lignesDuCompte, fichierCsvRemplace))) return
      // Dite, jamais levée : la phrase d'une relecture coupée porte les mots d'une connexion coupée, que le `catch` lirait
      // « l'import est peut-être fait » — rien n'est importé.
      const changement = await releveReluAvantLImport()
      if (changement !== null) { setError(changement); return }

      const { error } = await supabase.from('lignes_bancaires').insert(aInserer)
      if (error) throw error

      // Un OFX importé sous un compte qui n'en retient encore aucune fin d'identifiant la lui donne (`finAPoser`) : les relevés
      // OFX suivants s'y confrontent. Une écriture vérifiée : son échec se dit, le relevé reste importé.
      const fin = finAPoser(finDuFichier, compteImport)
      let finNonPosee: string | null = null
      if (fin !== null && compteEcrit !== null) {
        const { data: posee, error: errFin } = await supabase.from('comptes_bancaires').update({ fin_d_identifiant: fin })
          .eq('id', compteEcrit).is('fin_d_identifiant', null).select('id').maybeSingle()
        if (errFin) finNonPosee = messageErreur(errFin, 'écriture refusée')
        // Aucune ligne rendue (audit du 28/11/2026) : une fin a été posée depuis la lecture, ou la base l'a écartée.
        else if (!posee) finNonPosee = 'une fin d’identifiant a été posée depuis la lecture, ou la base ne l’a pas laissé écrire'
      }
      setRows(null)
      setOfxQif(null)
      setNomDuCsv(null)
      setEmpreinteDuCsv(null)
      setReponseDeLaConvention(null)
      setReponseDeLOuverture(null)
      setChoixDesJumeaux({ cle: '', choix: new Map() })
      setCompteChoisi(null)
      setRelectureDesComptes((n) => n + 1)
      onImported()
      const messages = [accorderLeGroupe(aInserer.length, 'ligne[s] importée[s]')]
      if (doublons > 0) messages.push(accorderLeGroupe(doublons, 'déjà présente[s], ignorée[s]'))
      const deLaJonction = interpretation.operations.length - operations.length
      if (deLaJonction > 0) messages.push(accorderLeGroupe(deLaJonction, 'opération[s] du jour de jonction, déjà comptée[s] par le relevé précédent, non importée[s]'))
      const jumeauxDits = phraseDesJumeauxRetenus(jumeauxRetenus)
      if (jumeauxDits) messages.push(jumeauxDits)
      if (figees > 0 && frontiere) messages.push(accorderLeGroupe(figees, 'datée[s] d’un exercice validé, non importée[s]'))
      const phraseEcartees = phraseDesEcartees(ecartees)
      if (phraseEcartees) messages.push(phraseEcartees)
      const valeursEcartees = interpretation.datesDeValeur
        ? interpretation.datesDeValeur.illisibles + interpretation.datesDeValeur.eloignees : 0
      if (valeursEcartees > 0) messages.push(accorderLeGroupe(valeursEcartees, 'date[s] de valeur non gardée[s]'))
      if (soldes.length > 0) messages.push(accorderLeGroupe(soldes.length, 'ligne[s] de solde écartée[s]'))
      // Une ou plus de deux lignes de solde : le relevé n'est pas vérifié, et l'alerte le dit (zéro, l'aperçu l'a dit).
      // La colonne du solde courant qui ne contrôle pas le relevé (IMPORT-Q1) se redit aussi.
      // Un OFX contrôlé par l'enchaînement ou par le solde saisi (OFX-COUV-Q1) ne se dit pas « sans vérification ».
      const phraseSoldes = [soldes.length > 0 && controleOfx === null ? phraseDesSoldesDuControle(interpretation) : null,
        phraseDuSoldeCourant(interpretation.soldeCourant)]
        .filter((p): p is string => p !== null).join('\n\n') || null

      // Le contrôle que les lignes de solde rendent possible : solde d'ouverture + mouvements doit
      // donner le solde de clôture. Quand ça ne tombe pas juste, le relevé est incomplet — il vaut
      // mieux l'apprendre maintenant qu'après avoir bâti une comptabilité dessus.
      // `toInsert` et non `aInserer` : le contrôle vérifie l'arithmétique DU FICHIER. Les lignes
      // écartées comme déjà présentes en base en font partie ; les retirer de la somme ferait
      // apparaître un écart qui n'existe pas dès qu'un relevé chevauche un import précédent.
      // Un OFX (OFX-COUV-Q1, drapeau levé) : le contrôle que l'aperçu a dit — son solde d'ouverture tiré du relevé précédent du
      // compte, ou saisi —, et sa convention. Drapeau baissé, `controleOfx` est nul : le contrôle d'hier.
      const controle = controleOfx ? controleOfx.controle : controlerSolde(soldesDuControle, toInsert)
      const conventionDuControle = controleOfx ? controleOfx.convention : conventionGardee
      // Conservé en base, et pas seulement annoncé : l'alerte ci-dessous disparaît au premier clic,
      // alors qu'un relevé qui ne boucle pas reste un problème tant qu'il n'est pas traité.
      const controleRefuse = controle ? await enregistrerControleReleve(dossierId, nomDuCsv, controle, compteEcrit, conventionDuControle, empreinteDuCsv) : null
      // La suite des soldes avec les relevés déjà importés (RELEVE-Q1), dite après l'import : le relevé en base tel qu'il est
      // devenu. Un fichier sans ses deux soldes a sa phrase des soldes ; sans aucune ligne de solde, l'aperçu l'a dit.
      const suite = controle ? phraseDeLaSuiteDuFichier(controlesDuCompte, [...lignesDuCompte, ...aInserer], controleDuFichier(nomDuCsv, controle))
        // Deux soldes datés à venir, écartés du contrôle : le fichier les a, l'aperçu a dit pourquoi rien ne se contrôle (jour-12#1).
        : soldes.length > 0 && !interpretation.soldesAuJour.sansControle ? phraseDeLaSuiteDuFichier(controlesDuCompte, lignesDuCompte, null) : null
      // Un écart que font les opérations datées à venir, écartées du relevé et du contrôle, se dit pour ce qu'il est, avec son
      // remède (IMPORT-FUTUR-Q1 (A)) : sinon l'alerte le lirait « il manque probablement des opérations dans le fichier ».
      const aVenirDit = phraseDuControleSansLesDatesAVenir(interpretation)
      const alerte = (controle && !controle.coherent
        ? `\n\n${phraseDuReleveQuiNeBouclePas(controle)}${aVenirDit ? `\n\n${aVenirDit}` : ''}`
        : '') + (controleRefuse ? controleNonGarde(controleRefuse) : '')
      const ignoresDites = phraseDesIgnores(aInserer, regles)
      const finDite = finNonPosee === null ? '' : `\n\nLa fin de l’identifiant de ce relevé OFX n’a pas pu être retenue sur son compte `
        + `(${finNonPosee}) : le prochain relevé OFX de ce compte ne s’y confrontera pas.`
      if (doublons > 0 || deLaJonction > 0 || jumeauxDits || phraseEcartees || soldes.length > 0 || phraseSoldes || figees > 0 || alerte || ignoresDites || suite || finDite) {
        window.alert(messages.join(', ') + '.' + (figees > 0 && frontiere ? `\n\n${phraseLignesFigees(figees, frontiere, false)}` : '')
          + (phraseSoldes ? `\n\n${phraseSoldes}` : '') + alerte + (suite ? `\n\n${suite}` : '') + ignoresDites + finDite)
      }
    } catch (err) {
      if (estUneCoupureDuReseau(err)) {
        setError(IMPORT_PEUT_ETRE_FAIT)
        onImported()
      } else setError(messageErreur(err, "L'import a échoué."))
    } finally {
      importEnCours.current = false
      setImporting(false)
    }
  }

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3 style={{ marginTop: 0 }}>Importer un relevé bancaire</h3>
      {lectureEnCours && (
        <p className="muted">
          Le relevé du dossier est en cours de lecture : l'import attend la fin de la lecture, pour ne pas importer deux
          fois un mouvement déjà au relevé, ni passer à côté d'une règle « toujours ignorer ».
        </p>
      )}
      {lectureIncomplete && (
        <p className="error-text">
          Import suspendu : une lecture est incomplète ({lectureIncomplete}). Le dédoublonnage ne
          verrait qu'une partie des mouvements déjà en base, et un mouvement importé une seconde fois
          ne pourrait plus être retiré. Rechargez la page.
        </p>
      )}

      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        <button type="button" className={`btn btn-sm ${source === 'csv' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setSource('csv')}>CSV, OFX, QIF</button>
        <button type="button" className={`btn btn-sm ${source === 'pdf' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setSource('pdf')}>PDF</button>
      </div>

      <BandeauLecturePartielle
        quoi="Les relevés déjà classés dans Documents"
        accord="lus"
        motif={motifReleves}
        consequence="Un relevé peut donc manquer à la liste ci-dessous sans être absent de Documents : s’il n’y apparaît pas, déposez le fichier directement."
      />

      {/* Le compte du relevé (MCB2) : offert dès deux comptes, sans aucun choix par défaut ; un seul, il est pris sans rien
          demander. */}
      {lectureDesComptes.etat === 'lus' && lectureDesComptes.comptes.length > 1 && (
        <div className="field">
          <label htmlFor="compteDuReleve">Compte bancaire dont ce relevé est l’extrait</label>
          <select
            id="compteDuReleve"
            value={compteImport.cas === 'compte' ? compteImport.compte.id : ''}
            onChange={(e) => setCompteChoisi(e.target.value === '' ? null : e.target.value)}
          >
            <option value="">À choisir</option>
            {lectureDesComptes.comptes.map((c) => (
              <option key={c.id} value={c.id}>{c.principal ? `${c.libelle} (compte principal)` : c.libelle}</option>
            ))}
          </select>
        </div>
      )}
      {refusCompte && (rows || pdfRows) && <p className="error-text">{refusCompte}</p>}

      {source === 'csv' && (
        <>
          {documentsReleveCsv.length > 0 && (
            <div className="field">
              <label>Déjà dans Documents</label>
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {documentsReleveCsv.map((d) => (
                  <li className="nom-fichier" key={d.id} style={{ marginBottom: 4 }}>
                    {d.nom_fichier}{' '}
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => utiliserDocumentCsv(d)}>
                      Utiliser ce relevé
                    </button>
                  </li>
                ))}
              </ul>
              <p className="muted" style={{ marginTop: 6 }}>— ou déposez un nouveau fichier :</p>
            </div>
          )}
          <div className="field">
            <input type="file" accept=".csv,text/csv,.ofx,.qif" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f, f.name) }} />
            <p className="muted" style={{ marginTop: 6 }}>
              {typo('Un relevé exporté par la banque en CSV, en OFX (« Money ») ou en QIF (« Quicken ») : le format se reconnaît au '
                + 'contenu du fichier. L’OFX et le QIF se lisent sans réglage de colonnes — un recours quand le CSV se lit mal.')}
            </p>
          </div>
        </>
      )}

      {source === 'csv' && rows && ofxQif && (
        <>
          <p className="muted" style={{ marginTop: -4 }}>
            {`Fichier lu : ${NOM_DU_FORMAT[ofxQif.format]}. Un format normalisé : la date, le libellé et le montant signé de chaque `
              + 'opération se lisent sans réglage de colonnes.'}
            {encodage === 'windows-1252' && ' Fichier lu en windows-1252.'}
            {encodage !== null && UTF16_ANNONCE[encodage] && ` ${UTF16_ANNONCE[encodage]}`}
          </p>
          {phraseDuSoldeAnnonce(ofxQif.soldeAnnonce) && <p className="muted">{phraseDuSoldeAnnonce(ofxQif.soldeAnnonce)}</p>}
          {/* Un solde comptable daté après aujourd'hui : ramené au jour de l'import, comme celui d'un CSV (IMPORT-FUTUR-Q3 (A)). */}
          {ofxAuJour !== null && phraseDuSoldeDeLOfxAuJourDeLImport(ofxAuJour) !== null && (
            <p style={AVERTISSEMENT} data-testid="solde-au-jour-de-l-import">{phraseDuSoldeDeLOfxAuJourDeLImport(ofxAuJour)}</p>
          )}
          {ouvertureOfxDite !== null && phraseDeLOuverture(ouvertureOfxDite) !== null && (
            <p style={ouvertureOfxDite.etat === 'par_l_enchainement' && ouvertureOfxDite.controle.coherent ? undefined : AVERTISSEMENT}
              className={ouvertureOfxDite.etat === 'par_l_enchainement' && ouvertureOfxDite.controle.coherent ? 'muted' : undefined}>
              {phraseDeLOuverture(ouvertureOfxDite)}
            </p>
          )}
          {/* OFXV-Q1 (A) : les opérations du jour de jonction, que le relevé précédent compte déjà, ne s'importent pas, dit avant le
              clic — même sous un autre refus (tout le fichier écarté le dirait sinon « aucune ligne exploitable » sans raison). */}
          {interpretation !== null && phraseDesOperationsDeLaJonction(interpretation.operations, ouvertureOfx) !== null && (
            <p className="muted">{phraseDesOperationsDeLaJonction(interpretation.operations, ouvertureOfx)}</p>
          )}
          {phraseDuJourOuvert !== null && <p style={AVERTISSEMENT} data-jour-laisse-ouvert>{phraseDuJourOuvert}</p>}
          {joursSansReleveDuFichier !== null && (
            <p style={AVERTISSEMENT} data-jours-sans-releve>{phraseDesJoursSansReleve(joursSansReleveDuFichier)}</p>
          )}
          {ouvertureOfxDite?.etat === 'a_demander' && cleDeLOuverture !== null && (
            <QuestionDeLOuvertureDeLOfx jour={ouvertureOfxDite.jour} raison={ouvertureOfxDite.raison} reponse={reponseOuverture}
              onRepondre={(reponse) => setReponseDeLOuverture({ cle: cleDeLOuverture, reponse })} />
          )}
          {/* Ce que donne le solde saisi, avant le clic : une faute de frappe ne s'importe pas en relevé qui ne boucle pas sans être dite. */}
          {ofxAControler !== null && phraseDuSoldeSaisi(ouvertureOfxDite, ofxAControler, reponseOuverture) !== null && (
            <p style={controleOfx?.controle.coherent ? undefined : AVERTISSEMENT} className={controleOfx?.controle.coherent ? 'muted' : undefined}>
              {phraseDuSoldeSaisi(ouvertureOfxDite, ofxAControler, reponseOuverture)}
            </p>
          )}
          {ofxQif.doutes.map((d) => <p key={d} style={AVERTISSEMENT}>{d}</p>)}
          {phraseDesSensDouteux(ofxQif.sensDouteux) && <p style={AVERTISSEMENT}>{phraseDesSensDouteux(ofxQif.sensDouteux)}</p>}
        </>
      )}

      {source === 'csv' && rows && !ofxQif && (
        <>
          <p className="muted" style={{ marginTop: -4 }}>
            Colonnes reconnues automatiquement à partir du fichier — vérifiez l'aperçu ci-dessous et corrigez si besoin.
            {encodage === 'windows-1252' && ' Fichier lu en windows-1252 (ses octets ne sont pas de l’UTF-8 : l’encodage des logiciels français sous Windows).'}
            {encodage !== null && UTF16_ANNONCE[encodage] && ` ${UTF16_ANNONCE[encodage]}`}
          </p>
          {doute && <p style={AVERTISSEMENT}>{doute}</p>}
          <div className="field">
            <label>
              <input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} style={{ marginRight: 6 }} />
              La première ligne est un en-tête
            </label>
          </div>

          <div className="table-scroll" style={{ marginBottom: 14, border: '1px solid var(--color-border)', borderRadius: 8 }}>
            <table>
              <tbody>
                {rows.slice(0, 4).map((r, i) => (
                  // Les cellules du fichier telles quelles, sur une ligne : « 1 250,40 », écrit par la banque avec une espace
                  // ordinaire, se coupait en « 1 » et « 250,40 » à 390 px ; le tableau défile plutôt (28/11/2026).
                  <tr key={i}>{r.map((cell, j) => <td key={j} style={{ whiteSpace: 'nowrap' }}>{cell}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="colDate">Colonne Date</label>
              <select id="colDate" value={colDate} onChange={(e) => setColDate(+e.target.value)}>
                {Array.from({ length: nbColonnes }).map((_, i) => <option key={i} value={i}>{nomDeColonne(i)}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="colLibelle">Colonne Libellé</label>
              <select id="colLibelle" value={colLibelle} onChange={(e) => setColLibelle(+e.target.value)}>
                {Array.from({ length: nbColonnes }).map((_, i) => <option key={i} value={i}>{nomDeColonne(i)}</option>)}
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="mode">Format du montant</label>
            <select id="mode" value={mode} onChange={(e) => setMode(e.target.value as 'signe' | 'debit_credit')}>
              <option value="signe">Une colonne (montant signé, négatif si débit)</option>
              <option value="debit_credit">Deux colonnes (Débit / Crédit séparées)</option>
            </select>
          </div>

          {mode === 'signe' ? (
            <div className="field">
              <label htmlFor="colMontant">Colonne Montant</label>
              <select id="colMontant" value={colMontant} onChange={(e) => setColMontant(+e.target.value)}>
                {Array.from({ length: nbColonnes }).map((_, i) => <option key={i} value={i}>{nomDeColonne(i)}</option>)}
              </select>
            </div>
          ) : (
            <div className="field-row">
              <div className="field">
                <label htmlFor="colDebit">Colonne Débit</label>
                <select id="colDebit" value={colDebit} onChange={(e) => setColDebit(+e.target.value)}>
                  {Array.from({ length: nbColonnes }).map((_, i) => <option key={i} value={i}>{nomDeColonne(i)}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="colCredit">Colonne Crédit</label>
                <select id="colCredit" value={colCredit} onChange={(e) => setColCredit(+e.target.value)}>
                  {Array.from({ length: nbColonnes }).map((_, i) => <option key={i} value={i}>{nomDeColonne(i)}</option>)}
                </select>
              </div>
            </div>
          )}

          <div className="field">
            <label htmlFor="colSolde">Colonne du solde courant (jamais importée comme montant)</label>
            <select id="colSolde" value={colSolde ?? ''} onChange={(e) => setColSolde(e.target.value === '' ? null : +e.target.value)}>
              <option value="">Aucune</option>
              {Array.from({ length: nbColonnes }).map((_, i) => <option key={i} value={i}>{nomDeColonne(i)}</option>)}
            </select>
          </div>
          {DATE_DE_VALEUR_PREVUE && (
            <div className="field">
              <label htmlFor="colDateValeur">Colonne de la date de valeur (facultative, gardée avec le mouvement)</label>
              <select id="colDateValeur" value={colDateValeur ?? ''} onChange={(e) => setColDateValeur(e.target.value === '' ? null : +e.target.value)}>
                <option value="">Aucune</option>
                {Array.from({ length: nbColonnes }).map((_, i) => <option key={i} value={i}>{nomDeColonne(i)}</option>)}
              </select>
            </div>
          )}
        </>
      )}

      {source === 'csv' && rows && (
        <>
          {interpretation && (
            <ApercuInterprete
              interpretation={interpretation}
              jour={jourDeParis}
              phraseSoldes={[phraseDesSoldesDuControle(interpretation), phraseDuSoldeCourant(interpretation.soldeCourant)]
                .filter((p): p is string => p !== null).join(' ') || null}
              doute={[douteDuSens(reglage, interpretation.operations), douteDeLaDerniereLigne(dataRows, reglage, interpretation, finSansRetour && !ofxQif)]
                .filter((d): d is string => d !== null).join(' ') || null}
              recouvrement={phraseDesRecouvrements(recouvrementsCsv, JUMEAUX_A_L_IMPORT_PREVUS)}
              suite={suiteCsv}
              retirees={retirees}
              enteteReconnu={ligneEnTete !== null}
              onDecider={decider}
            />
          )}
          {!refusReglage && partageCsv && <JumeauxDuFichier jumeaux={partageCsv.jumeaux} onBasculer={basculerUnJumeau} />}
          {!refusReglage && dansUnReleveControleCsv && <p style={AVERTISSEMENT} data-dans-un-releve-controle>{dansUnReleveControleCsv}</p>}
          {/* Un CSV (l'OFX et le QIF le disent plus haut, l'OFX avec le jour qu'il laisse ouvert). */}
          {ofxQif === null && joursSansReleveDuFichier !== null && (
            <p style={AVERTISSEMENT} data-jours-sans-releve>{phraseDesJoursSansReleve(joursSansReleveDuFichier)}</p>
          )}
          {refusReglage && <p className="error-text">{refusReglage}</p>}
          {!refusReglage && refusPartCsv && <p className="error-text">{refusPartCsv}</p>}
          {!refusReglage && partCsv && phraseDeLaPart(partCsv, frontiere) && <p className="muted">{phraseDeLaPart(partCsv, frontiere)}</p>}
          {questionCsv !== null && jourDeLaQuestion(questionCsv) !== null && (
            <QuestionDeLaConvention jour={jourDeLaQuestion(questionCsv) as string} nom="convention-du-solde-csv" reponse={reponseDuFichier(questionCsv)}
              onRepondre={(reponse) => setReponseDeLaConvention({ cle: questionCsv.cle, reponse })} />
          )}
          {refusConventionCsv && <p className="error-text">{refusConventionCsv}</p>}
          {refusOuvertureOfx && <p className="error-text">{refusOuvertureOfx}</p>}
          {refusDuFichierCsv && <p className="error-text">{refusDuFichierCsv}</p>}

          <button className="btn btn-primary" onClick={handleImport} disabled={importing || lectureIncomplete !== null || lectureEnCours || refusReglage !== null || refusPartCsv !== null || refusCompte !== null || refusConventionCsv !== null || refusOuvertureOfx !== null || refusDuFichierCsv !== null}>
            {importing ? 'Import…' : libelleDuBoutonDImport(partCsv)}
          </button>
        </>
      )}

      {source === 'pdf' && (
        <>
          {documentsRelevePdf.length > 0 && (
            <div className="field">
              <label>Déjà dans Documents</label>
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {documentsRelevePdf.map((d) => (
                  <li className="nom-fichier" key={d.id} style={{ marginBottom: 4 }}>
                    {d.nom_fichier}{' '}
                    <button type="button" className="btn btn-outline btn-sm" disabled={pdfExtracting} onClick={() => utiliserDocument(d)}>
                      Utiliser ce relevé
                    </button>
                  </li>
                ))}
              </ul>
              <p className="muted" style={{ marginTop: 6 }}>— ou déposez un nouveau fichier :</p>
            </div>
          )}
          <div className="field">
            <input type="file" accept=".pdf,application/pdf" onChange={(e) => { const f = e.target.files?.[0]; if (f) handlePdfBlob(f, f.name) }} />
          </div>
          <p className="muted" style={{ marginTop: -8 }}>
            Une ligne par opération détectée automatiquement (date + montant) — vérifiez et corrigez le tableau avant d'importer, l'extraction PDF est moins fiable qu'un CSV.
          </p>

          {pdfExtracting && <p className="muted">Lecture du PDF…</p>}

          {pdfRows && (
            <>
              <div className="field">
                <label htmlFor="pdfFormat">Format du montant</label>
                <select id="pdfFormat" value={pdfFormat} onChange={(e) => changerFormatPdf(e.target.value as FormatMontant)}>
                  <option value="signe">Une colonne (montant signé, négatif si débit)</option>
                  <option value="debit_credit">Deux colonnes (Débit / Crédit séparées)</option>
                </select>
              </div>
              {pdfFormat === 'debit_credit' && (
                <p className="muted" style={{ marginTop: -8 }}>
                  {pdfRows.every((r) => r.montant <= 0)
                    ? "Une seule colonne de montants trouvée sur ce relevé : impossible de dire laquelle, tout est passé en débit. Corrigez les crédits ci-dessous."
                    : "Le débit et le crédit sont reconnus à la position du montant sur la ligne. Vérifiez quand même quelques lignes."}
                </p>
              )}
              <p className="muted" style={{ marginTop: pdfFormat === 'debit_credit' ? 0 : -8 }}>
                Cochez « Solde » sur les deux lignes qui portent le solde d'ouverture et le solde de
                clôture : elles ne seront pas importées comme des mouvements, et serviront à vérifier
                que le relevé boucle. Les lignes qui ont la forme d'un solde (« SOLDE AU 31/03/2025 »,
                « Nouveau solde ») sont déjà cochées, comme celles qui disent « solde » sans en avoir la forme,
                nommées ci-dessous — la banque écrit parfois le numéro de compte à la place du mot, d'où la case.
                {(() => {
                  const coches = pdfRows.filter((r) => r.estSolde).length
                  if (coches === 2) return ' ✓ Deux soldes désignés : le relevé sera vérifié.'
                  if (coches === 0) return ' Aucun solde désigné pour l’instant : le relevé sera importé sans vérification.'
                  return ` ${accorderLeGroupe(coches, 'solde[s] désigné[s]')} : il en faut exactement deux (ouverture et clôture) pour que la vérification soit possible.`
                })()}
              </p>
              {pdfRows.some((r) => r.soldeATrancher) && (
                <p style={AVERTISSEMENT}>
                  {'Cochées « solde » d’office parce que leur libellé dit « solde » sans en avoir la forme — décochez celles qui sont '
                    + 'des opérations : ' + pdfRows.filter((r) => r.soldeATrancher)
                    .map((r) => `${formatDate(r.date)} — « ${r.libelle} » — ${formatMoney(r.montant)}${r.estSolde ? '' : ' (décochée : importée)'}`)
                    .join(' ; ') + '.'}
                </p>
              )}
              {phraseDesMontantsIllisiblesDuPdf(pdfRows) && <p style={AVERTISSEMENT} data-montants-illisibles>{phraseDesMontantsIllisiblesDuPdf(pdfRows)}</p>}
              {recouvrementsPdf.length > 0 && <p style={AVERTISSEMENT}>{phraseDesRecouvrements(recouvrementsPdf, JUMEAUX_A_L_IMPORT_PREVUS)}</p>}
              {partagePdf && <JumeauxDuFichier jumeaux={partagePdf.jumeaux} onBasculer={basculerUnJumeau} />}
              {dansUnReleveControlePdf && <p style={AVERTISSEMENT} data-dans-un-releve-controle>{dansUnReleveControlePdf}</p>}
              {/* Repliée en fiches sous 860 pixels de cadre (08/10/2026) : le libellé (180 pixels au moins), le montant et « Retirer »
                  passaient derrière un défilement latéral, et la ligne qu'on corrige n'était jamais entière à l'écran — sur téléphone,
                  et volet de droite ouvert dans le panneau central. Le cadre a déjà son trait : les fiches gardent le jeu de 12 pixels
                  autour d'elles (`table-empilable-en-carte`). */}
              <div className="table-scroll tableau-adaptable" style={{ marginBottom: 14, border: '1px solid var(--color-border)', borderRadius: 8 }}>
                <table className="table-empilable table-empilable-en-carte">
                  <thead><tr><th>Solde</th><th>Date</th><th>Libellé</th><th>Montant</th><th></th></tr></thead>
                  <tbody>
                    {pdfRows.map((r, i) => (
                      <tr key={i} style={r.estSolde ? { opacity: 0.6 } : undefined}>
                        <td data-libelle="Solde" style={{ textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={!!r.estSolde}
                            aria-label={`Ligne ${i + 1} : solde plutôt qu'opération`}
                            onChange={(e) => updatePdfRow(i, { estSolde: e.target.checked })}
                          />
                        </td>
                        <td data-libelle="Date"><input type="date" value={r.date} onChange={(e) => updatePdfRow(i, { date: e.target.value })} style={{ width: 135 }} /></td>
                        <td data-libelle="Libellé"><input value={r.libelle} onChange={(e) => updatePdfRow(i, { libelle: e.target.value })} style={{ width: '100%', minWidth: 180 }} /></td>
                        <td data-libelle="Montant"><ChampNombre aria-label={`Ligne ${i + 1} : montant`} regles={MONTANT_SIGNE} value={r.montantTape ?? (r.montantIllisible ? '' : montantPourLaCorrection(r.montant))} onChange={(e) => updatePdfRow(i, montantCorrige(e.target.value))} style={{ width: 95 }} /></td>
                        <td className="td-boutons"><button type="button" className="btn btn-outline btn-sm" onClick={() => removePdfRow(i)}>Retirer</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {phraseAVenirPdf && <p style={AVERTISSEMENT}>{phraseAVenirPdf}</p>}
              {joursSansReleveDuPdf !== null && (
                <p style={AVERTISSEMENT} data-jours-sans-releve>{phraseDesJoursSansReleve(joursSansReleveDuPdf)}</p>
              )}
              {controleAVenirPdf && <p style={AVERTISSEMENT}>{controleAVenirPdf}</p>}
              {soldeAuJourPdf && <p style={AVERTISSEMENT} data-testid="solde-au-jour-de-l-import">{soldeAuJourPdf}</p>}
              {refusDesMontantsPdf && <p className="error-text">{refusDesMontantsPdf}</p>}
              {refusPartPdf && (lecturePdf?.operations.length ?? 0) > 0 && <p className="error-text">{refusPartPdf}</p>}
              {partPdf && phraseDeLaPart(partPdf, frontiere) && <p className="muted">{phraseDeLaPart(partPdf, frontiere)}</p>}
              {questionPdf !== null && jourDeLaQuestion(questionPdf) !== null && (
                <QuestionDeLaConvention jour={jourDeLaQuestion(questionPdf) as string} nom="convention-du-solde-pdf" reponse={reponseDuFichier(questionPdf)}
                  onRepondre={(reponse) => setReponseDeLaConvention({ cle: questionPdf.cle, reponse })} />
              )}
              {refusConventionPdf && <p className="error-text">{refusConventionPdf}</p>}
              {refusDuFichierPdf && <p className="error-text">{refusDuFichierPdf}</p>}
              <button
                className="btn btn-primary"
                onClick={handleImportPdfRows}
                disabled={importing || lectureIncomplete !== null || lectureEnCours || refusCompte !== null || refusDesMontantsPdf !== null || refusPartPdf !== null || refusConventionPdf !== null || refusDuFichierPdf !== null}
              >
                {importing ? 'Import…' : libelleDuBoutonDImport(partPdf)}
              </button>
            </>
          )}
        </>
      )}

      {error && <p className="error-text" style={{ marginTop: 12 }}>{error}</p>}
    </div>
  )
}
