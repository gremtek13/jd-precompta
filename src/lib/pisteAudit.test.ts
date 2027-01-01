import { describe, expect, it } from 'vitest'
import {
  absenceFec,
  designationDUnePiece,
  genererPisteAuditCsv,
  nomFichierPisteAudit,
  pisteAudit,
  rupturesPisteAudit,
  type LignePisteAudit,
  type RegistreAudit,
} from './pisteAudit'
import { CHAMPS_BNC_NON_EXPORTES, genererFec, referenceDUnePiece } from './fec'
import type { LettrageDeLigne } from './lettrage'
import { COMPTE_BANQUE } from './comptes'
import { analyserEcritures } from './ecritures'
import type { ModeleComptable } from './engagement'
import type { ANouveau, Categorie, EcritureBrouillon, Immobilisation, LigneBancaire, Piece, VehiculeDossier } from './types'
import { A_NOUVEAU_NON_VALIDE } from '../test/ecritures'
import { SANS_ECRITURE_DE_VENTE, SANS_EXEMPLAIRE, SANS_VENTE_FACTUREE } from '../test/ventesFacturees'
import { PLAN_DECALE, PLAN_PAR_DEFAUT } from './planComptable'
import { OPERATIONS_DE_CAISSE_ABSENTES } from './controlesDeLaCaisse'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT, modeleDeTest } from '../test/modeles'
import { banquesDuDossier } from './banqueDuMouvement'
import { PARTS_PERSONNELLES_ABSENTES } from './partsPersonnellesDesMoteurs'

// Le lettrage d'un fichier (lib/lettrage.ts) : vide, sauf dans les tests qui le calculent comme l'écran.
const SANS_LETTRAGE: ReadonlyMap<string, LettrageDeLigne> = new Map()

// Sans registre : la plupart de ces cas n'ont pas de dotation, donc rien à y chercher.
const SANS_REGISTRE: RegistreAudit = { ouverture: null, immobilisations: [], factures: [], vehicules: [], ventes: SANS_VENTE_FACTUREE, caisse: OPERATIONS_DE_CAISSE_ABSENTES, plan: PLAN_PAR_DEFAUT, banques: { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null } }

const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }

const piece = (id: string, o: Partial<Piece> = {}): Piece => ({
  id, dossier_id: 'd1', nom_fichier: `${id}.pdf`, chemin_stockage: '', statut: 'validee',
  type_piece: 'achat', date_piece: '2026-03-10', montant_ht: null, montant_tva: null,
  montant_ttc: 100, tiers: null, categorie_id: 'c1', sous_dossier_id: null, notes: null,
  created_at: '2026-03-10T00:00:00Z', ...o,
} as Piece)

const ecriture = (o: Partial<EcritureBrouillon> = {}): EcritureBrouillon => ({
  id: `e-${o.compte ?? '606100'}-${o.piece_id ?? 'nulle'}`, dossier_id: 'd1', piece_id: 'p1',
  ligne_bancaire_id: null, date: '2026-03-10', libelle: 'Fournisseur', sens: 'debit',
  statut: 'proposee', compte: '606100', montant: 100, created_at: '2026-03-10T00:00:00Z', ...o,
} as EcritureBrouillon)

describe('rupturesPisteAudit', () => {
  it('signale une écriture qui ne désigne aucun justificatif', () => {
    const orpheline = ecriture({ piece_id: null, montant: 199.99 })
    const ruptures = rupturesPisteAudit([ecriture(), orpheline], new Set(), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null })
    expect(ruptures).toHaveLength(1)
    expect(ruptures[0].motif).toBe('sans_justificatif')
    expect(ruptures[0].ecriture.montant).toBe(199.99)
  })

  it("signale une contrepartie banque qui n'indique aucun mouvement", () => {
    // Ne peut venir que d'une ligne bancaire supprimée : l'insertion pose toujours le lien.
    const ruptures = rupturesPisteAudit([ecriture({ compte: COMPTE_BANQUE, ligne_bancaire_id: null })], new Set(), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null })
    expect(ruptures.map((r) => r.motif)).toEqual(['sans_mouvement'])
  })

  it('reconnaît la banque du PLAN du dossier (ligne 43, § 2.4), dans les ruptures comme dans la piste', () => {
    const sansMouvement = ecriture({ compte: PLAN_DECALE.banque, ligne_bancaire_id: null })
    expect(rupturesPisteAudit([sansMouvement], new Set(), PLAN_DECALE, { cas: 'role', compte: PLAN_DECALE.banque, connus: null }).map((r) => r.motif)).toEqual(['sans_mouvement'])
    expect(rupturesPisteAudit([sansMouvement], new Set(), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null })).toEqual([])
    const [ligne] = pisteAudit([sansMouvement], [], [], [], { ...SANS_REGISTRE, plan: PLAN_DECALE }, PARTS_PERSONNELLES_ABSENTES)
    expect(ligne.manque).toContain('mouvement bancaire')
    expect(pisteAudit([sansMouvement], [], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)[0].manque).not.toContain('mouvement bancaire')
  })

  it('ne signale pas une contrepartie banque correctement reliée', () => {
    expect(rupturesPisteAudit([ecriture({ compte: COMPTE_BANQUE, ligne_bancaire_id: 'l1' })], new Set(), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null })).toEqual([])
  })

  it("ne signale pas une écriture de charge sans ligne bancaire — ce n'est pas une contrepartie", () => {
    // Le cas NORMAL et de loin le plus fréquent : la ligne de charge n'a jamais de lien bancaire,
    // seule la contrepartie en porte un. Confondre les deux ferait crier au loup sur tout le brouillon.
    expect(rupturesPisteAudit([ecriture({ compte: '606100', ligne_bancaire_id: null })], new Set(), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null })).toEqual([])
  })

  it('rend les DEUX ruptures quand une contrepartie a tout perdu', () => {
    const ruptures = rupturesPisteAudit([ecriture({ compte: COMPTE_BANQUE, piece_id: null, ligne_bancaire_id: null })], new Set(), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null })
    expect(ruptures.map((r) => r.motif).sort()).toEqual(['sans_justificatif', 'sans_mouvement'])
  })

  it('rend une liste vide sur un brouillon sain', () => {
    expect(rupturesPisteAudit([ecriture(), ecriture({ compte: COMPTE_BANQUE, ligne_bancaire_id: 'l1' })], new Set(), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null })).toEqual([])
  })

  // Ligne 26.6 : l'écriture d'un mouvement affecté à une catégorie n'a pas de pièce, par
  // construction — son justificatif est le relevé.
  const encaissement = [
    ecriture({ piece_id: null, ligne_bancaire_id: 'l-cpam', compte: '706000', sens: 'credit', montant: 250 }),
    ecriture({ piece_id: null, ligne_bancaire_id: 'l-cpam', compte: COMPTE_BANQUE, sens: 'debit', montant: 250 }),
  ]

  it('ne signale pas l’écriture d’un mouvement affecté : son justificatif est le relevé', () => {
    expect(rupturesPisteAudit(encaissement, new Set(['l-cpam']), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null })).toEqual([])
    // Le garde symétrique : sans l'affectation, ce sont deux écritures sans justificatif.
    expect(rupturesPisteAudit(encaissement, new Set(), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null }).map((r) => r.motif)).toEqual(['sans_justificatif', 'sans_justificatif'])
  })

  it('redevient une rupture quand le mouvement a disparu', () => {
    // `ecritures_brouillon.ligne_bancaire_id` est en `ON DELETE SET NULL` : un relevé retiré laisse
    // l'écriture sans rien derrière.
    const perdue = encaissement.map((e) => ({ ...e, ligne_bancaire_id: null }))
    expect(rupturesPisteAudit(perdue, new Set(['l-cpam']), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null }).map((r) => r.motif).sort())
      .toEqual(['sans_justificatif', 'sans_justificatif', 'sans_mouvement'])
  })
})

describe("l'angle mort que ce module ferme", () => {
  // Le cœur du chantier : cette écriture existe, pèse 199,99 € et n'est vue par rien.
  const orpheline = ecriture({ piece_id: null, montant: 199.99, compte: '606100' })
  const saine = ecriture({ piece_id: 'p1', montant: 100 })

  it('est invisible aux trois contrôles de analyserEcritures', () => {
    const { nbSansContrepartie, groupesDesequilibres, piecesDesynchronisees } =
      analyserEcritures([orpheline], [], true, new Map(), TRESORERIE, null, SANS_EXEMPLAIRE, banquesDuDossier({ etat: 'sans_objet' }, TRESORERIE.plan), PARTS_PERSONNELLES_ABSENTES)
    expect(nbSansContrepartie).toBe(0)
    expect(groupesDesequilibres).toEqual([])
    expect(piecesDesynchronisees).toEqual([])
  })

  it('est absente du FEC', () => {
    const categories: Categorie[] = []
    const lignes = genererFec([orpheline, saine], [piece('p1')], categories, [], modeleDeTest('tresorerie'), [], SANS_LETTRAGE, SANS_ECRITURE_DE_VENTE, OPERATIONS_DE_CAISSE_ABSENTES, CHAMPS_BNC_NON_EXPORTES).split('\r\n').filter(Boolean)
    // En-tête + la seule écriture justifiée : l'orpheline n'y est pas.
    expect(lignes).toHaveLength(2)
    expect(lignes.join('\n')).not.toContain('199,99')
  })

  it('mais pèse dans les totaux — et absenceFec chiffre exactement ce que le FEC ne dira pas', () => {
    expect(absenceFec([orpheline, saine], new Set())).toEqual({ nb: 1, debit: 199.99, credit: 0 })
  })
})

describe('absenceFec', () => {
  it('sépare le débit du crédit', () => {
    const r = absenceFec([
      ecriture({ piece_id: null, montant: 10, sens: 'debit' }),
      ecriture({ piece_id: null, montant: 4, sens: 'credit' }),
      ecriture({ piece_id: 'p1', montant: 999, sens: 'debit' }),
    ], new Set())
    expect(r).toEqual({ nb: 2, debit: 10, credit: 4 })
  })

  it('rend des zéros sur un brouillon sain', () => {
    expect(absenceFec([ecriture(), ecriture({ compte: COMPTE_BANQUE, ligne_bancaire_id: 'l1' })], new Set()))
      .toEqual({ nb: 0, debit: 0, credit: 0 })
  })

  it('ne compte pas l’écriture d’un mouvement affecté : le FEC la porte au journal de banque', () => {
    const frais = [
      ecriture({ piece_id: null, ligne_bancaire_id: 'l-frais', compte: '627000', sens: 'debit', montant: 8.5 }),
      ecriture({ piece_id: null, ligne_bancaire_id: 'l-frais', compte: COMPTE_BANQUE, sens: 'credit', montant: 8.5 }),
    ]
    expect(absenceFec(frais, new Set(['l-frais']))).toEqual({ nb: 0, debit: 0, credit: 0 })
    expect(absenceFec(frais, new Set())).toEqual({ nb: 2, debit: 8.5, credit: 8.5 })
  })
})

const ligneBancaire = (o: Partial<LigneBancaire> = {}): LigneBancaire => ({
  id: 'l1', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-03-12', libelle: 'PRLV SEPA TRANSMEDICAL',
  montant: -100, statut: 'rapprochee', piece_id: 'p1', cotisation_id: null, categorie_id: null, taux_tva: null,
  emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
  prelevement_personnel: false, source_fichier: null, libelle_brut: null,
  created_at: '2026-03-12T00:00:00Z', encaissements_de_factures: false, ...o,
})

describe('pisteAudit — la chaîne complète, dans les deux sens', () => {
  it("remonte de l'écriture au justificatif puis à l'opération réelle", () => {
    const lignes = pisteAudit(
      [ecriture({ compte: COMPTE_BANQUE, piece_id: 'p1', ligne_bancaire_id: 'l1', sens: 'credit' })],
      [piece('p1', { tiers: 'Transmedical', storage_hash: 'abc123'.padEnd(64, '0'), montant_ttc: 100 })],
      [ligneBancaire()],
      [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES,
    )
    expect(lignes).toHaveLength(1)
    expect(lignes[0]).toMatchObject({
      compte: COMPTE_BANQUE, debit: 0, credit: 100,
      pieceTiers: 'Transmedical', pieceMontantTtc: 100, pieceEmpreinte: 'abc123'.padEnd(64, '0'),
      mouvementDate: '2026-03-12', mouvementLibelle: 'PRLV SEPA TRANSMEDICAL', mouvementMontant: -100,
      manque: [],
    })
  })

  // JJ1-Q1 : le tiers qu'une pièce de vente porte (un patient, lu par l'OCR) ne sort pas dans la piste d'audit ; celui d'un
  // achat, le fournisseur, reste.
  it('tait le tiers d’une pièce de vente, comptabilisée ou non, et garde celui d’un achat', () => {
    const vente = piece('pv', { type_piece: 'vente', tiers: 'Patiente Fictive' })
    const nonComptee = piece('pv2', { type_piece: 'vente', tiers: 'Patient Fictif' })
    const achat = piece('pa', { tiers: 'Fournisseur Fictif' })
    const lignes = pisteAudit(
      [ecriture({ compte: '706000', piece_id: 'pv', sens: 'credit' }), ecriture({ piece_id: 'pa' })],
      [vente, nonComptee, achat], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES,
    )
    expect(new Map(lignes.map((l) => [l.pieceId, l.pieceTiers]))).toEqual(new Map([['pv', null], ['pa', 'Fournisseur Fictif'], ['pv2', null]]))
    expect(genererPisteAuditCsv(lignes).split('\n').filter((l) => /patient/i.test(l))).toEqual([])
  })

  it("nomme ce qui manque plutôt que de laisser des colonnes vides s'expliquer toutes seules", () => {
    const lignes = pisteAudit([ecriture({ piece_id: null, montant: 199.99 })], [], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(lignes[0].manque).toEqual(['justificatif'])
    expect(lignes[0].debit).toBe(199.99)
    expect(lignes[0].pieceEmpreinte).toBeNull()
  })

  it('distingue « le lien est nul » de « la pièce est hors du jeu chargé »', () => {
    // La seconde n'est PAS une rupture comptable : c'est un filtre de l'appelant (EcrituresTab ne
    // charge que les pièces validées). Les confondre ferait passer un artefact de chargement pour
    // une charge sans justificatif — l'erreur qui rend un avertissement inécoutable.
    const lignes = pisteAudit([ecriture({ piece_id: 'p-absente' })], [], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(lignes[0].manque).toEqual(['justificatif hors du jeu chargé'])
  })

  it("signale la contrepartie banque dont le mouvement a disparu, sans toucher aux lignes de charge", () => {
    const lignes = pisteAudit(
      [
        ecriture({ compte: COMPTE_BANQUE, ligne_bancaire_id: null }),
        ecriture({ compte: '606100', ligne_bancaire_id: null }),
      ],
      [piece('p1')],
      [],
      [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES,
    )
    const parCompte = new Map(lignes.map((l) => [l.compte, l.manque]))
    expect(parCompte.get(COMPTE_BANQUE)).toEqual(['mouvement bancaire'])
    expect(parCompte.get('606100')).toEqual([])
  })

  it("dit quand le mouvement désigné est hors du jeu chargé, plutôt que trois colonnes vides", () => {
    // Ne peut pas venir d'une suppression (ON DELETE SET NULL tomberait dans « mouvement bancaire »)
    // mais seulement d'un jeu restreint par l'appelant — et une colonne vide muette se lit comme une
    // absence de preuve.
    const lignes = pisteAudit([ecriture({ compte: COMPTE_BANQUE, ligne_bancaire_id: 'l-absente' })], [piece('p1')], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(lignes[0].manque).toEqual(['mouvement hors du jeu chargé'])
    expect(lignes[0].mouvementMontant).toBeNull()
  })

  it("cumule les deux manques sur une contrepartie qui a tout perdu", () => {
    const lignes = pisteAudit(
      [ecriture({ compte: COMPTE_BANQUE, piece_id: null, ligne_bancaire_id: null })], [], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(lignes[0].manque).toEqual(['justificatif', 'mouvement bancaire'])
  })

  it("descend dans l'autre sens : un justificatif validé que rien ne comptabilise", () => {
    const lignes = pisteAudit([], [piece('p9', { tiers: 'Boulanger', montant_ttc: 199.99 })], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(lignes).toHaveLength(1)
    expect(lignes[0]).toMatchObject({
      ecritureId: null, compte: '', debit: 0, credit: 0,
      pieceId: 'p9', pieceMontantTtc: 199.99, manque: ['écriture'],
    })
  })

  it("nomme la date manquante d'une pièce non comptabilisée — elle n'est d'aucun exercice", () => {
    // Elle apparaîtra dans l'export de chaque exercice ; sans cette mention, sa présence se lirait
    // comme « elle est de cette année-là ».
    const lignes = pisteAudit([], [piece('p9', { date_piece: null })], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(lignes[0].manque).toEqual(['écriture', 'date'])
    expect(lignes[0].date).toBe('')
  })

  it("ne redouble pas une pièce déjà citée par une écriture", () => {
    const lignes = pisteAudit([ecriture({ piece_id: 'p1' })], [piece('p1')], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(lignes).toHaveLength(1)
    expect(lignes[0].manque).toEqual([])
  })

  it('nomme la pièce non comptabilisée sans tiers comme ses écritures, par sa date, jamais par son fichier', () => {
    // Une ligne de piste sans libellé ne désigne rien : « Pièce du JJ/MM/AAAA » (JJ1Q1-Q2), « Pièce sans date » sans date ;
    // la désignation de la pièce (JJ1Q1-Q1) reste dans sa colonne.
    const lignes = pisteAudit([], [piece('p9', { tiers: null, storage_hash: 'c'.repeat(64) })], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(lignes[0].libelle).toBe('Pièce du 10/03/2026')
    expect(lignes[0].pieceFichier).toBe('Pièce déposée le 10/03/2026, empreinte cccccccc')
    const sansDate = pisteAudit([], [piece('p8', { tiers: null, date_piece: null })], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(sansDate[0].libelle).toBe('Pièce sans date')
    for (const l of [...lignes, ...sansDate]) expect(l.libelle).not.toMatch(/\.pdf/)
  })

  it('montre une empreinte absente comme absente, sans fabriquer une preuve', () => {
    // storage_hash est nul sur les pièces déposées avant l'introduction du champ. Afficher le nom
    // du fichier à la place laisserait croire à une preuve d'intégrité qui n'existe pas.
    const lignes = pisteAudit([ecriture({ piece_id: 'p1' })], [piece('p1', { storage_hash: null })], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(lignes[0].pieceEmpreinte).toBeNull()
    expect(lignes[0].pieceFichier).toBe('Pièce déposée le 10/03/2026, sans empreinte, référence 20260310-p1')
  })

  it('ne donne pour empreinte que ce qui en a la forme : la colonne SHA-256 et les huit caractères du FEC (EXPDEMO, 02/12/2026)', () => {
    // Relevé sur le dossier de démonstration : `storage_hash` y vaut « demonstration-000000000021 ». Le FEC ne la lit pas comme
    // une empreinte (`referenceDUnePiece` : « AAAAMMJJ-<identifiant> ») ; la piste disait « empreinte demonstr » et l'imprimait
    // dans la colonne « Empreinte SHA-256 » — la piste et le FEC ne désignaient plus la pièce par les mêmes huit caractères.
    const fausse = piece('p1', { storage_hash: 'demonstration-000000000021' })
    const lignes = pisteAudit([ecriture({ piece_id: 'p1' })], [fausse], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(lignes[0].pieceEmpreinte).toBeNull()
    expect(lignes[0].pieceFichier).toBe(`Pièce déposée le 10/03/2026, sans empreinte, référence ${referenceDUnePiece(fausse)}`)
    expect(designationDUnePiece(fausse)).toBe(`Pièce déposée le 10/03/2026, sans empreinte, référence ${referenceDUnePiece(fausse)}`)
    // Une empreinte entière reste la sienne ; ses huit premiers caractères sont ceux de la PieceRef.
    const vraie = piece('p2', { storage_hash: 'ABCDEF01'.repeat(8) })
    const l2 = pisteAudit([ecriture({ piece_id: 'p2' })], [vraie], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(l2[0].pieceEmpreinte).toBe('ABCDEF01'.repeat(8))
    expect(l2[0].pieceFichier).toBe(`Pièce déposée le 10/03/2026, empreinte ${referenceDUnePiece(vraie).slice(-8)}`)
  })

  it('une pièce sans empreinte de forme SHA-256 dit « sans empreinte, référence <PieceRef> », la PieceRef du FEC (EXPDEMO-Q3 (A))', () => {
    // Le lecteur de la piste retrouve la pièce dans le FEC par la même référence, tirée par la même fonction
    // (`referenceDUnePiece`) : sa date, puis le début de son empreinte quand elle en a la forme, sinon de son identifiant.
    const cas = [
      piece('a1b2c3d4-0000-4000-8000-000000000001', { storage_hash: null }),
      piece('a1b2c3d4-0000-4000-8000-000000000002', { storage_hash: '   ' }),
      piece('a1b2c3d4-0000-4000-8000-000000000003', { storage_hash: 'demonstration-000000000021' }),
      // Huit chiffres hexadécimaux en tête, mais pas un SHA-256 entier : la PieceRef les lit, la colonne SHA-256 se tait.
      piece('a1b2c3d4-0000-4000-8000-000000000004', { storage_hash: 'abcdef0123', date_piece: null, created_at: '2026-04-01T22:30:00Z' }),
    ]
    for (const p of cas) {
      const ref = referenceDUnePiece(p)
      expect(designationDUnePiece(p)).toMatch(/^Pièce déposée le \d{2}\/\d{2}\/\d{4}, sans empreinte, référence /)
      expect(designationDUnePiece(p).endsWith(`, référence ${ref}`)).toBe(true)
      const [ligne] = pisteAudit([ecriture({ piece_id: p.id })], [p], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
      expect(ligne.pieceEmpreinte).toBeNull()
      expect(ligne.pieceFichier).toBe(designationDUnePiece(p))
      // La même que celle du FEC de ce brouillon.
      const fec = genererFec([ecriture({ piece_id: p.id }), ecriture({ id: `${p.id}-b`, piece_id: p.id, compte: '512000', sens: 'credit' })],
        [p], [], [], modeleDeTest('tresorerie'), [], SANS_LETTRAGE, SANS_ECRITURE_DE_VENTE, OPERATIONS_DE_CAISSE_ABSENTES, CHAMPS_BNC_NON_EXPORTES)
      expect(fec).toContain(`\t${ref}\t`)
    }
    expect(designationDUnePiece(cas[3])).toBe('Pièce déposée le 02/04/2026, sans empreinte, référence 20260402-abcdef01')
    // Une empreinte entière : rien ne change.
    const entiere = piece('p5', { storage_hash: 'f'.repeat(64) })
    expect(designationDUnePiece(entiere)).toBe('Pièce déposée le 10/03/2026, empreinte ffffffff')
  })
})

// JJ1Q1-Q1 : la piste d'audit part avec le FEC ; chez un praticien, trois de ses colonnes pouvaient nommer un patient. Les
// noms ci-dessous sont fictifs.
describe('pisteAudit — ne nomme pas un patient (JJ1Q1-Q1)', () => {
  it('« Libellé bancaire » : un crédit et un débit qui rend l’argent d’un client sous leur date, tout autre débit tel quel', () => {
    const credit = ligneBancaire({ id: 'l-cr', piece_id: 'pv', montant: 60, libelle: 'VIR SEPA RECU DE MME PATIENTE FICTIVE', date: '2026-03-14' })
    const rembourse = ligneBancaire({ id: 'l-rb', piece_id: 'pr', montant: -30, libelle: 'VIR SEPA EMIS A M PATIENT FICTIF', date: '2026-03-15' })
    const achat = ligneBancaire({ id: 'l-ac', piece_id: 'pa', montant: -100, libelle: 'PRLV SEPA FOURNISSEUR FICTIF', date: '2026-03-16' })
    const lignes = pisteAudit(
      [
        ecriture({ id: 'v1', compte: '706000', piece_id: 'pv', sens: 'credit', montant: 60 }),
        ecriture({ id: 'v2', compte: COMPTE_BANQUE, piece_id: 'pv', ligne_bancaire_id: 'l-cr', montant: 60 }),
        // Un remboursement à un patient : la pièce de vente qu'il défait porte le produit, la ligne de banque non.
        ecriture({ id: 'r1', compte: '706000', piece_id: 'pr', montant: 30 }),
        ecriture({ id: 'r2', compte: COMPTE_BANQUE, piece_id: 'pr', ligne_bancaire_id: 'l-rb', sens: 'credit', montant: 30 }),
        ecriture({ id: 'a1', compte: '606100', piece_id: 'pa' }),
        ecriture({ id: 'a2', compte: COMPTE_BANQUE, piece_id: 'pa', ligne_bancaire_id: 'l-ac', sens: 'credit' }),
      ],
      [piece('pv', { type_piece: 'vente' }), piece('pr', { type_piece: 'vente' }), piece('pa', { tiers: 'Fournisseur Fictif' })],
      [credit, rembourse, achat], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES,
    )
    const libelle = (id: string) => lignes.find((l) => l.ecritureId === id)!.mouvementLibelle
    expect([libelle('v2'), libelle('r2'), libelle('a2')]).toEqual([
      'Crédit du relevé du 14/03/2026', 'Débit du relevé du 15/03/2026', 'PRLV SEPA FOURNISSEUR FICTIF',
    ])
    expect(genererPisteAuditCsv(lignes).split('\n').filter((l) => /patient/i.test(l))).toEqual([])
  })

  it('« Fichier justificatif » : la date de dépôt à Paris et l’empreinte courte, jamais le nom du fichier', () => {
    // Déposée le 9 mars à 23 h 30 UTC : le 10 mars à Paris, quel que soit le fuseau du poste.
    const nommee = piece('p1', { nom_fichier: 'patiente-fictive.pdf', created_at: '2026-03-09T23:30:00Z', storage_hash: '0123456789abcdef'.repeat(4) })
    const sansEmpreinte = piece('p2', { nom_fichier: 'patient-fictif.pdf', created_at: '2026-03-11T08:00:00Z', storage_hash: null })
    expect(designationDUnePiece(nommee)).toBe('Pièce déposée le 10/03/2026, empreinte 01234567')
    expect(designationDUnePiece(sansEmpreinte)).toBe('Pièce déposée le 11/03/2026, sans empreinte, référence 20260310-p2')
    const lignes = pisteAudit([ecriture({ piece_id: 'p1' })], [nommee, sansEmpreinte], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(new Map(lignes.map((l) => [l.pieceId, l.pieceFichier]))).toEqual(new Map([
      ['p1', 'Pièce déposée le 10/03/2026, empreinte 01234567'], ['p2', 'Pièce déposée le 11/03/2026, sans empreinte, référence 20260310-p2'],
    ]))
    // L'empreinte entière garde sa colonne, inchangée.
    expect(lignes.find((l) => l.pieceId === 'p1')!.pieceEmpreinte).toBe('0123456789abcdef'.repeat(4))
    expect(genererPisteAuditCsv(lignes).split('\n').filter((l) => /patient/i.test(l))).toEqual([])
  })
})

describe('pisteAudit — un mouvement affecté sans justificatif', () => {
  const affecte = ligneBancaire({
    id: 'l-cpam', piece_id: null, categorie_id: 'c-recettes', montant: 250, libelle: 'VIR CPAM',
    source_fichier: 'releve-mars-2026.pdf',
  })
  const ecritures = [
    ecriture({ id: 'e1', piece_id: null, ligne_bancaire_id: 'l-cpam', compte: '706000', sens: 'credit', montant: 250, date: '2026-03-12' }),
    ecriture({ id: 'e2', piece_id: null, ligne_bancaire_id: 'l-cpam', compte: COMPTE_BANQUE, sens: 'debit', montant: 250, date: '2026-03-12' }),
  ]

  it('donne le relevé pour justificatif, sans rien déclarer manquant', () => {
    const lignes = pisteAudit(ecritures, [], [affecte], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    // Un crédit : sous sa date, jamais le texte de la banque (JJ1Q1-Q1).
    expect(lignes.map((l) => [l.ecritureId, l.pieceFichier, l.pieceDate, l.mouvementLibelle, l.manque])).toEqual([
      ['e2', 'Relevé du 12/03/2026', '2026-03-12', 'Crédit du relevé du 12/03/2026', []],
      ['e1', 'Relevé du 12/03/2026', '2026-03-12', 'Crédit du relevé du 12/03/2026', []],
    ])
    // Pas d'empreinte : le mouvement est relié au relevé par sa date, la référence que le FEC lui donne (INAL4-Q1).
    expect(lignes.every((l) => l.pieceEmpreinte === null)).toBe(true)
  })

  it('ne dit jamais le nom du fichier importé, qui peut nommer un patient : la même référence, qu’il soit gardé ou non (INAL4-Q1)', () => {
    const piege = { ...affecte, source_fichier: 'releve-patient-fictif-dupont.pdf' }
    const lignes = pisteAudit(ecritures, [], [piege], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(lignes.map((l) => l.pieceFichier)).toEqual(['Relevé du 12/03/2026', 'Relevé du 12/03/2026'])
    expect(genererPisteAuditCsv(lignes)).not.toMatch(/patient|dupont|\.pdf/i)
    const [sansNom] = pisteAudit(ecritures.slice(0, 1), [], [{ ...affecte, source_fichier: null }], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(sansNom.pieceFichier).toBe('Relevé du 12/03/2026')
  })

  it('déclare le justificatif manquant quand le mouvement n’est plus affecté', () => {
    const [ligne] = pisteAudit(ecritures.slice(0, 1), [], [{ ...affecte, categorie_id: null, statut: 'non_rapprochee' }], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(ligne.manque).toEqual(['justificatif'])
    expect(ligne.pieceFichier).toBeNull()
  })

  it('donne aussi le relevé pour justificatif à un virement personnel', () => {
    // lib/virementPersonnel.ts : le prélèvement de l'exploitant s'écrit sur son compte, sans pièce.
    const perso = ligneBancaire({
      id: 'l-perso', piece_id: null, categorie_id: null, statut: 'ignoree', prelevement_personnel: true,
      montant: -500, libelle: 'VIR PERSO', source_fichier: 'releve-mars-2026.pdf',
    })
    const [ligne] = pisteAudit(
      [ecriture({ id: 'v1', piece_id: null, ligne_bancaire_id: 'l-perso', compte: '108000', montant: 500, date: '2026-03-12' })],
      [], [perso], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES,
    )
    expect([ligne.pieceFichier, ligne.mouvementLibelle, ligne.manque]).toEqual(['Relevé du 12/03/2026', 'VIR PERSO', []])
    // Remis à traiter, il n'a plus de justificatif.
    const [remis] = pisteAudit(
      [ecriture({ id: 'v1', piece_id: null, ligne_bancaire_id: 'l-perso', compte: '108000', montant: 500, date: '2026-03-12' })],
      [], [{ ...perso, statut: 'non_rapprochee', prelevement_personnel: false }], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES,
    )
    expect(remis.manque).toEqual(['justificatif'])
  })

  it('donne aussi le relevé pour justificatif à une échéance d’emprunt', () => {
    // lib/echeanceEmprunt.ts : le prélèvement d'un prêt s'écrit sur le 164, le 661 et le 616, sans pièce.
    const pret = ligneBancaire({
      id: 'l-pret', piece_id: null, categorie_id: null, montant: -540, libelle: 'ECHEANCE PRET',
      source_fichier: 'releve-mars-2026.pdf', emprunt_id: 'emp1', emprunt_echeance: 2, emprunt_interets: 36, emprunt_assurance: 0,
    })
    const interets = [ecriture({ id: 'i1', piece_id: null, ligne_bancaire_id: 'l-pret', compte: '661100', montant: 36, date: '2026-03-06' })]
    const [ligne] = pisteAudit(interets, [], [pret], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect([ligne.pieceFichier, ligne.mouvementLibelle, ligne.manque]).toEqual(['Relevé du 12/03/2026', 'ECHEANCE PRET', []])
    // Le rapprochement retiré, elle n'a plus de justificatif.
    const [retire] = pisteAudit(interets, [], [{ ...pret, statut: 'non_rapprochee', emprunt_id: null }], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(retire.manque).toEqual(['justificatif'])
  })

  it('donne aussi le relevé pour justificatif à une échéance de cotisation', () => {
    // lib/cotisationRapprochee.ts : le prélèvement de l'Urssaf s'écrit sur le 646000 et le 108000, sans pièce.
    const urssaf = ligneBancaire({
      id: 'l-urssaf', piece_id: null, categorie_id: null, cotisation_id: 'c1', montant: -500, libelle: 'PRLV URSSAF',
      source_fichier: 'releve-mars-2026.pdf',
    })
    const cotisation = [ecriture({ id: 'u1', piece_id: null, ligne_bancaire_id: 'l-urssaf', compte: '646000', montant: 500, date: '2026-03-05' })]
    const [ligne] = pisteAudit(cotisation, [], [urssaf], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect([ligne.pieceFichier, ligne.pieceDate, ligne.mouvementLibelle, ligne.manque])
      .toEqual(['Relevé du 12/03/2026', urssaf.date, 'PRLV URSSAF', []])
    // Le rapprochement annulé, elle n'a plus de justificatif.
    const [annule] = pisteAudit(cotisation, [], [{ ...urssaf, statut: 'non_rapprochee', cotisation_id: null }], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(annule.manque).toEqual(['justificatif'])
  })

  it('donne aussi le relevé pour justificatif à un mouvement ventilé', () => {
    // lib/ventilationBanque.ts : une ligne par part, sans pièce.
    const telephone = ligneBancaire({
      id: 'l-tel', piece_id: null, categorie_id: null, montant: -120, libelle: 'PRLV OPERATEUR',
      source_fichier: 'releve-mars-2026.pdf', ventilee: true, id_externe: null,
    })
    const part = [ecriture({ id: 't1', piece_id: null, ligne_bancaire_id: 'l-tel', compte: '626000', montant: 84, date: '2026-03-15' })]
    const [ligne] = pisteAudit(part, [], [telephone], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect([ligne.pieceFichier, ligne.mouvementLibelle, ligne.manque]).toEqual(['Relevé du 12/03/2026', 'PRLV OPERATEUR', []])
    // La ventilation annulée, elle n'a plus de justificatif.
    const [annule] = pisteAudit(part, [], [{ ...telephone, statut: 'non_rapprochee', ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null }], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(annule.manque).toEqual(['justificatif'])
  })

  it('donne aussi le relevé pour justificatif à un mouvement écrit sur un compte de bilan', () => {
    // lib/compteDeBilan.ts (ligne 26.7) : un virement vers l'épargne au 580000, sans pièce.
    const epargne = ligneBancaire({
      id: 'l-ep', piece_id: null, categorie_id: null, montant: -2000, libelle: 'VIR EPARGNE',
      source_fichier: 'releve-mars-2026.pdf', compte_bilan: '580000',
    })
    const virement = [ecriture({ id: 'b1', piece_id: null, ligne_bancaire_id: 'l-ep', compte: '580000', montant: 2000, date: '2026-03-12' })]
    const [ligne] = pisteAudit(virement, [], [epargne], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect([ligne.pieceFichier, ligne.mouvementLibelle, ligne.manque]).toEqual(['Relevé du 12/03/2026', 'VIR EPARGNE', []])
    // Remis à traiter, il n'a plus de justificatif.
    const [remis] = pisteAudit(virement, [], [{ ...epargne, statut: 'non_rapprochee', compte_bilan: null, declaration_tva_id: null }], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(remis.manque).toEqual(['justificatif'])
  })
})

describe('pisteAudit — un ordre chronologique, et le même à chaque export', () => {
  it('classe par date', () => {
    const lignes = pisteAudit(
      [
        ecriture({ id: 'e-mars', date: '2026-03-10' }),
        ecriture({ id: 'e-janv', date: '2026-01-05' }),
        ecriture({ id: 'e-fevr', date: '2026-02-20' }),
      ],
      [piece('p1')], [],
      [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES,
    )
    expect(lignes.map((l) => l.date)).toEqual(['2026-01-05', '2026-02-20', '2026-03-10'])
  })

  it('remonte les lignes sans date EN TÊTE, jamais noyées au milieu', () => {
    // Une pièce validée dont la date n'a pas été lue est exactement ce qu'il faut voir en premier :
    // elle n'appartient à aucun mois, donc à aucun exercice, et personne ne la cherchera au milieu.
    const lignes = pisteAudit([], [piece('p1', { date_piece: '2026-06-01' }), piece('p2', { date_piece: null })], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(lignes.map((l) => l.pieceId)).toEqual(['p2', 'p1'])
  })

  it('départage à date égale, pour que deux exports du même brouillon soient identiques', () => {
    // L'ordre de retour d'une requête Postgres n'est pas garanti : sans ce départage, deux exports
    // du même brouillon différeraient, et un vérificateur ne pourrait pas les comparer.
    const a = ecriture({ id: 'e-b', compte: '606100' })
    const b = ecriture({ id: 'e-a', compte: '606100' })
    const c = ecriture({ id: 'e-c', compte: '401000' })
    expect(pisteAudit([a, b, c], [piece('p1')], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES).map((l) => l.ecritureId))
      .toEqual(pisteAudit([c, a, b], [piece('p1')], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES).map((l) => l.ecritureId))
    expect(pisteAudit([a, b, c], [piece('p1')], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES).map((l) => l.ecritureId)).toEqual(['e-c', 'e-a', 'e-b'])
  })
})

describe('pisteAudit — les à-nouveaux', () => {
  const aNouveau = (o: Partial<ANouveau> = {}): ANouveau => ({
    id: 'an-1', dossier_id: 'd1', date: '2026-01-01', compte: COMPTE_BANQUE, compte_origine: '51210000',
    libelle: 'Banque Populaire', sens: 'debit', montant: 6000, source_nom: 'balance-2025.csv',
    source_empreinte: 'f'.repeat(64), ...A_NOUVEAU_NON_VALIDE, created_at: '2026-09-26T10:00:00Z', ...o,
  })

  it('les justifie par la balance reprise et son empreinte, sans rien déclarer manquant', () => {
    const [ligne] = pisteAudit([], [], [], [aNouveau()], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(ligne).toMatchObject({
      ecritureId: 'an-1', date: '2026-01-01', compte: COMPTE_BANQUE,
      libelle: 'À-nouveau 51210000 Banque Populaire', debit: 6000, credit: 0,
      pieceFichier: 'balance-2025.csv', pieceEmpreinte: 'f'.repeat(64), manque: [],
    })
  })

  it('les range dans l’ordre chronologique, avec les écritures', () => {
    const lignes = pisteAudit(
      [ecriture({ id: 'e-mars', date: '2026-03-10', piece_id: 'p1' })],
      [piece('p1')], [],
      [aNouveau({ id: 'an-2', compte: '108', compte_origine: '108', sens: 'credit' }), aNouveau()], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES,
    )
    expect(lignes.map((l) => l.ecritureId)).toEqual(['an-2', 'an-1', 'e-mars'])
  })
})

// UNE DOTATION AUX AMORTISSEMENTS (lib/amortissements.ts) n'a ni pièce ni mouvement, par construction :
// son justificatif est le TABLEAU D'AMORTISSEMENT du bien, et la facture d'acquisition en est la preuve.
describe('pisteAudit — les dotations aux amortissements', () => {
  const dotation = (o: Partial<EcritureBrouillon> = {}) => ecriture({
    id: 'dot-d', piece_id: null, ligne_bancaire_id: null, immobilisation_id: 'i1', date: '2026-12-31', compte: '681100',
    montant: 400, libelle: 'Dotation 2026 — Ordinateur', ...o,
  })
  const ordinateur: Immobilisation = {
    id: 'i1', dossier_id: 'd1', piece_id: 'p-ordi', nature_id: 'n1', libelle: 'Ordinateur', valeur: 1200,
    date_acquisition: '2025-07-01', date_mise_en_service: null, duree_annees: 3, created_at: '2025-07-02T00:00:00Z',
  }
  const facture = piece('p-ordi', { nom_fichier: 'facture-ordinateur.pdf', tiers: 'Boulanger', storage_hash: 'f'.repeat(64) })

  it('ne sont pas des ruptures, et sont dans le FEC', () => {
    expect(rupturesPisteAudit([dotation(), dotation({ id: 'dot-c', compte: '281830', sens: 'credit' })], new Set(), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null })).toEqual([])
    expect(absenceFec([dotation()], new Set())).toEqual({ nb: 0, debit: 0, credit: 0 })
    // Le garde symétrique : la même écriture sans son bien est bien une rupture.
    expect(rupturesPisteAudit([dotation({ immobilisation_id: null })], new Set(), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null }).map((r) => r.motif)).toEqual(['sans_justificatif'])
  })

  it('donnent le tableau d’amortissement pour justificatif, et la facture d’acquisition pour preuve', () => {
    // La facture elle-même reste une ligne à part — un justificatif qu'aucune écriture ne cite tant que
    // l'acquisition ne s'écrit pas (ligne 26.6, étape b3).
    const lignes = pisteAudit([dotation()], [facture], [], [], { ouverture: null, immobilisations: [ordinateur], factures: [facture], vehicules: [], ventes: SANS_VENTE_FACTUREE, caisse: OPERATIONS_DE_CAISSE_ABSENTES, plan: PLAN_PAR_DEFAUT, banques: { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null } }, PARTS_PERSONNELLES_ABSENTES)
    expect(lignes.map((l) => [l.ecritureId, l.manque])).toEqual([[null, ['écriture']], ['dot-d', []]])
    const ligne = lignes.find((l) => l.ecritureId === 'dot-d')!
    expect([ligne.pieceFichier, ligne.pieceEmpreinte, ligne.pieceTiers, ligne.pieceDate, ligne.mouvementDate, ligne.manque]).toEqual([
      "Tableau d'amortissement : Ordinateur — facture : Pièce déposée le 10/03/2026, empreinte ffffffff", 'f'.repeat(64), 'Boulanger', '2026-12-31', null, [],
    ])
  })

  it('disent la facture d’acquisition manquante quand le bien l’a perdue', () => {
    const [ligne] = pisteAudit([dotation()], [], [], [], { ouverture: null, immobilisations: [{ ...ordinateur, piece_id: null }], factures: [facture], vehicules: [], ventes: SANS_VENTE_FACTUREE, caisse: OPERATIONS_DE_CAISSE_ABSENTES, plan: PLAN_PAR_DEFAUT, banques: { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null } }, PARTS_PERSONNELLES_ABSENTES)
    expect([ligne.pieceFichier, ligne.pieceEmpreinte, ligne.manque]).toEqual(["Tableau d'amortissement : Ordinateur", null, ['facture d’acquisition']])
  })

  // IMMO-Q2 : un bien acquis avant l'ouverture du dossier s'inscrit sans pièce, la balance reprise portant sa valeur. Sa
  // dotation ne manque d'aucune facture — la troisième passe de la répétition (repetitionDUneAnnee3.test.ts) la disait rompue.
  it('ne disent rien manquer à la dotation d’un bien repris sans pièce, acquis avant l’ouverture du dossier', () => {
    const repris = { ...ordinateur, piece_id: null, date_acquisition: '2022-03-01' }
    const piste = (ouverture: string | null) => pisteAudit([dotation()], [], [], [], { ...SANS_REGISTRE, ouverture, immobilisations: [repris] }, PARTS_PERSONNELLES_ABSENTES)[0]
    expect([piste('2025-01-01').pieceFichier, piste('2025-01-01').manque]).toEqual(["Tableau d'amortissement : Ordinateur — bien repris à l’ouverture du 01/01/2025", []])
    // Sans ouverture (un dossier né dans l'application), ou acquis depuis l'ouverture : la facture manque, comme hier.
    expect(piste(null).manque).toEqual(['facture d’acquisition'])
    expect(piste('2022-01-01').manque).toEqual(['facture d’acquisition'])
  })

  it('distinguent un lien rompu d’une ligne absente du jeu chargé', () => {
    expect(pisteAudit([dotation()], [], [], [], { ouverture: null, immobilisations: [ordinateur], factures: [], vehicules: [], ventes: SANS_VENTE_FACTUREE, caisse: OPERATIONS_DE_CAISSE_ABSENTES, plan: PLAN_PAR_DEFAUT, banques: { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null } }, PARTS_PERSONNELLES_ABSENTES)[0].manque)
      .toEqual(['facture d’acquisition hors du jeu chargé'])
    expect(pisteAudit([dotation()], [], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)[0].manque).toEqual(['bien hors du jeu chargé'])
  })

  it('trouvent la facture d’un bien acheté un autre exercice, sans la compter parmi les justificatifs de celui-ci', () => {
    // Le défaut que le registre corrige : cherchée parmi les pièces de l'EXERCICE, la facture d'un bien de 2025
    // manquait à chacune de ses dotations suivantes. Elle n'est pas pour autant un justificatif de 2026.
    const lignes = pisteAudit([dotation()], [], [], [], { ouverture: null, immobilisations: [ordinateur], factures: [facture], vehicules: [], ventes: SANS_VENTE_FACTUREE, caisse: OPERATIONS_DE_CAISSE_ABSENTES, plan: PLAN_PAR_DEFAUT, banques: { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null } }, PARTS_PERSONNELLES_ABSENTES)
    expect(lignes.map((l) => [l.ecritureId, l.pieceFichier, l.manque])).toEqual([
      ['dot-d', "Tableau d'amortissement : Ordinateur — facture : Pièce déposée le 10/03/2026, empreinte ffffffff", []],
    ])
  })
})

// UN FORFAIT KILOMÉTRIQUE (lib/forfaitKilometrique.ts) n'a ni pièce, ni mouvement, ni bien : son
// justificatif est le BARÈME de l'exercice appliqué au véhicule et au kilométrage du cadre 7.
describe('pisteAudit — les forfaits kilométriques', () => {
  const forfait = (o: Partial<EcritureBrouillon> = {}) => ecriture({
    id: 'ik-d', piece_id: null, ligne_bancaire_id: null, vehicule_id: 'v1', declaration_tva_id: null, date: '2026-12-31', compte: '625110',
    montant: 10_234, libelle: 'Indemnités kilométriques 2026 — Zoé', ...o,
  })
  const zoe: VehiculeDossier = {
    id: 'v1', dossier_id: 'd1', annee: 2026, modele: 'Zoé', type: 'voiture', puissance_fiscale: 5, bareme: 'bnc',
    motorisation: 'electrique', carburant: null, km_professionnel: 20_000, inscrit_immobilisations: false,
    amortissements_a_reintegrer: null, created_at: '2026-01-05T10:00:00Z', updated_at: '2026-01-05T10:00:00Z',
  }

  it('ne sont pas des ruptures, et sont dans le FEC', () => {
    const lignes = [forfait(), forfait({ id: 'ik-c', compte: '108000', sens: 'credit' })]
    expect(rupturesPisteAudit(lignes, new Set(), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null })).toEqual([])
    expect(absenceFec(lignes, new Set())).toEqual({ nb: 0, debit: 0, credit: 0 })
    // Le garde symétrique : la même écriture sans son véhicule est bien une rupture, et hors du FEC.
    expect(rupturesPisteAudit([forfait({ vehicule_id: null, declaration_tva_id: null })], new Set(), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null }).map((r) => r.motif)).toEqual(['sans_justificatif'])
    expect(absenceFec([forfait({ vehicule_id: null, declaration_tva_id: null })], new Set()).nb).toBe(1)
  })

  it('donnent le barème, le véhicule et le kilométrage pour justificatif, sans empreinte', () => {
    const [ligne] = pisteAudit([forfait()], [], [], [], { ouverture: null, immobilisations: [], factures: [], vehicules: [zoe], ventes: SANS_VENTE_FACTUREE, caisse: OPERATIONS_DE_CAISSE_ABSENTES, plan: PLAN_PAR_DEFAUT, banques: { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null } }, PARTS_PERSONNELLES_ABSENTES)
    expect([ligne.pieceFichier, ligne.pieceEmpreinte, ligne.pieceDate, ligne.pieceId, ligne.mouvementDate, ligne.manque]).toEqual([
      'Barème kilométrique 2026 : Zoé, 20\u202f000 km professionnels', null, '2026-12-31', null, null, [],
    ])
  })

  it('disent le véhicule absent du jeu chargé plutôt que de se taire', () => {
    const [ligne] = pisteAudit([forfait()], [], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect([ligne.pieceFichier, ligne.manque]).toEqual(['Barème kilométrique 2026', ['véhicule hors du jeu chargé']])
  })
})

describe('pisteAudit — la liquidation de la TVA', () => {
  const liquidation = (o: Partial<EcritureBrouillon> = {}) => ecriture({
    id: 'tva-c', piece_id: null, ligne_bancaire_id: null, vehicule_id: null, immobilisation_id: null,
    declaration_tva_id: 'q1', date: '2026-03-31', compte: '445710', montant: 100.40, libelle: 'CA3 1er trimestre 2026', ...o,
  })

  it('n’est pas une rupture, et est dans le FEC', () => {
    const lignes = [liquidation(), liquidation({ id: 'tva-d', compte: '445510', sens: 'credit', montant: 100.40 })]
    expect(rupturesPisteAudit(lignes, new Set(), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null })).toEqual([])
    expect(absenceFec(lignes, new Set())).toEqual({ nb: 0, debit: 0, credit: 0 })
    // Le garde symétrique : la même écriture sans sa déclaration est bien une rupture, et hors du FEC.
    expect(rupturesPisteAudit([liquidation({ declaration_tva_id: null })], new Set(), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null }).map((r) => r.motif)).toEqual(['sans_justificatif'])
    expect(absenceFec([liquidation({ declaration_tva_id: null })], new Set()).nb).toBe(1)
  })

  it('donne la CA3 arrêtée au dernier jour de la période pour justificatif, sans empreinte ni mouvement', () => {
    const [ligne] = pisteAudit([liquidation()], [], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect([ligne.pieceFichier, ligne.pieceEmpreinte, ligne.pieceDate, ligne.pieceId, ligne.mouvementDate, ligne.manque]).toEqual([
      'Déclaration de TVA : CA3 au 31/03/2026', null, '2026-03-31', null, null, [],
    ])
  })

  it('son paiement est un mouvement justifié par le relevé', () => {
    const prelevement = {
      id: 'l-tva', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-04-20', libelle: 'PRLV DGFIP TVA', montant: -79, statut: 'rapprochee',
      piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
      emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false,
      reglement_groupe: false, compte_bilan: null, declaration_tva_id: 'q1', id_externe: null,
      source_fichier: 'releve-avril-2026.pdf', libelle_brut: null, created_at: '2026-04-21T00:00:00Z', encaissements_de_factures: false,
    } satisfies LigneBancaire
    const paiement = ecriture({ id: 'p1', piece_id: null, ligne_bancaire_id: 'l-tva', date: '2026-04-20', compte: '445510', montant: 79 })
    expect(rupturesPisteAudit([paiement], new Set(['l-tva']), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null })).toEqual([])
    const [ligne] = pisteAudit([paiement], [], [prelevement], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect([ligne.pieceFichier, ligne.mouvementDate, ligne.manque]).toEqual(['Relevé du 20/04/2026', '2026-04-20', []])
  })
})

// LE PAIEMENT D'UNE ÉCHÉANCE DEPUIS LE COMPTE PERSONNEL (lib/cotisationPersonnelle.ts) : son justificatif est le relevé
// du compte personnel au jour du paiement, la pièce que le FEC lui donne ; rien du relevé professionnel.
describe('pisteAudit — l’échéance payée depuis le compte personnel', () => {
  const paiement = (o: Partial<EcritureBrouillon> = {}) => ecriture({
    id: 'perso-d', piece_id: null, ligne_bancaire_id: null, vehicule_id: null, immobilisation_id: null, declaration_tva_id: null,
    cotisation_id: 'co1', date: '2026-03-10', compte: '646000', montant: 700, libelle: 'Cotisation, échéance du 05/03/2026', ...o,
  })

  it('n’est pas une rupture, et est dans le FEC', () => {
    const lignes = [paiement(), paiement({ id: 'perso-c', compte: '108000', sens: 'credit' })]
    expect(rupturesPisteAudit(lignes, new Set(), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null })).toEqual([])
    expect(absenceFec(lignes, new Set())).toEqual({ nb: 0, debit: 0, credit: 0 })
    // L'en-tête et les deux lignes de l'écriture.
    expect(genererFec(lignes, [], [], [], modeleDeTest('tresorerie'), [], SANS_LETTRAGE, SANS_ECRITURE_DE_VENTE, OPERATIONS_DE_CAISSE_ABSENTES, CHAMPS_BNC_NON_EXPORTES).split('\r\n').filter((l) => l !== '')).toHaveLength(3)
    // Le garde symétrique : la même écriture sans son échéance est bien une rupture, et hors du FEC.
    expect(rupturesPisteAudit([paiement({ cotisation_id: null })], new Set(), PLAN_PAR_DEFAUT, { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null }).map((r) => r.motif)).toEqual(['sans_justificatif'])
    expect(absenceFec([paiement({ cotisation_id: null })], new Set()).nb).toBe(1)
  })

  it('donne le relevé du compte personnel de ce jour pour justificatif, sans empreinte ni mouvement', () => {
    const [ligne] = pisteAudit([paiement()], [], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect([ligne.pieceFichier, ligne.pieceEmpreinte, ligne.pieceDate, ligne.pieceId, ligne.mouvementDate, ligne.manque]).toEqual([
      'Paiement depuis le compte personnel : Compte personnel du 10/03/2026', null, '2026-03-10', null, null, [],
    ])
    expect([ligne.debit, ligne.credit]).toEqual([700, 0])
  })
})

describe('genererPisteAuditCsv', () => {
  const uneLigne = () =>
    pisteAudit(
      [ecriture({ compte: COMPTE_BANQUE, piece_id: 'p1', ligne_bancaire_id: 'l1', montant: 1234.5 })],
      [piece('p1', { tiers: 'Transmedical', montant_ttc: 1234.5, storage_hash: 'abc' })],
      [ligneBancaire({ montant: -1234.5 })],
      [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES,
    )

  it('écrit un en-tête et une ligne par ligne de piste', () => {
    const csv = genererPisteAuditCsv(uneLigne())
    const lignes = csv.replace(/^\uFEFF/, '').split('\r\n')
    expect(lignes).toHaveLength(2)
    expect(lignes[0].split(';')[0]).toBe('Date')
    expect(lignes[0]).toContain('Empreinte SHA-256')
  })

  it("commence par un BOM UTF-8, sans quoi Excel en français casse tous les accents", () => {
    // « Libellé » ouvert en CP1252 devient « LibellÃ© ». Sur un fichier qu'un vérificateur va relire,
    // un accent cassé à chaque ligne jette le doute sur tout le reste.
    expect(genererPisteAuditCsv(uneLigne()).startsWith('\uFEFF')).toBe(true)
  })

  it('formate les montants à la française — virgule décimale, deux décimales', () => {
    const csv = genererPisteAuditCsv(uneLigne())
    expect(csv).toContain('1234,50')
    expect(csv).not.toContain('1234.5')
  })

  it('laisse une colonne vide plutôt que d\'écrire un zéro qui serait faux', () => {
    // Un montant de pièce absent n'est pas un montant nul : 0,00 se lirait comme « facture gratuite ».
    const csv = genererPisteAuditCsv(pisteAudit([ecriture({ piece_id: null })], [], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES))
    const champs = csv.split('\r\n')[1].split(';')
    expect(champs[7]).toBe('')
  })

  it('neutralise ce qui casserait la structure du fichier', () => {
    // Même piège que le FEC : un libellé OCR porte des sauts de ligne et des guillemets, et un
    // point-virgule non protégé décale toutes les colonnes suivantes sans que rien ne le signale.
    const csv = genererPisteAuditCsv(
      pisteAudit([ecriture({ piece_id: null, libelle: 'ACHAT ; "urgent"\nsuite du libellé' })], [], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES))
    expect(csv.split('\r\n')).toHaveLength(2)
    expect(csv).toContain('"ACHAT ; ""urgent"" suite du libellé"')
  })

  it('garde exactement autant de colonnes sur chaque ligne que dans l\'en-tête', () => {
    // L'invariant qui compte : un tableur doit aligner les colonnes, sinon l'empreinte d'une ligne
    // se lit sous « Date mouvement » de la suivante.
    const csv = genererPisteAuditCsv([
      ...uneLigne(),
      ...pisteAudit([ecriture({ piece_id: null, libelle: 'a;b' })], [piece('p1', { tiers: 'X"Y' })], [], [], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES),
    ])
    const lignes = csv.replace(/^\uFEFF/, '').split('\r\n')
    const nbColonnes = (l: string) => decouperCsv(l).length
    expect(lignes.map(nbColonnes)).toEqual(lignes.map(() => nbColonnes(lignes[0])))
    expect(nbColonnes(lignes[0])).toBe(14)
  })
})

// Découpage CSV minimal respectant les guillemets — pour vérifier l'alignement des colonnes sans
// faire confiance au même `split(';')` que celui qu'on cherche à mettre en défaut.
function decouperCsv(ligne: string): string[] {
  const champs: string[] = []
  let courant = ''
  let dansGuillemets = false
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i]
    if (c === '"') {
      if (dansGuillemets && ligne[i + 1] === '"') { courant += '"'; i++ } else dansGuillemets = !dansGuillemets
    } else if (c === ';' && !dansGuillemets) { champs.push(courant); courant = '' } else courant += c
  }
  champs.push(courant)
  return champs
}

describe('nomFichierPisteAudit', () => {
  it("porte le dossier et l'exercice, sans caractère qu'un système de fichiers refuserait", () => {
    expect(nomFichierPisteAudit('Café Martin / SELARL', 2026)).toBe('piste-audit-cafe-martin-selarl-2026.csv')
  })

  it('ne laisse ni tiret de tête ni tiret de queue', () => {
    expect(nomFichierPisteAudit('  Dupont  ', 2025)).toBe('piste-audit-dupont-2025.csv')
  })
})

// LE CSV NE PORTE AUCUNE FORMULE (CWE-1236, lib/csvPourTableur.ts) : le libellé de banque d'un débit est écrit par un TIERS,
// le tiers d'une pièce est lu par l'OCR, le nom du fichier vient de qui dépose. Les montants de l'application restent des nombres.
describe('genererPisteAuditCsv — aucune formule', () => {
  const ligne = (o: Partial<LignePisteAudit>): LignePisteAudit => ({
    ecritureId: 'e1', date: '2026-03-10', compte: '606000', libelle: 'Achat', debit: 12.5, credit: 0,
    pieceId: 'p1', pieceTiers: 'EDF', pieceDate: '2026-03-09', pieceMontantTtc: 12.5, pieceFichier: 'facture.pdf',
    pieceEmpreinte: 'ab'.repeat(32), mouvementDate: '2026-03-10', mouvementLibelle: 'PRLV EDF', mouvementMontant: -12.5, manque: [],
    ...o,
  })

  it('neutralise le libellé de banque, le tiers, le fichier et le libellé hostiles ; garde le montant négatif en nombre', () => {
    const csv = genererPisteAuditCsv([ligne({
      libelle: '@SUM(1)', pieceTiers: '=HYPERLINK("https://exemple.invalid";"x")', pieceFichier: '+1+1.pdf',
      mouvementLibelle: "=cmd|' /C calc'!A0",
    })])
    const rang = csv.split('\r\n')[1]
    expect(rang).toBe(`2026-03-10;606000;"'@SUM(1)";12,50;0,00;"'=HYPERLINK(""https://exemple.invalid"";""x"")";2026-03-09;12,50;`
      + `"'+1+1.pdf";${'ab'.repeat(32)};2026-03-10;"'=cmd|' /C calc'!A0";-12,50;`)
  })

  it('un libellé de banque « -12,50 » est un texte neutralisé, le montant -12,50 du mouvement un nombre', () => {
    const rang = genererPisteAuditCsv([ligne({ mouvementLibelle: '-12,50' })]).split('\r\n')[1]
    expect(rang.split(';').slice(11, 13)).toEqual([`"'-12,50"`, '-12,50'])
  })

  it('une piste innocente sort à l’octet près comme hier', () => {
    expect(genererPisteAuditCsv([ligne({})]).split('\r\n')[1])
      .toBe(`2026-03-10;606000;Achat;12,50;0,00;EDF;2026-03-09;12,50;facture.pdf;${'ab'.repeat(32)};2026-03-10;PRLV EDF;-12,50;`)
  })
})

// Filet du 01/01/2027 — les montants des lignes créditrices d'un à-nouveau et d'un forfait kilométrique, lus sur la ligne entière du
// CSV remis au vérificateur (filet-piste#2 et #3).
describe('Filet du 01/01/2027 — pisteAudit, le crédit d’un à-nouveau et d’un forfait', () => {
  const EN_TETE_ET_CORPS = (lignes: LignePisteAudit[]) => genererPisteAuditCsv(lignes).split('\r\n').slice(1)

  it('l’à-nouveau créditeur du 101000 porte son crédit de 6 000 €, au débit rien', () => {
    const an: ANouveau = {
      id: 'an-2', dossier_id: 'd1', date: '2026-01-01', compte: '101000', compte_origine: '101000', libelle: 'Capital',
      sens: 'credit', montant: 6000, source_nom: 'balance-2025.csv', source_empreinte: 'f'.repeat(64), ...A_NOUVEAU_NON_VALIDE,
      created_at: '2026-09-26T10:00:00Z',
    }
    const lignes = pisteAudit([], [], [], [an], SANS_REGISTRE, PARTS_PERSONNELLES_ABSENTES)
    expect(lignes).toHaveLength(1)
    expect(lignes[0]).toMatchObject({ compte: '101000', debit: 0, credit: 6000, manque: [] })
    expect(EN_TETE_ET_CORPS(lignes)).toEqual([
      `2026-01-01;101000;À-nouveau Capital;0,00;6000,00;;;;balance-2025.csv;${'f'.repeat(64)};;;;`,
    ])
  })

  it('la ligne créditrice du forfait au 108000 porte son crédit de 10 234 €, au débit rien', () => {
    const zoe: VehiculeDossier = {
      id: 'v1', dossier_id: 'd1', annee: 2026, modele: 'Zoé', type: 'voiture', puissance_fiscale: 5, bareme: 'bnc',
      motorisation: 'electrique', carburant: null, km_professionnel: 20_000, inscrit_immobilisations: false,
      amortissements_a_reintegrer: null, created_at: '2026-01-05T10:00:00Z', updated_at: '2026-01-05T10:00:00Z',
    }
    const credit = ecriture({
      id: 'ik-c', piece_id: null, ligne_bancaire_id: null, vehicule_id: 'v1', declaration_tva_id: null, date: '2026-12-31',
      compte: '108000', sens: 'credit', montant: 10_234, libelle: 'Indemnités kilométriques 2026 — Zoé',
    })
    const lignes = pisteAudit([credit], [], [], [], { ...SANS_REGISTRE, vehicules: [zoe] }, PARTS_PERSONNELLES_ABSENTES)
    expect(lignes.map((l) => [l.compte, l.debit, l.credit, l.manque])).toEqual([['108000', 0, 10_234, []]])
    expect(EN_TETE_ET_CORPS(lignes)).toEqual([
      '2026-12-31;108000;Indemnités kilométriques 2026 — Zoé;0,00;10234,00;;2026-12-31;;Barème kilométrique 2026 : Zoé, 20\u202f000 km professionnels;;;;;',
    ])
  })
})
