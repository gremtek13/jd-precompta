// LE JOUR « COUVERT » PAR UN RELEVÉ CONTRÔLÉ, REVÉRIFIÉ À LA LECTURE (REL-BQ1 (A), décision du cabinet du 14/12/2026 :
// « concevoir un nouveau contrôle au moment de la lecture » ; docs/conceptions/70-releve-rapproche-sans-contrepartie-et-
// couverture-relue.md, § 2). Le contrôle d'un relevé (`controles_releves_bancaires`) se juge UNE fois, à l'import :
// `coherent` dit que le solde d'ouverture plus les mouvements du fichier font le solde final, et `somme_mouvements` garde la
// somme de ces mouvements (lib/soldeReleve.ts, `controlerSolde`). Un mouvement retiré ou ajouté ensuite dans sa période
// laissait le mois « couvert » alors que ses totaux ne tombaient plus juste. Ce module revérifie, à chaque lecture, que chaque
// contrôle tient encore, et ne rend couverts que les jours de ceux qui tiennent. Module PUR : ni base, ni `supabase.ts`.
//
// LA RÈGLE. Un contrôle cohérent, daté aux deux bouts, TIENT quand la somme, en centimes entiers, des mouvements de son compte
// datés de sa période égale encore son `somme_mouvements` (chaque montant arrondi au centime une fois, comme à l'import). La
// période se lit des deux façons que lib/suiteDesReleves.ts décrit déjà pour le solde d'ouverture :
//   - le MATIN de `periode_debut` (le solde d'AVANT les mouvements de ce jour) : les mouvements du `periode_debut` au
//     `periode_fin`, bornes comprises — la règle de la conception ; le contrôle couvre alors ces jours, comme hier ;
//   - la VEILLE AU SOIR, pour une banque qui date le solde d'ouverture du soir d'avant (« ancien solde au 31/12 » en tête du
//     relevé de janvier) : les mouvements de `periode_debut` sont alors ceux du relevé PRÉCÉDENT, la somme se fait du
//     lendemain de `periode_debut` à `periode_fin`, et le contrôle ne couvre que ces jours-là. Cette lecture ne sert que si la
//     première ne tient pas : en base inchangée, rien ne bouge. Sans elle, chaque relevé ainsi daté dont le relevé précédent
//     porte une opération de son dernier jour se dirait « non couvert » à tort.
// Sinon le contrôle ne tient plus : ses jours ne sont plus couverts — le mois se dit « non couvert », ou « en partie » si un
// autre relevé en couvre un morceau —, jamais 0. Un relevé incohérent à l'import, ou sans ses deux dates, ne couvre rien,
// comme hier ; une somme absente de la lecture (une colonne oubliée) ne couvre rien non plus : le côté fermé.
//
// DEUX RELEVÉS QUI SE RECOUVRENT. Chaque contrôle se juge SEUL, sur TOUS les mouvements de son compte datés de sa période,
// quel que soit le fichier qui les a importés : le dédoublonnage de l'import garde un mouvement commun sous le nom du PREMIER
// fichier (lib/importReleve.ts, `partagerParMultiplicite`), et la somme par période le compte une fois. Deux relevés fidèles
// qui se recouvrent tiennent tous les deux ; un même fichier importé sous deux noms aussi. Un relevé arrêté avant une
// opération de son dernier jour, que le suivant porte, ne tient plus : ses jours ne sont couverts que par le suivant, et son
// mois se dit « non couvert » (REL-BQ1-Q1 (A) : ne pas le tolérer, sans lire le nom du fichier). Un dédoublonnage manqué — un
// même mouvement inséré deux fois — défait les deux relevés : les totaux du mois compteraient le double.
//
// CE QU'UNE SOMME NE VOIT PAS. Deux changements qui se compensent dans une même période (un mouvement retiré, un autre du même
// montant ajouté), ou un mouvement déplacé d'un jour à l'autre DANS la période : la somme reste juste, le contrôle tient. Le
// contrôle de l'import ne voyait pas mieux (une somme et deux soldes).
//
// PAR COMPTE (MCB4). Les mouvements et les contrôles reçus sont ceux d'UN compte : les appelants partagent déjà par compte
// (`partageDesComptes` côté client, `comptesCouverts` côté cabinet). Une lecture partielle ne se juge pas : chaque appelant se
// tait avant d'appeler, et ce module ne dit jamais « non couvert » d'une lecture ratée.
//
// LA CHARGE. Les mouvements se trient une fois par date et se cumulent ; chaque contrôle lit ses sommes par recherche
// dichotomique : O(M log M + C log M) pour M mouvements et C contrôles, jamais M × C.

/** Ce qu'un contrôle de relevé apporte : sa cohérence à l'import, sa période et la somme mesurée à l'import. */
export interface ControleARelire {
  coherent: boolean
  periode_debut?: string | null
  periode_fin: string | null
  /** La somme des mouvements du fichier, en euros, mesurée à l'import. */
  somme_mouvements: number
}

/** Ce qu'un mouvement du relevé en base apporte : sa date (AAAA-MM-JJ) et son montant signé, en euros. */
export interface MouvementARelire { date: string; montant: number }

/** Des jours couverts, bornes comprises (AAAA-MM-JJ). */
export interface PeriodeCouverte { debut: string; fin: string }

/** La lecture de la période qui a fait tenir le contrôle. */
export type LectureDeLaPeriode = 'matin' | 'veille_au_soir'

/** Pourquoi un contrôle ne couvre rien. */
export type RaisonQuiNeTientPas =
  // Le contrôle de l'import n'a pas bouclé : il ne couvrait déjà rien.
  | 'incoherent'
  // Une date manque, ou la période est à l'envers : il ne couvrait déjà rien.
  | 'sans_periode'
  // La somme de l'import n'est pas dans la lecture : rien ne se revérifie, rien ne se couvre.
  | 'somme_illisible'
  // La somme des mouvements de sa période, sous aucune des deux lectures, n'est plus celle du relevé.
  | 'mouvements_changes'

export type ControleRelu<C> =
  | { controle: C; tient: true; lecture: LectureDeLaPeriode; couvre: PeriodeCouverte | null }
  | { controle: C; tient: false; raison: RaisonQuiNeTientPas }

const JOUR_MS = 86_400_000
const deux = (n: number) => String(n).padStart(2, '0')
const centimes = (montant: number) => Math.round(montant * 100)

function versJour(date: string): number {
  return Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / JOUR_MS
}
function depuisJour(n: number): string {
  const d = new Date(n * JOUR_MS)
  return `${d.getUTCFullYear()}-${deux(d.getUTCMonth() + 1)}-${deux(d.getUTCDate())}`
}

/** Les mouvements triés par jour, et leurs sommes cumulées en centimes : `cumul[i]` est la somme des `i` premiers. */
function sommesCumulees(mouvements: readonly MouvementARelire[]): { jours: string[]; cumul: number[] } {
  const tries = mouvements.map((m) => ({ jour: m.date.slice(0, 10), centimes: centimes(m.montant) }))
    .sort((a, b) => (a.jour < b.jour ? -1 : a.jour > b.jour ? 1 : 0))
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
 * Chaque contrôle relu sur les mouvements de son compte, dans l'ordre reçu : s'il tient, la lecture qui le fait tenir et les
 * jours qu'il couvre (nuls pour un relevé d'un seul jour lu la veille au soir) ; sinon, pourquoi.
 */
export function relireLesControles<C extends ControleARelire>(
  controles: readonly C[], mouvements: readonly MouvementARelire[],
): ControleRelu<C>[] {
  const { jours, cumul } = sommesCumulees(mouvements)
  return controles.map((controle): ControleRelu<C> => {
    if (!controle.coherent) return { controle, tient: false, raison: 'incoherent' }
    const debut = controle.periode_debut ?? null
    const fin = controle.periode_fin
    if (!debut || !fin || debut > fin) return { controle, tient: false, raison: 'sans_periode' }
    const somme = controle.somme_mouvements
    if (typeof somme !== 'number' || !Number.isFinite(somme)) return { controle, tient: false, raison: 'somme_illisible' }
    const attendu = centimes(somme)
    const jusquA = rang(jours, fin, true)
    if (cumul[jusquA] - cumul[rang(jours, debut, false)] === attendu) return { controle, tient: true, lecture: 'matin', couvre: { debut, fin } }
    if (cumul[jusquA] - cumul[rang(jours, debut, true)] === attendu) {
      const lendemain = depuisJour(versJour(debut) + 1)
      return { controle, tient: true, lecture: 'veille_au_soir', couvre: lendemain <= fin ? { debut: lendemain, fin } : null }
    }
    return { controle, tient: false, raison: 'mouvements_changes' }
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
