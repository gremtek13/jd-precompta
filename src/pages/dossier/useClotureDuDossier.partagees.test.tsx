import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AnneeProvider } from '../../context/AnneeContext'
import { ExercicesValidesProvider } from '../../context/ExercicesValidesContext'
import { modeleDeTest } from '../../test/modeles'
import { lireLesLecturesPartagees } from '../../lib/lecturesPartageesDuDossier'
import { useClotureDuDossier } from './useClotureDuDossier'
import { REGLE_DU_TIERS_D_HIER } from '../../lib/tiersDesPiecesEnSante'

// CLÔTURE DANS L'ONGLET RÉVISION : SES LECTURES, C'EST L'ONGLET QUI LES LUI PASSE (04/12/2026, lib/lecturesPartageesDuDossier.ts).
// En « de_l_appelant », le crochet ne lit rien de lui-même ; `chargerAvec` lui donne les lectures que l'onglet prend une fois pour la
// Vue d'ensemble et pour lui : il n'en refait aucune, n'en prend jamais d'un autre dossier, et juge une lecture partielle comme la
// sienne — du côté fermé. Un faux client permissif (toute collection vide, lue en entier) compte les lectures. Données FICTIVES.

const etat = vi.hoisted(() => ({ appels: {} as Record<string, number> }))

vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ estChef: true, isSuperAdmin: false }) }))
vi.mock('../../lib/supabase', () => {
  const chaine = (): unknown => {
    const q: Record<string, unknown> = new Proxy({}, {
      get: (_c, nom) => {
        if (nom === 'then') {
          return (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: 0 }).then(ok, ko)
        }
        if (nom === 'maybeSingle' || nom === 'single') return () => Promise.resolve({ data: null, error: null })
        return () => q
      },
    })
    return q
  }
  return {
    supabase: {
      from: (table: string) => { etat.appels[table] = (etat.appels[table] ?? 0) + 1; return chaine() },
      rpc: () => chaine(),
      storage: { from: () => chaine() },
    },
  }
})

afterEach(() => { etat.appels = {} })

function monter(lectures: 'propres' | 'de_l_appelant') {
  const enveloppe = ({ children }: { children: ReactNode }) => (
    <AnneeProvider defaut={2026}>
      <ExercicesValidesProvider exercices={[]} relire={() => Promise.resolve()}>{children}</ExercicesValidesProvider>
    </AnneeProvider>
  )
  return renderHook(() => useClotureDuDossier({
    dossierId: 'd1', assujettiTva: false, periodiciteTva: 'trimestrielle', modele: modeleDeTest('tresorerie'), ventesParLesFactures: false,
    lectures, tiersDesPieces: REGLE_DU_TIERS_D_HIER,
  }), { wrapper: enveloppe })
}

const PARTAGEES = [
  'pieces', 'lignes_bancaires', 'ecritures_brouillon', 'immobilisations', 'natures_immobilisation', 'emprunts', 'ventilations_bancaires',
  'reglements_groupes', 'declarations_tva', 'transmissions_factures', 'soldes_reportes', 'exercices_clotures', 'controles_releves_bancaires',
  'piece_textes_ocr',
]

describe('Clôture reçoit les lectures de l’onglet Révision', () => {
  it('« de_l_appelant » : rien de lu au montage, le chargement attend', async () => {
    const { result } = monter('de_l_appelant')
    await act(async () => { await new Promise((fin) => setTimeout(fin, 0)) })
    expect(etat.appels.pieces).toBeUndefined()
    expect(etat.appels.lignes_bancaires).toBeUndefined()
    expect(result.current.loading).toBe(true)
  })

  it('les lectures de son dossier : aucune refaite', async () => {
    const { result } = monter('de_l_appelant')
    const partagees = lireLesLecturesPartagees('d1')
    const avant = { ...etat.appels }
    await act(async () => { await result.current.chargerAvec(partagees) })
    expect(result.current.loading).toBe(false)
    for (const table of PARTAGEES) expect.soft(etat.appels[table] ?? 0, table).toBe(avant[table] ?? 0)
    // Les autres, elle les lit encore elle-même (les catégories, triées autrement).
    expect(etat.appels.categories ?? 0).toBeGreaterThan(avant.categories ?? 0)
  })

  it('celles d’un autre dossier : jamais prises, elle lit les siennes', async () => {
    const { result } = monter('de_l_appelant')
    const partagees = lireLesLecturesPartagees('d2')
    const avant = { ...etat.appels }
    await act(async () => { await result.current.chargerAvec(partagees) })
    for (const table of PARTAGEES) expect.soft(etat.appels[table] ?? 0, table).toBeGreaterThan(avant[table] ?? 0)
  })

  it('des pièces partagées lues en partie : la déclaration se refuse, comme sur sa propre lecture', async () => {
    const { result } = monter('de_l_appelant')
    const partagees = {
      ...lireLesLecturesPartagees('d1'),
      piecesValidees: Promise.resolve({ lignes: [], complete: false, motif: 'lecture interrompue après 0 ligne : refusée' }),
    }
    await act(async () => { await result.current.chargerAvec(partagees) })
    expect(result.current.lectureIncomplete).toBe('lecture interrompue après 0 ligne : refusée')
  })

  it('« propres » : Clôture lit tout elle-même au montage, comme hier', async () => {
    const { result } = monter('propres')
    await waitFor(() => expect(result.current.loading).toBe(false))
    for (const table of PARTAGEES) expect.soft(etat.appels[table] ?? 0, table).toBeGreaterThan(0)
  })
})
