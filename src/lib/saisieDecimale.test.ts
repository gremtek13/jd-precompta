import { describe, expect, it } from 'vitest'
import {
  ENTIER_POSITIF, MONTANT_POSITIF, MONTANT_SIGNE, PRIX_SIGNE, TAUX_SIGNE_AU_DIXIEME, lireLaSaisie, nombreAffichable, nombreSaisi,
  refusDesSaisies,
} from './saisieDecimale'

const lu = (texte: string, regles = MONTANT_SIGNE) => {
  const l = lireLaSaisie(texte, regles)
  return l.etat === 'lu' ? l.valeur : l.etat
}

describe('lireLaSaisie — la saisie d’un nombre, à la française comme à l’anglaise, jamais devinée', () => {
  it('lit la virgule et le point comme séparateur décimal : « 45,90 » vaut 45,9, jamais 4590 ni 45', () => {
    expect(lu('45,90')).toBe(45.9)
    expect(lu('45.90')).toBe(45.9)
    expect(lu('1234,5')).toBe(1234.5)
    expect(lu('0,05')).toBe(0.05)
    expect(lu(',5')).toBe(0.5)
    expect(lu('45,')).toBe(45)
  })

  it('lit les espaces des milliers, insécables et fines insécables comprises, et le « € » collé avec le montant', () => {
    expect(lu('1 234,56')).toBe(1234.56)
    expect(lu('1\u00a0234,56')).toBe(1234.56)
    expect(lu('1\u202f234,56\u00a0€')).toBe(1234.56)
    expect(lu('1 234,56 €')).toBe(1234.56)
    expect(lu('€ 12')).toBe(12)
    expect(lu('12 345 678,90')).toBe(12345678.9)
    expect(lu('  45,90  ')).toBe(45.9)
  })

  it('rend le même nombre que `Number` de la forme à point : rien ne change d’un calcul d’hier', () => {
    for (const forme of ['0.1', '45.9', '1234.56', '0.07', '19.6', '123456789.12']) {
      expect(lu(forme, PRIX_SIGNE)).toBe(Number(forme))
      expect(lu(forme.replace('.', ','), PRIX_SIGNE)).toBe(Number(forme))
    }
    const l = lireLaSaisie('-1 234,5', MONTANT_SIGNE)
    expect(l).toEqual({ etat: 'lu', valeur: -1234.5, forme: '-1234.5' })
  })

  it('refuse, en le disant, ce qui se lit de deux façons : une virgule et un point, deux séparateurs, des espaces mal groupés', () => {
    for (const ambigu of ['1,234.56', '1.234,56', '1,234,567', '1.234.567', '12 34,5', '1 2345', '1 234,5 6']) {
      const l = lireLaSaisie(ambigu, MONTANT_SIGNE)
      expect(l.etat, ambigu).toBe('refusee')
      expect(l.etat === 'refusee' && l.raison).toContain(`« ${ambigu} »`)
    }
    expect(lireLaSaisie('1,234.56', MONTANT_SIGNE)).toMatchObject({ raison: expect.stringContaining('deux façons') })
  })

  it('refuse une lettre, un exposant, un signe plus, un symbole que le champ ne prend pas — jamais un zéro à la place', () => {
    for (const illisible of ['abc', '1e3', '+12', '12 % ', '45,90 $', '-', '€', '12-3', 'Infinity', '0x10']) {
      expect(lu(illisible), illisible).toBe('refusee')
    }
    expect(lu('5,5 %', TAUX_SIGNE_AU_DIXIEME)).toBe(5.5)
  })

  it('refuse plus de décimales que le champ n’en prend, un signe qu’il ne prend pas : jamais un arrondi ni une troncature', () => {
    expect(lireLaSaisie('12,345', MONTANT_SIGNE)).toMatchObject({ etat: 'refusee', raison: expect.stringContaining('au centime') })
    expect(lu('12,345', PRIX_SIGNE)).toBe(12.345)
    expect(lu('5,55', TAUX_SIGNE_AU_DIXIEME)).toBe('refusee')
    expect(lireLaSaisie('12,5', ENTIER_POSITIF)).toMatchObject({ etat: 'refusee', raison: expect.stringContaining('entier') })
    expect(lu('12 500', ENTIER_POSITIF)).toBe(12500)
    expect(lu('1.234', ENTIER_POSITIF)).toBe('refusee')
    expect(lireLaSaisie('-3', MONTANT_POSITIF)).toMatchObject({ etat: 'refusee', raison: expect.stringContaining('positif') })
    expect(lu('-0', MONTANT_POSITIF)).toBe(0)
    expect(lu('\u221245,90', MONTANT_SIGNE)).toBe(-45.9)
  })

  it('distingue le champ vide de zéro', () => {
    expect(lu('')).toBe('vide')
    expect(lu('   ')).toBe('vide')
    expect(lu('0')).toBe(0)
  })
})

describe('refusDesSaisies, nombreSaisi, nombreAffichable', () => {
  it('nomme le premier champ refusé ; rien quand tout se lit ou est vide', () => {
    expect(refusDesSaisies([['Montant HT', '45,90', MONTANT_SIGNE], ['TVA', '', MONTANT_SIGNE]])).toBeNull()
    expect(refusDesSaisies([['Montant HT', '45,90', MONTANT_SIGNE], ['TVA', '1,234.5', MONTANT_SIGNE]])).toMatch(/^TVA : « 1,234\.5 »/)
  })

  it('nombreSaisi rend le nombre ou null pour un champ vide, et LÈVE sur un champ refusé, plutôt que de faire partir un zéro', () => {
    expect(nombreSaisi('1 234,56', MONTANT_SIGNE)).toBe(1234.56)
    expect(nombreSaisi('', MONTANT_SIGNE)).toBeNull()
    expect(() => nombreSaisi('12,3.4', MONTANT_SIGNE)).toThrow(/plusieurs séparateurs|deux façons/)
  })

  it('nombreAffichable rend null pour un champ vide ou refusé : un calcul affiché ne compte pas un champ qu’il ne lit pas', () => {
    expect(nombreAffichable('45,90', MONTANT_SIGNE)).toBe(45.9)
    expect(nombreAffichable('abc', MONTANT_SIGNE)).toBeNull()
    expect(nombreAffichable('', MONTANT_SIGNE)).toBeNull()
  })
})
