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
  // Le parcours du cabinet rejoué les 05 et 20/01/2027 : en janvier, « choisissez 2028 » n'avait plus d'objet, et une année passée
  // disait « 0 mois fini de 2027 ».
  it('en janvier : le conseil nomme l’exercice qui vient de finir, jamais l’année suivante', () => {
    const p = phraseDeLaPremiereAnnee(2027, '2027-01-05')
    expect(p).toBe('Aucun mois de 2027 n’est encore fini : rien n’est réclamé avant la fin de janvier. Si la tenue commence avec 2026, l’exercice qui vient de finir, choisissez 2026.')
    expect(p).not.toContain('2028')
    expect(phraseDeLaPremiereAnnee(2026, '2027-01-20')).toBe('Les relevés des 12 mois de 2026 seront réclamés ; aucun mois de 2027 n’est encore fini.')
    expect(phraseDeLaPremiereAnnee(2026, '2027-01-31')).not.toMatch(/0 mois/)
    // Dès février, le conseil d'hier.
    expect(phraseDeLaPremiereAnnee(2027, '2027-02-01')).toContain('Si la tenue commence en janvier 2028, choisissez 2028.')
  })
  it('suit le jour passé, jamais celui du chargement d’un module', () => {
    expect(phraseDeLaPremiereAnnee(2027, '2027-06-01')).toContain('Les relevés de chaque mois fini de 2027 seront réclamés : 5 mois')
  })
})
