import { describe, expect, it } from 'vitest'
import { accorderLeGroupe } from './pluriel'
import {
  detailDesPiecesAExclusionProbable, famillesDuTexte, LIBELLE_TVA_EXCLUE_DU_DROIT_A_DEDUCTION, PIECES_A_EXCLUSION_NOMMEES,
  piecesAExclusionProbable, type PieceDeLExclusion,
} from './tvaExclueDuDroitADeduction'
import type { Categorie, StatutTva } from './types'

// TVACMP-Q3 (B) : une pièce d'un dossier redevable dont la TVA tombe peut-être sous une exclusion du droit à déduction (CGI, ann. II,
// art. 206, IV-2 ; art. 298, 4), nommée par sa catégorie ou ses mots ; la CA3 n'est pas touchée.

type CategorieLue = Pick<Categorie, 'id' | 'libelle'>
const CARBURANT: CategorieLue = { id: 'carb', libelle: 'Carburant / déplacements' }
const FOURNITURES: CategorieLue = { id: 'four', libelle: 'Fournitures de bureau' }

function piece(o: Partial<PieceDeLExclusion>): PieceDeLExclusion {
  return {
    id: 'p1', date_piece: '2026-03-10', type_piece: 'achat', categorie_id: 'four', tiers: null, nom_fichier: 'piece.pdf',
    montant_tva: 12.5, ...o,
  }
}
function trouvees(pieces: PieceDeLExclusion[], o: { statut?: StatutTva | null; frontiere?: string | null } = {}) {
  return piecesAExclusionProbable({
    statut: o.statut === undefined ? 'redevable' : o.statut, pieces, categories: [CARBURANT, FOURNITURES], frontiere: o.frontiere ?? null,
  })
}

describe('famillesDuTexte', () => {
  it('lit des mots entiers, sans casse ni accents, le tiret bas pris pour un blanc', () => {
    expect(famillesDuTexte('Carburant / déplacements')).toEqual(['carburant'])
    expect(famillesDuTexte('HÔTEL DU PORT')).toEqual(['logement'])
    expect(famillesDuTexte('billet_SNCF.pdf')).toEqual(['transport'])
    expect(famillesDuTexte('Garage Martin — vidange')).toEqual(['vehicule'])
    expect(famillesDuTexte('Cadeaux clients')).toEqual(['cadeau'])
    expect(famillesDuTexte('Gazole SP95 station')).toEqual(['carburant'])
  })

  it('ne prend jamais un mot dans un autre', () => {
    expect(famillesDuTexte('Entrainement')).toEqual([])
    // L'hébergement d'un site web n'est pas un logement.
    expect(famillesDuTexte('Hébergement du site web')).toEqual([])
    expect(famillesDuTexte('Essences de bois')).toEqual([])
    expect(famillesDuTexte('Hotelier fournitures')).toEqual([])
    expect(famillesDuTexte(null)).toEqual([])
    expect(famillesDuTexte('')).toEqual([])
  })

  it('rend plusieurs familles dans l’ordre de la liste', () => {
    expect(famillesDuTexte('Taxi et hôtel, essence')).toEqual(['carburant', 'transport', 'logement'])
  })
})

describe('piecesAExclusionProbable', () => {
  it('nomme une pièce d’un dossier redevable par sa catégorie, son tiers ou le nom de son fichier', () => {
    expect(trouvees([piece({ categorie_id: 'carb' })])).toEqual([
      { id: 'p1', date: '2026-03-10', tvaCentimes: 1250, familles: ['carburant'], categorie: 'Carburant / déplacements' },
    ])
    expect(trouvees([piece({ tiers: 'Hôtel Bellevue' })])[0].familles).toEqual(['logement'])
    expect(trouvees([piece({ nom_fichier: 'facture-garage.pdf', categorie_id: null })])).toEqual([
      { id: 'p1', date: '2026-03-10', tvaCentimes: 1250, familles: ['vehicule'], categorie: null },
    ])
    // Une note de frais aussi : seule la vente n'est pas une dépense.
    expect(trouvees([piece({ type_piece: 'note_frais', tiers: 'SNCF' })])).toHaveLength(1)
    expect(trouvees([piece({ type_piece: 'vente', tiers: 'SNCF' })])).toEqual([])
  })

  it('se tait hors du statut redevable : un dossier exonéré ou en franchise ne déduit rien', () => {
    for (const statut of ['exonere', 'franchise', null] as const) {
      expect(trouvees([piece({ categorie_id: 'carb' })], { statut })).toEqual([])
    }
  })

  it('écarte une pièce sans TVA lue ou à TVA nulle, et garde un avoir, signé', () => {
    expect(trouvees([piece({ categorie_id: 'carb', montant_tva: null })])).toEqual([])
    expect(trouvees([piece({ categorie_id: 'carb', montant_tva: 0 })])).toEqual([])
    expect(trouvees([piece({ categorie_id: 'carb', montant_tva: 0.004 })])).toEqual([])
    expect(trouvees([piece({ categorie_id: 'carb', montant_tva: -3.1 })])[0].tvaCentimes).toBe(-310)
  })

  it('ne dit rien d’un exercice validé, ni d’une pièce sans marque', () => {
    expect(trouvees([piece({ categorie_id: 'carb', date_piece: '2025-06-01' })], { frontiere: '2025-12-31' })).toEqual([])
    expect(trouvees([piece({ categorie_id: 'carb', date_piece: null })], { frontiere: '2025-12-31' })).toHaveLength(1)
    expect(trouvees([piece({})])).toEqual([])
  })

  it('réunit les familles de la catégorie et des mots, dans l’ordre de la liste, et trie par date puis identifiant', () => {
    const r = trouvees([
      piece({ id: 'b', date_piece: null, tiers: 'Cadeaux & co' }),
      piece({ id: 'c', date_piece: '2026-05-01', categorie_id: 'carb', tiers: 'Taxi Bleu' }),
      piece({ id: 'a', date_piece: '2026-05-01', tiers: 'Hôtel' }),
    ])
    expect(r.map((p) => p.id)).toEqual(['a', 'c', 'b'])
    expect(r[1].familles).toEqual(['carburant', 'transport'])
  })
})

describe('les mots de la Vue d’ensemble', () => {
  it('le libellé s’accorde, et le détail dit la règle des seules familles trouvées, sans tiers ni nom de fichier', () => {
    expect(accorderLeGroupe(1, LIBELLE_TVA_EXCLUE_DU_DROIT_A_DEDUCTION)).toMatch(/^1 pièce dont /)
    expect(accorderLeGroupe(3, LIBELLE_TVA_EXCLUE_DU_DROIT_A_DEDUCTION)).toMatch(/^3 pièces dont /)
    expect(detailDesPiecesAExclusionProbable([])).toBeUndefined()
    const d = detailDesPiecesAExclusionProbable(trouvees([piece({ categorie_id: 'carb', tiers: 'Station Dupont', nom_fichier: 'x.pdf' })]))!
    expect(d).toContain('80 %')
    expect(d).toContain('art. 298, 4')
    expect(d).toContain('BOI-TVA-DED-30-30-40')
    expect(d).not.toContain('BOI-TVA-DED-30-30-50')
    expect(d).not.toContain('Dupont')
    expect(d).not.toContain('x.pdf')
    expect(d).toContain('la pièce du 10/03/2026 (TVA de 12,50')
    expect(d).toContain('catégorie « Carburant / déplacements », carburant)')
  })

  it('cite chaque famille trouvée et compte le reste', () => {
    const pieces = Array.from({ length: PIECES_A_EXCLUSION_NOMMEES + 2 }, (_, i) => piece({ id: `p${i}`, tiers: ['Hôtel', 'Cadeaux', 'Taxi', 'Garage'][i % 4] }))
    const d = detailDesPiecesAExclusionProbable(trouvees(pieces))!
    expect(d).toContain('BOI-TVA-DED-30-30-10')
    expect(d).toContain('BOI-TVA-DED-30-30-50')
    expect(d).toContain('BOI-TVA-DED-30-30-30')
    expect(d).toContain('BOI-TVA-DED-30-30-20')
    expect(d).toContain('et 2 de plus')
  })
})
