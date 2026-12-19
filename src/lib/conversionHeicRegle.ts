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
// DRAPEAU BAISSÉ, RIEN NE CHANGE À L'OCTET : aucun octet n'est lu de plus, la photo HEIC se refuse avec son remède, comme hier.

import { photoHeicRefusee } from './bornesStockage'
import { accorderLeGroupe } from './pluriel'

/** La conversion d'une photo HEIC en JPEG avant le dépôt est-elle offerte ? Baissé : le refus d'hier, à l'octet. */
export const CONVERSION_HEIC_PREVUE: boolean = false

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
// image vide sans lever.
export const COTE_MAX = 4096
export const AIRE_MAX = 16_777_216

/** La qualité JPEG du premier essai : 0,9, le texte d'un ticket reste net. */
export const QUALITE_JPEG = 0.9

/**
 * La taille visée : 10 Mio, ce que la lecture (extract-piece) accepte. Au-delà, mais sous la borne des pièces (20 Mio), la
 * photo se dépose sans être lue (lib/extraction.ts) : le dernier essai l'accepte plutôt que de la refuser.
 */
export const TAILLE_VISEE = 10 * 1024 * 1024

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
