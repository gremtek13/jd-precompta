import { describe, expect, it } from 'vitest'
import { MOTS_DU_CABINET } from './espaceVentes'
import { teteDeLaConfirmation } from './teteDeLaConfirmation'

// FACT-CONFIRM-Q1 (A) : la confirmation s'ouvre sur la facture elle-même. Données FICTIVES.
describe('teteDeLaConfirmation', () => {
  it('une facture : le client, le total TTC et la date d’émission', () => {
    expect(teteDeLaConfirmation({ type: 'facture', client: ' Client Fictif SAS ', montantTtc: 1234.5, dateEmission: '2026-12-15' }))
      .toBe('Facture à Client Fictif SAS, 1 234,50 € TTC, datée du 15/12/2026.')
  })

  it('un avoir, stocké négatif, se dit en valeur absolue', () => {
    expect(teteDeLaConfirmation({ type: 'avoir', client: 'Client Fictif', montantTtc: -120, dateEmission: '2026-12-15' }))
      .toBe('Avoir à Client Fictif, 120,00 € TTC, daté du 15/12/2026.')
  })

  it('un client vide ou une date manquante se disent, jamais une valeur inventée', () => {
    const t = teteDeLaConfirmation({ type: 'facture', client: '  ', montantTtc: 0, dateEmission: '' })
    expect(t).toBe('Facture sans client nommé, 0,00 € TTC, sans date d’émission.')
    expect(teteDeLaConfirmation({ type: 'facture', client: null, montantTtc: 10, dateEmission: '15/12/2026' })).toMatch(/sans date d’émission\.$/)
  })

  it('sert les deux espaces : aucun mot du cabinet', () => {
    const t = teteDeLaConfirmation({ type: 'facture', client: 'X', montantTtc: 10, dateEmission: '2026-12-15' })
    for (const m of MOTS_DU_CABINET) expect(t, m.nom).not.toMatch(m.motif)
  })
})
