import { describe, expect, it } from 'vitest'
import { mouvementsRapprochesSansContrepartie, type LigneDuBrouillon, type MouvementRapproche, type PieceDuRapprochement } from './rapprochesSansContrepartie'

const ligne = (l: Partial<MouvementRapproche>): MouvementRapproche => ({ id: 'l1', date: '2026-03-10', statut: 'rapprochee', piece_id: 'p1', ...l })
const piece = (p: Partial<PieceDuRapprochement>): PieceDuRapprochement => ({ id: 'p1', statut: 'validee', ...p })
const ecriture = (e: Partial<LigneDuBrouillon>): LigneDuBrouillon => ({ piece_id: 'p1', ligne_bancaire_id: 'l1', ...e })
const VIDE = new Set<string>()
const juger = (o: Partial<Parameters<typeof mouvementsRapprochesSansContrepartie<MouvementRapproche>>[0]>) =>
  mouvementsRapprochesSansContrepartie({ lignes: [], pieces: [], ecritures: [], exemplaires: VIDE, retenues: VIDE, frontiere: null, ...o })
    .map((l) => l.id)

describe('les mouvements rapprochés sans contrepartie (BANQUE-SANSCONTRE-Q1)', () => {
  it('dit le mouvement rapproché d’une pièce validée dont aucune ligne du brouillon ne cite le mouvement', () => {
    expect(juger({ lignes: [ligne({})], pieces: [piece({})], ecritures: [] })).toEqual(['l1'])
    // La charge seule de la pièce, sans le mouvement : toujours sans contrepartie.
    expect(juger({ lignes: [ligne({})], pieces: [piece({})], ecritures: [ecriture({ ligne_bancaire_id: null })] })).toEqual(['l1'])
  })

  it('se tait quand la pièce a une ligne qui cite CE mouvement, et seulement celui-ci', () => {
    expect(juger({ lignes: [ligne({})], pieces: [piece({})], ecritures: [ecriture({})] })).toEqual([])
    // La contrepartie d'un autre mouvement de la même pièce (un acompte) ne vaut pas pour celui-ci.
    expect(juger({ lignes: [ligne({})], pieces: [piece({})], ecritures: [ecriture({ ligne_bancaire_id: 'l0' })] })).toEqual(['l1'])
    // Une ligne d'une autre pièce qui cite le mouvement non plus.
    expect(juger({ lignes: [ligne({})], pieces: [piece({})], ecritures: [ecriture({ piece_id: 'p2' })] })).toEqual(['l1'])
  })

  it('ne juge ni un mouvement qui n’est pas rapproché d’une pièce, ni une pièce non validée ou absente', () => {
    const pieces = [piece({})]
    expect(juger({ lignes: [ligne({ statut: 'non_rapprochee' })], pieces })).toEqual([])
    expect(juger({ lignes: [ligne({ statut: 'ignoree' })], pieces })).toEqual([])
    expect(juger({ lignes: [ligne({ piece_id: null })], pieces })).toEqual([])
    expect(juger({ lignes: [ligne({})], pieces: [piece({ statut: 'a_valider' })] })).toEqual([])
    expect(juger({ lignes: [ligne({})], pieces: [] })).toEqual([])
  })

  it('écarte l’exemplaire d’une facture source et une pièce que la génération retient', () => {
    const base = { lignes: [ligne({})], pieces: [piece({})] }
    expect(juger({ ...base, exemplaires: new Set(['p1']) })).toEqual([])
    expect(juger({ ...base, retenues: new Set(['p1']) })).toEqual([])
    expect(juger({ ...base, exemplaires: new Set(['p9']), retenues: new Set(['p8']) })).toEqual(['l1'])
  })

  it('écarte un mouvement figé par la validation, la frontière comprise', () => {
    const base = { pieces: [piece({})] }
    expect(juger({ ...base, lignes: [ligne({ date: '2025-12-31' })], frontiere: '2025-12-31' })).toEqual([])
    expect(juger({ ...base, lignes: [ligne({ date: '2026-01-01' })], frontiere: '2025-12-31' })).toEqual(['l1'])
  })

  it('compte chaque mouvement à part, dans l’ordre du relevé', () => {
    const lignes = [ligne({ id: 'a', piece_id: 'p1' }), ligne({ id: 'b', piece_id: 'p2' }), ligne({ id: 'c', piece_id: 'p1' })]
    const pieces = [piece({ id: 'p1' }), piece({ id: 'p2' })]
    expect(juger({ lignes, pieces, ecritures: [ecriture({ piece_id: 'p1', ligne_bancaire_id: 'a' })] })).toEqual(['b', 'c'])
  })
})
