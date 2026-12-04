import { messageErreur } from './messageErreur'
import { LIBELLES_PROFESSION } from './voletSocialPamc'
import { supabase } from './supabase'
import type { ProfessionLiberale } from './types'

// LA PROFESSION DU VOLET SOCIAL D'UN EXERCICE (`volet_social_pamc.profession`, onglet Cotisations), lue au clic par Clôture pour
// le code du praticien médical du cadre 1 de la 2035-A (lib/casesDeduites2035.ts, `codeDuPraticien`, NOT-061). Une ligne au
// plus par dossier et par exercice (la carte du volet social la lit de même, `maybeSingle`). Ne rejette jamais : une erreur, ou
// une valeur que l'application ne connaît pas, rend « illisible » avec son motif, et le code reste vide, ce que l'écran dit.
export type LectureDeLaProfession =
  | { etat: 'lue'; profession: ProfessionLiberale | null }
  | { etat: 'illisible'; motif: string }

export async function lireLaProfessionDeLExercice(dossierId: string, annee: number): Promise<LectureDeLaProfession> {
  try {
    const { data, error } = await supabase
      .from('volet_social_pamc').select('profession').eq('dossier_id', dossierId).eq('annee', annee).maybeSingle()
    if (error) return { etat: 'illisible', motif: messageErreur(error, 'la profession n’a pas été lue') }
    return professionLue(data)
  } catch (e) {
    return { etat: 'illisible', motif: messageErreur(e, 'la profession n’a pas été lue') }
  }
}

/** La ligne lue (ou null : aucun volet social saisi pour l'exercice), jugée sur la liste fermée des professions. */
export function professionLue(ligne: unknown): LectureDeLaProfession {
  if (ligne === null) return { etat: 'lue', profession: null }
  if (typeof ligne !== 'object' || !('profession' in ligne)) return { etat: 'illisible', motif: 'la ligne lue n’a pas de profession' }
  const valeur = (ligne as { profession: unknown }).profession
  if (valeur === null) return { etat: 'lue', profession: null }
  if (typeof valeur === 'string' && Object.hasOwn(LIBELLES_PROFESSION, valeur)) {
    return { etat: 'lue', profession: valeur as ProfessionLiberale }
  }
  return { etat: 'illisible', motif: 'une profession que l’application ne connaît pas' }
}
