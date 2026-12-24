import { describe, expect, it } from 'vitest'
import type { TypePiece } from './types'
import { tiersAuFec } from './libellesDesVentes'
import { pieceAuxEcritures, TIERS_DES_PIECES_COMME_HIER, type TiersDesPiecesEnSante } from './tiersDesPiecesEnSante'
import { MOT_D_UNE_PIECE, MOT_D_UNE_RECETTE, tiersDuPack, tiersTuDansLePack } from './tiersDuPack'
import { propositionDeCategorieOfferte, REFUS_DES_PIECES_AUTRES_EN_SANTE } from './propositionDeCategorieOfferte'

// LE TIERS DU PACK (PATIENT-PACK-Q1 (A)) ET LE BOUTON DE LA FICHE (PATIENT-CAT-Q1 (A)), SUR LA GRILLE DES TYPES ET DES RÈGLES. Le
// pack tait exactement le tiers que le FEC tait (`tiersAuFec` après `pieceAuxEcritures`), jamais sous la règle d'hier ; la fiche
// n'offre pas le bouton sur une pièce de vente, ni, sous la règle de santé, sur une pièce « autre ».
const TYPES: TypePiece[] = ['achat', 'vente', 'note_frais', 'autre']
const REGLES: TiersDesPiecesEnSante[] = [TIERS_DES_PIECES_COMME_HIER, { etat: 'regle', sante: false }, { etat: 'regle', sante: true }]

describe('le tiers d’une pièce dans le pack', () => {
  it('se tait exactement là où le FEC tait un tiers lu, sous la règle ; jamais sous la règle d’hier', () => {
    for (const regle of REGLES) for (const type_piece of TYPES) {
      const piece = { type_piece, tiers: 'Mme PATIENTE DUPONT' }
      const tuAuFec = tiersAuFec(pieceAuxEcritures(piece, regle)).tiers === null
      expect(tiersTuDansLePack(piece, regle), `${type_piece} ${JSON.stringify(regle)}`).toBe(regle.etat === 'regle' && tuAuFec)
    }
  })

  it('le mot à sa place : « Recette » pour une vente, « Pièce » pour une « autre » en santé ; sinon le tiers lu, le même', () => {
    const SANTE: TiersDesPiecesEnSante = { etat: 'regle', sante: true }
    expect(tiersDuPack({ type_piece: 'vente', tiers: 'Mme X' }, { etat: 'regle', sante: false })).toBe(MOT_D_UNE_RECETTE)
    expect(tiersDuPack({ type_piece: 'vente', tiers: null }, SANTE)).toBe(MOT_D_UNE_RECETTE)
    expect(tiersDuPack({ type_piece: 'autre', tiers: 'M. Y' }, SANTE)).toBe(MOT_D_UNE_PIECE)
    expect(tiersDuPack({ type_piece: 'autre', tiers: 'M. Y' }, { etat: 'regle', sante: false })).toBe('M. Y')
    expect(tiersDuPack({ type_piece: 'achat', tiers: 'EDF' }, SANTE)).toBe('EDF')
    expect(tiersDuPack({ type_piece: 'achat', tiers: null }, SANTE)).toBeNull()
    for (const type_piece of TYPES) expect(tiersDuPack({ type_piece, tiers: 'Mme X' }, TIERS_DES_PIECES_COMME_HIER)).toBe('Mme X')
  })
})

describe('« Proposer une catégorie » offert, selon la règle de santé', () => {
  it('la constante est baissée : la réponse du cabinet n’est pas tranchée', () => {
    expect(REFUS_DES_PIECES_AUTRES_EN_SANTE).toBe(false)
  })

  it('jamais sur une vente ; sous la règle de santé, ni sur une « autre » affichée ou enregistrée ; sinon comme hier', () => {
    for (const regle of REGLES) for (const affiche of TYPES) for (const enregistre of [...TYPES, null]) {
      const vente = affiche === 'vente' || enregistre === 'vente'
      const autreEnSante = regle.etat === 'regle' && regle.sante && (affiche === 'autre' || enregistre === 'autre')
      expect(propositionDeCategorieOfferte(affiche, enregistre, regle), `${affiche} ${enregistre} ${JSON.stringify(regle)}`)
        .toBe(!vente && !autreEnSante)
    }
  })
})
