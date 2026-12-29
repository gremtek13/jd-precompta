import type { CotisationDeclaree } from './types'
import { versionLueDeLEcheance } from './reunionDesEcheancesEnBase'

// « RETIRER » UNE ÉCHÉANCE SUR CE QUE L'ÉCRAN A LU, EN BASE — L'ÉCHÉANCE ET LE MOUVEMENT QUI LA PAIE (COURSES3-Q2 (A) et COURSES3-Q3
// (A), réponses du cabinet du 28/12/2026 ; la préparée n° 215 `retrait_d_une_echeance_de_cotisation`,
// supabase/schema/20261228215000_retrait_d_une_echeance_de_cotisation.sql, en production depuis le 29/12/2026, 352, collée).
//
// Hier, « Retirer » (l'onglet Cotisations) confirme l'échéance telle que la liste l'a lue (sa date, son appelé, le mouvement qui la
// paie), relit le seul mouvement qui la paie, puis appelle `supprimer_echeance_cotisation`, qui ne prend que son identifiant : une
// échéance qu'un autre compte a changée depuis la lecture (portée à 150 € par « Modifier », ou à la somme par une réunion) part sans
// un mot, alors que la confirmation nommait la lecture d'avant (établi le 28/12/2026 sur une copie de réplique à 340, à deux
// sessions : supabase/essais/retraitDUneEcheanceADeuxSessions.sql) ; et un rapprochement posé entre la relecture et le retrait est
// défait — le prélèvement revient « à traiter », son écriture retirée — alors que la confirmation disait « Aucun mouvement bancaire
// ne la paie » (établi le 29/12/2026 sur une copie à 346, sous la première forme de la préparée, le même essai, T4). La fonction prend
// le verrou partagé de la validation du dossier, puis le mouvement que l'écran a lu, puis l'échéance, du dossier nommé, et confronte
// l'échéance à sa version lue (`versionLueDeLEcheance`, les onze colonnes de la réunion) et le mouvement qui la paie à celui que
// l'écran a lu (`p_mouvement_lu`, nul quand aucun) : changée, partie, ou payée par un autre mouvement que le lu, rien ne se retire ;
// sinon le retrait d'hier, à l'identique (le mouvement qui la paie remis à traiter et son écriture retirée). Le paiement depuis le
// compte personnel se juge par la version lue (sa date est l'une des onze colonnes).
//
// LE DRAPEAU BAISSÉ, l'onglet fait comme hier, à l'octet. LEVÉ le 29/12/2026 — la n° 215 collée par le cabinet (352, sous
// 20261228215000), COURSES3Q2-migration (A) —, « Retirer »
// n'appelle plus que la fonction, sans relecture de l'onglet (la base juge sous ses verrous, comme pour la réunion de la 192) ; sur un
// refus, l'onglet relit la liste et dit la raison de la base (`refusDuRetraitDit`). Sur des paiements lus en partie, l'onglet n'a lu
// le mouvement d'aucune échéance : il ne retire rien, et le dit à la place du bouton (`retraitSuspenduSurDesPaiementsLusEnPartie`).
// « Réunir » d'hier (le drapeau de la 192 baissé) garde son appel d'hier : il retire l'autre échéance juste après avoir porté la
// gardée à la somme sur sa version lue, une seconde requête que la 192 remplace.
export const RETRAIT_D_UNE_ECHEANCE_EN_BASE_PREVU: boolean = true

/** La fonction de la préparée 215. */
export const FONCTION_DU_RETRAIT = 'retirer_echeance_de_cotisation'

/**
 * Les paramètres de `retirer_echeance_de_cotisation`, tels que l'onglet les envoie : le dossier, l'échéance, sa version lue, et le
 * mouvement du relevé que la liste a lu payant l'échéance — nul quand elle n'en a lu aucun, sur des paiements lus EN ENTIER seulement
 * (lus en partie, rien ne part : `retraitSuspenduSurDesPaiementsLusEnPartie`). Le mouvement lu est obligatoire : la fonction n'en a pas
 * de valeur par défaut, et un appel qui l'omettrait ne la trouverait pas.
 */
export function parametresDuRetrait(dossierId: string, c: CotisationDeclaree, mouvementLu: { id: string } | null) {
  return {
    p_dossier_id: dossierId,
    p_cotisation_id: c.id,
    p_lue: versionLueDeLEcheance(c),
    p_mouvement_lu: mouvementLu?.id ?? null,
  }
}

/** Le retrait retenu sur des paiements lus en partie, dit à la place du bouton (et au clic, en seconde ceinture), aux mots de la création. */
export function retraitSuspenduSurDesPaiementsLusEnPartie(motif: string): string {
  return `Retrait suspendu : les paiements des échéances n’ont pas pu être lus en entier (${motif}) ; rechargez la page.`
}

/** Le refus de la fonction, dit à l'écran : rien n'est retiré, et pourquoi (le message de la base, sa première lettre en minuscule). */
export function refusDuRetraitDit(message: string): string {
  const m = message.trim()
  return `Rien n’a été retiré : ${m.charAt(0).toLowerCase()}${m.slice(1)}`
}
