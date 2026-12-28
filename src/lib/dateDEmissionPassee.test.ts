import { describe, expect, it } from 'vitest'
import { JOURS_AVANT_L_AVIS, avisDeLaDateDEmissionPassee } from './dateDEmissionPassee'

const avis = (dateEmission: string, aujourdhui: string, type: 'facture' | 'avoir' = 'facture') =>
  avisDeLaDateDEmissionPassee({ type, dateEmission, aujourdhui })

describe('avisDeLaDateDEmissionPassee — FACT-ANTIDATE-Q1 (B), un avis, jamais un refus', () => {
  it('le seuil est d’une semaine', () => {
    expect(JOURS_AVANT_L_AVIS).toBe(7)
  })

  it('muet le jour même, à sept jours et sur une date à venir (refusée ailleurs)', () => {
    expect(avis('2026-12-28', '2026-12-28')).toBeNull()
    expect(avis('2026-12-21', '2026-12-28')).toBeNull()
    expect(avis('2026-12-29', '2026-12-28')).toBeNull()
  })

  it('parle dès le huitième jour, le compte de jours exact', () => {
    const a = avis('2026-12-20', '2026-12-28')
    expect(a).toBe('La facture est datée du 20/12/2026, 8 jours avant aujourd’hui : une facture porte la date de sa '
      + 'délivrance, et ses numéros suivent l’ordre chronologique (CGI, ann. II, art. 242 nonies A, I ; CGI, art. 289, I-3). '
      + 'La date se vérifie avant de valider ; la validation reste offerte.')
  })

  it('une date de l’année antérieure parle même à un jour (le cas du 30/12 validé le 02/01)', () => {
    expect(avis('2025-12-31', '2026-01-01')).toContain('du 31/12/2025, 1 jour avant aujourd’hui, dans l’année 2025, antérieure à celle d’aujourd’hui')
    expect(avis('2025-12-30', '2026-01-02')).toContain('3 jours avant aujourd’hui, dans l’année 2025')
    // Le cas établi le 25/12/2026 : une facture datée du 30/12/2025.
    expect(avis('2025-12-30', '2026-12-25')).toContain('360 jours avant aujourd’hui, dans l’année 2025')
  })

  it('compte les jours sur le calendrier civil, à travers une fin de février et un changement d’heure', () => {
    expect(avis('2028-02-20', '2028-03-01')).toContain('10 jours')
    expect(avis('2026-10-20', '2026-10-28')).toContain('8 jours')
  })

  it('l’avoir se nomme', () => {
    expect(avis('2026-11-01', '2026-12-28', 'avoir')).toMatch(/^L’avoir est daté du 01\/11\/2026, 57 jours/)
  })

  it('muet sur une date vide ou illisible, et sur un jour de Paris illisible', () => {
    expect(avis('', '2026-12-28')).toBeNull()
    expect(avis('20/12/2026', '2026-12-28')).toBeNull()
    expect(avis('2026-12-01', '')).toBeNull()
  })
})
