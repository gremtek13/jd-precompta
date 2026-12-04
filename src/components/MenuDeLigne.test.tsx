// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import MenuDeLigne from './MenuDeLigne'

afterEach(cleanup)

function monter(entrees = [
  { cle: 'a', libelle: 'Avoir', onClick: vi.fn() },
  { cle: 'b', libelle: 'Relancer', onClick: vi.fn(), disabled: true, title: 'Rien à relancer' },
]) {
  render(<div><button type="button">dehors</button><MenuDeLigne libelle="Autres gestes de la facture F1" entrees={entrees} /></div>)
  return entrees
}
const ouvreur = () => screen.getByRole('button', { name: 'Autres gestes de la facture F1' })

describe('MenuDeLigne', () => {
  it('fermé d’abord ; le bouton dit son rôle ; un clic ouvre et place le focus sur la première entrée', () => {
    monter()
    expect(ouvreur().getAttribute('aria-haspopup')).toBe('menu')
    expect(ouvreur().getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(ouvreur())
    expect(ouvreur().getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('menu')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Avoir' }))
  })

  it('Échap ferme et rend le focus au bouton', () => {
    monter()
    fireEvent.click(ouvreur())
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(ouvreur())
  })

  it('un clic dehors ferme', () => {
    monter()
    fireEvent.click(ouvreur())
    fireEvent.mouseDown(screen.getByRole('button', { name: 'dehors' }))
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('une entrée désactivée reste là avec sa raison et ne part pas ; une active part, ferme et rend le focus', () => {
    const entrees = monter()
    fireEvent.click(ouvreur())
    const refusee = screen.getByRole('menuitem', { name: 'Relancer' }) as HTMLButtonElement
    expect(refusee.disabled).toBe(true)
    expect(refusee.getAttribute('title')).toBe('Rien à relancer')
    fireEvent.click(refusee)
    expect(entrees[1].onClick).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Avoir' }))
    expect(entrees[0].onClick).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(ouvreur())
  })

  it('près du bas de l’écran, le panneau remonte au-dessus du bouton au lieu d’être rogné', () => {
    const rect = (top: number, height: number, w = 40): DOMRect => ({ top, bottom: top + height, left: 0, right: w, width: w, height, x: 0, y: top, toJSON: () => ({}) })
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.getAttribute('role') === 'menu' ? rect(0, 150, 200) : rect(window.innerHeight - 40, 30)
    })
    try {
      monter()
      fireEvent.click(ouvreur())
      const haut = Number.parseFloat((screen.getByRole('menu') as HTMLElement).style.top)
      expect(haut).toBe(window.innerHeight - 40 - 6 - 150)
    } finally {
      spy.mockRestore()
    }
  })

  it('assez de place sous le bouton : le panneau reste dessous', () => {
    const rect = (top: number, height: number): DOMRect => ({ top, bottom: top + height, left: 0, right: 40, width: 40, height, x: 0, y: top, toJSON: () => ({}) })
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.getAttribute('role') === 'menu' ? rect(0, 100) : rect(20, 30)
    })
    try {
      monter()
      fireEvent.click(ouvreur())
      expect(Number.parseFloat((screen.getByRole('menu') as HTMLElement).style.top)).toBe(20 + 30 + 6)
    } finally {
      spy.mockRestore()
    }
  })

  it('sans entrée, le bouton « … » n’existe pas', () => {
    monter([])
    expect(screen.queryByRole('button', { name: /Autres gestes/ })).toBeNull()
  })
})
