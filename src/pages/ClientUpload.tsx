import { Fragment, useDeferredValue, useEffect, useRef, useState, type DragEvent } from 'react'
import { supabase } from '../lib/supabase'
import { Link, useLocation } from 'react-router-dom'
import { ARRIVEE_SUR_L_ASSURANCE_MALADIE, LIEN_DEPUIS_MES_PIECES } from '../lib/assuranceMaladieDansMaBanque'
import { useAuth } from '../context/AuthContext'
import { deposerFichier, JUMEAU_D_UN_FICHIER_EN_VOL } from '../lib/depot'
import { avisDeConversion } from '../lib/conversionHeicRegle'
import { conseilPdfTropLourd, pdfTropLourdPourEtreLu } from '../lib/extraction'
import { avisDeLectureClient, DEPOTS_LUS_A_LA_FOIS, pieceNonLue } from '../lib/lectureDesPieces'
import { creerReservoir } from '../lib/reservoir'
import { anneeEtMoisEcoules, formatDate } from '../lib/format'
import { lireAnneesCloturees } from '../lib/clotureExercice'
import { exercicesAReclamer, pointsAEnvoyer, reserveCloturesInconnues } from '../lib/resteAEnvoyer'
import { lireLaPremiereAnneeTenue, PREMIERE_ANNEE_TENUE_PREVUE } from '../lib/premiereAnneeTenue'
import type { CotisationDeclaree, DocumentDivers, LigneBancaire, Piece, PieceCommentaire } from '../lib/types'
import BarreRecherche from '../components/BarreRecherche'
import { correspondALaRecherche } from '../lib/recherche'
import { EnTeteTriable, SelecteurDeTri } from '../components/EnTeteTriable'
import { trierLignes, type ColonneTriable } from '../lib/triDesTableaux'
import { useTriDuTableau } from '../lib/useTriDuTableau'
import { tranchesDe, useEtatDesTranches } from '../lib/useTranchesDuTableau'
import SuiteDuTableau from '../components/SuiteDuTableau'
import FilCommentaires from '../components/FilCommentaires'
import BandeauLecturePartielle from '../components/BandeauLecturePartielle'
import { chargerCommentaires, cleCible, commentairesParCible } from '../lib/commentaires'
import type { CibleCommentaire } from '../lib/commentaires'
import { lireTout } from '../lib/lectureComplete'
import { COUVERTURE_EXPORTEE, lireLaCouverture, type MoisCouvert } from '../lib/couvertureReleve'
import { poids, TAILLE_MAX_PIECE } from '../lib/bornesStockage'
import { ECARTEES_DU_CLIENT_EXPORTEES } from '../lib/piecesJointesEcarteesClient'
import { useEcarteesDuClient } from '../lib/piecesJointesEcarteesClientLecture'
import {
  ADRESSE_COPIEE, ADRESSE_ILLISIBLE, ceQueAccepteLAdresse, COPIE_REFUSEE, COPIER_L_ADRESSE, ENVOI_PAR_EMAIL, lireLAdresseDeCollecte,
  type LectureAdresseCollecte,
} from '../lib/adresseCollecte'
import { useCopieDuTexte } from '../lib/copieDuTexte'
import PiecesJointesEcarteesClient from './PiecesJointesEcarteesClient'
import { useHonorairesDeposes } from '../lib/depotDesHonorairesLecture'
import { LECTURES_DU_CLIENT_RESSERREES } from '../lib/caseDossier'
import { filtreDeSesDepots, PHRASE_DE_TES_DEPOTS, phraseDeLaPorteeIllisible, TITRE_DE_TES_DEPOTS } from '../lib/lecturesDuClient'
import { usePorteeDesLectures } from '../lib/lecturesDuClientLecture'
import { HONORAIRES_DEPOSES_ILLISIBLES, motDuClientPourLaPiece } from '../lib/depotDesHonorairesVue'
import PaiementParMaCaisse from './PaiementParMaCaisse'
import { useDroitsAffiches } from '../context/OptionsDuCabinetContext'
import { CAISSE_DU_CLIENT_EXPORTEE, maCaisseOuverte, refusDuGesteDeCaisse } from '../lib/caisseClient'
import type { AchatsReglesLus } from '../lib/achatsReglesParLeReleve'
import {
  ESPECES_SUR_UNE_PIECE_REGLEE, especesRefuseesParLeReleve, lireLesReglementsDuReleve, motifDesReglementsDuReleve,
  REGLEMENTS_DU_RELEVE_ILLISIBLES, reglementsDuReleveDeMesPieces, reglementsDuReleveDemandes,
} from '../lib/especesSurUnePieceRegleeParLeReleve'
import { lireLaCaisseDuClient, type LectureDeLaCaisseDuClient } from '../lib/caisseClientLecture'
import { finDePhrase } from '../lib/messageErreur'
import type { SaisieDuReglement } from '../lib/paiementParLaCaisse'
import {
  caisseDeMesPieces, libelleDuGeste, paiementDit, paiementsDeLaPiece, payableParLaCaisse, pieceVueParLeClient, premiereAnneeLue,
} from '../lib/paiementDeMesPieces'
import {
  especesDuClientHorsDesReprisesPrevues, especesRefuseesAvantLeClic, gestesDeLaCaisseOfferts, lireLesPiecesHorsDeLaCaisse,
  piecesHorsDeLaCaisseSelon, type LectureDesPiecesHorsDeLaCaisse,
} from '../lib/especesDuClientHorsDesReprises'
import {
  fichierDeLaPiece, fichierDuDocument, LIBELLE_VOIR, nomAccessibleDuGeste, type FichierDUnEnvoi,
} from '../lib/ouvertureDeMesPieces'
import { useOuvertureDeMesPieces } from '../lib/ouvertureDeMesPiecesGeste'
import { useDerniereLecture } from '../lib/derniereLecture'
import { useJourDeParis } from '../lib/jourDeParis'
import { useConsigneDuBordereau } from '../lib/consigneDuBordereauLecture'
import { refusDUnBordereauAuClient } from '../lib/refusDesBordereaux'
import {
  avisDeLaCoupure, heureDuDepot, nomsDistinctsDuLot, nomsQuiReviennent, succesDuDepot, ZONE_A_LA_SOURIS, ZONE_AU_DOIGT,
} from '../lib/retourDuDepot'
import { typo } from '../lib/typographie'
import { ceQueLaZoneAccepte, LIGNE_DES_PAGES_DANS_MES_PIECES } from '../lib/consigneDesPages'
import { ACCEPTES_PAR_MES_PIECES } from '../lib/releveOfxQifDuPraticien'

const LABEL_CATEGORIE: Record<DocumentDivers['categorie'], string> = {
  releve_bancaire: 'Relevé bancaire',
  cotisation: 'Appel de cotisation',
  attestation: 'Attestation / certificat',
  autre: 'Document',
}

// Une ligne de "Mes dépôts" fusionne pieces (factures/reçus) et documents_divers (relevés, cotisations,
// attestations) — le client dépose un fichier, peu importe où il finit rangé en base ; ce qui compte
// pour lui c'est de voir que chaque envoi est bien arrivé et a été reconnu.
interface Depot {
  id: string
  nomFichier: string
  createdAt: string
  label: string
  traite: boolean
  // Ce sur quoi une précision se rattache. Null tant que le fichier est en cours d'analyse : aucune
  // ligne n'existe encore en base, il n'y a rien à commenter.
  cible: CibleCommentaire | null
  // La pièce elle-même, pour le paiement par la caisse (étape C12b) ; nulle pour un document ou un envoi en cours.
  piece: Piece | null
  // Le fichier que « Voir » ouvre (16/11/2026), désigné par le module pur ; nul quand la ligne n'en désigne aucun dans son
  // dossier — le geste le dit alors sans rien demander au stockage. Sans objet tant que `cible` est nulle (envoi en cours).
  fichier: FichierDUnEnvoi | null
}

// Les colonnes triables de « Mes dépôts » (16/11/2026) : le statut dans l'ordre du travail — en cours, en attente, traité.
const COLONNES_DES_DEPOTS: ColonneTriable<Depot>[] = [
  { cle: 'fichier', libelle: 'Fichier', type: 'texte', valeur: (d) => d.nomFichier },
  { cle: 'depot', libelle: 'Déposé le', type: 'date', valeur: (d) => d.createdAt },
  {
    cle: 'statut', libelle: 'Statut', type: 'rang', ordre: ['en_cours', 'a_traiter', 'traite'],
    valeur: (d) => d.cible === null ? 'en_cours' : d.traite ? 'traite' : 'a_traiter',
  },
]

export default function ClientUpload() {
  const commencerRelireLaCaisse = useDerniereLecture()
  const { dossierActifId, session } = useAuth()
  // Les cases masquées par leur module (conception 56, OPT3) : le drapeau baissé, les droits d'hier.
  const droits = useDroitsAffiches()
  const dossierId = dossierActifId
  const moi = session?.user.id ?? null
  // B6b, seconde partie (conception 61, § 6.6) : ce que l'accès lit du dossier, la case « Dossier » RELUE. Le drapeau baissé : le
  // dossier entier, sans appel — « Mes pièces » d'hier. Levé et sans la case : « Tes dépôts » seuls ; ni « ce qu'il reste à
  // envoyer », ni la couverture, ni les cotisations, ni les pièces jointes écartées, ni les honoraires déposés, ni l'adresse de
  // collecte (un envoi par e-mail n'a pas d'auteur : il ne le verrait pas, B6-Q5 (A)) — ce que B6c lui ferme, et qu'il croirait
  // vide. Illisible : rien de lu, et c'est dit. Le dépôt, lui, reste offert : il ne dépend pas de la case.
  const portee = usePorteeDesLectures(dossierId, LECTURES_DU_CLIENT_RESSERREES)
  const dossierEntier = portee.etat === 'dossier'
  // La case relue n'a pas répondu (ou la session ne se lit pas) : son motif, à l'infobulle ; rien n'a été lu.
  const [porteeIllisible, setPorteeIllisible] = useState<string | null>(null)
  // BOR6TQ1-Q1 (A) : la consigne du bordereau, une ligne permanente sous la zone de dépôt, sur les seuls dossiers de santé de la
  // société affichée (lib/consigneDuBordereau.ts) ; nulle tant que ce qui la décide n'est pas lu.
  const { ligne: ligneDuBordereau, renvoi: renvoiDuBordereau } = useConsigneDuBordereau(dossierId)
  const [pieces, setPieces] = useState<Piece[]>([])
  const [documents, setDocuments] = useState<DocumentDivers[]>([])
  // Les mois où le relevé porte un mouvement : l'accueil les lit de la même façon (voir ClientHome) — par
  // `couverture_du_releve` depuis l'étape P7, les mouvements eux-mêmes n'étant plus lus qu'avec la case « Banque ».
  const [lignes, setLignes] = useState<MoisCouvert[]>([])
  const [cotisations, setCotisations] = useState<CotisationDeclaree[]>([])
  // Vrai tant que la PREMIÈRE lecture n'est pas revenue. Avant elle les listes sont vides faute d'avoir été lues, pas
  // faute d'envois : « ce qu'il reste à envoyer » se calculait sur ce vide, réclamait « Relevés bancaires 2026 — Mois
  // manquants : janvier, … » et disait « Aucun dépôt pour l'instant. », puis changeait d'avis. Il ne vaut QUE pour la
  // première lecture : `load()` est rappelé après chaque dépôt, et le remettre à vrai à chaque appel — comme le fait
  // `ClientHome`, qui ne relit pas après une action — ferait disparaître la liste au moment où le client vient d'envoyer.
  const [chargement, setChargement] = useState(true)
  // Non nul quand la liste des envois ou des relevés n'a pas pu être lue en entier. Dit au client,
  // dans sa langue : sans ça l'écran pourrait lui réclamer un document qu'il a déjà envoyé.
  const [lectureIncomplete, setLectureIncomplete] = useState<string | null>(null)
  // À part, et plus étroit : ce qui fait la liste « Mes dépôts » (pièces et documents). Vide faute de
  // lecture, elle ne peut pas dire « aucun dépôt » — le client croirait ses envois perdus. Une lecture
  // ratée des relevés, elle, laisse cette phrase vraie.
  const [depotsIncomplets, setDepotsIncomplets] = useState(false)
  // Chaque liste de « ce qu'il reste à envoyer » lue en entier, ou non (PRAT-Q2 (A)) : un point dont la liste ne l'est pas ne dit rien.
  const [listesEntieres, setListesEntieres] = useState({ releves: false, cotisations: false, depots: false })
  // À part de `lectureIncomplete` : un fil de précisions tronqué n'a pas la même conséquence qu'une
  // liste d'envois tronquée, et le bandeau ne sert qu'à dire CE QUI est devenu faux.
  const [precisionsIncompletes, setPrecisionsIncompletes] = useState<string | null>(null)
  // Fichiers en cours d'envoi/analyse — état purement local (pas encore une ligne en base) : le temps
  // que Textract réponde (jusqu'à 50s sur un document multi-pages), aucune ligne n'existe encore, donc
  // rien à corriger après coup. Voir handleFiles.
  // `enAttente` : le fichier attend sa place dans le réservoir des lectures (trois à la fois, voir handleFiles).
  const [enCours, setEnCours] = useState<{ id: string; nomFichier: string; enAttente: boolean }[]>([])
  // Le réservoir des dépôts de l'écran : trois lectures à la fois, partagé entre les lots (relecture du 04/11/2026, D6).
  const lectures = useRef(creerReservoir(DEPOTS_LUS_A_LA_FOIS))
  // Les fichiers du dernier lot déposés sans que la lecture ait rendu leur date ou leur montant (D5) : dit au praticien,
  // au lieu d'un dépôt muet.
  const [avisDeLecture, setAvisDeLecture] = useState<string | null>(null)
  // Ce que l'accueil transmet après une photo prise : la pièce à préciser, et le nom d'origine d'une photo HEIC convertie.
  const etatDepuisAccueil = useLocation().state as { preciser?: CibleCommentaire; convertie?: unknown } | null
  // Les photos HEIC converties en JPEG avant l'envoi (drapeau `CONVERSION_HEIC_PREVUE`, lib/pieceADeposer.ts) : leurs noms d'origine.
  const [avisDeConversionDuLot, setAvisDeConversionDuLot] = useState<string | null>(() =>
    (typeof etatDepuisAccueil?.convertie === 'string' ? avisDeConversion([etatDepuisAccueil.convertie]) : null))
  // Les empreintes des fichiers EN VOL, de tous les lots de l'écran (lib/depot.ts) : un `useRef`, car deux lots lancés
  // coup sur coup — le même fichier glissé puis choisi, deux gestes avant la fin du premier — se croisent avant que
  // l'écran ait pu se redessiner. Un Set neuf par lot les laissait passer tous deux le contrôle anti-doublon en base avant
  // que l'un ait écrit sa ligne. Le dépôt y réserve l'empreinte avant toute attente et la libère à sa fin, réussi ou non.
  const empreintesEnVol = useRef(new Set<string>())
  // LE BILAN DES LOTS EN VOL (relecture adverse du dépôt du praticien, 12/12/2026) : chaque lot disait SON bilan à sa fin, en
  // remplaçant celui d'avant — deux lots qui se chevauchent (une photo prise pendant qu'un lot se lit encore, chaque photo
  // faisant son lot) perdaient ainsi le succès ou la lecture non aboutie du premier fini sous le bilan du second. Les lots en
  // vol cumulent donc un même bilan, que chacun dit en entier à sa fin ; il repart vierge au premier lot qui part quand plus
  // rien n'est en vol. Un `useRef` : deux lots lancés dans le même instant se croisent avant tout rendu.
  const bilanDesLots = useRef({ enVol: 0, erreurs: [] as string[], envoyes: 0, nonAboutis: [] as string[], convertis: [] as string[], total: 0, coupure: false })
  const [dragOver, setDragOver] = useState(false)
  const [recherche, setRecherche] = useState('')
  // LA RECHERCHE DIFFÉRÉE (28/11/2026, outils/captures/charge.mjs) : le champ suit la frappe, la liste la suit dans un rendu que
  // React peut interrompre. Elle ne filtre toujours que l'AFFICHAGE.
  const rechercheDifferee = useDeferredValue(recherche)
  const [error, setError] = useState<string | null>(null)
  // Le succès d'un lot, dit au même endroit que son refus (lib/retourDuDepot.ts) : seuls les fichiers dont la ligne est revenue
  // de la base s'y comptent ; un lot mêlé dit les deux lignes.
  const [succes, setSucces] = useState<string | null>(null)
  // Relecture du parcours du praticien à 390 px (04/12/2026) : après « Prendre une photo », le refus ou l'avis de lecture
  // s'écrivait sous la zone de dépôt, hors de l'écran du téléphone, et le praticien ne voyait rien venir. Le message qui
  // paraît se ramène à la vue ; `?.` : jsdom ne connaît pas `scrollIntoView`.
  const retourDuDepot = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (error !== null || avisDeLecture !== null || succes !== null) retourDuDepot.current?.scrollIntoView?.({ block: 'nearest' })
  }, [error, avisDeLecture, succes])
  // Les précisions du dossier, chargées en une fois. Une requête par ligne de la liste en produirait
  // autant que de dépôts, pour un écran que le client ouvre sur son téléphone.
  const [commentaires, setCommentaires] = useState<PieceCommentaire[]>([])
  // Exercices que le cabinet a marqués clos : c'est ce qui arrête la réclamation de l'exercice
  // précédent. Une lecture refusée laisse la liste VIDE, donc on continue de réclamer — jamais
  // l'inverse, qui ferait cesser de demander sur une panne (voir lib/resteAEnvoyer.ts).
  const [anneesCloturees, setAnneesCloturees] = useState<number[]>([])
  const [clotureInconnue, setClotureInconnue] = useState<string | null>(null)
  // Le dépôt dont la zone de précision est ouverte. Amorcé par la photo prise depuis l'accueil, qui
  // navigue ici en désignant la ligne qu'elle vient de créer (voir ClientHome).
  const cibleDepuisAccueil = etatDepuisAccueil?.preciser
  const [filOuvert, setFilOuvert] = useState<string | null>(
    cibleDepuisAccueil ? cleCible(cibleDepuisAccueil) : null,
  )
  // Les pièces jointes que la réception par e-mail n'a pas déposées (ligne 22.9), lues À PART de « ce qu'il reste à
  // envoyer » : leur lecture ratée ne rend aucune autre liste fausse, et elle a son propre bandeau. La lecture est celle de
  // l'accueil, écrite une fois (lib/piecesJointesEcarteesClientLecture.ts, ligne 22.94) : gardée avec la société, annulée à
  // son changement, nulle tant qu'elle n'est pas revenue ; rien ne se lit tant que la fonction n'est pas en base.
  const ecartees = useEcarteesDuClient(dossierEntier ? dossierId : null)
  // Le tri choisi d'un toucher sur un en-tête (16/11/2026) : l'affichage seul, remis à l'ordre d'origine au changement de dossier.
  const { tri, trierPar, choisirTri } = useTriDuTableau(dossierId)
  // Les pièces que le cabinet a déposées pour ses honoraires (ligne 47, LM8), derrière `DEPOT_DES_HONORAIRES_PREVU` : baissé,
  // rien n'est lu et « Mes pièces » est celle d'hier.
  const honorairesDeposes = useHonorairesDeposes(dossierEntier ? dossierId ?? null : null, 0)
  // « Voir » le fichier d'un envoi (16/11/2026) : le geste de lib/ouvertureDeMesPiecesGeste.ts, sous son propre verrou.
  const ouverture = useOuvertureDeMesPieces()

  // LE PAIEMENT D'UNE PIÈCE PAR LA CAISSE (étape C12b ; CAISSE2-Q4, (A)) : avec la case « Caisse » sur la société affichée
  // (lue à la connexion), la caisse se lit — et la case se RELIT à la base avec elle (lib/caisseClientLecture.ts) — depuis
  // l'année d'avant. Sans la case, rien ne se lit et « Mes pièces » est celle d'hier. Gardée avec la société et l'année lues :
  // une réponse d'une autre société ne s'affiche pas (`caisseDeMesPieces`).
  const caisseOuverte = moi !== null && maCaisseOuverte(CAISSE_DU_CLIENT_EXPORTEE, droits.caisse)
  // « MES PIÈCES » RESTÉE OUVERTE SUIT LE JOUR (JANV-Q10, décision du cabinet du 19/12/2026) : le crochet relit le jour de Paris au
  // retour sur l'onglet, au passage de minuit et à chaque minute (lib/jourDeParis.ts), et ne rend que si le jour a changé ; « ce qu'il
  // reste à envoyer » (`anneeEtMoisEcoules`, la règle de JANV-Q4, la première année tenue) se relit déjà à chaque rendu. La seule
  // relecture en base est celle de la caisse, une fois l'an, quand `anneeEnCours` change (son effet, plus bas) ; les autres listes ne
  // dépendent pas du jour.
  const aujourdhui = useJourDeParis()
  const anneeEnCours = Number(aujourdhui.slice(0, 4))
  const [caisseLue, setCaisseLue] = useState<LectureDeLaCaisseDuClient | null>(null)
  // Les pièces lues EN ENTIER : sans elles, aucun paiement ne s'offre (la base refuserait une pièce qu'elles ne portent pas).
  const [piecesEntieres, setPiecesEntieres] = useState(false)
  // Le paiement ouvert sous une pièce : une seule à la fois.
  const [paiementOuvert, setPaiementOuvert] = useState<string | null>(null)
  // LES PIÈCES QUE LA CAISSE DU CLIENT NE RÈGLE PAS (A8Q5Q3Q2Q2-Q1, lib/especesDuClientHorsDesReprises.ts) : l'original d'une
  // facture reprise, que la base refuse au client sous des mots neutres — le cabinet l'enregistre. Lues avec la caisse, gardées
  // AVEC la société lue, pour le dire avant le clic ; sans elles (pas revenues, ratées), aucun geste ne s'offre. Le drapeau
  // `ESPECES_DU_CLIENT_HORS_DES_REPRISES_PREVUES` baissé, rien ne se lit et « Mes pièces » est celle d'hier.
  const especesHorsDesReprises = especesDuClientHorsDesReprisesPrevues()
  const [horsDeLaCaisseLue, setHorsDeLaCaisseLue] = useState<{ dossierId: string; lecture: LectureDesPiecesHorsDeLaCaisse } | null>(null)
  // Le nom de la fonction écrit en toutes lettres : les gardes de la source (verrousEcritures, ecrituresVerifiees) lisent la
  // porte par son nom ; especesDuClientHorsDesReprises.test.ts le confronte à `FONCTION_DES_PIECES_HORS_DE_LA_CAISSE`.
  const lireHorsDeLaCaisse = (id: string) =>
    lireLesPiecesHorsDeLaCaisse(supabase.rpc('pieces_hors_de_la_caisse_du_client', { p_dossier_id: id }))
  // LES FACTURES D'ACHAT QUE LE RELEVÉ RÈGLE DÉJÀ (COURSES2-Q1, lib/especesSurUnePieceRegleeParLeReleve.ts) : la lecture de « Mes
  // achats », sous ses cases (« Achats » et « Dossier »), pour ne pas proposer de les payer en espèces — payées deux fois sinon.
  // Lue avec la caisse, gardée AVEC la société lue ; sans les cases, rien ne se lit et « Mes pièces » est celle d'hier. La lecture
  // ne rend jamais un avoir d'achat : son paiement en espèces reste offert, et la base le refuse après le clic s'il est réglé.
  const reglementsDemandes = reglementsDuReleveDemandes(caisseOuverte, droits)
  const [reglementsLus, setReglementsLus] = useState<{ dossierId: string; lecture: AchatsReglesLus } | null>(null)
  const lireLesReglements = (id: string) =>
    lireLesReglementsDuReleve(supabase.rpc('achats_regles_par_le_releve', { p_dossier_id: id }))
  useEffect(() => {
    if (!dossierId || !caisseOuverte) return
    let annule = false
    lireLaCaisseDuClient(dossierId, premiereAnneeLue(anneeEnCours), anneeEnCours).then((l) => { if (!annule) setCaisseLue(l) })
    if (especesHorsDesReprises) {
      lireHorsDeLaCaisse(dossierId).then((lecture) => { if (!annule) setHorsDeLaCaisseLue({ dossierId, lecture }) })
    }
    if (reglementsDemandes) {
      lireLesReglements(dossierId).then((lecture) => { if (!annule) setReglementsLus({ dossierId, lecture }) })
    }
    return () => { annule = true }
  }, [dossierId, caisseOuverte, anneeEnCours, especesHorsDesReprises, reglementsDemandes])
  // Rend la caisse relue, ou nulle quand une lecture plus récente l'a devancée.
  async function relireLaCaisse(): Promise<LectureDeLaCaisseDuClient | null> {
    const courante = commencerRelireLaCaisse()
    if (!dossierId) return null
    const [caisseRelue, horsRelue, reglementsRelus] = await Promise.all([
      lireLaCaisseDuClient(dossierId, premiereAnneeLue(anneeEnCours), anneeEnCours),
      especesHorsDesReprises ? lireHorsDeLaCaisse(dossierId) : Promise.resolve(null),
      reglementsDemandes ? lireLesReglements(dossierId) : Promise.resolve(null),
    ])
    if (!courante()) return null
    setCaisseLue(caisseRelue)
    if (horsRelue !== null) setHorsDeLaCaisseLue({ dossierId, lecture: horsRelue })
    if (reglementsRelus !== null) setReglementsLus({ dossierId, lecture: reglementsRelus })
    return caisseRelue
  }
  // LE MESSAGE D'UN GESTE GARDÉ PAR L'ÉCRAN (relecture de « Mes pièces », 12/12/2026) : une connexion coupée rate aussi la relecture
  // qui suit le geste ; la caisse devenue muette démonte le formulaire du paiement, et son message — « ton geste est peut-être
  // enregistré » — partait avec lui. Il remonte ici, gardé avec la société, jusqu'au geste suivant (le schéma de « Ma caisse »).
  const [messageDeLaCaisse, setMessageDeLaCaisse] = useState<{ dossierId: string; texte: string } | null>(null)
  // UN verrou pour tout geste d'écriture sur la caisse (payer, retirer, corriger), de « Mes pièces » entière et non d'un formulaire :
  // celui d'une pièce disparaît quand on en ouvre une autre, et deux paiements partiraient sur une caisse pas encore relue.
  // Posé avant le premier `await`, relâché après la relecture ; l'état n'est que l'affichage (il ne prend effet qu'au rendu
  // suivant), d'où le verrou aussi sur les boutons qui ouvrent ou ferment un formulaire.
  const paiementCaisseEnCours = useRef(false)
  const [paiementCaisseEnVol, setPaiementCaisseEnVol] = useState(false)
  // `appel` rend le refus de la base aux mots du client, ou rien quand elle a écrit ; `surIssue` le dit à l'écran du formulaire
  // AVANT la relecture (même sur un refus : la base a peut-être vu ce que l'écran n'avait pas lu).
  async function agirSurLaCaisse(appel: () => Promise<string | null>, surIssue: (refus: string | null) => string | null) {
    if (paiementCaisseEnCours.current) return
    paiementCaisseEnCours.current = true
    setPaiementCaisseEnVol(true)
    setMessageDeLaCaisse(null)
    try {
      const dit = surIssue(await appel())
      const relue = await relireLaCaisse()
      // La relecture ratée démonte le formulaire : son message d'échec se garde à l'écran.
      if (dit !== null && dossierId && relue !== null && relue.etat === 'echec') setMessageDeLaCaisse({ dossierId, texte: dit })
    } finally {
      paiementCaisseEnCours.current = false
      setPaiementCaisseEnVol(false)
    }
  }
  async function payerParLaCaisse(saisie: SaisieDuReglement, surIssue: (refus: string | null) => string | null) {
    if (!dossierId) return
    await agirSurLaCaisse(async () => {
      const { error } = await supabase.rpc('regler_piece_par_la_caisse', {
        p_dossier_id: dossierId, p_piece_id: saisie.piece_id, p_date: saisie.date, p_montant: saisie.montant,
      })
      return error ? refusDuGesteDeCaisse(error) : null
    }, surIssue)
  }
  async function retirerDeLaCaisse(operationId: string, surIssue: (refus: string | null) => string | null) {
    if (!dossierId) return
    await agirSurLaCaisse(async () => {
      const { error } = await supabase.rpc('retirer_operation_caisse', { p_dossier_id: dossierId, p_operation_id: operationId })
      return error ? refusDuGesteDeCaisse(error) : null
    }, surIssue)
  }
  // La correction d'un paiement (C12B-Q1) : le nouveau jour et les espèces signées, la base retire l'ancien.
  async function corrigerDansLaCaisse(saisie: { operation_id: string; date: string; montant: number }, surIssue: (refus: string | null) => string | null) {
    if (!dossierId) return
    await agirSurLaCaisse(async () => {
      const { error } = await supabase.rpc('remplacer_paiement_par_la_caisse', {
        p_dossier_id: dossierId, p_operation_id: saisie.operation_id, p_date: saisie.date, p_montant: saisie.montant,
      })
      return error ? refusDuGesteDeCaisse(error) : null
    }, surIssue)
  }

  // L'adresse e-mail de collecte du dossier (ligne 22.93), lue À PART : sa lecture ratée ne rend aucune autre liste fausse, et
  // elle ne dit que l'adresse. Gardée AVEC le dossier pour lequel elle a été faite — nulle tant qu'elle n'est pas revenue :
  // avant son retour rien n'est affirmé, et l'adresse d'une société ne s'affiche jamais sous une autre. Une lecture ratée,
  // ou un dossier sans code : pas d'adresse, et la carte retombe sur « la même adresse » — jamais une adresse devinée.
  const [adresseLue, setAdresseLue] = useState<{ dossierId: string; lecture: LectureAdresseCollecte } | null>(null)
  const lectureAdresse = adresseLue !== null && adresseLue.dossierId === dossierId ? adresseLue.lecture : null
  const adresseCollecte = lectureAdresse?.adresse ?? null
  const { copie: adresseCopiee, refusee: copieRefusee, copier: copierAdresse } = useCopieDuTexte(adresseCollecte)

  // La première année tenue du dossier (NEUF3Q3-Q1 (A)), lue À PART — cet écran ne lit pas la ligne du dossier en entier — et SOUS le
  // drapeau : baissé, la colonne n'existe pas, aucune lecture ne la nomme. Gardée AVEC son dossier, comme l'adresse : l'année d'une
  // société ne sert jamais sous une autre. Une lecture ratée la laisse nulle (`lireLaPremiereAnneeTenue`).
  const [anneeTenueLue, setAnneeTenueLue] = useState<{ dossierId: string; annee: number | null } | null>(null)
  useEffect(() => {
    if (!dossierId || !PREMIERE_ANNEE_TENUE_PREVUE) return
    let annule = false
    lireLaPremiereAnneeTenue(supabase.from('dossiers').select('premiere_annee_tenue').eq('id', dossierId).maybeSingle())
      .then((annee) => { if (!annule) setAnneeTenueLue({ dossierId, annee }) })
    return () => { annule = true }
  }, [dossierId])

  // Une lecture plus lente que le changement de société n'écrit pas : le drapeau d'annulation.
  useEffect(() => {
    if (!dossierId) return
    let annule = false
    lireLAdresseDeCollecte(supabase.from('dossiers').select('code_email').eq('id', dossierId).maybeSingle())
      .then((lecture) => { if (!annule) setAdresseLue({ dossierId, lecture }) })
    return () => { annule = true }
  }, [dossierId])

  // UNE LECTURE PLUS LENTE N'ÉCRIT PLUS EN DERNIER (relecture du 04/11/2026, D8) : deux lots finis coup sur coup, ou un
  // lot fini pendant le changement de société, relancent chacun une lecture ; seule la DERNIÈRE lancée écrit. Le numéro
  // se compare avant la première écriture.
  const chargementNo = useRef(0)
  async function load() {
    if (!dossierId) return
    const no = ++chargementNo.current
    // La portée pas encore revenue : rien ne se lit, le chargement reste (l'effet repart à son retour).
    if (portee.etat === 'en_cours') return
    const filtre = filtreDeSesDepots(moi)
    if (portee.etat === 'illisible' || (portee.etat === 'ses_depots' && filtre === null)) {
      setPorteeIllisible(portee.etat === 'illisible' ? portee.motif : 'la session ne se lit pas')
      setDepotsIncomplets(true)
      setPiecesEntieres(false)
      setChargement(false)
      return
    }
    setPorteeIllisible(null)
    if (portee.etat === 'ses_depots' && filtre !== null) {
      // « Tes dépôts » : les pièces dont l'accès est l'auteur, les documents qu'il a déposés, et le fil de leurs précisions — ce
      // que B6c lui laisse, lu en entier ; rien de ce qu'il ne lira plus.
      const [piecesLues, documentsLus, commentairesLus] = await Promise.all([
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
        chargerCommentaires(dossierId),
      ])
      if (no !== chargementNo.current) return
      setPieces(piecesLues.lignes)
      setDocuments(documentsLus.lignes)
      setLignes([])
      setCotisations([])
      setLectureIncomplete([piecesLues, documentsLus].find((l) => !l.complete)?.motif ?? null)
      setDepotsIncomplets(!piecesLues.complete || !documentsLus.complete)
      setListesEntieres({ releves: false, cotisations: false, depots: piecesLues.complete && documentsLus.complete })
      setPiecesEntieres(piecesLues.complete)
      setCommentaires(commentairesLus.commentaires)
      setPrecisionsIncompletes(commentairesLus.motif)
      setAnneesCloturees([])
      setClotureInconnue(null)
      setChargement(false)
      return
    }
    const [lecturePieces, lectureDocuments, lectureLignes, lectureCotisations, commentairesData, clotures] = await Promise.all([
      // Lues par tranches : le plafond de PostgREST ne se signale pas (voir lib/lectureComplete.ts),
      // et c'est sur ces deux collections que repose « ce qu'il reste à envoyer ». Tronquées, elles
      // demanderaient au client des documents qu'il a déjà envoyés.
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
      chargerCommentaires(dossierId),
      lireAnneesCloturees(dossierId),
    ])
    if (no !== chargementNo.current) return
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
    setDepotsIncomplets(!lecturePieces.complete || !lectureDocuments.complete)
    setListesEntieres({
      releves: lectureLignes.complete, cotisations: lectureCotisations.complete,
      depots: lecturePieces.complete && lectureDocuments.complete,
    })
    setPiecesEntieres(lecturePieces.complete)
    setCotisations(lectureCotisations.lignes)
    setCommentaires(commentairesData.commentaires)
    setPrecisionsIncompletes(commentairesData.motif)
    setAnneesCloturees(clotures.annees)
    setClotureInconnue(clotures.erreur)
    // En dernier, après toutes les listes : le rendu qui lève le drapeau les trouve toutes en place.
    setChargement(false)
  }

  useEffect(() => { load() }, [dossierId, portee.etat, moi])

  // Chaque fichier suit son propre chemin — hash-check anti-doublon, upload storage, extraction automatique, classement
  // Pièces/Documents — via deposerFichier (lib/depot.ts), partagé avec la prise de photo directe sur l'accueil
  // (ClientHome). Ici on ajoute le suivi local (« En attente… », puis « Analyse en cours… »), l'agrégation des erreurs et
  // ce que la lecture n'a pas rendu.
  //
  // TROIS À LA FOIS, JAMAIS LE LOT ENTIER (relecture du 04/11/2026, D6 ; PIECES-Q4, sur la recommandation) : un
  // `Promise.all` lançait autant de lectures que de fichiers — quarante photos, quarante appels à Textract et au modèle au
  // même instant, au-delà de leurs quotas, et des pièces arrivées sans montant. Le réservoir (`lectures`) est celui de
  // l'écran, partagé entre les lots comme les empreintes en vol.
  //
  // UN SEUL RECHARGEMENT, À LA FIN DU LOT (D8) : chaque fichier relançait la lecture des quatre listes, N lectures
  // parallèles que rien n'ordonnait.
  async function handleFiles(fileList: FileList | File[]) {
    let files = Array.from(fileList)
    if (files.length === 0 || !dossierId) return
    // UN PDF DE PLUS DE 10 MO SE DIT AVANT L'ENVOI (D5) : la lecture le refuse, et il arrivait sans date ni montant comme
    // un dépôt réussi. Le praticien choisit : le déposer quand même (le cabinet le complétera), ou le garder pour le scinder.
    // Au-delà de la borne du seau (20 Mo), le dépôt le refuse de lui-même, et le dit : rien à demander.
    const tropLourds = files.filter((f) => pdfTropLourdPourEtreLu(f) && f.size <= TAILLE_MAX_PIECE)
    if (tropLourds.length > 0 && !window.confirm(
      `${tropLourds.map(conseilPdfTropLourd).join('\n\n')}\n\nLe déposer quand même ? OK : le déposer tel quel. Annuler : le garder pour le scinder avant de le déposer.`,
    )) {
      files = files.filter((f) => !tropLourds.includes(f))
      if (files.length === 0) return
    }
    const bilan = bilanDesLots.current
    if (bilan.enVol === 0) {
      bilan.erreurs = []
      bilan.envoyes = 0
      bilan.nonAboutis = []
      bilan.convertis = []
      bilan.total = 0
      bilan.coupure = false
      setError(null)
      setAvisDeLecture(null)
      setAvisDeConversionDuLot(null)
      setSucces(null)
    }
    bilan.enVol += 1
    bilan.total += files.length
    const { erreurs, nonAboutis } = bilan
    // Les noms que le bilan dit : dix photos de l'iPhone s'appellent toutes « image.jpg », chacune reçoit alors son rang.
    const nomsDits = nomsDistinctsDuLot(files.map((f) => f.name))
    // Les branches d'un lot partent ensemble — trois lues à la fois —, et les lots entre eux aussi : le MÊME ensemble
    // d'empreintes en vol sert à tous (voir `empreintesEnVol`), sans quoi deux fichiers de contenu identique passeraient
    // tous deux la vérification anti-doublon en base avant que l'un ait écrit sa ligne (voir deposerFichier).
    const hashsEnVol = empreintesEnVol.current

    await Promise.all(files.map(async (file, rang) => {
      const nom = nomsDits[rang]
      const localId = `${Date.now()}-${Math.random()}-${file.name}`
      setEnCours((prev) => [...prev, { id: localId, nomFichier: file.name, enAttente: true }])
      const resultat = await lectures.current.executer(() => {
        setEnCours((prev) => prev.map((f) => (f.id === localId ? { ...f, enAttente: false } : f)))
        return deposerFichier(dossierId, file, hashsEnVol)
      })
      // Le jumeau d'un fichier encore en vol ne se dit pas « déjà déposé » : l'original peut encore échouer, et rien ne serait
      // alors au dossier (depot-praticien#1) — sa propre ligne du bilan dit son issue.
      if (resultat.statut === 'doublon') {
        erreurs.push(resultat.enVol ? `${nom} : ${JUMEAU_D_UN_FICHIER_EN_VOL}` : `${nom} : déjà déposé, pas réenvoyé.`)
      }
      // Un bordereau refusé : le refus suit la règle de la ligne, le renvoi à « Ma banque » sous le module et la case relue
      // seulement (BOR6TQ1Q1-Q2 (A)) ; tant que rien n'est relu, sans renvoi.
      else if (resultat.statut === 'erreur') {
        // Un refus qui finit déjà sa phrase ne reçoit pas un second point (`finDePhrase`, relecture du 12/12/2026).
        if (resultat.coupure) bilan.coupure = true
        erreurs.push(`${nom} : ${finDePhrase(resultat.bordereau ? refusDUnBordereauAuClient(resultat.bordereau, renvoiDuBordereau) : resultat.message)}`)
      }
      else {
        // `ok` ne revient qu'après l'insertion qui a rendu sa ligne (lib/depot.ts) : ce fichier est envoyé.
        bilan.envoyes += 1
        if (resultat.lectureNonAboutie) nonAboutis.push(nom)
        if (resultat.convertie !== undefined) bilan.convertis.push(nom)
        // Un seul fichier déposé : on ouvre sa zone de précision, tant que le client se souvient de ce
        // qu'il vient d'envoyer. Sur un lot, on ne devine pas lequel mériterait un mot — en ouvrir un
        // au hasard ferait écrire la précision sous la mauvaise pièce.
        if (files.length === 1) setFilOuvert(cleCible(resultat.cible))
      }
      setEnCours((prev) => prev.filter((f) => f.id !== localId))
    }))

    try {
      await load()
    } finally {
      // Le bilan de TOUS les lots partis depuis que rien n'était en vol, ce lot compris : jamais celui du seul dernier fini.
      // Une coupure du réseau dans le lot (un iPhone mis en veille) : combien sont arrivés, et que le lot se redépose sans doublon.
      const coupure = avisDeLaCoupure(bilan.coupure, bilan.envoyes, bilan.total)
      setError(erreurs.length > 0 ? [...erreurs, ...(coupure === null ? [] : [coupure])].join(' ') : null)
      setSucces(succesDuDepot(bilan.envoyes))
      setAvisDeLecture(avisDeLectureClient(nonAboutis))
      setAvisDeConversionDuLot(avisDeConversion(bilan.convertis))
      bilan.enVol -= 1
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files.length > 0) handleFiles(e.dataTransfer.files)
  }

  // L'état des tranches de la liste des envois (lib/useTranchesDuTableau.ts), posé avant le retour qui suit : c'est un crochet.
  const etatDesTranches = useEtatDesTranches(dossierId)

  if (!dossierId) {
    return <p className="muted">Aucun dossier ne t’est encore rattaché — contacte ton cabinet comptable.</p>
  }

  const natureDesHonoraires = (pieceId: string): string | null =>
    honorairesDeposes?.etat === 'lue' && honorairesDeposes.dossierId === dossierId ? honorairesDeposes.natures.get(pieceId) ?? null : null
  const depots: Depot[] = [
    ...pieces.map((p): Depot => ({
      id: `piece-${p.id}`,
      nomFichier: p.nom_fichier,
      createdAt: p.created_at,
      // Une pièce que la lecture n'a pas lue le dit, sans montant (D5) : le praticien sait que son cabinet la complétera.
      // Une facture d'honoraires que le cabinet a déposée (ligne 47, LM8) le dit, à la place de « Facture » ; lue en partie ou
      // refusée, rien n'est deviné : la pièce reste une facture, et une ligne sous la liste le dit.
      label: natureDesHonoraires(p.id) !== null
        ? `${motDuClientPourLaPiece(natureDesHonoraires(p.id) ?? '')} — ${p.statut === 'validee' ? 'traitée' : 'en attente de traitement'}`
        : p.statut === 'validee'
          ? 'Facture — traitée'
          : pieceNonLue(p) ? 'Facture — lecture non aboutie, ton cabinet la complétera' : 'Facture — en attente de traitement',
      traite: p.statut === 'validee',
      cible: { type: 'piece', id: p.id },
      piece: p,
      fichier: fichierDeLaPiece(p),
    })),
    ...documents.map((d): Depot => ({
      id: `doc-${d.id}`,
      nomFichier: d.nom_fichier,
      createdAt: d.created_at,
      label: LABEL_CATEGORIE[d.categorie],
      traite: true,
      cible: { type: 'document', id: d.id },
      piece: null,
      fichier: fichierDuDocument(d),
    })),
    ...enCours.map((f): Depot => ({
      id: f.id, nomFichier: f.nomFichier, createdAt: new Date().toISOString(),
      label: f.enAttente ? 'En attente…' : 'Analyse en cours…', traite: false,
      cible: null,
      piece: null,
      fichier: null,
    })),
  ].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))

  const parCible = commentairesParCible(commentaires)
  // Un nom qui revient dans la liste (« image.jpg », le nom de chaque photo de l'iPhone) : sa ligne dit aussi l'heure du dépôt.
  const nomsRepetes = nomsQuiReviennent(depots.map((d) => d.nomFichier))

  const caisse = caisseDeMesPieces({
    ouverte: caisseOuverte, lecture: caisseLue, dossierId, anneeEnCours, moi: moi ?? '', aujourdhui,
    pieces: chargement ? 'en_cours' : piecesEntieres ? 'en_entier' : 'en_partie',
  })
  const horsDeLaCaisse = piecesHorsDeLaCaisseSelon(especesHorsDesReprises, horsDeLaCaisseLue, dossierId)
  const gestesDeLaCaisse = gestesDeLaCaisseOfferts(horsDeLaCaisse)
  const reglementsDuReleve = reglementsDuReleveDeMesPieces(reglementsDemandes, reglementsLus, dossierId)

  // La recherche porte aussi sur les précisions : « salle d'attente » est souvent tout ce dont le
  // client se souvient d'un dépôt, bien plus sûrement que le nom du fichier que son téléphone a
  // choisi tout seul.
  const depotsAffiches = depots.filter((d) => {
    const fil = d.cible ? parCible.get(cleCible(d.cible)) ?? [] : []
    return correspondALaRecherche(
      [d.nomFichier, d.label, d.createdAt, formatDate(d.createdAt), ...fil.map((c) => c.texte)],
      rechercheDifferee,
    )
  })
  // LE TRI CHOISI (16/11/2026) : il n'ordonne que les lignes dessinées ; l'ordre d'origine reste le plus récent d'abord.
  const depotsTries = trierLignes(depotsAffiches, COLONNES_DES_DEPOTS, tri)
  // Le RENDU par tranches (lib/useTranchesDuTableau.ts) : les comptes et les gestes restent sur la liste entière.
  const tranches = tranchesDe(depotsTries, etatDesTranches)

  // "Ce qu'il manque" — les 3 signaux communs à tous les dossiers (mêmes que le Dashboard cabinet),
  // pour que le client sache ce qu'il reste à envoyer sans avoir à demander. Volontairement limité à
  // ces trois-là : le reste (véhicule, tickets restaurant...) dépend d'une configuration par dossier
  // que le client ne voit pas ici.
  // Mois entièrement terminés, pas mois entamés (voir lib/format) — cet écran comptait le mois en
  // cours comme dû, et réclamait donc au client un relevé qui n'existe pas encore, en contradiction
  // avec l'accueil et la Checklist du cabinet, qui lisent tous deux ce même calcul. Lus à chaque
  // rendu : figés au chargement du module, ils faisaient diverger ces trois écrans au passage d'une
  // année, alors qu'ils doivent dire la même chose au même moment.
  const { annee: ANNEE_COURANTE, moisEcoules: MOIS_ECOULES } = anneeEtMoisEcoules()

  // L'ARITHMÉTIQUE D'EXERCICE VIT DANS `lib/resteAEnvoyer.ts`, partagée avec l'accueil et la
  // Checklist du cabinet : elle était écrite trois fois ici et avait déjà divergé deux fois. Ce qui
  // reste propre à cet écran est le CRITÈRE — on compte les DÉPÔTS (« ai-je envoyé quelque
  // chose ? »), là où le cabinet compte les pièces DATÉES de l'exercice.
  // La première année tenue (NEUF3-Q3 (A), NEUF3Q3-Q1 (A)) : celle du dossier AFFICHÉ, comme l'accueil et le cabinet — nulle tant qu'elle
  // n'est pas revenue pour cette société, et si sa lecture a raté : l'exercice précédent se réclame comme hier.
  const premiereAnneeTenue = anneeTenueLue !== null && anneeTenueLue.dossierId === dossierId ? anneeTenueLue.annee : null
  // Lue à part, elle revient après le reste ou avant : tant qu'elle n'est pas revenue pour cette société, la liste ne s'affirme pas — elle
  // réclamait en rouge les mois d'une année que la tenue ne couvre pas, puis les retirait (relecture adverse du 19/12/2026, CABNEUF-Q5).
  const premiereAnneeEnAttente = PREMIERE_ANNEE_TENUE_PREVUE && (anneeTenueLue === null || anneeTenueLue.dossierId !== dossierId)
  const exercices = exercicesAReclamer(ANNEE_COURANTE, MOIS_ECOULES, anneesCloturees, premiereAnneeTenue)
  // Les points et leur lecture : `lib/resteAEnvoyer.ts`, partagé avec l'accueil (PRAT-Q2 (A)).
  const items = pointsAEnvoyer({ exercices, anneeEnCours: ANNEE_COURANTE, lignes, cotisations, depots, entieres: listesEntieres })

  return (
    <>
      <div className="topbar"><h1>Mes pièces</h1></div>

      <BandeauLecturePartielle
        quoi="Tes envois"
        accord="lus"
        motif={lectureIncomplete}
        technique={false}
        consequence="Recharge la page : cette liste peut te demander un document que tu as déjà envoyé."
      />
      <BandeauLecturePartielle
        quoi="Tes précisions"
        motif={precisionsIncompletes}
        technique={false}
        consequence="Recharge la page : il manque peut-être des messages sous tes documents."
      />

      <h3>Déposer des fichiers</h3>
      <div
        className="card"
        style={{
          marginBottom: 20, textAlign: 'center', cursor: 'pointer',
          border: dragOver ? '2px dashed var(--color-primary)' : '2px dashed var(--color-border)',
          background: dragOver ? 'var(--color-primary-light)' : 'var(--color-surface)',
        }}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
      >
        {/* Les deux phrases rendues, l'une montrée selon que l'appareil survole ou non (index.css, `.zone-depot-*`) : « glisser »
            n'a pas de sens au doigt (lib/retourDuDepot.ts). */}
        <p style={{ margin: '8px 0', fontWeight: 600 }}>
          <span className="zone-depot-souris">{ZONE_A_LA_SOURIS}</span>
          <span className="zone-depot-doigt">{ZONE_AU_DOIGT}</span>
        </p>
        <p className="muted" style={{ margin: '0 0 6px' }}>{ceQueLaZoneAccepte(poids(TAILLE_MAX_PIECE))}</p>
        {/* DEPOT-PAGES-Q1 : chaque fichier devient une pièce ; une facture de plusieurs pages s'envoie en un seul PDF
            (lib/consigneDesPages.ts). Permanente, pour tout client. */}
        <p className="muted" role="note" data-testid="consigne-des-pages" style={{ margin: '0 0 14px', fontSize: '0.85rem' }}>
          {typo(LIGNE_DES_PAGES_DANS_MES_PIECES)}
        </p>
        {ligneDuBordereau !== null && (
          <p className="muted" role="note" data-testid="consigne-du-bordereau" style={{ margin: '0 0 14px', fontSize: '0.85rem' }}>
            {typo(ligneDuBordereau)}
          </p>
        )}
        {/* Le renvoi à « Ma banque » mène aux sections de l'assurance maladie (l'état de navigation : `HashRouter` n'a pas d'ancre
            d'URL), seulement à qui les voit (`renvoiAMaBanque`), sous la ligne qui le dit. */}
        {ligneDuBordereau !== null && renvoiDuBordereau && (
          <p style={{ margin: '0 0 14px', fontSize: '0.85rem' }}>
            <Link to="/ma-banque" state={ARRIVEE_SUR_L_ASSURANCE_MALADIE} data-testid="lien-assurance-maladie" className="lien-au-doigt">{LIEN_DEPUIS_MES_PIECES}</Link>
          </p>
        )}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <label className="btn btn-primary" style={{ cursor: 'pointer' }} onClick={(e) => e.stopPropagation()}>
            Choisir des fichiers
            <input
              type="file"
              multiple
              accept={ACCEPTES_PAR_MES_PIECES}
              className="champ-de-fichier-masque"
              onChange={(e) => { if (e.target.files) handleFiles(e.target.files); e.target.value = '' }}
            />
          </label>
          {/* capture="environment" ouvre directement l'appareil photo arrière sur mobile (au lieu de la
              galerie) — le fichier qui en sort est un File comme un autre, donc handleFiles s'en occupe
              sans rien savoir de sa provenance : même hash-check, même upload, même extraction automatique. */}
          <label className="btn btn-outline" style={{ cursor: 'pointer' }} onClick={(e) => e.stopPropagation()}>
            📷 Prendre une photo
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="champ-de-fichier-masque"
              onChange={(e) => { if (e.target.files) handleFiles(e.target.files); e.target.value = '' }}
            />
          </label>
        </div>
        {enCours.length > 0 && (
          <p className="muted" role="status" data-testid="envoi-en-cours" style={{ margin: '10px 0 0' }}>
            {enCours.length === 1 ? 'Envoi en cours d’un fichier…' : `Envoi en cours de ${enCours.length} fichiers…`}
          </p>
        )}
        {dossierEntier && adresseCollecte && (
          <div className="adresse-collecte-client">
            <p className="muted">{typo(ENVOI_PAR_EMAIL)}</p>
            <div className="adresse-collecte-ligne">
              {/* Une coupure permise avant « @ » : au téléphone, l'adresse se coupait au trait d'union du nom du dossier
                  (« demonstration- / de3000@… »), qu'on lisait comme une césure ; elle passe désormais à la ligne avant le domaine. */}
              <code className="adresse-collecte">
                {adresseCollecte.includes('@')
                  ? <>{adresseCollecte.slice(0, adresseCollecte.indexOf('@'))}<wbr />{adresseCollecte.slice(adresseCollecte.indexOf('@'))}</>
                  : adresseCollecte}
              </code>
              <button type="button" className="btn btn-outline btn-sm" onClick={copierAdresse}>
                {adresseCopiee ? ADRESSE_COPIEE : COPIER_L_ADRESSE}
              </button>
            </div>
            {copieRefusee && <p className="muted" role="status">{typo(COPIE_REFUSEE)}</p>}
            <p className="muted">{typo(ceQueAccepteLAdresse())}</p>
          </div>
        )}
      </div>
      {dossierEntier && lectureAdresse !== null && lectureAdresse.adresse === null && lectureAdresse.motif !== null && (
        <p className="error-text" title={lectureAdresse.motif} style={{ marginTop: -8, marginBottom: 14 }}>{typo(ADRESSE_ILLISIBLE)}</p>
      )}

      <div ref={retourDuDepot}>
        {succes && <p role="status" data-testid="depot-reussi" style={{ marginBottom: 14 }}>{succes}</p>}
        {/* `role="alert"` : le refus d'un dépôt se dit aussi à qui n'a pas l'écran sous les yeux, comme l'avis et le succès (`status`). */}
        {error && <p className="error-text" role="alert" style={{ marginBottom: 14 }}>{typo(error)}</p>}
        {avisDeLecture && <p className="muted" role="status" style={{ marginBottom: 14 }}>{typo(avisDeLecture)}</p>}
        {avisDeConversionDuLot && <p className="muted" role="status" data-testid="photos-converties" style={{ marginBottom: 14 }}>{typo(avisDeConversionDuLot)}</p>}
      </div>

      {/* Le dépôt en tête (relecture à 390 px, 04/12/2026) : sur le téléphone, le praticien vient d'abord déposer ; les pièces
          jointes écartées, repliées, et ce qu'il reste à envoyer viennent après. */}
      {ECARTEES_DU_CLIENT_EXPORTEES && dossierEntier && <PiecesJointesEcarteesClient lecture={ecartees} adresse={adresseCollecte} renvoi={renvoiDuBordereau} />}

      {porteeIllisible !== null && (
        <p className="error-text" role="alert" title={porteeIllisible} style={{ marginBottom: 14 }}>{typo(phraseDeLaPorteeIllisible())}</p>
      )}

      {/* « Ce qu'il reste à envoyer » : sur le dossier entier seul ; sans lui, ses listes vides réclameraient chaque relevé. */}
      {dossierEntier && (<>
      <h3>Ce qu’il reste à envoyer</h3>
      <div className="card" style={{ padding: 0, marginBottom: 20 }}>
        {chargement || premiereAnneeEnAttente ? (
          <p className="muted" style={{ padding: 20 }}>Chargement…</p>
        ) : items.map((item) => (
          <div key={item.id} className="checklist-item">
            <span
              className="pastille"
              style={{
                width: 14, height: 14, borderRadius: '50%', flexShrink: 0,
                // Une liste lue en partie : ni reçu ni manquant, une pastille neutre (PRAT-Q2 (A)) ; rien d'attendu encore (janvier, une
                // tenue qui commence plus tard, CABNEUF-Q5), de même.
                background: item.pasEncoreAttendu || !item.lu ? 'var(--color-border)' : item.ok ? 'var(--color-primary)' : 'var(--color-danger)',
              }}
            />
            <div className="checklist-item-body">
              <div style={{ fontWeight: 600 }}>{item.label}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{typo(item.detail)}</div>
            </div>
          </div>
        ))}
      </div>
      {!premiereAnneeEnAttente && reserveCloturesInconnues(clotureInconnue, ANNEE_COURANTE, { technique: false, premiereAnneeTenue }) && (
        <p className="muted" style={{ fontSize: '0.82rem', marginTop: -12, marginBottom: 20 }}>
          {reserveCloturesInconnues(clotureInconnue, ANNEE_COURANTE, { technique: false, premiereAnneeTenue })}
        </p>
      )}
      </>)}

      <h3>{dossierEntier ? 'Mes dépôts' : TITRE_DE_TES_DEPOTS}</h3>
      {portee.etat === 'ses_depots' && <p className="muted" role="note" data-testid="tes-depots" style={{ marginBottom: 14 }}>{typo(PHRASE_DE_TES_DEPOTS)}</p>}
      {ouverture.refus && <p className="error-text" role="alert" style={{ marginBottom: 14 }}>{typo(ouverture.refus)}</p>}
      {caisse.etat === 'muette' && <p className="error-text" style={{ marginBottom: 14 }} title={caisse.motif ?? undefined}>{typo(caisse.texte)}</p>}
      {messageDeLaCaisse !== null && messageDeLaCaisse.dossierId === dossierId
        && <p className="error-text" role="alert" style={{ marginBottom: 14 }}>{messageDeLaCaisse.texte}</p>}
      {/* Une caisse qui n'a pas pu être lue se relit d'ici, sans recharger la page (la case « Caisse » non ouverte n'a pas de motif). */}
      {caisse.etat === 'muette' && caisse.motif !== null && (
        <p style={{ marginTop: -6, marginBottom: 14 }}>
          <button type="button" className="btn btn-outline btn-sm" disabled={paiementCaisseEnVol} onClick={() => { void relireLaCaisse() }}>
            Relire ma caisse
          </button>
        </p>
      )}
      {caisse.etat === 'lue' && caisse.raison !== null && <p className="muted" style={{ marginBottom: 14 }}>{typo(caisse.raison)}</p>}
      {caisse.etat === 'lue' && caisse.raison === null && gestesDeLaCaisse.raison !== null
        && <p className="error-text" style={{ marginBottom: 14 }} title={gestesDeLaCaisse.motif ?? undefined}>{typo(gestesDeLaCaisse.raison)}</p>}
      {caisse.etat === 'lue' && caisse.raison === null && gestesDeLaCaisse.offerts && reglementsDuReleve.etat === 'illisibles'
        && <p className="error-text" style={{ marginBottom: 14 }} title={motifDesReglementsDuReleve(reglementsDuReleve) ?? undefined}>{typo(REGLEMENTS_DU_RELEVE_ILLISIBLES)}</p>}
      <div style={{ marginBottom: 14 }}>
        <BarreRecherche
          valeur={recherche}
          onChange={setRecherche}
          placeholder="Rechercher un fichier…"
          affiches={depotsAffiches.length}
          total={depots.length}
        />
      </div>
      {honorairesDeposes?.etat === 'illisible' && honorairesDeposes.dossierId === dossierId && (
        <p className="muted" title={honorairesDeposes.motif}>{typo(HONORAIRES_DEPOSES_ILLISIBLES)}</p>
      )}
      {/* Repliée en fiches sous 860 pixels de carte (08/10/2026) : c'est l'écran du client, sur son téléphone — mais aussi sur un
          ordinateur de 1 024 pixels, où le bouton « Préciser » de chaque dépôt passait derrière un défilement latéral. Le statut
          de chaque dépôt aussi, et le nom d'un fichier sans espace, qui n'a rien à couper, allongeait la page de trois cents
          pixels. `table-empilable-en-carte` rend aux fiches le jeu que la carte, sans marge, ne leur donne pas. */}
      <div className="card table-scroll" style={{ padding: 0 }}>
        {chargement ? (
          // Ni la table ni « Aucun dépôt… » : tant que rien n'a été lu, ni l'une ni l'autre ne serait vraie.
          <p className="muted" style={{ padding: 20 }}>Chargement…</p>
        ) : depotsAffiches.length === 0 ? (
          <div className="empty-state">
            {recherche.trim()
              ? `Aucun dépôt ne correspond à « ${recherche.trim()} ».`
              : depotsIncomplets
                ? "Tes envois n’ont pas pu être affichés — recharge la page."
                : "Aucun dépôt pour l’instant."}
          </div>
        ) : (
          <div className="tableau-adaptable">
            <SelecteurDeTri colonnes={COLONNES_DES_DEPOTS} etat={tri} onChoisir={choisirTri} />
            <table className="table-empilable table-empilable-en-carte">
              <thead>
                <tr>
                  <EnTeteTriable colonne="fichier" etat={tri} onTrier={trierPar}>Fichier</EnTeteTriable>
                  <EnTeteTriable colonne="depot" etat={tri} onTrier={trierPar}>Déposé le</EnTeteTriable>
                  <EnTeteTriable colonne="statut" etat={tri} onTrier={trierPar}>Statut</EnTeteTriable>
                  <th>Gestes</th>
                </tr>
              </thead>
              <tbody>
                {tranches.visibles.map((d) => {
                  const cle = d.cible ? cleCible(d.cible) : null
                  const fil = cle ? parCible.get(cle) ?? [] : []
                  const ouvert = cle !== null && filOuvert === cle
                  // La caisse lue en entier : les paiements de la pièce, et le geste quand la caisse le permet.
                  const paiements = caisse.etat === 'lue' && d.piece ? paiementsDeLaPiece(d.piece.id, caisse.operations) : []
                  // Une facture d'achat que le relevé règle déjà, ou que la lecture n'a pas encore dite : ni paiement ni correction ;
                  // sans paiement à retirer, le bouton ne s'offre pas, et la pièce réglée le dit sur sa ligne.
                  const refusDuReleve = d.piece !== null ? especesRefuseesParLeReleve(d.piece, reglementsDuReleve) : null
                  const especes = caisse.etat === 'lue' && caisse.dossier !== null && gestesDeLaCaisse.offerts && d.piece !== null
                    && ((payableParLaCaisse(d.piece) && refusDuReleve === null) || paiements.length > 0) ? d.piece : null
                  const especesOuvertes = especes !== null && paiementOuvert === especes.id
                  return (
                    <Fragment key={d.id}>
                      <tr>
                        <td data-libelle="Fichier" className="nom-fichier">{d.nomFichier}</td>
                        <td data-libelle="Déposé le">
                          {formatDate(d.createdAt)}
                          {nomsRepetes.has(d.nomFichier.toLocaleLowerCase('fr-FR')) && heureDuDepot(d.createdAt) !== '' && ` à ${heureDuDepot(d.createdAt)}`}
                        </td>
                        <td data-libelle="Statut">
                          {!d.traite && d.label === 'Analyse en cours…'
                            ? <span className="badge badge-neutral">Analyse en cours…</span>
                            : d.traite
                              ? <span className="badge badge-ok">{d.label}</span>
                              : <span className="badge badge-neutral">{d.label}</span>}
                          {paiements.map((o) => (
                            <span key={o.id} className="muted" style={{ display: 'block', fontSize: '0.82rem' }}>{paiementDit(o, moi ?? '')}</span>
                          ))}
                          {caisse.etat === 'lue' && caisse.dossier !== null && gestesDeLaCaisse.offerts && paiements.length === 0
                            && refusDuReleve === ESPECES_SUR_UNE_PIECE_REGLEE && (
                            <span className="muted" style={{ display: 'block', fontSize: '0.82rem' }}>{typo(ESPECES_SUR_UNE_PIECE_REGLEE)}</span>
                          )}
                        </td>
                        <td className="td-boutons">
                          {/* Rien à commenter tant que l'analyse tourne : la ligne n'existe pas encore. */}
                          {d.cible !== null && (
                            // « Voir » : le fichier seul, celui que le client a en main (16/11/2026). Désactivé pendant une
                            // ouverture ; le verrou du geste arrête le second toucher du même rendu.
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              aria-label={nomAccessibleDuGeste(d.nomFichier)}
                              disabled={ouverture.enCours}
                              onClick={() => { void ouverture.ouvrir(d.fichier) }}
                            >
                              {LIBELLE_VOIR}
                            </button>
                          )}
                          {d.cible === null ? (
                            <span className="muted">—</span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => setFilOuvert(ouvert ? null : cle)}
                            >
                              {fil.length > 0 ? `💬 ${fil.length}` : '+ Préciser pour mon cabinet'}
                            </button>
                          )}
                          {especes !== null && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              aria-expanded={especesOuvertes}
                              disabled={paiementCaisseEnVol}
                              onClick={() => {
                                // Le clic peut précéder le rendu qui désactive le bouton : le verrou, lui, est déjà posé.
                                if (paiementCaisseEnCours.current) return
                                setPaiementOuvert(especesOuvertes ? null : especes.id)
                              }}
                            >
                              {paiements.length > 0 || !payableParLaCaisse(especes) || refusDuReleve !== null ? 'Espèces de ta caisse' : libelleDuGeste(pieceVueParLeClient(especes))}
                            </button>
                          )}
                        </td>
                      </tr>
                      {especesOuvertes && especes !== null && caisse.etat === 'lue' && caisse.dossier !== null && dossierId && moi && (
                        <tr>
                          <td colSpan={4} style={{ background: 'var(--color-surface-2)' }}>
                            <PaiementParMaCaisse
                              piece={especes}
                              dossier={caisse.dossier}
                              operations={caisse.operations}
                              jours={caisse.jours}
                              moi={moi}
                              anneeEnCours={anneeEnCours}
                              aujourdhui={aujourdhui}
                              especesRefusees={especesRefuseesAvantLeClic(especes.id, horsDeLaCaisse) ?? refusDuReleve}
                              payer={payerParLaCaisse}
                              retirer={retirerDeLaCaisse}
                              corriger={corrigerDansLaCaisse}
                              verrou={paiementCaisseEnCours}
                              enVol={paiementCaisseEnVol}
                            />
                          </td>
                        </tr>
                      )}
                      {ouvert && d.cible && dossierId && (
                        <tr>
                          <td colSpan={4} style={{ background: 'var(--color-surface-2)' }}>
                            <FilCommentaires
                              dossierId={dossierId}
                              cible={d.cible}
                              commentaires={fil}
                              estCabinet={false}
                              autoFocus
                              onAjout={(c) => setCommentaires((prev) => [...prev, c])}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
            <SuiteDuTableau restantes={tranches.restantes} afficherLaSuite={tranches.afficherLaSuite} sentinelle={tranches.sentinelle} />
          </div>
        )}
      </div>
    </>
  )
}
