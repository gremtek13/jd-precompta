import { afterEach, describe, expect, it, vi } from 'vitest'
import { lireLesCategoriesCouvertes, lireLesCategoriesCouvertesSelon } from './categoriesCouvertesLecture'
import { COLONNES_DES_CATEGORIES, COLONNES_DES_MARQUES, COLONNES_DES_MOUVEMENTS, COLONNES_DES_PIECES } from './categoriesCouvertesVue'

// LA LECTURE DES CATÉGORIES COUVERTES PAR LES 2 % : drapeau baissé (le vrai, puis forcé dans ses deux états), aucun appel ; levé,
// les catégories (du dossier et communes), les marques et les dépenses de l'année, en entier, sous leurs colonnes nommées ; une
// liste lue en partie rend tout illisible, des dépenses lues en partie ne taisent que l'attention.

const faux = vi.hoisted(() => ({
  prevues: false,
  tables: {} as Record<string, { lignes: unknown[]; count?: number; erreur?: unknown }>,
  appels: [] as { table: string; colonnes: string; filtres: string[] }[],
}))

vi.mock('./categoriesCouvertesEnBase', async (original) => {
  const reel = await original<typeof import('./categoriesCouvertesEnBase')>()
  return { ...reel, get CATEGORIES_COUVERTES_PREVUES() { return faux.prevues } }
})

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      const appel = { table, colonnes: '', filtres: [] as string[] }
      const q = {
        select: (colonnes: string) => { appel.colonnes = colonnes; faux.appels.push(appel); return q },
        eq: (c: string, v: unknown) => { appel.filtres.push(`${c}=${String(v)}`); return q },
        or: (e: string) => { appel.filtres.push(`or(${e})`); return q },
        not: (c: string, o: string, v: unknown) => { appel.filtres.push(`${c} not ${o} ${String(v)}`); return q },
        gte: (c: string, v: unknown) => { appel.filtres.push(`${c}>=${String(v)}`); return q },
        lte: (c: string, v: unknown) => { appel.filtres.push(`${c}<=${String(v)}`); return q },
        order: () => q,
        range: (debut: number, fin: number) => {
          const t = faux.tables[table] ?? { lignes: [] }
          return Promise.resolve(t.erreur
            ? { data: null, error: t.erreur, count: null }
            : { data: t.lignes.slice(debut, fin + 1), error: null, count: t.count ?? t.lignes.length })
        },
      }
      return q
    },
  },
}))

afterEach(() => { faux.tables = {}; faux.appels = []; faux.prevues = false })

const categorie = { id: 'c1', dossier_id: 'd1', libelle: 'Réceptions', compte_comptable: '625700', ordre: 1 }
const commune = { id: 'c0', dossier_id: null, libelle: 'Divers', compte_comptable: '628000', ordre: 0 }
const marque = { id: 'k1', dossier_id: 'd1', categorie_id: 'c1' }
const piece = { id: 'p1', categorie_id: 'c1', date_piece: '2026-03-01', type_piece: 'achat' }
const vente = { id: 'p2', categorie_id: 'c1', date_piece: '2026-03-01', type_piece: 'vente' }
const debit = { id: 'l1', categorie_id: 'c1', date: '2026-04-01', montant: -40 }

describe('la lecture des catégories couvertes', () => {
  it('drapeau baissé (le vrai, puis forcé) : « absentes », sans aucun appel', async () => {
    expect(await lireLesCategoriesCouvertes('d1', 2026)).toEqual({ dossierId: 'd1', annee: 2026, etat: 'absentes' })
    expect(await lireLesCategoriesCouvertesSelon('d1', 2026, false)).toEqual({ dossierId: 'd1', annee: 2026, etat: 'absentes' })
    expect(faux.appels).toEqual([])
  })

  it('drapeau forcé levé : la lecture part', async () => {
    faux.prevues = true
    expect((await lireLesCategoriesCouvertes('d1', 2026)).etat).toBe('lues')
    expect(faux.appels.length).toBe(4)
  })

  it('levé : les catégories du dossier et communes, les marques, les dépenses de l’année, filtrées et nommées', async () => {
    faux.tables = {
      categories: { lignes: [commune, categorie] }, categories_couvertes_par_les_2_pourcent: { lignes: [marque] },
      pieces: { lignes: [piece, vente] }, lignes_bancaires: { lignes: [debit] },
    }
    expect(await lireLesCategoriesCouvertesSelon('d1', 2026, true)).toEqual({
      dossierId: 'd1', annee: 2026, etat: 'lues',
      categories: [
        { id: 'c0', dossier_id: null, libelle: 'Divers', compte_comptable: '628000' },
        { id: 'c1', dossier_id: 'd1', libelle: 'Réceptions', compte_comptable: '625700' },
      ],
      marques: [marque],
      depenses: { etat: 'lues', depenses: [{ origine: 'piece', categorie_id: 'c1' }, { origine: 'mouvement', categorie_id: 'c1' }] },
    })
    expect(faux.appels).toEqual([
      { table: 'categories', colonnes: COLONNES_DES_CATEGORIES, filtres: ['or(dossier_id.eq.d1,dossier_id.is.null)'] },
      { table: 'categories_couvertes_par_les_2_pourcent', colonnes: COLONNES_DES_MARQUES, filtres: ['dossier_id=d1'] },
      { table: 'pieces', colonnes: COLONNES_DES_PIECES,
        filtres: ['dossier_id=d1', 'categorie_id not is null', 'date_piece>=2026-01-01', 'date_piece<=2026-12-31'] },
      { table: 'lignes_bancaires', colonnes: COLONNES_DES_MOUVEMENTS,
        filtres: ['dossier_id=d1', 'categorie_id not is null', 'date>=2026-01-01', 'date<=2026-12-31'] },
    ])
  })

  it('les catégories ou les marques lues en partie, refusées, d’une autre forme, en double : illisibles', async () => {
    const cas: Record<string, { lignes: unknown[]; count?: number; erreur?: unknown }>[] = [
      { categories: { lignes: [categorie], count: 2 } },
      { categories: { lignes: [], erreur: { message: 'refus' } } },
      { categories_couvertes_par_les_2_pourcent: { lignes: [marque], count: 3 } },
      { categories: { lignes: [{ ...categorie, dossier_id: 'd2' }] } },
      { categories_couvertes_par_les_2_pourcent: { lignes: [{ ...marque, categorie_id: 4 }] } },
      { categories_couvertes_par_les_2_pourcent: { lignes: [marque, { ...marque, id: 'k2' }] } },
    ]
    for (const tables of cas) {
      faux.tables = { categories: { lignes: [categorie] }, categories_couvertes_par_les_2_pourcent: { lignes: [marque] }, ...tables }
      expect((await lireLesCategoriesCouvertesSelon('d1', 2026, true)).etat, JSON.stringify(tables)).toBe('illisibles')
    }
  })

  it('les dépenses lues en partie ou d’une autre forme : la liste reste lue, l’attention illisible', async () => {
    const cas: Record<string, { lignes: unknown[]; count?: number; erreur?: unknown }>[] = [
      { pieces: { lignes: [piece], count: 2 } }, { lignes_bancaires: { lignes: [], erreur: { message: 'refus' } } },
      { lignes_bancaires: { lignes: [{ ...debit, montant: '-40' }] } },
    ]
    for (const tables of cas) {
      faux.tables = { categories: { lignes: [categorie] }, categories_couvertes_par_les_2_pourcent: { lignes: [marque] }, ...tables }
      const l = await lireLesCategoriesCouvertesSelon('d1', 2026, true)
      expect(l.etat === 'lues' && l.depenses.etat, JSON.stringify(tables)).toBe('illisibles')
    }
  })
})
