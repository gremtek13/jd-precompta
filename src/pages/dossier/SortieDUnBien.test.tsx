import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SortieDUnBien from './SortieDUnBien'
import type { SortieEnBase } from '../../lib/sortieDImmobilisationEnBase'
import type { Immobilisation } from '../../lib/types'

// LA SORTIE D'UN BIEN, À L'ÉCRAN (conception 63, SORTIE2) — l'état LEVÉ du drapeau : l'onglet ne monte ce composant que sous
// `SORTIE_D_IMMOBILISATION_PREVUE` (l'état baissé : ImmobilisationsTabSortie.test.tsx). Ce que garde ce test : le calcul et les
// refus dits avant le clic, ce que l'écriture envoie, son verrou, sa ligne relue, et aucun geste sur une lecture partielle ou
// une sortie figée.
const faux = vi.hoisted(() => ({
  ecrites: [] as { table: string; op: string; valeur: unknown; filtres: [string, unknown][] }[],
  rendu: { data: { id: 's-1' } as unknown, error: null as unknown },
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

const VEHICULE: Immobilisation = {
  id: 'v-1', dossier_id: 'd1', piece_id: 'piece-1', nature_id: 'n-vehicule', libelle: 'Véhicule',
  valeur: 30_000, date_acquisition: '2020-12-10', date_mise_en_service: '2020-12-11', duree_annees: 5,
  created_at: '2020-12-10T09:00:00Z',
}
const GARDEE: SortieEnBase = {
  id: 's-1', dossier_id: 'd1', immobilisation_id: 'v-1', nature: 'cession', date_sortie: '2023-06-01', prix: 18_000,
  quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: 9_900, annees_sous_bareme: [], deduits_du_cumul_repris: null,
  modifiee_le: '2023-06-02T10:00:00Z',
}

let relire: ReturnType<typeof vi.fn<() => Promise<void>>>
let fermer: ReturnType<typeof vi.fn<() => void>>
const monter = (o: { sortie?: SortieEnBase | null; anneesValidees?: number[]; gestesRetenus?: string | null } = {}) => render(
  <SortieDUnBien dossierId="d1" bien={VEHICULE} sortie={o.sortie ?? null} sorties={o.sortie ? [o.sortie] : []} immobilisations={[VEHICULE]}
    conditions={{ debutActivite: null, recettes: new Map(), motif: null }} anneesValidees={o.anneesValidees ?? []}
    gestesRetenus={o.gestesRetenus ?? null} relire={relire} fermer={fermer} />,
)
const saisir = (libelle: RegExp, valeur: string) => fireEvent.change(screen.getByLabelText(libelle), { target: { value: valeur } })
const saisirLeBofip = () => {
  saisir(/^Date de sortie/, '2023-06-01')
  saisir(/^Prix de cession/, '18000')
  saisir(/^Base amortissable admise/, '9900')
}

beforeEach(() => {
  faux.ecrites = []
  faux.rendu = { data: { id: 's-1' }, error: null }
  faux.retenue = null
  faux.relacher = null
  relire = vi.fn(() => Promise.resolve())
  fermer = vi.fn()
})
afterEach(() => { vi.restoreAllMocks() })

describe('SortieDUnBien — le calcul et les refus avant le clic', () => {
  it('le calcul du BOFiP s’affiche avant le clic, et le report en CB', () => {
    monter()
    saisirLeBofip()
    const table = screen.getByRole('table', { name: 'Calcul de la sortie de Véhicule' })
    expect(table.textContent).toMatch(/15\s166,67\s€/)
    expect(screen.getAllByText(/^2\s833,33\s€$/).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText(/en CB \(ligne 35\)/)).toBeTruthy()
    // L'étalement non traité (SORTIE-Q10) et les écritures absentes (SORTIE-Q9), toujours dits.
    expect(screen.getByText(/n’est pas traité/)).toBeTruthy()
    expect(screen.getByText(/ne s’écrivent pas encore/)).toBeTruthy()
  })

  it('une date d’un exercice validé se refuse avant le clic, aux mots de la garde', () => {
    monter({ anneesValidees: [2023] })
    saisirLeBofip()
    expect(document.querySelector('[data-refus-de-la-sortie]')?.textContent).toMatch(/sort plus du registre/)
    expect((screen.getByRole('button', { name: 'Sortir du registre' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('SortieDUnBien — l’écriture', () => {
  it('insère la saisie telle qu’elle part, sous un verrou, relit puis ferme', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.retenue = new Promise((r) => { faux.relacher = r })
    monter()
    saisirLeBofip()
    const formulaire = screen.getByRole('form', { name: 'Sortie du registre de Véhicule' })
    act(() => { fireEvent.submit(formulaire); fireEvent.submit(formulaire) })
    expect(faux.ecrites).toHaveLength(1)
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toMatch(/« Véhicule ».*plus-value de 2\s833,33\s€/)
    expect(faux.ecrites[0]).toMatchObject({
      table: 'sorties_d_immobilisations', op: 'insert',
      valeur: {
        dossier_id: 'd1', immobilisation_id: 'v-1', nature: 'cession', date_sortie: '2023-06-01', prix: 18_000,
        quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: 9_900, annees_sous_bareme: [], deduits_du_cumul_repris: null,
      },
    })
    await act(async () => { faux.relacher!() })
    await waitFor(() => expect(fermer).toHaveBeenCalledTimes(1))
    expect(relire).toHaveBeenCalledTimes(1)
  })

  it('aucune ligne rendue : rien n’est écrit, et l’écran le dit sans fermer', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.rendu = { data: null, error: null }
    monter()
    saisirLeBofip()
    fireEvent.submit(screen.getByRole('form', { name: 'Sortie du registre de Véhicule' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/a changé depuis sa lecture, ou la base l’a refusée/)
    expect(relire).not.toHaveBeenCalled()
    expect(fermer).not.toHaveBeenCalled()
  })

  it('un refus de la base se dit', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.rendu = { data: null, error: { message: 'Le bien de cette sortie n’est pas de ce dossier.' } }
    monter()
    saisirLeBofip()
    fireEvent.submit(screen.getByRole('form', { name: 'Sortie du registre de Véhicule' }))
    expect((await screen.findByRole('alert')).textContent).toContain('n’est pas de ce dossier')
  })

  it('la correction retient la version lue, le retrait aussi', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter({ sortie: GARDEE })
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la sortie' }))
    await waitFor(() => expect(fermer).toHaveBeenCalledTimes(1))
    expect(faux.ecrites[0]).toMatchObject({ op: 'delete', table: 'sorties_d_immobilisations' })
    expect(faux.ecrites[0].filtres).toEqual([['id', 's-1'], ['dossier_id', 'd1'], ['modifiee_le', '2023-06-02T10:00:00Z']])
  })
})

describe('SortieDUnBien — aucun geste', () => {
  it('sur une lecture partielle', () => {
    monter({ gestesRetenus: 'Une lecture est partielle (voir plus haut) : aucun geste de sortie. Rechargez la page.' })
    saisirLeBofip()
    expect(screen.queryByRole('button', { name: 'Sortir du registre' })).toBeNull()
    expect(screen.getByText(/aucun geste de sortie/)).toBeTruthy()
  })

  it('sur une sortie de l’exercice validé : ni correction ni retrait', () => {
    monter({ sortie: GARDEE, anneesValidees: [2023] })
    expect(screen.queryByRole('button', { name: 'Corriger la sortie' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Retirer la sortie' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Fermer' })).toBeTruthy()
  })
})
