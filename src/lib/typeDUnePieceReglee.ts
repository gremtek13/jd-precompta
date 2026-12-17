import type { Piece } from './types'

// LE TYPE D'UNE PIÈCE RÉGLÉE NE CHANGE PAS (PIECE-TYPE-Q1 (A), réponse du cabinet du 14/12/2026 : une règle d'ÉCRAN maintenant, la
// garde en base plus tard). Le sens d'un paiement de la caisse se tire de la pièce (une dépense sort de la caisse, une recette y
// entre), comme celui de l'écriture d'un rapprochement : passer une pièce payée d'achat à vente — que la garde
// `garder_piece_payee_par_la_caisse` laisse passer, elle qui ne retient que « d'achat ou de vente » — inverserait le sens d'une
// opération déjà écrite. La fiche d'une pièce le dit sous le champ, avant l'enregistrement, et n'enregistre pas.
//
// Côté FERMÉ : une caisse qui n'est pas lue en entier ne prouve pas l'absence d'un paiement ; le type ne change pas tant qu'elle
// ne l'est pas. La base le refuse aussi à un appel direct depuis le 17/12/2026 : la garde est en production (la n° 54,
// `type_d_une_piece_reglee`, PIECETYPEQ1-Q1 (A), appliquée par l'outil, 325). Elle refuse sous les deux premiers mots
// ci-dessous, dans le même ordre, pour tout auteur, et tire après la garde de l'exemplaire et celle de la caisse, que la fiche
// dit avant ce module
// (typeDUnePieceReglee.test.ts les confronte). La caisse illisible reste à l'écran seul. Aucun drapeau : le jour de son
// application, l'écran ne change pas.

/** Ce que l'écran sait des paiements de la pièce par la caisse : aucun non retiré, au moins un, ou la caisse pas lue en entier. */
export type PaiementsDeCaisseDeLaPiece = 'aucun' | 'au_moins_un' | 'inconnus'

export const TYPE_D_UNE_PIECE_RAPPROCHEE = 'Cette pièce est rapprochée d’un mouvement du relevé : son type ne change pas, il '
  + 'inverserait le sens d’une écriture déjà passée. Annulez d’abord le rapprochement dans Banque, puis changez le type.'

export const TYPE_D_UNE_PIECE_PAYEE_PAR_LA_CAISSE = 'Un paiement de la caisse règle cette pièce : son type ne change pas, il '
  + 'inverserait le sens d’une opération déjà écrite. Retirez d’abord ce paiement, puis changez le type.'

export const TYPE_D_UNE_PIECE_CAISSE_ILLISIBLE = 'La caisse du dossier n’est pas lue en entier : on ne sait pas si un paiement en '
  + 'espèces règle cette pièce, et son type ne change pas tant qu’elle ne l’est pas. Rechargez la fiche.'

/**
 * Le refus d'un changement de type d'une pièce ENREGISTRÉE, ou rien. Rien quand le type ne change pas ; sinon la pièce rapprochée
 * d'abord, puis celle qu'un paiement de la caisse non retiré règle, puis la caisse illisible.
 */
export function refusDuTypeDUnePieceReglee(entrees: {
  typeEnregistre: Piece['type_piece']
  typeSaisi: Piece['type_piece']
  rapprochee: boolean
  paiementsDeCaisse: PaiementsDeCaisseDeLaPiece
}): string | null {
  if (entrees.typeSaisi === entrees.typeEnregistre) return null
  if (entrees.rapprochee) return TYPE_D_UNE_PIECE_RAPPROCHEE
  if (entrees.paiementsDeCaisse === 'au_moins_un') return TYPE_D_UNE_PIECE_PAYEE_PAR_LA_CAISSE
  if (entrees.paiementsDeCaisse === 'inconnus') return TYPE_D_UNE_PIECE_CAISSE_ILLISIBLE
  return null
}
