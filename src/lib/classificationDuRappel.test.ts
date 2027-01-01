import { describe, expect, it } from 'vitest'
import { classifieDocument } from './classificationDuDocument'

// « APPEL » SE CHERCHE EN MOT ENTIER (relecture adverse du 01/01/2027, edge-extract-piece-851#1). Un appel de cotisation sociale se
// reconnaît à l'organisme ET à l'appel (ou l'échéancier) ; « APPEL » se cherchait sans borne, si bien que « Rappel : tout retard de
// paiement… » ou « appeler le cabinet » sur une facture qui cite l'URSSAF, dont le titre tombe au-delà des dix premières lignes,
// en faisait un appel de cotisation : la pièce partait dans Documents, hors de la 2035, et le débit qui la paie restait sans
// justificatif. Le module, dont extract-piece porte la copie au caractère près (classificationDuDocumentCopie.test.ts la rejoue).

// Dix lignes d'en-tête : le titre « Facture » tombe à la onzième, hors de la portée de `titreDeFacture`. Textes fictifs.
const EN_TETE = ['CABINET COMPTABLE FICTIF', '12 rue Fictive', '13000 MARSEILLE', 'Tél. 00 00 00 00 00', 'contact@cabinet.invalid',
  'SIRET 000 000 000 00000', 'Inscrit à l’Ordre n° 00-000', 'Mme PRATICIENNE FICTIVE', '1 avenue Fictive', '13000 MARSEILLE']
const honoraires = (pied: string) => [...EN_TETE, 'Facture n° 25-118', 'Déclarations sociales (URSSAF, CARPIMKO)', pied,
  'Total TTC 540,00 €']

describe('classifieDocument : « APPEL » en mot entier', () => {
  it('« Rappel », « rappelons », « appeler », « appelez » ne font pas d’une facture un appel de cotisation', () => {
    for (const pied of ['Rappel : tout retard de paiement entraîne une indemnité forfaitaire de 40 €',
      'Nous vous rappelons que le règlement est dû à réception', 'Pour toute question, appeler le cabinet',
      'Appelez-nous au 00 00 00 00 00']) {
      expect(classifieDocument(honoraires(pied)), pied).toBe('facture')
    }
  })

  it('le même pied sans aucun de ces mots : la pièce était déjà une facture', () => {
    expect(classifieDocument(honoraires('Tout retard de paiement entraîne une indemnité forfaitaire de 40 €'))).toBe('facture')
  })

  it('un vrai appel reste une cotisation : « Appel », « Appels », « l’appel », « appel n° », « montant appelé »', () => {
    for (const ligne of ['Appel de cotisations 2026', 'APPELS DE COTISATIONS PROVISIONNELLES', 'Objet : l’appel de vos cotisations',
      'Appel n° 2026-01', 'Montant appelé 1 840,00']) {
      expect(classifieDocument(['URSSAF PROVENCE', ligne, 'Montant 1 840,00']), ligne).toBe('cotisation')
    }
    expect(classifieDocument(['CARPIMKO', 'Échéancier 2026', 'Mensualité 312,00'])).toBe('cotisation')
    expect(classifieDocument(['CARMF', 'ECHEANCIER PREVISIONNEL 2026', '10/01/2026 380,00'])).toBe('cotisation')
  })
})
