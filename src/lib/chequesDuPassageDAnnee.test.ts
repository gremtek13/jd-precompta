import { describe, expect, it } from 'vitest'
import {
  chequesDuPassageDAnnee, detailDesChequesDuPassage, estUnCheque, LIBELLE_CHEQUES_DU_PASSAGE, mouvementsCitesParLeRegistre,
  type LigneDuPassage,
} from './chequesDuPassageDAnnee'
import type { LectureDesVentesDuReleve } from './mouvementsDesVentes'
import { accorderLeGroupe } from './pluriel'

// Les chèques du passage d'année (BNC-027, BNC-136) : le module nomme, il ne calcule rien de la 2035.

function ligne(o: Partial<LigneDuPassage>): LigneDuPassage {
  return {
    id: 'l', date: '2027-01-04', libelle: 'REMISE CHEQUES 0001234', montant: 240, statut: 'non_rapprochee',
    prelevement_personnel: false, compte_bilan: null, encaissements_de_factures: false, mode_reglement: null, ...o,
  }
}

const AUCUN = new Set<string>()
const cherche = (lignes: LigneDuPassage[], o: { mode?: 'tresorerie' | 'engagement'; validees?: number[]; cites?: Set<string> } = {}) =>
  chequesDuPassageDAnnee({ lignes, mode: o.mode ?? 'tresorerie', anneesValidees: o.validees ?? [], citesParLeRegistre: o.cites ?? AUCUN })

describe('estUnCheque', () => {
  it('le mode posé décide, sinon la proposition du libellé', () => {
    expect(estUnCheque(ligne({}))).toBe(true)
    expect(estUnCheque(ligne({ libelle: 'CHQ 1234567', montant: -80 }))).toBe(true)
    // Posé autrement par le cabinet : ce n'est plus un chèque, quoi que dise le libellé.
    expect(estUnCheque(ligne({ mode_reglement: 'Virement' }))).toBe(false)
    // Posé « Chèque » sur un libellé muet.
    expect(estUnCheque(ligne({ libelle: 'OPERATION DIVERSE', mode_reglement: 'Chèque' }))).toBe(true)
    // Non lu (undefined) : la proposition.
    expect(estUnCheque(ligne({ mode_reglement: undefined }))).toBe(true)
    expect(estUnCheque(ligne({ libelle: 'CHEQUE DEJEUNER' }))).toBe(false)
    expect(estUnCheque(ligne({ libelle: 'VIR SEPA PATIENT' }))).toBe(false)
  })
})

describe('chequesDuPassageDAnnee', () => {
  it('nomme un chèque reçu et un chèque émis des quinze premiers jours de janvier, sous l’exercice précédent', () => {
    expect(cherche([
      ligne({ id: 'b', date: '2027-01-15', libelle: 'CHQ 7654321', montant: -80 }),
      ligne({ id: 'a', date: '2027-01-04' }),
    ])).toEqual([
      { id: 'a', date: '2027-01-04', montant: 240, sens: 'recu', exerciceVise: 2026 },
      { id: 'b', date: '2027-01-15', montant: -80, sens: 'emis', exerciceVise: 2026 },
    ])
  })

  it('borne la fenêtre au 1er et au 15 janvier', () => {
    expect(cherche([ligne({ date: '2027-01-01' })])).toHaveLength(1)
    expect(cherche([ligne({ date: '2027-01-16' })])).toEqual([])
    expect(cherche([ligne({ date: '2026-12-31' })])).toEqual([])
    expect(cherche([ligne({ date: '2027-02-03' })])).toEqual([])
  })

  it('se tait en engagement et sous un exercice précédent validé', () => {
    expect(cherche([ligne({})], { mode: 'engagement' })).toEqual([])
    expect(cherche([ligne({})], { validees: [2026] })).toEqual([])
    // jour-4#1 : la frontière du dernier exercice validé fige le mouvement, même deux ans plus loin.
    expect(cherche([ligne({})], { validees: [2028] })).toEqual([])
  })

  // micro-bnc#1 (relecture du 01/01/2027) : l'exercice visé jamais validé (celui d'avant la première année tenue), l'exercice du
  // mouvement validé fige le mouvement — plus aucun geste ne pouvait éteindre l'attention, nommée pour toujours.
  it('rien pour un chèque de janvier dont l’exercice est validé, l’exercice visé ne l’étant pas (l’année d’avant la première tenue)', () => {
    const remise = ligne({ id: 'r', date: '2025-01-06', libelle: 'REMISE CHEQUES N 3', montant: 240 })
    expect(cherche([remise], { validees: [2025] })).toEqual([])
    expect(cherche([remise], { validees: [] })).toEqual([{ id: 'r', date: '2025-01-06', montant: 240, sens: 'recu', exerciceVise: 2024 }])
    // jour-4#1 : le premier exercice validé deux ans après le mouvement (la répétition de 2025 rejouée, 2026 validé seul).
    expect(cherche([remise], { validees: [2026] })).toEqual([])
    expect(cherche([remise], { validees: [2023] })).toHaveLength(1)
  })

  it('écarte ce qui n’entre pas dans la 2035 et ce que le registre des encaissements date déjà', () => {
    expect(cherche([ligne({ statut: 'ignoree' })])).toEqual([])
    expect(cherche([ligne({ prelevement_personnel: true })])).toEqual([])
    expect(cherche([ligne({ compte_bilan: '455000' })])).toEqual([])
    expect(cherche([ligne({ encaissements_de_factures: true })])).toEqual([])
    expect(cherche([ligne({ id: 'r' })], { cites: new Set(['r']) })).toEqual([])
    expect(cherche([ligne({ montant: 0 })])).toEqual([])
    expect(cherche([ligne({ libelle: 'VIR SEPA CPAM' })])).toEqual([])
  })

  it('garde un mouvement rapproché d’une pièce : son paiement compte à la date du relevé', () => {
    expect(cherche([ligne({ statut: 'rapprochee' })])).toHaveLength(1)
  })
})

describe('mouvementsCitesParLeRegistre', () => {
  it('les mouvements cités par un encaissement non retiré ; rien sans registre lu', () => {
    const lue = {
      dossierId: 'd', etat: 'lue',
      sources: { encaissements: [
        { ligne_bancaire_id: 'm1', retire_le: null }, { ligne_bancaire_id: 'm2', retire_le: '2027-01-10T10:00:00Z' },
        { ligne_bancaire_id: null, retire_le: null },
      ] },
    } as unknown as LectureDesVentesDuReleve
    expect([...mouvementsCitesParLeRegistre(lue)]).toEqual(['m1'])
    expect(mouvementsCitesParLeRegistre(null).size).toBe(0)
    expect(mouvementsCitesParLeRegistre({ dossierId: 'd', etat: 'incomplete', motif: 'coupé' }).size).toBe(0)
  })
})

describe('les mots', () => {
  it('le libellé s’accorde', () => {
    expect(accorderLeGroupe(1, LIBELLE_CHEQUES_DU_PASSAGE))
      .toBe('1 chèque passé au relevé entre le 1er et le 15 janvier — reçu ou émis en décembre, il compte dans l’exercice précédent')
    expect(accorderLeGroupe(2, LIBELLE_CHEQUES_DU_PASSAGE))
      .toBe('2 chèques passés au relevé entre le 1er et le 15 janvier — reçus ou émis en décembre, ils comptent dans l’exercice précédent')
  })

  it('le détail nomme cinq chèques au plus, sans leur libellé de banque', () => {
    expect(detailDesChequesDuPassage([])).toBeUndefined()
    const cheques = cherche(Array.from({ length: 7 }, (_, i) => ligne({ id: `c${i}`, date: `2027-01-0${i + 1}`, libelle: 'REMISE CHEQUES M DUPONT' })))
    const detail = detailDesChequesDuPassage(cheques) ?? ''
    expect(detail).toContain('01/01/2027, reçu, ')
    expect(detail).toContain('(exercice 2026 s’il date de décembre)')
    expect(detail).toContain('05/01/2027')
    expect(detail).not.toContain('06/01/2027')
    expect(detail).toMatch(/ ; et 2 de plus\.$/)
    expect(detail).not.toContain('DUPONT')
  })
})

// filet-virements#2 : l'abréviation plurielle d'une remise de chèques dit un chèque du passage d'année.
describe('Filet du 01/01/2027 — « REM CHQS » est une remise de chèques', () => {
  it('une remise « REM CHQS » du 04/01/2027, sans mode posé, est un chèque', () => {
    expect(estUnCheque(ligne({ libelle: 'REM CHQS 0001234', montant: 240 }))).toBe(true)
  })
})
