import { describe, expect, it } from 'vitest'
import { phraseDesVetementsDeTravail } from './vetementsDeTravail'

// FRA-036 (BOI-BNC-BASE-40-60-60, § 310 et 320, relu le 06/12/2026).
describe('les dépenses vestimentaires (FRA-036)', () => {
  it('dit les vêtements de travail spéciaux et ceux de la vie courante, sous leur source, en trésorerie', () => {
    const phrase = phraseDesVetementsDeTravail('tresorerie')
    expect(phrase).toContain('ne se déduit que pour des vêtements de travail spéciaux, qui ne sont pas ceux portés dans la vie courante')
    expect(phrase).toContain('un vêtement qui ne s’en distingue pas ne se déduit jamais (BOI-BNC-BASE-40-60-60, § 310 et 320)')
    expect(phrase).toContain('L’application ne distingue pas un achat de vêtements des autres achats.')
    expect(phrase).not.toMatch(/\b(tu|ton|ta|tes|vous devez|il faut)\b/i)
  })

  it('se tait en engagement', () => {
    expect(phraseDesVetementsDeTravail('engagement')).toBeUndefined()
  })
})
