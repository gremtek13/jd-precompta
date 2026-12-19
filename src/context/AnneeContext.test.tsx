import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ValeurAnnee } from '../components/AnneeTabs'
import { AnneeProvider, useAnnee } from './AnneeContext'

// L'EXERCICE QUE PERSONNE N'A CHOISI (relecture adverse du 19/12/2026) : il suit le défaut de DossierDetail tant qu'il est
// « toutes », puis garde le PREMIER défaut numérique atteint — le défaut, qui dépend des clôtures et des exercices validés relus
// à chaque changement d'onglet, ne fait plus sauter l'exercice sous les mains du cabinet.
function Sonde() {
  const { annee, setAnnee } = useAnnee()
  return (
    <>
      <p data-testid="annee">{String(annee)}</p>
      <button type="button" onClick={() => setAnnee('toutes')}>Toutes</button>
    </>
  )
}

const monter = (defaut: ValeurAnnee) => render(<AnneeProvider defaut={defaut}><Sonde /></AnneeProvider>)
const lue = () => screen.getByTestId('annee').textContent

describe('AnneeProvider — le défaut suivi puis gardé', () => {
  it('un défaut d’abord numérique ne bouge plus : 2025, puis 2025 validé (défaut 2026), reste 2025', () => {
    const { rerender } = monter(2025)
    expect(lue()).toBe('2025')
    rerender(<AnneeProvider defaut={2026}><Sonde /></AnneeProvider>)
    expect(lue()).toBe('2025')
  })

  it('le cas d’hier : « toutes » pendant le chargement, puis 2025 ; puis 2025 validé (défaut 2026), reste 2025', () => {
    const { rerender } = monter('toutes')
    expect(lue()).toBe('toutes')
    rerender(<AnneeProvider defaut={2025}><Sonde /></AnneeProvider>)
    expect(lue()).toBe('2025')
    rerender(<AnneeProvider defaut={2026}><Sonde /></AnneeProvider>)
    expect(lue()).toBe('2025')
    // Revenu à « toutes » (plus aucune année lue), l'exercice gardé reste aussi.
    rerender(<AnneeProvider defaut="toutes"><Sonde /></AnneeProvider>)
    expect(lue()).toBe('2025')
  })

  it('un « Toutes » choisi à la main reste, quel que soit le défaut', () => {
    const { rerender } = monter(2025)
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Toutes' })) })
    expect(lue()).toBe('toutes')
    rerender(<AnneeProvider defaut={2026}><Sonde /></AnneeProvider>)
    expect(lue()).toBe('toutes')
  })

  it('un autre dossier (une autre clé) repart du défaut', () => {
    const { rerender } = monter(2025)
    rerender(<AnneeProvider key="autre" defaut={2026}><Sonde /></AnneeProvider>)
    expect(lue()).toBe('2026')
  })
})
