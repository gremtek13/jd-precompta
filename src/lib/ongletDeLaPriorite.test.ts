import { describe, expect, it } from 'vitest'
import { etatDuLienDeLaPriorite, ongletDeLaPriorite, piecesAValiderDemandees } from './ongletDeLaPriorite'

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

// nl-15#1 : « N pièces à valider » compte toutes les années et les pièces sans date ; Justificatifs s'ouvrait sur l'exercice par
// défaut, où elles n'étaient pas. Le lien porte sa demande : le filtre « À valider », sur tous les exercices.
describe('etatDuLienDeLaPriorite', () => {
  it('la seule raison des pièces : la demande des pièces à valider ; sinon rien', () => {
    expect(piecesAValiderDemandees(etatDuLienDeLaPriorite({ ...aucune, pieces: true }))).toBe(true)
    expect(etatDuLienDeLaPriorite({ ...aucune, cotisations: true })).toBeUndefined()
    expect(etatDuLienDeLaPriorite({ ...aucune, pieces: true, cotisations: true })).toBeUndefined()
  })

  it('un état de navigation quelconque ne se lit pas comme la demande', () => {
    for (const e of [null, undefined, 'x', {}, { piecesAValider: 'oui' }, { arrivee: true }]) expect(piecesAValiderDemandees(e)).toBe(false)
  })
})
