import { CE_QU_OUVRE_LE_MODULE, LIBELLES_DES_MODULES, MODULES_OPTIONNELS, type ModuleOptionnel } from './modulesDuCabinet'

// CE QU'UN MODULE FERMÉ DIT AU CABINET (NEUF-Q2 (A), 02/12/2026, sur la recommandation : un cabinet neuf n'a que le socle, et
// le chef d'un autre cabinet d'expertise comptable verra l'application en janvier 2027). Module PUR : ni base, ni écran.
//
// Deux choses :
//   - la phrase UNIQUE d'un onglet ou d'une section fermés parce que leur module l'est (`avisDuModule`) : elle nomme le module
//     par son libellé (`LIBELLES_DES_MODULES`) et dit que seul l'éditeur de l'application l'ouvre. Illisibles, les options ne
//     font jamais dire « pas ouvert » : la phrase dit qu'elles n'ont pas pu être lues. En lecture, rien ;
//   - la carte en LECTURE SEULE « Modules de votre cabinet » du chef (`carteDesModules`) : les huit modules, ouverts ou fermés,
//     tirés de l'état que la coque a déjà lu (context/ModulesOuverts.tsx) ; illisible, elle le dit, et n'en affirme aucun.
// Vouvoiement : ces mots sont ceux du cabinet, jamais du client (le client ne règle rien des modules de son cabinet).

/** Où l'écran se trouve : dans un dossier, les modules sont ceux du cabinet DU DOSSIER (OPT3-Q1 (A) — le super-administrateur
 *  qui ouvre le dossier d'un autre cabinet n'a pas de « votre cabinet » ici) ; hors d'un dossier, ceux du cabinet du compte. */
export type CadreDuModule = 'dossier' | 'cabinet'

/** Qui ouvre un module : le super-administrateur seul (`regler_option_du_cabinet`, REFUS_DU_REGLAGE.pasSuperAdministrateur). */
export const QUI_OUVRE_UN_MODULE = 'Seul l’éditeur de l’application, son super-administrateur, ouvre un module à un cabinet.'

const AU_CABINET: Readonly<Record<CadreDuModule, string>> = { dossier: 'au cabinet de ce dossier', cabinet: 'à votre cabinet' }
const OPTIONS_DU_CABINET: Readonly<Record<CadreDuModule, string>> = {
  dossier: 'les options du cabinet de ce dossier',
  cabinet: 'les options de votre cabinet',
}

const cite = (m: ModuleOptionnel) => `« ${LIBELLES_DES_MODULES[m]} »`

/** La phrase d'un onglet ou d'une section dont le module est fermé. `quoi` commence par sa majuscule (« L’onglet « Bilan » »,
 *  « La préparation de la CA3 »). */
export function phraseDuModuleFerme(quoi: string, module: ModuleOptionnel, cadre: CadreDuModule): string {
  return `${quoi} appartient au module ${cite(module)}, qui n’est pas ouvert ${AU_CABINET[cadre]}. ${QUI_OUVRE_UN_MODULE}`
}

/** La phrase du même écran quand les options n'ont pas pu être lues : rien n'y est affirmé fermé. */
export function phraseDuModuleIllisible(quoi: string, module: ModuleOptionnel, cadre: CadreDuModule): string {
  return `${quoi} appartient au module ${cite(module)} ; ${OPTIONS_DU_CABINET[cadre]} n’ont pas pu être lues : rien de ce module ne s’affiche.`
}

/** L'état des modules tel que la coque le tient (`EtatDesModules`, décrit par sa forme : ce module n'importe pas l'écran). */
export type EtatLuDesModules =
  | { readonly etat: 'lecture' }
  | { readonly etat: 'lus'; readonly ouverts: readonly ModuleOptionnel[] }
  | { readonly etat: 'illisibles' }

export type AvisDuModule = { readonly genre: 'ferme' | 'illisible'; readonly phrase: string }

/** Ce qu'un écran dit à la place d'un onglet ou d'une section d'un module : nul en lecture ou le module ouvert ; « fermé » sur
 *  une lecture revenue qui ne l'ouvre pas ; « illisible » sur une lecture ratée, sans jamais le dire fermé. */
export function avisDuModule(etat: EtatLuDesModules, quoi: string, module: ModuleOptionnel, cadre: CadreDuModule): AvisDuModule | null {
  if (etat.etat === 'lecture') return null
  if (etat.etat === 'illisibles') return { genre: 'illisible', phrase: phraseDuModuleIllisible(quoi, module, cadre) }
  return etat.ouverts.includes(module) ? null : { genre: 'ferme', phrase: phraseDuModuleFerme(quoi, module, cadre) }
}

// ── La carte « Modules de votre cabinet » ──────────────────────────────────────────────────────────────────────────────

export const TITRE_DE_LA_CARTE = 'Modules de votre cabinet'

/** Le socle, toujours ouvert, dit en tête de la carte. */
export const PHRASE_DU_SOCLE = `La précomptabilité est toujours ouverte : ${CE_QU_OUVRE_LE_MODULE.socle.charAt(0).toLowerCase()}${CE_QU_OUVRE_LE_MODULE.socle.slice(1)} Les huit modules ci-dessous s’y ajoutent, chacun ouvert ou fermé pour tout le cabinet.`

export const PHRASE_ILLISIBLE =
  'Les modules de votre cabinet n’ont pas pu être lus : cette carte ne dit pas lesquels vous sont ouverts. En attendant, seule la '
  + 'précomptabilité s’affiche ; rechargez la page pour les relire.'

export type LigneDeLaCarte = {
  readonly module: ModuleOptionnel
  readonly libelle: string
  readonly ouvert: boolean
  readonly ceQuIlOuvre: string
}

export type CarteDesModules =
  | { readonly genre: 'lecture' }
  | { readonly genre: 'illisible'; readonly phrase: string }
  | { readonly genre: 'lus'; readonly compte: string; readonly lignes: readonly LigneDeLaCarte[] }

/** Le compte des modules ouverts, en toutes lettres pour zéro et un. */
export function compteDesModulesOuverts(ouverts: number): string {
  const total = MODULES_OPTIONNELS.length
  if (ouverts === 0) return `Aucun des ${total} modules n’est ouvert à votre cabinet.`
  if (ouverts === total) return `Les ${total} modules sont ouverts à votre cabinet.`
  return `${ouverts === 1 ? 'Un module' : `${ouverts} modules`} sur ${total} ${ouverts === 1 ? 'est ouvert' : 'sont ouverts'} à votre cabinet.`
}

/** La carte, tirée de l'état lu : les huit modules dans l'ordre de la liste fermée, ou ce qui l'empêche. */
export function carteDesModules(etat: EtatLuDesModules): CarteDesModules {
  if (etat.etat === 'lecture') return { genre: 'lecture' }
  if (etat.etat === 'illisibles') return { genre: 'illisible', phrase: PHRASE_ILLISIBLE }
  const lignes = MODULES_OPTIONNELS.map((module) => ({
    module,
    libelle: LIBELLES_DES_MODULES[module],
    ouvert: etat.ouverts.includes(module),
    ceQuIlOuvre: CE_QU_OUVRE_LE_MODULE[module],
  }))
  return { genre: 'lus', compte: compteDesModulesOuverts(lignes.filter((l) => l.ouvert).length), lignes }
}
