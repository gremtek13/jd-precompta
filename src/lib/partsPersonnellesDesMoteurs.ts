// LA PART PERSONNELLE D'UNE PIÈCE, LUE PAR LES MOTEURS (conception 64, § 8, point 2). La part se pose sur la pièce
// (`pieces.part_personnelle_centimes`, la préparée `part_personnelle_des_pieces`) et se calcule par lib/partNonDeductible.ts ;
// ce module la PASSE aux moteurs — la 2035, la situation intermédiaire, l'estimation, la CA3 — par un paramètre OBLIGATOIRE de
// chacun, jamais par un défaut : un appelant qui l'oublierait déduirait la part personnelle d'un repas ou d'un téléphone, une
// charge plausible et fausse sur une déclaration signée. Le compilateur le refuse, et une absence se DIT
// (`PARTS_PERSONNELLES_ABSENTES`, l'état du drapeau baissé : chaque moteur rend alors, au centime et à la clé près, ce qu'il
// rendait hier). Une lecture des pièces sans la colonne, le drapeau levé, ne prouve pas qu'aucune part n'existe : elle rend
// null, et l'appelant n'appelle pas le moteur (« une colonne absente n'est pas une colonne nulle »).
//
// LA RÈGLE D'ARRONDI, SUR LE CUMUL. La part se partage UNE fois, sur la pièce entière (`partageDeLaPiece` : la TVA
// professionnelle au centime le plus proche, la moitié vers la part personnelle, H7) ; la charge déductible qui en sort se
// répartit ensuite par date de paiement comme le montant d'hier (`centimesParDateSelon`, lib/rattachement.ts) : chaque date
// prend sa fraction arrondie au centime, la dernière le reste. Le cumul des exercices d'une pièce payée sur deux années fait
// donc EXACTEMENT sa charge déductible, et la part personnelle, ce que l'écriture d'hier porte en plus, exactement la sienne.
import { formatDate, formatMoney } from './format'
import { montantRetenu, tvaVentilee } from './montantRetenu'
import { accorder } from './pluriel'
import { PART_NON_DEDUCTIBLE_PREVUE, partageDeLaPiece } from './partNonDeductible'
import type { Piece } from './types'

// Les parts du dossier : ABSENTES (le drapeau baissé — rien ne change), ou LUES en entier, par pièce, en centimes TTC, signées
// comme la pièce ; une pièce sans part n'y est pas.
export type PartsPersonnelles =
  | { readonly etat: 'absentes' }
  | { readonly etat: 'lues'; readonly parPiece: ReadonlyMap<string, number> }

export const PARTS_PERSONNELLES_ABSENTES: PartsPersonnelles = { etat: 'absentes' }

// Ce que dit un écran qui ne calcule pas, faute d'avoir lu la colonne (le drapeau levé, la lecture d'avant la migration).
export const MOTIF_DES_PARTS_PERSONNELLES =
  'La part personnelle des pièces n’a pas été lue : le calcul ne se fait pas sans elle, une charge personnelle y serait déduite.'

/**
 * Les parts des pièces lues, selon l'état du drapeau (`prevue`) : absentes drapeau baissé ; drapeau levé, nulles dès qu'une
 * pièce n'a pas la colonne (non lue, jamais « sans part »). Les deux états se jouent par test, la constante restant baissée.
 */
export function partsPersonnellesSelon(
  pieces: readonly Pick<Piece, 'id' | 'part_personnelle_centimes'>[],
  prevue: boolean,
): PartsPersonnelles | null {
  if (!prevue) return PARTS_PERSONNELLES_ABSENTES
  const parPiece = new Map<string, number>()
  for (const p of pieces) {
    const centimes = p.part_personnelle_centimes
    if (centimes === undefined) return null
    if (centimes !== null && centimes !== 0) parPiece.set(p.id, centimes)
  }
  return { etat: 'lues', parPiece }
}

/** Les parts que les écrans passent aux moteurs : celles de `partsPersonnellesSelon`, sous le drapeau. */
export function partsPersonnellesPourLesMoteurs(
  pieces: readonly Pick<Piece, 'id' | 'part_personnelle_centimes'>[],
): PartsPersonnelles | null {
  return partsPersonnellesSelon(pieces, PART_NON_DEDUCTIBLE_PREVUE)
}

// Ce qu'un moteur fait d'une pièce : ENTIÈRE (aucune part, ou les parts absentes : le calcul d'hier), PARTAGÉE (la charge
// déductible et la TVA déductible, en centimes, pour la pièce entière), ou REFUSÉE (le partage ne se fait pas sans deviner :
// la pièce ne compte nulle part et se dit, comme une pièce sans montant).
export type PartageDansLesMoteurs =
  | { readonly etat: 'entiere' }
  | {
      readonly etat: 'partagee'
      readonly chargeCentimes: number
      readonly tvaDeductibleCentimes: number
      readonly personnelleCentimes: number
    }
  | { readonly etat: 'refusee'; readonly refus: string }

const ENTIERE: PartageDansLesMoteurs = { etat: 'entiere' }
const enCentimes = (euros: number) => Math.round(euros * 100)

/**
 * Le partage d'une pièce pour les moteurs, sur les montants mêmes que son écriture porte (`montantRetenu`, `tvaVentilee` :
 * le hors taxe lu, sinon le TTC moins la TVA, pour un assujetti ; le TTC sinon). La part personnelle ne va dans aucune case ;
 * la TVA déductible est celle de la part professionnelle (hypothèse H5 de la conception 64).
 */
export function partageDansLesMoteurs(
  piece: Pick<Piece, 'id' | 'montant_ht' | 'montant_tva' | 'montant_ttc'>,
  parts: PartsPersonnelles,
  assujettiTva: boolean,
): PartageDansLesMoteurs {
  if (parts.etat === 'absentes') return ENTIERE
  const personnelleCentimes = parts.parPiece.get(piece.id)
  if (personnelleCentimes === undefined) return ENTIERE
  if (piece.montant_ttc == null) {
    return { etat: 'refusee', refus: 'Le montant TTC de la pièce manque : sa part personnelle ne se retranche de rien.' }
  }
  const ht = montantRetenu(piece, true)
  const partage = partageDeLaPiece({
    htCentimes: ht == null ? null : enCentimes(ht),
    tvaCentimes: assujettiTva ? enCentimes(tvaVentilee(piece, true)) : null,
    ttcCentimes: enCentimes(piece.montant_ttc),
    personnelleCentimes,
    assujettiTva,
  })
  if (!partage.ok) return { etat: 'refusee', refus: partage.refus }
  return {
    etat: 'partagee',
    chargeCentimes: partage.chargeCentimes,
    tvaDeductibleCentimes: partage.tvaDeductibleCentimes,
    personnelleCentimes: partage.personnelleCentimes,
  }
}

// Ce que la 2035 ne compte pas d'une pièce partagée, dans l'exercice : ce que l'écriture de la pièce, composée comme hier (le
// montant retenu entier au compte de sa catégorie), porte EN PLUS de ce que la 2035 compte. Tant que les écritures ne portent
// pas la part au compte de l'exploitant (conception 64, § 8, point 3), la concordance le range en ÉCART DÉCLARÉ, nommé.
export interface PartPersonnelleHorsDeLa2035 {
  piece: Piece
  poste: string
  nature: 'recette' | 'depense'
  compte: string | null
  centimes: number
}

// Une pièce dont la part ne se partage pas : la 2035 ne la compte pas, et le dit (un trou, comme une pièce sans montant).
export interface PartNonPartagee {
  piece: Piece
  refus: string
}

/**
 * PARTNDM-Q4 (B) : les pièces dont la part personnelle ne se partage pas — aucun moteur ne les compte (ni la 2035, ni la
 * situation, ni les repères de l'estimation) — dites sous l'estimation, chacune par sa date et son montant (six au plus), le
 * calcul fait sans elles. Nulle quand il n'y en a pas, ou les parts absentes (le drapeau baissé) : rien ne se dit.
 */
export function phraseDesPartsNonPartagees(
  pieces: readonly Pick<Piece, 'id' | 'date_piece' | 'montant_ht' | 'montant_tva' | 'montant_ttc'>[],
  parts: PartsPersonnelles | null,
  assujettiTva: boolean,
): string | null {
  if (parts === null || parts.etat === 'absentes') return null
  const refusees = pieces.filter((p) => partageDansLesMoteurs(p, parts, assujettiTva).etat === 'refusee')
    .sort((a, b) => (a.date_piece ?? '').localeCompare(b.date_piece ?? '') || a.id.localeCompare(b.id))
  if (refusees.length === 0) return null
  const nommees = refusees.slice(0, 6).map((p) => `${p.date_piece ? formatDate(p.date_piece) : 'sans date'}, ${
    p.montant_ttc === null || p.montant_ttc === undefined ? 'sans montant' : formatMoney(p.montant_ttc)}`).join(' ; ')
  return `${accorder(refusees.length, 'pièce dont la part personnelle ne se partage pas', 'pièces dont la part personnelle ne se partage pas')} (${nommees}${refusees.length > 6 ? ' ; …' : ''}) : ${refusees.length === 1 ? 'elle ne compte' : 'elles ne comptent'} dans aucun repère calculé ici, ni dans la 2035 — l’estimation se fait sans ${refusees.length === 1 ? 'elle' : 'elles'}. La reprendre dans la fiche de la pièce, sous « Part non déductible ».`
}
