import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../../test/ecrans'
import AvisDuRegimeSpecialBnc from './AvisDuRegimeSpecialBnc'
import type { RegimeSpecialBnc } from '../../lib/regimeSpecialBnc'

// BNC-138 : l'avis ne dit rien avant sa lecture, ni sur une lecture muette ; jugé, il dit la phrase du module, sans geste.

const lecture = vi.hoisted(() => ({ regime: null as unknown, appels: [] as unknown[][] }))
vi.mock('../../lib/regimeSpecialBncLecture', () => ({
  lireLeRegimeSpecialDuDossier: (dossier: { id: string }, annee: number) => {
    lecture.appels.push([dossier, annee])
    return Promise.resolve({ dossierId: dossier.id, regime: lecture.regime })
  },
}))
afterEach(() => { lecture.regime = null; lecture.appels = [] })

const DOSSIER = { id: 'd1', assujetti_tva: false, mode_comptable: 'tresorerie' as const }

describe('AvisDuRegimeSpecialBnc (BNC-138)', () => {
  it('jugé : la phrase, au conditionnel, sans bouton', async () => {
    const regime: RegimeSpecialBnc = { etat: 'juge', annee: 2026, seuil: 83_600, recettesN1: 6_000_000, recettesN2: 5_000_000, verdict: 'micro' }
    lecture.regime = regime
    render(<AvisDuRegimeSpecialBnc dossier={DOSSIER} />)
    const avis = await screen.findByRole('region', { name: 'Régime déclaratif spécial (micro-BNC)' })
    expect(avis.textContent).toMatch(/Pour 2026, le dossier relèverait du micro-BNC\./)
    expect(avis.textContent).toMatch(/À vérifier avec le client\./)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('muet : rien ne s’affiche', async () => {
    lecture.regime = { etat: 'muet' }
    const { container } = render(<AvisDuRegimeSpecialBnc dossier={DOSSIER} />)
    await act(async () => {})
    expect(lecture.appels).toHaveLength(1)
    expect(container.textContent).toBe('')
  })
})
