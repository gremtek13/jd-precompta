// LE RETOUR D'UN DÉPÔT DE « MES PIÈCES », DIT PRÈS DE LA ZONE (relecture du parcours du praticien à 390 px, 04/12/2026).
//
// Un module pur, à la voix du client : les mots de la zone de dépôt et la ligne qui dit le succès d'un lot. L'écran
// (pages/ClientUpload.tsx) n'y ajoute que le rendu.
//
// - LE SUCCÈS NE SE DIT QUE D'UN FICHIER DONT LA LIGNE EST REVENUE DE LA BASE : `deposerFichier` (lib/depot.ts) ne rend `ok`
//   qu'après l'insertion qui a rendu son identifiant ; un doublon écarté ou un refus n'est pas « envoyé ». Un lot mêlé dit
//   les deux : cette ligne, et le refus à côté.
// - LA ZONE PARLE AU GESTE DE L'APPAREIL : « glisser » n'a pas de sens au doigt. Les deux phrases sont rendues, et la feuille
//   de style montre l'une ou l'autre selon que l'appareil survole ou non (`@media (hover: none), (pointer: coarse)`), jamais
//   d'après l'agent du navigateur. La zone elle-même n'ouvre rien : la phrase du doigt renvoie aux deux boutons en dessous.

import { accorderLeGroupe } from './pluriel'

/** La phrase de la zone à la souris : on y glisse des fichiers. */
export const ZONE_A_LA_SOURIS = 'Glisse tes fichiers ici'

/** La phrase de la zone au doigt : les deux boutons qui suivent, « Choisir des fichiers » et « Prendre une photo ». */
export const ZONE_AU_DOIGT = 'Choisis tes fichiers ou prends une photo'

/** La ligne du succès d'un lot : le nombre de fichiers dont la ligne est revenue de la base, `null` sans aucun. */
export function succesDuDepot(envoyes: number): string | null {
  if (!Number.isInteger(envoyes) || envoyes <= 0) return null
  return accorderLeGroupe(envoyes, 'fichier[s] envoyé[s]')
}

// ── LE DÉPÔT DEPUIS UN IPHONE (relecture adverse du 19/12/2026) ─────────────────────────────────────────────────────────

/**
 * Le remède d'une photo HEIC, à la voix du client : le bouton « Prendre une photo » ouvre l'appareil photo, dont la photo
 * part en JPEG — iOS transcode le HEIC d'une photo remise à une page (https://bugs.webkit.org/show_bug.cgi?id=267277 ;
 * hypothèse à éprouver sur un vrai iPhone pour chaque version d'iOS). Ajouté au refus de format, qui ne s'adresse à personne.
 */
export const REMEDE_D_UNE_PHOTO_HEIC_AU_CLIENT = 'ou la photo se prend par le bouton « Prendre une photo », qui l’envoie en JPEG'

/**
 * Après une coupure du réseau au milieu d'un lot (un iPhone qui se met en veille, un ascenseur) : combien sont arrivés, et
 * que le lot entier se redépose sans doublon — l'empreinte de chaque fichier se compare à celles du dossier avant tout envoi
 * (lib/depot.ts), un fichier déjà arrivé se dit « déjà déposé » et ne repart pas. `null` sans coupure.
 */
export function avisDeLaCoupure(coupure: boolean, arrives: number, total: number): string | null {
  if (!coupure || !Number.isInteger(total) || total <= 0) return null
  const arrivee = arrives <= 0
    ? (total > 1 ? `aucun des ${total} fichiers n’est arrivé` : 'le fichier n’est pas arrivé')
    : accorderLeGroupe(arrives, `fichier[s] sur ${total} [est|sont] arrivé[s]`)
  return `La connexion s’est coupée pendant l’envoi : ${arrivee}. `
    + 'Le lot entier peut être redéposé une fois le réseau revenu : les fichiers déjà arrivés seront reconnus et pas envoyés deux fois.'
}

/**
 * Les noms d'un lot, distincts : l'appareil photo de l'iPhone nomme chaque photo « image.jpg », et dix refus « image.jpg : … »
 * ne disaient pas lequel. Un nom qui revient dans le lot reçoit son rang (« image.jpg (3e sur 10) ») ; un nom seul reste tel quel.
 */
export function nomsDistinctsDuLot(noms: readonly string[]): string[] {
  const cle = (n: string) => n.toLocaleLowerCase('fr-FR')
  const nombre = new Map<string, number>()
  for (const n of noms) nombre.set(cle(n), (nombre.get(cle(n)) ?? 0) + 1)
  return noms.map((n, i) => ((nombre.get(cle(n)) ?? 0) > 1 ? `${n} (${i === 0 ? '1er' : `${i + 1}e`} sur ${noms.length})` : n))
}

/**
 * L'heure d'un dépôt (« 14 h 05 »), à côté de sa date quand un autre dépôt de la liste porte le même nom : dix « image.jpg » du
 * même jour se distinguent ainsi. À l'heure de qui regarde, comme `formatDate` en prend le jour ; vide d'un instant illisible.
 */
export function heureDuDepot(instant: string): string {
  const d = new Date(instant)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`
}

/** Les noms qui reviennent dans la liste des dépôts (en minuscules) : ceux dont la ligne dit aussi l'heure. */
export function nomsQuiReviennent(noms: readonly string[]): Set<string> {
  const vus = new Set<string>()
  const repetes = new Set<string>()
  for (const n of noms) {
    const c = n.toLocaleLowerCase('fr-FR')
    if (vus.has(c)) repetes.add(c)
    vus.add(c)
  }
  return repetes
}
