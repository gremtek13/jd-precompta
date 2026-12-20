import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RecettesDAvantLaReprise from './RecettesDAvantLaReprise'
import { REFUS_SANS_PREMIERE_ANNEE, refusDuGel, type LectureDesRecettesDAvantLaReprise, type RecetteDAvantLaReprise } from '../../lib/recettesDAvantLaReprise'

// LES RECETTES D'AVANT LA REPRISE, À L'ÉCRAN (SORTIE151-Q1 (A)) — l'état LEVÉ du drapeau : l'onglet Immobilisations ne monte ce
// composant que sous `RECETTES_D_AVANT_LA_REPRISE_PREVUES` (baissé, `avantLaReprise` n'est pas lue et rien ne se monte). Ce que garde
// ce test : les deux années, le refus de la garde dit avant le clic, ce que chaque geste envoie (la version lue pour une correction et
// un retrait), son verrou, la relecture attendue avant de relâcher, et aucun geste sur une lecture partielle ou illisible. Données
// FICTIVES.
const faux = vi.hoisted(() => ({
  ecrites: [] as { table: string; op: string; valeur: unknown; filtres: [string, unknown][] }[],
  rendu: { data: { id: 'r-1' } as unknown, error: null as unknown },
  retenue: null as Promise<void> | null,
  relacher: null as (() => void) | null,
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const op = { table, op: '', valeur: undefined as unknown, filtres: [] as [string, unknown][] }
      const c = {
        insert: (v: unknown) => { op.op = 'insert'; op.valeur = v; return c },
        update: (v: unknown) => { op.op = 'update'; op.valeur = v; return c },
        delete: () => { op.op = 'delete'; return c },
        eq: (k: string, v: unknown) => { op.filtres.push([k, v]); return c },
        select: () => c,
        maybeSingle: () => {
          faux.ecrites.push(op)
          return (faux.retenue ?? Promise.resolve()).then(() => faux.rendu)
        },
      }
      return c
    },
  },
}))

const ligne = (annee: number, centimes: number): RecetteDAvantLaReprise => ({
  id: `r-${annee}`, dossier_id: 'd1', annee, recettes_centimes: centimes, cree_par: null, cree_le: '2026-12-20T10:00:00Z',
  modifiee_le: `2026-12-20T10:00:0${annee % 10}Z`,
})
const lues = (premiere: number | null, lignes: RecetteDAvantLaReprise[]): Exclude<LectureDesRecettesDAvantLaReprise, { etat: 'absentes' }> =>
  ({ dossierId: 'd1', etat: 'lues', premiereAnneeTenue: premiere, lignes })

let relire: ReturnType<typeof vi.fn<() => Promise<void>>>
const monter = (lecture: Exclude<LectureDesRecettesDAvantLaReprise, { etat: 'absentes' }>, o: { anneesValidees?: number[]; gestesRetenus?: string | null } = {}) =>
  render(<RecettesDAvantLaReprise dossierId="d1" lecture={lecture} anneesValidees={o.anneesValidees ?? []}
    gestesRetenus={o.gestesRetenus ?? null} relire={relire} />)

beforeEach(() => {
  faux.ecrites = []
  faux.rendu = { data: { id: 'r-1' }, error: null }
  faux.retenue = null
  relire = vi.fn(async () => {})
})
afterEach(() => { vi.restoreAllMocks() })

describe('les recettes d’avant la reprise, à l’écran', () => {
  it('les deux années qui précèdent la première année tenue : une dite, une à dire', () => {
    monter(lues(2025, [ligne(2023, 6_000_000)]))
    expect(screen.getByText(/Recettes de 2023 : 60\s000,00\s€/)).toBeTruthy()
    expect(screen.getByText('Recettes de 2024 : non dites')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Corriger' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Retirer' })).toBeTruthy()
  })

  it('« Enregistrer » pose les recettes de l’année en centimes, une fois pour deux clics, la relecture attendue avant de relâcher', async () => {
    let relacher!: () => void
    faux.retenue = new Promise<void>((r) => { relacher = r })
    monter(lues(2025, []))
    fireEvent.change(screen.getByLabelText('Recettes de 2024 (€)'), { target: { value: '80 000,50' } })
    const bouton = screen.getAllByRole('button', { name: 'Enregistrer' })[1]
    act(() => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(faux.ecrites).toHaveLength(1)
    expect(faux.ecrites[0]).toEqual({ table: 'recettes_d_avant_la_reprise', op: 'insert',
      valeur: { dossier_id: 'd1', annee: 2024, recettes_centimes: 8_000_050 }, filtres: [] })
    await act(async () => { relacher() })
    expect(relire).toHaveBeenCalledTimes(1)
  })

  it('« Corriger » et « Retirer » ne partent que sur la version lue ; le retrait après une confirmation qui nomme', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter(lues(2025, [ligne(2023, 6_000_000)]))
    fireEvent.change(screen.getByLabelText('Recettes de 2023 (€)'), { target: { value: '61000' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Corriger' })) })
    expect(faux.ecrites[0]).toEqual({ table: 'recettes_d_avant_la_reprise', op: 'update', valeur: { recettes_centimes: 6_100_000 },
      filtres: [['id', 'r-2023'], ['dossier_id', 'd1'], ['modifiee_le', '2026-12-20T10:00:03Z']] })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retirer' })) })
    expect(confirmer.mock.calls[0][0]).toMatch(/^Retirer les recettes de 2023 \(60\s000,00\s€\) \?/)
    expect(faux.ecrites[1]).toEqual({ table: 'recettes_d_avant_la_reprise', op: 'delete', valeur: undefined,
      filtres: [['id', 'r-2023'], ['dossier_id', 'd1'], ['modifiee_le', '2026-12-20T10:00:03Z']] })
    expect(relire).toHaveBeenCalledTimes(2)
  })

  it('une ligne changée depuis sa lecture, ou refusée : rien n’est écrit, c’est dit, et l’onglet se relit', async () => {
    faux.rendu = { data: null, error: null }
    monter(lues(2025, []))
    fireEvent.change(screen.getByLabelText('Recettes de 2023 (€)'), { target: { value: '1' } })
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Enregistrer' })[0]) })
    expect(screen.getByRole('alert').textContent).toMatch(/^Les recettes de 2023 ont changé depuis leur lecture, ou la base les a refusées/)
    expect(relire).toHaveBeenCalledTimes(1)
  })

  it('une saisie vide ou illisible se dit et ne part pas', async () => {
    monter(lues(2025, []))
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Enregistrer' })[0]) })
    expect(faux.ecrites).toHaveLength(0)
    expect(screen.getByRole('alert').textContent).toMatch(/case AD/)
  })

  it('une année gelée : le refus de la garde dit avant le clic, ni champ ni bouton', () => {
    monter(lues(2024, [ligne(2022, 5)]), { anneesValidees: [2024] })
    expect(screen.getByText(refusDuGel(2022, 'corriger'))).toBeTruthy()
    expect(screen.queryByLabelText('Recettes de 2022 (€)')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Corriger' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Retirer' })).toBeNull()
    // L'autre année, que 2025 lit encore, s'offre.
    expect(screen.getByLabelText('Recettes de 2023 (€)')).toBeTruthy()
  })

  it('sans première année tenue, illisibles, ou sur une lecture partielle de l’onglet : aucun geste', () => {
    const { unmount } = monter(lues(null, []))
    expect(screen.getByText(REFUS_SANS_PREMIERE_ANNEE)).toBeTruthy()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    unmount()
    const second = monter({ dossierId: 'd1', etat: 'illisibles', motif: 'refusée' })
    expect(screen.getByText(/ne se lisent pas \(refusée\)/)).toBeTruthy()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    second.unmount()
    monter(lues(2025, [ligne(2023, 5)]), { gestesRetenus: 'Les immobilisations sont lues en partie.' })
    expect(screen.getByText('Les immobilisations sont lues en partie.')).toBeTruthy()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })
})
