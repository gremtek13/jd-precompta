import { describe, expect, it } from 'vitest'
import { phraseDuTrajetDuDomicile } from './trajetDuDomicile'

// NOT-098 et BNC-069 (notice 2035-NOT-SD 2026, renvoi (12) ; BOI-BNC-BASE-40-60-40-10, § 40).
describe('les quarante premiers kilomètres du trajet domicile-lieu d’exercice (NOT-098)', () => {
  it('dite l’année où l’exercice a un véhicule', () => {
    const phrase = phraseDuTrajetDuDomicile([{ id: 'v1' }])
    expect(phrase).toContain('se déduit pour ses quarante premiers kilomètres')
    expect(phrase).toContain('seulement si des circonstances particulières justifient l’éloignement')
    expect(phrase).toContain('(notice 2035, renvoi 12 ; BOI-BNC-BASE-40-60-40-10, § 40)')
    expect(phrase).toContain('L’application ne connaît pas cette distance')
  })

  it('se tait sans véhicule', () => {
    expect(phraseDuTrajetDuDomicile([])).toBeUndefined()
  })
})
