import { formatDate, formatMoney } from './format'
import { moisDeLaPeriode, type MouvementDuReleve } from './hausseDuChiffreDAffaires'
import type { LectureDesParametres } from './parametresDesCotisations'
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
//
// L'ANNÉE DU DÉBUT D'ACTIVITÉ (comparaison n° 1, rang 14, ce qui restait de BNC-138 ; BOI-BNC-DECLA-20-10, version du 19/08/2026,
// § 132 à § 135, lu sur le BOFiP le 04/12/2026) : les recettes de l'année de création s'ajustent « au prorata du temps
// d'exploitation », « en fonction du nombre de jours d'activité par rapport à 365 » (§ 132 ; § 135 : un début le 1er août, 153 jours,
// 50 000 x 365 / 153 = 119 280 € en base annuelle), et l'ajustement ne vaut que pour les années suivantes, dont l'année de création
// est la référence (§ 135). Une année de référence entièrement avant le début n'a pas d'activité : son seuil n'est « par définition
// pas dépassé » (§ 134), d'où le micro-BNC de plein droit l'année de création et la suivante. Le début est celui de l'onglet
// Cotisations (`debuts_d_activite`, lu par lib/parametresDesCotisationsLecture.ts) ; les mois d'avant lui n'ont pas à être couverts
// par un relevé. Non saisi ou illisible, rien ne s'ajuste, comme hier, et la phrase le dit ; une activité saisonnière ou
// intermittente, que l'application ne connaît pas, ne s'ajuste pas (§ 138) : la phrase le dit. L'excès se juge en centimes exacts
// (`recettes x 365 > seuil x 100 x jours`) ; les recettes annualisées se disent à l'euro inférieur.
//
// LES DÉBOURS ET LES RÉTROCESSIONS RETRANCHÉS (MIC-015, 04/12/2026 ; BOI-BNC-DECLA-20-10, version du 19/08/2026, § 80, relu le
// 04/12/2026) : les débours payés pour le compte des clients et les honoraires rétrocédés à des confrères sont exclus des recettes
// qui se comparent au seuil (l'exemple du § 80 : 75 000 € dont 10 000 € rétrocédés, 65 000 € de recettes). Ils se retranchent du
// chiffre d'affaires de chaque année de référence, comptés comme la 2035 les porte en AB et AC (lib/deboursEtRetrocessions.ts),
// AVANT l'ajustement de l'année du début ; la phrase dit ce qui a été retranché. Ils étaient comptés au brut : un titulaire qui
// rétrocède à ses remplaçants pouvait se voir dire hors du régime à tort.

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
  /** Les débours et les honoraires rétrocédés d'une période, en centimes (`deboursEtRetrocessionsDesSources`). OBLIGATOIRE. */
  retranchements: (debut: string, fin: string) => number
  /** Un mois couvert jusqu'à sa fin par un relevé contrôlé (`moisRecusDuReleve`). */
  moisRecu: (mois: string) => boolean
  releve: readonly MouvementDuReleve[]
  /** Le début d'activité de l'onglet Cotisations : lu (une date, ou `null` s'il n'est pas saisi), ou illisible. OBLIGATOIRE. */
  debutActivite: DebutDeLActivite
}

export type DebutDeLActivite = { etat: 'lu'; date: string | null } | { etat: 'illisible' }

/** Le début d'activité tel que le régime le reçoit : lu pour CE dossier, sinon illisible. */
export function debutDeLActiviteLu(dossierId: string, parametres: LectureDesParametres): DebutDeLActivite {
  if (parametres.dossierId !== dossierId || parametres.etat !== 'lus') return { etat: 'illisible' }
  return { etat: 'lu', date: parametres.debutActivite }
}

/** Ce qu'une année de référence a été pour le jugement : entière, ajustée au début d'activité, ou sans activité. */
export type AnneeDeReference =
  // `recettes` : le chiffre d'affaires moins `retranches`, les débours et les rétrocessions de l'année (MIC-015), en centimes.
  | { nature: 'entiere'; annee: number; recettes: number; retranches: number }
  | { nature: 'ajustee'; annee: number; recettes: number; retranches: number; debut: string; jours: number }
  | { nature: 'sans_activite'; annee: number }

export type RegimeSpecialBnc =
  | { etat: 'muet' }
  | {
    etat: 'juge'; annee: number; seuil: number; recettesN1: number; recettesN2: number
    /** Les deux années de référence, N-1 puis N-2, telles que jugées. */
    references: readonly [AnneeDeReference, AnneeDeReference]
    /** Le début d'activité n'a pas pu servir : non saisi, ou illisible. */
    debutInconnu: boolean
    /** `micro` : N-1 sous le seuil ; `micro_apres_depassement` : N-1 au-dessus, N-2 sous ; `hors` : les deux au-dessus. */
    verdict: 'micro' | 'micro_apres_depassement' | 'hors'
  }

const UN_JOUR_MS = 86_400_000

/** Les jours d'activité de l'année du début, ce jour compris (153 pour un début le 1er août, § 135) ; au plus 365. */
export function joursDActivite(debut: string): number {
  const [a, m, j] = debut.split('-').map(Number)
  return Math.min(365, Math.round((Date.UTC(a, 11, 31) - Date.UTC(a, m - 1, j)) / UN_JOUR_MS) + 1)
}

// Une période lisible : chaque mois couvert jusqu'à sa fin par un relevé contrôlé, aucun crédit encore à traiter.
function periodeLisible(e: EntreesDuRegimeSpecial, debut: string, fin: string): boolean {
  if (!moisDeLaPeriode(debut, fin).every(e.moisRecu)) return false
  const aTraiter: StatutLigneBancaire = 'non_rapprochee'
  return !e.releve.some((l) => l.montant > 0 && l.statut === aTraiter && l.date >= debut && l.date <= fin)
}

// Une année de référence, ou `null` si elle ne se lit pas. Le début ne sert que lu et daté.
function referenceDe(e: EntreesDuRegimeSpecial, annee: number): AnneeDeReference | null {
  const debutAnnee = `${annee}-01-01`
  const fin = `${annee}-12-31`
  const debut = e.debutActivite.etat === 'lu' ? e.debutActivite.date : null
  if (debut !== null && debut > fin) return { nature: 'sans_activite', annee }
  if (debut !== null && debut > debutAnnee) {
    // Les mois d'avant le début n'ont pas d'activité : seuls le mois du début et les suivants doivent être couverts.
    if (!periodeLisible(e, `${debut.slice(0, 7)}-01`, fin)) return null
    const retranches = e.retranchements(debutAnnee, fin)
    return { nature: 'ajustee', annee, recettes: e.chiffreDAffaires(debutAnnee, fin) - retranches, retranches, debut, jours: joursDActivite(debut) }
  }
  if (!periodeLisible(e, debutAnnee, fin)) return null
  const retranches = e.retranchements(debutAnnee, fin)
  return { nature: 'entiere', annee, recettes: e.chiffreDAffaires(debutAnnee, fin) - retranches, retranches }
}

// Le seuil dépassé, en centimes exacts ; une année sans activité ne le dépasse jamais (§ 134).
function depasse(r: AnneeDeReference, seuil: number): boolean {
  if (r.nature === 'sans_activite') return false
  if (r.nature === 'ajustee') return r.recettes * 365 > seuil * 100 * r.jours
  return r.recettes > seuil * 100
}

const recettesDe = (r: AnneeDeReference) => (r.nature === 'sans_activite' ? 0 : r.recettes)

/** Le régime que les recettes de N-1 et N-2 désignent pour l'année N, ou rien. */
export function jugerLeRegimeSpecial(e: EntreesDuRegimeSpecial): RegimeSpecialBnc {
  const seuil = SEUILS_DU_REGIME_SPECIAL_BNC[e.annee]
  if (e.mode !== 'tresorerie' || seuil === undefined) return { etat: 'muet' }
  // Une activité qui commence après l'année jugée : rien à dire.
  if (e.debutActivite.etat === 'lu' && e.debutActivite.date !== null && e.debutActivite.date > `${e.annee}-12-31`) return { etat: 'muet' }
  const n1 = referenceDe(e, e.annee - 1)
  const n2 = referenceDe(e, e.annee - 2)
  if (n1 === null || n2 === null) return { etat: 'muet' }
  const verdict = !depasse(n1, seuil) ? 'micro' : !depasse(n2, seuil) ? 'micro_apres_depassement' : 'hors'
  return {
    etat: 'juge', annee: e.annee, seuil, recettesN1: recettesDe(n1), recettesN2: recettesDe(n2), verdict,
    references: [n1, n2], debutInconnu: e.debutActivite.etat === 'illisible' || e.debutActivite.date === null,
  }
}

// ── Les mots ────────────────────────────────────────────────────────────────────────────────────────────────────────

export const NOM_DE_L_AVIS_DU_REGIME_SPECIAL = 'Régime déclaratif spécial (micro-BNC)'

// Ce qu'une année de référence a encaissé, dit pour la phrase.
function recettesDites(r: AnneeDeReference): string {
  if (r.nature === 'sans_activite') return `aucune activité en ${r.annee}`
  if (r.nature === 'entiere') return `${formatMoney(r.recettes / 100)} en ${r.annee}`
  const annualisees = Math.floor((r.recettes * 365) / r.jours / 100)
  return `${formatMoney(r.recettes / 100)} en ${r.annee} (activité depuis le ${formatDate(r.debut)}, ${r.jours} jours : `
    + `${formatMoney(annualisees)} sur 365 jours)`
}

/** La phrase de l'avis : des mots neutres, un conditionnel, jamais un conseil. */
export function phraseDuRegimeSpecial(r: Extract<RegimeSpecialBnc, { etat: 'juge' }>): string {
  const n1 = r.annee - 1
  const n2 = r.annee - 2
  const [refN1, refN2] = r.references
  const retranches = r.references.filter((x) => x.nature !== 'sans_activite' && x.retranches !== 0)
    .map((x) => x.nature === 'sans_activite' ? '' : `${formatMoney(x.retranches / 100)} en ${x.annee}`)
  const recettes = `Recettes hors taxes encaissées : ${recettesDites(refN2)}, ${recettesDites(refN1)}`
    + (retranches.length === 0 ? '' : `, débours et honoraires rétrocédés retranchés (${retranches.join(', ')})`)
    + ` ; seuil du régime déclaratif spécial pour ${r.annee} : ${formatMoney(r.seuil)}.`
  const ajustee = r.references.some((x) => x.nature === 'ajustee')
  const reserves = (r.debutInconnu
    ? ' Début d’activité non saisi dans Cotisations : aucune année n’est ajustée au temps d’activité.'
    : ajustee ? ' L’année du début est ramenée à 365 jours, sauf activité saisonnière ou intermittente.' : '')
  if (r.verdict === 'hors') {
    return `${recettes} Les deux années dépassent le seuil : pour ${r.annee}, le dossier relèverait de la déclaration contrôlée de `
      + `plein droit.${reserves} À vérifier avec le client.`
  }
  const suite = r.verdict === 'micro_apres_depassement'
    ? `${n1} dépasse le seuil, pas ${n2} : pour ${r.annee}, le dossier relèverait encore du micro-BNC ; un second dépassement en `
      + `${r.annee} le ferait sortir du régime en ${r.annee + 1}.`
    : `Pour ${r.annee}, le dossier relèverait du micro-BNC.`
  return `${recettes} ${suite} Sauf option pour la déclaration contrôlée ou profession exclue.${reserves} À vérifier avec le client.`
}
