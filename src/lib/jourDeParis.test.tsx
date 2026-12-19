import { act, renderHook } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { millisecondesAvantMinuitAParis, SONDAGE_DU_JOUR_MS, useDateDuJourProposee, useJourDeParis } from './jourDeParis'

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

  it('un retour sur l’onglet ne laisse armées que la minuterie de minuit et le sondage', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date('2026-12-19T10:00:00Z'))
    renderHook(() => useJourDeParis())
    expect(vi.getTimerCount()).toBe(2)
    revenirSurLOnglet()
    revenirSurLOnglet()
    act(() => { window.dispatchEvent(new Event('pageshow')) })
    expect(vi.getTimerCount()).toBe(2)
  })

  // Safari et Chromium rendent une page du cache avant-arrière par `pageshow` (`persisted` vrai), sans garantir de
  // `visibilitychange` (https://web.dev/articles/bfcache).
  it('relit le jour quand la page revient du cache avant-arrière (`pageshow`), sans `visibilitychange`', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-31T21:00:00Z'))
    const { result } = renderHook(() => useJourDeParis())
    vi.setSystemTime(new Date('2027-01-01T08:00:00Z'))
    const evenement = new Event('pageshow')
    Object.defineProperty(evenement, 'persisted', { value: true })
    act(() => { window.dispatchEvent(evenement) })
    expect(result.current).toBe('2027-01-01')
  })

  it('`pageshow` repose la minuterie de minuit, figée pendant que la page dormait', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date('2026-12-31T22:00:00Z'))
    const { result } = renderHook(() => useJourDeParis())
    // La page a dormi deux jours sans que rien ne coure ; elle revient le 2 janvier à 23 h 59 30 de Paris.
    vi.setSystemTime(new Date('2027-01-02T22:59:30Z'))
    act(() => { window.dispatchEvent(new Event('pageshow')) })
    expect(result.current).toBe('2027-01-02')
    act(() => { vi.advanceTimersByTime(31 * 1000) })
    expect(result.current).toBe('2027-01-03')
  })

  // L'application installée sur l'écran d'accueil d'un iPhone peut reprendre sans aucun évènement (WebKit, bogues 180523 et 207256) :
  // le sondage, figé avec la page, repart avec elle et relit le jour.
  it('sans aucun évènement à la reprise, le sondage relit le jour dans la minute', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date('2026-12-18T20:00:00Z'))
    let rendus = 0
    const { result } = renderHook(() => { rendus++; return useJourDeParis() })
    const avant = rendus
    // Tant que le jour ne change pas, le sondage ne rend rien.
    act(() => { vi.advanceTimersByTime(5 * SONDAGE_DU_JOUR_MS) })
    expect(rendus).toBe(avant)
    vi.setSystemTime(new Date('2026-12-19T07:00:00Z'))
    act(() => { vi.advanceTimersByTime(SONDAGE_DU_JOUR_MS) })
    expect(result.current).toBe('2026-12-19')
    expect(rendus).toBe(avant + 1)
  })

  it('ne s’abonne qu’une fois, même en StrictMode, et se désabonne entièrement au démontage', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date('2026-12-19T10:00:00Z'))
    const ecoutes = new Map<string, number>()
    const compter = (cible: EventTarget) => {
      const ajouter = cible.addEventListener.bind(cible)
      const retirer = cible.removeEventListener.bind(cible)
      vi.spyOn(cible, 'addEventListener').mockImplementation((type, ecouteur, options) => {
        ecoutes.set(type, (ecoutes.get(type) ?? 0) + 1); ajouter(type, ecouteur, options)
      })
      vi.spyOn(cible, 'removeEventListener').mockImplementation((type, ecouteur, options) => {
        ecoutes.set(type, (ecoutes.get(type) ?? 0) - 1); retirer(type, ecouteur, options)
      })
    }
    compter(window)
    compter(document)
    try {
      const { unmount } = renderHook(() => useJourDeParis(), { wrapper: StrictMode })
      expect(Object.fromEntries(ecoutes)).toEqual({ visibilitychange: 1, pageshow: 1, focus: 1 })
      expect(vi.getTimerCount()).toBe(2)
      unmount()
      expect(Object.fromEntries(ecoutes)).toEqual({ visibilitychange: 0, pageshow: 0, focus: 0 })
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.restoreAllMocks()
    }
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
