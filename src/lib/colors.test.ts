import { describe, expect, it } from 'vitest'
import { estCouleurHexValide, normaliserCouleurHex } from './colors'

// nl-6#1 : une couleur saisie sans « # » passait la validation puis se posait telle quelle en CSS, où « 2f7a6f » n'est pas une
// couleur — les boutons principaux perdaient leur fond. La forme normalisée est la seule qui s'écrit ou se pose.
describe('normaliserCouleurHex', () => {
  it('rend « #rrggbb » en minuscules, avec ou sans dièse, rognée', () => {
    expect(normaliserCouleurHex('2f7a6f')).toBe('#2f7a6f')
    expect(normaliserCouleurHex('  #2F7A6F  ')).toBe('#2f7a6f')
    expect(normaliserCouleurHex('#2f7a6f')).toBe('#2f7a6f')
  })

  it('rend nul ce qui n’est pas un hexadécimal à six chiffres', () => {
    for (const v of ['', '#', 'bleu', '#2f7a6', '#2f7a6f0', '##2f7a6f', '#fff', 'rgb(1,2,3)']) {
      expect(normaliserCouleurHex(v)).toBeNull()
      expect(estCouleurHexValide(v)).toBe(false)
    }
  })
})
