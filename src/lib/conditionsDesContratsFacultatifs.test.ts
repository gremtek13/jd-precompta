import { describe, expect, it } from 'vitest'
import { PHRASE_DES_CONDITIONS_DES_CONTRATS_FACULTATIFS as PHRASE } from './conditionsDesContratsFacultatifs'

// NOT-103 et NOT-104 (notice 2035-NOT-SD 2026, renvoi 13 ; CGI, art. 154 bis, I).
describe('les conditions de déduction d’un contrat de groupe de frais de santé et d’un plan d’épargne retraite (NOT-103, NOT-104)', () => {
  it('le contrat de frais de santé : responsable, sans la participation forfaitaire', () => {
    expect(PHRASE).toContain('ne couvre pas la participation forfaitaire d’un euro')
    expect(PHRASE).toContain('respecte l’article L. 871-1 du code de la sécurité sociale (contrat responsable)')
  })

  it('le plan d’épargne retraite : sauf la garantie complémentaire et la renonciation à la déduction', () => {
    expect(PHRASE).toContain('art. L. 224-13 et L. 224-28')
    expect(PHRASE).toContain('garantie complémentaire du 6° de l’article L. 142-3 du code des assurances')
    expect(PHRASE).toContain('renoncé à sa déduction (art. L. 224-20)')
  })

  it('cite ses sources et dit que rien n’est vérifié', () => {
    expect(PHRASE).toContain('(notice 2035, renvoi 13 ; CGI, art. 154 bis, I)')
    expect(PHRASE).toContain('L’application ne lit pas les contrats et ne vérifie pas ces conditions')
  })

  it('un constat, ni tutoiement ni conseil', () => {
    expect(PHRASE).not.toMatch(/\b(tu|ton|ta|tes|vous devez|il faut)\b/i)
  })
})
