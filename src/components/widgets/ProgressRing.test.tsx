import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import ProgressRing from './ProgressRing'

// nl-2#1 : l'anneau arrondissait 249 sur 250 (99,6 %) à « 100 % ». Incomplet, il dit 99 % au plus ; complet seul, 100 %.
afterEach(() => cleanup())

describe('ProgressRing', () => {
  const texte = () => document.querySelector('.ring-texte')?.textContent
  const etiquette = () => document.querySelector('.ring')?.getAttribute('aria-label')

  it('un ratio incomplet ne se dit jamais 100 %', () => {
    render(<ProgressRing ratio={249 / 250} />)
    expect(texte()).toBe('99%')
    expect(etiquette()).toBe('99 %')
  })

  it('complet : 100 % ; un ratio ordinaire s’arrondit', () => {
    render(<ProgressRing ratio={1} />)
    expect(texte()).toBe('100%')
    cleanup()
    render(<ProgressRing ratio={0.424} />)
    expect(texte()).toBe('42%')
  })
})
