import { describe, expect, it } from 'vitest'
import { PHRASE_DES_AIDES_DE_L_ASSURANCE_MALADIE } from './aidesDeLAssuranceMaladie'

// SAN-037, SAN-039 et BNC-036 (BOI-BNC-BASE-20-20, § 420 et § 510 ; CGI, art. 93, 1).
describe('une aide de l’assurance maladie est une recette (SAN-037, SAN-039, BNC-036)', () => {
  it('nomme les aides, dit qu’aucune n’est un paiement importé, et cite ses sources', () => {
    expect(PHRASE_DES_AIDES_DE_L_ASSURANCE_MALADIE).toContain('aide à la télétransmission, forfait structure, rémunération sur objectifs')
    expect(PHRASE_DES_AIDES_DE_L_ASSURANCE_MALADIE).toContain('n’est jamais un paiement importé')
    expect(PHRASE_DES_AIDES_DE_L_ASSURANCE_MALADIE).toContain('c’est une recette de l’année de son encaissement')
    expect(PHRASE_DES_AIDES_DE_L_ASSURANCE_MALADIE).toContain('(BOI-BNC-BASE-20-20, § 420 et § 510 ; CGI, art. 93, 1)')
  })

  it('un constat, ni tutoiement ni conseil', () => {
    expect(PHRASE_DES_AIDES_DE_L_ASSURANCE_MALADIE).not.toMatch(/\b(tu|ton|ta|tes|vous devez|il faut)\b/i)
  })
})
