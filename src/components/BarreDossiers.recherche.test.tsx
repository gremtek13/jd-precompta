import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import BarreDossiers from './BarreDossiers'
import { FournisseurDuModeDuDossier } from '../context/ModeDuDossierOuvert'

// COQUE#1 (relecture adverse du 26/12/2026) : la recherche de la barre latérale ne cherche que parmi les AUTRES dossiers (le
// dossier ouvert est à part, en tête). Quand aucun autre ne correspond, « Aucun dossier ne correspond » se lisait sous le dossier
// ouvert qui, lui, correspondait. Données FICTIVES.
vi.mock('../lib/supabase', () => ({ supabase: {} }))

afterEach(() => { cleanup(); localStorage.clear() })

function rendu(recherche: string, dossierOuvertId: string | null) {
  return render(
    <MemoryRouter>
      <FournisseurDuModeDuDossier>
        <BarreDossiers
          dossiers={[{ id: 'd1', nom: 'Cabinet fictif Martin' }, { id: 'd2', nom: 'Dossier fictif Durand' }]} dossiersDuCabinet={new Set()}
          motifDesignation={null} chargement={false} motif={null} recherche={recherche} dossierOuvertId={dossierOuvertId}
          ongletActif={dossierOuvertId ? 'checklist' : null} reduite={false}
        />
      </FournisseurDuModeDuDossier>
    </MemoryRouter>,
  )
}

describe('la barre latérale — une recherche sans autre dossier qui corresponde', () => {
  it('un dossier ouvert qui correspond : « Aucun autre dossier ne correspond », jamais « aucun dossier »', () => {
    rendu('Martin', 'd1')
    expect(screen.getAllByText('Cabinet fictif Martin').length).toBeGreaterThan(0)
    expect(screen.getByText('Aucun autre dossier ne correspond à « Martin ».')).toBeTruthy()
    expect(screen.queryByText(/Aucun dossier ne correspond/)).toBeNull()
  })

  it('sans dossier ouvert : « Aucun dossier ne correspond », comme hier', () => {
    rendu('Personne', null)
    expect(screen.getByText('Aucun dossier ne correspond à « Personne ».')).toBeTruthy()
  })

  it('un autre dossier qui correspond : aucune phrase de vide', () => {
    rendu('Durand', 'd1')
    expect(screen.getByText('Dossier fictif Durand')).toBeTruthy()
    expect(screen.queryByText(/ne correspond à/)).toBeNull()
  })
})
