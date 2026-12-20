import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { VentesDuClient } from '../lib/ventesDuClientLecture'
import AccueilVentesClient from './AccueilVentesClient'
import SqueletteDesVentesDeLAccueil from './SqueletteDesVentesDeLAccueil'

// LE SQUELETTE QUE L'ACCUEIL MONTRE TANT QUE LE MORCEAU DE SES VENTES N'EST PAS ARRIVÉ (ClientHome.tsx, `lazy`) EST CELUI QUE LES
// VENTES MONTRENT ELLES-MÊMES TANT QUE LEUR LECTURE N'EST PAS REVENUE : le morceau arrivé, rien ne bouge à l'écran avant que la
// lecture ne revienne. Les deux rendus confrontés au caractère près ; un squelette changé d'un côté seulement rend ce cas rouge.

const lecture = vi.hoisted(() => ({ ventes: { etat: 'chargement' } as VentesDuClient }))
// Le client de la base n'est jamais appelé : la lecture des ventes est simulée, l'encart ne se monte pas avant elle.
vi.mock('../lib/supabase', () => ({ supabase: {} }))
vi.mock('../lib/ventesDuClientLecture', () => ({ useVentesDuClient: () => lecture.ventes }))

const rendu = (element: ReactNode) =>
  render(<MemoryRouter><div className="bento">{element}</div></MemoryRouter>).container.innerHTML

describe('le squelette des ventes de l’accueil', () => {
  it('est, au caractère près, ce que les ventes rendent avant leur lecture', () => {
    const attendu = rendu(<AccueilVentesClient dossierId="d1" />)
    expect(attendu).toContain('skeleton')
    expect(rendu(<SqueletteDesVentesDeLAccueil />)).toBe(attendu)
  })

  it('une lecture revenue ne rend plus ce squelette (le cas ci-dessus juge bien l’état d’avant la lecture)', () => {
    lecture.ventes = { etat: 'sans_ventes' }
    expect(rendu(<AccueilVentesClient dossierId="d1" />)).not.toBe(rendu(<SqueletteDesVentesDeLAccueil />))
  })
})
