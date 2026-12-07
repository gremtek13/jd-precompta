import { describe, expect, it } from 'vitest'
import { avisDesRemises, nommeUneReduction, remisesMalPosees, type LigneDeLaFacture } from './remisesDeLaFacture'

const ligne = (l: Partial<LigneDeLaFacture> = {}): LigneDeLaFacture => ({
  designation: 'Séance', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20, ...l,
})

describe('remisesDeLaFacture — FAC-037 et FAC-060 (CGI, ann. II, art. 242 nonies A, I-9° ; C. com., art. L441-9)', () => {
  it('nomme une réduction : les cinq mots, capitales, accents et pluriels ; jamais un mot qui les contient', () => {
    for (const d of ['Remise 10 %', 'RABAIS', 'Ristournes annuelles', 'escompte pour paiement anticipé', 'Réduction fidélité',
      'Geste : remises', 'Reduction']) {
      expect(nommeUneReduction(d), d).toBe(true)
    }
    for (const d of ['Séance', 'Avoir', 'Prémise', 'Correction', 'Remisage du matériel', '']) {
      expect(nommeUneReduction(d), d).toBe(false)
    }
  })

  it('une facture sans ligne négative, ou une réduction nommée au taux d’une ligne : muet', () => {
    expect(avisDesRemises({ type: 'facture', lignes: [ligne(), ligne({ designation: 'Bilan', prix_unitaire_ht: 60 })] })).toBeNull()
    expect(avisDesRemises({ type: 'facture', lignes: [ligne(), ligne({ designation: 'Remise 10 %', prix_unitaire_ht: -10 })] }))
      .toBeNull()
  })

  it('une ligne négative non nommée : l’avis la nomme par sa désignation, dit la règle par ligne et en pied, et cite ses sources', () => {
    const avis = avisDesRemises({ type: 'facture', lignes: [ligne(), ligne({ designation: 'Divers', prix_unitaire_ht: -15 })] })!
    expect(avis).toContain('La ligne « Divers » : un montant négatif qui n’est pas nommé comme une réduction de prix')
    expect(avis).toContain('se porte sur la ligne qu’elle diminue')
    expect(avis).toContain('un escompte pour paiement anticipé')
    expect(avis).toContain('CGI, ann. II, art. 242 nonies A, I-9°')
    expect(avis).toContain('BOI-TVA-DECLA-30-20-20-10, § 240 et § 250')
    expect(avis).toContain('C. com., art. L441-9')
    expect(avis).not.toContain('au taux de')
  })

  it('une réduction au taux qu’aucune ligne positive ne porte : dite, à son taux écrit en français', () => {
    const dits = remisesMalPosees({ type: 'facture', lignes: [ligne({ taux_tva: 10 }), ligne({ designation: 'Remise', prix_unitaire_ht: -5, taux_tva: 5.5 })] })
    expect(dits).toEqual(['La ligne « Remise » : une réduction au taux de 5,5 %, qu’aucune ligne de la facture ne porte — elle se déduit de '
      + 'la base de l’opération qu’elle diminue, à son taux.'])
    // Non nommée ET hors taux : les deux, dans l'ordre.
    const deux = remisesMalPosees({ type: 'facture', lignes: [ligne({ prix_unitaire_ht: -5, taux_tva: 0 }), ligne()] })
    expect(deux).toHaveLength(2)
    expect(deux[0]).toMatch(/^La ligne « Séance » : un montant négatif/)
    expect(deux[1]).toMatch(/^La ligne « Séance » : une réduction au taux de 0 %/)
  })

  it('le taux d’une autre réduction ne compte pas comme celui d’une opération', () => {
    const dits = remisesMalPosees({ type: 'facture', lignes: [
      ligne({ taux_tva: 20 }), ligne({ designation: 'Remise', prix_unitaire_ht: -5, taux_tva: 10 }),
      ligne({ designation: 'Rabais', prix_unitaire_ht: -3, taux_tva: 10 }),
    ] })
    expect(dits.map((d) => d.split(' : ')[0])).toEqual(['La ligne « Remise »', 'La ligne « Rabais »'])
  })

  it('un avoir, une reprise d’acompte posée par la base, un montant nul : muet', () => {
    expect(avisDesRemises({ type: 'avoir', lignes: [ligne(), ligne({ designation: 'X', prix_unitaire_ht: -5 })] })).toBeNull()
    expect(avisDesRemises({ type: 'facture', lignes: [
      ligne(), ligne({ designation: 'Reprise de l’acompte F2026-0001', quantite: -1, prix_unitaire_ht: 30, reprise_facture_id: 'a' }),
    ] })).toBeNull()
    expect(avisDesRemises({ type: 'facture', lignes: [ligne(), ligne({ designation: 'X', prix_unitaire_ht: -0.001 })] })).toBeNull()
  })

  it('la désignation se dit sans ses blancs de bord', () => {
    expect(remisesMalPosees({ type: 'facture', lignes: [ligne(), ligne({ designation: '  Geste  ', prix_unitaire_ht: -5 })] })[0])
      .toMatch(/^La ligne « Geste » :/)
  })
  // Relecture du 05/12/2026 : les désignations courantes d'une réduction ou d'une reprise d'acompte saisie à la main ne
  // déclenchaient l'avis à tort — « Réduc. » abrégé, « Acompte versé » (pas une réduction).
  it('ne dit rien d’une réduction abrégée ni d’un acompte déduit à la main', () => {
    // RELU55-Q1 (A), réponse du cabinet du 07/12/2026 : « Geste commercial » nomme un rabais.
    for (const d of ['Réduc. fidélité', 'RÉDUC 10 %', 'Geste commercial', 'GESTES COMMERCIAUX']) {
      expect(nommeUneReduction(d), d).toBe(true)
    }
    expect(avisDesRemises({ type: 'facture', lignes: [ligne(), ligne({ designation: 'Geste commercial', prix_unitaire_ht: -20 })] })).toBeNull()
    expect(nommeUneReduction('Geste')).toBe(false)
    expect(nommeUneReduction('Réducteur de pression')).toBe(false)
    for (const d of ['Acompte versé', 'Déduction acompte du 12/10', 'ACOMPTE N° F2026-12']) {
      expect(avisDesRemises({ type: 'facture', lignes: [ligne(), ligne({ designation: d, prix_unitaire_ht: -30 })] }), d).toBeNull()
    }
    // Un acompte déduit ne se juge pas non plus à son taux : ce n'est pas une réduction de prix.
    expect(avisDesRemises({ type: 'facture', lignes: [ligne(), ligne({ designation: 'Acompte versé', prix_unitaire_ht: -30, taux_tva: 10 })] }))
      .toBeNull()
    // Une ligne POSITIVE nommée « acompte » porte toujours son taux pour les réductions qui la suivent.
    expect(avisDesRemises({ type: 'facture', lignes: [ligne({ designation: 'Acompte de 30 %', taux_tva: 10 }),
      ligne({ designation: 'Remise', prix_unitaire_ht: -5, taux_tva: 10 })] })).toBeNull()
  })

  it('juge un taux à sa valeur, quelle que soit son écriture : 20 contre 20.0, 5.5 contre 5.50', () => {
    expect(avisDesRemises({ type: 'facture', lignes: [ligne({ taux_tva: 20.0 }), ligne({ designation: 'Remise', prix_unitaire_ht: -5, taux_tva: 20 })] }))
      .toBeNull()
    expect(avisDesRemises({ type: 'facture', lignes: [ligne({ taux_tva: 5.5 }), ligne({ designation: 'Remise', prix_unitaire_ht: -5, taux_tva: 5.50 })] }))
      .toBeNull()
    // En franchise, tout est à 0 % : la remise nommée ne dit rien.
    expect(avisDesRemises({ type: 'facture', lignes: [ligne({ taux_tva: 0 }), ligne({ designation: 'Remise', prix_unitaire_ht: -5, taux_tva: 0 })] }))
      .toBeNull()
  })
})
