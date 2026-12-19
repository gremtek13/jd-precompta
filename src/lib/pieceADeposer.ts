// LE FICHIER QUI SE DÉPOSE COMME PIÈCE : LA PHOTO HEIC CONVERTIE EN JPEG, OU LE FICHIER TEL QUEL (demande du cabinet du 19/12/2026).
//
// Chaque chemin qui dépose une pièce choisie par une personne — « Mes pièces », la photo de l'accueil et le justificatif d'un
// mouvement côté client (lib/depot.ts), l'import du cabinet (lib/importFichiers.ts, ses deux fenêtres), la fiche d'une pièce et
// l'avis d'appel de Cotisations — passe son fichier ICI, avant `preparerPiece` et avant l'empreinte : drapeau levé
// (`CONVERSION_HEIC_PREVUE`), une photo HEIC devient un JPEG, et TOUT ce qui suit (les bornes, l'empreinte du doublon, la
// lecture, le nom gardé, le fichier au stockage) porte sur le JPEG. La pièce gardée est le JPEG, jamais l'original.
//
// Une conversion ratée rend le fichier tel quel : `preparerPiece` le refuse alors comme hier, avec son remède — jamais un dépôt
// silencieux, jamais un HEIC au stockage.
//
// UNE CONVERSION PAR FICHIER CHOISI : la même photo est jugée au choix (les fenêtres de l'import et la fiche disent le refus dès
// le choix) puis déposée ; le rendu se garde par objet `File` (une `WeakMap` : il part avec le fichier), sans reconvertir.
//
// LE DOUBLON (dit au cabinet) : la base compare l'empreinte du fichier DÉPOSÉ, celle du JPEG. La même photo HEIC convertie deux
// fois par le même navigateur donne le même JPEG à l'octet (décodage et encodage déterministes : éprouvé sous Chromium) ; par deux
// navigateurs différents (l'iPhone et le poste du cabinet), deux JPEG différents, que l'empreinte ne rapproche pas — l'empreinte du
// texte lu (`texte_md5`) reste le second filet. L'empreinte de l'ORIGINAL sert la réservation d'un lot en vol, jamais la base.
//
// Drapeau baissé, rien n'est lu ni changé : le fichier rendu est celui reçu, à l'octet.

import { refusDUnePiece, type RefusDuDepot } from './bornesStockage'
import { convertirEnJpeg } from './conversionHeic'
import { CONVERSION_HEIC_PREVUE, nomEnJpg, photoAConvertir } from './conversionHeicRegle'

/** Une photo HEIC convertie : son nom d'origine (ce que l'écran dit) et le fichier d'origine (son empreinte, pour un lot en vol). */
export interface PhotoConvertie {
  nomOriginal: string
  original: File
}

/** Le fichier à déposer — le JPEG d'une photo HEIC convertie, sinon celui reçu — et la conversion faite, s'il y en a une. */
export interface FichierADeposer {
  fichier: File
  convertie: PhotoConvertie | null
}

const conversions = new WeakMap<File, Promise<FichierADeposer>>()

/**
 * Le fichier à déposer comme pièce. Ne lève jamais : un fichier illisible ou une conversion ratée rendent le fichier reçu, que
 * `preparerPiece` juge ensuite comme hier.
 */
export function fichierADeposer(fichier: File): Promise<FichierADeposer> {
  if (!CONVERSION_HEIC_PREVUE) return Promise.resolve({ fichier, convertie: null })
  const deja = conversions.get(fichier)
  if (deja !== undefined) return deja
  const issue = convertirSiHeic(fichier)
  conversions.set(fichier, issue)
  return issue
}

async function convertirSiHeic(fichier: File): Promise<FichierADeposer> {
  const tel = { fichier, convertie: null }
  const debut = await fichier.slice(0, 16).arrayBuffer().then((o) => new Uint8Array(o)).catch(() => null)
  if (debut === null || !photoAConvertir(fichier.name, debut)) return tel
  try {
    const jpeg = await convertirEnJpeg(fichier)
    const converti = new File([jpeg], nomEnJpg(fichier.name), { type: 'image/jpeg', lastModified: fichier.lastModified })
    return { fichier: converti, convertie: { nomOriginal: fichier.name, original: fichier } }
  } catch (e) {
    // Le code seul, jamais le nom de la photo : le refus d'hier suit, et se dit.
    const code = typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : 'inconnu'
    console.warn(`[conversionHeic] photo HEIC non convertie (${code}) : le refus du format suit`)
    return tel
  }
}

/** Le refus d'une pièce au choix, la photo HEIC jugée APRÈS sa conversion (drapeau levé) ; null si elle peut partir. */
export async function refusDUnePieceADeposer(fichier: File): Promise<RefusDuDepot | null> {
  return refusDUnePiece((await fichierADeposer(fichier)).fichier)
}
