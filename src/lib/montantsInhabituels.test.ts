import { describe, expect, it } from 'vitest'
import {
  detailDesMontantsInhabituels, LIBELLE_MONTANTS_INHABITUELS, montantsInhabituels, MOUVEMENTS_MINIMAUX_PAR_SENS, MULTIPLE_DE_LA_MEDIANE,
  type LigneDuMontant,
} from './montantsInhabituels'
import { accorderLeGroupe } from './pluriel'

// OEC9Q2-Q1 (A), réponse du cabinet du 08/12/2026 : les mouvements du relevé seuls, débits et crédits à part, au-delà de dix fois la
// médiane de l'exercice, dès trente mouvements de ce sens. Une attention ; muette sous trente, sur un relevé lu en partie, dans un
// exercice validé.

const mvt = (id: string, date: string, montant: number): LigneDuMontant => ({ id, date, montant })
/** `n` débits de 50 € en 2026 (la médiane des débits : 50 €). */
const debits = (n: number, annee = 2026) => Array.from({ length: n }, (_, i) => mvt(`d${annee}-${i}`, `${annee}-03-${String(1 + (i % 28)).padStart(2, '0')}`, -50))
const juger = (lignes: readonly LigneDuMontant[], o: { releveComplet?: boolean; anneesValidees?: number[] } = {}) =>
  montantsInhabituels({ lignes, releveComplet: o.releveComplet ?? true, anneesValidees: o.anneesValidees ?? [] })

describe('le montant inhabituel d’un mouvement du relevé', () => {
  it('la règle de la réponse : dix fois, trente mouvements', () => {
    expect(MULTIPLE_DE_LA_MEDIANE).toBe(10)
    expect(MOUVEMENTS_MINIMAUX_PAR_SENS).toBe(30)
  })

  it('au-delà de dix fois la médiane de son sens : nommé ; à dix fois pile, rien', () => {
    const lignes = [...debits(29), mvt('gros', '2026-06-10', -500.01), mvt('pile', '2026-06-11', -500)]
    // 31 débits : la médiane reste 50 €.
    expect(juger(lignes)).toEqual([
      { id: 'gros', date: '2026-06-10', annee: 2026, sens: 'debit', centimes: 50_001, medianeDemiCentimes: 10_000 },
    ])
  })

  it('sous trente mouvements du sens, ce sens se tait ; à trente, il se dit', () => {
    expect(juger([...debits(28), mvt('gros', '2026-06-10', -10_000)])).toEqual([])
    expect(juger([...debits(29), mvt('gros', '2026-06-10', -10_000)]).map((m) => m.id)).toEqual(['gros'])
  })

  it('débits et crédits à part : un crédit ne se juge pas contre la médiane des débits', () => {
    // 30 débits de 50 € et un seul crédit de 10 000 € : le crédit, seul de son sens, se tait.
    expect(juger([...debits(30), mvt('virement', '2026-06-10', 10_000)])).toEqual([])
    // 30 crédits de 5 000 € : un crédit de 10 000 € n'a rien d'inhabituel, même s'il passe dix fois la médiane des débits.
    const credits = Array.from({ length: 30 }, (_, i) => mvt(`c${i}`, '2026-04-02', 5_000))
    expect(juger([...debits(30), ...credits, mvt('virement', '2026-06-10', 10_000)])).toEqual([])
  })

  it('une médiane d’un nombre pair : la demi-somme des deux du milieu, comparée sans division', () => {
    // 15 débits de 10 €, 14 de 11 € et le candidat : 30 débits, les deux du milieu 10 € et 11 €, médiane 10,50 €, seuil 105 €.
    const base = [
      ...Array.from({ length: 15 }, (_, i) => mvt(`a${i}`, '2026-02-01', -10)),
      ...Array.from({ length: 14 }, (_, i) => mvt(`b${i}`, '2026-02-02', -11)),
    ]
    expect(juger([...base, mvt('pile', '2026-05-01', -105)])).toEqual([])
    expect(juger([...base, mvt('x', '2026-05-01', -105.01)])).toEqual([
      { id: 'x', date: '2026-05-01', annee: 2026, sens: 'debit', centimes: 10_501, medianeDemiCentimes: 2_100 },
    ])
    expect(detailDesMontantsInhabituels(juger([...base, mvt('x', '2026-05-01', -105.01)]))).toMatch(/médiane des débits de 2026 : 10,50\s€/)
  })

  it('chaque exercice a ses médianes ; un exercice validé ne se dit plus', () => {
    const lignes = [...debits(30, 2025), mvt('gros25', '2025-07-01', -1_000), ...debits(30, 2026), mvt('gros26', '2026-07-01', -1_000)]
    expect(juger(lignes).map((m) => [m.id, m.annee])).toEqual([['gros25', 2025], ['gros26', 2026]])
    expect(juger(lignes, { anneesValidees: [2025] }).map((m) => m.id)).toEqual(['gros26'])
    // 2026 compte ses propres débits : ceux de 2025 n'y entrent pas.
    expect(juger([...debits(30, 2025), mvt('gros26', '2026-07-01', -1_000)])).toEqual([])
  })

  it('un relevé lu en partie : rien ; un mouvement à zéro ou sans date ne compte pas', () => {
    expect(juger([...debits(30), mvt('gros', '2026-06-10', -10_000)], { releveComplet: false })).toEqual([])
    const zeros = Array.from({ length: 5 }, (_, i) => mvt(`z${i}`, '2026-01-02', 0))
    expect(juger([...debits(25), ...zeros, mvt('gros', '2026-06-10', -10_000)])).toEqual([])
    expect(juger([...debits(29), mvt('sans', '', -10_000)])).toEqual([])
  })

  it('le libellé s’accorde, neutre ; le détail nomme date, sens et montant, jamais un libellé de banque', () => {
    expect(accorderLeGroupe(1, LIBELLE_MONTANTS_INHABITUELS)).toBe(
      '1 mouvement du relevé d’un montant peu courant pour le dossier — plus de dix fois la médiane des mouvements du même sens de l’exercice')
    expect(accorderLeGroupe(2, LIBELLE_MONTANTS_INHABITUELS)).toMatch(/^2 mouvements du relevé/)
    expect(LIBELLE_MONTANTS_INHABITUELS).not.toMatch(/suspect|fraude|anormal|blanchi/i)
    expect(detailDesMontantsInhabituels([])).toBeUndefined()
    const detail = detailDesMontantsInhabituels(juger([...debits(29), mvt('gros', '2026-06-10', -10_000)]))!
    expect(detail).toMatch(/le débit du 10\/06\/2026 \(10\s000,00\s€ ; médiane des débits de 2026 : 50,00\s€\)/)
    expect(detail).not.toMatch(/suspect|fraude|anormal/i)
    const beaucoup = juger([...debits(30), ...Array.from({ length: 7 }, (_, i) => mvt(`g${i}`, '2026-08-01', -10_000))])
    expect(detailDesMontantsInhabituels(beaucoup)).toContain('et 2 de plus')
  })
})
