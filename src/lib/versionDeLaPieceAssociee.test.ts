import { describe, expect, it } from 'vitest'
import {
  jugerLesRelectures, PHRASE_DE_LA_PIECE_CHANGEE, phraseDeLaCoupureDuLot, phraseDesPiecesEcarteesDuLot, refusDeLaPieceRelue,
  refusDuReglementGroupeRelu, VERSION_DE_LA_PIECE_ASSOCIEE,
} from './versionDeLaPieceAssociee'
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

  it('une relecture coupée dit que rien n’a été écrit, jamais « peut-être »', () => {
    const phrase = refusDeLaPieceRelue({ message: 'Failed to fetch' }, null, 'p1')!
    expect(phrase).toMatch(/^Le rapprochement n’a pas été enregistré : /)
    expect(phrase).toMatch(/avant toute écriture/)
    expect(phrase).not.toContain('peut-être')
  })
})

describe('« Tout rapprocher » et le règlement groupé relisent chaque pièce (VERROU57-Q4)', () => {
  const telle = (id: string) => ({ pieceId: id, erreur: null, ligne: { id } })
  const changee = (id: string) => ({ pieceId: id, erreur: null, ligne: null })
  const refusee = (id: string) => ({ pieceId: id, erreur: { message: 'permission denied', code: '42501' }, ligne: null })
  const coupee = (id: string) => ({ pieceId: id, erreur: { message: 'TypeError: Failed to fetch' }, ligne: null })

  it('range chaque relecture : telle que lue, changée (aucune ligne, ou une autre), refusée, coupée', () => {
    const lot = jugerLesRelectures([telle('a'), changee('b'), { pieceId: 'c', erreur: null, ligne: { id: 'x' } }, refusee('d')])
    expect([...lot.telles]).toEqual(['a'])
    expect(lot.changees).toEqual(['b', 'c'])
    expect(lot.refusees.map((r) => r.pieceId)).toEqual(['d'])
    expect(lot.coupe).toBe(false)
    expect(jugerLesRelectures([telle('a'), coupee('b')]).coupe).toBe(true)
    expect(jugerLesRelectures([]).telles.size).toBe(0)
  })

  it('« Tout rapprocher » dit les écartés en « N sur M », accordés, et se tait sans écart', () => {
    expect(phraseDesPiecesEcarteesDuLot(jugerLesRelectures([telle('a'), telle('b')]), 2)).toBeNull()
    expect(phraseDesPiecesEcarteesDuLot(jugerLesRelectures([telle('a'), changee('b')]), 3)).toBe(
      '1 rapprochement sur 3 a été écarté : 1 pièce a changé depuis que l’écran l’a lue (dans un autre onglet ou une autre '
      + 'session). Rien n’y a été écrit, les autres suivent leur cours ; l’écran se relit : vérifiez cette pièce, puis rapprochez de nouveau.')
    const deux = phraseDesPiecesEcarteesDuLot(jugerLesRelectures([changee('a'), changee('b'), refusee('c')]), 4)!
    expect(deux).toMatch(/^3 rapprochements sur 4 ont été écartés : 2 pièces ont changé depuis que l’écran les a lues/)
    expect(deux).toContain(' ; 1 pièce n’a pas pu être relue avant d’écrire (')
    expect(deux).toContain('vérifiez ces pièces')
    // Tout le lot écarté (relecture adverse du 24/12/2026) : « les autres suivent leur cours » était faux, il n'en reste aucun.
    const tous = phraseDesPiecesEcarteesDuLot(jugerLesRelectures([changee('a')]), 1)!
    expect(tous).toBe('1 rapprochement sur 1 a été écarté : 1 pièce a changé depuis que l’écran l’a lue (dans un autre onglet ou une '
      + 'autre session). Rien n’y a été écrit ; l’écran se relit : vérifiez cette pièce, puis rapprochez de nouveau.')
  })

  it('une coupure arrête le lot avant toute écriture, et le dit « 0 sur M »', () => {
    expect(phraseDeLaCoupureDuLot(3)).toMatch(/^Rien n’a été rapproché \(0 sur 3\) : la connexion à internet s’est coupée pendant la relecture/)
  })

  it('le règlement groupé ne s’écrit pas dès qu’une pièce a changé, n’a pas pu être relue, ou sur une coupure', () => {
    expect(refusDuReglementGroupeRelu(jugerLesRelectures([telle('a'), telle('b')]), 2)).toBeNull()
    expect(refusDuReglementGroupeRelu(jugerLesRelectures([telle('a'), changee('b')]), 2))
      .toMatch(/^Le règlement groupé n’a pas été enregistré \(1 pièce sur 2\) : 1 pièce a changé depuis que l’écran l’a lue/)
    expect(refusDuReglementGroupeRelu(jugerLesRelectures([refusee('a'), changee('b')]), 2))
      .toMatch(/^Le règlement groupé n’a pas été enregistré \(2 pièces sur 2\) : 1 pièce a changé .* ; 1 pièce n’a pas pu être relue/)
    expect(refusDuReglementGroupeRelu(jugerLesRelectures([changee('a'), coupee('b')]), 2))
      .toMatch(/^Le règlement groupé n’a pas été enregistré : la connexion à internet s’est coupée pendant la relecture/)
  })
})
