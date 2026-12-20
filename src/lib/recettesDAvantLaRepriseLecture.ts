import { lireTout } from './lectureComplete'
import { messageErreur } from './messageErreur'
import { premiereAnneeTenueDe } from './premiereAnneeTenue'
import {
  COLONNES_DES_RECETTES_D_AVANT_LA_REPRISE, RECETTES_D_AVANT_LA_REPRISE_PREVUES, recetteDeLaLigne,
  type LectureDesRecettesDAvantLaReprise, type RecetteDAvantLaReprise,
} from './recettesDAvantLaReprise'
import { supabase } from './supabase'

// LA LECTURE DES RECETTES D'AVANT LA REPRISE (SORTIE151-Q1 (A) ; la règle dans lib/recettesDAvantLaReprise.ts). Elle ne rejette
// jamais. Le drapeau `RECETTES_D_AVANT_LA_REPRISE_PREVUES` baissé, elle ne touche pas au réseau (`absentes`) : la table n'est pas en
// base, et la lire ferait échouer la lecture des conditions de la sortie. Levé : la première année tenue du dossier (la ligne du
// dossier, sa seule colonne) et les lignes du dossier, lues en entier par `lireTout` (tri total, terminé par la clé primaire) ; une
// ligne d'une forme que la base n'écrit pas, ou une première année tenue illisible, rendent la lecture illisible — jamais une
// année devinée.

/** Les recettes d'avant la reprise d'un dossier et sa première année tenue ; ne rejette jamais. */
export function lireLesRecettesDAvantLaReprise(dossierId: string): Promise<LectureDesRecettesDAvantLaReprise> {
  return lireLesRecettesDAvantLaRepriseSelon(dossierId, RECETTES_D_AVANT_LA_REPRISE_PREVUES)
}

/** La même lecture, selon que la table est en base : les deux états du drapeau, que les tests jouent. */
export async function lireLesRecettesDAvantLaRepriseSelon(dossierId: string, prevues: boolean): Promise<LectureDesRecettesDAvantLaReprise> {
  if (!prevues) return { dossierId, etat: 'absentes' }
  try {
    const { data, error } = await supabase.from('dossiers').select('id, premiere_annee_tenue').eq('id', dossierId).maybeSingle()
    if (error) return { dossierId, etat: 'illisibles', motif: messageErreur(error, 'la première année tenue ne se lit pas') }
    if (!data || (data as { id?: unknown }).id !== dossierId) {
      return { dossierId, etat: 'illisibles', motif: 'le dossier ne se lit pas' }
    }
    const brute = (data as { premiere_annee_tenue?: unknown }).premiere_annee_tenue
    const premiereAnneeTenue = premiereAnneeTenueDe(data as { premiere_annee_tenue?: number | null })
    if (brute != null && premiereAnneeTenue === null) {
      return { dossierId, etat: 'illisibles', motif: 'la première année tenue n’a pas la forme que la base écrit' }
    }
    const lecture = await lireTout<unknown>((debut, fin) =>
      supabase.from('recettes_d_avant_la_reprise').select(COLONNES_DES_RECETTES_D_AVANT_LA_REPRISE, { count: 'exact' })
        .eq('dossier_id', dossierId).order('annee').order('id').range(debut, fin),
    )
    if (!lecture.complete) return { dossierId, etat: 'illisibles', motif: lecture.motif ?? 'lecture incomplète' }
    const lignes = lecture.lignes.map((l) => recetteDeLaLigne(l, dossierId))
    if (lignes.some((l) => l === null)) {
      return { dossierId, etat: 'illisibles', motif: 'une ligne n’a pas la forme que la base écrit' }
    }
    return { dossierId, etat: 'lues', premiereAnneeTenue, lignes: lignes as RecetteDAvantLaReprise[] }
  } catch (e) {
    return { dossierId, etat: 'illisibles', motif: messageErreur(e, 'la lecture a échoué') }
  }
}
