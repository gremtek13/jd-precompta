import { supabase } from './supabase'
import { COUPURE_D_UNE_LECTURE, estUneCoupureDuReseau } from './coupureDuReseau'
import { codeDeLErreurFonction, extraireErreurFonction } from './invokeErreur'
import type { CategorieDocument, TypePiece } from './types'

// Classification automatique du document, déduite du texte OCR brut (voir extract-piece) — permet de
// router un import en masse vers Pièces (facture) ou vers l'archive Documents (le reste), sans coût
// Textract supplémentaire puisqu'elle réutilise le texte déjà extrait pour la ventilation TVA.
// `autre` couvre les documents qui ne sont ni une facture, ni un relevé bancaire, ni un appel de
// cotisation, ni une attestation : relevés d'activité de l'Assurance Maladie, relevés de situation
// d'épargne. Ils atterrissaient en « facture » par défaut, donc dans les PIÈCES — et le montant lu
// dessus se présentait comme une charge. Voir extract-piece/classifieDocument.
// `facture_vente` est un justificatif de RECETTE (bordereau de télétransmission) : une pièce, comme
// une facture, mais dans l'autre sens.
export type ClassificationDocument =
  | 'releve_bancaire' | 'cotisation' | 'attestation' | 'autre' | 'facture' | 'facture_vente'

// Libellé humain d'une catégorie de document classé automatiquement — partagé entre l'import en masse
// (ImportDossierModal) et l'ajout unifié (AjouterDocumentsModal), voir lib/importFichiers.ts.
export const LABEL_CLASSIFICATION: Record<CategorieDocument, string> = {
  releve_bancaire: 'Relevé bancaire',
  cotisation: 'Appel de cotisation',
  attestation: 'Attestation',
  autre: 'Autre',
}

// Où va un document une fois classé, et sous quelle forme.
//
// Rendue par une seule fonction plutôt que recopiée dans `depot.ts` (dépôt client) et
// `importFichiers.ts` (import cabinet). Ces deux pipelines sont jumeaux assumés (voir leurs en-têtes
// respectifs) et portaient la même règle écrite deux fois : « tout ce qui n'est pas une facture part
// en Documents ». Elle était vraie tant que `facture` était la seule classification qui restait en
// Pièces ; l'arrivée d'un justificatif de recette la rend fausse — et l'aurait rendue fausse des deux
// côtés à la fois, un bordereau de télétransmission atterrissant dans l'archive Documents au lieu
// d'être une recette. Une répartition exhaustive, à un seul endroit, ne peut plus diverger.
export type Orientation =
  | { destination: 'pieces'; type_piece: TypePiece }
  | { destination: 'documents'; categorie: CategorieDocument }

// Quand l'extraction échoue (page illisible, Textract en erreur), on ne sait rien du document : il
// part en Pièces comme un achat, à compléter à la main. Même repli par défaut que `classifieDocument`
// côté extract-piece — une pièce à vérifier vaut mieux qu'un fichier rangé dans une archive où
// personne ne relit les montants.
export const ACHAT_PAR_DEFAUT: Orientation = { destination: 'pieces', type_piece: 'achat' }

export function orientationDe(classification: ClassificationDocument): Orientation {
  // Le type de pièce est décidé ICI et pas par l'appelant : c'est la classification qui sait qu'un
  // bordereau est une recette, et un `type_piece: 'achat'` en dur dans chaque dépôt est précisément
  // ce qui faisait entrer un encaissement dans les charges.
  if (classification === 'facture') return { destination: 'pieces', type_piece: 'achat' }
  if (classification === 'facture_vente') return { destination: 'pieces', type_piece: 'vente' }
  return { destination: 'documents', categorie: classification }
}

export interface ExtractionResult {
  tiers: string | null
  date_piece: string | null
  montant_ht: number | null
  montant_tva: number | null
  montant_ttc: number | null
  confiance: 'haute' | 'moyenne' | 'basse'
  classification: ClassificationDocument
  // Le texte lu sur le document, lignes séparées par des retours à la ligne, dans l'ordre de lecture
  // et sans nettoyage. C'est lui qui dit ce qui a été acheté quand le nom du tiers ne le dit pas —
  // « BOULANGER MARSEILLE » n'est pas une boulangerie. Conservé en base (`piece_textes_ocr`) et
  // affiché à l'arbitrage.
  // Optionnel : une pièce extraite avant l'ajout de ce champ n'en a pas, et la fonction déployée peut
  // être en retard d'une version sur l'application. Un appelant doit traiter l'absence, pas la
  // supposer impossible.
  texte_ocr?: string
  // Lecture best-effort d'une ancienne déclaration 2035 (recettes, charges sociales personnelles) —
  // sert à préremplir un repère annuel dans l'onglet Estimation, jamais à enregistrer automatiquement.
  // Moins fiable que le reste de l'extraction (formulaire administratif dense, pas une facture) :
  // toujours vérifié par l'utilisateur contre le document avant sauvegarde.
  lecture_2035: {
    recettes: number | null
    charges_sociales_personnelles: number | null
    // Jamais calculé — uniquement lu sur un chiffre déjà officiellement déclaré (comme le CA et les
    // cotisations). Reste null tant que le motif de recherche n'est pas confirmé sur un cas réel (le
    // formulaire a 4 zones Bénéfice/Déficit différentes selon la nature du résultat).
    resultat: number | null
    // Diagnostic temporaire — le contexte autour de chaque libellé trouvé, pour ajuster le motif de
    // recherche sur un cas réel plutôt qu'à l'aveugle. À retirer une fois confirmé.
    _diag_2035?: string[]
    _diag_resultat?: string[]
  }
  // Lecture best-effort d'un avis d'appel de cotisation (URSSAF/CARPIMKO) — un tel document n'a pas
  // "un montant + une date" mais un échéancier de plusieurs mensualités. Toujours à confirmer par
  // l'utilisateur avant de créer les échéances proposées.
  lecture_cotisation: {
    // previsionnel : échéance lue dans une section "ÉCHÉANCIER PRÉVISIONNEL" (CARPIMKO) — une
    // estimation pour l'année suivante, pas encore un appel officiel, mais prélevée en pratique dès
    // les premiers mois. Suivie comme les autres (voir CotisationsTab), juste signalée à part.
    echeances: { date: string; montant: number; previsionnel: boolean }[]
    _diag_cotisation?: string[]
  }
  error?: string
  // Diagnostic temporaire — uniquement présent quand la fonction n'a pas réussi à trouver la TVA
  // par aucune méthode, pour voir le texte OCR brut plutôt que deviner un nouveau motif à l'aveugle.
  _lignes_brutes?: string[]
  // Diagnostic de la date : les dates que le repli sur texte OCR a vues sans pouvoir trancher entre
  // elles (voir extract-piece). Présent uniquement quand `date_piece` reste nul — c'est ce qui permet
  // de comprendre un échec sur un document réel plutôt que de deviner un nouveau motif à l'aveugle.
  _diag_dates?: string[]
  // Vrai quand la date ne vient pas d'un libellé reconnu mais de la règle de dernier recours (la
  // première date en ordre de lecture, voir extract-piece). Elle est alors proposée à vérifier
  // plutôt que présentée comme lue — c'est ce qui permet de garder cette règle sans deviner en
  // silence.
  _date_deduite?: boolean
  // Ce que la reconstitution des montants a dû redresser (voir resoudreMontants dans extract-piece).
  // Présent uniquement quand il a fallu toucher à ce que Textract avait étiqueté : même TVA comptée
  // plusieurs fois, sous-total contredit par le total, HT et TVA permutés. La pièce est alors juste
  // mais n'a plus été simplement lue — d'où le plafonnement de `confiance` à « moyenne ».
  _montants_redresses?: 'doublon_tva' | 'arbitrage_soustraction' | 'permutation_ht_tva'
  // Présent quand l'étage 2 (le modèle qui cite le tiers, la date et les montants) n'a rien rendu : Bedrock en panne, sa
  // réponse illisible, son délai dépassé (relecture du 04/11/2026, D6), ou le temps manquant après l'OCR. Le texte et la
  // classification reviennent quand même ; le tiers et les montants, presque jamais. C'est ce qui permet de dire « montant
  // non lu » plutôt que « Classé « Facture » » (D5). Jamais une valeur du document : le message de l'erreur seul.
  _citation_erreur?: string
}

// CE QUE LA LECTURE ACCEPTE : 10 Mio (`TAILLE_MAX_LECTURE` d'extract-piece, que extractPieceBudget.test.ts confronte à
// celle-ci). Le seau des pièces en admet 20 (`TAILLE_MAX_PIECE`) : un PDF entre les deux se dépose, mais la lecture le
// refuse — et ce refus était avalé, la pièce arrivant sans date ni montant comme une lecture réussie (relecture du
// 04/11/2026, D5). Il se dit désormais AVANT l'envoi, en conseillant de scinder le fichier, et le dépôt ne l'envoie pas à la
// lecture pour rien. Une photo passe toujours : `normalizeForExtraction` la réencode en JPEG de 2 400 pixels au plus.
// Aligner le seau sur 10 Mio pour les PDF a été écarté : un PDF lourd est un justificatif comme un autre, que le cabinet
// complète à la main ; le refuser le ferait garder hors de l'application.
export const TAILLE_MAX_LECTURE = 10 * 1024 * 1024

/** Un PDF que la lecture refusera, faute de place : déposé quand même, il arrive sans rien de lu. */
export function pdfTropLourdPourEtreLu(fichier: { name: string; size: number; type?: string }): boolean {
  const estPdf = fichier.type === 'application/pdf' || fichier.name.toLowerCase().endsWith('.pdf')
  return estPdf && fichier.size > TAILLE_MAX_LECTURE
}

/** La phrase qui le dit, avant l'envoi : le nom, le poids, et le remède. */
export function conseilPdfTropLourd(fichier: { name: string; size: number }): string {
  // À la main, et non par `toLocaleString` : un dixième, la virgule française, quel que soit l'ICU du navigateur.
  const mo = String(Math.round((fichier.size / (1024 * 1024)) * 10) / 10).replace('.', ',')
  return `${fichier.name} (${mo} Mo) dépasse les 10 Mo que la lecture automatique accepte : il sera déposé sans être lu, `
    + 'sans date ni montant. Le mieux est de le scinder en plusieurs fichiers de moins de 10 Mo (une facture par fichier).'
}

// Textract n'accepte que JPEG/PNG/PDF(1 page)/TIFF. Une photo de téléphone peut être en HEIC en
// interne malgré un nom en .jpeg, ou avoir des particularités (profil couleur, etc.) que Textract
// refuse. On la redécode systématiquement en JPEG standard côté navigateur avant l'envoi — les PDF
// passent tels quels, Textract les gère nativement.
export async function normalizeForExtraction(source: Blob, name: string): Promise<Blob> {
  const isPdf = source.type === 'application/pdf' || name.toLowerCase().endsWith('.pdf')
  if (isPdf) return source

  try {
    const bitmap = await createImageBitmap(source)
    const maxSide = 2400
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const w = Math.round(bitmap.width * scale)
    const h = Math.round(bitmap.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas indisponible.')
    ctx.drawImage(bitmap, 0, 0, w, h)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Conversion JPEG impossible.'))), 'image/jpeg', 0.9)
    )
  } catch {
    // Format non décodable par le navigateur : on envoie tel quel, Textract tranchera.
    return source
  }
}

// Ce que Textract sait lire — la PRÉCONDITION d'`extractPiece`, nommée une fois pour toutes.
//
// À ne pas confondre avec `typeDUnePiece` (bornesStockage.ts, ligne 22.6), qui répond à une tout autre
// question : « l'application accepte-t-elle ce fichier ? ». Un CSV y figure, et à juste titre — c'est
// un relevé bancaire parfaitement légitime. Mais Textract ne lit ni CSV ni texte brut : il répond
// `UnsupportedDocumentException` (HTTP 400). Les deux questions se ressemblent assez pour qu'on
// prenne l'une pour l'autre, et c'est exactement ce qui s'est produit.
//
// LA RÈGLE EXISTAIT DÉJÀ, ÉCRITE DEUX FOIS ET EN DUR. `depot.ts` et `importFichiers.ts` court-circuitent
// tous deux le `.csv` avant d'appeler l'extraction — d'où un relevé bancaire déposé sans jamais coûter
// un appel. La relecture (`relectureDocuments.ts`), arrivée après, ne l'a pas héritée : elle ne filtre
// que sur `storage_path`. Mesuré le 20/09/2026 sur le dossier `test` — sur les 37 documents relus,
// 36 ont reçu leur texte et le 37e est le relevé CSV, qui a rendu son 400. Il le rendra à CHAQUE
// clic : n'ayant jamais de texte, il reste éligible pour toujours. Le bouton annonce donc « (1) »
// indéfiniment et l'écran affiche « 1 échec », qui se lit comme un incident passager à réessayer.
//
// LISTE BLANCHE, JAMAIS LISTE NOIRE. Interdire `csv` et `txt` laisserait passer le premier `.xlsx`,
// `.zip` ou `.docx` déposé, avec exactement le même symptôme. On énumère donc ce que Textract lit
// (JPEG, PNG, PDF, TIFF) et rien d'autre.
//
// UN FICHIER SANS EXTENSION EST ENVOYÉ QUAND MÊME, et c'est délibéré : on ne sait pas ce qu'il
// contient, et refuser de l'essayer ferait taire l'extraction sur un PDF valide simplement renommé —
// c'est précisément le cas que la signature (`typeDUnePiece`) protège à l'import. Le coût des deux erreurs n'est
// pas le même : ne pas extraire un fichier lisible se perd en silence, tandis qu'un résidu dans la
// relecture reste sous les yeux de l'opérateur, qui peut en faire quelque chose.
const FORMATS_TEXTRACT = ['pdf', 'jpg', 'jpeg', 'png', 'tif', 'tiff']

export function textractPeutLire(nomFichier: string): boolean {
  // `split('.').pop()` rend le nom entier quand il n'y a pas de point : on distingue donc l'absence
  // d'extension (envoyé, voir ci-dessus) d'une extension présente mais illisible (écarté).
  const point = nomFichier.lastIndexOf('.')
  if (point <= 0 || point === nomFichier.length - 1) return true
  return FORMATS_TEXTRACT.includes(nomFichier.slice(point + 1).toLowerCase())
}

// Point d'entrée partagé entre la saisie d'une pièce (FichePiece) et l'import en masse d'un
// dossier de fichiers (ImportDossierModal) — même normalisation, même appel à la fonction Edge.
export async function extractPiece(source: Blob, name: string): Promise<ExtractionResult> {
  const normalized = await normalizeForExtraction(source, name)
  // AU-DELÀ DE CE QUE LA LECTURE ACCEPTE, RIEN NE PART (relecture adverse du dépôt depuis un iPhone, 19/12/2026) : une photo que
  // le navigateur n'a pas su redécoder (`normalizeForExtraction` la rend telle quelle) peut peser plus de 10 Mio — une photo de
  // 48 Mpx d'un iPhone récent —, et partait entière, par le réseau du téléphone, vers un refus en 413 d'extract-piece. Textract
  // n'en lit pas davantage en synchrone (https://docs.aws.amazon.com/textract/latest/dg/limits-document.html). L'erreur se lève
  // ici, avant tout appel ; les deux chemins du dépôt la tiennent pour une lecture ratée (la pièce arrive « non lue », dit).
  if (normalized.size > TAILLE_MAX_LECTURE) {
    throw new Error('Ce fichier pèse plus que les 10 Mo que la lecture automatique accepte : il n’a pas été lu.')
  }
  const bytes = await normalized.arrayBuffer()

  const { data: result, error } = await supabase.functions.invoke<ExtractionResult>('extract-piece', { body: bytes })
  if (error) {
    // Le code d'abord, sur une copie du corps : la phrase se lit après (lib/invokeErreur.ts). Un refus codé (un bordereau,
    // BOR6) porte son code sur l'erreur levée ; tout appelant en dit la phrase, les deux chemins du dépôt le reconnaissent.
    const code = await codeDeLErreurFonction(error)
    const message = await extraireErreurFonction(error, "L'extraction a échoué.")
    throw Object.assign(new Error(message), code === null ? {} : { code })
  }
  if (!result || result.error) throw new Error(result?.error ?? "L'extraction a échoué.")
  return result
}

/**
 * Le code par lequel `extract-piece` refuse une lecture qui a la forme d'un bordereau de télétransmission (sa constante
 * `CODE_D_UN_BORDEREAU_LU`, BOR6) : `extractPiece` le porte sur l'erreur qu'elle lève (`code`), lib/lectureAuDepot.ts le lit.
 */
export const CODE_D_UN_BORDEREAU_LU = 'bordereau'

// Empreinte du contenu exact du fichier (SHA-256) — sert à détecter un doublon (même fichier importé
// deux fois, ex. import relancé sur un dossier déjà traité, ou deux sous-dossiers qui se recoupent)
// sans dépendre du nom de fichier, qui peut varier ou se répéter sans que ce soit le même document.
export async function hashFichier(source: Blob): Promise<string> {
  const bytes = await source.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

// Même détection de doublon que l'import en masse (ImportDossierModal), mais pour un dépôt à l'unité —
// Pièces, Documents et Cotisations n'avaient jamais cette vérification : redéposer deux fois le même
// fichier (ex. en debug) créait deux lignes identiques plutôt que d'être repéré.
//
// Lève si l'une des deux lectures échoue, au lieu de rendre `false`. Un `count` nul est
// indiscernable d'un « aucun doublon trouvé » : une lecture refusée faisait donc répondre « ce
// fichier est nouveau » avec assurance, et créait précisément la ligne en double que cette fonction
// existe pour empêcher. Même piège que la lecture préalable de `contrepartieBanque`.
const FORME_D_UN_CODE = /^[A-Za-z0-9_]{1,40}$/

function causeDeLaVerification(erreur: { code?: unknown }): string {
  // La phrase d'une lecture coupée, que `estUneCoupureDuReseau` reconnaît encore : le dépôt du client la dit comme hier.
  if (estUneCoupureDuReseau(erreur)) return COUPURE_D_UNE_LECTURE
  // Un refus RENDU (la base a répondu) : la phrase de `lireTout`, jamais « n’a pas répondu », qui dit une réponse perdue.
  if (typeof erreur.code === 'string' && FORME_D_UN_CODE.test(erreur.code)) return `la base a refusé la lecture, code ${erreur.code}`
  return 'la base a refusé la lecture sans en donner le code'
}

export async function fichierDejaPresent(dossierId: string, hash: string): Promise<boolean> {
  const [pieces, documents] = await Promise.all([
    supabase.from('pieces').select('id', { count: 'exact', head: true }).eq('dossier_id', dossierId).eq('storage_hash', hash),
    supabase.from('documents_divers').select('id', { count: 'exact', head: true }).eq('dossier_id', dossierId).eq('storage_hash', hash),
  ])
  const erreur = pieces.error ?? documents.error
  // LE MOTIF NE PORTE QUE LE CODE (24/12/2026, la règle de `lireTout`, lot 6) : le message de la base (« permission denied for
  // table pieces ») mettait de l'anglais et le nom d'une table à l'écran ; une coupure se dit par la phrase de l'application.
  if (erreur) throw new Error(`Vérification des doublons impossible : ${causeDeLaVerification(erreur)}`)
  return (pieces.count ?? 0) > 0 || (documents.count ?? 0) > 0
}
