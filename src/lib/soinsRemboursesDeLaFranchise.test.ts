import { describe, expect, it } from 'vitest'
import { chiffreDAffairesDesSources, type SourcesDuChiffreDAffaires } from './hausseDuChiffreDAffaires'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { chiffresDeLaFranchise, mouvementsDesSoinsRembourses } from './soinsRemboursesDeLaFranchise'
import type { Categorie, LigneBancaire, Piece } from './types'
import { ventesFactureesVides } from '../test/ventesFacturees'

// TVA-186, en partie (CGI, art. 293 D, I ; art. 261, 4, 1° ; BOI-TVA-DECLA-40-10-10-20260701, § 230) : les mouvements associés
// à des paiements de l'assurance maladie, et les pièces de vente qu'ils paient, hors du cumul de la franchise en base.

const piece = (o: Partial<Piece>): Piece => ({
  id: 'p', dossier_id: 'd1', nom_fichier: 'x.pdf', statut: 'validee', type_piece: 'vente',
  date_piece: '2026-03-10', montant_ht: null, montant_tva: null, montant_ttc: 100, categorie_id: null, created_at: '2026-03-10T00:00:00Z', ...o,
} as Piece)

const ligne = (o: Partial<LigneBancaire>): LigneBancaire => ({
  id: 'l', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-03-12', libelle: 'VIR', montant: 100, statut: 'rapprochee', piece_id: null,
  cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null, libelle_brut: null,
  emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false,
  compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2026-03-12T09:00:00Z', encaissements_de_factures: false, ...o,
})

const RECETTES: Categorie = {
  id: 'cat-recettes', dossier_id: null, code: 'ventes_prestations', libelle: 'Ventes / prestations', ordre: 10,
  compte_comptable: '706000', poste_2035: 'Recettes',
}

// Un relevé de 2026 : un crédit de l'assurance maladie classé en recette (l-cpam, 1 234,56 €), un crédit d'un patient classé
// de même (l-patient, 300 €), une pièce de vente d'une expertise payée par son virement (r-expertise, 2 000 €), une pièce de
// vente de soins payée par un crédit de l'assurance maladie (r-soins, 80 €), et un virement groupé de l'assurance maladie qui
// règle deux pièces (l-groupe : r-g1 45 €, r-g2 55 €).
function sources(): SourcesDuChiffreDAffaires {
  return {
    dossierId: 'd1',
    piecesDeVente: [
      piece({ id: 'r-expertise', date_piece: '2026-02-01', montant_ttc: 2000 }),
      piece({ id: 'r-soins', date_piece: '2026-02-03', montant_ttc: 80 }),
      piece({ id: 'r-g1', date_piece: '2026-04-01', montant_ttc: 45 }),
      piece({ id: 'r-g2', date_piece: '2026-04-02', montant_ttc: 55 }),
    ],
    lignes: [
      ligne({ id: 'l-cpam', date: '2026-02-10', montant: 1234.56, categorie_id: RECETTES.id }),
      ligne({ id: 'l-patient', date: '2026-02-11', montant: 300, categorie_id: RECETTES.id }),
      ligne({ id: 'l-expertise', date: '2026-02-12', montant: 2000, piece_id: 'r-expertise' }),
      ligne({ id: 'l-soins', date: '2026-02-13', montant: 80, piece_id: 'r-soins' }),
      ligne({ id: 'l-groupe', date: '2026-04-06', montant: 100, reglement_groupe: true }),
    ],
    ventilations: [],
    reglements: [
      { id: 'g1', dossier_id: 'd1', ligne_bancaire_id: 'l-groupe', piece_id: 'r-g1', montant: 45, created_at: '2026-04-06T09:00:00Z' },
      { id: 'g2', dossier_id: 'd1', ligne_bancaire_id: 'l-groupe', piece_id: 'r-g2', montant: 55, created_at: '2026-04-06T09:00:00Z' },
    ],
    categories: [RECETTES],
    ventesFacturees: ventesFactureesVides('d1'),
    encaissees: [],
    caisse: { dossierId: 'd1', enBase: false, lignes: [], complete: false, motif: 'la caisse n’est pas en base' },
    ecrituresLibres: ECRITURES_LIBRES_ABSENTES,
  }
}

const ANNEE = ['2026-01-01', '2026-12-31'] as const

describe('mouvementsDesSoinsRembourses', () => {
  it('les mouvements des associations lues en entier', () => {
    const m = mouvementsDesSoinsRembourses('d1', { complete: true, lignes: [
      { dossier_id: 'd1', ligne_bancaire_id: 'l-cpam' }, { dossier_id: 'd1', ligne_bancaire_id: 'l-cpam' },
      { dossier_id: 'd1', ligne_bancaire_id: 'l-soins' },
    ] })
    expect(m.ok && [...m.mouvements].sort()).toEqual(['l-cpam', 'l-soins'])
  })

  it('se tait sur une lecture partielle, ou sur une ligne d’un autre dossier', () => {
    expect(mouvementsDesSoinsRembourses('d1', { complete: false, motif: 'coupée' })).toEqual({ ok: false, motif: 'coupée' })
    expect(mouvementsDesSoinsRembourses('d1', { complete: true, lignes: [{ dossier_id: 'd2', ligne_bancaire_id: 'l-cpam' }] }))
      .toEqual({ ok: false, motif: 'une association rendue n’est pas de ce dossier' })
  })
})

describe('chiffresDeLaFranchise', () => {
  it('sans association, le chiffre de l’estimation tel quel, rien de retiré', () => {
    const entier = chiffreDAffairesDesSources(sources(), false, 'tresorerie')
    const c = chiffresDeLaFranchise(sources(), new Set(), false, 'tresorerie')
    if (!entier.ok || !c.ok) throw new Error('illisible')
    // 1 234,56 + 300 + 2 000 + 80 + 45 + 55 = 3 714,56 €.
    expect(c.chiffreDAffaires(...ANNEE)).toBe(371_456)
    expect(c.chiffreDAffaires(...ANNEE)).toBe(entier.chiffreDAffaires(...ANNEE))
    expect(c.soinsRembourses(...ANNEE)).toBe(0)
  })

  it('retire le crédit associé classé en recette, au centime, et rien d’autre', () => {
    const c = chiffresDeLaFranchise(sources(), new Set(['l-cpam']), false, 'tresorerie')
    if (!c.ok) throw new Error(c.motif)
    expect(c.chiffreDAffaires(...ANNEE)).toBe(248_000)
    expect(c.soinsRembourses(...ANNEE)).toBe(123_456)
    // Sur la période du cumul seulement : le crédit du 10 février n'est pas dans janvier.
    expect(c.soinsRembourses('2026-01-01', '2026-01-31')).toBe(0)
    expect(c.soinsRembourses('2026-01-01', '2026-02-10')).toBe(123_456)
  })

  it('retire ENTIÈRE la pièce de vente qu’un mouvement associé paie, rapprochée ou par un virement groupé', () => {
    const c = chiffresDeLaFranchise(sources(), new Set(['l-soins', 'l-groupe']), false, 'tresorerie')
    if (!c.ok) throw new Error(c.motif)
    // 80 + 45 + 55 = 180 € retirés ; la pièce de l'expertise, payée par un crédit non associé, reste.
    expect(c.soinsRembourses(...ANNEE)).toBe(18_000)
    expect(c.chiffreDAffaires(...ANNEE)).toBe(353_456)
    // Retirer le seul mouvement aurait laissé la pièce compter à sa date : le contrôle de la règle.
    const sansLaPiece = chiffreDAffairesDesSources({ ...sources(), lignes: sources().lignes.filter((l) => l.id !== 'l-soins') }, false, 'tresorerie')
    if (!sansLaPiece.ok) throw new Error(sansLaPiece.motif)
    expect(sansLaPiece.chiffreDAffaires(...ANNEE)).toBe(371_456)
  })

  it('une caisse lue en partie : le motif du moteur, rien de calculé', () => {
    const s = { ...sources(), caisse: { dossierId: 'd1', enBase: true, lignes: [], complete: false, motif: 'coupée' } }
    expect(chiffresDeLaFranchise(s, new Set(['l-cpam']), false, 'tresorerie')).toEqual({ ok: false, motif: 'coupée' })
  })
})
