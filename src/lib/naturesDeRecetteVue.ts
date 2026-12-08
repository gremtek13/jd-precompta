import { formatMoney } from './format'
import {
  NATURES_DE_RECETTE, REFUS_DES_GARDES_DES_NATURES, SEUILS_DU_I_BIS, type NatureDeRecette,
  type NatureLue, type NaturesDeLaFranchise,
} from './franchiseParNature'
import type { CategorieDeLaListe } from './categoriesCouvertesVue'

// LA CASE « PROFESSION À SEUILS PROPRES » ET LA NATURE D'UNE CATÉGORIE DE RECETTE, À L'ÉCRAN (TVA4-Q1 (A), TVA3-Q1 (A),
// TVA4Q1-Q1 à Q4 (A) ; la migration `natures_de_recette_et_seuils_propres`, la préparée 39, PAS APPLIQUÉE). La règle et les mots
// des deux écrans du cabinet — la case, dans l'onglet TVA (pages/dossier/SeuilsPropresDeLaFranchise.tsx) ; la nature, sous la carte
// des catégories du dossier (pages/dossier/NaturesDeRecette.tsx) —, purs : ni lecture, ni écriture, ni horloge. Trois choses :
//   1. la forme des lignes que la base écrit (la case, une nature), jugée à la lecture : une ligne d'une autre forme rend la
//      lecture illisible, et l'écran n'offre aucun geste ;
//   2. ce que la liste offre pour chaque catégorie de recette (le compte de la classe 7, la règle de PC7-Q2 : la garde ne juge pas
//      la nature de la catégorie, l'écran n'offre la pose que sur une recette, et garde le retrait d'une nature posée sur une
//      catégorie qui n'en est plus une), et les refus de la base redits avant le clic (`refusDuChoix`) ;
//   3. les confirmations, qui nomment la catégorie, la nature et ce qu'elle change au point de la Vue d'ensemble.

/** La case d'un dossier telle que la base l'écrit : sa présence EST la case. */
export interface CaseLue {
  dossier_id: string
  pose_par: string | null
  pose_le: string
}

/** Une nature lue, avec ce que l'écran en dit. */
export interface NatureDeLaListe extends NatureLue {
  id: string
  pose_le: string
}

export const COLONNES_DE_LA_CASE = 'dossier_id, pose_par, pose_le'
export const COLONNES_DES_NATURES = 'id, dossier_id, categorie_id, nature, pose_par, pose_le'

const estUneNature = (v: unknown): v is NatureDeRecette => typeof v === 'string' && (NATURES_DE_RECETTE as readonly string[]).includes(v)

/** Une ligne de `professions_a_seuils_propres`, ou `null` : d'une autre forme, ou d'un autre dossier. */
export function caseDeLaLigne(l: unknown, dossierId: string): CaseLue | null {
  if (typeof l !== 'object' || l === null) return null
  const r = l as Record<string, unknown>
  if (r.dossier_id !== dossierId || !(r.pose_par === null || typeof r.pose_par === 'string') || typeof r.pose_le !== 'string') return null
  return { dossier_id: dossierId, pose_par: r.pose_par, pose_le: r.pose_le }
}

/** Une ligne de `natures_de_recette_pour_la_franchise`, ou `null` : d'une autre forme, ou d'un autre dossier. */
export function natureDeLaLigne(l: unknown, dossierId: string): NatureDeLaListe | null {
  if (typeof l !== 'object' || l === null) return null
  const r = l as Record<string, unknown>
  if (typeof r.id !== 'string' || r.dossier_id !== dossierId || typeof r.categorie_id !== 'string' || !estUneNature(r.nature)
      || typeof r.pose_le !== 'string') return null
  return { id: r.id, dossier_id: dossierId, categorie_id: r.categorie_id, nature: r.nature, pose_le: r.pose_le }
}

/** La case et les natures lues en entier, en entrée du jugement de la Vue d'ensemble (lib/franchiseParNature.ts). */
export function naturesLues(dossierId: string, caseLue: CaseLue | null, natures: readonly NatureDeLaListe[]): NaturesDeLaFranchise {
  return {
    etat: 'lues', dossierId, seuilsPropres: caseLue !== null,
    natures: natures.map((n) => ({ dossier_id: n.dossier_id, categorie_id: n.categorie_id, nature: n.nature })),
  }
}

/**
 * Une catégorie de recette : son compte en classe 7 (PC7-Q2 : la base refuse une catégorie du dossier hors des classes 6 et 7 ;
 * une commune aussi, PC7Q2-Q1). La garde ne juge pas la nature de la catégorie (son compte peut changer après la pose) : l'écran
 * n'offre la pose que sur une recette.
 */
export const estUneRecette = (c: CategorieDeLaListe) => c.compte_comptable !== null && c.compte_comptable.trim().startsWith('7')

/** Ce qu'un choix de la liste demande : poser une nature, la changer, la retirer. */
export type GesteDesNatures = 'poser' | 'changer' | 'retirer'

/** Le choix de la liste : une nature, ou aucune (`''`). */
export type ChoixDeNature = NatureDeRecette | ''

export const LIBELLES_DES_NATURES: Readonly<Record<ChoixDeNature, string>> = {
  '': 'Sans nature (comptée comme aujourd’hui)',
  exoneree: 'Exonérée (hors du cumul)',
  activite_propre: 'Activité propre (seuils propres)',
}

/** Le nom court d'une nature dans une phrase. */
export const NOMS_DES_NATURES: Readonly<Record<NatureDeRecette, string>> = {
  exoneree: '« exonérée »',
  activite_propre: '« activité propre »',
}

/** Ce que l'écran dit, avant le clic, à la place du refus de la contrainte d'unicité (que la base dit en anglais). */
export const REFUS_DEJA_UNE_NATURE = 'Cette catégorie porte déjà une nature : changez-la plutôt que d’en poser une seconde.'
/** Ce que l'écran dit d'un choix qui ne change rien. */
export const REFUS_MEME_NATURE = 'Cette catégorie porte déjà cette nature.'
/** La règle de l'écran (la base ne la tient pas : sans la case, le calcul ignore la nature) : TVA4-Q1, la migration, § « ne juge pas ». */
export const REFUS_SANS_LA_CASE = 'La nature « activité propre » ne se pose qu’avec la case « profession à seuils propres » cochée '
  + '(onglet TVA) : sans elle, elle ne changerait rien.'
/** La règle de l'écran : la pose sur une recette seulement. */
export const REFUS_HORS_DES_RECETTES = 'Une nature ne se pose que sur une catégorie de recette (un compte de la classe 7).'

/**
 * Le refus d'un choix, redit avant le clic, ou `null`. Dans l'ordre : la règle de la garde (une catégorie du dossier ou commune ;
 * une catégorie que la lecture ne connaît pas se refuse comme la base la refuse), un choix qui ne change rien, la contrainte
 * d'unicité (une pose sur une catégorie qui porte déjà une nature — l'écran change, il ne pose pas une seconde), puis les deux
 * règles de l'écran : une nature posée ou changée sur une recette seulement, et « activité propre » avec la case seulement. Le retrait n'a pas d'autre refus que
 * la garde : une nature posée se retire toujours, même sur une catégorie qui n'est plus une recette.
 */
export function refusDuChoix(
  dossierId: string, categorie: CategorieDeLaListe | undefined, actuelle: NatureDeRecette | null, choisie: ChoixDeNature,
  seuilsPropres: boolean, naturesDuDossier: ReadonlySet<string>,
): string | null {
  if (!categorie || (categorie.dossier_id !== null && categorie.dossier_id !== dossierId)) return REFUS_DES_GARDES_DES_NATURES.categorieDUnAutreDossier
  if ((actuelle ?? '') === choisie) return choisie === '' ? 'Cette catégorie ne porte aucune nature.' : REFUS_MEME_NATURE
  if (actuelle === null && naturesDuDossier.has(categorie.id)) return REFUS_DEJA_UNE_NATURE
  if (choisie === '') return null
  if (!estUneRecette(categorie)) return REFUS_HORS_DES_RECETTES
  if (choisie === 'activite_propre' && !seuilsPropres) return REFUS_SANS_LA_CASE
  return null
}

/** Le geste qu'un choix demande. */
export function gesteDuChoix(actuelle: NatureDeRecette | null, choisie: ChoixDeNature): GesteDesNatures {
  if (actuelle === null) return 'poser'
  return choisie === '' ? 'retirer' : 'changer'
}

/** Une ligne de la liste : la catégorie, sa nature posée, et pour chaque choix son refus (nul : offert). */
export interface LigneDesNatures {
  categorie: CategorieDeLaListe
  nature: NatureDeLaListe | null
  /** La catégorie n'est plus une recette : sa nature se retire, rien ne se pose. */
  horsDesRecettes: boolean
  refus: Readonly<Record<ChoixDeNature, string | null>>
}

/**
 * Les lignes de la liste : chaque catégorie de recette, du dossier ou commune (une commune se marque pour ce dossier seul), et
 * chaque catégorie qui porte une nature sans être une recette (sa nature se retire). Dans l'ordre de la lecture.
 */
export function lignesDesNatures(
  dossierId: string, categories: readonly CategorieDeLaListe[], natures: readonly NatureDeLaListe[], seuilsPropres: boolean,
): LigneDesNatures[] {
  const parCategorie = new Map(natures.map((n) => [n.categorie_id, n]))
  const marquees = new Set(parCategorie.keys())
  const lignes: LigneDesNatures[] = []
  for (const categorie of categories) {
    const nature = parCategorie.get(categorie.id) ?? null
    const recette = estUneRecette(categorie)
    if (nature === null && !recette) continue
    const actuelle = nature?.nature ?? null
    const refus = Object.fromEntries((['', ...NATURES_DE_RECETTE] as ChoixDeNature[]).map((choix) => [
      choix, (actuelle ?? '') === choix ? null : refusDuChoix(dossierId, categorie, actuelle, choix, seuilsPropres, marquees),
    ])) as Record<ChoixDeNature, string | null>
    lignes.push({ categorie, nature, horsDesRecettes: !recette, refus })
  }
  return lignes
}

/** Une nature dont la catégorie n'est pas dans la lecture (que la base n'écrit pas : la cascade l'emporterait). */
export function naturesSansCategorie(categories: readonly CategorieDeLaListe[], natures: readonly NatureDeLaListe[]): NatureDeLaListe[] {
  const ids = new Set(categories.map((c) => c.id))
  return natures.filter((n) => !ids.has(n.categorie_id))
}

/** Le nom d'une catégorie dans une phrase : son libellé et son compte, et « commune » pour une commune. */
export function nomDeLaCategorie(c: CategorieDeLaListe): string {
  const compte = c.compte_comptable === null ? '' : ` (${c.compte_comptable})`
  return `« ${c.libelle} »${compte}${c.dossier_id === null ? ', catégorie commune' : ''}`
}

const SEUILS_DE_2026 = SEUILS_DU_I_BIS[2026]

function ceQueDitLaNature(n: NatureDeRecette): string {
  return n === 'exoneree'
    ? 'ses recettes sortiront du cumul que la Vue d’ensemble confronte aux seuils de la franchise en base (le chiffre '
      + 'd’affaires de l’art. 293 D, I du CGI exclut les opérations exonérées)'
    : `ses recettes se jugeront aux seuils de l’activité propre de l’art. 293 B, I bis du CGI (${formatMoney(SEUILS_DE_2026.activitePropre.base)} `
      + `l’année précédente, ${formatMoney(SEUILS_DE_2026.activitePropre.majore)} l’année en cours), les autres recettes à ceux des autres `
      + `opérations (${formatMoney(SEUILS_DE_2026.autres.base)} et ${formatMoney(SEUILS_DE_2026.autres.majore)})`
}

const POUR_CE_DOSSIER = 'La nature vaut pour ce dossier seul, et pour toutes les années ouvertes ; elle n’appartient à aucun exercice.'

/** La confirmation d'un choix : elle nomme la catégorie, la nature d'avant et celle d'après, et ce qu'elles changent. */
export function confirmationDuChoix(c: CategorieDeLaListe, actuelle: NatureDeRecette | null, choisie: ChoixDeNature): string {
  const nom = nomDeLaCategorie(c)
  if (actuelle === null && choisie !== '') {
    return `Dire ${nom} de nature ${NOMS_DES_NATURES[choisie]} pour la franchise en base ?\nSi le dossier est en franchise, `
      + `${ceQueDitLaNature(choisie)}.\n${POUR_CE_DOSSIER}`
  }
  if (actuelle !== null && choisie === '') {
    return `Retirer la nature ${NOMS_DES_NATURES[actuelle]} de ${nom} ? Ses recettes compteront de nouveau comme une recette sans `
      + 'nature, avec les autres ; la date et l’auteur de la pose sont perdus.'
  }
  if (actuelle !== null && choisie !== '') {
    return `Changer la nature de ${nom}, de ${NOMS_DES_NATURES[actuelle]} à ${NOMS_DES_NATURES[choisie]} ?\nSi le dossier est en `
      + `franchise, ${ceQueDitLaNature(choisie)}.\nLa pose est refaite à votre nom et à la date du jour. ${POUR_CE_DOSSIER}`
  }
  return `${nom} ne porte aucune nature.`
}

/** Ce que l'écran dit d'un geste réussi. */
export function messageDuGeste(c: CategorieDeLaListe, geste: GesteDesNatures, choisie: ChoixDeNature): string {
  if (geste === 'retirer') return `La nature de « ${c.libelle} » est retirée.`
  return `« ${c.libelle} » est dite de nature ${NOMS_DES_NATURES[choisie as NatureDeRecette]}.`
}

// ── La case ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Ce que l'écran dit, avant le clic, à la place du refus de la clé de la table (que la base dit en anglais). */
export const REFUS_CASE_DEJA_COCHEE = 'La case « profession à seuils propres » est déjà cochée pour ce dossier.'

export const PHRASE_DE_LA_CASE = 'Avocats, avocats au Conseil d’État et à la Cour de cassation, auteurs d’œuvres de l’esprit et '
  + 'artistes-interprètes : les seuils généraux de la franchise en base ne leur sont pas applicables (BOI-TVA-DECLA-40-10-10, '
  + '§ 140) ; leurs recettes se jugent aux seuils propres de l’art. 293 B, I bis du CGI. Le code NAF ne suffit pas à le dire '
  + '(69.10Z couvre aussi les notaires et les commissaires de justice) : la case le dit, pour ce dossier.'

export const PHRASE_HORS_DE_LA_FRANCHISE = 'Le dossier n’est pas en franchise en base : la case ne change rien aujourd’hui. Elle '
  + 'ne sert qu’au point de la franchise de la Vue d’ensemble.'

export function confirmationDeLaCase(cocher: boolean): string {
  if (cocher) {
    return 'Cocher « profession à seuils propres » pour ce dossier ?\nLa Vue d’ensemble jugera ses recettes aux seuils de l’art. '
      + `293 B, I bis du CGI : ${formatMoney(SEUILS_DE_2026.activitePropre.base)} et ${formatMoney(SEUILS_DE_2026.activitePropre.majore)} `
      + 'pour les recettes des catégories dites « activité propre » (l’activité réglementée de l’avocat, les œuvres de l’auteur, '
      + `les droits de l’artiste-interprète), ${formatMoney(SEUILS_DE_2026.autres.base)} et ${formatMoney(SEUILS_DE_2026.autres.majore)} `
      + 'pour toutes les autres. Dites ensuite la nature de ces catégories sous la carte « Catégories du dossier » (onglet '
      + 'Informations).\nLa case n’appartient à aucun exercice.'
  }
  return 'Décocher « profession à seuils propres » pour ce dossier ?\nLes recettes se jugeront de nouveau aux seuils généraux de '
    + 'l’art. 293 B, I du CGI ; les catégories dites « activité propre » gardent leur nature, sans effet tant que la case n’est '
    + 'pas cochée. La date et l’auteur de la pose sont perdus.'
}
