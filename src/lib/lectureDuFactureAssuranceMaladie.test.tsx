import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useUnImportDuFacture } from './lectureDuFactureAssuranceMaladie'

// L'EXISTENCE D'UN IMPORT DU FACTURÉ, VUE PAR L'ÉCRAN (PURGE-Q1 (A)) : vrai d'une ligne lue pour le dossier demandé, faux de tout
// le reste — pas encore revenue, refusée, rompue, module fermé —, et jamais la réponse d'un autre dossier. La lecture elle-même
// (`unImportDuFactureLu`) a ses essais (factureAssuranceMaladieLecture.test.ts) ; ici, sa garde avec le dossier. Données fictives.
const faux = vi.hoisted(() => ({
  appels: [] as string[],
  reponses: {} as Record<string, (valeur: boolean) => void>,
}))
vi.mock('./factureAssuranceMaladieLecture', () => ({
  unImportDuFactureLu: (dossierId: string) => {
    faux.appels.push(dossierId)
    return new Promise<boolean>((resolve) => { faux.reponses[dossierId] = resolve })
  },
}))

beforeEach(() => {
  faux.appels = []
  faux.reponses = {}
})

describe('useUnImportDuFacture', () => {
  it('faux tant que la lecture n’est pas revenue, vrai d’une ligne lue pour ce dossier', async () => {
    const { result } = renderHook(() => useUnImportDuFacture('d1', true))
    expect(result.current).toBe(false)
    await act(async () => { faux.reponses.d1(true) })
    expect(result.current).toBe(true)
  })

  it('une lecture sans ligne (ou ratée, que la lecture rend fausse) reste fausse', async () => {
    const { result } = renderHook(() => useUnImportDuFacture('d1', true))
    await act(async () => { faux.reponses.d1(false) })
    expect(result.current).toBe(false)
  })

  it('module fermé : rien ne se lit, et la réponse reste fausse', () => {
    const { result } = renderHook(() => useUnImportDuFacture('d1', false))
    expect(faux.appels).toEqual([])
    expect(result.current).toBe(false)
  })

  it('le module qui se ferme retire la réponse ; celui qui s’ouvre relit', async () => {
    const { result, rerender } = renderHook(({ actif }) => useUnImportDuFacture('d1', actif), { initialProps: { actif: true } })
    await act(async () => { faux.reponses.d1(true) })
    expect(result.current).toBe(true)
    rerender({ actif: false })
    expect(result.current).toBe(false)
    rerender({ actif: true })
    expect(faux.appels).toEqual(['d1', 'd1'])
  })

  it('un autre dossier repart de « pas lu » : la réponse du précédent, arrivée après, ne s’y écrit pas', async () => {
    const { result, rerender } = renderHook(({ dossier }) => useUnImportDuFacture(dossier, true), { initialProps: { dossier: 'd1' } })
    const reponseDeD1 = faux.reponses.d1
    rerender({ dossier: 'd2' })
    expect(result.current).toBe(false)
    await act(async () => { reponseDeD1(true) })
    expect(result.current).toBe(false)
    await act(async () => { faux.reponses.d2(true) })
    expect(result.current).toBe(true)
  })
})
