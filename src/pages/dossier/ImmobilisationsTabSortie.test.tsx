import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ImmobilisationsTab from './ImmobilisationsTab'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import { AvecExercicesValides } from '../../test/exercicesValides'
import type { Immobilisation } from '../../lib/types'

// LA SORTIE D'UN BIEN DANS L'ONGLET IMMOBILISATIONS, SOUS SON DRAPEAU (conception 63, SORTIE2). Baissé — l'état de la production
// tant que `sorties_d_immobilisations` n'est pas en base —, l'onglet ne lit ni cette table ni les conditions de 151 septies, et
// n'offre aucun geste : l'écran d'hier. Levé (par un accesseur), il lit la table et offre « Sortir ce bien ». Le faux client rend
// chaque table vide, sauf le registre : ce test ne garde que ce que l'onglet DEMANDE et ce qu'il OFFRE.
const faux = vi.hoisted(() => ({
  tables: [] as string[],
  immobilisations: [] as unknown[],
  leve: false,
}))

vi.mock('../../lib/sortieDImmobilisationEnBase', async (original) => {
  const reel = await original<typeof import('../../lib/sortieDImmobilisationEnBase')>()
  return { ...reel, get SORTIE_D_IMMOBILISATION_PREVUE() { return faux.leve } }
})

vi.mock('../../lib/supabase', () => {
  const chaine = (table: string) => {
    let debut = 0
    let fin = 999
    const lignes = () => (table === 'immobilisations' ? faux.immobilisations : [])
    const c: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'neq', 'is', 'not', 'or', 'in', 'order', 'gte', 'lte', 'gt', 'lt', 'limit', 'filter', 'match']) c[m] = () => c
    c.range = (d: number, f: number) => { debut = d; fin = f; return c }
    c.maybeSingle = () => Promise.resolve({ data: null, error: null })
    c.single = () => Promise.resolve({ data: null, error: null })
    c.then = (ok?: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
      Promise.resolve({ data: lignes().slice(debut, fin + 1), error: null, count: lignes().length }).then(ok, ko)
    return c
  }
  return {
    supabase: {
      from: (table: string) => { faux.tables.push(table); return chaine(table) },
      rpc: () => Promise.resolve({ data: null, error: null }),
    },
  }
})

const BIEN: Immobilisation = {
  id: 'i-1', dossier_id: 'dossier-de-test', piece_id: 'piece-1', nature_id: 'n-info', libelle: 'Ordinateur', valeur: 12000,
  date_acquisition: '2025-07-01', date_mise_en_service: null, duree_annees: 5, created_at: '2025-07-01T09:00:00Z',
}

const monter = () => render(
  <AvecExercicesValides annees={[]}><ImmobilisationsTab dossierId="dossier-de-test" assujettiTva={false} plan={PLAN_PAR_DEFAUT} mode="tresorerie" /></AvecExercicesValides>,
)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-01T10:00:00'))
  faux.tables = []
  faux.immobilisations = [BIEN]
  faux.leve = false
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('ImmobilisationsTab — la sortie d’un bien (SORTIE2)', () => {
  it('drapeau baissé : ni la table des sorties ni les exercices validés lus, aucun geste', async () => {
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    expect(faux.tables).toContain('immobilisations')
    expect(faux.tables).not.toContain('sorties_d_immobilisations')
    expect(faux.tables).not.toContain('exercices_valides')
    expect(screen.queryByRole('button', { name: 'Sortir ce bien' })).toBeNull()
    expect(screen.queryByText(/^Sorti le/)).toBeNull()
  })

  it('drapeau levé : la table lue en entier, « Sortir ce bien » ouvre la saisie', async () => {
    faux.leve = true
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Sortir ce bien' }))
    expect(faux.tables).toContain('sorties_d_immobilisations')
    expect(screen.getByRole('form', { name: 'Sortie du registre de Ordinateur' })).toBeTruthy()
  })
})
