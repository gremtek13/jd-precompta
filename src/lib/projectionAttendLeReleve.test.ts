import { describe, expect, it } from 'vitest'
import {
  PROJECTION_AVANT_LES_RELEVES, PROJECTION_SANS_RELEVE_CONTROLE, PROJECTION_SANS_RELEVES_LUS, attenteDuReleve, phraseDeLAttenteAuCabinet,
} from './projectionAttendLeReleve'
import { SIMULATION_SANS_RELEVE_CONTROLE, phraseDeLAttenteAuClient } from './projectionDeLaSimulation'
import { PROJECTION_ATTEND_LE_RELEVE_PREVUE } from './projectionAttendLeReleveDrapeau'
import { motsDuCabinet } from './espaceVentes'

// SIM-COUV-Q1 (A) : la projection attend qu'un mois écoulé de l'année soit couvert par un relevé contrôlé. Le module reçoit la règle
// de « Mon année » toute faite (`recu`) : il ne la recopie pas.
const recusJusquA = (dernier: string) => (mois: string) => mois <= dernier

describe('attenteDuReleve', () => {
  it('le drapeau est levé depuis la réponse (A) du cabinet du 25/12/2026', () => {
    expect(PROJECTION_ATTEND_LE_RELEVE_PREVUE).toBe(true)
  })

  it('au 1er février, janvier sans relevé : la projection attend janvier, et dit décembre, dernier mois couvert', () => {
    expect(attenteDuReleve('2027-02-01', 'tresorerie', recusJusquA('2026-12'), '2025-01-01')).toEqual({ etat: 'attend', mois: '2027-01', dernierCouvert: '2026-12' })
  })

  it('janvier couvert : rien n’attend (février, le mois en cours, ne s’attend pas)', () => {
    expect(attenteDuReleve('2027-02-15', 'tresorerie', recusJusquA('2027-01'), '2025-01-01')).toEqual({ etat: 'libre' })
  })

  it('en janvier, aucun mois n’est écoulé : rien n’attend, même sans aucun relevé', () => {
    expect(attenteDuReleve('2027-01-31', 'tresorerie', () => false, '2025-01-01')).toEqual({ etat: 'libre' })
  })

  it('le premier mois manquant, même quand un mois plus tardif est couvert', () => {
    const recu = (m: string) => m !== '2027-02'
    expect(attenteDuReleve('2027-05-10', 'tresorerie', recu, '2025-01-01')).toEqual({ etat: 'attend', mois: '2027-02', dernierCouvert: '2027-04' })
  })

  it('aucun mois couvert sur trois ans : le dernier couvert est nul', () => {
    expect(attenteDuReleve('2027-03-02', 'tresorerie', () => false, '2025-01-01')).toEqual({ etat: 'attend', mois: '2027-01', dernierCouvert: null })
  })

  it('en engagement, la facture fait le chiffre d’affaires : rien n’attend le relevé', () => {
    expect(attenteDuReleve('2027-02-01', 'engagement', () => false, '2025-01-01')).toEqual({ etat: 'libre' })
  })
})

describe('la précision du 24/12/2026 : la projection n’attend qu’à partir du premier relevé contrôlé du dossier', () => {
  it('aucun relevé contrôlé (un dossier tenu par ses pièces, ou des relevés jamais contrôlés) : rien n’attend, et l’écran le dit', () => {
    expect(attenteDuReleve('2027-02-01', 'tresorerie', () => false, null)).toEqual({ etat: 'sans_releve' })
    expect(attenteDuReleve('2027-11-30', 'tresorerie', () => false, null)).toEqual({ etat: 'sans_releve' })
  })

  it('en janvier, ni en engagement, rien à dire même sans relevé', () => {
    expect(attenteDuReleve('2027-01-20', 'tresorerie', () => false, null)).toEqual({ etat: 'libre' })
    expect(attenteDuReleve('2027-05-02', 'engagement', () => false, null)).toEqual({ etat: 'libre' })
  })

  it('l’année du début d’activité : les mois d’avant le premier relevé contrôlé ne s’attendent pas', () => {
    // Début le 1er avril, relevés contrôlés d'avril à juin : en juillet, rien n'attend (janvier à mars n'existaient pas).
    const recu = (m: string) => m >= '2027-04' && m <= '2027-06'
    expect(attenteDuReleve('2027-07-10', 'tresorerie', recu, '2027-04-01')).toEqual({ etat: 'libre' })
    // Le relevé de juin manque : juin s'attend.
    expect(attenteDuReleve('2027-07-10', 'tresorerie', (m) => m >= '2027-04' && m <= '2027-05', '2027-04-01'))
      .toEqual({ etat: 'attend', mois: '2027-06', dernierCouvert: '2027-05' })
  })

  it('un premier relevé qui ne commence pas le 1er (un début le 15, un relevé du 5 au 4) : son mois ne s’attend pas, le suivant si', () => {
    const recu = (m: string) => m >= '2027-04'
    expect(attenteDuReleve('2027-05-02', 'tresorerie', recu, '2027-03-15')).toEqual({ etat: 'libre' })
    expect(attenteDuReleve('2027-05-02', 'tresorerie', () => false, '2027-03-15')).toEqual({ etat: 'attend', mois: '2027-04', dernierCouvert: null })
    // Au passage d'année : un premier relevé du 10 décembre fait attendre janvier.
    expect(attenteDuReleve('2027-02-01', 'tresorerie', () => false, '2026-12-10')).toEqual({ etat: 'attend', mois: '2027-01', dernierCouvert: null })
  })

  it('un premier relevé contrôlé ce mois-ci : aucun mois écoulé ne s’attend', () => {
    expect(attenteDuReleve('2027-09-20', 'tresorerie', () => false, '2027-09-01')).toEqual({ etat: 'libre' })
  })

  it('un dossier tenu depuis des années, janvier manquant au 1er février : le faux zéro reste fermé', () => {
    expect(attenteDuReleve('2027-02-01', 'tresorerie', recusJusquA('2026-12'), '2024-01-01')).toEqual({ etat: 'attend', mois: '2027-01', dernierCouvert: '2026-12' })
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
    expect(motsDuCabinet(SIMULATION_SANS_RELEVE_CONTROLE)).toEqual([])
  })

  it('au cabinet, le mois et son année, chaque compte, le remède — un relevé importé sans contrôle compris (estimation-tab#1) —, sans tutoiement', () => {
    const phrase = phraseDeLAttenteAuCabinet({ etat: 'attend', mois: '2027-01', dernierCouvert: '2026-12' })
    expect(phrase).toBe('La projection attend le relevé de janvier 2027 : tant que ce mois n’est pas couvert par un relevé contrôlé, '
      + 'sur chaque compte bancaire qui l’attend, les recettes à ce jour seraient comptées trop bas, et la projection avec elles. '
      + 'Dernier mois couvert : décembre 2026. Importez le relevé de ce mois dans l’onglet Banque, avec son solde. S’il y est déjà, '
      + 'importé sans son solde ou sans contrôle, il ne couvre aucun jour : réimportez-le avec son solde, ou importez ce relevé en PDF ou '
      + 'en OFX contrôlé. S’il y est déjà contrôlé, la carte « Un relevé ne tient plus depuis son import » dit pourquoi il ne compte pas.')
    for (const p of [phrase, PROJECTION_SANS_RELEVES_LUS, PROJECTION_AVANT_LES_RELEVES, PROJECTION_SANS_RELEVE_CONTROLE]) expect(p).not.toMatch(/\b(tu|ton|ta|tes|toi)\b/i)
  })
})
