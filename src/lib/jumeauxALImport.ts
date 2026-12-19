import { relireLesControles, type ControleARelire, type MouvementARelire, type PeriodeCouverte } from './couvertureRelue'
import { formatDate, formatMoney } from './format'
import { signatureMouvement, type MouvementSigne } from './importReleve'
import { accorderLeGroupe, formeDuGroupe, nombreEcrit } from './pluriel'

// LE MÊME MOIS IMPORTÉ SOUS DEUX FORMATS, RECONNU À L'IMPORT (lot du 19/12/2026, préparé derrière `JUMEAUX_A_L_IMPORT_PREVUS`,
// BAISSÉ — baissé, l'import est celui d'hier, à l'octet : `partagerParMultiplicite` seul, l'avertissement du recouvrement).
//
// LE DÉFAUT. Le dédoublonnage de l'import (`partagerParMultiplicite`, lib/importReleve.ts) ne reconnaît que les mêmes date,
// libellé et montant. Le même mois entré sous deux formats — douze CSV puis l'export annuel en OFX, dont `NAME` est tronqué à
// 32 caractères (le reste en `MEMO`), ou un PDF puis un CSV — laisse entrer en double chaque mouvement dont le libellé change
// (mesuré le 19/12/2026 : 24 des 72 mouvements d'une année fictive ; à la répétition, 14 en avril, 3 543,97 € de trop à la 2035
// une fois classés). L'avertissement du recouvrement le dit avant le clic, et se confirme ; rien n'empêchait l'entrée.
//
// LA RÈGLE. Après le dédoublonnage d'hier, chaque opération du fichier qui reste cherche, UN POUR UN, un mouvement du compte
// déjà au relevé et que le dédoublonnage n'a pas pris, au MÊME JOUR et au MÊME MONTANT au centime — le critère du jumeau de
// lib/remedeDuReleve.ts (`mouvementsEnTrop`), qui ne se prend jamais sous la même signature : le dédoublonnage a déjà apparié
// celles-là. Deux opérations identiques du fichier ne retrouvent donc jamais le même mouvement : deux paiements le même jour
// restent deux opérations, et seul ce que la base porte déjà en est retranché. Le jumeau est :
//   - PROBABLE quand son jour est COUVERT par un relevé contrôlé du compte qui TIENT encore (lib/couvertureRelue.ts,
//     `periodesCouvertes` : la somme des mouvements de sa période est encore celle de son fichier), que le fichier CONCORDE avec
//     ce relevé (`concorde` : sur les jours que tous deux couvrent, le même multiensemble de jours et de montants) ET que les
//     deux libellés sont COMPATIBLES (`compatibilite`). Il NE S'IMPORTE PAS, sauf si le cabinet le coche — dit et listé avant le clic,
//     comme le dédoublonnage dit ses doubles exacts ;
//   - POSSIBLE quand l'un des trois manque (libellés incompatibles dans un jour couvert ; libellés compatibles dans un jour
//     qu'aucun relevé contrôlé qui tient ne couvre, ou que couvre un relevé avec lequel le fichier ne concorde pas). Il S'IMPORTE, sauf si le cabinet le décoche — dit et listé de même ;
//   - rien quand les deux manquent : l'opération entre comme hier (l'avertissement du recouvrement reste).
//
// POURQUOI LA COUVERTURE DÉCIDE. Exclure une opération réelle demanderait qu'elle manque au relevé en base alors qu'un
// mouvement du même jour et du même montant, absent du fichier, y est. Un jour couvert par un relevé qui tient porte toutes
// ses opérations (sa somme est celle de la banque) : l'opération réelle y serait déjà — à condition que le fichier date ses
// opérations comme ce relevé, ce que seule la concordance établit (voir `concorde`). Hors d'un jour couvert, rien ne le
// prouve — un fichier coupé au milieu d'un jour, un mouvement de la connexion bancaire encore « à venir », un relevé sans
// soldes : le jumeau n'est que possible, et s'importe. Le libellé n'est qu'un VETO de plus (un mouvement d'un autre tiers au
// même jour et au même montant n'est jamais probable).
//
// LE CONTRÔLE DE SOLDE ET LA COUVERTURE. Le contrôle du fichier se juge sur TOUTES ses opérations, jumeaux compris, comme il
// se juge déjà sur ses doubles exacts (BanqueTab.tsx, `controlerSolde(soldesDuControle, toInsert)`) : son arithmétique est
// celle du fichier. Et la couverture relue somme TOUS les mouvements du compte datés de la période, quel que soit le fichier
// qui les a importés (lib/couvertureRelue.ts, « DEUX RELEVÉS QUI SE RECOUVRENT ») : le jumeau laissé en base sous le libellé du
// premier fichier y compte pour l'opération du second, au même jour et au même montant. Le relevé importé tient donc, et le
// premier aussi ; un jumeau coché « importer quand même » les défait tous deux, de son montant, et la carte « Un relevé ne
// tient plus depuis son import » le dit.

/** Préparé, BAISSÉ : baissé, l'import d'hier (le dédoublonnage exact seul). */
export const JUMEAUX_A_L_IMPORT_PREVUS: boolean = false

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

/** Pourquoi un jumeau n'est que possible : des libellés incompatibles ; un jour qu'aucun relevé contrôlé qui tient ne couvre ; ou un
 *  jour couvert, mais le fichier ne porte pas, jour pour jour et montant pour montant, les mouvements du relevé qui le couvre. */
export type RaisonDuDoute = 'libelles_differents' | 'jour_non_couvert' | 'releve_different'

export interface JumeauALImport<T, E> {
  /** Le rang de l'opération dans le fichier reçu. */
  rang: number
  operation: T
  /** Le mouvement déjà au relevé qu'elle retrouve, un pour un. */
  enBase: E
  nature: 'probable' | 'possible'
  /** Nulle pour un jumeau probable. */
  raison: RaisonDuDoute | null
  /** Ce que l'import en fera : le défaut de sa nature (probable : non ; possible : oui), retourné si le cabinet l'a changé. */
  importee: boolean
}

export interface PartageAvecLesJumeaux<T, E> {
  /** Ce qui s'importe, dans l'ordre du fichier : sans double exact, sans jumeau retenu. */
  nouvelles: T[]
  /** Les doubles exacts (le dédoublonnage d'hier). */
  dejaPresentes: number
  /** Les jumeaux, dans l'ordre du fichier. */
  jumeaux: JumeauALImport<T, E>[]
  /** Les jumeaux qui ne s'importent pas. */
  retenus: number
}

const centimes = (montant: number) => Math.round(montant * 100)
const cleDuJour = (l: MouvementSigne) => `${l.date}|${centimes(l.montant)}`

function estCouvert(jour: string, couvertes: readonly PeriodeCouverte[]): boolean {
  return couvertes.some((p) => jour >= p.debut && jour <= p.fin)
}

// LA CONCORDANCE DU FICHIER ET DU RELEVÉ QUI COUVRE LE JOUR (relecture adverse du 19/12/2026). « Un jour couvert par un relevé qui
// tient porte toutes ses opérations » ne vaut que si le fichier date les opérations comme le relevé en base. Le même mois sous deux
// formats peut les dater autrement — la date d'opération d'un PDF (lib/relevePdf.ts : « date en tout début de ligne »), la date de
// comptabilisation d'un CSV (BANQ-Q1), un paiement par carte passé au compte un ou deux jours après l'achat : la même dépense
// répétée au même montant (un parking, un péage) se retrouve alors « au même jour et au même montant » qu'un AUTRE de ses
// passages, et le dernier passage du mois, que le relevé en base date du mois suivant, était retenu sans être nulle part — une
// opération réelle écartée, les deux relevés tenant encore. Ni la somme ni le jour ne le voient. Ce qui le voit : sur les jours
// que le relevé couvre ET que le fichier couvre (du premier au dernier jour de ses opérations), les deux doivent porter le même
// multiensemble de (jour, montant au centime). Un fichier qui date autrement en rompt presque toujours un (un autre achat par
// carte, à un autre montant, change de jour) ; un fichier qui porte une opération que le relevé n'a pas, ou l'inverse, aussi.
// Sinon le jumeau n'est que possible, et s'importe — un doublon dit, que le relevé qui ne tient plus signale, plutôt qu'une perte.
// Ce que la règle ne voit toujours pas : un fichier dont SEULES des opérations de même montant changent de jour (ou deux erreurs
// en base qui se compensent au même jour et au même montant) — `jumeauxALImport.test.ts` le garde écrit.
function concorde(p: PeriodeCouverte, fichier: readonly MouvementSigne[], premier: string, dernier: string,
  existantes: readonly MouvementSigne[]): boolean {
  const debut = p.debut > premier ? p.debut : premier
  const fin = p.fin < dernier ? p.fin : dernier
  if (debut > fin) return false
  const ecart = new Map<string, number>()
  const compter = (l: MouvementSigne, n: number) => {
    if (l.date < debut || l.date > fin) return
    const k = cleDuJour(l)
    ecart.set(k, (ecart.get(k) ?? 0) + n)
  }
  for (const l of fichier) compter(l, 1)
  for (const l of existantes) compter(l, -1)
  for (const n of ecart.values()) if (n !== 0) return false
  return true
}

/** Les jours que couvre CHAQUE relevé contrôlé du compte qui tient encore, sans les réunir (`periodesCouvertes` les réunit) : la
 *  concordance se juge relevé par relevé, et un fichier qui ne recouvre qu'une partie d'un mois ne défait pas les autres. */
export function periodesDesRelevesQuiTiennent(controles: readonly ControleARelire[], mouvements: readonly MouvementARelire[]): PeriodeCouverte[] {
  return relireLesControles(controles, mouvements).flatMap((r) => (r.tient && r.couvre !== null ? [r.couvre] : []))
}

/**
 * Le partage d'un fichier contre le relevé du compte en base. `existantes` : le relevé du COMPTE, lu en entier (la part que
 * `partDuCompte` rend) ; `couvertes` : les jours que ses relevés contrôlés couvrent encore, relevé par relevé
 * (`periodesDesRelevesQuiTiennent`), vide quand
 * rien ne les lit en entier — aucun jumeau n'est alors probable ; `changes` : les rangs des opérations dont le cabinet a changé
 * le défaut (coché un jumeau probable, décoché un possible). Les doubles exacts se prennent d'abord, par multiplicité, comme
 * `partagerParMultiplicite` ; puis, parmi les mouvements en base qu'ils n'ont pas pris, les jumeaux, un pour un : d'abord le
 * libellé le plus proche, dans tout le groupe ; puis, dans un jour couvert seulement, un mouvement au libellé incompatible.
 */
export function partagerAvecLesJumeaux<T extends MouvementSigne, E extends MouvementSigne>(
  fichier: readonly T[], existantes: readonly E[], couvertes: readonly PeriodeCouverte[], changes: ReadonlySet<number>,
): PartageAvecLesJumeaux<T, E> {
  // Les doubles exacts, par multiplicité : la règle de `partagerParMultiplicite`, qui garde en plus QUELS mouvements restent.
  const parSignature = new Map<string, E[]>()
  for (const l of existantes) {
    const s = signatureMouvement(l)
    const liste = parSignature.get(s)
    if (liste) liste.push(l)
    else parSignature.set(s, [l])
  }
  let dejaPresentes = 0
  const restantes: number[] = []
  for (let i = 0; i < fichier.length; i++) {
    const liste = parSignature.get(signatureMouvement(fichier[i]))
    if (liste && liste.length > 0) { liste.shift(); dejaPresentes++ } else restantes.push(i)
  }
  // Les mouvements en base que le dédoublonnage n'a pas pris, par jour et par montant.
  const libres = new Map<string, E[]>()
  for (const liste of parSignature.values()) {
    for (const l of liste) {
      const k = cleDuJour(l)
      const groupe = libres.get(k)
      if (groupe) groupe.push(l)
      else libres.set(k, [l])
    }
  }
  const paire = new Map<number, { enBase: E; compatible: boolean }>()
  // D'abord les libellés compatibles, un pour un, le PLUS PROCHE d'abord dans tout le groupe (égaux, puis l'un dans l'autre, puis
  // un début commun), à rang égal dans l'ordre du fichier puis de la base : pris dans l'ordre du fichier, deux virements de
  // l'assurance maladie au même jour et au même montant, l'un déjà en base, faisaient prendre son mouvement par l'AUTRE (seize
  // caractères de début commun) quand il venait le premier, et l'opération qui en était la copie exacte entrait en double.
  const aretes: { i: number; k: number; rang: number; groupe: E[] }[] = []
  for (const i of restantes) {
    const groupe = libres.get(cleDuJour(fichier[i]))
    if (!groupe) continue
    groupe.forEach((l, k) => {
      const c = compatibilite(fichier[i].libelle, l.libelle)
      if (c !== null) aretes.push({ i, k, rang: RANG_DE_LA_COMPATIBILITE[c], groupe })
    })
  }
  aretes.sort((a, b) => b.rang - a.rang || a.i - b.i || a.k - b.k)
  // Les places prises, par groupe et par rang dans le groupe (jamais par l'objet : deux mouvements peuvent être le même objet).
  const prises = new Map<E[], Set<number>>()
  for (const a of aretes) {
    const dansLeGroupe = prises.get(a.groupe) ?? new Set<number>()
    if (paire.has(a.i) || dansLeGroupe.has(a.k)) continue
    prises.set(a.groupe, dansLeGroupe.add(a.k))
    paire.set(a.i, { enBase: a.groupe[a.k], compatible: true })
  }
  for (const [cle, groupe] of libres) {
    const dansLeGroupe = prises.get(groupe)
    if (dansLeGroupe) libres.set(cle, groupe.filter((_, k) => !dansLeGroupe.has(k)))
  }
  // Puis, dans un jour couvert seulement, un mouvement au libellé incompatible : le jour porte toutes ses opérations, et
  // celle-ci en est peut-être une sous un tout autre libellé — possible, jamais probable.
  for (const i of restantes) {
    if (paire.has(i) || !estCouvert(fichier[i].date, couvertes)) continue
    const groupe = libres.get(cleDuJour(fichier[i]))
    if (groupe && groupe.length > 0) paire.set(i, { enBase: groupe.shift() as E, compatible: false })
  }
  // Les relevés que le fichier CONFIRME (`concorde`) : seuls leurs jours rendent un jumeau probable.
  let premier = ''
  let dernier = ''
  for (const l of fichier) {
    if (premier === '' || l.date < premier) premier = l.date
    if (dernier === '' || l.date > dernier) dernier = l.date
  }
  const confirmees = paire.size === 0 ? [] : couvertes.filter((p) => concorde(p, fichier, premier, dernier, existantes))
  const jumeaux: JumeauALImport<T, E>[] = []
  const nouvelles: T[] = []
  for (const i of restantes) {
    const p = paire.get(i)
    if (!p) { nouvelles.push(fichier[i]); continue }
    const couvert = estCouvert(fichier[i].date, couvertes)
    const probable = p.compatible && estCouvert(fichier[i].date, confirmees)
    const importee = probable === changes.has(i)
    jumeaux.push({
      rang: i, operation: fichier[i], enBase: p.enBase, nature: probable ? 'probable' : 'possible',
      raison: probable ? null : !p.compatible ? 'libelles_differents' : couvert ? 'releve_different' : 'jour_non_couvert', importee,
    })
    if (importee) nouvelles.push(fichier[i])
  }
  jumeaux.sort((a, b) => a.rang - b.rang)
  return { nouvelles, dejaPresentes, jumeaux, retenus: jumeaux.filter((j) => !j.importee).length }
}

/** Ce que l'aperçu dit des jumeaux, au-dessus de leur liste ; nul sans jumeau. */
export function phraseDesJumeaux(jumeaux: readonly JumeauALImport<unknown, unknown>[]): string | null {
  if (jumeaux.length === 0) return null
  const probables = jumeaux.filter((j) => j.nature === 'probable').length
  const possibles = jumeaux.length - probables
  const sujet = (n: number) => (n === 1 ? 'Une opération de ce fichier' : `${nombreEcrit(n)} opérations de ce fichier`)
  const parties: string[] = []
  if (probables > 0) {
    parties.push(`${sujet(probables)} ${formeDuGroupe(probables, '[est|sont]')} probablement déjà au relevé sous un autre libellé : même `
      + 'jour et même montant qu’un mouvement de ce compte, un libellé compatible, et un jour qu’un relevé contrôlé couvre déjà et qui '
      + `tient. ${formeDuGroupe(probables, '[Elle|Elles] ne [s’importera|s’importeront]')} pas, sauf si vous cochez « Importer quand même ».`)
  }
  if (possibles > 0) {
    parties.push(`${sujet(possibles)} ${formeDuGroupe(possibles, '[a|ont]')} le jour et le montant d’un mouvement déjà au relevé, sans que `
      + 'rien ne prouve que ce soit le même (libellés différents, jour qu’aucun relevé contrôlé ne couvre, ou fichier qui ne porte pas '
      + 'les mêmes opérations que le relevé contrôlé de ce jour) : '
      + `${formeDuGroupe(possibles, '[elle|elles] [s’importera|s’importeront]')}, sauf si vous décochez « Importer ».`)
  }
  return `${parties.join(' ')} Chacune ne retrouve qu’un mouvement : deux paiements identiques le même jour restent deux opérations.`
}

/** La ligne d'un jumeau dans la liste : l'opération du fichier, puis le mouvement qu'elle retrouve, son fichier et la raison du
 *  doute. */
export function ligneDUnJumeau(j: JumeauALImport<MouvementSigne, MouvementSigne & { source_fichier?: string | null }>): string {
  const origine = j.enBase.source_fichier ? ` (« ${j.enBase.source_fichier} »)` : ' (sans fichier d’origine)'
  const doute = j.raison === 'libelles_differents' ? ' — libellés différents'
    : j.raison === 'jour_non_couvert' ? ' — jour qu’aucun relevé contrôlé ne couvre'
      : j.raison === 'releve_different' ? ' — le fichier ne porte pas les mêmes opérations que le relevé contrôlé de ce jour' : ''
  return `${formatDate(j.operation.date)} — « ${j.operation.libelle} » — ${formatMoney(j.operation.montant)} ; déjà au relevé : `
    + `« ${j.enBase.libelle} »${origine}${doute}`
}

/** Ce que dit l'alerte de fin d'import des jumeaux non importés (les probables laissés décochés, les possibles que le cabinet a
 *  décochés) ; nul quand il n'y en a pas. */
export function phraseDesJumeauxRetenus(retenus: number): string | null {
  if (retenus === 0) return null
  return accorderLeGroupe(retenus, 'opération[s] déjà au relevé sous un autre libellé, non importée[s]')
}

/** Les rangs, dans `operations`, des opérations dont le cabinet a changé le défaut : l'écran les garde par l'objet de l'opération
 *  de l'aperçu, qui ne vaut que pour cet aperçu (un autre réglage, un autre fichier refont les objets, et rendent le défaut). */
export function rangsChanges(operations: readonly object[], changees: ReadonlySet<object>): Set<number> {
  const rangs = new Set<number>()
  operations.forEach((o, i) => { if (changees.has(o)) rangs.add(i) })
  return rangs
}
