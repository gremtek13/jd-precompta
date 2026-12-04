import { afterEach, describe, expect, it, vi } from 'vitest'
import { COLONNES_DU_REGISTRE, lireLesVehiculesAuReelSelon } from './vehiculesAuReelLecture'
import { COLONNES_DES_VEHICULES_AU_REEL } from './vehiculesAuReelVue'

// LA LECTURE DES VÉHICULES AUX FRAIS RÉELS : drapeau baissé, aucun appel ; levé, les lignes et le registre lus en entier sous leurs
// colonnes nommées, et toute lecture partielle, ratée ou d'une autre forme rendue illisible.

const faux = vi.hoisted(() => ({
  tables: {} as Record<string, { lignes: unknown[]; count?: number; erreur?: unknown }>,
  appels: [] as { table: string; colonnes: string }[],
}))

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      const q = {
        select: (colonnes: string) => { faux.appels.push({ table, colonnes }); return q },
        eq: () => q, order: () => q,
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

afterEach(() => { faux.tables = {}; faux.appels = [] })

const ligne = {
  id: 'v1', dossier_id: 'd1', annee: 2026, immobilisation_id: 'b1', libelle: null, genre: 'voiture_particuliere', norme_co2: 'wltp',
  co2: 130, premiere_mise_en_circulation: '2024-06-01', part_pro_numerateur: 70, part_pro_denominateur: 100,
  loyer_non_deductible: null, location_debut: null, location_fin: null, modifiee_le: '2026-02-01T10:00:00+00:00',
}
const bien = {
  id: 'b1', dossier_id: 'd1', libelle: 'Voiture', valeur: 30000, date_acquisition: '2025-01-01', date_mise_en_service: null,
  duree_annees: 5, cumul_repris: null, cumul_repris_au: null,
}

describe('la lecture des véhicules aux frais réels', () => {
  it('drapeau baissé : « absents », sans aucun appel', async () => {
    expect(await lireLesVehiculesAuReelSelon('d1', false)).toEqual({ dossierId: 'd1', etat: 'absents' })
    expect(faux.appels).toEqual([])
  })

  it('levé : les lignes et le registre, sous leurs colonnes nommées ; les sorties sous leur propre drapeau, baissé', async () => {
    faux.tables = { vehicules_au_reel: { lignes: [ligne] }, immobilisations: { lignes: [bien] } }
    const l = await lireLesVehiculesAuReelSelon('d1', true)
    expect(l).toMatchObject({ etat: 'lus', lignes: [ligne], biens: [{ id: 'b1', libelle: 'Voiture', valeur: 30000 }] })
    expect(l.etat === 'lus' && l.sorties.size).toBe(0)
    expect(faux.appels).toEqual([
      { table: 'vehicules_au_reel', colonnes: COLONNES_DES_VEHICULES_AU_REEL },
      { table: 'immobilisations', colonnes: COLONNES_DU_REGISTRE },
    ])
  })

  it('une lecture partielle, ratée, ou une ligne d’une autre forme : illisible', async () => {
    faux.tables = { vehicules_au_reel: { lignes: [ligne], count: 2 }, immobilisations: { lignes: [bien] } }
    expect((await lireLesVehiculesAuReelSelon('d1', true)).etat).toBe('illisibles')
    faux.tables = { vehicules_au_reel: { lignes: [], erreur: { message: 'refus' } }, immobilisations: { lignes: [bien] } }
    expect((await lireLesVehiculesAuReelSelon('d1', true)).etat).toBe('illisibles')
    faux.tables = { vehicules_au_reel: { lignes: [{ ...ligne, genre: 'autre' }] }, immobilisations: { lignes: [bien] } }
    expect(await lireLesVehiculesAuReelSelon('d1', true)).toMatchObject({ etat: 'illisibles', motif: 'une ligne n’a pas la forme que la base écrit' })
    faux.tables = { vehicules_au_reel: { lignes: [ligne] }, immobilisations: { lignes: [{ ...bien, valeur: '30000' }] } }
    expect((await lireLesVehiculesAuReelSelon('d1', true)).etat).toBe('illisibles')
    faux.tables = { vehicules_au_reel: { lignes: [ligne] }, immobilisations: { lignes: [bien], count: 3 } }
    expect(await lireLesVehiculesAuReelSelon('d1', true)).toMatchObject({ etat: 'illisibles', motif: expect.stringContaining('le registre') })
  })
})
