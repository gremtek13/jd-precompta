import { describe, expect, it } from 'vitest'
import { detailDeLaCaisseDUnRedevable, joursDeRecettesDUnRedevable, type CaisseDUnRedevable } from './caisseDUnRedevable'

type Op = CaisseDUnRedevable['operations'][number]
const op = (o: Partial<Op>): Op => ({ id: 'x', genre: 'recette', retire_le: null, remplace_id: null, date: '2026-03-02', ...o })
const caisse = (c: Partial<CaisseDUnRedevable>): CaisseDUnRedevable => ({ statutTva: 'redevable', operations: [], frontiere: null, ...c })

describe('joursDeRecettesDUnRedevable — ERP-001 (CGI, art. 286, I, 3° bis ; BOI-TVA-DECLA-30-10-30)', () => {
  it('les jours distincts et triés des recettes vivantes d’un dossier redevable', () => {
    const ops = [op({ id: 'a', date: '2026-04-10' }), op({ id: 'b' }), op({ id: 'c' }), op({ id: 'd', genre: 'apport', date: '2026-05-01' })]
    expect(joursDeRecettesDUnRedevable(caisse({ operations: ops }))).toEqual(['2026-03-02', '2026-04-10'])
  })

  it('une recette retirée ou remplacée ne compte pas ; la remplaçante compte', () => {
    const ops = [op({ id: 'a', retire_le: '2026-03-03T08:00:00Z' }), op({ id: 'b', date: '2026-03-05' }), op({ id: 'c', date: '2026-03-06', remplace_id: 'b' })]
    expect(joursDeRecettesDUnRedevable(caisse({ operations: ops }))).toEqual(['2026-03-06'])
  })

  it('hors du statut redevable — franchise, exonéré, non lu — muet (§ 25)', () => {
    for (const statutTva of ['franchise', 'exonere', null] as const) {
      expect(joursDeRecettesDUnRedevable(caisse({ statutTva, operations: [op({})] }))).toEqual([])
    }
  })

  it('un jour figé par la validation se tait, le lendemain compte', () => {
    const ops = [op({ id: 'a', date: '2025-12-31' }), op({ id: 'b', date: '2026-01-01' })]
    expect(joursDeRecettesDUnRedevable(caisse({ operations: ops, frontiere: '2025-12-31' }))).toEqual(['2026-01-01'])
  })

  it('le détail nomme les bornes et la source ; rien sans jour', () => {
    expect(detailDeLaCaisseDUnRedevable([])).toBeUndefined()
    expect(detailDeLaCaisseDUnRedevable(['2026-03-02'])).toMatch(/^Recettes saisies le 02\/03\/2026\. /)
    const d = detailDeLaCaisseDUnRedevable(['2026-03-02', '2026-04-10'])!
    expect(d).toMatch(/^Recettes saisies du 02\/03\/2026 au 10\/04\/2026\. /)
    expect(d).toContain('BOI-TVA-DECLA-30-10-30')
    expect(d).toContain('ni certifiée ni attestée')
  })
})
