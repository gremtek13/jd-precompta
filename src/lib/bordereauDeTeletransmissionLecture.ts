import { lireBordereauxDeTeletransmission, type FragmentDeTexte, type LectureDuBordereau, type PageDeTexte } from './bordereauDeTeletransmission'
import { DELAI_DE_LECTURE_D_UN_PDF_MS, sousLeDelai } from './delaiDeLecturePdf'
import { estUnMorceauPerime } from './morceauPerime'

// L'OUVERTURE DU BORDEREAU DE TÉLÉTRANSMISSION, DANS LE NAVIGATEUR (conception 59, lot BOR1). Le fichier du praticien porte
// des noms de patients : il s'ouvre ICI, par pdf.js, sur des OCTETS locaux (`getDocument({ data })`, jamais une adresse), et
// seul le résultat de `lireBordereauxDeTeletransmission` — l'en-tête du lot et ses totaux — en sort, par le retour.
// Rien ne part : ni le fichier, ni son texte, ni son nom, ni une image de ses pages ; aucun journal, aucun réseau, aucune base
// (bordereauDeTeletransmissionSansSortie.test.ts le garde). pdf.js ne reçoit ni `standardFontDataUrl`, ni `cMapUrl`, ni
// `wasmUrl` : sans eux il ne va rien chercher ; son ouvrier est servi par l'application (`?url`), comme pour Factur-X.
//
// NE REJETTE JAMAIS : un fichier qui ne s'ouvre pas, ou une page qui ne se lit pas, rend un refus sous une raison fixe — jamais
// le message de pdf.js, qui pourrait citer un morceau du fichier.

/** Le texte d'une page, tel que pdf.js le rend : chaque fragment et sa matrice de position. */
export interface ElementDeTextePdfJs {
  str?: string
  transform?: number[]
  width?: number
  height?: number
}

/** Ce qu'un document de pdf.js rend, quelle que soit la version qui l'a ouvert (celle du navigateur, ou celle des tests). */
export interface DocumentDeTextePdfJs {
  numPages: number
  getPage(numero: number): Promise<{ getTextContent(): Promise<{ items: readonly unknown[] }> }>
}

export interface TacheDeTextePdfJs {
  promise: Promise<DocumentDeTextePdfJs>
  destroy(): Promise<void>
  /** Arrête l'ouvrier de pdf.js sans attendre sa réponse : la lecture abandonnée au délai (R1-pdfjs). */
  interrompre?(): void
}

/** Ouvre des octets PDF : la tâche de pdf.js. Injectée par les tests (la version hors navigateur de pdf.js). */
export type OuvrirLeBordereau = (octets: Uint8Array) => TacheDeTextePdfJs

// PDF.JS QUI NE SE CHARGE PAS (relecture adverse du câblage, 12/12/2026). pdf.js est un morceau chargé à la demande : réseau coupé
// (au téléphone du praticien) ou site republié depuis l'ouverture de la page, son import lève (`estUnMorceauPerime`), et le fichier
// était dit « ne s’ouvre pas comme un PDF », à tort. Reconnue à la forme de l'erreur seule, jamais à son texte recopié.
export const LECTEUR_DES_PDF_NON_CHARGE = 'la lecture des PDF n’a pas pu se charger sur cet appareil (la connexion est peut-être '
  + 'coupée, ou l’application a été mise à jour) : le fichier n’est pas en cause, il se choisit de nouveau après avoir rechargé la page'

// UN PDF DONT LA LECTURE NE FINIT PAS (R1-pdfjs, 01/01/2027, lib/delaiDeLecturePdf.ts) : le /W hostile d'une police composite gèle
// l'ouvrier de pdf.js, et le dépôt ou l'import l'attendaient sans borne. Au délai, l'ouvrier s'arrête et la lecture se refuse ; au
// dépôt, ce qui ne se lit pas ne se reconnaît pas, et le dépôt continue comme pour tout PDF qui ne s'ouvre pas (BOR6-Q1).
export const LECTURE_DU_PDF_SANS_FIN = 'la lecture du PDF ne finit pas : elle a été arrêtée au bout d’une minute, le fichier est '
  + 'peut-être abîmé'

/** Au-delà, ce n'est plus un bordereau d'un lot (Télévitale en tient quelques dizaines de factures par page). */
export const PAGES_MAX = 200

// Un ouvrier à chaque lecture (R1-pdfjs) : `destroy()` de la tâche attend la réponse de l'ouvrier, qu'un ouvrier occupé ne donne
// jamais ; `interrompre` l'arrête, lui.
const ouvrirAvecPdfJs: OuvrirLeBordereau = (octets) => {
  const ouverte = (async () => {
    const pdfjsLib = await import('pdfjs-dist')
    const { default: travailleur } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    pdfjsLib.GlobalWorkerOptions.workerSrc = travailleur
    const ouvrier = new pdfjsLib.PDFWorker()
    try {
      return { ouvrier, vraie: pdfjsLib.getDocument({ data: octets, worker: ouvrier }) }
    } catch (erreur) {
      ouvrier.destroy()
      throw erreur
    }
  })()
  return {
    promise: ouverte.then((o) => o.vraie.promise as unknown as Promise<DocumentDeTextePdfJs>),
    destroy: async () => {
      try {
        const { ouvrier, vraie } = await ouverte
        await vraie.destroy()
        ouvrier.destroy()
      } catch { /* rien à libérer */ }
    },
    interrompre: () => {
      ouverte.then(({ ouvrier, vraie }) => {
        ouvrier.destroy()
        vraie.destroy().catch(() => undefined)
      }, () => undefined)
    },
  }
}

/** Les fragments d'une page : le texte, l'abscisse et l'ordonnée de `transform`, la largeur et la hauteur. */
export function fragmentsDeLaPage(items: readonly unknown[]): FragmentDeTexte[] {
  const fragments: FragmentDeTexte[] = []
  for (const item of items) {
    if (item === null || typeof item !== 'object') continue
    const { str, transform, width, height } = item as ElementDeTextePdfJs
    if (typeof str !== 'string' || !Array.isArray(transform) || transform.length < 6) continue
    fragments.push({
      texte: str,
      x: transform[4],
      y: transform[5],
      largeur: typeof width === 'number' && Number.isFinite(width) ? width : undefined,
      hauteur: typeof height === 'number' && Number.isFinite(height) ? height : undefined,
    })
  }
  return fragments
}

/** Le texte des pages d'un PDF, ou le refus de l'ouvrir, sous une raison fixe (jamais le message de pdf.js). */
export type PagesDuPdf = { etat: 'lu'; pages: PageDeTexte[] } | { etat: 'refuse'; raison: string }

/**
 * Les options de la lecture des pages : `pagesMax`, la borne du nombre de pages (nulle : toutes) ; `arreterApres`, une page
 * après laquelle la lecture s'arrête (le dépôt, BOR6 : dès qu'une page a la forme d'un bordereau, la suite n'apprend rien).
 */
export interface OptionsDesPages {
  pagesMax: number | null
  arreterApres?: (page: PageDeTexte) => boolean
  /** Vrai : une page qui ne se lit pas est sautée, les autres lues (le dépôt) ; sinon elle refuse le fichier (l'import). */
  sauterLesPagesIllisibles?: boolean
}

/**
 * Le texte des pages d'un PDF, par pdf.js, sur des octets locaux : la lecture partagée par l'import d'un bordereau (BOR1)
 * et par le refus d'un bordereau au dépôt (BOR6, lib/refusDesBordereauxLecture.ts). Ne rejette jamais ; la tâche de pdf.js
 * est détruite avant le retour.
 */
export async function pagesDuPdf(fichier: Blob, ouvrir: OuvrirLeBordereau, options: OptionsDesPages): Promise<PagesDuPdf> {
  let octets: Uint8Array
  try {
    // Des octets à elle : pdf.js vide (transfère à son ouvrier) le tampon qu'on lui passe.
    octets = new Uint8Array((await fichier.arrayBuffer()).slice(0))
  } catch {
    return { etat: 'refuse', raison: 'le fichier n’a pas pu être lu' }
  }
  let tache: TacheDeTextePdfJs
  try {
    tache = ouvrir(octets)
  } catch {
    return { etat: 'refuse', raison: 'le fichier ne s’ouvre pas comme un PDF' }
  }
  let abandonnee = false
  try {
    const issue = await sousLeDelai(lireLesPages(tache, options), DELAI_DE_LECTURE_D_UN_PDF_MS)
    if (issue.etat === 'fini') return issue.valeur
    abandonnee = true
    return { etat: 'refuse', raison: LECTURE_DU_PDF_SANS_FIN }
  } catch {
    return { etat: 'refuse', raison: 'le fichier n’a pas pu être lu' }
  } finally {
    if (abandonnee) {
      // L'ouvrier occupé ne répond pas à la destruction de la tâche : il s'arrête, et la tâche se détruit sans qu'on l'attende.
      try {
        tache.interrompre?.()
        tache.destroy().catch(() => undefined)
      } catch { /* rien à libérer */ }
    } else {
      try { await tache.destroy() } catch { /* rien à libérer */ }
    }
  }
}

async function lireLesPages(tache: TacheDeTextePdfJs, options: OptionsDesPages): Promise<PagesDuPdf> {
  let document: DocumentDeTextePdfJs
  try {
    document = await tache.promise
  } catch (erreur) {
    return { etat: 'refuse', raison: estUnMorceauPerime(erreur) ? LECTEUR_DES_PDF_NON_CHARGE : 'le fichier ne s’ouvre pas comme un PDF' }
  }
  if (!Number.isInteger(document.numPages) || document.numPages < 1) return { etat: 'refuse', raison: 'le PDF n’a aucune page' }
  if (options.pagesMax !== null && document.numPages > options.pagesMax) {
    return { etat: 'refuse', raison: `le PDF a plus de ${options.pagesMax} pages : ce n’est pas un bordereau de lot` }
  }
  const pages: PageDeTexte[] = []
  for (let numero = 1; numero <= document.numPages; numero++) {
    let page: PageDeTexte
    try {
      const contenu = await (await document.getPage(numero)).getTextContent()
      page = { fragments: fragmentsDeLaPage(contenu.items) }
    } catch {
      if (options.sauterLesPagesIllisibles === true) continue
      return { etat: 'refuse', raison: `la page ${numero} du PDF ne se lit pas` }
    }
    pages.push(page)
    if (options.arreterApres?.(page) === true) break
  }
  return { etat: 'lu', pages }
}

/** L'ouverture par défaut : pdf.js du navigateur, son ouvrier servi par l'application. */
export const OUVRIR_AVEC_PDF_JS: OuvrirLeBordereau = ouvrirAvecPdfJs

/**
 * Lit un bordereau de télétransmission depuis le fichier choisi. Ne rejette jamais. Le fichier n'est lu qu'ici ; il n'est
 * gardé nulle part, et la tâche de pdf.js est détruite avant le retour.
 */
export async function lireLeBordereauDeTeletransmission(fichier: Blob, ouvrir: OuvrirLeBordereau = ouvrirAvecPdfJs): Promise<LectureDuBordereau> {
  try {
    const lu = await pagesDuPdf(fichier, ouvrir, { pagesMax: PAGES_MAX })
    if (lu.etat === 'refuse') return lu
    if (lu.pages.every((p) => 'fragments' in p && p.fragments.every((f) => f.texte.trim() === ''))) {
      return { etat: 'refuse', raison: 'le PDF n’a aucun texte (une image ou un document numérisé) : rien ne se lit sans OCR, et aucun OCR ne s’applique à ce fichier' }
    }
    return lireBordereauxDeTeletransmission(lu.pages)
  } catch {
    return { etat: 'refuse', raison: 'le bordereau n’a pas pu être lu' }
  }
}
