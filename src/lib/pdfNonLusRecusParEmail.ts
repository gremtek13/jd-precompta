import type { Piece } from './types'
import { pieceNonLue } from './lectureDesPieces'

// UN PDF REÇU PAR E-MAIL ET JAMAIS LU (RECEP2-Q1b (A), décision du cabinet du 14/12/2026). Au-delà de cent lectures par jour et
// par dossier (`PLAFOND_DES_LECTURES_PAR_JOUR` de receive-email, RECEP-Q1), sur un compte des lectures illisible, faute de temps,
// ou sur une lecture ratée, la pièce jointe entre « à valider » sans qu'extract-piece l'ait lue : un bordereau de
// télétransmission numérisé (secret médical, RGPD.md § 8.7), que seule cette lecture reconnaît (BOR6, troisième partie), n'y a
// pas été cherché. Le cabinet a choisi de le laisser entrer et de le dire : une attention de la Vue d'ensemble, jamais un
// préalable, jamais un refus.
//
// La règle, sur ce que la base garde de la pièce : reçue par e-mail (`source`), encore à valider, sans aucun montant
// (`pieceNonLue`, la règle de « Non lue ») et sans confiance — aucune lecture n'a eu lieu (une lecture qui a rendu une confiance
// a cherché le bordereau, même sans montant) —, et déposée en PDF : l'extension de sa clé, que receive-email tire du type décidé
// par l'application (`typeDeLaPieceJointe`, un PDF à ses octets compris), jamais le nom de la pièce jointe.

/** Ce que la règle lit d'une pièce. */
export type PieceRecue = Pick<
  Piece, 'statut' | 'source' | 'storage_path' | 'confiance' | 'montant_ht' | 'montant_tva' | 'montant_ttc' | 'montant_devise'
>

/** Le libellé du point, au gabarit de `lib/pluriel.ts`. */
export const LIBELLE_PDF_NON_LUS_RECUS_PAR_EMAIL =
  'PDF reçu[s] par e-mail sans lecture automatique — un bordereau de télétransmission n’y a pas été cherché : à ouvrir avant de valider'

/** Le détail du point : pourquoi la pièce n'a pas été lue, et ce que le cabinet en fait. */
export const DETAIL_PDF_NON_LUS_RECUS_PAR_EMAIL =
  'Au-delà de cent lectures par jour pour le dossier, ou quand la lecture n’a pas abouti, une pièce jointe se dépose sans être lue. '
  + 'Un bordereau de télétransmission (secret médical) se supprime ; une facture se saisit à la main.'

/** Une clé de stockage déposée en PDF : sa dernière extension, en minuscules. */
function deposeeEnPdf(cle: string): boolean {
  const nom = cle.slice(cle.lastIndexOf('/') + 1)
  const point = nom.lastIndexOf('.')
  return point >= 0 && nom.slice(point + 1).toLowerCase() === 'pdf'
}

/** Vrai pour un PDF reçu par e-mail qu'aucune lecture n'a lu. */
export function pdfNonLuRecuParEmail(p: PieceRecue): boolean {
  return p.source === 'email' && pieceNonLue(p) && p.confiance == null && typeof p.storage_path === 'string' && deposeeEnPdf(p.storage_path)
}

/** Les pièces à valider qui sont des PDF reçus par e-mail et jamais lus, dans l'ordre donné. */
export function pdfNonLusRecusParEmail<P extends PieceRecue>(piecesAValider: readonly P[]): P[] {
  return piecesAValider.filter(pdfNonLuRecuParEmail)
}
