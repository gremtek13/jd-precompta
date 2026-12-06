import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ClientHome from './ClientHome'
import { motsDuCabinet } from '../lib/espaceVentes'
import type { DroitsAcces } from '../lib/droitsAcces'

// LES CINQ ENTRÉES DE GESTION SUR L'ACCUEIL (B3a, B5, B8, LM6 ; en production le 03/12/2026) : sur téléphone, la barre du bas ne porte
// aucune d'elles (`nav-hors-barre-du-bas`, Layout.tsx : quinze entrées ne tiennent pas à 390 px, le banc `client` en relevait 22 fautes),
// et l'accueil, qui cache cette barre, en tient lieu par ses tuiles. Chacune sous la même garde que son entrée et sa route : « Mes demandes »
// à tout client, « Mes documents » et « Mes lettres de mission » sous « Documents », « Mes achats » sous « Achats », « Mes notes de frais »
// sous « Achats » ou « Notes de frais ». Aux mots du client : tutoiement, aucun onglet.

const faux = vi.hoisted(() => ({ droits: {} as Record<string, unknown> }))

vi.mock('../lib/depot', () => ({ deposerFichier: vi.fn() }))

// B6c (297) : la portée des lectures — la case « Dossier » relue à la base — se joue dans ClientHome.lecturesResserrees.test.tsx
// et ClientUpload.lecturesResserrees.test.tsx ; ici, celle d'un accès « Dossier », comme chaque accès de la production.
vi.mock('../lib/lecturesDuClientLecture', async (importOriginal) => {
  const DOSSIER_ENTIER = { etat: 'dossier' as const }
  return { ...await importOriginal<typeof import('../lib/lecturesDuClientLecture')>(), usePorteeDesLectures: () => DOSSIER_ENTIER }
})

vi.mock('./AccueilVentesClient', () => ({ default: () => null }))
vi.mock('../lib/supabase', () => ({
  supabase: {
    from: () => {
      const chaine: Record<string, unknown> = {}
      Object.assign(chaine, {
        select: () => chaine,
        eq: () => chaine,
        order: () => chaine,
        range: () => chaine,
        maybeSingle: () => Promise.resolve({ data: { id: 'x', nom: 'Dossier fictif' }, error: null }),
        then: (suite: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: 0 }).then(suite),
      })
      return chaine
    },
    rpc: (nom: string) => {
      const reponse = async () => (nom === 'couverture_du_releve' || nom === 'pieces_jointes_ecartees_du_client'
        ? { data: [], error: null, count: null, status: 200, statusText: '' }
        : { data: null, error: { message: `fonction inattendue : ${nom}` }, count: null, status: 404, statusText: '' })
      return { then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => reponse().then(suite, echec) }
    },
  },
}))
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ dossierActifId: 'dossier-a', prenom: null, mesSocietes: [], droitsParDossier: faux.droits }),
}))

const AUCUN: DroitsAcces = {
  ventes: false, banque: false, caisse: false, comptes: false, achats: false, frais: false, documents: false, dossier: false,
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-10-17T10:00:00Z')) })
afterEach(() => { vi.useRealTimers() })

async function monter(droits: Partial<DroitsAcces>) {
  faux.droits = { 'dossier-a': { ...AUCUN, ...droits } }
  render(<MemoryRouter><ClientHome /></MemoryRouter>)
  await screen.findByText('Ce qu’il reste à envoyer')
}

const tuile = (libelle: string) => screen.queryByRole('link', { name: new RegExp(`^${libelle}`) })

describe('ClientHome — les tuiles des cinq entrées de gestion', () => {
  it('sans aucune case : « Mes demandes » seule, qui est ouverte à tout accès', async () => {
    await monter({})
    expect(tuile('Mes demandes')?.getAttribute('href')).toBe('/mes-demandes')
    for (const absente of ['Mes documents', 'Mes lettres de mission', 'Mes achats', 'Mes notes de frais']) expect(tuile(absente)).toBeNull()
  })

  it('« Documents » ouvre « Mes documents » et « Mes lettres de mission », rien d’autre', async () => {
    await monter({ documents: true })
    expect(tuile('Mes documents')?.getAttribute('href')).toBe('/mes-documents')
    expect(tuile('Mes lettres de mission')?.getAttribute('href')).toBe('/mes-lettres-de-mission')
    expect(tuile('Mes achats')).toBeNull()
    expect(tuile('Mes notes de frais')).toBeNull()
  })

  it('« Achats » ouvre « Mes achats » et « Mes notes de frais » ; « Notes de frais » seule, ses notes', async () => {
    await monter({ achats: true })
    expect(tuile('Mes achats')?.getAttribute('href')).toBe('/mes-achats')
    expect(tuile('Mes notes de frais')?.getAttribute('href')).toBe('/mes-notes-de-frais')
    expect(tuile('Mes documents')).toBeNull()
  })

  it('« Notes de frais » seule n’ouvre pas « Mes achats »', async () => {
    await monter({ frais: true })
    expect(tuile('Mes notes de frais')?.getAttribute('href')).toBe('/mes-notes-de-frais')
    expect(tuile('Mes achats')).toBeNull()
  })

  it('aux mots du client : tutoiement, aucun onglet', async () => {
    await monter({ achats: true, frais: true, documents: true })
    for (const l of ['Mes documents', 'Mes lettres de mission', 'Mes demandes', 'Mes achats', 'Mes notes de frais']) {
      const t = tuile(l)
      expect(t, l).not.toBeNull()
      expect(motsDuCabinet(t?.textContent ?? ''), l).toEqual([])
    }
  })
})
