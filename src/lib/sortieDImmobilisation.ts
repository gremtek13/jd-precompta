import {
  amortissementCumuleCentimes, cumulRepris, dotationDeLExercice, miseEnService, planAmortissement, rang360, type AnnuiteAmortissement,
  type BienAmortissable,
} from './amortissements'
import { anneeDe, formatDate, jourDe, moisDe } from './format'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'

// LA SORTIE D'UNE IMMOBILISATION ET SA PLUS OU MOINS-VALUE PROFESSIONNELLE (conception 63, docs/conceptions/63-sortie-d-une-immobilisation.md).
//
// Un module PUR, en centimes entiers : il calcule, il ne lit rien, n'écrit rien et n'applique aucune option à la place du cabinet.
// Rien ne le branche encore (ni la 2035, ni la 2035-SD, ni l'écran) : la sortie n'existe pas en base (`SORTIE_D_IMMOBILISATION_PREVUE`,
// lib/sortieDImmobilisationEnBase.ts).
//
// LA RÈGLE, ses sources publiques :
// - CGI art. 93 quater, I : les plus et moins-values des éléments d'actif affectés à l'exercice d'une profession non commerciale suivent les
//   articles 39 duodecies à 39 quindecies (BOI-BNC-BASE-30-30-10, § 1).
// - Le résultat est le prix de cession (ou la valeur vénale d'un transfert dans le patrimoine privé) moins la valeur nette comptable : le
//   prix de revient diminué des amortissements pratiqués (notice 2035-NOT-SD 2026, C, « Tableau de détermination des plus-values et
//   moins-values » ; BOI-BNC-BASE-30-20, § 1 et § 70).
// - Un véhicule dont l'amortissement est limité : la valeur nette se calcule avec les amortissements linéaires qui auraient pu être
//   pratiqués SANS limitation sur le prix de revient entier (BOI-BNC-BASE-30-20, § 80 à 110, l'exemple du § 90) ; un bien à usage mixte : la
//   part professionnelle seule du résultat (même BOI, § 10 et § 100 ; la notice, même cadre).
// - Court ou long terme (CGI art. 39 duodecies ; BOI-BNC-BASE-30-30-10, § 20 à 70) : un bien amortissable acquis depuis moins de deux ans,
//   tout à court terme ; détenu depuis deux ans au moins, la plus-value à court terme à hauteur des amortissements DÉDUITS (§ 30 : tous ceux
//   qui ont affecté le bénéfice imposable), à long terme pour l'excédent ; une moins-value d'un bien amortissable, à court terme quelle que
//   soit la durée de détention (§ 40).
// - Les plus et moins-values à court terme d'une année se compensent : la nette à court terme en ligne 35 (CB) de la 2035-B, la moins-value
//   nette en ligne 42 (CK) ; la plus-value nette à long terme en page 1 de la 2035-SD (taxée à 12,8 %, CGI art. 39 quindecies, I-1) — la
//   notice, même cadre, et les deux formulaires 2026 (`public/formulaires/`), lus le 04/12/2026.
// - L'exonération de l'article 151 septies (BOI-BIC-PVMV-40-10-10-20 et -30, auquel renvoie BOI-BNC-BASE-30-30-30-10) : sur les plus-values
//   NETTES de chaque terme, pour une activité exercée depuis au moins cinq ans, totale si la moyenne des recettes HT encaissées des deux années
//   civiles qui précèdent n'excède pas 90 000 €, partielle jusqu'à 126 000 € au taux (126 000 − recettes) / 36 000. Elle se PROPOSE ici, jamais
//   ne s'applique : c'est une décision du déclarant.
//
// CE QUI N'EST PAS ICI, dit plutôt que deviné : l'étalement sur trois ans d'une plus-value nette à court terme (une option), l'imputation
// des moins-values à long terme des dix années passées, les articles 151 septies A, 151 septies B et 238 quindecies (une cession de
// l'activité, un immeuble), le sinistre indemnisé (son étalement à part), un bien non amortissable (le registre n'en tient pas : sa
// moins-value pourrait être à long terme).

/** Comment un bien quitte le registre. */
export type NatureDeLaSortie = 'cession' | 'mise_au_rebut' | 'retrait'

export const LIBELLES_DES_SORTIES: Record<NatureDeLaSortie, string> = {
  cession: 'Cession',
  mise_au_rebut: 'Mise au rebut',
  retrait: 'Reprise dans le patrimoine privé',
}

/** Une fraction exacte : la quote-part professionnelle d'un bien (2/3 dans l'exemple du BOFiP), un taux d'exonération. */
export interface Fraction {
  numerateur: number
  denominateur: number
}

export const ENTIER: Fraction = { numerateur: 1, denominateur: 1 }

/** La part professionnelle d'un bien pour une année (conception 71, la préparée 65 : `parts_professionnelles_des_biens`), ce que
 *  la sortie en lit. */
export interface PartDUneAnneeDUnBien {
  immobilisation_id: string
  annee: number
  part_pro_numerateur: number
  part_pro_denominateur: number
}

/** Les parts des biens, année par année, en DERNIER paramètre OBLIGATOIRE de `plusEtMoinsValuesPourLa2035` : lues en entier, ou
 *  leur absence, qui se DIT (l'état du drapeau baissé `PART_PROFESSIONNELLE_DES_BIENS_PREVUE`, lib/partProfessionnelleDesBiens.ts :
 *  la sortie d'hier, au centime près). Les parts du module la satisfont telles quelles. */
export type PartsDesAnneesDesBiens =
  | { etat: 'absentes' }
  | { etat: 'lues'; parts: readonly PartDUneAnneeDUnBien[] }

// CE QUE LA SORTIE DEMANDE. Aucun champ n'a de défaut : un appelant qui oublie le plafond d'un véhicule ou sa quote-part ferait une
// plus-value fausse sans rien dire.
export interface SortieAJuger {
  bien: BienAmortissable
  nature: NatureDeLaSortie
  /** La date de la cession, du rebut ou du retrait. */
  date: string
  /** Le prix de cession net des frais de cession ; la valeur vénale d'un retrait ; ce que rapporte un rebut (0 sinon). Nul : à saisir. */
  prixCentimes: number | null
  /** La part de l'usage professionnel ; `ENTIER` sans usage privé. */
  quotePart: Fraction
  /** La base amortissable fiscalement admise (un véhicule de tourisme, CGI art. 39, 4), en centimes ; nulle sans limitation. */
  baseDeductibleCentimes: number | null
  /** Les années où le barème kilométrique a couvert l'amortissement du bien (hypothèse H3 : réputé déduit). */
  anneesSousBareme: readonly number[]
  /** La part DÉDUITE du cumul repris (EXP58-Q5) ; nulle quand elle n'est pas dite. Demandée seulement quand elle compte (voir plus bas). */
  deduitsDuCumulReprisCentimes: number | null
}

export interface SortieDUnBien {
  nature: NatureDeLaSortie
  date: string
  annee: number
  /** Colonne 1 du cadre II : le prix de revient, la valeur du registre. */
  valeurOrigine: number
  /** La dotation de l'année de sortie, pratiquée, du 1er janvier (ou de la mise en service) à la veille de la sortie. */
  dotationDeLAnnee: number
  /** Colonne 2 : les amortissements pratiqués jusqu'à la veille de la sortie, sans limitation. */
  amortissementsPratiques: number
  /** Colonne 3. */
  valeurNette: number
  /** Colonne 4. */
  prix: number
  /** Le prix moins la valeur nette, le bien entier. */
  resultatDuBien: number
  /** La part professionnelle : ce qui se déclare. */
  resultat: number
  /** Les amortissements déduits ; nuls quand le partage n'en a pas besoin et qu'ils ne se savent pas (un cumul repris non dit). */
  amortissementsDeduits: number | null
  detenuDepuisDeuxAnsAuMoins: boolean
  /** Colonne 5, signée. */
  courtTerme: number
  /** Colonne 6 : jamais négative, le registre ne tenant que des biens amortissables. */
  longTerme: number
}

export type JugementDeLaSortie = { sortie: SortieDUnBien; refus: null } | { sortie: null; refus: string }

// Le quotient de deux entiers arrondi au plus proche, le demi vers l'extérieur : une plus et une moins-value s'arrondissent de même.
function arrondi(numerateur: bigint, denominateur: bigint): bigint {
  const negatif = (numerateur < 0n) !== (denominateur < 0n)
  const n = numerateur < 0n ? -numerateur : numerateur
  const d = denominateur < 0n ? -denominateur : denominateur
  const q = (2n * n + d) / (2n * d)
  return negatif ? -q : q
}

const estUneDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d)
const estDesCentimes = (n: number | null) => n != null && Number.isSafeInteger(n) && n >= 0

// Deux ans « au moins », de date à date : le même jour deux ans plus tard ; un 29 février donne le 1er mars (hypothèse H5).
export function deuxAnsApres(date: string): string {
  const a = anneeDe(date) + 2
  const m = moisDe(date)
  const j = jourDe(date)
  const bissextile = (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0
  if (m === 2 && j === 29 && !bissextile) return `${a}-03-01`
  return `${a}${date.slice(4)}`
}

// Le rang du dernier jour amorti : la VEILLE de la sortie. Le BOFiP compte cinq mois en N+3 pour une cession au 1er juin (BOI-BNC-BASE-30-20,
// § 90) : le jour de sortie n'est pas amorti, comme le jour de mise en service l'est (`amortissementCumuleCentimes`) — une année pleine fait
// 360 jours. En 30/360, une sortie un 31 vaut une sortie un 30 (hypothèse H1).
const rangDeLaVeille = (date: string) => rang360(date) - 1

export function refusDeLaSortie(s: SortieAJuger): string | null {
  const { bien } = s
  if (!estUneDate(s.date)) return 'Donnez la date de sortie du bien.'
  if (s.date < bien.date_acquisition) {
    return `La sortie, le ${formatDate(s.date)}, précède l’acquisition du bien, le ${formatDate(bien.date_acquisition)}.`
  }
  const repris = cumulRepris(bien)
  if (repris && s.date <= repris.au) {
    return `La sortie, le ${formatDate(s.date)}, n’est pas après le cumul repris du bien, arrêté au ${formatDate(repris.au)} : `
      + 'le bien serait sorti avant la reprise du dossier.'
  }
  if (s.prixCentimes == null) {
    return s.nature === 'retrait'
      ? 'Saisissez la valeur vénale du bien au jour de son retrait : elle tient lieu de prix.'
      : s.nature === 'cession' ? 'Saisissez le prix de cession, net des frais de cession.' : 'Saisissez ce que rapporte la mise au rebut (0 si rien).'
  }
  if (!estDesCentimes(s.prixCentimes)) return 'Le prix se saisit en centimes entiers, positif ou nul.'
  const { numerateur, denominateur } = s.quotePart
  if (!Number.isSafeInteger(numerateur) || !Number.isSafeInteger(denominateur) || numerateur <= 0 || denominateur <= 0 || numerateur > denominateur) {
    return 'La quote-part professionnelle est une fraction de l’usage, plus que rien et au plus le tout.'
  }
  if (s.baseDeductibleCentimes != null && (!estDesCentimes(s.baseDeductibleCentimes) || s.baseDeductibleCentimes === 0)) {
    return 'La base amortissable admise d’un véhicule se saisit en centimes entiers, positive.'
  }
  if (s.deduitsDuCumulReprisCentimes != null) {
    if (!repris) return 'Ce bien ne porte pas de cumul repris : il n’a pas de part déduite à dire.'
    if (!estDesCentimes(s.deduitsDuCumulReprisCentimes) || BigInt(s.deduitsDuCumulReprisCentimes) > repris.centimes) {
      return 'La part déduite du cumul repris se saisit en centimes entiers, de zéro au cumul repris.'
    }
  }
  return null
}

// `a / b` au centime le plus proche, la moitié exacte vers le BAS, pour des entiers positifs : le déductible d'une année que la part
// du bien partage (conception 71, R2 — `partsSelonLaFraction`, lib/plafondDuVehicule.ts, la même règle : on ne déduit jamais un
// demi-centime que la règle ne donne pas).
function auCentimeLaMoitieVersLeBas(a: bigint, b: bigint): bigint {
  const q = a / b
  return 2n * (a % b) > b ? q + 1n : q
}

// LES AMORTISSEMENTS DÉDUITS jusqu'à la veille de la sortie. Année par année, la dotation pratiquée × la part admise (la base plafonnée sur la
// valeur, sauf une année sous le barème — H3) × la quote-part, arrondie au centime : l'exemple du BOFiP (§ 90) les compte ainsi, 110 + 1 980
// + 1 980 + 825 = 4 895 €. Les années d'un cumul repris : sa part déduite dite, sinon le cumul lui-même quand rien ne le réduit (H4), sinon
// rien ne se sait (nul).
// Une année qui porte sa PART PROFESSIONNELLE (conception 71, R6) la prend au lieu de la quote-part de la sortie, au centime de la 2035
// de cette année (la moitié vers le bas) : les déduits sont alors exactement ce que ses 2035 ont déduit. Une part d'usage mixte d'une
// année couverte par le cumul repris ne s'y applique pas : sans la part déduite de ce cumul dite, rien ne se sait (nul), le refus d'hier
// d'un cumul repris mixte. Sans parts (`sortieDUnBien`), le calcul d'hier, au centime près.
// Le détail année par année (MIXTE3-Q1 (A), tranchée par le cabinet le 21/12/2026 : la quote-part et son calcul se disent avant le
// clic) est ce calcul même : `amortissementsDeduits` en est le total, `deduitsAnneeParAnnee` le rend à l'écran.
interface DetailEnCentimes {
  repris: { centimes: bigint; au: string; dite: boolean } | null
  annees: { annee: number; dotation: bigint; baseAdmise: bigint | null; part: Fraction; source: 'annee' | 'sortie'; deduits: bigint }[]
  total: bigint
}

function detailDesDeduits(s: SortieAJuger, partsDesAnnees: ReadonlyMap<number, Fraction>): DetailEnCentimes | null {
  const { bien } = s
  const valeur = BigInt(Math.round(bien.valeur * 100))
  const plafonne = s.baseDeductibleCentimes != null && BigInt(s.baseDeductibleCentimes) < valeur
  const num = BigInt(s.quotePart.numerateur)
  const den = BigInt(s.quotePart.denominateur)
  const repris = cumulRepris(bien)
  const detail: DetailEnCentimes = { repris: null, annees: [], total: 0n }
  let premiere = anneeDe(miseEnService(bien))
  if (repris) {
    const mixteSousLaReprise = [...partsDesAnnees].some(([a, f]) => a <= anneeDe(repris.au) && f.numerateur !== f.denominateur)
    if (s.deduitsDuCumulReprisCentimes != null) detail.repris = { centimes: BigInt(s.deduitsDuCumulReprisCentimes), au: repris.au, dite: true }
    else if (!plafonne && num === den && !mixteSousLaReprise && !s.anneesSousBareme.some((a) => a <= anneeDe(repris.au))) {
      detail.repris = { centimes: repris.centimes, au: repris.au, dite: false }
    } else return null
    detail.total = detail.repris.centimes
    premiere = Math.max(premiere, anneeDe(repris.au) + 1)
  }
  const fin = rangDeLaVeille(s.date)
  for (let annee = premiere; annee <= anneeDe(s.date); annee++) {
    const avant = amortissementCumuleCentimes(bien, rang360(`${annee - 1}-12-31`))
    const apres = amortissementCumuleCentimes(bien, Math.min(rang360(`${annee}-12-31`), fin))
    const dotation = apres - avant
    if (dotation <= 0n) continue
    const limitee = plafonne && !s.anneesSousBareme.includes(annee)
    const admise = limitee ? BigInt(s.baseDeductibleCentimes!) : valeur
    const part = partsDesAnnees.get(annee)
    const deduits = part === undefined
      ? arrondi(dotation * admise * num, valeur * den)
      : auCentimeLaMoitieVersLeBas(dotation * admise * BigInt(part.numerateur), valeur * BigInt(part.denominateur))
    detail.annees.push({ annee, dotation, baseAdmise: limitee ? admise : null, part: part ?? s.quotePart, source: part === undefined ? 'sortie' : 'annee', deduits })
    detail.total += deduits
  }
  return detail
}

function amortissementsDeduits(s: SortieAJuger, partsDesAnnees: ReadonlyMap<number, Fraction>): bigint | null {
  return detailDesDeduits(s, partsDesAnnees)?.total ?? null
}

/** Une année des amortissements déduits d'une sortie, telle que le calcul la compte : la dotation pratiquée (jusqu'à la veille de la
 *  sortie, l'année de la sortie), la base admise d'un véhicule quand elle limite l'année (sinon nulle), la part qui la partage — la
 *  part professionnelle de l'année (`annee`), sinon la quote-part de la sortie (`sortie`, MIXTE2-Q2 (A)) — et ce qui s'en déduit. */
export interface AnneeDesDeduits {
  annee: number
  dotation: number
  baseAdmise: number | null
  part: Fraction
  source: 'annee' | 'sortie'
  deduits: number
}

/** Les amortissements déduits d'une sortie, année par année, en centimes : `total` est `amortissementsDeduits` du jugement. */
export interface DetailDesDeduits {
  /** La part déduite d'un cumul repris : dite par le cabinet, sinon le cumul lui-même ; nulle sans cumul repris. */
  repris: { centimes: number; au: string; dite: boolean } | null
  annees: AnneeDesDeduits[]
  total: number
}

/** Le détail des amortissements déduits d'une sortie que `sortieDUnBienAvecSesParts` juge (MIXTE3-Q1 (A)) ; nul quand ils ne se
 *  savent pas (un cumul repris limité, mixte ou sous le barème, sans sa part déduite dite) ou que la sortie ne se juge pas. */
export function deduitsAnneeParAnnee(s: SortieAJuger, partsDesAnnees: ReadonlyMap<number, Fraction>): DetailDesDeduits | null {
  if (sortieDUnBienAvecSesParts(s, partsDesAnnees).refus !== null) return null
  const d = detailDesDeduits(s, partsDesAnnees)
  if (d === null) return null
  return {
    repris: d.repris && { centimes: Number(d.repris.centimes), au: d.repris.au, dite: d.repris.dite },
    annees: d.annees.map((a) => ({ ...a, dotation: Number(a.dotation), baseAdmise: a.baseAdmise === null ? null : Number(a.baseAdmise), deduits: Number(a.deduits) })),
    total: Number(d.total),
  }
}

/** La sortie d'un bien : ce qu'elle amortit encore, sa valeur nette, sa plus ou moins-value et son partage — ou pourquoi elle ne se juge pas. */
export function sortieDUnBien(s: SortieAJuger): JugementDeLaSortie {
  return jugerLaSortie(s, AUCUNE_PART)
}

const AUCUNE_PART: ReadonlyMap<number, Fraction> = new Map()

/** Le refus d'une part d'année mal dite (la contrainte de la préparée 65 la tient en base : défensif). */
export const REFUS_D_UNE_PART_DE_L_ANNEE = 'La part professionnelle d’une année du bien n’est pas une fraction de l’usage, plus que rien et au plus le tout.'

/** La sortie d'un bien dont des années portent leur part professionnelle (conception 71, R6) : ses amortissements déduits se
 *  comptent à la part de chaque année qui en porte une ; le résultat reste à la quote-part de la sortie (MIXTE2-Q3 (A)). Sans
 *  part, `sortieDUnBien` au centime près. */
export function sortieDUnBienAvecSesParts(s: SortieAJuger, partsDesAnnees: ReadonlyMap<number, Fraction>): JugementDeLaSortie {
  for (const f of partsDesAnnees.values()) {
    if (!Number.isSafeInteger(f.numerateur) || !Number.isSafeInteger(f.denominateur) || f.numerateur <= 0 || f.denominateur <= 0
      || f.numerateur > f.denominateur) return { sortie: null, refus: REFUS_D_UNE_PART_DE_L_ANNEE }
  }
  return jugerLaSortie(s, partsDesAnnees)
}

/** Les parts d'un bien, par année ; nulle quand une année en porte deux (la contrainte d'unicité la tient en base : défensif). */
export function partsDesAnneesDuBien(parts: PartsDesAnneesDesBiens, immobilisationId: string): ReadonlyMap<number, Fraction> | null {
  const m = new Map<number, Fraction>()
  if (parts.etat === 'absentes') return m
  for (const p of parts.parts) {
    if (p.immobilisation_id !== immobilisationId) continue
    if (m.has(p.annee)) return null
    m.set(p.annee, { numerateur: p.part_pro_numerateur, denominateur: p.part_pro_denominateur })
  }
  return m
}

/** Le refus d'un bien qui porte deux parts la même année. */
export const REFUS_DE_DEUX_PARTS_D_UNE_ANNEE = 'Ce bien porte deux parts professionnelles pour la même année : relire le registre avant de déclarer.'

function jugerLaSortie(s: SortieAJuger, partsDesAnnees: ReadonlyMap<number, Fraction>): JugementDeLaSortie {
  const refus = refusDeLaSortie(s)
  if (refus) return { sortie: null, refus }
  const { bien } = s
  const annee = anneeDe(s.date)
  const valeur = BigInt(Math.round(bien.valeur * 100))
  const pratiques = amortissementCumuleCentimes(bien, rangDeLaVeille(s.date))
  const auDebut = amortissementCumuleCentimes(bien, rang360(`${annee - 1}-12-31`))
  const valeurNette = valeur - pratiques
  const prix = BigInt(s.prixCentimes!)
  const resultatDuBien = prix - valeurNette
  const resultat = arrondi(resultatDuBien * BigInt(s.quotePart.numerateur), BigInt(s.quotePart.denominateur))
  const deuxAns = s.date >= deuxAnsApres(bien.date_acquisition)

  let deduits: bigint | null = null
  let courtTerme = resultat
  let longTerme = 0n
  if (resultat > 0n && deuxAns) {
    deduits = amortissementsDeduits(s, partsDesAnnees)
    if (deduits == null) {
      return {
        sortie: null,
        refus: 'Ce bien porte un cumul repris et son amortissement était limité, mixte ou couvert par le barème : dites la part déduite '
          + 'de ce cumul, que l’ancien tableau seul connaît. Elle décide de la part à court terme de la plus-value.',
      }
    }
    courtTerme = resultat < deduits ? resultat : deduits
    longTerme = resultat - courtTerme
  } else {
    deduits = amortissementsDeduits(s, partsDesAnnees)
  }
  return {
    refus: null,
    sortie: {
      nature: s.nature, date: s.date, annee,
      valeurOrigine: Number(valeur),
      dotationDeLAnnee: Number(pratiques - auDebut),
      amortissementsPratiques: Number(pratiques),
      valeurNette: Number(valeurNette),
      prix: Number(prix),
      resultatDuBien: Number(resultatDuBien),
      resultat: Number(resultat),
      amortissementsDeduits: deduits == null ? null : Number(deduits),
      detenuDepuisDeuxAnsAuMoins: deuxAns,
      courtTerme: Number(courtTerme),
      longTerme: Number(longTerme),
    },
  }
}

// ── L'EXERCICE : la compensation, le report à la 2035, le cadre II et l'exonération proposée ──

/** Ce que l'exonération de l'article 151 septies demande ; une absence la tait, dite. */
export interface ConditionsDe151Septies {
  /** Le début de l'activité professionnelle (le début d'activité de l'onglet Cotisations, H6). */
  debutActivite: string | null
  /** Les recettes HT encaissées des deux années civiles qui précèdent, en centimes (H7 : la ligne 4, AD, de leurs 2035). */
  recettesDesDeuxAnnees: readonly [number | null, number | null]
}

export type PropositionDe151Septies =
  | { proposee: true; taux: Fraction; courtTermeExonere: number; longTermeExonere: number; totale: boolean }
  | { proposee: false; motif: string }

export interface LigneDuCadreII {
  libelle: string
  dateAcquisition: string
  dateSortie: string
  valeurOrigine: number
  amortissements: number
  valeurResiduelle: number
  prix: number
  courtTerme: number
  longTerme: number
}

export interface PlusEtMoinsValuesDeLExercice {
  annee: number
  courtTermeNet: number
  longTermeNet: number
  /** Le report à la 2035-B : CB (ligne 35) pour une plus-value nette à court terme, CK (ligne 42) pour une moins-value nette, en positif. */
  report2035B: { case: 'CB' | 'CK'; montant: number } | null
  /** La plus-value nette à long terme, avant toute exonération : la page 1 de la 2035-SD, cadre 2. */
  longTermeAvantExoneration: number
  exoneration151Septies: PropositionDe151Septies
  cadreII: LigneDuCadreII[]
}

// Cinq ans d'activité, de date à date, au 31 décembre de l'année de réalisation — la clôture d'un exercice civil (BOI-BIC-PVMV-40-10-10-20,
// § 150 ; H6). Une cessation d'activité se juge à sa date : le cabinet le dit, l'application ne la connaît pas.
export function cinqAnsDActivite(debut: string, annee: number): boolean {
  return `${anneeDe(debut) + 5}${debut.slice(4)}` <= `${annee}-12-31`
}

const SEUIL_TOTAL = 9_000_000n // 90 000 €
const SEUIL_PARTIEL = 12_600_000n // 126 000 €
const ECART = 3_600_000n // 36 000 €

export function propositionDe151Septies(
  annee: number, courtTermeNet: number, longTermeNet: number, conditions: ConditionsDe151Septies,
): PropositionDe151Septies {
  if (courtTermeNet <= 0 && longTermeNet <= 0) return { proposee: false, motif: 'Aucune plus-value nette : rien à exonérer.' }
  if (conditions.debutActivite == null || !estUneDate(conditions.debutActivite)) {
    return { proposee: false, motif: 'Le début d’activité n’est pas dit : les cinq ans de l’article 151 septies ne se jugent pas.' }
  }
  if (!cinqAnsDActivite(conditions.debutActivite, annee)) {
    return { proposee: false, motif: `L’activité, commencée le ${formatDate(conditions.debutActivite)}, n’a pas cinq ans au 31/12/${annee} : l’article 151 septies ne s’applique pas.` }
  }
  const [r1, r2] = conditions.recettesDesDeuxAnnees
  if (!estDesCentimes(r1) || !estDesCentimes(r2)) {
    return { proposee: false, motif: `Les recettes de ${annee - 2} et de ${annee - 1} ne sont pas toutes deux connues : l’exonération ne se calcule pas.` }
  }
  // La moyenne sans arrondi : la somme des deux années contre le double des seuils.
  const somme = BigInt(r1!) + BigInt(r2!)
  if (somme >= 2n * SEUIL_PARTIEL) return { proposee: false, motif: 'La moyenne des recettes atteint 126 000 € : aucune exonération.' }
  const totale = somme <= 2n * SEUIL_TOTAL
  const num = totale ? 1n : 2n * SEUIL_PARTIEL - somme
  const den = totale ? 1n : 2n * ECART
  const exonere = (pv: number) => (pv > 0 ? Number(arrondi(BigInt(pv) * num, den)) : 0)
  // La fraction réduite, pour la dire à l'écran.
  const pgcd = (a: bigint, b: bigint): bigint => (b === 0n ? a : pgcd(b, a % b))
  const g = pgcd(num, den)
  return {
    proposee: true, totale,
    taux: { numerateur: Number(num / g), denominateur: Number(den / g) },
    courtTermeExonere: exonere(courtTermeNet),
    longTermeExonere: exonere(longTermeNet),
  }
}

/** Les sorties d'une année, compensées, reportées et proposées à l'exonération. Une sortie d'une autre année se refuse. */
export function plusEtMoinsValuesDeLExercice(
  annee: number,
  sorties: readonly { libelle: string; dateAcquisition: string; sortie: SortieDUnBien }[],
  conditions: ConditionsDe151Septies,
): { resultat: PlusEtMoinsValuesDeLExercice; refus: null } | { resultat: null; refus: string } {
  const autre = sorties.find((s) => s.sortie.annee !== annee)
  if (autre) return { resultat: null, refus: `« ${autre.libelle} » sort le ${formatDate(autre.sortie.date)}, hors de l’exercice ${annee}.` }
  const courtTermeNet = sorties.reduce((t, s) => t + s.sortie.courtTerme, 0)
  const longTermeNet = sorties.reduce((t, s) => t + s.sortie.longTerme, 0)
  const ordonnees = [...sorties].sort((a, b) => (a.sortie.date < b.sortie.date ? -1 : a.sortie.date > b.sortie.date ? 1 : 0))
  return {
    refus: null,
    resultat: {
      annee, courtTermeNet, longTermeNet,
      report2035B: courtTermeNet > 0 ? { case: 'CB', montant: courtTermeNet } : courtTermeNet < 0 ? { case: 'CK', montant: -courtTermeNet } : null,
      longTermeAvantExoneration: longTermeNet,
      exoneration151Septies: propositionDe151Septies(annee, courtTermeNet, longTermeNet, conditions),
      cadreII: ordonnees.map(({ libelle, dateAcquisition, sortie }) => ({
        libelle, dateAcquisition, dateSortie: sortie.date,
        valeurOrigine: sortie.valeurOrigine, amortissements: sortie.amortissementsPratiques, valeurResiduelle: sortie.valeurNette,
        prix: sortie.prix, courtTerme: sortie.courtTerme, longTerme: sortie.longTerme,
      })),
    },
  }
}

// ── LES SORTIES DU REGISTRE DANS LES MOTEURS (conception 63, § 6, SORTIE3) ──
//
// Ce que la 2035 reçoit, en DERNIER paramètre OBLIGATOIRE (`calculerDeclaration2035`) : les sorties du dossier LUES EN ENTIER,
// ou leur absence, qui se DIT (`SORTIES_ABSENTES`, l'état du drapeau baissé : la 2035 d'hier, au centime et à la clé près —
// aucune dotation arrêtée, aucun champ de plus). Une lecture partielle ne se passe pas : l'appelant n'appelle pas.
export type SortiesDuRegistre =
  | { etat: 'absentes' }
  | { etat: 'lues'; sorties: readonly SortieEnBase[] }

export const SORTIES_ABSENTES: SortiesDuRegistre = Object.freeze({ etat: 'absentes' as const })

const centimesDeLaBase = (euros: number) => Math.round(euros * 100)

/** La sortie gardée en base, rendue au module : les montants de la base (euros) en centimes entiers. */
export function sortieAJugerDeLaLigne(bien: BienAmortissable, l: SortieEnBase): SortieAJuger {
  return {
    bien, nature: l.nature, date: l.date_sortie, prixCentimes: centimesDeLaBase(l.prix),
    quotePart: { numerateur: l.quote_part_numerateur, denominateur: l.quote_part_denominateur },
    baseDeductibleCentimes: l.base_deductible == null ? null : centimesDeLaBase(l.base_deductible),
    anneesSousBareme: l.annees_sous_bareme,
    deduitsDuCumulReprisCentimes: l.deduits_du_cumul_repris == null ? null : centimesDeLaBase(l.deduits_du_cumul_repris),
  }
}

/**
 * La dotation d'un exercice d'un bien, sa sortie comprise : arrêtée à la VEILLE de la sortie l'année où il sort (H1, SORTIE-Q1 (A) :
 * `rangDeLaVeille` est le seul endroit qui le décide), nulle les années suivantes. Sans sortie, `dotationDeLExercice` lui-même.
 * C'est la dotation dont `sortieDUnBien` tire la valeur nette (`dotationDeLAnnee`) : la case CH et la plus-value disent le même jour.
 */
export function dotationDeLExerciceAvecSortie(bien: BienAmortissable, annee: number, dateSortie: string | null): number {
  if (dateSortie === null) return dotationDeLExercice(bien, annee)
  const veille = rangDeLaVeille(dateSortie)
  const fin = Math.min(rang360(`${annee}-12-31`), veille)
  const debut = Math.min(rang360(`${annee - 1}-12-31`), veille)
  return Number(amortissementCumuleCentimes(bien, fin) - amortissementCumuleCentimes(bien, debut)) / 100
}

/**
 * L'amortissement cumulé d'un bien au soir d'un jour, sa sortie comprise, en centimes : arrêté à la VEILLE de la sortie (`rangDeLaVeille`,
 * comme `dotationDeLExerciceAvecSortie`) ; sans sortie, `amortissementCumuleCentimes` lui-même. Ce que le tableau I de la 2035-SD lit
 * (lib/declaration2035SD.ts) pour que sa colonne 7 redise la case CH, qui s'arrête au même jour.
 */
export function cumulAvecSortieCentimes(bien: BienAmortissable, jour: string, dateSortie: string | null): bigint {
  const rang = rang360(jour)
  return amortissementCumuleCentimes(bien, dateSortie === null ? rang : Math.min(rang, rangDeLaVeille(dateSortie)))
}

/**
 * Le plan d'amortissement que l'onglet Immobilisations montre (12/12/2026) : `planAmortissement` lui-même sans sortie ; avec une
 * sortie, arrêté à sa VEILLE — les années d'avant telles quelles, l'année de la sortie avec la dotation de la 2035
 * (`dotationDeLExerciceAvecSortie`) et le cumul du même jour (`cumulAvecSortieCentimes`), aucune année après. Une sortie après la
 * fin du plan ne change rien. `planAmortissement` garde sa signature (lib/terrainAmorti.ts lit ce plan-ci, la sortie comprise).
 */
export function planAmortissementAvecSortie(bien: BienAmortissable, dateSortie: string | null): AnnuiteAmortissement[] {
  const plan = planAmortissement(bien)
  if (dateSortie === null) return plan
  const anneeSortie = anneeDe(dateSortie)
  const valeur = BigInt(Math.round(bien.valeur * 100))
  return plan.filter((a) => a.annee <= anneeSortie).map((a) => {
    if (a.annee < anneeSortie) return a
    const cumul = cumulAvecSortieCentimes(bien, `${anneeSortie}-12-31`, dateSortie)
    return {
      annee: a.annee, dotation: dotationDeLExerciceAvecSortie(bien, anneeSortie, dateSortie),
      cumul: Number(cumul) / 100, valeurNette: Number(valeur - cumul) / 100,
    }
  })
}

/** La date de sortie d'un bien parmi les sorties lues ; nulle sinon (et toujours, les sorties absentes). */
export function dateDeSortieDuBien(sorties: SortiesDuRegistre, immobilisationId: string): string | null {
  return sorties.etat === 'lues' ? sorties.sorties.find((s) => s.immobilisation_id === immobilisationId)?.date_sortie ?? null : null
}

/** Ce que la 2035 d'un exercice tire de ses sorties : le net de chaque terme, le report en CB ou CK, le cadre II, et les sorties
 *  dont le module refuse le calcul — elles ne comptent pas, CB et CK se taisent, et la validation est retenue. */
export interface PlusEtMoinsValuesDeLa2035 {
  annee: number
  courtTermeNet: number
  longTermeNet: number
  report2035B: { case: 'CB' | 'CK'; montant: number } | null
  cadreII: LigneDuCadreII[]
  refus: { immobilisationId: string; libelle: string; refus: string }[]
  /** L'exonération de l'article 151 septies RETENUE (SORTIE2-Q1 (B)) : nulle quand aucune sortie de l'exercice ne la garde, ou
   *  quand elles ne gardent pas toutes le même taux (chacune est alors refusée : CB et CK se taisent). */
  exoneration: ExonerationRetenue | null
}

/** L'exonération retenue, appliquée aux plus-values nettes de l'exercice au taux gardé, à l'arrondi de la proposition : sa part à
 *  court terme va en CL dont CQ et revient au revenu brut social par DE (`valeursDesCases`) ; sa part à long terme, en page 1 de
 *  la 2035-SD (que l'application n'imprime pas encore : elle se dit). */
export interface ExonerationRetenue {
  taux: Fraction
  courtTermeExonere: number
  longTermeExonere: number
}

/** Le taux gardé avec une sortie (SORTIE2-Q1 (B)) ; nul, non retenue. */
export function tauxRetenuDeLaSortie(l: Pick<SortieEnBase, 'exoneration_numerateur' | 'exoneration_denominateur'>): Fraction | null {
  return l.exoneration_numerateur == null || l.exoneration_denominateur == null
    ? null : { numerateur: l.exoneration_numerateur, denominateur: l.exoneration_denominateur }
}

/** Deux taux égaux comme nombres (1/2 et 2/4), ou tous deux absents. */
export function memeTaux(a: Fraction | null, b: Fraction | null): boolean {
  if (a === null || b === null) return a === b
  return BigInt(a.numerateur) * BigInt(b.denominateur) === BigInt(b.numerateur) * BigInt(a.denominateur)
}

/** Le refus d'un exercice dont les sorties ne gardent pas le même choix : l'exonération porte sur le net de l'exercice. */
export const refusDesExonerationsEnDesaccord = (annee: number) =>
  `Les sorties de ${annee} ne retiennent pas toutes la même exonération de l’article 151 septies (elle porte sur les plus-values `
  + 'nettes de l’exercice) : la même pour toutes, ou aucune.'

const exonereAuTaux = (pv: number, t: Fraction) =>
  (pv > 0 ? Number(arrondi(BigInt(pv) * BigInt(t.numerateur), BigInt(t.denominateur))) : 0)

// La 2035 ne PROPOSE jamais l'exonération : elle ne lit pas ses conditions et ne rend pas la proposition — l'écran de la sortie la
// calcule, sur les conditions qu'il lit. Elle applique celle que le cabinet a RETENUE, gardée avec les sorties de l'exercice (SORTIE2-Q1
// (B), le 07/12/2026, qui remplace SORTIE-Q8 (B) : la case CQ des saisies, dont l'écran reste fermé).
const CONDITIONS_TAIRES: ConditionsDe151Septies = { debutActivite: null, recettesDesDeuxAnnees: [null, null] }

/** Les plus et moins-values d'un exercice, depuis les sorties lues et le registre. `partsDesBiens` (conception 71) : les parts
 *  professionnelles des biens, lues en entier, ou leur absence, dite (`PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES`) — la sortie
 *  d'hier. */
export function plusEtMoinsValuesPourLa2035(
  annee: number,
  immobilisations: readonly (BienAmortissable & { id: string; libelle: string })[],
  sorties: readonly SortieEnBase[],
  partsDesBiens: PartsDesAnneesDesBiens,
): PlusEtMoinsValuesDeLa2035 {
  const jugees: { libelle: string; dateAcquisition: string; sortie: SortieDUnBien }[] = []
  const refus: PlusEtMoinsValuesDeLa2035['refus'] = []
  for (const l of sorties) {
    if (anneeDe(l.date_sortie) !== annee) continue
    const bien = immobilisations.find((i) => i.id === l.immobilisation_id)
    if (!bien) {
      refus.push({ immobilisationId: l.immobilisation_id, libelle: '—', refus: 'Le bien de cette sortie n’est plus au registre.' })
      continue
    }
    const partsDuBien = partsDesAnneesDuBien(partsDesBiens, bien.id)
    const jugement: JugementDeLaSortie = partsDuBien === null ? { sortie: null, refus: REFUS_DE_DEUX_PARTS_D_UNE_ANNEE }
      : partsDesBiens.etat === 'absentes' ? sortieDUnBien(sortieAJugerDeLaLigne(bien, l))
        : sortieDUnBienAvecSesParts(sortieAJugerDeLaLigne(bien, l), partsDuBien)
    if (jugement.refus !== null) refus.push({ immobilisationId: bien.id, libelle: bien.libelle, refus: jugement.refus })
    else jugees.push({ libelle: bien.libelle, dateAcquisition: bien.date_acquisition, sortie: jugement.sortie })
  }
  // SORTIE2-Q1 (B) : le taux retenu, le même pour toutes les sorties de l'exercice ; sinon chacune se refuse (CB et CK se taisent),
  // plutôt qu'un taux choisi à la place du cabinet.
  const delAnnee = sorties.filter((l) => anneeDe(l.date_sortie) === annee)
  const taux = delAnnee.map(tauxRetenuDeLaSortie)
  const accord = taux.every((t) => memeTaux(t, taux[0] ?? null))
  if (!accord) {
    for (const l of delAnnee) {
      if (refus.some((x) => x.immobilisationId === l.immobilisation_id)) continue
      const libelle = immobilisations.find((i) => i.id === l.immobilisation_id)?.libelle ?? '—'
      refus.push({ immobilisationId: l.immobilisation_id, libelle, refus: refusDesExonerationsEnDesaccord(annee) })
    }
  }
  const r = plusEtMoinsValuesDeLExercice(annee, jugees, CONDITIONS_TAIRES)
  // Toutes les sorties passées sont de l'année (le filtre ci-dessus) : le module ne refuse pas.
  const { courtTermeNet, longTermeNet, report2035B, cadreII } = r.resultat!
  const retenu = accord ? taux[0] ?? null : null
  const exoneration = retenu === null ? null
    : { taux: retenu, courtTermeExonere: exonereAuTaux(courtTermeNet, retenu), longTermeExonere: exonereAuTaux(longTermeNet, retenu) }
  return { annee, courtTermeNet, longTermeNet, report2035B, cadreII, refus, exoneration }
}
