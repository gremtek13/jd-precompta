import AvisDuModuleFerme from '../../components/AvisDuModuleFerme'
import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useBanquesDuDossier } from '../../lib/useBanquesDuDossier'
import { COMPTES_BANCAIRES_PREVUS } from '../../lib/comptesBancaires'
import { carteDeLEclatement, type LectureDuReleveDeLOuverture } from '../../lib/ouvertureEclatee'
import { lireLOuvertureEclatee } from '../../lib/ouvertureEclateeLecture'
import { estUneLigneDuSoldeDOuverture } from '../../lib/soldeDOuvertureDesExports'
import { lireLesRelevesDesSoldesDOuverture } from '../../lib/soldeDOuvertureLecture'
import {
  refusDuPassageEnEngagement, reprisesRetiennentLaTresoreriePrevues, type LectureDesReprisesDuModele,
} from '../../lib/reprisesRetiennentLaTresorerie'
import { lireLesReprisesDuModele } from '../../lib/reprisesRetiennentLaTresorerieLecture'
import OuvertureEclateeCarte from './OuvertureEclateeCarte'
import { RENDU_DES_BANQUES_AU_FEC, rendreLesBanquesAuFec } from '../../lib/banquesAuFec'
import { modeleDuMouvement, planDuMouvement, refusDesBanquesDesPaiements } from '../../lib/banqueDuMouvement'
import PaquetDArchiveBouton from './PaquetDArchiveBouton'
import { FecAvecSaDescriptionBouton } from './FecAvecSaDescriptionBouton'
import ExportVersUnLogiciel from './ExportVersUnLogiciel'
import { exerciceCivil } from '../../lib/exportParPeriode'
import { EXPORT_VERS_UN_LOGICIEL_OFFERT } from '../../lib/profilsDExport'
import { INVENTAIRE_DU_PAQUET_SANS_OBJET, piecesCiteesParLExercice, piecesSansEmpreinte, type PisteDuPaquet } from '../../lib/paquetDArchive'
import { supabase } from '../../lib/supabase'
import { retenirLaVersionLue } from '../../lib/versionLue'
import { LIGNE_ECRITE_ET_SA_VERSION, colonnesRetenues, versionRendue } from '../../lib/versionTenueParLaBase'
import { anneeDe, formatDate, formatMoney } from '../../lib/format'
import {
  SUGGESTIONS_COMPTE_PAR_CODE, analyserEcritures, attendSonPaiement, ecrituresAGenerer, ecrituresSansObjet, lignesOuvertes, lignesPourPiece, piecesAComptabiliser, refusDeLaPartPersonnelle,
  MOTS_DES_ECRITURES_DESEQUILIBREES, bilanDeLaGeneration, phraseDesBanquesInconnues, phraseDesPartsRetenues, phraseDesPiecesEnAttenteDePaiement, remedeDuDesequilibre, soldeCompte,
} from '../../lib/ecritures'
import type { EcritureSansObjet, MotifSansObjet, SuiteDansUnExerciceValide } from '../../lib/ecritures'
import { comptesDuDirigeant, EXPLICATIONS_MODE, LIBELLES_MODE, type ModeleComptable } from '../../lib/engagement'
import { LIBELLE_MOTIF_TVA, categoriesSansCompte as calculerCategoriesSansCompte, piecesSansTva as calculerPiecesSansTva, piecesTvaImpossible, piecesValideesSansCategorie } from '../../lib/controles'
import {
  CHAMPS_BNC_NON_EXPORTES, LIBELLES_JOURNAUX, formaterFec, nomFichierFec, sirenDuFec, numeroterFec, numerotationValidee, telechargerTexte, type ChampsBncDuFec,
  type NumerotationFec,
} from '../../lib/fec'
import { CHAMPS_BNC_EXPORTES } from '../../lib/champsBncDuFec'
import { lireLesChampsBnc, type LectureDesChampsBnc } from '../../lib/champsBncLecture'
import { etatsDesLettragesManuels, lettrages, lettragesDesFactures, phraseDuLettrage, piecesLettreesALaMain, type LettrageDeLigne } from '../../lib/lettrage'
import { estFigee } from '../../lib/validationExercice'
import { refusDeLaNoteRembourseeAvecSaPart } from '../../lib/noteDeFraisEnTresorerie'
import { lireTout } from '../../lib/lectureComplete'
import {
  ECRITURES_DE_LA_PIECE_CHANGEES, PIECES_PAR_PAQUET, enPaquets, memesLignes, phraseDeLaRelectureIncomplete,
  phraseDesPiecesEcritesDepuisLaLecture, piecesEcritesDepuisLaLecture,
} from '../../lib/relectureAvantDEcrire'
import { lireLesSoldesReportes } from '../../lib/soldesReportesLecture'
import { absenceFec, genererPisteAuditCsv, nomFichierPisteAudit, pisteAudit, rupturesPisteAudit, type RuptureAudit } from '../../lib/pisteAudit'
import { anneesDesRattachements, paiementsDesPieces, rattachements } from '../../lib/rattachement'
import { partsEncaissees } from '../../lib/encaissementsFactures'
import {
  ecritureDuMouvement, idsMouvementsJustifiesParLeReleve, mouvementsAffectes, mouvementsAffectesDesynchronises, refusAffectation,
  type MouvementAffecte,
} from '../../lib/affectationBanque'
import type {
  ANouveau, Categorie, CompteNotesDeFrais, DeclarationTva, EcritureBrouillon, Immobilisation, LettrageManuel, LigneBancaire, ModeComptable,
  NatureImmobilisation, Piece, ReglementGroupe, SoldeReporte, VehiculeDossier, VentilationBancaire,
  PeriodiciteTva,
} from '../../lib/types'
import { etatDeLOuverture, ouvertureDeLExercice, type EtatDeLOuverture } from '../../lib/reportDesSoldes'
import { acquisitionsDesBiens } from '../../lib/amortissements'
import { ecritureDeLaVentilation, mouvementsVentilesDesynchronises, partsAReecrire, refusVentilation } from '../../lib/ventilationBanque'
import { ecritureDuCompteDeBilan, mouvementsSurUnCompteDeBilanDesynchronises, refusCompteDeBilanDuMouvement } from '../../lib/compteDeBilan'
import { avisDuCompteHorsDuPlan } from '../../lib/compteAuPlanGeneral'
import {
  ARRONDI_MAXIMAL, arrondiDeLaLiquidation, ecritureDeLaLiquidation, ecritureDuPaiementTva, liquidationsDesynchronisees,
  paiementsTvaDesynchronises, refusPaiementTva,
} from '../../lib/liquidationTva'
import { libellePeriode } from '../../lib/declarationTva'
import { libelleTaux } from '../../lib/tvaDuReleve'
import { compteDuDirigeant } from '../../lib/virementPersonnel'
import BrouillonBanner from '../../components/BrouillonBanner'
import BarreRecherche from '../../components/BarreRecherche'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import { correspondALaRecherche } from '../../lib/recherche'
import { EnTeteTriable, SelecteurDeTri } from '../../components/EnTeteTriable'
import { trierLignes, type ColonneTriable } from '../../lib/triDesTableaux'
import { useTriDuTableau } from '../../lib/useTriDuTableau'
import { useTranchesDuTableau } from '../../lib/useTranchesDuTableau'
import SuiteDuTableau from '../../components/SuiteDuTableau'
import { useAnnee } from '../../context/AnneeContext'
import { useExercicesValides } from '../../context/ExercicesValidesContext'
import { useAuth } from '../../context/AuthContext'
import { messageErreur } from '../../lib/messageErreur'
import { phraseDuRefusALaGeneration, phraseDuRefusALaRegeneration } from '../../lib/refusDeLaBanquePropre'
import { estUneCoupureDuReseau, gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { CATEGORIE_NON_MODIFIEE, categorieCommuneNonReglable, categorieReglableIci } from '../../lib/categoriesCommunes'
import { CLASSES_DES_CATEGORIES_COMMUNES_PREVUES, CLASSES_DES_CATEGORIES_PREVUES, refusDuCompteDUneCategorie } from '../../lib/categoriesDuDossier'
import {
  etatsDesVentesFacturees, ligneDUneVenteFacturee, mouvementsClassesParEncaissements,
} from '../../lib/ecrituresVentesFactureesEcran'
import { lireLesSourcesDesEcrituresDeVente, type LectureSourcesDesEcrituresDeVente } from '../../lib/ecrituresVentesFactureesLecture'
import { lireLaCaisse, type LectureDeLaCaisse } from '../../lib/caisseLecture'
import { paiementsParLaCaisseDuDossier } from '../../lib/paiementParLaCaisse'
import {
  motifDesOperationsDeCaisse, OPERATIONS_DE_CAISSE_ABSENTES, operationsDeCaisseDuDossier, operationsPourLesControles,
} from '../../lib/controlesDeLaCaisse'
import { rattachementDesVentes, type VentesFactureesDesExports } from '../../lib/ventesFactureesDesExports'
import { lireLesJustificatifsDesVentes } from '../../lib/justificatifsDesVentesLecture'
import { CONTROLES_ASSURANCE_MALADIE_PREVUS, citationsDeLaPiste, citerLesPaiementsDansLaPiste, controlesOfferts } from '../../lib/controlesAssuranceMaladie'
import { lireLesPaiementsAssuranceMaladie } from '../../lib/paiementsAssuranceMaladieLecture'
import { useModulesOuverts } from '../../context/ModulesOuverts'
import { estOuvert } from '../../lib/modulesDuCabinet'
import VentesFactureesEcritures from './VentesFactureesEcritures'
import EcrituresLibresSection from './EcrituresLibresSection'
import { lireLesEcrituresLibres } from '../../lib/ecrituresLibresLecture'
import { ecrituresLibresPourLesMoteurs, motifDesEcrituresLibres, piecesCiteesParDesEcrituresLibres, type LectureDesEcrituresLibres } from '../../lib/ecrituresLibresVue'
import { ECRITURES_LIBRES_PREVUES } from '../../lib/ecritureLibre'
import {
  AUCUNE_PIECE_CITEE, exemplairesDesSources, facturesSourcesDe, horsDesExemplairesDesSources, marquerLesPiecesCitees,
  type FacturesSources,
} from '../../lib/facturesSources'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { useRegleDuTiersDesPieces } from '../../lib/regleDuTiersDesPiecesLecture'
import { LIBELLES_A_REGENERER_EN_SANTE_PREVUS, libellesARegenererEnSante, PHRASE_DU_LIBELLE_D_HIER } from '../../lib/libellesARegenererEnSante'
import { phraseDuTiersNonLu, pieceAuxEcritures, piecesAuxEcritures } from '../../lib/tiersDesPiecesEnSante'
import { typo } from '../../lib/typographie'
import { accorder, forme } from '../../lib/pluriel'
import { PAIEMENT_DE_LA_DETTE_REPRISE_PREVU, phraseDuPaiementRetireAvecLeBienRepris } from '../../lib/paiementDeLaDetteReprise'
import { MOTIF_DES_PARTS_PERSONNELLES, PARTS_PERSONNELLES_ABSENTES, partsPersonnellesPourLesMoteurs } from '../../lib/partsPersonnellesDesMoteurs'
import { lignesRegroupees, regroupementDuJournal, type EnTeteDEcriture, type RegroupementDesEcritures } from '../../lib/regroupementDesEcritures'

// Dite à côté du bouton « Générer » quand il est grisé parce que tout est écrit.
const RAISON_RIEN_A_GENERER = 'Aucune pièce validée n’attend d’écriture : tout ce que vous avez validé est déjà écrit.'

// Aucune facture source : celles d'un dossier qui n'a pas basculé (étape VF6a). La base refuse qu'une facture y soit source
// de sa vente (`fixer_source_de_la_vente`), et qu'un dossier qui en porte une revienne en arrière
// (`garder_ventes_par_les_factures`) : le vide est ici un fait, pas un défaut.
const AUCUNE_FACTURE_SOURCE: FacturesSources = new Set()

// Aucune vente facturée : un dossier qui n'a pas basculé (la base refuse d'en écrire), ou dont les ventes ne sont pas lues —
// alors le FEC et la piste d'audit ne s'exportent pas, et le lettrage du journal ne porte que celui des pièces.
const SANS_VENTE_FACTUREE: VentesFactureesDesExports = { ecritures: [], factures: [], encaissements: [] }

// Ce qui a changé sur la pièce, et ce que le cabinet doit faire — jamais corrigé d'office :
// retirer une écriture est un arbitrage comptable, et les trois derniers motifs se réparent en
// AMONT (sur la pièce), après quoi « Régénérer » reprend la bonne écriture.
const LIBELLE_MOTIF_SANS_OBJET: Record<MotifSansObjet, string> = {
  exemplaire_d_une_facture_source: 'Désignée exemplaire d’une facture source de sa vente : la facture compte la vente',
  bien_sans_nature: "Enregistrée en immobilisation, sans nature : son compte d'immobilisation n'est pas connu",
  bien_repris: "Bien acquis avant l'ouverture du dossier : la balance reprise porte déjà sa valeur",
  sans_categorie: 'La catégorie a été retirée',
  categorie_sans_compte: "La catégorie n'a plus de compte comptable",
  sans_montant: 'Le montant TTC a été effacé',
}

const ACTION_MOTIF_SANS_OBJET: Record<MotifSansObjet, string> = {
  exemplaire_d_une_facture_source: "Le FEC, la balance et le bilan comptent la vente deux fois : par cette écriture, et par celles de sa facture (section « Ventes facturées »). « Régénérer » n'y réécrirait rien — la pièce ne s'écrit plus : retirer l'écriture ci-contre.",
  bien_sans_nature: "Le FEC et la balance la portent en charge, alors que le bien s'amortit. Choisir sa nature dans l'onglet Immobilisations, puis régénérer : l'écriture passe sur le compte du bien. Ou retirer l'écriture ci-contre — ou l'immobilisation, si c'en est une par erreur.",
  bien_repris: "Le FEC et la balance le comptent une seconde fois — ou en charge, si l'écriture précède son inscription au registre. Retirer l'écriture ci-contre : les à-nouveaux portent son acquisition, et ses dotations s'écrivent à partir de l'ouverture.",
  sans_categorie: "Redonner une catégorie à la pièce depuis Justificatifs, puis régénérer l'écriture.",
  categorie_sans_compte: 'Renseigner le compte de la catégorie ci-dessous, puis régénérer.',
  sans_montant: 'Remettre le montant TTC de la pièce depuis Justificatifs, puis régénérer.',
}

// Palier 5 — brouillon comptable, brique 1 (journal). Génère une proposition d'écriture pour
// chaque pièce validée dont la catégorie a un compte associé — la ligne charge/produit, puis la
// ligne de TVA séparée le cas échéant (brique 3). La contrepartie banque (partie double complète,
// voir lib/ecritures.ts) s'ajoute automatiquement si la pièce est déjà rapprochée d'un mouvement au
// moment de la génération, ou plus tard depuis Banque sinon. L'export FEC (voir lib/fec.ts) permet au
// cabinet de récupérer un fichier directement importable dans son propre logiciel de comptabilité,
// une fois l'année sélectionnée et le brouillon jugé complet.
// Le modèle comptable du dossier (lib/engagement.ts) se règle ICI, là où il sert, et seulement tant que
// le brouillon est vide : il décide des comptes de toutes les écritures, et la base refuse ensuite de
// le changer (déclencheur `verrouiller_modele_comptable`).
// Ce que la génération dit d'une pièce datée d'un exercice validé (lib/ecritures.ts, `ecrituresAGenerer`) : une
// phrase par cas, pour ne rien promettre que le code ne fera pas — seule une part qui attend son paiement s'écrira.
const CE_QUI_S_ECRIT: Record<SuiteDansUnExerciceValide, (frontiere: string) => string> = {
  partielle: (frontiere) => `Seule sa part datée après le ${frontiere}.`,
  a_payer: (frontiere) => `Rien pour l’instant : ce qui reste à payer s’écrira à la date de son paiement, s’il est rapproché après le ${frontiere}.`,
  note_de_frais: () => 'Rien : une note de frais compte à sa date, qui tombe dans un exercice validé.',
  payee: () => 'Rien : elle a été payée dans un exercice validé.',
  facture: () => 'Rien : sa facture tombe dans un exercice validé.',
}

// Ce que l'écran dit de l'ouverture de l'exercice affiché (lib/reportDesSoldes.ts, `etatDeLOuverture`) : d'où elle vient,
// ou pourquoi il n'en a pas encore — décision du cabinet (ligne 34) : tant que l'exercice précédent n'est pas validé, le
// suivant n'a pas d'ouverture, et l'écran le dit. Rien quand il n'y a rien à dire (le premier exercice d'une activité,
// un exercice antérieur à la reprise).
function phraseDeLOuverture(etat: EtatDeLOuverture, annee: number, ouverture: readonly ANouveau[]): string | null {
  const journal = `le FEC et la piste d’audit de ${annee} (journal AN), sans figurer dans le journal ci-dessous`
  switch (etat.type) {
    case 'reprise':
      return `Exercice ouvert par ${ouverture.length} à-nouveau${ouverture.length > 1 ? 'x' : ''} au ${formatDate(etat.date)}, `
        + `repris de ${etat.source} : ils ouvrent ${journal}.`
    case 'report':
      return etat.lignes === 0
        ? `L’exercice ${etat.depuis} validé n’a rien reporté : tous ses comptes de bilan étaient soldés, et le FEC de ${annee} `
          + 's’ouvre sans à-nouveaux.'
        : `Exercice ouvert par ${etat.lignes} solde${etat.lignes > 1 ? 's' : ''} reporté${etat.lignes > 1 ? 's' : ''} de l’exercice `
          + `${etat.depuis} validé, au ${formatDate(`${annee}-01-01`)} : ${etat.lignes > 1 ? 'ils ouvrent' : 'il ouvre'} ${journal}.`
    case 'en-attente':
      return `L’exercice ${annee} n’a pas encore d’ouverture : elle s’écrira à la validation de l’exercice ${etat.exercice} `
        + '(Clôture). Jusque-là, son FEC et sa piste d’audit s’ouvrent sans à-nouveaux, et ses comptes de bilan y partent de zéro.'
    case 'sans-objet':
      return null
  }
}

// Les colonnes triables du brouillon (16/11/2026) : le compte en texte, ses chiffres dans l'ordre des nombres.
const COLONNES_DES_ECRITURES: ColonneTriable<EcritureBrouillon>[] = [
  { cle: 'date', libelle: 'Date', type: 'date', valeur: (e) => e.date },
  { cle: 'compte', libelle: 'Compte', type: 'texte', valeur: (e) => e.compte },
  { cle: 'libelle', libelle: 'Libellé', type: 'texte', valeur: (e) => e.libelle },
  { cle: 'montant', libelle: 'Montant', type: 'montant', valeur: (e) => e.montant },
  { cle: 'sens', libelle: 'Sens', type: 'rang', valeur: (e) => e.sens, ordre: ['debit', 'credit'] },
]

export default function EcrituresTab({
  dossierId, dossierNom, dossierSiret, assujettiTva, periodiciteTva, modele, ventesParLesFactures, onModeleUpdated, versionDuDossier, onDossierARelire, codeNaf,
}: {
  dossierId: string
  dossierNom: string
  dossierSiret: string | null
  assujettiTva: boolean
  // La périodicité de la TVA du dossier, que la lecture de Clôture demande : la contre-passation d'une écriture libre y lit sa 2035
  // (REPBASE2-Q1 (A)). Sans défaut.
  periodiciteTva: PeriodiciteTva
  modele: ModeleComptable
  // Les factures du dossier sont-elles la source de leurs ventes (`dossiers.ventes_par_les_factures`, chantier EC-Q3) ?
  // Sans valeur par défaut : la section des ventes facturées (étape VF4c1) n'existe que pour un dossier qui a basculé, et
  // un appelant qui l'oublierait la tairait en silence.
  ventesParLesFactures: boolean
  onModeleUpdated: (modification: { mode_comptable?: ModeComptable; compte_notes_de_frais?: CompteNotesDeFrais; updated_at?: string }) => void
  // La version du dossier lu (`updated_at`, tenue par la base, VERS-Q1), que le réglage du modèle retient (VERS-Q2) ; la page la
  // remplace par celle que l'écriture rend. Nulle, le dossier n'est pas lu : la base refuse, rien n'est écrasé. Sans défaut.
  versionDuDossier: string | null
  // Relit la ligne du dossier, quand le réglage n'a rien écrit : changée depuis, ou refusée.
  onDossierARelire: () => void
  // `dossiers.code_naf` tel que la page l'a lu (`undefined` : pas encore lu), sans défaut : la règle du tiers d'une pièce « autre »
  // d'un dossier de santé (PATIENT-FEC-Q1) le lit, le drapeau levé seulement.
  codeNaf: string | null | undefined
}) {
  // Le module des paiements de l'assurance maladie (NOE6) : ouvert, la piste d'audit cite le paiement associé à un crédit.
  const { ouverts: modulesOuverts } = useModulesOuverts()
  const [categories, setCategories] = useState<Categorie[]>([])
  // Toutes les pièces du dossier, lues en entier d'une seule lecture : les VALIDÉES (`piecesValidees`, dérivées) font le
  // brouillon, le FEC, la piste d'audit et les contrôles, comme hier ; toutes, « à valider » comprises, se proposent comme la
  // pièce citée d'une écriture libre (ELQ8-Q1 (B), le 25/11/2026), et l'état des écritures libres et la piste d'audit désignent
  // la pièce citée quel que soit son statut.
  const [piecesDuDossier, setPiecesDuDossier] = useState<Piece[]>([])
  const piecesValidees = useMemo(() => piecesDuDossier.filter((p) => p.statut === 'validee'), [piecesDuDossier])
  // LE TIERS D'UNE PIÈCE « AUTRE » D'UN DOSSIER DE SANTÉ (PATIENT-FEC-Q1, lib/tiersDesPiecesEnSante.ts) : ce qui COMPOSE ou EXPORTE
  // les écritures d'une pièce — la génération, « Régénérer », le FEC, son lettrage, la piste d'audit et l'export vers un logiciel —
  // lit les pièces préparées (`piecesValideesAuxEcritures`) ; ce que l'onglet MONTRE au cabinet, les pièces lues. Le drapeau
  // baissé, la règle d'hier : la même liste, rien de lu de plus. Levé et pas encore lue (`tiersNonLu`), rien ne se compose.
  const tiersDesPieces = useRegleDuTiersDesPieces(dossierId, codeNaf, null)
  const tiersNonLu = tiersDesPieces.nonLue
  const piecesValideesAuxEcritures = useMemo(() => piecesAuxEcritures(piecesValidees, tiersDesPieces.regle), [piecesValidees, tiersDesPieces.regle])
  // Le motif d'une lecture des pièces partielle ou refusée, nul lue en entier : la section des écritures libres n'offre
  // alors aucune pièce à citer (EL-Q8 (A)).
  const [piecesIncompletes, setPiecesIncompletes] = useState<string | null>(null)
  const [ecritures, setEcritures] = useState<EcritureBrouillon[]>([])
  // L'ouverture d'un dossier repris d'un autre logiciel (voir lib/aNouveaux.ts) : elle ouvre le FEC et
  // la piste d'audit de l'exercice qu'elle ouvre.
  const [aNouveaux, setANouveaux] = useState<ANouveau[]>([])
  // Les soldes REPORTÉS d'un exercice validé (ligne 34, lib/reportDesSoldes.ts) : ils ouvrent l'exercice suivant, son FEC
  // et sa piste d'audit, comme la reprise ouvre le sien. À part des à-nouveaux de la reprise, qui seuls disent ce que
  // l'ancien logiciel portait — c'est leur date qui décide qu'un bien est repris ou qu'un exercice est dans les comptes
  // repris.
  const [soldesReportes, setSoldesReportes] = useState<SoldeReporte[]>([])
  const [lignesBancaires, setLignesBancaires] = useState<LigneBancaire[]>([])
  // Les parts des virements qui règlent PLUSIEURS pièces (lib/reglementGroupe.ts) : chacune est un
  // paiement de sa pièce, qui date sa charge et porte sa contrepartie banque comme un rapprochement simple.
  const [reglements, setReglements] = useState<ReglementGroupe[]>([])
  // Les parts des mouvements ventilés (lib/ventilationBanque.ts) : de quoi dire une écriture qui ne les
  // suit plus, et la réécrire. À part de `brouillonIncomplet` : le FEC et la piste d'audit n'en dépendent
  // pas — l'écriture d'un mouvement ventilé est au brouillon, et le prédicat du relevé se lit sur la ligne.
  const [ventilations, setVentilations] = useState<VentilationBancaire[]>([])
  const [ventilationsIncompletes, setVentilationsIncompletes] = useState<string | null>(null)
  const [immobilisations, setImmobilisations] = useState<Immobilisation[]>([])
  // Les natures des biens : la facture d'un bien s'écrit sur le compte d'immobilisation de sa nature
  // (l'écriture d'ACQUISITION, lib/amortissements.ts, `acquisitionsDesBiens`).
  const [natures, setNatures] = useState<NatureImmobilisation[]>([])
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  // Le bilan du dernier « Générer les écritures manquantes » (DEMO2-Q4) : ce qui s'est écrit, et ce qui attend son paiement.
  // Gardé AVEC le dossier du geste : l'onglet reste monté d'un dossier à l'autre, et ne le dit que du sien.
  const [bilanGeneration, setBilanGeneration] = useState<{ dossierId: string; texte: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [comptesEdit, setComptesEdit] = useState<Record<string, string>>({})
  // Une catégorie commune à tous les cabinets ne se règle que par le super-administrateur (lib/categoriesCommunes.ts) ; le
  // compte de la session, pour que le journal des exports dise « vous » de ses propres exports (EXP-Q3 (A)).
  const { isSuperAdmin, session } = useAuth()
  // La recherche et le tri du tableau vivent dans `TableauDesEcritures` (CHARGE2-Q1, plus bas) : une frappe ne refait plus l'onglet.
  // Exercice partagé avec Pièces/Banque/Statistiques/Clôture, sélectionné dans l'en-tête du dossier
  // (voir AnneeContext) — pas de sélecteur local ici.
  const { annee: anneeFilter } = useAnnee()
  // Ce que les exercices validés ont figé (lib/validationExercice.ts) : la base refuse d'y écrire, de le modifier
  // ou de le retirer, donc les contrôles ne le comparent plus et aucun geste ne le propose.
  const { frontiere, exercices: exercicesValides } = useExercicesValides()
  // La banque de chaque mouvement du relevé (MCB5, lib/banqueDuMouvement.ts) : « Réaffecter » et les « Réécrire » composent
  // au 512 de son compte bancaire, et les contrôles recomposent de même. Drapeau baissé, le plan lui-même, sans attente ;
  // comptes en cours de lecture ou illisibles, un mouvement n'est pas jugé et son geste se refuse, dits par le bandeau.
  const { banques, lecture: lectureDesComptes, relireLesComptes } = useBanquesDuDossier(dossierId, modele.plan)
  const [regenerating, setRegenerating] = useState<string | null>(null)
  const [retrait, setRetrait] = useState<string | null>(null)
  const [exportPiste, setExportPiste] = useState(false)
  // Non nul quand le brouillon n'a PAS pu être lu en entier (voir lib/lectureComplete.ts). PostgREST
  // plafonne le nombre de lignes rendues par requête sans le signaler : au-delà, cet écran
  // afficherait un sous-ensemble, et le FEC comme la piste d'audit partiraient amputés sans qu'un
  // seul signal ne paraisse. Le format FEC étant rigide, il ne peut pas porter l'avertissement —
  // l'export se refuse donc, plutôt que de produire un fichier fiscal faux.
  const [brouillonIncomplet, setBrouillonIncomplet] = useState<string | null>(null)
  // À PART du drapeau précédent, et c'est le point : une ouverture lue à moitié ouvrirait le FEC et la
  // piste d'audit amputés, mais la génération des écritures n'en dépend que pour la facture d'un BIEN —
  // c'est l'ouverture qui dit s'il est repris (voir `biensSansOuverture`). La suspendre pour toutes les
  // pièces bloquerait un geste que rien ne fausse.
  const [aNouveauxIncomplets, setANouveauxIncomplets] = useState<string | null>(null)
  // À PART encore : lus en partie, les soldes reportés ouvriraient amputés le FEC et la piste d'audit d'un exercice qui
  // suit un exercice validé — les deux exports se refusent. Rien d'autre n'en dépend : ni la génération, ni le bien
  // repris, que la seule reprise décide.
  const [reportesIncomplets, setReportesIncomplets] = useState<string | null>(null)
  // Les lettrages faits à la main (ligne 32, seconde brique) : une facture et l'avoir qui la solde, que le FEC lettre
  // ensemble. À PART encore : lus en partie, ils ne faussent ni la génération ni la piste d'audit, mais le FEC d'un
  // dossier en engagement laisserait ouverte une facture que le cabinet a lettrée, sans pouvoir le dire.
  const [lettragesManuels, setLettragesManuels] = useState<LettrageManuel[]>([])
  const [lettragesIncomplets, setLettragesIncomplets] = useState<string | null>(null)
  // Les déclarations de TVA (ligne 26.8, lib/liquidationTva.ts) : de quoi dire une liquidation ou un paiement dont
  // l'écriture ne suit plus sa déclaration, et la réécrire. À PART encore : le FEC et la piste d'audit n'en dépendent
  // pas — la liquidation est au brouillon, et le paiement se lit sur la ligne du relevé.
  const [declarationsTva, setDeclarationsTva] = useState<DeclarationTva[]>([])
  const [declarationsIncompletes, setDeclarationsIncompletes] = useState<string | null>(null)
  // Verrou d'exécution de la génération : `generating` est un état React, qui ne prend effet qu'au
  // rendu suivant — un double clic du même rendu passerait les deux, et chaque pièce en attente
  // recevrait deux jeux d'écritures, c'est-à-dire sa charge en double dans le FEC et la balance.
  const generationEnCours = useRef(false)
  // Le changement de modèle et la génération s'excluent : une génération partie avec l'ancien modèle
  // pendant que le nouveau s'enregistre écrirait des écritures de trésorerie dans un dossier passé en
  // engagement. Chacun regarde le verrou de l'autre.
  const changementModeleEnCours = useRef(false)
  const [changementModele, setChangementModele] = useState(false)
  // Par pièce : régénérer, c'est supprimer puis réécrire, et deux clics du même rendu réécriraient deux
  // fois — en engagement, la facture ET ses règlements en double.
  const regenerationsEnCours = useRef<Set<string>>(new Set())
  // Par mouvement, pour la même raison : réaffecter remplace l'écriture d'un mouvement affecté, réécrire
  // celle d'un mouvement ventilé — un mouvement n'est jamais les deux.
  const reaffectationsEnCours = useRef<Set<string>>(new Set())
  // L'export de la piste d'audit lit le relevé, les véhicules et les preuves avant de télécharger : `exportPiste`, un état, ne
  // grise le bouton qu'au rendu suivant, et deux clics du même rendu téléchargeaient deux fois le fichier (relecture du 12/12/2026).
  const exportPisteEnCours = useRef(false)
  const [reaffectation, setReaffectation] = useState<string | null>(null)
  // LES VENTES FACTURÉES (ligne 28.6, chantier EC-Q3, étape VF4c1 ; lib/ecrituresVentesFactureesLecture.ts) : lues avec le
  // brouillon, dans la MÊME relecture, pour un dossier qui a basculé seulement — leurs états confrontent la composition aux
  // lignes du brouillon, et deux lectures faites à deux moments diraient « à écrire » une écriture qu'on vient de passer.
  // Gardées avec le dossier pour lequel elles ont été lues : DossierDetail reste monté d'un dossier à l'autre.
  const [lectureVentes, setLectureVentes] = useState<LectureSourcesDesEcrituresDeVente | null>(null)
  // LA CAISSE DU DOSSIER (ligne 26.6, étape C3b ; lib/caisseLecture.ts) : le FEC numérote chaque opération au journal de son
  // genre (lib/fec.ts), et doit donc les lire toutes. Lue avec le brouillon, gardée avec le dossier qui l'a demandée ; le
  // drapeau baissé, rien n'est lu (sans appel au réseau) et rien ne change.
  const [lectureCaisse, setLectureCaisse] = useState<LectureDeLaCaisse | null>(null)
  // CE QUE LE FEC D'UN BNC EN TRÉSORERIE LIT DE PLUS (lot FEC22c ; lib/champsBncLecture.ts) : les factures du dossier (leur
  // numéro et le SIRET figé du client, jamais son nom) et ses échéances de cotisation. Lue avec le brouillon, gardée avec le
  // dossier qui l'a demandée ; le drapeau baissé, rien n'est lu (sans appel au réseau) et le FEC reste celui d'hier.
  const [lectureChampsBnc, setLectureChampsBnc] = useState<LectureDesChampsBnc | null>(null)
  // L'OUVERTURE DE LA BANQUE ÉCLATÉE ENTRE LES COMPTES BANCAIRES (ligne 26.6, MCB5, sixième partie ; lib/ouvertureEclateeLecture.ts) :
  // les comptes, tout le relevé et tous les contrôles, lus avec le brouillon, gardés avec le dossier qui les a demandés ; le
  // drapeau `COMPTES_BANCAIRES_PREVUS` baissé, rien n'est lu (sans appel au réseau) et la carte ne se monte pas.
  const [lectureOuverture, setLectureOuverture] = useState<LectureDuReleveDeLOuverture | null>(null)
  // LES FACTURES REPRISES RETIENNENT LA TRÉSORERIE (ligne 51.5, A8B-Q3 ; lib/reprisesRetiennentLaTresorerie.ts) : leur nombre,
  // lu avec le brouillon et gardé avec le dossier qui l'a demandé ; la carte du modèle comptable dit le refus de la base avant
  // le clic. Le drapeau baissé, rien n'est lu (sans appel au réseau) et rien ne change.
  const [lectureReprises, setLectureReprises] = useState<LectureDesReprisesDuModele | null>(null)
  // LES ÉCRITURES LIBRES DE L'EXPERT-COMPTABLE (EL5 ; lib/ecrituresLibresLecture.ts) : le FEC et la piste d'audit les citent
  // (EL3), la section « Écritures de l'expert-comptable » les liste et les passe. Le drapeau baissé, l'absence, sans requête ;
  // levé et lues en partie, aucun export (`ecrituresLibresDesExports` nul).
  const [lectureLibres, setLectureLibres] = useState<LectureDesEcrituresLibres | null>(null)

  // Seule la dernière lecture partie écrit : une relecture plus ancienne, revenue après, ne remplace rien (lib/derniereLecture.ts).
  const commencerLecture = useDerniereLecture()
  async function load() {
    const courante = commencerLecture()
    setLoading(true)
    const [
      lectureCategories, lecturePieces, brouillon, lectureImmobilisations, lectureLignes, lectureANouveaux, lectureVentilations,
      lectureReglements, lectureNatures, lectureLettrages, lectureDeclarations, lectureReportes, lectureDesVentes, lectureDeLaCaisse,
      lectureDesChampsBnc, lectureDeLOuverture, lectureDesReprises, lectureDesLibres,
    ] = await Promise.all([
      lireTout<Categorie>((debut, fin) =>
        supabase.from('categories').select('*', { count: 'exact' })
          .or(`dossier_id.eq.${dossierId},dossier_id.is.null`).order('ordre').order('id').range(debut, fin),
      ),
      lireTout<Piece>((debut, fin) =>
        supabase.from('pieces').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      // Lue par tranches, et triée sur un ordre TOTAL (`date` n'est pas unique) : sans clé de
      // départage, deux tranches successives peuvent se recouvrir ou sauter des lignes, et rien ne
      // le signale.
      lireTout<EcritureBrouillon>((debut, fin) =>
        supabase.from('ecritures_brouillon').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('date', { ascending: false }).order('id').range(debut, fin),
      ),
      // Paginée comme le reste : cette liste EXCLUT du brouillon les pièces devenues des actifs.
      // Tronquée, elle laisserait générer une charge sur une immobilisation — exactement ce que
      // `ecrituresSansObjet` signale ensuite, mais produit par la lecture plutôt que par un geste. Et
      // elle nomme le bien d'une dotation aux amortissements dans la piste d'audit, avec sa facture.
      lireTout<Immobilisation>((debut, fin) =>
        supabase.from('immobilisations').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      // Les mouvements RAPPROCHÉS : ceux d'une pièce datent et règlent son écriture, ceux AFFECTÉS à une
      // catégorie sans justificatif (ligne 26.6) portent la leur — sans pièce, et ce n'est pas une
      // rupture de la piste d'audit. Tous, et pas seulement ceux d'une pièce : les laisser dehors ferait
      // sortir leurs écritures du FEC et les signaler « sans justificatif ». Et les VIREMENTS PERSONNELS,
      // classés « ignorés » mais écrits sur le compte du dirigeant (lib/virementPersonnel.ts), pour la
      // même raison.
      lireTout<LigneBancaire>((debut, fin) =>
        supabase.from('lignes_bancaires').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).or('statut.eq.rapprochee,prelevement_personnel.eq.true')
          .order('id').range(debut, fin),
      ),
      lireTout<ANouveau>((debut, fin) =>
        supabase.from('a_nouveaux').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('compte').order('id').range(debut, fin),
      ),
      lireTout<VentilationBancaire>((debut, fin) =>
        supabase.from('ventilations_bancaires').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      // Les parts des virements groupés : elles datent et règlent l'écriture de leurs pièces, comme les
      // mouvements ci-dessus — donc le même drapeau, qui suspend la génération et les deux exports.
      lireTout<ReglementGroupe>((debut, fin) =>
        supabase.from('reglements_groupes').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      // Celles du dossier ET celles du cabinet (`dossier_id` nul) : ce sont presque toutes des natures
      // partagées, et un filtre sur le seul dossier les écarterait toutes — chaque bien paraîtrait sans
      // nature, donc sans compte, et son acquisition ne s'écrirait pas.
      lireTout<NatureImmobilisation>((debut, fin) =>
        supabase.from('natures_immobilisation').select('*', { count: 'exact' })
          .or(`dossier_id.eq.${dossierId},dossier_id.is.null`).order('id').range(debut, fin),
      ),
      lireTout<LettrageManuel>((debut, fin) =>
        supabase.from('lettrages_manuels').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      lireTout<DeclarationTva>((debut, fin) =>
        supabase.from('declarations_tva').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('periode_debut').order('id').range(debut, fin),
      ),
      lireLesSoldesReportes(dossierId),
      // Ne rejette jamais : refusée ou partielle, elle revient « incomplète », avec son motif.
      ventesParLesFactures ? lireLesSourcesDesEcrituresDeVente(dossierId) : Promise.resolve(null),
      // Ne rejette jamais ; le drapeau baissé, ne touche pas au réseau.
      lireLaCaisse(dossierId),
      // Ne rejette jamais ; le drapeau des vingt-deux champs baissé, ne touche pas au réseau.
      lireLesChampsBnc(dossierId),
      // Ne rejette jamais ; le drapeau des comptes bancaires baissé, ne touche pas au réseau.
      lireLOuvertureEclatee(dossierId),
      // Ne rejette jamais ; le drapeau des reprises (A8B-Q3) baissé, ne touche pas au réseau.
      lireLesReprisesDuModele(dossierId),
      // Ne rejette jamais ; le drapeau des écritures libres (EL2) baissé, ne touche pas au réseau.
      lireLesEcrituresLibres(dossierId),
    ])
    if (!courante()) return
    setLectureLibres(lectureDesLibres)
    setLectureOuverture(lectureDeLOuverture)
    setLectureReprises(lectureDesReprises)
    setLectureVentes(lectureDesVentes)
    setLectureCaisse(lectureDeLaCaisse)
    setLectureChampsBnc(lectureDesChampsBnc)
    setLignesBancaires(lectureLignes.lignes)
    setLettragesManuels(lectureLettrages.lignes)
    setLettragesIncomplets(lectureLettrages.motif)
    setDeclarationsTva(lectureDeclarations.lignes)
    setDeclarationsIncompletes(lectureDeclarations.complete ? null : lectureDeclarations.motif)
    setReglements(lectureReglements.lignes)
    setVentilations(lectureVentilations.lignes)
    setVentilationsIncompletes(lectureVentilations.complete ? null : lectureVentilations.motif)
    setCategories(lectureCategories.lignes)
    setPiecesDuDossier(lecturePieces.lignes)
    setPiecesIncompletes(lecturePieces.complete ? null : lecturePieces.motif ?? 'lecture incomplète')
    setEcritures(brouillon.lignes)
    setANouveaux(lectureANouveaux.lignes)
    // Un seul drapeau pour TOUTES les collections dont dépendent le FEC et la piste d'audit, et
    // l'écran n'a rien de plus utile à dire selon laquelle a manqué. Les catégories, les
    // immobilisations et leurs natures en font partie : la première décide du compte de chaque
    // écriture, les deux autres de quelles pièces s'écrivent sur le compte d'un bien — une nature non
    // lue ferait passer son bien pour un bien sans nature, dont l'acquisition ne s'écrit pas.
    setBrouillonIncomplet(
      [brouillon, lecturePieces, lectureLignes, lectureReglements, lectureCategories, lectureImmobilisations, lectureNatures]
        .find((l) => !l.complete)?.motif ?? null,
    )
    setANouveauxIncomplets(lectureANouveaux.motif)
    setSoldesReportes(lectureReportes.lignes)
    setReportesIncomplets(lectureReportes.motif)
    setImmobilisations(lectureImmobilisations.lignes)
    setNatures(lectureNatures.lignes)
    // Les comptes bancaires se relisent avec le relevé, après lui (relecture adverse du 27/11/2026, lib/useBanquesDuDossier.ts).
    relireLesComptes()
    setLoading(false)
  }

  useEffect(() => { load() }, [dossierId, ventesParLesFactures])

  // La pièce de chaque bien du registre, et ce que sa facture écrit : le compte d'immobilisation de sa
  // nature — ou rien, pour un bien sans nature, et pour un bien acquis avant l'ouverture d'un dossier
  // repris, que les à-nouveaux portent déjà (lib/amortissements.ts). Une seule ouverture par dossier, la
  // base le garantit : la date de n'importe quel à-nouveau est la sienne.
  const ouverture = aNouveaux[0]?.date ?? null
  const acquisitions = acquisitionsDesBiens(immobilisations, natures, ouverture)
  const pieceIdsImmobilisees = new Set(acquisitions.keys())


  // Valeur affichée dans le champ tant que le cabinet n'a rien tapé : la suggestion connue pour ce
  // code de catégorie, sinon vide — jamais enregistrée avant le clic explicite sur "Enregistrer".
  function compteAffiche(c: Categorie): string {
    return comptesEdit[c.id] ?? SUGGESTIONS_COMPTE_PAR_CODE[c.code]?.compte ?? ''
  }

  // UN NUMÉRO DE COMPTE COMMENCE PAR TROIS CHIFFRES. Ce champ est le seul endroit de l'application où
  // un compte se tape à la main, et il part tel quel dans chaque écriture puis dans le FEC. L'outil de
  // contrôle de la DGFiP (Test Compta Demat) y refuse un CompteNum dont les trois premiers caractères
  // ne sont pas des chiffres ; la suite peut porter des lettres (« 401AE » dans la notice de l'arrêté).
  // Les espaces sont retirées : « 606 100 » se tape, mais aucun compte n'en contient.
  async function saveCompte(categorieId: string) {
    setError(null)
    const categorie = categories.find((c) => c.id === categorieId)
    const valeur = (comptesEdit[categorieId] ?? (categorie ? SUGGESTIONS_COMPTE_PAR_CODE[categorie.code]?.compte : undefined) ?? '').replace(/\s+/g, '')
    if (!valeur) return
    if (!/^\d{3}/.test(valeur)) {
      setError(`« ${valeur} » n'est pas un numéro de compte : il commence par trois chiffres, comme 606100. Le fichier des écritures (FEC) n'en accepte pas d'autre.`)
      return
    }
    // Seconde ceinture : le champ d'une catégorie commune n'est pas rendu à qui ne peut pas la régler.
    if (categorie && !categorieReglableIci(categorie, isSuperAdmin)) {
      setError(categorieCommuneNonReglable('compte'))
      return
    }
    // Le compte d'une catégorie est une charge ou un produit : la base refuse sinon celui d'une catégorie DU DOSSIER (PC7-Q2,
    // la migration `classes_des_categories`) et, après elle, celui d'une COMMUNE, que seul le super-administrateur règle d'ici
    // (PC7Q2-Q1, `classes_des_categories_communes`). La carte le dit avant le clic, aux mots de la base, sur le compte tel
    // qu'il part — chacun sous son drapeau, levé avec sa migration.
    const refusDeLaClasse = categorie
      ? refusDuCompteDUneCategorie(categorie, valeur, { duDossier: CLASSES_DES_CATEGORIES_PREVUES, communes: CLASSES_DES_CATEGORIES_COMMUNES_PREVUES })
      : null
    if (refusDeLaClasse) {
      setError(refusDeLaClasse)
      return
    }
    // Lue avec la ligne modifiée : une policy qui écarte la ligne ne lève rien, et PostgREST rend un succès sur zéro ligne.
    const { data: modifiee, error: saveError } = await supabase.from('categories').update({ compte_comptable: valeur }).eq('id', categorieId)
      .select('id').maybeSingle()
    if (saveError) {
      setError(messageErreur(saveError, 'Le compte n’a pas pu être enregistré.'))
      return
    }
    if (!modifiee) {
      setError(CATEGORIE_NON_MODIFIEE)
      return
    }
    load()
  }

  // Ce que chaque pièce validée doit produire, et sur quel compte — règle unique, partagée avec la
  // Checklist (voir lib/ecritures.ts). La facture d'un bien immobilisé s'écrit sur le compte de sa
  // NATURE, pas sur sa catégorie : c'est un actif qui s'amortit, pas une charge courante, et la passer
  // en charge compterait la dépense deux fois. Un bien sans nature ne s'écrit pas.
  //
  // Ni l'exemplaire d'une FACTURE SOURCE (étape VF6a ; lib/facturesSources.ts) : sa vente s'écrit par sa facture. Un dossier
  // qui a basculé lit ses factures sources avec ses ventes facturées ; pas encore revenues pour CE dossier, ou lues en
  // partie, elles sont NULLES — les contrôles se lisent alors comme hier, sans écarter aucun exemplaire, et la génération et
  // la régénération attendent : elles écriraient la vente d'un exemplaire à côté de celle de sa facture, ou dateraient
  // mal une pièce qu'un virement mixte paie (étape VF5h, plus bas) — une seule garde, `sourcesNonLues`, pour les deux.
  const lectureDesSources = lectureVentes !== null && lectureVentes.dossierId === dossierId ? lectureVentes : null
  const facturesSources: FacturesSources | null = !ventesParLesFactures ? AUCUNE_FACTURE_SOURCE
    : lectureDesSources?.etat === 'lue' ? facturesSourcesDe(lectureDesSources.sources.factures) : null
  const sourcesNonLues = facturesSources !== null ? null
    : lectureDesSources?.etat === 'incomplete' ? lectureDesSources.motif : 'pas encore lues'
  const sourcesDesControles = facturesSources ?? AUCUNE_FACTURE_SOURCE
  // Et la pièce citée par une facture reprise (étape A8c4 ; lib/facturesSources.ts) : en trésorerie, elle ne s'écrit qu'à
  // ses paiements — le registre de sa facture reprise écrit le reste. Lue avec les factures sources, sous la même garde.
  const piecesCitees = lectureDesSources?.etat === 'lue' ? lectureDesSources.sources.piecesCitees : AUCUNE_PIECE_CITEE
  const aComptabiliser = marquerLesPiecesCitees(
    piecesAComptabiliser(piecesValidees, categories, acquisitions, sourcesDesControles), piecesCitees,
  )
  // Catégories utilisées par au moins une pièce validée, un mouvement affecté ou une part d'un mouvement
  // ventilé mais sans compte associé — impossible de générer l'écriture correspondante tant que ce n'est
  // pas renseigné (voir lib/controles.ts). La facture d'un bien n'y compte pas : elle s'écrit sur le
  // compte de sa nature. Ni l'exemplaire d'une facture source (étape VF6e), qui ne s'écrit pas : sur des sources pas encore
  // lues, la règle d'hier — la carte en montre plus, jamais moins.
  const categoriesSansCompte = calculerCategoriesSansCompte(
    categories, horsDesExemplairesDesSources(piecesValidees, sourcesDesControles), [...lignesBancaires, ...ventilations],
    pieceIdsImmobilisees,
  )
  // Les paiements de chaque pièce, parts des virements groupés comprises : ils datent sa charge et portent
  // ses contreparties banque (lib/rattachement.ts). Et ce que les virements mixtes paient de leurs exemplaires (étape
  // VF5h), sur les ventes facturées lues en entier de CE dossier : l'exemplaire qu'un tel virement paie s'écrit à sa date,
  // sa banque sur lui. Aucune pour un dossier qui n'a pas basculé — sans facture source, aucun mouvement n'est classé par
  // ses encaissements. Tant qu'un dossier basculé ne les a pas lues en entier, aucune écriture de pièce ne se génère ni
  // ne se régénère (`sourcesNonLues`) : elle daterait mal une pièce qu'un virement mixte paie, ou retirerait sa banque.
  const encaissees = lectureDesSources?.etat === 'lue'
    ? partsEncaissees(dossierId, lectureDesSources.sources.encaissements, lectureDesSources.sources,
      lectureDesSources.sources.exemplaires)
    : []
  //
  // ET LES PAIEMENTS DE PIÈCES PAR LA CAISSE (étape C9a ; CAISSE-Q4, (B)), de la même lecture de la caisse : ils datent la
  // charge de leur pièce et portent sa contrepartie de CAISSE, que la génération et « Régénérer » écrivent avec elle — la
  // garde du brouillon la juge (`garder_ecriture_de_caisse`). AUCUN tant que la migration n'est pas en base
  // (`PAIEMENT_PAR_LA_CAISSE_EXPORTE`) : rien ne change. Nuls — la caisse pas encore revenue pour ce dossier, ou lue en
  // partie —, la génération et la régénération attendent (`caisseNonLue`) : elles dateraient à sa facture une pièce payée
  // en espèces, ou retireraient sa contrepartie de caisse.
  const paiementsDeLaCaisse = paiementsParLaCaisseDuDossier(lectureCaisse, dossierId)
  const caisseNonLue = paiementsDeLaCaisse !== null ? null
    : motifDesOperationsDeCaisse(operationsDeCaisseDuDossier(lectureCaisse, dossierId)) ?? 'pas encore lue'
  const paiements = paiementsDesPieces(lignesBancaires, reglements, encaissees, paiementsDeLaCaisse ?? [])
  // Les écritures libres, telles que le FEC et la piste d'audit les reçoivent (EL3, sans le motif) : l'absence, le drapeau
  // baissé ; nulles — pas encore revenues, ou illisibles —, ni FEC ni piste d'audit (une ligne qui en cite une tomberait hors
  // du fichier, ou se dirait sans justificatif).
  const ecrituresLibresDesExports = ecrituresLibresPourLesMoteurs(lectureLibres, dossierId)
  // Ce qui manque alors, dit avant le clic des exports : sans elles, le FEC ne se calcule pas (`numerotationBrute` nulle) et la
  // piste d'audit se refuse — le bouton restait offert et son clic ne faisait rien (relecture du 12/12/2026). Un exercice validé
  // aussi : `numerotationBrute` les attend avant de relire ce que la validation a figé, comme les ventes et la caisse.
  const libresIndisponibles = ecrituresLibresDesExports !== null ? null
    : lectureLibres !== null && lectureLibres.dossierId === dossierId && lectureLibres.etat === 'illisibles' ? lectureLibres.motif : 'pas encore lues'
  // Les pièces sans écriture, et ce que la génération écrirait d'elles. Rien ne s'écrit au plus tard à la frontière
  // de validation (lib/validationExercice.ts) : la base le refuserait, et tout le lot avec, l'insertion étant d'un
  // seul tenant. Une pièce dont une part tombe dans un exercice validé est NOMMÉE plus bas, plutôt que de
  // disparaître du compte sans un mot.
  // LA PART PERSONNELLE DES PIÈCES (conception 64, § 8, point 3) : une pièce qui en porte une s'écrit partagée — la charge
  // déductible, la TVA de la part professionnelle, la part personnelle au compte de l'exploitant. Absentes le drapeau
  // `PART_NON_DEDUCTIBLE_PREVUE` baissé : l'écriture d'hier. Nulles — le drapeau levé, des pièces lues sans la colonne —, la
  // génération et la régénération attendent (`partsNonLues`) : elles écriraient en charge une dépense personnelle. Le calcul
  // ci-dessous, qui ne commande alors rien, se fait sur l'absence.
  const partsDesPieces = partsPersonnellesPourLesMoteurs(piecesValidees)
  const partsNonLues = partsDesPieces === null ? MOTIF_DES_PARTS_PERSONNELLES : null
  const parts = partsDesPieces ?? PARTS_PERSONNELLES_ABSENTES
  const generation = ecrituresAGenerer(dossierId, aComptabiliser, ecritures, assujettiTva, paiements, modele, frontiere, banques, parts)
  // Ce que « Générer » ÉCRIT : la même génération sur les pièces préparées — elle-même quand aucune ne change (le drapeau baissé :
  // à l'octet comme hier) ; le bilan et les listes de l'onglet disent `generation`, sur les pièces lues.
  const aComptabiliserAuxEcritures = aComptabiliser.map((a) => {
    const piece = pieceAuxEcritures(a.piece, tiersDesPieces.regle)
    return piece === a.piece ? a : { ...a, piece }
  })
  const lignesAGenerer = aComptabiliserAuxEcritures.every((a, i) => a === aComptabiliser[i]) ? generation.lignes
    : ecrituresAGenerer(dossierId, aComptabiliserAuxEcritures, ecritures, assujettiTva, paiements, modele, frontiere, banques, parts).lignes
  const enAttente = generation.pieces
  // LES PIÈCES QUI ATTENDENT LEUR PAIEMENT (DEMO2-Q4), dites AVANT le clic : « Générer » ne les écrit pas. Tues sur une lecture
  // partielle — du brouillon, des ventes facturées ou de la caisse —, où une pièce déjà écrite, ou payée par un virement mixte
  // ou par la caisse, se dirait à tort sans paiement.
  const phraseDesPiecesSansPaiement = brouillonIncomplet === null && sourcesNonLues === null && caisseNonLue === null
    ? phraseDesPiecesEnAttenteDePaiement(generation.enAttenteDePaiement.length)
    : null
  const nbValidees = ecritures.filter((e) => e.statut === 'validee').length
  const nbProposees = ecritures.length - nbValidees
  // UNE OUVERTURE LUE EN PARTIE NE DIT PAS QUELS BIENS SONT REPRIS : l'acquisition d'un bien acquis avant
  // elle s'écrirait une seconde fois, la balance reprise la portant déjà. La génération attend donc une
  // lecture complète dès qu'un bien est en attente — les autres pièces ne dépendent pas des à-nouveaux.
  const biensSansOuverture = aNouveauxIncomplets !== null && enAttente.some((p) => pieceIdsImmobilisees.has(p.id))
  // Le bouton grisé parce que tout est écrit le dit à côté de lui : seule la cause « aucune pièce en attente » se dit ici, les
  // autres refus (lecture incomplète…) gardent leur phrase dans le title du bouton. Rien à dire pendant le chargement.
  const rienAGenerer = !loading && !generating && !changementModele && enAttente.length === 0 && brouillonIncomplet === null
    && sourcesNonLues === null && caisseNonLue === null && partsNonLues === null && tiersNonLu === null && !biensSansOuverture

  // UNE LECTURE PARTIELLE NE COMMANDE PAS D'ÉCRITURE. `enAttente`, ce sont les pièces à
  // comptabiliser MOINS celles dont on a LU l'écriture : sur un brouillon lu à moitié, il porte des
  // pièces déjà comptabilisées, et générer doublerait leur charge — dans le FEC comme dans la
  // balance, et seul « Régénérer », pièce par pièce, saurait la défaire. Des immobilisations lues à
  // moitié feraient pire : une charge pour un bien qui s'amortit déjà. `brouillonIncomplet` couvre
  // les cinq lectures dont dépend la génération, les mêmes que celles des deux exports.
  async function genererEcritures() {
    if (enAttente.length === 0 || brouillonIncomplet !== null || sourcesNonLues !== null || caisseNonLue !== null || partsNonLues !== null || tiersNonLu !== null || biensSansOuverture || generationEnCours.current || changementModeleEnCours.current) return
    generationEnCours.current = true
    setGenerating(true)
    setError(null)
    setBilanGeneration(null)
    // Le bilan dit CE geste : `generation` est celle du rendu cliqué (la fermeture la garde après la relecture), et le
    // dossier, celui du clic — un autre dossier ouvert entre-temps ne l'affiche pas.
    const dossierDuGeste = dossierId
    try {
      // Selon le modèle du dossier : en trésorerie, la charge datée au paiement quand le rapprochement le
      // connaît, comme la 2035 compte la pièce, et une contrepartie banque par paiement ; en engagement,
      // la facture à sa date et un règlement par paiement (lib/engagement.ts). Dans les deux, une pièce
      // déjà rapprochée — ou réglée en partie par un virement groupé — reçoit sa banque tout de suite. Et
      // seulement ce qui tombe après la frontière de validation (`ecrituresAGenerer`). Une pièce qui attend son
      // paiement n'y est pas (DEMO2-Q4) : le bilan la compte.
      //
      // RELUES JUSTE AVANT D'ÉCRIRE (les courses du 24/12/2026, lib/relectureAvantDEcrire.ts) : rien en base n'empêche une
      // pièce de recevoir deux fois son écriture, et le verrou ci-dessus ne tient que cet onglet. Un autre onglet, ou un autre
      // membre du cabinet, a pu écrire l'une de ces pièces depuis la lecture de l'écran : elle s'écrirait une seconde fois. Les
      // lignes du brouillon des pièces que ce clic écrit — elles seules : resserré le 24/12/2026, vingt tranches de moins sur un
      // brouillon de 10 000 lignes — se relisent donc en entier, paquet par paquet (`.in`, l'adresse reste courte) ; l'une
      // d'elles relue, rien ne part. Un paquet partiel ou refusé arrête tout, comme la relecture entière d'hier.
      const relues: { id: string; piece_id: string | null }[] = []
      let motifDeLaRelecture: string | null = null
      for (const paquet of enPaquets(generation.pieces.map((p) => p.id), PIECES_PAR_PAQUET)) {
        const relue = await lireTout<{ id: string; piece_id: string | null }>((debut, fin) =>
          supabase.from('ecritures_brouillon').select('id, piece_id', { count: 'exact' })
            .eq('dossier_id', dossierId).in('piece_id', paquet).order('id').range(debut, fin),
        )
        if (!relue.complete) { motifDeLaRelecture = relue.motif ?? ''; break }
        relues.push(...relue.lignes)
      }
      // Dite, jamais levée : sa phrase peut porter les mots d'une connexion coupée, que le `catch` lirait « peut-être écrites ».
      if (motifDeLaRelecture !== null) {
        setError(phraseDeLaRelectureIncomplete('generer', motifDeLaRelecture))
        return
      }
      const ecritesDepuis = piecesEcritesDepuisLaLecture(generation.pieces, relues)
      if (ecritesDepuis.length > 0) {
        setError(phraseDesPiecesEcritesDepuisLaLecture(ecritesDepuis.length))
        await load()
        return
      }
      const { error: insertError } = await supabase.from('ecritures_brouillon').insert(lignesAGenerer)
      if (insertError) throw insertError
      // Relu AVANT de relâcher le verrou : relâché plus tôt, `enAttente` porterait encore les pièces
      // qu'on vient de comptabiliser le temps que la relecture revienne, et un clic à ce moment-là
      // les générerait une seconde fois.
      await load()
      setBilanGeneration({ dossierId: dossierDuGeste, texte: bilanDeLaGeneration(generation) })
    } catch (err) {
      // UNE CONNEXION COUPÉE (relecture adverse du 12/12/2026) : l'insertion a pu aboutir sans que sa réponse revienne. L'écran
      // se relit AVANT de relâcher le verrou — sans quoi `enAttente` porterait encore les pièces peut-être écrites, et un second
      // clic doublerait leurs écritures ; relu sans réseau, le brouillon se dit incomplet et retient le bouton.
      // Le 512 propre d'un second compte, que la base refusait avant la n° 76 (en production depuis le 25/12/2026) : dit en clair
      // (lib/refusDeLaBanquePropre.ts), jamais « le plan de ce dossier tient le rôle « banque » au compte… », qui ferait régler le plan.
      const coupe = gesteDuCabinetCoupe(err, 'les écritures sont peut-être générées')
      setError(coupe ?? phraseDuRefusALaGeneration(err, banques) ?? messageErreur(err))
      if (coupe !== null) await load()
    } finally {
      generationEnCours.current = false
      setGenerating(false)
    }
  }

  // Le filtre par année ne porte que sur l'affichage des écritures déjà générées — la génération
  // (bouton ci-dessous) reste globale, sur toutes les pièces en attente quelle que soit leur année.
  const ecrituresFiltrees = anneeFilter === 'toutes' ? ecritures : ecritures.filter((e) => anneeDe(e.date) === anneeFilter)
  // L'ouverture de l'exercice exporté — la reprise d'une balance, ou les soldes reportés de l'exercice validé qui le
  // précède (lib/reportDesSoldes.ts) : elle ouvre son FEC et sa piste d'audit, et aucun autre. Toutes années confondues,
  // la seule reprise : les soldes reportés reprennent ceux du brouillon, qui y sont déjà.
  const aNouveauxExercice = anneeFilter === 'toutes' ? aNouveaux
    : typeof anneeFilter === 'number' ? ouvertureDeLExercice(aNouveaux, soldesReportes, anneeFilter) : []
  // Ce que l'écran dit de cette ouverture : reprise, reportée, ou en attente de la validation de l'exercice précédent.
  // Sur une lecture partielle de l'une ou l'autre, rien : un compte faux serait pire que le bandeau, qui le dit.
  const phraseOuverture = typeof anneeFilter === 'number' && aNouveauxIncomplets === null && reportesIncomplets === null
    ? phraseDeLOuverture(
      etatDeLOuverture(anneeFilter, {
        reprise: aNouveaux, reportes: soldesReportes, anneesValidees: exercicesValides.map((e) => e.annee), ecritures,
      }),
      anneeFilter, aNouveauxExercice,
    )
    : null

  // La recherche, le tri et le rendu par tranches du tableau : `TableauDesEcritures` (plus bas), sur `ecrituresFiltrees`.

  // Sur les biens et services (445660) ET sur les immobilisations (445620) : la TVA de l'acquisition d'un bien
  // se déduit comme l'autre — en ligne 19 de la CA3 plutôt qu'en ligne 20.
  // Les comptes de TVA du PLAN du dossier, ceux où la génération écrit (lib/montantRetenu.ts, `compteTvaDe`).
  const tvaDeductible = soldeCompte(ecrituresFiltrees, modele.plan.tva_deductible, 'debit')
    + soldeCompte(ecrituresFiltrees, modele.plan.tva_immobilisations, 'debit')
  const tvaCollectee = soldeCompte(ecrituresFiltrees, modele.plan.tva_collectee, 'credit')

  // Trois contrôles d'intégrité du brouillon (voir lib/ecritures.ts) — volontairement indépendants du
  // filtre Année ci-dessus : ce sont des défauts sur l'état actuel du brouillon, pas des totaux à
  // consulter par exercice. Une écriture sans contrepartie banque ou déséquilibrée d'un ancien exercice
  // ne doit pas disparaître de la vue juste parce que l'onglet Année est positionné ailleurs.
  const { piecesSansContrepartie, groupesDesequilibres, piecesDesynchronisees } = analyserEcritures(ecritures, aComptabiliser, assujettiTva, paiements, modele, frontiere, exemplairesDesSources(piecesValidees, sourcesDesControles), banques, parts)
  // PATIENT-FEC-Q2 (A), le drapeau `LIBELLES_A_REGENERER_EN_SANTE_PREVUS` levé : les pièces dont seule l'écriture garde un libellé
  // d'avant la règle du tiers des dossiers de santé (lib/libellesARegenererEnSante.ts) rejoignent la liste des écritures à régénérer,
  // où « Régénérer » les récrit — le point de la Vue d'ensemble y mène. Une pièce déjà à régénérer n'y figure qu'une fois. Sur un
  // brouillon lu en partie ou une règle pas encore lue, rien de plus. Baissé : la liste d'hier, à l'octet.
  const libellesDHier = LIBELLES_A_REGENERER_EN_SANTE_PREVUS
    ? libellesARegenererEnSante({ ecritures, pieces: aComptabiliser.map(({ piece }) => piece), tiers: tiersDesPieces, incompletes: brouillonIncomplet, frontiere })
    : null
  const dejaARegenerer = new Set(piecesDesynchronisees.map((p) => p.id))
  const seulementLeLibelle = new Set(libellesDHier?.etat === 'lu' ? libellesDHier.pieces.filter((id) => !dejaARegenerer.has(id)) : [])
  const piecesARegenerer = seulementLeLibelle.size === 0
    ? piecesDesynchronisees
    : [...piecesDesynchronisees, ...aComptabiliser.filter(({ piece }) => seulementLeLibelle.has(piece.id)).map(({ piece }) => piece)]
  // GEN-Q3 (A) : parmi les pièces à régénérer, celles que plus aucun paiement ne règle — « Régénérer » retire leur écriture.
  const attendentLeurPaiement = new Set(aComptabiliser
    .filter(({ piece, ...cible }) => attendSonPaiement(piece, cible, paiements.get(piece.id) ?? [], modele))
    .map(({ piece }) => piece.id))
  // En engagement, une facture qu'un lettrage fait à la main solde avec son avoir n'attend plus de règlement : la compter
  // « sans règlement rapproché » enverrait chercher un paiement qui n'existera jamais (lib/lettrage.ts).
  const lettreesALaMain = piecesLettreesALaMain(etatsDesLettragesManuels(ecritures, piecesValidees, lettragesManuels, modele))
  const nbSansContrepartie = piecesSansContrepartie.filter((id) => !lettreesALaMain.has(id)).length
  // Le quatrième contrôle, celui qui part de l'ÉCRITURE : ce que le brouillon continue de compter
  // alors que la pièce ne le justifie plus (voir lib/ecritures.ts).
  const sansObjet = ecrituresSansObjet(ecritures, piecesValidees, categories, acquisitions, frontiere, modele.plan, sourcesDesControles)

  // LES ÉTATS DES VENTES FACTURÉES (étape VF4c1 ; lib/ecrituresVentesFactureesEcran.ts), sur des lectures toutes revenues
  // EN ENTIER, pour le dossier ouvert : les ventes facturées, le brouillon et ce qu'il faut pour le juger. Sinon rien ne se
  // calcule, et la section n'offre aucun geste. Pendant une relecture (`loading`), ceux de la lecture d'avant restent à
  // l'écran — le brouillon et les ventes facturées s'y inscrivent ensemble, ils se tiennent —, mais aucun geste ne part
  // avant qu'elle revienne. Les exercices validés viennent de la page du dossier, lus avec elle.
  const lectureVentesDuDossier = lectureVentes !== null && lectureVentes.dossierId === dossierId ? lectureVentes : null
  const motifVentesIncompletes = lectureVentesDuDossier?.etat === 'incomplete' ? lectureVentesDuDossier.motif : brouillonIncomplet
  const etatsVentes = ventesParLesFactures && brouillonIncomplet === null && lectureVentesDuDossier?.etat === 'lue'
    ? etatsDesVentesFacturees({
      sources: lectureVentesDuDossier.sources, brouillon: ecritures, mode: modele.mode, plan: modele.plan, banques,
      anneesValidees: exercicesValides.map((e) => e.annee), ventesParLesFactures,
    })
    : null
  // Les mouvements dont les lignes sans autre source sont d'une vente facturée : ceux que leurs encaissements classent (G1),
  // lus par l'onglet avec le relevé — la règle même du point « piste rompue » de la Checklist, qui renvoie ici. Les lignes
  // d'un mouvement DÉCLASSÉ (R3) restent des ruptures : rien ne les justifie plus, et la section les dit « à retirer ».
  const mouvementsDesVentes = mouvementsClassesParEncaissements(lignesBancaires)
  // CE QUE LE FEC, LA PISTE D'AUDIT ET LE LETTRAGE LISENT DES VENTES FACTURÉES (étape VF4c2 ; lib/ventesFactureesDesExports.ts) :
  // la composition, les factures et le registre des encaissements, sur les lectures mêmes des états ci-dessus. Un dossier
  // qui n'a pas basculé n'en a aucune — la base refuse d'en écrire. Un dossier qui a basculé et dont ces lectures ne sont
  // pas toutes revenues en entier, ou ne se tiennent pas, n'exporte RIEN : ses écritures de vente sortiraient du FEC sans
  // que le fichier puisse le dire (`ventesIndisponibles`).
  const ventesDesExports: VentesFactureesDesExports | null = !ventesParLesFactures
    ? SANS_VENTE_FACTUREE
    : etatsVentes?.etat === 'lus' && lectureVentesDuDossier?.etat === 'lue'
      ? {
        ecritures: etatsVentes.contexte.composition.ecritures,
        factures: lectureVentesDuDossier.sources.factures,
        encaissements: lectureVentesDuDossier.sources.encaissements,
      }
      : null
  const ventesIndisponibles = ventesDesExports !== null ? null
    : motifVentesIncompletes ?? (etatsVentes?.etat === 'incoherent' ? etatsVentes.motif : 'pas encore lues')
  // LES OPÉRATIONS DE LA CAISSE QUE LE FEC NUMÉROTE (étape C3b) : lues en entier pour CE dossier, ou la caisse absente (le
  // drapeau baissé). Pas encore revenues, ou lues en partie, le FEC ne s'exporte pas : les recettes en espèces d'un praticien
  // en sortiraient sans que le fichier puisse le dire.
  const etatDesOperationsDeCaisse = operationsDeCaisseDuDossier(lectureCaisse, dossierId)
  const operationsDuFec = operationsPourLesControles(etatDesOperationsDeCaisse)
  const caisseIndisponible = motifDesOperationsDeCaisse(etatDesOperationsDeCaisse)
  // LES QUATRE CHAMPS D'UN BNC EN TRÉSORERIE (lot FEC22c ; lib/fec.ts). Le drapeau baissé — ou un dossier en engagement, dont
  // le fichier reste à dix-huit colonnes —, rien de neuf : le FEC d'hier. Levé, il porte le choix de FEC22-Q1, et les entrées
  // se prennent sur des lectures toutes revenues EN ENTIER pour CE dossier : les factures et les cotisations, les
  // ventilations, et pour un dossier qui a basculé le registre de ses encaissements (aucun sinon : aucune écriture n'en
  // vient). Une seule manque, et le FEC ne s'exporte pas : une valeur y manquerait sans que le fichier puisse le dire.
  const lectureChampsDuDossier = lectureChampsBnc !== null && lectureChampsBnc.dossierId === dossierId ? lectureChampsBnc : null
  const choixDesChampsBnc = CHAMPS_BNC_EXPORTES
  const registreDuFec = !ventesParLesFactures ? [] : lectureDesSources?.etat === 'lue' ? lectureDesSources.sources.encaissements : null
  const champsDuFec: ChampsBncDuFec | null = choixDesChampsBnc === null || modele.mode === 'engagement' ? CHAMPS_BNC_NON_EXPORTES
    : lectureChampsDuDossier?.etat === 'lue' && ventilationsIncompletes === null && registreDuFec !== null
      ? {
        etat: 'exportes',
        entrees: {
          choix: choixDesChampsBnc, paiements, registre: registreDuFec, factures: lectureChampsDuDossier.factures,
          cotisations: lectureChampsDuDossier.cotisations, ventilations, acquisitions, plan: modele.plan,
        },
      }
      : null
  const champsBncIndisponibles = champsDuFec !== null ? null
    : lectureChampsDuDossier?.etat === 'incomplete' ? lectureChampsDuDossier.motif
    : ventilationsIncompletes !== null ? `les ventilations du relevé : ${ventilationsIncompletes}`
    : registreDuFec === null ? 'le registre des encaissements n’est pas encore lu' : 'les factures et les cotisations ne sont pas encore lues'

  // Piste d'audit fiable — voir lib/pisteAudit.ts. Volontairement calculé sur TOUTES les écritures,
  // hors filtre Année comme les trois contrôles ci-dessus : une écriture qui a perdu son justificatif
  // ne doit pas disparaître de la vue parce que l'onglet Année est positionné ailleurs.
  // L'écriture d'un mouvement AFFECTÉ ou d'un VIREMENT PERSONNEL n'a pas de pièce, par construction :
  // son justificatif est le relevé, et elle va au FEC (journal de banque). Elle n'est donc ni une
  // rupture ni un absent du FEC.
  const idsJustifies = idsMouvementsJustifiesParLeReleve(lignesBancaires)
  // Les écritures d'une VENTE FACTURÉE (étape VF4c1) n'ont pas de pièce par construction : leur justification est leur
  // facture, leur encaissement, ou le mouvement que ses encaissements classent. Elles ne sont pas une rupture — la section
  // des ventes facturées dit leur état, et qu'elles ne vont pas encore au FEC ni à la piste d'audit (VF4c2).
  const ruptures = rupturesPisteAudit(ecritures.filter((e) => !ligneDUneVenteFacturee(e, mouvementsDesVentes)), idsJustifies, modele.plan, banques)
  // L'EXERCICE AFFICHÉ EST-IL VALIDÉ ? Son FEC se relit alors depuis ce que la validation a figé (lib/fec.ts,
  // `numerotationValidee`) : journal, numéro, pièce et libellés de chaque écriture, tels que la base les a gardés.
  // Rien n'est relu des pièces ni des catégories d'aujourd'hui — une catégorie renommée ne change plus le fichier,
  // et deux exports rendent le même, au lettrage près : il suit les règlements écrits depuis (lib/lettrage.ts).
  const exerciceValideAffiche = typeof anneeFilter === 'number' ? exercicesValides.find((e) => e.annee === anneeFilter) ?? null : null
  // Le FEC sous le rendu de la banque (MCB-Q4, lib/banquesAuFec.ts) : un 512 par compte bancaire, la numérotation telle
  // quelle — le fichier d'hier tant qu'aucun compte ne tient son 512. Un rendu qui ne se calcule pas ne sort rien.
  const numerotationRendue = (n: NumerotationFec): NumerotationFec | null => {
    const r = rendreLesBanquesAuFec(n, RENDU_DES_BANQUES_AU_FEC, modele.plan, banques)
    return 'refus' in r ? null : r
  }
  const fecRendu = (n: NumerotationFec): string | null => {
    const r = numerotationRendue(n)
    return r === null ? null : formaterFec(r, lettrage, modele.mode)
  }
  const fecValide = exerciceValideAffiche ? numerotationValidee(ecrituresFiltrees, aNouveauxExercice, exerciceValideAffiche.valide_le, choixDesChampsBnc) : null
  // Le FEC de l'exercice affiché, calculé au clic, et sa numérotation rendue : ce que « Exporter FEC » télécharge, et ce
  // dont l'export vers un logiciel comptable part (EXP1). Un exercice validé se relit de ce qui a été figé : à vingt-deux
  // colonnes quand sa validation a figé les quatre champs (FEC22b, FEC22c2) et que le drapeau est levé, à dix-huit sinon
  // (`numerotationValidee`). Les autres attendent leurs entrées, lues en entier.
  // La numérotation brute de l'exercice affiché, calculée une fois par rendu : l'export la rend sous le rendu de la banque, et le
  // tableau du brouillon y lit ses écritures (lib/regroupementDesEcritures.ts) — la règle de regroupement du FEC, jamais une
  // seconde. Nulle tant que ses entrées ne sont pas toutes lues, ou toutes années confondues : le tableau reste alors à plat.
  const numerotationBrute: NumerotationFec | null =
    typeof anneeFilter !== 'number' || ventesDesExports === null || operationsDuFec === null || ecrituresLibresDesExports === null ? null
      : fecValide ?? (champsDuFec === null ? null : numeroterFec(
        ecrituresFiltrees, piecesValideesAuxEcritures, categories, aNouveauxExercice, modele, lignesBancaires,
        ventesDesExports.ecritures, operationsDuFec, champsDuFec, ecrituresLibresDesExports,
      ))
  const numerotationDuFec = (): { contenu: string; numerotation: NumerotationFec } | null => {
    const brute = numerotationBrute
    const rendue = brute === null ? null : numerotationRendue(brute)
    return rendue === null ? null : { contenu: formaterFec(rendue, lettrage, modele.mode), numerotation: rendue }
  }
  // Les pièces que l'exercice validé cite sans empreinte de dépôt : le paquet d'archive les prendra marquées « non vérifiée »
  // (INAL3-Q1), et son bouton le dit avant le clic. Comptées sur les pièces validées lues ici (une pièce citée l'est
  // toujours : `garder_piece_validee`) ; la lecture du paquet relit tout au clic. Les pièces que l'inventaire de l'exercice scelle
  // (INV3-Q1 (A)) n'y comptent pas : l'onglet ne lit pas l'inventaire, la lecture du paquet les compte au clic, et le message qui
  // suit le téléchargement redit le nombre exact.
  const sansEmpreinteAuPaquet = exerciceValideAffiche
    ? piecesSansEmpreinte(
      piecesValidees,
      piecesCiteesParLExercice(ecrituresFiltrees.filter((e) => e.statut === 'validee'), immobilisations, INVENTAIRE_DU_PAQUET_SANS_OBJET),
    ).length
    : 0
  // LE LETTRAGE des comptes de tiers (lib/lettrage.ts), calculé sur TOUT le brouillon et non sur l'exercice affiché :
  // une facture de décembre réglée en janvier porte le même code dans les deux FEC. Il ne se fige pas avec l'exercice —
  // il dit l'état des comptes de tiers au jour de l'export, le FEC validé compris. Les lettrages faits à la main y
  // prennent leur place quand ils tiennent encore, revérifiés sur les pièces que le FEC lit : celles qui sont validées.
  // Le 411 d'une vente facturée s'y lettre par facture (étape VF4c2) ; et ce qui ne se lettre pas se dit dans la section des
  // ventes facturées, facture par facture.
  // Sur les pièces LUES : un lettrage fait à la main ne s'applique qu'entre pièces d'un même tiers, il n'en écrit aucun (la règle
  // du tiers en santé ne change que ce qui s'imprime, PATIENT-FEC-Q1).
  const lettrage = lettrages(ecritures, piecesValidees, lettragesManuels, modele, ventesDesExports ?? SANS_VENTE_FACTUREE)
  const lettrageDesFactures = new Map([...lettragesDesFactures(ecritures, ventesDesExports ?? SANS_VENTE_FACTUREE, modele, lettrage)]
    .map(([id, l]) => [id, phraseDuLettrage(l)]))
  // En engagement seulement : en trésorerie, rien ne se lettre, et une lecture ratée de ces lignes ne change rien.
  const lettragesManquants = modele.mode === 'engagement' ? lettragesIncomplets : null
  // Ce qui retient « Exporter FEC », et avec lui « FEC et sa description » (LPF-021) : un FEC qui ne peut pas se calculer
  // en entier ne part pas, ni seul ni décrit.
  const fecImpossible = typeof anneeFilter !== 'number' || (ecrituresFiltrees.length === 0 && aNouveauxExercice.length === 0)
    || brouillonIncomplet !== null || aNouveauxIncomplets !== null || reportesIncomplets !== null
    || lettragesManquants !== null || ventesIndisponibles !== null || caisseIndisponible !== null
    || (champsBncIndisponibles !== null && fecValide === null) || libresIndisponibles !== null || tiersNonLu !== null
  // La raison de ce refus, dite avant le clic sur « Exporter FEC » et « FEC et sa description » : la première qui retient.
  const raisonDuFecRetenu: string | null =
    brouillonIncomplet
      ? `Brouillon lu incomplètement (${brouillonIncomplet}) — un FEC amputé ne peut pas le dire, le format n'a pas de place pour ça.`
      : aNouveauxIncomplets
      ? `À-nouveaux lus incomplètement (${aNouveauxIncomplets}) — le FEC s'ouvrirait sur une ouverture amputée.`
      : reportesIncomplets
      ? `Soldes reportés lus incomplètement (${reportesIncomplets}) — le FEC s'ouvrirait sur une ouverture amputée.`
      : lettragesManquants
      ? `Lettrages faits à la main lus incomplètement (${lettragesManquants}) — une facture lettrée paraîtrait ouverte dans le FEC.`
      : ventesIndisponibles
      ? `Ventes facturées non lues en entier (${ventesIndisponibles}) — leurs écritures sortiraient du FEC sans qu’il puisse le dire.`
      : caisseIndisponible
      ? `Caisse non lue en entier (${caisseIndisponible}) — ses opérations sortiraient du FEC sans qu’il puisse le dire.`
      : champsBncIndisponibles && !fecValide
      ? `Les champs d’un BNC en trésorerie ne peuvent pas se calculer (${champsBncIndisponibles}) — une valeur manquerait au FEC sans qu’il puisse le dire.`
      : libresIndisponibles
      ? `Les écritures de l’expert-comptable ne sont pas lues en entier (${libresIndisponibles}) — elles sortiraient du FEC sans qu’il puisse le dire.`
      : tiersNonLu
      ? phraseDuTiersNonLu(tiersNonLu)
      : typeof anneeFilter !== 'number' ? "Sélectionnez une année ci-dessus — le FEC est un fichier par exercice."
      : ecrituresFiltrees.length === 0 && aNouveauxExercice.length === 0
      ? `Aucune écriture ni ouverture dans l’exercice ${anneeFilter} : le FEC serait vide.`
      : null
  // Celui-ci, en revanche, porte sur l'exercice EXPORTÉ : c'est ce fichier-là qui partira amputé. Pour un exercice
  // validé, ce que sa numérotation figée ne porte pas — qui ne peut pas exister, la base refusant la validation tant
  // qu'une écriture de l'exercice reste proposée, et qui se voit donc plutôt que de se cacher.
  //
  // Les lignes d'une vente facturée que le FEC RATTACHE à leur écriture composée y sont ; les autres — une source « à
  // réécrire » ou « à retirer », que la section des ventes facturées dit — restent hors du fichier, et le badge les compte à
  // part (`ventesHorsFec`) : un chiffre seul enverrait chercher une pièce supprimée qui n'existe pas.
  // Les lignes d'une vente facturée, ici, sont aussi celles d'un mouvement que la section liste comme source — un mouvement
  // déclassé qui garde ses lignes (R3), qu'elle dit « à retirer » : le badge les compte avec elle.
  const ventesRattachees = rattachementDesVentes(ecrituresFiltrees, ventesDesExports?.ecritures ?? [])
  const mouvementsDesSources = new Set([...mouvementsDesVentes, ...(etatsVentes?.etat === 'lus'
    ? etatsVentes.sources.flatMap((x) => (x.source.genre === 'mouvement' ? [x.source.ligneBancaireId] : [])) : [])])
  const ventesHorsFec = fecValide ? 0
    : ecrituresFiltrees.filter((e) => ligneDUneVenteFacturee(e, mouvementsDesSources) && !ventesRattachees.has(e.id)).length
  const horsFec = fecValide
    ? {
      nb: fecValide.horsFec.length,
      debit: fecValide.horsFec.filter((e) => e.sens === 'debit').reduce((somme, e) => somme + e.montant, 0),
      credit: fecValide.horsFec.filter((e) => e.sens === 'credit').reduce((somme, e) => somme + e.montant, 0),
    }
    : absenceFec(ecrituresFiltrees.filter((e) => !ventesRattachees.has(e.id)), idsJustifies)
  // Les mouvements affectés dont l'écriture n'est plus celle que leur catégorie produirait — le compte
  // de la catégorie a changé depuis, ou la recette d'un dossier qui a cessé d'être assujetti porte encore
  // sa TVA (voir lib/affectationBanque.ts).
  const affectesPerimes = mouvementsAffectesDesynchronises(ecritures, mouvementsAffectes(lignesBancaires, categories, assujettiTva), frontiere, modele.plan, banques)
  // Les mouvements ventilés dont l'écriture n'est plus celle que leurs parts produiraient — le compte d'une
  // catégorie a changé depuis (voir lib/ventilationBanque.ts). Sur des parts lues EN ENTIER seulement : une
  // part non lue ferait passer une ventilation pour incohérente, donc la tairait ici.
  const ventilesPerimes = ventilationsIncompletes ? [] : mouvementsVentilesDesynchronises(ecritures, lignesBancaires, ventilations, categories, modele, assujettiTva, frontiere, banques)
  // Les mouvements écrits sur un compte de bilan dont l'écriture ne suit plus leur compte — DÉFENSIF : la base écrit le
  // compte et l'écriture ensemble (voir lib/compteDeBilan.ts). Un contrôle qui parle trop se corrige ; celui qui se tait
  // ne se voit pas.
  const bilanPerimes = mouvementsSurUnCompteDeBilanDesynchronises(ecritures, lignesBancaires, frontiere, modele.plan, banques)
  // Les déclarations de TVA dont la liquidation ne suit plus ce qu'elles ont enregistré, et les mouvements qui en paient
  // une dont l'écriture ne suit plus leur montant — DÉFENSIF tous deux : la base les écrit ensemble (lib/liquidationTva.ts).
  // Une déclaration lue se juge sur elle-même, quelles que soient les autres : sur une lecture partielle, celles qui
  // manquent ne sont simplement pas jugées — le bandeau le dit —, et le paiement d'une déclaration non lue ne se réécrit
  // pas, son écriture se composant avec elle.
  const liquidationsPerimees = liquidationsDesynchronisees(ecritures, declarationsTva, frontiere, modele.plan)
  const paiementsTvaPerimes = paiementsTvaDesynchronises(ecritures, lignesBancaires, frontiere, modele.plan, banques)
  const declarationById = (id: string | null) => (id ? declarationsTva.find((d) => d.id === id) ?? null : null)
  const pieceById = (id: string) => piecesValidees.find((p) => p.id === id) ?? null

  // Export de la piste d'audit de l'exercice (voir lib/pisteAudit.ts) : depuis chaque écriture, le
  // justificatif et l'opération bancaire réelle, et dans l'autre sens les justificatifs validés que
  // rien ne comptabilise. C'est ce qu'un vérificateur demande à produire, et c'est un fichier — pas
  // un écran : il part par e-mail, il se relit hors de l'application.
  //
  // Il relit les mouvements bancaires en entier à ce moment-là, sur ce clic : `lignesBancaires`
  // ci-dessus est volontairement restreint aux lignes rapprochées (c'est ce dont la génération et les
  // mouvements affectés ont besoin), et une piste d'audit bâtie sur un jeu restreint annoncerait des
  // mouvements manquants qui existent.
  //
  // Le même contenu entre au paquet d'archive d'un exercice validé (ligne 44, INAL3c) : `contenuDeLaPisteAudit` le produit
  // pour les deux, et lève sur toute lecture partielle — l'export s'annule, le paquet ne se fabrique pas.
  async function contenuDeLaPisteAudit(annee: number, ventes: VentesFactureesDesExports): Promise<string> {
    // Une lecture dont l'échec ressemble à un résultat vide se vérifie comme une écriture : sans
    // ce contrôle, un refus RLS produirait un export où CHAQUE contrepartie annonce un mouvement
    // absent — un fichier faux, et qui a l'air complet.
    const mouvements = await lireTout<LigneBancaire>((debut, fin) =>
      supabase.from('lignes_bancaires').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('date').order('id').range(debut, fin),
    )
    if (!mouvements.complete) {
      throw new Error(
        `Les mouvements bancaires n'ont pas pu être lus en entier (${mouvements.motif}). ` +
        "L'export est annulé : une piste d'audit bâtie sur une lecture partielle annoncerait " +
        'manquants des mouvements qui existent.',
      )
    }
    // Les lignes du cadre 7, lues sur ce clic comme les mouvements : elles nomment le véhicule et le
    // kilométrage de chaque forfait kilométrique (lib/forfaitKilometrique.ts), et rien d'autre sur cet
    // écran n'en a besoin. Lues en partie, un forfait se dirait « véhicule hors du jeu chargé » — l'export
    // se refuse plutôt.
    const vehicules = await lireTout<VehiculeDossier>((debut, fin) =>
      supabase.from('vehicules').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('annee').order('id').range(debut, fin),
    )
    if (!vehicules.complete) {
      throw new Error(
        `Les véhicules du cadre 7 n'ont pas pu être lus en entier (${vehicules.motif}). ` +
        "L'export est annulé : un forfait kilométrique y perdrait le véhicule et le kilométrage qui le justifient.",
      )
    }
    // L'exercice d'une pièce est celui de son paiement, sa date de facture à défaut — celui où ses
    // écritures sont datées (lib/rattachement.ts) ; sans quoi une facture de décembre réglée en
    // janvier figurerait dans la piste de décembre comme un justificatif que rien ne comptabilise.
    // En engagement, celui de sa facture, où son écriture de facture est datée.
    // Une pièce que rien ne date n'appartient à aucun exercice : elle est jointe à chacun, et la
    // colonne « Ce qui manque » le dit (voir lib/pisteAudit.ts) plutôt que de la taire.
    // La règle du tiers des pièces pas encore lue (le drapeau levé) : la piste nommerait peut-être le tiers d'une pièce « autre ».
    if (tiersNonLu !== null) throw new Error(phraseDuTiersNonLu(tiersNonLu))
    const piecesExercice = piecesValideesAuxEcritures.filter((p) => {
      const parts = rattachements(p, paiements.get(p.id) ?? [], modele.mode)
      return parts.some((r) => r.date === null) || anneesDesRattachements(parts).includes(annee)
    })
    // Les factures d'acquisition se cherchent parmi TOUTES les pièces validées : un bien acheté un autre
    // exercice s'amortit dans celui-ci, et sa facture est la preuve de sa dotation.
    // Les preuves des factures d'un dossier qui a basculé (étape VF4c2) : l'empreinte de l'exemplaire désigné, ou du CII
    // transmis, que la piste cite pour chaque ligne d'une facture. Lues sur ce clic, comme le relevé ; lues en partie,
    // l'export se refuse — une empreinte non lue passerait pour absente.
    const preuves = ventesParLesFactures
      ? await lireLesJustificatifsDesVentes(dossierId)
      : { etat: 'lue' as const, exemplaires: [], transmissions: [] }
    if (preuves.etat !== 'lue') {
      throw new Error(
        `Les preuves des factures n'ont pas pu être lues en entier (${preuves.motif}). ` +
        "L'export est annulé : une piste d'audit dirait absente l'empreinte d'un exemplaire qu'elle n'a pas lu.",
      )
    }
    // Les opérations de la caisse (étape C9a) : la ligne de caisse d'une pièce payée en espèces cite son paiement. Pas encore
    // revenues ou lues en partie, l'export se refuse — un paiement se dirait « hors du jeu chargé » —, mais seulement quand
    // un tel paiement peut exister (`paiementsDeLaCaisse` nuls) : tant que la migration n'est pas en base, la piste est
    // celle d'hier, et ne cite aucune opération.
    if (ecrituresLibresDesExports === null) {
      throw new Error(
        `Les écritures de l'expert-comptable n'ont pas pu être lues en entier (${motifDesEcrituresLibres(lectureLibres) ?? 'pas encore lues'}). ` +
        "L'export est annulé : une piste d'audit dirait sans justificatif une écriture libre qu'elle n'a pas lue.",
      )
    }
    if (paiementsDeLaCaisse === null) {
      throw new Error(
        `La caisse du dossier n'a pas pu être lue en entier (${caisseNonLue}). ` +
        "L'export est annulé : une piste d'audit dirait introuvable le paiement en espèces d'une pièce.",
      )
    }
    // LE PAIEMENT DE L'ASSURANCE MALADIE ASSOCIÉ À UN CRÉDIT (conception 53, NOE6 ; NOE-Q7, NOE-E3) : la colonne du justificatif
    // de son écriture le cite — la journée comptable et le nombre de factures, aucun nom, aucune référence. Lu sur ce clic ; lu en
    // partie ou refusé, l'export se refuse (deux exports du même brouillon diraient autre chose). Les drapeaux baissés ou le
    // module fermé, aucune lecture : la piste d'hier. Le FEC ne lit rien de ceci.
    const moduleAssuranceMaladie = estOuvert('assurance_maladie', modulesOuverts)
    const citations = citationsDeLaPiste(CONTROLES_ASSURANCE_MALADIE_PREVUS, moduleAssuranceMaladie,
      controlesOfferts(CONTROLES_ASSURANCE_MALADIE_PREVUS) && moduleAssuranceMaladie
        ? await lireLesPaiementsAssuranceMaladie(dossierId, 'cabinet') : null)
    if (citations.etat === 'refusee') {
      throw new Error(
        `Les paiements de l'assurance maladie n'ont pas pu être lus en entier (${citations.motif}). ` +
        "L'export est annulé : la piste d'audit tairait le paiement qui justifie un crédit du relevé.",
      )
    }
    // LA PART PERSONNELLE DES PIÈCES (conception 64, § 8, point 3) : la piste la cite sur les lignes de sa pièce. Non lue — le
    // drapeau levé, des pièces lues sans la colonne —, l'export se refuse : la piste tairait d'où vient une ligne au compte de
    // l'exploitant. Absentes le drapeau baissé : la piste d'hier.
    if (partsDesPieces === null) throw new Error(`${MOTIF_DES_PARTS_PERSONNELLES} L'export de la piste d'audit est annulé.`)
    // LE SOLDE D'OUVERTURE D'UN COMPTE BANCAIRE AJOUTÉ (BANQUENEUF3-Q1 (A)) : la piste cite la période et le solde initial du relevé
    // dont la base l'a lu, lus sur ce clic quand l'exercice en porte un ; lus en partie, l'export se refuse. Le drapeau baissé, aucune
    // ligne n'en est un, et rien ne se lit.
    const lectureDesReleves = ecrituresFiltrees.some(estUneLigneDuSoldeDOuverture)
      ? await lireLesRelevesDesSoldesDOuverture(dossierId) : { etat: 'sans_objet' as const }
    if (lectureDesReleves.etat === 'illisible') {
      throw new Error(
        `Les relevés contrôlés n'ont pas pu être lus en entier (${lectureDesReleves.motif}). ` +
        "L'export est annulé : la piste d'audit tairait le relevé qui justifie le solde d'ouverture d'un compte bancaire ajouté.",
      )
    }
    return genererPisteAuditCsv(citerLesPaiementsDansLaPiste(pisteAudit(
      ecrituresFiltrees, piecesExercice, mouvements.lignes, aNouveauxExercice,
      {
        ouverture: aNouveauxIncomplets !== null ? null : ouverture,
        // La pièce citée d'une écriture libre, quel que soit son statut (ELQ8-Q1 (B)) : jointe aux validées, où la piste la cherche.
        immobilisations, factures: [...piecesValideesAuxEcritures, ...piecesCiteesParDesEcrituresLibres(
          piecesAuxEcritures(piecesDuDossier.filter((p) => p.statut !== 'validee'), tiersDesPieces.regle),
          ecrituresLibresDesExports.etat === 'lues' ? ecrituresLibresDesExports.ecritures : [],
        )], vehicules: vehicules.lignes,
        ventes: { ...ventes, exemplaires: preuves.exemplaires, transmissions: preuves.transmissions, piecesCitees },
        caisse: operationsDuFec ?? OPERATIONS_DE_CAISSE_ABSENTES,
        plan: modele.plan, banques, ecrituresLibres: ecrituresLibresDesExports,
        ...(lectureDesReleves.etat === 'lus' ? { relevesDesSoldesDOuverture: lectureDesReleves } : {}),
      },
      partsDesPieces,
    ), ecrituresFiltrees, citations))
  }

  // La piste d'audit du paquet d'archive : son refus est un état, jamais une exception (le bouton du paquet le dit).
  async function pisteAuditDuPaquet(annee: number): Promise<PisteDuPaquet> {
    if (anneeFilter !== annee) return { etat: 'refusee', motif: 'l’exercice affiché a changé' }
    if (ventesDesExports === null) return { etat: 'refusee', motif: 'les ventes facturées ne sont pas encore lues' }
    try {
      return { etat: 'produite', contenu: await contenuDeLaPisteAudit(annee, ventesDesExports) }
    } catch (err) {
      return { etat: 'refusee', motif: messageErreur(err, 'la piste d’audit n’a pas pu se produire.') }
    }
  }

  async function exporterPisteAudit() {
    if (typeof anneeFilter !== 'number' || ventesDesExports === null || exportPisteEnCours.current) return
    exportPisteEnCours.current = true
    setExportPiste(true)
    setError(null)
    try {
      const contenu = await contenuDeLaPisteAudit(anneeFilter, ventesDesExports)
      telechargerTexte(nomFichierPisteAudit(dossierNom, anneeFilter), contenu)
    } catch (err) {
      setError(messageErreur(err, "L'export de la piste d'audit a échoué."))
    } finally {
      exportPisteEnCours.current = false
      setExportPiste(false)
    }
  }

  // Reprend les écritures d'une pièce d'après ses montants actuels — jamais automatique, seulement sur
  // ce clic explicite. TOUT, dans les deux modèles : la charge ou la facture, et les lignes de banque, qui
  // se déduisent des paiements — une contrepartie par paiement en trésorerie, un règlement par paiement en
  // engagement (lib/ecritures.ts). Les reprendre ne perd rien, et c'est ce qui complète une pièce payée en
  // plusieurs fois, ou réglée en partie par un virement groupé, dont le rapprochement n'avait écrit qu'une
  // contrepartie ; en engagement, ce qui répare un règlement resté sur l'ancien compte de tiers.
  //
  // SUSPENDUE SUR UNE LECTURE PARTIELLE, comme la génération : les paiements datent la charge en
  // trésorerie et décident des lignes de banque dans les deux modèles — lus à moitié, régénérer daterait
  // mal, ou SUPPRIMERAIT des contreparties qui existent.
  //
  // Sur la cible de la génération (`piecesAComptabiliser`) : le compte de la catégorie, ou celui du bien
  // pour la facture d'une immobilisation — c'est ce qui fait passer sur le compte du bien l'écriture d'une
  // pièce immobilisée après coup.
  async function regenererEcriture(piece: Piece) {
    const cible = aComptabiliser.find((a) => a.piece.id === piece.id)
    if (!cible || brouillonIncomplet !== null || sourcesNonLues !== null || caisseNonLue !== null || partsNonLues !== null || tiersNonLu !== null || regenerationsEnCours.current.has(piece.id)) return
    // Le bien d'une ouverture lue en partie : on ne sait pas s'il est repris (voir `biensSansOuverture`).
    if (cible.immobilisation && aNouveauxIncomplets !== null) return
    // La banque d'un paiement qui ne se sait pas (MCB5, quatrième partie) : rien ne se retire ni ne s'écrit — la contrepartie
    // irait sur un 512 qui n'est peut-être pas celui du compte de son mouvement, et la base ne la vérifie pas.
    const refusDeBanque = refusDesBanquesDesPaiements(paiements.get(piece.id) ?? [], banques)
    if (refusDeBanque !== null) {
      setError(refusDeBanque)
      return
    }
    // Une pièce que sa part personnelle retient (conception 64, § 8, point 3) : rien ne se retire ni ne s'écrit.
    // PARTNDF-Q1 (A) : la note de l'exploitant à part qu'un ancien rapprochement fait payer par le relevé, retenue de même.
    const refusDeLaPart = refusDeLaPartPersonnelle(piece, parts, assujettiTva, modele)
      ?? refusDeLaNoteRembourseeAvecSaPart(piece, paiements.get(piece.id) ?? [], parts, assujettiTva, modele.mode)
    if (refusDeLaPart !== null) {
      setError(refusDeLaPart)
      return
    }
    regenerationsEnCours.current.add(piece.id)
    setRegenerating(piece.id)
    setError(null)
    // Retirer, puis écrire : deux requêtes. Si la seconde échoue, l'écriture d'avant n'est plus en base — le message le dit, et
    // l'écran se relit, plutôt que de la montrer encore « à régénérer » (relecture du 12/12/2026).
    let retiree = false
    try {
      // RELUES JUSTE AVANT DE LES REPRENDRE (les courses du 24/12/2026, lib/relectureAvantDEcrire.ts) : retirer puis écrire sont
      // deux requêtes, et deux « Régénérer » de la même pièce, de deux onglets, entrelacés, laissent ses lignes deux fois. Celles
      // que la base porte se relisent et se comparent à celles que l'écran a lues : changées depuis, rien n'est retiré ni écrit.
      const relues = await lireTout<{ id: string }>((debut, fin) =>
        supabase.from('ecritures_brouillon').select('id', { count: 'exact' })
          .eq('dossier_id', dossierId).eq('piece_id', piece.id).order('id').range(debut, fin),
      )
      // Dite, jamais levée : rien n'est retiré, et le `catch` dirait d'une connexion coupée l'écriture « peut-être retirée ».
      if (!relues.complete) {
        setError(phraseDeLaRelectureIncomplete('regenerer', relues.motif ?? ''))
        return
      }
      if (!memesLignes(ecritures.filter((e) => e.piece_id === piece.id), relues.lignes)) {
        setError(ECRITURES_DE_LA_PIECE_CHANGEES)
        await load()
        return
      }
      // La part d'un exercice validé ne se retire ni ne se réécrit — la base le refuse (lib/validationExercice.ts) :
      // seule la part datée après la frontière se reprend, et c'est exactement ce que le contrôle compare.
      const { error: deleteError } = frontiere === null
        ? await supabase.from('ecritures_brouillon').delete().eq('piece_id', piece.id)
        : await supabase.from('ecritures_brouillon').delete().eq('piece_id', piece.id).gt('date', frontiere)
      if (deleteError) throw deleteError
      retiree = true
      // GEN-Q3 (A) : une pièce qui ATTEND SON PAIEMENT (`attendSonPaiement`, DEMO2-Q4) ne s'écrit pas — « Régénérer » retire
      // l'écriture qu'un paiement défait lui a laissée, sans rien réécrire : la génération qui suivra son paiement l'écrira.
      // La cible ENTIÈRE, comme la génération : recomposée champ par champ, elle perdait la marque `paiementsSeuls` de la pièce
      // citée par une facture reprise (A8c4), et « Régénérer » réécrivait à sa date le reste que le registre de la reprise règle.
      const lignes = attendSonPaiement(piece, cible, paiements.get(piece.id) ?? [], modele) ? [] : lignesOuvertes(lignesPourPiece(
        dossierId, pieceAuxEcritures(piece, tiersDesPieces.regle), cible, assujettiTva, paiements.get(piece.id) ?? [], modele,
        banques, parts,
      ), frontiere)
      // Une pièce dont tout tombe désormais dans un exercice validé n'a plus rien à écrire : la génération la nomme.
      if (lignes.length > 0) {
        const { error: insertError } = await supabase.from('ecritures_brouillon').insert(lignes)
        if (insertError) throw insertError
      }
      // Relu AVANT de relâcher le verrou de la pièce (relecture adverse du 12/12/2026), comme la génération.
      await load()
    } catch (err) {
      // Une connexion coupée (relecture adverse du 12/12/2026) : la requête a pu aboutir sans que sa réponse revienne — la
      // nouvelle écriture est peut-être en base, l'ancienne peut-être retirée. Jamais « n’a pas pu », jamais l'anglais du
      // navigateur ; l'écran se relit dans les deux cas.
      const coupure = estUneCoupureDuReseau(err)
      if (retiree) {
        setError(coupure
          ? 'L’écriture d’avant de cette pièce est retirée ; la connexion à internet s’est coupée avant la réponse sur la nouvelle : elle est peut-être écrite. L’écran est relu : une fois le réseau revenu, relancez « Régénérer » ou « Générer les écritures manquantes », selon ce qu’il propose.'
          : phraseDuRefusALaRegeneration(err, banques)
            ?? `L’écriture d’avant de cette pièce est retirée, mais la nouvelle n’a pas pu s’écrire : ${messageErreur(err, 'l’écriture a été refusée.')} L’écran est relu : relancez « Régénérer » ou « Générer les écritures manquantes », selon ce qu’il propose.`)
        await load()
      } else {
        setError(gesteDuCabinetCoupe(err, 'l’écriture d’avant de cette pièce est peut-être retirée') ?? messageErreur(err))
        if (coupure) await load()
      }
    } finally {
      regenerationsEnCours.current.delete(piece.id)
      setRegenerating(null)
    }
  }

  // Réécrit l'écriture d'un mouvement affecté sur le compte ACTUEL de sa catégorie, par la même fonction
  // que l'affectation (`affecter_mouvement_bancaire`), qui remplace l'écriture précédente dans la même
  // transaction. Sur ce clic seulement, comme « Régénérer ». Le taux est celui qui s'applique AUJOURD'HUI
  // (`MouvementAffecte.taux`) : une recette d'un dossier qui a cessé d'être assujetti se réécrit au TTC, et
  // la base refuserait le taux gardé. Celle d'un dossier devenu assujetti qui n'en a pas est refusée : son
  // taux se choisit dans la fiche du mouvement, rien ne le devine.
  async function reaffecter(m: MouvementAffecte) {
    if (reaffectationsEnCours.current.has(m.ligne.id)) return
    const refus = refusAffectation(m.ligne, m.categorie, assujettiTva, m.taux)
    if (refus || !m.categorie.compte_comptable) {
      setError(refus ?? `La catégorie « ${m.categorie.libelle} » n’a pas de compte.`)
      return
    }
    const duMouvement = planDuMouvement(modele.plan, m.ligne, banques)
    if ('refus' in duMouvement) { setError(duMouvement.refus); return }
    reaffectationsEnCours.current.add(m.ligne.id)
    setReaffectation(m.ligne.id)
    setError(null)
    try {
      const { error: rpcError } = await supabase.rpc('affecter_mouvement_bancaire', {
        p_ligne_bancaire_id: m.ligne.id,
        p_categorie_id: m.categorie.id,
        p_ecritures: ecritureDuMouvement(m.ligne, m.categorie.compte_comptable, m.taux, duMouvement.plan),
        p_taux_tva: m.taux,
      })
      if (rpcError) throw rpcError
      // Relu AVANT de relâcher le verrou : le panneau porte encore le mouvement tant que la relecture
      // n'est pas revenue.
      await load()
    } catch (err) {
      setError(messageErreur(err, 'Le mouvement n’a pas pu être réaffecté.'))
      // Une connexion coupée (relecture adverse du 12/12/2026) : la fonction remplace l'écriture, donc un second clic ne double rien,
      // mais la base a pu l'écrire sans que la réponse revienne — l'écran se relit AVANT de relâcher le verrou, comme après un succès.
      if (estUneCoupureDuReseau(err)) await load()
    } finally {
      reaffectationsEnCours.current.delete(m.ligne.id)
      setReaffectation(null)
    }
  }

  // Réécrit l'écriture d'un mouvement ventilé depuis ses parts, sur les comptes ACTUELS de leurs catégories,
  // par la même fonction que la ventilation (`ventiler_mouvement_bancaire`), qui remplace les parts et
  // l'écriture dans la même transaction — les parts renvoyées sont celles qu'on a lues, avec le seul taux qui
  // s'applique aujourd'hui (`partsAReecrire`). Sur ce clic seulement, comme « Réaffecter », et jamais sur des
  // parts lues en partie : il les remplacerait.
  async function reecrireVentilation(ligne: LigneBancaire) {
    if (ventilationsIncompletes || reaffectationsEnCours.current.has(ligne.id)) return
    const parts = partsAReecrire(ventilations.filter((v) => v.ligne_bancaire_id === ligne.id), categories, assujettiTva)
    const refus = refusVentilation(ligne, parts, categories, assujettiTva)
    const duMouvement = modeleDuMouvement(modele, ligne, banques)
    if (!refus && 'refus' in duMouvement) { setError(duMouvement.refus); return }
    const ecriture = refus || 'refus' in duMouvement ? null : ecritureDeLaVentilation(ligne, parts, categories, duMouvement.modele, assujettiTva)
    if (!ecriture) {
      setError(refus ?? 'Une part n’a plus de compte de charge ou de produit : modifiez la ventilation depuis la fiche du mouvement, dans Banque.')
      return
    }
    reaffectationsEnCours.current.add(ligne.id)
    setReaffectation(ligne.id)
    setError(null)
    try {
      const { error: rpcError } = await supabase.rpc('ventiler_mouvement_bancaire', {
        p_ligne_bancaire_id: ligne.id,
        p_parts: parts.map((p) => ({ categorie_id: p.categorie_id, part_personnelle: p.part_personnelle, montant: p.montant, taux_tva: p.taux_tva })),
        p_ecritures: ecriture,
      })
      if (rpcError) throw rpcError
      await load()
    } catch (err) {
      setError(messageErreur(err, 'L’écriture de la ventilation n’a pas pu être réécrite.'))
      if (estUneCoupureDuReseau(err)) await load()
    } finally {
      reaffectationsEnCours.current.delete(ligne.id)
      setReaffectation(null)
    }
  }

  // Réécrit l'écriture d'un mouvement écrit sur un compte de bilan, par la même fonction que son classement
  // (`ecrire_mouvement_compte_bilan`), qui remplace l'écriture dans la même transaction. Sur ce clic seulement, comme
  // « Réaffecter ».
  async function reecrireCompteDeBilan(ligne: LigneBancaire) {
    const compte = ligne.compte_bilan
    if (!compte || reaffectationsEnCours.current.has(ligne.id)) return
    const refus = refusCompteDeBilanDuMouvement(ligne, compte, modele)
    if (refus) { setError(refus); return }
    const duMouvement = planDuMouvement(modele.plan, ligne, banques)
    if ('refus' in duMouvement) { setError(duMouvement.refus); return }
    reaffectationsEnCours.current.add(ligne.id)
    setReaffectation(ligne.id)
    setError(null)
    try {
      const { error: rpcError } = await supabase.rpc('ecrire_mouvement_compte_bilan', {
        p_ligne_bancaire_id: ligne.id,
        p_compte: compte,
        p_ecritures: ecritureDuCompteDeBilan(ligne, compte, duMouvement.plan),
      })
      if (rpcError) throw rpcError
      await load()
    } catch (err) {
      setError(messageErreur(err, 'L’écriture de ce mouvement n’a pas pu être réécrite.'))
      if (estUneCoupureDuReseau(err)) await load()
    } finally {
      reaffectationsEnCours.current.delete(ligne.id)
      setReaffectation(null)
    }
  }

  // Réécrit la liquidation d'une déclaration de TVA depuis ce qu'elle a enregistré, par `ecrire_liquidation_tva`, qui la
  // compare à `liquidation_attendue` et remplace l'écriture dans la même transaction. La déclaration reste celle qui a
  // été déposée : la retirer puis l'enregistrer de nouveau la recalculerait sur les pièces d'aujourd'hui. Sur ce clic
  // seulement, comme « Réaffecter ».
  async function reecrireLiquidation(declaration: DeclarationTva) {
    if (reaffectationsEnCours.current.has(declaration.id)) return
    reaffectationsEnCours.current.add(declaration.id)
    setReaffectation(declaration.id)
    setError(null)
    try {
      const { error: rpcError } = await supabase.rpc('ecrire_liquidation_tva', {
        p_declaration_id: declaration.id,
        p_ecriture: ecritureDeLaLiquidation(declaration, modele.plan),
      })
      if (rpcError) throw rpcError
      await load()
    } catch (err) {
      setError(messageErreur(err, 'La liquidation de cette déclaration n’a pas pu être réécrite.'))
      if (estUneCoupureDuReseau(err)) await load()
    } finally {
      reaffectationsEnCours.current.delete(declaration.id)
      setReaffectation(null)
    }
  }

  // Réécrit l'écriture d'un mouvement qui paie une déclaration de TVA, par la même fonction que son rapprochement
  // (`rapprocher_declaration_tva`), qui remplace le lien et l'écriture dans la même transaction.
  async function reecrirePaiementTva(ligne: LigneBancaire) {
    const declaration = declarationById(ligne.declaration_tva_id)
    if (!declaration || reaffectationsEnCours.current.has(ligne.id)) return
    const refus = refusPaiementTva(ligne, declaration)
    if (refus) { setError(refus); return }
    const duMouvement = planDuMouvement(modele.plan, ligne, banques)
    if ('refus' in duMouvement) { setError(duMouvement.refus); return }
    reaffectationsEnCours.current.add(ligne.id)
    setReaffectation(ligne.id)
    setError(null)
    try {
      const { error: rpcError } = await supabase.rpc('rapprocher_declaration_tva', {
        p_ligne_bancaire_id: ligne.id,
        p_declaration_id: declaration.id,
        p_ecriture: ecritureDuPaiementTva(ligne, duMouvement.plan),
      })
      if (rpcError) throw rpcError
      await load()
    } catch (err) {
      setError(messageErreur(err, 'L’écriture de ce paiement n’a pas pu être réécrite.'))
      if (estUneCoupureDuReseau(err)) await load()
    } finally {
      reaffectationsEnCours.current.delete(ligne.id)
      setReaffectation(null)
    }
  }

  // Le modèle ne se change que tant que le brouillon est vide — et lu en entier : un brouillon lu à
  // moitié peut porter des écritures qu'on ne voit pas, et la base refuserait alors le changement.
  const modeleModifiable = !loading && brouillonIncomplet === null && ecritures.length === 0
  const raisonVerrouModele = loading
    ? 'Lecture du brouillon…'
    : brouillonIncomplet !== null
      ? 'Il ne se change pas sur une lecture partielle du brouillon.'
      : `Il ne se change plus : le brouillon porte ${ecritures.length} ligne${ecritures.length > 1 ? 's' : ''} d’écriture, qui resteraient dans l’ancien modèle.`

  // Ce qui retient le passage en engagement, avant le clic (A8B-Q3) : un dossier qui porte des factures reprises reste en
  // trésorerie — la base le refuse à ces mots —, et une lecture qui n'est pas revenue entière ne le commande pas. Le
  // drapeau baissé, rien.
  const refusEngagement = refusDuPassageEnEngagement(lectureReprises, dossierId, reprisesRetiennentLaTresoreriePrevues())

  async function changerModele(modification: { mode_comptable?: ModeComptable; compte_notes_de_frais?: CompteNotesDeFrais }) {
    if (!modeleModifiable || generationEnCours.current || changementModeleEnCours.current) return
    if (modification.mode_comptable === 'engagement' && modele.mode !== 'engagement' && refusEngagement) {
      setError(refusEngagement)
      return
    }
    changementModeleEnCours.current = true
    setChangementModele(true)
    setError(null)
    try {
      // Le modèle tel que lu se retient, et la ligne rendue se lit (audit du 28/11/2026) : réglé depuis un autre onglet, il
      // était remplacé sans un mot ; une mise à jour que la base n'applique pas ne lève rien.
      // VERS-Q2 (30/11/2026) : la version du dossier se retient aussi, et celle que la base rend se garde — le réglage suivant
      // part d'elle ; sans ligne rendue, le dossier se relit.
      const lu: Record<string, unknown> = {
        mode_comptable: modele.mode, compte_notes_de_frais: modele.compteNotesDeFrais, updated_at: versionDuDossier,
      }
      const { data: regle, error: updateError } = await retenirLaVersionLue(
        supabase.from('dossiers').update(modification).eq('id', dossierId), lu, colonnesRetenues('dossiers', Object.keys(modification)),
      ).select(LIGNE_ECRITE_ET_SA_VERSION).maybeSingle()
      if (updateError) throw updateError
      if (!regle) {
        onDossierARelire()
        throw new Error('Le modèle comptable n’a pas été enregistré : le dossier a changé depuis sa lecture, ou la base ne l’a pas laissé écrire. Il est relu : recommencez.')
      }
      const version = versionRendue(regle)
      onModeleUpdated(version === null ? modification : { ...modification, updated_at: version })
      // Écrit, mais sans sa version rendue : le dossier se relit, plutôt que de garder une version que la base a remplacée.
      if (version === null) onDossierARelire()
    } catch (err) {
      setError(messageErreur(err, 'Le modèle comptable n’a pas pu être enregistré.'))
      // Sans réponse revenue (relecture adverse du 12/12/2026), la base a pu changer le modèle et la version du dossier : la page le
      // relit — sinon l'onglet garde l'ancien modèle, et « Générer » y écrirait des lignes d'un modèle dans un dossier de l'autre.
      if (estUneCoupureDuReseau(err)) onDossierARelire()
    } finally {
      changementModeleEnCours.current = false
      setChangementModele(false)
    }
  }
  // Le compte du dirigeant, dit dans les deux modèles : en trésorerie aussi, ce qu'il a payé de sa poche et ses
  // mouvements personnels passent par un compte qui n'est ni une charge ni une recette (lib/virementPersonnel.ts).
  const comptesPossibles = comptesDuDirigeant(modele.plan)
  // Toujours l'un des trois : le modèle n'admet qu'un compte du dirigeant validé par le plan (`modeleDuDossier`).
  const compteDirigeant = comptesPossibles.find((c) => c.compte === compteDuDirigeant(modele))!

  // Retire du brouillon TOUTES les lignes d'une pièce, contrepartie banque comprise — et c'est la
  // seule forme correcte. N'ôter que la charge laisserait la ligne banque SEULE dans son groupe,
  // c'est-à-dire un groupe qui porte bien une contrepartie et dont le solde n'est pas nul : très
  // exactement ce que `groupesDesequilibres` signale, et que plus aucun geste ne pourrait éteindre.
  // On échangerait une alerte vraie contre une alerte fausse et définitive.
  //
  // Réservé aux deux motifs d'un BIEN, délibérément. Pour les trois autres, l'écriture DOIT exister une
  // fois la pièce corrigée en amont : y offrir « Retirer » permettrait de faire disparaître une charge
  // réelle d'un clic, sans trace.
  //
  // Depuis que l'acquisition s'écrit (lib/ecritures.ts, `piecesAComptabiliser`), ces deux motifs désignent :
  // - la facture d'un bien SANS NATURE : son compte d'immobilisation n'est pas connu, donc ni la génération
  //   ni « Régénérer » ne savent où l'écrire. Retirer l'écriture ôte la charge qu'elle porte encore ; une
  //   fois la nature choisie, la pièce revient parmi celles à comptabiliser et la génération écrit son
  //   acquisition sur le compte du bien. Choisir la nature d'abord, puis régénérer, mène au même endroit en
  //   un geste de moins ;
  // - la facture d'un bien REPRIS, acquis avant l'ouverture du dossier : la balance reprise porte déjà sa
  //   valeur, en classe 2, et ses paiements d'alors sont dans la banque d'ouverture. Rien ne doit s'écrire,
  //   et retirer est le SEUL geste juste.
  //
  // TOUTES, sauf celles d'un exercice VALIDÉ (lib/validationExercice.ts) : la base refuse de les retirer, et la part
  // qu'elles forment s'équilibre seule — en trésorerie chaque paiement y porte sa contrepartie, en engagement la
  // facture porte sa dette. Seule la part d'après la frontière part.
  //
  // Ce que retirer l'écriture d'un exemplaire de facture source emporte, et ce qu'il laisse : la confirmation NOMME la pièce
  // et sa facture. Son rapprochement bancaire, s'il en a un, ne bouge pas — et le mouvement n'a plus d'écriture : il se
  // défait dans Banque, et le mouvement se classe par les encaissements de la facture (G4, étape VF6b, refusera ce
  // rapprochement en base).
  function confirmationDuRetraitDeLExemplaire(piece: Piece, partFigee: boolean): string {
    const facture = lectureDesSources?.etat === 'lue'
      ? lectureDesSources.sources.factures.find((f) => f.id === piece.facture_id) ?? null : null
    const nomDeLaFacture = facture ? `la facture ${facture.numero ?? 'sans numéro'}` : 'sa facture'
    const rapprochee = (paiements.get(piece.id) ?? []).length > 0
    return `Retirer du brouillon l'écriture de « ${piece.tiers ?? piece.nom_fichier} » ? `
      + `Cette pièce est l'exemplaire de ${nomDeLaFacture}, source de sa vente : la vente s'écrit par la facture et ses `
      + 'encaissements, et cette écriture la compte une seconde fois. '
      + (modele.mode === 'engagement'
        ? 'Son produit, sa TVA, sa créance sur le client et ses règlements partent ensemble. '
        : 'Son produit, sa TVA et sa contrepartie banque partent ensemble. ')
      + (partFigee && frontiere ? `Sa part datée d’un exercice validé, au plus tard le ${formatDate(frontiere)}, reste : elle ne se retire plus. ` : '')
      + (rapprochee
        ? 'La pièce et sa désignation ne bougent pas, son rapprochement bancaire non plus : le mouvement n’aura plus '
          + 'd’écriture. Annulez ce rapprochement dans Banque, puis classez le mouvement par les encaissements de la facture.'
        : 'La pièce et sa désignation ne bougent pas : la vente reste comptée par sa facture.')
  }

  // ET L'EXEMPLAIRE D'UNE FACTURE SOURCE (étape VF6a) : sa vente s'écrit par sa facture, et rien ne doit s'écrire de la
  // pièce — retirer est le seul geste juste, comme pour un bien repris. Toutes ses lignes partent, banque comprise ; son
  // rapprochement, s'il en a un, reste, et la confirmation dit ce qu'il laisse.
  //
  // Pas de verrou `useRef` ici, contrairement aux gestes qui DUPLIQUENT : une suppression est
  // idempotente, deux clics retirent les mêmes lignes. `retrait` n'est qu'un état d'affichage.
  async function retirerEcriture({ piece, motif }: EcritureSansObjet) {
    // Une part datée d'un exercice validé ne se retire plus (lib/validationExercice.ts) : la confirmation le dit, et
    // seule la part ouverte part.
    const partFigee = ecritures.some((e) => e.piece_id === piece.id && estFigee(e.date, frontiere))
    if (!window.confirm(motif === 'exemplaire_d_une_facture_source'
      ? confirmationDuRetraitDeLExemplaire(piece, partFigee)
      : `Retirer du brouillon l'écriture de « ${piece.tiers ?? piece.nom_fichier} » ? `
      + (modele.mode === 'engagement'
        ? 'Sa ligne de charge, sa TVA, sa dette envers le fournisseur et ses règlements partent ensemble. '
        : 'Sa ligne de charge, sa TVA et sa contrepartie banque partent ensemble. ')
      + (partFigee && frontiere ? `Sa part datée d’un exercice validé, au plus tard le ${formatDate(frontiere)}, reste : elle ne se retire plus. ` : '')
      + (motif === 'bien_repris'
        ? phraseDuPaiementRetireAvecLeBienRepris(ecritures.filter((e) => e.piece_id === piece.id), modele.plan.fournisseurs_immobilisations,
          PAIEMENT_DE_LA_DETTE_REPRISE_PREVU)
        : '')
      + "La pièce, son rapprochement bancaire et l'immobilisation ne bougent pas : la dépense reste "
      + (motif === 'bien_repris'
        ? "comptée par l'amortissement, et la balance reprise porte déjà son acquisition."
        : "comptée par l'amortissement, et son acquisition s'écrira sur le compte du bien une fois sa nature choisie."),
    )) return
    setRetrait(piece.id)
    setError(null)
    try {
      const { error: deleteError } = frontiere === null
        ? await supabase.from('ecritures_brouillon').delete().eq('piece_id', piece.id)
        : await supabase.from('ecritures_brouillon').delete().eq('piece_id', piece.id).gt('date', frontiere)
      if (deleteError) throw deleteError
      load()
    } catch (err) {
      setError(messageErreur(err))
      // Une connexion coupée : la suppression a pu aboutir sans que sa réponse revienne — l'écran se relit, plutôt que de proposer
      // encore « Retirer » sur une écriture peut-être déjà partie (relecture adverse du 12/12/2026).
      if (estUneCoupureDuReseau(err)) await load()
    } finally {
      setRetrait(null)
    }
  }

  const piecesSansTva = calculerPiecesSansTva(piecesValidees, assujettiTva)
  const piecesSansCategorie = piecesValideesSansCategorie(piecesValidees, pieceIdsImmobilisees, sourcesDesControles)
  // Cet onglet ne charge que les pièces VALIDÉES : ce sont donc les TVA fausses déjà figées dans une
  // écriture et parties en déduction. Les autres se voient en amont, dans Justificatifs, là où on
  // peut encore les corriger avant de valider.
  const tvaImpossible = piecesTvaImpossible(piecesValidees)


  return (
    <>
      <BrouillonBanner valideLe={exerciceValideAffiche?.valide_le ?? null} />

      {/* Le modèle comptable : un choix offert tant que le brouillon est vide — c'est là qu'il se prend,
          avant la première génération —, une ligne qui le rappelle ensuite. Des BOUTONS et non des
          boutons radio : sur un groupe radio qui a le focus, les flèches du clavier changent la valeur,
          donc l'enregistreraient — le piège déjà payé sur la liste déroulante du rapprochement. */}
      <div className="card" style={{ marginBottom: 20 }}>
        <h3 style={{ marginTop: 0 }}>Modèle comptable</h3>
        {modeleModifiable ? (
          <>
            <p className="muted" style={{ marginTop: -8 }}>
              Il décide des comptes de toutes les écritures du dossier. Il ne se change que tant que le
              brouillon est vide : c'est donc avant la première génération qu'il se choisit.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              {(['tresorerie', 'engagement'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  // Le libellé entier passe à la ligne : sur un téléphone, « Comptabilité de trésorerie (recettes encaissées, dépenses
                  // payées) » sortait de 74 px du panneau (le premier jour d'un dossier neuf, parcoursDuCabinetNeuf.mjs, 19/12/2026).
                  className={`btn btn-sm btn-qui-passe-a-la-ligne ${modele.mode === mode ? 'btn-primary' : 'btn-outline'}`}
                  aria-pressed={modele.mode === mode}
                  disabled={changementModele || generating || (mode === 'engagement' && modele.mode !== 'engagement' && refusEngagement !== null)}
                  onClick={() => { if (modele.mode !== mode) changerModele({ mode_comptable: mode }) }}
                >
                  {LIBELLES_MODE[mode]}
                </button>
              ))}
            </div>
            {modele.mode !== 'engagement' && refusEngagement && (
              <p className="muted" role="note" style={{ margin: '0 0 8px' }}>{typo(refusEngagement)}</p>
            )}
            <p className="muted" style={{ margin: 0 }}>{typo(EXPLICATIONS_MODE[modele.mode])}</p>
            {modele.mode === 'engagement' && (
              <div style={{ marginTop: 14 }}>
                <strong>Note de frais payée personnellement par le dirigeant</strong>
                <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {comptesPossibles.map((c) => (
                    <li key={c.compte}>
                      <button
                        type="button"
                        className={`btn btn-sm btn-qui-passe-a-la-ligne ${modele.compteNotesDeFrais === c.compte ? 'btn-primary' : 'btn-outline'}`}
                        aria-pressed={modele.compteNotesDeFrais === c.compte}
                        disabled={changementModele || generating}
                        onClick={() => { if (modele.compteNotesDeFrais !== c.compte) changerModele({ compte_notes_de_frais: c.compte }) }}
                      >
                        {c.libelle}
                      </button>
                      <p className="muted" style={{ margin: '4px 0 0' }}>{typo(c.explication)}</p>
                    </li>
                  ))}
                </ul>
                {/* Le même compte, parce que c'est la même personne : deux comptes pour le dirigeant
                    partageraient ce qu'on lui doit en deux moitiés (lib/virementPersonnel.ts). */}
                <p className="muted" style={{ margin: '10px 0 0' }}>
                  Ce compte reçoit aussi les virements entre le compte de l’entreprise et le compte personnel
                  du dirigeant (« Mouvement personnel », onglet Banque).
                </p>
              </div>
            )}
          </>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            <strong>{LIBELLES_MODE[modele.mode]}</strong>
            {` — notes de frais et mouvements personnels du dirigeant en ${compteDirigeant.libelle.replace(/ \(.*\)$/, '')}`}.
            {' '}{raisonVerrouModele}
          </p>
        )}
      </div>

      {/* Les ventes facturées d'un dossier qui a basculé (étape VF4c1) : leurs écritures se passent ici, source par source. */}
      {ventesParLesFactures && (
        <VentesFactureesEcritures
          etats={etatsVentes}
          annee={anneeFilter}
          motifIncomplet={lectureVentesDuDossier === null ? null : motifVentesIncompletes}
          relecture={loading}
          relire={load}
          lettrageDesFactures={lettrageDesFactures}
        />
      )}

      {/* Les écritures de l'expert-comptable (EL5) : derrière le drapeau de leur migration, rien ne se monte ni ne se lit avant.
          L'écriture libre est de la tenue (OPT-Q4 (A)) : la section ne se monte que sous son module ; fermé, les écritures déjà
          passées restent lues, comptées et exportées (OPT-Q2 (A)), et la base refuse d'en passer d'autres (OPT6). */}
      {ECRITURES_LIBRES_PREVUES && estOuvert('tenue', modulesOuverts) ? (
        <EcrituresLibresSection
          dossierId={dossierId}
          annee={anneeFilter}
          mode={modele.mode}
          lecture={lectureLibres}
          frontiere={frontiere}
          ouverture={aNouveauxIncomplets !== null ? undefined : ouverture}
          categories={categories}
          pieces={piecesDuDossier}
          piecesIncompletes={piecesIncompletes}
          relecture={loading}
          relire={load}
          reglagesDeLa2035={{ assujettiTva, periodiciteTva, modele, ventesParLesFactures, tiersDesPieces }}
          compteDeLExploitant={compteDuDirigeant(modele)}
        />
      ) : ECRITURES_LIBRES_PREVUES && (
        // Fermée par son module : la section le dit, avec qui l'ouvre (NEUF-Q2 (A)).
        <AvisDuModuleFerme quoi="L’écriture libre de l’expert-comptable" module="tenue" cadre="dossier" />
      )}

      {/* L'ouverture de la banque éclatée entre les comptes bancaires (MCB5, sixième partie) : derrière son drapeau. */}
      {COMPTES_BANCAIRES_PREVUS && (
        <OuvertureEclateeCarte
          dossierId={dossierId}
          annee={anneeFilter}
          carte={carteDeLEclatement({
            dossierId, annee: anneeFilter, lecture: lectureOuverture,
            motifs: [brouillonIncomplet, aNouveauxIncomplets, reportesIncomplets],
            role: modele.plan.banque, reprise: aNouveaux, reportes: soldesReportes,
            anneesValidees: exercicesValides.map((e) => e.annee), brouillon: ecritures,
          })}
          relecture={loading}
          relire={load}
        />
      )}

      {/* EN PREMIER, avant même « sans catégorie » : celles-là ne produisent RIEN, celle-ci produit
          quelque chose de FAUX. Un total manquant finit par se remarquer ; un total juste en
          apparence et compté deux fois, non. */}
      {/* Les tableaux des cartes d'anomalie qui suivent se replient en fiches sous 520 pixels de carte (08/10/2026), comme celui
          des écritures plus bas : quatre à cinq colonnes dont un bouton (« Réécrire », « Régénérer »…) ne tenaient pas dans
          un téléphone, et le bouton passait derrière un défilement latéral que rien n'annonce. Une `div` par cellule qui
          porte plusieurs éléments : repliée, la cellule est une rangée flex, et chaque enfant direct y serait une pièce à part. */}
      {sansObjet.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            Écritures que la pièce ne justifie plus <span className="badge badge-danger">bloquant</span>
          </h3>
          <p className="muted" style={{ marginTop: -8 }}>
            Ces écritures ont été générées, puis la pièce a changé de nature — rien ne les a retirées.
            Elles comptent encore dans le FEC et dans la Balance des comptes, qui se calculent sur le
            brouillon,{modele.mode === 'engagement'
              ? ' alors que la pièce ne les justifie plus.'
              : ' alors que la 2035 se calcule sur les pièces et les écarte : les deux livrables ne disent plus la même chose.'}
            {' '}Aucun autre contrôle ne peut les voir — les trois autres partent de la pièce, celui-ci
            part de l'écriture.
          </p>
          <div className="table-scroll tableau-adaptable">
            <table className="table-empilable-etroite table-empilable-sans-jeu">
              <thead><tr><th>Pièce</th><th>Compté au brouillon</th><th>Ce qui a changé</th><th>Ce qu'il faut faire</th></tr></thead>
              <tbody>
                {sansObjet.map((o) => (
                  <tr key={o.piece.id}>
                    <td className="nom-fichier" data-libelle="Pièce">{o.piece.tiers ?? o.piece.nom_fichier}</td>
                    <td data-libelle="Compté au brouillon">
                      <div>{formatMoney(o.montant)} <span className="muted">({o.nbLignes} ligne{o.nbLignes > 1 ? 's' : ''})</span></div>
                    </td>
                    <td data-libelle="Ce qui a changé">{LIBELLE_MOTIF_SANS_OBJET[o.motif]}</td>
                    <td data-libelle="Ce qu'il faut faire" className="muted">
                      <div>
                        {ACTION_MOTIF_SANS_OBJET[o.motif]}
                        {/* Le bouton n'existe QUE pour la facture d'un bien et l'exemplaire d'une facture source (VF6a) :
                            rien ne doit s'y écrire. Les trois autres motifs se réparent en amont puis se régénèrent :
                            l'écriture doit y revenir, pas disparaître. */}
                        {(o.motif === 'bien_sans_nature' || o.motif === 'bien_repris' || o.motif === 'exemplaire_d_une_facture_source') && (
                          <div style={{ marginTop: 8 }}>
                            <button
                              className="btn btn-danger btn-sm"
                              disabled={retrait === o.piece.id}
                              onClick={() => retirerEcriture(o)}
                            >
                              {retrait === o.piece.id ? 'Retrait…' : "Retirer l'écriture"}
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Avant « Pièces sans TVA » : une pièce sans catégorie ne produit RIEN, là où une TVA manquante
          ne fausse qu'une ligne. Le contrôle le plus bloquant se lit en premier. */}
      {piecesSansCategorie.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            Pièces validées sans catégorie <span className="badge badge-danger">à traiter</span>
          </h3>
          <p className="muted" style={{ marginTop: -8 }}>
            {piecesSansCategorie.length === 1 ? 'Cette pièce est validée' : `Ces ${piecesSansCategorie.length} pièces sont validées`} mais {piecesSansCategorie.length === 1 ? 'n\'a' : 'n\'ont'} aucune catégorie : {piecesSansCategorie.length === 1 ? 'elle ne génère' : 'elles ne génèrent'} aucune écriture et {piecesSansCategorie.length === 1 ? 'n\'entre' : 'n\'entrent'} dans aucun total de Clôture ni dans la 2035. Le travail de vérification est fait, il ne compte nulle part — la catégorie se donne depuis l'onglet Justificatifs.
          </p>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {piecesSansCategorie.map((p) => (
              <li className="nom-fichier" key={p.id}>{p.tiers ?? p.nom_fichier} — {formatMoney(p.montant_ttc)}{p.date_piece ? ` (${formatDate(p.date_piece)})` : ''}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Avant « Pièces sans TVA » : une TVA absente se voit (la case est vide), une TVA fausse a
          l'air remplie — et c'est celle-là qui part en déduction. */}
      {tvaImpossible.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            TVA impossible <span className="badge badge-danger">à traiter</span>
          </h3>
          <p className="muted" style={{ marginTop: -8 }}>
            Sur {tvaImpossible.length === 1 ? 'cette pièce validée' : `ces ${tvaImpossible.length} pièces validées`}, le calcul démontre que la TVA lue
            ne peut pas être celle du document — elle est pourtant déjà partie en TVA déductible et
            dans la charge. Les montants se corrigent depuis l'onglet Justificatifs, puis l'écriture
            est à régénérer.
          </p>
          <div className="table-scroll tableau-adaptable">
            <table className="table-empilable-etroite table-empilable-sans-jeu">
              <thead><tr><th>Pièce</th><th>HT</th><th>TVA lue</th><th>TTC</th><th>Ce qui cloche</th></tr></thead>
              <tbody>
                {tvaImpossible.map(({ piece: p, motif }) => (
                  <tr key={p.id}>
                    <td className="nom-fichier" data-libelle="Pièce">{p.tiers ?? p.nom_fichier}</td>
                    <td data-libelle="HT">{formatMoney(p.montant_ht)}</td>
                    <td data-libelle="TVA lue">{formatMoney(p.montant_tva)}</td>
                    <td data-libelle="TTC">{formatMoney(p.montant_ttc)}</td>
                    <td data-libelle="Ce qui cloche" className="muted">{typo(LIBELLE_MOTIF_TVA[motif])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {piecesSansTva.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          {/* Sévérité signalée par un badge, pas par une bordure de couleur sur toute la carte (voir
              discipline visuelle — une couleur d'accent utilisée avec parcimonie, pas dispersée). */}
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            Pièces sans TVA renseignée <span className="badge badge-warning">à vérifier</span>
          </h3>
          <p className="muted" style={{ marginTop: -8 }}>
            Ce dossier est marqué assujetti à la TVA, mais {piecesSansTva.length} pièce{piecesSansTva.length > 1 ? 's' : ''} validée{piecesSansTva.length > 1 ? 's' : ''} n'a{piecesSansTva.length > 1 ? 'ont' : ''} pas de montant de TVA — vérifiez si c'est normal (achat auprès d'un non-assujetti…) ou un oubli de saisie.
          </p>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {piecesSansTva.map((p) => (
              <li className="nom-fichier" key={p.id}>{p.tiers ?? p.nom_fichier} — {formatMoney(p.montant_ttc)}</li>
            ))}
          </ul>
        </div>
      )}

      {piecesARegenerer.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            Écritures à régénérer <span className="badge badge-danger">à traiter</span>
          </h3>
          {modele.mode === 'engagement' ? (
            <p className="muted" style={{ marginTop: -8 }}>
              Ces pièces ont changé depuis que leurs écritures ont été générées : montant TTC,
              ventilation de la TVA, catégorie (donc compte), date, type (donc compte de tiers — un achat
              devenu note de frais quitte le 401), ou paiements — un paiement rapproché sans règlement
              laisse au 401 une dette déjà payée, et la part d’un virement groupé réglé de nouveau change
              le montant du sien. « Régénérer » reprend la facture et ses règlements d’après la pièce et
              ses paiements actuels.
            </p>
          ) : (
            <p className="muted" style={{ marginTop: -8 }}>
              Ces pièces ont changé depuis que leur écriture a été générée : montant TTC, ventilation de
              la TVA, catégorie (donc compte), date, ou paiements. Plusieurs ne déplacent AUCUN total —
              une catégorie change le compte qui part en FEC, une date change l'EXERCICE dans lequel
              l'écriture tombe alors que la 2035 lit celle du paiement, et une TVA corrigée à TTC constant
              change la répartition entre charge et TVA déductible à somme juste. Et chaque paiement doit
              avoir sa contrepartie banque : une pièce payée en deux fois, ou réglée en partie par un
              virement groupé, n’en avait qu’une. « Régénérer » reprend la charge et ses contreparties
              d’après la pièce et ses paiements actuels.
            </p>
          )}
          <div className="table-scroll tableau-adaptable">
            <table className="table-empilable-etroite table-empilable-sans-jeu">
              <thead><tr><th>Pièce</th><th>Montant actuel</th><th>Date actuelle</th><th></th></tr></thead>
              <tbody>
                {piecesARegenerer.map((p) => (
                  <tr key={p.id}>
                    <td className="nom-fichier" data-libelle="Pièce">
                      {p.tiers ?? p.nom_fichier}
                      {seulementLeLibelle.has(p.id) && <div className="muted">{PHRASE_DU_LIBELLE_D_HIER}</div>}
                      {/* GEN-Q3 (A) : dit avant le clic — plus aucun paiement ne règle cette pièce, son écriture part. */}
                      {attendentLeurPaiement.has(p.id) && (
                        <div className="muted">
                          Plus aucun paiement ne la règle : « Régénérer » retire son écriture, sans rien réécrire. Elle
                          reviendra à la génération qui suivra son paiement.
                        </div>
                      )}
                    </td>
                    <td data-libelle="Montant actuel">{formatMoney(p.montant_ttc)}</td>
                    <td data-libelle="Date actuelle">{p.date_piece ? formatDate(p.date_piece) : <span className="muted">sans date</span>}</td>
                    <td className="td-boutons">
                      <button
                        className="btn btn-outline btn-sm"
                        disabled={regenerating === p.id || brouillonIncomplet !== null || sourcesNonLues !== null || caisseNonLue !== null || partsNonLues !== null || tiersNonLu !== null || (aNouveauxIncomplets !== null && pieceIdsImmobilisees.has(p.id))}
                        title={brouillonIncomplet
                          ? `Lecture incomplète (${brouillonIncomplet}) — régénérer maintenant pourrait mal dater l’écriture, ou retirer des règlements.`
                          : sourcesNonLues
                          ? `Factures sources de leurs ventes non lues (${sourcesNonLues}) — régénérer maintenant pourrait réécrire la vente d’un exemplaire que sa facture compte déjà, ou mal dater une pièce qu’un virement mixte paie.`
                          : caisseNonLue
                          ? `Caisse du dossier non lue en entier (${caisseNonLue}) — régénérer maintenant pourrait mal dater une pièce payée en espèces, ou retirer sa contrepartie de caisse.`
                          : partsNonLues
                          ? partsNonLues
                          : tiersNonLu
                          ? phraseDuTiersNonLu(tiersNonLu)
                          : aNouveauxIncomplets !== null && pieceIdsImmobilisees.has(p.id)
                          ? `À-nouveaux lus incomplètement (${aNouveauxIncomplets}) — on ne sait pas si la balance reprise porte déjà ce bien.`
                          : undefined}
                        onClick={() => regenererEcriture(p)}
                      >
                        {regenerating === p.id ? 'Régénération…' : 'Régénérer'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Une pièce que la frontière coupe : sa part validée ne se réécrit plus, et le contrôle ne compare que
              l'autre (lib/ecritures.ts) — le dire évite de chercher pourquoi l'ancien compte reste dans l'exercice. */}
          {frontiere && piecesARegenerer.some((p) => ecritures.some((e) => e.piece_id === p.id && estFigee(e.date, frontiere))) && (
            <p className="muted" style={{ marginBottom: 0 }}>
              Une partie de ces écritures est datée d’un exercice validé, au plus tard le {formatDate(frontiere)} : elle
              ne se réécrit plus. « Régénérer » ne reprend que la part datée après.
            </p>
          )}
        </div>
      )}

      {affectesPerimes.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            Mouvements affectés à réaffecter <span className="badge badge-danger">à traiter</span>
          </h3>
          <p className="muted" style={{ marginTop: -8 }}>
            Ces mouvements du relevé sont affectés à une catégorie dont le compte a changé depuis — ou ce
            sont des recettes d’un dossier qui a cessé d’être assujetti à la TVA : leur écriture porte encore
            l’ancien compte ou la TVA, ou n’existe plus. Aucun total ne bouge, et c’est ce qui rend l’écart
            invisible ailleurs. « Réaffecter » la réécrit sur le compte actuel de la catégorie, au taux qui
            s’applique aujourd’hui ; si la catégorie n’a plus de compte de charge ou de produit, ou si la
            recette attend son taux, c’est depuis la fiche du mouvement, dans Banque.
          </p>
          <div className="table-scroll tableau-adaptable">
            <table className="table-empilable-etroite table-empilable-sans-jeu">
              <thead><tr><th>Date</th><th>Mouvement</th><th>Montant</th><th>Catégorie</th><th></th></tr></thead>
              <tbody>
                {affectesPerimes.map((m) => {
                  // Dit AVANT le clic, comme dans la fiche : une recette qui attend son taux ne se réaffecte
                  // pas d'ici, la base la refuserait.
                  const refus = m.nature ? refusAffectation(m.ligne, m.categorie, assujettiTva, m.taux) : null
                  return (
                    <tr key={m.ligne.id}>
                      <td data-libelle="Date">{formatDate(m.ligne.date)}</td>
                      <td data-libelle="Mouvement">{m.ligne.libelle}</td>
                      <td data-libelle="Montant">{formatMoney(m.ligne.montant)}</td>
                      <td data-libelle="Catégorie">
                        <div>
                          {m.categorie.libelle} <span className="muted">({m.categorie.compte_comptable ?? 'sans compte'})</span>
                          {m.taux != null && <span className="muted"> · TVA {libelleTaux(m.taux)}</span>}
                        </div>
                      </td>
                      <td className="td-boutons">
                        <button
                          className="btn btn-outline btn-sm"
                          disabled={reaffectation === m.ligne.id || !m.nature || refus !== null}
                          title={!m.nature
                            ? 'Le compte de cette catégorie n’est pas un compte de charge ou de produit : choisissez une autre catégorie dans Banque.'
                            : refus ? `${refus} Depuis la fiche du mouvement, dans Banque.` : undefined}
                          onClick={() => reaffecter(m)}
                        >
                          {reaffectation === m.ligne.id ? 'Réaffectation…' : 'Réaffecter'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <BandeauLecturePartielle
        quoi="Les comptes bancaires du dossier"
        accord="lus"
        motif={lectureDesComptes.etat === 'illisible' ? lectureDesComptes.motif : null}
        consequence={
          'Un mouvement du relevé dont l’écriture ne suit plus sa catégorie, ses parts, son compte ou sa déclaration peut donc ne pas '
          + 'être signalé : sa banque ne se sait pas, et « Réaffecter » comme « Réécrire » se refusent. Rechargez la page.'
        }
      />

      <BandeauLecturePartielle
        quoi="Les parts des mouvements ventilés"
        motif={ventilationsIncompletes}
        consequence={
          'Un mouvement ventilé dont l’écriture ne suit plus ses parts peut donc ne pas être signalé, et ' +
          '« Réécrire » est suspendu. Le FEC et la piste d’audit n’en dépendent pas. Rechargez la page.'
        }
      />

      {ventilesPerimes.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            Mouvements ventilés à réécrire <span className="badge badge-danger">à traiter</span>
          </h3>
          <p className="muted" style={{ marginTop: -8 }}>
            L’écriture de ces mouvements ventilés n’est plus celle que leurs parts produiraient : le compte d’une
            catégorie a changé depuis, ou le dossier a cessé d’être assujetti à la TVA. Aucun total ne bouge, et
            c’est ce qui rend l’écart invisible ailleurs. « Réécrire » la reprend sur les comptes actuels, au taux
            qui s’applique aujourd’hui ; si une catégorie n’a plus de compte de charge ou de produit, ou si une
            part de recette attend son taux, modifiez la ventilation depuis la fiche du mouvement, dans Banque.
          </p>
          <div className="table-scroll tableau-adaptable">
            <table className="table-empilable-etroite table-empilable-sans-jeu">
              <thead><tr><th>Date</th><th>Mouvement</th><th>Montant</th><th></th></tr></thead>
              <tbody>
                {ventilesPerimes.map((l) => {
                  const parts = partsAReecrire(ventilations.filter((v) => v.ligne_bancaire_id === l.id), categories, assujettiTva)
                  const refus = refusVentilation(l, parts, categories, assujettiTva)
                  const reecrivable = !refus && ecritureDeLaVentilation(l, parts, categories, modele, assujettiTva) !== null
                  return (
                    <tr key={l.id}>
                      <td data-libelle="Date">{formatDate(l.date)}</td>
                      <td data-libelle="Mouvement">{l.libelle}</td>
                      <td data-libelle="Montant">{formatMoney(l.montant)}</td>
                      <td className="td-boutons">
                        <button
                          className="btn btn-outline btn-sm"
                          disabled={reaffectation === l.id || !reecrivable}
                          title={!reecrivable
                            ? refus
                              ? `${refus} Modifiez la ventilation depuis la fiche du mouvement, dans Banque.`
                              : 'Une catégorie de cette ventilation n’a plus de compte de charge ou de produit : modifiez la ventilation dans Banque.'
                            : undefined}
                          onClick={() => reecrireVentilation(l)}
                        >
                          {reaffectation === l.id ? 'Réécriture…' : 'Réécrire'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {bilanPerimes.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            Mouvements écrits sur un compte de bilan à réécrire <span className="badge badge-danger">à traiter</span>
          </h3>
          <p className="muted" style={{ marginTop: -8 }}>
            L’écriture de ces mouvements n’est plus celle que leur compte de bilan produirait : absente, sur un autre
            compte, d’un autre montant ou à une autre date. La base écrit le compte et l’écriture ensemble, donc cet écart
            ne devrait pas exister — il se dit plutôt que de se cacher. « Réécrire » la reprend sur le compte du mouvement.
          </p>
          <div className="table-scroll tableau-adaptable">
            <table className="table-empilable-etroite table-empilable-sans-jeu">
              <thead><tr><th>Date</th><th>Mouvement</th><th>Montant</th><th>Compte</th><th></th></tr></thead>
              <tbody>
                {bilanPerimes.map((l) => {
                  const refus = l.compte_bilan ? refusCompteDeBilanDuMouvement(l, l.compte_bilan, modele) : null
                  return (
                    <tr key={l.id}>
                      <td data-libelle="Date">{formatDate(l.date)}</td>
                      <td data-libelle="Mouvement">{l.libelle}</td>
                      <td data-libelle="Montant">{formatMoney(l.montant)}</td>
                      <td data-libelle="Compte">{l.compte_bilan}</td>
                      <td className="td-boutons">
                        <button
                          className="btn btn-outline btn-sm"
                          disabled={reaffectation === l.id || refus !== null}
                          title={refus ? `${refus} Depuis la fiche du mouvement, dans Banque.` : undefined}
                          onClick={() => reecrireCompteDeBilan(l)}
                        >
                          {reaffectation === l.id ? 'Réécriture…' : 'Réécrire'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <BandeauLecturePartielle
        quoi="Les déclarations de TVA"
        motif={declarationsIncompletes}
        consequence={
          'Une liquidation ou un paiement de TVA dont l’écriture ne suit plus sa déclaration peut donc ne pas être ' +
          'signalé, et le paiement d’une déclaration non lue ne se réécrit pas. Le FEC et la piste d’audit n’en ' +
          'dépendent pas. Rechargez la page.'
        }
      />

      {liquidationsPerimees.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            Liquidations de TVA à réécrire <span className="badge badge-danger">à traiter</span>
          </h3>
          <p className="muted" style={{ marginTop: -8 }}>
            L’écriture de liquidation de ces déclarations n’est plus celle que leur déclaration commande : absente, sur un
            autre compte, d’un autre montant ou à une autre date. La base écrit la déclaration et sa liquidation ensemble,
            donc cet écart ne devrait pas exister — il se dit plutôt que de se cacher. « Réécrire » la reprend depuis ce que
            la déclaration a enregistré, sans toucher à la déclaration.
          </p>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Période</th><th>Déposée le</th><th>TVA nette</th><th></th></tr></thead>
              <tbody>
                {liquidationsPerimees.map((d) => {
                  // Une déclaration saisie à la main n'écrit pas de liquidation : se retirer puis s'enregistrer de
                  // nouveau dans l'onglet TVA est le seul geste. Un arrondi qui n'en est plus un, la base le refuserait.
                  const raison = !d.cases
                    ? 'Cette déclaration a été saisie à la main : sa TVA est dans les à-nouveaux, et elle n’écrit pas de liquidation. Retirez-la puis enregistrez-la de nouveau, dans l’onglet TVA.'
                    : Math.abs(arrondiDeLaLiquidation(d)) > ARRONDI_MAXIMAL
                      ? 'L’écart entre la TVA des comptes et la TVA déclarée n’est pas un arrondi : l’application refuserait cette liquidation.'
                      : null
                  return (
                    <tr key={d.id}>
                      <td>{libellePeriode(d.periode_debut, d.periode_fin)}</td>
                      <td>{d.date_declaration ? formatDate(d.date_declaration) : '—'}</td>
                      <td>{formatMoney(d.tva_declaree)}</td>
                      <td>
                        <button
                          className="btn btn-outline btn-sm"
                          disabled={reaffectation === d.id || raison !== null}
                          title={raison ?? undefined}
                          onClick={() => reecrireLiquidation(d)}
                        >
                          {reaffectation === d.id ? 'Réécriture…' : 'Réécrire'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {paiementsTvaPerimes.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            Paiements de TVA à réécrire <span className="badge badge-danger">à traiter</span>
          </h3>
          <p className="muted" style={{ marginTop: -8 }}>
            L’écriture de ces mouvements n’est plus celle que leur montant commande : la TVA à décaisser ({modele.plan.tva_a_decaisser}) face à la
            banque pour un prélèvement, le remboursement demandé ({modele.plan.remboursement_tva_demande}) pour un encaissement. La base écrit le
            rapprochement et l’écriture ensemble, donc cet écart ne devrait pas exister. « Réécrire » la reprend.
          </p>
          <div className="table-scroll tableau-adaptable">
            <table className="table-empilable-etroite table-empilable-sans-jeu">
              <thead><tr><th>Date</th><th>Mouvement</th><th>Montant</th><th>Déclaration</th><th></th></tr></thead>
              <tbody>
                {paiementsTvaPerimes.map((l) => {
                  const declaration = declarationById(l.declaration_tva_id)
                  const raison = !declaration
                    ? declarationsIncompletes
                      ? 'Les déclarations de TVA n’ont pas pu être lues en entier : rechargez la page.'
                      : 'La déclaration que ce mouvement paie ne figure pas parmi les déclarations lues.'
                    : refusPaiementTva(l, declaration)
                  return (
                    <tr key={l.id}>
                      <td data-libelle="Date">{formatDate(l.date)}</td>
                      <td data-libelle="Mouvement">{l.libelle}</td>
                      <td data-libelle="Montant">{formatMoney(l.montant)}</td>
                      <td data-libelle="Déclaration">{declaration ? libellePeriode(declaration.periode_debut, declaration.periode_fin) : '—'}</td>
                      <td className="td-boutons">
                        <button
                          className="btn btn-outline btn-sm"
                          disabled={reaffectation === l.id || raison !== null}
                          title={raison ?? undefined}
                          onClick={() => reecrirePaiementTva(l)}
                        >
                          {reaffectation === l.id ? 'Réécriture…' : 'Réécrire'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {ruptures.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            Piste d'audit rompue <span className="badge badge-danger">bloquant</span>
          </h3>
          <p className="muted" style={{ marginTop: -8 }}>
            Ces écritures ne peuvent plus être reliées à ce qui les justifie. C'est la première chose
            qu'un contrôleur demande : montrez-moi la pièce de cette charge. Elles restent comptées
            dans la Balance des comptes mais <strong>sortent du FEC</strong> — le fichier fiscal et la
            balance ne disent donc pas le même résultat. Cause habituelle : la pièce ou le relevé
            bancaire a été supprimé après la génération de l'écriture.
          </p>
          <TableauDesRuptures ruptures={ruptures} dossierId={dossierId} />
        </div>
      )}

      {groupesDesequilibres.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            Écritures déséquilibrées <span className="badge badge-danger">à vérifier</span>
          </h3>
          <p className="muted" style={{ marginTop: -8 }}>
            {MOTS_DES_ECRITURES_DESEQUILIBREES[modele.mode === 'engagement' ? 'engagement' : 'tresorerie']}
          </p>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Pièce</th><th>Écart</th><th>Remède</th></tr></thead>
              <tbody>
                {groupesDesequilibres.map((g) => {
                  const piece = pieceById(g.pieceId)
                  return (
                    <tr key={g.pieceId}>
                      <td className="nom-fichier">{piece?.tiers ?? piece?.nom_fichier ?? g.pieceId.slice(0, 8)}</td>
                      <td>{formatMoney(g.solde)}</td>
                      <td>{remedeDuDesequilibre(piece, assujettiTva)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {categoriesSansCompte.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0 }}>Comptes manquants</h3>
          <p className="muted" style={{ marginTop: -8 }}>
            Ces catégories sont utilisées par des pièces validées ou des mouvements affectés ou ventilés mais n'ont pas encore de
            compte comptable associé — les écritures correspondantes ne peuvent pas être générées tant que ce n'est pas fait. Un compte déjà
            renseigné est une suggestion à vérifier, pas une valeur figée — modifiez-le avant d'enregistrer si besoin.
          </p>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Catégorie</th><th>Compte</th><th></th></tr></thead>
              <tbody>
                {categoriesSansCompte.map((c) => (
                  <tr key={c.id}>
                    <td>{c.libelle}</td>
                    {categorieReglableIci(c, isSuperAdmin) ? (
                      <>
                        <td style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <input
                            style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: '5px 8px', width: 120 }}
                            placeholder="ex. 606100"
                            value={compteAffiche(c)}
                            onChange={(e) => setComptesEdit((prev) => ({ ...prev, [c.id]: e.target.value }))}
                          />
                          {!comptesEdit[c.id] && SUGGESTIONS_COMPTE_PAR_CODE[c.code] && (
                            <span className="badge badge-neutral">suggestion</span>
                          )}
                          {avisDuCompteHorsDuPlan(compteAffiche(c)) && <span className="muted">{avisDuCompteHorsDuPlan(compteAffiche(c))}</span>}
                        </td>
                        <td>
                          <button className="btn btn-outline btn-sm" onClick={() => saveCompte(c.id)}>Enregistrer</button>
                        </td>
                      </>
                    ) : (
                      // Commune à tous les cabinets : la base n'en laisserait rien écrire, et le clic se perdait sans un mot.
                      <td colSpan={2} className="muted">{categorieCommuneNonReglable('compte')}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(tvaDeductible > 0 || tvaCollectee > 0) && (
        <div className="card" style={{ marginBottom: 20, display: 'flex', gap: 24, flexWrap: 'wrap' }}>
          <div>
            <span className="muted" style={{ display: 'block' }}>TVA déductible (achats)</span>
            <strong>{formatMoney(tvaDeductible)}</strong>
          </div>
          <div>
            <span className="muted" style={{ display: 'block' }}>TVA collectée (ventes)</span>
            <strong>{formatMoney(tvaCollectee)}</strong>
          </div>
          <div>
            <span className="muted" style={{ display: 'block' }}>Solde</span>
            <strong>{formatMoney(tvaCollectee - tvaDeductible)}</strong>
          </div>
          {/* Ces soldes datent la TVA à la date de chaque PIÈCE : ils ne disent donc pas ce qu'une
              déclaration doit contenir. C'est l'onglet TVA qui la prépare, en suivant la règle
              d'exigibilité du dossier — et c'est là que les déclarations déposées s'enregistrent et se
              comparent. */}
          <p className="muted" style={{ flexBasis: '100%', margin: 0 }}>
            Ces totaux datent la TVA à la date de chaque pièce. La déclaration se prépare dans l'onglet TVA,
            qui suit la date d'exigibilité (l'encaissement, sauf option pour les débits).
          </p>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
        <p className="muted" style={{ margin: 0 }}>
          {/* Avant la lecture du brouillon, ce compte disait « 0 écriture proposée » d'un brouillon peut-être plein. Il suit
              la règle de la table plus bas : `loading` repasse à vrai à chaque relecture. */}
          {loading ? 'Chargement…' : (
            <>
              {/* Une écriture validée n'est plus « proposée » : la validation l'a figée (lib/validationExercice.ts). Ce compte est
                  celui des LIGNES du brouillon de TOUS les exercices (le FEC compte, lui, ses écritures) : il le dit, sous un
                  exercice choisi, plutôt que de passer pour le compte du tableau en dessous (04/12/2026). */}
              {/* Les deux nombres comptent les mêmes lignes (celles du brouillon, tous exercices) : « proposées » celles que la
                  validation n'a pas encore figées, « validées » les autres. Le périmètre se dit en tête, et chaque nombre nomme
                  ce qu'il compte, pour qu'un « proposées » inférieur à « validées » ne se lise pas comme une erreur. */}
              {anneeFilter !== 'toutes' && 'Tous exercices : '}
              {accorder(nbProposees, 'ligne')} {forme(nbProposees, 'proposée')} ({forme(nbProposees, 'non validée')})
              {nbValidees > 0 && ` — ${accorder(nbValidees, 'ligne')} ${forme(nbValidees, 'validée')}`}
              {/* Sur une lecture partielle, ce compte n'est plus celui des pièces en attente : il y met
                  aussi celles dont on n'a pas pu lire l'écriture. Il se tait plutôt que de l'affirmer. */}
              {enAttente.length > 0 && brouillonIncomplet === null && ` — ${enAttente.length} pièce${enAttente.length > 1 ? 's' : ''} en attente de génération`}
              {nbSansContrepartie > 0 && (
                <> — <span className="badge badge-warning">
                  {modele.mode === 'engagement'
                    ? `${nbSansContrepartie} facture${nbSansContrepartie > 1 ? 's' : ''} sans règlement rapproché`
                    : `${nbSansContrepartie} en attente de rapprochement bancaire`}
                </span></>
              )}
              {piecesARegenerer.length > 0 && (
                <> — <span className="badge badge-danger">{piecesARegenerer.length} à régénérer</span></>
              )}
              {groupesDesequilibres.length > 0 && (
                <> — <span className="badge badge-danger">{groupesDesequilibres.length} déséquilibrée{groupesDesequilibres.length > 1 ? 's' : ''}</span></>
              )}
            </>
          )}
        </p>
        <button
          className="btn btn-primary btn-sm"
          disabled={generating || changementModele || enAttente.length === 0 || brouillonIncomplet !== null || sourcesNonLues !== null || caisseNonLue !== null || partsNonLues !== null || tiersNonLu !== null || biensSansOuverture}
          title={
            brouillonIncomplet
              ? `Lecture incomplète (${brouillonIncomplet}) — générer maintenant pourrait doubler des écritures déjà passées.`
              : sourcesNonLues
              ? `Factures sources de leurs ventes non lues (${sourcesNonLues}) — générer maintenant pourrait écrire la vente d’un exemplaire à côté de celle de sa facture, ou mal dater une pièce qu’un virement mixte paie.`
              : caisseNonLue
              ? `Caisse du dossier non lue en entier (${caisseNonLue}) — générer maintenant pourrait dater à sa facture une pièce payée en espèces, sans sa contrepartie de caisse.`
              : partsNonLues
              ? partsNonLues
              : tiersNonLu
              ? phraseDuTiersNonLu(tiersNonLu)
              : biensSansOuverture
              ? `À-nouveaux lus incomplètement (${aNouveauxIncomplets}) — on ne sait pas quels biens la balance reprise porte déjà : leur acquisition s’écrirait une seconde fois.`
              : rienAGenerer
              ? RAISON_RIEN_A_GENERER
              : undefined
          }
          onClick={genererEcritures}
        >
          {generating
            ? 'Génération…'
            : `Générer les écritures manquantes${enAttente.length > 0 && brouillonIncomplet === null ? ` (${enAttente.length})` : ''}`}
        </button>
        {rienAGenerer && (
          <span className="muted" data-testid="raison-generation-grisee" style={{ fontSize: 13 }}>{RAISON_RIEN_A_GENERER}</span>
        )}
      </div>

      {/* LE BILAN DU GESTE, puis CE QUE LA GÉNÉRATION LAISSE AVANT LE CLIC (DEMO2-Q4) : une pièce validée qu'aucun paiement ne
          règle ne s'écrit pas en trésorerie — sa charge seule ne s'équilibrerait pas —, et le bouton ne la compte pas. */}
      {bilanGeneration && bilanGeneration.dossierId === dossierId && (
        <p role="status">{typo(bilanGeneration.texte)}</p>
      )}
      {phraseDesPiecesSansPaiement && (
        <p className="muted">{typo(phraseDesPiecesSansPaiement)}</p>
      )}

      {/* LES PIÈCES QUE LA BANQUE D'UN PAIEMENT RETIENT (MCB5, quatrième partie) : leur contrepartie s'écrit au 512 du compte de
          son mouvement, qui ne se sait pas. Nommées plutôt que tues ; jamais drapeau baissé. */}
      {generation.banquesInconnues.length > 0 && brouillonIncomplet === null && (
        <p className="error-text">
          {phraseDesBanquesInconnues(generation.banquesInconnues.length)} : {generation.banquesInconnues[0].refus}
        </p>
      )}

      {/* LES PIÈCES QUE LEUR PART PERSONNELLE RETIENT (conception 64, § 8, point 3) : une part qui ne se partage pas, ou une pièce
          partagée d'un dossier en engagement. Nommées plutôt que tues ; jamais le drapeau baissé. */}
      {generation.partsRetenues.length > 0 && brouillonIncomplet === null && (
        <p className="error-text">
          {phraseDesPartsRetenues(generation.partsRetenues.length)} : {generation.partsRetenues[0].refus}
        </p>
      )}

      {/* LES PIÈCES QU'UN EXERCICE VALIDÉ EMPÊCHE D'ÉCRIRE, nommées plutôt que tues : la génération n'écrit rien au plus
          tard à la frontière, et une pièce déposée après la validation — une facture de l'exercice arrivée en retard —
          disparaîtrait sinon du compte sans un mot. Sur une lecture partielle, la liste se tait comme le compte. */}
      {frontiere && generation.dansUnExerciceValide.length > 0 && brouillonIncomplet === null && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ marginTop: 0 }}>Pièces datées d’un exercice validé</h3>
          <p className="muted" style={{ marginTop: -8 }}>
            Aucune écriture ne se passe plus au {formatDate(frontiere)} ou avant : ces pièces sans écriture n’en reçoivent
            que la part datée après. Une opération trouvée après la validation se corrige sur l’exercice suivant —
            l’exercice validé, lui, ne se rouvre pas.
          </p>
          {/* Repliée en fiches sous 520 pixels de carte (08/10/2026) : « Ce qui s'écrit » est une phrase, et elle dépassait la carte de
              quelques pixels — un défilement latéral pour rien. */}
          <div className="table-scroll tableau-adaptable">
            <table className="table-empilable-etroite table-empilable-sans-jeu">
              <thead><tr><th>Pièce</th><th>Montant</th><th>Date</th><th>Ce qui s’écrit</th></tr></thead>
              <tbody>
                {generation.dansUnExerciceValide.map(({ piece, suite }) => (
                  <tr key={piece.id}>
                    <td className="nom-fichier" data-libelle="Pièce">{piece.tiers ?? piece.nom_fichier}</td>
                    <td data-libelle="Montant">{formatMoney(piece.montant_ttc)}</td>
                    <td data-libelle="Date">{piece.date_piece ? formatDate(piece.date_piece) : <span className="muted">sans date</span>}</td>
                    <td data-libelle="Ce qui s’écrit">{CE_QUI_S_ECRIT[suite](formatDate(frontiere))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {brouillonIncomplet && (
        // Dit en clair ce que les trois boutons grisés ne peuvent qu'insinuer : les totaux affichés
        // eux-mêmes portent sur une lecture partielle.
        <p className="error-text">
          Le brouillon n'a pas pu être lu en entier ({brouillonIncomplet}). Les totaux ci-dessous
          portent donc sur une partie des écritures. La génération est suspendue — elle pourrait
          doubler des écritures déjà passées, ou comptabiliser un bien immobilisé — et les exports
          FEC et piste d'audit sont bloqués : un fichier fiscal amputé ne peut pas dire qu'il l'est.
          Rechargez la page.
        </p>
      )}

      {error && <p className="error-text">{typo(error)}</p>}

      <BandeauLecturePartielle
        quoi="Les à-nouveaux du dossier"
        accord="lus"
        motif={aNouveauxIncomplets}
        consequence={
          'Les exports FEC et piste d’audit sont bloqués : ils s’ouvrent par eux, et un fichier fiscal dont ' +
          'l’ouverture est amputée ne peut pas le dire. La génération des écritures n’en dépend que pour la ' +
          'facture d’un bien : c’est l’ouverture qui dit s’il est acquis avant elle, donc déjà dans la balance ' +
          'reprise — elle attend donc une lecture complète tant qu’un bien est en attente, comme « Régénérer » ' +
          'sur la facture d’un bien. Rechargez la page.'
        }
      />

      <BandeauLecturePartielle
        quoi="Les soldes reportés des exercices validés"
        accord="lus"
        motif={reportesIncomplets}
        consequence={
          'Les exports FEC et piste d’audit sont bloqués : l’exercice qui suit un exercice validé s’ouvre par eux, et un ' +
          'fichier fiscal dont l’ouverture est amputée ne peut pas le dire. La génération des écritures n’en dépend pas. ' +
          'Rechargez la page.'
        }
      />

      <BandeauLecturePartielle
        quoi="Les lettrages faits à la main"
        accord="lus"
        motif={lettragesManquants}
        consequence={
          'L’export du FEC est bloqué : une facture et l’avoir que le cabinet a lettrés ensemble y paraîtraient ' +
          'ouverts, et le fichier ne peut pas le dire. La génération des écritures et la piste d’audit n’en dépendent ' +
          'pas. Rechargez la page.'
        }
      />

      {/* Les à-nouveaux ne sont pas des écritures du brouillon : le journal ci-dessous ne les montre
          pas. Sans cette phrase, un FEC qui s'ouvre par un journal AN surprendrait celui qui vient de
          parcourir la liste. Et l'exercice qui attend la validation du précédent n'a PAS d'ouverture
          (ligne 34) : sans le dire, ses comptes de bilan partiraient de zéro dans le FEC sans que rien
          n'explique pourquoi. */}
      {phraseOuverture && (
        <p className="muted" style={{ fontSize: '0.85rem', textAlign: 'right', margin: '0 0 8px' }}>{typo(phraseOuverture)}</p>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        {horsFec.nb > 0 && (
          <span className="badge badge-danger" title="Le format FEC n'a pas de place pour le dire : c'est ici ou nulle part.">
            {/* « seront » et non « sera » + « ont » : l'accord s'écrivait « ne seraont » au pluriel,
                sur l'alerte qui dit ce que le fichier fiscal ne contiendra pas. */}
            {horsFec.nb} écriture{horsFec.nb > 1 ? 's' : ''} ne {horsFec.nb > 1 ? 'seront' : 'sera'} pas dans ce FEC
            {' '}({formatMoney(horsFec.debit - horsFec.credit)})
            {ventesHorsFec > 0 && ` — dont ${ventesHorsFec} d’une vente facturée, à réécrire ou à retirer (Ventes facturées)`}
          </span>
        )}
        <button
          className="btn btn-outline btn-sm"
          disabled={fecImpossible}
          title={
            raisonDuFecRetenu
              ?? (fecValide ? 'Exercice validé : son FEC se relit tel que la validation l’a figé — journal, numéros et libellés ne changent plus.'
              : undefined)
          }
          onClick={() => {
            if (typeof anneeFilter !== 'number') return
            const contenu = numerotationDuFec()
            // Jamais un clic sans effet ni mot : un FEC qui ne se calcule pas le dit.
            if (contenu === null) { setError('Le FEC de l’exercice ne peut pas encore se calculer : rien n’est parti.'); return }
            telechargerTexte(nomFichierFec(dossierSiret, anneeFilter), contenu.contenu)
          }}
        >
          Exporter FEC {typeof anneeFilter === 'number' ? anneeFilter : ''}{fecValide ? ' (validé)' : ''}
        </button>
        {/* LE FEC D'UN DOSSIER SANS SIREN (relecture de l'onglet Écritures, 12/12/2026) : son nom, que l'article A47 A-1 fait
            commencer par le SIREN, part en « A_COMPLETERFEC… » ; dit avant le clic, une attention qui ne retient rien. */}
        {typeof anneeFilter === 'number' && sirenDuFec(dossierSiret) === null && (
          <p data-testid="fec-sans-siren" style={{ flexBasis: '100%', textAlign: 'right', margin: 0, fontSize: '0.85rem', color: 'var(--color-warning)' }}>
            {typo(`Attention : le dossier n’a pas de SIRET lisible. Le nom du FEC, que l’article A47 A-1 du LPF fait commencer par le SIREN, partira en « ${nomFichierFec(dossierSiret, anneeFilter)} » : renseignez le SIRET dans l’onglet Informations avant de transmettre le fichier.`)}
          </p>
        )}
        {/* Le même FEC avec la description de son organisation (LPF-021) : aux mêmes préalables. */}
        {/* Deux frères dans la même rangée : chacun sa clé (un préfixe à lui), sans quoi React les confond (DEMO11). */}
        <FecAvecSaDescriptionBouton
          key={`description-${dossierId}-${anneeFilter}`}
          disabled={fecImpossible}
          raison={fecImpossible ? raisonDuFecRetenu : null}
          valide={fecValide !== null}
          fec={() => {
            if (typeof anneeFilter !== 'number') return null
            const contenu = numerotationDuFec()
            return contenu === null ? null : { nom: nomFichierFec(dossierSiret, anneeFilter), contenu: contenu.contenu }
          }}
        />
        {/* Le paquet d'archive d'un exercice validé (ligne 44, INAL3a) : il porte CE FEC-là, calculé au clic comme ci-dessus. */}
        {fecValide && typeof anneeFilter === 'number' && (
          // Sa clé par dossier seul (jour-10#1) : par année, elle démontait le bouton pendant qu'il fabriquait, son issue perdue et
          // son verrou avec. D'un exercice validé à l'autre, le bouton ne dit que l'issue du sien (depart-du-client#2).
          <PaquetDArchiveBouton
            key={`paquet-${dossierId}`}
            dossierId={dossierId}
            dossierSiret={dossierSiret}
            annee={anneeFilter}
            indisponible={
              brouillonIncomplet ?? aNouveauxIncomplets ?? reportesIncomplets ?? lettragesManquants ?? ventesIndisponibles
              ?? caisseIndisponible ?? (ventesDesExports === null || operationsDuFec === null ? 'les ventes facturées ou la caisse ne sont pas encore lues' : null)
            }
            fec={() => {
              const contenu = fecRendu(fecValide)
              return contenu === null ? null : { nom: nomFichierFec(dossierSiret, anneeFilter), contenu }
            }}
            sansEmpreinte={sansEmpreinteAuPaquet}
            pisteAudit={() => pisteAuditDuPaquet(anneeFilter)}
          />
        )}
        <button
          className="btn btn-outline btn-sm"
          // `loading` : avant la lecture du brouillon et des pièces, la piste se bâtirait sur des listes vides — un fichier
          // presque vide, et qui a l'air complet.
          disabled={
            loading || typeof anneeFilter !== 'number' || exportPiste || brouillonIncomplet !== null || aNouveauxIncomplets !== null
            || reportesIncomplets !== null || ventesIndisponibles !== null || libresIndisponibles !== null || tiersNonLu !== null
          }
          title={
            brouillonIncomplet
              ? `Brouillon lu incomplètement (${brouillonIncomplet}) — une piste d'audit partielle est pire qu'absente.`
              : aNouveauxIncomplets
              ? `À-nouveaux lus incomplètement (${aNouveauxIncomplets}) — une piste d'audit partielle est pire qu'absente.`
              : reportesIncomplets
              ? `Soldes reportés lus incomplètement (${reportesIncomplets}) — une piste d'audit partielle est pire qu'absente.`
              : ventesIndisponibles
              ? `Ventes facturées non lues en entier (${ventesIndisponibles}) — une piste d'audit partielle est pire qu'absente.`
              : libresIndisponibles
              ? `Les écritures de l’expert-comptable ne sont pas lues en entier (${libresIndisponibles}) — une piste d'audit partielle est pire qu'absente.`
              : tiersNonLu
              ? phraseDuTiersNonLu(tiersNonLu)
              : typeof anneeFilter !== 'number'
              ? "Sélectionnez une année ci-dessus — une piste d'audit se produit par exercice."
              : "Chaque écriture avec son justificatif (tiers, date, montant, fichier, empreinte SHA-256) et l'opération bancaire réelle, plus les justificatifs validés que rien ne comptabilise."
          }
          onClick={exporterPisteAudit}
        >
          {exportPiste ? 'Export…' : `Exporter la piste d'audit ${typeof anneeFilter === 'number' ? anneeFilter : ''}`}
        </button>
        {/* L'export vers un logiciel vient en DERNIER dans la rangée : ouvert, son aperçu y prend toute la largeur (`flexBasis`), et la
            piste d'audit et le paquet d'archive, rendus après lui, passaient sous l'aperçu, loin des autres exports (banc du 18/12/2026). */}
        {/* L'export vers le logiciel comptable de l'expert-comptable (EXP1) : CE FEC-là, mis en forme par un profil, avec ou sans
            les justificatifs ; derrière son drapeau, aux mêmes préalables que le FEC. */}
        {EXPORT_VERS_UN_LOGICIEL_OFFERT && typeof anneeFilter === 'number' && (
          <ExportVersUnLogiciel
            key={`logiciel-${dossierId}-${anneeFilter}`}
            dossierId={dossierId}
            utilisateur={session?.user.id ?? null}
            nomDuFec={nomFichierFec(dossierSiret, anneeFilter)}
            exercice={exerciceCivil(anneeFilter)}
            fec={numerotationDuFec}
            pieces={piecesValideesAuxEcritures}
            exerciceValide={typeof anneeFilter === 'number' && frontiere !== null && `${anneeFilter}-12-31` <= frontiere}
            indisponible={
              brouillonIncomplet ?? aNouveauxIncomplets ?? reportesIncomplets ?? lettragesManquants ?? ventesIndisponibles
              ?? caisseIndisponible ?? (champsBncIndisponibles !== null && fecValide === null ? champsBncIndisponibles : null)
              ?? (libresIndisponibles !== null ? `les écritures de l’expert-comptable : ${libresIndisponibles}` : null)
              ?? tiersNonLu
              ?? (ventesDesExports === null || operationsDuFec === null ? 'les ventes facturées ou la caisse ne sont pas encore lues' : null)
              ?? (ecrituresFiltrees.length === 0 && aNouveauxExercice.length === 0 ? 'aucune écriture dans cet exercice' : null)
            }
          />
        )}
      </div>

      <TableauDesEcritures dossierId={dossierId} ecrituresFiltrees={ecrituresFiltrees} lettrage={lettrage} loading={loading}
        regroupement={numerotationBrute === null ? null : regroupementDuJournal(numerotationBrute)} />
    </>
  )
}

// LE TABLEAU DU BROUILLON, SA RECHERCHE ET SON TRI (CHARGE2-Q1, 30/11/2026, outils/captures/charge.mjs). Gardés dans l'onglet, la
// recherche et le tri refaisaient à chaque lettre tout ce que l'onglet calcule sur l'année — la génération, les contrôles, les
// ventes facturées, le lettrage — : 3,8 s par frappe, CPU ralenti ×4, sur une année réelle. Ici, une frappe ou un tri ne refait
// que ce tableau. Ce qui ne change pas : la recherche ne filtre QUE les lignes affichées, jamais les données de calcul ni
// l'export — les totaux de TVA et le FEC portent sur `ecrituresFiltrees`, que l'onglet garde. Les brancher sur la recherche
// ferait varier la TVA déductible au fil de la frappe, et surtout exporterait un FEC amputé des lignes qui ne correspondent pas
// au texte tapé — un fichier fiscal incomplet sans que rien ne le signale.
function TableauDesEcritures({ dossierId, ecrituresFiltrees, lettrage, loading, regroupement }: {
  dossierId: string
  /** Les écritures de l'exercice choisi, celles des totaux et des exports : la recherche n'en filtre que l'affichage. */
  ecrituresFiltrees: readonly EcritureBrouillon[]
  /** Le lettrage de chaque ligne (lib/lettrage.ts), celui du FEC. */
  lettrage: ReadonlyMap<string, LettrageDeLigne>
  loading: boolean
  /** Les écritures du FEC de l'exercice affiché (lib/regroupementDesEcritures.ts), ou nul : toutes années, entrées pas lues. */
  regroupement: RegroupementDesEcritures | null
}) {
  const [recherche, setRecherche] = useState('')
  // LA RECHERCHE DIFFÉRÉE (28/11/2026, outils/captures/charge.mjs) : le champ suit la frappe, la liste filtrée la suit dans un rendu
  // que React peut interrompre — une année entière ne fige plus le champ à chaque lettre. Elle ne filtre toujours que l'AFFICHAGE.
  const rechercheDifferee = useDeferredValue(recherche)
  // Le tri choisi d'un clic sur un en-tête (16/11/2026) : l'affichage seul, remis à l'ordre d'origine au changement de dossier.
  const { tri, trierPar, choisirTri } = useTriDuTableau(dossierId)
  // Recalculés quand la liste, la recherche différée ou le tri changent, jamais au rendu urgent d'une frappe.
  const ecrituresAffichees = useMemo(() => ecrituresFiltrees.filter((e) =>
    correspondALaRecherche([e.date, formatDate(e.date), e.compte, e.libelle, e.sens, e.montant], rechercheDifferee),
  ), [ecrituresFiltrees, rechercheDifferee])
  // LE TRI CHOISI PAR UN CLIC SUR UN EN-TÊTE (16/11/2026) : il n'ordonne que les lignes dessinées. Le FEC, la piste d'audit et les
  // totaux de TVA restent sur `ecrituresFiltrees`, dans l'ordre du brouillon.
  //
  // ET L'ÉCRITURE D'UN BLOC (04/12/2026) : dans l'ordre habituel, les lignes suivent l'ordre du FEC, chaque écriture ouverte par
  // un en-tête — sa date, son journal, sa pièce, son débit et son crédit. UN TRI CHOISI DÉFAIT LES BLOCS : trier par montant ou
  // par compte, c'est demander une liste de lignes, et des en-têtes semés entre des lignes de vingt écritures ne diraient rien.
  // La liste est alors à plat, comme avant ; « Ordre habituel » rend les blocs.
  const ecrituresTriees = useMemo(() => trierLignes(ecrituresAffichees, COLONNES_DES_ECRITURES, tri), [ecrituresAffichees, tri])
  const lignesDuTableau = useMemo(
    () => (tri === null ? lignesRegroupees(ecrituresAffichees, regroupement) : ecrituresTriees.map((ligne) => ({ ligne, enTete: null }))),
    [ecrituresAffichees, ecrituresTriees, tri, regroupement],
  )
  // Le RENDU par tranches (lib/useTranchesDuTableau.ts) : la liste reste entière pour les totaux et les exports.
  const tranches = useTranchesDuTableau(lignesDuTableau, dossierId)
  return (
    <>
        <div style={{ marginBottom: 14 }}>
          <BarreRecherche
            valeur={recherche}
            onChange={setRecherche}
            placeholder="Rechercher un compte, un libellé, un montant…"
            affiches={ecrituresAffichees.length}
            total={ecrituresFiltrees.length}
          />
        </div>

        {/* Repliée en fiches sous 520 pixels de carte (08/10/2026) : sur téléphone, le montant et le sens — ce qui fait
            l'écriture — sortaient de la vue, ou passaient derrière un défilement latéral que rien n'annonce. */}
        <div className="card table-scroll" style={{ padding: 0 }}>
          {loading ? (
            <p className="muted" style={{ padding: 20 }}>Chargement…</p>
          ) : ecrituresAffichees.length === 0 ? (
            <div className="empty-state">
              {recherche.trim() ? `Aucune écriture ne correspond à « ${recherche.trim()} ».` : 'Aucune écriture à afficher : « Générer les écritures manquantes » écrit celles des pièces validées.'}
            </div>
          ) : (
            <div className="tableau-adaptable">
              <SelecteurDeTri colonnes={COLONNES_DES_ECRITURES} etat={tri} onChoisir={choisirTri} etroite />
              <table className="table-empilable-etroite">
                <thead>
                  <tr>
                    <EnTeteTriable colonne="date" etat={tri} onTrier={trierPar}>Date</EnTeteTriable>
                    <EnTeteTriable colonne="compte" etat={tri} onTrier={trierPar}>Compte</EnTeteTriable>
                    <EnTeteTriable colonne="libelle" etat={tri} onTrier={trierPar}>Libellé</EnTeteTriable>
                    <EnTeteTriable colonne="montant" etat={tri} onTrier={trierPar}>Montant</EnTeteTriable>
                    <EnTeteTriable colonne="sens" etat={tri} onTrier={trierPar}>Sens</EnTeteTriable>
                  </tr>
                </thead>
                <tbody>
                  {tranches.visibles.map(({ ligne: e, enTete }) => (
                    <Fragment key={e.id}>
                    {enTete !== null && <EnTeteDeLEcriture enTete={enTete} />}
                    <tr>
                      {/* Une `div` par cellule qui porte plusieurs éléments : repliée, la cellule est une rangée flex, et chaque
                          enfant direct y serait une pièce à part — la date et sa pastille écartées au bout de la rangée. */}
                      <td data-libelle="Date">
                        <div>
                          {formatDate(e.date)}
                          {e.statut === 'validee' && (
                            <>{' '}<span className="badge badge-ok" title="Exercice validé : cette écriture ne se modifie ni ne se retire plus.">validée</span></>
                          )}
                        </div>
                      </td>
                      <td data-libelle="Compte">
                        {/* La chasse fixe est sur la `div`, pas sur la cellule : repliée, le libellé de la fiche (`::before`) hériterait de
                            celle de la cellule, et « Compte » s'écrirait en chiffres de machine. */}
                        <div style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>
                          {e.compte}
                          {/* Le lettrage de la ligne (lib/lettrage.ts) : la facture et les règlements qui la soldent portent le
                              même code, celui du FEC (EcritureLet). */}
                          {lettrage.has(e.id) && (
                            <>{' '}<span className="badge badge-neutral" title={`Lettrée le ${formatDate(lettrage.get(e.id)!.date)} : les lignes de ce code se soldent sur ce compte — une facture et ses règlements, ou les pièces lettrées à la main.`}>
                              lettrage {lettrage.get(e.id)!.code}
                            </span></>
                          )}
                        </div>
                      </td>
                      <td data-libelle="Libellé">{e.libelle}</td>
                      <td data-libelle="Montant">{formatMoney(e.montant)}</td>
                      <td data-libelle="Sens">
                        {e.sens === 'debit'
                          ? <span className="badge badge-neutral">Débit</span>
                          : <span className="badge badge-ok">Crédit</span>}
                      </td>
                    </tr>
                    </Fragment>
                  ))}
                </tbody>
              </table>
              <SuiteDuTableau restantes={tranches.restantes} afficherLaSuite={tranches.afficherLaSuite} sentinelle={tranches.sentinelle} />
            </div>
          )}
        </div>
    </>
  )
}

// L'EN-TÊTE D'UNE ÉCRITURE DANS LE TABLEAU DU BROUILLON : une rangée discrète sur toute la largeur — la date, le journal, la pièce,
// et l'écriture entière au centime (débit = crédit), même quand la recherche n'en montre qu'une ligne. Les lignes que le FEC ne
// range pas ont le leur, qui le dit.
function EnTeteDeLEcriture({ enTete }: { enTete: EnTeteDEcriture | 'hors-fec' }) {
  if (enTete === 'hors-fec') {
    return (
      <tr className="entete-d-ecriture">
        <td colSpan={5}>Hors du FEC : ces lignes ne se rattachent à aucune écriture du fichier (le reste d’une pièce supprimée, une vente à réécrire), ou s’y répartissent entre deux écritures (un brouillon à régénérer).</td>
      </tr>
    )
  }
  const equilibree = enTete.debitCentimes === enTete.creditCentimes
  return (
    <tr className="entete-d-ecriture">
      <td colSpan={5}>
        <div className="entete-d-ecriture-contenu">
          <span>
            {formatDate(enTete.date)} · <abbr title={LIBELLES_JOURNAUX[enTete.journal]}>{enTete.journal}</abbr> · pièce {enTete.pieceRef}
          </span>
          <span className="entete-d-ecriture-totaux">
            {equilibree
              ? `débit = crédit = ${formatMoney(enTete.debitCentimes / 100)}`
              : `débit ${formatMoney(enTete.debitCentimes / 100)} ≠ crédit ${formatMoney(enTete.creditCentimes / 100)}`}
          </span>
        </div>
      </td>
    </tr>
  )
}

// LE TABLEAU DES RUPTURES DE LA PISTE D'AUDIT, rendu par tranches comme le brouillon (lib/useTranchesDuTableau.ts, relecture de
// l'onglet Écritures, 12/12/2026) : un relevé déclassé ou des pièces retirées en masse en font des centaines, et chaque geste de
// l'onglet les redessinait toutes. Un composant à lui, pour que le crochet vive sous la carte, qui ne se monte qu'avec des
// ruptures. La liste reste entière pour le compte et le FEC : seul le RENDU est coupé.
function TableauDesRuptures({ ruptures, dossierId }: { ruptures: readonly RuptureAudit[]; dossierId: string }) {
  const tranches = useTranchesDuTableau(ruptures, dossierId)
  return (
    <div className="table-scroll tableau-adaptable">
      <table className="table-empilable-etroite table-empilable-sans-jeu">
        <thead><tr><th>Date</th><th>Compte</th><th>Libellé</th><th>Montant</th><th>Ce qui manque</th></tr></thead>
        <tbody>
          {tranches.visibles.map((r, i) => (
            <tr key={`${r.ecriture.id}-${r.motif}-${i}`}>
              <td data-libelle="Date">{formatDate(r.ecriture.date)}</td>
              <td data-libelle="Compte">{r.ecriture.compte}</td>
              <td data-libelle="Libellé">{r.ecriture.libelle}</td>
              <td data-libelle="Montant">{formatMoney(r.ecriture.sens === 'debit' ? r.ecriture.montant : -r.ecriture.montant)}</td>
              <td data-libelle="Ce qui manque">
                {r.motif === 'sans_justificatif'
                  ? 'aucun justificatif'
                  : 'aucun mouvement bancaire'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <SuiteDuTableau restantes={tranches.restantes} afficherLaSuite={tranches.afficherLaSuite} sentinelle={tranches.sentinelle} />
    </div>
  )
}
