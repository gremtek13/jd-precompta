import { formatMoney } from './format'
import type { ModeComptable } from './types'

// BNC-136 : LA DATE DU RELEVÉ BANCAIRE AU LIVRE-JOURNAL, ET LE SEUIL QUI LA PERMET (référentiel des règles, comparaison n° 1,
// « À produire d'abord », rang 06 : « le seuil de recettes n'est pas contrôlé »). L'application date chaque mouvement à la date du
// relevé (lib/rattachement.ts). Le CGI ne le permet qu'en dessous d'un seuil :
//
// CGI, art. 99, troisième alinéa (version en vigueur depuis le 21/02/2026, loi n° 2026-103 du 19/02/2026, art. 126, lue sur
// Légifrance le 04/12/2026) : « Par exception au premier alinéa, les exploitants individuels dont le montant annuel de recettes
// n'excède pas le seuil mentionné au 2° de l'article L. 162-4 du code des impositions sur les biens et services, au cours de
// l'année civile ou de l'année civile précédente, peuvent procéder, au cours de l'année, à l'enregistrement de leurs recettes et
// dépenses professionnelles sur le livre-journal en retenant la date de l'opération figurant sur le relevé qui leur est adressé
// par un établissement de crédit, sous réserve d'enregistrer toutes leurs recettes et dépenses de l'année au plus tard le dernier
// jour de celle-ci. »
//
// Le seuil (CIBS, art. L. 162-4, 2°, « autres prestations de services » du régime simplifié de déclaration) : BOI-BAREME-000036,
// version du 01/07/2026, § 10, lu sur le BOFiP le 04/12/2026 — 254 000 € pour 2023 à 2025, 286 000 € pour 2026 (la page ne donne
// pas de colonne au-delà de 2026 : une année absente de la table ne se juge pas, TOLREL-Q1). L'article L. 162-4 lui-même n'a pas
// été lu (sa page n'a pas été trouvée) : la valeur est celle du barème, qui le cite.
//
// CE QUI SE DIT, ET SEULEMENT CELA : « au cours de l'année civile OU de l'année civile précédente » se lit de deux façons (une des
// deux années sous le seuil suffit, ou les deux le doivent). Le module ne dit que le cas que les deux lectures tranchent de même :
// les recettes de l'année ET celles de l'année précédente au-delà du plus haut des deux seuils — la date du relevé ne vaudrait plus.
// Les recettes sont celles de l'alerte du chiffre d'affaires (`chiffreDAffairesDesSources` : encaissées, hors taxes pour un
// assujetti) ; un dépassement constaté sur ce qui est lu est certain (des recettes manquantes ne feraient que l'avancer), si bien
// qu'aucune couverture du relevé n'est exigée ; une lecture partielle, elle, ne se juge pas (la lecture rend muet). Rien en
// engagement : la date du relevé n'y est pas la règle de l'application. Une information de la Vue d'ensemble, à côté de l'avis du
// régime déclaratif spécial, dont elle partage la lecture : jamais un préalable, aucun geste, aucune branche client. CE MODULE EST PUR.

/** Le seuil de l'art. 99, al. 3 (CIBS, art. L. 162-4, 2°), en euros, par année civile. Une année absente : rien ne se dit. */
export const SEUILS_DE_LA_DATE_DU_RELEVE: Readonly<Record<number, number>> = {
  2023: 254_000, 2024: 254_000, 2025: 254_000,
  2026: 286_000,
}

export interface EntreesDeLaDateDuReleve {
  /** L'année en cours, à Paris. */
  annee: number
  mode: ModeComptable
  /** Le chiffre d'affaires d'une période, en centimes (`chiffreDAffairesDesSources`). */
  chiffreDAffaires: (debut: string, fin: string) => number
}

export type DateDuReleve =
  | { etat: 'muet' }
  | { etat: 'depassee'; annee: number; seuil: number; recettesN: number; recettesN1: number }

/** Le constat : les deux années au-delà du plus haut des deux seuils, ou rien. */
export function jugerLaDateDuReleve(e: EntreesDeLaDateDuReleve): DateDuReleve {
  const seuilN = SEUILS_DE_LA_DATE_DU_RELEVE[e.annee]
  const seuilN1 = SEUILS_DE_LA_DATE_DU_RELEVE[e.annee - 1]
  if (e.mode !== 'tresorerie' || seuilN === undefined || seuilN1 === undefined) return { etat: 'muet' }
  const seuil = Math.max(seuilN, seuilN1)
  const recettesN = e.chiffreDAffaires(`${e.annee}-01-01`, `${e.annee}-12-31`)
  const recettesN1 = e.chiffreDAffaires(`${e.annee - 1}-01-01`, `${e.annee - 1}-12-31`)
  if (recettesN <= seuil * 100 || recettesN1 <= seuil * 100) return { etat: 'muet' }
  return { etat: 'depassee', annee: e.annee, seuil, recettesN, recettesN1 }
}

export const NOM_DE_L_AVIS_DE_LA_DATE_DU_RELEVE = 'Date du relevé au livre-journal'

/** La phrase de l'avis : un conditionnel, ce que l'application fait, jamais un conseil. */
export function phraseDeLaDateDuReleve(d: Extract<DateDuReleve, { etat: 'depassee' }>): string {
  return `Recettes hors taxes encaissées : ${formatMoney(d.recettesN1 / 100)} en ${d.annee - 1}, ${formatMoney(d.recettesN / 100)} `
    + `en ${d.annee} à ce jour, au-delà de ${formatMoney(d.seuil)} les deux années. L’enregistrement à la date du relevé bancaire `
    + `(CGI, art. 99) ne vaudrait plus pour ${d.annee} : chaque recette et chaque dépense se daterait au jour où elle est encaissée `
    + 'ou payée (un chèque à sa remise, par exemple). L’application date chaque mouvement au relevé ; un écart de date se reprend '
    + 'à la main. À vérifier avec le client.'
}
