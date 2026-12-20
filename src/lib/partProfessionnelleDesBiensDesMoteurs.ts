import type { BienAmortissable } from './amortissements'
import { formatMoney } from './format'
import {
  PART_PROFESSIONNELLE_DES_BIENS_PREVUE, PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES, reintegrationDesBiensMixtesDeCC,
  reintegrationsDesBiensMixtesPourLa2035, type PartProfessionnelleEnBase, type PartsProfessionnellesDesBiens,
  type ReintegrationsDesBiensMixtes,
} from './partProfessionnelleDesBiens'
// Les types seuls : ce module reste PUR (ni la base, ni le réseau, ni l'horloge) ; l'import d'un type s'efface à la compilation.
import type { LectureDesPartsProfessionnelles } from './partProfessionnelleDesBiensLecture'
import type { SortiesDuRegistre } from './sortieDImmobilisation'
import type { VehiculesAuReel } from './vehiculesAuReelDeLa2035'

// LES PARTS PROFESSIONNELLES DES BIENS PASSÉES AUX ÉCRANS QUI CALCULENT LA 2035 (conception 71, § 7 ; MIXTE3) : Clôture, la revue
// analytique de la Révision et la Vue d'ensemble. Le modèle : les véhicules aux frais réels (lib/vehiculesAuReelDesMoteurs.ts).
//   - Le drapeau `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` baissé : l'absence (`PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES`), AVANT
//     même que la lecture revienne et quoi qu'elle rende — la 2035 d'hier, au centime et à la clé près.
//   - Levé : les lignes lues EN ENTIER pour CE dossier, sinon NUL — l'écran ne calcule pas et le dit
//     (`motifDesPartsProfessionnelles`) : une 2035 sans elles déduirait la part personnelle de la dotation d'un bien mixte.
// Puis ce qui retient la validation : une part que le calcul refuse (le bien hors du registre, un bien suivi aux frais réels comme
// véhicule, deux parts d'une année) tait la réintégration ENTIÈRE des biens mixtes dans CC (`reintegrationDesBiensMixtesDeCC`) : une
// 2035 validée la déduirait en silence. Le préalable `parts-des-biens-a-reprendre` et le point de la Vue d'ensemble du même nom le
// disent, par le même calcul (`partsDesBiensAReprendre`).

/** Ce que l'écran dit quand il ne calcule pas, faute des parts lues en entier. */
export const MOTIF_DES_PARTS_PROFESSIONNELLES =
  'Les parts professionnelles des biens n’ont pas été lues en entier : la 2035 ne se calcule pas sans elles, la part personnelle d’un bien mixte y serait déduite.'

/** Les parts que la 2035 reçoit, selon l'état du drapeau (`prevues`) : les deux états se jouent par test, la constante restant baissée. */
export function partsProfessionnellesPourLesMoteursSelon(
  lu: LectureDesPartsProfessionnelles | null, dossierId: string, prevues: boolean,
): PartsProfessionnellesDesBiens | null {
  if (!prevues) return PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES
  if (lu === null || lu.dossierId !== dossierId || lu.etat === 'illisibles') return null
  if (lu.etat === 'absentes') return PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES
  return { etat: 'lues', parts: lu.parts }
}

/** Les parts que les écrans passent à la 2035 : celles de `partsProfessionnellesPourLesMoteursSelon`, sous le drapeau. */
export function partsProfessionnellesPourLesMoteurs(lu: LectureDesPartsProfessionnelles | null, dossierId: string): PartsProfessionnellesDesBiens | null {
  return partsProfessionnellesPourLesMoteursSelon(lu, dossierId, PART_PROFESSIONNELLE_DES_BIENS_PREVUE)
}

/** Le motif d'une lecture qui retient la 2035, sinon nul — le drapeau baissé, jamais : rien n'est lu. */
export function motifDesPartsProfessionnellesSelon(lu: LectureDesPartsProfessionnelles | null, prevues: boolean): string | null {
  return prevues && lu?.etat === 'illisibles' ? `${MOTIF_DES_PARTS_PROFESSIONNELLES} (${lu.motif})` : null
}

export function motifDesPartsProfessionnelles(lu: LectureDesPartsProfessionnelles | null): string | null {
  return motifDesPartsProfessionnellesSelon(lu, PART_PROFESSIONNELLE_DES_BIENS_PREVUE)
}

// ── Ce que la Vue d'ensemble et la revue lisent, avec la lecture de la Checklist ─────────────────────────────────────────

export type PartsDesBiensDesControles =
  | { etat: 'absentes' }
  | { etat: 'lues'; parts: readonly PartProfessionnelleEnBase[] }
  | { etat: 'illisibles'; motif: string }

export const PARTS_DES_BIENS_DES_CONTROLES_ABSENTES: PartsDesBiensDesControles = Object.freeze({ etat: 'absentes' as const })

export function partsDesBiensDesControlesSelon(lu: LectureDesPartsProfessionnelles, prevues: boolean): PartsDesBiensDesControles {
  if (!prevues || lu.etat === 'absentes') return PARTS_DES_BIENS_DES_CONTROLES_ABSENTES
  if (lu.etat === 'illisibles') return { etat: 'illisibles', motif: `${MOTIF_DES_PARTS_PROFESSIONNELLES} (${lu.motif})` }
  return { etat: 'lues', parts: lu.parts }
}

export function partsDesBiensDesControles(lu: LectureDesPartsProfessionnelles): PartsDesBiensDesControles {
  return partsDesBiensDesControlesSelon(lu, PART_PROFESSIONNELLE_DES_BIENS_PREVUE)
}

/** Ce que la 2035 de la revue reçoit : nul pour une lecture illisible (la revue le dit parmi ses lectures). */
export function partsDesBiensDeLaRevue(c: PartsDesBiensDesControles): PartsProfessionnellesDesBiens | null {
  if (c.etat === 'absentes') return PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES
  if (c.etat === 'illisibles') return null
  return { etat: 'lues', parts: c.parts }
}

// ── Ce qui retient la validation ─────────────────────────────────────────────────────────────────────────────────────────────

export interface PartDUnBienAReprendre { annee: number; immobilisationId: string; libelle: string; raison: string }

/** Les parts de l'exercice que le calcul refuse : tant qu'il en reste une, CC ne reçoit rien des biens mixtes. Aucune sans
 *  réintégration calculée (les parts absentes, le drapeau baissé). */
export function partsDesBiensAReprendre(r: ReintegrationsDesBiensMixtes | undefined): PartDUnBienAReprendre[] {
  if (!r) return []
  return r.refus.map((x) => ({ annee: r.annee, immobilisationId: x.immobilisationId, libelle: x.libelle, raison: x.refus }))
}

/** Les mêmes, pour chaque exercice non validé qui porte une part, sur la lecture de la Vue d'ensemble — par le calcul même de la
 *  2035 (`reintegrationsDesBiensMixtesPourLa2035`). Nul sur des parts illisibles, ou sur des véhicules aux frais réels qui ne sont
 *  pas lus (R4 ne se jugerait pas) : le point se tait, et le dit. */
export function partsDesBiensAReprendreDuDossier(
  c: PartsDesBiensDesControles,
  immobilisations: readonly (BienAmortissable & { id: string; libelle: string })[],
  sorties: SortiesDuRegistre,
  vehiculesAuReel: VehiculesAuReel | null,
  anneesValidees: readonly number[],
): PartDUnBienAReprendre[] | null {
  if (c.etat === 'illisibles') return null
  if (c.etat === 'absentes') return []
  if (vehiculesAuReel === null) return null
  const annees = [...new Set(c.parts.map((p) => p.annee))].filter((a) => !anneesValidees.includes(a)).sort((a, b) => a - b)
  return annees.flatMap((a) => partsDesBiensAReprendre(reintegrationsDesBiensMixtesPourLa2035(a, c.parts, immobilisations, sorties, vehiculesAuReel)))
}

/** Le détail d'un point ou d'un préalable : chaque bien, son exercice et sa raison. */
export function detailDesPartsDesBiensAReprendre(liste: readonly PartDUnBienAReprendre[]): string | undefined {
  if (liste.length === 0) return undefined
  return liste.map((p) => `${p.libelle} (${p.annee}) : ${p.raison}`).join(' ; ')
}

export const MESSAGE_DES_PARTS_DES_BIENS_A_REPRENDRE =
  'part[s] professionnelle[s] de bien du registre que la 2035 ne sait pas compter — la case CC ne reçoit alors rien des biens mixtes, et la part personnelle de leurs dotations serait déduite : [la|les] reprendre dans la section « Part professionnelle des biens à usage mixte » de l’onglet Immobilisations avant la validation.'

// ── Ce que la case CC reçoit, dit sous sa saisie (conception 71, § 7) ────────────────────────────────────────────────────────────

/** Les phrases dites sous la case CC : ce que les biens mixtes y ajoutent et le détail bien par bien (la note annexe, NOT-111), « à
 *  ne pas ressaisir » — la 2035 l'AJOUTE à la saisie du cabinet (`valeursDesCases`) ; ou, une part refusée, que rien n'y est
 *  ajouté. Nulles sans part de l'exercice (et toujours le drapeau baissé : aucune réintégration calculée). */
export function phrasesDesBiensMixtesDeCC(r: ReintegrationsDesBiensMixtes | undefined): { titre: string; details: string[] } | null {
  if (!r || (r.biens.length === 0 && r.refus.length === 0)) return null
  const euros = (centimes: number) => formatMoney(centimes / 100)
  const details = r.biens.map((b) => `${b.libelle} : ${euros(b.partPersonnelle)} de part personnelle d’une dotation de ${euros(b.dotation)} `
    + `(part professionnelle ${b.part.denominateur === 100 ? `${b.part.numerateur} %` : `${b.part.numerateur} / ${b.part.denominateur}`})`)
  const aReprendre = partsDesBiensAReprendre(r)
  if (aReprendre.length > 0) {
    return {
      titre: `Biens à usage mixte : rien n’est ajouté à la case CC tant qu’une part de ${r.annee} est refusée (onglet Immobilisations).`,
      details: [...details, ...aReprendre.map((p) => `${p.libelle} : ${p.raison}`)],
    }
  }
  return {
    titre: `Biens à usage mixte : ${euros(reintegrationDesBiensMixtesDeCC(r))} ajoutés à la case CC par le calcul — à ne pas ressaisir dans la case CC, qui ne porte que les autres réintégrations.`,
    details,
  }
}
