import { afterEach, describe, expect, it, vi } from 'vitest'
import { COLONNES_DU_DOSSIER, lireLesDeductionsDuMedecinSelon } from './deductionsDuMedecinLecture'
import { COLONNES_DES_DEDUCTIONS_DU_MEDECIN } from './deductionsDuMedecinVue'

// LA LECTURE DES DONNÉES DES DÉDUCTIONS DU MÉDECIN : drapeau baissé, aucun appel ; levé, les lignes et le dossier lus en entier sous
// leurs colonnes nommées, et toute lecture partielle, ratée ou d'une autre forme rendue illisible.

const faux = vi.hoisted(() => ({
  tables: {} as Record<string, { lignes: unknown[]; count?: number; erreur?: unknown }>,
  appels: [] as { table: string; colonnes: string; filtres: [string, unknown][] }[],
}))

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      const appel = { table, colonnes: '', filtres: [] as [string, unknown][] }
      const q = {
        select: (colonnes: string) => { appel.colonnes = colonnes; faux.appels.push(appel); return q },
        eq: (c: string, v: unknown) => { appel.filtres.push([c, v]); return q },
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

afterEach(() => { faux.tables = {}; faux.appels = [] })

const ligne = {
  id: 'm1', dossier_id: 'd1', annee: 2025, secteur: 'secteur_1', categorie: 'omnipraticien', option_2_pourcent: true,
  option_2_pourcent_saisie_le: '2025-01-02T09:00:00+00:00', honoraires_conventionnels_centimes: 8_000_000,
  depot_de_la_2035: null, modifiee_le: '2025-01-02T09:00:00+00:00',
}
const dossier = { id: 'd1', code_naf: '86.21Z', forme_juridique: '1000' }

describe('la lecture des données des déductions du médecin', () => {
  it('drapeau baissé : « absentes », sans aucun appel', async () => {
    expect(await lireLesDeductionsDuMedecinSelon('d1', false)).toEqual({ dossierId: 'd1', etat: 'absentes' })
    expect(faux.appels).toEqual([])
  })

  it('levé : les lignes et le dossier, sous leurs colonnes nommées, filtrés sur le dossier', async () => {
    faux.tables = { deductions_du_medecin: { lignes: [ligne] }, dossiers: { lignes: [dossier] } }
    expect(await lireLesDeductionsDuMedecinSelon('d1', true))
      .toEqual({ dossierId: 'd1', etat: 'lues', lignes: [ligne], codeNaf: '86.21Z', formeJuridique: '1000' })
    expect(faux.appels).toEqual([
      { table: 'deductions_du_medecin', colonnes: COLONNES_DES_DEDUCTIONS_DU_MEDECIN, filtres: [['dossier_id', 'd1']] },
      { table: 'dossiers', colonnes: COLONNES_DU_DOSSIER, filtres: [['id', 'd1']] },
    ])
  })

  it('une lecture partielle, ratée, un dossier absent ou d’une autre forme, une ligne d’une autre forme ou en double : illisible', async () => {
    const cas: Record<string, { lignes: unknown[]; count?: number; erreur?: unknown }>[] = [
      { deductions_du_medecin: { lignes: [ligne], count: 2 }, dossiers: { lignes: [dossier] } },
      { deductions_du_medecin: { lignes: [], erreur: { message: 'refus' } }, dossiers: { lignes: [dossier] } },
      { deductions_du_medecin: { lignes: [ligne] }, dossiers: { lignes: [] } },
      { deductions_du_medecin: { lignes: [ligne] }, dossiers: { lignes: [{ ...dossier, code_naf: 8621 }] } },
      { deductions_du_medecin: { lignes: [{ ...ligne, annee: '2025' }] }, dossiers: { lignes: [dossier] } },
      { deductions_du_medecin: { lignes: [ligne, { ...ligne, id: 'm2' }] }, dossiers: { lignes: [dossier] } },
    ]
    for (const tables of cas) {
      faux.tables = tables
      expect((await lireLesDeductionsDuMedecinSelon('d1', true)).etat, JSON.stringify(tables)).toBe('illisibles')
    }
  })
})
