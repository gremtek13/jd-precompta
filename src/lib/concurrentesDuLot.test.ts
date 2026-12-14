import { describe, expect, it } from 'vitest'
import { concurrentesDuLot } from './concurrentesDuLot'
import type { PaiementDePiece, PaiementsDesPieces } from './rattachement'
import type { Piece } from './types'

// RAPP2-Q2 (A) : les pièces qui écartent un mouvement de « Tout rapprocher » sans jamais être rapprochées par lui. Une seule
// écriture de la règle, que l'onglet Banque et le banc de charge appellent.
const piece = (o: Partial<Piece>): Pick<Piece, 'id' | 'statut' | 'type_piece'> => ({ id: 'p1', statut: 'validee', type_piece: 'achat', ...o })
const paye = (...montants: number[]): PaiementDePiece[] =>
  montants.map((montant, i) => ({ id: `l${i}`, date: '2025-06-05', montant, origine: 'rapprochement' }))

describe('concurrentesDuLot', () => {
  it('un second dépôt resté « à valider »', () => {
    expect(concurrentesDuLot([piece({ statut: 'a_valider' })], new Map(), 'tresorerie').map((p) => p.id)).toEqual(['p1'])
  })

  it('une pièce validée dont les paiements se soldent à zéro (un rejet non repris), jamais une payée, en partie ou sans paiement', () => {
    const paiements: PaiementsDesPieces = new Map([
      ['rejet', paye(-120, 120)], ['payee', paye(-120)], ['reprise', paye(-120, 120, -120)], ['vide', paye()],
    ])
    const pieces = ['rejet', 'payee', 'reprise', 'libre', 'vide'].map((id) => piece({ id }))
    expect(concurrentesDuLot(pieces, paiements, 'tresorerie').map((p) => p.id)).toEqual(['rejet', 'vide'])
  })

  it('jamais une note de frais de l’exploitant en trésorerie ; en engagement, elle concourt comme une autre', () => {
    const note = piece({ statut: 'a_valider', type_piece: 'note_frais' })
    expect(concurrentesDuLot([note], new Map(), 'tresorerie')).toEqual([])
    expect(concurrentesDuLot([note], new Map(), 'engagement')).toEqual([note])
  })
})
