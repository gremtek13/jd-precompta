import { describe, expect, it } from 'vitest'
import { valeursDesCases } from './cases2035'
import { cotisationsComptees } from './cotisationRapprochee'
import { calculerDeclaration2035 } from './declaration2035'
import { deboursEtRetrocessionsDesSources, seRetrancheDesRecettes } from './deboursEtRetrocessions'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import type { SourcesDuChiffreDAffaires } from './hausseDuChiffreDAffaires'
import { partsDuReleve } from './partsDuReleve'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { paiementsDesPieces } from './rattachement'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import type { Categorie, LigneBancaire, Piece } from './types'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'
import { ventesFactureesVides } from '../test/ventesFacturees'

// MIC-015 (BOI-BNC-DECLA-20-10, § 80) : les débours et les rétrocessions versées, retranchés du chiffre comparé au seuil du
// micro-BNC, comptés exactement comme la 2035 les porte en AB et AC — le test les confronte au moteur de la 2035 lui-même.

const categorie = (o: Partial<Categorie>): Categorie =>
  ({ id: 'c', dossier_id: null, code: 'c', libelle: 'c', ordre: 1, compte_comptable: '606000', poste_2035: 'Achats', ...o })

const CATEGORIES: Categorie[] = [
  categorie({ id: 'retro', libelle: 'Rétrocessions au remplaçant', compte_comptable: '622600', poste_2035: 'Honoraires rétrocédés' }),
  categorie({ id: 'debours', libelle: 'Débours', compte_comptable: '622800', poste_2035: 'Débours' }),
  categorie({ id: 'achats', libelle: 'Petites fournitures', compte_comptable: '606400', poste_2035: 'Achats' }),
  categorie({ id: 'honoraires', libelle: 'Honoraires', compte_comptable: '706000', poste_2035: 'Recettes' }),
  // La rétrocession REÇUE par la remplaçante : une recette sous le poste, qui ne se retranche pas (`cadreCompatible`).
  categorie({ id: 'retro-recue', libelle: 'Rétrocessions reçues', compte_comptable: '706100', poste_2035: 'Rétrocessions' }),
]

const piece = (o: Partial<Piece>): Piece => ({
  id: 'p', dossier_id: 'd1', nom_fichier: 'x.pdf', statut: 'validee', type_piece: 'achat',
  date_piece: '2025-03-01', montant_ht: null, montant_tva: null, montant_ttc: 100, categorie_id: null, created_at: '2025-03-01T00:00:00Z', ...o,
} as Piece)

const ligne = (o: Partial<LigneBancaire>): LigneBancaire => ({
  id: 'l', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2025-03-12', libelle: 'VIR', montant: -100, statut: 'rapprochee', piece_id: null,
  cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null, libelle_brut: null,
  emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false,
  compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2025-03-12T09:00:00Z', encaissements_de_factures: false, ...o,
})

const PIECES: Piece[] = [
  piece({ id: 'r1', categorie_id: 'retro', montant_ttc: 3000 }),
  piece({ id: 'd1p', categorie_id: 'debours', montant_ttc: 120.4 }),
  piece({ id: 'a1', categorie_id: 'achats', montant_ttc: 500 }),
  // Payée en deux fois, à cheval sur deux années.
  piece({ id: 'r2', categorie_id: 'retro', montant_ttc: 1000, date_piece: '2025-12-01' }),
  piece({ id: 'v1', type_piece: 'vente', categorie_id: 'retro-recue', montant_ttc: 2500 }),
  // Validée mais jamais payée : la 2035 la compte à sa date (la validation la retient), et le retranchement de même.
  piece({ id: 'r3', categorie_id: 'retro', montant_ttc: 700 }),
]

const LIGNES: LigneBancaire[] = [
  ligne({ id: 'l1', piece_id: 'r1', date: '2025-03-05', montant: -3000 }),
  ligne({ id: 'l2', piece_id: 'd1p', date: '2025-06-10', montant: -120.4 }),
  ligne({ id: 'l3', piece_id: 'a1', date: '2025-04-01', montant: -500 }),
  ligne({ id: 'l4', piece_id: 'r2', date: '2025-12-20', montant: -400 }),
  ligne({ id: 'l5', piece_id: 'r2', date: '2026-01-05', montant: -600 }),
  ligne({ id: 'l6', piece_id: 'v1', date: '2025-05-02', montant: 2500 }),
  // Un virement au remplaçant classé directement, sans pièce.
  ligne({ id: 'l7', categorie_id: 'retro', date: '2025-09-01', montant: -800 }),
  // Une rétrocession reçue, classée directement : une recette, qui ne se retranche pas.
  ligne({ id: 'l9', categorie_id: 'retro-recue', date: '2025-07-01', montant: 300 }),
  // Un mouvement à traiter ne compte pas.
  ligne({ id: 'l8', categorie_id: 'retro', date: '2025-10-01', montant: -50, statut: 'non_rapprochee' }),
]

const sources = (o: Partial<SourcesDuChiffreDAffaires> = {}): SourcesDuChiffreDAffaires => ({
  dossierId: 'd1', piecesDeVente: PIECES.filter((p) => p.type_piece === 'vente'), lignes: LIGNES, ventilations: [], reglements: [],
  categories: CATEGORIES, ventesFacturees: ventesFactureesVides('d1'), encaissees: [],
  caisse: { dossierId: 'd1', enBase: false, lignes: [], complete: false, motif: 'la caisse n’est pas en base' },
  ecrituresLibres: ECRITURES_LIBRES_ABSENTES, ...o,
})

const ABAC = (annee: number) => {
  const rapprochees = LIGNES.filter((l) => l.statut === 'rapprochee')
  const d = calculerDeclaration2035(
    annee, PIECES, CATEGORIES, [], cotisationsComptees([], rapprochees, 'tresorerie'), [], false,
    paiementsDesPieces(rapprochees, [], [], []), partsDuReleve(rapprochees, CATEGORIES, [], false), [], PLAN_PAR_DEFAUT,
    ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS,
  )
  const { valeurs } = valeursDesCases(d, AUCUNE_SAISIE_2035)
  return Math.round(((valeurs.get('AB') ?? 0) + (valeurs.get('AC') ?? 0)) * 100)
}

describe('deboursEtRetrocessionsDesSources', () => {
  it('les postes qui se retranchent : ceux d’AB et d’AC, rien d’autre', () => {
    expect(['Débours', 'Débours payés pour le compte des clients', 'Honoraires rétrocédés', 'Rétrocessions'].every(seRetrancheDesRecettes)).toBe(true)
    expect(['Achats', 'Recettes', 'Gains divers', 'Indemnités journalières'].some(seRetrancheDesRecettes)).toBe(false)
    expect(seRetrancheDesRecettes(null)).toBe(false)
  })

  it('compte, année par année, exactement ce que la 2035 porte en AB et AC', () => {
    const r = deboursEtRetrocessionsDesSources(sources(), PIECES.filter((p) => p.type_piece !== 'vente'), false)
    if (!r.ok) throw new Error(r.motif)
    // 2025 : 3 000 + 120,40 + 400 + 800, et les 700 de la pièce sans paiement, que la 2035 compte à sa date comme elle (la validation
    // la retient, `pieces-en-attente-de-paiement`) ; 2026 : 600.
    expect(r.retranchements('2025-01-01', '2025-12-31')).toBe(502_040)
    expect(r.retranchements('2026-01-01', '2026-12-31')).toBe(60_000)
    for (const annee of [2025, 2026]) {
      expect(r.retranchements(`${annee}-01-01`, `${annee}-12-31`), String(annee)).toBe(ABAC(annee))
    }
  })

  it('une caisse lue en partie : le motif, rien de calculé', () => {
    const r = deboursEtRetrocessionsDesSources(sources({ caisse: { dossierId: 'd1', enBase: true, lignes: [], complete: false, motif: 'coupée' } }), [], false)
    expect(r.ok).toBe(false)
  })
})
