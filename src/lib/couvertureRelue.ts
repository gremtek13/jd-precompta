// LE JOUR « COUVERT » PAR UN RELEVÉ CONTRÔLÉ, REVÉRIFIÉ À LA LECTURE (REL-BQ1 (A), décision du cabinet du 14/12/2026 :
// « concevoir un nouveau contrôle au moment de la lecture » ; docs/conceptions/70-releve-rapproche-sans-contrepartie-et-
// couverture-relue.md, § 2). Le contrôle d'un relevé (`controles_releves_bancaires`) se juge UNE fois, à l'import :
// `coherent` dit que le solde d'ouverture plus les mouvements du fichier font le solde final, et `somme_mouvements` garde la
// somme de ces mouvements (lib/soldeReleve.ts, `controlerSolde`). Un mouvement retiré ou ajouté ensuite dans sa période
// laissait le mois « couvert » alors que ses totaux ne tombaient plus juste. Ce module revérifie, à chaque lecture, que chaque
// contrôle tient encore, et ne rend couverts que les jours de ceux qui tiennent. Module PUR : ni base, ni `supabase.ts`.
//
// SON DRAPEAU, LEVÉ AVEC SA MIGRATION. `COUVERTURE_RELUE_PREVUE` se lève dans le commit qui range la préparée n° 55 dans
// l'export (REL-BQ1-Q5 (A), décision du cabinet du 17/12/2026 ; REL-BQ1-migration (A) : par l'outil, la restauration rejouée et
// REL-BQ1-Q6 tranchée) : chaque lecteur relit ses contrôles par ce module, et l'import garde la convention. Baissé — l'état
// d'avant, que les tests jouent encore par un accesseur —, chacun rend ce qu'il rendait (la couverture jugée à l'import) et ses
// lectures demandent les colonnes d'hier ; c'est aussi le premier geste d'un retour (le drapeau baissé, puis le retour collé).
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
//     disent ensemble — ce dernier recours est tombé avec REL-BQ1-Q9 (lib/conventionAuxSeulsVoisins.ts, la n° 56, rangée dans
//     l'export sous 20261218202731, 327 ; le drapeau levé) : un relevé importé n'importe où sur le compte l'ôtait ou
//     l'imposait à des relevés d'avant que rien n'avait touché ;
//   - sinon, aucune : le relevé ne couvre rien (le côté fermé).
//
// LA CONVENTION GARDÉE AVEC LE CONTRÔLE (REL-BQ1-Q2 et Q3 (A), décisions du cabinet du 17/12/2026 ; la n° 55,
// `convention_du_solde_et_couverture_relue`, rangée dans l'export sous 20261218152118). Le contrôle garde la convention de son solde d'ouverture (`convention_du_solde`,
// nulle d'emblée) : l'import la pose quand le fichier la PROUVE (`conventionALImport` : une opération du fichier datée du jour
// du solde d'ouverture, au total non nul, dans un relevé qui boucle — la veille au soir, elle serait comptée deux fois) ou,
// sinon, quand l'ENCHAÎNEMENT avec le relevé précédent du compte la prouve (REL-BQ1-Q6 (A), décision du cabinet du 17/12/2026 :
// « Ne demander que si ni le fichier ni l'enchaînement des relevés ne le prouvent ; sinon garder ce que dit l'enchaînement »),
// et la demande au cabinet dans les autres cas, qui peut répondre qu'il ne sait pas. Gardée, elle passe AVANT le chaînage, pour
// son relevé seul ; nulle, le chaînage d'hier. La base lit la même règle (`couverture_du_releve`, la même migration), dans le
// même ordre. Les contrôles d'avant restent nuls (REL-BQ1-Q7 (A) : « l'enchaînement suffit, et un nouvel import la pose »).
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

import { CONVENTION_AUX_SEULS_VOISINS_PREVUE } from './conventionAuxSeulsVoisins'
import { formatDate } from './format'

/** REL-BQ1 : levé avec la migration n° 55 rangée dans l'export (REL-BQ1-Q5 (A)). Levé, chaque lecteur relit chaque contrôle
 *  par ce module et l'import garde la convention du solde ; baissé (l'état d'avant, gardé par les tests), chaque lecteur rend
 *  ce qu'il rendait (la couverture jugée à l'import) et ses lectures demandent les colonnes d'hier. */
export const COUVERTURE_RELUE_PREVUE: boolean = true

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
  /** La convention gardée avec le contrôle (la migration n° 55) : nulle ou absente, le chaînage la dit. Une lecture du
   *  drapeau baissé ne la demande pas. */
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

/** Les relevés datés, rangés comme lib/suiteDesReleves.ts (par début, fin, identifiant), chacun avec son PRÉCÉDENT : parmi ceux
 *  rangés avant lui, celui qui va le plus loin — un relevé contenu dans un autre ne devient le précédent de personne. La lecture
 *  (`conventionsDesSoldes`) et l'import (`conventionALImport`) le tirent de cette seule fonction. */
function avecLeurPrecedent<C extends ControleARelire>(controles: readonly C[]): { releve: C & Date_; precedent: (C & Date_) | null }[] {
  const dates = controles
    .filter((k): k is C & Date_ => !!k.periode_debut && !!k.periode_fin)
    .sort((a, b) => compare(a.periode_debut, b.periode_debut) || compare(a.periode_fin, b.periode_fin) || compare(a.id, b.id))
  const rangees: { releve: C & Date_; precedent: (C & Date_) | null }[] = []
  let precedent: (C & Date_) | null = null
  for (const releve of dates) {
    rangees.push({ releve, precedent })
    if (precedent === null || releve.periode_fin > precedent.periode_fin) precedent = releve
  }
  return rangees
}

/**
 * La convention du solde d'ouverture de chaque relevé daté : celle que son contrôle garde ; sinon, lue au chaînage des soldes
 * (l'en-tête), celle que dit son précédent ; sinon celle que dit son suivant ; sinon celle que tous les chaînages du compte disent
 * ensemble — jamais, `CONVENTION_AUX_SEULS_VOISINS_PREVUE` levé (REL-BQ1-Q9) ; sinon `null`. Une convention gardée ne vote pas
 * pour ses voisins : le chaînage ne lit que les soldes. Les contrôles reçus sont ceux d'UN compte, à soldes lus (`lectureIncomplete`).
 */
export function conventionsDesSoldes<C extends ControleARelire>(controles: readonly C[]): Map<C, ConventionDuSolde | null> {
  const rangees = avecLeurPrecedent(controles)
  const propres = new Map<C, Jonction>()
  const parLeSuivant = new Map<C, Set<ConventionDuSolde>>()
  for (const { releve, precedent } of rangees) {
    const j = precedent === null ? 'inconnue' : jonction(precedent, releve)
    propres.set(releve, j)
    if (precedent !== null && estUneConvention(j)) {
      const dites = parLeSuivant.get(precedent) ?? new Set<ConventionDuSolde>()
      parLeSuivant.set(precedent, dites.add(j))
    }
  }
  // REL-BQ1-Q9, levé : le compte ne date plus rien, ses voisins seuls (un import lointain ne change plus un relevé d'avant).
  const votes = new Set([...propres.values()].filter(estUneConvention))
  const duCompte = !CONVENTION_AUX_SEULS_VOISINS_PREVUE && votes.size === 1 ? [...votes][0] : null
  const conventions = new Map<C, ConventionDuSolde | null>()
  for (const { releve: k } of rangees) {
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

/** Ce que l'import fait de la convention d'un relevé (REL-BQ1-Q3 et Q6 (A)) : rien à demander sans contrôle qui boucle (le relevé
 *  ne couvre rien) ; la poser quand le fichier la prouve, ou sinon l'enchaînement avec le relevé précédent du compte (`par`) ; la
 *  demander au cabinet sinon. */
export type ConventionALImport =
  | { etat: 'sans_objet' }
  | { etat: 'prouvee'; convention: ConventionDuSolde; par: 'fichier' | 'enchainement' }
  | { etat: 'a_demander'; jour: string }

/** Le contrôle d'un fichier à l'import (lib/soldeReleve.ts, `ControleSolde`) : ce que la preuve en lit — ses deux dates et ses
 *  deux soldes, que l'enchaînement confronte au relevé précédent. */
export interface ControleDuFichier { coherent: boolean; dateInitiale: string; dateFinale: string; soldeInitial: number; soldeFinal: number }

/** Les relevés déjà contrôlés du compte de l'import, lus en ENTIER, et le nom du fichier importé : le contrôle qui porte ce nom
 *  est celui que l'import remplace (il s'écrit sur le dossier et le nom du fichier), il ne s'enchaîne pas à lui-même. `null` :
 *  ils n'ont pas été lus, ou pas en entier — l'enchaînement ne prouve alors rien, et la question se pose. Obligatoire : un
 *  appelant qui l'oublierait poserait la question à chaque import. */
export type EnchainementALImport = {
  controles: readonly (ControleARelire & { source_fichier: string | null })[]
  fichier: string | null
} | null

/**
 * La convention que le FICHIER prouve, sinon l'ENCHAÎNEMENT avec le relevé précédent du compte, sinon qu'il faut demander.
 *
 * Le fichier : un relevé qui boucle et qui porte, au jour de son solde d'ouverture, des opérations au total non nul (en centimes
 * entiers) s'ouvre le MATIN — lu la veille au soir, ce solde les compterait déjà, et le relevé ne bouclerait pas. Sans
 * opération ce jour-là, ou à un total nul, les deux lectures bouclent : le fichier ne prouve rien, et la veille au soir ne se
 * prouve jamais par le fichier seul. Il passe AVANT l'enchaînement : sa preuve est une conséquence du contrôle, celle de
 * l'enchaînement suppose un précédent fidèle (un précédent arrêté avant une opération de son dernier jour se lit « la veille
 * au soir » à tort).
 *
 * L'enchaînement (REL-BQ1-Q6 (A)) : la règle du chaînage de la lecture (`jonction`), sur le précédent que la lecture lui
 * donnera — parmi les relevés du compte rangés avant lui, celui qui va le plus loin (`avecLeurPrecedent`) : clos la VEILLE de
 * son premier jour sur son solde d'ouverture, le matin ; clos le JOUR MÊME sur ce solde, la veille au soir. Rien d'autre ne
 * prouve : ni un précédent clos le jour même sur un autre solde (« pas la veille au soir » ne dit pas « le matin »), ni ce que
 * disent son suivant ou les autres relevés du compte (la même banque datant ses relevés de la même façon : une présomption,
 * que la lecture applique encore à une convention nulle, jamais une preuve) — le premier relevé d'un compte, et un relevé qui
 * ne s'enchaîne à rien, posent la question. Le précédent peut dépendre de l'identifiant que la base donnera au contrôle (un
 * relevé de la même période déjà importé sous un autre nom) : le fichier se range avant puis après lui, et la preuve tient si
 * ces précédents ne disent qu'UNE convention — l'un peut ne rien dire (« pas la veille au soir », un relevé qui ne s'enchaîne
 * pas), aucun n'en dit une autre ; sinon, la question.
 *
 * CE QUI SE GARDE : la convention que l'enchaînement prouve s'écrit dans la colonne, comme celle du fichier — « garder ce
 * que dit l'enchaînement ». Laissée nulle, la lecture la redéduirait à chaque fois du relevé précédent : qu'il soit retiré,
 * ou remplacé par un fichier qui ne s'enchaîne plus (un export arrêté avant la fin du mois), et le relevé, que rien n'a
 * changé, deviendrait « convention inconnue » et ne couvrirait plus rien. Écrite, elle reste ce que les deux soldes
 * imprimés ont prouvé le jour de l'import, un fait du fichier, pas de son voisin. Une convention gardée ne vote pas pour ses
 * voisins (`conventionsDesSoldes`) : écrite, elle ne change rien à leur lecture.
 */
export function conventionALImport(
  controle: ControleDuFichier | null, operations: readonly { date: string; montant: number }[], enchainement: EnchainementALImport,
): ConventionALImport {
  if (controle === null || !controle.coherent) return { etat: 'sans_objet' }
  const jour = controle.dateInitiale.slice(0, 10)
  let net = 0
  for (const o of operations) if (o.date.slice(0, 10) === jour) net += centimes(o.montant)
  if (net !== 0) return { etat: 'prouvee', convention: 'matin', par: 'fichier' }
  const parLePrecedent = enchainement === null ? null : conventionParLePrecedent(controle, enchainement)
  return parLePrecedent === null ? { etat: 'a_demander', jour } : { etat: 'prouvee', convention: parLePrecedent, par: 'enchainement' }
}

/** Ce que l'enchaînement avec le relevé précédent prouve du fichier (voir `conventionALImport`), ou `null`. */
function conventionParLePrecedent(controle: ControleDuFichier, { controles, fichier }: NonNullable<EnchainementALImport>): ConventionDuSolde | null {
  const autres = controles.filter((k) => fichier === null || k.source_fichier !== fichier)
  // Un solde non lu : rien ne s'enchaîne (le côté fermé : la question).
  if (!autres.every((k) => estLu(k.solde_initial) && estLu(k.solde_final))) return null
  const dites = new Set<Jonction>()
  // Rangé avant, puis après, tout relevé de la même période : '' et '\uffff' encadrent tout identifiant de la base.
  for (const id of ['', '\uffff']) {
    const lui: ControleARelire = {
      id, coherent: controle.coherent, periode_debut: controle.dateInitiale.slice(0, 10), periode_fin: controle.dateFinale.slice(0, 10),
      solde_initial: controle.soldeInitial, solde_final: controle.soldeFinal,
    }
    const rangee = avecLeurPrecedent<ControleARelire>([...autres, lui]).find((r) => r.releve === lui)
    dites.add(rangee === undefined || rangee.precedent === null ? 'inconnue' : jonction(rangee.precedent, rangee.releve))
  }
  const conventions = [...dites].filter(estUneConvention)
  return conventions.length === 1 ? conventions[0] : null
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
