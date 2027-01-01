import { describe, expect, it } from 'vitest'
import { acquisitionsDesBiens } from './amortissements'
import {
  biensReprisPayesApresLOuverture, detailDesBiensReprisPayesApresLOuverture, type BienDuRegistre, type MouvementDuBienRepris,
  MESSAGE_DES_BIENS_REPRIS_PAYES_APRES_L_OUVERTURE, MESSAGE_DES_BIENS_REPRIS_PAYES_RETENUS, messageDesBiensReprisSansDette,
} from './biensReprisPayesApresLOuverture'
import { piecesAComptabiliser } from './ecritures'
import { SANS_FACTURE_SOURCE } from '../test/ventesFacturees'
import { mouvementsRapprochesSansContrepartie } from './rapprochesSansContrepartie'
import type { Categorie, Piece } from './types'

// Un dossier repris au 01/01/2026 : un fauteuil acquis le 15/12/2025 (dans la balance reprise), sa facture payée le 20/01/2026.
const OUVERTURE = '2026-01-01'
const FAUTEUIL: BienDuRegistre = { id: 'i1', piece_id: 'p1', date_acquisition: '2025-12-15', libelle: 'Fauteuil' }
const mouvement = (o: Partial<MouvementDuBienRepris> = {}): MouvementDuBienRepris =>
  ({ id: 'l1', date: '2026-01-20', montant: -1200, statut: 'rapprochee', piece_id: 'p1', ...o })
const juger = (lignes: MouvementDuBienRepris[], o: { ouverture?: string | null; immobilisations?: BienDuRegistre[]; annee?: number } = {}) =>
  biensReprisPayesApresLOuverture({
    lignes, immobilisations: o.immobilisations ?? [FAUTEUIL], ouverture: o.ouverture === undefined ? OUVERTURE : o.ouverture, annee: o.annee ?? 2026,
  }).map((c) => c.mouvement.id)

describe('biensReprisPayesApresLOuverture', () => {
  it('dit le mouvement de l’exercice rapproché de la facture d’un bien repris', () => {
    expect(juger([mouvement()])).toEqual(['l1'])
  })
  it('se tait hors de son cas', () => {
    expect(juger([mouvement({ date: '2025-12-20' })], { annee: 2025 })).toEqual([]) // avant l'ouverture : dans les comptes repris
    expect(juger([mouvement({ date: '2027-01-05' })])).toEqual([]) // un autre exercice
    expect(juger([mouvement({ statut: 'non_rapprochee' })])).toEqual([])
    expect(juger([mouvement({ montant: 0 })])).toEqual([])
    expect(juger([mouvement({ piece_id: 'p2' })])).toEqual([])
    expect(juger([mouvement()], { ouverture: null })).toEqual([]) // un dossier qui n'est pas repris : aucun bien repris
    expect(juger([mouvement()], { immobilisations: [{ ...FAUTEUIL, date_acquisition: '2026-01-01' }] })).toEqual([]) // acquis à l'ouverture : il s'écrit
  })
  it('range les cas par date, et nomme le mouvement, le bien et son acquisition', () => {
    const cas = biensReprisPayesApresLOuverture({
      lignes: [mouvement({ id: 'l2', date: '2026-03-01', montant: -300 }), mouvement()], immobilisations: [FAUTEUIL], ouverture: OUVERTURE, annee: 2026,
    })
    expect(cas.map((c) => c.mouvement.id)).toEqual(['l1', 'l2'])
    expect(detailDesBiensReprisPayesApresLOuverture(cas.slice(0, 1)))
      .toMatch(/^le mouvement du 20\/01\/2026 \(1\s200,00\s€\), rapproché de la facture de « Fauteuil », acquis le 15\/12\/2025\. Dans Banque/)
  })
})

// CE QUI EST ÉTABLI : aucun autre contrôle de l'écran ne voit ce mouvement.
describe('le bien repris payé après l’ouverture, devant les autres contrôles', () => {
  const ACHATS: Categorie = { id: 'c1', dossier_id: null, code: 'a', libelle: 'Achats', ordre: 1, compte_comptable: '606100', poste_2035: 'Achats' }
  const piece = { id: 'p1', statut: 'validee', montant_ttc: 1200, categorie_id: 'c1', facture_id: null } as unknown as Piece
  const acquisitions = acquisitionsDesBiens([{ piece_id: 'p1', nature_id: 'n1', date_acquisition: '2025-12-15' }],
    [{ id: 'n1', compte_immobilisation: '218300' }], OUVERTURE)
  it('la génération n’en écrit rien : la pièce sort des pièces à comptabiliser', () => {
    expect(acquisitions.get('p1')).toEqual({ compte: null, motif: 'repris' })
    expect(piecesAComptabiliser([piece], [ACHATS], acquisitions, SANS_FACTURE_SOURCE)).toEqual([])
  })
  it('l’attention `rapproches-sans-contrepartie` se tait : elle ne juge que les pièces à comptabiliser', () => {
    const aComptabiliser = piecesAComptabiliser([piece], [ACHATS], acquisitions, SANS_FACTURE_SOURCE).map((x) => x.piece)
    const lignes = [mouvement()]
    expect(mouvementsRapprochesSansContrepartie({
      lignes, pieces: aComptabiliser, ecritures: [], exemplaires: new Set(), retenues: new Set(), frontiere: null,
    })).toEqual([])
    // Le même mouvement, la pièce comptée : elle le dirait — et renverrait à « Générer », qui n'y écrit rien.
    expect(mouvementsRapprochesSansContrepartie({
      lignes, pieces: [piece], ecritures: [], exemplaires: new Set(), retenues: new Set(), frontiere: null,
    }).map((l) => l.id)).toEqual(['l1'])
  })
})

// scen-bien-repris#2 (relecture du 01/01/2027) : un bien repris sorti du registre ne change plus de date d'acquisition
// (`garder_bien_sorti`, 20261210150542_biens_sortis_figes.sql : « retirer d'abord sa sortie, puis la ressaisir ») — chaque remède qui
// propose de corriger cette date le dit, pour qu'un bien déjà sorti ne renvoie pas le cabinet vers un refus.
describe('le remède de la date d’acquisition d’un bien repris sorti', () => {
  it.each([
    ['le préalable bloquant', MESSAGE_DES_BIENS_REPRIS_PAYES_RETENUS],
    ['l’avertissement sans dette reprise', messageDesBiensReprisSansDette('404000')],
    ['l’avertissement, drapeau baissé', MESSAGE_DES_BIENS_REPRIS_PAYES_APRES_L_OUVERTURE],
  ])('%s dit de retirer d’abord la sortie', (_nom, message) => {
    expect(message).toContain("si la date d'acquisition du registre est fausse, la corriger (Immobilisations ; un bien sorti du "
      + "registre : retirer d'abord sa sortie, corriger la date, puis la ressaisir)")
  })
})

describe('Filet du 01/01/2027 — les bornes de l’exercice jugé (filet-attentions-exercice#4)', () => {
  it('un mouvement d’après l’ouverture mais d’un exercice antérieur à celui qui se juge ne se dit pas', () => {
    // Ouverture au 01/01/2026 ; le paiement du 10/03/2026 appartient à 2026, pas à 2027.
    expect(juger([mouvement({ date: '2026-03-10' })], { annee: 2027 })).toEqual([])
  })
  it('le paiement du jour même de l’ouverture se dit', () => {
    expect(juger([mouvement({ date: '2026-01-01' })])).toEqual(['l1'])
  })
})
