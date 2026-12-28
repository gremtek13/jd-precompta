import { beforeEach, describe, expect, it, vi } from 'vitest'

// remede-releve#2 (relecture adverse du 26/12/2026) : les citations du remède et de la validation partaient en une seule requête
// `in` sans tranche ; au-delà d'une centaine de mouvements, l'adresse de la requête dépasse ce que le serveur accepte, la lecture
// échouait pour toujours, aucun retrait ne s'offrait et la validation restait retenue. Le faux client refuse, comme le serveur, une
// liste `in` de plus de cent identifiants, et rend les citations de chaque table pour les identifiants demandés. Données FICTIVES.
const etat = vi.hoisted(() => ({
  listes: [] as { table: string; taille: number }[],
  // Par table, les lignes qu'elle porte : { ligne_bancaire_id, retire_le? }.
  tables: {} as Record<string, { ligne_bancaire_id: string; retire_le?: string | null }[]>,
  refuserLaTable: null as string | null,
}))

vi.mock('./supabase', () => {
  const requete = (table: string) => {
    let ids: string[] = []
    let debut = 0
    let fin = 0
    const constructeur = {
      select: () => constructeur,
      eq: () => constructeur,
      in: (_colonne: string, liste: string[]) => { ids = liste; return constructeur },
      order: () => constructeur,
      range: (a: number, b: number) => { debut = a; fin = b; return constructeur },
      then: (resoudre: (r: unknown) => unknown) => {
        etat.listes.push({ table, taille: ids.length })
        if (ids.length > 100 || etat.refuserLaTable === table) {
          return Promise.resolve({ data: null, error: { code: '414', message: 'URI Too Long' }, count: null }).then(resoudre)
        }
        const toutes = (etat.tables[table] ?? []).filter((l) => ids.includes(l.ligne_bancaire_id))
        return Promise.resolve({ data: toutes.slice(debut, fin + 1), error: null, count: toutes.length }).then(resoudre)
      },
    }
    return constructeur
  }
  return { supabase: { from: (table: string) => requete(table) } }
})

import { lireLesCitations } from './remedeDuReleveLecture'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `m-${String(i).padStart(3, '0')}`)

describe('lireLesCitations — en tranches de cent identifiants (remede-releve#2)', () => {
  beforeEach(() => {
    etat.listes = []
    etat.tables = {}
    etat.refuserLaTable = null
  })

  it('250 mouvements : trois tranches par table, aucune liste de plus de cent, les citations de chaque tranche réunies', async () => {
    etat.tables = {
      ecritures_brouillon: [{ ligne_bancaire_id: 'm-005' }, { ligne_bancaire_id: 'm-150' }, { ligne_bancaire_id: 'm-249' }],
      justificatifs_proposes: [
        { ligne_bancaire_id: 'm-010', retire_le: null },
        { ligne_bancaire_id: 'm-120', retire_le: '2026-12-01T10:00:00Z' },
        { ligne_bancaire_id: 'm-120', retire_le: '2026-12-02T10:00:00Z' },
        { ligne_bancaire_id: 'm-220', retire_le: '2026-12-03T10:00:00Z' },
      ],
      reglements_groupes: [{ ligne_bancaire_id: 'm-199' }],
    }
    const lues = await lireLesCitations('dossier-de-test', ids(250))
    expect(lues).not.toBeNull()
    expect(Math.max(...etat.listes.map((l) => l.taille))).toBe(100)
    expect(etat.listes.filter((l) => l.table === 'ecritures_brouillon').map((l) => l.taille)).toEqual([100, 100, 50])
    expect([...(lues?.ecritures ?? [])].sort()).toEqual(['m-005', 'm-150', 'm-249'])
    expect([...(lues?.reglementsGroupes ?? [])]).toEqual(['m-199'])
    // Les propositions qui attendent retiennent ; les écartées se comptent, d'une tranche à l'autre.
    expect([...(lues?.justificatifs ?? [])]).toEqual(['m-010'])
    expect(lues?.justificatifsEcartes).toEqual(new Map([['m-120', 2], ['m-220', 1]]))
    expect(lues?.encaissements.size).toBe(0)
  })

  it('cent mouvements : une seule requête par table, comme hier', async () => {
    const lues = await lireLesCitations('dossier-de-test', ids(100))
    expect(lues).not.toBeNull()
    expect(etat.listes.map((l) => l.taille)).toEqual(Array(7).fill(100))
  })

  it('une tranche refusée rend nul : aucun retrait ne s’offre sur une lecture en partie', async () => {
    etat.refuserLaTable = 'precisions_mouvements'
    expect(await lireLesCitations('dossier-de-test', ids(150))).toBeNull()
  })

  it('aucun identifiant : aucune requête, aucune citation', async () => {
    const lues = await lireLesCitations('dossier-de-test', [])
    expect(etat.listes).toEqual([])
    expect(lues?.ecritures.size).toBe(0)
  })
})
