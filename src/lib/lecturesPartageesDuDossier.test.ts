import { afterEach, describe, expect, it, vi } from 'vitest'
import { copieDe, dansLOrdreDesId, lireLesLecturesPartagees, partageesDu } from './lecturesPartageesDuDossier'
import { lireLaChecklist } from './checklistLecture'
import { PLAN_PAR_DEFAUT } from './planComptable'

// LES LECTURES QUE LA VUE D'ENSEMBLE ET CLÔTURE PARTAGENT DANS L'ONGLET RÉVISION (04/12/2026). La Vue d'ensemble qui les reçoit
// n'en refait aucune ; celles d'un autre dossier ne servent jamais ; une lecture partielle ou refusée reste du côté fermé ; chaque
// consommateur a sa copie. Un faux client permissif (toute collection vide, lue en entier) compte les lectures. Données FICTIVES.

const etat = vi.hoisted(() => ({ appels: {} as Record<string, number>, controlesRejettent: false }))

vi.mock('./controlesReleves', async (original) => {
  const vrai = await original<typeof import('./controlesReleves')>()
  return {
    ...vrai,
    chargerControlesReleves: (dossierId: string) => (etat.controlesRejettent
      ? Promise.reject(new Error('lecture refusée'))
      : vrai.chargerControlesReleves(dossierId)),
  }
})
vi.mock('./supabase', () => {
  const chaine = (): unknown => {
    const q: Record<string, unknown> = new Proxy({}, {
      get: (_c, nom) => {
        if (nom === 'then') {
          return (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: 0 }).then(ok, ko)
        }
        if (nom === 'maybeSingle' || nom === 'single') return () => Promise.resolve({ data: null, error: null })
        return () => q
      },
    })
    return q
  }
  return {
    supabase: {
      from: (table: string) => { etat.appels[table] = (etat.appels[table] ?? 0) + 1; return chaine() },
      rpc: () => chaine(),
    },
  }
})

afterEach(() => { etat.appels = {}; etat.controlesRejettent = false })

// Les tables que la Vue d'ensemble lit et que le partage porte.
const PARTAGEES = [
  'pieces', 'lignes_bancaires', 'ecritures_brouillon', 'cotisations_declarees', 'immobilisations', 'natures_immobilisation', 'emprunts',
  'ventilations_bancaires', 'reglements_groupes', 'declarations_tva', 'transmissions_factures', 'soldes_reportes', 'exercices_clotures',
  'controles_releves_bancaires', 'piece_textes_ocr',
]

describe('la Vue d’ensemble reçoit les lectures partagées', () => {
  it('de son dossier : elle n’en refait aucune', async () => {
    const partagees = lireLesLecturesPartagees('d1')
    const avant = { ...etat.appels }
    await lireLaChecklist('d1', false, PLAN_PAR_DEFAUT, partagees)
    for (const table of PARTAGEES) expect.soft(etat.appels[table] ?? 0, table).toBe(avant[table] ?? 0)
    // Le plancher : sans le partage, elle les lit bien.
    await lireLaChecklist('d1', false, PLAN_PAR_DEFAUT, null)
    for (const table of PARTAGEES) expect.soft(etat.appels[table] ?? 0, table).toBeGreaterThan(avant[table] ?? 0)
  })

  it('d’un autre dossier : jamais prises, elle lit les siennes', async () => {
    const partagees = lireLesLecturesPartagees('d2')
    const avant = { ...etat.appels }
    expect(partageesDu(partagees, 'd1')).toBeNull()
    await lireLaChecklist('d1', false, PLAN_PAR_DEFAUT, partagees)
    for (const table of PARTAGEES) expect.soft(etat.appels[table] ?? 0, table).toBeGreaterThan(avant[table] ?? 0)
  })

  it('un relevé partagé lu en partie : la liste le dit, et la rupture des relevés se tait — du côté fermé', async () => {
    const partagees = {
      ...lireLesLecturesPartagees('d1'),
      lignes: Promise.resolve({ lignes: [], complete: false, motif: 'lecture interrompue après 0 ligne : refusée' }),
    }
    const lue = await lireLaChecklist('d1', false, PLAN_PAR_DEFAUT, partagees)
    expect(lue.lectureIncomplete).toBe('lecture interrompue après 0 ligne : refusée')
    expect(lue.controlesReleves).toBeNull()
    expect(lue.paiementsPartiels).toBe(true)
  })

  it('des contrôles partagés refusés : nuls pour la liste, comme hier, et le rejet n’échappe à personne', async () => {
    etat.controlesRejettent = true
    const partagees = lireLesLecturesPartagees('d1')
    // Le rejet arrive avant que la liste l'attende : marqué tenu à la prise, il ne passe pas pour un rejet non attendu.
    await new Promise((fin) => setTimeout(fin, 0))
    const lue = await lireLaChecklist('d1', false, PLAN_PAR_DEFAUT, partagees)
    expect(lue.relevesIncoherents).toBeNull()
    expect(lue.controlesReleves).toBeNull()
  })
})

describe('chaque consommateur a sa copie, dans son ordre', () => {
  it('une copie modifiée ne change ni la lecture ni l’autre copie', async () => {
    const lecture = Promise.resolve({ lignes: [{ id: 'b', montant: 1 }, { id: 'a', montant: 2 }], complete: true, motif: null })
    const [une, autre] = await Promise.all([copieDe(lecture), copieDe(lecture)])
    une.lignes.sort((x, y) => x.id.localeCompare(y.id))
    une.lignes[0].montant = 99
    expect(autre.lignes).toEqual([{ id: 'b', montant: 1 }, { id: 'a', montant: 2 }])
    expect((await lecture).lignes).toEqual([{ id: 'b', montant: 1 }, { id: 'a', montant: 2 }])
  })

  it('le brouillon retrié dans l’ordre des identifiants, sa forme gardée', () => {
    const lue = dansLOrdreDesId({
      lignes: [
        { id: '9a1b0000-0000-4000-8000-000000000001' }, { id: '0f2c0000-0000-4000-8000-000000000002' },
        { id: '9a0b0000-0000-4000-8000-000000000003' },
      ],
      complete: false, motif: 'coupée',
    })
    expect(lue.lignes.map((l) => l.id.slice(0, 4))).toEqual(['0f2c', '9a0b', '9a1b'])
    expect(lue).toMatchObject({ complete: false, motif: 'coupée' })
  })
})
