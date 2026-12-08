import type { BienAmortissable } from './amortissements'
import { formatMoney } from './format'
import type { SortiesDuRegistre } from './sortieDImmobilisation'
import type { VehiculeDossier } from './types'
import {
  reintegrationDeCC, reintegrationsDesVehiculesPourLa2035, VEHICULES_AU_REEL_ABSENTS, type ReintegrationsDesVehicules,
  type VehiculesAuReel,
} from './vehiculesAuReelDeLa2035'
import { VEHICULES_AU_REEL_PREVUS } from './vehiculesAuReelEnBase'
// Le type seul : ce module reste PUR (ni la base, ni le réseau, ni l'horloge) ; l'import d'un type s'efface à la compilation.
import type { LectureDesVehiculesAuReel } from './vehiculesAuReelLecture'
import type { VehiculeAuReelEnBase } from './vehiculesAuReelVue'

// LES VÉHICULES AUX FRAIS RÉELS PASSÉS AUX ÉCRANS QUI CALCULENT LA 2035 (conception 65, § 8, point 2) : Clôture, la revue
// analytique de la Révision et la Vue d'ensemble. Le modèle : la part personnelle des pièces (`partsPersonnellesPourLesMoteurs`,
// `MOTIF_DES_PARTS_PERSONNELLES`) et les sorties du registre (`sortiesPourLesMoteurs`).
//   - Le drapeau `VEHICULES_AU_REEL_PREVUS` baissé : l'absence (`VEHICULES_AU_REEL_ABSENTS`), AVANT même que la lecture revienne
//     et quoi qu'elle rende — la 2035 d'hier, au centime et à la clé près, au même instant qu'hier (le patron des écritures
//     libres, `ecrituresLibresPourLesMoteurs`).
//   - Levé : les lignes lues EN ENTIER pour CE dossier, sinon NUL — l'écran ne calcule pas et le dit (`motifDesVehiculesAuReel`) :
//     une 2035 sans ses véhicules déduirait la dotation d'une berline au-delà du plafond.
// Puis ce qui retient la validation : un véhicule de l'exercice que le calcul refuse, ou dont une part reste « à saisir », tait la
// réintégration ENTIÈRE de CC (`reintegrationDeCC`, VEH2035-Q2) ; le préalable `vehicules-au-reel-a-reprendre` et le point de la Vue
// d'ensemble du même nom le disent, par le même calcul (`vehiculesAReprendre`).

/** Ce que l'écran dit quand il ne calcule pas, faute des véhicules lus en entier. */
export const MOTIF_DES_VEHICULES_AU_REEL =
  'Les véhicules aux frais réels n’ont pas été lus en entier : la 2035 ne se calcule pas sans eux, une dotation au-delà du plafond y serait déduite.'

/** Les véhicules que la 2035 reçoit, selon l'état du drapeau (`prevus`) : les deux états se jouent par test, la constante restant baissée. */
export function vehiculesAuReelPourLesMoteursSelon(
  lu: LectureDesVehiculesAuReel | null, dossierId: string, prevus: boolean,
): VehiculesAuReel | null {
  if (!prevus) return VEHICULES_AU_REEL_ABSENTS
  if (lu === null || lu.dossierId !== dossierId || lu.etat === 'illisibles') return null
  if (lu.etat === 'absents') return VEHICULES_AU_REEL_ABSENTS
  return { etat: 'lus', vehicules: lu.lignes }
}

/** Les véhicules que les écrans passent à la 2035 : ceux de `vehiculesAuReelPourLesMoteursSelon`, sous le drapeau. */
export function vehiculesAuReelPourLesMoteurs(lu: LectureDesVehiculesAuReel | null, dossierId: string): VehiculesAuReel | null {
  return vehiculesAuReelPourLesMoteursSelon(lu, dossierId, VEHICULES_AU_REEL_PREVUS)
}

/** Le motif d'une lecture qui retient la 2035, sinon nul — le drapeau baissé, jamais : rien n'est lu. */
export function motifDesVehiculesAuReelSelon(lu: LectureDesVehiculesAuReel | null, prevus: boolean): string | null {
  return prevus && lu?.etat === 'illisibles' ? `${MOTIF_DES_VEHICULES_AU_REEL} (${lu.motif})` : null
}

export function motifDesVehiculesAuReel(lu: LectureDesVehiculesAuReel | null): string | null {
  return motifDesVehiculesAuReelSelon(lu, VEHICULES_AU_REEL_PREVUS)
}

// ── Ce que la Vue d'ensemble et la revue lisent, avec la lecture de la Checklist ─────────────────────────────────────────

/** Les véhicules tels que la lecture de la Vue d'ensemble les rend : absents (le drapeau baissé), lus en entier avec les sorties
 *  que la 2035 lit, ou illisibles (le point se tait, la revue analytique ne calcule pas, et chacun le dit). */
export type VehiculesAuReelDesControles =
  | { etat: 'absents' }
  | { etat: 'lus'; vehicules: readonly VehiculeAuReelEnBase[]; sorties: SortiesDuRegistre }
  | { etat: 'illisibles'; motif: string }

export const VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS: VehiculesAuReelDesControles = Object.freeze({ etat: 'absents' as const })

export function vehiculesAuReelDesControlesSelon(lu: LectureDesVehiculesAuReel, prevus: boolean): VehiculesAuReelDesControles {
  if (!prevus || lu.etat === 'absents') return VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS
  if (lu.etat === 'illisibles') return { etat: 'illisibles', motif: `${MOTIF_DES_VEHICULES_AU_REEL} (${lu.motif})` }
  return { etat: 'lus', vehicules: lu.lignes, sorties: lu.sortiesDuRegistre }
}

export function vehiculesAuReelDesControles(lu: LectureDesVehiculesAuReel): VehiculesAuReelDesControles {
  return vehiculesAuReelDesControlesSelon(lu, VEHICULES_AU_REEL_PREVUS)
}

/** Ce que la 2035 de la revue reçoit : nul pour une lecture illisible (la revue le dit parmi ses lectures). */
export function vehiculesAuReelDeLaRevue(c: VehiculesAuReelDesControles): VehiculesAuReel | null {
  if (c.etat === 'absents') return VEHICULES_AU_REEL_ABSENTS
  if (c.etat === 'illisibles') return null
  return { etat: 'lus', vehicules: c.vehicules }
}

// ── Ce qui retient la validation ─────────────────────────────────────────────────────────────────────────────────────────────

export interface VehiculeAReprendre {
  annee: number
  vehiculeId: string
  libelle: string
  raison: string
}

const MOTS_DES_PARTS_A_SAISIR = {
  loyer_non_deductible: 'la part annuelle non déductible du loyer, que le bailleur communique, est à saisir',
  loyers_de_l_annee: 'les loyers de l’année, au montant que leurs pièces retiennent en charge (TTC pour une voiture particulière), '
    + 'sont à saisir sur la ligne du véhicule : leur part personnelle s’en tire',
} as const

/** Les véhicules de l'exercice que le calcul refuse ou dont une part reste à saisir : tant qu'il en reste un, CC ne reçoit rien
 *  des véhicules (`reintegrationDeCC`). Aucun sans réintégration calculée (les véhicules absents, le drapeau baissé). */
export function vehiculesAReprendre(r: ReintegrationsDesVehicules | undefined): VehiculeAReprendre[] {
  if (!r) return []
  return [
    ...r.refus.map((x) => ({ annee: r.annee, vehiculeId: x.vehiculeId, libelle: x.libelle, raison: x.refus })),
    ...r.aSaisir.map((x) => ({ annee: r.annee, vehiculeId: x.vehiculeId, libelle: x.libelle, raison: `${MOTS_DES_PARTS_A_SAISIR[x.quoi]}.` })),
  ]
}

/** Les mêmes, pour chaque exercice non validé qui porte un véhicule au réel, sur la lecture de la Vue d'ensemble — par le calcul
 *  même de la 2035 (`reintegrationsDesVehiculesPourLa2035`) : le registre, le cadre 7 et les sorties que la 2035 lit. Nul sur des
 *  véhicules illisibles (le point se tait, et le dit). */
export function vehiculesAReprendreDuDossier(
  c: VehiculesAuReelDesControles,
  immobilisations: readonly (BienAmortissable & { id: string; libelle: string })[],
  vehiculesDuBareme: readonly Pick<VehiculeDossier, 'annee' | 'km_professionnel'>[],
  anneesValidees: readonly number[],
): VehiculeAReprendre[] | null {
  if (c.etat === 'illisibles') return null
  if (c.etat === 'absents') return []
  const annees = [...new Set(c.vehicules.map((v) => v.annee))].filter((a) => !anneesValidees.includes(a)).sort((a, b) => a - b)
  return annees.flatMap((a) => vehiculesAReprendre(
    reintegrationsDesVehiculesPourLa2035(a, c.vehicules, immobilisations, vehiculesDuBareme, c.sorties)))
}

/** Le détail d'un point ou d'un préalable : chaque véhicule, son exercice et sa raison. */
export function detailDesVehiculesAReprendre(liste: readonly VehiculeAReprendre[]): string | undefined {
  if (liste.length === 0) return undefined
  return liste.map((v) => `${v.libelle} (${v.annee}) : ${v.raison}`).join(' ; ')
}

export const MESSAGE_DES_VEHICULES_A_REPRENDRE =
  'véhicule[s] aux frais réels que la 2035 ne sait pas calculer, ou dont une part reste à saisir — la case CC ne reçoit alors rien des véhicules : [le|les] reprendre dans la carte Véhicules de l’onglet Informations avant la validation.'

// ── Ce que la case CC reçoit, dit sous sa saisie (VEH2035-Q3 (A)) ────────────────────────────────────────────────────────────

/** Les phrases dites sous la case CC : le montant que les véhicules y ajoutent et son détail, « à ne pas ressaisir » — la 2035
 *  l'AJOUTE à la saisie du cabinet (`valeursDesCases`, VEH2035-Q3 (A)) ; ou, un véhicule refusé ou à saisir, que rien n'y est
 *  ajouté. Nulles sans véhicule de l'exercice (et toujours le drapeau baissé : aucune réintégration calculée). */
export function phrasesDesVehiculesDeCC(r: ReintegrationsDesVehicules | undefined): { titre: string; details: string[] } | null {
  if (!r || (r.vehicules.length === 0 && r.refus.length === 0 && r.aSaisir.length === 0)) return null
  const euros = (centimes: number) => formatMoney(centimes / 100)
  const details = r.vehicules.map((v) => v.sorte === 'bien'
    ? `${v.libelle} : ${euros(v.dotationHorsPlafond)} de dotation au-delà du plafond, ${euros(v.dotationPartPersonnelle)} de part personnelle de la dotation admise`
    : `${v.libelle} : ${euros(v.loyerNonDeductible)} de loyer non déductible`
      + (v.loyerPartPersonnelle > 0 ? `, ${euros(v.loyerPartPersonnelle)} de part personnelle des loyers` : ''))
  const aReprendre = vehiculesAReprendre(r)
  if (aReprendre.length > 0) {
    return {
      titre: `Véhicules aux frais réels : rien n’est ajouté à la case CC tant qu’un véhicule de ${r.annee} est refusé ou à saisir (carte Véhicules de l’onglet Informations).`,
      details: [...details, ...aReprendre.map((v) => `${v.libelle} : ${v.raison}`)],
    }
  }
  // Rien à reprendre : CC reçoit exactement le total des véhicules (`reintegrationDeCC`).
  return {
    titre: `Véhicules aux frais réels : ${euros(reintegrationDeCC(r))} ajoutés à la case CC par le calcul — ne pas le ressaisir dans la case CC, qui ne porte que les autres réintégrations.`,
    details,
  }
}
