import type { PieceHorsDeFrance, TypePiece } from './types'

// LA FICHE D'UN ACHAT HORS DE FRANCE : LES PIÈCES QUI EN REÇOIVENT UNE, ET LA FICHE COURANTE D'UNE PIÈCE. Une feuille (un
// `import type` seul, qui s'efface), que lib/piecesHorsDeFrance.ts réexporte sous les mêmes noms. L'état de l'e-reporting
// (lib/regimesEreporting.ts) la lit sans tirer les refus de la fiche ni, par eux, les encaissements : le tableau de bord du
// cabinet la porte par la carte de la réception (tableauDeBordSansModuleLourd.test.ts).

/** Les pièces qui reçoivent une fiche : un achat, une note de frais. Une vente à l'étranger demande ses lignes et ses
 * mentions, qui viendront avec elle. */
export const TYPES_DE_PIECE_DECRITS: readonly TypePiece[] = ['achat', 'note_frais']

/** La fiche COURANTE d'une pièce : celle qu'aucune autre ne remplace — la chaîne est linéaire (une seule première, une
 * seule suite par fiche). Retirée, elle reste la courante : c'est elle qu'une fiche nouvelle remplace. */
export function ficheCourante(
  fiches: readonly Pick<PieceHorsDeFrance, 'id' | 'piece_id' | 'remplace_id'>[],
  pieceId: string,
): string | null {
  const remplacees = new Set(fiches.map((f) => f.remplace_id).filter((id): id is string => id != null))
  return fiches.find((f) => f.piece_id === pieceId && !remplacees.has(f.id))?.id ?? null
}
