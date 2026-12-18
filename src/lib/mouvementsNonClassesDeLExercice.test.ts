import { describe, expect, it } from 'vitest'
import {
  lignesNonRapprochees, mouvementsNonClassesDeLExercice, phraseDesMouvementsNonClasses,
} from './mouvementsNonClassesDeLExercice'
import type { LigneBancaire } from './types'

// CLOT-VIDE-Q1 (A) : les mouvements du relevé non classés de l'exercice, comptés par la règle du point de la Vue d'ensemble.
// Données FICTIVES.
type Ligne = Pick<LigneBancaire, 'id' | 'statut' | 'date'>
const ligne = (id: string, date: string, statut: LigneBancaire['statut'] = 'non_rapprochee'): Ligne => ({ id, date, statut })

const RELEVE: Ligne[] = [
  ligne('a', '2026-01-05'),
  ligne('b', '2026-03-10'),
  ligne('c', '2026-04-01', 'rapprochee'),
  ligne('d', '2026-05-02', 'ignoree'),
  ligne('e', '2025-12-31'),
  ligne('f', '2026-06-30'),
]
const base = { annee: 2026, lignes: RELEVE, lectureIncomplete: null, ventes: { etat: 'sans_objet' as const }, exerciceValide: false }

describe('lignesNonRapprochees', () => {
  it('les non rapprochés, hors des mouvements réservés à des encaissements', () => {
    expect(lignesNonRapprochees(RELEVE, { etat: 'lue', reserves: [{ id: 'b' }] }).map((l) => l.id)).toEqual(['a', 'e', 'f'])
  })
  it('des ventes lues en partie ne retirent rien (le point de la Vue d’ensemble compte tout, comme hier)', () => {
    expect(lignesNonRapprochees(RELEVE, { etat: 'incomplete', motif: 'm' }).map((l) => l.id)).toEqual(['a', 'b', 'e', 'f'])
  })
})

describe('mouvementsNonClassesDeLExercice', () => {
  it('compte les seuls mouvements de l’exercice', () => {
    expect(mouvementsNonClassesDeLExercice(base)).toEqual({ etat: 'comptes', nombre: 3 })
    expect(mouvementsNonClassesDeLExercice({ ...base, annee: 2025 })).toEqual({ etat: 'comptes', nombre: 1 })
  })
  it('retire les mouvements réservés à des encaissements de factures', () => {
    expect(mouvementsNonClassesDeLExercice({ ...base, ventes: { etat: 'lue', reserves: [{ id: 'a' }, { id: 'f' }] } }))
      .toEqual({ etat: 'comptes', nombre: 1 })
  })
  it('muette sans aucun', () => {
    expect(mouvementsNonClassesDeLExercice({ ...base, annee: 2024 })).toEqual({ etat: 'muet' })
  })
  it('absente d’un exercice validé, même sur une lecture partielle', () => {
    expect(mouvementsNonClassesDeLExercice({ ...base, exerciceValide: true })).toEqual({ etat: 'muet' })
    expect(mouvementsNonClassesDeLExercice({ ...base, exerciceValide: true, lectureIncomplete: 'm' })).toEqual({ etat: 'muet' })
  })
  it('non comptés sur un relevé lu en partie, ou des ventes facturées lues en partie', () => {
    expect(mouvementsNonClassesDeLExercice({ ...base, lectureIncomplete: 'relevé tronqué' }))
      .toEqual({ etat: 'non_comptes', motif: 'relevé tronqué' })
    expect(mouvementsNonClassesDeLExercice({ ...base, ventes: { etat: 'incomplete', motif: 'ventes tronquées' } }))
      .toEqual({ etat: 'non_comptes', motif: 'ventes tronquées' })
  })
  it('muette tant que les ventes facturées ne sont pas revenues', () => {
    expect(mouvementsNonClassesDeLExercice({ ...base, ventes: null })).toEqual({ etat: 'muet' })
  })
})

describe('phraseDesMouvementsNonClasses', () => {
  it('accordée, au singulier et au pluriel', () => {
    expect(phraseDesMouvementsNonClasses({ etat: 'comptes', nombre: 1 }, 2026))
      .toBe('1 mouvement du relevé de 2026 n’est pas encore classé : il n’est pas dans cette 2035.')
    expect(phraseDesMouvementsNonClasses({ etat: 'comptes', nombre: 3 }, 2026))
      .toBe('3 mouvements du relevé de 2026 ne sont pas encore classés : ils ne sont pas dans cette 2035.')
  })
  it('aucun chiffre sur une lecture partielle ; rien quand elle se tait', () => {
    const p = phraseDesMouvementsNonClasses({ etat: 'non_comptes', motif: 'relevé tronqué' }, 2026)
    expect(p).toContain('ne sont pas comptés (relevé tronqué)')
    expect(p).not.toMatch(/\d+ mouvement/)
    expect(phraseDesMouvementsNonClasses({ etat: 'muet' }, 2026)).toBeNull()
  })
})
