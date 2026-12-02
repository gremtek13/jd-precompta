import { formatMoney } from './format'
import { PLAFONDS_SECURITE_SOCIALE } from './voletSocialPamc'

// LE PLAFOND DES COTISATIONS FACULTATIVES (MADELIN-Q2 (A), 02/12/2026). Les cotisations facultatives de retraite, de prévoyance et
// de perte d'emploi d'un travailleur non salarié (cases BZ, « dont cotisations facultatives Madelin », et BU, « dont facultatives
// aux nouveaux plans d'épargne retraite », de la ligne 25 de la 2035-A) ne se déduisent que sous les plafonds de l'article 154 bis,
// II du code général des impôts (Légifrance, LEGIARTI000047288764, version en vigueur au 02/12/2026) :
//   - 1° la retraite : 10 % du bénéfice imposable retenu dans la limite de huit fois le plafond annuel de la sécurité sociale
//     (PASS), plus 15 % de la fraction de ce bénéfice comprise entre une et huit fois le PASS ; au moins 10 % du PASS ;
//   - 2° la prévoyance : 3,75 % du bénéfice imposable plus 7 % du PASS, sans dépasser 3 % de huit fois le PASS ;
//   - 3° la perte d'emploi subie : 1,875 % du bénéfice imposable retenu dans la limite de huit fois le PASS, ou 2,5 % du PASS.
// L'application ne sait pas ranger BZ entre ces trois natures : elle compare BZ + BU à la SOMME des trois plafonds, la lecture la
// plus large — au-delà, une part n'est certainement pas déductible ; en deçà, rien n'est dit. Le bénéfice retenu est celui de la
// 2035 avant ces cotisations (CP − CR + BZ + BU, jamais sous zéro). Les revenus exonérés (art. 44 sexies et suivants) qui relèvent
// ce bénéfice ne sont pas connus ici : la phrase dit « à vérifier », jamais un refus. Une année sans PASS connu : rien ne se dit.
// Tout en centimes entiers, les taux en cent-millièmes (1,875 % = 1 875).

const BASE_DES_TAUX = 100_000
const fraction = (centimes: number, taux: number) => (centimes * taux) / BASE_DES_TAUX

export interface PlafondsDesFacultatives {
  // Le PASS de l'année et le bénéfice retenu (avant les cotisations facultatives), en centimes.
  pass: number
  benefice: number
  // Les trois plafonds de l'article 154 bis, II, et leur somme, en centimes arrondis.
  retraite: number
  prevoyance: number
  perteDEmploi: number
  total: number
}

/** Les trois plafonds pour un bénéfice et un PASS en centimes (le bénéfice négatif compte pour zéro). */
export function plafondsDesFacultatives(beneficeCentimes: number, passCentimes: number): PlafondsDesFacultatives {
  const benefice = Math.max(0, beneficeCentimes)
  const pass = passCentimes
  const huitPass = 8 * pass
  const retenu = Math.min(benefice, huitPass)
  const retraite = Math.round(Math.max(fraction(retenu, 10_000) + fraction(Math.max(0, retenu - pass), 15_000), fraction(pass, 10_000)))
  const prevoyance = Math.round(Math.min(fraction(benefice, 3_750) + fraction(pass, 7_000), fraction(huitPass, 3_000)))
  const perteDEmploi = Math.round(Math.max(fraction(retenu, 1_875), fraction(pass, 2_500)))
  return { pass, benefice, retraite, prevoyance, perteDEmploi, total: retraite + prevoyance + perteDEmploi }
}

export interface DepassementDesFacultatives {
  annee: number
  // BZ + BU, en centimes.
  cotisations: number
  plafonds: PlafondsDesFacultatives
  // Ce que BZ + BU portent au-delà de la somme des plafonds, en centimes (strictement positif).
  depassement: number
}

/**
 * BZ + BU au-delà de la somme des trois plafonds, d'après les cases de la 2035 (`valeursDesCases`, en euros) ; nul quand ils restent
 * dessous, quand il n'y en a pas, ou quand le PASS de l'année n'est pas connu (`PLAFONDS_SECURITE_SOCIALE`).
 */
export function depassementDesFacultatives(annee: number, valeurs: ReadonlyMap<string, number>): DepassementDesFacultatives | null {
  const passEuros = PLAFONDS_SECURITE_SOCIALE[annee]
  if (passEuros === undefined) return null
  const c = (code: string) => Math.round((valeurs.get(code) ?? 0) * 100)
  const cotisations = c('BZ') + c('BU')
  if (cotisations <= 0) return null
  const plafonds = plafondsDesFacultatives(c('CP') - c('CR') + cotisations, Math.round(passEuros * 100))
  const depassement = cotisations - plafonds.total
  return depassement > 0 ? { annee, cotisations, plafonds, depassement } : null
}

const euros = (centimes: number) => formatMoney(centimes / 100)

/** La phrase de l'attention : les montants nommés, « à vérifier », jamais un refus. */
export function messageDuDepassementDesFacultatives(d: DepassementDesFacultatives): string {
  const p = d.plafonds
  return `cotisations facultatives (BZ + BU : ${euros(d.cotisations)}) au-delà de la somme des trois plafonds de l’article 154 bis, II `
    + `du CGI (${euros(p.total)} : retraite ${euros(p.retraite)}, prévoyance ${euros(p.prevoyance)}, perte d’emploi `
    + `${euros(p.perteDEmploi)}), calculés sur un bénéfice de ${euros(p.benefice)} avant elles et un PASS ${d.annee} de ${euros(p.pass)} : `
    + `${euros(d.depassement)} ne seraient pas déductibles. À vérifier — des revenus exonérés, que l’application ne connaît pas, `
    + 'relèvent le bénéfice qui sert au plafond ; la validation n’en est pas retenue.'
}
