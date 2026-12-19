import { describe, expect, it } from 'vitest'
import { moisFinisDeLAnnee, phraseDeLaPremiereAnnee } from './phraseDeLaPremiereAnnee'

// CABNEUF-Q4 : ce que le choix de la première année tenue réclame, au jour de Paris donné.
describe('moisFinisDeLAnnee', () => {
  it('janvier 0, décembre 11', () => {
    expect(moisFinisDeLAnnee('2026-01-31')).toBe(0)
    expect(moisFinisDeLAnnee('2026-12-19')).toBe(11)
  })
})

describe('phraseDeLaPremiereAnnee', () => {
  it('l’année en cours : les mois finis comptés et le conseil de l’année suivante', () => {
    const p = phraseDeLaPremiereAnnee(2026, '2026-12-19')
    expect(p).toContain('Les relevés de chaque mois fini de 2026 seront réclamés : 11 mois à ce jour.')
    expect(p).toContain('Si la tenue commence en janvier 2027, choisissez 2027.')
  })
  it('un seul mois fini s’écrit au singulier ; en janvier, aucun', () => {
    expect(phraseDeLaPremiereAnnee(2026, '2026-02-10')).toContain('1 mois à ce jour')
    expect(phraseDeLaPremiereAnnee(2026, '2026-01-10')).toContain('Aucun mois de 2026 n’est encore fini')
  })
  // CABNEUF-Q5 : rien n'est réclamé avant la première année tenue, l'exercice en cours compris.
  it('l’année suivante : rien n’est réclamé avant janvier de cette année, l’exercice en cours compris', () => {
    expect(phraseDeLaPremiereAnnee(2027, '2026-12-19')).toBe(
      'Rien ne sera réclamé avant janvier 2027 : ni les relevés, ni les appels de cotisation, ni les pièces de 2026.',
    )
    expect(phraseDeLaPremiereAnnee(2027, '2026-02-19')).not.toMatch(/quand même|mois fini/)
    expect(phraseDeLaPremiereAnnee(2028, '2026-12-19')).toContain('Rien ne sera réclamé avant janvier 2028')
  })
  it('une année passée : l’exercice précédent entier et les mois finis de l’année', () => {
    expect(phraseDeLaPremiereAnnee(2025, '2026-12-19')).toContain('les 12 mois de 2025 et 11 mois finis de 2026')
  })
  it('suit le jour passé, jamais celui du chargement d’un module', () => {
    expect(phraseDeLaPremiereAnnee(2027, '2027-06-01')).toContain('Les relevés de chaque mois fini de 2027 seront réclamés : 5 mois')
  })
})
