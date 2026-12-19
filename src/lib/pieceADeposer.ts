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
// LE DÉCODEUR QUI NE SE CHARGE PAS (relecture adverse de la conversion, 19/12/2026). libheif est un fichier chargé à la demande :
// la connexion coupée (un iPhone dans un tunnel), ou le site republié depuis l'ouverture de la page, et son import lève. La photo
// n'est pas en cause : son refus le dit (`refus`, aux mots des autres morceaux non chargés), et la conversion ratée NE SE GARDE
// PAS pour ce fichier — un nouvel essai la retente (lib/conversionHeic.ts change l'adresse de son import après un échec).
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

/**
 * Le fichier à déposer — le JPEG d'une photo HEIC convertie, sinon celui reçu —, la conversion faite, s'il y en a une, et le
 * refus à dire À LA PLACE de celui des bornes quand le décodeur n'a pas pu se charger (`null` sinon) : chaque appelant le lit
 * avant `preparerPiece`, qui dirait à tort « format HEIC non pris en charge ».
 */
export interface FichierADeposer {
  fichier: File
  convertie: PhotoConvertie | null
  refus: RefusDuDepot | null
}

/** Le refus d'une photo HEIC que le décodeur, faute d'avoir pu se charger, n'a pas convertie : sans s'adresser à personne. */
export const CONVERSION_NON_CHARGEE = 'la conversion des photos HEIC n’a pas pu se charger sur cet appareil (la connexion est '
  + 'peut-être coupée, ou l’application a été mise à jour) : la photo n’est pas en cause, elle se choisit de nouveau une fois la '
  + 'connexion revenue, après avoir rechargé la page si le refus se répète'

/**
 * Le refus d'une photo HEIC trop grande pour être convertie SUR CET APPAREIL (code `dimensions`) : un téléphone ou une tablette
 * dont le navigateur ne décode pas le HEIC lui-même (Android, un iPhone d'avant iOS 17), au-delà de 16 777 216 pixels
 * (lib/conversionHeicRegle.ts, `pixelsAdmisParLibheif`). Sans s'adresser à personne, le cabinet le lisant comme le client ; le
 * remède : la photo en JPEG (le réglage « Le plus compatible » de l'iPhone, sans chemin de menu que l'on ne peut vérifier ici),
 * ou déposée depuis un ordinateur, qui la convertit (aucune borne de dimensions hors d'un appareil tactile). L'espace client y
 * ajoute son bouton « Prendre une photo » (lib/depot.ts), comme au refus du format.
 */
export const CONVERSION_TROP_GRANDE = 'photo HEIC trop grande pour être convertie en JPEG sur cet appareil (plus de 16,7 millions '
  + 'de pixels) : la photo est à enregistrer en JPEG avant d’être déposée (sur un iPhone, l’appareil photo réglé sur « Le plus '
  + 'compatible »), ou à déposer depuis un ordinateur, qui la convertit'

const conversions = new WeakMap<File, Promise<FichierADeposer>>()

/**
 * Le fichier à déposer comme pièce. Ne lève jamais : un fichier illisible ou une conversion ratée rendent le fichier reçu, que
 * `preparerPiece` juge ensuite comme hier.
 */
export function fichierADeposer(fichier: File): Promise<FichierADeposer> {
  if (!CONVERSION_HEIC_PREVUE) return Promise.resolve({ fichier, convertie: null, refus: null })
  const deja = conversions.get(fichier)
  if (deja !== undefined) return deja
  const issue = convertirSiHeic(fichier)
  conversions.set(fichier, issue)
  // Un décodeur qui ne s'est pas chargé ne décide rien pour ce fichier : l'essai suivant le reconvertit. Une photo trop grande
  // pour cet appareil (`photoHeic`), elle, le reste : son refus se garde.
  void issue.then((r) => { if (r.refus !== null && r.refus.photoHeic !== true && conversions.get(fichier) === issue) conversions.delete(fichier) })
  return issue
}

async function premiersOctets(fichier: File): Promise<Uint8Array | null> {
  return fichier.slice(0, 16).arrayBuffer().then((o) => new Uint8Array(o)).catch(() => null)
}

/**
 * Ce fichier sera-t-il converti avant son dépôt (drapeau levé, une photo HEIC) ? Ce qu'un écran lit pour retenir ses gestes le
 * temps de la conversion (la fiche d'une pièce) ; drapeau baissé, toujours non, sans rien lire.
 */
export async function seraConvertie(fichier: File): Promise<boolean> {
  if (!CONVERSION_HEIC_PREVUE) return false
  const debut = await premiersOctets(fichier)
  return debut !== null && photoAConvertir(fichier.name, debut)
}

async function convertirSiHeic(fichier: File): Promise<FichierADeposer> {
  const tel = { fichier, convertie: null, refus: null }
  const debut = await premiersOctets(fichier)
  if (debut === null || !photoAConvertir(fichier.name, debut)) return tel
  try {
    const jpeg = await convertirEnJpeg(fichier)
    const converti = new File([jpeg], nomEnJpg(fichier.name), { type: 'image/jpeg', lastModified: fichier.lastModified })
    return { fichier: converti, convertie: { nomOriginal: fichier.name, original: fichier }, refus: null }
  } catch (e) {
    // Le code seul, jamais le nom de la photo : le refus d'hier suit, et se dit — sauf un décodeur non chargé, dit comme tel.
    const code = typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : 'inconnu'
    console.warn(`[conversionHeic] photo HEIC non convertie (${code}) : ${
      code === 'chargement' ? 'le décodeur ne s’est pas chargé' : code === 'dimensions' ? 'trop grande pour cet appareil' : 'le refus du format suit'}`)
    if (code === 'chargement') return { fichier, convertie: null, refus: { raison: 'illisible', taille: fichier.size, message: CONVERSION_NON_CHARGEE } }
    // Trop grande pour cet appareil : sa phrase à elle, jamais « format non pris en charge » ; la photo HEIC reste en cause
    // (`photoHeic`, le remède du client s'y ajoute), et le refus se garde pour ce fichier — un nouvel essai, ici, dirait le même.
    if (code === 'dimensions') return { fichier, convertie: null, refus: { raison: 'format', taille: fichier.size, photoHeic: true, message: CONVERSION_TROP_GRANDE } }
    return tel
  }
}

/** Le refus d'une pièce au choix, la photo HEIC jugée APRÈS sa conversion (drapeau levé) ; null si elle peut partir. */
export async function refusDUnePieceADeposer(fichier: File): Promise<RefusDuDepot | null> {
  const entree = await fichierADeposer(fichier)
  return entree.refus ?? refusDUnePiece(entree.fichier)
}
