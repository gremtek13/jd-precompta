import { describe, expect, it } from 'vitest'
import { phraseDesInteretsDUnLocalEnConstruction } from './interetsDUnLocalEnConstruction'

// FRA-066 (BOI-BNC-BASE-40-60-70, § 50).
describe('les intérêts de l’emprunt d’un local professionnel en construction (FRA-066)', () => {
  const phrase = phraseDesInteretsDUnLocalEnConstruction('tresorerie')!

  it('la déduction dès la première annuité, sous ses deux conditions', () => {
    expect(phrase).toContain('se déduisent dès la première annuité')
    expect(phrase).toContain('le prix de revient de l’immeuble soit inscrit au registre des immobilisations au 31 décembre de chaque '
      + 'année écoulée entre le début des travaux et la mise en service')
    expect(phrase).toContain('rédigé sur papier libre, soit joint à la 2035 de la première année où ces intérêts sont portés en charges')
  })

  it('la remise en cause, sous sa source, et ce que l’application ne fait pas', () => {
    expect(phrase).toContain('remet ces déductions en cause (BOI-BNC-BASE-40-60-70, § 50).')
    expect(phrase).toContain('L’application ne relie pas un emprunt au bien qu’il finance.')
  })

  it('se tait hors de la trésorerie : la source est celle des BNC', () => {
    expect(phraseDesInteretsDUnLocalEnConstruction('engagement')).toBeUndefined()
  })

  it('dit, sans tutoiement ni conseil', () => {
    expect(phrase).not.toMatch(/\b(tu|ton|ta|tes|vous devez|il faut)\b/i)
  })
})
