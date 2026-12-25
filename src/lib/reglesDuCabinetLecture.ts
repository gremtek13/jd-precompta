import { messageErreur } from './messageErreur'
import { supabase } from './supabase'
import type { LectureDesReglesDuCabinet } from './suppressionDuCabinet'

// LA LECTURE DES RÈGLES APPRISES « POUR TOUT LE CABINET » QUE LA CONFIRMATION D'UNE SUPPRESSION NOMME (relecture adverse du
// 25/12/2026 ; la règle et les mots : lib/suppressionDuCabinet.ts). Un compte exact par la base, sans lire aucune ligne (`head`),
// sous la session du super-administrateur (la policy `tiers_categories_cabinet_all`, `admin_du_cabinet`, l'inclut). Ne rejette
// jamais : une erreur, une coupure ou un compte absent rendent « illisible », jamais zéro.

/** Combien de règles ce cabinet a-t-il apprises « pour tout le cabinet » ? */
export async function compterLesReglesDuCabinet(cabinetId: string): Promise<LectureDesReglesDuCabinet> {
  try {
    const { count, error } = await supabase.from('tiers_categories_cabinet').select('id', { count: 'exact', head: true })
      .eq('cabinet_id', cabinetId)
    if (error) return { etat: 'illisible', motif: messageErreur(error, 'le compte a été refusé') }
    if (typeof count !== 'number') return { etat: 'illisible', motif: 'la base n’a pas rendu de compte' }
    return { etat: 'lue', nombre: count }
  } catch (e) {
    return { etat: 'illisible', motif: messageErreur(e, 'le compte a été interrompu') }
  }
}
