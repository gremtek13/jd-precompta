import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DELAI_DU_RETOUR_DE_LA_BULLE_MS, suivreLeDefilement } from './bulleAuDefilement'

// ASSIST-BULLE-Q1 (B), 20/12/2026 : la bulle s'efface au premier défilement et revient quand il s'arrête.
describe('la bulle de l’assistant pendant le défilement', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('effacée au premier défilement, une seule fois ; revenue après le délai sans défilement', () => {
    const cible = new EventTarget()
    const poses: boolean[] = []
    const arreter = suivreLeDefilement(cible, (m) => poses.push(m), DELAI_DU_RETOUR_DE_LA_BULLE_MS)
    cible.dispatchEvent(new Event('scroll'))
    cible.dispatchEvent(new Event('scroll'))
    expect(poses).toEqual([true])
    vi.advanceTimersByTime(DELAI_DU_RETOUR_DE_LA_BULLE_MS - 1)
    cible.dispatchEvent(new Event('scroll'))
    vi.advanceTimersByTime(DELAI_DU_RETOUR_DE_LA_BULLE_MS - 1)
    expect(poses).toEqual([true])
    vi.advanceTimersByTime(1)
    expect(poses).toEqual([true, false])
    cible.dispatchEvent(new Event('scroll'))
    expect(poses).toEqual([true, false, true])
    arreter()
  })

  it('arrêté : plus rien n’est posé, la minuterie en cours comprise', () => {
    const cible = new EventTarget()
    const poses: boolean[] = []
    const arreter = suivreLeDefilement(cible, (m) => poses.push(m), DELAI_DU_RETOUR_DE_LA_BULLE_MS)
    cible.dispatchEvent(new Event('scroll'))
    arreter()
    vi.advanceTimersByTime(DELAI_DU_RETOUR_DE_LA_BULLE_MS * 2)
    cible.dispatchEvent(new Event('scroll'))
    expect(poses).toEqual([true])
  })
})
