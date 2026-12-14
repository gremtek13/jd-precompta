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

// UN GRAPHIQUE A SON ALTERNATIVE TEXTUELLE (relecture adverse de la Balance des comptes, 12/12/2026) : chaque mois se lisait
// par ses barres seules, les montants d'un autre que le dernier n'apparaissant qu'au survol — un lecteur d'écran n'en disait
// que « oct. 26 ». Chaque colonne porte le mois en entier et ses deux montants.
describe('MonthlyBars — l’alternative textuelle', () => {
  it('chaque mois se nomme avec ses encaissements et ses décaissements', async () => {
    const { getAllByRole } = render(<MonthlyBars mois={[mois('2026-10', 100, 50), mois('2026-11', 4205.9, 0)]} />)
    const noms = getAllByRole('img').map((e) => (e.getAttribute('aria-label') ?? '').replace(/\s/g, ' '))
    expect(noms).toEqual([
      'octobre 2026 : encaissements 100,00 €, décaissements 50,00 €',
      'novembre 2026 : encaissements 4 205,90 €, décaissements 0,00 €',
    ])
  })
})

// STATS-MOIS-Q1 (A) : un mois non couvert se montre, sans barre ni montant, sous ses mots.
describe('MonthlyBars — un mois non couvert', () => {
  it('sa colonne est là, vide, nommée non couverte ; au survol, ni montant ni signe', () => {
    const { container, getAllByRole } = render(
      <MonthlyBars mois={[mois('2026-10', 100, 50), { mois: '2026-11', encaissements: 0, decaissements: 0, nonCouvert: true }, mois('2026-12', 10, 5)]} />,
    )
    const groupes = container.querySelectorAll('.colonnes-groupe')
    expect(groupes).toHaveLength(3)
    expect(groupes[1].querySelectorAll('.colonne')).toHaveLength(0)
    expect(groupes[1].querySelector('.colonnes-non-couvert')).not.toBeNull()
    expect(getAllByRole('img')[1].getAttribute('aria-label')).toBe('novembre 2026 : non couvert, aucune écriture bancaire')
    fireEvent.mouseEnter(groupes[1])
    const info = container.querySelector('[role="tooltip"]')
    expect(info?.textContent).toBe('nov. 26non couvert, aucune écriture bancaire')
  })
})
