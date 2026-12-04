import { describe, expect, it } from 'vitest'
import { detailDesExercicesAClore, exercicesAClore, type EntreesDuDelaiDeCloture } from './delaiDeCloture'

// LE DÉLAI DE CLÔTURE (PCG, art. 1031-4 ; BOI-BIC-DECLA-30-10-20-40, § 130) : l'exercice Y écrit se valide au plus tard le 31
// décembre de Y + 1 ; le point se dit dès le 1er octobre de Y + 1, ou le délai passé.
const entrees = (e: Partial<EntreesDuDelaiDeCloture>): EntreesDuDelaiDeCloture => ({
  ecritures: [], lignes: [], anneesValidees: [], premiereAnneeTenue: null, aujourdHui: '2026-12-04', motifDeLecture: null, ...e,
})

describe('exercicesAClore', () => {
  it('dit l’exercice précédent écrit et non validé à partir du 1er octobre, jamais l’exercice en cours', () => {
    const e = entrees({ ecritures: [{ date: '2025-03-10' }], lignes: [{ date: '2026-02-01' }] })
    expect(exercicesAClore(e)).toEqual([{ annee: 2025, limite: '2026-12-31', depasse: false }])
    expect(exercicesAClore({ ...e, aujourdHui: '2026-10-01' })).toHaveLength(1)
    expect(exercicesAClore({ ...e, aujourdHui: '2026-09-30' })).toEqual([])
  })

  it('dit un délai passé quel que soit le mois, et lit le relevé comme le brouillon', () => {
    const e = entrees({ lignes: [{ date: '2024-06-30' }, { date: '2025-01-02' }], aujourdHui: '2026-02-15' })
    expect(exercicesAClore(e)).toEqual([{ annee: 2024, limite: '2025-12-31', depasse: true }])
    // Le 31 décembre de Y + 1 tient encore le délai ; le lendemain, il est passé.
    expect(exercicesAClore({ ...e, aujourdHui: '2025-12-31' })).toEqual([{ annee: 2024, limite: '2025-12-31', depasse: false }])
    expect(exercicesAClore({ ...e, aujourdHui: '2026-01-01' })[0].depasse).toBe(true)
  })

  it('tait un exercice validé, ce que précède le dernier validé, et ce qui précède la première année tenue', () => {
    const ecritures = [{ date: '2023-05-01' }, { date: '2024-05-01' }, { date: '2025-05-01' }]
    expect(exercicesAClore(entrees({ ecritures })).map((x) => x.annee)).toEqual([2023, 2024, 2025])
    expect(exercicesAClore(entrees({ ecritures, anneesValidees: [2024] })).map((x) => x.annee)).toEqual([2025])
    expect(exercicesAClore(entrees({ ecritures, anneesValidees: [2024, 2025] }))).toEqual([])
    expect(exercicesAClore(entrees({ ecritures, premiereAnneeTenue: 2025 })).map((x) => x.annee)).toEqual([2025])
  })

  it('se tait sur une lecture partielle, un jour illisible ou des dates illisibles', () => {
    const ecritures = [{ date: '2024-05-01' }]
    expect(exercicesAClore(entrees({ ecritures }))).toHaveLength(1)
    expect(exercicesAClore(entrees({ ecritures, motifDeLecture: 'le brouillon : lu en partie' }))).toEqual([])
    expect(exercicesAClore(entrees({ ecritures, aujourdHui: '' }))).toEqual([])
    expect(exercicesAClore(entrees({ ecritures: [{ date: '' }, { date: '24-05-01' }] }))).toEqual([])
  })
})

describe('detailDesExercicesAClore', () => {
  it('nomme chaque exercice et son délai, cite la règle, et dit qu’il ne retient rien', () => {
    expect(detailDesExercicesAClore([])).toBeUndefined()
    const detail = detailDesExercicesAClore([
      { annee: 2024, limite: '2025-12-31', depasse: true }, { annee: 2025, limite: '2026-12-31', depasse: false },
    ])!
    expect(detail).toContain('2024 : le délai est passé depuis le 31/12/2025')
    expect(detail).toContain('2025 : à valider au plus tard le 31/12/2026')
    expect(detail).toContain('PCG, art. 1031-4')
    expect(detail).toContain('ne retient rien')
  })
})
