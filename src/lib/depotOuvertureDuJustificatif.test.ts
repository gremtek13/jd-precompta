import { describe, expect, it, vi } from 'vitest'

// `ouvrirJustificatif` (lib/depot.ts) sert trois écrans sans verrou à eux : un double clic sur le même justificatif n'ouvre qu'un
// onglet, la clé se libère dans le `finally` (même sur un appel qui lève), un autre justificatif reste ouvrable en parallèle.

const apercu = vi.hoisted(() => ({ appels: [] as string[], retenir: [] as (() => void)[], leve: false }))
vi.mock('./apercu', () => ({
  ouvrirApercu: (_seau: string, chemin: string) => {
    apercu.appels.push(chemin)
    if (apercu.leve) return Promise.reject(new Error('réseau'))
    return new Promise((r) => { apercu.retenir.push(() => r({ ok: true })) })
  },
}))
vi.mock('./supabase', () => ({ supabase: {} }))

const { ouvrirJustificatif } = await import('./depot')

describe('ouvrirJustificatif : un seul onglet par justificatif en cours', () => {
  it('deux appels de suite sur le même chemin n’ouvrent qu’une fois ; un autre chemin s’ouvre ; la clé se libère', async () => {
    const a = ouvrirJustificatif('d1/a.pdf', 'd1')
    const b = ouvrirJustificatif('d1/a.pdf', 'd1')
    const c = ouvrirJustificatif('d1/c.pdf', 'd1')
    expect(apercu.appels).toEqual(['d1/a.pdf', 'd1/c.pdf'])
    apercu.retenir.forEach((r) => r())
    await Promise.all([a, b, c])
    const d = ouvrirJustificatif('d1/a.pdf', 'd1')
    expect(apercu.appels).toEqual(['d1/a.pdf', 'd1/c.pdf', 'd1/a.pdf'])
    apercu.retenir.forEach((r) => r())
    await d
  })

  it('un appel qui lève relâche la clé', async () => {
    apercu.appels = []; apercu.retenir = []; apercu.leve = true
    await expect(ouvrirJustificatif('d1/z.pdf', 'd1')).rejects.toThrow('réseau')
    apercu.leve = false
    const e = ouvrirJustificatif('d1/z.pdf', 'd1')
    expect(apercu.appels).toEqual(['d1/z.pdf', 'd1/z.pdf'])
    apercu.retenir.forEach((r) => r())
    await e
  })
})
