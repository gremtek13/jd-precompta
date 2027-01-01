import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { useRegleDeSante } from '../../lib/santeDuDossierLecture'
import { REFUS_DES_PIECES_AUTRES_EN_SANTE } from '../../lib/propositionDeCategorieOfferte'
import { useFocusRenduDansLOnglet } from '../../lib/focusApresGeste'
import { anneeDe, formatDate, formatMoney } from '../../lib/format'
import { accorder, accorderLeGroupe } from '../../lib/pluriel'
import { CONNEXION_COUPEE_EN_TETE, estUneCoupureDuReseau, gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { phraseDuLotCoupe, type PiecesRelues } from '../../lib/suppressionCoupee'
import { trancherLaSuppressionCoupee } from '../../lib/suppressionCoupeeRetrait'
import { suggererCategorie } from '../../lib/tiersCategories'
import { AVERTISSEMENT_PAIEMENT_DEFAIT, LIBELLE_MOTIF_TVA, moisEnDoubleSurAbonnement, piecesADateImpossible, piecesDeviseNonConvertie, piecesTvaImpossible, type MotifTvaImpossible } from '../../lib/controles'
import { echecDuGeste, finDePhrase, messageErreur } from '../../lib/messageErreur'
import { DEVISE_PIVOT, montantEnDevise } from '../../lib/devises'
import { phraseDesDatesDeduites, piecesARelire, relireDocuments } from '../../lib/relectureDocuments'
import { badgeDeLaPieceNonLue, pieceNonLue, rangSousAValider } from '../../lib/lectureDesPieces'
import { piecesAvecTexteOcr, texteOcrDeLaPiece } from '../../lib/texteOcr'
import { chargerDoublonsDeTexte, type DoublonDeTexte } from '../../lib/doublonsTexte'
import { grouperParTiers } from '../../lib/suggestionTiers'
import { lireTout } from '../../lib/lectureComplete'
import {
  AUCUN_PAIEMENT_PAR_LA_CAISSE, paiementsDesPieces, piecesPayees, type LignePayante, type PartEncaissee, type PartReglee,
} from '../../lib/rattachement'
import { piecesAuPaiementRejete } from '../../lib/rejetDuPaiement'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import BarreRecherche from '../../components/BarreRecherche'
import { correspondALaRecherche } from '../../lib/recherche'
import { EnTeteTriable, SelecteurDeTri } from '../../components/EnTeteTriable'
import { trierLignes, type ColonneTriable } from '../../lib/triDesTableaux'
import { useTriDuTableau } from '../../lib/useTriDuTableau'
import { useTranchesDuTableau } from '../../lib/useTranchesDuTableau'
import SuiteDuTableau from '../../components/SuiteDuTableau'
import type { Categorie, Piece, PieceCommentaire, PieceEcarteeEreporting, SousDossier, TiersCategorie, TiersCategorieCabinet } from '../../lib/types'
import { chargerCommentaires, commentairesParCible, dernierCommentaire } from '../../lib/commentaires'
import FichePiece from './FichePiece'
import PanneauDroit from '../../components/PanneauDroit'
import { useGardePanneau, usePanneauDroit } from '../../lib/panneauDroit'
import AjouterDocumentsModal from './AjouterDocumentsModal'
import ImportDossierModal from './ImportDossierModal'
import SuperPdpModal from './SuperPdpModal'
import { useModulesOuverts } from '../../context/ModulesOuverts'
import { estOuvert } from '../../lib/modulesDuCabinet'
import PlateformeClientModal from './PlateformeClientModal'
import AdresseReceptionModal from './AdresseReceptionModal'
import CategoriserTiersModal from './CategoriserTiersModal'
import { useAnnee, useRelectureDesAnnees } from '../../context/AnneeContext'
import { useAuth } from '../../context/AuthContext'
import { retirerFichiers } from '../../lib/stockage'
import { fichiersQuiPeuventPartir } from '../../lib/fichierEncoreDesigneLecture'
import { fichiersDeLaPiece } from '../../lib/fichiersPiece'
import { lirePiecesFigees } from '../../lib/piecesFigeesLecture'
import { AUCUNE_PIECE_SUPPRIMEE, messageBilanSuppressionPieces } from '../../lib/bilanSuppression'
import { jumellesDuDossier, marquesDesPieces, PASTILLE_DE_LA_MARQUE, type MarqueDeLaPiece } from '../../lib/ventesJumelles'
import { lireVentesEmises, sourcesDuPont, type LectureVentesEmises } from '../../lib/ventesJumellesLecture'
import { lireLesFacturesProposees, type FactureProposee } from '../../lib/exemplairesDesFacturesLecture'
import { lireLesVentesFacturees } from '../../lib/ventesFactureesLecture'
import { citantDe, lireCitationsDeLaRevision, quiCitentLaPiece, refusDeSuppressionDUnePiece, type LectureDesCitations } from '../../lib/citationsRevisionLecture'
import { lireLesCitationsDesEcrituresLibres } from '../../lib/ecrituresLibresLecture'
import {
  motifDesCitationsDesEcrituresLibres, refusDeSuppressionParUneEcritureLibre, remplacementDuFichierRetenu, type CitationsDesEcrituresLibres,
} from '../../lib/pieceCiteeParUneEcritureLibre'
import { lireFichesHorsDeFrance } from '../../lib/piecesHorsDeFranceLecture'
import { lireEcarts } from '../../lib/regimesEreportingLecture'
import { lireDeclarationsEreporting, type LectureDesDeclarations } from '../../lib/declarationsEreportingLecture'
import { pieceDeclaree } from '../../lib/ereportingEcran'
import type { LectureComplete } from '../../lib/lectureComplete'
import { fichesEmporteesParLaSuppression, type LectureFichesHorsDeFrance } from '../../lib/propositionsHorsDeFrance'
import PiecesJointesEcartees from './PiecesJointesEcartees'
import NotesDeFraisDuClient from './NotesDeFraisDuClient'
import { NOTES_DE_FRAIS_PREVUES } from '../../lib/notesDeFrais'
import { AUCUNE_FACTURE_SOURCE, type FacturesSources } from '../../lib/facturesSources'
import { jugeDeLaValidation, resumeDeLaSelection } from '../../lib/lotsDeLaJumelleInversee'
import { confirmationDeLaSelection, phraseDesDejaValidees, selectionDeLaValidation } from '../../lib/validationDeLaSelection'
import { doublonsProbables, phraseDuDoublon, piecesRegleesPourLesDoublons } from '../../lib/doublonsProbables'
import type { ModeleComptable } from '../../lib/engagement'
import { lireLaCaisseDuDossier, type LectureDeLaCaisseDuDossier } from '../../lib/caisseDuDossierLecture'
import { PAIEMENT_PAR_LA_CAISSE_EXPORTE } from '../../lib/paiementParLaCaisse'
import {
  etatDeLaCaisseDeLaFiche, paiementsDeLaLecture, piecesPayeesEnEspeces, refusDeSuppressionParLaCaisse, suppressionRetenueParLaCaisse,
} from '../../lib/paiementParLaCaisseEcran'
import type { CaisseDeLaPiece } from './ReglementParLaCaisse'
import { demandePour, FICHE_DEMANDEE_INTROUVABLE, type FicheDemandee } from '../../lib/ficheDemandee'
import type { DemandeDesPiecesAValider } from '../../lib/ongletDeLaPriorite'

// Les factures sources tant que le pont n'est pas lu en entier (voir le badge « Devise non convertie ») : aucune n'est écartée.
const SOURCES_NON_LUES: FacturesSources = new Set()

// `dossierSiret` : le SIRET du dossier, que la page lit avec son identité — la réception par la plateforme du client
// vérifie à chaque facture qu'elle désigne bien CE dossier (voir lib/receptionPlateforme.ts).
// `ventesParLesFactures` : le réglage du dossier (étape VF2), sans valeur par défaut — un dossier basculé lit aussi ses
// ventes facturées, dont les virements mixtes paient des exemplaires (étape VF5h) : le badge « Rapprochée » le dit d'eux.
// `modele` et `assujettiTva` : le modèle comptable et le statut du dossier, que la page lit (ligne 26.6, étape C9b) — la fiche
// d'une pièce règle par la caisse dans un dossier en trésorerie, la migration `paiement_par_la_caisse` en base. Sans modèle
// (un appelant qui ne le lit pas), la caisse ne se lit pas : la liste et la fiche sont celles d'hier.
// `ficheDemandee` : la fiche qu'un autre onglet demande d'ouvrir (la Vue d'ensemble, BOR6T-Q2 (A)) ; absente, rien ne s'ouvre seul.
/** Les pièces d'une validation en lot que la base n'a pas rendues : plus « à valider » depuis la lecture, ou écartées. */
export function phraseDesPiecesNonValidees(nonEcrites: number, demandees: number): string {
  const pluriel = nonEcrites > 1
  return `${nonEcrites} pièce${pluriel ? 's' : ''} sur ${demandees} n’${pluriel ? 'ont' : 'a'} pas été validée${pluriel ? 's' : ''} : `
    + `${pluriel ? 'elles ne sont' : 'elle n’est'} plus à valider depuis la lecture de la liste, ou la base ne l’a pas laissé écrire. `
    + `${pluriel ? 'Elles restent sélectionnées' : 'Elle reste sélectionnée'} ; la liste est relue.`
}

/**
 * Les identifiants d'une validation en lot partent par tranches : PostgREST met les valeurs d'un `in` dans l'adresse, et une
 * sélection de toute une année « à valider » en une requête ferait une adresse que le serveur peut refuser entière. La taille de
 * lib/sauvegardeDonnees.ts (`TAILLE_TRANCHE_IN`).
 */
export const TRANCHE_DE_VALIDATION = 200

/** Le refus de la base devant la suppression du justificatif d'une note de frais (`garder_piece_d_une_note_de_frais`, 23514). */
export const REFUS_DU_JUSTIFICATIF_D_UNE_NOTE =
  'Cette pièce est le justificatif d’une note de frais : elle ne se supprime ni ne change de dossier tant que la note la cite.'

/** Une validation en lot arrêtée sur une tranche refusée ou coupée : ce qui est validé avant elle, sur le total, puis la raison. */
export function phraseDeLaValidationArretee(validees: number, demandees: number, echec: string): string {
  return `La validation s’est arrêtée : ${accorderLeGroupe(validees, 'pièce[s] validée[s]')} sur ${demandees}. ${finDePhrase(echec)} `
    + 'Les autres restent sélectionnées ; la liste est relue.'
}

export default function PiecesTab({
  dossierId, dossierSiret = null, ventesParLesFactures, modele = null, assujettiTva = false, ficheDemandee = null, onFicheDemandeePrise,
  aValiderDemandees = null, onAValiderPrises,
  codeNaf,
}: {
  dossierId: string; dossierSiret?: string | null; ventesParLesFactures: boolean
  // `dossiers.code_naf` tel que la page l'a lu (`undefined` : pas encore lu), pour la règle de santé de la fiche (PATIENT-CAT-Q1).
  codeNaf: string | null | undefined
  modele?: ModeleComptable | null; assujettiTva?: boolean
  ficheDemandee?: FicheDemandee | null; onFicheDemandeePrise?: () => void
  // Les pièces à valider que la ligne du tableau de bord demande (nl-15#1) : absente, rien ne change.
  aValiderDemandees?: DemandeDesPiecesAValider | null; onAValiderPrises?: () => void
}) {
  // Le focus perdu après un geste — la fiche fermée ou remontée, un bouton de lot — se rend dans l'onglet (GESTES-Q1 (A)).
  const focusDeLOnglet = useFocusRenduDansLOnglet<HTMLDivElement>()
  // La règle de santé du dossier pour « Proposer une catégorie » (PATIENT-CAT-Q1) : `REFUS_DES_PIECES_AUTRES_EN_SANTE` baissé, la
  // règle d'hier, sans lecture ; levé, le code NAF de la page et les imports comptés une fois.
  const santeDuDossier = useRegleDeSante(dossierId, codeNaf, REFUS_DES_PIECES_AUTRES_EN_SANTE)
  const [pieces, setPieces] = useState<Piece[]>([])
  const [categories, setCategories] = useState<Categorie[]>([])
  const [sousDossiers, setSousDossiers] = useState<SousDossier[]>([])
  const [tiersCategories, setTiersCategories] = useState<TiersCategorie[]>([])
  const [tiersCategoriesCabinet, setTiersCategoriesCabinet] = useState<TiersCategorieCabinet[]>([])
  const [applyingSuggestions, setApplyingSuggestions] = useState(false)
  const [categoriserTiers, setCategoriserTiers] = useState(false)
  const [loading, setLoading] = useState(true)
  const [statutFilter, setStatutFilter] = useState<'toutes' | 'a_valider' | 'validee'>('toutes')
  const [sousDossierFilter, setSousDossierFilter] = useState<'tous' | 'sans' | string>('tous')
  // L'exercice lui-même vient de l'en-tête du dossier (voir AnneeContext, partagé avec Banque,
  // Écritures, Statistiques et Clôture) — "sans date" reste un filtre local, propre aux pièces : les
  // autres onglets partagés n'ont pas cette notion (un mouvement bancaire ou une écriture a toujours
  // une date), donc rien à unifier avec l'en-tête pour ce cas précis. Mutuellement exclusif avec
  // l'exercice sélectionné : cocher "Sans date" met de côté le filtre d'exercice, comme avant.
  const { annee: anneeFilter, setAnnee } = useAnnee()
  // Une pièce déposée ou reçue peut porter la PREMIÈRE année du dossier : la page la relit avec elle (`useRelectureDesAnnees`).
  // La relecture des pièces reste attendue par la fenêtre qui dépose, sous son verrou.
  const relireLesAnnees = useRelectureDesAnnees()
  const apresUnDepot = () => {
    relireLesAnnees()
    return load()
  }
  // Le tri choisi d'un clic sur un en-tête (16/11/2026) : un état d'écran, remis à l'ordre d'origine au changement de dossier.
  const { tri, trierPar, choisirTri } = useTriDuTableau(dossierId)
  // Sert à mémoriser aussi la règle au niveau cabinet quand la catégorie est globale — une mutuelle
  // ou une banque reviennent d'un dossier à l'autre (voir CategoriserTiersModal).
  const { monCabinetId } = useAuth()
  const [sansDateOnly, setSansDateOnly] = useState(false)
  // Le filtre « Doublons probables » (relecture du 04/11/2026, D1) : les pièces d'une paire, toutes les deux, quels que soient
  // l'exercice, le statut et le sous-dossier — une paire peut chevaucher deux années, et sa moitié validée doit se voir à côté
  // de sa moitié à valider. Exclusif de « Sans date », comme lui du sélecteur d'exercice.
  const [doublonsSeulement, setDoublonsSeulement] = useState(false)
  // LES PIÈCES À VALIDER DEMANDÉES PAR LE TABLEAU DE BORD (nl-15#1, lib/ongletDeLaPriorite.ts) : sa ligne compte toutes les années et
  // les pièces sans date ; l'onglet se met sur « À valider » et sur tous les exercices, où elles se voient toutes — le clic du cabinet
  // le demande. Une demande d'un autre dossier ne change rien ; prise, elle se rend (une seule fois).
  useEffect(() => {
    if (!aValiderDemandees || aValiderDemandees.dossierId !== dossierId) return
    setStatutFilter('a_valider')
    setSansDateOnly(false)
    setDoublonsSeulement(false)
    setAnnee('toutes')
    onAValiderPrises?.()
  }, [aValiderDemandees, dossierId, setAnnee, onAValiderPrises])
  const [editing, setEditing] = useState<Piece | null>(null)
  // La fiche d'une pièce vit dans le panneau de droite (voir FichePiece), la liste restant cliquable
  // à côté. `pieceOuverte` suit la pièce affichée SANS attendre un rendu : un enregistrement qui répond
  // après qu'on a changé de pièce doit pouvoir le constater (voir `apresValidation`). Et
  // `ficheModifiee`, ce que la fiche rapporte de sa saisie : la garde du volet le consulte avant de
  // laisser une autre ligne, « Assistant » ou la croix chasser une saisie non enregistrée.
  const panneauPiece = usePanneauDroit('piece')
  const pieceOuverte = useRef<string | null>(null)
  const ficheModifiee = useRef(false)
  const noterModification = useCallback((modifiee: boolean) => { ficheModifiee.current = modifiee }, [])
  const confirmerAbandon = useCallback(
    () => !ficheModifiee.current
      || window.confirm('Les modifications de cette pièce ne sont pas enregistrées. Les abandonner ?'),
    [],
  )
  useGardePanneau('piece', editing ? confirmerAbandon : null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [ajoutOuvert, setAjoutOuvert] = useState(false)
  const [importDossierOuvert, setImportDossierOuvert] = useState(false)
  // La plateforme agréée, la plateforme du client et l'adresse de réception sont le module « Facture électronique » (conception
  // 56, § 1.3, E) : fermé (un cabinet au socle seul), ni leurs boutons ni leurs fenêtres — leurs Edge Functions refuseraient
  // en 403 (OPT5). NEUF, 02/12/2026.
  const factureElectroniqueOuverte = estOuvert('facture_electronique', useModulesOuverts().ouverts)
  const [superPdpOpen, setSuperPdpOpen] = useState(false)
  const [plateformeOuverte, setPlateformeOuverte] = useState(false)
  const [adresseOuverte, setAdresseOuverte] = useState(false)
  // Pièces déjà rapprochées d'un mouvement bancaire (voir BanqueTab) — pour ne plus laisser
  // "Validée" seule donner l'impression que le traitement d'une pièce est terminé (voir audit
  // ergonomie comparatif) : validation, paiement/rapprochement et écriture générée sont trois états
  // distincts, une pièce validée n'a pas forcément encore été rapprochée d'un mouvement réel.
  const [piecesRapprochees, setPiecesRapprochees] = useState<Set<string>>(new Set())
  // Les pièces dont les paiements par le relevé se soldent à zéro — un prélèvement et son rejet, pas encore repris
  // (REJET-Q1) : « Paiement rejeté », plutôt que « Rapprochée », qui dirait la pièce réglée.
  const [piecesRejetees, setPiecesRejetees] = useState<ReadonlySet<string>>(new Set())
  // LA CAISSE DU DOSSIER (ligne 26.6, étape C9b) : lue seulement la migration `paiement_par_la_caisse` en base et le dossier en
  // trésorerie (`caisseTenue`) — le drapeau baissé, aucune lecture de plus. Ses paiements disent « Payée en espèces », à part de
  // « Rapprochée » (un mouvement bancaire) ; la fiche d'une pièce y règle et y retire un paiement. Nulle avant sa lecture.
  const caisseTenue = PAIEMENT_PAR_LA_CAISSE_EXPORTE && modele?.mode === 'tresorerie'
  const [lectureCaisse, setLectureCaisse] = useState<LectureDeLaCaisseDuDossier | null>(null)
  // Chacune des quatre relectures d'après un geste de la fiche prend son numéro, à elle (COURSES-SETAWAIT-Q1 (A),
  // lib/derniereLecture.ts) : une relecture plus lente, partie avant, n'écrit plus par-dessus la plus récente. Le chargement
  // complet de l'onglet (`load`) prend le même numéro pour chacun des quatre états (PIECES-COURSE-Q1 (A)).
  const commencerLaLectureDeLaCaisse = useDerniereLecture()
  const relireLaCaisse = useCallback(async () => {
    const courante = commencerLaLectureDeLaCaisse()
    const lue = await lireLaCaisseDuDossier(dossierId, ventesParLesFactures)
    if (!courante()) return
    setLectureCaisse(lue)
  }, [dossierId, ventesParLesFactures, commencerLaLectureDeLaCaisse])
  // Ce que le relevé, les parts des virements groupés et les virements mixtes paient — gardé pour que la fiche dise ce qu'il
  // reste à régler d'une pièce, la caisse comprise. `complete` faux : une lecture partielle ne propose aucun reste.
  const [entreesDesPaiements, setEntreesDesPaiements] = useState<{
    lignes: LignePayante[]; reglements: PartReglee[]; encaissees: readonly PartEncaissee[]; complete: boolean
  } | null>(null)
  // Reprise groupée des pièces incomplètes (voir lib/relectureDocuments.ts). L'avancement est affiché
  // pièce par pièce : chaque PDF repasse par Textract, donc l'opération dure des dizaines de secondes
  // sur un lot, et un bouton qui semble figé pousserait à recharger la page en plein traitement.
  const [reextraction, setReextraction] = useState<{ fait: number; total: number; nomFichier: string } | null>(null)
  // Verrou en ref et non dans l'état ci-dessus : `disabled={reextraction !== null}` ne prend effet
  // qu'au rendu suivant et laisse donc passer deux clics rapprochés — chacun repartant avec son
  // propre jeu de pièces à relire, donc payant deux fois les mêmes appels Textract. Même famille que
  // le double import en masse (141 lignes pour 78 fichiers).
  const relectureEnCours = useRef(false)
  // Verrou de « Supprimer la sélection » : la sélection n'est vidée qu'à la fin, donc le bouton reste là pendant
  // toute la boucle, et un second clic relançait une seconde boucle sur les MÊMES pièces. L'état ne sert qu'à
  // griser le bouton et à dire où on en est.
  const suppressionEnCours = useRef(false)
  // « Appliquer les suggestions » (relecture adverse du 12/12/2026) : `applyingSuggestions`, un état, ne fermait rien contre deux
  // clics du même rendu, et la liste se relisait après le relâchement — le second lot ne trouvait plus de pièce sans catégorie et
  // disait « n’a pas reçu sa catégorie » de pièces qui l'avaient reçue.
  const suggestionsEnCours = useRef(false)
  // Verrou de « Valider la sélection » : deux clics du même rendu enverraient deux fois la même mise à jour.
  const validationEnCours = useRef(false)
  const [suppression, setSuppression] = useState<{ fait: number; total: number } | null>(null)
  const [recherche, setRecherche] = useState('')
  // LA RECHERCHE DIFFÉRÉE (28/11/2026, outils/captures/charge.mjs) : le champ suit la frappe, la liste filtrée la suit dans un rendu
  // que React peut interrompre — une année entière ne fige plus le champ à chaque lettre. Elle ne filtre toujours que l'AFFICHAGE.
  const rechercheDifferee = useDeferredValue(recherche)
  // Précisions déposées par le client (et notes du cabinet) sur les pièces — voir lib/commentaires.ts.
  const [commentaires, setCommentaires] = useState<PieceCommentaire[]>([])
  // Identifiants SEULS des pièces dont on a le texte lu : de quoi savoir où proposer « texte lu »
  // sans rapatrier les textes, qui pèsent des kilo-octets chacun (voir lib/texteOcr.ts).
  const [avecTexteOcr, setAvecTexteOcr] = useState<Set<string>>(new Set())
  // Même garde que dans DocumentsTab : une liste qu'on n'a pas pu lire ne vaut pas « aucun texte ».
  // Relancer la lecture sur cette base paierait Textract sur des pièces déjà lues.
  const [presenceTexteIncertaine, setPresenceTexteIncertaine] = useState<string | null>(null)
  // Non nul quand la liste des pièces n'a pas pu être lue en entier (voir lib/lectureComplete.ts).
  const [lectureIncomplete, setLectureIncomplete] = useState<string | null>(null)
  // Séparé de `lectureIncomplete` : le bandeau dit ce qui est devenu FAUX, et ce n'est pas la même
  // chose pour une liste de pièces tronquée que pour un fil de précisions tronqué. Les fondre en un
  // seul afficherait, sur l'un des deux cas, une conséquence qui n'est pas la sienne.
  const [commentairesIncomplets, setCommentairesIncomplets] = useState<string | null>(null)
  // Troisième drapeau : les listes de référence (rapprochements, catégories, sous-dossiers, règles
  // apprises). Les fondre avec `lectureIncomplete` ferait porter aux pièces une conséquence qui
  // n'est pas la leur.
  const [referencesIncompletes, setReferencesIncompletes] = useState<string | null>(null)
  const [doublonsTexte, setDoublonsTexte] = useState<DoublonDeTexte[]>([])
  // Le texte de la pièce dépliée, chargé à la demande. Une seule à la fois : c'est une consultation
  // ponctuelle pour lever un doute, pas une colonne du tableau.
  // Trois états de la ligne ouverte (purges#1) : en cours (`lu` faux), lue (le texte, ou son absence), ou l'échec dit —
  // un refus confondu avec le chargement laissait « Chargement… » pour toujours.
  const [ocrOuvert, setOcrOuvert] = useState<TexteLuOuvert | null>(null)
  // CE QU'UN EXERCICE VALIDÉ A FIGÉ (lib/validationExercice.ts) : pièce → exercice de sa première écriture validée.
  // Une telle pièce ne change plus que dans ses notes et son sous-dossier, et ne se supprime plus — la base le refuse
  // (`garder_piece_validee`). Lue ici pour que la fiche, la suppression et les lots le disent AVANT. Son drapeau est
  // à part : lue en partie, la liste ne cache aucune pièce, mais une pièce figée peut paraître modifiable.
  const [figees, setFigees] = useState<Map<string, number>>(new Map())
  const [figeesIncompletes, setFigeesIncompletes] = useState<string | null>(null)
  // Les pièces des biens du registre, lues avec les pièces figées : l'exception du point « validée sans catégorie » que la
  // confirmation de « Valider la sélection » applique (VALSEL-Q1). Nulle tant qu'elles ne sont pas lues en entier.
  const [piecesDesBiens, setPiecesDesBiens] = useState<ReadonlySet<string> | null>(null)
  // LA VENTE QUI REVIENT (ligne 28.6, lib/ventesJumelles.ts) : les factures émises validées du dossier et leurs
  // transmissions, pour marquer la pièce qui EST une facture émise, et celles qui la comptent deux fois. Nulle avant sa
  // première lecture : aucune marque ne se pose sur une liste pas encore revenue.
  const [ventesEmises, setVentesEmises] = useState<LectureVentesEmises | null>(null)
  // LES FACTURES QU'UNE PIÈCE DE VENTE PEUT DÉSIGNER (ligne 28.6, étape VF1b, lib/exemplairesDesFacturesLecture.ts) : les factures
  // émises VALIDÉES du dossier, avec leur client et leur montant, pour que la fiche d'une pièce de vente désigne son exemplaire
  // ou défasse la désignation. Nulle avant sa première lecture : la fiche n'offre alors aucun geste.
  const [facturesProposees, setFacturesProposees] = useState<LectureComplete<FactureProposee> | null>(null)
  const commencerLaLectureDesFactures = useDerniereLecture()
  const relireLesFactures = useCallback(async () => {
    const courante = commencerLaLectureDesFactures()
    const lues = await lireLesFacturesProposees(dossierId)
    if (!courante()) return
    setFacturesProposees(lues)
  }, [dossierId, commencerLaLectureDesFactures])
  // CE QUE LA RÉVISION DES SOLDES CITE (ligne 41, lib/citationsRevisionLecture.ts) : une pièce citée par une décision ne
  // se supprime plus, sauf avec son dossier (`garder_source_citee`, hypothèse Q8). Lue pour que la fiche et la
  // suppression de la sélection le disent AVANT le clic, sous les mots de la base. Nulle avant sa première lecture.
  const [citations, setCitations] = useState<LectureDesCitations | null>(null)
  // ET CE QUE LES ÉCRITURES LIBRES CITENT (ELQ8Q1-Q1 (A), lib/pieceCiteeParUneEcritureLibre.ts) : la clé des écritures libres refuse
  // la suppression d'une pièce citée, « à valider » comprise (ELQ8-Q1 (B)). La même règle, dite avant le clic sous la référence de
  // l'écriture ; lue en partie, rien n'est dit cité, et un bandeau le dit. Nulle avant sa première lecture.
  const [citationsLibres, setCitationsLibres] = useState<CitationsDesEcrituresLibres | null>(null)
  // Les pièces qu'une note de frais cite (B7) : la base refuse de les supprimer. Nulle tant que la lecture n'est pas revenue
  // entière : on ne sait pas, la suppression part et le bilan dit le refus.
  const [justificatifsDesNotes, setJustificatifsDesNotes] = useState<Set<string> | null>(null)
  // LES FICHES « FOURNISSEUR ÉTABLI HORS DE FRANCE » DU DOSSIER (ligne 28.5, e-reporting, étape e3), toutes versions
  // comprises : la fiche d'une pièce les montre et les écrit, et la suppression d'une pièce emporte la sienne (clé en
  // cascade) — sa confirmation la nomme. Nulle avant sa première lecture.
  const [fichesHorsDeFrance, setFichesHorsDeFrance] = useState<LectureFichesHorsDeFrance | null>(null)
  // Relue seule après une écriture de la fiche : relire tout l'onglet ferait attendre la fiche sur douze lectures.
  const commencerLaLectureDesFiches = useDerniereLecture()
  const relireFichesHorsDeFrance = useCallback(async () => {
    const courante = commencerLaLectureDesFiches()
    const lues = await lireFichesHorsDeFrance(dossierId)
    if (!courante()) return
    setFichesHorsDeFrance(lues)
  }, [dossierId, commencerLaLectureDesFiches])
  // LES PIÈCES ÉCARTÉES DE L'E-REPORTING (étape e5c), retirées comprises : la fiche d'une pièce candidate les écrit et les
  // reprend. Nulles avant leur première lecture ; relues seules après un écart.
  const [ecartsEreporting, setEcartsEreporting] = useState<LectureComplete<PieceEcarteeEreporting> | null>(null)
  const commencerLaLectureDesEcarts = useDerniereLecture()
  const relireEcartsEreporting = useCallback(async () => {
    const courante = commencerLaLectureDesEcarts()
    const lus = await lireEcarts(dossierId)
    if (!courante()) return
    setEcartsEreporting(lus)
  }, [dossierId, commencerLaLectureDesEcarts])
  // LES DÉCLARATIONS D'E-REPORTING ET LEURS SOURCES (étape e5c) : une pièce dont la fiche est déclarée ne se supprime plus
  // (hypothèse E5-Q6) — la fiche et la suppression le disent avant le clic. Nulles avant leur première lecture.
  const [declarationsEreporting, setDeclarationsEreporting] = useState<LectureDesDeclarations | null>(null)

  // Relit UNE pièce après un geste de sa fiche (désigner, défaire l'exemplaire d'une facture, déclarer ou retirer la
  // déclaration d'une vente hors des factures) : la liste prend la ligne relue, et la fiche ouverte ses deux marques — la
  // désignation et, depuis l'étape VF6e, la déclaration —, seulement elles : le reste de la saisie reste celui de la fiche.
  // Une pièce quittée entre-temps n'est pas déplacée (la fiche n'est remplacée que si elle porte encore cette pièce). Ne
  // rejette jamais : le motif d'un échec revient à la fiche, qui le dit.
  const relirePiece = useCallback(async (pieceId: string): Promise<string | null> => {
    try {
      const { data, error } = await supabase.from('pieces').select('*').eq('id', pieceId).eq('dossier_id', dossierId).maybeSingle()
      if (error) return messageErreur(error, 'lecture refusée par la base')
      if (!data) return 'la pièce n’est plus dans ce dossier'
      const relue: Piece = data
      setPieces((prec) => prec.map((p) => (p.id === relue.id ? relue : p)))
      setEditing((prec) => (prec !== null && prec.id === relue.id
        ? { ...prec, facture_id: relue.facture_id, vente_hors_des_factures: relue.vente_hors_des_factures, updated_at: relue.updated_at }
        : prec))
      return null
    } catch (err) {
      return messageErreur(err, 'lecture impossible')
    }
  }, [dossierId])

  // LES RECHARGEMENTS (relecture du 04/11/2026, D8). `load` enchaînait une vingtaine de lectures entières, l'une après
  // l'autre, remettait « Chargement… » à chaque appel, et repartait en entier après chaque fiche enregistrée — quatre cents
  // rechargements complets de `pieces` pour une année validée à la chaîne. Et rien ne les numérotait : un chargement plus
  // lent écrivait après le suivant, et la liste montrait un instant une pièce validée « à valider ». Désormais :
  //   - les lectures partent ENSEMBLE (`Promise.all`), et rien ne s'écrit avant qu'elles soient toutes revenues ;
  //   - seul le DERNIER chargement lancé écrit : son numéro se compare avant la première écriture ;
  //   - « Chargement… » ne vaut que pour un dossier qui change (l'effet), jamais pour une relecture ;
  //   - une fiche enregistrée ne relit que ce qu'elle a pu changer (`relireLesPieces`) : les pièces, les règles apprises,
  //     les textes lus et les doublons de contenu. Ce groupe a son propre numéro, que partagent `load` et elle : le plus
  //     récent des deux l'écrit.
  const chargementNo = useRef(0)
  const piecesNo = useRef(0)

  // Les trois lectures du groupe que la fiche relit (les pièces, les règles du dossier et du cabinet) s'écrivent DEUX fois,
  // dans `load` et dans `relireLesPieces`, à l'identique : un `lireTout` se lit dans l'entrée de son `Promise.all`, où le
  // scanner des lectures signalées (lecturesSignalees.test.ts) voit le drapeau qu'on en tire.
  //
  // Best-effort, comme les relevés incohérents de la Checklist : l'échec est journalisé, jamais lu
  // comme « aucun doublon » — un écran qui affiche « rien à signaler » sur une lecture refusée dit
  // le contraire de ce qu'il sait.
  const lireLesDoublonsDeTexte = () => chargerDoublonsDeTexte(dossierId).catch((err) => {
    console.error(err)
    return [] as DoublonDeTexte[]
  })

  // Rend ce qu'elle a relu des pièces, qu'elle l'écrive ou non (un chargement plus récent a la main) : une suppression coupée par
  // le réseau s'en tranche (lib/suppressionCoupee.ts).
  async function load(): Promise<PiecesRelues> {
    const no = ++chargementNo.current
    const noPieces = ++piecesNo.current
    // Les quatre états que la fiche relit seuls (la caisse, les factures, les fiches hors de France, les écarts d'e-reporting)
    // prennent ici le numéro de LEUR relecture (PIECES-COURSE-Q1 (A), lib/derniereLecture.ts) : une relecture partie avant ce
    // chargement et revenue après lui n'écrit plus un état plus ancien ; partie après lui, c'est elle qui écrit. Le compteur
    // `chargementNo` reste la garde du chargement entier (coursesDeLecture.test.ts le lit ainsi) ; ces témoins n'en retiennent
    // que leur état.
    const courantes = {
      caisse: commencerLaLectureDeLaCaisse(),
      factures: commencerLaLectureDesFactures(),
      fiches: commencerLaLectureDesFiches(),
      ecarts: commencerLaLectureDesEcarts(),
    }
    const [
      lecturePieces, lectureRapprochees, lectureReglements, lectureVentes, lectureCategories, lectureSousDossiers,
      lectureTiersCategories, lectureTiersCabinet, lectureDeLaCaisse, lectureCommentaires, presence, doublons, lectureFigees,
      lectureVentesEmises, lectureFacturesProposees, lectureCitations, lectureFichesHorsDeFrance, lectureEcarts,
      lectureDeclarations, lectureCitationsLibres, lectureNotesDeFrais,
    ] = await Promise.all([
      // Lues par tranches, triées sur un ordre TOTAL : le plafond de PostgREST ne se signale pas
      // (voir lib/lectureComplete.ts). Tronquée, la liste ne paraît pas vide — elle paraît complète,
      // et les contrôles posés dessus (doublon de contenu, mois en double) se taisent sur le reste.
      lireTout<Piece>((debut, fin) =>
        supabase.from('pieces').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId)
          .order('date_piece', { ascending: false, nullsFirst: false }).order('id').range(debut, fin),
      ),
      // Les mouvements RAPPROCHÉS, et pas seulement ceux qui portent une pièce : un virement qui règle
      // plusieurs pièces n'en porte aucune — elles sont dans ses parts (lib/reglementGroupe.ts), lues juste
      // après. Une pièce payée avec d'autres est rapprochée comme une autre, et le badge doit le dire.
      lireTout<LignePayante>((debut, fin) =>
        supabase.from('lignes_bancaires').select('id, piece_id, date, montant, statut, reglement_groupe, encaissements_de_factures', { count: 'exact' })
          .eq('dossier_id', dossierId)
          .eq('statut', 'rapprochee')
          .order('id').range(debut, fin),
      ),
      lireTout<PartReglee>((debut, fin) =>
        supabase.from('reglements_groupes').select('ligne_bancaire_id, piece_id, montant', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      // Et, pour un dossier basculé, ce que ses virements mixtes paient des exemplaires (étape VF5h), lu avec ses ventes
      // facturées (lib/ventesFactureesLecture.ts) : l'exemplaire qu'un tel virement paie est rapproché comme une autre
      // pièce. Aucun ailleurs — sans facture source, aucun mouvement n'est classé par ses encaissements. Ne rejette jamais :
      // lue en partie, elle revient « incomplète », et le bandeau des listes de référence le dit.
      ventesParLesFactures ? lireLesVentesFacturees(dossierId) : Promise.resolve(null),
      lireTout<Categorie>((debut, fin) =>
        supabase.from('categories').select('*', { count: 'exact' })
          .or(`dossier_id.eq.${dossierId},dossier_id.is.null`).order('ordre').order('id').range(debut, fin),
      ),
      lireTout<SousDossier>((debut, fin) =>
        supabase.from('sous_dossiers').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('ordre').order('nom').order('id').range(debut, fin),
      ),
      // LES RÈGLES APPRISES. Une ligne par arbitrage posé, donc une liste qui ne fait que grandir —
      // et tronquée, elle ne se signale pas : les règles absentes cessent simplement de s'appliquer,
      // et l'opérateur recatégorise à la main un fournisseur qu'il a déjà arbitré dix fois.
      lireTout<TiersCategorie>((debut, fin) =>
        supabase.from('tiers_categories').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      // Même raisonnement, à l'échelle du cabinet : c'est la table qui porte le travail partagé
      // entre dossiers, donc la première des deux à grandir.
      lireTout<TiersCategorieCabinet>((debut, fin) =>
        supabase.from('tiers_categories_cabinet').select('*', { count: 'exact' })
          .order('id').range(debut, fin),
      ),
      // Et la caisse (étape C9b), quand elle se tient : lue en partie, une pièce payée en espèces paraît « non rapprochée ».
      caisseTenue ? lireLaCaisseDuDossier(dossierId, ventesParLesFactures) : Promise.resolve(null),
      // Les précisions portées par le client sur ses dépôts. Chargées ici, en une requête pour tout le
      // dossier, et passées à la ligne : c'est le seul endroit où elles servent vraiment, au moment où
      // l'opérateur choisit une catégorie sans savoir ce qu'est « BOULANGER MARSEILLE ».
      chargerCommentaires(dossierId),
      piecesAvecTexteOcr(dossierId),
      lireLesDoublonsDeTexte(),
      lirePiecesFigees(dossierId),
      lireVentesEmises(dossierId),
      lireLesFacturesProposees(dossierId),
      lireCitationsDeLaRevision(dossierId),
      lireFichesHorsDeFrance(dossierId),
      lireEcarts(dossierId),
      lireDeclarationsEreporting(dossierId),
      lireLesCitationsDesEcrituresLibres(dossierId),
      // Les justificatifs des notes de frais (`garder_piece_d_une_note_de_frais`) : dits avant « Supprimer la sélection ».
      lireTout<{ id: string; piece_id: string | null }>((debut, fin) =>
        supabase.from('notes_de_frais').select('id, piece_id', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
    ])
    const relues: PiecesRelues = { complete: lecturePieces.complete, ids: lecturePieces.lignes.map((p) => p.id) }
    // Avant la première écriture : un chargement lancé depuis a la main.
    if (no !== chargementNo.current) return relues

    if (courantes.caisse()) setLectureCaisse(lectureDeLaCaisse)
    // Le commentaire des règles NOMMAIT le dégât — « les règles absentes cessent simplement de
    // s'appliquer » — au-dessus d'un code qui jetait le drapeau permettant de le voir. Les cinq
    // listes de référence partagent une même conséquence, distincte de celle des pièces : elles ne
    // raccourcissent pas la liste, elles font paraître une pièce MOINS TRAITÉE qu'elle ne l'est
    // (`sousDossierLabel` rend « — » pour un sous-dossier absent, le badge de rapprochement retombe
    // sur « non rapprochée »), ou taisent une catégorie déjà arbitrée.
    setReferencesIncompletes(
      [lectureRapprochees, lectureReglements, lectureCategories, lectureSousDossiers, lectureTiersCategories, lectureTiersCabinet]
        .find((l) => !l.complete)?.motif
        ?? (lectureVentes?.etat === 'incomplete' ? `les ventes facturées du dossier : ${lectureVentes.motif}` : null)
        ?? (lectureDeLaCaisse?.etat === 'incomplete' ? `la caisse du dossier : ${lectureDeLaCaisse.motif}` : null),
    )
    setCommentaires(lectureCommentaires.commentaires)
    setCommentairesIncomplets(lectureCommentaires.motif)
    setFigees(lectureFigees.figees)
    setFigeesIncompletes(lectureFigees.motif)
    setPiecesDesBiens(lectureFigees.piecesDesBiens)
    setVentesEmises(lectureVentesEmises)
    if (courantes.factures()) setFacturesProposees(lectureFacturesProposees)
    setCitations(lectureCitations)
    setCitationsLibres(lectureCitationsLibres)
    setJustificatifsDesNotes(lectureNotesDeFrais.complete
      ? new Set(lectureNotesDeFrais.lignes.flatMap((n) => (n.piece_id === null ? [] : [n.piece_id]))) : null)
    if (courantes.fiches()) setFichesHorsDeFrance(lectureFichesHorsDeFrance)
    if (courantes.ecarts()) setEcartsEreporting(lectureEcarts)
    setDeclarationsEreporting(lectureDeclarations)
    setCategories(lectureCategories.lignes)
    setSousDossiers(lectureSousDossiers.lignes)
    // Le groupe que la fiche relit : écrit seulement si aucune relecture de la fiche n'est partie depuis.
    if (noPieces === piecesNo.current) {
      setPieces(lecturePieces.lignes)
      setLectureIncomplete(lecturePieces.complete ? null : lecturePieces.motif)
      setTiersCategories(lectureTiersCategories.lignes)
      setTiersCategoriesCabinet(lectureTiersCabinet.lignes)
      setAvecTexteOcr(presence.avecTexte)
      setPresenceTexteIncertaine(presence.erreur)
      setDoublonsTexte(doublons)
    }
    // « Rapprochée » dit un MOUVEMENT BANCAIRE (le badge, la fiche) : un paiement par la caisse (étape C9a) n'en est pas un,
    // et ne s'y compte pas — « Payée en espèces » le dit à part (étape C9b, `payeesEnEspeces`).
    const paiementsParLeReleve = paiementsDesPieces(lectureRapprochees.lignes, lectureReglements.lignes,
      lectureVentes?.etat === 'lue' ? lectureVentes.encaissees : [], AUCUN_PAIEMENT_PAR_LA_CAISSE)
    setPiecesRapprochees(new Set(piecesPayees(paiementsParLeReleve)))
    setPiecesRejetees(piecesAuPaiementRejete(paiementsParLeReleve))
    setEntreesDesPaiements({
      lignes: lectureRapprochees.lignes, reglements: lectureReglements.lignes,
      encaissees: lectureVentes?.etat === 'lue' ? lectureVentes.encaissees : [],
      complete: lectureRapprochees.complete && lectureReglements.complete && lectureVentes?.etat !== 'incomplete',
    })
    setLoading(false)
    return relues
  }

  // CE QU'UNE FICHE ENREGISTRÉE A PU CHANGER, ET RIEN D'AUTRE (D8) : la pièce (enregistrée, ajoutée, supprimée), les règles
  // apprises sous son fournisseur, sa présence de texte lu et les doublons de contenu qu'elle fait ou défait. Le reste — les
  // paiements, les citations, ce qu'un exercice validé fige — ne bouge pas par une fiche, ou se relit par son propre geste
  // (la caisse, les factures, les fiches hors de France). Lu ensemble, écrit seulement si rien de plus récent n'est parti.
  async function relireLesPieces(): Promise<PiecesRelues> {
    const no = ++piecesNo.current
    const [lecturePieces, lectureTiersCategories, lectureTiersCabinet, presence, doublons] = await Promise.all([
      lireTout<Piece>((debut, fin) =>
        supabase.from('pieces').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId)
          .order('date_piece', { ascending: false, nullsFirst: false }).order('id').range(debut, fin),
      ),
      lireTout<TiersCategorie>((debut, fin) =>
        supabase.from('tiers_categories').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      lireTout<TiersCategorieCabinet>((debut, fin) =>
        supabase.from('tiers_categories_cabinet').select('*', { count: 'exact' })
          .order('id').range(debut, fin),
      ),
      piecesAvecTexteOcr(dossierId),
      lireLesDoublonsDeTexte(),
    ])
    // Ce qu'elle a relu, rendu à la fiche qu'une suppression coupée tranche (lib/suppressionCoupee.ts), écrit ou non.
    const relues: PiecesRelues = { complete: lecturePieces.complete, ids: lecturePieces.lignes.map((p) => p.id) }
    if (no !== piecesNo.current) return relues
    setPieces(lecturePieces.lignes)
    setLectureIncomplete(lecturePieces.complete ? null : lecturePieces.motif)
    setTiersCategories(lectureTiersCategories.lignes)
    setTiersCategoriesCabinet(lectureTiersCabinet.lignes)
    // Une règle lue en partie se dit comme au chargement ; lue en entier, elle ne fait taire aucun autre manque.
    const reglesIncompletes = [lectureTiersCategories, lectureTiersCabinet].find((l) => !l.complete)?.motif
    if (reglesIncompletes) setReferencesIncompletes(reglesIncompletes)
    setAvecTexteOcr(presence.avecTexte)
    setPresenceTexteIncertaine(presence.erreur)
    setDoublonsTexte(doublons)
    return relues
  }

  // « Chargement… » pour un dossier (ou un réglage) qui change, jamais pour une relecture : la liste reste sous les yeux.
  useEffect(() => {
    setLoading(true)
    load()
  }, [dossierId, ventesParLesFactures, caisseTenue])

  // LES PAIEMENTS PAR LA CAISSE (étape C9b) : aucun le drapeau baissé ; nuls tant que la caisse n'est pas lue en entier pour ce
  // dossier. « Payée en espèces » ne se dit que d'une caisse lue ; la fiche ne propose de reste que sur des paiements tous lus.
  // CALCULÉS UNE FOIS PAR LECTURE (28/11/2026, outils/captures/charge.mjs) : ces calculs sur le dossier entier se refaisaient à
  // chaque rendu — une frappe, une case cochée, un tri —, et sur une année réelle ils coûtaient à eux seuls plus que le rendu.
  // Mêmes fonctions, mêmes entrées : seul le moment du calcul change.
  const paiementsDeLaCaisse = useMemo(() => paiementsDeLaLecture(lectureCaisse, dossierId), [lectureCaisse, dossierId])
  const payeesEnEspeces = useMemo(
    () => (caisseTenue ? piecesPayeesEnEspeces(paiementsDeLaCaisse ?? []) : new Set<string>()), [caisseTenue, paiementsDeLaCaisse])
  const paiementsPourLaFiche = useMemo(() => (entreesDesPaiements?.complete && paiementsDeLaCaisse !== null
    ? paiementsDesPieces(entreesDesPaiements.lignes, entreesDesPaiements.reglements, entreesDesPaiements.encaissees, paiementsDeLaCaisse)
    : null), [entreesDesPaiements, paiementsDeLaCaisse])
  const caisseDeLaFiche: CaisseDeLaPiece | null = caisseTenue && modele !== null
    ? { lecture: lectureCaisse, modele, assujettiTva, paiements: paiementsPourLaFiche, relire: relireLaCaisse }
    : null
  // Les opérations de la caisse, lues EN ENTIER pour ce dossier, ou rien (relecture du 01/11/2026) : « Supprimer la sélection »
  // y voit la pièce qu'un paiement cite, comme sa fiche. Le drapeau baissé, aucune.
  const etatDeLaCaisseDeLOnglet = caisseTenue ? etatDeLaCaisseDeLaFiche(lectureCaisse, dossierId) : null
  const operationsDeLaCaisse = etatDeLaCaisseDeLOnglet?.etat === 'lue' ? etatDeLaCaisseDeLOnglet.donnees.operations : null

  // Un dossier est par client, pas par année (voir Estimation) — les pièces s'accumulent sur plusieurs
  // exercices sans jamais être archivées ailleurs. Le filtre d'exercice ne déplace rien, il joue sur
  // la vraie date du document (date_piece) plutôt que sa date d'ajout dans l'appli.
  const aPiecesSansDate = pieces.some((p) => !p.date_piece)

  // LES DOUBLONS PROBABLES (relecture du 04/11/2026, D1 ; lib/doublonsProbables.ts) : sur le dossier entier, comme les autres
  // badges — c'est ici que la pièce en trop se supprime. Les paiements comptent quand ils sont lus en entier (relevé, parts,
  // ventes facturées, caisse) : deux pièces réglées chacune sont deux achats. Pas lus en entier, aucune pièce ne se dit
  // payée, et le signal en dit plus, jamais moins.
  // Un dossier qui ne tient pas de caisse n'a aucun paiement par elle : ses paiements sont ceux du relevé, lus en entier.
  // Une caisse tenue et pas encore lue en entier : on ne sait pas, et aucune pièce ne se dit payée.
  const paiementsPourLesDoublons = useMemo(() => (!entreesDesPaiements?.complete ? null
    : !caisseTenue
      ? paiementsDesPieces(entreesDesPaiements.lignes, entreesDesPaiements.reglements, entreesDesPaiements.encaissees, AUCUN_PAIEMENT_PAR_LA_CAISSE)
      : paiementsPourLaFiche), [entreesDesPaiements, caisseTenue, paiementsPourLaFiche])
  const doublons = useMemo(
    () => doublonsProbables(pieces, assujettiTva, piecesRegleesPourLesDoublons(paiementsPourLesDoublons)),
    [pieces, assujettiTva, paiementsPourLesDoublons],
  )
  const phraseDesDoublons = (id: string) => {
    const autres = doublons.parPiece.get(id)
    return autres === undefined ? null : phraseDuDoublon(autres, assujettiTva)
  }

  const filteredBase = pieces.filter((p) => {
    if (doublonsSeulement) return doublons.parPiece.has(p.id)
    if (statutFilter !== 'toutes' && p.statut !== statutFilter) return false
    if (sousDossierFilter === 'sans' && p.sous_dossier_id) return false
    if (sousDossierFilter !== 'tous' && sousDossierFilter !== 'sans' && p.sous_dossier_id !== sousDossierFilter) return false
    if (sansDateOnly) return !p.date_piece
    if (anneeFilter !== 'toutes' && (!p.date_piece || anneeDe(p.date_piece) !== anneeFilter)) return false
    return true
  })
  // Sur le dossier entier, pas sur le filtre affiché : c'est l'écran où la pièce se corrige encore,
  // et le montant reste faux quel que soit l'exercice qu'on regarde (voir lib/controles.ts).
  // Comme ses voisins, une fois par liste lue (CHARGE2-Q1) : ce que la LIGNE reçoit d'une carte doit garder son identité d'un rendu
  // à l'autre, pour que la ligne mémoïsée (`LigneDePiece`) ne se refasse que si ce qu'elle montre change.
  const motifTvaParPiece = useMemo(() => new Map(piecesTvaImpossible(pieces).map(({ piece, motif }) => [piece.id, motif])), [pieces])

  // Deux échéances d'un même abonnement dans le même mois, avec un mois voisin vide : l'une des deux
  // porte une date mal lue (voir lib/controles.ts). Sur la LIGNE, comme la TVA impossible, parce que
  // c'est ici que la pièce se corrige — et parce que l'autre écran qui en souffre, le rapprochement
  // bancaire, ne sait dire que « plusieurs pièces possibles », c'est-à-dire le symptôme.
  // Le même document déposé deux fois sous deux fichiers différents — ce que l'empreinte du FICHIER
  // ne peut pas voir (voir lib/doublonsTexte.ts). Sur la ligne, comme les deux autres badges : c'est
  // ici qu'on ouvre les deux pièces pour décider laquelle supprimer.
  const doublonParPiece = useMemo(() => {
    const parPiece = new Map<string, number>()
    for (const doublon of doublonsTexte) {
      for (const id of doublon.pieceIds) parPiece.set(id, doublon.pieceIds.length + doublon.documentIds.length)
    }
    return parPiece
  }, [doublonsTexte])

  // LES DEUX BADGES QUI MANQUAIENT. Cinq contrôles de la famille « donnée démontrée fausse »
  // envoient l'opérateur ici depuis la Checklist (`cible: 'pieces'`), et trois seulement marquaient
  // la ligne. Les deux autres — date postérieure au dépôt, devise non convertie — annonçaient donc
  // « 1 pièce, corrigez-la » puis renvoyaient vers une liste où RIEN ne la désigne. C'est le défaut
  // déjà nommé pour `doublon-texte` : un point qui compte et ne montre pas se paie en crédit, et
  // l'opérateur cesse de croire le suivant.
  // Sur le dossier entier comme ses voisins, jamais sur le filtre affiché : une date fausse range
  // justement la pièce dans un exercice où on ne la cherche pas.
  const dateImpossibleParPiece = useMemo(() => new Map(
    piecesADateImpossible(pieces).map(({ piece, date, borne }) => [piece.id, { date, borne }]),
  ), [pieces])
  // Les factures sources de leur vente, lues avec le pont (étape VF6e) : l'exemplaire d'une facture source ne compte nulle
  // part, et son badge « Devise non convertie » se tait comme le point de la Checklist qui y envoie (étape VF6a). Le pont
  // pas encore revenu ou lu en partie, le badge garde la règle d'hier, sur toutes les pièces : il en montre plus que la
  // Checklist n'en compte, jamais moins.
  const sourcesLues = useMemo(() => (ventesEmises === null ? null : sourcesDuPont(ventesEmises)), [ventesEmises])
  const deviseNonConvertieIds = useMemo(
    () => new Set(piecesDeviseNonConvertie(pieces, sourcesLues ?? SOURCES_NON_LUES).map((piece) => piece.id)), [pieces, sourcesLues])

  // LA PIÈCE JUMELLE ET LA VENTE COMPTÉE DEUX FOIS (ligne 28.6), sur le dossier entier comme la Checklist, qui y envoie
  // l'opérateur : « Comptée deux fois » se corrige ici, en ne gardant qu'une pièce. Muettes sur une lecture partielle des
  // pièces, des factures émises ou de leurs transmissions — une facture non lue ferait passer une pièce dont les preuves
  // se contredisent pour la jumelle d'une autre, et une pièce non lue tairait le double —, le bandeau disant pourquoi.
  // PAR RÉGIME (étape VF6e) : la bascule du dossier et ses factures sources — l'exemplaire d'une facture source, la pièce à
  // désigner dans un dossier basculé, la vente déclarée hors des factures (lib/ventesJumelles.ts).
  // Une fois par lecture (CHARGE2-Q1) : la marque d'une pièce est un objet que sa ligne reçoit.
  const marqueParPiece = useMemo(() => {
    const jumelles = ventesEmises && sourcesLues !== null && lectureIncomplete === null
      ? jumellesDuDossier(ventesEmises.factures, ventesEmises.transmissions, pieces)
      : null
    return jumelles && ventesEmises && sourcesLues !== null
      ? marquesDesPieces(ventesEmises.factures, jumelles, { dossierBascule: ventesParLesFactures, sources: sourcesLues }, pieces)
      : new Map<string, MarqueDeLaPiece>()
  }, [ventesEmises, sourcesLues, lectureIncomplete, pieces, ventesParLesFactures])

  // CE QUE LA GARDE G3 REFUSERAIT À « VALIDER LA SÉLECTION » (étape VF6d ; lib/lotsDeLaJumelleInversee.ts). Dans un dossier
  // basculé, une pièce de vente qui devient validée est l'exemplaire de la facture que le pont prouve, ou désignée, ou
  // déclarée vente hors des factures de l'application : sinon la base la refuse — et avec elle la sélection ENTIÈRE, qui part
  // en une mise à jour. Jugé avant le clic, sur les factures émises validées et le pont lus en entier ; pas encore revenus ou
  // lus en partie, une pièce de vente ne part pas, et l'écran dit quelle lecture manque. Rien ne change ailleurs.
  const jugeDeValidation = jugeDeLaValidation(ventesParLesFactures, facturesProposees, ventesEmises, pieces)
  // La sélection telle que la validation l'envoie (relecture du 04/11/2026, D7 ; lib/validationDeLaSelection.ts) : les pièces
  // lues, dans l'ordre de la sélection. Ce qui n'a pas de montant lu, et ce que G3 refuserait, est ÉCARTÉ et nommé avant le
  // clic ; ce qui part mais mérite un regard — sans catégorie (VALSEL-Q1, par la règle du point de la Vue d'ensemble), sans
  // date, de confiance basse, en doublon probable — se nomme dans la confirmation. Le nombre du bouton est celui qui part.
  const selectionLue = [...selected].flatMap((id) => {
    const p = pieces.find((x) => x.id === id)
    return p !== undefined ? [p] : []
  })
  const validationDeLaSelection = selectionDeLaValidation(selectionLue, jugeDeValidation, doublons.parPiece,
    // Les factures sources lues en entier, comme le point ; sinon, un dossier qui n'a pas basculé n'en a aucune (la base les y
    // refuse) : ce vide-là est une affirmation.
    { piecesDesBiens, sources: sourcesLues ?? (ventesParLesFactures ? null : AUCUNE_FACTURE_SOURCE) })
  const ecartesDeLaSelection = validationDeLaSelection.ecartees
  // Le nombre du bouton est celui qui part, sur la sélection LUE (relecture du 12/12/2026) : une pièce déjà validée ne part pas,
  // et un identifiant que la liste relue ne rend plus (supprimé ailleurs) ne se compte pas.
  const nbSelectionLue = selectionLue.length
  const nbAValider = validationDeLaSelection.aValider.length
  const dejaValideesDeLaSelection = phraseDesDejaValidees(validationDeLaSelection.dejaValidees.length)

  const moisSuspectParPiece = useMemo(() => {
    const parPiece = new Map<string, string>()
    for (const trouve of moisEnDoubleSurAbonnement(pieces)) {
      for (const piece of trouve.pieces) {
        parPiece.set(piece.id, `Deux échéances « ${trouve.tiers.replace(/\n/g, ' ')} » de ${formatMoney(trouve.montant)} en ${trouve.mois}, aucune en ${trouve.moisProbable} — l'une des deux est probablement de ${trouve.moisProbable}.`)
      }
    }
    return parPiece
  }, [pieces])

  // "À valider" seulement : les pièces à faible confiance d'extraction remontent en premier — ce sont
  // celles qui ont le plus de chances d'avoir un champ faux, donc celles qui méritent d'être regardées
  // avant les autres plutôt que de tout revérifier au même niveau d'attention (voir Piece.confiance).
  // Tri stable (Array.sort) : à confiance égale, l'ordre par date d'origine est conservé.
  //
  // Une TVA impossible passe AVANT la confiance basse, et pas au même rang : la confiance est un
  // pronostic de l'extraction sur elle-même — souvent « haute » sur les pièces fausses, c'est tout le
  // problème — là où l'impossibilité est démontrée. Un doute ne prime pas sur une certitude.
  //
  // ET LA PIÈCE QUE RIEN N'A LUE PASSE EN TÊTE (relecture du 04/11/2026, D5) : sans aucun montant, elle est entièrement à
  // saisir — et sa confiance nulle, qui n'avait pas de rang, la rangeait APRÈS les « haute ». Une confiance nulle prend le
  // rang de « basse » : rien n'a confirmé la pièce (`rangSousAValider`, lib/lectureDesPieces.ts).
  const prioriteDe = (p: Piece) =>
    // Même rang que la TVA impossible, et pour la même raison : ce n'est pas un pronostic mais une
    // impossibilité démontrée — un abonnement mensuel ne facture pas deux fois le même mois en
    // laissant le mois d'à côté vide.
    // Une vente comptée deux fois aussi : c'est démontré, par les preuves du pont.
    rangSousAValider(p, motifTvaParPiece.has(p.id) || moisSuspectParPiece.has(p.id) || doublonParPiece.has(p.id)
      || marqueParPiece.get(p.id)?.genre === 'double')
  const trie = statutFilter === 'a_valider'
    ? [...filteredBase].sort((a, b) => prioriteDe(a) - prioriteDe(b))
    : filteredBase
  // Pièces du dossier entier, pas seulement du filtre affiché : ce sont elles qui n'entrent dans
  // aucun pack, et l'oubli ne dépend pas de l'exercice qu'on regarde au moment du clic. Le bouton
  // annonce le nombre, donc ce qu'il va traiter reste explicite.
  const piecesIncompletes = piecesARelire(pieces, avecTexteOcr)
  const tiersConnus = [...new Set(pieces.map((p) => p.tiers).filter((t): t is string => !!t))]
  const categorieLabel = (id: string | null) => categories.find((c) => c.id === id)?.libelle ?? '—'
  // Cherchable = ce qui est lisible sur la ligne. Le montant TTC en fait partie : retrouver « 192 »
  // parmi des dizaines de factures d'un même fournisseur est un usage courant.
  // Une fois par lecture (CHARGE2-Q1) : le fil d'une pièce est un tableau que sa ligne reçoit ; vide, toujours le même.
  const commentairesParPiece = useMemo(() => commentairesParCible(commentaires), [commentaires])
  const filDeLaPiece = (id: string): PieceCommentaire[] => commentairesParPiece.get(`piece:${id}`) ?? AUCUN_COMMENTAIRE

  // Le texte des précisions entre dans la recherche : c'est souvent le seul endroit où figure ce
  // qu'était vraiment l'achat, quand ni le nom du fichier ni le tiers lu par l'OCR ne le disent. Et le numéro de la
  // facture émise qu'une pièce porte, que sa pastille affiche : « F2026-0007 », lu dans le détail de la Checklist,
  // retrouve ses pièces.
  const filtered = trie.filter((p) =>
    correspondALaRecherche(
      [p.nom_fichier, p.tiers, categorieLabel(p.categorie_id), p.type_piece, p.date_piece,
       p.date_piece ? formatDate(p.date_piece) : null, p.montant_ttc,
       ...filDeLaPiece(p.id).map((c) => c.texte), ...(marqueParPiece.get(p.id)?.numeros ?? [])],
      rechercheDifferee,
    ),
  )

  const sousDossierLabel = (id: string | null) => sousDossiers.find((s) => s.id === id)?.nom ?? '—'

  // LE TRI CHOISI PAR UN CLIC SUR UN EN-TÊTE (16/11/2026). L'ordre d'origine est celui d'au-dessus — sous « À valider »,
  // la pièce non lue et les impossibilités démontrées en tête (`prioriteDe`) — ; un tri choisi le remplace tant qu'il est
  // actif, et le troisième clic le rétablit. Il ne fait qu'ORDONNER : la sélection, « Tout sélectionner » et le compteur
  // de la recherche restent sur `filtered`, les mêmes lignes quel que soit le tri ; la fiche suit `affichees`.
  const statutDuTri = (p: Piece) => p.statut !== 'validee' ? 'a_valider'
    : piecesRejetees.has(p.id) && !payeesEnEspeces.has(p.id) ? 'rejete'
      : piecesRapprochees.has(p.id) ? 'rapprochee'
        : payeesEnEspeces.has(p.id) ? 'especes' : 'non_rapprochee'
  const colonnesTri: ColonneTriable<Piece>[] = [
    { cle: 'date', libelle: 'Date', type: 'date', valeur: (p) => p.date_piece },
    { cle: 'tiers', libelle: 'Tiers', type: 'texte', valeur: (p) => p.tiers },
    { cle: 'categorie', libelle: 'Catégorie', type: 'texte', valeur: (p) => p.categorie_id ? categorieLabel(p.categorie_id) : null },
    { cle: 'sousDossier', libelle: 'Sous-dossier', type: 'texte', valeur: (p) => p.sous_dossier_id ? sousDossierLabel(p.sous_dossier_id) : null },
    { cle: 'montant', libelle: 'Montant TTC', type: 'montant', valeur: (p) => p.montant_ttc },
    { cle: 'confiance', libelle: 'Confiance', type: 'rang', valeur: (p) => p.confiance, ordre: ['basse', 'moyenne', 'haute'] },
    { cle: 'statut', libelle: 'Statut', type: 'rang', valeur: statutDuTri, ordre: ['a_valider', 'rejete', 'non_rapprochee', 'especes', 'rapprochee'] },
  ]
  const affichees = trierLignes(filtered, colonnesTri, tri)

  function afficherPiece(p: Piece | null) {
    pieceOuverte.current = p?.id ?? null
    ficheModifiee.current = false
    setEditing(p)
  }

  // Ouvrir une pièce — une ligne cliquée, « précédente », « suivante » : la fiche affichée est
  // consultée d'abord, une saisie non enregistrée ne part pas sans un mot.
  function ouvrirPiece(p: Piece) {
    if (panneauPiece.ouvert && editing && editing.id !== p.id && !confirmerAbandon()) return
    if (!panneauPiece.ouvrir()) return
    afficherPiece(p)
  }

  function fermerFiche() {
    if (panneauPiece.fermer()) afficherPiece(null)
  }

  // LA FICHE DEMANDÉE PAR LA VUE D'ENSEMBLE (BOR6T-Q2 (A), lib/ficheDemandee.ts) : un bordereau déjà déposé, nommé par sa date de
  // dépôt, ouvre ici sa fiche une fois la liste lue — la suppression y reste le geste confirmé de toujours. La demande se rend
  // aussitôt (une seule ouverture) ; introuvable dans la liste lue, l'onglet le dit. La fiche dit « hors de la liste affichée »
  // quand l'exercice choisi ne la montre pas : rien ne change l'exercice à la place du cabinet.
  const [demandeIntrouvable, setDemandeIntrouvable] = useState(false)
  useEffect(() => {
    const demande = demandePour(ficheDemandee, dossierId, 'piece')
    if (demande === null || loading) return
    onFicheDemandeePrise?.()
    const p = pieces.find((x) => x.id === demande.id)
    setDemandeIntrouvable(p === undefined)
    if (p !== undefined) ouvrirPiece(p)
  }, [ficheDemandee, loading, pieces, dossierId])

  // Après une validation, la prochaine pièce À VALIDER de la liste affichée — après celle-ci, puis en
  // reprenant du début : le geste de la maquette, valider à la chaîne sans revenir à la liste. Plus
  // aucune, la fiche se ferme. Et rien ne bouge si l'opérateur a déjà ouvert une autre pièce pendant
  // l'enregistrement : la réponse arrive alors pour une fiche qui n'est plus là.
  function apresValidation(pieceId: string) {
    if (pieceOuverte.current !== pieceId) return
    const i = affichees.findIndex((p) => p.id === pieceId)
    const ordre = i === -1 ? affichees : [...affichees.slice(i + 1), ...affichees.slice(0, i)]
    const suivante = ordre.find((p) => p.id !== pieceId && p.statut === 'a_valider')
    if (suivante) afficherPiece(suivante)
    else fermerFiche()
  }

  // La fiche ne montre qu'une pièce qui existe encore : supprimée par la sélection de la liste —
  // chose possible maintenant que la liste reste cliquable à côté —, elle ne pourrait plus
  // s'enregistrer, et une mise à jour qui ne touche aucune ligne ne lève rien.
  const ficheVisible = editing !== null && panneauPiece.ouvert && pieces.some((p) => p.id === editing.id)
  // Le RENDU par tranches (lib/useTranchesDuTableau.ts) : `affichees` reste entière pour la fiche, la sélection et les comptes ;
  // seules ses premières lignes se rendent, la fiche ouverte toujours comprise.
  const rangOuvert = editing ? affichees.findIndex((p) => p.id === editing.id) : -1
  const tranches = useTranchesDuTableau(affichees, dossierId, ficheVisible ? rangOuvert : -1)
  const navigationFiche = {
    position: rangOuvert === -1 ? 'Justificatif hors de la liste affichée' : `Justificatif ${rangOuvert + 1} sur ${affichees.length}`,
    precedente: rangOuvert > 0 ? () => ouvrirPiece(affichees[rangOuvert - 1]) : null,
    suivante: rangOuvert !== -1 && rangOuvert < affichees.length - 1 ? () => ouvrirPiece(affichees[rangOuvert + 1]) : null,
  }

  // Le texte lu ne se charge qu'au clic : garder les quatre-vingts textes d'un dossier en mémoire
  // pour qu'un seul soit lu coûterait à chaque ouverture d'onglet ce qu'on ne consulte qu'une fois.
  async function basculerTexteOcr(pieceId: string) {
    if (ocrOuvert?.pieceId === pieceId) { setOcrOuvert(null); return }
    // Affiché tout de suite en « chargement », sinon un document de plusieurs pages laisse la ligne
    // muette assez longtemps pour qu'on reclique.
    setOcrOuvert({ pieceId, lu: false, texte: null, erreur: null })
    const { texte, erreur } = await texteOcrDeLaPiece(pieceId)
    setOcrOuvert((actuel) => (actuel?.pieceId === pieceId ? { pieceId, lu: true, texte, erreur } : actuel))
  }

  // Catégorie suggérée pour une pièce pas encore catégorisée, d'après son tiers — règle du dossier ou
  // du cabinet déjà apprise (voir lib/tiersCategories.ts). Juste un aperçu tant que rien n'est
  // appliqué : la pièce garde categorie_id à null jusqu'au clic explicite ci-dessous ou dans la fiche.
  const suggestionPour = (p: Piece): string | null => {
    if (p.categorie_id || !p.tiers) return null
    return suggererCategorie(p.tiers, tiersCategories, tiersCategoriesCabinet)
  }
  // Une pièce figée garde sa catégorie, même absente — celle d'un bien dont l'acquisition est validée : les lots ne
  // la proposent pas, la base refuserait de l'écrire.
  const piecesCategorisables = pieces.filter((p) => !figees.has(p.id))
  const piecesAvecSuggestion = piecesCategorisables.filter((p) => suggestionPour(p) !== null)

  // Fournisseurs distincts encore à arbitrer — c'est le vrai volume de travail restant, bien plus
  // parlant que le nombre de pièces : sur un import réel, 58 pièces ne portaient que 28 tiers.
  const groupesACategoriser = grouperParTiers(piecesCategorisables, categories, tiersCategories, tiersCategoriesCabinet)
  // categories-dossier#3 : les règles, les catégories ou les pièces figées lues en partie, les deux lots se retiennent — une
  // règle non lue serait remplacée en silence par l'upsert de la fenêtre, une catégorie non lue écrite sans se montrer, une
  // pièce figée prise dans un lot que la base arrête au milieu. Une lecture partielle ne commande aucune écriture.
  const lotsRetenus = referencesIncompletes !== null || figeesIncompletes !== null
    ? 'Les listes de référence ou les pièces figées du dossier ont été lues en partie : rechargez la page avant de catégoriser en lot.'
    : null

  // Un seul clic pour reprendre, sur toutes les pièces sans catégorie, la correspondance déjà connue
  // pour leur tiers — sans passer par chaque fiche une par une. Ne fait rien sur les pièces sans
  // correspondance connue : elles restent à catégoriser à la main comme avant.
  async function appliquerSuggestions() {
    if (suggestionsEnCours.current || piecesAvecSuggestion.length === 0 || lotsRetenus !== null) return
    // Posé AVANT le premier `await`, relâché après la relecture.
    suggestionsEnCours.current = true
    setApplyingSuggestions(true)
    try {
      await appliquerLesSuggestionsSousVerrou()
    } finally {
      suggestionsEnCours.current = false
      setApplyingSuggestions(false)
    }
  }
  async function appliquerLesSuggestionsSousVerrou() {
    // Les résultats sont GARDÉS : jetés, une pièce refusée restait sans catégorie au milieu des autres,
    // sans un mot, et l'opérateur la croyait servie par le clic qu'il venait de faire.
    // Sur une pièce encore sans catégorie seulement, et la ligne rendue lue (audit du 28/11/2026) : la suggestion a été
    // jugée sur la liste LUE, et une catégorie posée depuis, dans un autre onglet, était écrasée sans un mot ; une mise à jour
    // que la base n'applique pas ne lève rien.
    const resultats = await Promise.all(
      piecesAvecSuggestion.map((p) => supabase.from('pieces').update({ categorie_id: suggestionPour(p) })
        .eq('id', p.id).is('categorie_id', null).select('id').maybeSingle()),
    )
    await load()
    // UNE RÉPONSE PERDUE N'EST PAS UN REFUS (relecture adverse du câblage des gestes d'une pièce, 12/12/2026) : la mise à jour a
    // pu s'écrire sans que sa réponse revienne. Comptée à part, jamais « n’a pas reçu sa catégorie ».
    const coupure = resultats.find((r) => r.error && estUneCoupureDuReseau(r.error))?.error ?? null
    const coupees = resultats.filter((r) => r.error && estUneCoupureDuReseau(r.error)).length
    const echecs = resultats.flatMap((r) => (r.error
      ? (estUneCoupureDuReseau(r.error) ? [] : [messageErreur(r.error, 'refus de la base')])
      : r.data ? [] : ['catégorisée depuis la lecture, ou écartée par la base']))
    const phrases = [
      coupure === null ? null : gesteDuCabinetCoupe(coupure,
        `${accorder(coupees, 'pièce')} sur ${resultats.length} ${coupees >= 2 ? 'ont peut-être reçu leur' : 'a peut-être reçu sa'} catégorie`),
      echecs.length === 0 ? null
        : `${accorder(echecs.length, 'pièce')} sur ${resultats.length} ${echecs.length >= 2 ? 'n’ont pas reçu leur' : 'n’a pas reçu sa'} catégorie : ${[...new Set(echecs)].join(' ; ')}.`,
    ].filter((p) => p !== null)
    if (phrases.length > 0) window.alert(phrases.join('\n\n'))
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // LES GESTES D'UNE LIGNE, D'IDENTITÉ STABLE (CHARGE2-Q1, 30/11/2026) : la ligne mémoïsée (`LigneDePiece`) ne se refait que si ce
  // qu'elle montre change — une frappe dans la recherche, la fiche ouverte sur une autre ligne, une case cochée ne refont plus les
  // deux cents lignes rendues. Ses gestes appellent ceux du DERNIER rendu, comme hier les fonctions fléchées de la ligne : la
  // garde de la fiche, le panneau et la pièce affichée sont ceux qu'on lit au moment du clic.
  const gestesDuDernierRendu = useRef({ ouvrirPiece, toggleSelect, basculerTexteOcr })
  useLayoutEffect(() => { gestesDuDernierRendu.current = { ouvrirPiece, toggleSelect, basculerTexteOcr } })
  const gestesDesLignes = useMemo((): GestesDUneLigne => ({
    ouvrir: (p) => gestesDuDernierRendu.current.ouvrirPiece(p),
    cocher: (id) => gestesDuDernierRendu.current.toggleSelect(id),
    basculerTexte: (id) => { void gestesDuDernierRendu.current.basculerTexteOcr(id) },
  }), [])

  // Les pièces que G3 refuserait ne partent pas (`validationDeLaSelection`) : l'écran les a dites avant le clic, et elles
  // restent sélectionnées après lui, à valider.
  async function validateSelection() {
    if (validationEnCours.current) return
    const ids = validationDeLaSelection.aValider.map((p) => p.id)
    if (ids.length === 0) return
    // Posé AVANT le `try` et la confirmation : un second clic du même rendu ne rouvre pas une seconde fenêtre, et n'envoie rien.
    validationEnCours.current = true
    try {
      // Ce qui part et mérite un regard — sans catégorie, sans date, de confiance basse, en doublon probable — se nomme ici, avant l'envoi
      // (lib/validationDeLaSelection.ts) ; Annuler n'envoie rien. Rien à nommer : l'envoi part comme hier.
      const confirmation = confirmationDeLaSelection(ids.length, validationDeLaSelection.aSignaler)
      if (confirmation !== null && !window.confirm(confirmation)) return
      // Sur les pièces encore « à valider » seulement, et les lignes rendues lues (audit du 28/11/2026) : la sélection a été
      // jugée sur la liste LUE, et une pièce validée ou retirée depuis, ou que la base écarte, passait pour validée.
      // Le compte se demande avec les lignes (`lecturesPaginees.test.ts`) : au-delà du plafond de PostgREST, les lignes rendues
      // seraient tronquées, et le compte dit seul combien ont été écrites.
      // Par tranches (`TRANCHE_DE_VALIDATION`) ; la première refusée ou coupée arrête le lot, qui dit combien sont validées.
      const ecrites = new Set<string>()
      let nombreValidees = 0
      let manquantes = 0
      let error: unknown = null
      for (let debut = 0; debut < ids.length; debut += TRANCHE_DE_VALIDATION) {
        const tranche = ids.slice(debut, debut + TRANCHE_DE_VALIDATION)
        const reponse = await supabase.from('pieces').update({ statut: 'validee' }, { count: 'exact' })
          .in('id', tranche).eq('statut', 'a_valider').select('id')
        if (reponse.error) { error = reponse.error; break }
        for (const v of reponse.data ?? []) ecrites.add(v.id)
        // Sans compte rendu, aucune n'est réputée validée ; sinon le compte fait foi, les lignes rendues désignant les restées.
        nombreValidees += reponse.count ?? 0
        manquantes += reponse.count == null ? tranche.length : tranche.length - reponse.count
      }
      // Refusée, la sélection est GARDÉE : vidée, il faudrait la refaire pièce par pièce pour réessayer.
      if (error) {
        // Une connexion coupée ne se dit pas « n'a pas pu être validée » : la base a pu écrire (`echecDuGeste`).
        window.alert(ecrites.size === 0 && nombreValidees === 0
          ? finDePhrase(echecDuGeste('La sélection n’a pas pu être validée', error, 'refus de la base'))
          : phraseDeLaValidationArretee(nombreValidees, ids.length, echecDuGeste('La tranche suivante n’a pas pu être validée', error, 'refus de la base')))
        // Celles que la base a rendues validées sortent de la sélection ; les autres restent, pour réessayer.
        if (ecrites.size > 0) setSelected(new Set([...selected].filter((id) => !ecrites.has(id))))
      } else {
        const nonEcrites = ids.filter((id) => !ecrites.has(id))
        if (manquantes > 0) window.alert(phraseDesPiecesNonValidees(manquantes, ids.length))
        const restees = new Set([...ecartesDeLaSelection.map((e) => e.piece.id), ...nonEcrites])
        setSelected(new Set([...selected].filter((id) => restees.has(id))))
      }
      await load()
    } finally {
      validationEnCours.current = false
    }
  }

  // Toutes les lignes filtrées cochées, pas « autant de cochées que de lignes » (relecture du 12/12/2026) : trois pièces cochées
  // sous un autre filtre, puis trois autres lignes affichées, et le bouton disait « Tout désélectionner » sans qu'aucune ne le soit.
  const toutesCochees = filtered.length > 0 && filtered.every((p) => selected.has(p.id))
  function toggleSelectAll() {
    if (toutesCochees) {
      setSelected(new Set())
    } else {
      setSelected(new Set(filtered.map((p) => p.id)))
    }
  }

  // Suppression ligne par ligne (pas un `.in()` groupé) : l'échec sur une pièce ne doit pas empêcher
  // de supprimer le reste de la sélection, juste être compté à part.
  //
  // LE MOTIF D'ORIGINE ÉTAIT FAUX, ET SON MESSAGE ENVOYAIT CHERCHER UN LIEN QUI NE BLOQUE RIEN. Il
  // annonçait une contrainte de clé étrangère (23503) « rapprochement bancaire ou pack déjà généré ».
  // Mesuré le 23/09/2026, les clés entrantes de `pieces` étaient en SET NULL ou CASCADE, et `packs` n'en
  // avait aucune : « retire d'abord ce lien » ne désignait rien, pendant que la vraie conséquence — le
  // rapprochement bancaire défait en silence — n'était nommée nulle part. Deux clés refusent depuis, et
  // chacune a ses mots : celle d'un paiement de la caisse (`on delete restrict`, relecture du 01/11/2026)
  // et celle d'une écriture libre qui cite la pièce (NO ACTION, EL2 ; ELQ8Q1-Q1 (A)), dites avant le clic
  // quand leur lecture est entière, traduites après sinon.
  //
  // Le compte reste (un refus RLS, une coupure), mais il RAPPORTE sa raison au lieu de l'inventer.
  //
  // UNE PIÈCE FIGÉE NE SE SUPPRIME PLUS (`garder_piece_validee`) : elle est écartée de la sélection, et la
  // confirmation le dit, plutôt que d'envoyer une suppression que la base refuserait une à une.
  //
  // ET ELLE RETIRAIT LES FICHIERS D'UNE PIÈCE QUE LA BASE N'AVAIT PAS SUPPRIMÉE (09/10/2026). PostgREST rend une
  // suppression qui ne touche aucune ligne comme un succès — la policy a écarté la ligne, ou un autre onglet l'a déjà
  // retirée — : la ligne restée désignait alors un fichier disparu. Elle prend donc la forme de
  // `DocumentsTab.supprimerSelection` : la ligne supprimée se LIT avant de retirer ses fichiers, le bilan se compte
  // (`lib/bilanSuppression.ts`), et un verrou empêche un second clic de relancer la boucle sur les mêmes pièces.
  async function supprimerUnePiece(piece: Piece): Promise<string | null | { coupure: true }> {
    const { data, error } = await supabase.from('pieces').delete().eq('id', piece.id).select('id').maybeSingle()
    // Une réponse perdue n'est pas un refus (relecture adverse du 12/12/2026) : la pièce est peut-être partie. Le lot s'arrête, et
    // la liste relue tranche (`deleteSelection`).
    if (error && estUneCoupureDuReseau(error)) return { coupure: true }
    // La pièce qu'un paiement de la caisse cite, partie sur une caisse lue en partie (relecture du 01/11/2026) : le refus de la
    // base sous les mots de l'écran, qui nomment le remède.
    // Et celle qu'une écriture libre cite, partie sur une lecture des écritures libres partielle (ELQ8Q1-Q1 (A)) : la clé des
    // écritures libres refuse, sous les mots de l'écran.
    if (error) {
      return refusDeSuppressionParLaCaisse(error) ?? refusDeSuppressionParUneEcritureLibre(error)
        ?? messageErreur(error, 'suppression refusée par la base')
    }
    if (!data) return AUCUNE_PIECE_SUPPRIMEE
    // Ses DEUX fichiers quand elle en a deux (voir lib/fichiersPiece.ts) : la version lisible d'une facture reçue en
    // XML, laissée seule, ne serait plus désignée par rien.
    // Et seulement ceux qu'aucun document ni aucune AUTRE pièce du dossier ne désigne encore (relecture du 12/12/2026), comptés
    // après la suppression de la ligne : la pièce née de « C'est une facture » partage le fichier du document tant qu'il n'est
    // pas retiré, et une seconde conversion d'avant le refus a pu en faire une seconde pièce (lib/fichierEncoreDesigne.ts).
    const fichiers = await fichiersQuiPeuventPartir(dossierId, fichiersDeLaPiece(piece), ['documents_divers', 'pieces'], 'PiecesTab')
    if (fichiers.length > 0) await retirerFichiers('pieces', fichiers, 'PiecesTab', dossierId)
    return null
  }

  async function deleteSelection() {
    if (suppressionEnCours.current) return
    // Ce qui est vraiment dans la liste : un identifiant resté sélectionné après une relecture qui ne le rend plus n'a
    // rien à supprimer — et sans sa ligne, ses fichiers ne seraient pas connus.
    const selection = pieces.filter((p) => selected.has(p.id))
    if (selection.length === 0) return
    const nonFigees = selection.filter((p) => !figees.has(p.id))
    const nbFigees = selection.length - nonFigees.length
    // UNE PIÈCE CITÉE PAR LA RÉVISION NE SE SUPPRIME PLUS NON PLUS (`garder_source_citee`) : écartée de la sélection,
    // chacune nommée avec la phrase de la base — la décision qui la cite —, plutôt qu'un refus de la base pièce par pièce. Ni
    // une pièce qu'une écriture libre cite (ELQ8Q1-Q1 (A)) : écartée de même, nommée sous la référence de l'écriture.
    const citees = nonFigees.flatMap((p) => {
      const refus = refusDeSuppressionDUnePiece(p.id, citations, citationsLibres)
      return refus === null ? [] : [{ piece: p, refus }]
    })
    // UNE PIÈCE DONT LA FICHE EST DÉCLARÉE NE SE SUPPRIME PLUS NON PLUS (hypothèse E5-Q6, `garder_piece_declaree`) : écartée de
    // la sélection, chacune nommée avec la phrase de la base — la période d'e-reporting qui la porte. Lues en partie, les
    // fiches et les déclarations ne disent rien d'elle : la confirmation le dit plutôt que de se taire.
    const declarees = nonFigees.flatMap((p) => {
      if (citees.some((c) => c.piece.id === p.id)) return []
      const d = pieceDeclaree(p.id, fichesHorsDeFrance, declarationsEreporting)
      return d?.sait ? [{ piece: p, refus: d.message }] : []
    })
    // UNE PIÈCE QU'UN PAIEMENT DE LA CAISSE CITE NE SE SUPPRIME PLUS NON PLUS (relecture du 01/11/2026 ; la clé `on delete restrict`
    // de l'opération) : écartée de la sélection quand la caisse est lue en entier, chacune nommée avec la phrase de sa fiche
    // (`suppressionRetenueParLaCaisse`). Lue en partie, on ne sait pas : la suppression part, et le bilan dit le refus de la
    // base sous ses mots à elle (`refusDeSuppressionParLaCaisse`), plutôt qu'un « ne se modifie pas » qui ne nomme rien.
    const payeesParLaCaisse = operationsDeLaCaisse === null ? [] : nonFigees.flatMap((p) => {
      if (citees.some((c) => c.piece.id === p.id) || declarees.some((d) => d.piece.id === p.id)) return []
      const refus = suppressionRetenueParLaCaisse(p.id, operationsDeLaCaisse)
      return refus === null ? [] : [{ piece: p, refus }]
    })
    // LE JUSTIFICATIF D'UNE NOTE DE FRAIS NE SE SUPPRIME PAS NON PLUS tant qu'une note le cite (B7) : écarté quand les notes sont
    // lues en entier, nommé sous la phrase de la base. Lues en partie, on ne sait pas : la suppression part, la confirmation le dit.
    const justificatifs = justificatifsDesNotes === null ? [] : nonFigees.flatMap((p) => {
      if (citees.some((c) => c.piece.id === p.id) || declarees.some((d) => d.piece.id === p.id)
        || payeesParLaCaisse.some((c) => c.piece.id === p.id)) return []
      return justificatifsDesNotes.has(p.id) ? [{ piece: p, refus: REFUS_DU_JUSTIFICATIF_D_UNE_NOTE }] : []
    })
    const aSupprimer = nonFigees.filter((p) => !citees.some((c) => c.piece.id === p.id) && !declarees.some((d) => d.piece.id === p.id)
      && !payeesParLaCaisse.some((c) => c.piece.id === p.id) && !justificatifs.some((j) => j.piece.id === p.id))
    const listeDesJustificatifs = justificatifs.slice(0, 5).map((j) => `• ${j.piece.nom_fichier} — ${j.refus}`).join('\n')
      + (justificatifs.length > 5 ? `\n… et ${accorder(justificatifs.length - 5, 'autre')}` : '')
    const avertissementJustificatifs = (justificatifs.length === 0 ? ''
      : `\n\n${justificatifs.length === 1 ? 'Une pièce de la sélection reste' : `${justificatifs.length} pièces de la sélection restent`}, `
        + `justificatif${justificatifs.length > 1 ? 's' : ''} d’une note de frais :\n${listeDesJustificatifs}`)
      + (justificatifsDesNotes === null && aSupprimer.length > 0
        ? '\n\nLes notes de frais du dossier n’ont pas pu être lues en entier : une pièce justificatif d’une note sera refusée par la '
          + 'base, et le bilan le dira.'
        : '')
    const listeDesPayees = payeesParLaCaisse.slice(0, 5).map((c) => `• ${c.piece.nom_fichier} — ${c.refus}`).join('\n')
      + (payeesParLaCaisse.length > 5 ? `\n… et ${accorder(payeesParLaCaisse.length - 5, 'autre')}` : '')
    const avertissementPayees = payeesParLaCaisse.length === 0 ? ''
      : `\n\n${payeesParLaCaisse.length === 1 ? 'Une pièce de la sélection reste' : `${payeesParLaCaisse.length} pièces de la sélection restent`}, `
        + `citée${payeesParLaCaisse.length > 1 ? 's' : ''} par un paiement de la caisse :\n${listeDesPayees}`
    const declarationsInconnues = aSupprimer.length > 0 && pieceDeclaree(aSupprimer[0].id, fichesHorsDeFrance, declarationsEreporting)?.sait === false
    const listeDesDeclarees = declarees.slice(0, 5).map((d) => `• ${d.piece.nom_fichier} — ${d.refus}`).join('\n')
      + (declarees.length > 5 ? `\n… et ${accorder(declarees.length - 5, 'autre')}` : '')
    const avertissementDeclarees = declarees.length === 0 ? ''
      : `\n\n${declarees.length === 1 ? 'Une pièce de la sélection reste' : `${declarees.length} pièces de la sélection restent`}, `
        + `déclarée${declarees.length > 1 ? 's' : ''} à l’e-reporting :\n${listeDesDeclarees}`
    const avertissementFigees = nbFigees === 0 ? ''
      : nbFigees === 1 ? '\n\nUne pièce de la sélection justifie une écriture validée : elle ne se supprime plus, et reste.'
        : `\n\n${nbFigees} pièces de la sélection justifient une écriture validée : elles ne se suppriment plus, et restent.`
    const listeDesCitees = citees.slice(0, 5).map((c) => `• ${c.piece.nom_fichier} — ${c.refus}`).join('\n')
      + (citees.length > 5 ? `\n… et ${accorder(citees.length - 5, 'autre')}` : '')
    // Citée par la révision des soldes, comme hier ; par le dossier permanent, par une écriture libre, ou par plusieurs — une
    // pièce citée plusieurs fois les nomme toutes, et sa ligne dit chacune de ses citations (ELQ8Q1-Q2 (A)).
    const citant = citantDe(citees.flatMap((c) => quiCitentLaPiece(c.piece.id, citations, citationsLibres)))
    const avertissementCitees = citees.length === 0 ? ''
      : `\n\n${citees.length === 1 ? 'Une pièce de la sélection reste' : `${citees.length} pièces de la sélection restent`}, `
        + `citée${citees.length > 1 ? 's' : ''} par ${citant} :\n${listeDesCitees}`
    if (aSupprimer.length === 0) {
      window.alert([
        nbFigees === 0 ? null : (nbFigees === 1
          ? 'Cette pièce justifie une écriture validée : elle ne se supprime plus.'
          : 'Ces pièces justifient une écriture validée : elles ne se suppriment plus.')
          + ' Une erreur trouvée après la validation se corrige sur l’exercice suivant.',
        citees.length === 0 ? null : citees.length === 1 && nbFigees === 0 ? citees[0].refus
          : `Citée${citees.length > 1 ? 's' : ''} par ${citant}, ${citees.length > 1 ? 'elles ne se suppriment' : 'elle ne se supprime'} plus :\n${listeDesCitees}`,
        declarees.length === 0 ? null : declarees.length === 1 && nbFigees === 0 && citees.length === 0 ? declarees[0].refus
          : `Déclarée${declarees.length > 1 ? 's' : ''} à l’e-reporting, ${declarees.length > 1 ? 'elles ne se suppriment' : 'elle ne se supprime'} plus :\n${listeDesDeclarees}`,
        payeesParLaCaisse.length === 0 ? null
          : payeesParLaCaisse.length === 1 && nbFigees === 0 && citees.length === 0 && declarees.length === 0 ? payeesParLaCaisse[0].refus
            : `Citée${payeesParLaCaisse.length > 1 ? 's' : ''} par un paiement de la caisse, ${payeesParLaCaisse.length > 1 ? 'elles ne se suppriment' : 'elle ne se supprime'} pas :\n${listeDesPayees}`,
        justificatifs.length === 0 ? null
          : justificatifs.length === 1 && nbFigees === 0 && citees.length === 0 && declarees.length === 0 && payeesParLaCaisse.length === 0
            ? justificatifs[0].refus
            : `Justificatif${justificatifs.length > 1 ? 's' : ''} d’une note de frais, ${justificatifs.length > 1 ? 'elles ne se suppriment' : 'elle ne se supprime'} pas :\n${listeDesJustificatifs}`,
      ].filter((ligne) => ligne !== null).join('\n\n'))
      return
    }
    // Les fiches « hors de France » partent avec leurs pièces (clé en cascade) : la confirmation les nomme.
    const fichesEmportees = fichesEmporteesParLaSuppression(aSupprimer.map((p) => p.id), fichesHorsDeFrance)
    if (!window.confirm(
      `Supprimer définitivement ${accorder(aSupprimer.length, 'pièce')} ? Cette action est irréversible.\n\n${AVERTISSEMENT_PAIEMENT_DEFAIT}${avertissementFigees}${avertissementCitees}${avertissementDeclarees}${avertissementPayees}${avertissementJustificatifs}`
      + (fichesEmportees ? `\n\n${fichesEmportees}` : '')
      + (declarationsInconnues ? `\n\n${pieceDeclaree(aSupprimer[0].id, fichesHorsDeFrance, declarationsEreporting)?.message ?? ''}` : ''),
    )) return
    // Posé AVANT le `try` et avant le premier `await` : un verrou posé après ne verrouille rien.
    suppressionEnCours.current = true
    setSuppression({ fait: 0, total: aSupprimer.length })
    try {
      let supprimees = 0
      const motifs: string[] = []
      // LE LOT COUPÉ S'ARRÊTE (relecture adverse du 12/12/2026, la règle de Virements et de Banque) : les suivantes partiraient dans
      // le même vide, et la pièce en cours est peut-être supprimée — jamais « n’a pas pu l’être ».
      let coupee: { piece: Piece; rang: number } | null = null
      for (const [rang, piece] of aSupprimer.entries()) {
        const motif = await supprimerUnePiece(piece)
        if (motif !== null && typeof motif === 'object') { coupee = { piece, rang }; break }
        if (motif) motifs.push(motif)
        else supprimees++
        setSuppression({ fait: rang + 1, total: aSupprimer.length })
      }
      // Coupé, la sélection reste : la relecture retire d'elle ce qui est parti, et un nouveau clic reprend les suivantes.
      if (coupee === null) setSelected(new Set())
      // Relu AVANT de relâcher le verrou : un clic de plus pendant la relecture viserait encore des pièces que la
      // liste affichée croit présentes. Après une coupure, une relecture qui lève ne tranche rien (nulle).
      const relues = coupee === null ? await load() : await load().catch((erreur: unknown) => { console.error(erreur); return null })
      if (coupee !== null) {
        // LA LISTE RELUE TRANCHE (12/12/2026, lib/suppressionCoupee.ts) : revenue en entier sans la pièce coupée, elle est supprimée
        // et ses fichiers partent sous les règles de la suppression rendue ; encore là, ou relue en partie, rien ne part.
        const tranchee = await trancherLaSuppressionCoupee(coupee.piece, dossierId, relues, 'PiecesTab')
        window.alert(phraseDuLotCoupe({
          issue: tranchee.issue, fichiers: tranchee.fichiers, supprimeesAvant: supprimees, total: aSupprimer.length,
          restantes: aSupprimer.length - coupee.rang - 1, refus: motifs,
        }))
        return
      }
      // La RAISON plutôt qu'une cause devinée, chacune une fois : un refus RLS les frappe toutes de la même façon.
      const bilan = messageBilanSuppressionPieces({ demandes: aSupprimer.length, supprimes: supprimees, motifs })
      if (bilan) window.alert(bilan)
    } finally {
      suppressionEnCours.current = false
      setSuppression(null)
    }
  }

  // Rejoue l'extraction sur les pièces du dossier auxquelles il manque une date OU le texte lu
  // (voir lib/relectureDocuments.ts pour la garantie : rien d'autre n'est jamais écrit). Les deux en
  // une seule passe — chaque relecture est un appel Textract facturé, les séparer paierait deux fois
  // la même lecture.
  async function relirePiecesIncompletes() {
    if (piecesIncompletes.length === 0 || relectureEnCours.current || presenceTexteIncertaine) return
    if (!window.confirm(
      `Relancer la lecture automatique sur ${accorder(piecesIncompletes.length, 'pièce')} ?\n\n` +
      `Cela renseigne la date quand elle manque, et archive le texte lu sur le document pour l'afficher ici.\n` +
      `Une pièce à valider dont aucun montant n'a été lu ni saisi reçoit aussi les montants lus, et son fournisseur s'il manque.\n` +
      `Sur toute autre pièce, le fournisseur, les montants et le statut ne sont jamais modifiés, et une date déjà saisie n'est jamais remplacée.\n` +
      `Chaque pièce repasse par l'analyse, compte quelques secondes par document.`,
    )) return

    // Posé AVANT le premier `await` — un verrou posé après ne verrouille rien.
    relectureEnCours.current = true
    setReextraction({ fait: 0, total: piecesIncompletes.length, nomFichier: '' })
    let resultat
    try {
      resultat = await relireDocuments(pieces, avecTexteOcr, (fait, total, nomFichier) =>
        setReextraction({ fait, total, nomFichier }),
      )
      // Relu AVANT de relâcher le verrou (relecture adverse du 12/12/2026) : relâché avant, le bouton reparaissait sur la liste
      // d'avant, et un second clic repayait la lecture des mêmes pièces.
      await load()
    } finally {
      relectureEnCours.current = false
      setReextraction(null)
    }

    const deduites = resultat.datees.filter((d) => d.deduite)
    // Arrêtée par une coupure (relecture adverse du 12/12/2026) : dit d'abord, jamais « en échec ». Relancer reprend ce qui reste,
    // `piecesARelire` ne gardant que les pièces encore sans date, sans texte lu ou non lues.
    const arret = resultat.coupure === null ? [] : [
      `${CONNEXION_COUPEE_EN_TETE} avant la réponse : la relecture s’est arrêtée à « ${resultat.coupure.nomFichier} », dont la date, `
      + 'le texte lu ou les montants sont peut-être écrits ; les suivantes n’ont pas été envoyées. Relancez « Relire les documents » '
      + 'une fois le réseau revenu : elle ne reprend que les pièces qui restent à lire.\n',
    ]
    const lignes = [
      ...arret,
      `${accorderLeGroupe(resultat.datees.length, 'pièce[s] datée[s]')}.`,
      `${accorderLeGroupe(resultat.textesArchives.length, 'texte[s] lu[s] archivé[s] — visible[s] sous')} « texte lu » sur chaque ligne.`,
    ]
    // Les pièces que rien n'avait lues (PIECES-Q5) : ce qui a été écrit, et ce que la base a refusé d'écrire.
    if (resultat.montantsEcrits.length > 0) {
      lignes.push(
        `${accorderLeGroupe(resultat.montantsEcrits.length, 'pièce[s] non lue[s] complétée[s]')} — montants lus`
        + `${resultat.montantsEcrits.some((m) => m.tiers) ? ', et fournisseur quand il manquait' : ''}, à vérifier avant validation :\n`
        + resultat.montantsEcrits.slice(0, 10).map((m) => `• ${m.nomFichier}`).join('\n')
        + (resultat.montantsEcrits.length > 10 ? `\n… et ${accorder(resultat.montantsEcrits.length - 10, 'autre')}` : ''),
      )
    }
    if (resultat.montantsNonEcrits.length > 0) {
      lignes.push(
        `\n${accorderLeGroupe(resultat.montantsNonEcrits.length, 'pièce[s] laissée[s] [telle quelle|telles quelles] : validée[s], ou complétée[s] entre-temps')} — `
        + resultat.montantsNonEcrits.slice(0, 5).join(', '),
      )
    }
    if (deduites.length > 0) {
      // Dites à part, avec leur date : elles viennent de la règle de dernier recours (première date
      // en ordre de lecture) et non d'un libellé reconnu. Juste dans la très grande majorité des
      // mises en page, mais c'est une déduction — elle se vérifie d'un coup d'œil sur la liste.
      lignes.push(phraseDesDatesDeduites(deduites))
    }
    if (resultat.sansDate.length > 0) {
      // Les dates vues sont affichées telles quelles : c'est ce qui permet de comprendre pourquoi la
      // lecture n'a pas tranché, plutôt que de rester sur un « ça n'a pas marché ».
      const detail = resultat.sansDate
        .slice(0, 5)
        .map((s) => `• ${s.nomFichier}${s.datesVues.length > 0 ? ` — dates vues : ${s.datesVues.join(', ')}` : ' — aucune date lisible'}`)
        .join('\n')
      lignes.push(
        `\n${accorderLeGroupe(resultat.sansDate.length, 'pièce[s] [reste|restent] sans date')} :\n${detail}` +
        (resultat.sansDate.length > 5 ? `\n… et ${accorder(resultat.sansDate.length - 5, 'autre')}` : ''),
      )
    }
    if (resultat.echecs.length > 0) {
      lignes.push(`\n${resultat.echecs.length} en échec :\n` + resultat.echecs.slice(0, 5).map((e) => `• ${e.nomFichier} : ${e.message}`).join('\n'))
    }
    window.alert(lignes.join('\n'))
  }

  async function createSousDossier() {
    const nom = window.prompt('Nom du sous-dossier (ex : 2024, Chantier A, Notes de frais Jean)')
    if (!nom || !nom.trim()) return
    const { error } = await supabase.from('sous_dossiers').insert({ dossier_id: dossierId, nom: nom.trim() })
    if (error) {
      // Le message brut seul se disait (l'anglais de la base, « TypeError: Load failed » au téléphone) : la phrase, puis la raison,
      // et une coupure, l'issue inconnue (relecture adverse du 12/12/2026).
      window.alert(finDePhrase(echecDuGeste(`Le sous-dossier « ${nom.trim()} » n’a pas été créé`, error, 'refus de la base')))
      return
    }
    load()
  }

  return (
    <div ref={focusDeLOnglet.ref} onFocusCapture={focusDeLOnglet.onFocusCapture}>
      {demandeIntrouvable && <p className="error-text" role="status">{FICHE_DEMANDEE_INTROUVABLE.piece}</p>}
      <BandeauLecturePartielle
        quoi="Les pièces du dossier"
        motif={lectureIncomplete}
        consequence={
          'La liste ci-dessous n’est donc pas complète, et les contrôles posés dessus (doublon de ' +
          'contenu, doublon probable, mois en double, vente comptée deux fois) se taisent sur ce qu’ils n’ont pas vu.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les factures émises du dossier et leurs transmissions"
        motif={ventesEmises?.motif ?? null}
        consequence={
          'Les ventes revenues de la plateforme ne sont donc pas reconnues : aucune pièce n’est marquée comme la facture ' +
          'émise qu’elle porte, ni comme une vente comptée deux fois. La Checklist se tait aussi. Rechargez la page.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les précisions déposées par le client"
        motif={commentairesIncomplets}
        consequence={
          'Une pièce peut donc porter une précision sans qu’elle apparaisse sur sa ligne — et c’est ' +
          'l’appel au client que ces précisions existent pour éviter. Vérifiez dans la fiche avant ' +
          'de catégoriser.'
        }
      />

      <BandeauLecturePartielle
        quoi="Les écritures validées et les immobilisations du dossier"
        motif={figeesIncompletes}
        consequence={
          'Une pièce qu’un exercice validé a figée peut donc paraître modifiable : l’application refusera alors de ' +
          'l’enregistrer ou de la supprimer, et dira pourquoi.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les décisions de la révision des soldes et leurs preuves"
        motif={citations?.motifRevision ?? null}
        consequence={
          'Une pièce citée par la révision peut donc paraître supprimable : l’application refusera alors de la supprimer, et ' +
          'dira pourquoi.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les entrées du dossier permanent"
        motif={citations?.motifDossierPermanent ?? null}
        accord="lues"
        consequence={
          'Une pièce citée par le dossier permanent peut donc paraître supprimable : l’application refusera alors de la supprimer, ' +
          'et dira pourquoi.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les écritures libres du dossier"
        motif={motifDesCitationsDesEcrituresLibres(citationsLibres)}
        accord="lues"
        consequence={
          'Une pièce citée par une écriture libre peut donc paraître supprimable : l’application refusera alors de la supprimer, ' +
          'et dira pourquoi.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les listes de référence du dossier"
        motif={referencesIncompletes}
        consequence={
          'Une pièce peut donc paraître sans catégorie, sans sous-dossier ou non rapprochée alors ' +
          'qu’elle l’est, et une règle déjà arbitrée cesse de proposer sa catégorie. Rechargez la ' +
          'page avant d’arbitrer.'
        }
      />

      {/* Les pièces jointes que la réception par e-mail a écartées (ligne 22.7) : elle les lit et les dit elle-même. */}
      <PiecesJointesEcartees dossierId={dossierId} />

      {/* Les notes de frais du client (ligne 51.5, étape B8) : avec leur migration (B7) seulement — avant, leur table n'existe
          pas. Ici, où le cabinet valide les pièces qu'elles citent. */}
      {NOTES_DE_FRAIS_PREVUES && <NotesDeFraisDuClient dossierId={dossierId} mode={modele?.mode ?? null} />}

      <div style={{ marginBottom: 14 }}>
        <BarreRecherche
          valeur={recherche}
          onChange={setRecherche}
          placeholder="Fichier, tiers, catégorie, montant…"
          affiches={filtered.length}
          total={trie.length}
        />
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {/* Sous « Doublons probables », le statut n'est pas lu (les deux moitiés d'une paire, quel que soit leur statut) : aucun bouton
              de statut ne s'y dit actif, et en choisir un quitte les doublons — sinon « À valider » restait allumé sur une liste qui
              montrait aussi la moitié validée. */}
          {(['toutes', 'a_valider', 'validee'] as const).map((s) => (
            <button
              key={s}
              className={`btn btn-sm ${statutFilter === s && !doublonsSeulement ? 'btn-primary' : 'btn-outline'}`}
              aria-pressed={statutFilter === s && !doublonsSeulement}
              onClick={() => { setStatutFilter(s); setDoublonsSeulement(false) }}
            >
              {s === 'toutes' ? 'Toutes' : s === 'a_valider' ? 'À valider' : 'Validées'}
            </button>
          ))}
          {/* Filtre local, indépendant de l'exercice de l'en-tête (voir déclaration de sansDateOnly
              ci-dessus) — une pièce sans date n'appartient à aucun exercice, ça ne fait pas sens de
              l'unifier avec le sélecteur partagé. */}
          {aPiecesSansDate && (
            <button
              className={`btn btn-sm ${sansDateOnly ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => { setSansDateOnly((v) => !v); setDoublonsSeulement(false) }}
              title="Pièces sans date renseignée, en dehors de tout exercice"
            >
              Sans date
            </button>
          )}
          {(doublons.parPiece.size > 0 || doublonsSeulement) && (
            <button
              className={`btn btn-sm ${doublonsSeulement ? 'btn-primary' : 'btn-outline'}`}
              aria-pressed={doublonsSeulement}
              onClick={() => { setDoublonsSeulement((v) => !v); setSansDateOnly(false) }}
              title="Pièces de dépense au même montant, du même fournisseur, à sept jours au plus — le même achat entré deux fois ? Les deux pièces de chaque paire, quels que soient l'exercice et le statut."
            >
              Doublons probables ({doublons.parPiece.size})
            </button>
          )}
          <select value={sousDossierFilter} onChange={(e) => setSousDossierFilter(e.target.value)} style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: '5px 8px', fontSize: '0.8rem' }}>
            <option value="tous">Tous les sous-dossiers</option>
            <option value="sans">Sans sous-dossier</option>
            {sousDossiers.map((s) => <option key={s.id} value={s.id}>{s.nom}</option>)}
          </select>
          <button className="btn btn-outline btn-sm" onClick={createSousDossier}>+ Sous-dossier</button>
          {filtered.length > 0 && (
            <button className="btn btn-outline btn-sm" onClick={toggleSelectAll}>
              {toutesCochees ? 'Tout désélectionner' : 'Tout sélectionner'}
            </button>
          )}
        </div>
        {/* `wrap` : sept boutons possibles ne tiennent pas sur une ligne quand le panneau de droite est
            ouvert — sans lui, ils débordaient du panneau central et le dernier passait sous le volet. */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {piecesAvecSuggestion.length > 0 && (
            <button className="btn btn-outline btn-sm" disabled={applyingSuggestions || lotsRetenus !== null} title={lotsRetenus ?? undefined} onClick={appliquerSuggestions}>
              {applyingSuggestions ? 'Application…' : `Appliquer les suggestions (${piecesAvecSuggestion.length})`}
            </button>
          )}
          {groupesACategoriser.length > 0 && (
            <button className="btn btn-outline btn-sm" disabled={lotsRetenus !== null} title={lotsRetenus ?? undefined} onClick={() => { if (lotsRetenus === null) setCategoriserTiers(true) }}>
              Catégoriser par fournisseur ({groupesACategoriser.length})
            </button>
          )}
          {piecesIncompletes.length > 0 && !presenceTexteIncertaine && (
            <button
              className="btn btn-outline btn-sm"
              disabled={reextraction !== null}
              onClick={relirePiecesIncompletes}
              title="Relance la lecture automatique : retrouve la date quand elle manque, et archive le texte lu sur le document pour l’afficher ici. Une pièce à valider dont aucun montant n’a été lu ni saisi reçoit aussi les montants lus, et son fournisseur s’il manque. Sur toute autre pièce, le fournisseur, les montants et le statut ne sont jamais modifiés, et une date déjà saisie n’est jamais remplacée."
            >
              {reextraction
                ? `Lecture… ${reextraction.fait}/${reextraction.total}${reextraction.nomFichier ? ` — ${reextraction.nomFichier}` : ''}`
                : `Relire les documents (${piecesIncompletes.length})`}
            </button>
          )}
          {nbSelectionLue > 0 && (
            <>
              <button
                className="btn btn-outline btn-sm"
                disabled={nbAValider === 0}
                onClick={validateSelection}
              >
                {nbAValider === nbSelectionLue
                  ? `Valider la sélection (${nbAValider})`
                  : `Valider la sélection (${nbAValider} sur ${nbSelectionLue})`}
              </button>
              <button className="btn btn-danger btn-sm" disabled={suppression !== null} onClick={deleteSelection}>
                {suppression ? `Suppression… ${suppression.fait}/${suppression.total}` : `Supprimer la sélection (${nbSelectionLue})`}
              </button>
            </>
          )}
          {factureElectroniqueOuverte && (<>
          <button className="btn btn-outline btn-sm" onClick={() => setSuperPdpOpen(true)}>🔌 Facture électronique</button>
          <button
            className="btn btn-outline btn-sm"
            onClick={() => setPlateformeOuverte(true)}
            title="Recevoir les factures par la plateforme agréée du client (API AFNOR), chacune en pièce « à valider »"
          >
            Plateforme du client
          </button>
          <button
            className="btn btn-outline btn-sm"
            onClick={() => setAdresseOuverte(true)}
            title="L'adresse à laquelle le dossier reçoit ses factures électroniques : la lire, son historique, la déclarer"
          >
            Adresse de réception
          </button>
          </>)}
          <button className="btn btn-outline btn-sm" onClick={() => setImportDossierOuvert(true)} title="Pour importer une arborescence de dossiers depuis votre ordinateur, avec sous-dossiers automatiques">
            📁 Importer un dossier complet
          </button>
          <button className="btn btn-primary btn-sm" onClick={() => setAjoutOuvert(true)}>+ Ajouter des documents</button>
        </div>
      </div>

      {dejaValideesDeLaSelection !== null && <p className="muted" style={{ margin: '0 0 10px' }}>{dejaValideesDeLaSelection}</p>}
      {/* Ce que « Valider la sélection » n'enverra pas, et pourquoi, sous les mots de la base : dit AVANT le clic. */}
      {ecartesDeLaSelection.length > 0 && (
        <details className="card" style={{ marginBottom: 14 }}>
          <summary>{resumeDeLaSelection(ecartesDeLaSelection.length)}</summary>
          <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
            {ecartesDeLaSelection.map((e) => (
              <li key={e.piece.id}>
                <span className="nom-fichier">{e.piece.nom_fichier}</span>{` — ${e.raison}`}
              </li>
            ))}
          </ul>
        </details>
      )}

      {presenceTexteIncertaine && (
        // Dit pourquoi le bouton a disparu, plutôt que de le laisser manquer sans raison visible.
        <p className="error-text">
          La liste des textes déjà lus n'a pas pu être chargée ({presenceTexteIncertaine}) —
          « Relire les documents » est masqué : relancer la lecture repaierait Textract sur des
          pièces dont le texte est peut-être déjà archivé.
        </p>
      )}

      {/* Repliée en fiches sous 520 pixels de carte (08/10/2026) : sur téléphone, la colonne du statut — « Validée »,
          « Rapprochée » — sortait de la vue de vingt-trois pixels, et rien n'annonçait le défilement latéral. L'enveloppe du repli
          est une `div` posée DANS la carte : la carte est déjà un conteneur (`liste-pieces`, qui efface les colonnes secondaires),
          et la requête sans nom de ce bloc se lit désormais sur l'enveloppe, qui a la largeur de la carte (sans marge intérieure). */}
      <div className="card table-scroll liste-pieces" style={{ padding: 0 }}>
        {loading ? (
          <p className="muted" style={{ padding: 20 }}>Chargement…</p>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            {recherche.trim()
              ? `Aucune pièce ne correspond à « ${recherche.trim()} ».`
              : doublonsSeulement || statutFilter !== 'toutes' || sousDossierFilter !== 'tous' || sansDateOnly
                ? 'Aucune pièce dans ce filtre.'
                : `Aucune pièce${anneeFilter !== 'toutes' ? ' pour cet exercice' : ''} : déposez des justificatifs avec « + Ajouter des documents ».`}
          </div>
        ) : (
          <div className="tableau-adaptable">
            <SelecteurDeTri colonnes={colonnesTri} etat={tri} onChoisir={choisirTri} etroite />
            <table className="table-empilable-etroite">
              <thead>
                <tr>
                  <th className="col-checkbox"></th>
                  <EnTeteTriable colonne="date" etat={tri} onTrier={trierPar}>Date</EnTeteTriable>
                  <EnTeteTriable colonne="tiers" etat={tri} onTrier={trierPar}>Tiers</EnTeteTriable>
                  <EnTeteTriable colonne="categorie" etat={tri} onTrier={trierPar} className="hide-mobile hide-tres-etroit">Catégorie</EnTeteTriable>
                  <EnTeteTriable colonne="sousDossier" etat={tri} onTrier={trierPar} className="hide-mobile hide-etroit">Sous-dossier</EnTeteTriable>
                  <EnTeteTriable colonne="montant" etat={tri} onTrier={trierPar}>Montant TTC</EnTeteTriable>
                  <EnTeteTriable colonne="confiance" etat={tri} onTrier={trierPar} className="hide-mobile hide-etroit">Confiance</EnTeteTriable>
                  <EnTeteTriable colonne="statut" etat={tri} onTrier={trierPar}>Statut</EnTeteTriable>
                </tr>
              </thead>
              <tbody>
                {tranches.visibles.map((p) => {
                  const suggestion = suggestionPour(p)
                  return (
                    <LigneDePiece
                      key={p.id}
                      piece={p}
                      ouverte={ficheVisible && editing?.id === p.id}
                      cochee={selected.has(p.id)}
                      texteOuvert={ocrOuvert?.pieceId === p.id ? ocrOuvert : null}
                      avecTexteLu={avecTexteOcr.has(p.id)}
                      fil={filDeLaPiece(p.id)}
                      categorie={p.categorie_id ? categorieLabel(p.categorie_id) : null}
                      categorieSuggeree={!p.categorie_id && suggestion ? categorieLabel(suggestion) : null}
                      sousDossier={sousDossierLabel(p.sous_dossier_id)}
                      motifTva={motifTvaParPiece.get(p.id) ?? null}
                      moisSuspect={moisSuspectParPiece.get(p.id) ?? null}
                      dateImpossible={dateImpossibleParPiece.get(p.id) ?? null}
                      deviseNonConvertie={deviseNonConvertieIds.has(p.id)}
                      marque={marqueParPiece.get(p.id) ?? null}
                      doublonProbable={doublons.parPiece.has(p.id) ? phraseDesDoublons(p.id) ?? '' : null}
                      doublonDeContenu={doublonParPiece.get(p.id) ?? null}
                      rejetee={piecesRejetees.has(p.id)}
                      rapprochee={piecesRapprochees.has(p.id)}
                      enEspeces={payeesEnEspeces.has(p.id)}
                      gestes={gestesDesLignes}
                    />
                  )
                })}
              </tbody>
            </table>
            <SuiteDuTableau restantes={tranches.restantes} afficherLaSuite={tranches.afficherLaSuite} sentinelle={tranches.sentinelle} />
          </div>
        )}
      </div>

      {editing && ficheVisible && (
        <PanneauDroit nom="piece">
          {/* `key` : une fiche par pièce. Passer à la suivante repart de SES valeurs, jamais de ce qui
              était tapé sur la précédente. */}
          <FichePiece
            key={editing.id}
            dossierId={dossierId}
            categories={categories}
            sousDossiers={sousDossiers}
            tiersCategories={tiersCategories}
            tiersCategoriesCabinet={tiersCategoriesCabinet}
            tiersConnus={tiersConnus}
            piece={editing}
            commentaires={filDeLaPiece(editing.id)}
            navigation={navigationFiche}
            rapprochee={piecesRapprochees.has(editing.id)}
            caisse={caisseDeLaFiche}
            doublonProbable={phraseDesDoublons(editing.id)}
            santeDuDossier={santeDuDossier}
            onClose={fermerFiche}
            onSaved={relireLesPieces}
            onValidee={apresValidation}
            onModifiee={noterModification}
            sansTexteLu={!presenceTexteIncertaine && !avecTexteOcr.has(editing.id)}
            figeePar={figees.has(editing.id) ? `L'exercice ${figees.get(editing.id)} est validé` : null}
            citeePar={refusDeSuppressionDUnePiece(editing.id, citations, citationsLibres)}
            remplacementRetenu={remplacementDuFichierRetenu(dossierId, editing.id, citationsLibres)}
            venteEmise={(() => {
              const marque = marqueParPiece.get(editing.id)
              return marque ? {
                ...marque,
                autres: marque.autresPieces.map((id) => pieces.find((x) => x.id === id)?.nom_fichier ?? id),
              } : null
            })()}
            exemplaire={{
              factures: facturesProposees,
              relireLesFactures,
              anneeFigeante: figees.get(editing.id) ?? null,
              gelIncomplet: figeesIncompletes,
              relirePiece,
            }}
            horsDeFrance={{
              lecture: fichesHorsDeFrance,
              relire: relireFichesHorsDeFrance,
              anneeFigeante: figees.get(editing.id) ?? null,
              gelIncomplet: figeesIncompletes,
              pieces: lectureIncomplete === null ? pieces : null,
              ecarts: ecartsEreporting,
              relireEcarts: relireEcartsEreporting,
              declarations: declarationsEreporting,
            }}
            onCommentaireAjoute={(c) => setCommentaires((prev) => [...prev, c])}
            onCommentaireSupprime={(id) => setCommentaires((prev) => prev.filter((c) => c.id !== id))}
          />
        </PanneauDroit>
      )}

      {ajoutOuvert && (
        <AjouterDocumentsModal
          dossierId={dossierId}
          sousDossiers={sousDossiers}
          onClose={() => setAjoutOuvert(false)}
          onImported={apresUnDepot}
        />
      )}

      {importDossierOuvert && (
        <ImportDossierModal
          dossierId={dossierId}
          sousDossiers={sousDossiers}
          onClose={() => setImportDossierOuvert(false)}
          onImported={apresUnDepot}
        />
      )}

      {factureElectroniqueOuverte && superPdpOpen && (
        <SuperPdpModal espace="cabinet" dossierId={dossierId} onClose={() => setSuperPdpOpen(false)} onImported={apresUnDepot} />
      )}

      {factureElectroniqueOuverte && plateformeOuverte && (
        <PlateformeClientModal
          espace="cabinet"
          dossierId={dossierId}
          dossierSiret={dossierSiret}
          ventesParLesFactures={ventesParLesFactures}
          onClose={() => setPlateformeOuverte(false)}
          onImported={apresUnDepot}
        />
      )}

      {factureElectroniqueOuverte && adresseOuverte && (
        <AdresseReceptionModal espace="cabinet" dossierId={dossierId} onClose={() => setAdresseOuverte(false)} />
      )}

      {/* Une relecture qui revient en partie retire la fenêtre : elle écrirait sur ce qu'on n'a pas lu. */}
      {categoriserTiers && lotsRetenus === null && (
        <CategoriserTiersModal
          dossierId={dossierId}
          cabinetId={monCabinetId}
          pieces={piecesCategorisables}
          categories={categories}
          reglesDossier={tiersCategories}
          reglesCabinet={tiersCategoriesCabinet}
          onClose={() => setCategoriserTiers(false)}
          onApplied={load}
        />
      )}
    </div>
  )
}

const AUCUN_COMMENTAIRE: PieceCommentaire[] = []

/** Le texte lu d'une ligne dépliée : en cours (`lu` faux), lu (le texte, ou null s'il n'est pas gardé), ou l'échec dit. */
interface TexteLuOuvert { pieceId: string; lu: boolean; texte: string | null; erreur: string | null }

/** Les gestes d'une ligne de Justificatifs : ceux du dernier rendu de l'onglet, sous une identité stable. */
interface GestesDUneLigne {
  ouvrir: (p: Piece) => void
  cocher: (id: string) => void
  basculerTexte: (id: string) => void
}

// UNE LIGNE DE JUSTIFICATIFS, MÉMOÏSÉE (CHARGE2-Q1, 30/11/2026, outils/captures/charge.mjs). Sur une année réelle, chaque rendu de
// l'onglet — une lettre tapée dans la recherche, une fiche ouverte, une case cochée — refaisait les deux cents lignes rendues :
// 2,6 s par frappe et 3,3 s à l'ouverture d'une fiche, CPU ralenti ×4. La ligne reçoit désormais ce qu'elle MONTRE, calculé par
// l'onglet sur le dossier entier comme hier (les badges, les libellés, l'état du paiement), et ne se refait que si l'une de ces
// valeurs change. Rien ne se calcule ici : la règle de chaque badge reste celle de l'onglet, dont les cartes sont mémoïsées sur
// leurs lectures.
const LigneDePiece = memo(function LigneDePiece({
  piece: p, ouverte, cochee, texteOuvert, avecTexteLu, fil, categorie, categorieSuggeree, sousDossier, motifTva, moisSuspect,
  dateImpossible, deviseNonConvertie, marque, doublonProbable, doublonDeContenu, rejetee, rapprochee, enEspeces, gestes,
}: {
  piece: Piece
  /** La fiche ouverte est celle de cette pièce : la ligne se marque. */
  ouverte: boolean
  cochee: boolean
  /** Le texte lu, déplié sous la ligne ; nul replié. */
  texteOuvert: TexteLuOuvert | null
  avecTexteLu: boolean
  fil: PieceCommentaire[]
  /** Le libellé de sa catégorie, nul sans catégorie ; et celui de la catégorie suggérée, nul sans suggestion. */
  categorie: string | null
  categorieSuggeree: string | null
  sousDossier: string
  motifTva: MotifTvaImpossible | null
  moisSuspect: string | null
  dateImpossible: { date: string; borne: string } | null
  deviseNonConvertie: boolean
  marque: MarqueDeLaPiece | null
  /** La phrase du doublon probable (vide si elle ne se dit pas), nulle hors des doublons probables. */
  doublonProbable: string | null
  /** Le nombre de pièces et documents au même texte lu, nul hors des doublons de contenu. */
  doublonDeContenu: number | null
  rejetee: boolean
  rapprochee: boolean
  enEspeces: boolean
  gestes: GestesDUneLigne
}) {
  return (
    <>
      <tr className={`clickable${ouverte ? ' ligne-ouverte' : ''}`}>
        <td className="col-checkbox" onClick={(e) => e.stopPropagation()}>
          <input type="checkbox" checked={cochee} onChange={() => gestes.cocher(p.id)} />
        </td>
        <td data-libelle="Date" onClick={() => gestes.ouvrir(p)}>{formatDate(p.date_piece)}</td>
        <td data-libelle="Tiers" onClick={() => gestes.ouvrir(p)}>
          {p.tiers ?? '—'}
          {/* La SUITE du texte — la précision, le lien « texte lu », les pastilles — dans un bloc (`cellule-suite`) : repliée,
              la cellule est une rangée flex, et chaque enfant direct y serait une pièce à part, écartée au bout de la
              rangée ; le bloc passe sous le texte, sur toute la largeur de la fiche. */}
          <div className="cellule-suite">
            {/* La dernière précision est lue ICI, sur la ligne, pas dans la fiche : si
                l'opérateur doit ouvrir une modale pour savoir ce qu'est « BOULANGER
                MARSEILLE », il choisira la catégorie sans l'avoir lue. Le plus récent des
                commentaires prime — quand le cabinet a rappelé le client, sa note vaut mieux
                que la précision initiale. */}
            {(() => {
              const dernier = dernierCommentaire(fil)
              if (!dernier) return null
              return (
                <div className="piece-precision" title={fil.map((c) => `${c.origine === 'cabinet' ? 'Cabinet' : 'Client'} : ${c.texte}`).join('\n')}>
                  <span className={`badge ${dernier.origine === 'cabinet' ? 'badge-neutral' : 'badge-ok'}`}>
                    {dernier.origine === 'cabinet' ? 'Cabinet' : 'Client'}
                  </span>
                  <span>{dernier.texte}</span>
                  {fil.length > 1 && <span className="muted"> +{fil.length - 1}</span>}
                </div>
              )
            })()}
            {/* « BOULANGER MARSEILLE » ne dit pas ce qui a été acheté — le texte du document,
                lui, le dit. Il était lu à l'extraction puis jeté ; il se consulte maintenant
                ici, sans quitter la ligne ni ouvrir la fiche. */}
            {avecTexteLu && (
              <button
                type="button"
                className="lien-texte-lu"
                onClick={(e) => { e.stopPropagation(); gestes.basculerTexte(p.id) }}
                title="Afficher le texte lu par la reconnaissance automatique sur ce document"
              >
                {texteOuvert !== null ? '▾ texte lu' : '▸ texte lu'}
              </button>
            )}
          </div>
        </td>
        <td className="hide-mobile hide-tres-etroit" onClick={() => gestes.ouvrir(p)}>
          {categorie !== null ? (
            categorie
          ) : categorieSuggeree !== null ? (
            <>— <span className="muted" style={{ fontSize: '0.8rem' }}>(suggéré : {categorieSuggeree})</span></>
          ) : '—'}
        </td>
        <td className="hide-mobile hide-etroit" onClick={() => gestes.ouvrir(p)}>{sousDossier}</td>
        <td data-libelle="Montant TTC" onClick={() => gestes.ouvrir(p)}>
          {formatMoney(p.montant_ttc)}
          <div className="cellule-suite">
            {/* Le montant affiché est en euros ; le document, lui, dit autre chose. Sans ce
                rappel, chercher « 24 » sur une facture OpenAI ne donne rien — la ligne
                porte 20,52. */}
            {p.devise !== DEVISE_PIVOT && (
              <div className="muted" style={{ fontSize: '0.75rem' }}>
                {p.montant_devise != null ? montantEnDevise(p.montant_devise, p.devise) : p.devise}
                {/* Provisoire tant que la banque n'a pas tranché : le taux BCE ignore le
                    spread et les frais réellement appliqués. Le dire évite qu'un montant à
                    quelques centimes près passe pour définitif. */}
                {p.taux_change == null
                  ? ' — à convertir'
                  : p.conversion_source === 'bce' && ' — provisoire'}
              </div>
            )}
            {/* Sur la ligne, pas seulement dans un onglet de contrôle : c'est ici que la
                pièce se valide, et une fois validée le chiffre part tel quel en TVA
                déductible. Le badge dit ce qui est démontré faux, pas « à vérifier ». */}
            {motifTva !== null && (
              <div style={{ marginTop: 4 }}>
                <span className="badge badge-danger" style={{ fontSize: '0.7rem' }} title={`TVA lue : ${formatMoney(p.montant_tva)} — ${LIBELLE_MOTIF_TVA[motifTva]}`}>
                  TVA impossible
                </span>
              </div>
            )}
            {moisSuspect !== null && (
              <div style={{ marginTop: 4 }}>
                <span className="badge badge-danger" style={{ fontSize: '0.7rem' }} title={moisSuspect}>
                  Mois à vérifier
                </span>
              </div>
            )}
            {dateImpossible !== null && (
              <div style={{ marginTop: 4 }}>
                <span
                  className="badge badge-danger"
                  style={{ fontSize: '0.7rem' }}
                  title={`Datée du ${formatDate(dateImpossible.date)}, déposée le ${formatDate(dateImpossible.borne)} : on ne photographie pas une facture qui n'existe pas encore. Ce qui a été lu est autre chose — une validité, une échéance, ou un chiffre mal reconnu. Telle quelle, la pièce part dans un exercice où personne ne la compte comme manquante.`}
                >
                  Date impossible
                </span>
              </div>
            )}
            {deviseNonConvertie && (
              <div style={{ marginTop: 4 }}>
                <span
                  className="badge badge-danger"
                  style={{ fontSize: '0.7rem' }}
                  title={`Montant en ${p.devise} sans taux de change : ce qui entre en comptabilité est la valeur en devise prise pour des euros. Le montant définitif se lit sur le relevé bancaire, pas sur un cours de référence.`}
                >
                  Devise non convertie
                </span>
              </div>
            )}
            {/* La facture émise que la pièce porte (ligne 28.6) : sa preuve en infobulle, et le reste dans sa fiche. */}
            {marque !== null && (
              <div style={{ marginTop: 4 }}>
                <span
                  className={`badge ${PASTILLE_DE_LA_MARQUE[marque.genre]}`}
                  style={{ fontSize: '0.7rem' }}
                  title={marque.explication}
                >
                  {marque.libelle}
                </span>
              </div>
            )}
            {/* Le doublon probable (D1) : un doute, pas une certitude — en attention, la phrase nomme l'autre pièce. */}
            {doublonProbable !== null && (
              <div style={{ marginTop: 4 }}>
                <span className="badge badge-warning" style={{ fontSize: '0.7rem' }} title={doublonProbable || undefined}>
                  Doublon probable
                </span>
              </div>
            )}
            {doublonDeContenu !== null && (
              <div style={{ marginTop: 4 }}>
                <span
                  className="badge badge-danger"
                  style={{ fontSize: '0.7rem' }}
                  title={`${doublonDeContenu} pièces/documents de ce dossier ont exactement le même texte lu — c'est le même document déposé plusieurs fois, sous des fichiers différents. L'empreinte du fichier ne peut pas le voir.`}
                >
                  Doublon de contenu
                </span>
              </div>
            )}
          </div>
        </td>
        <td className="hide-mobile hide-etroit" onClick={() => gestes.ouvrir(p)}>
          {p.confiance === 'basse' && <span className="badge badge-danger">Basse — à vérifier</span>}
          {p.confiance === 'moyenne' && <span className="badge badge-warning">Moyenne</span>}
          {p.confiance === 'haute' && <span className="badge badge-ok">Haute</span>}
          {!p.confiance && <span className="muted">—</span>}
          {/* Une facture électronique, pas une lecture de document : sa confiance dit ce que l'import a
              vérifié (le destinataire, la cohérence des montants), et ses remarques sont dans ses notes. */}
          {p.source === 'plateforme' && (
            <div className="muted" style={{ fontSize: '0.75rem', marginTop: 2 }}>facture électronique</div>
          )}
        </td>
        <td data-libelle="Statut" onClick={() => gestes.ouvrir(p)}>
          <div>
            {p.statut === 'validee'
              ? <span className="badge badge-ok">Validée</span>
              : <span className="badge badge-warning">À valider</span>}
            {/* Sur la ligne et non dans la colonne de la confiance, que le téléphone masque : la pièce est
                entièrement à saisir (D5). */}
            {pieceNonLue(p) && (
              <span
                className="badge badge-danger"
                style={{ marginLeft: 4, fontSize: '0.7rem' }}
                title="Aucun montant n'a été lu sur ce document : à saisir dans la fiche, ou à relire par « Relire les documents »."
              >
                {badgeDeLaPieceNonLue(p)}
              </span>
            )}
            {/* Distinct de la validation (voir audit ergonomie comparatif) : une pièce validée
                n'est pas forcément encore rapprochée d'un mouvement bancaire réel — l'un ne
                dit rien de l'autre, jamais fusionnés dans un seul badge "tout est fait". */}
            {p.statut === 'validee' && (
              <div style={{ marginTop: 4 }}>
                {rejetee
                  ? !enEspeces && <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>Paiement rejeté</span>
                  : rapprochee
                  ? <span className="badge badge-ok" style={{ fontSize: '0.7rem' }}>Rapprochée</span>
                  : !enEspeces && <span className="badge badge-neutral" style={{ fontSize: '0.7rem' }}>Non rapprochée</span>}
              </div>
            )}
            {/* Un paiement par la caisse n'est pas un mouvement bancaire (étape C9b) : il se dit à part, à valider
                comme validée — la caisse règle une pièce dès qu'elle est saisie. */}
            {enEspeces && (
              <div style={{ marginTop: 4 }}>
                <span className="badge badge-ok" style={{ fontSize: '0.7rem' }}>Payée en espèces</span>
              </div>
            )}
          </div>
        </td>
      </tr>
      {texteOuvert !== null && (
        <tr>
          <td colSpan={8} style={{ background: 'var(--color-surface-2)' }}>
            <div className="texte-lu">
              <div className="texte-lu-entete">
                <strong>Texte lu sur le document</strong>
                <span className="muted">
                  Tel que la reconnaissance automatique l'a lu, sans correction — c'est ce
                  qui a servi à remplir les champs ci-dessus.
                </span>
              </div>
              {!texteOuvert.lu
                ? <p className="muted" style={{ margin: 0 }}>Chargement…</p>
                : texteOuvert.erreur !== null
                  ? <p className="error-text" style={{ margin: 0 }}>Le texte lu n’a pas pu être relu : {texteOuvert.erreur}</p>
                  : texteOuvert.texte === null
                    ? <p className="muted" style={{ margin: 0 }}>Aucun texte lu n’est gardé pour cette pièce.</p>
                    : <pre className="texte-lu-corps">{texteOuvert.texte}</pre>}
            </div>
          </td>
        </tr>
      )}
    </>
  )
})
