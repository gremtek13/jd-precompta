// LA CONVERSION D'UNE PHOTO HEIC EN JPEG, DANS LE NAVIGATEUR (demande du cabinet du 19/12/2026 ; la règle : lib/conversionHeicRegle.ts).
//
// DEUX DÉCODEURS, DANS CET ORDRE :
//   1. LE NAVIGATEUR LUI-MÊME. Safari décode le HEIC depuis Safari 17 (macOS 14, iOS 17) : c'est le cas de l'iPhone du praticien,
//      sans rien télécharger de plus. `createImageBitmap` d'abord (l'orientation de l'image appliquée, `imageOrientation:
//      'from-image'`), puis un élément <img> (qui l'applique aussi, `image-orientation: from-image` par défaut). Chrome et Firefox
//      ne décodent pas le HEIC : les deux lèvent, et l'on passe au second.
//   2. LIBHEIF, COMPILÉE EN WEBASSEMBLY (paquet `libheif-js` 1.23.5 : libheif 1.23.5 et son décodeur HEVC libde265 1.0.15, sous
//      la LGPL-3.0 — versions lues du binaire même, `heif_get_version` et `de265_get_version`), CHARGÉE À LA DEMANDE, la première
//      fois qu'une photo HEIC se dépose sans décodeur natif. Son fichier (`libheif-wasm/libheif-bundle.mjs`, environ 2 Mo, le
//      binaire porté par le fichier même) est servi par l'application, jamais par un CDN — aucun appel réseau externe —, et TEL
//      QU'IL EST PUBLIÉ dans le paquet, à l'octet (importé par `?url`, comme l'ouvrier de pdf.js : Vite le copie sans le
//      transformer) : la bibliothèque reste un fichier séparé, chargé dynamiquement, que l'on peut remplacer par une autre
//      version de même interface (LGPL-3.0, § 4 d) 1)), et son empreinte SHA-256 est celle que donne la mention. La mention, la
//      source et les textes des licences sont servis avec l'application, sous /licences/ (public/licences/COMPOSANTS.txt, gardé
//      par licencesDesComposants.test.ts). Les transformations du conteneur (rotation `irot`, miroir `imir`)
//      sont appliquées par libheif au décodage, comme les options par défaut le font.
//
// PUIS UN CANEVAS ENCODE LE JPEG (`toBlob('image/jpeg', qualité)`), aux dimensions et à la qualité que la règle propose, essai
// après essai jusqu'à passer sous les 10 Mio de la lecture ; le fond est peint en blanc (un HEIC à canal alpha rendrait du noir
// en JPEG) ; le rendu se vérifie à sa signature (FF D8 FF) — un navigateur qui ne sait pas encoder le JPEG rendrait un PNG.
//
// LES GRANDES PHOTOS (24 Mpx, 5 712 × 4 284, le réglage par défaut des iPhone récents ; 48 Mpx, 8 064 × 6 048). Le canevas
// d'ENCODAGE, le seul que la voie native crée, est toujours ramené sous `COTE_MAX` et `AIRE_MAX` (`dimensionsBornees`, 4 096 ×
// 3 072 pour l'une comme pour l'autre) : l'image décodée par le navigateur — un `ImageBitmap` ou un <img>, qui ne sont pas des
// canevas — y est dessinée réduite (`drawImage` à la taille de l'essai). AUCUNE borne de dimensions ne s'applique donc à la voie
// native, sur un téléphone comme sur un ordinateur (conversionHeic.test.ts, « les outils du navigateur »). Seule la voie libheif
// en porte une, sur un appareil tactile : elle pose la photo à sa pleine taille sur un canevas (voir `decoderParLibheif`).
//
// Rien ici ne décide QUELLE photo se convertit (lib/conversionHeicRegle.ts) ni ne dépose (lib/pieceADeposer.ts). Les outils
// du navigateur sont un paramètre : jsdom n'a ni canevas ni `createImageBitmap`, les tests injectent les leurs.
//
// Ce qui n'est pas éprouvé ici : Safari réel sur iPhone (le décodeur natif) ; il l'est sous Chromium, par libheif, et par un
// décodeur natif injecté (une grande photo lue par `createImageBitmap`, réduite au canevas d'encodage).

import adresseDeLibheif from 'libheif-js/libheif-wasm/libheif-bundle.mjs?url'
import { TAILLE_MAX_PIECE } from './bornesStockage'
import {
  dimensionsLisibles, encoreUnEssai, essaisDEncodage, pixelsAdmisParLibheif, poidsAdmisPourLaConversion, renduGarde, type EssaiDEncodage,
} from './conversionHeicRegle'
import { estUnMorceauPerime } from './morceauPerime'
import { creerReservoir } from './reservoir'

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

/**
 * Pourquoi une conversion a échoué : un code, jamais une valeur de la photo. `chargement` : le décodeur (libheif, un fichier
 * chargé à la demande) n'a pas pu se charger — la connexion coupée, ou l'application republiée depuis l'ouverture de la page
 * (`estUnMorceauPerime`) ; la photo n'est pas en cause, et un nouvel essai peut réussir (lib/pieceADeposer.ts). `dimensions` :
 * une photo trop grande pour que libheif la décode SUR CET APPAREIL (tactile, au-delà de `AIRE_MAX`) ; jamais rendu par la voie
 * native, ni pour des dimensions illisibles (`decodage`).
 */
export class ConversionImpossible extends Error {
  readonly code: 'decodage' | 'dimensions' | 'encodage' | 'trop_lourde' | 'chargement'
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
  // Le poids d'abord, avant toute lecture : les deux décodeurs lisent le fichier entier en mémoire (lib/conversionHeicRegle.ts).
  if (!poidsAdmisPourLaConversion(fichier.size)) throw new ConversionImpossible('trop_lourde')
  let image: ImageDecodee
  try {
    image = await outils.decoderNativement(fichier)
  } catch {
    // La voie libheif, une photo à la fois, du décodage à la libération de l'image (voir `FILE_DE_LIBHEIF`).
    return FILE_DE_LIBHEIF.executer(async () => {
      let parLibheif: ImageDecodee
      try {
        parLibheif = await outils.decoderParLibheif(fichier)
      } catch (e) {
        throw new ConversionImpossible(codeDuDecodageRate(e))
      }
      return encoderEnJpeg(parLibheif, outils)
    })
  }
  return encoderEnJpeg(image, outils)
}

// UNE CONVERSION PAR LIBHEIF À LA FOIS (relecture adverse du 26/12/2026, depot-praticien#2). « Mes pièces » lit trois fichiers à
// la fois (lib/lectureDesPieces.ts, `DEPOTS_LUS_A_LA_FOIS`, sous le réservoir de ClientUpload.tsx), et chaque lecture convertit
// sa photo (lib/depot.ts, lib/pieceADeposer.ts). Une photo décodée par libheif garde sa pleine taille deux fois en JavaScript
// (l'`ImageData`, le canevas) de son décodage à sa libération, après l'encodage, et son fichier dans le tas WebAssembly jusqu'à
// la fin du décodage : trois en même temps triplaient la borne qu'`pixelsAdmisParLibheif` pose pour UNE photo sur un téléphone
// (trois copies RGBA de 16 777 216 pixels, près de 200 Mo ; le triple, près de 600 Mo). La file tient une photo, du décodage par
// libheif à la libération de son image ; une conversion qui lève libère sa place (lib/reservoir.ts). La voie native n'y entre
// pas : son seul canevas pleine taille est celui de l'encodage, déjà borné, et elle ne ralentit pas.
const FILE_DE_LIBHEIF = creerReservoir(1)

/** Les essais d'encodage d'une image décodée, le rendu gardé, l'image libérée quoi qu'il arrive. */
async function encoderEnJpeg(image: ImageDecodee, outils: OutilsDeConversion): Promise<Blob> {
  try {
    // Des dimensions qui ne sont pas des entiers positifs : une image mal décodée, jamais « trop grande ».
    const essais = essaisDEncodage(image.largeur, image.hauteur)
    if (essais.length === 0) throw new ConversionImpossible('decodage')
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

/**
 * Le code d'un décodage par libheif raté : celui qu'il a donné (des dimensions refusées avant le décodage), `chargement` si le
 * fichier de libheif ne s'est pas chargé, sinon `decodage`. L'erreur se lit par sa forme, jamais par `instanceof`.
 */
function codeDuDecodageRate(e: unknown): ConversionImpossible['code'] {
  if (typeof e === 'object' && e !== null && 'code' in e) {
    const code = (e as { code: unknown }).code
    if (code === 'dimensions' || code === 'chargement') return code
  }
  return estUnMorceauPerime(e) ? 'chargement' : 'decodage'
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
type FabriqueLibheif = typeof import('libheif-js/libheif-wasm/libheif-bundle.mjs').default

let libheifChargee: Promise<ModuleLibheif> | null = null
let chargementsRates = 0

/**
 * libheif, chargée une fois, à la première photo qui en a besoin ; un chargement raté se retente au dépôt suivant. Le fichier
 * s'importe par son adresse, tel que le paquet le publie (`?url`) : Vite ne le réécrit pas, ne le lie à aucun autre morceau.
 * Après un échec, l'adresse porte un paramètre de plus (`?essai=N`) : un navigateur garde l'échec d'un `import()` pour son
 * adresse, et le même essai échouerait encore sans rien demander au réseau ; GitHub Pages sert le même fichier.
 */
function chargerLibheif(): Promise<ModuleLibheif> {
  if (libheifChargee === null) {
    const adresse = chargementsRates === 0
      ? adresseDeLibheif
      : `${adresseDeLibheif}${adresseDeLibheif.includes('?') ? '&' : '?'}essai=${chargementsRates}`
    libheifChargee = (import(/* @vite-ignore */ adresse) as Promise<{ default: FabriqueLibheif }>)
      .then((m) => m.default())
      .catch((e: unknown) => {
        libheifChargee = null
        chargementsRates += 1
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
    // Les dimensions que le conteneur annonce, lues sans décoder un pixel : sur un appareil tactile, une trop grande photo ne se
    // décode pas (trois copies RGBA de sa pleine taille ; lib/conversionHeicRegle.ts, `pixelsAdmisParLibheif`). libheif-js
    // n'offre aucun décodage réduit : `HeifImage.display` rend la pleine taille, et `_heif_image_scale_image`, exporté nu, ne
    // réduit qu'une image déjà décodée en entier dans le tas WebAssembly, par des pointeurs que l'interface JavaScript ne donne pas.
    const largeur = image.get_width()
    const hauteur = image.get_height()
    if (!dimensionsLisibles(largeur, hauteur)) throw new Error('dimensions illisibles')
    if (!pixelsAdmisParLibheif(largeur, hauteur, appareilTactile())) throw new ConversionImpossible('dimensions')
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

/** Un appareil dont le pointeur principal est le doigt (un téléphone, une tablette) ; faux si le navigateur ne le dit pas. */
function appareilTactile(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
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
