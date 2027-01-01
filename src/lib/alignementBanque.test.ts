import { describe, expect, it } from 'vitest'
import {
  alignementRetenuParLaPart, alignerMontantsSurBanque, ecartAvecBanque, phraseDuMontantQuiNAPasSuivi, seuilAlignement, soldeDesPaiements,
  SEUIL_ALIGNEMENT_PLAFOND_EUR, SEUIL_ALIGNEMENT_RELATIF,
} from './alignementBanque'
import { pastillesDePaiement, piecesPayeesEnPartie, piecesPayeesPar, restesAReglerDesPieces } from './controles'
import type { PaiementDePiece, PaiementParLeReleve } from './rattachement'
import type { LigneBancaire, Piece } from './types'

// Décision du cabinet (23/09/2026) : la banque fait foi SOUS UN SEUIL, et au-delà on signale.
// Ces tests figent la frontière, parce que c'est elle qui sépare « un frais bancaire » d'« un
// paiement partiel » — et que les données ne les distinguent par rien d'autre.

function piece(o: Partial<Piece> = {}): Piece {
  return {
    id: 'p1', dossier_id: 'd1', uploaded_by: null, source: 'upload',
    storage_path: 'd1/f.pdf', nom_fichier: 'f.pdf', storage_hash: null,
    date_piece: '2026-03-10', tiers: 'Fournisseur', montant_ht: null, montant_tva: null,
    montant_ttc: 100, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2026-03-10T09:00:00Z', updated_at: '2026-03-10T09:00:00Z', ...o,
  }
}

function ligne(o: Partial<LigneBancaire> = {}): LigneBancaire {
  return {
    id: 'l1', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-03-12', montant: -100,
    libelle: 'PRLV FOURNISSEUR', libelle_brut: null, statut: 'rapprochee',
    piece_id: 'p1', cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
    created_at: '2026-03-12T09:00:00Z', encaissements_de_factures: false, ...o,
  }
}

describe('seuilAlignement', () => {
  it('est relatif sur les petits montants', () => {
    expect(seuilAlignement(100)).toBeCloseTo(2, 10)
    expect(seuilAlignement(12)).toBeCloseTo(0.24, 10)
  })

  // LE PLAFOND EST CE QUI EMPÊCHE D'AVALER UN ACOMPTE : 2 % de 5 000 € valent 100 €, largement de
  // quoi couvrir un règlement partiel — ce que le seuil ne doit jamais absorber.
  it('est plafonné sur les gros montants', () => {
    expect(seuilAlignement(5000)).toBe(SEUIL_ALIGNEMENT_PLAFOND_EUR)
    expect(seuilAlignement(250)).toBe(SEUIL_ALIGNEMENT_PLAFOND_EUR)
  })

  // La bascule exacte : au-dessus de 250 €, le plafond prend le relais du relatif.
  it('bascule du relatif au plafond au bon montant', () => {
    const bascule = SEUIL_ALIGNEMENT_PLAFOND_EUR / SEUIL_ALIGNEMENT_RELATIF
    expect(seuilAlignement(bascule - 1)).toBeLessThan(SEUIL_ALIGNEMENT_PLAFOND_EUR)
    expect(seuilAlignement(bascule + 1)).toBe(SEUIL_ALIGNEMENT_PLAFOND_EUR)
  })

  // PAS DE PLANCHER, et c'est mesuré : 2 % couvre déjà un centime dès 0,50 €.
  it('couvre un centime sur une pièce à 0,50 €', () => {
    expect(seuilAlignement(0.5)).toBeGreaterThanOrEqual(0.01)
  })
})

describe('ecartAvecBanque', () => {
  it('compare les VALEURS ABSOLUES — une pièce d’achat est positive, son mouvement négatif', () => {
    const e = ecartAvecBanque(piece({ montant_ttc: 100 }), ligne({ montant: -100.03 }))
    expect(e?.ecart).toBeCloseTo(0.03, 10)
    expect(e?.alignable).toBe(true)
  })

  it('refuse d’aligner un écart large', () => {
    const e = ecartAvecBanque(piece({ montant_ttc: 1000 }), ligne({ montant: -500 }))
    expect(e?.ecart).toBe(500)
    expect(e?.alignable).toBe(false)
  })

  // Un écart NUL n'est pas « alignable » : il n'y a rien à écrire, et le dire éviterait une écriture
  // inutile sur chaque rapprochement parfait — c'est-à-dire la quasi-totalité d'entre eux.
  it('n’aligne pas quand les montants sont identiques', () => {
    expect(ecartAvecBanque(piece({ montant_ttc: 100 }), ligne({ montant: -100 }))?.alignable).toBe(false)
  })

  it('se tait sur une pièce en devise — traitée sans seuil, ailleurs', () => {
    expect(ecartAvecBanque(piece({ devise: 'USD', montant_devise: 120 }), ligne())).toBeNull()
  })

  it('se tait quand le montant de la pièce n’a pas été lu', () => {
    expect(ecartAvecBanque(piece({ montant_ttc: null }), ligne())).toBeNull()
  })
})

describe('alignerMontantsSurBanque', () => {
  it('garde la PROPORTION de TVA que le document annonce', () => {
    const r = alignerMontantsSurBanque({ montant_ht: 100, montant_tva: 20, montant_ttc: 120 }, -120.06)
    expect(r.montant_ttc).toBeCloseTo(120.06, 10)
    expect(r.montant_tva).toBeCloseTo(20.01, 10)
    expect(r.montant_ht).toBeCloseTo(100.05, 10)
  })

  // Le SIGNE reste celui de la pièce : le reprendre de la ligne retournerait chaque montant.
  it('ne reprend pas le signe du mouvement', () => {
    expect(alignerMontantsSurBanque({ montant_ht: null, montant_tva: null, montant_ttc: 100 }, -100.5).montant_ttc)
      .toBeCloseTo(100.5, 10)
  })

  it('laisse HT et TVA intacts quand la pièce n’en porte pas', () => {
    const r = alignerMontantsSurBanque({ montant_ht: null, montant_tva: null, montant_ttc: 100 }, -100.02)
    expect(r.montant_ttc).toBeCloseTo(100.02, 10)
    expect(r.montant_tva).toBeNull()
  })

  // rapprochement-moteur#2 (relecture du 26/12/2026) : la TVA non lue, un HT égal au TTC restait l'ancien — au-dessus du TTC aligné,
  // et la 2035 d'un redevable, qui retient le HT, gardait l'ancien montant. Égal au TTC au centime, le HT le suit ; la TVA reste
  // non lue.
  it('la TVA non lue, un HT égal au TTC au centime suit le TTC aligné', () => {
    const baisse = alignerMontantsSurBanque({ montant_ht: 100, montant_tva: null, montant_ttc: 100 }, -99.98)
    expect(baisse).toEqual({ montant_ht: 99.98, montant_tva: null, montant_ttc: 99.98 })
    const hausse = alignerMontantsSurBanque({ montant_ht: 100.004, montant_tva: null, montant_ttc: 100 }, -100.02)
    expect(hausse).toEqual({ montant_ht: 100.02, montant_tva: null, montant_ttc: 100.02 })
    // Le signe de la pièce, un avoir compris.
    expect(alignerMontantsSurBanque({ montant_ht: -50, montant_tva: null, montant_ttc: -50 }, 49.99))
      .toEqual({ montant_ht: -49.99, montant_tva: null, montant_ttc: -49.99 })
  })

  // ALIGN-HT-Q1 (A), 28/12/2026 : la TVA tirée de l'écart entre le TTC et le HT du document, les trois montants alignés.
  it('la TVA non lue, un HT qui diffère du TTC : la TVA tirée du document, les trois montants alignés', () => {
    // LE CAS DU DÉFAUT : une TVA de 1 % (99 € HT, 100 € TTC), la banque à 98,50 € — sous le seuil de 2 €. Gardé, le HT restait
    // à 99 €, au-dessus du TTC aligné ; la TVA de 98,50 × 1 % = 0,985 s'arrondit à 0,99, le HT à 97,51.
    expect(alignerMontantsSurBanque({ montant_ht: 99, montant_tva: null, montant_ttc: 100 }, -98.5))
      .toEqual({ montant_ht: 97.51, montant_tva: 0.99, montant_ttc: 98.5 })
    // 2,1 % : 97,94 € HT, 100 € TTC (2,06 € de TVA), la banque à 98,20 € : 98,20 × 206 / 10 000 = 2,02292 → 2,02 €.
    expect(alignerMontantsSurBanque({ montant_ht: 97.94, montant_tva: null, montant_ttc: 100 }, -98.2))
      .toEqual({ montant_ht: 96.18, montant_tva: 2.02, montant_ttc: 98.2 })
    // 20 % : 83,33 € HT, 100 € TTC (16,67 €), la banque à 100,02 € : 100,02 × 1 667 / 10 000 = 16,673334 → 16,67 €.
    expect(alignerMontantsSurBanque({ montant_ht: 83.33, montant_tva: null, montant_ttc: 100 }, -100.02))
      .toEqual({ montant_ht: 83.35, montant_tva: 16.67, montant_ttc: 100.02 })
    // Un HT d'un centime sous le TTC : 99,98 €, 100 € TTC, la banque à 100,02 € : 100,02 × 2 / 10 000 = 0,020004 → 0,02 €.
    expect(alignerMontantsSurBanque({ montant_ht: 99.98, montant_tva: null, montant_ttc: 100 }, -100.02))
      .toEqual({ montant_ht: 100, montant_tva: 0.02, montant_ttc: 100.02 })
    // Une TVA qui s'arrondit au demi-centime vers le haut : 90 € HT, 100 € TTC, la banque à 100,05 € : 10,005 → 10,01 €.
    expect(alignerMontantsSurBanque({ montant_ht: 90, montant_tva: null, montant_ttc: 100 }, -100.05))
      .toEqual({ montant_ht: 90.04, montant_tva: 10.01, montant_ttc: 100.05 })
  })

  it('la TVA tirée du document : un avoir s’aligne comme sa facture, au signe de la pièce', () => {
    expect(alignerMontantsSurBanque({ montant_ht: -90, montant_tva: null, montant_ttc: -100 }, 100.05))
      .toEqual({ montant_ht: -90.04, montant_tva: -10.01, montant_ttc: -100.05 })
    expect(alignerMontantsSurBanque({ montant_ht: -99, montant_tva: null, montant_ttc: -100 }, 98.5))
      .toEqual({ montant_ht: -97.51, montant_tva: -0.99, montant_ttc: -98.5 })
  })

  it('la TVA tirée du document : HT plus TVA font le TTC aligné, au centime', () => {
    for (const [ht, ttc, banque] of [[99, 100, -98.5], [97.94, 100, -98.2], [83.33, 100, -100.02], [41.67, 50.01, -50.99]] as const) {
      const r = alignerMontantsSurBanque({ montant_ht: ht, montant_tva: null, montant_ttc: ttc }, banque)
      expect(Math.round((r.montant_ht ?? 0) * 100) + Math.round((r.montant_tva ?? 0) * 100)).toBe(Math.round(Math.abs(banque) * 100))
      expect(r.montant_ht ?? 0).toBeLessThanOrEqual(r.montant_ttc ?? 0)
    }
  })

  // Un document qui ne se lit pas ne dit aucune TVA : son HT reste le sien, la TVA reste non lue.
  it('la TVA non lue, un HT au-dessus de son TTC ou de l’autre signe reste celui du document', () => {
    expect(alignerMontantsSurBanque({ montant_ht: 101, montant_tva: null, montant_ttc: 100 }, -100.02))
      .toEqual({ montant_ht: 101, montant_tva: null, montant_ttc: 100.02 })
    expect(alignerMontantsSurBanque({ montant_ht: -10, montant_tva: null, montant_ttc: 100 }, -100.02))
      .toEqual({ montant_ht: -10, montant_tva: null, montant_ttc: 100.02 })
    expect(alignerMontantsSurBanque({ montant_ht: -101, montant_tva: null, montant_ttc: -100 }, 100.02))
      .toEqual({ montant_ht: -101, montant_tva: null, montant_ttc: -100.02 })
  })
})

// Un paiement de la pièce : un mouvement rapproché, ou la part d'un virement groupé.
function paiement(montant: number, id = `m${montant}`, origine: PaiementParLeReleve['origine'] = 'rapprochement'): PaiementDePiece {
  return { id, date: '2026-03-12', montant, origine }
}

describe('soldeDesPaiements', () => {
  it('dit ce qui reste à payer, au centime', () => {
    expect(soldeDesPaiements(piece({ montant_ttc: 1000 }), [paiement(-500)]))
      .toEqual({ montantPiece: 1000, paye: 500, reste: 500, seuil: 5 })
  })

  // LE CAS QUI A FAIT ÉCRIRE CETTE FONCTION : deux paiements dont aucun ne fait la pièce, et qui la règlent ensemble.
  it('somme tous les paiements de la pièce — rapprochements et parts de virements groupés', () => {
    const s = soldeDesPaiements(piece({ montant_ttc: 1000 }), [paiement(-500), paiement(-500, 'g1', 'groupe')])
    expect(s?.reste).toBe(0)
    expect(s?.paye).toBe(1000)
  })

  it('dit un trop-payé par un reste négatif', () => {
    expect(soldeDesPaiements(piece({ montant_ttc: 100 }), [paiement(-100), paiement(-30)])?.reste).toBe(-30)
  })

  // En centimes entiers : sommés en flottants, 0,10 + 0,20 font 0,30000000000000004, et une pièce de 0,30 € réglée
  // par ses deux paiements garderait un reste qui n'existe pas.
  it('compte en centimes, pas en flottants', () => {
    expect(soldeDesPaiements(piece({ montant_ttc: 0.3 }), [paiement(-0.1), paiement(-0.2)])?.reste).toBe(0)
  })

  it('compare les valeurs absolues — un avoir est négatif, son remboursement positif', () => {
    expect(soldeDesPaiements(piece({ montant_ttc: -200 }), [paiement(150)])?.reste).toBe(50)
  })

  it('se tait sur une pièce sans paiement, en devise, ou dont le montant n’a pas été lu', () => {
    expect(soldeDesPaiements(piece({ montant_ttc: 1000 }), [])).toBeNull()
    expect(soldeDesPaiements(piece({ devise: 'USD', montant_devise: 120 }), [paiement(-50)])).toBeNull()
    expect(soldeDesPaiements(piece({ montant_ttc: null }), [paiement(-50)])).toBeNull()
  })

  // Le seuil est celui de l'alignement, sur le montant de la pièce — pas sur ce qui a été payé.
  it('porte le seuil de la pièce', () => {
    expect(soldeDesPaiements(piece({ montant_ttc: 100 }), [paiement(-10)])?.seuil).toBeCloseTo(2, 10)
  })
})

describe('piecesPayeesEnPartie', () => {
  const paiements = (...p: [string, PaiementDePiece[]][]) => new Map(p)

  it('signale une pièce dont les paiements laissent un reste au-delà du seuil', () => {
    const r = piecesPayeesEnPartie([piece({ montant_ttc: 1000 })], paiements(['p1', [paiement(-500)]]), 'tresorerie')
    expect(r).toEqual([{ piece: expect.objectContaining({ id: 'p1' }), paye: 500, reste: 500 }])
  })

  // L'ANCIEN CONTRÔLE comparait chaque mouvement à la pièce : ici, deux écarts de 500 € sur une pièce réglée.
  it('se tait sur une pièce réglée en plusieurs paiements', () => {
    expect(piecesPayeesEnPartie(
      [piece({ montant_ttc: 1000 })], paiements(['p1', [paiement(-500), paiement(-500, 'g1', 'groupe')]]), 'tresorerie',
    )).toEqual([])
  })

  // GARDE SYMÉTRIQUE — sans elle, « le contrôle signale » serait satisfait par un contrôle qui signale TOUTE pièce
  // payée, donc par un écran rouge en permanence. Et la borne : un reste égal au seuil est un frais, pas un reste.
  it('se tait sur un reste absorbé par le seuil, et sur un paiement exact', () => {
    expect(piecesPayeesEnPartie([piece({ montant_ttc: 100 })], paiements(['p1', [paiement(-98)]]), 'tresorerie')).toEqual([])
    expect(piecesPayeesEnPartie([piece({ montant_ttc: 100 })], paiements(['p1', [paiement(-100)]]), 'tresorerie')).toEqual([])
    expect(piecesPayeesEnPartie([piece({ montant_ttc: 100 })], paiements(['p1', [paiement(-97.99)]]), 'tresorerie')).toHaveLength(1)
  })

  // Un trop-payé n'est pas un paiement partiel : il a son propre contrôle, `piecesPayeesEnTrop`.
  it('se tait sur un trop-payé', () => {
    expect(piecesPayeesEnPartie([piece({ montant_ttc: 100 })], paiements(['p1', [paiement(-150)]]), 'tresorerie')).toEqual([])
  })

  it('se tait sur une pièce sans paiement', () => {
    expect(piecesPayeesEnPartie([piece({ montant_ttc: 1000 })], paiements(), 'tresorerie')).toEqual([])
  })

  // En engagement, le reste d'une facture payée en partie est une dette qui court encore, au 401 ou au 411.
  it('se tait en engagement', () => {
    expect(piecesPayeesEnPartie([piece({ montant_ttc: 1000 })], paiements(['p1', [paiement(-500)]]), 'engagement')).toEqual([])
  })

  // Une pièce hors du jeu fourni est un ARTEFACT DE FILTRAGE, pas une anomalie — la règle de `rupturesPisteAudit`.
  it('ne regarde que les pièces fournies', () => {
    expect(piecesPayeesEnPartie([piece({ id: 'p2' })], paiements(['p1', [paiement(-5)]]), 'tresorerie')).toEqual([])
  })
})

// CE QU'UN SECOND PAIEMENT PEUT ENCORE RÉGLER (ligne 26) : la fiche d'un mouvement offre la pièce au choix pour son reste.
// Les mêmes paiements et le même seuil que `piecesPayeesEnPartie`, dans les DEUX modèles : en engagement aussi, le
// solde d'une facture règle la dette qui court au 401.
describe('restesAReglerDesPieces', () => {
  const paiements = (...p: [string, PaiementDePiece[]][]) => new Map(p)

  it('rend le reste d’une pièce payée en partie, au centime', () => {
    expect(restesAReglerDesPieces([piece({ montant_ttc: 1000 })], paiements(['p1', [paiement(-300)]]))).toEqual(new Map([['p1', 700]]))
    // Trois paiements de 0,10 € : en flottants, 0,1 + 0,1 + 0,1 ne fait pas 0,3.
    const centimes = paiements(['p1', [paiement(-0.1, 'a'), paiement(-0.1, 'b'), paiement(-0.1, 'c')]])
    expect(restesAReglerDesPieces([piece({ montant_ttc: 10 })], centimes)).toEqual(new Map([['p1', 9.7]]))
  })

  it('réunit les paiements d’une pièce, rapprochements et parts de virements groupés', () => {
    expect(restesAReglerDesPieces([piece({ montant_ttc: 1000 })], paiements(['p1', [paiement(-300), paiement(-200, 'g1', 'groupe')]])))
      .toEqual(new Map([['p1', 500]]))
  })

  // GARDES SYMÉTRIQUES : rien n'est offert d'une pièce qui n'attend plus de second paiement — sans paiement (elle s'offre
  // comme toute pièce), réglée au seuil près, payée de trop, en devise (son montant en euros n'est qu'un provisoire) ou
  // sans montant lu.
  it('ne rend rien d’une pièce qui n’attend pas de second paiement', () => {
    expect(restesAReglerDesPieces([piece({ montant_ttc: 1000 })], paiements())).toEqual(new Map())
    expect(restesAReglerDesPieces([piece({ montant_ttc: 100 })], paiements(['p1', [paiement(-98)]]))).toEqual(new Map())
    expect(restesAReglerDesPieces([piece({ montant_ttc: 100 })], paiements(['p1', [paiement(-150)]]))).toEqual(new Map())
    expect(restesAReglerDesPieces([piece({ montant_ttc: 100, devise: 'USD' })], paiements(['p1', [paiement(-30)]]))).toEqual(new Map())
    expect(restesAReglerDesPieces([piece({ montant_ttc: null })], paiements(['p1', [paiement(-30)]]))).toEqual(new Map())
    // Un reste qui dépasse le seuil d'un centime, lui, s'offre.
    expect(restesAReglerDesPieces([piece({ montant_ttc: 100 })], paiements(['p1', [paiement(-97.99)]]))).toEqual(new Map([['p1', 2.01]]))
  })
})

describe('piecesPayeesPar', () => {
  it('rend la pièce d’un rapprochement, et les pièces des parts d’un virement groupé', () => {
    expect(piecesPayeesPar(ligne(), [])).toEqual(['p1'])
    expect(piecesPayeesPar(ligne({ piece_id: null, reglement_groupe: true }), [{ piece_id: 'pa' }, { piece_id: null }, { piece_id: 'pb' }]))
      .toEqual(['pa', 'pb'])
  })

  // Un virement groupé ne porte pas de pièce lui-même : sans ses parts, il n'en paie aucune.
  it('ne prend pas la pièce de la ligne pour un virement groupé', () => {
    expect(piecesPayeesPar(ligne({ reglement_groupe: true }), [{ piece_id: 'pa' }])).toEqual(['pa'])
  })

  it('ne rend rien d’un mouvement qui n’est pas rapproché', () => {
    expect(piecesPayeesPar(ligne({ statut: 'non_rapprochee' }), [])).toEqual([])
    expect(piecesPayeesPar(ligne({ statut: 'non_rapprochee', reglement_groupe: true }), [{ piece_id: 'pa' }])).toEqual([])
  })
})

describe('pastillesDePaiement', () => {
  const restes = new Map([['pa', 500], ['pb', 20]])
  const enTrop = new Map([['pc', 30], ['pd', 7]])
  // `formatMoney` sépare le montant de « € » par une espace insécable : les attentes s'écrivent avec une espace.
  const pastillesDePaiementLisibles = (...a: Parameters<typeof pastillesDePaiement>) =>
    pastillesDePaiement(...a).map((t) => t.replace(/\s/g, ' '))

  it('nomme le reste et le trop-payé de la pièce d’un rapprochement', () => {
    expect(pastillesDePaiementLisibles(['pa'], restes, enTrop, false)).toEqual(['Reste 500,00 € à payer sur la pièce'])
    expect(pastillesDePaiementLisibles(['pc'], restes, enTrop, false)).toEqual(['Pièce payée 30,00 € de trop'])
  })

  // Sur un virement qui règle plusieurs pièces : une pastille par sorte d'écart, qui dit combien sont concernées.
  it('compte les pièces d’un virement groupé', () => {
    expect(pastillesDePaiementLisibles(['pa', 'px'], restes, enTrop, true)).toEqual(['Reste 500,00 € à payer sur une pièce'])
    expect(pastillesDePaiementLisibles(['pa', 'pb', 'pc'], restes, enTrop, true)).toEqual(['Reste à payer sur 2 pièces', 'Une pièce payée 30,00 € de trop'])
    expect(pastillesDePaiementLisibles(['pc', 'pd'], restes, enTrop, true)).toEqual(['2 pièces payées de trop'])
  })

  it('se tait sur des pièces réglées', () => {
    expect(pastillesDePaiementLisibles(['px', 'py'], restes, enTrop, true)).toEqual([])
    expect(pastillesDePaiementLisibles([], restes, enTrop, false)).toEqual([])
  })
})

// sql-15#1 : la pièce qui porte une part personnelle garde son TTC ; la fiche le dit quand ce mouvement l'aurait aligné.
describe('alignementRetenuParLaPart', () => {
  const base = { devise: 'EUR', montant_devise: null, montant_ttc: 45.9, part_personnelle_raison: 'usage_mixte' as const }
  it('en euros, sous le seuil seulement', () => {
    expect(alignementRetenuParLaPart(base, { montant: -45.93 })).toBe(true)
    expect(alignementRetenuParLaPart(base, { montant: -45.9 })).toBe(false)
    expect(alignementRetenuParLaPart(base, { montant: -20 })).toBe(false)
  })
  it('en devise, dès qu’un montant d’origine est lu et que le débit change le TTC', () => {
    expect(alignementRetenuParLaPart({ ...base, devise: 'USD', montant_devise: 30, montant_ttc: 27.6 }, { montant: -28.15 })).toBe(true)
    expect(alignementRetenuParLaPart({ ...base, devise: 'USD', montant_devise: null, montant_ttc: 27.6 }, { montant: -28.15 })).toBe(false)
    // jourc-7#1 : au centime sur le TTC, le débit ne change rien que la base garde.
    expect(alignementRetenuParLaPart({ ...base, devise: 'USD', montant_devise: 30, montant_ttc: 27.6 }, { montant: -27.6 })).toBe(false)
  })
  it('sans part, jamais', () => {
    expect(alignementRetenuParLaPart({ ...base, part_personnelle_raison: null }, { montant: -45.93 })).toBe(false)
  })
  it('la phrase d’après : une pièce seule, ou le groupe accordé', () => {
    expect(phraseDuMontantQuiNAPasSuivi(['raison'])).toMatch(/^Le montant de la pièce n’a pas suivi la banque \(raison\)\. Le rapprochement est enregistré/)
    expect(phraseDuMontantQuiNAPasSuivi(['a : x', 'b : y'])).toMatch(/^2 pièces rapprochées dont le montant n’a pas suivi la banque :\na : x\nb : y\n\nLes rapprochements/)
  })
})
