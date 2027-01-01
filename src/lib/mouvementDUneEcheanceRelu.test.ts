import { describe, expect, it } from 'vitest'
import { mouvementTelQueLu, phraseDuMouvementChange, refusDuMouvementRelu } from './mouvementDUneEcheanceRelu'

// sql-5#1 : le mouvement d'une échéance relu juste avant `rapprocher_cotisation`.
describe('mouvementDUneEcheanceRelu', () => {
  const lu = { id: 'm', statut: 'non_rapprochee', cotisation_id: null }

  it('tel que lu : rien ne retient le geste', () => {
    expect(mouvementTelQueLu(lu, { ...lu })).toBe(true)
    expect(refusDuMouvementRelu(null, { ...lu }, lu)).toBeNull()
  })

  it('rapproché d’une autre échéance, ignoré ou retiré depuis : le geste est retenu', () => {
    expect(mouvementTelQueLu(lu, { ...lu, statut: 'rapprochee', cotisation_id: 'A' })).toBe(false)
    expect(mouvementTelQueLu(lu, { ...lu, statut: 'ignoree' })).toBe(false)
    expect(mouvementTelQueLu(lu, null)).toBe(false)
    expect(refusDuMouvementRelu(null, null, lu)).toBe(phraseDuMouvementChange(lu))
    expect(phraseDuMouvementChange(lu)).toMatch(/ce mouvement n’est plus à traiter/)
  })

  it('lu rapproché de A, relu rapproché de B : changé, et dit comme tel', () => {
    const luA = { id: 'm', statut: 'rapprochee', cotisation_id: 'A' }
    expect(mouvementTelQueLu(luA, { ...luA })).toBe(true)
    expect(mouvementTelQueLu(luA, { ...luA, cotisation_id: 'B' })).toBe(false)
    expect(refusDuMouvementRelu(null, { ...luA, cotisation_id: 'B' }, luA)).toMatch(/a changé depuis que l’écran l’a lu/)
  })

  it('une relecture refusée ou coupée retient le geste, sans jamais dire « peut-être »', () => {
    expect(refusDuMouvementRelu({ message: 'permission denied' }, null, lu)).toMatch(/n’a pas pu être relu avant d’écrire : permission denied/)
    const coupe = refusDuMouvementRelu({ message: 'TypeError: Failed to fetch' }, null, lu)
    expect(coupe).toMatch(/avant toute écriture/)
    expect(coupe).not.toMatch(/peut-être/)
  })
})
