import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useTheme } from './theme'

// Relecture adverse du 12/12/2026 (l'arrivée du premier praticien) : un navigateur qui refuse le stockage (Safari sous
// « Bloquer tous les cookies » lève une SecurityError dès `localStorage.getItem`) faisait lever le thème au premier rendu
// de la coque — l'application entière tombait. Le thème n'est qu'une préférence : illisible, celui du système ; non retenu,
// il vaut pour l'onglet.
describe('useTheme — un stockage qui lève', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('prend le thème du système, se bascule, et ne lève jamais', () => {
    const insecure = () => { throw new DOMException('The operation is insecure.', 'SecurityError') }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(insecure)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(insecure)
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    try {
      const { result } = renderHook(() => useTheme())
      expect(result.current.theme).toBe('dark')
      act(() => { result.current.toggleTheme() })
      expect(result.current.theme).toBe('light')
      expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
