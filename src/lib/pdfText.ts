import * as pdfjsLib from 'pdfjs-dist'
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { DELAI_DE_LECTURE_D_UN_PDF_MS, sousLeDelai } from './delaiDeLecturePdf'
import { estUnMorceauPerime } from './morceauPerime'
import type { LignePdf } from './relevePdf'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker

interface TextItem {
  str: string
  transform: number[]
}

// UN PDF QUI NE S'OUVRE PAS SE DIT EN FRANÇAIS (nl-16#1, relecture adverse du 01/01/2027). Sur un relevé protégé par un mot de
// passe, abîmé, ou un fichier nommé « .pdf » qui n'en est pas un, pdf.js lève une exception au message anglais (« No password
// given », « Invalid PDF structure. ») que l'onglet Banque affichait tel quel : `messageErreur` rend le message de toute erreur.
// Chaque refus a désormais sa phrase fixe, la cause dite quand pdf.js la nomme — par le NOM de son exception (`PasswordException`,
// `InvalidPDFException`, vérifiés sur pdf.js 6.2.108 par pdfText.test.ts), jamais par son message, et sur la forme de l'erreur,
// jamais par `instanceof` (erreursSupabase.test.ts). Les mots sont ceux de la lecture des bordereaux
// (lib/bordereauDeTeletransmissionLecture.ts, lib/refusDesBordereaux.ts), le remède celui de l'onglet quand aucune opération
// n'est reconnue. Seule passe telle quelle l'erreur d'un morceau périmé (l'ouvrier de pdf.js qui ne se charge plus après une
// mise à jour, ou la connexion coupée) : `messageErreur` la dit par sa propre phrase.
const REMEDE = 'Essayez l’export CSV ou OFX du relevé si la banque le propose.'
export const FICHIER_PDF_NON_LU = 'Le fichier n’a pas pu être lu : choisissez-le de nouveau.'
export const PDF_PROTEGE_PAR_UN_MOT_DE_PASSE = `Ce PDF est protégé par un mot de passe : il ne s’ouvre pas ici. ${REMEDE}`
export const PDF_ABIME_OU_AUTRE_FICHIER = `Le fichier ne s’ouvre pas comme un PDF : il est peut-être abîmé, ou ce n’est pas un PDF. ${REMEDE}`
export const PDF_QUI_NE_S_OUVRE_PAS = `Ce PDF ne s’ouvre pas : il est peut-être protégé par un mot de passe, ou abîmé. ${REMEDE}`
// Un PDF dont la lecture ne finit pas (R1-pdfjs, lib/delaiDeLecturePdf.ts) : arrêtée au délai, rien n'est importé.
export const PDF_DONT_LA_LECTURE_NE_FINIT_PAS = 'La lecture de ce PDF ne finit pas : elle a été arrêtée au bout d’une minute, et rien '
  + `n’est importé. Le fichier est peut-être abîmé. ${REMEDE}`
export const pageDuPdfIllisible = (numero: number) => `La page ${numero} du PDF ne se lit pas : le fichier est peut-être abîmé. ${REMEDE}`

function nomDeLErreur(erreur: unknown): unknown {
  return typeof erreur === 'object' && erreur !== null ? (erreur as { name?: unknown }).name : undefined
}

function refusDOuverture(erreur: unknown): unknown {
  if (estUnMorceauPerime(erreur)) return erreur
  const nom = nomDeLErreur(erreur)
  if (nom === 'PasswordException') return new Error(PDF_PROTEGE_PAR_UN_MOT_DE_PASSE)
  if (nom === 'InvalidPDFException') return new Error(PDF_ABIME_OU_AUTRE_FICHIER)
  return new Error(PDF_QUI_NE_S_OUVRE_PAS)
}

// Reconstitue les lignes d'un PDF à partir de la position des fragments de texte (pdf.js ne renvoie
// que des fragments positionnés, pas des lignes toutes faites) : la verticale les regroupe en
// lignes, l'horizontale du dernier fragment est conservée parce qu'elle seule distingue un débit
// d'un crédit sur un relevé à deux colonnes. Suffisant pour un relevé bancaire où chaque opération
// tient sur une ligne.
//
// La lecture des opérations à partir de ces lignes vit dans `relevePdf.ts` : pdf.js touche au DOM
// dès l'import, ce qui rendrait tout ce module impossible à exécuter en test.
//
// Ne lève qu'une phrase française (ci-dessus) ou l'erreur d'un morceau périmé. La tâche de pdf.js se détruit avant le retour,
// le fichier lu ou refusé : jusqu'ici, l'ouvrier de chaque relevé importé restait ouvert jusqu'à la fermeture de l'onglet.
// La lecture entière — l'ouverture et chaque page — se fait sous `DELAI_DE_LECTURE_D_UN_PDF_MS`, sur un ouvrier à elle (R1-pdfjs) :
// le délai passé, l'ouvrier est arrêté et la lecture refusée (`PDF_DONT_LA_LECTURE_NE_FINIT_PAS`).
export async function extractPdfLignes(file: Blob): Promise<LignePdf[]> {
  let buffer: ArrayBuffer
  try {
    buffer = await file.arrayBuffer()
  } catch {
    throw new Error(FICHIER_PDF_NON_LU)
  }
  let ouvrier: InstanceType<typeof pdfjsLib.PDFWorker> | null = null
  let tache: ReturnType<typeof pdfjsLib.getDocument>
  try {
    ouvrier = new pdfjsLib.PDFWorker()
    tache = pdfjsLib.getDocument({ data: buffer, worker: ouvrier })
  } catch (erreur) {
    ouvrier?.destroy()
    throw refusDOuverture(erreur)
  }
  const sonOuvrier = ouvrier
  let abandonnee = false
  try {
    const issue = await sousLeDelai(lireLesLignes(tache), DELAI_DE_LECTURE_D_UN_PDF_MS)
    if (issue.etat === 'delai') {
      abandonnee = true
      throw new Error(PDF_DONT_LA_LECTURE_NE_FINIT_PAS)
    }
    return issue.valeur
  } finally {
    if (abandonnee) {
      // L'ouvrier occupé ne répond pas au « Terminate » que `destroy()` attend : il s'arrête d'abord, la tâche sans attente.
      sonOuvrier.destroy()
      void tache.destroy().catch(() => undefined)
    } else {
      await tache.destroy().catch(() => undefined)
      sonOuvrier.destroy()
    }
  }
}

async function lireLesLignes(tache: ReturnType<typeof pdfjsLib.getDocument>): Promise<LignePdf[]> {
  let doc: Awaited<typeof tache.promise>
  try {
    doc = await tache.promise
  } catch (erreur) {
    throw refusDOuverture(erreur)
  }

  const lignes: LignePdf[] = []
  for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
    let items: TextItem[]
    try {
      const page = await doc.getPage(pageNum)
      const content = await page.getTextContent()
      items = content.items as TextItem[]
    } catch (erreur) {
      if (estUnMorceauPerime(erreur)) throw erreur
      throw new Error(pageDuPdfIllisible(pageNum))
    }

    let currentY: number | null = null
    let fragments: string[] = []
    let xFin = 0
    const cloreLigne = () => {
      if (fragments.length > 0) lignes.push({ texte: fragments.join(' '), xFin })
    }

    for (const item of items) {
      const y = Math.round(item.transform[5])
      if (currentY === null || Math.abs(y - currentY) > 2) {
        cloreLigne()
        fragments = []
        currentY = y
      }
      if (item.str.trim()) {
        fragments.push(item.str)
        xFin = item.transform[4]
      }
    }
    cloreLigne()
  }

  return lignes
}
