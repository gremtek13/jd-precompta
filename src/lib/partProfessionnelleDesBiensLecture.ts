import { lireTout } from './lectureComplete'
import { messageErreur } from './messageErreur'
import { PART_PROFESSIONNELLE_DES_BIENS_PREVUE, type PartProfessionnelleEnBase } from './partProfessionnelleDesBiens'
import { supabase } from './supabase'
import { lireLesVehiculesAuReel, type LectureDeLaSectionDesVehicules } from './vehiculesAuReelLecture'
import type { BienDuRegistre, VehiculeAuReelEnBase } from './vehiculesAuReelVue'

// LA LECTURE DES PARTS PROFESSIONNELLES DES BIENS (conception 71, § 7 ; MIXTE3). Elle ne rejette jamais ; le drapeau
// `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` baissé, elle ne touche pas au réseau (`absentes`) : la table de la préparée 65 n'est pas
// en base, et la lire ferait échouer l'écran. Levé, les lignes du dossier lues EN ENTIER par `lireTout` (tri total, terminé par la
// clé primaire) sous une liste de colonnes nommée ; une ligne d'une forme que la base n'écrit pas, une lecture partielle ou ratée
// rendent les parts illisibles : la 2035 ne se calcule pas (une part tue déduirait la part personnelle d'un bien), la section
// n'offre aucun geste.
//
// Deux lectures, comme les véhicules aux frais réels (lib/vehiculesAuReelLecture.ts) :
//   - celle des MOTEURS (Clôture, la Vue d'ensemble, la revue) : les lignes seules ; le registre, les sorties et les véhicules, chacun
//     les lit déjà pour sa 2035 ;
//   - celle de la SECTION du registre (onglet Immobilisations) : les lignes, plus le registre, les dates de sortie et les véhicules
//     aux frais réels (R4 : un bien qu'ils suivent ne porte pas de part ici), par la lecture de la section des véhicules, une seule.

/** Les colonnes de `parts_professionnelles_des_biens`, nommées (la préparée 65). */
export const COLONNES_DES_PARTS_PROFESSIONNELLES =
  'id, dossier_id, immobilisation_id, annee, part_pro_numerateur, part_pro_denominateur, cree_par, cree_le, modifiee_le'

/** Ce que les moteurs reçoivent : les lignes du dossier, lues en entier, ou leur absence (le drapeau baissé), ou le motif. */
export type LectureDesPartsProfessionnelles =
  | { dossierId: string; etat: 'absentes' }
  | { dossierId: string; etat: 'lues'; parts: PartProfessionnelleEnBase[] }
  | { dossierId: string; etat: 'illisibles'; motif: string }

/** Ce que la section reçoit : les lignes, plus le registre, la date de sortie de chaque bien sorti et les véhicules aux frais réels. */
export type LectureDeLaSectionDesParts =
  | { dossierId: string; etat: 'absentes' }
  | {
    dossierId: string; etat: 'lues'; parts: PartProfessionnelleEnBase[]
    biens: BienDuRegistre[]; sorties: ReadonlyMap<string, string>; vehiculesAuReel: VehiculeAuReelEnBase[]
  }
  | { dossierId: string; etat: 'illisibles'; motif: string }

const INSTANT = /^\d{4}-\d{2}-\d{2}T/
const entierEntre = (v: unknown, min: number, max: number) => Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max

/** Une ligne telle que la base l'écrit, sinon nul (la ligne d'un autre dossier comprise). */
export function partDeLaLigne(l: unknown, dossierId: string): PartProfessionnelleEnBase | null {
  if (typeof l !== 'object' || l === null) return null
  const r = l as Record<string, unknown>
  if (typeof r.id !== 'string' || r.dossier_id !== dossierId || typeof r.immobilisation_id !== 'string'
      || !entierEntre(r.annee, 2000, 2100) || !entierEntre(r.part_pro_denominateur, 1, 1_000_000)
      || !entierEntre(r.part_pro_numerateur, 1, r.part_pro_denominateur as number)
      || !(r.cree_par === null || typeof r.cree_par === 'string')
      || typeof r.cree_le !== 'string' || !INSTANT.test(r.cree_le) || typeof r.modifiee_le !== 'string' || !INSTANT.test(r.modifiee_le)) {
    return null
  }
  return {
    id: r.id, dossier_id: dossierId, immobilisation_id: r.immobilisation_id, annee: r.annee as number,
    part_pro_numerateur: r.part_pro_numerateur as number, part_pro_denominateur: r.part_pro_denominateur as number,
    cree_par: r.cree_par as string | null, cree_le: r.cree_le, modifiee_le: r.modifiee_le,
  }
}

/** Les lignes du dossier, selon que la table est en base : les deux états du drapeau, que les tests jouent. */
export async function lireLesPartsProfessionnellesSelon(dossierId: string, prevues: boolean): Promise<LectureDesPartsProfessionnelles> {
  if (!prevues) return { dossierId, etat: 'absentes' }
  try {
    const lu = await lireTout<unknown>((debut, fin) =>
      supabase.from('parts_professionnelles_des_biens').select(COLONNES_DES_PARTS_PROFESSIONNELLES, { count: 'exact' })
        .eq('dossier_id', dossierId).order('annee').order('immobilisation_id').order('id').range(debut, fin),
    )
    if (!lu.complete) return { dossierId, etat: 'illisibles', motif: `les parts professionnelles des biens : ${lu.motif ?? 'lecture incomplète'}` }
    const parts = lu.lignes.map((l) => partDeLaLigne(l, dossierId))
    if (parts.some((p) => p === null)) return { dossierId, etat: 'illisibles', motif: 'une part professionnelle n’a pas la forme que la base écrit' }
    return { dossierId, etat: 'lues', parts: parts as PartProfessionnelleEnBase[] }
  } catch (e) {
    return { dossierId, etat: 'illisibles', motif: messageErreur(e, 'la lecture a échoué') }
  }
}

/** Les lignes du dossier pour les moteurs, sous le drapeau ; ne rejette jamais. */
export function lireLesPartsProfessionnelles(dossierId: string): Promise<LectureDesPartsProfessionnelles> {
  return lireLesPartsProfessionnellesSelon(dossierId, PART_PROFESSIONNELLE_DES_BIENS_PREVUE)
}

/** La lecture de la section, selon le drapeau ; `vehicules` (la lecture de la section des véhicules, qui porte le registre et les
 *  sorties) ne s'appelle que le drapeau levé. Ne rejette jamais. */
export async function lireLesPartsDeLaSectionSelon(
  dossierId: string, prevues: boolean, vehicules: () => Promise<LectureDeLaSectionDesVehicules>,
): Promise<LectureDeLaSectionDesParts> {
  if (!prevues) return { dossierId, etat: 'absentes' }
  const [parts, v] = await Promise.all([lireLesPartsProfessionnellesSelon(dossierId, true), vehicules()])
  if (parts.etat === 'illisibles') return parts
  if (v.dossierId !== dossierId) return { dossierId, etat: 'illisibles', motif: 'le registre d’un autre dossier' }
  // Sans la lecture des véhicules (leur drapeau baissé), ni le registre ni les véhicules qui excluent un bien (R4) ne sont lus.
  if (v.etat === 'absents') return { dossierId, etat: 'illisibles', motif: 'le registre et les véhicules aux frais réels ne sont pas lus' }
  if (v.etat === 'illisibles') return { dossierId, etat: 'illisibles', motif: v.motif }
  if (parts.etat === 'absentes') return { dossierId, etat: 'absentes' }
  return { dossierId, etat: 'lues', parts: parts.parts, biens: v.biens, sorties: v.sorties, vehiculesAuReel: v.lignes }
}

/** La lecture de la section du registre, sous le drapeau ; ne rejette jamais. */
export function lireLesPartsDeLaSection(dossierId: string): Promise<LectureDeLaSectionDesParts> {
  return lireLesPartsDeLaSectionSelon(dossierId, PART_PROFESSIONNELLE_DES_BIENS_PREVUE, () => lireLesVehiculesAuReel(dossierId))
}
