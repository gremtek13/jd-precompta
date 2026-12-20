import { describe, expect, it } from 'vitest'
import { PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES, type PartProfessionnelleEnBase, type ReintegrationsDesBiensMixtes } from './partProfessionnelleDesBiens'
import {
  MOTIF_DES_PARTS_PROFESSIONNELLES, motifDesPartsProfessionnellesSelon, partsDesBiensAReprendre, partsDesBiensAReprendreDuDossier,
  partsDesBiensDeLaRevue, partsDesBiensDesControlesSelon, partsProfessionnellesPourLesMoteursSelon, PARTS_DES_BIENS_DES_CONTROLES_ABSENTES,
  phrasesDesBiensMixtesDeCC,
} from './partProfessionnelleDesBiensDesMoteurs'
import type { LectureDesPartsProfessionnelles } from './partProfessionnelleDesBiensLecture'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'

// LES PARTS PROFESSIONNELLES DES BIENS PASSÉES AUX MOTEURS (MIXTE3) : les deux états du drapeau joués par leur fonction, la constante
// restant baissée ; ce qui retient la validation ; ce que la case CC dit, « à ne pas ressaisir ».

const part: PartProfessionnelleEnBase = {
  id: 'p1', dossier_id: 'd1', immobilisation_id: 'b1', annee: 2026, part_pro_numerateur: 2, part_pro_denominateur: 3,
  cree_par: null, cree_le: '2026-02-01T10:00:00Z', modifiee_le: '2026-02-01T10:00:00Z',
}
const lues: LectureDesPartsProfessionnelles = { dossierId: 'd1', etat: 'lues', parts: [part] }
const illisibles: LectureDesPartsProfessionnelles = { dossierId: 'd1', etat: 'illisibles', motif: 'lecture incomplète' }
const ordinateur = { id: 'b1', libelle: 'Ordinateur', valeur: 3000, date_acquisition: '2025-01-01', date_mise_en_service: null,
  duree_annees: 3, cumul_repris: null, cumul_repris_au: null }

describe('les parts passées aux moteurs, selon le drapeau', () => {
  it('baissé : l’absence, avant même le retour de la lecture et quoi qu’elle rende ; aucun motif', () => {
    for (const lu of [null, lues, illisibles]) {
      expect(partsProfessionnellesPourLesMoteursSelon(lu, 'd1', false)).toBe(PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)
      expect(motifDesPartsProfessionnellesSelon(lu, false)).toBeNull()
    }
    expect(partsDesBiensDesControlesSelon(lues, false)).toBe(PARTS_DES_BIENS_DES_CONTROLES_ABSENTES)
  })

  it('levé : les lignes de CE dossier, sinon nul et le motif dit', () => {
    expect(partsProfessionnellesPourLesMoteursSelon(lues, 'd1', true)).toEqual({ etat: 'lues', parts: [part] })
    expect(partsProfessionnellesPourLesMoteursSelon(lues, 'd2', true)).toBeNull()
    expect(partsProfessionnellesPourLesMoteursSelon(null, 'd1', true)).toBeNull()
    expect(partsProfessionnellesPourLesMoteursSelon(illisibles, 'd1', true)).toBeNull()
    expect(motifDesPartsProfessionnellesSelon(illisibles, true)).toBe(`${MOTIF_DES_PARTS_PROFESSIONNELLES} (lecture incomplète)`)
    const c = partsDesBiensDesControlesSelon(illisibles, true)
    expect(c.etat).toBe('illisibles')
    expect(partsDesBiensDeLaRevue(c)).toBeNull()
    expect(partsDesBiensDeLaRevue(partsDesBiensDesControlesSelon(lues, true))).toEqual({ etat: 'lues', parts: [part] })
  })
})

describe('ce qui retient la validation, et ce que dit la case CC', () => {
  const calculee: ReintegrationsDesBiensMixtes = {
    annee: 2026, centimes: 33333, refus: [],
    biens: [{ immobilisationId: 'b1', libelle: 'Ordinateur', part: { numerateur: 2, denominateur: 3 }, dotation: 100000, deductible: 66667, partPersonnelle: 33333 }],
  }
  it('calculée : rien à reprendre, le montant ajouté dit « à ne pas ressaisir »', () => {
    expect(partsDesBiensAReprendre(calculee)).toEqual([])
    const p = phrasesDesBiensMixtesDeCC(calculee)
    expect(p?.titre).toMatch(/333,33\s€ ajoutés à la case CC par le calcul — à ne pas ressaisir/)
    expect(p?.details[0]).toMatch(/Ordinateur : 333,33\s€ de part personnelle d’une dotation de 1\s000,00\s€ \(part professionnelle 2 \/ 3\)/)
    expect(phrasesDesBiensMixtesDeCC(undefined)).toBeNull()
  })

  it('un refus : la part à reprendre, rien n’est ajouté à CC', () => {
    const refusee = { ...calculee, refus: [{ immobilisationId: 'b9', libelle: 'Téléphone', refus: 'Le bien de cette part n’est plus au registre.' }] }
    expect(partsDesBiensAReprendre(refusee)).toEqual([{ annee: 2026, immobilisationId: 'b9', libelle: 'Téléphone', raison: 'Le bien de cette part n’est plus au registre.' }])
    expect(phrasesDesBiensMixtesDeCC(refusee)?.titre).toContain('rien n’est ajouté à la case CC')
  })

  it('sur le dossier : par le calcul de la 2035, nul sur des véhicules illisibles, aucun exercice validé', () => {
    const c = { etat: 'lues' as const, parts: [part, { ...part, id: 'p2', immobilisation_id: 'b-absent' }] }
    expect(partsDesBiensAReprendreDuDossier(c, [ordinateur], SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS, []))
      .toEqual([{ annee: 2026, immobilisationId: 'b-absent', libelle: '—', raison: 'Le bien de cette part n’est plus au registre.' }])
    expect(partsDesBiensAReprendreDuDossier(c, [ordinateur], SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS, [2026])).toEqual([])
    expect(partsDesBiensAReprendreDuDossier(c, [ordinateur], SORTIES_ABSENTES, null, [])).toBeNull()
    expect(partsDesBiensAReprendreDuDossier(PARTS_DES_BIENS_DES_CONTROLES_ABSENTES, [ordinateur], SORTIES_ABSENTES, null, [])).toEqual([])
  })
})
