import { describe, expect, it } from 'vitest'
import type { MouvementBancaire } from './affectationBanque'
import { echeancesDeLEmployeur } from './echeancesFiscales'
import type { PaiementDePiece, PaiementsDesPieces } from './rattachement'
import {
  anneeDesSalairesAExaminer, detailDeLaTaxeSurLesSalaires, echeancesDeLEmployeurSelonLeStatut, nombreDeTaxeSurLesSalaires,
  taxeSurLesSalaires, type EntreesTaxeSurLesSalaires, type PieceDesSalaires,
} from './taxeSurLesSalaires'
import type { Categorie, VentilationBancaire } from './types'

// La taxe sur les salaires à examiner (TS-001 à TS-003) : le module relie des salaires lus comme la 2035 à un dossier exonéré,
// il ne calcule aucune taxe.

function mouvement(o: Partial<MouvementBancaire>): MouvementBancaire {
  return {
    id: 'm', date: '2026-03-31', libelle: 'VIR SALAIRE MARS', libelle_brut: null, montant: -1_500, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: 'salaires', taux_tva: null, prelevement_personnel: false, source_fichier: 'releve.csv',
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false,
    compte_bilan: null, declaration_tva_id: null, mode_reglement: null, ...o,
  }
}

function categorie(o: Partial<Categorie>): Categorie {
  return { id: 'salaires', dossier_id: null, code: 'salaires', libelle: 'Salaires', ordre: 1, compte_comptable: '641000', poste_2035: 'Salaires nets et avantages en nature', ...o }
}

function piece(o: Partial<PieceDesSalaires>): PieceDesSalaires {
  return {
    id: 'p', statut: 'validee', type_piece: 'achat', categorie_id: 'urssaf', date_piece: '2026-04-15', created_at: '2026-04-16T08:00:00Z',
    montant_ht: null, montant_tva: null, montant_ttc: 600, ...o,
  }
}

function ventilation(o: Partial<VentilationBancaire>): VentilationBancaire {
  return { id: 'v', dossier_id: 'd', ligne_bancaire_id: 'mv', categorie_id: 'salaires', part_personnelle: false, montant: -400, taux_tva: null, created_at: '2026-05-02T10:00:00Z', ...o }
}

const CATEGORIES = [
  categorie({}),
  categorie({ id: 'urssaf', code: 'charges', libelle: 'Charges sociales', compte_comptable: '645000', poste_2035: 'Charges sociales sur salaires' }),
  categorie({ id: 'loyer', code: 'loyer', libelle: 'Loyer', compte_comptable: '613200', poste_2035: 'Loyer et charges locatives' }),
  categorie({ id: 'honoraires', code: 'hono', libelle: 'Honoraires', compte_comptable: '706000', poste_2035: 'Recettes' }),
]

const payee = (id: string, date: string, montant: number): [string, PaiementDePiece[]] =>
  [id, [{ id: `mvt-${id}`, date, montant, origine: 'rapprochement' }]]

const juge = (o: Partial<EntreesTaxeSurLesSalaires> = {}) => taxeSurLesSalaires({
  statut: 'exonere', mode: 'tresorerie', annee: 2026, lignes: [], ventilations: [], categories: CATEGORIES, pieces: [],
  paiements: new Map() as PaiementsDesPieces, motifDeLecture: null, ...o,
})

describe('anneeDesSalairesAExaminer', () => {
  it('rend l’année d’avant jusqu’au 15 janvier compris, l’année en cours ensuite', () => {
    expect(anneeDesSalairesAExaminer('2027-01-01')).toBe(2026)
    expect(anneeDesSalairesAExaminer('2027-01-15')).toBe(2026)
    expect(anneeDesSalairesAExaminer('2027-01-16')).toBe(2027)
    expect(anneeDesSalairesAExaminer('2026-12-04')).toBe(2026)
  })
})

describe('taxeSurLesSalaires', () => {
  it('se tait hors d’un dossier exonéré, ou en engagement — avant même de juger la lecture', () => {
    const lignes = [mouvement({})]
    for (const statut of ['redevable', 'franchise', null] as const) {
      expect(juge({ statut, lignes, motifDeLecture: 'lecture partielle' })).toEqual({ etat: 'sans_objet', raison: 'statut' })
    }
    expect(juge({ mode: 'engagement', lignes })).toEqual({ etat: 'sans_objet', raison: 'engagement' })
  })

  it('est muet sur une lecture partielle', () => {
    expect(juge({ lignes: [mouvement({})], motifDeLecture: 'lecture partielle' })).toEqual({ etat: 'illisible', motif: 'lecture partielle' })
  })

  it('lit un mouvement affecté, une part ventilée et une pièce payée, sous BB et BC, dans l’année', () => {
    const lignes = [
      mouvement({}),
      // Ventilé : une part de salaire, une part de loyer (hors des salaires).
      mouvement({ id: 'mv', categorie_id: null, ventilee: true, montant: -1_000, date: '2026-05-01' }),
      // Une autre année, un loyer, une recette : rien.
      mouvement({ id: 'm2025', date: '2025-12-31' }),
      mouvement({ id: 'mloyer', categorie_id: 'loyer' }),
      mouvement({ id: 'mrec', categorie_id: 'honoraires', montant: 3_000 }),
      // Non rapproché : la 2035 ne le compte pas.
      mouvement({ id: 'mnr', statut: 'non_rapprochee' }),
    ]
    const ventilations = [ventilation({}), ventilation({ id: 'v2', categorie_id: 'loyer', montant: -600 })]
    const pieces = [
      piece({}),
      // Payée l'année d'après : rien en 2026.
      piece({ id: 'p2027', date_piece: '2026-12-20' }),
      // Non validée, ou sous un loyer : rien.
      piece({ id: 'pav', statut: 'a_valider' }),
      piece({ id: 'ploy', categorie_id: 'loyer' }),
    ]
    const paiements = new Map([payee('p', '2026-04-20', -600), payee('p2027', '2027-01-10', -600), payee('ploy', '2026-04-20', -600)])
    const etat = juge({ lignes, ventilations, pieces, paiements })
    expect(etat).toEqual({
      etat: 'a_examiner', annee: 2026, salairesNetsCentimes: 190_000, chargesSocialesCentimes: 60_000, elements: 3, sansMontant: 0,
    })
    expect(nombreDeTaxeSurLesSalaires(etat)).toBe(1)
    const detail = detailDeLaTaxeSurLesSalaires(etat)!
    expect(detail).toMatch(/^En 2026, 1 900,00 € de salaires nets \(ligne 9, BB\) et 600,00 € de charges sociales/)
    expect(detail).toMatch(/BOI-TPS-TS-10-10-20, § 180/)
    expect(detail).toMatch(/inférieur à 1 200,00 €/)
    expect(detail).toMatch(/2502-SD des salaires de 2026 étant due le 15 janvier 2027\.$/)
    // Aucun montant de taxe : seuls les montants lus et le seuil de 1 200 € s'y disent.
    expect(detail.match(/[\d ]+,\d\d €/g)).toEqual(['1 900,00 €', '600,00 €', '1 200,00 €'])
  })

  it('compte la part versée seule, et dit la pièce payée sans montant lu', () => {
    const pieces = [piece({ montant_ttc: 600 }), piece({ id: 'sans', montant_ttc: null })]
    const paiements = new Map([payee('p', '2026-04-20', -300), payee('sans', '2026-04-20', -50)])
    const etat = juge({ pieces, paiements })
    expect(etat).toMatchObject({ etat: 'a_examiner', salairesNetsCentimes: 0, chargesSocialesCentimes: 30_000, elements: 1, sansMontant: 1 })
    expect(detailDeLaTaxeSurLesSalaires(etat)).toMatch(/\(et une pièce payée dans l’année sans montant lu\)/)
  })

  it('ne dit rien sans salaire dans l’année', () => {
    const etat = juge({ lignes: [mouvement({ categorie_id: 'loyer' }), mouvement({ id: 'x', date: '2027-02-01' })] })
    expect(etat).toEqual({ etat: 'aucun_salaire', annee: 2026 })
    expect(nombreDeTaxeSurLesSalaires(etat)).toBe(0)
    expect(detailDeLaTaxeSurLesSalaires(etat)).toBeUndefined()
    // Un salaire remboursé en entier dans l'année ne laisse rien à examiner.
    expect(juge({ lignes: [mouvement({}), mouvement({ id: 'r', montant: 1_500 })] })).toEqual({ etat: 'aucun_salaire', annee: 2026 })
  })
})

describe('echeancesDeLEmployeurSelonLeStatut', () => {
  const echeances = echeancesDeLEmployeur(2027)
  it('tait l’échéance d’un dossier en franchise ou redevable, la garde d’un exonéré ou d’un statut à préciser', () => {
    expect(echeancesDeLEmployeurSelonLeStatut(echeances, 'franchise')).toEqual([])
    expect(echeancesDeLEmployeurSelonLeStatut(echeances, 'redevable')).toEqual([])
    expect(echeancesDeLEmployeurSelonLeStatut(echeances, 'exonere')).toEqual(echeances)
    expect(echeancesDeLEmployeurSelonLeStatut(echeances, null)).toEqual(echeances)
    expect(echeances.map((e) => e.id)).toEqual(['ts-2502-2027'])
  })
})

describe('Filet du 01/01/2027 — la taxe sur les salaires à examiner (filet-das2#2, #3)', () => {
  it('une pièce de salaire payée dans l’année sans montant lu suffit à rendre « à examiner » (filet-das2#2)', () => {
    const sans = piece({ id: 'sans', categorie_id: 'salaires', montant_ttc: null })
    expect(juge({ pieces: [sans], paiements: new Map([payee('sans', '2026-03-31', -1_500)]) })).toEqual({
      etat: 'a_examiner', annee: 2026, salairesNetsCentimes: 0, chargesSocialesCentimes: 0, elements: 0, sansMontant: 1,
    })
    // Payée l’année d’avant : rien n’est versé en 2026.
    expect(juge({ pieces: [sans], paiements: new Map([payee('sans', '2025-12-31', -1_500)]) }))
      .toEqual({ etat: 'aucun_salaire', annee: 2026 })
  })
  it('des charges sociales (BC) seules, versées dans l’année, rendent « à examiner » (filet-das2#3)', () => {
    // 600 € TTC sous « Charges sociales sur salaires », payés en entier le 20/04/2026 : 60 000 centimes, un élément.
    expect(juge({ pieces: [piece({})], paiements: new Map([payee('p', '2026-04-20', -600)]) })).toEqual({
      etat: 'a_examiner', annee: 2026, salairesNetsCentimes: 0, chargesSocialesCentimes: 60_000, elements: 1, sansMontant: 0,
    })
  })
})
