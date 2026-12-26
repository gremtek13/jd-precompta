// « C'EST UNE FACTURE » (onglet Documents administratifs) : un document mal classé devient une pièce sur le même fichier, puis le
// document se retire. La pièce reprend du document son fichier, son empreinte, son auteur et son texte lu ; ce module dit ce qui
// s'en juge sans la base.

import { formatDate } from './format'
import { accorderLeGroupe, estAuPluriel } from './pluriel'

/** Une précision du fil d'un document, telle que la conversion la lit. */
export type PrecisionDuDocument = { origine: 'client' | 'cabinet'; texte: string; created_at: string }

// Les précisions citées en entier dans la question ; au-delà, leur nombre seul.
const PRECISIONS_CITEES = 3
const LONGUEUR_D_UN_EXTRAIT = 80

/**
 * La question de « C'est une facture » sur un document qui porte des précisions : elles partent avec lui (la cascade de
 * `piece_commentaires.document_id`) et ne se recopient pas sur la pièce — une parole datée garde l'auteur et la date que la base
 * lui a posés. La question nomme ce qui part ; sans précision, aucune question (null).
 */
export function questionDesPrecisionsPerdues(nomDuFichier: string, precisions: readonly PrecisionDuDocument[]): string | null {
  const n = precisions.length
  if (n === 0) return null
  const citees = precisions.slice(0, PRECISIONS_CITEES).map((p) =>
    `— ${p.origine === 'client' ? 'du client' : 'du cabinet'}, le ${formatDate(p.created_at)} : « ${extrait(p.texte)} »`)
  const reste = n - citees.length
  if (reste > 0) citees.push(`— et ${accorderLeGroupe(reste, 'autre[s]')}`)
  return `« C’est une facture » sur « ${nomDuFichier} » : le document part, et ${accorderLeGroupe(n, 'précision[s] [part|partent]')} `
    + `avec lui — la pièce créée ne ${estAuPluriel(n) ? 'les' : 'la'} reprend pas :\n${citees.join('\n')}\n\nContinuer quand même ?`
}

function extrait(texte: string): string {
  const caracteres = Array.from(texte.replace(/\s+/g, ' ').trim())
  return caracteres.length > LONGUEUR_D_UN_EXTRAIT ? `${caracteres.slice(0, LONGUEUR_D_UN_EXTRAIT - 1).join('').trimEnd()}…` : caracteres.join('')
}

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
