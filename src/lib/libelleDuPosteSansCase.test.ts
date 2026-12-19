import { describe, expect, it } from 'vitest'
import { libelleDuPosteSansCase } from './libelleDuPosteSansCase'

describe('libelleDuPosteSansCase', () => {
  it('dit le libellé d’un poste connu, qu’il soit écrit en clair ou en code', () => {
    expect(libelleDuPosteSansCase('Impôts et taxes')).toBe('Autres impôts')
    expect(libelleDuPosteSansCase('loyers_et_charges_locatives')).toBe('Loyer et charges locatives')
    expect(libelleDuPosteSansCase('honoraires')).toBe('Honoraires ne constituant pas des rétrocessions')
  })
  it('laisse tel quel un code sans libellé connu', () => {
    expect(libelleDuPosteSansCase('eau_gaz_electricite')).toBe('eau_gaz_electricite')
  })
})
