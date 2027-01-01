import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reglerPieceSurBanque } from './reglementBanque'
import type { LigneBancaire, Piece } from './types'

// Filet du 01/01/2027 (filet-appariement#2) : le règlement d'une pièce en euros retient TOUS les montants lus — HT, TVA et
// TTC —, pas le seul TTC. Corrigée depuis un autre onglet sur son HT ou sa TVA (le TTC inchangé), la pièce n'est pas
// réalignée sur des montants tirés de la lecture d'avant : sinon la correction disparaissait sans un mot, et la TVA
// déductible de la CA3 et le HT de la 2035 d'un redevable étaient faux. Fichier à part de reglementBanque.test.ts (un autre
// lot y travaille) ; le faux client est le même : la mise à jour APPLIQUE ses filtres sur les pièces en base.
const faux = vi.hoisted(() => ({ maj: [] as Record<string, unknown>[], base: new Map<string, Record<string, unknown>>() }))

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table !== 'pieces') throw new Error(`Table non attendue dans ce test : ${table}`)
      return {
        update: (payload: Record<string, unknown>) => {
          faux.maj.push(payload)
          const predicats: ((l: Record<string, unknown>) => boolean)[] = []
          const chaine = {
            eq: (c: string, v: unknown) => { predicats.push((l) => l[c] === v); return chaine },
            is: (c: string, v: null) => { predicats.push((l) => v === null && l[c] == null); return chaine },
            select: () => chaine,
            maybeSingle: () => {
              const visee = [...faux.base.values()].find((l) => predicats.every((p) => p(l)))
              if (visee) Object.assign(visee, payload)
              return Promise.resolve({ data: visee ? { id: visee.id } : null, error: null })
            },
          }
          return chaine
        },
      }
    },
  },
}))

function piece(o: Partial<Piece> = {}): Piece {
  const p: Piece = {
    id: 'p1', dossier_id: 'd1', uploaded_by: null, source: 'upload',
    storage_path: 'd1/f.pdf', nom_fichier: 'f.pdf', storage_hash: null,
    date_piece: '2026-03-10', tiers: 'Fournisseur', montant_ht: 100, montant_tva: 20,
    montant_ttc: 120, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2026-03-10T09:00:00Z', updated_at: '2026-03-10T09:00:00Z', ...o,
  }
  faux.base.set(p.id, { ...p })
  return p
}

function ligne(montant: number): LigneBancaire {
  return {
    id: 'l1', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-03-12', montant,
    libelle: 'PRLV FOURNISSEUR', libelle_brut: null, statut: 'rapprochee',
    piece_id: 'p1', cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
    created_at: '2026-03-12T09:00:00Z',
    encaissements_de_factures: false,
  }
}

beforeEach(() => { faux.maj = []; faux.base.clear(); vi.spyOn(console, 'error').mockImplementation(() => {}) })

describe('Filet du 01/01/2027 — reglerPieceSurBanque : le HT et la TVA lus se retiennent aussi', () => {
  it('témoin : lue telle qu’en base, la pièce de 120 € s’aligne sur le débit de 120,06 €', async () => {
    const rendue = await reglerPieceSurBanque(piece(), [ligne(-120.06)])
    expect(rendue.piece.montant_ttc).toBeCloseTo(120.06, 10)
    expect(faux.base.get('p1')!.montant_ttc).toBeCloseTo(120.06, 10)
  })

  it('HT et TVA corrigés depuis la lecture (110 + 10, le TTC toujours 120) : rien ne s’écrit, la correction reste', async () => {
    const lue = piece()
    faux.base.get('p1')!.montant_ht = 110
    faux.base.get('p1')!.montant_tva = 10
    const rendue = await reglerPieceSurBanque(lue, [ligne(-120.06)])
    expect(rendue.piece.montant_ttc).toBe(120)
    expect(faux.base.get('p1')).toMatchObject({ montant_ht: 110, montant_tva: 10, montant_ttc: 120 })
  })

  it('la seule TVA corrigée (19) : la base garde 19, et le TTC reste 120', async () => {
    const lue = piece()
    faux.base.get('p1')!.montant_tva = 19
    const rendue = await reglerPieceSurBanque(lue, [ligne(-120.06)])
    expect(rendue.piece.montant_ttc).toBe(120)
    expect(faux.base.get('p1')).toMatchObject({ montant_ht: 100, montant_tva: 19, montant_ttc: 120 })
  })

  it('le seul HT corrigé (101) : la base garde 101, et le TTC reste 120', async () => {
    const lue = piece()
    faux.base.get('p1')!.montant_ht = 101
    const rendue = await reglerPieceSurBanque(lue, [ligne(-120.06)])
    expect(rendue.piece.montant_ttc).toBe(120)
    expect(faux.base.get('p1')).toMatchObject({ montant_ht: 101, montant_tva: 20, montant_ttc: 120 })
  })
})
