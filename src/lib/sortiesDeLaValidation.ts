import { etatDeLaSortieEcrite, phraseDeLaSortieEcrite, type EtatDeLaSortieEcrite } from './etatDeLaSortieEcrite'
import { compteDeLaNature } from './ecrituresDeLaSortie'
import type { BienAmortissable } from './amortissements'
import { anneeDe, formatDate } from './format'
import type { PlanComptable } from './planComptable'
import { frontiereDeValidation } from './validationExercice'
import {
  memeTaux, plusEtMoinsValuesPourLa2035, propositionDe151Septies, SORTIES_ABSENTES,
  type Fraction, type PartsDesAnneesDesBiens, type PlusEtMoinsValuesDeLa2035, type SortiesDuRegistre,
} from './sortieDImmobilisation'
import { conditionsDe151Septies, type ConditionsLues } from './sortieDImmobilisationVue'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import type { EcritureBrouillon, Immobilisation, ModeComptable, NatureImmobilisation } from './types'

// LES SORTIES DU REGISTRE DEVANT LA VALIDATION D'UN EXERCICE (conception 63, § 8 et § 10 ; SORTIE4, la demande de validation). Pur.
// Une sortie de l'exercice dont l'écriture est « à écrire », « à réécrire », « à retirer », ou que la composition refuse
// (`etatDeLaSortieEcrite`, la règle que l'onglet Immobilisations dit et que `ecrire_sortie_d_immobilisation` recompose) RETIENT la
// validation : figée telle quelle, l'écriture manquante manquerait au FEC, et l'écriture d'hier — un prix, une date, une durée
// changés depuis — y resterait fausse. Le patron : les ventes facturées pas écrites à jour (`ventes-facturees-a-ecrire`).
//
// LA BASE LE TIENT par la migration n° 33 (`sorties_a_la_validation`, SORTIE8, rangée dans l'export, supabase/schema/) : un filet
// différé de la validation, qui recompose l'écriture de chaque sortie comme `ecrire_sortie_d_immobilisation` et la confronte au
// brouillon — les comptes, les sens, les montants et la date ; le libellé, l'écran seul (SORTIE4-Q3). Les deux jugent les mêmes
// sorties : celles de l'exercice ou d'avant lui hors des exercices validés, et celle reportée après lui dont une ligne y est encore
// datée. Le libellé reste une règle d'ÉCRAN — HISTORIQUE.md, « LA SORTIE D'UNE IMMOBILISATION DEVANT LA VALIDATION, EN BASE ».
//
// LE DRAPEAU BAISSÉ (`ECRITURES_DES_SORTIES_PREVUES`), l'appelant passe `SORTIES_SANS_OBJET` (`sortiesDeLaValidation`) : rien n'est
// calculé, la validation d'hier au caractère près.

/** Ce que la validation reçoit des sorties : rien (le drapeau baissé), ou les sorties du dossier lues en entier. */
export type SortiesDeLaValidation =
  | { etat: 'sans_objet' }
  | { etat: 'lues'; sorties: readonly SortieEnBase[] }

export const SORTIES_SANS_OBJET: SortiesDeLaValidation = Object.freeze({ etat: 'sans_objet' as const })

/**
 * Ce que la validation reçoit, tiré de la lecture des sorties que les moteurs reçoivent (`sortiesPourLesMoteurs`) et du drapeau de
 * la migration n° 30 (lu par l'appelant, à l'appel). Nul quand la lecture n'est pas revenue entière : la validation se suspend,
 * comme sur toute lecture partielle. Le drapeau levé et la table absente (la n° 26 non appliquée : impossible, la n° 30 la suppose),
 * aucune sortie à juger.
 */
export function sortiesDeLaValidation(sorties: SortiesDuRegistre | null, ecrituresPrevues: boolean): SortiesDeLaValidation | null {
  if (!ecrituresPrevues) return SORTIES_SANS_OBJET
  if (sorties === null) return null
  return sorties.etat === 'absentes' ? SORTIES_SANS_OBJET : { etat: 'lues', sorties: sorties.sorties }
}

/**
 * Ce que les dotations du registre reçoivent de la validation (`dotations-a-ecrire`, SORTIE5) : les sorties lues, sinon leur
 * absence — `sans_objet` (le drapeau de la migration n° 30 baissé : la base écrit encore la dotation entière), ou nulles (une
 * lecture partielle, qui suspend déjà la validation : la dotation d'hier ne commande alors rien).
 */
export function sortiesDesDotations(sorties: SortiesDeLaValidation | null): SortiesDuRegistre {
  return sorties?.etat === 'lues' ? { etat: 'lues', sorties: sorties.sorties } : SORTIES_ABSENTES
}

/**
 * Ce que les dotations du registre reçoivent des sorties telles que les moteurs les reçoivent (`sortiesPourLesMoteurs`), hors de la
 * validation : la Vue d'ensemble (le point des dotations) et la Révision (la preuve du compte 28, SORTIE6). Le même chemin que la
 * validation (`sortiesDeLaValidation`, puis `sortiesDesDotations`), à une différence près : une lecture illisible, le drapeau de la
 * migration n° 30 levé, rend NUL — jamais `SORTIES_ABSENTES`, qui réclamerait la dotation du 31 décembre d'un bien vendu. Le
 * drapeau baissé, `SORTIES_ABSENTES` quoi qu'on ait lu : la base écrit encore la dotation entière, et le compte garde le bien.
 */
export function sortiesDesDotationsHorsDeLaValidation(sorties: SortiesDuRegistre | null, ecrituresPrevues: boolean): SortiesDuRegistre | null {
  const pourLaValidation = sortiesDeLaValidation(sorties, ecrituresPrevues)
  return pourLaValidation === null ? null : sortiesDesDotations(pourLaValidation)
}

/** Une sortie qui retient la validation : son bien (nul quand le registre lu ne le porte pas, défensif) et l'état de son écriture. */
export interface SortieARetenir {
  sortie: SortieEnBase
  bien: Immobilisation | null
  /** Nul quand le bien manque. */
  etat: EtatDeLaSortieEcrite | null
}

/** Ce que le jugement demande, sans valeur par défaut. */
export interface DemandeDesSortiesARetenir {
  annee: number
  sorties: SortiesDeLaValidation
  anneesValidees: readonly number[]
  immobilisations: readonly Immobilisation[]
  natures: readonly NatureImmobilisation[]
  /** Tout le brouillon du dossier, lu en entier : les lignes `sortie_id` et les dotations de chaque bien s'en tirent. */
  ecritures: readonly EcritureBrouillon[]
  mode: ModeComptable
  ouverture: string | null
  aujourdhui: string
  plan: PlanComptable
}

/** Les états qui retiennent la validation. `rien_a_ecrire`, `a_jour` et `validee` ne la retiennent pas. */
const ETATS_QUI_RETIENNENT: ReadonlySet<EtatDeLaSortieEcrite['etat']> = new Set(['a_ecrire', 'a_reecrire', 'a_retirer', 'refusee'])

/**
 * Les sorties datées de l'exercice ou d'avant lui hors des exercices validés (comme la base les juge, `garder_sorties_a_la_validation` :
 * jusqu'au 31 décembre, de la frontière), et celles reportées après lui dont une ligne d'écriture y est encore datée, dont l'écriture
 * n'est pas à jour. Dans l'ordre des dates, puis des identifiants.
 */
export function sortiesQuiRetiennentLaValidation(d: DemandeDesSortiesARetenir): SortieARetenir[] {
  if (d.sorties.etat === 'sans_objet') return []
  const debut = `${d.annee}-01-01`
  const fin = `${d.annee}-12-31`
  const validees = new Set(d.anneesValidees)
  const biens = new Map(d.immobilisations.map((i) => [i.id, i]))
  const natures = new Map(d.natures.map((n) => [n.id, n]))
  const lignesDesSorties = d.ecritures.filter((e) => typeof e.sortie_id === 'string' && e.sortie_id !== '')
  // Une sortie reportée après l'exercice dont l'écriture y est encore datée : la validation figerait cette écriture à une date
  // qui n'est plus la sienne. La base la juge (le refus « reportée au … »), l'écran la dit d'abord.
  const dateeDansLExercice = new Set(lignesDesSorties.flatMap((e) => (typeof e.sortie_id === 'string' && e.date >= debut && e.date <= fin ? [e.sortie_id] : [])))
  const resultat: SortieARetenir[] = []
  const triees = [...d.sorties.sorties].sort((a, b) => a.date_sortie.localeCompare(b.date_sortie) || a.id.localeCompare(b.id))
  for (const sortie of triees) {
    if (validees.has(anneeDe(sortie.date_sortie))) continue
    if (sortie.date_sortie > fin && !dateeDansLExercice.has(sortie.id)) continue
    const bien = biens.get(sortie.immobilisation_id) ?? null
    if (bien === null) {
      resultat.push({ sortie, bien: null, etat: null })
      continue
    }
    const etat = etatDeLaSortieEcrite({
      sortie, bien, compteImmobilisation: compteDeLaNature(bien.nature_id, natures),
      // La frontière des exercices validés, comme la base la lit (`cumul_repris_apres_la_validation` : le plus grand exercice validé).
      mode: d.mode, ouverture: d.ouverture, frontiere: frontiereDeValidation(d.anneesValidees), aujourdhui: d.aujourdhui, plan: d.plan, lignesDesSorties,
      // Les dotations écrites du bien : ses lignes du brouillon, comme l'onglet Immobilisations les lit (`immobilisation_id`).
      dotationsDuBien: d.ecritures.filter((e) => e.immobilisation_id === bien.id),
    })
    if (ETATS_QUI_RETIENNENT.has(etat.etat)) resultat.push({ sortie, bien, etat })
  }
  return resultat
}

/** Le message du préalable (gabarit accordé par son nombre, lib/pluriel.ts). */
export const MESSAGE_DES_SORTIES_A_ECRIRE =
  "sortie[s] du registre des immobilisations dont l'écriture manque, ne suit plus la sortie ou ne peut pas s'écrire : [l'écrire|les écrire], [la réécrire|les réécrire] ou [la retirer|les retirer] depuis l'onglet Immobilisations avant la validation — validée, l'écriture d'aujourd'hui resterait au FEC."

/** Le détail du préalable : chaque sortie, son bien, sa date et ce que dit l'état de son écriture. */
export function detailDesSortiesARetenir(sorties: readonly SortieARetenir[]): string {
  return sorties.map((s) => {
    const nom = s.bien ? `« ${s.bien.libelle} »` : 'un bien que le registre lu ne porte pas'
    const phrase = s.etat ? phraseDeLaSortieEcrite(s.etat) : 'relisez la page.'
    return `${nom}, sorti le ${formatDate(s.sortie.date_sortie)} : ${phrase}`
  }).join(' ; ')
}

// ── LES SORTIES À REPRENDRE (conception 63, § 10 ; `sorties-a-reprendre`) ──────────────────────────────────────────────────────
//
// Deux cas, sous le drapeau `SORTIE_D_IMMOBILISATION_PREVUE` (les sorties absentes, la 2035 n'en porte aucune : rien, la validation
// d'hier au caractère près), qui RETIENNENT la validation — une règle d'ÉCRAN, la base ne recalculant pas la 2035 :
// - une sortie de l'exercice que le module refuse (`plusEtMoinsValuesPourLa2035`, `refus` : le calcul refusé, le bien qui n'est plus
//   au registre, les exonérations en désaccord) : CB et CK se taisent pour TOUT l'exercice, et la 2035 validée figerait une
//   plus-value absente ;
// - une exonération de l'article 151 septies GARDÉE (SORTIE2-Q1 (B)) que la proposition de l'exercice ne soutient plus — calculée
//   comme l'écran de la sortie la calcule (`propositionDe151Septies`, sur les plus-values nettes de la 2035 et les conditions lues
//   avec les sorties : le début d'activité, la case AD des deux 2035 validées qui précèdent) : un taux autre, ou plus aucune
//   proposition (cinq ans non atteints, recettes au-delà du seuil ou non connues, plus de plus-value nette). Une condition qui manque
//   À LA LECTURE tait la proposition : le taux gardé retient alors la validation aussi, côté fermé, le motif dit.
// Le MÊME calcul que la 2035 (`d.declaration.plusEtMoinsValues`, que `calculerDeclaration2035` pose sur les sorties lues) ; la Vue
// d'ensemble le refait pour chaque exercice non validé (`sortiesAReprendreDuDossier`), le point des véhicules pour patron.

/** Ce que le préalable lit en plus des sorties que la 2035 a jugées : les conditions de l'article 151 septies, lues avec elles
 *  (lib/sortiesDImmobilisationsLecture.ts). `sans_objet` le drapeau `SORTIE_D_IMMOBILISATION_PREVUE` baissé. Sans valeur par défaut. */
export type ConditionsDesSorties =
  | { etat: 'sans_objet' }
  | { etat: 'lues'; conditions: ConditionsLues }

export const CONDITIONS_DES_SORTIES_SANS_OBJET: ConditionsDesSorties = Object.freeze({ etat: 'sans_objet' as const })

/** Une sortie qui retient la validation, son exercice et ce qui la retient. */
export interface SortieAReprendre {
  annee: number
  libelle: string
  raison: string
}

const fraction = (t: Fraction) => `${t.numerateur}/${t.denominateur}`

/** Les sorties d'un exercice à reprendre, depuis ses plus et moins-values telles que la 2035 les a calculées (absentes : aucune). */
export function sortiesAReprendre(pmv: PlusEtMoinsValuesDeLa2035 | undefined, conditions: ConditionsDesSorties): SortieAReprendre[] {
  if (!pmv) return []
  const refusees = pmv.refus.map((r) => ({
    annee: pmv.annee, libelle: r.libelle === '—' ? 'un bien que le registre ne porte plus' : `« ${r.libelle} »`, raison: r.refus,
  }))
  if (refusees.length > 0 || pmv.exoneration === null || conditions.etat === 'sans_objet') return refusees
  const gardee = pmv.exoneration.taux
  const p = propositionDe151Septies(pmv.annee, pmv.courtTermeNet, pmv.longTermeNet, conditionsDe151Septies(pmv.annee, conditions.conditions))
  if (p.proposee && memeTaux(p.taux, gardee)) return []
  const lecture = conditions.conditions.motif ? ` (À la lecture : ${conditions.conditions.motif}.)` : ''
  const raison = p.proposee
    ? `l’exonération de l’article 151 septies est gardée au taux ${fraction(gardee)}, et l’exercice la propose au taux ${fraction(p.taux)} : corrigez la sortie.`
    : `l’exonération de l’article 151 septies est gardée au taux ${fraction(gardee)}, et l’exercice ne la propose plus. ${p.motif}${lecture} Corrigez la sortie.`
  return pmv.cadreII.map((l) => ({ annee: pmv.annee, libelle: `« ${l.libelle} »`, raison }))
}

/** Les mêmes, pour chaque exercice non validé qui porte une sortie, sur la lecture de la Vue d'ensemble — par le calcul même de la
 *  2035 (`plusEtMoinsValuesPourLa2035`). Nul sur des sorties ou des conditions qui ne sont pas revenues entières (le point se tait :
 *  `lectureIncomplete` le dit) ; aucune, les sorties absentes. */
export function sortiesAReprendreDuDossier(
  sorties: SortiesDuRegistre | null,
  conditions: ConditionsDesSorties | null,
  immobilisations: readonly (BienAmortissable & { id: string; libelle: string })[],
  anneesValidees: readonly number[],
  // Les parts professionnelles des biens (conception 71, R6), celles que la 2035 lit ; nulles (illisibles), le point se tait.
  partsDesBiens: PartsDesAnneesDesBiens | null,
): SortieAReprendre[] | null {
  if (sorties === null || conditions === null || partsDesBiens === null) return null
  if (sorties.etat === 'absentes') return []
  const annees = [...new Set(sorties.sorties.map((s) => anneeDe(s.date_sortie)))].filter((a) => !anneesValidees.includes(a)).sort((a, b) => a - b)
  return annees.flatMap((a) => sortiesAReprendre(plusEtMoinsValuesPourLa2035(a, immobilisations, sorties.sorties, partsDesBiens), conditions))
}

/** Le message du préalable et du point (gabarit accordé par son nombre, lib/pluriel.ts). */
export const MESSAGE_DES_SORTIES_A_REPRENDRE =
  "sortie[s] du registre des immobilisations que la 2035 ne sait pas calculer, ou dont l'exonération gardée n'est plus celle que l'exercice propose — les cases CB et CK se taisent alors, ou l'exonération déduite n'est plus due : [la reprendre|les reprendre] dans l'onglet Immobilisations avant la validation."

/** Le détail : chaque sortie, son exercice et sa raison. */
export function detailDesSortiesAReprendre(liste: readonly SortieAReprendre[]): string | undefined {
  if (liste.length === 0) return undefined
  return liste.map((s) => `${s.libelle} (${s.annee}) : ${s.raison}`).join(' ; ')
}

// ── L'EXONÉRATION PROPOSÉE MAIS NON RETENUE (SORTIE2Q1-Q2 (A) ; `exonerations-non-retenues`) ─────────────────────────────────
//
// L'exonération de l'article 151 septies s'applique de plein droit (CGI, art. 151 septies, II : les plus-values « sont […]
// exonérées ») : l'écran de la sortie coche d'emblée la case au taux proposé, et le cabinet peut la décocher — l'application ne juge
// pas tout (l'exercice « à titre professionnel », un autre régime choisi). Un exercice dont l'exonération est proposée et qu'aucune
// sortie ne retient se DIT : une ATTENTION de la Vue d'ensemble et un avertissement de la validation, jamais un refus (option (A) :
// la (B), qui la retenait, n'a pas été choisie). Par le calcul même de l'écran (`propositionDe151Septies` sur les plus-values nettes
// de la 2035 et les conditions lues avec les sorties) ; muette sur un exercice que `sorties-a-reprendre` dit déjà (une sortie
// refusée, des choix en désaccord), sur une proposition tue par une condition manquante, et les sorties absentes.

/** Les sorties d'un exercice dont l'exonération est proposée mais non retenue, une par ligne du cadre II (absentes : aucune). */
export function exonerationsNonRetenues(pmv: PlusEtMoinsValuesDeLa2035 | undefined, conditions: ConditionsDesSorties): SortieAReprendre[] {
  if (!pmv || conditions.etat === 'sans_objet' || pmv.refus.length > 0 || pmv.exoneration !== null) return []
  const p = propositionDe151Septies(pmv.annee, pmv.courtTermeNet, pmv.longTermeNet, conditionsDe151Septies(pmv.annee, conditions.conditions))
  if (!p.proposee) return []
  const raison = `l’exercice remplit les conditions d’une exonération ${p.totale ? 'totale' : `au taux ${fraction(p.taux)}`} de `
    + `l’article 151 septies, et aucune sortie de ${pmv.annee} ne la retient.`
  return pmv.cadreII.map((l) => ({ annee: pmv.annee, libelle: `« ${l.libelle} »`, raison }))
}

/** Les mêmes, pour chaque exercice non validé qui porte une sortie, sur la lecture de la Vue d'ensemble ; nul sur des sorties ou des
 *  conditions qui ne sont pas revenues entières (le point se tait) ; aucune, les sorties absentes. */
export function exonerationsNonRetenuesDuDossier(
  sorties: SortiesDuRegistre | null,
  conditions: ConditionsDesSorties | null,
  immobilisations: readonly (BienAmortissable & { id: string; libelle: string })[],
  anneesValidees: readonly number[],
  // Les parts professionnelles des biens (conception 71, R6), celles que la 2035 lit ; nulles (illisibles), le point se tait.
  partsDesBiens: PartsDesAnneesDesBiens | null,
): SortieAReprendre[] | null {
  if (sorties === null || conditions === null || partsDesBiens === null) return null
  if (sorties.etat === 'absentes') return []
  const annees = [...new Set(sorties.sorties.map((s) => anneeDe(s.date_sortie)))].filter((a) => !anneesValidees.includes(a)).sort((a, b) => a - b)
  return annees.flatMap((a) => exonerationsNonRetenues(plusEtMoinsValuesPourLa2035(a, immobilisations, sorties.sorties, partsDesBiens), conditions))
}

/** Le message de l'attention et de l'avertissement (gabarit accordé par son nombre, lib/pluriel.ts) : des mots neutres, la règle et
 *  le geste, jamais un refus. */
export const MESSAGE_DES_EXONERATIONS_NON_RETENUES =
  "sortie[s] du registre dont l'exonération de l'article 151 septies, proposée par l'exercice, n'est pas retenue — elle s'applique de plein droit (CGI, art. 151 septies, II) : la cocher dans l'onglet Immobilisations, sauf si ses conditions ne sont pas réunies (une activité qui n'est pas exercée à titre professionnel, un autre régime choisi)."
