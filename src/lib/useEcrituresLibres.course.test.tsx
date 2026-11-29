import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LectureDesEcrituresLibres } from './ecrituresLibresVue'
import { useEcrituresLibres } from './useEcrituresLibres'

// COURSES-Q1 (A), 29/11/2026 : une relecture qu'un geste seul appelle porte aussi son numéro de lecture (lib/derniereLecture.ts).
// Deux relectures du MÊME dossier se chevauchent : la plus ancienne, revenue la dernière, n'écrit plus par-dessus la plus récente.
// Rouge avant le numéro : la lecture d'avant le geste revenait après celle d'après, et l'écran montrait l'état d'avant.

const faux = vi.hoisted(() => ({
  attentes: [] as { relacher: (l: LectureDesEcrituresLibres) => void }[],
}))

vi.mock('./ecrituresLibresLecture', () => ({
  lireLesEcrituresLibres: () => new Promise<LectureDesEcrituresLibres>((r) => { faux.attentes.push({ relacher: r }) }),
}))

const lecture = (motif: string): LectureDesEcrituresLibres => ({ dossierId: 'd1', etat: 'illisibles', motif })

beforeEach(() => { faux.attentes = [] })

describe('useEcrituresLibres — deux relectures qui se chevauchent', () => {
  it('la relecture partie la première, revenue la dernière, ne recouvre pas la plus récente', async () => {
    const { result } = renderHook(() => useEcrituresLibres('d1', true))
    await act(async () => { faux.attentes[0].relacher(lecture('ouverture')) })
    expect(result.current.lu).toEqual(lecture('ouverture'))

    let premiere: Promise<void> = Promise.resolve()
    let seconde: Promise<void> = Promise.resolve()
    act(() => { premiere = result.current.relire(); seconde = result.current.relire() })
    expect(faux.attentes.length).toBe(3)
    await act(async () => { faux.attentes[2].relacher(lecture('après le geste')); await seconde })
    expect(result.current.lu).toEqual(lecture('après le geste'))
    await act(async () => { faux.attentes[1].relacher(lecture('avant le geste')); await premiere })
    expect(result.current.lu).toEqual(lecture('après le geste'))
  })
})
