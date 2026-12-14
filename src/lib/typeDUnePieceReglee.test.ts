import { describe, expect, it } from 'vitest'
import {
  refusDuTypeDUnePieceReglee, TYPE_D_UNE_PIECE_CAISSE_ILLISIBLE, TYPE_D_UNE_PIECE_PAYEE_PAR_LA_CAISSE, TYPE_D_UNE_PIECE_RAPPROCHEE,
} from './typeDUnePieceReglee'

// PIECE-TYPE-Q1 (A), 14/12/2026 : le type d'une pièce rapprochée ou payée par la caisse ne change pas, à l'écran.
describe('le type d’une pièce réglée', () => {
  const base = { typeEnregistre: 'achat' as const, typeSaisi: 'vente' as const, rapprochee: false, paiementsDeCaisse: 'aucun' as const }
  it('rien quand le type ne change pas, ni quand rien ne règle la pièce', () => {
    expect(refusDuTypeDUnePieceReglee({ ...base, typeSaisi: 'achat', rapprochee: true, paiementsDeCaisse: 'au_moins_un' })).toBeNull()
    expect(refusDuTypeDUnePieceReglee(base)).toBeNull()
  })
  it('la pièce rapprochée d’abord, puis le paiement de la caisse, puis la caisse illisible', () => {
    expect(refusDuTypeDUnePieceReglee({ ...base, rapprochee: true, paiementsDeCaisse: 'au_moins_un' })).toBe(TYPE_D_UNE_PIECE_RAPPROCHEE)
    expect(refusDuTypeDUnePieceReglee({ ...base, paiementsDeCaisse: 'au_moins_un' })).toBe(TYPE_D_UNE_PIECE_PAYEE_PAR_LA_CAISSE)
    expect(refusDuTypeDUnePieceReglee({ ...base, paiementsDeCaisse: 'inconnus' })).toBe(TYPE_D_UNE_PIECE_CAISSE_ILLISIBLE)
    expect(refusDuTypeDUnePieceReglee({ ...base, typeSaisi: 'autre', rapprochee: true })).toBe(TYPE_D_UNE_PIECE_RAPPROCHEE)
  })
})
