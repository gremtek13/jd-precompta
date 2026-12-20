// LA PHOTO HEIC CONVERTIE EN JPEG AVANT LE DÉPÔT : LA RÈGLE (demande du cabinet du 19/12/2026, « On peut pas ajouter la lecture
// du format heic ? »).
//
// Aujourd'hui, une photo HEIC d'iPhone se refuse au dépôt avec un remède (lib/bornesStockage.ts, `refusDUnePhotoHeic`) : ni le
// seau des pièces, ni Textract (JPEG, PNG, PDF, TIFF : https://docs.aws.amazon.com/textract/latest/dg/limits-document.html), ni
// le poste du cabinet ne la lisent. Drapeau levé, le navigateur la convertit en JPEG AVANT le dépôt (lib/conversionHeic.ts), et
// la pièce gardée est le JPEG : son empreinte, son nom, sa lecture et son fichier au stockage sont ceux du JPEG.
//
// Ce module est PUR : la décision (quelle photo se convertit), les dimensions et la qualité de l'encodage, le nom converti et
// les mots qui le disent. Il n'importe ni le client Supabase ni rien qui touche au canevas.
//
// DRAPEAU LEVÉ LE 20/12/2026 (HEIC-Q2 du 19/12/2026, « L'ouvrir tout de suite ») : une photo HEIC se convertit en JPEG avant
// le dépôt, le JPEG seul gardé (HEIC-Q1) ; un échec de la conversion rend le refus d'hier. Baissé, rien ne changerait à l'octet :
// aucun octet n'est lu de plus, la photo HEIC se refuse avec son remède. Cet état d'avant reste éprouvé par les tests qui
// forcent le drapeau (un accesseur `get CONVERSION_HEIC_PREVUE()` sous `vi.mock`), tant que son code existe. `receive-email`
// n'est pas concernée : une photo HEIC reçue par e-mail reste écartée avec son explication.

import { photoHeicRefusee } from './bornesStockage'
import { accorderLeGroupe } from './pluriel'

/** La conversion d'une photo HEIC en JPEG avant le dépôt est-elle offerte ? Levé (HEIC-Q2) ; baissé : le refus d'hier, à l'octet. */
export const CONVERSION_HEIC_PREVUE: boolean = true

/**
 * La photo à convertir : celle que le dépôt refuse aujourd'hui comme une photo HEIC — son extension (`.heic`, `.heif`, `.hif`)
 * ou sa boîte ISO « ftyp » d'une marque HEVC, quand ni son extension ni sa signature n'en font une pièce admise. Un JPEG nommé
 * « .heic » reste un JPEG, et part tel quel ; une photo HEIC nommée « .jpg » se convertit (ses octets font foi).
 */
export function photoAConvertir(nom: string, debut: Uint8Array): boolean {
  return photoHeicRefusee(nom, debut)
}

// ── L'ENCODAGE ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// Le plus grand côté : 4 096 pixels. Une photo de 12 Mpx d'iPhone (4 032 × 3 024) passe entière ; une de 24 ou de 48 Mpx
// (5 712 × 4 284, 8 064 × 6 048) est réduite, ce qui suffit largement à lire un ticket ou une facture. La même borne tient le
// canevas sous la limite de Safari sur iOS (16 777 216 pixels par canevas : 4 096 × 4 096), au-delà de laquelle il rend une
// image vide sans lever. Pour la lecture : Textract ne détecte pas un texte de moins de 15 pixels de haut (un corps de 8 points
// à 150 ppp, https://docs.aws.amazon.com/textract/latest/dg/limits-document.html) ; une page A4 photographiée en entier sur
// 4 096 pixels l'est à environ 350 ppp, plus du double de ce qu'il faut.
export const COTE_MAX = 4096
export const AIRE_MAX = 16_777_216

/** La qualité JPEG du premier essai : 0,9, le texte d'un ticket reste net. */
export const QUALITE_JPEG = 0.9

/**
 * La taille visée : 10 Mio, ce que la lecture (extract-piece) accepte. Au-delà, mais sous la borne des pièces (20 Mio), la
 * photo se dépose sans être lue (lib/extraction.ts) : le dernier essai l'accepte plutôt que de la refuser.
 */
export const TAILLE_VISEE = 10 * 1024 * 1024

// LE POIDS DE LA PHOTO, JUGÉ AVANT TOUTE LECTURE (relecture adverse de la conversion, 19/12/2026). Le décodage lit le fichier
// ENTIER en mémoire (libheif le recopie de plus dans son tas WebAssembly) : sans borne, un fichier de plusieurs centaines de Mo
// nommé « .heic » pouvait faire tomber l'onglet d'un téléphone. 50 Mio, c'est cinq fois la plus lourde photo que l'on attend :
// une photo HEIC de 48 Mpx d'iPhone pèse moins de 10 Mio, et la pièce déposée elle-même est bornée à 20 Mio
// (`TAILLE_MAX_PIECE`). Au-delà, la conversion n'est pas tentée, et le refus d'hier se dit (format HEIC, son remède).
export const POIDS_MAX_HEIC = 50 * 1024 * 1024

/** La photo est-elle assez légère pour être lue en mémoire et convertie ? */
export function poidsAdmisPourLaConversion(taille: number): boolean {
  return Number.isFinite(taille) && taille >= 0 && taille <= POIDS_MAX_HEIC
}

// LES DIMENSIONS ANNONCÉES, JUGÉES AVANT LE DÉCODAGE PAR LIBHEIF (même relecture). libheif lit les dimensions de l'image dans
// son conteneur sans décoder un pixel (`get_width`, `get_height` d'une poignée) ; le décodage pose ensuite TROIS copies RGBA de
// la pleine taille (le tas WebAssembly, l'`ImageData`, le canevas), quatre octets par pixel. Sur un appareil tactile — un
// téléphone Android, dont Chrome ne décode pas le HEIC, ou un iPhone d'avant iOS 17 —, au-delà de `AIRE_MAX` (16 777 216
// pixels, la limite du canevas de Safari sur iOS, qui rend sinon une image vide), on ne décode pas : trois copies d'une photo de
// 48 Mpx pèsent près de 600 Mo. Une photo de 12 Mpx (4 032 × 3 024) passe ; une plus grande se refuse avec SA phrase (trop
// grande pour être convertie sur cet appareil, lib/pieceADeposer.ts, `CONVERSION_TROP_GRANDE`), jamais « format non pris en
// charge ». Sur un poste de travail, pas de borne de plus que le poids. LA VOIE NATIVE N'A PAS CETTE BORNE : le navigateur
// décode hors de tout canevas, et le seul canevas qu'elle crée est celui de l'encodage, déjà borné (`dimensionsBornees`) ; une
// photo de 24 ou de 48 Mpx que Safari décode (iOS 17 et après) se convertit donc sur l'iPhone, réduite à 4 096 × 3 072.
/** Des dimensions entières et positives (une image dont le conteneur dit la taille). */
export function dimensionsLisibles(largeur: number, hauteur: number): boolean {
  return Number.isInteger(largeur) && Number.isInteger(hauteur) && largeur > 0 && hauteur > 0
}

/** Les dimensions annoncées par le conteneur se décodent-elles par libheif sur cet appareil ? */
export function pixelsAdmisParLibheif(largeur: number, hauteur: number, tactile: boolean): boolean {
  if (!dimensionsLisibles(largeur, hauteur)) return false
  return !tactile || largeur * hauteur <= AIRE_MAX
}

export interface Dimensions { largeur: number; hauteur: number }

/**
 * Les dimensions d'une image ramenées sous `COTE_MAX` et `AIRE_MAX`, proportions gardées, en pixels entiers (jamais zéro).
 * Une image qui tient déjà garde les siennes. Rend null pour des dimensions qui ne sont pas des entiers positifs.
 */
export function dimensionsBornees(largeur: number, hauteur: number, facteur = 1): Dimensions | null {
  if (!Number.isInteger(largeur) || !Number.isInteger(hauteur) || largeur <= 0 || hauteur <= 0) return null
  if (!(facteur > 0 && facteur <= 1)) return null
  const parCote = COTE_MAX / Math.max(largeur, hauteur)
  const parAire = Math.sqrt(AIRE_MAX / (largeur * hauteur))
  const echelle = Math.min(1, parCote, parAire) * facteur
  if (echelle >= 1) return { largeur, hauteur }
  return { largeur: Math.max(1, Math.floor(largeur * echelle)), hauteur: Math.max(1, Math.floor(hauteur * echelle)) }
}

export interface EssaiDEncodage extends Dimensions { qualite: number }

/**
 * Les essais d'encodage, dans l'ordre : la pleine taille bornée à 0,9, puis à 0,8, puis réduite à 75 % et à 50 % à 0,8. Le
 * premier qui pèse au plus `TAILLE_VISEE` est gardé ; sinon le plus léger qui tient sous la borne des pièces.
 */
export function essaisDEncodage(largeur: number, hauteur: number): EssaiDEncodage[] {
  const essais: EssaiDEncodage[] = []
  for (const [facteur, qualite] of [[1, QUALITE_JPEG], [1, 0.8], [0.75, 0.8], [0.5, 0.8]] as const) {
    const d = dimensionsBornees(largeur, hauteur, facteur)
    if (d === null) return []
    if (!essais.some((e) => e.largeur === d.largeur && e.hauteur === d.hauteur && e.qualite === qualite)) essais.push({ ...d, qualite })
  }
  return essais
}

/**
 * Le rendu gardé parmi les essais faits (leurs tailles, dans l'ordre) : l'indice du premier sous `TAILLE_VISEE`, sinon du plus
 * léger sous `borne`, sinon null (la conversion échoue, et le refus d'hier se dit).
 */
export function renduGarde(tailles: readonly number[], borne: number): number | null {
  const vise = tailles.findIndex((t) => t <= TAILLE_VISEE)
  if (vise >= 0) return vise
  let leger: number | null = null
  tailles.forEach((t, i) => { if (t <= borne && (leger === null || t < tailles[leger])) leger = i })
  return leger
}

/** Faut-il un essai de plus ? Oui tant que le dernier pèse plus que `TAILLE_VISEE`. */
export function encoreUnEssai(tailles: readonly number[]): boolean {
  return tailles.length === 0 || tailles[tailles.length - 1] > TAILLE_VISEE
}

// ── LE NOM ET LES MOTS ─────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Le nom du JPEG : celui de la photo, son extension remplacée par `.jpg` (« IMG_1234.HEIC » → « IMG_1234.jpg ») ; une photo
 * HEIC déjà nommée « .jpg » ou « .jpeg » garde son nom, une photo sans extension reçoit `.jpg`.
 */
export function nomEnJpg(nom: string): string {
  const point = nom.lastIndexOf('.')
  const extension = point > 0 ? nom.slice(point + 1).toLowerCase() : ''
  if (extension === 'jpg' || extension === 'jpeg') return nom
  const base = point > 0 ? nom.slice(0, point) : nom
  return `${base === '' ? 'photo' : base}.jpg`
}

/**
 * Ce que l'écran dit des photos converties : sans s'adresser à personne (le cabinet le lit comme le client), les noms d'origine.
 * `null` sans aucune.
 */
export function avisDeConversion(nomsOriginaux: readonly string[]): string | null {
  if (nomsOriginaux.length === 0) return null
  const groupe = accorderLeGroupe(nomsOriginaux.length, 'photo[s] HEIC convertie[s]')
  return `${groupe.charAt(0).toUpperCase()}${groupe.slice(1)} en JPEG avant l’envoi : ${nomsOriginaux.join(', ')}.`
}

/** La mention d'un fichier converti, à la suite de son nom dans un bilan : « converti de IMG_1234.HEIC ». */
export function mentionDuFichierConverti(nomOriginal: string): string {
  return `photo HEIC convertie en JPEG (${nomOriginal})`
}
