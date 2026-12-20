import { describe, expect, it } from 'vitest'
import { PHRASE_DE_LA_PIECE_CHANGEE, refusDeLaPieceRelue, VERSION_DE_LA_PIECE_ASSOCIEE } from './versionDeLaPieceAssociee'
import { COLONNE_DE_VERSION, TABLES_A_VERSION_TENUE } from './versionTenueParLaBase'

describe('« Associer » retient la version de la pièce lue (VERROU57-Q2)', () => {
  it('retient la colonne que la base tient sur les pièces', () => {
    expect(VERSION_DE_LA_PIECE_ASSOCIEE).toBe(COLONNE_DE_VERSION)
    expect(TABLES_A_VERSION_TENUE).toContain('pieces')
  })

  it('la pièce encore telle que lue passe ; changée, absente ou une autre, se refuse sous la phrase', () => {
    expect(refusDeLaPieceRelue(null, { id: 'p1' }, 'p1')).toBeNull()
    expect(refusDeLaPieceRelue(null, null, 'p1')).toBe(PHRASE_DE_LA_PIECE_CHANGEE)
    expect(refusDeLaPieceRelue(null, { id: 'p2' }, 'p1')).toBe(PHRASE_DE_LA_PIECE_CHANGEE)
    expect(PHRASE_DE_LA_PIECE_CHANGEE).toContain('changé depuis')
    expect(PHRASE_DE_LA_PIECE_CHANGEE).toContain('se relit')
  })

  it('une relecture refusée ou coupée retient le geste, côté fermé', () => {
    expect(refusDeLaPieceRelue({ message: 'permission denied', code: '42501' }, null, 'p1'))
      .toMatch(/^Le rapprochement n’a pas été enregistré : la pièce n’a pas pu être relue avant d’écrire/)
    expect(refusDeLaPieceRelue({ message: 'Failed to fetch' }, null, 'p1')).not.toBeNull()
  })
})
