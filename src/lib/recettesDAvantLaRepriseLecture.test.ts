import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lireLesRecettesDAvantLaReprise, lireLesRecettesDAvantLaRepriseSelon } from './recettesDAvantLaRepriseLecture'

// LA LECTURE DES RECETTES D'AVANT LA REPRISE (SORTIE151-Q1 (A)). Le drapeau baissé, rien ne part au réseau ; levé, la première année
// tenue du dossier puis ses lignes, lues en entier ; refusées, rompues, lues en partie ou d'une forme inattendue : illisibles, avec
// leur motif — jamais « rien de saisi ». Le faux client APPLIQUE `.eq` et la tranche, annonce un compte, et ne rend que les colonnes
// demandées. Données FICTIVES.
const faux = vi.hoisted(() => ({
  dossier: { id: 'd1', premiere_annee_tenue: 2025 } as Record<string, unknown> | null,
  erreurDuDossier: null as { message: string; code?: string } | null,
  lignes: [] as Record<string, unknown>[],
  compteAnnonce: null as number | null,
  erreur: null as { message: string; code?: string } | null,
  leve: null as unknown,
  demandes: [] as string[],
}))

vi.mock('./supabase', async () => {
  const { filtrer, predicatEq } = await import('../test/filtresPostgrest')
  return {
    supabase: {
      from: (table: string) => {
        const predicats: ReturnType<typeof predicatEq>[] = []
        let colonnes: string[] = []
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        const c: Record<string, unknown> = {}
        Object.assign(c, {
          select: (liste: string, options?: { count?: string }) => {
            colonnes = liste.split(',').map((x) => x.trim())
            faux.demandes.push(`${table} ${liste} ${options?.count ?? ''}`.trim())
            return c
          },
          eq: (colonne: string, valeur: unknown) => { predicats.push(predicatEq(colonne, valeur)); return c },
          order: () => c,
          range: (d: number, f: number) => { debut = d; fin = f; return c },
          maybeSingle: () => {
            if (table !== 'dossiers') throw new Error(`maybeSingle sur ${table}`)
            if (faux.erreurDuDossier) return Promise.resolve({ data: null, error: faux.erreurDuDossier })
            const lus = faux.dossier ? filtrer([faux.dossier], predicats) : []
            return Promise.resolve({ data: lus[0] ?? null, error: null })
          },
          then: (suite: (r: unknown) => unknown, rejet?: (e: unknown) => unknown) => {
            if (faux.leve) return Promise.reject(faux.leve).then(suite, rejet)
            if (faux.erreur) return Promise.resolve({ data: null, error: faux.erreur, count: null }).then(suite)
            const lignes = filtrer(faux.lignes, predicats)
              .map((l) => Object.fromEntries(colonnes.filter((k) => k in l).map((k) => [k, l[k]])))
            return Promise.resolve({ data: lignes.slice(debut, fin + 1), error: null, count: faux.compteAnnonce ?? lignes.length }).then(suite)
          },
        })
        return c
      },
    },
  }
})

const ligne = (annee: number, partiel: Record<string, unknown> = {}) => ({
  id: `r-${annee}`, dossier_id: 'd1', annee, recettes_centimes: 5_000_000, cree_par: null, cree_le: '2026-12-20T10:00:00Z',
  modifiee_le: '2026-12-20T10:00:00Z', ...partiel,
})

beforeEach(() => {
  faux.dossier = { id: 'd1', premiere_annee_tenue: 2025 }
  faux.erreurDuDossier = null
  faux.lignes = []
  faux.compteAnnonce = null
  faux.erreur = null
  faux.leve = null
  faux.demandes = []
})

describe('la lecture des recettes d’avant la reprise', () => {
  it('le drapeau baissé (l’état du jour), rien ne part au réseau', async () => {
    expect(await lireLesRecettesDAvantLaReprise('d1')).toEqual({ dossierId: 'd1', etat: 'absentes' })
    expect(await lireLesRecettesDAvantLaRepriseSelon('d1', false)).toEqual({ dossierId: 'd1', etat: 'absentes' })
    expect(faux.demandes).toEqual([])
  })

  it('levé : la première année tenue, puis les lignes du seul dossier, en entier et comptées', async () => {
    faux.lignes = [ligne(2023), ligne(2024), ligne(2024, { id: 'autre', dossier_id: 'd2' })]
    const lu = await lireLesRecettesDAvantLaRepriseSelon('d1', true)
    expect(lu.etat).toBe('lues')
    if (lu.etat !== 'lues') return
    expect(lu.premiereAnneeTenue).toBe(2025)
    expect(lu.lignes.map((l) => l.annee)).toEqual([2023, 2024])
    expect(faux.demandes).toEqual([
      'dossiers id, premiere_annee_tenue',
      'recettes_d_avant_la_reprise id, dossier_id, annee, recettes_centimes, cree_par, cree_le, modifiee_le exact',
    ])
  })

  it('une première année tenue non dite se lit nulle, jamais devinée', async () => {
    faux.dossier = { id: 'd1', premiere_annee_tenue: null }
    const lu = await lireLesRecettesDAvantLaRepriseSelon('d1', true)
    expect(lu).toEqual({ dossierId: 'd1', etat: 'lues', premiereAnneeTenue: null, lignes: [] })
  })

  it('refusée, rompue, en partie, d’une forme inattendue, le dossier illisible : illisibles, avec leur motif', async () => {
    faux.erreurDuDossier = { message: 'refusé', code: '42501' }
    expect((await lireLesRecettesDAvantLaRepriseSelon('d1', true)).etat).toBe('illisibles')
    faux.erreurDuDossier = null
    faux.dossier = null
    expect(await lireLesRecettesDAvantLaRepriseSelon('d1', true)).toMatchObject({ etat: 'illisibles', motif: 'le dossier ne se lit pas' })
    faux.dossier = { id: 'd1', premiere_annee_tenue: 1890 }
    expect(await lireLesRecettesDAvantLaRepriseSelon('d1', true)).toMatchObject({ etat: 'illisibles' })
    faux.dossier = { id: 'd1', premiere_annee_tenue: 2025 }
    faux.erreur = { message: 'refusé', code: '42501' }
    expect((await lireLesRecettesDAvantLaRepriseSelon('d1', true)).etat).toBe('illisibles')
    faux.erreur = null
    faux.leve = new TypeError('Failed to fetch')
    expect((await lireLesRecettesDAvantLaRepriseSelon('d1', true)).etat).toBe('illisibles')
    faux.leve = null
    faux.lignes = [ligne(2024)]
    faux.compteAnnonce = 2
    expect((await lireLesRecettesDAvantLaRepriseSelon('d1', true)).etat).toBe('illisibles')
    faux.compteAnnonce = null
    faux.lignes = [ligne(2024, { recettes_centimes: -1 })]
    expect(await lireLesRecettesDAvantLaRepriseSelon('d1', true))
      .toMatchObject({ etat: 'illisibles', motif: 'une ligne n’a pas la forme que la base écrit' })
  })
})
