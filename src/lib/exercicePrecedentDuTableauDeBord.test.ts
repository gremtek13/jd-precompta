import { describe, expect, it } from 'vitest'
import { anneeDesCotisationsReclamees, badgeDesRelevesPrecedents, relevesPrecedentsManquants } from './exercicePrecedentDuTableauDeBord'

// VUE-Q2 (A) : le tableau de bord réclame l'exercice précédent comme la Vue d'ensemble (ni clos, ni validé), sous un badge à
// part. Données FICTIVES.
describe('relevesPrecedentsManquants', () => {
  const tous = new Set(Array.from({ length: 12 }, (_, i) => i + 1))

  it('compte les mois de l’année précédente sans mouvement, tant qu’elle n’est ni close ni validée', () => {
    expect(relevesPrecedentsManquants(2027, new Set([1, 2, 3]), [], [], null)).toEqual({ annee: 2026, manquants: 9 })
    expect(relevesPrecedentsManquants(2027, new Set(), [2025], [2025], null)).toEqual({ annee: 2026, manquants: 12 })
  })

  it('close ou validée : plus réclamée ; ses douze mois couverts : rien à dire', () => {
    expect(relevesPrecedentsManquants(2027, new Set(), [2026], [], null)).toBeNull()
    expect(relevesPrecedentsManquants(2027, new Set(), [], [2026], null)).toBeNull()
    expect(relevesPrecedentsManquants(2027, tous, [], [], null)).toBeNull()
  })

  it('NEUF3-Q3 : un exercice antérieur à la première année tenue n’est pas réclamé ; nulle, tout se réclame comme hier', () => {
    // Tenu depuis 2027 : 2026 n'a jamais été tenu, aucun relevé n'y manque.
    expect(relevesPrecedentsManquants(2027, new Set(), [], [], 2027)).toBeNull()
    // Tenu depuis 2026 : 2026 se réclame encore, avec ses douze mois.
    expect(relevesPrecedentsManquants(2027, new Set(), [], [], 2026)).toEqual({ annee: 2026, manquants: 12 })
    // Tenu depuis avant : rien ne change.
    expect(relevesPrecedentsManquants(2027, new Set([1]), [], [], 2020)).toEqual({ annee: 2026, manquants: 11 })
    // Non dite : la règle d'hier, à l'identique.
    expect(relevesPrecedentsManquants(2027, new Set([1]), [], [], null)).toEqual({ annee: 2026, manquants: 11 })
    // La première année ne fait que retirer : une année close ou validée reste non réclamée, quelle que soit la première.
    expect(relevesPrecedentsManquants(2027, new Set(), [2026], [], 2020)).toBeNull()
    expect(relevesPrecedentsManquants(2027, new Set(), [], [2026], 2020)).toBeNull()
  })

  it('le badge nomme l’année réclamée, à part de l’année en cours', () => {
    expect(badgeDesRelevesPrecedents({ annee: 2026, manquants: 1 })).toBe('1 relevé 2026 manquant')
    expect(badgeDesRelevesPrecedents({ annee: 2026, manquants: 3 })).toBe('3 relevés 2026 manquants')
  })
})

// COTIS-1ERJANV-Q1 (B), 14/12/2026 : les cotisations de l'exercice précédent tant qu'il se réclame, puis celles de l'année en cours —
// après son premier mois seulement (JANV-Q5) : `moisEcoules` vaut 0 du 1er au 31 janvier (jour de Paris), 1 dès le 1er février.
describe('l’année dont les cotisations se réclament', () => {
  it('l’exercice précédent tant qu’il n’est ni clos ni validé, dès le 1er janvier', () => {
    expect(anneeDesCotisationsReclamees(2027, 0, [], [], null)).toBe(2026)
    expect(anneeDesCotisationsReclamees(2027, 1, [], [], null)).toBe(2026)
  })
  it('clos ou validé : rien le 1er et le 31 janvier 2027, l’année en cours dès le 1er février (JANV-Q5)', () => {
    expect(anneeDesCotisationsReclamees(2027, 0, [2026], [], null)).toBeNull()
    expect(anneeDesCotisationsReclamees(2027, 0, [], [2026], null)).toBeNull()
    expect(anneeDesCotisationsReclamees(2027, 1, [2026], [], null)).toBe(2027)
    expect(anneeDesCotisationsReclamees(2027, 1, [], [2026], null)).toBe(2027)
  })
  it('un exercice antérieur à la première année tenue ne se réclame pas', () => {
    expect(anneeDesCotisationsReclamees(2027, 0, [], [], 2027)).toBeNull()
    expect(anneeDesCotisationsReclamees(2027, 1, [], [], 2027)).toBe(2027)
  })
  it('CABNEUF-Q5 : une tenue qui commence plus tard ne réclame rien, en décembre comme en janvier', () => {
    expect(anneeDesCotisationsReclamees(2026, 11, [], [], 2027)).toBeNull()
    expect(relevesPrecedentsManquants(2026, new Set(), [], [], 2027)).toBeNull()
  })
})
