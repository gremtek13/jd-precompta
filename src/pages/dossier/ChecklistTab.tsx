import { useEffect, useMemo, useRef, useState } from 'react'
import { useModulesOuverts } from '../../context/ModulesOuverts'
import { estOuvert } from '../../lib/modulesDuCabinet'
import { supabase } from '../../lib/supabase'
import { typo } from '../../lib/typographie'
import { echecDuGeste, finDePhrase } from '../../lib/messageErreur'
import type { ModeleComptable } from '../../lib/engagement'
import { prochainesEcheancesDeLaDas2 } from '../../lib/etatDas2'
import { ca3AuCalendrierDuCabinet, dateDuCalendrier, jourDImminence } from '../../lib/ca3AuCalendrierDuCabinet'
import { ajouterJours, anneeEtMoisEcoules, aujourdHuiAParis, formatDate, formatMoney, premierJourDuMoisCourant } from '../../lib/format'
import { accorderLeGroupe } from '../../lib/pluriel'
import {
  SANS_IMPOT_SUR_LES_SOCIETES, echeanceDuModeComptable, estEcheanceDeLImpot, prochainesEcheancesDeLEmployeur, prochainesEcheancesDesOptionsDeLaCfe, prochainesEcheancesDuDossier,
} from '../../lib/echeancesFiscales'
import { calculerEvolutionMensuelle, soldesAvecLesMoisNonCouverts, soldesFinDeMois, variationDuDernierMois } from '../../lib/tableauPilotage'
import { echeancesDeLEmployeurSelonLeStatut } from '../../lib/taxeSurLesSalaires'
import { banquesDuDossier, banqueDesLecteurs } from '../../lib/banqueDuMouvement'
import type { PeriodiciteTva, StatutTva } from '../../lib/types'
import type { DossierTab } from '../../components/DossierParcours'
import KpiTile from '../../components/widgets/KpiTile'
import Widget from '../../components/widgets/Widget'
import ProgressRing from '../../components/widgets/ProgressRing'
import MonthlyBars from '../../components/widgets/MonthlyBars'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import { reserveCloturesInconnues } from '../../lib/resteAEnvoyer'
import { lireLaChecklist, type LectureDeLaChecklist } from '../../lib/checklistLecture'
import { lireLesSourcesDeLaFranchise } from '../../lib/seuilsDeLaFranchiseLecture'
import { lireLesParametresDesCotisations } from '../../lib/parametresDesCotisationsLecture'
import type { LectureDesParametres } from '../../lib/parametresDesCotisations'
import { lireLaFranchiseParNature } from '../../lib/franchiseParNatureLecture'
import { lireFichesHorsDeFrance } from '../../lib/piecesHorsDeFranceLecture'
import type { FichesDeLAutoliquidation } from '../../lib/autoliquidationHorsDeFrance'
import { NATURES_ET_SEUILS_PROPRES_PREVUS } from '../../lib/franchiseParNature'
import { franchiseALire, NATURE_TAXABLE_PREVUE } from '../../lib/franchiseDesRecettesTaxables'
import {
  exerciceDesDates, pointsDeLaChecklist, pointsDuParametrageDUnDossierNeuf, pointsSousLesModules, type DocumentAttendu, type PointATraiter,
} from '../../lib/pointsDeLaChecklist'
import { phraseDuSilence } from '../../lib/controlesAssuranceMaladie'
import { useExercicesValides } from '../../context/ExercicesValidesContext'
import EncartFactureElectronique from './EncartFactureElectronique'
import CarteEspaceClient from './CarteEspaceClient'
import AvisChangementDeRib from '../../components/AvisChangementDeRib'
import AlerteHausseDuChiffreDAffaires from './AlerteHausseDuChiffreDAffaires'
import AvisDuRegimeSpecialBnc from './AvisDuRegimeSpecialBnc'
import { useDernierChangementDeRib } from '../../lib/changementDeRibLecture'
import { PAIEMENT_PAR_LA_CAISSE_EXPORTE } from '../../lib/paiementParLaCaisse'
import {
  LIBELLE_OUVRIR_LA_CAISSE, NOM_DU_POINT_DES_SAISIES, exerciceOuLesSaisiesSeVoient, lireLesOperationsVues, phraseDesSaisiesDuClient,
  saisiesDuClientNonVues,
} from '../../lib/caisseDuClientAuCabinet'
import { chercherLesBordereauxDeposes } from '../../lib/bordereauxDeposesLecture'
import {
  BOUTON_CHERCHER_LES_BORDEREAUX, nomDuBordereau, phraseDeCeQuiNAPasEteExamine, phraseDeLaRecherche, PRESENTATION_DE_LA_RECHERCHE,
  TITRE_DE_LA_CARTE_DES_BORDEREAUX, type RechercheDesBordereaux,
} from '../../lib/bordereauxDeposes'
import { chercherLesNumerosDeSecuriteSocialeDeposes } from '../../lib/numerosDeSecuriteSocialeDeposesLecture'
import {
  BOUTON_CHERCHER_LES_NUMEROS, phraseDeLaRechercheDesNumeros, PRESENTATION_DE_LA_RECHERCHE_DES_NUMEROS, TITRE_DE_LA_CARTE_DES_NUMEROS,
  type RechercheDesNumerosDeSecuriteSociale,
} from '../../lib/numerosDeSecuriteSocialeDeposes'
import { REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE } from '../../lib/numerosDeSecuriteSocialeDrapeau'
import type { FicheDemandee } from '../../lib/ficheDemandee'
import { chercherLesFacturesHorsPlateforme } from '../../lib/facturesRecuesHorsPlateformeLecture'
import {
  BOUTON_CHERCHER_HORS_PLATEFORME, nomDeLaFacture, phraseDeLaRechercheHorsPlateforme, phraseDesPiecesSansTexte,
  PRESENTATION_DE_LA_RECHERCHE_HORS_PLATEFORME, TITRE_DE_LA_CARTE_HORS_PLATEFORME, type RechercheHorsPlateforme,
} from '../../lib/facturesRecuesHorsPlateforme'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { useAnnee, useAnneeSiPresente } from '../../context/AnneeContext'
import { useClotureDuDossier } from './useClotureDuDossier'
import { useRegleDuTiersDesPieces } from '../../lib/regleDuTiersDesPiecesLecture'
import { LIBELLES_A_REGENERER_EN_SANTE_PREVUS, pointDesLibellesSelon } from '../../lib/libellesARegenererEnSante'
import type { RegleDuTiersLue } from '../../lib/tiersDesPiecesEnSante'
import { lireLesLecturesPartagees, type LecturesPartagees } from '../../lib/lecturesPartageesDuDossier'
import type { PrealablesDeLaRevision } from '../../lib/prealablesDeLaRevision'
import { tuileDesAnomalies } from '../../lib/tuileDesAnomalies'
import { filtreDeBanqueDuDetail, type FiltreDeBanque } from '../../lib/filtreDeBanqueDemande'

const NB_MOIS_TRESORERIE = 12
const NB_MOIS_COLONNES = 6

// Un document attendu, et le geste qui le marque reçu quand c'en est un qu'on coche (voir lib/pointsDeLaChecklist.ts).
type ItemChecklist = DocumentAttendu & { onToggle?: () => void }

// Première page du dossier — ce qu'il reste à obtenir du client, en un coup d'œil (pastille verte /
// rouge) plutôt qu'à reconstituer en fouillant chaque onglet. Volontairement limité à ce qu'on peut
// vérifier de façon fiable sur des données déjà en base (comptage de mois/documents, mots-clés sur une
// nature d'immobilisation que le cabinet nomme lui-même) — jamais une lecture OCR devinée à l'aveugle.
// Les points qui ne se détectent pas de façon fiable (justificatif titres-restaurant reçu...) sont de
// simples cases à cocher manuellement, pas un faux positif automatique.
// `modele` : le modèle comptable du dossier (lib/engagement.ts), qui décide de ce que ses écritures
// doivent contenir — lues dans l'autre modèle, elles paraîtraient toutes « à régénérer ».
// `periodiciteTva` : le régime du dossier, qui dit quelles périodes de TVA attendent une déclaration.
// `statutTva` : son statut de TVA (lib/statutTva.ts) — nul, il est à préciser, et c'est un paramétrage à finir.
// `ventesParLesFactures` : le réglage du dossier (ligne 28.65, étape VF5f) — basculé, la Vue d'ensemble lit aussi ses ventes
// facturées et dit les mouvements réservés à leurs encaissements et les encaissements qui attendent leur mouvement.
// `codeNaf` : le code NAF du dossier tel que lu (`undefined` tant qu'il ne l'est pas) — les contrôles des paiements de
// l'assurance maladie (NOE6) ne se disent que là où leur section s'offre (lib/sectionAssuranceMaladie.ts).
// `premiereAnneeTenue` : la première année que le cabinet tient pour ce dossier (NEUF3-Q3 (A), lib/premiereAnneeTenue.ts), nulle quand
// il ne l'a pas dite — ou le drapeau baissé — : l'exercice précédent qui lui est antérieur ne se réclame pas. Sans valeur par défaut.
// `premiereAnneeTenueLue` : la même colonne TELLE QUE LUE — `undefined` pas lue (ou le drapeau baissé), nulle « non dite » — : le
// cadre « Paramétrage à compléter » ne la dit non dite que lue (relecture du 12/12/2026). Sans valeur par défaut.
//
// SES POINTS SE CALCULENT DANS lib/pointsDeLaChecklist.ts, ET SE LISENT PAR lib/checklistLecture.ts : l'onglet de la
// révision (ligne 41, étape R3) range les mêmes points dans ses cycles, et deux copies auraient divergé.
/** La coche d'un justificatif qu'aucune ligne n'a rendue : changée depuis la lecture, ou écartée par la base. */
export const COCHE_CHANGEE_DEPUIS =
  'Ce justificatif n’a pas été marqué : il a changé depuis la lecture de la Vue d’ensemble, ou la base ne l’a pas laissé écrire. La Vue d’ensemble est relue.'

type ProprietesDeLaVueDEnsemble = {
  dossierId: string
  codeNaf: string | null | undefined
  premiereAnneeTenue: number | null
  premiereAnneeTenueLue: number | null | undefined
  assujettiTva: boolean
  periodiciteTva: PeriodiciteTva
  statutTva: StatutTva | null
  modele: ModeleComptable
  ventesParLesFactures: boolean
  // `fiche` : la fiche à ouvrir dans l'onglet visé (BOR6T-Q2 (A), lib/ficheDemandee.ts) — un bordereau déjà déposé.
  // `filtre` : le filtre de Banque que le point désigne (VUE-Q3 (A), lib/filtreDeBanqueDemande.ts).
  onNavigate: (tab: DossierTab, fiche?: FicheDemandee, filtre?: FiltreDeBanque) => void
}

// LES PRÉALABLES DE LA VALIDATION DANS LA TUILE « ANOMALIES » (VUE-SEV-Q1 (A), VUE-SEV-Q2 (A), 21/12/2026) : la Vue d'ensemble
// monte la lecture et les calculs mêmes de Clôture (useClotureDuDossier), comme l'onglet Révision, et la tuile compte les préalables
// bloquants de l'exercice affiché (lib/tuileDesAnomalies.ts) — jamais une règle recopiée. Les lectures que les deux comptent (les
// pièces, le relevé, le brouillon…) partent une fois (lib/lecturesPartageesDuDossier.ts) : la Vue d'ensemble les prend et les passe
// au crochet (`chargerAvec`), qui ne lit rien d'autre de lui-même que ce qu'elle ne lit pas.
// Hors d'un exercice choisi (l'écran rendu seul, sans <AnneeProvider>), le crochet ne se monte pas — il suit l'exercice de
// l'en-tête — et la tuile ne dit d'aucun préalable qu'il retient la validation.
export default function ChecklistTab(proprietes: ProprietesDeLaVueDEnsemble) {
  return useAnneeSiPresente() === null
    ? <VueDEnsemble {...proprietes} cloture={null} tiersDesPieces={null} />
    : <VueDEnsembleAvecLaCloture {...proprietes} />
}

function VueDEnsembleAvecLaCloture(proprietes: ProprietesDeLaVueDEnsemble) {
  const { dossierId, assujettiTva, periodiciteTva, modele, ventesParLesFactures, codeNaf } = proprietes
  // La règle du tiers des pièces en santé (PATIENT-FEC-Q1), que les préalables de la validation lisent comme Clôture : le drapeau
  // baissé, la règle d'hier, rien de lu.
  const tiersDesPieces = useRegleDuTiersDesPieces(dossierId, codeNaf, null)
  const cloture = useClotureDuDossier({ dossierId, assujettiTva, periodiciteTva, modele, ventesParLesFactures, lectures: 'de_l_appelant', tiersDesPieces })
  const { annee } = useAnnee()
  const exercice = typeof annee === 'number' ? { annee, prealables: cloture.prealablesDeLExercice(annee) } : null
  return <VueDEnsemble {...proprietes} cloture={{ chargerAvec: cloture.chargerAvec, exercice }} tiersDesPieces={tiersDesPieces} />
}

// `cloture` : nulle hors d'un exercice choisi ; sinon, de quoi charger le crochet de Clôture avec les lectures prises ici, et les
// préalables de l'exercice affiché (nul sous « Toutes »). `tiersDesPieces` : la règle du tiers que le crochet lit, nulle avec lui —
// l'écran rendu seul ne la lit pas, et le point des libellés d'avant la règle (PATIENT-FEC-Q2) ne s'y calcule pas.
function VueDEnsemble({
  dossierId, assujettiTva, periodiciteTva, statutTva, modele, ventesParLesFactures, codeNaf, premiereAnneeTenue, premiereAnneeTenueLue, onNavigate,
  cloture, tiersDesPieces,
}: ProprietesDeLaVueDEnsemble & {
  cloture: {
    chargerAvec: (lectures: LecturesPartagees) => Promise<void>
    exercice: { annee: number; prealables: PrealablesDeLaRevision } | null
  } | null
  tiersDesPieces: RegleDuTiersLue | null
}) {
  const { ouverts: modulesOuverts } = useModulesOuverts()
  // L'exercice de l'en-tête, que le bouton d'un point règle sur celui de ses éléments AVANT d'ouvrir l'onglet (relecture adverse
  // du 28/11/2026) : les points comptent tout le dossier, Pièces et Banque ne montrent que l'exercice choisi.
  const exerciceDeLEntete = useAnneeSiPresente()
  function allerAuPoint(p: PointATraiter) {
    if (p.exercice !== undefined && exerciceDeLEntete !== null) exerciceDeLEntete.setAnnee(p.exercice)
    // Banque s'ouvre sur le filtre que la phrase du point désigne (VUE-Q3 (A)) ; sans filtre nommé, celui d'hier.
    const filtre = p.cible === 'banque' ? filtreDeBanqueDuDetail(p.detail) : null
    if (filtre) onNavigate(p.cible, undefined, filtre)
    else onNavigate(p.cible)
  }
  // Les tuiles et les documents attendus suivent la même règle (relecture adverse du 12/12/2026) : « Relevés bancaires 2026 »,
  // réclamé en janvier 2027, ouvrait Banque sous 2027, qui n'en montrait rien ; « Pièces à valider » comptait tout le dossier.
  function allerALExercice(exercice: number | 'toutes' | undefined, cible: DossierTab) {
    if (exercice !== undefined && exerciceDeLEntete !== null) exerciceDeLEntete.setAnnee(exercice)
    onNavigate(cible)
  }
  // Ce que les exercices validés ont figé ne se compare plus : la base refuse de le réécrire, et le dire
  // « à régénérer » laisserait un point en erreur que rien ne lève (lib/validationExercice.ts).
  const { frontiere, anneesValidees } = useExercicesValides()
  // Tout ce que les points lisent, avec les drapeaux de ses lectures partielles (lib/checklistLecture.ts). Nul avant
  // la première lecture : rien ne s'affirme d'une liste pas encore revenue.
  const [lecture, setLecture] = useState<LectureDeLaChecklist | null>(null)
  // Le début d'activité de l'onglet Cotisations, lu par la lecture de cet onglet (`lireLesParametresDesCotisations`, qui ne rejette
  // jamais), pour le seul point du paramétrage qui le dit (relecture du 12/12/2026). Nul tant qu'il n'est pas revenu ; gardé avec
  // son dossier par la lecture elle-même (`dossierId`).
  const [parametresDesCotisations, setParametresDesCotisations] = useState<LectureDesParametres | null>(null)
  const [loading, setLoading] = useState(true)
  // Le dernier changement du RIB des factures (étape A5b3b), lu À PART des points : sa panne ne tait que son avis, jamais la Vue
  // d'ensemble, qui ne l'attend pas — et la lecture survit aux relectures des points (elle ne repart qu'avec le dossier).
  // Le RIB ne sert qu'aux factures : sans le module « Facturation » (un cabinet au socle seul), ni lecture ni avis — son bouton
  // mènerait à un onglet qui ne se monte pas (NEUF, 02/12/2026), comme la liste des RIB à confirmer du tableau de bord.
  const facturationOuverte = estOuvert('facturation', modulesOuverts)
  const changementDuRib = useDernierChangementDeRib(facturationOuverte ? dossierId : null)
  // LES BORDEREAUX DE TÉLÉTRANSMISSION DÉJÀ DÉPOSÉS (BOR6T-Q2 (A) ; lib/bordereauxDeposes.ts) : cherchés d'un clic, jamais à
  // l'ouverture — la recherche lit des textes de patients et parcourt chaque texte du dossier. Nulle avant le clic ; gardée avec
  // le dossier lu, et ne vaut que pour lui. Un verrou contre deux clics : une seule recherche à la fois.
  const [bordereaux, setBordereaux] = useState<RechercheDesBordereaux | 'en_cours' | null>(null)
  const rechercheDesBordereauxEnCours = useRef(false)
  async function chercherLesBordereaux() {
    if (rechercheDesBordereauxEnCours.current) return
    rechercheDesBordereauxEnCours.current = true
    setBordereaux('en_cours')
    try {
      setBordereaux(await chercherLesBordereauxDeposes(dossierId))
    } finally {
      rechercheDesBordereauxEnCours.current = false
    }
  }
  const rechercheDesBordereaux = bordereaux !== null && bordereaux !== 'en_cours' && bordereaux.dossierId === dossierId ? bordereaux : null
  // LES NUMÉROS DE SÉCURITÉ SOCIALE DÉJÀ DÉPOSÉS (PATIENT-DOC-Q1 (A) ; lib/numerosDeSecuriteSocialeDeposes.ts) : la même règle que
  // les bordereaux — un clic, jamais l'ouverture ; gardée avec le dossier lu ; un verrou contre deux clics —, offerte le drapeau
  // levé seulement (lib/numerosDeSecuriteSocialeDrapeau.ts, lu au rendu).
  const [numeros, setNumeros] = useState<RechercheDesNumerosDeSecuriteSociale | 'en_cours' | null>(null)
  const rechercheDesNumerosEnCours = useRef(false)
  async function chercherLesNumeros() {
    if (rechercheDesNumerosEnCours.current) return
    rechercheDesNumerosEnCours.current = true
    setNumeros('en_cours')
    try {
      setNumeros(await chercherLesNumerosDeSecuriteSocialeDeposes(dossierId))
    } finally {
      rechercheDesNumerosEnCours.current = false
    }
  }
  const rechercheDesNumeros = REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE && numeros !== null && numeros !== 'en_cours' && numeros.dossierId === dossierId
    ? numeros : null
  // LES FACTURES D'ACHAT REÇUES HORS DE LA PLATEFORME (FE-007 ; lib/facturesRecuesHorsPlateforme.ts) : cherchées d'un clic, comme
  // les bordereaux — la recherche lit des textes. Gardée avec le dossier lu ; un verrou contre deux clics.
  const [horsPlateforme, setHorsPlateforme] = useState<RechercheHorsPlateforme | 'en_cours' | null>(null)
  const rechercheHorsPlateformeEnCours = useRef(false)
  async function chercherHorsPlateforme() {
    if (rechercheHorsPlateformeEnCours.current) return
    rechercheHorsPlateformeEnCours.current = true
    setHorsPlateforme('en_cours')
    try {
      setHorsPlateforme(await chercherLesFacturesHorsPlateforme(dossierId))
    } finally {
      rechercheHorsPlateformeEnCours.current = false
    }
  }
  const rechercheHorsPlateforme = horsPlateforme !== null && horsPlateforme !== 'en_cours' && horsPlateforme.dossierId === dossierId ? horsPlateforme : null

  // Seule la dernière lecture partie écrit : une relecture plus ancienne, revenue après, ne remplace rien (lib/derniereLecture.ts).
  const commencerLecture = useDerniereLecture()
  // En franchise, comme hier ; exonéré, le drapeau de la préparée 43 levé (TVACMP-Q1 (A), lib/franchiseDesRecettesTaxables.ts) :
  // les recettes et les natures du dossier, que le point des recettes taxables juge. Baissé, un dossier exonéré ne lit rien de plus.
  const luePourLaFranchise = franchiseALire(statutTva, NATURES_ET_SEUILS_PROPRES_PREVUS, NATURE_TAXABLE_PREVUE)
  // `relecture` : après un geste de l'écran (la coche d'un justificatif), les points restent affichés le temps de la relecture —
  // le squelette d'une première lecture vidait la page et la faisait sauter en haut (relecture adverse du 12/12/2026).
  async function load(relecture = false) {
    const courante = commencerLecture()
    if (!relecture) setLoading(true)
    // Les lectures que la Vue d'ensemble et Clôture comptent, prises une fois et passées aux deux ; hors d'un exercice choisi (pas
    // de crochet de Clôture), la Vue d'ensemble lit les siennes comme hier. Le crochet numérote ses propres relectures.
    const partagees = cloture === null ? null : lireLesLecturesPartagees(dossierId)
    if (cloture !== null && partagees !== null) void cloture.chargerAvec(partagees)
    // Les recettes d'un dossier en franchise en base, confrontées aux seuils de l'art. 293 B du CGI (lib/seuilsDeLaFranchise.ts) :
    // lues avec le reste, pour ce dossier seul ; un autre statut ne lit rien de plus. En franchise, le dossier n'est pas assujetti
    // (`assujetti_tva` est déduit du statut en base) : ses recettes se comptent sans TVA. Seul le passage en franchise ou hors d'elle
    // relit — un autre changement de statut recalcule les points sans relecture.
    // Le drapeau `NATURES_ET_SEUILS_PROPRES_PREVUS` levé (TVA4-Q1 (A)), les recettes avant leur réduction et la case et les natures
    // du dossier, jugées par nature de recette ; baissé, la lecture d'hier, seule.
    const [lue, franchise, fiches, parametres] = await Promise.all([
      lireLaChecklist(dossierId, ventesParLesFactures, modele.plan, partagees),
      !luePourLaFranchise ? Promise.resolve(null)
        : NATURES_ET_SEUILS_PROPRES_PREVUS ? lireLaFranchiseParNature(dossierId, false)
          : lireLesSourcesDeLaFranchise(dossierId, false, modele.mode),
      // Les fiches des achats hors de France (TVACMP-Q2 (B)), lues quel que soit le statut : le point ne parle que d'un dossier
      // exonéré ou en franchise, et un statut changé dans l'onglet TVA recalcule les points sans relecture. Refusée ou partielle, la
      // lecture revient avec son motif, et le point dit qu'il ne sait pas.
      lireFichesHorsDeFrance(dossierId),
      lireLesParametresDesCotisations(dossierId),
    ])
    if (!courante()) return
    setParametresDesCotisations(parametres)
    const fichesHorsDeFrance: FichesDeLAutoliquidation = fiches.motif !== null ? { etat: 'partielles', motif: fiches.motif } : { etat: 'lues', fiches: fiches.fiches }
    setLecture({ ...lue, franchise: franchise !== null && franchise.dossierId === dossierId ? franchise : null, fichesHorsDeFrance })
    setLoading(false)
  }

  useEffect(() => { load() }, [dossierId, ventesParLesFactures, modele.plan, luePourLaFranchise, modele.mode])

  // Le verrou de la coche (relecture adverse du 12/12/2026) : la coche lue se retient, et le second clic du même rendu, parti de
  // la même coche, ne trouvait plus de ligne — l'écran disait « changé depuis la lecture » d'un justificatif qu'il venait de marquer.
  const cocheEnCours = useRef(false)
  async function toggleJustificatif(champ: 'justificatif_tickets_restaurant_recu' | 'justificatif_cheques_vacances_recu') {
    const info = lecture?.info
    if (!info) return
    if (cocheEnCours.current) return
    cocheEnCours.current = true
    try {
      // La coche lue se retient, et la ligne rendue se lit (audit du 28/11/2026) : inversée deux fois, depuis deux onglets, la
      // coche revenait à son état d'origine pendant que chaque écran croyait l'avoir posée ; et une mise à jour que la base
      // n'applique pas ne lève rien.
      const { data: cochee, error: erreurCoche } = await supabase.from('informations_dossier').update({ [champ]: !info[champ] })
        .eq('id', info.id).eq(champ, info[champ]).select('id').maybeSingle()
      // Refusée, la coche se DIT : la relecture la remet comme avant, et sans un mot on croirait le justificatif noté.
      if (erreurCoche) window.alert(finDePhrase(echecDuGeste(`Ce justificatif n’a pas pu être marqué`, erreurCoche, 'refus de la base')))
      else if (!cochee) window.alert(COCHE_CHANGEE_DEPUIS)
      await load(true)
    } finally {
      cocheEnCours.current = false
    }
  }

  // Même instant pour les deux (voir anneeEtMoisEcoules) : « N mois écoulés » ne désigne des mois que
  // rapporté à SON année, et ces trois écrans doivent dire la même chose au même moment. Lus à chaque rendu, ce sont des
  // valeurs simples : les points qui en dépendent se recalculent quand le jour change, jamais sur un jour d'hier.
  const { annee: anneeCourante, moisEcoules } = anneeEtMoisEcoules()
  const aujourdHuiFiscal = aujourdHuiAParis()
  const premierJourDuMois = premierJourDuMoisCourant()
  const moduleAssuranceMaladieOuvert = estOuvert('assurance_maladie', modulesOuverts)
  // LES POINTS DE LA VUE D'ENSEMBLE (lib/pointsDeLaChecklist.ts), calculés une fois par changement de ce qu'ils lisent — la
  // lecture, la recherche des bordereaux, les réglages du dossier, les exercices validés, le jour — et non à chaque rendu
  // (le banc de charge, 27/11/2026 : une centaine de millisecondes sur une année). Nuls avant la première lecture.
  // Les relevés incohérents et les doublons de contenu sont BEST-EFFORT ici : illisibles, ils se lisent comme vides —
  // l'échec est journalisé par la lecture —, comme avant que leurs lectures sortent de cet écran.
  const points = useMemo(() => (lecture === null ? null : pointsDeLaChecklist(
    {
      ...lecture, relevesIncoherents: lecture.relevesIncoherents ?? [], doublonsTexte: lecture.doublonsTexte ?? [],
      bordereauxDeposes: rechercheDesBordereaux, numerosDeSecuriteSociale: rechercheDesNumeros, facturesHorsPlateforme: rechercheHorsPlateforme,
      // PATIENT-FEC-Q2 (A) : la règle du tiers que la page tient, et la lecture du dossier, entière ou non. Nul le drapeau baissé.
      libellesARegenererEnSante: tiersDesPieces === null ? null
        : pointDesLibellesSelon(LIBELLES_A_REGENERER_EN_SANTE_PREVUS, tiersDesPieces, lecture.lectureIncomplete),
    },
    {
      assujettiTva, periodiciteTva, statutTva, modele, frontiere, anneesValidees, aujourdHui: aujourdHuiFiscal, anneeCourante, moisEcoules,
      premierJourDuMois, premiereAnneeTenue,
      offreAssuranceMaladie: { codeNaf, moduleOuvert: moduleAssuranceMaladieOuvert },
    },
  )), [
    lecture, rechercheDesBordereaux, rechercheDesNumeros, rechercheHorsPlateforme, assujettiTva, periodiciteTva, statutTva, modele, frontiere, anneesValidees, aujourdHuiFiscal,
    anneeCourante, moisEcoules, premierJourDuMois, premiereAnneeTenue, codeNaf, moduleAssuranceMaladieOuvert, tiersDesPieces,
  ])

  if (loading || !lecture || !points) {
    return (
      <div className="bento" aria-busy="true" aria-label="Chargement">
        <div className="skeleton skeleton-kpi span-3" />
        <div className="skeleton skeleton-kpi span-3" />
        <div className="skeleton skeleton-kpi span-3" />
        <div className="skeleton skeleton-kpi span-3" />
        <div className="skeleton skeleton-widget span-7" />
        <div className="skeleton skeleton-widget span-5" />
      </div>
    )
  }

  // LE CALENDRIER DE LA CFE, DE LA CVAE ET DE LA LIASSE (lib/echeancesFiscales.ts), les douze prochains mois, lu à Paris
  // comme l'administration date ses échéances. Chaque échéance DIT à qui elle s'adresse : la Checklist ne sait ni la CFE
  // de l'an dernier, ni la CVAE, ni si un établissement a été créé, et elle ne les devine pas. La 2035 n'est pas la
  // liasse d'un dossier tenu en engagement : son échéance n'y figure pas, celles de la CFE et de la CVAE si.
  // L'IS (LIA8, derrière CALENDRIER_IS_EXPORTE) : le régime d'un exercice ne se lit pas encore en base (LIA4), aucun
  // dossier ne l'a donc au calendrier ; le module rend alors le calendrier d'hier, à l'octet.
  const { echeances: echeancesDuDossier, avis: avisDuCalendrier } = prochainesEcheancesDuDossier(aujourdHuiFiscal, SANS_IMPOT_SUR_LES_SOCIETES)
  // La taxe sur les salaires (comparaison n° 5, rang 01) : au cabinet seul, hors de « Mon échéancier » (ECHTS-Q1) ; tue pour un
  // dossier en franchise (dispensé, TS-003) ou redevable de la TVA, son statut lu (lib/taxeSurLesSalaires.ts).
  // La DAS2 (comparaison n° 5, CHG-026), à la date de l'état préparatoire de Clôture : au cabinet seul, comme la taxe.
  // La CA3 (comparaison n° 5, TVA-271) d'un dossier redevable, au mois, par la règle même de « Mon échéancier »
  // (lib/ca3AuCalendrierDuCabinet.ts) : rien en franchise, exonéré, ou d'un statut à préciser.
  // Les dates d'option du prélèvement de la CFE (comparaison n° 5, CFE-056) : au cabinet seul, comme la taxe.
  const calendrierFiscal = [
    ...echeancesDuDossier, ...echeancesDeLEmployeurSelonLeStatut(prochainesEcheancesDeLEmployeur(aujourdHuiFiscal), statutTva),
    ...prochainesEcheancesDeLaDas2(aujourdHuiFiscal), ...ca3AuCalendrierDuCabinet(aujourdHuiFiscal, statutTva, periodiciteTva),
    ...prochainesEcheancesDesOptionsDeLaCfe(aujourdHuiFiscal),
  ]
    .filter((e) => echeanceDuModeComptable(e, modele.mode))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  // Une CA3, dont seul le mois est sûr, est imminente dès que le 15 du mois l'est — le plus tôt que tombe son jour limite.
  const imminente = (e: (typeof calendrierFiscal)[number]) => jourDImminence(e) <= ajouterJours(aujourdHuiFiscal, 30)

  const {
    lectureIncomplete, ouvertureIncomplete, soldesReportesIncomplets, ouverture, clotureInconnue, infoInconnue, ecritures, piecesAValider,
    ventesIncompletes, entreesDeLaCaisseIncompletes, piecesAValiderIncompletes, ecrituresIncompletes, releveIncomplet,
  } = lecture
  const {
    pointsParametrage: pointsParametrageCalcules, pointsTravail: pointsTravailCalcules, documentsAttendus, relevesDeLaTuile,
    piecesConfianceBasse, assuranceMaladie,
  } = points
  // Les points des seuls modules ouverts du cabinet (conception 56, OPT3) : le drapeau baissé, tous ceux d'hier.
  // Le paramétrage d'un dossier neuf (relecture du 12/12/2026, `pointsDuParametrageDUnDossierNeuf`) : le début d'activité, la
  // première année tenue et le compte bancaire, sur ce qui a été LU seulement — la Vue d'ensemble seule les dit.
  const pointsParametrage = pointsSousLesModules([
    ...pointsParametrageCalcules,
    ...pointsDuParametrageDUnDossierNeuf(dossierId, {
      parametresDesCotisations, premiereAnneeTenueLue, comptesBancaires: lecture.comptesBancaires,
    }),
  ], modulesOuverts)
  const pointsTravail = pointsSousLesModules(pointsTravailCalcules, modulesOuverts)
  const moisAttendusDeLaTuile = relevesDeLaTuile.exercice.moisAttendus.length
  const items: ItemChecklist[] = documentsAttendus.map((item) => {
    const coche = item.coche
    return coche ? { ...item, onToggle: () => toggleJustificatif(coche) } : item
  })

  // Les relevés d'une année que la tenue ne couvre pas encore ne comptent pas (CABNEUF-Q5) : sans rien d'autre à compter, pas d'anneau.
  const itemsComptes = items.filter((i) => !i.rienAReclamer)
  const nbManquants = itemsComptes.filter((i) => !i.ok).length
  const nbOk = itemsComptes.length - nbManquants
  const anneauDesDocuments = itemsComptes.length > 0 || itemsComptes.length === items.length

  // Tendances de trésorerie (compte 512 du brouillon d'écritures, voir lib/tableauPilotage) —
  // indépendantes de l'exercice sélectionné dans l'en-tête : une pente récente reste utile même en
  // consultant une année passée.
  // Toute la banque du dossier (MCB5, quatrième partie) : le rôle et le 512 propre de chaque compte bancaire ; des comptes
  // illisibles, aucune série (elle tairait un compte) — la lecture le dit déjà par son bandeau.
  // Un brouillon lu en partie (relecture adverse du 12/12/2026) ne trace ni solde ni graphique : une partie des écritures de la
  // banque donnerait un montant faux, et son absence passerait pour « aucune écriture bancaire ».
  const banqueDuDossier = banqueDesLecteurs(modele.plan, banquesDuDossier(lecture.comptesBancaires, modele.plan))
  const soldes = banqueDuDossier === null || ecrituresIncompletes !== null ? [] : soldesFinDeMois(ecritures, NB_MOIS_TRESORERIE, ouverture, banqueDuDossier)
  const soldeActuel = soldes.length > 0 ? soldes[soldes.length - 1].solde : null
  // La courbe de la tuile : un mois sans écriture de banque s'y montre non couvert, la courbe coupée (STATS-MOIS-Q1).
  const tendanceDesSoldes = soldesAvecLesMoisNonCouverts(soldes, NB_MOIS_TRESORERIE)
  const moisNonCouverts = tendanceDesSoldes.filter((s) => s.solde === null).length
  const variationSolde = variationDuDernierMois(soldes)
  const evolutionMensuelle = banqueDuDossier === null || ecrituresIncompletes !== null ? [] : calculerEvolutionMensuelle(ecritures, NB_MOIS_COLONNES, banqueDuDossier)
  // La tuile « Trésorerie » se tait sur une ouverture ou un brouillon lus en partie : ni montant, ni couleur.
  const tresorerieMuette = ouvertureIncomplete !== null || ecrituresIncompletes !== null
  // Une lecture partielle tait des points : le vide ne s'affirme alors plus (« rien à signaler »), il se dit de ce qui a été lu
  // (relecture adverse du 12/12/2026 ; le bandeau d'au-dessus dit quoi).
  // Les deux lectures BEST-EFFORT (les contrôles des relevés, les doublons de contenu) se lisent vides quand elles échouent ; leur
  // silence se dit (relecture adverse du câblage, 12/12/2026) — sans quoi la liste affirmait « Rien à signaler » et la tuile passait
  // au vert sur des points qu'elle n'avait pas pu juger.
  const silencesDesLecturesAuMieux = [
    ...(lecture.relevesIncoherents === null
      ? ['Les contrôles des relevés bancaires n’ont pas pu être lus : les points « relevés qui ne bouclent pas » et « relevés qui ne se suivent pas » se taisent donc — leur silence ne prouve rien. Rechargez la page avant de vous y fier.']
      : []),
    ...(lecture.doublonsTexte === null
      ? ['Les documents déposés plusieurs fois n’ont pas pu être cherchés : le point des doublons de contenu se tait donc — son silence ne prouve rien. Rechargez la page avant de vous y fier.']
      : []),
  ]
  const lecturePartielle = silencesDesLecturesAuMieux.length > 0 || [
    lectureIncomplete, ouvertureIncomplete, soldesReportesIncomplets, ventesIncompletes, entreesDeLaCaisseIncompletes, phraseDuSilence(assuranceMaladie),
  ].some((motif) => motif !== null)
  // Le paramétrage dit aussi le début d'activité, lu à part (`lireLesParametresDesCotisations`) : lu en partie, « rien à compléter »
  // ne s'affirme pas plus que sur une lecture partielle des points.
  const parametragePartiel = lecturePartielle || (parametresDesCotisations !== null && parametresDesCotisations.etat === 'incomplets')

  // Les saisies du client dans sa caisse que ce navigateur n'a pas vues (étape C11) : sur la caisse en base, lue en entier,
  // pour CE dossier ; la mémoire du navigateur relue au rendu (l'onglet Caisse l'écrit quand il montre la caisse).
  const caisseLue = lecture.caisse
  const vues = lireLesOperationsVues(dossierId)
  const saisiesNonVues = caisseLue.enBase && caisseLue.complete && caisseLue.dossierId === dossierId
    ? saisiesDuClientNonVues(caisseLue.lignes, vues) : null
  const phraseDesSaisies = saisiesNonVues === null ? null : phraseDesSaisiesDuClient(saisiesNonVues.length, vues)
  // Le bouton ouvre la caisse sous l'exercice qui les montre : l'onglet ne retient « vue » qu'une saisie qu'il montre (diff-3#1).
  const exerciceDesSaisies = saisiesNonVues === null ? undefined : exerciceOuLesSaisiesSeVoient(saisiesNonVues, exerciceDeLEntete?.annee)

  // Liste de points (Paramétrage / Travail à effectuer) : même présentation pour les deux, un compteur
  // séparé par groupe plutôt qu'un total unique mélangeant leurs natures (voir audit ergonomie). Les
  // lignes sont juste séparées par un filet, la couleur réservée à la pastille de chaque ligne plutôt
  // qu'à la bordure entière du bloc.
  function listePoints(points: PointATraiter[], texteVide: string) {
    if (points.length === 0) return <p className="widget-vide">{texteVide}</p>
    return (
      <div>
        {points.map((p) => (
          <div key={p.id} className="check-ligne">
            <span className={`check-dot ${p.severite === 'erreur' ? 'check-manque' : 'check-attention'}`} />
            <div className="check-ligne-corps">
              <div className="check-ligne-libelle">{typo(p.sansNombre ? p.label : `${p.nb} ${p.label}`)}</div>
              {p.detail && <div className="check-ligne-detail">{typo(p.detail)}</div>}
            </div>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => allerAuPoint(p)}>
              {p.action}
            </button>
          </div>
        ))}
      </div>
    )
  }

  return (
    <>
      <BandeauLecturePartielle
        quoi="Les données du dossier"
        motif={lectureIncomplete}
        consequence={
          'Les points ci-dessous portent donc sur une partie du dossier : l’absence d’alerte ne prouve ' +
          'plus rien. Rechargez la page avant de vous y fier.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les à-nouveaux du dossier"
        accord="lus"
        motif={ouvertureIncomplete}
        consequence={
          'La tuile Trésorerie ne peut donc pas partir du solde repris : elle n’affiche aucun montant ' +
          'plutôt qu’un solde faux. Et les points qui en dépendent se taisent : les ' +
          'dotations aux amortissements, les forfaits kilométriques, et l’écriture de la facture d’un bien — ' +
          'c’est l’ouverture qui dit ce qui est déjà dans la balance reprise. Et l’ouverture de l’exercice, confrontée à la ' +
          'clôture du précédent, ne se juge pas sur une reprise lue à moitié. Rechargez la page.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les soldes reportés des exercices validés"
        accord="lus"
        motif={soldesReportesIncomplets}
        consequence={
          'Le point « l’ouverture de l’exercice ne reprend pas la clôture du précédent » se tait donc — son silence ne prouve ' +
          'rien : l’ouverture d’un exercice se lit dans ces soldes. Rechargez la page avant de vous y fier.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les ventes facturées du dossier"
        motif={ventesIncompletes}
        consequence={
          'Les points « mouvements réservés à des encaissements de factures » et « encaissements sans mouvement du relevé » ' +
          'se taisent donc — leur silence ne prouve rien —, et les lignes non rapprochées comptent peut-être des mouvements ' +
          'réservés. Rechargez la page avant de vous y fier.'
        }
      />
      {/* LA CAISSE (ligne 26.6, étape C3b) : ses opérations, ou une lecture dont ses points dépendent, lues en partie — ses
          quatre points se taisent. Muet pour une caisse absente (le drapeau baissé). */}
      <BandeauLecturePartielle
        quoi="La caisse du dossier"
        accord="lue"
        motif={entreesDeLaCaisseIncompletes}
        consequence={
          'Les points de la caisse — une opération à reprendre, une caisse négative, une recette en espèces à revoir, un versement ' +
          'd’espèces rangé en recette — se taisent donc : leur silence ne prouve rien. ' +
          // Depuis C9b, la migration en base : une caisse lue en partie ne dit pas les paiements de pièces en espèces.
          (PAIEMENT_PAR_LA_CAISSE_EXPORTE
            ? 'Ses opérations lues en partie, les paiements de pièces par la caisse ne sont pas connus : les points qui jugent une ' +
              'pièce par ses paiements — en attente de rapprochement, payée en partie, montant introuvable, à régénérer pour une ' +
              'pièce payée en espèces — se taisent aussi. '
            : '') +
          'Rechargez la page avant de vous y fier.'
        }
      />
      {/* LES PAIEMENTS DE L'ASSURANCE MALADIE (NOE6) lus en partie ou refusés : leurs cinq points se taisent, et cela se dit ICI,
          pour eux seuls — jamais dans « les données du dossier ». Muet hors de la section, le module fermé ou tout lu. */}
      {phraseDuSilence(assuranceMaladie) && <p className="error-text">{phraseDuSilence(assuranceMaladie)}</p>}
      {silencesDesLecturesAuMieux.map((phrase) => <p key={phrase} className="error-text">{phrase}</p>)}
      {reserveCloturesInconnues(clotureInconnue, anneeCourante, { technique: true, premiereAnneeTenue }) && (
        <p className="error-text">{reserveCloturesInconnues(clotureInconnue, anneeCourante, { technique: true, premiereAnneeTenue })}</p>
      )}
      {infoInconnue && (
        <p className="error-text">
          {infoInconnue} Les points qui en dépendent sont donc absents de la liste ci-dessous —
          véhicule, tickets restaurant, chèques vacances : ni réclamés, ni déclarés à jour.
        </p>
      )}
      <div className="bento">
        {/* L'avis d'un changement du RIB des factures (étape A5b3a/b), AU-DESSUS des tuiles : un RIB proposé par un accès client
            attend le cabinet tant qu'il n'est ni confirmé ni remplacé, le reste trente jours. Rien d'écrit, aucune fenêtre ; son
            bouton mène à l'onglet Factures. Muet tant que la lecture n'est pas revenue et sur « aucun changement ». */}
        {facturationOuverte && <AvisChangementDeRib espace="cabinet" lecture={changementDuRib} className="span-12" onNavigate={onNavigate} />}
        {/* L'alerte du chiffre d'affaires, à la hausse et à la baisse (la demande du cabinet du 15/11/2026 ; ses réponses du
            16/11/2026) : un point d'attention au-dessus des tuiles, hors des anomalies — la tuile « Anomalies » ne la compte pas, la
            validation ne la lit pas. Sa lecture est la sienne ; son seul geste, la marquer vue avec le client. Derrière
            `HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE`, baissé : rien. */}
        <AlerteHausseDuChiffreDAffaires
          dossier={{ id: dossierId, assujetti_tva: assujettiTva, mode_comptable: modele.mode }} className="span-12"
        />
        {/* Le régime déclaratif spécial (BNC-138) : une information, hors des anomalies et de la validation ; muette sur une lecture
            partielle, une année non couverte par le relevé, un dossier en engagement. */}
        <AvisDuRegimeSpecialBnc dossier={{ id: dossierId, assujetti_tva: assujettiTva, mode_comptable: modele.mode }} className="span-12" />
        {/* Le point d'information des saisies du client dans sa caisse (ligne 26.6, étape C11 ; CAISSE2-Q1) : sur la caisse lue
            EN ENTIER seulement, celles que l'onglet Caisse n'a pas encore montrées dans ce navigateur. Une information, pas une
            erreur : elles comptent déjà ; aucun geste ici, le bouton mène à l'onglet. Muet sur une caisse absente ou lue en
            partie (son bandeau le dit) et quand il n'y a rien à dire. */}
        {phraseDesSaisies !== null && (
          <section className="avis-rib span-12" aria-label={NOM_DU_POINT_DES_SAISIES}>
            <span className="check-dot check-neutre" aria-hidden="true" />
            <p className="avis-rib-phrase">{phraseDesSaisies}</p>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => allerALExercice(exerciceDesSaisies, 'caisse')}>{LIBELLE_OUVRIR_LA_CAISSE}</button>
          </section>
        )}
        <div className="span-3">
          {/* Une pile lue en partie ne se compte pas (relecture adverse du 12/12/2026) : ni nombre, ni « aucune », ni vert. */}
          <KpiTile
            libelle="Pièces à valider"
            valeur={piecesAValiderIncompletes !== null ? '—' : piecesAValider.length}
            statut={piecesAValiderIncompletes !== null ? 'neutral' : piecesAValider.length > 0 ? 'warning' : 'ok'}
            detail={piecesAValiderIncompletes !== null ? 'pièces à valider lues en partie'
              : piecesAValider.length === 0 ? 'aucune pièce en attente' : piecesConfianceBasse.length > 0 ? `dont ${piecesConfianceBasse.length} à faible confiance` : 'aucune à faible confiance'}
            onClick={() => allerALExercice(exerciceDesDates(piecesAValider.map((p) => p.date_piece)), 'pieces')}
          />
        </div>
        <div className="span-3">
          {/* Une ouverture illisible ne laisse ni montant ni couleur : un dossier repris compté depuis
              zéro passerait au rouge sur un compte qui porte de l'argent. */}
          <KpiTile
            libelle="Trésorerie (brouillon)"
            valeur={tresorerieMuette || soldeActuel === null ? '—' : formatMoney(soldeActuel)}
            statut={tresorerieMuette || soldeActuel === null ? 'neutral' : soldeActuel < 0 ? 'danger' : 'ok'}
            delta={tresorerieMuette || variationSolde === null ? undefined : variationSolde}
            detail={
              ouvertureIncomplete !== null ? 'ouverture illisible'
                : ecrituresIncompletes !== null ? 'écritures lues en partie'
                : soldeActuel === null ? 'aucune écriture bancaire'
                : (ouverture ? `depuis l’ouverture du ${formatDate(ouverture.date)}` : `${soldes.length} mois d'écritures`)
                  + (moisNonCouverts > 0 ? ` · ${moisNonCouverts} mois non ${moisNonCouverts > 1 ? 'couverts' : 'couvert'}, la courbe coupée` : '')
            }
            tendance={tresorerieMuette ? [] : tendanceDesSoldes.map((s) => s.solde)}
            onClick={() => onNavigate('ecritures')}
          />
        </div>
        <div className="span-3">
          {/* L'exercice que le cabinet clôt encore (JANV-Q2) : le 12 janvier, « Relevés 2026 » sur ses douze mois, et non « — ». */}
          <KpiTile
            libelle={`Relevés ${relevesDeLaTuile.exercice.annee}`}
            valeur={moisAttendusDeLaTuile === 0 || releveIncomplet !== null ? '—' : <>{relevesDeLaTuile.moisRecus}<small>/ {moisAttendusDeLaTuile}</small></>}
            statut={moisAttendusDeLaTuile === 0 || releveIncomplet !== null ? 'neutral' : relevesDeLaTuile.moisManquants.length > 0 ? 'warning' : 'ok'}
            detail={relevesDeLaTuile.exercice.tenueDes !== undefined ? `tenue à partir de ${relevesDeLaTuile.exercice.tenueDes}`
              : moisAttendusDeLaTuile === 0 ? 'aucun mois encore révolu' : releveIncomplet !== null ? 'relevé lu en partie' : relevesDeLaTuile.moisManquants.length > 0 ? accorderLeGroupe(relevesDeLaTuile.moisManquants.length, 'mois manquant[s]') : 'tous les mois reçus'}
            onClick={() => allerALExercice(relevesDeLaTuile.exercice.annee, 'banque')}
          />
        </div>
        <div className="span-3">
          {/* Les préalables bloquants de l'exercice affiché, comme Clôture les compte (VUE-SEV-Q1 (A)) ; « … » tant qu'ils ne sont
              pas revenus. La valeur résume la liste « Travail à effectuer ». */}
          <KpiTile libelle="Anomalies" {...tuileDesAnomalies({
            anomalies: { total: pointsTravail.reduce((s, p) => s + p.nb, 0), points: pointsTravail.length },
            lecturePartielle,
            exercice: cloture === null ? null : cloture.exercice,
          })} />
        </div>

        <Widget
          className="span-7"
          titre="Travail à effectuer"
          sousTitre="Anomalies détectées dans Pièces, Écritures, Banque et Clôture — rassemblées ici"
        >
          {listePoints(pointsTravail, lecturePartielle
            ? 'Aucune anomalie dans ce qui a pu être lu — la lecture est partielle (voir plus haut) : ce silence ne prouve rien.'
            : "Rien à signaler pour l'instant — aucune anomalie détectée.")}
        </Widget>

        {/* Ce qui dépend du client (documents), pas du cabinet — sur une échelle différente des
            anomalies internes, d'où un widget à part plutôt qu'un total combiné. */}
        <Widget
          className="span-5"
          titre="Documents attendus"
          sousTitre="Ce que le dossier attend du client"
          action={anneauDesDocuments ? <ProgressRing ratio={itemsComptes.length > 0 ? nbOk / itemsComptes.length : 1} statut={nbManquants > 0 ? 'warning' : 'ok'} taille={56} epaisseur={6} libelle={`${nbOk} sur ${itemsComptes.length} reçus`} /> : undefined}
        >
          <div>
            {items.map((item) => (
              <div key={item.id} className="check-ligne">
                <button
                  type="button"
                  className={`check-dot ${item.rienAReclamer ? 'check-inconnu' : item.ok ? '' : item.severite === 'attention' ? 'check-attention' : 'check-manque'} ${item.onToggle ? 'check-cliquable' : ''}`}
                  onClick={item.onToggle}
                  disabled={!item.onToggle}
                  title={item.onToggle ? 'Cliquer pour marquer comme reçu/non reçu' : undefined}
                  aria-label={item.rienAReclamer ? 'Rien à réclamer' : item.ok ? 'Reçu' : item.severite === 'attention' ? 'Pas encore reçu' : 'Manquant'}
                />
                <div className="check-ligne-corps">
                  <div className="check-ligne-libelle">{typo(item.label)}</div>
                  {item.detail && <div className="check-ligne-detail">{typo(item.detail)}</div>}
                </div>
                {item.cible && !item.ok && (
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => allerALExercice(item.annee, item.cible!)}>
                    {item.action ?? 'Voir'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </Widget>

        <Widget
          className="span-7"
          titre="Encaissements et décaissements"
          sousTitre={`${NB_MOIS_COLONNES} derniers mois d'écritures bancaires (compte 512 du brouillon)`}
          action={<button type="button" className="btn btn-outline btn-sm" onClick={() => onNavigate('statistiques')}>Balance</button>}
        >
          {ecrituresIncompletes !== null ? (
            <p className="widget-vide">Le brouillon des écritures n’a pas été lu en entier (voir plus haut) : ce graphique ne se trace pas sur une partie.</p>
          ) : banqueDuDossier === null ? (
            <p className="widget-vide">Les comptes bancaires du dossier n’ont pas été lus en entier (voir plus haut) : ce graphique ne sait pas quels comptes sont la banque.</p>
          ) : evolutionMensuelle.length === 0 ? (
            <p className="widget-vide">Aucune écriture bancaire générée pour l'instant — ce graphique se remplira au fil des écritures.</p>
          ) : (
            <MonthlyBars mois={evolutionMensuelle} />
          )}
        </Widget>

        <Widget className="span-5" titre="Paramétrage à compléter" sousTitre="Configuration à finir une fois, indépendante du client">
          {listePoints(pointsParametrage, parametragePartiel
            ? 'Rien à compléter dans ce qui a pu être lu — la lecture est partielle (voir plus haut) : ce silence ne prouve rien.'
            : 'Rien à compléter — statut de TVA, comptes et postes 2035 sont renseignés.')}
        </Widget>

        {/* LES BORDEREAUX DE TÉLÉTRANSMISSION DÉJÀ DÉPOSÉS (BOR6T-Q2 (A)) : au clic, chaque pièce ou document reconnu, nommé par
            sa date de dépôt — jamais le nom du fichier —, et le bouton qui ouvre sa fiche ; rien ne se supprime d'ici. Muette sur
            une recherche qui n'a pas tout lu. Avant le clic : le titre, la phrase de ce que la recherche fait, le bouton ; ce qu'elle n'a
            pas pu examiner (les pièces sans texte lu) ne se dit qu'après elle, avec son résultat. */}
        <Widget className="span-12" titre={TITRE_DE_LA_CARTE_DES_BORDEREAUX} sousTitre={PRESENTATION_DE_LA_RECHERCHE}>
          {rechercheDesBordereaux !== null && (
            <p className={rechercheDesBordereaux.etat === 'incomplete' ? 'error-text' : 'muted'} role="status">
              {phraseDeLaRecherche(rechercheDesBordereaux)}
            </p>
          )}
          {rechercheDesBordereaux?.etat === 'trouves' && rechercheDesBordereaux.bordereaux.map((b) => (
            <div key={`${b.type}-${b.id}`} className="check-ligne">
              <span className="check-dot check-attention" aria-hidden="true" />
              <div className="check-ligne-corps">
                <div className="check-ligne-libelle">{nomDuBordereau(b)}</div>
              </div>
              <button
                type="button" className="btn btn-outline btn-sm"
                onClick={() => onNavigate(b.type === 'piece' ? 'pieces' : 'documents', { dossierId, type: b.type, id: b.id })}
              >
                Ouvrir sa fiche
              </button>
            </div>
          ))}
          {phraseDeCeQuiNAPasEteExamine(rechercheDesBordereaux) !== null && (
            <p className="muted">{phraseDeCeQuiNAPasEteExamine(rechercheDesBordereaux)}</p>
          )}
          <button type="button" className="btn btn-outline btn-sm" disabled={bordereaux === 'en_cours'} onClick={() => { void chercherLesBordereaux() }}>
            {bordereaux === 'en_cours' ? 'Recherche…' : rechercheDesBordereaux !== null ? 'Chercher de nouveau' : BOUTON_CHERCHER_LES_BORDEREAUX}
          </button>
        </Widget>

        {/* LES NUMÉROS DE SÉCURITÉ SOCIALE DÉJÀ DÉPOSÉS (PATIENT-DOC-Q1 (A)) : la carte des bordereaux, à l'identique — chaque
            pièce ou document nommé par sa date de dépôt, jamais le numéro ni un extrait, le bouton qui ouvre sa fiche ; muette sur
            une recherche qui n'a pas tout lu. Le drapeau baissé, la carte n'existe pas. */}
        {REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE && (
          <Widget className="span-12" titre={TITRE_DE_LA_CARTE_DES_NUMEROS} sousTitre={PRESENTATION_DE_LA_RECHERCHE_DES_NUMEROS}>
            {rechercheDesNumeros !== null && (
              <p className={rechercheDesNumeros.etat === 'incomplete' ? 'error-text' : 'muted'} role="status">
                {phraseDeLaRechercheDesNumeros(rechercheDesNumeros)}
              </p>
            )}
            {rechercheDesNumeros?.etat === 'trouves' && rechercheDesNumeros.depots.map((d) => (
              <div key={`${d.type}-${d.id}`} className="check-ligne">
                <span className="check-dot check-attention" aria-hidden="true" />
                <div className="check-ligne-corps">
                  <div className="check-ligne-libelle">{nomDuBordereau(d)}</div>
                </div>
                <button
                  type="button" className="btn btn-outline btn-sm"
                  onClick={() => onNavigate(d.type === 'piece' ? 'pieces' : 'documents', { dossierId, type: d.type, id: d.id })}
                >
                  Ouvrir sa fiche
                </button>
              </div>
            ))}
            {phraseDeCeQuiNAPasEteExamine(rechercheDesNumeros) !== null && (
              <p className="muted">{phraseDeCeQuiNAPasEteExamine(rechercheDesNumeros)}</p>
            )}
            <button type="button" className="btn btn-outline btn-sm" disabled={numeros === 'en_cours'} onClick={() => { void chercherLesNumeros() }}>
              {numeros === 'en_cours' ? 'Recherche…' : rechercheDesNumeros !== null ? 'Chercher de nouveau' : BOUTON_CHERCHER_LES_NUMEROS}
            </button>
          </Widget>
        )}

        {/* LES FACTURES D'ACHAT REÇUES HORS DE LA PLATEFORME (FE-007) : au clic, chaque pièce nommée par sa date et le signal lu —
            jamais le fournisseur —, et le bouton qui ouvre sa fiche. Muette sur une recherche qui n'a pas tout lu. */}
        <Widget className="span-12" titre={TITRE_DE_LA_CARTE_HORS_PLATEFORME} sousTitre={PRESENTATION_DE_LA_RECHERCHE_HORS_PLATEFORME}>
          {rechercheHorsPlateforme !== null && (
            <p className={rechercheHorsPlateforme.etat === 'incomplete' ? 'error-text' : 'muted'} role="status">
              {phraseDeLaRechercheHorsPlateforme(rechercheHorsPlateforme)}
            </p>
          )}
          {rechercheHorsPlateforme?.etat === 'trouvees' && rechercheHorsPlateforme.factures.map((f) => (
            <div key={f.id} className="check-ligne">
              <span className="check-dot check-attention" aria-hidden="true" />
              <div className="check-ligne-corps">
                <div className="check-ligne-libelle">{nomDeLaFacture(f)}</div>
              </div>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => onNavigate('pieces', { dossierId, type: 'piece', id: f.id })}>
                Ouvrir sa fiche
              </button>
            </div>
          ))}
          {phraseDesPiecesSansTexte(rechercheHorsPlateforme) !== null && (
            <p className="muted">{phraseDesPiecesSansTexte(rechercheHorsPlateforme)}</p>
          )}
          <button type="button" className="btn btn-outline btn-sm" disabled={horsPlateforme === 'en_cours'} onClick={() => { void chercherHorsPlateforme() }}>
            {horsPlateforme === 'en_cours' ? 'Recherche…' : rechercheHorsPlateforme !== null ? 'Chercher de nouveau' : BOUTON_CHERCHER_HORS_PLATEFORME}
          </button>
        </Widget>

        {/* La facture électronique du client (étape A6b2) : l'état lu en base, ses connexions et son adresse de réception. Sa
            lecture est la sienne : une lecture ratée ne tait que cette carte, jamais la Vue d'ensemble. Ses liens mènent à
            Justificatifs, où les connexions et l'adresse se règlent. */}
        <EncartFactureElectronique espace="cabinet" dossierId={dossierId} onNavigate={onNavigate} />

        {/* Ce qui a bougé dans l'espace client (étape B9b, la carte P10) : les gestes du client des trente derniers jours,
            reconstitués des colonnes d'auteur. Sa lecture est la sienne, comme celle de l'encart d'au-dessus : muette sur une
            lecture partielle, elle ne tait jamais la Vue d'ensemble. Aucun geste, aucune fenêtre. */}
        <CarteEspaceClient dossierId={dossierId} />

        {/* Des dates, pas des anomalies : aucun bouton, et la pastille ne dit que l'imminence — trente jours ou moins. */}
        <Widget
          className="span-12"
          titre="Échéances fiscales"
          sousTitre={modele.mode === 'engagement'
            ? 'CFE, CVAE, liasse, TVA, taxe sur les salaires et DAS2, les douze prochains mois — chacune dit à qui elle s’adresse'
            : 'Déclaration 2035, TVA, CFE, CVAE, taxe sur les salaires et DAS2, les douze prochains mois — chacune dit à qui elle s’adresse'}
        >
          <div>
            {calendrierFiscal.map((e) => (
              <div key={e.id} className="check-ligne">
                <span className={`check-dot ${imminente(e) ? 'check-attention' : ''}`} aria-label={imminente(e) ? 'Dans les trente jours' : 'À venir'} />
                <div className="check-ligne-corps">
                  <div className="check-ligne-libelle">
                    {dateDuCalendrier(e, formatDate)} — {e.libelle}
                    {estEcheanceDeLImpot(e) && e.montant.etat === 'du' && <> : {formatMoney(e.montant.centimes / 100)}</>}
                  </div>
                  <div className="check-ligne-detail">{e.condition}</div>
                </div>
              </div>
            ))}
            {avisDuCalendrier.map((texte) => <p key={texte} className="check-ligne-detail">{texte}</p>)}
          </div>
        </Widget>
      </div>
    </>
  )
}
