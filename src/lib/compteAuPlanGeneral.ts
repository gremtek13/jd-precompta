// LE NUMÉRO D'UN COMPTE SAISI CONFRONTÉ AU PLAN COMPTABLE GÉNÉRAL (LPF-014, comparaison n° 7, rang 03). Module pur, sans
// lecture ni écriture : il AVERTIT, il ne refuse rien — la base n'en refuse rien non plus, et une subdivision ouverte par
// le dossier reste permise (ci-dessous). Depuis le 08/12/2026, la migration `compte_au_plan_general` (PCG3-Q4 (A), la préparée
// 37, 302 ; en fin de module) fait refuser par la base les seuls comptes d'écriture dont les trois premiers caractères ne sont
// pas des chiffres d'une classe 1 à 8.
//
// LA RÈGLE, LUE. LPF, art. A47 A-1, VII, 1°, champ 5 (CompteNum) : « Le numéro de compte, dont les trois premiers
// caractères doivent correspondre à des chiffres respectant les normes du plan comptable français » (Légifrance, lu le
// 04/12/2026). BOI-CF-IOR-60-40-20-20170607 : § 130, « Le numéro de compte répond aux normes fixées par le plan Comptable
// Général. Cette donnée est obligatoire quand bien même le plan comptable utilisé n'est pas le plan comptable général (cas
// des plans de comptes des bénéfices non commerciaux […]) » ; § 140, « Les subdivisions mises en place par l'entreprise
// pour décliner le plan comptable général doivent évidemment figurer dans le fichier » (exemples 70600000, 70611000) ;
// § 350, les données du fichier « doivent obligatoirement respecter les normes comptables et la nomenclature du plan de
// comptes français ».
//
// LA LISTE, LUE ET NON DEVINÉE. Règlement ANC n° 2014-03 relatif au plan comptable général, version consolidée au
// 1er janvier 2026 (anc.gouv.fr, « PCG--1er-janvier-2026.pdf », 183 pages, SHA-256 002bbc6a5eca1079…), titre XI :
// art. 1111-1, le cadre comptable (les comptes à deux chiffres) ; art. 1121-1, le plan de comptes, dont les 261 comptes à
// trois chiffres ci-dessous ont été relevés ligne à ligne, et confrontés au document « Plan de comptes prévu à l'article
// 1121-1 … Version au 1er janvier 2026 » de l'ANC (SHA-256 e5d85249d348809b…) : les deux relevés sont identiques. Chaque
// compte à quatre chiffres et plus de l'art. 1121-1 descend de l'un d'eux (vérifié au relevé).
//
// CE QUE LA LISTE NE TRANCHE PAS, et pourquoi on avertit plutôt que de refuser :
//   - art. 1131-1 : « Chaque compte à deux chiffres et plus peut être subdivisé en tant que de besoin » — une racine à trois
//     chiffres absente de la liste peut être une subdivision d'un compte à deux chiffres que l'entité a ouverte ; elle se
//     VÉRIFIE, elle n'est pas fausse d'office ;
//   - art. 1131-2 : « Dans les comptes à trois chiffres et plus, le zéro terminal […] a une signification de regroupement
//     de comptes ou de compte global » — un compte XY0 d'un compte XY du cadre (410, 530, 580) répond aux normes ; il est
//     dit conforme, sous ce fondement-là (question PCG3-Q2).
// Ce qui ne répond à rien : une racine dont les deux premiers chiffres ne sont pas un compte du cadre (19, 24, 25, 30, 54
// à 57, 73, 79 : « - » dans l'art. 1111-1) ; une classe 0 ou 9, que le plan général n'a pas ; la classe 8 (« comptes
// spéciaux qui n'ont pas leur place dans les classes 1 à 7 ») existe, mais aucune écriture de l'application ne s'y range.

import { formatDate } from './format'
import { accorder, enumererAuPlus, forme } from './pluriel'

/** Les comptes à trois chiffres de l'art. 1121-1 (PCG consolidé au 1er janvier 2026), dans l'ordre du plan. */
const RELEVE_DES_RACINES =
  '101 102 104 105 106 107 108 109 110 119 120 129 131 139 143 145 148 151 152 161 162 163 164 165 166 167 168 169 171 '
  + '174 178 181 186 187 188 201 203 205 206 207 208 211 212 213 214 215 218 229 231 232 237 238 261 262 266 267 268 269 '
  + '271 272 273 274 275 276 277 278 279 280 281 282 290 291 292 293 296 297 321 322 326 331 335 341 345 351 355 358 391 '
  + '392 393 394 395 397 401 403 404 405 408 409 411 413 416 418 419 421 422 424 425 426 427 428 431 437 438 439 441 442 '
  + '444 445 446 447 448 449 451 455 456 457 458 462 464 465 467 468 471 474 475 476 477 478 481 486 487 488 491 495 496 '
  + '502 503 504 505 506 507 508 509 511 512 517 518 519 521 522 523 524 590 601 602 603 604 605 606 607 608 609 611 612 '
  + '613 614 615 616 617 618 619 621 622 623 624 625 626 627 628 629 631 633 635 637 638 641 644 645 646 647 648 649 651 '
  + '653 654 655 656 657 658 661 664 665 666 667 668 672 678 681 686 687 691 695 696 698 699 701 702 703 704 705 706 707 '
  + '708 709 713 721 722 741 742 747 751 752 753 754 755 756 757 758 761 762 763 764 765 766 767 768 772 778 781 786 787'

/** Les comptes à deux chiffres des classes 1 à 7 : le cadre de l'art. 1111-1, avec le 36 et le 38 que l'art. 1121-1 ouvre
 *  « le cas échéant » (le cadre les marque « - »). */
const RELEVE_DES_COMPTES_A_DEUX_CHIFFRES =
  '10 11 12 13 14 15 16 17 18 20 21 22 23 26 27 28 29 31 32 33 34 35 36 37 38 39 40 41 42 43 44 45 46 47 48 49 50 51 52 '
  + '53 58 59 60 61 62 63 64 65 66 67 68 69 70 71 72 74 75 76 77 78'

export const RACINES_DU_PLAN_GENERAL: ReadonlySet<string> = new Set(RELEVE_DES_RACINES.split(' '))
export const COMPTES_A_DEUX_CHIFFRES_DU_PLAN_GENERAL: ReadonlySet<string> = new Set(RELEVE_DES_COMPTES_A_DEUX_CHIFFRES.split(' '))

/** D'où vient la liste : à citer là où l'avertissement se dit. */
export const SOURCE_DE_LA_LISTE =
  'plan comptable général, règlement ANC n° 2014-03, version consolidée au 1er janvier 2026, art. 1121-1'

export type RaisonHorsDuPlan = 'pas-des-chiffres' | 'classe-hors-usage' | 'chapitre-absent' | 'racine-absente'

export type JugementDuCompte =
  | { conforme: true; fondement: 'liste' | 'terminaison-zero' }
  | { conforme: false; raison: RaisonHorsDuPlan; racine: string; message: string }

const MOTS: Record<RaisonHorsDuPlan, (racine: string) => string> = {
  'pas-des-chiffres': () =>
    'Les trois premiers caractères d’un numéro de compte sont des chiffres (LPF, art. A47 A-1) : ce compte n’en a pas trois.',
  'classe-hors-usage': (r) =>
    `Classe ${r[0]} : le plan comptable général n’en a pas${r[0] === '8' ? ' d’autre que ses comptes spéciaux, hors des écritures' : ''}`
    + ' ; un compte du FEC se range dans les classes 1 à 7.',
  'chapitre-absent': (r) =>
    `Le compte ${r.slice(0, 2)} n’existe pas dans le cadre du ${SOURCE_DE_LA_LISTE.replace('art. 1121-1', 'art. 1111-1')} :`
    + ` un compte commençant par ${r} ne répond pas à ses normes (LPF, art. A47 A-1).`,
  'racine-absente': (r) =>
    `${r} n’est pas un compte à trois chiffres du ${SOURCE_DE_LA_LISTE}. Une subdivision ouverte par le dossier reste permise`
    + ' (art. 1131-1) : à vérifier, le FEC exigeant des comptes qui répondent au plan (LPF, art. A47 A-1).',
}

/**
 * Le jugement d'un numéro de compte saisi : ses trois premiers caractères, comme l'art. A47 A-1 les regarde ; la suite (des
 * chiffres, ou des lettres comme « 401AE ») ne se juge pas ici. Les espaces et les points de la saisie sont ignorés.
 */
export function jugerLeCompteAuPlanGeneral(numero: string): JugementDuCompte {
  const racine = numero.replace(/[\s.]/g, '').slice(0, 3)
  const hors = (raison: RaisonHorsDuPlan): JugementDuCompte => ({ conforme: false, raison, racine, message: MOTS[raison](racine) })
  if (!/^\d{3}$/.test(racine)) return hors('pas-des-chiffres')
  if (!/^[1-7]/.test(racine)) return hors('classe-hors-usage')
  if (!COMPTES_A_DEUX_CHIFFRES_DU_PLAN_GENERAL.has(racine.slice(0, 2))) return hors('chapitre-absent')
  if (RACINES_DU_PLAN_GENERAL.has(racine)) return { conforme: true, fondement: 'liste' }
  if (racine[2] === '0') return { conforme: true, fondement: 'terminaison-zero' }
  return hors('racine-absente')
}

/** L'avertissement à dire sous un compte saisi, ou nul : rien tant que la saisie est vide. */
export function avisDuCompteHorsDuPlan(numero: string): string | null {
  if (numero.replace(/[\s.]/g, '') === '') return null
  const j = jugerLeCompteAuPlanGeneral(numero)
  return j.conforme ? null : j.message
}

// La marque d'ordre des octets qu'un fichier enregistré par un tableur porte en tête (le FEC de l'application n'en a pas).
const MARQUE_D_ORDRE = new RegExp(`^${String.fromCodePoint(0xfeff)}`)

/**
 * Les comptes d'un FEC déjà composé (le texte que l'onglet Écritures télécharge) qui ne répondent pas au plan, sans
 * doublon, dans l'ordre du texte. La colonne se trouve par son NOM dans la première ligne (CompteNum, art. A47 A-1), jamais
 * par son rang ; sans elle, rien n'est rendu — ce n'est pas un FEC.
 */
export function comptesHorsDuPlanDuFec(contenu: string): string[] {
  const lignes = contenu.split(/\r?\n/)
  const rang = (lignes[0] ?? '').replace(MARQUE_D_ORDRE, '').split('\t').indexOf('CompteNum')
  if (rang < 0) return []
  const vus = new Set<string>()
  const hors: string[] = []
  for (const ligne of lignes.slice(1)) {
    if (ligne === '') continue
    const compte = ligne.split('\t')[rang] ?? ''
    if (vus.has(compte)) continue
    vus.add(compte)
    if (!jugerLeCompteAuPlanGeneral(compte).conforme) hors.push(compte)
  }
  return hors
}

/** La phrase dite avant l'export, ou nulle quand tous les comptes répondent au plan. */
export function phraseDesComptesHorsDuPlan(comptes: readonly string[]): string | null {
  if (comptes.length === 0) return null
  const liste = comptes.map((c) => c === '' ? '(vide)' : c).join(', ')
  return `Comptes hors du plan général : ${liste}. Leurs trois premiers chiffres ne sont pas un compte du ${SOURCE_DE_LA_LISTE}`
    + ' ; le FEC part tel quel, à vérifier (LPF, art. A47 A-1).'
}

// ── CE QUE LA BASE REFUSE (PCG3-Q4 (A), tranchée le 07/12/2026 : « refuser en base les non-chiffres et les classes 0 et 9 ») ──
// La migration `compte_au_plan_general` (supabase/schema/20261208052821_compte_au_plan_general.sql, la préparée 37, appliquée
// par l'outil le 08/12/2026 sur PCG3Q4-migration (A), 302) : la contrainte `ecritures_brouillon_compte_au_plan_general` sur le
// compte de chaque ligne du brouillon, où passe toute ligne du FEC. Elle ne refuse que ce qu'aucune lecture du plan ne sauve : des trois premiers caractères qui ne
// sont pas des chiffres (LPF, art. A47 A-1, VII, 1°, champ 5), une classe 0 ou 9, que le cadre n'a pas (PCG, art. 1111-1) ;
// la classe 8 passe (le cadre l'a), une racine absente de la liste aussi (art. 1131-1 : une subdivision) — l'avertissement
// d'en haut les dit. La forme se juge sur le texte TEL QU'IL PART, jamais sur la saisie nettoyée : la base juge ce qu'elle
// garde. compteAuPlanGeneralEnBase.test.ts confronte la forme, le nom et les mots au texte de la migration.

/**
 * Levé avec la migration (302, 08/12/2026), dans le commit qui range son fichier dans supabase/schema/ : la restauration refuse
 * d'avance, avant toute écriture, une sauvegarde dont une ligne du brouillon porte un compte que la base ne réinsère plus.
 * Baissé, elle ne refusait rien de tel : l'état que rejoue `refusDesComptesALaRestauration`, qui prend le drapeau en paramètre.
 */
export const COMPTE_AU_PLAN_GENERAL_EN_BASE_PREVU = true

/** La contrainte que la migration pose, et la forme qu'elle admet (son motif POSIX, recopié à l'identique). */
export const CONTRAINTE_DU_COMPTE_EN_BASE = 'ecritures_brouillon_compte_au_plan_general'
export const FORME_ADMISE_PAR_LA_BASE = '^[1-8][0-9]{2}'
const FORME_ADMISE = new RegExp(FORME_ADMISE_PAR_LA_BASE)

/**
 * Le refus de la base, dit avant le clic, ou nul : le compte d'une ligne du brouillon tel qu'il part. Des chiffres ASCII
 * seulement (le `[0-9]` de la base) : un chiffre d'une autre écriture se refuse comme une lettre.
 */
export function refusDuCompteParLaBase(compte: string): string | null {
  if (FORME_ADMISE.test(compte)) return null
  return `Le compte « ${compte} » ne commence pas par trois chiffres d’une classe 1 à 8 : la base le refuse (LPF, art. A47 A-1 ;`
    + ' PCG, art. 1111-1, qui n’a ni classe 0 ni classe 9).'
}

/**
 * Le refus d'une restauration, avant la première écriture, sous la migration : les lignes du brouillon que la sauvegarde
 * porte et que la base refuserait de réinsérer — sans quoi la restauration s'arrêterait à elles, le dossier à moitié écrit.
 * Vide quand la migration n'est pas en base, ou quand toutes répondent.
 */
export function refusDesComptesALaRestauration(
  contenu: Readonly<Record<string, readonly unknown[] | undefined>>, migrationEnBase: boolean,
): string[] {
  if (!migrationEnBase) return []
  const refuses = new Set<string>()
  // Chaque ligne refusée nommée par son écriture — sa date et son libellé court —, de quoi la retrouver dans le dossier
  // d'origine avant de la corriger (relecture du 12/12/2026 : le refus nommait le compte, jamais l'écriture qui le porte).
  const ecritures: string[] = []
  for (const ligne of contenu.ecritures_brouillon ?? []) {
    const lue = (ligne ?? {}) as { compte?: unknown; date?: unknown; libelle?: unknown }
    if (typeof lue.compte === 'string' && FORME_ADMISE.test(lue.compte)) continue
    const compte = typeof lue.compte === 'string' ? lue.compte : String(lue.compte)
    refuses.add(compte)
    ecritures.push(`« ${compte} » ${dateDeLEcriture(lue.date)}, ${libelleCourt(lue.libelle)}`)
  }
  if (ecritures.length === 0) return []
  return [`La sauvegarde porte ${accorder(ecritures.length, 'ligne')} du brouillon dont le compte ne commence pas par trois chiffres d’une`
    + ` classe 1 à 8 (${[...refuses].map((c) => `« ${c} »`).join(', ')}) : la base ne les réinsère plus (PCG3-Q4). La`
    + ` restauration s’arrêterait à elles, le dossier à moitié écrit ; elle se refuse donc avant toute écriture. ${forme(ecritures.length, 'Écriture', 'Écritures')} :`
    + ` ${enumererAuPlus(ecritures, 3)}.`]
}

/** La date d'une écriture du fichier, au jour civil ; « sans date » quand elle n'en a pas la forme. */
function dateDeLEcriture(date: unknown): string {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(date) ? `du ${formatDate(date.slice(0, 10))}` : 'sans date'
}

/** Le libellé d'une écriture du fichier, coupé à quarante caractères ; « sans libellé » quand il manque. */
function libelleCourt(libelle: unknown): string {
  if (typeof libelle !== 'string' || libelle.trim() === '') return 'sans libellé'
  const t = libelle.trim()
  return `« ${t.length > 40 ? `${t.slice(0, 40).trimEnd()}…` : t} »`
}
