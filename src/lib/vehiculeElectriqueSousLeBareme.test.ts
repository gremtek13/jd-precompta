import { describe, expect, it } from 'vitest'
import { phraseDuVehiculeElectrique } from './vehiculeElectriqueSousLeBareme'

// FRA-021 (BOI-BNC-BASE-40-60-40-20, § 125).
describe('la batterie et la recharge d’un véhicule électrique sous le barème (FRA-021)', () => {
  it('dite l’année où un véhicule est électrique ou hybride', () => {
    for (const motorisation of ['electrique', 'hybride'] as const) {
      const phrase = phraseDuVehiculeElectrique([{ motorisation: 'thermique' }, { motorisation }])
      expect(phrase).toContain('la recharge de la batterie (la fourniture d’électricité) et la location de la batterie sont des frais de carburant')
      expect(phrase).toContain('(BOI-BNC-BASE-40-60-40-20, § 125)')
      // Relecture fiscale du 06/12/2026 : le § 125 ne nomme que l'électrique ; l'hybride rechargeable « par le même principe ».
      expect(phrase).toMatch(/^Pour un véhicule électrique, /)
      expect(phrase).toContain('§ 125). Par le même principe, la recharge d’un hybride rechargeable est couverte par le barème.')
    }
  })

  it('tue sans véhicule électrique ni hybride : thermique, hydrogène, motorisation non dite, aucun véhicule', () => {
    expect(phraseDuVehiculeElectrique([{ motorisation: 'thermique' }, { motorisation: 'hydrogene' }, { motorisation: null }])).toBeUndefined()
    expect(phraseDuVehiculeElectrique([])).toBeUndefined()
  })
})
