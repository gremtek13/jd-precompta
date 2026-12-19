import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../../test/ecrans'
import AvisDuRegimeSpecialBnc from './AvisDuRegimeSpecialBnc'
import type { RegimeSpecialBnc } from '../../lib/regimeSpecialBnc'
import type { DateDuReleve } from '../../lib/toleranceDuReleve'

// BNC-138 : l'avis ne dit rien avant sa lecture, ni sur une lecture muette ; jugé, il dit la phrase du module, sans geste.

const lecture = vi.hoisted(() => ({ regime: null as unknown, dateDuReleve: { etat: 'muet' } as unknown, appels: [] as unknown[][] }))
vi.mock('../../lib/regimeSpecialBncLecture', () => ({
  lireLeRegimeSpecialDuDossier: (dossier: { id: string }, annee: number) => {
    lecture.appels.push([dossier, annee])
    return Promise.resolve({ dossierId: dossier.id, regime: lecture.regime, dateDuReleve: lecture.dateDuReleve })
  },
}))
afterEach(() => { lecture.regime = null; lecture.dateDuReleve = { etat: 'muet' }; lecture.appels = [] })

const DOSSIER = { id: 'd1', assujetti_tva: false, mode_comptable: 'tresorerie' as const }

describe('AvisDuRegimeSpecialBnc (BNC-138)', () => {
  it('jugé : la phrase, au conditionnel, sans bouton', async () => {
    const regime: RegimeSpecialBnc = { etat: 'juge', annee: 2026, seuil: 83_600, recettesN1: 6_000_000, recettesN2: 5_000_000, verdict: 'micro',
      references: [{ nature: 'entiere', annee: 2025, recettes: 6_000_000, retranches: 0 }, { nature: 'entiere', annee: 2024, recettes: 5_000_000, retranches: 0 }],
      debutInconnu: false,
    }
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

  it('BNC-136 : la date du relevé se dit seule, régime muet, sans bouton', async () => {
    lecture.regime = { etat: 'muet' }
    const date: DateDuReleve = { etat: 'depassee', annee: 2026, seuil: 286_000, recettesN: 29_000_000, recettesN1: 30_000_000 }
    lecture.dateDuReleve = date
    render(<AvisDuRegimeSpecialBnc dossier={DOSSIER} />)
    const avis = await screen.findByRole('region', { name: 'Date du relevé au livre-journal' })
    expect(avis.textContent).toMatch(/\(CGI, art\. 99\) ne vaudrait plus pour 2026/)
    expect(screen.queryByRole('region', { name: 'Régime déclaratif spécial (micro-BNC)' })).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })
})

// LA VUE D'ENSEMBLE RESTÉE OUVERTE LE 31 DÉCEMBRE (relecture du 19/12/2026, lib/jourDeParis.ts) : l'année jugée se lisait au
// montage et ne changeait plus ; elle se relit au retour sur l'onglet, et l'avis se relit pour la nouvelle année.
describe('AvisDuRegimeSpecialBnc — passé le 31 décembre', () => {
  afterEach(() => { vi.useRealTimers() })

  it('relit le régime de la nouvelle année au retour sur l’onglet', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-31T16:00:00Z'))
    lecture.regime = { etat: 'muet' }
    render(<AvisDuRegimeSpecialBnc dossier={DOSSIER} />)
    await act(async () => {})
    expect(lecture.appels.map((a) => a[1])).toEqual([2026])
    vi.setSystemTime(new Date('2027-01-01T08:00:00Z'))
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(lecture.appels.map((a) => a[1])).toEqual([2026, 2027])
  })
})
