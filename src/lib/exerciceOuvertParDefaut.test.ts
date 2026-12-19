import { describe, expect, it } from 'vitest'
import { exerciceOuvertParDefaut } from './exerciceOuvertParDefaut'
import { exerciceEncoreReclame } from './resteAEnvoyer'

// JANV-Q1 : l'exercice qu'un dossier ouvre d'emblée suit celui que le cabinet clôt encore ; JANV-Q2 et Q3 suivent la même règle.
describe('exerciceEncoreReclame', () => {
  it('l’exercice précédent tant qu’il n’est ni clos, ni validé, ni antérieur à la première année tenue', () => {
    expect(exerciceEncoreReclame(2027, [], [], null)).toBe(2026)
    expect(exerciceEncoreReclame(2027, [2026], [], null)).toBe(2027)
    expect(exerciceEncoreReclame(2027, [], [2026], null)).toBe(2027)
    expect(exerciceEncoreReclame(2027, [2025], [2024], null)).toBe(2026)
    expect(exerciceEncoreReclame(2027, [], [], 2027)).toBe(2027)
    expect(exerciceEncoreReclame(2027, [], [], 2026)).toBe(2026)
    expect(exerciceEncoreReclame(2027, [], [], 2020)).toBe(2026)
    // CABNEUF-Q5 : une tenue qui commence plus tard s'ouvre sur l'année en cours, où rien n'est réclamé.
    expect(exerciceEncoreReclame(2026, [], [], 2027)).toBe(2026)
  })
})

describe('exerciceOuvertParDefaut', () => {
  it('le 12 janvier 2027, un relevé de janvier importé : l’exercice 2026 encore réclamé', () => {
    expect(exerciceOuvertParDefaut([2027, 2026], 2027, 2026)).toBe(2026)
  })

  it('l’exercice précédent clos ou validé : l’année en cours, comme hier', () => {
    expect(exerciceOuvertParDefaut([2027, 2026], 2027, 2027)).toBe(2027)
  })

  it('l’exercice réclamé sans aucune année au sélecteur : la règle d’hier', () => {
    expect(exerciceOuvertParDefaut([2027, 2025], 2027, 2026)).toBe(2027)
    expect(exerciceOuvertParDefaut([2025], 2027, 2026)).toBe(2025)
    expect(exerciceOuvertParDefaut([2024, 2025], 2027, 2027)).toBe(2025)
    expect(exerciceOuvertParDefaut([2026], 2027, 2027)).toBe(2026)
  })

  it('un dossier neuf : « toutes », rien à mélanger', () => {
    expect(exerciceOuvertParDefaut([], 2027, 2026)).toBe('toutes')
  })
})
