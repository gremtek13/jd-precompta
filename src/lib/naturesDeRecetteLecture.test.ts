import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  lireLesNaturesDeLaFranchise, lireLesNaturesDeRecette, lireLesNaturesDeRecetteSelon, naturesDeLaFranchise,
} from './naturesDeRecetteLecture'
import { COLONNES_DES_CATEGORIES } from './categoriesCouvertesVue'
import { COLONNES_DE_LA_CASE, COLONNES_DES_NATURES } from './naturesDeRecetteVue'

// LA LECTURE DE LA CASE « PROFESSION À SEUILS PROPRES » ET DES NATURES DE RECETTE (TVA4-Q1 (A), TVA3-Q1 (A)) : drapeau baissé (le
// vrai, puis forcé dans ses deux états), aucun appel ; levé, la case, les natures et, sur demande, les catégories du dossier et
// communes, en entier, sous leurs colonnes nommées ; une lecture partielle, refusée, d'une autre forme ou en double rend tout
// illisible ; ce que le point de la Vue d'ensemble en reçoit. La nature « taxable » (TVACMP-Q1 (A), la préparée 43, en production
// depuis 310) : son drapeau passé baissé, une ligne qui la porte rend tout illisible ; levé (le vrai), elle se lit et le point la reçoit. Données FICTIVES.

const faux = vi.hoisted(() => ({
  prevus: false,
  taxable: null as boolean | null,
  tables: {} as Record<string, { lignes: unknown[]; count?: number; erreur?: unknown }>,
  appels: [] as { table: string; colonnes: string; filtres: string[]; ordres: string[] }[],
}))

vi.mock('./franchiseParNature', async (original) => {
  const reel = await original<typeof import('./franchiseParNature')>()
  return { ...reel, get NATURES_ET_SEUILS_PROPRES_PREVUS() { return faux.prevus } }
})

vi.mock('./franchiseDesRecettesTaxables', async (original) => {
  const reel = await original<typeof import('./franchiseDesRecettesTaxables')>()
  return { ...reel, get NATURE_TAXABLE_PREVUE() { return faux.taxable ?? reel.NATURE_TAXABLE_PREVUE } }
})

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      const appel = { table, colonnes: '', filtres: [] as string[], ordres: [] as string[] }
      const q = {
        select: (colonnes: string) => { appel.colonnes = colonnes; faux.appels.push(appel); return q },
        eq: (c: string, v: unknown) => { appel.filtres.push(`${c}=${String(v)}`); return q },
        or: (e: string) => { appel.filtres.push(`or(${e})`); return q },
        order: (c: string) => { appel.ordres.push(c); return q },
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

afterEach(() => { faux.tables = {}; faux.appels = []; faux.prevus = false; faux.taxable = null })

const laCase = { dossier_id: 'd1', pose_par: 'u1', pose_le: '2026-12-08T09:00:00+00:00' }
const nature = { id: 'n1', dossier_id: 'd1', categorie_id: 'c0', nature: 'exoneree', pose_par: 'u1', pose_le: '2026-12-08T09:00:00+00:00' }
const commune = { id: 'c0', dossier_id: null, libelle: 'Ventes / prestations', compte_comptable: '706000', ordre: 0 }
const sienne = { id: 'c1', dossier_id: 'd1', libelle: 'Droits d’auteur', compte_comptable: '751000', ordre: 1 }

describe('la lecture des natures de recette', () => {
  it('drapeau baissé (le vrai, puis forcé) : « absentes », sans aucun appel ; le point reçoit « absentes »', async () => {
    expect(await lireLesNaturesDeRecette('d1', true)).toEqual({ dossierId: 'd1', etat: 'absentes' })
    expect(await lireLesNaturesDeRecetteSelon('d1', false, true)).toEqual({ dossierId: 'd1', etat: 'absentes' })
    expect(await lireLesNaturesDeLaFranchise('d1')).toEqual({ etat: 'absentes' })
    expect(faux.appels).toEqual([])
  })

  it('drapeau forcé levé : la lecture part, sans les catégories pour le point', async () => {
    faux.prevus = true
    expect((await lireLesNaturesDeRecette('d1', false)).etat).toBe('lues')
    expect(faux.appels.map((a) => a.table)).toEqual(['professions_a_seuils_propres', 'natures_de_recette_pour_la_franchise'])
  })

  it('levé : la case, les natures, les catégories du dossier et communes, filtrées, triées par leur clé, nommées', async () => {
    faux.tables = {
      professions_a_seuils_propres: { lignes: [laCase] }, natures_de_recette_pour_la_franchise: { lignes: [nature] },
      categories: { lignes: [commune, sienne] },
    }
    const l = await lireLesNaturesDeRecetteSelon('d1', true, true)
    expect(l).toEqual({
      dossierId: 'd1', etat: 'lues', seuilsPropres: laCase,
      natures: [{ id: 'n1', dossier_id: 'd1', categorie_id: 'c0', nature: 'exoneree', pose_le: nature.pose_le }],
      categories: [
        { id: 'c0', dossier_id: null, libelle: 'Ventes / prestations', compte_comptable: '706000' },
        { id: 'c1', dossier_id: 'd1', libelle: 'Droits d’auteur', compte_comptable: '751000' },
      ],
    })
    expect(faux.appels).toEqual([
      { table: 'professions_a_seuils_propres', colonnes: COLONNES_DE_LA_CASE, filtres: ['dossier_id=d1'], ordres: ['dossier_id'] },
      { table: 'natures_de_recette_pour_la_franchise', colonnes: COLONNES_DES_NATURES, filtres: ['dossier_id=d1'], ordres: ['id'] },
      { table: 'categories', colonnes: COLONNES_DES_CATEGORIES, filtres: ['or(dossier_id.eq.d1,dossier_id.is.null)'], ordres: ['ordre', 'id'] },
    ])
    expect(naturesDeLaFranchise(l)).toEqual({
      etat: 'lues', dossierId: 'd1', seuilsPropres: true, natures: [{ dossier_id: 'd1', categorie_id: 'c0', nature: 'exoneree' }],
    })
  })

  it('sans case ni nature : lues, vides ; le point reçoit la case décochée', async () => {
    const l = await lireLesNaturesDeRecetteSelon('d1', true, false)
    expect(l).toEqual({ dossierId: 'd1', etat: 'lues', seuilsPropres: null, natures: [], categories: null })
    expect(naturesDeLaFranchise(l)).toEqual({ etat: 'lues', dossierId: 'd1', seuilsPropres: false, natures: [] })
  })

  it('lue en partie, refusée, d’une autre forme, d’un autre dossier, en double : illisible, et le point le reçoit', async () => {
    const cas: Record<string, { lignes: unknown[]; count?: number; erreur?: unknown }>[] = [
      { professions_a_seuils_propres: { lignes: [], count: 1 } },
      { professions_a_seuils_propres: { lignes: [], erreur: { message: 'refus' } } },
      { professions_a_seuils_propres: { lignes: [laCase, laCase] } },
      { professions_a_seuils_propres: { lignes: [{ ...laCase, dossier_id: 'd2' }] } },
      { natures_de_recette_pour_la_franchise: { lignes: [nature], count: 2 } },
      { natures_de_recette_pour_la_franchise: { lignes: [{ ...nature, nature: 'taxable' }] } },
      { natures_de_recette_pour_la_franchise: { lignes: [{ ...nature, dossier_id: 'd2' }] } },
      { natures_de_recette_pour_la_franchise: { lignes: [nature, { ...nature, id: 'n2' }] } },
      { categories: { lignes: [commune], count: 2 } },
      { categories: { lignes: [{ ...sienne, dossier_id: 'd2' }] } },
    ]
    // « taxable » ne s'y lit illisible que le drapeau de la nature passé baissé (l'état d'hier ; levé depuis 310).
    faux.taxable = false
    for (const tables of cas) {
      faux.tables = tables
      const l = await lireLesNaturesDeRecetteSelon('d1', true, true)
      expect(l.etat, JSON.stringify(tables)).toBe('illisibles')
      expect(naturesDeLaFranchise(l).etat, JSON.stringify(tables)).toBe('illisibles')
    }
  })

  it('la nature « taxable » : illisible le drapeau de la préparée 43 passé baissé ; levé (le vrai, 310), lue, et le point la reçoit', async () => {
    faux.tables = { natures_de_recette_pour_la_franchise: { lignes: [{ ...nature, nature: 'taxable' }] } }
    faux.taxable = false
    expect((await lireLesNaturesDeRecetteSelon('d1', true, false)).etat).toBe('illisibles')
    faux.taxable = null
    const l = await lireLesNaturesDeRecetteSelon('d1', true, false)
    expect(l).toEqual({
      dossierId: 'd1', etat: 'lues', seuilsPropres: null, categories: null,
      natures: [{ id: 'n1', dossier_id: 'd1', categorie_id: 'c0', nature: 'taxable', pose_le: nature.pose_le }],
    })
    expect(naturesDeLaFranchise(l)).toEqual({
      etat: 'lues', dossierId: 'd1', seuilsPropres: false, natures: [{ dossier_id: 'd1', categorie_id: 'c0', nature: 'taxable' }],
    })
    // Levé, une nature inconnue reste illisible.
    faux.tables = { natures_de_recette_pour_la_franchise: { lignes: [{ ...nature, nature: 'autre' }] } }
    expect((await lireLesNaturesDeRecetteSelon('d1', true, false)).etat).toBe('illisibles')
  })
})
