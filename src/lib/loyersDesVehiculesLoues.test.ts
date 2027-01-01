import { describe, expect, it } from 'vitest'
import {
  detailDesLoyersAvecUnePart, LOYERS_NOMMES, loyersAvecUnePart, POSTE_DES_LOCATIONS, type PieceDeLoyer,
} from './loyersDesVehiculesLoues'

// VEHLOC-Q1 (B) : les pièces de loyer d'un véhicule loué aux frais réels ne portent pas de part, une attention le vérifie.

const piece = (p: Partial<PieceDeLoyer> = {}): PieceDeLoyer => ({
  id: 'p1', date_piece: '2026-03-05', type_piece: 'achat', categorie_id: 'c-loc', part_personnelle_centimes: 30_000, ...p,
})
const categories = [
  { id: 'c-loc', libelle: 'Location de véhicule', poste_2035: POSTE_DES_LOCATIONS },
  { id: 'c-carb', libelle: 'Carburant', poste_2035: 'Frais de véhicules' },
]
const loue = { annee: 2026, immobilisation_id: null }
const entrees = (o: Partial<Parameters<typeof loyersAvecUnePart>[0]> = {}) => ({
  pieces: [piece()], categories, vehicules: [loue], frontiere: null, paiements: null, ...o,
})

describe('loyersAvecUnePart', () => {
  // nl-13#1 : en trésorerie, la 2035 compte la pièce l'année de son PAIEMENT ; l'attention suit la même année.
  it('une pièce datée de 2025 et payée en 2026, année louée : nommée', () => {
    const p1 = piece({ date_piece: '2025-12-20' })
    const paiements = new Map([['p1', [{ date: '2026-01-05' }]]])
    expect(loyersAvecUnePart(entrees({ pieces: [p1], paiements })).map((l) => l.id)).toEqual(['p1'])
    // Paiements inconnus (lus en partie) : la date de la pièce seule, comme hier.
    expect(loyersAvecUnePart(entrees({ pieces: [p1], paiements: null }))).toEqual([])
  })

  it('une pièce datée et payée en 2026 reste nommée ; payée en 2027 seulement, nommée par sa date', () => {
    expect(loyersAvecUnePart(entrees({ paiements: new Map([['p1', [{ date: '2026-03-10' }]]]) }))).toHaveLength(1)
    expect(loyersAvecUnePart(entrees({ paiements: new Map([['p1', [{ date: '2027-01-10' }]]]) }))).toHaveLength(1)
  })

  it('une pièce d’un exercice figé se tait, même payée dans une année louée', () => {
    const p1 = piece({ date_piece: '2025-12-20' })
    const paiements = new Map([['p1', [{ date: '2026-01-05' }]]])
    expect(loyersAvecUnePart(entrees({ pieces: [p1], paiements, frontiere: '2025-12-31' }))).toEqual([])
  })


  it('nomme une pièce de location qui porte une part, dans une année qui tient un véhicule loué aux frais réels', () => {
    expect(loyersAvecUnePart(entrees())).toEqual([{ id: 'p1', date: '2026-03-05', partPersonnelle: 30_000, categorie: 'Location de véhicule' }])
  })

  it('se tait sans véhicule loué de l’année : un bien du registre, une autre année, aucun véhicule', () => {
    expect(loyersAvecUnePart(entrees({ vehicules: [{ annee: 2026, immobilisation_id: 'b1' }] }))).toEqual([])
    expect(loyersAvecUnePart(entrees({ vehicules: [{ annee: 2025, immobilisation_id: null }] }))).toEqual([])
    expect(loyersAvecUnePart(entrees({ vehicules: [] }))).toEqual([])
  })

  it('se tait sur une pièce sans part, hors du poste, d’un exercice validé, sans date, sans catégorie, ou qui n’est pas un achat', () => {
    for (const p of [
      piece({ part_personnelle_centimes: null }), piece({ part_personnelle_centimes: 0 }), piece({ part_personnelle_centimes: undefined }),
      piece({ categorie_id: 'c-carb' }), piece({ categorie_id: null }), piece({ date_piece: null }), piece({ type_piece: 'vente' }),
    ]) expect(loyersAvecUnePart(entrees({ pieces: [p] }))).toEqual([])
    expect(loyersAvecUnePart(entrees({ frontiere: '2026-12-31' }))).toEqual([])
    expect(loyersAvecUnePart(entrees({ frontiere: '2025-12-31' }))).toHaveLength(1)
  })

  it('trie par date puis par identifiant', () => {
    const r = loyersAvecUnePart(entrees({ pieces: [piece({ id: 'b', date_piece: '2026-05-01' }), piece({ id: 'c' }), piece({ id: 'a' })] }))
    expect(r.map((l) => l.id)).toEqual(['a', 'c', 'b'])
  })

  it('le détail dit la règle et nomme les premières pièces, sans tiers', () => {
    expect(detailDesLoyersAvecUnePart([])).toBeUndefined()
    const loyers = loyersAvecUnePart(entrees({
      pieces: Array.from({ length: LOYERS_NOMMES + 2 }, (_, i) => piece({ id: `p${i}`, date_piece: `2026-0${i + 1}-10` })),
    }))
    const d = detailDesLoyersAvecUnePart(loyers) ?? ''
    expect(d).toContain('BOI-BNC-BASE-40-10, § 240')
    expect(d).toContain('la pièce du 10/01/2026 (300,00')
    expect(d).toContain('; et 2 de plus.')
  })
})
