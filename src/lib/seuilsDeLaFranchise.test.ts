import { describe, expect, it } from 'vitest'
import {
  detailDeLaFranchise, exerciceDeLaFranchise, jugerLaFranchise, nombreDeConstats, premierJourAuDela, SEUILS_DE_LA_FRANCHISE,
  type EntreesDeLaFranchise, type SourcesDeLaFranchise,
} from './seuilsDeLaFranchise'

// TVA-179 à TVA-182 (CGI, art. 293 B, version en vigueur depuis le 01/03/2025) : le dépassement des seuils de la franchise en base,
// constaté sur les recettes de l'onglet Estimation. Les recettes d'essai : des encaissements datés, en euros.

function sources(recettes: readonly [string, number][]): SourcesDeLaFranchise {
  return {
    etat: 'lues', dossierId: 'd1',
    chiffreDAffaires: (debut, fin) => Math.round(recettes.filter(([d]) => d >= debut && d <= fin).reduce((s, [, m]) => s + m, 0) * 100),
  }
}

function entrees(o: Partial<EntreesDeLaFranchise>): EntreesDeLaFranchise {
  return { statut: 'franchise', mode: 'tresorerie', aujourdHui: '2026-12-04', anneesValidees: [], sources: sources([]), ...o }
}

describe('les seuils de l’art. 293 B, I', () => {
  it('2025 et 2026 : 37 500 € et 41 250 € pour les services, 85 000 € et 93 500 € pour l’ensemble', () => {
    for (const annee of [2025, 2026]) {
      expect(SEUILS_DE_LA_FRANCHISE[annee]).toEqual({ services: { base: 37_500, majore: 41_250 }, ensemble: { base: 85_000, majore: 93_500 } })
    }
    // 2027 : l'art. 293 B est abrogé par l'ordonnance n° 2025-1247 (recodification) ; ses seuils ne se jugent pas sans lecture.
    expect(SEUILS_DE_LA_FRANCHISE[2027]).toBeUndefined()
  })
})

describe('jugerLaFranchise', () => {
  it('ne juge qu’un dossier en franchise, et rien sans lecture', () => {
    expect(jugerLaFranchise(entrees({ statut: 'redevable' }))).toEqual({ etat: 'sans_objet' })
    expect(jugerLaFranchise(entrees({ statut: 'exonere' }))).toEqual({ etat: 'sans_objet' })
    expect(jugerLaFranchise(entrees({ statut: null }))).toEqual({ etat: 'sans_objet' })
    expect(jugerLaFranchise(entrees({ sources: null }))).toEqual({ etat: 'sans_objet' })
  })

  it('se tait sur une lecture partielle', () => {
    const j = jugerLaFranchise(entrees({ sources: { etat: 'illisible', dossierId: 'd1', motif: 'coupée' } }))
    expect(j).toEqual({ etat: 'illisible', motif: 'coupée' })
    expect(nombreDeConstats(j)).toBe(0)
    expect(detailDeLaFranchise(j)).toBeUndefined()
  })

  it('le seuil majoré de l’année en cours : la TVA due à compter du jour qui le passe (art. 293 B, II)', () => {
    const j = jugerLaFranchise(entrees({ sources: sources([['2026-03-10', 20_000], ['2026-09-14', 21_250], ['2026-09-15', 0.01]]) }))
    // 41 250,00 € le 14/09 n'excède pas ; 41 250,01 € le 15/09 excède.
    expect(j).toEqual({ etat: 'jugee', seuils: 'services', constats: [
      { nature: 'en_cours_d_annee', annee: 2026, date: '2026-09-15', centimes: 4_125_001, seuil: 41_250 },
    ] })
    expect(exerciceDeLaFranchise(j)).toBe(2026)
    expect(detailDeLaFranchise(j)).toMatch(/le 15\/09\/2026/)
    expect(detailDeLaFranchise(j)).toMatch(/art\. 293 B, II du CGI/)
    expect(detailDeLaFranchise(j)).toMatch(/comptent comme des prestations de services/)
  })

  it('le seuil de base de l’année précédente : plus de franchise au 1er janvier (art. 293 B, I)', () => {
    const j = jugerLaFranchise(entrees({ sources: sources([['2025-06-01', 38_000]]) }))
    expect(j.etat === 'jugee' && j.constats).toEqual([
      { nature: 'annee_precedente', annee: 2026, centimes: 3_800_000, seuil: 37_500 },
    ])
    expect(detailDeLaFranchise(j)).toMatch(/depuis le 1er janvier 2026/)
  })

  it('juge aussi l’année précédente, entière, tant qu’elle n’est pas validée', () => {
    const recettes: [string, number][] = [['2025-05-02', 42_000]]
    const j = jugerLaFranchise(entrees({ sources: sources(recettes) }))
    expect(j.etat === 'jugee' && j.constats).toEqual([
      { nature: 'en_cours_d_annee', annee: 2025, date: '2025-05-02', centimes: 4_200_000, seuil: 41_250 },
      { nature: 'annee_precedente', annee: 2026, centimes: 4_200_000, seuil: 37_500 },
    ])
    expect(exerciceDeLaFranchise(j)).toBe(2025)
    // Validée, 2025 ne se dit plus ; ce qu'elle décide pour 2026, si.
    const validee = jugerLaFranchise(entrees({ sources: sources(recettes), anneesValidees: [2025] }))
    expect(validee.etat === 'jugee' && validee.constats.map((c) => c.annee)).toEqual([2026])
  })

  it('n’excède pas au seuil exact, ni sous lui', () => {
    expect(nombreDeConstats(jugerLaFranchise(entrees({ sources: sources([['2025-12-31', 37_500], ['2026-11-30', 41_250]]) })))).toBe(0)
  })

  it('l’année en cours ne compte que jusqu’à aujourd’hui', () => {
    const recettes = sources([['2026-01-10', 30_000], ['2026-12-20', 20_000]])
    expect(nombreDeConstats(jugerLaFranchise(entrees({ sources: recettes, aujourdHui: '2026-12-04' })))).toBe(0)
    expect(nombreDeConstats(jugerLaFranchise(entrees({ sources: recettes, aujourdHui: '2026-12-20' })))).toBe(1)
  })

  it('en engagement, les seuils de l’ensemble seuls, et la phrase le dit', () => {
    const recettes = sources([['2026-02-01', 50_000]])
    expect(nombreDeConstats(jugerLaFranchise(entrees({ mode: 'engagement', sources: recettes })))).toBe(0)
    const j = jugerLaFranchise(entrees({ mode: 'engagement', sources: sources([['2026-02-01', 50_000], ['2026-07-03', 43_501]]) }))
    expect(j.etat === 'jugee' && j.constats).toEqual([
      { nature: 'en_cours_d_annee', annee: 2026, date: '2026-07-03', centimes: 9_350_100, seuil: 93_500 },
    ])
    expect(detailDeLaFranchise(j)).toMatch(/une part que l’application ne sépare pas/)
  })

  it('une année sans seuils connus ne se juge pas (2024, 2027)', () => {
    const j = jugerLaFranchise(entrees({ aujourdHui: '2027-03-01', sources: sources([['2027-01-05', 99_000]]) }))
    // 2026 se juge encore (l'année précédente), 2027 non.
    expect(j.etat === 'jugee' && j.constats).toEqual([])
  })
})

describe('premierJourAuDela', () => {
  it('trouve le premier jour, même dans un mois dont la fin repasse sous le seuil d’un autre mois', () => {
    const ca = sources([['2026-04-30', 100], ['2026-05-01', -50], ['2026-06-17', 10]])
    if (ca.etat !== 'lues') throw new Error('essai')
    expect(premierJourAuDela(ca.chiffreDAffaires, 2026, '2026-12-31', 9_000)).toEqual({ date: '2026-04-30', centimes: 10_000 })
    expect(premierJourAuDela(ca.chiffreDAffaires, 2026, '2026-04-29', 9_000)).toBeNull()
    expect(premierJourAuDela(ca.chiffreDAffaires, 2026, '2026-12-31', 10_000)).toBeNull()
  })
})
