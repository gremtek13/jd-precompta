import { describe, expect, it } from 'vitest'
import {
  BIENS_SOUS_LE_SEUIL_NOMMES, biensInscritsSousLeSeuil, detailDesBiensInscritsSousLeSeuil, LIBELLE_BIEN_INSCRIT_SOUS_LE_SEUIL,
  natureCouverteParLaTolerance, type BienSousLeSeuil,
} from './bienInscritSousLeSeuil'
import { accorderLeGroupe } from './pluriel'
import type { NatureImmobilisation } from './types'

// Un bien inscrit au registre pour 500 € ou moins (BOI-BNC-BASE-40-60-30, § 150 à § 210) : le module nomme, il ne calcule rien.

type NatureLue = Pick<NatureImmobilisation, 'id' | 'compte_immobilisation'>
const NATURES: NatureLue[] = [
  { id: 'info', compte_immobilisation: '218300' }, { id: 'auto', compte_immobilisation: '218200' },
  { id: 'agen', compte_immobilisation: '218100' }, { id: 'logi', compte_immobilisation: '205000' },
  { id: 'mat', compte_immobilisation: '215400' }, { id: 'local', compte_immobilisation: '213000' },
]

function bien(o: Partial<BienSousLeSeuil>): BienSousLeSeuil {
  return { id: 'b', libelle: 'Tensiomètre fictif', valeur: 450, date_acquisition: '2026-04-02', nature_id: 'info', cumul_repris: null, ...o }
}

const trouves = (biens: BienSousLeSeuil[], o: { ouverture?: string | null; frontiere?: string | null } = {}) =>
  biensInscritsSousLeSeuil({ biens, natures: NATURES, ouverture: o.ouverture ?? null, frontiere: o.frontiere ?? null })

describe('natureCouverteParLaTolerance', () => {
  it('le matériel, l’outillage, le mobilier, le logiciel ; jamais le transport (§ 160), les agencements ni un local', () => {
    for (const c of ['205000', '215400', '218000', '218300', '218400']) expect(natureCouverteParLaTolerance(c)).toBe(true)
    for (const c of ['218200', '218100', '213000', '211000', '207000']) expect(natureCouverteParLaTolerance(c)).toBe(false)
  })
})

describe('biensInscritsSousLeSeuil', () => {
  it('500 € tout rond est sous le seuil (« ne dépasse pas »), 500,01 € ne l’est pas', () => {
    expect(trouves([bien({ valeur: 500 })])).toHaveLength(1)
    expect(trouves([bien({ valeur: 500.01 })])).toEqual([])
  })

  it('se tait au-delà de 500 €, même TTC d’un exonéré (IMMO4-Q1 non tranchée), et sur une valeur nulle', () => {
    expect(trouves([bien({ valeur: 550 })])).toEqual([])
    expect(trouves([bien({ valeur: 0 })])).toEqual([])
  })

  it('se tait sur le transport, les agencements, une nature absente ou inconnue', () => {
    expect(trouves([bien({ nature_id: 'auto' })])).toEqual([])
    expect(trouves([bien({ nature_id: 'agen' })])).toEqual([])
    expect(trouves([bien({ nature_id: null })])).toEqual([])
    expect(trouves([bien({ nature_id: 'inconnue' })])).toEqual([])
    expect(trouves([bien({ nature_id: 'logi' })])).toHaveLength(1)
  })

  it('se tait sur un bien repris : acquis avant l’ouverture, ou porteur d’un cumul repris', () => {
    expect(trouves([bien({ date_acquisition: '2024-12-31' })], { ouverture: '2025-01-01' })).toEqual([])
    expect(trouves([bien({ date_acquisition: '2025-01-01' })], { ouverture: '2025-01-01' })).toHaveLength(1)
    expect(trouves([bien({ cumul_repris: 100 })])).toEqual([])
  })

  it('se tait sur un bien acquis dans un exercice validé', () => {
    expect(trouves([bien({ date_acquisition: '2025-12-31' })], { frontiere: '2025-12-31' })).toEqual([])
    expect(trouves([bien({ date_acquisition: '2026-01-01' })], { frontiere: '2025-12-31' })).toHaveLength(1)
  })

  it('rend la valeur au centime et trie par acquisition puis identifiant', () => {
    const r = trouves([bien({ id: 'z', date_acquisition: '2026-06-01' }), bien({ id: 'a', valeur: 199.999, date_acquisition: '2026-02-01' })])
    expect(r).toEqual([
      { id: 'a', libelle: 'Tensiomètre fictif', acquisition: '2026-02-01', valeur: 200 },
      { id: 'z', libelle: 'Tensiomètre fictif', acquisition: '2026-06-01', valeur: 450 },
    ])
  })
})

describe('les mots', () => {
  it('le libellé s’accorde avec son nombre', () => {
    expect(accorderLeGroupe(1, LIBELLE_BIEN_INSCRIT_SOUS_LE_SEUIL)).toBe('1 bien inscrit au registre pour 500 € ou moins — la tolérance permet de le porter en charges')
    expect(accorderLeGroupe(2, LIBELLE_BIEN_INSCRIT_SOUS_LE_SEUIL)).toContain('2 biens inscrits au registre pour 500 € ou moins — la tolérance permet de les porter')
  })

  it('le détail cite la source, ses exceptions, les biens ; vide, rien', () => {
    expect(detailDesBiensInscritsSousLeSeuil([])).toBeUndefined()
    const un = detailDesBiensInscritsSousLeSeuil(trouves([bien({})])) ?? ''
    expect(un).toContain('BOI-BNC-BASE-40-60-30, § 150, § 180 et § 210')
    expect(un).toContain('(§ 190)')
    // Relecture fiscale du 06/12/2026 : le mobilier de bureau (§ 180), et l'exception du § 190 sous la limite.
    expect(un).toContain('Le matériel, le mobilier de bureau ou le logiciel')
    expect(un).toContain('cet aspect n’est pas examiné quand le total des acquisitions de mobilier de l’exercice n’excède pas 500 € HT (§ 190)')
    // FRA-059 : l'exception du matériel de transport dite (BOI-BNC-BASE-40-60-30, § 160), que le calcul tenait déjà.
    expect(un).toContain('le matériel de transport en est exclu, quel que soit son prix (§ 160)')
    expect(un).toContain('« Tensiomètre fictif » (acquis le 02/04/2026,')
    const plusieurs = Array.from({ length: BIENS_SOUS_LE_SEUIL_NOMMES + 1 }, (_, i) => bien({ id: `b${i}` }))
    expect(detailDesBiensInscritsSousLeSeuil(trouves(plusieurs))).toContain('et 1 de plus')
  })
})
