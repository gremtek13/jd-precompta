// « C'EST UNE FACTURE » (onglet Documents administratifs) : un document mal classé devient une pièce sur le même fichier, puis le
// document se retire. La pièce reprend du document son fichier, son empreinte, son auteur et son texte lu ; ce module dit ce qui
// s'en juge sans la base.

/** Ce que la base rend d'un refus : le code SQLSTATE, le message et son détail (une `PostgrestError`, ou rien). */
type RefusDeLaBase = { code?: string | null; message?: string | null; details?: string | null } | null | undefined

/**
 * La base refuse l'auteur de la pièce parce que son compte n'existe plus : la clé étrangère de `pieces.uploaded_by` vers
 * `auth.users` (23503, `pieces_uploaded_by_fkey`). Le déposant d'un document n'en a pas (B6a : un compte retiré ne retire pas la
 * ligne), il peut donc nommer un compte disparu depuis le dépôt. Reconnu au code ET au nom de la contrainte, jamais au code seul :
 * une autre clé étrangère dit autre chose.
 */
export function compteDuDeposantRetire(erreur: RefusDeLaBase): boolean {
  if (!erreur || erreur.code !== '23503') return false
  return CLE_DE_L_AUTEUR.test(erreur.message ?? '') || CLE_DE_L_AUTEUR.test(erreur.details ?? '')
}

const CLE_DE_L_AUTEUR = /pieces_uploaded_by_fkey/
