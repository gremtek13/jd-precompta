// LE JOUR « COUVERT » PAR UN RELEVÉ CONTRÔLÉ, REVÉRIFIÉ À LA LECTURE (REL-BQ1 (A), décision du cabinet du 14/12/2026 :
// « concevoir un nouveau contrôle au moment de la lecture » ; docs/conceptions/70-releve-rapproche-sans-contrepartie-et-
// couverture-relue.md, § 2). Le contrôle d'un relevé (`controles_releves_bancaires`) se juge UNE fois, à l'import :
// `coherent` dit que le solde d'ouverture plus les mouvements du fichier font le solde final, et `somme_mouvements` garde la
// somme de ces mouvements (lib/soldeReleve.ts, `controlerSolde`). Un mouvement retiré ou ajouté ensuite dans sa période
// laissait le mois « couvert » alors que ses totaux ne tombaient plus juste. Ce module revérifie, à chaque lecture, que chaque
// contrôle tient encore, et ne rend couverts que les jours de ceux qui tiennent. Module PUR : ni base, ni `supabase.ts`.
//
// DERRIÈRE SON DRAPEAU. `COUVERTURE_RELUE_PREVUE` est BAISSÉ : aucun lecteur ne relit encore ses contrôles, chacun rend ce qu'il
// rendait (la couverture jugée à l'import) et ses lectures demandent les colonnes d'hier. Il se lève sur la décision du cabinet.
//
// LA CONVENTION DU SOLDE D'OUVERTURE, LUE UNE FOIS AU CHAÎNAGE DES SOLDES (relecture adverse du 17/12/2026 : choisie à « la
// somme qui tombe juste », elle laissait passer un mouvement réinséré un autre jour, ou retiré quand le jour d'ouverture en
// porte un autre du même montant). Un relevé s'ouvre soit le MATIN de `periode_debut` (le solde d'avant les mouvements de ce
// jour : il les porte), soit la VEILLE AU SOIR (« solde au 31/12 » en tête du relevé de janvier : les mouvements de ce jour
// sont ceux du relevé précédent) — les deux lectures que lib/suiteDesReleves.ts connaît déjà. Elle se lit aux soldes, jamais
// aux mouvements :
//   - le PRÉCÉDENT d'un relevé est celui de lib/suiteDesReleves.ts (rangés par début, fin, identifiant : parmi ceux d'avant,
//     celui qui va le plus loin) ; s'il ferme la VEILLE du premier jour sur le solde d'ouverture du relevé, c'est le matin ;
//     s'il ferme le JOUR MÊME sur ce solde, la veille au soir ; s'il ferme le jour même sur un autre solde, ce n'est pas la
//     veille au soir (le matin si le reste du compte le dit, sinon rien) ;
//   - sans précédent qui tranche (le premier relevé du compte, un trou, deux relevés qui se recouvrent plus d'un jour), la
//     convention que dit le chaînage du relevé avec son SUIVANT (la même banque), sinon celle que TOUS les chaînages du compte
//     disent ensemble ;
//   - sinon, aucune : le relevé ne couvre rien (le côté fermé).
//
// LA CONVENTION GARDÉE AVEC LE CONTRÔLE (REL-BQ1-Q2 et Q3 (A), décisions du cabinet du 17/12/2026 ; préparée n° 55,
// `convention_du_solde_et_couverture_relue`). Le contrôle garde la convention de son solde d'ouverture (`convention_du_solde`,
// nulle d'emblée) : l'import la pose quand le fichier la PROUVE (`conventionALImport` : une opération du fichier datée du jour
// du solde d'ouverture, au total non nul, dans un relevé qui boucle — la veille au soir, elle serait comptée deux fois) et la
// demande au cabinet sinon, qui peut répondre qu'il ne sait pas. Gardée, elle passe AVANT le chaînage, pour son relevé seul ;
// nulle, le chaînage d'hier. La base lit la même règle (`couverture_du_releve`, la même préparée), dans le même ordre.
//
// LA RÈGLE. Un contrôle cohérent, daté aux deux bouts, TIENT quand la somme, en centimes entiers, des mouvements de son compte
// datés de sa période, lue sous sa convention (du `periode_debut` au `periode_fin` le matin ; du lendemain au `periode_fin` la
// veille au soir), égale encore son `somme_mouvements` (chaque montant arrondi au centime une fois, comme à l'import). Il
// couvre alors ces jours-là. Sinon ses jours ne sont plus couverts — le mois se dit « non couvert », ou « en partie » si un
// autre relevé en couvre un morceau —, jamais 0. Un relevé incohérent à l'import, ou sans ses deux dates, ne couvre rien,
// comme hier. Une somme, un solde ou un montant absent de la lecture (une colonne oubliée) n'est jamais « non couvert » :
// `lectureIncomplete` le dit, et le lecteur se tait comme sur une lecture partielle.
//
// DEUX RELEVÉS QUI SE RECOUVRENT. Chaque contrôle se juge SEUL, sur TOUS les mouvements de son compte datés de sa période,
// quel que soit le fichier qui les a importés : le dédoublonnage de l'import garde un mouvement commun sous le nom du PREMIER
// fichier (lib/importReleve.ts, `partagerParMultiplicite`), et la somme par période le compte une fois. Deux relevés fidèles
// qui se recouvrent tiennent tous les deux ; un même fichier importé sous deux noms aussi. Un relevé arrêté avant une
// opération de son dernier jour, que le suivant porte, ne tient plus, et le suivant non plus : ses opérations de ce jour ne
// se distinguent pas, par la date, de celles du premier (REL-BQ1-Q1 (A) : ne pas le tolérer, sans lire le nom du fichier).
// Un dédoublonnage manqué — un même mouvement inséré deux fois — défait les relevés qui le portent.
//
// CE QU'UNE SOMME NE VOIT PAS. Deux changements qui se compensent dans une même période (un mouvement retiré, un autre du même
// montant ajouté), ou un mouvement déplacé d'un jour à l'autre DANS la période : la somme reste juste, le contrôle tient. Le
// contrôle de l'import ne voyait pas mieux (une somme et deux soldes).
//
// PAR COMPTE (MCB4). Les mouvements et les contrôles reçus sont ceux d'UN compte : les appelants partagent déjà par compte
// (`partageDesComptes` côté client, `comptesCouverts` côté cabinet). Une lecture partielle ne se juge pas.
//
// LA CHARGE. Les contrôles se rangent une fois ; les mouvements se trient une fois par date et se cumulent ; chaque contrôle lit
// ses sommes par recherche dichotomique : O(C log C + M log M + C log M), jamais M × C. Chaque champ d'un mouvement se lit une fois.

import { formatDate } from './format'

/** REL-BQ1 : baissé jusqu'à la décision du cabinet. Baissé, chaque lecteur rend ce qu'il rendait (la couverture jugée à
 *  l'import) et ses lectures demandent les colonnes d'hier ; levé, il relit chaque contrôle par ce module. */
export const COUVERTURE_RELUE_PREVUE: boolean = false

/** Ce qu'un contrôle de relevé apporte : sa cohérence à l'import, sa période, ses deux soldes imprimés et la somme mesurée à
 *  l'import. Les trois montants sont facultatifs au type : une lecture du drapeau baissé ne les demande pas. */
export interface ControleARelire {
  id: string
  coherent: boolean
  periode_debut?: string | null
  periode_fin: string | null
  solde_initial?: number | null
  solde_final?: number | null
  /** La somme des mouvements du fichier, en euros, mesurée à l'import. */
  somme_mouvements?: number | null
  /** La convention gardée avec le contrôle (préparée n° 55) : nulle ou absente, le chaînage la dit. Une lecture du drapeau
   *  baissé ne la demande pas. */
  convention_du_solde?: ConventionDuSolde | null
}

/** Ce qu'un mouvement du relevé en base apporte : sa date (AAAA-MM-JJ) et son montant signé, en euros. */
export interface MouvementARelire { date: string; montant?: number | null }

/** Des jours couverts, bornes comprises (AAAA-MM-JJ). */
export interface PeriodeCouverte { debut: string; fin: string }

/** La date du solde d'ouverture d'un relevé : le matin de son premier jour, ou la veille au soir. */
export type ConventionDuSolde = 'matin' | 'veille_au_soir'

/** Pourquoi un contrôle ne couvre rien. */
export type RaisonQuiNeTientPas =
  // Le contrôle de l'import n'a pas bouclé : il ne couvrait déjà rien.
  | 'incoherent'
  // Une date manque, ou la période est à l'envers : il ne couvrait déjà rien.
  | 'sans_periode'
  // Une somme, un solde ou un montant manque à la lecture : rien ne se relit (le lecteur se tait, `lectureIncomplete`).
  | 'lecture_incomplete'
  // Aucun chaînage des soldes ne dit la date de son solde d'ouverture.
  | 'convention_inconnue'
  // La somme des mouvements de sa période, sous sa convention, n'est plus celle du relevé.
  | 'mouvements_changes'

export type ControleRelu<C> =
  | { controle: C; tient: true; convention: ConventionDuSolde; couvre: PeriodeCouverte | null }
  | { controle: C; tient: false; raison: Exclude<RaisonQuiNeTientPas, 'mouvements_changes'> }
  // Ce qui a changé depuis l'import, en centimes : la somme des mouvements de sa période en base, moins celle de l'import.
  | { controle: C; tient: false; raison: 'mouvements_changes'; convention: ConventionDuSolde; ecartCentimes: number }

/** Une lecture à qui manque de quoi relire ses contrôles : ce qu'il faut taire, et pourquoi. */
export interface LectureIncomplete { de: 'releves' | 'mouvements'; motif: string }

const JOUR_MS = 86_400_000
const deux = (n: number) => String(n).padStart(2, '0')
const centimes = (montant: number) => Math.round(montant * 100)
const estLu = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

function versJour(date: string): number {
  return Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / JOUR_MS
}
function depuisJour(n: number): string {
  const d = new Date(n * JOUR_MS)
  return `${d.getUTCFullYear()}-${deux(d.getUTCMonth() + 1)}-${deux(d.getUTCDate())}`
}

const RELEVES_INCOMPLETS = 'la somme ou les soldes d’un relevé contrôlé n’ont pas été lus'
const MOUVEMENTS_INCOMPLETS = 'le montant d’un mouvement du relevé n’a pas été lu'

/** Un contrôle à qui manque un montant pour se relire (une colonne que la lecture n'a pas demandée : la base les tient NOT NULL). */
const controleIncomplet = (c: ControleARelire) => !estLu(c.somme_mouvements) || !estLu(c.solde_initial) || !estLu(c.solde_final)

/**
 * Ce qui manque à une lecture pour relire ses contrôles, ou `null` : une somme ou un solde d'un contrôle, le montant d'un
 * mouvement. Le lecteur se tait alors, comme sur une lecture partielle — jamais « non couvert ».
 */
export function lectureIncomplete(controles: readonly ControleARelire[], mouvements: readonly MouvementARelire[]): LectureIncomplete | null {
  if (controles.some(controleIncomplet)) return { de: 'releves', motif: RELEVES_INCOMPLETS }
  if (mouvements.some((m) => !estLu(m.montant))) return { de: 'mouvements', motif: MOUVEMENTS_INCOMPLETS }
  return null
}

/** Ce que le chaînage d'un relevé avec son précédent dit de son solde d'ouverture. */
type Jonction = ConventionDuSolde | 'pas_le_soir' | 'inconnue'
type Date_ = { periode_debut: string; periode_fin: string }

function jonction(precedent: ControleARelire & Date_, suivant: ControleARelire & Date_): Jonction {
  const memeSolde = centimes(precedent.solde_final as number) === centimes(suivant.solde_initial as number)
  if (precedent.periode_fin === depuisJour(versJour(suivant.periode_debut) - 1)) return memeSolde ? 'matin' : 'inconnue'
  if (precedent.periode_fin === suivant.periode_debut) return memeSolde ? 'veille_au_soir' : 'pas_le_soir'
  return 'inconnue'
}
const estUneConvention = (j: Jonction | null | undefined): j is ConventionDuSolde => j === 'matin' || j === 'veille_au_soir'

/**
 * La convention du solde d'ouverture de chaque relevé daté : celle que son contrôle garde ; sinon, lue au chaînage des soldes
 * (l'en-tête), celle que dit son précédent ; sinon celle que dit son suivant ; sinon celle que tous les chaînages du compte disent
 * ensemble ; sinon `null`. Une convention gardée ne vote pas pour ses voisins : le chaînage ne lit que les soldes. Les contrôles
 * reçus sont ceux d'UN compte, à soldes lus (`lectureIncomplete`).
 */
export function conventionsDesSoldes<C extends ControleARelire>(controles: readonly C[]): Map<C, ConventionDuSolde | null> {
  const dates = controles
    .filter((k): k is C & Date_ => !!k.periode_debut && !!k.periode_fin)
    .sort((a, b) => compare(a.periode_debut, b.periode_debut) || compare(a.periode_fin, b.periode_fin) || compare(a.id, b.id))
  const propres = new Map<C, Jonction>()
  const parLeSuivant = new Map<C, Set<ConventionDuSolde>>()
  let precedent: (C & Date_) | null = null
  for (const suivant of dates) {
    const j = precedent === null ? 'inconnue' : jonction(precedent, suivant)
    propres.set(suivant, j)
    if (precedent !== null && estUneConvention(j)) {
      const dites = parLeSuivant.get(precedent) ?? new Set<ConventionDuSolde>()
      parLeSuivant.set(precedent, dites.add(j))
    }
    if (precedent === null || suivant.periode_fin > precedent.periode_fin) precedent = suivant
  }
  const votes = new Set([...propres.values()].filter(estUneConvention))
  const duCompte = votes.size === 1 ? [...votes][0] : null
  const conventions = new Map<C, ConventionDuSolde | null>()
  for (const k of dates) {
    const propre = propres.get(k)
    const dites = parLeSuivant.get(k)
    const duSuivant = dites !== undefined && dites.size === 1 ? [...dites][0] : null
    const gardee = k.convention_du_solde
    if (estUneConvention(gardee)) conventions.set(k, gardee)
    else if (estUneConvention(propre)) conventions.set(k, propre)
    else if (propre === 'pas_le_soir') conventions.set(k, (duSuivant ?? duCompte) === 'matin' ? 'matin' : null)
    else conventions.set(k, duSuivant ?? duCompte)
  }
  return conventions
}

/** Les mouvements triés par jour, et leurs sommes cumulées en centimes (`cumul[i]` : la somme des `i` premiers) ; `null` si un
 *  montant n'est pas lu. Chaque champ d'un mouvement se lit une fois. */
function sommesCumulees(mouvements: readonly MouvementARelire[]): { jours: string[]; cumul: number[] } | null {
  const tries: { jour: string; centimes: number }[] = []
  for (const m of mouvements) {
    const montant = m.montant
    if (!estLu(montant)) return null
    tries.push({ jour: m.date.slice(0, 10), centimes: centimes(montant) })
  }
  tries.sort((a, b) => compare(a.jour, b.jour))
  const jours = new Array<string>(tries.length)
  const cumul = new Array<number>(tries.length + 1)
  cumul[0] = 0
  for (let i = 0; i < tries.length; i += 1) {
    jours[i] = tries[i].jour
    cumul[i + 1] = cumul[i] + tries[i].centimes
  }
  return { jours, cumul }
}

/** Le rang du premier mouvement daté de `jour` ou après (`apres` : strictement après). */
function rang(jours: readonly string[], jour: string, apres: boolean): number {
  let bas = 0
  let haut = jours.length
  while (bas < haut) {
    const milieu = (bas + haut) >>> 1
    const j = jours[milieu]
    if (j < jour || (apres && j === jour)) bas = milieu + 1
    else haut = milieu
  }
  return bas
}

/**
 * Chaque contrôle relu sur les mouvements de son compte, dans l'ordre reçu : s'il tient, sa convention et les jours qu'il
 * couvre (nuls pour un relevé d'un seul jour lu la veille au soir) ; sinon, pourquoi. Une lecture incomplète ne relit rien.
 */
export function relireLesControles<C extends ControleARelire>(
  controles: readonly C[], mouvements: readonly MouvementARelire[],
): ControleRelu<C>[] {
  const sommes = controles.some(controleIncomplet) ? null : sommesCumulees(mouvements)
  if (sommes === null) return controles.map((controle) => ({ controle, tient: false, raison: 'lecture_incomplete' }))
  const { jours, cumul } = sommes
  const conventions = conventionsDesSoldes(controles)
  return controles.map((controle): ControleRelu<C> => {
    if (!controle.coherent) return { controle, tient: false, raison: 'incoherent' }
    const debut = controle.periode_debut ?? null
    const fin = controle.periode_fin
    if (!debut || !fin || debut > fin) return { controle, tient: false, raison: 'sans_periode' }
    const convention = conventions.get(controle) ?? null
    if (convention === null) return { controle, tient: false, raison: 'convention_inconnue' }
    const total = cumul[rang(jours, fin, true)] - cumul[rang(jours, debut, convention === 'veille_au_soir')]
    const aLImport = centimes(controle.somme_mouvements as number)
    if (total !== aLImport) return { controle, tient: false, raison: 'mouvements_changes', convention, ecartCentimes: total - aLImport }
    if (convention === 'matin') return { controle, tient: true, convention, couvre: { debut, fin } }
    const lendemain = depuisJour(versJour(debut) + 1)
    return { controle, tient: true, convention, couvre: lendemain <= fin ? { debut: lendemain, fin } : null }
  })
}

/**
 * Les jours couverts par les contrôles qui TIENNENT, réunis : deux périodes qui se chevauchent ou se touchent (le 31 puis le
 * 1er) n'en font qu'une. Triées.
 */
export function periodesCouvertes(controles: readonly ControleARelire[], mouvements: readonly MouvementARelire[]): PeriodeCouverte[] {
  const bruts = relireLesControles(controles, mouvements)
    .flatMap((r) => (r.tient && r.couvre !== null ? [{ debut: versJour(r.couvre.debut), fin: versJour(r.couvre.fin) }] : []))
    .sort((a, b) => a.debut - b.debut)
  const reunis: { debut: number; fin: number }[] = []
  for (const i of bruts) {
    const dernier = reunis[reunis.length - 1]
    if (dernier !== undefined && i.debut <= dernier.fin + 1) dernier.fin = Math.max(dernier.fin, i.fin)
    else reunis.push({ ...i })
  }
  return reunis.map((i) => ({ debut: depuisJour(i.debut), fin: depuisJour(i.fin) }))
}

/** Un contrôle cohérent et daté aux deux bouts : un relevé que le cabinet a contrôlé, qu'il tienne encore ou non. */
export function estUnReleveControle(controle: ControleARelire): boolean {
  return controle.coherent && !!controle.periode_debut && !!controle.periode_fin && controle.periode_debut <= controle.periode_fin
}

/** Ce que l'import fait de la convention d'un relevé (REL-BQ1-Q3 (A)) : rien à demander sans contrôle qui boucle (le relevé ne
 *  couvre rien) ; la poser quand le fichier la prouve ; la demander au cabinet sinon. */
export type ConventionALImport =
  | { etat: 'sans_objet' }
  | { etat: 'prouvee'; convention: ConventionDuSolde }
  | { etat: 'a_demander'; jour: string }

/** Le contrôle d'un fichier à l'import (lib/soldeReleve.ts, `ControleSolde`) : ce que la preuve en lit. */
export interface ControleDuFichier { coherent: boolean; dateInitiale: string }

/**
 * La convention que le FICHIER prouve, sinon qu'il faut demander. Un relevé qui boucle et qui porte, au jour de son solde
 * d'ouverture, des opérations au total non nul (en centimes entiers) s'ouvre le MATIN : lu la veille au soir, ce solde les
 * compterait déjà, et le relevé ne bouclerait pas. Sans opération ce jour-là, ou à un total nul, les deux lectures bouclent :
 * le fichier ne prouve rien, et la veille au soir ne se prouve jamais par le fichier seul. Sans contrôle, ou qui ne boucle
 * pas, rien à demander. Les opérations reçues sont celles que le contrôle a sommées.
 */
export function conventionALImport(
  controle: ControleDuFichier | null, operations: readonly { date: string; montant: number }[],
): ConventionALImport {
  if (controle === null || !controle.coherent) return { etat: 'sans_objet' }
  const jour = controle.dateInitiale.slice(0, 10)
  let net = 0
  for (const o of operations) if (o.date.slice(0, 10) === jour) net += centimes(o.montant)
  return net !== 0 ? { etat: 'prouvee', convention: 'matin' } : { etat: 'a_demander', jour }
}

/** La réponse du cabinet à la question de l'import : une convention, ou « je ne sais pas » (gardée nulle : le chaînage dira). */
export type ReponseDeLaConvention = ConventionDuSolde | 'inconnue'

/** La convention que l'import garde avec le contrôle : la prouvée ; la réponse du cabinet ; nulle sans objet ou sans savoir. */
export function conventionAGarder(a: ConventionALImport, reponse: ReponseDeLaConvention | null): ConventionDuSolde | null {
  if (a.etat === 'prouvee') return a.convention
  if (a.etat === 'sans_objet' || reponse === null || reponse === 'inconnue') return null
  return reponse
}

/** Ce que l'écran d'import dit sous le bouton tant que la question n'a pas de réponse. */
export const REFUS_SANS_CONVENTION = 'Dites d’abord la date du solde d’ouverture de ce relevé (ci-dessus) : l’import l’attend.'

/** Les trois réponses, dans l'ordre de l'écran, pour le jour du solde d'ouverture (AAAA-MM-JJ). */
export function choixDeLaConvention(jour: string): { valeur: ReponseDeLaConvention; libelle: string }[] {
  const date = formatDate(jour)
  return [
    { valeur: 'matin', libelle: `Le matin du ${date} : les opérations du ${date} sont sur ce relevé` },
    { valeur: 'veille_au_soir', libelle: `Le soir du ${date} : les opérations du ${date} sont sur le relevé précédent` },
    { valeur: 'inconnue', libelle: 'Je ne sais pas : la suite des relevés le dira' },
  ]
}
