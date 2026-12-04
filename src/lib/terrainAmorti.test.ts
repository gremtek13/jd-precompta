import { describe, expect, it } from 'vitest'
import { accorderLeGroupe } from './pluriel'
import {
  detailDesTerrainsAmortis, estUnCompteDeTerrains, LIBELLE_TERRAINS_AMORTIS, terrainsAmortis, TERRAINS_NOMMES, type BienDuTerrain,
} from './terrainAmorti'

// AMT-003 : un terrain ne s'amortit pas (BOI-BIC-AMT-10-20, § 230) ; le module nomme les biens au 211 que le registre amortit.

function bien(o: Partial<BienDuTerrain>): BienDuTerrain {
  return {
    id: 'b', libelle: 'Terrain du cabinet', nature_id: 'terrain', valeur: 40_000, date_acquisition: '2024-07-01',
    date_mise_en_service: null, duree_annees: 20, cumul_repris: null, cumul_repris_au: null, ...o,
  }
}

const NATURES = [
  { id: 'terrain', compte_immobilisation: '211100' },
  { id: 'amenagement', compte_immobilisation: '212000' },
  { id: 'local', compte_immobilisation: '213100' },
]

describe('terrainsAmortis', () => {
  it('le compte de terrains : la subdivision 211 seule, jamais 212 ni 213', () => {
    expect(estUnCompteDeTerrains('211000')).toBe(true)
    expect(estUnCompteDeTerrains('211100')).toBe(true)
    expect(estUnCompteDeTerrains('212000')).toBe(false)
    expect(estUnCompteDeTerrains('213100')).toBe(false)
    expect(estUnCompteDeTerrains(null)).toBe(false)
  })

  it('nomme un bien au 211 qui porte une dotation hors des exercices validés, avec ces dotations', () => {
    const t = terrainsAmortis({ biens: [bien({}), bien({ id: 'l', libelle: 'Local', nature_id: 'local' }), bien({ id: 'a', nature_id: 'amenagement' })], natures: NATURES, frontiere: null })
    // 40 000 € sur vingt ans : toute la valeur reste à amortir, aucun exercice validé.
    expect(t).toEqual([{ id: 'b', libelle: 'Terrain du cabinet', valeur: 40_000, compte: '211100', dotations: 40_000 }])
    // 2024 et 2025 validés : la demi-année 2024 (1 000 €) et 2025 (2 000 €) sont figées, le reste se dit.
    expect(terrainsAmortis({ biens: [bien({})], natures: NATURES, frontiere: '2025-12-31' })[0].dotations).toBe(37_000)
  })

  it('se tait sur un plan entièrement tombé dans des exercices validés, et sur un bien sans nature', () => {
    expect(terrainsAmortis({ biens: [bien({ duree_annees: 1, date_acquisition: '2023-01-01' })], natures: NATURES, frontiere: '2024-12-31' })).toEqual([])
    expect(terrainsAmortis({ biens: [bien({ nature_id: null })], natures: NATURES, frontiere: null })).toEqual([])
  })

  it('le libellé et le détail : la règle, le geste, les premiers biens', () => {
    expect(accorderLeGroupe(1, LIBELLE_TERRAINS_AMORTIS)).toBe('1 terrain amorti par le registre — un terrain ne s’amortit pas')
    const detail = detailDesTerrainsAmortis(terrainsAmortis({ biens: [bien({})], natures: NATURES, frontiere: null }))!
    expect(detail).toContain('BOI-BIC-AMT-10-20')
    expect(detail).toContain('« Terrain du cabinet » (compte 211100')
    expect(detailDesTerrainsAmortis([])).toBeUndefined()
    const beaucoup = terrainsAmortis({ biens: Array.from({ length: TERRAINS_NOMMES + 1 }, (_, i) => bien({ id: `b${i}` })), natures: NATURES, frontiere: null })
    expect(detailDesTerrainsAmortis(beaucoup)).toContain('et 1 de plus')
  })
})
