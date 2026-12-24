import { describe, expect, it } from 'vitest'
import {
  PROJECTION_AVANT_LES_RELEVES, PROJECTION_SANS_RELEVES_LUS, attenteDuReleve, phraseDeLAttenteAuCabinet,
} from './projectionAttendLeReleve'
import { phraseDeLAttenteAuClient } from './projectionDeLaSimulation'
import { PROJECTION_ATTEND_LE_RELEVE_PREVUE } from './projectionAttendLeReleveDrapeau'
import { motsDuCabinet } from './espaceVentes'

// SIM-COUV-Q1 (A) : la projection attend qu'un mois écoulé de l'année soit couvert par un relevé contrôlé. Le module reçoit la règle
// de « Mon année » toute faite (`recu`) : il ne la recopie pas.
const recusJusquA = (dernier: string) => (mois: string) => mois <= dernier

describe('attenteDuReleve', () => {
  it('le drapeau est baissé jusqu’à la réponse du cabinet', () => {
    expect(PROJECTION_ATTEND_LE_RELEVE_PREVUE).toBe(false)
  })

  it('au 1er février, janvier sans relevé : la projection attend janvier, et dit décembre, dernier mois couvert', () => {
    expect(attenteDuReleve('2027-02-01', 'tresorerie', recusJusquA('2026-12'))).toEqual({ etat: 'attend', mois: '2027-01', dernierCouvert: '2026-12' })
  })

  it('janvier couvert : rien n’attend (février, le mois en cours, ne s’attend pas)', () => {
    expect(attenteDuReleve('2027-02-15', 'tresorerie', recusJusquA('2027-01'))).toEqual({ etat: 'libre' })
  })

  it('en janvier, aucun mois n’est écoulé : rien n’attend, même sans aucun relevé', () => {
    expect(attenteDuReleve('2027-01-31', 'tresorerie', () => false)).toEqual({ etat: 'libre' })
  })

  it('le premier mois manquant, même quand un mois plus tardif est couvert', () => {
    const recu = (m: string) => m !== '2027-02'
    expect(attenteDuReleve('2027-05-10', 'tresorerie', recu)).toEqual({ etat: 'attend', mois: '2027-02', dernierCouvert: '2027-04' })
  })

  it('aucun mois couvert sur trois ans : le dernier couvert est nul', () => {
    expect(attenteDuReleve('2027-03-02', 'tresorerie', () => false)).toEqual({ etat: 'attend', mois: '2027-01', dernierCouvert: null })
  })

  it('en engagement, la facture fait le chiffre d’affaires : rien n’attend le relevé', () => {
    expect(attenteDuReleve('2027-02-01', 'engagement', () => false)).toEqual({ etat: 'libre' })
  })
})

describe('les phrases de l’attente', () => {
  it('au client, le tutoiement et le mois seul, élidé devant une voyelle', () => {
    expect(phraseDeLAttenteAuClient({ etat: 'attend', mois: '2027-01', dernierCouvert: '2026-12' })).toBe(
      'Ta simulation attend le relevé de janvier : tant que ce mois n’est pas couvert par un relevé contrôlé, tes recettes à ce jour '
      + 'seraient comptées trop bas, et ta projection avec elles. Dernier mois couvert : décembre 2026.')
    expect(phraseDeLAttenteAuClient({ etat: 'attend', mois: '2027-04', dernierCouvert: null })).toMatch(/^Ta simulation attend le relevé d’avril : .* Aucun mois n’est encore couvert par un relevé contrôlé\.$/)
    expect(phraseDeLAttenteAuClient({ etat: 'attend', mois: '2027-08', dernierCouvert: null })).toMatch(/le relevé d’août :/)
    expect(phraseDeLAttenteAuClient({ etat: 'attend', mois: '2027-10', dernierCouvert: null })).toMatch(/le relevé d’octobre :/)
  })

  it('au client, aucun mot du cabinet', () => {
    const phrase = phraseDeLAttenteAuClient({ etat: 'attend', mois: '2027-01', dernierCouvert: '2026-12' })
    expect(motsDuCabinet(phrase)).toEqual([])
  })

  it('au cabinet, le mois et son année, chaque compte, le remède, sans tutoiement', () => {
    const phrase = phraseDeLAttenteAuCabinet({ etat: 'attend', mois: '2027-01', dernierCouvert: '2026-12' })
    expect(phrase).toBe('La projection attend le relevé de janvier 2027 : tant que ce mois n’est pas couvert par un relevé contrôlé, '
      + 'sur chaque compte bancaire qui l’attend, les recettes à ce jour seraient comptées trop bas, et la projection avec elles. '
      + 'Dernier mois couvert : décembre 2026. Importez le relevé de ce mois dans l’onglet Banque.')
    for (const p of [phrase, PROJECTION_SANS_RELEVES_LUS, PROJECTION_AVANT_LES_RELEVES]) expect(p).not.toMatch(/\b(tu|ton|ta|tes|toi)\b/i)
  })
})
