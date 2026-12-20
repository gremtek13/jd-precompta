import type { Piece } from './types'
import { dateAParis } from './format'

// LA RÉFÉRENCE D'UNE PIÈCE DANS LE FEC, ET SON EMPREINTE COURTE : une feuille, que lib/fec.ts réexporte sous les mêmes noms. Le
// tableau de bord du cabinet la lit par la copie des fichiers (lib/copieDesFichiers.ts), sans tirer le FEC, la 2035 ni les
// ventes facturées (tableauDeBordSansModuleLourd.test.ts) ; elle n'importe que le jour de Paris (lib/format.ts), que la coque
// porte déjà.

/** La longueur de l'empreinte courte qui désigne une pièce : dans PieceRef, et dans la piste d'audit (lib/pisteAudit.ts). */
export const LONGUEUR_DE_L_EMPREINTE_COURTE = 8

// LA RÉFÉRENCE D'UNE PIÈCE (PieceRef) NE PORTE JAMAIS LE NOM DE SON FICHIER (JJ1Q1-Q3, réponse du cabinet du 08/11/2026 :
// « Oui, une référence neutre »). Le nom d'un fichier, le praticien l'a choisi, et il nomme souvent un patient (RGPD.md,
// § 8.7) ; le FEC part chez l'expert-comptable et, au contrôle, chez le vérificateur. La référence est tirée de ce que la
// pièce porte déjà et qui ne nomme personne : sa date, puis les huit premiers caractères de son empreinte SHA-256
// (`storage_hash`, celle que la piste d'audit cite) — « AAAAMMJJ-xxxxxxxx ». Déterministe et stable : deux exports du
// même brouillon rendent la même référence, et c'est elle que la validation fige (`piece_ref`, lib/validationExercice.ts).
//   - la date : celle de la pièce ; sans elle, le jour de son dépôt À PARIS (`created_at` est un instant), jamais la date
//     d'une ligne — la référence ne bouge pas quand un paiement change ;
//   - l'empreinte : sans elle (une pièce déposée avant le champ), ou d'une forme qui n'est pas hexadécimale, les huit
//     premiers caractères de l'identifiant de la pièce, comme le repli d'hier — jamais le nom.
// Les autres références du FEC (caisse, relevé, liquidation, dotations, forfait, compte personnel, vente facturée — le
// numéro de la facture) ne changent pas.
export function referenceDUnePiece(piece: Pick<Piece, 'id' | 'date_piece' | 'created_at' | 'storage_hash'>): string {
  const date = piece.date_piece ?? dateAParis(piece.created_at)
  const jour = `${date.slice(0, 4)}${date.slice(5, 7)}${date.slice(8, 10)}`
  const court = empreinteCourte(piece.storage_hash) ?? piece.id.slice(0, LONGUEUR_DE_L_EMPREINTE_COURTE).toLowerCase()
  return `${jour}-${court}`
}

/** Les huit premiers caractères de l'empreinte d'une pièce, en minuscules, ou nul quand elle n'en a pas la forme (absente, ou
 *  qui ne commence pas par huit chiffres hexadécimaux). La PieceRef du FEC et la désignation de la piste d'audit
 *  (`designationDUnePiece`) les lisent ici, pour désigner la même pièce par les mêmes caractères (EXPDEMO, 02/12/2026). */
export function empreinteCourte(storageHash: string | null | undefined): string | null {
  const empreinte = (storageHash ?? '').trim()
  return /^[0-9a-f]{8}/i.test(empreinte) ? empreinte.slice(0, LONGUEUR_DE_L_EMPREINTE_COURTE).toLowerCase() : null
}
