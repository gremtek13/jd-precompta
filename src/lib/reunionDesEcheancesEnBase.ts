import type { CotisationDeclaree } from './types'
import { changeeDepuisSaLecture, type ValeursDeLEcheance } from './gestesDesEcheances'

// « RÉUNIR » D'UN SEUL TENANT, EN BASE (COURSES3-Q1 (A), réponse du cabinet du 27/12/2026 ; la préparée n° 192
// `reunion_des_echeances_de_cotisation`, supabase/schema/20261228192000_reunion_des_echeances_de_cotisation.sql, en production depuis le 29/12/2026, 350, collée).
//
// Hier, « Réunir » (l'onglet Cotisations) écrit en deux requêtes du navigateur : la gardée portée à la somme sur sa version lue, puis
// l'autre retirée par `supprimer_echeance_cotisation`, qui ne prend aucune version. Rien n'attend : deux réunions simultanées qui
// partagent une échéance laissent 100 € pour 150 sans rien dire, ou 200 € pour 150 dits « inachevée »
// (supabase/essais/coursesADeuxSessionsEtendues.sql, C1 et C2). La fonction de la préparée fait les deux d'un seul tenant : le verrou
// partagé de la validation, puis les deux échéances dans l'ordre de leurs identifiants ; chacune relue sous son verrou et confrontée
// à ce que l'écran a lu (`versionLueDeLEcheance`) ; les refus de l'écran (`refusDeLaReunion`), dans son ordre et sous ses mots ; la
// somme que l'écran a nommée (`valeursReunies`) confrontée à celle qu'elle recompose ; puis la gardée écrite et l'autre retirée.
// Plus de réunion « inachevée » : tout est fait, ou rien.
//
// LE DRAPEAU BAISSÉ, l'onglet fait comme hier, à l'octet. LEVÉ le 29/12/2026 — la n° 192 collée par le cabinet (350, sous
// 20261228192000 : supabase/schema/20261228192000_reunion_des_echeances_de_cotisation.sql), COURSES3-migration (A) —, « Réunir »
// n'appelle plus que la fonction ; une réponse perdue se tranche par la relecture des deux échéances (`issueDeLaReunionCoupee`).
export const REUNION_DES_ECHEANCES_EN_BASE_PREVUE: boolean = true

/** La fonction de la préparée 192. */
export const FONCTION_DE_LA_REUNION = 'reunir_echeances_de_cotisation'

/** Les colonnes d'une version lue, que la fonction exige toutes (`c_lues`) : une colonne absente se refuse, jamais lue nulle. */
export const COLONNES_DE_LA_VERSION_LUE = [
  'echeance', 'montant_appele', 'montant_verse', 'montant_csg_crds', 'previsionnel', 'paiement_personnel_le', 'organisme',
  'annee_payee', 'nature', 'part_regularisation', 'montant_autres_impots',
] as const satisfies readonly (keyof CotisationDeclaree)[]

/** Les colonnes de la réunie (`c_reunie`) : celles qu'écrit la réunion. */
export const COLONNES_DE_LA_REUNIE = [
  'echeance', 'montant_appele', 'montant_verse', 'montant_csg_crds', 'previsionnel', 'organisme', 'annee_payee', 'nature',
  'part_regularisation', 'montant_autres_impots',
] as const satisfies readonly (keyof ValeursDeLEcheance)[]

type Objet = Record<string, string | number | boolean | null>

// Ce qu'une ligne porte, colonne par colonne : une colonne que la lecture ne portait pas (absente, ou `undefined`) reste absente.
function colonnesPortees(ligne: Partial<Record<string, unknown>>, colonnes: readonly string[]): Objet {
  const objet: Objet = {}
  for (const colonne of colonnes) {
    if (!(colonne in ligne) || ligne[colonne] === undefined) continue
    const valeur = ligne[colonne]
    objet[colonne] = typeof valeur === 'string' || typeof valeur === 'number' || typeof valeur === 'boolean' ? valeur : null
  }
  return objet
}

/** L'échéance telle que l'écran l'a lue : ses onze colonnes (une colonne que la lecture ne portait pas reste absente). */
export function versionLueDeLEcheance(c: CotisationDeclaree): Objet {
  return colonnesPortees(c as unknown as Partial<Record<string, unknown>>, COLONNES_DE_LA_VERSION_LUE)
}

/** La somme que la confirmation a nommée, telle que la fonction la confronte. */
export function reunieNommee(v: ValeursDeLEcheance): Objet {
  return colonnesPortees(v as unknown as Partial<Record<string, unknown>>, COLONNES_DE_LA_REUNIE)
}

/** Les paramètres de `reunir_echeances_de_cotisation`, tels que l'onglet les envoie. */
export function parametresDeLaReunion(
  dossierId: string, gardee: CotisationDeclaree, retiree: CotisationDeclaree, reunie: ValeursDeLEcheance,
) {
  return {
    p_dossier_id: dossierId,
    p_gardee_id: gardee.id,
    p_retiree_id: retiree.id,
    p_gardee_lue: versionLueDeLEcheance(gardee),
    p_retiree_lue: versionLueDeLEcheance(retiree),
    p_reunie: reunieNommee(reunie),
  }
}

/** Une échéance relue après une réponse perdue : la ligne, nulle si elle est partie, ou « illisible » si la relecture a échoué. */
export type EcheanceRelueApresLaCoupure = CotisationDeclaree | null | 'illisible'

/**
 * CE QU'UNE RÉPONSE PERDUE A LAISSÉ, lu sur les deux échéances relues : la fonction est tout ou rien, la relecture tranche — la gardée
 * à la somme et l'autre partie, la réunion est faite ; les deux telles qu'elles étaient lues, rien n'est fait ; autrement (une
 * relecture ratée, une autre session passée entre-temps), l'issue reste incertaine, et l'écran le dit sans proposer de recommencer.
 */
export function issueDeLaReunionCoupee(
  gardee: CotisationDeclaree, retiree: CotisationDeclaree, reunie: ValeursDeLEcheance,
  gardeeRelue: EcheanceRelueApresLaCoupure, retireeRelue: EcheanceRelueApresLaCoupure,
): 'faite' | 'rien' | 'incertaine' {
  if (gardeeRelue === 'illisible' || retireeRelue === 'illisible' || gardeeRelue === null) return 'incertaine'
  if (retireeRelue === null) return changeeDepuisSaLecture({ ...gardee, ...reunie }, gardeeRelue) ? 'incertaine' : 'faite'
  return !changeeDepuisSaLecture(gardee, gardeeRelue) && !changeeDepuisSaLecture(retiree, retireeRelue) ? 'rien' : 'incertaine'
}

/** Le refus de la fonction, dit à l'écran : rien n'est réuni, et pourquoi (le message de la base, sa première lettre en minuscule). */
export function refusDeLaReunionDit(message: string): string {
  const m = message.trim()
  return `Rien n’a été réuni : ${m.charAt(0).toLowerCase()}${m.slice(1)}`
}
