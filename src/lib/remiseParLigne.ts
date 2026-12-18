import { lireLaSaisie, POURCENTAGE_DE_REMISE, PRIX_POSITIF } from './saisieDecimale'
import { calculerLigne, type LigneCalculee } from './montantsFacture'

// LA REMISE PAR LIGNE D'UNE FACTURE (MANQ2-Q3 (A), docs/conceptions/68-remise-par-ligne.md ; RL1, 08/12/2026). Une ligne porte
// une remise, un nombre entier de centimes, et son motif : le HT de la ligne en est net, sa TVA se calcule sur le net (CGI,
// art. 267, II), la facture l'imprime (CGI, ann. II, art. 242 nonies A, I-9° ; C. com., art. L441-9, I) et la facture
// électronique la transmet en remise de ligne (EN 16931, BG-27 : BT-136 le montant, BT-139 le motif ; BT-131 le net).
//
// La base fait ce calcul et ces refus — migration n° 42, `remises_des_lignes`, en production depuis le 10/12/2026 (311) : `centimes_ligne_remisee`
// (le calcul), `enregistrer_facture` (la forme de la saisie) et la garde `garder_remises_des_lignes` (sur quelle ligne, jusqu'où).
// Ce module en est la jumelle, confrontée par remiseParLigne.test.ts (les mots, au texte de la préparée) et par
// remiseParLigneBatterie.test.ts (le calcul, sur des milliers de lignes que la base a jugées). Depuis RL2, RL3 et RL5
// (09/12/2026), le formulaire, l'avoir, l'aperçu, le PDF figé et les lectures qui recalculent une ligne le lisent, derrière le
// drapeau : baissé, aucune lecture ne nomme les deux colonnes et aucun écran n'offre de remise — une ligne sans remise se
// calcule ici exactement comme hier. La facture électronique (factureCii.ts, RL4) appelle `centimesDeLaLigneRemisee` par le bloc copié
// plus bas, pour une ligne qui porte une remise.
//
// LE SENS. La remise est POSITIVE dans le sens du document — celui de `centimes_ligne_facture`, où un avoir, dont les lignes
// s'enregistrent en quantités négatives, se relit en montants positifs —, comme BT-136. Elle se retranche du HT brut de la ligne
// dans ce sens ; dans le sens enregistré (celui de l'en-tête, négatif pour un avoir), le HT d'une ligne d'avoir remisée vaut
// −(brut − remise).

/** La migration `remises_des_lignes` (préparée n° 42), en production depuis le 10/12/2026 (311, collée ; RL-migration (A)) : levé, la
 *  remise d'une ligne se lit, se saisit et s'écrit. Baissé, l'état d'hier (aucune lecture ni écriture d'une remise), que les tests
 *  jouent encore par leurs accesseurs tant que son code existe. */
export const REMISES_DES_LIGNES_PREVUES = true

/** Le plus grand montant de remise que la base reçoit, en centimes (sous 2⁵³ : un nombre du navigateur le tient exactement). */
export const REMISE_MAXIMALE_CENTIMES = 9_000_000_000_000_000

/** Le plus long motif : la règle de la référence d'une ligne. */
export const LONGUEUR_MAXIMALE_DU_MOTIF = 100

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

// ── DÉBUT COPIE remiseParLigne ───────────────────────────────────────────────────────────────────────────────────────
// Ce bloc est recopié AU CARACTÈRE PRÈS dans les Edge Functions qui transmettent une facture (superpdp-emit,
// plateforme-agreee), après celui de montantsFacture.ts dont il appelle `calculerLigne` : le générateur de la facture
// électronique (factureCii.ts) y prend le net d'une ligne remisée (BT-131) et sa TVA, le calcul même de la base
// (`centimes_ligne_remisee`), jamais un autre (RL4). `copiesFacturation.test.ts` compare chaque copie à celui-ci et l'exécute.

/** Le HT et la TVA d'une ligne, en centimes entiers. */
export interface CentimesDeLigne {
  ht: number
  tva: number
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
// ── FIN COPIE remiseParLigne ─────────────────────────────────────────────────────────────────────────────────────────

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

/**
 * Ce que le formulaire d'une facture d'acompte ou d'une facture tirée d'un devis dit à la place de la colonne « Remise », qu'il
 * n'offre pas (RL-Q3 (A) ; RL5 bis) : la garde `garder_remises_des_lignes` refuserait toute remise sur la chaîne d'un devis —
 * l'acompte, la facture dont un lien de `devis_factures` dit qu'elle en est tirée (avec ou sans acompte), et leurs avoirs.
 * Les mots de la base (`MOTS_DES_REMISES.devis`), sans le numéro d'une ligne.
 */
export const REMISE_HORS_DE_LA_CHAINE_D_UN_DEVIS =
  'Pas de colonne « Remise » ici : une facture d’acompte, une facture tirée d’un devis et leurs avoirs ne portent pas encore de remise par ligne.'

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
  return refusDesRemisesNumerotees(lignes, contexte, lignes.map((_, i) => i + 1))
}

/**
 * Le même refus, dans le même ordre et sous les mêmes mots, mais chaque ligne nommée par le numéro que l'écran lui donne
 * (`numeros[i]` pour `lignes[i]`, obligatoire) : le formulaire d'une facture nomme la ligne AFFICHÉE, quand une ligne vide qui
 * ne part pas la précède (relecture adverse du 12/12/2026). La base, elle, numérote les lignes qui partent : `refusDesRemises`.
 */
export function refusDesRemisesNumerotees(
  lignes: readonly LigneDeRemiseSaisie[], contexte: ContexteDesRemises, numeros: readonly number[],
): string | null {
  for (const [i, l] of lignes.entries()) {
    const refus = refusDeForme(l, numeros[i])
    if (refus) return refus
  }
  for (const [i, l] of lignes.entries()) {
    const refus = refusDeLaGarde(l, numeros[i], contexte)
    if (refus) return refus
  }
  return null
}

/**
 * Le refus que la base opposerait à la remise de CETTE ligne, ou null — sa forme d'abord, puis la garde —, sous ses mots et le
 * numéro donné : ce que l'écran dit contre la ligne elle-même. Le premier refus du document reste celui de
 * `refusDesRemisesNumerotees`, qui juge la forme de toutes les lignes avant la garde d'aucune.
 */
export function refusDeLaRemiseDeLaLigne(l: LigneDeRemiseSaisie, numero: number, contexte: ContexteDesRemises): string | null {
  return refusDeForme(l, numero) ?? refusDeLaGarde(l, numero, contexte)
}

// ── LA SAISIE D'UNE REMISE (RL3, 09/12/2026 ; RL-Q1 (A) : le montant seul se garde, le pourcentage n'est qu'une aide) ─────────

/** Ce qu'une ligne porte d'une remise : une ligne sans remise porte deux nuls. */
export interface RemiseDeLaLigne {
  remise_centimes: number | null
  remise_motif: string | null
}

export const SANS_REMISE: RemiseDeLaLigne = Object.freeze({ remise_centimes: null, remise_motif: null })

/** Vrai quand la ligne porte une remise. */
export function lignePorteUneRemise(l: { remise_centimes?: number | null }): boolean {
  return l.remise_centimes !== null && l.remise_centimes !== undefined
}

/**
 * Vrai quand une ligne LUE, le drapeau levé, ne porte pas la colonne `remise_centimes` : la base l'a toujours, nulle ou non ;
 * absente, la lecture n'a pas dit la remise, et un calcul la lirait « sans remise » — une colonne absente n'est pas nulle.
 */
export function remiseNonRendue(lignes: readonly object[]): boolean {
  // `undefined` : la clé absente, ou présente sans valeur — la base rend une remise nulle en `null`, jamais en `undefined`.
  return lignes.some((l) => (l as { remise_centimes?: unknown }).remise_centimes === undefined)
}

/** Le motif dit quand une lecture n'a pas rendu la remise d'une ligne. */
export const REMISE_NON_LUE = 'la remise d’une ligne n’est pas lue'

// Un décimal positif écrit en clair (le point ou la virgule), sans signe ni exposant ; null sinon. Le numérateur et la puissance
// de dix qui le divise, en entiers longs.
function decimalPositif(texte: string): { n: bigint; d: bigint } | null {
  const m = /^(\d+)(?:[.,](\d+))?$/.exec(texte.trim())
  if (!m) return null
  const fraction = m[2] ?? ''
  return { n: BigInt(m[1] + fraction), d: 10n ** BigInt(fraction.length) }
}

// Un nombre fini du navigateur écrit en décimal exact : `String` l'écrit sous sa forme la plus courte, l'exposant compris.
function fractionDuNombre(x: number): { n: bigint; d: bigint } | null {
  if (!Number.isFinite(x)) return null
  const [mantisse, exposant = '0'] = String(Math.abs(x)).split('e')
  const [entiere, fraction = ''] = mantisse.split('.')
  const puissance = Number(exposant) - fraction.length
  const n = BigInt(entiere + fraction) * (puissance > 0 ? 10n ** BigInt(puissance) : 1n)
  const d = puissance < 0 ? 10n ** BigInt(-puissance) : 1n
  return { n: x < 0 ? -n : n, d }
}

// n / d arrondi à l'entier, le demi éloigné de zéro (la règle de `round(numeric)`) ; d strictement positif.
function arrondiDuQuotient(n: bigint, d: bigint): number {
  const absolu = n < 0n ? -n : n
  const q = (2n * absolu + d) / (2n * d)
  return Number(n < 0n ? -q : q)
}

/**
 * La remise qu'un pourcentage donne d'un brut, en centimes : `round(brut × pourcentage / 100)`, le demi éloigné de zéro, sur
 * les décimaux exacts. Le pourcentage est une AIDE de saisie (RL-Q1 (A)) : l'écran montre ce montant avant le clic, et n'envoie
 * que lui. NaN pour un brut qui n'est pas un entier sûr ou un pourcentage qui n'est pas un nombre fini.
 */
export function remiseDuPourcentage(brutCentimes: number, pourcentage: number): number {
  const p = fractionDuNombre(pourcentage)
  if (!Number.isSafeInteger(brutCentimes) || p === null) return Number.NaN
  return sansZeroNegatif(arrondiDuQuotient(BigInt(brutCentimes) * p.n, p.d * 100n))
}

/**
 * La remise d'une ligne d'avoir créditée EN PARTIE (RL-Q4 (A)) : celle de la ligne de la facture, au prorata de la quantité
 * créditée, arrondie au centime (le demi éloigné de zéro) — la proposition que l'écran MONTRE et laisse modifier. La quantité
 * entière rend la remise entière, au centime près ; NaN sur une valeur qui ne fait pas un nombre.
 */
export function remiseAuProrata(remiseCentimes: number, quantiteCreditee: number, quantiteDeLaFacture: number): number {
  const q = fractionDuNombre(quantiteCreditee)
  const o = fractionDuNombre(quantiteDeLaFacture)
  if (!Number.isSafeInteger(remiseCentimes) || q === null || o === null || o.n === 0n) return Number.NaN
  // remise × (q.n / q.d) / (o.n / o.d) = remise × q.n × o.d / (q.d × o.n)
  const n = BigInt(remiseCentimes) * q.n * o.d
  const d = q.d * o.n
  return sansZeroNegatif(d < 0n ? arrondiDuQuotient(-n, -d) : arrondiDuQuotient(n, d))
}

/** L'unité dans laquelle une remise se saisit : un montant en euros, ou un pourcentage du HT de la ligne (une aide). */
export type RemiseSaisieEn = 'euros' | 'pourcentage'

/** Ce que l'écran saisit d'une remise, tel que les champs le portent. */
export interface SaisieDeRemise {
  valeur: string
  en: RemiseSaisieEn
  motif: string
}

export const SAISIE_SANS_REMISE: SaisieDeRemise = Object.freeze({ valeur: '', en: 'euros', motif: '' })

/** Les mots de l'écran, avant la base, pour une saisie qui ne fait pas un montant. */
export const MOTS_DE_LA_SAISIE = {
  euros: (ligne: number) => `Ligne ${ligne} : la remise s’écrit en euros, au centime près (par exemple 12,50).`,
  pourcentage: (ligne: number) => `Ligne ${ligne} : le pourcentage de remise s’écrit comme un nombre, de plus de 0 à 100.`,
} as const

/** La saisie d'une remise lue d'une ligne enregistrée : le montant en euros, le motif tel quel. */
export function saisieDeLaRemiseLue(l: { remise_centimes?: number | null; remise_motif?: string | null }): SaisieDeRemise {
  if (!lignePorteUneRemise(l)) return l.remise_motif ? { ...SAISIE_SANS_REMISE, motif: l.remise_motif } : SAISIE_SANS_REMISE
  // À la virgule (« 12,50 ») : le champ est un texte que la règle commune relit (relecture du 18/12/2026).
  return { valeur: enEuros(l.remise_centimes as number), en: 'euros', motif: l.remise_motif ?? '' }
}

/**
 * La remise TELLE QU'ELLE PART d'une saisie, ou le refus de l'écran quand la saisie ne fait pas un montant. Le motif part sans
 * les blancs de ses bords ; un champ vide part nul. Un pourcentage se convertit sur le HT BRUT de la ligne dans le sens du
 * document ; sur une ligne dont ce brut n'est pas positif, il ne fait pas de montant, et la base le dirait sous ses mots.
 * `numero` : le numéro sous lequel le refus nomme la ligne, à partir de 1 — celui que l'écran lui donne (le formulaire d'une
 * facture, la ligne AFFICHÉE ; relecture adverse du 12/12/2026).
 */
export function remiseDeLaSaisie(
  saisie: SaisieDeRemise,
  ligne: Pick<LigneRemisable, 'quantite' | 'prix_unitaire_ht' | 'taux_tva'>,
  avoir: boolean,
  numero: number,
): { remise: RemiseDeLaLigne } | { refus: string } {
  const motif = saisie.motif.replace(/^[ \t\n\r]+|[ \t\n\r]+$/g, '')
  const remiseMotif = motif === '' ? null : motif
  const valeur = saisie.valeur.trim()
  if (valeur === '') return { remise: { remise_centimes: null, remise_motif: remiseMotif } }
  // Le texte se lit par la règle de tout champ de nombre (`lib/saisieDecimale.ts` : la virgule ou le point, les espaces des
  // milliers, le symbole), puis en décimal exact ; ce qu'elle refuse se dit sous les mots de la remise.
  const lue = lireLaSaisie(valeur, saisie.en === 'euros' ? PRIX_POSITIF : POURCENTAGE_DE_REMISE)
  const d = lue.etat === 'lu' ? decimalPositif(lue.forme) : null
  if (saisie.en === 'euros') {
    if (d === null || d.d > 100n) return { refus: MOTS_DE_LA_SAISIE.euros(numero) }
    const centimes = Number((d.n * 100n) / d.d)
    if (!Number.isSafeInteger(centimes)) return { refus: MOTS_DE_LA_SAISIE.euros(numero) }
    return { remise: { remise_centimes: centimes, remise_motif: remiseMotif } }
  }
  if (d === null || d.n === 0n || d.n > 100n * d.d) return { refus: MOTS_DE_LA_SAISIE.pourcentage(numero) }
  const brut = brutDuDocument(ligne, avoir)
  if (!(brut > 0)) return { refus: MOTS_DES_REMISES.brutNonPositif(numero) }
  return { remise: { remise_centimes: arrondiDuQuotient(BigInt(brut) * d.n, d.d * 100n), remise_motif: remiseMotif } }
}

/** Les clés de la remise qu'une ligne envoie à `enregistrer_facture` : aucune sans remise ni motif (la ligne d'hier, au caractère près). */
export function clesDeLaRemise(r: RemiseDeLaLigne): Partial<RemiseDeLaLigne> {
  return r.remise_centimes === null && r.remise_motif === null ? {} : { remise_centimes: r.remise_centimes, remise_motif: r.remise_motif }
}

/** Ce que l'aperçu et le PDF figé impriment sous une ligne remisée (RL-Q5 (A)) ; null sans remise. Le montant, en euros. */
// Le champ se nomme `raison` : `{x.motif}` est, pour motifsDesLecturesAuClient.test.ts, le message d'une lecture ratée.
export function phraseDeLaRemise(l: { remise_centimes?: number | null; remise_motif?: string | null }): { raison: string; euros: number } | null {
  if (!lignePorteUneRemise(l)) return null
  return { raison: l.remise_motif ?? '', euros: (l.remise_centimes as number) / 100 }
}

/**
 * Une lecture de lignes dont la remise doit être dite : le drapeau levé (`remisesLues`, que l'appelant lit à l'appel), une ligne
 * rendue sans la colonne rend la lecture INCOMPLÈTE, sous `REMISE_NON_LUE` — rien ne se calcule d'une vente comptée brute.
 */
export function lectureAvecSaRemise<T extends object>(
  lu: { lignes: T[]; complete: boolean; motif: string | null }, remisesLues: boolean,
): { lignes: T[]; complete: boolean; motif: string | null } {
  return remisesLues && lu.complete && remiseNonRendue(lu.lignes) ? { ...lu, complete: false, motif: REMISE_NON_LUE } : lu
}
