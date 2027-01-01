import { describe, expect, it } from 'vitest'
import { accorderLeGroupe } from './pluriel'
import {
  detailDesTerrainsAmortis, estUnCompteDeTerrains, LIBELLE_TERRAINS_AMORTIS, terrainsAmortis, TERRAINS_NOMMES, type BienDuTerrain,
} from './terrainAmorti'
import { dotationDeLExerciceAvecSortie, SORTIES_ABSENTES } from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'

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
    const t = terrainsAmortis({ sorties: SORTIES_ABSENTES,  biens: [bien({}), bien({ id: 'l', libelle: 'Local', nature_id: 'local' }), bien({ id: 'a', nature_id: 'amenagement' })], natures: NATURES, frontiere: null })
    // 40 000 € sur vingt ans : toute la valeur reste à amortir, aucun exercice validé.
    expect(t).toEqual([{ id: 'b', libelle: 'Terrain du cabinet', valeur: 40_000, compte: '211100', dotations: 40_000, sortiLe: null }])
    // 2024 et 2025 validés : la demi-année 2024 (1 000 €) et 2025 (2 000 €) sont figées, le reste se dit.
    expect(terrainsAmortis({ sorties: SORTIES_ABSENTES,  biens: [bien({})], natures: NATURES, frontiere: '2025-12-31' })[0].dotations).toBe(37_000)
  })

  it('se tait sur un plan entièrement tombé dans des exercices validés, et sur un bien sans nature', () => {
    expect(terrainsAmortis({ sorties: SORTIES_ABSENTES,  biens: [bien({ duree_annees: 1, date_acquisition: '2023-01-01' })], natures: NATURES, frontiere: '2024-12-31' })).toEqual([])
    expect(terrainsAmortis({ sorties: SORTIES_ABSENTES,  biens: [bien({ nature_id: null })], natures: NATURES, frontiere: null })).toEqual([])
  })

  it('le libellé et le détail : la règle, le geste, les premiers biens', () => {
    expect(accorderLeGroupe(1, LIBELLE_TERRAINS_AMORTIS)).toBe('1 terrain amorti par le registre — un terrain ne s’amortit pas')
    const detail = detailDesTerrainsAmortis(terrainsAmortis({ sorties: SORTIES_ABSENTES,  biens: [bien({})], natures: NATURES, frontiere: null }))!
    expect(detail).toContain('BOI-BIC-AMT-10-20')
    expect(detail).toContain('« Terrain du cabinet » (compte 211100')
    expect(detailDesTerrainsAmortis([])).toBeUndefined()
    const beaucoup = terrainsAmortis({ sorties: SORTIES_ABSENTES,  biens: Array.from({ length: TERRAINS_NOMMES + 1 }, (_, i) => bien({ id: `b${i}` })), natures: NATURES, frontiere: null })
    expect(detailDesTerrainsAmortis(beaucoup)).toContain('et 1 de plus')
  })
})

// nl-23#1 : un terrain SORTI du registre ne porte plus de dotation APRÈS l'année de sa sortie ; l'attention le nommait à vie.
// jourc-4#1 et jourc-6#1 : l'année de la sortie, encore ouverte, l'amortit jusqu'à la veille (CH, l'écriture de la sortie) —
// `dotationDeLExerciceAvecSortie`, le calcul même de la 2035 — et « Retirer la sortie » reste offert tant qu'elle n'est pas
// validée : le point la compte, et dit ce geste d'abord.
describe('terrainsAmortis, un terrain sorti', () => {
  const sortie = (immobilisation_id: string, date_sortie: string) => ({ immobilisation_id, date_sortie }) as SortieEnBase
  const terrain = bien({ id: 't', date_acquisition: '2022-01-01', valeur: 50_000, duree_annees: 20 })
  const veille2025 = dotationDeLExerciceAvecSortie(terrain, 2025, '2025-06-30')
  it('sorti en 2025, 2025 validé : rien', () => {
    expect(terrainsAmortis({ biens: [terrain], natures: NATURES, frontiere: '2025-12-31',
      sorties: { etat: 'lues', sorties: [sortie('t', '2025-06-30')] } })).toEqual([])
  })
  it('sorti en 2025, 2024 validé : la dotation de 2025 jusqu’à la veille, celle de la 2035', () => {
    // 2 500 € l'an, du 1er janvier au 29 juin (179 jours sur 360) : 1 243,06 €, jamais l'annuité entière.
    expect(veille2025).toBe(1243.06)
    const r = terrainsAmortis({ biens: [terrain], natures: NATURES, frontiere: '2024-12-31',
      sorties: { etat: 'lues', sorties: [sortie('t', '2025-06-30')] } })
    expect(r.map((t) => [t.dotations, t.sortiLe])).toEqual([[veille2025, '2025-06-30']])
  })
  it('sorti en 2025, 2023 validé : la dotation de 2024, puis celle de 2025 jusqu’à la veille', () => {
    const r = terrainsAmortis({ biens: [terrain], natures: NATURES, frontiere: '2023-12-31',
      sorties: { etat: 'lues', sorties: [sortie('t', '2025-06-30')] } })
    expect(r.map((t) => t.dotations)).toEqual([2500 + veille2025])
  })
  it('la sortie d’un autre bien ne change rien', () => {
    expect(terrainsAmortis({ biens: [terrain], natures: NATURES, frontiere: '2025-12-31',
      sorties: { etat: 'lues', sorties: [sortie('autre', '2025-06-30')] } })).toMatchObject([{ sortiLe: null }])
  })
  it('le détail d’un terrain sorti dit d’abord de retirer sa sortie ; celui d’un terrain au registre, comme hier', () => {
    const sorti = terrainsAmortis({ biens: [terrain], natures: NATURES, frontiere: '2024-12-31',
      sorties: { etat: 'lues', sorties: [sortie('t', '2025-06-30')] } })
    const d = detailDesTerrainsAmortis(sorti)!
    expect(d).toContain('sorti le 30/06/2025 : retirez d’abord sa sortie (onglet Immobilisations), puis corrigez le registre et ressaisissez-la')
    const auRegistre = detailDesTerrainsAmortis(terrainsAmortis({ biens: [terrain], natures: NATURES, frontiere: '2024-12-31', sorties: SORTIES_ABSENTES }))!
    expect(auRegistre).not.toContain('retirez d’abord sa sortie')
    expect(auRegistre).toContain('Retirez le terrain du registre')
  })
})
