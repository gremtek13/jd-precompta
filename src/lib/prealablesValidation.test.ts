// Les préalables disent les montants de la base au format de l'écran (`montantsDesRefus.ts`).
import { montantsAuFormatDeLApplication as auFormat } from './montantsDesRefus'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import type { CompteDuReleve, LectureDesComptes } from './importParCompte'
import { AUCUNE_PIECE_CITEE } from './facturesSources'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import { MOTIF_DU_TIERS_NON_LU, phraseDuTiersNonLu } from './tiersDesPiecesEnSante'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CARTES_DE_CLOTURE, messageDesEcrituresLibresHorsDeLa2035, motsDeLaBase, NOM_DU_MOYEN_SANS_MOUVEMENT, phraseDuFecSansChampsBnc, POINTS_DE_LA_CHECKLIST_ECARTES,
  prealablesDeValidation, prochainExerciceAValider, REFUS_VENTES_FACTUREES_DE_LA_VALIDATION, type DonneesDeValidation,
} from './prealablesValidation'
import { calculerDeclaration2035, type Declaration2035 } from './declaration2035'
import { incoherencesDesCases, valeursDesCases } from './cases2035'
import { concordance2035, SORTIES_ABSENTES_DE_LA_CONCORDANCE } from './concordance2035'
import { ecritureDuPaiementPersonnel } from './cotisationPersonnelle'
import { cotisationsComptees } from './cotisationRapprochee'
import { paiementsDesPieces, type PartEncaissee } from './rattachement'
import { lignesPourPiece } from './ecritures'
import type { ModeleComptable } from './engagement'
import { COMPTE_BANQUE } from './comptes'
import type { Emprunt } from './emprunts'
import { formatMoney } from './format'
import { avisDuBaremeAConfirmer, BAREMES_A_CONFIRMER } from './baremeKilometrique'
import type {
  ANouveau, Categorie, ControleReleveBancaire, CotisationDeclaree, DeclarationTva, EcritureBrouillon, FactureEmise, Immobilisation,
  LigneBancaire, NatureImmobilisation, OperationCaisse, Piece, ReglementGroupe, SoldeReporte, VehiculeDossier, VentilationBancaire,
} from './types'
import { demandeDeValidation } from './validationExercice'
import type { FacturePourJumelle } from './ventesJumelles'
import { A_NOUVEAU_NON_VALIDE, NON_VALIDEE } from '../test/ecritures'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { SANS_FACTURE_SOURCE, ventesFactureesVides } from '../test/ventesFacturees'
import { definitionsSql, derniereDefinitionSql, fichiersDuSchema } from '../test/schema'
import { argumentsSql, codesSql, messagesSql } from '../test/raiseSql'
import { etapesDe } from '../test/essaiSql'
import { correspondAuModele } from '../test/essaiVentesFacturees'
import { brouillonDesVentes, composition, ligneBancaire, sourcesDuDossierBascule } from '../test/dossierBascule'
import { encaissementVendu } from '../test/ventesFacturees'
import { etatsDesVentesFacturees, type SourcesDesEcrituresDeVente } from './ecrituresVentesFactureesEcran'
import { ventesDeLaChecklist } from './ventesDeLaChecklist'
import { SANS_ACOMPTE, ventesFacturees } from './ventesFacturees'
import { frontiereDeValidation } from './validationExercice'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { OPERATIONS_DE_CAISSE_ABSENTES } from './controlesDeLaCaisse'
import { ecritureDeLOperation } from './caisse'
import { recetteDeCaisse } from './recettesDeCaisse'
import type { OperationsDeCaisse } from './controlesDeLaCaisse'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../test/modeles'
import { banquesDuDossier } from './banqueDuMouvement'
import { MESSAGE_DES_BIENS_REPRIS_PAYES_APRES_L_OUVERTURE } from './biensReprisPayesApresLOuverture'
import { INVENTAIRE_SANS_OBJET } from './inventaireDeLaValidation'
import { AUCUNE_CONSERVATION } from './departDuClient'
import { CONDITIONS_DES_SORTIES_SANS_OBJET, type ConditionsDesSorties, SORTIES_SANS_OBJET } from './sortiesDeLaValidation'
import { detailDeLaBanquePartagee, detailDeLOuvertureSuivante } from './ouvertureEclatee'
import { formeDuGroupe } from './pluriel'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'
import { PARTS_PERSONNELLES_ABSENTES } from './partsPersonnellesDesMoteurs'
import { AVERTISSEMENT_DEJA_PAYEES_SANS_ENCAISSEMENT } from './dejaPayeesSansEncaissement'
import { facture as factureCii } from '../test/facturesCii'
import { AUCUNE_CITATION } from './relevesRetenusParLeRemede'

// Un petit dossier fictif tenu en trésorerie, exercice 2025 : une facture d'achat payée et écrite comme la
// génération l'écrit. La 2035 et sa concordance avec les écritures sont calculées par les vrais moteurs —
// un préalable qui se trompe sur un dossier juste se verrait ici.
const ACHATS: Categorie = {
  id: 'c-achats', dossier_id: null, code: 'achats', libelle: 'Achats', ordre: 1, compte_comptable: '606100', poste_2035: 'Achats',
}

const piece = (id: string, o: Partial<Piece> = {}): Piece => ({
  id, dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: `d1/${id}.pdf`, nom_fichier: `${id}.pdf`,
  storage_hash: 'a'.repeat(64), date_piece: '2025-03-10', tiers: 'Fournisseur', montant_ht: null, montant_tva: null, montant_ttc: 120,
  devise: 'EUR', montant_devise: null, taux_change: null, conversion_source: null, categorie_id: 'c-achats',
  sous_dossier_id: null, type_piece: 'achat', statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
  identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, part_personnelle_centimes: null, vente_hors_des_factures: false,
  created_at: '2025-03-10T09:00:00Z', updated_at: '2025-03-10T09:00:00Z', ...o,
})

const ligne = (id: string, o: Partial<LigneBancaire> = {}): LigneBancaire => ({
  id, dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2025-03-12', libelle: 'PRLV FOURNISSEUR', montant: -120, statut: 'rapprochee',
  piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
  emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null,
  id_externe: null, source_fichier: 'releve-2025.pdf', libelle_brut: null, created_at: '2025-04-01T09:00:00Z', encaissements_de_factures: false, ...o,
})

const ecriture = (id: string, o: Partial<EcritureBrouillon> = {}): EcritureBrouillon => ({
  id, dossier_id: 'd1', piece_id: 'p1', ligne_bancaire_id: null, date: '2025-03-12', compte: '606100', libelle: 'Fournisseur',
  montant: 120, sens: 'debit', statut: 'proposee', immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE,
  created_at: '2025-04-01T09:00:00Z', encaissement_id: null, facture_id: null, ...o,
})

const aNouveau = (date: string): ANouveau => ({
  id: 'an1', dossier_id: 'd1', date, compte: COMPTE_BANQUE, compte_origine: '512', libelle: 'Banque', sens: 'debit', montant: 1000,
  source_nom: 'balance.csv', source_empreinte: 'a'.repeat(64), ...A_NOUVEAU_NON_VALIDE, created_at: '2025-02-01T00:00:00Z',
})
// Une ouverture reprise ÉQUILIBRÉE, comme la base l'exige (`enregistrer_a_nouveaux`) : la banque face au capital.
const ouvertureReprise = (date: string): ANouveau[] => [
  aNouveau(date),
  { ...aNouveau(date), id: 'an2', compte: '101000', compte_origine: '101', libelle: 'Capital individuel', sens: 'credit' },
]
// Un solde reporté par la validation de l'exercice précédent (ligne 34).
const reporte = (id: string, date: string, compte: string, libelle: string, sens: 'debit' | 'credit', montant: number): SoldeReporte => ({
  id, dossier_id: 'd1', date, compte, libelle, sens, montant, source_nom: `Exercice ${Number(date.slice(0, 4)) - 1} validé`,
  source_empreinte: 'b'.repeat(64), created_at: `${date}T00:00:00Z`, ...A_NOUVEAU_NON_VALIDE,
})

const RECETTES: Categorie = {
  id: 'c-recettes', dossier_id: null, code: 'recettes', libelle: 'Honoraires encaissés', ordre: 2, compte_comptable: '706000',
  poste_2035: 'Recettes',
}
const MATERIEL: NatureImmobilisation = {
  id: 'n1', dossier_id: null, libelle: 'Matériel', duree_annees_defaut: 5, ordre: 1, compte_immobilisation: '218300',
}
const part = (id: string, ligne: string, categorie: string | null, montant: number): VentilationBancaire => ({
  id, dossier_id: 'd1', ligne_bancaire_id: ligne, categorie_id: categorie, part_personnelle: categorie === null, montant,
  taux_tva: null, created_at: '2025-01-01T00:00:00Z',
})
const partReglee = (id: string, ligne: string, pieceId: string | null, montant: number): ReglementGroupe => ({
  id, dossier_id: 'd1', ligne_bancaire_id: ligne, piece_id: pieceId, montant, created_at: '2025-01-01T00:00:00Z',
})
const echeance = (id: string, date: string, montant: number): CotisationDeclaree => ({
  id, dossier_id: 'd1', echeance: date, montant_appele: montant, montant_verse: null, montant_csg_crds: null,
  previsionnel: false, created_at: '2025-01-01T00:00:00Z', paiement_personnel_le: null,
})
const bien = (id: string, o: Partial<Immobilisation> = {}): Immobilisation => ({
  id, dossier_id: 'd1', piece_id: 'p9', nature_id: 'n1', libelle: 'Fauteuil', valeur: 1200, date_acquisition: '2025-01-01',
  date_mise_en_service: null, duree_annees: 5, created_at: '2025-01-01T00:00:00Z', ...o,
})
// Une déclaration de TVA enregistrée par la CA3 de l'application, néant par défaut : sa liquidation ne porte rien.
const declarationTva = (id: string, debut: string, fin: string, o: Partial<DeclarationTva> = {}): DeclarationTva => ({
  id, dossier_id: 'd1', periode_debut: debut, periode_fin: fin, tva_declaree: 0, credit_anterieur: 0, remboursement_demande: 0,
  date_declaration: null, notes: null, created_at: '2025-01-01T00:00:00Z', cases: {}, tva_collectee: 0, tva_deductible: 0,
  tva_deductible_immobilisations: 0, ...o,
})
const vehicule = (id: string, annee: number, km: number): VehiculeDossier => ({
  id, dossier_id: 'd1', annee, modele: 'Clio', type: 'voiture', puissance_fiscale: 5, bareme: 'bnc', motorisation: 'thermique',
  carburant: 'diesel', km_professionnel: km, inscrit_immobilisations: false, amortissements_a_reintegrer: null,
  created_at: '2025-01-01T00:00:00Z', updated_at: '2025-01-01T00:00:00Z',
})

// Une facture émise validée (ligne 28.6) : sa vente revient comme pièce de la plateforme du client ou de Super PDP.
const factureEmise = (o: Partial<FacturePourJumelle> = {}): FacturePourJumelle => ({
  id: 'f1', dossier_id: 'd1', statut: 'validee', type: 'facture', numero: 'F2025-0001', date_emission: '2025-06-01',
  emetteur_siret: '12345678900012', superpdp_invoice_id: 4242, ...o,
})

// Une catégorie que le cabinet aurait créée pour classer les prélèvements de l'Urssaf, au poste même des échéances de l'onglet
// Cotisations (COT-Q2) : la 2035 les compte en BK pour leur montant entier, CSG-CRDS comprise.
const URSSAF_EN_CATEGORIE: Categorie = {
  id: 'c-urssaf', dossier_id: 'd1', code: 'urssaf', libelle: 'Urssaf', ordre: 3, compte_comptable: '646000',
  poste_2035: 'Cotisations sociales personnelles',
}

const P1 = piece('p1')
const L1 = ligne('l1', { piece_id: 'p1' })
const E1 = ecriture('e1')
const E2 = ecriture('e2', { compte: COMPTE_BANQUE, sens: 'credit', ligne_bancaire_id: 'l1' })

type Surcharges = Partial<Omit<DonneesDeValidation, 'declaration' | 'concordance'>>

// Un contrôle de relevé (`controles_releves_bancaires`), qui boucle par défaut.
const controle = (o: Partial<ControleReleveBancaire>): ControleReleveBancaire => {
  const c = {
    id: 'r1', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', source_fichier: null, solde_initial: 0, solde_final: 0, somme_mouvements: 0, ecart: 0,
    coherent: true, periode_debut: '2025-12-01', periode_fin: '2025-12-31', created_at: '2026-01-05T00:00:00Z', ...o,
  }
  return o.somme_mouvements === undefined ? { ...c, somme_mouvements: c.solde_final - c.solde_initial } : c
}

// LE RELEVÉ DU 31 DÉCEMBRE QUI CONCORDE AVEC LE COMPTE DE BANQUE (MVPD7-Q2) : sans relevé, la validation dirait que rien ne
// confronte le 512 ; avec un relevé qui ne lui est pas égal, elle dirait l'écart. Les cas qui ne portent pas sur la banque
// reçoivent par défaut le relevé de l'année, de janvier au 31 décembre, qui finit au solde du 512 — l'ouverture de l'exercice
// et ses écritures du 512 — et part du solde de l'ouverture : il ne dit rien. Les cas de la banque passent le leur.
function releveQuiConcorde(b: Omit<DonneesDeValidation, 'declaration' | 'concordance'>): ControleReleveBancaire {
  const enCentimes = (sens: 'debit' | 'credit', montant: number) => (sens === 'debit' ? 1 : -1) * Math.round(montant * 100)
  const debut = `${b.annee}-01-01`
  const fin = `${b.annee}-12-31`
  const ouverture = [...b.aNouveaux.filter((a) => a.date >= debut && a.date <= fin), ...b.soldesReportes.filter((r) => r.date === debut)]
    .filter((a) => a.compte === b.modele.plan.banque).reduce((s, a) => s + enCentimes(a.sens, a.montant), 0)
  const ecritures = b.ecritures.filter((e) => e.compte === b.modele.plan.banque && e.date >= debut && e.date <= fin)
    .reduce((s, e) => s + enCentimes(e.sens, e.montant), 0)
  return controle({ id: 'r-annee', periode_debut: debut, periode_fin: fin, solde_initial: ouverture / 100, solde_final: (ouverture + ecritures) / 100 })
}

// Les données de validation de 2025, la 2035 et la concordance recalculées sur les données passées.
function donnees(o: Surcharges = {}): DonneesDeValidation {
  const base: Omit<DonneesDeValidation, 'declaration' | 'concordance'> = {
      notesDeFrais: { etat: 'sans_objet' as const }, facturesDejaPayees: { etat: 'sans_objet' as const },
    annee: 2025, anneeCourante: 2026, aujourdHui: '2026-03-15', modele: { mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }, assujettiTva: false,
    anneesValidees: [], lectureIncomplete: null, ecrituresLibres: ECRITURES_LIBRES_ABSENTES, piecesValidees: [P1], piecesAValider: [], categories: [ACHATS],
    immobilisations: [], natures: [], ecritures: [E1, E2], lignes: [L1], ventilations: [], reglements: [], encaissees: [], cotisations: [],
    vehicules: [], emprunts: [], aNouveaux: [], soldesReportes: [], declarationsTva: [], periodiciteTva: 'trimestrielle', comptesBancaires: { etat: 'sans_objet' }, controlesReleves: [],
    citationsDuRemede: AUCUNE_CITATION,
    doublonsTexte: [], facturesEmises: [], transmissions: [], facturesSources: SANS_FACTURE_SOURCE, piecesCitees: AUCUNE_PIECE_CITEE,
    etatsDesVentes: { etat: 'sans_objet' }, ventesDeLaChecklist: { etat: 'sans_objet' }, operationsDeCaisse: OPERATIONS_DE_CAISSE_ABSENTES,
    champsBnc: { etat: 'non_exportes' }, saisies2035: AUCUNE_SAISIE_2035, inventaire: INVENTAIRE_SANS_OBJET, conservation: AUCUNE_CONSERVATION, sorties: SORTIES_SANS_OBJET, conditionsDesSorties: CONDITIONS_DES_SORTIES_SANS_OBJET, ...o,
  }
  if (o.controlesReleves === undefined) base.controlesReleves = [releveQuiConcorde(base)]
  if (base.modele.mode === 'engagement') return { ...base, declaration: null, concordance: null }
  const paiements = paiementsDesPieces(base.lignes, base.reglements, base.encaissees, [])
  const declaration = calculerDeclaration2035(
    base.annee, [...base.piecesValidees], [...base.categories], [...base.immobilisations], [], [...base.vehicules],
    base.assujettiTva, paiements, [], base.declarationsTva, PLAN_PAR_DEFAUT, ventesFactureesVides('d1'),
    { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS,
  )
  const ouverture = base.aNouveaux.length > 0 ? base.aNouveaux[0].date : null
  const concordance = concordance2035(
    declaration, base.ecritures,
    { piecesValidees: new Set(base.piecesValidees.map((p) => p.id)), piecesImmobilisees: new Set(), mouvementsDesVentesFacturees: new Set() },
    ouverture, SORTIES_ABSENTES_DE_LA_CONCORDANCE,
  )
  return { ...base, declaration, concordance }
}

const ids = (d: DonneesDeValidation) => prealablesDeValidation(d).prealables.map((p) => p.id)
const prealable = (d: DonneesDeValidation, id: string) => prealablesDeValidation(d).prealables.find((p) => p.id === id)

const drapeauDeLaDette = vi.hoisted(() => ({ leve: null as boolean | null }))
vi.mock('./paiementDeLaDetteReprise', async (original) => {
  const vrai = await original<typeof import('./paiementDeLaDetteReprise')>()
  return { ...vrai, get PAIEMENT_DE_LA_DETTE_REPRISE_PREVU() { return drapeauDeLaDette.leve ?? vrai.PAIEMENT_DE_LA_DETTE_REPRISE_PREVU } }
})

// LE BIEN REPRIS PAYÉ APRÈS L'OUVERTURE (relecture adverse de la préparée 75 ; lib/biensReprisPayesApresLOuverture.ts). Un
// dossier repris au 01/01/2025, un fauteuil acquis le 15/12/2024 (dans la balance reprise), sa facture rapprochée du prélèvement
// du 20/01/2025 : rien ne s'écrit pour ce mouvement.
describe('prealablesDeValidation — le bien repris payé après l’ouverture', () => {
  const FACTURE = piece('p9', { date_piece: '2024-12-15', montant_ttc: 1200, tiers: 'Mobilier' })
  const PRELEVEMENT = ligne('l9', { date: '2025-01-20', montant: -1200, piece_id: 'p9' })
  const cas = (o: Surcharges = {}) => donnees({
    aNouveaux: ouvertureReprise('2025-01-01'), piecesValidees: [P1, FACTURE], lignes: [L1, PRELEVEMENT],
    // Mis en service en 2026 : 2025 n'a pas de dotation, que le cas ne porte pas (sa dotation s'écrirait à part, `dotations-a-ecrire`).
    immobilisations: [bien('i9', { date_acquisition: '2024-12-15', date_mise_en_service: '2026-01-05' })], natures: [MATERIEL], ...o,
  })
  it('le dit en avertissement, seul, quand le relevé saisi suit le brouillon', () => {
    const etat = prealablesDeValidation(cas())
    expect(etat.prealables.map((p) => [p.id, p.bloquant, p.nb])).toEqual([['biens-repris-payes-apres-l-ouverture', false, 1]])
    expect(etat.validable).toBe(true)
    expect(etat.prealables[0].detail).toContain('le mouvement du 20/01/2025')
    expect(etat.prealables[0].detail).toContain('« Fauteuil », acquis le 15/12/2024')
  })
  it('à côté de l’écart de la banque, qu’un relevé contrôlé du 31/12 retient sans nommer la pièce', () => {
    // Le relevé réel : 1 000 à l'ouverture, moins le prélèvement de L1 (120) et celui du fauteuil (1 200).
    const releve = controle({ id: 'r-annee', periode_debut: '2025-01-01', periode_fin: '2025-12-31', solde_initial: 1000, solde_final: -320 })
    const etat = prealablesDeValidation(cas({ controlesReleves: [releve] }))
    expect(etat.prealables.map((p) => p.id)).toEqual(expect.arrayContaining(['biens-repris-payes-apres-l-ouverture', 'banque-au-releve-retenue']))
    expect(etat.prealables.find((p) => p.id === 'banque-au-releve-retenue')?.message ?? '').not.toContain('Fauteuil')
    expect(etat.validable).toBe(false)
  })
  it('se tait sans le rapprochement, ou pour un bien acquis à l’ouverture', () => {
    expect(ids(cas({ lignes: [L1] }))).not.toContain('biens-repris-payes-apres-l-ouverture')
    expect(ids(cas({ immobilisations: [bien('i9', { date_acquisition: '2025-01-01' })] }))).not.toContain('biens-repris-payes-apres-l-ouverture')
  })

  // BIENREPRIS-Q1 (C), le drapeau forcé dans ses deux états (`PAIEMENT_DE_LA_DETTE_REPRISE_PREVU`, baissé tant que la 131 n'est pas
  // en base). Drapeau baissé : l'avertissement d'hier, même quand la balance reprise porte la dette (les cas ci-dessus et celui-ci).
  // Levé : retenu quand la dette est au compte du rôle et que l'écriture de son paiement manque ou ne tient plus ; plus rien quand
  // elle tient ; averti, sous une phrase qui dit pourquoi le geste ne s'offre pas, quand la reprise ne porte pas la dette à ce compte.
  const DETTE = PLAN_PAR_DEFAUT.fournisseurs_immobilisations
  const AVEC_LA_DETTE: ANouveau[] = [...ouvertureReprise('2025-01-01'),
    { ...aNouveau('2025-01-01'), id: 'an3', compte: '218300', compte_origine: '2183', libelle: 'Fauteuil', sens: 'debit', montant: 1200 },
    { ...aNouveau('2025-01-01'), id: 'an4', compte: DETTE, compte_origine: '404', libelle: 'Fournisseurs d’immobilisations', sens: 'credit', montant: 1200 }]
  const paiement = (montant: number, banque = PLAN_PAR_DEFAUT.banque) => [
    ecriture('e404', { piece_id: 'p9', ligne_bancaire_id: 'l9', date: '2025-01-20', compte: DETTE, sens: 'debit', montant }),
    ecriture('e512', { piece_id: 'p9', ligne_bancaire_id: 'l9', date: '2025-01-20', compte: banque, sens: 'credit', montant }),
  ]
  const lesBiensRepris = (d: DonneesDeValidation) => prealablesDeValidation(d).prealables
    .filter((p) => p.id.startsWith('biens-repris-payes-apres-l-ouverture')).map((p) => [p.id, p.bloquant, p.nb])
  afterEach(() => { drapeauDeLaDette.leve = null })

  it('drapeau baissé, la balance reprise portant la dette : l’avertissement d’hier, à l’octet', () => {
    drapeauDeLaDette.leve = false
    const etat = prealablesDeValidation(cas({ aNouveaux: AVEC_LA_DETTE }))
    expect(lesBiensRepris(cas({ aNouveaux: AVEC_LA_DETTE }))).toEqual([['biens-repris-payes-apres-l-ouverture', false, 1]])
    // Le gabarit d'hier, accordé au singulier.
    expect(etat.prealables.find((p) => p.id === 'biens-repris-payes-apres-l-ouverture')?.message)
      .toBe(MESSAGE_DES_BIENS_REPRIS_PAYES_APRES_L_OUVERTURE.replace('mouvement[s] rapproché[s]', 'mouvement rapproché').replace('[ce mouvement|ces mouvements]', 'ce mouvement'))
  })
  it('drapeau levé, la dette au compte du rôle, sans l’écriture du paiement : retenu, ses remèdes nommés, le geste d’abord', () => {
    drapeauDeLaDette.leve = true
    const etat = prealablesDeValidation(cas({ aNouveaux: AVEC_LA_DETTE }))
    expect(lesBiensRepris(cas({ aNouveaux: AVEC_LA_DETTE }))).toEqual([['biens-repris-payes-apres-l-ouverture-retenus', true, 1]])
    const retenu = etat.prealables.find((p) => p.id === 'biens-repris-payes-apres-l-ouverture-retenus')!
    expect(retenu.message).toContain('« Écrire le paiement de la dette reprise »')
    expect(retenu.message).toContain('annuler ce rapprochement')
    expect(retenu.detail).toContain('le mouvement du 20/01/2025')
    expect(etat.validable).toBe(false)
  })
  it('drapeau levé, l’écriture du paiement exacte : plus rien ne se dit ; fausse, retenu de nouveau', () => {
    drapeauDeLaDette.leve = true
    expect(lesBiensRepris(cas({ aNouveaux: AVEC_LA_DETTE, ecritures: paiement(1200) }))).toEqual([])
    expect(lesBiensRepris(cas({ aNouveaux: AVEC_LA_DETTE, ecritures: paiement(1100) }))).toEqual([['biens-repris-payes-apres-l-ouverture-retenus', true, 1]])
    expect(lesBiensRepris(cas({ aNouveaux: AVEC_LA_DETTE, ecritures: paiement(1200, '512100') }))).toEqual([['biens-repris-payes-apres-l-ouverture-retenus', true, 1]])
  })
  it('drapeau levé, la reprise sans dette au compte du rôle : averti, le compte nommé — retenir enfermerait le dossier', () => {
    drapeauDeLaDette.leve = true
    expect(lesBiensRepris(cas())).toEqual([['biens-repris-payes-apres-l-ouverture', false, 1]])
    expect(prealable(cas(), 'biens-repris-payes-apres-l-ouverture')?.message).toContain(`(${DETTE})`)
    expect(prealablesDeValidation(cas()).validable).toBe(true)
  })

  // La borne de la dette rejugée (la relecture adverse du 25/12/2026, la troisième phrase du filet de la 131) : la balance reprise
  // baissée après le paiement — ou vidée de sa dette — et la base refuse la validation que l'écran offrait.
  const BAISSEE: ANouveau[] = AVEC_LA_DETTE.map((a) => (a.compte === DETTE ? { ...a, montant: 600 } : a))
  it('drapeau levé, le payé au-delà de la dette que la balance reprise porte : retenu, aux mots de la base', () => {
    drapeauDeLaDette.leve = true
    const etat = prealablesDeValidation(cas({ aNouveaux: BAISSEE, ecritures: paiement(1200) }))
    const retenu = etat.prealables.find((p) => p.id === 'paiements-hors-de-la-dette-reprise')
    expect([retenu?.bloquant, retenu?.nb]).toEqual([true, null])
    expect(retenu?.message).toBe(`L'exercice 2025 porte, au 31/12/2025, des paiements de la dette reprise au compte ${DETTE} pour ${formatMoney(1200)}, `
      + `hors de la dette que la balance reprise y porte (${formatMoney(600)}) : corriger la balance reprise (Informations), ou annuler le `
      + 'rapprochement du paiement en trop (Banque), avant la validation.')
    expect(etat.validable).toBe(false)
    expect(ids(cas({ aNouveaux: ouvertureReprise('2025-01-01'), ecritures: paiement(1200) }))).toContain('paiements-hors-de-la-dette-reprise')
  })
  it('drapeau levé, le payé dans la dette : rien ; drapeau baissé, rien non plus', () => {
    drapeauDeLaDette.leve = true
    expect(ids(cas({ aNouveaux: AVEC_LA_DETTE, ecritures: paiement(1200) }))).not.toContain('paiements-hors-de-la-dette-reprise')
    drapeauDeLaDette.leve = false
    expect(ids(cas({ aNouveaux: BAISSEE, ecritures: paiement(1200) }))).not.toContain('paiements-hors-de-la-dette-reprise')
  })
})

// EN ENGAGEMENT, LA PIÈCE D'UNE CATÉGORIE SANS COMPTE (relecture adverse de la préparée 75, son point 2 ; la question
// VALID-RAPP-Q4 au cabinet). La génération ne l'écrit pas (`piecesAComptabiliser`), ni sa charge ni son règlement : en trésorerie,
// la concordance de la 2035 la retient ; en engagement, aucun préalable ne la dit — `comptes-manquants` n'est qu'une attention de
// la Vue d'ensemble. Payée par un mouvement de l'exercice, la préparée 75 refuserait la validation que l'écran offre ; le relevé
// contrôlé du 31/12 la retiendrait aussi (`banque-au-releve-retenue`), sans nommer la pièce. Ce test dit l'état d'aujourd'hui.
describe('prealablesDeValidation — en engagement, la pièce d’une catégorie sans compte', () => {
  const engagement: ModeleComptable = { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
  // VALID-RAPP-Q4 (A), réponse du cabinet du 25/12/2026 : retenue, aux mots du point « comptes-manquants » ; en trésorerie, rien.
  it('la retient (VALID-RAPP-Q4 (A)), la catégorie nommée ; en trésorerie, rien ne change', () => {
    const etat = prealablesDeValidation(donnees({ modele: engagement, categories: [{ ...ACHATS, compte_comptable: null }], ecritures: [] }))
    expect(etat.prealables.filter((p) => p.bloquant).map((p) => [p.id, p.nb])).toEqual([['comptes-manquants-retenus', 1]])
    expect(etat.prealables[0].message).toContain('sans compte comptable')
    expect(etat.prealables[0].detail).toBe('Catégorie sans compte : « Achats ».')
    expect(etat.validable).toBe(false)
    expect(ids(donnees({ categories: [{ ...ACHATS, compte_comptable: null }] }))).not.toContain('comptes-manquants-retenus')
  })
  it('ne la retient pas pour une catégorie qui a son compte, ni pour la pièce d’un bien du registre', () => {
    expect(ids(donnees({ modele: engagement }))).not.toContain('comptes-manquants-retenus')
    const etat = prealablesDeValidation(donnees({ modele: engagement, categories: [{ ...ACHATS, compte_comptable: null }], ecritures: [],
      immobilisations: [bien('i1', { piece_id: 'p1', date_acquisition: '2025-03-12' })], natures: [MATERIEL] }))
    expect(etat.prealables.map((p) => p.id)).not.toContain('comptes-manquants-retenus')
  })
})

describe('prealablesDeValidation — un exercice tenu', () => {
  it('ne trouve rien à redire, et rend la numérotation que la validation enverra', () => {
    const etat = prealablesDeValidation(donnees())
    expect(etat.prealables).toEqual([])
    expect(etat.validable).toBe(true)
    expect(etat.numerotation!.lignes.map((l) => [l.ecriture.id, l.journal, l.numero])).toEqual([['e1', 'AC', 1], ['e2', 'AC', 1]])
  })

  // Une lecture partielle ne commande pas d'écriture, et une validation est l'écriture la plus définitive qui soit.
  it('s’arrête sur une lecture partielle, sans rien conclure d’autre', () => {
    const etat = prealablesDeValidation(donnees({ lectureIncomplete: 'pièces : 1 000 lues sur 1 200' }))
    expect(etat.prealables.map((p) => [p.id, p.bloquant])).toEqual([['lecture-partielle', true]])
    expect(etat.prealables[0].message).toContain('1 000 lues sur 1 200')
    expect(etat.numerotation).toBeNull()
    expect(etat.validable).toBe(false)
  })

  // PATIENT-FEC-Q1, le drapeau levé : la règle du tiers des pièces pas encore lue retient la validation, mais ce n'est pas une
  // lecture restée partielle — elle se lève seule au retour des comptes : ni « restée partielle », ni « Recharger la page ».
  it('dit la règle du tiers des pièces pas encore lue comme une attente, sans « Recharger la page »', () => {
    const etat = prealablesDeValidation(donnees({ lectureIncomplete: MOTIF_DU_TIERS_NON_LU }))
    expect(etat.prealables.map((p) => [p.id, p.bloquant])).toEqual([['lecture-partielle', true]])
    expect(etat.prealables[0].message).toBe(`La validation attend : ${phraseDuTiersNonLu(MOTIF_DU_TIERS_NON_LU)}`)
    expect(etat.validable).toBe(false)
  })
})

// L'OUVERTURE DE L'EXERCICE SUIVANT (ligne 34) : la validation l'écrit dans le même clic, et la numérotation de
// l'exercice reçoit les soldes que la validation précédente a reportés — la base exige qu'elle couvre exactement la
// reprise de l'exercice et ses soldes reportés.
describe('prealablesDeValidation — le report des soldes', () => {
  // L'exercice 2024 validé dont ces soldes sont le report : l'apport de l'exploitant, 1 000 € en banque face au 108, que
  // le report verse au capital individuel — l'ouverture de 2025 reprend ainsi sa clôture (O33-Q1).
  const EXERCICE_2024 = [
    ecriture('e-2024-1', { piece_id: null, date: '2024-01-02', compte: COMPTE_BANQUE, montant: 1000, statut: 'validee' }),
    ecriture('e-2024-2', { piece_id: null, date: '2024-01-02', compte: '108000', montant: 1000, sens: 'credit', statut: 'validee' }),
  ]
  const REPORTES = [
    reporte('s1', '2025-01-01', COMPTE_BANQUE, 'Banque', 'debit', 1000),
    reporte('s2', '2025-01-01', '101000', 'Capital individuel', 'credit', 1000),
    // Ceux qui ouvrent un autre exercice n'y entrent pas.
    reporte('s3', '2026-01-01', COMPTE_BANQUE, 'Banque', 'debit', 880),
  ]

  it('numérote les soldes reportés qui ouvrent l’exercice, et eux seuls, et les envoie à la base', () => {
    const etat = prealablesDeValidation(donnees({ anneesValidees: [2024], soldesReportes: REPORTES, ecritures: [E1, E2, ...EXERCICE_2024] }))
    expect(etat.prealables).toEqual([])
    expect(etat.numerotation!.aNouveaux.map((a) => a.aNouveau.id)).toEqual(['s2', 's1'])
    expect(etat.numerotation!.aNouveaux.every((a) => a.aNouveau.compte_origine === null)).toBe(true)
    expect(demandeDeValidation(etat.numerotation!, null).p_a_nouveaux).toEqual([
      { id: 's2', compte_lib: 'Capital individuel', ecriture_lib: 'À-nouveau Capital individuel' },
      { id: 's1', compte_lib: 'Banque', ecriture_lib: 'À-nouveau Banque' },
    ])
  })

  it('montre l’ouverture de l’exercice suivant : le résultat d’une entreprise individuelle au capital individuel', () => {
    const etat = prealablesDeValidation(donnees({ anneesValidees: [2024], soldesReportes: REPORTES }))
    expect(etat.report).toMatchObject({ exercice: 2025, date: '2026-01-01', source: 'Exercice 2025 validé', resultat: -120 })
    expect(etat.report!.soldes).toEqual([
      { compte: '101000', libelle: 'Capital individuel', sens: 'credit', montant: 880 },
      { compte: COMPTE_BANQUE, libelle: 'Banque', sens: 'debit', montant: 880 },
    ])
    // Sur une lecture partielle, rien n'est calculé.
    expect(prealablesDeValidation(donnees({ lectureIncomplete: 'x' })).report).toBeNull()
  })

  it('refuse un compte qui ne se reporterait pas, avec ses numéros', () => {
    const d = donnees({ categories: [{ ...ACHATS, compte_comptable: '801000' }], ecritures: [ecriture('e1', { compte: '801000' }), E2] })
    expect(prealable(d, 'report-hors-classes')).toMatchObject({ nb: 1, bloquant: true, cible: 'ecritures', detail: 'Comptes : 801000.' })
    expect(prealable(d, 'report-hors-classes')!.message).toContain("à la fin de l'exercice 2025 : il ne se reporterait pas")
    expect(ids(donnees())).not.toContain('report-hors-classes')
  })

  it('refuse une ouverture qui ne s’équilibre pas — sauf à côté d’une écriture déséquilibrée, qui en est la cause', () => {
    const seule = donnees({ anneesValidees: [2024], soldesReportes: [REPORTES[0]] })
    expect(prealable(seule, 'report-desequilibre')).toMatchObject({
      nb: null, bloquant: true, cible: 'ecritures', detail: auFormat('Écart de 1000,00 € entre les débits et les crédits.'),
      message: "Les soldes de l'exercice 2025 ne s'équilibrent pas, à-nouveaux compris : l'ouverture de l'exercice suivant ne peut pas s'écrire.",
    })
    const desequilibree = donnees({ ecritures: [E1, ecriture('e2', { compte: COMPTE_BANQUE, sens: 'credit', ligne_bancaire_id: 'l1', montant: 100 })] })
    expect(ids(desequilibree)).toContain('ecritures-desequilibrees')
    expect(ids(desequilibree)).not.toContain('report-desequilibre')
  })
})

// L'OUVERTURE DE L'EXERCICE CONFRONTÉE À LA CLÔTURE DU PRÉCÉDENT (O33-Q1, décision du cabinet du 18/10/2026) : la
// confrontation de l'onglet Bilan (lib/ouvertureConfrontee.ts), dont un écart retient la validation. 2024 validé, tenu dans
// l'application : l'apport de l'exploitant, 1 000 € en banque face au 108. Sa clôture, telle que le report la verse :
// 512000 1 000 D, 101000 1 000 C (le 108 au capital individuel, PCG, art. 1211-10). Les soldes reportés au 01/01/2025
// la reprennent, ou s'en écartent d'une façon choisie.
describe('prealablesDeValidation — l’ouverture confrontée à la clôture de l’exercice précédent', () => {
  const APPORT_2024 = [
    ecriture('a1', { piece_id: null, date: '2024-01-02', compte: COMPTE_BANQUE, montant: 1000, statut: 'validee' }),
    ecriture('a2', { piece_id: null, date: '2024-01-02', compte: '108000', montant: 1000, sens: 'credit', statut: 'validee' }),
  ]
  const ouvertPar = (soldes: [compte: string, sens: 'debit' | 'credit', montant: number][], o: Surcharges = {}) => donnees({
    anneesValidees: [2024], ecritures: [E1, E2, ...APPORT_2024],
    soldesReportes: soldes.map(([compte, sens, montant], i) => reporte(`s${i}`, '2025-01-01', compte, `Compte ${compte}`, sens, montant)),
    ...o,
  })
  const SUITE = "L'ouverture de 2025 est faite des soldes reportés à la validation de 2024, figés avec lui : l'écart ne vient pas "
    + "d'une saisie et ne se corrige pas dans l'application. Le signaler. Le détail, compte par compte, est dans l'onglet Bilan "
    + "de l'exercice 2025, à la ligne « Ouverture »."
  const message = (combien: string) => `L'ouverture de l'exercice 2025 ne reprend pas la clôture de 2024 : ${combien} en écart. `
    + "Le bilan d'ouverture doit correspondre au bilan de clôture de l'exercice précédent (code de commerce, art. L123-19 ; "
    + "PCG, art. 112-2) : l'exercice 2025 ne se valide pas sur cet écart."

  it('une ouverture qui reprend la clôture ne retient rien', () => {
    const etat = prealablesDeValidation(ouvertPar([[COMPTE_BANQUE, 'debit', 1000], ['101000', 'credit', 1000]]))
    expect(etat.prealables).toEqual([])
    expect(etat.validable).toBe(true)
  })

  it('un écart d’un centime retient la validation, et dit ses rubriques, leurs montants et leurs comptes', () => {
    const etat = prealablesDeValidation(ouvertPar([[COMPTE_BANQUE, 'debit', 1000.01], ['101000', 'credit', 1000.01]]))
    expect(etat.validable).toBe(false)
    expect(etat.prealables).toEqual([{
      id: 'ouverture-en-ecart', nb: null, cible: 'bilan', bloquant: true,
      message: message('2 comptes et 2 rubriques du bilan'),
      detail: `En écart : Disponibilités (actif), ouverture ${formatMoney(1000.01)}, clôture de 2024 ${formatMoney(1000)} (compte `
        + `512000) ; Capital social ou individuel (passif), ouverture ${formatMoney(1000.01)}, clôture de 2024 ${formatMoney(1000)} `
        + `(compte 101000). ${SUITE}`,
    }])
  })

  it('une rubrique dit tous ses comptes en écart, au pluriel', () => {
    // 512000 900 D et 530000 99,99 D, quand la clôture porte 1 000 € en banque et rien en caisse.
    const d = ouvertPar([[COMPTE_BANQUE, 'debit', 900], ['530000', 'debit', 99.99], ['101000', 'credit', 999.99]])
    expect(prealable(d, 'ouverture-en-ecart')).toMatchObject({
      message: message('3 comptes et 2 rubriques du bilan'),
      detail: `En écart : Disponibilités (actif), ouverture ${formatMoney(999.99)}, clôture de 2024 ${formatMoney(1000)} (comptes `
        + `512000, 530000) ; Capital social ou individuel (passif), ouverture ${formatMoney(999.99)}, clôture de 2024 `
        + `${formatMoney(1000)} (compte 101000). ${SUITE}`,
    })
  })

  it('un seul compte, une seule rubrique : au singulier', () => {
    const d = ouvertPar([[COMPTE_BANQUE, 'debit', 1000.01], ['101000', 'credit', 1000]])
    expect(prealable(d, 'ouverture-en-ecart')!.message).toBe(message('1 compte et 1 rubrique du bilan'))
  })

  it('deux écarts qui se compensent dans une rubrique : les comptes se disent à part, sans rubrique', () => {
    // Le 108 reporté tel quel au lieu du 101000 : le capital individuel concorde, les deux comptes non.
    const d = ouvertPar([[COMPTE_BANQUE, 'debit', 1000], ['108000', 'credit', 1000]])
    expect(prealable(d, 'ouverture-en-ecart')).toMatchObject({
      bloquant: true,
      message: message('2 comptes'),
      detail: `Comptes en écart dans des rubriques qui concordent, les écarts s'y compensant : 101000, 108000. ${SUITE}`,
    })
  })

  it('sans confrontation, rien ne se retient ni ne se dit : premier exercice, reprise, ouverture en attente', () => {
    // Le premier exercice du dossier : rien ne le précède dans l'application.
    expect(ids(donnees())).toEqual([])
    // 2025 s'ouvre par une balance reprise : 2024 est tenu dans le logiciel précédent (O33-Q2, plus tard).
    expect(ids(donnees({ aNouveaux: ouvertureReprise('2025-01-01') }))).toEqual([])
    // 2024 n'est pas validé : l'ouverture de 2025 l'attend, et l'ordre seul refuse.
    expect(ids(donnees({ anneesValidees: [2023], ecritures: [E1, E2, ...APPORT_2024] }))).toEqual(['ordre'])
    // 2024 ne s'établit pas — son ouverture attend 2023, que rien n'a validé : la confrontation n'a pas lieu, et le
    // préalable suit ce qu'elle dit.
    const avecDesEcrituresDe2023 = ouvertPar([[COMPTE_BANQUE, 'debit', 1], ['101000', 'credit', 1]], {
      ecritures: [E1, E2, ...APPORT_2024, ecriture('x1', { piece_id: null, date: '2023-05-01', statut: 'validee' })],
    })
    expect(ids(avecDesEcrituresDe2023)).not.toContain('ouverture-en-ecart')
  })

  it('sur une lecture partielle, ne confronte rien et retient la validation en disant pourquoi', () => {
    const etat = prealablesDeValidation(ouvertPar([[COMPTE_BANQUE, 'debit', 1000.01], ['101000', 'credit', 1000.01]], {
      lectureIncomplete: 'soldes reportés : 1 lu sur 2',
    }))
    expect(etat.prealables.map((p) => p.id)).toEqual(['lecture-partielle'])
    expect(etat.prealables[0].message).toContain('soldes reportés : 1 lu sur 2')
    expect(etat.validable).toBe(false)
  })
})

describe('prealablesDeValidation — ce que la base refusera, avec ses mots', () => {
  it('refuse un exercice en cours', () => {
    expect(prealable(donnees({ annee: 2026 }), 'exercice-en-cours')?.message).toBe("L'exercice 2026 n'est pas terminé : il se valide une fois clos.")
    // Le garde symétrique : l'exercice qui précède l'année en cours se valide.
    expect(ids(donnees({ annee: 2025, anneeCourante: 2026 }))).not.toContain('exercice-en-cours')
  })

  // `valider_exercice` refuse « Exercice invalide. » hors de 2000 à 2100 (et `exercices_valides_annee` le tient) ; rien ne borne
  // la date d'une pièce, d'un mouvement ni d'une écriture, et un exercice de 1999 se propose dès qu'une date mal lue y tombe
  // (`prochainExerciceAValider`). Après 2100, l'exercice est en cours : `exercice-en-cours` le dit déjà (28/11/2026).
  it('refuse un exercice hors de 2000 à 2100, aux mots de la base, et rien à ses bornes', () => {
    const avant = prealable(donnees({ annee: 1999, anneeCourante: 2026 }), 'exercice-hors-bornes')
    expect(avant?.message).toBe('Exercice invalide.')
    expect(avant?.bloquant).toBe(true)
    expect(avant?.detail).toContain('1999')
    expect(prealablesDeValidation(donnees({ annee: 1999, anneeCourante: 2026 })).validable).toBe(false)
    expect(ids(donnees({ annee: 2000, anneeCourante: 2026 }))).not.toContain('exercice-hors-bornes')
    expect(ids(donnees({ annee: 2101, anneeCourante: 2026 }))).toContain('exercice-hors-bornes')
    expect(ids(donnees({ annee: 2100, anneeCourante: 2101 }))).not.toContain('exercice-hors-bornes')
  })

  it('refuse un exercice déjà validé, ou pris hors de l’ordre', () => {
    expect(prealable(donnees({ anneesValidees: [2025] }), 'deja-valide')?.message).toBe("L'exercice 2025 est déjà validé, ou un exercice postérieur l'est.")
    expect(prealable(donnees({ anneesValidees: [2023] }), 'ordre')?.message).toBe("L'exercice 2024 n'est pas validé : les exercices se valident dans l'ordre.")
    // L'écran mène à l'exercice qui se valide d'abord.
    expect(prealable(donnees({ anneesValidees: [2023] }), 'ordre')?.exercice).toBe(2024)
    expect(ids(donnees({ anneesValidees: [2024] }))).toEqual([])
  })

  it('refuse un exercice des comptes repris, et fait valider d’abord celui des à-nouveaux', () => {
    expect(prealable(donnees({ aNouveaux: [aNouveau('2026-01-01')] }), 'avant-ouverture')?.message)
      .toBe("L'exercice 2025 précède l'ouverture du dossier : il est dans les comptes repris.")
    expect(prealable(donnees({ aNouveaux: [aNouveau('2024-01-01')] }), 'ouverture-d-abord')?.message)
      .toBe("L'exercice 2024 porte les à-nouveaux du dossier : il se valide d'abord.")
    expect(prealable(donnees({ aNouveaux: [aNouveau('2024-01-01')] }), 'ouverture-d-abord')?.exercice).toBe(2024)
    // Un exercice des comptes repris ne se valide pas : rien à quoi mener.
    expect(prealable(donnees({ aNouveaux: [aNouveau('2026-01-01')] }), 'avant-ouverture')?.exercice).toBeUndefined()
    // L'exercice des à-nouveaux validé, l'ouverture de 2025 en est le report (O33-Q1) : la reprise, que rien n'a mouvementée.
    expect(ids(donnees({
      aNouveaux: ouvertureReprise('2024-01-01'), anneesValidees: [2024],
      soldesReportes: [
        reporte('s1', '2025-01-01', COMPTE_BANQUE, 'Banque', 'debit', 1000),
        reporte('s2', '2025-01-01', '101000', 'Capital individuel', 'credit', 1000),
      ],
    }))).toEqual([])
  })

  it('refuse des écritures antérieures non validées — et, avant l’ouverture, dit de les retirer ou de les redater', () => {
    const ancienne = ecriture('e0', { piece_id: null, ligne_bancaire_id: null, date: '2024-06-01' })
    expect(prealable(donnees({ ecritures: [E1, E2, ancienne] }), 'ecritures-anterieures')?.message)
      .toBe("L'exercice 2024 porte des écritures qui ne sont pas validées : les exercices se valident dans l'ordre.")
    expect(prealable(donnees({ ecritures: [E1, E2, ancienne] }), 'ecritures-anterieures')?.exercice).toBe(2024)
    expect(prealable(donnees({ ecritures: [E1, E2, ancienne], aNouveaux: [aNouveau('2025-01-01')] }), 'ecritures-anterieures')?.message)
      .toBe("Des écritures antérieures à l'ouverture du dossier ne sont pas validées : cette période est dans les comptes repris, les retirer ou les redater avant la validation.")
    // Avant l'ouverture, aucun exercice ne se valide : on retire ou on redate, on ne mène nulle part.
    expect(prealable(donnees({ ecritures: [E1, E2, ancienne], aNouveaux: [aNouveau('2025-01-01')] }), 'ecritures-anterieures')?.exercice)
      .toBeUndefined()
  })

  it('refuse des mouvements à traiter jusqu’au 31 décembre, pas au-delà', () => {
    expect(prealable(donnees({ lignes: [L1, ligne('l9', { statut: 'non_rapprochee', date: '2025-12-31' })] }), 'mouvements-a-traiter')?.message)
      .toBe("L'exercice 2025 porte des mouvements bancaires à traiter : ils se traitent avant la validation.")
    expect(ids(donnees({ lignes: [L1, ligne('l9', { statut: 'non_rapprochee', date: '2026-01-01' })] }))).not.toContain('mouvements-a-traiter')
    expect(prealable(donnees({ lignes: [L1, ligne('l9', { statut: 'non_rapprochee', date: '2024-12-01' })], aNouveaux: [aNouveau('2025-01-01')] }), 'mouvements-a-traiter')?.message)
      .toBe("Des mouvements bancaires antérieurs à l'ouverture du dossier restent à traiter : les ignorer avant la validation.")
  })
})

// LE BOUTON D'UN PRÉALABLE MÈNE À L'EXERCICE OÙ SES ÉLÉMENTS SE VOIENT (relecture adverse des préalables, 12/12/2026) : Banque
// et Justificatifs filtrent sur l'exercice de l'en-tête, et ces préalables comptent au-delà de l'exercice validé — des
// mouvements de décembre 2024 avant une ouverture au 1er janvier 2025, une pièce sans date, une date impossible. Le bouton
// menait à l'onglet ouvert sur 2025, qui ne les montrait pas : le remède nommé ne montrait pas ce qu'il comptait.
describe('prealablesDeValidation — l’exercice où le remède se voit', () => {
  it('mouvements-a-traiter : l’exercice des mouvements comptés, s’il n’est pas celui de la validation', () => {
    const avant = donnees({ lignes: [L1, ligne('l9', { statut: 'non_rapprochee', date: '2024-12-01' })], aNouveaux: [aNouveau('2025-01-01')] })
    expect(prealable(avant, 'mouvements-a-traiter')?.exerciceDeLaCible).toBe(2024)
    const deux = donnees({ lignes: [L1, ligne('l8', { statut: 'non_rapprochee', date: '2024-12-01' }), ligne('l9', { statut: 'non_rapprochee', date: '2025-03-01' })] })
    expect(prealable(deux, 'mouvements-a-traiter')?.exerciceDeLaCible).toBe('toutes')
    // De l'exercice même : l'en-tête le montre déjà, rien ne change.
    const ici = donnees({ lignes: [L1, ligne('l9', { statut: 'non_rapprochee', date: '2025-12-31' })] })
    expect(prealable(ici, 'mouvements-a-traiter')?.exerciceDeLaCible).toBeUndefined()
  })

  it('pièces sans date et dates impossibles : toutes les années ; une pièce à valider payée par la caisse, son exercice', () => {
    expect(prealable(donnees({ piecesAValider: [piece('a1', { statut: 'a_valider', date_piece: null })] }), 'pieces-sans-date')?.exerciceDeLaCible)
      .toBe('toutes')
    expect(prealable(donnees({
      piecesAValider: [piece('a1', { statut: 'a_valider', date_piece: '2028-09-27', created_at: '2026-09-16T09:00:00Z' })],
    }), 'date-impossible')?.exerciceDeLaCible).toBe('toutes')
    expect(prealable(donnees({ piecesAValider: [piece('a1', { statut: 'a_valider', date_piece: '2025-11-02' })] }), 'pieces-a-valider')?.exerciceDeLaCible)
      .toBeUndefined()
  })
})

describe('prealablesDeValidation — la validation fige tout ce qui précède', () => {
  // Le garde symétrique de « avant l'ouverture » et « l'ouverture d'abord » : l'exercice qui porte les à-nouveaux
  // se valide, et sa numérotation les porte — eux seuls.
  it('valide l’exercice qui porte l’ouverture, à-nouveaux compris dans sa numérotation', () => {
    const etat = prealablesDeValidation(donnees({ aNouveaux: ouvertureReprise('2025-01-01') }))
    expect(etat.prealables).toEqual([])
    expect(etat.numerotation!.aNouveaux.map((a) => a.aNouveau.id)).toEqual(['an2', 'an1'])
    expect(prealablesDeValidation(donnees({ aNouveaux: [aNouveau('2024-01-01')], anneesValidees: [2024] })).numerotation!.aNouveaux).toEqual([])
  })

  it('ne retient pas une écriture antérieure déjà validée', () => {
    // Un achat de 2024 payé en 2024, validé ; l'ouverture de 2025 en est le report : la banque, et la perte au capital
    // individuel (O33-Q1).
    const ancienne = ecriture('e0', { piece_id: null, ligne_bancaire_id: null, date: '2024-06-01', statut: 'validee' })
    const banque = ecriture('e00', { piece_id: null, ligne_bancaire_id: null, date: '2024-06-01', statut: 'validee', compte: COMPTE_BANQUE, sens: 'credit' })
    const soldesReportes = [
      reporte('s1', '2025-01-01', COMPTE_BANQUE, 'Banque', 'credit', 120),
      reporte('s2', '2025-01-01', '101000', 'Capital individuel', 'debit', 120),
    ]
    expect(ids(donnees({ ecritures: [E1, E2, ancienne, banque], anneesValidees: [2024], soldesReportes }))).toEqual([])
  })

  // Sans ouverture ni exercice validé, valider 2025 figerait 2024 sans qu'il l'ait été.
  it('fait valider d’abord le premier exercice qui porte quelque chose', () => {
    const message = "L'exercice 2024 porte déjà des pièces, des mouvements ou des écritures : il se valide d'abord. Valider 2025 le figerait sans qu'il l'ait été."
    const actifs: Surcharges[] = [
      { piecesAValider: [piece('a0', { statut: 'a_valider', date_piece: '2024-11-02' })] },
      { piecesValidees: [P1, piece('p0', { date_piece: '2024-11-02', montant_ttc: 30 })] },
      { lignes: [L1, ligne('l0', { date: '2024-12-20', statut: 'ignoree', prelevement_personnel: true, montant: -400 })] },
      { cotisations: [echeance('c0', '2024-11-05', 300)] },
      { vehicules: [vehicule('v0', 2024, 1200)] },
      { immobilisations: [bien('i0', { date_acquisition: '2024-06-01' })], natures: [MATERIEL] },
    ]
    for (const o of actifs) expect(prealable(donnees(o), 'exercice-anterieur-d-abord')).toMatchObject({ message, exercice: 2024 })
    // Un mouvement ignoré n'est pas une activité, un véhicule sans kilomètre non plus ; une ouverture ou un exercice
    // validé fige déjà ce qui précède.
    expect(ids(donnees({ lignes: [L1, ligne('l0', { date: '2024-12-20', statut: 'ignoree' })] }))).toEqual([])
    expect(ids(donnees({ vehicules: [vehicule('v0', 2024, 0)] }))).toEqual([])
    expect(ids(donnees({ ...actifs[0], aNouveaux: [aNouveau('2025-01-01')] }))).not.toContain('exercice-anterieur-d-abord')
  })

  // Une pièce que la frontière coupe — sa facture dans l'exercice validé, son règlement dans celui qu'on valide — ne se
  // juge que sur sa part ouverte (lib/ecritures.ts) : la facture validée, sur l'ancien compte de sa catégorie, ne se
  // réécrira plus, et la dire « à régénérer » refuserait la validation pour toujours.
  it('ne juge une pièce coupée par l’exercice validé que sur sa part ouverte', () => {
    const engagement: ModeleComptable = { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
    const facture = piece('p1', { date_piece: '2025-12-20', created_at: '2025-12-21T09:00:00Z' })
    const janvier = ligne('l-jan', { date: '2026-01-05', piece_id: 'p1' })
    // Telles que la génération les écrit ; la facture a été validée avec 2025, son règlement est de 2026.
    const ecrites = lignesPourPiece('d1', facture, { compte: '606100', immobilisation: false }, false,
      paiementsDesPieces([janvier], [], [], []).get('p1') ?? [], engagement, banquesDuDossier({ etat: 'sans_objet' }, engagement.plan), PARTS_PERSONNELLES_ABSENTES)
      .map((l, i) => ecriture(`e${i}`, { ...l, ligne_bancaire_id: l.ligne_bancaire_id ?? null, statut: l.date <= '2025-12-31' ? 'validee' : 'proposee' }))
    expect(ecrites.map((e) => [e.date, e.compte, e.statut])).toEqual([
      ['2025-12-20', '606100', 'validee'], ['2025-12-20', '401000', 'validee'],
      ['2026-01-05', '401000', 'proposee'], ['2026-01-05', COMPTE_BANQUE, 'proposee'],
    ])
    // La catégorie est passée au 606300 depuis la validation : la facture validée reste sur l'ancien compte.
    const d = donnees({
      annee: 2026, anneeCourante: 2027, aujourdHui: '2027-03-15', anneesValidees: [2025], modele: engagement, piecesValidees: [facture],
      categories: [{ ...ACHATS, compte_comptable: '606300' }], lignes: [janvier], ecritures: ecrites,
      // L'ouverture de 2026, report de 2025 validé (O33-Q1) : la dette au fournisseur, et la perte d'une société au 129000.
      soldesReportes: [
        reporte('s1', '2026-01-01', '129000', 'Résultat de l’exercice (perte)', 'debit', 120),
        reporte('s2', '2026-01-01', '401000', 'Fournisseurs', 'credit', 120),
      ],
    })
    expect(ids(d)).toEqual([])
    // En engagement aussi, l'ouverture se confronte : sans ses soldes reportés, elle ne reprend pas la clôture de 2025.
    expect(ids({ ...d, soldesReportes: [] })).toEqual(['ouverture-en-ecart'])
    // Son règlement manque — le mouvement rapproché, l'écriture pas encore là : la part ouverte le dit.
    expect(ids({ ...d, ecritures: ecrites.filter((e) => e.date <= '2025-12-31') })).toContain('desynchronisees')
  })

  it('ne le répète pas quand les écritures antérieures l’ont déjà nommé', () => {
    const ancienne = ecriture('e0', { piece_id: 'p0', date: '2024-11-02', montant: 30 })
    const etat = ids(donnees({ piecesValidees: [P1, piece('p0', { date_piece: '2024-11-02', montant_ttc: 30 })], ecritures: [E1, E2, ancienne] }))
    expect(etat).toContain('ecritures-anterieures')
    expect(etat).not.toContain('exercice-anterieur-d-abord')
  })
})

// L'exercice que les préalables d'ordre réclament, que Clôture propose même quand rien d'autre ne l'y ferait paraître.
describe('prochainExerciceAValider', () => {
  it('rend l’exercice qui suit le dernier validé, tant qu’il est terminé', () => {
    expect(prochainExerciceAValider(donnees({ anneesValidees: [2023] }))).toBe(2024)
    expect(prochainExerciceAValider(donnees({ anneesValidees: [2024, 2023] }))).toBe(2025)
    expect(prochainExerciceAValider(donnees({ anneesValidees: [2025] }))).toBeNull()
  })

  it('sans validation, rend l’exercice de l’ouverture d’un dossier repris', () => {
    expect(prochainExerciceAValider(donnees({ aNouveaux: [aNouveau('2024-01-01')] }))).toBe(2024)
    expect(prochainExerciceAValider(donnees({ aNouveaux: [aNouveau('2026-01-01')] }))).toBeNull()
    // L'ouverture l'emporte sur une activité antérieure : cette période est dans les comptes repris.
    expect(prochainExerciceAValider(donnees({ aNouveaux: [aNouveau('2025-01-01')], cotisations: [echeance('c0', '2023-11-05', 300)] }))).toBe(2025)
  })

  // Une année qui ne porte qu'une échéance de cotisation, un forfait ou la mise en service d'un bien n'est pas dans la
  // liste des exercices de l'en-tête : c'est pourquoi Clôture la propose elle-même.
  it('sans ouverture ni validation, rend le premier exercice qui porte quelque chose', () => {
    expect(prochainExerciceAValider(donnees())).toBe(2025)
    expect(prochainExerciceAValider(donnees({ cotisations: [echeance('c0', '2023-11-05', 300)] }))).toBe(2023)
    expect(prochainExerciceAValider(donnees({ vehicules: [vehicule('v0', 2022, 800)] }))).toBe(2022)
    expect(prochainExerciceAValider(donnees({
      immobilisations: [bien('i0', { date_acquisition: '2023-12-20', date_mise_en_service: '2024-01-15' })],
    }))).toBe(2024)
    // Un mouvement ignoré n'est pas une activité.
    expect(prochainExerciceAValider(donnees({ lignes: [L1, ligne('l0', { date: '2023-12-20', statut: 'ignoree' })] }))).toBe(2025)
  })

  // Une échéance compte au prélèvement qui la paie, comme dans la 2035 et le FEC : prélevée l'exercice suivant, elle ne
  // fait pas de son échéance un exercice à valider.
  it('date une échéance de cotisation au prélèvement qui la paie', () => {
    const prelevee = { cotisations: [echeance('c0', '2024-12-05', 300)], lignes: [L1, ligne('l0', { date: '2025-01-06', montant: -300, cotisation_id: 'c0' })] }
    expect(prochainExerciceAValider(donnees(prelevee))).toBe(2025)
    expect(ids(donnees(prelevee))).not.toContain('exercice-anterieur-d-abord')
    // Le garde symétrique : sans prélèvement, elle compte à son échéance.
    expect(prochainExerciceAValider(donnees({ cotisations: [echeance('c0', '2024-12-05', 300)] }))).toBe(2024)
  })

  it('ne rend rien quand rien n’est à valider, ou que tout est dans l’exercice en cours', () => {
    expect(prochainExerciceAValider(donnees({ piecesValidees: [], ecritures: [], lignes: [] }))).toBeNull()
    expect(prochainExerciceAValider(donnees({
      piecesValidees: [piece('p1', { date_piece: '2026-02-01' })], lignes: [ligne('l1', { piece_id: 'p1', date: '2026-02-03' })],
      ecritures: [ecriture('e1', { date: '2026-02-03' })],
    }))).toBeNull()
  })
})

describe('prealablesDeValidation — ce qui resterait en suspens', () => {
  it('refuse une pièce à valider de l’exercice, pas celle d’un autre ni celle des comptes repris', () => {
    expect(prealable(donnees({ piecesAValider: [piece('a1', { statut: 'a_valider', date_piece: '2025-11-02' })] }), 'pieces-a-valider')?.nb).toBe(1)
    expect(ids(donnees({ piecesAValider: [piece('a1', { statut: 'a_valider', date_piece: '2026-01-02' })] }))).not.toContain('pieces-a-valider')
    expect(ids(donnees({
      piecesAValider: [piece('a1', { statut: 'a_valider', date_piece: '2025-01-02' })], aNouveaux: [aNouveau('2025-06-01')],
    }))).not.toContain('pieces-a-valider')
  })

  // VALID-RAPP-Q2 (25/12/2026) : une pièce validée, rapprochée d'un mouvement de 2025 avant que ses écritures ne soient générées,
  // puis remise « à valider » et redatée de 2026 depuis sa fiche (« Enregistrer sans valider »). Rien ne la retenait : la 2035
  // de 2025 ne compte pas une pièce à valider, aucune écriture ne la contredit, `pieces-a-valider` ne regardait que sa date ;
  // 2025 validé, sa charge, payée en 2025, ne comptait plus dans aucune 2035. Elle retient comme la pièce à valider qu'un paiement
  // par la caisse cite : par la date de son paiement par le relevé (un rapprochement ou la part d'un virement groupé).
  it('pieces-a-valider : la pièce à valider qu’un mouvement de l’exercice paie, quelle que soit sa date (VALID-RAPP-Q2)', () => {
    const REMISE = piece('p1', { statut: 'a_valider', date_piece: '2026-01-10', created_at: '2026-01-12T09:00:00Z' })
    const d = donnees({ piecesValidees: [], piecesAValider: [REMISE], ecritures: [] })
    const p = prealable(d, 'pieces-a-valider')!
    expect([p.nb, p.bloquant, p.cible, p.exerciceDeLaCible]).toEqual([1, true, 'pieces', 2026])
    expect(p.message).toMatch(/ou payée par le relevé dans cet exercice/)
    expect(p.detail).toMatch(/^Payée par le relevé : une pièce du 10\/01\/2026, payée le 12\/03\/2025 \(120,00\s€\)/)
    expect(prealablesDeValidation(d).validable).toBe(false)
    // La part d'un virement groupé de 2025 aussi.
    const groupe = donnees({
      piecesValidees: [], piecesAValider: [REMISE], ecritures: [],
      lignes: [ligne('l1', { reglement_groupe: true })], reglements: [{ ligne_bancaire_id: 'l1', piece_id: 'p1', montant: -120 } as ReglementGroupe],
    })
    expect(prealable(groupe, 'pieces-a-valider')?.nb).toBe(1)
    // Payée dans l'exercice suivant, ou par un mouvement qui ne la rapproche plus : la validation de 2025 ne l'attend pas.
    expect(ids(donnees({ piecesValidees: [], piecesAValider: [REMISE], ecritures: [], lignes: [ligne('l1', { piece_id: 'p1', date: '2026-01-15' })] })))
      .not.toContain('pieces-a-valider')
    expect(ids(donnees({ piecesValidees: [], piecesAValider: [REMISE], ecritures: [], lignes: [ligne('l1', { piece_id: 'p1', statut: 'non_rapprochee' })] })))
      .not.toContain('pieces-a-valider')
    // Payée puis rejetée dans l'exercice (le rejet d'un prélèvement, `paiementNet`, 25/12/2026) : plus rien ne la paie, rien ne
    // retient ; payée deux fois, une rejetée, le net la paie encore.
    const PAYE = ligne('l1', { piece_id: 'p1' })
    const REJET = ligne('l2', { piece_id: 'p1', date: '2025-04-02', libelle: 'REJET PRLV FOURNISSEUR', montant: 120 })
    expect(ids(donnees({ piecesValidees: [], piecesAValider: [REMISE], ecritures: [], lignes: [PAYE, REJET] }))).not.toContain('pieces-a-valider')
    const reprise = donnees({ piecesValidees: [], piecesAValider: [REMISE], ecritures: [], lignes: [PAYE, REJET, ligne('l3', { piece_id: 'p1', date: '2025-04-20' })] })
    expect(prealable(reprise, 'pieces-a-valider')?.nb).toBe(1)
    // Le rejet en 2026 ne défait pas, dans 2025, le paiement de 2025.
    expect(prealable(donnees({ piecesValidees: [], piecesAValider: [REMISE], ecritures: [], lignes: [PAYE, { ...REJET, date: '2026-01-20' }] }), 'pieces-a-valider')?.nb).toBe(1)
    // Datée de l'exercice et payée dans l'exercice : comptée une fois, sous la phrase d'hier.
    const datee = donnees({ piecesValidees: [], piecesAValider: [piece('p1', { statut: 'a_valider' })], ecritures: [] })
    expect(prealable(datee, 'pieces-a-valider')?.nb).toBe(1)
    expect(prealable(datee, 'pieces-a-valider')?.message).not.toMatch(/relevé/)
  })

  it('pieces-a-valider : une vente à valider encaissée dans l’exercice ne dit ni « payée » ni « sa charge » (VALID-RAPP-Q2)', () => {
    const VENTE = piece('p1', { statut: 'a_valider', type_piece: 'vente', date_piece: '2026-01-10', created_at: '2026-01-12T09:00:00Z' })
    const d = donnees({ piecesValidees: [], piecesAValider: [VENTE], ecritures: [], lignes: [ligne('l1', { piece_id: 'p1', montant: 120 })] })
    const p = prealable(d, 'pieces-a-valider')!
    expect(p.detail).toMatch(/^Par le relevé : une pièce du 10\/01\/2026, encaissée le 12\/03\/2025 \(120,00\s€\)\./)
    expect(p.detail).toContain('sa recette ne compte dans aucune 2035 : validée, elle compte à la date de son encaissement')
    expect(p.detail).not.toMatch(/payée|sa charge/i)
  })

  it('pieces-a-valider : un rejet seul dans l’exercice défait le paiement, il ne paie pas (VALID-RAPP-Q2)', () => {
    const REMISE = piece('p1', { statut: 'a_valider', date_piece: '2026-01-10', created_at: '2026-01-12T09:00:00Z' })
    const rejet = ligne('l2', { piece_id: 'p1', date: '2025-04-02', libelle: 'REJET PRLV FOURNISSEUR', montant: 120 })
    const p = prealable(donnees({ piecesValidees: [], piecesAValider: [REMISE], ecritures: [], lignes: [rejet] }), 'pieces-a-valider')!
    expect(p.nb).toBe(1)
    expect(p.message).toContain('ou citée par un mouvement du relevé de cet exercice')
    expect(p.detail).toMatch(/^Par le relevé : une pièce du 10\/01\/2026, un mouvement du 02\/04\/2025 \(120,00\s€\) y défait son paiement\./)
    expect(p.detail).not.toMatch(/payée le|sa charge/)
  })

  it('refuse une pièce sans date et une date impossible, qui peuvent appartenir à l’exercice', () => {
    expect(prealable(donnees({ piecesAValider: [piece('a1', { statut: 'a_valider', date_piece: null })] }), 'pieces-sans-date')?.nb).toBe(1)
    expect(prealable(donnees({
      piecesAValider: [piece('a1', { statut: 'a_valider', date_piece: '2028-09-27', created_at: '2026-09-16T09:00:00Z' })],
    }), 'date-impossible')?.nb).toBe(1)
  })
})

describe('prealablesDeValidation — la numérotation et la 2035', () => {
  // Le cas courant en trésorerie : une facture dont le paiement n'est pas rapproché a sa charge sans sa banque.
  it('nomme l’écriture déséquilibrée et son écart, et renvoie à Banque', () => {
    const p = prealable(donnees({ lignes: [ligne('l1', { statut: 'non_rapprochee', date: '2026-01-05' })], ecritures: [ecriture('e1', { date: '2025-03-10' })] }), 'ecritures-desequilibrees')
    expect(p).toMatchObject({ nb: 1, cible: 'banque', bloquant: true, detail: auFormat('20250310-aaaaaaaa (écart de 120,00 €)') })
  })

  it('refuse une écriture que rien ne rattache, et l’écart qu’elle fait avec la 2035', () => {
    const orpheline = ecriture('o1', { piece_id: null, date: '2025-08-01', montant: 19.99 })
    expect(ids(donnees({ ecritures: [E1, E2, orpheline] }))).toEqual(expect.arrayContaining(['ecritures-orphelines', 'concordance']))
  })

  it('refuse une pièce que la 2035 ne compte pas', () => {
    const sansCategorie = piece('p2', { categorie_id: null, date_piece: '2025-05-02', montant_ttc: 40 })
    const etat = ids(donnees({ piecesValidees: [P1, sansCategorie] }))
    expect(etat).toEqual(expect.arrayContaining(['sans-categorie', 'exclusions-2035']))
  })

  // LES FRAIS D'UN MOUVEMENT D'ENCAISSEMENTS SANS POSTE (ligne 28.65, VF4C3-Q1) : un trou dans la 2035, comme une pièce sans
  // poste — refusé sous le même préalable.
  it('refuse les frais d’un mouvement d’encaissements que la 2035 ne range sur aucune ligne', () => {
    const d = donnees()
    const frais = { ligneBancaireId: 'm1', date: '2025-06-10', libelle: 'VIR CLIENT FICTIF', compte: '627000', centimes: 200 }
    const avecFrais = { ...d, declaration: { ...d.declaration!, exclusions: { ...d.declaration!.exclusions, fraisSansPoste: [{ frais, categorie: null }] } } }
    expect(prealable(d, 'exclusions-2035')).toBeUndefined()
    expect(prealable(avecFrais, 'exclusions-2035')).toMatchObject({ nb: 1, cible: 'cloture', bloquant: true })
  })

  it('refuse une pièce validée de l’exercice que rien n’a encore écrite', () => {
    expect(prealable(donnees({ ecritures: [] }), 'ecritures-a-generer')?.nb).toBe(1)
  })

  // LA PIÈCE CITÉE PAR UNE FACTURE REPRISE (étape A8c4) : en trésorerie, jamais payée, elle ne s'écrit pas — le registre de sa
  // facture reprise règle son reste —, et n'attend donc aucune écriture ; citée, elle ne bloque plus.
  it('n’attend aucune écriture d’une pièce citée par une facture reprise et jamais payée ; la même, non citée, attend son paiement', () => {
    const citee = piece('p9', { date_piece: '2025-11-20', montant_ttc: 100 })
    const avec = (piecesCitees: ReadonlySet<string> | null) => donnees({ piecesValidees: [P1, citee], piecesCitees })
    // Non citée et jamais payée, elle attend son paiement (DEMO2-Q4) : « Générer » ne l'écrit pas, et la validation la retient
    // sous ce nom-là — jamais « à générer », qui enverrait au bouton pour rien.
    expect(prealable(avec(AUCUNE_PIECE_CITEE), 'pieces-en-attente-de-paiement')).toMatchObject({ nb: 1, cible: 'banque', bloquant: true })
    expect(ids(avec(AUCUNE_PIECE_CITEE))).not.toContain('ecritures-a-generer')
    expect(ids(avec(new Set(['p9'])))).not.toContain('ecritures-a-generer')
    expect(ids(avec(new Set(['p9'])))).not.toContain('pieces-en-attente-de-paiement')
    // Non lues : la validation se suspend, jamais une liste vide devinée.
    expect(ids(avec(null))).toContain('lecture-partielle')
  })

  // En trésorerie une pièce compte à son PAIEMENT : réglée l'année suivante, elle s'écrira l'année suivante, et ne
  // retient pas cet exercice. En engagement, sa facture s'écrit à sa date.
  it('ramène une pièce à l’exercice où elle s’écrit, selon le modèle', () => {
    const decembre = piece('p2', { date_piece: '2025-12-20', montant_ttc: 60 })
    const janvier = ligne('l2', { piece_id: 'p2', date: '2026-01-05', montant: -60 })
    expect(ids(donnees({ piecesValidees: [P1, decembre], lignes: [L1, janvier] }))).not.toContain('ecritures-a-generer')
    expect(ids(donnees({
      modele: { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }, piecesValidees: [decembre], lignes: [janvier], ecritures: [],
    }))).toContain('ecritures-a-generer')
  })
})

describe('prealablesDeValidation — les anomalies, ramenées à l’exercice', () => {
  const virement = (id: string, date: string) => ligne(id, { date, montant: -500, statut: 'ignoree', prelevement_personnel: true, piece_id: null })

  it('refuse un virement personnel de l’exercice sans écriture, pas celui de l’exercice suivant', () => {
    expect(prealable(donnees({ lignes: [L1, virement('v1', '2025-07-01')] }), 'virements-sans-ecriture')?.nb).toBe(1)
    expect(ids(donnees({ lignes: [L1, virement('v1', '2026-02-01')] }))).not.toContain('virements-sans-ecriture')
  })

  it('refuse une écriture à régénérer de l’exercice', () => {
    expect(prealable(donnees({ piecesValidees: [{ ...P1, montant_ttc: 130 }] }), 'desynchronisees')?.nb).toBe(1)
  })

  it('bloque sur un contrôle qu’on n’a pas pu lire, au lieu de le croire muet', () => {
    expect(ids(donnees({ controlesReleves: null, doublonsTexte: null }))).toEqual(expect.arrayContaining(['releves-inconnus', 'doublons-inconnus']))
  })

  it('refuse un relevé qui ne boucle pas sur l’exercice, ou dont on ignore la période', () => {
    const releve = (o: Partial<ControleReleveBancaire>): ControleReleveBancaire => ({
      id: 'r1', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', source_fichier: 'releve.pdf', solde_initial: 0, solde_final: 0, somme_mouvements: 50, ecart: 50,
      coherent: false, periode_debut: '2025-03-01', periode_fin: '2025-03-31', created_at: '2025-04-01T00:00:00Z', ...o,
    })
    expect(prealable(donnees({ controlesReleves: [releve({})] }), 'releve-incoherent')?.nb).toBe(1)
    expect(prealable(donnees({ controlesReleves: [releve({ periode_debut: null, periode_fin: null })] }), 'releve-incoherent')?.nb).toBe(1)
    expect(ids(donnees({ controlesReleves: [releve({ periode_debut: '2026-03-01', periode_fin: '2026-03-31' })] }))).not.toContain('releve-incoherent')
    expect(ids(donnees({ controlesReleves: [releve({ coherent: true })] }))).not.toContain('releve-incoherent')
  })

  it('avertit sans refuser d’une échéance d’emprunt de l’exercice que rien ne paie', () => {
    const pret: Emprunt = {
      id: 'emp1', dossier_id: 'd1', nom: 'Prêt cabinet', organisme_preteur: null, capital_initial: 12000, taux_annuel: 3,
      date_debut: '2025-01-05', duree_mois: 60, created_at: '2025-01-01T00:00:00Z', updated_at: '2025-01-01T00:00:00Z',
    }
    const etat = prealablesDeValidation(donnees({ emprunts: [pret], lignes: [L1, ligne('l8', { date: '2025-12-20', statut: 'ignoree' })] }))
    const avertissement = etat.prealables.find((p) => p.id === 'echeances-emprunt-non-rapprochees')
    expect(avertissement?.bloquant).toBe(false)
    expect(avertissement!.nb).toBeGreaterThan(0)
    expect(etat.validable).toBe(true)
  })
})

// LES MOUVEMENTS IGNORÉS DE L'EXERCICE (lib/controles.ts) ne sont écrits nulle part : juste pour un doublon, faux pour un
// mouvement réel. Rien ne les distingue : un avertissement, qui dit ce qu'ils emportent, jamais un refus.
describe('prealablesDeValidation — les mouvements ignorés', () => {
  const ignore = (id: string, date: string, montant: number, o: Partial<LigneBancaire> = {}) =>
    ligne(id, { date, montant, statut: 'ignoree', ...o })

  it('avertit sans refuser, et dit ce qu’ils emportent', () => {
    const etat = prealablesDeValidation(donnees({ lignes: [L1, ignore('l8', '2025-12-20', -45), ignore('l9', '2025-11-02', 300)] }))
    const avertissement = etat.prealables.find((p) => p.id === 'mouvements-ignores')
    expect(avertissement?.bloquant).toBe(false)
    expect(avertissement?.nb).toBe(2)
    expect(avertissement?.detail).toMatch(/^300,00\s€ encaissés et 45,00\s€ payés\. Dans Banque, filtre « Ignorés »\.$/)
    expect(etat.validable).toBe(true)
  })

  it('ne compte ni un mouvement ignoré d’un autre exercice, ni un virement personnel', () => {
    expect(ids(donnees({ lignes: [L1, ignore('l8', '2026-01-20', -45)] }))).not.toContain('mouvements-ignores')
    expect(ids(donnees({ lignes: [L1, ignore('l8', '2024-12-20', -45)], anneesValidees: [2024] }))).not.toContain('mouvements-ignores')
    const etat = prealablesDeValidation(donnees({ lignes: [L1, ignore('l8', '2025-06-20', -45, { prelevement_personnel: true })] }))
    expect(etat.prealables.map((p) => p.id)).not.toContain('mouvements-ignores')
  })
})

// LA TVA LIQUIDÉE (lib/liquidationTva.ts) : une écriture de liquidation ou de paiement qui suit sa déclaration se valide ;
// une période de l'exercice qu'aucune déclaration ne couvre se dit, sans refuser — une CA12, ou une déclaration faite
// ailleurs, ne passe pas par l'application.
describe('prealablesDeValidation — la TVA liquidée', () => {
  const Q = (n: number) => [`2025-${String(3 * n - 2).padStart(2, '0')}-01`, `2025-${String(3 * n).padStart(2, '0')}-${n === 1 || n === 4 ? 31 : 30}`] as const
  const trimestres = [1, 2, 3, 4].map((n) => declarationTva(`q${n}`, ...Q(n)))

  it('valide une liquidation et un paiement écrits comme la base les écrit', () => {
    const q1 = declarationTva('q1', ...Q(1), { tva_declaree: 79, tva_collectee: 100.40, tva_deductible: 20.60, cases: {
      l16: 100, l20: 21, l23: 21, l28: 79, l32: 79,
    } })
    const liquidation = [
      ecriture('lq1', { piece_id: null, declaration_tva_id: 'q1', date: '2025-03-31', compte: '445710', montant: 100.40 }),
      ecriture('lq2', { piece_id: null, declaration_tva_id: 'q1', date: '2025-03-31', compte: '445660', sens: 'credit', montant: 20.60 }),
      ecriture('lq3', { piece_id: null, declaration_tva_id: 'q1', date: '2025-03-31', compte: '445510', sens: 'credit', montant: 79 }),
      // L'arrondi à l'euro de la CA3 : un produit de l'exercice, que la 2035 compte en « Gains divers ».
      ecriture('lq4', { piece_id: null, declaration_tva_id: 'q1', date: '2025-03-31', compte: '758000', sens: 'credit', montant: 0.80 }),
    ]
    const prelevement = ligne('lt', { date: '2025-04-20', montant: -79, declaration_tva_id: 'q1' })
    const paiement = [
      ecriture('pt1', { piece_id: null, ligne_bancaire_id: 'lt', date: '2025-04-20', compte: COMPTE_BANQUE, sens: 'credit', montant: 79 }),
      ecriture('pt2', { piece_id: null, ligne_bancaire_id: 'lt', date: '2025-04-20', compte: '445510', montant: 79 }),
    ]
    const d = donnees({ declarationsTva: [q1], lignes: [L1, prelevement], ecritures: [E1, E2, ...liquidation, ...paiement] })
    const etat = prealablesDeValidation(d)
    expect(etat.prealables).toEqual([])
    // La liquidation au journal des opérations diverses, le paiement à celui de banque : rien d'orphelin.
    expect(etat.numerotation!.horsFec).toEqual([])
    // Le garde symétrique : un montant qui ne suit plus se refuse, d'un côté comme de l'autre.
    const faussee = (id: string, montant: number) => (e: EcritureBrouillon) => (e.id === id ? { ...e, montant } : e)
    expect(ids({ ...d, ecritures: d.ecritures.map(faussee('lq3', 80)).map(faussee('lq1', 101.40)) })).toContain('liquidations-tva-perimees')
    expect(ids({ ...d, ecritures: d.ecritures.map(faussee('pt1', 80)).map(faussee('pt2', 80)) })).toContain('paiements-tva-perimes')
  })

  it('ne juge plus une liquidation ni un paiement qu’un exercice validé a figés', () => {
    const q4 = declarationTva('q4', ...Q(4), { tva_declaree: 200, tva_collectee: 200, cases: { l16: 200, l28: 200, l32: 200 } })
    const janvier = ligne('lt', { date: '2026-01-20', montant: -200, declaration_tva_id: 'q4' })
    // L'exercice 2025 validé : sa liquidation ne se réécrit plus ; le paiement de janvier, lui, se juge en 2026.
    const d = donnees({ annee: 2026, anneeCourante: 2027, aujourdHui: '2027-03-15', anneesValidees: [2025], declarationsTva: [q4], piecesValidees: [], lignes: [janvier], ecritures: [] })
    expect(ids(d)).not.toContain('liquidations-tva-perimees')
    expect(ids(d)).toContain('paiements-tva-perimes')
  })

  it('avertit, sans refuser, d’une période de l’exercice qu’aucune déclaration ne couvre', () => {
    const etat = prealablesDeValidation(donnees({ assujettiTva: true, declarationsTva: trimestres.slice(0, 3) }))
    const p = etat.prealables.find((x) => x.id === 'periodes-tva-non-declarees')
    expect(p).toMatchObject({ nb: 1, bloquant: false, cible: 'tva', detail: '4e trimestre 2025' })
    expect(etat.validable).toBe(true)
    // Toutes les périodes déclarées : rien à dire.
    expect(ids(donnees({ assujettiTva: true, declarationsTva: trimestres }))).not.toContain('periodes-tva-non-declarees')
    // Les mois d'une autre périodicité couvrent aussi : trois mois déclarés font un trimestre.
    const mois = ['10', '11', '12'].map((m) => declarationTva(`m${m}`, `2025-${m}-01`, `2025-${m}-${m === '11' ? 30 : 31}`))
    expect(ids(donnees({ assujettiTva: true, declarationsTva: [...trimestres.slice(0, 3), ...mois] }))).not.toContain('periodes-tva-non-declarees')
  })

  it('nomme chaque mois sans déclaration, en mensuelle', () => {
    const p = prealable(donnees({ assujettiTva: true, periodiciteTva: 'mensuelle', declarationsTva: trimestres.slice(0, 3) }), 'periodes-tva-non-declarees')
    expect(p).toMatchObject({ nb: 3, detail: 'octobre 2025, novembre 2025, décembre 2025' })
  })

  it('se tait sur un dossier qui ne déclare pas de TVA, et sur un exercice en cours', () => {
    expect(ids(donnees({ declarationsTva: [] }))).not.toContain('periodes-tva-non-declarees')
    expect(ids(donnees({ assujettiTva: true, annee: 2026, anneeCourante: 2026 }))).not.toContain('periodes-tva-non-declarees')
  })
})

// CHAQUE CONTRÔLE REPRIS DE LA CHECKLIST, sur un défaut construit pour lui : il se déclenche quand le défaut est
// dans l'exercice, et se tait quand le même défaut est dans l'exercice suivant — que la validation ne fige pas.
// Sans le premier cas, un contrôle débranché laisserait figer un défaut ; sans le second, un contrôle qui compte
// tout le dossier refuserait un exercice juste.
// LA CAISSE (ligne 26.6, étape C3b) : les fabriques de ses cas, ici et plus bas. L'écriture d'une opération est celle que la
// base compose (`ecritureDeLOperation`), telle qu'elle arrive au brouillon. Des jeux FICTIFS.
const MODELE_CAISSE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
const operationDeCaisse = (o: Partial<OperationCaisse>): OperationCaisse => ({
  id: 'o', dossier_id: 'd1', genre: 'apport', date: '2025-03-02', montant: 50, categorie_id: null, taux_tva: null,
  encaissements_du_jour: null, piece_id: null, origine: 'cabinet', remplace_id: null, cree_le: '2025-03-02T18:00:00Z',
  cree_par: null, retire_le: null, retire_par: null, ...o,
})
const HONORAIRES_CAISSE: Categorie = { ...ACHATS, id: 'k-hono', code: 'honoraires', libelle: 'Honoraires', compte_comptable: '706000', poste_2035: 'Recettes encaissées y compris les remboursements de frais' }
// L'écriture que la base compose pour l'opération, telle qu'elle arrive au brouillon.
const lignesDeLaCaisse = (o: OperationCaisse): EcritureBrouillon[] => ecritureDeLOperation({
  genre: o.genre as 'apport', date: o.date, montant: o.montant, taux_tva: null,
  categorie: o.categorie_id ? { libelle: HONORAIRES_CAISSE.libelle, compte_comptable: HONORAIRES_CAISSE.compte_comptable } : null,
}, MODELE_CAISSE).map((l, i) => ecriture(`${o.id}-${i}`, {
  piece_id: null, date: o.date, compte: l.compte, sens: l.sens, montant: l.montant, libelle: l.libelle, operation_caisse_id: o.id,
}))
const APPORT = operationDeCaisse({ id: 'a1', date: '2025-03-02', montant: 50 })
const PRELEVEMENT = operationDeCaisse({ id: 'p1', genre: 'prelevement', date: '2025-03-05', montant: 30 })
const caisseLue = (operations: OperationCaisse[]): OperationsDeCaisse => ({ etat: 'lue', dossierId: 'd1', operations })

describe('prealablesDeValidation — chaque contrôle repris, ramené à l’exercice', () => {
  // Le drapeau du paiement, que le cas `caisse-paiements-a-retirer` lève (l'état du jour de la migration) : remis ici.
  afterEach(() => { drapeauDuPaiement.leve = null })
  const D = (a: number, mmjj: string) => `${a}-${mmjj}`
  const cas: [string, (a: number) => Surcharges][] = [
    ['sans-categorie', (a) => ({ piecesValidees: [P1, piece('p2', { categorie_id: null, date_piece: D(a, '05-02'), montant_ttc: 40 })] })],
    ['devise-non-convertie', (a) => ({ piecesValidees: [P1, piece('p2', { devise: 'USD', montant_devise: 24, date_piece: D(a, '05-02') })] })],
    ['tva-impossible', (a) => ({ piecesValidees: [P1, piece('p2', { montant_ht: 100, montant_tva: 50, montant_ttc: 120, date_piece: D(a, '05-02') })] })],
    ['doublon-texte', (a) => ({
      piecesAValider: [piece('d1', { statut: 'a_valider', date_piece: D(a, '06-01') }), piece('d2', { statut: 'a_valider', date_piece: D(a, '06-01') })],
      doublonsTexte: [{ empreinte: 'e', pieceIds: ['d1', 'd2'], documentIds: [] }],
    })],
    // La facture émise revenue de Super PDP ET de la plateforme du client (ligne 28.6) : deux pièces, une vente.
    ['ventes-en-double', (a) => ({
      piecesAValider: [
        piece('v1', { statut: 'a_valider', type_piece: 'vente', source: 'superpdp', date_piece: D(a, '06-01'), superpdp_invoice_id: 4242 }),
        piece('v2', { statut: 'a_valider', type_piece: 'vente', source: 'plateforme', date_piece: D(a, '06-01'), flux_hote: 'pa.exemple.fr', flux_id: 'flux-1' }),
      ],
      facturesEmises: [factureEmise({ date_emission: D(a, '06-01') })],
      transmissions: [{ facture_id: 'f1', canal: 'plateforme', hote: 'pa.exemple.fr', flux_id: 'flux-1' }],
    })],
    ['desynchronisees', (a) => ({
      piecesValidees: [P1, piece('p2', { date_piece: D(a, '05-02'), montant_ttc: 60 })],
      lignes: [L1, ligne('l2', { piece_id: 'p2', date: D(a, '05-04'), montant: -60 })],
      ecritures: [E1, E2, ecriture('e3', { piece_id: 'p2', date: D(a, '05-04'), montant: 50 }),
        ecriture('e4', { piece_id: 'p2', compte: COMPTE_BANQUE, sens: 'credit', ligne_bancaire_id: 'l2', date: D(a, '05-04'), montant: 50 })],
    })],
    ['ecritures-sans-objet', (a) => ({
      piecesValidees: [P1, piece('p2', { categorie_id: null, date_piece: D(a, '05-02'), montant_ttc: 60 })],
      ecritures: [E1, E2, ecriture('e3', { piece_id: 'p2', date: D(a, '05-02'), montant: 60 })],
    })],
    ['affectes-perimes', (a) => ({
      lignes: [L1, ligne('l2', { date: D(a, '06-01'), montant: -30, categorie_id: 'c-achats' })],
      ecritures: [E1, E2, ecriture('e3', { piece_id: null, ligne_bancaire_id: 'l2', date: D(a, '06-01'), compte: '606400', montant: 30 }),
        ecriture('e4', { piece_id: null, ligne_bancaire_id: 'l2', date: D(a, '06-01'), compte: COMPTE_BANQUE, sens: 'credit', montant: 30 })],
    })],
    ['recettes-affectees-assujetti', (a) => ({
      assujettiTva: true, categories: [ACHATS, RECETTES],
      lignes: [L1, ligne('l2', { date: D(a, '07-01'), montant: 200, categorie_id: 'c-recettes' })],
    })],
    ['ventiles-perimes', (a) => ({
      lignes: [L1, ligne('l2', { date: D(a, '08-01'), montant: -100, ventilee: true })],
      ventilations: [part('v1', 'l2', 'c-achats', -70), part('v2', 'l2', null, -30)],
    })],
    ['ventilations-incoherentes', (a) => ({
      lignes: [L1, ligne('l2', { date: D(a, '08-01'), montant: -100, ventilee: true })],
      ventilations: [part('v1', 'l2', 'c-achats', -70), part('v2', 'l2', null, -20)],
    })],
    ['virements-sans-ecriture', (a) => ({
      lignes: [L1, ligne('l2', { date: D(a, '07-01'), montant: -500, statut: 'ignoree', prelevement_personnel: true })],
    })],
    // Écrit sur un compte de bilan sans son écriture : défensif, la base les écrit ensemble.
    ['comptes-de-bilan-perimes', (a) => ({
      lignes: [L1, ligne('l2', { date: D(a, '06-15'), montant: -1000, compte_bilan: '580000' })],
    })],
    ['echeances-emprunt-perimees', (a) => ({
      lignes: [L1, ligne('l2', { date: D(a, '02-05'), montant: -250, emprunt_id: 'emp1', emprunt_echeance: 2, emprunt_interets: 30, emprunt_assurance: 5 })],
    })],
    ['cotisations-sans-ecriture', (a) => ({
      cotisations: [echeance('c1', D(a, '02-05'), 500)],
      lignes: [L1, ligne('l2', { date: D(a, '02-05'), montant: -500, cotisation_id: 'c1' })],
    })],
    ['cotisations-rapprochement-refuse', (a) => ({
      cotisations: [echeance('c1', D(a, '02-05'), 500)],
      lignes: [L1, ligne('l2', { date: D(a, '02-05'), montant: 500, cotisation_id: 'c1' })],
    })],
    // Une échéance payée depuis le compte personnel sans son écriture : défensif, la base les écrit ensemble. Elle compte
    // dans l'exercice de son PAIEMENT — ici un paiement de décembre qui reste dans l'exercice de l'échéance de novembre.
    ['paiements-personnels-a-reprendre', (a) => ({
      cotisations: [{ ...echeance('c1', D(a, '11-05'), 500), paiement_personnel_le: D(a, '12-20') }],
    })],
    ['rapproches-sans-objet', (a) => ({ lignes: [L1, ligne('l2', { date: D(a, '09-01'), montant: -15 })] })],
    ['reglements-groupes-incoherents', (a) => ({
      lignes: [L1, ligne('l2', { date: D(a, '09-01'), montant: -100, reglement_groupe: true })],
      reglements: [partReglee('r1', 'l2', null, -100)],
    })],
    ['pieces-payees-en-trop', (a) => ({
      piecesValidees: [P1, piece('p2', { date_piece: D(a, '05-02'), montant_ttc: 60 })],
      lignes: [L1, ligne('l2', { piece_id: 'p2', date: D(a, '05-04'), montant: -60 }), ligne('l3', { piece_id: 'p2', date: D(a, '05-06'), montant: -60 })],
    })],
    ['pieces-payees-en-partie', (a) => ({
      piecesValidees: [P1, piece('p2', { date_piece: D(a, '05-02'), montant_ttc: 500 })],
      lignes: [L1, ligne('l2', { piece_id: 'p2', date: D(a, '05-04'), montant: -50 })],
    })],
    // DEMO2-Q4 : une pièce validée qu'aucun paiement ne règle — « Générer » ne l'écrit pas en trésorerie.
    ['pieces-en-attente-de-paiement', (a) => ({
      piecesValidees: [P1, piece('p2', { date_piece: D(a, '05-02'), montant_ttc: 60 })],
    })],
    ['immos-sans-justificatif', (a) => ({ immobilisations: [bien('i1', { piece_id: null, date_acquisition: D(a, '01-01') })], natures: [MATERIEL] })],
    ['dotations-a-ecrire', (a) => ({ immobilisations: [bien('i1', { date_acquisition: D(a, '01-01') })], natures: [MATERIEL] })],
    ['forfaits-a-ecrire', (a) => ({ vehicules: [vehicule('v1', a, 1000)] })],
    // Une déclaration sans son écriture de liquidation, un paiement de TVA sans la sienne : défensif, la base les écrit
    // ensemble. La liquidation compte dans l'exercice où finit sa période, le paiement dans celui de son mouvement.
    ['liquidations-tva-perimees', (a) => ({
      declarationsTva: [declarationTva('dt1', D(a, '01-01'), D(a, '03-31'), {
        tva_declaree: 200, tva_collectee: 200, cases: { l16: 200, l28: 200, l32: 200 },
      })],
    })],
    // COT-Q2 : un prélèvement de l'Urssaf affecté à une catégorie au poste des échéances de l'onglet Cotisations.
    ['cotisations-classees-par-categorie', (a) => ({
      categories: [ACHATS, URSSAF_EN_CATEGORIE],
      lignes: [L1, ligne('l2', { categorie_id: URSSAF_EN_CATEGORIE.id, date: D(a, '04-05'), montant: -800, libelle: 'PRLV URSSAF' })],
    })],
    ['paiements-tva-perimes', (a) => ({
      lignes: [L1, ligne('l2', { date: D(a, '04-20'), montant: -200, declaration_tva_id: 'dt1' })],
    })],
    // LA CAISSE (étape C3b) : une opération sans son écriture ; un prélèvement qui la vide sous zéro ; une recette dont le jour
    // a changé depuis sa saisie. Défensifs les deux premiers : la base écrit l'opération avec son écriture, et refuse une caisse
    // négative.
    ['caisse-a-reprendre', (a) => ({ operationsDeCaisse: caisseLue([{ ...APPORT, date: D(a, '03-02') }]) })],
    ['caisse-negative', (a) => {
      const ops = [{ ...APPORT, date: D(a, '03-02') }, { ...PRELEVEMENT, date: D(a, '03-05'), montant: 80 }]
      return { ecritures: [E1, E2, ...ops.flatMap(lignesDeLaCaisse)], operationsDeCaisse: caisseLue(ops) }
    }],
    ['recettes-de-caisse-a-revoir', (a) => {
      const r = operationDeCaisse({
        id: 'r1', genre: 'recette', date: D(a, '03-12'), montant: 120, categorie_id: HONORAIRES_CAISSE.id, encaissements_du_jour: ['e-perdu'],
      })
      return { categories: [ACHATS, HONORAIRES_CAISSE], ecritures: [E1, E2, ...lignesDeLaCaisse(r)], operationsDeCaisse: caisseLue([r]) }
    }],
    // Les défauts 2 et 4 de la relecture du 01/11/2026 : le paiement en espèces d'une pièce devenue une vente depuis — le
    // drapeau du paiement levé (sans lui, aucun paiement par la caisse).
    ['caisse-paiements-a-retirer', (a) => {
      drapeauDuPaiement.leve = true
      const apport = { ...APPORT, date: D(a, '03-02') }
      const paye = operationDeCaisse({ id: 'oc-p2', genre: 'paiement', piece_id: 'p2', date: D(a, '03-12'), montant: -40 })
      return {
        piecesValidees: [P1, piece('p2', { type_piece: 'vente', date_piece: D(a, '03-10'), montant_ttc: 40 })],
        ecritures: [E1, E2, ...lignesDeLaCaisse(apport)], operationsDeCaisse: caisseLue([apport, paye]),
      }
    }],
  ]

  // Sans exercice validé, le défaut porté par 2026 ferait aussi juger 2025 sur son activité : 2024 validé l'écarte.
  for (const [id, defaut] of cas) {
    it(`« ${id} » se déclenche sur l’exercice, et se tait sur le suivant`, () => {
      const etat = prealablesDeValidation(donnees({ ...defaut(2025), anneesValidees: [2024] }))
      expect(etat.prealables.find((p) => p.id === id)?.bloquant).toBe(true)
      expect(etat.validable).toBe(false)
      expect(ids(donnees({ ...defaut(2026), anneesValidees: [2024] }))).not.toContain(id)
    })
  }

  // UN MOUVEMENT CLASSÉ PAR SES ENCAISSEMENTS DE FACTURES (ligne 28.65, étape VF5a1) : rapproché sans pièce ni catégorie, il
  // n'est pas orphelin — sa justification est le registre. Le même mouvement sans le drapeau bloque la validation.
  it('« rapproches-sans-objet » se tait sur un mouvement classé par ses encaissements de factures', () => {
    const classe = ligne('l2', { date: '2025-09-01', montant: 598.5, encaissements_de_factures: true })
    expect(ids(donnees({ lignes: [L1, classe], anneesValidees: [2024] }))).not.toContain('rapproches-sans-objet')
    expect(prealable(donnees({ lignes: [L1, { ...classe, encaissements_de_factures: false }], anneesValidees: [2024] }), 'rapproches-sans-objet'))
      .toMatchObject({ nb: 1, bloquant: true })
  })

  // LA VENTE COMPTÉE DEUX FOIS (ligne 28.6) : en engagement aussi, où chaque pièce s'écrit à sa date, équilibrée — rien
  // d'autre ne la refuserait. Une facture que sa seule jumelle porte ne bloque rien.
  it('« ventes-en-double » : deux pièces validées pour une facture bloquent, en engagement comme en trésorerie ; une seule, rien', () => {
    const jumelle = (id: string, o: Partial<Piece> = {}) =>
      piece(id, { type_piece: 'vente', source: 'superpdp', date_piece: '2025-06-01', superpdp_invoice_id: 4242, ...o })
    for (const modele of [{ mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }, { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }] as const) {
      const deux = prealable(donnees({ modele, piecesValidees: [P1, jumelle('v1'), jumelle('v2')], facturesEmises: [factureEmise()] }), 'ventes-en-double')
      expect(deux, modele.mode).toMatchObject({ nb: 1, bloquant: true, cible: 'pieces' })
      expect(ids(donnees({ modele, piecesValidees: [P1, jumelle('v1')], facturesEmises: [factureEmise()] })), modele.mode).not.toContain('ventes-en-double')
    }
    // Un brouillon n'a pas de jumelle : deux pièces qui porteraient son identifiant ne sont pas « la même vente ».
    expect(ids(donnees({ piecesValidees: [P1, jumelle('v1'), jumelle('v2')], facturesEmises: [factureEmise({ statut: 'brouillon' })] })))
      .not.toContain('ventes-en-double')
  })

  // LE PDF DÉSIGNÉ (chantier EC-Q3, étape VF1a) : la jumelle revenue de Super PDP et le PDF que le cabinet a déposé puis
  // désigné exemplaire de la même facture — le trou que 28.6-Q1 ferme. Le PDF que rien ne désigne ne se voit toujours pas.
  it('« ventes-en-double » : la jumelle et le PDF désigné exemplaire de la même facture bloquent ; le PDF non désigné, rien', () => {
    const jumelle = piece('v1', { type_piece: 'vente', source: 'superpdp', date_piece: '2025-06-01', superpdp_invoice_id: 4242 })
    const pdf = (o: Partial<Piece> = {}) => piece('v2', { type_piece: 'vente', date_piece: '2025-06-01', ...o })
    expect(prealable(donnees({ piecesValidees: [P1, jumelle], piecesAValider: [pdf({ statut: 'a_valider', facture_id: 'f1' })],
      facturesEmises: [factureEmise()] }), 'ventes-en-double')).toMatchObject({ nb: 1, bloquant: true, cible: 'pieces' })
    expect(ids(donnees({ piecesValidees: [P1, jumelle, pdf()], facturesEmises: [factureEmise()] }))).not.toContain('ventes-en-double')
    expect(ids(donnees({ piecesValidees: [P1, pdf({ facture_id: 'f1' })], facturesEmises: [factureEmise()] })))
      .not.toContain('ventes-en-double')
  })

  // LE PONT PAR RÉGIME (chantier EC-Q3, étape VF6e) : bloquant dans les deux régimes, chacun par sa règle. Une facture SOURCE
  // compte sa vente elle-même : la jumelle et le PDF tous deux désignés ne la comptent pas — rien ne bloque —, une pièce
  // validée qui n'est pas son exemplaire la compte une seconde fois — bloquant. Une facture d'avant la bascule, comme hier.
  it('« ventes-en-double » par régime : bloquant pour une facture source comptée par une pièce de plus, comme pour une autre', () => {
    const jumelle = (o: Partial<Piece> = {}) =>
      piece('v1', { type_piece: 'vente', source: 'superpdp', date_piece: '2025-06-01', superpdp_invoice_id: 4242, ...o })
    const pdf = piece('v2', { type_piece: 'vente', date_piece: '2025-06-01', facture_id: 'f1' })
    const source = (o: Surcharges) => donnees({ facturesEmises: [factureEmise()], facturesSources: new Set(['f1']), ...o })
    for (const modele of [{ mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }, { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }] as const) {
      // Deux exemplaires désignés d'une facture source : ni l'un ni l'autre ne compte.
      expect(ids(source({ modele, piecesValidees: [P1, jumelle({ facture_id: 'f1' }), pdf] })), modele.mode).not.toContain('ventes-en-double')
      // La jumelle validée sans être désignée, à côté du PDF désigné : la vente compte par la facture ET par elle.
      expect(prealable(source({ modele, piecesValidees: [P1, jumelle(), pdf] }), 'ventes-en-double'), modele.mode)
        .toMatchObject({ nb: 1, bloquant: true, cible: 'pieces' })
      // Seule et validée, sans désignation : de même.
      expect(prealable(source({ modele, piecesValidees: [P1, jumelle()] }), 'ventes-en-double'), modele.mode)
        .toMatchObject({ nb: 1, bloquant: true })
      // À valider, elle ne compte pas encore : elle est à désigner, rien ne bloque à ce titre.
      expect(ids(source({ modele, piecesValidees: [P1, pdf], piecesAValider: [jumelle({ statut: 'a_valider' })] })), modele.mode)
        .not.toContain('ventes-en-double')
    }
    // Le régime d'hier sur les deux exemplaires : comptée deux fois, bloquant.
    expect(prealable(donnees({ piecesValidees: [P1, jumelle({ facture_id: 'f1' }), pdf], facturesEmises: [factureEmise()] }), 'ventes-en-double'))
      .toMatchObject({ nb: 1, bloquant: true })
  })

  // L'écart se juge sur le TOTAL payé de la pièce : réglée par un acompte puis par la part d'un virement groupé, elle
  // n'a rien à reprendre — le contrôle d'avant comparait chaque mouvement à la pièce, et refusait cette validation.
  it('« pieces-payees-en-partie » se tait sur une pièce réglée en deux fois', () => {
    const d = donnees({
      piecesValidees: [P1, piece('p2', { date_piece: '2025-05-02', montant_ttc: 1000 })],
      lignes: [
        L1,
        ligne('l2', { piece_id: 'p2', date: '2025-05-04', montant: -500 }),
        ligne('l3', { date: '2025-06-04', montant: -500, reglement_groupe: true }),
      ],
      reglements: [partReglee('r1', 'l3', 'p2', -500)],
    })
    expect(ids(d)).not.toContain('pieces-payees-en-partie')
  })

  // En engagement, le reste d'une facture payée en partie est une dette qui court au 401 : rien à refuser.
  it('« pieces-payees-en-partie » se tait en engagement', () => {
    const d = donnees({
      modele: { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT },
      piecesValidees: [P1, piece('p2', { date_piece: '2025-05-02', montant_ttc: 500 })],
      lignes: [L1, ligne('l2', { piece_id: 'p2', date: '2025-05-04', montant: -50 })],
    })
    expect(ids(d)).not.toContain('pieces-payees-en-partie')
  })

  it('compte la dotation de l’exercice, pas celle d’un exercice antérieur que le bien porte aussi', () => {
    expect(prealable(donnees({ immobilisations: [bien('i1', { date_acquisition: '2024-01-01' })], natures: [MATERIEL], anneesValidees: [2024] }), 'dotations-a-ecrire')?.nb).toBe(1)
  })

  it('compte un bien sans justificatif tant qu’il s’amortit dans l’exercice, plus après', () => {
    const ancien = bien('i1', { piece_id: null, date_acquisition: '2019-01-01', duree_annees: 3 })
    expect(ids(donnees({ immobilisations: [ancien], natures: [MATERIEL], anneesValidees: [2024] }))).not.toContain('immos-sans-justificatif')
  })

  // IMMO-Q2 (04/11/2026) : un bien acquis avant l'ouverture s'inscrit sans pièce — la balance reprise porte sa valeur. Sa
  // dotation de l'exercice n'est pas celle d'un justificatif supprimé ; celle d'un bien sans pièce acquis depuis, si.
  it('ne compte pas un bien repris, inscrit sans pièce avant l’ouverture, et compte encore un bien acquis depuis', () => {
    const repris = bien('i1', { piece_id: null, date_acquisition: '2024-06-01' })
    const depuis = bien('i2', { piece_id: null, date_acquisition: '2025-02-01' })
    const d = donnees({ immobilisations: [repris, depuis], natures: [MATERIEL], aNouveaux: ouvertureReprise('2025-01-01') })
    expect(prealable(d, 'immos-sans-justificatif')?.nb).toBe(1)
    // Sans reprise, les deux ont perdu leur justificatif.
    expect(prealable(donnees({ immobilisations: [repris, depuis], natures: [MATERIEL] }), 'immos-sans-justificatif')?.nb).toBe(2)
  })

  it('a un cas pour chaque contrôle repris de la Checklist', () => {
    const module = readFileSync(new URL('./prealablesValidation.ts', import.meta.url), 'utf8')
    const repris = [...module.split("// ── Les anomalies du brouillon")[1].matchAll(/id: '([a-z0-9-]+)'/g)].map((m) => m[1])
      .filter((id) => ![
        'doublons-inconnus', 'releves-inconnus', 'releve-incoherent', 'echeances-emprunt-non-rapprochees', 'ecritures-a-generer',
        // Trois avertissements de la 2035, qui ne refusent rien : leurs cas sont plus bas.
        'csg-non-saisie', 'vehicule-amorti-sous-bareme', 'carburant-sous-bareme',
        // Un avertissement aussi : un doublon ignoré est le bon geste. Son cas est plus haut.
        'mouvements-ignores',
        // Un avertissement encore : une CA12 ou une déclaration faite ailleurs. Son cas est plus bas.
        'periodes-tva-non-declarees',
        // Un avertissement d'un dossier basculé (étape VF7c) : un chèque, une carte ou un effet en cours au 511. Son cas est
        // avec les ventes facturées, plus bas.
        'encaissements-en-cours',
        // Deux avertissements de MVPD7 : le mois en double (Q5) et le 512 confronté au relevé (Q2). Leurs cas sont plus bas.
        'mois-en-double', 'banque-au-releve',
        // Un avertissement de la relecture du 04/11/2026 (D1, PIECES-Q2) : le doublon probable. Son cas est plus bas.
        'doublons-probables',
        // Un avertissement d'INAL12-Q2 : la pièce validée sans empreinte de fichier. Son cas est plus bas.
        'pieces-sans-empreinte',
        // Un avertissement de L1-Q1 (A) : un compte sur plusieurs lignes de la 2035. Son cas est plus bas.
        'comptes-sur-plusieurs-postes',
        // Un avertissement de L3-Q3 (A) : le justificatif d'une note de frais à ranger. Son cas est en fin de fichier.
        'justificatifs-de-notes-a-ranger',
        // Un avertissement de MANQ2Q1-Q5 (A) : la facture déjà payée sans son paiement au registre. Son cas est en fin de fichier.
        'factures-deja-payees-sans-encaissement',
        // Un préalable de SORTIE4 : la sortie du registre dont l'écriture n'est pas à jour. Ses cas sont en fin de fichier.
        'sorties-a-ecrire',
        // Un préalable de VALID-BANQUE-Q1, BANQUE_AU_RELEVE_BLOQUANTE_PREVUE levé le 19/12/2026 : il ne se dit que drapeau
        // levé. Ses cas sont plus bas, sous le drapeau forcé dans ses deux états.
        'banque-au-releve-retenue',
        // Un préalable de VALID-RELEVE-Q1, RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU levé le 25/12/2026 : il ne se dit que drapeau levé. Ses cas
        // sont dans relevesQuiNeTiennentPlusRetenus.test.ts, sous le drapeau forcé dans ses deux états.
        'releves-qui-ne-tiennent-plus-retenus',
        // Et son avertissement de VALID-RELEVE-Q2 (A), sous le même drapeau : ses cas sont dans le même fichier.
        'releves-qui-ne-tiennent-plus-sans-geste',
        // Un avertissement de la relecture adverse de la préparée 75 : le bien repris payé après l'ouverture. Son cas est plus haut.
        'biens-repris-payes-apres-l-ouverture',
        // Le même, retenu (BIENREPRIS-Q1 (C), PAIEMENT_DE_LA_DETTE_REPRISE_PREVU baissé) : il ne se dit que drapeau levé. Ses cas
        // sont dans biensReprisPayesApresLOuverture.test.ts, sous le drapeau forcé dans ses deux états, et plus haut.
        'biens-repris-payes-apres-l-ouverture-retenus',
        // La borne de la dette reprise rejugée (la relecture adverse de la 131), sous le même drapeau : ses cas sont plus haut.
        'paiements-hors-de-la-dette-reprise',
        // Un préalable de VALID-RAPP-Q4 (A), en engagement seulement. Ses cas sont plus haut.
        'comptes-manquants-retenus',
        // Un avertissement d'an-bareme-km#1 : le barème de l'exercice pas encore publié. Son cas suit celui du carburant.
        'bareme-kilometrique-a-confirmer',
      ].includes(id))
    expect(repris.length).toBeGreaterThanOrEqual(20)
    expect(repris.filter((id) => !cas.some(([c]) => c === id))).toEqual([])
  })
})

// L'EXEMPLAIRE D'UNE FACTURE SOURCE (ligne 28.65, étape VF6a ; lib/facturesSources.ts) : sa facture compte la vente. Les
// préalables qui jugent une pièce comme une pièce qui compte l'écartent — sinon la validation attendrait son écriture, sa
// catégorie, sa conversion, sa TVA ou son paiement, que rien ne lit, et, une fois G4 écrite (aucune écriture sur un
// exemplaire), « ecritures-a-generer » la retiendrait pour toujours. Son écriture déjà passée, elle, est sans objet, et
// refusée comme telle. L'exemplaire d'une facture qui n'est pas source se juge comme hier.
describe('prealablesDeValidation — l’exemplaire d’une facture source (VF6a)', () => {
  const exemplaire = (o: Partial<Piece> = {}) => piece('v1', {
    type_piece: 'vente', tiers: 'Client fictif', categorie_id: 'c-recettes', facture_id: 'f1', date_piece: '2025-05-02', montant_ttc: 60,
    created_at: '2025-05-03T09:00:00Z', ...o,
  })
  const ecritureDeLExemplaire = (o: Partial<EcritureBrouillon>) =>
    ecriture('ev', { piece_id: 'v1', date: '2025-05-04', compte: '706000', sens: 'credit', montant: 60, ...o })
  const cas: [string, Surcharges, { source: boolean; autre: boolean }][] = [
    // Encaissé : sans paiement, l'exemplaire d'une autre facture attendrait le sien (DEMO2-Q4), ci-dessous.
    ['ecritures-a-generer', {
      piecesValidees: [P1, exemplaire()], lignes: [L1, ligne('l2', { piece_id: 'v1', date: '2025-05-04', montant: 60 })],
    }, { source: false, autre: true }],
    ['pieces-en-attente-de-paiement', { piecesValidees: [P1, exemplaire()] }, { source: false, autre: true }],
    ['sans-categorie', { piecesValidees: [P1, exemplaire({ categorie_id: null })] }, { source: false, autre: true }],
    ['devise-non-convertie', { piecesValidees: [P1, exemplaire({ devise: 'USD', montant_devise: 70 })] }, { source: false, autre: true }],
    ['tva-impossible', { piecesValidees: [P1, exemplaire({ montant_ht: 50, montant_tva: 30 })] }, { source: false, autre: true }],
    ['pieces-payees-en-partie', {
      piecesValidees: [P1, exemplaire({ montant_ttc: 500 })],
      lignes: [L1, ligne('l2', { piece_id: 'v1', date: '2025-05-04', montant: 50 })],
    }, { source: false, autre: true }],
    // L'écriture déjà passée sur lui : sans objet — refusée — pour l'exemplaire d'une facture source ; juste pour un autre.
    ['ecritures-sans-objet', {
      piecesValidees: [P1, exemplaire()], lignes: [L1, ligne('l2', { piece_id: 'v1', date: '2025-05-04', montant: 60 })],
      ecritures: [E1, E2, ecritureDeLExemplaire({ id: 'e3' }),
        ecritureDeLExemplaire({ id: 'e4', compte: COMPTE_BANQUE, sens: 'debit', ligne_bancaire_id: 'l2' })],
    }, { source: true, autre: false }],
    // Modifiée depuis : « à régénérer » pour un autre, jamais pour l'exemplaire d'une facture source, qui ne se régénère pas.
    ['desynchronisees', {
      piecesValidees: [P1, exemplaire({ montant_ttc: 80 })], lignes: [L1, ligne('l2', { piece_id: 'v1', date: '2025-05-04', montant: 80 })],
      ecritures: [E1, E2, ecritureDeLExemplaire({ id: 'e3' }),
        ecritureDeLExemplaire({ id: 'e4', compte: COMPTE_BANQUE, sens: 'debit', ligne_bancaire_id: 'l2' })],
    }, { source: false, autre: true }],
    // Étape VF6e, le préalable que VF6a laissait : payé plus que son montant — deux rapprochements de 60 € pour 60 €.
    ['pieces-payees-en-trop', {
      piecesValidees: [P1, exemplaire()],
      lignes: [L1, ligne('l2', { piece_id: 'v1', date: '2025-05-04', montant: 60 }), ligne('l3', { piece_id: 'v1', date: '2025-05-05', montant: 60 })],
    }, { source: false, autre: true }],
  ]

  for (const [id, surcharges, attendu] of cas) {
    it(`« ${id} » : ${attendu.source ? 'retient' : 'ne retient pas'} l’exemplaire d’une facture source, ${attendu.autre ? 'retient' : 'ne retient pas'} celui d’une autre`, () => {
      const avec = (facturesSources: ReadonlySet<string>) =>
        prealable(donnees({ ...surcharges, categories: [ACHATS, RECETTES], anneesValidees: [2024], facturesSources }), id)
      expect(avec(new Set(['f1']))?.bloquant ?? false, 'facture source').toBe(attendu.source)
      expect(avec(new Set(['f2']))?.bloquant ?? false, 'facture qui n’est pas source').toBe(attendu.autre)
      expect(avec(SANS_FACTURE_SOURCE)?.bloquant ?? false, 'aucune facture source').toBe(attendu.autre)
    })
  }

  it('l’exemplaire d’une facture source sans écriture, sans catégorie et à la TVA impossible ne retient rien de ce qui juge une pièce', () => {
    const d = donnees({ piecesValidees: [P1, exemplaire({ categorie_id: null, montant_ht: 50, montant_tva: 30 })], categories: [ACHATS, RECETTES],
      anneesValidees: [2024], facturesSources: new Set(['f1']) })
    const presents = ids(d)
    for (const id of ['ecritures-a-generer', 'pieces-en-attente-de-paiement', 'sans-categorie', 'tva-impossible', 'ecritures-sans-objet', 'desynchronisees']) {
      expect(presents, id).not.toContain(id)
    }
  })

  it('sans les factures sources lues en entier, la validation se suspend et dit pourquoi', () => {
    const etat = prealablesDeValidation(donnees({ facturesSources: null }))
    expect(etat.validable).toBe(false)
    expect(etat.numerotation).toBeNull()
    expect(etat.prealables).toEqual([expect.objectContaining({
      id: 'lecture-partielle', bloquant: true,
      message: expect.stringContaining('les factures sources de leurs ventes ne sont pas lues en entier'),
    })])
    // Le motif que l'appelant donne l'emporte : il dit laquelle des lectures a manqué.
    expect(prealablesDeValidation(donnees({ facturesSources: null, lectureIncomplete: 'les ventes facturées : refusée' })).prealables[0].message)
      .toContain('(les ventes facturées : refusée)')
  })
})

// UNE ÉCHÉANCE PAYÉE DEPUIS LE COMPTE PERSONNEL (lib/cotisationPersonnelle.ts) : déclarée avec son écriture, elle ne
// bloque plus la validation — la 2035 la compte au jour du paiement, son écriture la porte ce jour-là, la concordance les
// trouve d'accord, et la numérotation la range au journal des opérations diverses. Avant elle, une échéance payée de la
// poche de l'exploitant restait en écart, sans geste pour le lever.
// COT-Q2 (relecture du 03/11/2026, D2 ; écrite sur la recommandation le 04/11/2026) : un prélèvement de cotisations classé par
// une catégorie au poste « Cotisations sociales personnelles » garde sa CSG-CRDS entière en BK, et la part non déductible
// serait déduite sur la 2035 validée. La validation le refuse, et nomme chaque mouvement.
describe('prealablesDeValidation — un prélèvement de cotisations classé par une catégorie', () => {
  const MESSAGE = "mouvements de cotisations classés par une catégorie au poste « Cotisations sociales personnelles » — la 2035 les "
    + "compte en BK CSG-CRDS comprise, sa part non déductible déduite : annuler ce classement dans Banque, puis les rapprocher "
    + "d'une échéance de l'onglet Cotisations, où leur CSG-CRDS se saisit."
  const prelevement = (id: string, o: Partial<LigneBancaire> = {}) =>
    ligne(id, { categorie_id: URSSAF_EN_CATEGORIE.id, date: '2025-04-05', montant: -800, libelle: 'PRLV URSSAF', ...o })

  it('retient la validation, et nomme les mouvements, affectés ou ventilés, date et montant', () => {
    const d = donnees({
      categories: [ACHATS, URSSAF_EN_CATEGORIE],
      lignes: [
        L1, prelevement('l2'),
        // Un remboursement classé de même : sa CSG-CRDS resterait en BV.
        prelevement('l3', { date: '2025-10-15', montant: 500 }),
        // Ventilé, avec une part sur la catégorie : nommé une fois.
        ligne('l4', { date: '2025-06-05', montant: -900, ventilee: true }),
      ],
      ventilations: [part('v1', 'l4', URSSAF_EN_CATEGORIE.id, -800), part('v2', 'l4', 'c-achats', -100)],
    })
    expect(prealable(d, 'cotisations-classees-par-categorie')).toEqual({
      id: 'cotisations-classees-par-categorie', nb: 3, cible: 'banque', bloquant: true, message: MESSAGE,
      detail: `Le prélèvement du 05/04/2025 (${formatMoney(800)}, catégorie « Urssaf ») ; le prélèvement du 05/06/2025 `
        + `(${formatMoney(900)}, ventilé dans « Urssaf ») ; le remboursement du 15/10/2025 (${formatMoney(500)}, catégorie « Urssaf »).`,
    })
    expect(prealablesDeValidation(d).validable).toBe(false)
  })

  it('reconnaît le poste à la clé du rattachement, comme la 2035 le range', () => {
    const casse = { ...URSSAF_EN_CATEGORIE, poste_2035: 'cotisations sociales PERSONNELLES' }
    expect(prealable(donnees({ categories: [ACHATS, casse], lignes: [L1, prelevement('l2')] }), 'cotisations-classees-par-categorie')?.nb).toBe(1)
  })

  it('ne dit rien d’une échéance rapprochée, ni du poste générique, ni d’une autre catégorie — le garde symétrique', () => {
    // Le chemin juste : le prélèvement rapproché d'une échéance de l'onglet.
    expect(ids(donnees({ lignes: [L1, ligne('l2', { cotisation_id: 'k1', date: '2025-04-05', montant: -800 })], cotisations: [echeance('k1', '2025-04-05', 800)] })))
      .not.toContain('cotisations-classees-par-categorie')
    // « Charges sociales personnelles » : sa part sans nature dite est une autre question (2035S-Q2, (A)), dite par Clôture.
    const generique = { ...URSSAF_EN_CATEGORIE, poste_2035: 'Charges sociales personnelles' }
    expect(ids(donnees({ categories: [ACHATS, generique], lignes: [L1, prelevement('l2')] }))).not.toContain('cotisations-classees-par-categorie')
    const madelin = { ...URSSAF_EN_CATEGORIE, poste_2035: 'Cotisations facultatives Madelin' }
    expect(ids(donnees({ categories: [ACHATS, madelin], lignes: [L1, prelevement('l2')] }))).not.toContain('cotisations-classees-par-categorie')
  })

  it('se tait en engagement, qui ne produit pas de 2035, et sur un autre exercice', () => {
    const engagement: ModeleComptable = { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
    expect(ids(donnees({ modele: engagement, categories: [ACHATS, URSSAF_EN_CATEGORIE], lignes: [L1, prelevement('l2')] })))
      .not.toContain('cotisations-classees-par-categorie')
    expect(ids(donnees({ categories: [ACHATS, URSSAF_EN_CATEGORIE], lignes: [L1, prelevement('l2', { date: '2026-01-05' })] })))
      .not.toContain('cotisations-classees-par-categorie')
  })
})

describe('prealablesDeValidation — une échéance payée depuis le compte personnel', () => {
  const payee: CotisationDeclaree = { ...echeance('c1', '2025-05-05', 500), montant_csg_crds: 48.5, paiement_personnel_le: '2025-05-10' }
  const ecrite = ecritureDuPaiementPersonnel(payee, { mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT })
    .map((l, i) => ecriture(`pp${i}`, { piece_id: null, cotisation_id: 'c1', date: '2025-05-10', ...l }))

  // La 2035 et la concordance recalculées AVEC les échéances, comme les écrans les calculent (`cotisationsComptees`).
  function avecCotisations(o: Surcharges): DonneesDeValidation {
    const d = donnees(o)
    const declaration = calculerDeclaration2035(
      d.annee, [...d.piecesValidees], [...d.categories], [], cotisationsComptees(d.cotisations, d.lignes, 'tresorerie'), [],
      d.assujettiTva, paiementsDesPieces(d.lignes, d.reglements, [], []), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'),
      { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS,
    )
    const concordance = concordance2035(
      declaration, d.ecritures,
      { piecesValidees: new Set(d.piecesValidees.map((p) => p.id)), piecesImmobilisees: new Set(), mouvementsDesVentesFacturees: new Set() },
      null, SORTIES_ABSENTES_DE_LA_CONCORDANCE,
    )
    return { ...d, declaration, concordance }
  }

  it('déclarée avec son écriture : rien à redire, et son écriture est numérotée au journal OD', () => {
    const etat = prealablesDeValidation(avecCotisations({ cotisations: [payee], ecritures: [E1, E2, ...ecrite] }))
    expect(etat.prealables).toEqual([])
    expect(etat.numerotation!.lignes.filter((l) => l.ecriture.cotisation_id === 'c1').map((l) => [l.journal, l.pieceRef]))
      .toEqual([['OD', 'Compte personnel du 10/05/2025'], ['OD', 'Compte personnel du 10/05/2025']])
  })

  it('sans paiement connu, l’échéance reste en écart dans la concordance — la règle d’avant', () => {
    expect(ids(avecCotisations({ cotisations: [{ ...payee, paiement_personnel_le: null }] }))).toContain('concordance')
  })

  it('payée sans son écriture : la concordance le dit, et le paiement est à reprendre', () => {
    expect(ids(avecCotisations({ cotisations: [payee] }))).toEqual(expect.arrayContaining(['concordance', 'paiements-personnels-a-reprendre']))
  })
})

// LA 2035 QUE LA VALIDATION FIGERAIT : une case que le formulaire ne porte pas, une case négative, la même dépense deux
// fois en case BJ. Les cartes de Clôture qui le disent se taisent une fois l'exercice validé : la validation le refuse
// donc avant. Ce qu'on ne peut pas refuser sans rendre l'exercice invalidable se lit avant de valider.
describe('prealablesDeValidation — la 2035 que la validation figerait', () => {
  it('refuse un poste qu’aucune case du formulaire ne porte', () => {
    const p = prealable(donnees({ categories: [{ ...ACHATS, poste_2035: 'eau_gaz_electricite' }] }), 'postes-sans-case')
    expect(p?.bloquant).toBe(true)
    expect(p?.nb).toBe(1)
    // Le garde symétrique : un poste du formulaire se valide.
    expect(ids(donnees())).not.toContain('postes-sans-case')
  })

  // Une vente rangée dans la catégorie des achats : le moteur la fondait dans la dépense « Achats » — l'achat venant
  // d'abord —, la recette se déduisait en case BA, et aucun préalable ne le voyait. Séparée, sa ligne est du mauvais
  // sens, et la validation la refuse.
  it('refuse une vente rangée dans une catégorie de dépense', () => {
    const p = prealable(donnees({ piecesValidees: [P1, piece('p2', { type_piece: 'vente', montant_ttc: 500 })] }), 'postes-sans-case')
    expect(p?.bloquant).toBe(true)
    expect(p?.nb).toBe(1)
  })

  it('refuse une case négative', () => {
    // Un avoir reçu sans achat dans l'exercice : la case BA passe sous zéro.
    const d = donnees({ piecesValidees: [piece('p1', { montant_ttc: -120 })], lignes: [ligne('l1', { piece_id: 'p1', montant: 120 })] })
    expect(prealable(d, 'cases-negatives')?.bloquant).toBe(true)
    expect(ids(donnees())).not.toContain('cases-negatives')
  })

  // LES VÉHICULES AUX FRAIS RÉELS (conception 65, § 8) : un véhicule refusé ou à saisir tait la réintégration entière de CC ; la
  // validation le retient, par la réintégration que le moteur pose sur la 2035. Les véhicules absents (le drapeau baissé) : rien.
  it('retient un véhicule aux frais réels refusé ou à saisir, nommé ; absents, rien', () => {
    expect(ids(donnees())).not.toContain('vehicules-au-reel-a-reprendre')
    const d = donnees()
    const avec = (r: NonNullable<Declaration2035['reintegrationsDesVehicules']>) => ({ ...d, declaration: { ...d.declaration!, reintegrationsDesVehicules: r } })
    const p = prealable(avec({
      annee: 2025, vehicules: [], centimes: 0, refus: [{ vehiculeId: 'v1', libelle: 'Berline', refus: 'Hors des tableaux.' }],
      aSaisir: [{ vehiculeId: 'l1', libelle: 'LLD', quoi: 'loyer_non_deductible' }],
    }), 'vehicules-au-reel-a-reprendre')
    expect(p).toMatchObject({ bloquant: true, nb: 2, cible: 'informations' })
    expect(p?.detail).toContain('Berline (2025) : Hors des tableaux.')
    expect(p?.detail).toContain('LLD (2025) : la part annuelle non déductible du loyer')
    // Calculés, sans refus ni part à saisir : la validation passe.
    expect(ids(avec({ annee: 2025, vehicules: [], centimes: 12_00, refus: [], aSaisir: [] }))).not.toContain('vehicules-au-reel-a-reprendre')
  })

  // LES PARTS PROFESSIONNELLES DES BIENS (conception 71, MIXTE3) : une part refusée tait la réintégration entière des biens mixtes
  // dans CC ; la validation le retient, par la réintégration que le moteur pose. Les parts absentes (le drapeau baissé) : rien.
  it('retient une part professionnelle d’un bien que la 2035 refuse, nommée ; absentes, rien', () => {
    expect(ids(donnees())).not.toContain('parts-des-biens-a-reprendre')
    const d = donnees()
    const avec = (r: NonNullable<Declaration2035['reintegrationsDesBiensMixtes']>) => ({ ...d, declaration: { ...d.declaration!, reintegrationsDesBiensMixtes: r } })
    const p = prealable(avec({
      annee: 2025, biens: [], centimes: 0, refus: [{ immobilisationId: 'b1', libelle: 'Ordinateur', refus: 'Le bien de cette part n’est plus au registre.' }],
    }), 'parts-des-biens-a-reprendre')
    expect(p).toMatchObject({ bloquant: true, nb: 1, cible: 'immobilisations' })
    expect(p?.detail).toBe('Ordinateur (2025) : Le bien de cette part n’est plus au registre.')
    expect(ids(avec({ annee: 2025, biens: [], centimes: 333_33, refus: [] }))).not.toContain('parts-des-biens-a-reprendre')
  })

  // LES SORTIES À REPRENDRE (conception 63, § 10) : une sortie que la 2035 refuse tait CB et CK ; une exonération gardée que
  // l'exercice ne propose plus serait déduite et figée. La validation les retient, par les plus et moins-values que le moteur pose
  // sur la 2035 et les conditions lues avec les sorties. Les sorties absentes (le drapeau baissé) : rien.
  it('retient une sortie que la 2035 refuse, ou une exonération gardée qui n’est plus proposée ; absentes, rien', () => {
    expect(ids(donnees())).not.toContain('sorties-a-reprendre')
    const d = donnees()
    const pmv = (o: Partial<NonNullable<Declaration2035['plusEtMoinsValues']>>): NonNullable<Declaration2035['plusEtMoinsValues']> => ({
      annee: 2025, courtTermeNet: 0, longTermeNet: 0, report2035B: null, cadreII: [], refus: [], exoneration: null, ...o,
    })
    const avec = (p: NonNullable<Declaration2035['plusEtMoinsValues']>, conditionsDesSorties: ConditionsDesSorties | null = CONDITIONS_DES_SORTIES_SANS_OBJET) =>
      ({ ...d, declaration: { ...d.declaration!, plusEtMoinsValues: p }, conditionsDesSorties })
    const refusee = prealable(avec(pmv({ refus: [{ immobilisationId: 'b1', libelle: 'Échographe', refus: 'Donnez le prix.' }] })), 'sorties-a-reprendre')
    expect(refusee).toMatchObject({ bloquant: true, nb: 1, cible: 'immobilisations' })
    expect(refusee?.detail).toBe('« Échographe » (2025) : Donnez le prix.')
    // Une exonération gardée au taux 1/2 quand l'exercice n'en propose aucune (cinq ans non atteints) : retenue, son motif dit.
    const ligne = { libelle: 'Échographe', dateAcquisition: '2023-01-01', dateSortie: '2025-07-01', valeurOrigine: 1_200_000, amortissements: 600_000, valeurResiduelle: 600_000, prix: 700_000, courtTerme: 100_000, longTerme: 0 }
    const gardee = pmv({ courtTermeNet: 100_000, report2035B: { case: 'CB', montant: 100_000 }, cadreII: [ligne], exoneration: { taux: { numerateur: 1, denominateur: 2 }, courtTermeExonere: 50_000, longTermeExonere: 0 } })
    const recente = { etat: 'lues' as const, conditions: { debutActivite: '2022-03-01', recettes: new Map<number, number | null>(), motif: null } }
    const p = prealable(avec(gardee, recente), 'sorties-a-reprendre')
    expect(p).toMatchObject({ bloquant: true, nb: 1 })
    expect(p?.detail).toMatch(/^« Échographe » \(2025\) : l’exonération de l’article 151 septies est gardée au taux 1\/2, et l’exercice ne la propose plus\. L’activité, commencée le 01\/03\/2022, n’a pas cinq ans/)
    // Le même taux proposé (la moyenne de 105 000 € : 7/12, gardé 14/24) : la validation passe.
    const soutenue = { etat: 'lues' as const, conditions: { debutActivite: '2010-01-01', recettes: new Map<number, number | null>([[2023, 10_000_000], [2024, 11_000_000]]), motif: null } }
    const auTaux = pmv({ ...gardee, exoneration: { taux: { numerateur: 14, denominateur: 24 }, courtTermeExonere: 58_333, longTermeExonere: 0 } })
    expect(ids(avec(auTaux, soutenue))).not.toContain('sorties-a-reprendre')
    // Sans refus ni exonération gardée : rien, quelle que soit la proposition.
    expect(ids(avec(pmv({ courtTermeNet: 100_000, cadreII: [ligne] }), soutenue))).not.toContain('sorties-a-reprendre')
    // SORTIE2Q1-Q2 (A) : proposée mais non retenue, un avertissement, jamais un refus ; retenue au taux proposé, ou non proposée, rien.
    const nonRetenue = prealable(avec(pmv({ courtTermeNet: 100_000, cadreII: [ligne] }), soutenue), 'exonerations-non-retenues')
    expect(nonRetenue).toMatchObject({ bloquant: false, nb: 1, cible: 'immobilisations' })
    expect(nonRetenue?.detail).toBe('« Échographe » (2025) : l’exercice remplit les conditions d’une exonération au taux 7/12 de l’article 151 septies, et aucune sortie de 2025 ne la retient.')
    expect(ids(avec(auTaux, soutenue))).not.toContain('exonerations-non-retenues')
    expect(ids(avec(pmv({ courtTermeNet: 100_000, cadreII: [ligne] }), recente))).not.toContain('exonerations-non-retenues')
    expect(ids(avec(pmv({ courtTermeNet: 100_000, cadreII: [ligne] })))).not.toContain('exonerations-non-retenues')
    // Les conditions pas revenues : la validation se suspend.
    expect(ids(avec(auTaux, null))).toContain('lecture-partielle')
  })

  it('refuse des frais de véhicule au réel à côté du barème kilométrique', () => {
    const auReel = { ...ACHATS, poste_2035: 'Frais de véhicules' }
    const p = prealable(donnees({ categories: [auReel], vehicules: [vehicule('v1', 2025, 5000)] }), 'frais-vehicule-en-double')
    expect(p?.bloquant).toBe(true)
    expect(p?.nb).toBe(1)
    // Le réel seul, ou le barème seul, se valident.
    expect(ids(donnees({ categories: [auReel] }))).not.toContain('frais-vehicule-en-double')
    expect(ids(donnees({ vehicules: [vehicule('v1', 2025, 5000)] }))).not.toContain('frais-vehicule-en-double')
  })

  // D4 (relecture du 03/11/2026) : la carte « Cases « dont » incohérentes » PEUT paraître — un remboursement de cotisations
  // classé dans une catégorie de charge (au lieu d'une échéance négative de l'onglet Cotisations) fait baisser BK sans
  // toucher BT —, et se tait une fois l'exercice validé : la validation la refuse donc avant, du même calcul qu'elle.
  describe('une case « dont » plus forte que sa porteuse', () => {
    const MADELIN: Categorie = { ...ACHATS, id: 'c-madelin', code: 'madelin', libelle: 'Contrat Madelin', poste_2035: 'Cotisations facultatives Madelin' }
    const CHARGES: Categorie = { ...ACHATS, id: 'c-csp', code: 'csp', libelle: 'Charges sociales', poste_2035: 'Charges sociales personnelles' }
    const MESSAGE = "case « dont » supérieure à sa case porteuse — le plus souvent un remboursement de cotisations classé en charge : "
      + "le saisir en échéance négative dans l'onglet Cotisations avant la validation (carte « Cases « dont » incohérentes » ci-dessus)."

    // La 2035 recalculée AVEC les échéances, comme Clôture la calcule : une échéance obligatoire de 600 € (BT), un contrat Madelin
    // payé 400 € (BZ), et, selon le cas, un remboursement de 300 € classé dans la catégorie de charge.
    function avecMadelin(remboursement: boolean): DonneesDeValidation {
      const pieces = [
        piece('p-mad', { categorie_id: 'c-madelin', montant_ttc: 400 }),
        ...(remboursement ? [piece('p-remb', { categorie_id: 'c-csp', montant_ttc: -300, date_piece: '2025-04-10' })] : []),
      ]
      const lignes = [
        ligne('l-mad', { piece_id: 'p-mad', montant: -400 }),
        ...(remboursement ? [ligne('l-remb', { piece_id: 'p-remb', montant: 300, date: '2025-04-12' })] : []),
      ]
      const d = donnees({ piecesValidees: pieces, categories: [ACHATS, MADELIN, CHARGES], lignes, cotisations: [echeance('c1', '2025-03-05', 600)] })
      const declaration = calculerDeclaration2035(
        d.annee, [...d.piecesValidees], [...d.categories], [], cotisationsComptees(d.cotisations, d.lignes, 'tresorerie'), [],
        d.assujettiTva, paiementsDesPieces(d.lignes, d.reglements, [], []), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'),
        { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS,
      )
      return { ...d, declaration }
    }

    it('retient la validation : un remboursement classé en charge fait passer BT + BZ au-dessus de BK', () => {
      const d = avecMadelin(true)
      const p = prealable(d, 'cases-dont-incoherentes')
      expect(p).toMatchObject({ bloquant: true, nb: 1, cible: 'cloture', message: MESSAGE })
      expect(prealablesDeValidation(d).validable).toBe(false)
      // La carte de Clôture et le préalable disent la même chose : BK = 600 + 400 − 300, contre 600 + 400 de « dont ».
      const incoherences = incoherencesDesCases(valeursDesCases(d.declaration!, AUCUNE_SAISIE_2035).valeurs)
      expect(incoherences.map((i) => [i.porteuse.code, i.totalSousCases, i.montantPorteuse])).toEqual([['BK', 1000, 700]])
    })

    it('ne dit rien de cases cohérentes — le garde symétrique', () => {
      // Sans le remboursement, BK = 600 + 400 = BT + BZ : la somme des « dont » ne dépasse pas la porteuse.
      expect(ids(avecMadelin(false))).not.toContain('cases-dont-incoherentes')
      expect(ids(donnees())).not.toContain('cases-dont-incoherentes')
    })

    it('se tait en engagement, qui ne produit pas de 2035', () => {
      const engagement: ModeleComptable = { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
      expect(ids({ ...avecMadelin(true), modele: engagement, declaration: null, concordance: null })).not.toContain('cases-dont-incoherentes')
    })
  })

  // MADELIN-Q2 (A) : BZ + BU au-delà de la somme des trois plafonds de l'art. 154 bis, II se disent avant le clic, sans retenir la
  // validation. L'exercice 2025 (PASS 47 100 €), un seul contrat Madelin et rien d'autre : le bénéfice d'avant lui est nul
  // (CP − CR + BZ = 0), et la somme des trois planchers fait le plafond — 4 710 + 3 297 + 1 177,50 = 9 184,50 €.
  describe('les cotisations facultatives au-delà des plafonds de l’article 154 bis, II', () => {
    const MADELIN: Categorie = { ...ACHATS, id: 'c-madelin', code: 'madelin', libelle: 'Contrat Madelin', poste_2035: 'Cotisations facultatives Madelin' }
    const ID = 'cotisations-facultatives-au-dela-du-plafond'
    function avecUnContrat(montant: number): DonneesDeValidation {
      const d = donnees({
        piecesValidees: [piece('p-mad', { categorie_id: 'c-madelin', montant_ttc: montant })],
        categories: [ACHATS, MADELIN], lignes: [ligne('l-mad', { piece_id: 'p-mad', montant: -montant })],
      })
      const declaration = calculerDeclaration2035(
        d.annee, [...d.piecesValidees], [...d.categories], [], cotisationsComptees(d.cotisations, d.lignes, 'tresorerie'), [],
        d.assujettiTva, paiementsDesPieces(d.lignes, d.reglements, [], []), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'),
        { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS,
      )
      return { ...d, declaration }
    }

    it('à la somme des plafonds, rien ; au-delà, une attention qui nomme les montants, sans retenir la validation', () => {
      expect(donnees().annee).toBe(2025)
      expect(ids(avecUnContrat(9184.50))).not.toContain(ID)
      const d = avecUnContrat(10_000)
      const p = prealable(d, ID)
      expect(p).toMatchObject({ nb: null, bloquant: false, cible: 'cloture' })
      const message = p!.message.replace(/\s/g, ' ')
      for (const montant of ['10 000,00 €', '9 184,50 €', '815,50 €', '47 100,00 €']) expect(message).toContain(montant)
      expect(message).toContain('À vérifier')
      // L'état de la validation est celui de la même donnée au plafond.
      expect(prealablesDeValidation(d).prealables.filter((x) => x.bloquant).map((x) => x.id))
        .toEqual(prealablesDeValidation(avecUnContrat(9184.50)).prealables.filter((x) => x.bloquant).map((x) => x.id))
    })

    it('se tait sans 2035 (engagement)', () => {
      const engagement: ModeleComptable = { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
      expect(ids({ ...avecUnContrat(10_000), modele: engagement, declaration: null, concordance: null })).not.toContain(ID)
    })
  })

  it('avertit d’une CSG-CRDS non saisie, sans refuser — et seulement sur l’exercice où l’échéance compte', () => {
    const p = prealable(donnees({ cotisations: [echeance('ck', '2025-03-05', 900)] }), 'csg-non-saisie')
    expect(p?.bloquant).toBe(false)
    expect(p?.nb).toBe(1)
    expect(p?.cible).toBe('cotisations')
    expect(ids(donnees({ cotisations: [{ ...echeance('ck', '2025-03-05', 900), montant_csg_crds: 90 }] }))).not.toContain('csg-non-saisie')
    expect(ids(donnees({ cotisations: [echeance('ck', '2026-03-05', 900)] }))).not.toContain('csg-non-saisie')
    // Un dossier tenu en engagement n'a pas de 2035, ni de ligne 25 où la CSG-CRDS serait déduite à tort.
    const engagement: ModeleComptable = { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
    expect(ids(donnees({ modele: engagement, cotisations: [echeance('ck', '2025-03-05', 900)] }))).not.toContain('csg-non-saisie')
  })

  it('avertit d’un véhicule du registre amorti l’année où le barème est retenu, sans refuser', () => {
    const transport: NatureImmobilisation = { ...MATERIEL, id: 'n-transport', compte_immobilisation: '218200' }
    const registre = { immobilisations: [bien('i1', { nature_id: 'n-transport' })], natures: [transport] }
    const p = prealable(donnees({ ...registre, vehicules: [vehicule('v1', 2025, 5000)] }), 'vehicule-amorti-sous-bareme')
    expect(p?.bloquant).toBe(false)
    expect(p?.nb).toBe(1)
    // Sans barème cette année-là, la dotation se déduit : rien à dire.
    expect(ids(donnees(registre))).not.toContain('vehicule-amorti-sous-bareme')
    // Ni en engagement, où il n'y a pas de 2035 à figer.
    const engagement: ModeleComptable = { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
    expect(ids(donnees({ ...registre, modele: engagement, vehicules: [vehicule('v1', 2025, 5000)] }))).not.toContain('vehicule-amorti-sous-bareme')
  })

  // VEH-Q1 (04/11/2026) : la catégorie commune « Carburant / déplacements » porte le poste « Frais de déplacement », que
  // `frais-vehicule-en-double` laisse passer à dessein. L'année où le barème est retenu, chacune de ses dépenses se dit — en
  // attention : la catégorie mêle le carburant, que le barème couvre, et les péages, qui restent.
  it('avertit d’une dépense de « Carburant / déplacements » l’année où le barème est retenu, sans refuser', () => {
    const CARBURANT: Categorie = {
      id: 'c-carb', dossier_id: null, code: 'carburant_deplacements', libelle: 'Carburant / déplacements', ordre: 4,
      compte_comptable: '625100', poste_2035: 'Frais de déplacement',
    }
    const plein = {
      categories: [ACHATS, CARBURANT],
      piecesValidees: [P1, piece('p-plein', { categorie_id: 'c-carb', montant_ttc: 110 })],
      lignes: [L1, ligne('l-plein', { piece_id: 'p-plein', montant: -110 })],
    }
    const p = prealable(donnees({ ...plein, vehicules: [vehicule('v1', 2025, 5000)] }), 'carburant-sous-bareme')
    expect(p).toMatchObject({ bloquant: false, nb: 1, cible: 'cloture' })
    // Sans barème, le carburant est une charge : rien à dire. Et `frais-vehicule-en-double` ne le voit toujours pas.
    expect(ids(donnees(plein))).not.toContain('carburant-sous-bareme')
    expect(ids(donnees({ ...plein, vehicules: [vehicule('v1', 2025, 5000)] }))).not.toContain('frais-vehicule-en-double')
    // Une autre catégorie au même poste (un billet de train) n'est pas la catégorie commune : le garde symétrique.
    const train: Categorie = { ...CARBURANT, id: 'c-train', code: 'train', libelle: 'Train' }
    expect(ids(donnees({
      categories: [ACHATS, train], piecesValidees: [P1, piece('p-train', { categorie_id: 'c-train', montant_ttc: 110 })],
      lignes: [L1, ligne('l-train', { piece_id: 'p-train', montant: -110 })], vehicules: [vehicule('v1', 2025, 5000)],
    }))).not.toContain('carburant-sous-bareme')
  })

  // an-bareme-km#1 (relecture adverse du 01/01/2027) : le barème des revenus 2026, repris de 2025 et pas encore publié, n'était
  // dit que sur la carte Véhicules ; la validation de 2026 fige le forfait. Une attention aux mots de `avisDuBaremeAConfirmer`, qui
  // se tait sans kilomètres, sur une année publiée, et dès que l'entrée de `BAREMES_A_CONFIRMER` se retire.
  it('avertit d’un barème kilométrique repris et pas encore publié, sans refuser', () => {
    const en2027 = { annee: 2026, anneeCourante: 2027, aujourdHui: '2027-01-15' }
    const p = prealable(donnees({ ...en2027, vehicules: [vehicule('v1', 2026, 8000)] }), 'bareme-kilometrique-a-confirmer')
    expect(p).toMatchObject({ bloquant: false, nb: null, cible: 'informations', message: avisDuBaremeAConfirmer(2026) })
    expect(p?.message).toMatch(/^Le barème kilométrique des revenus 2026 n’est pas encore publié/)
    // Sans kilomètres, aucune option pour le barème : rien à dire ; ni sur une année dont le barème est publié.
    expect(ids(donnees({ ...en2027, vehicules: [vehicule('v1', 2026, 0)] }))).not.toContain('bareme-kilometrique-a-confirmer')
    expect(ids(donnees({ ...en2027, vehicules: [vehicule('v1', 2025, 8000)] }))).not.toContain('bareme-kilometrique-a-confirmer')
    expect(ids(donnees({ vehicules: [vehicule('v1', 2025, 8000)] }))).not.toContain('bareme-kilometrique-a-confirmer')
    // La parution : l'entrée retirée, la validation se tait avec la carte Véhicules et Clôture.
    const reprise = BAREMES_A_CONFIRMER.get(2026)!
    ;(BAREMES_A_CONFIRMER as Map<number, typeof reprise>).delete(2026)
    try {
      expect(ids(donnees({ ...en2027, vehicules: [vehicule('v1', 2026, 8000)] }))).not.toContain('bareme-kilometrique-a-confirmer')
    } finally {
      ;(BAREMES_A_CONFIRMER as Map<number, typeof reprise>).set(2026, reprise)
    }
  })

  it('ne juge rien de la 2035 en engagement, qui n’en produit pas', () => {
    const presents = ids(donnees({
      modele: { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT },
      categories: [{ ...ACHATS, poste_2035: 'Frais de véhicules' }], vehicules: [vehicule('v1', 2025, 5000)],
      cotisations: [echeance('ck', '2025-03-05', 900)],
    }))
    for (const id of ['postes-sans-case', 'cases-negatives', 'cases-dont-incoherentes', 'frais-vehicule-en-double', 'csg-non-saisie', 'vehicule-amorti-sous-bareme']) {
      expect(presents).not.toContain(id)
    }
  })
})

// CHAQUE CARTE DE CLÔTURE EST REPRISE OU ÉCARTÉE AVEC SA RAISON. Une fois l'exercice validé, elles se taisent ; ce
// qu'elles signalent se refuse ou se lit donc avant. Une carte ajoutée demain à Clôture doit se poser la question.
describe('prealablesDeValidation — la couverture des cartes de Clôture', () => {
  const cloture = readFileSync(new URL('../pages/dossier/ClotureTab.tsx', import.meta.url), 'utf8')
  const module = readFileSync(new URL('./prealablesValidation.ts', import.meta.url), 'utf8')
  // Le titre d'une carte, lu dans son <h3> jusqu'à la balise fermante — sur plusieurs lignes s'il le faut —, sans ses
  // expressions (`{…}`), ses balises internes (un badge) ni les parenthèses que le compte retiré laisse vides.
  function titres(source: string): string[] {
    return [...source.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>/g)].map((m) => m[1]
      .replace(/<(\w+)\b[^>]*>[\s\S]*?<\/\1>/g, ' ')
      .replace(/\{[^{}]*\}/g, '')
      .replace(/\(\s*\)/g, '')
      .replace(/\s+/g, ' ')
      .trim())
  }
  const prealables = module.split('export const CARTES_DE_CLOTURE')[0]

  it('lit bien les titres des cartes — le plancher qui distingue « rien à redire » d’« aveugle »', () => {
    expect(titres(cloture).length).toBeGreaterThanOrEqual(15)
  })

  it('reprend chaque carte, ou l’écarte avec sa raison', () => {
    expect(titres(cloture).filter((t) => !(t in CARTES_DE_CLOTURE))).toEqual([])
  })

  it('ne nomme que des cartes qui existent, et des préalables qui existent', () => {
    const lus = new Set(titres(cloture))
    for (const [titre, sort] of Object.entries(CARTES_DE_CLOTURE)) {
      expect(lus.has(titre), `« ${titre} » n'est pas une carte de Clôture`).toBe(true)
      if ('prealable' in sort) expect(new RegExp(`id: '${sort.prealable}'`).test(prealables), sort.prealable).toBe(true)
    }
  })

  it('lit un titre écrit sur plusieurs lignes, avec un badge et un compte', () => {
    const source = `<h3 style={{ marginTop: 0, display: 'flex' }}>
      Pièces en défaut <span className="badge">à traiter</span>
    </h3>
    <h3 style={{ marginTop: 0 }}>Amortissements sans justificatif ({liste.length})</h3>`
    expect(titres(source)).toEqual(['Pièces en défaut', 'Amortissements sans justificatif'])
  })
})

// CHAQUE POINT EN ERREUR DE LA CHECKLIST EST REPRIS OU ÉCARTÉ AVEC SA RAISON. La Checklist dit ce qui ne va pas
// dans le dossier ; un défaut qu'elle signale en erreur ne se fige pas. Un contrôle ajouté demain à la Checklist
// doit se poser la question de la validation : ce test le refuse tant qu'il ne figure dans aucune des deux listes.
describe('prealablesDeValidation — la couverture des points de la Checklist', () => {
  // Les points de la Checklist vivent dans lib/pointsDeLaChecklist.ts depuis l'étape R3 de la révision ; l'écran est
  // relu aussi, pour qu'un point qu'on y écrirait de nouveau en dur ne passe pas inaperçu.
  const checklist = [new URL('../pages/dossier/ChecklistTab.tsx', import.meta.url), new URL('./pointsDeLaChecklist.ts', import.meta.url)]
    .map((chemin) => readFileSync(chemin, 'utf8')).join('\n')
  const module = readFileSync(new URL('./prealablesValidation.ts', import.meta.url), 'utf8')

  // Les points écrits `{ id: '…', … severite: 'erreur' … }`, sur une ou plusieurs lignes : on lit chaque objet
  // jusqu'à son accolade fermante, jamais « la ligne ».
  function pointsEnErreur(source: string): string[] {
    const points: string[] = []
    for (const m of source.matchAll(/\{\s*id: '([a-z0-9-]+)'/g)) {
      let profondeur = 0
      let i = m.index!
      for (; i < source.length; i++) {
        if (source[i] === '{') profondeur++
        else if (source[i] === '}' && --profondeur === 0) break
      }
      if (/severite: 'erreur'/.test(source.slice(m.index!, i))) points.push(m[1])
    }
    return points
  }
  const repris = (id: string) => new RegExp(`id: '${id}'`).test(module.split('export const POINTS_DE_LA_CHECKLIST_ECARTES')[0])

  it('lit bien les points de la Checklist — le plancher qui distingue « rien à redire » d’« aveugle »', () => {
    expect(pointsEnErreur(checklist).length).toBeGreaterThanOrEqual(25)
  })

  it('reprend chaque point en erreur, ou l’écarte avec sa raison', () => {
    const orphelins = pointsEnErreur(checklist).filter((id) => !repris(id) && !(id in POINTS_DE_LA_CHECKLIST_ECARTES))
    expect(orphelins).toEqual([])
  })

  it('n’écarte que des points qui existent, et qu’il ne reprend pas aussi', () => {
    const points = new Set(pointsEnErreur(checklist))
    for (const id of Object.keys(POINTS_DE_LA_CHECKLIST_ECARTES)) {
      expect(points.has(id), `« ${id} » n'est pas un point en erreur de la Checklist`).toBe(true)
      expect(repris(id), `« ${id} » est écarté et repris à la fois`).toBe(false)
    }
  })

  // Le lecteur lui-même, sur une source synthétique : un point en erreur écrit sur plusieurs lignes est lu, un
  // point en « attention » ne l'est pas.
  it('lit un point écrit sur plusieurs lignes, et ignore un point en attention', () => {
    const source = `[
      { id: 'a', label: 'x', nb: 1, severite: 'attention' },
      {
        id: 'b', label: 'y',
        nb: 2, severite: 'erreur', detail: { texte: '}' === '}' ? 'z' : 'w' },
      },
    ]`
    expect(pointsEnErreur(source)).toEqual(['b'])
  })

  // LES DEUX POINTS DES VENTES FACTURÉES (ligne 28.65, étape VF5f) : en « attention » dans la Vue d'ensemble — ils disent
  // un geste à faire, pas une anomalie du brouillon —, et REPRIS par la validation depuis l'étape VF7c (conception de VF7,
  // § 3 d), comme elle reprend les mouvements à traiter : sous leurs identifiants, aux mots de la base, ni écartés.
  it('tient « mouvements réservés » et « encaissements sans mouvement » en attention, et les reprend dans la validation (VF7c)', () => {
    const points = readFileSync(new URL('./pointsDeLaChecklist.ts', import.meta.url), 'utf8')
    for (const id of ['mouvements-reserves', 'encaissements-sans-mouvement']) {
      const debut = points.indexOf(`id: '${id}'`)
      expect(debut, `« ${id} » n'est pas un point de la Checklist`).toBeGreaterThan(0)
      expect(points.slice(debut, points.indexOf('}', debut))).toContain("severite: 'attention'")
      expect(pointsEnErreur(checklist)).not.toContain(id)
      expect(repris(id), `« ${id} » n'est pas repris par la validation`).toBe(true)
      expect(id in POINTS_DE_LA_CHECKLIST_ECARTES).toBe(false)
    }
  })

  // LES DEUX POINTS DE LA JUMELLE INVERSÉE (étape VF6e) : en « attention ». La pièce à désigner ne se valide pas sans sa
  // marque — la base la refuse (G3) — et, validée avant la bascule, compte comme hier ; la vente déclarée dont le montant est
  // celui d'une facture source est un symptôme, qui ne décide rien (VF6-Q4). Ni l'un ni l'autre ne retient la validation ;
  // la vente comptée deux fois, elle, reste un préalable bloquant, dans les deux régimes.
  it('tient « exemplaires à désigner » et « ventes hors factures à vérifier » en attention, et « ventes en double » reprise', () => {
    const points = readFileSync(new URL('./pointsDeLaChecklist.ts', import.meta.url), 'utf8')
    for (const id of ['exemplaires-a-designer', 'ventes-hors-factures-a-verifier']) {
      const debut = points.indexOf(`id: '${id}'`)
      expect(debut, `« ${id} » n'est pas un point de la Checklist`).toBeGreaterThan(0)
      expect(points.slice(debut, points.indexOf('}', debut))).toContain("severite: 'attention'")
      expect(pointsEnErreur(checklist)).not.toContain(id)
      expect(repris(id), `« ${id} » est repris par la validation`).toBe(false)
      expect(id in POINTS_DE_LA_CHECKLIST_ECARTES).toBe(false)
    }
    expect(pointsEnErreur(checklist)).toContain('ventes-en-double')
    expect(repris('ventes-en-double')).toBe(true)
  })
})

// LE VIREMENT MIXTE (chantier EC-Q3, étape VF5h) : l'exemplaire d'une facture d'avant la bascule, qu'un crédit classé par
// ses encaissements paie, se date par lui (`partsEncaissees`, lib/rattachement.ts) — dans les préalables comme dans la
// 2035. Sans ses parts, il retomberait à sa date de facture : ses écritures, datées par le virement, se diraient « à
// régénérer », et l'exercice de sa facture deviendrait le premier à valider.
describe('prealablesDeValidation et prochainExerciceAValider — la pièce qu’un virement mixte paie (étape VF5h)', () => {
  const RECETTE_D_AVANT = piece('pv', {
    type_piece: 'vente', categorie_id: 'c-recettes', tiers: 'Client d’avant', date_piece: '2025-12-15', montant_ttc: 60, facture_id: 'fa',
  })
  // Le crédit de janvier, classé par ses encaissements : celui de la facture source, et les 60 € de la facture d'avant.
  const VIREMENT_MIXTE = ligne('mx', { date: '2026-01-08', libelle: 'VIR CLIENT', montant: 179.5, encaissements_de_factures: true })
  const PARTS: PartEncaissee[] = [{ ligne_bancaire_id: 'mx', piece_id: 'pv', montant: 60 }]
  const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
  // Ses écritures telles que la génération les écrit : à la date du virement, sa banque sur lui.
  const ECRITES = lignesPourPiece('d1', RECETTE_D_AVANT, { compte: '706000', immobilisation: false }, false,
    paiementsDesPieces([VIREMENT_MIXTE], [], PARTS, []).get('pv') ?? [], TRESORERIE, banquesDuDossier({ etat: 'sans_objet' }, TRESORERIE.plan), PARTS_PERSONNELLES_ABSENTES)
    .map((l, i) => ecriture(`ev${i}`, { ...l, piece_id: 'pv', ligne_bancaire_id: l.ligne_bancaire_id ?? null }))

  it('les écritures de la pièce sont celles de son paiement par le virement : 2025 n’a rien à régénérer', () => {
    expect(ECRITES.map((e) => e.date)).toEqual(['2026-01-08', '2026-01-08'])
    expect(ECRITES.find((e) => e.compte === COMPTE_BANQUE)).toMatchObject({ sens: 'debit', montant: 60, ligne_bancaire_id: 'mx' })
    const avec = (encaissees: PartEncaissee[]) => donnees({
      piecesValidees: [P1, RECETTE_D_AVANT], categories: [ACHATS, RECETTES], lignes: [L1, VIREMENT_MIXTE],
      ecritures: [E1, E2, ...ECRITES], encaissees,
    })
    expect(ids(avec(PARTS))).not.toContain('desynchronisees')
    // Sans les parts du virement mixte, la pièce compterait le 15/12/2025, et ses écritures de 2026 seraient « à régénérer ».
    expect(prealable(avec([]), 'desynchronisees')?.nb).toBe(1)
  })

  it('le premier exercice à valider est celui du virement, pas celui de la facture', () => {
    const avec = (encaissees: PartEncaissee[]) => prochainExerciceAValider(donnees({
      piecesValidees: [P1, { ...RECETTE_D_AVANT, date_piece: '2024-12-15' }], categories: [ACHATS, RECETTES],
      lignes: [L1, { ...VIREMENT_MIXTE, date: '2025-01-08' }], encaissees,
    }))
    expect(avec(PARTS)).toBe(2025)
    expect(avec([])).toBe(2024)
  })
})

// ── CE QUE LA BASE REFUSE POUR LES VENTES FACTURÉES (chantier EC-Q3, étape VF7b), CONFRONTÉ ────────────────────────────
// `REFUS_VENTES_FACTUREES_DE_LA_VALIDATION` redit les refus que la migration `validation_des_ventes_facturees` ajoute à
// `valider_exercice` : leurs mots, leurs codes, leurs valeurs, leur ordre et leur place parmi les refus d'hier, dans le texte
// exporté ; et l'essai (supabase/essais/validationDesVentesFacturees.sql) les exige de la base, chacun sous ses mots et son
// code, comme il n'exige rien que le texte d'une fonction ne dise.
describe('les refus de la validation pour les ventes facturées (étape VF7b) — le texte de valider_exercice et l’essai', () => {
  const sql = derniereDefinitionSql('valider_exercice')
  const messages = messagesSql(sql)
  const codes = codesSql(sql)
  const valeurs = argumentsSql(sql)
  const modeles: readonly string[] = REFUS_VENTES_FACTUREES_DE_LA_VALIDATION.map((r) => r.modele)
  const rangs = modeles.map((m) => messages.indexOf(m))
  const essai = readFileSync(new URL('../../supabase/essais/validationDesVentesFacturees.sql', import.meta.url), 'utf8')
  const exiges = (texte: string) => etapesDe(texte).filter((e) => e.code !== '' && e.code !== 'OK')
  const exige = (texte: string, modele: string, code: string) =>
    exiges(texte).some((e) => e.code === code && correspondAuModele(modele, e.attendu))

  it('les mêmes messages, dans l’ordre du texte, sous les mêmes codes, autant de « % » que de valeurs', () => {
    expect(REFUS_VENTES_FACTUREES_DE_LA_VALIDATION).toHaveLength(7)
    expect(rangs.every((r) => r >= 0), rangs.join(',')).toBe(true)
    expect([...rangs].sort((a, b) => a - b)).toEqual(rangs)
    expect(new Set(REFUS_VENTES_FACTUREES_DE_LA_VALIDATION.map((r) => r.cle)).size).toBe(7)
    REFUS_VENTES_FACTUREES_DE_LA_VALIDATION.forEach((r, k) => {
      expect(codes[rangs[k]], r.cle).toBe(r.code)
      expect(r.modele.split('%').length - 1, r.cle).toBe(valeurs[rangs[k]].length)
    })
  })

  it('à leur place : le mouvement réservé avant les mouvements à traiter, le reste après eux, avant la 2035', () => {
    const anterieurs = messages.indexOf("Des mouvements bancaires antérieurs à l'ouverture du dossier restent à traiter : les ignorer avant la validation.")
    const aTraiter = messages.indexOf("L'exercice % porte des mouvements bancaires à traiter : ils se traitent avant la validation.")
    expect(anterieurs).toBeGreaterThan(0)
    expect(aTraiter).toBe(anterieurs + 1)
    // Les deux du mouvement réservé, juste avant ceux des mouvements à traiter ; les cinq autres, juste après eux, puis la
    // 2035 (son refus s'écrit « '%' », le message choisi selon le modèle comptable).
    expect(rangs.slice(0, 2)).toEqual([anterieurs - 2, anterieurs - 1])
    expect(rangs.slice(2)).toEqual([aTraiter + 1, aTraiter + 2, aTraiter + 3, aTraiter + 4, aTraiter + 5])
    expect(messages[aTraiter + 6]).toBe('%')
    expect(valeurs[aTraiter + 6].join(' ')).toContain("'La 2035 à valider manque.'")
  })

  it('les valeurs que la base y met : l’exercice de la date nommée, la date, la facture, le moyen, la source', () => {
    const v = (cle: string) => valeurs[rangs[REFUS_VENTES_FACTUREES_DE_LA_VALIDATION.findIndex((r) => r.cle === cle)]]
    const reserve = ['extract(year from v_mouvement.date)::integer', "to_char(v_mouvement.date, 'DD/MM/YYYY')", 'v_numero']
    expect(v('mouvement_reserve_credit')).toEqual(reserve)
    expect(v('mouvement_reserve_debit')).toEqual(reserve)
    expect(v('encaissement_sans_mouvement')).toEqual([
      'extract(year from v_encaissement.date_encaissement)::integer', 'v_encaissement.numero',
      "case v_encaissement.moyen when 'virement' then 'virement' else 'prélèvement' end",
      "to_char(v_encaissement.date_encaissement, 'DD/MM/YYYY')",
    ])
    for (const cle of ['a_ecrire', 'a_reecrire', 'a_retirer', 'ne_s_ecrit_pas']) {
      expect(v(cle), cle).toEqual(['extract(year from v_vente.jour)::integer', 'v_vente.nom'])
    }
  })

  it('les moyens qui retiennent, et leur nom ; les états de la source, dans l’ordre des refus', () => {
    expect(sql).toContain(`e.moyen in (${Object.keys(NOM_DU_MOYEN_SANS_MOUVEMENT).map((m) => `'${m}'`).join(', ')})`)
    expect(sql).toContain(`case v_encaissement.moyen when 'virement' then '${NOM_DU_MOYEN_SANS_MOUVEMENT.virement}' else '${NOM_DU_MOYEN_SANS_MOUVEMENT.prelevement}' end`)
    const etats = [...sql.matchAll(/if v_vente\.etat = '(\w+)' then/g)].map((m) => m[1])
    expect(etats).toEqual(['a_ecrire', 'a_reecrire', 'a_retirer'])
    expect(REFUS_VENTES_FACTUREES_DE_LA_VALIDATION.slice(3).map((r) => r.cle)).toEqual([...etats, 'ne_s_ecrit_pas'])
    // Ce sont les quatre états que rend la fonction des sources en défaut.
    const jugement = derniereDefinitionSql('ventes_facturees_de_l_exercice')
    for (const etat of ['ne_s_ecrit_pas', 'a_ecrire', 'a_retirer', 'a_reecrire']) expect(jugement, etat).toContain(` '${etat}'`)
  })

  it('vire au rouge sur une dérive plantée : un mot, deux refus permutés, un refus ajouté, un code changé', () => {
    const relus = (texte: string) => modeles.map((m) => messagesSql(texte).indexOf(m))
    // Les deux du réservé se suivent, et les cinq autres aussi.
    const tenu = (r: number[]) => r.every((x) => x >= 0) && r.every((x, i) => i === 0 || i === 2 || x === r[i - 1] + 1)
    const premier = `raise exception '${modeles[3].replace(/'/g, "''")}'`
    const second = `raise exception '${modeles[4].replace(/'/g, "''")}'`
    expect(sql).toContain(premier)
    expect(sql).toContain(second)
    expect(tenu(rangs)).toBe(true)
    expect(tenu(relus(sql.replace(premier, `${premier.slice(0, -1)} !'`)))).toBe(false)
    expect(tenu(relus(sql.replace(premier, '§').replace(second, premier).replace('§', second)))).toBe(false)
    expect(tenu(relus(sql.replace(second, `raise exception 'Un refus de plus.' using errcode = '23514'; ${second}`)))).toBe(false)
    const code = "using errcode = '23514'"
    const dernier = sql.indexOf(code, sql.indexOf(second))
    const plante = `${sql.slice(0, dernier)}using errcode = '22023'${sql.slice(dernier + code.length)}`
    expect(codesSql(plante)[messagesSql(plante).indexOf(modeles[4])]).toBe('22023')
  })

  it('l’essai exige chaque refus de la base, sous ses mots et son code', () => {
    expect(etapesDe(essai).length).toBeGreaterThan(60)
    for (const r of REFUS_VENTES_FACTUREES_DE_LA_VALIDATION) expect(exige(essai, r.modele, r.code), r.cle).toBe(true)
  })

  it('chaque refus que l’essai exige est dans le texte d’une fonction, sous le même code', () => {
    const raiseSql = ['valider_exercice', 'ecrire_vente_facturee', 'retirer_ecriture_vente_facturee', 'garder_ecritures_validees']
      .flatMap((nom) => {
        const texte = derniereDefinitionSql(nom)
        const lesCodes = codesSql(texte)
        return messagesSql(texte).map((m, i) => [m, lesCodes[i]] as const)
      })
    expect(exiges(essai).length).toBeGreaterThan(15)
    for (const e of exiges(essai)) {
      expect(raiseSql.some(([m, c]) => c === e.code && correspondAuModele(m, e.attendu)), `${e.titre} : ${e.code} ${e.attendu}`).toBe(true)
    }
  })

  it('vire au rouge sur un refus que l’essai n’exigerait plus, ou sous un autre code', () => {
    const r = REFUS_VENTES_FACTUREES_DE_LA_VALIDATION[2]
    expect(exige(essai, r.modele, '22023')).toBe(false)
    const plante = essai.replace(/— le rattacher avant la validation\./g, '— le rattacher avant la validation !')
    expect(plante).not.toBe(essai)
    expect(exige(plante, r.modele, r.code)).toBe(false)
  })

  // La migration reprend `valider_exercice` telle que `report_des_soldes` l'a laissée : sa garde exige ce corps-là, au
  // caractère près, et ses refus d'hier y restent, mot pour mot et dans leur ordre — la définition d'hier, ligne à ligne,
  // se retrouve dans la nouvelle, qui n'ajoute que des lignes.
  const fichiers = fichiersDuSchema()
  const migration = fichiers.find((f) => /\/\d{14}_validation_des_ventes_facturees\.sql$/.test(f.chemin))
  const avant = (() => {
    const rang = fichiers.findIndex((f) => f === migration)
    return definitionsSql('valider_exercice', fichiers.slice(0, rang)).at(-1)?.definition ?? ''
  })()
  // La définition que CETTE migration pose. Une migration postérieure la reprend — `champs_bnc_du_fec` (ligne 26.6, lot
  // FEC22b), qui y ajoute les quatre champs du FEC d'un BNC, puis `validation_des_paiements_par_la_caisse` (la relecture du
  // 01/11/2026), qui y ajoute le paiement d'une pièce par la caisse sans sa contrepartie ; préparées hors de l'export, puis
  // dans l'export le jour de leur application — et porte alors la dernière ; champsBncFiges.test.ts et
  // validationDesPaiementsParLaCaisse.test.ts confrontent chacune à la précédente. Ce garde-ci confronte donc ce que VF7b a
  // posé, où que soit la dernière.
  const posee = (() => {
    const texte = migration?.texte ?? ''
    const debut = texte.search(/create (or replace )?function public\.valider_exercice\(/i)
    return debut < 0 ? '' : texte.slice(debut, texte.indexOf('$$;', debut))
  })()
  // INAL2 (`empreinte_des_exercices_forme_2`, en production depuis le 10/11/2026) la reprend pour l'empreinte en forme 2 :
  // ses 41 refus, au caractère près et dans le même ordre, ceux que le module redit.
  // EXP58-Q2 (`codes_des_clients`, préparée) la reprend pour admettre le code d'une fiche en identification du client, ses
  // refus inchangés.
  const repriseDepuis = /\/\d{14}_(champs_bnc_du_fec|validation_des_paiements_par_la_caisse|empreinte_des_exercices_forme_2|codes_des_clients)\.sql$/

  it('la migration : ses refus d’hier au caractère près, la définition d’hier contenue ligne à ligne dans la nouvelle', () => {
    expect(migration).toBeDefined()
    expect(avant).toContain('create or replace function public.valider_exercice(')
    const derniere = definitionsSql('valider_exercice', fichiers).at(-1)?.chemin ?? ''
    expect(derniere === migration?.chemin || repriseDepuis.test(derniere), derniere).toBe(true)
    // Tant qu'elle est la dernière, la base exécute ce qu'elle pose.
    if (derniere === migration?.chemin) expect(sql).toBe(posee)
    const lesMessages = messagesSql(posee)
    const lesRangs = modeles.map((m) => lesMessages.indexOf(m))
    expect(lesRangs.every((r) => r >= 0), lesRangs.join(',')).toBe(true)
    expect(lesMessages.filter((m) => !modeles.includes(m))).toEqual(messagesSql(avant))
    expect(codesSql(posee).filter((_, i) => !lesRangs.includes(i))).toEqual(codesSql(avant))
    const neuves = posee.split('\n')
    let k = 0
    for (const ligne of avant.split('\n')) {
      while (k < neuves.length && neuves[k] !== ligne) k++
      expect(k < neuves.length, ligne).toBe(true)
      k++
    }
  })

  it('la migration : sa garde sur le corps d’hier, deux fonctions neuves hors de l’API, rien que le détecteur retiendrait', () => {
    const texte = (migration as { texte: string }).texte
    const corps = avant.slice(avant.indexOf('as $$') + 'as $$'.length)
    expect(texte).toContain(`'${createHash('md5').update(corps).digest('hex')}', 'report_des_soldes'`)
    expect(texte).toContain("'8c4c7a5a618de4a692d2494f9a197b0c', 'report_des_soldes'")
    for (const f of ['ecritures_attendues_de_la_periode(uuid, date, date)', 'ventes_facturees_de_l_exercice(uuid, integer)']) {
      expect(texte).toContain(`revoke execute on function public.${f} from public, anon, authenticated;`)
    }
    for (const nom of ['ecritures_attendues_de_la_periode', 'ventes_facturees_de_l_exercice']) {
      expect(derniereDefinitionSql(nom), nom).not.toContain('security definer')
    }
    expect(texte).not.toMatch(/\b(drop|delete|truncate|grant)\b/i)
    expect(texte).not.toMatch(/\b(create|alter) (table|policy|trigger)\b/i)
    expect(texte).not.toContain('\\')
  })
})

// ── LES VENTES FACTURÉES D'UN DOSSIER BASCULÉ, DITES AVANT LE CLIC (chantier EC-Q3, étape VF7c) ─────────────────────────
// Le dossier basculé de src/test/dossierBascule.ts (trois factures de services, un avoir, un virement du même jour, un chèque
// crédité le lendemain), composé, écrit comme la fonction de VF4b l'écrit, puis jugé. Chaque préalable de ses deux côtés :
// présent sous les mots de la base, absent quand la base ne refuserait pas — hors de l'exercice, ou dans un dossier qui n'a
// pas basculé, où rien ne change. Données FICTIVES.
describe('prealablesDeValidation — les ventes facturées d’un dossier basculé (VF7c)', () => {
  const ENGAGEMENT: ModeleComptable = { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
  const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
  const FRAIS_BANCAIRES: Categorie = {
    id: 'c-frais', dossier_id: null, code: 'frais_bancaires', libelle: 'Frais bancaires', ordre: 3, compte_comptable: '627000',
    poste_2035: 'Frais financiers',
  }
  type EncaissementDesSources = SourcesDesEcrituresDeVente['encaissements'][number]

  interface Bascule {
    sources?: SourcesDesEcrituresDeVente
    // Le brouillon que la fonction de VF4b écrirait pour la composition, retouché.
    brouillon?: (ecrit: EcritureBrouillon[]) => EcritureBrouillon[]
    modele?: ModeleComptable
    categories?: Categorie[]
    anneesValidees?: number[]
    autres?: Surcharges
  }
  function bascule(o: Bascule = {}): DonneesDeValidation {
    const sources = o.sources ?? sourcesDuDossierBascule()
    const modele = o.modele ?? ENGAGEMENT
    const c = composition(sources, modele.mode, modele.plan)
    const ecrit = brouillonDesVentes(c)
    const brouillon = o.brouillon ? o.brouillon(ecrit) : ecrit
    const anneesValidees = o.anneesValidees ?? []
    const ventes = ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE,
      acomptes: SANS_ACOMPTE, dossierId: sources.dossierId, factures: sources.factures, lignes: sources.lignes, encaissements: sources.encaissements, parts: sources.parts,
    })
    const categories = o.categories ?? []
    const base = donnees({
      modele, assujettiTva: true, piecesValidees: [], categories, ecritures: brouillon, lignes: sources.mouvements.map(ligneBancaire),
      anneesValidees, facturesSources: ventes.sources,
      etatsDesVentes: etatsDesVentesFacturees({ sources, brouillon, mode: modele.mode, plan: modele.plan, banques: { cas: 'role', compte: modele.plan.banque, connus: null }, anneesValidees, ventesParLesFactures: true }),
      ventesDeLaChecklist: ventesDeLaChecklist({ dossierId: sources.dossierId, etat: 'lue', sources }, frontiereDeValidation(anneesValidees)),
      ...o.autres,
    })
    if (modele.mode === 'engagement') return base
    // En trésorerie, la 2035 qui lit les ventes facturées et leurs écritures, et sa concordance avec le brouillon.
    const declaration = calculerDeclaration2035(
      2025, [], categories, [], [], [], true, paiementsDesPieces([], [], [], []), [], [], modele.plan, ventes, { etat: 'composees', composition: c }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS,
    )
    const concordance = concordance2035(declaration, base.ecritures, {
      piecesValidees: new Set(), piecesImmobilisees: new Set(),
      mouvementsDesVentesFacturees: new Set(sources.mouvements.filter((m) => m.encaissements_de_factures).map((m) => m.id)),
    }, null, SORTIES_ABSENTES_DE_LA_CONCORDANCE)
    return { ...base, declaration, concordance }
  }
  const bloquants = (d: DonneesDeValidation) => prealablesDeValidation(d).prealables.filter((p) => p.bloquant).map((p) => p.id)
  // Un encaissement que rien ne rattache au relevé, et son mouvement retiré du relevé.
  const sansMouvement = (s: SourcesDesEcrituresDeVente, id: string, o: Partial<EncaissementDesSources> = {}): SourcesDesEcrituresDeVente => {
    const e = s.encaissements.find((x) => x.id === id)!
    return {
      ...s,
      encaissements: s.encaissements.map((x) => (x.id === id ? { ...x, ligne_bancaire_id: null, ...o } : x)),
      mouvements: s.mouvements.filter((m) => m.id !== e.ligne_bancaire_id),
    }
  }
  // Le virement m1 laissé à traiter : réservé à l'encaissement e1 qui le cite.
  const avecReserve = (): SourcesDesEcrituresDeVente => {
    const s = sourcesDuDossierBascule()
    return { ...s, mouvements: s.mouvements.map((m) => (m.id === 'm1' ? { ...m, statut: 'non_rapprochee' as const, encaissements_de_factures: false } : m)) }
  }
  const unEncaissementDePlus = (s: SourcesDesEcrituresDeVente, o: Parameters<typeof encaissementVendu>[0]): SourcesDesEcrituresDeVente => {
    const { encaissement, part } = encaissementVendu(o)
    return { ...s, encaissements: [...s.encaissements, { ...encaissement, compte_contrepartie: null, cree_par: null }], parts: [...s.parts, part] }
  }

  // LA CAISSE D'UN DOSSIER BASCULÉ (ligne 26.6, étape C3b ; CAISSE-Q2, (A)) : les espèces d'une facture source encaissées le
  // jour d'une recette de caisse, sur la lecture même des ventes facturées. Non reconnues par la recette, elle est à revoir.
  it('la caisse : une recette qui ne reconnaît pas les espèces d’une facture de son jour est à revoir (C3b)', () => {
    const sources = sansMouvement(sourcesDuDossierBascule(), 'e1', { moyen: 'especes' })
    const recette = (reconnus: string[]) => operationDeCaisse({
      id: 'r1', genre: 'recette', date: '2025-11-20', montant: 40, categorie_id: HONORAIRES_CAISSE.id, encaissements_du_jour: reconnus,
    })
    const d = (r: OperationCaisse) => bascule({
      sources, modele: TRESORERIE, categories: [HONORAIRES_CAISSE], brouillon: (ecrit) => [...ecrit, ...lignesDeLaCaisse(r)],
      autres: { operationsDeCaisse: caisseLue([r]) },
    })
    const p = prealable(d(recette([])), 'recettes-de-caisse-a-revoir')
    expect(p).toMatchObject({ nb: 1, bloquant: true, cible: 'caisse' })
    expect(p!.detail).toMatch(/^le 20\/11\/2025, recette de 40,00\s€ \(F\d{4}-\d{4}\)\.$/)
    expect(ids(d(recette(['e1'])))).not.toContain('recettes-de-caisse-a-revoir')
  })

  it('un exercice tenu : aucun préalable bloquant, et chaque écriture de vente numérotée — dans les deux modèles', () => {
    for (const modele of [ENGAGEMENT, TRESORERIE]) {
      const d = bascule({ modele })
      const etat = prealablesDeValidation(d)
      expect(etat.prealables.filter((p) => p.bloquant)).toEqual([])
      expect(etat.validable).toBe(true)
      expect(etat.numerotation!.horsFec).toEqual([])
      expect(etat.numerotation!.lignes.map((l) => l.ecriture.id).sort()).toEqual(d.ecritures.map((e) => e.id).sort())
    }
  })

  it('mouvements-reserves : sous les mots de la base, avant les mouvements à traiter, qui ne le comptent plus', () => {
    const d = bascule({ sources: avecReserve() })
    const p = prealable(d, 'mouvements-reserves')!
    expect(p.bloquant).toBe(true)
    expect(p.message).toBe(motsDeLaBase('mouvement_reserve_credit', [2025, '20/11/2025', 'F2025-0001']))
    expect(p.message).toBe("L'exercice 2025 porte un mouvement du 20/11/2025 réservé à l'encaissement de la facture F2025-0001 : le classer par ses encaissements avant la validation.")
    expect(p.detail).toMatch(/^1 mouvement concerné : le 20\/11\/2025/)
    expect(ids(d)).not.toContain('mouvements-a-traiter')
    // Un autre mouvement à traiter se dit toujours, et lui seul.
    const reserve = avecReserve()
    const autre = bascule({ sources: reserve, autres: { lignes: [...reserve.mouvements.map(ligneBancaire), ligne('l9', { statut: 'non_rapprochee', date: '2025-12-01' })] } })
    expect(ids(autre).indexOf('mouvements-reserves')).toBeLessThan(ids(autre).indexOf('mouvements-a-traiter'))
    expect(prealable(autre, 'mouvements-a-traiter')?.detail).toBe('1 mouvement concerné')
  })

  it('mouvements-reserves : un débit, sous les mots de ses contre-passations', () => {
    const d = bascule({ sources: avecReserve() })
    const lue = d.ventesDeLaChecklist!
    if (lue.etat !== 'lue') throw new Error('la Vue d’ensemble n’a pas lu les ventes')
    const debit = { ...d, ventesDeLaChecklist: { ...lue, reserves: lue.reserves.map((m) => ({ ...m, montant: -120 })) } }
    expect(prealable(debit, 'mouvements-reserves')?.message).toBe(
      "L'exercice 2025 porte un mouvement du 20/11/2025 réservé à la contre-passation d'un encaissement de la facture F2025-0001 : le classer par ses contre-passations avant la validation.",
    )
  })

  it('mouvements-reserves : de l’autre côté, ni un réservé de l’exercice suivant, ni un dossier qui n’a pas basculé', () => {
    const s = avecReserve()
    const enJanvier = {
      ...s,
      encaissements: s.encaissements.map((e) => (e.id === 'e1' ? { ...e, date_encaissement: '2026-01-05' } : e)),
      mouvements: s.mouvements.map((m) => (m.id === 'm1' ? { ...m, date: '2026-01-05' } : m)),
    }
    const d = bascule({ sources: enJanvier })
    expect(ids(d)).not.toContain('mouvements-reserves')
    expect(ids(d)).not.toContain('mouvements-a-traiter')
    // Le même mouvement dans un dossier qui n'a pas basculé : un mouvement à traiter, comme hier.
    const hier = donnees({ lignes: [L1, ligne('l9', { statut: 'non_rapprochee', date: '2025-11-20' })] })
    expect(ids(hier)).toContain('mouvements-a-traiter')
    expect(ids(hier)).not.toContain('mouvements-reserves')
  })

  it('encaissements-sans-mouvement : un virement ou un prélèvement sans son mouvement, sous les mots de la base', () => {
    const virement = bascule({ sources: sansMouvement(sourcesDuDossierBascule(), 'e1') })
    const p = prealable(virement, 'encaissements-sans-mouvement')!
    expect(p.bloquant).toBe(true)
    expect(p.message).toBe("L'exercice 2025 porte un encaissement de la facture F2025-0001 par virement du 20/11/2025, sans son mouvement : il manque au relevé, ou n'y est pas rattaché — le rattacher avant la validation.")
    expect(p.detail).toMatch(/^1 encaissement concerné : F2025-0001 \(virement du 20\/11\/2025, 120,00\s€\)/)
    const prelevement = bascule({ sources: sansMouvement(sourcesDuDossierBascule(), 'e1', { moyen: 'prelevement' }) })
    expect(prealable(prelevement, 'encaissements-sans-mouvement')?.message).toMatch(/par prélèvement du 20\/11\/2025, sans son mouvement/)
    expect(ids(prelevement)).not.toContain('encaissements-en-cours')
  })

  it('encaissements-sans-mouvement : de l’autre côté, un chèque en cours au 511 (un avertissement nommé), un virement de l’exercice suivant', () => {
    const cheque = bascule({ sources: sansMouvement(sourcesDuDossierBascule(), 'e2') })
    expect(bloquants(cheque)).toEqual([])
    expect(prealablesDeValidation(cheque).validable).toBe(true)
    const p = prealable(cheque, 'encaissements-en-cours')!
    expect(p).toMatchObject({ bloquant: false, nb: 1, cible: 'banque' })
    expect(p.message).toMatch(/au 31 décembre 2025 : un en-cours, au 511/)
    expect(p.detail).toMatch(/^F2025-0002 \(chèque du 21\/11\/2025, 100,00\s€\)\.$/)
    const s = sourcesDuDossierBascule()
    const enJanvier = sansMouvement({
      ...s, encaissements: s.encaissements.map((e) => (e.id === 'e1' ? { ...e, date_encaissement: '2026-01-05' } : e)),
    }, 'e1')
    expect(ids(bascule({ sources: enJanvier }))).not.toContain('encaissements-sans-mouvement')
  })

  it('ventes-facturees-a-ecrire : à écrire, la première nommée sous les mots de la base, et rien parmi les orphelines', () => {
    const d = bascule({ brouillon: (b) => b.filter((l) => l.encaissement_id !== 'e2') })
    const p = prealable(d, 'ventes-facturees-a-ecrire')!
    expect(p).toMatchObject({ bloquant: true, cible: 'ecritures', nb: null })
    expect(p.message).toMatch(/^L'exercice 2025 porte une vente facturée qui n'est pas écrite : l’encaissement du 21\/11\/2025 de la facture F2025-0002 \(Clinique du Parc, chèque, 100,00\s€\) — l'écrire avant la validation\.$/)
    expect(p.detail).toMatch(/^1 vente facturée concernée : .* \(à écrire\)\. Dans Écritures, la section « Ventes facturées »/)
    expect(ids(d)).not.toContain('ecritures-orphelines')
  })

  it('ventes-facturees-a-ecrire : à réécrire et à retirer — leurs lignes hors de la numérotation, nommées ici, pas orphelines', () => {
    const reecrire = bascule({ brouillon: (b) => b.map((l) => (l.encaissement_id === 'e1' && l.sens === 'credit' ? { ...l, montant: l.montant + 1 } : l)) })
    const etat = prealablesDeValidation(reecrire)
    expect(etat.numerotation!.horsFec.length).toBeGreaterThan(0)
    expect(etat.numerotation!.horsFec.every((e) => e.encaissement_id === 'e1')).toBe(true)
    expect(ids(reecrire)).not.toContain('ecritures-orphelines')
    expect(prealable(reecrire, 'ventes-facturees-a-ecrire')?.message).toMatch(/dont l'écriture proposée n'est plus celle que sa source commande : l’encaissement du 20\/11\/2025 de la facture F2025-0001 .* — la réécrire avant la validation\.$/)
    // Un encaissement retiré dont les lignes restent au brouillon : à retirer.
    const s = sourcesDuDossierBascule()
    const ecrites = brouillonDesVentes(composition(s, 'engagement', PLAN_PAR_DEFAUT))
    const retire = bascule({
      sources: { ...s, encaissements: s.encaissements.map((e) => (e.id === 'e2' ? { ...e, retire_le: '2025-12-01T10:00:00Z' } : e)) },
      brouillon: () => ecrites,
    })
    expect(prealablesDeValidation(retire).numerotation!.horsFec.length).toBeGreaterThan(0)
    expect(ids(retire)).not.toContain('ecritures-orphelines')
    expect(prealable(retire, 'ventes-facturees-a-ecrire')?.message).toMatch(/porte l'écriture proposée d'une vente facturée qui n'a plus rien à écrire : l’encaissement du 21\/11\/2025 de la facture F2025-0002 .* — la retirer avant la validation\.$/)
  })

  it('ventes-facturees-a-ecrire : une vente qui ne s’écrit pas — le compte d’une compensation à choisir', () => {
    const avecCompensation = unEncaissementDePlus(sourcesDuDossierBascule(), {
      id: 'e3', facture_id: 'f2', date_encaissement: '2025-12-01', montant: 20, moyen: 'compensation',
    })
    const p = prealable(bascule({ sources: avecCompensation }), 'ventes-facturees-a-ecrire')!
    expect(p.message).toMatch(/^L'exercice 2025 porte une vente facturée qui ne s'écrit pas : l’encaissement du 01\/12\/2025 de la facture F2025-0002 .* — lever ce qui la retient avant la validation\.$/)
    expect(p.detail).toMatch(/\(ne s’écrit pas\)/)
  })

  it('ventes-facturees-a-ecrire : de l’autre côté, une source de l’exercice suivant, et l’orpheline d’un dossier qui n’a pas basculé', () => {
    const enJanvier = unEncaissementDePlus(sourcesDuDossierBascule(), {
      id: 'e4', facture_id: 'f2', date_encaissement: '2026-01-10', montant: 40, moyen: 'cheque',
    })
    const d = bascule({ sources: enJanvier, brouillon: (b) => b.filter((l) => l.encaissement_id !== 'e4') })
    expect(ids(d)).not.toContain('ventes-facturees-a-ecrire')
    expect(prealablesDeValidation(d).validable).toBe(true)
    // Écrit, ou écrit puis devenu à réécrire : ses lignes de janvier ne regardent pas 2025.
    expect(ids(bascule({ sources: enJanvier }))).not.toContain('ventes-facturees-a-ecrire')
    const perime = bascule({ sources: enJanvier, brouillon: (b) => b.map((l) => (l.encaissement_id === 'e4' && l.sens === 'debit' ? { ...l, montant: l.montant + 1 } : l)) })
    expect(ids(perime)).not.toContain('ventes-facturees-a-ecrire')
    // Une vente qui ne s'écrit pas, datée de janvier suivant, ou d'un exercice que la validation fige déjà : pas en 2025.
    for (const [date, anneesValidees] of [['2026-01-15', []], ['2024-12-01', [2024]]] as const) {
      const compensation = unEncaissementDePlus(sourcesDuDossierBascule(), {
        id: 'e5', facture_id: 'f2', date_encaissement: date, montant: 20, moyen: 'compensation',
      })
      const x = bascule({ sources: compensation, anneesValidees: [...anneesValidees], autres: { anneesValidees: [...anneesValidees] } })
      expect(x.etatsDesVentes?.etat === 'lus' && x.etatsDesVentes.sources.some((v) => v.cle === 'encaissement|e5' && v.etat === 'ne_s_ecrit_pas')).toBe(true)
      expect(ids(x), date).not.toContain('ventes-facturees-a-ecrire')
    }
    // La même ligne dans un dossier qui n'a pas basculé : rien ne la rattache, comme hier.
    const hier = donnees({ ecritures: [E1, E2, ecriture('v1', { piece_id: null, encaissement_id: 'e1', compte: '411000', sens: 'credit', montant: 120 })] })
    expect(prealable(hier, 'ecritures-orphelines')?.nb).toBe(1)
    expect(ids(hier)).not.toContain('ventes-facturees-a-ecrire')
    // Et dans un dossier basculé, une ligne que rien ne rattache, sans vente, reste orpheline.
    const orpheline = bascule({
      brouillon: (b) => [...b, ecriture('o1', { piece_id: null, date: '2025-06-01' }), ecriture('o2', { piece_id: null, date: '2025-06-01', compte: COMPTE_BANQUE, sens: 'credit' })],
    })
    expect(prealable(orpheline, 'ecritures-orphelines')?.nb).toBe(2)
  })

  it('la concordance des frais d’un mouvement d’encaissements reste bloquante sur un exercice numéroté', () => {
    const s = sourcesDuDossierBascule()
    const avecFrais = { ...s, mouvements: s.mouvements.map((m) => ({ ...m, montant: m.montant - 2 })) }
    const tenu = bascule({ sources: avecFrais, modele: TRESORERIE, categories: [FRAIS_BANCAIRES] })
    const etat = prealablesDeValidation(tenu)
    expect(etat.validable).toBe(true)
    expect(etat.numerotation!.lignes.filter((l) => l.ecriture.compte === '627000')).toHaveLength(2)
    // Sans catégorie « Frais bancaires », la 2035 ne compte pas les frais que les écritures portent : numérotées, elles
    // n'en sont pas moins en écart — la concordance retient la validation, et rien d'autre ne s'en charge à sa place.
    const sansPoste = bascule({ sources: avecFrais, modele: TRESORERIE, categories: [] })
    expect(bloquants(sansPoste)).toEqual(['concordance', 'exclusions-2035'])
    expect(prealable(sansPoste, 'concordance')!.nb).toBeGreaterThan(0)
    expect(prealablesDeValidation(sansPoste).numerotation!.horsFec).toEqual([])
  })

  it('anneesActives apprend les dates des ventes facturées : un exercice qui n’a qu’elles se valide d’abord', () => {
    const s = sourcesDuDossierBascule()
    const en2024: SourcesDesEcrituresDeVente = {
      ...s,
      factures: s.factures.map((f) => ({ ...f, date_emission: f.date_emission.replace('2025', '2024') })),
      encaissements: s.encaissements.map((e) => ({ ...e, date_encaissement: e.date_encaissement.replace('2025', '2024'), ligne_bancaire_id: null })),
      mouvements: [],
    }
    // Ni écriture ni mouvement de 2024 : seules les ventes facturées y sont datées.
    const d = bascule({ sources: en2024, autres: { piecesValidees: [P1], lignes: [L1], ecritures: [E1, E2] } })
    expect(prochainExerciceAValider(d)).toBe(2024)
    expect(prealable(d, 'exercice-anterieur-d-abord')?.exercice).toBe(2024)
    expect(prochainExerciceAValider({ ...d, etatsDesVentes: { etat: 'sans_objet' } })).toBe(2025)
    // En trésorerie, une facture de services que rien n'encaisse encore n'écrit rien : son émission date l'exercice quand même.
    const seule: SourcesDesEcrituresDeVente = {
      ...en2024, factures: en2024.factures.filter((f) => f.id === 'f1'), lignes: en2024.lignes.filter((l) => l.facture_id === 'f1'),
      encaissements: [], parts: [],
    }
    const t = bascule({ sources: seule, modele: TRESORERIE, autres: { piecesValidees: [P1], lignes: [L1], ecritures: [E1, E2] } })
    expect(t.etatsDesVentes?.etat === 'lus' && t.etatsDesVentes.contexte.composition.ecritures).toEqual([])
    expect(prochainExerciceAValider(t)).toBe(2024)
  })

  it('lecture-partielle : des ventes facturées pas encore lues, lues en partie, ou qui ne se tiennent pas', () => {
    const d = bascule()
    expect(d.ventesDeLaChecklist?.etat).toBe('lue')
    const cas: [Partial<DonneesDeValidation>, RegExp][] = [
      [{ etatsDesVentes: null }, /les ventes facturées ne sont pas encore lues/],
      [{ ventesDeLaChecklist: null }, /les ventes facturées ne sont pas encore lues/],
      [{ etatsDesVentes: { etat: 'incomplete', motif: 'les encaissements : lecture refusée' } }, /les ventes facturées : les encaissements : lecture refusée/],
      [{ etatsDesVentes: { etat: 'incoherent', dossierId: 'd1', motif: 'une écriture cite une facture inconnue' } }, /une écriture cite une facture inconnue/],
      [{ ventesDeLaChecklist: { etat: 'incomplete', motif: 'les mouvements du relevé' } }, /les ventes facturées : les mouvements du relevé/],
      [{ etatsDesVentes: { etat: 'sans_objet' } }, /ne se tiennent pas entre elles/],
      [{ ventesDeLaChecklist: { etat: 'sans_objet' } }, /ne se tiennent pas entre elles/],
    ]
    for (const [o, motif] of cas) {
      const etat = prealablesDeValidation({ ...d, ...o })
      expect(etat.prealables.map((p) => p.id)).toEqual(['lecture-partielle'])
      expect(etat.prealables[0].message).toMatch(motif)
      expect(etat.numerotation).toBeNull()
    }
  })
})

// LA CAISSE (ligne 26.6, étape C3b ; lib/controlesDeLaCaisse.ts) : ses écritures numérotées avec les autres, au journal de leur
// genre ; trois préalables bloquants — une opération à reprendre, une caisse négative, une recette à revoir — et les recettes
// de caisse dans `exclusions-2035`, sous une phrase qui les nomme. La caisse absente (le drapeau baissé) ne change rien, et
// pas encore revenue ou lue en partie, la validation se suspend. Des jeux FICTIFS.
describe('prealablesDeValidation — la caisse (étape C3b)', () => {
  const IDS_DE_LA_CAISSE = ['caisse-a-reprendre', 'caisse-negative', 'recettes-de-caisse-a-revoir']
  const idsDeLaCaisse = (d: DonneesDeValidation) => ids(d).filter((id) => IDS_DE_LA_CAISSE.includes(id))

  it('lue, à jour : aucun préalable de plus, et ses écritures dans la numérotation que la validation figera', () => {
    const d = donnees({ ecritures: [E1, E2, ...lignesDeLaCaisse(APPORT), ...lignesDeLaCaisse(PRELEVEMENT)], operationsDeCaisse: caisseLue([APPORT, PRELEVEMENT]) })
    const etat = prealablesDeValidation(d)
    expect(etat.prealables).toEqual([])
    expect(etat.numerotation!.horsFec).toEqual([])
    expect(etat.numerotation!.lignes.filter((l) => l.ecriture.operation_caisse_id).map((l) => [l.ecriture.id, l.journal, l.numero, l.pieceRef]))
      .toEqual([
        ['a1-0', 'OD', 1, 'Caisse du 02/03/2025'], ['a1-1', 'OD', 1, 'Caisse du 02/03/2025'],
        ['p1-1', 'OD', 2, 'Caisse du 05/03/2025'], ['p1-0', 'OD', 2, 'Caisse du 05/03/2025'],
      ])
  })

  it('pas encore revenue, ou lue en partie : la validation se suspend', () => {
    const etat = prealablesDeValidation(donnees({ operationsDeCaisse: null }))
    expect(etat.prealables.map((p) => [p.id, p.bloquant])).toEqual([['lecture-partielle', true]])
    expect(etat.prealables[0].message).toContain('la caisse du dossier n’est pas lue en entier')
    expect(etat.numerotation).toBeNull()
  })

  it('NEUTRE : la caisse absente ne dit rien de plus — mais une ligne de caisse que rien ne lit ne se numérote pas', () => {
    expect(ids(donnees())).toEqual([])
    expect(ids(donnees({ operationsDeCaisse: caisseLue([]) }))).toEqual([])
    expect(ids(donnees({ ecritures: [E1, E2, ...lignesDeLaCaisse(APPORT)] }))).toEqual(['ecritures-orphelines'])
  })

  it('caisse-a-reprendre : l’écriture manque, ou ne suit plus — dans l’exercice seulement', () => {
    const p = prealable(donnees({ ecritures: [E1, E2, ...lignesDeLaCaisse(APPORT)], operationsDeCaisse: caisseLue([APPORT, PRELEVEMENT]) }), 'caisse-a-reprendre')!
    expect([p.nb, p.bloquant, p.cible]).toEqual([1, true, 'caisse'])
    expect(p.message).toContain('retirer l\'opération et la saisir de nouveau avant la validation')
    expect(p.detail!.replace(/[\u00a0\u202f]/g, ' ')).toBe('le 05/03/2025, prélèvement de 30,00 € (écriture absente).')
    const decalee = lignesDeLaCaisse(APPORT).map((e) => ({ ...e, compte: e.compte === PLAN_PAR_DEFAUT.caisse ? '531000' : e.compte }))
    expect(prealable(donnees({ ecritures: [E1, E2, ...decalee], operationsDeCaisse: caisseLue([APPORT]) }), 'caisse-a-reprendre')!.nb).toBe(1)
    // Une opération de l'exercice suivant ne retient pas celui-ci.
    const plusTard = operationDeCaisse({ id: 'a9', date: '2026-01-15' })
    expect(idsDeLaCaisse(donnees({ operationsDeCaisse: caisseLue([plusTard]) }))).toEqual([])
  })

  it('caisse-negative : défensif, le jour et le solde sous les mots de la base', () => {
    const P80 = { ...PRELEVEMENT, montant: 80 }
    const p = prealable(donnees({ ecritures: [E1, E2, ...lignesDeLaCaisse(APPORT), ...lignesDeLaCaisse(P80)], operationsDeCaisse: caisseLue([APPORT, P80]) }), 'caisse-negative')!
    expect([p.nb, p.bloquant, p.cible]).toEqual([null, true, 'caisse'])
    expect(p.message.replace(/[\u00a0\u202f]/g, ' ')).toBe('La caisse est négative le 05/03/2025 (−30,00 €) : son solde est débiteur ou nul. Saisir les recettes '
      + 'en espèces qui manquent, ou retirer la sortie d\'espèces qui la vide, avant la validation.')
    // Négative l'exercice suivant seulement : celui-ci n'est pas retenu.
    const P26 = { ...P80, date: '2026-02-01' }
    expect(idsDeLaCaisse(donnees({ ecritures: [E1, E2, ...lignesDeLaCaisse(APPORT), ...lignesDeLaCaisse(P26)], operationsDeCaisse: caisseLue([APPORT, P26]) }))).toEqual([])
  })

  it('recettes-de-caisse-a-revoir : l’ensemble reconnu de son jour n’est plus celui de la caisse (CAISSE-Q2)', () => {
    const R = operationDeCaisse({ id: 'r1', genre: 'recette', date: '2025-03-12', montant: 120, categorie_id: HONORAIRES_CAISSE.id, encaissements_du_jour: ['e-perdu'] })
    const d = donnees({ categories: [ACHATS, HONORAIRES_CAISSE], ecritures: [E1, E2, ...lignesDeLaCaisse(R)], operationsDeCaisse: caisseLue([R]) })
    const p = prealable(d, 'recettes-de-caisse-a-revoir')!
    expect([p.nb, p.bloquant]).toEqual([1, true])
    expect(p.detail!.replace(/[\u00a0\u202f]/g, ' ')).toBe('le 12/03/2025, recette de 120,00 € (sans numéro).')
    expect(idsDeLaCaisse(donnees({
      categories: [ACHATS, HONORAIRES_CAISSE], ecritures: [E1, E2, ...lignesDeLaCaisse({ ...R, encaissements_du_jour: [] })],
      operationsDeCaisse: caisseLue([{ ...R, encaissements_du_jour: [] }]),
    }))).toEqual([])
  })

  it('exclusions-2035 : la phrase d’hier sans recette de caisse exclue ; nommée, et comptée, avec', () => {
    const base = donnees()
    const sans = prealable({ ...base, declaration: { ...base.declaration!, exclusions: { ...base.declaration!.exclusions, sansMontant: [P1] } } }, 'exclusions-2035')!
    expect(sans.message).toBe("pièce ou mouvement que la 2035 ne compte pas (sans poste, sans montant, un compte sorti des comptes de résultat, ou les frais d'un mouvement d'encaissements sans poste) : les compléter avant la validation.")
    expect('detail' in sans).toBe(false)
    const recette = recetteDeCaisse({ id: 'r1', date: '2025-03-12', montant: 120, categorie_id: 'k-inconnue', taux_tva: null }, [], false)
    const avec = prealable({
      ...base,
      declaration: { ...base.declaration!, exclusions: { ...base.declaration!.exclusions, recettesDeCaisseSansProduit: [recette], recettesDeCaisseSansPoste: [recette] } },
    }, 'exclusions-2035')!
    expect(avec.nb).toBe(2)
    expect(avec.message).toContain('ou une recette de caisse dont la catégorie n\'a pas de poste ou n\'est plus un produit')
    expect(avec.detail).toBe('Dont 2 recettes de caisse : la carte « Recettes de caisse absentes du récapitulatif » ci-dessus les nomme.')
  })
})

// LE PAIEMENT D'UNE PIÈCE PAR LA CAISSE (ligne 26.6, étape C9a), le drapeau joué dans ses deux états, écrits dans chaque cas
// de ce bloc. Baissé (la valeur du module aujourd'hui), la validation ne lit aucun paiement par la caisse — tous les cas plus
// haut ; levé, elle les tire des opérations
// qu'elle reçoit, et une pièce compte à la date de ses espèces, pour l'ordre des exercices comme pour les montants payés.
const drapeauDuPaiement = vi.hoisted(() => ({ leve: null as boolean | null }))
// Le drapeau `INVENTAIRE_EXPORTE` (ligne 35, INV6), joué par un accesseur : celui du module tant qu'un cas ne le lève pas.
const inventaireExporte = vi.hoisted(() => ({ leve: undefined as undefined | boolean }))
vi.mock('./inventaire', async (original) => {
  const vrai = await original<typeof import('./inventaire')>()
  return { ...vrai, get INVENTAIRE_EXPORTE() { return inventaireExporte.leve ?? vrai.INVENTAIRE_EXPORTE } }
})
afterEach(() => { inventaireExporte.leve = undefined })
vi.mock('./paiementParLaCaisse', async (original) => {
  const module = await original<typeof import('./paiementParLaCaisse')>()
  return {
    ...module,
    // Le drapeau lui-même aussi (étape C9b) : `caisse-a-reprendre` le lit pour juger la contrepartie d'un paiement.
    get PAIEMENT_PAR_LA_CAISSE_EXPORTE() { return drapeauDuPaiement.leve ?? module.PAIEMENT_PAR_LA_CAISSE_EXPORTE },
    paiementsParLaCaisse: (operations: Parameters<typeof module.paiementsParLaCaisse>[0]) =>
      module.paiementsParLaCaisseSelon(drapeauDuPaiement.leve ?? module.PAIEMENT_PAR_LA_CAISSE_EXPORTE, operations),
  }
})

describe('prealablesDeValidation — les paiements par la caisse (étape C9a)', () => {
  afterEach(() => { drapeauDuPaiement.leve = null })
  const P2 = piece('p2', { date_piece: '2024-12-20', montant_ttc: 80 })
  const ESPECES = operationDeCaisse({ id: 'oc-p2', genre: 'paiement', piece_id: 'p2', date: '2025-01-05', montant: -80 })

  it('l’ordre des exercices : une pièce de décembre payée en espèces en janvier fait de janvier l’exercice qui la porte', () => {
    const d = donnees({ piecesValidees: [P1, P2], operationsDeCaisse: caisseLue([ESPECES]) })
    // Baissé, écrit : l'état d'aujourd'hui, quelle que soit la valeur du module, que la migration lèvera.
    drapeauDuPaiement.leve = false
    expect(prochainExerciceAValider(d)).toBe(2024)
    drapeauDuPaiement.leve = true
    expect(prochainExerciceAValider(d)).toBe(2025)
    // Une caisse pas encore revenue (nulle) n'en rend aucun : la validation se suspend déjà sur elle.
    expect(prochainExerciceAValider(donnees({ piecesValidees: [P1, P2], operationsDeCaisse: null }))).toBe(2024)
  })

  // Étape C9b : la contrepartie d'un paiement par la caisse qui manque à une pièce écrite retient la validation, sous
  // `caisse-a-reprendre`, son remède dit — « Régénérer » ; le drapeau baissé, rien, et le message d'hier.
  it('caisse-a-reprendre : le paiement d’une pièce écrite sans sa contrepartie retient la validation', () => {
    const APPORT_2025 = operationDeCaisse({ id: 'oc-ap', genre: 'apport', date: '2025-01-02', montant: 500 })
    const paye = operationDeCaisse({ id: 'oc-p1', genre: 'paiement', piece_id: 'p1', date: '2025-03-12', montant: -120 })
    const d = donnees({ operationsDeCaisse: caisseLue([APPORT_2025, paye]), ecritures: [E1, ...lignesDeLaCaisse(APPORT_2025)] })
    drapeauDuPaiement.leve = false
    expect(prealable(d, 'caisse-a-reprendre')).toBeUndefined()
    drapeauDuPaiement.leve = true
    const p = prealable(d, 'caisse-a-reprendre')!
    expect([p.nb, p.bloquant, p.cible]).toEqual([1, true, 'caisse'])
    expect(p.detail).toMatch(/contrepartie absente des écritures de sa pièce : les régénérer/)
    expect(p.message).toMatch(/pour le paiement d'une pièce, régénérer les écritures de la pièce\.$/)
    // Sa contrepartie écrite au compte de la caisse : plus rien à reprendre.
    const contrepartie = ecriture('k1', { compte: PLAN_PAR_DEFAUT.caisse, sens: 'credit', operation_caisse_id: 'oc-p1' })
    expect(prealable(donnees({ ...d, ecritures: [E1, contrepartie, ...lignesDeLaCaisse(APPORT_2025)] }), 'caisse-a-reprendre')).toBeUndefined()
  })

  // Étape C9b : l'ensemble du jour d'une recette compte le paiement par la caisse d'une pièce de VENTE de son jour — la
  // validation passe les pièces de vente à la caisse, sans quoi la recette qui l'a reconnu paraîtrait à revoir.
  it('recettes-de-caisse-a-revoir : la recette qui a reconnu le paiement d’une pièce de vente de son jour n’est pas à revoir', () => {
    const VENTE = piece('pv', { type_piece: 'vente', date_piece: '2025-03-12', montant_ttc: 30 })
    const encaisse = operationDeCaisse({ id: 'oc-pv', genre: 'paiement', piece_id: 'pv', date: '2025-03-12', montant: 30 })
    const recette = operationDeCaisse({ id: 'oc-r', genre: 'recette', date: '2025-03-12', montant: 40, categorie_id: HONORAIRES_CAISSE.id, encaissements_du_jour: ['oc-pv'] })
    const d = donnees({
      piecesValidees: [P1, VENTE], categories: [ACHATS, HONORAIRES_CAISSE], operationsDeCaisse: caisseLue([recette, encaisse]),
      ecritures: [E1, E2, ...lignesDeLaCaisse(recette)],
    })
    expect(prealable(d, 'recettes-de-caisse-a-revoir')).toBeUndefined()
    // Sans la pièce de vente dans les piles, l'ensemble du jour ne la compte pas : la recette paraît à revoir.
    expect(prealable(donnees({ ...d, piecesValidees: [P1] }), 'recettes-de-caisse-a-revoir')?.nb).toBe(1)
  })

  // LA RELECTURE DU 01/11/2026, le défaut 1 : la pièce À VALIDER qu'un paiement de l'exercice cite retient la validation, quelle
  // que soit sa date — une pièce de décembre 2024 payée en janvier 2025 ; le drapeau baissé, le préalable d'hier.
  it('pieces-a-valider : la pièce à valider qu’un paiement de l’exercice cite, quelle que soit sa date', () => {
    const AVALIDER = piece('p2', { statut: 'a_valider', date_piece: '2024-12-20', montant_ttc: 80 })
    const APPORT_2025 = operationDeCaisse({ id: 'oc-ap', date: '2025-01-02', montant: 100 })
    const d = donnees({
      anneesValidees: [2024], piecesAValider: [AVALIDER], operationsDeCaisse: caisseLue([APPORT_2025, ESPECES]),
      ecritures: [E1, E2, ...lignesDeLaCaisse(APPORT_2025)],
    })
    drapeauDuPaiement.leve = false
    expect(ids(d)).toEqual([])
    drapeauDuPaiement.leve = true
    const p = prealable(d, 'pieces-a-valider')!
    expect([p.nb, p.bloquant, p.cible]).toEqual([1, true, 'pieces'])
    // Datée de 2024 : Justificatifs s'ouvre sur 2024, où elle se voit.
    expect(p.exerciceDeLaCible).toBe(2024)
    expect(p.message).toMatch(/ou payée par la caisse dans cet exercice/)
    expect(p.detail).toMatch(/^Payée par la caisse : une pièce du 20\/12\/2024, payée en espèces le 05\/01\/2025/)
    // Payée dans l'exercice suivant : la validation de 2025 ne l'attend pas.
    expect(ids(donnees({ ...d, operationsDeCaisse: caisseLue([APPORT_2025, { ...ESPECES, date: '2026-01-05' }]) }))).toEqual([])
  })

  // Les défauts 2 et 4 : la pièce dont le TYPE (achat → vente) ou le MONTANT a changé depuis son paiement par la caisse.
  it('caisse-paiements-a-retirer : le type, ou le montant, de la pièce changé depuis son paiement', () => {
    const APPORT_2025 = operationDeCaisse({ id: 'oc-ap', date: '2025-01-02', montant: 200 })
    const paye = operationDeCaisse({ id: 'oc-p2', genre: 'paiement', piece_id: 'p2', date: '2025-03-12', montant: -80 })
    const avec = (p2: Piece) => donnees({
      piecesValidees: [P1, p2], operationsDeCaisse: caisseLue([APPORT_2025, paye]), ecritures: [E1, E2, ...lignesDeLaCaisse(APPORT_2025)],
    })
    drapeauDuPaiement.leve = false
    expect(ids(avec(piece('p2', { type_piece: 'vente', date_piece: '2025-03-10', montant_ttc: 80 })))).not.toContain('caisse-paiements-a-retirer')
    drapeauDuPaiement.leve = true
    const sens = prealable(avec(piece('p2', { type_piece: 'vente', date_piece: '2025-03-10', montant_ttc: 80 })), 'caisse-paiements-a-retirer')!
    expect([sens.nb, sens.bloquant, sens.cible]).toEqual([1, true, 'caisse'])
    expect(sens.detail).toMatch(/une sortie d’espèces pour une pièce devenue une vente/)
    const centime = prealable(avec(piece('p2', { date_piece: '2025-03-10', montant_ttc: 80.05 })), 'caisse-paiements-a-retirer')!
    expect(centime.detail).toMatch(/qui laisse sa pièce à 0,05\s€ de son montant/)
    // Au centime, ou au-delà de l'écart (un paiement en partie, que « payée en partie » dit) : rien ici.
    expect(ids(avec(piece('p2', { date_piece: '2025-03-10', montant_ttc: 80 })))).not.toContain('caisse-paiements-a-retirer')
    expect(ids(avec(piece('p2', { date_piece: '2025-03-10', montant_ttc: 90 })))).not.toContain('caisse-paiements-a-retirer')
  })

  it('payée en trop : le relevé et la caisse s’additionnent', () => {
    const ENTROP = operationDeCaisse({ id: 'oc-p1', genre: 'paiement', piece_id: 'p1', date: '2025-03-20', montant: -50 })
    const d = donnees({ operationsDeCaisse: caisseLue([ENTROP]) })
    drapeauDuPaiement.leve = false
    expect(ids(d)).not.toContain('pieces-payees-en-trop')
    drapeauDuPaiement.leve = true
    expect(prealable(d, 'pieces-payees-en-trop')?.nb).toBe(1)
  })
})

// ══ LES QUATRE CHAMPS DU FEC D'UN BNC EN TRÉSORERIE (lot FEC22c2) ══════════════════════════════════════════════════════
// La validation reçoit les MÊMES entrées que l'export de l'onglet Écritures : la numérotation les calcule, la demande en porte
// les cinq clés, et ce que la base refuserait se dit avant le clic, sous ses mots — une ligne numérotée deux fois (le
// brouillon d'avant la répartition par règlement), un refus des quatre champs (`refusDesChampsBnc`). Le drapeau de la
// génération (`CHAMPS_BNC_EXPORTES`, lib/champsBncExportes.ts) joué par un accesseur : baissé, le brouillon d'hier ; levé,
// une ligne par règlement. Un achat FICTIF de 120 €, payé le 01/06/2025 par 70 € prélevés et 50 € en espèces (le drapeau du
// paiement par la caisse levé, comme le bloc qui précède).
const drapeauDeLaGeneration = vi.hoisted(() => ({ choix: null as { sansReglement: 'vides' | 'date_de_l_ecriture' } | null }))
vi.mock('./champsBncExportes', async (original) => {
  const vrai = await original<typeof import('./champsBncExportes')>()
  return { ...vrai, get CHAMPS_BNC_EXPORTES() { return drapeauDeLaGeneration.choix } }
})

describe('les quatre champs du FEC d’un BNC en trésorerie (FEC22c2)', () => {
  afterEach(() => { drapeauDuPaiement.leve = null })
  const ACHAT = piece('p-a', { date_piece: '2025-06-01', montant_ttc: 120, created_at: '2025-06-01T09:00:00Z' })
  const LA = ligne('l-a', { piece_id: 'p-a', date: '2025-06-01', montant: -70 })
  const OUVERTURE_DE_CAISSE = operationDeCaisse({ id: 'oc-ap', date: '2025-01-02', montant: 200 })
  const ESPECES = operationDeCaisse({ id: 'oc-pa', genre: 'paiement', piece_id: 'p-a', date: '2025-06-01', montant: -50 })
  const TRESO: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
  const VIDES = { sansReglement: 'vides' } as const
  const brouillonDeLAchat = (choix: typeof VIDES | null) => {
    drapeauDeLaGeneration.choix = choix
    try {
      const paiements = paiementsDesPieces([LA], [], [], [{ operation_caisse_id: 'oc-pa', piece_id: 'p-a', date: '2025-06-01', montant: -50 }])
      return lignesPourPiece('d1', ACHAT, { compte: '606100', immobilisation: false }, false, paiements.get('p-a') ?? [], TRESO, banquesDuDossier({ etat: 'sans_objet' }, TRESO.plan), PARTS_PERSONNELLES_ABSENTES)
        .map((l, i) => ecriture(`a${choix === null ? 'h' : 'r'}${i}`, {
          ...l, piece_id: 'p-a', ligne_bancaire_id: l.ligne_bancaire_id ?? null, operation_caisse_id: l.operation_caisse_id ?? null,
        }))
    } finally { drapeauDeLaGeneration.choix = null }
  }
  const exportes = { etat: 'exportes' as const, entrees: {
    choix: VIDES, registre: [], factures: [], cotisations: [], ventilations: [], acquisitions: new Map(), plan: PLAN_PAR_DEFAUT,
  } }
  const avec = (brouillon: EcritureBrouillon[], o: Surcharges = {}) => {
    drapeauDuPaiement.leve = true
    return donnees({
      piecesValidees: [P1, ACHAT], lignes: [L1, LA], operationsDeCaisse: caisseLue([OUVERTURE_DE_CAISSE, ESPECES]),
      ecritures: [E1, E2, ...lignesDeLaCaisse(OUVERTURE_DE_CAISSE), ...brouillon], ...o,
    })
  }

  it('le drapeau baissé : la numérotation et la demande d’hier, même sur le brouillon d’une ligne pour deux règlements', () => {
    const etat = prealablesDeValidation(avec(brouillonDeLAchat(null)))
    expect(etat.prealables).toEqual([])
    expect(etat.numerotation!.champsBnc).toBe('non_calcules')
    for (const l of demandeDeValidation(etat.numerotation!, null).p_lignes) expect(Object.keys(l)).toHaveLength(8)
  })

  it('levé, le brouillon d’avant la répartition retient la validation, la pièce nommée — et non sous « défaut de numérotation »', () => {
    const etat = prealablesDeValidation(avec(brouillonDeLAchat(null), { champsBnc: exportes }))
    expect(etat.prealables.map((p) => p.id)).toEqual(['ecritures-a-repartir'])
    expect(etat.prealables[0]).toMatchObject({ nb: 1, bloquant: true, cible: 'ecritures', detail: '20250601-aaaaaaaa' })
    expect(etat.validable).toBe(false)
  })

  it('levé, le brouillon régénéré se valide, et la demande porte les cinq clés de chaque ligne', () => {
    const etat = prealablesDeValidation(avec(brouillonDeLAchat(VIDES), { champsBnc: exportes }))
    expect(etat.prealables).toEqual([])
    expect(etat.validable).toBe(true)
    const lignes = demandeDeValidation(etat.numerotation!, null).p_lignes
    expect(lignes.filter((l) => l.id.startsWith('ar')).map((l) => ('mode_reglement' in l
      ? [l.id, l.journal, l.numero, l.date_reglement, l.mode_reglement, l.nature_operation, l.poste_rattache] : null))).toEqual([
      ['ar0', 'AC', 2, '2025-06-01', 'Banque', 'Dépense', 'Achats'], ['ar2', 'AC', 2, '2025-06-01', 'Banque', 'Dépense', null],
      ['ar1', 'AC', 3, '2025-06-01', 'Espèces', 'Dépense', 'Achats'], ['ar3', 'AC', 3, '2025-06-01', 'Espèces', 'Dépense', null],
    ])
  })

  it('un refus des quatre champs se dit avant le clic, sous les mots de la base', () => {
    // Le jour de Paris AVANT le règlement du 01/06/2025 (artificiel : l'exercice reste clos) — la date de règlement est future.
    const etat = prealablesDeValidation(avec(brouillonDeLAchat(VIDES), { champsBnc: exportes, aujourdHui: '2025-05-31' }))
    expect(etat.prealables.map((p) => [p.id, p.message])).toEqual([
      ['champs-bnc', "Une ligne de la numérotation proposée porte une date de règlement postérieure à aujourd'hui."],
    ])
  })

  it('des entrées pas encore lues en entier suspendent la validation', () => {
    const etat = prealablesDeValidation(avec(brouillonDeLAchat(VIDES), { champsBnc: null }))
    expect(etat.prealables.map((p) => p.id)).toEqual(['lecture-partielle'])
    expect(etat.prealables[0].message).toMatch(/les factures et les cotisations que le FEC d’un BNC en trésorerie lit ne sont pas lues en entier/)
  })

  // MVPD7-Q3 : la confirmation dit ce que l'exercice fige sans les quatre champs — seulement d'un BNC en trésorerie, le drapeau
  // baissé. Levé, la demande les porte ; en engagement, ils ne s'appliquent pas ; sur une lecture partielle, rien ne se valide.
  it('dit l’exercice figé sans les quatre champs : en trésorerie le drapeau baissé, jamais levé, en engagement ni sur une lecture partielle', () => {
    expect(prealablesDeValidation(avec(brouillonDeLAchat(null))).fecSansChampsBnc).toBe(true)
    expect(prealablesDeValidation(avec(brouillonDeLAchat(VIDES), { champsBnc: exportes })).fecSansChampsBnc).toBe(false)
    expect(prealablesDeValidation(donnees({ modele: { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT } })).fecSansChampsBnc)
      .toBe(false)
    expect(prealablesDeValidation(donnees({ lectureIncomplete: 'pièces : 10 lues sur 12' })).fecSansChampsBnc).toBe(false)
  })

  it('nomme les quatre champs, leur texte de loi, et les dix-huit colonnes', () => {
    expect(phraseDuFecSansChampsBnc(2025)).toBe(
      "L'exercice 2025 se fige sans les quatre champs du FEC d'un BNC en trésorerie — la date et le mode de règlement, la nature de "
        + "l'opération, l'identification du client (LPF, art. A47 A-1, VIII, 7°) — : aucune validation ne pourra plus les lui donner, "
        + 'et son FEC restera à dix-huit colonnes.',
    )
  })
})

// MVPD7-Q2 : LE COMPTE DE BANQUE CONFRONTÉ AU RELEVÉ DU 31 DÉCEMBRE, en avertissement, et la banque d'un dossier ouvert sans
// balance reprise alors que son premier relevé part d'un solde, bloquante. Le dossier de la fabrique : un achat de 120 € payé
// par le relevé, un 512 de 120 € au crédit, sans ouverture.
describe('prealablesDeValidation — la banque confrontée au relevé (MVPD7-Q2)', () => {
  // La confrontation, sous l'un ou l'autre de ses deux préalables : l'avertissement d'hier, ou, depuis la levée de VALID-BANQUE-Q1
  // (19/12/2026), la retenue quand le relevé contrôlé finit le 31 décembre — le même message, la retenue y ajoute sa phrase.
  const banque = (d: DonneesDeValidation) => prealable(d, 'banque-au-releve') ?? prealable(d, 'banque-au-releve-retenue')
  const LE_512 = `Le 512000 au 31/12/2025 — nul à l’ouverture, ${formatMoney(120)} au crédit d’écritures dans l’exercice, `
    + `${formatMoney(120)} au crédit au total`

  it('se tait quand le relevé qui finit le 31 décembre dit le solde du 512', () => {
    expect(banque(donnees({ controlesReleves: [controle({ solde_final: -120 })] }))).toBeUndefined()
  })

  // Drapeau de VALID-BANQUE-Q1 baissé (l'état d'avant le 19/12/2026, forcé) ; levé, le même écart retient (plus bas).
  it('drapeau baissé : avertit d’un écart, sans retenir la validation : le relevé, son solde final, le 512 et l’écart nommés', () => {
    banqueRetenue.leve = false
    const etat = prealablesDeValidation(donnees({ controlesReleves: [controle({ solde_final: 100 })] }))
    expect(etat.validable).toBe(true)
    expect(etat.prealables.find((p) => p.id === 'banque-au-releve')).toMatchObject({
      nb: null, bloquant: false, cible: 'banque',
      message: `${LE_512} — ne concorde pas avec le relevé du 01/12/2025 au 31/12/2025, de solde final ${formatMoney(100)} : un écart de ${formatMoney(220)}.`,
    })
    expect(banque(donnees({ controlesReleves: [controle({ solde_final: 100 })] }))?.detail).toMatch(/^Le relevé fait foi : une ouverture fausse/)
  })

  it('compare des centimes entiers : 0,10 € et 0,20 € font 0,30 €', () => {
    // Deux achats de 0,10 € et 0,20 €, chacun payé par son mouvement du relevé et écrit comme la génération l'écrit.
    const achat = (id: string, montant: number) => ({
      piece: piece(id, { montant_ttc: montant }),
      ligne: ligne(`l-${id}`, { piece_id: id, montant: -montant }),
      ecritures: [
        ecriture(`${id}-c`, { piece_id: id, montant }),
        ecriture(`${id}-b`, { piece_id: id, compte: COMPTE_BANQUE, sens: 'credit', ligne_bancaire_id: `l-${id}`, montant }),
      ],
    })
    const [a, b] = [achat('pa', 0.1), achat('pb', 0.2)]
    const centimes = { piecesValidees: [a.piece, b.piece], lignes: [a.ligne, b.ligne], ecritures: [...a.ecritures, ...b.ecritures] }
    expect(0.1 + 0.2).not.toBe(0.3)
    expect(banque(donnees({ ...centimes, controlesReleves: [controle({ solde_final: -0.3 })] }))).toBeUndefined()
    expect(banque(donnees({ ...centimes, controlesReleves: [controle({ solde_final: -0.31 })] }))?.message).toMatch(/un écart de 0,01\s€\./)
  })

  it('compte l’ouverture de l’exercice — la reprise — avant ses écritures', () => {
    const repris = { aNouveaux: ouvertureReprise('2025-01-01') }
    expect(banque(donnees({ ...repris, controlesReleves: [controle({ solde_final: 880 })] }))).toBeUndefined()
    expect(banque(donnees({ ...repris, controlesReleves: [controle({ solde_final: -120 })] }))?.message).toContain(
      `Le 512000 au 31/12/2025 — ${formatMoney(1000)} au débit à l’ouverture, ${formatMoney(120)} au crédit d’écritures dans l’exercice, `
        + `${formatMoney(880)} au débit au total — ne concorde pas`,
    )
  })

  it('à défaut, prend le solde initial d’un relevé qui commence le 1er janvier suivant', () => {
    const janvier = controle({ periode_debut: '2026-01-01', periode_fin: '2026-01-31', solde_initial: -120, solde_final: -50 })
    expect(banque(donnees({ controlesReleves: [janvier] }))).toBeUndefined()
    expect(banque(donnees({ controlesReleves: [{ ...janvier, solde_initial: -100 }] }))?.message)
      .toContain(`ne concorde pas avec le relevé du 01/01/2026 au 31/01/2026, de solde initial ${formatMoney(-100)}`)
  })

  it('à défaut, prend le relevé qui couvre le 31 décembre, corrigé de ses mouvements postérieurs', () => {
    // Un relevé à cheval, du 15 décembre au 15 janvier : son solde initial et son mouvement de décembre font le 31 décembre ; son
    // solde final, qui compte celui de janvier, ne le fait pas. Un exercice 2024 validé écarte la banque sans reprise.
    const lignes = [L1, ligne('l-dec', { date: '2025-12-20', montant: 5, source_fichier: 'chevauche.csv' }),
      ligne('l-jan', { date: '2026-01-10', montant: -35, statut: 'non_rapprochee', source_fichier: 'chevauche.csv' })]
    const couvre = controle({ periode_debut: '2025-12-15', periode_fin: '2026-01-15', source_fichier: 'chevauche.csv', solde_initial: -125, solde_final: -155 })
    const valide2024 = { anneesValidees: [2024] }
    expect(banque(donnees({ ...valide2024, lignes, controlesReleves: [couvre] }))).toBeUndefined()
    expect(banque(donnees({ ...valide2024, lignes, controlesReleves: [{ ...couvre, solde_initial: -126, solde_final: -156 }] }))?.message).toBe(
      `${LE_512} — ne concorde pas avec le relevé du 15/12/2025 au 15/01/2026, ${formatMoney(-121)} au 31/12/2025 (son solde initial et `
        + `ses mouvements jusqu’à ce jour) : un écart de ${formatMoney(1)}.`,
    )
    // Ses mouvements retirés depuis l'import : le solde du 31 ne se calcule pas, et rien n'est confronté.
    expect(banque(donnees({ ...valide2024, lignes: [L1], controlesReleves: [couvre] }))?.message).toBe(
      `${LE_512} — n’est confronté à aucun relevé : le relevé du 15/12/2025 au 15/01/2026 couvre le 31/12/2025, mais ses mouvements `
        + 'ne font plus en base la somme contrôlée à son import.',
    )
  })

  it('deux relevés d’un même solde n’en font qu’un ; deux soldes différents se nomment, sans rien confronter', () => {
    const mensuel = controle({ id: 'r-dec', solde_final: -120 })
    const annuel = controle({ id: 'r-an', periode_debut: '2025-01-01', solde_final: -120 })
    expect(banque(donnees({ controlesReleves: [mensuel, annuel] }))).toBeUndefined()
    expect(banque(donnees({ controlesReleves: [mensuel, { ...annuel, solde_final: 400, somme_mouvements: 400 }] }))?.message).toBe(
      `${LE_512} — n’est confronté à aucun relevé : 2 relevés disent des soldes différents au 31/12/2025, le relevé du 01/01/2025 au `
        + `31/12/2025, de solde final ${formatMoney(400)} ; le relevé du 01/12/2025 au 31/12/2025, de solde final ${formatMoney(-120)}. `
        + 'L’application ne tient qu’un compte bancaire par dossier : l’un d’eux est d’un autre compte, ou ne dit pas le bon solde.',
    )
  })

  it('sans relevé du 31 décembre, dit que rien n’est confronté, et ce qui le permettrait', () => {
    const p = banque(donnees({ controlesReleves: [] }))
    expect(p?.message).toBe(`${LE_512} — n’est confronté à aucun relevé : aucun relevé contrôlé ne finit le 31/12/2025 ni ne couvre la fin de ce jour.`)
    expect(p?.detail).toMatch(/^Importer le relevé de décembre 2025 avec ses soldes, ou celui de janvier 2026 : /)
    // Un relevé du 31 décembre qui ne boucle pas ne prouve rien : il se nomme (et `releve-incoherent` retient la validation).
    expect(banque(donnees({ controlesReleves: [controle({ solde_final: -120, coherent: false, ecart: 5 })] }))?.message)
      .toBe(`${LE_512} — n’est confronté à aucun relevé : le relevé du 01/12/2025 au 31/12/2025 ne boucle pas.`)
  })

  it('se tait sur un dossier sans banque dans l’exercice, et sur des contrôles illisibles', () => {
    expect(banque(donnees({ piecesValidees: [], lignes: [], ecritures: [], controlesReleves: [] }))).toBeUndefined()
    const illisibles = prealablesDeValidation(donnees({ controlesReleves: null }))
    expect(illisibles.prealables.find((p) => p.id === 'releves-inconnus')?.bloquant).toBe(true)
    expect(illisibles.prealables.some((p) => p.id === 'banque-au-releve' || p.id === 'ouverture-sans-reprise')).toBe(false)
  })

  it('retient la validation d’un dossier ouvert sans reprise dont le premier relevé part d’un solde, et dit le geste', () => {
    const premier = controle({ id: 'r-jan', periode_debut: '2025-01-01', periode_fin: '2025-01-31', solde_initial: 5000, solde_final: 5000 })
    const etat = prealablesDeValidation(donnees({ controlesReleves: [premier, controle({ solde_final: 4880 })] }))
    expect(etat.validable).toBe(false)
    expect(etat.prealables.find((p) => p.id === 'ouverture-sans-reprise')).toMatchObject({
      nb: null, bloquant: true, cible: 'informations',
      message: `Le dossier s'ouvre sans balance reprise, alors que son premier relevé, du 01/01/2025 au 31/01/2025, part d'un solde de `
        + `${formatMoney(5000)} au 01/01/2025 : le 512000 part de zéro, et l'exercice 2026 s'ouvrirait sur une banque fausse. Reprendre `
        + "la balance d'ouverture du dossier, la banque au solde de ce relevé, avant la validation.",
    })
    expect(etat.prealables.find((p) => p.id === 'ouverture-sans-reprise')?.detail).toMatch(/« Balance d’un autre logiciel »/)
    // L'écart au 31 décembre en est la conséquence : il ne se dit pas en plus.
    expect(etat.prealables.some((p) => p.id === 'banque-au-releve')).toBe(false)
  })

  it('ne retient rien d’un premier relevé parti de zéro, d’un dossier repris ou validé, ni d’un relevé d’après l’exercice', () => {
    const premier = (solde: number, debut = '2025-01-01', fin = '2025-01-31') =>
      controle({ id: 'r-premier', periode_debut: debut, periode_fin: fin, solde_initial: solde, solde_final: solde })
    const sansBlocage = (o: Surcharges) => expect(ids(donnees(o))).not.toContain('ouverture-sans-reprise')
    sansBlocage({ controlesReleves: [premier(0), controle({ solde_final: -120 })] })
    sansBlocage({ aNouveaux: ouvertureReprise('2025-01-01'), controlesReleves: [premier(1000), controle({ solde_final: 880 })] })
    sansBlocage({ anneesValidees: [2024], controlesReleves: [premier(1000)] })
    // Le premier relevé est le plus ancien : un relevé plus tardif à solde non nul n'est pas le point de départ.
    sansBlocage({ controlesReleves: [premier(0), controle({ id: 'r-juin', periode_debut: '2025-06-01', periode_fin: '2025-06-30', solde_initial: 300, solde_final: 300 })] })
    // Un premier relevé qui commence après l'exercice ne dit rien de son début : la confrontation du 31 décembre dit l'écart.
    const d = donnees({ controlesReleves: [premier(400, '2026-01-01', '2026-01-31')] })
    expect(ids(d)).not.toContain('ouverture-sans-reprise')
    expect(prealable(d, 'banque-au-releve')?.message).toMatch(/de solde initial 400,00\s€ : un écart de 520,00\s€\.$/)
  })
})

// MVPD7-Q5 : LE MOIS D'ABONNEMENT EN DOUBLE AVERTIT, sans retenir la validation — dit sur l'exercice, tu sur le suivant.
describe('prealablesDeValidation — le mois d’abonnement en double (MVPD7-Q5)', () => {
  const abonnement = (a: number) => ({
    piecesAValider: ['03-01', '04-01', '06-01', '06-01'].map((j, i) =>
      piece(`m${i}`, { statut: 'a_valider', tiers: 'Transmedical', montant_ttc: 38.4, date_piece: `${a}-${j}`, created_at: `${a}-12-31T09:00:00Z` })),
  })

  it('avertit sur l’exercice, sans retenir la validation, et se tait sur le suivant', () => {
    const etat = prealablesDeValidation(donnees({ ...abonnement(2025), anneesValidees: [2024] }))
    expect(etat.prealables.find((p) => p.id === 'mois-en-double')).toMatchObject({ nb: 1, bloquant: false, cible: 'pieces' })
    expect(etat.prealables.find((p) => p.id === 'mois-en-double')?.message)
      .toMatch(/^mois d'abonnement en double, avec un mois voisin vide — une pièce mal datée, ou en double : regarder ces pièces avant de valider/)
    // Ce qui retient la validation, ce sont les pièces à valider elles-mêmes — leur mois en double, non.
    expect(etat.prealables.filter((p) => p.bloquant).map((p) => p.id)).toEqual(['pieces-a-valider'])
    expect(ids(donnees({ ...abonnement(2026), anneesValidees: [2024] }))).not.toContain('mois-en-double')
  })
})

// LE DOUBLON PROBABLE (relecture du 04/11/2026, D1 ; PIECES-Q2, sur la recommandation ; lib/doublonsProbables.ts) : la photo
// du même achat que P1, rapprochée de rien, avertit sans retenir la validation — deux achats identiques existent. Payées
// chacune, les deux pièces se taisent ; une paire de l'exercice suivant aussi. Données FICTIVES.
describe('prealablesDeValidation — le doublon probable (D1, PIECES-Q2)', () => {
  const photo = piece('p2', { nom_fichier: 'IMG_3001.jpg', tiers: 'FOURNISSEUR SARL', date_piece: '2025-03-12' })

  it('avertit, nomme les deux pièces, et ne retient pas la validation', () => {
    const etat = prealablesDeValidation(donnees({ piecesValidees: [P1, photo] }))
    const d = etat.prealables.find((p) => p.id === 'doublons-probables')
    expect(d).toMatchObject({ nb: 1, bloquant: false, cible: 'pieces' })
    expect(d?.message).toMatch(/^paire de pièces de dépense au même montant, du même fournisseur, à sept jours au plus/)
    expect(d?.detail).toContain('« p1.pdf »')
    expect(d?.detail).toContain('« IMG_3001.jpg »')
    expect(etat.prealables.filter((p) => p.bloquant).map((p) => p.id)).not.toContain('doublons-probables')
  })

  it('se tait quand chacune a son paiement, et sur une paire de l’exercice suivant', () => {
    const payee = ligne('l2', { piece_id: 'p2', date: '2025-03-13' })
    expect(ids(donnees({ piecesValidees: [P1, photo], lignes: [L1, payee] }))).not.toContain('doublons-probables')
    const p3 = piece('p3', { date_piece: '2026-02-01', statut: 'a_valider' })
    const p4 = piece('p4', { date_piece: '2026-02-03', statut: 'a_valider' })
    expect(ids(donnees({ piecesAValider: [p3, p4] }))).not.toContain('doublons-probables')
  })
})

// LA PIÈCE SANS EMPREINTE DE FICHIER (INAL12-Q2, réponse du cabinet du 11/11/2026 : « la signaler » ; lib/empreinteDeDepot.ts) :
// P1, déposée avant que l'application calcule l'empreinte de son fichier, avertit sans retenir la validation ; une pièce de
// l'exercice suivant se tait. Données FICTIVES.
describe('prealablesDeValidation — la pièce sans empreinte de fichier (INAL12-Q2)', () => {
  it('avertit, sans retenir la validation, pour une empreinte nulle, vide ou blanche', () => {
    const avant = prealablesDeValidation(donnees())
    for (const storage_hash of [null, '', '  ']) {
      const etat = prealablesDeValidation(donnees({ piecesValidees: [{ ...P1, storage_hash }] }))
      const p = etat.prealables.find((x) => x.id === 'pieces-sans-empreinte')
      expect(p).toMatchObject({ nb: 1, bloquant: false, cible: 'pieces' })
      expect(p?.message).toMatch(/^pièce validée sans empreinte de fichier .*le paquet d’archive la marquera « non vérifiée »\. Rien ne bloque la validation\.$/)
      // Rien d'autre ne change : les mêmes refus, l'exercice aussi validable (sa PieceRef, elle, prend le début de
      // l'identifiant à la place de l'empreinte : `referenceDUnePiece`).
      expect(etat.prealables.filter((x) => x.bloquant)).toEqual(avant.prealables.filter((x) => x.bloquant))
      expect(etat.validable).toBe(avant.validable)
    }
  })

  it('se tait quand la pièce a son empreinte, même d’une forme inattendue, et sur une pièce de l’exercice suivant', () => {
    expect(ids(donnees())).not.toContain('pieces-sans-empreinte')
    expect(ids(donnees({ piecesValidees: [{ ...P1, storage_hash: 'pas-un-sha256' }] }))).not.toContain('pieces-sans-empreinte')
    const suivante = piece('p9', { date_piece: '2026-02-01', storage_hash: null })
    expect(ids(donnees({ piecesValidees: [P1, suivante] }))).not.toContain('pieces-sans-empreinte')
  })
})

// MCB4 : LA BANQUE JUGÉE COMPTE PAR COMPTE. Drapeau baissé (`sans_objet`, la fabrique), tout ce qui précède : la règle d'hier.
// Lus, chaque compte bancaire dit son premier relevé et son solde au 31 décembre, et le 512 se confronte à la somme des comptes
// qui s'y écrivent (MCB-Q7 : en 2025, tous au 512 du principal).
describe('prealablesDeValidation — la banque par compte bancaire (MCB4)', () => {
  const compteLu = (id: string, extra: Partial<CompteDuReleve> = {}): CompteDuReleve => ({
    id, libelle: id === 'P' ? 'Principal' : 'Livret pro', principal: id === 'P', fin_d_identifiant: null,
    compte: id === 'P' ? null : '512100', compte_propre_depuis: id === 'P' ? null : '2026-01-01', ouvert_le: null, clos_le: null, ...extra,
  })
  const deux: LectureDesComptes = { etat: 'lus', comptes: [compteLu('P'), compteLu('B')] }
  // La fabrique, ses mouvements au principal, et un mouvement du second compte en 2025 (un virement nul de la banque à elle-même
  // ne s'écrit pas : un mouvement ignoré, qui ne touche ni le 512 ni la 2035).
  const parCompte = (lecture: LectureDesComptes, controles: ControleReleveBancaire[], o: Surcharges = {}): DonneesDeValidation => {
    const d = donnees({ controlesReleves: controles, ...o })
    const lignes = d.lignes.map((l) => ({ ...l, compte_bancaire_id: 'P' }))
    const duSecond = lecture.etat === 'lus' && lecture.comptes.length > 1
      ? [{ ...lignes[0], id: 'l-b', compte_bancaire_id: 'B', date: '2025-12-02', montant: 0, statut: 'ignoree' as const, piece_id: null }] : []
    return { ...d, comptesBancaires: lecture, lignes: [...lignes, ...duSecond] }
  }
  const au31 = (compteId: string, solde: number, o: Partial<ControleReleveBancaire> = {}) =>
    ({ ...controle({ id: `r-${compteId}-${solde}`, solde_final: solde, ...o }), compte_bancaire_id: compteId })
  const banque = (d: DonneesDeValidation) => prealable(d, 'banque-au-releve')

  it('un seul compte lu : les mots d’hier, au caractère près', () => {
    const un: LectureDesComptes = { etat: 'lus', comptes: [compteLu('P')] }
    expect(banque(parCompte(un, [au31('P', 100)]))?.message).toBe(banque(donnees({ controlesReleves: [controle({ solde_final: 100 })] }))?.message)
  })

  it('deux comptes au 512 du principal : leurs soldes au 31 décembre s’additionnent, et concordent', () => {
    expect(banque(parCompte(deux, [au31('P', -100), au31('B', -20)]))).toBeUndefined()
    // Mêlés (drapeau baissé), les deux relevés diraient « des soldes différents » sans rien confronter.
    expect(banque(donnees({ controlesReleves: [controle({ id: 'a', solde_final: -100 }), controle({ id: 'b', solde_final: -20 })] }))?.message)
      .toMatch(/2 relevés disent des soldes différents/)
  })

  it('un écart nomme chaque compte, son relevé et la somme', () => {
    const p = banque(parCompte(deux, [au31('P', -100), au31('B', -30)]))
    expect(p?.bloquant).toBe(false)
    expect(p?.message).toMatch(/^Le 512000 au 31\/12\/2025 — .* — ne concorde pas avec les 2 comptes bancaires dont la banque s’y écrit, /)
    expect(p?.message).toMatch(/le compte « Principal », le relevé du 01\/12\/2025 au 31\/12\/2025, de solde final -100,00\s€ ; le compte « Livret pro », le relevé du 01\/12\/2025 au 31\/12\/2025, de solde final -30,00\s€ : un écart de 10,00\s€\.$/)
  })

  it('un compte sans relevé au 31 décembre rend la somme incalculable, et se nomme', () => {
    expect(banque(parCompte(deux, [au31('P', -120)]))?.message)
      .toMatch(/n’est confronté à aucun relevé : .*\(« Principal », « Livret pro »\) ne se calcule pas — aucun relevé contrôlé du compte « Livret pro » ne finit le 31\/12\/2025/)
  })

  it('le premier relevé de chaque compte, nommé, retient la validation d’un dossier ouvert sans reprise', () => {
    const premierP = au31('P', 5000, { id: 'r-jan', periode_debut: '2025-01-01', periode_fin: '2025-01-31', solde_initial: 5000 })
    const premierB = au31('B', 200, { id: 'r-mars', periode_debut: '2025-03-01', periode_fin: '2025-03-31', solde_initial: 200 })
    const etat = prealablesDeValidation(parCompte(deux, [premierP, premierB, au31('P', 4880), au31('B', 200)]))
    expect(etat.validable).toBe(false)
    expect(etat.prealables.find((p) => p.id === 'ouverture-sans-reprise')?.message).toBe(
      `Le dossier s'ouvre sans balance reprise, alors que le premier relevé du compte « Principal », du 01/01/2025 au 31/01/2025, part `
        + `d'un solde de ${formatMoney(5000)} au 01/01/2025 et celui du compte « Livret pro », du 01/03/2025 au 31/03/2025, part d'un solde `
        + `de ${formatMoney(200)} au 01/03/2025 : le 512000 part de zéro, et l'exercice 2026 s'ouvrirait sur une banque fausse. Reprendre `
        + "la balance d'ouverture du dossier, la banque au solde de ces relevés, avant la validation.")
  })

  // BANQUE-NEUF-Q1 (A), conception 72, lot 3 : le compte ajouté dont le premier relevé commence à sa date d'ouverture. Drapeau
  // baissé, la règle d'hier au caractère près ; levé, `ouverture-sans-reprise` ne le nomme plus, et son solde d'ouverture à
  // écrire retient la validation (`soldes-d-ouverture-a-reprendre`), jusqu'à ce que ses deux lignes soient au brouillon.
  // SCEN-SECOND-COMPTE#1 (relecture adverse du 01/01/2027) : le premier relevé d'un compte ajouté part du solde de la veille au soir
  // (le 31/05 pour une ouverture le 01/06) ; son solde d'ouverture ne s'écrit pas (`retenu`, qui ne retient rien de lui-même), et le
  // 512 propre s'écarte du relevé du 31 décembre. Le préalable qui retient nomme alors ce solde et la carte « Comptes bancaires ».
  it('un compte ajouté dont le premier relevé commence la veille de son ouverture : l’écart qui retient nomme son solde d’ouverture non écrit', () => {
    drapeauDuSolde.leve = true
    const ajoute: LectureDesComptes = { etat: 'lus', comptes: [compteLu('P'), compteLu('B', { ouvert_le: '2025-06-01', compte_propre_depuis: '2025-01-01' })] }
    const premierB = au31('B', 3000, { id: 'r-mai', periode_debut: '2025-05-31', periode_fin: '2025-06-30', solde_initial: 3000 })
    const d = parCompte(ajoute, [au31('P', -120), premierB, au31('B', 3000)], { aNouveaux: ouvertureReprise('2025-01-01') })
    const p = prealable(d, 'banque-au-releve-retenue')
    expect(p?.bloquant).toBe(true)
    expect(p?.detail).toContain('Aucun relevé contrôlé du compte bancaire « Livret pro » qui boucle ne commence le 01/06/2025')
    expect(p?.detail).toContain('la carte « Comptes bancaires »')
    expect(prealable(d, 'soldes-d-ouverture-a-reprendre')).toBeUndefined()
    // Drapeau baissé : le détail d'hier, au caractère près.
    drapeauDuSolde.leve = false
    expect(prealable(d, 'banque-au-releve-retenue')?.detail).not.toContain('Comptes bancaires')
  })

  it('le solde d’ouverture d’un compte ajouté : drapeau baissé, rien ne change ; levé, le compte sort de l’ouverture sans reprise', () => {
    const ajoute: LectureDesComptes = { etat: 'lus', comptes: [compteLu('P'), compteLu('B', { ouvert_le: '2025-03-01' })] }
    const premierP = au31('P', 5000, { id: 'r-jan', periode_debut: '2025-01-01', periode_fin: '2025-01-31', solde_initial: 5000 })
    const premierB = au31('B', 200, { id: 'r-mars', periode_debut: '2025-03-01', periode_fin: '2025-03-31', solde_initial: 200 })
    const d = parCompte(ajoute, [premierP, premierB, au31('P', 4880), au31('B', 200)])
    expect(prealable(d, 'ouverture-sans-reprise')?.message).toContain('Livret pro')
    expect(prealable(d, 'soldes-d-ouverture-a-reprendre')).toBeUndefined()
    drapeauDuSolde.leve = true
    expect(prealable(d, 'ouverture-sans-reprise')?.message).not.toContain('Livret pro')
    expect(prealable(d, 'soldes-d-ouverture-a-reprendre')).toMatchObject({ bloquant: true, cible: 'informations', nb: 1 })
    expect(prealable(d, 'soldes-d-ouverture-a-reprendre')?.detail).toContain('« Livret pro » entre au dossier le 01/03/2025')
    const libelle = "Solde d'ouverture du 512100 au 01/03/2025"
    const ecrites = [
      ecriture('so-1', { date: '2025-03-01', compte: PLAN_PAR_DEFAUT.banque, sens: 'debit', montant: 200, libelle, piece_id: null, compte_bancaire_ajoute_id: 'B' }),
      ecriture('so-2', { date: '2025-03-01', compte: PLAN_PAR_DEFAUT.exploitant, sens: 'credit', montant: 200, libelle, piece_id: null, compte_bancaire_ajoute_id: 'B' }),
    ]
    expect(prealable({ ...d, ecritures: [...d.ecritures, ...ecrites] }, 'soldes-d-ouverture-a-reprendre')).toBeUndefined()
    // Un montant qui ne se recompose plus : à réécrire.
    const fausses = ecrites.map((e) => ({ ...e, montant: 150 }))
    expect(prealable({ ...d, ecritures: [...d.ecritures, ...fausses] }, 'soldes-d-ouverture-a-reprendre')?.detail).toContain('le réécrire')
  })

  it('les comptes en cours de lecture ou illisibles suspendent la validation', () => {
    for (const lecture of [{ etat: 'en_cours' }, { etat: 'illisible', motif: 'refus' }] as LectureDesComptes[]) {
      const etat = prealablesDeValidation({ ...donnees(), comptesBancaires: lecture })
      expect(etat.validable).toBe(false)
      expect(etat.prealables.map((p) => p.id)).toEqual(['lecture-partielle'])
    }
  })
})

// L'OUVERTURE DE LA BANQUE ÉCLATÉE ENTRE LES COMPTES BANCAIRES (MCB5, sixième partie, suite ; lib/ouvertureEclatee.ts) :
// 2026 s'ouvre au 512 du rôle avec l'argent des deux comptes, le second tenant son 512 propre depuis le 1er janvier. La
// validation de 2026 se retient tant que l'écriture qui l'éclate n'est pas à jour, avec les mots de la carte ; drapeau
// baissé (la lecture des comptes `sans_objet`), rien ne se dit. Données FICTIVES.
describe('prealablesDeValidation — l’ouverture de la banque à éclater (MCB5)', () => {
  const PRINCIPAL: CompteDuReleve = { id: 'cp', libelle: 'Compte principal', principal: true, fin_d_identifiant: null, compte: null,
    compte_propre_depuis: null, ouvert_le: null, clos_le: null }
  const SECOND: CompteDuReleve = { id: 'cs', libelle: 'Compte second fictif', principal: false, fin_d_identifiant: null, compte: '512200',
    compte_propre_depuis: '2026-01-01', ouvert_le: '2024-06-01', clos_le: null }
  const LUS: LectureDesComptes = { etat: 'lus', comptes: [PRINCIPAL, SECOND] }
  const LIBELLE = 'Ouverture du 512200 au relevé du 31/12/2025'
  const releveDe = (id: string, compte: string, fichier: string, initial: number, final: number) =>
    ({ ...controle({ id, source_fichier: fichier, solde_initial: initial, solde_final: final }), compte_bancaire_id: compte })
  const base = (o: Partial<DonneesDeValidation>) => donnees({
    annee: 2026, anneeCourante: 2027, aujourdHui: '2027-02-01', anneesValidees: [2025], piecesValidees: [], ecritures: [],
    lignes: [ligne('mp', { date: '2025-12-15', montant: 100, statut: 'non_rapprochee', compte_bancaire_id: 'cp', source_fichier: 'p.csv' }),
      ligne('ms', { date: '2025-12-10', montant: 50, statut: 'non_rapprochee', compte_bancaire_id: 'cs', source_fichier: 's.csv' })],
    controlesReleves: [releveDe('rp', 'cp', 'p.csv', 900, 1000), releveDe('rs', 'cs', 's.csv', 200, 250)],
    soldesReportes: [reporte('r1', '2026-01-01', '512000', 'Banque', 'debit', 1250), reporte('r2', '2026-01-01', '101000', 'Capital individuel', 'credit', 1250)],
    comptesBancaires: LUS, ...o,
  })
  const paire = (montant: number) => [
    ecriture('o1', { piece_id: null, date: '2026-01-01', compte: '512200', sens: 'debit', montant, libelle: LIBELLE, ouverture_compte_bancaire_id: 'cs' }),
    ecriture('o2', { piece_id: null, date: '2026-01-01', compte: '512000', sens: 'credit', montant, libelle: LIBELLE, ouverture_compte_bancaire_id: 'cs' }),
  ]

  it('à écrire : bloquant, vers Écritures, avec les mots de la carte', () => {
    const p = prealable(base({}), 'ouverture-a-eclater')
    expect(p).toMatchObject({ bloquant: true, cible: 'ecritures' })
    expect(p?.message).toMatch(/^L’ouverture du 01\/01\/2026 porte au compte de banque du rôle l’argent de tous les comptes bancaires/)
  })

  it('à jour : rien ; à réécrire : retenue ; numérotée au journal OD, hors des écritures que rien ne rattache', () => {
    const aJour = prealablesDeValidation(base({ ecritures: paire(250) }))
    expect(aJour.prealables.map((p) => p.id)).not.toContain('ouverture-a-eclater')
    expect(aJour.prealables.map((p) => p.id)).not.toContain('ecritures-orphelines')
    expect(aJour.numerotation?.lignes.map((l) => [l.ecriture.id, l.journal, l.pieceRef])).toEqual([
      ['o1', 'OD', 'Relevés au 31/12/2025'], ['o2', 'OD', 'Relevés au 31/12/2025'],
    ])
    expect(prealable(base({ ecritures: paire(200) }), 'ouverture-a-eclater')?.message).toMatch(/n’est plus celle que les relevés du 31\/12\/2025 commandent/)
  })

  it('un relevé du 31/12 qui manque : retenue, avec les mots de la base', () => {
    const d = base({ controlesReleves: [releveDe('rp', 'cp', 'p.csv', 900, 1000)] })
    expect(prealable(d, 'ouverture-a-eclater')?.message).toMatch(/« Compte second fictif » ne se lit sur aucun de ses relevés contrôlés/)
  })

  it('drapeau baissé (sans objet), ou des contrôles illisibles : rien ne se dit ici', () => {
    expect(prealable(base({ comptesBancaires: { etat: 'sans_objet' }, lignes: [] }), 'ouverture-a-eclater')).toBeUndefined()
    expect(prealable(base({ controlesReleves: null }), 'ouverture-a-eclater')).toBeUndefined()
  })
})

// L'OUVERTURE DE L'EXERCICE SUIVANT, QUE LA VALIDATION FIGERAIT SANS REMÈDE (MCBR-Q2 (A), décision du cabinet du 27/11/2026 ;
// lib/ouvertureEclatee.ts, `refusDeLOuvertureSuivante`). 2025 se valide à un seul 512 ; le second compte tient son 512200 depuis
// le 01/01/2026. Le dossier repris au 01/01/2025 (le 512000 à 1 000 €), le fournisseur payé 120 € en mars : le 512000 finit 2025
// à 880 €, ce que la validation reportera. Les relevés de décembre : le principal à 830 €, le second à 50 €. Données FICTIVES.
describe('prealablesDeValidation — l’ouverture de l’exercice suivant, figée sans remède (MCBR-Q2)', () => {
  const PRINCIPAL: CompteDuReleve = { id: 'cp', libelle: 'Compte principal', principal: true, fin_d_identifiant: null, compte: null,
    compte_propre_depuis: null, ouvert_le: null, clos_le: null }
  const SECOND: CompteDuReleve = { id: 'cs', libelle: 'Compte second fictif', principal: false, fin_d_identifiant: null, compte: '512200',
    compte_propre_depuis: '2026-01-01', ouvert_le: '2024-06-01', clos_le: null }
  const auTrenteEtUn = (compte: string, solde: number, id = `r-${compte}`) =>
    controle({ id, compte_bancaire_id: compte, solde_initial: solde, solde_final: solde, somme_mouvements: 0 })
  const base = (o: Partial<DonneesDeValidation> = {}, second: Partial<CompteDuReleve> = {}) => donnees({
    aNouveaux: ouvertureReprise('2025-01-01'), lignes: [ligne('l1', { piece_id: 'p1', compte_bancaire_id: 'cp' })],
    comptesBancaires: { etat: 'lus', comptes: [PRINCIPAL, { ...SECOND, ...second }] },
    controlesReleves: [auTrenteEtUn('cp', 830), auTrenteEtUn('cs', 50)], ...o,
  })
  const retenue = (d: DonneesDeValidation) => prealable(d, 'ouverture-suivante-retenue')

  it('les relevés font le 512000 reporté : rien ne retient, rien ne s’avertit', () => {
    const etat = prealablesDeValidation(base())
    expect(etat.prealables.map((p) => p.id)).not.toContain('ouverture-suivante-retenue')
    expect(etat.prealables.map((p) => p.id)).not.toContain('banque-au-releve')
    expect(etat.report?.soldes.find((s) => s.compte === '512000')).toMatchObject({ sens: 'debit', montant: 880 })
  })

  it('la somme ne fait pas le 512000 reporté : bloquant, vers Banque, aux mots du refus de l’éclatement', () => {
    const p = retenue(base({ controlesReleves: [auTrenteEtUn('cp', 830), auTrenteEtUn('cs', 60)] }))
    expect(p).toMatchObject({ bloquant: true, cible: 'banque', nb: null })
    expect(p?.message).toBe(auFormat('Les soldes des relevés au 31/12/2025 (890,00 €) ne font pas l\'ouverture du compte 512000 (880,00 €) : '
      + 'l\'ouverture de la banque ne s\'éclate pas entre ses comptes.'))
    expect(p?.detail).toBe(detailDeLOuvertureSuivante(2025, '512000'))
    expect(p?.detail).toMatch(/^Un compte bancaire tient son propre 512 depuis le 01\/01\/2026 : .* l’exercice 2026 ne se validerait plus\./)
    // L'avertissement du 512 confronté au relevé reste dit, à côté : il chiffre l'écart.
    expect(prealable(base({ controlesReleves: [auTrenteEtUn('cp', 830), auTrenteEtUn('cs', 60)] }), 'banque-au-releve')?.bloquant).toBe(false)
  })

  it('le solde du second compte ne se lit pas, ou ses relevés se contredisent : bloquant, le compte nommé', () => {
    expect(retenue(base({ controlesReleves: [auTrenteEtUn('cp', 830)] }))?.message).toBe(
      'Le solde au 31/12/2025 du compte bancaire « Compte second fictif » ne se lit sur aucun de ses relevés contrôlés : importer le relevé '
        + 'qui finit ce jour-là, ou celui qui le couvre, avant d\'éclater l\'ouverture de la banque.')
    expect(retenue(base({ controlesReleves: [auTrenteEtUn('cp', 830), auTrenteEtUn('cs', 50), auTrenteEtUn('cs', 70, 'r-cs-bis')] }))?.message).toBe(
      'Les relevés du compte bancaire « Compte second fictif » disent des soldes différents au 31/12/2025 : l\'un d\'eux ne dit pas le '
        + 'bon, et l\'ouverture de la banque ne s\'éclate pas.')
    expect(prealablesDeValidation(base({ controlesReleves: [auTrenteEtUn('cp', 830)] })).validable).toBe(false)
  })

  it('hors de ce seul cas, le 512 confronté au relevé reste un avertissement', () => {
    // Le second compte ne tient son 512 qu'au 01/01/2027 : l'ouverture de 2026 n'a rien à éclater. Mais il s'écrit au 512000 au
    // 31/12/2025 : depuis MCBR2-Q2 (A), le 512 partagé retient la validation, sous l'autre préalable (le bloc qui suit).
    const plusTard = base({ controlesReleves: [auTrenteEtUn('cp', 830)] }, { compte_propre_depuis: '2027-01-01' })
    expect(retenue(plusTard)).toBeUndefined()
    expect(prealable(plusTard, 'banque-au-releve')?.bloquant).toBe(false)
    expect(prealable(plusTard, 'banque-partagee-retenue')?.bloquant).toBe(true)
    // Clos en 2025 : son solde est nul, rien ne sort du 512000, rien ne retient.
    expect(retenue(base({ controlesReleves: [auTrenteEtUn('cp', 830)] }, { clos_le: '2025-11-30' }))).toBeUndefined()
    // Un seul compte : l'écart se dit, sous VALID-BANQUE-Q1 (levé le 19/12/2026) — retenu, le relevé du 31 décembre contrôlé.
    const seul = base({ comptesBancaires: { etat: 'lus', comptes: [PRINCIPAL] }, controlesReleves: [auTrenteEtUn('cp', 830)] })
    expect(retenue(seul)).toBeUndefined()
    expect(prealable(seul, 'banque-au-releve-retenue')?.bloquant).toBe(true)
  })

  it('muet drapeau baissé, sur des contrôles illisibles, et sur une lecture partielle, la validation fermée', () => {
    expect(retenue(base({ comptesBancaires: { etat: 'sans_objet' }, controlesReleves: [controle({ solde_initial: 880, solde_final: 880 })] }))).toBeUndefined()
    const illisibles = prealablesDeValidation(base({ controlesReleves: null }))
    expect(illisibles.prealables.map((p) => p.id)).not.toContain('ouverture-suivante-retenue')
    expect(illisibles.prealables.find((p) => p.id === 'releves-inconnus')?.bloquant).toBe(true)
    const partielle = prealablesDeValidation(base({ controlesReleves: [auTrenteEtUn('cp', 830)], lectureIncomplete: 'les relevés : 1 000 lus sur 1 200' }))
    expect(partielle.prealables.map((p) => p.id)).toEqual(['lecture-partielle'])
    expect(partielle.validable).toBe(false)
  })
})

// LE 512 DU PRINCIPAL PARTAGÉ AU 31 DÉCEMBRE (MCBR2-Q2 (A), décision du cabinet du 27/11/2026 ; lib/ouvertureEclatee.ts,
// `refusDeLaBanquePartagee`). Le jeu de MCBR-Q2, le second compte ne tenant son 512200 qu'au 01/01/2027 : il s'écrit au 512000 au
// 31/12/2025. Le dossier repris au 01/01/2025 (le 512000 à 1 000 €), le fournisseur payé 120 € en mars : le 512000 finit 2025 à
// 880 €, ce que la validation reportera. Les relevés de décembre : le principal à 830 €, le second à 50 €. Données FICTIVES.
describe('prealablesDeValidation — le 512 du principal partagé au 31 décembre (MCBR2-Q2)', () => {
  const PRINCIPAL: CompteDuReleve = { id: 'cp', libelle: 'Compte principal', principal: true, fin_d_identifiant: null, compte: null,
    compte_propre_depuis: null, ouvert_le: null, clos_le: null }
  const SECOND: CompteDuReleve = { id: 'cs', libelle: 'Compte second fictif', principal: false, fin_d_identifiant: null, compte: '512200',
    compte_propre_depuis: '2027-01-01', ouvert_le: '2024-06-01', clos_le: null }
  const auTrenteEtUn = (compte: string, solde: number, id = `r-${compte}`) =>
    controle({ id, compte_bancaire_id: compte, solde_initial: solde, solde_final: solde, somme_mouvements: 0 })
  const base = (o: Partial<DonneesDeValidation> = {}, second: Partial<CompteDuReleve> = {}) => donnees({
    aNouveaux: ouvertureReprise('2025-01-01'), lignes: [ligne('l1', { piece_id: 'p1', compte_bancaire_id: 'cp' })],
    comptesBancaires: { etat: 'lus', comptes: [PRINCIPAL, { ...SECOND, ...second }] },
    controlesReleves: [auTrenteEtUn('cp', 830), auTrenteEtUn('cs', 50)], ...o,
  })
  const retenue = (d: DonneesDeValidation) => prealable(d, 'banque-partagee-retenue')
  const INCONNU_SECOND = 'Le solde au 31/12/2025 du compte bancaire « Compte second fictif » ne se lit sur aucun de ses relevés contrôlés : '
    + 'importer le relevé qui finit ce jour-là, ou celui qui le couvre, avant d\'éclater l\'ouverture de la banque.'

  it('les relevés font le 512000 reporté : rien ne retient, rien ne s’avertit', () => {
    const etat = prealablesDeValidation(base())
    expect(etat.prealables.map((p) => p.id)).not.toContain('banque-partagee-retenue')
    expect(etat.prealables.map((p) => p.id)).not.toContain('banque-au-releve')
    expect(etat.report?.soldes.find((s) => s.compte === '512000')).toMatchObject({ sens: 'debit', montant: 880 })
  })

  it('le second compte sans relevé, ou ses relevés qui se contredisent : bloquant, vers Banque, le compte nommé, aux mots de l’éclatement', () => {
    const p = retenue(base({ controlesReleves: [auTrenteEtUn('cp', 830)] }))
    expect(p).toMatchObject({ bloquant: true, cible: 'banque', nb: null, message: INCONNU_SECOND })
    expect(p?.detail).toBe(detailDeLaBanquePartagee(2025, '512000'))
    expect(p?.detail).toMatch(/^Un second compte bancaire s’écrit au 512000 au 31\/12\/2025, .* l’exercice 2026 ne se validerait plus tant que ce compte s’y écrit\./)
    expect(retenue(base({ controlesReleves: [auTrenteEtUn('cp', 830), auTrenteEtUn('cs', 50), auTrenteEtUn('cs', 70, 'r-cs-bis')] }))?.message).toBe(
      'Les relevés du compte bancaire « Compte second fictif » disent des soldes différents au 31/12/2025 : l\'un d\'eux ne dit pas le '
        + 'bon, et l\'ouverture de la banque ne s\'éclate pas.')
    expect(prealablesDeValidation(base({ controlesReleves: [auTrenteEtUn('cp', 830)] })).validable).toBe(false)
  })

  it('la somme ne fait pas le 512000 reporté, même le second compte à zéro : bloquant, les deux montants dits ; l’avertissement chiffre l’écart', () => {
    expect(retenue(base({ controlesReleves: [auTrenteEtUn('cp', 830), auTrenteEtUn('cs', 60)] }))?.message).toBe(auFormat(
      'Les soldes des relevés au 31/12/2025 (890,00 €) ne font pas l\'ouverture du compte 512000 (880,00 €) : '
        + 'l\'ouverture de la banque ne s\'éclate pas entre ses comptes.'))
    // À la différence de l'éclatement, un second compte au solde nul ne dispense de rien.
    const zero = base({ controlesReleves: [auTrenteEtUn('cp', 830), auTrenteEtUn('cs', 0)] })
    expect(retenue(zero)?.message).toBe(auFormat('Les soldes des relevés au 31/12/2025 (830,00 €) ne font pas l\'ouverture du compte 512000 '
      + '(880,00 €) : l\'ouverture de la banque ne s\'éclate pas entre ses comptes.'))
    expect(prealable(zero, 'banque-au-releve')?.bloquant).toBe(false)
  })

  it('le principal sans relevé : bloquant, le principal nommé ; le second compte « jamais » son 512 propre aussi', () => {
    expect(retenue(base({ controlesReleves: [auTrenteEtUn('cs', 50)] }))?.message).toMatch(/« Compte principal » ne se lit sur aucun de ses relevés/)
    expect(retenue(base({ controlesReleves: [auTrenteEtUn('cp', 830)] }, { compte_propre_depuis: '2099-01-01' }))?.message).toBe(INCONNU_SECOND)
  })

  // Hors de ce cas, le 512 confronté au relevé n'est pas partagé : l'écart du principal se dit sous VALID-BANQUE-Q1 (levé le
  // 19/12/2026), retenu puisque son relevé contrôlé finit le 31 décembre — jamais sous `banque-partagee-retenue`.
  it('hors de ce cas, le 512 n’est pas partagé : clos en 2025, un seul compte, un 512 propre déjà tenu', () => {
    // Clos le 30/11/2025 : il ne s'écrit plus au 512000 le 31/12.
    const clos = base({ controlesReleves: [auTrenteEtUn('cp', 830)] }, { clos_le: '2025-11-30' })
    expect(retenue(clos)).toBeUndefined()
    expect(prealable(clos, 'banque-au-releve-retenue')?.bloquant).toBe(true)
    const seul = base({ comptesBancaires: { etat: 'lus', comptes: [PRINCIPAL] }, controlesReleves: [auTrenteEtUn('cp', 830)] })
    expect(retenue(seul)).toBeUndefined()
    expect(prealable(seul, 'banque-au-releve-retenue')?.bloquant).toBe(true)
    // Ouvert en 2025, il tient son 512200 depuis le 01/01/2025 : il ne partage pas le 512000.
    const propre = base({ controlesReleves: [auTrenteEtUn('cp', 830)] }, { ouvert_le: '2025-02-01', compte_propre_depuis: '2025-01-01' })
    expect(retenue(propre)).toBeUndefined()
    expect(prealable(propre, 'banque-au-releve-retenue')?.bloquant).toBe(true)
    // Drapeau de VALID-BANQUE-Q1 baissé (forcé) : l'avertissement d'avant.
    banqueRetenue.leve = false
    for (const d of [clos, seul, propre]) expect(prealable(d, 'banque-au-releve')?.bloquant).toBe(false)
  })

  it('le cas de MCBR-Q2 (le 512 propre au 01/01/2026) : son refus seul, celui que la base dit d’abord', () => {
    const d = base({ controlesReleves: [auTrenteEtUn('cp', 830)] }, { compte_propre_depuis: '2026-01-01' })
    expect(prealable(d, 'ouverture-suivante-retenue')?.message).toBe(INCONNU_SECOND)
    expect(retenue(d)).toBeUndefined()
  })

  it('muet drapeau baissé, sur des contrôles illisibles, et sur une lecture partielle, la validation fermée', () => {
    expect(retenue(base({ comptesBancaires: { etat: 'sans_objet' }, controlesReleves: [controle({ solde_initial: 880, solde_final: 880 })] }))).toBeUndefined()
    const illisibles = prealablesDeValidation(base({ controlesReleves: null }))
    expect(illisibles.prealables.map((p) => p.id)).not.toContain('banque-partagee-retenue')
    expect(illisibles.prealables.find((p) => p.id === 'releves-inconnus')?.bloquant).toBe(true)
    const partielle = prealablesDeValidation(base({ controlesReleves: [auTrenteEtUn('cp', 830)], lectureIncomplete: 'les relevés : 1 000 lus sur 1 200' }))
    expect(partielle.prealables.map((p) => p.id)).toEqual(['lecture-partielle'])
    expect(partielle.validable).toBe(false)
  })
})

// VALID-BANQUE-Q1 (préparé le 19/12/2026, tranché le 19/12/2026 par le cabinet, « Bloquer quand un relevé contrôlé finit le 31 décembre », le drapeau levé le même jour ; lib/banqueAuReleveRetenue.ts) : le 512 qui ne concorde pas avec le
// relevé contrôlé du 31 décembre RETIENT la validation, le drapeau levé ; baissé, la validation d'hier (MVPD7-Q2, les cas
// plus haut, inchangés). Le drapeau joué par un accesseur, remis à celui du module après chaque cas. Données FICTIVES.
const banqueRetenue = vi.hoisted(() => ({ leve: null as boolean | null }))
vi.mock('./banqueAuReleveRetenue', async (original) => {
  const vrai = await original<typeof import('./banqueAuReleveRetenue')>()
  return { ...vrai, get BANQUE_AU_RELEVE_BLOQUANTE_PREVUE() { return banqueRetenue.leve ?? vrai.BANQUE_AU_RELEVE_BLOQUANTE_PREVUE } }
})
afterEach(() => { banqueRetenue.leve = null })

describe('prealablesDeValidation — le 512 retenu par le relevé contrôlé du 31 décembre (VALID-BANQUE-Q1)', () => {
  const sous = <R,>(leve: boolean, f: () => R): R => { banqueRetenue.leve = leve; try { return f() } finally { banqueRetenue.leve = null } }
  const ids = (d: DonneesDeValidation) => prealablesDeValidation(d).prealables.map((p) => p.id)
  const LE_512 = `Le 512000 au 31/12/2025 — nul à l’ouverture, ${formatMoney(120)} au crédit d’écritures dans l’exercice, `
    + `${formatMoney(120)} au crédit au total`
  const FAIT_FOI = ' Le relevé qui finit le 31/12/2025 a été contrôlé à son import : il fait foi, et la validation se retient tant que l’écart demeure.'
  const ecartDe100 = () => donnees({ controlesReleves: [controle({ solde_final: 100 })] })

  it('drapeau baissé : l’avertissement d’hier, au caractère près, et l’exercice validable', () => {
    const etat = sous(false, () => prealablesDeValidation(ecartDe100()))
    expect(etat.validable).toBe(true)
    expect(etat.prealables.map((p) => p.id)).not.toContain('banque-au-releve-retenue')
    expect(etat.prealables.find((p) => p.id === 'banque-au-releve')).toMatchObject({
      bloquant: false, message: `${LE_512} — ne concorde pas avec le relevé du 01/12/2025 au 31/12/2025, de solde final ${formatMoney(100)} : un écart de ${formatMoney(220)}.`,
    })
  })

  it('drapeau levé : l’écart que prouve le relevé qui finit le 31 décembre retient, au format de l’écran, avec son remède', () => {
    const etat = sous(true, () => prealablesDeValidation(ecartDe100()))
    expect(etat.validable).toBe(false)
    expect(etat.prealables.map((p) => p.id)).not.toContain('banque-au-releve')
    const p = etat.prealables.find((x) => x.id === 'banque-au-releve-retenue')
    expect(p).toMatchObject({
      bloquant: true, cible: 'banque', nb: null,
      message: `${LE_512} — ne concorde pas avec le relevé du 01/12/2025 au 31/12/2025, de solde final ${formatMoney(100)} : un écart de ${formatMoney(220)}.${FAIT_FOI}`,
    })
    expect(p?.detail).toMatch(/^Chercher d’abord un mois entré deux fois : un relevé réimporté sous un autre format/)
    expect(p?.detail).toMatch(/Le relevé fait foi : une ouverture fausse .* Validé, l’exercice 2025 reporterait ce 512000 sur l’exercice 2026\.$/)
    // Le relevé concorde : rien, sous les deux états.
    for (const leve of [false, true]) {
      expect(sous(leve, () => ids(donnees({ controlesReleves: [controle({ solde_final: -120 })] })))).not.toContain('banque-au-releve-retenue')
    }
  })

  it('drapeau levé : un avertissement quand aucun relevé contrôlé ne finit le 31 décembre, ou que deux s’y contredisent', () => {
    const janvier = controle({ periode_debut: '2026-01-01', periode_fin: '2026-01-31', solde_initial: -100, solde_final: -50 })
    const lignes = [L1, ligne('l-dec', { date: '2025-12-20', montant: 5, source_fichier: 'chevauche.csv' }),
      ligne('l-jan', { date: '2026-01-10', montant: -35, statut: 'non_rapprochee', source_fichier: 'chevauche.csv' })]
    const chevauche = controle({ periode_debut: '2025-12-15', periode_fin: '2026-01-15', source_fichier: 'chevauche.csv', solde_initial: -126, solde_final: -156 })
    const cas: DonneesDeValidation[] = [
      donnees({ controlesReleves: [janvier] }),
      donnees({ anneesValidees: [2024], lignes, controlesReleves: [chevauche] }),
      donnees({ controlesReleves: [controle({ solde_final: 100, coherent: false })] }),
      donnees({ controlesReleves: [controle({ id: 'a', solde_final: 100 }), controle({ id: 'b', solde_final: 90 })] }),
    ]
    for (const d of cas) {
      const etat = sous(true, () => prealablesDeValidation(d))
      expect(etat.prealables.map((p) => p.id)).not.toContain('banque-au-releve-retenue')
      expect(etat.prealables.find((p) => p.id === 'banque-au-releve')?.bloquant).toBe(false)
    }
  })

  // Relecture adverse avant la levée (19/12/2026) : le relevé de décembre daté du 31 mais arrêté au MATIN de ce jour, les
  // opérations du 31 portées par le relevé suivant, ouvert le 31 (la convention « matin » de REL-BQ1). Son solde final ne dit
  // pas la fin de la journée ; le relevé suivant le contredit, et la cause ne se départage pas : l'avertissement, jamais la retenue.
  it('drapeau levé : un relevé suivant qui couvre le 31 décembre et contredit le solde final laisse l’avertissement', () => {
    const au31 = ligne('l1', { piece_id: 'p1', date: '2025-12-31', source_fichier: 'janvier.csv' })
    const decembre = controle({ id: 'r-dec', source_fichier: 'decembre.csv', solde_initial: 0, solde_final: 0 })
    const janvierDu31 = controle({ id: 'r-jan', source_fichier: 'janvier.csv', periode_debut: '2025-12-31', periode_fin: '2026-01-31',
      solde_initial: 0, solde_final: -120, convention_du_solde: 'matin' })
    const contredit = sous(true, () => prealablesDeValidation(donnees({ lignes: [au31], controlesReleves: [decembre, janvierDu31] })))
    expect(contredit.prealables.map((p) => p.id)).not.toContain('banque-au-releve-retenue')
    expect(contredit.prealables.find((p) => p.id === 'banque-au-releve')?.bloquant).toBe(false)
    // Le relevé de janvier ouvert le 1er, à ce même solde : il ne contredit rien, l'écart retient.
    const janvier = controle({ id: 'r-jan', source_fichier: 'janvier.csv', periode_debut: '2026-01-01', periode_fin: '2026-01-31',
      solde_initial: 0, solde_final: 0 })
    const retenu = sous(true, () => prealablesDeValidation(donnees({ lignes: [ligne('l1', { piece_id: 'p1', date: '2025-12-31' })],
      controlesReleves: [decembre, janvier] })))
    expect(retenu.prealables.map((p) => p.id)).toContain('banque-au-releve-retenue')
  })

  // Relecture adverse avant la levée (19/12/2026) : le dossier de démonstration, décembre importé et pas encore classé. Les
  // mouvements encore à traiter ne sont pas au 512 ; l'écart qu'ils expliquent reste un avertissement (`mouvements-a-traiter`
  // retient déjà) — le remède d'un doublon y égarerait le cabinet ; ce qu'ils n'expliquent pas retient, leur part dite.
  it('drapeau levé : l’écart que les mouvements encore à traiter expliquent ne retient pas ici ; le reste retient', () => {
    const lignes = [L1, ligne('l-at', { piece_id: null, date: '2025-12-20', montant: -100, statut: 'non_rapprochee' })]
    const explique = sous(true, () => prealablesDeValidation(donnees({ lignes, controlesReleves: [controle({ solde_final: -220 })] })))
    expect(explique.prealables.map((p) => p.id)).toContain('mouvements-a-traiter')
    expect(explique.prealables.map((p) => p.id)).not.toContain('banque-au-releve-retenue')
    expect(explique.prealables.find((p) => p.id === 'banque-au-releve')?.bloquant).toBe(false)
    const reste = sous(true, () => prealable(donnees({ lignes, controlesReleves: [controle({ solde_final: -230 })] }), 'banque-au-releve-retenue'))
    expect(reste?.message).toContain(`un écart de ${formatMoney(110)}.${FAIT_FOI} Les mouvements de l’exercice encore à traiter, `
      + `${formatMoney(-100)} au relevé, ne sont pas encore au compte : traités, l’écart serait de ${formatMoney(10)}.`)
  })

  it('drapeau levé : un mouvement entré deux fois — le relevé qui ne tient plus se nomme, son solde final fait toujours foi', () => {
    const doublon = ligne('l1-bis', { piece_id: null, categorie_id: 'c-achats', libelle: 'PRLV FOURNISSEUR OFX', source_fichier: 'releve-2025.ofx' })
    const d = donnees({
      lignes: [L1, doublon],
      ecritures: [E1, E2, ecriture('e3', { piece_id: null, ligne_bancaire_id: 'l1-bis' }),
        ecriture('e4', { piece_id: null, ligne_bancaire_id: 'l1-bis', compte: COMPTE_BANQUE, sens: 'credit' })],
      controlesReleves: [controle({ id: 'r-annee', periode_debut: '2025-01-01', source_fichier: 'releve-2025.pdf', solde_final: -120, convention_du_solde: 'matin' })],
    })
    expect(sous(false, () => prealable(d, 'banque-au-releve'))?.bloquant).toBe(false)
    const p = sous(true, () => prealable(d, 'banque-au-releve-retenue'))
    expect(p?.message).toContain(`de solde final ${formatMoney(-120)} : un écart de ${formatMoney(120)}.${FAIT_FOI}`)
    expect(p?.detail).toContain(`Des relevés de l’exercice ne tiennent plus depuis leur import : du 01/01/2025 au 31/12/2025 : ${formatMoney(120)} de moins qu’à l’import.`)
  })

  it('drapeau levé : l’écart hérité de l’ouverture figée ne retient pas ; ce qui s’en écarte retient, les deux parts dites', () => {
    const reportes = [reporte('s1', '2025-01-01', COMPTE_BANQUE, 'Banque', 'debit', 1000), reporte('s2', '2025-01-01', '101000', 'Capital individuel', 'credit', 1000)]
    const veille = (solde: number) => controle({ id: 'r-2024', periode_debut: '2024-12-01', periode_fin: '2024-12-31', solde_initial: solde, solde_final: solde })
    const au31 = (solde: number) => controle({ id: 'r-2025', solde_initial: solde, solde_final: solde })
    const fige = (controles: ControleReleveBancaire[]) => donnees({ anneesValidees: [2024], soldesReportes: reportes, controlesReleves: controles })
    // Le 512 à 880 € ; la veille, le relevé disait 950 € pour 1 000 € reportés : 50 € hérités, que 2025 ne répare pas.
    const herite = sous(true, () => prealablesDeValidation(fige([veille(950), au31(830)])))
    expect(herite.prealables.map((p) => p.id)).not.toContain('banque-au-releve-retenue')
    expect(herite.prealables.find((p) => p.id === 'banque-au-releve')?.message).toMatch(new RegExp(`un écart de ${formatMoney(50).replace(/\s/g, '\\s')}\\.$`))
    const enPlus = sous(true, () => prealable(fige([veille(950), au31(800)]), 'banque-au-releve-retenue'))
    expect(enPlus?.message).toContain(`un écart de ${formatMoney(80)}. ${formatMoney(50)} en viennent de l’ouverture, figée avec l’exercice 2024 : `
      + `l’écart propre à l’exercice 2025 est de ${formatMoney(30)}.${FAIT_FOI}`)
    // La veille concorde : tout l'écart est de 2025.
    expect(sous(true, () => prealable(fige([veille(1000), au31(830)]), 'banque-au-releve-retenue'))?.message).toContain(`un écart de ${formatMoney(50)}.${FAIT_FOI}`)
    // Aucun relevé ne dit le 31/12/2024 : la part héritée ne se départage pas, l'avertissement reste.
    const illisible = sous(true, () => prealablesDeValidation(fige([au31(800)])))
    expect(illisible.prealables.map((p) => p.id)).not.toContain('banque-au-releve-retenue')
    expect(illisible.prealables.find((p) => p.id === 'banque-au-releve')?.bloquant).toBe(false)
  })

  it('drapeau levé, plusieurs comptes : le 512 d’un seul compte retenu, le 512 partagé laissé à `banque-partagee-retenue`', () => {
    const PRINCIPAL: CompteDuReleve = { id: 'cp', libelle: 'Compte principal', principal: true, fin_d_identifiant: null, compte: null,
      compte_propre_depuis: null, ouvert_le: null, clos_le: null }
    const SECOND: CompteDuReleve = { id: 'cs', libelle: 'Compte second fictif', principal: false, fin_d_identifiant: null, compte: '512200',
      compte_propre_depuis: '2027-01-01', ouvert_le: '2024-06-01', clos_le: null }
    const auTrenteEtUn = (compte: string, solde: number, id = `r-${compte}`) =>
      controle({ id, compte_bancaire_id: compte, solde_initial: solde, solde_final: solde, somme_mouvements: 0 })
    const base = (o: Partial<DonneesDeValidation> = {}, second: Partial<CompteDuReleve> = {}) => donnees({
      aNouveaux: ouvertureReprise('2025-01-01'), lignes: [ligne('l1', { piece_id: 'p1', compte_bancaire_id: 'cp' })],
      comptesBancaires: { etat: 'lus', comptes: [PRINCIPAL, { ...SECOND, ...second }] },
      controlesReleves: [auTrenteEtUn('cp', 830), auTrenteEtUn('cs', 50)], ...o,
    })
    // Le 512 partagé (somme 890 € contre 880 €) : `banque-partagee-retenue` seul retient ; l'avertissement chiffre l'écart.
    const partage = sous(true, () => prealablesDeValidation(base({ controlesReleves: [auTrenteEtUn('cp', 830), auTrenteEtUn('cs', 60)] })))
    expect(partage.prealables.map((p) => p.id)).toContain('banque-partagee-retenue')
    expect(partage.prealables.map((p) => p.id)).not.toContain('banque-au-releve-retenue')
    expect(partage.prealables.find((p) => p.id === 'banque-au-releve')?.bloquant).toBe(false)
    // Le second clos en 2025, ou tenant son 512 propre : le 512000 du principal seul, à 830 € contre 880 €, retient.
    for (const second of [{ clos_le: '2025-11-30' }, { ouvert_le: '2025-02-01', compte_propre_depuis: '2025-01-01' }]) {
      const etat = sous(true, () => prealablesDeValidation(base({ controlesReleves: [auTrenteEtUn('cp', 830)] }, second)))
      expect(etat.prealables.find((p) => p.id === 'banque-au-releve-retenue')?.message).toMatch(new RegExp(`un écart de ${formatMoney(50).replace(/\s/g, '\\s')}\\.`))
      expect(etat.prealables.map((p) => p.id)).not.toContain('banque-au-releve')
      // Baissé : l'avertissement d'hier.
      expect(sous(false, () => prealable(base({ controlesReleves: [auTrenteEtUn('cp', 830)] }, second), 'banque-au-releve'))?.bloquant).toBe(false)
    }
  })
})

// ── L'INVENTAIRE (ligne 35, INV3 ; lib/inventaireDeLaValidation.ts) ────────────────────────────────────────────────────────
// Ce que `valider_exercice` refuse de l'inventaire, dit avant le clic, sous ses mots : sans objet le drapeau baissé (la
// validation d'hier), nul tant qu'il n'est pas lu en entier (la validation se suspend), lu, un exercice d'engagement non
// déclaré se retient. Données FICTIVES.
describe('prealablesDeValidation — l’inventaire (INV3)', () => {
  const ENGAGEMENT: ModeleComptable = { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
  const lu = (declarations: { id: string; exercice: number; retire_le: string | null }[]) =>
    ({ etat: 'lu' as const, operations: [], declarations, provisions: [] })

  it('nul : la validation se suspend sur une lecture partielle ; sans objet : aucun préalable de l’inventaire', () => {
    expect(ids(donnees({ inventaire: null }))).toEqual(['lecture-partielle'])
    expect(ids(donnees({ modele: ENGAGEMENT })).filter((id) => id.startsWith('inventaire') || id === 'extourne-manquante')).toEqual([])
  })

  it('lu, un exercice d’engagement non déclaré se retient sous les mots de la base ; déclaré, ou en trésorerie, rien', () => {
    expect(prealable(donnees({ modele: ENGAGEMENT, inventaire: lu([]) }), 'inventaire-non-declare')).toMatchObject({
      bloquant: true, cible: 'ecritures',
      message: "L'inventaire de l'exercice 2025 n'est pas déclaré : le déclarer fait, même sans régularisation, avant la validation.",
    })
    expect(ids(donnees({ modele: ENGAGEMENT, inventaire: lu([{ id: 'i', exercice: 2025, retire_le: null }]) })))
      .not.toContain('inventaire-non-declare')
    expect(ids(donnees({ inventaire: lu([]) }))).not.toContain('inventaire-non-declare')
  })

  // INV6 : l'onglet Inventaire offert (`INVENTAIRE_EXPORTE` levé), les préalables de l'inventaire y mènent ; baissé (ci-dessus),
  // aux écritures, comme hier. Le message reste celui de la base.
  it('le drapeau `INVENTAIRE_EXPORTE` levé, ils mènent à l’onglet Inventaire', () => {
    inventaireExporte.leve = true
    expect(prealable(donnees({ modele: ENGAGEMENT, inventaire: lu([]) }), 'inventaire-non-declare')).toMatchObject({
      bloquant: true, cible: 'inventaire',
      message: "L'inventaire de l'exercice 2025 n'est pas déclaré : le déclarer fait, même sans régularisation, avant la validation.",
    })
  })
})

// UN COMPTE, UN SEUL POSTE DE LA 2035, AVANT LA VALIDATION (L1-Q1 (A), réponse du cabinet du 18/11/2026 ;
// lib/unCompteUnPoste.ts) : deux catégories de deux postes au même compte avertissent sans retenir la validation, par le même
// module que la Vue d'ensemble. Muet sur une lecture partielle, sur un autre exercice et quand les postes disent la même ligne.
// Données FICTIVES.
describe('prealablesDeValidation — un compte sur plusieurs lignes de la 2035 (L1-Q1)', () => {
  const BUREAU: Categorie = { ...ACHATS, id: 'c-bureau', code: 'bureau', libelle: 'Bureau', poste_2035: 'Fournitures de bureau' }
  const p2 = piece('p2', { categorie_id: BUREAU.id, tiers: 'Papeterie fictive', montant_ttc: 30, date_piece: '2025-05-10' })
  const l2 = ligne('l2', { piece_id: 'p2', date: '2025-05-12', montant: -30, libelle: 'PRLV PAPETERIE' })
  const e3 = ecriture('e3', { piece_id: 'p2', date: '2025-05-12', compte: E1.compte, montant: 30, libelle: 'Papeterie fictive' })
  const e4 = ecriture('e4', { piece_id: 'p2', ligne_bancaire_id: 'l2', date: '2025-05-12', compte: COMPTE_BANQUE, montant: 30, sens: 'credit', libelle: 'Papeterie fictive' })
  const deuxPostes = (o: Surcharges = {}) => donnees({
    categories: [ACHATS, BUREAU], piecesValidees: [P1, p2], lignes: [L1, l2], ecritures: [E1, E2, e3, e4], ...o,
  })

  it('avertit avant le clic, nomme le compte et ses lignes, et ne retient pas la validation', () => {
    const etat = prealablesDeValidation(deuxPostes())
    const p = etat.prealables.find((x) => x.id === 'comptes-sur-plusieurs-postes')
    expect(p).toMatchObject({ nb: 1, bloquant: false, cible: 'cloture' })
    expect(p?.message).toMatch(/^compte de charge ou de produit qui alimente plusieurs lignes de la 2035/)
    expect(p?.detail).toContain(`${E1.compte} (2025) :`)
    expect(etat.prealables.filter((x) => x.bloquant).map((x) => x.id)).not.toContain('comptes-sur-plusieurs-postes')
  })

  it('se tait quand les deux catégories disent la même ligne, et sur une lecture partielle', () => {
    expect(ids(deuxPostes({ categories: [ACHATS, { ...BUREAU, poste_2035: ACHATS.poste_2035 }] }))).not.toContain('comptes-sur-plusieurs-postes')
    expect(ids(deuxPostes({ lectureIncomplete: 'le relevé est lu en partie' }))).toEqual(['lecture-partielle'])
  })

  it('ne regarde que l’exercice qui se valide', () => {
    expect(ids(deuxPostes({ annee: 2024, anneeCourante: 2026 }))).not.toContain('comptes-sur-plusieurs-postes')
  })
})

// EL4 (EL-Q6 (A)) : les écritures libres que l'expert-comptable a mises hors de la 2035 se disent avant le clic, chiffrées, et
// ne retiennent pas la validation ; sans elles, rien ne s'ajoute.
describe('les écritures libres hors de la 2035 (EL4)', () => {
  const ecartDeclare = (id: string, ecritures: number) => ({
    cle: `libre:${id}`, source: null, reference: { type: 'libre' as const, id }, libelle: `Écriture libre ${id}`, date: '2025-12-31',
    declaration: 0, ecritures, comptesDeclaration: [], comptesEcritures: ['615000'], autresExercices: [],
    motif: 'ecriture_libre_hors_2035' as const,
  })

  it('sans écart déclaré, rien ne s’ajoute', () => {
    expect(ids(donnees())).not.toContain('ecritures-libres-hors-2035')
    const d = donnees()
    expect(ids({ ...d, concordance: { ...d.concordance!, ecartsDeclares: [] } })).not.toContain('ecritures-libres-hors-2035')
  })

  it('deux écritures déclarées : un avertissement qui les compte et chiffre l’écart du résultat, sans bloquer', () => {
    const d = donnees()
    const avec = { ...d, concordance: { ...d.concordance!, ecartsDeclares: [ecartDeclare('a', -30), ecartDeclare('b', -12.5)] } }
    const p = prealable(avec, 'ecritures-libres-hors-2035')
    expect(p).toMatchObject({ nb: 2, bloquant: false, cible: 'cloture', message: formeDuGroupe(2, messageDesEcrituresLibresHorsDeLa2035(-42.5)) })
    expect(p!.message).toContain('42,50')
    expect(p!.message).toContain('par décision de l’expert-comptable')
    // La validation n'en est pas retenue : l'état est celui de la même donnée sans eux.
    expect(prealablesDeValidation(avec).prealables.filter((x) => x.bloquant))
      .toEqual(prealablesDeValidation(d).prealables.filter((x) => x.bloquant))
  })
})

// L3-Q3 (A) : le justificatif d'une note de frais rangé sous un autre type se dit avant la validation, sans la retenir.
describe('prealablesDeValidation — le justificatif d’une note de frais à ranger (L3-Q3)', () => {
  const notesDeFrais = {
    etat: 'lues' as const,
    lesNotes: { complete: true, lignes: [{ id: 'n1', auteur: 'u1', beneficiaire_salarie: null, etat: 'remboursee' as const, piece_id: 'p1' }] },
    justificatifs: { complete: true, lignes: [{ id: 'p1', nom_fichier: 'repas.pdf', type_piece: 'achat' as const }] },
    acces: { complete: true, lignes: [{ user_id: 'u1', droit_achats: true }] },
  }

  it('un avertissement qui mène aux Justificatifs, jamais un refus ; rien le drapeau baissé', () => {
    const etat = prealablesDeValidation(donnees({ notesDeFrais }))
    expect(etat.prealables.find((p) => p.id === 'justificatifs-de-notes-a-ranger'))
      .toMatchObject({ nb: 1, bloquant: false, cible: 'pieces', detail: 'repas.pdf : rangé en « Achat », attendu en « Note de frais »' })
    expect(etat.validable).toBe(true)
    expect(ids(donnees())).not.toContain('justificatifs-de-notes-a-ranger')
  })
})

// MANQ2Q1-Q5 (A), réponse du cabinet du 12/12/2026 : la facture dite déjà payée à son émission, que le registre des encaissements
// ne solde pas, se dit avant la validation, sans la retenir — le module et ses silences : dejaPayeesSansEncaissement.test.ts.
describe('prealablesDeValidation — la facture déjà payée sans son paiement au registre (MANQ2Q1-Q5)', () => {
  const LIGNE = { ordre: 1, designation: 'Conseil', quantite: 1, prix_unitaire_ht: 1000, taux_tva: 20 }
  const facturesDejaPayees = (o: Partial<FactureEmise> = {}) => ({
    etat: 'lues' as const, factures: [factureCii([LIGNE], { deja_payee: true, date_emission: '2025-09-15', numero: 'F2025-0007', ...o })],
    lignes: [{ facture_id: 'f1', ...LIGNE }], encaissements: [], parts: [], incomplete: null,
  })

  it('un avertissement qui mène aux Factures, jamais un refus ; rien le drapeau baissé ni sur une lecture partielle', () => {
    const etat = prealablesDeValidation(donnees({ facturesDejaPayees: facturesDejaPayees() }))
    expect(etat.prealables.find((p) => p.id === 'factures-deja-payees-sans-encaissement')).toMatchObject({
      nb: 1, bloquant: false, cible: 'factures', message: formeDuGroupe(1, AVERTISSEMENT_DEJA_PAYEES_SANS_ENCAISSEMENT),
      detail: 'F2025-0007 du 15/09/2025 (À encaisser)',
    })
    expect(etat.validable).toBe(true)
    expect(ids(donnees())).not.toContain('factures-deja-payees-sans-encaissement')
    expect(ids(donnees({ facturesDejaPayees: { ...facturesDejaPayees(), incomplete: 'registre lu en partie' } })))
      .not.toContain('factures-deja-payees-sans-encaissement')
  })

  it('se tait sur une facture datée d’un exercice validé, dont le paiement ne s’enregistrerait plus', () => {
    expect(ids(donnees({ facturesDejaPayees: facturesDejaPayees(), anneesValidees: [2024] })))
      .toContain('factures-deja-payees-sans-encaissement')
    expect(ids(donnees({ facturesDejaPayees: facturesDejaPayees({ date_emission: '2024-12-31' }), anneesValidees: [2024] })))
      .not.toContain('factures-deja-payees-sans-encaissement')
  })
})

// ── LE DOSSIER CONSERVÉ (ligne 44, INAL5 ; lib/departDuClient.ts, 04/12/2026) ─────────────────────────────────────────────────
// La garde `garder_dossier_conserve` refuse l'exercice validé d'un dossier conservé : dit avant le clic, aux mots de la base,
// et menant à l'onglet Informations, où la conservation se lève. Nulle (pas revenue, illisible) : la validation se suspend.
// Données FICTIVES.
describe('prealablesDeValidation — le dossier conservé', () => {
  it('nulle : la validation se suspend sur une lecture partielle, qui nomme la conservation', () => {
    const etat = prealablesDeValidation(donnees({ conservation: null }))
    expect(etat.prealables.map((p) => p.id)).toEqual(['lecture-partielle'])
    expect(etat.prealables[0].message).toContain('la conservation du dossier n’est pas lue')
    expect(etat.validable).toBe(false)
  })

  it('aucune : aucun préalable du dossier conservé', () => {
    expect(ids(donnees({ conservation: AUCUNE_CONSERVATION }))).not.toContain('dossier-conserve')
  })

  it('en cours : un préalable bloquant aux mots de la base, qui mène à l’onglet Informations', () => {
    const etat = prealablesDeValidation(donnees({ conservation: { etat: 'conserve', jusquAu: '2035-12-31' } }))
    expect(etat.prealables.find((p) => p.id === 'dossier-conserve')).toEqual({
      id: 'dossier-conserve', nb: null, cible: 'informations', bloquant: true,
      message: 'Ce dossier est conservé jusqu’au 31/12/2035 : aucun exercice ne s’y valide plus. La conservation se lève dans l’onglet Informations.',
    })
    expect(etat.validable).toBe(false)
  })
})

// Données FICTIVES. LES SORTIES DU REGISTRE (SORTIE4 ; lib/sortiesDeLaValidation.ts) : sans objet le drapeau baissé, rien ne change.
describe('prealablesDeValidation — les sorties du registre', () => {
  const PLAN_DES_SORTIES = { ...PLAN_PAR_DEFAUT, valeur_des_immobilisations_cedees: '657000', produits_des_cessions: '757000', creances_sur_cessions: '462000' }
  const BIEN_SORTI = {
    id: 'b-s', dossier_id: 'd1', piece_id: null, nature_id: null, libelle: 'Échographe', valeur: 1_200,
    date_acquisition: '2023-01-01', date_mise_en_service: '2023-01-01', duree_annees: 5, created_at: '2023-01-02T09:00:00Z',
  } as Immobilisation
  const SORTIE_2025 = {
    id: 's-1', dossier_id: 'd1', immobilisation_id: 'b-s', nature: 'mise_au_rebut' as const, date_sortie: '2025-07-01', prix: 0,
    quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: null, exoneration_denominateur: null,
    modifiee_le: '2025-07-02T10:00:00Z',
  }
  const avecLesSorties = (o: Surcharges = {}) => donnees({
    modele: { mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_DES_SORTIES, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT },
    immobilisations: [BIEN_SORTI], sorties: { etat: 'lues', sorties: [SORTIE_2025] }, ...o,
  })

  it('nulles : la validation se suspend sur une lecture partielle, qui nomme les sorties', () => {
    const etat = prealablesDeValidation(donnees({ sorties: null }))
    expect(etat.prealables.map((p) => p.id)).toEqual(['lecture-partielle'])
    expect(etat.prealables[0].message).toContain('les sorties du registre des immobilisations ne sont pas lues en entier')
  })

  it('sans objet (le drapeau baissé) : aucun préalable des sorties, même avec le bien au registre', () => {
    expect(ids(avecLesSorties({ sorties: SORTIES_SANS_OBJET }))).not.toContain('sorties-a-ecrire')
  })

  it('une sortie de l’exercice dont l’écriture manque retient la validation, vers l’onglet Immobilisations, son bien nommé', () => {
    const etat = prealablesDeValidation(avecLesSorties())
    const p = etat.prealables.find((x) => x.id === 'sorties-a-ecrire')!
    expect(p).toMatchObject({ nb: 1, bloquant: true, cible: 'immobilisations' })
    expect(p.message).toMatch(/^sortie du registre des immobilisations dont l'écriture manque/)
    expect(p.detail).toContain('« Échographe », sorti le 01/07/2025')
    expect(etat.validable).toBe(false)
    // Une sortie de l'exercice suivant ne retient pas celui-ci.
    expect(ids(avecLesSorties({ sorties: { etat: 'lues', sorties: [{ ...SORTIE_2025, date_sortie: '2026-02-01' }] } }))).not.toContain('sorties-a-ecrire')
  })
  // SORTIE5 : la dotation du 31/12 de l'année de la sortie ne s'écrit plus (l'écriture de la sortie la porte jusqu'à la veille) ;
  // sans les sorties, `dotations-a-ecrire` la réclamerait pour toujours, la base la refusant.
  it('les sorties lues : la dotation 2025 du bien sorti n’est plus réclamée ; sans objet, celle d’hier l’est', () => {
    expect(ids(avecLesSorties())).not.toContain('dotations-a-ecrire')
    expect(ids(avecLesSorties({ sorties: SORTIES_SANS_OBJET }))).toContain('dotations-a-ecrire')
  })
})

// BANQUE-NEUF-Q1 (A) : le drapeau du solde d'ouverture d'un compte ajouté, baissé, joué levé par un accesseur.
const drapeauDuSolde = vi.hoisted(() => ({ leve: false }))
vi.mock('./soldeDOuvertureDrapeau', () => ({ get SOLDE_D_OUVERTURE_PREVU() { return drapeauDuSolde.leve } }))
afterEach(() => { drapeauDuSolde.leve = false })

// FILET DU 01/01/2027 : les bornes des préalables qui retiennent la validation — un relevé incohérent à cheval sur une borne de
// l'exercice (filet-prealables#1), une pièce à valider du jour même de l'ouverture reprise (filet-prealables#2), les mouvements à
// traiter de janvier suivant hors de l'écart expliqué (filet-prealables#3), un premier relevé parti d'un découvert
// (filet-prealables#4). Données FICTIVES.
describe('prealablesDeValidation — Filet du 01/01/2027', () => {
  const sous = <R,>(leve: boolean, f: () => R): R => { banqueRetenue.leve = leve; try { return f() } finally { banqueRetenue.leve = null } }
  const incoherent = (o: Partial<ControleReleveBancaire>): ControleReleveBancaire => ({
    id: 'r1', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', source_fichier: 'releve.pdf', solde_initial: 0, solde_final: 0, somme_mouvements: 80, ecart: 80,
    coherent: false, periode_debut: '2025-03-01', periode_fin: '2025-03-31', created_at: '2026-01-05T00:00:00Z', ...o,
  })

  it('un relevé incohérent à cheval sur le 31 décembre, ou sur le 1er janvier, est de l’exercice : il retient', () => {
    for (const [periode_debut, periode_fin] of [['2025-12-05', '2026-01-04'], ['2024-12-15', '2025-01-14']]) {
      const d = donnees({ controlesReleves: [incoherent({ periode_debut, periode_fin })] })
      expect(prealable(d, 'releve-incoherent'), periode_debut).toMatchObject({ nb: 1, bloquant: true })
      expect(prealablesDeValidation(d).validable, periode_debut).toBe(false)
    }
    expect(ids(donnees({ controlesReleves: [incoherent({ periode_debut: '2026-01-01', periode_fin: '2026-01-31' })] }))).not.toContain('releve-incoherent')
  })

  it('une pièce à valider datée du jour même de l’ouverture reprise est de la période tenue : elle retient', () => {
    const d = donnees({ aNouveaux: ouvertureReprise('2025-01-01'), piecesAValider: [piece('a1', { statut: 'a_valider', date_piece: '2025-01-01', montant_ttc: 480 })] })
    expect(prealable(d, 'pieces-a-valider')).toMatchObject({ nb: 1, bloquant: true })
    expect(prealablesDeValidation(d).validable).toBe(false)
    expect(prealable(donnees({ aNouveaux: [aNouveau('2025-06-01')], piecesAValider: [piece('a1', { statut: 'a_valider', date_piece: '2025-06-01' })] }),
      'pieces-a-valider')?.nb).toBe(1)
    expect(ids(donnees({ aNouveaux: [aNouveau('2025-06-01')], piecesAValider: [piece('a1', { statut: 'a_valider', date_piece: '2025-05-31' })] })))
      .not.toContain('pieces-a-valider')
  })

  it('drapeau levé : un mouvement à traiter de janvier suivant n’explique pas l’écart du 31 décembre', () => {
    // Le 512 au 31/12/2025 : −120 € ; le relevé de décembre finit à −230 € : 110 € d'écart, aucun mouvement de 2025 à traiter.
    // Un prélèvement du 08/01/2026 de −110 € reste à traiter : il n'est pas de l'exercice, l'écart retient tout entier.
    const lignesDe = (montant: number) => [L1, ligne('l-jan', { piece_id: null, date: '2026-01-08', montant, statut: 'non_rapprochee' })]
    const etat = sous(true, () => prealablesDeValidation(donnees({ lignes: lignesDe(-110), controlesReleves: [controle({ solde_final: -230 })] })))
    expect(etat.validable).toBe(false)
    const p = etat.prealables.find((x) => x.id === 'banque-au-releve-retenue')
    expect(p?.bloquant).toBe(true)
    expect(p?.message).toContain(`un écart de ${formatMoney(110)}.`)
    expect(p?.message).not.toContain('encore à traiter')
    const autre = sous(true, () => prealable(donnees({ lignes: lignesDe(-100), controlesReleves: [controle({ solde_final: -230 })] }), 'banque-au-releve-retenue'))
    expect(autre?.message).toContain(`un écart de ${formatMoney(110)}.`)
    expect(autre?.message).not.toContain('traités, l’écart serait')
  })

  it('un premier relevé parti d’un découvert de 350 € retient la validation d’un dossier ouvert sans reprise', () => {
    const d = donnees({ controlesReleves: [
      controle({ id: 'r-jan', periode_debut: '2025-01-01', periode_fin: '2025-01-31', solde_initial: -350, solde_final: -350 }),
      controle({ solde_initial: -350, solde_final: -470 }),
    ] })
    const p = prealable(d, 'ouverture-sans-reprise')
    expect(p?.bloquant).toBe(true)
    expect(p?.message).toContain(`part d'un solde de ${formatMoney(-350)} au 01/01/2025`)
    expect(prealablesDeValidation(d).validable).toBe(false)
  })
})
