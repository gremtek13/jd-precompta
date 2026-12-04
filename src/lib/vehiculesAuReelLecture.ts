import { lireTout } from './lectureComplete'
import { messageErreur } from './messageErreur'
import { SORTIES_ABSENTES, type SortiesDuRegistre } from './sortieDImmobilisation'
import { lireLesSortiesDImmobilisations, type LectureDesSorties } from './sortiesDImmobilisationsLecture'
import { supabase } from './supabase'
import { VEHICULES_AU_REEL_PREVUS } from './vehiculesAuReelEnBase'
import {
  COLONNES_DES_VEHICULES_AU_REEL, vehiculeDeLaLigne, type BienDuRegistre, type VehiculeAuReelEnBase,
} from './vehiculesAuReelVue'

// LA LECTURE DES VÉHICULES AUX FRAIS RÉELS (conception 65, § 8, point 3). Elle ne rejette jamais ; le drapeau
// `VEHICULES_AU_REEL_PREVUS` baissé, elle ne touche pas au réseau (`absents`) : la table n'est pas en base, et la lire ferait
// échouer l'écran. Lues en entier par `lireTout` (tri total, terminé par la clé primaire), sous une liste de colonnes nommée :
// les lignes du dossier, le registre (de quoi désigner, juger et amortir un bien) et les dates de sortie des biens — celles-ci par
// la lecture des sorties, sous SON drapeau (baissé : aucune sortie, l'année entière s'amortit). Une ligne d'une forme que la base
// n'écrit pas, une lecture partielle ou ratée rendent la section illisible : aucun geste.
//
// UNE SEULE LECTURE DES SORTIES PAR RELECTURE (04/12/2026, SORTIE7). La Vue d'ensemble, Clôture et la Révision lisent aussi les
// sorties pour leurs propres calculs : elles passent LEUR lecture (`lireLesVehiculesAuReelAvecLesSorties`), qui ne se refait pas
// ici — deux lectures pourraient voir deux états si une sortie s'écrivait entre elles, et coûtaient double. Seule la section de
// l'onglet Informations, qui ne lit rien d'autre, les lit elle-même (`lireLesVehiculesAuReel`). Le drapeau des véhicules baissé, la
// lecture des sorties n'est jamais demandée (une fonction, appelée après lui) ; reçue illisible, ou d'un autre dossier, la section
// l'est aussi : le côté fermé pour les deux.

export type LectureDesVehiculesAuReel =
  | { dossierId: string; etat: 'absents' }
  | {
    dossierId: string; etat: 'lus'; lignes: VehiculeAuReelEnBase[]; biens: BienDuRegistre[]; sorties: ReadonlyMap<string, string>
    // Les mêmes sorties, sous la forme que les moteurs lisent (`dateDeSortieDuBien`) : la Vue d'ensemble juge les véhicules de
    // chaque exercice par le calcul de la 2035 (lib/vehiculesAuReelDesMoteurs.ts), sans lire les sorties une seconde fois.
    sortiesDuRegistre: SortiesDuRegistre
  }
  | { dossierId: string; etat: 'illisibles'; motif: string }

/** Les colonnes du registre que la section lit, nommées. */
export const COLONNES_DU_REGISTRE = 'id, dossier_id, libelle, valeur, date_acquisition, date_mise_en_service, duree_annees, cumul_repris, cumul_repris_au'

/** Les véhicules aux frais réels d'un dossier, son registre et ses sorties, lues ici ; ne rejette jamais. */
export function lireLesVehiculesAuReel(dossierId: string): Promise<LectureDesVehiculesAuReel> {
  return lireLesVehiculesAuReelSelon(dossierId, VEHICULES_AU_REEL_PREVUS, () => lireLesSortiesDImmobilisations(dossierId))
}

/** La même, sur la lecture des sorties que l'appelant a déjà lancée pour ses propres calculs (une seule par relecture) ; ne
 *  rejette jamais, pas plus que la lecture reçue. */
export function lireLesVehiculesAuReelAvecLesSorties(
  dossierId: string, sorties: Promise<LectureDesSorties>,
): Promise<LectureDesVehiculesAuReel> {
  return lireLesVehiculesAuReelSelon(dossierId, VEHICULES_AU_REEL_PREVUS, () => sorties)
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

function bienDeLaLigne(l: unknown, dossierId: string): BienDuRegistre | null {
  if (typeof l !== 'object' || l === null) return null
  const r = l as Record<string, unknown>
  const nulOuDate = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && DATE.test(v))
  if (typeof r.id !== 'string' || r.dossier_id !== dossierId || typeof r.libelle !== 'string'
      || typeof r.valeur !== 'number' || !Number.isFinite(r.valeur) || typeof r.date_acquisition !== 'string' || !DATE.test(r.date_acquisition)
      || !nulOuDate(r.date_mise_en_service) || !Number.isSafeInteger(r.duree_annees)
      || !(r.cumul_repris === null || r.cumul_repris === undefined || typeof r.cumul_repris === 'number') || !nulOuDate(r.cumul_repris_au)) {
    return null
  }
  return {
    id: r.id, libelle: r.libelle, valeur: r.valeur, date_acquisition: r.date_acquisition,
    date_mise_en_service: (r.date_mise_en_service as string | null | undefined) ?? null, duree_annees: r.duree_annees as number,
    cumul_repris: (r.cumul_repris as number | null | undefined) ?? null, cumul_repris_au: (r.cumul_repris_au as string | null | undefined) ?? null,
  }
}

/** La même lecture, selon que la table est en base : les deux états du drapeau, que les tests jouent. `sorties` ne s'appelle que
 *  le drapeau levé. */
export async function lireLesVehiculesAuReelSelon(
  dossierId: string, prevus: boolean, sortiesDuDossier: () => Promise<LectureDesSorties>,
): Promise<LectureDesVehiculesAuReel> {
  if (!prevus) return { dossierId, etat: 'absents' }
  try {
    const [lignes, registre, sorties] = await Promise.all([
      lireTout<unknown>((debut, fin) =>
        supabase.from('vehicules_au_reel').select(COLONNES_DES_VEHICULES_AU_REEL, { count: 'exact' })
          .eq('dossier_id', dossierId).order('annee').order('id').range(debut, fin),
      ),
      lireTout<unknown>((debut, fin) =>
        supabase.from('immobilisations').select(COLONNES_DU_REGISTRE, { count: 'exact' })
          .eq('dossier_id', dossierId).order('date_acquisition').order('id').range(debut, fin),
      ),
      sortiesDuDossier(),
    ])
    if (!lignes.complete) return { dossierId, etat: 'illisibles', motif: `les véhicules : ${lignes.motif ?? 'lecture incomplète'}` }
    if (!registre.complete) return { dossierId, etat: 'illisibles', motif: `le registre : ${registre.motif ?? 'lecture incomplète'}` }
    if (sorties.etat === 'illisibles') return { dossierId, etat: 'illisibles', motif: `les sorties du registre : ${sorties.motif}` }
    if (sorties.dossierId !== dossierId) return { dossierId, etat: 'illisibles', motif: 'les sorties du registre d’un autre dossier' }
    const relues = lignes.lignes.map((l) => vehiculeDeLaLigne(l, dossierId))
    if (relues.some((l) => l === null)) return { dossierId, etat: 'illisibles', motif: 'une ligne n’a pas la forme que la base écrit' }
    const biens = registre.lignes.map((l) => bienDeLaLigne(l, dossierId))
    if (biens.some((b) => b === null)) return { dossierId, etat: 'illisibles', motif: 'un bien du registre n’a pas la forme que la base écrit' }
    const dates = new Map<string, string>()
    if (sorties.etat === 'lues') for (const s of sorties.sorties) dates.set(s.immobilisation_id, s.date_sortie)
    return {
      dossierId, etat: 'lus', lignes: relues as VehiculeAuReelEnBase[], biens: biens as BienDuRegistre[], sorties: dates,
      sortiesDuRegistre: sorties.etat === 'lues' ? { etat: 'lues', sorties: sorties.sorties } : SORTIES_ABSENTES,
    }
  } catch (e) {
    return { dossierId, etat: 'illisibles', motif: messageErreur(e, 'la lecture a échoué') }
  }
}
