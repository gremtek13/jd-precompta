import { chargesMarquees, sansAccents, type AmendeEnCharge, type EntreesDesChargesMarquees } from './amendesEnCharge'
import { formatDate, formatMoney } from './format'

// UNE ASSURANCE-VIE CLASSÉE EN CHARGE (référentiel des règles, BNC-066 et FRA-048 ; docs/referentiel/comparaison-1-bnc.txt, la
// liste « À produire d'abord » épuisée pour ce qui se fait sans migration, 04/12/2026 : une ligne « à la main » de fréquence
// courante, le versement mensuel à un contrat d'assurance-vie prélevé sur le compte professionnel d'un praticien).
//
// LA RÈGLE. « Les primes afférentes à des contrats d'assurance-vie ne constituent pas des charges déductibles du bénéfice
// professionnel » (BOI-BNC-BASE-40-60-30, § 340, version en vigueur depuis le 12/09/2012, relue le 04/12/2026 ; le § 290 ne
// retient que les primes des contrats « ayant pour objet de couvrir des risques inhérents à la profession »). Le paragraphe ne
// porte aucune exception ; le référentiel (FRA-048, marqué « ? ») retient celle du contrat que le prêteur impose en garantie d'un
// emprunt professionnel, que la doctrine des BIC admet (BOI-BIC-CHG-40-20-20), et renvoie la garantie de la perte de revenu aux
// contrats de prévoyance de l'article 154 bis (BOI-BNC-BASE-40-60-30, § 350), qui se déduisent sous leurs plafonds (case BZ).
//
// CE QUE L'APPLICATION FAIT. En trésorerie, la 2035 se calcule depuis les catégories : un versement à une assurance-vie classé sous
// une catégorie de charge (classe 6 : « Primes d'assurances », ou les cotisations facultatives) se déduit, sans que rien ne le dise.
// Ce module ne change aucun calcul : il NOMME ce qui en porte la marque, pour que le cabinet le reclasse en virement personnel (au
// compte de l'exploitant). Une attention, jamais un préalable : un mot ne prouve rien, et le cabinet seul juge du contrat.
//
// LA MARQUE : « assurance vie » et ses abréviations de relevé (« assurance-vie », « assurances sur la vie », « ass vie », « assu
// vie », « assur. vie »), sans tenir compte de la casse ni des accents, dans le libellé du relevé d'un mouvement (jamais dit à
// l'écran), ou dans le tiers lu ou le nom du fichier d'une pièce (jamais dits non plus), ou dans le libellé d'un mouvement qui paie
// la pièce. Le nom d'un assureur (« … Vie ») ne la porte pas : seul le mot « assurance » ou son abréviation devant « vie ». Ce qui
// nomme aussi un contrat dont la prime peut se déduire ne se compte pas : la prévoyance, la retraite, un contrat « Madelin » ou un
// plan d'épargne retraite (l'article 154 bis), un prêt, un emprunt ou un crédit (la garantie d'un emprunt professionnel) ; il se
// dit à part, « à confirmer » (`assurancesVieAConfirmer` ; ASSVIE-Q1 (B), décision du cabinet du 07/12/2026).
//
// CE QUI EST NOMMÉ suit la règle des amendes (lib/amendesEnCharge.ts, `chargesMarquees`) : un mouvement affecté ou ventilé sous une
// catégorie de charge, une pièce validée qui compte sous l'une d'elles, ni immobilisée (l'appelant l'écarte) ; rien d'un exercice
// validé, rien en engagement, et rien sur des ventilations lues en partie (l'appelant tait le point).

/** « assurance(s) (sur la) vie » et ses abréviations, sur un texte sans accents ni casse. */
const MARQUES_D_ASSURANCE_VIE = /\bass(?:urances?|ur|u)?[\s.-]*(?:sur[\s-]+la[\s-]+)?vie\b/
/** Les mots d'un contrat dont la prime peut se déduire : écartés (ASSVIE-Q1). */
const MARQUES_ECARTEES = /\b(madelin|prevoyance|retraite|per|emprunts?|emprunteurs?|prets?|credits?)\b/

/** Un texte porte-t-il la marque d'une assurance-vie, sans celle d'un contrat dont la prime peut se déduire ? */
export function porteLaMarqueDUneAssuranceVie(texte: string | null | undefined): boolean {
  if (!texte) return false
  const t = sansAccents(texte)
  return MARQUES_D_ASSURANCE_VIE.test(t) && !MARQUES_ECARTEES.test(t)
}

/** Un texte porte-t-il la marque d'une assurance-vie ET celle d'un contrat dont la prime peut se déduire (ASSVIE-Q1 (B)) ? */
export function porteLaMarqueDUneAssuranceVieAConfirmer(texte: string | null | undefined): boolean {
  if (!texte) return false
  const t = sansAccents(texte)
  return MARQUES_D_ASSURANCE_VIE.test(t) && MARQUES_ECARTEES.test(t)
}

/** Les versements à une assurance-vie adossée à une prévoyance, une retraite ou un emprunt, classés en charge : à confirmer. */
export function assurancesVieAConfirmer(entrees: EntreesDesChargesMarquees): AmendeEnCharge[] {
  return chargesMarquees(entrees, porteLaMarqueDUneAssuranceVieAConfirmer)
}

/** Les versements probables à une assurance-vie classés en charge, triés par date (sans date en fin), puis par identifiant. */
export function assurancesVieEnCharge(entrees: EntreesDesChargesMarquees): AmendeEnCharge[] {
  return chargesMarquees(entrees, porteLaMarqueDUneAssuranceVie)
}

// ── Les mots de la Vue d'ensemble ──────────────────────────────────────────────────────────────────────────────────────

/** Le libellé du point, en gabarit (lib/pluriel.ts). */
export const LIBELLE_ASSURANCES_VIE_EN_CHARGE =
  'versement[s] probable[s] à une assurance-vie classé[s] en charge — une prime d’assurance-vie n’est pas déductible'

/** Combien de versements le détail nomme un à un. */
export const ASSURANCES_VIE_NOMMEES = 5

/** L'onglet où le geste commence : Banque dès qu'un mouvement est nommé, sinon les pièces. */
export function cibleDesAssurancesVie(versements: readonly AmendeEnCharge[]): 'banque' | 'pieces' {
  return versements.some((v) => v.sorte === 'mouvement') ? 'banque' : 'pieces'
}

/** La ligne sous le libellé : la règle, le geste, l'exception, et les premiers, sans libellé de banque, tiers ni nom de fichier. */
export function detailDesAssurancesVieEnCharge(versements: readonly AmendeEnCharge[]): string | undefined {
  if (versements.length === 0) return undefined
  const nommes = versements.slice(0, ASSURANCES_VIE_NOMMEES).map((v) => {
    const quoi = v.sorte === 'mouvement' ? 'le mouvement' : 'la pièce'
    const quand = v.date === null ? 'sans date' : `du ${formatDate(v.date)}`
    const combien = v.montant === null ? 'montant non lu' : formatMoney(v.montant)
    return `${quoi} ${quand} (${combien}, catégorie « ${v.categorie} »)`
  })
  const reste = versements.length - nommes.length
  return 'Les primes d’un contrat d’assurance-vie ne sont pas des charges déductibles (BOI-BNC-BASE-40-60-30, § 340) ; un versement '
    + 'payé du compte professionnel se classe en virement personnel, au compte de l’exploitant. Seul un contrat que le prêteur impose '
    + 'en garantie d’un emprunt professionnel peut se déduire, et un contrat de prévoyance ou de retraite « Madelin » suit '
    + 'l’article 154 bis. Vérifiez : '
    + `${nommes.join(' ; ')}${reste > 0 ? ` ; et ${reste} de plus` : ''}.`
}

// ── ASSVIE-Q1 (B) : l'assurance-vie adossée, dite à part ───────────────────────────────────────────────────────────────

/** Le libellé du point « à confirmer », en gabarit (lib/pluriel.ts). */
export const LIBELLE_ASSURANCES_VIE_A_CONFIRMER =
  'versement[s] à une assurance-vie adossée à une prévoyance, une retraite ou un emprunt, classé[s] en charge — à confirmer'

/** La ligne sous le libellé : pourquoi la prime peut se déduire, le geste, et les premiers, sans libellé, tiers ni fichier. */
export function detailDesAssurancesVieAConfirmer(versements: readonly AmendeEnCharge[]): string | undefined {
  if (versements.length === 0) return undefined
  const nommes = versements.slice(0, ASSURANCES_VIE_NOMMEES).map((v) => {
    const quoi = v.sorte === 'mouvement' ? 'le mouvement' : 'la pièce'
    const quand = v.date === null ? 'sans date' : `du ${formatDate(v.date)}`
    const combien = v.montant === null ? 'montant non lu' : formatMoney(v.montant)
    return `${quoi} ${quand} (${combien}, catégorie « ${v.categorie} »)`
  })
  const reste = versements.length - nommes.length
  return 'Le libellé nomme une assurance-vie et aussi une prévoyance, une retraite ou un emprunt : la prime peut se déduire si le '
    + 'contrat garantit un emprunt professionnel que le prêteur l’impose (BOI-BNC-BASE-40-60-30, § 340), ou s’il relève de '
    + 'l’article 154 bis du CGI ; sinon, elle se classe en virement personnel, au compte de l’exploitant. Confirmez le contrat : '
    + `${nommes.join(' ; ')}${reste > 0 ? ` ; et ${reste} de plus` : ''}.`
}
