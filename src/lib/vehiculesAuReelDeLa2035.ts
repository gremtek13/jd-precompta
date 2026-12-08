import { dotationDeLExerciceAvecSortie, dateDeSortieDuBien, type SortiesDuRegistre } from './sortieDImmobilisation'
import type { BienAmortissable } from './amortissements'
import {
  moisDeDisposition, partDuLoyerDeLAnnee, partsDeLaDotation, partsDuLoyer, plafondDuVehicule,
} from './plafondDuVehicule'
import { REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL } from './vehiculesAuReelEnBase'
// La forme d'une ligne, celle que la lecture de l'écran rend (VEH2) : une seule définition.
import type { VehiculeAuReelEnBase } from './vehiculesAuReelVue'
import type { VehiculeDossier } from './types'

// LE VÉHICULE AUX FRAIS RÉELS DANS LA 2035 (conception 65, § 5 et § 8, point 2). Ce que la case CC (2035-B, ligne 36, « Divers à
// réintégrer », renvoi 17 de la notice 2035-NOT-SD 2026) reçoit des véhicules de l'année tenus dans `vehicules_au_reel` (la
// préparée 28) :
//   - d'un bien du registre : la fraction de la dotation au-delà du plafond de l'art. 39, 4 du CGI, puis la part personnelle de la
//     fraction admise (H2 : le plafond d'abord) — `partsDeLaDotation`, les arrondis sur le CUMUL (H3) ; CH garde la dotation ENTIÈRE
//     (§ 5), et le calcul la retrouve au centime, sinon il refuse ;
//   - d'un véhicule loué : la part ANNUELLE non déductible du loyer que le bailleur communique (VEHPLAF-Q5 (A)), au prorata des
//     mois de disposition, un mois commencé comptant pour un mois (BOI-BNC-BASE-40-60-40-20, § 210) ; nulle en base, « à saisir ».
//     Sous un usage en partie personnel, s'y ajoute la part personnelle des loyers de l'année que la ligne tient
//     (`loyers_de_l_annee`, VEHLOC-Q1 (B) et VEH2035-Q1 (A), la préparée 28 amendée le 07/12/2026), au montant que leurs pièces
//     retiennent en charge — TTC pour une voiture particulière, hors taxe quand le dossier déduit leur TVA (VEHLOC2-Q1 (B),
//     `montantDesLoyers`, que le calcul ne convertit pas) —, la part non déductible ôtée d'abord ; non dits, « à saisir », et rien
//     n'est reporté (VEH2035-Q2 (A)). La part personnelle des frais réels (carburant,
//     entretien) reste à la part non déductible de chaque pièce (VEHPLAF-Q3 (A), PARTND), jamais ici.
//
// Un module PUR : ni la base, ni le réseau, ni l'horloge. La 2035 le reçoit en DERNIER paramètre OBLIGATOIRE
// (`calculerDeclaration2035`) : les véhicules LUS EN ENTIER, ou leur absence, qui se DIT (`VEHICULES_AU_REEL_ABSENTS`, l'état du
// drapeau baissé `VEHICULES_AU_REEL_PREVUS` : la 2035 d'hier, au centime et à la clé près). Une lecture partielle ne se passe pas :
// l'appelant n'appelle pas.

export type VehiculesAuReel =
  | { etat: 'absents' }
  | { etat: 'lus'; vehicules: readonly VehiculeAuReelEnBase[] }

export const VEHICULES_AU_REEL_ABSENTS: VehiculesAuReel = Object.freeze({ etat: 'absents' as const })

/** Ce qu'un véhicule de l'année réintègre, en centimes. */
export interface ReintegrationDUnVehicule {
  vehiculeId: string
  libelle: string
  sorte: 'bien' | 'location'
  /** La fraction de la dotation de l'année au-delà du plafond (art. 39, 4, 1°). */
  dotationHorsPlafond: number
  /** La part personnelle de la fraction admise de la dotation. */
  dotationPartPersonnelle: number
  /** La part non déductible du loyer de l'année (art. 39, 4, 2°), au prorata des mois de disposition. */
  loyerNonDeductible: number
  /** La part personnelle des loyers de l'année (VEHLOC-Q1 (B)) : sur les loyers au montant retenu en charge (VEHLOC2-Q1 (B)),
   *  moins la part non déductible. */
  loyerPartPersonnelle: number
  total: number
}

/** Ce que la 2035 d'un exercice tire de ses véhicules aux frais réels. `centimes` ne va en CC que si rien n'est refusé ni à
 *  saisir : un report partiel serait plausible et faux (la règle des plus-values, `valeursDesCases`). */
export interface ReintegrationsDesVehicules {
  annee: number
  vehicules: ReintegrationDUnVehicule[]
  centimes: number
  refus: { vehiculeId: string; libelle: string; refus: string }[]
  aSaisir: { vehiculeId: string; libelle: string; quoi: 'loyer_non_deductible' | 'loyers_de_l_annee' }[]
}

export const MOTS_DES_VEHICULES_AU_REEL = {
  bienAbsent: 'Le bien de ce véhicule n’est plus au registre.',
  dotationNonRetrouvee: 'Le partage de la dotation ne retrouve pas celle de la case CH : relire le registre avant de déclarer.',
  locationSansDebut: 'La location n’a pas de date de début.',
} as const

const centimesDeLaBase = (euros: number) => Math.round(euros * 100)

/** Les véhicules au réel de l'exercice, partagés. `vehiculesDuBareme` : le cadre 7 du dossier — l'année qu'il tient au barème
 *  (une ligne qui porte des kilomètres, la règle de `amortissementsSousLeBareme`) n'a aucun véhicule au réel, et le refus inverse
 *  n'est pas encore une garde de la base (conception 65, § 8, point 1) : la 2035 le dit. */
export function reintegrationsDesVehiculesPourLa2035(
  annee: number,
  vehicules: readonly VehiculeAuReelEnBase[],
  immobilisations: readonly (BienAmortissable & { id: string; libelle: string })[],
  vehiculesDuBareme: readonly Pick<VehiculeDossier, 'annee' | 'km_professionnel'>[],
  sorties: SortiesDuRegistre,
): ReintegrationsDesVehicules {
  const resultat: ReintegrationsDesVehicules = { annee, vehicules: [], centimes: 0, refus: [], aSaisir: [] }
  const auBareme = vehiculesDuBareme.some((v) => v.annee === annee && v.km_professionnel > 0)
  for (const v of vehicules) {
    if (v.annee !== annee) continue
    const bien = v.immobilisation_id === null ? null : immobilisations.find((i) => i.id === v.immobilisation_id) ?? null
    const libelle = v.immobilisation_id === null ? v.libelle ?? '—' : bien?.libelle ?? '—'
    const refuser = (refus: string) => { resultat.refus.push({ vehiculeId: v.id, libelle, refus }) }
    if (auBareme) { refuser(REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL.anneeAuBareme); continue }
    const partPro = { numerateur: v.part_pro_numerateur, denominateur: v.part_pro_denominateur }

    if (v.immobilisation_id !== null) {
      if (!bien) { refuser(MOTS_DES_VEHICULES_AU_REEL.bienAbsent); continue }
      const plafond = plafondDuVehicule({
        genre: v.genre, norme: v.norme_co2, co2: v.co2, premiereMiseEnCirculation: v.premiere_mise_en_circulation,
        dateAcquisition: bien.date_acquisition,
      })
      if (plafond.sorte === 'refus') { refuser(plafond.raison); continue }
      const sortieLe = dateDeSortieDuBien(sorties, bien.id)
      const parts = partsDeLaDotation(bien, plafond.sorte === 'plafond' ? plafond.centimes : null, annee, partPro, sortieLe)
      if ('refus' in parts) { refuser(parts.refus); continue }
      // CH porte la dotation du moteur (`dotationDeLExerciceAvecSortie`) : le partage la retrouve au centime, sinon il se tait.
      if (parts.dotation !== centimesDeLaBase(dotationDeLExerciceAvecSortie(bien, annee, sortieLe))) {
        refuser(MOTS_DES_VEHICULES_AU_REEL.dotationNonRetrouvee)
        continue
      }
      const total = parts.horsPlafond + parts.partPersonnelle
      resultat.vehicules.push({
        vehiculeId: v.id, libelle, sorte: 'bien', dotationHorsPlafond: parts.horsPlafond,
        dotationPartPersonnelle: parts.partPersonnelle, loyerNonDeductible: 0, loyerPartPersonnelle: 0, total,
      })
      resultat.centimes += total
      continue
    }

    // Un véhicule loué.
    if (v.location_debut === null) { refuser(MOTS_DES_VEHICULES_AU_REEL.locationSansDebut); continue }
    const mois = moisDeDisposition(v.location_debut, v.location_fin, annee)
    if (typeof mois !== 'number') { refuser(mois.refus); continue }
    // Hors du plafond (un utilitaire, un taxi…), rien du loyer n'est non déductible au titre de l'art. 39, 4 (la contrainte
    // `vehicules_au_reel_loyer` le tient en base) ; une voiture particulière attend la part que le bailleur communique.
    let loyer = 0
    let complet = true
    if (v.genre === 'voiture_particuliere') {
      if (v.loyer_non_deductible === null) {
        resultat.aSaisir.push({ vehiculeId: v.id, libelle, quoi: 'loyer_non_deductible' })
        complet = false
      } else {
        const part = partDuLoyerDeLAnnee(centimesDeLaBase(v.loyer_non_deductible), mois)
        if (typeof part !== 'number') { refuser(part.refus); continue }
        loyer = part
      }
    }
    // La part personnelle des loyers (VEHLOC-Q1 (B) et VEH2035-Q1 (A), 07/12/2026) : tirée des loyers de l'année que la ligne
    // tient, au montant retenu en charge (VEHLOC2-Q1 (B)), la part non déductible ôtée d'abord (`partsDuLoyer`, H2 : le plafond d'abord) ; une dépense à usage mixte ne se déduit
    // que pour sa part professionnelle (BOI-BNC-BASE-40-10, § 240). Non dits, « à saisir ». Les pièces de loyer ne portent alors
    // pas de part : l'attention `loyers-de-vehicules-avec-une-part` le vérifie (lib/loyersDesVehiculesLoues.ts).
    let partPersonnelle = 0
    if (v.part_pro_numerateur !== v.part_pro_denominateur) {
      if (v.loyers_de_l_annee === null) {
        resultat.aSaisir.push({ vehiculeId: v.id, libelle, quoi: 'loyers_de_l_annee' })
        complet = false
      } else if (complet) {
        const parts = partsDuLoyer(centimesDeLaBase(v.loyers_de_l_annee), loyer, partPro)
        if ('refus' in parts) { refuser(parts.refus); continue }
        partPersonnelle = parts.partPersonnelle
      }
    }
    if (!complet) continue
    const total = loyer + partPersonnelle
    resultat.vehicules.push({
      vehiculeId: v.id, libelle, sorte: 'location', dotationHorsPlafond: 0, dotationPartPersonnelle: 0, loyerNonDeductible: loyer,
      loyerPartPersonnelle: partPersonnelle, total,
    })
    resultat.centimes += total
  }
  return resultat
}

/** Ce que CC reçoit des véhicules, en centimes : rien tant qu'un véhicule est refusé ou à saisir. */
export function reintegrationDeCC(r: ReintegrationsDesVehicules | undefined): number {
  return r && r.refus.length === 0 && r.aSaisir.length === 0 ? r.centimes : 0
}
