import { supabase } from './supabase'
import { lireTout } from './lectureComplete'
import { messageErreur } from './messageErreur'
import { PART_NON_DEDUCTIBLE_PREVUE } from './partNonDeductible'
import { COLONNES_DE_LA_PART, SELECTION_DE_LA_PART, type PieceEtSaPart } from './partNonDeductibleVue'

// LA LECTURE DE LA PART NON DÉDUCTIBLE D'UNE PIÈCE (conception 64, § 8, point 4). La fiche reçoit une pièce lue sans les colonnes
// de la part : la section la RELIT, par une liste nommée (`COLONNES_DE_LA_PART`), et lit si la pièce est au registre des
// immobilisations (la base refuse alors d'y poser une part : l'écran le dit avant le clic). Elle ne rejette jamais ; une pièce
// qui ne revient pas seule, ou une lecture partielle, est « illisible », et la section n'offre aucun geste. Drapeau baissé, rien ne
// part : les colonnes n'existent pas en base, et les nommer ferait échouer la lecture.

export type LectureDeLaPart =
  | { readonly etat: 'fermee' }
  | { readonly etat: 'lue'; readonly dossierId: string; readonly pieceId: string; readonly piece: PieceEtSaPart; readonly immobilisee: boolean }
  | { readonly etat: 'illisible'; readonly dossierId: string; readonly pieceId: string; readonly motif: string }

export function lireLaPartDeLaPiece(dossierId: string, pieceId: string): Promise<LectureDeLaPart> {
  return lireLaPartDeLaPieceSelon(dossierId, pieceId, PART_NON_DEDUCTIBLE_PREVUE)
}

/** La lecture, sous l'état du drapeau donné : les deux états s'éprouvent (partNonDeductibleLecture.test.ts). */
export async function lireLaPartDeLaPieceSelon(dossierId: string, pieceId: string, prevue: boolean): Promise<LectureDeLaPart> {
  if (!prevue) return { etat: 'fermee' }
  try {
    const [pieces, biens] = await Promise.all([
      lireTout<PieceEtSaPart>((debut, fin) =>
        supabase.from('pieces').select(SELECTION_DE_LA_PART, { count: 'exact' })
          .eq('dossier_id', dossierId).eq('id', pieceId).order('id').range(debut, fin)),
      lireTout<{ id: string }>((debut, fin) =>
        supabase.from('immobilisations').select('id', { count: 'exact' })
          .eq('dossier_id', dossierId).eq('piece_id', pieceId).order('id').range(debut, fin)),
    ])
    if (!pieces.complete) return { etat: 'illisible', dossierId, pieceId, motif: pieces.motif ?? 'lecture interrompue' }
    if (!biens.complete) return { etat: 'illisible', dossierId, pieceId, motif: biens.motif ?? 'lecture interrompue' }
    const piece = pieces.lignes.length === 1 ? pieces.lignes[0] : null
    if (piece === null || piece.id !== pieceId || piece.dossier_id !== dossierId) {
      return { etat: 'illisible', dossierId, pieceId, motif: 'la pièce n’a pas été relue' }
    }
    // Une colonne absente n'est pas une colonne nulle : une ligne qui ne les porte pas toutes ne se croit pas sans part.
    if (COLONNES_DE_LA_PART.some((c) => !(c in piece))) {
      return { etat: 'illisible', dossierId, pieceId, motif: 'la part de la pièce n’a pas été relue en entier' }
    }
    return { etat: 'lue', dossierId, pieceId, piece, immobilisee: biens.lignes.length > 0 }
  } catch (erreur) {
    return { etat: 'illisible', dossierId, pieceId, motif: messageErreur(erreur, 'lecture refusée') }
  }
}
