import { describe, expect, it } from 'vitest'
import { PHRASE_DES_AIDES_DE_L_ASSURANCE_MALADIE, phraseDesAidesSelonLeMode } from './aidesDeLAssuranceMaladie'

// SAN-037, SAN-039 et BNC-036 (BOI-BNC-BASE-20-20, § 510 ; CGI, art. 93, 1), relus le 06/12/2026.
describe('une aide de l’assurance maladie est une recette (SAN-037, SAN-039, BNC-036)', () => {
  it('nomme les aides, dit que l’export CSV ne les porte pas, et cite ses sources', () => {
    expect(PHRASE_DES_AIDES_DE_L_ASSURANCE_MALADIE).toContain('aide à la télétransmission, forfait structure, rémunération sur objectifs')
    expect(PHRASE_DES_AIDES_DE_L_ASSURANCE_MALADIE).toContain('n’est pas portée par l’export CSV des paiements')
    expect(PHRASE_DES_AIDES_DE_L_ASSURANCE_MALADIE).toContain(
      'c’est une recette imposable (BOI-BNC-BASE-20-20, § 510 ; CGI, art. 93, 1), de l’année de son encaissement en trésorerie.')
  })

  it('ne dit plus « jamais un paiement importé » (la part `forfait` de NOE3), ni le § 420', () => {
    expect(PHRASE_DES_AIDES_DE_L_ASSURANCE_MALADIE).not.toContain('jamais un paiement importé')
    expect(PHRASE_DES_AIDES_DE_L_ASSURANCE_MALADIE).not.toContain('§ 420')
  })

  it('ne se dit qu’en trésorerie, précédée d’une espace ; rien en engagement', () => {
    expect(phraseDesAidesSelonLeMode('tresorerie')).toBe(` ${PHRASE_DES_AIDES_DE_L_ASSURANCE_MALADIE}`)
    expect(phraseDesAidesSelonLeMode('engagement')).toBe('')
  })

  it('un constat, ni tutoiement ni conseil', () => {
    expect(PHRASE_DES_AIDES_DE_L_ASSURANCE_MALADIE).not.toMatch(/\b(tu|ton|ta|tes|vous devez|il faut)\b/i)
  })
})
