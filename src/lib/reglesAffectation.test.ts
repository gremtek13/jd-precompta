import { describe, expect, it } from 'vitest'
import { ecritureDuMouvement } from './affectationBanque'
import {
  envoisDuLot, justificatifPossible, PHRASE_DEVISE_SANS_TAUX, PHRASE_DEVISE_SANS_TAUX_SENS_CONTRAIRE, REFUS_REGLE_SANS_TAUX, libelleCorrespond, motDistinctif, motifPropose, mouvementATraiter, mouvementsCouverts,
  normaliserPourRegle,
  planAffectationParRegles, refusMotif, regleApplicable, sensDuMouvement, TAILLE_ENVOI_AFFECTATION, totauxParCategorie,
} from './reglesAffectation'
import type { Categorie, CotisationDeclaree, LigneBancaire, Piece, RegleAffectationBancaire } from './types'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { banquesDuDossier } from './banqueDuMouvement'
import type { LectureDesComptes } from './importParCompte'
import { AUCUN_CANDIDAT, AUCUN_HORS_DES_LOTS } from './mouvementsDesVentes'
import { AUCUNE_FACTURE_SOURCE } from './facturesSources'

function ligne(o: Partial<LigneBancaire> = {}): LigneBancaire {
  return {
    id: 'l1', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2025-03-12', libelle: 'PRLV SEPA TRANSMEDICAL ECH/150325', montant: -38.4,
    statut: 'non_rapprochee', piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
    source_fichier: 'releve-2025.csv', libelle_brut: null, created_at: '2025-04-01T10:00:00Z', encaissements_de_factures: false, ...o,
  }
}

function piece(o: Partial<Piece> = {}): Piece {
  return {
    id: 'p1', dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: 'd1/p1.pdf',
    nom_fichier: 'facture.pdf', storage_hash: null, date_piece: '2025-03-01', tiers: 'Transmedical',
    montant_ht: 38.4, montant_tva: 0, montant_ttc: 38.4, devise: 'EUR', montant_devise: null,
    taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null,
    type_piece: 'achat', statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2025-03-02T09:00:00Z', updated_at: '2025-03-02T09:00:00Z', ...o,
  }
}

function cotisation(o: Partial<CotisationDeclaree> = {}): CotisationDeclaree {
  return {
    id: 'c1', dossier_id: 'd1', echeance: '2025-03-05', montant_appele: 412, montant_verse: null,
    montant_csg_crds: null, previsionnel: false, created_at: '2025-01-10T09:00:00Z', paiement_personnel_le: null, ...o,
  }
}

function categorie(o: Partial<Categorie> = {}): Categorie {
  return {
    id: 'cat-honoraires', dossier_id: null, code: 'honoraires', libelle: 'Honoraires', ordre: 60,
    compte_comptable: '622600', poste_2035: 'Honoraires ne constituant pas des rétrocessions', ...o,
  }
}

function regle(o: Partial<RegleAffectationBancaire> = {}): RegleAffectationBancaire {
  return {
    id: 'r1', dossier_id: 'd1', motif: 'transmedical', sens: 'decaissement', categorie_id: 'cat-honoraires',
    taux_tva: null, created_at: '2025-04-02T10:00:00Z', ...o,
  }
}

const RECETTES = categorie({ id: 'cat-recettes', code: 'ventes_prestations', libelle: 'Ventes / prestations', ordre: 80, compte_comptable: '706000', poste_2035: 'Recettes' })
const FRAIS = categorie({ id: 'cat-frais', code: 'frais_bancaires', libelle: 'Frais bancaires', ordre: 70, compte_comptable: '627000', poste_2035: 'Frais financiers' })
const HONORAIRES = categorie()
const aucunJustificatif = () => null

describe('normaliserPourRegle — la forme d’un motif enregistré et d’un libellé comparé', () => {
  it('minuscules sans accents, ponctuation ramenée à une espace', () => {
    expect(normaliserPourRegle('  VIR SEPA REÇU /DE CPAM Bouches-du-Rhône  ')).toBe('vir sepa recu de cpam bouches du rhone')
  })

  it('recolle un sigle pointé au lieu de le faire exploser en lettres isolées', () => {
    expect(normaliserPourRegle('PRLV SEPA C.A.R.P.I.M.K.O ECH')).toBe('prlv sepa carpimko ech')
  })
})

describe('libelleCorrespond — le motif se cherche en DÉBUT de mot', () => {
  it('trouve le motif au début d’un mot, et accepte un mot coupé par le relevé', () => {
    expect(libelleCorrespond('prlv sepa transmedical ech', 'transmedical')).toBe(true)
    expect(libelleCorrespond('prlv sepa transmedical ech', 'transmed')).toBe(true)
    expect(libelleCorrespond('vir recu de cpam bouches du rhone', 'cpam bouches')).toBe(true)
  })

  it('ne trouve pas un motif au milieu d’un autre mot', () => {
    expect(libelleCorrespond('vir transfert interne', 'sfr')).toBe(false)
    expect(libelleCorrespond('cb carrefour', 'four')).toBe(false)
  })

  it('un motif vide ne désigne rien', () => {
    expect(libelleCorrespond('frais tenue de compte', '')).toBe(false)
  })
})

describe('motDistinctif et refusMotif — un motif doit nommer un tiers', () => {
  it('trois lettres suffisent à un nom, jamais à un code d’opération', () => {
    expect(motDistinctif('edf')).toBe(true)
    expect(motDistinctif('cb')).toBe(false)
    expect(motDistinctif('prlv')).toBe(false)
    expect(motDistinctif('sepa')).toBe(false)
    expect(motDistinctif('sarl')).toBe(false)
  })

  it('cinq chiffres au moins pour une référence, six caractères pour un identifiant mêlé', () => {
    expect(motDistinctif('2025')).toBe(false)
    expect(motDistinctif('12345')).toBe(true)
    expect(motDistinctif('fr12z')).toBe(false)
    expect(motDistinctif('fr12zzz123456')).toBe(true)
  })

  it('refuse un motif vide, fait de mots de relevé, ou de moins de cinq chiffres', () => {
    expect(refusMotif('')).toMatch(/Indiquez un mot/)
    expect(refusMotif('  / ')).toMatch(/Indiquez un mot/)
    expect(refusMotif('PRLV SEPA')).toMatch(/type d’opération/)
    expect(refusMotif('2025')).toMatch(/type d’opération/)
    expect(refusMotif('12 34 5')).toMatch(/type d’opération/)
  })

  it('accepte un nom, même noyé dans des mots de relevé, et le juge sous sa forme normalisée', () => {
    expect(refusMotif('prlv sepa transmedical')).toBeNull()
    expect(refusMotif('CPAM')).toBeNull()
    expect(refusMotif('12345')).toBeNull()
  })
})

describe('motifPropose — un point de départ, jamais une décision', () => {
  it('le premier mot distinctif du libellé', () => {
    expect(motifPropose(ligne(), [])).toBe('transmedical')
    expect(motifPropose(ligne({ libelle: 'VIR SEPA RECU /DE CPAM BOUCHES DU RHONE', montant: 48.2 }), [])).toBe('cpam')
    expect(motifPropose(ligne({ libelle: 'PRLV SEPA C.A.R.P.I.M.K.O' }), [])).toBe('carpimko')
  })

  it('lit le libellé brut quand l’import n’a gardé que le générique', () => {
    expect(motifPropose(ligne({ libelle: 'Mouvement bancaire', libelle_brut: '12/03/2025 | FRAIS TENUE DE COMPTE | -8,50' }), [])).toBe('frais')
  })

  it('ne propose rien quand aucun mot ne nomme personne', () => {
    expect(motifPropose(ligne({ libelle: 'PRLV SEPA' }), [])).toBeNull()
  })

  it('une référence seule : le plus long début commun à TOUTE sa famille', () => {
    const lignes = [
      ligne({ id: 'a', libelle: '8812345670001111', montant: 120 }),
      ligne({ id: 'b', libelle: '8812345670002222', montant: 80 }),
      ligne({ id: 'c', libelle: '8812399990003333', montant: 60 }),
    ]
    // Les trois partagent « 88123 » ; « 8812345670 » n'est commun qu'à deux d'entre elles. Le début
    // proposé est celui de la famille ENTIÈRE, pas de la paire la plus proche.
    expect(motifPropose(lignes[0], lignes)).toBe('88123')
    expect(motifPropose(lignes[0], lignes.slice(0, 2))).toBe('881234567000')
  })

  it('deux références qui ne partagent que quatre chiffres ne forment pas une famille', () => {
    // Quatre chiffres se retrouvent par hasard dans une date ou un montant, et la base refuse un motif de
    // chiffres seuls plus court que cinq : proposer « 8812 » serait proposer un motif qu'on ne peut pas retenir.
    const a = ligne({ id: 'a', libelle: '8812345670001111', montant: 120 })
    const b = ligne({ id: 'b', libelle: '8812999990002222', montant: 80 })
    expect(motifPropose(a, [a, b])).toBeNull()
  })

  it('une référence sans famille ne propose rien, et la famille ne se cherche que dans le même sens', () => {
    const encaissement = ligne({ id: 'a', libelle: '8812345670001111', montant: 120 })
    const paiement = ligne({ id: 'b', libelle: '8812345670002222', montant: -80 })
    expect(motifPropose(encaissement, [encaissement])).toBeNull()
    expect(motifPropose(encaissement, [encaissement, paiement])).toBeNull()
  })
})

describe('mouvementATraiter — ce que le lot peut affecter', () => {
  it('à traiter seulement, jamais un virement personnel ni un mouvement de zéro euro', () => {
    expect(mouvementATraiter(ligne(), AUCUN_HORS_DES_LOTS)).toBe(true)
    expect(mouvementATraiter(ligne({ statut: 'ignoree' }), AUCUN_HORS_DES_LOTS)).toBe(false)
    expect(mouvementATraiter(ligne({ statut: 'rapprochee', piece_id: 'p1' }), AUCUN_HORS_DES_LOTS)).toBe(false)
    // Défensif : l'écran classe un virement personnel « ignoré », mais la marque seule doit suffire à
    // l'écarter — la base refuserait de l'affecter, et le lot entier avec lui.
    expect(mouvementATraiter(ligne({ prelevement_personnel: true }), AUCUN_HORS_DES_LOTS)).toBe(false)
    expect(mouvementATraiter(ligne({ montant: 0 }), AUCUN_HORS_DES_LOTS)).toBe(false)
  })
})

describe('mouvementsCouverts — ce qu’une règle nouvelle proposerait', () => {
  it('les seuls mouvements à traiter, du même sens, que le motif désigne', () => {
    const lignes = [
      ligne({ id: 'a' }),
      ligne({ id: 'b', libelle: 'PRLV SEPA TRANSMEDICAL ECH/150425' }),
      ligne({ id: 'c', montant: 38.4 }),
      ligne({ id: 'd', statut: 'rapprochee', categorie_id: 'cat-honoraires' }),
      ligne({ id: 'e', statut: 'ignoree' }),
      ligne({ id: 'f', statut: 'ignoree', prelevement_personnel: true }),
      ligne({ id: 'g', montant: 0 }),
      ligne({ id: 'h', libelle: 'PRLV SEPA SWISSLIFE' }),
    ]
    expect(mouvementsCouverts('TRANSMEDICAL', 'decaissement', lignes, AUCUN_HORS_DES_LOTS).map((l) => l.id)).toEqual(['a', 'b'])
    expect(mouvementsCouverts('', 'decaissement', lignes, AUCUN_HORS_DES_LOTS)).toEqual([])
  })
})

describe('regleApplicable — une règle, plusieurs, ou un conflit', () => {
  it('aucune : pas de motif, l’autre sens, ou zéro euro', () => {
    expect(regleApplicable(ligne({ libelle: 'PRLV SEPA SWISSLIFE' }), [regle()])).toEqual({ etat: 'aucune' })
    expect(regleApplicable(ligne({ montant: 38.4 }), [regle()])).toEqual({ etat: 'aucune' })
    expect(regleApplicable(ligne({ montant: 0 }), [regle({ sens: 'encaissement' }), regle()])).toEqual({ etat: 'aucune' })
  })

  it('une seule règle : proposée', () => {
    const r = regle()
    expect(regleApplicable(ligne(), [r])).toEqual({ etat: 'proposee', regle: r })
  })

  it('plusieurs règles d’accord sur la catégorie : la plus précise est montrée', () => {
    const large = regle({ id: 'r1', motif: 'transmedical' })
    const precise = regle({ id: 'r2', motif: 'sepa transmedical' })
    expect(regleApplicable(ligne(), [large, precise])).toEqual({ etat: 'proposee', regle: precise })
  })

  it('d’accord sans que l’une contienne l’autre : aucun conflit, la plus longue est montrée', () => {
    const cpam = regle({ id: 'r1', motif: 'cpam', sens: 'encaissement', categorie_id: 'cat-recettes' })
    const soins = regle({ id: 'r2', motif: 'soins', sens: 'encaissement', categorie_id: 'cat-recettes' })
    expect(regleApplicable(ligne({ libelle: 'VIR CPAM 13 SOINS', montant: 48.2 }), [cpam, soins]))
      .toEqual({ etat: 'proposee', regle: soins })
  })

  it('en désaccord, la plus précise l’emporte quand elle CONTIENT les autres', () => {
    const large = regle({ id: 'r1', motif: 'amazon', categorie_id: 'cat-achats' })
    const precise = regle({ id: 'r2', motif: 'amazon prime', categorie_id: 'cat-autre' })
    expect(regleApplicable(ligne({ libelle: 'CB AMAZON PRIME 12/03' }), [large, precise])).toEqual({ etat: 'proposee', regle: precise })
  })

  it('en désaccord sans que l’une contienne l’autre : aucune n’est proposée', () => {
    const cpam = regle({ id: 'r1', motif: 'cpam', sens: 'encaissement', categorie_id: 'cat-recettes' })
    const bouches = regle({ id: 'r2', motif: 'bouches', sens: 'encaissement', categorie_id: 'cat-frais' })
    expect(regleApplicable(ligne({ libelle: 'VIR CPAM BOUCHES DU RHONE', montant: 48.2 }), [cpam, bouches]))
      .toEqual({ etat: 'conflit', regles: [cpam, bouches] })
  })
})

describe('planAffectationParRegles — ce que « Affecter les N » écrirait', () => {
  const regles = [
    regle(),
    regle({ id: 'r2', motif: 'cpam', sens: 'encaissement', categorie_id: 'cat-recettes' }),
    regle({ id: 'r3', motif: 'frais', categorie_id: 'cat-frais' }),
  ]

  it('propose les mouvements à traiter qu’une règle désigne, et rien d’autre', () => {
    const lignes = [
      ligne({ id: 'a' }),
      ligne({ id: 'b', libelle: 'VIR CPAM 13', montant: 48.2 }),
      ligne({ id: 'c', libelle: 'FRAIS TENUE DE COMPTE', montant: -8.5 }),
      ligne({ id: 'd', libelle: 'PRLV SEPA SWISSLIFE' }),
      ligne({ id: 'e', statut: 'rapprochee', piece_id: 'p1' }),
      ligne({ id: 'f', statut: 'ignoree' }),
    ]
    const plan = planAffectationParRegles(lignes, regles, [HONORAIRES, RECETTES, FRAIS], false, aucunJustificatif, AUCUN_HORS_DES_LOTS)
    expect(plan.propositions.map((p) => `${p.ligne.id}:${p.categorie.id}:${p.regle.id}`))
      .toEqual(['a:cat-honoraires:r1', 'b:cat-recettes:r2', 'c:cat-frais:r3'])
    expect(plan.refus).toEqual([])
    expect(plan.conflits).toEqual([])
  })

  it('sur un dossier assujetti, une règle de recette sans taux ne range rien, et dit où le taux se choisit', () => {
    const plan = planAffectationParRegles([ligne({ id: 'b', libelle: 'VIR CPAM 13', montant: 48.2 })], regles, [HONORAIRES, RECETTES, FRAIS], true, aucunJustificatif, AUCUN_HORS_DES_LOTS)
    expect(plan.propositions).toEqual([])
    expect(plan.refus.map((r) => [r.ligne.id, r.raison])).toEqual([['b', REFUS_REGLE_SANS_TAUX]])
  })

  it('sur un dossier assujetti, la règle de recette transmet son taux — exonération comprise', () => {
    for (const taux of [20, 0]) {
      const avecTaux = [regle({ id: 'r2', motif: 'client', sens: 'encaissement', categorie_id: 'cat-recettes', taux_tva: taux })]
      const plan = planAffectationParRegles([ligne({ id: 'b', libelle: 'VIR CLIENT DUPONT', montant: 120 })], avecTaux, [RECETTES], true, aucunJustificatif, AUCUN_HORS_DES_LOTS)
      expect(plan.refus).toEqual([])
      expect(plan.propositions.map((p) => [p.ligne.id, p.taux])).toEqual([['b', taux]])
    }
  })

  it('un taux gardé par la règle ne s’applique plus sur un dossier qui a cessé d’être assujetti, ni à une dépense', () => {
    const recette = regle({ id: 'r2', motif: 'client', sens: 'encaissement', categorie_id: 'cat-recettes', taux_tva: 20 })
    const plan = planAffectationParRegles([ligne({ id: 'b', libelle: 'VIR CLIENT DUPONT', montant: 120 })], [recette], [RECETTES], false, aucunJustificatif, AUCUN_HORS_DES_LOTS)
    expect(plan.propositions.map((p) => p.taux)).toEqual([null])
    const depense = planAffectationParRegles([ligne()], [regle({ taux_tva: 20 })], [HONORAIRES], true, aucunJustificatif, AUCUN_HORS_DES_LOTS)
    expect(depense.propositions.map((p) => p.taux)).toEqual([null])
  })

  it('une catégorie que la règle vise mais qu’on n’a pas lue est refusée, jamais devinée', () => {
    const plan = planAffectationParRegles([ligne()], regles, [RECETTES, FRAIS], false, aucunJustificatif, AUCUN_HORS_DES_LOTS)
    expect(plan.propositions).toEqual([])
    expect(plan.refus[0].raison).toMatch(/ne figure pas parmi les catégories lues/)
  })

  it('une catégorie dont le compte n’est plus de résultat est refusée', () => {
    const plan = planAffectationParRegles([ligne()], regles, [categorie({ compte_comptable: '108000' }), RECETTES, FRAIS], false, aucunJustificatif, AUCUN_HORS_DES_LOTS)
    expect(plan.propositions).toEqual([])
    expect(plan.refus[0].raison).toMatch(/pas de compte de charge ou de produit/)
  })

  it('les conflits sont rendus à part', () => {
    const conflit = regle({ id: 'r4', motif: 'sepa', categorie_id: 'cat-frais' })
    // « sepa » n'est pas un motif acceptable pour l'écran, mais la base ne le refuse pas : le plan doit
    // quand même savoir ne pas trancher.
    const plan = planAffectationParRegles([ligne()], [regle(), conflit], [HONORAIRES, FRAIS], false, aucunJustificatif, AUCUN_HORS_DES_LOTS)
    expect(plan.propositions).toEqual([])
    expect(plan.conflits.map((c) => c.regles.map((r) => r.id))).toEqual([['r1', 'r4']])
  })

  it('sans règle, rien', () => {
    expect(planAffectationParRegles([ligne()], [], [HONORAIRES], false, aucunJustificatif, AUCUN_HORS_DES_LOTS)).toEqual({ propositions: [], aRapprocher: [], refus: [], conflits: [], ecartesParLesVentes: [] })
  })
})

describe('justificatifPossible — un paiement qui a peut-être sa pièce ne s’affecte pas en lot', () => {
  const aucun = {
    pieces: [], piecesRapprochees: new Set<string>(), restesARegler: new Map<string, number>(), paiements: new Map(), cotisations: [],
    cotisationsRapprochees: new Set<string>(), ventes: AUCUN_CANDIDAT, facturesSources: AUCUNE_FACTURE_SOURCE,
  }

  it('une pièce du même montant dans la fenêtre du rapprochement — à valider comprise', () => {
    const justificatifs = { ...aucun, pieces: [piece({ tiers: null, statut: 'a_valider', date_piece: '2025-03-10' })] }
    expect(justificatifPossible(ligne(), justificatifs)).toMatch(/pièce du même montant/)
  })

  // regles-affectation#1 (relecture du 26/12/2026) : une pièce sans date, du même montant, ne se voyait pas — la fenêtre de jours
  // n'a rien à comparer —, et le lot des règles affectait le paiement qu'elle justifie peut-être. Sans fenêtre, dans le sens du
  // mouvement, jamais une pièce rapprochée ni l'exemplaire d'une source.
  describe('une pièce sans date du même montant (regles-affectation#1)', () => {
    const sansDate = (o: Partial<Piece> = {}) => piece({ tiers: null, date_piece: null, ...o })
    const PHRASE = 'Une pièce sans date du même montant attend un rapprochement.'
    it('dans le sens du mouvement, au centime, sans fenêtre de jours : le mouvement est « à rapprocher »', () => {
      expect(justificatifPossible(ligne(), { ...aucun, pieces: [sansDate()] })).toBe(PHRASE)
      expect(justificatifPossible(ligne({ date: '2026-12-31' }), { ...aucun, pieces: [sansDate({ montant_ttc: 38.41 })] })).toBe(PHRASE)
      expect(justificatifPossible(ligne(), { ...aucun, pieces: [sansDate({ statut: 'a_valider' })] })).toBe(PHRASE)
    })
    it('ni d’un autre montant, ni de l’autre sens, ni rapprochée, ni l’exemplaire d’une source, ni sans montant', () => {
      expect(justificatifPossible(ligne(), { ...aucun, pieces: [sansDate({ montant_ttc: 38.43 })] })).toBeNull()
      expect(justificatifPossible(ligne(), { ...aucun, pieces: [sansDate({ type_piece: 'vente' })] })).toBeNull()
      expect(justificatifPossible(ligne(), { ...aucun, pieces: [sansDate()], piecesRapprochees: new Set(['p1']) })).toBeNull()
      expect(justificatifPossible(ligne(), { ...aucun, pieces: [sansDate({ montant_ttc: null })] })).toBeNull()
      const sources: ReadonlySet<string> = new Set(['f1'])
      expect(justificatifPossible(ligne(), { ...aucun, pieces: [sansDate({ facture_id: 'f1' })], facturesSources: sources })).toBeNull()
    })
  })

  // RAPP2-Q3 (A) : la facture d'OpenAI de 24,00 USD convertie à 20,60 €, débitée 20,68 € frais de change compris, d'un
  // libellé où la lecture ne trouve pas le fournisseur. L'égalité au centime ne la voyait pas : le débit s'affectait en lot.
  describe('une pièce en devise, à la fourchette de change près (RAPP2-Q3)', () => {
    const facture = (o: Partial<Piece> = {}) => piece({
      tiers: 'OpenAI', devise: 'USD', montant_devise: 24, montant_ttc: 20.6, montant_ht: 20.6, date_piece: '2025-03-10', ...o,
    })
    const debit = (montant: number) => ligne({ libelle: 'CB CHATGPT SUBSCR SAN FRANCISCO', montant })
    it('retient le débit dans les 5 % du change, jamais au-delà', () => {
      // |20,68 − 20,60| / 20,60 = 0,39 % ; 21,62 € = 4,95 %, 21,64 € = 5,05 % ; 19,58 € = 4,95 %, 19,56 € = 5,05 %.
      expect(justificatifPossible(debit(-20.68), { ...aucun, pieces: [facture()] })).toBe('Une pièce en devise, d’un montant compatible au change près, attend un rapprochement.')
      expect(justificatifPossible(debit(-21.62), { ...aucun, pieces: [facture()] })).toMatch(/^Une pièce en devise/)
      expect(justificatifPossible(debit(-19.58), { ...aucun, pieces: [facture()] })).toMatch(/^Une pièce en devise/)
      expect(justificatifPossible(debit(-21.64), { ...aucun, pieces: [facture()] })).toBeNull()
      expect(justificatifPossible(debit(-19.56), { ...aucun, pieces: [facture()] })).toBeNull()
    })
    it('dans la fenêtre de l’appariement, sept jours', () => {
      expect(justificatifPossible(debit(-20.68), { ...aucun, pieces: [facture({ date_piece: '2025-03-05' })] })).toMatch(/^Une pièce en devise/)
      expect(justificatifPossible(debit(-20.68), { ...aucun, pieces: [facture({ date_piece: '2025-03-04' })] })).toBeNull()
    })
    it('jamais une pièce en euros, déjà payée, ni sans devise ; l’autre sens se dit en remboursement', () => {
      expect(justificatifPossible(debit(-20.68), { ...aucun, pieces: [facture({ devise: 'EUR' })] })).toBeNull()
      expect(justificatifPossible(debit(-20.68), { ...aucun, pieces: [facture({ devise: '' })] })).toBeNull()
      expect(justificatifPossible(debit(-20.68), { ...aucun, pieces: [facture({ id: 'px' })], piecesRapprochees: new Set(['px']) })).toBeNull()
      expect(justificatifPossible(debit(20.68), { ...aucun, pieces: [facture()] })).toMatch(/de sens contraire, n’est rapprochée d’aucun mouvement : ce mouvement en est peut-être le remboursement\.$/)
    })
    it('sans conversion lue, le montant d’origine au taux retenu (la convention de la BCE) entre dans la fourchette', () => {
      // 24 USD à 1,165 USD pour 1 € = 20,60 €.
      const nonConvertie = facture({ montant_ttc: null, montant_ht: null, taux_change: 1.165 })
      expect(justificatifPossible(debit(-20.68), { ...aucun, pieces: [nonConvertie] })).toMatch(/^Une pièce en devise, d’un montant compatible/)
      expect(justificatifPossible(debit(-21.64), { ...aucun, pieces: [nonConvertie] })).toBeNull()
    })
    // Le taux manque : la fourchette n'a rien à comparer, et le signal tombe du côté prudent, quel que soit le montant.
    it('le taux manque : retenu du côté prudent, quel que soit le montant, et dit', () => {
      const sansTaux = facture({ montant_ttc: null, montant_ht: null, taux_change: null })
      expect(justificatifPossible(debit(-20.68), { ...aucun, pieces: [sansTaux] })).toBe(PHRASE_DEVISE_SANS_TAUX)
      expect(justificatifPossible(debit(-999.99), { ...aucun, pieces: [sansTaux] })).toBe(PHRASE_DEVISE_SANS_TAUX)
      expect(PHRASE_DEVISE_SANS_TAUX).toMatch(/7 jours au plus.*n’a pas encore de taux de change.*Convertissez-la depuis sa fiche\.$/)
      // Ni montant d'origine ni taux : le même doute.
      expect(justificatifPossible(debit(-5), { ...aucun, pieces: [facture({ montant_ttc: null, montant_devise: null, taux_change: null })] }))
        .toBe(PHRASE_DEVISE_SANS_TAUX)
      // Le sens se lit au montant d'origine : un crédit face à un achat en devise en est peut-être le remboursement.
      expect(justificatifPossible(debit(20.68), { ...aucun, pieces: [sansTaux] })).toBe(PHRASE_DEVISE_SANS_TAUX_SENS_CONTRAIRE)
      expect(justificatifPossible(debit(20.68), { ...aucun, pieces: [facture({ montant_ttc: null, montant_devise: -24, taux_change: null })] }))
        .toBe(PHRASE_DEVISE_SANS_TAUX)
    })
    it('le taux manque : dans la fenêtre de l’appariement, datée, jamais payée ni en euros', () => {
      const sansTaux = (o: Partial<Piece> = {}) => facture({ montant_ttc: null, montant_ht: null, taux_change: null, ...o })
      expect(justificatifPossible(debit(-20.68), { ...aucun, pieces: [sansTaux({ date_piece: '2025-03-05' })] })).toBe(PHRASE_DEVISE_SANS_TAUX)
      expect(justificatifPossible(debit(-20.68), { ...aucun, pieces: [sansTaux({ date_piece: '2025-03-04' })] })).toBeNull()
      expect(justificatifPossible(debit(-20.68), { ...aucun, pieces: [sansTaux({ date_piece: null })] })).toBeNull()
      expect(justificatifPossible(debit(-20.68), { ...aucun, pieces: [sansTaux({ id: 'px' })], piecesRapprochees: new Set(['px']) })).toBeNull()
      expect(justificatifPossible(debit(-20.68), { ...aucun, pieces: [sansTaux({ devise: 'EUR', montant_devise: null })] })).toBeNull()
      expect(justificatifPossible(debit(-20.68), { ...aucun, pieces: [sansTaux({ devise: '' })] })).toBeNull()
    })
  })

  it('une échéance de cotisation du même montant', () => {
    const justificatifs = { ...aucun, cotisations: [cotisation({ montant_appele: 38.4, echeance: '2025-03-10' })] }
    expect(justificatifPossible(ligne(), justificatifs)).toMatch(/échéance de cotisation/)
  })

  it('une pièce de ce tiers non rapprochée, quel que soit son montant', () => {
    const justificatifs = { ...aucun, pieces: [piece({ montant_ttc: 76.8, montant_ht: 76.8, date_piece: '2025-06-01' })] }
    expect(justificatifPossible(ligne(), justificatifs)).toMatch(/justificatif de ce tiers/)
  })

  it('une pièce déjà rapprochée, d’un autre tiers ou de l’autre sens ne retient rien', () => {
    const rapprochee = piece({ id: 'p1' })
    expect(justificatifPossible(ligne(), { ...aucun, pieces: [rapprochee], piecesRapprochees: new Set(['p1']) })).toBeNull()
    expect(justificatifPossible(ligne(), { ...aucun, pieces: [piece({ tiers: 'Swisslife', montant_ttc: 90, montant_ht: 90 })] })).toBeNull()
    expect(justificatifPossible(ligne(), { ...aucun, pieces: [piece({ type_piece: 'vente', montant_ttc: 90, montant_ht: 90 })] })).toBeNull()
    expect(justificatifPossible(ligne(), aucun)).toBeNull()
  })

  // LA FENÊTRE DE L'APPARIEMENT (relecture du 31/10/2026) : la facture d'un abonnement datée du 30 avril, prélevée le 7 mai,
  // d'un tiers que le libellé ne nomme pas. À cinq jours, elle échappait au montant, et le lot affectait le prélèvement.
  it('une pièce du même montant à sept jours retient le lot ; à huit, non', () => {
    const prlv = ligne({ date: '2025-05-07', libelle: 'PRLV SEPA TELECOM PRO 0425' })
    const facture = (date: string) => ({ ...aucun, pieces: [piece({ tiers: 'SFR Business', date_piece: date })] })
    expect(justificatifPossible(prlv, facture('2025-04-30'))).toBe('Une pièce du même montant attend un rapprochement.')
    expect(justificatifPossible(prlv, facture('2025-05-14'))).toBe('Une pièce du même montant attend un rapprochement.')
    expect(justificatifPossible(prlv, facture('2025-04-29'))).toBeNull()
    expect(justificatifPossible(prlv, facture('2025-05-15'))).toBeNull()
  })

  it('une échéance de cotisation à sept jours retient le lot ; à huit, non', () => {
    const avec = (echeance: string) => ({ ...aucun, cotisations: [cotisation({ montant_appele: 38.4, echeance })] })
    expect(justificatifPossible(ligne(), avec('2025-03-05'))).toMatch(/échéance de cotisation/)
    expect(justificatifPossible(ligne(), avec('2025-03-04'))).toBeNull()
  })

  // DANS LES DEUX SENS : une pièce de sens contraire n'est plus proposée au rapprochement (`candidatsPieces`), mais un
  // mouvement du même montant en est peut-être le remboursement — le lot ne l'affecte pas, et le dit autrement.
  it('une pièce du même montant de sens contraire retient le lot, et se dit telle', () => {
    const remboursement = ligne({ montant: 38.4, libelle: 'VIR SEPA RECU /DE ETS BERNARD' })
    const achat = { ...aucun, pieces: [piece({ tiers: 'SFR Business', date_piece: '2025-03-10' })] }
    expect(justificatifPossible(remboursement, achat)).toMatch(/^Une pièce du même montant, de sens contraire/)
    // Le même montant dans le bon sens l'emporte, et se dit comme avant.
    const deux = { ...achat, pieces: [...achat.pieces, piece({ id: 'p2', type_piece: 'vente', tiers: null, date_piece: '2025-03-11' })] }
    expect(justificatifPossible(remboursement, deux)).toBe('Une pièce du même montant attend un rapprochement.')
  })

  // UNE PIÈCE PAYÉE EN PARTIE ATTEND SON SOLDE : rapprochée de son acompte, elle échappait aux questions précédentes, et le
  // solde affecté en lot aurait compté la dépense une seconde fois.
  it('une pièce payée en partie de ce tiers, ou dont le reste vaut le mouvement', () => {
    const acomptee = piece({ id: 'p1', montant_ttc: 100, montant_ht: 100, date_piece: '2025-01-15' })
    const avecReste = (p: Piece, reste: number) => ({ ...aucun, pieces: [p], piecesRapprochees: new Set([p.id]), restesARegler: new Map([[p.id, reste]]) })
    expect(justificatifPossible(ligne(), avecReste(acomptee, 61.6))).toMatch(/payée en partie attend son solde/)
    // Un autre tiers, mais dont le reste vaut le mouvement.
    const autre = piece({ id: 'p2', tiers: 'Swisslife', montant_ttc: 100, montant_ht: 100 })
    expect(justificatifPossible(ligne(), avecReste(autre, 38.4))).toMatch(/payée en partie attend son solde/)
    // Gardes symétriques : un autre tiers et un autre reste, l'autre sens, ou une pièce réglée — sans reste à régler.
    expect(justificatifPossible(ligne(), avecReste(autre, 50))).toBeNull()
    expect(justificatifPossible(ligne(), avecReste({ ...acomptee, type_piece: 'vente' }, 61.6))).toBeNull()
    expect(justificatifPossible(ligne(), { ...aucun, pieces: [acomptee], piecesRapprochees: new Set(['p1']) })).toBeNull()
  })

  it('le plan met ces mouvements à rapprocher, jamais dans le lot', () => {
    const justificatifs = { ...aucun, pieces: [piece({ montant_ttc: 76.8, montant_ht: 76.8, date_piece: '2025-06-01' })] }
    const plan = planAffectationParRegles([ligne(), ligne({ id: 'l2', libelle: 'FRAIS TENUE DE COMPTE', montant: -8.5 })],
      [regle(), regle({ id: 'r3', motif: 'frais', categorie_id: 'cat-frais' })], [HONORAIRES, FRAIS], false,
      (l) => justificatifPossible(l, justificatifs), AUCUN_HORS_DES_LOTS)
    expect(plan.propositions.map((p) => p.ligne.id)).toEqual(['l2'])
    expect(plan.aRapprocher.map((r) => [r.ligne.id, r.regle.id])).toEqual([['l1', 'r1']])
    expect(plan.aRapprocher[0].raison).toMatch(/justificatif de ce tiers/)
  })
})

describe('totauxParCategorie — le lot relu avant de cliquer', () => {
  it('compte et somme par catégorie, dans l’ordre des catégories, au centime', () => {
    const plan = planAffectationParRegles([
      ligne({ id: 'a', libelle: 'VIR CPAM', montant: 0.1 }),
      ligne({ id: 'b', libelle: 'VIR CPAM', montant: 0.2 }),
      ligne({ id: 'c', libelle: 'FRAIS CB', montant: -8.5 }),
      ligne({ id: 'd' }),
    ], [
      regle(),
      regle({ id: 'r2', motif: 'cpam', sens: 'encaissement', categorie_id: 'cat-recettes' }),
      regle({ id: 'r3', motif: 'frais', categorie_id: 'cat-frais' }),
    ], [RECETTES, FRAIS, HONORAIRES], false, aucunJustificatif, AUCUN_HORS_DES_LOTS)
    expect(totauxParCategorie(plan.propositions).map((t) => [t.categorie.id, t.nombre, t.montant])).toEqual([
      ['cat-honoraires', 1, -38.4],
      ['cat-frais', 1, -8.5],
      ['cat-recettes', 2, 0.3],
    ])
  })
})

describe('totauxParCategorie — deux catégories au même rang', () => {
  it('se rangent par libellé, quel que soit l’ordre des mouvements', () => {
    const assurance = categorie({ id: 'cat-assurance', code: 'assurance', libelle: 'Assurance', ordre: 50, compte_comptable: '616000' })
    const abonnements = categorie({ id: 'cat-abonnements', code: 'abonnements', libelle: 'Abonnements', ordre: 50, compte_comptable: '651000' })
    const plan = planAffectationParRegles([
      ligne({ id: 'a', libelle: 'PRLV SEPA SWISSLIFE' }),
      ligne({ id: 'b' }),
    ], [
      regle({ id: 'r1', motif: 'swisslife', categorie_id: 'cat-assurance' }),
      regle({ id: 'r2', motif: 'transmedical', categorie_id: 'cat-abonnements' }),
    ], [assurance, abonnements], false, aucunJustificatif, AUCUN_HORS_DES_LOTS)
    expect(totauxParCategorie(plan.propositions).map((t) => t.categorie.libelle)).toEqual(['Abonnements', 'Assurance'])
  })
})

// Le lot d'un dossier à un seul compte (drapeau baissé : la banque du rôle) — l'envoi d'hier.
function lotDuRole(propositions: Parameters<typeof envoisDuLot>[0], taille?: number) {
  const lot = envoisDuLot(propositions, PLAN_PAR_DEFAUT, banquesDuDossier({ etat: 'sans_objet' }, PLAN_PAR_DEFAUT), taille)
  if ('refus' in lot) throw new Error(lot.refus)
  return lot.envois
}

describe('envoisDuLot — la banque de chaque mouvement (MCB5)', () => {
  const COMPTES: LectureDesComptes = { etat: 'lus', comptes: [
    { id: 'P', libelle: 'Principal', principal: true, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: null, clos_le: null },
    { id: 'S', libelle: 'Second', principal: false, fin_d_identifiant: null, compte: '512200', compte_propre_depuis: '2025-01-01', ouvert_le: null, clos_le: null },
  ] }
  const lot = (comptes: LectureDesComptes) => {
    const plan = planAffectationParRegles([ligne({ id: 'a', compte_bancaire_id: 'P' }), ligne({ id: 'b', compte_bancaire_id: 'S' })], [regle()], [HONORAIRES], false,
      aucunJustificatif, AUCUN_HORS_DES_LOTS)
    return envoisDuLot(plan.propositions, PLAN_PAR_DEFAUT, banquesDuDossier(comptes, PLAN_PAR_DEFAUT))
  }
  it('chaque écriture au 512 du compte de son mouvement : le principal au rôle, le second au sien', () => {
    const l = lot(COMPTES)
    if ('refus' in l) throw new Error(l.refus)
    expect(l.envois[0].map((e) => e.ecritures.find((x) => x.compte.startsWith('512'))?.compte)).toEqual([PLAN_PAR_DEFAUT.banque, '512200'])
  })
  it('des comptes illisibles ou en cours de lecture retiennent tout le lot : rien ne part', () => {
    expect(lot({ etat: 'illisible', motif: 'coupée' })).toHaveProperty('refus')
    expect(lot({ etat: 'en_cours' })).toHaveProperty('refus')
  })
})

describe('envoisDuLot — ce qui part vers la base', () => {
  it('l’écriture de chaque mouvement est celle de l’affectation à l’unité, dans l’ordre du lot', () => {
    const plan = planAffectationParRegles([ligne({ id: 'a' }), ligne({ id: 'b', libelle: 'VIR CPAM', montant: 48.2 })],
      [regle(), regle({ id: 'r2', motif: 'cpam', sens: 'encaissement', categorie_id: 'cat-recettes' })],
      [HONORAIRES, RECETTES], false, aucunJustificatif, AUCUN_HORS_DES_LOTS)
    expect(lotDuRole(plan.propositions)).toEqual([[
      { ligne_bancaire_id: 'a', categorie_id: 'cat-honoraires', taux_tva: null, ecritures: ecritureDuMouvement(plan.propositions[0].ligne, '622600', null, PLAN_PAR_DEFAUT) },
      { ligne_bancaire_id: 'b', categorie_id: 'cat-recettes', taux_tva: null, ecritures: ecritureDuMouvement(plan.propositions[1].ligne, '706000', null, PLAN_PAR_DEFAUT) },
    ]])
  })

  it('une recette taxée part avec son taux, et l’écriture à trois lignes qu’il donne', () => {
    const plan = planAffectationParRegles([ligne({ id: 'b', libelle: 'VIR CLIENT DUPONT', montant: 120 })],
      [regle({ id: 'r2', motif: 'client', sens: 'encaissement', categorie_id: 'cat-recettes', taux_tva: 20 })],
      [RECETTES], true, aucunJustificatif, AUCUN_HORS_DES_LOTS)
    const [[envoi]] = lotDuRole(plan.propositions)
    expect(envoi.taux_tva).toBe(20)
    expect(envoi.ecritures.map((e) => [e.compte, e.sens, e.montant])).toEqual([
      ['706000', 'credit', 100],
      ['445710', 'credit', 20],
      ['512000', 'debit', 120],
    ])
  })

  it('découpe le lot en envois de la taille demandée, sans rien perdre ni doubler', () => {
    const lignes = Array.from({ length: 5 }, (_, i) => ligne({ id: `l${i}` }))
    const plan = planAffectationParRegles(lignes, [regle()], [HONORAIRES], false, aucunJustificatif, AUCUN_HORS_DES_LOTS)
    const envois = lotDuRole(plan.propositions, 2)
    expect(envois.map((e) => e.map((a) => a.ligne_bancaire_id))).toEqual([['l0', 'l1'], ['l2', 'l3'], ['l4']])
  })

  it('cent par envoi : le délai de la base se mesure à cette taille', () => {
    expect(TAILLE_ENVOI_AFFECTATION).toBe(100)
    const lignes = Array.from({ length: 250 }, (_, i) => ligne({ id: `l${i}` }))
    const plan = planAffectationParRegles(lignes, [regle()], [HONORAIRES], false, aucunJustificatif, AUCUN_HORS_DES_LOTS)
    expect(lotDuRole(plan.propositions).map((e) => e.length)).toEqual([100, 100, 50])
  })
})

describe('sensDuMouvement', () => {
  it('encaissement, décaissement, ou rien pour zéro euro', () => {
    expect(sensDuMouvement({ montant: 12 })).toBe('encaissement')
    expect(sensDuMouvement({ montant: -12 })).toBe('decaissement')
    expect(sensDuMouvement({ montant: 0 })).toBeNull()
  })
})

// Filet du 01/01/2027 — les bornes des motifs et le départage des règles (filet-regles#2 à #4).
describe('Filet du 01/01/2027 — reglesAffectation : les bornes', () => {
  it('deux règles d’accord sur la catégorie, motifs de même longueur : la première l’emporte, et son taux avec elle (#2)', () => {
    // « cpam » et « soin » ont quatre lettres, la même catégorie, des taux différents (0 et 20) : aujourd'hui, l'ordre des
    // règles tranche, et c'est celle à 0 % qui est proposée.
    const r1 = regle({ id: 'r1', motif: 'cpam', sens: 'encaissement', categorie_id: 'cat-recettes', taux_tva: 0 })
    const r2 = regle({ id: 'r2', motif: 'soin', sens: 'encaissement', categorie_id: 'cat-recettes', taux_tva: 20 })
    const credit = ligne({ libelle: 'VIR CPAM SOIN', montant: 120 })
    expect(regleApplicable(credit, [r1, r2])).toEqual({ etat: 'proposee', regle: r1 })
    expect(regleApplicable(credit, [r2, r1])).toEqual({ etat: 'proposee', regle: r2 })
  })

  it('une référence de lettres et de chiffres est distinctive à six caractères, pas à cinq (#3)', () => {
    expect(motDistinctif('ab1234')).toBe(true)
    expect(motDistinctif('ab123')).toBe(false)
    expect(refusMotif('AB1234')).toBeNull()
    expect(refusMotif('AB123')).toMatch(/type d’opération/)
  })

  it('une référence seule de cinq chiffres exactement ne propose rien ; de six, si sa famille la partage (#4)', () => {
    const a = ligne({ id: 'a', libelle: 'VIR 12345', montant: 50 })
    const b = ligne({ id: 'b', libelle: 'VIR 12345', montant: 60 })
    expect(motifPropose(a, [a, b])).toBeNull()
    const a6 = ligne({ id: 'a', libelle: 'VIR 123456', montant: 50 })
    const b6 = ligne({ id: 'b', libelle: 'VIR 123456', montant: 60 })
    expect(motifPropose(a6, [a6, b6])).toBe('123456')
  })
})
