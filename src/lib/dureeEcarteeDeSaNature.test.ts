import { describe, expect, it } from 'vitest'
import { formeDuGroupe } from './pluriel'
import {
  detailDesDureesEcarteesDeLeurNature, dureesEcarteesDeLeurNature, DUREES_NOMMEES, LIBELLE_DUREES_ECARTEES_DE_LEUR_NATURE,
  sEcarteDePlusDeVingtPourCent, type BienDeLaDuree,
} from './dureeEcarteeDeSaNature'

const natures = [
  { id: 'n-info', libelle: 'Matériel informatique', duree_annees_defaut: 3 },
  { id: 'n-mob', libelle: 'Mobilier', duree_annees_defaut: 10 },
  { id: 'n-zero', libelle: 'Sans durée', duree_annees_defaut: 0 },
]
const bien = (b: Partial<BienDeLaDuree>): BienDeLaDuree => ({
  id: 'b1', libelle: 'Ordinateur', nature_id: 'n-info', duree_annees: 3, date_acquisition: '2026-03-01', ...b,
})
const calcul = (biens: BienDeLaDuree[], frontiere: string | null = null) => dureesEcarteesDeLeurNature({ biens, natures, frontiere })

describe('la durée d’amortissement écartée de plus de 20 % de celle de sa nature (IMMO5-Q1)', () => {
  it('juge l’écart au-delà de 20 %, exactement 20 % admis, dans les deux sens', () => {
    expect(sEcarteDePlusDeVingtPourCent(8, 10)).toBe(false)
    expect(sEcarteDePlusDeVingtPourCent(12, 10)).toBe(false)
    expect(sEcarteDePlusDeVingtPourCent(7.99, 10)).toBe(true)
    expect(sEcarteDePlusDeVingtPourCent(12.01, 10)).toBe(true)
    // 3 × 0,8 = 2,4 : en centièmes entiers, la virgule flottante ne fait pas basculer la borne.
    expect(sEcarteDePlusDeVingtPourCent(2.4, 3)).toBe(false)
    expect(sEcarteDePlusDeVingtPourCent(3.6, 3)).toBe(false)
    expect(sEcarteDePlusDeVingtPourCent(2, 3)).toBe(true)
  })

  it('nomme un ordinateur sur un an et un mobilier sur quinze ans, avec leur sens', () => {
    const r = calcul([
      bien({ id: 'b1', duree_annees: 1, date_acquisition: '2026-02-01' }),
      bien({ id: 'b2', libelle: 'Bureau', nature_id: 'n-mob', duree_annees: 15, date_acquisition: '2026-01-15' }),
      bien({ id: 'b3', libelle: 'Écran', duree_annees: 3 }),
    ])
    expect(r.map((x) => [x.id, x.ecart, x.dureeDeLaNature])).toEqual([['b2', 'plus longue', 10], ['b1', 'plus courte', 3]])
  })

  it('tait un bien sans nature, sous une nature absente ou sans durée, et un bien acquis dans un exercice validé', () => {
    expect(calcul([
      bien({ id: 'a', nature_id: null, duree_annees: 1 }),
      bien({ id: 'b', nature_id: 'inconnue', duree_annees: 1 }),
      bien({ id: 'c', nature_id: 'n-zero', duree_annees: 1 }),
      bien({ id: 'd', duree_annees: Number.NaN }),
    ])).toEqual([])
    expect(calcul([bien({ duree_annees: 1, date_acquisition: '2025-06-01' })], '2025-12-31')).toEqual([])
    expect(calcul([bien({ duree_annees: 1, date_acquisition: '2026-01-01' })], '2025-12-31')).toHaveLength(1)
  })

  it('accorde le libellé et dit la règle, sa source et ce que la référence n’est pas', () => {
    expect(formeDuGroupe(1, LIBELLE_DUREES_ECARTEES_DE_LEUR_NATURE))
      .toBe('bien dont la durée d’amortissement s’écarte de plus de 20 % de celle de sa nature')
    expect(formeDuGroupe(2, LIBELLE_DUREES_ECARTEES_DE_LEUR_NATURE))
      .toBe('biens dont la durée d’amortissement s’écarte de plus de 20 % de celle de leur nature')
    expect(detailDesDureesEcarteesDeLeurNature([])).toBeUndefined()
    const detail = detailDesDureesEcarteesDeLeurNature(calcul([bien({ duree_annees: 1 })]))!
    expect(detail).toMatch(/BOI-BIC-AMT-10-40-10, § 20/)
    expect(detail).toMatch(/BOI-BNC-BASE-50, § 1/)
    expect(detail).toMatch(/plus de 20 % des usages \(§ 40\)/)
    expect(detail).toMatch(/sauf abus manifeste \(§ 30\)/)
    expect(detail).toMatch(/pas un barème des usages/)
    expect(detail).toContain('« Ordinateur » (acquis le 01/03/2026, 1 an, plus courte que les 3 ans de la nature « Matériel informatique »)')
  })

  it('nomme les premiers biens et compte le reste', () => {
    const biens = Array.from({ length: DUREES_NOMMEES + 2 }, (_, i) => bien({ id: `b${i}`, duree_annees: 1 }))
    const detail = detailDesDureesEcarteesDeLeurNature(calcul(biens))!
    expect(detail.match(/« Ordinateur »/g)).toHaveLength(DUREES_NOMMEES)
    expect(detail).toMatch(/ ; et 2 autres\.$/)
    const un = detailDesDureesEcarteesDeLeurNature(calcul(biens.slice(0, DUREES_NOMMEES + 1)))!
    expect(un).toMatch(/ ; et 1 autre\.$/)
  })
})
