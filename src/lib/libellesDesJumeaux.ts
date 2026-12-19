// LES LIBELLÉS DE DEUX MOUVEMENTS JUMEAUX : la même opération entrée deux fois sous deux formats d'export (un CSV et un OFX dont
// `NAME` est tronqué, un PDF et un CSV). Partagé par l'import (lib/jumeauxALImport.ts, `partagerAvecLesJumeaux`) et par le remède
// d'un relevé qui ne tient plus (lib/remedeDuReleve.ts, `mouvementsEnTrop`) : les deux reconnaissent « le même jour, le même montant
// au centime », et c'est le libellé qui départage deux opérations du même jour et du même montant (deux virements de l'assurance
// maladie, deux passages au même parking). Ce module n'importe rien : l'import lit le drapeau du remède, le remède ne peut donc pas
// importer le module de l'import.

/** Un libellé ramené à ses lettres et chiffres : sans accent, en capitales, chaque suite d'autres signes en une espace. */
export function libelleNormalise(libelle: string): string {
  return libelle.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()
}

/** Un libellé normalisé plus court ne se retrouve dans un autre que s'il a au moins cette longueur : « CB » ou « VIR » se
 *  retrouvent partout. */
export const LONGUEUR_MINIMALE_INCLUSE = 8
/** Deux libellés qui commencent pareil sur au moins cette longueur, l'un COUPÉ au milieu d'un mot que l'autre poursuit : la moitié
 *  des 32 caractères de `NAME` (OFX 1.x), auxquels une banque coupe le libellé avant d'en mettre la suite, ou autre chose, en
 *  `MEMO`. Un début commun qui s'arrête entre deux mots ne suffit pas (relecture adverse du 19/12/2026, mesuré) : les mots de la
 *  banque dépassent seize caractères (« PAIEMENT PAR CARTE X1234 », vingt-cinq), et deux tiers les partagent. */
export const DEBUT_COMMUN_MINIMAL = 16
/** Un début commun qui s'arrête entre deux mots rapproche encore deux libellés s'il atteint la longueur entière de `NAME` (OFX 1.x,
 *  « A-32 ») : un `NAME` coupé en fin de mot, suivi d'un `MEMO` sans rapport. */
export const DEBUT_COMMUN_DU_NAME = 32

/** Ce qui rapproche deux libellés : égaux une fois normalisés ; l'un dans l'autre (tronqué, ou précédé des mots d'une autre
 *  forme d'export) ; un même début assez long ; ou rien. */
export type Compatibilite = 'egaux' | 'inclus' | 'debut_commun' | null

export function compatibilite(a: string, b: string): Compatibilite {
  const x = libelleNormalise(a)
  const y = libelleNormalise(b)
  if (x === '' || y === '') return null
  if (x === y) return 'egaux'
  const [court, long] = x.length <= y.length ? [x, y] : [y, x]
  if (court.length >= LONGUEUR_MINIMALE_INCLUSE && long.includes(court)) return 'inclus'
  let commun = 0
  while (commun < court.length && x[commun] === y[commun]) commun++
  if (commun < DEBUT_COMMUN_MINIMAL) return null
  // Là où les deux libellés se séparent : deux chiffres différents sont deux nombres (une référence, une date, une carte) — deux
  // opérations ; l'un qui s'arrête au milieu d'un mot que l'autre poursuit est une coupure.
  const estUnChiffre = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9'
  const estDUnMot = (c: string | undefined) => c !== undefined && c !== ' '
  if (estUnChiffre(x[commun]) && estUnChiffre(y[commun])) return null
  const coupe = estDUnMot(x[commun - 1]) && estDUnMot(x[commun]) !== estDUnMot(y[commun])
  return coupe || commun >= DEBUT_COMMUN_DU_NAME ? 'debut_commun' : null
}

const RANG_DE_LA_COMPATIBILITE: Record<Exclude<Compatibilite, null>, number> = { egaux: 3, inclus: 2, debut_commun: 1 }

/**
 * Les paires de libellés compatibles, UN POUR UN, de même clé (le jour et le montant au centime) : le PLUS PROCHE d'abord dans tout
 * le groupe (égaux, puis l'un dans l'autre, puis un début commun), à rang égal dans l'ordre de `gauche` puis de `droite`. Prises
 * dans l'ordre de `gauche` seul, deux virements de l'assurance maladie au même jour et au même montant faisaient prendre le jumeau de
 * l'un par l'AUTRE quand il venait le premier (relecture adverse du 19/12/2026). `exclure` : une paire que la règle de l'appelant
 * écarte (le remède : la même signature que le dédoublonnage). Rend, pour chaque rang apparié de `gauche`, le rang dans `droite` —
 * des rangs, jamais des objets : deux mouvements peuvent être le même objet.
 */
export function apparierLesPlusProches<G extends { libelle: string }, D extends { libelle: string }>(
  gauche: readonly G[], droite: readonly D[], cleDeG: (g: G) => string, cleDeD: (d: D) => string,
  exclure: (g: G, d: D) => boolean = () => false,
): Map<number, number> {
  const parCle = new Map<string, number[]>()
  droite.forEach((d, k) => {
    const c = cleDeD(d)
    const rangs = parCle.get(c)
    if (rangs) rangs.push(k)
    else parCle.set(c, [k])
  })
  const aretes: { i: number; k: number; rang: number }[] = []
  gauche.forEach((g, i) => {
    for (const k of parCle.get(cleDeG(g)) ?? []) {
      if (exclure(g, droite[k])) continue
      const c = compatibilite(g.libelle, droite[k].libelle)
      if (c !== null) aretes.push({ i, k, rang: RANG_DE_LA_COMPATIBILITE[c] })
    }
  })
  aretes.sort((a, b) => b.rang - a.rang || a.i - b.i || a.k - b.k)
  const paires = new Map<number, number>()
  const prises = new Set<number>()
  for (const a of aretes) {
    if (paires.has(a.i) || prises.has(a.k)) continue
    paires.set(a.i, a.k)
    prises.add(a.k)
  }
  return paires
}
