import { afterEach, describe, expect, it, vi } from 'vitest'
import { echeancesDeLApprobation, type DecisionDuCalendrier } from './echeancesFiscales'
import { aujourdHuiAParis } from './format'

// LE CALENDRIER DE L'APPROBATION (ligne 45, AFF5) : six mois de la clôture, le greffe un mois après la décision, les dividendes
// dans les neuf mois ; « aujourd'hui » au jour de PARIS, quel que soit le fuseau de la machine (la suite tourne sous quatre).

const decision = (d: Partial<DecisionDuCalendrier> = {}): DecisionDuCalendrier => ({
  dateDecision: '2027-05-15', comptesApprouves: true, dividendesCentimes: 2_000_000, dateMiseEnPaiement: '2027-06-15', ...d,
})
const etats = (r: ReturnType<typeof echeancesDeLApprobation>) => r.map((x) => [x.id, x.date, x.etat])

afterEach(() => { vi.useRealTimers() })

describe('echeancesDeLApprobation', () => {
  it('sans décision, avant le 30 juin : l’approbation et le greffe à venir, aucun dividende', () => {
    expect(etats(echeancesDeLApprobation(2026, null, '2027-03-01'))).toEqual([
      ['approbation', '2027-06-30', 'a_venir'], ['greffe', '2027-07-30', 'a_venir'],
    ])
  })

  it('une décision dans les six mois : tenue ; le greffe un mois après elle ; les dividendes mis en paiement à temps', () => {
    const r = echeancesDeLApprobation(2026, decision(), '2027-05-20')
    expect(etats(r)).toEqual([
      ['approbation', '2027-06-30', 'tenu'], ['greffe', '2027-06-15', 'a_venir'], ['dividendes', '2027-09-30', 'tenu'],
    ])
    expect(r[0].dit).toBe('Décision du 15/05/2027.')
  })

  it('les délais passés se disent, sans rien bloquer : décision tardive, greffe à vérifier, paiement au-delà des neuf mois', () => {
    const r = echeancesDeLApprobation(2026, decision({ dateDecision: '2027-07-10', dateMiseEnPaiement: '2027-10-15' }), '2027-11-12')
    expect(etats(r)).toEqual([
      ['approbation', '2027-06-30', 'passe'], ['greffe', '2027-08-10', 'passe'], ['dividendes', '2027-09-30', 'passe'],
    ])
    expect(r[1].dit).toContain('à vérifier')
    expect(r[2].dit).toContain('au-delà des neuf mois')
  })

  it('des comptes non approuvés : le greffe reçoit la délibération de refus, aucun dividende', () => {
    const r = echeancesDeLApprobation(2026, decision({ comptesApprouves: false, dateMiseEnPaiement: null }), '2027-05-20')
    expect(r.map((x) => x.id)).toEqual(['approbation', 'greffe'])
    expect(r[1].libelle).toContain('délibération de refus')
  })

  it('une date illisible : rien plutôt qu’un rappel faux', () => {
    expect(echeancesDeLApprobation(2026, null, '2027-02-30')).toEqual([])
    expect(echeancesDeLApprobation(2026, decision({ dateDecision: '15/05/2027' }), '2027-05-20')).toEqual([])
  })

  it('au jour de Paris : le 30 juin à 22h30 UTC, c’est déjà le 1er juillet à Paris, le délai est passé', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-06-30T22:30:00Z'))
    expect(echeancesDeLApprobation(2026, null, aujourdHuiAParis())[0].etat).toBe('passe')
    vi.setSystemTime(new Date('2027-06-30T21:30:00Z'))
    expect(echeancesDeLApprobation(2026, null, aujourdHuiAParis())[0].etat).toBe('a_venir')
  })
})

// Filet du 01/01/2027 (filet-echeances#2 et #3) : les bornes des délais, et le rappel des dividendes réservé à ceux qui existent.
describe('Filet du 01/01/2027 — echeancesDeLApprobation : le dernier jour des délais, l’affectation sans dividende', () => {
  it('une décision du 30 juin et une mise en paiement du 30 septembre : les deux délais sont tenus, le dernier jour compris', () => {
    const r = echeancesDeLApprobation(2026, decision({ dateDecision: '2027-06-30', dateMiseEnPaiement: '2027-09-30' }), '2027-07-01')
    expect(r[0]).toMatchObject({ id: 'approbation', etat: 'tenu', dit: 'Décision du 30/06/2027.' })
    expect(r[2]).toMatchObject({ id: 'dividendes', etat: 'tenu', dit: 'Mise en paiement décidée le 30/09/2027.' })
  })

  it('des comptes approuvés sans dividende : aucun rappel de mise en paiement, même après le 30 septembre', () => {
    expect(echeancesDeLApprobation(2026, decision({ dividendesCentimes: 0, dateMiseEnPaiement: null }), '2027-10-01').map((x) => x.id))
      .toEqual(['approbation', 'greffe'])
  })
})
