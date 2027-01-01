import { beforeEach, describe, expect, it, vi } from 'vitest'

// sql-22#1 : la lecture de la désignation compte ce que les deux déclencheurs de `cabinets` jugent dans l'ancien dossier
// désigné (fiches liées, modèles et lettres de mission) ; un compte illisible rend la lecture illisible. Données FICTIVES.
// Le reste de ce module (les désignations, les factures qui partent, la garde de la suppression) : dossierDuCabinetSuppression.test.ts.

const faux = vi.hoisted(() => ({
  comptes: {} as Record<string, number>,
  refus: null as string | null,
  lus: [] as { table: string; filtres: string[] }[],
}))

vi.mock('./supabase', () => {
  function chaine(table: string) {
    const filtres: string[] = []
    let enTete = false
    const c: Record<string, unknown> = {}
    Object.assign(c, {
      select: (_colonnes: string, options?: { head?: boolean }) => { enTete = options?.head === true; return c },
      eq: (col: string, val: unknown) => { filtres.push(`${col}=${String(val)}`); return c },
      neq: (col: string, val: unknown) => { filtres.push(`${col}!=${String(val)}`); return c },
      not: (col: string, op: string, val: unknown) => { filtres.push(`${col} not ${op} ${String(val)}`); return c },
      maybeSingle: () => {
        if (table === 'dossiers') return Promise.resolve({ data: { cabinet_id: 'cab', nom: 'Ancien dossier' }, error: null })
        if (table === 'cabinets') return Promise.resolve({ data: { dossier_du_cabinet: 'A' }, error: null })
        return Promise.resolve({ data: null, error: null })
      },
      then: (suite: (r: unknown) => unknown) => {
        faux.lus.push({ table, filtres: [...filtres] })
        if (!enTete) throw new Error(`lecture inattendue de ${table}`)
        if (faux.refus === table) return Promise.resolve({ count: null, error: { message: 'permission denied' } }).then(suite)
        return Promise.resolve({ count: faux.comptes[table] ?? 0, error: null }).then(suite)
      },
    })
    return c
  }
  return { supabase: { from: (table: string) => chaine(table) } }
})

import { lireLaDesignationDuDossier } from './dossierDuCabinetLecture'

beforeEach(() => { faux.comptes = {}; faux.refus = null; faux.lus = [] })

describe('lireLaDesignationDuDossier — les deux déclencheurs de la désignation', () => {
  it('compte les fiches liées, les modèles et les lettres de l’ancien dossier désigné', async () => {
    faux.comptes = { contacts: 2, modeles_lettre_de_mission: 0, lettres_de_mission: 1 }
    const lu = await lireLaDesignationDuDossier('B')
    expect(lu).toMatchObject({ etat: 'lue', dossierActuel: 'A', actuelPorteDesFichesLiees: true, actuelPorteDesLettres: true })
    expect(faux.lus).toContainEqual({ table: 'contacts', filtres: ['dossier_id=A', 'dossier_client_id not is null'] })
    expect(faux.lus).toContainEqual({ table: 'modeles_lettre_de_mission', filtres: ['dossier_id=A'] })
    expect(faux.lus).toContainEqual({ table: 'lettres_de_mission', filtres: ['dossier_id=A'] })
  })

  it('un modèle seul suffit ; rien : aucun refus', async () => {
    faux.comptes = { modeles_lettre_de_mission: 1 }
    expect(await lireLaDesignationDuDossier('B')).toMatchObject({ actuelPorteDesLettres: true, actuelPorteDesFichesLiees: false })
    faux.comptes = {}
    expect(await lireLaDesignationDuDossier('B')).toMatchObject({ actuelPorteDesLettres: false, actuelPorteDesFichesLiees: false })
  })

  it('un compte illisible rend la lecture illisible', async () => {
    for (const table of ['contacts', 'modeles_lettre_de_mission', 'lettres_de_mission']) {
      faux.refus = table
      expect(await lireLaDesignationDuDossier('B')).toMatchObject({ etat: 'illisible', dossierId: 'B' })
    }
  })
})
