import { describe, expect, it } from 'vitest'
import { echeancesDuChoix, phraseDesEcheancesEcartees, piecesDuChoixOrdonnees, scoreCorrespondance } from './choixALaMain'
import type { CotisationDeclaree, LigneBancaire, Piece } from './types'

// LE CHOIX À LA MAIN DE LA FICHE D'UN MOUVEMENT (lib/choixALaMain.ts ; parcours de la démonstration, 04/12/2026). Données
// fictives : un virement reçu de 60 € le 10/03/2026, un prélèvement de 100 € le 06/06/2025.

const piece = (o: Partial<Piece> & Pick<Piece, 'id'>): Piece => ({
  dossier_id: 'd', uploaded_by: null, source: 'upload', storage_path: 'd/p.pdf', nom_fichier: 'p.pdf',
  storage_hash: null, date_piece: '2026-03-09', tiers: 'Tiers fictif', montant_ht: null, montant_tva: null, montant_ttc: 60,
  devise: 'EUR', montant_devise: null, taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null,
  type_piece: 'achat', statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null,
  lisible_path: null, identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null,
  vente_hors_des_factures: false, created_at: '2026-03-09T09:00:00Z', updated_at: '2026-03-09T09:00:00Z', ...o,
})

const ligne = (o: Partial<LigneBancaire> = {}): LigneBancaire => ({
  id: 'l', dossier_id: 'd', compte_bancaire_id: 'cb-essai', date: '2026-03-10', libelle: 'VIR RECU', montant: 60, statut: 'non_rapprochee',
  piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, emprunt_id: null, emprunt_echeance: null,
  emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null,
  declaration_tva_id: null, prelevement_personnel: false, source_fichier: null, libelle_brut: null, id_externe: null,
  created_at: '2026-03-11T08:00:00Z', encaissements_de_factures: false, ...o,
})

const echeance = (o: Partial<CotisationDeclaree> & Pick<CotisationDeclaree, 'id'>): CotisationDeclaree => ({
  dossier_id: 'd', echeance: '2025-06-05', montant_appele: 100, montant_verse: null, montant_csg_crds: null, previsionnel: false,
  created_at: '2025-01-10T09:00:00Z', paiement_personnel_le: null, ...o,
})

const montantTtc = (p: Piece) => p.montant_ttc

describe('les pièces du choix à la main : le sens du mouvement d’abord, aucune retirée', () => {
  it('sur un crédit, la recette et l’avoir d’achat passent devant la dépense du même montant, qui reste offerte', () => {
    const credit = ligne()
    const depense = piece({ id: 'depense', date_piece: '2026-03-10' })
    const recette = piece({ id: 'recette', type_piece: 'vente', date_piece: '2026-02-01' })
    const avoir = piece({ id: 'avoir', montant_ttc: -60, date_piece: '2026-02-15' })
    const autreRecette = piece({ id: 'recette-180', type_piece: 'vente', montant_ttc: 180, date_piece: '2026-03-10' })
    const ordre = piecesDuChoixOrdonnees([depense, autreRecette, recette, avoir], credit, montantTtc).map((p) => p.id)
    // Du sens du crédit : le même montant d'abord (l'avoir, plus proche, puis la recette), puis l'autre recette ; la dépense
    // de l'autre sens en dernier, bien qu'elle ait le montant ET la date.
    expect(ordre).toEqual(['avoir', 'recette', 'recette-180', 'depense'])
  })

  it('sur un débit, la reprise d’une dépense rejetée (REJET-Q1) reste en tête par son reste', () => {
    const reprise = ligne({ montant: -1200, date: '2026-01-05' })
    const prime = piece({ id: 'prime', montant_ttc: 1200, date_piece: '2025-12-01' })
    const vente = piece({ id: 'vente', type_piece: 'vente', montant_ttc: 1200, date_piece: '2026-01-05' })
    expect(piecesDuChoixOrdonnees([vente, prime], reprise, montantTtc).map((p) => p.id)).toEqual(['prime', 'vente'])
  })

  it('le score : le montant identique avant la date, en valeur absolue', () => {
    expect(scoreCorrespondance(-60, '2026-03-10', ligne())).toBe(0)
    expect(scoreCorrespondance(60, '2026-03-13', ligne())).toBe(3)
    expect(scoreCorrespondance(61, '2026-03-10', ligne())).toBe(1_000_000)
    expect(scoreCorrespondance(null, null, ligne())).toBeGreaterThan(1_000_000)
  })

  // En CENTIMES ENTIERS, comme `aUnCentimePres` (lib/appariementBanque.ts) : comparé en virgule flottante (|a − b| ≤ 0,01), un
  // centime d'écart passait pour 12,34 contre 12,35 et pas pour 100,00 contre 100,01 — la pièce que « Tout rapprocher » et la
  // fiche proposent tombait alors derrière toutes les pièces du choix à la main d'un autre montant (relecture adverse du 12/12/2026).
  it('le score : un centime d’écart vaut le même montant, quel que soit le montant', () => {
    for (const [ref, mouvement] of [[100, -100.01], [100.01, -100], [12.34, -12.35], [0.1 + 0.2, -0.3], [1234.56, -1234.57]]) {
      expect(scoreCorrespondance(ref, '2026-03-10', ligne({ montant: mouvement })), `${ref} / ${mouvement}`).toBe(0)
    }
    for (const [ref, mouvement] of [[100, -100.02], [12.34, -12.36], [99.99, -100.01]]) {
      expect(scoreCorrespondance(ref, '2026-03-10', ligne({ montant: mouvement })), `${ref} / ${mouvement}`).toBe(1_000_000)
    }
  })
})

describe('les échéances du choix à la main : celles que la base pourrait rapprocher de ce mouvement', () => {
  const prelevement = ligne({ montant: -100, date: '2025-06-06' })

  it('sur un prélèvement : l’appel, jamais une échéance de zéro euro, un remboursement, ni une payée depuis le compte personnel', () => {
    const cotisations = [
      echeance({ id: 'loin', echeance: '2025-01-05' }),
      echeance({ id: 'appel', echeance: '2025-06-05' }),
      echeance({ id: 'previsionnelle-nulle', montant_appele: 0, previsionnel: true }),
      echeance({ id: 'remboursement', montant_appele: -100 }),
      echeance({ id: 'personnelle', paiement_personnel_le: '2025-06-01' }),
      echeance({ id: 'versee', montant_appele: 0, montant_verse: 100, echeance: '2025-06-04' }),
      echeance({ id: 'deja', echeance: '2025-06-06' }),
    ]
    const choix = echeancesDuChoix(cotisations, new Set(['deja']), prelevement)
    // L'appel de zéro euro dont le versement est saisi s'offre : la base lit le versement.
    expect(choix.offertes.map((c) => c.id)).toEqual(['appel', 'versee', 'loin'])
    // La rapprochée d'un autre mouvement ne se compte pas parmi les écartées : elle a sa phrase à elle.
    expect(choix.ecartees).toBe(3)
  })

  it('sur un encaissement : le remboursement seul', () => {
    const encaissement = ligne({ montant: 100, date: '2025-06-06' })
    const choix = echeancesDuChoix([echeance({ id: 'appel' }), echeance({ id: 'remboursement', montant_appele: -100 })], new Set(), encaissement)
    expect(choix.offertes.map((c) => c.id)).toEqual(['remboursement'])
    expect(choix.ecartees).toBe(1)
  })

  it('la phrase : rien quand rien n’est écarté ; accordée, et l’autre sens selon le mouvement', () => {
    expect(phraseDesEcheancesEcartees(0, prelevement)).toBeNull()
    expect(phraseDesEcheancesEcartees(1, ligne({ montant: 60 }))).toBe(
      '1 échéance de cotisation non rapprochée ne s’offre pas ici : la base ne rapproche de ce mouvement ni une échéance de '
      + 'zéro euro, ni un appel de cotisation, ni une échéance payée depuis le compte personnel.')
    expect(phraseDesEcheancesEcartees(3, prelevement)).toBe(
      '3 échéances de cotisation non rapprochées ne s’offrent pas ici : la base ne rapproche de ce mouvement ni une échéance de '
      + 'zéro euro, ni un remboursement, ni une échéance payée depuis le compte personnel.')
  })
})
