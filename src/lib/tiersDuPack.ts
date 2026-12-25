import type { Piece } from './types'
import { tiersAuFec } from './libellesDesVentes'
import { pieceAuxEcritures, type TiersDesPiecesEnSante } from './tiersDesPiecesEnSante'

// LE TIERS D'UNE PIÈCE DANS LE PACK (PATIENT-PACK-Q1, préparée le 24/12/2026 derrière
// `PACK_SANS_NOM_DE_PATIENT_PREVU`, levé le 25/12/2026 sur la réponse (A) du cabinet). Un module PUR : ni base, ni horloge.
//
// CE QUI EST ÉTABLI (packGenerator.test.ts, « PATIENT-PACK-Q1 ») : le FEC et la piste d'audit taisent le tiers d'une pièce de
// vente et ne nomment aucun fichier ; le pack, lui, porte le tiers lu dans le nom du fichier de l'archive et dans la colonne
// « Tiers » du récapitulatif, et le nom DONNÉ AU DÉPÔT (`nom_fichier`) dans « Pièces à valider », « Pièces sans date » et la liste
// de l'écran. Chez un praticien de santé, l'un et l'autre peuvent nommer un patient.
//
// LA RÈGLE (A), drapeau levé : le pack tait le tiers des pièces dont le FEC tait le tiers — une pièce de VENTE, de tout dossier
// (`tiersAuFec`, FEC22-Q7), et une pièce « autre » d'un dossier de SANTÉ (`pieceAuxEcritures`, PATIENT-FEC-Q1, la règle de la
// section au côté fermé). Ni l'une ni l'autre n'est recopiée ici : le FEC est interrogé sur un tiers témoin, et la réponse de ses
// deux fonctions décide. Une telle pièce se dit « Recette » (une vente) ou « Pièce » (toute autre), dans le nom bâti de son fichier
// (la date, le mot, le montant) et dans la colonne « Tiers » ; hors de l'archive, son nom donné au dépôt laisse la place au nom bâti.
// Les FICHIERS restent : ce sont les justificatifs. Le drapeau baissé, ou le dossier hors santé sans vente : rien ne change.

/** Le mot d'une pièce dont le pack tait le tiers. */
export const MOT_D_UNE_RECETTE = 'Recette'
export const MOT_D_UNE_PIECE = 'Pièce'

const TEMOIN = 'tiers témoin'

/** Le pack tait-il le tiers et le nom déposé de cette pièce, sous cette règle ? Exactement quand le FEC tairait un tiers qu'elle
 *  porterait (`tiersAuFec` après `pieceAuxEcritures`) — jamais sous la règle d'hier (`comme_hier` : le drapeau baissé). */
export function tiersTuDansLePack(piece: Pick<Piece, 'type_piece'>, regle: TiersDesPiecesEnSante): boolean {
  if (regle.etat !== 'regle') return false
  return tiersAuFec(pieceAuxEcritures({ type_piece: piece.type_piece, tiers: TEMOIN }, regle)).tiers === null
}

/** Le tiers que le pack écrit d'une pièce : le mot à sa place quand il se tait, le tiers lu sinon (le même, à l'octet). */
export function tiersDuPack(piece: Pick<Piece, 'type_piece' | 'tiers'>, regle: TiersDesPiecesEnSante): string | null {
  if (!tiersTuDansLePack(piece, regle)) return piece.tiers
  return piece.type_piece === 'vente' ? MOT_D_UNE_RECETTE : MOT_D_UNE_PIECE
}
