import { anneeDe, formatDate, formatMoney } from './format'
import {
  partageDeLaDotation, REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES, type PartageDeLaDotation, type PartProfessionnelleEnBase,
} from './partProfessionnelleDesBiens'
import { refusDeLaFraction, type FractionProfessionnelle } from './plafondDuVehicule'
import { ENTIER_POSITIF, lireLaSaisie, type ReglesDeSaisie } from './saisieDecimale'
import { dotationDeLExerciceAvecSortie } from './sortieDImmobilisation'
import { exerciceQuiFige } from './validationExercice'
import type { BienDuRegistre, VehiculeAuReelEnBase } from './vehiculesAuReelVue'

// LA SECTION « PART PROFESSIONNELLE DES BIENS À USAGE MIXTE », SOUS LE REGISTRE (conception 71, § 7 ; MIXTE3) : la règle et les mots,
// sans la base. Une part par bien et par année, une fraction EXACTE (R1) — un pourcentage à quatre décimales au plus, ou un
// numérateur et un dénominateur entiers —, ce qu'elle change à CC dit AVANT le clic en euros (R2 : la dotation que CH porte, partagée
// par `partageDeLaDotation`), les refus de la garde `garder_parts_professionnelles_des_biens` redits avant le clic, mot pour mot
// (`REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES`, confrontés à la préparée 65 par partProfessionnelleDesBiensVue.test.ts).

// ── Les réponses du cabinet aux questions MIXTE2 (conception 71, § 8 ; toutes tranchées (A) par le cabinet le 21/12/2026, MIXTE2-Q4
// pour plus tard), chacune à UN endroit ───────────────────────────────────────────────────────────────────────────────────────
// Q1 et Q5 se tiennent ici ; une autre réponse se changerait en une ligne. Q2 et Q3 (la sortie d'un bien mixte) vivent dans
// `sortieDUnBienAvecSesParts` (lib/sortieDImmobilisation.ts, R6), Q4 (la situation et l'estimation) n'a rien à écrire (R7 : un lot
// commun plus tard, qui y portera les réintégrations de CC des véhicules et des biens mixtes ensemble).
export const CHOIX_DU_CABINET_SUR_LES_PARTS = {
  // MIXTE2-Q1 (A), tranchée par le cabinet le 21/12/2026 : un bien suivi aux frais réels comme véhicule UNE année ne porte de part
  // ici AUCUNE année — la base le refuse aussi bien par bien (la garde, sous le verrou du bien), et la 2035 de même. (B), écartée,
  // aurait été `par_annee` : la seule année du véhicule exclue (la base et la 2035 changeaient avec).
  exclusionDuVehicule: 'par_bien' as 'par_bien' | 'par_annee',
  // MIXTE2-Q5 (A), tranchée par le cabinet le 21/12/2026 : une année toute professionnelle (n = d) se dit, pour clore une suite
  // d'années mixtes. (B), écartée : `false`, refusée à l'écran (l'absence de ligne suffisait).
  anneeToutepro: true as boolean,
} as const

/** Un pourcentage de la part : quatre décimales au plus (100 × 10⁴ = 1 000 000, la borne du dénominateur, R1). */
export const REGLES_DU_POURCENTAGE_DE_LA_PART: ReglesDeSaisie = { decimales: 4, negatif: false, unite: '%' }
/** Un terme de la fraction : un entier. */
export const REGLES_D_UN_TERME_DE_LA_FRACTION: ReglesDeSaisie = ENTIER_POSITIF

/** Les champs du formulaire, tels que l'écran les tient (des textes ; vides : non dits). */
export interface SaisieDeLaPart {
  forme: 'pourcentage' | 'fraction'
  pourcentage: string
  numerateur: string
  denominateur: string
}

export const SAISIE_VIERGE: SaisieDeLaPart = { forme: 'pourcentage', pourcentage: '', numerateur: '', denominateur: '' }

export type LectureDeLaFraction =
  | { etat: 'vide' }
  | { etat: 'refusee'; raison: string }
  | { etat: 'lue'; fraction: FractionProfessionnelle }

/** La fraction EXACTE de la saisie : un pourcentage se lit en décimal exact (« 66,67 » : 6 667 / 10 000), jamais en flottant. */
export function fractionDeLaSaisie(s: SaisieDeLaPart): LectureDeLaFraction {
  let fraction: FractionProfessionnelle
  if (s.forme === 'pourcentage') {
    const lu = lireLaSaisie(s.pourcentage, REGLES_DU_POURCENTAGE_DE_LA_PART)
    if (lu.etat === 'vide') return { etat: 'vide' }
    if (lu.etat === 'refusee') return { etat: 'refusee', raison: `Part professionnelle : ${lu.raison}` }
    const [entiers, decimales = ''] = lu.forme.split('.')
    let numerateur = Number(`${entiers}${decimales}`)
    let denominateur = 100 * 10 ** decimales.length
    // Les zéros de fin ne disent rien : « 50,00 % » est 50 / 100.
    while (denominateur > 100 && numerateur % 10 === 0) { numerateur /= 10; denominateur /= 10 }
    fraction = { numerateur, denominateur }
  } else {
    const n = lireLaSaisie(s.numerateur, REGLES_D_UN_TERME_DE_LA_FRACTION)
    const d = lireLaSaisie(s.denominateur, REGLES_D_UN_TERME_DE_LA_FRACTION)
    if (n.etat === 'vide' && d.etat === 'vide') return { etat: 'vide' }
    if (n.etat === 'refusee') return { etat: 'refusee', raison: `Usage professionnel : ${n.raison}` }
    if (d.etat === 'refusee') return { etat: 'refusee', raison: `Usage total : ${d.raison}` }
    if (n.etat === 'vide' || d.etat === 'vide') return { etat: 'refusee', raison: 'La fraction se dit en deux termes : l’usage professionnel et l’usage total.' }
    fraction = { numerateur: n.valeur, denominateur: d.valeur }
  }
  const refus = refusDeLaFraction(fraction)
  return refus === null ? { etat: 'lue', fraction } : { etat: 'refusee', raison: refus }
}

/** La saisie d'une ligne gardée : un pourcentage entier si elle est sur 100, sinon la fraction telle quelle. */
export function saisieDeLaPart(p: Pick<PartProfessionnelleEnBase, 'part_pro_numerateur' | 'part_pro_denominateur'>): SaisieDeLaPart {
  return p.part_pro_denominateur === 100
    ? { ...SAISIE_VIERGE, pourcentage: String(p.part_pro_numerateur) }
    : { forme: 'fraction', pourcentage: '', numerateur: String(p.part_pro_numerateur), denominateur: String(p.part_pro_denominateur) }
}

/** Ce que le formulaire propose pour un bien sans part de l'année : la part de l'année d'avant, PROPOSÉE (elle ne part qu'au clic),
 *  sinon rien. */
export function saisieProposee(parts: readonly PartProfessionnelleEnBase[], immobilisationId: string, annee: number): SaisieDeLaPart {
  const avant = parts.find((p) => p.immobilisation_id === immobilisationId && p.annee === annee - 1)
  return avant ? saisieDeLaPart(avant) : SAISIE_VIERGE
}

export const partDite = (f: FractionProfessionnelle) => (f.denominateur === 100 ? `${f.numerateur} %` : `${f.numerateur} / ${f.denominateur}`)

const sansFige = (gabarit: string, fige: string) => gabarit.replace('%', fige)

/** Le gel de l'année (R5), redit avant le clic aux mots de la garde, selon le geste ; nul sur une année ouverte. */
export function gesteRetenuDeLAnnee(annee: number, anneesValidees: readonly number[], geste: 'poser' | 'changer' | 'retirer'): string | null {
  const fige = exerciceQuiFige(annee, anneesValidees)
  if (fige === null) return null
  const g = REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES
  return sansFige(geste === 'poser' ? g.poseeFigee : geste === 'changer' ? g.changeeFigee : g.retireeFigee, fige)
}

/** Un bien que les véhicules aux frais réels suivent (R4, MIXTE2-Q1) : selon le choix du cabinet, une année quelconque ou celle-ci. */
export function suiviCommeVehicule(
  immobilisationId: string, annee: number, vehiculesAuReel: readonly Pick<VehiculeAuReelEnBase, 'immobilisation_id' | 'annee'>[],
): boolean {
  return vehiculesAuReel.some((v) => v.immobilisation_id === immobilisationId
    && (CHOIX_DU_CABINET_SUR_LES_PARTS.exclusionDuVehicule === 'par_bien' || v.annee === annee))
}

/** Ce qui retient tout geste sur ce bien pour l'année, sinon nul : le véhicule (R4), l'année d'avant l'acquisition, la sortie. */
export function refusDuBien(
  bien: BienDuRegistre, annee: number, dateDeSortie: string | null,
  vehiculesAuReel: readonly Pick<VehiculeAuReelEnBase, 'immobilisation_id' | 'annee'>[],
): string | null {
  const g = REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES
  if (suiviCommeVehicule(bien.id, annee, vehiculesAuReel)) return `${g.bienAuReel} Voir la carte Véhicules de l’onglet Informations.`
  if (annee < anneeDe(bien.date_acquisition)) return g.avantLAcquisition
  // R5, MIXTE3-Q2 (A) : une année qui suit l'année de la sortie n'a pas de dotation ; la base la refuse, aux mêmes mots (la date au
  // format de `to_char(…, 'DD/MM/YYYY')`, celui de `formatDate`). L'année même de la sortie garde sa part.
  if (dateDeSortie !== null && annee > anneeDe(dateDeSortie)) return g.apresLaSortie.replace('%', formatDate(dateDeSortie))
  return null
}

/** La dotation de l'année que CH porte pour ce bien, au centime (la même fonction que la 2035). */
export function dotationDeLAnneeEnCentimes(bien: BienDuRegistre, annee: number, dateDeSortie: string | null): number {
  return Math.round(dotationDeLExerciceAvecSortie(bien, annee, dateDeSortie) * 100)
}

/** Ce que la part change à CC, dit avant le clic (CH inchangée, R3). */
export function phraseDeCC(annee: number, p: PartageDeLaDotation): string {
  const euros = (c: number) => formatMoney(c / 100)
  if (p.dotation === 0) return `Aucune dotation de ${annee} pour ce bien : rien ne s’ajoute à la case CC.`
  if (p.partPersonnelle === 0) return `La dotation de ${annee}, ${euros(p.dotation)}, reste entière en CH et entièrement déduite : rien ne s’ajoute à la case CC.`
  return `La dotation de ${annee}, ${euros(p.dotation)}, reste entière en CH ; ${euros(p.deductible)} restent déduits et `
    + `${euros(p.partPersonnelle)} s’ajoutent à la case CC (« Divers à réintégrer »).`
}

export interface ContexteDeLaPart {
  dossierId: string
  annee: number
  anneesValidees: readonly number[]
  bien: BienDuRegistre
  dateDeSortie: string | null
  vehiculesAuReel: readonly Pick<VehiculeAuReelEnBase, 'immobilisation_id' | 'annee'>[]
  /** Les parts du dossier, lues en entier. */
  parts: readonly PartProfessionnelleEnBase[]
  /** La ligne que la saisie remplace, ou nulle (une pose). */
  remplace: PartProfessionnelleEnBase | null
}

export type JugementDeLaPart =
  | { ok: false; vide: boolean; refus: string }
  | {
    ok: true; fraction: FractionProfessionnelle; partage: PartageDeLaDotation; phrase: string
    ligne: { dossier_id: string; immobilisation_id: string; annee: number; part_pro_numerateur: number; part_pro_denominateur: number }
  }

/** La saisie telle qu'elle partirait, jugée par la règle de la garde avant le clic. */
export function jugerLaPart(s: SaisieDeLaPart, c: ContexteDeLaPart): JugementDeLaPart {
  const gel = gesteRetenuDeLAnnee(c.annee, c.anneesValidees, c.remplace === null ? 'poser' : 'changer')
  if (gel !== null) return { ok: false, vide: false, refus: gel }
  const duBien = refusDuBien(c.bien, c.annee, c.dateDeSortie, c.vehiculesAuReel)
  if (duBien !== null) return { ok: false, vide: false, refus: duBien }
  const lue = fractionDeLaSaisie(s)
  if (lue.etat === 'vide') return { ok: false, vide: true, refus: 'Saisissez la part professionnelle de l’année : un pourcentage, ou l’usage professionnel sur l’usage total.' }
  if (lue.etat === 'refusee') return { ok: false, vide: false, refus: lue.raison }
  const f = lue.fraction
  if (!CHOIX_DU_CABINET_SUR_LES_PARTS.anneeToutepro && f.numerateur === f.denominateur) {
    return { ok: false, vide: false, refus: 'Une année toute professionnelle ne se dit pas : sans part, l’année l’est déjà.' }
  }
  // `parts_professionnelles_des_biens_un_bien_par_annee` : une part par bien et par année.
  if (c.parts.some((p) => p.immobilisation_id === c.bien.id && p.annee === c.annee && p.id !== c.remplace?.id)) {
    return { ok: false, vide: false, refus: `Une part est déjà dite pour ce bien en ${c.annee} : modifiez-la.` }
  }
  const partage = partageDeLaDotation(dotationDeLAnneeEnCentimes(c.bien, c.annee, c.dateDeSortie), f)
  if ('refus' in partage) return { ok: false, vide: false, refus: partage.refus }
  return {
    ok: true, fraction: f, partage, phrase: phraseDeCC(c.annee, partage),
    ligne: { dossier_id: c.dossierId, immobilisation_id: c.bien.id, annee: c.annee, part_pro_numerateur: f.numerateur, part_pro_denominateur: f.denominateur },
  }
}

export function confirmationDeLaPose(bien: BienDuRegistre, j: Extract<JugementDeLaPart, { ok: true }>, remplace: boolean): string {
  return `${remplace ? 'Modifier' : 'Dire'} la part professionnelle de ${bien.libelle} en ${j.ligne.annee} : ${partDite(j.fraction)} ? ${j.phrase}`
}

export function confirmationDuRetrait(bien: BienDuRegistre | null, p: PartProfessionnelleEnBase): string {
  return `Retirer la part professionnelle de ${bien?.libelle ?? 'ce bien'} en ${p.annee} (${partDite({ numerateur: p.part_pro_numerateur, denominateur: p.part_pro_denominateur })}) ? `
    + 'L’année redevient toute professionnelle : la dotation entière est déduite, rien ne s’ajoute plus à la case CC.'
}
