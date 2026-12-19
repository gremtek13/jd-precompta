import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { millisecondesAvantMinuitAParis, useDateDuJourProposee, useJourDeParis } from './jourDeParis'

// LE JOUR DE PARIS D'UN ÉCRAN RESTÉ OUVERT : un onglet laissé ouvert le 31 décembre ne doit pas proposer, le 1er janvier, la
// date de la veille. Le crochet relit le jour au retour sur l'onglet, au retour du focus et au passage de minuit à Paris.

function revenirSurLOnglet() {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
}

function quitterLOnglet() {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
}

afterEach(() => { vi.useRealTimers() })

describe('millisecondesAvantMinuitAParis', () => {
  it('compte jusqu’au minuit de Paris, pas à celui de l’appareil, avec une seconde de marge', () => {
    // 22 h 30 UTC le 31 décembre = 23 h 30 à Paris (UTC+1) : une demi-heure, plus la seconde.
    expect(millisecondesAvantMinuitAParis(new Date('2026-12-31T22:30:00Z'))).toBe(30 * 60 * 1000 + 1000)
    // L'été (UTC+2) : 21 h 59 UTC = 23 h 59 à Paris.
    expect(millisecondesAvantMinuitAParis(new Date('2026-07-14T21:59:00Z'))).toBe(60 * 1000 + 1000)
    // Juste après minuit : presque un jour entier.
    expect(millisecondesAvantMinuitAParis(new Date('2026-12-31T23:00:00Z'))).toBe(24 * 3600 * 1000 + 1000)
  })
})

describe('useJourDeParis', () => {
  it('relit le jour au retour sur l’onglet, après le passage d’année', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-31T21:00:00Z'))
    const { result } = renderHook(() => useJourDeParis())
    expect(result.current).toBe('2026-12-31')
    vi.setSystemTime(new Date('2027-01-01T08:00:00Z'))
    revenirSurLOnglet()
    expect(result.current).toBe('2027-01-01')
  })

  it('relit le jour au retour du focus sur la fenêtre', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-18T10:00:00Z'))
    const { result } = renderHook(() => useJourDeParis())
    vi.setSystemTime(new Date('2026-12-19T07:00:00Z'))
    act(() => { window.dispatchEvent(new Event('focus')) })
    expect(result.current).toBe('2026-12-19')
  })

  it('passe minuit de Paris de lui-même, l’onglet restant visible', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date('2026-12-31T22:59:00Z'))
    const { result } = renderHook(() => useJourDeParis())
    expect(result.current).toBe('2026-12-31')
    act(() => { vi.advanceTimersByTime(30 * 1000) })
    expect(result.current).toBe('2026-12-31')
    act(() => { vi.advanceTimersByTime(31 * 1000) })
    expect(result.current).toBe('2027-01-01')
    // La minuterie s'est reposée : le minuit suivant passe aussi.
    act(() => { vi.advanceTimersByTime(24 * 3600 * 1000) })
    expect(result.current).toBe('2027-01-02')
  })

  it('relit le jour dès l’effet : un jour passé entre le premier rendu et l’effet est rattrapé', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-31T22:59:59Z'))
    let premier = true
    const { result } = renderHook(() => {
      const jour = useJourDeParis()
      // Minuit passe APRÈS le premier rendu, avant que l'effet ne s'exécute.
      if (premier) { premier = false; vi.setSystemTime(new Date('2026-12-31T23:00:01Z')) }
      return jour
    })
    expect(result.current).toBe('2027-01-01')
  })

  it('un retour sur l’onglet ne laisse qu’une seule minuterie armée', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date('2026-12-19T10:00:00Z'))
    renderHook(() => useJourDeParis())
    expect(vi.getTimerCount()).toBe(1)
    revenirSurLOnglet()
    revenirSurLOnglet()
    expect(vi.getTimerCount()).toBe(1)
  })

  it('ne relit rien quand l’onglet se cache', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-18T10:00:00Z'))
    let rendus = 0
    const { result } = renderHook(() => { rendus++; return useJourDeParis() })
    const avant = rendus
    vi.setSystemTime(new Date('2026-12-19T10:00:00Z'))
    quitterLOnglet()
    expect(rendus).toBe(avant)
    expect(result.current).toBe('2026-12-18')
    revenirSurLOnglet()
    expect(result.current).toBe('2026-12-19')
  })

  it('ne rend rien de plus tant que le jour ne change pas', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T10:00:00Z'))
    let rendus = 0
    renderHook(() => { rendus++; return useJourDeParis() })
    const avant = rendus
    revenirSurLOnglet()
    expect(rendus).toBe(avant)
  })
})

describe('useDateDuJourProposee', () => {
  it('suit le jour tant qu’on n’y a pas touché, puis ne bouge plus', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-31T21:00:00Z'))
    const { result } = renderHook(() => useDateDuJourProposee())
    expect(result.current[0]).toBe('2026-12-31')
    vi.setSystemTime(new Date('2027-01-01T08:00:00Z'))
    revenirSurLOnglet()
    expect(result.current[0]).toBe('2027-01-01')
    act(() => { result.current[1]('2026-12-30') })
    vi.setSystemTime(new Date('2027-01-02T08:00:00Z'))
    revenirSurLOnglet()
    expect(result.current[0]).toBe('2026-12-30')
    // Vidée, elle reste vide : la saisie l'a voulu.
    act(() => { result.current[1]('') })
    expect(result.current[0]).toBe('')
  })

  it('une date initiale (un brouillon, une ligne en base) ne suit pas le jour', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-31T21:00:00Z'))
    const { result } = renderHook(() => useDateDuJourProposee('2026-12-15'))
    vi.setSystemTime(new Date('2027-01-01T08:00:00Z'))
    revenirSurLOnglet()
    expect(result.current[0]).toBe('2026-12-15')
  })
})
