import { afterEach, describe, expect, it, vi } from 'vitest'
import { lireLeStatutPourLaNatureTaxable } from './franchiseDesRecettesTaxablesLecture'

// LE STATUT DE TVA D'UN DOSSIER, POUR OFFRIR LA NATURE « TAXABLE » (TVACMP-Q1 (A), la préparée 43) : une ligne par sa clé, sous des
// colonnes nommées ; l'erreur lue ; un dossier qui ne revient pas, un autre dossier, un statut inconnu ou un rejet rendent le motif.
// Données FICTIVES.

const faux = vi.hoisted(() => ({
  reponse: { data: null as unknown, error: null as unknown },
  leve: false,
  appels: [] as { table: string; colonnes: string; filtres: string[] }[],
}))

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      const appel = { table, colonnes: '', filtres: [] as string[] }
      faux.appels.push(appel)
      const q = {
        select: (colonnes: string) => { appel.colonnes = colonnes; return q },
        eq: (c: string, v: unknown) => { appel.filtres.push(`${c}=${String(v)}`); return q },
        maybeSingle: () => (faux.leve ? Promise.reject(new Error('réseau coupé')) : Promise.resolve(faux.reponse)),
      }
      return q
    },
  },
}))

afterEach(() => { faux.reponse = { data: null, error: null }; faux.leve = false; faux.appels = [] })

describe('lireLeStatutPourLaNatureTaxable', () => {
  it('lit le statut du dossier par sa clé, sous ses colonnes nommées', async () => {
    faux.reponse = { data: { id: 'd1', statut_tva: 'exonere' }, error: null }
    expect(await lireLeStatutPourLaNatureTaxable('d1')).toEqual({ etat: 'lu', statut: 'exonere' })
    expect(faux.appels).toEqual([{ table: 'dossiers', colonnes: 'id, statut_tva', filtres: ['id=d1'] }])
    faux.reponse = { data: { id: 'd1', statut_tva: null }, error: null }
    expect(await lireLeStatutPourLaNatureTaxable('d1')).toEqual({ etat: 'lu', statut: null })
  })

  it('une erreur, aucune ligne, un autre dossier, un statut inconnu, un rejet : le motif, jamais un statut', async () => {
    const cas: { data: unknown; error: unknown }[] = [
      { data: null, error: { message: 'permission denied' } },
      { data: null, error: null },
      { data: { id: 'd2', statut_tva: 'exonere' }, error: null },
      { data: { id: 'd1', statut_tva: 'exoneree' }, error: null },
    ]
    for (const reponse of cas) {
      faux.reponse = reponse
      expect((await lireLeStatutPourLaNatureTaxable('d1')).etat, JSON.stringify(reponse)).toBe('illisible')
    }
    faux.leve = true
    expect(await lireLeStatutPourLaNatureTaxable('d1')).toMatchObject({ etat: 'illisible' })
  })
})
