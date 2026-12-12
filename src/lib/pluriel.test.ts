import { describe, expect, it } from 'vitest'
import { accorder, accorderLeGroupe, enumererAuPlus, estAuPluriel, forme, formeDuGroupe } from './pluriel'

describe('accorder', () => {
  it('zéro et un au singulier, le pluriel dès deux', () => {
    expect(accorder(0, 'pièce')).toBe('0 pièce')
    expect(accorder(1, 'pièce')).toBe('1 pièce')
    expect(accorder(2, 'pièce')).toBe('2 pièces')
    expect(accorder(3, 'mouvement')).toBe('3 mouvements')
  })

  it('un nombre décimal sous deux reste au singulier, et le signe ne compte pas', () => {
    expect(accorder(1.5, 'kilomètre')).toBe('1.5 kilomètre')
    expect(accorder(1.99, 'jour')).toBe('1.99 jour')
    expect(accorder(2.5, 'jour')).toBe('2.5 jours')
    expect(accorder(-1, 'écart')).toBe('-1 écart')
    expect(accorder(-3, 'écart')).toBe('-3 écarts')
    expect(estAuPluriel(-2)).toBe(true)
    expect(estAuPluriel(-1.5)).toBe(false)
  })

  it('un pluriel irrégulier se passe en troisième argument — et le défaut ajoute « s »', () => {
    expect(accorder(1, 'journal', 'journaux')).toBe('1 journal')
    expect(accorder(2, 'journal', 'journaux')).toBe('2 journaux')
    expect(accorder(4, 'mois', 'mois')).toBe('4 mois')
    expect(forme(2, 'compte')).toBe('comptes')
    expect(forme(1, 'compte')).toBe('compte')
  })
})

describe('accorderLeGroupe', () => {
  it('accorde le groupe entier, terminaisons et formes au choix', () => {
    expect(accorderLeGroupe(1, 'pièce[s] validée[s]')).toBe('1 pièce validée')
    expect(accorderLeGroupe(3, 'pièce[s] validée[s]')).toBe('3 pièces validées')
    expect(accorderLeGroupe(0, 'pièce[s] validée[s]')).toBe('0 pièce validée')
    expect(accorderLeGroupe(1, 'relevé[s] qui ne [boucle|bouclent] pas')).toBe('1 relevé qui ne boucle pas')
    expect(accorderLeGroupe(2, 'relevé[s] qui ne [boucle|bouclent] pas')).toBe('2 relevés qui ne bouclent pas')
    expect(formeDuGroupe(2, '[journal|journaux] saisi[s]')).toBe('journaux saisis')
    expect(formeDuGroupe(1, '[journal|journaux] saisi[s]')).toBe('journal saisi')
  })

  it('un texte sans gabarit passe tel quel', () => {
    expect(formeDuGroupe(5, 'rien à accorder')).toBe('rien à accorder')
  })

  it('un crochet qui n’ouvre pas une partie bien formée passe tel quel, sans lever — un nom saisi peut en porter', () => {
    expect(formeDuGroupe(2, 'pièce[s')).toBe('pièce[s')
    expect(formeDuGroupe(2, 'pièce[a|b|c]')).toBe('pièce[a|b|c]')
    expect(formeDuGroupe(2, 'compte « Banque] » : pièce[s]')).toBe('compte « Banque] » : pièces')
    // Une accolade n'est pas un gabarit : elle passe telle quelle.
    expect(formeDuGroupe(2, 'pièce{s}')).toBe('pièce{s}')
  })
})

describe('enumererAuPlus', () => {
  it('dit la liste entière jusqu’à la borne, puis « et N autre[s] », accordé', () => {
    expect(enumererAuPlus([], 3)).toBe('')
    expect(enumererAuPlus(['a'], 3)).toBe('a')
    expect(enumererAuPlus(['a', 'b'], 3)).toBe('a et b')
    expect(enumererAuPlus(['a', 'b', 'c'], 3)).toBe('a, b et c')
    expect(enumererAuPlus(['a', 'b', 'c', 'd'], 3)).toBe('a, b, c et 1 autre')
    expect(enumererAuPlus(['a', 'b', 'c', 'd', 'e'], 3)).toBe('a, b, c et 2 autres')
  })
})

describe('le nombre écrit, à partir de mille', () => {
  // L'espace fine insécable de `formatMoney` (Intl, fr-FR) : le même caractère, pour que « 5 000 lignes » et « 5 000,00 € »
  // se lisent pareil à l'écran, et qu'un nombre ne se coupe jamais en fin de ligne.
  const FINE = new Intl.NumberFormat('fr-FR').format(1000).charAt(1)

  it('sépare les milliers par l’espace fine insécable de formatMoney', () => {
    expect(FINE).toBe(' ')
    expect(accorder(5000, 'ligne')).toBe(`5${FINE}000 lignes`)
    expect(accorder(1000, 'ligne')).toBe(`1${FINE}000 lignes`)
    expect(accorder(1234567, 'pièce')).toBe(`1${FINE}234${FINE}567 pièces`)
    expect(accorder(-12000, 'écart')).toBe(`-12${FINE}000 écarts`)
    expect(accorderLeGroupe(2500, 'pièce[s] validée[s]')).toBe(`2${FINE}500 pièces validées`)
  })

  it('laisse un nombre sous mille, et la partie décimale, comme hier', () => {
    expect(accorder(999, 'ligne')).toBe('999 lignes')
    expect(accorder(0, 'ligne')).toBe('0 ligne')
    expect(accorder(1.5, 'kilomètre')).toBe('1.5 kilomètre')
    expect(accorder(1234.5678, 'kilomètre')).toBe(`1${FINE}234.5678 kilomètres`)
  })
})
