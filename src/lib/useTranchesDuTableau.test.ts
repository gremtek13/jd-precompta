import { describe, expect, it } from 'vitest'
import { LIGNES_PAR_TRANCHE, lignesRendues } from './useTranchesDuTableau'

describe('lignesRendues — combien de lignes d’un long tableau se rendent', () => {
  it('la tranche demandée, jamais plus que la liste', () => {
    expect(lignesRendues(1500, LIGNES_PAR_TRANCHE, -1)).toBe(200)
    expect(lignesRendues(120, LIGNES_PAR_TRANCHE, -1)).toBe(120)
    expect(lignesRendues(0, LIGNES_PAR_TRANCHE, -1)).toBe(0)
  })
  it('étendue jusqu’à la ligne retenue (la fiche ouverte), même au-delà de la tranche', () => {
    expect(lignesRendues(1500, 200, 199)).toBe(200)
    expect(lignesRendues(1500, 200, 200)).toBe(201)
    expect(lignesRendues(1500, 200, 1499)).toBe(1500)
  })
  it('avant une impression, tout', () => {
    expect(lignesRendues(1500, Number.MAX_SAFE_INTEGER, -1)).toBe(1500)
  })
})
