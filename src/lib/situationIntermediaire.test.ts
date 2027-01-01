import { AUCUNE_PIECE_CITEE } from './facturesSources'
import { describe, expect, it } from 'vitest'
import { partsDuReleve } from './partsDuReleve'
import { calculerSituationIntermediaire, fractionDeLAnnee, moisEcoulesDeLAnnee } from './situationIntermediaire'
import type { Categorie, CotisationDeclaree, Immobilisation, LigneBancaire, ModeComptable, Piece } from './types'
import { paiementsDesPieces } from './rattachement'
import { cotisationsComptees } from './cotisationRapprochee'
import { encaissementVendu, factureVendue, ligneVendue, ventesFactureesVides } from '../test/ventesFacturees'
import { SANS_ACOMPTE, ventesFacturees, type FactureVendue } from './ventesFacturees'
import type { LigneDeFacture } from './encaissementsFactures'
import { partCsgNonDeductible, partCsgNonDeductibleDeLaPeriode, POSTE_CSG_DEDUCTIBLE, POSTE_VENTES_FACTUREES, type EcrituresDesVentesDeLa2035 } from './declaration2035'
import { PLAN_DECALE, PLAN_PAR_DEFAUT, type PlanComptable } from './planComptable'
import { fraisDesMouvements } from './ecrituresVentesFacturees'
import type { MouvementDesEcritures, SourcesDesEcrituresDeVente } from './ecrituresVentesFactureesEcran'
import { D_BASCULE, composition, pieceDeVente, sourcesDuDossierBascule } from '../test/dossierBascule'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { PARTS_PERSONNELLES_ABSENTES } from './partsPersonnellesDesMoteurs'

// Les tests d'avant la ligne 28.65 : un dossier qui n'a pas basculé n'a aucun frais d'un mouvement d'encaissements.
const SANS_BASCULE: EcrituresDesVentesDeLa2035 = { etat: 'sans_bascule' }

const categorie = { id: 'c1', libelle: 'Achats', poste_2035: 'Achats', compte_comptable: '606100' } as Categorie
const recette = { id: 'c2', libelle: 'Recettes', poste_2035: 'Recettes', compte_comptable: '706000' } as Categorie

const piece = (o: Partial<Piece>): Piece => ({
  id: 'p', dossier_id: 'd1', nom_fichier: 'x.pdf', statut: 'validee', type_piece: 'achat',
  date_piece: '2026-03-10', montant_ht: null, montant_tva: null, montant_ttc: 100,
  categorie_id: 'c1', created_at: '2026-03-10T00:00:00Z', ...o,
} as Piece)

const immo = (o: Partial<Immobilisation>): Immobilisation => ({
  id: 'i', dossier_id: 'd1', piece_id: null, nature_id: null, libelle: 'Matériel',
  valeur: 3000, duree_annees: 3, date_acquisition: '2026-01-01', ...o,
} as Immobilisation)

describe('calculerSituationIntermediaire', () => {
  // L'état qu'on montre à une banque suit la règle de la 2035 (voir lib/montantRetenu.ts) : TVA
  // comprise pour un dossier exonéré, qui ne la récupère pas, hors taxes pour un assujetti.
  it('retient la TVA comprise pour un dossier exonéré, le hors taxes pour un assujetti', () => {
    const achat = piece({ id: 'a', montant_ht: 100, montant_tva: 20, montant_ttc: 120 })
    const exonere = calculerSituationIntermediaire([achat], [categorie], [], [], '2026-01-01', '2026-06-30', false, new Map(), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
    const assujetti = calculerSituationIntermediaire([achat], [categorie], [], [], '2026-01-01', '2026-06-30', true, new Map(), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
    expect(exonere.charges).toBe(120)
    expect(assujetti.charges).toBe(100)
  })

  it('ne retient que les pièces validées de la période', () => {
    const s = calculerSituationIntermediaire(
      [
        piece({ id: 'a', montant_ttc: 100 }),
        piece({ id: 'b', montant_ttc: 500, statut: 'a_valider' }),   // pas validée
        piece({ id: 'c', montant_ttc: 700, date_piece: '2025-12-31' }), // hors période
      ],
      [categorie], [], [], '2026-01-01', '2026-06-30', true, new Map(),
      'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES,
    )
    expect(s.charges).toBe(100)
    expect(s.resultat).toBe(-100)
  })

  it('signe les ventes en positif et les achats en négatif', () => {
    const s = calculerSituationIntermediaire(
      [
        piece({ id: 'v', type_piece: 'vente', categorie_id: 'c2', montant_ttc: 900 }),
        piece({ id: 'a', montant_ttc: 300 }),
      ],
      [categorie, recette], [], [], '2026-01-01', '2026-12-31', true, new Map(),
      'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES,
    )
    expect(s.recettes).toBe(900)
    expect(s.charges).toBe(300)
    expect(s.resultat).toBe(600)
  })

  it('compte une pièce dans la période de son PAIEMENT, sa date de facture à défaut', () => {
    // La règle de la 2035 (lib/rattachement.ts) : un état arrêté au 31 janvier ne porte pas une
    // facture de janvier réglée en février, et porte celle de décembre réglée en janvier.
    const paiement = (pieceId: string, date: string, montant: number): LigneBancaire => ({
      id: `l-${pieceId}`, dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date, libelle: 'PRLV', montant, statut: 'rapprochee',
      piece_id: pieceId, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null,
      emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
      libelle_brut: null, created_at: `${date}T09:00:00Z`, encaissements_de_factures: false,
    })
    const pieces = [
      piece({ id: 'janvier', date_piece: '2026-01-15', montant_ttc: 100 }),
      piece({ id: 'decembre', date_piece: '2025-12-20', montant_ttc: 40 }),
      piece({ id: 'sans-paiement', date_piece: '2026-01-20', montant_ttc: 7 }),
    ]
    const paiements = [paiement('janvier', '2026-02-03', -100), paiement('decembre', '2026-01-05', -40)]
    const auJanvier = calculerSituationIntermediaire(pieces, [categorie], [], [], '2026-01-01', '2026-01-31', true, paiementsDesPieces(paiements, [], [], []), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
    expect(auJanvier.charges).toBe(47)
    const auFevrier = calculerSituationIntermediaire(pieces, [categorie], [], [], '2026-01-01', '2026-02-28', true, paiementsDesPieces(paiements, [], [], []), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
    expect(auFevrier.charges).toBe(147)
  })

  it('ne porte que la part payée dans la période d’une pièce réglée en partie', () => {
    // 200 € facturés le 15 décembre, 80 € payés le 10 janvier : 40 % dans l'état de janvier, le reste
    // à la date de facture, donc dans l'exercice d'avant.
    const acompte: LigneBancaire = {
      id: 'l-acompte', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-01-10', libelle: 'PRLV', montant: -80, statut: 'rapprochee',
      piece_id: 'partielle', cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null,
      emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
      libelle_brut: null, created_at: '2026-01-10T09:00:00Z', encaissements_de_factures: false,
    }
    const partielle = piece({ id: 'partielle', date_piece: '2025-12-15', montant_ttc: 200 })
    const s = calculerSituationIntermediaire([partielle], [categorie], [], [], '2026-01-01', '2026-01-31', true, paiementsDesPieces([acompte], [], [], []), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
    expect(s.charges).toBe(80)
  })

  it('compte la dotation en entier pour une immobilisation acquise un 1er janvier', () => {
    // L'année d'acquisition était lue via `new Date(...).getFullYear()` : à l'ouest de Greenwich,
    // un 1er janvier se lisait dans l'année précédente, ce qui décalait toute la fenêtre
    // d'amortissement d'un an — dotation absente la première année, présente une année de trop.
    const lignes = (annee: number) =>
      calculerSituationIntermediaire([], [], [immo({ date_acquisition: '2026-01-01' })], [], `${annee}-01-01`, `${annee}-12-31`, true, new Map(), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
        .totauxParPoste.find(([poste]) => poste === 'Amortissements')?.[1]

    expect(lignes(2025)).toBeUndefined()  // avant l'acquisition
    expect(lignes(2026)).toBe(-1000)      // 3000 / 3 ans
    expect(lignes(2028)).toBe(-1000)      // dernière année de la durée
    expect(lignes(2029)).toBeUndefined()  // amortissement terminé
  })

  it('retient le montant versé d’une cotisation, sinon celui appelé', () => {
    const cotisations = [
      { id: 'x', dossier_id: 'd1', echeance: '2026-02-05', montant_appele: 300, montant_verse: 280 },
      { id: 'y', dossier_id: 'd1', echeance: '2026-03-05', montant_appele: 400, montant_verse: null },
      { id: 'z', dossier_id: 'd1', echeance: '2027-01-05', montant_appele: 999, montant_verse: null }, // hors période
    ] as CotisationDeclaree[]
    const s = calculerSituationIntermediaire([], [], [], cotisationsComptees(cotisations, [], 'tresorerie'), '2026-01-01', '2026-12-31', true, new Map(), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
    expect(s.totauxParPoste.find(([p]) => p === 'Cotisations sociales personnelles')?.[1]).toBe(-680)
  })

  it('des cotisations plus remboursées qu’appelées laissent leur poste négatif, comme la 2035', () => {
    // RELECTURE ADVERSE DU 12/12/2026 : la 2035 garde la ligne 25 négative (declaration2035.test.ts, « des cotisations
    // plus remboursées qu'appelées »), cet état « à ce jour » la jetait, et le remboursement de l'Urssaf disparaissait
    // du résultat montré à la banque.
    const cotisations = [
      { id: 'a', dossier_id: 'd1', echeance: '2026-02-05', montant_appele: 100, montant_verse: null, montant_csg_crds: null },
      { id: 'r', dossier_id: 'd1', echeance: '2026-03-05', montant_appele: -400, montant_verse: null, montant_csg_crds: null },
    ] as CotisationDeclaree[]
    const s = calculerSituationIntermediaire([], [], [], cotisationsComptees(cotisations, [], 'tresorerie'), '2026-01-01', '2026-06-30', true, new Map(), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
    expect(s.totauxParPoste.find(([p]) => p === 'Cotisations sociales personnelles')?.[1]).toBe(300)
    expect(s.resultat).toBe(300)
  })

  // COTIS-CSG-Q1 (A), réponse du cabinet du 14/12/2026 : comme la 2035, la CSG-CRDS sort des cotisations et sa part DÉDUCTIBLE
  // seule (6,8 points sur 9,7 ; CGI, art. 154 quinquies, I ; notice 2035, ligne 14) entre en « CSG déductible ». Données
  // fictives : deux échéances de 1 000 € (CSG-CRDS 194 € et 97 €), une de 300 € sans CSG-CRDS saisie.
  describe('la CSG-CRDS, comme la 2035 (COTIS-CSG-Q1)', () => {
    const cotisations = [
      { id: 'm', dossier_id: 'd1', echeance: '2026-03-15', montant_appele: 1000, montant_verse: null, montant_csg_crds: 194 },
      { id: 's', dossier_id: 'd1', echeance: '2026-09-15', montant_appele: 1000, montant_verse: null, montant_csg_crds: 97 },
      { id: 'n', dossier_id: 'd1', echeance: '2026-05-15', montant_appele: 300, montant_verse: null, montant_csg_crds: null },
    ] as CotisationDeclaree[]
    const comptees = cotisationsComptees(cotisations, [], 'tresorerie')
    const situation = (fin: string) => calculerSituationIntermediaire([], [], [], comptees, '2026-01-01', fin, true, new Map(), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
    const poste = (s: ReturnType<typeof situation>, nom: string) => s.totauxParPoste.find(([p]) => p === nom)?.[1]

    it('au 30 juin : 1 000 − 194 + 300 aux cotisations, 194 × 6,8 / 9,7 = 136 en CSG déductible, la part non déductible hors du résultat', () => {
      const s = situation('2026-06-30')
      expect(poste(s, 'Cotisations sociales personnelles')).toBe(-1106)
      expect(poste(s, POSTE_CSG_DEDUCTIBLE)).toBe(-136)
      // Hier : −1 300, toute la CSG-CRDS déduite. Aujourd'hui −1 242 : les 58 € non déductibles (194 − 136) n'en sortent plus.
      expect(s.resultat).toBe(-1242)
    })

    it('sur l’année entière : la part déductible de la 2035 au centime (291 × 6,8 / 9,7 = 204)', () => {
      const s = situation('2026-12-31')
      const de2035 = partCsgNonDeductible(comptees, 2026)
      expect(de2035?.csgDeductible).toBe(204)
      expect(poste(s, POSTE_CSG_DEDUCTIBLE)).toBe(-de2035!.csgDeductible)
      expect(poste(s, 'Cotisations sociales personnelles')).toBe(-(2300 - 291))
      expect(s.resultat).toBe(-(2300 - 291 + 204))
    })

    it('sans CSG-CRDS saisie, l’échéance reste entière aux cotisations et aucune ligne de CSG ne paraît', () => {
      const seule = calculerSituationIntermediaire([], [], [], cotisationsComptees([cotisations[2]], [], 'tresorerie'), '2026-01-01', '2026-12-31', true, new Map(), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
      expect(seule.totauxParPoste).toEqual([['Cotisations sociales personnelles', -300]])
    })

    it('la période seule : une échéance hors des bornes ne compte ni sa CSG ni sa part (`partCsgNonDeductibleDeLaPeriode`)', () => {
      expect(partCsgNonDeductibleDeLaPeriode(comptees, '2026-03-16', '2026-09-14')?.totalCsgCrds).toBe(0)
      expect(partCsgNonDeductibleDeLaPeriode(comptees, '2026-03-15', '2026-09-15')?.totalCsgCrds).toBe(291)
      expect(partCsgNonDeductibleDeLaPeriode(comptees, '2026-10-01', '2026-12-31')).toBeNull()
    })
  })

  it('compte une échéance prélevée à la date et pour le montant du prélèvement', () => {
    // Une échéance du 28 juin prélevée le 2 juillet, pour 290 € au lieu des 300 appelés : hors d'un état
    // arrêté au 30 juin, dans celui du 31 juillet — la règle de la 2035 (lib/cotisationRapprochee.ts).
    const cotisations = [
      { id: 'c', dossier_id: 'd1', echeance: '2026-06-28', montant_appele: 300, montant_verse: null, montant_csg_crds: null },
    ] as CotisationDeclaree[]
    const prelevement: LigneBancaire = {
      id: 'l-urssaf', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-07-02', libelle: 'PRLV URSSAF', montant: -290, statut: 'rapprochee',
      piece_id: null, cotisation_id: 'c', categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null,
      libelle_brut: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false,
      reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2026-07-03T09:00:00Z', encaissements_de_factures: false,
    }
    const poste = (fin: string, lignes: LigneBancaire[]) =>
      calculerSituationIntermediaire([], [], [], cotisationsComptees(cotisations, lignes, 'tresorerie'), '2026-01-01', fin, true, new Map(), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
        .totauxParPoste.find(([p]) => p === 'Cotisations sociales personnelles')?.[1]
    expect(poste('2026-06-30', [prelevement])).toBeUndefined()
    expect(poste('2026-07-31', [prelevement])).toBe(-290)
    // Sans le prélèvement, l'échéance : le garde symétrique.
    expect(poste('2026-06-30', [])).toBe(-300)
  })

  // LA DOTATION SUIT LA PÉRIODE ANNONCÉE — elle comptait une année entière quelle que soit la date.
  //
  // Cet état porte en tête « Période du 1er janvier au <date> » et part dans un dossier bancaire.
  // La ligne « Amortissements » y valait douze mois de charge même sur un état arrêté en janvier.
  // Aucun des tests ci-dessus ne pouvait le voir : ils exercent tous une année civile COMPLÈTE,
  // le seul cas où l'ancienne convention et la bonne coïncident.
  describe('la dotation est rapportée à la période', () => {
    // Mis en service l'an dernier : 2026 est une année pleine de son amortissement.
    const MATERIEL = immo({ valeur: 12000, duree_annees: 5, date_acquisition: '2025-01-05' })
    const vente = (montant: number, date: string) =>
      piece({ id: 'v' + date, type_piece: 'vente', categorie_id: 'c2', montant_ttc: montant, date_piece: date })
    const dotation = (s: ReturnType<typeof calculerSituationIntermediaire>) =>
      s.totauxParPoste.find(([poste]) => poste === 'Amortissements')?.[1]

    it('n’invente plus un déficit sur un état arrêté en janvier', () => {
      // LE CAS QUI COÛTE, et il est chiffré : 800 € de recettes contre 2 400 € de dotation annuelle,
      // l'état affichait un RÉSULTAT NÉGATIF de 1 600 € — un déficit entièrement fabriqué par la
      // convention, sur le document qu'on montre à une banque pour obtenir un prêt.
      const s = calculerSituationIntermediaire(
        [vente(800, '2026-01-10')], [categorie, recette], [MATERIEL], [], '2026-01-01', '2026-01-31', true, new Map(), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
      expect(dotation(s)).toBe(-200)        // 2 400 € × 1/12
      expect(s.resultat).toBe(600)          // et non −1 600
    })

    it('compte la moitié de la dotation sur un premier semestre', () => {
      const s = calculerSituationIntermediaire(
        [vente(10000, '2026-05-10')], [categorie, recette], [MATERIEL], [], '2026-01-01', '2026-06-30', true, new Map(), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
      expect(dotation(s)).toBe(-1200)
      expect(s.resultat).toBe(8800)
    })

    // LE PRORATA TEMPORIS DEPUIS LA MISE EN SERVICE (lib/amortissements.ts) : la fraction partait du 1er
    // janvier quelle que soit la date du bien, donc un matériel mis en service le 1er avril comptait trois
    // mois de dotation de trop sur l'état du premier semestre.
    it('ne compte un bien que depuis sa mise en service', () => {
      const avril = immo({ valeur: 12000, duree_annees: 5, date_acquisition: '2026-03-20', date_mise_en_service: '2026-04-01' })
      const semestre = calculerSituationIntermediaire(
        [vente(10000, '2026-05-10')], [categorie, recette], [avril], [], '2026-01-01', '2026-06-30', true, new Map(), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
      expect(dotation(semestre)).toBe(-600)   // 90 jours sur les 1 800 de la durée
      const annee = calculerSituationIntermediaire(
        [vente(10000, '2026-05-10')], [categorie, recette], [avril], [], '2026-01-01', '2026-12-31', true, new Map(), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
      expect(dotation(annee)).toBe(-1800)     // la case CH de la 2035 de l'exercice
    })

    it('ignore un bien acquis APRÈS la date de l’état', () => {
      // La comparaison ne portait que sur les ANNÉES : un matériel acheté le 15 décembre était
      // amorti en entier sur une situation arrêtée au 30 juin — pas une approximation de prorata,
      // une charge pour un bien qui n'existe pas encore à la date de l'état.
      const s = calculerSituationIntermediaire(
        [vente(10000, '2026-05-10')], [categorie, recette],
        [immo({ valeur: 12000, duree_annees: 5, date_acquisition: '2026-12-15' })], [],
        '2026-01-01', '2026-06-30', true, new Map(), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
      expect(dotation(s)).toBeUndefined()
      expect(s.resultat).toBe(10000)
    })

    // GARDE SYMÉTRIQUE, et c'est elle qui protège le PRÉVISIONNEL : il appelle cette même fonction
    // sur une année civile complète (voir PrevisionnelModal), donc une « proratisation » qui
    // rognerait aussi l'année entière préremplirait un CA et des charges de référence faux. Sans ce
    // cas, « la dotation suit la période » serait satisfait par une fonction qui rabote toujours.
    it('laisse une année civile complète rigoureusement inchangée', () => {
      const s = calculerSituationIntermediaire(
        [vente(10000, '2026-05-10')], [categorie, recette], [MATERIEL], [], '2026-01-01', '2026-12-31', true, new Map(), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
      expect(dotation(s)).toBe(-2400)
      expect(s.resultat).toBe(7600)
    })
  })

  // LE DIVISEUR QUI ANNUALISE LA CAF — l'écran lisait le NUMÉRO du mois courant.
  //
  // `new Date().getMonth() + 1` n'est exact que le DERNIER jour de chaque mois. Le libellé de
  // l'écran reprend ce nombre (« sur N mois écoulés cette année »), donc il affirmait aussi que neuf
  // mois s'étaient écoulés au 1er septembre.
  describe('moisEcoulesDeLAnnee', () => {
    it('compte les mois réellement écoulés, pas le numéro du mois', () => {
      expect(moisEcoulesDeLAnnee('2026-01-31')).toBeCloseTo(1, 10)
      expect(moisEcoulesDeLAnnee('2026-02-01')).toBeCloseTo(31 / 30, 10)   // et non 2
      expect(moisEcoulesDeLAnnee('2026-06-30')).toBeCloseTo(6, 10)
      expect(moisEcoulesDeLAnnee('2026-09-01')).toBeCloseTo(241 / 30, 10)  // et non 9
      expect(moisEcoulesDeLAnnee('2026-12-31')).toBeCloseTo(12, 10)
    })

    it('ne dépasse jamais douze, et vaut presque zéro au 1er janvier', () => {
      // La garde symétrique du diviseur : une année entière doit valoir exactement 12, sinon la CAF
      // d'un exercice clos serait elle aussi faussée. Et le 1er janvier ne vaut PAS un mois — c'est
      // ce que `ratiosBancaires` refuse d'annualiser.
      expect(moisEcoulesDeLAnnee('2026-12-31')).toBe(12)
      expect(moisEcoulesDeLAnnee('2026-01-01')).toBeCloseTo(1 / 30, 10)
    })
  })

  describe('fractionDeLAnnee', () => {
    it('rend les bornes attendues', () => {
      expect(fractionDeLAnnee('2026-01-01', '2026-12-31')).toBe(1)
      expect(fractionDeLAnnee('2026-01-01', '2026-06-30')).toBe(0.5)
      expect(fractionDeLAnnee('2026-01-01', '2026-01-31')).toBeCloseTo(1 / 12, 10)
      // Une période qui ne part pas du 1er janvier — aucun appelant ne le fait aujourd'hui, mais
      // la fonction ne le suppose pas.
      expect(fractionDeLAnnee('2026-04-01', '2026-06-30')).toBe(0.25)
    })

    it('rend 58/360 au 28 février, et c’est la convention 30/360, pas un défaut', () => {
      // Écrit ici pour que personne ne « corrige » ce chiffre en croyant à un bug : en 30/360, un
      // mois vaut 30 jours et février en compte 28 ou 29 réels, qui ne sont PAS ramenés à 30 (seul
      // le 31 l'est). C'est la même convention que `rang360` dans amortissements.ts, et en avoir deux
      // différentes pour la même dotation serait pire que l'écart de 2/360.
      expect(fractionDeLAnnee('2026-01-01', '2026-02-28')).toBeCloseTo(58 / 360, 10)
      expect(fractionDeLAnnee('2026-01-01', '2026-03-31')).toBeCloseTo(90 / 360, 10)
    })
  })

  it('ne compte pas deux fois une pièce devenue immobilisation', () => {
    const s = calculerSituationIntermediaire(
      [piece({ id: 'p-immo', montant_ttc: 3000 })],
      [categorie],
      [immo({ piece_id: 'p-immo' })],
      [], '2026-01-01', '2026-12-31', true, new Map(),
      'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES,
    )
    // La pièce sort des charges courantes ; seule la dotation annuelle reste.
    expect(s.charges).toBe(1000)
  })
})

describe('calculerSituationIntermediaire — en engagement', () => {
  it('compte une facture dans la période de sa DATE, pas de son paiement', () => {
    const facture = piece({ id: 'dec', date_piece: '2025-12-20', montant_ttc: 300 })
    const paiement = {
      id: 'l1', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-01-10', libelle: 'PRLV', montant: -300, statut: 'rapprochee',
      piece_id: 'dec', cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null, libelle_brut: null,
      emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
      created_at: '2026-01-11T00:00:00Z',
      encaissements_de_factures: false,
    } satisfies LigneBancaire
    const janvier = (mode: 'tresorerie' | 'engagement') =>
      calculerSituationIntermediaire([facture], [categorie], [], [], '2026-01-01', '2026-01-31', true, paiementsDesPieces([paiement], [], [], []), mode, [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
    expect(janvier('tresorerie').charges).toBe(300)
    expect(janvier('engagement').charges).toBe(0)
    expect(calculerSituationIntermediaire([facture], [categorie], [], [], '2025-01-01', '2025-12-31', true, paiementsDesPieces([paiement], [], [], []), 'engagement', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES).charges).toBe(300)
  })
})

describe('calculerSituationIntermediaire — les mouvements affectés du relevé', () => {
  // Un encaissement de l'Assurance maladie sans bordereau, des frais bancaires sans facture : ils
  // entrent dans l'état à la date du MOUVEMENT, comme dans la 2035 (lib/affectationBanque.ts).
  const frais = { id: 'c3', libelle: 'Frais bancaires', poste_2035: 'Frais financiers', compte_comptable: '627000' } as Categorie
  const sansPoste = { id: 'c4', libelle: 'Divers', poste_2035: null, compte_comptable: '628000' } as Categorie
  const exploitant = { id: 'c5', libelle: 'Exploitant', poste_2035: 'Recettes', compte_comptable: '108000' } as Categorie
  const toutes = [categorie, recette, frais, sansPoste, exploitant]
  const mouvement = (o: Partial<LigneBancaire>): LigneBancaire => ({
    id: 'm', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-01-20', libelle: 'VIR CPAM', montant: 250, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: 'c2', taux_tva: null, prelevement_personnel: false, source_fichier: null,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
    libelle_brut: null, created_at: '2026-01-21T00:00:00Z', encaissements_de_factures: false, ...o,
  })
  const situation = (lignes: LigneBancaire[], fin = '2026-01-31') =>
    calculerSituationIntermediaire([], toutes, [], [], '2026-01-01', fin, true, new Map(), 'tresorerie', partsDuReleve(lignes, toutes, [], true), ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)

  it('porte un encaissement affecté en recette', () => {
    const s = situation([mouvement({})])
    expect(s.recettes).toBe(250)
    expect(s.resultat).toBe(250)
    expect(s.totauxParPoste).toEqual([['Recettes', 250]])
  })

  // lib/tvaDuReleve.ts : sur un dossier assujetti, la TVA collectée sur un encaissement n'est pas une
  // recette — l'état la retire, comme il retire celle d'une facture de vente.
  it('porte une recette taxée au hors taxe', () => {
    const s = situation([mouvement({ taux_tva: 20, montant: 240 })])
    expect(s.recettes).toBe(200)
    expect(s.totauxParPoste).toEqual([['Recettes', 200]])
  })

  it('laisse hors de l’état un mouvement daté après la date d’arrêt', () => {
    const cpam = [mouvement({ date: '2026-02-03' })]
    expect(situation(cpam).recettes).toBe(0)
    expect(situation(cpam, '2026-02-28').recettes).toBe(250)
  })

  // L'autre borne : un encaissement de décembre appartient à l'exercice d'avant, et le compter ici le
  // compterait deux fois — dans la situation de l'an dernier, et dans celle-ci.
  it('laisse hors de l’état un mouvement daté avant le début de la période', () => {
    const s = situation([mouvement({ id: 'dec', date: '2025-12-30', montant: 900 }), mouvement({})])
    expect(s.recettes).toBe(250)
  })

  it('porte une dépense affectée en charge, qu’un remboursement diminue', () => {
    const s = situation([
      mouvement({ id: 'f', categorie_id: 'c3', montant: -12 }),
      mouvement({ id: 'g', categorie_id: 'c3', montant: 2 }),
    ])
    expect(s.charges).toBe(10)
    expect(s.recettes).toBe(0)
  })

  it('laisse de côté un mouvement sans poste ou dont le compte n’est plus de résultat', () => {
    const s = situation([mouvement({ id: 'x', categorie_id: 'c4', montant: -30 }), mouvement({ id: 'y', categorie_id: 'c5', montant: 500 })])
    expect(s.totauxParPoste).toEqual([])
  })

  // L'état qu'on montre à une banque porte les frais financiers du prêt qu'elle a peut-être accordé :
  // les intérêts et l'assurance d'une échéance rapprochée, dans la période de son prélèvement — jamais
  // le capital, qui rembourse une dette, ni le déblocage, qui n'est pas une recette.
  it('porte les intérêts et l’assurance d’une échéance d’emprunt, pas le capital ni le déblocage', () => {
    const echeance = mouvement({
      id: 'pret', categorie_id: null, montant: -540, emprunt_id: 'emp1', emprunt_echeance: 1,
      emprunt_interets: 36, emprunt_assurance: 21.03,
    })
    const deblocage = mouvement({
      id: 'fonds', categorie_id: null, montant: 12000, emprunt_id: 'emp1', emprunt_echeance: null,
      emprunt_interets: 0, emprunt_assurance: 0,
    })
    const s = situation([echeance, deblocage])
    expect(s.charges).toBe(57.03)
    expect(s.recettes).toBe(0)
    expect(s.totauxParPoste).toEqual([["Primes d'assurance", -21.03], ['Frais financiers', -36]])
    expect(situation([{ ...echeance, date: '2026-02-05' }]).charges).toBe(0)
  })
})

// LES VENTES FACTURÉES (ligne 28.6, chantier EC-Q3, étape VF3b3) : la situation intermédiaire reçoit les ventes facturées du
// dossier, calculées par le module pur (lib/ventesFacturees.ts) sur des lignes FICTIVES telles que la base les rend — jamais
// des parts écrites à la main. En trésorerie, les parts de la fenêtre ; en engagement, la facture et ses avoirs de la fenêtre
// (EC3-Q12) ; l'exemplaire d'une facture source ignoré, et dit ; les écartées et les excédents remontés.
describe('calculerSituationIntermediaire — les ventes facturées', () => {
  // Une facture SOURCE de services : 1 000 € HT à 20 %, émise le 10 février 2026, encaissée 600 € le 20 mars et 600 € le
  // 15 juillet. La règle du cumul : 100 € de TVA par encaissement, donc 500 € de recette chacun.
  const F = factureVendue({ id: 'fs', dossier_id: 'd1', numero: 'F2026-0001', date_emission: '2026-02-10' })
  const premier = encaissementVendu({ id: 'e1', facture_id: 'fs', date_encaissement: '2026-03-20', montant: 600 })
  const second = encaissementVendu({ id: 'e2', facture_id: 'fs', date_encaissement: '2026-07-15', montant: 600 })
  const ventes = (o: { factures?: FactureVendue[]; lignes?: LigneDeFacture[]; encaissements?: ReturnType<typeof encaissementVendu>[] } = {}) =>
    ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE,
      acomptes: SANS_ACOMPTE, dossierId: 'd1',
      factures: o.factures ?? [F],
      lignes: o.lignes ?? [ligneVendue('fs', 1000, 20)],
      encaissements: (o.encaissements ?? [premier, second]).map((e) => e.encaissement),
      parts: (o.encaissements ?? [premier, second]).map((e) => e.part),
    })
  const situation = (debut: string, fin: string, mode: 'tresorerie' | 'engagement', pieces: Piece[] = [], v = ventes()) =>
    calculerSituationIntermediaire(pieces, [categorie, recette], [], [], debut, fin, true, new Map(), mode, [], v, PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
  const facturees = (s: ReturnType<typeof calculerSituationIntermediaire>) =>
    s.totauxParPoste.find(([poste]) => poste === POSTE_VENTES_FACTUREES)?.[1]

  it('en trésorerie, compte les parts encaissées dans la fenêtre, pour leur hors-taxe', () => {
    expect(facturees(situation('2026-01-01', '2026-02-28', 'tresorerie'))).toBeUndefined()
    expect(facturees(situation('2026-01-01', '2026-03-19', 'tresorerie'))).toBeUndefined()
    // Les bornes sont comprises : la part du 20 mars compte dans un état arrêté au 20 mars.
    expect(facturees(situation('2026-01-01', '2026-03-20', 'tresorerie'))).toBe(500)
    expect(facturees(situation('2026-03-20', '2026-06-30', 'tresorerie'))).toBe(500)
    expect(facturees(situation('2026-03-21', '2026-12-31', 'tresorerie'))).toBe(500)
    const annee = situation('2026-01-01', '2026-12-31', 'tresorerie')
    expect(facturees(annee)).toBe(1000)
    expect(annee.recettes).toBe(1000)
    expect(annee.resultat).toBe(1000)
  })

  it('en engagement, compte la facture à sa date d’émission, encaissée ou non (EC3-Q12)', () => {
    expect(facturees(situation('2026-01-01', '2026-02-09', 'engagement'))).toBeUndefined()
    expect(facturees(situation('2026-01-01', '2026-02-10', 'engagement'))).toBe(1000)
    // Ni l'encaissement de mars ni celui de juillet n'y ajoutent rien : la recette est la facture.
    expect(facturees(situation('2026-01-01', '2026-12-31', 'engagement'))).toBe(1000)
    expect(facturees(situation('2026-02-11', '2026-12-31', 'engagement'))).toBeUndefined()
    // Sans aucun encaissement aussi.
    expect(facturees(situation('2026-01-01', '2026-12-31', 'engagement', [], ventes({ encaissements: [] })))).toBe(1000)
    expect(facturees(situation('2026-01-01', '2026-12-31', 'tresorerie', [], ventes({ encaissements: [] })))).toBeUndefined()
  })

  it('en engagement, un avoir compte en moins à sa date', () => {
    const avoir = factureVendue({ id: 'av', type: 'avoir', numero: 'A2026-0001', facture_origine_id: 'fs', date_emission: '2026-05-04' })
    const v = ventes({ factures: [F, avoir], lignes: [ligneVendue('fs', 1000, 20), { ...ligneVendue('av', 200, 20), quantite: -1 }] })
    expect(facturees(situation('2026-01-01', '2026-04-30', 'engagement', [], v))).toBe(1000)
    expect(facturees(situation('2026-05-01', '2026-12-31', 'engagement', [], v))).toBe(-200)
    expect(facturees(situation('2026-01-01', '2026-12-31', 'engagement', [], v))).toBe(800)
  })

  it('une contre-passation diminue les recettes de sa fenêtre', () => {
    const annulation = encaissementVendu({ id: 'e3', facture_id: 'fs', date_encaissement: '2026-08-01', montant: -600, annule_id: 'e2' })
    const v = ventes({ encaissements: [premier, second, annulation] })
    expect(facturees(situation('2026-01-01', '2026-07-31', 'tresorerie', [], v))).toBe(1000)
    expect(facturees(situation('2026-08-01', '2026-08-31', 'tresorerie', [], v))).toBe(-500)
    expect(facturees(situation('2026-01-01', '2026-12-31', 'tresorerie', [], v))).toBe(500)
  })

  it('ignore l’exemplaire d’une facture source, et le dit dans la fenêtre où il aurait compté', () => {
    const exemplaire = piece({
      id: 'px', type_piece: 'vente', categorie_id: 'c2', montant_ht: 1000, montant_tva: 200, montant_ttc: 1200,
      date_piece: '2026-02-10', facture_id: 'fs',
    })
    const s = situation('2026-01-01', '2026-12-31', 'tresorerie', [exemplaire])
    // Compté, il aurait ajouté 1 000 € de recettes : la vente deux fois.
    expect(s.recettes).toBe(1000)
    expect(s.totauxParPoste.find(([poste]) => poste === 'Recettes')).toBeUndefined()
    expect(s.exemplairesDeFacturesSources.map((p) => p.id)).toEqual(['px'])
    // Hors de la fenêtre où il aurait compté, il ne se dit pas.
    expect(situation('2026-03-01', '2026-12-31', 'tresorerie', [exemplaire]).exemplairesDeFacturesSources).toEqual([])
    // Ni s'il n'est pas validé.
    expect(situation('2026-01-01', '2026-12-31', 'tresorerie', [{ ...exemplaire, statut: 'a_valider' }]).exemplairesDeFacturesSources).toEqual([])
  })

  it('compte comme hier la pièce désignée à une facture qui n’est pas source', () => {
    const pdf = piece({
      id: 'pp', type_piece: 'vente', categorie_id: 'c2', montant_ht: 300, montant_tva: 60, montant_ttc: 360,
      date_piece: '2026-04-02', facture_id: 'f-avant-la-bascule',
    })
    const s = situation('2026-01-01', '2026-12-31', 'tresorerie', [pdf])
    expect(s.totauxParPoste.find(([poste]) => poste === 'Recettes')?.[1]).toBe(300)
    expect(s.exemplairesDeFacturesSources).toEqual([])
  })

  it('remonte les ventes écartées et les excédents, ceux du dossier entier', () => {
    const sansLigne = factureVendue({ id: 'fv', numero: 'F2026-0002', tiers_nom: 'Client sans ligne' })
    const avoir = factureVendue({ id: 'av', type: 'avoir', numero: 'A2026-0001', facture_origine_id: 'fs', date_emission: '2026-09-01' })
    const v = ventes({ factures: [F, sansLigne, avoir], lignes: [ligneVendue('fs', 1000, 20), { ...ligneVendue('av', 100, 20), quantite: -1 }] })
    const s = situation('2026-01-01', '2026-01-31', 'tresorerie', [], v)
    expect(s.ventesFactureesEcartees.map((e) => [e.factureId, e.motif])).toEqual([['fv', 'sans_lignes']])
    expect(s.ventesFactureesEnExcedent.map((e) => [e.factureId, e.excedentCentimes])).toEqual([['fs', 12000]])
    // Sans ventes facturées, rien à dire.
    const vide = situation('2026-01-01', '2026-12-31', 'tresorerie', [], ventesFactureesVides('d1'))
    expect([vide.ventesFactureesEcartees, vide.ventesFactureesEnExcedent, vide.exemplairesDeFacturesSources]).toEqual([[], [], []])
    expect(facturees(vide)).toBeUndefined()
  })
})

// LES FRAIS D'UN MOUVEMENT D'ENCAISSEMENTS (ligne 28.65, chantier EC-Q3 ; la règle de la 2035, VF4C3-Q1) : la situation, la
// 2035 « à ce jour », les compte tels que la composition des écritures les porte au compte des services bancaires — jamais
// recalculés —, en dépense, à la date du MOUVEMENT, sous le poste de la catégorie « Frais bancaires » du dossier. Les sources
// sont celles du dossier basculé d'essai (src/test/dossierBascule.ts) : le virement m1 du 20/11/2025 crédité de 118 € pour
// 120 € encaissés, la remise de chèque m2 du 22/11/2025 de 98 € pour 100 € — 2 € de frais chacun, sous le seuil de
// min(2 %, 5 €). Données FICTIVES.
describe('calculerSituationIntermediaire — les frais d’un mouvement d’encaissements', () => {
  const categorieFrais = (o: Partial<Categorie> = {}): Categorie => ({
    id: 'c-frais', dossier_id: null, code: 'frais_bancaires', libelle: 'Frais bancaires', ordre: 1, compte_comptable: '627000',
    poste_2035: 'Frais financiers', ...o,
  })
  const COMMUNE = categorieFrais()
  const DU_DOSSIER = categorieFrais({ id: 'c-frais-d1', dossier_id: D_BASCULE, poste_2035: 'Autres frais divers de gestion' })
  const D_UN_AUTRE = categorieFrais({ id: 'c-frais-autre', dossier_id: 'd-autre', poste_2035: 'Achats' })
  const sources = (o: { m1?: Partial<MouvementDesEcritures>; m2?: Partial<MouvementDesEcritures> } = {}): SourcesDesEcrituresDeVente => {
    const s = sourcesDuDossierBascule()
    return {
      ...s,
      mouvements: s.mouvements.map((m) => (m.id === 'm1' ? { ...m, montant: 118, ...o.m1 } : { ...m, montant: 98, ...o.m2 })),
    }
  }
  const ventesDe = (s: SourcesDesEcrituresDeVente) => ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE,
    acomptes: SANS_ACOMPTE, dossierId: s.dossierId, factures: s.factures, lignes: s.lignes, encaissements: s.encaissements, parts: s.parts,
  })
  const situation = (debut: string, fin: string, o: {
    s?: SourcesDesEcrituresDeVente; categories?: Categorie[]; mode?: ModeComptable; plan?: PlanComptable; planDeLaComposition?: PlanComptable
    bascule?: boolean; pieces?: Piece[]
  } = {}) => {
    const s = o.s ?? sources()
    const mode = o.mode ?? 'tresorerie'
    const plan = o.plan ?? PLAN_PAR_DEFAUT
    return calculerSituationIntermediaire(
      o.pieces ?? [], o.categories ?? [COMMUNE], [], [], debut, fin, true, new Map(), mode, [], ventesDe(s), plan,
      o.bascule === false ? SANS_BASCULE : { etat: 'composees', composition: composition(s, mode, o.planDeLaComposition ?? plan) }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES,
    )
  }
  const poste = (s: ReturnType<typeof situation>, nom: string) => s.totauxParPoste.find(([p]) => p === nom)?.[1]

  it('une dépense à la date du mouvement, sous le poste de la catégorie, dans la période et hors d’elle', () => {
    // Bornes comprises, comme pour les autres sources : la date du mouvement, jamais celle des encaissements.
    expect(poste(situation('2025-01-01', '2025-11-19'), 'Frais financiers')).toBeUndefined()
    expect(poste(situation('2025-01-01', '2025-11-20'), 'Frais financiers')).toBe(-2)
    expect(poste(situation('2025-11-21', '2025-11-22'), 'Frais financiers')).toBe(-2)
    // Un mouvement du jour même où la période commence y compte.
    expect(poste(situation('2025-11-20', '2025-11-21'), 'Frais financiers')).toBe(-2)
    expect(poste(situation('2025-11-23', '2025-12-31'), 'Frais financiers')).toBeUndefined()
    const annee = situation('2025-01-01', '2025-12-31')
    expect(poste(annee, 'Frais financiers')).toBe(-4)
    expect(annee.charges).toBe(4)
    // 100 € de F2025-0001 et 83,33 € des 100 € TTC encaissés de F2025-0002, moins les 4 € de frais.
    expect(annee.resultat).toBeCloseTo(179.33, 10)
    expect(annee.fraisSansPoste).toEqual([])
  })

  it('exactement ce que `fraisDesMouvements` lit dans la composition, ajouté au poste qu’une autre source porte', () => {
    const s = sources({ m2: { montant: 98.5 } })
    const lus = fraisDesMouvements(composition(s, 'tresorerie', PLAN_PAR_DEFAUT), PLAN_PAR_DEFAUT)
    expect(lus.map((f) => [f.ligneBancaireId, f.date, f.centimes])).toEqual([['m1', '2025-11-20', 200], ['m2', '2025-11-22', 150]])
    expect(poste(situation('2025-01-01', '2025-12-31', { s }), 'Frais financiers')).toBe(-3.5)
    const agios = categorieFrais({ id: 'c-agios', code: 'agios' })
    const piece = pieceDeVente({
      id: 'ag', type_piece: 'achat', categorie_id: 'c-agios', montant_ht: 10, montant_tva: 0, montant_ttc: 10, date_piece: '2025-06-01',
    })
    expect(poste(situation('2025-01-01', '2025-12-31', { s, pieces: [piece], categories: [COMMUNE, agios] }), 'Frais financiers')).toBe(-13.5)
  })

  it('au compte des services bancaires du plan du dossier : la composition d’un plan décalé, lue au plan par défaut, n’en a aucun', () => {
    expect(poste(situation('2025-01-01', '2025-12-31', { plan: PLAN_DECALE }), 'Frais financiers')).toBe(-4)
    expect(poste(situation('2025-01-01', '2025-12-31', { plan: PLAN_PAR_DEFAUT, planDeLaComposition: PLAN_DECALE }), 'Frais financiers'))
      .toBeUndefined()
  })

  it('la catégorie propre au dossier l’emporte sur la commune du même code ; celle d’un autre dossier ne compte jamais', () => {
    const tout = (categories: Categorie[]) => situation('2025-01-01', '2025-12-31', { categories })
    expect(poste(tout([COMMUNE, DU_DOSSIER]), 'Autres frais divers de gestion')).toBe(-4)
    expect(poste(tout([COMMUNE, DU_DOSSIER]), 'Frais financiers')).toBeUndefined()
    expect(poste(tout([DU_DOSSIER, COMMUNE]), 'Autres frais divers de gestion')).toBe(-4)
    expect(poste(tout([D_UN_AUTRE, COMMUNE]), 'Frais financiers')).toBe(-4)
    expect(poste(tout([D_UN_AUTRE, COMMUNE]), 'Achats')).toBeUndefined()
  })

  it('sans poste, ou sans catégorie « Frais bancaires » : sur aucune ligne, et dit dans la période seulement — jamais un poste deviné', () => {
    const sansPoste = situation('2025-01-01', '2025-11-20', { categories: [categorieFrais({ poste_2035: null })] })
    expect(sansPoste.totauxParPoste).toEqual([[POSTE_VENTES_FACTUREES, 100]])
    expect(sansPoste.charges).toBe(0)
    expect(sansPoste.fraisSansPoste.map((f) => [f.frais.ligneBancaireId, f.frais.date, f.frais.centimes, f.categorie?.id ?? null]))
      .toEqual([['m1', '2025-11-20', 200, 'c-frais']])
    const sansCategorie = situation('2025-01-01', '2025-12-31', { categories: [D_UN_AUTRE] })
    expect(sansCategorie.charges).toBe(0)
    expect(sansCategorie.fraisSansPoste.map((f) => [f.frais.ligneBancaireId, f.categorie])).toEqual([['m1', null], ['m2', null]])
    // Hors de la période, rien ne se dit.
    expect(situation('2025-11-23', '2025-12-31', { categories: [D_UN_AUTRE] }).fraisSansPoste).toEqual([])
    // Une catégorie qui a son poste ne laisse rien à dire.
    expect(situation('2025-01-01', '2025-12-31').fraisSansPoste).toEqual([])
  })

  it('en engagement : les mêmes frais, au même poste — la composition écrit le mouvement de la même façon dans les deux modes', () => {
    const s = sources()
    expect(fraisDesMouvements(composition(s, 'engagement', PLAN_PAR_DEFAUT), PLAN_PAR_DEFAUT))
      .toEqual(fraisDesMouvements(composition(s, 'tresorerie', PLAN_PAR_DEFAUT), PLAN_PAR_DEFAUT))
    expect(poste(situation('2025-01-01', '2025-12-31', { mode: 'engagement' }), 'Frais financiers')).toBe(-4)
    expect(poste(situation('2025-01-01', '2025-11-21', { mode: 'engagement' }), 'Frais financiers')).toBe(-2)
    expect(situation('2025-01-01', '2025-12-31', { mode: 'engagement', categories: [D_UN_AUTRE] }).fraisSansPoste).toHaveLength(2)
  })

  it('un mouvement dont la composition refuse l’écriture n’en donne aucun, et rien ne se dit', () => {
    // Pas encore classé par ses encaissements, et un écart au-delà de min(2 %, 5 €).
    const refuses = sources({ m1: { encaissements_de_factures: false }, m2: { montant: 80 } })
    const s = situation('2025-01-01', '2025-12-31', { s: refuses, categories: [D_UN_AUTRE] })
    expect(s.charges).toBe(0)
    expect(s.fraisSansPoste).toEqual([])
  })

  it('sans bascule, aucun frais ; et une composition sans frais ne change rien à la situation', () => {
    const sansBascule = situation('2025-01-01', '2025-12-31', { bascule: false })
    expect(poste(sansBascule, 'Frais financiers')).toBeUndefined()
    expect(sansBascule.fraisSansPoste).toEqual([])
    const sansFrais = sourcesDuDossierBascule()
    expect(situation('2025-01-01', '2025-12-31', { s: sansFrais })).toEqual(situation('2025-01-01', '2025-12-31', { s: sansFrais, bascule: false }))
  })

  it('les deux paramètres sont obligatoires : aucun appel ne compile sans eux, et rien ne les remplace en silence', () => {
    const v = ventesDe(sources())
    // @ts-expect-error — le plan et les écritures des ventes facturées omis
    expect(() => calculerSituationIntermediaire([], [COMMUNE], [], [], '2025-01-01', '2025-12-31', true, new Map(), 'tresorerie', [], v)).toThrow()
  })
})

describe('Filet du 01/01/2027 — la borne de début de la période', () => {
  // filet-situation#1 : l'échéance du 05/11/2025 est d'avant le 01/01/2026 ; seule celle du 05/02/2026 compte, −800.
  it('une cotisation datée avant le début de la période ne compte pas', () => {
    const cotisations = [
      { id: 'av', dossier_id: 'd1', echeance: '2025-11-05', montant_appele: 1200, montant_verse: null, montant_csg_crds: null },
      { id: 'in', dossier_id: 'd1', echeance: '2026-02-05', montant_appele: 800, montant_verse: null, montant_csg_crds: null },
    ] as CotisationDeclaree[]
    const s = calculerSituationIntermediaire([], [], [], cotisationsComptees(cotisations, [], 'tresorerie'), '2026-01-01', '2026-03-31', false, new Map(), 'tresorerie', [], ventesFactureesVides('d1'), PLAN_PAR_DEFAUT, SANS_BASCULE, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, PARTS_PERSONNELLES_ABSENTES)
    expect(s.totauxParPoste).toEqual([['Cotisations sociales personnelles', -800]])
    expect(s.resultat).toBe(-800)
  })
})
