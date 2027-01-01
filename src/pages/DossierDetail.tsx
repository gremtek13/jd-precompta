import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useDerniereLecture } from '../lib/derniereLecture'
import { rechercherCodeNaf } from '../lib/sirene'
import { EXPLICATIONS_MODE, modeleDuDossier } from '../lib/engagement'
import { lireLePlanDuDossier, type LectureDuPlan } from '../lib/planComptable'
import { STATUTS_TVA, libelleCourtStatutTva, resumeObligations } from '../lib/statutTva'
import type { Dossier, ExerciceValide } from '../lib/types'
import AssistantDossier, { BoutonAssistant } from './dossier/AssistantDossier'
import DossierParcours, { type DossierTab } from '../components/DossierParcours'
import { CAISSE_EXPORTEE } from '../lib/caisse'
import { INVENTAIRE_EXPORTE } from '../lib/inventaire'
import { libelleDeLOngletSelonLeMode, ongletsValides } from '../lib/ongletsDossier'
import { useModulesOuverts } from '../context/ModulesOuverts'
import { ModulesDuDossier } from '../context/ModulesDuDossier'
import { usePublierLeModeDuDossier } from '../context/ModeDuDossierOuvert'
import { estOuvert, MODULE_DE_L_ONGLET, MOTS_DU_REFUS, TOUS_LES_MODULES } from '../lib/modulesDuCabinet'
import AvisDuModuleFerme from '../components/AvisDuModuleFerme'
import LimiteDuChargement from '../components/LimiteDuChargement'
import AnneeTabs from '../components/AnneeTabs'
import { AnneeProvider, useAnnee } from '../context/AnneeContext'
import { ExercicesValidesProvider } from '../context/ExercicesValidesContext'
import Avatar from '../components/widgets/Avatar'
import BandeauLecturePartielle from '../components/BandeauLecturePartielle'
import { anneeDe, aujourdHuiAParis } from '../lib/format'
import { exerciceEncoreReclame } from '../lib/resteAEnvoyer'
import { AUCUN_EXERCICE_CLOS_NI_VALIDE } from '../lib/phraseDeLaPremiereAnnee'
import { exerciceOuvertParDefaut } from '../lib/exerciceOuvertParDefaut'
import { lireAnneesCloturees } from '../lib/clotureExercice'
import { lireTout } from '../lib/lectureComplete'
import { messageErreur } from '../lib/messageErreur'
import { estUneCoupureDuReseau } from '../lib/coupureDuReseau'
import { reglageDesVentes } from '../lib/sourceDeLaVente'
import { retenirLaVersionLue } from '../lib/versionLue'
import { LIGNE_ECRITE_ET_SA_VERSION, colonnesRetenues, versionRendue } from '../lib/versionTenueParLaBase'
import { DOSSIER_FERME_PAR_LE_CABINET, POUR_OUVRIR_LE_DOSSIER, ouvertureIllisible, type OuvertureLue } from '../lib/dossiersOuverts'
import { lireLOuverture } from '../lib/dossiersOuvertsLecture'
import type { FicheDemandee } from '../lib/ficheDemandee'
import { piecesAValiderDemandees, type DemandeDesPiecesAValider } from '../lib/ongletDeLaPriorite'
import { filtreDemandePour, type FiltreDeBanque, type FiltreDeBanqueDemande } from '../lib/filtreDeBanqueDemande'
import { PREMIERE_ANNEE_TENUE_PREVUE, premiereAnneeTenueDe } from '../lib/premiereAnneeTenue'
import { avisDuDossierConserve, LIEN_DE_L_AVIS_DU_DOSSIER_CONSERVE } from '../lib/departDuClient'
import { useConservationDuDossier } from '../lib/departDuClientLecture'
import { CHARGEURS_DES_ONGLETS } from './dossier/chargeursDesOnglets'

// LES ONGLETS SE CHARGENT À LEUR PREMIÈRE VISITE (07/12/2026) : chacun est un morceau à part (`lazy`), pour que l'ouverture d'un
// dossier ne télécharge pas les vingt-deux d'un bloc. Le morceau arrive sous la limite et le `Suspense` posés autour des onglets
// (plus bas) : l'en-tête, le parcours et les gardes de la page restent à l'écran, seul l'onglet dit « Chargement… » ; un morceau
// périmé (site republié) s'y dit avec « Recharger », sans démonter la page ni perdre l'exercice choisi. Les imports viennent de la
// table `CHARGEURS_DES_ONGLETS`, que la route du dossier appelle aussi pour l'onglet de l'adresse, avant que la page se rende.
const PiecesTab = lazy(CHARGEURS_DES_ONGLETS.pieces)
const FacturesTab = lazy(CHARGEURS_DES_ONGLETS.factures)
const PacksTab = lazy(CHARGEURS_DES_ONGLETS.packs)
const BanqueTab = lazy(CHARGEURS_DES_ONGLETS.banque)
const CaisseTab = lazy(CHARGEURS_DES_ONGLETS.caisse)
const InventaireTab = lazy(CHARGEURS_DES_ONGLETS.inventaire)
const AccesTab = lazy(CHARGEURS_DES_ONGLETS.acces)
const EcrituresTab = lazy(CHARGEURS_DES_ONGLETS.ecritures)
const StatistiquesTab = lazy(CHARGEURS_DES_ONGLETS.statistiques)
const BilanTab = lazy(CHARGEURS_DES_ONGLETS.bilan)
const RevisionTab = lazy(CHARGEURS_DES_ONGLETS.revision)
const ImmobilisationsTab = lazy(CHARGEURS_DES_ONGLETS.immobilisations)
const CotisationsTab = lazy(CHARGEURS_DES_ONGLETS.cotisations)
const ClotureTab = lazy(CHARGEURS_DES_ONGLETS.cloture)
const DocumentsTab = lazy(CHARGEURS_DES_ONGLETS.documents)
const EstimationTab = lazy(CHARGEURS_DES_ONGLETS.estimation)
const FinancementTab = lazy(CHARGEURS_DES_ONGLETS.financement)
const SupplementsTab = lazy(CHARGEURS_DES_ONGLETS.supplements)
const InformationsTab = lazy(CHARGEURS_DES_ONGLETS.informations)
const ChecklistTab = lazy(CHARGEURS_DES_ONGLETS.checklist)
const VirementsTab = lazy(CHARGEURS_DES_ONGLETS.virements)
const TvaTab = lazy(CHARGEURS_DES_ONGLETS.tva)

// L'onglet actif fait partie de l'URL (voir la route /dossiers/:id/:tab dans App.tsx) plutôt qu'un
// simple état React : sans ça, ouvrir une pièce dans un nouvel onglet puis faire "retour" ramenait
// tout droit à la liste des dossiers au lieu de l'onglet Pièces qu'on venait de quitter — aucune
// navigation interne n'était mémorisée par le navigateur. Le paramètre d'URL est validé par `ongletsValides`
// (lib/ongletsDossier.ts), tiré des groupes de la navigation : une valeur absente ou invalide retombe sur "checklist" — et
// l'onglet Caisse, tant que la caisse n'est pas en base.

// Onglets où l'exercice sélectionné a un effet réel (voir AnneeContext) — le sélecteur d'exercice de
// l'en-tête ne s'affiche que là, pas sur des écrans (Informations, Packs...) où il ne changerait rien.
const TABS_AVEC_EXERCICE: DossierTab[] = ['pieces', 'banque', 'caisse', 'ecritures', 'statistiques', 'bilan', 'revision', 'inventaire', 'cloture']

// LES MODULES DU CABINET DU DOSSIER (OPT3-Q1 (A), 19/11/2026) : tout ce que cette page monte — onglets, fiches, assistant —
// suit les modules du cabinet AUQUEL LE DOSSIER APPARTIENT, lus avec l'identifiant du dossier (context/ModulesDuDossier.tsx ;
// sous la coque, qui les lit déjà pour la barre latérale, rien n'est relu). Le drapeau baissé : aucune lecture, tout ouvert.
// Ce que la détection de la profession dit à côté de son bouton, quand elle n'a rien écrit.
const PROFESSION_INTROUVABLE = 'Profession introuvable pour ce SIRET (réseau indisponible ou SIRET non reconnu par la base '
  + 'SIRENE) : le code NAF peut se saisir dans l’onglet Informations, carte « Code NAF (APE) ».'
const PROFESSION_NON_ENREGISTREE = 'La profession n’a pas été enregistrée : le dossier a changé depuis sa lecture, ou la base '
  + 'ne l’a pas laissé écrire. Il est relu : recommencez.'

export default function DossierDetail() {
  const { id } = useParams<{ id: string }>()
  return <ModulesDuDossier dossierId={id ?? null}><PageDuDossier /></ModulesDuDossier>
}

function PageDuDossier() {
  const { id, tab: tabParam } = useParams<{ id: string; tab?: string }>()
  const navigate = useNavigate()
  // LES MODULES DU CABINET (conception 56, OPT3) : un onglet d'un module fermé ne s'offre pas, et son adresse directe mène à la
  // Vue d'ensemble, qui le dit (`ongletFerme`). Le drapeau baissé : tout ouvert, les onglets d'hier. Tant que les modules du
  // dossier ne sont pas revenus, aucun onglet ne se monte (`pret`) et l'onglet de l'adresse n'est pas encore jugé fermé.
  const modules = useModulesOuverts()
  const modulesEnLecture = modules.etat === 'lecture'
  const ongletsConnus = ongletsValides(CAISSE_EXPORTEE, INVENTAIRE_EXPORTE, TOUS_LES_MODULES)
  const ongletsOffertsIci = ongletsValides(CAISSE_EXPORTEE, INVENTAIRE_EXPORTE, modules.ouverts)
  const tab: DossierTab = (modulesEnLecture ? ongletsConnus : ongletsOffertsIci).includes(tabParam as DossierTab) ? (tabParam as DossierTab) : 'checklist'
  const ongletFerme = !modulesEnLecture && tabParam !== undefined && !ongletsOffertsIci.includes(tabParam as DossierTab)
    && ongletsConnus.includes(tabParam as DossierTab)
  // Le module de l'onglet fermé, que la page nomme (NEUF-Q2 (A)) ; le socle quand rien n'est fermé.
  const moduleDeLOngletFerme = ongletFerme ? MODULE_DE_L_ONGLET[tabParam as DossierTab] : 'socle'
  // Le dossier lu, AVEC l'identifiant pour lequel il l'a été — et de même pour les années. Cette page
  // ne se remonte pas quand la barre latérale mène d'un dossier à l'autre (même route, autre :id) :
  // un état gardé seul désignerait encore l'ANCIEN dossier jusqu'à la fin de la lecture du nouveau,
  // et pour de bon si celle de l'ancien arrivait la dernière. Son SIRET partirait sur une facture,
  // son code dans les consignes d'accès du client, et « TVA » basculerait l'ancien dossier. Ce qui
  // n'appartient pas au dossier de l'URL ne s'affiche donc pas : il vaut nul, et l'écran attend.
  const [lu, setLu] = useState<{ id: string; dossier: Dossier | null; erreur: string | null } | null>(null)
  const dossier = lu && lu.id === id ? lu.dossier : null
  const erreurDossier = lu && lu.id === id ? lu.erreur : null
  const [essaiDossier, setEssaiDossier] = useState(0)
  // VERS-Q2 (30/11/2026) : la ligne du dossier se relit seule, sans les années ni le plan, quand un geste qui retenait sa
  // version (`updated_at`, tenue par la base) n'a rien écrit — changée depuis, ou refusée : l'onglet repart de ce que la base porte.
  const [relectureDossier, setRelectureDossier] = useState(0)
  // Les gestes qui attendent le retour de la relecture (la carte du statut de TVA retient « Enregistrer » jusque-là, 13/12/2026) :
  // la lecture qui REVIENT les libère, celle qu'une plus récente a périmée les laisse à la plus récente.
  const relecturesAttendues = useRef<(() => void)[]>([])
  const relireLeDossier = useCallback((): Promise<void> => new Promise<void>((resolve) => {
    relecturesAttendues.current.push(resolve)
    setRelectureDossier((n) => n + 1)
  }), [])
  // La fiche qu'un onglet demande d'ouvrir dans un autre (BOR6T-Q2 (A), lib/ficheDemandee.ts) : la Vue d'ensemble renvoie à la
  // fiche d'un bordereau déjà déposé. L'onglet visé l'ouvre une fois sa liste lue, puis la rend.
  const [ficheDemandee, setFicheDemandee] = useState<FicheDemandee | null>(null)
  // Le filtre de Banque qu'un point de la Vue d'ensemble désigne (VUE-Q3 (A), lib/filtreDeBanqueDemande.ts) : gardé de même,
  // avec son dossier, pris une fois par l'onglet Banque.
  const [filtreDemande, setFiltreDemande] = useState<FiltreDeBanqueDemande | null>(null)
  // Les pièces à valider que la ligne du tableau de bord demande (nl-15#1, lib/ongletDeLaPriorite.ts) : l'état de navigation de son
  // lien, gardé avec son dossier puis effacé de l'adresse (un retour ne le rejoue pas), pris une fois par Justificatifs.
  const [aValiderDemandees, setAValiderDemandees] = useState<DemandeDesPiecesAValider | null>(null)
  // Les dossiers dont la détection SIRENE est en cours : la page ne se remonte pas d'un dossier à l'autre, et « Détection… » ne se
  // dit, bouton grisé, que sur le dossier pour lequel elle part (lens-attentes-sans-numero#1).
  const [detectionsEnVol, setDetectionsEnVol] = useState<readonly string[]>([])
  // Le verrou de la détection, par dossier, posé avant le premier `await` (l'appel à SIRENE) : la mise à jour retient la version
  // du dossier (VERS-Q2), et un second envoi du même rendu, parti de la même version, serait refusé après que le premier l'a
  // changée ; celle d'un dossier quitté ne retient pas le bouton du dossier ouvert.
  const detectionEnCours = useRef(new Set<string>())
  // Ce que la détection n'a pas pu faire, dit À CÔTÉ du bouton (relecture du 12/12/2026 : une fenêtre `window.alert` bloquait
  // l'écran et disparaissait au premier clic). Gardé avec le dossier pour lequel elle a échoué : la page ne se remonte pas d'un
  // dossier à l'autre, et l'échec de l'un ne se dit pas sur l'autre.
  const [echecDeLaDetection, setEchecDeLaDetection] = useState<{ dossierId: string; message: string } | null>(null)
  // `cloturees` : les exercices que l'onglet Clôture a marqués clos (`exercices_clotures`), relus avec les années, pour l'exercice
  // ouvert d'emblée et la carte des paramètres de Cotisations (JANV-Q1, JANV-Q3). Illisibles, rendus vides (`lireAnneesCloturees`) :
  // l'exercice précédent reste celui qu'on tient, le côté qui demande, comme la Vue d'ensemble.
  const [annees, setAnnees] = useState<{ id: string; liste: number[]; motif: string | null; cloturees: number[] } | null>(null)
  const motifAnnees = annees && annees.id === id ? annees.motif : null
  // Les exercices validés du dossier (voir ExercicesValidesContext), lus comme son identité : avec
  // l'identifiant pour lequel ils l'ont été. Sans eux, un onglet proposerait de modifier ce que la validation
  // a figé, et crierait « à régénérer » sur des écritures que rien ne réécrira plus.
  const [valides, setValides] = useState<{ id: string; exercices: ExerciceValide[]; erreur: string | null } | null>(null)
  const exercicesValides = valides && valides.id === id ? valides.exercices : null
  const erreurValides = valides && valides.id === id ? valides.erreur : null
  // LE PLAN COMPTABLE DU DOSSIER (ligne 43, étape PC3), lu comme son identité : avec l'identifiant pour lequel il l'a été.
  // Toute écriture que les onglets composent prend ses comptes dans ce plan (par le modèle comptable, qui le porte) : sans
  // lui, ils n'en composeraient aucune juste — un plan lu en partie ferait écrire un rôle à son défaut, peut-être un autre
  // compte que celui du dossier, que la base refuserait. Lu, refusé, illisible ou incomplet, il est entier ou il n'est pas.
  const [planLu, setPlanLu] = useState<{ id: string; lecture: LectureDuPlan } | null>(null)
  const plan = planLu && planLu.id === id && planLu.lecture.plan !== null ? planLu.lecture : null
  const erreurPlan = planLu && planLu.id === id ? planLu.lecture.motif : null
  // L'OUVERTURE DU DOSSIER AU COMPTE CONNECTÉ (23Q2Q2Q1-Q1, voir lib/dossiersOuverts.ts), lue comme son identité : avec
  // l'identifiant pour lequel elle l'a été. La base rend aussi à un membre de l'équipe les dossiers où il n'a qu'un accès
  // client, que l'espace du cabinet n'ouvre pas : une adresse directe y mène encore. Sans ouverture lue et vraie, aucun
  // onglet ne se monte — ils n'en montreraient que ce qu'un client lit, et diraient vide le reste.
  const [ouvertureLue, setOuvertureLue] = useState<{ id: string; ouverture: OuvertureLue } | null>(null)
  const ouverture = ouvertureLue && ouvertureLue.id === id ? ouvertureLue.ouverture : null
  const erreurOuverture = ouverture && 'illisible' in ouverture ? ouverture.illisible : null
  const ouvert = ouverture !== null && 'ouvert' in ouverture && ouverture.ouvert
  // Rendu, et pas ouvert : il ne se lit que par un accès client (`dossiers_select`). Introuvable, l'identité le dit déjà.
  const fermeParLeCabinet = dossier !== null && ouverture !== null && 'ouvert' in ouverture && !ouverture.ouvert
  // Un exercice validé reste au sélecteur de l'en-tête même quand rien ne le porte plus : un exercice vide se
  // valide, et il doit rester où le retrouver.
  const anneesDisponibles = annees && annees.id === id && exercicesValides
    ? [...new Set([...annees.liste, ...exercicesValides.map((e) => e.annee)])].sort((a, b) => b - a)
    : null
  // Les onglets ET le sélecteur d'exercice de l'en-tête — qui lit le même AnneeProvider — ne se
  // montent qu'une fois l'identité et les années du dossier de l'URL connues, jamais l'une sans
  // l'autre : les années arrivent souvent AVANT l'identité, et l'en-tête se rend aussi pendant
  // l'attente, hors de ce fournisseur, où le sélecteur lèverait et emporterait toute la page.
  // Le modèle comptable du dossier (lib/engagement.ts), lu sur la ligne du dossier et JAMAIS supposé :
  // les onglets qui en dépendent ne se montent pas sans lui, plutôt que de retomber sur la trésorerie
  // — un dossier en engagement lu en trésorerie ferait signaler « à régénérer » toutes ses écritures.
  // Il porte le plan du dossier, et le compte du dirigeant n'y entre que validé par ce plan : un compte qu'aucun des
  // trois rôles du dirigeant ne porte est un refus, dit comme une lecture ratée.
  // UNE FOIS PAR LECTURE (CHARGE2-Q1, 30/11/2026) : recomposé à chaque rendu de la page, le modèle était un objet neuf, et chaque
  // onglet qui mémoïse sur lui (Clôture et Révision : la 2035 et la validation de chaque exercice) refaisait tout à chaque rendu
  // de la page. Même fonction, mêmes entrées : la ligne du dossier et son plan, relus, en rendent un neuf.
  const lectureDuModele = useMemo(() => (dossier && plan ? modeleDuDossier(dossier, plan) : null), [dossier, plan])
  const modele = lectureDuModele?.modele ?? null
  // Le mode, publié à la barre latérale de la coque (LIB-Q4 (A), context/ModeDuDossierOuvert.tsx), avec l'identifiant du dossier
  // pour lequel le modèle a été lu ; nul tant qu'il ne l'est pas, et la barre dit alors « Bilan ».
  const modeLu = modele?.mode ?? null
  usePublierLeModeDuDossier(id ?? null, modeLu)
  const erreurModele = lectureDuModele?.refus ?? null
  // Les refus qui suivent de la fermeture — le plan s'y refuse (42501) — ne se disent qu'une fois le dossier ouvert : avant le
  // retour de son ouverture, ils annonceraient une panne là où la page dira qu'il n'est pas ouvert au compte.
  const erreurDuDossierOuvert = ouvert ? erreurValides ?? erreurPlan ?? erreurModele : null
  // Aucun onglet ne se monte avant le plan : aucun geste n'écrit avant qu'il soit lu, et chaque onglet qui compose une
  // écriture le reçoit, entier.
  const pret = !erreurDossier && !erreurValides && !erreurPlan && !erreurModele && dossier !== null
    && anneesDisponibles !== null && modele !== null && ouvert && !modulesEnLecture

  // LA PREMIÈRE ANNÉE QUE LE CABINET TIENT POUR CE DOSSIER (NEUF3-Q3 (A), lib/premiereAnneeTenue.ts), que la Vue d'ensemble et la
  // révision passent à la règle de « l'exercice précédent réclamé ». Lue SOUS le drapeau (`PREMIERE_ANNEE_TENUE_PREVUE`, baissé
  // jusqu'à la migration) : baissé, nulle, et la règle d'hier tourne à l'identique. Levé, une colonne absente de la lecture ou
  // nulle se lit « non dite » — tout se réclame, le côté qui demande un document de trop.
  const premiereAnneeTenue = PREMIERE_ANNEE_TENUE_PREVUE ? premiereAnneeTenueDe(dossier) : null

  // L'EXERCICE QUE LE CABINET CLÔT ENCORE (JANV-Q1, JANV-Q3, lib/resteAEnvoyer.ts) : le précédent tant qu'il n'est ni clos, ni
  // validé, ni antérieur à la première année tenue, sinon l'année en cours à Paris — lue à chaque rendu, jamais au chargement.
  // Les onglets ne se montent qu'avec les années et les exercices validés lus (`pret`) : avant, rien ne se calcule.
  const anneeCourante = anneeDe(aujourdHuiAParis())
  const exerciceReclame = annees && annees.id === id && exercicesValides
    ? exerciceEncoreReclame(anneeCourante, annees.cloturees, exercicesValides.map((e) => e.annee), premiereAnneeTenue)
    : null

  // LE DOSSIER CONSERVÉ DIX ANS (ligne 44, INAL5 ; lib/departDuClient.ts) : la coque le dit sur chaque onglet, une ligne
  // discrète qui mène à l'onglet Informations, où la conservation se lève — sinon le cabinet ne l'apprendrait qu'au refus de la
  // base, après le clic. Lue avec le dossier pour lequel elle l'a été ; pas revenue, illisible, ou d'un autre dossier : RIEN,
  // jamais « conservé » d'une lecture ratée. La carte du départ la fait relire après un geste.
  const [relectureConservation, setRelectureConservation] = useState(0)
  const relireLaConservation = useCallback(() => setRelectureConservation((n) => n + 1), [])
  const lectureDeLaConservation = useConservationDuDossier(id ?? '', relectureConservation)
  const conserveJusquAu = lectureDeLaConservation?.etat === 'lue' && lectureDeLaConservation.dossierId === id
    && lectureDeLaConservation.conservation.etat === 'conserve' ? lectureDeLaConservation.conservation.jusquAu : null

  // Change ce dossier-là et lui seul : une réponse qui revient après qu'on a changé de dossier ne
  // doit pas écrire l'ancien sur le nouveau.
  function modifierDossier(dossierId: string, modification: Partial<Dossier>) {
    setLu((l) => (l?.id === dossierId && l.dossier ? { ...l, dossier: { ...l.dossier, ...modification } } : l))
  }

  // URL toujours explicite (avec son onglet) une fois montée — évite d'avoir deux URLs différentes
  // (/dossiers/:id et /dossiers/:id/checklist) pour le même écran.
  useEffect(() => {
    if (id && !tabParam) navigate(`/dossiers/${id}/checklist`, { replace: true })
  }, [id, tabParam, navigate])

  const location = useLocation()
  const demandeALArrivee = piecesAValiderDemandees(location.state)
  useEffect(() => {
    if (!id || !demandeALArrivee) return
    setAValiderDemandees({ dossierId: id })
    navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null })
  }, [id, demandeALArrivee, navigate, location.pathname, location.search])

  function allerA(nouvelOnglet: DossierTab, fiche?: FicheDemandee, filtre?: FiltreDeBanque) {
    if (!id) return
    setFicheDemandee(fiche ?? null)
    setFiltreDemande(filtre ? { dossierId: id, filtre } : null)
    navigate(`/dossiers/${id}/${nouvelOnglet}`)
  }

  useEffect(() => {
    if (!id) return
    let annule = false
    supabase.from('dossiers').select('*').eq('id', id).single().then(({ data, error }) => {
      if (annule) return
      // Aucune ligne (dossier supprimé, ou hors de portée de ce compte) rend PGRST116 : le message
      // brut de PostgREST ne dirait rien à l'opérateur.
      const erreur = !error ? null
        : error.code === 'PGRST116' ? 'ce dossier est introuvable, ou ce compte n’y a pas accès'
        : messageErreur(error, 'erreur inconnue')
      setLu({ id, dossier: error ? null : data, erreur })
      relecturesAttendues.current.splice(0).forEach((libere) => libere())
    })
    return () => { annule = true }
  }, [id, essaiDossier, relectureDossier])

  // Lus par tranches comme les autres collections, et la lecture partielle tient lieu de refus : un exercice
  // validé qu'on n'aurait pas lu laisserait les onglets proposer de modifier ce qu'il fige.
  const lireExercicesValides = useCallback(async (dossierId: string) => {
    const lecture = await lireTout<ExerciceValide>((debut, fin) =>
      supabase.from('exercices_valides').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('annee').order('dossier_id').range(debut, fin),
    )
    return { id: dossierId, exercices: lecture.lignes, erreur: lecture.complete ? null : lecture.motif }
  }, [])

  // La lecture de l'ouverture et chaque relecture d'après une validation prennent leur numéro (COURSES-SETAWAIT-Q1 (A),
  // lib/derniereLecture.ts) : une lecture plus lente, partie avant, n'écrit plus par-dessus la plus récente.
  const commencerLaLectureDesValides = useDerniereLecture()
  useEffect(() => {
    if (!id) return
    let annule = false
    const courante = commencerLaLectureDesValides()
    lireExercicesValides(id).then((lus) => { if (!annule && courante()) setValides(lus) })
    return () => { annule = true }
  }, [id, essaiDossier, lireExercicesValides, commencerLaLectureDesValides])

  // Son ouverture au compte, par la fonction de la base qui ouvre ses onglets (`admin_du_dossier`) ; « Réessayer » la relit.
  useEffect(() => {
    if (!id) return
    let annule = false
    lireLOuverture(id).then((lue) => {
      if (!annule) setOuvertureLue({ id, ouverture: lue })
    })
    return () => { annule = true }
  }, [id, essaiDossier])

  // Le plan effectif du dossier, par la fonction de la base qui le dit à ses fonctions d'écriture (`plan_du_dossier`) :
  // l'application compose avec le plan que la base vérifiera. « Réessayer » le relit avec l'identité.
  useEffect(() => {
    if (!id) return
    let annule = false
    lireLePlanDuDossier(supabase.rpc('plan_du_dossier', { p_dossier_id: id })).then((lecture) => {
      if (!annule) setPlanLu({ id, lecture })
    })
    return () => { annule = true }
  }, [id, essaiDossier])

  // Après une validation (Clôture) : chaque onglet doit voir la nouvelle frontière.
  const relireExercicesValides = useCallback(async () => {
    if (!id) return
    const courante = commencerLaLectureDesValides()
    const lus = await lireExercicesValides(id)
    if (!courante()) return
    setValides(lus)
  }, [id, lireExercicesValides, commencerLaLectureDesValides])

  // Années réellement disponibles sur les cinq sources datées qui alimentent les onglets partageant
  // l'exercice (voir TABS_AVEC_EXERCICE) — juste la colonne date de chacune, pas les lignes entières :
  // chaque onglet continue de charger ses propres données pour son propre affichage, cette requête ne
  // sert qu'à calculer l'exercice par défaut et la liste de boutons de l'en-tête.
  // RELUES À CHAQUE CHANGEMENT D'ONGLET (relecture du dossier neuf, 18/12/2026) : lues une fois à l'ouverture, elles restaient
  // celles d'un dossier vide après un premier relevé importé ou une première pièce déposée sans quitter la page — l'en-tête n'avait
  // aucun sélecteur d'exercice, l'exercice restait « toutes », et Révision et Bilan disaient « choisissez-en un en tête du dossier »
  // d'un en-tête qui n'en montrait aucun. La liste d'avant reste en place pendant la relecture (les onglets ne se démontent pas),
  // et la dernière lecture partie écrit seule (`useDerniereLecture`).
  const commencerLaLectureDesAnnees = useDerniereLecture()
  const lireLesAnnees = useCallback(async (dossierId: string) => {
    const courante = commencerLaLectureDesAnnees()
    const [pcs, lgs, ecr, fct, enc, anx, srp, clotures] = await Promise.all([
      // Lues par tranches : tronquées, elles ne perdent pas des lignes visibles — elles font
      // disparaître un EXERCICE du sélecteur, et tout ce que le cabinet regarde ensuite est filtré
      // par lui (voir lib/lectureComplete.ts). Ce commentaire le disait depuis le début pendant que
      // le drapeau partait à la poubelle : la page le DIT désormais, sous la barre de ses écrans.
      lireTout<{ date_piece: string | null }>((debut, fin) =>
        supabase.from('pieces').select('date_piece', { count: 'exact' })
          .eq('dossier_id', dossierId).not('date_piece', 'is', null).order('id').range(debut, fin),
      ),
      lireTout<{ date: string }>((debut, fin) =>
        supabase.from('lignes_bancaires').select('date', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      lireTout<{ date: string }>((debut, fin) =>
        supabase.from('ecritures_brouillon').select('date', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      // LES VENTES FACTURÉES (ligne 28.65, chantier EC-Q3, étape VF8g ; VF3b1 le laissait au sélecteur) : un dossier basculé
      // peut avoir un exercice que seules ses factures sources portent — la facture et ses avoirs à leur date d'émission (en
      // engagement), sa livraison (l'exigibilité de la TVA sur des biens), ses encaissements (en trésorerie) —, sans pièce,
      // ni relevé, ni écriture. Les factures et avoirs VALIDÉS SOURCES seulement, et les encaissements de ceux-là, non
      // retirés : une facture qui n'est pas source compte sa vente par sa pièce, déjà lue au-dessus. Un dossier qui n'a pas
      // basculé n'a aucune facture source (la base le garde) : ces deux lectures ne lui ajoutent aucune année.
      lireTout<{ date_emission: string; date_prestation: string | null }>((debut, fin) =>
        supabase.from('factures_emises').select('date_emission, date_prestation', { count: 'exact' })
          .eq('dossier_id', dossierId).eq('statut', 'validee').eq('source_de_la_vente', true).order('id').range(debut, fin),
      ),
      lireTout<{ date_encaissement: string }>((debut, fin) =>
        supabase.from('encaissements_factures').select('date_encaissement, factures_emises!inner(source_de_la_vente)', { count: 'exact' })
          .eq('dossier_id', dossierId).eq('factures_emises.source_de_la_vente', true).is('retire_le', null).order('id').range(debut, fin),
      ),
      // LES À-NOUVEAUX (18/12/2026) : une balance reprise ouvre son exercice au 1er janvier, avant toute pièce, tout relevé et toute
      // écriture — sans eux, un dossier neuf repris d'un autre logiciel n'avait aucun exercice à choisir dans l'en-tête.
      lireTout<{ date: string }>((debut, fin) =>
        supabase.from('a_nouveaux').select('date', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      // LES SOLDES REPORTÉS (relecture du 01/01/2027, scen-annee-2025-puis-2026#1) : la validation d'un exercice écrit l'ouverture du
      // suivant, datée du 1er janvier qu'elle ouvre, avant toute donnée de lui — sans eux, 2025 validé en décembre, le dossier s'ouvrait
      // sur 2025, déjà figé, et 2026, l'exercice que JANV-Q1 réclame, n'était pas au sélecteur.
      lireTout<{ date: string }>((debut, fin) =>
        supabase.from('soldes_reportes').select('date', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      // Ne rejette jamais : une lecture refusée rend une liste vide (JANV-Q1, le côté qui réclame l'exercice précédent).
      lireAnneesCloturees(dossierId),
    ])
    if (!courante()) return
    const annees = new Set<number>()
    for (const p of pcs.lignes) if (p.date_piece) annees.add(anneeDe(p.date_piece))
    for (const l of lgs.lignes) annees.add(anneeDe(l.date))
    for (const e of ecr.lignes) annees.add(anneeDe(e.date))
    for (const f of fct.lignes) {
      annees.add(anneeDe(f.date_emission))
      if (f.date_prestation) annees.add(anneeDe(f.date_prestation))
    }
    for (const e of enc.lignes) annees.add(anneeDe(e.date_encaissement))
    for (const a of anx.lignes) annees.add(anneeDe(a.date))
    for (const r of srp.lignes) annees.add(anneeDe(r.date))
    setAnnees({
      id: dossierId,
      liste: [...annees].sort((a, b) => b - a),
      // Lues en partie, le motif d'aujourd'hui, de la première qui a manqué : rien ne s'affirme.
      motif: [pcs, lgs, ecr, fct, enc, anx, srp].find((l) => !l.complete)?.motif ?? null,
      cloturees: clotures.annees,
    })
  }, [commencerLaLectureDesAnnees])
  useEffect(() => {
    if (!id) return
    void lireLesAnnees(id)
  }, [id, tab, lireLesAnnees])
  // Le rappel des onglets (`useRelectureDesAnnees`) : un geste qui peut créer une première année sans changer d'onglet — un relevé
  // importé, une pièce déposée, une balance reprise, une saisie de caisse — relit les années par la même lecture.
  const relireLesAnneesDuDossier = useCallback(() => {
    if (id) void lireLesAnnees(id)
  }, [id, lireLesAnnees])

  if (!id) return null

  // Backfill pour les dossiers créés avant l'ajout du code NAF (voir lib/sirene.ts, appelé
  // automatiquement à la création d'un nouveau dossier) — un clic explicite, pas automatique au
  // chargement, pour ne jamais appeler une API externe sans que le cabinet l'ait demandé.
  async function detecterProfession() {
    if (!dossier?.siret || detectionEnCours.current.has(dossier.id)) return
    const dossierDetecte = dossier.id
    detectionEnCours.current.add(dossierDetecte)
    setDetectionsEnVol((avant) => [...avant, dossierDetecte])
    setEchecDeLaDetection(null)
    const dire = (message: string) => setEchecDeLaDetection({ dossierId: dossierDetecte, message })
    try {
      const infos = await rechercherCodeNaf(dossier.siret)
      if (!infos) {
        dire(PROFESSION_INTROUVABLE)
        return
      }
      // La ligne rendue se lit (audit du 28/11/2026) : une mise à jour que la base n'applique pas ne lève rien, et l'écran
      // montrait une profession que le dossier ne porte pas. VERS-Q2 : la version lue du dossier se retient, et celle que la
      // base rend se garde — le geste suivant sur le dossier part d'elle.
      const modification = { code_naf: infos.codeNaf, libelle_naf: infos.libelleNaf }
      const { data: ecrit, error } = await retenirLaVersionLue(
        supabase.from('dossiers').update(modification).eq('id', dossier.id), { updated_at: dossier.updated_at }, colonnesRetenues('dossiers', []),
      ).select(LIGNE_ECRITE_ET_SA_VERSION).maybeSingle()
      const version = versionRendue(ecrit)
      if (error) {
        dire(messageErreur(error, 'La profession n’a pas pu être enregistrée.'))
        // Une réponse perdue : la profession a pu s'écrire (et la version du dossier changer) ; la page se relit, sinon elle
        // gardait la version d'avant et le geste suivant d'un autre onglet se refusait « changé depuis ».
        if (estUneCoupureDuReseau(error)) relireLeDossier()
        return
      }
      if (!ecrit) {
        dire(PROFESSION_NON_ENREGISTREE)
        relireLeDossier()
        return
      }
      modifierDossier(dossier.id, version === null ? modification : { ...modification, updated_at: version })
      // Écrite, mais sans sa version rendue : la ligne se relit, plutôt que de garder une version que la base a remplacée.
      if (version === null) relireLeDossier()
    } catch (err) {
      dire(messageErreur(err, 'La profession n’a pas pu être enregistrée.'))
    } finally {
      detectionEnCours.current.delete(dossierDetecte)
      setDetectionsEnVol((avant) => avant.filter((id) => id !== dossierDetecte))
    }
  }

  const detectionEnVol = !!dossier && detectionsEnVol.includes(dossier.id)

  // "Cockpit" du dossier : avatar, nom, identifiants et réglages en pastilles, sélecteur d'exercice à
  // droite (partagé entre onglets, voir AnneeContext) — un seul bloc d'en-tête plutôt qu'un titre
  // suivi d'une ligne de badges flottants. Et, sur ordinateur, le bouton qui ouvre l'assistant dans
  // le panneau de droite (voir AssistantDossier).
  const cockpit = (
    <header className="cockpit">
      <div className="cockpit-identite">
        {dossier ? <Avatar nom={dossier.nom} taille={56} /> : <span className="skeleton" style={{ width: 56, height: 56, borderRadius: 12 }} />}
        <div style={{ minWidth: 0 }}>
          {dossier ? <h1>{dossier.nom}</h1> : <div className="skeleton skeleton-ligne" style={{ width: 220, height: 22 }} />}
          <div className="cockpit-meta">
            {dossier?.siret && <span className="cockpit-siret">SIRET {dossier.siret}</span>}
            {dossier && (
              // Le statut de TVA (lib/statutTva.ts) : redevable, franchise en base, exonéré — ou à préciser, en
              // couleur d'alerte. Il se lit ici et se règle dans l'onglet TVA, où le badge mène, comme celui du
              // modèle comptable mène à Écritures. Il basculait ici le seul booléen « assujetti », qui rangeait la
              // franchise et l'exonération sous un même « exonéré » — c'est ce qui proposait la mention de la
              // franchise sur la facture d'un dossier de soins.
              <button
                type="button"
                className={`badge badge-bouton ${dossier.statut_tva === 'redevable' ? 'badge-ok' : dossier.statut_tva == null ? 'badge-warning' : 'badge-neutral'}`}
                title={`${dossier.statut_tva ? STATUTS_TVA.find((s) => s.statut === dossier.statut_tva)?.explication ?? '' : 'Statut de TVA à préciser.'} `
                  + `${resumeObligations(dossier.statut_tva, dossier.article_exoneration)} Il se règle dans l’onglet TVA.`}
                onClick={() => allerA('tva')}
              >
                TVA : {libelleCourtStatutTva(dossier.statut_tva)}
              </button>
            )}
            {dossier && (
              // Le modèle comptable, qui décide de toutes les écritures du dossier : il se lit ici et se
              // règle dans l'onglet Écritures, tant que le brouillon est vide — le badge y mène.
              <button
                type="button"
                className="badge badge-bouton badge-neutral"
                title={`${EXPLICATIONS_MODE[dossier.mode_comptable]} Il se règle dans l’onglet Écritures, tant que le brouillon d’écritures est vide.`}
                onClick={() => allerA('ecritures')}
              >
                Comptabilité : {dossier.mode_comptable === 'engagement' ? 'engagement' : 'trésorerie'}
              </button>
            )}
            {dossier && (dossier.libelle_naf || dossier.code_naf) && (
              <span className="badge badge-neutral" title={dossier.code_naf ?? undefined}>
                {dossier.libelle_naf ?? `NAF ${dossier.code_naf}`}
              </span>
            )}
            {dossier && dossier.siret && !dossier.code_naf && (
              <button type="button" className="btn btn-outline btn-sm" onClick={detecterProfession} disabled={detectionEnVol}>
                {detectionEnVol ? 'Détection…' : 'Détecter la profession (SIRET)'}
              </button>
            )}
            {dossier && echecDeLaDetection !== null && echecDeLaDetection.dossierId === dossier.id && (
              <span className="error-text" role="alert" data-testid="echec-de-la-detection">{echecDeLaDetection.message}</span>
            )}
          </div>
        </div>
      </div>
      {pret && TABS_AVEC_EXERCICE.includes(tab) && (
        <div className="cockpit-droite">
          <SelecteurExerciceEntete annees={anneesDisponibles} />
        </div>
      )}
      {estOuvert('assistant', modules.ouverts) && <BoutonAssistant />}
    </header>
  )

  return (
    <>
      {/* Le chemin de retour sur MOBILE : sur ordinateur la barre latérale mène déjà partout, et ce
          lien s'y masque (voir .retour-tableau dans index.css). */}
      <Link to="/dossiers" className="retour retour-tableau">&larr; Tableau de bord</Link>

      {/* Les onglets ne se montent qu'avec l'identité du dossier de l'URL : plusieurs la RECOPIENT au
          montage (le formulaire d'Informations, par exemple), et montés trop tôt ils garderaient un
          SIRET vide — ou celui du dossier précédent — que le premier « Enregistrer » écrirait. */}
      {fermeParLeCabinet ? (
        // Ni l'en-tête du dossier, ni ses gestes (la profession, l'assistant) : rien ne s'y fait depuis l'espace du cabinet.
        <>
          <header className="cockpit">
            <div className="cockpit-identite">
              <Avatar nom={dossier.nom} taille={56} />
              <div style={{ minWidth: 0 }}><h1>{dossier.nom}</h1></div>
            </div>
          </header>
          <div className="card" role="status">
            <p style={{ marginTop: 0 }}>{DOSSIER_FERME_PAR_LE_CABINET}</p>
            <p className="muted" style={{ marginBottom: 0 }}>{POUR_OUVRIR_LE_DOSSIER}</p>
          </div>
        </>
      ) : erreurDossier || erreurOuverture || erreurDuDossierOuvert ? (
        <>
          {cockpit}
          <div className="card">
            <p className="error-text" style={{ marginTop: 0 }}>
              {erreurDossier
                ? `Ce dossier n’a pas pu être lu (${erreurDossier}). Ses écrans ne s’affichent pas : ils partiraient d’une identité vide — un SIRET vide sur une facture, par exemple.`
                : erreurOuverture
                  ? ouvertureIllisible(erreurOuverture)
                  : erreurValides
                  ? `Les exercices validés de ce dossier n’ont pas pu être lus (${erreurValides}). Ses écrans ne s’affichent pas : ils proposeraient de modifier ce qu’une validation a figé.`
                  : erreurPlan
                    ? `Le plan comptable de ce dossier n’a pas pu être lu (${erreurPlan}). Ses écrans ne s’affichent pas : aucune écriture ne se compose sans lui, et un compte deviné pourrait ne pas être celui du dossier.`
                    : `${erreurModele} Ses écrans ne s’affichent pas : une note de frais du dirigeant s’écrirait sur un compte que son plan ne tient pas.`}
            </p>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setEssaiDossier((n) => n + 1)}>
              Réessayer
            </button>
          </div>
        </>
      ) : !pret ? (
        <>
          {cockpit}
          <DossierParcours tab={tab} onChange={allerA} mode={modeLu} />
          <div className="bento" aria-busy="true" aria-label="Chargement">
            <div className="skeleton skeleton-kpi span-3" />
            <div className="skeleton skeleton-kpi span-3" />
            <div className="skeleton skeleton-kpi span-3" />
            <div className="skeleton skeleton-kpi span-3" />
          </div>
        </>
      ) : (
        <ExercicesValidesProvider exercices={exercicesValides ?? []} relire={relireExercicesValides}>
          <AnneeProvider key={id} defaut={exerciceOuvertParDefaut(anneesDisponibles, anneeCourante, exerciceReclame ?? anneeCourante)} relire={relireLesAnneesDuDossier}>
            {cockpit}
            <DossierParcours tab={tab} onChange={allerA} mode={modeLu} />
            <BandeauLecturePartielle
              quoi="Les dates des justificatifs, relevés, écritures, à-nouveaux, soldes reportés, factures et encaissements"
              motif={motifAnnees}
              consequence={
                'Le sélecteur d’exercice de l’en-tête peut donc omettre une année — un exercice absent de ' +
                'la liste n’est pas forcément vide —, et l’exercice ouvert d’office n’est peut-être pas le ' +
                'plus récent.'
              }
            />

            {conserveJusquAu !== null && (
              <p className="muted" role="status" data-testid="avis-du-dossier-conserve">
                {avisDuDossierConserve(conserveJusquAu)}{' '}
                {tab !== 'informations' && (
                  <Link to={`/dossiers/${id}/informations`}>{LIEN_DE_L_AVIS_DU_DOSSIER_CONSERVE}</Link>
                )}
              </p>
            )}
            {modules.etat === 'illisibles' && <p className="error-text" role="status">{MOTS_DU_REFUS.optionsDuDossierIllisibles}</p>}
            {/* L'onglet de l'adresse, fermé par son module : nommé, avec qui l'ouvre (NEUF-Q2 (A)). Les options illisibles : la
                phrase le dit sans le prétendre fermé (lib/moduleFerme.ts). Nommé selon le mode lu pour CE dossier (LIB-Q4 (A) :
                « Situation de clôture » en trésorerie ; « Bilan » tant qu'il n'est pas lu). */}
            {moduleDeLOngletFerme !== 'socle' && (
              <AvisDuModuleFerme quoi={`L’onglet « ${libelleDeLOngletSelonLeMode(tabParam as DossierTab, modeLu)} »`} module={moduleDeLOngletFerme} cadre="dossier" />
            )}
            {/* L'onglet, chargé à sa première visite : « Chargement… » en attendant, jamais le vide ; un morceau périmé se dit avec
                « Recharger ». La limite reste montée d'un onglet à l'autre, et l'adresse (dossier et onglet) qui change efface l'avis. */}
            <LimiteDuChargement adresse={`${id}/${tab}`}>
              <Suspense fallback={<p className="muted">Chargement…</p>}>
                {tab === 'checklist' && modele && <ChecklistTab dossierId={id} assujettiTva={dossier?.assujetti_tva ?? false} periodiciteTva={dossier?.tva_periodicite ?? 'trimestrielle'} statutTva={dossier?.statut_tva ?? null} modele={modele} ventesParLesFactures={dossier?.ventes_par_les_factures === true} codeNaf={dossier ? dossier.code_naf : undefined} premiereAnneeTenue={premiereAnneeTenue} premiereAnneeTenueLue={PREMIERE_ANNEE_TENUE_PREVUE && dossier ? dossier.premiere_annee_tenue : undefined} onNavigate={allerA} />}
                {tab === 'pieces' && (
                  <PiecesTab
                    dossierId={id} dossierSiret={dossier?.siret ?? null} ventesParLesFactures={dossier?.ventes_par_les_factures === true}
                    // Le modèle et le statut, pour la fiche d'une pièce qui se règle par la caisse (ligne 26.6, étape C9b).
                    modele={modele} assujettiTva={dossier?.assujetti_tva ?? false}
                    ficheDemandee={ficheDemandee} onFicheDemandeePrise={() => setFicheDemandee(null)}
                    aValiderDemandees={aValiderDemandees} onAValiderPrises={() => setAValiderDemandees(null)}
                    codeNaf={dossier ? dossier.code_naf : undefined}
                  />
                )}
                {tab === 'factures' && modele && (
                  <FacturesTab
                    espace="cabinet"
                    // Le compte de la caisse du PLAN (la relecture de la caisse du 31/10/2026) : la fenêtre des encaissements
                    // rejoue la caisse avant de retirer ou de contre-passer des espèces. Le plan est lu avant tout onglet (`pret`).
                    compteCaisse={modele.plan.caisse}
                    dossierId={id}
                    dossierNom={dossier?.nom ?? ''}
                    dossierSiret={dossier?.siret ?? null}
                    dossierAdresse={dossier?.adresse ?? null}
                    statutTva={dossier?.statut_tva ?? null}
                    articleExoneration={dossier?.article_exoneration ?? null}
                    numeroTvaAttribue={dossier?.numero_tva_attribue ?? false}
                    tvaSurDebits={dossier?.tva_sur_debits ?? false}
                    // La source des ventes, lue avec le dossier, et ses exercices validés, lus EN ENTIER avant que l'onglet se monte
                    // (étape VF8c) : une colonne absente se dit illisible, jamais « pas basculé ».
                    reglageDesVentes={reglageDesVentes(dossier, exercicesValides ? exercicesValides.map((e) => e.annee) : null)}
                    onAdresseUpdated={(adresse, version) => {
                      // La version que la base a posée en écrivant l'adresse (VERS-Q2) ; sans elle, le dossier se relit.
                      if (version === null) { modifierDossier(id, { adresse }); relireLeDossier() }
                      else modifierDossier(id, { adresse, updated_at: version })
                    }}
                  />
                )}
                {tab === 'packs' && dossier && <PacksTab dossierId={id} dossierNom={dossier.nom} />}
                {tab === 'banque' && modele && (
                  <BanqueTab
                    dossierId={id} modele={modele} assujettiTva={dossier?.assujetti_tva ?? false}
                    ventesParLesFactures={dossier?.ventes_par_les_factures === true}
                    statutTva={dossier?.statut_tva ?? null}
                    codeNaf={dossier ? dossier.code_naf : undefined}
                    filtreDemande={filtreDemandePour(filtreDemande, id)} onFiltreDemandePris={() => setFiltreDemande(null)}
                  />
                )}
                {/* L'onglet Caisse (ligne 26.6, étape C4) n'est routable que la caisse en base : `tab` ne vaut jamais 'caisse' avant. */}
                {tab === 'caisse' && modele && (
                  <CaisseTab
                    dossierId={id} modele={modele} assujettiTva={dossier?.assujetti_tva ?? false}
                    ventesParLesFactures={dossier?.ventes_par_les_factures === true}
                    onNavigate={allerA}
                  />
                )}
                {tab === 'documents' && <DocumentsTab dossierId={id} ficheDemandee={ficheDemandee} onFicheDemandeePrise={() => setFicheDemandee(null)} />}
                {tab === 'ecritures' && modele && (
                  <EcrituresTab
                    dossierId={id}
                    dossierNom={dossier?.nom ?? ''}
                    dossierSiret={dossier?.siret ?? null}
                    assujettiTva={dossier?.assujetti_tva ?? false}
                    periodiciteTva={dossier?.tva_periodicite ?? 'trimestrielle'}
                    modele={modele}
                    ventesParLesFactures={dossier?.ventes_par_les_factures === true}
                    onModeleUpdated={(modification) => modifierDossier(id, modification)}
                    versionDuDossier={dossier?.updated_at ?? null}
                    onDossierARelire={relireLeDossier}
                    codeNaf={dossier ? dossier.code_naf : undefined}
                  />
                )}
                {tab === 'statistiques' && modele && <StatistiquesTab dossierId={id} onNavigate={allerA} modele={modele} />}
                {tab === 'bilan' && modele && <BilanTab dossierId={id} modele={modele} onNavigate={allerA} />}
                {tab === 'revision' && dossier && modele && (
                  <RevisionTab
                    dossierId={id}
                    modele={modele}
                    assujettiTva={dossier.assujetti_tva}
                    periodiciteTva={dossier.tva_periodicite}
                    statutTva={dossier.statut_tva}
                    ventesParLesFactures={dossier.ventes_par_les_factures === true}
                    codeNaf={dossier.code_naf}
                    premiereAnneeTenue={premiereAnneeTenue}
                    onNavigate={allerA}
                  />
                )}
                {tab === 'tva' && dossier && modele && (
                  <TvaTab
                    dossierId={id}
                    plan={modele.plan}
                    assujettiTva={dossier.assujetti_tva}
                    statutTva={dossier.statut_tva}
                    articleExoneration={dossier.article_exoneration}
                    numeroTvaAttribue={dossier.numero_tva_attribue}
                    siret={dossier.siret}
                    denomination={dossier.denomination_imprimee ?? null}
                    onStatutUpdated={(modification) => modifierDossier(id, modification)}
                    periodicite={dossier.tva_periodicite}
                    surDebits={dossier.tva_sur_debits}
                    onRegimeUpdated={(modification) => modifierDossier(id, modification)}
                    versionDuDossier={dossier.updated_at}
                    onDossierARelire={relireLeDossier}
                    modeComptable={modele.mode}
                    ventesParLesFactures={dossier.ventes_par_les_factures === true}
                  />
                )}
                {tab === 'immobilisations' && modele && (
                  <ImmobilisationsTab dossierId={id} assujettiTva={dossier?.assujetti_tva ?? false} plan={modele.plan} mode={modele.mode} codeNaf={dossier ? dossier.code_naf : undefined} />
                )}
                {tab === 'cotisations' && modele && <CotisationsTab dossierId={id} modele={modele} exerciceReclame={exerciceReclame ?? anneeCourante} />}
                {/* L'onglet Inventaire (ligne 35, INV5) : routable le drapeau levé seulement, monté en ENGAGEMENT seulement — un dossier
                    tenu en comptabilité de trésorerie n'en reçoit aucun, et l'écran le dit sans rien lire. */}
                {tab === 'inventaire' && INVENTAIRE_EXPORTE && dossier && modele && (
                  modele.mode === 'engagement'
                    ? <InventaireTab dossierId={id} dossierNom={dossier.nom} modele={modele} assujettiTva={dossier.assujetti_tva} />
                    : (
                      <div className="card">
                        <strong>L’inventaire ne s’écrit qu’en comptabilité d’engagement.</strong>
                        <p className="muted" style={{ margin: '6px 0 0' }}>
                          Ce dossier est tenu en comptabilité de trésorerie (recettes encaissées, dépenses payées) : aucune
                          régularisation d’inventaire ne s’y saisit, et la 2035 ne change pas.
                        </p>
                      </div>
                    )
                )}
                {tab === 'cloture' && dossier && modele && (
                  <ClotureTab
                    dossierId={id}
                    assujettiTva={dossier.assujetti_tva}
                    statutTva={dossier.statut_tva}
                    periodiciteTva={dossier.tva_periodicite}
                    modele={modele}
                    ventesParLesFactures={dossier.ventes_par_les_factures === true}
                    codeNaf={dossier.code_naf}
                    onNavigate={allerA}
                  />
                )}
                {tab === 'estimation' && dossier && modele && (
                  <EstimationTab
                    dossierId={id}
                    assujettiTva={dossier.assujetti_tva}
                    modeComptable={modele.mode}
                    plan={modele.plan}
                    ventesParLesFactures={dossier.ventes_par_les_factures === true}
                  />
                )}
                {tab === 'financement' && dossier && modele && (
                  <FinancementTab
                    dossierId={id}
                    assujettiTva={dossier.assujetti_tva}
                    modeComptable={modele.mode}
                    plan={modele.plan}
                    ventesParLesFactures={dossier.ventes_par_les_factures === true}
                  />
                )}
                {tab === 'supplements' && <SupplementsTab dossierId={id} />}
                {tab === 'informations' && modele && (
                  <InformationsTab
                    dossierId={id}
                    dossierNom={dossier?.nom ?? ''}
                    dossierSiret={dossier?.siret ?? null}
                    dossierAdresse={dossier?.adresse ?? null}
                    dossierCabinetId={dossier?.cabinet_id ?? null}
                    // Sans `?? null` : une colonne que la lecture du dossier n'a pas portée reste ABSENTE (`undefined`), et
                    // l'onglet n'offre pas de l'écrire — nulle, il l'écraserait d'une valeur qu'il ignore.
                    dossierDenomination={dossier?.denomination_imprimee}
                    dossierRcsVille={dossier?.rcs_ville}
                    dossierFormeJuridique={dossier?.forme_juridique}
                    dossierCapital={dossier?.capital}
                    dossierCodeNaf={dossier ? dossier.code_naf : undefined}
                    onCodeNafUpdated={(modification) => modifierDossier(id, modification)}
                    // Sans `?? null`, comme l'identité légale : une colonne que la lecture du dossier n'a pas portée reste ABSENTE
                    // (`undefined`) et la carte ne s'offre pas — nulle, elle écraserait d'une valeur qu'elle ignore (NEUF3-Q3).
                    dossierPremiereAnneeTenue={dossier ? dossier.premiere_annee_tenue : undefined}
                    // Les exercices clos ou validés, que la phrase de la première année tenue ne réclame pas : la règle de
                    // `exerciceReclame` ; l'onglet ne se monte qu'avec eux lus (`pret`).
                    exercicesClosOuValides={annees && annees.id === id && exercicesValides
                      ? { cloturees: annees.cloturees, validees: exercicesValides.map((e) => e.annee) } : AUCUN_EXERCICE_CLOS_NI_VALIDE}
                    modele={modele}
                    // Les valeurs que la base a RENDUES après l'écriture : le dossier lu les prend telles quelles.
                    onIdentiteUpdated={(identite) => modifierDossier(id, identite)}
                    onPremiereAnneeTenueUpdated={(modification) => modifierDossier(id, modification)}
                    versionDuDossier={dossier?.updated_at ?? null}
                    onDossierARelire={relireLeDossier}
                    // La source des ventes RENDUE par la base après la bascule, pour le dossier écrit (`modifierDossier` ne
                    // touche que lui) : les onglets qui lisent le réglage le voient sans relire le dossier.
                    onReglageUpdated={(dossierEcrit, reglage) => modifierDossier(dossierEcrit, reglage)}
                    // Le plan relu après son réglage par la reprise d'une balance (PC6), pour le dossier réglé : sous un autre
                    // dossier, la page l'ignore (`planLu.id`).
                    onPlanRelu={(dossierRegle, lecture) => setPlanLu({ id: dossierRegle, lecture })}
                    // La conservation posée ou levée par la carte du départ : la coque relit la sienne, et son avis suit.
                    onDepartEcrit={relireLaConservation}
                  />
                )}
                {tab === 'virements' && modele && <VirementsTab dossierId={id} modele={modele} />}
                {tab === 'acces' && (
                  <AccesTab
                    dossierId={id}
                    dossierNom={dossier?.nom ?? ''}
                    codeEmail={dossier?.code_email ?? null}
                    // VERS2-Q1 (A) : la nature des recettes retient la version lue de la page et lui rend celle que la base pose.
                    versionDuDossier={dossier?.updated_at ?? null}
                    onNatureUpdated={(dossierEcrit, categorieId, version) => modifierDossier(
                      dossierEcrit,
                      version === null ? { categorie_recettes_client: categorieId } : { categorie_recettes_client: categorieId, updated_at: version },
                    )}
                    onDossierARelire={relireLeDossier}
                  />
                )}
              </Suspense>
            </LimiteDuChargement>
          </AnneeProvider>
        </ExercicesValidesProvider>
      )}

      {!fermeParLeCabinet && estOuvert('assistant', modules.ouverts) && <AssistantDossier dossierId={id} dossierNom={dossier?.nom ?? null} />}
    </>
  )
}

// Sélecteur d'exercice de l'en-tête (voir AnneeContext) — un seul composant plutôt qu'un appel direct
// à useAnnee() dans DossierDetail : useAnnee() suppose d'être sous un <AnneeProvider>, qui n'englobe
// que ce bloc (pas tout DossierDetail), lui-même conditionné par le chargement des années disponibles.
// L'exercice choisi y paraît TOUJOURS, même quand rien ne le porte encore : Clôture mène à l'exercice que la
// validation réclame d'abord, qui peut n'avoir ni pièce, ni mouvement, ni écriture — et un en-tête sans onglet actif
// laisserait croire qu'on lit un autre exercice que celui affiché.
function SelecteurExerciceEntete({ annees }: { annees: number[] }) {
  const { annee, setAnnee } = useAnnee()
  const liste = typeof annee === 'number' && !annees.includes(annee) ? [...annees, annee].sort((x, y) => y - x) : annees
  return <AnneeTabs annees={liste} valeur={annee} onChange={setAnnee} />
}
