import type { CotisationDeclaree } from './types'
import { versionLueDeLEcheance } from './reunionDesEcheancesEnBase'

// « RETIRER » UNE ÉCHÉANCE SUR LA VERSION LUE, EN BASE (COURSES3-Q2 (A), réponse du cabinet du 28/12/2026 ; la préparée n° 215
// `retrait_d_une_echeance_de_cotisation`, supabase/preparees/20261228215000_retrait_d_une_echeance_de_cotisation.sql, PAS APPLIQUÉE).
//
// Hier, « Retirer » (l'onglet Cotisations) confirme l'échéance telle que la liste l'a lue (sa date, son appelé), relit le seul
// mouvement qui la paie, puis appelle `supprimer_echeance_cotisation`, qui ne prend que son identifiant : une échéance qu'un autre
// compte a changée depuis la lecture (portée à 150 € par « Modifier », ou à la somme par une réunion) part sans un mot, alors que la
// confirmation nommait la lecture d'avant (établi le 28/12/2026 sur une copie de réplique à 340, à deux sessions :
// supabase/essais/retraitDUneEcheanceADeuxSessions.sql). La fonction de la préparée prend l'échéance sous son verrou, du dossier
// nommé, et la confronte à ce que l'écran a lu (`versionLueDeLEcheance`, les onze colonnes de la réunion) : partie ou changée, rien ne
// se retire ; sinon le retrait d'hier, à l'identique (le mouvement qui la paie remis à traiter et son écriture retirée).
//
// LE DRAPEAU BAISSÉ, l'onglet fait comme hier, à l'octet. LEVÉ — le jour où la préparée est collée, dans le même commit —, « Retirer »
// n'appelle plus que la fonction ; sur un refus, l'onglet relit la liste et dit la raison de la base (`refusDuRetraitDit`). « Réunir »
// d'hier (le drapeau de la 192 baissé) garde son appel d'hier : il retire l'autre échéance juste après avoir porté la gardée à la
// somme sur sa version lue, une seconde requête que la 192 remplace.
export const RETRAIT_D_UNE_ECHEANCE_EN_BASE_PREVU: boolean = false

/** La fonction de la préparée 215. */
export const FONCTION_DU_RETRAIT = 'retirer_echeance_de_cotisation'

/** Les paramètres de `retirer_echeance_de_cotisation`, tels que l'onglet les envoie : le dossier, l'échéance, sa version lue. */
export function parametresDuRetrait(dossierId: string, c: CotisationDeclaree) {
  return {
    p_dossier_id: dossierId,
    p_cotisation_id: c.id,
    p_lue: versionLueDeLEcheance(c),
  }
}

/** Le refus de la fonction, dit à l'écran : rien n'est retiré, et pourquoi (le message de la base, sa première lettre en minuscule). */
export function refusDuRetraitDit(message: string): string {
  const m = message.trim()
  return `Rien n’a été retiré : ${m.charAt(0).toLowerCase()}${m.slice(1)}`
}
