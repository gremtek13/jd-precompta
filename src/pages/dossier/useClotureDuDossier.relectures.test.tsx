import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AnneeProvider } from '../../context/AnneeContext'
import { ExercicesValidesProvider } from '../../context/ExercicesValidesContext'
import { SAISIE_2035E_VIDE, type LectureDesSaisies2035E } from '../../lib/saisies2035E'
import { REGLE_DU_TIERS_D_HIER } from '../../lib/tiersDesPiecesEnSante'
import { modeleDeTest } from '../../test/modeles'
import { useClotureDuDossier } from './useClotureDuDossier'

// DEUX DÉFAUTS DE LA RELECTURE DU 26/12/2026 DANS LE CROCHET DE CLÔTURE (cloture-tab#3, validation-carte#1). Un faux client permissif
// (toute collection vide, lue en entier) ; la lecture des saisies de la 2035-E rend les promesses que le test tient, pour faire
// revenir la plus ancienne en dernier. Données FICTIVES.

const etat = vi.hoisted(() => ({
  saisies: [] as { resoudre: (l: LectureDesSaisies2035E) => void }[],
}))

vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ estChef: true, isSuperAdmin: false }) }))
vi.mock('../../lib/saisies2035ELecture', () => ({
  lireLesSaisies2035E: () => new Promise<LectureDesSaisies2035E>((resoudre) => { etat.saisies.push({ resoudre }) }),
}))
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
  return { supabase: { from: () => chaine(), rpc: () => chaine(), storage: { from: () => chaine() } } }
})

afterEach(() => { etat.saisies = [] })

function monter() {
  const enveloppe = ({ children }: { children: ReactNode }) => (
    <AnneeProvider defaut={2026}>
      <ExercicesValidesProvider exercices={[]} relire={() => Promise.resolve()}>{children}</ExercicesValidesProvider>
    </AnneeProvider>
  )
  return renderHook(() => useClotureDuDossier({
    dossierId: 'd1', assujettiTva: false, periodiciteTva: 'trimestrielle', modele: modeleDeTest('tresorerie'), ventesParLesFactures: false,
    lectures: 'propres', tiersDesPieces: REGLE_DU_TIERS_D_HIER,
  }), { wrapper: enveloppe })
}

const lues = (n: number): LectureDesSaisies2035E => ({
  dossierId: 'd1', etat: 'lues',
  saisies: Array.from({ length: n }, (_, i) => ({ ...SAISIE_2035E_VIDE, annee: 2024 + i })),
})

describe('cloture-tab#3 : la relecture des saisies de la 2035-E prend un numéro', () => {
  it('une relecture plus lente, partie la première, n’efface pas celle qui l’a suivie', async () => {
    const { result } = monter()
    // La lecture du montage revient, vide.
    await waitFor(() => expect(etat.saisies).toHaveLength(1))
    await act(async () => { etat.saisies[0].resoudre(lues(0)) })
    // Deux cartes enregistrent l'une après l'autre (sous « Toutes ») : deux relectures partent.
    let premiere!: Promise<void>
    let seconde!: Promise<void>
    act(() => { premiere = result.current.relireLesSaisies2035E() })
    act(() => { seconde = result.current.relireLesSaisies2035E() })
    expect(etat.saisies).toHaveLength(3)
    // La seconde (qui voit les deux saisies) revient d'abord, la première (qui n'en voit qu'une) ensuite.
    await act(async () => { etat.saisies[2].resoudre(lues(2)); await seconde })
    await act(async () => { etat.saisies[1].resoudre(lues(1)); await premiere })
    const lecture = result.current.lectureDesSaisies2035E
    expect(lecture?.etat === 'lues' ? lecture.saisies.length : -1).toBe(2)
  })

  it('la lecture du montage, revenue après une relecture, ne l’écrase pas non plus', async () => {
    const { result } = monter()
    await waitFor(() => expect(etat.saisies).toHaveLength(1))
    let relecture!: Promise<void>
    act(() => { relecture = result.current.relireLesSaisies2035E() })
    await act(async () => { etat.saisies[1].resoudre(lues(2)); await relecture })
    await act(async () => { etat.saisies[0].resoudre(lues(0)) })
    const lecture = result.current.lectureDesSaisies2035E
    expect(lecture?.etat === 'lues' ? lecture.saisies.length : -1).toBe(2)
  })
})

describe('validation-carte#1 : le message d’un refus ne reste pas au-dessus de l’exercice validé ensuite', () => {
  async function ouvert() {
    const m = monter()
    await waitFor(() => expect(etat.saisies).toHaveLength(1))
    await act(async () => { etat.saisies[0].resoudre(lues(0)) })
    await waitFor(() => expect(m.result.current.loading).toBe(false))
    return m
  }

  it('après un refus, la validation qui réussit efface le message', async () => {
    const { result } = await ouvert()
    await act(async () => { await result.current.apresRefus('La base a refusé la validation.') })
    expect(result.current.clotureMessage).toBe('La base a refusé la validation.')
    await act(async () => { await result.current.apresValidation() })
    expect(result.current.clotureMessage).toBeNull()
  })

  it('un refus redit son message après la relecture', async () => {
    const { result } = await ouvert()
    await act(async () => { await result.current.apresRefus('Premier refus.') })
    await act(async () => { await result.current.apresRefus('Second refus.') })
    expect(result.current.clotureMessage).toBe('Second refus.')
  })

  it('changer d’exercice efface le message', async () => {
    const { result } = await ouvert()
    await act(async () => { await result.current.apresRefus('Refus de 2026.') })
    act(() => { result.current.setAnnee(2025) })
    await waitFor(() => expect(result.current.clotureMessage).toBeNull())
  })
})
