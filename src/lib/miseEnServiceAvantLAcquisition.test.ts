import { describe, expect, it } from 'vitest'
import { accorderLeGroupe } from './pluriel'
import {
  BIENS_NOMMES, detailDeLaMiseEnServiceAvantLAcquisition, LIBELLE_MISE_EN_SERVICE_AVANT_L_ACQUISITION, miseEnServiceAvantLAcquisition,
  type BienDuRegistre,
} from './miseEnServiceAvantLAcquisition'

// Un bien mis en service avant son acquisition (BOI-BIC-AMT-20-10, § 120 et § 140) : le module nomme, il ne calcule rien.

function bien(o: Partial<BienDuRegistre>): BienDuRegistre {
  return { id: 'b', libelle: 'Échographe fictif', date_acquisition: '2026-03-10', date_mise_en_service: '2025-03-10', ...o }
}

const trouves = (biens: BienDuRegistre[], frontiere: string | null = null) => miseEnServiceAvantLAcquisition({ biens, frontiere })

describe('miseEnServiceAvantLAcquisition', () => {
  it('nomme un bien mis en service la veille de son acquisition, pas le jour même ni après', () => {
    expect(trouves([bien({ date_mise_en_service: '2026-03-09' })]).map((b) => b.id)).toEqual(['b'])
    expect(trouves([bien({ date_mise_en_service: '2026-03-10' })])).toEqual([])
    expect(trouves([bien({ date_mise_en_service: '2026-03-11' })])).toEqual([])
  })

  it('une mise en service nulle est la date d’acquisition : rien', () => {
    expect(trouves([bien({ date_mise_en_service: null })])).toEqual([])
  })

  it('une mise en service d’un exercice suivant est la règle même (§ 120) : rien', () => {
    expect(trouves([bien({ date_acquisition: '2025-12-20', date_mise_en_service: '2026-02-01' })])).toEqual([])
  })

  it('rend les deux dates du bien', () => {
    expect(trouves([bien({})])).toEqual([{ id: 'b', libelle: 'Échographe fictif', acquisition: '2026-03-10', miseEnService: '2025-03-10' }])
  })

  it('se tait sur un bien acquis dans un exercice validé, pas sur celui acquis au lendemain de la frontière', () => {
    expect(trouves([bien({ date_acquisition: '2025-12-31', date_mise_en_service: '2025-01-01' })], '2025-12-31')).toEqual([])
    expect(trouves([bien({ date_acquisition: '2026-01-01', date_mise_en_service: '2025-12-31' })], '2025-12-31')).toHaveLength(1)
  })

  it('trie par acquisition puis par identifiant', () => {
    const r = trouves([
      bien({ id: 'z', date_acquisition: '2026-05-01' }), bien({ id: 'b2', date_acquisition: '2026-02-01' }),
      bien({ id: 'a2', date_acquisition: '2026-02-01' }),
    ])
    expect(r.map((b) => b.id)).toEqual(['a2', 'b2', 'z'])
  })
})

describe('les mots', () => {
  it('le libellé s’accorde avec son nombre', () => {
    expect(accorderLeGroupe(1, LIBELLE_MISE_EN_SERVICE_AVANT_L_ACQUISITION)).toContain('bien du registre mis en service avant son acquisition')
    expect(accorderLeGroupe(2, LIBELLE_MISE_EN_SERVICE_AVANT_L_ACQUISITION)).toContain('biens du registre mis en service avant leur acquisition')
  })

  it('le détail cite la source, nomme les dates et compte le reste ; vide, rien', () => {
    expect(detailDeLaMiseEnServiceAvantLAcquisition([])).toBeUndefined()
    const un = detailDeLaMiseEnServiceAvantLAcquisition(trouves([bien({})]))
    expect(un).toContain('BOI-BIC-AMT-20-10, § 120 et § 140')
    expect(un).toContain('BOI-BNC-BASE-50, § 1')
    expect(un).toContain('« Échographe fictif » (acquis le 10/03/2026, mis en service le 10/03/2025)')
    const plusieurs = Array.from({ length: BIENS_NOMMES + 2 }, (_, i) => bien({ id: `b${i}`, date_acquisition: `2026-03-1${i}` }))
    expect(detailDeLaMiseEnServiceAvantLAcquisition(trouves(plusieurs))).toContain('et 2 de plus')
  })
})
