import { describe, expect, it } from 'vitest'
import {
  ARRIVEE_SUR_L_ASSURANCE_MALADIE, LIEN_DEPUIS_MES_PIECES, LIEN_DU_CREDIT, LIEN_VERS_L_ASSURANCE_MALADIE,
  PHRASE_DU_CREDIT_DE_L_ASSURANCE_MALADIE, SENS_SANS_JUSTIFICATIF_DU_CREDIT, arriveeDemandee, assuranceMaladieAtteignable,
  phraseDuCreditDeLAssuranceMaladie, sensDuSansJustificatif,
} from './assuranceMaladieDansMaBanque'
import { motsDuCabinet } from './espaceVentes'

// L'ASSURANCE MALADIE ATTEINTE D'UN GESTE DANS « MA BANQUE » (relecture du 04/12/2026) : le lien n'existe que là où les sections
// se montent, la phrase d'un crédit ne se dit que dans un dossier de santé et sur le signal du rapprochement, l'arrivée ne se
// demande que sous sa forme exacte. Données FICTIVES.

describe('le lien en tête de « Ma banque »', () => {
  it('offert sur un code de santé ou de la liste fermée, le relevé lu et le module ouvert', () => {
    expect(assuranceMaladieAtteignable(true, true, '86.90D')).toBe(true)
    expect(assuranceMaladieAtteignable(true, true, '47.73Z')).toBe(true)
  })

  it('jamais avant le relevé lu, le module fermé, ou hors de la règle de la section', () => {
    expect(assuranceMaladieAtteignable(false, true, '86.90D')).toBe(false)
    expect(assuranceMaladieAtteignable(true, false, '86.90D')).toBe(false)
    expect(assuranceMaladieAtteignable(true, true, '62.01Z')).toBe(false)
    expect(assuranceMaladieAtteignable(true, true, null)).toBe(false)
    // Le code pas encore lu : rien, plutôt qu'un lien qui ne mènerait nulle part.
    expect(assuranceMaladieAtteignable(true, true, undefined)).toBe(false)
    expect(assuranceMaladieAtteignable(true, true, 'n’importe quoi')).toBe(false)
  })
})

describe('la phrase de la fiche d’un crédit', () => {
  it('un crédit que son libellé dit de l’assurance maladie, dans un dossier de santé : la phrase', () => {
    expect(phraseDuCreditDeLAssuranceMaladie({ montant: 120.5, libelle: 'VIR CPAM DE PARIS 261102' }, true)).toBe(PHRASE_DU_CREDIT_DE_L_ASSURANCE_MALADIE)
    expect(phraseDuCreditDeLAssuranceMaladie({ montant: 30, libelle: 'VIREMENT MSA FICTIVE' }, true)).toBe(PHRASE_DU_CREDIT_DE_L_ASSURANCE_MALADIE)
  })

  it('ni un débit, ni un autre crédit, ni hors d’un dossier de santé, ni un libellé absent', () => {
    expect(phraseDuCreditDeLAssuranceMaladie({ montant: -120.5, libelle: 'PRLV CPAM' }, true)).toBeNull()
    expect(phraseDuCreditDeLAssuranceMaladie({ montant: 0, libelle: 'VIR CPAM' }, true)).toBeNull()
    expect(phraseDuCreditDeLAssuranceMaladie({ montant: 80, libelle: 'VIR M. FICTIF' }, true)).toBeNull()
    expect(phraseDuCreditDeLAssuranceMaladie({ montant: 80, libelle: 'VIR CPAM' }, false)).toBeNull()
    expect(phraseDuCreditDeLAssuranceMaladie({ montant: 80, libelle: null }, true)).toBeNull()
    // Un mot dans un autre : le signal lit des mots entiers (« CPAMX » n'est pas « CPAM »).
    expect(phraseDuCreditDeLAssuranceMaladie({ montant: 80, libelle: 'VIR CPAMX' }, true)).toBeNull()
  })

  it('dit l’import des paiements et jamais de déposer un bordereau', () => {
    expect(PHRASE_DU_CREDIT_DE_L_ASSURANCE_MALADIE).toMatch(/import de tes paiements/)
    expect(PHRASE_DU_CREDIT_DE_L_ASSURANCE_MALADIE).toMatch(/jamais par un bordereau de télétransmission/)
  })
})

describe('le sens de « Sans justificatif »', () => {
  const habituel = 'Aucune pièce… Si tu as sa facture ou son reçu, envoie-le ici.'

  it('un crédit reconnu perd l’invitation à envoyer une facture ou un reçu', () => {
    expect(sensDuSansJustificatif(habituel, PHRASE_DU_CREDIT_DE_L_ASSURANCE_MALADIE)).toBe(SENS_SANS_JUSTIFICATIF_DU_CREDIT)
    expect(SENS_SANS_JUSTIFICATIF_DU_CREDIT).not.toMatch(/envoie|facture|reçu/)
    expect(motsDuCabinet(SENS_SANS_JUSTIFICATIF_DU_CREDIT)).toEqual([])
  })

  it('tout autre mouvement garde le sens d’ordinaire', () => {
    expect(sensDuSansJustificatif(habituel, null)).toBe(habituel)
  })
})

describe('l’arrivée demandée par l’état de navigation', () => {
  it('sa forme exacte seule', () => {
    expect(arriveeDemandee(ARRIVEE_SUR_L_ASSURANCE_MALADIE)).toBe(true)
    expect(arriveeDemandee({ section: 'assurance-maladie', autre: 1 })).toBe(true)
    expect(arriveeDemandee(null)).toBe(false)
    expect(arriveeDemandee(undefined)).toBe(false)
    expect(arriveeDemandee('assurance-maladie')).toBe(false)
    expect(arriveeDemandee({ section: 'autre' })).toBe(false)
  })
})

it('les mots du client : tutoiement, aucune forme du cabinet, ni « en base »', () => {
  for (const t of [LIEN_VERS_L_ASSURANCE_MALADIE, LIEN_DU_CREDIT, PHRASE_DU_CREDIT_DE_L_ASSURANCE_MALADIE, LIEN_DEPUIS_MES_PIECES]) {
    expect(motsDuCabinet(t)).toEqual([])
    expect(t).not.toMatch(/\ben base\b/)
  }
})
