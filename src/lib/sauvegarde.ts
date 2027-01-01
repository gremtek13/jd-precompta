// Socle de la sauvegarde et de la restauration : l'ordre des tables, le graphe de leurs dépendances,
// et le contrôle qui dit si une restauration a VRAIMENT tout remis.
//
// Pourquoi ce fichier existe, et pourquoi il ne parle pas au réseau : la partie qui se trompe dans
// une restauration n'est pas l'accès à la base, c'est l'ORDRE et la COMPLÉTUDE. Les deux sont de la
// logique pure, donc testables sans rien simuler — et c'est la seule façon de répéter une
// restauration à chaque exécution de la suite de tests plutôt qu'une fois par an.
//
// Tout ce qui suit est LU du schéma réel (pg_constraint) le 18/09/2026, jamais supposé — et
// `sauvegardeRelations.test.ts` le compare au schéma exporté à chaque exécution : une clé étrangère
// ajoutée par une migration et oubliée ici fait échouer la suite, action à la suppression comprise.

import { ADRESSES_RECEPTION_EXPORTEES } from './adressesReception'
import { ARTICLES_EXPORTES } from './articles'
import { CAISSE_EXPORTEE } from './caisse'
import { CONTACTS_EXPORTES } from './contacts'
import { CODES_DES_CLIENTS_PREVUS, TABLES_DES_CODES_DES_CLIENTS } from './codesDesClients'
import { ACOMPTES_PREVUS, DEVIS_EXPORTES, ENVOI_DES_DEVIS_PREVU } from './devis'
import { EXEMPLAIRES_DES_FACTURES_EXPORTES, JUMELLE_INVERSEE_EXPORTEE } from './exemplairesDesFactures'
import { FACTURES_IMPORTEES_PREVUES } from './facturesImportees'
import { LETTRES_DE_MISSION_PREVUES } from './lettresDeMission'
import { HONORAIRES_FACTURES_PREVUS } from './honorairesAFacturer'
import { DEPOT_DES_HONORAIRES_PREVU } from './depotDesHonoraires'
import { DEPART_DU_CLIENT_PREVU } from './departDuClient'
import { DOCUMENTS_ET_DEMANDES_PREVUS, TABLES_DES_DOCUMENTS_ET_DEMANDES } from './documentsEtDemandes'
import { ACHATS_DU_CLIENT_PREVUS, TABLES_DES_ACHATS_DU_CLIENT } from './achatsClient'
import { NOTES_DE_FRAIS_PREVUES, TABLES_DES_NOTES_DE_FRAIS } from './notesDeFrais'
import { NUMEROTATION_CONTINUE_PREVUE } from './numerotationContinue'
import { PIECE_D_UNE_FACTURE_REPRISE_PREVUE, TABLES_DE_LA_PIECE_D_UNE_FACTURE_REPRISE } from './pieceDUneFactureReprise'
import { PARAMETRES_FACTURATION_EXPORTES } from './parametresFacturation'
import { TRACE_DES_DROITS_PREVUE } from './traceDesDroits'
import { ADRESSES_DES_ACCES_RETIRES_PREVUES, TABLES_DES_ADRESSES_DES_ACCES_RETIRES } from './adressesDesAccesRetires'
import { OUVERTURES_ATTESTEES_PREVUES, TABLES_DES_OUVERTURES_ATTESTEES } from './ouverturesAttestees'
import { SAISIES_2035_EN_BASE } from './saisies2035'
import { SAISIES_2035E_PREVUES, TABLES_DES_SAISIES_2035E } from './saisies2035E'
import { MODELE_DU_CABINET_PREVU, TABLES_DU_MODELE_DU_CABINET } from './modeleDuCabinet'
import { COPIE_DES_FICHIERS_PREVUE, TABLES_DES_COPIES_DES_FICHIERS } from './copieDesFichiers'
import { INVENTAIRE_PREVU, TABLES_DE_L_INVENTAIRE } from './inventaire'
import { STOCKS_PREVUS, TABLES_DES_STOCKS } from './stocks'
import { SORTIE_D_IMMOBILISATION_PREVUE, TABLES_DES_SORTIES_D_IMMOBILISATIONS } from './sortieDImmobilisationEnBase'
import { ECRITURES_DES_SORTIES_PREVUES } from './rolesDeLaSortie'
import { SOLDE_D_OUVERTURE_PREVU } from './soldeDOuvertureDrapeau'
import { TABLES_DES_VEHICULES_AU_REEL, VEHICULES_AU_REEL_PREVUS } from './vehiculesAuReelEnBase'
import { PART_PROFESSIONNELLE_DES_BIENS_PREVUE, TABLES_DES_PARTS_PROFESSIONNELLES } from './partProfessionnelleDesBiens'
import { DEDUCTIONS_DU_MEDECIN_PREVUES, TABLES_DES_DEDUCTIONS_DU_MEDECIN } from './deductionsDuMedecinEnBase'
import { CATEGORIES_COUVERTES_PREVUES, TABLES_DES_CATEGORIES_COUVERTES } from './categoriesCouvertesEnBase'
import { RECETTES_D_AVANT_LA_REPRISE_PREVUES, TABLES_DES_RECETTES_D_AVANT_LA_REPRISE } from './recettesDAvantLaReprise'
import { RETRAIT_D_UN_IMPORT_PREVU, TABLES_DU_RETRAIT_D_UN_IMPORT } from './retraitDUnImport'
import { NATURES_ET_SEUILS_PROPRES_PREVUS, TABLES_DES_NATURES_ET_SEUILS_PROPRES } from './franchiseParNature'
import { EXERCICES_DECALES_PREVUS, TABLES_DES_EXERCICES } from './exercices'
import { AFFECTATION_PREVUE, TABLES_DE_L_AFFECTATION } from './affectationDuResultat'
import { PARAMETRES_DES_COTISATIONS_EXPORTES } from './parametresDesCotisations'
import { COMPTES_BANCAIRES_EN_BASE, COMPTES_BANCAIRES_PREVUS, TABLES_DES_COMPTES_BANCAIRES } from './comptesBancaires'
import { DOSSIER_DU_CABINET_PREVU } from './dossierDuCabinet'
import { ORIGINAUX_RETENUS_PREVUS, TABLES_DES_ORIGINAUX_LIBERES } from './originauxRetenus'
import { SITUATIONS_PUBLIEES_EXPORTEES } from './situationsPubliees'
import { PREVISIONS_PUBLIEES_PREVUES } from './previsionsPubliees'
import { HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE } from './hausseDuChiffreDAffaires'
import { PAIEMENTS_ASSURANCE_MALADIE_PREVUS } from './paiementsAssuranceMaladie'
import { OPTIONS_DES_CABINETS_EN_BASE, TABLES_DES_OPTIONS_DES_CABINETS } from './modulesDuCabinet'
import { FACTURES_ASSURANCE_MALADIE_EN_BASE } from './importDuFactureAssuranceMaladie'
import { ASSOCIATIONS_ASSURANCE_MALADIE_PREVUES } from './rapprochementAssuranceMaladie'
import { CASE_DOSSIER_PREVUE, ligneDAvantLaCaseDossier } from './caseDossier'
import { ECRITURES_LIBRES_PREVUES, TABLES_DES_ECRITURES_LIBRES } from './ecritureLibre'
import { COLONNE_DE_LA_CONTRE_PASSATION, CONTRE_PASSATION_DES_ECRITURES_LIBRES_PREVUE } from './contrePassationDesEcrituresLibres'
import { REGLAGES_D_EXPORT_PREVUS, TABLES_DES_REGLAGES_D_EXPORT } from './reglagesDExport'
import { JOURNAL_DES_EXPORTS_PREVU, TABLES_DU_JOURNAL_DES_EXPORTS } from './journalDesExports'
import { REMPLACEMENT_DES_JOURNEES_PREVU, TABLES_DES_REMPLACEMENTS_ASSURANCE_MALADIE } from './remplacementDesJourneesAssuranceMaladie'
import { CONSOMMATION_TENUE_PAR_LA_FONCTION, TABLES_DES_CONSOMMATIONS } from './consommationDeLAssistant'
import { SAUVEGARDES_TELECHARGEES_PREVUES, TABLES_DES_SAUVEGARDES_TELECHARGEES } from './sauvegardesTelechargees'
import { ENVOIS_RESERVES_EN_BASE, TABLES_DES_ENVOIS_DU_JOUR } from './envoisReserves'
import { PAGES_LUES_A_LA_RECEPTION_EN_BASE, TABLES_DES_PAGES_DU_JOUR } from './pagesLuesALaReception'
import { accorderLeGroupe, formeDuGroupe } from './pluriel'

/** Une relation de clé étrangère, telle que Postgres la déclare. */
export interface Relation {
  /** La table qui porte la colonne. */
  enfant: string
  /** La table pointée. Elle doit exister AVANT l'enfant. */
  parent: string
  colonne: string
  /** Ce que fait Postgres quand la ligne parente disparaît. */
  aLaSuppression: 'cascade' | 'bloque' | 'met_a_null'
}

// LES DEVIS (espace client, étape P5 ; migrations devis_du_client et devis_du_client_suppression, présentées au cabinet,
// PAS ENCORE APPLIQUÉES). Leurs trois tables sont déclarées ci-dessous à leur place — relations, ordre, chemins, clé de la
// série — et RETIRÉES du plan tant que `DEVIS_EXPORTES` (src/lib/devis.ts) est baissé : la production ne les a pas, et
// lire une table absente ferait échouer toute sauvegarde. Le jour où l'export porte les migrations, lever le drapeau les
// met au plan, et les tests qui confrontent le plan au schéma exporté les jugent comme les autres. Les listes « prévues »
// sont le plan tel qu'il sera : restaurationEssai.test.ts et sauvegardeDevis.test.ts l'éprouvent avant le jour.
export const TABLES_DES_DEVIS: readonly string[] = ['devis', 'devis_factures', 'devis_numerotation']

/** Une table au plan de sauvegarde : toutes, sauf celles des devis tant que leurs migrations ne sont pas exportées. */
export function auPlan(table: string, devisExportes: boolean): boolean {
  return devisExportes || !TABLES_DES_DEVIS.includes(table)
}

// LES ARTICLES (espace client, étape A1 ; migration `articles`, présentée au cabinet et appliquée sur son accord) : le
// patron des devis, sous leur propre drapeau (`ARTICLES_EXPORTES`, src/lib/articles.ts), levé. Leur table est déclarée
// ci-dessous à sa place — sa relation, son rang, son chemin — et serait RETIRÉE du plan le drapeau rebaissé (avant tout
// retour arrière de la migration) ; sauvegardeArticles.test.ts éprouve le plan prévu et le plan du jour.
export const TABLES_DES_ARTICLES: readonly string[] = ['articles']

/** Une table au plan, côté articles : toutes, sauf la leur tant que sa migration n'est pas exportée. */
export function auPlanDesArticles(table: string, articlesExportes: boolean): boolean {
  return articlesExportes || !TABLES_DES_ARTICLES.includes(table)
}

// LES ADRESSES DE RÉCEPTION (espace client, étape A6a ; migration `adresses_reception`, présentée au cabinet et appliquée
// sur son accord) : le patron des articles, sous leur propre drapeau (`ADRESSES_RECEPTION_EXPORTEES`,
// src/lib/adressesReception.ts), levé. Leur table est déclarée ci-dessous à sa place — ses deux relations, son rang, son
// chemin, et sa vague (une version remplace la courante, `remplace_id`) — et serait RETIRÉE du plan le drapeau rebaissé
// (avant tout retour arrière de la migration) ; sauvegardeAdressesReception.test.ts éprouve le plan prévu et le plan du
// jour.
export const TABLES_DES_ADRESSES_RECEPTION: readonly string[] = ['adresses_reception']

/** Une table au plan, côté adresses de réception : toutes, sauf la leur tant que sa migration n'est pas exportée. */
export function auPlanDesAdressesReception(table: string, adressesExportees: boolean): boolean {
  return adressesExportees || !TABLES_DES_ADRESSES_RECEPTION.includes(table)
}

// LES CONTACTS (espace client, étape A4a ; migration `contacts`, présentée au cabinet et appliquée sur son accord) : le
// patron des adresses de réception, sous leur propre drapeau (`CONTACTS_EXPORTES`, src/lib/contacts.ts), levé. Leur
// table est déclarée ci-dessous à sa place — sa relation, son rang, son chemin ; aucune vague, un contact ne pointe aucun
// contact — et serait RETIRÉE du plan le drapeau rebaissé (avant tout retour arrière de la migration) ;
// sauvegardeContacts.test.ts éprouve le plan prévu et le plan du jour.
export const TABLES_DES_CONTACTS: readonly string[] = ['contacts']

/** Une table au plan, côté contacts : toutes, sauf la leur tant que sa migration n'est pas exportée. */
export function auPlanDesContacts(table: string, contactsExportes: boolean): boolean {
  return contactsExportes || !TABLES_DES_CONTACTS.includes(table)
}

// LES PARAMÈTRES DE FACTURATION (espace client, étape A5a ; migration `parametres_facturation`, présentée au cabinet et
// appliquée sur son accord) : le patron des adresses de réception, sous leur propre drapeau
// (`PARAMETRES_FACTURATION_EXPORTES`, src/lib/parametresFacturation.ts), levé. Leur table est déclarée ci-dessous à sa
// place — ses deux relations, son rang, son chemin, et sa vague (une version remplace la courante, `remplace_id`) — et
// serait RETIRÉE du plan le drapeau rebaissé (avant tout retour arrière de la migration) ;
// sauvegardeParametresFacturation.test.ts éprouve le plan prévu et le plan du jour.
export const TABLES_DES_PARAMETRES_FACTURATION: readonly string[] = ['parametres_facturation']

/** Une table au plan, côté paramètres de facturation : toutes, sauf la leur tant que sa migration n'est pas exportée. */
export function auPlanDesParametresFacturation(table: string, parametresExportes: boolean): boolean {
  return parametresExportes || !TABLES_DES_PARAMETRES_FACTURATION.includes(table)
}

// LE JOURNAL DES DÉSIGNATIONS (chantier EC-Q3, étape VF6b ; migration `jumelle_inversee`, appliquée le 24/10/2026) : qui a
// désigné, déclaré, ou retiré l'un ou l'autre, et quand (VF6-Q3). Le patron des devis, sous le drapeau de la migration
// (`JUMELLE_INVERSEE_EXPORTEE`, src/lib/exemplairesDesFactures.ts), levé depuis : avant, la production n'avait pas la
// table, et la lire aurait fait échouer toute sauvegarde. Sa table est déclarée ci-dessous à sa place — ses trois
// relations, son rang, son chemin ; aucune vague, une ligne n'en pointe aucune autre — et serait RETIRÉE du plan si le
// drapeau redescendait. La migration pose aussi une COLONNE sur une table au plan, `pieces.vente_hors_des_factures`, que la
// sauvegarde recopie avec sa ligne (`select('*')`) : une pièce déclarée se réinsère déclarée, par la porte que la garde
// ouvre au super-administrateur. sauvegardeDesignations.test.ts éprouve le plan prévu et le plan du jour.
export const TABLES_DU_JOURNAL_DES_DESIGNATIONS: readonly string[] = ['designations_des_pieces']

/** Une table au plan, côté journal des désignations : toutes, sauf la sienne tant que sa migration n'est pas exportée. */
export function auPlanDuJournalDesDesignations(table: string, jumelleExportee: boolean): boolean {
  return jumelleExportee || !TABLES_DU_JOURNAL_DES_DESIGNATIONS.includes(table)
}

// LA CAISSE D'UN DOSSIER (ligne 26.6, étape C2 ; migrations `caisse` et `caisse_retrait_et_versement`, en base depuis
// le 30/10/2026) : le patron des articles, des contacts et des exemplaires, sous son propre drapeau (`CAISSE_EXPORTEE`,
// src/lib/caisse.ts), levé le même jour ; baissé, le plan ne la nommait pas — la production n'avait pas la table, et la
// lire aurait fait échouer toute sauvegarde. Sa table est déclarée ci-dessous à sa place — ses quatre relations (le
// dossier en cascade, la catégorie, la pièce, l'opération remplacée), son rang (après les pièces et les catégories,
// juste avant le brouillon qui la cite), son chemin et sa vague (une opération en remplace une autre de son dossier,
// `remplace_id`) ; sa clé est la commune, `id`. La migration pose aussi une COLONNE sur une table au plan,
// `ecritures_brouillon.operation_caisse_id`, et sa clé en cascade, sur le patron de `RELATIONS_DES_EXEMPLAIRES` : la
// relation quitte le graphe du jour le drapeau baissé. La sauvegarde recopie des lignes entières (`select('*')`) : une
// écriture de la caisse se réinsère avec son opération, par la porte que la garde ouvre au super-administrateur dans un
// dossier sans exercice validé ; les opérations aussi, retirées et remplacées comprises, chacune avec son instant de
// création — antérieur à la transaction de la restauration, il ouvre la porte des déclencheurs de la caisse jamais
// négative, qui ne rejugent pas un état déjà jugé. sauvegardeCaisse.test.ts éprouve le plan prévu et le plan du jour,
// sous chaque état du drapeau.
export const TABLES_DE_LA_CAISSE: readonly string[] = ['operations_caisse']

/** Une table au plan, côté caisse : toutes, sauf la sienne tant que sa migration n'est pas exportée. */
export function auPlanDeLaCaisse(table: string, caisseExportee: boolean): boolean {
  return caisseExportee || !TABLES_DE_LA_CAISSE.includes(table)
}

// LA TRACE DES DROITS D'UN ACCÈS (espace client, étape P1-trace ; migration `trace_des_droits`, en production depuis le
// 07/11/2026 : supabase/schema/20261107163158_trace_des_droits.sql) : qui a coché ou décoché quelle case d'un accès, et quand.
// Le patron du journal des désignations, sous le drapeau de la migration (`TRACE_DES_DROITS_PREVUE`,
// src/lib/traceDesDroits.ts), levé avec elle ; baissé (son retour), la production n'aurait pas la table, et la lire ferait
// échouer toute sauvegarde — l'état que sauvegardeTraceDesDroits.test.ts joue encore. Sa table est déclarée ci-dessous à sa place — sa relation (le dossier en cascade ; ni l'accès ni
// les comptes n'ont de clé : la trace survit au retrait de l'accès), son rang (juste après les accès), son chemin ; aucune
// vague, une ligne n'en pointe aucune autre ; sa clé est la commune, `id`. La restauration la réinsère par la porte que sa
// garde et sa policy ouvrent au super-administrateur, APRÈS les accès, dont la réinsertion par le super-administrateur ne
// trace rien : la trace restaurée est celle de la sauvegarde, jamais une case « cochée » à l'instant de la restauration.
// sauvegardeTraceDesDroits.test.ts éprouve le plan prévu et le plan du jour, sous chaque état du drapeau.
export const TABLES_DE_LA_TRACE_DES_DROITS: readonly string[] = ['trace_des_droits']

/** Une table au plan, côté trace des droits : toutes, sauf la sienne tant que sa migration n'est pas exportée. */
export function auPlanDeLaTraceDesDroits(table: string, tracePrevue: boolean): boolean {
  return tracePrevue || !TABLES_DE_LA_TRACE_DES_DROITS.includes(table)
}

// L'ADRESSE D'UN ACCÈS RETIRÉ (P1T-E2 ; migration `adresse_des_acces_retires`, en production depuis le 11/11/2026) : l'adresse
// qu'un accès que la trace nomme portait à son départ. Sous le drapeau de la migration (`ADRESSES_DES_ACCES_RETIRES_PREVUES`,
// src/lib/adressesDesAccesRetires.ts), levé ; baissé, la lire avant sa migration aurait fait échouer toute sauvegarde. Le patron de la
// trace : sa relation (le dossier en cascade ; l'accès sans clé), son rang (juste après la trace), son chemin ; aucune vague ;
// sa clé est la commune, `id`. La restauration la réinsère par la porte que sa garde et sa policy ouvrent au
// super-administrateur ; la réinsertion des accès n'en écrit aucune (seul un DÉPART en écrit une), l'adresse restaurée est
// celle de la sauvegarde. sauvegardeAdressesDesAccesRetires.test.ts éprouve le plan prévu et le plan du jour, sous chaque
// état du drapeau.
/** Une table au plan, côté adresses des accès retirés : toutes, sauf la sienne tant que sa migration n'est pas exportée. */
export function auPlanDesAdressesDesAccesRetires(table: string, prevues: boolean): boolean {
  return prevues || !TABLES_DES_ADRESSES_DES_ACCES_RETIRES.includes(table)
}

// QUI A OUVERT UN ACCÈS CLIENT (P1TQ2-Q1 ; migration `auteur_des_ouvertures_d_acces`, en production depuis le 16/11/2026,
// supabase/schema/20261116174937_auteur_des_ouvertures_d_acces.sql) : le compte du cabinet qui a attesté l'arrivée d'un
// accès écrite sans session. Sous le drapeau de la migration (`OUVERTURES_ATTESTEES_PREVUES`, src/lib/ouverturesAttestees.ts),
// levé depuis l'application : baissé, la table n'existerait pas, et la lire ferait échouer toute sauvegarde. Le patron de l'adresse d'un accès
// retiré : sa relation (le dossier en cascade ; ni l'accès, ni la ligne de la trace, ni le compte n'ont de clé), son rang
// (juste après l'adresse des accès retirés, donc après la trace qu'elle nomme), son chemin ; aucune vague ; sa clé est la
// commune, `id`. La restauration la réinsère par la porte que sa garde et sa policy ouvrent au super-administrateur ; la
// réinsertion des accès n'en écrit aucune (seule l'attestation d'une arrivée sans session en écrit une), l'auteur restauré
// est celui de la sauvegarde. sauvegardeOuverturesAttestees.test.ts éprouve le plan prévu et le plan du jour, sous chaque
// état du drapeau.
/** Une table au plan, côté auteurs des ouvertures : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesOuverturesAttestees(table: string, prevues: boolean): boolean {
  return prevues || !TABLES_DES_OUVERTURES_ATTESTEES.includes(table)
}

// LES SITUATIONS PUBLIÉES (espace client, étape C4a ; migration `situations_publiees`, en production depuis le 07/11/2026 :
// supabase/schema/20261107164102_situations_publiees.sql) : ce que le cabinet a publié au client « Comptes », publications et
// retraits. Sous le drapeau de la migration (`SITUATIONS_PUBLIEES_EXPORTEES`, src/lib/situationsPubliees.ts), levé avec
// elle ; baissé (son retour), la production n'aurait pas la table, et la lire ferait échouer toute sauvegarde — l'état que
// sauvegardeSituationsPubliees.test.ts joue encore. Sa relation au dossier (cascade) et à elle-même (`remplace_id`, une chaîne : par vagues), son
// rang (après les accès), son chemin ; sa clé est la commune, `id`. La restauration la réinsère par la porte que sa garde et
// sa policy ouvrent au super-administrateur, l'historique tel qu'il a été publié. sauvegardeSituationsPubliees.test.ts
// éprouve le plan prévu et le plan du jour, sous chaque état du drapeau.
export const TABLES_DES_SITUATIONS_PUBLIEES: readonly string[] = ['situations_publiees']

/** Une table au plan, côté situations publiées : toutes, sauf la sienne tant que sa migration n'est pas exportée. */
export function auPlanDesSituationsPubliees(table: string, exportees: boolean): boolean {
  return exportees || !TABLES_DES_SITUATIONS_PUBLIEES.includes(table)
}

// LA PRÉVISION DE TRÉSORERIE PUBLIÉE (espace client, C8-Q2 ; migration `previsions_publiees`, PRÉPARÉE le 15/11/2026,
// supabase/schema/20261118154124_previsions_publiees.sql) : ce que le cabinet a publié de son plan de trésorerie au
// client « Banque », publications et retraits. Sous le drapeau de la migration (`PREVISIONS_PUBLIEES_PREVUES`,
// src/lib/previsionsPubliees.ts), baissé : la production n'a pas la table, et la lire ferait échouer toute sauvegarde. Sa
// relation au dossier (cascade) et à elle-même (`remplace_id`, une chaîne : par vagues), son rang (après le prévisionnel
// bancaire, une place qu'aucun voisin ne fixe), son chemin ; sa clé est la commune, `id`. La restauration la réinsère par la
// porte que sa garde et sa policy ouvrent au super-administrateur, l'historique tel qu'il a été publié.
// sauvegardePrevisionsPubliees.test.ts éprouve le plan prévu et le plan du jour, sous chaque état du drapeau.
export const TABLES_DES_PREVISIONS_PUBLIEES: readonly string[] = ['previsions_publiees']

/** Une table au plan, côté prévisions publiées : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesPrevisionsPubliees(table: string, prevues: boolean): boolean {
  return prevues || !TABLES_DES_PREVISIONS_PUBLIEES.includes(table)
}

// L'ALERTE DE HAUSSE DU CHIFFRE D'AFFAIRES (la demande du cabinet du 15/11/2026, au MVP ; migration
// `hausse_du_chiffre_d_affaires`, PRÉPARÉE le 15/11/2026, supabase/preparees/20261115140000_hausse_du_chiffre_d_affaires.sql) :
// le seuil de chaque dossier et ses marques « vue avec le client ». Sous le drapeau de la migration
// (`HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE`, src/lib/hausseDuChiffreDAffaires.ts), baissé : la production n'a pas les tables, et
// les lire ferait échouer toute sauvegarde. Leur relation au dossier (cascade), leur rang (après `references_postes_annuels`,
// une place qu'aucun voisin ne fixe), leur chemin ; aucune vague ; leur clé est la commune, `id`. La restauration les réinsère par la
// porte que leurs gardes et leurs policies ouvrent au super-administrateur : l'auteur et l'instant tels qu'ils ont été
// écrits. sauvegardeHausseDuChiffreDAffaires.test.ts éprouve le plan prévu et le plan du jour, sous chaque état du drapeau.
export const TABLES_DE_LA_HAUSSE_DU_CHIFFRE_D_AFFAIRES: readonly string[] = ['seuils_du_chiffre_d_affaires', 'hausses_vues_avec_le_client']

/** Une table au plan, côté alerte de hausse : toutes, sauf les siennes tant que sa migration n'est pas en base. */
export function auPlanDeLaHausseDuChiffreDAffaires(table: string, prevue: boolean): boolean {
  return prevue || !TABLES_DE_LA_HAUSSE_DU_CHIFFRE_D_AFFAIRES.includes(table)
}

// LES PAIEMENTS DE L'ASSURANCE MALADIE (conception 53, NOE3 ; migration `paiements_assurance_maladie`, préparée le
// 16/11/2026, en production depuis le 20/11/2026, supabase/schema/20261120110000_paiements_assurance_maladie.sql) : les
// imports d'un dossier et les paiements agrégés qu'ils ont apportés, sans aucune donnée de patient. Sous le drapeau de la
// migration (`PAIEMENTS_ASSURANCE_MALADIE_PREVUS`, src/lib/paiementsAssuranceMaladie.ts), levé depuis : baissé, avant elle,
// les lire aurait fait échouer toute sauvegarde. Leurs relations (au dossier, en cascade ; le paiement à son import, en cascade,
// sa garde le tenant dans le dossier de son import), leur rang (juste après `controles_releves_bancaires`, une place qu'aucun
// voisin ne fixe, l'import avant ses paiements), leurs chemins ; aucune vague ; leur clé est la commune, `id`. La
// restauration les réinsère par la porte que leur garde et leurs policies ouvrent au super-administrateur.
// sauvegardePaiementsAssuranceMaladie.test.ts éprouve le plan prévu et le plan du jour, sous chaque état du drapeau.
export const TABLES_DES_PAIEMENTS_ASSURANCE_MALADIE: readonly string[] = ['imports_assurance_maladie', 'paiements_assurance_maladie']

/** Une table au plan, côté paiements de l'assurance maladie : toutes, sauf les leurs tant que leur migration n'est pas en
 *  base. */
export function auPlanDesPaiementsAssuranceMaladie(table: string, prevus: boolean): boolean {
  return prevus || !TABLES_DES_PAIEMENTS_ASSURANCE_MALADIE.includes(table)
}

// L'ASSOCIATION DES PAIEMENTS DE L'ASSURANCE MALADIE AUX MOUVEMENTS DU RELEVÉ (conception 53, NOE5 ; migration
// `association_paiements_assurance_maladie`, préparée le 17/11/2026, en production depuis le 20/11/2026 après NOE3,
// supabase/schema/20261120110100_association_paiements_assurance_maladie.sql ; au plan depuis NOE8, le 19/11/2026) : un
// paiement associé au crédit qui le verse, sans aucune colonne de texte. Sous le drapeau de la migration
// (`ASSOCIATIONS_ASSURANCE_MALADIE_PREVUES`, src/lib/rapprochementAssuranceMaladie.ts), levé depuis : baissé, avant elle, la
// lire aurait fait échouer toute sauvegarde. Ses trois relations (au dossier et au mouvement, en cascade ; au
// paiement, SANS action : elle retient le retrait de son import), son rang (juste après `lignes_bancaires` : après ses deux
// parents, le paiement étant déjà réinséré juste après `controles_releves_bancaires`), son chemin ; aucune vague ; sa clé est
// la commune, `id`. La restauration la réinsère par la porte que sa garde et sa policy d'insertion ouvrent au
// super-administrateur (`is_super_admin()`), la garde tenant le paiement et le mouvement dans le dossier de l'association —
// tous deux réinsérés avant elle ; `associe_par` et `associe_le` repartent tels qu'ils étaient lus.
// sauvegardeAssociationsAssuranceMaladie.test.ts éprouve le plan prévu et le plan du jour, sous chaque état du drapeau.
export const TABLES_DE_L_ASSOCIATION_ASSURANCE_MALADIE: readonly string[] = ['paiements_assurance_maladie_mouvements']

/** Une table au plan, côté association des paiements de l'assurance maladie : toutes, sauf la sienne tant que sa migration
 *  n'est pas en base. */
export function auPlanDeLAssociationAssuranceMaladie(table: string, prevues: boolean): boolean {
  return prevues || !TABLES_DE_L_ASSOCIATION_ASSURANCE_MALADIE.includes(table)
}

// LA TRACE DES PAIEMENTS DE L'ASSURANCE MALADIE REMPLACÉS (conception 53, § 14.2, NOE4R-Q2 ; migration
// `remplacement_des_journees_assurance_maladie`, préparée le 27/11/2026, en production depuis le 29/11/2026, 266, collée) :
// un paiement qu'un nouvel export a remplacé, ses chiffres d'avant et d'après, sans aucune colonne de texte. Sous le drapeau de la
// migration (`REMPLACEMENT_DES_JOURNEES_PREVU`, src/lib/remplacementDesJourneesAssuranceMaladie.ts), levé le 29/11/2026 : la lire
// avant elle aurait fait échouer toute sauvegarde. Sa relation au dossier (cascade) — les deux imports qu'elle nomme le sont SANS clé étrangère :
// la trace survit à leur retrait, et la restauration la réinsère même quand l'un d'eux n'est plus là —, son rang (juste après
// `paiements_assurance_maladie`, une place qu'aucun voisin ne fixe), son chemin, direct ; aucune vague ; sa clé est la commune,
// `id`. La restauration la réinsère par la porte que sa garde et sa policy d'insertion ouvrent au super-administrateur, ses
// auteurs et ses instants tels qu'ils ont été lus. sauvegardeRemplacementsAssuranceMaladie.test.ts éprouve le plan prévu et le
// plan du jour, sous chaque état du drapeau.

/** Une table au plan, côté trace des remplacements : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesRemplacementsAssuranceMaladie(table: string, prevus: boolean): boolean {
  return prevus || !TABLES_DES_REMPLACEMENTS_ASSURANCE_MALADIE.includes(table)
}

// LE JOURNAL DE CONSOMMATION DE L'ASSISTANT (ASSIST-Q1 (A) ; migration `consommations_de_l_assistant`, préparée le 27/11/2026,
// PAS APPLIQUÉE) : une ligne par appel au modèle, que la fonction `agent-comptable` écrit seule. Une table du CABINET, HORS de
// l'export d'un dossier (`acces: 'cabinet'`, que la restauration saute) : la consommation est celle du cabinet qui a payé
// l'appel — restaurer un dossier, dans son cabinet ou dans un autre, ne rend à personne une consommation passée, et la
// sauvegarde d'un dossier ne porte pas qui a interrogé l'assistant ; aucune policy ne l'ouvre d'ailleurs à une session, pas même
// au super-administrateur (la sauvegarde la lirait vide). La sauvegarde quotidienne de la base la couvre ; une reprise depuis
// l'export la rend vide, et le mois en cours ne compte que ce qui suit (PLAN_DE_REPRISE.md). Sous le drapeau de la migration
// (`CONSOMMATION_TENUE_PAR_LA_FONCTION`, src/lib/consommationDeLAssistant.ts), baissé : la production n'a pas la table. Ses
// relations (le cabinet, en cascade ; le dossier, mis à nul — une ligne n'affirme rien du dossier qu'elle a nommé, son cabinet
// la compte), son rang (après `connexions_plateformes`, ses deux parents écrits avant), sa clé commune, aucune vague.
// sauvegardeConsommationsDeLAssistant.test.ts éprouve le plan prévu et le plan du jour.

/** Une table au plan, côté journal de consommation : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesConsommations(table: string, tenue: boolean): boolean {
  return tenue || !(TABLES_DES_CONSOMMATIONS as readonly string[]).includes(table)
}

// LES SAUVEGARDES TÉLÉCHARGÉES (SAUVQ1-Q1 (A) ; migration `sauvegardes_telechargees`, en production depuis le 29/11/2026, 269,
// supabase/schema/20261129140356_…) : une ligne par sauvegarde d'un dossier remise au navigateur. HORS de l'export d'un dossier
// (`acces: 'cabinet'`, que la restauration saute), comme l'en-tête de la migration le dit : une sauvegarde ne porte pas sa
// propre trace, et un dossier restauré repart sans elle — la confirmation d'une suppression dit alors qu'aucune n'est gardée,
// ce qui pousse à en refaire une. Sous le drapeau de la migration (`SAUVEGARDES_TELECHARGEES_PREVUES`,
// src/lib/sauvegardesTelechargees.ts), levé ; baissé (son retour), le plan ne nomme plus la table. Sa relation (le dossier, en
// cascade ; l'auteur sans clé étrangère), son rang (juste après le journal de consommation, son parent écrit avant), sa clé
// commune, aucune vague. sauvegardeSauvegardesTelechargees.test.ts éprouve le plan prévu et le plan du jour.

/** Une table au plan, côté sauvegardes téléchargées : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesSauvegardesTelechargees(table: string, prevues: boolean): boolean {
  return prevues || !(TABLES_DES_SAUVEGARDES_TELECHARGEES as readonly string[]).includes(table)
}

// LES DEUX COMPTEURS DU JOUR DES FONCTIONS (MAIL-PLAFOND-Q1, `envois_reserves_et_issue_inconnue`, en production, 321 ;
// EXTRACT-PAGES-Q1, `pages_lues_a_la_reception`, en production, 322 ; supabase/schema/) : les e-mails de send-email et les pages
// qu'extract-piece lit pour la réception, par dossier et par jour de Paris, écrits sous la clé du service seule, sans policy ni
// droit d'API — comme les deux journaux d'extract-piece et de receive-email (282), HORS de l'export d'un dossier
// (`acces: 'cabinet'`, que la restauration saute) : un dossier restauré repart sans compteur, ce qui ne rend à personne plus que le
// plafond d'un jour. Chacun sous le drapeau de sa migration (`ENVOIS_RESERVES_EN_BASE`, src/lib/envoisReserves.ts ;
// `PAGES_LUES_A_LA_RECEPTION_EN_BASE`, src/lib/pagesLuesALaReception.ts), LEVÉ avec leur rangement dans l'export (14/12/2026) ;
// baissé — l'état de leur retour —, le plan ne les nomme pas, car les lire sans les tables ferait échouer toute sauvegarde. Leur
// relation (le dossier, en cascade), leur rang (juste après les deux journaux de 282), leur clé (le dossier et le jour), aucune vague.
// restauration.sql les met au plan de l'essai quand elles sont en base ; sauvegardeCompteursDuJour.test.ts éprouve le plan prévu et
// le plan du jour.

/** Une table au plan, côté envois du jour : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesEnvoisDuJour(table: string, enBase: boolean): boolean {
  return enBase || !(TABLES_DES_ENVOIS_DU_JOUR as readonly string[]).includes(table)
}

/** Une table au plan, côté pages lues à la réception : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesPagesDuJour(table: string, enBase: boolean): boolean {
  return enBase || !(TABLES_DES_PAGES_DU_JOUR as readonly string[]).includes(table)
}

// LE FACTURÉ À L'ASSURANCE MALADIE (conception 59, BOR3 ; migration `factures_assurance_maladie`, préparée le 19/11/2026, en
// production depuis le 20/11/2026, supabase/schema/20261120110200_factures_assurance_maladie.sql) : la clé des lots d'un
// dossier, ses imports de bordereaux, les totaux qu'ils ont apportés et le registre des empreintes de leurs lots, sans aucune
// donnée de patient. Sous le drapeau de la BASE (`FACTURES_ASSURANCE_MALADIE_EN_BASE`,
// src/lib/importDuFactureAssuranceMaladie.ts), levé depuis, à part de celui de l'écran (BOR4) : baissé, avant elle, les lire
// aurait fait échouer toute sauvegarde. Leurs relations (au dossier, en cascade ; le total et l'empreinte à leur import, en cascade, leur garde les tenant dans le dossier de leur import), leur rang (juste
// après `cotisations_declarees`, une place qu'aucun voisin ne fixe : la clé, puis l'import, ses totaux et ses empreintes),
// leurs chemins ; aucune vague ; leur clé est la commune, `id`. LA CLÉ ET LE REGISTRE N'ONT AUCUNE POLICY : leur lecture rend
// zéro ligne, et la sauvegarde ne les porte donc jamais (la clé ne quitte pas la base, BOR3-Q1) ; la restauration ne réinsère
// que les imports et leurs totaux, par la porte que leur garde et leurs policies ouvrent au super-administrateur, et la
// fonction d'import retient alors tout lot créé dans la période d'un import restauré, tant qu'il n'est pas retiré
// (restaurationInterrompue.ts le dit à l'écran de la restauration). sauvegardeFacturesAssuranceMaladie.test.ts éprouve le
// plan prévu et le plan du jour, sous chaque état du drapeau.
export const TABLES_DU_FACTURE_ASSURANCE_MALADIE: readonly string[] = ['cles_des_lots_teletransmission',
  'imports_factures_assurance_maladie', 'factures_assurance_maladie', 'lots_teletransmission_importes']

/** Une table au plan, côté facturé à l'assurance maladie : toutes, sauf les siennes tant que sa migration n'est pas en base. */
export function auPlanDuFactureAssuranceMaladie(table: string, prevues: boolean): boolean {
  return prevues || !TABLES_DU_FACTURE_ASSURANCE_MALADIE.includes(table)
}

// LES SAISIES DE LA 2035 PAR LE CABINET (étapes 2035S3 à S5 ; migration `saisies_2035`, en production depuis le 07/11/2026,
// 2035S3-Q3) : CC, CL et ses « dont », DE, le reste de DB, une ligne par dossier, exercice et case. Sous la constante de la
// table (`SAISIES_2035_EN_BASE`, src/lib/saisies2035.ts), levée : la table est en base, elle est au plan — PAS sous
// l'interrupteur de l'écran (`SAISIES_2035_EXPORTEES`), resté baissé jusqu'à la 2035 déposée : une saisie écrite en base
// sans que la sauvegarde la lise se perdrait à la restauration. Rebaissée (le retour de la migration), la lire ferait
// échouer toute sauvegarde. Sa relation au dossier (cascade), son rang (juste avant les exercices validés : leur gel
// refuserait une saisie réinsérée après eux), son chemin ; aucune vague ; sa clé est la commune, `id`. La restauration la
// réinsère comme toute ligne d'un dossier qui ne porte encore aucun exercice validé. sauvegardeSaisies2035.test.ts éprouve
// le plan prévu et le plan du jour, sous chaque état de la constante.
export const TABLES_DES_SAISIES_2035: readonly string[] = ['saisies_2035']

/** Une table au plan, côté saisies de la 2035 : toutes, sauf la sienne tant que sa table n'est pas en base. */
export function auPlanDesSaisies2035(table: string, enBase: boolean): boolean {
  return enBase || !TABLES_DES_SAISIES_2035.includes(table)
}

// LES FACTURES REPRISES (ligne 51.5, étape A8a ; migration `factures_importees`, en production depuis le 10/11/2026) : le lot
// d'un import et une ligne par facture reprise de l'ancien logiciel. Sous le drapeau de la migration
// (`FACTURES_IMPORTEES_PREVUES`, src/lib/facturesImportees.ts), levé le 10/11/2026 : baissé, il les tenait hors du plan tant
// que la production n'avait pas les tables, dont la lecture aurait fait échouer toute sauvegarde. Leurs
// relations (le dossier en cascade ; la facture en cascade ; le lot et la facture d'origine d'un avoir repris SANS ACTION : un
// import ne part qu'en entier, par `retirer_import`, ou avec son dossier), leur rang (juste après les factures, le lot avant
// ses factures), leurs chemins ; aucune vague, une ligne n'en pointe aucune de sa table ; la clé de `factures_importees` est
// sa facture. La restauration les réinsère par la porte que leurs gardes et leurs policies ouvrent au super-administrateur,
// dans un dossier sans numérotation (`restauration_des_factures`), comme les factures. Les fichiers d'un import (le seau
// `ventes`, A8d) vont au pack, jamais à la sauvegarde. sauvegardeFacturesImportees.test.ts éprouve le plan prévu et le plan
// du jour, sous chaque état du drapeau.
export const TABLES_DES_FACTURES_IMPORTEES: readonly string[] = ['imports_factures', 'factures_importees']

/** Une table au plan, côté factures reprises : toutes, sauf les leurs tant que leur migration n'est pas exportée. */
export function auPlanDesFacturesImportees(table: string, prevues: boolean): boolean {
  return prevues || !TABLES_DES_FACTURES_IMPORTEES.includes(table)
}

// LA NUMÉROTATION QUI CONTINUE (ligne 51.5, étape A9a ; migration `numerotation_continue`, en production depuis le 10/11/2026,
// par-dessus A8a) : le modèle de numéro d'un dossier (`modeles_numerotation`) et les paroles du cabinet sur la suite reprise d'une série
// — la fin confirmée, les trous levés (`continuite_des_series`). Sous le drapeau de la migration (`NUMEROTATION_CONTINUE_PREVUE`,
// src/lib/numerotationContinue.ts), levé le 10/11/2026 (baissé, il les tenait hors du plan avant la migration). Leur relation au dossier (cascade), leur rang (juste après les factures reprises), leurs chemins ; aucune vague ; leur clé
// est la commune, `id`. La restauration les réinsère par la porte que leurs gardes et leurs policies ouvrent au
// super-administrateur, dans un dossier sans numérotation (`restauration_des_factures`), comme les factures ; le compteur
// (`facture_numerotation`, sans policy) ne se sauvegarde pas, la numérotation reprend du plus haut numéro de chaque série.
// sauvegardeNumerotationContinue.test.ts éprouve le plan prévu et le plan du jour, sous chaque état du drapeau.
export const TABLES_DE_LA_NUMEROTATION_CONTINUE: readonly string[] = ['modeles_numerotation', 'continuite_des_series']

/** Une table au plan, côté numérotation qui continue : toutes, sauf les siennes tant que leur migration n'est pas exportée. */
export function auPlanDeLaNumerotationContinue(table: string, prevue: boolean): boolean {
  return prevue || !TABLES_DE_LA_NUMEROTATION_CONTINUE.includes(table)
}

// LA PIÈCE D'UNE FACTURE REPRISE (ligne 51.5, A8-Q5 ; migration `piece_d_une_facture_reprise`, en production depuis le
// 10/11/2026, par-dessus A8a, A9a et A8b) : le lien d'une facture reprise à la pièce de vente qui en est l'original
// (`pieces_des_factures_reprises`). Sous le drapeau de la migration (`PIECE_D_UNE_FACTURE_REPRISE_PREVUE`,
// src/lib/pieceDUneFactureReprise.ts), levé le 10/11/2026 (baissé, il la tenait hors du plan avant la migration). Ses
// relations (le dossier, la facture reprise et la pièce, en cascade : un lien part avec chacun d'eux), son rang (après
// les pièces, les mouvements, les parts, la caisse et les écritures, que sa garde des règlements ne juge donc pas contre un
// lien à la restauration ; juste après `ecritures_brouillon`), son chemin ; aucune vague ; sa clé est
// la commune, `id`. La restauration la réinsère par la porte que sa garde et sa policy ouvrent au super-administrateur, dans
// un dossier sans numérotation (`restauration_des_factures`). sauvegardePieceDUneFactureReprise.test.ts éprouve le plan.
/** Une table au plan, côté pièce d'une facture reprise : toutes, sauf la sienne tant que sa migration n'est pas exportée. */
export function auPlanDeLaPieceDUneFactureReprise(table: string, prevue: boolean): boolean {
  return prevue || !TABLES_DE_LA_PIECE_D_UNE_FACTURE_REPRISE.includes(table)
}

// LES PARAMÈTRES DES COTISATIONS (ligne 27, TNS-Q1 et TNS-Q4 ; migration `parametres_des_cotisations`, en production
// depuis le 07/11/2026) : le début d'activité d'un dossier (`debuts_d_activite`, une ligne au plus) et l'ACRE et le taux dentiste
// d'un exercice (`parametres_des_cotisations`). Sous le drapeau de la migration (`PARAMETRES_DES_COTISATIONS_EXPORTES`,
// src/lib/parametresDesCotisations.ts), levé le 07/11/2026 ; baissé, la production n'aurait pas les tables, et les lire
// ferait échouer toute sauvegarde. Le même drapeau que l'écran : une saisie que Clôture écrirait sans que la sauvegarde la lise se perdrait à la
// restauration. Leurs relations au dossier (cascade), leurs rangs (avant les exercices validés, que le gel des paramètres
// d'un exercice exige, et avant les saisies de la 2035, qui les suivent), leurs chemins ; aucune vague ; leur clé
// est la commune, `id`. sauvegardeParametresDesCotisations.test.ts éprouve le plan prévu et le plan du jour, sous chaque
// état du drapeau.
export const TABLES_DES_PARAMETRES_DES_COTISATIONS: readonly string[] = ['debuts_d_activite', 'parametres_des_cotisations']

/** Une table au plan, côté paramètres des cotisations : toutes, sauf les siennes tant que leur migration n'est pas exportée. */
export function auPlanDesParametresDesCotisations(table: string, exportees: boolean): boolean {
  return exportees || !TABLES_DES_PARAMETRES_DES_COTISATIONS.includes(table)
}

// LES COMPTES BANCAIRES D'UN DOSSIER (ligne 26.6, lot MCB1 ; migration `comptes_bancaires`, en production depuis le
// 12/11/2026) : les comptes bancaires professionnels d'un dossier (`comptes_bancaires`), et le compte de chaque mouvement et
// de chaque relevé (`compte_bancaire_id`, NOT NULL, une clé vers le compte, que sa garde tient dans le dossier, sans action à
// la suppression : un compte qui porte un mouvement ou un relevé ne se retire pas, il part avec son dossier). Sous le drapeau
// de la BASE (`COMPTES_BANCAIRES_EN_BASE`, src/lib/comptesBancaires.ts), levé depuis le 12/11/2026, et non sous celui des
// écrans (`COMPTES_BANCAIRES_PREVUS`, levé avec l'ouverture éclatée le 27/11/2026) : un mouvement sauvegardé porte son compte, et une
// sauvegarde sans la table ne se restaurerait plus. Baissé — l'état d'avant —, la table et ses deux relations vers les
// mouvements et les contrôles quittent le plan et le graphe du jour (`auGrapheDesComptesBancaires`) ; la relation de
// l'ouverture éclatée suit le drapeau des écrans, sa colonne n'entrant en base qu'avec sa migration (258). Son rang : après le plan du dossier, que
// sa garde lit, et avant les contrôles et les mouvements, qui la citent. Sa clé est la commune, `id` ; aucune vague. La restauration la réinsère par la policy du
// cabinet, que le super-administrateur passe ; ses comptes d'un dossier partent dans un seul lot (une même forme), et la
// contrainte différée du principal se juge à la fin de ce lot. Une sauvegarde d'avant la migration (formats 1 et 2) ne la
// porte pas : chaque mouvement réinséré sans compte reçoit le principal, que la base crée au premier. Le dossier qui part
// avec ses comptes ne retient rien. sauvegardeComptesBancaires.test.ts éprouve le plan prévu et le plan du jour, sous
// chaque état du drapeau.
/** Une table au plan, côté comptes bancaires : toutes, sauf la leur tant que leur migration n'est pas exportée. */
export function auPlanDesComptesBancaires(table: string, prevus: boolean): boolean {
  return prevus || !TABLES_DES_COMPTES_BANCAIRES.includes(table)
}

/** Une relation au graphe, côté comptes bancaires : toutes, sauf celles qui nomment leur table, la table hors de la base —
 *  celles des mouvements et des contrôles vers leur compte comprises, dont l'enfant est au plan depuis toujours —, et sauf
 *  celle de l'ouverture éclatée (MCB5g), qui suit le drapeau des écrans : sa colonne n'entre en base qu'avec sa migration. */
export function auGrapheDesComptesBancaires(r: Relation, enBase: boolean, prevus: boolean): boolean {
  if (r.colonne === 'ouverture_compte_bancaire_id') return prevus
  return enBase || (!TABLES_DES_COMPTES_BANCAIRES.includes(r.enfant) && !TABLES_DES_COMPTES_BANCAIRES.includes(r.parent))
}

// LES LETTRES DE MISSION (ligne 47, lot LM4 ; migration `lettres_de_mission`, en production depuis le 12/11/2026) : les
// modèles et les lettres de mission du cabinet, dans le dossier du cabinet. Sous le drapeau de la migration
// (`LETTRES_DE_MISSION_PREVUES`, src/lib/lettresDeMission.ts), levé ; baissé, l'état d'avant : la production n'avait pas
// les tables, et les lire aurait fait échouer toute sauvegarde. Leurs relations (le dossier en cascade ; le modèle
// remplacé, le modèle d'une lettre, la lettre remplacée et le papier signé SANS ACTION : rien ne se supprime qu'avec le dossier), leurs rangs (après les documents, que
// le papier signé cite, le modèle avant la lettre, après `precisions_mouvements`), leurs chemins, leurs vagues (`remplace_id`) ; leur clé est la commune,
// `id`. Le dossier du client n'est pas une clé : une référence que la sauvegarde garde telle quelle, la lettre survivant à
// son client (LM-Q4). La restauration les réinsère par la porte que leurs policies ouvrent au super-administrateur, et leur
// garde accepte l'histoire telle qu'écrite — sauf une acceptation en ligne, tant que la base la ferme.
// sauvegardeLettresDeMission.test.ts éprouve le plan prévu et le plan du jour, sous chaque état du drapeau.
export const TABLES_DES_LETTRES_DE_MISSION: readonly string[] = ['modeles_lettre_de_mission', 'lettres_de_mission']

/** Une table au plan, côté lettres de mission : toutes, sauf les leurs tant que leur migration n'est pas exportée. */
export function auPlanDesLettresDeMission(table: string, prevues: boolean): boolean {
  return prevues || !TABLES_DES_LETTRES_DE_MISSION.includes(table)
}

// LES ORIGINAUX LIBÉRÉS PAR LA SUPPRESSION DE LEUR DOSSIER (ligne 51.5, A8D2A-Q1 ; migration
// `originaux_retenus_par_leur_import`, en production depuis le 12/11/2026) : les chemins des originaux de factures
// reprises d'un dossier supprimé, rendus au cabinet du dossier pour qu'il les retire du seau (`originaux_liberes`). Une table de NIVEAU CABINET —
// elle ne décrit aucun dossier vivant —, hors de l'export d'un dossier, comme `cabinet_admins` : sa relation vers `cabinets`
// (en cascade), son rang (après `cabinet_admins`, avec les tables du cabinet), sa clé (`chemin`). Sous le drapeau de la
// migration (`ORIGINAUX_RETENUS_PREVUS`, src/lib/originauxRetenus.ts), levé ; baissé, la production n'avait pas la table.
// sauvegardeOriginauxLiberes.test.ts éprouve le plan prévu et le plan du jour, sous chaque état du drapeau.
/** Une table au plan, côté originaux libérés : toutes, sauf la leur tant que leur migration n'est pas exportée. */
export function auPlanDesOriginauxLiberes(table: string, prevus: boolean): boolean {
  return prevus || !TABLES_DES_ORIGINAUX_LIBERES.includes(table)
}

// LA DÉSIGNATION DU DOSSIER DU CABINET (ligne 47, lot LM1 ; migration `dossier_du_cabinet`, en production depuis le
// 12/11/2026) : `cabinets.dossier_du_cabinet`, une clé vers `dossiers`, mise à nul quand le dossier part. Le cabinet n'est
// pas d'un dossier (`global`) : aucune sauvegarde d'un dossier ne le porte ni ne le réécrit, et la base d'arrivée le porte
// déjà — un dossier du cabinet restauré revient sans sa désignation, que le chef pose de nouveau. La relation est au graphe
// du jour, que le schéma exige entier, le drapeau levé (`DOSSIER_DU_CABINET_PREVU`, src/lib/dossierDuCabinet.ts) ; son
// enfant précède tout dossier, et `violationsOrdre` ne demande aucun ordre à une table que la restauration n'écrit pas.
// sauvegardeDossierDuCabinet.test.ts éprouve les deux états.
/** Une relation au graphe, côté dossier du cabinet : toutes, sauf la désignation tant que sa migration n'est pas exportée. */
export function auGrapheDuDossierDuCabinet(r: Relation, prevu: boolean): boolean {
  return prevu || !(r.enfant === 'cabinets' && r.colonne === 'dossier_du_cabinet')
}

// LES FACTURES D'HONORAIRES (ligne 47, lot LM7 ; migration `honoraires_factures`, en production depuis le 12/11/2026) :
// le lien d'une facture du dossier du cabinet à la période d'honoraires qu'elle facture. Sous le drapeau de la migration
// (`HONORAIRES_FACTURES_PREVUS`, src/lib/honorairesAFacturer.ts), levé ; baissé, la production n'avait pas la table. Ses
// relations : le dossier et la facture EN CASCADE (seul un brouillon se supprime), la lettre SANS ACTION (elle ne part qu'avec le dossier) ; son rang, après les lettres de mission et les
// factures qu'elle cite ; son chemin, direct ; sa clé, la commune. La restauration la réinsère par la porte que sa policy
// ouvre au super-administrateur, et sa garde accepte l'histoire telle qu'écrite — un lien d'une facture créditée en entier
// à côté de celui qui facture de nouveau sa période — mais pas dans un dossier que la base d'arrivée ne désigne pas encore,
// le cas de toute restauration du dossier du cabinet : jusqu'à `honoraires_restaures_avant_la_designation` (en production depuis le 29/11/2026, 267), la
// restauration refusait de commencer (HR-Q1, src/lib/honorairesALaRestauration.ts). sauvegardeHonorairesFactures.test.ts
// éprouve les deux plans.
export const TABLES_DES_HONORAIRES_FACTURES: readonly string[] = ['honoraires_factures']

/** Une table au plan, côté factures d'honoraires : toutes, sauf la leur tant que sa migration n'est pas exportée. */
export function auPlanDesHonorairesFactures(table: string, prevus: boolean): boolean {
  return prevus || !TABLES_DES_HONORAIRES_FACTURES.includes(table)
}

// LE DÉPÔT DES FACTURES D'HONORAIRES CHEZ LE CLIENT (ligne 47, lot LM8 ; migration `depot_des_honoraires`, en production
// depuis le 12/11/2026) : le dépôt d'une facture validée du dossier du cabinet dans le dossier de son client. Sous le
// drapeau de la migration (`DEPOT_DES_HONORAIRES_PREVU`, src/lib/depotDesHonoraires.ts), levé ; baissé, la production
// n'avait pas la table. Ses relations : le dossier du cabinet EN CASCADE, la facture
// SANS ACTION (une facture validée ne part qu'avec son dossier) ; le dossier du client et la pièce sont des références SANS
// clé (un autre dossier : la sauvegarde du dossier du cabinet ne les porte pas, et leur absence ne retient rien) ; son
// rang, après les factures d'honoraires, dont sa garde lit le client ; son chemin, direct ; sa clé, la commune. La
// restauration la réinsère par la porte que sa policy ouvre au super-administrateur, et sa garde accepte l'histoire telle
// qu'écrite — un dépôt dont la pièce n'est plus chez le client à côté de celui qui l'y a redéposée —, sous la même réserve
// de la désignation (HR-Q1).
// sauvegardeHonorairesDeposes.test.ts éprouve les deux plans.
export const TABLES_DES_HONORAIRES_DEPOSES: readonly string[] = ['honoraires_deposes']

/** Une table au plan, côté dépôt des honoraires : toutes, sauf la sienne tant que sa migration n'est pas exportée. */
export function auPlanDesHonorairesDeposes(table: string, prevu: boolean): boolean {
  return prevu || !TABLES_DES_HONORAIRES_DEPOSES.includes(table)
}

// LE DÉPART D'UN CLIENT (ligne 44, lot INAL5 ; migration `depart_du_client`, en production depuis le 04/12/2026) : les paquets
// d'archive téléchargés et les conservations d'un dossier, deux historiques que rien ne réécrit. Sous le drapeau de la
// migration (`DEPART_DU_CLIENT_PREVU`, src/lib/departDuClient.ts), levé depuis qu'elle est en production — baissé, la base
// n'avait pas les tables, et les lire aurait fait échouer toute sauvegarde. Leurs relations (le dossier, en cascade) ; leurs chemins ; leur clé, la commune, `id`.
// LEUR RANG EST LE DERNIER, et ce n'est pas un choix de présentation : une conservation EN COURS interdit, à tout auteur, une
// nouvelle pièce, une nouvelle écriture, un accès client et un exercice validé (`garder_dossier_conserve`) — réinsérée avant
// eux, elle refuserait leur restauration. Après `exercices_valides`, la dernière table, elle n'en garde plus aucune. Les
// paquets la précèdent (un paquet cite son exercice par son année et son empreinte, sans clé). La restauration les réinsère
// par la porte que leurs policies ouvrent au super-administrateur. sauvegardeDepartDuClient.test.ts éprouve le plan prévu et
// le plan du jour, sous chaque état du drapeau.
export const TABLES_DU_DEPART: readonly string[] = ['paquets_d_archive_telecharges', 'conservations_des_dossiers']

/** Une table au plan, côté départ d'un client : toutes, sauf les siennes tant que sa migration n'est pas exportée. */
export function auPlanDuDepart(table: string, prevu: boolean): boolean {
  return prevu || !TABLES_DU_DEPART.includes(table)
}

// LES DOCUMENTS ET LES DEMANDES DU CABINET (ligne 51.5, étape B2 ; migration `documents_et_demandes`, en production depuis
// le 03/12/2026) : les documents que le cabinet met à disposition, la preuve de leur lecture, ses demandes, leurs réponses et
// leurs relances. Sous le drapeau de la migration (`DOCUMENTS_ET_DEMANDES_PREVUS`, src/lib/documentsEtDemandes.ts), levé le
// 03/12/2026 ; baissé, l'état d'avant : la production n'avait pas les tables. Leurs relations : le dossier en cascade
// partout ; le document d'une lecture et la demande d'une réponse ou d'une relance en cascade (ils ne partent qu'avec leur
// dossier) ; le dépôt qu'une réponse cite, MIS À NUL (la réponse reste, `fichier` et `fichier_sha256` disent ce qu'elle a
// joint, B2-Q3) ; l'e-mail d'une relance, sans action. Leur rang : après le dossier permanent, bien après les pièces, les
// documents divers et les e-mails qu'elles citent. Leurs chemins, directs ; leur clé, la commune ; aucune vague. La
// restauration les réinsère par la porte que leurs policies ouvrent au super-administrateur, et leurs gardes acceptent
// l'histoire telle qu'écrite. Les FICHIERS du seau `documents-cabinet` ne sont pas des lignes : la sauvegarde ne les porte
// pas (comme ceux des pièces). sauvegardeDocumentsEtDemandes.test.ts éprouve le plan prévu et le plan du jour.

/** Une table au plan, côté documents et demandes : toutes, sauf les leurs tant que leur migration n'est pas exportée. */
export function auPlanDesDocumentsEtDemandes(table: string, prevus: boolean): boolean {
  return prevus || !(TABLES_DES_DOCUMENTS_ET_DEMANDES as readonly string[]).includes(table)
}

// LES ACHATS DU CLIENT (ligne 51.5, étape B4 ; migration `achats_du_client`, en production depuis le 03/12/2026) : les
// paiements qu'un accès « Achats » déclare et les pièces qu'il a vues. Sous le drapeau de la migration
// (`ACHATS_DU_CLIENT_PREVUS`, src/lib/achatsClient.ts), levé le 03/12/2026 ; baissé, la production n'avait pas les tables. Leurs
// relations : la pièce et le dossier en cascade (une déclaration ne survit pas à ce qu'elle cite). Leur rang : après les
// documents et les demandes, bien après les pièces. Leurs chemins, directs ; leur clé, la commune ; aucune vague. La
// restauration les réinsère par la porte que leurs policies ouvrent au super-administrateur, et leurs gardes acceptent
// l'histoire telle qu'écrite ; les trois colonnes de l'échéance de `pieces` suivent la pièce (lignes entières), par la porte
// que la garde de l'échéance ouvre au super-administrateur. sauvegardeAchatsDuClient.test.ts éprouve le plan prévu et le
// plan du jour.

/** Une table au plan, côté achats du client : toutes, sauf les leurs tant que leur migration n'est pas exportée. */
export function auPlanDesAchatsDuClient(table: string, prevus: boolean): boolean {
  return prevus || !(TABLES_DES_ACHATS_DU_CLIENT as readonly string[]).includes(table)
}

// LES NOTES DE FRAIS (ligne 51.5, étape B7 ; migration `notes_de_frais`, en production depuis le 03/12/2026) : les notes que
// les accès « Notes de frais » saisissent, et leurs passages. Sous le drapeau de la migration (`NOTES_DE_FRAIS_PREVUES`,
// src/lib/notesDeFrais.ts), levé le 03/12/2026 ; baissé, la production n'avait pas la table. Ses
// relations : le dossier en cascade ; le justificatif sans action (la pièce citée ne part pas seule : une garde le dit). Son
// rang : après les achats du client, bien après les pièces. Son chemin, direct ; sa clé, la commune ; aucune vague. La
// restauration la réinsère par la porte que sa policy ouvre au super-administrateur, et sa garde accepte l'histoire telle
// qu'écrite (tous les états, sans recalculer le barème, que le millésime publié peut avoir corrigé depuis).
// sauvegardeNotesDeFrais.test.ts éprouve le plan prévu et le plan du jour.

/** Une table au plan, côté notes de frais : toutes, sauf la leur tant que leur migration n'est pas exportée. */
export function auPlanDesNotesDeFrais(table: string, prevues: boolean): boolean {
  return prevues || !(TABLES_DES_NOTES_DE_FRAIS as readonly string[]).includes(table)
}

// LES SAISIES DE L'ANNEXE 2035-E (ligne 48 ; migration `saisies_2035e`, PRÉPARÉE le 11/11/2026) : une ligne par dossier et
// par exercice, ce que seul le cabinet sait de l'annexe. Sous le drapeau de la migration (`SAISIES_2035E_PREVUES`,
// src/lib/saisies2035E.ts), baissé : la production n'a pas la table, et la lire ferait échouer toute sauvegarde. Sa
// relation au dossier (cascade) ; son rang, juste après les saisies de la 2035, donc juste avant les exercices validés,
// dont le gel refuserait une saisie réinsérée après eux ; son chemin, direct ; sa clé, la commune ; aucune vague.
// sauvegardeSaisies2035E.test.ts éprouve le plan prévu et le plan du jour.

/** Une table au plan, côté saisies de l'annexe 2035-E : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesSaisies2035E(table: string, prevues: boolean): boolean {
  return prevues || !(TABLES_DES_SAISIES_2035E as readonly string[]).includes(table)
}

// LE MODÈLE DE PLAN DU CABINET (ligne 43, étape PC5 ; migration `modele_de_plan_du_cabinet`, PRÉPARÉE le 12/11/2026) : une
// table de NIVEAU CABINET — elle décrit le cabinet, pas un dossier —, hors de l'export d'un dossier, et plus aucun export de cabinet
// ne la porte (EXPCAB-Q1 (B)). Sous le drapeau de la migration (`MODELE_DU_CABINET_PREVU`, src/lib/modeleDuCabinet.ts),
// baissé : la production n'a pas la table. Ses relations (le cabinet en cascade, le rôle du catalogue sans action) ; son
// rang, juste après le catalogue des rôles (ses deux parents le précèdent), avant les équipes ; sa clé (cabinet, rôle) ;
// aucune vague.
// sauvegardeModeleDuCabinet.test.ts éprouve le plan prévu et le plan du jour.

/** Une table au plan, côté modèle de plan du cabinet : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDuModeleDuCabinet(table: string, prevu: boolean): boolean {
  return prevu || !(TABLES_DU_MODELE_DU_CABINET as readonly string[]).includes(table)
}

// LES COPIES DES FICHIERS SUR UN SUPPORT DU CABINET (lignes 20.65 et 44, INAL6 ; migration `copies_des_fichiers`, en
// production depuis le 12/11/2026) : une table de NIVEAU CABINET — elle décrit ce que le chef a rapatrié, pas un dossier —,
// hors de l'export d'un dossier, comme `cabinet_admins`. Sous le drapeau de la migration (`COPIE_DES_FICHIERS_PREVUE`,
// src/lib/copieDesFichiers.ts), levé ; baissé (le retour de la migration), le plan ne nomme plus la table. Sa relation (le cabinet, en cascade) ; son rang,
// après `cabinet_admins` et les originaux libérés ; sa clé, la commune ; aucune vague. sauvegardeCopiesDesFichiers.test.ts éprouve les deux plans.

/** Une table au plan, côté copies des fichiers : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesCopiesDesFichiers(table: string, prevue: boolean): boolean {
  return prevue || !(TABLES_DES_COPIES_DES_FICHIERS as readonly string[]).includes(table)
}

// LES OPÉRATIONS D'INVENTAIRE (ligne 35, INV2 ; migration `operations_d_inventaire`, PRÉPARÉE le 12/11/2026) : les
// régularisations de clôture d'un dossier en engagement. Sous le drapeau de la migration (`INVENTAIRE_PREVU`,
// src/lib/inventaire.ts), baissé : la production n'a pas la table, et la lire ferait échouer toute sauvegarde. Ses relations :
// le dossier en cascade ; la pièce citée sans action (une pièce qu'une régularisation cite ne part pas seule) ; et, côté
// brouillon, `ecritures_brouillon.operation_inventaire_id`, sans action (la fonction retire les lignes avant la
// régularisation), qui ne vit au graphe du jour que le drapeau levé (`auGrapheDeLInventaire`). Son rang : après les pièces,
// juste après les notes internes (la caisse reste juste avant le brouillon), donc avant le brouillon qui la cite, et bien
// avant les exercices validés, que la garde refuserait de rouvrir. Son chemin,
// direct ; sa clé, la commune ; aucune vague. La restauration la réinsère par la porte que sa policy ouvre au
// super-administrateur, et ses lignes par celle que la garde des lignes lui ouvre. sauvegardeOperationsInventaire.test.ts
// éprouve le plan prévu et le plan du jour. Les PROVISIONS (INV4, migration `provisions`, sous le même drapeau) la
// précèdent : une évaluation cite sa provision (`provision_id`, sans action) ; leurs relations — le dossier en cascade, la
// facture émise dépréciée et la pièce citée sans action —, leur chemin direct, la clé commune ; la restauration les
// réinsère par la porte que leur garde ouvre au super-administrateur (provisionsEnBase.test.ts).
// Les DÉCLARATIONS D'INVENTAIRE (INV3, migration `validation_de_l_inventaire`, sous le même drapeau) la suivent : elles ne
// citent que leur dossier (en cascade) ; leur chemin direct, la clé commune ; la restauration les réinsère par la porte que
// leur garde ouvre au super-administrateur, avant les exercices validés, dont le gel les refuserait ensuite
// (inventaireDeLaValidation.test.ts).

/** Une table au plan, côté inventaire : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDeLInventaire(table: string, prevu: boolean): boolean {
  return prevu || !(TABLES_DE_L_INVENTAIRE as readonly string[]).includes(table)
}

// LES STOCKS DE CLÔTURE (ligne 36, lot LIA2 ; migration `stocks_de_cloture`, PRÉPARÉE le 12/11/2026) : une ligne par dossier,
// exercice et compte de stock, et une colonne du brouillon, `stock_de_cloture_id`, sans action à la suppression (la fonction
// retire les lignes d'abord). Sous le drapeau de la migration (`STOCKS_PREVUS`, src/lib/stocks.ts), baissé : la production
// n'a ni la table ni la colonne. Ses relations (le dossier en cascade, la feuille d'inventaire citée sans action) et celle du
// brouillon ; son rang, juste après les notes internes (le bloc de la caisse tient les pièces hors de France, la caisse et le brouillon
// d'un seul tenant), donc avant le brouillon et les exercices validés, dont le gel refuserait un
// stock réinséré après eux ; son chemin, direct ; sa clé, la commune ; aucune vague. sauvegardeStocks.test.ts éprouve les
// deux plans.

/** Une table au plan, côté stocks de clôture : toutes, sauf la leur tant que leur migration n'est pas en base. */
export function auPlanDesStocks(table: string, prevus: boolean): boolean {
  return prevus || !(TABLES_DES_STOCKS as readonly string[]).includes(table)
}

// LES SORTIES DU REGISTRE (conception 63 ; migration `sorties_d_immobilisations`, PRÉPARÉE le 04/12/2026) : une sortie par bien.
// Sous le drapeau de la migration (`SORTIE_D_IMMOBILISATION_PREVUE`, src/lib/sortieDImmobilisationEnBase.ts), baissé : la production
// n'a pas la table, et la lire ferait échouer toute sauvegarde. Ses relations : le dossier et le bien, en cascade (le bien retiré
// emporte sa sortie, que la garde refuse quand elle est d'un exercice validé). Son rang : juste après les immobilisations, qu'elle
// cite, donc bien avant les exercices validés — réinsérée après eux, sa garde la refuserait (« un bien n'y sort plus du
// registre »). Son chemin, direct ; sa clé, la commune ; aucune vague. La restauration la réinsère par la porte que sa policy
// ouvre au super-administrateur (`admin_du_dossier`), son auteur et ses instants tels qu'ils ont été écrits : la garde ne pose
// `modifiee_le` qu'à une mise à jour. sauvegardeSortiesDImmobilisations.test.ts éprouve le plan prévu et le plan du jour.

/** Une table au plan, côté sorties du registre : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesSortiesDImmobilisations(table: string, prevue: boolean): boolean {
  return prevue || !(TABLES_DES_SORTIES_D_IMMOBILISATIONS as readonly string[]).includes(table)
}

// L'ÉCRITURE D'UNE SORTIE (conception 63, § 8 ; SORTIE4 ; la migration préparée n° 30, `ecritures_des_sorties`) : ni table, ni rang, ni
// chemin nouveaux — une COLONNE sur une table au plan, `ecritures_brouillon.sortie_id`, et sa clé vers la sortie, EN CASCADE (retirer
// la sortie retire son écriture proposée ; une écriture validée, les déclencheurs de l'exercice figé la gardent, et la garde de la
// sortie refuse de la retirer). Le patron de la source d'une écriture d'inventaire : la relation ne vit au graphe du jour que le
// drapeau levé (`ECRITURES_DES_SORTIES_PREVUES`, src/lib/rolesDeLaSortie.ts) — avant, ni la colonne ni (tant que
// `SORTIE_D_IMMOBILISATION_PREVUE` est baissé) la table qu'elle pointe ne sont en base ; il ne se lève qu'avec ou après celui des
// sorties. La sauvegarde recopie des lignes entières (`select('*')`) : une ligne de sortie se réinsère avec sa colonne, après la
// sortie qu'elle cite (l'ordre : les sorties juste après les immobilisations, bien avant le brouillon), par la porte que la policy
// du brouillon ouvre au super-administrateur ; la garde de la citation (`garder_sortie_citee_par_une_ecriture`) ne lit que la
// sortie, du même dossier. Une sortie absente de la sauvegarde laisse un lien que la restauration dit (`liensPerdus`).
// sauvegardeSortiesDImmobilisations.test.ts éprouve le graphe prévu et celui du jour, sous chaque état du drapeau.
export const RELATIONS_DES_ECRITURES_DES_SORTIES: readonly Pick<Relation, 'enfant' | 'colonne'>[] = [
  { enfant: 'ecritures_brouillon', colonne: 'sortie_id' },
]

/** Une relation au graphe, côté écritures des sorties : toutes, sauf la source d'une écriture de sortie tant que sa migration
 *  (la n° 30) n'est pas en base. */
export function auGrapheDesEcrituresDesSorties(relation: Pick<Relation, 'enfant' | 'colonne'>, ecrituresPrevues: boolean): boolean {
  return ecrituresPrevues
    || !RELATIONS_DES_ECRITURES_DES_SORTIES.some((r) => r.enfant === relation.enfant && r.colonne === relation.colonne)
}

// LE SOLDE D'OUVERTURE D'UN COMPTE BANCAIRE AJOUTÉ (BANQUE-NEUF-Q1 (A), conception 72 ; la préparée n° 69, PRÉPARÉE le 22/12/2026) :
// la colonne `ecritures_brouillon.compte_bancaire_ajoute_id`, vers le compte dont la ligne est le solde d'ouverture, sans action à la
// suppression — un compte qui la porte ne se retire pas —, comme l'ouverture éclatée. Sous le drapeau de la migration
// (`SOLDE_D_OUVERTURE_PREVU`, src/lib/soldeDOuvertureDrapeau.ts), baissé : la colonne n'est pas en base. La sauvegarde
// recopie des lignes entières (`select('*')`) : une ligne se réinsère avec sa colonne, après les comptes bancaires (qui précèdent
// déjà le brouillon), par le super-administrateur avant les exercices validés, ce que la garde de la ligne admet.
// sauvegardeSoldeDOuverture.test.ts éprouve le graphe prévu et celui du jour, sous chaque état du drapeau.
export const RELATIONS_DU_SOLDE_D_OUVERTURE: readonly Pick<Relation, 'enfant' | 'colonne'>[] = [
  { enfant: 'ecritures_brouillon', colonne: 'compte_bancaire_ajoute_id' },
]

/** Une relation au graphe, côté solde d'ouverture d'un compte ajouté : toutes, sauf sa source tant que sa migration (la n° 69)
 *  n'est pas en base. */
export function auGrapheDuSoldeDOuverture(relation: Pick<Relation, 'enfant' | 'colonne'>, soldePrevu: boolean): boolean {
  return soldePrevu
    || !RELATIONS_DU_SOLDE_D_OUVERTURE.some((r) => r.enfant === relation.enfant && r.colonne === relation.colonne)
}

// LES VÉHICULES AUX FRAIS RÉELS (conception 65, § 7 ; migration `vehicules_au_reel`, la préparée 28, PRÉPARÉE le 04/12/2026) : une
// ligne par véhicule et par année. Sous le drapeau de la migration (`VEHICULES_AU_REEL_PREVUS`, src/lib/vehiculesAuReelEnBase.ts),
// baissé : la production n'a pas la table, et la lire ferait échouer toute sauvegarde. Ses relations : le dossier et le bien du
// registre, en cascade (une location n'a pas de bien). Son rang : après le bien qu'elle cite et sa sortie, juste avant
// `lignes_bancaires`, donc avant les exercices validés — réinsérée après eux, sa garde la refuserait (« un véhicule n'y passe plus aux
// frais réels »). Une limite, dite : sa garde refuse une année que le cadre 7 (`vehicules`, réinséré plus tôt) tient au barème ; tant
// que le refus inverse n'existe pas (conception 65, § 8), une sauvegarde qui porterait les deux la même année ne se restaurerait pas,
// et le dirait par ce refus. Son chemin, direct ; sa clé, la commune ; aucune vague. sauvegardeVehiculesAuReel.test.ts éprouve le
// plan prévu et le plan du jour.

/** Une table au plan, côté véhicules aux frais réels : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesVehiculesAuReel(table: string, prevus: boolean): boolean {
  return prevus || !(TABLES_DES_VEHICULES_AU_REEL as readonly string[]).includes(table)
}

// LES PARTS PROFESSIONNELLES DES BIENS (conception 71, § 5 ; migration `part_professionnelle_des_biens`, la préparée 65, PRÉPARÉE le
// 20/12/2026) : une ligne par bien et par année. Sous le drapeau de la migration (`PART_PROFESSIONNELLE_DES_BIENS_PREVUE`,
// src/lib/partProfessionnelleDesBiens.ts), baissé : la production n'a pas la table, et la lire ferait échouer toute sauvegarde. Ses
// relations : le dossier et le bien du registre, en cascade. Son rang : après le bien qu'elle cite et sa sortie, juste avant
// `vehicules_au_reel` (sa migration exige celle des véhicules : l'ancre est toujours là quand elle l'est), donc avant les
// exercices validés — réinsérée après eux, sa garde la refuserait (« la part professionnelle d'un bien ne s'y pose plus »). Les
// deux tables se restaurent sans heurt dans l'un ou l'autre ordre : une sauvegarde ne porte jamais un même bien des deux côtés (les
// deux gardes l'ont refusé). Son chemin, direct ; sa clé, la commune ; aucune vague. sauvegardePartsProfessionnellesDesBiens.test.ts
// éprouve le plan prévu et le plan du jour.

/** Une table au plan, côté parts professionnelles des biens : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesPartsProfessionnelles(table: string, prevues: boolean): boolean {
  return prevues || !(TABLES_DES_PARTS_PROFESSIONNELLES as readonly string[]).includes(table)
}

// LES DONNÉES DES DÉDUCTIONS DU MÉDECIN CONVENTIONNÉ (conception 67, § 6 et § 8 ; migration `deductions_du_medecin`, la
// préparée 31, PRÉPARÉE le 04/12/2026) : une ligne par dossier et par exercice. Sous le drapeau de la migration
// (`DEDUCTIONS_DU_MEDECIN_PREVUES`, src/lib/deductionsDuMedecinEnBase.ts), baissé : la production n'a pas la table, et la lire
// ferait échouer toute sauvegarde. Sa seule relation : le dossier, en cascade. Son rang : juste avant `volet_social_pamc` (une
// ancre qu'aucun bloc de l'essai de restauration ne déplace), donc avant les exercices validés — réinsérée après eux, sa garde la
// refuserait (« les données des déductions du médecin ne s'y saisissent plus »). La date de l'option des 2 %, `cree_par` et
// `cree_le` dits à la pose sont gardés par la garde (la restauration les redonne). Son chemin, direct ; sa clé, la commune ; aucune
// vague. sauvegardeDeductionsDuMedecin.test.ts éprouve le plan prévu et le plan du jour.

/** Une table au plan, côté déductions du médecin : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesDeductionsDuMedecin(table: string, prevues: boolean): boolean {
  return prevues || !(TABLES_DES_DEDUCTIONS_DU_MEDECIN as readonly string[]).includes(table)
}

// LES CATÉGORIES DU DOSSIER QUE COUVRENT LES 2 % DU MÉDECIN (conception 67, § 6, point 2, MEDS3 ; migration
// `categories_couvertes_par_les_2_pourcent`, la préparée 36, en production depuis le 08/12/2026, 304) : une ligne par catégorie
// marquée. Sous le drapeau de la migration (`CATEGORIES_COUVERTES_PREVUES`, src/lib/categoriesCouvertesEnBase.ts), levé avec
// elle ; baissé, la table restait hors du plan, que sa lecture aurait fait échouer. Ses relations : le dossier et la catégorie, en cascade. Son rang : juste avant
// `documents_divers` (une ancre qu'aucun bloc de l'essai de restauration ne déplace), après les catégories qu'elle cite ; la marque
// n'appartient à aucun exercice (COUV-Q1), aucune garde de validation ne la refuse. `cree_par` et `cree_le` redonnés par la
// restauration (l'insertion du super-administrateur, que la garde laisse passer). Son chemin, direct ; sa clé, la commune ; aucune
// vague. sauvegardeCategoriesCouvertes.test.ts éprouve le plan prévu et le plan du jour.

/** Une table au plan, côté catégories couvertes par les 2 % : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesCategoriesCouvertes(table: string, prevues: boolean): boolean {
  return prevues || !(TABLES_DES_CATEGORIES_COUVERTES as readonly string[]).includes(table)
}

// LES RECETTES D'AVANT LA REPRISE (SORTIE151-Q1 (A) ; migration `recettes_d_avant_la_reprise`, la préparée 68, PRÉPARÉE le
// 20/12/2026) : par dossier, la case AD de la 2035 déposée des deux années qui précèdent la première année tenue. Sous le drapeau de
// la migration (`RECETTES_D_AVANT_LA_REPRISE_PREVUES`, src/lib/recettesDAvantLaReprise.ts), baissé : la production n'a pas la table,
// et la lire ferait échouer toute sauvegarde. Sa seule relation : le dossier, en cascade. Son rang : juste avant `debuts_d_activite`
// (l'ancre de son bloc dans l'essai de restauration, posée par celui des paramètres des cotisations), après le dossier, dont la
// première année tenue est restaurée, et avant les exercices validés — réinsérée après eux, sa garde refuserait une ligne gelée.
// `cree_par`, `cree_le` et `modifiee_le` redonnés par la restauration (l'insertion du super-administrateur, que la garde laisse
// passer, refus de l'année compris). Son chemin, direct ; sa clé, la commune ; aucune vague. sauvegardeRecettesDAvantLaReprise.test.ts
// éprouve le plan prévu et le plan du jour.

/** Une table au plan, côté recettes d'avant la reprise : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesRecettesDAvantLaReprise(table: string, prevues: boolean): boolean {
  return prevues || !(TABLES_DES_RECETTES_D_AVANT_LA_REPRISE as readonly string[]).includes(table)
}

// LA TRACE DES IMPORTS RETIRÉS (IMPORT-COMPTE-Q1 (A) ; migration `retrait_d_un_import_de_releve`, la préparée 128, PRÉPARÉE le
// 25/12/2026) : une ligne par relevé importé que `retirer_import_de_releve` a retiré — ce que son contrôle disait, le nombre de ses
// mouvements, leur somme, qui et quand. Sous le drapeau de la migration (`RETRAIT_D_UN_IMPORT_PREVU`, src/lib/retraitDUnImport.ts),
// baissé : la production n'a pas la table, et la lire ferait échouer toute sauvegarde. Sa seule relation : le dossier, en cascade (le
// compte n'est pas une clé : un compte se retire, la trace le nomme encore). Son rang : juste avant `controles_releves_bancaires`, une
// place qu'aucun voisin ne fixe (la trace ne cite rien qu'il faille restaurer avant elle, aucun exercice ne la gèle). Toutes ses
// colonnes redonnées par la restauration (l'insertion du super-administrateur, que sa garde laisse passer). Son chemin, direct ; sa
// clé, la commune ; aucune vague. sauvegardeRetraitsDImportsDeReleve.test.ts éprouve le plan prévu et le plan du jour.

/** Une table au plan, côté retrait d'un import de relevé : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDuRetraitDUnImport(table: string, prevu: boolean): boolean {
  return prevu || !(TABLES_DU_RETRAIT_D_UN_IMPORT as readonly string[]).includes(table)
}

// LA CASE « PROFESSION À SEUILS PROPRES » ET LES NATURES DE RECETTE (TVA4-Q1 (A), TVA3-Q1 (A) ; migration
// `natures_de_recette_et_seuils_propres`, la préparée 39, PAS APPLIQUÉE) : une ligne par dossier qui porte la case (sa clé, le
// dossier), une ligne par catégorie dont le cabinet dit la nature pour ce dossier. Sous le drapeau de la migration
// (`NATURES_ET_SEUILS_PROPRES_PREVUS`, src/lib/franchiseParNature.ts), baissé : la production n'a pas les tables, et les lire ferait
// échouer toute sauvegarde. Leurs relations : le dossier, et la catégorie des natures — du dossier ou COMMUNE, que l'export porte
// (`partage`) —, en cascade. Leur rang : juste avant `sous_dossiers` (une ancre qu'aucun bloc de l'essai de restauration ne
// déplace), après le dossier et les catégories ; ni l'une ni l'autre n'appartient à un exercice, aucune garde de validation ne
// les refuse. `pose_par` et `pose_le` redonnés par la restauration (l'insertion du super-administrateur, que les deux gardes
// laissent passer). Leurs chemins, directs ; la clé de la case, son dossier ; aucune vague. sauvegardeNaturesDeRecette.test.ts
// éprouve le plan prévu et le plan du jour.

/** Une table au plan, côté natures de recette : toutes, sauf les deux de la migration tant qu'elle n'est pas en base. */
export function auPlanDesNaturesDeRecette(table: string, prevus: boolean): boolean {
  return prevus || !(TABLES_DES_NATURES_ET_SEUILS_PROPRES as readonly string[]).includes(table)
}

/** Une relation au graphe du jour, côté stocks : celle du brouillon vers un stock attend la migration, comme la table. */
export function auGrapheDesStocks(r: Pick<Relation, 'enfant' | 'parent'>, prevus: boolean): boolean {
  const tables = TABLES_DES_STOCKS as readonly string[]
  return prevus || (!tables.includes(r.enfant) && !tables.includes(r.parent))
}

// LES EXERCICES DÉCLARÉS D'UN DOSSIER EN ENGAGEMENT (ligne 42, lot EXD2 ; migration `exercices_du_dossier`, PRÉPARÉE le
// 12/11/2026) : ses exercices, quand ils ne suivent pas l'année civile. Sous le drapeau de la migration
// (`EXERCICES_DECALES_PREVUS`, src/lib/exercices.ts), baissé : la production n'a pas la table. Sa relation au dossier
// (cascade) ; son rang, JUSTE APRÈS le dossier, avant tout ce qui porte une date — EXD3 refusera une ligne datée hors des
// exercices déclarés, et les validations, restaurées en dernier, ne la figent pas encore ; son chemin, direct ; sa clé, la
// commune ; aucune vague. La garde juge la suite à la fin de l'instruction : un lot réinsère les exercices d'un dossier
// dans n'importe quel ordre, et la restauration garde leur auteur (le super-administrateur). sauvegardeExercices.test.ts
// éprouve le plan prévu et le plan du jour.

/** Une table au plan, côté exercices déclarés : toutes, sauf la leur tant que leur migration n'est pas en base. */
export function auPlanDesExercices(table: string, prevus: boolean): boolean {
  return prevus || !(TABLES_DES_EXERCICES as readonly string[]).includes(table)
}

// L'AFFECTATION DU RÉSULTAT (lignes 33 et 45, lot AFF2 ; migration `affectation_du_resultat`, PRÉPARÉE le 12/11/2026) : la
// décision, versionnée (`affectations_du_resultat`), sa répartition (`lignes_d_affectation`, clé primaire : la décision et le
// rang), et une colonne du brouillon, `affectation_id`, sans action à la suppression (la fonction retire les lignes d'abord ;
// une décision ne se supprime qu'avec son dossier). Sous le drapeau de la migration (`AFFECTATION_PREVUE`,
// src/lib/affectationDuResultat.ts), baissé : la production n'a ni les tables ni la colonne. Leurs relations (le dossier en
// cascade, la répartition vers sa décision en cascade) et celle du brouillon ; leur rang, juste après les stocks de clôture,
// donc avant le brouillon qui cite la décision et avant les exercices validés, dont le gel refuserait une décision réinsérée
// après eux ; leurs chemins, directs ; aucune vague. La restauration les réinsère par la porte que leurs policies ouvrent
// au super-administrateur, et les lignes du brouillon par celle que leur garde lui ouvre. sauvegardeAffectation.test.ts
// éprouve les deux plans.

/** Une table au plan, côté affectation : toutes, sauf les siennes tant que sa migration n'est pas en base. */
export function auPlanDeLAffectation(table: string, prevue: boolean): boolean {
  return prevue || !(TABLES_DE_L_AFFECTATION as readonly string[]).includes(table)
}

/** Une relation au graphe du jour, côté affectation : celles de ses tables, et celle du brouillon vers une décision,
 *  attendent la migration. */
export function auGrapheDeLAffectation(r: Pick<Relation, 'enfant' | 'parent'>, prevue: boolean): boolean {
  const tables = TABLES_DE_L_AFFECTATION as readonly string[]
  return prevue || (!tables.includes(r.enfant) && !tables.includes(r.parent))
}

// LES OPTIONS DES CABINETS (conception 56, lot OPT1 ; migration `options_des_cabinets`, PRÉPARÉE le 19/11/2026) : une table
// de NIVEAU CABINET — les modules que le super-administrateur a ouverts au cabinet —, hors de l'export d'un dossier
// (conception 56, § 7 : restaurer un dossier dans un autre cabinet ne lui donne pas les options de l'ancien). Sous le drapeau de la migration (`OPTIONS_DES_CABINETS_EN_BASE`,
// src/lib/modulesDuCabinet.ts), baissé : la production n'a pas la table. Sa relation (le cabinet, en cascade) ; son rang,
// après les copies des fichiers, avant les dossiers ; sa clé (cabinet, module) ; aucune vague. La sauvegarde quotidienne de
// la base la couvre ; après une reprise depuis l'export, le super-administrateur revoit les options (PLAN_DE_REPRISE.md).
// sauvegardeOptionsDesCabinets.test.ts éprouve le plan prévu et le plan du jour.

/** Une table au plan, côté options des cabinets : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesOptionsDesCabinets(table: string, prevues: boolean): boolean {
  return prevues || !(TABLES_DES_OPTIONS_DES_CABINETS as readonly string[]).includes(table)
}

// LES ÉCRITURES LIBRES DE L'EXPERT-COMPTABLE (ligne 26.9, lot EL8 ; migration `ecritures_libres`, EL2, PRÉPARÉE le 17/11/2026,
// supabase/preparees/20261117120000_ecritures_libres.sql) : une écriture en partie double que le cabinet saisit, et une colonne
// du brouillon, `ecriture_libre_id`, sans action à la suppression (la fonction retire les lignes avant l'écriture ; une écriture
// ne part sinon qu'avec son dossier). Sous le drapeau de la migration (`ECRITURES_LIBRES_PREVUES`, src/lib/ecritureLibre.ts),
// baissé : la production n'a ni la table ni la colonne, et les lire ferait échouer toute sauvegarde. Ses relations — le dossier
// en cascade, la pièce citée sans action (une pièce qu'une écriture cite ne part pas seule) — et celle du brouillon, qui ne
// vit au graphe du jour que le drapeau levé (`auGrapheDesEcrituresLibres`). Son rang : juste après les textes lus des pièces,
// avant les notes internes — après la pièce qu'elle cite, avant le brouillon qui la cite et bien avant les exercices validés,
// dont le gel refuserait une écriture réinsérée après eux (sa garde juge la date d'une insertion contre la frontière de la
// validation) ; une place qu'aucun voisin ne fixe, hors du bloc des pièces hors de France, de la caisse et du brouillon, qui se
// tient d'un seul tenant. Son chemin, direct ; sa clé, la commune ; sa vague, `contre_passe_id`, n'entre qu'avec EL7 (plus bas,
// `auGrapheDeLaContrePassation`). La restauration la réinsère par la porte que sa policy ouvre au super-administrateur (`ecritures_libres_restauration`),
// son auteur, ses instants et sa version tels qu'ils ont été écrits, et ses lignes par celle que la garde des lignes lui ouvre, à
// sa date ou au 1er janvier qui suit pour son extourne. sauvegardeEcrituresLibres.test.ts éprouve le plan prévu et le plan du
// jour, sous chaque état du drapeau.

/** Une table au plan, côté écritures libres : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesEcrituresLibres(table: string, prevues: boolean): boolean {
  return prevues || !(TABLES_DES_ECRITURES_LIBRES as readonly string[]).includes(table)
}

// LA CONTRE-PASSATION D'UNE ÉCRITURE LIBRE (ligne 26.9, EL7 ; migration `contre_passation_des_ecritures_libres`, préparée le
// 24/11/2026, en production depuis le 25/11/2026, 251) : une colonne de la table des écritures libres, `contre_passe_id`, qui cite l'écriture libre qu'elle contre-passe, de
// son dossier, sans action à la suppression (une écriture contre-passée ne part pas avant sa contre-passation ; les deux partent
// avec leur dossier). Une relation de la table vers ELLE-MÊME : ses lignes partent par VAGUES (`TABLES_AUTO_REFERENCEES_PAR_VAGUES`)
// — l'écriture d'origine d'abord : la garde de la colonne lit sa cible à l'insertion, et une contre-passation ne se remplace pas,
// elle ne part donc pas à NULL pour se compléter ensuite. Sous le drapeau de la migration
// (`CONTRE_PASSATION_DES_ECRITURES_LIBRES_PREVUE`), levé le 25/11/2026 : la relation et la vague sont au plan du jour ; baissé
// (l'état d'avant), elles n'y étaient pas, et `select('*')` ne rendait pas la colonne. Aucune table de plus, aucun rang.
// sauvegardeContrePassation.test.ts éprouve les deux états.

/** Une relation au graphe du jour, côté contre-passation : la sienne attend sa migration. */
export function auGrapheDeLaContrePassation(r: Pick<Relation, 'enfant' | 'colonne'>, prevue: boolean): boolean {
  return prevue || !(r.enfant === 'ecritures_libres' && r.colonne === COLONNE_DE_LA_CONTRE_PASSATION)
}

/** Une vague au plan du jour, côté contre-passation : la sienne attend sa migration. */
export function auxVaguesDeLaContrePassation(a: { table: string; colonne: string }, prevue: boolean): boolean {
  return prevue || !(a.table === 'ecritures_libres' && a.colonne === COLONNE_DE_LA_CONTRE_PASSATION)
}

// LES RÉGLAGES DE L'EXPORT VERS UN LOGICIEL COMPTABLE (EXP-Q4 (A) ; migration `reglages_d_export`, préparée le 24/11/2026, en
// production depuis le 25/11/2026, 252 : supabase/schema/20261125123611_reglages_d_export.sql) : la longueur des comptes, la
// forme des comptes de tiers et les codes des journaux qu'un dossier garde pour un logiciel. Sous le drapeau de la migration
// (`REGLAGES_D_EXPORT_PREVUS`, src/lib/reglagesDExport.ts), levé le 25/11/2026 ; baissé (l'état d'avant), la table n'était
// pas au plan : la lire avant la migration aurait fait échouer toute sauvegarde. Sa
// relation au dossier (cascade), son rang (juste après les marques de l'alerte du chiffre d'affaires, une place qu'aucun voisin
// ne fixe, après le dossier), son chemin, direct ; aucune vague ; sa clé est la commune, `id`. La restauration la réinsère par
// la porte que sa policy et sa garde ouvrent au super-administrateur (`reglages_d_export_restauration`), sa version, son auteur
// et son instant tels qu'ils ont été écrits. sauvegardeReglagesDExport.test.ts éprouve le plan prévu et le plan du jour, sous
// chaque état du drapeau.

/** Une table au plan, côté réglages d'export : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDesReglagesDExport(table: string, prevus: boolean): boolean {
  return prevus || !(TABLES_DES_REGLAGES_D_EXPORT as readonly string[]).includes(table)
}

// LE JOURNAL DES EXPORTS VERS UN LOGICIEL COMPTABLE (EXP-Q3 (A) ; migration `exports_vers_un_logiciel`, en production depuis le
// 07/12/2026, 298 : supabase/schema/20261207140015_exports_vers_un_logiciel.sql) : chaque export parti, sa période, ses nombres
// et ses deux empreintes, qui et quand. Sous le drapeau de la migration (`JOURNAL_DES_EXPORTS_PREVU`, src/lib/journalDesExports.ts),
// LEVÉ le 07/12/2026 : la table est au plan ; baissé, elle n'y serait pas — la lire sans la migration ferait échouer toute sauvegarde. Sa relation au dossier
// (cascade), son rang (juste après les réglages de l'export, une place qu'aucun voisin ne fixe, après le dossier), son chemin,
// direct ; aucune vague ; sa clé est la commune, `id`. La restauration la réinsère par la porte que sa policy et sa garde ouvrent
// au super-administrateur (`exports_vers_un_logiciel_restauration`), son auteur et son instant tels qu'ils ont été écrits : un
// dossier restauré dit encore quelles périodes sont déjà parties chez l'expert-comptable. sauvegardeExportsVersUnLogiciel.test.ts
// éprouve le plan prévu et le plan du jour, sous chaque état du drapeau.

/** Une table au plan, côté journal des exports : toutes, sauf la sienne tant que sa migration n'est pas en base. */
export function auPlanDuJournalDesExports(table: string, prevu: boolean): boolean {
  return prevu || !(TABLES_DU_JOURNAL_DES_EXPORTS as readonly string[]).includes(table)
}

/** Une relation au graphe du jour, côté écritures libres : celles de sa table, et celle du brouillon vers une écriture libre,
 *  attendent la migration, comme la table. */
export function auGrapheDesEcrituresLibres(r: Pick<Relation, 'enfant' | 'parent'>, prevues: boolean): boolean {
  const tables = TABLES_DES_ECRITURES_LIBRES as readonly string[]
  return prevues || (!tables.includes(r.enfant) && !tables.includes(r.parent))
}

// LE COMPTEUR DES CODES DES FICHES CLIENTS (EXP58-Q2 ; migration `codes_des_clients`, en production depuis le 25/11/2026, 253 ;
// `CODES_DES_CLIENTS_PREVUS`, lib/codesDesClients.ts, levé le même jour). Le code d'une fiche est une colonne de `contacts`, déjà au plan (`select('*')` le porte) ; le
// compteur de chaque dossier, `contacts_numerotation`, a sa table, sans policy — comme `facture_numerotation`, la sauvegarde
// la lit vide, et la restauration n'y écrit rien : la garde des contacts reprend le compteur au plus haut des codes
// restaurés (RESTAU-Q3, `CODES_HORS_PERIMETRE`, lib/restaurationInterrompue.ts). Au plan derrière le drapeau, juste après les
// contacts : la lire avant la migration ferait échouer toute sauvegarde. sauvegardeCodesDesClients.test.ts l'éprouve.
/** Une table au plan, côté codes des fiches clients : toutes, sauf le compteur tant que sa migration n'est pas en base. */
export function auPlanDesCodesDesClients(table: string, prevus: boolean): boolean {
  return prevus || !TABLES_DES_CODES_DES_CLIENTS.includes(table)
}

/** Une table au plan AUJOURD'HUI : celles d'une migration préparée seulement son drapeau levé — les devis, les articles, les
 *  adresses de réception, les contacts, les paramètres de facturation, le journal des désignations, la caisse, la trace des
 *  droits. */
export function auPlanAujourdHui(table: string): boolean {
  return auPlan(table, DEVIS_EXPORTES) && auPlanDesArticles(table, ARTICLES_EXPORTES)
    && auPlanDesAdressesReception(table, ADRESSES_RECEPTION_EXPORTEES) && auPlanDesContacts(table, CONTACTS_EXPORTES)
    && auPlanDesParametresFacturation(table, PARAMETRES_FACTURATION_EXPORTES)
    && auPlanDuJournalDesDesignations(table, JUMELLE_INVERSEE_EXPORTEE)
    && auPlanDeLaCaisse(table, CAISSE_EXPORTEE)
    && auPlanDeLaTraceDesDroits(table, TRACE_DES_DROITS_PREVUE)
    && auPlanDesAdressesDesAccesRetires(table, ADRESSES_DES_ACCES_RETIRES_PREVUES)
    && auPlanDesOuverturesAttestees(table, OUVERTURES_ATTESTEES_PREVUES)
    && auPlanDesSituationsPubliees(table, SITUATIONS_PUBLIEES_EXPORTEES)
    && auPlanDesPrevisionsPubliees(table, PREVISIONS_PUBLIEES_PREVUES)
    && auPlanDeLaHausseDuChiffreDAffaires(table, HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE)
    && auPlanDesPaiementsAssuranceMaladie(table, PAIEMENTS_ASSURANCE_MALADIE_PREVUS)
    && auPlanDuFactureAssuranceMaladie(table, FACTURES_ASSURANCE_MALADIE_EN_BASE)
    && auPlanDeLAssociationAssuranceMaladie(table, ASSOCIATIONS_ASSURANCE_MALADIE_PREVUES)
    && auPlanDesRemplacementsAssuranceMaladie(table, REMPLACEMENT_DES_JOURNEES_PREVU)
    && auPlanDesConsommations(table, CONSOMMATION_TENUE_PAR_LA_FONCTION)
    && auPlanDesSauvegardesTelechargees(table, SAUVEGARDES_TELECHARGEES_PREVUES)
    && auPlanDesEnvoisDuJour(table, ENVOIS_RESERVES_EN_BASE)
    && auPlanDesPagesDuJour(table, PAGES_LUES_A_LA_RECEPTION_EN_BASE)
    && auPlanDesSaisies2035(table, SAISIES_2035_EN_BASE)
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
    && auPlanDesCopiesDesFichiers(table, COPIE_DES_FICHIERS_PREVUE)
    && auPlanDeLInventaire(table, INVENTAIRE_PREVU)
    && auPlanDesStocks(table, STOCKS_PREVUS)
    && auPlanDesSortiesDImmobilisations(table, SORTIE_D_IMMOBILISATION_PREVUE)
    && auPlanDesVehiculesAuReel(table, VEHICULES_AU_REEL_PREVUS)
    && auPlanDesPartsProfessionnelles(table, PART_PROFESSIONNELLE_DES_BIENS_PREVUE)
    && auPlanDesDeductionsDuMedecin(table, DEDUCTIONS_DU_MEDECIN_PREVUES)
    && auPlanDesCategoriesCouvertes(table, CATEGORIES_COUVERTES_PREVUES)
    && auPlanDesRecettesDAvantLaReprise(table, RECETTES_D_AVANT_LA_REPRISE_PREVUES)
    && auPlanDuRetraitDUnImport(table, RETRAIT_D_UN_IMPORT_PREVU)
    && auPlanDesNaturesDeRecette(table, NATURES_ET_SEUILS_PROPRES_PREVUS)
    && auPlanDesExercices(table, EXERCICES_DECALES_PREVUS)
    && auPlanDeLAffectation(table, AFFECTATION_PREVUE)
    && auPlanDesOptionsDesCabinets(table, OPTIONS_DES_CABINETS_EN_BASE)
    && auPlanDesEcrituresLibres(table, ECRITURES_LIBRES_PREVUES)
    && auPlanDesReglagesDExport(table, REGLAGES_D_EXPORT_PREVUS)
    && auPlanDuJournalDesExports(table, JOURNAL_DES_EXPORTS_PREVU)
    && auPlanDesCodesDesClients(table, CODES_DES_CLIENTS_PREVUS)
}

// L'EXEMPLAIRE D'UNE FACTURE (chantier EC-Q3, étape VF1a ; migration `exemplaires_des_factures`, en base et dans l'export
// depuis le 18/10/2026) : ni table, ni rang, ni chemin nouveaux — une COLONNE de plus sur une table au plan,
// `pieces.facture_id`, et sa clé vers `factures_emises`, sans action à la suppression (une facture validée ne se supprime
// qu'avec son dossier). Les factures précèdent déjà les pièces dans l'ordre de restauration, ce que la clé exige, et la
// sauvegarde recopie des lignes entières (`select('*')`) : une pièce désignée se réinsère désignée, par la porte que la
// garde ouvre au super-administrateur. La relation est déclarée ci-dessous à sa place ; elle quitterait le graphe du jour si
// `EXEMPLAIRES_DES_FACTURES_EXPORTES` (src/lib/exemplairesDesFactures.ts) était rebaissé, avant un retour arrière de la
// migration — sauvegardeRelations.test.ts juge ce graphe contre l'export. Levé, `liensPerdus` refuse avant toute écriture
// la sauvegarde d'une pièce désignée dont la facture manque. sauvegardeExemplaires.test.ts éprouve le graphe prévu et le
// graphe du jour, sous chaque état du drapeau.
export const RELATIONS_DES_EXEMPLAIRES: readonly Pick<Relation, 'enfant' | 'colonne'>[] = [{ enfant: 'pieces', colonne: 'facture_id' }]

/** Une relation au graphe, côté exemplaires : toutes, sauf la désignation tant que sa migration n'est pas exportée. */
export function auGrapheDesExemplaires(relation: Pick<Relation, 'enfant' | 'colonne'>, exemplairesExportes: boolean): boolean {
  return exemplairesExportes
    || !RELATIONS_DES_EXEMPLAIRES.some((r) => r.enfant === relation.enfant && r.colonne === relation.colonne)
}

// LA SOURCE D'UNE ÉCRITURE DE LA CAISSE (ligne 26.6, étape C2) : `ecritures_brouillon.operation_caisse_id`, une colonne de
// la migration `caisse` sur une table au plan. Sa relation ne vit au graphe que le drapeau levé (`CAISSE_EXPORTEE`) :
// avant, ni la colonne ni la table qu'elle pointe ne sont en base.
export const RELATIONS_DE_LA_CAISSE: readonly Pick<Relation, 'enfant' | 'colonne'>[] = [
  { enfant: 'ecritures_brouillon', colonne: 'operation_caisse_id' },
]

/** Une relation au graphe, côté caisse : toutes, sauf la source d'une écriture de la caisse tant que sa migration n'est
 *  pas exportée. */
export function auGrapheDeLaCaisse(relation: Pick<Relation, 'enfant' | 'colonne'>, caisseExportee: boolean): boolean {
  return caisseExportee
    || !RELATIONS_DE_LA_CAISSE.some((r) => r.enfant === relation.enfant && r.colonne === relation.colonne)
}

// LA SOURCE D'UNE ÉCRITURE D'INVENTAIRE (ligne 35, INV2) : `ecritures_brouillon.operation_inventaire_id`, une colonne de la
// migration `operations_d_inventaire` sur une table au plan. Sa relation ne vit au graphe que le drapeau levé
// (`INVENTAIRE_PREVU`) : avant, ni la colonne ni la table qu'elle pointe ne sont en base.
export const RELATIONS_DE_L_INVENTAIRE: readonly Pick<Relation, 'enfant' | 'colonne'>[] = [
  { enfant: 'ecritures_brouillon', colonne: 'operation_inventaire_id' },
]

/** Une relation au graphe, côté inventaire : toutes, sauf la source d'une écriture d'inventaire tant que sa migration n'est
 *  pas en base. */
export function auGrapheDeLInventaire(relation: Pick<Relation, 'enfant' | 'colonne'>, inventairePrevu: boolean): boolean {
  return inventairePrevu
    || !RELATIONS_DE_L_INVENTAIRE.some((r) => r.enfant === relation.enfant && r.colonne === relation.colonne)
}

// L'ENVOI D'UN DEVIS PAR E-MAIL (espace client, étape P6c1 ; migration `envoi_des_devis`, préparée, PAS APPLIQUÉE) : ni
// table, ni rang, ni chemin nouveaux — une COLONNE sur une table au plan, `emails_envoyes.devis_id`, et sa clé vers `devis`,
// à nul à la suppression du devis (le journal d'un envoi survit à ce qu'il a envoyé, comme `facture_id`). Le patron de la
// source d'une écriture de la caisse : la relation ne vit au graphe du jour que le drapeau levé (`ENVOI_DES_DEVIS_PREVU`,
// src/lib/devis.ts) — avant, ni la colonne ni, tant que `DEVIS_EXPORTES` est baissé, la table qu'elle pointe ne sont en
// base ; il ne se lève qu'avec ou après celui des devis. La sauvegarde recopie des lignes entières (`select('*')`) : une
// ligne « devis » se réinsère avec son devis, que l'ordre de restauration écrit AVANT le journal des e-mails ; un devis
// absent de la sauvegarde laisse un lien que la restauration peut effacer (`liensPerdus`), comme une facture absente.
// sauvegardeEnvoiDesDevis.test.ts éprouve le graphe prévu et celui du jour, sous chaque état du drapeau.
export const RELATIONS_DE_L_ENVOI_DES_DEVIS: readonly Pick<Relation, 'enfant' | 'colonne'>[] = [
  { enfant: 'emails_envoyes', colonne: 'devis_id' },
]

/** Une relation au graphe, côté envoi des devis : toutes, sauf le devis envoyé tant que sa migration n'est pas exportée. */
export function auGrapheDeLEnvoiDesDevis(relation: Pick<Relation, 'enfant' | 'colonne'>, envoiDesDevisPrevu: boolean): boolean {
  return envoiDesDevisPrevu
    || !RELATIONS_DE_L_ENVOI_DES_DEVIS.some((r) => r.enfant === relation.enfant && r.colonne === relation.colonne)
}

// L'ACOMPTE D'UN DEVIS (étape P5b2 ; migration `acomptes_des_devis`, préparée, PAS APPLIQUÉE) : ni table, ni rang, ni chemin
// nouveaux — trois colonnes sans relation (`factures_emises.acompte`, `date_versement_acompte`, `devis_factures.role`), que
// la sauvegarde recopie avec leurs lignes (`select('*')`), et une COLONNE qui pointe une table au plan :
// `facture_lignes.reprise_facture_id`, la facture d'acompte validée qu'une ligne de la facture finale reprend, SANS ACTION à
// la suppression (une facture validée ne part qu'avec son dossier, qui emporte la ligne qui la reprend). Les factures se
// restaurent avant leurs lignes : aucune seconde passe. Le patron du devis envoyé : la relation ne vit au graphe du jour que
// le drapeau levé (`ACOMPTES_PREVUS`, src/lib/devis.ts). sauvegardeAcomptesDesDevis.test.ts éprouve les deux états.
export const RELATIONS_DES_ACOMPTES: readonly Pick<Relation, 'enfant' | 'colonne'>[] = [
  { enfant: 'facture_lignes', colonne: 'reprise_facture_id' },
]

/** Une relation au graphe, côté acomptes : toutes, sauf la reprise d'un acompte tant que sa migration n'est pas exportée. */
export function auGrapheDesAcomptes(relation: Pick<Relation, 'enfant' | 'colonne'>, acomptesPrevus: boolean): boolean {
  return acomptesPrevus || !RELATIONS_DES_ACOMPTES.some((r) => r.enfant === relation.enfant && r.colonne === relation.colonne)
}

// Le graphe complet des dépendances entre tables du schéma `public`. Les relations vers `auth.users`
// sont volontairement absentes : cette table n'appartient pas à l'application, elle n'est ni
// sauvegardée ni restaurée par ce chemin, et l'y faire figurer donnerait l'illusion du contraire.
export const RELATIONS_PREVUES: readonly Relation[] = [
  { enfant: 'a_nouveaux', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'agent_conversations', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'cabinet_admins', parent: 'cabinets', colonne: 'cabinet_id', aLaSuppression: 'bloque' },
  // La désignation du dossier du cabinet (LM1) : `auGrapheDuDossierDuCabinet`, et aucun ordre (`violationsOrdre`).
  { enfant: 'cabinets', parent: 'dossiers', colonne: 'dossier_du_cabinet', aLaSuppression: 'met_a_null' },
  { enfant: 'categories', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'comptes_bancaires', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'comptes_courants_associes', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'connexions_bancaires', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'connexions_plateformes', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // Le journal de consommation de l'assistant (ASSIST-Q1) : une table du cabinet, hors de l'export d'un dossier.
  { enfant: 'consommations_de_l_assistant', parent: 'cabinets', colonne: 'cabinet_id', aLaSuppression: 'cascade' },
  { enfant: 'consommations_de_l_assistant', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'met_a_null' },
  { enfant: 'controles_releves_bancaires', parent: 'comptes_bancaires', colonne: 'compte_bancaire_id', aLaSuppression: 'bloque' },
  { enfant: 'controles_releves_bancaires', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'cotisations_declarees', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'declarations_ereporting', parent: 'declarations_ereporting', colonne: 'remplace_id', aLaSuppression: 'bloque' },
  { enfant: 'declarations_ereporting', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'declarations_ereporting', parent: 'regimes_ereporting', colonne: 'regime_id', aLaSuppression: 'bloque' },
  { enfant: 'declarations_ereporting_sources', parent: 'declarations_ereporting', colonne: 'declaration_id', aLaSuppression: 'cascade' },
  { enfant: 'declarations_ereporting_sources', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'declarations_tva', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'devis', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'devis_factures', parent: 'devis', colonne: 'devis_id', aLaSuppression: 'cascade' },
  { enfant: 'devis_factures', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'devis_factures', parent: 'factures_emises', colonne: 'facture_id', aLaSuppression: 'cascade' },
  { enfant: 'devis_numerotation', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'documents_divers', parent: 'cotisations_declarees', colonne: 'attached_to_cotisation_id', aLaSuppression: 'met_a_null' },
  { enfant: 'documents_divers', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'documents_divers', parent: 'sous_dossiers', colonne: 'sous_dossier_id', aLaSuppression: 'bloque' },
  { enfant: 'dossier_assignations', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'dossier_permanent', parent: 'dossier_permanent', colonne: 'remplace_id', aLaSuppression: 'bloque' },
  { enfant: 'dossier_permanent', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'dossiers', parent: 'cabinets', colonne: 'cabinet_id', aLaSuppression: 'bloque' },
  // L'ouverture éclatée (ligne 26.6, MCB5g ; migration `ouverture_eclatee_par_compte`, en production depuis le 27/11/2026, 258) :
  // le compte bancaire dont une écriture du 1er janvier ouvre le 512, sans action à la suppression — un compte qui la porte ne
  // se retire pas, et le lien n'est pas sacrifiable : sans lui, l'écriture perdrait sa source. Le parent est la table des
  // comptes bancaires : la relation ne vit au graphe du jour que `COMPTES_BANCAIRES_PREVUS` levé (`auGrapheDesComptesBancaires`),
  // avec la migration de l'ouverture éclatée — la table des comptes, elle, est au plan depuis le 12/11/2026
  // (`COMPTES_BANCAIRES_EN_BASE`). Les comptes précèdent déjà le brouillon dans l'ordre de restauration.
  { enfant: 'ecritures_brouillon', parent: 'comptes_bancaires', colonne: 'ouverture_compte_bancaire_id', aLaSuppression: 'bloque' },
  // Le solde d'ouverture d'un compte ajouté (BANQUE-NEUF-Q1 (A), la préparée n° 69) : le compte dont la ligne ouvre la banque,
  // sans action à la suppression, au graphe du jour sous `SOLDE_D_OUVERTURE_PREVU` seulement (`auGrapheDuSoldeDOuverture`).
  { enfant: 'ecritures_brouillon', parent: 'comptes_bancaires', colonne: 'compte_bancaire_ajoute_id', aLaSuppression: 'bloque' },
  { enfant: 'ecritures_brouillon', parent: 'cotisations_declarees', colonne: 'cotisation_id', aLaSuppression: 'cascade' },
  { enfant: 'ecritures_brouillon', parent: 'declarations_tva', colonne: 'declaration_tva_id', aLaSuppression: 'bloque' },
  { enfant: 'ecritures_brouillon', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // La vente facturée (chantier EC-Q3, étapes VF2 et VF4 ; migration `source_de_la_vente`) : l'encaissement ou la facture
  // source qu'une écriture porte, sans action à la suppression. Les encaissements et les factures précèdent déjà le
  // brouillon dans l'ordre de restauration, ce que les clés exigent ; sauvegardeVenteFacturee.test.ts l'éprouve.
  { enfant: 'ecritures_brouillon', parent: 'encaissements_factures', colonne: 'encaissement_id', aLaSuppression: 'bloque' },
  { enfant: 'ecritures_brouillon', parent: 'factures_emises', colonne: 'facture_id', aLaSuppression: 'bloque' },
  { enfant: 'ecritures_brouillon', parent: 'immobilisations', colonne: 'immobilisation_id', aLaSuppression: 'bloque' },
  { enfant: 'ecritures_brouillon', parent: 'lignes_bancaires', colonne: 'ligne_bancaire_id', aLaSuppression: 'met_a_null' },
  { enfant: 'ecritures_brouillon', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'met_a_null' },
  { enfant: 'ecritures_brouillon', parent: 'vehicules', colonne: 'vehicule_id', aLaSuppression: 'bloque' },
  { enfant: 'emails_envoyes', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'emails_envoyes', parent: 'factures_emises', colonne: 'facture_id', aLaSuppression: 'met_a_null' },
  // Le devis envoyé (étape P6c1, migration `envoi_des_devis`, préparée), à nul comme la facture envoyée.
  { enfant: 'emails_envoyes', parent: 'devis', colonne: 'devis_id', aLaSuppression: 'met_a_null' },
  { enfant: 'emprunts', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'encaissements_factures', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'encaissements_factures', parent: 'encaissements_factures', colonne: 'annule_id', aLaSuppression: 'bloque' },
  { enfant: 'encaissements_factures', parent: 'factures_emises', colonne: 'facture_id', aLaSuppression: 'cascade' },
  { enfant: 'encaissements_factures', parent: 'lignes_bancaires', colonne: 'ligne_bancaire_id', aLaSuppression: 'bloque' },
  { enfant: 'encaissements_factures_taux', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'encaissements_factures_taux', parent: 'encaissements_factures', colonne: 'encaissement_id', aLaSuppression: 'cascade' },
  { enfant: 'exercices_clotures', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'exercices_valides', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'facture_lignes', parent: 'factures_emises', colonne: 'facture_id', aLaSuppression: 'cascade' },
  // La facture d'acompte qu'une ligne reprend (migration acomptes_des_devis, préparée) : sans action — elle est validée.
  { enfant: 'facture_lignes', parent: 'factures_emises', colonne: 'reprise_facture_id', aLaSuppression: 'bloque' },
  { enfant: 'facture_numerotation', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'facture_superpdp_events', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'facture_superpdp_events', parent: 'factures_emises', colonne: 'facture_id', aLaSuppression: 'cascade' },
  { enfant: 'factures_emises', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'factures_emises', parent: 'factures_emises', colonne: 'facture_origine_id', aLaSuppression: 'bloque' },
  { enfant: 'immobilisations', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'immobilisations', parent: 'natures_immobilisation', colonne: 'nature_id', aLaSuppression: 'bloque' },
  { enfant: 'immobilisations', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'met_a_null' },
  { enfant: 'informations_dossier', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'justificatifs_proposes', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'justificatifs_proposes', parent: 'lignes_bancaires', colonne: 'ligne_bancaire_id', aLaSuppression: 'cascade' },
  { enfant: 'justificatifs_proposes', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'cascade' },
  { enfant: 'lettrages_manuels', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'lettrages_manuels', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'met_a_null' },
  { enfant: 'lignes_bancaires', parent: 'categories', colonne: 'categorie_id', aLaSuppression: 'bloque' },
  { enfant: 'lignes_bancaires', parent: 'comptes_bancaires', colonne: 'compte_bancaire_id', aLaSuppression: 'bloque' },
  { enfant: 'lignes_bancaires', parent: 'cotisations_declarees', colonne: 'cotisation_id', aLaSuppression: 'met_a_null' },
  { enfant: 'lignes_bancaires', parent: 'declarations_tva', colonne: 'declaration_tva_id', aLaSuppression: 'bloque' },
  { enfant: 'lignes_bancaires', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'lignes_bancaires', parent: 'emprunts', colonne: 'emprunt_id', aLaSuppression: 'bloque' },
  { enfant: 'lignes_bancaires', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'met_a_null' },
  { enfant: 'memberships', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'originaux_liberes', parent: 'cabinets', colonne: 'cabinet_id', aLaSuppression: 'cascade' },
  { enfant: 'copies_des_fichiers', parent: 'cabinets', colonne: 'cabinet_id', aLaSuppression: 'cascade' },
  { enfant: 'options_des_cabinets', parent: 'cabinets', colonne: 'cabinet_id', aLaSuppression: 'cascade' },
  { enfant: 'plan_comptable_cabinet', parent: 'cabinets', colonne: 'cabinet_id', aLaSuppression: 'cascade' },
  { enfant: 'plan_comptable_cabinet', parent: 'roles_comptables', colonne: 'role', aLaSuppression: 'bloque' },
  { enfant: 'trace_des_droits', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'adresses_des_acces_retires', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'auteurs_des_ouvertures', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'situations_publiees', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'situations_publiees', parent: 'situations_publiees', colonne: 'remplace_id', aLaSuppression: 'bloque' },
  // La prévision de trésorerie publiée (C8-Q2, préparée) : son dossier, et la chaîne de ses remplacements et retraits.
  { enfant: 'previsions_publiees', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'previsions_publiees', parent: 'previsions_publiees', colonne: 'remplace_id', aLaSuppression: 'bloque' },
  // L'alerte de hausse du chiffre d'affaires (préparée) : le seuil et les marques de son dossier.
  { enfant: 'seuils_du_chiffre_d_affaires', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'hausses_vues_avec_le_client', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // Les réglages de l'export vers un logiciel comptable (EXP-Q4, préparée) : ceux de son dossier.
  { enfant: 'reglages_d_export', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // Le journal des exports vers un logiciel comptable (EXP-Q3 (A), préparée) : les exports notés de son dossier.
  { enfant: 'exports_vers_un_logiciel', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // Les paiements de l'assurance maladie (NOE3, en production) : l'import et ses paiements, à leur dossier ; le paiement à son
  // import, en cascade (sa garde le tient dans le dossier de son import).
  { enfant: 'imports_assurance_maladie', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'paiements_assurance_maladie', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'paiements_assurance_maladie', parent: 'imports_assurance_maladie', colonne: 'import_id', aLaSuppression: 'cascade' },
  // La trace des paiements remplacés (NOE4R-Q2, en production depuis le 29/11/2026) : à son dossier, en cascade ; ses deux imports, sans clé étrangère.
  { enfant: 'remplacements_assurance_maladie', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // L'association d'un paiement à son crédit (NOE5, en production) : au dossier et au mouvement, en cascade ; au paiement, sans
  // action (elle retient le retrait de son import).
  { enfant: 'paiements_assurance_maladie_mouvements', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'paiements_assurance_maladie_mouvements', parent: 'paiements_assurance_maladie', colonne: 'paiement_id', aLaSuppression: 'bloque' },
  { enfant: 'paiements_assurance_maladie_mouvements', parent: 'lignes_bancaires', colonne: 'ligne_bancaire_id', aLaSuppression: 'cascade' },
  // Le facturé à l'assurance maladie (BOR3, en production) : la clé, l'import, ses totaux et ses empreintes, à leur dossier ; le
  // total et l'empreinte à leur import, en cascade (leur garde les tient dans le dossier de leur import).
  { enfant: 'cles_des_lots_teletransmission', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'imports_factures_assurance_maladie', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'factures_assurance_maladie', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'factures_assurance_maladie', parent: 'imports_factures_assurance_maladie', colonne: 'import_id', aLaSuppression: 'cascade' },
  { enfant: 'lots_teletransmission_importes', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'lots_teletransmission_importes', parent: 'imports_factures_assurance_maladie', colonne: 'import_id', aLaSuppression: 'cascade' },
  { enfant: 'saisies_2035', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'saisies_2035e', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // Les sauvegardes téléchargées (SAUVQ1-Q1) : une table du cabinet, hors de l'export d'un dossier.
  { enfant: 'sauvegardes_telechargees', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // Les réservations des pièces jointes reçues (EDGE-Q2, en production depuis le 03/12/2026, 282) : elles partent avec leur dossier.
  { enfant: 'receptions_reservees', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // Les deux compteurs du jour (MAIL-PLAFOND-Q1, 321 ; EXTRACT-PAGES-Q1, 322) : ils partent avec leur dossier.
  { enfant: 'envois_du_jour', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'pages_du_jour', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'exercices', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'imports_factures', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'factures_importees', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'factures_importees', parent: 'factures_emises', colonne: 'facture_id', aLaSuppression: 'cascade' },
  { enfant: 'factures_importees', parent: 'imports_factures', colonne: 'import_id', aLaSuppression: 'bloque' },
  { enfant: 'factures_importees', parent: 'factures_emises', colonne: 'origine_id', aLaSuppression: 'bloque' },
  { enfant: 'pieces_des_factures_reprises', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'pieces_des_factures_reprises', parent: 'factures_importees', colonne: 'facture_id', aLaSuppression: 'cascade' },
  { enfant: 'pieces_des_factures_reprises', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'cascade' },
  { enfant: 'modeles_numerotation', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'continuite_des_series', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'debuts_d_activite', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'parametres_des_cotisations', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'mouvements_cca', parent: 'comptes_courants_associes', colonne: 'compte_id', aLaSuppression: 'cascade' },
  { enfant: 'natures_immobilisation', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'notes_internes', parent: 'documents_divers', colonne: 'document_id', aLaSuppression: 'cascade' },
  { enfant: 'notes_internes', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'notes_internes', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'cascade' },
  { enfant: 'packs', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'piece_commentaires', parent: 'documents_divers', colonne: 'document_id', aLaSuppression: 'cascade' },
  { enfant: 'piece_commentaires', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'piece_commentaires', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'cascade' },
  { enfant: 'piece_textes_ocr', parent: 'documents_divers', colonne: 'document_id', aLaSuppression: 'cascade' },
  { enfant: 'piece_textes_ocr', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'piece_textes_ocr', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'cascade' },
  { enfant: 'pieces', parent: 'categories', colonne: 'categorie_id', aLaSuppression: 'bloque' },
  { enfant: 'pieces', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'pieces', parent: 'sous_dossiers', colonne: 'sous_dossier_id', aLaSuppression: 'met_a_null' },
  { enfant: 'pieces_ecartees_ereporting', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'pieces_ecartees_ereporting', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'cascade' },
  { enfant: 'pieces_hors_de_france', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'pieces_hors_de_france', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'cascade' },
  { enfant: 'pieces_hors_de_france', parent: 'pieces_hors_de_france', colonne: 'remplace_id', aLaSuppression: 'bloque' },
  { enfant: 'pieces_hors_de_france_taux', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'pieces_hors_de_france_taux', parent: 'pieces_hors_de_france', colonne: 'fiche_id', aLaSuppression: 'cascade' },
  { enfant: 'plan_comptable_dossier', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'plan_comptable_dossier', parent: 'roles_comptables', colonne: 'role', aLaSuppression: 'bloque' },
  { enfant: 'precisions_mouvements', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'precisions_mouvements', parent: 'lignes_bancaires', colonne: 'ligne_bancaire_id', aLaSuppression: 'cascade' },
  { enfant: 'previsionnels_bancaires', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'references_annuelles', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'references_postes_annuels', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'regimes_ereporting', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'reglements_groupes', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'reglements_groupes', parent: 'lignes_bancaires', colonne: 'ligne_bancaire_id', aLaSuppression: 'cascade' },
  { enfant: 'reglements_groupes', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'met_a_null' },
  { enfant: 'regles_affectation_bancaire', parent: 'categories', colonne: 'categorie_id', aLaSuppression: 'bloque' },
  { enfant: 'regles_affectation_bancaire', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'regles_bancaires_ignorees', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'revision_justifications', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'revision_justifications', parent: 'revision_justifications', colonne: 'remplace_id', aLaSuppression: 'bloque' },
  { enfant: 'revision_justifications', parent: 'revision_justifications', colonne: 'reprise_de', aLaSuppression: 'bloque' },
  { enfant: 'revision_preuves', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'revision_preuves', parent: 'revision_justifications', colonne: 'justification_id', aLaSuppression: 'cascade' },
  { enfant: 'revision_conclusions', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'revision_conclusions', parent: 'revision_conclusions', colonne: 'remplace_id', aLaSuppression: 'bloque' },
  { enfant: 'revision_notes', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'revision_revues', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'revision_revues', parent: 'revision_conclusions', colonne: 'conclusion_id', aLaSuppression: 'bloque' },
  { enfant: 'revision_seuils', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'revision_seuils', parent: 'revision_seuils', colonne: 'remplace_id', aLaSuppression: 'bloque' },
  { enfant: 'revision_explications', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'revision_explications', parent: 'revision_explications', colonne: 'remplace_id', aLaSuppression: 'bloque' },
  { enfant: 'soldes_reportes', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'sous_dossiers', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'statuts_factures_recus', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'statuts_factures_recus', parent: 'factures_emises', colonne: 'facture_id', aLaSuppression: 'bloque' },
  { enfant: 'superpdp_credentials', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'supplements', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'supplements', parent: 'factures_emises', colonne: 'facture_id', aLaSuppression: 'met_a_null' },
  { enfant: 'tiers_categories', parent: 'categories', colonne: 'categorie_id', aLaSuppression: 'bloque' },
  { enfant: 'tiers_categories', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'tiers_categories_cabinet', parent: 'cabinets', colonne: 'cabinet_id', aLaSuppression: 'bloque' },
  { enfant: 'tiers_categories_cabinet', parent: 'categories', colonne: 'categorie_id', aLaSuppression: 'cascade' },
  { enfant: 'transmissions_encaissements', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'transmissions_encaissements', parent: 'encaissements_factures', colonne: 'encaissement_id', aLaSuppression: 'bloque' },
  { enfant: 'transmissions_encaissements', parent: 'factures_emises', colonne: 'facture_id', aLaSuppression: 'bloque' },
  { enfant: 'transmissions_factures', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'transmissions_factures', parent: 'factures_emises', colonne: 'facture_id', aLaSuppression: 'cascade' },
  { enfant: 'vehicules', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'ventilations_bancaires', parent: 'categories', colonne: 'categorie_id', aLaSuppression: 'bloque' },
  { enfant: 'ventilations_bancaires', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'ventilations_bancaires', parent: 'lignes_bancaires', colonne: 'ligne_bancaire_id', aLaSuppression: 'cascade' },
  { enfant: 'volet_social_pamc', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // Les pièces jointes écartées à la réception par e-mail (ligne 22.7) : seulement leur dossier.
  { enfant: 'pieces_jointes_ecartees', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // Les articles (espace client, étape A1) : seulement leur dossier, jusqu'à l'étape A7.
  { enfant: 'articles', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // Les adresses de réception (espace client, étape A6a) : leur dossier, et la version qu'une adresse remplace.
  { enfant: 'adresses_reception', parent: 'adresses_reception', colonne: 'remplace_id', aLaSuppression: 'bloque' },
  { enfant: 'adresses_reception', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // Les contacts (espace client, étape A4a) : seulement leur dossier — une facture n'en garde que la copie.
  { enfant: 'contacts', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // Le compteur des codes des fiches (EXP58-Q2, préparée) : une ligne par dossier.
  { enfant: 'contacts_numerotation', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // Les paramètres de facturation (espace client, étape A5a) : leur dossier, et la version qu'une version remplace.
  { enfant: 'parametres_facturation', parent: 'parametres_facturation', colonne: 'remplace_id', aLaSuppression: 'bloque' },
  { enfant: 'parametres_facturation', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // L'exemplaire d'une facture (chantier EC-Q3, étape VF1a) : la facture émise validée dont la pièce est un exemplaire.
  { enfant: 'pieces', parent: 'factures_emises', colonne: 'facture_id', aLaSuppression: 'bloque' },
  // Le journal des désignations (chantier EC-Q3, étape VF6b) : son dossier et sa pièce, en cascade — une ligne ne part
  // qu'avec eux —, et la facture d'une désignation ou de son retrait, sans action (une facture validée ne se supprime
  // qu'avec son dossier).
  { enfant: 'designations_des_pieces', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'designations_des_pieces', parent: 'factures_emises', colonne: 'facture_id', aLaSuppression: 'bloque' },
  { enfant: 'designations_des_pieces', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'cascade' },
  // La caisse (ligne 26.6, étape C2) : son dossier, en cascade ; la catégorie d'une recette, sans action ; la pièce d'un
  // paiement, `on delete restrict` (une pièce qu'un paiement cite ne se supprime plus) ; l'opération remplacée, sans
  // action ; et la source d'une écriture de la caisse, en cascade.
  { enfant: 'operations_caisse', parent: 'categories', colonne: 'categorie_id', aLaSuppression: 'bloque' },
  { enfant: 'operations_caisse', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'operations_caisse', parent: 'operations_caisse', colonne: 'remplace_id', aLaSuppression: 'bloque' },
  { enfant: 'operations_caisse', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'bloque' },
  { enfant: 'ecritures_brouillon', parent: 'operations_caisse', colonne: 'operation_caisse_id', aLaSuppression: 'cascade' },
  { enfant: 'operations_inventaire', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'operations_inventaire', parent: 'pieces', colonne: 'piece_citee_id', aLaSuppression: 'bloque' },
  { enfant: 'ecritures_brouillon', parent: 'operations_inventaire', colonne: 'operation_inventaire_id', aLaSuppression: 'bloque' },
  // Les provisions (ligne 35, INV4) : le dossier en cascade ; la facture émise dépréciée et la pièce citée, sans action ; et
  // l'évaluation d'une provision, une opération d'inventaire qui la cite sans action (la provision évaluée ne part plus).
  { enfant: 'provisions', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'provisions', parent: 'factures_emises', colonne: 'facture_id', aLaSuppression: 'bloque' },
  { enfant: 'provisions', parent: 'pieces', colonne: 'piece_citee_id', aLaSuppression: 'bloque' },
  { enfant: 'operations_inventaire', parent: 'provisions', colonne: 'provision_id', aLaSuppression: 'bloque' },
  // Les déclarations d'inventaire (ligne 35, INV3) : le dossier en cascade, et rien d'autre.
  { enfant: 'inventaires_declares', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // Les lettres de mission (ligne 47, LM4) : le dossier du cabinet, en cascade ; le reste sans action.
  { enfant: 'modeles_lettre_de_mission', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'modeles_lettre_de_mission', parent: 'modeles_lettre_de_mission', colonne: 'remplace_id', aLaSuppression: 'bloque' },
  { enfant: 'lettres_de_mission', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'paquets_d_archive_telecharges', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'conservations_des_dossiers', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'lettres_de_mission', parent: 'modeles_lettre_de_mission', colonne: 'modele_id', aLaSuppression: 'bloque' },
  { enfant: 'lettres_de_mission', parent: 'lettres_de_mission', colonne: 'remplace_id', aLaSuppression: 'bloque' },
  { enfant: 'lettres_de_mission', parent: 'documents_divers', colonne: 'document_signe_id', aLaSuppression: 'bloque' },
  { enfant: 'honoraires_factures', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'honoraires_factures', parent: 'factures_emises', colonne: 'facture_id', aLaSuppression: 'cascade' },
  { enfant: 'honoraires_factures', parent: 'lettres_de_mission', colonne: 'lettre_id', aLaSuppression: 'bloque' },
  // Le dépôt des factures d'honoraires (LM8) : le dossier du cabinet, en cascade ; la facture, sans action.
  { enfant: 'honoraires_deposes', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'honoraires_deposes', parent: 'factures_emises', colonne: 'facture_id', aLaSuppression: 'bloque' },
  // Les documents et les demandes du cabinet (B2) : le dossier en cascade ; le document d'une lecture et la demande d'une
  // réponse ou d'une relance en cascade ; le dépôt qu'une réponse cite, mis à nul ; l'e-mail d'une relance, sans action.
  { enfant: 'documents_cabinet', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'lectures_documents', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'lectures_documents', parent: 'documents_cabinet', colonne: 'document_id', aLaSuppression: 'cascade' },
  { enfant: 'demandes_cabinet', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'demandes_reponses', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'demandes_reponses', parent: 'demandes_cabinet', colonne: 'demande_id', aLaSuppression: 'cascade' },
  { enfant: 'demandes_reponses', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'met_a_null' },
  { enfant: 'demandes_reponses', parent: 'documents_divers', colonne: 'document_id', aLaSuppression: 'met_a_null' },
  { enfant: 'relances_demandes', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'relances_demandes', parent: 'demandes_cabinet', colonne: 'demande_id', aLaSuppression: 'cascade' },
  { enfant: 'relances_demandes', parent: 'emails_envoyes', colonne: 'email_id', aLaSuppression: 'bloque' },
  // Les achats du client (B4) : la pièce et le dossier en cascade.
  { enfant: 'paiements_declares', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'paiements_declares', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'cascade' },
  { enfant: 'pieces_vues', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'pieces_vues', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'cascade' },
  // Les notes de frais (B7) : le dossier en cascade, le justificatif sans action.
  { enfant: 'notes_de_frais', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'notes_de_frais', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'bloque' },
  // Les stocks de clôture (ligne 36, LIA2 ; migration `stocks_de_cloture`, préparée) : la feuille citée sans action (une
  // pièce citée ne se supprime pas), et la ligne du brouillon vers son stock, sans action non plus.
  { enfant: 'stocks_de_cloture', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'stocks_de_cloture', parent: 'pieces', colonne: 'piece_citee_id', aLaSuppression: 'bloque' },
  { enfant: 'ecritures_brouillon', parent: 'stocks_de_cloture', colonne: 'stock_de_cloture_id', aLaSuppression: 'bloque' },
  // Les sorties du registre (conception 63 ; migration `sorties_d_immobilisations`, préparée) : le dossier et le bien, en cascade.
  { enfant: 'sorties_d_immobilisations', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'sorties_d_immobilisations', parent: 'immobilisations', colonne: 'immobilisation_id', aLaSuppression: 'cascade' },
  // L'écriture d'une sortie (SORTIE4 ; migration n° 30, préparée) : la ligne du brouillon vers sa sortie, en cascade.
  { enfant: 'ecritures_brouillon', parent: 'sorties_d_immobilisations', colonne: 'sortie_id', aLaSuppression: 'cascade' },
  // Les véhicules aux frais réels (conception 65 ; migration `vehicules_au_reel`, préparée) : le dossier et le bien, en cascade.
  { enfant: 'vehicules_au_reel', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'vehicules_au_reel', parent: 'immobilisations', colonne: 'immobilisation_id', aLaSuppression: 'cascade' },
  // Les parts professionnelles des biens (conception 71 ; migration `part_professionnelle_des_biens`, préparée) : le dossier et le
  // bien, en cascade.
  { enfant: 'parts_professionnelles_des_biens', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'parts_professionnelles_des_biens', parent: 'immobilisations', colonne: 'immobilisation_id', aLaSuppression: 'cascade' },
  // Les déductions du médecin conventionné (conception 67 ; migration `deductions_du_medecin`, préparée) : le dossier, en cascade.
  { enfant: 'deductions_du_medecin', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // Les catégories couvertes par les 2 % (conception 67, MEDS3 ; migration `categories_couvertes_par_les_2_pourcent`, préparée) :
  // le dossier et la catégorie marquée, en cascade.
  { enfant: 'categories_couvertes_par_les_2_pourcent', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'categories_couvertes_par_les_2_pourcent', parent: 'categories', colonne: 'categorie_id', aLaSuppression: 'cascade' },
  // Les recettes d'avant la reprise (SORTIE151-Q1 (A) ; migration `recettes_d_avant_la_reprise`, préparée) : le dossier, en cascade.
  { enfant: 'recettes_d_avant_la_reprise', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // La trace des imports retirés (IMPORT-COMPTE-Q1 (A) ; migration `retrait_d_un_import_de_releve`, préparée) : le dossier, en cascade.
  { enfant: 'retraits_d_imports_de_releve', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  // La case « profession à seuils propres » et les natures de recette (TVA4-Q1 (A), TVA3-Q1 (A) ; migration
  // `natures_de_recette_et_seuils_propres`, préparée) : le dossier, et la catégorie d'une nature, en cascade.
  { enfant: 'professions_a_seuils_propres', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'natures_de_recette_pour_la_franchise', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'natures_de_recette_pour_la_franchise', parent: 'categories', colonne: 'categorie_id', aLaSuppression: 'cascade' },
  // L'affectation du résultat (lignes 33 et 45, AFF2 ; migration `affectation_du_resultat`, préparée) : la décision et sa
  // répartition partent avec leur dossier ; la ligne du brouillon vers sa décision, sans action.
  { enfant: 'affectations_du_resultat', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'lignes_d_affectation', parent: 'affectations_du_resultat', colonne: 'affectation_id', aLaSuppression: 'cascade' },
  { enfant: 'lignes_d_affectation', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'ecritures_brouillon', parent: 'affectations_du_resultat', colonne: 'affectation_id', aLaSuppression: 'bloque' },
  // Les écritures libres de l'expert-comptable (ligne 26.9, EL2 ; migration `ecritures_libres`, préparée) : l'écriture part avec
  // son dossier ; la pièce qu'elle cite, sans action ; la ligne du brouillon vers son écriture, sans action.
  { enfant: 'ecritures_libres', parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
  { enfant: 'ecritures_libres', parent: 'pieces', colonne: 'piece_citee_id', aLaSuppression: 'bloque' },
  { enfant: 'ecritures_brouillon', parent: 'ecritures_libres', colonne: 'ecriture_libre_id', aLaSuppression: 'bloque' },
  // La contre-passation d'une écriture libre (EL7 ; migration `contre_passation_des_ecritures_libres`, préparée) : l'écriture
  // qu'elle contre-passe, de la même table, sans action (par vagues à la restauration).
  { enfant: 'ecritures_libres', parent: 'ecritures_libres', colonne: 'contre_passe_id', aLaSuppression: 'bloque' },
]

// Le graphe tel que la base l'a AUJOURD'HUI : sans les relations des devis, des articles, des adresses de réception, des
// contacts, des paramètres de facturation ni du journal des désignations tant que leurs migrations ne sont pas exportées,
// ni celle de l'exemplaire d'une facture, ni celle du devis envoyé, tant que la leur ne l'est pas.
export const RELATIONS: readonly Relation[] = RELATIONS_PREVUES
  .filter((r) => auPlanAujourdHui(r.enfant) && auGrapheDesExemplaires(r, EXEMPLAIRES_DES_FACTURES_EXPORTES)
    && auGrapheDeLaCaisse(r, CAISSE_EXPORTEE) && auGrapheDeLEnvoiDesDevis(r, ENVOI_DES_DEVIS_PREVU)
    && auGrapheDesAcomptes(r, ACOMPTES_PREVUS) && auGrapheDuDossierDuCabinet(r, DOSSIER_DU_CABINET_PREVU)
    && auGrapheDesComptesBancaires(r, COMPTES_BANCAIRES_EN_BASE, COMPTES_BANCAIRES_PREVUS)
    && auGrapheDeLInventaire(r, INVENTAIRE_PREVU)
    && auGrapheDesStocks(r, STOCKS_PREVUS)
    && auGrapheDeLAffectation(r, AFFECTATION_PREVUE)
    && auGrapheDesEcrituresLibres(r, ECRITURES_LIBRES_PREVUES)
    && auGrapheDeLaContrePassation(r, CONTRE_PASSATION_DES_ECRITURES_LIBRES_PREVUE)
    && auGrapheDesEcrituresDesSorties(r, ECRITURES_DES_SORTIES_PREVUES)
    && auGrapheDuSoldeDOuverture(r, SOLDE_D_OUVERTURE_PREVU))

// Les liens qu'une GARDE tient, et non une clé étrangère (ligne 41, étape R1, migration revision_des_soldes). Une preuve
// de la révision cite une pièce ou un document de son dossier : la garde `garder_revision_preuve` le vérifie à
// l'insertion, et `garder_source_citee` refuse ensuite de supprimer ou de déplacer la source — une règle que le cabinet
// peut encore changer (hypothèse Q8), d'où une fonction plutôt qu'une clé qu'il faudrait alors retirer. Pour la
// restauration, ils comptent comme des clés sans action : la source doit être écrite AVANT la preuve, et une source
// absente de la sauvegarde est un lien perdu, que rien ne permet d'effacer (une preuve cite exactement une source).
// `sauvegarde.test.ts` les confronte au texte de la garde, et à l'absence de clé dans l'export.
//
// Une entrée du dossier permanent (étape R7, migration `dossier_permanent`) cite de même AU PLUS une pièce ou un document
// de son dossier, sans clé : `garder_dossier_permanent` le vérifie à l'insertion, la même `garder_source_citee` garde la
// source ensuite. Un lien perdu ne s'efface pas non plus : une entrée ne se modifie pas, et celle qui ne dit rien d'autre
// que sa citation ne dirait plus rien.
export const LIENS_GARDES: readonly Relation[] = [
  { enfant: 'revision_preuves', parent: 'documents_divers', colonne: 'document_id', aLaSuppression: 'bloque' },
  { enfant: 'revision_preuves', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'bloque' },
  { enfant: 'dossier_permanent', parent: 'documents_divers', colonne: 'document_id', aLaSuppression: 'bloque' },
  { enfant: 'dossier_permanent', parent: 'pieces', colonne: 'piece_id', aLaSuppression: 'bloque' },
]

/** Tout ce que la restauration doit respecter : les clés étrangères, et les liens qu'une garde tient. */
export const TOUS_LES_LIENS: readonly Relation[] = [...RELATIONS, ...LIENS_GARDES]

// L'ordre dans lequel réinsérer les tables pour qu'une restauration aboutisse : toute table parente
// précède ses enfants. Calculé par tri topologique sur RELATIONS, puis figé ici — et vérifié à chaque
// exécution des tests contre RELATIONS, de sorte qu'une relation ajoutée sans reclasser la liste
// casse bruyamment au lieu de casser une nuit de restauration.
//
// Les tables sans aucune dépendance (cabinets, super_admins, taux_change_bce, roles_comptables) viennent en tête ;
// `ecritures_brouillon` suit tout le reste de la chaîne comptable, dont elle dépend.
//
// `exercices_valides` ferme la marche, et ce n'est pas le tri qui l'y met : son seul parent est le dossier.
// Réinsérée, une validation fige son exercice — la base refuse alors d'y poser un mouvement, une part, un
// bien, une ligne du cadre 7, une échéance, un à-nouveau ou une écriture, et ne laisse le super-administrateur
// réinsérer une écriture DÉJÀ validée, ou un solde reporté sur l'exercice suivant (ligne 34), que dans un dossier
// qui n'a encore aucun exercice validé. Posée avant, elle ferait échouer la restauration de tout ce qui la suit.
// `sauvegarde.test.ts` la garde en dernier.
//
// `encaissements_factures_taux` suit `facture_lignes` pour une raison que le graphe ne dit pas : son déclencheur
// refuse une part dont le taux n'est pas celui d'une ligne de la facture, et il le lit dans `facture_lignes`, sans
// clé étrangère. `sauvegarde.test.ts` garde aussi cet ordre-là.
//
// `transmissions_encaissements` suit `transmissions_factures` et `facture_superpdp_events` pour la même raison (étape
// d4) : sa garde refuse une déclaration qui n'est pas faite sur la plateforme qui a reçu la facture, ou d'une facture
// que cette plateforme n'a pas acceptée — et elle le lit dans ces deux tables, sans clé étrangère. Les déclarations,
// elles, se réinsèrent dans n'importe quel ordre : celle d'une contre-passation ne lit pas celle de l'encaissement
// qu'elle annule. `sauvegarde.test.ts` garde cet ordre.
//
// `statuts_factures_recus` précède `transmissions_factures` et `transmissions_encaissements` (étape d7) : leurs gardes
// refusent la transmission d'une facture refusée ou rejetée sur sa plateforme, celle de l'avoir qui l'annule et la
// déclaration de son encaissement — et le lisent là, sans clé étrangère. Elles ne comptent qu'un statut lu AVANT la
// ligne qu'elles gardent (`lu_le`, que la restauration rejoue) : réinsérés d'abord, les statuts laissent passer tout ce
// qui les précédait, et refusent ce qui n'aurait pas pu naître après eux. `sauvegarde.test.ts` garde cet ordre.
//
// La révision des comptes (ligne 41, étape R1) vient après le brouillon et avant `exercices_valides` : ses décisions ne
// lisent rien qu'une validation fige, et une décision prise APRÈS la validation se restaure comme une autre. Les
// décisions partent par vagues (`TABLES_AUTO_REFERENCEES_PAR_VAGUES`) ; leurs preuves suivent les pièces et les
// documents qu'elles citent, que leur garde lit sans clé étrangère (`LIENS_GARDES`, que `violationsOrdre` compte).
// Les cycles de la révision (étape R4) les suivent, pour la même raison : rien de ce qu'une validation fige ne les
// concerne. Les conclusions partent par vagues (`remplace_id`), leurs revues après elles, le journal n'importe où.
// La revue analytique (étape R5) les suit à son tour : le seuil de signification d'un exercice et les explications de ses
// variations ne lisent, à l'insertion, que le seuil ou l'explication qu'ils remplacent — leurs gardes ne lisent ni la
// validation ni le brouillon ; les montants, la base ne les vérifie que dans `expliquer_variation`, que la restauration
// ne rejoue pas. Les deux chaînes partent par vagues (`remplace_id`). `sauvegarde.test.ts` garde cet ordre.
//
// La fiche « hors de France » d'une pièce (ligne 28.5, étape e2) suit les pièces qu'elle décrit et PRÉCÈDE le brouillon :
// sa garde refuse une fiche sur une pièce qu'une écriture validée fige — la sienne ou celle de son bien —, et le lit
// dans `ecritures_brouillon`, sans clé étrangère. Réinsérées avant les écritures, ses versions passent telles qu'elles
// ont été écrites, par vagues (`remplace_id`), et sa ventilation la suit. `sauvegarde.test.ts` garde cet ordre.
//
// Le plan comptable d'un dossier (ligne 43, étape PC1) se réinsère JUSTE APRÈS son dossier, avant tout ce qui porte un
// compte : sa garde n'admet la restauration que dans un dossier qui n'a encore ni écriture, ni à-nouveau, ni solde
// reporté — et les écritures d'une pièce devront, à l'étape PC4, trouver le plan du dossier déjà là. Le catalogue des
// rôles (`roles_comptables`) vient en tête, avec les autres tables sans parent : posé par migration dans toute base, il
// n'est dans aucune sauvegarde d'un dossier (`PARENTS_HORS_PLAN_VOULUS`). `sauvegarde.test.ts` garde cet ordre.
//
// Les propositions de justificatif et les précisions sur un mouvement (espace client, étape P7, migration
// `banque_du_client`) suivent les mouvements et les pièces qu'elles désignent, et précèdent `exercices_valides` sans
// qu'il le faille : aucune de leurs gardes ne lit une validation. À l'insertion, elles ne refusent qu'une ligne dont
// le mouvement ou la pièce n'est pas de son dossier ; la restauration y insère par la policy du super-administrateur,
// et une proposition déjà retirée se réinsère telle quelle, datée de son retrait.
//
// Le régime d'e-reporting confirmé et la pièce écartée (ligne 28.5, étape e5a, migration
// `regimes_ereporting_et_pieces_ecartees`) suivent les registres de P7 : le régime ne dépend que de son dossier, l'écart
// suit la pièce qu'il vise (sa garde la lit, de son dossier) ; aucune validation ne les fige, et rien de ce qui précède
// ne les lit. L'histoire se réinsère telle qu'elle a été écrite, retraits compris — la garde d'un régime ne regarde
// pas l'insertion, celle d'un écart que sa pièce —, par la policy du super-administrateur. À cette place, ils ne
// déplacent que le rang de `exercices_valides` dans l'essai de restauration. Le contrôle de l'ordre contre le graphe
// (`sauvegarde.test.ts`) garde l'écart après sa pièce.
//
// La déclaration d'e-reporting hors application et ses sources (ligne 28.5, étape e5b1, migration
// `declarations_ereporting`) suivent le régime sous lequel elle a été jugée (`regime_id`, une clé sans action) ; aucune
// validation ne les fige, et rien de ce qui précède ne les lit. Une rectificative pointe la déclaration qu'elle remplace
// (`remplace_id`) : la chaîne d'une période part par VAGUES, et la garde, à l'insertion, ne lit que cette cible — déjà
// « remplacée » dans la sauvegarde —, le régime, les autres déclarations actives et l'empreinte du contenu, qu'elle
// recalcule sur le texte du `jsonb` reçu : un contenu produit par le module (ses nombres sont des doubles du navigateur)
// traverse une sauvegarde à l'identique. Les sources suivent leur déclaration ; elles désignent une fiche, une facture
// ou un encaissement SANS clé — l'histoire d'une déclaration remplacée survit à sa pièce —, et leur garde ne lit que la
// déclaration : elles ne sont pas des `LIENS_GARDES`. À cette place, elles ne déplacent que le rang de
// `exercices_valides` dans l'essai de restauration. `sauvegarde.test.ts` garde cet ordre.
//
// Le dossier permanent de la révision (ligne 41, étape R7, migration `dossier_permanent`) suit les déclarations
// d'e-reporting : son seul parent est le dossier, et sa garde lit, à l'insertion, la version qu'une entrée remplace — par
// VAGUES (`remplace_id`) — et la pièce ou le document qu'elle cite, sans clé (`LIENS_GARDES`) : ils sont plus haut.
// Aucune validation ne le fige ; une entrée retirée se réinsère telle qu'elle a été retirée, par la policy du
// super-administrateur. À cette place, il ne déplace que le rang des devis et de `exercices_valides` dans l'essai de
// restauration. `sauvegarde.test.ts` garde cet ordre.
//
// Les pièces jointes écartées à la réception par e-mail (ligne 22.7, migration `pieces_jointes_ecartees`) suivent le
// dossier permanent : leur seul parent est le dossier, aucune garde ne les lit à l'insertion (la leur ne garde que la mise
// à jour), aucune validation ne les fige ; une ligne déjà marquée vue se réinsère telle quelle, par la policy du
// super-administrateur. À cette place, elles ne déplacent que le rang des devis et de `exercices_valides` dans l'essai de
// restauration. `sauvegarde.test.ts` garde cet ordre.
//
// Les devis (espace client, étape P5) viennent juste avant le journal des e-mails, qui cite un devis envoyé
// (`emails_envoyes.devis_id`, étape P6c1, migration `envoi_des_devis`, préparée) : leurs parents (le dossier, les factures)
// sont plus haut, aucune validation ne les fige. La série d'abord (aucune policy : la sauvegarde n'en lit rien, elle se
// reprend du plus haut numéro restauré), les devis — un devis émis ne naît que par la porte de la restauration, dans un
// dossier sans série —, puis leurs liens, dont la garde lit le devis et la facture. Ils venaient juste avant
// `exercices_valides` jusqu'au 04/11/2026 : les phrases ci-dessus qui disent qu'une table « ne déplace que le rang des
// devis et d'`exercices_valides` » datent d'alors ; ces tables ne déplacent plus que le second. Leurs tables absentes du
// plan du jour, ce déplacement ne change pas l'ordre d'aujourd'hui ; le jour où elles existent, l'essai de restauration les
// met à cette place et recule de trois rangs les tables qui suivent. `sauvegardeDevis.test.ts` et
// `sauvegardeEnvoiDesDevis.test.ts` gardent cet ordre.
//
// Les articles (espace client, étape A1) viennent juste après `agent_conversations`, à la place que le tri leur donne parmi
// les tables qui ne dépendent que du dossier — et AVANT les factures, comme la conception le veut : à l'étape A7, une
// ligne de facture désignera l'article qui l'a pré-remplie (`facture_lignes.article_id`), et devra le trouver déjà écrit.
// Aucune garde ne les lit, aucune validation ne les fige ; un article retiré se réinsère tel quel, par la policy du
// super-administrateur. Le jour où leur table existe, l'essai de restauration les met à cette place et recule d'un rang les
// tables qui suivent. `sauvegardeArticles.test.ts` garde cet ordre.
//
// Les adresses de réception (espace client, étape A6a) viennent après les pièces jointes écartées, à la fin de ce qui ne
// dépend que du dossier : leur seul parent est le dossier, rien ne les lit à l'insertion d'une autre ligne, aucune
// validation ne les fige. Une version en remplace une autre de son dossier (`remplace_id`) : elles partent par VAGUES, et
// leur garde, à l'insertion, ne lit que la version remplacée — déjà écrite. Le jour où leur table existe, l'essai de
// restauration les met à cette place : seuls les rangs des devis et d'`exercices_valides` changent.
// `sauvegardeAdressesReception.test.ts` garde cet ordre.
//
// Les contacts (espace client, étape A4a) viennent après les adresses de réception, à la fin de ce qui ne dépend que du
// dossier : leur seul parent est le dossier, rien ne les lit à l'insertion d'une autre ligne — une facture ne garde que la
// COPIE de son client, sans clé vers lui —, aucune validation ne les fige ; un contact retiré ou effacé se réinsère tel
// quel, par la policy du super-administrateur. Le jour où leur table existe, l'essai de restauration les met à cette place :
// seuls les rangs des devis et d'`exercices_valides` changent. `sauvegardeContacts.test.ts` garde cet ordre.
//
// Les paramètres de facturation (espace client, étape A5a) viennent après les contacts, à la fin de ce qui ne dépend que du
// dossier : leur seul parent est le dossier — et la version qu'une version remplace, écrite par la vague d'avant —, rien
// ne les lit à l'insertion d'une autre ligne avant l'étape A7, aucune validation ne les fige ; une version se réinsère
// telle quelle, son RIB proposé ou confirmé et ses auteurs compris, par la policy du super-administrateur. Le jour où leur
// table existe, l'essai de restauration les met à cette place : seuls les rangs des devis et d'`exercices_valides`
// changent. `sauvegardeParametresFacturation.test.ts` garde cet ordre.
//
// Le journal des désignations (chantier EC-Q3, étape VF6b) vient après les paramètres de facturation, avant les devis : ses
// parents sont le dossier, la pièce et la facture, écrits bien avant ; sa garde, à l'insertion, lit la pièce et la facture,
// qu'elle exige du dossier de la ligne ; rien ne le lit à l'insertion d'une autre ligne, aucune validation ne le fige. Une
// ligne se réinsère telle quelle, son auteur et son instant compris, par la policy du super-administrateur. Le jour où sa
// table existe, l'essai de restauration la met à cette place : seuls les rangs des devis et d'`exercices_valides`
// changent. `sauvegardeDesignations.test.ts` garde cet ordre.
//
// Le réglage de la source des ventes d'un dossier et sa date (chantier EC-Q3, étapes VF2 et VF8a ; migrations
// `source_de_la_vente` et `reglage_des_ventes`, appliquées) : deux colonnes de `dossiers`, recopiées avec sa ligne
// entière (`select('*')`) et réinsérées TELLES — la date n'est pas une colonne générée (`COLONNES_GENEREES`), et la garde du
// réglage, qui la pose et l'efface à toute autre écriture, laisse celle que le super-administrateur réinsère. Une
// sauvegarde faite avant la migration ne porte pas la date : la base la laisse nulle — inconnue —, et la relecture n'y voit
// aucun écart. Le dossier précède ses accès ; le droit « Ventes » d'un accès ne retient que la BAISSE du réglage, qu'aucune
// restauration ne fait. Rien ne change à l'ordre ; `sauvegardeVenteFacturee.test.ts` le garde.
//
// Le mode de règlement d'un mouvement (EXP58-Q1 ; migration `mode_de_reglement_des_mouvements`, PRÉPARÉE ;
// `MODE_DE_REGLEMENT_PREVU`, lib/modeDeReglement.ts) : une colonne de `lignes_bancaires`, sans clé, recopiée avec sa ligne
// entière (`select('*')`) et réinsérée TELLE — elle n'est pas une colonne générée, et sa garde, qui refuse à toute insertion
// un mouvement qui porte un mode, laisse passer le super-administrateur qui restaure. Ni table, ni relation, ni rang : le plan
// est le même dans les deux états du drapeau, et rien ne le nomme. Une sauvegarde faite avant la migration ne porte pas la
// colonne : la base la laisse nulle, le FEC écrit « Banque » ; une sauvegarde d'après ne se restaure que dans une base qui la
// porte (comme toute colonne). `sauvegardeModeDeReglement.test.ts` le garde.
//
// La caisse (ligne 26.6, étape C2) vient juste avant le brouillon, qui la cite (`operation_caisse_id`) : après les pièces
// qu'un paiement cite et les catégories d'une recette. Ses opérations partent par VAGUES (`remplace_id`) : la garde, à
// l'insertion, exige l'opération remplacée déjà écrite, dans le même dossier. Ni la garde ni les déclencheurs de la caisse
// jamais négative ne refusent un état partiel de la restauration — la porte du super-administrateur dans un dossier sans
// exercice validé, pour une ligne dont l'instant de création précède la transaction —, et `exercices_valides`, qui ferme
// cette porte, vient en dernier. Le jour où sa table existe, l'essai de restauration la met à cette place et recule d'un
// rang les tables qui suivent. `sauvegardeCaisse.test.ts` garde cet ordre.
export const ORDRE_RESTAURATION_PREVU: readonly string[] = [
  'cabinets',
  'super_admins',
  'taux_change_bce',
  'roles_comptables',
  'plan_comptable_cabinet',
  'cabinet_admins',
  'originaux_liberes',
  'copies_des_fichiers',
  'options_des_cabinets',
  'dossiers',
  // Les exercices déclarés (ligne 42, EXD2) : juste après le dossier, avant tout ce qui porte une date.
  'exercices',
  'plan_comptable_dossier',
  'a_nouveaux',
  'agent_conversations',
  'articles',
  'categories',
  'comptes_bancaires',
  'comptes_courants_associes',
  // Les deux journaux des fonctions de lecture et de réception (EDGE-Q1 et EDGE-Q2, `lectures_directes_et_receptions_reservees`,
  // en production depuis le 03/12/2026) : un compteur du jour par compte et des réservations de moins d'un jour, écrits sous la
  // clé du service seule, sans policy ni droit d'API — hors de l'export d'un dossier, que la restauration saute.
  'lectures_directes_d_extract_piece',
  'receptions_reservees',
  // Les deux compteurs du jour (MAIL-PLAFOND-Q1, 321 ; EXTRACT-PAGES-Q1, 322) : écrits sous la clé du service seule,
  // hors de l'export d'un dossier, que la restauration saute ; juste après les deux journaux de 282, une place qu'aucun voisin ne fixe.
  'envois_du_jour',
  'pages_du_jour',
  'connexions_bancaires',
  'connexions_plateformes',
  // Le journal de consommation de l'assistant (ASSIST-Q1) : une table du cabinet, après ses deux parents (le cabinet et le
  // dossier) ; la restauration d'un dossier la saute.
  'consommations_de_l_assistant',
  // Les sauvegardes téléchargées (SAUVQ1-Q1) : une table du cabinet, après son dossier, à côté de l'autre trace du cabinet ; la
  // restauration d'un dossier la saute.
  'sauvegardes_telechargees',
  // La trace des imports retirés (IMPORT-COMPTE-Q1 (A), préparée) : après le dossier, sa seule clé ; juste avant les contrôles
  // des relevés, une place qu'aucun voisin ne fixe — l'essai de restauration l'y met.
  'retraits_d_imports_de_releve',
  'controles_releves_bancaires',
  // Les paiements de l'assurance maladie (NOE3, en production) : après le dossier, l'import avant ses paiements ; une place
  // qu'aucun voisin ne fixe — l'essai de restauration les met après `controles_releves_bancaires`.
  'imports_assurance_maladie',
  'paiements_assurance_maladie',
  // La trace des paiements remplacés (NOE4R-Q2, en production depuis le 29/11/2026) : après le dossier, sa seule clé ; juste après les paiements, une place
  // qu'aucun voisin ne fixe — l'essai de restauration l'y met.
  'remplacements_assurance_maladie',
  'cotisations_declarees',
  // Le facturé à l'assurance maladie (BOR3, en production) : après le dossier, la clé, puis l'import avant ses totaux et ses
  // empreintes ; une place qu'aucun voisin ne fixe — l'essai de restauration les met après `cotisations_declarees`.
  'cles_des_lots_teletransmission',
  'imports_factures_assurance_maladie',
  'factures_assurance_maladie',
  'lots_teletransmission_importes',
  'declarations_tva',
  'dossier_assignations',
  'emprunts',
  'exercices_clotures',
  'facture_numerotation',
  'factures_emises',
  'imports_factures',
  'factures_importees',
  'modeles_numerotation',
  'continuite_des_series',
  'informations_dossier',
  'memberships',
  // Les situations publiées (espace client, étape C4a) : le dossier et elles-mêmes (par vagues), juste après les accès ;
  // la trace des droits les suit, toujours après les accès.
  'situations_publiees',
  'trace_des_droits',
  // L'adresse d'un accès retiré (P1T-E2) : juste après la trace, qu'elle nomme.
  'adresses_des_acces_retires',
  // Qui a ouvert un accès (P1TQ2-Q1, préparée) : juste après l'adresse des accès retirés, donc après la trace qu'elle nomme.
  'auteurs_des_ouvertures',
  'natures_immobilisation',
  'packs',
  'previsionnels_bancaires',
  // La prévision de trésorerie publiée (C8-Q2, préparée) : après le dossier, et elle-même par vagues ; une place qu'aucun
  // voisin ne fixe — l'essai de restauration la met après `previsionnels_bancaires`.
  'previsions_publiees',
  'references_annuelles',
  'references_postes_annuels',
  // L'alerte de hausse du chiffre d'affaires (préparée) : après le dossier ; une place qu'aucun voisin ne fixe, juste après une
  // table que toute base porte — l'essai de restauration l'y ancre.
  'seuils_du_chiffre_d_affaires',
  'hausses_vues_avec_le_client',
  // Les réglages de l'export vers un logiciel comptable (EXP-Q4, préparée) : après le dossier ; une place qu'aucun voisin ne
  // fixe — l'essai de restauration la met après `hausses_vues_avec_le_client`.
  'reglages_d_export',
  // Le journal des exports vers un logiciel comptable (EXP-Q3 (A), préparée) : après le dossier ; une place qu'aucun voisin ne
  // fixe — l'essai de restauration la met après `reglages_d_export`.
  'exports_vers_un_logiciel',
  'regles_bancaires_ignorees',
  'soldes_reportes',
  // La case « profession à seuils propres » et les natures de recette (TVA4-Q1 (A), préparée) : juste avant `sous_dossiers` — une
  // ancre qu'aucun autre bloc de l'essai de restauration ne déplace —, après le dossier et les catégories qu'elles citent.
  'professions_a_seuils_propres',
  'natures_de_recette_pour_la_franchise',
  'sous_dossiers',
  'superpdp_credentials',
  'vehicules',
  // Les déductions du médecin conventionné (conception 67, préparée) : juste avant `volet_social_pamc` — une ancre qu'aucun autre
  // bloc de l'essai de restauration ne déplace —, avant les exercices validés dont le gel la refuserait.
  'deductions_du_medecin',
  'volet_social_pamc',
  // Les catégories couvertes par les 2 % (conception 67, MEDS3, préparée) : juste avant `documents_divers` — une ancre qu'aucun
  // autre bloc de l'essai de restauration ne déplace —, après les catégories qu'elles citent.
  'categories_couvertes_par_les_2_pourcent',
  'documents_divers',
  'devis_numerotation',
  'devis',
  'devis_factures',
  'emails_envoyes',
  'facture_lignes',
  'facture_superpdp_events',
  'statuts_factures_recus',
  'transmissions_factures',
  'mouvements_cca',
  'pieces',
  'supplements',
  'regles_affectation_bancaire',
  'tiers_categories',
  'tiers_categories_cabinet',
  'immobilisations',
  // La sortie d'un bien (conception 63, préparée) : juste après le bien qu'elle cite, avant les exercices validés dont le gel la
  // refuserait.
  'sorties_d_immobilisations',
  // La part professionnelle d'un bien (conception 71, préparée) : après le bien qu'elle cite et sa sortie, juste avant
  // `vehicules_au_reel` — la table du bloc des véhicules, toujours là quand la sienne l'est —, avant les exercices validés dont le
  // gel la refuserait.
  'parts_professionnelles_des_biens',
  // Le véhicule aux frais réels (conception 65, préparée) : après le bien qu'il cite et sa sortie, juste avant `lignes_bancaires` —
  // une ancre qu'aucun autre bloc de l'essai de restauration ne déplace —, avant les exercices validés dont le gel le refuserait.
  'vehicules_au_reel',
  'lignes_bancaires',
  // L'association d'un paiement de l'assurance maladie à son crédit (NOE5, en production) : après le mouvement, le paiement déjà
  // réinséré ; une place qu'aucun voisin ne fixe — l'essai de restauration la met après `lignes_bancaires`.
  'paiements_assurance_maladie_mouvements',
  'ventilations_bancaires',
  'reglements_groupes',
  'encaissements_factures',
  'encaissements_factures_taux',
  'transmissions_encaissements',
  'lettrages_manuels',
  'piece_commentaires',
  'piece_textes_ocr',
  // Les écritures libres de l'expert-comptable (ligne 26.9, EL2, préparée) : après la pièce qu'elles citent, avant le brouillon
  // qui les cite et les exercices validés ; une place qu'aucun voisin ne fixe — l'essai de restauration les met après
  // `piece_textes_ocr`.
  'ecritures_libres',
  'notes_internes',
  'provisions',
  'operations_inventaire',
  'inventaires_declares',
  'stocks_de_cloture',
  'affectations_du_resultat',
  'lignes_d_affectation',
  'pieces_hors_de_france',
  'pieces_hors_de_france_taux',
  'operations_caisse',
  'ecritures_brouillon',
  'pieces_des_factures_reprises',
  'revision_justifications',
  'revision_preuves',
  'revision_conclusions',
  'revision_notes',
  'revision_revues',
  'revision_seuils',
  'revision_explications',
  'justificatifs_proposes',
  'precisions_mouvements',
  // Les lettres de mission (LM4) : après les documents, que le papier signé cite ; le modèle avant la lettre. Une place
  // qu'aucun voisin ne fixe : l'essai de restauration les met après `precisions_mouvements`.
  'modeles_lettre_de_mission',
  'lettres_de_mission',
  // Les factures d'honoraires (LM7) : après les lettres qu'elles citent, et les factures, bien avant.
  'honoraires_factures',
  // Le dépôt des factures d'honoraires (LM8) : après les factures d'honoraires, dont sa garde lit le client.
  'honoraires_deposes',
  'regimes_ereporting',
  'pieces_ecartees_ereporting',
  'declarations_ereporting',
  'declarations_ereporting_sources',
  'dossier_permanent',
  // Les documents et les demandes du cabinet (B2) : après le dossier permanent, bien après les pièces, les documents divers
  // et les e-mails qu'elles citent ; le document avant sa lecture, la demande avant ses réponses et ses relances.
  'documents_cabinet',
  'lectures_documents',
  'demandes_cabinet',
  'demandes_reponses',
  'relances_demandes',
  // Les achats du client (B4) : bien après les pièces qu'ils citent.
  'paiements_declares',
  'pieces_vues',
  // Les notes de frais (B7) : bien après les pièces qu'elles citent.
  'notes_de_frais',
  'pieces_jointes_ecartees',
  'adresses_reception',
  'contacts',
  // Le compteur des codes des fiches (EXP58-Q2, préparée) : juste après les contacts ; lu vide, rien ne s'y écrit.
  'contacts_numerotation',
  'parametres_facturation',
  'designations_des_pieces',
  // Les recettes d'avant la reprise (SORTIE151-Q1 (A), préparée) : juste avant `debuts_d_activite` — l'ancre de leur bloc dans
  // l'essai de restauration —, après le dossier, avant les exercices validés dont le gel les refuserait.
  'recettes_d_avant_la_reprise',
  'debuts_d_activite',
  'parametres_des_cotisations',
  'saisies_2035',
  // L'annexe 2035-E (ligne 48) : juste après les saisies de la 2035, avant les exercices validés que leur gel exige.
  'saisies_2035e',
  'exercices_valides',
  // Le départ d'un client (INAL5) : la conservation EN DERNIER — en cours, elle refuserait la restauration des pièces, des
  // écritures, des accès et des exercices validés (voir `TABLES_DU_DEPART`).
  'paquets_d_archive_telecharges',
  'conservations_des_dossiers',
]

// L'ordre tel qu'il s'applique AUJOURD'HUI : sans les tables des devis, des articles, des adresses de réception, des
// contacts, des paramètres de facturation ni du journal des désignations tant que leurs migrations ne sont pas exportées.
export const ORDRE_RESTAURATION: readonly string[] = ORDRE_RESTAURATION_PREVU.filter((t) => auPlanAujourdHui(t))

// Une table qui se référence elle-même ne peut PAS être restaurée en un seul passage : la première
// ligne insérée peut pointer une ligne qui n'existe pas encore. Ici c'est `factures_emises`, dont un
// avoir porte l'identifiant de la facture qu'il annule (`facture_origine_id`).
//
// La restauration doit donc se faire en deux temps sur ces tables : insérer toutes les lignes avec la
// colonne auto-référencée à NULL, puis la renseigner par une seconde passe. Aucun ordre de tables,
// aussi juste soit-il, ne peut éviter ça.
//
// Et la base ne laisse faire ces deux temps que par UNE porte (migration factures_validees_figees,
// 07/10/2026) : une facture validée ne s'insère, avec ses lignes, que par le super-administrateur dans
// un dossier qui n'a jamais validé de facture — donc sans compteur de numérotation, que la sauvegarde
// n'emporte pas (`facture_numerotation` n'a aucune policy : sa lecture rend zéro ligne). Le second
// passage ne peut que poser ce lien, sur un avoir qui n'en a pas encore. La première facture validée
// ensuite pose le compteur, reprend la suite du plus haut numéro restauré et referme la porte.
// facturesFigees.test.ts garde que ce lien est le seul de cette table.
export const TABLES_AUTO_REFERENCEES: readonly { table: string; colonne: string }[] = [
  { table: 'factures_emises', colonne: 'facture_origine_id' },
]

// Une table qui se référence elle-même et que la seconde passe ne PEUT PAS restaurer : `encaissements_factures`, dont
// une annulation porte l'encaissement qu'elle contre-passe (`annule_id`, migration encaissements_des_factures,
// 08/10/2026). La colonne ne part pas à NULL — la base veut qu'un montant négatif soit une annulation et qu'une
// annulation soit négative (`encaissements_factures_signe`) — et ne se repose pas ensuite : un encaissement ne se
// modifie plus après son insertion, sauf son retrait. Ses lignes partent donc par VAGUES : celles qui ne pointent
// rien, puis celles dont la cible est déjà écrite. Une vague par écriture distincte, et non l'ordre des lignes dans
// un même lot : le déclencheur lit la cible, et Postgres ne promet pas l'ordre dans lequel une commande traite ses
// lignes. Une annulation ne s'annule pas (le même déclencheur) : deux vagues suffisent, et le plan en ferait plus.
//
// `revision_justifications` aussi (ligne 41, étape R1), et par DEUX colonnes : une décision en remplace une autre du même
// compte et du même exercice (`remplace_id`), et reprend la justification permanente de l'exercice précédent
// (`reprise_de`). Immuable, elle ne part pas à NULL pour se compléter ensuite, et sa garde lit chaque cible : une
// décision part dans la vague qui suit l'écriture de TOUTES ses cibles — une chaîne de remplacements fait autant de
// vagues qu'elle a de maillons.
//
// Une table d'une migration PRÉPARÉE y est déclarée d'avance, comme dans l'ordre (la liste « prévue ») ; la liste du jour
// ne la porte que son drapeau levé — le graphe du jour, que `sauvegarde.test.ts` confronte à ces vagues, ne la connaît pas
// avant.
export const TABLES_AUTO_REFERENCEES_PAR_VAGUES_PREVUES: readonly { table: string; colonne: string }[] = [
  { table: 'encaissements_factures', colonne: 'annule_id' },
  { table: 'revision_justifications', colonne: 'remplace_id' },
  { table: 'revision_justifications', colonne: 'reprise_de' },
  // La fiche « hors de France » (ligne 28.5, étape e2) : une version en remplace une autre de la même pièce
  // (`remplace_id`) ; immuable hors de son retrait, elle ne part pas à NULL, et sa garde lit la version remplacée.
  { table: 'pieces_hors_de_france', colonne: 'remplace_id' },
  // La conclusion d'un cycle de la révision (ligne 41, étape R4) : elle en remplace une du même cycle et du même exercice
  // (`remplace_id`) ; immuable, elle ne part pas à NULL, et sa garde lit la conclusion remplacée.
  { table: 'revision_conclusions', colonne: 'remplace_id' },
  // Le seuil de signification d'un exercice et l'explication d'une variation (ligne 41, étape R5) : l'un remplace un seuil
  // du même exercice, l'autre une explication de la même ligne et du même exercice (`remplace_id`) ; immuables, ils ne
  // partent pas à NULL, et leur garde lit la cible.
  { table: 'revision_seuils', colonne: 'remplace_id' },
  { table: 'revision_explications', colonne: 'remplace_id' },
  // La déclaration d'e-reporting hors application (ligne 28.5, étape e5b1) : une rectificative remplace la déclaration
  // de la même période (`remplace_id`) ; immuable hors du passage de l'active à « remplacée », elle ne part pas à NULL, et
  // sa garde exige une cible déjà écrite et déjà « remplacée ».
  { table: 'declarations_ereporting', colonne: 'remplace_id' },
  // Le dossier permanent de la révision (ligne 41, étape R7) : une version en remplace une autre de son dossier
  // (`remplace_id`) ; immuable hors de son retrait, elle ne part pas à NULL, et sa garde lit la version remplacée — qu'elle
  // exige non retirée : une entrée retirée n'a pas de suite dans une sauvegarde.
  { table: 'dossier_permanent', colonne: 'remplace_id' },
  // L'adresse de réception d'un dossier (espace client, étape A6a) : une version en remplace une autre de son dossier
  // (`remplace_id`) ; immuable, elle ne part pas à NULL, et sa garde lit la version remplacée.
  { table: 'adresses_reception', colonne: 'remplace_id' },
  // Les paramètres de facturation d'un dossier (espace client, étape A5a) : une version en remplace une autre de son
  // dossier (`remplace_id`) ; immuable hors de la confirmation de son RIB, elle ne part pas à NULL, et sa garde lit la
  // version remplacée.
  { table: 'parametres_facturation', colonne: 'remplace_id' },
  // La caisse d'un dossier (ligne 26.6, étape C2) : une opération en remplace une autre de son dossier (`remplace_id`,
  // `remplacer_operation_caisse`) ; jamais modifiée, elle ne part pas à NULL, et sa garde lit l'opération remplacée.
  { table: 'operations_caisse', colonne: 'remplace_id' },
  // Les situations publiées (espace client, étape C4a) : une publication en remplace une autre, un retrait en retire une
  // (`remplace_id`) ; jamais modifiées, elles ne partent pas à NULL, et leur garde lit la ligne citée.
  { table: 'situations_publiees', colonne: 'remplace_id' },
  // La prévision de trésorerie publiée (C8-Q2, préparée) : de même, une publication en remplace une autre, un retrait en
  // retire une (`remplace_id`) ; jamais modifiées, elles ne partent pas à NULL, et leur garde lit la ligne citée.
  { table: 'previsions_publiees', colonne: 'remplace_id' },
  // Les lettres de mission (ligne 47, LM4) : un modèle, une lettre en remplacent un autre, une autre de leur dossier
  // (`remplace_id`) ; jamais réécrits, ils ne partent pas à NULL, et leur garde lit la version remplacée.
  { table: 'modeles_lettre_de_mission', colonne: 'remplace_id' },
  { table: 'lettres_de_mission', colonne: 'remplace_id' },
  // La contre-passation d'une écriture libre (ligne 26.9, EL7, préparée) : elle cite l'écriture qu'elle contre-passe
  // (`contre_passe_id`) ; jamais remplacée, elle ne part pas à NULL, et la garde de la colonne lit sa cible à l'insertion.
  { table: 'ecritures_libres', colonne: 'contre_passe_id' },
]

// Les vagues telles qu'elles s'appliquent AUJOURD'HUI : sans celle des adresses de réception, ni celle des paramètres de
// facturation, tant que leur migration n'est pas exportée ; sans celle de la contre-passation tant que la sienne ne l'est pas
// (sa table, elle, est au plan).
export const TABLES_AUTO_REFERENCEES_PAR_VAGUES: readonly { table: string; colonne: string }[] =
  TABLES_AUTO_REFERENCEES_PAR_VAGUES_PREVUES.filter((a) => auPlanAujourdHui(a.table)
    && auxVaguesDeLaContrePassation(a, CONTRE_PASSATION_DES_ECRITURES_LIBRES_PREVUE))

// Les vagues d'une table auto-référencée : la première ne pointe aucune ligne de la sauvegarde, chaque suivante ne
// pointe que des lignes des précédentes, par chacune des colonnes données. Une ligne qui pointe une ligne ABSENTE de la
// sauvegarde part comme si son lien était vide : `liensPerdus` l'a déjà signalée, et la restauration refuse avant
// d'écrire. Un cycle, que la base refuse, ne fait pas boucler le plan : ce qui ne peut plus avancer part en dernier, et
// c'est la base qui dira non.
export function vaguesParLien(
  lignes: Record<string, unknown>[],
  colonnes: string | readonly string[],
): Record<string, unknown>[][] {
  const liens = typeof colonnes === 'string' ? [colonnes] : colonnes
  const presents = new Set(lignes.map((l) => String(l.id)))
  const ecrits = new Set<string>()
  const vagues: Record<string, unknown>[][] = []
  let reste = lignes
  while (reste.length > 0) {
    const vague = reste.filter((l) => liens.every((c) => l[c] == null || !presents.has(String(l[c])) || ecrits.has(String(l[c]))))
    if (vague.length === 0) {
      vagues.push(reste)
      break
    }
    for (const l of vague) ecrits.add(String(l.id))
    vagues.push(vague)
    reste = reste.filter((l) => !ecrits.has(String(l.id)))
  }
  return vagues
}

/** Un lien qui pointe une ligne absente de la sauvegarde. */
export interface LienPerdu {
  table: string
  colonne: string
  parent: string
  /** L'identifiant pointé, introuvable. */
  valeur: string
  /**
   * Vrai quand la colonne accepte NULL, donc quand la restauration PEUT aboutir en effaçant le lien
   * au lieu de s'arrêter. C'est le cas dangereux — non parce que Postgres se tairait, mais parce que
   * c'est nous qui serions tentés de le faire taire. Voir le commentaire de `liensPerdus`.
   */
  effacable: boolean
}

type Contenu = Record<string, Record<string, unknown>[]>

// Le contrôle qui décide si une sauvegarde est réellement complète — à exécuter AVANT de restaurer.
//
// La première version de ce commentaire affirmait que Postgres, sur une relation ON DELETE SET NULL,
// accepte une ligne dont le parent manque et écrit NULL en silence. C'est FAUX, et l'essai en base l'a
// montré (18/09/2026, schéma jetable, deux tables, une relation SET NULL) : à l'INSERT, Postgres refuse
// par `foreign_key_violation`, exactement comme sur les autres. ON DELETE ne décrit que ce qui arrive à
// la SUPPRESSION du parent ; il ne relâche rien à l'insertion.
//
// Le danger est réel, mais il est ailleurs, et il est pire :
//
//   1. Une restauration n'est pas atomique. Quarante tables insérées par lots successifs : l'échec
//      arrive au milieu, sur une base déjà à moitié peuplée, et il faut décider à 3 h du matin ce
//      qu'on fait des trente-neuf autres. Ce contrôle le dit AVANT que rien ne soit écrit.
//   2. C'est NOUS qui produisons le silence. Face à un refus sur une colonne nullable, la correction
//      qui vient à l'esprit est d'y mettre NULL pour que ça passe — et ça passe. Neuf relations du
//      graphe métier le permettent, et ce sont précisément celles qui portent le travail comptable :
//
//   lignes_bancaires.piece_id      le rapprochement bancaire de chaque mouvement
//   ecritures_brouillon.piece_id   la pièce justifiant chaque écriture
//   ecritures_brouillon.ligne_bancaire_id  le mouvement qui la justifie
//   immobilisations.piece_id       la facture d'achat de l'immobilisation
//   supplements.facture_id         le rattachement d'un supplément à sa facture
//
// Un dossier ainsi « restauré » paraît intact : toutes les pièces sont là, tous les mouvements aussi.
// Seul le lien entre eux a disparu — le rapprochement est défait, les écritures sont orphelines, et
// rien à l'écran ne le dit. C'est ce qu'on découvre six mois plus tard, en cherchant autre chose.
//
// D'où `effacable`, qui ne dit pas « Postgres se taira » mais « ce lien-là peut être sacrifié pour que
// la restauration passe » — c'est-à-dire : ne le sacrifie pas sans le savoir.
//
// `contenu` est la sauvegarde entière : un tableau de lignes par table.
//
// La comparaison se fait sur la CLÉ PRIMAIRE du parent, et c'est justifié mais pas évident : une clé
// étrangère d'une seule colonne ne vise qu'une clé primaire d'une seule colonne, qui est `id` partout
// sauf au catalogue des rôles comptables (`role`, ligne 43, étape PC1) — le premier parent du graphe
// dont la clé ne s'appelle pas `id`. Comparée sur `id`, chaque ligne du plan d'un dossier qui viserait
// un rôle présent dans la sauvegarde serait déclarée perdue, donc la restauration refusée.
// `sauvegardeClesPrimaires.test.ts` vérifie que toute table PARENTE a une clé d'une seule colonne, et
// que c'est celle que CLES_PRIMAIRES déclare — en DÉRIVANT les clés primaires du schéma exporté,
// `alter` rejoués. Une table à clé composite n'est le parent de personne : elle n'a pas d'identifiants
// ici. Cette règle a vécu sans aucun test derrière elle jusqu'au 22/09/2026 : un parent à clé
// composite ferait déclarer perdue CHAQUE ligne fille, donc refuser toute restauration.
export function liensPerdus(contenu: Contenu): LienPerdu[] {
  const identifiants = new Map<string, Set<string>>()
  for (const [table, lignes] of Object.entries(contenu)) {
    const cle = clePrimaire(table)
    if (cle.length !== 1) continue
    identifiants.set(table, new Set(lignes.map((l) => String(l[cle[0]]))))
  }

  const perdus: LienPerdu[] = []
  for (const relation of TOUS_LES_LIENS) {
    const lignes = contenu[relation.enfant]
    if (!lignes) continue
    // Une table parente absente de la sauvegarde n'est pas un lien perdu mais un périmètre : on ne
    // sauvegarde pas forcément tout le schéma (un export par dossier, par exemple). Ce qui compte est
    // qu'une table PRÉSENTE ne référence rien qui manque.
    const connus = identifiants.get(relation.parent)
    if (!connus) continue

    for (const ligne of lignes) {
      const valeur = ligne[relation.colonne]
      // Un lien vide est un lien absent, pas un lien cassé : la plupart de ces colonnes sont
      // facultatives (une pièce sans sous-dossier, un mouvement non rapproché).
      if (valeur == null) continue
      if (connus.has(String(valeur))) continue
      perdus.push({
        table: relation.enfant,
        colonne: relation.colonne,
        parent: relation.parent,
        valeur: String(valeur),
        effacable: relation.aLaSuppression === 'met_a_null',
      })
    }
  }
  return perdus
}

// Les clés primaires qui ne sont pas `id`, lues de pg_constraint le 18/09/2026 — et celles d'`exercices_valides`
// (le dossier et l'année) à sa création, le 04/10/2026, de `connexions_plateformes` (le dossier) le 07/10/2026, et
// d'`encaissements_factures_taux` (l'encaissement et le taux) le 08/10/2026.
//
// Pourquoi les inscrire : deux mécanismes en dépendent, et tous deux échouaient dessus.
//
// La pagination d'abord. Lire une table par tranches sans ORDER BY laisse Postgres rendre les lignes
// dans l'ordre qui l'arrange, et il peut changer d'une tranche à l'autre : on récupère alors des
// doublons et des trous, sans la moindre erreur. Il faut donc trier sur un ordre TOTAL, c'est-à-dire
// sur la clé primaire — et trier sur `id` casserait franchement ici, ces neuf tables n'ayant pas même
// de colonne `id`.
//
// L'identité d'une ligne ensuite : savoir si une ligne existe déjà dans la base d'arrivée, ce dont
// dépend la réinsertion des lignes partagées, ne peut se lire que sur sa vraie clé.
//
// Six de ces neuf sont dans le plan d'export d'un dossier : `connexions_plateformes`, `encaissements_factures_taux`,
// `exercices_valides`, `facture_numerotation`, `previsionnels_bancaires` et `superpdp_credentials`. Elles sont petites
// par nature — une ligne par dossier, par exercice ou par taux d'un encaissement — donc la pagination ne s'y
// déclenchera jamais en pratique. Ce n'est pas une raison de les traiter à part : un mécanisme dont la justesse
// dépend de la petitesse des données est un mécanisme qui tombera le jour où elles grandissent.
//
// `pieces_hors_de_france_taux` (ligne 28.5, étape e2) en fait DIX, et sept dans le plan d'export : une ligne par code et
// par taux d'une version de la fiche « hors de France », petite par nature elle aussi.
// Le plan comptable d'un dossier et le catalogue des rôles (ligne 43, étape PC1) en ont aussi une à eux — DOUZE tables
// en tout, huit dans le plan d'export, où le catalogue n'entre pas : le dossier et le rôle (une ligne par rôle que le
// dossier règle, trente-deux au plus) ; le rôle. Le catalogue est le premier PARENT du
// graphe dont la clé ne s'appelle pas `id` : c'est sur elle que `liensPerdus` compare, et que la restauration lit, dans
// la base d'arrivée, les rôles qu'un plan désigne (`referencesExternes`).
//
// `devis_numerotation` (espace client, étape P5) en fera TREIZE, et neuf dans le plan d'export, le jour où ses
// migrations seront exportées : une ligne par dossier et par année, comme `facture_numerotation`.
//
// Les sources d'une déclaration d'e-reporting (ligne 28.5, étape e5b1) en ont une aussi — la déclaration, le genre et la
// source : une ligne par fiche, facture ou encaissement déclaré —, ce qui porte le compte à TREIZE tables, neuf dans le
// plan d'export (quatorze et dix avec la série des devis).
export const CLES_PRIMAIRES_PREVUES: Readonly<Record<string, readonly string[]>> = {
  cabinet_admins: ['user_id'],
  connexions_plateformes: ['dossier_id'],
  contacts_numerotation: ['dossier_id'],
  declarations_ereporting_sources: ['declaration_id', 'genre', 'source_id'],
  devis_numerotation: ['dossier_id', 'annee'],
  encaissements_factures_taux: ['encaissement_id', 'taux'],
  exercices_valides: ['dossier_id', 'annee'],
  lignes_d_affectation: ['affectation_id', 'rang'],
  facture_numerotation: ['dossier_id', 'annee', 'type'],
  factures_importees: ['facture_id'],
  originaux_liberes: ['chemin'],
  lectures_directes_d_extract_piece: ['compte', 'jour'],
  receptions_reservees: ['empreinte'],
  envois_du_jour: ['dossier_id', 'jour'],
  pages_du_jour: ['dossier_id', 'jour'],
  options_des_cabinets: ['cabinet_id', 'module'],
  plan_comptable_cabinet: ['cabinet_id', 'role'],
  pieces_hors_de_france_taux: ['fiche_id', 'code_tva', 'taux'],
  plan_comptable_dossier: ['dossier_id', 'role'],
  previsionnels_bancaires: ['dossier_id'],
  professions_a_seuils_propres: ['dossier_id'],
  roles_comptables: ['role'],
  super_admins: ['user_id'],
  superpdp_credentials: ['dossier_id'],
  taux_change_bce: ['date', 'devise'],
}

// Les clés telles qu'elles s'appliquent AUJOURD'HUI : sans la série des devis tant que ses migrations ne sont pas exportées.
// (Les articles ont la clé commune, `id` : ils n'ont pas de ligne ici ; les contacts non plus.)
export const CLES_PRIMAIRES: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  Object.entries(CLES_PRIMAIRES_PREVUES).filter(([table]) => auPlanAujourdHui(table)),
)

/** La clé primaire d'une table — `id` sauf exception déclarée. */
export function clePrimaire(table: string): readonly string[] {
  return CLES_PRIMAIRES[table] ?? ['id']
}

// L'identité d'une ligne, sous une forme comparable : ce qui permet de dire « cette ligne-là est déjà
// en base ». Les valeurs sont séparées par un caractère que n'emploie aucun identifiant du schéma,
// sinon deux clés composites différentes pourraient se confondre en une seule chaîne.
export function identiteLigne(table: string, ligne: Record<string, unknown>): string {
  return clePrimaire(table).map((colonne) => String(ligne[colonne])).join('\u0000')
}

// LES COLONNES GÉNÉRÉES — celles que la base CALCULE (`generated always as (…) stored`) —, lues de l'export du schéma et
// du catalogue de la production le 11/10/2026 : une seule, l'empreinte du texte lu (migration 20260919142532).
//
// Postgres refuse qu'une insertion y écrive quoi que ce soit, la valeur qu'il aurait calculée comme NULL, et il le refuse
// avant d'avoir lu une ligne (428C9, « cannot insert a non-DEFAULT value into column »). Or la sauvegarde lit des lignes
// ENTIÈRES (`select('*')`), et PostgREST insère toute colonne que nomme une ligne du lot (l'union de leurs clés) :
// jusqu'au 11/10/2026, la restauration d'un dossier qui avait un texte lu s'arrêtait sur `piece_textes_ocr`, une
// cinquantaine de tables déjà écrites (défaut relevé à l'étape e5b1). Le plan de réinsertion RETIRE désormais ces
// colonnes de chaque ligne qu'il envoie (`sansColonnesGenerees`), et la base les recalcule de ce qui est restauré.
//
// La sauvegarde, elle, continue de les LIRE, et c'est voulu : remplacer `*` par une liste de colonnes ferait une liste
// d'inclusion tenue à la main, qu'une colonne ajoutée demain quitterait sans un mot ; les sauvegardes déjà écrites les
// portent, et doivent se restaurer telles quelles ; et la valeur lue reste le témoin du recalcul, que l'essai de
// restauration compare à celle de la base d'arrivée (`supabase/essais/restauration.sql`).
//
// `sauvegardeColonnesGenerees.test.ts` confronte cette liste à l'export du schéma, dans les deux sens, et vérifie
// qu'aucune de ces colonnes n'est une clé ni un lien que le plan lit ; `restaurationEssai.test.ts`, à celle que l'essai
// recopie.
export const COLONNES_GENEREES: Readonly<Record<string, readonly string[]>> = {
  piece_textes_ocr: ['texte_md5'],
}

/**
 * Les lignes d'une table telles que la restauration les envoie : sans les colonnes que la base calcule. Des copies, et
 * seulement pour une table qui en a — la sauvegarde reçue reste intacte (`liensPerdus` et la vérification la relisent).
 */
export function sansColonnesGenerees(table: string, lignes: Record<string, unknown>[]): Record<string, unknown>[] {
  const generees = COLONNES_GENEREES[table] ?? []
  if (generees.length === 0) return lignes
  return lignes.map((ligne) => Object.fromEntries(Object.entries(ligne).filter(([colonne]) => !generees.includes(colonne))))
}

/** Une violation de l'ordre : un enfant placé avant son parent, ou une table absente de l'ordre. */
export interface ViolationOrdre {
  enfant: string
  parent: string
  motif: 'parent_apres_enfant' | 'table_absente_de_lordre'
}

// Vérifie qu'un ordre de restauration respecte bien toutes les dépendances.
//
// Sert de garde-fou permanent : ORDRE_RESTAURATION est une liste figée, écrite à la main à partir
// d'un calcul. Le jour où une relation est ajoutée au schéma sans reclasser la liste, ce contrôle le
// dit — au lieu de laisser la découverte pour la nuit où on restaure vraiment.
//
// Les auto-références sont ignorées : elles ne peuvent être satisfaites par aucun ordre de TABLES (voir
// TABLES_AUTO_REFERENCEES et TABLES_AUTO_REFERENCEES_PAR_VAGUES), et les compter comme violations rendrait le
// contrôle toujours rouge.
export function violationsOrdre(
  ordre: readonly string[],
  relations: readonly Relation[] = TOUS_LES_LIENS,
): ViolationOrdre[] {
  const rang = new Map(ordre.map((table, i) => [table, i]))
  const violations: ViolationOrdre[] = []

  for (const relation of relations) {
    if (relation.enfant === relation.parent) continue
    // Un enfant que la restauration d'un dossier n'écrit jamais — une table `global`, que la base d'arrivée porte déjà —
    // n'attend aucun parent : `cabinets.dossier_du_cabinet` (LM1) pointe un dossier, alors que le cabinet précède tout
    // dossier. Une table globale qui serait restaurée ne l'est pas : la règle ne vaut que pour elles.
    if (CHEMINS_DOSSIER_PREVUS[relation.enfant]?.acces === 'global') continue
    const rangEnfant = rang.get(relation.enfant)
    const rangParent = rang.get(relation.parent)
    if (rangEnfant === undefined || rangParent === undefined) {
      violations.push({ enfant: relation.enfant, parent: relation.parent, motif: 'table_absente_de_lordre' })
      continue
    }
    // `>=` et non `>`, bien que l'égalité soit aujourd'hui inatteignable : deux tables distinctes ont
    // toujours des rangs distincts, et le seul cas d'égalité — une table et elle-même — est écarté
    // juste au-dessus. La borne large est donc équivalente à la borne stricte en l'état, et aucun
    // test ne peut les distinguer. Elle est gardée parce qu'elle cesse de l'être dès qu'on touche à
    // l'exemption des auto-références au-dessus : `>` laisserait alors passer en silence une table
    // déclarée parente d'elle-même, qu'aucun ordre ne peut satisfaire.
    if (rangParent >= rangEnfant) {
      violations.push({ enfant: relation.enfant, parent: relation.parent, motif: 'parent_apres_enfant' })
    }
  }
  return violations
}

// Comment atteindre, pour chaque table, les lignes qui appartiennent à UN dossier.
//
// Le piège que ça ferme : trente-deux des quarante tables portent une colonne `dossier_id`, et on
// serait tenté d'écrire « pour chaque table, WHERE dossier_id = ? ». Deux tables n'en ont pas et ne
// sont atteignables que par leur parent — `facture_lignes` par sa facture, `mouvements_cca` par son
// compte courant. Un export naïf rendrait zéro ligne pour ces deux-là, sans la moindre erreur : toutes
// les lignes de facture et tous les mouvements de compte courant perdus, en silence. C'est la même
// classe de panne que les liens en SET NULL plus haut, et elle mérite la même méfiance.
//
// Le piège suivant, découvert en écrivant l'export réel, et bien plus coûteux : `dossier_id` est
// NULLABLE sur deux tables — `categories` et `natures_immobilisation`. Elles mélangent les lignes
// propres à un dossier et des lignes PARTAGÉES par tous, marquées d'un `dossier_id` nul. Or en SQL une
// comparaison avec NULL n'est jamais vraie : `WHERE dossier_id = <le dossier>` écarte les lignes
// partagées sans le dire. C'est mot pour mot le défaut du filtre de période sur les pièces sans date,
// revenu sur une autre colonne.
//
// Ce qu'il coûtait ici, mesuré en production le 18/09/2026 : les DIX catégories et les HUIT natures
// d'immobilisation du cabinet sont partagées, aucune n'appartient à un dossier. Un export « direct »
// rendait donc zéro ligne pour ces deux tables, pendant que les 28 pièces catégorisées du cabinet —
// toutes les 28 — et une immobilisation sur deux les pointaient. (Un premier comptage annonçait 76 :
// il additionnait les pièces SANS catégorie, qu'une jointure externe range du même côté que celles
// sur catégorie partagée. Le fait ne change pas, le chiffre si.)
// Et `pieces.categorie_id` comme `immobilisations.nature_id`
// sont en NO ACTION : la restauration se serait arrêtée net sur `pieces`, la plus grosse table de la
// chaîne, sans que rien en aval ne soit tenté. D'où `partage`, qui lit les deux.
//
// Ce qui reste dehors, et la règle qui le décide : une table est exclue de l'export d'un dossier
// uniquement si RIEN dans l'export ne la pointe. Les taux de change, les super-administrateurs et les
// cabinets eux-mêmes remplissent cette condition — sauf `cabinets`, que `dossiers.cabinet_id` pointe,
// et qui est donc un prérequis explicite de la base d'arrivée (voir `referencesExternes`) ; de même le
// catalogue des rôles comptables, que le plan d'un dossier pointe (`PARENTS_HORS_PLAN_VOULUS`). Les tables
// de niveau cabinet sont dehors pour une raison de sens, pas de graphe : elles décrivent qui dirige le
// cabinet et quelles règles il partage, pas ce que contient un dossier. Les embarquer ferait
// réinsérer, en restaurant un client, la liste des administrateurs du cabinet.
//
// Cette règle n'est pas une intention : `parentsHorsPlan` la vérifie à chaque exécution des tests.
export type CheminDossier =
  /** La ligne `dossiers` elle-même : c'est ce qu'on restaure, tout le reste y pend. */
  | { acces: 'le_dossier' }
  /** `dossier_id` NOT NULL : toutes les lignes du dossier, et rien d'autre. */
  | { acces: 'direct' }
  /**
   * `dossier_id` NULLABLE : la table mélange les lignes d'un dossier et des lignes PARTAGÉES entre
   * tous (`dossier_id` nul). Les deux doivent être lues — voir le commentaire ci-dessous, c'est le
   * piège qui rendait cet export inexploitable.
   */
  | { acces: 'partage' }
  /** Pas de `dossier_id` : les lignes se prennent par les identifiants déjà lus dans `parent`. */
  | { acces: 'par_parent'; parent: string; colonne: string }
  /** Table de niveau cabinet : elle décrit le cabinet, pas le dossier — hors de cet export. */
  | { acces: 'cabinet' }
  /** Référentiel que rien dans l'export ne pointe : hors de cet export lui aussi. */
  | { acces: 'global' }

export const CHEMINS_DOSSIER_PREVUS: Readonly<Record<string, CheminDossier>> = {
  cabinets: { acces: 'global' },
  super_admins: { acces: 'global' },
  taux_change_bce: { acces: 'global' },
  roles_comptables: { acces: 'global' },

  dossiers: { acces: 'le_dossier' },
  cabinet_admins: { acces: 'cabinet' },
  tiers_categories_cabinet: { acces: 'cabinet' },
  originaux_liberes: { acces: 'cabinet' },
  copies_des_fichiers: { acces: 'cabinet' },
  options_des_cabinets: { acces: 'cabinet' },
  plan_comptable_cabinet: { acces: 'cabinet' },
  // Le journal de consommation de l'assistant (ASSIST-Q1) : la consommation du cabinet, pas du dossier.
  consommations_de_l_assistant: { acces: 'cabinet' },
  // Les sauvegardes téléchargées (SAUVQ1-Q1) : une sauvegarde ne porte pas sa propre trace.
  sauvegardes_telechargees: { acces: 'cabinet' },
  // Les journaux d'extract-piece et de receive-email (EDGE-Q1, EDGE-Q2) : aucune session ne les lit, rien ne s'en restaure.
  lectures_directes_d_extract_piece: { acces: 'cabinet' },
  receptions_reservees: { acces: 'cabinet' },
  // Les deux compteurs du jour (321 et 322) : aucune session ne les lit, rien ne s'en restaure.
  envois_du_jour: { acces: 'cabinet' },
  pages_du_jour: { acces: 'cabinet' },

  categories: { acces: 'partage' },
  natures_immobilisation: { acces: 'partage' },

  facture_lignes: { acces: 'par_parent', parent: 'factures_emises', colonne: 'facture_id' },
  mouvements_cca: { acces: 'par_parent', parent: 'comptes_courants_associes', colonne: 'compte_id' },

  a_nouveaux: { acces: 'direct' },
  agent_conversations: { acces: 'direct' },
  comptes_bancaires: { acces: 'direct' },
  comptes_courants_associes: { acces: 'direct' },
  connexions_bancaires: { acces: 'direct' },
  connexions_plateformes: { acces: 'direct' },
  controles_releves_bancaires: { acces: 'direct' },
  cotisations_declarees: { acces: 'direct' },
  declarations_ereporting: { acces: 'direct' },
  declarations_ereporting_sources: { acces: 'direct' },
  declarations_tva: { acces: 'direct' },
  devis: { acces: 'direct' },
  devis_factures: { acces: 'direct' },
  devis_numerotation: { acces: 'direct' },
  documents_divers: { acces: 'direct' },
  dossier_assignations: { acces: 'direct' },
  dossier_permanent: { acces: 'direct' },
  documents_cabinet: { acces: 'direct' },
  lectures_documents: { acces: 'direct' },
  demandes_cabinet: { acces: 'direct' },
  demandes_reponses: { acces: 'direct' },
  relances_demandes: { acces: 'direct' },
  paiements_declares: { acces: 'direct' },
  pieces_vues: { acces: 'direct' },
  notes_de_frais: { acces: 'direct' },
  modeles_lettre_de_mission: { acces: 'direct' },
  lettres_de_mission: { acces: 'direct' },
  honoraires_factures: { acces: 'direct' },
  honoraires_deposes: { acces: 'direct' },
  paquets_d_archive_telecharges: { acces: 'direct' },
  conservations_des_dossiers: { acces: 'direct' },
  ecritures_brouillon: { acces: 'direct' },
  emails_envoyes: { acces: 'direct' },
  emprunts: { acces: 'direct' },
  encaissements_factures: { acces: 'direct' },
  encaissements_factures_taux: { acces: 'direct' },
  exercices_clotures: { acces: 'direct' },
  exercices_valides: { acces: 'direct' },
  facture_numerotation: { acces: 'direct' },
  facture_superpdp_events: { acces: 'direct' },
  factures_emises: { acces: 'direct' },
  immobilisations: { acces: 'direct' },
  informations_dossier: { acces: 'direct' },
  justificatifs_proposes: { acces: 'direct' },
  lettrages_manuels: { acces: 'direct' },
  lignes_bancaires: { acces: 'direct' },
  memberships: { acces: 'direct' },
  trace_des_droits: { acces: 'direct' },
  adresses_des_acces_retires: { acces: 'direct' },
  auteurs_des_ouvertures: { acces: 'direct' },
  situations_publiees: { acces: 'direct' },
  previsions_publiees: { acces: 'direct' },
  seuils_du_chiffre_d_affaires: { acces: 'direct' },
  hausses_vues_avec_le_client: { acces: 'direct' },
  reglages_d_export: { acces: 'direct' },
  exports_vers_un_logiciel: { acces: 'direct' },
  imports_assurance_maladie: { acces: 'direct' },
  paiements_assurance_maladie: { acces: 'direct' },
  remplacements_assurance_maladie: { acces: 'direct' },
  paiements_assurance_maladie_mouvements: { acces: 'direct' },
  cles_des_lots_teletransmission: { acces: 'direct' },
  imports_factures_assurance_maladie: { acces: 'direct' },
  factures_assurance_maladie: { acces: 'direct' },
  lots_teletransmission_importes: { acces: 'direct' },
  saisies_2035: { acces: 'direct' },
  saisies_2035e: { acces: 'direct' },
  stocks_de_cloture: { acces: 'direct' },
  sorties_d_immobilisations: { acces: 'direct' },
  vehicules_au_reel: { acces: 'direct' },
  parts_professionnelles_des_biens: { acces: 'direct' },
  deductions_du_medecin: { acces: 'direct' },
  categories_couvertes_par_les_2_pourcent: { acces: 'direct' },
  recettes_d_avant_la_reprise: { acces: 'direct' },
  retraits_d_imports_de_releve: { acces: 'direct' },
  professions_a_seuils_propres: { acces: 'direct' },
  natures_de_recette_pour_la_franchise: { acces: 'direct' },
  exercices: { acces: 'direct' },
  affectations_du_resultat: { acces: 'direct' },
  lignes_d_affectation: { acces: 'direct' },
  imports_factures: { acces: 'direct' },
  factures_importees: { acces: 'direct' },
  modeles_numerotation: { acces: 'direct' },
  continuite_des_series: { acces: 'direct' },
  pieces_des_factures_reprises: { acces: 'direct' },
  debuts_d_activite: { acces: 'direct' },
  parametres_des_cotisations: { acces: 'direct' },
  notes_internes: { acces: 'direct' },
  packs: { acces: 'direct' },
  piece_commentaires: { acces: 'direct' },
  piece_textes_ocr: { acces: 'direct' },
  pieces: { acces: 'direct' },
  pieces_ecartees_ereporting: { acces: 'direct' },
  pieces_hors_de_france: { acces: 'direct' },
  pieces_hors_de_france_taux: { acces: 'direct' },
  plan_comptable_dossier: { acces: 'direct' },
  precisions_mouvements: { acces: 'direct' },
  previsionnels_bancaires: { acces: 'direct' },
  references_annuelles: { acces: 'direct' },
  references_postes_annuels: { acces: 'direct' },
  regimes_ereporting: { acces: 'direct' },
  reglements_groupes: { acces: 'direct' },
  regles_affectation_bancaire: { acces: 'direct' },
  regles_bancaires_ignorees: { acces: 'direct' },
  revision_justifications: { acces: 'direct' },
  revision_preuves: { acces: 'direct' },
  revision_conclusions: { acces: 'direct' },
  revision_notes: { acces: 'direct' },
  revision_revues: { acces: 'direct' },
  revision_seuils: { acces: 'direct' },
  revision_explications: { acces: 'direct' },
  soldes_reportes: { acces: 'direct' },
  sous_dossiers: { acces: 'direct' },
  statuts_factures_recus: { acces: 'direct' },
  superpdp_credentials: { acces: 'direct' },
  supplements: { acces: 'direct' },
  tiers_categories: { acces: 'direct' },
  transmissions_encaissements: { acces: 'direct' },
  transmissions_factures: { acces: 'direct' },
  vehicules: { acces: 'direct' },
  ventilations_bancaires: { acces: 'direct' },
  volet_social_pamc: { acces: 'direct' },
  pieces_jointes_ecartees: { acces: 'direct' },
  articles: { acces: 'direct' },
  adresses_reception: { acces: 'direct' },
  contacts: { acces: 'direct' },
  contacts_numerotation: { acces: 'direct' },
  parametres_facturation: { acces: 'direct' },
  designations_des_pieces: { acces: 'direct' },
  operations_caisse: { acces: 'direct' },
  provisions: { acces: 'direct' },
  operations_inventaire: { acces: 'direct' },
  inventaires_declares: { acces: 'direct' },
  ecritures_libres: { acces: 'direct' },
}

// Les chemins tels qu'ils s'appliquent AUJOURD'HUI : sans les tables des devis, des articles, des adresses de réception, des
// contacts, des paramètres de facturation ni du journal des désignations tant que leurs migrations ne sont pas exportées.
export const CHEMINS_DOSSIER: Readonly<Record<string, CheminDossier>> = Object.fromEntries(
  Object.entries(CHEMINS_DOSSIER_PREVUS).filter(([table]) => auPlanAujourdHui(table)),
)

/** Une étape du plan de lecture d'un dossier, dans l'ordre où elle doit être exécutée. */
export interface EtapeExport {
  table: string
  chemin: CheminDossier
}

// Le plan de lecture d'un dossier : les tables à lire, dans un ordre où chaque table atteignable
// seulement par son parent vient APRÈS lui — sans quoi on n'aurait pas encore les identifiants
// nécessaires pour la lire.
//
// L'ordre de restauration convient tel quel, puisqu'un parent y précède toujours ses enfants ; on le
// réutilise plutôt que d'en tenir un second, qui finirait par diverger.
//
// Sont exclues les tables que rien dans l'export ne pointe (`global`) et celles qui décrivent le
// cabinet plutôt que le dossier (`cabinet`). Attention à ne pas confondre avec `partage` : une ligne
// partagée est bien dans l'export, parce que les pièces du dossier la pointent — ce qui la distingue
// d'un référentiel, c'est qu'elle sera réinsérée seulement si elle manque (voir `estLignePartagee`).
export function planExportDossier(
  ordre: readonly string[] = ORDRE_RESTAURATION,
  chemins: Readonly<Record<string, CheminDossier>> = CHEMINS_DOSSIER,
): EtapeExport[] {
  return ordre
    .map((table) => ({ table, chemin: chemins[table] }))
    .filter((e): e is EtapeExport => e.chemin != null && e.chemin.acces !== 'global' && e.chemin.acces !== 'cabinet')
}

// Vrai quand la ligne appartient à tout le cabinet plutôt qu'au dossier exporté.
//
// Se lit dans la donnée elle-même (`dossier_id` nul) plutôt que dans une déclaration à tenir à jour à
// côté : une seconde liste finirait par diverger de la première, et rien ne le dirait.
//
// La conséquence est au moment de la restauration : une ligne partagée est réinsérée SEULEMENT si elle
// manque. Elle ne se réécrit jamais — une catégorie renommée depuis la sauvegarde, ou dont le compte
// comptable a été corrigé, appartient à tous les dossiers du cabinet, et restaurer un client n'est pas
// une raison de la ramener en arrière pour les autres.
export function estLignePartagee(table: string, ligne: Record<string, unknown>): boolean {
  return CHEMINS_DOSSIER[table]?.acces === 'partage' && ligne.dossier_id == null
}

/** Une table dont on ne saurait pas lire les lignes : elle serait absente de tout export, en silence. */
export interface TableSansChemin {
  table: string
  motif: 'chemin_non_declare' | 'parent_lu_trop_tard'
}

// Le garde-fou permanent sur la carte ci-dessus.
//
// Deux façons de perdre une table sans s'en apercevoir : ne pas déclarer son chemin du tout — elle
// sort alors de l'export sans un mot — ou déclarer un parent lu APRÈS elle, auquel cas on chercherait
// ses lignes avec une liste d'identifiants encore vide, ce qui rend zéro ligne et aucune erreur.
export function tablesSansChemin(
  ordre: readonly string[] = ORDRE_RESTAURATION,
  chemins: Readonly<Record<string, CheminDossier>> = CHEMINS_DOSSIER,
): TableSansChemin[] {
  const rang = new Map(ordre.map((table, i) => [table, i]))
  const problemes: TableSansChemin[] = []

  for (const table of ordre) {
    const chemin = chemins[table]
    if (!chemin) {
      problemes.push({ table, motif: 'chemin_non_declare' })
      continue
    }
    if (chemin.acces !== 'par_parent') continue
    const rangParent = rang.get(chemin.parent)
    if (rangParent === undefined || rangParent >= rang.get(table)!) {
      problemes.push({ table, motif: 'parent_lu_trop_tard' })
    }
  }
  return problemes
}

/** Une table que l'export pointe sans la lire : la restauration s'arrêtera dessus. */
export interface ParentHorsPlan {
  parent: string
  /** Les tables du plan qui la pointent. */
  pointeePar: string[]
  /** Vrai quand le lien accepte NULL : la restauration pourrait passer en sacrifiant le lien. */
  effacable: boolean
}

// L'invariant qui aurait évité le défaut des lignes partagées, et qui l'évitera la prochaine fois.
//
// La règle est simple et se vérifie toute seule : si une table du plan pointe une table absente du
// plan, alors la restauration butera dessus — soit Postgres refuse (NO ACTION), soit il faut sacrifier
// le lien. Deux exceptions sont légitimes, et elles doivent être VOULUES, pas subies
// (`PARENTS_HORS_PLAN_VOULUS`) : `cabinets`, qu'un export de dossier ne contient délibérément pas et que
// la base d'arrivée doit déjà porter ; et `roles_comptables`, le catalogue des rôles du plan comptable
// (ligne 43, étape PC1), qu'une migration pose dans toute base — une sauvegarde qui le porterait
// réécrirait, en restaurant un client, les défauts de l'application pour tous les dossiers. La base
// d'arrivée doit connaître chaque rôle que le plan du dossier désigne : `referencesExternes` les nomme,
// et la restauration les y lit avant d'écrire.
//
// Écrit après coup : `categories` et `natures_immobilisation` étaient lues avec un filtre qui rendait
// zéro ligne, donc absentes de fait de tout export, pendant que les pièces et les immobilisations les
// pointaient. Ce contrôle-là l'aurait dit dès la première exécution des tests.
export const PARENTS_HORS_PLAN_VOULUS: readonly string[] = ['cabinets', 'roles_comptables']

export function parentsHorsPlan(
  ordre: readonly string[] = ORDRE_RESTAURATION,
  chemins: Readonly<Record<string, CheminDossier>> = CHEMINS_DOSSIER,
): ParentHorsPlan[] {
  const dansLePlan = new Set(planExportDossier(ordre, chemins).map((e) => e.table))
  const parTable = new Map<string, ParentHorsPlan>()

  for (const relation of TOUS_LES_LIENS) {
    if (!dansLePlan.has(relation.enfant)) continue
    if (dansLePlan.has(relation.parent)) continue
    // Une table sans chemin déclaré relève de `tablesSansChemin`, qui le dit mieux : la compter ici
    // aussi ferait deux alertes pour un seul défaut.
    if (chemins[relation.parent] == null) continue

    const deja = parTable.get(relation.parent)
    if (deja) {
      if (!deja.pointeePar.includes(relation.enfant)) deja.pointeePar.push(relation.enfant)
      // Un parent pointé par plusieurs liens n'est effaçable que si TOUS le sont : il suffit d'un
      // lien obligatoire pour que la restauration s'arrête.
      deja.effacable = deja.effacable && relation.aLaSuppression === 'met_a_null'
      continue
    }
    parTable.set(relation.parent, {
      parent: relation.parent,
      pointeePar: [relation.enfant],
      effacable: relation.aLaSuppression === 'met_a_null',
    })
  }

  return [...parTable.values()].sort((a, b) => a.parent.localeCompare(b.parent))
}

// L'ordre de SUPPRESSION est l'inverse exact de l'ordre de restauration : on retire les enfants avant
// les parents. Déduit plutôt que réécrit — deux listes à tenir finiraient par diverger, et la seconde
// ne serait vérifiée par personne.
export function ordreSuppression(ordre: readonly string[] = ORDRE_RESTAURATION): string[] {
  return [...ordre].reverse()
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// Ce qu'une sauvegarde de données ne contient pas — et qu'il faudra pourtant pour la restaurer.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Une colonne qui pointe un compte utilisateur (`auth.users`), table que ce chemin ne sauvegarde pas. */
export interface PrerequisCompte {
  table: string
  colonne: string
  /**
   * Vrai quand la colonne est NOT NULL : on ne met pas NULL dans une colonne qui le refuse. Faux, la
   * colonne accepte NULL, mais elle garde sa clé étrangère vers `auth.users` (toutes les quatorze,
   * `sauvegarde.test.ts`) et la restauration réinsère la valeur TELLE QUELLE : un compte absent l'arrête
   * aussi, sur la première ligne qui le cite (23503, `pieces_uploaded_by_fkey` — docs-plan-de-reprise#2,
   * relecture du 01/01/2027). Rien ici ne met à nul l'auteur d'un compte absent : ce serait perdre un lien
   * sans le dire. La distinction ne dit que ce qu'un tel effacement coûterait, s'il était choisi un jour.
   */
  obligatoire: boolean
}

// Les quatorze colonnes du schéma `public` qui pointent `auth.users`, lues de pg_constraint le
// 18/09/2026 comme le reste de ce fichier.
//
// RELATIONS les exclut volontairement, et c'est justifié : `auth.users` n'appartient pas à
// l'application, ce chemin ne la sauvegarde pas et ne la restaurera pas. Mais les taire entièrement
// revient à laisser croire qu'un export de données suffit à remonter un dossier. Il ne suffit pas :
// quatre tables du plan d'export portent un compte en NOT NULL — `cabinet_admins`,
// `dossier_assignations`, `memberships` et `packs` —, et les dix autres colonnes, qui acceptent NULL,
// gardent leur clé vers `auth.users`. Une restauration dans une base dont un seul de ces comptes a
// disparu s'arrête net sur la première ligne qui le cite : les accès clients, les affectations
// d'équipe, les packs, mais aussi les pièces (leur déposant), les commentaires, les e-mails envoyés.
//
// Autrement dit : la sauvegarde des données et celle des comptes sont deux sauvegardes, pas une. Les
// lister ici, hors de RELATIONS, dit les deux choses à la fois — elles ne sont pas restaurées, et
// elles sont exigées.
export const PREREQUIS_AUTH: readonly PrerequisCompte[] = [
  { table: 'agent_conversations', colonne: 'created_by', obligatoire: false },
  { table: 'cabinet_admins', colonne: 'user_id', obligatoire: true },
  { table: 'comptes_courants_associes', colonne: 'created_by', obligatoire: false },
  { table: 'dossier_assignations', colonne: 'user_id', obligatoire: true },
  { table: 'emails_envoyes', colonne: 'envoye_par', obligatoire: false },
  { table: 'emprunts', colonne: 'created_by', obligatoire: false },
  { table: 'memberships', colonne: 'user_id', obligatoire: true },
  { table: 'mouvements_cca', colonne: 'created_by', obligatoire: false },
  { table: 'packs', colonne: 'generated_by', obligatoire: true },
  { table: 'piece_commentaires', colonne: 'auteur_id', obligatoire: false },
  { table: 'pieces', colonne: 'uploaded_by', obligatoire: false },
  { table: 'previsionnels_bancaires', colonne: 'updated_by', obligatoire: false },
  { table: 'super_admins', colonne: 'user_id', obligatoire: true },
  { table: 'supplements', colonne: 'created_by', obligatoire: false },
]

/** Les comptes utilisateurs dont une sauvegarde dépend, séparés selon ce que coûte leur absence. */
export interface ComptesRequis {
  /** Cités par une colonne NOT NULL : sans eux, la restauration s'arrête. */
  obligatoires: string[]
  /** Cités par une colonne qui accepte NULL mais garde sa clé vers `auth.users` : sans eux AUSSI, la
   *  restauration s'arrête (23503), aucune valeur n'étant mise à nul en chemin (docs-plan-de-reprise#2).
   *  À recréer avec leur UUID comme les autres ; la liste ne dit que la nature de la colonne. */
  facultatifs: string[]
}

/** Ce que la carte de la sauvegarde et celle de la restauration disent des comptes : TOUS, la colonne NOT NULL ou non, doivent
 *  exister avec leur identifiant d'origine, sans quoi la restauration s'arrête (docs-plan-de-reprise#2 : les cartes ne disaient
 *  que les comptes des colonnes NOT NULL, et le plan quatre colonnes). Nul quand la sauvegarde n'en cite aucun. */
export function comptesDitsPourLaRestauration(comptes: ComptesRequis): string | null {
  const n = comptes.obligatoires.length + comptes.facultatifs.length
  if (n === 0) return null
  return `Pour restaurer cette sauvegarde, ${accorderLeGroupe(n, 'compte[s] utilisateur[s]')} `
    + `${formeDuGroupe(n, '[doit|doivent] exister avec [son|leur] identifiant d’origine (le manifeste [le|les] liste) : sans [lui|l’un d’eux]')}, `
    + 'la restauration s’arrêtera sur la première ligne qui le cite — un accès client, une affectation d’équipe, un pack, '
    + 'mais aussi une pièce, un commentaire ou un e-mail dont il est l’auteur.'
}

// Les comptes qu'il faudra avoir sous la main avant de restaurer cette sauvegarde-ci.
//
// À exécuter en même temps que `liensPerdus`, et pour la même raison : savoir avant d'écrire la
// première ligne, plutôt que de le découvrir sur la trente-septième table.
//
// Un compte qui figure dans les deux colonnes est obligatoire — c'est le cas dès qu'un même
// utilisateur a, par exemple, généré un pack et déposé une pièce.
export function comptesRequis(contenu: Contenu): ComptesRequis {
  const obligatoires = new Set<string>()
  const facultatifs = new Set<string>()

  for (const prerequis of PREREQUIS_AUTH) {
    const lignes = contenu[prerequis.table]
    if (!lignes) continue
    for (const ligne of lignes) {
      const valeur = ligne[prerequis.colonne]
      if (valeur == null) continue
      ;(prerequis.obligatoire ? obligatoires : facultatifs).add(String(valeur))
    }
  }

  for (const compte of obligatoires) facultatifs.delete(compte)
  return { obligatoires: [...obligatoires].sort(), facultatifs: [...facultatifs].sort() }
}

/** Une ligne que la sauvegarde suppose déjà présente dans la base d'arrivée. */
export interface ReferenceExterne {
  table: string
  colonne: string
  /** La table parente, absente de la sauvegarde. */
  parent: string
  /** Les identifiants attendus, sans doublon. */
  valeurs: string[]
}

// L'envers exact de `liensPerdus` : ce que celui-ci ignore délibérément, celui-ci le nomme.
//
// `liensPerdus` passe son chemin quand la table parente est absente de la sauvegarde, et il a raison —
// un export d'un seul dossier ne contient pas `cabinets`, ce n'est pas une faute. Mais le silence
// laissait ces lignes-là sans statut : ni perdues, ni garanties. Or elles décident du succès de la
// restauration tout autant que les autres, à ceci près qu'elles ne dépendent pas de la sauvegarde
// mais de la base d'arrivée.
//
// Concrètement, sur un export de dossier : la ligne `cabinets` du cabinet propriétaire. Sans elle,
// `dossiers.cabinet_id` échoue à la toute première table, et rien d'autre ne sera tenté.
export function referencesExternes(contenu: Contenu): ReferenceExterne[] {
  const externes: ReferenceExterne[] = []

  for (const relation of TOUS_LES_LIENS) {
    const lignes = contenu[relation.enfant]
    if (!lignes) continue
    // La table parente est là : ses liens relèvent de `liensPerdus`, pas d'ici.
    if (contenu[relation.parent]) continue

    const valeurs = new Set<string>()
    for (const ligne of lignes) {
      const valeur = ligne[relation.colonne]
      if (valeur == null) continue
      valeurs.add(String(valeur))
    }
    if (valeurs.size === 0) continue
    externes.push({
      table: relation.enfant,
      colonne: relation.colonne,
      parent: relation.parent,
      valeurs: [...valeurs].sort(),
    })
  }
  return externes
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// Les anciennes colonnes des notes internes (espace client, étape P0).
// ─────────────────────────────────────────────────────────────────────────────────────────────────

// `pieces.notes` et `documents_divers.notes` portaient les notes internes du cabinet dans des tables que le client du
// dossier LIT. Depuis le 09/10/2026 elles vivent dans `notes_internes`, que le cabinet seul lit (migration
// notes_internes_du_cabinet) ; `dossiers.notes`, qu'aucune ligne n'a jamais remplie, attend avec elles sa suppression
// (question EC-Q7 au cabinet). Plus aucun code ne les écrit, la restauration non plus : elle retire la clé de chaque
// ligne. Une sauvegarde d'hier la porte encore, et la réécrire rendrait au client ce qu'on vient de lui retirer — ou
// échouerait sur une colonne supprimée.
//
// Une note qu'aucune ligne de `notes_internes` ne porte dans la sauvegarde — toutes, pour une sauvegarde faite avant la
// migration, qui n'a pas cette table — y passe, comme la migration les a recopiées : le texte tel qu'écrit, une note
// blanche n'en étant pas une. Une cible qui a déjà sa ligne la garde : c'est elle qui fait foi, l'ancienne colonne
// n'étant plus tenue à jour (une note effacée y reste une ligne au texte vide, jamais retirée — elle ne ressuscite donc
// pas ici). Une note de DOSSIER n'a nulle part où aller : la restauration se refuse plutôt que de la perdre sans le dire.
export const ANCIENNES_COLONNES_DES_NOTES = ['pieces', 'documents_divers', 'dossiers'] as const

/** Une note blanche n'en est pas une : la règle de la recopie, `btrim(notes, E' \t\n\r') <> ''` en base. */
export function noteBlanche(texte: string): boolean {
  return /^[ \t\n\r]*$/.test(texte)
}

export interface ContenuSansAnciennesNotes {
  /** La sauvegarde à écrire : sans les anciennes colonnes, ses notes dans `notes_internes`. */
  contenu: Contenu
  /** Les notes des anciennes colonnes passées dans `notes_internes`. */
  notesRecopiees: number
  /** Ce que la restauration perdrait : elle se refuse. */
  refus: string[]
  /** Ce que deviennent les notes non blanches des pièces et des documents : dit au cabinet avant le clic. */
  bilan: BilanDesAnciennesNotes
}

// Depuis la migration `anciennes_notes_supprimees` (P0, EC-Q7), la base n'a plus les anciennes colonnes : une sauvegarde
// d'avant (formats 1 et 2) se restaure encore — la clé retirée de chaque ligne —, et ce qu'il advient de chaque note
// non blanche se DIT, jamais en silence : déjà gardée au caractère près, recopiée, remplacée par une note reprise depuis
// (qui fait foi, comme à l'écran), ou perdue — sa cible porte une note interne au texte différent, jamais reprise : c'est
// l'ancienne colonne écrite après la recopie, le cas que la garde de la migration refuse en base.
export interface BilanDesAnciennesNotes {
  annotees: number
  dejaGardees: number
  recopiees: number
  remplacees: number
  perdues: number
}

export function phrasesDesAnciennesNotes(bilan: BilanDesAnciennesNotes): string[] {
  if (bilan.annotees === 0) return []
  const phrases = [`${accorderLeGroupe(bilan.annotees, "note[s] des anciennes colonnes des pièces et des documents : la restauration ne [l'|les ]")}`
    + 'écrit plus, seules les notes internes se restaurent.']
  if (bilan.dejaGardees > 0) phrases.push(`${bilan.dejaGardees} déjà dans les notes internes de la sauvegarde, au caractère près : rien ne se perd.`)
  if (bilan.recopiees > 0) phrases.push(accorderLeGroupe(bilan.recopiees, "recopiée[s] dans les notes internes : [sa|leur] cible n'en avait pas."))
  if (bilan.remplacees > 0) phrases.push(accorderLeGroupe(bilan.remplacees, 'remplacée[s] par la note interne reprise depuis, qui fait foi.'))
  if (bilan.perdues > 0) {
    phrases.push(accorderLeGroupe(bilan.perdues, 'perdue[s] : [sa|leur] cible porte une note interne au texte différent, jamais reprise — le '
      + "texte de l'ancienne colonne ne sera pas restauré."))
  }
  return phrases
}

// LA CASE « DOSSIER » D'UNE SAUVEGARDE D'AVANT ELLE (B6b, conception 61, § 6.2). La sauvegarde lit des lignes entières
// (`select('*')`) : sous la migration `case_dossier_de_l_acces`, elle porte d'elle-même `memberships.droit_dossier` et
// `documents_divers.deposant` — aucune table de plus, aucun rang. Une sauvegarde faite AVANT elle n'en porte aucune : restaurée
// après, ses accès reviendraient sans « Dossier » (le défaut, faux) sous « Banque », « Caisse » ou « Achats », que la garde
// laisse passer à l'insertion du super-administrateur, et ses documents sous le compte qui restaure (le défaut, `auth.uid()`).
// D'où `ligneDAvantLaCaseDossier` (lib/caseDossier.ts) sur chaque ligne de ces deux tables — la case vraie comme la migration
// l'a donnée aux accès d'alors, l'auteur nul comme l'historique —, sous le drapeau seul : baissé, la base n'a pas ces colonnes,
// et une ligne qui les nommerait se refuserait. Une ligne qui porte déjà la clé revient telle quelle.
export function avecLaCaseDossierALaRestauration(contenu: Contenu, caseDossierEnBase: boolean): Contenu {
  if (!caseDossierEnBase) return contenu
  const sortie: Contenu = { ...contenu }
  for (const table of ['memberships', 'documents_divers'] as const) {
    const lignes = contenu[table]
    if (lignes) sortie[table] = lignes.map((ligne) => ligneDAvantLaCaseDossier(table, ligne))
  }
  return sortie
}

/** Ce que la restauration écrit d'une sauvegarde : sans les anciennes notes, et la case « Dossier » posée (sous son drapeau). */
export function contenuALaRestauration(sauvegarde: Contenu, caseDossierEnBase: boolean): Contenu {
  return avecLaCaseDossierALaRestauration(sansAnciennesNotes(sauvegarde).contenu, caseDossierEnBase)
}

// Pure, comme le reste de ce fichier : la sauvegarde reçue n'est jamais modifiée — `liensPerdus` et la vérification
// doivent encore pouvoir la lire telle qu'elle est.
export function sansAnciennesNotes(contenu: Contenu): ContenuSansAnciennesNotes {
  const sortie: Contenu = { ...contenu }
  const refus: string[] = []
  const bilan: BilanDesAnciennesNotes = { annotees: 0, dejaGardees: 0, recopiees: 0, remplacees: 0, perdues: 0 }
  // La note interne de chaque cible dans la sauvegarde ; une cible qui en a une la garde.
  const deja = new Map<string, Record<string, unknown>>()
  for (const n of contenu.notes_internes ?? []) {
    if (n.piece_id != null) deja.set(`piece:${String(n.piece_id)}`, n)
    if (n.document_id != null) deja.set(`document:${String(n.document_id)}`, n)
  }
  const recopiees: Record<string, unknown>[] = []
  for (const table of ANCIENNES_COLONNES_DES_NOTES) {
    const lignes = contenu[table]
    if (!lignes) continue
    sortie[table] = lignes.map((ligne) => {
      if (!('notes' in ligne)) return ligne
      const { notes, ...reste } = ligne
      if (typeof notes !== 'string' || noteBlanche(notes)) return reste
      if (table === 'dossiers') {
        refus.push(`La fiche du dossier « ${String(ligne.id)} » porte une note (dossiers.notes) que l'application ne garde `
          + 'plus nulle part : la restaurer la perdrait.')
        return reste
      }
      const cible = table === 'pieces' ? 'piece' : 'document'
      const gardee = deja.get(`${cible}:${String(ligne.id)}`)
      bilan.annotees += 1
      if (!gardee) {
        recopiees.push({ dossier_id: ligne.dossier_id, [cible === 'piece' ? 'piece_id' : 'document_id']: ligne.id, texte: notes })
        bilan.recopiees += 1
      } else if (gardee.texte === notes) {
        bilan.dejaGardees += 1
      } else if (gardee.updated_at !== gardee.created_at) {
        bilan.remplacees += 1
      } else {
        bilan.perdues += 1
      }
      return reste
    })
  }
  if (recopiees.length > 0) sortie.notes_internes = [...(contenu.notes_internes ?? []), ...recopiees]
  return { contenu: sortie, notesRecopiees: recopiees.length, refus, bilan }
}

/**
 * L'identité d'une ligne pour la vérification d'une restauration : sa clé primaire, sauf pour une note interne, qui se
 * reconnaît à sa CIBLE — une note recopiée d'une ancienne colonne n'a d'identifiant qu'une fois écrite (la base le
 * tire), et une cible n'a qu'une note (contraintes uniques de la migration).
 */
export function identiteRestauree(table: string, ligne: Record<string, unknown>): string {
  if (table !== 'notes_internes') return identiteLigne(table, ligne)
  return ligne.piece_id != null ? `piece:${String(ligne.piece_id)}` : `document:${String(ligne.document_id)}`
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────
// Le plan de réinsertion : dans quel ordre écrire, et ce qu'il faut repasser ensuite.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Une table à réinsérer, avec les lignes telles qu'elles doivent partir au PREMIER passage — sans les colonnes que la
 *  base calcule (`COLONNES_GENEREES`). */
export interface EtapeReinsertion {
  table: string
  lignes: Record<string, unknown>[]
}

/** Les valeurs auto-référencées à reposer, une fois toutes les lignes de la table en place. */
export interface SecondePasse {
  table: string
  colonne: string
  valeurs: { id: string; valeur: unknown }[]
}

export interface PlanReinsertion {
  etapes: EtapeReinsertion[]
  secondePasse: SecondePasse[]
  /**
   * Les tables présentes dans la sauvegarde mais absentes de l'ordre de restauration. Elles ne
   * seraient écrites nulle part : un appelant qui les ignore restaure moins qu'il ne croit.
   */
  tablesIgnorees: string[]
}

// Transforme une sauvegarde en la suite d'écritures qui la remet en base.
//
// Pourquoi la seconde passe, exactement : `factures_emises.facture_origine_id` pointe une autre
// facture (un avoir désigne celle qu'il annule). L'essai en base du 18/09/2026 est plus précis que ce
// qu'on croyait — Postgres ACCEPTE un avoir placé avant son origine tant que les deux lignes partent
// dans la MÊME commande INSERT ; il le refuse dès qu'elles partent en deux commandes.
//
// Or une restauration découpe forcément ses écritures en lots : le lot est un paramètre technique, il
// ne doit pas décider si la restauration aboutit. Sans seconde passe, une table restaurée d'un bloc
// passerait et la même table restaurée en deux lots échouerait — le genre de panne qui n'apparaît
// qu'en production, parce que seule la production est assez grosse pour franchir le seuil.
//
// D'où la règle : la colonne part à NULL pour tout le monde, puis on la repose. Le résultat ne dépend
// alors plus d'aucune taille de lot.
//
// Et ce qui s'écrit est la sauvegarde SANS les anciennes colonnes des notes internes, ses notes dans `notes_internes`
// (voir `sansAnciennesNotes`) : la restauration n'écrit pas ce que plus aucun code n'écrit. Ni ce que la base calcule
// (voir `COLONNES_GENEREES`) : chaque étape part sans ses colonnes générées.
export function planReinsertion(
  sauvegarde: Contenu,
  ordre: readonly string[] = ORDRE_RESTAURATION,
): PlanReinsertion {
  const contenu = contenuALaRestauration(sauvegarde, CASE_DOSSIER_PREVUE)
  const etapes: EtapeReinsertion[] = []
  const secondePasse: SecondePasse[] = []

  for (const table of ordre) {
    const lignes = contenu[table]
    if (!lignes || lignes.length === 0) continue

    const parVagues = TABLES_AUTO_REFERENCEES_PAR_VAGUES.filter((a) => a.table === table).map((a) => a.colonne)
    if (parVagues.length > 0) {
      // Les lignes partent telles quelles, liens compris : aucune seconde passe ne les reposerait.
      for (const vague of vaguesParLien(lignes, parVagues)) etapes.push({ table, lignes: vague })
      continue
    }

    const auto = TABLES_AUTO_REFERENCEES.filter((a) => a.table === table)
    if (auto.length === 0) {
      etapes.push({ table, lignes })
      continue
    }

    // Copie plutôt que modification en place : la sauvegarde reçue doit rester intacte, ne serait-ce
    // que pour que `liensPerdus` puisse encore être exécuté dessus après coup.
    const premierePasse = lignes.map((ligne) => ({ ...ligne }))
    for (const { colonne } of auto) {
      const valeurs: { id: string; valeur: unknown }[] = []
      for (const ligne of premierePasse) {
        if (ligne[colonne] == null) continue
        valeurs.push({ id: String(ligne.id), valeur: ligne[colonne] })
        ligne[colonne] = null
      }
      if (valeurs.length > 0) secondePasse.push({ table, colonne, valeurs })
    }
    etapes.push({ table, lignes: premierePasse })
  }

  const connues = new Set(ordre)
  const tablesIgnorees = Object.keys(contenu)
    .filter((table) => !connues.has(table) && contenu[table].length > 0)
    .sort()

  // Les colonnes générées se retirent ICI, une fois pour toutes les étapes — les vagues, la première passe des avoirs et
  // les lignes ordinaires —, après le calcul des vagues et de la seconde passe, qui lisent l'identifiant et les liens de
  // chaque ligne. Aucune colonne générée n'en est un (`sauvegardeColonnesGenerees.test.ts`) ; à cette place, le résultat
  // n'en dépend pas.
  return {
    etapes: etapes.map(({ table, lignes }) => ({ table, lignes: sansColonnesGenerees(table, lignes) })),
    secondePasse,
    tablesIgnorees,
  }
}
