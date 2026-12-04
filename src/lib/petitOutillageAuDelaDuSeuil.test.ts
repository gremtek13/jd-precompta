import { describe, expect, it } from 'vitest'
import { accorderLeGroupe } from './pluriel'
import {
  ACHATS_NOMMES, depasseLeSeuil, detailDuPetitOutillageAuDelaDuSeuil, horsTaxeEnCentimes, LIBELLE_PETIT_OUTILLAGE_AU_DELA_DU_SEUIL,
  petitOutillageAuDelaDuSeuil, type PieceDuPetitOutillage,
} from './petitOutillageAuDelaDuSeuil'
import type { Categorie } from './types'

// Un achat rangé en petit outillage au-delà de 500 € HT (BNC-064, BOI-BNC-BASE-40-60-30, § 150) : le module nomme, il ne calcule rien
// de la 2035.

function piece(o: Partial<PieceDuPetitOutillage>): PieceDuPetitOutillage {
  return { id: 'p', date_piece: '2026-03-10', type_piece: 'achat', categorie_id: 'po', montant_ht: 1200, montant_tva: 240, montant_ttc: 1440, ...o }
}

type CategorieLue = Pick<Categorie, 'id' | 'libelle' | 'poste_2035'>
const PETIT_OUTILLAGE: CategorieLue = { id: 'po', libelle: 'Petit matériel', poste_2035: 'Petit outillage' }
const ACHATS: CategorieLue = { id: 'ach', libelle: 'Achats fournisseurs', poste_2035: 'Achats' }

function trouves(pieces: PieceDuPetitOutillage[], o: { categories?: CategorieLue[]; frontiere?: string | null } = {}) {
  return petitOutillageAuDelaDuSeuil({ pieces, categories: o.categories ?? [PETIT_OUTILLAGE, ACHATS], frontiere: o.frontiere ?? null })
}

describe('horsTaxeEnCentimes', () => {
  it('lit le hors taxe, sinon le TTC moins la TVA, sinon rien', () => {
    expect(horsTaxeEnCentimes({ montant_ht: 500.01, montant_tva: null, montant_ttc: null })).toBe(50001)
    expect(horsTaxeEnCentimes({ montant_ht: null, montant_tva: 100.2, montant_ttc: 601.2 })).toBe(50100)
    expect(horsTaxeEnCentimes({ montant_ht: null, montant_tva: null, montant_ttc: 601.2 })).toBeNull()
  })
})

describe('depasseLeSeuil', () => {
  it('500 € tout rond ne dépasse pas : « ne dépasse pas 500 € » reste une charge', () => {
    expect(depasseLeSeuil({ montant_ht: 500, montant_tva: 100, montant_ttc: 600 })).toBe(false)
    expect(depasseLeSeuil({ montant_ht: 500.01, montant_tva: 100, montant_ttc: 600.01 })).toBe(true)
  })

  it('juge le hors taxe, jamais le TTC, quand il se sait : 550 € TTC d’un praticien exonéré (458,33 € HT) se déduit', () => {
    expect(depasseLeSeuil({ montant_ht: 458.33, montant_tva: 91.67, montant_ttc: 550 })).toBe(false)
  })

  it('sans hors taxe, seul un TTC au-delà de 600 € prouve le dépassement (aucun taux ne passe 20 %)', () => {
    expect(depasseLeSeuil({ montant_ht: null, montant_tva: null, montant_ttc: 600 })).toBe(false)
    expect(depasseLeSeuil({ montant_ht: null, montant_tva: null, montant_ttc: 600.01 })).toBe(true)
    expect(depasseLeSeuil({ montant_ht: null, montant_tva: null, montant_ttc: null })).toBe(false)
  })
})

describe('petitOutillageAuDelaDuSeuil', () => {
  it('nomme un achat au-delà du seuil sous le poste « Petit outillage », la casse et les accents du poste ignorés', () => {
    const r = trouves([piece({})], { categories: [{ ...PETIT_OUTILLAGE, poste_2035: '  PETIT OUTILLAGE ' }] })
    expect(r).toEqual([{ id: 'p', date: '2026-03-10', horsTaxe: 1200, ttc: 1440, categorie: 'Petit matériel' }])
  })

  it('se tait sur un autre poste, une pièce sans catégorie, une catégorie non lue ou sans poste', () => {
    expect(trouves([piece({ categorie_id: 'ach' })])).toEqual([])
    expect(trouves([piece({ categorie_id: null })])).toEqual([])
    expect(trouves([piece({ categorie_id: 'inconnue' })])).toEqual([])
    expect(trouves([piece({})], { categories: [{ ...PETIT_OUTILLAGE, poste_2035: null }] })).toEqual([])
  })

  it('ne nomme qu’un achat : ni une vente, ni une note de frais, ni un document « autre »', () => {
    expect(trouves([piece({ type_piece: 'vente' }), piece({ id: 'n', type_piece: 'note_frais' }), piece({ id: 'a', type_piece: 'autre' })])).toEqual([])
  })

  it('se tait sous le seuil et sur un avoir', () => {
    expect(trouves([piece({ montant_ht: 499.99, montant_tva: 100, montant_ttc: 599.99 })])).toEqual([])
    expect(trouves([piece({ montant_ht: -1200, montant_tva: -240, montant_ttc: -1440 })])).toEqual([])
  })

  it('rien d’un exercice validé ; une pièce sans date se juge', () => {
    expect(trouves([piece({ date_piece: '2025-12-31' })], { frontiere: '2025-12-31' })).toEqual([])
    expect(trouves([piece({ date_piece: '2026-01-01' })], { frontiere: '2025-12-31' }).map((a) => a.id)).toEqual(['p'])
    expect(trouves([piece({ date_piece: null })], { frontiere: '2025-12-31' }).map((a) => a.id)).toEqual(['p'])
  })

  it('un hors taxe inconnu prouvé par le TTC se rend nul, jamais deviné', () => {
    expect(trouves([piece({ montant_ht: null, montant_tva: null, montant_ttc: 900 })])[0]).toMatchObject({ horsTaxe: null, ttc: 900 })
  })

  it('trie par date, sans date en fin, puis par identifiant', () => {
    const r = trouves([
      piece({ id: 'c', date_piece: null }), piece({ id: 'b', date_piece: '2026-05-01' }), piece({ id: 'a', date_piece: '2026-05-01' }),
      piece({ id: 'd', date_piece: '2026-02-01' }),
    ])
    expect(r.map((a) => a.id)).toEqual(['d', 'a', 'b', 'c'])
  })
})

describe('les mots de la Vue d’ensemble', () => {
  it('le libellé s’accorde avec son nombre', () => {
    expect(accorderLeGroupe(1, LIBELLE_PETIT_OUTILLAGE_AU_DELA_DU_SEUIL)).toMatch(/^1 achat rangé en petit outillage/)
    expect(accorderLeGroupe(2, LIBELLE_PETIT_OUTILLAGE_AU_DELA_DU_SEUIL)).toMatch(/^2 achats rangés en petit outillage/)
  })

  it('le détail cite la règle et nomme les premiers achats, sans tiers ni nom de fichier', () => {
    expect(detailDuPetitOutillageAuDelaDuSeuil([])).toBeUndefined()
    const achats = trouves([
      piece({}), piece({ id: 'q', date_piece: null, montant_ht: null, montant_tva: null, montant_ttc: 900 }),
    ])
    const d = detailDuPetitOutillageAuDelaDuSeuil(achats) ?? ''
    expect(d).toContain('BOI-BNC-BASE-40-60-30')
    expect(d).toContain('la pièce du 10/03/2026')
    expect(d).toContain('HT, catégorie « Petit matériel »')
    expect(d).toContain('la pièce sans date')
    expect(d).toContain('TTC, hors taxe non lu')
    expect(d).not.toContain('et 0 de plus')
  })

  it(`le détail n’en nomme que ${ACHATS_NOMMES} et compte le reste`, () => {
    const achats = trouves(Array.from({ length: ACHATS_NOMMES + 2 }, (_, i) => piece({ id: `p${i}` })))
    expect(detailDuPetitOutillageAuDelaDuSeuil(achats)).toMatch(/ ; et 2 de plus\.$/)
  })
})
