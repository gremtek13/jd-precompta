import { describe, expect, it } from 'vitest'
import { arrondiFiscalALEuro, arrondiFiscalDesCentimes } from './arrondiFiscal'

// 2035-ARRONDI-Q2 (A) : l'euro le plus proche, 0,50 € compté pour 1 (BOI-IR-LIQ-20-20-40, § 50 ; notice 2033-NOT-SD), un
// négatif comme sa valeur absolue. `Math.round(-12.5)` vaut −12 : c'est ce que la 2035 faisait avant.
describe('arrondi fiscal à l’euro', () => {
  it.each([
    [-12.5, -13],
    [-12.49, -12],
    [-12.51, -13],
    [12.5, 13],
    [12.49, 12],
    [12.51, 13],
    [-0.5, -1],
    [0.5, 1],
    [1234.56, 1235],
  ])('%d € s’arrondit à %d €', (euros, attendu) => {
    expect(arrondiFiscalALEuro(euros)).toBe(attendu)
  })

  it('zéro et une fraction négative de moins de 0,50 € donnent 0, jamais −0', () => {
    expect(Object.is(arrondiFiscalALEuro(0), 0)).toBe(true)
    expect(Object.is(arrondiFiscalALEuro(-0), 0)).toBe(true)
    expect(Object.is(arrondiFiscalALEuro(-0.49), 0)).toBe(true)
  })

  it('en centimes, la même règle que l’ancien calcul de la 2033 sur tout entier de −100 000 à 100 000', () => {
    const ancien = (c: number) => {
      const e = Math.floor((Math.abs(c) + 50) / 100)
      return c < 0 && e !== 0 ? -e : e
    }
    for (let c = -100_000; c <= 100_000; c++) {
      if (arrondiFiscalDesCentimes(c) !== ancien(c)) throw new Error(`${c} centimes : ${arrondiFiscalDesCentimes(c)} ≠ ${ancien(c)}`)
    }
    expect(arrondiFiscalDesCentimes(-1250)).toBe(-13)
    expect(arrondiFiscalDesCentimes(-1249)).toBe(-12)
    expect(arrondiFiscalDesCentimes(-1251)).toBe(-13)
    expect(arrondiFiscalDesCentimes(1250)).toBe(13)
  })

  it('refuse des centimes qui ne sont pas entiers', () => {
    expect(() => arrondiFiscalDesCentimes(12.5)).toThrow(/centimes entiers/)
  })
})
