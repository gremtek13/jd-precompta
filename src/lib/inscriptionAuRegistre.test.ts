import { describe, expect, it } from 'vitest'
import { PHRASE_DE_L_INSCRIPTION_AU_REGISTRE as PHRASE } from './inscriptionAuRegistre'

// NOT-032 et NOT-033 (notice 2035-NOT-SD 2026, B).
describe('l’inscription d’un bien au registre et ce qu’elle emporte (NOT-032, NOT-033)', () => {
  it('les trois sortes de biens : obligatoirement, peut, jamais', () => {
    expect(PHRASE).toContain('Un bien affecté par nature à la profession, qui ne peut servir qu’à elle, s’inscrit obligatoirement au registre')
    expect(PHRASE).toContain('un bien seulement utilisé pour la profession peut l’être')
    expect(PHRASE).toContain('un bien qui n’y sert pas ne fait jamais partie du patrimoine professionnel')
  })

  // BNC-021 (BOI-BNC-BASE-10-20, § 80 et 100).
  it('le bien affecté par nature fait partie du patrimoine professionnel même non inscrit', () => {
    expect(PHRASE).toContain('fait partie du patrimoine professionnel même s’il n’y est pas inscrit (BOI-BNC-BASE-10-20, § 80 et 100)')
  })

  it('les conséquences de l’inscription, sous sa source', () => {
    expect(PHRASE).toContain('la déduction des charges de la propriété (amortissements, intérêts d’emprunt)')
    expect(PHRASE).toContain('l’imposition corrélative des plus-values professionnelles (notice 2035, B).')
  })

  it('dit, sans tutoiement ni conseil', () => {
    expect(PHRASE).not.toMatch(/\b(tu|ton|ta|tes|vous devez|il faut)\b/i)
  })
})
