import { describe, expect, it } from 'vitest'
import { fireEvent, render } from '@testing-library/react'
import MonthlyBars from './MonthlyBars'
import type { MoisPilotage } from '../../lib/tableauPilotage'

// L'infobulle d'une colonne du bord se cale sur ce bord : centrée, celle du dernier mois (affichée sans survol) sortait de sa carte
// sur téléphone (relevé en jouant la démonstration à l'écran, 02/12/2026).
const mois = (m: string, encaissements: number, decaissements: number): MoisPilotage => ({ mois: m, encaissements, decaissements })

describe('MonthlyBars — l’infobulle d’une colonne du bord', () => {
  it('sans survol, celle du dernier mois se cale à droite ; au survol, la première à gauche, une autre au centre', () => {
    const { container } = render(
      <MonthlyBars mois={[mois('2026-10', 100, 50), mois('2026-11', 4205.9, 4023.69), mois('2026-12', 4205.9, 4023.69)]} />,
    )
    const infos = () => [...container.querySelectorAll('[role="tooltip"]')]
    expect(infos()).toHaveLength(1)
    expect(infos()[0].className).toBe('colonnes-info colonnes-info-fin')
    fireEvent.mouseEnter(container.querySelectorAll('.colonnes-groupe')[0])
    expect(infos()).toHaveLength(1)
    expect(infos()[0].className).toBe('colonnes-info colonnes-info-debut')
    fireEvent.mouseEnter(container.querySelectorAll('.colonnes-groupe')[1])
    expect(infos()[0].className).toBe('colonnes-info')
  })

  it('une seule colonne reste centrée', () => {
    const { container } = render(<MonthlyBars mois={[mois('2026-12', 4205.9, 4023.69)]} />)
    expect(container.querySelector('[role="tooltip"]')?.className).toBe('colonnes-info')
  })
})
