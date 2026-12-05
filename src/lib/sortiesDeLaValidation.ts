import { etatDeLaSortieEcrite, phraseDeLaSortieEcrite, type EtatDeLaSortieEcrite } from './etatDeLaSortieEcrite'
import { anneeDe, formatDate } from './format'
import type { PlanComptable } from './planComptable'
import { SORTIES_ABSENTES, type SortiesDuRegistre } from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import type { EcritureBrouillon, Immobilisation, ModeComptable, NatureImmobilisation } from './types'

// LES SORTIES DU REGISTRE DEVANT LA VALIDATION D'UN EXERCICE (conception 63, § 8 et § 10 ; SORTIE4, la demande de validation). Pur.
// Une sortie de l'exercice dont l'écriture est « à écrire », « à réécrire », « à retirer », ou que la composition refuse
// (`etatDeLaSortieEcrite`, la règle que l'onglet Immobilisations dit et que `ecrire_sortie_d_immobilisation` recompose) RETIENT la
// validation : figée telle quelle, l'écriture manquante manquerait au FEC, et l'écriture d'hier — un prix, une date, une durée
// changés depuis — y resterait fausse. Le patron : les ventes facturées pas écrites à jour (`ventes-facturees-a-ecrire`).
//
// LA BASE LE TIENDRA par la migration préparée n° 33 (`sorties_a_la_validation`, SORTIE8, supabase/preparees/) : un filet différé
// de la validation, qui recompose l'écriture de chaque sortie comme `ecrire_sortie_d_immobilisation` et la confronte au brouillon —
// les comptes, les sens, les montants et la date ; le libellé, l'écran seul (SORTIE4-Q3). Les deux jugent les mêmes sorties : celles
// de l'exercice ou d'avant lui hors des exercices validés, et celle reportée après lui dont une ligne y est encore datée. D'ici là
// (et pour le libellé), une règle d'ÉCRAN — HISTORIQUE.md, « LA SORTIE D'UNE IMMOBILISATION DEVANT LA VALIDATION, EN BASE ».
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
      sortie, bien, compteImmobilisation: bien.nature_id ? natures.get(bien.nature_id)?.compte_immobilisation ?? null : null,
      mode: d.mode, ouverture: d.ouverture, aujourdhui: d.aujourdhui, plan: d.plan, lignesDesSorties,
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
