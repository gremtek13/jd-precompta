import { chargesMarquees, sansAccents, type AmendeEnCharge, type EntreesDesChargesMarquees } from './amendesEnCharge'
import { caseDuPoste } from './cases2035'
import { formatDate, formatMoney } from './format'

// UN IMPÔT PERSONNEL CLASSÉ EN CHARGE (référentiel des règles, NOT-084 ; docs/referentiel/comparaison-8-bnc-complement.txt, « À
// produire d'abord », le premier rang qui se ferme sans migration, 04/12/2026 : l'acompte mensuel du prélèvement à la source sur
// les BNC, que l'administration prélève très souvent sur le compte professionnel du praticien).
//
// LA RÈGLE. « Sont déductibles du revenu imposable à condition d'avoir été acquittés au cours de l'année d'imposition [...] les
// impôts et taxes qui constituent une charge de la profession » (BOI-BNC-BASE-40-60-20, « BNC - Base d'imposition - Dépenses -
// Frais généraux - Impôts et taxes », version en vigueur depuis le 01/04/2015, § 1) ; « les impôts personnels, tels que l'impôt sur
// le revenu, la taxe d'habitation [...] ne peuvent pas figurer parmi les charges déductibles du bénéfice » (même page, § 10). Les
// deux paragraphes relus le 04/12/2026 sur bofip.impots.gouv.fr, par un résumé de la page qui en cite ces phrases ; le reste de la
// page non relu. La notice 2035-NOT-SD 2026, renvoi (8) de la ligne 13 (BS), le redit (NOT-084).
//
// CE QUE L'APPLICATION FAIT. En trésorerie, la 2035 se calcule depuis les catégories : un prélèvement de l'impôt sur le revenu
// classé sous une catégorie de charge (« Autres impôts », BS, le plus souvent) se déduit, sans que rien ne le dise. Ce module ne
// change aucun calcul : il NOMME ce qui en porte la marque, pour que le cabinet le reclasse en virement personnel (au compte de
// l'exploitant). Une attention, jamais un préalable : un mot ne prouve rien, et le cabinet seul en juge.
//
// LA MARQUE : « impôt sur le revenu » et ses formes de relevé (« impot revenu », « impôts sur les revenus »), « prélèvement à la
// source », « taxe d'habitation », sans tenir compte de la casse ni des accents, dans le libellé du relevé d'un mouvement (jamais
// dit à l'écran), le tiers lu ou le nom du fichier d'une pièce (jamais dits non plus), ou le libellé d'un mouvement qui paie la
// pièce. Jamais « DGFIP » seul : la CFE (JY), la TVA ou une taxe foncière de locaux professionnels (BS) partent du même créancier
// et se déduisent. Ce qui nomme aussi les SALAIRES ne se compte pas : l'employeur reverse au Trésor l'impôt retenu sur la paie de
// ses salariés, et ce versement suit les salaires (ligne 9) ; pour la même raison, rien de ce qui est classé sous les postes des
// salaires ou de leurs charges sociales (lignes 9 et 10) n'est nommé.
//
// CE QUI EST NOMMÉ suit la règle des amendes (lib/amendesEnCharge.ts, `chargesMarquees`) : un mouvement affecté ou ventilé sous une
// catégorie de charge, une pièce validée qui compte sous l'une d'elles, ni immobilisée (l'appelant l'écarte) ; rien d'un exercice
// validé, rien en engagement, et rien sur des ventilations lues en partie (l'appelant tait le point).

/** Les marques d'un impôt personnel, sur un texte sans accents ni casse ; le tiret lu comme un blanc (un nom de fichier). */
const MARQUES_D_IMPOT_PERSONNEL =
  /\bimpots?[\s-]+(?:sur[\s-]+(?:le|les)[\s-]+)?revenus?\b|\bprelevements?[\s-]+a[\s-]+la[\s-]+source\b|\btaxes?[\s-]+(?:d(?:['’]\s*|[\s-]+))?habitation\b/
/** Les mots de l'impôt retenu sur la paie des salariés, reversé par l'employeur : écartés. */
const MARQUES_ECARTEES = /\b(salaires?|salaries?|dsn|paie)\b/

/** Les cases de la 2035 sous lesquelles le reversement de l'impôt retenu sur les salaires se range (lignes 9 et 10) : rien de ce
 *  qu'une catégorie y range n'est nommé. Le poste se juge à sa CASE, jamais à son libellé : « Salaires », que le rattachement
 *  range aussi en BB et que la base admet, s'écartait sinon (attentions-charges#1). */
export const CASES_DES_SALAIRES: readonly string[] = ['BB', 'BC']

/** Une catégorie rangée sous les salaires ou leurs charges sociales ? */
function sousLesSalaires(poste: string | null | undefined): boolean {
  const code = poste ? caseDuPoste(poste)?.code : undefined
  return code !== undefined && CASES_DES_SALAIRES.includes(code)
}

/** Un texte porte-t-il la marque d'un impôt personnel, sans celle des salaires ? */
export function porteLaMarqueDUnImpotPersonnel(texte: string | null | undefined): boolean {
  if (!texte) return false
  const t = sansAccents(texte)
  return MARQUES_D_IMPOT_PERSONNEL.test(t) && !MARQUES_ECARTEES.test(t)
}

/** Les impôts personnels probables classés en charge, triés par date (sans date en fin), puis par identifiant. */
export function impotsPersonnelsEnCharge(entrees: EntreesDesChargesMarquees): AmendeEnCharge[] {
  const categories = entrees.categories.filter((c) => !sousLesSalaires(c.poste_2035))
  return chargesMarquees({ ...entrees, categories }, porteLaMarqueDUnImpotPersonnel)
}

// ── Les mots de la Vue d'ensemble ──────────────────────────────────────────────────────────────────────────────────────

/** Le libellé du point, en gabarit (lib/pluriel.ts). */
export const LIBELLE_IMPOTS_PERSONNELS_EN_CHARGE =
  'impôt[s] personnel[s] probable[s] classé[s] en charge — l’impôt sur le revenu n’est pas déductible'

/** Combien de prélèvements le détail nomme un à un. */
export const IMPOTS_PERSONNELS_NOMMES = 5

/** L'onglet où le geste commence : Banque dès qu'un mouvement est nommé, sinon les pièces. */
export function cibleDesImpotsPersonnels(impots: readonly AmendeEnCharge[]): 'banque' | 'pieces' {
  return impots.some((i) => i.sorte === 'mouvement') ? 'banque' : 'pieces'
}

/** La ligne sous le libellé : la règle, le geste, l'exception, et les premiers, sans libellé de banque, tiers ni nom de fichier. */
export function detailDesImpotsPersonnelsEnCharge(impots: readonly AmendeEnCharge[]): string | undefined {
  if (impots.length === 0) return undefined
  const nommes = impots.slice(0, IMPOTS_PERSONNELS_NOMMES).map((i) => {
    const quoi = i.sorte === 'mouvement' ? 'le mouvement' : 'la pièce'
    const quand = i.date === null ? 'sans date' : `du ${formatDate(i.date)}`
    const combien = i.montant === null ? 'montant non lu' : formatMoney(i.montant)
    return `${quoi} ${quand} (${combien}, catégorie « ${i.categorie} »)`
  })
  const reste = impots.length - nommes.length
  return 'Les impôts personnels, tels que l’impôt sur le revenu (son prélèvement à la source compris) et la taxe d’habitation, ne '
    + 'sont pas des charges déductibles (BOI-BNC-BASE-40-60-20, § 10) ; payés du compte professionnel, ils se classent en virement '
    + 'personnel, au compte de l’exploitant. L’impôt retenu sur la paie d’un salarié et reversé par l’employeur suit les salaires. '
    + `Vérifiez : ${nommes.join(' ; ')}${reste > 0 ? ` ; et ${reste} de plus` : ''}.`
}
