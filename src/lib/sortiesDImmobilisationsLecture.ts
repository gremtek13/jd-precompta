import { lireTout } from './lectureComplete'
import { messageErreur } from './messageErreur'
import { lireLesParametresDesCotisations } from './parametresDesCotisationsLecture'
import {
  COLONNES_DES_SORTIES, SORTIE_D_IMMOBILISATION_PREVUE, sortieDeLaLigne, type SortieEnBase,
} from './sortieDImmobilisationEnBase'
import { SORTIES_ABSENTES, type SortiesDuRegistre } from './sortieDImmobilisation'
import type { ConditionsLues } from './sortieDImmobilisationVue'
import { CONDITIONS_DES_SORTIES_SANS_OBJET, type ConditionsDesSorties } from './sortiesDeLaValidation'
import { supabase } from './supabase'
import { ECRITURES_DES_SORTIES_PREVUES } from './rolesDeLaSortie'
import type { EcritureBrouillon } from './types'
import { lireInstantane2035 } from './validationExercice'
import { motifDesRecettesDAvantLaReprise, RECETTES_D_AVANT_LA_REPRISE_PREVUES, recettesAvecCellesDAvantLaReprise } from './recettesDAvantLaReprise'
import { lireLesRecettesDAvantLaRepriseSelon } from './recettesDAvantLaRepriseLecture'

export type { ConditionsLues }

// LA LECTURE DES SORTIES DU REGISTRE (conception 63, § 6). Elle ne rejette jamais ; le drapeau `SORTIE_D_IMMOBILISATION_PREVUE`
// baissé, elle ne touche pas au réseau (`absentes`) : la table n'est pas en base, et la lire ferait échouer l'écran. Lue en entier
// par `lireTout` (tri total, terminé par la clé primaire) ; une ligne d'une forme que la base n'écrit pas rend la lecture illisible.
//
// Avec elles, ce que l'exonération de l'article 151 septies demande, sans quoi elle se tait en le disant (H6, H7 ; SORTIE-Q6 (A) et
// SORTIE-Q7 (A)) : le début d'activité de l'onglet Cotisations, et la case AD (ligne 4) des 2035 VALIDÉES, telles que l'instantané
// de leur validation les porte. Une lecture ratée de ces conditions ne retient pas les sorties : la proposition se tait, son motif dit.
// Le drapeau `RECETTES_D_AVANT_LA_REPRISE_PREVUES` levé (SORTIE151-Q1 (A)), les recettes que le cabinet a saisies pour les deux années
// qui précèdent la première année tenue les complètent (`recettesAvecCellesDAvantLaReprise` : une 2035 validée fait foi sur sa
// propre année) ; leur lecture ratée ne compte rien de plus et se dit dans le motif. Baissé, rien de plus n'est lu, à l'octet.

export type LectureDesSorties =
  | { dossierId: string; etat: 'absentes' }
  | { dossierId: string; etat: 'lues'; sorties: SortieEnBase[]; conditions: ConditionsLues }
  | { dossierId: string; etat: 'illisibles'; motif: string }

/** Les sorties d'un dossier, lues en entier, et les conditions de 151 septies ; ne rejette jamais. */
export function lireLesSortiesDImmobilisations(dossierId: string): Promise<LectureDesSorties> {
  return lireLesSortiesDImmobilisationsSelon(dossierId, SORTIE_D_IMMOBILISATION_PREVUE)
}

/** La même lecture, selon que la table est en base : les deux états du drapeau, que les tests jouent. */
export async function lireLesSortiesDImmobilisationsSelon(dossierId: string, prevue: boolean): Promise<LectureDesSorties> {
  if (!prevue) return { dossierId, etat: 'absentes' }
  let sorties: SortieEnBase[]
  try {
    const lecture = await lireTout<unknown>((debut, fin) =>
      supabase.from('sorties_d_immobilisations').select(COLONNES_DES_SORTIES, { count: 'exact' })
        .eq('dossier_id', dossierId).order('date_sortie').order('id').range(debut, fin),
    )
    if (!lecture.complete) return { dossierId, etat: 'illisibles', motif: lecture.motif ?? 'lecture incomplète' }
    const relues = lecture.lignes.map((l) => sortieDeLaLigne(l, dossierId))
    if (relues.some((s) => s === null)) return { dossierId, etat: 'illisibles', motif: 'une sortie n’a pas la forme que la base écrit' }
    sorties = relues as SortieEnBase[]
  } catch (e) {
    return { dossierId, etat: 'illisibles', motif: messageErreur(e, 'la lecture a échoué') }
  }
  return { dossierId, etat: 'lues', sorties, conditions: await lireLesConditions(dossierId) }
}

async function lireLesConditions(dossierId: string): Promise<ConditionsLues> {
  const motifs: string[] = []
  let debutActivite: string | null = null
  const parametres = await lireLesParametresDesCotisations(dossierId)
  if (parametres.etat === 'lus') debutActivite = parametres.debutActivite
  else motifs.push(parametres.etat === 'absents' ? 'le début d’activité n’est pas en base' : `le début d’activité : ${parametres.motif}`)
  const recettes = new Map<number, number | null>()
  try {
    const validations = await lireTout<Record<string, unknown>>((debut, fin) =>
      supabase.from('exercices_valides').select('dossier_id, annee, declaration', { count: 'exact' })
        .eq('dossier_id', dossierId).order('dossier_id').order('annee').range(debut, fin),
    )
    if (!validations.complete) motifs.push(`les exercices validés : ${validations.motif ?? 'lecture incomplète'}`)
    else {
      for (const v of validations.lignes) {
        if (v.dossier_id !== dossierId || !Number.isInteger(v.annee)) {
          motifs.push('un exercice validé n’a pas la forme que la base écrit')
          recettes.clear()
          break
        }
        const ad = lireInstantane2035(v.declaration)?.cases.AD
        recettes.set(v.annee as number, typeof ad === 'number' && Number.isFinite(ad) && ad >= 0 ? Math.round(ad * 100) : null)
      }
    }
  } catch (e) {
    motifs.push(`les exercices validés : ${messageErreur(e, 'la lecture a échoué')}`)
  }
  if (!RECETTES_D_AVANT_LA_REPRISE_PREVUES) return { debutActivite, recettes, motif: motifs.length > 0 ? motifs.join(' ; ') : null }
  const avantLaReprise = await lireLesRecettesDAvantLaRepriseSelon(dossierId, true)
  const motifAvant = motifDesRecettesDAvantLaReprise(avantLaReprise)
  if (motifAvant) motifs.push(motifAvant)
  return {
    debutActivite, recettes: recettesAvecCellesDAvantLaReprise(recettes, avantLaReprise),
    motif: motifs.length > 0 ? motifs.join(' ; ') : null, avantLaReprise,
  }
}

/** Ce que les moteurs reçoivent d'une lecture : les sorties lues, leur absence (drapeau baissé), ou rien — une lecture en cours ou
 *  illisible ne commande aucun calcul (l'appelant n'appelle pas la 2035). */
export function sortiesPourLesMoteurs(lecture: LectureDesSorties | null, dossierId: string): SortiesDuRegistre | null {
  if (lecture === null || lecture.dossierId !== dossierId) return null
  if (lecture.etat === 'absentes') return { etat: 'absentes' }
  if (lecture.etat === 'illisibles') return null
  return { etat: 'lues', sorties: lecture.sorties }
}

/**
 * Ce que les DOTATIONS du registre reçoivent (`dotationsDuRegistre`, SORTIE5) : les sorties lues seulement quand la migration n° 30
 * est en base (`ecrituresPrevues`, le drapeau `ECRITURES_DES_SORTIES_PREVUES` lu par l'appelant, à l'appel) — c'est elle qui fait
 * refuser à `ecrire_dotation_amortissement` la dotation du 31 décembre d'un bien sorti ; avant elle, la base l'écrit entière, et
 * la dotation attendue reste celle d'hier (`SORTIES_ABSENTES`). Nul quand la lecture n'est pas revenue entière : aucune dotation
 * ne se propose ni ne s'écrit sur elle.
 */
export function sortiesPourLesDotations(lecture: LectureDesSorties | null, dossierId: string, ecrituresPrevues: boolean): SortiesDuRegistre | null {
  if (!ecrituresPrevues) return SORTIES_ABSENTES
  return sortiesPourLesMoteurs(lecture, dossierId)
}

/** Ce que le préalable et le point `sorties-a-reprendre` reçoivent d'une lecture (lib/sortiesDeLaValidation.ts) : les conditions de
 *  l'article 151 septies lues avec les sorties, sans objet le drapeau baissé, ou rien — une lecture en cours ou illisible. */
export function conditionsDesSorties(lecture: LectureDesSorties | null, dossierId: string): ConditionsDesSorties | null {
  if (lecture === null || lecture.dossierId !== dossierId) return null
  if (lecture.etat === 'absentes') return CONDITIONS_DES_SORTIES_SANS_OBJET
  if (lecture.etat === 'illisibles') return null
  return { etat: 'lues', conditions: lecture.conditions }
}

/** Le motif d'une lecture qui retient la 2035, sinon nul. */
export function motifDesSorties(lecture: LectureDesSorties | null): string | null {
  return lecture?.etat === 'illisibles' ? `les sorties du registre : ${lecture.motif}` : null
}

// LES ÉCRITURES DES SORTIES AU BROUILLON (SORTIE3, le branchement ; migration préparée n° 30). Le drapeau
// `ECRITURES_DES_SORTIES_PREVUES` baissé, aucun appel (`absentes`) : la colonne `sortie_id` n'est pas en base, et la filtrer ferait
// échouer la lecture. Lues en entier, sinon illisibles — l'écran n'offre alors aucun geste d'écriture (lib/etatDeLaSortieEcrite.ts).

export type LigneDUneSortieEcrite = Pick<EcritureBrouillon, 'id' | 'sortie_id' | 'date' | 'compte' | 'sens' | 'montant' | 'libelle' | 'statut'>

export type LectureDesEcrituresDesSorties =
  | { dossierId: string; etat: 'absentes' }
  | { dossierId: string; etat: 'lues'; lignes: LigneDUneSortieEcrite[] }
  | { dossierId: string; etat: 'illisibles'; motif: string }

/** Les lignes du brouillon qui citent une sortie du dossier ; ne rejette jamais. */
export function lireLesEcrituresDesSorties(dossierId: string): Promise<LectureDesEcrituresDesSorties> {
  return lireLesEcrituresDesSortiesSelon(dossierId, ECRITURES_DES_SORTIES_PREVUES)
}

/** La même lecture, selon que la colonne est en base : les deux états du drapeau, que les tests jouent. */
export async function lireLesEcrituresDesSortiesSelon(dossierId: string, prevues: boolean): Promise<LectureDesEcrituresDesSorties> {
  if (!prevues) return { dossierId, etat: 'absentes' }
  try {
    const lecture = await lireTout<LigneDUneSortieEcrite>((debut, fin) =>
      supabase.from('ecritures_brouillon').select('id, sortie_id, date, compte, sens, montant, libelle, statut', { count: 'exact' })
        .eq('dossier_id', dossierId).not('sortie_id', 'is', null).order('date').order('id').range(debut, fin),
    )
    if (!lecture.complete) return { dossierId, etat: 'illisibles', motif: lecture.motif ?? 'lecture incomplète' }
    return { dossierId, etat: 'lues', lignes: lecture.lignes }
  } catch (e) {
    return { dossierId, etat: 'illisibles', motif: messageErreur(e, 'la lecture a échoué') }
  }
}
