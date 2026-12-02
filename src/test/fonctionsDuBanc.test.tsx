// LES LEVIERS DES FONCTIONS DU BANC (outils/captures/fauxSupabase.ts, relecture adverse du 02/12/2026) : `banc-fonction-refusee` et
// `banc-fonction-lente` portent une liste de noms (`*` pour toutes). Sans eux, une fonction rend ce qu'elle rendait ; refusée, l'erreur
// de la base (42501), en promesse comme en chaîne (`caisse_du_client`, que `lireTout` pagine) ; lente, sa réponse servie, plus tard.
// Dans le projet « écrans » : le faux lit ses leviers dans `localStorage`, que jsdom porte.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { supabase } from '../../outils/captures/fauxSupabase'

type Rendu = { data: unknown; error: { code?: string; message?: string } | null; count?: number | null }
interface Chaine extends PromiseLike<Rendu> {
  select(c?: string, o?: object): Chaine
  order(c: string, o?: object): Chaine
  range(d: number, f: number): Chaine
}
const banc = supabase as unknown as { rpc: (nom: string, args: object) => Chaine }

afterEach(() => {
  localStorage.clear()
  vi.useRealTimers()
})

describe('les leviers des fonctions du banc', () => {
  it('sans levier, une fonction rend ce qu’elle rendait', async () => {
    const rendu = await banc.rpc('couverture_du_releve', { p_dossier_id: 'd1' })
    expect(rendu.error).toBeNull()
    expect(Array.isArray(rendu.data)).toBe(true)
  })

  it('refusée par son nom : l’erreur de la base, sans données ; une autre fonction répond', async () => {
    localStorage.setItem('banc-fonction-refusee', 'couverture_du_releve, phase_des_exercices')
    const refusee = await banc.rpc('couverture_du_releve', { p_dossier_id: 'd1' })
    expect(refusee.data).toBeNull()
    expect(refusee.error?.code).toBe('42501')
    expect((await banc.rpc('honoraires_deposes_au_dossier', { p_dossier_id: 'd1' })).error).toBeNull()
  })

  it('refusée sous `*`, une chaîne paginée garde ses maillons et rend le refus', async () => {
    localStorage.setItem('banc-fonction-refusee', '*')
    const rendu = await banc.rpc('caisse_du_client', { p_dossier_id: 'd1', p_annee: 2026 }).select('*', { count: 'exact' }).order('jour').range(0, 999)
    expect(rendu.data).toBeNull()
    expect(rendu.error?.code).toBe('42501')
  })

  it('lente : rien avant quatre secondes, puis la réponse servie, chaîne comprise', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    localStorage.setItem('banc-fonction-lente', 'caisse_du_client')
    let rendu: Rendu | null = null
    void banc.rpc('caisse_du_client', { p_dossier_id: 'd1', p_annee: 2026 }).select('*', { count: 'exact' }).order('jour').range(0, 999)
      .then((r) => { rendu = r })
    await vi.advanceTimersByTimeAsync(3900)
    expect(rendu).toBeNull()
    await vi.advanceTimersByTimeAsync(200)
    expect(rendu).not.toBeNull()
    expect(rendu!.error).toBeNull()
  })
})
