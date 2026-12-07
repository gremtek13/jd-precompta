import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LectureDesLettres } from '../lib/lettresDeMissionLecture'
import DossiersSansLettreDuCabinet from './DossiersSansLettreDuCabinet'
import '../test/ecrans'

// OEC9-Q3 (A) : la ligne du tableau de bord qui compte les dossiers sans lettre de mission en vigueur. Données FICTIVES.
const K = 'c0000000-0000-4000-8000-000000000001'
const etat: { lecture: LectureDesLettres | null; appels: [string, boolean][] } = { lecture: null, appels: [] }
vi.mock('../lib/lettresDeMissionLecture', () => ({
  useLettresDuCabinet: (dossierId: string, actif: boolean) => { etat.appels.push([dossierId, actif]); return actif ? etat.lecture : null },
}))

const lue = (clients: { id: string; nom: string }[]): LectureDesLettres => ({
  etat: 'lue', dossierId: K, modeles: [], lettres: [], documents: [], identiteDuCabinet: { siret: null, adresse: null },
  clients: clients.map((c) => ({ ...c, adresse: null })),
})
const monter = (actif = true) => render(
  <MemoryRouter><DossiersSansLettreDuCabinet dossiersDuCabinet={[K]} actif={actif} className="x" /></MemoryRouter>,
)

beforeEach(() => { etat.lecture = null; etat.appels = [] })
afterEach(() => { vi.restoreAllMocks() })

describe('DossiersSansLettreDuCabinet (OEC9-Q3 (A))', () => {
  it('compte les dossiers sans lettre et mène à l’écran des lettres', () => {
    etat.lecture = lue([{ id: 'a', nom: 'Alpha fictif' }, { id: 'b', nom: 'Bêta fictif' }])
    monter()
    expect(screen.getByTestId('dossiers-sans-lettre').textContent).toMatch(/^2 dossiers sans lettre de mission en vigueur aujourd’hui/)
    expect(screen.getByRole('link', { name: 'Voir les lettres de mission' }).getAttribute('href')).toBe(`/dossiers/${K}/informations`)
  })

  it('se tait sur zéro, avant le retour de la lecture, et inactive', () => {
    etat.lecture = lue([])
    const { unmount } = monter()
    expect(screen.queryByTestId('dossiers-sans-lettre')).toBeNull()
    unmount()
    etat.lecture = null
    const second = monter()
    expect(screen.queryByTestId('dossiers-sans-lettre')).toBeNull()
    second.unmount()
    etat.lecture = lue([{ id: 'a', nom: 'Alpha fictif' }])
    monter(false)
    expect(screen.queryByTestId('dossiers-sans-lettre')).toBeNull()
    expect(etat.appels.at(-1)).toEqual([K, false])
  })

  it('illisible, le dit sans rien compter', () => {
    etat.lecture = { etat: 'illisible', dossierId: K, motif: 'refus fictif' }
    monter()
    const ligne = screen.getByTestId('dossiers-sans-lettre')
    expect(ligne.textContent).toContain('n’ont pas pu être lues')
    expect(ligne.getAttribute('title')).toBe('refus fictif')
    expect(ligne.textContent).not.toMatch(/\d dossier/)
  })
})
