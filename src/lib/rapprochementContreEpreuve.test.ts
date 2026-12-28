import { beforeAll, describe, expect, it } from 'vitest'
import {
  candidatsPieces, ecartEnJours, echeancesEnFace, JOURS_TOLERANCE, JOURS_TOLERANCE_RAPPROCHEMENT, libelleExploitable, piecesDuMemeMontant,
  piecesEnDeviseEnFace, piecesEnFaceDuReleve, sensCoherent, tiersConfirmeParBanque,
} from './appariementBanque'
import type { AccesDuDossier } from './auteursVentes'
import type { LigneDeFacture, PartLue } from './encaissementsFactures'
import { AUCUNE_PIECE_CITEE, exemplaireDUneSource, type FacturesSources } from './facturesSources'
import {
  AUCUN_CANDIDAT, AUCUN_HORS_DES_LOTS, candidatsDeLaVente, candidatsDuMouvement, horsDesLotsAvecLesCandidats, justificatifDeLaVente,
  rapprochementProposeParLEncaissement, ventesDuReleve, type CandidatsDeLaVente, type EncaissementDuMouvementLu, type FactureDesGestes,
  type LectureDesGestes, type SourcesDesGestes,
} from './mouvementsDesVentes'
import { paiementsDesPieces, piecesPayees } from './rattachement'
import {
  justificatifPossible, PHRASE_DEVISE_SANS_TAUX, PHRASE_DEVISE_SANS_TAUX_SENS_CONTRAIRE, signalDuJustificatifPossible,
  type JustificatifsDuDossier,
} from './reglesAffectation'
import { rejetPossible } from './rejetDuPaiement'
import type { CotisationDeclaree, LigneBancaire, Piece } from './types'
import { entierTire, tirage } from '../test/encaissementsBatterie'

// LA CONTRE-ÉPREUVE DES DEUX ACCÉLÉRATIONS DU RAPPROCHEMENT (relecture adverse du 24/12/2026). Le commit du banc de charge a récrit
// le signal d'un justificatif possible (`signalDuJustificatifPossible` : un index des pièces par montant, les tiers rangés sous
// leurs cinq premières lettres) et fait sauter aux candidats de la vente un mouvement qu'aucun encaissement ne cite
// (`mouvementsCites`) ; chargeEmpreintes.test.ts n'en garde qu'UNE année tirée. Ici, l'implémentation d'avant (d33a63d4~1),
// recopiée en oracle naïf, est confrontée à la neuve sur des milliers de dossiers tirés par `tirage` (graine fixe) qui visent les
// bords de l'index : tiers courts, vides, accentués, à casse mêlée, ponctuation en tête, préfixes de cinq lettres partagés, montants
// au centime et aux deux centimes, opposés, nuls, en devise, pièces payées en partie, avoirs, exemplaires des sources ; encaissements
// détachés, contre-passés, retirés, d'une facture d'avant la bascule, d'un autre dossier. Données FICTIVES.

// ── L'ORACLE : `justificatifPossible` d'avant, à l'octet, ses pièces du même montant comprises (`piecesEnFace` d'avant) ─────────
function aUnCentimePres(a: number, b: number): boolean {
  return Math.abs(Math.round(Math.abs(a) * 100) - Math.round(Math.abs(b) * 100)) <= 1
}
function piecesEnFaceNaif(ligne: LigneBancaire, pieces: readonly Piece[], rapprochees: ReadonlySet<string>, sources: FacturesSources, jours: number): Piece[] {
  return pieces.filter((p) => !rapprochees.has(p.id) && !exemplaireDUneSource(p, sources) && p.date_piece != null
    && p.montant_ttc != null && aUnCentimePres(p.montant_ttc, ligne.montant) && ecartEnJours(p.date_piece, ligne.date) <= jours)
}
function justificatifPossibleNaif(ligne: LigneBancaire, j: JustificatifsDuDossier): string | null {
  const sources = j.facturesSources
  const memeMontant = piecesEnFaceNaif(ligne, j.pieces, j.piecesRapprochees, sources, JOURS_TOLERANCE)
  if (memeMontant.some((p) => sensCoherent(p, ligne))) return 'Une pièce du même montant attend un rapprochement.'
  if (memeMontant.length > 0) {
    return 'Une pièce du même montant, de sens contraire, n’est rapprochée d’aucun mouvement : ce mouvement en est peut-être le remboursement.'
  }
  const { auChangePres, sansTaux } = piecesEnDeviseEnFace(ligne, j.pieces, j.piecesRapprochees, sources)
  if (auChangePres.some((p) => sensCoherent(p, ligne))) return 'Une pièce en devise, d’un montant compatible au change près, attend un rapprochement.'
  if (auChangePres.length > 0) {
    return 'Une pièce en devise, d’un montant compatible au change près, de sens contraire, n’est rapprochée d’aucun mouvement : '
      + 'ce mouvement en est peut-être le remboursement.'
  }
  if (sansTaux.some((p) => sensCoherent({ ...p, montant_ttc: p.montant_devise }, ligne))) return PHRASE_DEVISE_SANS_TAUX
  if (sansTaux.length > 0) return PHRASE_DEVISE_SANS_TAUX_SENS_CONTRAIRE
  if (echeancesEnFace(ligne, j.cotisations, j.cotisationsRapprochees).length > 0) return 'Une échéance de cotisation du même montant attend un rapprochement.'
  // regles-affectation#1 (relecture du 26/12/2026) : une pièce sans date du même montant, sans fenêtre, dans le sens du mouvement.
  if (j.pieces.some((p) => !j.piecesRapprochees.has(p.id) && !exemplaireDUneSource(p, sources) && p.date_piece == null
    && p.montant_ttc != null && aUnCentimePres(p.montant_ttc, ligne.montant) && sensCoherent(p, ligne))) {
    return 'Une pièce sans date du même montant attend un rapprochement.'
  }
  const libelle = libelleExploitable(ligne)
  if (j.pieces.some((p) => !j.piecesRapprochees.has(p.id) && !exemplaireDUneSource(p, sources) && sensCoherent(p, ligne)
    && tiersConfirmeParBanque(p.tiers, libelle))) {
    return 'Un justificatif de ce tiers n’est rapproché d’aucun mouvement.'
  }
  if (j.pieces.some((p) => {
    const reste = j.restesARegler.get(p.id)
    return reste != null && !exemplaireDUneSource(p, sources) && sensCoherent(p, ligne)
      && (tiersConfirmeParBanque(p.tiers, libelle) || Math.round(Math.abs(ligne.montant) * 100) === Math.round(reste * 100))
  })) {
    return 'Une pièce payée en partie attend son solde : ce mouvement le règle peut-être.'
  }
  if (rejetPossible(ligne, j.pieces, j.paiements)) {
    return 'Un paiement du même montant, de l’autre sens, est rapproché d’une pièce : ce mouvement en est peut-être le rejet.'
  }
  return justificatifDeLaVente(j.ventes, ligne)
}

// ── Les tirages ───────────────────────────────────────────────────────────────────────────────────────────────────────────
function hasard(graine: number) {
  const suivant = tirage(graine)
  const entier = (n: number) => entierTire(suivant, n)
  const parmi = <T>(liste: readonly T[]): T => liste[entier(liste.length)]
  return { entier, parmi, piece: (p: number) => suivant() < p }
}

// Des tiers qui visent l'index par les cinq premières lettres : courts, vides, nuls, accents, casse, ponctuation en tête, mots
// non discriminants, préfixe de terminal carte, deux noms qui partagent « marti » ou « trans » mais diffèrent ensuite, un mot
// contenu dans un autre à une autre position (« medical » dans « transmedical »), une troncature de banque.
const TIERS = [
  null, '', '   ', 'Abc', 'abcd', 'ABCDE', 'abcdef', 'Martin', 'MARTINEZ Sarl', 'martinet', 'Martine Durand', 'Cabinet Martin', 'SARL',
  ' -- Transmedical', 'Transmédical', 'TRANSMEDICALE', 'transm', 'Transports Rapides', 'Medical', 'medical service',
  'Éléonore Dupont', 'eleonore', 'ÉLÉO', 'Œuvre Müller', 'MULLER', 'muller-œuvre', 'Straße Weiß', 'strasse', 'İstanbul Voyages', 'ISTANBUL',
  'Swisslife Prévoyance', 'SWISSLIFE PREVOYAN', 'cb30convergence', 'Convergence', 'CONVERGENCES', "O'Brien-Smithson", 'brien smith',
  '12345 Labo', '123456', '  …Horizon', 'horiz', 'HORIZONTAL', 'a.b.c.d.e.f', 'Ab cdefgh', 'MACSF assurances', 'macsf-assu',
]
const MOTS_DU_LIBELLE = [
  'PRLV SEPA', 'VIR', 'VIR SEPA RECU /DE', 'CB30', 'CB59', 'CARTE', 'ECH/150325', 'MARTIN', 'MARTINE', 'martinez', 'TRANSMEDICAL',
  'transmed', 'TRANSPORTS', 'MEDICAL', 'SERVICE', 'ELEONORE', 'éléonore', 'MULLER', 'Müller', 'OEUVRE', 'STRASSE', 'ISTANBUL',
  'SWISSLIFE', 'PREVOYAN', 'CONVERGENCE', 'convergences', 'OBRIEN', 'BRIEN-SMITH', '123456', '12345', 'HORIZON', 'horizo', 'ABCDE',
  'abcdefgh', 'MACSF-ASSU-', 'DUPONT', 'X', '--', '…', 'Mouvement', 'bancaire',
]
const MONTANTS = [0, 0.01, 0.02, 5, 10, 38.4, 99.99, 100, 100.01, 250, 0.1 + 0.2, 1234.56, 412, 600, 19.72, 20.68]
const ECARTS_DE_MONTANT = [0, 0, 0, 0.01, -0.01, 0.02, -0.02, 0.005, 0.015, -0.015, 0.03, 4.99, 5]
const JOUR = '2026-03-15'
function jourDecale(n: number): string {
  const d = new Date(Date.UTC(2026, 2, 15 + n))
  return d.toISOString().slice(0, 10)
}

function libelleTire(h: ReturnType<typeof hasard>): string {
  const mots: string[] = []
  const n = h.entier(4)
  for (let i = 0; i < n; i++) mots.push(h.parmi(MOTS_DU_LIBELLE))
  // Un terminal carte collé au nom du commerçant, ou un tiers recopié tel quel.
  if (h.piece(0.2)) mots.push(`CB${h.entier(99)}${h.parmi(MOTS_DU_LIBELLE)}`)
  if (h.piece(0.3)) mots.push(String(h.parmi(TIERS) ?? ''))
  return mots.join(h.parmi([' ', ' ', '/', '-', '  ', '*']))
}

const PIECE: Piece = {
  id: 'p', dossier_id: 'd', uploaded_by: null, source: 'upload', storage_path: 'd/p.pdf', nom_fichier: 'facture.pdf', storage_hash: null,
  date_piece: JOUR, tiers: null, montant_ht: null, montant_tva: null, montant_ttc: null, devise: 'EUR', montant_devise: null, taux_change: null,
  conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat', statut: 'validee', confiance: null,
  superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, identite_numero: null, identite_siren_vendeur: null,
  identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false, created_at: '2026-03-01T09:00:00Z',
  updated_at: '2026-03-01T09:00:00Z',
}
const LIGNE: LigneBancaire = {
  id: 'l', dossier_id: 'd', compte_bancaire_id: 'cb', date: JOUR, libelle: '', montant: 0, statut: 'non_rapprochee', piece_id: null,
  cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, emprunt_id: null, emprunt_echeance: null,
  emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null,
  id_externe: null, source_fichier: 'releve.csv', libelle_brut: null, created_at: '2026-04-01T10:00:00Z', encaissements_de_factures: false,
}

function dossierTire(graine: number): { justificatifs: JustificatifsDuDossier; lignes: LigneBancaire[] } {
  const h = hasard(graine)
  const signe = () => (h.piece(0.5) ? 1 : -1)
  const base = () => h.parmi(MONTANTS)
  const pieces: Piece[] = []
  const nPieces = 1 + h.entier(25)
  for (let i = 0; i < nPieces; i++) {
    const montant = h.piece(0.08) ? null : Math.round((signe() * base() + h.parmi(ECARTS_DE_MONTANT)) * 1000) / 1000
    const devise = h.piece(0.12) ? 'USD' : h.parmi(['EUR', 'EUR', 'EUR', 'eur', ''])
    const enDevise = devise === 'USD'
    const sansTaux = enDevise && h.piece(0.4)
    pieces.push({
      ...PIECE, id: `p${i}`, tiers: h.parmi(TIERS), type_piece: h.parmi(['achat', 'achat', 'vente', 'note_frais', 'autre'] as const),
      date_piece: h.piece(0.06) ? null : jourDecale(h.entier(21) - 10),
      devise, montant_devise: enDevise ? montant : null, taux_change: enDevise && !sansTaux ? h.parmi([1, 0.9, 1.1]) : null,
      montant_ttc: sansTaux ? null : montant, facture_id: h.piece(0.15) ? h.parmi(['f-source', 'f-autre']) : null,
    })
  }
  const lignes: LigneBancaire[] = []
  for (let i = 0; i < 12; i++) {
    const libelle = h.piece(0.1) ? 'Mouvement bancaire' : libelleTire(h)
    lignes.push({
      ...LIGNE, id: `l${i}`, date: jourDecale(h.entier(9) - 4), libelle, libelle_brut: h.piece(0.3) ? libelleTire(h) : null,
      montant: h.piece(0.05) ? 0 : Math.round((signe() * base() + (h.piece(0.3) ? h.parmi(ECARTS_DE_MONTANT) : 0)) * 100) / 100,
    })
  }
  // Des paiements d'avant (un mouvement rapproché d'une pièce) : le rejet et les pièces rapprochées.
  const payants = pieces.filter(() => h.piece(0.2)).map((p, i) => ({
    ...LIGNE, id: `pay${i}`, date: jourDecale(-h.entier(30)), piece_id: p.id, statut: 'rapprochee' as const, montant: -(p.montant_ttc ?? 10),
  }))
  const paiements = paiementsDesPieces(payants, [], [], [])
  const piecesRapprochees = new Set([...piecesPayees(paiements), ...pieces.filter(() => h.piece(0.1)).map((p) => p.id)])
  const restesARegler = new Map(pieces.filter(() => h.piece(0.15))
    .map((p) => [p.id, h.piece(0.5) ? Math.abs(h.parmi(lignes).montant) : h.parmi(MONTANTS) + h.parmi(ECARTS_DE_MONTANT)] as const))
  const cotisations: CotisationDeclaree[] = Array.from({ length: h.entier(3) }, (_, i) => ({
    id: `c${i}`, dossier_id: 'd', echeance: jourDecale(h.entier(15) - 7), montant_appele: h.parmi(MONTANTS), montant_verse: null,
    montant_csg_crds: null, previsionnel: false, created_at: '2026-01-10T09:00:00Z', paiement_personnel_le: null,
  }))
  return {
    lignes,
    justificatifs: {
      pieces, piecesRapprochees, restesARegler, paiements, cotisations, cotisationsRapprochees: new Set(cotisations.filter(() => h.piece(0.3)).map((c) => c.id)),
      ventes: AUCUN_CANDIDAT, facturesSources: new Set(['f-source']),
    },
  }
}

const DOSSIERS_DU_JUSTIFICATIF = 3000

// Les deux confrontations coûtent une à deux secondes seules, au-delà des 5 000 ms d'un test sous la charge de la suite entière :
// elles se paient dans un `beforeAll`, sous un délai à lui (CLAUDE.md, « Tests » : jamais en relevant le délai d'un test). Leurs
// assertions y restent, mot pour mot ; la première qui tombe est gardée et le test la relève, puis lit les comptes.
const DELAI_DES_CONFRONTATIONS = 120_000

describe('le signal d’un justificatif possible, préparé pour le relevé, rend ce que rendait l’implémentation d’avant', () => {
  const phrases = new Map<string | null, number>()
  let cas = 0
  let echec: unknown = null
  beforeAll(() => {
    try {
      confronterLesJustificatifs()
    } catch (e) {
      echec = e
    }
  }, DELAI_DES_CONFRONTATIONS)
  function confronterLesJustificatifs(): void {
    for (let g = 1; g <= DOSSIERS_DU_JUSTIFICATIF; g++) {
      const { justificatifs: j, lignes } = dossierTire(g)
      const signal = signalDuJustificatifPossible(j)
      const index = piecesEnFaceDuReleve(j.pieces, j.piecesRapprochees, j.facturesSources)
      for (const l of lignes) {
        const attendu = justificatifPossibleNaif(l, j)
        const rendu = signal(l)
        if (rendu !== attendu) throw new Error(`graine ${g}, ${l.id} : ${String(rendu)} au lieu de ${String(attendu)}`)
        expect(justificatifPossible(l, j)).toBe(attendu)
        expect(index.memeMontant(l)).toEqual(piecesEnFaceNaif(l, j.pieces, j.piecesRapprochees, j.facturesSources, JOURS_TOLERANCE))
        expect(index.enDevise(l)).toEqual(piecesEnDeviseEnFace(l, j.pieces, j.piecesRapprochees, j.facturesSources))
        expect(piecesDuMemeMontant(l, j.pieces, j.piecesRapprochees, j.facturesSources))
          .toEqual(piecesEnFaceNaif(l, j.pieces, j.piecesRapprochees, j.facturesSources, JOURS_TOLERANCE))
        // `piecesEnFace` réordonné sert aussi le rapprochement assisté : le même rendu.
        expect(candidatsPieces(l, j.pieces, j.piecesRapprochees, j.facturesSources))
          .toEqual(piecesEnFaceNaif(l, j.pieces, j.piecesRapprochees, j.facturesSources, JOURS_TOLERANCE_RAPPROCHEMENT).filter((p) => sensCoherent(p, l)))
        phrases.set(attendu, (phrases.get(attendu) ?? 0) + 1)
        cas++
      }
    }
  }

  it(`sur ${DOSSIERS_DU_JUSTIFICATIF} dossiers tirés de douze mouvements chacun, et chaque chemin atteint`, () => {
    if (echec !== null) throw echec
    expect(cas).toBe(DOSSIERS_DU_JUSTIFICATIF * 12)
    // Chaque phrase sort assez souvent pour que la comparaison porte sur elle, celle du tiers d'abord (l'index des cinq lettres).
    const debuts = ['Une pièce du même montant attend', 'Une pièce du même montant, de sens contraire', 'Une pièce en devise, d’un montant compatible au change près, attend',
      'Une pièce en devise, d’un montant compatible au change près, de sens', PHRASE_DEVISE_SANS_TAUX, PHRASE_DEVISE_SANS_TAUX_SENS_CONTRAIRE,
      'Une échéance de cotisation', 'Un justificatif de ce tiers', 'Une pièce payée en partie', 'Un paiement du même montant']
    for (const debut of debuts) {
      const n = [...phrases].filter(([p]) => p?.startsWith(debut)).reduce((s, [, k]) => s + k, 0)
      expect(n, debut).toBeGreaterThanOrEqual(50)
    }
    expect(phrases.get(null) ?? 0).toBeGreaterThanOrEqual(1000)
  })

  it('le plus petit des bords de l’index : un tiers et un libellé qui partagent cinq lettres, l’un plus court que l’autre', () => {
    const j: JustificatifsDuDossier = {
      pieces: [{ ...PIECE, id: 'p', tiers: 'Transmédical', montant_ttc: 999, date_piece: '2026-01-01' }], piecesRapprochees: new Set(),
      restesARegler: new Map(), paiements: new Map(), cotisations: [], cotisationsRapprochees: new Set(), ventes: AUCUN_CANDIDAT,
      facturesSources: new Set(),
    }
    for (const libelle of ['PRLV TRANSM', 'PRLV TRANSMEDICALE', 'CB30TRANSMED', 'PRLV MEDICAL', 'PRLV TRANS', 'PRLV TRANSPORTS']) {
      const l = { ...LIGNE, libelle, montant: -10 }
      expect(signalDuJustificatifPossible(j)(l), libelle).toBe(justificatifPossibleNaif(l, j))
    }
  })
})

// ── Les candidats de la vente : l'oracle est le code d'avant, `mouvementsCites` rendu inopérant ──────────────────────────────
// Le commit n'ajoute qu'une garde devant deux filtres du registre (`encaissementsDuMouvement`, `encaissementsDAvantDuMouvement`,
// qui ne retiennent qu'un encaissement dont `ligne_bancaire_id` est ce mouvement) : l'ensemble des mouvements cités remplacé par
// TOUS les mouvements du dossier, la garde ne saute plus rien, et le code est celui d'avant.
function sansLeRaccourci(c: CandidatsDeLaVente, mouvements: readonly LigneBancaire[]): CandidatsDeLaVente {
  return c.juge === null ? c : { ...c, juge: { ...c.juge, mouvementsCites: new Set(mouvements.map((m) => m.id)) } }
}

const D = 'd-bascule'
const ACCES: AccesDuDossier = { etat: 'lus', comptes: [] }
const facture = (o: Partial<FactureDesGestes> & Pick<FactureDesGestes, 'id' | 'numero'>): FactureDesGestes => ({
  dossier_id: D, type: 'facture', statut: 'validee', facture_origine_id: null, source_de_la_vente: true, tiers_nom: 'Client fictif',
  date_emission: '2026-03-01', montant_ttc: 600, ...o,
})
const FACTURES = [
  facture({ id: 'f1', numero: 'F2026-0014', tiers_nom: 'SARL Horizon' }),
  facture({ id: 'f2', numero: 'F2026-0015', tiers_nom: 'Atelier Martin' }),
  facture({ id: 'a2', numero: 'A2026-0001', type: 'avoir', facture_origine_id: 'f2', montant_ttc: -120, tiers_nom: 'Atelier Martin' }),
  facture({ id: 'f3', numero: 'F2026-0016', tiers_nom: 'Librairie Rocher', montant_ttc: 300 }),
  facture({ id: 'f0', numero: 'F2025-0099', source_de_la_vente: false, tiers_nom: 'Ancien Client Dupuis' }),
  facture({ id: 'f9', numero: 'F2025-0100', source_de_la_vente: false, tiers_nom: 'Martine' }),
  facture({ id: 'fb', numero: null, statut: 'brouillon', tiers_nom: 'Brouillon Lefebvre' }),
]
const ligneDeFacture = (factureId: string, ht: number, quantite = 1): LigneDeFacture => ({
  facture_id: factureId, ordre: 1, designation: 'Prestation fictive', quantite, prix_unitaire_ht: ht, taux_tva: 20,
})
const LIGNES = [ligneDeFacture('f1', 500), ligneDeFacture('f2', 500), ligneDeFacture('a2', 100, -1), ligneDeFacture('f3', 250),
  ligneDeFacture('f0', 500), ligneDeFacture('f9', 250), ligneDeFacture('fb', 500)]
const LIBELLES_DES_VENTES = ['VIR SEPA RECU /DE PARTICULIER', 'VIR SARL HORIZON', 'VIR ATELIER MARTIN', 'LIBRAIRIE ROCHER ACOMPTE', 'VIR DUPUIS',
  'VIR MARTINE', 'CHQ REMISE', 'PRLV REJET', 'Mouvement bancaire']

function ventesTirees(graine: number) {
  const h = hasard(graine)
  const mouvements: LigneBancaire[] = Array.from({ length: 2 + h.entier(8) }, (_, i) => ({
    ...LIGNE, id: `m${i}`, dossier_id: h.piece(0.05) ? 'autre' : D, date: h.parmi(['2025-12-31', '2026-01-02', '2026-03-12', '2026-03-20']),
    libelle: h.parmi(LIBELLES_DES_VENTES), libelle_brut: h.piece(0.2) ? h.parmi(LIBELLES_DES_VENTES) : null,
    montant: h.piece(0.05) ? 0 : (h.piece(0.75) ? 1 : -1) * h.parmi([600, 598.5, 595, 480, 300, 295, 250, 200, 100, 720, 120]),
    statut: h.piece(0.15) ? 'rapprochee' as const : 'non_rapprochee' as const, categorie_id: h.piece(0.08) ? 'cat' : null,
    encaissements_de_factures: h.piece(0.08),
  }))
  const encaissements: EncaissementDuMouvementLu[] = []
  for (let i = 0; i < h.entier(9); i++) {
    const montant = h.parmi([600, 300, 200, 100, 480, 250])
    encaissements.push({
      id: `e${i}`, dossier_id: h.piece(0.05) ? 'autre' : D, facture_id: h.parmi(['f1', 'f2', 'f3', 'f0', 'f9', 'fb', 'a2']), montant,
      date_encaissement: h.parmi(['2026-03-10', '2025-12-30', '2026-01-02']), moyen: h.parmi(['virement', 'cheque', 'especes'] as const),
      // Détaché (sans mouvement), sur un mouvement du relevé, ou sur un mouvement d'ailleurs.
      ligne_bancaire_id: h.piece(0.35) ? null : h.piece(0.1) ? 'm-ailleurs' : h.parmi(mouvements).id, annule_id: null,
      cree_le: '2026-03-10T10:00:00Z', retire_le: h.piece(0.1) ? '2026-03-11T09:00:00Z' : null, cree_par: h.parmi(['u-cabinet', 'u-client']),
    })
    // Une contre-passation, sur un débit ou sans mouvement.
    if (h.piece(0.25)) {
      const e = encaissements[encaissements.length - 1]
      encaissements.push({
        ...e, id: `cp${i}`, montant: -e.montant, annule_id: e.id, ligne_bancaire_id: h.piece(0.5) ? null : h.parmi(mouvements).id, retire_le: null,
      })
    }
  }
  const parts: PartLue[] = encaissements.filter((e) => e.annule_id == null).map((e) => ({ encaissement_id: e.id, taux: 20, montant: e.montant }))
  const sources: SourcesDesGestes = {
    piecesCitees: AUCUNE_PIECE_CITEE, dossierId: D, factures: FACTURES, lignes: LIGNES, encaissements, parts, mouvements,
    exemplaires: h.piece(0.5) ? [{ id: 'px', dossier_id: D, facture_id: 'f0', type_piece: 'vente', statut: 'validee' }] : [],
  }
  const lecture: LectureDesGestes = { dossierId: D, etat: 'lue', sources }
  const associes = h.piece(0.15) ? null : new Set(mouvements.filter(() => h.piece(0.1)).map((m) => m.id))
  const annees = h.parmi([[], [], [2025], [2026]])
  return { mouvements, candidats: candidatsDeLaVente(ventesDuReleve(true, D, lecture, ACCES), lecture, annees, associes) }
}

const DOSSIERS_DES_VENTES = 3000

describe('les candidats de la vente, sans filtrer le registre pour un mouvement qu’aucun encaissement ne cite, rendent le rendu d’avant', () => {
  let cas = 0
  let proposes = 0
  let avecCandidats = 0
  let echec: unknown = null
  beforeAll(() => {
    try {
      confronterLesVentes()
    } catch (e) {
      echec = e
    }
  }, DELAI_DES_CONFRONTATIONS)
  function confronterLesVentes(): void {
    for (let g = 1; g <= DOSSIERS_DES_VENTES; g++) {
      const { mouvements, candidats } = ventesTirees(100_000 + g)
      const avant = sansLeRaccourci(candidats, mouvements)
      for (const m of mouvements) {
        const propose = rapprochementProposeParLEncaissement(candidats, m, ACCES)
        expect(propose).toEqual(rapprochementProposeParLEncaissement(avant, m, ACCES))
        const liste = candidatsDuMouvement(candidats, m)
        expect(liste).toEqual(candidatsDuMouvement(avant, m))
        expect(justificatifDeLaVente(candidats, m)).toBe(justificatifDeLaVente(avant, m))
        if (propose !== null) proposes++
        if (liste.length > 0) avecCandidats++
        cas++
      }
      expect(horsDesLotsAvecLesCandidats(AUCUN_HORS_DES_LOTS, candidats, mouvements))
        .toEqual(horsDesLotsAvecLesCandidats(AUCUN_HORS_DES_LOTS, avant, mouvements))
    }
  }

  it(`sur ${DOSSIERS_DES_VENTES} dossiers basculés tirés`, () => {
    if (echec !== null) throw echec
    expect(cas).toBeGreaterThan(DOSSIERS_DES_VENTES * 4)
    // Les deux chemins portent : des propositions par l'encaissement et des candidats.
    expect(proposes).toBeGreaterThanOrEqual(300)
    expect(avecCandidats).toBeGreaterThanOrEqual(1000)
  })
})
