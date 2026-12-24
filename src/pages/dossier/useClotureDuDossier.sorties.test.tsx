import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AnneeProvider } from '../../context/AnneeContext'
import { ExercicesValidesProvider } from '../../context/ExercicesValidesContext'
import { modeleDeTest } from '../../test/modeles'
import { useClotureDuDossier } from './useClotureDuDossier'
import { REGLE_DU_TIERS_D_HIER } from '../../lib/tiersDesPiecesEnSante'

// UNE SEULE LECTURE DES SORTIES PAR RELECTURE DE CLÔTURE ET DE LA RÉVISION (SORTIE7, 04/12/2026 ; la Révision monte ce même
// crochet). La 2035, les dotations et les véhicules aux frais réels jugent sur la même lecture des sorties : les véhicules la
// reçoivent, jamais une seconde. Un faux client permissif (toute collection vide, lue en entier) compte les appels à
// `sorties_d_immobilisations` ; les deux drapeaux sont joués par un accesseur. Données FICTIVES.

const etat = vi.hoisted(() => ({
  sortiesPrevues: false, vehiculesPrevus: false, appels: {} as Record<string, number>, sortiesPartielles: false,
}))

vi.mock('../../lib/sortieDImmobilisationEnBase', async (original) => {
  const vrai = await original<typeof import('../../lib/sortieDImmobilisationEnBase')>()
  return { ...vrai, get SORTIE_D_IMMOBILISATION_PREVUE() { return etat.sortiesPrevues } }
})
vi.mock('../../lib/vehiculesAuReelEnBase', async (original) => {
  const vrai = await original<typeof import('../../lib/vehiculesAuReelEnBase')>()
  return { ...vrai, get VEHICULES_AU_REEL_PREVUS() { return etat.vehiculesPrevus } }
})
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ estChef: true, isSuperAdmin: false }) }))

vi.mock('../../lib/supabase', () => {
  const chaine = (table: string): unknown => {
    const reponse = () => (table === 'sorties_d_immobilisations' && etat.sortiesPartielles
      ? { data: [], error: null, count: 2 }
      : { data: [], error: null, count: 0 })
    const q: Record<string, unknown> = new Proxy({}, {
      get: (_c, nom) => {
        if (nom === 'then') return (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(reponse()).then(ok, ko)
        if (nom === 'maybeSingle' || nom === 'single') return () => Promise.resolve({ data: null, error: null })
        return () => q
      },
    })
    return q
  }
  return {
    supabase: {
      from: (table: string) => { etat.appels[table] = (etat.appels[table] ?? 0) + 1; return chaine(table) },
      rpc: () => chaine('rpc'),
      storage: { from: () => chaine('storage') },
    },
  }
})

afterEach(() => { etat.sortiesPrevues = false; etat.vehiculesPrevus = false; etat.appels = {}; etat.sortiesPartielles = false })

function monter() {
  const enveloppe = ({ children }: { children: ReactNode }) => (
    <AnneeProvider defaut={2026}>
      <ExercicesValidesProvider exercices={[]} relire={() => Promise.resolve()}>{children}</ExercicesValidesProvider>
    </AnneeProvider>
  )
  return renderHook(() => useClotureDuDossier({
    dossierId: 'd1', assujettiTva: false, periodiciteTva: 'trimestrielle', modele: modeleDeTest('tresorerie'), ventesParLesFactures: false, lectures: 'propres',
    tiersDesPieces: REGLE_DU_TIERS_D_HIER,
  }), { wrapper: enveloppe })
}

describe('Clôture et la Révision lisent les sorties une seule fois (SORTIE7)', () => {
  it('les deux drapeaux levés : une lecture des sorties par relecture, que les véhicules reçoivent', async () => {
    etat.sortiesPrevues = true; etat.vehiculesPrevus = true
    const { result } = monter()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(etat.appels.vehicules_au_reel).toBe(1)
    expect(etat.appels.sorties_d_immobilisations).toBe(1)
  })

  it('les sorties lues en partie : une seule lecture encore (les véhicules jugent sur elle, vehiculesAuReelLecture.test.ts)', async () => {
    etat.sortiesPrevues = true; etat.vehiculesPrevus = true; etat.sortiesPartielles = true
    const { result } = monter()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(etat.appels.vehicules_au_reel).toBe(1)
    expect(etat.appels.sorties_d_immobilisations).toBe(1)
  })

  it('les deux drapeaux baissés : ni sorties ni véhicules lus', async () => {
    const { result } = monter()
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(etat.appels.pieces).toBeGreaterThan(0)
    expect(etat.appels.sorties_d_immobilisations).toBeUndefined()
    expect(etat.appels.vehicules_au_reel).toBeUndefined()
  })
})
