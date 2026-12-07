import { describe, expect, it } from 'vitest'
import { PHRASE_DES_COTISATIONS_DU_CONJOINT_COLLABORATEUR as PHRASE } from './cotisationsDuConjointCollaborateur'

// SOC-097 (notice 2035-NOT-SD 2026, renvoi 13).
describe('les cotisations du conjoint collaborateur (SOC-097)', () => {
  it('le conjoint visé par la notice, et les cotisations déduites pour leur montant réel', () => {
    expect(PHRASE).toContain('du conjoint collaborateur non rémunéré qui n’exerce pas d’activité professionnelle, ou l’exerce au plus à mi-temps')
    expect(PHRASE).toContain('se déduisent pour leur montant réel et justifié (allocations familiales, invalidité-décès, maladie et maternité)')
  })

  it('la vieillesse dans les limites de l’article 154 bis, sous sa source', () => {
    expect(PHRASE).toContain('assurance vieillesse de base et complémentaire se déduisent dans les limites de l’article 154 bis du CGI '
      + '(notice 2035, renvoi 13).')
  })

  it('ce que l’application ne fait pas', () => {
    expect(PHRASE).toContain('L’application ne distingue pas ses échéances de celles de l’exploitant, et l’estimation des cotisations ne les calcule pas.')
  })

  it('dit, sans tutoiement ni conseil', () => {
    expect(PHRASE).not.toMatch(/\b(tu|ton|ta|tes|vous devez|il faut)\b/i)
  })
})
