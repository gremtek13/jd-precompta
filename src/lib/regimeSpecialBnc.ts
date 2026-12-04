import { formatMoney } from './format'
import { moisDeLaPeriode, type MouvementDuReleve } from './hausseDuChiffreDAffaires'
import type { ModeComptable, StatutLigneBancaire } from './types'

// BNC-138 : LE SEUIL DU RÉGIME DÉCLARATIF SPÉCIAL (MICRO-BNC) (référentiel des règles, comparaison n° 1, « À produire d'abord »,
// rang 14). CGI, art. 102 ter : le régime déclaratif spécial s'applique de plein droit aux revenus de l'année N quand les recettes
// hors taxes de N-1 n'excèdent pas le seuil, ou, si elles l'excèdent, quand celles de N-2 ne l'excèdent pas ; il cesse en N quand
// N-1 et N-2 l'excèdent toutes deux. Le titulaire peut opter pour la déclaration contrôlée (art. 102 ter, VI), et certaines
// professions en sont exclues : l'application ne le sait pas, et ne dit donc jamais qu'un conditionnel, « à vérifier avec le client ».
//
// UNE INFORMATION DE LA VUE D'ENSEMBLE, HORS DES ANOMALIES ET DE LA VALIDATION, AUCUNE BRANCHE CLIENT. Les recettes de N-1 et de
// N-2 sont celles de l'alerte du chiffre d'affaires (`chiffreDAffairesDesSources`, lib/hausseDuChiffreDAffaires.ts : les recettes
// encaissées comptées comme l'onglet Estimation, hors taxes pour un assujetti). MUETTE sur une lecture partielle, sur une année dont
// un mois n'est pas couvert par un relevé contrôlé (`moisRecusDuReleve`, la règle de « Mon année ») ou porte un crédit encore à
// traiter, sur un dossier en engagement (un BIC ou une société), et sur un millésime sans seuil dans la table : jamais 0.

/**
 * Le seuil du régime déclaratif spécial, en euros, par année du RÉGIME jugé (le seuil s'applique « pour la détermination du régime
 * d'imposition » de l'année ; les recettes de N-1 et N-2 s'y comparent).
 * - 2023 à 2025 : 77 700 € (CGI, art. 102 ter, I, seuil actualisé tous les trois ans, art. 50-0, 1 ; BOI-BAREME-000044, III, § 50) ;
 * - 2026 à 2028 : 83 600 € (service-public.gouv.fr, fiche F32105, relue le 04/12/2026 : « le régime micro-BNC s'applique en 2026 si
 *   le CA HT généré en 2025 ou en 2024 n'a pas dépassé 83 600 € » ; BOI-BAREME-000044, III, § 50).
 * Un millésime absent : rien ne se dit.
 */
export const SEUILS_DU_REGIME_SPECIAL_BNC: Readonly<Record<number, number>> = {
  2023: 77_700, 2024: 77_700, 2025: 77_700,
  2026: 83_600, 2027: 83_600, 2028: 83_600,
}

export interface EntreesDuRegimeSpecial {
  /** L'année du régime jugé (l'année civile en cours, à Paris). */
  annee: number
  mode: ModeComptable
  /** Le chiffre d'affaires d'une période, en centimes (`chiffreDAffairesDesSources`). */
  chiffreDAffaires: (debut: string, fin: string) => number
  /** Un mois couvert jusqu'à sa fin par un relevé contrôlé (`moisRecusDuReleve`). */
  moisRecu: (mois: string) => boolean
  releve: readonly MouvementDuReleve[]
}

export type RegimeSpecialBnc =
  | { etat: 'muet' }
  | {
    etat: 'juge'; annee: number; seuil: number; recettesN1: number; recettesN2: number
    /** `micro` : N-1 sous le seuil ; `micro_apres_depassement` : N-1 au-dessus, N-2 sous ; `hors` : les deux au-dessus. */
    verdict: 'micro' | 'micro_apres_depassement' | 'hors'
  }

function anneeLisible(e: EntreesDuRegimeSpecial, annee: number): boolean {
  const debut = `${annee}-01-01`
  const fin = `${annee}-12-31`
  if (!moisDeLaPeriode(debut, fin).every(e.moisRecu)) return false
  const aTraiter: StatutLigneBancaire = 'non_rapprochee'
  return !e.releve.some((l) => l.montant > 0 && l.statut === aTraiter && l.date >= debut && l.date <= fin)
}

/** Le régime que les recettes de N-1 et N-2 désignent pour l'année N, ou rien. */
export function jugerLeRegimeSpecial(e: EntreesDuRegimeSpecial): RegimeSpecialBnc {
  const seuil = SEUILS_DU_REGIME_SPECIAL_BNC[e.annee]
  if (e.mode !== 'tresorerie' || seuil === undefined) return { etat: 'muet' }
  const n1 = e.annee - 1
  const n2 = e.annee - 2
  if (!anneeLisible(e, n1) || !anneeLisible(e, n2)) return { etat: 'muet' }
  const recettesN1 = e.chiffreDAffaires(`${n1}-01-01`, `${n1}-12-31`)
  const recettesN2 = e.chiffreDAffaires(`${n2}-01-01`, `${n2}-12-31`)
  const plafond = seuil * 100
  const verdict = recettesN1 <= plafond ? 'micro' : recettesN2 <= plafond ? 'micro_apres_depassement' : 'hors'
  return { etat: 'juge', annee: e.annee, seuil, recettesN1, recettesN2, verdict }
}

// ── Les mots ────────────────────────────────────────────────────────────────────────────────────────────────────────

export const NOM_DE_L_AVIS_DU_REGIME_SPECIAL = 'Régime déclaratif spécial (micro-BNC)'

/** La phrase de l'avis : des mots neutres, un conditionnel, jamais un conseil. */
export function phraseDuRegimeSpecial(r: Extract<RegimeSpecialBnc, { etat: 'juge' }>): string {
  const n1 = r.annee - 1
  const n2 = r.annee - 2
  const recettes = `Recettes hors taxes encaissées : ${formatMoney(r.recettesN2 / 100)} en ${n2}, ${formatMoney(r.recettesN1 / 100)} en ${n1} ; `
    + `seuil du régime déclaratif spécial pour ${r.annee} : ${formatMoney(r.seuil)}.`
  if (r.verdict === 'hors') {
    return `${recettes} Les deux années dépassent le seuil : pour ${r.annee}, le dossier relèverait de la déclaration contrôlée de `
      + 'plein droit. À vérifier avec le client.'
  }
  const suite = r.verdict === 'micro_apres_depassement'
    ? `${n1} dépasse le seuil, pas ${n2} : pour ${r.annee}, le dossier relèverait encore du micro-BNC ; un second dépassement en `
      + `${r.annee} le ferait sortir du régime en ${r.annee + 1}.`
    : `Pour ${r.annee}, le dossier relèverait du micro-BNC.`
  return `${recettes} ${suite} Sauf option pour la déclaration contrôlée ou profession exclue. À vérifier avec le client.`
}
