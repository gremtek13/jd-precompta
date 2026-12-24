import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// LA LECTURE DE LA SANTÉ D'UN DOSSIER (PATIENT-PACK-Q1 et PATIENT-CAT-Q1, derrière leurs drapeaux) : rien ne se lit inactif ; les
// imports se comptent sans une ligne, et toute lecture ratée tombe du côté fermé (un dossier de santé).
const faux = {
  lus: [] as string[],
  comptes: { imports_assurance_maladie: { count: 0, error: null }, imports_factures_assurance_maladie: { count: 0, error: null } } as Record<string, { count: number | null; error: unknown }>,
  dossier: { data: { code_naf: '69.20Z' } as unknown, error: null as unknown },
}
vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      faux.lus.push(table)
      const chaine = {
        select: () => chaine,
        eq: () => chaine,
        maybeSingle: () => Promise.resolve(faux.dossier),
        then: (resoudre: (v: unknown) => unknown) => Promise.resolve(resoudre(faux.comptes[table])),
      }
      return chaine
    },
  },
}))
const { lireLaSanteDuDossier, useRegleDeSante } = await import('./santeDuDossierLecture')

beforeEach(() => {
  faux.lus = []
  faux.comptes = { imports_assurance_maladie: { count: 0, error: null }, imports_factures_assurance_maladie: { count: 0, error: null } }
  faux.dossier = { data: { code_naf: '69.20Z' }, error: null }
})

describe('useRegleDeSante', () => {
  it('inactive : la règle d’hier, sans une lecture', () => {
    const { result } = renderHook(() => useRegleDeSante('d1', '86.90E', false))
    expect(result.current).toEqual({ etat: 'comme_hier' })
    expect(faux.lus).toEqual([])
  })

  it('active : le côté fermé tant que les imports ne sont pas revenus, puis la règle du code et des imports', async () => {
    const { result } = renderHook(() => useRegleDeSante('d1', '69.20Z', true))
    expect(result.current).toEqual({ etat: 'regle', sante: true })
    await waitFor(() => expect(result.current).toEqual({ etat: 'regle', sante: false }))
    expect(faux.lus.sort()).toEqual(['imports_assurance_maladie', 'imports_factures_assurance_maladie'])
  })

  it('active : un compte refusé laisse le dossier tenu pour un dossier de santé', async () => {
    faux.comptes.imports_factures_assurance_maladie = { count: null, error: { message: 'refusé' } }
    const { result } = renderHook(() => useRegleDeSante('d1', '69.20Z', true))
    await waitFor(() => expect(faux.lus).toHaveLength(2))
    await new Promise((r) => setTimeout(r, 0))
    expect(result.current).toEqual({ etat: 'regle', sante: true })
  })
})

describe('lireLaSanteDuDossier', () => {
  it('le code lu et les imports ; un dossier illisible rend un code « pas lu »', async () => {
    expect(await lireLaSanteDuDossier('d1')).toEqual({ codeNaf: '69.20Z', imports: 'aucun' })
    faux.dossier = { data: null, error: { message: 'refusé' } }
    faux.comptes.imports_assurance_maladie = { count: 2, error: null }
    expect(await lireLaSanteDuDossier('d1')).toEqual({ codeNaf: undefined, imports: 'au-moins-un' })
  })
})
