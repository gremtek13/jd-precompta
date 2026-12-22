import type { BienAmortissable } from './amortissements'
import { partsSelonLaFraction, refusDeLaFraction, type FractionProfessionnelle } from './plafondDuVehicule'
import {
  dateDeSortieDuBien, dotationDeLExerciceAvecSortie, type PartDUneAnneeDUnBien, type SortiesDuRegistre,
} from './sortieDImmobilisation'
import type { VehiculesAuReel } from './vehiculesAuReelDeLa2035'

// LA PART PROFESSIONNELLE D'UN BIEN DU REGISTRE À USAGE MIXTE, ANNÉE PAR ANNÉE (conception 71 ; MIXTE-Q1 (A), tranchée le
// 19/12/2026). Un ordinateur, un téléphone, un mobilier gardés au domicile et inscrits au registre (BOI-BNC-BASE-10-20, § 110 et
// § 120 : des éléments non affectés par nature, que le praticien peut inscrire) ne servent qu'en partie à la profession : seule la
// part professionnelle d'une dépense mixte se déduit (BOI-BNC-BASE-40-10, § 240), et la quote-part personnelle d'une charge déduite
// se réintègre en CC (2035-B, ligne 36, « Divers à réintégrer », renvoi 17 de la notice 2035-NOT-SD 2026), détaillée dans une note
// annexe. La règle (conception 71, § 2) :
//   - R1 : une fraction EXACTE par bien et par année (0 < n ≤ d ≤ 1 000 000, `refusDeLaFraction`), une année sans ligne toute
//     professionnelle ;
//   - R2 : la dotation de l'année telle que la case CH la porte (`dotationDeLExerciceAvecSortie`, la différence de deux cumuls
//     arrondis) se partage en `déductible = dotation × n / d` au centime le plus proche, la moitié exacte vers le bas, et la part
//     personnelle, le reste — `partsSelonLaFraction`, la règle du véhicule (conception 65, H3) ;
//   - R3 : la part personnelle va en CC SEULEMENT : CH garde la dotation entière, le FEC et les écritures aussi (rien ne s'écrit,
//     comme le véhicule) ;
//   - R4 : un bien que `vehicules_au_reel` suit ne porte pas de part ici (la base refuse des deux côtés ; la 2035 le refuse aussi) ;
//   - R5 : une année qui suit l'année de la sortie du bien n'a pas de dotation, et sa part ne se dit pas (MIXTE3-Q2 (A), tranchée le
//     21/12/2026 : la base refuse des deux côtés, la part et la sortie, sous le même verrou du bien ; la 2035 n'en tirerait rien).
//
// Un module PUR : ni la base, ni le réseau, ni l'horloge. La 2035 le reçoit en DERNIER paramètre OBLIGATOIRE de sa forme à
// dix-neuf paramètres (`calculerDeclaration2035`) : les parts LUES EN ENTIER, ou leur absence, qui se DIT
// (`PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES`, l'état du drapeau baissé : la 2035 d'hier, au centime et à la clé près). Une
// lecture partielle ne se passe pas : l'appelant n'appelle pas.

/**
 * Levé avec la migration `part_professionnelle_des_biens` (la préparée 65, supabase/preparees/…_part_professionnelle_des_biens.sql,
 * préparée le 20/12/2026, pas appliquée) et le lot qui branche l'écran, la lecture et les appelants (conception 71, § 7) : la
 * table au plan de sauvegarde (son bloc dans supabase/essais/restauration.sql) et la 2035 qui reçoit les parts lues. Baissé, rien
 * ne les lit (les lire avant la migration ferait échouer toute sauvegarde) et la 2035 ne reçoit que leur absence. Il ne se lève
 * pas tant qu'un appelant de l'application passe l'absence (partProfessionnelleDesBiensAppelants.test.ts).
 */
export const PART_PROFESSIONNELLE_DES_BIENS_PREVUE = false

/** La table de la migration : au plan de sauvegarde le drapeau levé seulement. */
export const TABLES_DES_PARTS_PROFESSIONNELLES = ['parts_professionnelles_des_biens'] as const

/** Les refus de la garde `garder_parts_professionnelles_des_biens` et des deux gardes inverses (23514), mot pour mot ; `%` y tient la
 *  place de l'exercice figé (`exercice_fige`), de la date de la sortie (`apresLaSortie`, JJ/MM/AAAA) ou de la première année en
 *  cause (`sortieAvantUnePart`). partProfessionnelleDesBiens.test.ts confronte chaque mot à la préparée. */
export const REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES = {
  retireeFigee: '% : la part professionnelle de ce bien pour cette année ne se retire plus.',
  changeeFigee: '% : la part professionnelle de ce bien pour cette année ne change plus.',
  changementDeBien: "Une part ne change ni de dossier ni de bien : retirez-la, puis saisissez celle de l'autre bien.",
  poseeFigee: "% : la part professionnelle d'un bien ne s'y pose plus.",
  bienDAilleurs: "Ce bien n'est pas au registre de ce dossier.",
  avantLAcquisition: "L'année précède l'acquisition du bien.",
  bienAuReel: 'Ce bien est suivi aux frais réels comme véhicule, où sa part professionnelle se dit année par année : elle ne se dit pas ici.',
  /** MIXTE3-Q2 (A) : une année qui suit l'année de la sortie du bien, refusée par la garde des parts. */
  apresLaSortie: "Le bien est sorti du registre le % : une année qui suit sa sortie n'a aucune dotation, sa part ne se dit pas.",
  vehiculeAvecUnePart: 'Ce bien porte sa part professionnelle au registre, année par année : retirez-la avant de le suivre aux frais réels comme véhicule.',
  /** MIXTE3-Q2 (A), l'autre côté : la garde inverse sur `sorties_d_immobilisations`, une sortie datée d'une année qui précède une part. */
  sortieAvantUnePart: "Ce bien porte une part professionnelle en %, une année qui suit cette sortie : retirez les parts des années d'après la sortie avant de l'enregistrer.",
} as const

/** Les contraintes de ligne de la table, que l'écran nommera avant le clic (chacune éprouvée par l'essai sous son nom). */
export const CONTRAINTES_DES_PARTS_PROFESSIONNELLES = [
  'parts_professionnelles_des_biens_annee', 'parts_professionnelles_des_biens_part_pro',
  'parts_professionnelles_des_biens_un_bien_par_annee',
] as const

/** Une ligne de `parts_professionnelles_des_biens`, telle que la base la rend. */
export interface PartProfessionnelleEnBase extends PartDUneAnneeDUnBien {
  id: string
  dossier_id: string
  cree_par: string | null
  cree_le: string
  modifiee_le: string
}

/** Les parts du dossier, lues en entier, ou leur absence (le drapeau baissé). La forme que la sortie lit aussi
 *  (`PartsDesAnneesDesBiens`, lib/sortieDImmobilisation.ts), sans import en retour. */
export type PartsProfessionnellesDesBiens =
  | { etat: 'absentes' }
  | { etat: 'lues'; parts: readonly PartProfessionnelleEnBase[] }

export const PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES: PartsProfessionnellesDesBiens = Object.freeze({ etat: 'absentes' as const })

/** La dotation d'une année, partagée (R2), en centimes. */
export interface PartageDeLaDotation {
  /** La dotation de l'année, telle que CH la porte. */
  dotation: number
  /** Ce qui reste déduit : la dotation à proportion de l'usage professionnel. */
  deductible: number
  /** La part personnelle : à réintégrer en CC. */
  partPersonnelle: number
}

/** R2 : la dotation d'une année, en centimes entiers et positifs ou nuls, partagée selon la part de l'année. */
export function partageDeLaDotation(dotationCentimes: number, part: FractionProfessionnelle): PartageDeLaDotation | { refus: string } {
  if (!Number.isSafeInteger(dotationCentimes) || dotationCentimes < 0) {
    return { refus: 'La dotation n’est pas un nombre entier et positif de centimes.' }
  }
  const parts = partsSelonLaFraction(dotationCentimes, part)
  if ('refus' in parts) return parts
  return { dotation: dotationCentimes, deductible: parts.deductible, partPersonnelle: parts.partPersonnelle }
}

/** Ce qu'un bien réintègre pour l'année. */
export interface ReintegrationDUnBienMixte extends PartageDeLaDotation {
  immobilisationId: string
  libelle: string
  part: FractionProfessionnelle
}

/** Ce que la 2035 d'un exercice tire des parts de ses biens. `centimes` ne va en CC que si rien n'est refusé : un report partiel
 *  serait plausible et faux (la règle des véhicules et des plus-values, `valeursDesCases`). */
export interface ReintegrationsDesBiensMixtes {
  annee: number
  biens: ReintegrationDUnBienMixte[]
  centimes: number
  refus: { immobilisationId: string; libelle: string; refus: string }[]
}

export const MOTS_DES_PARTS_PROFESSIONNELLES = {
  bienAbsent: 'Le bien de cette part n’est plus au registre.',
  deuxPartsPourUneAnnee: 'Ce bien porte deux parts professionnelles pour la même année : relire le registre avant de déclarer.',
} as const

const centimesDeLaBase = (euros: number) => Math.round(euros * 100)

/** Les parts de l'exercice, partagées (R2), le détail bien par bien pour la note annexe. `vehiculesAuReel` : un bien qu'une ligne
 *  aux frais réels suit, une année quelconque, se refuse (R4) — la base le refuse déjà des deux côtés ; les deux lectures arrivent
 *  ensemble, la 2035 ne compte pas deux fois. */
export function reintegrationsDesBiensMixtesPourLa2035(
  annee: number,
  parts: readonly PartProfessionnelleEnBase[],
  immobilisations: readonly (BienAmortissable & { id: string; libelle: string })[],
  sorties: SortiesDuRegistre,
  vehiculesAuReel: VehiculesAuReel,
): ReintegrationsDesBiensMixtes {
  const resultat: ReintegrationsDesBiensMixtes = { annee, biens: [], centimes: 0, refus: [] }
  const delAnnee = parts.filter((p) => p.annee === annee)
  for (const p of delAnnee) {
    const bien = immobilisations.find((i) => i.id === p.immobilisation_id) ?? null
    const libelle = bien?.libelle ?? '—'
    const refuser = (refus: string) => { resultat.refus.push({ immobilisationId: p.immobilisation_id, libelle, refus }) }
    if (!bien) { refuser(MOTS_DES_PARTS_PROFESSIONNELLES.bienAbsent); continue }
    if (delAnnee.filter((q) => q.immobilisation_id === p.immobilisation_id).length > 1) {
      if (!resultat.refus.some((r) => r.immobilisationId === p.immobilisation_id)) refuser(MOTS_DES_PARTS_PROFESSIONNELLES.deuxPartsPourUneAnnee)
      continue
    }
    if (vehiculesAuReel.etat === 'lus' && vehiculesAuReel.vehicules.some((v) => v.immobilisation_id === bien.id)) {
      refuser(REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES.bienAuReel)
      continue
    }
    const part = { numerateur: p.part_pro_numerateur, denominateur: p.part_pro_denominateur }
    const refusDeLaPart = refusDeLaFraction(part)
    if (refusDeLaPart) { refuser(refusDeLaPart); continue }
    // La dotation que CH porte pour ce bien, au centime (lib/declaration2035.ts : la même fonction, la même date de sortie).
    const dotation = centimesDeLaBase(dotationDeLExerciceAvecSortie(bien, annee, dateDeSortieDuBien(sorties, bien.id)))
    const partage = partageDeLaDotation(dotation, part)
    if ('refus' in partage) { refuser(partage.refus); continue }
    resultat.biens.push({ immobilisationId: bien.id, libelle, part, ...partage })
    resultat.centimes += partage.partPersonnelle
  }
  return resultat
}

/** Ce que CC reçoit des biens mixtes, en centimes : rien dès un refus (CC se tait plutôt que de reporter une part). */
export function reintegrationDesBiensMixtesDeCC(r: ReintegrationsDesBiensMixtes | undefined): number {
  if (!r || r.refus.length > 0) return 0
  return r.centimes
}
