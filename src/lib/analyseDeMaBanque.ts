import { variation } from './analyseClient'
import { libelleDuMois } from './banqueClient'
import { partageDesComptes, type CompteDuClient, type ComptesDuClient } from './banqueClientParCompte'
import { joursAttendusDuMois } from './releveParCompte'
import { COUVERTURE_RELUE_PREVUE, estUnReleveControle, lectureIncomplete, periodesCouvertes } from './couvertureRelue'
import { formatDate } from './format'
import type { LectureComplete } from './lectureComplete'

// « MON ANNÉE » DANS « MA BANQUE » (espace client ; demande du cabinet du 16/11/2026 : « une analyse sur l'année et sur les
// années précédentes »). Un module PUR : l'écran a déjà lu les mouvements du relevé et les contrôles des relevés
// (lib/banqueClientLecture.ts), en entier ; le module en tire, année par année, les entrées, les sorties et leur différence,
// mois par mois, et la comparaison de l'année à la même période de l'année d'avant. Rien de plus n'est lu.
//
//  1. RIEN DE COMPTABLE : des dates et des montants du relevé, rien d'autre — ni catégorie, ni compte du plan, ni écriture, ni
//     libellé (celui de la banque nomme qui a payé). Une entrée est un mouvement positif, une sortie un mouvement négatif.
//  2. UN MOIS SE COMPTE S'IL EST COUVERT : chaque jour du mois tombe dans la période d'un relevé dont le cabinet a contrôlé le
//     solde, cohérent (le contrôle de l'import : solde d'ouverture + mouvements = solde final). Un relevé ainsi contrôlé porte
//     TOUS les mouvements de sa période ; un mois hors de ces périodes peut en manquer sans un mot, et il se dit « non
//     couvert », jamais 0. Un mois couvert du 1er à un jour J seulement (le mois en cours, un relevé coupé) se compte jusqu'à
//     J, et le dit. Un mois qui n'a pas commencé est « à venir ». Le mois civil EN COURS (celui du jour de Paris que l'écran
//     passe, jamais lu ici) qu'aucun relevé contrôlé ne couvre encore est « en cours », pas « non couvert » : son relevé ne peut
//     pas encore exister, et rien ne le réclame (parcours du praticien, 18/12/2026). Il ne se compte pas plus pour autant — ni
//     dans les totaux, ni dans la comparaison : aucun chiffre ne change. Le drapeau `COUVERTURE_RELUE_PREVUE` levé (REL-BQ1 (A),
//     lib/couvertureRelue.ts), seul couvre un relevé dont le contrôle TIENT ENCORE à la lecture : les mouvements de son compte
//     font toujours, sur sa période, la somme mesurée à l'import ; une somme, un solde ou un montant non lu rend l'analyse muette.
//  3. LA COMPARAISON se fait du 1er janvier au dernier jour couvert SANS INTERRUPTION depuis le 1er janvier (le cumul à date),
//     contre la même période de l'année d'avant, couverte elle aussi en entier ; sinon elle se tait, en disant pourquoi.
//  4. MUETTE sur une lecture partielle (mouvements ou relevés contrôlés) : aucun chiffre, jamais « 0 ».
//  5. UN COMPTE OUVERT OU CLOS EN COURS D'ANNÉE (relecture adverse du 12/12/2026) : un mois entier avant le mois de son
//     ouverture, ou après celui de sa clôture, n'est pas « non couvert » — aucun relevé n'y manque, et le client ne doit pas
//     être invité à en envoyer un : il se dit « hors du compte », sans chiffre (jamais 0). Les dates sont celles que le cabinet
//     a saisies (`ouvert_le`, `clos_le`) ; sans date, rien ne change. Les années offertes s'arrêtent à celle de la clôture.
//  6. PLUSIEURS COMPTES BANCAIRES (MCB7) : le partage de « Ma banque » (`partageDesComptes`) ; chaque compte a SON année, et
//     AUCUN TOTAL des comptes ne se fait — le client ne lit pas ce qui marque un virement d'un compte à l'autre, qui gonflerait
//     les entrées ET les sorties d'un total. L'écran d'aujourd'hui n'additionne pas non plus les soldes des comptes.
//
// En centimes entiers : un montant du relevé est arrondi au centime une fois, puis tout s'additionne en entiers.

export type MouvementAnalyse = { id: string; date: string; montant: number; compte_bancaire_id?: string | null }
export type ControleAnalyse = {
  id: string
  coherent: boolean
  periode_debut?: string | null
  periode_fin: string | null
  /** Les soldes imprimés et la somme mesurée à l'import : ce que la lecture revérifie, le drapeau `COUVERTURE_RELUE_PREVUE`
   *  levé (REL-BQ1, lib/couvertureRelue.ts) ; baissé, ils ne sont pas lus. */
  solde_initial?: number | null
  solde_final?: number | null
  somme_mouvements?: number | null
  /** La convention du solde d'ouverture gardée avec le contrôle (préparée n° 55), lue avec eux, le drapeau levé. */
  convention_du_solde?: 'matin' | 'veille_au_soir' | null
  compte_bancaire_id?: string | null
}

/** Une période couverte, bornes comprises (AAAA-MM-JJ). */
export interface Intervalle { debut: string; fin: string }

export interface Totaux {
  entrees: number
  sorties: number
  /** Entrées moins sorties. */
  difference: number
}

export type EtatDuMois =
  | ({ mois: string; etat: 'couvert' } & Totaux)
  // `depuis` : le mois de l'ouverture du compte, couvert de `ouvert_le` (25/12/2026) ; absent, couvert depuis le 1er.
  | ({ mois: string; etat: 'en_partie'; jusquAu: string; depuis?: string } & Totaux)
  | { mois: string; etat: 'non_couvert' }
  | { mois: string; etat: 'en_cours' }
  | { mois: string; etat: 'a_venir' }
  | { mois: string; etat: 'hors_du_compte'; raison: HorsDuCompte }

/** Un mois entier avant le mois de l'ouverture du compte, ou après celui de sa clôture. */
export type HorsDuCompte = 'avant_ouverture' | 'apres_cloture'

/** Les dates de la vie d'un compte, telles que le cabinet les a saisies ; nulles, rien ne se juge. */
export interface VieDuCompte { ouvert_le: string | null; clos_le: string | null }
export const SANS_DATES_DU_COMPTE: VieDuCompte = { ouvert_le: null, clos_le: null }

export type ComparaisonDeLAnnee =
  | { etat: 'tue'; raison: string }
  | {
    etat: 'lue'
    /** Du 1er janvier de l'année à `jusquAu`, contre le 1er janvier de l'année d'avant à `jusquAuN1`. */
    jusquAu: string
    jusquAuN1: string
    n: Totaux
    n1: Totaux
    /** Un mois couvert plus tard dans l'année, au-delà d'une interruption : la comparaison s'arrête avant lui. */
    interrompue: boolean
  }

export interface AnneeDeMaBanque {
  annee: number
  mois: EtatDuMois[]
  /** La somme des mois couverts, en entier ou en partie. */
  totaux: Totaux
  /** Les douze mois couverts en entier. */
  complete: boolean
  moisCouvertsEnEntier: number
  comparaison: ComparaisonDeLAnnee
  /** Les dates du compte, que les mots de l'année citent. */
  vie: VieDuCompte
}

/** Ce que le module garde d'un compte : ses mouvements et ses périodes couvertes. */
export type SourceDUnCompte =
  | { etat: 'sans_releve' }
  | { etat: 'lue'; annees: number[]; intervalles: Intervalle[]; mouvements: MouvementAnalyse[]; vie: VieDuCompte }

export type AnalyseDeMaBanque =
  | { etat: 'muette'; raison: string }
  | { etat: 'un'; source: SourceDUnCompte }
  | { etat: 'comptes'; comptes: { compte: CompteDuClient; source: SourceDUnCompte }[] }

// ── Le calendrier civil, en jours entiers (aucun fuseau : des dates, pas des instants) ──────────────────────────────────
const JOUR_MS = 86_400_000
const deux = (n: number) => String(n).padStart(2, '0')
function versJour(date: string): number {
  return Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / JOUR_MS
}
function depuisJour(n: number): string {
  const d = new Date(n * JOUR_MS)
  return `${d.getUTCFullYear()}-${deux(d.getUTCMonth() + 1)}-${deux(d.getUTCDate())}`
}
/** Le dernier jour du mois AAAA-MM. */
export function dernierJourDuMois(mois: string): string {
  const annee = Number(mois.slice(0, 4))
  const m = Number(mois.slice(5, 7))
  return depuisJour(Date.UTC(annee, m, 1) / JOUR_MS - 1)
}
/**
 * Le même jour un an plus tôt ; le 29 février devient le 28. Le DERNIER jour de février donne le dernier jour de février
 * (le 28/02/2029, février entier, contre février 2028 entier, 29 compris) : la règle de « Mon analyse »
 * (`chiffreDAffairesFacture`, lib/analyseClient.ts) — un mois entier se compare à un mois entier.
 */
export function memeJourLAnneeDAvant(date: string): string {
  const veille = `${Number(date.slice(0, 4)) - 1}${date.slice(4)}`
  if (date.slice(5) === '02-29') return veille.replace(/-29$/, '-28')
  if (date.slice(5) === '02-28') return dernierJourDuMois(veille.slice(0, 7))
  return veille
}
const centimes = (montant: number) => Math.round(montant * 100)

// ── Les périodes couvertes ─────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Les périodes des relevés contrôlés cohérents et datés aux deux bouts, réunies : deux périodes qui se chevauchent ou se
 * touchent (le 31 puis le 1er) n'en font qu'une. Triées.
 */
export function intervallesCouverts(controles: readonly ControleAnalyse[]): Intervalle[] {
  const bruts = controles
    .filter((c) => c.coherent && c.periode_debut && c.periode_fin && c.periode_debut <= c.periode_fin)
    .map((c) => ({ debut: versJour(c.periode_debut as string), fin: versJour(c.periode_fin as string) }))
    .sort((a, b) => a.debut - b.debut)
  const reunis: { debut: number; fin: number }[] = []
  for (const i of bruts) {
    const dernier = reunis[reunis.length - 1]
    if (dernier !== undefined && i.debut <= dernier.fin + 1) dernier.fin = Math.max(dernier.fin, i.fin)
    else reunis.push({ ...i })
  }
  return reunis.map((i) => ({ debut: depuisJour(i.debut), fin: depuisJour(i.fin) }))
}

/** Le dernier jour couvert sans interruption depuis `jour` (compris), ou null si `jour` n'est pas couvert. */
export function finDeCouverture(intervalles: readonly Intervalle[], jour: string): string | null {
  return intervalles.find((i) => i.debut <= jour && jour <= i.fin)?.fin ?? null
}

function totaux(mouvements: readonly MouvementAnalyse[], du: string, au: string): Totaux {
  let entrees = 0
  let sorties = 0
  for (const m of mouvements) {
    if (m.date < du || m.date > au) continue
    const c = centimes(m.montant)
    if (c > 0) entrees += c
    else sorties -= c
  }
  return { entrees, sorties, difference: entrees - sorties }
}

// ── La lecture d'un compte ─────────────────────────────────────────────────────────────────────────────────────────────
/** Les années offertes : de la plus ancienne que le relevé touche jusqu'à l'année en cours, sans trou, de la récente à l'ancienne. */
function anneesOffertes(
  intervalles: readonly Intervalle[], mouvements: readonly MouvementAnalyse[], aujourdHui: string, vie: VieDuCompte,
): number[] {
  // Un compte clos s'arrête à l'année de sa clôture (une clôture à venir : l'année en cours, comme hier).
  const enCours = Math.min(Number(aujourdHui.slice(0, 4)), vie.clos_le === null ? Infinity : Number(vie.clos_le.slice(0, 4)))
  const toutes = [...intervalles.map((i) => Number(i.debut.slice(0, 4))), ...mouvements.map((m) => Number(m.date.slice(0, 4)))]
  const premiere = Math.min(enCours, ...toutes)
  const derniere = Math.max(enCours, ...toutes)
  const annees: number[] = []
  for (let a = derniere; a >= premiere; a -= 1) annees.push(a)
  return annees
}

/** `vie` : les dates du compte ; sans elles (`SANS_DATES_DU_COMPTE`, le défaut), aucun mois n'est « hors du compte ». */
export function sourceDUnCompte(
  mouvements: readonly MouvementAnalyse[], controles: readonly ControleAnalyse[], aujourdHui: string,
  vie: VieDuCompte = SANS_DATES_DU_COMPTE,
): SourceDUnCompte {
  // REL-BQ1, le drapeau levé : seuls couvrent les relevés dont le contrôle tient encore sur les mouvements du compte ; des
  // relevés contrôlés qui ne tiennent plus laissent l'année se lire, leurs mois « non couverts », jamais « aucun relevé ».
  const intervalles = COUVERTURE_RELUE_PREVUE ? periodesCouvertes(controles, mouvements) : intervallesCouverts(controles)
  if (COUVERTURE_RELUE_PREVUE ? !controles.some(estUnReleveControle) : intervalles.length === 0) return { etat: 'sans_releve' }
  const dates = { ouvert_le: vie.ouvert_le, clos_le: vie.clos_le }
  return { etat: 'lue', annees: anneesOffertes(intervalles, mouvements, aujourdHui, dates), intervalles, mouvements: [...mouvements], vie: dates }
}

/**
 * L'analyse de « Ma banque » : muette sur une lecture partielle ou des comptes qui ne se partagent pas ; sinon un compte
 * (`un`, l'écran d'hier) ou chacun des comptes, jamais leur total.
 */
export function analyseDeMaBanque(entree: {
  mouvements: LectureComplete<MouvementAnalyse>
  controles: LectureComplete<ControleAnalyse>
  comptes: ComptesDuClient
  aujourdHui: string
}): AnalyseDeMaBanque {
  const { mouvements, controles, comptes, aujourdHui } = entree
  if (!mouvements.complete) return { etat: 'muette', raison: ANALYSE_MUETTE_MOUVEMENTS }
  if (!controles.complete) return { etat: 'muette', raison: ANALYSE_MUETTE_RELEVES }
  // REL-BQ1, le drapeau levé : une somme, un solde ou un montant que la lecture n'a pas rendu ne se relit pas ; l'analyse se tait
  // comme sur une lecture partielle, jamais « non couvert ».
  const manque = COUVERTURE_RELUE_PREVUE ? lectureIncomplete(controles.lignes, mouvements.lignes) : null
  if (manque !== null) return { etat: 'muette', raison: manque.de === 'mouvements' ? ANALYSE_MUETTE_MOUVEMENTS : ANALYSE_MUETTE_RELEVES }
  const partage = partageDesComptes(comptes, [...mouvements.lignes, ...controles.lignes])
  if (partage.etat === 'retenue') return { etat: 'muette', raison: ANALYSE_MUETTE_COMPTES }
  if (partage.etat === 'un') {
    // Un seul compte lu : ses dates comptent aussi ; le drapeau baissé (`sans_objet`), aucune.
    const seul = comptes.etat === 'lus' && comptes.comptes.length === 1 ? comptes.comptes[0] : SANS_DATES_DU_COMPTE
    return { etat: 'un', source: sourceDUnCompte(mouvements.lignes, controles.lignes, aujourdHui, seul) }
  }
  return {
    etat: 'comptes',
    comptes: partage.comptes.map((compte) => ({
      compte,
      source: sourceDUnCompte(
        mouvements.lignes.filter((m) => m.compte_bancaire_id === compte.id),
        controles.lignes.filter((c) => c.compte_bancaire_id === compte.id),
        aujourdHui,
        compte,
      ),
    })),
  }
}

// ── Une année ──────────────────────────────────────────────────────────────────────────────────────────────────────────
function horsDuCompte(vie: VieDuCompte, mois: string): HorsDuCompte | null {
  if (vie.ouvert_le !== null && mois < vie.ouvert_le.slice(0, 7)) return 'avant_ouverture'
  if (vie.clos_le !== null && mois > vie.clos_le.slice(0, 7)) return 'apres_cloture'
  return null
}

function etatDuMois(source: Extract<SourceDUnCompte, { etat: 'lue' }>, mois: string, aujourdHui: string): EtatDuMois {
  const premier = `${mois}-01`
  // Un relevé contrôlé qui couvre le mois l'emporte toujours : ce qui est lu se compte.
  const fin = premier > aujourdHui ? null : finDeCouverture(source.intervalles, premier)
  // Le mois de l'ouverture saisie du compte ne s'attend que de `ouvert_le` (`joursAttendusDuMois`, la règle des mois reçus,
  // 25/12/2026) : couvert de là, il se compte EN PARTIE — un point creux, jamais un mois entier contre un mois entier —, au lieu
  // de se dire « non couvert » et de réclamer un relevé des jours où le compte n'existait pas. Le mois de la clôture se disait
  // déjà en partie jusqu'à elle : il ne change pas.
  if (fin === null) {
    const { du } = joursAttendusDuMois({ compte: source.vie, lignes: source.mouvements }, mois)
    const depuis = du > premier && du <= aujourdHui ? finDeCouverture(source.intervalles, du) : null
    if (depuis !== null) {
      const jusquAu = depuis < dernierJourDuMois(mois) ? depuis : dernierJourDuMois(mois)
      return { mois, etat: 'en_partie', depuis: du, jusquAu, ...totaux(source.mouvements, du, jusquAu) }
    }
    const hors = horsDuCompte(source.vie, mois)
    if (hors !== null) return { mois, etat: 'hors_du_compte', raison: hors }
    if (premier > aujourdHui) return { mois, etat: 'a_venir' }
    // « En cours » seulement si AUCUN relevé contrôlé ne touche le mois : un relevé qui commence après le 1er prouve que celui des
    // premiers jours peut exister, et manque (relecture adverse du 18/12/2026) — le mois reste « non couvert » et le réclame.
    const dernierDuMois = dernierJourDuMois(mois)
    const touche = source.intervalles.some((i) => i.debut <= dernierDuMois && i.fin >= premier)
    return mois === aujourdHui.slice(0, 7) && !touche ? { mois, etat: 'en_cours' } : { mois, etat: 'non_couvert' }
  }
  const dernier = dernierJourDuMois(mois)
  if (fin >= dernier) return { mois, etat: 'couvert', ...totaux(source.mouvements, premier, dernier) }
  return { mois, etat: 'en_partie', jusquAu: fin, ...totaux(source.mouvements, premier, fin) }
}

function comparaison(
  source: Extract<SourceDUnCompte, { etat: 'lue' }>, annee: number, mois: readonly EtatDuMois[], aujourdHui: string,
): ComparaisonDeLAnnee {
  const premier = `${annee}-01-01`
  const finCouverte = finDeCouverture(source.intervalles, premier)
  if (finCouverte === null) return { etat: 'tue', raison: comparaisonSansDebut(annee) }
  const bornes = [finCouverte, `${annee}-12-31`, aujourdHui].sort()
  const jusquAu = bornes[0]
  const jusquAuN1 = memeJourLAnneeDAvant(jusquAu)
  const finN1 = finDeCouverture(source.intervalles, `${annee - 1}-01-01`)
  if (finN1 === null || finN1 < jusquAuN1) return { etat: 'tue', raison: comparaisonSansAnneeDAvant(annee - 1, jusquAuN1) }
  const interrompue = mois.some((m) => (m.etat === 'couvert' || m.etat === 'en_partie') && `${m.mois}-01` > jusquAu)
  return {
    etat: 'lue', jusquAu, jusquAuN1, interrompue,
    n: totaux(source.mouvements, premier, jusquAu),
    n1: totaux(source.mouvements, `${annee - 1}-01-01`, jusquAuN1),
  }
}

/** L'année `annee` d'un compte lu : ses douze mois, leurs totaux, et la comparaison à l'année d'avant. */
export function anneeDeMaBanque(source: Extract<SourceDUnCompte, { etat: 'lue' }>, annee: number, aujourdHui: string): AnneeDeMaBanque {
  const mois = Array.from({ length: 12 }, (_, i) => etatDuMois(source, `${annee}-${deux(i + 1)}`, aujourdHui))
  let entrees = 0
  let sorties = 0
  for (const m of mois) {
    if (m.etat === 'couvert' || m.etat === 'en_partie') { entrees += m.entrees; sorties += m.sorties }
  }
  const moisCouvertsEnEntier = mois.filter((m) => m.etat === 'couvert').length
  return {
    annee, mois, totaux: { entrees, sorties, difference: entrees - sorties },
    complete: moisCouvertsEnEntier === 12, moisCouvertsEnEntier,
    comparaison: comparaison(source, annee, mois, aujourdHui),
    vie: source.vie,
  }
}

// ── « Comparer les années » : une courbe par année cochée (demande du cabinet du 16/11/2026) ─────────────────────────────
// Les mêmes mois que l'année (`anneeDeMaBanque`), rien de recalculé : une mesure (entrées, sorties ou différence) lue sur
// chaque mois. Un mois non couvert n'a PAS de point — la courbe s'interrompt, jamais un 0 ; un mois couvert en partie a un
// point à part (`en_partie`), qui ne se relie pas à ses voisins : il ne compte qu'une partie du mois, et une ligne qui y
// descendrait ferait croire à une chute ; un mois à venir n'a rien.

export type MesureDesCourbes = 'entrees' | 'sorties' | 'difference'
export const MESURES_DES_COURBES: readonly { valeur: MesureDesCourbes; libelle: string }[] = [
  { valeur: 'entrees', libelle: 'Entrées' },
  { valeur: 'sorties', libelle: 'Sorties' },
  { valeur: 'difference', libelle: 'Différence' },
]

export type PointDeLaCourbe =
  | { mois: string; etat: 'couvert'; valeur: number }
  | { mois: string; etat: 'en_partie'; valeur: number; jusquAu: string; depuis?: string }
  | { mois: string; etat: 'non_couvert' }
  | { mois: string; etat: 'en_cours' }
  | { mois: string; etat: 'a_venir' }
  | { mois: string; etat: 'hors_du_compte'; raison: HorsDuCompte }

export interface CourbeDUneAnnee {
  annee: number
  /** Les douze mois, de janvier à décembre. */
  points: PointDeLaCourbe[]
  /** Les suites de mois couverts EN ENTIER qui se touchent, en index de mois (0 = janvier), bornes comprises : chacune un trait. */
  troncons: { debut: number; fin: number }[]
  /** La somme de la mesure sur les mois couverts, en entier ou en partie ; null si aucun ne l'est. */
  total: number | null
  /** Les mois couverts, en entier ou en partie. */
  moisCouverts: number
}

function courbeDUneAnnee(a: AnneeDeMaBanque, mesure: MesureDesCourbes): CourbeDUneAnnee {
  const points: PointDeLaCourbe[] = a.mois.map((m) => {
    switch (m.etat) {
      case 'couvert': return { mois: m.mois, etat: 'couvert', valeur: m[mesure] }
      case 'en_partie': return { mois: m.mois, etat: 'en_partie', valeur: m[mesure], jusquAu: m.jusquAu, ...(m.depuis === undefined ? {} : { depuis: m.depuis }) }
      case 'non_couvert': return { mois: m.mois, etat: 'non_couvert' }
      case 'en_cours': return { mois: m.mois, etat: 'en_cours' }
      case 'a_venir': return { mois: m.mois, etat: 'a_venir' }
      case 'hors_du_compte': return { mois: m.mois, etat: 'hors_du_compte', raison: m.raison }
    }
  })
  const troncons: { debut: number; fin: number }[] = []
  points.forEach((p, i) => {
    if (p.etat !== 'couvert') return
    const dernier = troncons[troncons.length - 1]
    if (dernier !== undefined && dernier.fin === i - 1) dernier.fin = i
    else troncons.push({ debut: i, fin: i })
  })
  const comptes = points.filter((p): p is Extract<PointDeLaCourbe, { valeur: number }> => p.etat === 'couvert' || p.etat === 'en_partie')
  return {
    annee: a.annee, points, troncons,
    total: comptes.length === 0 ? null : comptes.reduce((s, p) => s + p.valeur, 0),
    moisCouverts: comptes.length,
  }
}

/** Une courbe par année demandée, dans l'ordre demandé : les mois de `anneeDeMaBanque`, la mesure choisie. */
export function courbesDesAnnees(
  source: Extract<SourceDUnCompte, { etat: 'lue' }>, annees: readonly number[], mesure: MesureDesCourbes, aujourdHui: string,
): CourbeDUneAnnee[] {
  return annees.map((annee) => courbeDUneAnnee(anneeDeMaBanque(source, annee, aujourdHui), mesure))
}

/**
 * Les années cochées d'emblée : l'année en cours, et la précédente si le relevé la touche (parmi les années offertes). Un
 * compte clos avant l'an dernier n'offre ni l'une ni l'autre : sa plus récente année, plutôt qu'aucune courbe.
 */
export function anneesCocheesParDefaut(source: Extract<SourceDUnCompte, { etat: 'lue' }>, aujourdHui: string): number[] {
  const enCours = Number(aujourdHui.slice(0, 4))
  const cochees = [enCours, enCours - 1].filter((a) => source.annees.includes(a))
  return cochees.length > 0 ? cochees : source.annees.slice(0, 1)
}

/**
 * L'échelle verticale des courbes, en centimes : elle contient toujours zéro (la différence peut être négative, et la ligne
 * de zéro se voit), ses bornes tombent sur un pas « rond » (1, 2 ou 5 × 10ⁿ centimes), et ses graduations vont de `bas` à
 * `haut` par ce pas. Sans aucun point : de 0 à 1 €, sans graduation fausse.
 */
export function echelleDesCourbes(courbes: readonly CourbeDUneAnnee[]): { bas: number; haut: number; pas: number; graduations: number[] } {
  const valeurs = courbes.flatMap((c) => c.points.flatMap((p) => (p.etat === 'couvert' || p.etat === 'en_partie' ? [p.valeur] : [])))
  const mini = Math.min(0, ...valeurs)
  const maxi = Math.max(0, ...valeurs)
  const etendue = maxi - mini
  if (etendue === 0) return { bas: 0, haut: 100, pas: 100, graduations: [0, 100] }
  // Quatre intervalles environ.
  const brut = etendue / 4
  // Jamais sous le centime : les bornes restent des entiers.
  const puissance = Math.max(1, 10 ** Math.floor(Math.log10(brut)))
  const pas = ([1, 2, 5, 10].map((f) => f * puissance).find((p) => p >= brut) as number)
  const bas = Math.floor(mini / pas) * pas
  const haut = Math.ceil(maxi / pas) * pas
  const graduations: number[] = []
  for (let g = bas; g <= haut; g += pas) graduations.push(g)
  return { bas, haut, pas, graduations }
}

/** « +12 % » ou « −5 % » de `n` sur `n1` (la règle de « Mon analyse », `variation`) ; null sans base (rien l'année d'avant). */
export function variationEnPourcent(n: number, n1: number): string | null {
  return variation({ centimes: n, n1Centimes: n1 })
}

// ── Les mots du client (tutoiement ; aucun nom d'onglet du cabinet) ──────────────────────────────────────────────────
export const TITRE_DE_L_ANALYSE = 'Mon année'
export const INTRODUCTION_DE_L_ANALYSE = 'Ce qui est entré sur ton compte et ce qui en est sorti, mois par mois, d’après ton '
  + 'relevé. Un mois ne se compte que si un relevé dont ton cabinet a contrôlé le solde le couvre : sinon, un mouvement '
  + 'pourrait manquer sans que rien ne le dise.'
export const ANALYSE_MUETTE_MOUVEMENTS = 'Ton année ne s’affiche pas : tes mouvements n’ont pas pu être lus en entier. Recharge la page.'
export const ANALYSE_MUETTE_RELEVES = 'Ton année ne s’affiche pas : tes relevés contrôlés n’ont pas pu être lus en entier. Recharge la page.'
export const ANALYSE_MUETTE_COMPTES = 'Ton année ne s’affiche pas : tes comptes bancaires n’ont pas pu être lus en entier. Recharge la page.'
export const ANALYSE_SANS_RELEVE = 'Rien à analyser pour l’instant : ton cabinet n’a encore contrôlé le solde d’aucun relevé daté.'
export const ANALYSE_SANS_TOTAL_DES_COMPTES = 'Chaque compte a son année : elles ne s’additionnent pas, un virement d’un de '
  + 'tes comptes à l’autre compterait deux fois.'
export const TITRE_DES_COURBES = 'Comparer les années'
export const AUCUNE_ANNEE_COCHEE = 'Coche au moins une année pour voir sa courbe.'
export const AUCUN_MOIS_COUVERT = 'aucun mois couvert'
export const LEGENDE_DU_MOIS_EN_PARTIE = 'point creux : mois couvert en partie, non relié'
export const LEGENDE_DU_TROU = 'courbe coupée : mois non couvert'
export const NON_COUVERT = 'non couvert'
export const A_VENIR = 'à venir'
export const EN_COURS = 'en cours'
export const AVANT_L_OUVERTURE = 'compte pas encore ouvert'
export const APRES_LA_CLOTURE = 'compte clos'

export function comparaisonSansDebut(annee: number): string {
  return `Pas de comparaison : le 1er janvier ${annee} n’est couvert par aucun relevé contrôlé.`
}
export function comparaisonSansAnneeDAvant(annee: number, jusquAu: string): string {
  return `Pas de comparaison avec ${annee} : ton relevé n’y est pas couvert sans interruption du 01/01/${annee} au ${formatDate(jusquAu)}.`
}
/** Les jours d'un mois couvert en partie : « jusqu'au 10/11/2026 » ; le mois de l'ouverture du compte, « depuis le 15/06/2026 »,
 *  ou « du 15/06/2026 au 25/06/2026 ». */
export function joursDuMoisEnPartie(m: { mois: string; jusquAu: string; depuis?: string }): string {
  if (m.depuis === undefined) return `jusqu’au ${formatDate(m.jusquAu)}`
  return m.jusquAu === dernierJourDuMois(m.mois) ? `depuis le ${formatDate(m.depuis)}` : `du ${formatDate(m.depuis)} au ${formatDate(m.jusquAu)}`
}
/** « couvert », « jusqu'au 10/11/2026 », « depuis le 15/06/2026 », « non couvert », « en cours », « à venir ». */
export function libelleDeLaCouverture(m: EtatDuMois): string {
  switch (m.etat) {
    case 'couvert': return 'couvert'
    case 'en_partie': return joursDuMoisEnPartie(m)
    case 'non_couvert': return NON_COUVERT
    case 'en_cours': return EN_COURS
    case 'a_venir': return A_VENIR
    case 'hors_du_compte': return m.raison === 'avant_ouverture' ? AVANT_L_OUVERTURE : APRES_LA_CLOTURE
  }
}
/** Ce que l'année dit d'elle-même : entière, ou ce qui lui manque. */
export function motsDeLAnnee(a: AnneeDeMaBanque): string {
  if (a.complete) return `Toute l’année ${a.annee} est couverte par des relevés contrôlés.`
  const nommer = (etat: EtatDuMois['etat']) => a.mois.filter((m) => m.etat === etat).map((m) => libelleDuMois(m.mois))
  const morceaux = [
    `Année incomplète : ${a.moisCouvertsEnEntier} mois sur 12 couverts en entier.`,
    ...a.mois.filter((m) => m.etat === 'en_partie').map((m) => `${libelleDuMois(m.mois)} se compte ${libelleDeLaCouverture(m)}.`),
  ]
  const non = nommer('non_couvert')
  if (non.length > 0) morceaux.push(`Non couvert${non.length > 1 ? 's' : ''} : ${non.join(', ')} — s’il manque un relevé, envoie-le dans « Mes pièces ».`)
  const hors = (raison: HorsDuCompte) => a.mois
    .filter((m) => m.etat === 'hors_du_compte' && m.raison === raison).map((m) => libelleDuMois(m.mois))
  const avant = hors('avant_ouverture')
  if (avant.length > 0 && a.vie.ouvert_le !== null) morceaux.push(`Avant l’ouverture du compte, le ${formatDate(a.vie.ouvert_le)} : ${avant.join(', ')}.`)
  const apres = hors('apres_cloture')
  if (apres.length > 0 && a.vie.clos_le !== null) morceaux.push(`Après sa clôture, le ${formatDate(a.vie.clos_le)} : ${apres.join(', ')}.`)
  // Le mois en cours se nomme sans rien réclamer : son relevé ne peut pas encore exister.
  const enCours = nommer('en_cours')
  if (enCours.length > 0) morceaux.push(`En cours : ${enCours.join(', ')}.`)
  const venir = nommer('a_venir')
  if (venir.length > 0) morceaux.push(`À venir : ${venir.join(', ')}.`)
  return morceaux.join(' ')
}
