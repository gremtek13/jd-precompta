import { describe, expect, it } from 'vitest'
import { confirmationDeLaSelection, MOTIF_SANS_CATEGORIE, RAISON_SANS_MONTANT, selectionDeLaValidation, type ExceptionsDeLaCategorie } from './validationDeLaSelection'
import { piecesValideesSansCategorie } from './controles'
import type { JugeDeLaValidation } from './lotsDeLaJumelleInversee'
import type { Piece } from './types'

// « VALIDER LA SÉLECTION » DIT TOUT CE QUI PART, ET TOUT CE QUI NE PART PAS (relecture du 04/11/2026, D7). Le module seul ; le
// câblage de l'écran est gardé par PiecesTab.relecture.test.tsx et PiecesTab.validationEnLot.test.tsx. Données FICTIVES.

const piece = (o: Partial<Piece> & Pick<Piece, 'id'>): Piece => ({
  dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: `d1/${o.id}.pdf`, nom_fichier: `${o.id}.pdf`, storage_hash: null,
  date_piece: '2025-06-02', tiers: 'ALPHA', montant_ht: null, montant_tva: null, montant_ttc: 42, devise: 'EUR', montant_devise: null,
  taux_change: null, conversion_source: null, categorie_id: 'cat-1', sous_dossier_id: null, type_piece: 'achat', statut: 'a_valider', 
  confiance: 'haute', superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
  identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
  created_at: '2026-11-20T09:00:00Z', updated_at: '2026-11-20T09:00:00Z', ...o,
})
const DORMANTE: JugeDeLaValidation = { etat: 'dormante' }
const SANS_DOUBLON = new Map<string, Piece[]>()
// Tout lu, rien d'excepté.
const LUES: ExceptionsDeLaCategorie = { piecesDesBiens: new Set(), sources: new Set() }

describe('selectionDeLaValidation', () => {
  it('écarte la pièce sans montant avec sa raison ; le reste part, dans l’ordre de la sélection', () => {
    const r = selectionDeLaValidation([piece({ id: 'a' }), piece({ id: 'vide', montant_ttc: null }), piece({ id: 'b' })], DORMANTE, SANS_DOUBLON, LUES)
    expect(r.aValider.map((p) => p.id)).toEqual(['a', 'b'])
    expect(r.ecartees).toEqual([{ piece: expect.objectContaining({ id: 'vide' }), raison: RAISON_SANS_MONTANT }])
    expect(r.aSignaler).toEqual([])
  })

  it('signale ce qui part et mérite un regard : sans date, confiance basse, doublon probable — une pièce validée, jamais', () => {
    const autre = piece({ id: 'photo', nom_fichier: 'IMG_3001.jpg' })
    const r = selectionDeLaValidation([
      piece({ id: 'sans-date', date_piece: null }),
      piece({ id: 'basse', confiance: 'basse', montant_ttc: 4120 }),
      piece({ id: 'double' }),
      piece({ id: 'deja', statut: 'validee', date_piece: null, confiance: 'basse' }),
    ], DORMANTE, new Map([['double', [autre]], ['deja', [autre]]]), LUES)
    // Déjà validée à la lecture : elle ne part pas (relecture du 12/12/2026), elle se compte à part.
    expect(r.aValider.map((p) => p.id)).toEqual(['sans-date', 'basse', 'double'])
    expect(r.dejaValidees.map((p) => p.id)).toEqual(['deja'])
    expect(r.aSignaler.map((s) => [s.piece.id, s.motifs.length])).toEqual([['sans-date', 1], ['basse', 1], ['double', 1]])
    expect(r.aSignaler[1].motifs[0].replace(/\s/g, ' ')).toBe('confiance basse de la lecture (4 120,00 €) : un champ est peut-être faux')
    expect(r.aSignaler[2].motifs[0]).toBe('doublon probable de « IMG_3001.jpg »')
  })

  // RELECTURE DU 12/12/2026 : « Tout sélectionner » sous « Toutes » prend les pièces déjà validées. Elles partaient dans la
  // mise à jour (qui ne vise que les « à valider »), et l'écran disait ensuite « n'ont pas été validées » ; sans montant ou
  // refusée par G3, une pièce déjà validée se disait même « reste à valider ». Elle n'est ni envoyée, ni écartée : comptée à part.
  it('une pièce déjà validée ne part pas et ne s’écarte pas, même sans montant ou devant G3 : elle se compte à part', () => {
    const r = selectionDeLaValidation([
      piece({ id: 'a' }), piece({ id: 'deja-vide', statut: 'validee', montant_ttc: null }),
      piece({ id: 'deja-vente', statut: 'validee', type_piece: 'vente' }), piece({ id: 'vente', type_piece: 'vente' }),
    ], { etat: 'non_lue', motif: null }, SANS_DOUBLON, LUES)
    expect(r.aValider.map((p) => p.id)).toEqual(['a'])
    expect(r.ecartees.map((e) => e.piece.id)).toEqual(['vente'])
    expect(r.dejaValidees.map((p) => p.id)).toEqual(['deja-vide', 'deja-vente'])
  })

  it('la garde G3 écarte après le montant, sous ses mots', () => {
    const r = selectionDeLaValidation([piece({ id: 'vente', type_piece: 'vente' }), piece({ id: 'vide', montant_ttc: null })],
      { etat: 'non_lue', motif: null }, SANS_DOUBLON, LUES)
    expect(r.aValider).toEqual([])
    expect(r.ecartees.map((e) => e.piece.id)).toEqual(['vide', 'vente'])
  })
})

// VALSEL-Q1 (A) : la pièce sans catégorie se NOMME, par la règle même du point « validée sans catégorie » de la Vue
// d'ensemble (`sansCategorieQuiCompte`), exceptions comprises ; rien n'est écarté.
describe('selectionDeLaValidation — la pièce sans catégorie', () => {
  const sansCat = (o: Partial<Piece> & Pick<Piece, 'id'>) => piece({ categorie_id: null, ...o })

  it('la nomme la première de ses raisons, sans l’écarter ; une pièce catégorisée ou déjà validée, jamais', () => {
    const r = selectionDeLaValidation([
      sansCat({ id: 'nue', date_piece: null }), piece({ id: 'rangee' }), sansCat({ id: 'deja', statut: 'validee' }),
    ], DORMANTE, SANS_DOUBLON, LUES)
    expect(r.aValider.map((p) => p.id)).toEqual(['nue', 'rangee'])
    expect(r.dejaValidees.map((p) => p.id)).toEqual(['deja'])
    expect(r.ecartees).toEqual([])
    expect(r.aSignaler.map((s) => s.piece.id)).toEqual(['nue'])
    expect(r.aSignaler[0].motifs[0]).toBe('sans catégorie : elle n’entre ni dans la 2035 ni au FEC')
    expect(r.aSignaler[0].motifs[1]).toMatch(/^sans date/)
  })

  it('se tait sur la facture d’un bien immobilisé et sur l’exemplaire d’une facture source, comme le point', () => {
    const bien = sansCat({ id: 'bien' })
    const exemplaire = sansCat({ id: 'ex', type_piece: 'vente', facture_id: 'f-source' })
    const exceptions = { piecesDesBiens: new Set(['bien']), sources: new Set(['f-source']) }
    const r = selectionDeLaValidation([bien, exemplaire, sansCat({ id: 'autre' })], DORMANTE, SANS_DOUBLON, exceptions)
    expect(r.aSignaler.map((s) => s.piece.id)).toEqual(['autre'])
    // Le même jugement que le point, une fois validées : il ne dit que la troisième.
    const validees = [bien, exemplaire, sansCat({ id: 'autre' })].map((p) => ({ ...p, statut: 'validee' as const }))
    expect(piecesValideesSansCategorie(validees, exceptions.piecesDesBiens, exceptions.sources).map((p) => p.id)).toEqual(['autre'])
  })

  it('les exceptions non lues en entier : la pièce est NOMMÉE, et la phrase dit ce qui n’a pas pu être écarté', () => {
    const biens = selectionDeLaValidation([sansCat({ id: 'x' })], DORMANTE, SANS_DOUBLON, { piecesDesBiens: null, sources: new Set() })
    expect(biens.aSignaler[0].motifs[0]).toBe(`${MOTIF_SANS_CATEGORIE}, sauf si elle justifie un bien du registre, qui n’a pas été lu en entier`)
    const deux = selectionDeLaValidation([sansCat({ id: 'x' })], DORMANTE, SANS_DOUBLON, { piecesDesBiens: null, sources: null })
    expect(deux.aSignaler[0].motifs[0]).toBe(`${MOTIF_SANS_CATEGORIE}, sauf si elle justifie un bien du registre, qui n’a pas été lu en`
      + ' entier, ou si elle est l’exemplaire d’une facture source, les ventes n’ayant pas été lues en entier')
  })
})

describe('confirmationDeLaSelection', () => {
  it('nulle quand rien ne mérite un regard ; sinon, nomme chaque pièce et ses motifs, et dit ce que fait Annuler', () => {
    expect(confirmationDeLaSelection(3, [])).toBeNull()
    const texte = confirmationDeLaSelection(1, [{ piece: piece({ id: 'x' }), motifs: ['sans date', 'doublon probable de « y.pdf »'] }])
    expect(texte).toBe('Valider 1 pièce ?\n\nL’une d’elles mérite un regard avant :\n• x.pdf — sans date ; doublon probable de « y.pdf »'
      + '\n\nOK valide toute la sélection ; Annuler ne valide rien, pour les ouvrir une à une.')
  })

  it('nomme les dix premières, et compte le reste', () => {
    const douze = Array.from({ length: 12 }, (_, i) => ({ piece: piece({ id: `p${i}` }), motifs: ['sans date'] }))
    const texte = confirmationDeLaSelection(12, douze) ?? ''
    expect(texte.match(/^• /gm)).toHaveLength(10)
    expect(texte).toContain('… et 2 autres')
    expect(texte).toContain('12 d’entre elles méritent un regard avant :')
  })
})

describe('Filet du 01/01/2027 — la confiance moyenne et la pièce à 0 € (filet-lots-du-releve#1 et #3)', () => {
  it('une pièce de confiance moyenne, ou sans confiance, part sans être dite « confiance basse » : aucune confirmation', () => {
    // La date déduite plafonne la confiance à « moyenne » (lib/dateDeduite.ts) : le cas sera courant.
    const r = selectionDeLaValidation([piece({ id: 'moy', confiance: 'moyenne' }), piece({ id: 'nulle', confiance: null })], DORMANTE, SANS_DOUBLON, LUES)
    expect(r.aValider.map((p) => p.id)).toEqual(['moy', 'nulle'])
    expect(r.aSignaler).toEqual([])
    expect(confirmationDeLaSelection(2, r.aSignaler)).toBeNull()
  })

  it('une pièce lue à 0 € a un montant : elle part, elle n’est pas écartée « aucun montant lu »', () => {
    const r = selectionDeLaValidation([piece({ id: 'a' }), piece({ id: 'zero', montant_ttc: 0 })], DORMANTE, SANS_DOUBLON, LUES)
    expect(r.aValider.map((p) => p.id)).toEqual(['a', 'zero'])
    expect(r.ecartees).toEqual([])
  })
})
