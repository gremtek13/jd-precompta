import { echecDuGeste } from './messageErreur'

// « ASSOCIER » RETIENT LA VERSION DE LA PIÈCE QU'IL A LUE (VERROU57-Q2 (A), 20/12/2026). L'écran du relevé compose l'écriture de
// banque d'un rapprochement (`synchroniserContrepartieBanque`) sur la pièce telle qu'il l'a lue ; la migration n° 57
// (`verrou_de_la_piece_reglee`) ferme la course du type d'une pièce réglée, pas celle d'une pièce changée AVANT le rapprochement
// dans un autre onglet ou une autre session : son type, ses montants ou sa catégorie d'aujourd'hui ne sont plus ceux que l'écran
// va écrire. `pieces.updated_at` est tenue par la base à chaque mise à jour depuis la migration 271 (lib/versionTenueParLaBase.ts) :
// juste avant d'écrire, « Associer » relit la pièce SOUS la version qu'il a lue (un filtre d'égalité sur `updated_at`) ; sans
// ligne rendue, la pièce a changé — ou n'est plus lisible —, rien ne s'écrit, la phrase le dit et l'écran se relit. Une relecture
// refusée ou coupée retient le geste de même (le côté fermé). Ce module est PUR : il juge ce que la relecture a rendu.
//
// CE QU'IL NE FERME PAS : le temps entre cette relecture et la mise à jour du mouvement (quelques millisecondes) ; la base ne le
// juge pas, la mise à jour de `lignes_bancaires` ne pouvant filtrer sur la version d'une AUTRE table (VERROU57-Q3).

/** La colonne de la pièce que la relecture retient : la version que la base tient, jamais nulle (`Piece.updated_at`). */
export const VERSION_DE_LA_PIECE_ASSOCIEE = 'updated_at'

export const PHRASE_DE_LA_PIECE_CHANGEE = 'Le rapprochement n’a pas été enregistré : cette pièce a changé depuis que l’écran '
  + 'l’a lue (dans un autre onglet ou une autre session). L’écran se relit : vérifiez-la, puis associez-la de nouveau.'

/**
 * Le refus d'« Associer » d'après la relecture de la pièce sous sa version lue, ou nul quand elle est encore telle que lue.
 * `erreur` : celle de la relecture ; `ligne` : ce qu'elle a rendu (nul : aucune ligne à cette version).
 */
export function refusDeLaPieceRelue(erreur: unknown, ligne: { id: string } | null, pieceId: string): string | null {
  if (erreur) return echecDuGeste('Le rapprochement n’a pas été enregistré : la pièce n’a pas pu être relue avant d’écrire', erreur)
  if (ligne === null || ligne.id !== pieceId) return PHRASE_DE_LA_PIECE_CHANGEE
  return null
}
