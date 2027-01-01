import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseMontantBancaire } from './csv'

// `supabase/functions/extract-piece/index.ts` est auto-porté (déployé à part, il ne peut rien
// importer de src/lib) et redéclare donc sa propre lecture de montant, reprise de
// `parseMontantBancaire`. Toute duplication finit par diverger en silence — c'est le défaut corrigé
// trois fois dans ce dépôt. Ce test lit la *vraie* source de la fonction déployée et exécute sa copie :
// c'est le seul garde-fou possible tant que le fichier doit rester auto-porté.
//
// Il est volontairement fragile : renommer ou reformater `parseAmount` le casse bruyamment. C'est
// préférable à une copie qui dérive sans que rien ne le dise.
function parseAmountDeLEdgeFunction(): (raw?: string) => number | null {
  const source = readFileSync(new URL('../../supabase/functions/extract-piece/index.ts', import.meta.url), 'utf8')
  const debut = source.indexOf('function parseAmount(')
  expect(debut, "`function parseAmount(` introuvable dans l'Edge Function — le garde-fou doit être remis à jour").toBeGreaterThan(-1)
  const fin = source.indexOf('\n}\n', debut)
  expect(fin, 'fin de `parseAmount` introuvable').toBeGreaterThan(debut)

  const corps = source
    .slice(debut, fin + 2)
    .replace('function parseAmount(raw?: string): number | null {', 'function parseAmount(raw) {')
  // Les groupes de milliers (IMPORT-GROUPES-Q1 (A)) : l'aide que `parseAmount` appelle, extraite de même.
  const debutAide = source.indexOf('function groupesDeMilliersBienFormes(')
  expect(debutAide, '`function groupesDeMilliersBienFormes(` introuvable dans l’Edge Function').toBeGreaterThan(-1)
  const aide = source
    .slice(debutAide, source.indexOf('\n}\n', debutAide) + 2)
    .replace('function groupesDeMilliersBienFormes(entier: string, separateurDecimal: string): boolean {',
      'function groupesDeMilliersBienFormes(entier, separateurDecimal) {')
  expect(aide.startsWith('function groupesDeMilliersBienFormes(entier, separateurDecimal) {')).toBe(true)
  return new Function(`${aide}\n${corps}; return parseAmount`)() as (raw?: string) => number | null
}

const parseAmount = parseAmountDeLEdgeFunction()

describe('extract-piece / parseAmount (copie déployée)', () => {
  it('lit les trois séparateurs de milliers rencontrés selon l’émetteur', () => {
    // L'ancienne version ne remplaçait que la première virgule : « 1.234,56 » devenait 1,23 €, soit
    // une facture de 1 234,56 € enregistrée à 1,23 €. Huit pièces en base dépassent 1 000 €.
    expect(parseAmount('1 234,56 €')).toBe(1234.56)
    expect(parseAmount('1.234,56 €')).toBe(1234.56)
    expect(parseAmount('1,234.56')).toBe(1234.56)
    expect(parseAmount('1234,56')).toBe(1234.56)
    expect(parseAmount('1 234 567,89')).toBe(1234567.89)
  })

  it('reconnaît le signe, y compris rejeté en fin ou entre parenthèses', () => {
    // Un avoir enregistré en positif devient une charge. Une pièce négative existe déjà en base.
    expect(parseAmount('-214,21')).toBe(-214.21)
    expect(parseAmount('45,20-')).toBe(-45.2)
    expect(parseAmount('(45,20)')).toBe(-45.2)
    expect(parseAmount('+120,00')).toBe(120)
    // Le signe moins typographique (U+2212) : retiré avec les lettres, il rendait « −45,20 » en +45,20.
    expect(parseAmount('\u221245,20')).toBe(-45.2)
    expect(parseAmount('45,20\u2212')).toBe(-45.2)
    // Le tiret demi-cadratin ou numérique COLLÉ aux chiffres (R1-moins) : sauté avec les lettres, il rendait « –45,20 » positif.
    // Séparé par un espace, il sépare (« Consultation – 45,00 € ») : le montant reste positif, comme hier.
    expect(parseAmount('\u201345,20')).toBe(-45.2)
    expect(parseAmount('Total : \u201245,20 €')).toBe(-45.2)
    expect(parseAmount('45,20\u2013')).toBe(-45.2)
    expect(parseAmount('Consultation \u2013 45,00 €')).toBe(45)
  })

  it('tolère les lettres que Textract laisse, contrairement à la version CSV', () => {
    // Différence assumée entre les deux copies : Textract rend le texte imprimé sur la facture, où
    // la devise est souvent écrite en toutes lettres. Côté CSV, refuser « 12abc » est au contraire
    // voulu — une cellule qui n'est pas un montant ne doit pas compter comme telle.
    expect(parseAmount('120,00 EUR')).toBe(120)
    expect(parseAmount('12,34 TTC')).toBe(12.34)
    expect(parseMontantBancaire('120,00 EUR')).toBeNull()
  })

  // LES LETTRES AUTOUR, PAS AU MILIEU (relecture adverse de l'entrée des données, 02/12/2026). Les lettres se retiraient
  // APRÈS la lecture du signe et partout dans la chaîne : un signe précédé de son libellé (« Total : -45,20 ») se perdait,
  // l'avoir entrait en charge ; et deux nombres séparés par du texte se soudaient (« 120,00 € TTC dont 20,00 € de TVA » →
  // 12 000,20 €, « 1 x 12,50 » → 112,50 €) — une citation retrouvée dans le texte, mais un montant que le document
  // n'imprime pas.
  it('lit le signe derrière un libellé, et ne soude jamais deux nombres', () => {
    expect(parseAmount('Total : -45,20 €')).toBe(-45.2)
    expect(parseAmount('EUR -1 234,56')).toBe(-1234.56)
    expect(parseAmount('Net à payer 120,00 €')).toBe(120)
    expect(parseAmount('120,00 € TTC dont 20,00 € de TVA')).toBeNull()
    expect(parseAmount('1 x 12,50')).toBeNull()
    expect(parseAmount('TVA 20 % 4,56')).toBeNull()
  })

  it('refuse ce qui n’est pas un montant', () => {
    for (const rien of ['', 'abc', 'TOTAL', '-', '€', undefined]) {
      expect(parseAmount(rien)).toBeNull()
    }
  })

  // IMPORT-GROUPES-Q1 (A), 14/12/2026 : des groupes de milliers mal formés, ou un signe dit deux fois, rendent le montant
  // illisible, des deux côtés — jamais lu faux. Cas numérotés : ce que chacun rendait avant entre parenthèses.
  const MAL_FORMES: [string, string][] = [
    ['1', '0,123'], // 123
    ['2', '12.34.56'], // 1 234,56
    ['3', '1.234,567'], // 1 234 567
    ['4', '(-12,50)'], // -12,50
    ['5', '0.123'], // 123
    ['6', '1234.567'], // 1 234 567
    ['7', '1,234,56'], // 1 234,56 : le séparateur de milliers est aussi le décimal
    ['8', '1.23.456'], // 123 456 : un groupe de deux chiffres au milieu
    ['9', '1.234,567.89'], // deux séparateurs de milliers
    ['10', '01.234'], // un zéro de tête devant un groupe
    ['11', '(+12,50)'], // un signe dit deux fois
    ['12', '1.2345'], // un groupe de quatre chiffres
  ]
  it.each(MAL_FORMES)('cas %s : « %s » est illisible des deux côtés', (_n, montant) => {
    expect(parseAmount(montant)).toBeNull()
    expect(parseMontantBancaire(montant)).toBeNull()
  })

  it('les groupes bien formés se lisent comme hier', () => {
    for (const [montant, attendu] of [['12.345', 12345], ['1,234,567.89', 1234567.89], ['1.234.567', 1234567], ['0,50', 0.5],
      ['00,50', 0.5], ['999.999,99', 999999.99], ['1234', 1234], ['-1.000,00', -1000], ['1.000,00-', -1000]] as const) {
      expect(parseAmount(montant), montant).toBe(attendu)
      expect(parseMontantBancaire(montant), montant).toBe(attendu)
    }
    // Textract : le libellé autour et le signe derrière lui restent lus.
    expect(parseAmount('Total : -1.234,56 €')).toBe(-1234.56)
    expect(parseAmount('Total : 0,123 €')).toBeNull()
  })

  it('rend le même résultat que `parseMontantBancaire` sur tout ce que les deux acceptent', () => {
    // Le contrat que la duplication doit tenir : sur un montant écrit sans lettre, les deux copies
    // ne peuvent pas diverger.
    for (const montant of ['1 234,56', '1.234,56', '1,234.56', '1234,56', '0,00', '45,20-', '(45,20)', '-1 500,00', '20846,47',
      '\u22121 500,00', '45,20\u2212', '\u2013123,45', '\u2012123,45', '45,20\u2013', ...MAL_FORMES.map(([, m]) => m)]) {
      expect(parseAmount(montant), `divergence sur « ${montant} »`).toBe(parseMontantBancaire(montant))
    }
  })
})
