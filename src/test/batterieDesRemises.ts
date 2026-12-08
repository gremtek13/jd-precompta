import { TAUX_ADMIS } from '../lib/factureCii'
import { calculerLigne } from '../lib/montantsFacture'
import { entierTire, tirage } from './encaissementsBatterie'

// LA BATTERIE DES LIGNES REMISÉES (RL1, 08/12/2026 ; migration PRÉPARÉE n° 42, `remises_des_lignes`). Le HT et la TVA d'une
// ligne remisée se calculent deux fois : dans l'application (`centimesDeLaLigneRemisee`, src/lib/remiseParLigne.ts) et dans la
// base (`centimes_ligne_remisee`), qui recompte chaque facture par taux et juge son en-tête à la validation. Les deux doivent
// rendre le MÊME centime. Cette batterie tire, d'une graine fixe, des lignes de factures et d'avoirs — les formes de la
// batterie des lignes (src/test/batterieDesLignes.ts) : quantités au quart, au millième, prix au demi-centime, au millionième,
// chacun des taux admis — sans remise (le calcul d'hier, qui doit rester celui de `centimes_ligne_facture`) et remisées : d'un
// centime, du brut entier (la ligne offerte), d'une part tirée du brut, d'un montant choisi pour que la TVA du net tombe au
// demi-centime, et, pour le calcul seul, au-delà du brut (la garde le refuse, la fonction le compte). remiseParLigneBatterie.test.ts
// en fige l'empreinte et celle que la base a rendue ; supabase/essais/batterieDesRemises.mjs la fait juger par une base munie
// de la préparée.

/** La graine du tirage, et le nombre de lignes. */
export const GRAINE_DES_REMISES = 20261208
export const NOMBRE_DE_LIGNES_REMISEES = 10000

export interface LigneRemiseeTiree {
  quantite: number
  prix: number
  taux: number
  avoir: boolean
  /** La remise, en centimes, dans le sens du document ; nulle sur une ligne sans remise. */
  remise: number | null
}

/** Le HT brut d'une ligne dans le sens du document, en centimes : celui de `centimes_ligne_facture`. */
function brut(quantite: number, prix: number, avoir: boolean): number {
  const ht = Math.round(calculerLigne(quantite, prix, 0).montant_ht * 100)
  return avoir ? -ht : ht
}

// Une remise dont le net porte une TVA au demi-centime exact, quand le taux le permet : net × taux × 0,01 = k + ½. Le taux
// s'écrit t = a / 10^d (a entier) ; on cherche un net n ≤ brut tel que n × a ≡ 10^(d+2) / 2 (mod 10^(d+2)).
function remiseAuDemiCentime(brutCentimes: number, taux: number): number | null {
  const [entiere, fraction = ''] = String(taux).split('.')
  const a = Number(entiere + fraction)
  const module = 10 ** (fraction.length + 2)
  const moitie = module / 2
  for (let n = brutCentimes - 1; n >= 1 && n >= brutCentimes - 5000; n -= 1) {
    if ((n * a) % module === moitie) return brutCentimes - n
  }
  return null
}

/**
 * Les lignes de la batterie. Un nombre se fabrique en divisant un entier par une puissance de dix : son écriture décimale la plus
 * courte (celle de `String`, celle que JSON envoie à la base) est le décimal voulu. Un avoir porte ses lignes en quantités
 * négatives, comme l'écran les enregistre.
 */
export function lignesRemiseesTirees(graine = GRAINE_DES_REMISES, nombre = NOMBRE_DE_LIGNES_REMISEES): LigneRemiseeTiree[] {
  const suivant = tirage(graine)
  const entier = (n: number) => entierTire(suivant, n)
  const quantite = (): number => {
    switch (entier(4)) {
      case 0: return 1 + entier(20)
      case 1: return (1 + entier(80)) / 4
      case 2: return (1 + entier(20000)) / 1000
      default: return (1 + entier(99999)) / 10000
    }
  }
  const prix = (): number => {
    switch (entier(5)) {
      case 0: return (1 + entier(999999)) / 100
      case 1: return (10 * entier(100000) + 5) / 1000
      case 2: return (1 + entier(999999)) / 10000
      case 3: return (1 + entier(999999999)) / 1000000
      default: return 1 + entier(5000)
    }
  }
  const lignes: LigneRemiseeTiree[] = []
  while (lignes.length < nombre) {
    const avoir = entier(4) === 0
    const q = quantite()
    // Une ligne de réduction (prix négatif) une fois sur dix : elle n'admet pas de remise, mais le calcul la reçoit.
    const p = entier(10) === 0 ? -prix() : prix()
    const taux = TAUX_ADMIS[entier(TAUX_ADMIS.length)]
    const ligne = { quantite: avoir ? -q : q, prix: p, taux, avoir }
    const b = brut(ligne.quantite, p, avoir)
    let remise: number | null
    switch (entier(8)) {
      case 0:
      case 1:
        remise = null
        break
      case 2:
        remise = 1
        break
      case 3:
        remise = b > 0 ? b : 1 + entier(1000)
        break
      case 4:
        remise = remiseAuDemiCentime(b, taux) ?? (b > 1 ? 1 + entier(b - 1) : 1)
        break
      case 5:
        // Au-delà du brut : le calcul seul (la garde la refuserait).
        remise = Math.max(b, 0) + 1 + entier(10000)
        break
      default:
        remise = b > 1 ? 1 + entier(b - 1) : 1 + entier(100)
    }
    lignes.push({ ...ligne, remise })
  }
  return lignes
}

/** Une ligne écrite comme la base la reçoit : chaque nombre sous son écriture décimale la plus courte. */
export const ligneRemiseeEcrite = (l: LigneRemiseeTiree): string =>
  `${l.quantite}|${l.prix}|${l.taux}|${l.avoir ? 't' : 'f'}|${l.remise ?? 'null'}`
