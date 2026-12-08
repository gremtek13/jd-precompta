import { describe, expect, it } from 'vitest'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import type { Immobilisation, VehiculeDossier } from './types'
import { reintegrationsDesVehiculesPourLa2035, VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'
import { REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL, VEHICULES_AU_REEL_PREVUS } from './vehiculesAuReelEnBase'
import type { LectureDesVehiculesAuReel } from './vehiculesAuReelLecture'
import {
  detailDesVehiculesAReprendre, motifDesVehiculesAuReel, motifDesVehiculesAuReelSelon, MOTIF_DES_VEHICULES_AU_REEL,
  phrasesDesVehiculesDeCC, VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS, vehiculesAReprendre, vehiculesAReprendreDuDossier,
  vehiculesAuReelDeLaRevue, vehiculesAuReelDesControles, vehiculesAuReelDesControlesSelon, vehiculesAuReelPourLesMoteurs,
  vehiculesAuReelPourLesMoteursSelon,
} from './vehiculesAuReelDesMoteurs'
import type { VehiculeAuReelEnBase } from './vehiculesAuReelVue'

// LES VÉHICULES AUX FRAIS RÉELS PASSÉS AUX ÉCRANS QUI CALCULENT LA 2035 (conception 65, § 8) : baissé, l'absence quoi que la
// lecture rende (l'application d'aujourd'hui) ; levé, les lignes lues en entier pour CE dossier, sinon rien — et le motif. Puis ce
// qui retient la validation et ce qui se dit sous CC, par le calcul même de la 2035.

const bien = (o: Partial<Immobilisation> = {}): Immobilisation => ({
  id: 'b1', dossier_id: 'd1', piece_id: null, nature_id: null, libelle: 'Berline', valeur: 26000, date_acquisition: '2024-01-01',
  date_mise_en_service: null, duree_annees: 5, created_at: '2024-01-02T10:00:00Z', ...o,
})
const auReel = (o: Partial<VehiculeAuReelEnBase> = {}): VehiculeAuReelEnBase => ({
  id: 'v1', dossier_id: 'd1', annee: 2024, immobilisation_id: 'b1', libelle: null, genre: 'voiture_particuliere', norme_co2: 'wltp',
  co2: 120, premiere_mise_en_circulation: '2023-11-15', part_pro_numerateur: 3, part_pro_denominateur: 4, loyer_non_deductible: null, loyers_de_l_annee: null,
  location_debut: null, location_fin: null, modifiee_le: '2024-01-02T10:00:00Z', ...o,
})
const location = (o: Partial<VehiculeAuReelEnBase> = {}): VehiculeAuReelEnBase => auReel({
  id: 'l1', immobilisation_id: null, libelle: 'LLD 308', part_pro_numerateur: 1, part_pro_denominateur: 1, loyer_non_deductible: null, loyers_de_l_annee: null,
  location_debut: '2024-06-01', location_fin: null, ...o,
})
const bareme = (o: Partial<VehiculeDossier> = {}): VehiculeDossier => ({
  id: 'k', dossier_id: 'd1', annee: 2024, modele: 'Clio', type: 'voiture', puissance_fiscale: 6, bareme: 'bnc',
  motorisation: 'thermique', carburant: 'diesel', km_professionnel: 4000, inscrit_immobilisations: false,
  amortissements_a_reintegrer: null, created_at: '2024-01-05T10:00:00Z', updated_at: '2024-01-05T10:00:00Z', ...o,
})
const lue = (...lignes: VehiculeAuReelEnBase[]): LectureDesVehiculesAuReel => ({
  dossierId: 'd1', etat: 'lus', lignes, sortiesDuRegistre: SORTIES_ABSENTES,
})
const illisible: LectureDesVehiculesAuReel = { dossierId: 'd1', etat: 'illisibles', motif: 'les véhicules : lecture incomplète' }

describe('le drapeau levé (08/12/2026) : les fonctions liées suivent la constante', () => {
  it('le drapeau de la préparée 28 est levé, et chaque fonction liée rend ce que sa forme « selon » rend levée', () => {
    expect(VEHICULES_AU_REEL_PREVUS).toBe(true)
    for (const l of [null, lue(auReel()), illisible, { dossierId: 'autre', etat: 'absents' } as const]) {
      expect(vehiculesAuReelPourLesMoteurs(l, 'd1')).toEqual(vehiculesAuReelPourLesMoteursSelon(l, 'd1', true))
      expect(motifDesVehiculesAuReel(l)).toBe(motifDesVehiculesAuReelSelon(l, true))
    }
    expect(vehiculesAuReelDesControles(lue(auReel()))).toEqual(vehiculesAuReelDesControlesSelon(lue(auReel()), true))
    expect(vehiculesAuReelDesControles(illisible)).toEqual(vehiculesAuReelDesControlesSelon(illisible, true))
  })
})

describe('baissé : l’application d’avant la levée, que rejouent les formes « selon »', () => {
  it('l’absence, la même constante, quoi que la lecture rende et avant son retour ; aucun motif', () => {
    for (const l of [null, lue(auReel()), illisible, { dossierId: 'autre', etat: 'absents' } as const]) {
      expect(vehiculesAuReelPourLesMoteursSelon(l, 'd1', false)).toBe(VEHICULES_AU_REEL_ABSENTS)
      expect(motifDesVehiculesAuReelSelon(l, false)).toBeNull()
    }
    expect(vehiculesAuReelDesControlesSelon(lue(auReel()), false)).toBe(VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS)
    expect(vehiculesAuReelDesControlesSelon(illisible, false)).toBe(VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS)
    expect(vehiculesAuReelDeLaRevue(VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS)).toBe(VEHICULES_AU_REEL_ABSENTS)
  })

  it('aucun véhicule à reprendre, aucune phrase sous CC : la 2035 n’en calcule aucun', () => {
    expect(vehiculesAReprendre(undefined)).toEqual([])
    expect(vehiculesAReprendreDuDossier(VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS, [bien()], [], [])).toEqual([])
    expect(phrasesDesVehiculesDeCC(undefined)).toBeNull()
  })
})

describe('levé : lus en entier pour ce dossier, sinon rien', () => {
  it('les lignes lues ; une autre lecture, nulle ; illisibles, nulles et dites', () => {
    expect(vehiculesAuReelPourLesMoteursSelon(lue(auReel()), 'd1', true)).toEqual({ etat: 'lus', vehicules: [auReel()] })
    expect(vehiculesAuReelPourLesMoteursSelon({ dossierId: 'd1', etat: 'absents' }, 'd1', true)).toBe(VEHICULES_AU_REEL_ABSENTS)
    expect(vehiculesAuReelPourLesMoteursSelon(null, 'd1', true)).toBeNull()
    expect(vehiculesAuReelPourLesMoteursSelon(lue(auReel()), 'd2', true)).toBeNull()
    expect(vehiculesAuReelPourLesMoteursSelon(illisible, 'd1', true)).toBeNull()
    expect(motifDesVehiculesAuReelSelon(illisible, true)).toBe(`${MOTIF_DES_VEHICULES_AU_REEL} (les véhicules : lecture incomplète)`)
    expect(motifDesVehiculesAuReelSelon(lue(auReel()), true)).toBeNull()
    expect(motifDesVehiculesAuReelSelon(illisible, false)).toBeNull()
  })

  it('la lecture de la Vue d’ensemble : lus avec leurs sorties, illisibles dits ; la revue n’a rien d’illisible', () => {
    expect(vehiculesAuReelDesControlesSelon(lue(auReel()), true)).toEqual({ etat: 'lus', vehicules: [auReel()], sorties: SORTIES_ABSENTES })
    const c = vehiculesAuReelDesControlesSelon(illisible, true)
    expect(c).toEqual({ etat: 'illisibles', motif: `${MOTIF_DES_VEHICULES_AU_REEL} (les véhicules : lecture incomplète)` })
    expect(vehiculesAuReelDeLaRevue(c)).toBeNull()
    expect(vehiculesAuReelDeLaRevue({ etat: 'lus', vehicules: [auReel()], sorties: SORTIES_ABSENTES })).toEqual({ etat: 'lus', vehicules: [auReel()] })
  })
})

describe('ce qui retient la validation : refusé ou à saisir, par le calcul de la 2035', () => {
  it('un véhicule calculé : rien à reprendre, et CC dit son montant, à ne pas ressaisir', () => {
    const r = reintegrationsDesVehiculesPourLa2035(2024, [auReel()], [bien()], [], SORTIES_ABSENTES)
    expect(vehiculesAReprendre(r)).toEqual([])
    const p = phrasesDesVehiculesDeCC(r)
    // 26 000 € plafonnés à 18 300 €, aux trois quarts : 1 540 € hors du plafond et 915 € personnels (vehiculesAuReelDeLa2035.test.ts).
    const espaces = (t: string | undefined) => t?.replace(/\s/g, ' ')
    expect(espaces(p?.titre)).toContain('2 455,00 € ajoutés à la case CC')
    expect(p?.titre).toContain('ne pas le ressaisir')
    expect(p?.details.map(espaces)).toEqual(['Berline : 1 540,00 € de dotation au-delà du plafond, 915,00 € de part personnelle de la dotation admise'])
  })

  it('une année au barème, une location sans sa part : à reprendre, nommés, et CC ne reçoit rien', () => {
    const r = reintegrationsDesVehiculesPourLa2035(2024, [auReel(), location()], [bien()], [bareme()], SORTIES_ABSENTES)
    const a = vehiculesAReprendre(r)
    expect(a.map((x) => [x.libelle, x.raison])).toEqual([
      ['Berline', REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL.anneeAuBareme],
      ['LLD 308', REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL.anneeAuBareme],
    ])
    const sansBareme = reintegrationsDesVehiculesPourLa2035(2024, [auReel(), location()], [bien()], [], SORTIES_ABSENTES)
    expect(vehiculesAReprendre(sansBareme)).toEqual([
      { annee: 2024, vehiculeId: 'l1', libelle: 'LLD 308', raison: expect.stringContaining('loyer, que le bailleur communique, est à saisir') },
    ])
    expect(detailDesVehiculesAReprendre(vehiculesAReprendre(sansBareme))).toMatch(/^LLD 308 \(2024\) : la part annuelle/)
    const p = phrasesDesVehiculesDeCC(sansBareme)
    expect(p?.titre).toContain('rien n’est ajouté à la case CC')
    expect(p?.details).toHaveLength(2)
  })

  it('la Vue d’ensemble : chaque exercice non validé, par le même calcul ; illisibles, nuls', () => {
    const c = { etat: 'lus' as const, vehicules: [location(), location({ id: 'l2', annee: 2025 })], sorties: SORTIES_ABSENTES }
    expect(vehiculesAReprendreDuDossier(c, [], [], [])?.map((v) => v.annee)).toEqual([2024, 2025])
    expect(vehiculesAReprendreDuDossier(c, [], [], [2024])?.map((v) => v.annee)).toEqual([2025])
    expect(vehiculesAReprendreDuDossier({ etat: 'illisibles', motif: 'x' }, [], [], [])).toBeNull()
  })
})
