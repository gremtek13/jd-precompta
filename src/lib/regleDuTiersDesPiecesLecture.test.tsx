import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useRegleDuTiersDesPieces } from './regleDuTiersDesPiecesLecture'
import { compterLesImportsDuDossier } from './santeDuDossierLecture'
import { MOTIF_DU_TIERS_NON_LU, REGLE_DU_TIERS_D_HIER, regleDuTiersLue } from './tiersDesPiecesEnSante'

// LA RÈGLE DU TIERS DES PIÈCES EN SANTÉ, TELLE QU'UN ÉCRAN LA TIENT (PATIENT-FEC-Q1, lib/regleDuTiersDesPiecesLecture.ts) : le
// drapeau baissé, la règle d'hier et AUCUNE requête ; levé, les imports comptés comme l'assistant les compte, la règle « pas encore
// lue » jusqu'à leur retour, le côté fermé sur un compte refusé, et une réponse pour un autre dossier jetée.

const drapeau = vi.hoisted(() => ({ leve: false }))
vi.mock('./tiersDesPiecesEnSanteDrapeau', () => ({ get TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU() { return drapeau.leve } }))

const base = vi.hoisted(() => ({
  appels: [] as { table: string; options: unknown; filtres: [string, unknown][] }[],
  comptes: {} as Record<string, { count: number | null; error: unknown }>,
  retenue: null as Promise<void> | null,
}))
vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      const appel = { table, options: undefined as unknown, filtres: [] as [string, unknown][] }
      base.appels.push(appel)
      const chaine = {
        select: (_colonnes: string, options: unknown) => { appel.options = options; return chaine },
        eq: (colonne: string, valeur: unknown) => { appel.filtres.push([colonne, valeur]); return chaine },
        then: (suite: (r: { data: null; count: number | null; error: unknown }) => unknown) =>
          (base.retenue ?? Promise.resolve()).then(() => ({ data: null, ...(base.comptes[table] ?? { count: 0, error: null }) })).then(suite),
      }
      return chaine
    },
  },
}))

afterEach(() => { drapeau.leve = false; base.appels = []; base.comptes = {}; base.retenue = null })

describe('regleDuTiersLue', () => {
  it('le drapeau baissé : la règle d’hier, connue, quoi qu’on sache', () => {
    expect(regleDuTiersLue(undefined, null, null)).toBe(REGLE_DU_TIERS_D_HIER)
    expect(regleDuTiersLue('86.90D', 'au-moins-un', null)).toBe(REGLE_DU_TIERS_D_HIER)
  })

  it('levé : la règle de la section, du côté fermé, et « pas encore lue » tant que le code ou les comptes manquent', () => {
    drapeau.leve = true
    expect(regleDuTiersLue('62.01Z', 'aucun', null)).toEqual({ regle: { etat: 'regle', sante: false }, nonLue: null })
    expect(regleDuTiersLue('86.90D', 'aucun', null)).toEqual({ regle: { etat: 'regle', sante: true }, nonLue: null })
    // Un compte refusé ou partiel : `inconnu`, de santé.
    expect(regleDuTiersLue('62.01Z', 'inconnu', null)).toEqual({ regle: { etat: 'regle', sante: true }, nonLue: null })
    // Pas encore revenus : la provision du côté fermé, et l'attente dite.
    expect(regleDuTiersLue('62.01Z', null, null)).toEqual({ regle: { etat: 'regle', sante: true }, nonLue: MOTIF_DU_TIERS_NON_LU })
    expect(regleDuTiersLue(undefined, 'aucun', null)).toEqual({ regle: { etat: 'regle', sante: true }, nonLue: MOTIF_DU_TIERS_NON_LU })
    // Un import que l'écran a lu le prouve, même avant les comptes, même après un compte nul.
    expect(regleDuTiersLue('62.01Z', null, 'au-moins-un')).toEqual({ regle: { etat: 'regle', sante: true }, nonLue: null })
    expect(regleDuTiersLue('62.01Z', 'aucun', 'au-moins-un').regle).toEqual({ etat: 'regle', sante: true })
    // L'écran qui ne sait rien ne retourne pas un compte : « aucun » lu par l'écran ne vaut pas les comptes.
    expect(regleDuTiersLue('62.01Z', null, 'aucun').nonLue).toBe(MOTIF_DU_TIERS_NON_LU)
  })
})

describe('compterLesImportsDuDossier, la seule lecture des imports, que ce crochet appelle', () => {
  it('compte les paiements et le facturé du dossier, une ligne d’en-tête chacun, et ne rejette jamais', async () => {
    expect(await compterLesImportsDuDossier('d1')).toBe('aucun')
    expect(base.appels.map((a) => [a.table, a.options, a.filtres])).toEqual([
      ['imports_assurance_maladie', { count: 'exact', head: true }, [['dossier_id', 'd1']]],
      ['imports_factures_assurance_maladie', { count: 'exact', head: true }, [['dossier_id', 'd1']]],
    ])
    base.comptes = { imports_factures_assurance_maladie: { count: 2, error: null } }
    expect(await compterLesImportsDuDossier('d1')).toBe('au-moins-un')
    base.comptes = { imports_assurance_maladie: { count: null, error: { code: '42501' } } }
    expect(await compterLesImportsDuDossier('d1')).toBe('inconnu')
  })
})

describe('useRegleDuTiersDesPieces', () => {
  it('le drapeau baissé : la règle d’hier, et aucune requête ne part', async () => {
    const { result } = renderHook(() => useRegleDuTiersDesPieces('d1', '86.90D', null))
    expect(result.current).toBe(REGLE_DU_TIERS_D_HIER)
    await act(async () => { await Promise.resolve() })
    expect(base.appels).toEqual([])
  })

  it('levé : « pas encore lue » jusqu’au retour des comptes, puis la règle du dossier ; le même objet d’un rendu à l’autre', async () => {
    drapeau.leve = true
    let relacher = () => {}
    base.retenue = new Promise<void>((r) => { relacher = r })
    const { result, rerender } = renderHook(() => useRegleDuTiersDesPieces('d1', '62.01Z', null))
    expect(result.current.nonLue).toBe(MOTIF_DU_TIERS_NON_LU)
    await act(async () => { relacher(); await base.retenue })
    await waitFor(() => expect(result.current.nonLue).toBeNull())
    expect(result.current.regle).toEqual({ etat: 'regle', sante: false })
    const lue = result.current
    rerender()
    expect(result.current).toBe(lue)
  })

  it('levé : la réponse d’un dossier quitté ne s’écrit pas pour le suivant', async () => {
    drapeau.leve = true
    let relacher = () => {}
    base.retenue = new Promise<void>((r) => { relacher = r })
    const { result, rerender } = renderHook(({ id }) => useRegleDuTiersDesPieces(id, '62.01Z', null), { initialProps: { id: 'd1' } })
    base.comptes = {}
    rerender({ id: 'd2' })
    await act(async () => { relacher(); await base.retenue })
    await waitFor(() => expect(result.current.nonLue).toBeNull())
    expect(base.appels.map((a) => a.filtres[0][1])).toEqual(['d1', 'd1', 'd2', 'd2'])
    expect(result.current.regle).toEqual({ etat: 'regle', sante: false })
  })
})
