import { describe, expect, it } from 'vitest'
import {
  detailDesNotesRapprochees, ecritureRedateeSansPaiement, estNoteDeLExploitant, horsDesNotesDeLExploitant, JOURS_DU_REMBOURSEMENT_APRES_LA_NOTE,
  JOURS_DU_REMBOURSEMENT_AVANT_LA_NOTE, notesDeFraisRapprochees, notesRembourseesPeutEtre, refusNoteDeFraisAuReleve,
} from './noteDeFraisEnTresorerie'
import { JOURS_TOLERANCE, piecesDuMemeMontant } from './appariementBanque'
import { SANS_FACTURE_SOURCE } from '../test/ventesFacturees'
import type { PaiementDePiece } from './rattachement'
import type { LigneBancaire, Piece } from './types'

// Données FICTIVES.
const piece = (o: Partial<Piece> = {}): Piece => ({
  id: 'n1', dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: 'd1/n1.pdf', nom_fichier: 'n1.pdf', storage_hash: null,
  date_piece: '2025-12-20', tiers: null, montant_ht: null, montant_tva: null, montant_ttc: 84.5, devise: 'EUR', montant_devise: null,
  taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'note_frais', statut: 'validee',
  confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null,
  identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
  created_at: '2025-12-20T09:00:00Z', updated_at: '2025-12-20T09:00:00Z', ...o,
})

const ligne = (o: Partial<LigneBancaire> = {}): LigneBancaire => ({
  id: 'm1', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2025-12-23', libelle: 'VIREMENT FICTIF', montant: -84.5, statut: 'non_rapprochee', piece_id: null,
  cotisation_id: null, categorie_id: null, taux_tva: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null,
  emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null,
  prelevement_personnel: false, source_fichier: 'releve.csv', libelle_brut: 'VIREMENT FICTIF', id_externe: null,
  created_at: '2025-12-24T10:00:00Z', encaissements_de_factures: false, ...o,
})

const AUCUNE = new Set<string>()

describe('la note de frais de l’exploitant en trésorerie (conception 58, § 2.1)', () => {
  it('n’est une note de l’exploitant qu’en trésorerie, et sort des justificatifs du relevé', () => {
    const achat = piece({ id: 'a1', type_piece: 'achat' })
    expect(estNoteDeLExploitant(piece(), 'tresorerie')).toBe(true)
    expect(estNoteDeLExploitant(piece(), 'engagement')).toBe(false)
    expect(horsDesNotesDeLExploitant([piece(), achat], 'tresorerie')).toEqual([achat])
    expect(horsDesNotesDeLExploitant([piece(), achat], 'engagement')).toHaveLength(2)
    expect(refusNoteDeFraisAuReleve(piece(), 'tresorerie')).toContain('mouvement personnel')
    expect(refusNoteDeFraisAuReleve(piece(), 'engagement')).toBeNull()
    expect(refusNoteDeFraisAuReleve(achat, 'tresorerie')).toBeNull()
    expect(refusNoteDeFraisAuReleve(undefined, 'tresorerie')).toBeNull()
  })

  it('un débit du même montant la rembourse peut-être ; ni un crédit, ni en engagement, ni une note déjà rapprochée', () => {
    expect(notesRembourseesPeutEtre(ligne(), [piece()], AUCUNE, SANS_FACTURE_SOURCE, 'tresorerie').map((p) => p.id)).toEqual(['n1'])
    // Le remboursement d'une note de décembre, une semaine plus tard.
    expect(notesRembourseesPeutEtre(ligne({ date: '2025-12-27' }), [piece()], AUCUNE, SANS_FACTURE_SOURCE, 'tresorerie')).toHaveLength(1)
    expect(notesRembourseesPeutEtre(ligne({ montant: 84.5 }), [piece()], AUCUNE, SANS_FACTURE_SOURCE, 'tresorerie')).toEqual([])
    expect(notesRembourseesPeutEtre(ligne(), [piece()], AUCUNE, SANS_FACTURE_SOURCE, 'engagement')).toEqual([])
    expect(notesRembourseesPeutEtre(ligne(), [piece()], new Set(['n1']), SANS_FACTURE_SOURCE, 'tresorerie')).toEqual([])
    expect(notesRembourseesPeutEtre(ligne(), [piece({ type_piece: 'achat' })], AUCUNE, SANS_FACTURE_SOURCE, 'tresorerie')).toEqual([])
    expect(notesRembourseesPeutEtre(ligne({ montant: -90 }), [piece()], AUCUNE, SANS_FACTURE_SOURCE, 'tresorerie')).toEqual([])
  })

  // NDF-Q1 (A) : la fenêtre d'un remboursement possible court sur les quatre-vingt-douze jours qui SUIVENT la note ; avant elle,
  // les sept jours de l'appariement (une note rédigée après le virement). La note est du 20/12/2025.
  it('NDF-Q1 : un débit la rembourse peut-être à huit et à quatre-vingt-douze jours, plus à quatre-vingt-treize', () => {
    const rembourse = (date: string) => notesRembourseesPeutEtre(ligne({ date }), [piece()], AUCUNE, SANS_FACTURE_SOURCE, 'tresorerie').length
    expect(JOURS_DU_REMBOURSEMENT_APRES_LA_NOTE).toBe(92)
    expect(rembourse('2025-12-28')).toBe(1) // huit jours : hors de l'appariement d'hier
    expect(rembourse('2026-01-25')).toBe(1) // le mois suivant
    expect(rembourse('2026-03-22')).toBe(1) // quatre-vingt-douze jours
    expect(rembourse('2026-03-23')).toBe(0) // quatre-vingt-treize
    // Avant la note : sept jours, comme hier, jamais plus.
    expect(JOURS_DU_REMBOURSEMENT_AVANT_LA_NOTE).toBe(JOURS_TOLERANCE)
    expect(rembourse('2025-12-13')).toBe(1)
    expect(rembourse('2025-12-12')).toBe(0)
  })

  it('NDF-Q1 : l’appariement des pièces garde ses sept jours — un achat à huit jours n’est le justificatif possible de rien', () => {
    const achat = piece({ id: 'a1', type_piece: 'achat' })
    expect(JOURS_TOLERANCE).toBe(7)
    expect(piecesDuMemeMontant(ligne({ date: '2025-12-27' }), [achat], AUCUNE, SANS_FACTURE_SOURCE)).toHaveLength(1)
    expect(piecesDuMemeMontant(ligne({ date: '2025-12-28' }), [achat], AUCUNE, SANS_FACTURE_SOURCE)).toEqual([])
    // Et l'achat n'est pas une note : la fenêtre longue ne le voit jamais.
    expect(notesRembourseesPeutEtre(ligne({ date: '2026-01-25' }), [achat], AUCUNE, SANS_FACTURE_SOURCE, 'tresorerie')).toEqual([])
  })

  it('NDF-Q1 : deux notes du même montant sont toutes deux nommées, la plus proche du débit d’abord', () => {
    const ancienne = piece({ id: 'n-oct', date_piece: '2025-10-15' })
    const recente = piece({ id: 'n-dec', date_piece: '2025-12-20' })
    const ids = (date: string, entrees: Piece[] = [ancienne, recente], deja: ReadonlySet<string> = AUCUNE) =>
      notesRembourseesPeutEtre(ligne({ date }), entrees, deja, SANS_FACTURE_SOURCE, 'tresorerie').map((p) => p.id)
    expect(ids('2026-01-10')).toEqual(['n-dec', 'n-oct'])
    // Dans l'autre ordre des entrées, le même rendu.
    expect(ids('2026-01-10', [recente, ancienne])).toEqual(['n-dec', 'n-oct'])
    // L'ancienne sort de la fenêtre le 16/01/2026 (quatre-vingt-treize jours) : la récente reste.
    expect(ids('2026-01-16')).toEqual(['n-dec'])
    // Rapprochée (un ancien rapprochement, L1), une note ne retient plus rien ; l'autre, si.
    expect(ids('2026-01-10', [ancienne, recente], new Set(['n-dec']))).toEqual(['n-oct'])
  })

  // Une note remboursée par un mouvement personnel : ce virement ne cite aucune pièce, rien ne dit laquelle il a remboursée. Un
  // second débit du même montant, dans la fenêtre, est retenu à son tour — le côté sûr : un clic, jamais la dépense comptée
  // deux fois.
  it('NDF-Q1 : une note déjà remboursée retient encore un second débit du même montant dans sa fenêtre (le côté sûr)', () => {
    const remboursement = ligne({ id: 'm1', date: '2025-12-23', prelevement_personnel: true, statut: 'rapprochee' })
    const second = ligne({ id: 'm2', date: '2026-02-10' })
    expect(notesRembourseesPeutEtre(remboursement, [piece()], AUCUNE, SANS_FACTURE_SOURCE, 'tresorerie')).toHaveLength(1)
    expect(notesRembourseesPeutEtre(second, [piece()], AUCUNE, SANS_FACTURE_SOURCE, 'tresorerie').map((p) => p.id)).toEqual(['n1'])
  })

  it('l’ancien rapprochement se dit, en trésorerie, sur un exercice ouvert, par le relevé seulement', () => {
    const parReleve: PaiementDePiece = { id: 'm1', date: '2026-01-05', montant: -84.5, origine: 'rapprochement' }
    const parCaisse: PaiementDePiece = { operation_caisse_id: 'o1', date: '2026-01-05', montant: -84.5, origine: 'caisse' }
    const note = piece()
    const r = notesDeFraisRapprochees([note, piece({ id: 'a1', type_piece: 'achat' })],
      new Map([['n1', [parReleve]], ['a1', [parReleve]]]), 'tresorerie', [])
    expect(r).toEqual([{ piece: note, datesDesMouvements: ['2026-01-05'] }])
    expect(detailDesNotesRapprochees(r)).toContain('la note du 20/12/2025')
    expect(detailDesNotesRapprochees(r)).toContain('payée par le mouvement du 05/01/2026')
    expect(notesDeFraisRapprochees([note], new Map([['n1', [parReleve]]]), 'engagement', [])).toEqual([])
    expect(notesDeFraisRapprochees([note], new Map([['n1', [parReleve]]]), 'tresorerie', [2026])).toEqual([])
    expect(notesDeFraisRapprochees([note], new Map([['n1', [parCaisse]]]), 'tresorerie', [])).toEqual([])
    expect(notesDeFraisRapprochees([note], new Map(), 'tresorerie', [])).toEqual([])
    expect(detailDesNotesRapprochees([])).toBeUndefined()
  })
})

// GEN-Q3 (A), relu le 24/12/2026 : la ligne à l'exploitant ne fait pas une note de frais — la part personnelle d'un achat y est aussi.
describe('l’écriture d’une pièce que plus aucun paiement ne règle (GEN-Q3)', () => {
  it('redatée pour la note de frais de l’exploitant qui garde une ligne à son compte, ou dont le compte n’est pas rendu', () => {
    expect(ecritureRedateeSansPaiement(piece(), 'tresorerie', 1)).toBe(true)
    expect(ecritureRedateeSansPaiement(piece(), 'tresorerie', null)).toBe(true)
    expect(ecritureRedateeSansPaiement(piece(), 'tresorerie', 0)).toBe(false)
  })

  it('retirée pour un achat, même avec une ligne à l’exploitant (sa part personnelle), et pour toute autre pièce', () => {
    for (const type_piece of ['achat', 'vente', 'autre'] as const) {
      expect(ecritureRedateeSansPaiement(piece({ type_piece }), 'tresorerie', 1)).toBe(false)
      expect(ecritureRedateeSansPaiement(piece({ type_piece }), 'tresorerie', null)).toBe(false)
    }
  })

  it('jamais en engagement, où l’appelant ne retire ni ne redate rien', () => {
    expect(ecritureRedateeSansPaiement(piece(), 'engagement', 1)).toBe(false)
  })
})
