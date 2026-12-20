import { describe, expect, it } from 'vitest'
import { ceQueLaZoneAccepte, LIGNE_DES_PAGES_DANS_MES_PIECES, LIGNE_DES_PAGES_SOUS_LA_PHOTO, UNE_FACTURE_EN_UN_SEUL_PDF } from './consigneDesPages'
import { motsDuCabinet } from './espaceVentes'

// UNE FACTURE DE PLUSIEURS PAGES, UN SEUL FICHIER (DEPOT-PAGES-Q1, 19/12/2026) : les mots, écrits une fois, aux deux endroits.
describe('la consigne des pages', () => {
  it('les deux lignes reprennent le même cœur : un seul fichier PDF pour une facture de plusieurs pages', () => {
    expect(LIGNE_DES_PAGES_DANS_MES_PIECES).toBe(
      'Chaque fichier devient une pièce : une facture de plusieurs pages s’envoie en un seul fichier PDF (numérise-la avec ton téléphone), '
      + 'pas une photo par page.')
    expect(LIGNE_DES_PAGES_SOUS_LA_PHOTO).toBe(
      'La photo ne prend qu’une page : une facture de plusieurs pages s’envoie en un seul fichier PDF (numérise-la avec ton téléphone), '
      + 'à déposer dans « Mes pièces ».')
    for (const ligne of [LIGNE_DES_PAGES_DANS_MES_PIECES, LIGNE_DES_PAGES_SOUS_LA_PHOTO]) expect(ligne).toContain(UNE_FACTURE_EN_UN_SEUL_PDF)
  })

  it('aux mots du client : aucun mot du cabinet', () => {
    expect(motsDuCabinet(LIGNE_DES_PAGES_DANS_MES_PIECES)).toEqual([])
    expect(motsDuCabinet(LIGNE_DES_PAGES_SOUS_LA_PHOTO)).toEqual([])
    expect(motsDuCabinet(ceQueLaZoneAccepte('20 Mo'))).toEqual([])
  })

  it('la zone de dépôt dit plusieurs PIÈCES à la fois, jamais « plusieurs fichiers », qui contredirait la consigne', () => {
    const phrase = ceQueLaZoneAccepte('20 Mo')
    // Un relevé bancaire aussi en OFX ou en QIF (PRAT-OFX-Q1 (A), 20/12/2026).
    expect(phrase).toContain('relevés bancaires (CSV, OFX ou QIF)')
    expect(phrase).toContain('plusieurs pièces à la fois, un fichier par pièce, 20 Mo au plus chacun.')
    expect(phrase).not.toContain('plusieurs fichiers')
  })
})
