// LA CONVERSION D'UNE PHOTO HEIC EN JPEG, DANS LE NAVIGATEUR (demande du cabinet du 19/12/2026 ; la règle : lib/conversionHeicRegle.ts).
//
// DEUX DÉCODEURS, DANS CET ORDRE :
//   1. LE NAVIGATEUR LUI-MÊME. Safari décode le HEIC depuis Safari 17 (macOS 14, iOS 17) : c'est le cas de l'iPhone du praticien,
//      sans rien télécharger de plus. `createImageBitmap` d'abord (l'orientation de l'image appliquée, `imageOrientation:
//      'from-image'`), puis un élément <img> (qui l'applique aussi, `image-orientation: from-image` par défaut). Chrome et Firefox
//      ne décodent pas le HEIC : les deux lèvent, et l'on passe au second.
//   2. LIBHEIF, COMPILÉE EN WEBASSEMBLY (paquet `libheif-js`, version 1.23.5, LGPL-3.0, avec le décodeur HEVC libde265, LGPL-3.0),
//      CHARGÉE À LA DEMANDE par un `import()` dynamique : Vite en fait un morceau à part (environ 2 Mo, le binaire porté par le
//      fichier même), servi par l'application, jamais par un CDN — aucun appel réseau externe —, et que le navigateur ne charge
//      que la première fois qu'une photo HEIC se dépose sans décodeur natif. Ce morceau séparé, chargé dynamiquement et
//      remplaçable tel quel, est ce que la LGPL demande d'une bibliothèque liée (LGPL-3.0, § 4 d) : la licence et l'adresse de
//      la source vont avec (node_modules/libheif-js/LICENSE). Les transformations du conteneur (rotation `irot`, miroir `imir`)
//      sont appliquées par libheif au décodage, comme les options par défaut le font.
//
// PUIS UN CANEVAS ENCODE LE JPEG (`toBlob('image/jpeg', qualité)`), aux dimensions et à la qualité que la règle propose, essai
// après essai jusqu'à passer sous les 10 Mio de la lecture ; le fond est peint en blanc (un HEIC à canal alpha rendrait du noir
// en JPEG) ; le rendu se vérifie à sa signature (FF D8 FF) — un navigateur qui ne sait pas encoder le JPEG rendrait un PNG.
//
// Rien ici ne décide QUELLE photo se convertit (lib/conversionHeicRegle.ts) ni ne dépose (lib/pieceADeposer.ts). Les outils
// du navigateur sont un paramètre : jsdom n'a ni canevas ni `createImageBitmap`, les tests injectent les leurs.
//
// Ce qui n'est pas éprouvé ici : Safari réel sur iPhone (le décodeur natif) ; il l'est sous Chromium, par libheif.

import { TAILLE_MAX_PIECE } from './bornesStockage'
import { encoreUnEssai, essaisDEncodage, renduGarde, type EssaiDEncodage } from './conversionHeicRegle'

/** Une image décodée : ses dimensions (orientation appliquée), de quoi la dessiner à une taille donnée, et de quoi la libérer. */
export interface ImageDecodee {
  largeur: number
  hauteur: number
  dessiner(contexte: CanvasRenderingContext2D, largeur: number, hauteur: number): void
  liberer(): void
}

export interface OutilsDeConversion {
  decoderNativement(fichier: Blob): Promise<ImageDecodee>
  decoderParLibheif(fichier: Blob): Promise<ImageDecodee>
  encoder(image: ImageDecodee, essai: EssaiDEncodage): Promise<Blob>
}

/** Pourquoi une conversion a échoué : un code, jamais une valeur de la photo. */
export class ConversionImpossible extends Error {
  readonly code: 'decodage' | 'dimensions' | 'encodage' | 'trop_lourde'
  constructor(code: ConversionImpossible['code']) {
    super(`conversion HEIC impossible (${code})`)
    this.code = code
  }
}

/**
 * La photo HEIC convertie en JPEG : un Blob `image/jpeg` d'au plus la borne des pièces, ou une `ConversionImpossible`. Le
 * décodeur natif d'abord, libheif s'il lève.
 */
export async function convertirEnJpeg(fichier: Blob, outils: OutilsDeConversion = OUTILS_DU_NAVIGATEUR): Promise<Blob> {
  let image: ImageDecodee
  try {
    image = await outils.decoderNativement(fichier)
  } catch {
    try {
      image = await outils.decoderParLibheif(fichier)
    } catch {
      throw new ConversionImpossible('decodage')
    }
  }
  try {
    const essais = essaisDEncodage(image.largeur, image.hauteur)
    if (essais.length === 0) throw new ConversionImpossible('dimensions')
    const rendus: Blob[] = []
    for (const essai of essais) {
      let rendu: Blob
      try {
        rendu = await outils.encoder(image, essai)
      } catch {
        throw new ConversionImpossible('encodage')
      }
      if (!(await estUnJpeg(rendu))) throw new ConversionImpossible('encodage')
      rendus.push(rendu)
      if (!encoreUnEssai(rendus.map((r) => r.size))) break
    }
    const garde = renduGarde(rendus.map((r) => r.size), TAILLE_MAX_PIECE)
    if (garde === null) throw new ConversionImpossible('trop_lourde')
    return new Blob([rendus[garde]], { type: 'image/jpeg' })
  } finally {
    image.liberer()
  }
}

async function estUnJpeg(rendu: Blob): Promise<boolean> {
  if (rendu.size < 3) return false
  const o = new Uint8Array(await rendu.slice(0, 3).arrayBuffer())
  return o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff
}

// ── LES OUTILS DU NAVIGATEUR ───────────────────────────────────────────────────────────────────────────────────────────

/** Le décodeur du navigateur : `createImageBitmap`, puis <img>. Lève si le navigateur ne lit pas le HEIC. */
async function decoderNativement(fichier: Blob): Promise<ImageDecodee> {
  // Sous un type HEIC, quel que soit celui que le navigateur ou le nom donnaient (une photo HEIC nommée « .jpg ») : Safari renifle
  // le contenu, mais rien n'oblige un autre moteur à le faire.
  const heic = new Blob([fichier], { type: 'image/heic' })
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(heic, { imageOrientation: 'from-image' })
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          largeur: bitmap.width, hauteur: bitmap.height,
          dessiner: (c, l, h) => c.drawImage(bitmap, 0, 0, l, h),
          liberer: () => bitmap.close(),
        }
      }
      bitmap.close()
    } catch {
      // L'élément <img> ensuite.
    }
  }
  // L'adresse locale de la photo, le temps de son décodage par <img> : libérée avec l'image, ou tout de suite si elle ne se lit pas
  // (une révocation hors de lib/telechargement.ts, comptée dans telechargementsDifferes.test.ts : ce n'est pas un téléchargement).
  const adresse = URL.createObjectURL(heic)
  const revoquer = () => URL.revokeObjectURL(adresse)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = adresse
    await img.decode()
    if (img.naturalWidth <= 0 || img.naturalHeight <= 0) throw new Error('image vide')
    return {
      largeur: img.naturalWidth, hauteur: img.naturalHeight,
      dessiner: (c, l, h) => c.drawImage(img, 0, 0, l, h),
      liberer: revoquer,
    }
  } catch (e) {
    revoquer()
    throw e
  }
}

type ModuleLibheif = import('libheif-js/libheif-wasm/libheif-bundle.mjs').LibHeif

let libheifChargee: Promise<ModuleLibheif> | null = null

/** libheif, chargée une fois, à la première photo qui en a besoin ; un chargement raté se retente au dépôt suivant. */
function chargerLibheif(): Promise<ModuleLibheif> {
  if (libheifChargee === null) {
    libheifChargee = import('libheif-js/libheif-wasm/libheif-bundle.mjs')
      .then((m) => m.default())
      .catch((e: unknown) => {
        libheifChargee = null
        throw e
      })
  }
  return libheifChargee
}

/** Le décodeur libheif : l'image primaire du fichier, en RGBA, posée sur un canevas à sa pleine taille. */
async function decoderParLibheif(fichier: Blob): Promise<ImageDecodee> {
  const libheif = await chargerLibheif()
  const decodeur = new libheif.HeifDecoder()
  const images = decodeur.decode(new Uint8Array(await fichier.arrayBuffer()))
  try {
    const image = images.find((i) => i.is_primary()) ?? images[0]
    if (image === undefined) throw new Error('aucune image')
    const largeur = image.get_width()
    const hauteur = image.get_height()
    const toile = document.createElement('canvas')
    toile.width = largeur
    toile.height = hauteur
    const contexte = toile.getContext('2d')
    if (contexte === null) throw new Error('canevas indisponible')
    const donnees = contexte.createImageData(largeur, hauteur)
    await new Promise<void>((resolu, rejete) => {
      image.display(donnees, (rendu) => (rendu ? resolu() : rejete(new Error('décodage refusé'))))
    })
    contexte.putImageData(donnees, 0, 0)
    return {
      largeur, hauteur,
      dessiner: (c, l, h) => c.drawImage(toile, 0, 0, l, h),
      liberer: () => { toile.width = 0; toile.height = 0 },
    }
  } finally {
    for (const i of images) i.free()
    // Le contexte HEIF n'est libéré qu'au décodage suivant : libéré ici, il ne garde pas la photo dans le tas WebAssembly.
    if (decodeur.decoder && libheif.heif_context_free) {
      libheif.heif_context_free(decodeur.decoder)
      decodeur.decoder = null
    }
  }
}

/** Un essai d'encodage : un canevas aux dimensions de l'essai, fond blanc, l'image dessinée lissée, puis `toBlob` en JPEG. */
async function encoder(image: ImageDecodee, essai: EssaiDEncodage): Promise<Blob> {
  const toile = document.createElement('canvas')
  toile.width = essai.largeur
  toile.height = essai.hauteur
  try {
    const contexte = toile.getContext('2d')
    if (contexte === null) throw new Error('canevas indisponible')
    contexte.fillStyle = '#ffffff'
    contexte.fillRect(0, 0, essai.largeur, essai.hauteur)
    contexte.imageSmoothingEnabled = true
    contexte.imageSmoothingQuality = 'high'
    image.dessiner(contexte, essai.largeur, essai.hauteur)
    const rendu = await new Promise<Blob | null>((resolu) => toile.toBlob(resolu, 'image/jpeg', essai.qualite))
    if (rendu === null || rendu.size === 0) throw new Error('encodage vide')
    return rendu
  } finally {
    toile.width = 0
    toile.height = 0
  }
}

export const OUTILS_DU_NAVIGATEUR: OutilsDeConversion = { decoderNativement, decoderParLibheif, encoder }
