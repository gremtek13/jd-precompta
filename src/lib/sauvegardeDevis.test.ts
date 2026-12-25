import { INVENTAIRE_PREVU } from './inventaire'
import { VEHICULES_AU_REEL_PREVUS } from './vehiculesAuReelEnBase'
import { DEDUCTIONS_DU_MEDECIN_PREVUES } from './deductionsDuMedecinEnBase'
import { CATEGORIES_COUVERTES_PREVUES } from './categoriesCouvertesEnBase'
import { RECETTES_D_AVANT_LA_REPRISE_PREVUES } from './recettesDAvantLaReprise'
import { NATURES_ET_SEUILS_PROPRES_PREVUS } from './franchiseParNature'
import { describe, expect, it } from 'vitest'
import { ADRESSES_DES_ACCES_RETIRES_PREVUES } from './adressesDesAccesRetires'
import { OUVERTURES_ATTESTEES_PREVUES } from './ouverturesAttestees'
import { ADRESSES_RECEPTION_EXPORTEES } from './adressesReception'
import { ARTICLES_EXPORTES } from './articles'
import { CAISSE_EXPORTEE } from './caisse'
import { COMPTES_BANCAIRES_EN_BASE, COMPTES_BANCAIRES_PREVUS } from './comptesBancaires'
import { DOSSIER_DU_CABINET_PREVU } from './dossierDuCabinet'
import { CONTACTS_EXPORTES } from './contacts'
import { ACOMPTES_PREVUS, DEVIS_EXPORTES, ENVOI_DES_DEVIS_PREVU } from './devis'
import { EXEMPLAIRES_DES_FACTURES_EXPORTES, JUMELLE_INVERSEE_EXPORTEE } from './exemplairesDesFactures'
import { FACTURES_IMPORTEES_PREVUES } from './facturesImportees'
import { NUMEROTATION_CONTINUE_PREVUE } from './numerotationContinue'
import { PIECE_D_UNE_FACTURE_REPRISE_PREVUE } from './pieceDUneFactureReprise'
import { PARAMETRES_FACTURATION_EXPORTES } from './parametresFacturation'
import { TRACE_DES_DROITS_PREVUE } from './traceDesDroits'
import { SITUATIONS_PUBLIEES_EXPORTEES } from './situationsPubliees'
import { PREVISIONS_PUBLIEES_PREVUES } from './previsionsPubliees'
import { HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE } from './hausseDuChiffreDAffaires'
import { PAIEMENTS_ASSURANCE_MALADIE_PREVUS } from './paiementsAssuranceMaladie'
import { FACTURES_ASSURANCE_MALADIE_EN_BASE } from './importDuFactureAssuranceMaladie'
import { ASSOCIATIONS_ASSURANCE_MALADIE_PREVUES } from './rapprochementAssuranceMaladie'
import { LETTRES_DE_MISSION_PREVUES } from './lettresDeMission'
import { ORIGINAUX_RETENUS_PREVUS } from './originauxRetenus'
import { HONORAIRES_FACTURES_PREVUS } from './honorairesAFacturer'
import { DEPOT_DES_HONORAIRES_PREVU } from './depotDesHonoraires'
import { DEPART_DU_CLIENT_PREVU } from './departDuClient'
import { DOCUMENTS_ET_DEMANDES_PREVUS } from './documentsEtDemandes'
import { ACHATS_DU_CLIENT_PREVUS } from './achatsClient'
import { NOTES_DE_FRAIS_PREVUES } from './notesDeFrais'
import { SAISIES_2035_EN_BASE } from './saisies2035'
import { SAISIES_2035E_PREVUES } from './saisies2035E'
import { MODELE_DU_CABINET_PREVU } from './modeleDuCabinet'
import { COPIE_DES_FICHIERS_PREVUE } from './copieDesFichiers'
import { STOCKS_PREVUS } from './stocks'
import { EXERCICES_DECALES_PREVUS } from './exercices'
import { AFFECTATION_PREVUE } from './affectationDuResultat'
import { OPTIONS_DES_CABINETS_EN_BASE } from './modulesDuCabinet'
import { ECRITURES_LIBRES_PREVUES } from './ecritureLibre'
import { CONTRE_PASSATION_DES_ECRITURES_LIBRES_PREVUE } from './contrePassationDesEcrituresLibres'
import { ECRITURES_DES_SORTIES_PREVUES } from './rolesDeLaSortie'
import { SOLDE_D_OUVERTURE_PREVU } from './soldeDOuvertureDrapeau'
import { REGLAGES_D_EXPORT_PREVUS } from './reglagesDExport'
import { JOURNAL_DES_EXPORTS_PREVU } from './journalDesExports'
import { CODES_DES_CLIENTS_PREVUS } from './codesDesClients'
import { REMPLACEMENT_DES_JOURNEES_PREVU } from './remplacementDesJourneesAssuranceMaladie'
import { CONSOMMATION_TENUE_PAR_LA_FONCTION } from './consommationDeLAssistant'
import { ENVOIS_RESERVES_EN_BASE } from './envoisReserves'
import { PAGES_LUES_A_LA_RECEPTION_EN_BASE } from './pagesLuesALaReception'
import { PART_PROFESSIONNELLE_DES_BIENS_PREVUE } from './partProfessionnelleDesBiens'
import { PARAMETRES_DES_COTISATIONS_EXPORTES } from './parametresDesCotisations'
import {
  auGrapheDeLaCaisse,
  auGrapheDeLaContrePassation,
  auGrapheDesEcrituresDesSorties,
  auGrapheDuSoldeDOuverture,
  auGrapheDeLEnvoiDesDevis,
  auGrapheDesAcomptes,
  auGrapheDesExemplaires,
  auPlan,
  auPlanAujourdHui,
  auPlanDeLaCaisse,
  auPlanDeLaNumerotationContinue, auPlanDeLaPieceDUneFactureReprise,
  auPlanDeLaTraceDesDroits,
  auPlanDesAdressesDesAccesRetires,
  auPlanDesOuverturesAttestees,
  auPlanDesFacturesImportees,
  auPlanDesSituationsPubliees,
  auPlanDesPrevisionsPubliees,
  auPlanDeLaHausseDuChiffreDAffaires,
  auPlanDesPaiementsAssuranceMaladie,
  auPlanDuFactureAssuranceMaladie,
  auPlanDeLAssociationAssuranceMaladie,
  auPlanDesSaisies2035,
  auPlanDesParametresDesCotisations,
  auPlanDesComptesBancaires,
  auGrapheDesComptesBancaires,
  auGrapheDuDossierDuCabinet,
  auGrapheDeLInventaire,
  auPlanDeLInventaire,
  auGrapheDesStocks,
  auPlanDesStocks,
  auGrapheDeLAffectation,
  auPlanDeLAffectation,
  auPlanDesOriginauxLiberes,
  auPlanDesAdressesReception,
  auPlanDesArticles,
  auPlanDesContacts,
  auPlanDesParametresFacturation,
  auPlanDuJournalDesDesignations,
  CHEMINS_DOSSIER,
  CHEMINS_DOSSIER_PREVUS,
  CLES_PRIMAIRES,
  CLES_PRIMAIRES_PREVUES,
  LIENS_GARDES,
  ORDRE_RESTAURATION,
  ORDRE_RESTAURATION_PREVU,
  planExportDossier,
  RELATIONS,
  RELATIONS_PREVUES,
  TABLES_DES_DEVIS,
  tablesSansChemin,
  violationsOrdre, auPlanDesLettresDeMission, auPlanDesHonorairesFactures, auPlanDesHonorairesDeposes,
  auPlanDesDocumentsEtDemandes, auPlanDesAchatsDuClient, auPlanDesNotesDeFrais, auPlanDesSaisies2035E, auPlanDuModeleDuCabinet, auPlanDesCopiesDesFichiers, auPlanDesExercices, auPlanDuDepart, TABLES_DU_DEPART,
  auPlanDesOptionsDesCabinets, auPlanDesEcrituresLibres, auGrapheDesEcrituresLibres, auPlanDesReglagesDExport,
  auPlanDesCodesDesClients, auPlanDesRemplacementsAssuranceMaladie, auPlanDesConsommations, auPlanDesSortiesDImmobilisations, auPlanDesVehiculesAuReel, auPlanDesDeductionsDuMedecin,
  auPlanDesCategoriesCouvertes, auPlanDesNaturesDeRecette, auPlanDesRecettesDAvantLaReprise,
  auPlanDuJournalDesExports,
  auPlanDuRetraitDUnImport,
  auPlanDesEnvoisDuJour, auPlanDesPagesDuJour, auPlanDesPartsProfessionnelles,
} from './sauvegarde'
import { SORTIE_D_IMMOBILISATION_PREVUE } from './sortieDImmobilisationEnBase'
import { RETRAIT_D_UN_IMPORT_PREVU } from './retraitDUnImport'

// LES DEVIS AU PLAN DE SAUVEGARDE (espace client, étape P5). Leurs migrations attendent l'accord du cabinet : tant que
// l'export ne les porte pas, le plan effectif ne doit RIEN dire d'eux — une sauvegarde lirait une table absente et
// échouerait —, et le plan PRÉVU doit déjà être juste, pour que lever `DEVIS_EXPORTES` suffise le jour venu. Les tests qui
// confrontent le plan au schéma exporté (`sauvegardeRelations`, `sauvegardeTables`, `sauvegardeClesPrimaires`) jugent
// l'état effectif ; celui-ci juge les deux, et leur lien.

describe('le filtre du plan', () => {
  it('une table des devis n’est au plan que le drapeau levé ; toute autre l’est toujours', () => {
    for (const table of TABLES_DES_DEVIS) {
      expect(auPlan(table, false), table).toBe(false)
      expect(auPlan(table, true), table).toBe(true)
    }
    for (const table of ['dossiers', 'factures_emises', 'devis_inconnu', 'exercices_valides']) {
      expect(auPlan(table, false), table).toBe(true)
      expect(auPlan(table, true), table).toBe(true)
    }
  })

  it('le plan effectif est le plan prévu filtré par les drapeaux, liste par liste', () => {
    // Depuis l'étape A1, le filtre du jour compose celui des devis et celui des articles (sauvegardeArticles.test.ts) ;
    // depuis l'étape A6a, celui des adresses de réception (sauvegardeAdressesReception.test.ts) ; depuis l'étape A4a, celui
    // des contacts (sauvegardeContacts.test.ts) ; depuis l'étape A5a, celui des paramètres de facturation
    // (sauvegardeParametresFacturation.test.ts) ; depuis l'étape VF1a, le graphe retire aussi la relation de l'exemplaire d'une
    // facture tant que sa migration n'est pas exportée (sauvegardeExemplaires.test.ts) ; depuis l'étape VF6b, celui du journal
    // des désignations (sauvegardeDesignations.test.ts) ; depuis l'étape C2, celui de la caisse, et le graphe retire ses
    // relations — dont celle du brouillon vers une opération — tant que ses migrations ne sont pas exportées
    // (sauvegardeCaisse.test.ts) ; depuis l'étape P6c1, le graphe retire le devis envoyé tant que la migration de l'envoi
    // n'est pas exportée (sauvegardeEnvoiDesDevis.test.ts) ; depuis l'étape P1-trace, celui de la trace des droits
    // (sauvegardeTraceDesDroits.test.ts) ; depuis l'étape A8a, celui des factures reprises (sauvegardeFacturesImportees.test.ts) ;
    // depuis l'étape A9a, celui de la numérotation qui continue (sauvegardeNumerotationContinue.test.ts) ; depuis le lot MCB1,
    // celui des comptes bancaires, et le graphe retire les clés des mouvements et des contrôles vers leur compte
    // (sauvegardeComptesBancaires.test.ts) ; depuis P1T-E2, celui de l'adresse des accès retirés
    // (sauvegardeAdressesDesAccesRetires.test.ts) ; depuis LM7, celui des factures d'honoraires
    // (sauvegardeHonorairesFactures.test.ts) ; depuis INAL5, celui du départ d'un client (sauvegardeDepartDuClient.test.ts) ;
    // depuis B2, celui des documents et des demandes du cabinet (sauvegardeDocumentsEtDemandes.test.ts) ; depuis B4, celui
    // des achats du client (sauvegardeAchatsDuClient.test.ts) ; depuis C8-Q2, celui des prévisions publiées
    // (sauvegardePrevisionsPubliees.test.ts) ; depuis le 15/11/2026, celui de l'alerte de hausse du chiffre d'affaires
    // (sauvegardeHausseDuChiffreDAffaires.test.ts) ; depuis P1TQ2-Q1, celui des auteurs des ouvertures d'accès
    // (sauvegardeOuverturesAttestees.test.ts) ; depuis BOR3, celui du facturé à l'assurance maladie
    // (sauvegardeFacturesAssuranceMaladie.test.ts) ; depuis NOE8, celui de l'association des paiements de l'assurance maladie
    // (sauvegardeAssociationsAssuranceMaladie.test.ts) ; depuis EL8, celui des écritures libres, et le graphe retire la clé du
    // brouillon vers une écriture libre (sauvegardeEcrituresLibres.test.ts) ; depuis EL7, le graphe retire la relation de la
    // contre-passation d'une écriture libre tant que sa migration n'est pas exportée (sauvegardeContrePassation.test.ts) ;
    // depuis EXP-Q4, celui des réglages de l'export vers un logiciel comptable (sauvegardeReglagesDExport.test.ts) ; depuis
    // EXP58-Q2, celui du compteur des codes des fiches clients (sauvegardeCodesDesClients.test.ts) ; depuis NOE4R-Q2, celui de la
    // trace des paiements de l'assurance maladie remplacés (sauvegardeRemplacementsAssuranceMaladie.test.ts) ; depuis ASSIST-Q1,
    // celui du journal de consommation de l'assistant (sauvegardeConsommationsDeLAssistant.test.ts) ; depuis EXP-Q3, celui du
    // journal des exports vers un logiciel comptable (sauvegardeExportsVersUnLogiciel.test.ts).
    for (const table of ORDRE_RESTAURATION_PREVU) {
      expect(auPlanAujourdHui(table), table).toBe(auPlan(table, DEVIS_EXPORTES) && auPlanDesArticles(table, ARTICLES_EXPORTES)
        && auPlanDesAdressesReception(table, ADRESSES_RECEPTION_EXPORTEES) && auPlanDesContacts(table, CONTACTS_EXPORTES)
        && auPlanDesParametresFacturation(table, PARAMETRES_FACTURATION_EXPORTES)
        && auPlanDuJournalDesDesignations(table, JUMELLE_INVERSEE_EXPORTEE) && auPlanDeLaCaisse(table, CAISSE_EXPORTEE)
        && auPlanDeLaTraceDesDroits(table, TRACE_DES_DROITS_PREVUE)
        && auPlanDesAdressesDesAccesRetires(table, ADRESSES_DES_ACCES_RETIRES_PREVUES)
        && auPlanDesOuverturesAttestees(table, OUVERTURES_ATTESTEES_PREVUES)
        && auPlanDesSituationsPubliees(table, SITUATIONS_PUBLIEES_EXPORTEES) && auPlanDesSaisies2035(table, SAISIES_2035_EN_BASE)
        && auPlanDesPrevisionsPubliees(table, PREVISIONS_PUBLIEES_PREVUES)
        && auPlanDeLaHausseDuChiffreDAffaires(table, HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE)
        && auPlanDesPaiementsAssuranceMaladie(table, PAIEMENTS_ASSURANCE_MALADIE_PREVUS)
        && auPlanDuFactureAssuranceMaladie(table, FACTURES_ASSURANCE_MALADIE_EN_BASE)
        && auPlanDeLAssociationAssuranceMaladie(table, ASSOCIATIONS_ASSURANCE_MALADIE_PREVUES)
        && auPlanDesFacturesImportees(table, FACTURES_IMPORTEES_PREVUES)
        && auPlanDeLaNumerotationContinue(table, NUMEROTATION_CONTINUE_PREVUE)
        && auPlanDeLaPieceDUneFactureReprise(table, PIECE_D_UNE_FACTURE_REPRISE_PREVUE)
        && auPlanDesParametresDesCotisations(table, PARAMETRES_DES_COTISATIONS_EXPORTES)
        && auPlanDesComptesBancaires(table, COMPTES_BANCAIRES_EN_BASE)
        && auPlanDesLettresDeMission(table, LETTRES_DE_MISSION_PREVUES)
        && auPlanDesOriginauxLiberes(table, ORIGINAUX_RETENUS_PREVUS)
        && auPlanDesHonorairesFactures(table, HONORAIRES_FACTURES_PREVUS)
        && auPlanDesHonorairesDeposes(table, DEPOT_DES_HONORAIRES_PREVU)
        && auPlanDuDepart(table, DEPART_DU_CLIENT_PREVU)
        && auPlanDesDocumentsEtDemandes(table, DOCUMENTS_ET_DEMANDES_PREVUS)
        && auPlanDesAchatsDuClient(table, ACHATS_DU_CLIENT_PREVUS)
        && auPlanDesNotesDeFrais(table, NOTES_DE_FRAIS_PREVUES)
        && auPlanDesSaisies2035E(table, SAISIES_2035E_PREVUES)
        && auPlanDuModeleDuCabinet(table, MODELE_DU_CABINET_PREVU)
        && auPlanDesCopiesDesFichiers(table, COPIE_DES_FICHIERS_PREVUE) && auPlanDeLInventaire(table, INVENTAIRE_PREVU)
        && auPlanDesStocks(table, STOCKS_PREVUS)
        // Depuis SORTIE2, celui des sorties du registre (sauvegardeSortiesDImmobilisations.test.ts).
        && auPlanDesSortiesDImmobilisations(table, SORTIE_D_IMMOBILISATION_PREVUE)
        // Depuis VEH2, celui des véhicules aux frais réels (sauvegardeVehiculesAuReel.test.ts) — oublié ici par VEH2, ce test était
        // rouge sur `vehicules_au_reel` ; depuis le 04/12/2026, celui des déductions du médecin (sauvegardeDeductionsDuMedecin.test.ts).
        && auPlanDesVehiculesAuReel(table, VEHICULES_AU_REEL_PREVUS)
        && auPlanDesDeductionsDuMedecin(table, DEDUCTIONS_DU_MEDECIN_PREVUES)
        // Depuis MEDS3 (07/12/2026), celui des catégories couvertes par les 2 % (sauvegardeCategoriesCouvertes.test.ts).
        && auPlanDesCategoriesCouvertes(table, CATEGORIES_COUVERTES_PREVUES)
        // Depuis SORTIE151-Q1 (20/12/2026), celui des recettes d'avant la reprise (sauvegardeRecettesDAvantLaReprise.test.ts).
        && auPlanDesRecettesDAvantLaReprise(table, RECETTES_D_AVANT_LA_REPRISE_PREVUES)
        // Depuis IMPORT-COMPTE-Q1 (25/12/2026), celui de la trace des imports retirés (sauvegardeRetraitsDImportsDeReleve.test.ts).
        && auPlanDuRetraitDUnImport(table, RETRAIT_D_UN_IMPORT_PREVU)
        // Depuis TVA4-Q1 (08/12/2026), celui des natures de recette (sauvegardeNaturesDeRecette.test.ts).
        && auPlanDesNaturesDeRecette(table, NATURES_ET_SEUILS_PROPRES_PREVUS)
        && auPlanDesExercices(table, EXERCICES_DECALES_PREVUS)
        && auPlanDeLAffectation(table, AFFECTATION_PREVUE)
        && auPlanDesOptionsDesCabinets(table, OPTIONS_DES_CABINETS_EN_BASE)
        && auPlanDesEcrituresLibres(table, ECRITURES_LIBRES_PREVUES)
        && auPlanDesReglagesDExport(table, REGLAGES_D_EXPORT_PREVUS)
        && auPlanDuJournalDesExports(table, JOURNAL_DES_EXPORTS_PREVU)
        && auPlanDesCodesDesClients(table, CODES_DES_CLIENTS_PREVUS)
        && auPlanDesRemplacementsAssuranceMaladie(table, REMPLACEMENT_DES_JOURNEES_PREVU)
        && auPlanDesConsommations(table, CONSOMMATION_TENUE_PAR_LA_FONCTION)
        // Depuis le 14/12/2026, ceux des deux compteurs du jour des préparées 51 et 53 (sauvegardeCompteursDuJour.test.ts).
        && auPlanDesEnvoisDuJour(table, ENVOIS_RESERVES_EN_BASE)
        && auPlanDesPagesDuJour(table, PAGES_LUES_A_LA_RECEPTION_EN_BASE)
        // Depuis le 20/12/2026, celui des parts professionnelles des biens de la préparée 65 (sauvegardePartsProfessionnellesDesBiens.test.ts).
        && auPlanDesPartsProfessionnelles(table, PART_PROFESSIONNELLE_DES_BIENS_PREVUE))
    }
    expect(RELATIONS).toEqual(RELATIONS_PREVUES
      .filter((r) => auPlanAujourdHui(r.enfant) && auGrapheDesExemplaires(r, EXEMPLAIRES_DES_FACTURES_EXPORTES)
        && auGrapheDeLaCaisse(r, CAISSE_EXPORTEE) && auGrapheDeLEnvoiDesDevis(r, ENVOI_DES_DEVIS_PREVU)
        && auGrapheDesAcomptes(r, ACOMPTES_PREVUS) && auGrapheDesComptesBancaires(r, COMPTES_BANCAIRES_EN_BASE, COMPTES_BANCAIRES_PREVUS) && auGrapheDuDossierDuCabinet(r, DOSSIER_DU_CABINET_PREVU)
        && auGrapheDeLInventaire(r, INVENTAIRE_PREVU)
        && auGrapheDesStocks(r, STOCKS_PREVUS)
        && auGrapheDeLAffectation(r, AFFECTATION_PREVUE)
        && auGrapheDesEcrituresLibres(r, ECRITURES_LIBRES_PREVUES)
        && auGrapheDeLaContrePassation(r, CONTRE_PASSATION_DES_ECRITURES_LIBRES_PREVUE)
        && auGrapheDesEcrituresDesSorties(r, ECRITURES_DES_SORTIES_PREVUES)
        // Depuis BANQUE-NEUF-Q1 (22/12/2026), la source du solde d'ouverture d'un compte ajouté (sauvegardeSoldeDOuverture.test.ts).
        && auGrapheDuSoldeDOuverture(r, SOLDE_D_OUVERTURE_PREVU)))
    expect(ORDRE_RESTAURATION).toEqual(ORDRE_RESTAURATION_PREVU.filter((t) => auPlanAujourdHui(t)))
    expect(Object.keys(CHEMINS_DOSSIER)).toEqual(Object.keys(CHEMINS_DOSSIER_PREVUS).filter((t) => auPlanAujourdHui(t)))
    expect(Object.keys(CLES_PRIMAIRES)).toEqual(Object.keys(CLES_PRIMAIRES_PREVUES).filter((t) => auPlanAujourdHui(t)))
  })

  it('drapeau baissé, le plan effectif ne nomme aucune table des devis — drapeau levé, toutes', () => {
    const nommees = new Set([
      ...RELATIONS.flatMap((r) => [r.enfant, r.parent]), ...ORDRE_RESTAURATION, ...Object.keys(CHEMINS_DOSSIER),
      ...Object.keys(CLES_PRIMAIRES),
    ])
    for (const table of TABLES_DES_DEVIS) expect(nommees.has(table), table).toBe(DEVIS_EXPORTES)
  })
})

describe('le plan prévu, tables des devis comprises', () => {
  it('les trois tables y entrent ensemble : l’ordre, les chemins, le graphe ; la série, sa clé', () => {
    for (const table of TABLES_DES_DEVIS) {
      expect(ORDRE_RESTAURATION_PREVU, table).toContain(table)
      expect(CHEMINS_DOSSIER_PREVUS[table], table).toEqual({ acces: 'direct' })
      expect(RELATIONS_PREVUES.some((r) => r.enfant === table), table).toBe(true)
    }
    expect(CLES_PRIMAIRES_PREVUES.devis_numerotation).toEqual(['dossier_id', 'annee'])
  })

  it('leurs relations, telles que la migration devis_du_client les déclare', () => {
    const desDevis = RELATIONS_PREVUES.filter((r) => TABLES_DES_DEVIS.includes(r.enfant))
      .map((r) => `${r.enfant}.${r.colonne} → ${r.parent} (${r.aLaSuppression})`)
    expect(desDevis.sort()).toEqual([
      'devis.dossier_id → dossiers (cascade)',
      'devis_factures.devis_id → devis (cascade)',
      'devis_factures.dossier_id → dossiers (cascade)',
      'devis_factures.facture_id → factures_emises (cascade)',
      'devis_numerotation.dossier_id → dossiers (cascade)',
    ])
  })

  it('l’ordre prévu respecte toutes les dépendances, et les chemins se suivent', () => {
    expect(violationsOrdre(ORDRE_RESTAURATION_PREVU, [...RELATIONS_PREVUES, ...LIENS_GARDES])).toEqual([])
    expect(tablesSansChemin(ORDRE_RESTAURATION_PREVU, CHEMINS_DOSSIER_PREVUS)).toEqual([])
    const plan = planExportDossier(ORDRE_RESTAURATION_PREVU, CHEMINS_DOSSIER_PREVUS).map((e) => e.table)
    for (const table of TABLES_DES_DEVIS) expect(plan, table).toContain(table)
  })

  it('juste avant le journal des e-mails, qui cite un devis envoyé (étape P6c1) : la série, les devis, puis leurs liens', () => {
    const debut = ORDRE_RESTAURATION_PREVU.indexOf('devis_numerotation')
    expect(ORDRE_RESTAURATION_PREVU.slice(debut, debut + 4)).toEqual(['devis_numerotation', 'devis', 'devis_factures', 'emails_envoyes'])
    // Les exercices validés en dernier — seules les tables du départ d'un client les suivent (INAL5 : la conservation en
    // cours garde les exercices validés, elle se restaure après eux), qu'aucune garde de la validation ne retient.
    expect(ORDRE_RESTAURATION_PREVU.filter((t) => !TABLES_DU_DEPART.includes(t)).at(-1)).toBe('exercices_valides')
    expect(ORDRE_RESTAURATION_PREVU.slice(ORDRE_RESTAURATION_PREVU.indexOf('exercices_valides') + 1)).toEqual([...TABLES_DU_DEPART])
    const rang = (t: string) => ORDRE_RESTAURATION_PREVU.indexOf(t)
    expect(rang('devis_factures')).toBeGreaterThan(rang('factures_emises'))
    expect(rang('devis')).toBeGreaterThan(rang('dossiers'))
  })

  it('un défaut planté se voit : le lien avant son devis', () => {
    const plante = ORDRE_RESTAURATION_PREVU.filter((t) => t !== 'devis_factures')
    plante.splice(plante.indexOf('devis'), 0, 'devis_factures')
    expect(violationsOrdre(plante, [...RELATIONS_PREVUES, ...LIENS_GARDES]).map((v) => `${v.enfant} → ${v.parent}`))
      .toContain('devis_factures → devis')
  })
})
