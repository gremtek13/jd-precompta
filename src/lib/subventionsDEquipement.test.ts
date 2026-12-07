import { describe, expect, it } from 'vitest'
import { phraseDesSubventionsDEquipement } from './subventionsDEquipement'

// NOT-076 (comparaison n° 8), BNC-034 et BNC-035 (comparaison n° 1) : BOI-BNC-BASE-20-20, § 110 à 210, 430 et 440 ; notice 2035,
// renvoi (5).
describe('la subvention d’équipement et l’aide à l’informatisation (NOT-076, BNC-034, BNC-035)', () => {
  const phrase = phraseDesSubventionsDEquipement('tresorerie')!

  it('une recette de l’année de son encaissement, rapportée sur demande aux résultats ultérieurs', () => {
    expect(phrase).toContain('pour créer ou acquérir un bien immobilisé est une recette de l’année de son encaissement')
    expect(phrase).toContain('sur demande transmise au service des impôts au dépôt de la déclaration de l’année du versement')
    expect(phrase).toContain('dans les conditions de l’article 42 septies du CGI (CGI, art. 93, 8 ; BOI-BNC-BASE-20-20, § 110 à 210 ; '
      + 'notice 2035, renvoi 5)')
  })

  it('l’aide à l’informatisation, dans sa limite, et le surplus de droit commun', () => {
    expect(phrase).toContain('la part affectée à un matériel informatique inscrit au registre, dans la limite de 1')
    // Le montant passe par `formatMoney` : ses espaces sont insécables, il ne se coupe pas en fin de ligne.
    expect(phrase).toMatch(/dans la limite de 1 070,00 €, quand son attribution précède l’achat/)
    expect(phrase).toContain('le surplus est une recette de droit commun (§ 430 et 440).')
    expect(phrase).toContain('L’application ne calcule pas cet étalement.')
  })

  it('se tait hors de la trésorerie', () => {
    expect(phraseDesSubventionsDEquipement('engagement')).toBeUndefined()
  })

  it('dit, sans tutoiement ni conseil', () => {
    expect(phrase).not.toMatch(/\b(tu|ton|ta|tes|vous devez|il faut)\b/i)
  })
})
