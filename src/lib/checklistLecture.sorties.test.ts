import { afterEach, describe, expect, it, vi } from 'vitest'
import { lireLaChecklist } from './checklistLecture'
import { PLAN_PAR_DEFAUT } from './planComptable'

// UNE SEULE LECTURE DES SORTIES PAR RELECTURE DE LA VUE D'ENSEMBLE (SORTIE7, 04/12/2026). Les véhicules aux frais réels reçoivent
// la lecture des sorties que la liste fait pour ses propres points (`DonneesDeLaChecklist.sorties`), jamais une seconde : deux
// lectures pouvaient voir deux états si une sortie s'écrivait entre elles. Un faux client permissif (toute collection vide, lue en
// entier) compte les appels à `sorties_d_immobilisations` ; les deux drapeaux sont joués par un accesseur, levés et baissés.
// Données FICTIVES.

const etat = vi.hoisted(() => ({
  sortiesPrevues: false, vehiculesPrevus: false, appels: {} as Record<string, number>,
  sorties: { lignes: [] as unknown[], count: null as number | null },
}))

vi.mock('./sortieDImmobilisationEnBase', async (original) => {
  const vrai = await original<typeof import('./sortieDImmobilisationEnBase')>()
  return { ...vrai, get SORTIE_D_IMMOBILISATION_PREVUE() { return etat.sortiesPrevues } }
})
vi.mock('./vehiculesAuReelEnBase', async (original) => {
  const vrai = await original<typeof import('./vehiculesAuReelEnBase')>()
  return { ...vrai, get VEHICULES_AU_REEL_PREVUS() { return etat.vehiculesPrevus } }
})

vi.mock('./supabase', () => {
  // Une chaîne qui accepte tout filtre et se résout en une collection vide, lue en entier (`count` 0) ; les sorties rendent ce
  // que le cas pose.
  const chaine = (table: string): unknown => {
    const reponse = () => {
      if (table === 'sorties_d_immobilisations') {
        return { data: etat.sorties.lignes, error: null, count: etat.sorties.count ?? etat.sorties.lignes.length }
      }
      return { data: [], error: null, count: 0 }
    }
    const q: Record<string, unknown> = new Proxy({}, {
      get: (_c, nom) => {
        if (nom === 'then') return (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(reponse()).then(ok, ko)
        if (nom === 'maybeSingle' || nom === 'single') return () => Promise.resolve({ data: null, error: null })
        return () => q
      },
    })
    return q
  }
  return {
    supabase: {
      from: (table: string) => { etat.appels[table] = (etat.appels[table] ?? 0) + 1; return chaine(table) },
      rpc: () => chaine('rpc'),
    },
  }
})

afterEach(() => {
  etat.sortiesPrevues = false; etat.vehiculesPrevus = false; etat.appels = {}; etat.sorties = { lignes: [], count: null }
})

describe('la Vue d’ensemble lit les sorties une seule fois (SORTIE7)', () => {
  it('les deux drapeaux levés : une lecture des sorties, que les véhicules reçoivent', async () => {
    etat.sortiesPrevues = true; etat.vehiculesPrevus = true
    const lue = await lireLaChecklist('d1', false, PLAN_PAR_DEFAUT, null)
    expect(etat.appels.sorties_d_immobilisations).toBe(1)
    expect(etat.appels.vehicules_au_reel).toBe(1)
    expect(lue.sorties).toEqual({ etat: 'lues', sorties: [] })
    // Une seconde relecture : une lecture de plus, pas deux.
    await lireLaChecklist('d1', false, PLAN_PAR_DEFAUT, null)
    expect(etat.appels.sorties_d_immobilisations).toBe(2)
  })

  it('les sorties lues en partie : illisibles pour la liste ET pour les véhicules, d’une seule lecture', async () => {
    etat.sortiesPrevues = true; etat.vehiculesPrevus = true
    etat.sorties = { lignes: [], count: 3 }
    const lue = await lireLaChecklist('d1', false, PLAN_PAR_DEFAUT, null)
    expect(etat.appels.sorties_d_immobilisations).toBe(1)
    expect(lue.sorties).toBeNull()
    expect(lue.vehiculesAuReel).toMatchObject({ etat: 'illisibles', motif: expect.stringContaining('les sorties du registre') })
  })

  it('les véhicules baissés : la lecture des sorties de la liste seule', async () => {
    etat.sortiesPrevues = true
    await lireLaChecklist('d1', false, PLAN_PAR_DEFAUT, null)
    expect(etat.appels.sorties_d_immobilisations).toBe(1)
    expect(etat.appels.vehicules_au_reel).toBeUndefined()
  })

  it('les deux drapeaux baissés : aucune lecture des sorties ni des véhicules', async () => {
    const lue = await lireLaChecklist('d1', false, PLAN_PAR_DEFAUT, null)
    expect(etat.appels.sorties_d_immobilisations).toBeUndefined()
    expect(etat.appels.vehicules_au_reel).toBeUndefined()
    expect(lue.sorties).toEqual({ etat: 'absentes' })
  })
})
