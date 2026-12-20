import { render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { motsDuCabinet } from '../lib/espaceVentes'
import LicencesDesComposants from './LicencesDesComposants'

// « LICENCES DES COMPOSANTS » (HEIC-Q4), dans chaque espace : ce qu'aucun calcul pur ne voit — le fichier réellement importé
// (`?raw`) rendu, la version du paquet épinglé à l'écran, les liens vers des fichiers statiques (jamais des routes), aucun appel
// réseau au montage, et les mots de chaque espace.

const VERSION = (JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../package.json'), 'utf8')) as { dependencies: Record<string, string> }).dependencies['libheif-js']

afterEach(() => { vi.restoreAllMocks() })

describe.each(['cabinet', 'client'] as const)('la page dans l’espace %s', (espace) => {
  it('dit le composant, sa version épinglée, sa licence, qu’il est servi tel quel dans un fichier séparé', () => {
    render(<LicencesDesComposants espace={espace} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Licences des composants' })).toBeTruthy()
    const section = screen.getByRole('region', { name: `libheif-js ${VERSION}` })
    expect(within(section).getByText(/GNU Lesser General Public License, version 3 \(LGPL-3\.0\)/)).toBeTruthy()
    expect(section.textContent).toContain('servi tel quel, sans modification, dans un fichier séparé')
    expect(section.textContent).toMatch(/libheif \d+\.\d+\.\d+/)
    expect(section.textContent).toMatch(/libde265 \d+\.\d+\.\d+/)
  })

  it('des liens ordinaires vers les quatre textes servis, sous /licences/, jamais des routes du routeur', () => {
    render(<LicencesDesComposants espace={espace} />)
    const liens = within(screen.getByRole('region', { name: 'Les textes servis avec l’application' })).getAllByRole('link')
    expect(liens.map((a) => a.getAttribute('href'))).toEqual([
      '/licences/COMPOSANTS.txt', '/licences/LGPL-3.0.txt', '/licences/GPL-3.0.txt', '/licences/DEPENDANCES.md',
    ])
    for (const a of liens) expect(a.getAttribute('rel')).toContain('noopener')
  })

  it('aucun appel réseau au montage', () => {
    const appel = vi.spyOn(globalThis, 'fetch')
    render(<LicencesDesComposants espace={espace} />)
    expect(appel).not.toHaveBeenCalled()
  })
})

describe('les mots de chaque espace', () => {
  it('le client est tutoyé, sans aucune forme du cabinet', () => {
    render(<LicencesDesComposants espace="client" />)
    const texte = document.body.textContent ?? ''
    expect(texte).toContain('Tu trouveras')
    expect(motsDuCabinet(texte)).toEqual([])
  })
  it('le cabinet est vouvoyé, sans tutoiement', () => {
    render(<LicencesDesComposants espace="cabinet" />)
    const texte = document.body.textContent ?? ''
    expect(texte).toContain('Vous trouverez')
    expect(texte).not.toMatch(/\b(tu|ton|ta|tes|toi)\b/i)
  })
})

describe('un fichier des mentions qui ne se lit plus', () => {
  it('lève au rendu : la page ne tait jamais la licence d’un composant (le test le voit avant tout déploiement)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<LicencesDesComposants espace="cabinet" texte={'== libheif-js 1.23.5 ==\n'} />)).toThrow(/Paquet npm/)
  })
})
