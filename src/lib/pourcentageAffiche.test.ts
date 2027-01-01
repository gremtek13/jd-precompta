import { describe, expect, it } from 'vitest'
import { pourcentageAffiche } from './pourcentageAffiche'

// nl-2#1 : un avancement incomplet ne se dit jamais 100 %.
describe('pourcentageAffiche', () => {
  it('sous 1, 99 au plus ; 1 et au-delà, 100 ; le reste arrondi ; non fini, 0', () => {
    expect(pourcentageAffiche(249 / 250)).toBe(99)
    expect(pourcentageAffiche(0.995)).toBe(99)
    expect(pourcentageAffiche(1)).toBe(100)
    expect(pourcentageAffiche(1.2)).toBe(100)
    expect(pourcentageAffiche(0.424)).toBe(42)
    expect(pourcentageAffiche(-1)).toBe(0)
    expect(pourcentageAffiche(Number.NaN)).toBe(0)
  })
})
