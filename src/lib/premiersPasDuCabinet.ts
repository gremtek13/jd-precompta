// LES PREMIERS PAS D'UN CABINET SANS DOSSIER (CABNEUF-Q3, décision du cabinet du 19/12/2026) : le tableau de bord d'un cabinet neuf
// montrait des tuiles à zéro et une phrase ; il dit désormais par où commencer — la charte, l'équipe, le premier dossier.
//
// Aucune donnée gardée : la carte se déduit de ce que l'écran a lu, et disparaît dès qu'un dossier existe. Elle ne s'affirme que d'une
// liste LUE EN ENTIER (jamais sur une lecture partielle, refusée ou pas encore revenue : un dossier qu'on n'a pas pu lire n'est pas un
// dossier qui n'existe pas). Les trois gestes mènent aux écrans qui existent ; ceux que seul le chef du cabinet atteint (`/apparence`,
// `/equipe` et « Nouveau dossier » ne s'offrent qu'à lui, App.tsx et `CREATION_AU_CHEF_SEUL`) ne se montrent qu'à lui : un membre de
// l'équipe, qui n'a rien à y faire, ne voit pas la carte.

export interface GesteDesPremiersPas {
  id: 'charte' | 'equipe' | 'dossier'
  /** Le lien (un chemin du `HashRouter`). */
  chemin: string
  /** Le texte du lien. */
  libelle: string
  /** Ce que le geste apporte, en une phrase. */
  aide: string
}

export const TITRE_DES_PREMIERS_PAS = 'Premiers pas'
export const INTRODUCTION_DES_PREMIERS_PAS = 'Votre cabinet n’a pas encore de dossier. Trois gestes, dans l’ordre que vous voulez :'

const GESTES: readonly GesteDesPremiersPas[] = [
  { id: 'charte', chemin: '/apparence', libelle: 'Apparence du cabinet', aide: 'le logo et la couleur que vos clients verront.' },
  { id: 'equipe', chemin: '/equipe', libelle: 'Équipe', aide: 'les comptes de vos collaborateurs.' },
  { id: 'dossier', chemin: '/dossiers?nouveau=1', libelle: 'Nouveau dossier', aide: 'le premier client que vous tenez ici.' },
]

/** Les gestes à montrer, ou `null` : la carte ne se monte pas. Sans paramètre par défaut — chaque appelant dit ce qu'il a lu. */
export function premiersPasDuCabinet(lecture: {
  /** La liste des dossiers est revenue, en entier, sans panne. */
  listeLueEnEntier: boolean
  nombreDeDossiers: number
  estChef: boolean
  /** Le rôle n'est pas encore connu. */
  roleEnChargement: boolean
}): readonly GesteDesPremiersPas[] | null {
  if (!lecture.listeLueEnEntier || lecture.nombreDeDossiers !== 0) return null
  if (lecture.roleEnChargement || !lecture.estChef) return null
  return GESTES
}
