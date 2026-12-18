import { describe, expect, it } from 'vitest'
import { texteCaisseNegative } from './caisse'
import { refusDuGesteDeCaisse } from './caisseClient'
import { issueDuGesteDeCaisse } from './caisseEcran'
import { formatMoney } from './format'
import { montantsAuFormatDeLApplication, montantsOuRien } from './montantsDesRefus'

// Les montants des refus de la base (`to_char(x, 'FM999999999990.00')`, la virgule pour le point, puis « € ») remis au format
// de l'application ; tout autre texte à l'octet.
describe('montantsAuFormatDeLApplication', () => {
  it('un refus de la caisse négative : le montant et le solde au format de l’application, insécables compris', () => {
    const base = texteCaisseNegative('prelevement', 500000, '2026-03-05', -474850)
    expect(base).toContain('Ce prélèvement de 5000,00 € rendrait la caisse négative le 05/03/2026 (−4748,50 €)')
    expect(montantsAuFormatDeLApplication(base)).toBe(base
      .replace('5000,00 €', formatMoney(5000))
      .replace('−4748,50 €', `−${formatMoney(4748.5)}`))
    expect(montantsAuFormatDeLApplication(base)).toContain('Ce prélèvement de 5\u202f000,00\u00a0€ rendrait la caisse négative le 05/03/2026 (−4\u202f748,50\u00a0€)')
  })

  it('les petits montants, le zéro et les douze chiffres de la base', () => {
    expect(montantsAuFormatDeLApplication('(0,00 €) et 0,05 € et 125,50 €')).toBe('(0,00\u00a0€) et 0,05\u00a0€ et 125,50\u00a0€')
    expect(montantsAuFormatDeLApplication('999999999999,99 €')).toBe(formatMoney(999999999999.99))
    expect(montantsAuFormatDeLApplication('solde -12345,00 €')).toBe(`solde -${formatMoney(12345)}`)
  })

  it('ne touche à rien d’autre : dates, numéros, nombres sans « € », formes qui ne sont pas celles de la base', () => {
    for (const t of [
      'Opération n° 3, du 12/03/2026 : la caisse serait négative.',
      'Le taux 5,50 % ne s’applique pas.',
      '12,5 € (une seule décimale)',
      '012,50 € (un zéro de tête)',
      '1.234,50 € (un point avant)',
      '1234,50€ (sans espace)',
      '1234,567 € (trois décimales)',
      '1234,50 EUR',
      'F2026-0001',
      '',
    ]) expect(montantsAuFormatDeLApplication(t)).toBe(t)
  })

  it('est idempotente : un texte déjà au format de l’application ne bouge plus', () => {
    const une = montantsAuFormatDeLApplication('Ce versement de 12000,00 € rendrait la caisse négative le 01/02/2026 (−1,00 €).')
    expect(montantsAuFormatDeLApplication(une)).toBe(une)
    expect(montantsAuFormatDeLApplication(formatMoney(5000))).toBe(formatMoney(5000))
  })

  // Après le clic : le refus que la BASE rend (un objet nu, `{ message, code }`) arrive à l'écran par ces deux portes, une par espace.
  it('le refus rendu par la base, dans les deux espaces : ses montants au format de l’application, ses mots inchangés', () => {
    const base = { message: texteCaisseNegative('versement', 1250000, '2026-03-05', -1000050), code: '23514' }
    const attendu = `Ce versement de ${formatMoney(12500)} rendrait la caisse négative le 05/03/2026 (−${formatMoney(10000.5)})`
    expect(issueDuGesteDeCaisse(base, 'L’opération n’a pas été enregistrée', 'l’opération est peut-être enregistrée'))
      .toBe(`L’opération n’a pas été enregistrée : ${attendu} : saisis d'abord les recettes en espèces qui le précèdent.`)
    expect(refusDuGesteDeCaisse(base)).toContain(attendu)
    // Un refus sans montant passe à l'octet.
    expect(refusDuGesteDeCaisse({ message: 'Une opération de caisse ne se date pas dans l’avenir.' }))
      .toBe('Une opération de caisse ne se date pas dans l’avenir.')
  })

  it('rien reste rien', () => {
    expect(montantsOuRien(null)).toBeNull()
    expect(montantsOuRien('1000,00 €')).toBe(formatMoney(1000))
  })
})
