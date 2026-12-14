import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import Sparkline from './Sparkline'

// STATS-MOIS-Q1 (A) : un mois non couvert (`null`) coupe la courbe — jamais un segment qui relie ses deux voisins.
describe('Sparkline — un mois non couvert coupe la courbe', () => {
  const trait = (c: HTMLElement) => c.querySelector('.sparkline-ligne')?.getAttribute('d') ?? ''
  it('sans trou : un seul tracé', () => {
    const { container } = render(<Sparkline valeurs={[1, 2, 3]} />)
    expect(trait(container).match(/M/g)).toHaveLength(1)
    expect(container.querySelector('.sparkline-actuel')).not.toBeNull()
  })
  it('un trou : deux tracés, et le dernier segment ne part pas du trou', () => {
    const { container } = render(<Sparkline valeurs={[1, 2, null, 3, 4]} />)
    expect(trait(container).match(/M/g)).toHaveLength(2)
    expect(container.querySelector('.sparkline-actuel')).not.toBeNull()
    const { container: c2 } = render(<Sparkline valeurs={[1, 2, null, 4]} />)
    expect(trait(c2).match(/M/g)).toHaveLength(2)
    // L'avant-dernier non couvert : pas de segment « actuel », le point seul.
    expect(c2.querySelector('.sparkline-actuel')).toBeNull()
    expect(c2.querySelector('.sparkline-point')).not.toBeNull()
  })
  it('moins de deux valeurs connues, ou la dernière inconnue : rien', () => {
    expect(render(<Sparkline valeurs={[1, null, null]} />).container.innerHTML).toBe('')
    expect(render(<Sparkline valeurs={[1, 2, null]} />).container.innerHTML).toBe('')
  })
})
