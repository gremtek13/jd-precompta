import { describe, expect, it } from 'vitest'
import { accorderLeGroupe } from './pluriel'
import {
  ACHATS_A_AUTOLIQUIDER_NOMMES, achatsAAutoliquider, detailDesAchatsAAutoliquider, LIBELLE_AUTOLIQUIDATION_HORS_DE_FRANCE,
  libelleDesFichesPartielles, tvaAuTauxNormalEnCentimes,
  type FicheDeLAutoliquidation, type FichesDeLAutoliquidation, type PieceDeLAutoliquidation,
} from './autoliquidationHorsDeFrance'
import type { StatutTva } from './types'

// TVACMP-Q2 (B) : un service acheté hors de France par un dossier exonéré ou en franchise, nommé avec sa TVA au taux normal quand
// elle se chiffre ; rien n'est écrit, la CA3 n'est pas touchée.

function fiche(o: Partial<FicheDeLAutoliquidation>): FicheDeLAutoliquidation {
  return {
    id: 'f1', piece_id: 'p1', remplace_id: null, retire_le: null, type_document: '380', pays: 'IE', nature: 'services',
    autoliquidation: true, ...o,
  }
}
function piece(o: Partial<PieceDeLAutoliquidation>): PieceDeLAutoliquidation {
  return { id: 'p1', date_piece: '2026-03-10', montant_ttc: 119.99, ...o }
}
const lues = (fiches: FicheDeLAutoliquidation[]): FichesDeLAutoliquidation => ({ etat: 'lues', fiches })

function trouves(
  fiches: FicheDeLAutoliquidation[], pieces: PieceDeLAutoliquidation[],
  o: { statut?: StatutTva | null; frontiere?: string | null } = {},
) {
  return achatsAAutoliquider({ statut: o.statut === undefined ? 'exonere' : o.statut, fiches: lues(fiches), pieces, frontiere: o.frontiere ?? null })
}

describe('tvaAuTauxNormalEnCentimes', () => {
  it('20 % en centimes entiers, arrondis au centime le plus proche', () => {
    expect(tvaAuTauxNormalEnCentimes(100)).toBe(2000)
    expect(tvaAuTauxNormalEnCentimes(119.99)).toBe(2400) // 2 399,8 centimes
    expect(tvaAuTauxNormalEnCentimes(0.02)).toBe(0) // 0,4 centime
    expect(tvaAuTauxNormalEnCentimes(0.03)).toBe(1) // 0,6 centime
    // Le flottant d'un montant lu ne déplace pas l'arrondi : 0,1 + 0,2 vaut 30 centimes.
    expect(tvaAuTauxNormalEnCentimes(0.1 + 0.2)).toBe(6)
  })
})

describe('achatsAAutoliquider', () => {
  it('nomme un service autoliquidé d’un dossier exonéré ou en franchise, avec sa TVA au taux normal', () => {
    for (const statut of ['exonere', 'franchise'] as const) {
      expect(trouves([fiche({})], [piece({})], { statut })).toEqual([
        { pieceId: 'p1', date: '2026-03-10', pays: 'IE', tvaCentimes: 2400, sansMontant: null },
      ])
    }
  })

  it('se tait pour un redevable et un statut à préciser', () => {
    expect(trouves([fiche({})], [piece({})], { statut: 'redevable' })).toEqual([])
    expect(trouves([fiche({})], [piece({})], { statut: null })).toEqual([])
  })

  it('se tait sur des fiches absentes ou lues en partie : jamais « rien » d’une lecture qu’il n’a pas', () => {
    expect(achatsAAutoliquider({ statut: 'exonere', fiches: null, pieces: [piece({})], frontiere: null })).toEqual([])
    expect(achatsAAutoliquider({
      statut: 'exonere', fiches: { etat: 'partielles', motif: '1 ligne lue sur 2' }, pieces: [piece({})], frontiere: null,
    })).toEqual([])
  })

  it('ne lit que la fiche courante, non retirée', () => {
    // f1 remplacée par f2 : seule f2 compte, et elle dit des biens.
    expect(trouves([fiche({}), fiche({ id: 'f2', remplace_id: 'f1', nature: 'biens' })], [piece({})])).toEqual([])
    // La courante est retirée : la pièce n'est plus un achat hors de France.
    expect(trouves([fiche({ retire_le: '2026-04-01T10:00:00Z' })], [piece({})])).toEqual([])
    // La remplaçante dit un service : nommé une fois.
    expect(trouves([fiche({ nature: 'biens' }), fiche({ id: 'f2', remplace_id: 'f1' })], [piece({})])).toHaveLength(1)
  })

  it('écarte des biens, et un achat que le cabinet dit ne pas autoliquider', () => {
    expect(trouves([fiche({ nature: 'biens' })], [piece({})])).toEqual([])
    expect(trouves([fiche({ autoliquidation: false })], [piece({})])).toEqual([])
  })

  it('nomme sans chiffrer un achat mixte, un avoir, un montant en euros non lu', () => {
    const sans = (f: Partial<FicheDeLAutoliquidation>, p: Partial<PieceDeLAutoliquidation> = {}) =>
      trouves([fiche(f)], [piece(p)]).map((a) => [a.tvaCentimes, a.sansMontant])
    expect(sans({ nature: 'mixte' })).toEqual([[null, 'mixte']])
    expect(sans({ type_document: '381' }, { montant_ttc: -50 })).toEqual([[null, 'avoir']])
    expect(sans({}, { montant_ttc: null })).toEqual([[null, 'montant_non_lu']])
    expect(sans({}, { montant_ttc: Number.NaN })).toEqual([[null, 'montant_non_lu']])
  })

  it('ne dit rien d’une pièce d’un exercice validé, ni d’une pièce que la lecture n’a pas rendue', () => {
    expect(trouves([fiche({})], [piece({ date_piece: '2025-12-31' })], { frontiere: '2025-12-31' })).toEqual([])
    expect(trouves([fiche({})], [piece({ date_piece: '2026-01-01' })], { frontiere: '2025-12-31' })).toHaveLength(1)
    expect(trouves([fiche({ piece_id: 'absente' })], [piece({})])).toEqual([])
  })

  it('trie par date, sans date en fin, puis par pièce', () => {
    const r = trouves(
      [fiche({ id: 'a', piece_id: 'p3' }), fiche({ id: 'b', piece_id: 'p2' }), fiche({ id: 'c', piece_id: 'p1' })],
      [piece({ id: 'p1', date_piece: null }), piece({ id: 'p2', date_piece: '2026-05-01' }), piece({ id: 'p3', date_piece: '2026-02-01' })],
    )
    expect(r.map((a) => a.pieceId)).toEqual(['p3', 'p2', 'p1'])
  })
})

describe('les mots de la Vue d’ensemble', () => {
  it('le libellé s’accorde, et le détail cite ses sources, le taux supposé, sans fournisseur', () => {
    expect(accorderLeGroupe(1, LIBELLE_AUTOLIQUIDATION_HORS_DE_FRANCE)).toMatch(/^1 achat de services /)
    expect(accorderLeGroupe(2, LIBELLE_AUTOLIQUIDATION_HORS_DE_FRANCE)).toMatch(/^2 achats de services /)
    expect(detailDesAchatsAAutoliquider([])).toBeUndefined()
    const d = detailDesAchatsAAutoliquider(trouves([fiche({})], [piece({})]))!
    expect(d).toContain('art. 283, 2')
    expect(d).toContain('BOI-TVA-DECLA-20-10-20')
    expect(d).toContain('taux normal de 20 %')
    expect(d).toContain('autre taux')
    expect(d).toContain('la pièce du 10/03/2026 (pays IE, TVA de 24,00')
    // Un seul chiffré : pas de total.
    expect(d).not.toContain('achats chiffrés')
  })

  it('totalise les achats chiffrés, dit pourquoi un autre ne l’est pas, et compte le reste', () => {
    const fiches = Array.from({ length: ACHATS_A_AUTOLIQUIDER_NOMMES + 1 }, (_, i) => fiche({ id: `f${i}`, piece_id: `p${i}` }))
    fiches.push(fiche({ id: 'fm', piece_id: 'pm', nature: 'mixte' }))
    const pieces = Array.from({ length: ACHATS_A_AUTOLIQUIDER_NOMMES + 1 }, (_, i) => piece({ id: `p${i}`, montant_ttc: 100 }))
    pieces.push(piece({ id: 'pm', date_piece: '2026-01-02' }))
    const d = detailDesAchatsAAutoliquider(trouves(fiches, pieces))!
    expect(d).toContain('TVA non chiffrée : biens et services')
    expect(d).toContain('et 2 de plus')
    expect(d).toMatch(/les 6 achats chiffrés portent 120,00\s€ de TVA/)
  })

  it('le libellé d’une lecture partielle dit son motif', () => {
    expect(libelleDesFichesPartielles('1 ligne lue sur 2')).toContain('(1 ligne lue sur 2)')
  })
})

describe('Filet du 01/01/2027 — l’autoliquidation d’une facture à zéro ou négative', () => {
  it('nomme sans chiffrer une facture (380) dont la pièce vaut zéro ou un montant négatif (filet-hors-france#4)', () => {
    // Chiffrée, -50 € donnerait « TVA de -10,00 € » et 0 € une TVA de 0,00 € comptée parmi les achats chiffrés.
    for (const montant_ttc of [-50, 0]) {
      expect(trouves([fiche({})], [piece({ montant_ttc })])).toEqual([
        { pieceId: 'p1', date: '2026-03-10', pays: 'IE', tvaCentimes: null, sansMontant: 'montant_non_lu' },
      ])
    }
    // Le plus petit montant positif se chiffre : 0,03 € × 20 % = 0,6 centime → 1 centime.
    expect(trouves([fiche({})], [piece({ montant_ttc: 0.03 })])[0]).toMatchObject({ tvaCentimes: 1, sansMontant: null })
  })
})
