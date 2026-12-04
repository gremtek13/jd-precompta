import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import BarreDossiers from './BarreDossiers'
import { FournisseurDuModeDuDossier, usePublierLeModeDuDossier } from '../context/ModeDuDossierOuvert'
import type { ModeComptable } from '../lib/types'

// LIB-Q4 (A), 04/12/2026 : LA BARRE LATÉRALE NOMME L'ÉCRAN BILAN SELON LE MODE DU DOSSIER OUVERT. Elle ne lit pas le dossier :
// la page du dossier publie le mode qu'elle a lu, avec son identifiant (context/ModeDuDossierOuvert.tsx). En trésorerie,
// « Situation de clôture » ; en engagement, « Bilan » ; et « Bilan » tant que rien n'est publié pour CE dossier — jamais le mode
// d'un autre dossier. Le lien mène toujours à `/dossiers/:id/bilan`.

// La barre latérale lit les dossiers au cabinet par la base : elle les reçoit ici, déjà lus.
vi.mock('../lib/supabase', () => ({ supabase: {} }))

afterEach(() => { cleanup(); localStorage.clear() })

// La page du dossier, réduite à son geste de publication.
function Page({ dossierId, mode }: { dossierId: string; mode: ModeComptable | null }) {
  usePublierLeModeDuDossier(dossierId, mode)
  return null
}

function rendu(page: { dossierId: string; mode: ModeComptable | null } | null) {
  return render(
    <MemoryRouter>
      <FournisseurDuModeDuDossier>
        <BarreDossiers
          dossiers={[{ id: 'd1', nom: 'Dossier fictif' }, { id: 'd2', nom: 'Autre dossier fictif' }]} dossiersDuCabinet={new Set()}
          motifDesignation={null} chargement={false} motif={null} recherche="" dossierOuvertId="d1" ongletActif="bilan" reduite={false}
        />
        {page && <Page dossierId={page.dossierId} mode={page.mode} />}
      </FournisseurDuModeDuDossier>
    </MemoryRouter>,
  )
}

const lienDuBilan = () => document.querySelector<HTMLAnchorElement>('a.barre-lien[href="/dossiers/d1/bilan"]')

describe('la barre latérale — l’écran Bilan selon le mode du dossier ouvert', () => {
  it('en trésorerie : « Situation de clôture », qui mène à l’écran bilan', () => {
    rendu({ dossierId: 'd1', mode: 'tresorerie' })
    expect(screen.getByRole('link', { name: 'Situation de clôture' }).getAttribute('href')).toBe('/dossiers/d1/bilan')
    expect(screen.queryByRole('link', { name: 'Bilan' })).toBeNull()
  })

  it('en engagement : « Bilan »', () => {
    rendu({ dossierId: 'd1', mode: 'engagement' })
    expect(lienDuBilan()?.textContent).toBe('Bilan')
  })

  it('le mode pas encore lu, rien de publié, ou le mode d’un autre dossier : « Bilan »', () => {
    for (const page of [{ dossierId: 'd1', mode: null }, null, { dossierId: 'd2', mode: 'tresorerie' as const }]) {
      rendu(page)
      expect(lienDuBilan()?.textContent).toBe('Bilan')
      cleanup()
    }
  })

  it('la page partie, son mode est retiré : « Bilan »', () => {
    const { rerender } = rendu({ dossierId: 'd1', mode: 'tresorerie' })
    expect(lienDuBilan()?.textContent).toBe('Situation de clôture')
    rerender(
      <MemoryRouter>
        <FournisseurDuModeDuDossier>
          <BarreDossiers
            dossiers={[{ id: 'd1', nom: 'Dossier fictif' }, { id: 'd2', nom: 'Autre dossier fictif' }]} dossiersDuCabinet={new Set()}
            motifDesignation={null} chargement={false} motif={null} recherche="" dossierOuvertId="d1" ongletActif="bilan" reduite={false}
          />
        </FournisseurDuModeDuDossier>
      </MemoryRouter>,
    )
    expect(lienDuBilan()?.textContent).toBe('Bilan')
  })
})
