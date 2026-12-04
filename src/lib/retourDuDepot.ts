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
