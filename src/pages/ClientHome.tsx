import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { deposerFichier } from '../lib/depot'
import { finDePhrase } from '../lib/messageErreur'
import { anneeDe, anneeLocaleDe, anneeEtMoisEcoules, comptesParMois, jourEnLettresAParis } from '../lib/format'
import { lireAnneesCloturees } from '../lib/clotureExercice'
import {
  comptesDesPoints, exercicesAReclamer, moisManquantsDe, piecesEtAppelsReclames, pointsAEnvoyer, reserveCloturesInconnues, rienAEnvoyerEncore,
} from '../lib/resteAEnvoyer'
import { PREMIERE_ANNEE_TENUE_PREVUE, premiereAnneeTenueDe } from '../lib/premiereAnneeTenue'
import { IconBanque, IconBilan, IconCaisse, IconCamera, IconChecklist, IconDocuments, IconEcheancier, IconEcritures, IconEstimation, IconFactures, IconStatistiques, IconTresorerie, IconInformations, IconVirements } from '../components/icons'
import { monAnalyseOuverte } from '../lib/analyseClientDrapeau'
import { mesComptesOuverts, SITUATIONS_PUBLIEES_EXPORTEES } from '../lib/situationsPublieesDrapeau'
import EcheancierAccueil from './EcheancierAccueil'
import KpiTile from '../components/widgets/KpiTile'
import Widget from '../components/widgets/Widget'
import ProgressRing from '../components/widgets/ProgressRing'
import BandeauLecturePartielle from '../components/BandeauLecturePartielle'
import CarteEtatDuDossier from '../components/CarteEtatDuDossier'
import type { CotisationDeclaree, DocumentDivers, Dossier, LigneBancaire, Piece } from '../lib/types'
import { lireTout } from '../lib/lectureComplete'
import { COUVERTURE_EXPORTEE, lireLaCouverture, simulationOuverte, type MoisCouvert } from '../lib/couvertureReleve'
import { useDroitsAffiches } from '../context/OptionsDuCabinetContext'
import { useModulesOuverts } from '../context/ModulesOuverts'
import { routeDuClientOuverte } from '../lib/modulesDuCabinet'
import { mesVentesOuvertes } from '../lib/espaceVentesDrapeau'
import { VENTES_DU_CLIENT_EXPORTEES } from '../lib/encaissementsFacturesDrapeau'
import LimiteDuChargement from '../components/LimiteDuChargement'
import SqueletteDesVentesDeLAccueil from './SqueletteDesVentesDeLAccueil'
import SoldeAccueil from './SoldeAccueil'
import { maBanqueOuverte } from '../lib/banqueClientDrapeau'
import { CAISSE_DU_CLIENT_EXPORTEE, maCaisseOuverte } from '../lib/caisseClientDrapeau'
import { maTresorerieOuverte, TRESORERIE_A_90_JOURS_OFFERTE } from '../lib/tresorerieClientDrapeau'
import { DOCUMENTS_ET_DEMANDES_PREVUS } from '../lib/documentsEtDemandes'
import { mesDemandesOuvertes, mesDocumentsOuverts } from '../lib/documentsEtDemandesVueDrapeau'
import { lettresDuClientOuvertes, lettresDuClientPrevues } from '../lib/lettresDuClientDrapeau'
import { ACHATS_DU_CLIENT_PREVUS } from '../lib/achatsClient'
import { mesAchatsOuverts } from '../lib/achatsClientVueDrapeau'
import { NOTES_DE_FRAIS_PREVUES } from '../lib/notesDeFraisDrapeau'
import { mesNotesDeFraisOuvertes } from '../lib/notesDeFraisVueDrapeau'
import { useEcarteesDuClient } from '../lib/piecesJointesEcarteesClientLecture'
import PiecesJointesEcarteesAccueil from './PiecesJointesEcarteesAccueil'
import AvisChangementDeRib from '../components/AvisChangementDeRib'
import { destinataireDuClient } from '../lib/changementDeRib'
import { useDernierChangementDeRib } from '../lib/changementDeRibLecture'
import { fichierDeLaPiece, fichierDuDocument } from '../lib/ouvertureDeMesPieces'
import DerniersEnvoisAccueil, { type EnvoiDeLAccueil } from './DerniersEnvoisAccueil'
import { useDerniereLecture } from '../lib/derniereLecture'
import { useJourDeParis } from '../lib/jourDeParis'
import { salutationDuClient } from '../lib/salutationDuClient'
import { typo } from '../lib/typographie'
import { LIGNE_DES_PAGES_SOUS_LA_PHOTO } from '../lib/consigneDesPages'
import { forme } from '../lib/pluriel'
import { LECTURES_DU_CLIENT_RESSERREES } from '../lib/caseDossier'
import { filtreDeSesDepots, PHRASE_DE_TES_DEPOTS, PHRASE_DES_DERNIERS_ENVOIS_DU_DOSSIER, phraseDeLaPorteeIllisible, TITRE_DE_TES_DEPOTS } from '../lib/lecturesDuClient'
import { usePorteeDesLectures } from '../lib/lecturesDuClientLecture'

// LES VENTES DE L'ACCUEIL, CHARGÉES À PART (19/12/2026). Leurs tuiles et l'encart « Facture électronique » ne se montrent qu'avec la
// case « Ventes » de la société affichée, et tiraient dans le premier écran de TOUT client le registre des encaissements, la facture
// électronique et l'e-reporting. Leur morceau se demande dès que la case est lue (l'effet plus bas), en même temps que les lectures
// de l'accueil ; d'ici son arrivée, le squelette même qu'elles montrent avant leur lecture (SqueletteDesVentesDeLAccueil.tsx).
const chargerLesVentesDeLAccueil = () => import('./AccueilVentesClient')
const AccueilVentesClient = lazy(chargerLesVentesDeLAccueil)

/** Le mot au singulier pour un seul, au pluriel sinon (0 compris : « 0 point »). */
const accordeAuNombre = (n: number, un: string, plusieurs: string) => (n > 1 ? plusieurs : un)

const CLE_ONBOARDING_VU = 'jd-precompta-client-onboarding-vu'

/** L'aide « Comment ça marche » déjà masquée ? Un stockage qui lève (Safari sous « Bloquer tous les cookies ») la laisse visible. */
function onboardingDejaVu(): boolean {
  try {
    return localStorage.getItem(CLE_ONBOARDING_VU) === '1'
  } catch {
    return false
  }
}
const NB_MOIS_TENDANCE = 12
const NB_DERNIERS_DEPOTS = 5

const LABEL_CATEGORIE: Record<DocumentDivers['categorie'], string> = {
  releve_bancaire: 'Relevé bancaire',
  cotisation: 'Appel de cotisation',
  attestation: 'Attestation / certificat',
  autre: 'Document',
}

// Un dépôt fusionne pieces (factures/reçus) et documents_divers (relevés, cotisations, attestations) —
// même logique que "Mes pièces" (ClientUpload) : le client dépose un fichier, peu importe où il finit
// rangé en base.
// Le fichier qu'il désigne est celui que « Mes derniers envois » ouvre (16/11/2026, DerniersEnvoisAccueil).
type Depot = EnvoiDeLAccueil

// Page d'accueil du client — un point d'entrée doublé d'un petit tableau de bord : la salutation et
// les grandes tuiles d'action d'abord (le geste le plus fréquent est de déposer une facture), puis ce
// que le client a intérêt à savoir sans le demander à son comptable — ce qui est bien arrivé, ce qui
// est en cours de vérification, ce qu'il reste à envoyer. Volontairement limité aux chiffres qu'un
// non-comptable comprend : ni TVA ni résultat ici. Un solde, un seul : celui du compte en banque, LU au
// dernier relevé contrôlé, pour un accès « Banque » (SoldeAccueil, demande du cabinet du 16/11/2026).
export default function ClientHome() {
  const { dossierActifId, session } = useAuth()
  const dossierId = dossierActifId
  // B6b, seconde partie (conception 61, § 6.6) : ce que l'accès lit du dossier, la case « Dossier » RELUE. Le drapeau baissé :
  // le dossier entier, sans appel — l'accueil d'hier. Levé et sans la case : ses dépôts seuls (« Tes dépôts »), ni relevés, ni
  // cotisations, ni « ce qu'il reste à envoyer », ni pièces jointes écartées, ni échéances — ce que B6c lui ferme, et qu'il
  // croirait vide. Illisible : rien de lu, et c'est dit.
  const portee = usePorteeDesLectures(dossierId, LECTURES_DU_CLIENT_RESSERREES)
  const dossierEntier = portee.etat === 'dossier'
  const moi = session?.user?.id ?? null
  // LES MODULES DU CABINET (conception 56, OPT3) : une tuile d'un module fermé ne s'affiche pas, comme son entrée et sa route ;
  // les cases masquées par leur module. Le drapeau baissé : tout ouvert, sans lecture, les tuiles d'hier.
  const { ouverts } = useModulesOuverts()
  const droits = useDroitsAffiches()
  // « Mes ventes » ouvert sur la société affichée, comme la coque le décide pour son entrée (Layout.tsx) : ses tuiles aussi.
  const ventesOuvertes = routeDuClientOuverte('/mes-ventes', ouverts) && mesVentesOuvertes(VENTES_DU_CLIENT_EXPORTEES, droits.ventes)
  // « Ma banque » (étape P9) : sa tuile, sous la même garde que son entrée — sur téléphone, l'accueil cache la barre du bas,
  // et ses tuiles en tiennent lieu.
  const banqueOuverte = routeDuClientOuverte('/ma-banque', ouverts) && maBanqueOuverte(COUVERTURE_EXPORTEE, droits.banque)
  // « Ma caisse » (ligne 26.6, étape C12a) : sa tuile, sous la même garde que son entrée.
  const caisseOuverte = routeDuClientOuverte('/ma-caisse', ouverts) && maCaisseOuverte(CAISSE_DU_CLIENT_EXPORTEE, droits.caisse)
  // « Ma simulation » (SIM-Q1 (A)) : sa tuile et le squelette de la grille lisent la même garde, écrite une fois
  // (droitsAcces.test.ts : deux gardes seulement lisent « Banque »).
  const simulationOuverteIci = routeDuClientOuverte('/ma-simulation', ouverts) && simulationOuverte(COUVERTURE_EXPORTEE, droits.banque)
  // MOB-Q1 (A) : « Mes ventes », « Mes comptes » et « Mon analyse » ont leur tuile, sous la même garde que leur entrée de la
  // coque — sur téléphone, la barre du bas ne porte plus que quatre entrées (lib/barreDuBasDuClient.ts).
  const comptesOuverts = routeDuClientOuverte('/mes-comptes', ouverts) && mesComptesOuverts(SITUATIONS_PUBLIEES_EXPORTEES, droits.comptes)
  const analyseOuverte = routeDuClientOuverte('/mon-analyse', ouverts) && monAnalyseOuverte(ventesOuvertes, banqueOuverte)
  // « Ma trésorerie » (étape C8) : sa tuile, sous la même garde que son entrée et sa route. Sur téléphone, son entrée n'est pas
  // dans la barre du bas, qui ne tient pas dix entrées à 390 px (index.css, `nav-hors-barre-du-bas`) : la tuile y mène.
  const tresorerieOuverte = routeDuClientOuverte('/ma-tresorerie', ouverts) && maTresorerieOuverte(TRESORERIE_A_90_JOURS_OFFERTE, banqueOuverte)
  // Les cinq entrées de gestion (B3a, B5, B8, LM6) : leurs tuiles, sous la même garde que leur entrée de la coque (Layout.tsx) et que leur
  // route (App.tsx). Sur téléphone, la barre du bas ne porte aucune de ces entrées (index.css, `nav-hors-barre-du-bas`) : elle ne tient
  // pas quinze entrées à 390 px, et ces tuiles y mènent.
  const documentsOuverts = routeDuClientOuverte('/mes-documents', ouverts) && mesDocumentsOuverts(DOCUMENTS_ET_DEMANDES_PREVUS, droits.documents)
  const lettresOuvertes = routeDuClientOuverte('/mes-lettres-de-mission', ouverts) && lettresDuClientOuvertes(lettresDuClientPrevues(), droits.documents)
  const demandesOuvertes = routeDuClientOuverte('/mes-demandes', ouverts) && mesDemandesOuvertes(DOCUMENTS_ET_DEMANDES_PREVUS) && dossierEntier
  const achatsOuverts = routeDuClientOuverte('/mes-achats', ouverts) && mesAchatsOuverts(ACHATS_DU_CLIENT_PREVUS, droits.achats)
  const notesDeFraisOuvertes = routeDuClientOuverte('/mes-notes-de-frais', ouverts) && mesNotesDeFraisOuvertes(NOTES_DE_FRAIS_PREVUES, droits)
  const navigate = useNavigate()
  // Les pièces jointes que la réception par e-mail n'a pas déposées (ligne 22.94) : la lecture de « Mes pièces », écrite une
  // fois (lib/piecesJointesEcarteesClientLecture.ts), À PART de `load` — sa panne n'en fausse aucune autre, et la panne des
  // autres ne la tait pas —, gardée avec la société et annulée à son changement. Lue ici pour dire LE COMBIEN d'une ligne.
  const ecartees = useEcarteesDuClient(dossierEntier ? dossierId : null)
  // Le dernier changement du RIB de ses factures (étape A5b3b), pour la case qu'il porte sur la société AFFICHÉE : « Ventes » (seule
  // ou avec « Banque ») ou « Banque » seul, d'après les mêmes cases que ses tuiles. Sans l'une ni l'autre, le crochet reçoit `null`
  // et AUCUN appel ne part (la base refuserait). Lue à part, gardée avec la société : sa panne ne tait que sa ligne.
  const destinataireDuRib = destinataireDuClient(ventesOuvertes, banqueOuverte)
  // Le morceau des ventes demandé dès que la case est lue, sans l'attendre : il arrive pendant les lectures de l'accueil, pas après.
  // Un échec se tait ici ; la limite du chargement le dira au rendu, quand le `lazy` refera le même import.
  useEffect(() => {
    if (ventesOuvertes) chargerLesVentesDeLAccueil().catch(() => undefined)
  }, [ventesOuvertes])
  const changementDuRib = useDernierChangementDeRib(destinataireDuRib === null ? null : dossierId)
  // L'ACCUEIL NE BOUGE PAS APRÈS SON AFFICHAGE (décalage de mise en page mesuré de 0,34 à 0,55 sur un iPhone émulé, 20/12/2026) : les
  // tuiles de « Dossier » (demandes, échéancier, informations) s'ajoutaient au milieu de la grille à la lecture de la portée, et la ligne
  // des pièces écartées comme l'avis du RIB s'insérant AU-DESSUS d'elles, tout ce qui suivait descendait. Tant que la portée n'est pas
  // lue, un squelette de la grille tient la place et rien ne la suit ; ces deux lectures, à part, se posent sous les tuiles.
  const porteeLue = portee.etat !== 'en_cours'
  const [dossier, setDossier] = useState<Dossier | null>(null)
  const [pieces, setPieces] = useState<Piece[]>([])
  const [documents, setDocuments] = useState<DocumentDivers[]>([])
  // Les mois où le relevé porte un mouvement — seule chose que cet écran en tire (« ce qu'il reste à envoyer »). Depuis
  // l'étape P7 (`COUVERTURE_EXPORTEE`), ils se lisent par `couverture_du_releve`, des mois sans montant ni libellé, que
  // tout accès lit : les mouvements eux-mêmes ne se lisent plus qu'avec la case « Banque », et un relevé que la base
  // refuse se lit VIDE, sans erreur — l'écran réclamerait alors tous les mois de l'année.
  const [lignes, setLignes] = useState<MoisCouvert[]>([])
  const [cotisations, setCotisations] = useState<CotisationDeclaree[]>([])
  const [chargement, setChargement] = useState(true)
  // Non nul quand la liste des envois ou des relevés n'a pas pu être lue en entier. Dit au client,
  // dans sa langue : sans ça l'écran pourrait lui réclamer un document qu'il a déjà envoyé.
  const [lectureIncomplete, setLectureIncomplete] = useState<string | null>(null)
  // Chaque liste, lue en entier ou non : une tuile ne dit son nombre — ni « tout est traité », ni « aucun appel reçu », ni
  // « rien d'envoyé » — que des listes qu'elle compte, TOUTES lues en entier (relecture adverse du 27/11/2026). Le bandeau
  // ci-dessus disait la lecture partielle, mais la tuile « En cours de vérification » affirmait « 0 — tout est traité » et
  // « Mes derniers envois » « Rien d'envoyé pour l'instant » sur une lecture des pièces refusée.
  const [listesEntieres, setListesEntieres] = useState({ pieces: false, documents: false, couverture: false, cotisations: false })
  // Lu à l'ouverture et non dans un effet : l'aide qui paraissait après le premier rendu poussait ce qui la précède.
  const [onboardingVu, setOnboardingVu] = useState(onboardingDejaVu)
  const [capturing, setCapturing] = useState(false)
  // Verrou d'exécution de la prise de photo, en `useRef` : `disabled={capturing}` ne prend effet qu'au rendu suivant, et
  // chaque dépôt part avec son propre ensemble d'empreintes — deux envois du même rendu passaient tous deux la
  // vérification en base, et le même reçu entrait deux fois (deux pièces, deux lectures facturées).
  const captureEnCours = useRef(false)
  // Exercices que le cabinet a marqués clos : c'est ce qui arrête la réclamation de l'exercice
  // précédent. Une lecture refusée laisse la liste VIDE, donc on continue de réclamer — jamais
  // l'inverse, qui fabriquerait la bonne nouvelle que ce calcul existe pour empêcher.
  const [anneesCloturees, setAnneesCloturees] = useState<number[]>([])
  const [clotureInconnue, setClotureInconnue] = useState<string | null>(null)
  const [captureError, setCaptureError] = useState<string | null>(null)
  // LA SOCIÉTÉ AFFICHÉE, lue après l'envoi d'une photo (relecture de « Mes pièces », 12/12/2026) : changée pendant l'envoi, l'instance
  // de l'ancienne société menait vers « Mes pièces » de la nouvelle, sur une pièce qui n'y est pas. Nulle une fois l'écran démonté
  // (la coque du client le remonte, clé par société).
  const societeAffichee = useRef<string | null>(dossierId)
  useEffect(() => {
    societeAffichee.current = dossierId
    return () => { societeAffichee.current = null }
  }, [dossierId])
  // La case « Dossier » relue n'a pas répondu (ou la session ne se lit pas) : son motif, à l'infobulle ; rien n'a été lu.
  const [porteeIllisible, setPorteeIllisible] = useState<string | null>(null)

  // Seule la dernière lecture partie écrit : une relecture plus ancienne, revenue après, ne remplace rien (lib/derniereLecture.ts).
  const commencerLecture = useDerniereLecture()
  // L'ACCUEIL RESTÉ OUVERT SUIT LE JOUR (JANV-Q10, décision du cabinet du 19/12/2026) : un téléphone laissé sur l'accueil le soir du
  // 31 janvier disait encore « Rien à envoyer encore » le 1er février, jusqu'au geste suivant. Le crochet relit le jour de Paris au
  // retour sur l'onglet, au passage de minuit et à chaque minute (lib/jourDeParis.ts), et ne rend que si le jour a changé ; tout ce qui
  // en dépend ici — l'année et les mois écoulés (`anneeEtMoisEcoules`), les exercices réclamés, la règle de JANV-Q4, l'anneau, la
  // date affichée — se relit déjà à chaque rendu. Rien ne se relit en base : aucune des listes lues ne dépend du jour.
  useJourDeParis()
  async function load() {
    const courante = commencerLecture()
    if (!dossierId) return
    setChargement(true)
    // La portée pas encore revenue : rien ne se lit, le chargement reste (l'effet repart à son retour).
    if (portee.etat === 'en_cours') return
    const filtre = filtreDeSesDepots(moi)
    if (portee.etat === 'illisible' || (portee.etat === 'ses_depots' && filtre === null)) {
      setPorteeIllisible(portee.etat === 'illisible' ? portee.motif : 'la session ne se lit pas')
      setChargement(false)
      return
    }
    setPorteeIllisible(null)
    if (portee.etat === 'ses_depots' && filtre !== null) {
      // « Tes dépôts » : les pièces dont l'accès est l'auteur, les documents qu'il a déposés — ce que B6c lui laisse, lu en
      // entier ; rien de ce qu'il ne lira plus (la couverture, les cotisations, les exercices clos ne servent qu'au reste à envoyer).
      const [{ data: dossierData }, lecturePieces, lectureDocuments] = await Promise.all([
        supabase.from('dossiers').select('*').eq('id', dossierId).maybeSingle(),
        lireTout<Piece>((debut, fin) =>
          supabase.from('pieces').select('*', { count: 'exact' })
            .eq('dossier_id', dossierId).eq(filtre.pieces[0], filtre.pieces[1])
            .order('created_at', { ascending: false }).order('id').range(debut, fin),
        ),
        lireTout<DocumentDivers>((debut, fin) =>
          supabase.from('documents_divers').select('*', { count: 'exact' })
            .eq('dossier_id', dossierId).eq(filtre.documents[0], filtre.documents[1])
            .order('created_at', { ascending: false }).order('id').range(debut, fin),
        ),
      ])
      if (!courante()) return
      setDossier(dossierData ?? null)
      setPieces(lecturePieces.lignes)
      setDocuments(lectureDocuments.lignes)
      setLignes([])
      setCotisations([])
      setLectureIncomplete([lecturePieces, lectureDocuments].find((l) => !l.complete)?.motif ?? null)
      setListesEntieres({ pieces: lecturePieces.complete, documents: lectureDocuments.complete, couverture: false, cotisations: false })
      setAnneesCloturees([])
      setClotureInconnue(null)
      setChargement(false)
      return
    }
    const [{ data: dossierData }, lecturePieces, lectureDocuments, lectureLignes, lectureCotisations, clotures] =
      await Promise.all([
        supabase.from('dossiers').select('*').eq('id', dossierId).maybeSingle(),
        // Lues par tranches (voir lib/lectureComplete.ts) : ces deux collections portent les
        // tuiles chiffrées et l'anneau « ce qu'il reste à envoyer », qui doivent dire la même chose
        // que ClientUpload et que la Checklist du cabinet au même moment.
        lireTout<Piece>((debut, fin) =>
          supabase.from('pieces').select('*', { count: 'exact' })
            .eq('dossier_id', dossierId).order('created_at', { ascending: false }).order('id').range(debut, fin),
        ),
        lireTout<DocumentDivers>((debut, fin) =>
          supabase.from('documents_divers').select('*', { count: 'exact' })
            .eq('dossier_id', dossierId).order('created_at', { ascending: false }).order('id').range(debut, fin),
        ),
        COUVERTURE_EXPORTEE
          ? lireLaCouverture(supabase.rpc('couverture_du_releve', { p_dossier_id: dossierId }))
          : lireTout<LigneBancaire>((debut, fin) =>
            supabase.from('lignes_bancaires').select('*', { count: 'exact' })
              .eq('dossier_id', dossierId).order('id').range(debut, fin),
          ),
        lireTout<CotisationDeclaree>((debut, fin) =>
          supabase.from('cotisations_declarees').select('*', { count: 'exact' })
            .eq('dossier_id', dossierId).order('id').range(debut, fin),
        ),
        lireAnneesCloturees(dossierId),
      ])
    if (!courante()) return
    setDossier(dossierData ?? null)
    setPieces(lecturePieces.lignes)
    setDocuments(lectureDocuments.lignes)
    setLignes(lectureLignes.lignes)
    // Les QUATRE collections de « ce qu'il reste à envoyer », pas seulement deux : les documents et
    // les cotisations comptent autant que les pièces et les relevés. Tronquée, l'une d'elles fait
    // réclamer un document déjà envoyé — c'est exactement ce que le bandeau ci-dessous annonce.
    setLectureIncomplete(
      [lecturePieces, lectureDocuments, lectureLignes, lectureCotisations]
        .find((l) => !l.complete)?.motif ?? null,
    )
    setCotisations(lectureCotisations.lignes)
    setListesEntieres({
      pieces: lecturePieces.complete, documents: lectureDocuments.complete,
      couverture: lectureLignes.complete, cotisations: lectureCotisations.complete,
    })
    setAnneesCloturees(clotures.annees)
    setClotureInconnue(clotures.erreur)
    setChargement(false)
  }

  useEffect(() => { load() }, [dossierId, portee.etat, moi])

  function masquerOnboarding() {
    try {
      localStorage.setItem(CLE_ONBOARDING_VU, '1')
    } catch {
      // Non retenu : l'aide reviendra au prochain chargement.
    }
    setOnboardingVu(true)
  }

  // Prise de photo directement depuis l'accueil — même pipeline que "Déposer des fichiers" (Mes
  // pièces) via deposerFichier (lib/depot.ts) : hash anti-doublon, upload, extraction automatique,
  // classement Pièces/Documents. Une fois traité, on renvoie vers "Mes pièces" pour que le client
  // voie tout de suite que sa photo est bien arrivée et où elle a été rangée.
  async function handleCapture(fileList: FileList | null) {
    if (!fileList || fileList.length === 0 || !dossierId) return
    // Posé avant le `try` : dedans, le `return` du deuxième envoi sortirait par le `finally` et relâcherait le verrou du
    // premier, encore en cours.
    if (captureEnCours.current) return
    captureEnCours.current = true
    const file = fileList[0]
    setCapturing(true)
    setCaptureError(null)
    try {
      // Un seul fichier par prise de photo : rien à dédoublonner au sein du lot ; deux envois du même rendu, c'est le
      // verrou qui les arrête, la base ne le pouvant pas.
      const resultat = await deposerFichier(dossierId, file, new Set())
      // La société a changé pendant l'envoi : rien ne se dit ni ne se suit ici (la photo est partie dans celle d'avant).
      if (societeAffichee.current !== dossierId) return
      if (resultat.statut === 'erreur') {
        // Un refus qui finit déjà sa phrase ne reçoit pas un second point (`finDePhrase`, relecture du 12/12/2026).
        setCaptureError(`${file.name} : ${finDePhrase(resultat.message)}`)
        return
      }
      if (resultat.statut === 'doublon') {
        setCaptureError(`${file.name} : déjà déposé, pas réenvoyé.`)
        return
      }
      // On emporte la ligne qui vient d'être créée : « Mes pièces » ouvre alors la zone de précision
      // sur ce dépôt-là. C'est le seul moment où le client sait encore pourquoi il a photographié ce
      // reçu — deux mois plus tard, personne au cabinet ne pourra le reconstituer.
      // Une photo HEIC convertie en JPEG avant l'envoi (lib/pieceADeposer.ts) : « Mes pièces » le dit, son nom d'origine.
      navigate('/mes-pieces', { state: { preciser: resultat.cible, ...(resultat.convertie === undefined ? {} : { convertie: resultat.convertie }) } })
    } finally {
      captureEnCours.current = false
      setCapturing(false)
    }
  }

  if (!dossierId) {
    return <p className="muted">Aucun dossier ne t’est encore rattaché — contacte ton cabinet comptable.</p>
  }

  // Juste le prénom si on a un nom complet ("Marie Dupont" → "Marie") — plus chaleureux qu'un nom
  // entier ou qu'un générique "Bonjour" sans rien, mais on ne connaît que ce que le cabinet a saisi ; une civilité ou un
  // titre en tête (« Dr Martin ») laisse « Bonjour » seul (lib/salutationDuClient.ts).
  const salutation = salutationDuClient(dossier?.contact_nom)
  const aujourdhui = jourEnLettresAParis(new Date())

  const depots: Depot[] = [
    ...pieces.map((p): Depot => ({
      id: `piece-${p.id}`,
      nomFichier: p.nom_fichier,
      createdAt: p.created_at,
      label: p.statut === 'validee' ? 'Pièce traitée' : 'Pièce en cours de vérification',
      fichier: fichierDeLaPiece(p),
    })),
    ...documents.map((d): Depot => ({
      id: `doc-${d.id}`, nomFichier: d.nom_fichier, createdAt: d.created_at, label: LABEL_CATEGORIE[d.categorie],
      fichier: fichierDuDocument(d),
    })),
  ].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))

  // Lus au même instant et à chaque rendu (voir anneeEtMoisEcoules) — l'année était figée au
  // chargement du module pendant que le compte de mois, lui, se recalculait.
  const { annee: ANNEE_COURANTE, moisEcoules } = anneeEtMoisEcoules()

  const depotsAnnee = depots.filter((d) => anneeLocaleDe(d.createdAt) === ANNEE_COURANTE)
  const tendanceDepots = comptesParMois(depots.map((d) => d.createdAt), NB_MOIS_TENDANCE)
  const moisCourant = tendanceDepots[tendanceDepots.length - 1] ?? 0
  const moisPrecedent = tendanceDepots[tendanceDepots.length - 2] ?? 0
  const deltaMois = moisCourant - moisPrecedent

  // "En cours de vérification" : côté cabinet ce sont les pièces à valider. Formulé du point de vue du
  // client, à qui on ne demande rien pour celles-ci — c'est au comptable de jouer.
  const enVerification = pieces.filter((p) => p.statut === 'a_valider').length
  const cotisationsAnnee = cotisations.filter((c) => anneeDe(c.echeance) === ANNEE_COURANTE)

  // Mêmes signaux que la Checklist du cabinet et que "Mes pièces", pour que les trois écrans disent la
  // même chose. Le compte exclut le mois en cours : inutile de réclamer un relevé pour un mois qui
  // n'est pas fini. Année et compte viennent du MÊME instant (voir anneeEtMoisEcoules) — appariés
  // depuis deux instants différents, cet écran annonçait « rien à envoyer » sur l'année révolue.
  // L'ARITHMÉTIQUE D'EXERCICE VIT DANS `lib/resteAEnvoyer.ts`, partagée avec « Mes pièces » et la
  // Checklist du cabinet. Elle était écrite trois fois, et c'est ICI qu'elle a coûté le plus cher :
  // au passage d'une année, cet écran annonçait « Relevés bancaires 2026 » avec RIEN à envoyer.
  // La première année tenue (NEUF3-Q3 (A), NEUF3Q3-Q1 (A)) : celle du dossier AFFICHÉ, lue sous le drapeau comme au cabinet. La ligne
  // gardée n'est reprise que si elle est celle de la société affichée (un client à plusieurs sociétés ne reçoit jamais l'année d'une
  // autre), sinon — ou colonne absente, lecture ratée — nulle : l'exercice précédent se réclame comme hier.
  const premiereAnneeTenue = PREMIERE_ANNEE_TENUE_PREVUE && dossier?.id === dossierId ? premiereAnneeTenueDe(dossier) : null
  const exercices = exercicesAReclamer(ANNEE_COURANTE, moisEcoules, anneesCloturees, premiereAnneeTenue)
  const exerciceCourant = exercices[exercices.length - 1]
  const moisManquants = moisManquantsDe(exerciceCourant, lignes)
  // Reçus PARMI les mois révolus : « mois présents » laissait un relevé daté d'un mois à venir
  // gonfler le numérateur, d'où le Math.min qui vivait sur la tuile.
  const moisRecus = exerciceCourant.moisAttendus.length - moisManquants.length
  // Les mois attendus de l'année, jamais les mois écoulés : une tenue qui commence plus tard n'en attend aucun (CABNEUF-Q5), et la tuile
  // ne dit pas « tous reçus » d'une année que le cabinet ne tient pas.
  const moisAttendus = exerciceCourant.moisAttendus.length
  // Les appels de l'année en cours ne se réclament qu'après son premier mois (JANV-Q4) : en janvier, la tuile ne dit pas « aucun
  // appel reçu » en alerte, comme celle des relevés dit « rien à envoyer encore ». Un appel déjà reçu se compte quand même.
  const appelsReclames = piecesEtAppelsReclames(exerciceCourant)

  // Les points et leur lecture : `lib/resteAEnvoyer.ts`, partagé avec « Mes pièces » (PRAT-Q2 (A), 02/12/2026). Un point dont la liste
  // n'est pas lue en entier ne compte pas dans l'anneau et n'offre pas « Envoyer ».
  const aEnvoyer = pointsAEnvoyer({
    exercices, anneeEnCours: ANNEE_COURANTE, lignes, cotisations, depots,
    entieres: { releves: listesEntieres.couverture, cotisations: listesEntieres.cotisations, depots: listesEntieres.pieces && listesEntieres.documents },
  })
  const { lus: nbLus, recus: nbEnvoye, manquants: nbManquant, illisibles: nbIllisibles } = comptesDesPoints(aEnvoyer)
  // Rien à compter parce que l'année n'attend encore rien (janvier, l'exercice précédent clos) : la phrase à la place de l'anneau.
  const rienEncore = rienAEnvoyerEncore(aEnvoyer, ANNEE_COURANTE)
  const sousTitreDuReste = nbIllisibles > 0
    ? nbManquant > 0
      ? `${nbManquant} ${accordeAuNombre(nbManquant, 'point', 'points')} en attente de ta part ; d’autres n’ont pas pu être lus, recharge la page`
      : 'Certains points n’ont pas pu être lus : recharge la page.'
    : nbManquant === 0 ? 'Ton dossier est à jour, rien à faire.' : `${nbManquant} ${accordeAuNombre(nbManquant, 'point', 'points')} en attente de ta part`
  // Ce que chaque tuile compte, lu en entier ou non (voir `listesEntieres`) : sinon « — » et « lecture incomplète ».
  const depotsEntiers = listesEntieres.pieces && listesEntieres.documents
  const LU_EN_PARTIE = 'lecture incomplète, recharge la page'

  // Le nombre de tuiles du squelette : celles que les cases et les modules ouvrent, avec celles de « Dossier » (la portée n'est pas lue),
  // car c'est l'accès de la plupart des clients ; la grille réelle prend le relais à la même hauteur ou presque.
  const nbTuilesPrevues = 2 + [
    ventesOuvertes, banqueOuverte, tresorerieOuverte, caisseOuverte, documentsOuverts, lettresOuvertes,
    routeDuClientOuverte('/mes-demandes', ouverts) && mesDemandesOuvertes(DOCUMENTS_ET_DEMANDES_PREVUS), achatsOuverts, notesDeFraisOuvertes,
    comptesOuverts, analyseOuverte, true, true,
    simulationOuverteIci,
  ].filter(Boolean).length

  return (
    <>
      <BandeauLecturePartielle
        quoi="Tes envois"
        accord="lus"
        motif={lectureIncomplete}
        technique={false}
        consequence="Recharge la page : cette liste peut te demander un document que tu as déjà envoyé."
      />

      <section className="client-hero">
        <span className="client-hero-date">{aujourdhui}</span>
        <h1>{salutation}</h1>
        <p className="client-hero-sous">{dossier ? `Ton espace pour ${dossier.nom}` : 'Ton espace'} — dépose, on s’occupe du reste.</p>
      </section>

      {/* Le solde du compte et sa courbe, juste sous la salutation (demandes du cabinet du 16/11/2026) : sous la même garde que
          l'entrée « Ma banque », sa propre lecture, clée par société ; sans « Banque », pas de carte du tout. Dans sa propre
          grille : elle n'attend pas le chargement des autres cartes. */}
      {banqueOuverte && (
        <div className="bento">
          <SoldeAccueil key={dossierId} dossierId={dossierId} premiereAnneeTenue={premiereAnneeTenue} />
        </div>
      )}

      {/* Les tuiles : leur squelette tant que la portée de l'accès n'est pas lue (les tuiles de « Dossier » s'ajoutent alors au milieu de la
          grille) ; la consigne, l'aide du premier passage et ce qui se lit à part vivent sous elles, à leur place dès le premier rendu. */}
      {!porteeLue ? (
        <div className="tuiles" aria-busy="true" aria-label="Chargement">
          {Array.from({ length: nbTuilesPrevues }, (_, k) => <div key={k} className="skeleton skeleton-tuile" />)}
        </div>
      ) : (
      <div className="tuiles">
        <label className={`tuile tuile-principale${capturing ? ' tuile-desactivee' : ''}`}>
          <span className="tuile-icone"><IconCamera width={24} height={24} /></span>
          <span className="tuile-libelle">{capturing ? 'Analyse en cours…' : 'Prendre une photo'}</span>
          <span className="tuile-desc">{typo('Une facture, un reçu : photographie-le, ton cabinet le reçoit aussitôt.')}</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="champ-de-fichier-masque"
            disabled={capturing}
            onChange={(e) => { handleCapture(e.target.files); e.target.value = '' }}
          />
        </label>
        <Link to="/mes-pieces" className="tuile">
          <span className="tuile-icone"><IconDocuments width={24} height={24} /></span>
          <span className="tuile-libelle">Mes pièces</span>
          <span className="tuile-desc">{dossierEntier
            ? 'Dépose des fichiers et vois ce qu’il manque encore à ton dossier.'
            : 'Dépose des fichiers et retrouve ceux que tu as envoyés.'}</span>
        </Link>
        {ventesOuvertes && (
          <Link to="/mes-ventes" className="tuile">
            <span className="tuile-icone"><IconFactures width={24} height={24} /></span>
            <span className="tuile-libelle">Mes ventes</span>
            <span className="tuile-desc">Tes factures et tes devis, ce que tes clients t’ont réglé.</span>
          </Link>
        )}
        {banqueOuverte && (
          <Link to="/ma-banque" className="tuile">
            <span className="tuile-icone"><IconBanque width={24} height={24} /></span>
            <span className="tuile-libelle">Ma banque</span>
            <span className="tuile-desc">Tes mouvements, et la pièce que ton cabinet attend pour chacun.</span>
          </Link>
        )}
        {tresorerieOuverte && (
          <Link to="/ma-tresorerie" className="tuile">
            <span className="tuile-icone"><IconTresorerie width={24} height={24} /></span>
            <span className="tuile-libelle">Ma trésorerie</span>
            <span className="tuile-desc">Ce que ton compte devrait devenir sur les 90 jours qui viennent.</span>
          </Link>
        )}
        {caisseOuverte && (
          <Link to="/ma-caisse" className="tuile">
            <span className="tuile-icone"><IconCaisse width={24} height={24} /></span>
            <span className="tuile-libelle">Ma caisse</span>
            <span className="tuile-desc">Tes recettes en espèces, jour par jour, et ce qu’il reste dans ta caisse.</span>
          </Link>
        )}
        {documentsOuverts && (
          <Link to="/mes-documents" className="tuile">
            <span className="tuile-icone"><IconDocuments width={24} height={24} /></span>
            <span className="tuile-libelle">Mes documents</span>
            <span className="tuile-desc">{typo('Les documents que ton cabinet met à ta disposition : liasse, comptes, attestations.')}</span>
          </Link>
        )}
        {lettresOuvertes && (
          <Link to="/mes-lettres-de-mission" className="tuile">
            <span className="tuile-icone"><IconDocuments width={24} height={24} /></span>
            <span className="tuile-libelle">Mes lettres de mission</span>
            <span className="tuile-desc">Ce que ton cabinet fait pour toi, et à quelles conditions.</span>
          </Link>
        )}
        {demandesOuvertes && (
          <Link to="/mes-demandes" className="tuile">
            <span className="tuile-icone"><IconChecklist width={24} height={24} /></span>
            <span className="tuile-libelle">Mes demandes</span>
            <span className="tuile-desc">Ce que ton cabinet attend de toi, et tes réponses.</span>
          </Link>
        )}
        {achatsOuverts && (
          <Link to="/mes-achats" className="tuile">
            <span className="tuile-icone"><IconVirements width={24} height={24} /></span>
            <span className="tuile-libelle">Mes achats</span>
            <span className="tuile-desc">Tes factures d’achat, leur échéance, et les paiements que tu déclares.</span>
          </Link>
        )}
        {notesDeFraisOuvertes && (
          <Link to="/mes-notes-de-frais" className="tuile">
            <span className="tuile-icone"><IconEcritures width={24} height={24} /></span>
            <span className="tuile-libelle">Mes notes de frais</span>
            <span className="tuile-desc">Les dépenses que tu as avancées pour ton activité, à faire rembourser.</span>
          </Link>
        )}
        {comptesOuverts && (
          <Link to="/mes-comptes" className="tuile">
            <span className="tuile-icone"><IconBilan width={24} height={24} /></span>
            <span className="tuile-libelle">Mes comptes</span>
            <span className="tuile-desc">La situation que ton cabinet a publiée pour toi.</span>
          </Link>
        )}
        {analyseOuverte && (
          <Link to="/mon-analyse" className="tuile">
            <span className="tuile-icone"><IconStatistiques width={24} height={24} /></span>
            <span className="tuile-libelle">Mon analyse</span>
            <span className="tuile-desc">Tes indicateurs, et ce qui a bougé dans ton espace.</span>
          </Link>
        )}
        {/* « Mon échéancier » et « Mes informations » : à l'accès qui lit le dossier entier (B6b, seconde partie). */}
        {dossierEntier && (
          <Link to="/mon-echeancier" className="tuile">
            <span className="tuile-icone"><IconEcheancier width={24} height={24} /></span>
            <span className="tuile-libelle">Mon échéancier</span>
            <span className="tuile-desc">Ce que tu vas devoir déclarer ou payer dans l’année qui vient, et quand.</span>
          </Link>
        )}
        {dossierEntier && (
          <Link to="/mes-informations" className="tuile">
            <span className="tuile-icone"><IconInformations width={24} height={24} /></span>
            <span className="tuile-libelle">Mes informations</span>
            <span className="tuile-desc">Véhicule, titres-restaurant, chèques-vacances… à renseigner une fois.</span>
          </Link>
        )}
        {/* SIM-Q1 (A) : sans « Banque », la tuile s'efface comme l'entrée du menu ; la route garde son explication. */}
        {simulationOuverteIci && (
          <Link to="/ma-simulation" className="tuile">
            <span className="tuile-icone"><IconEstimation width={24} height={24} /></span>
            <span className="tuile-libelle">Ma simulation</span>
            <span className="tuile-desc">Une estimation de tes charges sociales à partir de tes chiffres.</span>
          </Link>
        )}
      </div>
      )}
      {/* DEPOT-PAGES-Q1 : la photo ne prend qu'une page ; une facture de plusieurs pages s'envoie en un seul PDF, depuis « Mes pièces »
          (lib/consigneDesPages.ts). Hors de la tuile : sur téléphone, sa description se cache (index.css, `.tuile-desc`). */}
      <p className="muted" role="note" data-testid="consigne-des-pages" style={{ marginTop: -10, marginBottom: 20, fontSize: '0.85rem' }}>
        {typo(LIGNE_DES_PAGES_SOUS_LA_PHOTO)}
      </p>

      {captureError && <p className="error-text" style={{ marginBottom: 16 }}>{typo(captureError)}</p>}

      {!onboardingVu && (
        <div className="widget">
          <header className="widget-entete">
            <div>
              <h3 className="widget-titre">Comment ça marche</h3>
              <p className="widget-sous-titre">Trois étapes, rien à trier de ton côté.</p>
            </div>
            <div className="widget-action">
              <button type="button" className="btn btn-outline btn-sm" onClick={masquerOnboarding}>Compris</button>
            </div>
          </header>
          <div className="widget-corps">
            <div className="etapes">
              <div className="etape">
                <span className="etape-num">1</span>
                <div>
                  <div className="etape-titre">Dépose tes fichiers</div>
                  <div className="etape-desc">Factures, reçus, relevés, appels de cotisation — sans trier.</div>
                </div>
              </div>
              <div className="etape">
                <span className="etape-num">2</span>
                <div>
                  <div className="etape-titre">Ton cabinet vérifie</div>
                  <div className="etape-desc">Ton document est lu dès l’envoi ; ton cabinet le vérifie et le classe.</div>
                </div>
              </div>
              {dossierEntier && (
                <div className="etape">
                  <span className="etape-num">3</span>
                  <div>
                    <div className="etape-titre">Suis ce qu’il reste</div>
                    <div className="etape-desc">Le bloc « Ce qu’il reste à envoyer » te dit ce qui manque.</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Ce qui se lit à part et peut n'arriver qu'après coup — la ligne des pièces écartées, l'avis du RIB — est SOUS les tuiles et la
          consigne, devant la seule zone des chiffres : une insertion n'y pousse que cette zone, jamais ce qui est déjà lu. */}
      {porteeLue && (<>
      {/* Sous les tuiles (20/12/2026 : lue à part, elle n’arrive qu’après coup) : une pièce attendue qui n’est pas arrivée. Rien de plus
          que cette ligne ; « Mes pièces » dit le reste. Drapeau baissé : la lecture reste nulle, donc ni appel ni ligne. */}
      <PiecesJointesEcarteesAccueil lecture={ecartees} />

      {/* Le dernier changement du RIB de ses factures (étape A5b3b), à côté de cette ligne : un RIB proposé depuis un accès de son
          dossier, ou posé, changé, confirmé, retiré par son cabinet, trente jours durant. Muet avant la lecture et sur « aucun
          changement » ; « Ventes » est mené à « Mes ventes », « Banque » seul n'a pas de lien. Rien ne s'écrit d'ici. */}
      {destinataireDuRib !== null && (
        <AvisChangementDeRib espace="client" destinataire={destinataireDuRib} lecture={changementDuRib} className="avis-rib-accueil" />
      )}

      </>)}

      {porteeLue && (<>
      {porteeIllisible !== null && !chargement ? (
        <p className="error-text" role="alert" title={porteeIllisible}>{phraseDeLaPorteeIllisible()}</p>
      ) : chargement ? (
        <div className="bento" aria-busy="true" aria-label="Chargement">
          <div className="skeleton skeleton-kpi span-3" />
          <div className="skeleton skeleton-kpi span-3" />
          <div className="skeleton skeleton-kpi span-3" />
          <div className="skeleton skeleton-kpi span-3" />
          <div className="skeleton skeleton-widget span-7" />
          <div className="skeleton skeleton-widget span-5" />
        </div>
      ) : (
        <div className="bento">
          <div className="span-3">
            <KpiTile
              libelle={`Envoyés en ${ANNEE_COURANTE}`}
              valeur={depotsEntiers ? depotsAnnee.length : '—'}
              detail={depotsEntiers ? 'factures et documents' : LU_EN_PARTIE}
              delta={
                !depotsEntiers
                  ? undefined
                  : deltaMois === 0
                    ? { texte: 'comme le mois dernier' }
                    : { texte: `${deltaMois > 0 ? '+' : ''}${deltaMois} vs mois dernier`, positif: deltaMois > 0 }
              }
              tendance={depotsEntiers ? tendanceDepots : undefined}
              onClick={() => navigate('/mes-pieces')}
            />
          </div>
          <div className="span-3">
            <KpiTile
              libelle="En cours de vérification"
              valeur={listesEntieres.pieces ? enVerification : '—'}
              statut="neutral"
              detail={!listesEntieres.pieces ? LU_EN_PARTIE : enVerification > 0 ? 'ton cabinet s’en occupe' : 'tout est traité'}
              onClick={() => navigate('/mes-pieces')}
            />
          </div>
          {/* Les relevés et les cotisations : l'accès qui lit le dossier entier seul (B6c lui ferme les deux). */}
          {dossierEntier && (<>
          <div className="span-3">
            <KpiTile
              libelle={`Relevés ${ANNEE_COURANTE}`}
              valeur={moisAttendus === 0 || !listesEntieres.couverture ? '—' : <>{moisRecus}<small>/ {moisAttendus}</small></>}
              statut={moisAttendus === 0 || !listesEntieres.couverture ? 'neutral' : moisManquants.length > 0 ? 'warning' : 'ok'}
              detail={moisAttendus === 0 ? 'rien à envoyer encore' : !listesEntieres.couverture ? LU_EN_PARTIE
                : moisManquants.length > 0 ? `${moisManquants.length} mois à envoyer` : 'tous reçus'}
              onClick={() => navigate('/mes-pieces')}
            />
          </div>
          <div className="span-3">
            <KpiTile
              libelle={`Cotisations ${ANNEE_COURANTE}`}
              valeur={listesEntieres.cotisations ? cotisationsAnnee.length : '—'}
              statut={!listesEntieres.cotisations ? 'neutral' : cotisationsAnnee.length > 0 ? 'ok' : appelsReclames ? 'warning' : 'neutral'}
              detail={!listesEntieres.cotisations ? LU_EN_PARTIE : cotisationsAnnee.length > 1 ? 'échéances reçues' : cotisationsAnnee.length === 1 ? 'échéance reçue'
                : appelsReclames ? 'aucun appel reçu' : 'rien à envoyer encore'}
              onClick={() => navigate('/mes-pieces')}
            />
          </div>
          </>)}
          {/* « À encaisser » et « À déclarer » (étape P4b) et l'encart « Facture électronique » (étape A6b2), d'après UNE lecture
              des ventes : seulement si « Mes ventes » est ouvert sur la société affichée. */}
          {ventesOuvertes && (
            <LimiteDuChargement key={`ventes-${dossierId}`}>
              <Suspense fallback={<SqueletteDesVentesDeLAccueil />}>
                <AccueilVentesClient dossierId={dossierId} premiereAnneeTenue={premiereAnneeTenue} />
              </Suspense>
            </LimiteDuChargement>
          )}

          {dossierEntier && (
          <Widget
            className="span-7"
            titre="Ce qu’il reste à envoyer"
            sousTitre={sousTitreDuReste}
            action={nbLus === 0 ? (rienEncore === null ? undefined : <span className="muted">{rienEncore}</span>) : (
              <ProgressRing
                ratio={nbEnvoye / nbLus}
                statut={nbManquant > 0 ? 'warning' : 'ok'}
                taille={56}
                epaisseur={6}
                libelle={`${nbEnvoye} sur ${nbLus} ${forme(nbLus, 'point')} à jour`}
              />
            )}
          >
            <div>
              {aEnvoyer.map((item) => (
                <div key={item.id} className="check-ligne">
                  {/* Lu en partie : une pastille neutre, ni « Reçu » ni « En attente » (PRAT-Q2 (A)) ; rien d'attendu encore, de même
                      (JANV-Q6). */}
                  <span
                    className={`check-dot ${item.pasEncoreAttendu || !item.lu ? 'check-inconnu' : item.ok ? '' : 'check-manque'}`}
                    aria-label={item.pasEncoreAttendu ? 'Rien d’attendu encore' : !item.lu ? 'Lecture incomplète' : item.ok ? 'Reçu' : 'En attente'}
                  />
                  <div className="check-ligne-corps">
                    <div className="check-ligne-libelle">{item.label}</div>
                    <div className="check-ligne-detail">{item.detail}</div>
                  </div>
                  {item.lu && !item.ok && (
                    <Link to="/mes-pieces" className="btn btn-outline btn-sm">Envoyer</Link>
                  )}
                </div>
              ))}
              {reserveCloturesInconnues(clotureInconnue, ANNEE_COURANTE, { technique: false, premiereAnneeTenue }) && (
                <p className="muted" style={{ fontSize: '0.82rem', marginTop: 10 }}>
                  {reserveCloturesInconnues(clotureInconnue, ANNEE_COURANTE, { technique: false, premiereAnneeTenue })}
                </p>
              )}
            </div>
          </Widget>
          )}

          <Widget
            className={dossierEntier ? 'span-5' : 'span-12'}
            titre={dossierEntier ? 'Mes derniers envois' : TITRE_DE_TES_DEPOTS}
            sousTitre={dossierEntier ? PHRASE_DES_DERNIERS_ENVOIS_DU_DOSSIER : typo(PHRASE_DE_TES_DEPOTS)}
            action={<Link to="/mes-pieces" className="btn btn-outline btn-sm">Tout voir</Link>}
            plein
          >
            {depots.length === 0 && !depotsEntiers ? (
              <p className="widget-vide" style={{ padding: '10px 20px 20px' }}>
                Tes envois n’ont pas pu être lus en entier : recharge la page pour les voir.
              </p>
            ) : depots.length === 0 ? (
              <p className="widget-vide" style={{ padding: '10px 20px 20px' }}>
                Rien d’envoyé pour l’instant — commence par une photo d’une facture.
              </p>
            ) : (
              <DerniersEnvoisAccueil envois={depots.slice(0, NB_DERNIERS_DEPOTS)} />
            )}
          </Widget>
          <CarteEtatDuDossier key={`etat-${dossierId}`} dossierId={dossierId} premiereAnneeTenue={premiereAnneeTenue} />

          {/* « Mes prochaines échéances » (ligne 51.5, étape C1) : sa propre lecture, à part de `load`, clée par société ; la
              carte lit elle-même la case « Banque » de la société affichée, pour ses montants seulement. */}
          {dossierEntier && <EcheancierAccueil key={`echeancier-${dossierId}`} dossierId={dossierId} premiereAnneeTenue={premiereAnneeTenue} />}
        </div>
      )}
      </>)}

    </>
  )
}
