import { describe, expect, it } from 'vitest'
import * as A from './analyseClient'
import type { LigneDeProvenance } from './analyseClient'
import { motsDuCabinet } from './espaceVentes'
import type { LigneDeFacture, PartLue } from './encaissementsFactures'
import type { EncaissementDesVentes, ListesDesVentes } from './tuilesVentes'
import { factureFigee } from '../test/mentionsFigees'
import type { FactureEmise } from './types'

// « MON ANALYSE » (étape B9a) : chaque chiffre d'une liste lue en entier, muet sinon ; les avoirs déduits, les brouillons
// écartés ; le reste dû du registre, avoirs crédités ; le CSV des autres exports. Des jeux d'essai FICTIFS.

const AUJOURDHUI = '2026-11-06'

function facture(o: Partial<FactureEmise>): FactureEmise {
  return factureFigee({ date_emission: '2026-11-02', date_echeance: null, montant_ht: 100, montant_tva: 20, montant_ttc: 120, ...o })
}
const ligne = (o: Partial<LigneDeFacture>): LigneDeFacture => ({
  facture_id: 'f1', ordre: 1, designation: 'Prestation', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20, ...o,
})
const encaissement = (o: Partial<EncaissementDesVentes>): EncaissementDesVentes => ({
  id: 'e1', dossier_id: 'd1', facture_id: 'f1', montant: 120, ligne_bancaire_id: null, annule_id: null, retire_le: null,
  date_encaissement: '2026-11-03', moyen: 'virement', cree_par: null, cree_le: '2026-11-03T10:00:00Z', ...o,
})
const part = (o: Partial<PartLue>): PartLue => ({ encaissement_id: 'e1', taux: 20, montant: 120, ...o })
function listes(o: Partial<ListesDesVentes>): ListesDesVentes {
  return {
    factures: [], facturesIncompletes: null, transmissions: [], transmissionsIncompletes: null, lignes: [], encaissements: [],
    parts: [], encaissementsIncomplets: null, declarations: [], evenementsSuperpdp: [], declarationsIncompletes: null,
    statutsLus: [], statutsIncomplets: null, ...o,
  }
}
const provenance = (o: Partial<LigneDeProvenance>): LigneDeProvenance => ({
  id: 'l1', facture_id: 'f1', ordre: 1, designation: 'Prestation', quantite: 1, prix_unitaire_ht: 100, reprise_facture_id: null,
  article_id: null, reference: null, ...o,
})

describe('qui voit « Mon analyse »', () => {
  it('avec « Mes ventes » ou « Ma banque », jamais sans les deux', () => {
    expect(A.monAnalyseOuverte(true, false)).toBe(true)
    expect(A.monAnalyseOuverte(false, true)).toBe(true)
    expect(A.monAnalyseOuverte(false, false)).toBe(false)
  })
})

describe('le chiffre d’affaires facturé', () => {
  const lues = listes({
    factures: [
      facture({ id: 'f1', date_emission: '2026-11-02', montant_ht: 1000 }),
      facture({ id: 'a1', type: 'avoir', facture_origine_id: 'f1', date_emission: '2026-11-04', montant_ht: -200 }),
      facture({ id: 'f2', date_emission: '2026-03-10', montant_ht: 500.1 }),
      facture({ id: 'b1', statut: 'brouillon', numero: null, date_emission: '2026-11-05', montant_ht: 9999 }),
      facture({ id: 'f3', date_emission: '2025-11-03', montant_ht: 400 }),
      // Après le même jour de l’an passé : hors de la période comparable.
      facture({ id: 'f5', date_emission: '2025-11-20', montant_ht: 3000 }),
      facture({ id: 'f4', date_emission: '2025-12-20', montant_ht: 7000 }),
    ],
  })

  it('du mois et cumulé depuis janvier, avoirs déduits, brouillons écartés, comparés à la même période de l’an passé', () => {
    const ca = A.chiffreDAffairesFacture(lues, AUJOURDHUI)
    expect(ca).toEqual({
      etat: 'lu',
      // Le 6 novembre contre le 6 novembre : la facture du 20/11/2025 n'est pas dans la période comparable.
      mois: { libelle: 'du 1er au 6 novembre 2026', centimes: 80000, libelleN1: 'du 1er au 6 novembre 2025', n1Centimes: 40000 },
      // Décembre 2025 n'est pas dans la même période que janvier à novembre 2026.
      cumul: { libelle: 'du 1er janvier au 6 novembre 2026', centimes: 130010, libelleN1: 'du 1er janvier au 6 novembre 2025', n1Centimes: 40000 },
    })
    expect(A.variation({ centimes: 80000, n1Centimes: 40000 })).toBe('+100 %')
    expect(A.variation({ centimes: 30000, n1Centimes: 40000 })).toBe('−25 %')
    expect(A.variation({ centimes: 30000, n1Centimes: 0 })).toBeNull()
  })

  it('muet, avec son motif, sur des factures lues en partie : jamais « 0 »', () => {
    expect(A.chiffreDAffairesFacture({ ...lues, facturesIncompletes: '500 lignes sur 900' }, AUJOURDHUI))
      .toEqual({ etat: 'muet', motif: '500 lignes sur 900' })
  })

  it('en janvier, le cumul est le mois', () => {
    const ca = A.chiffreDAffairesFacture(lues, '2026-01-15')
    expect(ca.etat === 'lu' && ca.cumul.libelle).toBe('du 1er au 15 janvier 2026')
    expect(ca.etat === 'lu' && ca.cumul.libelle === ca.mois.libelle).toBe(true)
  })

  // Vu au téléphone le 14/01/2027 : le mois à peine commencé se comparait à janvier 2026 entier, d'où « −100 % ».
  describe('des périodes comparables, bornes comprises', () => {
    const janvier = listes({
      factures: [
        facture({ id: 'j1', date_emission: '2026-01-01', montant_ht: 100 }),
        facture({ id: 'j2', date_emission: '2026-01-14', montant_ht: 200 }),
        facture({ id: 'j3', date_emission: '2026-01-15', montant_ht: 400 }),
        facture({ id: 'j4', date_emission: '2026-01-31', montant_ht: 800 }),
        // Décembre de l'année d'avant n'entre jamais dans janvier.
        facture({ id: 'd1', date_emission: '2025-12-31', montant_ht: 5000 }),
        facture({ id: 'd2', date_emission: '2026-12-31', montant_ht: 6000 }),
        facture({ id: 'k1', date_emission: '2027-01-01', montant_ht: 10 }),
        facture({ id: 'k2', date_emission: '2027-01-14', montant_ht: 20 }),
      ],
    })
    const lu = (aujourdHui: string, l = janvier) => {
      const ca = A.chiffreDAffairesFacture(l, aujourdHui)
      if (ca.etat !== 'lu') throw new Error('muet')
      return ca
    }

    it('le 14 janvier contre le 14 janvier de l’an passé, jamais contre janvier entier', () => {
      const { mois, cumul } = lu('2027-01-14')
      expect(mois).toEqual({ libelle: 'du 1er au 14 janvier 2027', centimes: 3000, libelleN1: 'du 1er au 14 janvier 2026', n1Centimes: 30000 })
      expect(cumul).toEqual(mois)
      expect(A.variation(mois)).toBe('−90 %')
    })

    it('le 1er du mois : ce seul jour, des deux côtés', () => {
      const { mois } = lu('2027-01-01')
      expect(mois).toEqual({ libelle: 'le 1er janvier 2027', centimes: 1000, libelleN1: 'le 1er janvier 2026', n1Centimes: 10000 })
    })

    it('le dernier jour du mois : le mois entier, des deux côtés', () => {
      const { mois } = lu('2027-01-31')
      expect(mois).toEqual({ libelle: 'janvier 2027', centimes: 3000, libelleN1: 'janvier 2026', n1Centimes: 150000 })
    })

    it('le 31 décembre : l’année entière, décembre compris, contre l’année d’avant entière', () => {
      const { mois, cumul } = lu('2026-12-31')
      expect(mois).toEqual({ libelle: 'décembre 2026', centimes: 600000, libelleN1: 'décembre 2025', n1Centimes: 500000 })
      expect(cumul).toEqual({ libelle: 'de janvier à décembre 2026', centimes: 750000, libelleN1: 'de janvier à décembre 2025', n1Centimes: 500000 })
    })

    it('février : le 28 d’une année bissextile n’est pas le dernier jour ; le 28/02/2029 compte le 29/02/2028', () => {
      const fevrier = listes({
        factures: [
          facture({ id: 'p1', date_emission: '2027-02-28', montant_ht: 100 }),
          facture({ id: 'p2', date_emission: '2028-02-28', montant_ht: 200 }),
          facture({ id: 'p3', date_emission: '2028-02-29', montant_ht: 400 }),
          facture({ id: 'p4', date_emission: '2029-02-28', montant_ht: 800 }),
        ],
      })
      expect(lu('2028-02-28', fevrier).mois).toEqual({ libelle: 'du 1er au 28 février 2028', centimes: 20000, libelleN1: 'du 1er au 28 février 2027', n1Centimes: 10000 })
      expect(lu('2028-02-29', fevrier).mois).toEqual({ libelle: 'février 2028', centimes: 60000, libelleN1: 'février 2027', n1Centimes: 10000 })
      expect(lu('2029-02-28', fevrier).mois).toEqual({ libelle: 'février 2029', centimes: 80000, libelleN1: 'février 2028', n1Centimes: 60000 })
    })
  })
})

describe('ce que tes clients te doivent', () => {
  const lues = (o: Partial<ListesDesVentes> = {}) => listes({
    factures: [
      // En retard : échéance passée, rien encaissé.
      facture({ id: 'f1', date_echeance: '2026-10-31' }),
      // À venir : 300 TTC, encaissée de 120.
      facture({ id: 'f2', date_echeance: '2026-12-01', montant_ht: 250, montant_tva: 50, montant_ttc: 300 }),
      // Sans échéance, en partie créditée par un avoir de 20 TTC.
      facture({ id: 'f3', date_echeance: null }),
      facture({ id: 'a3', type: 'avoir', facture_origine_id: 'f3', montant_ht: -16.67, montant_tva: -3.33, montant_ttc: -20 }),
      // Encaissée en entier : ne doit rien.
      facture({ id: 'f4', date_echeance: '2026-09-30' }),
      // Un brouillon ne doit rien.
      facture({ id: 'b1', statut: 'brouillon', numero: null, date_echeance: '2026-09-30' }),
    ],
    lignes: [
      ligne({ facture_id: 'f1' }), ligne({ facture_id: 'f2', prix_unitaire_ht: 250 }), ligne({ facture_id: 'f3' }),
      ligne({ facture_id: 'f4' }), ligne({ facture_id: 'b1' }),
    ],
    encaissements: [encaissement({ id: 'e2', facture_id: 'f2' }), encaissement({ id: 'e4', facture_id: 'f4' }),
      // Un encaissement retiré ne compte pas.
      encaissement({ id: 'e1r', facture_id: 'f1', retire_le: '2026-11-04T10:00:00Z' })],
    parts: [part({ encaissement_id: 'e2' }), part({ encaissement_id: 'e4' }), part({ encaissement_id: 'e1r' })],
    ...o,
  })

  it('en retard, à venir, sans échéance et le total, du registre et des avoirs', () => {
    expect(A.creancesClients(lues(), AUJOURDHUI)).toEqual({
      etat: 'lu',
      enRetard: { nombre: 1, centimes: 12000 },
      aVenir: { nombre: 1, centimes: 18000 },
      sansEcheance: { nombre: 1, centimes: 10000 },
      total: { nombre: 3, centimes: 40000 },
    })
  })

  it('muet si les factures OU le registre ne sont pas lus en entier', () => {
    expect(A.creancesClients(lues({ encaissementsIncomplets: 'registre coupé' }), AUJOURDHUI)).toEqual({ etat: 'muet', motif: 'registre coupé' })
    expect(A.creancesClients(lues({ facturesIncompletes: 'factures coupées' }), AUJOURDHUI)).toEqual({ etat: 'muet', motif: 'factures coupées' })
  })
})

describe('les états de synthèse', () => {
  const lues = listes({
    factures: [
      facture({ id: 'f1', tiers_nom: 'Atelier Fictif', date_emission: '2026-02-01', montant_ht: 300 }),
      facture({ id: 'f2', tiers_nom: ' Atelier Fictif ', date_emission: '2026-05-01', montant_ht: 200 }),
      facture({ id: 'a2', type: 'avoir', facture_origine_id: 'f2', tiers_nom: 'Atelier Fictif', date_emission: '2026-05-03', montant_ht: -50 }),
      facture({ id: 'f3', tiers_nom: 'Boutique Essai', date_emission: '2026-05-10', montant_ht: 1000 }),
      facture({ id: 'fa', tiers_nom: 'Boutique Essai', date_emission: '2026-04-01', montant_ht: 300, acompte: true }),
      facture({ id: 'f5', tiers_nom: 'Ancien Client', date_emission: '2025-05-10', montant_ht: 70 }),
      facture({ id: 'b1', statut: 'brouillon', numero: null, tiers_nom: 'Brouillon', date_emission: '2026-05-10', montant_ht: 9 }),
    ],
  })

  it('par client : le nom de l’acheteur tel que la facture le garde, avoirs déduits, du plus fort au plus faible', () => {
    expect(A.parClient(lues, 2026)).toEqual({
      etat: 'lu', centimes: 175000,
      lignes: [
        { cle: 'Boutique Essai', libelle: 'Boutique Essai', detail: null, documents: 2, centimes: 130000 },
        { cle: 'Atelier Fictif', libelle: 'Atelier Fictif', detail: null, documents: 3, centimes: 45000 },
      ],
    })
    expect(A.parClient({ ...lues, facturesIncompletes: 'coupé' }, 2026)).toEqual({ etat: 'muet', motif: 'coupé' })
  })

  it('par article : la provenance des lignes, nommée par sa ligne la plus récente ; les acomptes et les lignes libres à part', () => {
    const lignes = {
      complete: true, motif: null,
      lignes: [
        provenance({ id: 'l1', facture_id: 'f1', article_id: 'art-1', designation: 'Séance (ancien nom)', prix_unitaire_ht: 150, quantite: 2 }),
        provenance({ id: 'l2', facture_id: 'f2', article_id: 'art-1', designation: 'Séance', reference: 'SEA-1', prix_unitaire_ht: 200 }),
        provenance({ id: 'l3', facture_id: 'a2', article_id: 'art-1', designation: 'Séance', reference: 'SEA-1', quantite: -1, prix_unitaire_ht: 50 }),
        provenance({ id: 'l4', facture_id: 'f3', article_id: null, designation: 'Travaux', prix_unitaire_ht: 1300 }),
        provenance({ id: 'l5', facture_id: 'f3', ordre: 2, designation: 'Reprise de l’acompte', quantite: -1, prix_unitaire_ht: 300, reprise_facture_id: 'fa' }),
        provenance({ id: 'l6', facture_id: 'fa', designation: 'Acompte de 30 %', prix_unitaire_ht: 300 }),
        provenance({ id: 'l7', facture_id: 'f5', article_id: 'art-1', designation: 'Vieux nom', prix_unitaire_ht: 70 }),
        provenance({ id: 'l8', facture_id: 'b1', article_id: 'art-2', prix_unitaire_ht: 9 }),
      ],
    }
    expect(A.parArticle(lues, lignes, 2026)).toEqual({
      etat: 'lu', centimes: 175000,
      lignes: [
        { cle: 'sans_article', libelle: A.SANS_ARTICLE, detail: null, documents: 1, centimes: 130000 },
        { cle: 'art-1', libelle: 'Séance', detail: 'SEA-1', documents: 3, centimes: 45000 },
        { cle: 'acomptes', libelle: A.ACOMPTES, detail: null, documents: 2, centimes: 0 },
      ],
    })
    expect(A.parArticle(lues, { ...lignes, complete: false, motif: 'lignes coupées' }, 2026)).toEqual({ etat: 'muet', motif: 'lignes coupées' })
    expect(A.parArticle(lues, { ...lignes, lignes: [provenance({ facture_id: 'inconnue' })] }, 2026).etat).toBe('muet')
  })

  it('par mois : les douze, avec ceux de l’an passé', () => {
    const mois = A.parMois(lues, 2026)
    expect(mois.etat).toBe('lu')
    if (mois.etat !== 'lu') return
    expect(mois.lignes).toHaveLength(12)
    expect(mois.lignes[4]).toEqual({ mois: '2026-05', libelle: 'mai 2026', centimes: 115000, n1Centimes: 7000 })
    expect([mois.centimes, mois.n1Centimes]).toEqual([175000, 7000])
  })

  it('les années : celles des documents validés, et l’année en cours', () => {
    expect(A.anneesDesVentes(lues.factures, AUJOURDHUI)).toEqual([2026, 2025])
    expect(A.anneesDesVentes([], AUJOURDHUI)).toEqual([2026])
  })

  it('le CSV : BOM UTF-8, point-virgule, champCsv, virgule décimale', () => {
    const clients = A.parClient(lues, 2026)
    if (clients.etat !== 'lu') throw new Error('attendu lu')
    const csv = A.csvDeLEtat('client', 2026, { ...clients, lignes: [...clients.lignes, { cle: 'x', libelle: 'Dupont; "fils"', detail: null, documents: 1, centimes: -1234 }] })
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv.slice(1).split('\r\n')).toEqual([
      'Client;Factures et avoirs;Chiffre d\'affaires HT 2026',
      'Boutique Essai;2;1300,00',
      'Atelier Fictif;3;450,00',
      '"Dupont; ""fils""";1;-12,34',
    ])
    const mois = A.parMois(lues, 2026)
    if (mois.etat !== 'lu') throw new Error('attendu lu')
    expect(A.csvParMois(2026, mois).slice(1).split('\r\n')[5]).toBe('2026-05;1150,00;70,00')
    expect(A.nomFichierDeLEtat('article', 2026)).toBe('ventes-par-article-2026.csv')
  })
})

describe('le solde d’un dossier à plusieurs comptes (relecture adverse du 12/12/2026)', () => {
  const controle = (id: string, compte: string, solde: number, au: string) =>
    ({ id, compte_bancaire_id: compte, solde_final: solde, coherent: true, periode_fin: au, created_at: `${au}T08:00:00Z` })
  const compte = (id: string, clos_le: string | null = null) =>
    ({ id, libelle: `Compte ${id}`, principal: id === 'cb1', fin_d_identifiant: null, ouvert_le: null, clos_le })
  const SANS_OBJET = { etat: 'sans_objet' } as const
  it('un seul compte : le solde de son dernier relevé contrôlé', () => {
    expect(A.soldeDeLAnalyse({ complete: true, motif: null, lignes: [controle('a', 'cb1', 10, '2026-09-30'), controle('b', 'cb1', 20, '2026-10-31')] }, SANS_OBJET))
      .toEqual({ etat: 'lu', solde: 20, au: '2026-10-31' })
    expect(A.soldeDeLAnalyse({ complete: true, motif: null, lignes: [controle('b', 'cb1', 20, '2026-10-31')] }, { etat: 'lus', comptes: [compte('cb1')] }))
      .toEqual({ etat: 'lu', solde: 20, au: '2026-10-31' })
  })
  it('deux comptes : aucun chiffre, jamais le solde d’un seul pour tous', () => {
    expect(A.soldeDeLAnalyse({ complete: true, motif: null, lignes: [controle('a', 'cb1', 10, '2026-10-31'), controle('b', 'cb2', 20, '2026-10-31')] }, SANS_OBJET))
      .toEqual({ etat: 'plusieurs_comptes' })
    expect(A.motsDuSolde({ etat: 'plusieurs_comptes' })).toBe(A.SOLDE_DE_PLUSIEURS_COMPTES)
  })
  // Le défaut qui restait : deux comptes non clos, un seul porte un relevé contrôlé — l'écran disait « Solde de ton compte » de
  // celui-là. Les comptes se lisent comme l'accueil les lit (`lireLesComptesDuClient`), et le solde se tait dès deux comptes ouverts.
  it('deux comptes ouverts dont un seul a un relevé contrôlé : aucun chiffre', () => {
    expect(A.soldeDeLAnalyse({ complete: true, motif: null, lignes: [controle('b', 'cb1', 20, '2026-10-31')] }, { etat: 'lus', comptes: [compte('cb1'), compte('cb2')] }))
      .toEqual({ etat: 'plusieurs_comptes' })
  })
  it('un second compte clos ne fait pas taire le solde du seul compte ouvert', () => {
    expect(A.soldeDeLAnalyse({ complete: true, motif: null, lignes: [controle('b', 'cb1', 20, '2026-10-31')] }, { etat: 'lus', comptes: [compte('cb1'), compte('cb2', '2026-06-30')] }))
      .toEqual({ etat: 'lu', solde: 20, au: '2026-10-31' })
  })
  it('des comptes illisibles : muet, jamais un solde sur leur silence', () => {
    expect(A.soldeDeLAnalyse({ complete: true, motif: null, lignes: [controle('b', 'cb1', 20, '2026-10-31')] }, { etat: 'illisible', motif: 'refus simulé' }))
      .toEqual({ etat: 'muet', motif: 'tes comptes bancaires n’ont pas pu être lus en entier (refus simulé)' })
  })
  it('lus en partie : muet, comme hier', () => {
    expect(A.soldeDeLAnalyse({ complete: false, motif: 'lu en partie', lignes: [] }, SANS_OBJET)).toEqual({ etat: 'muet', motif: 'lu en partie' })
  })
})

describe('l’état vide d’une année dit l’année', () => {
  it('« Pas de facture validée en 2025. », jamais « cette année » sur une année passée', () => {
    expect(A.aucuneFactureEn(2025)).toBe('Pas de facture validée en 2025.')
  })
})

describe('les mots', () => {
  it('tutoient et ne nomment aucun onglet du cabinet', () => {
    const textes = Object.values(A).filter((v): v is string => typeof v === 'string')
    textes.push(A.motsDuSolde({ etat: 'aucun_releve' }), A.motsDuSolde({ etat: 'aucun_solde_sur', releves: 2 }),
      A.motsDuSolde({ etat: 'muet', motif: 'x' }), A.motsDuSolde({ etat: 'lu', solde: 1, au: '2026-10-31' }))
    expect(textes.length).toBeGreaterThan(12)
    for (const t of textes) expect(motsDuCabinet(t), t).toEqual([])
  })
})

// ── Filet du 01/01/2027 — « Mon analyse » : une année d'avant négative n'est pas une base ────────────────────────────────
describe('Filet du 01/01/2027 — « Mon analyse »', () => {
  // filet-hausse-ca#4 : du 1er au 14 janvier 2026, un avoir seul (−300 € HT) ; du 1er au 14 janvier 2027, 1 000 € facturés.
  // L'année d'avant est négative : aucune variation, jamais « −433 % » à côté d'un chiffre en hausse.
  it('une année d’avant négative (avoirs plus forts que les factures) ne donne aucune variation', () => {
    expect(A.variation({ centimes: 100000, n1Centimes: -30000 })).toBeNull()
    const ca = A.chiffreDAffairesFacture(listes({
      factures: [
        facture({ id: 'av', type: 'avoir', facture_origine_id: 'f0', date_emission: '2026-01-10', montant_ht: -300 }),
        facture({ id: 'f1', date_emission: '2027-01-10', montant_ht: 1000 }),
      ],
    }), '2027-01-14')
    if (ca.etat !== 'lu') throw new Error(ca.etat)
    expect(ca.mois).toMatchObject({ centimes: 100000, n1Centimes: -30000 })
    expect(A.variation(ca.mois)).toBeNull()
  })
})
