import { describe, expect, it } from 'vitest'
import { badgeDesRelevesPrecedents, relevesPrecedentsManquants } from './exercicePrecedentDuTableauDeBord'

// VUE-Q2 (A) : le tableau de bord réclame l'exercice précédent comme la Vue d'ensemble (ni clos, ni validé), sous un badge à
// part. Données FICTIVES.
describe('relevesPrecedentsManquants', () => {
  const tous = new Set(Array.from({ length: 12 }, (_, i) => i + 1))

  it('compte les mois de l’année précédente sans mouvement, tant qu’elle n’est ni close ni validée', () => {
    expect(relevesPrecedentsManquants(2027, new Set([1, 2, 3]), [], [])).toEqual({ annee: 2026, manquants: 9 })
    expect(relevesPrecedentsManquants(2027, new Set(), [2025], [2025])).toEqual({ annee: 2026, manquants: 12 })
  })

  it('close ou validée : plus réclamée ; ses douze mois couverts : rien à dire', () => {
    expect(relevesPrecedentsManquants(2027, new Set(), [2026], [])).toBeNull()
    expect(relevesPrecedentsManquants(2027, new Set(), [], [2026])).toBeNull()
    expect(relevesPrecedentsManquants(2027, tous, [], [])).toBeNull()
  })

  it('le badge nomme l’année réclamée, à part de l’année en cours', () => {
    expect(badgeDesRelevesPrecedents({ annee: 2026, manquants: 1 })).toBe('1 relevé(s) 2026 manquant(s)')
  })
})
