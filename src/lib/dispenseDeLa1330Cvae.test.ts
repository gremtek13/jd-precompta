import { describe, expect, it } from 'vitest'
import { CONDITIONS_DE_LA_DISPENSE, phraseDesConditionsDeLaDispense } from './dispenseDeLa1330Cvae'

// NOT-155 (notice 2035-NOT-SD 2026, « Mesures de simplifications »).
describe('les conditions de la dispense de la 1330-CVAE (NOT-155)', () => {
  it('reprend les neuf conditions cumulatives de la notice, dans leur ordre', () => {
    expect(CONDITIONS_DE_LA_DISPENSE).toHaveLength(9)
    expect(CONDITIONS_DE_LA_DISPENSE[0]).toContain('douze mois')
    expect(CONDITIONS_DE_LA_DISPENSE[2]).toBe('un seul établissement au sens de la CFE')
    expect(CONDITIONS_DE_LA_DISPENSE[5]).toBe('pas une société civile de moyens')
    expect(CONDITIONS_DE_LA_DISPENSE[8]).toContain('immeubles')
  })

  it('les dit toutes, cumulatives, sa source citée, sans rien vérifier', () => {
    const phrase = phraseDesConditionsDeLaDispense()
    expect(phrase.startsWith('La dispense de la déclaration 1330-CVAE suppose, toutes ensemble, ces conditions : ')).toBe(true)
    for (const c of CONDITIONS_DE_LA_DISPENSE) expect(phrase).toContain(c)
    expect(phrase).toContain('(notice 2035, « Mesures de simplifications »)')
    expect(phrase.endsWith('L’application ne vérifie aucune d’elles.')).toBe(true)
  })
})
