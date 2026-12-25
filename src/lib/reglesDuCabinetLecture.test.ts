import { beforeEach, describe, expect, it, vi } from 'vitest'

// Le compte des règles apprises « pour tout le cabinet » (lib/reglesDuCabinetLecture.ts) : rendu, refusé, absent ou coupé —
// jamais zéro sur une lecture qui n'a pas abouti.
const faux = vi.hoisted(() => ({
  rendu: { count: 0, error: null } as { count: number | null; error: unknown },
  coupe: false,
  filtres: [] as [string, unknown][],
  table: '' as string,
}))
vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      faux.table = table
      const chaine: Record<string, unknown> = {}
      Object.assign(chaine, {
        select: () => chaine,
        eq: (colonne: string, valeur: unknown) => { faux.filtres.push([colonne, valeur]); return chaine },
        then: (suite: (r: unknown) => unknown, echec: (e: unknown) => unknown) =>
          (faux.coupe ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(faux.rendu)).then(suite, echec),
      })
      return chaine
    },
  },
}))
const { compterLesReglesDuCabinet } = await import('./reglesDuCabinetLecture')

beforeEach(() => {
  faux.rendu = { count: 0, error: null }
  faux.coupe = false
  faux.filtres = []
})

describe('le compte des règles du cabinet', () => {
  it('se lit par la base, sur le seul cabinet', async () => {
    faux.rendu = { count: 4, error: null }
    expect(await compterLesReglesDuCabinet('c1')).toEqual({ etat: 'lue', nombre: 4 })
    expect(faux.table).toBe('tiers_categories_cabinet')
    expect(faux.filtres).toEqual([['cabinet_id', 'c1']])
  })
  it('refusé, absent ou coupé : illisible, jamais zéro', async () => {
    faux.rendu = { count: null, error: { message: 'permission denied', code: '42501' } }
    expect((await compterLesReglesDuCabinet('c1')).etat).toBe('illisible')
    faux.rendu = { count: null, error: null }
    expect(await compterLesReglesDuCabinet('c1')).toEqual({ etat: 'illisible', motif: 'la base n’a pas rendu de compte' })
    faux.coupe = true
    expect((await compterLesReglesDuCabinet('c1')).etat).toBe('illisible')
  })
})
