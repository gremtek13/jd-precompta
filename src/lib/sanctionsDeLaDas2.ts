import { formatMoney } from './format'

// CE QUE COÛTE UNE DAS2 NON DÉPOSÉE, OU DÉPOSÉE SUR PAPIER (référentiel des règles, GRP-054, GRP-055 et GRP-056 ; comparaison
// n° 8). Un praticien qui verse des rétrocessions à un remplaçant ou des honoraires à un confrère les déclare (CGI, art. 240 ;
// l'état préparatoire, lib/etatDas2.ts). L'application disait QUOI déclarer et QUAND ; rien ne disait ce qu'il en coûte de ne pas
// le faire. Ce module le CHIFFRE sur l'état calculé, sans rien décider : un constat sous l'état et dans l'attention `das2-a-deposer`.
//
// SOURCES, LUES LE 05/12/2026 :
//   [1736] CGI, art. 1736, I-1, version en vigueur depuis le 01/07/2026 (Légifrance, LEGIARTI000054373979) : « une amende égale
//          à 50 % des sommes non déclarées » pour qui ne se conforme pas aux obligations de l'article 240 ; elle n'est pas
//          applicable « en cas de première infraction commise au cours de l'année civile en cours et des trois années
//          précédentes », quand l'omission est réparée, spontanément ou à la première demande de l'administration, « avant la
//          fin de l'année au cours de laquelle la déclaration devait être souscrite ». (Le référentiel, GRP-055, écrivait
//          « avant la fin de l'année qui suit » : c'est le texte de la loi qui est repris ici.) Second alinéa du même 1 (relu
//          le 05/12/2026, la relecture du lot : la phrase de l'état le taisait, et une seule exception s'y lisait comme la
//          seule) : la régularisation des trois années précédentes, sans amende, sur une première demande, quand le déclarant
//          justifie, « notamment par une attestation des bénéficiaires », que les sommes ont été comprises dans leurs propres
//          déclarations déposées dans les délais légaux. Aucun plancher ni plafond au 1 du I.
//   [1738] CGI, art. 1738, 2 (LEGIARTI000037312444, en vigueur depuis le 12/08/2018) : le non-respect de l'obligation de
//          déclarer par voie électronique les sommes versées à des tiers entraîne « une amende de 15 € par bénéficiaire de ces
//          sommes » — sans plancher ni plafond (les 60 € et 150 € du même article ne visent que son 1, relu le 05/12/2026).
//   [B420] BOI-BIC-DECLA-30-70-20 (8661-PGP) § 420 : l'absence de déclaration des sommes versées est sanctionnée par l'amende
//          du 1 du I de l'article 1736 ; § 430 : le 2 de l'article 1738 sanctionne le dépôt hors de la voie électronique, quand
//          le déclarant y est tenu, de 15 € par bénéficiaire.
//
// CE QUE LE MODULE NE DIT PAS. Ni si l'infraction est la première (l'application ne connaît pas les DAS2 des années passées), ni
// si le déclarant est tenu à la voie électronique : les deux se DISENT, sous condition. Les sommes « non déclarées » sont, par
// hypothèse, celles que l'état range « à déclarer » (au-delà du seuil, par bénéficiaire). L'amende se chiffre au centime, la
// moitié vers le haut pour une somme d'un nombre impair de centimes : l'administration la liquide, l'application ne fait que
// l'annoncer.

/** Le taux de l'amende de l'article 1736, I-1, en pour cent des sommes non déclarées [1736]. */
export const TAUX_DE_L_AMENDE_DU_DEFAUT_DE_DAS2 = 50

/** L'amende de l'article 1738, 2, par bénéficiaire, en centimes [1738]. */
export const AMENDE_PAR_BENEFICIAIRE_HORS_VOIE_ELECTRONIQUE = 1_500

const entierPositif = (n: number) => Number.isSafeInteger(n) && n >= 0

/** L'amende du défaut de déclaration, en centimes, sur des sommes non déclarées en centimes ; null sur une entrée qui n'est pas
 *  un nombre entier de centimes positif ou nul. */
export function amendeDuDefautDeDas2(sommesNonDeclareesCentimes: number): number | null {
  if (!entierPositif(sommesNonDeclareesCentimes)) return null
  return Math.round((sommesNonDeclareesCentimes * TAUX_DE_L_AMENDE_DU_DEFAUT_DE_DAS2) / 100)
}

/** L'amende d'une déclaration déposée hors de la voie électronique, en centimes ; null sur un nombre qui n'est pas entier. */
export function amendeHorsVoieElectronique(beneficiaires: number): number | null {
  if (!entierPositif(beneficiaires)) return null
  return beneficiaires * AMENDE_PAR_BENEFICIAIRE_HORS_VOIE_ELECTRONIQUE
}

/** Ce que l'état range « à déclarer » : le total versé à chaque bénéficiaire au-delà du seuil. */
export interface BeneficiaireADeclarer {
  totalCentimes: number
}

export interface SanctionsDeLaDas2 {
  beneficiaires: number
  sommesCentimes: number
  amendeDuDefautCentimes: number
  amendeHorsVoieElectroniqueCentimes: number
}

/** Les deux amendes chiffrées sur les bénéficiaires à déclarer ; null quand il n'y en a aucun, ou sur un total illisible. */
export function sanctionsDeLaDas2(aDeclarer: readonly BeneficiaireADeclarer[]): SanctionsDeLaDas2 | null {
  if (aDeclarer.length === 0 || !aDeclarer.every((b) => entierPositif(b.totalCentimes))) return null
  const sommesCentimes = aDeclarer.reduce((s, b) => s + b.totalCentimes, 0)
  const defaut = amendeDuDefautDeDas2(sommesCentimes)
  const papier = amendeHorsVoieElectronique(aDeclarer.length)
  if (defaut === null || papier === null) return null
  return { beneficiaires: aDeclarer.length, sommesCentimes, amendeDuDefautCentimes: defaut, amendeHorsVoieElectroniqueCentimes: papier }
}

const euros = (centimes: number) => formatMoney(centimes / 100)

/** La phrase de l'état préparatoire (onglet Clôture) : les deux amendes, leurs textes et l'exception de la première infraction. */
export function phraseDesSanctionsDeLaDas2(aDeclarer: readonly BeneficiaireADeclarer[]): string | undefined {
  const s = sanctionsDeLaDas2(aDeclarer)
  if (!s) return undefined
  const qui = s.beneficiaires === 1 ? '1 bénéficiaire' : `${s.beneficiaires} bénéficiaires`
  return `Faute de déclaration, l’amende est égale à ${TAUX_DE_L_AMENDE_DU_DEFAUT_DE_DAS2} % des sommes non déclarées `
    + `(CGI, art. 1736, I-1 ; BOI-BIC-DECLA-30-70-20, § 420) : ${euros(s.amendeDuDefautCentimes)} sur les `
    + `${euros(s.sommesCentimes)} à déclarer ci-dessus. Elle ne s’applique pas à une première infraction commise au cours de `
    + 'l’année civile en cours et des trois années précédentes, réparée spontanément ou à la première demande de '
    + 'l’administration avant la fin de l’année au cours de laquelle la déclaration devait être souscrite. Ni à la '
    + 'régularisation des trois années précédentes demandée pour la première fois, quand le déclarant justifie, notamment par '
    + 'une attestation des bénéficiaires, que les sommes non déclarées ont été comprises dans leurs propres déclarations '
    + 'déposées dans les délais légaux (même article, I-1, second alinéa). Déposée autrement '
    + 'que par voie électronique quand le déclarant y est tenu, la déclaration coûte une amende de 15 € par bénéficiaire '
    + `(CGI, art. 1738, 2 ; même BOFiP, § 430) : ${euros(s.amendeHorsVoieElectroniqueCentimes)} pour ${qui}.`
}

/** La fin de la ligne de l'attention `das2-a-deposer`, dans la Vue d'ensemble : l'amende du défaut, et où lire le reste. */
export function phraseCourteDesSanctionsDeLaDas2(aDeclarer: readonly BeneficiaireADeclarer[]): string | undefined {
  const s = sanctionsDeLaDas2(aDeclarer)
  if (!s) return undefined
  return `Faute de déclaration, l’amende est de ${TAUX_DE_L_AMENDE_DU_DEFAUT_DE_DAS2} % des sommes non déclarées (CGI, `
    + `art. 1736, I-1), soit ${euros(s.amendeDuDefautCentimes)}, hors les deux exceptions du texte (une première infraction `
    + 'réparée à temps, des sommes comprises dans les déclarations de leurs bénéficiaires) ; l’état préparatoire en dit les '
    + 'conditions.'
}
