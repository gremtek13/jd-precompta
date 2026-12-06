import { describe, expect, it } from 'vitest'
import { phraseDuCovoiturage } from './covoiturageProfessionnel'

// NOT-099 (notice 2035-NOT-SD 2026, renvoi (12), dernier alinéa).
describe('le covoiturage fait à l’occasion d’un déplacement professionnel (NOT-099)', () => {
  it('dit les frais nets des remboursements exonérés, l’année où l’exercice a un véhicule', () => {
    const phrase = phraseDuCovoiturage([{ id: 'v1' }])
    expect(phrase).toContain('fait en covoiturage, dont les remboursements perçus des passagers sont exonérés au titre de la co-consommation')
    expect(phrase).toContain('ne se déduisent que nets de ces remboursements')
    expect(phrase).toContain('(notice 2035, renvoi 12, citant BOI-BNC-BASE-40-60-40-20, § 25)')
    expect(phrase).toContain('l’application ne les connaît pas.')
    expect(phrase).not.toMatch(/\b(tu|ton|ta|tes|vous devez|il faut)\b/i)
  })

  it('se tait sans véhicule', () => {
    expect(phraseDuCovoiturage([])).toBeUndefined()
  })
})
