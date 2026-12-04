import { AUCUNE_PIECE_CITEE } from './facturesSources'
import { describe, expect, it } from 'vitest'
import {
  calculerCa3,
  comparerDeclarations,
  creditReporte,
  declarationPrecedente,
  dePeriode,
  dernierePeriodeClose,
  libellePeriode,
  ligneDuTaux,
  periodesDeLAnnee,
  type DonneesTva,
} from './declarationTva'
import { COMPTE_TVA_COLLECTEE, COMPTE_TVA_DEDUCTIBLE, COMPTE_TVA_IMMOBILISATIONS } from './comptes'
import { lignesPourPiece } from './ecritures'
import type { ModeleComptable } from './engagement'
import { partsDuReleve, type PartDuReleve } from './partsDuReleve'
import { paiementsDesPieces, type PartReglee } from './rattachement'
import type { Categorie, DeclarationTva, LigneBancaire, Piece, VentilationBancaire } from './types'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { encaissementVendu, factureVendue, ligneVendue, ventesFactureesVides } from '../test/ventesFacturees'
import { tirage } from '../test/encaissementsBatterie'
import { SANS_ACOMPTE, ventesFacturees, type VentesFacturees } from './ventesFacturees'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../test/modeles'
import { banquesDuDossier } from './banqueDuMouvement'
import { PARTS_PERSONNELLES_ABSENTES } from './partsPersonnellesDesMoteurs'

// Jeu d'essai typé SANS `as` : le compilateur vérifie chaque champ contre la table, et un champ
// oublié ou mal typé échoue au build plutôt que de laisser un test prouver autre chose.
function piece(o: Partial<Piece> = {}): Piece {
  return {
    id: 'p1', dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: 'd1/p1.pdf',
    nom_fichier: 'facture.pdf', storage_hash: null, date_piece: '2027-02-10', tiers: 'Client',
    montant_ht: 1000, montant_tva: 200, montant_ttc: 1200, devise: 'EUR', montant_devise: null,
    taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null,
    type_piece: 'vente', statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2027-02-10T09:00:00Z', updated_at: '2027-02-10T09:00:00Z', ...o,
  }
}

function mouvement(o: Partial<LigneBancaire> = {}): LigneBancaire {
  return {
    id: 'l1', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2027-02-20', libelle: 'VIR CLIENT', montant: 1200,
    statut: 'rapprochee', piece_id: 'p1', cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
    source_fichier: null, libelle_brut: null, created_at: '2027-02-21T09:00:00Z', encaissements_de_factures: false, ...o,
  }
}

function declaration(o: Partial<DeclarationTva> = {}): DeclarationTva {
  return {
    id: 'decl1', dossier_id: 'd1', periode_debut: '2027-01-01', periode_fin: '2027-03-31',
    tva_declaree: 200, credit_anterieur: 0, remboursement_demande: 0, date_declaration: '2027-04-20', notes: null,
    created_at: '2027-04-20T10:00:00Z', cases: null, tva_collectee: null, tva_deductible: null,
    tva_deductible_immobilisations: null, ...o,
  }
}

const T1 = { debut: '2027-01-01', fin: '2027-03-31' }
const T2 = { debut: '2027-04-01', fin: '2027-06-30' }

function donnees(
  pieces: Piece[], lignesBancaires: LigneBancaire[] = [], immobilisees: string[] = [], parts: PartReglee[] = [],
  releve: PartDuReleve[] = [],
): DonneesTva {
  return {
    pieces, paiements: paiementsDesPieces(lignesBancaires, parts, [], []), pieceIdsImmobilisees: new Set(immobilisees), releve,
    ventesFacturees: ventesFactureesVides('d1'), caisse: CAISSE_ABSENTE, partsPersonnelles: PARTS_PERSONNELLES_ABSENTES,
  }
}

describe('periodesDeLAnnee', () => {
  it('découpe une année en quatre trimestres', () => {
    expect(periodesDeLAnnee(2027, 'trimestrielle')).toEqual([
      { debut: '2027-01-01', fin: '2027-03-31', libelle: '1er trimestre 2027' },
      { debut: '2027-04-01', fin: '2027-06-30', libelle: '2e trimestre 2027' },
      { debut: '2027-07-01', fin: '2027-09-30', libelle: '3e trimestre 2027' },
      { debut: '2027-10-01', fin: '2027-12-31', libelle: '4e trimestre 2027' },
    ])
  })

  it('découpe une année en douze mois, février bissextile compris', () => {
    const mois = periodesDeLAnnee(2028, 'mensuelle')
    expect(mois).toHaveLength(12)
    expect(mois[1]).toEqual({ debut: '2028-02-01', fin: '2028-02-29', libelle: 'février 2028' })
    expect(mois[11]).toEqual({ debut: '2028-12-01', fin: '2028-12-31', libelle: 'décembre 2028' })
  })
})

describe('libellePeriode', () => {
  it('nomme un trimestre ou un mois, et donne les dates de toute autre période', () => {
    expect(libellePeriode('2027-04-01', '2027-06-30')).toBe('2e trimestre 2027')
    expect(libellePeriode('2027-03-01', '2027-03-31')).toBe('mars 2027')
    expect(libellePeriode('2027-01-15', '2027-02-14')).toBe('du 15/01/2027 au 14/02/2027')
  })
})

describe('dePeriode', () => {
  it('« du » devant un trimestre, « de » ou « d’ » devant un mois, rien de plus devant des dates', () => {
    expect(dePeriode('3e trimestre 2026')).toBe('du 3e trimestre 2026')
    expect(dePeriode('1er trimestre 2027')).toBe('du 1er trimestre 2027')
    expect(dePeriode('mars 2027')).toBe('de mars 2027')
    expect(dePeriode('octobre 2025')).toBe('d’octobre 2025')
    expect(dePeriode('août 2025')).toBe('d’août 2025')
    expect(dePeriode('avril 2026')).toBe('d’avril 2026')
    expect(dePeriode('du 15/01/2027 au 14/02/2027')).toBe('du 15/01/2027 au 14/02/2027')
  })

  it('convient à chaque période que l’application nomme', () => {
    for (const periodicite of ['mensuelle', 'trimestrielle'] as const) {
      for (const p of periodesDeLAnnee(2026, periodicite)) {
        expect(dePeriode(p.libelle)).toMatch(/^(du \d|de [bcdfghjklmnpqrstvwxz]|d’[aeiouyàâéèêîïôû])/i)
      }
    }
  })
})

describe('dernierePeriodeClose', () => {
  it('rend la dernière période TERMINÉE, pas celle qui court', () => {
    expect(dernierePeriodeClose('2026-09-28', 'trimestrielle')).toMatchObject({ debut: '2026-04-01', fin: '2026-06-30' })
    expect(dernierePeriodeClose('2026-09-28', 'mensuelle')).toMatchObject({ debut: '2026-08-01', fin: '2026-08-31' })
  })

  it('le premier jour d\'une période désigne celle qui vient de finir', () => {
    expect(dernierePeriodeClose('2026-10-01', 'trimestrielle')).toMatchObject({ debut: '2026-07-01', fin: '2026-09-30' })
  })

  it('passe le réveillon', () => {
    expect(dernierePeriodeClose('2027-01-05', 'trimestrielle')).toMatchObject({ debut: '2026-10-01', fin: '2026-12-31' })
    expect(dernierePeriodeClose('2027-01-05', 'mensuelle')).toMatchObject({ debut: '2026-12-01', fin: '2026-12-31', libelle: 'décembre 2026' })
  })
})

describe('ligneDuTaux', () => {
  it('range chaque taux sur sa ligne', () => {
    expect(ligneDuTaux(1000, 200)).toBe('08')
    expect(ligneDuTaux(1000, 100)).toBe('9B')
    expect(ligneDuTaux(1000, 55)).toBe('09')
    expect(ligneDuTaux(1000, 85)).toBe('10')
  })

  it('ne place jamais 2,1 % d\'office : trois lignes s\'en réclament', () => {
    expect(ligneDuTaux(1000, 21)).toBe('taux_a_placer')
  })

  it('reconnaît un avoir à son taux, signe compris', () => {
    expect(ligneDuTaux(-100, -20)).toBe('08')
  })

  it('tolère l\'arrondi d\'une petite facture', () => {
    // 0,83 € à 20 % donne 0,166 € de TVA, imprimée 0,17 €.
    expect(ligneDuTaux(0.83, 0.17)).toBe('08')
    expect(ligneDuTaux(10, 2.01)).toBe('08')
  })

  it('refuse une facture à plusieurs taux plutôt que de la ranger sous un seul', () => {
    // 1 000 € dont moitié à 10 %, moitié à 20 % : 150 € de TVA, soit 15 %.
    expect(ligneDuTaux(1000, 150)).toBeNull()
    // Sur une grosse facture, un dixième de point est déjà 100 € d'écart : 99 000 € à 20 % et
    // 1 000 € à 10 % ne sont pas une facture à 20 %.
    expect(ligneDuTaux(100000, 19900)).toBeNull()
  })
})

describe('calculerCa3 — la date qui décide de la période', () => {
  it('déclare une recette au trimestre de son ENCAISSEMENT, pas de sa facture', () => {
    const facture = piece({ date_piece: '2027-03-20' })
    const d = donnees([facture], [mouvement({ date: '2027-04-05' })])
    expect(calculerCa3(d, T1, false, 0, 0).cases.taxe08).toBe(0)
    expect(calculerCa3(d, T2, false, 0, 0).cases).toMatchObject({ A1: 1000, base08: 1000, taxe08: 200 })
  })

  it('sur option pour les débits, la déclare au trimestre de sa facture', () => {
    const d = donnees([piece({ date_piece: '2027-03-20' })], [mouvement({ date: '2027-04-05' })])
    expect(calculerCa3(d, T1, true, 0, 0).cases.taxe08).toBe(200)
    expect(calculerCa3(d, T2, true, 0, 0).cases.taxe08).toBe(0)
  })

  // Contrôle des gardiens du 02/12/2026 : `Math.floor` à la place de `Math.round` sur les centimes d'une vente sur les
  // débits survivait (2,51 × 100 vaut 250,999… en flottant : 49 centimes de TVA deviendraient 50, l'euro au-dessus), comme le hors taxe déduit du TTC quand il n'est pas lu.
  it('sur les débits, compte les centimes d’un montant que le flottant ne tombe pas juste', () => {
    const d = donnees([piece({ date_piece: '2027-03-20', montant_ht: 2.51, montant_tva: 0.49, montant_ttc: 3 })])
    const c = calculerCa3(d, T1, true, 0, 0).cases
    expect([c.base08, c.taxe08]).toEqual([3, 0])
  })

  it('déduit le hors taxe du TTC et de la TVA quand il n’est pas lu', () => {
    const d = donnees([piece({ date_piece: '2027-03-20', montant_ht: null, montant_tva: 200, montant_ttc: 1200 })], [mouvement({ date: '2027-03-25' })])
    const c = calculerCa3(d, T1, false, 0, 0).cases
    expect([c.base08, c.taxe08]).toEqual([1000, 200])
  })

  it('déduit la TVA d\'un achat au PAIEMENT, même sur option pour les débits', () => {
    // L'option ne vise que les recettes : elle ne change pas la date d'une déduction.
    const achat = piece({ type_piece: 'achat', date_piece: '2027-03-20', montant_ht: 100, montant_tva: 20, montant_ttc: 120 })
    const d = donnees([achat], [mouvement({ date: '2027-04-02', montant: -120 })])
    for (const surDebits of [false, true]) {
      expect(calculerCa3(d, T1, surDebits, 0, 0).cases.l20).toBe(0)
      expect(calculerCa3(d, T2, surDebits, 0, 0).cases.l20).toBe(20)
    }
  })

  it('compte une note de frais à sa date, faute de mouvement : elle se paie hors du compte', () => {
    const note = piece({ type_piece: 'note_frais', date_piece: '2027-02-14', montant_ht: 50, montant_tva: 10, montant_ttc: 60 })
    expect(calculerCa3(donnees([note]), T1, false, 0, 0).cases.l20).toBe(10)
    // Rattachée à un mouvement, c'est lui qui la date.
    const d = donnees([note], [mouvement({ date: '2027-04-10', montant: -60 })])
    expect(calculerCa3(d, T1, false, 0, 0).cases.l20).toBe(0)
    expect(calculerCa3(d, T2, false, 0, 0).cases.l20).toBe(10)
  })

  it('rend à part la pièce qu\'aucun paiement ne date, au lieu de se taire sur elle', () => {
    const impayee = piece({ id: 'imp', date_piece: '2027-02-10' })
    const achat = piece({ id: 'ach', type_piece: 'achat', date_piece: '2027-01-15', montant_tva: 20, montant_ttc: 120, montant_ht: 100 })
    const apres = piece({ id: 'apres', date_piece: '2027-04-10' })
    const ca3 = calculerCa3(donnees([impayee, achat, apres]), T1, false, 0, 0)
    expect(ca3.cases.taxe08).toBe(0)
    expect(ca3.cases.l20).toBe(0)
    // Celle datée après la période ne la concerne pas.
    expect(ca3.nonPlacees.map((n) => [n.piece.id, n.motif])).toEqual([['imp', 'non_rapprochee'], ['ach', 'non_rapprochee']])
  })

  it('sur les débits, une recette sans date ne rejoint aucune période', () => {
    const ca3 = calculerCa3(donnees([piece({ date_piece: null })]), T1, true, 0, 0)
    expect(ca3.nonPlacees.map((n) => n.motif)).toEqual(['sans_date'])
    expect(ca3.cases.taxe08).toBe(0)
  })

  it('ne rend jamais un achat sans TVA parmi les pièces à rattacher', () => {
    const sansTva = piece({ type_piece: 'achat', montant_ht: 30, montant_tva: 0, montant_ttc: 30 })
    expect(calculerCa3(donnees([sansTva]), T1, false, 0, 0).nonPlacees).toEqual([])
  })

  it('ne rend exigible que la part payée d\'une recette réglée en deux fois', () => {
    const d = donnees([piece()], [
      mouvement({ id: 'm1', date: '2027-03-15', montant: 600 }),
      mouvement({ id: 'm2', date: '2027-04-15', montant: 600 }),
    ])
    expect(calculerCa3(d, T1, false, 0, 0).cases).toMatchObject({ A1: 500, base08: 500, taxe08: 100 })
    expect(calculerCa3(d, T2, false, 0, 0).cases).toMatchObject({ A1: 500, base08: 500, taxe08: 100 })
  })

  // Ligne 26 : un virement qui règle plusieurs factures. Chacune devient exigible à la date du virement,
  // pour la PART qui la règle — jamais le virement entier, qui paie aussi les autres.
  it('rend exigible chaque facture d\'un virement groupé à la date du virement, pour sa part', () => {
    const d = donnees(
      [piece({ id: 'p1' }), piece({ id: 'p2', montant_ht: 500, montant_tva: 100, montant_ttc: 600 })],
      [mouvement({ id: 'g', piece_id: null, reglement_groupe: true, montant: 1800, date: '2027-04-03' })],
      [],
      [{ ligne_bancaire_id: 'g', piece_id: 'p1', montant: 1200 }, { ligne_bancaire_id: 'g', piece_id: 'p2', montant: 600 }],
    )
    expect(calculerCa3(d, T1, false, 0, 0).cases.taxe08).toBe(0)
    expect(calculerCa3(d, T2, false, 0, 0).cases).toMatchObject({ A1: 1500, base08: 1500, taxe08: 300 })
  })

  it('ne rend exigible d\'une facture réglée en partie par un virement groupé que ce que sa part paie', () => {
    const d = donnees(
      [piece({ id: 'p1' }), piece({ id: 'p2', montant_ht: 500, montant_tva: 100, montant_ttc: 600 })],
      [mouvement({ id: 'g', piece_id: null, reglement_groupe: true, montant: 900, date: '2027-02-03' })],
      [],
      [{ ligne_bancaire_id: 'g', piece_id: 'p1', montant: 300 }, { ligne_bancaire_id: 'g', piece_id: 'p2', montant: 600 }],
    )
    expect(calculerCa3(d, T1, false, 0, 0).cases).toMatchObject({ base08: 750, taxe08: 150 })
  })

  it('un acompte seul ne rend exigible que ce qu\'il paie', () => {
    const d = donnees([piece()], [mouvement({ date: '2027-03-15', montant: 300 })])
    expect(calculerCa3(d, T1, false, 0, 0).cases).toMatchObject({ base08: 250, taxe08: 50 })
  })

  it('une recette réglée à l\'écart d\'alignement près compte en entier', () => {
    // 1 200 € facturés, 1 197 € encaissés : 3 € de frais, sous le seuil de lib/alignementBanque.ts.
    // La part est celle de la 2035 (lib/rattachement.ts) : la pièce est réglée, pas payée à 99,75 %.
    const d = donnees([piece()], [mouvement({ date: '2027-03-15', montant: 1197 })])
    expect(calculerCa3(d, T1, false, 0, 0).cases).toMatchObject({ base08: 1000, taxe08: 200 })
  })

  it('des frais bancaires ne font pas compter la pièce plus d\'une fois', () => {
    const d = donnees([piece()], [
      mouvement({ id: 'm1', date: '2027-03-15', montant: 700 }),
      mouvement({ id: 'm2', date: '2027-03-20', montant: 700 }),
    ])
    expect(calculerCa3(d, T1, false, 0, 0).cases).toMatchObject({ base08: 1000, taxe08: 200 })
  })

  it('ne compte pas une pièce encore à valider, mais la rend pour qu\'on la valide avant de déposer', () => {
    const d = donnees([piece({ statut: 'a_valider' })], [mouvement({ date: '2027-02-20' })])
    const ca3 = calculerCa3(d, T1, false, 0, 0)
    expect(ca3.cases.taxe08).toBe(0)
    expect(ca3.aValider.map((p) => p.id)).toEqual(['p1'])
  })
})

describe('calculerCa3 — les cases', () => {
  const paye = (id: string, montant: number, date = '2027-02-20') => mouvement({ id: `m-${id}`, piece_id: id, montant, date })

  it('range chaque recette sur la ligne de son taux, et tout le taxé en A1', () => {
    const d = donnees(
      [
        piece({ id: 'a', montant_ht: 1000, montant_tva: 200, montant_ttc: 1200 }),
        piece({ id: 'b', montant_ht: 400, montant_tva: 40, montant_ttc: 440 }),
        piece({ id: 'c', montant_ht: 200, montant_tva: 11, montant_ttc: 211 }),
        piece({ id: 'e', montant_ht: 100, montant_tva: 8.5, montant_ttc: 108.5 }),
      ],
      [paye('a', 1200), paye('b', 440), paye('c', 211), paye('e', 108.5)],
    )
    expect(calculerCa3(d, T1, false, 0, 0).cases).toMatchObject({
      A1: 1700, base08: 1000, taxe08: 200, base9B: 400, taxe9B: 40, base09: 200, taxe09: 11,
      base10: 100, taxe10: 9, l16: 260,
    })
  })

  it('déduit la TVA d\'une immobilisation en ligne 19, celle du reste en ligne 20', () => {
    const d = donnees(
      [
        piece({ id: 'ordi', type_piece: 'achat', montant_ht: 1500, montant_tva: 300, montant_ttc: 1800 }),
        piece({ id: 'papier', type_piece: 'achat', montant_ht: 50, montant_tva: 10, montant_ttc: 60 }),
      ],
      [paye('ordi', -1800), paye('papier', -60)],
      ['ordi'],
    )
    expect(calculerCa3(d, T1, false, 0, 0).cases).toMatchObject({ l19: 300, l20: 10, l23: 310 })
  })

  it('porte un avoir consenti en B5 et en ligne 21, jamais en négatif sur la ligne de taux', () => {
    const d = donnees(
      [
        piece({ id: 'fac' }),
        piece({ id: 'avoir', montant_ht: -100, montant_tva: -20, montant_ttc: -120 }),
      ],
      [paye('fac', 1200), paye('avoir', -120)],
    )
    const { cases } = calculerCa3(d, T1, false, 0, 0)
    expect(cases).toMatchObject({ A1: 1000, base08: 1000, taxe08: 200, B5: 100, l21: 20, l16: 200, l23: 20, lTD: 180 })
  })

  it('reverse en ligne 15 la TVA d\'un avoir reçu d\'un fournisseur', () => {
    const d = donnees(
      [
        piece({ id: 'fac', type_piece: 'achat', montant_ht: 500, montant_tva: 100, montant_ttc: 600 }),
        piece({ id: 'avoir', type_piece: 'achat', montant_ht: -50, montant_tva: -10, montant_ttc: -60 }),
      ],
      [paye('fac', -600), paye('avoir', 60)],
    )
    expect(calculerCa3(d, T1, false, 0, 0).cases).toMatchObject({ l15: 10, l16: 10, l20: 100, l25: 90 })
  })

  it('porte une recette sans TVA en E2, et son avoir en F8', () => {
    const d = donnees(
      [
        piece({ id: 'exo', montant_ht: 300, montant_tva: 0, montant_ttc: 300 }),
        piece({ id: 'exo2', montant_ht: 200, montant_tva: null, montant_ttc: 200 }),
        piece({ id: 'rembourse', montant_ht: -50, montant_tva: 0, montant_ttc: -50 }),
      ],
      [paye('exo', 300), paye('exo2', 200), paye('rembourse', -50)],
    )
    expect(calculerCa3(d, T1, false, 0, 0).cases).toMatchObject({ E2: 500, F8: 50, A1: 0 })
  })

  it('écarte la recette dont la TVA n\'a pas été lue plutôt que de la croire exonérée', () => {
    const d = donnees(
      [
        piece({ id: 'difference', montant_ht: 100, montant_tva: null, montant_ttc: 120 }),
        piece({ id: 'ttc-seul', montant_ht: null, montant_tva: null, montant_ttc: 120 }),
      ],
      [paye('difference', 120), paye('ttc-seul', 120)],
    )
    const ca3 = calculerCa3(d, T1, false, 0, 0)
    expect(ca3.cases.E2).toBe(0)
    expect(ca3.ecartees.map((e) => [e.piece.id, e.motif])).toEqual([['difference', 'tva_non_lue'], ['ttc-seul', 'tva_non_lue']])
  })

  it('écarte, avec sa part, ce qu\'on ne sait pas placer sans deviner', () => {
    const d = donnees(
      [
        piece({ id: 'presse', montant_ht: 1000, montant_tva: 21, montant_ttc: 1021 }),
        piece({ id: 'mixte', montant_ht: 1000, montant_tva: 150, montant_ttc: 1150 }),
      ],
      [paye('presse', 510.5), paye('mixte', 1150)],
    )
    const ca3 = calculerCa3(d, T1, false, 0, 0)
    expect(ca3.cases.l16).toBe(0)
    expect(ca3.cases.A1).toBe(0)
    expect(ca3.ecartees.map((e) => [e.piece.id, e.motif, e.part])).toEqual([['presse', 'taux_a_placer', 0.5], ['mixte', 'taux_non_reconnu', 1]])
  })

  it('écarte une TVA démontrée fausse et une devise jamais convertie', () => {
    const d = donnees(
      [
        piece({ id: 'faux', type_piece: 'achat', montant_ht: 20, montant_tva: 20.6, montant_ttc: 24 }),
        piece({ id: 'usd', type_piece: 'achat', devise: 'USD', montant_devise: 24, taux_change: null, montant_ht: 20, montant_tva: 4, montant_ttc: 24 }),
      ],
      [paye('faux', -24), paye('usd', -24)],
    )
    const ca3 = calculerCa3(d, T1, false, 0, 0)
    expect(ca3.cases.l20).toBe(0)
    expect(ca3.ecartees.map((e) => [e.piece.id, e.motif])).toEqual([['faux', 'tva_impossible'], ['usd', 'devise_non_convertie']])
    expect(ca3.ecartees[0].detail).toBe('TVA impossible : HT + TVA ne fait pas le TTC')
  })

  it('signale l\'achat en devise sans TVA, qui peut être à autoliquider — pas celui en euros', () => {
    const d = donnees(
      [
        piece({ id: 'openai', type_piece: 'achat', devise: 'USD', montant_devise: 24, taux_change: 1.1, conversion_source: 'banque', montant_ht: 21.82, montant_tva: null, montant_ttc: 21.82 }),
        piece({ id: 'assurance', type_piece: 'achat', montant_ht: 90, montant_tva: 0, montant_ttc: 90 }),
      ],
      [paye('openai', -21.82), paye('assurance', -90)],
    )
    const ca3 = calculerCa3(d, T1, false, 0, 0)
    expect(ca3.achatsEnDeviseSansTva.map((p) => p.id)).toEqual(['openai'])
    expect(ca3.cases.l20).toBe(0)
  })

  it('écarte l\'achat dont la TVA n\'a pas été lue', () => {
    const d = donnees([piece({ id: 'a', type_piece: 'achat', montant_ht: 100, montant_tva: null, montant_ttc: 120 })], [paye('a', -120)])
    expect(calculerCa3(d, T1, false, 0, 0).ecartees.map((e) => e.motif)).toEqual(['tva_non_lue'])
  })

  it('dit d\'où vient chaque case', () => {
    const d = donnees(
      [piece({ id: 'v' }), piece({ id: 'a', type_piece: 'achat', montant_ht: 50, montant_tva: 10, montant_ttc: 60 })],
      [paye('v', 1200), paye('a', -60)],
    )
    expect(calculerCa3(d, T1, false, 0, 0).retenues.map((r) => [r.piece.id, r.ligne, r.part])).toEqual([['v', '08', 1], ['a', '20', 1]])
  })
})

describe('calculerCa3 — les arrondis', () => {
  const paye = (id: string, montant: number) => mouvement({ id: `m-${id}`, piece_id: id, montant })

  it('arrondit le TOTAL de chaque ligne, jamais pièce par pièce', () => {
    // Trois recettes de 0,40 € HT : 1,20 €, soit 1 €. Arrondies une à une, elles feraient zéro.
    const pieces = ['a', 'b', 'c'].map((id) => piece({ id, montant_ht: 0.4, montant_tva: 0.08, montant_ttc: 0.48 }))
    const ca3 = calculerCa3(donnees(pieces, pieces.map((p) => paye(p.id, 0.48))), T1, false, 0, 0)
    expect(ca3.cases.base08).toBe(1)
    expect(ca3.cases.A1).toBe(1)
  })

  it('compte 0,50 € pour un euro, et néglige 0,49 €', () => {
    const d = donnees(
      [piece({ id: 'a', montant_ht: 10.5, montant_tva: 2.1, montant_ttc: 12.6 })],
      [paye('a', 12.6)],
    )
    expect(calculerCa3(d, T1, false, 0, 0).cases).toMatchObject({ base08: 11, taxe08: 2 })
    const d2 = donnees(
      [piece({ id: 'b', montant_ht: 10.49, montant_tva: 2.1, montant_ttc: 12.59 })],
      [paye('b', 12.59)],
    )
    expect(calculerCa3(d2, T1, false, 0, 0).cases.base08).toBe(10)
  })
})

describe('calculerCa3 — ce qui reste à payer', () => {
  const paye = (id: string, montant: number) => mouvement({ id: `m-${id}`, piece_id: id, montant })
  const vente = piece({ id: 'v' })
  const achat = (tva: number) => piece({ id: 'a', type_piece: 'achat', montant_ht: tva * 5, montant_tva: tva, montant_ttc: tva * 6 })

  it('rend la TVA due quand la brute dépasse la déductible', () => {
    const ca3 = calculerCa3(donnees([vente, achat(50)], [paye('v', 1200), paye('a', -300)]), T1, false, 0, 0)
    expect(ca3.cases).toMatchObject({ l16: 200, l23: 50, lTD: 150, l25: 0, l27: 0, l28: 150, l32: 150 })
    expect(ca3.netPeriode).toBe(150)
  })

  it('rend un crédit, et le reporte, quand la déductible dépasse la brute', () => {
    const ca3 = calculerCa3(donnees([vente, achat(300)], [paye('v', 1200), paye('a', -1800)]), T1, false, 0, 0)
    expect(ca3.cases).toMatchObject({ l16: 200, l23: 300, l25: 100, l27: 100, lTD: 0, l28: 0, l32: 0 })
    expect(ca3.netPeriode).toBe(-100)
  })

  it('impute le crédit de la déclaration précédente, sans le mêler à la TVA de la période', () => {
    const ca3 = calculerCa3(donnees([vente, achat(50)], [paye('v', 1200), paye('a', -300)]), T1, false, 80, 0)
    expect(ca3.cases).toMatchObject({ l22: 80, l23: 130, lTD: 70, l28: 70 })
    // La TVA nette DE LA PÉRIODE ne dépend pas du crédit reçu : c'est ce qui la rend comparable.
    expect(ca3.netPeriode).toBe(150)
  })

  it('dépose « néant » quand aucune case n\'est remplie, et pas quand un crédit est reporté', () => {
    expect(calculerCa3(donnees([]), T1, false, 0, 0).neant).toBe(true)
    const avecCredit = calculerCa3(donnees([]), T1, false, 40, 0)
    expect(avecCredit.neant).toBe(false)
    expect(avecCredit.cases).toMatchObject({ l22: 40, l23: 40, l25: 40, l27: 40 })
  })
})

describe('creditReporte et declarationPrecedente', () => {
  it('le crédit reporté est le crédit reçu moins la TVA nette de la période, jamais négatif', () => {
    expect(creditReporte({ tva_declaree: -200, credit_anterieur: 0, remboursement_demande: 0 })).toBe(200)
    expect(creditReporte({ tva_declaree: 50, credit_anterieur: 80, remboursement_demande: 0 })).toBe(30)
    expect(creditReporte({ tva_declaree: 150, credit_anterieur: 80, remboursement_demande: 0 })).toBe(0)
  })

  it('retrouve la déclaration qui finit la veille, la plus récente s\'il y en a deux', () => {
    const t4 = declaration({ id: 't4', periode_debut: '2026-10-01', periode_fin: '2026-12-31', created_at: '2027-01-20T10:00:00Z' })
    const rectificative = declaration({ id: 't4-bis', periode_debut: '2026-10-01', periode_fin: '2026-12-31', created_at: '2027-01-25T10:00:00Z' })
    const autre = declaration({ id: 't3', periode_debut: '2026-07-01', periode_fin: '2026-09-30' })
    expect(declarationPrecedente([t4, rectificative, autre], '2027-01-01')?.id).toBe('t4-bis')
    expect(declarationPrecedente([autre], '2027-01-01')).toBeNull()
  })
})

describe('comparerDeclarations', () => {
  const paye = (id: string, montant: number, date = '2027-02-20') => mouvement({ id: `m-${id}`, piece_id: id, montant, date })

  it('ne signale rien quand le recalcul retombe sur ce qui a été déposé', () => {
    const d = donnees([piece()], [paye('p1', 1200)])
    expect(comparerDeclarations([declaration({ tva_declaree: 200 })], d, false)).toEqual([
      expect.objectContaining({ recalcul: 200, ecart: 0, enEcart: false }),
    ])
  })

  it('signale la période qu\'un rapprochement tardif a changée depuis le dépôt', () => {
    // Déposée à 200 €, une seconde recette du trimestre a été rapprochée après coup.
    const d = donnees(
      [piece(), piece({ id: 'tardive', montant_ht: 500, montant_tva: 100, montant_ttc: 600 })],
      [paye('p1', 1200), paye('tardive', 600, '2027-03-30')],
    )
    expect(comparerDeclarations([declaration({ tva_declaree: 200 })], d, false)[0]).toMatchObject({ recalcul: 300, ecart: -100, enEcart: true })
  })

  it('ne prend pas les centimes d\'une déclaration saisie à la main pour un écart', () => {
    const d = donnees([piece()], [paye('p1', 1200)])
    expect(comparerDeclarations([declaration({ tva_declaree: 200.4 })], d, false)[0].enEcart).toBe(false)
  })

  it('recalcule avec la règle du dossier', () => {
    // Facturée en mars, encaissée en avril : dans le premier trimestre sur les débits seulement.
    const d = donnees([piece({ date_piece: '2027-03-20' })], [paye('p1', 1200, '2027-04-05')])
    const decl = declaration({ tva_declaree: 200 })
    expect(comparerDeclarations([decl], d, true)[0].enEcart).toBe(false)
    expect(comparerDeclarations([decl], d, false)[0]).toMatchObject({ recalcul: 0, enEcart: true })
  })
})

describe('calculerCa3 — les recettes du relevé', () => {
  // lib/tvaDuReleve.ts : sur un dossier assujetti, une recette encaissée sans facture — affectée ou ventilée
  // depuis le relevé — porte son taux, et sa TVA collectée entre dans la CA3 à la date de l'encaissement.
  const categories: Categorie[] = [
    { id: 'c-recettes', dossier_id: null, code: 'ventes', libelle: 'Ventes / prestations', ordre: 80, compte_comptable: '706000', poste_2035: 'Recettes' },
    { id: 'c-frais', dossier_id: null, code: 'frais', libelle: 'Frais bancaires', ordre: 70, compte_comptable: '627000', poste_2035: 'Frais financiers' },
  ]
  const encaissement = (o: Partial<LigneBancaire> = {}) =>
    mouvement({ id: 'enc', piece_id: null, categorie_id: 'c-recettes', taux_tva: 20, date: '2027-02-15', montant: 120, ...o })
  const releve = (lignes: LigneBancaire[], ventilations: VentilationBancaire[] = []) => partsDuReleve(lignes, categories, ventilations, true)
  const ca3 = (lignes: LigneBancaire[], surDebits = false, ventilations: VentilationBancaire[] = []) =>
    calculerCa3(donnees([], [], [], [], releve(lignes, ventilations)), T1, surDebits, 0, 0)

  it('une recette taxée : le hors taxe sur la ligne de son taux, la TVA à côté', () => {
    const d = ca3([encaissement()])
    expect(d.cases).toMatchObject({ A1: 100, base08: 100, taxe08: 20, l16: 20, lTD: 20 })
    expect(d.releveRetenues.map((r) => [r.part.ligne.id, r.ligne])).toEqual([['enc', '08']])
    expect(d.netPeriode).toBe(20)
  })

  it('chaque taux sur sa ligne', () => {
    const d = ca3([
      encaissement({ id: 'a', taux_tva: 10, montant: 110 }),
      encaissement({ id: 'b', taux_tva: 5.5, montant: 105.5 }),
      encaissement({ id: 'c', taux_tva: 8.5, montant: 108.5 }),
    ])
    expect(d.cases).toMatchObject({ base9B: 100, taxe9B: 10, base09: 100, taxe09: 6, base10: 100, taxe10: 9, A1: 300 })
    expect(d.releveRetenues.map((r) => r.ligne)).toEqual(['9B', '09', '10'])
  })

  it('une recette exonérée va en E2, sans taxe', () => {
    const d = ca3([encaissement({ taux_tva: 0 })])
    expect(d.cases).toMatchObject({ E2: 120, A1: 0, l16: 0 })
    expect(d.releveRetenues.map((r) => r.ligne)).toEqual(['E2'])
  })

  it('un remboursement versé se déclare comme un avoir consenti : B5 et 21, jamais une ligne négative', () => {
    const d = ca3([encaissement(), encaissement({ id: 'rembourse', montant: -60 })])
    expect(d.cases).toMatchObject({ A1: 100, taxe08: 20, B5: 50, l21: 10, l16: 20, l23: 10, lTD: 10 })
    expect(d.releveRetenues.map((r) => r.ligne)).toEqual(['08', 'B5'])
  })

  it('un remboursement exonéré va en F8', () => {
    const d = ca3([encaissement({ taux_tva: 0, montant: -40 })])
    expect(d.cases).toMatchObject({ F8: 40, E2: 0 })
  })

  it('compte à la date de l’encaissement, et pas hors de la période', () => {
    expect(ca3([encaissement({ date: '2027-04-02' })]).cases.A1).toBe(0)
    expect(ca3([encaissement({ date: '2027-03-31' })]).cases.A1).toBe(100)
    // La borne de début aussi : un encaissement de décembre appartient à la déclaration d'avant, et une
    // recette sans taux d'avant la période ne se dit pas écartée de celle-ci.
    expect(ca3([encaissement({ date: '2026-12-31' })]).cases.A1).toBe(0)
    expect(ca3([encaissement({ date: '2027-01-01' })]).cases.A1).toBe(100)
    expect(ca3([encaissement({ date: '2026-12-31', taux_tva: null })]).releveEcartees).toEqual([])
  })

  it('une part de recette ventilée compte pour son montant, la commission jamais', () => {
    const remise = mouvement({ id: 'v', piece_id: null, ventilee: true, date: '2027-02-15', montant: 115 })
    const parts: VentilationBancaire[] = [
      { id: 'a', dossier_id: 'd1', ligne_bancaire_id: 'v', categorie_id: 'c-recettes', part_personnelle: false, montant: 120, taux_tva: 20, created_at: '2027-02-15T10:00:00Z' },
      { id: 'b', dossier_id: 'd1', ligne_bancaire_id: 'v', categorie_id: 'c-frais', part_personnelle: false, montant: -5, taux_tva: null, created_at: '2027-02-15T10:00:00Z' },
    ]
    const d = ca3([remise], false, parts)
    expect(d.cases).toMatchObject({ A1: 100, base08: 100, taxe08: 20 })
    expect(d.releveRetenues.map((r) => [r.part.origine, r.part.libelle, r.ligne])).toEqual([['ventilation', 'Ventes / prestations', '08']])
  })

  it('une dépense du relevé n’ouvre aucune déduction', () => {
    const d = ca3([encaissement({ id: 'frais', categorie_id: 'c-frais', taux_tva: null, montant: -8.5 })])
    expect(d.neant).toBe(true)
    expect(d.releveRetenues).toEqual([])
    expect(d.releveEcartees).toEqual([])
  })

  it('une recette sans taux est écartée et dite — pas devinée', () => {
    const d = ca3([encaissement({ taux_tva: null })])
    expect(d.cases.A1).toBe(0)
    expect(d.cases.E2).toBe(0)
    expect(d.releveEcartees.map((e) => [e.part.ligne.id, e.motif])).toEqual([['enc', 'sans_taux']])
  })

  it('un taux que la base n’admet pas est écarté, jamais rangé en E2 comme une exonération', () => {
    // Défensif : la base n'écrit que 20, 10, 5,5, 8,5 ou zéro. Une part venue d'ailleurs ne doit pas
    // passer pour une recette non imposable.
    const [part] = releve([encaissement()])
    const d = calculerCa3(donnees([], [], [], [], [{ ...part, taux: 2.1 }]), T1, false, 0, 0)
    expect(d.cases.E2).toBe(0)
    expect(d.releveEcartees.map((e) => e.motif)).toEqual(['sans_taux'])
  })

  it('sur option pour les débits, toute recette du relevé est écartée : la date de facture manque', () => {
    const d = ca3([encaissement(), encaissement({ id: 'soins', taux_tva: 0 })], true)
    expect(d.cases.A1).toBe(0)
    expect(d.cases.E2).toBe(0)
    expect(d.releveEcartees.map((e) => e.motif)).toEqual(['sur_debits', 'sur_debits'])
  })

  it('les totaux en centimes, arrondis à l’euro une seule fois', () => {
    // Trois encaissements de 3,00 € à 20 % : 0,50 € de TVA chacun, 1,50 € au total — 2 €, pas 3 × 1 €.
    const d = ca3([encaissement({ id: 'a', montant: 3 }), encaissement({ id: 'b', montant: 3 }), encaissement({ id: 'c', montant: 3 })])
    expect(d.cases.taxe08).toBe(2)
    expect(d.cases.base08).toBe(8)
  })

  it('le recalcul d’une déclaration déposée compte aussi les recettes du relevé', () => {
    const d = donnees([], [], [], [], releve([encaissement()]))
    expect(comparerDeclarations([declaration({ tva_declaree: 20 })], d, false)[0]).toMatchObject({ recalcul: 20, enEcart: false })
  })
})

describe('calculerCa3 — le remboursement d\'un crédit (ligne 26)', () => {
  const paye = (id: string, montant: number) => mouvement({ id: `m-${id}`, piece_id: id, montant })
  const vente = piece({ id: 'v' })
  const achat = piece({ id: 'a', type_piece: 'achat', montant_ht: 1500, montant_tva: 300, montant_ttc: 1800 })
  // 200 € de TVA brute, 300 € de déductible : un crédit de 100 € sur la période (ligne 25).
  const d = donnees([vente, achat], [paye('v', 1200), paye('a', -1800)])

  it('porte le remboursement demandé, et ne reporte que le reste', () => {
    expect(calculerCa3(d, T1, false, 0, 60).cases).toMatchObject({ l25: 100, l26: 60, l27: 40, l28: 0 })
  })

  it('ne demande jamais plus que le crédit de la période, ni moins que rien, et en euros entiers', () => {
    expect(calculerCa3(d, T1, false, 0, 250).cases).toMatchObject({ l25: 100, l26: 100, l27: 0 })
    expect(calculerCa3(d, T1, false, 0, -5).cases).toMatchObject({ l26: 0, l27: 100 })
    expect(calculerCa3(d, T1, false, 0, 59.5).cases).toMatchObject({ l26: 60, l27: 40 })
  })

  it('n\'a rien à rembourser sur une période où la TVA est due', () => {
    const due = donnees([vente, piece({ id: 'a', type_piece: 'achat', montant_ht: 250, montant_tva: 50, montant_ttc: 300 })],
      [paye('v', 1200), paye('a', -300)])
    expect(calculerCa3(due, T1, false, 0, 80).cases).toMatchObject({ l25: 0, l26: 0, l27: 0, l28: 150 })
  })

  it('ne change pas la TVA nette de la période', () => {
    expect(calculerCa3(d, T1, false, 0, 60).netPeriode).toBe(calculerCa3(d, T1, false, 0, 0).netPeriode)
  })

  it('un crédit remboursé ne se reporte pas sur la déclaration suivante', () => {
    expect(creditReporte({ tva_declaree: -100, credit_anterieur: 0, remboursement_demande: 60 })).toBe(40)
    expect(creditReporte({ tva_declaree: -100, credit_anterieur: 0, remboursement_demande: 100 })).toBe(0)
    // La ligne 27 d'une déclaration enregistrée : crédit reçu 30, TVA nette -70, crédit de la période 100, remboursé 25.
    expect(creditReporte({ tva_declaree: -70, credit_anterieur: 30, remboursement_demande: 25 })).toBe(75)
  })
})

// LA TVA DES COMPTES — ce que la liquidation retire de 445710, 445660 et 445620 — doit être, au centime, ce que les
// écritures des pièces y portent aux dates que la période compte : sinon un centime reste sur ces comptes à chaque
// période, que rien ne solde. Le contrôle passe par le VRAI générateur des écritures, jamais par une seconde
// formule : deux formules qui s'accordent ne prouvent rien sur celle qui écrit.
describe('calculerCa3 — la TVA des comptes, au centime de l\'écriture', () => {
  const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
  const paye = (id: string, pieceId: string, montant: number, date: string) =>
    mouvement({ id, piece_id: pieceId, montant, date })

  // La TVA que les écritures des pièces validées portent dans la période, en centimes, signée comme la liquidation la
  // lit : la collectée au crédit, la déductible au débit.
  function tvaDuBrouillon(d: DonneesTva, periode: { debut: string; fin: string }) {
    const c = { collectee: 0, deductible: 0, immobilisations: 0 }
    for (const p of d.pieces.filter((x) => x.statut === 'validee')) {
      const cible = { compte: p.type_piece === 'vente' ? '706000' : '606100', immobilisation: d.pieceIdsImmobilisees.has(p.id) }
      for (const l of lignesPourPiece('d1', p, cible, true, d.paiements.get(p.id) ?? [], TRESORERIE, banquesDuDossier({ etat: 'sans_objet' }, TRESORERIE.plan), PARTS_PERSONNELLES_ABSENTES)) {
        if (l.date < periode.debut || l.date > periode.fin) continue
        const auDebit = Math.round(l.montant * 100) * (l.sens === 'debit' ? 1 : -1)
        if (l.compte === COMPTE_TVA_COLLECTEE) c.collectee -= auDebit
        if (l.compte === COMPTE_TVA_DEDUCTIBLE) c.deductible += auDebit
        if (l.compte === COMPTE_TVA_IMMOBILISATIONS) c.immobilisations += auDebit
      }
    }
    return { collectee: c.collectee / 100, deductible: c.deductible / 100, immobilisations: c.immobilisations / 100 }
  }

  it('rend la TVA de chaque compte, avoirs en moins', () => {
    const d = donnees([
      piece({ id: 'v', date_piece: '2027-01-10' }),
      piece({ id: 'av', type_piece: 'vente', montant_ht: -100, montant_tva: -20, montant_ttc: -120, date_piece: '2027-01-12' }),
      piece({ id: 'a', type_piece: 'achat', montant_ht: 250, montant_tva: 50, montant_ttc: 300, date_piece: '2027-01-15' }),
      piece({ id: 'ar', type_piece: 'achat', montant_ht: -25, montant_tva: -5, montant_ttc: -30, date_piece: '2027-01-16' }),
      piece({ id: 'b', type_piece: 'achat', montant_ht: 2000, montant_tva: 400, montant_ttc: 2400, date_piece: '2027-01-20' }),
    ], [
      paye('m-v', 'v', 1200, '2027-02-01'), paye('m-av', 'av', -120, '2027-02-02'), paye('m-a', 'a', -300, '2027-02-03'),
      paye('m-ar', 'ar', 30, '2027-02-04'), paye('m-b', 'b', -2400, '2027-02-05'),
    ], ['b'])
    const ca3 = calculerCa3(d, T1, false, 0, 0)
    expect(ca3.tvaDesComptes).toEqual({ collectee: 180, deductible: 45, immobilisations: 400 })
    expect(ca3.tvaDesComptes).toEqual(tvaDuBrouillon(d, T1))
    expect(ca3.cases).toMatchObject({ taxe08: 200, l21: 20, l15: 5, l20: 50, l19: 400 })
  })

  it('suit la répartition au centime d\'une pièce payée sur deux périodes', () => {
    // 100,03 € HT, 20,01 € de TVA, payés en deux fois 60,02 € : l'écriture répartit la charge et la TVA ENSEMBLE,
    // date par date, et chaque période liquide exactement la TVA de sa date.
    const achat = piece({ id: 'a', type_piece: 'achat', montant_ht: 100.03, montant_tva: 20.01, montant_ttc: 120.04, date_piece: '2027-03-01' })
    const d = donnees([achat], [paye('m1', 'a', -60.02, '2027-03-10'), paye('m2', 'a', -60.02, '2027-04-10')])
    const t1 = calculerCa3(d, T1, false, 0, 0).tvaDesComptes
    const t2 = calculerCa3(d, T2, false, 0, 0).tvaDesComptes
    expect(t1).toEqual(tvaDuBrouillon(d, T1))
    expect(t2).toEqual(tvaDuBrouillon(d, T2))
    expect(Math.round((t1.deductible + t2.deductible) * 100)).toBe(2001)
  })

  it('suit la répartition sur trois paiements dont les centimes ne tombent pas juste', () => {
    const vente = piece({ id: 'v', montant_ht: 0.07, montant_tva: 0.01, montant_ttc: 0.08, date_piece: '2027-03-01' })
    const achat = piece({ id: 'a', type_piece: 'achat', montant_ht: 33.34, montant_tva: 6.67, montant_ttc: 40.01, date_piece: '2027-01-02' })
    const d = donnees([vente, achat], [
      paye('v1', 'v', 0.03, '2027-03-02'), paye('v2', 'v', 0.03, '2027-04-02'), paye('v3', 'v', 0.02, '2027-05-02'),
      paye('a1', 'a', -13.34, '2027-01-05'), paye('a2', 'a', -13.34, '2027-02-05'), paye('a3', 'a', -13.33, '2027-04-05'),
    ])
    for (const periode of [T1, T2]) expect(calculerCa3(d, periode, false, 0, 0).tvaDesComptes).toEqual(tvaDuBrouillon(d, periode))
  })

  it('compte la note de frais à sa date, et la part qu\'un remboursement partiel laisse au dirigeant', () => {
    const note = piece({ id: 'n', type_piece: 'note_frais', montant_ht: 50, montant_tva: 10, montant_ttc: 60, date_piece: '2027-02-15' })
    const seule = donnees([note])
    expect(calculerCa3(seule, T1, false, 0, 0).tvaDesComptes.deductible).toBe(10)
    expect(calculerCa3(seule, T1, false, 0, 0).tvaDesComptes).toEqual(tvaDuBrouillon(seule, T1))
    // Remboursée 30 € en avril : la moitié compte au remboursement, l'autre reste au dirigeant, à la date de la note.
    const remboursee = donnees([note], [paye('m', 'n', -30, '2027-04-03')])
    const t1 = calculerCa3(remboursee, T1, false, 0, 0)
    const t2 = calculerCa3(remboursee, T2, false, 0, 0)
    expect(t1.tvaDesComptes.deductible).toBe(5)
    expect(t2.tvaDesComptes.deductible).toBe(5)
    expect(t1.tvaDesComptes).toEqual(tvaDuBrouillon(remboursee, T1))
    expect(t2.tvaDesComptes).toEqual(tvaDuBrouillon(remboursee, T2))
    expect(t1.retenues.map((r) => [r.piece.id, r.part])).toEqual([['n', 0.5]])
  })

  it('ne liquide pas le reste d\'un paiement partiel, que l\'écriture porte à la date de facture', () => {
    // 1 200 € TTC payés 600 € le 20 février : l'écriture porte la moitié de la TVA au paiement, l'autre moitié à la
    // date de facture (le 10 février). La période liquide la première seulement.
    const achat = piece({ id: 'a', type_piece: 'achat', montant_ht: 1000, montant_tva: 200, montant_ttc: 1200, date_piece: '2027-02-10' })
    const d = donnees([achat], [paye('m', 'a', -600, '2027-02-20')])
    const ca3 = calculerCa3(d, T1, false, 0, 0)
    expect(ca3.tvaDesComptes.deductible).toBe(100)
    expect(tvaDuBrouillon(d, T1).deductible).toBe(200)
    expect(ca3.cases.l20).toBe(100)
  })

  it('prend la part payée d\'une date que partagent le paiement et le reste', () => {
    // Payée 400 € le jour même de sa facture : l'écriture n'a qu'une date, la période en liquide le tiers.
    const achat = piece({ id: 'a', type_piece: 'achat', montant_ht: 1000, montant_tva: 200, montant_ttc: 1200, date_piece: '2027-02-10' })
    const d = donnees([achat], [paye('m', 'a', -400, '2027-02-10')])
    expect(calculerCa3(d, T1, false, 0, 0).tvaDesComptes.deductible).toBe(66.67)
  })

  it('sur option pour les débits, compte une recette en entier à la date de sa facture', () => {
    const vente = piece({ id: 'v', montant_ht: 100.01, montant_tva: 20.01, montant_ttc: 120.02, date_piece: '2027-03-30' })
    const d = donnees([vente], [paye('m', 'v', 120.02, '2027-04-15')])
    expect(calculerCa3(d, T1, true, 0, 0).tvaDesComptes.collectee).toBe(20.01)
    expect(calculerCa3(d, T2, true, 0, 0).tvaDesComptes.collectee).toBe(0)
  })

  it('laisse sur les comptes la TVA d\'une pièce écartée', () => {
    // 2,1 % : la CA3 ne la place pas d'office, et la liquidation ne la retire pas.
    const vente = piece({ id: 'v', montant_ht: 1000, montant_tva: 21, montant_ttc: 1021, date_piece: '2027-02-01' })
    const ca3 = calculerCa3(donnees([vente], [paye('m', 'v', 1021, '2027-02-02')]), T1, false, 0, 0)
    expect(ca3.ecartees).toHaveLength(1)
    expect(ca3.tvaDesComptes.collectee).toBe(0)
  })

  it('compte la TVA des recettes du relevé, un remboursement en moins', () => {
    const categories: Categorie[] = [{
      id: 'c-recettes', dossier_id: null, code: 'recettes', libelle: 'Recettes', ordre: 1, compte_comptable: '706000', poste_2035: 'Recettes',
    }]
    const lignes = [
      mouvement({ id: 'enc', piece_id: null, categorie_id: 'c-recettes', taux_tva: 20, montant: 600, date: '2027-02-12' }),
      mouvement({ id: 'rb', piece_id: null, categorie_id: 'c-recettes', taux_tva: 20, montant: -60, date: '2027-02-13' }),
    ]
    const ca3 = calculerCa3(donnees([], [], [], [], partsDuReleve(lignes, categories, [], true)), T1, false, 0, 0)
    expect(ca3.tvaDesComptes.collectee).toBe(90)
    expect(ca3.cases).toMatchObject({ taxe08: 100, l21: 10 })
  })

  it('ne s\'écarte des lignes de la CA3 que de leurs arrondis à l\'euro', () => {
    const pieces = ['a', 'b', 'c'].map((id) => piece({ id, montant_ht: 0.4, montant_tva: 0.08, montant_ttc: 0.48 }))
    const ca3 = calculerCa3(donnees(pieces, pieces.map((p) => paye(`m-${p.id}`, p.id, 0.48, '2027-02-20'))), T1, false, 0, 0)
    // 0,24 € de TVA aux comptes, 0 € déclaré : l'arrondi en est la différence.
    expect(ca3.tvaDesComptes.collectee).toBe(0.24)
    expect(ca3.netPeriode).toBe(0)
  })
})

// LES VENTES FACTURÉES (ligne 28.6, chantier EC-Q3, étape VF3b2). Une facture validée SOURCE de sa vente compte dans la CA3
// par ses exigibilités (lib/ventesFacturees.ts), à leur date, sous le régime qu'elle a figé, et la pièce désignée comme son
// exemplaire ne compte plus. Les ventes facturées viennent du VRAI module, sur des lignes de la base telles que la lecture
// les rend : une exigibilité écrite à la main ne prouverait rien de ce qu'il rend — sauf là où le test dit pourquoi. Données
// FICTIVES.
describe('calculerCa3 — les ventes facturées', () => {
  const T3 = { debut: '2027-07-01', fin: '2027-09-30' }
  // Une facture de services de 1 000 € HT à 20 % : 1 200 € TTC, 200 € de TVA, émise le 10 février 2027.
  const F1 = factureVendue({ id: 'f1', numero: 'F2027-0001', date_emission: '2027-02-10', tiers_nom: 'Client fictif' })
  const LIGNES_F1 = [ligneVendue('f1', 1000, 20)]
  const ventes = (o: Partial<Parameters<typeof ventesFacturees>[0]> = {}) => ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE,
    acomptes: SANS_ACOMPTE, dossierId: 'd1', factures: [F1], lignes: LIGNES_F1, encaissements: [], parts: [], ...o,
  })
  // Les encaissements, et leurs parts au taux donné.
  const registre = (...e: ReturnType<typeof encaissementVendu>[]) => ({ encaissements: e.map((x) => x.encaissement), parts: e.map((x) => x.part) })
  const avec = (v: VentesFacturees, o: { pieces?: Piece[]; lignes?: LigneBancaire[] } = {}): DonneesTva =>
    ({ ...donnees(o.pieces ?? [], o.lignes ?? []), ventesFacturees: v })
  const ca3 = (v: VentesFacturees, periode = T1, surDebits = false, o: { pieces?: Piece[]; lignes?: LigneBancaire[] } = {}) =>
    calculerCa3(avec(v, o), periode, surDebits, 0, 0)
  const lignesDe = (c: ReturnType<typeof ca3>) => c.exigibilitesRetenues.map((r) => [r.ligne, r.exigibilite.origine, r.exigibilite.date])

  it('la valeur est obligatoire : aucun appel ne compile sans elle, et rien ne la remplace en silence', () => {
    const sans = { pieces: [], paiements: new Map(), pieceIdsImmobilisees: new Set<string>(), releve: [] }
    // Le compilateur refuse l'appel (`tsc -b` vérifie la directive) ; forcé quand même, il lève au lieu de rendre une CA3
    // sans ventes facturées.
    // @ts-expect-error — les ventes facturées omises
    expect(() => calculerCa3(sans, T1, false, 0, 0)).toThrow()
  })

  it('des services encaissés dans la période et hors d’elle : chaque encaissement dans la période de sa date, à son taux', () => {
    const v = ventes(registre(
      encaissementVendu({ id: 'e1', date_encaissement: '2027-03-15', montant: 600 }),
      encaissementVendu({ id: 'e2', date_encaissement: '2027-04-20', montant: 600 }),
    ))
    expect(ca3(v, T1).cases).toMatchObject({ A1: 500, base08: 500, taxe08: 100, l16: 100, l28: 100, B5: 0, l21: 0 })
    expect(lignesDe(ca3(v, T1))).toEqual([['08', 'encaissement', '2027-03-15']])
    expect(ca3(v, T2).cases).toMatchObject({ A1: 500, base08: 500, taxe08: 100 })
    expect(lignesDe(ca3(v, T2))).toEqual([['08', 'encaissement', '2027-04-20']])
    // Rien d'une période sans encaissement : néant, ni la facture à sa date d'émission.
    expect(ca3(v, T3).neant).toBe(true)
    expect(ca3(v, T3).exigibilitesRetenues).toEqual([])
    // Les bornes comprises.
    const bornes = ventes(registre(
      encaissementVendu({ id: 'a', date_encaissement: '2027-01-01', montant: 600 }),
      encaissementVendu({ id: 'b', date_encaissement: '2027-03-31', montant: 600 }),
    ))
    expect(ca3(bornes, T1).cases).toMatchObject({ base08: 1000, taxe08: 200 })
  })

  it('la TVA est celle que le module porte, sans recalcul : la règle du cumul fait porter au taux soldé la TVA facturée', () => {
    // Trois tiers de 400 € : le cumul donne 66,67 €, puis 66,66 €, puis 66,67 € — un taux soldé porte exactement les
    // 200 € facturés. Le premier trimestre en compte deux.
    const v = ventes(registre(
      encaissementVendu({ id: 'e1', date_encaissement: '2027-02-15', montant: 400 }),
      encaissementVendu({ id: 'e2', date_encaissement: '2027-03-15', montant: 400 }),
      encaissementVendu({ id: 'e3', date_encaissement: '2027-04-15', montant: 400 }),
    ))
    expect(ca3(v, T1).exigibilitesRetenues.map((r) => [r.exigibilite.baseCentimes, r.exigibilite.tvaCentimes])).toEqual([[33_333, 6_667], [33_334, 6_666]])
    // Les exigibilités retenues SONT celles du module, telles quelles.
    expect(ca3(v, T1).exigibilitesRetenues.map((r) => r.exigibilite)).toEqual(v.exigibilites.slice(0, 2))
    expect(ca3(v, T1).cases).toMatchObject({ base08: 667, taxe08: 133 })
    expect(ca3(v, T2).cases).toMatchObject({ base08: 333, taxe08: 67 })
    // La TVA des comptes est la même, au centime (étape VF4c3) : 66,67 + 66,66 € — et non le taux de chaque base, qui
    // ferait 133,34 €, un centime que la liquidation laisserait au 445710.
    expect(ca3(v, T1).tvaDesComptes.collectee).toBe(133.33)
    expect(ca3(v, T2).tvaDesComptes.collectee).toBe(66.67)
    // Et une exigibilité dont la taxe n'est pas le taux de sa base — écrite à la main, seul moyen de le voir — passe telle
    // quelle : la CA3 ne refait pas la TVA d'une vente facturée depuis sa base et son taux.
    const aLaMain: VentesFacturees = {
      ...ventesFactureesVides('d1'),
      exigibilites: [{
        factureId: 'fx', numero: 'F', tiers: 'T', origine: 'encaissement', encaissementId: 'e', avoirId: null, date: '2027-02-01',
        taux: 20, baseCentimes: 100_000, tvaCentimes: 2_000,
      }],
    }
    expect(ca3(aLaMain, T1).cases).toMatchObject({ A1: 1000, base08: 1000, taxe08: 20 })
  })

  it('un bien livré dans la période, avec un acompte d’avant : l’acompte à sa perception, le reste à la livraison', () => {
    const bien = factureVendue({ id: 'f1', nature_operation: 'biens', date_emission: '2027-03-25', date_prestation: '2027-04-10' })
    const v = ventes({ factures: [bien], ...registre(
      encaissementVendu({ id: 'acompte', date_encaissement: '2027-03-01', montant: 300 }),
      // Le solde, encaissé après la livraison : rien de plus à la CA3, la taxe était due à la livraison.
      encaissementVendu({ id: 'solde', date_encaissement: '2027-08-20', montant: 900 }),
    ) })
    expect(ca3(v, T1).cases).toMatchObject({ A1: 250, base08: 250, taxe08: 50 })
    expect(lignesDe(ca3(v, T1))).toEqual([['08', 'encaissement', '2027-03-01']])
    // Livrée en avril, et non à sa date d'émission de mars : le reste au deuxième trimestre.
    expect(ca3(v, T2).cases).toMatchObject({ A1: 750, base08: 750, taxe08: 150 })
    expect(lignesDe(ca3(v, T2))).toEqual([['08', 'livraison', '2027-04-10']])
    expect(ca3(v, T3).neant).toBe(true)
  })

  it('sur les débits, avec un acompte d’avant la facture : l’acompte à sa perception, le reste à la date de la facture', () => {
    const debits = factureVendue({ id: 'f1', option_debits: true, date_emission: '2027-04-05' })
    const v = ventes({ factures: [debits], ...registre(
      encaissementVendu({ id: 'acompte', date_encaissement: '2027-03-20', montant: 600 }),
      encaissementVendu({ id: 'solde', date_encaissement: '2027-07-10', montant: 600 }),
    ) })
    expect(ca3(v, T1).cases).toMatchObject({ base08: 500, taxe08: 100 })
    expect(lignesDe(ca3(v, T2))).toEqual([['08', 'facture', '2027-04-05']])
    expect(ca3(v, T2).cases).toMatchObject({ base08: 500, taxe08: 100 })
    expect(ca3(v, T3).neant).toBe(true)
  })

  it('un avoir d’après est une régularisation : sa base en B5, sa taxe en 21, jamais une somme négative sur un taux', () => {
    const bien = factureVendue({ id: 'f1', nature_operation: 'biens', date_emission: '2027-02-10' })
    const avoir = factureVendue({ id: 'a1', type: 'avoir', numero: 'A2027-0001', facture_origine_id: 'f1', nature_operation: 'biens', date_emission: '2027-04-15' })
    const v = ventes({ factures: [bien, avoir], lignes: [...LIGNES_F1, { ...ligneVendue('a1', 200, 20), quantite: -1 }] })
    expect(ca3(v, T1).cases).toMatchObject({ A1: 1000, base08: 1000, taxe08: 200 })
    const t2 = ca3(v, T2)
    expect(t2.cases).toMatchObject({ A1: 0, base08: 0, taxe08: 0, B5: 200, l21: 40, l16: 0, l23: 40, l25: 40, lTD: 0 })
    expect(lignesDe(t2)).toEqual([['B5', 'avoir', '2027-04-15']])
    expect(t2.netPeriode).toBe(-40)
    // Avec une vente du même taux dans la période, l'avoir ne la diminue pas : il a sa ligne.
    const avecVente = ca3(v, T2, false, { pieces: [piece({ date_piece: '2027-05-01' })], lignes: [mouvement({ date: '2027-05-10' })] })
    expect(avecVente.cases).toMatchObject({ base08: 1000, taxe08: 200, B5: 200, l21: 40 })
  })

  it('une contre-passation se régularise dans la période de sa date, l’exact opposé de ce qui a été déclaré', () => {
    const e = encaissementVendu({ id: 'e', date_encaissement: '2027-02-10', montant: 1200 })
    const c = encaissementVendu({ id: 'c', date_encaissement: '2027-04-12', montant: -1200, annule_id: 'e' })
    const v = ventes(registre(e, c))
    expect(ca3(v, T1).cases).toMatchObject({ base08: 1000, taxe08: 200 })
    expect(ca3(v, T2).cases).toMatchObject({ A1: 0, taxe08: 0, B5: 1000, l21: 200 })
    expect(lignesDe(ca3(v, T2))).toEqual([['B5', 'encaissement', '2027-04-12']])
    // Le même trimestre, les deux se déclarent chacun sur sa ligne : rien ne se compense sur la ligne du taux.
    const memeTrimestre = ventes(registre(e, encaissementVendu({ id: 'c2', date_encaissement: '2027-03-01', montant: -1200, annule_id: 'e' })))
    expect(ca3(memeTrimestre, T1).cases).toMatchObject({ A1: 1000, base08: 1000, taxe08: 200, B5: 1000, l21: 200 })
    expect(ca3(memeTrimestre, T1).netPeriode).toBe(0)
  })

  it('à 0 %, une opération non imposable (E2) et sa régularisation (F8) ; à 2,1 % et à un taux sans ligne, écartée et dite', () => {
    const lignes = [ligneVendue('f1', 300, 0, 1), ligneVendue('f1', 1000, 2.1, 2), ligneVendue('f1', 100, 13, 3)]
    const e = encaissementVendu({ id: 'e', date_encaissement: '2027-02-10', montant: 1434 })
    const c = encaissementVendu({ id: 'c', date_encaissement: '2027-05-10', montant: -1434, annule_id: 'e' })
    const parts = (enc: typeof e, signe: 1 | -1) => [
      { ...enc.part, taux: 0, montant: signe * 300 }, { ...enc.part, taux: 2.1, montant: signe * 1021 }, { ...enc.part, taux: 13, montant: signe * 113 },
    ]
    const v = ventes({ lignes, encaissements: [e.encaissement, c.encaissement], parts: [...parts(e, 1), ...parts(c, -1)] })
    expect(v.ecartees).toEqual([])
    const t1 = ca3(v, T1)
    expect(t1.cases).toMatchObject({ E2: 300, F8: 0, A1: 0, base08: 0, taxe08: 0, l16: 0 })
    expect(lignesDe(t1)).toEqual([['E2', 'encaissement', '2027-02-10']])
    expect(t1.exigibilitesEcartees.map((x) => [x.motif, x.exigibilite.taux, x.exigibilite.baseCentimes, x.exigibilite.tvaCentimes])).toEqual([
      ['taux_non_reconnu', 13, 10_000, 1_300], ['taux_a_placer', 2.1, 100_000, 2_100],
    ])
    expect(t1.exigibilitesEcartees.find((x) => x.motif === 'taux_a_placer')?.detail).toBe('2,1 % : ligne T6 en France continentale, 11 dans les DOM, T4 en Corse')
    expect(t1.exigibilitesEcartees.find((x) => x.motif === 'taux_non_reconnu')?.detail).toMatch(/^un taux que la CA3 de l’application ne range sur aucune ligne/)
    expect(t1.neant).toBe(false)
    const t2 = ca3(v, T2)
    expect(t2.cases).toMatchObject({ E2: 0, F8: 300, B5: 0 })
    expect(lignesDe(t2)).toEqual([['F8', 'encaissement', '2027-05-10']])
    expect(t2.exigibilitesEcartees.map((x) => [x.motif, x.exigibilite.tvaCentimes])).toEqual([['taux_non_reconnu', -1_300], ['taux_a_placer', -2_100]])
  })

  it('les autres taux reconnus, à leur ligne', () => {
    const lignes = [ligneVendue('f1', 100, 10, 1), ligneVendue('f1', 100, 5.5, 2), ligneVendue('f1', 100, 8.5, 3)]
    const e = encaissementVendu({ id: 'e', date_encaissement: '2027-02-10', montant: 324 })
    const parts = [{ ...e.part, taux: 10, montant: 110 }, { ...e.part, taux: 5.5, montant: 105.5 }, { ...e.part, taux: 8.5, montant: 108.5 }]
    const c = ca3(ventes({ lignes, encaissements: [e.encaissement], parts }), T1)
    expect(c.cases).toMatchObject({ A1: 300, base9B: 100, taxe9B: 10, base09: 100, taxe09: 6, base10: 100, taxe10: 9, base08: 0 })
  })

  it('le signe d’une exigibilité se juge à sa taxe, puis à sa base : jamais une somme négative sur la ligne d’un taux', () => {
    // Écrites à la main, seul moyen de produire ces deux formes, que l'arrondi d'un reste peut donner : une taxe négative
    // sur une base nulle, une base négative sous une taxe nulle.
    const exigibilite = (o: Partial<VentesFacturees['exigibilites'][number]>): VentesFacturees['exigibilites'][number] => ({
      factureId: 'fx', numero: 'F', tiers: 'T', origine: 'livraison', encaissementId: null, avoirId: null, date: '2027-02-01',
      taux: 20, baseCentimes: 0, tvaCentimes: 0, ...o,
    })
    const v: VentesFacturees = {
      ...ventesFactureesVides('d1'),
      exigibilites: [exigibilite({ tvaCentimes: -100 }), exigibilite({ baseCentimes: -100 })],
    }
    const c = ca3(v, T1)
    expect(c.exigibilitesRetenues.map((r) => r.ligne)).toEqual(['B5', 'B5'])
    expect(c.cases).toMatchObject({ A1: 0, base08: 0, taxe08: 0, B5: 1, l21: 1 })
  })

  it('l’exemplaire d’une facture source ne compte plus, ni comme opération ni à valider, et se dit dans la période où il aurait compté', () => {
    const v = ventes(registre(encaissementVendu({ id: 'e1', date_encaissement: '2027-04-20', montant: 1200 })))
    // L'exemplaire, payé en février : il aurait compté au premier trimestre.
    const exemplaire = piece({ id: 'x', facture_id: 'f1', date_piece: '2027-02-10' })
    const paye = mouvement({ id: 'mx', piece_id: 'x', date: '2027-02-20' })
    const t1 = ca3(v, T1, false, { pieces: [exemplaire], lignes: [paye] })
    expect(t1.neant).toBe(true)
    expect(t1.retenues).toEqual([])
    expect(t1.tvaDesComptes.collectee).toBe(0)
    expect(t1.exemplairesDeFacturesSources.map((p) => p.id)).toEqual(['x'])
    // Pas dans une période où il n'aurait pas compté ; la facture, elle, compte à son encaissement.
    const t2 = ca3(v, T2, false, { pieces: [exemplaire], lignes: [paye] })
    expect(t2.exemplairesDeFacturesSources).toEqual([])
    expect(t2.cases).toMatchObject({ base08: 1000, taxe08: 200 })
    // Encore à valider : il ne se réclame pas à valider.
    const aValider = ca3(v, T1, false, { pieces: [{ ...exemplaire, statut: 'a_valider' }], lignes: [paye] })
    expect(aValider.aValider).toEqual([])
    expect(aValider.exemplairesDeFacturesSources.map((p) => p.id)).toEqual(['x'])
    // Sans paiement qui le date : ni « rattaché à aucun paiement », et dit dans la période de sa date seulement.
    expect(ca3(v, T1, false, { pieces: [exemplaire] }).nonPlacees).toEqual([])
    expect(ca3(v, T1, false, { pieces: [exemplaire] }).exemplairesDeFacturesSources.map((p) => p.id)).toEqual(['x'])
    expect(ca3(v, T2, false, { pieces: [exemplaire] }).exemplairesDeFacturesSources).toEqual([])
    expect(ca3(v, T2, false, { pieces: [exemplaire] }).nonPlacees).toEqual([])
    // Ni sans date : il ne se dit nulle part, et ne se réclame nulle part.
    const sansDate = ca3(v, T1, false, { pieces: [{ ...exemplaire, date_piece: null }] })
    expect([sansDate.exemplairesDeFacturesSources, sansDate.nonPlacees]).toEqual([[], []])
    // Sur les débits du dossier, l'exemplaire aurait compté à sa date de pièce : c'est là qu'il se dit.
    expect(ca3(v, T1, true, { pieces: [exemplaire], lignes: [mouvement({ id: 'm2', piece_id: 'x', date: '2027-05-02' })] })
      .exemplairesDeFacturesSources.map((p) => p.id)).toEqual(['x'])
  })

  it('l’exemplaire d’une facture écartée ne compte pas non plus ; l’écartée se dit dans toute période, rien d’elle n’est compté', () => {
    const v = ventes({ lignes: [], ...registre(encaissementVendu({ id: 'e1', date_encaissement: '2027-02-20', montant: 1200 })) })
    const exemplaire = piece({ id: 'x', facture_id: 'f1' })
    const t1 = ca3(v, T1, false, { pieces: [exemplaire], lignes: [mouvement({ piece_id: 'x' })] })
    expect(t1.neant).toBe(true)
    expect(t1.exemplairesDeFacturesSources.map((p) => p.id)).toEqual(['x'])
    expect(t1.ventesFactureesEcartees.map((x) => [x.factureId, x.motif])).toEqual([['f1', 'sans_lignes']])
    expect(ca3(v, T3).ventesFactureesEcartees.map((x) => x.factureId)).toEqual(['f1'])
    expect(ca3(ventes(), T1).ventesFactureesEcartees).toEqual([])
  })

  it('une facture qui n’est PAS source compte par sa pièce, comme hier', () => {
    const nonSource = factureVendue({ id: 'f1', source_de_la_vente: false })
    const v = ventes({ factures: [nonSource], ...registre(encaissementVendu({ id: 'e1', date_encaissement: '2027-02-20', montant: 1200 })) })
    expect(v.sources.size).toBe(0)
    const pieces = [piece({ id: 'p1', facture_id: 'f1' })]
    const lignes = [mouvement()]
    const aujourdhui = ca3(v, T1, false, { pieces, lignes })
    const hier = ca3(ventesFactureesVides('d1'), T1, false, { pieces, lignes })
    expect(aujourdhui).toEqual(hier)
    expect(aujourdhui.cases).toMatchObject({ base08: 1000, taxe08: 200 })
    expect(aujourdhui.retenues.map((r) => r.piece.id)).toEqual(['p1'])
    expect(aujourdhui.exemplairesDeFacturesSources).toEqual([])
  })

  it('l’option du dossier pour les débits est sans effet sur une facture source : elle suit le régime qu’elle a figé', () => {
    // Sur le régime de l'encaissement, facturée en mars, encaissée en avril : au deuxième trimestre, quelle que soit l'option.
    const enc = ventes({
      factures: [factureVendue({ id: 'f1', date_emission: '2027-03-20', option_debits: false })],
      ...registre(encaissementVendu({ id: 'e1', date_encaissement: '2027-04-05', montant: 1200 })),
    })
    for (const surDebits of [false, true]) {
      expect(ca3(enc, T1, surDebits).neant).toBe(true)
      expect(ca3(enc, T2, surDebits).cases).toMatchObject({ base08: 1000, taxe08: 200 })
    }
    // Sur les débits qu'elle a figés : à la date de la facture, même si le dossier n'a plus l'option.
    const deb = ventes({
      factures: [factureVendue({ id: 'f1', date_emission: '2027-03-20', option_debits: true })],
      ...registre(encaissementVendu({ id: 'e1', date_encaissement: '2027-04-05', montant: 1200 })),
    })
    for (const surDebits of [false, true]) {
      expect(ca3(deb, T1, surDebits).cases).toMatchObject({ base08: 1000, taxe08: 200 })
      expect(ca3(deb, T2, surDebits).neant).toBe(true)
    }
    // Et rien d'elles n'est écarté comme une recette du relevé « sur les débits ».
    expect(ca3(enc, T2, true).releveEcartees).toEqual([])
  })

  it('leurs écritures portent leur TVA au 445710 : elle compte dans les lignes ET dans la TVA des comptes (étape VF4c3)', () => {
    const v = ventes(registre(encaissementVendu({ id: 'e1', date_encaissement: '2027-02-20', montant: 1200 })))
    const c = ca3(v, T1, false, { pieces: [piece({ id: 'p2' })], lignes: [mouvement({ piece_id: 'p2' })] })
    expect(c.cases).toMatchObject({ A1: 2000, base08: 2000, taxe08: 400 })
    expect(c.netPeriode).toBe(400)
    expect(c.tvaDesComptes).toEqual({ collectee: 400, deductible: 0, immobilisations: 0 })
  })

  it('les ventes facturées s’ajoutent aux pièces et au relevé de la période, sans rien en retirer', () => {
    const v = ventes(registre(encaissementVendu({ id: 'e1', date_encaissement: '2027-02-20', montant: 1200 })))
    const pieces = [piece({ id: 'p1' }), piece({ id: 'a', type_piece: 'achat', montant_ht: 100, montant_tva: 20, montant_ttc: 120 })]
    const lignes = [mouvement(), mouvement({ id: 'ma', piece_id: 'a', montant: -120, date: '2027-03-01' })]
    const sansVentes = ca3(ventesFactureesVides('d1'), T1, false, { pieces, lignes })
    const avecVentes = ca3(v, T1, false, { pieces, lignes })
    expect(avecVentes.retenues).toEqual(sansVentes.retenues)
    // La TVA des comptes gagne celle de la vente facturée, que son écriture porte au 445710 (étape VF4c3), et rien d'autre.
    expect(avecVentes.tvaDesComptes).toEqual({ ...sansVentes.tvaDesComptes, collectee: sansVentes.tvaDesComptes.collectee + 200 })
    expect(avecVentes.cases.taxe08 - sansVentes.cases.taxe08).toBe(200)
    expect(avecVentes.cases.l20).toBe(sansVentes.cases.l20)
  })
})

// COMPARER UNE DÉCLARATION DÉPOSÉE recalcule avec les ventes facturées, comme la CA3 qu'il refait (étape VF3b2).
describe('comparerDeclarations — les ventes facturées', () => {
  const F1 = factureVendue({ id: 'f1', date_emission: '2027-04-02' })
  const LIGNES_F1 = [ligneVendue('f1', 1000, 20)]
  const deposee = (o: Partial<DeclarationTva> = {}) => declaration({
    tva_declaree: 200, cases: {}, tva_collectee: 200, tva_deductible: 0, tva_deductible_immobilisations: 0, ...o,
  })

  it('une déclaration d’avant la première facture source se recalcule à l’identique', () => {
    // Une facture source encaissée au deuxième trimestre, et son exemplaire désigné, payé lui aussi au deuxième : rien du
    // premier trimestre déjà déposé ne bouge.
    const e = encaissementVendu({ id: 'e1', date_encaissement: '2027-04-20', montant: 1200 })
    const v = ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE, acomptes: SANS_ACOMPTE, dossierId: 'd1', factures: [F1], lignes: LIGNES_F1, encaissements: [e.encaissement], parts: [e.part] })
    const exemplaire = piece({ id: 'x', facture_id: 'f1', date_piece: '2027-04-02' })
    const sansVentes = donnees([piece(), exemplaire], [mouvement(), mouvement({ id: 'mx', piece_id: 'x', date: '2027-04-25' })])
    const avecVentes: DonneesTva = { ...sansVentes, ventesFacturees: v }
    const t1 = deposee()
    expect(comparerDeclarations([t1], avecVentes, false)).toEqual(comparerDeclarations([t1], sansVentes, false))
    expect(comparerDeclarations([t1], avecVentes, false)).toEqual(comparerDeclarations([t1], donnees([piece()], [mouvement()]), false))
    expect(comparerDeclarations([t1], avecVentes, false)[0]).toMatchObject({ recalcul: 200, ecart: 0, enEcart: false })
    // Le deuxième trimestre compte la facture et non son exemplaire : 200 € et non 400.
    const t2 = deposee({ id: 't2', periode_debut: '2027-04-01', periode_fin: '2027-06-30' })
    expect(comparerDeclarations([t2], avecVentes, false)[0]).toMatchObject({ recalcul: 200, enEcart: false })
    expect(comparerDeclarations([t2], sansVentes, false)[0]).toMatchObject({ recalcul: 200 })
  })

  it('d’un tirage : toute déclaration dont la période ne porte aucune exigibilité se recalcule comme sans ventes facturées', () => {
    const alea = tirage(20261020)
    const trimestres = periodesDeLAnnee(2027, 'trimestrielle')
    let ecarts = 0
    for (let n = 0; n < 200; n++) {
      // Des pièces et leurs paiements tirés sur les neuf premiers mois, et une facture source encaissée au dernier trimestre.
      const pieces: Piece[] = []
      const lignes: LigneBancaire[] = []
      for (let i = 0; i < 6; i++) {
        const vente = alea() < 0.5
        const ht = Math.round(alea() * 100_000) / 100
        const mois = String(1 + Math.floor(alea() * 9)).padStart(2, '0')
        pieces.push(piece({
          id: `p${i}`, type_piece: vente ? 'vente' : 'achat', date_piece: `2027-${mois}-05`, montant_ht: ht,
          montant_tva: Math.round(ht * 20) / 100, montant_ttc: Math.round(ht * 120) / 100,
        }))
        if (alea() < 0.8) lignes.push(mouvement({ id: `m${i}`, piece_id: `p${i}`, date: `2027-${mois}-20`, montant: (vente ? 1 : -1) * Math.round(ht * 120) / 100 }))
      }
      const e = encaissementVendu({ id: 'e', date_encaissement: `2027-1${Math.floor(alea() * 3)}-15`, montant: 1200 })
      const v = ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE, acomptes: SANS_ACOMPTE, dossierId: 'd1', factures: [F1], lignes: LIGNES_F1, encaissements: [e.encaissement], parts: [e.part] })
      const declarations = trimestres.slice(0, 3).map((p, i) => deposee({ id: `t${i}`, periode_debut: p.debut, periode_fin: p.fin, tva_declaree: Math.round(alea() * 400) }))
      const surDebits = alea() < 0.5
      const sans = donnees(pieces, lignes)
      const comparees = comparerDeclarations(declarations, { ...sans, ventesFacturees: v }, surDebits)
      expect(comparees).toEqual(comparerDeclarations(declarations, sans, surDebits))
      ecarts += comparees.filter((c) => c.enEcart).length
    }
    // Le tirage n'est pas fait que de déclarations justes : il éprouve aussi les écarts.
    expect(ecarts).toBeGreaterThan(100)
  })

  it('une période qu’une facture source touche après coup montre l’écart, à régulariser', () => {
    // Un acompte daté du premier trimestre, enregistré après le dépôt de sa déclaration.
    const e = encaissementVendu({ id: 'e1', date_encaissement: '2027-03-10', montant: 600 })
    const v = ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE, acomptes: SANS_ACOMPTE, dossierId: 'd1', factures: [F1], lignes: LIGNES_F1, encaissements: [e.encaissement], parts: [e.part] })
    const d: DonneesTva = { ...donnees([piece()], [mouvement()]), ventesFacturees: v }
    expect(comparerDeclarations([deposee()], d, false)[0]).toMatchObject({ recalcul: 300, ecart: -100, enEcart: true })
  })
})
