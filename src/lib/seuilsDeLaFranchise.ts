import { formatDate, formatMoney } from './format'
import type { LectureDesParametres } from './parametresDesCotisations'
import type { ModeComptable, StatutTva } from './types'

// LE DÉPASSEMENT DES SEUILS DE LA FRANCHISE EN BASE, DIT EN ATTENTION (référentiel, docs/referentiel/regles-comptables-france-2-tva.txt,
// TVA-179 à TVA-182 ; le manque relevé le 04/12/2026). Un dossier dont le statut de TVA est « franchise en base » (lib/statutTva.ts)
// ne facture pas de TVA tant qu'il reste sous les seuils de l'article 293 B du CGI — mais rien, jusqu'ici, ne confrontait ses
// recettes à ces seuils : le statut restait « franchise » après un dépassement, et la TVA due depuis ce jour-là ne se disait nulle
// part. Ce module le dit, et rien d'autre : une attention de la Vue d'ensemble, jamais bloquante, jamais un changement de statut.
//
// LA RÈGLE (CGI, art. 293 B, version en vigueur depuis le 01/03/2025, lois n° 2025-127 du 14/02/2025, art. 32, et n° 2025-1044 du
// 03/11/2025, art. 1, lue sur Légifrance le 04/12/2026) :
//  - I : la franchise s'applique quand le chiffre d'affaires réalisé en France n'a pas excédé, l'année civile PRÉCÉDENTE, 85 000 €
//    (37 500 € pour les prestations de services autres que la vente à consommer sur place et l'hébergement), ni, l'année EN COURS,
//    93 500 € (41 250 €). Dépassé l'année précédente, le seuil de base retire la franchise dès le 1er janvier ;
//  - II : le seuil de l'année en cours dépassé, « la franchise cesse de s'appliquer pour les opérations intervenant à compter de
//    la date du dépassement ».
//
// LE JOUR DU DÉPASSEMENT ET CE QUI A ÉTÉ ENCAISSÉ DEPUIS (TVA-181, TVA-182 ; BOI-TVA-DECLA-40-10-10-20260701, § 130 et § 290 ;
// BOI-TVA-DECLA-40-10-20-20260701, II-A-2, § 160 à § 180, et § 310, lus sur le BOFiP le 04/12/2026) : l'assujetti « perd le
// bénéfice » de la franchise « à compter de la date à laquelle intervient ce dépassement » (§ 130) ; il devient redevable pour les
// opérations dont le fait générateur intervient à compter de cette date, et les encaissements de prestations réalisées AVANT
// elle ne sont pas soumis (§ 160, second alinéa) ; factures rectificatives (§ 170), déductions (§ 180) et lettre au service
// « dès l'opération résultant de ce dépassement » (§ 310) restent au cabinet. Le point dit le jour, le cumul qui le passe et
// les recettes ENCAISSÉES du jour inclus jusqu'à aujourd'hui (ou au 31 décembre d'une année close), par la même lecture : des
// faits. Il ne calcule aucune TVA due — l'application ne sait pas la date d'exécution des prestations encaissées, et la phrase
// rappelle le § 160 au lieu de la deviner.
// Le chiffre d'affaires de référence (art. 293 D, I) exclut les opérations exonérées sans droit à déduction et les cessions de
// biens d'investissement ; l'année du début d'activité, les SEUILS s'ajustent à la durée de l'année restant à courir (art. 293 D,
// III) ; avocats, auteurs et artistes-interprètes ont leurs propres seuils (art. 293 B, I bis). L'article est abrogé au
// 01/01/2027 par l'ordonnance n° 2025-1247 du 17/12/2025, qui recodifie la TVA dans le code des impositions sur les biens et
// services (CIBS).
//
// 2027 (TVA-180, TVA-185, FRANCHISE-Q1 levée le 04/12/2026) : la recodification « est effectuée à droit constant » et entre en
// vigueur le 01/01/2027 (BOI-RES-TVA-000253-20261007, § 1.1 et § 3.1, lu sur le BOFiP le 04/12/2026 ; aucune de ses exceptions,
// § 4, ne touche la franchise), et les commentaires du CGI restent opposables, un renvoi à l'article abrogé valant renvoi à
// l'article du CIBS qui le reprend (§ 2.1) ; le BOFiP en vigueur (BOI-TVA-DECLA-40-10-10-20260701, § 130) conclut lui-même
// qu'un chiffre d'affaires de 2026 au-delà de 37 500 € retire la franchise au 1er janvier 2027. Les seuils de 2027 sont donc
// ceux de 2026 ; le numéro de l'article du CIBS n'est pas lu, et la phrase cite l'art. 293 B, que le rescrit fait valoir.
//
// L'ANNÉE DU DÉBUT D'ACTIVITÉ (TVA-187, art. 293 D, III ; BOI-TVA-DECLA-40-10-10-20260701, § 285 à § 295, lu le 04/12/2026) :
// les seuils « sont ajustés à proportion de la durée de l'année restant à courir », en jours d'activité sur 365 (§ 290 : un début
// le 12 juin, 203 jours, 41 250 € / 365 x 203 = 22 942 €). L'année de création, le seuil majoré ajusté juge le dépassement en
// cours d'année (la TVA due dès le jour qui le passe, § 290) ; l'année suivante, le seuil de base ajusté juge les recettes de
// l'année de création (la franchise perdue au 1er janvier, § 295), le seuil majoré de cette deuxième année restant ENTIER. Le
// début est celui de l'onglet Cotisations (`debuts_d_activite`, lib/parametresDesCotisations.ts). L'ajustement n'est pas requis
// d'une activité saisonnière ou intermittente (§ 285), que l'application ne connaît pas : la phrase le dit. Le seuil ajusté se
// compare en centimes exacts (`centimes x 365 > seuil x 100 x jours`) et se dit au centime inférieur, jamais arrondi à l'euro (un
// cumul de 22 941,90 € excède 22 941,78 €, que l'arrondi du BOFiP écrirait 22 942 €).
//
// CE QUI SE JUGE, ET CE QUI NE SE JUGE PAS :
//  - les recettes sont celles de l'onglet Estimation (`chiffreDAffairesDesSources`, lib/hausseDuChiffreDAffaires.ts : les recettes
//    ENCAISSÉES, aucun second moteur) — une approximation du chiffre d'affaires de l'art. 293 D, que la phrase dit ;
//  - en trésorerie (un BNC), les recettes sont des prestations de services : les seuils de 37 500 € et 41 250 € ; en engagement,
//    l'application ne sépare pas les services des ventes de biens, et seuls les seuils de l'ensemble (85 000 € et 93 500 €) se
//    jugent — un dépassement certain, quelle que soit la part des services ; la phrase le dit ;
//  - le prorata de l'année de début (art. 293 D, III) s'applique quand le début d'activité est lu ; non saisi ou illisible, il ne
//    s'applique pas, et la phrase le dit : il ABAISSE les seuils, donc un dépassement dit sans lui l'est aussi avec lui ;
//  - un dépassement se constate sur ce qui est lu ; un relevé incomplet ne fait que retarder le constat (les recettes manquantes
//    ne feraient que l'avancer), si bien qu'aucune couverture n'est exigée. Le silence, lui, ne prouve rien : l'écran ne dit
//    jamais « sous les seuils ». Une lecture partielle ne se juge pas (`illisible`).
//  - deux années au plus : l'année en cours et la précédente, chacune seulement si elle n'est pas validée (figée, elle ne se dit
//    plus) et si ses seuils sont dans la table.
//
// LES SOINS REMBOURSÉS (TVA-186, en partie, 04/12/2026 ; lib/soinsRemboursesDeLaFranchise.ts) : les mouvements associés à des
// paiements de l'assurance maladie sont retirés du cumul — des soins exonérés (art. 261, 4, 1°), hors du chiffre d'affaires de
// l'art. 293 D (BOI-TVA-DECLA-40-10-10-20260701, § 230) —, et la phrase dit combien,
// sur la période même du cumul qu'elle dit.
//
// CE MODULE EST PUR : la lecture est dans lib/seuilsDeLaFranchiseLecture.ts.

/** Les deux seuils d'une année, en euros entiers : la base (l'année précédente) et la majoration (l'année en cours). */
export interface SeuilsDUneAnnee { base: number; majore: number }

/** Les seuils de l'art. 293 B, I, par année d'application : `services` pour les prestations de services, `ensemble` pour toutes
 *  les opérations. Inchangés pour 2025 et 2026 (lois n° 2025-127 et 2025-1044). Une année absente ne se juge pas. */
export const SEUILS_DE_LA_FRANCHISE: Readonly<Record<number, { services: SeuilsDUneAnnee; ensemble: SeuilsDUneAnnee }>> = {
  2025: { services: { base: 37_500, majore: 41_250 }, ensemble: { base: 85_000, majore: 93_500 } },
  2026: { services: { base: 37_500, majore: 41_250 }, ensemble: { base: 85_000, majore: 93_500 } },
  // La recodification dans le CIBS, à droit constant (BOI-RES-TVA-000253-20261007, § 3.1) : les seuils de 2026.
  2027: { services: { base: 37_500, majore: 41_250 }, ensemble: { base: 85_000, majore: 93_500 } },
}

/** Le début d'activité lu (onglet Cotisations) : une date, ou nul s'il n'est pas saisi ; ou illisible. */
export type DebutDeLaFranchise = { etat: 'lu'; date: string | null } | { etat: 'illisible'; motif: string }

/** Le début d'activité d'une lecture des paramètres des cotisations (lib/parametresDesCotisationsLecture.ts) : d'un autre dossier,
 *  absente (la table pas en base) ou partielle, illisible. */
export function debutLu(dossierId: string, parametres: LectureDesParametres): DebutDeLaFranchise {
  if (parametres.dossierId !== dossierId) return { etat: 'illisible', motif: 'la lecture est celle d’un autre dossier' }
  if (parametres.etat === 'lus') return { etat: 'lu', date: parametres.debutActivite }
  return { etat: 'illisible', motif: parametres.etat === 'absents' ? 'la table n’est pas en base' : parametres.motif }
}

/** L'ajustement d'un seuil à l'année du début d'activité (art. 293 D, III) : le début, les jours d'activité de l'année (au plus
 *  365), et le seuil ajusté en centimes, tronqué (un cumul entier en centimes l'excède si et seulement s'il excède le seuil exact). */
export interface ProrataDuSeuil { debut: string; jours: number; seuilCentimes: number }

/** Les recettes du dossier, lues en entier, en CENTIMES pour une période (bornes comprises) ; ou le motif d'une lecture partielle. */
export type SourcesDeLaFranchise =
  | { etat: 'lues'; dossierId: string; chiffreDAffaires: (debut: string, fin: string) => number; debutActivite: DebutDeLaFranchise;
      // Ce que les mouvements associés à des paiements de l'assurance maladie comptaient dans les recettes, retiré de
      // `chiffreDAffaires` (TVA-186, en partie ; lib/soinsRemboursesDeLaFranchise.ts), en centimes signés.
      soinsRembourses: (debut: string, fin: string) => number }
  | { etat: 'illisible'; dossierId: string; motif: string }

export type ConstatDeLaFranchise =
  // Les recettes de l'année `annee - 1` dépassent le seuil de base : pas de franchise dès le 1er janvier de `annee`.
  // `prorata` : l'année précédente est celle du début d'activité, le seuil de base ajusté (art. 293 D, III).
  // `soinsRetires` (dans les deux natures, présent seulement s'il n'est pas nul) : les soins remboursés par l'assurance maladie
  // retirés de `centimes`, sur la même période (TVA-186, en partie).
  | { nature: 'annee_precedente'; annee: number; centimes: number; seuil: number; prorata?: ProrataDuSeuil; soinsRetires?: number }
  // Le cumul de l'année `annee` dépasse le seuil majoré le jour `date` : la TVA est due à compter de ce jour. `prorata` : `annee`
  // est l'année du début d'activité, le seuil majoré ajusté. `depuis` : les recettes encaissées de `date` à `jusquAu`, bornes
  // comprises (aujourd'hui, ou le 31 décembre d'une année close) — un fait, jamais une base de TVA (TVA-181, TVA-182).
  | { nature: 'en_cours_d_annee'; annee: number; date: string; centimes: number; seuil: number; jusquAu: string; depuis: number;
      prorata?: ProrataDuSeuil; soinsRetires?: number }

export type JugementDeLaFranchise =
  | { etat: 'sans_objet' }
  | { etat: 'illisible'; motif: string }
  | { etat: 'jugee'; seuils: 'services' | 'ensemble'; constats: ConstatDeLaFranchise[]; debutActivite: DebutDeLaFranchise }

export interface EntreesDeLaFranchise {
  statut: StatutTva | null
  mode: ModeComptable
  /** Le jour, à Paris (AAAA-MM-JJ). */
  aujourdHui: string
  anneesValidees: readonly number[]
  /** Nulles : rien n'a été lu (un dossier qui n'est pas en franchise, ou la lecture pas encore revenue). */
  sources: SourcesDeLaFranchise | null
}

function deuxChiffres(n: number): string {
  return String(n).padStart(2, '0')
}

function dernierJour(annee: number, mois: number): number {
  return new Date(Date.UTC(annee, mois, 0)).getUTCDate()
}

/** Le premier jour de l'année `annee`, jusqu'à `fin` compris, où le cumul depuis le 1er janvier dépasse `seuilCentimes` ; nul sinon.
 *  Les fins de mois d'abord (douze calculs), puis les jours du premier mois qui dépasse. Un cumul qui dépasse au milieu d'un mois
 *  puis repasse sous le seuil avant sa fin (un remboursement plus fort que les recettes qui suivent) ne se voit pas : le seul cas
 *  manqué, et il ne fait que taire. */
export function premierJourAuDela(
  chiffreDAffaires: (debut: string, fin: string) => number, annee: number, fin: string, seuilCentimes: number,
): { date: string; centimes: number } | null {
  const debut = `${annee}-01-01`
  for (let mois = 1; mois <= 12; mois += 1) {
    const premier = `${annee}-${deuxChiffres(mois)}-01`
    if (premier > fin) return null
    const finDuMois = `${annee}-${deuxChiffres(mois)}-${deuxChiffres(dernierJour(annee, mois))}`
    const borne = finDuMois < fin ? finDuMois : fin
    if (chiffreDAffaires(debut, borne) <= seuilCentimes) continue
    for (let jour = 1; jour <= dernierJour(annee, mois); jour += 1) {
      const date = `${annee}-${deuxChiffres(mois)}-${deuxChiffres(jour)}`
      if (date > borne) break
      const centimes = chiffreDAffaires(debut, date)
      if (centimes > seuilCentimes) return { date, centimes }
    }
    // Le cumul de la fin du mois dépasse sans qu'aucun jour ne dépasse : impossible sur une même fonction ; la borne, par prudence.
    return { date: borne, centimes: chiffreDAffaires(debut, borne) }
  }
  return null
}

const UN_JOUR_MS = 86_400_000

/** L'ajustement du seuil `seuil` (euros) à l'année `annee`, si le début d'activité `debut` tombe dans cette année après le
 *  1er janvier ; nul sinon (le seuil entier). Les jours : du début au 31 décembre, bornes comprises (§ 290). */
export function prorataDuSeuil(seuil: number, annee: number, debut: string | null): ProrataDuSeuil | null {
  if (debut === null || Number(debut.slice(0, 4)) !== annee || debut === `${annee}-01-01`) return null
  const [a, m, j] = debut.split('-').map(Number)
  // Au plus 365 : un début au 1er janvier ne s'ajuste pas, et le 2 janvier d'une année bissextile laisse 365 jours.
  const jours = Math.round((Date.UTC(annee, 11, 31) - Date.UTC(a, m - 1, j)) / UN_JOUR_MS) + 1
  return { debut, jours, seuilCentimes: Math.floor((seuil * 100 * jours) / 365) }
}

/** Le jugement : les constats de dépassement de l'année en cours et de la précédente, dans l'ordre des dates. */
export function jugerLaFranchise(e: EntreesDeLaFranchise): JugementDeLaFranchise {
  if (e.statut !== 'franchise' || e.sources === null) return { etat: 'sans_objet' }
  if (e.sources.etat === 'illisible') return { etat: 'illisible', motif: e.sources.motif }
  const { chiffreDAffaires, debutActivite, soinsRembourses } = e.sources
  const avecLesSoins = <C extends ConstatDeLaFranchise>(c: C, debutP: string, finP: string): C => {
    const retires = soinsRembourses(debutP, finP)
    return retires === 0 ? c : { ...c, soinsRetires: retires }
  }
  const debut = debutActivite.etat === 'lu' ? debutActivite.date : null
  const genre = e.mode === 'tresorerie' ? 'services' : 'ensemble'
  const anneeCourante = Number(e.aujourdHui.slice(0, 4))
  const constats: ConstatDeLaFranchise[] = []
  for (const annee of [anneeCourante - 1, anneeCourante]) {
    const table = SEUILS_DE_LA_FRANCHISE[annee]
    if (!table || e.anneesValidees.includes(annee)) continue
    const seuils = table[genre]
    // Le dépassement de l'année précédente : aucune franchise dès le 1er janvier (art. 293 B, I). « Excéder » : strictement au-delà.
    // L'année précédente est-elle celle du début d'activité ? Le seuil de base ajusté (art. 293 D, III ; BOFiP § 295).
    const precedente = chiffreDAffaires(`${annee - 1}-01-01`, `${annee - 1}-12-31`)
    const prorataDeBase = prorataDuSeuil(seuils.base, annee - 1, debut)
    if (precedente > (prorataDeBase ? prorataDeBase.seuilCentimes : seuils.base * 100)) {
      constats.push(avecLesSoins(prorataDeBase
        ? { nature: 'annee_precedente', annee, centimes: precedente, seuil: seuils.base, prorata: prorataDeBase }
        : { nature: 'annee_precedente', annee, centimes: precedente, seuil: seuils.base }, `${annee - 1}-01-01`, `${annee - 1}-12-31`))
    }
    // Le dépassement en cours d'année : la TVA due à compter du jour (art. 293 B, II) ; l'année du début, au seuil majoré ajusté
    // (BOFiP § 290).
    const fin = annee < anneeCourante ? `${annee}-12-31` : e.aujourdHui
    const prorataMajore = prorataDuSeuil(seuils.majore, annee, debut)
    const depasse = premierJourAuDela(chiffreDAffaires, annee, fin, prorataMajore ? prorataMajore.seuilCentimes : seuils.majore * 100)
    if (depasse) {
      // Les recettes encaissées depuis ce jour, inclus (TVA-181, TVA-182) : par la même lecture que le cumul, sur la même borne.
      const constat = {
        nature: 'en_cours_d_annee' as const, annee, date: depasse.date, centimes: depasse.centimes, seuil: seuils.majore,
        jusquAu: fin, depuis: chiffreDAffaires(depasse.date, fin),
      }
      constats.push(avecLesSoins(prorataMajore ? { ...constat, prorata: prorataMajore } : constat, `${annee}-01-01`, depasse.date))
    }
  }
  return { etat: 'jugee', seuils: genre, constats, debutActivite }
}

// ── Les mots ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export const LIBELLE_DE_LA_FRANCHISE_DEPASSEE =
  'seuil[s] de la franchise en base [dépassé|dépassés] — le statut de TVA du dossier est à revoir'

function euros(n: number): string {
  return formatMoney(n)
}

/** Le seuil tel que la phrase le dit : entier, ou ajusté à l'année du début d'activité, au centime. Partagé avec les recettes
 *  taxables d'un dossier exonéré (lib/franchiseDesRecettesTaxables.ts), qui le disent mot pour mot. */
export function seuilDit(c: ConstatDeLaFranchise): string {
  if (!c.prorata) return `du seuil de ${euros(c.seuil)}`
  return `du seuil de ${formatMoney(c.prorata.seuilCentimes / 100)} (${euros(c.seuil)} ajusté aux ${c.prorata.jours} jours `
    + `d’activité depuis le début du ${formatDate(c.prorata.debut)}, art. 293 D, III du CGI)`
}

/** Les soins remboursés retirés du cumul, dits après le constat (TVA-186, en partie) ; vide s'il n'y en a pas. */
function soinsDits(c: ConstatDeLaFranchise): string {
  if (c.soinsRetires === undefined) return ''
  return ` Ce cumul est compté hors des crédits du relevé associés à des paiements de l’assurance maladie (`
    + `${formatMoney(c.soinsRetires / 100)}) : des soins remboursés, exonérés (art. 261, 4, 1° du CGI), que le chiffre `
    + `d’affaires de l’art. 293 D exclut (BOI-TVA-DECLA-40-10-10, § 230) ; les autres soins y restent comptés.`
}

export function phraseDuConstat(c: ConstatDeLaFranchise): string {
  return phraseSansLesSoins(c) + soinsDits(c)
}

function phraseSansLesSoins(c: ConstatDeLaFranchise): string {
  if (c.nature === 'annee_precedente') {
    return `Recettes de ${c.annee - 1} : ${formatMoney(c.centimes / 100)}, au-delà ${seuilDit(c)} — la franchise `
      + `ne s’applique plus depuis le 1er janvier ${c.annee} (art. 293 B, I du CGI).`
  }
  return `Recettes de ${c.annee} : le cumul depuis le 1er janvier passe au-delà ${seuilDit(c)} le ${formatDate(c.date)} `
    + `(${formatMoney(c.centimes / 100)}) — la TVA est due sur les opérations à compter de ce jour (art. 293 B, II du CGI). `
    + `Recettes encaissées du ${formatDate(c.date)} au ${formatDate(c.jusquAu)} inclus : ${formatMoney(c.depuis / 100)} ; `
    + `celles de prestations rendues avant le ${formatDate(c.date)} ne sont pas soumises à la TVA (BOI-TVA-DECLA-40-10-20, § 160).`
}

export const RESERVE_DU_PRORATA = 'L’ajustement à l’année du début d’activité ne vaut pas pour une activité saisonnière ou '
  + 'intermittente : le seuil entier s’applique alors.'

export const RESERVE_SANS_DEBUT = 'Début d’activité non saisi (onglet Cotisations) : l’ajustement des seuils à l’année du début '
  + '(art. 293 D, III du CGI), qui ne ferait que les abaisser, n’est pas appliqué.'

export function reserveSurLeDebut(d: DebutDeLaFranchise): string {
  return d.etat === 'lu'
    ? RESERVE_SANS_DEBUT
    : `Début d’activité illisible (${d.motif}) : l’ajustement des seuils à l’année du début (art. 293 D, III du CGI), qui ne `
      + 'ferait que les abaisser, n’est pas appliqué.'
}

export const RESERVES_DE_LA_FRANCHISE = 'Recettes encaissées, comptées comme l’onglet Estimation : à confronter au chiffre '
  + 'd’affaires de l’art. 293 D du CGI, qui exclut les opérations exonérées et les cessions de biens d’investissement. Avocats, '
  + 'auteurs et artistes-interprètes ont leurs propres seuils (art. 293 B, I bis).'

export const RESERVE_DE_LA_TRESORERIE = 'Toutes les recettes y comptent comme des prestations de services : des ventes de biens '
  + 'relèvent des seuils de l’ensemble des opérations (85 000 € et 93 500 €).'

export const RESERVE_DE_L_ENGAGEMENT = 'Seuls les seuils de l’ensemble des opérations (85 000 € et 93 500 €) se jugent ici : '
  + 'ceux des prestations de services (37 500 € et 41 250 €) portent sur une part que l’application ne sépare pas.'

/** Le détail du point : chaque constat, puis les réserves. Indéfini sans constat. */
export function detailDeLaFranchise(j: JugementDeLaFranchise): string | undefined {
  if (j.etat !== 'jugee' || j.constats.length === 0) return undefined
  const debut = j.debutActivite.etat === 'lu' && j.debutActivite.date !== null
    ? (j.constats.some((c) => c.prorata) ? ` ${RESERVE_DU_PRORATA}` : '')
    : ` ${reserveSurLeDebut(j.debutActivite)}`
  const reserves = `${RESERVES_DE_LA_FRANCHISE} ${j.seuils === 'ensemble' ? RESERVE_DE_L_ENGAGEMENT : RESERVE_DE_LA_TRESORERIE}${debut}`
  return `${j.constats.map(phraseDuConstat).join(' ')} ${reserves}`
}

/** Le nombre de constats ; zéro sans objet ou sur une lecture partielle (le point se tait). */
export function nombreDeConstats(j: JugementDeLaFranchise): number {
  return j.etat === 'jugee' ? j.constats.length : 0
}

/** L'exercice du premier constat, pour que le bouton du point règle l'en-tête. */
export function exerciceDeLaFranchise(j: JugementDeLaFranchise): number | undefined {
  return j.etat === 'jugee' && j.constats.length > 0 ? j.constats[0].annee : undefined
}
