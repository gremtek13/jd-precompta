import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ModulesDeVotreCabinet from './ModulesDeVotreCabinet'
import AvisDuModuleFerme from './AvisDuModuleFerme'
import { EN_LECTURE, ModulesFournis, type EtatDesModules } from '../context/ModulesOuverts'
import { LIBELLES_DES_MODULES, MODULES_OPTIONNELS, TOUS_LES_MODULES } from '../lib/modulesDuCabinet'
import { typo } from '../lib/typographie'
import { PHRASE_ILLISIBLE, phraseDuModuleFerme, phraseDuModuleIllisible, QUI_OUVRE_UN_MODULE } from '../lib/moduleFerme'

// NEUF-Q2 (A), 02/12/2026 : la carte en lecture seule du chef du cabinet, et l'avis d'un onglet ou d'une section fermés, sur
// l'état que la coque a lu — aucune lecture ici (aucun client Supabase n'est simulé : une lecture lèverait).

const SOCLE: EtatDesModules = { etat: 'lus', ouverts: [] }
const TOUT: EtatDesModules = { etat: 'lus', ouverts: TOUS_LES_MODULES }
const ILLISIBLE: EtatDesModules = { etat: 'illisibles', ouverts: [], motif: 'refusé' }

const carte = (etat: EtatDesModules) => render(<ModulesFournis etat={etat}><ModulesDeVotreCabinet /></ModulesFournis>)
const etatDe = (module: string) => {
  const ligne = document.querySelector(`[data-module="${module}"]`)
  return ligne ? within(ligne as HTMLElement).getByText(/^(Ouvert|Fermé)$/).textContent : null
}

describe('la carte « Modules de votre cabinet »', () => {
  it('au socle seul : les huit modules, chacun « Fermé », et qui les ouvre ; aucun geste', () => {
    carte(SOCLE)
    expect(screen.getByRole('heading', { name: 'Modules de votre cabinet' })).toBeTruthy()
    expect(screen.getByText('Aucun des 8 modules n’est ouvert à votre cabinet.')).toBeTruthy()
    for (const m of MODULES_OPTIONNELS) {
      expect(screen.getByText(LIBELLES_DES_MODULES[m])).toBeTruthy()
      expect(etatDe(m)).toBe('Fermé')
    }
    expect(screen.getByText(QUI_OUVRE_UN_MODULE)).toBeTruthy()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
  })

  it('tout ouvert : chacun « Ouvert »', () => {
    carte(TOUT)
    expect(screen.getByText('Les 8 modules sont ouverts à votre cabinet.')).toBeTruthy()
    for (const m of MODULES_OPTIONNELS) expect(etatDe(m)).toBe('Ouvert')
  })

  it('en partie : chaque module à son état', () => {
    carte({ etat: 'lus', ouverts: ['facturation', 'honoraires'] })
    expect(etatDe('facturation')).toBe('Ouvert')
    expect(etatDe('honoraires')).toBe('Ouvert')
    expect(etatDe('tenue')).toBe('Fermé')
  })

  it('illisible : la carte le dit, sans aucun module dit ouvert ni fermé', () => {
    carte(ILLISIBLE)
    expect(screen.getByText(PHRASE_ILLISIBLE)).toBeTruthy()
    expect(screen.queryByText(/^(Ouvert|Fermé)$/)).toBeNull()
    expect(document.querySelector('[data-module]')).toBeNull()
  })

  it('en lecture : « Chargement… », aucun module affirmé', () => {
    carte(EN_LECTURE)
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByText(/^(Ouvert|Fermé)$/)).toBeNull()
  })
})

describe('l’avis d’un onglet ou d’une section fermés par leur module', () => {
  const avis = (etat: EtatDesModules) =>
    render(<ModulesFournis etat={etat}><AvisDuModuleFerme quoi="La préparation de la CA3" module="tenue" cadre="dossier" /></ModulesFournis>)

  it('au socle seul : le module nommé, et qui l’ouvre', () => {
    avis(SOCLE)
    expect(screen.getByRole('status').textContent).toBe(typo(phraseDuModuleFerme('La préparation de la CA3', 'tenue', 'dossier')))
  })
  it('tout ouvert : rien', () => {
    avis(TOUT)
    expect(screen.queryByRole('status')).toBeNull()
  })
  it('en lecture : rien', () => {
    avis(EN_LECTURE)
    expect(screen.queryByRole('status')).toBeNull()
  })
  it('illisible : l’erreur, sans le dire fermé', () => {
    avis(ILLISIBLE)
    const p = screen.getByRole('status')
    expect(p.textContent).toBe(typo(phraseDuModuleIllisible('La préparation de la CA3', 'tenue', 'dossier')))
    expect(p.className).toBe('error-text')
  })
})
