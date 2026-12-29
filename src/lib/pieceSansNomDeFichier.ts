import { formatDate } from './format'
import type { Piece } from './types'

// LA PIÈCE NOMMÉE SANS SON FICHIER, DANS LES REFUS DE LA BASE (PATIENTSQL-Q2 ; la n° 141 `refus_sans_nom_de_fichier`,
// en production depuis le 29/12/2026, 345 : supabase/schema/20261229133746_refus_sans_nom_de_fichier.sql). Quatorze refus de six fonctions — G3 et G4
// de la jumelle inversée, la citation de l'original d'une facture reprise et son retrait, les gardes de ses règlements et de la
// pièce citée — nommaient la pièce par son fichier ; un refus part aussi au journal de la base, et le nom d'un fichier déposé
// par un praticien peut nommer un patient. Sous la n° 141, ils la nomment par sa date (« du JJ/MM/AAAA », sinon « sans
// date ») et par son montant TTC entre parenthèses quand elle en a un (ni nul ni zéro), à la manière des autres montants de la
// base, sans guillemets ; leurs codes, leur ordre et la fin de leurs phrases ne changent pas.
//
// LE DRAPEAU, LEVÉ le 29/12/2026 : la n° 141 en production par l'outil (345), rangée dans l'export sous
// supabase/schema/20261229133746_refus_sans_nom_de_fichier.sql (refusSansNomDeFichier.test.ts le confronte à l'export). Baissé (son
// retour joué), les modules qui redisent ces refus (exemplairesDesFactures.ts, pieceDUneFactureReprise.ts, recuParLaPieceCitee.ts)
// disent les mots d'hier, le fichier entre guillemets ; levé, ils disent ceux de la n° 141, à l'octet de la base ; ce qui les montre à l'écran passe leurs montants au format de l'application
// (`montantsAuFormatDeLApplication`), comme `messageErreur` le fait des refus rendus.
export const REFUS_SANS_NOM_DE_FICHIER_EN_BASE = true

/** Ce que ces refus lisent d'une pièce : son fichier hier, sa date et son montant TTC sous la n° 141. */
export type PieceNommee = Pick<Piece, 'nom_fichier' | 'date_piece' | 'montant_ttc'>

/**
 * La pièce telle que la n° 141 la nomme, à l'octet de la base : `case when date_piece is null then 'sans date' else 'du ' ||
 * to_char(date_piece, 'DD/MM/YYYY') end`, puis, quand `coalesce(montant_ttc, 0) <> 0`, `' (' || '−' si négatif ||
 * replace(to_char(abs(montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)'` — sans séparateur de milliers, une espace
 * ordinaire avant « € », le moins typographique.
 */
export function laPieceSansNomDeFichier(piece: Pick<Piece, 'date_piece' | 'montant_ttc'>): string {
  const jour = piece.date_piece === null ? null : /^(\d{4})-(\d{2})-(\d{2})$/.exec(piece.date_piece)
  const quand = piece.date_piece === null ? 'sans date'
    : `du ${jour === null ? formatDate(piece.date_piece) : `${jour[3]}/${jour[2]}/${jour[1]}`}`
  const ttc = piece.montant_ttc ?? 0
  if (ttc === 0) return quand
  const centimes = Math.round(Math.abs(ttc) * 100)
  return `${quand} (${ttc < 0 ? '−' : ''}${Math.floor(centimes / 100)},${String(centimes % 100).padStart(2, '0')} €)`
}

/**
 * Les mots d'un refus sous la n° 141, tirés de ceux d'hier : la pièce que « « % » » nommait par son fichier devient « % », que
 * `laPieceSansNomDeFichier` remplit. Un modèle qui ne nomme pas de fichier reste tel quel ; refusSansNomDeFichier.test.ts
 * confronte chaque liste tirée ainsi aux refus de la préparée, un par un.
 */
export function sansGuillemetsDuFichier<R extends { modele: string }>(refus: R): Omit<R, 'modele'> & { modele: string } {
  return { ...refus, modele: refus.modele.replace('« % »', '%') }
}
