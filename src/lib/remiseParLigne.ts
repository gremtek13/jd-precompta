import { calculerLigne, type LigneCalculee } from './montantsFacture'

// LA REMISE PAR LIGNE D'UNE FACTURE (MANQ2-Q3 (A), docs/conceptions/68-remise-par-ligne.md ; RL1, 08/12/2026). Une ligne porte
// une remise, un nombre entier de centimes, et son motif : le HT de la ligne en est net, sa TVA se calcule sur le net (CGI,
// art. 267, II), la facture l'imprime (CGI, ann. II, art. 242 nonies A, I-9° ; C. com., art. L441-9, I) et la facture
// électronique la transmet en remise de ligne (EN 16931, BG-27 : BT-136 le montant, BT-139 le motif ; BT-131 le net).
//
// La base fait ce calcul et ces refus — migration PRÉPARÉE n° 42, `remises_des_lignes`, pas appliquée : `centimes_ligne_remisee`
// (le calcul), `enregistrer_facture` (la forme de la saisie) et la garde `garder_remises_des_lignes` (sur quelle ligne, jusqu'où).
// Ce module en est la jumelle, confrontée par remiseParLigne.test.ts (les mots, au texte de la préparée) et par
// remiseParLigneBatterie.test.ts (le calcul, sur des milliers de lignes que la base a jugées). RIEN ne l'appelle encore : le
// formulaire, l'avoir, l'aperçu, la facture électronique et les lectures le brancheront derrière le drapeau (RL2 à RL5).
//
// LE SENS. La remise est POSITIVE dans le sens du document — celui de `centimes_ligne_facture`, où un avoir, dont les lignes
// s'enregistrent en quantités négatives, se relit en montants positifs —, comme BT-136. Elle se retranche du HT brut de la ligne
// dans ce sens ; dans le sens enregistré (celui de l'en-tête, négatif pour un avoir), le HT d'une ligne d'avoir remisée vaut
// −(brut − remise).

/** La migration `remises_des_lignes` (préparée n° 42) n'est pas en base : aucune lecture ni écriture d'une remise de ligne. */
export const REMISES_DES_LIGNES_PREVUES = false

/** Le plus grand montant de remise que la base reçoit, en centimes (sous 2⁵³ : un nombre du navigateur le tient exactement). */
export const REMISE_MAXIMALE_CENTIMES = 9_000_000_000_000_000

/** Le plus long motif : la règle de la référence d'une ligne. */
export const LONGUEUR_MAXIMALE_DU_MOTIF = 100

/** Le HT et la TVA d'une ligne, en centimes entiers. */
export interface CentimesDeLigne {
  ht: number
  tva: number
}

/** Ce qu'une ligne porte pour son calcul : la remise est absente ou nulle sur une ligne sans remise. */
export interface LigneRemisable {
  quantite: number
  prix_unitaire_ht: number
  taux_tva: number
  remise_centimes?: number | null
}

/** Ce qu'une ligne saisie porte pour ses refus. */
export interface LigneDeRemiseSaisie extends LigneRemisable {
  remise_motif?: string | null
  /** L'acompte qu'une ligne de la facture finale reprend (P5b2). */
  reprise_facture_id?: string | null
}

/** Ce que les refus de la garde lisent de la facture. */
export interface ContexteDesRemises {
  /** Le document est un avoir. */
  avoir: boolean
  /** Une facture d'acompte, une facture tirée d'un devis, ou l'avoir de l'une d'elles. */
  chaineDUnDevis: boolean
  /** Une facture reprise de l'ancien logiciel (`statut = 'importee'`). */
  reprise: boolean
}

// Un zéro négatif (le sens d'un avoir appliqué à zéro) se rend comme zéro.
const sansZeroNegatif = (x: number): number => (x === 0 ? 0 : x)

// La TVA d'un HT en centimes, sur le décimal exact : `calculerLigne` d'une quantité égale au HT en euros, au prix d'un euro, rend
// `round(HT × taux × 0,01)` — le calcul même de la base, le demi éloigné de zéro. `String` écrit un nombre de centimes divisé
// par cent sous son décimal exact à deux chiffres (« 16.03 ») : `calculerLigne` le lit tel quel, en entiers.
function tvaDuHt(htCentimes: number, tauxTva: number): number {
  return Math.round(calculerLigne(htCentimes / 100, 1, tauxTva).montant_tva * 100)
}

/**
 * Le HT et la TVA d'une ligne, en centimes, dans le SENS DU DOCUMENT, nets de sa remise : la jumelle de `centimes_ligne_remisee`.
 * Sans remise (nulle), ceux de `centimes_ligne_facture` — le calcul d'hier, au centime près. Une valeur qui n'est pas un nombre
 * fini, ou une remise qui n'est pas un entier sûr, ne fait pas un montant.
 */
export function centimesDeLaLigneRemisee(
  quantite: number,
  prixUnitaireHt: number,
  tauxTva: number,
  avoir: boolean,
  remiseCentimes: number | null,
): CentimesDeLigne {
  const c = calculerLigne(quantite, prixUnitaireHt, tauxTva)
  if (Number.isNaN(c.montant_ht) || (remiseCentimes !== null && !Number.isSafeInteger(remiseCentimes))) {
    return { ht: Number.NaN, tva: Number.NaN }
  }
  const sens = avoir ? -1 : 1
  // Le brut dans le sens du document : l'arrondi éloigne le demi de zéro dans les deux sens, l'opposé d'un montant arrondi est
  // l'arrondi de l'opposé (la règle de `centimes_ligne_facture`, qui retourne la quantité d'un avoir avant d'arrondir).
  const brut = sens * Math.round(c.montant_ht * 100)
  if (remiseCentimes === null) {
    return { ht: sansZeroNegatif(brut), tva: sansZeroNegatif(sens * Math.round(c.montant_tva * 100)) }
  }
  const net = brut - remiseCentimes
  return { ht: sansZeroNegatif(net), tva: sansZeroNegatif(tvaDuHt(net, tauxTva)) }
}

/** Le HT brut d'une ligne, en centimes, dans le sens du document : celui sur lequel la remise se juge. */
export function brutDuDocument(ligne: Pick<LigneRemisable, 'quantite' | 'prix_unitaire_ht' | 'taux_tva'>, avoir: boolean): number {
  return centimesDeLaLigneRemisee(ligne.quantite, ligne.prix_unitaire_ht, ligne.taux_tva, avoir, null).ht
}

/**
 * Les montants d'une ligne dans le SENS ENREGISTRÉ (celui de l'en-tête : négatifs pour un avoir), en euros, nets de sa remise.
 * Sans remise, exactement ceux de `calculerLigne`.
 */
export function montantsEnregistres(ligne: LigneRemisable, avoir: boolean): LigneCalculee {
  const c = centimesDeLaLigneRemisee(ligne.quantite, ligne.prix_unitaire_ht, ligne.taux_tva, avoir, ligne.remise_centimes ?? null)
  const sens = avoir ? -1 : 1
  return {
    montant_ht: sansZeroNegatif(sens * c.ht) / 100,
    montant_tva: sansZeroNegatif(sens * c.tva) / 100,
    montant_ttc: sansZeroNegatif(sens * (c.ht + c.tva)) / 100,
  }
}

/**
 * L'en-tête d'un document — HT, TVA, TTC, dans le sens enregistré — tel que `garder_montants_a_la_validation` l'attend : la somme
 * des lignes nettes, au centime, en centimes entiers. Sans remise, exactement `calculerTotaux`.
 */
export function totauxRemises(lignes: readonly LigneRemisable[], avoir: boolean): LigneCalculee {
  let ht = 0
  let tva = 0
  for (const l of lignes) {
    const c = centimesDeLaLigneRemisee(l.quantite, l.prix_unitaire_ht, l.taux_tva, avoir, l.remise_centimes ?? null)
    ht += c.ht
    tva += c.tva
  }
  const sens = avoir ? -1 : 1
  return {
    montant_ht: sansZeroNegatif(sens * ht) / 100,
    montant_tva: sansZeroNegatif(sens * tva) / 100,
    montant_ttc: sansZeroNegatif(sens * (ht + tva)) / 100,
  }
}

/** Un nombre de centimes positif en euros, à la française (« 1 234,50 » sans séparateur de milliers : « 1234,50 »), comme la base l'écrit. */
function enEuros(centimes: number): string {
  const s = String(centimes).padStart(3, '0')
  return `${s.slice(0, -2)},${s.slice(-2)}`
}

/** Les mots des refus, ceux de la préparée n° 42 (remiseParLigne.test.ts les y retrouve). */
export const MOTS_DES_REMISES = {
  // `enregistrer_facture`, avant toute écriture, dans la boucle de la provenance de chaque ligne.
  montant: (ligne: number | string) => `Ligne ${ligne} : le montant de la remise est un nombre entier de centimes, d’un centime au moins.`,
  motif: (ligne: number | string) => `Ligne ${ligne} : le motif de la remise tient en un à cent caractères, sans blanc au début ni à la fin.`,
  ensemble: (ligne: number | string) => `Ligne ${ligne} : une remise porte son montant et son motif, l’un avec l’autre.`,
  // La garde `garder_remises_des_lignes`, à l'écriture de chaque ligne.
  reprise: (ligne: number | string) => `Ligne ${ligne} : une ligne qui reprend un acompte ne porte pas de remise.`,
  factureReprise: (ligne: number | string) =>
    `Ligne ${ligne} : une facture reprise de l’ancien logiciel ne porte pas de remise par ligne : son montant hors taxes est déjà net.`,
  devis: (ligne: number | string) =>
    `Ligne ${ligne} : une facture d’acompte, une facture tirée d’un devis et leurs avoirs ne portent pas encore de remise par ligne.`,
  brutNonPositif: (ligne: number | string) =>
    `Ligne ${ligne} : une remise se porte sur une ligne d’un montant positif, jamais sur une ligne nulle ou de réduction.`,
  depasse: (ligne: number | string, remise: string, brut: string) =>
    `Ligne ${ligne} : la remise de ${remise} € dépasse le montant hors taxes de la ligne, ${brut} €.`,
} as const

const BLANCS_DU_BOUT = /^[ \t\n\r]|[ \t\n\r]$/

const posee = (x: unknown): boolean => x !== null && x !== undefined

// La remise telle qu'elle part : JSON écrit `null` d'un nombre qui n'est pas fini (NaN, ±Infinity), et la base lit alors une
// remise absente.
const telleQuEllePart = (x: number | null | undefined): number | null | undefined =>
  typeof x === 'number' && !Number.isFinite(x) ? null : x

/** Le refus de la FORME de la remise d'une ligne (`enregistrer_facture`), ou null. */
function refusDeForme(l: LigneDeRemiseSaisie, numero: number): string | null {
  const r = telleQuEllePart(l.remise_centimes)
  if (posee(r) && !(typeof r === 'number' && Number.isInteger(r) && r >= 1 && r <= REMISE_MAXIMALE_CENTIMES)) {
    return MOTS_DES_REMISES.montant(numero)
  }
  const m = l.remise_motif
  // `char_length` compte des caractères, non des unités UTF-16 : un motif s'étale par ses points de code.
  if (posee(m) && !(typeof m === 'string' && [...m].length >= 1 && [...m].length <= LONGUEUR_MAXIMALE_DU_MOTIF && !BLANCS_DU_BOUT.test(m))) {
    return MOTS_DES_REMISES.motif(numero)
  }
  if (posee(r) !== posee(m)) return MOTS_DES_REMISES.ensemble(numero)
  return null
}

/** Le refus de la garde pour une ligne qui porte une remise, ou null. */
function refusDeLaGarde(l: LigneDeRemiseSaisie, numero: number, contexte: ContexteDesRemises): string | null {
  if (!posee(telleQuEllePart(l.remise_centimes))) return null
  if (posee(l.reprise_facture_id)) return MOTS_DES_REMISES.reprise(numero)
  if (contexte.reprise) return MOTS_DES_REMISES.factureReprise(numero)
  if (contexte.chaineDUnDevis) return MOTS_DES_REMISES.devis(numero)
  const brut = brutDuDocument(l, contexte.avoir)
  if (!(brut > 0)) return MOTS_DES_REMISES.brutNonPositif(numero)
  const remise = l.remise_centimes as number
  if (remise > brut) return MOTS_DES_REMISES.depasse(numero, enEuros(remise), enEuros(brut))
  return null
}

/**
 * Le refus que la base opposerait aux remises de ces lignes, ou null : dans son ordre — la forme de chaque ligne d'abord, dans
 * l'ordre des lignes (`enregistrer_facture`, avant toute écriture), puis la garde de chaque ligne, dans le même ordre (à
 * l'insertion) —, et sous ses mots. Les lignes se numérotent à partir de 1, comme la base les nomme.
 */
export function refusDesRemises(lignes: readonly LigneDeRemiseSaisie[], contexte: ContexteDesRemises): string | null {
  for (const [i, l] of lignes.entries()) {
    const refus = refusDeForme(l, i + 1)
    if (refus) return refus
  }
  for (const [i, l] of lignes.entries()) {
    const refus = refusDeLaGarde(l, i + 1, contexte)
    if (refus) return refus
  }
  return null
}
