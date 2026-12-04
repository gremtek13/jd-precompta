import { describe, expect, it } from 'vitest'
import {
  CONDITION_CA3_DU_CABINET, ca3AuCalendrierDuCabinet, dateDuCalendrier, estAuMois, jourDImminence,
} from './ca3AuCalendrierDuCabinet'
import { composerEcheancier, echeancesTva } from './echeancierClient'
import { SANS_IMPOT_SUR_LES_SOCIETES, echeancesDeLEmployeur } from './echeancesFiscales'
import type { PeriodiciteTva } from './types'

// TVA-271 (comparaison n° 5) : la CA3 au calendrier du cabinet, par la règle même que le client voit.
describe('la CA3 au calendrier du cabinet', () => {
  it('reprend les périodes et les mois du client, échéance pour échéance, sous la phrase du cabinet', () => {
    for (const aujourdHui of ['2026-11-06', '2026-11-25', '2026-12-04', '2027-01-24', '2027-01-25']) {
      for (const periodicite of ['mensuelle', 'trimestrielle'] as const satisfies readonly PeriodiciteTva[]) {
        const client = composerEcheancier({
          aujourdHui, dossier: { statut_tva: 'redevable', tva_periodicite: periodicite, mode_comptable: 'tresorerie' }, cotisations: [],
          avecMontants: false, impot: SANS_IMPOT_SUR_LES_SOCIETES,
        }).echeances.filter((e) => e.nature === 'tva')
        const cabinet = ca3AuCalendrierDuCabinet(aujourdHui, 'redevable', periodicite)
        expect(cabinet.map((e) => [e.id, e.date, e.libelle]), `${aujourdHui} ${periodicite}`)
          .toEqual(client.map((e) => [e.id, e.date, e.libelle]))
        expect(cabinet.length).toBeGreaterThan(0)
        for (const e of cabinet) expect(e).toMatchObject({ impot: 'TVA', auMois: true, condition: CONDITION_CA3_DU_CABINET })
      }
    }
    // Rien de recopié : la même fonction, que le client garde.
    expect(ca3AuCalendrierDuCabinet('2026-12-04', 'redevable', 'mensuelle').map((e) => e.id))
      .toEqual(echeancesTva('2026-12-04', 'mensuelle').map((e) => e.id))
  })

  it('rien en franchise, exonéré, ni d’un statut à préciser ou illisible', () => {
    for (const statut of ['franchise', 'exonere', null] as const) {
      expect(ca3AuCalendrierDuCabinet('2026-12-04', statut, 'mensuelle'), String(statut)).toEqual([])
    }
  })

  it('la phrase du cabinet le vouvoie : aucun tutoiement du client', () => {
    expect(CONDITION_CA3_DU_CABINET).not.toMatch(/\b(ton|ta|tes|tu|te)\b/i)
    expect(CONDITION_CA3_DU_CABINET).toMatch(/CGI, ann\. IV, art\. 39/)
  })

  it('la date dite au mois, l’imminence au 15 ; une autre échéance garde son jour', () => {
    const [ca3] = ca3AuCalendrierDuCabinet('2026-12-04', 'redevable', 'trimestrielle')
    expect(estAuMois(ca3)).toBe(true)
    expect(dateDuCalendrier(ca3, () => 'jamais')).toBe('courant janvier 2027')
    expect(jourDImminence(ca3)).toBe('2027-01-15')
    const [ts] = echeancesDeLEmployeur(2027)
    expect(estAuMois(ts)).toBe(false)
    expect(dateDuCalendrier(ts, (d) => `jour ${d}`)).toBe('jour 2027-01-15')
    expect(jourDImminence(ts)).toBe('2027-01-15')
  })
})
