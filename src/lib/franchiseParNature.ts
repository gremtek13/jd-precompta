import { formatDate, formatMoney } from './format'
import type { SourcesDuChiffreDAffaires } from './hausseDuChiffreDAffaires'
import {
  detailDeLaFranchise, jugerLaFranchise, phraseDuConstat, premierJourAuDela, prorataDuSeuil, RESERVE_DE_L_ENGAGEMENT,
  RESERVE_DE_LA_TRESORERIE, RESERVE_DU_PRORATA, reserveSurLeDebut, type ConstatDeLaFranchise, type DebutDeLaFranchise,
  type ProrataDuSeuil, type SeuilsDUneAnnee,
} from './seuilsDeLaFranchise'
import { chiffresDeLaFranchise } from './soinsRemboursesDeLaFranchise'
import type { ModeComptable, StatutTva } from './types'

// LA FRANCHISE EN BASE PAR NATURE DE RECETTE, ET LES SEUILS PROPRES DES AVOCATS, AUTEURS ET ARTISTES-INTERPRÈTES (référentiel,
// TVA-184 et TVA-186 ; TVA4-Q1 (A) et TVA3-Q1 (A), tranchées le 07/12/2026 ; la migration
// `natures_de_recette_et_seuils_propres`, supabase/schema/20261208100203_natures_de_recette_et_seuils_propres.sql, la préparée
// 39, en production depuis le 08/12/2026, 307). Le point de la Vue d'ensemble (lib/seuilsDeLaFranchise.ts) jugeait toutes les recettes encaissées aux seuils
// généraux de l'art. 293 B, I : un praticien qui a aussi des recettes exonérées les voyait comptées, et un avocat, un auteur ou un
// artiste-interprète, dont les seuils sont autres, pouvait lire un dépassement qui n'existe pas (ou ne pas lire le sien).
//
// LA RÈGLE (CGI, art. 293 B, I bis et II, version en vigueur depuis le 01/03/2025, lois n° 2025-127 du 14/02/2025, art. 32, et
// n° 2025-1044 du 03/11/2025, art. 1 — le texte lu dans une reproduction de l'article, la page de Légifrance n'ayant pas pu être
// lue directement le 08/12/2026 — ; BOI-TVA-DECLA-40-20-20260701, § 10 à § 60 et la remarque qui suit, et
// BOI-TVA-DECLA-40-10-10-20260701, § 5, § 140, § 230 et § 285, lus sur le BOFiP le 08/12/2026) :
//  - les avocats et avocats au Conseil d'État et à la Cour de cassation, les auteurs d'œuvres de l'esprit et les
//    artistes-interprètes ne relèvent pas des seuils du I (§ 140 : ils « ne leur sont donc pas applicables ») mais du tableau du
//    A du I bis : le chiffre d'affaires des opérations du B — l'activité réglementée de l'avocat (§ 10), la livraison de ses
//    œuvres et la cession de ses droits par l'auteur, l'exploitation de ses droits par l'artiste-interprète — n'excède pas
//    50 000 € l'année précédente ni 55 000 € l'année en cours (§ 20) ; celui des autres opérations, 35 000 € et 38 500 € (§ 60) ;
//    les recettes effectivement encaissées (§ 30), les produits exceptionnels comme la cession d'une immobilisation exceptés ;
//  - « Le régime de la franchise en base de TVA cesse de s'appliquer à compter de la date à laquelle l'un des plafonds est
//    atteint » (la remarque qui suit le § 60 ; art. 293 B, II), les § 20 et § 60 disant le plafond annuel « dépassé ». LA LECTURE
//    RETENUE : un régime de l'assujetti, à deux conditions ; l'une manquée, il cesse — l'année précédente, dès le 1er janvier, et
//    en cours d'année au PREMIER jour où l'un des cumuls passe (strictement) son plafond. Le point dit « l'un des plafonds passé »,
//    la date et les recettes encaissées depuis, jamais quelles opérations deviennent taxables ; un fait, jamais un changement de
//    statut ;
//  - l'année du début d'activité, les plafonds s'ajustent « à proportion de la durée de l'année restant à courir », en jours
//    d'activité sur 365 (art. 293 D, III ; § 40 ; § 285), par le calcul de lib/seuilsDeLaFranchise.ts (`prorataDuSeuil`) ;
//  - le chiffre d'affaires s'évalue « dans les conditions prévues à l'article 293 D » : il exclut les opérations exonérées (art.
//    293 D, I ; § 230), pour tout dossier en franchise — ce que dit la nature « exonérée » d'une catégorie (TVA3-Q1).
//
// LES DEUX DONNÉES DU CABINET, EN BASE (la migration) : la case « profession à seuils propres » d'un dossier (le code NAF ne suffit
// pas : 69.10Z couvre aussi les notaires et les commissaires de justice) et la nature d'une catégorie de recette POUR CE DOSSIER,
// `exoneree` ou `activite_propre`. Une catégorie sans nature compte comme aujourd'hui — au régime général dans le cumul, aux seuils
// propres parmi les autres opérations ; `activite_propre` ne vaut qu'avec la case. Ni l'une ni l'autre n'appartient à un exercice :
// le point ne juge jamais une année validée.
//
// LE CALCUL, PAR LE MÊME MOTEUR, JAMAIS UN SECOND : le cumul d'une colonne est la différence exacte de deux calculs de
// `chiffresDeLaFranchise` (lib/soinsRemboursesDeLaFranchise.ts, donc de l'onglet Estimation), les sources entières moins les sources
// privées des recettes des catégories marquées (`sourcesHorsDesCategories`) — comme les soins remboursés de TVA-186. Ce qui porte
// une catégorie se sépare : une pièce de vente, une recette affectée du relevé, une part ventilée, une recette de caisse. Ce qui
// n'en porte pas ne se sépare pas et compte avec les autres opérations, jamais comme exonéré : les ventes facturées d'un dossier
// basculé, les écritures libres de l'expert-comptable ; la phrase le dit, et qu'un dépassement peut s'y annoncer à tort
// (`RESERVE_DES_RECETTES_SANS_CATEGORIE`, TVA4Q1-Q3 (A)).
//
// L'ANNÉE 2025 N'EST PAS DANS LA TABLE DU I BIS : l'article a changé le 1er mars 2025, et ses plafonds de 2025 ne se disent pas
// d'une seule ligne. L'année 2025 ne se juge pas aux seuils propres, et la phrase le dit (`anneesNonJugees`) ; 2026 se juge, son
// année précédente comprise (les recettes de 2025 contre les plafonds de 2026, ceux de la loi en vigueur cette année-là). 2027 :
// la recodification dans le CIBS est faite à droit constant (BOI-RES-TVA-000253-20261007, § 3.1), comme pour lib/seuilsDeLaFranchise.ts.
//
// LE DRAPEAU BAISSÉ, RIEN NE CHANGE À L'OCTET : `jugerLaFranchiseParNature` rend le jugement d'aujourd'hui (`jugerLaFranchise`, sur
// le chiffre que lib/seuilsDeLaFranchiseLecture.ts calcule aujourd'hui), quelles que soient les natures passées. Écrits derrière le
// même drapeau (08/12/2026, TVA4Q1-migration (B) : tout écrit avant de l'appliquer) : la lecture des deux tables
// (lib/naturesDeRecetteLecture.ts), leur plan de sauvegarde (lib/sauvegarde.ts, son bloc dans supabase/essais/restauration.sql),
// les deux écrans (pages/dossier/SeuilsPropresDeLaFranchise.tsx, la case dans l'onglet TVA ; pages/dossier/NaturesDeRecette.tsx,
// la nature sous la carte des catégories du dossier ; leurs mots dans lib/naturesDeRecetteVue.ts) et le branchement du point de la
// Vue d'ensemble (`FranchiseParNatureLue`, lue par lib/franchiseParNatureLecture.ts, jugée dans lib/pointsDeLaChecklist.ts).
//
// PUR : ni base, ni réseau, ni horloge ; muet sur une lecture partielle (le motif).

/**
 * Levé avec la migration `natures_de_recette_et_seuils_propres` (la préparée 39, rangée dans supabase/schema/, TVA4Q1-migration (B)) :
 * la lecture, le plan de sauvegarde, l'écran et le point lisent les deux tables. Baissé, rien ne les lit et le jugement est celui
 * d'hier — l'état que les formes « selon » gardent éprouvé (`jugerLaFranchiseParNatureSelon`, `lireLesNaturesDeRecetteSelon`).
 */
export const NATURES_ET_SEUILS_PROPRES_PREVUS = true

/** Les deux tables de la migration : la case d'un dossier, la nature d'une catégorie pour un dossier. */
export const TABLES_DES_NATURES_ET_SEUILS_PROPRES = ['professions_a_seuils_propres', 'natures_de_recette_pour_la_franchise'] as const

/** Les natures qu'une catégorie de recette peut porter (la contrainte `natures_de_recette_pour_la_franchise_nature`, telle que la 307
 *  l'a posée). La préparée 43 (`nature_taxable_des_recettes`, TVACMP-Q1 (A)) y ajoute « taxable », que lib/franchiseDesRecettesTaxables.ts
 *  porte derrière son drapeau : le type l'admet (une ligne lue la porte, le drapeau levé), cette liste ne la nomme pas — le jugement
 *  d'un dossier en franchise ne la lit pas (toutes ses recettes y comptent déjà), et la lecture ne l'admet qu'au drapeau. */
export const NATURES_DE_RECETTE = ['exoneree', 'activite_propre'] as const
export type NatureDeRecette = (typeof NATURES_DE_RECETTE)[number] | 'taxable'

/** Les refus des deux gardes de la migration (23514), mot pour mot : l'écran les redira avant le clic. */
export const REFUS_DES_GARDES_DES_NATURES = {
  caseAilleurs: "La case « profession à seuils propres » ne passe pas à un autre dossier : décochez-la, puis cochez celle de l'autre dossier.",
  natureDeplacee: "La nature d'une recette ne passe ni à un autre dossier ni à une autre catégorie : retirez-la, puis posez celle de l'autre catégorie.",
  categorieDUnAutreDossier: "La nature d'une recette ne se pose que sur une catégorie du dossier ou une catégorie commune, jamais sur celle d'un autre dossier.",
} as const

/** Les contraintes de ligne de la table des natures, que l'écran nommera avant le clic (éprouvées par l'essai sous leur nom). */
export const CONTRAINTES_DES_NATURES = [
  'natures_de_recette_pour_la_franchise_nature', 'natures_de_recette_pour_la_franchise_une_par_categorie',
] as const

/** Les plafonds du tableau du A de l'art. 293 B, I bis, en euros entiers, pour une année d'application. */
export interface SeuilsDuIBis {
  /** Les opérations du B : l'activité réglementée de l'avocat, l'œuvre de l'auteur, les droits de l'artiste-interprète. */
  activitePropre: SeuilsDUneAnnee
  /** Toutes les autres opérations. */
  autres: SeuilsDUneAnnee
}

/** Les plafonds du I bis par année d'application (BOI-TVA-DECLA-40-20-20260701, § 20 et § 60). Une année absente ne se juge pas. */
export const SEUILS_DU_I_BIS: Readonly<Record<number, SeuilsDuIBis>> = {
  2026: { activitePropre: { base: 50_000, majore: 55_000 }, autres: { base: 35_000, majore: 38_500 } },
  // La recodification dans le CIBS, à droit constant (BOI-RES-TVA-000253-20261007, § 3.1) : les plafonds de 2026.
  2027: { activitePropre: { base: 50_000, majore: 55_000 }, autres: { base: 35_000, majore: 38_500 } },
}

/** La nature d'une catégorie pour un dossier, telle que la lecture la rendra (une ligne de `natures_de_recette_pour_la_franchise`). */
export interface NatureLue {
  dossier_id: string
  categorie_id: string
  nature: NatureDeRecette
}

/** La case et les natures d'un dossier : absentes (les tables pas en base), lues en entier, ou le motif d'une lecture partielle. */
export type NaturesDeLaFranchise =
  | { etat: 'absentes' }
  | { etat: 'lues'; dossierId: string; seuilsPropres: boolean; natures: readonly NatureLue[] }
  | { etat: 'illisibles'; dossierId: string; motif: string }

/** Les tables pas en base : le jugement d'aujourd'hui. */
export const NATURES_ABSENTES: NaturesDeLaFranchise = { etat: 'absentes' }

/**
 * Les recettes, telles que lib/seuilsDeLaFranchiseLecture.ts les lit aujourd'hui avant de les réduire : les sources de l'onglet
 * Estimation lues en entier, les mouvements associés à des paiements de l'assurance maladie, l'assujettissement, le début
 * d'activité ; ou le motif d'une lecture partielle.
 */
export type RecettesDeLaFranchise =
  | {
      etat: 'lues'; dossierId: string; sources: SourcesDuChiffreDAffaires; mouvementsDesSoins: ReadonlySet<string>
      assujettiTva: boolean; debutActivite: DebutDeLaFranchise
    }
  | { etat: 'illisible'; dossierId: string; motif: string }

export interface EntreesParNature {
  statut: StatutTva | null
  mode: ModeComptable
  /** Le jour, à Paris (AAAA-MM-JJ). */
  aujourdHui: string
  anneesValidees: readonly number[]
  /** Nulles : rien n'a été lu (un dossier qui n'est pas en franchise, ou la lecture pas encore revenue). */
  recettes: RecettesDeLaFranchise | null
  natures: NaturesDeLaFranchise
}

/**
 * Les entrées du point de la Vue d'ensemble le drapeau levé (lib/franchiseParNatureLecture.ts) : les recettes avant leur réduction
 * et les natures, lues pour un même dossier. Le drapeau baissé, la Vue d'ensemble lit `SourcesDeLaFranchise`, comme hier.
 */
export interface FranchiseParNatureLue {
  etat: 'par_nature'
  dossierId: string
  recettes: RecettesDeLaFranchise
  natures: NaturesDeLaFranchise
}

/** La colonne du tableau du I bis dont un constat parle. */
export type ColonneDuIBis = 'activite_propre' | 'autres'

/** Un constat d'aujourd'hui, et ce que les natures y ajoutent. */
export type ConstatParNature = ConstatDeLaFranchise & {
  /** Aux seuils propres : la colonne dont le cumul passe son plafond ; absente au régime général. */
  colonne?: ColonneDuIBis
  /** Les recettes des catégories dites exonérées retirées du cumul, sur la même période, en centimes signés ; présentes non
   *  nulles seulement. Aux seuils propres, sur la colonne des autres opérations seule : c'est là qu'elles compteraient. */
  exonereesRetirees?: number
}

export type JugementParNature =
  | { etat: 'sans_objet' }
  | { etat: 'illisible'; motif: string }
  // Le régime général : le jugement d'aujourd'hui, sur le cumul hors des catégories dites exonérées (`exonereesMarquees`, une
  // nature exonérée au moins posée : sinon l'objet même d'aujourd'hui).
  | { etat: 'jugee'; seuils: 'services' | 'ensemble'; constats: ConstatParNature[]; debutActivite: DebutDeLaFranchise; exonereesMarquees?: true }
  // Les seuils propres du I bis : les années de la table seules (`anneesNonJugees` : les autres, ni validées ni dans la table).
  | {
      etat: 'jugee'; seuils: 'propres'; constats: ConstatParNature[]; debutActivite: DebutDeLaFranchise; anneesNonJugees: number[]
      activitePropreMarquee: boolean; exonereesMarquees?: true
    }

type Periode = (debut: string, fin: string) => number

/** Un cumul et ce que les soins remboursés y comptaient (`chiffresDeLaFranchise`). */
export interface CumulDeLaFranchise {
  chiffreDAffaires: Periode
  soinsRembourses: Periode
}

/**
 * Les sources privées des recettes des catégories `categories` : une pièce de vente et une part ventilée sortent ; une recette
 * affectée du relevé et une recette de caisse perdent leur catégorie (le moteur ne compte que les recettes d'une catégorie lue
 * : `mouvementsAffectes`, `centimesDesRecettesDeCaisse`), le mouvement restant pour ce qu'il paie et l'opération pour ce qu'elle
 * remplace. Rien d'autre ne bouge ; un ensemble vide rend les sources mêmes.
 */
export function sourcesHorsDesCategories(s: SourcesDuChiffreDAffaires, categories: ReadonlySet<string>): SourcesDuChiffreDAffaires {
  if (categories.size === 0) return s
  const marquee = (id: string | null) => id !== null && categories.has(id)
  return {
    ...s,
    piecesDeVente: s.piecesDeVente.filter((p) => !marquee(p.categorie_id)),
    lignes: s.lignes.map((l) => (marquee(l.categorie_id) ? { ...l, categorie_id: null } : l)),
    ventilations: s.ventilations.filter((v) => !marquee(v.categorie_id)),
    caisse: {
      ...s.caisse,
      lignes: s.caisse.lignes.map((o) => (o.genre === 'recette' && marquee(o.categorie_id) ? { ...o, categorie_id: null } : o)),
    },
  }
}

export type ChiffresParNature =
  | {
      ok: true
      /** Le cumul d'aujourd'hui : hors soins remboursés, les catégories dites exonérées comprises. */
      entier: CumulDeLaFranchise
      /** Hors des catégories dites exonérées : ce que la franchise juge (au régime général), ou la somme des deux colonnes. */
      horsExonerees: CumulDeLaFranchise
      /** Ce que les catégories dites exonérées comptaient : `entier` moins `horsExonerees`, exactement. */
      exonerees: Periode
      /** Aux seuils propres, la colonne des autres opérations (hors exonérées et hors activité propre) ; nulle sans la case. */
      autres: CumulDeLaFranchise | null
    }
  | { ok: false; motif: string }

/** Les cumuls par nature, par le moteur de l'onglet Estimation. `activitePropre` nul : le dossier ne porte pas la case. */
export function chiffresParNature(
  s: SourcesDuChiffreDAffaires, mouvementsDesSoins: ReadonlySet<string>, exonerees: ReadonlySet<string>,
  activitePropre: ReadonlySet<string> | null, assujettiTva: boolean, mode: ModeComptable,
): ChiffresParNature {
  const entier = chiffresDeLaFranchise(s, mouvementsDesSoins, assujettiTva, mode)
  if (!entier.ok) return entier
  const horsExonerees = exonerees.size === 0
    ? entier
    : chiffresDeLaFranchise(sourcesHorsDesCategories(s, exonerees), mouvementsDesSoins, assujettiTva, mode)
  if (!horsExonerees.ok) return horsExonerees
  let autres: CumulDeLaFranchise | null = null
  if (activitePropre !== null) {
    const lues = activitePropre.size === 0
      ? horsExonerees
      : chiffresDeLaFranchise(sourcesHorsDesCategories(s, new Set([...exonerees, ...activitePropre])), mouvementsDesSoins, assujettiTva, mode)
    if (!lues.ok) return lues
    autres = { chiffreDAffaires: lues.chiffreDAffaires, soinsRembourses: lues.soinsRembourses }
  }
  return {
    ok: true,
    entier: { chiffreDAffaires: entier.chiffreDAffaires, soinsRembourses: entier.soinsRembourses },
    horsExonerees: { chiffreDAffaires: horsExonerees.chiffreDAffaires, soinsRembourses: horsExonerees.soinsRembourses },
    exonerees: (debut, fin) => entier.chiffreDAffaires(debut, fin) - horsExonerees.chiffreDAffaires(debut, fin),
    autres,
  }
}

/** Le jugement, au drapeau de la migration. */
export function jugerLaFranchiseParNature(e: EntreesParNature): JugementParNature {
  return jugerLaFranchiseParNatureSelon(e, NATURES_ET_SEUILS_PROPRES_PREVUS)
}

/** Le jugement, au drapeau `prevus` : baissé (ou les tables absentes), celui d'aujourd'hui à l'octet. */
export function jugerLaFranchiseParNatureSelon(e: EntreesParNature, prevus: boolean): JugementParNature {
  if (e.statut !== 'franchise' || e.recettes === null) return { etat: 'sans_objet' }
  if (e.recettes.etat === 'illisible') return { etat: 'illisible', motif: e.recettes.motif }
  const r = e.recettes
  const commeAujourdHui = (cumul: Periode, soins: Periode) => jugerLaFranchise({
    statut: e.statut, mode: e.mode, aujourdHui: e.aujourdHui, anneesValidees: e.anneesValidees,
    sources: { etat: 'lues', dossierId: r.dossierId, chiffreDAffaires: cumul, soinsRembourses: soins, debutActivite: r.debutActivite },
  })
  if (!prevus || e.natures.etat === 'absentes') {
    // Le chemin de la lecture d'aujourd'hui (lib/seuilsDeLaFranchiseLecture.ts), puis le jugement d'aujourd'hui.
    const c = chiffresDeLaFranchise(r.sources, r.mouvementsDesSoins, r.assujettiTva, e.mode)
    if (!c.ok) return { etat: 'illisible', motif: c.motif }
    return commeAujourdHui(c.chiffreDAffaires, c.soinsRembourses)
  }
  // Des natures lues en partie, ou d'un autre dossier : rien ne se juge (une recette exonérée non retirée ferait dire un
  // dépassement, une activité propre non rangée le jugerait au plafond des autres opérations).
  if (e.natures.etat === 'illisibles') return { etat: 'illisible', motif: e.natures.motif }
  if (e.natures.dossierId !== r.dossierId || e.natures.natures.some((n) => n.dossier_id !== r.dossierId)) {
    return { etat: 'illisible', motif: 'les natures de recette lues ne sont pas celles de ce dossier' }
  }
  const exonerees = new Set(e.natures.natures.filter((n) => n.nature === 'exoneree').map((n) => n.categorie_id))
  const propres = e.natures.seuilsPropres
    ? new Set(e.natures.natures.filter((n) => n.nature === 'activite_propre').map((n) => n.categorie_id))
    : null
  const c = chiffresParNature(r.sources, r.mouvementsDesSoins, exonerees, propres, r.assujettiTva, e.mode)
  if (!c.ok) return { etat: 'illisible', motif: c.motif }
  if (c.autres === null || propres === null) {
    // Le régime général : le jugement d'aujourd'hui sur le cumul hors des catégories dites exonérées ; les soins remboursés dits
    // comme aujourd'hui, les exonérées retirées en plus, sur la période de chaque constat.
    const j = commeAujourdHui(c.horsExonerees.chiffreDAffaires, c.entier.soinsRembourses)
    if (j.etat !== 'jugee' || exonerees.size === 0) return j
    return { ...j, exonereesMarquees: true, constats: j.constats.map((k) => avecLesExonerees(k, c.exonerees)) }
  }
  return jugerAuxSeuilsPropres(e, r.debutActivite, c.horsExonerees, c.autres, c.exonerees, exonerees.size > 0, propres.size > 0)
}

/** La période d'un constat : l'année précédente entière, ou du 1er janvier au jour du dépassement. */
function periodeDuConstat(k: ConstatDeLaFranchise): [string, string] {
  return k.nature === 'annee_precedente' ? [`${k.annee - 1}-01-01`, `${k.annee - 1}-12-31`] : [`${k.annee}-01-01`, k.date]
}

function avecLesExonerees<C extends ConstatParNature>(k: C, exonerees: Periode): C {
  const retirees = exonerees(...periodeDuConstat(k))
  return retirees === 0 ? k : { ...k, exonereesRetirees: retirees }
}

interface Colonne {
  cumul: Periode
  soins: Periode
  /** Les exonérées, dites sur la colonne des autres opérations seule. */
  exonerees: Periode | null
}

function seuilsDe(table: SeuilsDuIBis, colonne: ColonneDuIBis): SeuilsDUneAnnee {
  return colonne === 'activite_propre' ? table.activitePropre : table.autres
}

const COLONNES: readonly ColonneDuIBis[] = ['activite_propre', 'autres']

function jugerAuxSeuilsPropres(
  e: EntreesParNature, debutActivite: DebutDeLaFranchise, horsExonerees: CumulDeLaFranchise, autres: CumulDeLaFranchise,
  exonerees: Periode, exonereesMarquees: boolean, activitePropreMarquee: boolean,
): JugementParNature {
  const colonnes: Record<ColonneDuIBis, Colonne> = {
    // L'activité propre : la différence exacte des deux cumuls du même moteur, soins compris.
    activite_propre: {
      cumul: (d, f) => horsExonerees.chiffreDAffaires(d, f) - autres.chiffreDAffaires(d, f),
      soins: (d, f) => horsExonerees.soinsRembourses(d, f) - autres.soinsRembourses(d, f),
      exonerees: null,
    },
    autres: { cumul: autres.chiffreDAffaires, soins: autres.soinsRembourses, exonerees },
  }
  const complete = <C extends ConstatParNature>(k: C, col: Colonne): C => {
    const [debut, fin] = periodeDuConstat(k)
    const soins = col.soins(debut, fin)
    const retirees = col.exonerees ? col.exonerees(debut, fin) : 0
    return { ...k, ...(soins === 0 ? {} : { soinsRetires: soins }), ...(retirees === 0 ? {} : { exonereesRetirees: retirees }) }
  }
  const debut = debutActivite.etat === 'lu' ? debutActivite.date : null
  const anneeCourante = Number(e.aujourdHui.slice(0, 4))
  const constats: ConstatParNature[] = []
  const anneesNonJugees: number[] = []
  for (const annee of [anneeCourante - 1, anneeCourante]) {
    if (e.anneesValidees.includes(annee)) continue
    const table = SEUILS_DU_I_BIS[annee]
    if (!table) {
      anneesNonJugees.push(annee)
      continue
    }
    // L'année précédente : chaque colonne contre son plafond de base (art. 293 B, I bis, A) — l'une passée, plus de franchise dès
    // le 1er janvier ; l'année du début d'activité, le plafond ajusté (art. 293 D, III ; BOI-TVA-DECLA-40-20, § 40).
    for (const colonne of COLONNES) {
      const col = colonnes[colonne]
      const { base } = seuilsDe(table, colonne)
      const precedente = col.cumul(`${annee - 1}-01-01`, `${annee - 1}-12-31`)
      const prorata = prorataDuSeuil(base, annee - 1, debut)
      if (precedente > (prorata ? prorata.seuilCentimes : base * 100)) {
        const k: ConstatParNature = { nature: 'annee_precedente', annee, colonne, centimes: precedente, seuil: base }
        constats.push(complete(prorata ? { ...k, prorata } : k, col))
      }
    }
    // L'année en cours : le PREMIER jour où l'un des cumuls passe son plafond majoré (art. 293 B, II), l'activité propre d'abord à
    // jour égal ; les recettes encaissées depuis, toutes opérations hors exonérées (TVA-181, TVA-182, comme au régime général).
    const fin = annee < anneeCourante ? `${annee}-12-31` : e.aujourdHui
    let premier: { colonne: ColonneDuIBis; date: string; centimes: number; seuil: number; prorata: ProrataDuSeuil | null } | null = null
    for (const colonne of COLONNES) {
      const { majore } = seuilsDe(table, colonne)
      const prorata = prorataDuSeuil(majore, annee, debut)
      const depasse = premierJourAuDela(colonnes[colonne].cumul, annee, fin, prorata ? prorata.seuilCentimes : majore * 100)
      if (depasse && (premier === null || depasse.date < premier.date)) premier = { colonne, ...depasse, seuil: majore, prorata }
    }
    if (premier) {
      const k: ConstatParNature = {
        nature: 'en_cours_d_annee', annee, colonne: premier.colonne, date: premier.date, centimes: premier.centimes,
        seuil: premier.seuil, jusquAu: fin, depuis: horsExonerees.chiffreDAffaires(premier.date, fin),
      }
      constats.push(complete(premier.prorata ? { ...k, prorata: premier.prorata } : k, colonnes[premier.colonne]))
    }
  }
  return {
    etat: 'jugee', seuils: 'propres', constats, debutActivite, anneesNonJugees, activitePropreMarquee,
    ...(exonereesMarquees ? { exonereesMarquees: true as const } : {}),
  }
}

// ── Les mots ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const DES_OPERATIONS: Readonly<Record<ColonneDuIBis, string>> = {
  activite_propre: 'des opérations de l’activité propre',
  autres: 'des autres opérations',
}

/** Le plafond tel que la phrase le dit : entier, ou ajusté à l'année du début d'activité, au centime (la règle d'aujourd'hui). */
function seuilDit(k: ConstatParNature): string {
  if (!k.prorata) return `du seuil de ${formatMoney(k.seuil)}`
  return `du seuil de ${formatMoney(k.prorata.seuilCentimes / 100)} (${formatMoney(k.seuil)} ajusté aux ${k.prorata.jours} jours `
    + `d’activité depuis le début du ${formatDate(k.prorata.debut)}, art. 293 D, III du CGI)`
}

function exonereesDites(k: ConstatParNature): string {
  if (k.exonereesRetirees === undefined) return ''
  return ` Ce cumul est compté hors des recettes des catégories que le cabinet dit exonérées (`
    + `${formatMoney(k.exonereesRetirees / 100)}) : des opérations exonérées, que le chiffre d’affaires de l’art. 293 D, I du CGI exclut.`
}

function soinsDitsAuxSeuilsPropres(k: ConstatParNature): string {
  if (k.soinsRetires === undefined) return ''
  return ` Ce cumul est compté hors des crédits du relevé associés à des paiements de l’assurance maladie (`
    + `${formatMoney(k.soinsRetires / 100)}) : des soins remboursés, exonérés (art. 261, 4, 1° du CGI), que le chiffre `
    + `d’affaires de l’art. 293 D exclut (BOI-TVA-DECLA-40-10-10, § 230).`
}

function phraseAuxSeuilsPropres(k: ConstatParNature, colonne: ColonneDuIBis): string {
  const des = DES_OPERATIONS[colonne]
  if (k.nature === 'annee_precedente') {
    return `Recettes de ${k.annee - 1} ${des} : ${formatMoney(k.centimes / 100)}, au-delà ${seuilDit(k)} — la franchise `
      + `ne s’applique plus depuis le 1er janvier ${k.annee} (art. 293 B, I bis du CGI).`
  }
  return `Recettes de ${k.annee} ${des} : le cumul depuis le 1er janvier passe au-delà ${seuilDit(k)} le ${formatDate(k.date)} `
    + `(${formatMoney(k.centimes / 100)}) — l’un des plafonds passé, la TVA est due sur les opérations à compter de ce jour `
    + `(art. 293 B, II du CGI). Recettes encaissées du ${formatDate(k.date)} au ${formatDate(k.jusquAu)} inclus, toutes `
    + `opérations confondues : ${formatMoney(k.depuis / 100)} ; celles de prestations rendues avant le ${formatDate(k.date)} ne `
    + `sont pas soumises à la TVA (BOI-TVA-DECLA-40-10-20, § 160).`
}

/** Un constat dit : celui d'aujourd'hui au régime général (les exonérées retirées dites après), sa colonne aux seuils propres. */
export function phraseDuConstatParNature(k: ConstatParNature): string {
  if (k.colonne === undefined) return phraseDuConstat(k) + exonereesDites(k)
  return phraseAuxSeuilsPropres(k, k.colonne) + soinsDitsAuxSeuilsPropres(k) + exonereesDites(k)
}

export const RESERVES_DES_NATURES = 'Recettes encaissées, comptées comme l’onglet Estimation, hors des catégories que le cabinet '
  + 'dit exonérées : à confronter au chiffre d’affaires de l’art. 293 D du CGI, qui exclut aussi les cessions de biens '
  + 'd’investissement ; les recettes d’une catégorie sans nature, les ventes facturées et les écritures libres y restent comptées. '
  + 'Avocats, auteurs et artistes-interprètes ont leurs propres seuils (art. 293 B, I bis) : la case « profession à seuils '
  + 'propres » les fait juger.'

/** Ce que les seuils propres jugent, aux montants de la table d'une année. */
export function reserveDesSeuilsPropres(s: SeuilsDuIBis): string {
  return `Seuils propres des avocats, auteurs et artistes-interprètes (art. 293 B, I bis du CGI ; ceux du I ne leur sont pas `
    + `applicables, BOI-TVA-DECLA-40-10-10, § 140) : les recettes des catégories dites « activité propre » — l’activité `
    + `réglementée de l’avocat, la livraison de ses œuvres et la cession de ses droits par l’auteur, l’exploitation de ses droits `
    + `par l’artiste-interprète — se jugent à ${formatMoney(s.activitePropre.base)} l’année précédente et `
    + `${formatMoney(s.activitePropre.majore)} l’année en cours, toutes les autres (catégories sans nature, ventes facturées, `
    + `écritures libres) à ${formatMoney(s.autres.base)} et ${formatMoney(s.autres.majore)}. Recettes encaissées, comptées comme `
    + `l’onglet Estimation, hors des catégories dites exonérées : à confronter au chiffre d’affaires de l’art. 293 D du CGI, qui `
    + `exclut aussi les cessions de biens d’investissement. ${RESERVE_DES_RECETTES_SANS_CATEGORIE}`
}

/** TVA4Q1-Q3 (A), réponse du cabinet du 08/12/2026 : garder les recettes sans catégorie aux autres opérations, et le dire dans le
 *  texte du point — elles peuvent y annoncer un dépassement à tort. */
export const RESERVE_DES_RECETTES_SANS_CATEGORIE = 'Les ventes facturées et les écritures libres ne portent pas de catégorie : '
  + 'elles se jugent aux seuils des autres opérations, même celles de l’activité propre, et peuvent y faire annoncer un dépassement '
  + 'à tort — à vérifier, pour un dossier dont les ventes passent par ses factures.'

export const RESERVE_SANS_ACTIVITE_PROPRE = 'Aucune catégorie n’est dite « activité propre » : toutes les recettes se jugent aux '
  + 'seuils des autres opérations.'

/** Les années ni validées ni dans la table du I bis, dites : le silence n'y prouve rien. */
export function reserveDesAnneesNonJugees(annees: readonly number[]): string {
  const une = annees.length < 2
  return `Les seuils propres de ${annees.join(' et ')} ne sont pas dans la table de l’application (l’article a changé le `
    + `1er mars 2025) : ${une ? 'cette année ne se juge' : 'ces années ne se jugent'} pas ici.`
}

/** La réserve du début d'activité, par la règle d'aujourd'hui (lib/seuilsDeLaFranchise.ts, `detailDeLaFranchise`). */
function reserveDuDebut(debutActivite: DebutDeLaFranchise, constats: readonly ConstatParNature[]): string {
  return debutActivite.etat === 'lu' && debutActivite.date !== null
    ? (constats.some((k) => k.prorata) ? ` ${RESERVE_DU_PRORATA}` : '')
    : ` ${reserveSurLeDebut(debutActivite)}`
}

/** Le détail du point : chaque constat, puis les réserves. Indéfini sans constat. Au régime général sans nature exonérée, le
 *  détail d'aujourd'hui, mot pour mot. */
export function detailParNature(j: JugementParNature): string | undefined {
  if (j.etat !== 'jugee' || j.constats.length === 0) return undefined
  const constats = j.constats.map(phraseDuConstatParNature).join(' ')
  if (j.seuils !== 'propres') {
    if (!j.exonereesMarquees) return detailDeLaFranchise({ etat: 'jugee', seuils: j.seuils, constats: j.constats, debutActivite: j.debutActivite })
    const regime = j.seuils === 'ensemble' ? RESERVE_DE_L_ENGAGEMENT : RESERVE_DE_LA_TRESORERIE
    return `${constats} ${RESERVES_DES_NATURES} ${regime}${reserveDuDebut(j.debutActivite, j.constats)}`
  }
  const table = SEUILS_DU_I_BIS[j.constats[0].annee]
  const sansActivite = j.activitePropreMarquee ? '' : ` ${RESERVE_SANS_ACTIVITE_PROPRE}`
  const nonJugees = j.anneesNonJugees.length > 0 ? ` ${reserveDesAnneesNonJugees(j.anneesNonJugees)}` : ''
  return `${constats} ${reserveDesSeuilsPropres(table)}${sansActivite}${reserveDuDebut(j.debutActivite, j.constats)}${nonJugees}`
}

/** Le nombre de constats ; zéro sans objet ou sur une lecture partielle (le point se tait). */
export function nombreDeConstatsParNature(j: JugementParNature): number {
  return j.etat === 'jugee' ? j.constats.length : 0
}

/** L'exercice du premier constat, pour que le bouton du point règle l'en-tête. */
export function exerciceParNature(j: JugementParNature): number | undefined {
  return j.etat === 'jugee' && j.constats.length > 0 ? j.constats[0].annee : undefined
}
