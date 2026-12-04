import { formatDate, formatMoney } from './format'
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
// Le chiffre d'affaires de référence (art. 293 D, I) exclut les opérations exonérées sans droit à déduction et les cessions de
// biens d'investissement ; l'année du début d'activité, les SEUILS s'ajustent à la durée de l'année restant à courir (art. 293 D,
// III) ; avocats, auteurs et artistes-interprètes ont leurs propres seuils (art. 293 B, I bis). L'article est abrogé au
// 01/01/2027 par l'ordonnance n° 2025-1247 du 17/12/2025, qui recodifie la TVA dans le code des impositions sur les biens et
// services : les seuils de 2027 ne se jugent pas tant que la session n'a pas lu l'article qui les porte (FRANCHISE-Q1).
//
// CE QUI SE JUGE, ET CE QUI NE SE JUGE PAS :
//  - les recettes sont celles de l'onglet Estimation (`chiffreDAffairesDesSources`, lib/hausseDuChiffreDAffaires.ts : les recettes
//    ENCAISSÉES, aucun second moteur) — une approximation du chiffre d'affaires de l'art. 293 D, que la phrase dit ;
//  - en trésorerie (un BNC), les recettes sont des prestations de services : les seuils de 37 500 € et 41 250 € ; en engagement,
//    l'application ne sépare pas les services des ventes de biens, et seuls les seuils de l'ensemble (85 000 € et 93 500 €) se
//    jugent — un dépassement certain, quelle que soit la part des services ; la phrase le dit ;
//  - le prorata de l'année de début (art. 293 D, III) ne s'applique pas : il ABAISSE les seuils, donc un dépassement dit ici
//    l'est aussi sous le prorata ; seul un dépassement de l'année de début peut se taire ;
//  - un dépassement se constate sur ce qui est lu ; un relevé incomplet ne fait que retarder le constat (les recettes manquantes
//    ne feraient que l'avancer), si bien qu'aucune couverture n'est exigée. Le silence, lui, ne prouve rien : l'écran ne dit
//    jamais « sous les seuils ». Une lecture partielle ne se juge pas (`illisible`).
//  - deux années au plus : l'année en cours et la précédente, chacune seulement si elle n'est pas validée (figée, elle ne se dit
//    plus) et si ses seuils sont dans la table.
//
// CE MODULE EST PUR : la lecture est dans lib/seuilsDeLaFranchiseLecture.ts.

/** Les deux seuils d'une année, en euros entiers : la base (l'année précédente) et la majoration (l'année en cours). */
export interface SeuilsDUneAnnee { base: number; majore: number }

/** Les seuils de l'art. 293 B, I, par année d'application : `services` pour les prestations de services, `ensemble` pour toutes
 *  les opérations. Inchangés pour 2025 et 2026 (lois n° 2025-127 et 2025-1044). Une année absente ne se juge pas. */
export const SEUILS_DE_LA_FRANCHISE: Readonly<Record<number, { services: SeuilsDUneAnnee; ensemble: SeuilsDUneAnnee }>> = {
  2025: { services: { base: 37_500, majore: 41_250 }, ensemble: { base: 85_000, majore: 93_500 } },
  2026: { services: { base: 37_500, majore: 41_250 }, ensemble: { base: 85_000, majore: 93_500 } },
}

/** Les recettes du dossier, lues en entier, en CENTIMES pour une période (bornes comprises) ; ou le motif d'une lecture partielle. */
export type SourcesDeLaFranchise =
  | { etat: 'lues'; dossierId: string; chiffreDAffaires: (debut: string, fin: string) => number }
  | { etat: 'illisible'; dossierId: string; motif: string }

export type ConstatDeLaFranchise =
  // Les recettes de l'année `annee - 1` dépassent le seuil de base : pas de franchise dès le 1er janvier de `annee`.
  | { nature: 'annee_precedente'; annee: number; centimes: number; seuil: number }
  // Le cumul de l'année `annee` dépasse le seuil majoré le jour `date` : la TVA est due à compter de ce jour.
  | { nature: 'en_cours_d_annee'; annee: number; date: string; centimes: number; seuil: number }

export type JugementDeLaFranchise =
  | { etat: 'sans_objet' }
  | { etat: 'illisible'; motif: string }
  | { etat: 'jugee'; seuils: 'services' | 'ensemble'; constats: ConstatDeLaFranchise[] }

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

/** Le jugement : les constats de dépassement de l'année en cours et de la précédente, dans l'ordre des dates. */
export function jugerLaFranchise(e: EntreesDeLaFranchise): JugementDeLaFranchise {
  if (e.statut !== 'franchise' || e.sources === null) return { etat: 'sans_objet' }
  if (e.sources.etat === 'illisible') return { etat: 'illisible', motif: e.sources.motif }
  const { chiffreDAffaires } = e.sources
  const genre = e.mode === 'tresorerie' ? 'services' : 'ensemble'
  const anneeCourante = Number(e.aujourdHui.slice(0, 4))
  const constats: ConstatDeLaFranchise[] = []
  for (const annee of [anneeCourante - 1, anneeCourante]) {
    const table = SEUILS_DE_LA_FRANCHISE[annee]
    if (!table || e.anneesValidees.includes(annee)) continue
    const seuils = table[genre]
    // Le dépassement de l'année précédente : aucune franchise dès le 1er janvier (art. 293 B, I). « Excéder » : strictement au-delà.
    const precedente = chiffreDAffaires(`${annee - 1}-01-01`, `${annee - 1}-12-31`)
    if (precedente > seuils.base * 100) {
      constats.push({ nature: 'annee_precedente', annee, centimes: precedente, seuil: seuils.base })
    }
    // Le dépassement en cours d'année : la TVA due à compter du jour (art. 293 B, II).
    const fin = annee < anneeCourante ? `${annee}-12-31` : e.aujourdHui
    const depasse = premierJourAuDela(chiffreDAffaires, annee, fin, seuils.majore * 100)
    if (depasse) constats.push({ nature: 'en_cours_d_annee', annee, date: depasse.date, centimes: depasse.centimes, seuil: seuils.majore })
  }
  return { etat: 'jugee', seuils: genre, constats }
}

// ── Les mots ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export const LIBELLE_DE_LA_FRANCHISE_DEPASSEE =
  'seuil[s] de la franchise en base [dépassé|dépassés] — le statut de TVA du dossier est à revoir'

function euros(n: number): string {
  return formatMoney(n)
}

export function phraseDuConstat(c: ConstatDeLaFranchise): string {
  if (c.nature === 'annee_precedente') {
    return `Recettes de ${c.annee - 1} : ${formatMoney(c.centimes / 100)}, au-delà du seuil de ${euros(c.seuil)} — la franchise `
      + `ne s’applique plus depuis le 1er janvier ${c.annee} (art. 293 B, I du CGI).`
  }
  return `Recettes de ${c.annee} : le cumul depuis le 1er janvier passe le seuil de ${euros(c.seuil)} le ${formatDate(c.date)} `
    + `(${formatMoney(c.centimes / 100)}) — la TVA est due sur les opérations à compter de ce jour (art. 293 B, II du CGI).`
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
  const reserves = `${RESERVES_DE_LA_FRANCHISE} ${j.seuils === 'ensemble' ? RESERVE_DE_L_ENGAGEMENT : RESERVE_DE_LA_TRESORERIE}`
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
