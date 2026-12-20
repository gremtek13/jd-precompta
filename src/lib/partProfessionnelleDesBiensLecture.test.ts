import { afterEach, describe, expect, it, vi } from 'vitest'
import { filtrer, predicatEq, type Predicat } from '../test/filtresPostgrest'
import type { PartProfessionnelleEnBase } from './partProfessionnelleDesBiens'
import {
  COLONNES_DES_PARTS_PROFESSIONNELLES, lireLesPartsDeLaSectionSelon, lireLesPartsProfessionnellesSelon, partDeLaLigne,
} from './partProfessionnelleDesBiensLecture'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import type { LectureDeLaSectionDesVehicules } from './vehiculesAuReelLecture'

// LA LECTURE DES PARTS PROFESSIONNELLES DES BIENS (MIXTE3) : le drapeau baissé, aucun appel ; levé, les lignes du dossier lues en
// entier sous leurs colonnes nommées, par un faux client qui APPLIQUE le filtre du dossier ; toute lecture partielle, ratée ou d'une
// autre forme rendue illisible ; la section reçoit le registre, les sorties et les véhicules de la lecture des véhicules, une seule.

const faux = vi.hoisted(() => ({
  lignes: [] as Record<string, unknown>[],
  count: null as number | null,
  erreur: null as unknown,
  appels: [] as { table: string; colonnes: string }[],
}))

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      const predicats: Predicat[] = []
      const q = {
        select: (colonnes: string) => { faux.appels.push({ table, colonnes }); return q },
        eq: (c: string, v: unknown) => { predicats.push(predicatEq(c, v)); return q },
        order: () => q,
        range: (debut: number, fin: number) => {
          const vues = filtrer(faux.lignes, predicats)
          return Promise.resolve(faux.erreur
            ? { data: null, error: faux.erreur, count: null }
            : { data: vues.slice(debut, fin + 1), error: null, count: faux.count ?? vues.length })
        },
      }
      return q
    },
  },
}))

afterEach(() => { faux.lignes = []; faux.count = null; faux.erreur = null; faux.appels = []; vehiculesDemandes = 0 })

// Une ligne telle que le faux client la tient (un objet littéral, que les filtres lisent).
const enLigne = (p: PartProfessionnelleEnBase): Record<string, unknown> => ({ ...p })
const ligne = (p: Partial<PartProfessionnelleEnBase> = {}): PartProfessionnelleEnBase => ({
  id: 'p1', dossier_id: 'd1', immobilisation_id: 'b1', annee: 2026, part_pro_numerateur: 2, part_pro_denominateur: 3,
  cree_par: 'u1', cree_le: '2026-02-01T10:00:00+00:00', modifiee_le: '2026-02-01T10:00:00+00:00', ...p,
})
const bien = { id: 'b1', libelle: 'Ordinateur', valeur: 3000, date_acquisition: '2025-01-01', date_mise_en_service: null,
  duree_annees: 3, cumul_repris: null, cumul_repris_au: null }
let vehiculesDemandes = 0
const vehicules = (l: LectureDeLaSectionDesVehicules) => () => { vehiculesDemandes++; return Promise.resolve(l) }
const vehiculesLus: LectureDeLaSectionDesVehicules = {
  dossierId: 'd1', etat: 'lus', lignes: [], biens: [bien], sorties: new Map([['b1', '2027-01-01']]), sortiesDuRegistre: SORTIES_ABSENTES,
}

describe('la lecture des parts professionnelles des biens', () => {
  it('drapeau baissé : « absentes », sans aucun appel, ni des parts ni des véhicules', async () => {
    expect(await lireLesPartsProfessionnellesSelon('d1', false)).toEqual({ dossierId: 'd1', etat: 'absentes' })
    expect(await lireLesPartsDeLaSectionSelon('d1', false, vehicules(vehiculesLus))).toEqual({ dossierId: 'd1', etat: 'absentes' })
    expect(faux.appels).toEqual([])
    expect(vehiculesDemandes).toBe(0)
  })

  it('levé : les lignes du dossier seul, sous leurs colonnes nommées', async () => {
    faux.lignes = [enLigne(ligne()), enLigne(ligne({ id: 'p2', dossier_id: 'd2' }))]
    expect(await lireLesPartsProfessionnellesSelon('d1', true)).toEqual({ dossierId: 'd1', etat: 'lues', parts: [ligne()] })
    expect(faux.appels).toEqual([{ table: 'parts_professionnelles_des_biens', colonnes: COLONNES_DES_PARTS_PROFESSIONNELLES }])
  })

  it('une lecture partielle, ratée, ou une ligne d’une autre forme : illisibles', async () => {
    faux.lignes = [enLigne(ligne())]
    faux.count = 2
    expect((await lireLesPartsProfessionnellesSelon('d1', true)).etat).toBe('illisibles')
    faux.count = null
    faux.erreur = { code: '42P01', message: 'relation does not exist' }
    expect((await lireLesPartsProfessionnellesSelon('d1', true)).etat).toBe('illisibles')
    faux.erreur = null
    faux.lignes = [enLigne(ligne({ part_pro_numerateur: 4, part_pro_denominateur: 3 }))]
    expect(await lireLesPartsProfessionnellesSelon('d1', true)).toMatchObject({ etat: 'illisibles', motif: 'une part professionnelle n’a pas la forme que la base écrit' })
  })

  it('la forme d’une ligne : l’autre dossier, une année hors des bornes, un instant absent', () => {
    expect(partDeLaLigne(ligne(), 'd1')).toEqual(ligne())
    expect(partDeLaLigne(ligne(), 'd2')).toBeNull()
    expect(partDeLaLigne({ ...ligne(), annee: 1999 }, 'd1')).toBeNull()
    expect(partDeLaLigne({ ...ligne(), modifiee_le: null }, 'd1')).toBeNull()
    expect(partDeLaLigne({ ...ligne(), part_pro_numerateur: 0 }, 'd1')).toBeNull()
  })

  it('la section : les parts, le registre, les sorties et les véhicules d’une seule lecture des véhicules', async () => {
    faux.lignes = [enLigne(ligne())]
    const l = await lireLesPartsDeLaSectionSelon('d1', true, vehicules(vehiculesLus))
    expect(l).toMatchObject({ etat: 'lues', parts: [ligne()], biens: [bien], vehiculesAuReel: [] })
    expect(l.etat === 'lues' && l.sorties.get('b1')).toBe('2027-01-01')
    expect(vehiculesDemandes).toBe(1)
  })

  it('la section : des véhicules illisibles, absents ou d’un autre dossier la rendent illisible', async () => {
    faux.lignes = [enLigne(ligne())]
    expect((await lireLesPartsDeLaSectionSelon('d1', true, vehicules({ dossierId: 'd1', etat: 'illisibles', motif: 'x' }))).etat).toBe('illisibles')
    expect((await lireLesPartsDeLaSectionSelon('d1', true, vehicules({ dossierId: 'd1', etat: 'absents' }))).etat).toBe('illisibles')
    expect((await lireLesPartsDeLaSectionSelon('d1', true, vehicules({ ...vehiculesLus, dossierId: 'd2' }))).etat).toBe('illisibles')
  })
})
