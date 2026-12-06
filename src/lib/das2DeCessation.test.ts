import { describe, expect, it } from 'vitest'
import { PHRASE_DE_LA_DAS2_DE_CESSATION as PHRASE } from './das2DeCessation'

// GRP-053 (BOI-BIC-DECLA-30-70-20, § 410 ; CGI, art. 89).
describe('le délai de la DAS2 en cas de cessation ou de décès (GRP-053)', () => {
  it('la cession ou la cessation : soixante jours, pour l’année de l’événement et la précédente', () => {
    expect(PHRASE).toContain('se produit dans les soixante jours, comme la déclaration de cessation (CGI, art. 89, 201 et 202)')
    expect(PHRASE).toContain('celle des sommes versées l’année précédente')
  })

  it('le décès : les héritiers, six mois, jamais au-delà du 31 janvier suivant', () => {
    expect(PHRASE).toContain('ses héritiers la souscrivent dans les six mois du décès, sans dépasser le 31 janvier de l’année suivante')
    expect(PHRASE).toContain('(BOI-BIC-DECLA-30-70-20, § 410)')
  })

  it('dit que rien ne se calcule, sans tutoiement ni conseil', () => {
    expect(PHRASE).toContain('L’application ne tient pas la cessation : ce délai ne se calcule pas ici.')
    expect(PHRASE).not.toMatch(/\b(tu|ton|ta|tes|vous devez|il faut)\b/i)
  })
})
