import type { EspaceVentes } from './espaceVentes'

// UNE CRÉATION OU UN IMPORT PARTI SANS RÉPONSE (relecture adverse de « Clients » et « Articles », 12/12/2026). Un client ou un
// article neuf, ou un fichier de clients importé d'un seul tenant, dont la réponse se perd : la base a pu écrire. La fenêtre
// restait ouverte, son bouton offert, sur une liste relue qui montrait déjà la ligne : un second clic en créait une seconde — un
// client sans SIRET, un article sans référence que rien n'arrête et qui ne se supprime pas, ou tout le fichier importé deux fois.
// La relecture d'après le geste TRANCHE : ce qui s'ajoute à la liste d'avant dit si la base a écrit. Ce module ne juge que cela ;
// l'écran décide de ce qu'il ferme et de ce qu'il offre.

export type IssueDUneCreationCoupee =
  /** La liste relue, lue en entier, montre ce qui était envoyé : c'est fait. */
  | 'faite'
  /** La liste relue, lue en entier, n'a rien de neuf : la base n'a rien écrit, le geste se refait. */
  | 'absente'
  /** La relecture n'a pas pu trancher (liste manquante, partielle, ou une ligne neuve qui n'est pas la nôtre) : rien ne se refait. */
  | 'inconnue'

/**
 * Ce que la liste relue dit d'une création dont la réponse n'est pas revenue.
 * `avant` : les identifiants de la liste lue en entier AVANT le geste ; `attendus` : le nombre de lignes que le geste créait
 * (un pour une saisie, N pour un import) ; `reconnue` : cette ligne neuve est-elle une de celles que le geste envoyait ?
 */
export function issueDUneCreationCoupee<T extends { id: string }>(
  avant: ReadonlySet<string>,
  relue: { lignes: readonly T[]; complete: boolean } | null,
  attendus: number,
  reconnue: (ligne: T) => boolean,
): IssueDUneCreationCoupee {
  if (relue === null || !relue.complete) return 'inconnue'
  const neuves = relue.lignes.filter((l) => !avant.has(l.id))
  if (neuves.length === 0) return 'absente'
  return neuves.filter(reconnue).length >= attendus ? 'faite' : 'inconnue'
}

export type ObjetDeLaCreation = 'client' | 'article' | 'import'

// Les phrases, aux mots de l'espace (le cabinet vouvoyé, le client tutoyé). `inconnue` n'en a pas ici : l'écran garde la phrase
// de `refusDUnGesteDesVentes`, « peut-être enregistré », qui renvoie à la liste.
const DEBUT = 'La connexion à internet s’est coupée avant la réponse, mais la liste relue'

const FAITE: Record<ObjetDeLaCreation, string> = {
  client: `${DEBUT} montre le client : il est enregistré.`,
  article: `${DEBUT} montre l’article : il est enregistré.`,
  import: `${DEBUT} montre les clients du fichier : ils sont importés.`,
}

const ABSENTE: Record<ObjetDeLaCreation, Record<EspaceVentes, string>> = {
  client: {
    cabinet: `${DEBUT} ne montre pas ce client : il n’est pas enregistré. Vous pouvez recommencer.`,
    client: `${DEBUT} ne montre pas ce client : il n’est pas enregistré. Tu peux recommencer.`,
  },
  article: {
    cabinet: `${DEBUT} ne montre pas cet article : il n’est pas enregistré. Vous pouvez recommencer.`,
    client: `${DEBUT} ne montre pas cet article : il n’est pas enregistré. Tu peux recommencer.`,
  },
  import: {
    cabinet: `${DEBUT} ne montre aucun client du fichier : rien n’est importé. Vous pouvez recommencer.`,
    client: `${DEBUT} ne montre aucun client du fichier : rien n’est importé. Tu peux recommencer.`,
  },
}

/** La phrase d'une création dont la relecture a tranché (`faite` ou `absente`) ; nulle quand elle n'a pas pu (`inconnue`). */
export function phraseDeLaCreationCoupee(issue: IssueDUneCreationCoupee, objet: ObjetDeLaCreation, espace: EspaceVentes): string | null {
  if (issue === 'faite') return FAITE[objet]
  if (issue === 'absente') return ABSENTE[objet][espace]
  return null
}
