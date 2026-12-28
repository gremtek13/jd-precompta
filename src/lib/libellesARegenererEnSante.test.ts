import { describe, expect, it } from 'vitest'
import {
  detailDesLibellesFiges, LIBELLE_DU_POINT_DES_LIBELLES, LIBELLES_A_REGENERER_EN_SANTE_PREVUS, libellesARegenererEnSante, PHRASE_DU_LIBELLE_D_HIER,
  pointDesLibellesSelon, type EntreesDesLibellesARegenerer,
} from './libellesARegenererEnSante'
import { libelleDUnePiece } from './libellesDesVentes'
import { accorderLeGroupe } from './pluriel'
import { MOTIF_DU_TIERS_NON_LU, REGLE_DU_TIERS_D_HIER, type RegleDuTiersLue } from './tiersDesPiecesEnSante'

// LES LIBELLÉS D'AVANT LA RÈGLE DU TIERS EN SANTÉ (PATIENT-FEC-Q2 (A)) : une ligne du brouillon d'une pièce « autre » d'un dossier de
// santé dont le libellé n'est pas celui que la composition écrit aujourd'hui, comparé au libellé RECOMPOSÉ. Données FICTIVES : le
// tiers est un nom fictif, aucun nom de patient réaliste.
const SANTE: RegleDuTiersLue = { regle: { etat: 'regle', sante: true }, nonLue: null }
const HORS_SANTE: RegleDuTiersLue = { regle: { etat: 'regle', sante: false }, nonLue: null }

type PieceJugee = EntreesDesLibellesARegenerer['pieces'][number]
type LigneJugee = EntreesDesLibellesARegenerer['ecritures'][number]
const piece = (o: Partial<PieceJugee> = {}): PieceJugee => ({ id: 'pa', type_piece: 'autre', tiers: 'TIERS FICTIF 140', date_piece: '2026-03-05', ...o })
const ligne = (o: Partial<LigneJugee> = {}): LigneJugee => ({ piece_id: 'pa', libelle: 'TIERS FICTIF 140', date: '2026-03-20', ...o })
const juger = (o: Partial<EntreesDesLibellesARegenerer>) =>
  libellesARegenererEnSante({ ecritures: [], pieces: [], tiers: SANTE, incompletes: null, frontiere: null, ...o })

describe('les libellés d’avant la règle du tiers en santé (PATIENT-FEC-Q2)', () => {
  it('le drapeau est levé (PATIENT-FEC-Q2 (A), 27/12/2026), et ses deux états se jouent : baissé, aucune entrée pour la Vue d’ensemble', () => {
    expect(LIBELLES_A_REGENERER_EN_SANTE_PREVUS).toBe(true)
    expect(pointDesLibellesSelon(false, SANTE, null)).toBeNull()
    expect(pointDesLibellesSelon(true, SANTE, 'le brouillon : 10 lues sur 12')).toEqual({ tiers: SANTE, incompletes: 'le brouillon : 10 lues sur 12' })
  })

  it('une ligne d’une pièce « autre » d’un dossier de santé qui garde son tiers est à reprendre ; celle qui porte le libellé d’aujourd’hui non', () => {
    const r = juger({
      pieces: [piece()],
      ecritures: [ligne(), ligne({ libelle: 'TIERS FICTIF 140', date: '2026-03-21' }), ligne({ libelle: 'Pièce du 05/03/2026' })],
    })
    expect(r).toEqual({ etat: 'lu', pieces: ['pa'], lignes: 2, figees: { pieces: 0, lignes: 0 } })
  })

  it('le libellé attendu est celui que la composition écrit, recomposé — la date seule, ou « Pièce sans date »', () => {
    // Le libellé d'aujourd'hui, au caractère près : rien à reprendre.
    expect(juger({ pieces: [piece({ date_piece: null })], ecritures: [ligne({ libelle: 'Pièce sans date' })] }))
      .toMatchObject({ pieces: [], lignes: 0 })
    expect(libelleDUnePiece({ type_piece: 'autre', tiers: null, date_piece: null })).toBe('Pièce sans date')
    // Un libellé qui ne nomme personne mais n'est pas celui d'aujourd'hui (une date changée depuis) : « Régénérer » le récrit aussi.
    expect(juger({ pieces: [piece()], ecritures: [ligne({ libelle: 'Pièce du 04/03/2026' })] })).toMatchObject({ pieces: ['pa'], lignes: 1 })
    // Jamais une recherche du nom : un tiers vide, déjà « Pièce du … » hier, n'est rien à reprendre.
    expect(juger({ pieces: [piece({ tiers: '  ' })], ecritures: [ligne({ libelle: 'Pièce du 05/03/2026' })] })).toMatchObject({ pieces: [] })
  })

  it('toute autre pièce garde la règle de FEC22Q7-Q1 : un achat, une vente, hors d’un dossier de santé, la règle d’hier', () => {
    const lignes = [ligne(), ligne({ piece_id: 'pv', libelle: 'Ancien libellé' })]
    // Un achat garde son fournisseur, même si son libellé est d'hier (un tiers corrigé depuis).
    expect(juger({ pieces: [piece({ type_piece: 'achat', tiers: 'FOURNISSEUR FICTIF' })], ecritures: lignes })).toMatchObject({ pieces: [], lignes: 0 })
    // Une vente : « Recette du … » d'hier comme d'aujourd'hui, le pont des ventes la dit déjà.
    expect(juger({ pieces: [piece({ id: 'pv', type_piece: 'vente' })], ecritures: lignes })).toMatchObject({ pieces: [], lignes: 0 })
    expect(juger({ pieces: [piece()], ecritures: lignes, tiers: HORS_SANTE })).toMatchObject({ pieces: [], lignes: 0 })
    expect(juger({ pieces: [piece()], ecritures: lignes, tiers: REGLE_DU_TIERS_D_HIER })).toMatchObject({ pieces: [], lignes: 0 })
  })

  it('une ligne d’un exercice validé se compte à part, jamais « à reprendre » : par sa date, à la frontière comprise', () => {
    const r = juger({
      pieces: [piece(), piece({ id: 'pb', date_piece: '2025-12-20' })],
      ecritures: [ligne({ piece_id: 'pb', date: '2025-12-28' }), ligne({ piece_id: 'pb', date: '2025-12-28' }), ligne({ date: '2025-12-31' }), ligne({ date: '2026-01-01' })],
      frontiere: '2025-12-31',
    })
    // La pièce pa a une part figée (le 31/12) et une part ouverte (le 01/01) : comptée des deux côtés, la part ouverte seule à reprendre.
    expect(r).toEqual({ etat: 'lu', pieces: ['pa'], lignes: 1, figees: { pieces: 2, lignes: 3 } })
    expect(detailDesLibellesFiges(r)).toBe('3 lignes d’un exercice validé gardent aussi un libellé d’avant la règle (2 pièces) : la base les '
      + 'fige, et le FEC d’un exercice validé se relit des lignes figées ; « Régénérer » ne reprend que la part datée après la validation.')
    const une = juger({ pieces: [piece()], ecritures: [ligne({ date: '2025-06-01' })], frontiere: '2025-12-31' })
    expect(detailDesLibellesFiges(une)).toBe('1 ligne d’un exercice validé garde aussi un libellé d’avant la règle (1 pièce) : la base la '
      + 'fige, et le FEC d’un exercice validé se relit des lignes figées ; « Régénérer » ne reprend que la part datée après la validation.')
    expect(detailDesLibellesFiges(juger({ pieces: [piece()], ecritures: [ligne()] }))).toBeUndefined()
  })

  it('ni une ligne sans pièce, ni celle d’une pièce que la génération ne compose pas ; les pièces dans l’ordre reçu', () => {
    const r = juger({
      pieces: [piece({ id: 'pz' }), piece({ id: 'pa' })],
      ecritures: [ligne({ piece_id: null }), ligne({ piece_id: 'ailleurs' }), ligne({ piece_id: 'pa' }), ligne({ piece_id: 'pz' })],
    })
    expect(r).toEqual({ etat: 'lu', pieces: ['pz', 'pa'], lignes: 2, figees: { pieces: 0, lignes: 0 } })
  })

  it('muet — aucun compte — sur une lecture en partie, ou la règle pas encore lue ; la lecture d’abord', () => {
    const lignes = [ligne()]
    expect(juger({ pieces: [piece()], ecritures: lignes, incompletes: 'le brouillon : 10 lues sur 12' }))
      .toEqual({ etat: 'muet', motif: 'le brouillon : 10 lues sur 12' })
    expect(juger({ pieces: [piece()], ecritures: lignes, tiers: { ...SANTE, nonLue: MOTIF_DU_TIERS_NON_LU } }))
      .toEqual({ etat: 'muet', motif: MOTIF_DU_TIERS_NON_LU })
    expect(juger({ pieces: [piece()], ecritures: lignes, incompletes: 'les pièces : coupée', tiers: { ...SANTE, nonLue: MOTIF_DU_TIERS_NON_LU } }))
      .toEqual({ etat: 'muet', motif: 'les pièces : coupée' })
    expect(detailDesLibellesFiges({ etat: 'muet', motif: 'x' })).toBeUndefined()
  })

  it('ne rend ni le tiers ni un libellé : des identifiants et des nombres ; les textes ne nomment personne', () => {
    const r = juger({ pieces: [piece()], ecritures: [ligne(), ligne({ date: '2025-01-03' })], frontiere: '2025-12-31' })
    expect(JSON.stringify(r)).not.toMatch(/TIERS|FICTIF/)
    expect(detailDesLibellesFiges(r)).not.toMatch(/TIERS|FICTIF/)
    expect(accorderLeGroupe(2, LIBELLE_DU_POINT_DES_LIBELLES))
      .toBe('2 pièces « autre » d’un dossier de santé dont l’écriture garde un libellé d’avant la règle du tiers, que le FEC reprend')
    expect(PHRASE_DU_LIBELLE_D_HIER).toContain('« Régénérer »')
  })
})
