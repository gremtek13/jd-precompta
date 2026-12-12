// L'appel à `proposer-categorie` (Edge Function), sur le clic de l'opérateur dans la fiche d'une
// pièce. Tout ce qui se calcule vit dans `categorisationIa.ts`, qui n'importe pas le client Supabase :
// ce module-ci ne fait que l'appel — voir CLAUDE.md, « un module de calcul n'importe jamais le client
// Supabase ».

import { supabase } from './supabase'
import { extraireErreurFonction, MOTS_DES_REFUS_DES_FONCTIONS, type NatureDuRefus } from './invokeErreur'
import { lireProposition, type PropositionCategorie } from './categorisationIa'
import type { TypePiece } from './types'

// UN REFUS SANS PHRASE DE LA FONCTION, AUX MOTS DE LA PROPOSITION (relecture adverse du 12/12/2026). Les mots communs disent
// d'une connexion coupée ou d'un délai dépassé que « l'opération a peut-être abouti, il faut le vérifier avant de recommencer » :
// juste pour une écriture, faux ici — `proposer-categorie` n'écrit rien, il n'y a rien à vérifier, et la proposition se
// redemande d'un clic. Un écran du cabinet seul : vouvoyé.
export const MOTS_DES_REFUS_DE_LA_PROPOSITION: Readonly<Record<NatureDuRefus, string>> = {
  ...MOTS_DES_REFUS_DES_FONCTIONS,
  reseau: 'La connexion à internet s’est coupée avant la proposition : rien n’a été écrit. Choisissez la catégorie à la main, ou redemandez la proposition une fois le réseau revenu.',
  delai: 'La proposition n’est pas revenue à temps : rien n’a été écrit. Choisissez la catégorie à la main, ou redemandez la proposition dans un instant.',
}

/**
 * Demande une catégorie pour une pièce, d'après le texte que l'OCR y a lu. RIEN n'est écrit : la
 * proposition revient à l'écran, et c'est l'opérateur qui l'applique puis enregistre. Le type est
 * celui AFFICHÉ dans la fiche — il a pu être corrigé sans être encore enregistré, et c'est lui qui
 * décide du sens des catégories proposées.
 */
export async function proposerCategorie(pieceId: string, typePiece: TypePiece): Promise<PropositionCategorie> {
  const { data, error } = await supabase.functions.invoke('proposer-categorie', { body: { pieceId, typePiece } })
  if (error) throw new Error(await extraireErreurFonction(error, 'La proposition n’a pas pu être obtenue.', MOTS_DES_REFUS_DE_LA_PROPOSITION))
  return lireProposition(data)
}
