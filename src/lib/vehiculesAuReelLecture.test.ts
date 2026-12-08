import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LectureDesSorties } from './sortiesDImmobilisationsLecture'
import { COLONNES_DU_REGISTRE, lireLesVehiculesAuReelSelon, lireLesVehiculesDesMoteursSelon } from './vehiculesAuReelLecture'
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

afterEach(() => { faux.tables = {}; faux.appels = []; sortiesDemandees = 0 })

// La lecture des sorties que l'appelant passe (SORTIE7) : comptée, jamais refaite ici.
let sortiesDemandees = 0
const sortiesAbsentes = (): Promise<LectureDesSorties> => { sortiesDemandees++; return Promise.resolve({ dossierId: 'd1', etat: 'absentes' }) }

const ligne = {
  id: 'v1', dossier_id: 'd1', annee: 2026, immobilisation_id: 'b1', libelle: null, genre: 'voiture_particuliere', norme_co2: 'wltp',
  co2: 130, premiere_mise_en_circulation: '2024-06-01', part_pro_numerateur: 70, part_pro_denominateur: 100,
  loyer_non_deductible: null, loyers_de_l_annee: null, location_debut: null, location_fin: null, modifiee_le: '2026-02-01T10:00:00+00:00',
}
const bien = {
  id: 'b1', dossier_id: 'd1', libelle: 'Voiture', valeur: 30000, date_acquisition: '2025-01-01', date_mise_en_service: null,
  duree_annees: 5, cumul_repris: null, cumul_repris_au: null,
}

describe('la lecture des véhicules aux frais réels', () => {
  it('drapeau baissé : « absents », sans aucun appel', async () => {
    expect(await lireLesVehiculesAuReelSelon('d1', false, sortiesAbsentes)).toEqual({ dossierId: 'd1', etat: 'absents' })
    expect(faux.appels).toEqual([])
    expect(sortiesDemandees).toBe(0)
  })

  it('levé : les lignes et le registre, sous leurs colonnes nommées ; les sorties sous leur propre drapeau, baissé', async () => {
    faux.tables = { vehicules_au_reel: { lignes: [ligne] }, immobilisations: { lignes: [bien] } }
    const l = await lireLesVehiculesAuReelSelon('d1', true, sortiesAbsentes)
    expect(l).toMatchObject({ etat: 'lus', lignes: [ligne], biens: [{ id: 'b1', libelle: 'Voiture', valeur: 30000 }] })
    expect(l.etat === 'lus' && l.sorties.size).toBe(0)
    expect(faux.appels).toEqual([
      { table: 'vehicules_au_reel', colonnes: COLONNES_DES_VEHICULES_AU_REEL },
      { table: 'immobilisations', colonnes: COLONNES_DU_REGISTRE },
    ])
  })

  it('une lecture partielle, ratée, ou une ligne d’une autre forme : illisible', async () => {
    faux.tables = { vehicules_au_reel: { lignes: [ligne], count: 2 }, immobilisations: { lignes: [bien] } }
    expect((await lireLesVehiculesAuReelSelon('d1', true, sortiesAbsentes)).etat).toBe('illisibles')
    faux.tables = { vehicules_au_reel: { lignes: [], erreur: { message: 'refus' } }, immobilisations: { lignes: [bien] } }
    expect((await lireLesVehiculesAuReelSelon('d1', true, sortiesAbsentes)).etat).toBe('illisibles')
    faux.tables = { vehicules_au_reel: { lignes: [{ ...ligne, genre: 'autre' }] }, immobilisations: { lignes: [bien] } }
    expect(await lireLesVehiculesAuReelSelon('d1', true, sortiesAbsentes)).toMatchObject({ etat: 'illisibles', motif: 'une ligne n’a pas la forme que la base écrit' })
    faux.tables = { vehicules_au_reel: { lignes: [ligne] }, immobilisations: { lignes: [{ ...bien, valeur: '30000' }] } }
    expect((await lireLesVehiculesAuReelSelon('d1', true, sortiesAbsentes)).etat).toBe('illisibles')
    faux.tables = { vehicules_au_reel: { lignes: [ligne] }, immobilisations: { lignes: [bien], count: 3 } }
    expect(await lireLesVehiculesAuReelSelon('d1', true, sortiesAbsentes)).toMatchObject({ etat: 'illisibles', motif: expect.stringContaining('le registre') })
  })
  it('les sorties reçues de l’appelant (SORTIE7) : lues une fois par lui, jamais ici ; illisibles ou d’un autre dossier, la section l’est', async () => {
    faux.tables = { vehicules_au_reel: { lignes: [ligne] }, immobilisations: { lignes: [bien] } }
    const sortie = {
      id: 's1', dossier_id: 'd1', immobilisation_id: 'b1', date_sortie: '2026-06-30',
    } as unknown as Extract<LectureDesSorties, { etat: 'lues' }>['sorties'][number]
    const lues: LectureDesSorties = { dossierId: 'd1', etat: 'lues', sorties: [sortie], conditions: { debutActivite: null, recettes: new Map(), motif: null } }
    const l = await lireLesVehiculesAuReelSelon('d1', true, () => Promise.resolve(lues))
    expect(l.etat === 'lus' && [...l.sorties]).toEqual([['b1', '2026-06-30']])
    expect(l.etat === 'lus' && l.sortiesDuRegistre).toEqual({ etat: 'lues', sorties: [sortie] })
    expect(faux.appels.map((a) => a.table)).not.toContain('sorties_d_immobilisations')
    expect(await lireLesVehiculesAuReelSelon('d1', true, () => Promise.resolve({ dossierId: 'd1', etat: 'illisibles', motif: 'refus' })))
      .toMatchObject({ etat: 'illisibles', motif: 'les sorties du registre : refus' })
    expect(await lireLesVehiculesAuReelSelon('d1', true, () => Promise.resolve({ ...lues, dossierId: 'd2' })))
      .toMatchObject({ etat: 'illisibles', motif: 'les sorties du registre d’un autre dossier' })
  })
})

// LA LECTURE DES MOTEURS (08/12/2026, trouvé en levant le drapeau) : la Vue d'ensemble et Clôture lisent le registre pour leur 2035, et
// l'onglet Révision le leur partage ; la lecture de leurs véhicules ne le relit pas, et un registre lu en partie ne rend pas leurs
// véhicules illisibles — c'est leur propre lecture du registre qui le dit et retient la 2035, comme hier.
describe('la lecture des véhicules pour les moteurs', () => {
  it('drapeau baissé : « absents », sans aucun appel', async () => {
    expect(await lireLesVehiculesDesMoteursSelon('d1', false, sortiesAbsentes)).toEqual({ dossierId: 'd1', etat: 'absents' })
    expect(faux.appels).toEqual([])
    expect(sortiesDemandees).toBe(0)
  })

  it('levé : les lignes et les sorties reçues, jamais le registre — même lu en partie, il ne la rend pas illisible', async () => {
    faux.tables = { vehicules_au_reel: { lignes: [ligne] }, immobilisations: { lignes: [bien], count: 3 } }
    expect(await lireLesVehiculesDesMoteursSelon('d1', true, sortiesAbsentes))
      .toEqual({ dossierId: 'd1', etat: 'lus', lignes: [ligne], sortiesDuRegistre: { etat: 'absentes' } })
    expect(faux.appels).toEqual([{ table: 'vehicules_au_reel', colonnes: COLONNES_DES_VEHICULES_AU_REEL }])
    expect(sortiesDemandees).toBe(1)
  })

  it('les véhicules lus en partie, ratés ou d’une autre forme, les sorties illisibles ou d’un autre dossier : illisible', async () => {
    faux.tables = { vehicules_au_reel: { lignes: [ligne], count: 2 } }
    expect(await lireLesVehiculesDesMoteursSelon('d1', true, sortiesAbsentes)).toMatchObject({ etat: 'illisibles', motif: expect.stringContaining('les véhicules') })
    faux.tables = { vehicules_au_reel: { lignes: [], erreur: { message: 'refus' } } }
    expect((await lireLesVehiculesDesMoteursSelon('d1', true, sortiesAbsentes)).etat).toBe('illisibles')
    faux.tables = { vehicules_au_reel: { lignes: [{ ...ligne, genre: 'autre' }] } }
    expect(await lireLesVehiculesDesMoteursSelon('d1', true, sortiesAbsentes)).toMatchObject({ etat: 'illisibles', motif: 'une ligne n’a pas la forme que la base écrit' })
    faux.tables = { vehicules_au_reel: { lignes: [ligne] } }
    expect(await lireLesVehiculesDesMoteursSelon('d1', true, () => Promise.resolve({ dossierId: 'd1', etat: 'illisibles', motif: 'refus' })))
      .toEqual({ dossierId: 'd1', etat: 'illisibles', motif: 'les sorties du registre : refus' })
    expect(await lireLesVehiculesDesMoteursSelon('d1', true, () => Promise.resolve({ dossierId: 'd2', etat: 'absentes' })))
      .toEqual({ dossierId: 'd1', etat: 'illisibles', motif: 'les sorties du registre d’un autre dossier' })
    expect(faux.appels.map((a) => a.table)).not.toContain('immobilisations')
  })
})
