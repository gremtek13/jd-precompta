/**
 * « Rien encore en 2027 » (CLI6-Q1 (B), réponse du cabinet du 07/12/2026) : en janvier, les écrans annuels du client
 * s'ouvrent sur l'année en cours, encore vide. L'écran ne choisit pas l'année à la place du praticien : il garde l'année en
 * cours, dit que rien n'y est encore, et offre un seul geste vers l'année d'avant.
 *
 * Pur : l'appelant dit si l'année est VIDE, et ne le dit que d'une lecture faite en entier (un écran n'affirme jamais le
 * vide d'une liste lue en partie) ; sur une lecture partielle, il passe `vide: false` et rien ne se dit.
 */
export interface EntreesDuRienEncore {
  /** L'année affichée. */
  annee: number
  /** L'année du jour, à Paris. */
  anneeEnCours: number
  /** L'année affichée ne porte rien, d'une lecture faite en entier. */
  vide: boolean
  /** L'année d'avant porte quelque chose : sans elle, le bouton ne mènerait qu'à un autre vide. */
  anneePrecedentePorteDesDonnees: boolean
}

/** L'année vers laquelle le bouton mène, ou `null` quand rien ne se dit. */
export function anneeVersLaquelleRevenir(e: EntreesDuRienEncore): number | null {
  if (e.annee !== e.anneeEnCours || !e.vide || !e.anneePrecedentePorteDesDonnees) return null
  return e.annee - 1
}

export const phraseDuRienEncore = (annee: number) => `Rien encore en ${annee}.`
export const libelleDuRetour = (annee: number) => `Voir ${annee}`
