import { Fragment, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { anneeLocaleDe, formatDate } from '../../lib/format'
import type { CategorieDocument, DocumentDivers, SousDossier } from '../../lib/types'
import AnneeTabs, { type ValeurAnnee } from '../../components/AnneeTabs'
import BarreRecherche from '../../components/BarreRecherche'
import { correspondALaRecherche } from '../../lib/recherche'
import { EnTeteTriable, SelecteurDeTri } from '../../components/EnTeteTriable'
import { trierLignes, type ColonneTriable } from '../../lib/triDesTableaux'
import { useTriDuTableau } from '../../lib/useTriDuTableau'
import AjouterDocumentsModal from './AjouterDocumentsModal'
import DocumentsMisADisposition from './DocumentsMisADisposition'
import DemandesAuClient from './DemandesAuClient'
import { DOCUMENTS_ET_DEMANDES_PREVUS } from '../../lib/documentsEtDemandes'
import AvisDuModuleFerme from '../../components/AvisDuModuleFerme'
import { useModulesOuverts } from '../../context/ModulesOuverts'
import { estOuvert } from '../../lib/modulesDuCabinet'
import { documentsAvecTexteOcr, enregistrerTexteOcr, lireTexteOcrDuDocument } from '../../lib/texteOcr'
import { documentsARelire, relireTextesDocuments } from '../../lib/relectureDocuments'
import { lireTout } from '../../lib/lectureComplete'
import { phraseDeLaSuppressionCoupeeDUnDocument, phraseDuLotDeDocumentsCoupe, type LignesRelues } from '../../lib/suppressionCoupee'
import { trancherLaSuppressionCoupeeDUnDocument } from '../../lib/suppressionCoupeeRetrait'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import { chargerDoublonsDeTexte } from '../../lib/doublonsTexte'
import { echecDuGeste, finDePhrase, messageErreur } from '../../lib/messageErreur'
import { retirerFichiers } from '../../lib/stockage'
import { compterLesDesignations, fichierEncoreDesigne } from '../../lib/fichierEncoreDesigneLecture'
import { AUCUNE_LIGNE_SUPPRIMEE, confirmationSuppression, messageBilanSuppression } from '../../lib/bilanSuppression'
import { ouvrirApercu } from '../../lib/apercu'
import { citantDe, lireCitationsDeLaRevision, quiCite, refusDeSuppression, type LectureDesCitations } from '../../lib/citationsRevisionLecture'
import { lireLesPapiersSignes } from '../../lib/lettresDeMissionLecture'
import { messageDUneSuppressionRetenue, refusDuPapierSigne, type LectureDesPapiersSignes } from '../../lib/lettresDeMissionVue'
import { lireLesFacturesProbables, PHRASE_FACTURE_PROBABLE, type LectureDesFacturesProbables } from '../../lib/facturesProbablesLecture'
import PanneauDroit from '../../components/PanneauDroit'
import { usePanneauDroit } from '../../lib/panneauDroit'
import FicheDocument from './FicheDocument'
import { demandePour, FICHE_DEMANDEE_INTROUVABLE, type FicheDemandee } from '../../lib/ficheDemandee'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { accorder, accorderLeGroupe, forme } from '../../lib/pluriel'
import { CONNEXION_COUPEE, CONNEXION_COUPEE_EN_TETE, estUneCoupureDuReseau, gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { compteDuDeposantRetire, questionDesPrecisionsPerdues, type PrecisionDuDocument } from '../../lib/documentEnPiece'

// « C'est une facture » sur une lecture des citations partielle, ou pas encore revenue : la révision d'un solde parle
// d'abord, sous les mots d'hier ; le dossier permanent, seul en défaut, se nomme.
function conversionSuspendue(citations: LectureDesCitations | null): string {
  const seulLeDossierPermanent = citations !== null && citations.motifRevision === null && citations.motifDossierPermanent !== null
  return `${seulLeDossierPermanent ? 'Les entrées du dossier permanent n’ont' : 'Les décisions de la révision des soldes n’ont'} `
    + 'pas été lues en entier : rien ne dit que ce document n’y est pas cité, et l’application refuserait alors de le retirer '
    + 'après la création de la pièce. Rechargez la page.'
}

const LABEL_CATEGORIE: Record<CategorieDocument, string> = {
  releve_bancaire: 'Relevé bancaire',
  cotisation: 'Appel de cotisation',
  attestation: 'Attestation / certificat',
  autre: 'Autre',
}

// Palier 5+ — archive des documents qui ne sont ni des pièces d'achat/vente ni des lignes bancaires :
// relevés de compte, attestations, appels de cotisation avant rattachement à une échéance (voir
// CotisationsTab). Alimentée automatiquement par le tri de AjouterDocumentsModal (même point d'entrée
// que Pièces, voir PiecesTab) — reclassable et complétable ici à la main.
// `ficheDemandee` : la fiche qu'un autre onglet demande d'ouvrir (la Vue d'ensemble, BOR6T-Q2 (A)) ; absente, rien ne s'ouvre seul.
/** Le reclassement d'un document qu'aucune ligne n'a rendu : changé depuis la lecture, ou écarté par la base. */
export const CATEGORIE_DU_DOCUMENT_CHANGEE =
  'La catégorie du document n’a pas été changée : il a changé depuis la lecture de la liste, ou la base ne l’a pas laissé écrire. La liste est relue.'

export default function DocumentsTab({ dossierId, ficheDemandee = null, onFicheDemandeePrise }: {
  dossierId: string; ficheDemandee?: FicheDemandee | null; onFicheDemandeePrise?: () => void
}) {
  // Le tri choisi d'un clic sur un en-tête (16/11/2026) : l'affichage seul, remis à l'ordre d'origine au changement de dossier.
  const { tri, trierPar, choisirTri } = useTriDuTableau(dossierId)
  const { ouverts: modulesOuverts } = useModulesOuverts()
  const [documents, setDocuments] = useState<DocumentDivers[]>([])
  const [sousDossiers, setSousDossiers] = useState<SousDossier[]>([])
  const [loading, setLoading] = useState(true)
  const [categorieFilter, setCategorieFilter] = useState<'toutes' | CategorieDocument>('toutes')
  const [anneeFilter, setAnneeFilter] = useState<ValeurAnnee>('toutes')
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [ajoutOuvert, setAjoutOuvert] = useState(false)
  const [recherche, setRecherche] = useState('')

  // Documents dont on a le texte lu, et celui actuellement déplié. Les identifiants seuls : un texte
  // OCR pèse des kilo-octets, et cette liste peut compter des dizaines de lignes.
  const [avecTexteOcr, setAvecTexteOcr] = useState<Set<string>>(new Set())
  // Non nul quand la liste ci-dessus n'a PAS pu être lue. Un ensemble vide veut alors dire « je ne
  // sais pas », et surtout pas « aucun texte » : proposer « Retrouver le texte lu » sur cette base
  // paierait Textract une seconde fois sur des documents déjà lus (voir lib/texteOcr.ts).
  const [presenceTexteIncertaine, setPresenceTexteIncertaine] = useState<string | null>(null)
  // Non nul quand la liste des documents n'a pas pu être lue en entier (voir lib/lectureComplete.ts).
  const [lectureIncomplete, setLectureIncomplete] = useState<string | null>(null)
  const [referencesIncompletes, setReferencesIncompletes] = useState<string | null>(null)
  // Le texte lu ouvert sous une ligne : pas encore revenu, lu (null : aucun texte exploitable), ou refusé — trois états, comme la
  // fiche ; un null seul faisait d'un refus un « Chargement… » sans fin (26/12/2026).
  const [ocrOuvert, setOcrOuvert] = useState<{
    documentId: string
    lecture: { etat: 'chargement' } | { etat: 'lu'; texte: string | null } | { etat: 'erreur'; motif: string }
  } | null>(null)
  const [relecture, setRelecture] = useState<{ fait: number; total: number; nomFichier: string } | null>(null)
  // Le verrou est un ref, jamais l'état ci-dessus : `setRelecture` ne prend effet qu'au rendu
  // suivant, donc `disabled` laisse passer deux clics rapprochés et les deux entrent dans la
  // boucle. Ici chaque passage est un appel Textract FACTURÉ sur les mêmes documents — deux
  // boucles parallèles paieraient donc deux fois la même lecture, sans que rien ne le signale.
  const relectureEnCours = useRef(false)

  // Verrou de la conversion document → pièce, PAR DOCUMENT et non global : convertir deux documents
  // à la suite est un geste normal, les bloquer l'un l'autre transformerait le second clic en
  // silence. Deux clics sur LE MÊME document, eux, créeraient deux pièces à partir du même fichier —
  // et rien ne les rattraperait : la détection de doublon porte sur l'empreinte d'un fichier DÉPOSÉ,
  // or ici aucun fichier n'est envoyé, la pièce reprend le chemin de stockage du document.
  const conversionsEnCours = useRef(new Set<string>())

  // Verrou de « Supprimer la sélection ». La sélection n'est vidée qu'à la fin, donc le bouton reste
  // là pendant toute la boucle : un second clic relançait une seconde boucle sur les MÊMES documents,
  // dont les suppressions — déjà faites — ne touchaient plus aucune ligne, et dont le compte se serait
  // ajouté au premier. L'état, lui, ne sert qu'à griser le bouton et à dire où on en est.
  const suppressionEnCours = useRef(false)
  const [suppression, setSuppression] = useState<{ fait: number; total: number } | null>(null)
  // Verrou de « Supprimer » sur UN document — depuis la ligne ou depuis sa fiche (16/11/2026) : deux clics du même rendu
  // demandaient deux confirmations et envoyaient deux suppressions, la seconde disant « aucune ligne supprimée » sur un
  // document bel et bien parti.
  const suppressionDUnDocument = useRef(false)
  // Verrou du changement de sous-dossier depuis la fiche (DOCF-Q1, 16/11/2026) : un seul envoi à la fois, relâché après la
  // relecture — deux choix du même rendu enverraient deux mises à jour, la seconde pouvant revenir avant la première.
  const changementDeSousDossier = useRef(false)
  // Verrou du changement de catégorie, depuis la ligne ou la fiche (relecture adverse du 12/12/2026) : la mise à jour retient la
  // catégorie lue, et un second choix du même rendu, parti de la même lecture, disait « changée depuis la lecture » d'un document
  // que le premier venait de reclasser.
  const changementDeCategorie = useRef(false)

  // LA FICHE D'UN DOCUMENT DANS LE PANNEAU DE DROITE (demande du cabinet du 16/11/2026, voir FicheDocument) : un clic sur
  // une ligne l'ouvre, comme la fiche d'une pièce dans Justificatifs. L'onglet retient l'IDENTIFIANT et relit la ligne dans
  // la liste à chaque rendu (une catégorie changée s'y voit) ; `documentOuvert` le suit SANS attendre un rendu : une
  // suppression ou une conversion qui répond après qu'on a changé de document ne ferme pas la fiche du suivant.
  const panneauDocument = usePanneauDroit('document')
  const [ouvert, setOuvert] = useState<string | null>(null)
  const documentOuvert = useRef<string | null>(null)
  // Le dernier message d'erreur et le document dont un geste l'a fait naître : la fiche ne dit que ce qui la concerne.
  const [erreurDe, setErreurDe] = useState<string | null>(null)

  // Même comportement que dans PiecesTab : on ouvre en affichant « Chargement… » plutôt que de rester
  // muet assez longtemps pour qu'on reclique.
  async function basculerTexteOcr(documentId: string) {
    if (ocrOuvert?.documentId === documentId) { setOcrOuvert(null); return }
    setOcrOuvert({ documentId, lecture: { etat: 'chargement' } })
    const { texte, erreur } = await lireTexteOcrDuDocument(documentId)
    const lecture = erreur !== null ? { etat: 'erreur' as const, motif: erreur } : { etat: 'lu' as const, texte }
    setOcrOuvert((actuel) => (actuel?.documentId === documentId ? { documentId, lecture } : actuel))
  }

  // Documents dont le texte lu est identique à celui d'une autre pièce ou d'un autre document du
  // dossier. Le compte porte sur le GROUPE entier (pièces + documents) : ce qui intéresse
  // l'opérateur est « combien d'exemplaires de ce document existent », pas « combien du même côté ».
  //
  // Cet écran ne pouvait PAS porter ce badge jusqu'au 20/09/2026, et pas par oubli : aucun document
  // n'avait de texte, donc aucun groupe ne pouvait en contenir un. `relireTextesDocuments` a changé
  // ça — 36 documents lus sur le dossier `test` — et a rendu joignable un cas que seule la Checklist
  // savait compter, en renvoyant vers l'onglet Pièces où un doublon purement documentaire n'a aucune
  // ligne à afficher. Un point qui annonce « 1 » et une destination vide.
  const [doublonParDocument, setDoublonParDocument] = useState<Map<string, number>>(new Map())

  // CE QUE LA RÉVISION DES SOLDES CITE (ligne 41, lib/citationsRevisionLecture.ts) : un document cité par une décision
  // ne se supprime plus, sauf avec son dossier (`garder_source_citee`, hypothèse Q8) — ni donc ne se transforme en
  // pièce, qui le supprime. Dit AVANT le clic, sous les mots de la base. Nulle avant sa première lecture.
  const [citations, setCitations] = useState<LectureDesCitations | null>(null)
  // LE PAPIER SIGNÉ D'UNE LETTRE DE MISSION (ligne 47, LM5) : cité par une clé sans action, il ne se supprime plus (23503),
  // ni donc ne se transforme en pièce. Dit AVANT le clic. Nulle sans rien lire tant que `LETTRES_DE_MISSION_PREVUES` est baissé.
  const [papiers, setPapiers] = useState<LectureDesPapiersSignes | null>(null)
  // Le refus d'une suppression : la révision et le dossier permanent d'abord (les mots de leur garde), puis la lettre.
  const refusDuDocument = (id: string) => refusDeSuppression({ documentId: id }, citations) ?? refusDuPapierSigne(id, papiers)
  // LES FACTURES PROBABLES (relecture du 04/11/2026, D4, lib/facturesProbablesLecture.ts) : un document que la lecture a
  // rangé ici, mais dont le texte lu se donne pour une facture, le dit à sa ligne, à côté de « C'est une facture ». Nulle
  // avant sa lecture : aucune marque ne se pose.
  const [facturesProbables, setFacturesProbables] = useState<LectureDesFacturesProbables | null>(null)

  // Seule la dernière lecture partie écrit : une relecture plus ancienne, revenue après, ne remplace rien (lib/derniereLecture.ts).
  const commencerLecture = useDerniereLecture()
  // Rend les documents relus (leurs identifiants, et si la liste est revenue en entier), même quand une lecture plus récente l'a
  // dépassée : c'est un fait de la base, et la suppression coupée le lit pour trancher (12/12/2026, lib/suppressionCoupee.ts).
  async function load(): Promise<LignesRelues> {
    const courante = commencerLecture()
    setLoading(true)
    const [lectureDocuments, lectureSousDossiers] = await Promise.all([
      // Lue par tranches, triée sur un ordre TOTAL (voir lib/lectureComplete.ts) : un dossier
      // accumule un relevé par mois et par compte, plus les attestations — cette table grandit
      // toute seule, et le bouton « Retrouver le texte lu » compte ce qu'elle rend.
      lireTout<DocumentDivers>((debut, fin) =>
        supabase.from('documents_divers').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('created_at', { ascending: false }).order('id').range(debut, fin),
      ),
      lireTout<SousDossier>((debut, fin) =>
        supabase.from('sous_dossiers').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('ordre').order('nom').order('id').range(debut, fin),
      ),
    ])
    const relus: LignesRelues = { complete: lectureDocuments.complete, ids: lectureDocuments.lignes.map((d) => d.id) }
    if (!courante()) return relus
    setDocuments(lectureDocuments.lignes)
    setLectureIncomplete(lectureDocuments.complete ? null : lectureDocuments.motif)
    // À part de `lectureIncomplete` : une liste de sous-dossiers tronquée ne raccourcit pas la liste
    // des documents, elle fait AFFIRMER qu'un document n'est rangé nulle part — `sousDossierLabel`
    // rend « — » pour un sous-dossier absent, et cette colonne part telle quelle dans l'export CSV.
    // Même drapeau que sur `PiecesTab`, qui lit la même table pour la même raison.
    setReferencesIncompletes(lectureSousDossiers.complete ? null : lectureSousDossiers.motif)
    setSousDossiers(lectureSousDossiers.lignes)
    const presence = await documentsAvecTexteOcr(dossierId)
    if (!courante()) return relus
    setAvecTexteOcr(presence.avecTexte)
    setPresenceTexteIncertaine(presence.erreur)
    // Best-effort, et journalisé : un doublon non signalé laisse l'écran dans son état d'avant, il
    // ne rend rien de faux. Faire échouer tout l'onglet Documents pour ça serait disproportionné.
    const doublons = await chargerDoublonsDeTexte(dossierId).catch((err) => {
      console.error('Doublons de contenu illisibles :', err)
      return []
    })
    if (!courante()) return relus
    const parDocument = new Map<string, number>()
    for (const doublon of doublons) {
      for (const id of doublon.documentIds) parDocument.set(id, doublon.pieceIds.length + doublon.documentIds.length)
    }
    setDoublonParDocument(parDocument)
    const citationsLues = await lireCitationsDeLaRevision(dossierId)
    if (!courante()) return relus
    setCitations(citationsLues)
    const papiersLus = await lireLesPapiersSignes(dossierId)
    if (!courante()) return relus
    setPapiers(papiersLus)
    const facturesProbablesLues = await lireLesFacturesProbables(dossierId)
    if (!courante()) return relus
    setFacturesProbables(facturesProbablesLues)
    setLoading(false)
    return relus
  }

  useEffect(() => { load() }, [dossierId])

  // LA FICHE DEMANDÉE PAR LA VUE D'ENSEMBLE (BOR6T-Q2 (A), lib/ficheDemandee.ts) : un bordereau déjà déposé, nommé par sa date de
  // dépôt, ouvre ici sa fiche une fois la liste lue — la suppression y reste le geste confirmé de toujours. La demande se rend
  // aussitôt (une seule ouverture) ; introuvable dans la liste lue, l'onglet le dit.
  const [demandeIntrouvable, setDemandeIntrouvable] = useState(false)
  useEffect(() => {
    const demande = demandePour(ficheDemandee, dossierId, 'document')
    if (demande === null || loading) return
    onFicheDemandeePrise?.()
    const doc = documents.find((x) => x.id === demande.id)
    setDemandeIntrouvable(doc === undefined)
    if (doc !== undefined) ouvrirDocument(doc)
  }, [ficheDemandee, loading, documents, dossierId])

  // Documents du dossier ENTIER, pas seulement ceux du filtre affiché : un texte manquant ne dépend
  // ni de la catégorie regardée ni de l'année, et le bouton annonce son nombre — ce qu'il va traiter
  // reste donc explicite malgré tout.
  const documentsSansTexte = documentsARelire(documents, avecTexteOcr)

  // Rattrape le texte lu par l'OCR sur les documents déposés avant qu'on le conserve. Textract
  // tournait déjà sur chacun d'eux et son texte était jeté : c'est une lecture déjà payée une fois,
  // et qu'il faut repayer faute de l'avoir gardée.
  //
  // **Elle n'écrit QUE le texte** — un document n'a ni date, ni tiers, ni montant, ni statut en base,
  // donc il n'y a rien d'autre à écrire et rien à détruire (voir lib/relectureDocuments.ts).
  async function relireDocumentsSansTexte() {
    if (documentsSansTexte.length === 0 || relectureEnCours.current || presenceTexteIncertaine || lectureIncomplete !== null) return
    if (!window.confirm(
      `Relancer la lecture automatique sur ${accorder(documentsSansTexte.length, 'document')} ?\n\n` +
      `Elle archive le texte lu, pour l'afficher ensuite sous « texte lu » sur chaque ligne.\n` +
      `Rien d'autre n'est modifié — un document n'a ni date, ni montant, ni statut.\n` +
      `Chaque document repasse par l'analyse, comptez quelques secondes par fichier.`,
    )) return

    // Posé AVANT le premier `await`, sinon le verrou arrive trop tard pour servir à quelque chose.
    relectureEnCours.current = true
    setRelecture({ fait: 0, total: documentsSansTexte.length, nomFichier: '' })
    let resultat
    try {
      resultat = await relireTextesDocuments(documents, avecTexteOcr, (fait, total, nomFichier) =>
        setRelecture({ fait, total, nomFichier }),
      )
      // Relu AVANT de relâcher le verrou (relecture adverse du 12/12/2026, la règle des pièces) : relâché avant, le bouton
      // reparaissait sur la liste d'avant, et un second clic repayait la lecture des mêmes documents.
      await load()
    } finally {
      relectureEnCours.current = false
      setRelecture(null)
    }

    // Arrêtée par une coupure (relecture adverse du 12/12/2026) : dit d'abord, jamais « en échec ». Relancer reprend ce qui reste,
    // `documentsARelire` ne gardant que les documents encore sans texte lu.
    const arret = resultat.coupure === null ? [] : [
      `${CONNEXION_COUPEE_EN_TETE} avant la réponse : la lecture s’est arrêtée à « ${resultat.coupure.nomFichier} », dont le texte `
      + 'lu est peut-être archivé ; les suivants n’ont pas été envoyés. Relancez « Retrouver le texte lu » une fois le réseau '
      + 'revenu : elle ne reprend que les documents qui restent sans texte.\n',
    ]
    const lignes = [...arret, `${accorderLeGroupe(resultat.textesArchives.length, 'texte[s] archivé[s]')} — ${forme(resultat.textesArchives.length, 'visible', 'visibles')} sous « texte lu » sur chaque ligne.`]
    // Dit à part d'un échec : l'analyse a bien eu lieu et a bien été facturée, il n'y avait
    // simplement rien à lire. Les confondre ferait relancer indéfiniment sur les mêmes fichiers.
    if (resultat.sansTexte.length > 0) {
      lignes.push(
        `\n${accorder(resultat.sansTexte.length, 'document')} sans texte lisible (page blanche, photo illisible) :\n` +
        resultat.sansTexte.slice(0, 5).map((n) => `• ${n}`).join('\n') +
        (resultat.sansTexte.length > 5 ? `\n… et ${accorderLeGroupe(resultat.sansTexte.length - 5, 'autre[s]')}` : ''),
      )
    }
    if (resultat.echecs.length > 0) {
      lignes.push(
        `\n${accorderLeGroupe(resultat.echecs.length, 'document[s] en échec')} :\n` +
        resultat.echecs.slice(0, 5).map((e) => `• ${e.nomFichier} : ${e.message}`).join('\n'),
      )
    }
    window.alert(lignes.join('\n'))
  }

  // Pas de date propre au document (juste sa date d'ajout dans l'appli) — l'onglet Année filtre donc
  // sur created_at, pas sur la période réelle du document (un vieux relevé déposé aujourd'hui atterrit
  // dans l'année en cours, pas dans l'année qu'il couvre).
  const anneesDisponibles = [...new Set(documents.map((d) => anneeLocaleDe(d.created_at)))].sort((a, b) => b - a)

  const sousDossierLabel = (id: string | null) => sousDossiers.find((s) => s.id === id)?.nom ?? '—'

  // Filtres et recherche séparés : le décompte de la barre compare ce qui reste après recherche à ce
  // que les filtres laissaient passer, sinon « 3 sur 40 » mélangerait deux causes de réduction.
  const avantRecherche = documents.filter((d) => {
    if (categorieFilter !== 'toutes' && d.categorie !== categorieFilter) return false
    if (anneeFilter !== 'toutes' && anneeLocaleDe(d.created_at) !== anneeFilter) return false
    return true
  })
  // Ce qui est cherchable est ce qui est affiché sur la ligne : nom du fichier, catégorie lisible,
  // sous-dossier et date d'ajout — pas les identifiants ni les chemins de stockage, invisibles.
  const filtered = avantRecherche.filter((d) =>
    correspondALaRecherche(
      [d.nom_fichier, LABEL_CATEGORIE[d.categorie], sousDossierLabel(d.sous_dossier_id), formatDate(d.created_at)],
      recherche,
    ),
  )
  // LE TRI CHOISI PAR UN CLIC SUR UN EN-TÊTE (16/11/2026) : il ordonne les lignes et le « précédent / suivant » de la fiche ;
  // la sélection et « Tout sélectionner » restent sur `filtered`, les mêmes lignes quel que soit le tri.
  const colonnesTri: ColonneTriable<DocumentDivers>[] = [
    { cle: 'fichier', libelle: 'Fichier', type: 'texte', valeur: (d) => d.nom_fichier },
    { cle: 'categorie', libelle: 'Catégorie', type: 'texte', valeur: (d) => LABEL_CATEGORIE[d.categorie] },
    { cle: 'sousDossier', libelle: 'Sous-dossier', type: 'texte', valeur: (d) => d.sous_dossier_id ? sousDossierLabel(d.sous_dossier_id) : null },
    { cle: 'ajout', libelle: 'Ajouté le', type: 'date', valeur: (d) => d.created_at },
  ]
  const affiches = trierLignes(filtered, colonnesTri, tri)

  function afficherDocument(id: string | null) {
    documentOuvert.current = id
    setOuvert(id)
  }

  function ouvrirDocument(doc: DocumentDivers) {
    if (!panneauDocument.ouvrir()) return
    afficherDocument(doc.id)
  }

  function fermerFiche() {
    if (panneauDocument.fermer()) afficherDocument(null)
  }

  // Le document est parti (supprimé, ou devenu une pièce) : sa fiche se ferme, comme celle d'une pièce supprimée dans
  // Justificatifs — seulement si c'est encore lui qu'elle montre.
  function quitterLaFicheDe(id: string) {
    if (documentOuvert.current === id) fermerFiche()
  }

  // La fiche ne montre qu'un document qui existe encore dans la liste lue ; elle suit la liste AFFICHÉE (filtres et
  // recherche) pour « précédent » et « suivant ».
  const docOuvert = ouvert ? documents.find((d) => d.id === ouvert) ?? null : null
  const ficheVisible = docOuvert !== null && panneauDocument.ouvert
  const rangOuvert = docOuvert ? affiches.findIndex((d) => d.id === docOuvert.id) : -1
  const navigationFiche = {
    position: rangOuvert === -1 ? 'Document hors de la liste affichée' : `Document ${rangOuvert + 1} sur ${affiches.length}`,
    precedent: rangOuvert > 0 ? () => ouvrirDocument(affiches[rangOuvert - 1]) : null,
    suivant: rangOuvert !== -1 && rangOuvert < affiches.length - 1 ? () => ouvrirDocument(affiches[rangOuvert + 1]) : null,
  }

  async function changerCategorie(doc: DocumentDivers, categorie: CategorieDocument) {
    if (changementDeCategorie.current) return
    setErreurDe(doc.id)
    // Posé AVANT le `try` et avant le premier `await`, relâché après la relecture.
    changementDeCategorie.current = true
    try {
      // La catégorie lue se retient, et la ligne rendue se lit (audit du 28/11/2026) : une mise à jour que la base n'applique
      // pas ne lève rien, et un document reclassé depuis un autre onglet était reclassé ici sans que personne le voie.
      const { data: reclasse, error: erreurCategorie } = await supabase.from('documents_divers').update({ categorie })
        .eq('id', doc.id).eq('categorie', doc.categorie).select('id').maybeSingle()
      // Refusé, le choix se DIT : la relecture remet l'ancienne catégorie dans la liste, et sans un mot l'opérateur
      // croirait son choix pris — puis chercherait le document sous la nouvelle. Coupé, l'issue est inconnue (relecture adverse
      // du 12/12/2026) : la liste relue la montre, jamais « n’a pas pu être changée ».
      setError(erreurCategorie
        ? gesteDuCabinetCoupe(erreurCategorie, 'la catégorie du document est peut-être changée')
          ?? `La catégorie du document n’a pas pu être changée : ${finDePhrase(messageErreur(erreurCategorie, 'refus de la base'))}`
        : reclasse ? null : CATEGORIE_DU_DOCUMENT_CHANGEE)
      await load()
    } finally {
      changementDeCategorie.current = false
    }
  }

  // LE SOUS-DOSSIER D'UN DOCUMENT, CHOISI DANS SA FICHE (DOCF-Q1 (A), 16/11/2026), comme celui d'une pièce dans la sienne.
  // La policy `documents_divers_admins_all` ouvre la mise à jour au cabinet du dossier ; la base ne vérifie pas que le
  // sous-dossier soit de CE dossier (une clé étrangère simple vers `sous_dossiers`) : l'écran n'offre que ceux qu'il a lus
  // sur ce dossier, lus en entier, et le revérifie ici. Mutation optimiste, annulée sur un refus ou sur zéro ligne modifiée
  // (la policy qui écarte la ligne, ou un document déjà parti), puis relecture.
  async function changerSousDossier(doc: DocumentDivers, sousDossierId: string | null) {
    if (changementDeSousDossier.current) return
    setErreurDe(doc.id)
    const choix = choixDuSousDossier()
    if (!choix.offert) {
      setError(choix.motif)
      return
    }
    if (sousDossierId !== null && !choix.sousDossiers.some((s) => s.id === sousDossierId)) {
      setError('Ce sous-dossier n’est pas un sous-dossier de ce dossier : le document garde le sien.')
      return
    }
    if (sousDossierId === doc.sous_dossier_id) return
    // Posé AVANT le `try` et avant le premier `await`, relâché après la relecture.
    changementDeSousDossier.current = true
    const avant = doc.sous_dossier_id
    setDocuments((liste) => liste.map((d) => (d.id === doc.id ? { ...d, sous_dossier_id: sousDossierId } : d)))
    try {
      const { data, error: erreurMaj } = await supabase
        .from('documents_divers').update({ sous_dossier_id: sousDossierId }).eq('id', doc.id).select('id').maybeSingle()
      if (erreurMaj || !data) {
        setDocuments((liste) => liste.map((d) => (
          d.id === doc.id && d.sous_dossier_id === sousDossierId ? { ...d, sous_dossier_id: avant } : d)))
        // Coupé, l'issue est inconnue (relecture adverse du 12/12/2026) : le choix revient à la valeur d'avant le temps que la
        // liste relue dise celle de la base, et la phrase ne dit pas l'échec.
        setError(erreurMaj
          ? gesteDuCabinetCoupe(erreurMaj, 'le sous-dossier du document est peut-être changé')
            ?? `Le sous-dossier du document n’a pas pu être changé : ${finDePhrase(messageErreur(erreurMaj, 'refus de la base'))}`
          : 'Le sous-dossier du document n’a pas été changé : la base n’a modifié aucune ligne (le document a peut-être été retiré entre-temps).')
      } else {
        setError(null)
      }
      await load()
    } finally {
      changementDeSousDossier.current = false
    }
  }

  // Le choix d'un sous-dossier ne s'offre que sur la liste des sous-dossiers de ce dossier lue EN ENTIER : lue en partie, un
  // sous-dossier manquerait au choix, et le document paraîtrait n'en avoir aucun.
  function choixDuSousDossier(): { offert: true; sousDossiers: readonly SousDossier[] } | { offert: false; motif: string } {
    if (loading) return { offert: false, motif: 'La liste des sous-dossiers se lit : le sous-dossier se choisira ensuite.' }
    if (referencesIncompletes !== null) {
      return {
        offert: false,
        motif: `La liste des sous-dossiers n’a pas pu être lue en entier (${referencesIncompletes}) : le sous-dossier ne se change pas d’ici.`,
      }
    }
    // Ceux de CE dossier : `load` les lit par `.eq('dossier_id', dossierId)`.
    return { offert: true, sousDossiers }
  }

  // Un verrou à lui : deux clics du même rendu n'ouvrent pas deux onglets.
  const ouvertureEnCours = useRef(false)
  async function voir(storagePath: string) {
    if (ouvertureEnCours.current) return
    ouvertureEnCours.current = true
    try {
      const resultat = await ouvrirApercu('pieces', storagePath, 300, dossierId)
      if (!resultat.ok) window.alert(resultat.message)
    } finally {
      ouvertureEnCours.current = false
    }
  }

  // Supprime UN document : la ligne d'abord, le fichier ensuite — et seulement si la ligne est bien
  // partie. Rend la raison d'un échec, ou `null`.
  //
  // « Bien partie » se LIT : la suppression rend la ligne supprimée (`.select('id')`), car PostgREST
  // rend une suppression qui ne touche aucune ligne comme un succès — la policy a écarté la ligne, ou un
  // autre onglet l'a déjà retirée. Retirer le fichier sur la seule absence d'erreur laissait, dans le
  // premier cas, une ligne bien visible qui désigne un fichier disparu : pire qu'un orphelin — le
  // téléchargement casse, et l'empreinte SHA-256 que la piste d'audit donne pour preuve ne vérifie plus
  // rien. Une seule ligne au plus (la clé primaire), d'où `maybeSingle`.
  async function supprimerUnDocument(doc: DocumentDivers): Promise<string | null | { coupure: unknown }> {
    const { data, error } = await supabase.from('documents_divers').delete().eq('id', doc.id).select('id').maybeSingle()
    // Une réponse perdue n'est pas un refus (relecture adverse du 12/12/2026, la règle des pièces) : le document est peut-être
    // parti, son fichier resté. Un lot s'arrête.
    if (error && estUneCoupureDuReseau(error)) return { coupure: error }
    if (error) return messageDUneSuppressionRetenue(error) ?? messageErreur(error, 'suppression refusée par la base')
    if (!data) return AUCUNE_LIGNE_SUPPRIMEE
    // LE FICHIER D'UN DOCUMENT PEUT ÊTRE AUSSI CELUI D'UNE PIÈCE (relecture du 12/12/2026) : « C'est une facture » crée la
    // pièce sur le MÊME chemin, puis retire le document ; quand ce retrait échoue, ou que le texte lu ne se rattache pas,
    // l'écran dit « retirez-le à la main » — et ce geste retirait le fichier de la pièce née, qui ne s'ouvrait plus. Le
    // fichier ne part donc que si aucune pièce du dossier ne le désigne encore, compté par la base ; un compte illisible le
    // garde (un fichier sans ligne part avec le dossier ; une pièce sans fichier ne se répare pas).
    // La règle est commune aux deux sens (lib/fichierEncoreDesigne.ts) : la suppression d'une pièce garde de même le fichier
    // qu'un document désigne encore.
    if (await fichierEncoreDesigne(dossierId, doc.storage_path, ['pieces'], 'DocumentsTab')) return null
    await retirerFichiers('pieces', [doc.storage_path], 'DocumentsTab', dossierId)
    return null
  }

  async function supprimer(doc: DocumentDivers) {
    if (suppressionDUnDocument.current) return
    setErreurDe(doc.id)
    // Le bouton n'est pas offert sur un document cité : si la lecture change entre-temps, la phrase de la base se dit
    // ici plutôt qu'une confirmation qui mènerait à son refus.
    const refus = refusDuDocument(doc.id)
    if (refus) {
      setError(refus)
      return
    }
    if (!window.confirm(`Supprimer définitivement "${doc.nom_fichier}" ?`)) return
    // Posé AVANT le `try` et avant le premier `await`, relâché après la relecture.
    suppressionDUnDocument.current = true
    try {
      const motif = await supprimerUnDocument(doc)
      if (motif !== null && typeof motif === 'object') {
        // LA LISTE RELUE TRANCHE (12/12/2026, la règle des pièces, lib/suppressionCoupee.ts) : revenue en entier sans le document, il
        // est supprimé et son fichier part sous les règles de la suppression rendue ; encore là, ou relue en partie, rien ne part.
        // Une relecture qui lève ne tranche rien (nulle).
        const relus = await load().catch((erreur: unknown) => { console.error(erreur); return null })
        const tranchee = await trancherLaSuppressionCoupeeDUnDocument(doc, dossierId, relus, 'DocumentsTab')
        if (tranchee.issue === 'supprimee') quitterLaFicheDe(doc.id)
        setError(phraseDeLaSuppressionCoupeeDUnDocument(tranchee.issue, tranchee.fichiers))
        return
      }
      setError(motif === null ? null : messageBilanSuppression({ demandes: 1, supprimes: 0, motifs: [motif] }))
      if (!motif) quitterLaFicheDe(doc.id)
      await load()
    } finally {
      suppressionDUnDocument.current = false
    }
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAll() {
    if (selected.size === filtered.length && filtered.length > 0) {
      setSelected(new Set())
    } else {
      setSelected(new Set(filtered.map((d) => d.id)))
    }
  }

  // Document par document, pas un `.in()` groupé : un refus sur l'un ne doit pas empêcher les autres
  // de partir, et chaque fichier ne part qu'après SA ligne. Chaque refus est compté avec sa raison et
  // dit à la fin — jamais sauté en silence : la liste relue faisait reparaître le document refusé au
  // milieu des autres, sans un mot, sur un geste que l'opérateur venait de confirmer.
  async function supprimerSelection() {
    if (suppressionEnCours.current) return
    // Ce qui est vraiment dans la liste : un identifiant resté sélectionné après une relecture qui ne
    // le rend plus n'a rien à supprimer, et ne doit pas gonfler le compte annoncé.
    const selection = documents.filter((d) => selected.has(d.id))
    if (selection.length === 0) return
    // UN DOCUMENT CITÉ PAR LA RÉVISION NE SE SUPPRIME PLUS (`garder_source_citee`) : écarté de la sélection, chacun
    // nommé avec la phrase de la base, plutôt qu'un refus de la base document par document.
    const cites = selection.flatMap((d) => {
      const refus = refusDuDocument(d.id)
      return refus === null ? [] : [{ document: d, refus }]
    })
    const cibles = selection.filter((d) => !cites.some((c) => c.document.id === d.id))
    const listeDesCites = cites.slice(0, 5).map((c) => `• ${c.document.nom_fichier} — ${c.refus}`).join('\n')
      + (cites.length > 5 ? `\n… et ${accorderLeGroupe(cites.length - 5, 'autre[s]')}` : '')
    // La révision des soldes, comme hier ; le dossier permanent, ou les deux, quand c'est lui qui cite.
    const sortes = cites.map((c) => quiCite({ documentId: c.document.id }, citations))
    // Un document que ni la révision ni le dossier permanent ne citent l'est par une lettre de mission.
    const citant = !sortes.includes(null) ? citantDe(sortes)
      : sortes.every((s) => s === null) ? 'une lettre de mission' : `${citantDe(sortes)} et une lettre de mission`
    if (cibles.length === 0) {
      setErreurDe(null)
      setError(cites.length === 1 ? cites[0].refus
        : `Ces ${cites.length} documents sont cités par ${citant} : ils ne se suppriment plus.\n${listeDesCites}`)
      return
    }
    const avertissementCites = cites.length === 0 ? ''
      : `\n\n${cites.length === 1 ? 'Un document de la sélection reste' : `${cites.length} documents de la sélection restent`}, `
        + `cité${cites.length > 1 ? 's' : ''} par ${citant} :\n${listeDesCites}`
    if (!window.confirm(confirmationSuppression(cibles.length) + avertissementCites)) return
    // Posé AVANT le `try` et avant le premier `await` : un verrou posé après ne verrouille rien.
    suppressionEnCours.current = true
    setSuppression({ fait: 0, total: cibles.length })
    setErreurDe(null)
    try {
      let supprimes = 0
      const motifs: string[] = []
      // LE LOT COUPÉ S'ARRÊTE (relecture adverse du 12/12/2026, la règle des pièces) : les suivants partiraient dans le même vide,
      // et le document en cours est peut-être supprimé — jamais « n’a pas pu l’être ».
      let coupe: { doc: DocumentDivers; rang: number } | null = null
      for (const [rang, doc] of cibles.entries()) {
        const motif = await supprimerUnDocument(doc)
        if (motif !== null && typeof motif === 'object') { coupe = { doc, rang }; break }
        if (motif) motifs.push(motif)
        else {
          supprimes++
          quitterLaFicheDe(doc.id)
        }
        setSuppression({ fait: rang + 1, total: cibles.length })
      }
      if (coupe !== null) {
        // Coupé, la sélection reste : la relecture retire d'elle ce qui est parti, et un nouveau clic reprend les suivants.
        // Relu AVANT de relâcher le verrou (ci-dessous) ; une relecture qui lève ne tranche rien (nulle).
        const relus = await load().catch((erreur: unknown) => { console.error(erreur); return null })
        // LA LISTE RELUE TRANCHE (12/12/2026, la règle des pièces, lib/suppressionCoupee.ts) : revenue en entier sans le document en
        // cours, il est compté supprimé et son fichier part sous les règles de la suppression rendue ; encore là, ou relue en
        // partie, rien ne part, et la phrase d'hier reste.
        const tranchee = await trancherLaSuppressionCoupeeDUnDocument(coupe.doc, dossierId, relus, 'DocumentsTab')
        if (tranchee.issue === 'supprimee') quitterLaFicheDe(coupe.doc.id)
        setError(phraseDuLotDeDocumentsCoupe({
          issue: tranchee.issue, fichiers: tranchee.fichiers, supprimeesAvant: supprimes, total: cibles.length,
          restantes: cibles.length - coupe.rang - 1, refus: motifs,
        }))
        return
      }
      setError(messageBilanSuppression({ demandes: cibles.length, supprimes, motifs }))
      setSelected(new Set())
      // Relu AVANT de relâcher le verrou : l'écran montre ce que la base garde, et un clic de plus
      // pendant la relecture viserait encore des documents que la liste affichée croit présents.
      await load()
    } finally {
      suppressionEnCours.current = false
      setSuppression(null)
    }
  }

  // Bascule vers l'onglet Pièces un document mal classé (une vraie facture passée à tort en document
  // divers) — recrée une pièce à partir du même fichier déjà en storage, à compléter/extraire ensuite
  // comme n'importe quelle autre pièce.
  async function convertirEnPiece(doc: DocumentDivers) {
    // Posé AVANT le premier `await` — un verrou posé après ne verrouille rien.
    if (conversionsEnCours.current.has(doc.id)) return
    setErreurDe(doc.id)
    // AVANT DE CRÉER LA PIÈCE : la conversion supprime le document en dernier, et la base refuse de supprimer un document
    // que la révision cite. Dit après, la pièce serait née et le document resté — le même fichier sous deux lignes, dont
    // la suppression de la pièce retirerait le fichier que la décision cite. Et sur une lecture des citations partielle
    // ou pas encore revenue, rien ne dit que le document n'est pas cité : la conversion attend.
    const refus = refusDuDocument(doc.id)
    if (refus) {
      setError(`« C'est une facture » retirerait ce document d'ici : ${refus}`)
      return
    }
    if (citations === null || citations.motif !== null) {
      setError(conversionSuspendue(citations))
      return
    }
    // Les lettres de mission lues en partie : rien ne dit que ce document n'en est pas le papier signé.
    if (papiers !== null && papiers.motif !== null) {
      setError(`« C'est une facture » attend : les lettres de mission de ce dossier n’ont pas pu être lues en entier (${papiers.motif}).`)
      return
    }
    conversionsEnCours.current.add(doc.id)
    try {
      // La session relue d'abord (relecture du 12/12/2026) : sans elle, `userData.user!.id` levait dans le gestionnaire du clic,
      // et rien ne se disait.
      const { data: userData, error: erreurSession } = await supabase.auth.getUser()
      const utilisateur = userData?.user ?? null
      if (erreurSession || utilisateur === null) {
        // Une coupure n'est pas une session perdue (relecture adverse du 12/12/2026) : « reconnectez-vous » ne la répare pas.
        setError(erreurSession && estUneCoupureDuReseau(erreurSession)
          ? `« C’est une facture » n’a rien créé : ${CONNEXION_COUPEE} avant la relecture de votre session. Recommencez une fois le réseau revenu.`
          : '« C’est une facture » n’a rien créé : votre session n’a pas pu être relue. Reconnectez-vous, puis recommencez.')
        return
      }
      // Le texte est lu AVANT toute suppression : il est rattaché au document, et la suppression de
      // celui-ci l'emporterait en cascade. C'est précisément ce qui a fait perdre leur texte aux trois
      // SNIR du dossier de test quand ils ont été déplacés vers Documents.
      //
      // Et la lecture doit DIRE si elle a échoué : « pas de texte » et « lecture refusée » rendent
      // tous deux null, mais le second veut dire qu'un texte existe peut-être et qu'on s'apprête à
      // l'effacer. Dans le doute, on ne convertit pas — rien n'est encore créé à cet instant, donc
      // renoncer ici ne laisse rien à moitié fait.
      // UNE PIÈCE DÉSIGNE DÉJÀ CE FICHIER (relecture du 12/12/2026, lot 35) : une conversion précédente a créé la pièce, puis
      // n'a pas pu retirer le document, et le geste reste offert. Recliquer créait une SECONDE pièce sur le même chemin — rien
      // en base ne l'empêche — dont la suppression retirait le fichier de l'autre. Compté par la base, avant toute écriture ;
      // un compte illisible ne prouve rien : la conversion attend.
      const designations = await compterLesDesignations('pieces', dossierId, doc.storage_path)
      if (!designations.lu) {
        setError(
          `« C’est une facture » n’a rien créé : les pièces de ce dossier qui désignent ce fichier n’ont pas pu être comptées ` +
          `(${designations.raison}). Recommencez dans un instant.`,
        )
        return
      }
      if (designations.nombre > 0) {
        setError(
          '« C’est une facture » n’a rien créé : une pièce de ce dossier désigne déjà ce fichier, dans Justificatifs. ' +
          'Seul ce document reste à retirer d’ici : « Supprimer » le retire, le fichier restant à la pièce.',
        )
        return
      }

      // LE FIL DES PRÉCISIONS (26/12/2026) : il part avec le document (la cascade de `piece_commentaires.document_id`), sans un mot
      // jusqu'ici. Une parole datée ne se recopie pas sous la session du cabinet : la question le nomme, sur un fil lu en entier.
      const fil = await lireTout<PrecisionDuDocument>((debut, fin) => supabase
        .from('piece_commentaires')
        .select('id, origine, texte, created_at', { count: 'exact' })
        .eq('dossier_id', dossierId)
        .eq('document_id', doc.id)
        .order('created_at')
        .order('id')
        .range(debut, fin))
      if (!fil.complete) {
        setError(
          `« C’est une facture » n’a rien créé : les précisions posées sur ce document n’ont pas pu être lues en entier ` +
          `(${fil.motif ?? 'lecture incomplète'}). Recommencez dans un instant.`,
        )
        return
      }

      const { texte, erreur } = await lireTexteOcrDuDocument(doc.id)
      if (erreur) {
        setError(`Le texte lu de ce document n'a pas pu être relu (${erreur}) — conversion annulée pour ne pas le perdre.`)
        return
      }

      const question = questionDesPrecisionsPerdues(doc.nom_fichier, fil.lignes)
      if (question !== null && !window.confirm(question)) return

      const ligneDeLaPiece = {
        dossier_id: dossierId,
        storage_path: doc.storage_path,
        // L'empreinte suit le fichier (26/12/2026) : sans elle, le document parti, le même fichier redéposé n'était plus un
        // doublon (`fichierDejaPresent`, `doublon_au_depot`), et la piste d'audit disait la pièce « sans empreinte ».
        storage_hash: doc.storage_hash,
        nom_fichier: doc.nom_fichier,
        sous_dossier_id: doc.sous_dossier_id,
        type_piece: 'achat',
        statut: 'a_valider',
      }
      // L'auteur du dépôt suit aussi (26/12/2026) : au nom du cabinet, un accès sans « Dossier » ne lisait plus ni la pièce ni son
      // fichier (B6c, `uploaded_by`), qu'il lisait en document (`deposant`). Sans déposant (reçu par e-mail, d'avant B6a), la session.
      const auteur = doc.deposant ?? utilisateur.id
      let creation = await supabase.from('pieces').insert({ ...ligneDeLaPiece, uploaded_by: auteur }).select('id').single()
      // Le déposant n'a pas de clé étrangère, `uploaded_by` si : son compte retiré depuis, la base refuse sans rien créer, et la
      // pièce naît sous la session, comme avant — une seule nouvelle tentative, sur ce refus-là seulement.
      if (auteur !== utilisateur.id && compteDuDeposantRetire(creation.error)) {
        creation = await supabase.from('pieces').insert({ ...ligneDeLaPiece, uploaded_by: utilisateur.id }).select('id').single()
      }
      const { data: piece, error: insertError } = creation
      if (insertError || !piece) {
        // Le message brut seul se disait (l'anglais de la base, « TypeError: Load failed » au téléphone) : la phrase, puis la raison ;
        // une coupure, l'issue inconnue — la pièce a pu être créée (relecture adverse du 12/12/2026).
        setError(insertError
          ? finDePhrase(echecDuGeste('« C’est une facture » n’a pas créé la pièce', insertError, 'refus de la base'))
          : "La conversion n'a rien rendu.")
        return
      }

      // Rattaché à la pièce avant que le document ne disparaisse — sinon le texte serait perdu au
      // moment même où il redevient utile, sur une pièce qu'il faut justement arbitrer.
      //
      // Et ce rattachement se VÉRIFIE : raté, la suppression du document qui suit emporterait le texte en cascade —
      // exactement la perte que la relecture ci-dessus refuse de risquer. Le document reste donc, avec son texte.
      const erreurTexte = await enregistrerTexteOcr(dossierId, { type: 'piece', id: piece.id as string }, texte)
      if (erreurTexte) {
        // Coupé, le texte est peut-être rattaché (relecture adverse du 12/12/2026) : le dire « pas rattaché » ferait douter d'une
        // pièce complète ; le document reste de même, et se retire une fois le texte vu sur la pièce.
        setError(estUneCoupureDuReseau(erreurTexte)
          ? 'La pièce a bien été créée dans Justificatifs ; la connexion à internet s’est coupée avant la réponse au rattachement de '
            + 'son texte lu, qui est peut-être fait. Le document reste ici pour ne pas perdre ce texte : retirez-le une fois le '
            + '« texte lu » vu sur la pièce, dans Justificatifs.'
          : `La pièce a bien été créée dans Justificatifs, mais le texte lu n'a pas pu lui être rattaché (${erreurTexte}) : ` +
            `le document reste ici pour ne pas perdre ce texte. Retirez-le à la main une fois la pièce complétée.`,
        )
        await load()
        return
      }

      // La suppression est vérifiée, et son échec se DIT : la pièce, elle, est déjà créée. Passé
      // sous silence, le même fichier vivrait des deux côtés, et le réflexe — recliquer — créerait
      // une pièce de plus à chaque fois.
      //
      // « Retiré » se LIT (`.select('id')`) : PostgREST rend une suppression qui ne touche aucune ligne
      // comme un succès — la policy a écarté la ligne, ou un autre onglet l'a déjà retirée.
      const { data: retire, error: deleteError } = await supabase
        .from('documents_divers').delete().eq('id', doc.id).select('id').maybeSingle()
      if (deleteError && estUneCoupureDuReseau(deleteError)) {
        // La réponse perdue n'est pas un refus (relecture adverse du 12/12/2026) : le document est peut-être retiré, la liste relue
        // le dit, et « retirez-le à la main » ne vaut que s'il y est encore.
        setError(
          'La pièce a bien été créée dans Justificatifs ; la connexion à internet s’est coupée avant la réponse au retrait du '
          + 'document, qui est peut-être fait. Relisez la liste une fois le réseau revenu : s’il y est encore, retirez-le à la '
          + 'main, sinon le même fichier existe en double.',
        )
      } else if (deleteError) {
        setError(
          `La pièce a bien été créée dans Justificatifs, mais le document n'a pas pu être retiré d'ici ` +
          `(${messageErreur(deleteError, 'refus de la base')}). Retirez-le à la main, sinon le même fichier existe en double.`,
        )
      } else if (!retire) {
        setError(
          `La pièce a bien été créée dans Justificatifs, mais le document n'a pas été retiré d'ici ` +
          `(${AUCUNE_LIGNE_SUPPRIMEE}). S'il est encore dans la liste, retirez-le à la main, sinon le même fichier existe en double.`,
        )
      } else {
        setError(null)
        // Le document est devenu une pièce : sa fiche n'a plus rien à montrer.
        quitterLaFicheDe(doc.id)
      }
      // Relu AVANT de relâcher le verrou (relecture adverse du 12/12/2026) : un clic de plus sur la liste d'avant visait un
      // document que la conversion venait de retirer.
      await load()
    } finally {
      conversionsEnCours.current.delete(doc.id)
    }
  }

  return (
    <>
      {demandeIntrouvable && <p className="error-text" role="status">{FICHE_DEMANDEE_INTROUVABLE.document}</p>}
      <p className="muted" style={{ marginTop: -8, marginBottom: 4 }}>
        Relevés bancaires, attestations, appels de cotisation — les documents sans montant à
        ventiler, triés et classés ici automatiquement plutôt que dans Justificatifs.
      </p>
      <details className="muted" style={{ marginBottom: 20 }}>
        <summary style={{ cursor: 'pointer' }}>En savoir plus</summary>
        <p style={{ marginTop: 6, marginBottom: 0 }}>
          Reclassez ou convertissez en justificatif si le tri automatique s'est trompé ; un appel de
          cotisation se rattache à une échéance depuis l'onglet Cotisations.
        </p>
      </details>

      <AnneeTabs annees={anneesDisponibles} valeur={anneeFilter} onChange={setAnneeFilter} />

      <div style={{ marginBottom: 14 }}>
        <BarreRecherche
          valeur={recherche}
          onChange={setRecherche}
          placeholder="Rechercher un document, une catégorie, un sous-dossier…"
          affiches={filtered.length}
          total={avantRecherche.length}
        />
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className={`btn btn-sm ${categorieFilter === 'toutes' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setCategorieFilter('toutes')}>
            Toutes
          </button>
          {(Object.keys(LABEL_CATEGORIE) as CategorieDocument[]).map((c) => (
            <button key={c} className={`btn btn-sm ${categorieFilter === c ? 'btn-primary' : 'btn-outline'}`} onClick={() => setCategorieFilter(c)}>
              {LABEL_CATEGORIE[c]}
            </button>
          ))}
          {filtered.length > 0 && (
            <button className="btn btn-outline btn-sm" onClick={toggleSelectAll}>
              {selected.size === filtered.length ? 'Tout désélectionner' : 'Tout sélectionner'}
            </button>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {/* Sur une liste lue en partie, la relecture facturée ne s'offre pas (relecture du 12/12/2026) : son nombre ne serait
              pas celui du dossier, et une lecture partielle ne commande aucune écriture. */}
          {documentsSansTexte.length > 0 && !presenceTexteIncertaine && lectureIncomplete === null && (
            <button
              className="btn btn-outline btn-sm"
              disabled={relecture !== null}
              onClick={relireDocumentsSansTexte}
              title="Relance la lecture automatique pour archiver le texte lu sur ces documents et pouvoir le relire ici. Rien d'autre n'est modifié."
            >
              {relecture
                ? `Lecture… ${relecture.fait}/${relecture.total}${relecture.nomFichier ? ` — ${relecture.nomFichier}` : ''}`
                : `Retrouver le texte lu (${documentsSansTexte.length})`}
            </button>
          )}
          {selected.size > 0 && (
            <button className="btn btn-danger btn-sm" disabled={suppression !== null} onClick={supprimerSelection}>
              {suppression ? `Suppression… ${suppression.fait}/${suppression.total}` : `Supprimer la sélection (${selected.size})`}
            </button>
          )}
          <button className="btn btn-primary btn-sm" onClick={() => setAjoutOuvert(true)}>+ Ajouter des documents</button>
        </div>
      </div>

      <BandeauLecturePartielle
        quoi="Les documents du dossier"
        accord="lus"
        motif={lectureIncomplete}
        consequence="La liste ci-dessous n’est donc pas complète — rechargez la page avant de vous y fier."
      />

      <BandeauLecturePartielle
        quoi="Les décisions de la révision des soldes et leurs preuves"
        motif={citations?.motifRevision ?? null}
        consequence={
          'Un document cité par la révision peut donc paraître supprimable : l’application refusera alors de le supprimer, et ' +
          'dira pourquoi. « C’est une facture » attend : sur un document cité, la pièce naîtrait et le document resterait.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les lettres de mission de ce dossier"
        motif={papiers?.motif ?? null}
        consequence={
          'Le papier signé d’une lettre peut donc paraître supprimable : l’application refusera alors de le supprimer. « C’est une '
          + 'facture » attend sur lui de même.'
        }
      />
      <BandeauLecturePartielle
        quoi="Les entrées du dossier permanent"
        motif={citations?.motifDossierPermanent ?? null}
        consequence={
          'Un document cité par le dossier permanent peut donc paraître supprimable : l’application refusera alors de le ' +
          'supprimer, et dira pourquoi. « C’est une facture » attend : sur un document cité, la pièce naîtrait et le ' +
          'document resterait.'
        }
      />

      <BandeauLecturePartielle
        quoi="La liste des sous-dossiers"
        accord="lue"
        motif={referencesIncompletes}
        consequence={
          'Un document peut donc s’afficher — et s’exporter — sans sous-dossier alors qu’il en a un.'
        }
      />

      {presenceTexteIncertaine && (
        // Dit pourquoi le bouton a disparu, plutôt que de le laisser manquer sans raison visible.
        <p className="error-text">
          La liste des textes déjà lus n'a pas pu être chargée ({presenceTexteIncertaine}) —
          « Retrouver le texte lu » est masqué : relancer la lecture repaierait Textract sur des
          documents dont le texte est peut-être déjà archivé.
        </p>
      )}

      {error && <p className="error-text">{error}</p>}
      {facturesProbables?.motif && (
        <p className="muted" style={{ fontSize: '0.82rem' }} title={facturesProbables.motif}>
          Les factures rangées ici par la lecture n’ont pas pu être relevées : aucune n’est marquée « Facture probable ».
        </p>
      )}

      {/* Repliée en fiches sous 860 pixels de carte (08/10/2026) : la catégorie et les deux boutons de chaque document —
          « C'est une facture », « Supprimer » — passaient derrière un défilement latéral, que le nom d'un fichier sans espace (rien
          à couper) allongeait encore : sur téléphone, et volet de droite ouvert dans le panneau central. Les colonnes masquées sur
          téléphone le restent. `table-empilable-en-carte` rend aux fiches le jeu que la carte, sans marge, ne leur donne pas. */}
      <div className="card table-scroll" style={{ padding: 0 }}>
        {loading ? (
          <p className="muted" style={{ padding: 20 }}>Chargement…</p>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            {/* Le vide ne se dit que d'une liste lue en entier (relecture du 12/12/2026) : lue en partie, rien n'affirme
                qu'aucun document ne réponde aux filtres. */}
            {lectureIncomplete !== null ? 'Aucun document ne s’affiche : la liste du dossier n’a pas été lue en entier. Rechargez la page.'
              : recherche.trim() ? `Aucun document ne correspond à « ${recherche.trim()} ».` : 'Aucun document.'}
          </div>
        ) : (
          <div className="tableau-adaptable">
            <SelecteurDeTri colonnes={colonnesTri} etat={tri} onChoisir={choisirTri} />
            <table className="table-empilable table-empilable-en-carte">
              <thead>
                <tr>
                  <th className="col-checkbox"></th>
                  <EnTeteTriable colonne="fichier" etat={tri} onTrier={trierPar}>Fichier</EnTeteTriable>
                  <EnTeteTriable colonne="categorie" etat={tri} onTrier={trierPar}>Catégorie</EnTeteTriable>
                  <EnTeteTriable colonne="sousDossier" etat={tri} onTrier={trierPar} className="hide-mobile">Sous-dossier</EnTeteTriable>
                  <EnTeteTriable colonne="ajout" etat={tri} onTrier={trierPar} className="hide-mobile">Ajouté le</EnTeteTriable>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {affiches.map((d) => (
                  <Fragment key={d.id}>
                  <tr className={`clickable${ficheVisible && docOuvert?.id === d.id ? ' ligne-ouverte' : ''}`}>
                    <td className="col-checkbox" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={selected.has(d.id)} onChange={() => toggleSelect(d.id)} />
                    </td>
                    <td data-libelle="Fichier" onClick={() => ouvrirDocument(d)}>
                      {/* Une `div` : repliée, la cellule est une rangée flex, et chaque enfant direct y serait une pièce à part. */}
                      <div>
                        {/* Le nom ouvre la fiche du document dans le volet de droite (16/11/2026) — l'aperçu et les gestes ; le
                            fichier s'ouvre en grand depuis elle (« Ouvrir dans un onglet »). Le clic remonte à la cellule. */}
                        <a href="#" className="nom-fichier" onClick={(e) => e.preventDefault()}>{d.nom_fichier}</a>
                        {d.attached_to_cotisation_id && <span className="badge badge-ok" style={{ marginLeft: 8 }}>Rattaché à une échéance</span>}
                        {!d.attached_to_cotisation_id && facturesProbables?.documents.has(d.id) && (
                          <span className="badge badge-warning" style={{ marginLeft: 8, fontSize: '0.7rem' }} title={PHRASE_FACTURE_PROBABLE}>
                            Facture probable
                          </span>
                        )}
                        {doublonParDocument.has(d.id) && (
                          <span
                            className="badge badge-danger"
                            style={{ marginLeft: 8, fontSize: '0.7rem' }}
                            title={`${doublonParDocument.get(d.id)} pièces/documents de ce dossier ont exactement le même texte lu — c'est le même document déposé plusieurs fois, sous des fichiers différents. L'empreinte du fichier ne peut pas le voir.`}
                          >
                            Doublon de contenu
                          </span>
                        )}
                        {refusDuDocument(d.id) && (
                          <span className="badge badge-neutral" style={{ marginLeft: 8, fontSize: '0.7rem' }}>
                            {quiCite({ documentId: d.id }, citations) === 'dossier-permanent' ? 'Cité par le dossier permanent'
                              : quiCite({ documentId: d.id }, citations) === 'revision' ? 'Cité par la révision' : 'Papier signé d’une lettre de mission'}
                          </span>
                        )}
                        {avecTexteOcr.has(d.id) && (
                          <button
                            type="button"
                            className="lien-texte-lu"
                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); basculerTexteOcr(d.id) }}
                          >
                            {ocrOuvert?.documentId === d.id ? '▾ texte lu' : '▸ texte lu'}
                          </button>
                        )}
                      </div>
                    </td>
                    <td data-libelle="Catégorie" style={{ display: 'flex', alignItems: 'center', gap: 8 }} onClick={(e) => e.stopPropagation()}>
                      <select
                        style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: '4px 6px' }}
                        value={d.categorie}
                        onChange={(e) => changerCategorie(d, e.target.value as CategorieDocument)}
                      >
                        {(Object.keys(LABEL_CATEGORIE) as CategorieDocument[]).map((c) => (
                          <option key={c} value={c}>{LABEL_CATEGORIE[c]}</option>
                        ))}
                      </select>
                    </td>
                    <td className="hide-mobile" data-libelle="Sous-dossier" onClick={() => ouvrirDocument(d)}>{sousDossierLabel(d.sous_dossier_id)}</td>
                    <td className="hide-mobile" data-libelle="Ajouté le" onClick={() => ouvrirDocument(d)}>{formatDate(d.created_at)}</td>
                    <td className="td-actions" onClick={(e) => e.stopPropagation()}>
                      {refusDuDocument(d.id) ? (
                        // Ni supprimer, ni transformer en pièce, qui le supprime : la phrase de la base, avant le clic.
                        <span className="muted" style={{ fontSize: '0.8rem' }}>{refusDuDocument(d.id)}</span>
                      ) : (
                        <>
                          <button
                            className="btn btn-outline btn-sm"
                            disabled={citations === null || citations.motif !== null}
                            title={citations === null || citations.motif !== null ? conversionSuspendue(citations) : undefined}
                            onClick={() => convertirEnPiece(d)}
                          >
                            C'est une facture
                          </button>
                          <button className="btn btn-danger btn-sm" onClick={() => supprimer(d)}>Supprimer</button>
                        </>
                      )}
                    </td>
                  </tr>
                  {ocrOuvert?.documentId === d.id && (
                    <tr>
                      <td colSpan={6} style={{ background: 'var(--color-surface-2)' }}>
                        <div className="texte-lu">
                          <div className="texte-lu-entete">
                            <strong>Texte lu sur le document</strong>
                            <span className="muted">
                              Tel que la reconnaissance automatique l'a lu, sans correction. Sur un
                              relevé SNIR ou un appel de cotisation, c'est ce qui permet de retrouver un
                              montant sans rouvrir le PDF.
                            </span>
                          </div>
                          {ocrOuvert.lecture.etat === 'chargement'
                            ? <p className="muted" style={{ margin: 0 }}>Chargement…</p>
                            : ocrOuvert.lecture.etat === 'erreur'
                              ? <p className="error-text" style={{ margin: 0 }}>Le texte lu n’a pas pu être relu ({ocrOuvert.lecture.motif}).</p>
                              : ocrOuvert.lecture.texte === null
                                ? <p className="muted" style={{ margin: 0 }}>Aucun texte lu pour ce document.</p>
                                : <pre className="texte-lu-corps">{ocrOuvert.lecture.texte}</pre>}
                        </div>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {docOuvert && ficheVisible && (
        <PanneauDroit nom="document">
          <FicheDocument
            key={docOuvert.id}
            dossierId={dossierId}
            document={docOuvert}
            libellesCategories={LABEL_CATEGORIE}
            sousDossier={sousDossierLabel(docOuvert.sous_dossier_id)}
            choixDuSousDossier={choixDuSousDossier()}
            avecTexteLu={avecTexteOcr.has(docOuvert.id)}
            factureProbable={facturesProbables?.documents.has(docOuvert.id) ?? false}
            doublon={doublonParDocument.get(docOuvert.id) ?? null}
            citation={refusDuDocument(docOuvert.id) === null ? null
              : quiCite({ documentId: docOuvert.id }, citations) === 'dossier-permanent' ? 'Cité par le dossier permanent'
                : quiCite({ documentId: docOuvert.id }, citations) === 'revision' ? 'Cité par la révision' : 'Papier signé d’une lettre de mission'}
            refus={refusDuDocument(docOuvert.id)}
            conversionSuspendue={citations === null || citations.motif !== null ? conversionSuspendue(citations) : null}
            erreur={erreurDe === docOuvert.id ? error : null}
            navigation={navigationFiche}
            gestes={{
              changerCategorie: (categorie) => changerCategorie(docOuvert, categorie),
              changerSousDossier: (sousDossierId) => changerSousDossier(docOuvert, sousDossierId),
              convertir: () => convertirEnPiece(docOuvert),
              supprimer: () => supprimer(docOuvert),
              ouvrir: () => voir(docOuvert.storage_path),
            }}
            onFermer={fermerFiche}
          />
        </PanneauDroit>
      )}

      {ajoutOuvert && (
        <AjouterDocumentsModal
          dossierId={dossierId}
          sousDossiers={sousDossiers}
          onClose={() => setAjoutOuvert(false)}
          onImported={load}
        />
      )}

      {/* Les documents que le cabinet met à disposition et ses demandes au client (ligne 51.5, étape B3a) : avec leur
          migration seulement (`DOCUMENTS_ET_DEMANDES_PREVUS`) — avant, leurs tables n'existent pas —, et sous le module
          « Espace client de gestion » (sql-options-tenue#1, relecture du 01/01/2027) : « Mes documents », « Mes demandes », la
          case « Documents » et la relance par e-mail en sont ; sans lui, le cabinet publierait et demanderait vers un espace
          que le client n'a pas. L'avis du module dit pourquoi à leur place. */}
      {DOCUMENTS_ET_DEMANDES_PREVUS && estOuvert('espace_client', modulesOuverts) && (
        <>
          <DocumentsMisADisposition dossierId={dossierId} />
          <DemandesAuClient dossierId={dossierId} />
        </>
      )}
      {DOCUMENTS_ET_DEMANDES_PREVUS && (
        <AvisDuModuleFerme quoi="L’envoi de documents et de demandes au client" module="espace_client" cadre="dossier" />
      )}
    </>
  )
}
