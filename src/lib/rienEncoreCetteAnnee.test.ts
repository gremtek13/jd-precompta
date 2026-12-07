import { describe, expect, it } from 'vitest'
import { anneeVersLaquelleRevenir, libelleDuRetour, phraseDuRienEncore } from './rienEncoreCetteAnnee'

describe('rienEncoreCetteAnnee (CLI6-Q1 (B))', () => {
  const base = { annee: 2027, anneeEnCours: 2027, vide: true, anneePrecedentePorteDesDonnees: true }
  it('offre l’année d’avant sur l’année en cours vide', () => {
    expect(anneeVersLaquelleRevenir(base)).toBe(2026)
    expect(phraseDuRienEncore(2027)).toBe('Rien encore en 2027.')
    expect(libelleDuRetour(2026)).toBe('Voir 2026')
  })
  it('se tait sur une année passée, une année qui porte des données, ou sans rien l’année d’avant', () => {
    expect(anneeVersLaquelleRevenir({ ...base, annee: 2026 })).toBeNull()
    expect(anneeVersLaquelleRevenir({ ...base, vide: false })).toBeNull()
    expect(anneeVersLaquelleRevenir({ ...base, anneePrecedentePorteDesDonnees: false })).toBeNull()
  })
})
