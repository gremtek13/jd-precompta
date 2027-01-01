import { clePoste } from './cases2035'
import { formatDate, formatMoney } from './format'
import type { Categorie, Piece } from './types'
import { estFigee } from './validationExercice'
import type { VehiculeAuReelEnBase } from './vehiculesAuReelVue'

// LES PIÈCES DE LOYER D'UN VÉHICULE LOUÉ AUX FRAIS RÉELS NE PORTENT PAS DE PART (VEHLOC-Q1 (B), tranchée par le cabinet le
// 07/12/2026 : « les pièces de loyer ne portent pas de part, une attention le vérifie »).
//
// LA RÈGLE. Une dépense à usage mixte ne se déduit que pour sa part professionnelle (BOI-BNC-BASE-40-10, § 240, la source de
// PARTND). Pour un véhicule loué aux frais réels, la part personnelle des loyers se tire de la LIGNE du véhicule : ses loyers de
// l'année (`vehicules_au_reel.loyers_de_l_annee`, la préparée 28 amendée), au montant que leurs pièces retiennent en charge (TTC
// pour une voiture particulière, VEHLOC2-Q1 (B)), la part non déductible de l'art. 39, 4 du CGI ôtée
// d'abord, et la case CC la réintègre (lib/vehiculesAuReelDeLa2035.ts). Une pièce de loyer qui porterait AUSSI sa part personnelle
// (`pieces.part_personnelle_centimes`, PARTND) la retirerait une seconde fois de la charge.
//
// CE QUI EST NOMMÉ : dans une année qui tient au moins un véhicule LOUÉ aux frais réels, une pièce d'ACHAT validée qui compte (l'appelant
// la choisit), d'un exercice non validé (figé, aucun geste ne l'éteindrait), dont la catégorie range la dépense sous le poste
// « Location de matériel et de mobilier » (ligne 16 de la 2035-A, case BG, où se rangent les loyers d'un véhicule pris en location :
// renvoi (9) de la notice 2035-NOT-SD 2026, référentiel NOT-088), et qui porte une part personnelle. L'année est celle de la date de
// la pièce, ou, en trésorerie, celle de l'un de ses paiements : la 2035 la compte l'année où elle est payée (`paiementsDesPieces` ;
// nl-13#1, relecture du 01/01/2027 — un loyer daté de décembre et payé en janvier d'une année louée se taisait). Des paiements lus en
// partie, ou en engagement, la date seule ; le gel reste jugé sur la date de la pièce. Une pièce sans date se tait. La base ne lie pas une pièce à son véhicule : une autre location (un copieur, un mobilier)
// peut porter sa part à bon droit, et le cabinet seul en juge. Une attention, jamais un préalable ; rien n'est écrit.

/** Le poste de la 2035 où se rangent les loyers d'un véhicule pris en location (ligne 16, case BG). */
export const POSTE_DES_LOCATIONS = 'Location de matériel et de mobilier'

export type PieceDeLoyer = Pick<Piece, 'id' | 'date_piece' | 'type_piece' | 'categorie_id' | 'part_personnelle_centimes'>

/** Une pièce de location qui porte une part personnelle : sa date, sa part (en centimes), sa catégorie. */
export interface LoyerAvecUnePart {
  id: string
  date: string
  partPersonnelle: number
  categorie: string
}

/** Les pièces de location qui portent une part dans une année au véhicule loué aux frais réels, triées par date puis identifiant. */
export function loyersAvecUnePart(entrees: {
  // Les pièces validées QUI COMPTENT : l'appelant les choisit. Sans valeur par défaut.
  pieces: readonly PieceDeLoyer[]
  categories: readonly Pick<Categorie, 'id' | 'libelle' | 'poste_2035'>[]
  // Les véhicules aux frais réels LUS EN ENTIER ; vides quand ils ne le sont pas (l'attention se tait alors).
  vehicules: readonly Pick<VehiculeAuReelEnBase, 'annee' | 'immobilisation_id'>[]
  frontiere: string | null
  // En trésorerie, les paiements de chaque pièce (`paiementsDesPieces`) LUS EN ENTIER ; nuls sinon (en engagement, ou le relevé ou la
  // caisse lus en partie) : l'année se lit alors à la seule date de la pièce. Sans valeur par défaut.
  paiements: ReadonlyMap<string, readonly { date: string }[]> | null
}): LoyerAvecUnePart[] {
  const anneesLouees = new Set(entrees.vehicules.filter((v) => v.immobilisation_id === null).map((v) => v.annee))
  if (anneesLouees.size === 0) return []
  const cleDuPoste = clePoste(POSTE_DES_LOCATIONS)
  const parId = new Map(entrees.categories.map((c) => [c.id, c]))
  const trouves: LoyerAvecUnePart[] = []
  for (const p of entrees.pieces) {
    if (p.type_piece !== 'achat' || p.categorie_id === null || p.date_piece === null) continue
    const part = p.part_personnelle_centimes ?? null
    if (part === null || part <= 0) continue
    const annees = [p.date_piece, ...(entrees.paiements?.get(p.id) ?? []).map((x) => x.date)].map((d) => Number(d.slice(0, 4)))
    if (!annees.some((a) => anneesLouees.has(a))) continue
    const categorie = parId.get(p.categorie_id)
    if (!categorie?.poste_2035 || clePoste(categorie.poste_2035) !== cleDuPoste) continue
    if (estFigee(p.date_piece, entrees.frontiere)) continue
    trouves.push({ id: p.id, date: p.date_piece, partPersonnelle: part, categorie: categorie.libelle })
  }
  return trouves.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
}

export const LIBELLE_LOYERS_DE_VEHICULES_AVEC_UNE_PART = 'pièce[s] de location qui [porte|portent] une part personnelle dans une '
  + 'année au véhicule loué aux frais réels — la part des loyers se tire de la ligne du véhicule'

/** Combien de pièces le détail nomme une à une. */
export const LOYERS_NOMMES = 5

/** La ligne sous le libellé : la règle, le geste, et les premières pièces, sans tiers ni nom de fichier. */
export function detailDesLoyersAvecUnePart(loyers: readonly LoyerAvecUnePart[]): string | undefined {
  if (loyers.length === 0) return undefined
  const nommes = loyers.slice(0, LOYERS_NOMMES).map((l) =>
    `la pièce du ${formatDate(l.date)} (${formatMoney(l.partPersonnelle / 100)} de part personnelle, catégorie « ${l.categorie} »)`)
  const reste = loyers.length - nommes.length
  return 'La part personnelle des loyers d’un véhicule loué aux frais réels se tire des loyers de l’année saisis sur la ligne du '
    + 'véhicule (carte Véhicules de l’onglet Informations) et va en CC ; une pièce de loyer qui porte aussi la sienne la retire une '
    + 'seconde fois (BOI-BNC-BASE-40-10, § 240). Si la pièce est un loyer de ce véhicule, retirez sa part ; si elle loue autre chose, '
    + `rien n’est à faire. Vérifiez : ${nommes.join(' ; ')}${reste > 0 ? ` ; et ${reste} de plus` : ''}.`
}
