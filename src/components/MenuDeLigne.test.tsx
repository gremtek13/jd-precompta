// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import MenuDeLigne from './MenuDeLigne'

afterEach(cleanup)

function monter(entrees = [
  { cle: 'a', libelle: 'Avoir', onClick: vi.fn() },
  { cle: 'b', libelle: 'Relancer', onClick: vi.fn(), disabled: true, title: 'Rien à relancer' },
  { cle: 'c', libelle: 'Envoyer par e-mail', onClick: vi.fn() },
], avant: ReactNode = null) {
  render(<div>{avant}<button type="button">dehors</button><MenuDeLigne libelle="Autres gestes de la facture F1" entrees={entrees} /></div>)
  return entrees
}
const ouvreur = () => screen.getByRole('button', { name: 'Autres gestes de la facture F1' })
const entree = (nom: string) => screen.getByRole('menuitem', { name: nom })
const rect = (top: number, height: number, w = 40): DOMRect => ({ top, bottom: top + height, left: 0, right: w, width: w, height, x: 0, y: top, toJSON: () => ({}) })

/** Les rectangles de l'écran : le panneau (role menu), la barre du bas (`.nav-groupes`), et tout le reste (le bouton). */
function ecran(rects: { panneau: DOMRect; bouton: () => DOMRect; barre?: DOMRect }) {
  return vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.getAttribute('role') === 'menu') return rects.panneau
    if (this.classList.contains('nav-groupes')) return rects.barre ?? rect(0, 0)
    return rects.bouton()
  })
}

describe('MenuDeLigne', () => {
  it('fermé d’abord ; le bouton dit son rôle ; un clic ouvre et place le focus sur la première entrée', () => {
    monter()
    expect(ouvreur().getAttribute('aria-haspopup')).toBe('menu')
    expect(ouvreur().getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(ouvreur())
    expect(ouvreur().getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('menu')).toBeTruthy()
    expect(document.activeElement).toBe(entree('Avoir'))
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

  // Relecture adverse du 04/12/2026 : `disabled` retirait l'entrée du parcours au clavier, et sa raison ne vivait qu'en `title`.
  it('une entrée refusée reste atteignable, sa raison écrite sous elle et décrite ; elle ne part pas ; une active part, ferme et rend le focus', () => {
    const entrees = monter()
    fireEvent.click(ouvreur())
    const refusee = entree('Relancer') as HTMLButtonElement
    expect(refusee.disabled).toBe(false)
    expect(refusee.getAttribute('aria-disabled')).toBe('true')
    const decrite = document.getElementById(refusee.getAttribute('aria-describedby') ?? '')
    expect(decrite?.textContent).toBe('Rien à relancer')
    expect(refusee.contains(decrite)).toBe(true)
    fireEvent.click(refusee)
    expect(entrees[1].onClick).not.toHaveBeenCalled()
    expect(screen.getByRole('menu')).toBeTruthy()
    expect(entree('Avoir').getAttribute('aria-describedby')).toBeNull()
    fireEvent.click(entree('Avoir'))
    expect(entrees[0].onClick).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(ouvreur())
  })

  it('au clavier : Flèche bas et haut en boucle sur toutes les entrées (la refusée comprise), Début, Fin', () => {
    monter()
    fireEvent.click(ouvreur())
    const menu = screen.getByRole('menu')
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(entree('Relancer'))
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(entree('Envoyer par e-mail'))
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(entree('Avoir'))
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(entree('Envoyer par e-mail'))
    fireEvent.keyDown(document.activeElement!, { key: 'Home' })
    expect(document.activeElement).toBe(entree('Avoir'))
    fireEvent.keyDown(document.activeElement!, { key: 'End' })
    expect(document.activeElement).toBe(entree('Envoyer par e-mail'))
    expect(menu.isConnected).toBe(true)
  })

  it('le focus qui quitte le composant ferme le menu ; vers une entrée, ou sans destination, il reste', () => {
    monter()
    fireEvent.click(ouvreur())
    fireEvent.focusOut(entree('Avoir'), { relatedTarget: entree('Relancer') })
    expect(screen.queryByRole('menu')).not.toBeNull()
    fireEvent.focusOut(entree('Avoir'), { relatedTarget: null })
    expect(screen.queryByRole('menu')).not.toBeNull()
    fireEvent.focusOut(entree('Avoir'), { relatedTarget: screen.getByRole('button', { name: 'dehors' }) })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('un défilement qui ne déplace pas le bouton (le recalage d’iOS) ne ferme rien ; un qui le déplace ferme', () => {
    let haut = 300
    const spy = ecran({ panneau: rect(0, 100, 200), bouton: () => rect(haut, 30) })
    try {
      monter()
      fireEvent.click(ouvreur())
      act(() => { window.dispatchEvent(new Event('scroll')) })
      expect(screen.queryByRole('menu')).not.toBeNull()
      haut = 260
      act(() => { window.dispatchEvent(new Event('scroll')) })
      expect(screen.queryByRole('menu')).toBeNull()
    } finally {
      spy.mockRestore()
    }
  })

  it('près du bas de l’écran, le panneau remonte au-dessus du bouton au lieu d’être rogné', () => {
    const spy = ecran({ panneau: rect(0, 150, 200), bouton: () => rect(window.innerHeight - 40, 30) })
    try {
      monter()
      fireEvent.click(ouvreur())
      const haut = Number.parseFloat((screen.getByRole('menu') as HTMLElement).style.top)
      expect(haut).toBe(window.innerHeight - 40 - 6 - 150)
    } finally {
      spy.mockRestore()
    }
  })

  // Relecture adverse du 04/12/2026 : ouvert à 70–200 px du bas d'un téléphone, il tenait dans la fenêtre mais ses dernières
  // entrées glissaient sous la barre du bas, fixée par-dessus.
  it('au-dessus de la barre du bas d’un téléphone (fixée, affichée), le panneau remonte ; une barre dans le flux ne compte pas', () => {
    const H = window.innerHeight
    const bouton = rect(H - 150, 30) // le bas du bouton à 120 px du bas ; 6 + 100 tiennent dans la fenêtre, pas au-dessus de la barre
    for (const [position, attendu] of [['fixed', H - 150 - 6 - 100], ['static', H - 120 + 6]] as const) {
      const spy = ecran({ panneau: rect(0, 100, 200), bouton: () => bouton, barre: rect(H - 64, 64, 400) })
      try {
        monter(undefined, <div className="nav-groupes" style={{ position }}>onglets</div>)
        fireEvent.click(ouvreur())
        expect(Number.parseFloat((screen.getByRole('menu') as HTMLElement).style.top), position).toBe(attendu)
      } finally {
        spy.mockRestore()
        cleanup()
      }
    }
  })

  it('assez de place sous le bouton : le panneau reste dessous', () => {
    const spy = ecran({ panneau: rect(0, 100), bouton: () => rect(20, 30) })
    try {
      monter()
      fireEvent.click(ouvreur())
      expect(Number.parseFloat((screen.getByRole('menu') as HTMLElement).style.top)).toBe(20 + 30 + 6)
    } finally {
      spy.mockRestore()
    }
  })

  // Le panneau prenait le z-index 30 de `.options-menu`, sous la barre du bas (40) et la bulle de l'assistant (45).
  it('le panneau s’empile au-dessus des barres du bas et de la bulle de l’assistant, sous les voiles', () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const zDe = (selecteur: string): number[] => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => m[1].split(',').map((s) => s.trim()).includes(selecteur))
      .flatMap((m) => [...m[2].matchAll(/z-index:\s*(\d+)/g)].map((z) => Number(z[1])))
    const panneau = zDe('.menu-de-ligne-panneau')
    expect(panneau).toHaveLength(1)
    const dessous = ['.nav-groupes', '.sidebar nav', '.assistant-bouton', '.panneau-droit', '.options-menu'].flatMap(zDe)
    expect(dessous.length).toBeGreaterThanOrEqual(5)
    expect(panneau[0]).toBeGreaterThan(Math.max(...dessous))
    expect(panneau[0]).toBeLessThan(Math.min(...zDe('.facture-apercu-voile')))
  })

  it('sans entrée, le bouton « … » n’existe pas', () => {
    monter([])
    expect(screen.queryByRole('button', { name: /Autres gestes/ })).toBeNull()
  })

  // Relecture d'usage du 04/12/2026, à 390 px : repliée en fiche, la rangée des gestes donne toute la largeur à chaque bouton, et
  // « … » seul y faisait une ligne entière muette. Ses mots ne paraissent que là ; ailleurs, « … » seul, comme hier.
  it('« Autres gestes » se lit dans une fiche repliée, jamais sur la ligne d’un tableau ; le nom du bouton ne change pas', () => {
    monter()
    const texte = ouvreur().querySelector('.menu-de-ligne-texte')
    expect(texte?.textContent?.trim()).toBe('Autres gestes')
    expect(texte?.getAttribute('aria-hidden')).toBe('true')
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(css).toMatch(/^\.menu-de-ligne-texte \{ display: none; \}$/m)
    const repli = css.slice(css.indexOf('@container tableau (max-width: 860px)'))
    expect(repli).toMatch(/\.table-empilable \.gestes-ligne \.menu-de-ligne-texte \{ display: inline; \}/)
  })
})
