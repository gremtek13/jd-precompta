import { describe, expect, it } from 'vitest'
import { MOTS_DU_CABINET } from './espaceVentes'
import {
  DELAI_LEGAL_ENTRE_PROFESSIONNELS_JOURS, REFUS_SANS_ECHEANCE, avisDeLEcheanceAnterieure, avisDuDelaiDePaiement, refusSansEcheance, type EcheanceSaisie,
} from './echeanceDeLaFacture'

const saisie = (o: Partial<EcheanceSaisie> = {}): EcheanceSaisie => ({
  type: 'facture', typeClient: 'assujetti', dateEmission: '2026-12-04', dateEcheance: '', ...o,
})

describe('refusSansEcheance — la date de règlement d’une facture à une entreprise (C. com., art. L441-9 ; FAC-061)', () => {
  it('une facture à une entreprise ou à un organisme public, sans échéance : la validation se retient', () => {
    expect(refusSansEcheance(saisie())).toBe(REFUS_SANS_ECHEANCE)
    expect(refusSansEcheance(saisie({ typeClient: 'organisme_public' }))).toBe(REFUS_SANS_ECHEANCE)
    expect(refusSansEcheance(saisie({ dateEcheance: '   ' }))).toBe(REFUS_SANS_ECHEANCE)
  })

  it('une date d’échéance saisie rend la validation, même avant l’émission (une facture déjà payée)', () => {
    expect(refusSansEcheance(saisie({ dateEcheance: '2027-01-03' }))).toBeNull()
    expect(refusSansEcheance(saisie({ dateEcheance: '2026-11-30' }))).toBeNull()
  })

  it('une date qui n’a pas la forme civile ne vaut pas échéance', () => {
    expect(refusSansEcheance(saisie({ dateEcheance: '03/01/2027' }))).toBe(REFUS_SANS_ECHEANCE)
  })

  it('un particulier, un client à préciser ou établi hors de France, un avoir : rien', () => {
    expect(refusSansEcheance(saisie({ typeClient: 'non_assujetti' }))).toBeNull()
    expect(refusSansEcheance(saisie({ typeClient: '' }))).toBeNull()
    expect(refusSansEcheance(saisie({ typeClient: 'etranger' }))).toBeNull()
    expect(refusSansEcheance(saisie({ type: 'avoir' }))).toBeNull()
  })

  it('la phrase cite sa source, dit que le brouillon passe, et sert les deux espaces', () => {
    expect(REFUS_SANS_ECHEANCE).toMatch(/L441-9/)
    expect(REFUS_SANS_ECHEANCE).toMatch(/brouillon/)
    for (const m of MOTS_DU_CABINET) expect(REFUS_SANS_ECHEANCE, m.nom).not.toMatch(m.motif)
    expect(REFUS_SANS_ECHEANCE).not.toMatch(/\b(tu|te|ton|ta|tes)\b/i)
  })
})

describe('avisDuDelaiDePaiement — soixante jours entre professionnels (C. com., art. L441-10, I ; FAC-127)', () => {
  it('le soixantième jour se tait ; le soixante et unième se dit', () => {
    expect(DELAI_LEGAL_ENTRE_PROFESSIONNELS_JOURS).toBe(60)
    // 04/12/2026 + 60 jours = 02/02/2027 (décembre en a 31, janvier 31).
    expect(avisDuDelaiDePaiement(saisie({ dateEcheance: '2027-02-02' }))).toBeNull()
    const avis = avisDuDelaiDePaiement(saisie({ dateEcheance: '2027-02-03' }))
    expect(avis).toMatch(/soixante jours/)
    expect(avis).toMatch(/L441-10/)
    expect(avis).toMatch(/quarante-cinq jours fin de mois/)
  })

  it('un mois de février d’une année bissextile se compte au jour près', () => {
    // 01/01/2028 + 60 jours = 01/03/2028 (janvier 31, février 29).
    expect(avisDuDelaiDePaiement(saisie({ dateEmission: '2028-01-01', dateEcheance: '2028-03-01' }))).toBeNull()
    expect(avisDuDelaiDePaiement(saisie({ dateEmission: '2028-01-01', dateEcheance: '2028-03-02' }))).not.toBeNull()
  })

  it('muet sans l’une des deux dates, pour un organisme public, un particulier, un avoir', () => {
    expect(avisDuDelaiDePaiement(saisie({ dateEcheance: '' }))).toBeNull()
    expect(avisDuDelaiDePaiement(saisie({ dateEmission: '', dateEcheance: '2099-12-31' }))).toBeNull()
    expect(avisDuDelaiDePaiement(saisie({ typeClient: 'organisme_public', dateEcheance: '2099-12-31' }))).toBeNull()
    expect(avisDuDelaiDePaiement(saisie({ typeClient: 'non_assujetti', dateEcheance: '2099-12-31' }))).toBeNull()
    expect(avisDuDelaiDePaiement(saisie({ type: 'avoir', dateEcheance: '2099-12-31' }))).toBeNull()
  })

  it('l’avis ne retient rien et sert les deux espaces', () => {
    const avis = avisDuDelaiDePaiement(saisie({ dateEcheance: '2099-12-31' }))!
    expect(avis).toMatch(/La validation reste offerte/)
    for (const m of MOTS_DU_CABINET) expect(avis, m.nom).not.toMatch(m.motif)
  })
})

describe('avisDeLEcheanceAnterieure — l’échéance avant l’émission (FACT-ECH2-Q1 (A))', () => {
  it('une échéance la veille de l’émission se dit, pour tout client ; le jour même et après, rien', () => {
    expect(avisDeLEcheanceAnterieure(saisie({ dateEcheance: '2026-12-03' }))).toMatch(/avant la date d’émission/)
    expect(avisDeLEcheanceAnterieure(saisie({ typeClient: 'non_assujetti', dateEcheance: '2026-11-15' }))).not.toBeNull()
    expect(avisDeLEcheanceAnterieure(saisie({ typeClient: '', dateEcheance: '2026-11-15' }))).not.toBeNull()
    expect(avisDeLEcheanceAnterieure(saisie({ dateEcheance: '2026-12-04' }))).toBeNull()
    expect(avisDeLEcheanceAnterieure(saisie({ dateEcheance: '2026-12-05' }))).toBeNull()
  })

  it('muet sur un avoir et tant qu’une date manque', () => {
    expect(avisDeLEcheanceAnterieure(saisie({ type: 'avoir', dateEcheance: '2026-11-15' }))).toBeNull()
    expect(avisDeLEcheanceAnterieure(saisie({ dateEcheance: '' }))).toBeNull()
    expect(avisDeLEcheanceAnterieure(saisie({ dateEmission: '', dateEcheance: '2026-11-15' }))).toBeNull()
  })

  it('un avis qui ne retient rien et sert les deux espaces', () => {
    const avis = avisDeLEcheanceAnterieure(saisie({ dateEcheance: '2026-11-15' }))!
    expect(avis).toMatch(/La validation reste offerte/)
    expect(avis).not.toMatch(/\b(tu|vous|vérifie[sz]?)\b/i)
    for (const m of MOTS_DU_CABINET) expect(avis, m.nom).not.toMatch(m.motif)
  })
})
