import { describe, expect, it } from 'vitest'
import { ongletDeLaPriorite } from './ongletDeLaPriorite'

// Où mène une ligne des priorités du tableau de bord : là où sa phrase se règle (la relecture du 12/12/2026).
const aucune = { pieces: false, relevesManquants: false, relevesPrecedents: false, cotisations: false }

describe('ongletDeLaPriorite', () => {
  it('une seule raison : son onglet', () => {
    expect(ongletDeLaPriorite({ ...aucune, pieces: true })).toBe('pieces')
    expect(ongletDeLaPriorite({ ...aucune, cotisations: true })).toBe('cotisations')
    expect(ongletDeLaPriorite({ ...aucune, relevesManquants: true })).toBe('checklist')
    expect(ongletDeLaPriorite({ ...aucune, relevesPrecedents: true })).toBe('checklist')
    // Les relevés de l'année et ceux de l'exercice précédent sont une même raison : la Vue d'ensemble les nomme.
    expect(ongletDeLaPriorite({ ...aucune, relevesManquants: true, relevesPrecedents: true })).toBe('checklist')
  })

  it('plusieurs raisons, ou aucune : la Vue d’ensemble', () => {
    expect(ongletDeLaPriorite({ ...aucune, pieces: true, cotisations: true })).toBe('checklist')
    expect(ongletDeLaPriorite({ ...aucune, pieces: true, relevesManquants: true })).toBe('checklist')
    expect(ongletDeLaPriorite(aucune)).toBe('checklist')
  })
})
