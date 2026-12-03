import { describe, expect, it } from 'vitest'
import { ordreDOrigineDesFactures } from './ordreDesFactures'

// L'ordre d'origine de la liste des factures : total, la date décroissante, puis le numéro décroissant (un brouillon en tête
// de sa date), puis la clé primaire — jamais l'ordre d'un identifiant tiré au hasard.

const f = (id: string, numero: string | null, date_emission: string) => ({ id, numero, date_emission })

describe('ordreDOrigineDesFactures', () => {
  it('deux factures de même date : le numéro le plus grand d’abord, quel que soit l’ordre lu', () => {
    const lues = [f('zz', 'M2026-0039', '2026-12-01'), f('aa', 'M2026-0040', '2026-12-01')]
    expect(ordreDOrigineDesFactures(lues).map((x) => x.numero)).toEqual(['M2026-0040', 'M2026-0039'])
    expect(ordreDOrigineDesFactures([...lues].reverse()).map((x) => x.numero)).toEqual(['M2026-0040', 'M2026-0039'])
  })

  it('la date d’abord ; un brouillon en tête de sa date ; les nombres dans l’ordre des nombres ; la clé primaire en dernier', () => {
    const lues = [
      f('c', 'F2026-9999', '2026-03-10'),
      f('d', 'F2026-10000', '2026-03-10'),
      f('b', null, '2026-03-10'),
      f('a', null, '2026-03-10'),
      f('e', 'F2026-0001', '2026-03-12'),
    ]
    expect(ordreDOrigineDesFactures(lues).map((x) => x.id)).toEqual(['e', 'a', 'b', 'd', 'c'])
  })

  it('ne touche pas la liste reçue', () => {
    const lues = [f('a', 'F1', '2026-01-01'), f('b', 'F2', '2026-01-01')]
    ordreDOrigineDesFactures(lues)
    expect(lues.map((x) => x.id)).toEqual(['a', 'b'])
  })
})
