// Faux client Supabase du banc de capture (voir vite.config.ts, vitrine.mjs) — données FICTIVES
// uniquement : aucun nom, aucun montant de ce fichier ne vient d'un dossier réel, et ce doit rester
// vrai (les vrais dossiers porteront des données de patients).
//
// Il ne simule que ce qu'un écran LIT : les filtres `eq`/`in`/`is`/`gte`/`lte` s'appliquent quand la
// colonne existe dans la ligne, `range` pagine et `count` annonce le total — sans quoi `lireTout`
// déclarerait chaque lecture incomplète et les écrans afficheraient leur bandeau au lieu de leurs
// données. Les écritures ne font rien, sauf sous le levier `banc-ecritures` (voir `appliquerEcriture`). Une table absente d'ici est
// lue vide.
//
// Les dossiers de la VALIDATION (d9, d10) tirent leurs écritures, leur numérotation et la 2035 gardée du
// code même de l'application (voir `dossierDeValidation`) : écrits à la main, ils montreraient un écart
// de concordance ou une 2035 « qui ne se retrouve plus » qui ne viendraient que du banc. Ces modules
// n'importent pas le client Supabase, donc ne bouclent pas sur ce fichier.
import { acquisitionsDesBiens, ecritureDeLaDotation } from '../../src/lib/amortissements'
import { ecritureDuMouvement, type MouvementBancaire } from '../../src/lib/affectationBanque'
import { arrondirPourFormulaire, valeursDesCases } from '../../src/lib/cases2035'
import { AUCUNE_SAISIE_2035 } from '../../src/lib/saisies2035'
import { cotisationsComptees, ecritureDeLaCotisation } from '../../src/lib/cotisationRapprochee'
import { calculerDeclaration2035 } from '../../src/lib/declaration2035'
import { calculerCa3, type DonneesTva } from '../../src/lib/declarationTva'
import { lignesPourPiece, piecesAComptabiliser } from '../../src/lib/ecritures'
import type { ModeleComptable } from '../../src/lib/engagement'
import { CHAMPS_BNC_NON_EXPORTES, numeroterFec } from '../../src/lib/fec'
import { COLONNE_DE_VERSION, TABLES_A_VERSION_TENUE } from '../../src/lib/versionTenueParLaBase'
import { ecritureDuForfait } from '../../src/lib/forfaitKilometrique'
import { millesimeDuBaremeDesNotes } from '../../src/lib/baremeKilometrique'
import { aPayerDe, declarationDeLaCa3, ecritureDeLaLiquidation, ecritureDuPaiementTva } from '../../src/lib/liquidationTva'
import { calculerTotaux } from '../../src/lib/montantsFacture'
import { totauxRemises } from '../../src/lib/remiseParLigne'
import { lignesDeLaFinale, preparerAcompte, type AcompteValide, type DemandeAcompte, type LigneDuDevisPourAcompte } from '../../src/lib/acompteDevis'
import { repartitionProposee, ttcParTaux } from '../../src/lib/encaissementsFactures'
import { partsDuReleve } from '../../src/lib/partsDuReleve'
import { partDuRythme, periodeDuRaccord } from '../../src/lib/planTresorerie'
import { AUCUN_PAIEMENT_PAR_LA_CAISSE, paiementsDesPieces } from '../../src/lib/rattachement'
import { PLAN_PAR_DEFAUT, ROLES_COMPTABLES, type LibellesDuPlan } from '../../src/lib/planComptable'
import { MODULES_OPTIONNELS } from '../../src/lib/modulesDuCabinet'
import { MODELES_PAR_DEFAUT } from '../../src/lib/numerotationContinue'
import { ROLES_DU_CHANGE } from '../../src/lib/rolesDuChange'
import { ECRITURES_DES_SORTIES_PREVUES, ROLES_DE_LA_SORTIE } from '../../src/lib/rolesDeLaSortie'
import { PART_NON_DEDUCTIBLE_PREVUE } from '../../src/lib/partNonDeductible'
import { DEDUCTIONS_DU_MEDECIN_PREVUES } from '../../src/lib/deductionsDuMedecinEnBase'
import { CASES_SCM_ET_ETABLISSEMENT_PREVUES } from '../../src/lib/saisies2035'
import { TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU } from '../../src/lib/tiersDesPiecesEnSanteDrapeau'
import { REFUS_DES_PIECES_AUTRES_EN_SANTE } from '../../src/lib/propositionDeCategorieOfferte'
import { PACK_SANS_NOM_DE_PATIENT_PREVU } from '../../src/lib/packSansNomDePatientDrapeau'
import { ROLE_AUTRES_IMPOTS } from '../../src/lib/autresImpotsDesCotisations'
import { mouvementsDeCloture, soldesAReporter } from '../../src/lib/reportDesSoldes'
import { mentionTva } from '../../src/lib/statutTva'
import { instantane2035 } from '../../src/lib/validationExercice'
import * as ER from '../../src/test/ereportingEcran'
import { ventesFactureesVides } from '../../src/test/ventesFacturees'
import { ecritureDuVirementPersonnel } from '../../src/lib/virementPersonnel'
import type {
  Categorie, CotisationDeclaree, EcritureBrouillon, EncaissementFacture, EncaissementFactureTaux, FactureEmise, FactureLigne,
  FactureSuperpdpEvent, Immobilisation, LigneBancaire, NatureImmobilisation, Piece, PieceEcarteeEreporting, PieceHorsDeFrance, PieceHorsDeFranceTaux,
  RegimeEreporting, StatutFactureRecu, TransmissionEncaissement, TransmissionFacture,
  VehiculeDossier, VentilationBancaire,
} from '../../src/lib/types'
import { CAISSE_ABSENTE } from '../../src/lib/recettesDeCaisse'
import { OPERATIONS_DE_CAISSE_ABSENTES } from '../../src/lib/controlesDeLaCaisse'
import { banquesDuDossier } from '../../src/lib/banqueDuMouvement'
import { ECRITURES_LIBRES_ABSENTES } from '../../src/lib/ecrituresLibresDesExports'
import { SORTIES_ABSENTES } from '../../src/lib/sortieDImmobilisation'
import { PARTS_PERSONNELLES_ABSENTES } from '../../src/lib/partsPersonnellesDesMoteurs'
import { VEHICULES_AU_REEL_ABSENTS } from '../../src/lib/vehiculesAuReelDeLa2035'

type Ligne = Record<string, unknown>

const MAINTENANT = '2026-09-25T08:00:00Z'

// Logo du cabinet : aucun par défaut. Le banc d'installabilité (installable.mjs) en pose un, par une
// clé du stockage local écrite avant le chargement, pour éprouver le manifeste que reçoit un cabinet
// qui a son logo — celui des deux qui n'était pas installable. La valeur est l'adresse du logo.
const LOGO_DU_BANC = typeof localStorage === 'undefined' ? null : localStorage.getItem('banc-logo')

// Le banc se joue aussi EN CLIENT (la coque d'un client, son accueil) : une clé du stockage local, posée avant le chargement
// comme celle du logo, retire le compte de l'équipe du cabinet et rattache le même identifiant au cabinet infirmier par une
// adhésion. Le rôle se lit alors comme en production (AuthContext : `cabinet_admins`, sinon `memberships`) — pas par un
// drapeau que l'application ignorerait.
const CLIENT_DU_BANC = typeof localStorage === 'undefined' ? false : localStorage.getItem('banc-client') === '1'

// « Mes ventes » (espace client, étape P4a) : une seconde clé rattache AUSSI ce compte à l'atelier de conseil (d7), redevable,
// dont les factures portent transmissions, encaissements et déclarations — avec la case « Ventes », et « Banque » quand la
// clé vaut « banque ». Le client a alors deux sociétés : son sélecteur paraît, et la société affichée se choisit par la clé
// d'AuthContext (`jd-precompta-dossier-actif`).
const VENTES_DU_BANC = typeof localStorage === 'undefined' ? null : localStorage.getItem('banc-client-ventes')

// La fenêtre des encaissements d'une facture SOURCE, chez le client (ligne 28.65, étape VF5b) : une troisième clé, posée par
// les seules visites qui la montrent, rattache le compte du banc au dossier basculé (d12) avec « Ventes » et « Banque », et à
// lui seul — sa seule société est alors la société affichée, quelle que soit la clé d'AuthContext que le banc repose à chaque
// chargement. Les autres visites du client ne la voient pas.
const CLIENT_DU_DOSSIER_BASCULE = typeof localStorage === 'undefined' ? false : localStorage.getItem('banc-client-basculee') === '1'

// « MA CAISSE » (ligne 26.6, étape C12a) : une clé, posée par la passe `client-caisse` de debordements.mjs, donne à l'accès du
// compte du banc au cabinet infirmier (d1, exonéré, en trésorerie) la case « Caisse » — et « Ventes » et « Banque », pour que la
// barre du bas du téléphone porte ses SEPT entrées, le cas le plus large (en base, « Ventes » suppose un dossier basculé : le banc
// mesure la coque, il ne rejoue pas la garde) — et fixe la nature de ses recettes en espèces (c9, un produit).
const CAISSE_DU_CLIENT_DU_BANC = typeof localStorage === 'undefined' ? false : localStorage.getItem('banc-client-caisse') === '1'
// LE PRATICIEN DU PREMIER DOSSIER RÉEL (levier `banc-client-praticien`, 18/12/2026, posé avec `banc-client-caisse` par parcoursDuPraticien.mjs) :
// le même accès, sans « Ventes » — un BNC de santé en trésorerie, exonéré, non basculé, n'a que « Dossier », « Banque » et « Caisse ».
const PRATICIEN_DU_BANC = typeof localStorage === 'undefined' ? false : localStorage.getItem('banc-client-praticien') === '1'
// « MES DOCUMENTS », « MES DEMANDES », « MES ACHATS », « MES NOTES DE FRAIS » ET « MES LETTRES DE MISSION » (lignes 47 et 51.5, étapes B3a, B5,
// B8 et LM6) : une clé, posée par la passe `client-documents` de debordements.mjs, donne à l'accès du compte du banc au cabinet infirmier
// (d1) les cases « Documents », « Achats » et « Notes de frais », sans « Ventes » ni « Banque » : dix entrées dans la navigation, le
// cas où cinq d'entre elles quittent la barre du bas du téléphone. Les tables que ces écrans lisent sont servies à tout le monde (le
// cabinet y lit les mêmes sections) ; seuls deux dépôts changent de main ici — l'achat et le ticket du praticien, de l'accès du compte.
const CLIENT_DOCUMENTS_DU_BANC = typeof localStorage === 'undefined' ? false : localStorage.getItem('banc-client-documents') === '1'
/** L'original d'une facture reprise du cabinet infirmier (d1), pour la passe `client-caisse` seule (voir `pieces`). */
const PIECE_ORIGINALE_D_UNE_REPRISE = 'a8d50000-0000-4000-8000-000000000412'
/** Les liens d'une facture reprise vers sa pièce que `pieces_hors_de_la_caisse_du_client` lit (voir `rpcDuBanc`). */
const PIECES_HORS_DE_LA_CAISSE: readonly { dossier_id: string; piece_id: string; retire_le: string | null }[] =
  CAISSE_DU_CLIENT_DU_BANC ? [{ dossier_id: 'd1', piece_id: PIECE_ORIGINALE_D_UNE_REPRISE, retire_le: null }] : []

// LE MEMBRE DE L'ÉQUIPE QUI EST AUSSI CLIENT D'UN DOSSIER (23Q2Q2Q1-Q1) : une clé, posée par la passe `membre` de debordements.mjs,
// fait du compte du banc un « Comptable » du cabinet, assigné au cabinet infirmier (d1) et à l'atelier (d7), et client de Marc
// Petit (d3), qui ne lui est pas assigné. La base lui rend alors ces trois dossiers (`dossiers_select` : `admin_du_dossier`, ou un
// accès client) — le banc fait de même —, et `admin_du_dossier` ne lui ouvre que les deux premiers : la liste du cabinet tait
// le troisième, et son adresse directe dit qu'il ne lui est pas ouvert.
const MEMBRE_DU_BANC = typeof localStorage === 'undefined' ? false : localStorage.getItem('banc-membre') === '1'
// L'ANNÉE DE CHARGE (levier `banc-charge`, 28/11/2026) : un dossier `d-charge` à la taille d'une année réelle de praticien, et des
// lectures rendues par pages de 1 000 lignes au plus, comme PostgREST — voir chargeDuBanc.ts et charge.mjs. Sans lui, rien ne change.
// SANS LA FACTURE DE 2027 (levier `banc-sans-facture-2027`, 04/12/2026) : F2027-0001 (le monde de l'e-reporting, daté du 08/10/2027) est la plus
// récente facture validée de l'atelier ; depuis FACT2-Q4 (03/12/2026), le client « Ventes » ne date plus rien d'avant elle, et la date du jour
// la précède. Un geste du client qui VALIDE une facture ou un avoir à la date du jour joue donc sans elle. Sans le levier, rien ne change.
const SANS_FACTURE_2027 = typeof localStorage === 'undefined' ? false : localStorage.getItem('banc-sans-facture-2027') === '1'
const CHARGE_DU_BANC = typeof localStorage === 'undefined' ? false : localStorage.getItem('banc-charge') === '1'
// LE DOSSIER DE DÉMONSTRATION (levier `banc-demonstration`, 02/12/2026) : le dossier « Démonstration » tel que `demonstration.sql`
// l'écrit, lu sur une réplique — voir demonstrationDuBanc.ts et outils/demonstration/versLeBanc.mjs. Sans lui, rien ne change.
const DEMONSTRATION_DU_BANC = typeof localStorage === 'undefined' ? false : localStorage.getItem('banc-demonstration') === '1'
// LE CABINET NEUF (levier `banc-cabinet-neuf`, 02/12/2026, la relecture du premier jour d'un autre cabinet) : `socle`, un cabinet
// qui n'a que le socle des modules (aucune ligne d'`options_des_cabinets`, comme `create-cabinet` le crée) et ses dossiers ;
// `vide`, le même sans aucun dossier — le premier jour ; `dossier-neuf`, son seul dossier tout juste créé (`DOSSIER_NEUF`). Le nom
// du cabinet devient neutre, sans logo ni couleur. Sans lui, rien
// ne change.
const CABINET_NEUF_DU_BANC = typeof localStorage === 'undefined' ? null : localStorage.getItem('banc-cabinet-neuf')
// LE CABINET NEUF À QUI L'ÉDITEUR A TOUT OUVERT (levier `banc-cabinet-neuf-modules` à `tous`, 19/12/2026, parcoursDuCabinetNeuf.mjs) : le
// même cabinet neuf, ses huit modules ouverts (`options_des_cabinets`), comme le super-administrateur les ouvre d'OPT4. Sans lui, le socle.
const MODULES_DU_CABINET_NEUF_OUVERTS = typeof localStorage === 'undefined' ? false : localStorage.getItem('banc-cabinet-neuf-modules') === 'tous'
const LIGNES_PAR_PAGE_DE_POSTGREST = 1000
let comptesDeCharge: Ligne[] = []
let dossierDeCharge: string | null = null
const DOSSIERS_ASSIGNES_AU_MEMBRE = ['d1', 'd7']
const DOSSIER_DONT_LE_MEMBRE_EST_CLIENT = 'd3'

// L'identité LÉGALE des dossiers du banc (étape A5b2, onglet Informations) : quatre colonnes de `dossiers`, que l'onglet lit et écrit
// avec le SIRET et l'adresse. Une société (forme et capital), un entrepreneur individuel (sa dénomination en « EI », aucun
// capital), et la catégorie dont le libellé de l'INSEE est le plus long (141 caractères : le `<select>` à 390 px) ; le dossier
// d6 n'en porte AUCUNE colonne, comme une lecture d'avant la migration — la carte dit alors qu'elle ne les a pas lues. Les autres
// les ont nulles. Rien d'autre ne les lit : ajouté après coup, la table des dossiers ci-dessous les range par identifiant.
const IDENTITE_LEGALE_DU_BANC: Record<string, Record<string, unknown>> = {
  d1: { denomination_imprimee: 'Claire Moreau EI', rcs_ville: null, forme_juridique: '1000', capital: null },
  d8: { denomination_imprimee: 'LUMEN STUDIO', rcs_ville: 'Lyon', forme_juridique: '5710', capital: 150000 },
  d5: { denomination_imprimee: 'SCM Les Oliviers', rcs_ville: 'Aix-en-Provence', forme_juridique: '5570', capital: 9999999999999.99 },
  d6: {},
}
const IDENTITE_LEGALE_VIDE = { denomination_imprimee: null, rcs_ville: null, forme_juridique: null, capital: null }

const dossiers: Ligne[] = [
  ['d1', 'Cabinet infirmier Moreau', '12345678900012', '86.90D', 'Activités des infirmiers et des sages-femmes'],
  ['d2', 'Sophie Lambert', null, null, null],
  // Marc Petit, en franchise en base, a un numéro de TVA intracommunautaire (`numero_tva_attribue`, plus bas) : la carte
  // de l'onglet TVA le CALCULE de son SIREN, et seul celui-ci passe la clé de Luhn — aucun SIREN des autres dossiers ne la
  // passe, et la carte y dirait que le numéro ne se calcule pas.
  ['d3', 'Marc Petit', '12345678200010', '74.20Z', 'Activités photographiques'],
  ['d4', 'Julie Roux', null, null, null],
  ['d5', 'SCM Les Oliviers', null, null, null],
  ['d6', 'Thomas Girard', null, null, null],
  // Le seul dossier assujetti à la TVA du banc : un conseil qui facture et encaisse par virement.
  // C'est lui que montre l'onglet TVA (voir TVA_D7 plus bas) ; le cabinet infirmier, exonéré comme
  // toute infirmière, n'a pas de déclaration à déposer. Son SIRET (08/10/2026) est celui des exemples de la facture
  // électronique (`outils/facturation/exemples`) : l'ancien passait la clé de Luhn sur ses quatorze chiffres, mais pas sur
  // les neuf du SIREN, et l'aperçu d'une facture de ce redevable n'imprimait alors aucun numéro de TVA — il le calcule du SIREN.
  ['d7', 'Atelier Bernard Conseil', '98765432400019', '70.22Z', 'Conseil pour les affaires et autres conseils de gestion'],
  // Le seul dossier tenu en ENGAGEMENT (BIC, IS) du banc : une société de design, assujettie, dont les
  // factures passent en 401/411 et que ses règlements soldent (voir ENGAGEMENT_D8 plus bas).
  ['d8', 'SAS Lumen Studio', '11122233300014', '74.10Z', 'Activités spécialisées de design'],
  // Les deux dossiers de la VALIDATION d'un exercice (voir `dossierDeValidation`) : une kinésithérapeute dont
  // l'exercice 2025 est validé — tout ce qu'il a produit est figé — et 2026 en cours ; un ostéopathe dont
  // l'exercice 2025, complet et concordant, attend sa validation.
  ['d9', 'Hélène Marchand', '22233344400017', '86.90E', "Activités des professionnels de la rééducation, de l'appareillage et des pédicures-podologues"],
  ['d10', 'Paul Bertin', '33344455500018', '86.90F', 'Activités de santé humaine non classées ailleurs'],
].map(([id, nom, siret, code_naf, libelle_naf]) => ({
  id, nom, siret, code_naf, libelle_naf, cabinet_id: 'cab1', contact_nom: null, contact_email: null,
  notes: null, archive: false, created_at: '2026-01-05T09:00:00Z', code_email: id,
  // La version du dossier, tenue par la base depuis VERS-Q1 (en production le 30/11/2026) : les gestes d'un champ sur `dossiers`
  // la retiennent (VERS-Q2) et lèvent sans elle (« la colonne updated_at n'est pas dans la lecture »). Le banc ne la servait pas,
  // et `gestes/statut-de-tva` échouait sans rien écrire (relecture du 02/12/2026).
  updated_at: '2026-01-05T09:00:00Z',
  // Le statut de TVA fait foi et le booléen en est déduit (ligne 28.5) : la migration a rendu redevable
  // tout dossier assujetti, et laissé les autres à préciser. Le cabinet infirmier a depuis reçu le sien —
  // exonéré, ses soins (art. 261, 4, 1°) —, Marc Petit est en franchise en base, les autres restent à préciser.
  // Marc Petit a un numéro de TVA intracommunautaire (la case de l'onglet TVA) ; le cabinet infirmier n'en a pas.
  assujetti_tva: id === 'd7' || id === 'd8',
  statut_tva: id === 'd7' || id === 'd8' ? 'redevable' : id === 'd1' ? 'exonere' : id === 'd3' ? 'franchise' : null,
  article_exoneration: id === 'd1' ? 'cgi_261_4_1' : null, adresse: null,
  numero_tva_attribue: id === 'd3',
  ...(IDENTITE_LEGALE_DU_BANC[id as string] ?? IDENTITE_LEGALE_VIDE),
  tva_periodicite: 'trimestrielle', tva_sur_debits: false,
  mode_comptable: id === 'd8' ? 'engagement' : 'tresorerie', compte_notes_de_frais: '455000',
  // La source des ventes (chantier EC-Q3) : non nulle et fausse par défaut en base, comme ici ; seul d12, plus bas, a basculé.
  // L'onglet Accès la lit (étape VF8d) et dit illisible une colonne absente : la case « Ventes » ne s'y jugerait pas.
  ventes_par_les_factures: false,
  // Sa date (étape VF8a, lue par la carte « Source des ventes » de l'onglet Informations, étape VF8b) : nulle tant que le
  // réglage est faux, comme la garde la tient.
  ventes_par_les_factures_depuis: null,
  // La nature des recettes en espèces du client (ligne 26.6, étape C10), nulle tant que le cabinet ne l'a pas fixée ; l'onglet
  // Accès la lit (étape C11) et dit illisible une colonne absente.
  categorie_recettes_client: CAISSE_DU_CLIENT_DU_BANC && id === 'd1' ? 'c9' : null,
  // La première année tenue (NEUF3-Q3 (A), en production le 03/12/2026) : nulle (« Non dite ») partout, sauf Marc Petit (d3), tenu
  // depuis 2026 — la carte de l'onglet Informations lit la colonne et ne se monte pas quand la lecture ne la porte pas.
  premiere_annee_tenue: id === 'd3' ? 2026 : null,
}))

// Le code e-mail d'un vrai dossier est son nom en tirets suivi de six caractères de son identifiant (`generate_code_email`) :
// l'adresse de collecte que « Mes pièces » montre au client (ligne 22.93) est donc LONGUE, et le banc doit la mesurer telle.
// Le cabinet infirmier a la sienne, réaliste ; l'atelier, une adresse extrême (un nom de société très long) pour éprouver le
// retour à la ligne d'un mot de plus de 24 caractères. Ajouté après coup : la ligne ci-dessus donne aux autres leur identifiant.
for (const [id, code] of [
  ['d1', 'cabinet-infirmier-moreau-1a2b3c'],
  ['d7', 'societe-civile-de-moyens-des-cabinets-infirmiers-de-la-vallee-9f8e7d'],
]) {
  const dossier = dossiers.find((d) => d.id === id)
  if (dossier) dossier.code_email = code
}

// Le dossier BASCULÉ (d12, voir `FACTURES_D12`) : archivé, hors de la liste des dossiers — seules les visites qui l'ouvrent
// par son adresse le voient. Ajouté après coup : la table ci-dessus ne connaît ni l'archive ni la bascule.
dossiers.push({
  ...(dossiers.find((d) => d.id === 'd7') as Ligne),
  id: 'd12', nom: 'Clara Fontaine Conseil', siret: '44455566600019', code_naf: '70.22Z',
  libelle_naf: 'Conseil pour les affaires et autres conseils de gestion', code_email: 'd12', archive: true,
  ventes_par_les_factures: true, ventes_par_les_factures_depuis: '2026-09-01T07:30:00+00:00', ...IDENTITE_LEGALE_VIDE,
  // La date de reprise des factures de l'ancien logiciel (A8d2b) : la section « Factures de l'ancien logiciel » de
  // l'onglet Factures la lit, et se dirait illisible sans elle.
  reprise_des_factures_le: '2026-09-01',
})

// LA GÉNÉRALISTE DU BANC (d13), servie quand le banc lève `DEDUCTIONS_DU_MEDECIN_PREVUES` (BANC_DRAPEAUX) : un médecin de secteur 1
// (86.21Z), entrepreneur individuel, dont la Clôture 2026 montre les déductions (DF, DG, DH). Baissé, le dossier n'existe pas : les
// autres visites mesurent le banc d'hier. Une pièce validée et un crédit classé en recette font paraître la 2035 de 2026.
if (DEDUCTIONS_DU_MEDECIN_PREVUES) {
  dossiers.push({
    ...(dossiers.find((d) => d.id === 'd10') as Ligne),
    id: 'd13', nom: 'Dr Camille Vidal', siret: '55566677700011', code_naf: '86.21Z', libelle_naf: 'Activité des médecins généralistes',
    code_email: 'd13', forme_juridique: '1000',
  })
}

// LE DOSSIER NEUF du cabinet neuf (levier `banc-cabinet-neuf` à `dossier-neuf`, 02/12/2026) : le seul dossier de ce cabinet, tel que
// « Nouveau dossier » le crée — un nom, aucun SIRET ni code NAF, le statut de TVA à préciser — et rien d'autre : aucune ligne d'aucune
// table ne le cite, chaque onglet s'ouvre donc sur son premier jour.
const DOSSIER_NEUF: Ligne = {
  ...(dossiers.find((d) => d.id === 'd2') as Ligne),
  id: 'dn', nom: 'Anne Durand', code_email: 'anne-durand-0a1b2c', created_at: '2026-12-01T09:00:00Z', updated_at: '2026-12-01T09:00:00Z',
  // La date de reprise des factures de l'ancien logiciel (A8d2b), nulle comme en base pour un dossier neuf : sans la colonne, l'onglet
  // Factures d'un cabinet à qui la facturation est ouverte disait l'état de l'import illisible (parcoursDuCabinetNeuf.mjs, 19/12/2026).
  reprise_des_factures_le: null,
}

// Les postes sont ceux que le formulaire connaît (lib/cases2035.ts), comme un cabinet les saisit — sauf
// l'électricité, laissée sur un poste qu'aucune case ne reçoit : c'est elle qui fait paraître « Postes sans
// case du formulaire » dans la Clôture du cabinet infirmier, et le préalable qui en refuse la validation.
const categories: Ligne[] = [
  ['c1', 'Télécommunications', '626000', 'Fournitures de bureau, frais de documentation, de correspondance et de téléphone'],
  ['c2', 'Petit matériel médical', '606300', 'Achats'],
  ['c3', 'Électricité', '606100', 'eau_gaz_electricite'],
  ['c4', 'Assurances', '616000', "Primes d'assurance"],
  ['c5', 'Entretien du véhicule', '615500', 'Entretien et réparations'],
  ['c6', 'Loyer', '613200', 'Loyers et charges locatives'],
  ['c7', 'Fournitures de bureau', '606400', 'Fournitures de bureau'],
  ['c8', 'Logiciels et abonnements', '651000', 'Autres frais divers de gestion'],
  // La seule catégorie de RECETTE du banc : les ventes du dossier en engagement, et les virements de
  // l'Assurance maladie que le cabinet infirmier affecte sans justificatif (voir l8).
  ['c9', 'Prestations de services', '706000', 'Recettes'],
  // Des frais que la banque prélève sans facture : l'autre mouvement affecté du banc (l9).
  ['c10', 'Frais bancaires', '627000', 'Frais financiers'],
].map(([id, libelle, compte_comptable, poste_2035], i) => ({
  id, libelle, compte_comptable, poste_2035, code: String(id), dossier_id: null, ordre: i,
}))

function piece(id: string, date: string, tiers: string, ttc: number, tva: number, categorie: string | null, statut: string): Ligne {
  return {
    id, dossier_id: 'd1', uploaded_by: null, source: 'upload', storage_path: `d1/${id}.pdf`, nom_fichier: `${id}.pdf`,
    storage_hash: null, date_piece: date, tiers, montant_ht: Math.round((ttc - tva) * 100) / 100, montant_tva: tva,
    montant_ttc: ttc, devise: 'EUR', montant_devise: null, taux_change: null, conversion_source: null,
    categorie_id: categorie, sous_dossier_id: null, type_piece: 'achat', statut, notes: null, confiance: 'haute',
    superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, created_at: `${date}T10:00:00Z`, updated_at: MAINTENANT,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null,
  }
}

const pieces: Ligne[] = [
  piece('p1', '2026-09-12', 'Télécom Plus', 39.99, 6.67, 'c1', 'a_valider'),
  piece('p2', '2026-09-10', 'Pharma Distrib Sud', 186.4, 31.07, 'c2', 'a_valider'),
  piece('p3', '2026-09-05', 'Énergie Services', 84.2, 14.03, 'c3', 'validee'),
  piece('p4', '2026-09-02', 'Assurance Pro Santé', 312, 0, 'c4', 'validee'),
  piece('p5', '2026-08-28', 'Garage du Centre', 245.6, 40.93, 'c5', 'a_valider'),
  piece('p6', '2026-08-25', 'SCI Les Tilleuls', 650, 0, 'c6', 'validee'),
  piece('p7', '2026-08-21', 'Papeterie Moderne', 27.35, 4.56, 'c7', 'validee'),
  piece('p8', '2026-08-18', 'LogiSoins', 29, 4.83, null, 'a_valider'),
  // Deux factures d'un même fournisseur et l'avoir qu'il a consenti, réglés par UN virement (l20, voir
  // `reglements_groupes`) : 264 + 132 − 24 = 372 €.
  piece('p9', '2026-09-03', 'Médical Équipement Pro', 264, 44, 'c2', 'validee'),
  piece('p10', '2026-09-09', 'Médical Équipement Pro', 132, 22, 'c2', 'validee'),
  piece('p11', '2026-09-12', 'Médical Équipement Pro', -24, -4, 'c2', 'validee'),
  // Deux biens IMMOBILISÉS (voir `immobilisations`) : un fauteuil de soins acheté avant la reprise du
  // dossier — sa valeur et son amortissement jusqu'à fin 2025 sont dans les à-nouveaux (`an2`, `an3`), donc
  // son acquisition ne s'écrit pas — et un ordinateur acheté en 2026, dont l'acquisition est écrite (`ac1`).
  // Leur facture est le justificatif de chacune de leurs dotations.
  piece('p12', '2021-12-20', 'Fauteuils Médicaux du Sud', 3200, 0, 'c2', 'validee'),
  piece('p13', '2026-02-15', 'Informatique Pro', 1200, 0, 'c7', 'validee'),
  // Le scooter de tournée, immobilisé (`i-d1c`) ET déclaré au cadre 7 sous le barème (`ve3`) : la Clôture dit que
  // le barème couvre déjà son amortissement, que la case CH déduit une seconde fois.
  piece('p14', '2026-03-10', 'Moto Services', 4200, 0, 'c5', 'validee'),
  // Une facture reçue de la PLATEFORME DU CLIENT (ligne 28.5, voir CONNEXION_PLATEFORME_D1) : son original est un XML,
  // la plateforme en a rendu une version lisible, et l'import a gardé sa remarque dans la note interne de la pièce — dans
  // `notes_internes` depuis l'espace client P0 (voir NOTES_INTERNES plus bas) : sur la pièce, la fiche ne la lit plus.
  {
    ...piece('p15', '2026-09-29', 'Laboratoire Biosanté Provence', 96, 16, null, 'a_valider'),
    source: 'plateforme', storage_path: 'd1/plateforme/fx-15.xml', nom_fichier: 'FA-2026-0930-BIOSANTE.xml',
    flux_hote: 'flux.plateforme-alpha.example', flux_id: 'fx-15', lisible_path: 'd1/plateforme/fx-15.pdf',
  },
  // LA VENTE QUI REVIENT DEUX FOIS (ligne 28.6) : la facture F2026-0013 (`f13`), partie par Super PDP sous 4242, revenue
  // par la synchronisation Super PDP ET par la plateforme du client, dont l'original dit son numéro, son vendeur et son
  // année. Les deux lignes portent « Comptée deux fois », et la fiche de l'une nomme l'autre.
  {
    ...piece('p16', '2026-09-18', 'Résidence Les Cèdres SAS', 480, 80, null, 'a_valider'),
    type_piece: 'vente', source: 'superpdp', superpdp_invoice_id: 4242, nom_fichier: 'SUPERPDP-4242-F2026-0013.txt',
  },
  {
    ...piece('p17', '2026-09-18', 'Résidence Les Cèdres (plateforme)', 480, 80, null, 'a_valider'),
    type_piece: 'vente', source: 'plateforme', storage_path: 'd1/plateforme/fx-17.xml', nom_fichier: 'F2026-0013-RESIDENCE-LES-CEDRES.xml',
    flux_hote: 'flux.plateforme-alpha.example', flux_id: 'fx-17',
    identite_numero: 'F2026-0013', identite_siren_vendeur: '123456789', identite_date: '2026-09-18', identite_nature: 'facture',
  },
  // L'ORIGINAL D'UNE FACTURE REPRISE (A8Q5Q3Q2Q2-Q1, en production depuis le 16/11/2026), pour la seule passe `client-caisse` :
  // une vente déposée que la base cite comme la pièce d'une facture reprise de l'ancien logiciel (`PIECES_HORS_DE_LA_CAISSE`,
  // plus bas). « Mes pièces » offre encore son geste, mais le formulaire dit, avant le clic, que le cabinet l'enregistre lui-même.
  // Un UUID : la lecture de la base n'en rend pas d'autre forme, et le module refuse toute autre.
  ...(CAISSE_DU_CLIENT_DU_BANC ? [{
    ...piece(PIECE_ORIGINALE_D_UNE_REPRISE, '2026-07-15', 'Résidence Les Tilleuls SAS', 240, 0, null, 'validee'),
    type_piece: 'vente', nom_fichier: 'F2025-0412-RESIDENCE-LES-TILLEULS.pdf',
  }] : []),
]

// DEUX ACHATS À DES FOURNISSEURS ÉTABLIS HORS DE FRANCE (ligne 28.5, e-reporting, étape e3), fictifs comme le reste : un
// abonnement payé en dollars à un éditeur établi en Irlande, sans TVA, dont la fiche « hors de France » a deux versions
// (`FICHES_HORS_DE_FRANCE`) ; et une prestation d'un studio établi au Portugal, sans fiche encore, dont le texte lu porte
// un numéro de TVA, un numéro de facture et la mention d'autoliquidation — de quoi faire paraître les signaux, puis les
// propositions de la saisie.
pieces.push(
  {
    ...piece('p18', '2026-09-20', 'Nuage Logiciel Ltd', 100, 0, 'c8', 'a_valider'),
    devise: 'USD', montant_devise: 108, taux_change: 0.925926, conversion_source: 'bce',
  },
  piece('p19', '2026-09-24', 'Studio Lumière Lisboa', 250, 0, 'c7', 'a_valider'),
)

function ficheHorsDeFrance(id: string, remplace: string | null, creeLe: string, o: Ligne = {}): Ligne {
  return {
    id, dossier_id: 'd1', piece_id: 'p18', remplace_id: remplace, numero: 'NL-2026-0917', date_facture: '2026-09-20',
    type_document: '380', facture_origine_numero: null, facture_origine_date: null, devise: 'USD', pays: 'IE',
    schema_identifiant: '0223', identifiant: 'IE1234567WA', nature: 'services', autoliquidation: true, date_operation: null,
    periode_debut: null, periode_fin: null, cree_par: 'u1', cree_le: creeLe, retire_le: null, retire_par: null, ...o,
  }
}

const FICHES_HORS_DE_FRANCE: Ligne[] = [
  ficheHorsDeFrance('hdf1', null, '2026-09-21T09:00:00Z', { nature: 'mixte' }),
  ficheHorsDeFrance('hdf2', 'hdf1', '2026-09-22T09:00:00Z', { periode_debut: '2026-09-01', periode_fin: '2026-09-30' }),
]
const TAUX_HORS_DE_FRANCE: Ligne[] = [
  { fiche_id: 'hdf1', dossier_id: 'd1', code_tva: 'AE', taux: 0, base: 108, tva: 0, motif_code: null, motif_texte: null },
  { fiche_id: 'hdf2', dossier_id: 'd1', code_tva: 'AE', taux: 0, base: 108, tva: 0, motif_code: null, motif_texte: null },
]

// Les notes internes du cabinet (espace client, P0) : celle que l'import par la plateforme a laissée sur la facture reçue
// (p15). La fiche d'une pièce la lit dans cette table, que le client ne lit pas.
const NOTES_INTERNES: Ligne[] = [
  {
    id: 'ni15', dossier_id: 'd1', piece_id: 'p15', document_id: null,
    texte: 'Reçue de la plateforme du client — à vérifier :\n- Le SIREN du destinataire n’est pas écrit sur la facture.',
    created_at: '2026-09-29T10:05:00Z', updated_at: '2026-09-29T10:05:00Z',
  },
]

function ligne(id: string, date: string, libelle: string, montant: number, statut: string, pieceId: string | null, categorie: string | null = null): Ligne {
  return {
    id, dossier_id: 'd1', date, libelle, montant, statut, piece_id: pieceId, cotisation_id: null, categorie_id: categorie,
    taux_tva: null, prelevement_personnel: false, source_fichier: 'releve-septembre.csv', libelle_brut: null, created_at: MAINTENANT,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null,
    id_externe: null,
  }
}

// Un document administratif du cabinet infirmier (onglet Documents), rangé nulle part, rattaché à aucune échéance.
function documentDivers(id: string, nom: string, categorie: string, depose: string): Ligne {
  return {
    id, dossier_id: 'd1', storage_path: `d1/documents/${nom}`, storage_hash: null, nom_fichier: nom, categorie,
    sous_dossier_id: null, attached_to_cotisation_id: null, created_at: depose,
  }
}

// L'aperçu que le banc rend d'une image du seau `pieces` (la fiche d'un document) : une attestation dessinée, sans nom de
// personne — le reste du seau reste une maquette, dont l'aperçu se dit « indisponible ».
const APERCU_DU_BANC = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="595" height="420" viewBox="0 0 595 420">'
  + '<rect width="595" height="420" fill="#ffffff"/><rect x="24" y="24" width="547" height="56" fill="#e8eef7"/>'
  + '<text x="44" y="60" font-family="sans-serif" font-size="22" fill="#1f2a44">Attestation de vigilance — fictive</text>'
  + '<g fill="#c9d1de"><rect x="44" y="120" width="420" height="12"/><rect x="44" y="150" width="380" height="12"/>'
  + '<rect x="44" y="180" width="450" height="12"/><rect x="44" y="210" width="300" height="12"/>'
  + '<rect x="44" y="270" width="200" height="12"/><rect x="44" y="300" width="240" height="12"/></g></svg>',
)}`

// Une opération de la caisse du cabinet infirmier (ligne 26.6, étape C4), telle que les fonctions de la caisse la laissent.
function operationCaisse(id: string, genre: string, date: string, montant: number, categorie: string | null): Ligne {
  return {
    id, dossier_id: 'd1', genre, date, montant, categorie_id: categorie, taux_tva: null,
    encaissements_du_jour: genre === 'recette' ? [] : null, piece_id: null, origine: 'cabinet', remplace_id: null,
    cree_le: MAINTENANT, cree_par: 'u1', retire_le: null, retire_par: null,
  }
}

// Un mouvement rapproché d'un EMPRUNT (lib/echeanceEmprunt.ts), tel que `rapprocher_echeance_emprunt`
// le laisse : le découpage validé gardé sur la ligne — le numéro de l'échéance, ses intérêts et son
// assurance ; pour un déblocage, ni numéro, ni intérêts, ni assurance.
function mouvementEmprunt(id: string, date: string, libelle: string, montant: number, echeance: number | null, interets: number, assurance: number): Ligne {
  return {
    ...ligne(id, date, libelle, montant, 'rapprochee', null),
    emprunt_id: 'em1', emprunt_echeance: echeance, emprunt_interets: interets, emprunt_assurance: assurance,
  }
}

// L'écriture d'un mouvement AFFECTÉ à une catégorie sans justificatif (lib/affectationBanque.ts) : le
// compte de la catégorie face à la banque, sans pièce, telle que `affecter_mouvement_bancaire` l'écrit.
// Sans elle, la Checklist du banc dirait ces mouvements « à réaffecter ».
function ecritureReleve(id: string, mouvement: string | null, date: string, compte: string, libelle: string, sens: 'debit' | 'credit', montant: number): Ligne {
  return {
    id, dossier_id: 'd1', piece_id: null, ligne_bancaire_id: mouvement, date, compte, libelle, sens, montant,
    statut: 'proposee', created_at: MAINTENANT,
  }
}

// Une ligne du CADRE 7 du cabinet infirmier (lib/forfaitKilometrique.ts) : un véhicule et ses kilomètres
// professionnels d'un exercice.
function vehicule(
  id: string, annee: number, modele: string | null, type: string, puissance: number, motorisation: string,
  carburant: string | null, km: number, inscrit = false,
): Ligne {
  return {
    id, dossier_id: 'd1', annee, modele, type, puissance_fiscale: puissance, bareme: 'bnc', motorisation, carburant,
    km_professionnel: km, inscrit_immobilisations: inscrit, amortissements_a_reintegrer: null, created_at: MAINTENANT,
    updated_at: MAINTENANT,
  }
}

// Le FORFAIT KILOMÉTRIQUE d'une ligne du cadre 7, tel que `ecrire_forfait_kilometrique` l'écrit : au 31
// décembre, sans pièce, ni mouvement, ni bien, le 625110 face au compte de l'exploitant.
function ecritureForfait(id: string, vehiculeId: string, libelle: string, compte: string, sens: 'debit' | 'credit', montant: number): Ligne {
  return {
    id, dossier_id: 'd1', piece_id: null, ligne_bancaire_id: null, immobilisation_id: null, vehicule_id: vehiculeId,
    date: '2026-12-31', compte, libelle, sens, montant, statut: 'proposee', created_at: MAINTENANT,
  }
}

// L'écriture d'une pièce du cabinet infirmier réglée par un VIREMENT GROUPÉ (lib/reglementGroupe.ts) : la
// charge au TTC — le dossier ne récupère pas la TVA —, datée au paiement, et une contrepartie banque au
// montant de SA part, désignant le virement. Un avoir va dans l'autre sens.
function ecriturePiece(id: string, pieceId: string, mouvement: string | null, date: string, compte: string, sens: 'debit' | 'credit', montant: number): Ligne {
  return {
    id, dossier_id: 'd1', piece_id: pieceId, ligne_bancaire_id: mouvement, date, compte, libelle: 'Médical Équipement Pro', sens, montant,
    statut: 'proposee', created_at: MAINTENANT,
  }
}

// Les pièces du dossier assujetti (d7), sur les deuxième et troisième trimestres 2026 : la déclaration
// que l'onglet TVA propose dépend du jour où le banc tourne (la dernière période close), et chacun des
// deux trimestres porte des recettes, des achats, et le second une recette qu'aucun paiement ne date.
function pieceTva(id: string, date: string, tiers: string, ht: number, tva: number, type: 'achat' | 'vente'): Ligne {
  return {
    id, dossier_id: 'd7', uploaded_by: null, source: 'upload', storage_path: `d7/${id}.pdf`, nom_fichier: `${id}.pdf`,
    storage_hash: null, date_piece: date, tiers, montant_ht: ht, montant_tva: tva, montant_ttc: Math.round((ht + tva) * 100) / 100,
    devise: 'EUR', montant_devise: null, taux_change: null, conversion_source: null, categorie_id: null,
    sous_dossier_id: null, type_piece: type, statut: 'validee', notes: null, confiance: 'haute',
    superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null, created_at: `${date}T10:00:00Z`, updated_at: MAINTENANT,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null,
  }
}

function paiementTva(id: string, date: string, libelle: string, montant: number, pieceId: string | null): Ligne {
  return {
    id, dossier_id: 'd7', date, libelle, montant, statut: 'rapprochee', piece_id: pieceId, cotisation_id: null, categorie_id: null,
    taux_tva: null, prelevement_personnel: false, source_fichier: 'releve-2026.csv', libelle_brut: null, created_at: MAINTENANT,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null,
    id_externe: null,
  }
}

const TVA_D7 = {
  pieces: [
    pieceTva('v1', '2026-04-30', 'Société Delta', 4000, 800, 'vente'),
    pieceTva('a1', '2026-06-01', 'Espace Pro — loyer du bureau', 900, 180, 'achat'),
    pieceTva('a2', '2026-06-18', 'Techno Plus — ordinateur portable', 1500, 300, 'achat'),
    pieceTva('v2', '2026-07-31', 'Groupe Hélios', 2500, 500, 'vente'),
    pieceTva('a3', '2026-07-15', 'Logiciel de facturation', 50, 10, 'achat'),
    pieceTva('v3', '2026-09-10', 'Cabinet Vasseur', 1200, 240, 'vente'),
  ],
  lignes: [
    paiementTva('t1', '2026-05-15', 'VIR SOCIETE DELTA', 4800, 'v1'),
    paiementTva('t2', '2026-06-05', 'PRLV ESPACE PRO', -1080, 'a1'),
    paiementTva('t3', '2026-06-20', 'CB TECHNO PLUS', -1800, 'a2'),
    paiementTva('t4', '2026-08-14', 'VIR GROUPE HELIOS', 3000, 'v2'),
    paiementTva('t5', '2026-07-20', 'PRLV LOGICIEL FACTURATION', -60, 'a3'),
  ],
}

// Les recettes du dossier assujetti encaissées SANS facture au dossier (lib/tvaDuReleve.ts), au troisième
// trimestre : un acompte affecté à 20 % — la catégorie au hors taxe, le 445710 à côté —, des honoraires
// affectés avant que le dossier devienne assujetti, sans taux (« TVA à choisir » dans Banque, un point de la
// Checklist, une recette que l'onglet TVA écarte en le disant), et une remise de carte ventilée dont la part
// de recette porte son taux. Leurs écritures sont celles que la base écrit.
function ecritureD7(...args: Parameters<typeof ecritureReleve>): Ligne {
  return { ...ecritureReleve(...args), dossier_id: 'd7' }
}

const RELEVE_D7 = {
  lignes: [
    { ...paiementTva('t6', '2026-08-12', 'VIR ATELIER RIVIERE ACOMPTE MISSION', 1800, null), categorie_id: 'c9', taux_tva: 20 },
    { ...paiementTva('t7', '2026-09-17', 'VIR CABINET NOEL HONORAIRES', 360, null), categorie_id: 'c9' },
    { ...paiementTva('t8', '2026-09-24', 'REMISE CB SEPTEMBRE CONSEIL', 237.6, null), ventilee: true },
  ],
  ventilations: [
    { id: 'vb5', dossier_id: 'd7', ligne_bancaire_id: 't8', categorie_id: 'c9', part_personnelle: false, montant: 240, taux_tva: 20, created_at: MAINTENANT },
    { id: 'vb6', dossier_id: 'd7', ligne_bancaire_id: 't8', categorie_id: 'c10', part_personnelle: false, montant: -2.4, taux_tva: null, created_at: MAINTENANT },
  ],
  ecritures: [
    ecritureD7('r19', 't6', '2026-08-12', '706000', 'VIR ATELIER RIVIERE ACOMPTE MISSION', 'credit', 1500),
    ecritureD7('r20', 't6', '2026-08-12', '445710', 'VIR ATELIER RIVIERE ACOMPTE MISSION', 'credit', 300),
    ecritureD7('r21', 't6', '2026-08-12', '512000', 'VIR ATELIER RIVIERE ACOMPTE MISSION', 'debit', 1800),
    ecritureD7('r22', 't7', '2026-09-17', '706000', 'VIR CABINET NOEL HONORAIRES', 'credit', 360),
    ecritureD7('r23', 't7', '2026-09-17', '512000', 'VIR CABINET NOEL HONORAIRES', 'debit', 360),
    ecritureD7('r24', 't8', '2026-09-24', '706000', 'REMISE CB SEPTEMBRE CONSEIL', 'credit', 200),
    ecritureD7('r25', 't8', '2026-09-24', '445710', 'REMISE CB SEPTEMBRE CONSEIL', 'credit', 40),
    ecritureD7('r26', 't8', '2026-09-24', '627000', 'REMISE CB SEPTEMBRE CONSEIL', 'debit', 2.4),
    ecritureD7('r27', 't8', '2026-09-24', '512000', 'REMISE CB SEPTEMBRE CONSEIL', 'debit', 237.6),
  ],
}

// LES DÉCLARATIONS DE TVA du dossier assujetti (lib/liquidationTva.ts) : le premier trimestre, déposé à néant — aucune
// pièce n'y tombe —, et le deuxième, liquidé puis payé. Leurs cases, la TVA exacte des comptes et l'écriture de
// liquidation sont celles que l'onglet TVA calcule et que la base écrit à l'enregistrement : tirées ici du même code,
// elles ne peuvent pas montrer un écart qui ne viendrait que du banc. Le prélèvement du Trésor, rapproché de la
// seconde, s'écrit face au 445510 — mais n'en a payé qu'une partie : le complément, prélevé plus tard et encore à
// traiter, en paie exactement le reste, et sa fiche propose la déclaration. Le troisième trimestre reste à
// déclarer : c'est lui que l'onglet propose.
function declarationD7(id: string, debut: string, fin: string, depot: string) {
  const lignes = [...TVA_D7.lignes, ...RELEVE_D7.lignes] as unknown as LigneBancaire[]
  const donnees: DonneesTva = {
    pieces: TVA_D7.pieces as unknown as Piece[],
    // Aucun virement mixte (étape VF5h) : l'atelier n'a pas basculé, aucun de ses mouvements n'est classé par ses
    // encaissements. Ni paiement par la caisse (étape C9a) : les dossiers de référence n'en ont aucun.
    paiements: paiementsDesPieces(lignes, [], [], AUCUN_PAIEMENT_PAR_LA_CAISSE),
    // L'ordinateur du dossier, immobilisé (`i-d7`) : sa TVA va en ligne 19.
    pieceIdsImmobilisees: new Set(['a2']),
    releve: partsDuReleve(lignes, categories as unknown as Categorie[], RELEVE_D7.ventilations as unknown as VentilationBancaire[], true),
    // Aucune facture du banc n'est SOURCE de sa vente : les ventes facturées que l'onglet TVA lirait sont vides, et la
    // valeur vide le dit (étape VF3b2).
    ventesFacturees: ventesFactureesVides('d7'), caisse: CAISSE_ABSENTE, partsPersonnelles: PARTS_PERSONNELLES_ABSENTES,
  }
  const ca3 = calculerCa3(donnees, { debut, fin }, false, 0, 0)
  const liquidee = declarationDeLaCa3(ca3, { debut, fin })
  const creeLe = `${depot}T09:00:00Z`
  return {
    declaration: {
      id, dossier_id: 'd7', ...liquidee, tva_declaree: ca3.netPeriode, credit_anterieur: ca3.cases.l22,
      remboursement_demande: ca3.cases.l26, date_declaration: depot, notes: null, created_at: creeLe,
    },
    ecritures: ecritureDeLaLiquidation(liquidee, PLAN_PAR_DEFAUT).map((ligne, i): Ligne => ({
      id: `${id}-${i + 1}`, dossier_id: 'd7', piece_id: null, ligne_bancaire_id: null, declaration_tva_id: id, date: fin,
      ...ligne, statut: 'proposee', created_at: creeLe,
    })),
  }
}

const DECLARATIONS_D7 = [
  declarationD7('dt1', '2026-01-01', '2026-03-31', '2026-04-18'),
  declarationD7('dt2', '2026-04-01', '2026-06-30', '2026-07-17'),
]

const COMPLEMENT_TVA_D7 = 20
const PRELEVEMENT_TVA_D7: Ligne = {
  ...paiementTva('t9', '2026-07-24', 'PRLV SEPA DGFIP TVA 2T2026', COMPLEMENT_TVA_D7 - aPayerDe(DECLARATIONS_D7[1].declaration), null),
  declaration_tva_id: 'dt2',
}

const TVA_LIQUIDEE_D7 = {
  declarations: DECLARATIONS_D7.map((d) => d.declaration),
  lignes: [
    PRELEVEMENT_TVA_D7,
    { ...paiementTva('t10', '2026-08-07', 'PRLV SEPA DGFIP COMPLEMENT TVA', -COMPLEMENT_TVA_D7, null), statut: 'non_rapprochee' },
  ],
  ecritures: [
    ...DECLARATIONS_D7.flatMap((d) => d.ecritures),
    ...ecritureDuPaiementTva(PRELEVEMENT_TVA_D7 as unknown as MouvementBancaire, PLAN_PAR_DEFAUT).map((ligne, i): Ligne => ({
      id: `pt-${i + 1}`, dossier_id: 'd7', piece_id: null, ligne_bancaire_id: 't9', date: PRELEVEMENT_TVA_D7.date,
      ...ligne, statut: 'proposee', created_at: MAINTENANT,
    })),
  ],
}

// Le dossier en ENGAGEMENT (d8) : une vente et un achat réglés, un achat qui attend son règlement, et
// le brouillon que l'application en tire (lib/engagement.ts) — la facture en 401/411 à sa date, le
// règlement au mouvement, chacune équilibrée seule. C'est lui qui fait paraître le réglage du modèle
// (verrouillé, le brouillon n'étant pas vide), la Clôture sans 2035 et « facture(s) sans règlement
// rapproché ».
function pieceEngagement(
  id: string, date: string, tiers: string, ht: number, tva: number, type: 'achat' | 'vente', categorie: string, nom: string,
): Ligne {
  return { ...pieceTva(id, date, tiers, ht, tva, type), dossier_id: 'd8', storage_path: `d8/${id}.pdf`, nom_fichier: nom, categorie_id: categorie }
}

function ecriture(id: string, pieceId: string, date: string, compte: string, libelle: string, sens: 'debit' | 'credit', montant: number, mouvement: string | null = null): Ligne {
  return {
    id, dossier_id: 'd8', piece_id: pieceId, ligne_bancaire_id: mouvement, date, compte, libelle, sens, montant,
    statut: 'proposee', created_at: MAINTENANT,
  }
}

const ENGAGEMENT_D8 = {
  pieces: [
    pieceEngagement('e1', '2026-07-10', 'Maison Arlan', 3000, 600, 'vente', 'c9', 'arlan-facture-0710.pdf'),
    pieceEngagement('e2', '2026-08-05', 'Imprimerie Duval', 450, 90, 'achat', 'c7', 'duval-facture-0805.pdf'),
    pieceEngagement('e3', '2026-09-01', 'Cloud Hébergement', 100, 20, 'achat', 'c8', 'cloud-facture-0901.pdf'),
    // Un écran de studio acheté en septembre 2025 et immobilisé, dont la dotation 2025 n'est pas écrite : la
    // Checklist la réclame.
    pieceEngagement('e4', '2025-09-01', 'Studio Lumière', 2400, 480, 'achat', 'c7', 'studio-lumiere-ecran.pdf'),
    // Une vente encaissée EN PARTIE : elle reste ouverte au 411, avec son reste, dans les comptes de tiers de la
    // Balance des comptes (lib/lettrage.ts) — à côté de l'achat qui attend son règlement et de l'écran de studio.
    pieceEngagement('e5', '2026-08-28', 'Atelier Corsaire', 1500, 300, 'vente', 'c9', 'corsaire-facture-0828.pdf'),
    // LE LETTRAGE FAIT À LA MAIN (ligne 32, seconde brique, lib/lettrage.ts) : une facture de l'imprimeur annulée par
    // son avoir, lettrées ensemble sans mouvement bancaire — elles ne sont plus ouvertes ; un avoir de l'hébergeur lettré
    // avec sa facture puis corrigé à la baisse, si bien que le lettrage ne se solde plus (il reste 60 €) ; et un avoir
    // consenti à l'atelier pour le reste de sa facture encaissée en partie, que la carte PROPOSE de lettrer.
    pieceEngagement('e6', '2026-09-08', 'Imprimerie Duval', 200, 40, 'achat', 'c7', 'duval-facture-0908.pdf'),
    pieceEngagement('e7', '2026-09-12', 'Imprimerie Duval', -200, -40, 'achat', 'c7', 'duval-avoir-0912.pdf'),
    pieceEngagement('e8', '2026-09-10', 'Cloud Hébergement', -50, -10, 'achat', 'c8', 'cloud-avoir-0910.pdf'),
    pieceEngagement('e9', '2026-09-20', 'Atelier Corsaire', -666.67, -133.33, 'vente', 'c9', 'corsaire-avoir-0920.pdf'),
  ],
  lignes: [
    { ...paiementTva('b1', '2026-07-25', 'VIR MAISON ARLAN', 3600, 'e1'), dossier_id: 'd8' },
    { ...paiementTva('b2', '2026-08-20', 'PRLV IMPRIMERIE DUVAL', -540, 'e2'), dossier_id: 'd8' },
    { ...paiementTva('b3', '2026-09-15', 'VIR ATELIER CORSAIRE ACOMPTE', 1000, 'e5'), dossier_id: 'd8' },
  ],
  ecritures: [
    ecriture('w1', 'e1', '2026-07-10', '706000', 'Maison Arlan', 'credit', 3000),
    ecriture('w2', 'e1', '2026-07-10', '445710', 'Maison Arlan', 'credit', 600),
    ecriture('w3', 'e1', '2026-07-10', '411000', 'Maison Arlan', 'debit', 3600),
    ecriture('w4', 'e1', '2026-07-25', '411000', 'Maison Arlan', 'credit', 3600, 'b1'),
    ecriture('w5', 'e1', '2026-07-25', '512000', 'Maison Arlan', 'debit', 3600, 'b1'),
    ecriture('w6', 'e2', '2026-08-05', '606400', 'Imprimerie Duval', 'debit', 450),
    ecriture('w7', 'e2', '2026-08-05', '445660', 'Imprimerie Duval', 'debit', 90),
    ecriture('w8', 'e2', '2026-08-05', '401000', 'Imprimerie Duval', 'credit', 540),
    ecriture('w9', 'e2', '2026-08-20', '401000', 'Imprimerie Duval', 'debit', 540, 'b2'),
    ecriture('w10', 'e2', '2026-08-20', '512000', 'Imprimerie Duval', 'credit', 540, 'b2'),
    ecriture('w11', 'e3', '2026-09-01', '651000', 'Cloud Hébergement', 'debit', 100),
    ecriture('w12', 'e3', '2026-09-01', '445660', 'Cloud Hébergement', 'debit', 20),
    ecriture('w13', 'e3', '2026-09-01', '401000', 'Cloud Hébergement', 'credit', 120),
    // L'ACQUISITION de l'écran de studio (lib/ecritures.ts) : le bien au compte de sa nature, sa TVA au 445620
    // (sur immobilisations), la dette au 404000 (fournisseurs d'immobilisations), à la date de la facture.
    ecriture('w14', 'e4', '2025-09-01', '218300', 'Studio Lumière', 'debit', 2400),
    ecriture('w15', 'e4', '2025-09-01', '445620', 'Studio Lumière', 'debit', 480),
    ecriture('w16', 'e4', '2025-09-01', '404000', 'Studio Lumière', 'credit', 2880),
    ecriture('w17', 'e5', '2026-08-28', '706000', 'Atelier Corsaire', 'credit', 1500),
    ecriture('w18', 'e5', '2026-08-28', '445710', 'Atelier Corsaire', 'credit', 300),
    ecriture('w19', 'e5', '2026-08-28', '411000', 'Atelier Corsaire', 'debit', 1800),
    ecriture('w20', 'e5', '2026-09-15', '411000', 'Atelier Corsaire', 'credit', 1000, 'b3'),
    ecriture('w21', 'e5', '2026-09-15', '512000', 'Atelier Corsaire', 'debit', 1000, 'b3'),
    // Un avoir s'écrit à l'envers de sa facture (lib/engagement.ts) : sa charge au crédit, sa dette au débit.
    ecriture('w22', 'e6', '2026-09-08', '606400', 'Imprimerie Duval', 'debit', 200),
    ecriture('w23', 'e6', '2026-09-08', '445660', 'Imprimerie Duval', 'debit', 40),
    ecriture('w24', 'e6', '2026-09-08', '401000', 'Imprimerie Duval', 'credit', 240),
    ecriture('w25', 'e7', '2026-09-12', '606400', 'Imprimerie Duval', 'credit', 200),
    ecriture('w26', 'e7', '2026-09-12', '445660', 'Imprimerie Duval', 'credit', 40),
    ecriture('w27', 'e7', '2026-09-12', '401000', 'Imprimerie Duval', 'debit', 240),
    ecriture('w28', 'e8', '2026-09-10', '651000', 'Cloud Hébergement', 'credit', 50),
    ecriture('w29', 'e8', '2026-09-10', '445660', 'Cloud Hébergement', 'credit', 10),
    ecriture('w30', 'e8', '2026-09-10', '401000', 'Cloud Hébergement', 'debit', 60),
    ecriture('w31', 'e9', '2026-09-20', '706000', 'Atelier Corsaire', 'debit', 666.67),
    ecriture('w32', 'e9', '2026-09-20', '445710', 'Atelier Corsaire', 'debit', 133.33),
    ecriture('w33', 'e9', '2026-09-20', '411000', 'Atelier Corsaire', 'credit', 800),
  ],
  // Ce que la base garde d'un lettrage fait à la main : l'appariement, rien d'autre. Le code et la date se calculent.
  lettrages: [
    { id: 'lm1', dossier_id: 'd8', groupe: 'lg1', piece_id: 'e6', compte: '401000', created_at: '2026-09-22T09:30:00Z' },
    { id: 'lm2', dossier_id: 'd8', groupe: 'lg1', piece_id: 'e7', compte: '401000', created_at: '2026-09-22T09:30:00Z' },
    { id: 'lm3', dossier_id: 'd8', groupe: 'lg2', piece_id: 'e3', compte: '401000', created_at: '2026-09-23T14:10:00Z' },
    { id: 'lm4', dossier_id: 'd8', groupe: 'lg2', piece_id: 'e8', compte: '401000', created_at: '2026-09-23T14:10:00Z' },
  ],
}

// Les ÉCHÉANCES DE COTISATION du cabinet infirmier (lib/cotisationRapprochee.ts) : l'appel d'août de l'Urssaf,
// prélevé et écrit — la cotisation au 646000, sa CSG-CRDS au 108000 ; l'échéance de septembre de la caisse
// de retraite, rapprochée avant que le rapprochement écrive, donc sans écriture (« Écrire les 1 » dans
// Cotisations, un point de la Checklist) ; un remboursement rapproché à tort d'un appel, qui ne s'écrit pas
// (la pastille « Ne s'écrit pas » dans Banque) ; l'appel d'octobre, que rien ne paie encore (le geste « Payée depuis le
// compte personnel… ») ; et celui de juillet, payé depuis le compte personnel de l'infirmière et écrit — la cotisation hors
// CSG-CRDS au 646000, face au 108000 (lib/cotisationPersonnelle.ts, ligne 26.6, phase C).
function echeanceCotisation(id: string, echeance: string, appele: number, csg: number | null, paiementPersonnel: string | null = null): Ligne {
  return {
    id, dossier_id: 'd1', echeance, montant_appele: appele, montant_verse: null, montant_csg_crds: csg,
    previsionnel: false, created_at: MAINTENANT, paiement_personnel_le: paiementPersonnel,
  }
}

const COTISATIONS_D1 = {
  echeances: [
    echeanceCotisation('cs1', '2026-08-05', 520, 48.5),
    echeanceCotisation('cs2', '2026-09-05', 310, null),
    echeanceCotisation('cs3', '2026-09-20', 180, null),
    echeanceCotisation('cs4', '2026-10-05', 520, 48.5),
    echeanceCotisation('cs5', '2026-07-05', 520, 48.5, '2026-07-08'),
  ],
  lignes: [
    { ...ligne('l21', '2026-08-05', 'PRLV URSSAF COTISATIONS AOUT', -520, 'rapprochee', null), cotisation_id: 'cs1' },
    { ...ligne('l22', '2026-09-07', 'PRLV CAISSE RETRAITE ECHEANCE SEPTEMBRE', -310, 'rapprochee', null), cotisation_id: 'cs2' },
    { ...ligne('l23', '2026-09-21', 'VIR URSSAF REMBOURSEMENT', 180, 'rapprochee', null), cotisation_id: 'cs3' },
  ],
  ecritures: [
    ecritureReleve('r28', 'l21', '2026-08-05', '646000', 'PRLV URSSAF COTISATIONS AOUT', 'debit', 471.5),
    ecritureReleve('r29', 'l21', '2026-08-05', '108000', 'PRLV URSSAF COTISATIONS AOUT', 'debit', 48.5),
    ecritureReleve('r30', 'l21', '2026-08-05', '512000', 'PRLV URSSAF COTISATIONS AOUT', 'credit', 520),
    { ...ecritureReleve('r31p', null, '2026-07-08', '646000', 'Cotisation, échéance du 05/07/2026, payée depuis le compte personnel', 'debit', 471.5), cotisation_id: 'cs5' },
    { ...ecritureReleve('r32p', null, '2026-07-08', '108000', 'Cotisation, échéance du 05/07/2026, payée depuis le compte personnel', 'credit', 471.5), cotisation_id: 'cs5' },
  ],
}

// Une conversation d'assistant, pour photographier le panneau de droite ouvert — mêmes données
// fictives que le reste (Télécom Plus, LogiSoins) : le texte des réponses est écrit ici, jamais tiré
// d'un vrai échange.
function message(n: number, role: 'user' | 'assistant', texte: string, outils: string[] | null = null): Ligne {
  return {
    id: `m${n}`, dossier_id: 'd1', conversation_id: 'c1', role, texte, outils_utilises: outils,
    tokens_entree: null, tokens_sortie: null, created_by: 'u1', created_at: `2026-09-25T07:5${n}:00Z`,
  }
}

// Une ouverture reprise d'un autre logiciel (voir lib/aNouveaux.ts) : c'est elle qui fait paraître la
// note d'ouverture des Écritures et de la Balance des comptes, la ligne « Depuis l'ouverture » de la
// trésorerie et le bloc « Ouverture enregistrée » des Informations. Équilibrée au centime, comme la
// base l'exige.
function aNouveau(id: string, compte: string, compteOrigine: string, libelle: string, sens: 'debit' | 'credit', montant: number): Ligne {
  return {
    id, dossier_id: 'd1', date: '2026-01-01', compte, compte_origine: compteOrigine, libelle, sens, montant,
    source_nom: 'balance-2025.csv', source_empreinte: '0'.repeat(64), created_at: MAINTENANT,
  }
}

// Les natures : une partagée par le cabinet, une propre au cabinet infirmier, chacune avec son compte.
const natures: Ligne[] = [
  { id: 'n1', dossier_id: null, libelle: 'Matériel informatique', duree_annees_defaut: 3, ordre: 1, compte_immobilisation: '218300' },
  { id: 'n2', dossier_id: 'd1', libelle: 'Matériel médical', duree_annees_defaut: 10, ordre: 2, compte_immobilisation: '215400' },
  { id: 'n3', dossier_id: null, libelle: 'Matériel de transport', duree_annees_defaut: 5, ordre: 3, compte_immobilisation: '218200' },
]

// ── LES DEUX DOSSIERS DE LA VALIDATION (d9, d10) ──────────────────────────────────────────────────────────
//
// Leurs écritures sont celles que l'application ÉCRIRAIT — composées par ses propres fonctions, pas recopiées
// ici —, l'exercice 2025 de d9 est validé avec la numérotation même de son FEC, et sa 2035 gardée est celle
// que la Clôture calcule. Écrites à la main, une écriture d'un centime à côté ou une 2035 arrondie
// autrement ferait dire au banc « la 2035 ne se retrouve plus » ou « écart de concordance » : ce que les
// captures montreraient viendrait du banc, pas de l'application. Si la base refusait une de ces écritures, la
// Clôture le dirait aussi — c'est la même règle des deux côtés.

// Le plan lu d'un dossier qui ne règle rien : les comptes, les libellés et les préfixes du catalogue (ligne 43, PC3).
const TRESORERIE: ModeleComptable = {
  mode: 'tresorerie', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT,
  libelles: Object.fromEntries(ROLES_COMPTABLES.map((r) => [r.role, r.libelleDefaut])) as LibellesDuPlan,
  prefixes: { fournisseurs: 'F', fournisseurs_immobilisations: 'FI', clients: 'C' },
}

function pieceDe(dossier: string, id: string, date: string, tiers: string, ttc: number, categorie: string): Ligne {
  return { ...piece(id, date, tiers, ttc, 0, categorie, 'validee'), dossier_id: dossier, storage_path: `${dossier}/${id}.pdf` }
}

function mouvementDe(dossier: string, id: string, date: string, libelle: string, montant: number, statut: string, lien: Ligne = {}): Ligne {
  return { ...ligne(id, date, libelle, montant, statut, null), dossier_id: dossier, source_fichier: `releve-${date.slice(0, 4)}.csv`, ...lien }
}

interface SourcesDeValidation {
  dossier: string
  // Préfixe des identifiants d'écriture, propre au dossier.
  prefixe: string
  pieces: Ligne[]
  lignes: Ligne[]
  cotisations: Ligne[]
  immobilisations: Ligne[]
  vehicules: Ligne[]
  // Les exercices dont la dotation de chaque bien est écrite.
  dotations: number[]
}

function ecrituresDe(s: SourcesDeValidation): Ligne[] {
  const lignes = s.lignes as unknown as LigneBancaire[]
  const rapprochees = lignes.filter((l) => l.statut === 'rapprochee')
  // Ni règlement groupé ni virement mixte dans ces dossiers : aucun n'a basculé (étape VF5h).
  // Ni paiement par la caisse (étape C9a) : ces dossiers de référence n'en ont aucun.
  const paiements = paiementsDesPieces(rapprochees, [], [], AUCUN_PAIEMENT_PAR_LA_CAISSE)
  const acquisitions = acquisitionsDesBiens(s.immobilisations as unknown as Immobilisation[], natures as unknown as NatureImmobilisation[], null)
  let n = 0
  const ecriture = (l: { compte: string; sens: 'debit' | 'credit'; montant: number; libelle: string; date: string }, liens: Ligne): Ligne => ({
    id: `${s.prefixe}${++n}`, dossier_id: s.dossier, piece_id: null, ligne_bancaire_id: null, immobilisation_id: null, vehicule_id: null,
    date: l.date, compte: l.compte, libelle: l.libelle, sens: l.sens, montant: l.montant, statut: 'proposee', created_at: MAINTENANT,
    valide_le: null, journal_code: null, numero_ecriture: null, piece_ref: null, piece_date: null, compte_lib: null, comp_aux_num: null,
    comp_aux_lib: null, ...liens,
  })
  // Les dossiers d9 et d10 n'ont pas basculé : aucune de leurs factures n'est source de sa vente (étape VF6a).
  const parPiece = piecesAComptabiliser(s.pieces as unknown as Piece[], categories as unknown as Categorie[], acquisitions, new Set())
    .flatMap(({ piece: p, compte, immobilisation }) =>
      lignesPourPiece(s.dossier, p, { compte, immobilisation }, false, paiements.get(p.id) ?? [], TRESORERIE, banquesDuDossier({ etat: 'sans_objet' }, TRESORERIE.plan), PARTS_PERSONNELLES_ABSENTES)
        .map((l) => ecriture(l, { piece_id: l.piece_id, ligne_bancaire_id: l.ligne_bancaire_id ?? null })))
  const parMouvement = rapprochees.flatMap((m) => {
    const categorie = categories.find((c) => c.id === m.categorie_id)
    const cotisation = s.cotisations.find((c) => c.id === m.cotisation_id) as unknown as CotisationDeclaree | undefined
    const lignesDuMouvement = categorie ? ecritureDuMouvement(m, String(categorie.compte_comptable), null, PLAN_PAR_DEFAUT)
      : cotisation ? ecritureDeLaCotisation(m, cotisation, TRESORERIE.mode, PLAN_PAR_DEFAUT)
        : []
    return lignesDuMouvement.map((l) => ecriture({ ...l, date: m.date }, { ligne_bancaire_id: m.id }))
  })
  const virements = lignes.filter((m) => m.prelevement_personnel)
    .flatMap((m) => ecritureDuVirementPersonnel(m, TRESORERIE).map((l) => ecriture({ ...l, date: m.date }, { ligne_bancaire_id: m.id })))
  const dotations = s.immobilisations.flatMap((b) => {
    const bien = b as unknown as Immobilisation
    const compte = String(natures.find((x) => x.id === bien.nature_id)?.compte_immobilisation)
    return s.dotations.flatMap((annee) => ecritureDeLaDotation(bien, compte, annee, null, PLAN_PAR_DEFAUT)
      .map((l) => ecriture({ ...l, date: `${annee}-12-31` }, { immobilisation_id: bien.id })))
  })
  const forfaits = s.vehicules.flatMap((v) => {
    const vehicule = v as unknown as VehiculeDossier
    return (ecritureDuForfait(vehicule, TRESORERIE, null) ?? [])
      .map((l) => ecriture({ ...l, date: `${vehicule.annee}-12-31` }, { vehicule_id: vehicule.id }))
  })
  return [...parPiece, ...parMouvement, ...virements, ...dotations, ...forfaits]
}

// VALIDE un exercice comme `valider_exercice` le laisse : chaque écriture de l'exercice porte son journal, son
// numéro et les champs du FEC que la numérotation lui donne, et l'exercice validé garde ses totaux et sa 2035
// — calculée exactement comme la Clôture la calcule. L'empreinte est fictive : le banc répond « intacte » à
// `verifier_exercice_valide`. Et la validation écrit l'ouverture de l'exercice suivant (ligne 34) : ses soldes
// reportés, que le report de l'application tire de la même numérotation, comme la base les tire des écritures figées.
function valider(
  s: SourcesDeValidation, ecritures: Ligne[], annee: number, valideLe: string, empreinte: string,
): { valide: Ligne; reportes: Ligne[] } {
  const dansLExercice = ecritures.filter((e) => String(e.date) <= `${annee}-12-31` && String(e.date) >= `${annee}-01-01`)
  const numerotation = numeroterFec(
    dansLExercice as unknown as EcritureBrouillon[], s.pieces as unknown as Piece[], categories as unknown as Categorie[], [],
    // Le dossier que le banc valide n'a pas basculé : aucune écriture d'une vente facturée (étape VF4c2). Il ne tient pas de
    // caisse non plus : aucune opération à numéroter (étape C3b). Et la validation ne fige pas encore les quatre champs d'un
    // BNC en trésorerie (lot FEC22c1 : la numérotation figée est celle du drapeau baissé).
    TRESORERIE, s.lignes as unknown as MouvementBancaire[], [], OPERATIONS_DE_CAISSE_ABSENTES, CHAMPS_BNC_NON_EXPORTES,
  )
  if (numerotation.horsFec.length > 0) console.error('[banc] écritures hors du FEC dans le dossier validé', numerotation.horsFec)
  for (const l of numerotation.lignes) {
    Object.assign(ecritures.find((e) => e.id === l.ecriture.id)!, {
      statut: 'validee', valide_le: valideLe, journal_code: l.journal, numero_ecriture: l.numero, piece_ref: l.pieceRef,
      piece_date: l.pieceDate, compte_lib: l.compteLib, comp_aux_num: l.compAuxNum, comp_aux_lib: l.compAuxLib,
    })
  }
  const centimes = (sens: 'debit' | 'credit') =>
    dansLExercice.filter((e) => e.sens === sens).reduce((t, e) => t + Math.round(Number(e.montant) * 100), 0) / 100

  const lignes = (s.lignes as unknown as LigneBancaire[]).filter((l) => l.statut === 'rapprochee')
  const declaration = calculerDeclaration2035(
    annee, s.pieces as unknown as Piece[], categories as unknown as Categorie[], s.immobilisations as unknown as Immobilisation[],
    cotisationsComptees(s.cotisations as unknown as CotisationDeclaree[], lignes, TRESORERIE.mode),
    s.vehicules as unknown as VehiculeDossier[], false, paiementsDesPieces(lignes, [], [], AUCUN_PAIEMENT_PAR_LA_CAISSE), partsDuReleve(lignes, categories as unknown as Categorie[], [], false),
    // Ni l'un ni l'autre dossier n'est assujetti : aucune déclaration de TVA, donc aucun arrondi de liquidation.
    [],
    PLAN_PAR_DEFAUT,
    // Aucune facture du banc n'est SOURCE de sa vente (`source_de_la_vente: false` partout) : les ventes facturées que la
    // Clôture lirait de ces dossiers sont vides, et la valeur vide le dit (étape VF3b1).
    ventesFactureesVides(s.dossier),
    { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS,
  )
  const { valeurs } = valeursDesCases(declaration, AUCUNE_SAISIE_2035)
  const dossier = dossiers.find((d) => d.id === s.dossier)!
  const entete = { nom: dossier.nom as string | null, activite: dossier.libelle_naf as string | null, siret: dossier.siret as string | null }
  const report = soldesAReporter(mouvementsDeCloture(numerotation), TRESORERIE, annee)
  if (report.horsClasses.length > 0 || report.ecartCentimes !== 0) console.error('[banc] la base refuserait ce report', report)
  return {
    valide: {
      dossier_id: s.dossier, annee, valide_le: valideLe, valide_par: 'u1', mode_comptable: TRESORERIE.mode,
      nb_lignes: dansLExercice.length,
      nb_ecritures: new Set(numerotation.lignes.map((l) => `${l.journal}|${l.numero}`)).size,
      total_debit: centimes('debit'), total_credit: centimes('credit'),
      empreinte_precedente: null, empreinte,
      declaration: instantane2035(declaration, valeurs, arrondirPourFormulaire(valeurs, annee), entete),
    },
    // Leurs libellés du FEC restent nuls tant que l'exercice qu'ils ouvrent n'est pas validé.
    reportes: report.soldes.map((solde, i) => ({
      id: `${s.prefixe}-sr${i + 1}`, dossier_id: s.dossier, date: report.date, compte: solde.compte, libelle: solde.libelle,
      sens: solde.sens, montant: solde.montant, source_nom: report.source, source_empreinte: empreinte, created_at: valideLe,
      compte_lib: null, ecriture_lib: null,
    })),
  }
}

// Hélène Marchand, kinésithérapeute, tient sa comptabilité de trésorerie : 2025 est VALIDÉ — ses pièces, ses
// mouvements, son bien, sa ligne du cadre 7 et son échéance de cotisation sont figés avec ses écritures — et
// 2026, en cours, porte un loyer réglé et un virement de l'Assurance maladie à traiter.
const SOURCES_D9: SourcesDeValidation = {
  dossier: 'd9',
  prefixe: 'k-e',
  pieces: [
    pieceDe('d9', 'k1', '2025-01-05', 'SCI Les Platanes', 700, 'c6'),
    // L'empreinte de dépôt du contrat d'assurance (R7C2) : celle des octets que le faux stockage rend de cette pièce (`originalDuBanc`),
    // que le paquet d'archive relit ; la citation du dossier permanent a CHANGÉ depuis (voir plus bas).
    { ...pieceDe('d9', 'k2', '2025-04-02', 'Assurance Pro Santé', 380, 'c4'), storage_hash: 'b8576b75b1b60711927274ba369ae94e3a0f678ec8e5bffdaec026e21d626c9b' },
    pieceDe('d9', 'k3', '2025-10-01', 'Informatique Pro', 1500, 'c7'),
    pieceDe('d9', 'k4', '2026-01-05', 'SCI Les Platanes', 700, 'c6'),
  ],
  lignes: [
    mouvementDe('d9', 'm1', '2025-01-08', 'PRLV SCI LES PLATANES LOYER JANVIER', -700, 'rapprochee', { piece_id: 'k1' }),
    mouvementDe('d9', 'm2', '2025-04-10', 'PRLV ASSURANCE PRO SANTE', -380, 'rapprochee', { piece_id: 'k2' }),
    mouvementDe('d9', 'm3', '2025-10-03', 'CB INFORMATIQUE PRO', -1500, 'rapprochee', { piece_id: 'k3' }),
    mouvementDe('d9', 'm4', '2025-06-20', 'VIR CPAM REMBOURSEMENTS JUIN', 6200, 'rapprochee', { categorie_id: 'c9' }),
    mouvementDe('d9', 'm5', '2025-11-20', 'VIR CPAM REMBOURSEMENTS NOVEMBRE', 5400, 'rapprochee', { categorie_id: 'c9' }),
    mouvementDe('d9', 'm6', '2025-12-31', 'FRAIS TENUE DE COMPTE', -24, 'rapprochee', { categorie_id: 'c10' }),
    mouvementDe('d9', 'm7', '2025-09-05', 'PRLV URSSAF COTISATIONS', -950, 'rapprochee', { cotisation_id: 'ck1' }),
    mouvementDe('d9', 'm10', '2025-12-15', 'VIR COMPTE PERSO DECEMBRE', -2000, 'ignoree', { prelevement_personnel: true }),
    mouvementDe('d9', 'm8', '2026-01-08', 'PRLV SCI LES PLATANES LOYER JANVIER', -700, 'rapprochee', { piece_id: 'k4' }),
    mouvementDe('d9', 'm9', '2026-02-20', 'VIR CPAM REMBOURSEMENTS FEVRIER', 3100, 'non_rapprochee'),
  ],
  cotisations: [{ ...echeanceCotisation('ck1', '2025-09-05', 950, 90), dossier_id: 'd9' }],
  immobilisations: [{
    id: 'i-d9', dossier_id: 'd9', piece_id: 'k3', nature_id: 'n1', libelle: 'Ordinateur portable', valeur: 1500,
    date_acquisition: '2025-10-01', date_mise_en_service: null, duree_annees: 3, created_at: MAINTENANT,
  }],
  vehicules: [{ ...vehicule('ve-d9', 2025, 'Renault Clio', 'voiture', 4, 'thermique', 'super_sans_plomb', 6000), dossier_id: 'd9' }],
  dotations: [2025],
}
const ECRITURES_D9 = ecrituresDe(SOURCES_D9)
const VALIDATION_D9 = valider(SOURCES_D9, ECRITURES_D9, 2025, '2026-03-02T09:30:00Z', '9f2c4e81b07d36a5c8e1f4290b6d73e5a1c9f08b2e4d6a7c3b5f1e9d0a2c4b68')

// Paul Bertin, ostéopathe : 2025 est complet — sa pièce est payée, son encaissement affecté, ses écritures
// écrites et concordantes — et attend sa validation. Sa carte montre l'ouverture que la validation écrira, et son
// exercice 2026 dit l'attendre.
const SOURCES_D10: SourcesDeValidation = {
  dossier: 'd10',
  prefixe: 'q-e',
  pieces: [pieceDe('d10', 'o1', '2025-03-01', 'Cabinet Partagé Saint-Roch', 450, 'c6')],
  lignes: [
    mouvementDe('d10', 'q1', '2025-03-03', 'PRLV CABINET PARTAGE SAINT ROCH', -450, 'rapprochee', { piece_id: 'o1' }),
    // 168 300 € d'honoraires en 2025 (ligne 48) : au-delà de 152 500 €, sa Clôture montre l'annexe 2035-E DUE — son tableau,
    // ses libellés de trois lignes, ce qu'elle suppose —, que le banc mesure sur les visites de 2025 de ce dossier.
    mouvementDe('d10', 'q2', '2025-05-15', 'VIR PATIENTS MAI', 168300, 'rapprochee', { categorie_id: 'c9' }),
    // 2026 a commencé : ses comptes de bilan partent de zéro tant que 2025 n'est pas validé, et ses écrans le disent.
    mouvementDe('d10', 'q3', '2026-01-20', 'VIR PATIENTS JANVIER', 1800, 'rapprochee', { categorie_id: 'c9' }),
  ],
  cotisations: [],
  immobilisations: [],
  vehicules: [],
  dotations: [],
}
const ECRITURES_D10 = ecrituresDe(SOURCES_D10)

// ── LES FACTURES ÉMISES DU CABINET INFIRMIER (ligne 28.5, étape c4) ────────────────────────────────────────────────
//
// Trois factures, pour mesurer ce que l'onglet Factures ne pouvait pas montrer faute de données :
//   - F2026-0012, validée, à un ORGANISME PUBLIC dont le nom est très long, avec toutes ses mentions (SIREN, code service,
//     numéro d'engagement, période) : la plateforme du client a refusé son dépôt, en un détail LONG, puis l'envoi par
//     Super PDP est parti sans réponse il y a plus d'un quart d'heure — c'est ce qui offre « Abandonner » ;
//   - F2026-0013, validée, à une ENTREPRISE, partie par Super PDP et acceptée : l'historique de ses statuts ;
//   - un brouillon, à un particulier.
// Le dossier est exonéré (art. 261, 4, 1°) : chaque ligne est à 0 %, et l'en-tête se déduit des lignes comme
// `enregistrer_facture` l'écrit. Les lignes sont typées sur celles de l'application (src/lib/types.ts) : une colonne
// ajoutée à `FactureEmise` fait échouer `tsc -b` ici, au lieu de s'afficher vide sur le banc. Les SIREN et SIRET des
// clients sont fictifs, mais portent une clé de Luhn valide : le jugement du générateur de la facture électronique
// ne les refuse pas.
//
// Le faux client n'ordonne rien : les factures sont rangées dans l'ordre que la lecture réelle rend (date d'émission
// décroissante), les transmissions et les événements dans celui de leur date.

// Un instant `minutes` avant MAINTENANT. « Abandonner » se juge sur l'horloge du NAVIGATEUR (lib/transmissionsFactures.ts) :
// une transmission datée d'avant MAINTENANT est abandonnable le jour où le banc tourne, quel qu'il soit.
const avantMaintenant = (minutes: number) => new Date(Date.parse(MAINTENANT) - minutes * 60_000).toISOString()

type LigneSaisie = Pick<FactureLigne, 'designation' | 'quantite' | 'prix_unitaire_ht' | 'taux_tva'> & Partial<Pick<FactureLigne, 'remise_centimes' | 'remise_motif'>>

const LIGNES_F12: LigneSaisie[] = [{
  designation: 'Soins infirmiers à domicile — tournées du matin et du soir auprès des patients du service, du 1er au 31 août 2026 (marché 2026-SSIAD-07)',
  quantite: 40, prix_unitaire_ht: 46, taux_tva: 0,
}]
const LIGNES_F13: LigneSaisie[] = [
  { designation: 'Soins infirmiers auprès des résidents — forfait d’août 2026', quantite: 1, prix_unitaire_ht: 2150, taux_tva: 0 },
  { designation: 'Frais de déplacement de la tournée', quantite: 4, prix_unitaire_ht: 37.5, taux_tva: 0 },
]
const LIGNES_BROUILLON: LigneSaisie[] = [
  { designation: 'Soins infirmiers non pris en charge — séance du 22 septembre 2026', quantite: 1, prix_unitaire_ht: 38, taux_tva: 0 },
]

const PENALITES_DE_RETARD =
  "En cas de retard de paiement, une pénalité égale à trois fois le taux d'intérêt légal sera exigible, " +
  'ainsi qu\'une indemnité forfaitaire pour frais de recouvrement de 40 €.'

const MENTIONS_LEGALES_D1 = [mentionTva('exonere', 'cgi_261_4_1'), PENALITES_DE_RETARD].join('\n')

// L'émetteur est recopié du dossier à chaque enregistrement (jamais relu à l'affichage) : le cabinet infirmier d1.
const EMETTEUR_D1 = {
  emetteur_nom: 'Cabinet infirmier Moreau', emetteur_siret: '12345678900012',
  emetteur_adresse: '12 rue des Mimosas\n13100 Aix-en-Provence',
}

const FACTURES_D1: FactureEmise[] = [
  // Le brouillon : « Supprimer » à la place des boutons d'une facture validée, aucun numéro, un client particulier
  // (non assujetti) sans SIREN ni adresse de facturation électronique, et l'option pour les débits encore nulle.
  {
    id: 'f14', dossier_id: 'd1', numero: null, statut: 'brouillon', type: 'facture', facture_origine_id: null,
    date_emission: '2026-09-24', date_echeance: null,
    tiers_nom: 'Mme Josiane Faure', tiers_adresse: '3 impasse du Lavoir\n13100 Aix-en-Provence', tiers_siret: null,
    ...calculerTotaux(LIGNES_BROUILLON),
    mentions_legales: MENTIONS_LEGALES_D1, notes: 'Séance non remboursée par l’Assurance maladie : règlement à réception.',
    source_de_la_vente: false, acompte: false, date_versement_acompte: null,
    ...EMETTEUR_D1,
    superpdp_invoice_id: null, superpdp_dernier_statut: null, tiers_email: null,
    created_by: 'u-claire', valide_par: null, created_at: '2026-09-24T16:10:00Z', validated_at: null,
    type_client: 'non_assujetti', tiers_siren: null, tiers_adresse_electronique: null, code_service: null, numero_engagement: null,
    nature_operation: 'services', date_prestation: '2026-09-22', periode_debut: null, periode_fin: null,
    livraison_adresse: null, livraison_code_postal: null, livraison_ville: null, livraison_pays: null, option_debits: null,
  },
  // Une ENTREPRISE, partie par Super PDP (4242) et acceptée par son destinataire (fr:205) : son badge de la liste dit le
  // statut de Super PDP, et la fenêtre de transmission en garde l'historique. La prestation s'est achevée avant la facture.
  {
    id: 'f13', dossier_id: 'd1', numero: 'F2026-0013', statut: 'validee', type: 'facture', facture_origine_id: null,
    date_emission: '2026-09-18', date_echeance: '2026-10-18',
    tiers_nom: 'Résidence Les Cèdres SAS', tiers_adresse: '7 chemin des Cèdres\n13090 Aix-en-Provence', tiers_siret: '77712345600017',
    ...calculerTotaux(LIGNES_F13),
    mentions_legales: MENTIONS_LEGALES_D1, notes: null,
    source_de_la_vente: false, acompte: false, date_versement_acompte: null,
    ...EMETTEUR_D1,
    superpdp_invoice_id: 4242, superpdp_dernier_statut: 'fr:205', tiers_email: 'comptabilite@residence-cedres.example',
    created_by: 'u1', valide_par: 'u1', created_at: '2026-09-18T08:30:00Z', validated_at: '2026-09-18T08:55:00Z',
    type_client: 'assujetti', tiers_siren: '777123456', tiers_adresse_electronique: '777123456',
    code_service: null, numero_engagement: null,
    nature_operation: 'services', date_prestation: '2026-08-31', periode_debut: null, periode_fin: null,
    livraison_adresse: null, livraison_code_postal: null, livraison_ville: null, livraison_pays: null, option_debits: false,
  },
  // L'ORGANISME PUBLIC au nom très long : toutes les mentions d'un client de Chorus Pro, une période plutôt qu'une date, et
  // l'adresse de facturation électronique qui l'achemine jusqu'à son service.
  {
    id: 'f12', dossier_id: 'd1', numero: 'F2026-0012', statut: 'validee', type: 'facture', facture_origine_id: null,
    date_emission: '2026-09-05', date_echeance: '2026-10-05',
    tiers_nom: 'CENTRE HOSPITALIER INTERCOMMUNAL DES DEUX VALLÉES — SERVICE DE SOINS INFIRMIERS À DOMICILE',
    tiers_adresse: '18 avenue des Deux Vallées\nBP 40120\n73000 Chambéry', tiers_siret: '25010002100014',
    ...calculerTotaux(LIGNES_F12),
    mentions_legales: MENTIONS_LEGALES_D1, notes: null,
    source_de_la_vente: false, acompte: false, date_versement_acompte: null,
    ...EMETTEUR_D1,
    superpdp_invoice_id: null, superpdp_dernier_statut: null, tiers_email: 'achats@ch-deux-vallees.example',
    created_by: 'u1', valide_par: 'u1', created_at: '2026-09-05T08:40:00Z', validated_at: '2026-09-05T08:52:00Z',
    type_client: 'organisme_public', tiers_siren: '250100021',
    tiers_adresse_electronique: '250100021_25010002100014_SSIAD-DEUX-VALLEES',
    code_service: 'SSIAD-DV-0042', numero_engagement: 'EJ2026-004517',
    nature_operation: 'services', date_prestation: null, periode_debut: '2026-08-01', periode_fin: '2026-08-31',
    livraison_adresse: null, livraison_code_postal: null, livraison_ville: null, livraison_pays: null, option_debits: false,
  },
]

const lignesDeFacture = (factureId: string, lignes: LigneSaisie[]): FactureLigne[] =>
  lignes.map((l, i) => ({ id: `${factureId}-l${i + 1}`, facture_id: factureId, ordre: i + 1, reprise_facture_id: null, remise_centimes: null, remise_motif: null, ...l }))

const LIGNES_DES_FACTURES_D1: FactureLigne[] = [
  ...lignesDeFacture('f14', LIGNES_BROUILLON),
  ...lignesDeFacture('f13', LIGNES_F13),
  ...lignesDeFacture('f12', LIGNES_F12),
]

// Ce que la plateforme du client a répondu au dépôt de F2026-0012 : le détail que la fonction a nettoyé (300 caractères au
// plus) et que la fenêtre de transmission montre dans sa cellule « Détail », adresse sans espace comprise.
const DETAIL_DU_REFUS_DE_DEPOT =
  'Dépôt refusé par la plateforme (code 422) : l’adresse de facturation 250100021_25010002100014_SSIAD-DEUX-VALLEES est ' +
  'inconnue de l’annuaire, et la période du 01/08/2026 au 31/08/2026 recoupe celle d’une facture déjà déposée pour ce ' +
  'service. Corriger l’adresse, puis renouveler le dépôt.'

// Une seule transmission est ACTIVE par facture (envoi, déposée, acceptée) : F2026-0012 en a une — l'envoi par Super PDP
// sans issue connue, que le cabinet peut abandonner — derrière un dépôt refusé qui, lui, ne bloque rien. L'hôte du dépôt
// refusé est celui de la plateforme que le cabinet infirmier a reliée (`CONNEXION_PLATEFORME_D1`, déclarée plus bas).
const TRANSMISSIONS_D1: TransmissionFacture[] = [
  {
    id: 'tr1', dossier_id: 'd1', facture_id: 'f13', canal: 'superpdp', hote: 'api.superpdp.tech', flux_id: '4242',
    sha256: 'c'.repeat(64), etat: 'accepte', detail: null, cree_le: '2026-09-18T09:00:30Z', maj_le: '2026-09-18T09:20:00Z',
  },
  {
    id: 'tr2', dossier_id: 'd1', facture_id: 'f12', canal: 'plateforme', hote: 'flux.plateforme-alpha.example', flux_id: null,
    sha256: 'a'.repeat(64), etat: 'echec', detail: DETAIL_DU_REFUS_DE_DEPOT,
    cree_le: '2026-09-24T14:10:00Z', maj_le: '2026-09-24T14:10:05Z',
  },
  {
    id: 'tr3', dossier_id: 'd1', facture_id: 'f12', canal: 'superpdp', hote: 'api.superpdp.tech', flux_id: null,
    sha256: 'b'.repeat(64), etat: 'envoi', detail: null, cree_le: avantMaintenant(90), maj_le: avantMaintenant(90),
  },
]

// L'historique de F2026-0013 chez Super PDP, du plus ancien au plus récent : la fenêtre le range à l'envers.
const EVENEMENTS_SUPERPDP_D1: FactureSuperpdpEvent[] = [
  { id: 'sv1', facture_id: 'f13', superpdp_event_id: 91001, status_code: 'fr:200', status_text: 'Facture déposée sur la plateforme', occurred_at: '2026-09-18T09:01:00Z' },
  { id: 'sv2', facture_id: 'f13', superpdp_event_id: 91002, status_code: 'fr:202', status_text: 'Facture reçue par la plateforme du destinataire', occurred_at: '2026-09-18T09:04:00Z' },
  { id: 'sv3', facture_id: 'f13', superpdp_event_id: 91003, status_code: 'fr:205', status_text: 'Facture acceptée par le destinataire', occurred_at: '2026-09-18T09:20:00Z' },
]

// ── LA FACTURE ÉMISE DU DOSSIER REDEVABLE (d7), JAMAIS TRANSMISE ───────────────────────────────────────────────────
//
// Le cabinet infirmier est exonéré : ses lignes sont à 0 %, son aperçu n'imprime aucun numéro de TVA, et toutes ses
// factures validées ont déjà une transmission ou un refus. L'atelier de conseil en donne le contraire, que le banc ne
// mesurait pas : une facture VALIDÉE adressée à une entreprise, que rien n'a transmise, à deux taux — 20 % pour la mission,
// 5,5 % pour les livrets remis aux participants : une opération mixte, dont l'aperçu écrit « 5,5 % » avec sa virgule. Son aperçu
// imprime le numéro de TVA intracommunautaire de l'émetteur (calculé du SIREN de son SIRET figé, d'où le SIRET du dossier plus
// haut), et sa fenêtre de transmission offre ce que celle de F2026-0012 n'offre pas — « Envoyer par Super PDP » et « Déposer
// sur… », les deux boutons les plus larges de la rangée du bas, que les fonctions `invoke` plus bas rendent disponibles pour d7.
// Les SIREN et SIRET du client sont fictifs, mais portent une clé de Luhn valide.
const LIGNES_F7: LigneSaisie[] = [
  {
    designation: 'Mission de conseil — accompagnement à la mise en place de la facturation électronique, du 14 au 18 septembre 2026',
    quantite: 3, prix_unitaire_ht: 650, taux_tva: 20,
  },
  // Un livre imprimé : le taux réduit de 5,5 %. Les totaux de la facture se déduisent des lignes (`calculerTotaux`) :
  // 2 048,00 € HT et 395,39 € de TVA (390,00 € à 20 %, 5,39 € à 5,5 %), soit 2 443,39 € TTC.
  { designation: 'Livret de synthèse remis aux participants — quatre exemplaires imprimés', quantite: 4, prix_unitaire_ht: 24.5, taux_tva: 5.5 },
]

const FACTURES_D7: FactureEmise[] = [{
  id: 'f7', dossier_id: 'd7', numero: 'F2026-0007', statut: 'validee', type: 'facture', facture_origine_id: null,
  date_emission: '2026-09-22', date_echeance: '2026-10-22',
  tiers_nom: 'Menuiserie Roche & Fils SARL', tiers_adresse: '27 zone artisanale des Bruyères\n69130 Écully', tiers_siret: '55512345400012',
  source_de_la_vente: false, acompte: false, date_versement_acompte: null,
  ...calculerTotaux(LIGNES_F7),
  mentions_legales: PENALITES_DE_RETARD, notes: null,
  emetteur_nom: 'Atelier Bernard Conseil', emetteur_siret: '98765432400019', emetteur_adresse: '4 rue des Tanneurs\n69002 Lyon',
  superpdp_invoice_id: null, superpdp_dernier_statut: null, tiers_email: null,
  // Validée par le titulaire de l'atelier (un accès client de d7, plus bas) : l'onglet Factures du cabinet dit « par le client ».
  created_by: 'u-bernard', valide_par: 'u-bernard', created_at: '2026-09-22T09:20:00Z', validated_at: '2026-09-22T09:41:00Z',
  type_client: 'assujetti', tiers_siren: '555123454', tiers_adresse_electronique: '555123454',
  code_service: null, numero_engagement: null,
  nature_operation: 'mixte', date_prestation: '2026-09-18', periode_debut: null, periode_fin: null,
  livraison_adresse: null, livraison_code_postal: null, livraison_ville: null, livraison_pays: null, option_debits: false,
}]

const LIGNES_DES_FACTURES_D7: FactureLigne[] = lignesDeFacture('f7', LIGNES_F7)

// LA REMISE D'UNE LIGNE (RL2 à RL5, `remises_des_lignes` en production depuis le 10/12/2026) : une facture de l'atelier dont la première
// ligne porte une remise de 195,00 € et son motif, sous la désignation, la seconde n'en portant pas — l'aperçu imprime la remise sous la
// ligne et le HT net dans la colonne ; les totaux (1 853,00 € HT, 356,39 € de TVA) se tirent des lignes NETTES, par le module de l'application.
// Puis un brouillon de la même forme, dont le formulaire montre la colonne « Remise ». Fictifs.
const LIGNES_REMISEES: LigneSaisie[] = [
  {
    designation: 'Mission de conseil — audit des processus de facturation, du 5 au 9 octobre 2026',
    quantite: 3, prix_unitaire_ht: 650, taux_tva: 20, remise_centimes: 19500, remise_motif: 'Fidélité — contrat annuel',
  },
  { designation: 'Livret de synthèse remis aux participants — quatre exemplaires imprimés', quantite: 4, prix_unitaire_ht: 24.5, taux_tva: 5.5 },
]
const totauxDesRemises = (lignes: LigneSaisie[]) => totauxRemises(lignes.map((l) => ({ ...l, remise_centimes: l.remise_centimes ?? null, remise_motif: l.remise_motif ?? null })), false)
const FACTURE_REMISEE: FactureEmise = {
  ...FACTURES_D7[0], id: 'f7r', numero: 'F2026-0031', date_emission: '2026-10-12', date_echeance: '2026-11-12',
  tiers_nom: 'Imprimerie du Rhône SAS', tiers_adresse: '8 quai des Teinturiers\n69002 Lyon', tiers_siret: '44412345600019',
  ...totauxDesRemises(LIGNES_REMISEES), tiers_siren: '444123456', tiers_adresse_electronique: '444123456',
  created_at: '2026-10-12T09:20:00Z', validated_at: '2026-10-12T09:41:00Z', date_prestation: '2026-10-09',
}
const BROUILLON_REMISE: FactureEmise = {
  ...FACTURE_REMISEE, id: 'f7b', numero: null, statut: 'brouillon', date_emission: '2026-10-14', date_echeance: null,
  tiers_nom: 'Brasserie des Monts SARL', tiers_siret: '66612345800015', tiers_siren: '666123458', tiers_adresse_electronique: '666123458',
  valide_par: null, validated_at: null,
}
const LIGNES_DES_REMISES: FactureLigne[] = [...lignesDeFacture('f7r', LIGNES_REMISEES), ...lignesDeFacture('f7b', LIGNES_REMISEES)]

// LES ENCAISSEMENTS DE CETTE FACTURE (ligne 28.5, étape d3) : un virement de 1 000,00 € — la facture est « Encaissée en
// partie » —, et un chèque de 500,00 € RETIRÉ, que la fenêtre montre marqué, sans bouton. Aucun ne cite de mouvement :
// le relevé de l'atelier sert d'autres visites, qui ne doivent pas changer. La répartition est celle que l'écran
// proposerait, au prorata des TTC de chaque taux, calculée par le module plutôt que recopiée. Sa fenêtre dit aussi
// l'obligation REFUSÉE d'une facture mixte, et propose de saisir les 1 443,39 € qui restent.
const repartitionDuBanc = (encaissementId: string, centimes: number): EncaissementFactureTaux[] =>
  (repartitionProposee(centimes, ttcParTaux(FACTURES_D7[0], LIGNES_DES_FACTURES_D7)
    .map((t) => ({ taux: t.taux, resteCentimes: t.ttcCentimes }))) ?? [])
    .map((p) => ({ encaissement_id: encaissementId, dossier_id: 'd7', taux: p.taux, montant: p.centimes / 100 }))

const encaissementDuBanc = (o: Partial<EncaissementFacture> & Pick<EncaissementFacture, 'id'>): EncaissementFacture => ({
  dossier_id: 'd7', facture_id: 'f7', date_encaissement: '2026-10-01', montant: 1000, moyen: 'virement', ligne_bancaire_id: null,
  annule_id: null, motif: null, cree_par: 'u1', cree_le: '2026-10-01T09:00:00Z', retire_le: null, retire_par: null,
  compte_contrepartie: null, ...o,
})

const ENCAISSEMENTS_D7: EncaissementFacture[] = [
  encaissementDuBanc({ id: 'enc1', date_encaissement: '2026-09-30', montant: 500, moyen: 'cheque', cree_le: '2026-09-30T15:00:00Z',
    retire_le: '2026-10-02T08:00:00Z', retire_par: 'u1' }),
  encaissementDuBanc({ id: 'enc2' }),
]
const PARTS_D7: EncaissementFactureTaux[] = [...repartitionDuBanc('enc1', 50000), ...repartitionDuBanc('enc2', 100000)]

// ── LA DÉCLARATION DES ENCAISSEMENTS (ligne 28.5, étape d4) ──────────────────────────────────────────────────────────
//
// F2026-0007 ne peut rien déclarer — une facture mixte, dont l'obligation est refusée, que rien n'a transmise —, et la base
// refuserait une déclaration qui la viserait. D'où une seconde facture de l'atelier, F2026-0008 : une formation (des
// services, à 20 %), ACCEPTÉE par la plateforme du client (celle que l'atelier a reliée, `CONNEXION_PLATEFORME_D7`), émise
// en 2026 — l'obligation y est facultative, et « Déclaré sur la plateforme » s'offre. Ses encaissements disent les trois
// états de la colonne « Déclaration » : un virement de 600,00 € déclaré à la main avec une note LONGUE (elle éprouve le
// passage à la ligne), puis contre-passé — le virement rendu au client — par une contre-passation PAS ENCORE déclarée ; un
// virement de 900,00 € déclaré, qui offre « Contre-passer » ; un chèque de 300,00 €, à déclarer.
const LIGNES_F8: LigneSaisie[] = [
  {
    designation: 'Formation des équipes comptables à la facture électronique — deux sessions d’une journée, octobre 2026',
    quantite: 2, prix_unitaire_ht: 750, taux_tva: 20,
  },
]

const FACTURE_F8: FactureEmise = {
  ...FACTURES_D7[0],
  id: 'f8', numero: 'F2026-0008', date_emission: '2026-09-24', date_echeance: '2026-10-24',
  ...calculerTotaux(LIGNES_F8),
  created_at: '2026-09-24T09:00:00Z', validated_at: '2026-09-24T09:10:00Z',
  nature_operation: 'services', date_prestation: '2026-09-23',
}
const LIGNES_DE_F8: FactureLigne[] = lignesDeFacture('f8', LIGNES_F8)

const TRANSMISSIONS_D7: TransmissionFacture[] = [{
  id: 'tr8', dossier_id: 'd7', facture_id: 'f8', canal: 'plateforme', hote: 'flux.plateforme-beta.example', flux_id: 'fx-beta-208',
  sha256: 'd'.repeat(64), etat: 'accepte', detail: null, cree_par: 'u-bernard', cree_le: '2026-09-24T09:15:00Z', maj_le: '2026-09-24T09:40:00Z',
}]

const ENCAISSEMENTS_F8: EncaissementFacture[] = [
  encaissementDuBanc({ id: 'enc3', facture_id: 'f8', date_encaissement: '2026-09-28', montant: 600, cree_par: 'u-bernard', cree_le: '2026-09-28T16:00:00Z' }),
  encaissementDuBanc({
    id: 'enc4', facture_id: 'f8', date_encaissement: '2026-10-02', montant: -600, annule_id: 'enc3',
    motif: 'Virement rendu au client : la même somme avait été réglée deux fois, par virement et par chèque.',
    cree_par: 'u-bernard', cree_le: '2026-10-02T11:00:00Z',
  }),
  encaissementDuBanc({ id: 'enc5', facture_id: 'f8', date_encaissement: '2026-10-01', montant: 900 }),
  encaissementDuBanc({ id: 'enc6', facture_id: 'f8', date_encaissement: '2026-10-06', montant: 300, moyen: 'cheque', cree_le: '2026-10-06T10:00:00Z' }),
]
const PARTS_F8: EncaissementFactureTaux[] = ENCAISSEMENTS_F8.map((e) => ({
  encaissement_id: e.id, dossier_id: 'd7', taux: 20, montant: e.montant,
}))

const declarationDuBanc = (o: Partial<TransmissionEncaissement> & Pick<TransmissionEncaissement, 'id' | 'encaissement_id'>): TransmissionEncaissement => ({
  dossier_id: 'd7', facture_id: 'f8', canal: 'manuel', hote: 'flux.plateforme-beta.example', flux_id: null, sha256: null,
  etat: 'depose', detail: null, note: null, cree_par: 'u1', cree_le: '2026-09-29T10:12:00Z', maj_le: '2026-09-29T10:12:00Z', ...o,
})
const DECLARATIONS_ENCAISSEMENTS_D7: TransmissionEncaissement[] = [
  declarationDuBanc({
    id: 'te3', encaissement_id: 'enc3', cree_par: 'u-bernard',
    note: 'Saisi sur flux.plateforme-beta.example par Mme Bernard le 29/09/2026 à 10 h 12, référence de la plateforme STAT-212-0004417',
  }),
  declarationDuBanc({ id: 'te5', encaissement_id: 'enc5', note: 'Saisi par le client lui-même', cree_le: '2026-10-02T08:30:00Z', maj_le: '2026-10-02T08:30:00Z' }),
]

// ── LE CYCLE DE VIE DES FACTURES ÉMISES, LU SUR LA PLATEFORME DE L'ATELIER (ligne 28.5, étape d7) ─────────────────
//
// Une troisième facture de l'atelier, F2026-0009 : une formation que le CLIENT a déposée lui-même sur sa plateforme — aucune
// transmission ici —, prise en charge puis REFUSÉE par l'acheteur (210), motif et commentaire longs. L'onglet la montre
// « Cycle de vie · Refusée » et propose l'« Avoir interne » ; sa fenêtre de transmission dit qu'elle ne part pas ; celle de
// ses encaissements montre ses statuts, le refus en tête, et refuse l'enregistrement. F2026-0008, acceptée, a reçu trois
// statuts qui n'annulent rien — reçue par la plateforme, approuvée, paiement transmis avec ses montants tels qu'écrits — :
// sa déclaration dit « Statuts lus sur … le … : aucun refus de l'acheteur ». Tous FICTIFS.
const LIGNES_F9: LigneSaisie[] = [
  { designation: 'Atelier de prise en main de la plateforme agréée — une demi-journée', quantite: 1, prix_unitaire_ht: 480, taux_tva: 20 },
]
const FACTURE_F9: FactureEmise = {
  ...FACTURE_F8,
  id: 'f9', numero: 'F2026-0009', date_emission: '2026-09-29', date_echeance: '2026-10-29',
  ...calculerTotaux(LIGNES_F9),
  created_at: '2026-09-29T09:00:00Z', validated_at: '2026-09-29T09:05:00Z', date_prestation: '2026-09-26',
}
const LIGNES_DE_F9: FactureLigne[] = lignesDeFacture('f9', LIGNES_F9)

const statutDuBanc = (o: Partial<StatutFactureRecu> & Pick<StatutFactureRecu, 'id' | 'facture_id' | 'code'>): StatutFactureRecu => ({
  dossier_id: 'd7', hote: 'flux.plateforme-beta.example', flux_id: `lc-${o.id}`, message_id: `MSG-${o.id}`, emis_le: null,
  createur_role: 'BY', date_statut: null, motifs: null, commentaire: null, montants: [], lu_par: 'u1',
  lu_le: '2026-10-08T07:44:00.000Z', ...o,
})
const STATUTS_D7: StatutFactureRecu[] = [
  statutDuBanc({ id: 's81', facture_id: 'f8', code: '202', createur_role: 'WK', emis_le: '20260924093000', date_statut: '2026-09-24' }),
  statutDuBanc({ id: 's82', facture_id: 'f8', code: '205', emis_le: '20260925101500', date_statut: '2026-09-25' }),
  statutDuBanc({
    id: 's83', facture_id: 'f8', code: '211', emis_le: '20260928160000', date_statut: '2026-09-28',
    montants: [{ code: 'MPA', montant: '900.00', devise: 'EUR', taux: '20.00', date: '2026-09-28' }],
  }),
  statutDuBanc({ id: 's91', facture_id: 'f9', code: '204', createur_role: 'WK', emis_le: '20260929120000', date_statut: '2026-09-29' }),
  statutDuBanc({
    id: 's92', facture_id: 'f9', code: '210', emis_le: '20261002083000', date_statut: '2026-10-02',
    motifs: 'REF_PRESTATION : prestation non conforme à la commande ; REF_QUANTITE : nombre de participants contesté',
    commentaire: 'La demi-journée prévue au bon de commande BC-2026-0412 portait sur huit participants, la facture en compte douze.',
  }),
]

// Ce qu'un relevé rend au banc (« Lire les statuts de la plateforme », et « Relire les statuts depuis le début » du cabinet
// infirmier) : un refus gardé, avec une donnée écartée, un statut qui n'annule rien, des déjà lus, un statut d'une autre
// entreprise, le rejet d'un statut par la plateforme de l'administration (601) avec ce qu'il porte, un échec passager, un
// statut en attente et deux messages qui ne sont pas des statuts de facture. Allé au bout, il avance la connexion comme la
// fonction l'écrit en base : la relecture qui suit dit le même instant que le bilan.
function releveDuBanc(corps: Ligne) {
  const connexion = corps.dossierId === 'd1' ? CONNEXION_PLATEFORME_D1 : CONNEXION_PLATEFORME_D7
  const d7 = corps.dossierId === 'd7'
  const depuis = corps.depuisLeDebut === true ? null : connexion.cycle_vie_depuis
  connexion.cycle_vie_depuis = '2026-10-09T06:00:00.000Z'
  connexion.cycle_vie_lu_le = '2026-10-09T07:00:00.000Z'
  return {
    hote: connexion.hote, version: connexion.version, depuis,
    issues: [
      ...(d7
        ? [
          { flux: 'lc-s92', issue: 'garde', facture_id: 'f9', code: '210', avertissements: ['L’horodatage du statut n’est pas une date AAAAMMJJHHMMSS lisible : il est écarté.'] },
          { flux: 'lc-s83', issue: 'garde', facture_id: 'f8', code: '211', avertissements: [] },
        ]
        : []),
      { flux: 'lc-s81', issue: 'deja_lu' },
      { flux: 'lc-s82', issue: 'deja_lu' },
      {
        flux: 'lc-autre', issue: 'ecarte', ecart: 'autre_vendeur', code: '210', detail: null,
        raison: 'Le statut désigne une facture d’une autre entreprise que le dossier : il n’est pas gardé.',
      },
      {
        flux: 'lc-601', issue: 'ecarte', ecart: 'autre_objet', code: '601',
        raison: 'Le message porte sur un autre statut (un statut rejeté), pas sur une facture : il n’est pas gardé.',
        detail: {
          reference: 'MSG-2026-0930-STATUT-ENCAISSEE-0004417', date_objet: '2026-09-30',
          motifs: 'REJ_SEMAN : montant encaissé supérieur au montant de la facture', commentaire: null,
        },
      },
      {
        flux: 'lc-echec', issue: 'echec', statut_http: 504,
        raison: 'La plateforme n’a pas répondu à temps (téléchargement d’un statut). Réessayez dans un instant.',
      },
    ],
    ecartes: { autre_flux: 2, illisible: 0, format: 0, statut_inconnu: 0, doublons: 0 },
    en_attente: 1, en_erreur: 0, reportes: 0, complete: true, motif: null,
    cycle_vie_depuis: '2026-10-09T06:00:00.000Z', cycle_vie_lu_le: '2026-10-09T07:00:00.000Z', erreur_reprise: null,
  }
}

// LA RÉVISION DES SOLDES de la kinésithérapeute (ligne 41, étape R3) : trois décisions sur son exercice 2025, validé —
// le solde de la banque accepté sur motif avant la validation, l'ordinateur justifié par sa facture de façon permanente,
// et une anomalie signalée APRÈS la validation sur le compte de l'exploitant, pour un solde qui n'est plus le sien : la
// révision la dit « à revoir ». Les soldes sont ceux de ses écritures, comptés comme la base les compte.
const REVISION_D9 = {
  decisions: [
    {
      id: 'rj-d9-1', dossier_id: 'd9', annee: 2025, compte: '512000', solde: 6046, etat: 'accepte',
      motif: 'Relevé de décembre 2025 remis par la cliente : solde concordant.', portee: 'exercice', preuve_application: null,
      remplace_id: null, reprise_de: null, auteur: 'u1', cree_le: '2026-02-20T10:00:00+00:00',
    },
    {
      id: 'rj-d9-2', dossier_id: 'd9', annee: 2025, compte: '218300', solde: 1500, etat: 'justifie',
      motif: null, portee: 'permanente', preuve_application: null, remplace_id: null, reprise_de: null, auteur: 'u2',
      cree_le: '2026-02-21T10:00:00+00:00',
    },
    {
      id: 'rj-d9-3', dossier_id: 'd9', annee: 2025, compte: '108000', solde: -1200, etat: 'anomalie',
      motif: 'Un prélèvement personnel de décembre manque au relevé transmis : à demander à la cliente.', portee: 'exercice',
      preuve_application: null, remplace_id: null, reprise_de: null, auteur: 'u1', cree_le: '2026-04-02T10:00:00+00:00',
    },
  ] as Ligne[],
  preuves: [
    {
      id: 'rp-d9-1', dossier_id: 'd9', justification_id: 'rj-d9-2', piece_id: 'k3', document_id: null, fichier_id: null,
      empreinte: null, precision: 'Facture d’achat du 1er octobre 2025, ligne unique',
    },
  ] as Ligne[],
}

// LES CYCLES DE LA RÉVISION de la kinésithérapeute (ligne 41, étape R4, phase C), sur son exercice 2025 : la trésorerie
// conclue « révisé » et approuvée par le chef — son programme presque entier fait, une note par travail —, le registre
// conclu puis renvoyé à reprendre avec son observation, l'exploitant conclu en anomalie, les recettes au journal sans
// conclusion, et la synthèse rédigée, qui reste « en cours » tant que les autres cycles ne sont pas réglés. Ce que 2024
// a laissé à suivre en trésorerie s'affiche en tête de 2025. Des textes FICTIFS, sans nom de tiers ni donnée de patient.
const TRAVAUX_TRESORERIE_D9 = [
  { code: 'tresorerie-releves', travail: 'Obtenir le relevé au 31 décembre de chaque compte bancaire du dossier.', fait: true, note: 'Relevé de décembre 2025 remis par la cliente.' },
  { code: 'tresorerie-rapprochement', travail: 'Rapprocher le solde de chaque compte de banque du relevé au 31 décembre, et expliquer l’écart.', fait: true, note: 'Aucun écart.' },
  { code: 'tresorerie-mouvements', travail: 'Examiner les mouvements ignorés et ceux qui ne sont pas rapprochés.', fait: true },
  { code: 'tresorerie-virements-internes', travail: 'Vérifier que le compte de virements internes est soldé au 31 décembre.', fait: true },
  { code: 'tresorerie-especes', travail: 'Demander s’il existe des encaissements ou des paiements en espèces.', fait: false, note: 'Question posée, réponse attendue.' },
]
const CYCLES_D9 = {
  conclusions: [
    {
      id: 'rc-d9-2024', dossier_id: 'd9', annee: 2024, cycle: 'tresorerie', etat: 'revise', travaux: [],
      conclusion: 'Le solde bancaire concorde avec le relevé de fin d’année.',
      a_suivre: 'Obtenir l’attestation de solde du compte d’épargne professionnel, ouvert en novembre 2024.',
      remplace_id: null, auteur: 'u1', cree_le: '2025-03-10T10:00:00+00:00',
    },
    {
      id: 'rc-d9-1', dossier_id: 'd9', annee: 2025, cycle: 'tresorerie', etat: 'revise', travaux: TRAVAUX_TRESORERIE_D9,
      conclusion: 'Le solde de la banque est accepté sur le relevé de décembre ; aucun mouvement non rapproché ne reste.',
      a_suivre: null, remplace_id: null, auteur: 'u2', cree_le: '2026-04-10T10:00:00+00:00',
    },
    {
      id: 'rc-d9-2', dossier_id: 'd9', annee: 2025, cycle: 'immobilisations', etat: 'revise', travaux: [],
      conclusion: 'Le registre concorde avec les comptes 2183 et 28183 ; la facture de l’ordinateur est au dossier.',
      a_suivre: null, remplace_id: null, auteur: 'u2', cree_le: '2026-04-11T10:00:00+00:00',
    },
    {
      id: 'rc-d9-3', dossier_id: 'd9', annee: 2025, cycle: 'capitaux', etat: 'anomalie', travaux: [],
      conclusion: 'Un prélèvement personnel de décembre manque au relevé transmis : le compte de l’exploitant ne se justifie pas encore.',
      a_suivre: 'Rapprocher les prélèvements de 2026 mois par mois.', remplace_id: null, auteur: 'u1', cree_le: '2026-04-12T10:00:00+00:00',
    },
    {
      id: 'rc-d9-4', dossier_id: 'd9', annee: 2025, cycle: 'ensemble', etat: 'revise', travaux: [],
      conclusion: 'Note de synthèse : les recettes concordent avec le relevé annuel de l’assurance maladie ; une anomalie reste '
        + 'ouverte sur le compte de l’exploitant ; les autres cycles sont révisés ou en cours de revue.',
      a_suivre: null, remplace_id: null, auteur: 'u1', cree_le: '2026-04-13T10:00:00+00:00',
    },
  ] as Ligne[],
  journal: [
    {
      id: 'rn-d9-1', dossier_id: 'd9', annee: 2025, cycle: 'recettes', nature: 'echange_direction',
      texte: 'La cliente confirme qu’aucune recette n’a été encaissée en espèces en 2025.', auteur: 'u1', cree_le: '2026-04-05T10:00:00+00:00',
    },
    {
      id: 'rn-d9-2', dossier_id: 'd9', annee: 2025, cycle: 'recettes', nature: 'consultation',
      texte: 'Consultation interne sur le rattachement des chèques reçus fin décembre et crédités en janvier.', auteur: 'u2',
      cree_le: '2026-04-06T10:00:00+00:00',
    },
    {
      id: 'rn-d9-3', dossier_id: 'd9', annee: 2025, cycle: 'tresorerie', nature: 'travail',
      texte: 'Relevé de décembre rapproché ligne à ligne.', auteur: 'u2', cree_le: '2026-04-09T10:00:00+00:00',
    },
  ] as Ligne[],
  revues: [
    {
      id: 'rv-d9-1', dossier_id: 'd9', annee: 2025, conclusion_id: 'rc-d9-1', avis: 'approuve', observation: null, revu_par: 'u1',
      revu_le: '2026-04-20T10:00:00+00:00',
    },
    {
      id: 'rv-d9-2', dossier_id: 'd9', annee: 2025, conclusion_id: 'rc-d9-2', avis: 'a_reprendre',
      observation: 'Joindre le tableau des amortissements de l’exercice et dire la durée retenue pour l’ordinateur.', revu_par: 'u1',
      revu_le: '2026-04-20T11:00:00+00:00',
    },
  ] as Ligne[],
}

// LA REVUE ANALYTIQUE DE LA KINÉSITHÉRAPEUTE (ligne 41, étape R5, phase C) : 2025 est validé, son précédent, 2024, ne l'est pas — il
// se compare à ses repères annuels (onglet Estimation). Un seuil de 500 € après un premier de 300 €, une explication sur le total
// des recettes qui commente les montants du jour, et une sur le résultat qui commente d'autres chiffres — « à revoir ».
const DECLARATION_D9 = VALIDATION_D9.valide.declaration as { totalRecettes: number; resultat: number }
const REVUE_D9 = {
  seuils: [
    {
      id: 'rs-d9-1', dossier_id: 'd9', annee: 2025, seuil: 300, motif: 'Premier jet, avant d’avoir vu le relevé annuel.',
      remplace_id: null, auteur: 'u2', cree_le: '2026-04-02T10:00:00+00:00',
    },
    {
      id: 'rs-d9-2', dossier_id: 'd9', annee: 2025, seuil: 500,
      motif: 'Un trentième du chiffre d’affaires de l’exercice précédent, arrondi : en dessous, une variation ne change pas la lecture des comptes par la cliente.',
      remplace_id: 'rs-d9-1', auteur: 'u1', cree_le: '2026-04-03T10:00:00+00:00',
    },
  ] as Ligne[],
  explications: [
    {
      id: 're-d9-1', dossier_id: 'd9', annee: 2025, objet_type: 'total_2035', objet: 'recettes', nature: null,
      montant: DECLARATION_D9.totalRecettes, montant_precedent: 14800, source_precedent: 'reference',
      explication: 'Deux mois de congé maternité en 2025 : la cliente a été remplacée, et les remboursements de l’assurance maladie suivent.',
      remplace_id: null, auteur: 'u1', cree_le: '2026-04-04T10:00:00+00:00',
    },
    {
      id: 're-d9-2', dossier_id: 'd9', annee: 2025, objet_type: 'total_2035', objet: 'resultat', nature: null,
      montant: DECLARATION_D9.resultat + 100, montant_precedent: 6100, source_precedent: 'reference',
      explication: 'La baisse suit celle des recettes ; les charges fixes n’ont pas bougé.',
      remplace_id: null, auteur: 'u2', cree_le: '2026-04-04T11:00:00+00:00',
    },
  ] as Ligne[],
  reperes: [
    { id: 'ra-d9-2024', dossier_id: 'd9', annee: 2024, chiffre_affaires: 14800, resultat_net: 6100, total_cotisations_sociales: 2100, source: 'saisie_manuelle', created_at: '2025-04-01T10:00:00Z' },
  ] as Ligne[],
  postes: [
    { id: 'rp-d9-1', dossier_id: 'd9', annee: 2024, poste: 'Loyers et charges locatives', montant: 8400, created_at: '2025-04-01T10:00:00Z' },
    { id: 'rp-d9-2', dossier_id: 'd9', annee: 2024, poste: "Primes d'assurance", montant: 360, created_at: '2025-04-01T10:00:00Z' },
  ] as Ligne[],
}

// « MA BANQUE » (espace client, étape P9) : seulement pour le client du banc qui porte « Banque » sur l'atelier (d7), pour
// ne rien changer à ce que mesurent les passes du cabinet. Trois mouvements à traiter de plus — un abonnement au libellé
// LONG, sans justificatif ; un repas, pour lequel le client a déjà envoyé une pièce ; le loyer, sur lequel le cabinet a posé
// une question —, le fil de cette question, et le contrôle de solde du relevé d'août, cohérent : le solde « au relevé ».
// « COMPARER LES ANNÉES » DANS « MON ANNÉE » (16/11/2026) : 2024 entière, 2025 sans mars (un trou dans sa courbe) et 2026
// de janvier à avril, chacune sous un relevé contrôlé cohérent dont les soldes s'enchaînent, et trois mouvements par mois aux
// montants FICTIFS tirés d'une formule fixe : de quoi voir trois courbes, un trou, et une différence qui passe sous zéro.
function historiqueDuReleveD7(): { lignes: Ligne[]; controles: Ligne[] } {
  const periodes: [string, string, number[]][] = [
    ['2024-01-01', '2024-12-31', [2024]], ['2025-01-01', '2025-02-28', [2025]], ['2025-04-01', '2025-12-31', [2025]],
    ['2026-01-01', '2026-04-30', [2026]],
  ]
  const lignes: Ligne[] = []
  const controles: Ligne[] = []
  let solde = 4200
  for (const [debut, fin] of periodes) {
    const initial = solde
    const premier = Number(debut.slice(5, 7))
    const dernier = Number(fin.slice(5, 7))
    const annee = Number(debut.slice(0, 4))
    for (let m = premier; m <= dernier; m += 1) {
      const mm = String(m).padStart(2, '0')
      const entree = 2600 + ((annee * 7 + m * 131) % 900) + (annee - 2024) * 350 + (m === 8 ? -1500 : 0)
      const loyer = -1080
      const divers = -(900 + ((m * 97 + (annee - 2024) * 450) % 1300))
      for (const [suffixe, jour, libelle, montant] of [
        ['e', '08', 'VIR SEPA RECU HONORAIRES FICTIFS', entree], ['l', '05', 'VIR SEPA EMIS LOYER BUREAU', loyer],
        ['d', '21', 'PRLV SEPA FOURNISSEUR FICTIF', divers],
      ] as const) {
        lignes.push(paiementTva(`h-${annee}-${mm}-${suffixe}`, `${annee}-${mm}-${jour}`, libelle, montant, null))
        solde = Math.round((solde + montant) * 100) / 100
      }
    }
    controles.push({
      id: `cb-h-${debut}`, dossier_id: 'd7', source_fichier: `releve-${debut.slice(0, 7)}.csv`, solde_initial: initial,
      solde_final: solde, somme_mouvements: Math.round((solde - initial) * 100) / 100, ecart: 0, coherent: true,
      periode_debut: debut, periode_fin: fin, created_at: MAINTENANT,
    })
  }
  return { lignes, controles }
}

const BANQUE_DU_CLIENT_D7 = CLIENT_DU_BANC && VENTES_DU_BANC === 'banque'
  ? {
    lignes: [
      { ...paiementTva('t20', '2026-09-26', 'PRLV SEPA ABONNEMENT LOGICIEL DE GESTION COMMERCIALE ET COMPTABLE', -59.9, null), statut: 'non_rapprochee' },
      { ...paiementTva('t21', '2026-09-22', 'CB RESTAURANT LE COMPTOIR DES HALLES', -42.5, null), statut: 'non_rapprochee' },
      { ...paiementTva('t22', '2026-09-05', 'VIR SEPA EMIS LOYER BUREAU SEPTEMBRE', -1080, null), statut: 'non_rapprochee' },
      ...historiqueDuReleveD7().lignes,
    ],
    propositions: [
      { id: 'jb1', dossier_id: 'd7', ligne_bancaire_id: 't21', piece_id: 'a3', auteur_id: 'u1', origine: 'client', created_at: '2026-09-23T08:00:00Z', retire_le: null, retire_par: null },
    ],
    precisions: [
      { id: 'qb1', dossier_id: 'd7', ligne_bancaire_id: 't22', auteur_id: 'u-cabinet', origine: 'cabinet', texte: 'Peux-tu nous envoyer la quittance de loyer de septembre ? Le bail ne couvre que jusqu’en août.', created_at: '2026-09-24T08:00:00Z' },
    ],
    // Trois relevés d'avant, contrôlés, à des soldes différents : la courbe du solde de l'accueil (16/11/2026), qui finit sur
    // celui d'août.
    controles: [
      ...historiqueDuReleveD7().controles,
      { id: 'cb-05', dossier_id: 'd7', source_fichier: 'releve-2026-05.csv', solde_initial: 8720.4, solde_final: 9870.2, somme_mouvements: 1149.8, ecart: 0, coherent: true, periode_debut: '2026-05-01', periode_fin: '2026-05-31', created_at: MAINTENANT },
      { id: 'cb-06', dossier_id: 'd7', source_fichier: 'releve-2026-06.csv', solde_initial: 9870.2, solde_final: 11215.8, somme_mouvements: 1345.6, ecart: 0, coherent: true, periode_debut: '2026-06-01', periode_fin: '2026-06-30', created_at: MAINTENANT },
      { id: 'cb-07', dossier_id: 'd7', source_fichier: 'releve-2026-07.csv', solde_initial: 11215.8, solde_final: 10000, somme_mouvements: -1215.8, ecart: 0, coherent: true, periode_debut: '2026-07-01', periode_fin: '2026-07-31', created_at: MAINTENANT },
      { id: 'cb1', dossier_id: 'd7', source_fichier: 'releve-2026.csv', solde_initial: 10000, solde_final: 12480.35, somme_mouvements: 2480.35, ecart: 0, coherent: true, periode_debut: '2026-08-01', periode_fin: '2026-08-31', created_at: MAINTENANT },
    ],
  }
  : { lignes: [], propositions: [], precisions: [], controles: [] }

// ── L'E-REPORTING DE L'ATELIER (ligne 28.5, étape e5c) ───────────────────────────────────────────────────────────────
//
// Le monde fictif des tests de l'écran (`src/test/ereportingEcran.ts`), posé sur l'atelier (d7, redevable, trimestriel) :
// un régime confirmé « chaque mois » depuis le 1er janvier 2026 (et un premier, retiré, qui reste dans l'historique) ; pour
// octobre 2027, un achat à un éditeur établi en Irlande, DÉCLARÉ le 2 novembre puis dont la fiche a une version plus récente
// (« À rectifier »), une vente à un particulier déclarée et à jour, son encaissement à déclarer ; une pièce en dollars
// ÉCARTÉE, et, pour novembre, une pièce en dollars que rien n'a jugée (un candidat). Les déclarations sont CALCULÉES par
// le module de l'écran sur le monde d'avant la nouvelle version de la fiche, comme la base les aurait gardées. Ces dates
// sont de 2027 : les visites qui ouvrent la fenêtre posent l'horloge au 5 novembre 2027 (`debordements.mjs`). Tous FICTIFS.
const DOSSIER_EREPORTING = ER.dossier({ id: 'd7', siret: '98765432400019' })
const REGIMES_EREPORTING: RegimeEreporting[] = [
  ER.regime({
    id: ER.R2, dossier_id: 'd7', depuis: '2025-09-01', note: 'Saisi avec la mauvaise date de départ.',
    cree_le: '2026-01-02T09:00:00Z', retire_le: '2026-01-03T10:00:00Z', retire_par: 'u1',
  }),
  ER.regime({ id: ER.R1, dossier_id: 'd7', depuis: '2026-01-01', cree_le: '2026-01-03T10:30:00Z' }),
]
const LIGNES_E1: LigneSaisie[] = [
  { designation: 'Séance de conseil en organisation — particulier', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 },
]
const FACTURE_E1: FactureEmise = {
  ...FACTURES_D7[0],
  id: ER.V1, numero: 'F2027-0001', date_emission: '2027-10-08', date_echeance: '2027-11-07',
  ...calculerTotaux(LIGNES_E1),
  tiers_nom: 'Particulier Fictif', tiers_adresse: '1 rue des Essais\n69001 Lyon', tiers_siret: null, tiers_siren: null,
  tiers_adresse_electronique: null, type_client: 'non_assujetti', nature_operation: 'services', date_prestation: '2027-10-08',
  created_at: '2027-10-08T09:00:00Z', validated_at: '2027-10-08T09:10:00Z',
}
const ENCAISSEMENT_E1: EncaissementFacture = encaissementDuBanc({
  id: ER.E1, facture_id: ER.V1, date_encaissement: '2027-10-15', montant: 120, cree_le: '2027-10-15T09:00:00Z',
})
const PART_E1: EncaissementFactureTaux = { encaissement_id: ER.E1, dossier_id: 'd7', taux: 20, montant: 120 }

// « RÈGLEMENTS » (espace client, étape A3) : la liste de tous les encaissements de l'atelier lit ceux d'au-dessus — le
// chèque retiré de F2026-0007, la contre-passation de F2026-0008, les déclarés, le paiement d'un particulier de 2027 — et
// celui-ci, un virement qui DÉSIGNE un mouvement du relevé : le cabinet le voit nommé, le client sans « Banque » lit la
// phrase de la fenêtre à sa place. Daté du 4 octobre, entre la contre-passation et le chèque à déclarer : les visites qui
// cliquent le premier ou le dernier « Déclaré sur la plateforme » de F2026-0008 visent toujours les mêmes lignes.
const ENCAISSEMENT_A3: EncaissementFacture = encaissementDuBanc({
  id: 'enc7', facture_id: 'f8', date_encaissement: '2026-10-04', montant: 300, ligne_bancaire_id: 't7', cree_le: '2026-10-04T09:00:00Z',
})
const PART_A3: EncaissementFactureTaux = { encaissement_id: 'enc7', dossier_id: 'd7', taux: 20, montant: 300 }

// ── UN DOSSIER QUI A BASCULÉ (d12 ; ligne 28.65, chantier EC-Q3, étape VF5a1) ───────────────────────────────────────────
//
// Une consultante assujettie dont les factures validées dans l'application sont la SOURCE de leur vente
// (`ventes_par_les_factures`) : le relevé reconnaît les mouvements que leurs encaissements classent ou réservent. ARCHIVÉ, pour
// n'être vu que des visites qui l'ouvrent par son adresse (`banque-basculee/*`) : la liste des dossiers — la barre latérale, le
// tableau de bord — n'offre que les dossiers en cours, et les autres visites ne changent pas. Trois factures sources de
// services à 20 % : F2026-0021, encaissée par un virement crédité 1,50 € de moins (des frais), que le cabinet a CLASSÉ par ses
// encaissements ; F2026-0022, encaissée par un virement que la cliente a désigné depuis son espace, RÉSERVÉ, pas encore
// classé ; F2026-0023, payée par chèque, enregistré sans mouvement. Puis deux mouvements ordinaires, à traiter. Tous FICTIFS.
const EMETTEUR_D12 = {
  emetteur_nom: 'Clara Fontaine Conseil', emetteur_siret: '44455566600019', emetteur_adresse: '8 place des Tisserands\n31000 Toulouse',
}
const LIGNES_D12: Record<string, LigneSaisie[]> = {
  fb1: [{ designation: 'Accompagnement à la réorganisation du service comptable — septembre 2026', quantite: 1, prix_unitaire_ht: 500, taux_tva: 20 }],
  fb2: [{ designation: 'Audit des processus de facturation — deux journées', quantite: 2, prix_unitaire_ht: 200, taux_tva: 20 }],
  fb3: [{ designation: 'Atelier de formation des bénévoles à la tenue de la caisse', quantite: 1, prix_unitaire_ht: 250, taux_tva: 20 }],
  // Étape VF5b : une quatrième facture source et son avoir validé (plus bas).
  fb4: [{ designation: 'Diagnostic de la chaîne de facturation et restitution', quantite: 2, prix_unitaire_ht: 150, taux_tva: 20 }],
  fbA: [{ designation: 'Geste commercial sur le diagnostic', quantite: -1, prix_unitaire_ht: 50, taux_tva: 20 }],
  // Étape VF5d : trois factures sources dont un encaissement déclaré a été défait (plus bas).
  fb5: [{ designation: 'Charte de facturation et modèles de documents', quantite: 1, prix_unitaire_ht: 200, taux_tva: 20 }],
  fb6: [{ designation: 'Acompte sur l’atelier de mars, annulé à la demande du client', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 }],
  fb7: [{ designation: 'Relecture des conditions générales de vente', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 }],
}
const factureD12 = (id: string, numero: string, emission: string, tiers: string): FactureEmise => ({
  ...FACTURES_D7[0], ...EMETTEUR_D12,
  id, dossier_id: 'd12', numero, date_emission: emission, date_echeance: '2026-10-31',
  ...calculerTotaux(LIGNES_D12[id]),
  tiers_nom: tiers, tiers_adresse: '12 avenue des Fictions\n31000 Toulouse', tiers_siret: null, tiers_siren: null,
  tiers_adresse_electronique: null, type_client: 'assujetti', nature_operation: 'services', date_prestation: emission,
  source_de_la_vente: true, created_by: 'u1', valide_par: 'u1',
  created_at: `${emission}T09:00:00Z`, validated_at: `${emission}T09:10:00Z`,
})
const FACTURES_D12: FactureEmise[] = [
  factureD12('fb1', 'F2026-0021', '2026-09-10', 'Cabinet Durand & Associés, experts en organisation'),
  factureD12('fb2', 'F2026-0022', '2026-09-14', 'SARL Horizon Logistique du Grand Sud-Ouest'),
  factureD12('fb3', 'F2026-0023', '2026-09-18', 'Association Les Tilleuls du Plateau'),
  // LA FENÊTRE DES ENCAISSEMENTS D'UNE FACTURE SOURCE (étape VF5b) : F2026-0024 (360 €) et son avoir validé A2026-0003 (60 €),
  // que la fenêtre dit nette de l'avoir ; un chèque de 120,50 € enregistré et DÉCLARÉ, revenu impayé, que la banque a débité
  // 120 € — la contre-passation qui cite ce débit le dépasserait de 0,50 € : la base l'admet, et la fenêtre dit que le débit
  // ne pourra pas se classer.
  factureD12('fb4', 'F2026-0024', '2026-09-22', 'Maison de santé pluriprofessionnelle des Coteaux et du Lauragais'),
  {
    ...factureD12('fbA', 'A2026-0003', '2026-09-25', 'Maison de santé pluriprofessionnelle des Coteaux et du Lauragais'),
    type: 'avoir', facture_origine_id: 'fb4',

  },
  // LA FICHE D'UN DÉBIT (étape VF5d) : deux chèques déclarés, revenus impayés ENSEMBLE — celui de F2026-0025
  // contre-passé en citant le débit, celui de F2026-0027 contre-passé sans mouvement, à rattacher —, et l'acompte de
  // F2026-0026, rendu à la librairie par un virement que sa contre-passation a CLASSÉ.
  factureD12('fb5', 'F2026-0025', '2026-09-24', 'Atelier Bleu, studio de design graphique et d’édition'),
  factureD12('fb6', 'F2026-0026', '2026-09-25', 'Librairie des Arcades'),
  factureD12('fb7', 'F2026-0027', '2026-09-26', 'Compagnie théâtrale du Grand Rond'),
]
const LIGNES_DES_FACTURES_D12: FactureLigne[] = Object.entries(LIGNES_D12).flatMap(([id, lignes]) => lignesDeFacture(id, lignes))
const ENCAISSEMENTS_D12: EncaissementFacture[] = [
  encaissementDuBanc({
    id: 'eb1', dossier_id: 'd12', facture_id: 'fb1', date_encaissement: '2026-09-21', montant: 600, ligne_bancaire_id: 'b1',
    cree_le: '2026-09-21T10:00:00Z',
  }),
  // Enregistré par la cliente (son accès, plus bas), le virement désigné : « proposé par le client ».
  encaissementDuBanc({
    id: 'eb2', dossier_id: 'd12', facture_id: 'fb2', date_encaissement: '2026-09-28', montant: 480, ligne_bancaire_id: 'b2',
    cree_par: 'u-clara', cree_le: '2026-09-28T18:20:00Z',
  }),
  encaissementDuBanc({
    id: 'eb3', dossier_id: 'd12', facture_id: 'fb3', date_encaissement: '2026-10-05', montant: 300, moyen: 'cheque',
    cree_le: '2026-10-05T09:00:00Z',
  }),
  encaissementDuBanc({
    id: 'eb4', dossier_id: 'd12', facture_id: 'fb4', date_encaissement: '2026-10-06', montant: 120.5, moyen: 'cheque',
    cree_le: '2026-10-06T09:00:00Z',
  }),
  // Étape VF5d : les deux chèques revenus ensemble, déclarés puis contre-passés — l'un citant le débit, l'autre sans
  // mouvement —, et l'acompte rendu par virement.
  encaissementDuBanc({
    id: 'eb5', dossier_id: 'd12', facture_id: 'fb5', date_encaissement: '2026-09-29', montant: 240, moyen: 'cheque',
    cree_le: '2026-09-29T09:00:00Z',
  }),
  encaissementDuBanc({
    id: 'cb5', dossier_id: 'd12', facture_id: 'fb5', date_encaissement: '2026-10-16', montant: -240, moyen: 'cheque', annule_id: 'eb5',
    ligne_bancaire_id: 'b7', motif: 'Chèque revenu impayé : provision insuffisante', cree_le: '2026-10-16T10:00:00Z',
  }),
  encaissementDuBanc({
    id: 'eb7', dossier_id: 'd12', facture_id: 'fb7', date_encaissement: '2026-10-01', montant: 120, moyen: 'cheque',
    cree_le: '2026-10-01T09:00:00Z',
  }),
  encaissementDuBanc({
    id: 'cb7', dossier_id: 'd12', facture_id: 'fb7', date_encaissement: '2026-10-16', montant: -120, moyen: 'cheque', annule_id: 'eb7',
    motif: 'Chèque revenu impayé, constaté sur l’avis de la banque', cree_le: '2026-10-16T10:05:00Z',
  }),
  encaissementDuBanc({
    id: 'eb6', dossier_id: 'd12', facture_id: 'fb6', date_encaissement: '2026-09-26', montant: 120, moyen: 'virement',
    cree_le: '2026-09-26T09:00:00Z',
  }),
  encaissementDuBanc({
    id: 'cb6', dossier_id: 'd12', facture_id: 'fb6', date_encaissement: '2026-10-12', montant: -120, moyen: 'virement', annule_id: 'eb6',
    ligne_bancaire_id: 'b8', motif: 'Acompte rendu : atelier annulé à la demande du client', cree_le: '2026-10-12T10:00:00Z',
  }),
]
// Le chèque de F2026-0024, déclaré sur la plateforme qui a accepté la facture (étape VF5b).
const DECLARATIONS_D12: TransmissionEncaissement[] = [
  declarationDuBanc({
    id: 'te-d12', dossier_id: 'd12', facture_id: 'fb4', encaissement_id: 'eb4', hote: 'flux.plateforme-beta.example',
    cree_le: '2026-10-07T09:00:00Z', maj_le: '2026-10-07T09:00:00Z',
  }),
  // Étape VF5d : les trois encaissements défaits, déclarés avant de l'être.
  ...([['eb5', 'fb5', '2026-09-30'], ['eb6', 'fb6', '2026-09-27'], ['eb7', 'fb7', '2026-10-02']] as const).map(([e, f, jour]) => declarationDuBanc({
    id: `te-d12-${e}`, dossier_id: 'd12', facture_id: f, encaissement_id: e, hote: 'flux.plateforme-beta.example',
    cree_le: `${jour}T09:00:00Z`, maj_le: `${jour}T09:00:00Z`,
  })),
]
const PARTS_D12: EncaissementFactureTaux[] = ENCAISSEMENTS_D12.map((e) => ({ encaissement_id: e.id, dossier_id: 'd12', taux: 20, montant: e.montant }))
const RELEVE_D12: Ligne[] = [
  mouvementDe('d12', 'b1', '2026-09-21', 'VIR SEPA CABINET DURAND ET ASSOCIES REGLEMENT FACTURE F2026-0021', 598.5, 'rapprochee', {
    encaissements_de_factures: true,
  }),
  mouvementDe('d12', 'b2', '2026-09-28', 'VIR SEPA SARL HORIZON LOGISTIQUE DU GRAND SUD OUEST F2026-0022', 480, 'non_rapprochee'),
  mouvementDe('d12', 'b3', '2026-09-30', 'FRAIS TENUE DE COMPTE', -8.5, 'non_rapprochee'),
  mouvementDe('d12', 'b4', '2026-09-15', 'PRLV SEPA TELEPHONIE PRO', -36, 'non_rapprochee'),
  // Le retour du chèque impayé de F2026-0024 (étape VF5b), libre : la contre-passation peut le citer.
  mouvementDe('d12', 'b5', '2026-10-14', 'RETOUR CHEQUE IMPAYE REMISE 0042', -120, 'non_rapprochee'),
  // La remise du chèque de F2026-0023 (étape VF5c), un crédit LIBRE : sa fiche offre de lui rattacher ce chèque, enregistré
  // sans mouvement, ou d'y enregistrer l'encaissement de F2026-0024, qui reste à encaisser.
  mouvementDe('d12', 'b6', '2026-10-08', 'REMISE DE CHEQUES 0057 ASSOCIATION LES TILLEULS', 300, 'non_rapprochee'),
  // LA FICHE D'UN DÉBIT (étape VF5d). Le retour des deux chèques impayés, RÉSERVÉ par la contre-passation de F2026-0025
  // qui le cite : 120,80 € restent à faire, que la contre-passation de F2026-0027 sans mouvement, ou celle du chèque de
  // F2026-0024, feraient aux frais près. Puis l'acompte rendu à la librairie, CLASSÉ par sa contre-passation.
  mouvementDe('d12', 'b7', '2026-10-16', 'RETOUR DE 2 CHEQUES IMPAYES REMISE 0049 FRAIS INCLUS', -360.8, 'non_rapprochee'),
  mouvementDe('d12', 'b8', '2026-10-12', 'VIR SEPA RESTITUTION ACOMPTE LIBRAIRIE DES ARCADES', -120, 'rapprochee', {
    encaissements_de_factures: true,
  }),
  // LES CANDIDATS DU RELEVÉ (étape VF5e) : un virement de la maison de santé, LIBRE, que rien ne cite — F2026-0024, qui reste
  // à encaisser de 179,50 € (300 € net de son avoir, moins le chèque de 120,50 €), se propose en tête de sa fiche, par son
  // montant (1 € de frais) et par son client, cité au libellé.
  mouvementDe('d12', 'b9', '2026-10-20', 'VIR SEPA MAISON DE SANTE DES COTEAUX REGLEMENT', 178.5, 'non_rapprochee'),
]

// LA VUE D'ENSEMBLE D'UN DOSSIER BASCULÉ ET LA PAIRE QUI NE SE DÉCLARE PAS (ligne 28.65, chantier EC-Q3, étape VF5f). Une
// huitième facture source, à une PARTICULIÈRE — aucune plateforme ne la reçoit, rien ne se déclare (VF5-Q1) — : son chèque,
// enregistré sans mouvement et JAMAIS déclaré, revenu impayé, contre-passé en citant le débit du retour (étape VF5d2), qui
// reste RÉSERVÉ, pas encore classé. La Vue d'ensemble de d12 dit alors trois mouvements réservés (b2, b7 et ce retour) et
// cinq encaissements sans mouvement (les chèques de F2026-0023, F2026-0024, F2026-0025 et de celle-ci, le virement de
// F2026-0026) ; la fenêtre des encaissements de F2026-0028 dit la paire. Ajoutés par `push` — VF5g ajoute au banc dans le
// même temps, et aucune ligne d'avant ne change. Tous FICTIFS.
LIGNES_D12.fb8 = [{ designation: 'Bilan de compétences personnel — trois séances', quantite: 3, prix_unitaire_ht: 25, taux_tva: 20 }]
FACTURES_D12.push({
  ...factureD12('fb8', 'F2026-0028', '2026-09-28', 'Mme Solène Exemple-Fictif, particulière'),
  type_client: 'non_assujetti',
})
LIGNES_DES_FACTURES_D12.push(...lignesDeFacture('fb8', LIGNES_D12.fb8))
const PAIRE_D12: EncaissementFacture[] = [
  encaissementDuBanc({
    id: 'eb8', dossier_id: 'd12', facture_id: 'fb8', date_encaissement: '2026-10-02', montant: 90, moyen: 'cheque',
    cree_le: '2026-10-02T09:00:00Z',
  }),
  encaissementDuBanc({
    id: 'cb8', dossier_id: 'd12', facture_id: 'fb8', date_encaissement: '2026-10-19', montant: -90, moyen: 'cheque', annule_id: 'eb8',
    ligne_bancaire_id: 'b10', motif: 'Chèque revenu impayé : signature non conforme', cree_le: '2026-10-19T10:00:00Z',
  }),
]
ENCAISSEMENTS_D12.push(...PAIRE_D12)
PARTS_D12.push(...PAIRE_D12.map((e) => ({ encaissement_id: e.id, dossier_id: 'd12', taux: 20, montant: e.montant })))
RELEVE_D12.push(mouvementDe('d12', 'b10', '2026-10-19', 'RETOUR CHEQUE IMPAYE REMISE 0061 SIGNATURE', -90, 'non_rapprochee'))

// CE QUE CETTE PIÈCE EST (ligne 28.65, chantier EC-Q3, étape VF6c), dans le dossier basculé d12 : trois pièces de vente à
// valider — l'original de F2026-0021 revenu de la plateforme, que le pont reconnaît par son identité (G1.42) et qui reste à
// désigner ; le PDF de F2026-0022, désigné exemplaire ; une formation facturée ailleurs, déclarée vente hors des factures de
// l'application — et le journal de leurs gestes, dont deux restés dans le dossier d'où la troisième vient (VF6B-Q1). Des
// montants qu'aucun mouvement de d12 ne porte : aucune n'est proposée au relevé. Toutes FICTIVES.
const pieceDeVenteD12 = (id: string, tiers: string, ttc: number, o: Ligne): Ligne => ({
  ...piece(id, '2026-10-02', tiers, ttc, Math.round((ttc / 6) * 100) / 100, 'c9', 'a_valider'),
  dossier_id: 'd12', type_piece: 'vente', storage_path: `d12/${id}.pdf`, facture_id: null, vente_hors_des_factures: false, ...o,
})
const PIECES_D12: Ligne[] = [
  pieceDeVenteD12('pb1', 'Cabinet Durand, original rendu par la plateforme', 1450, {
    nom_fichier: 'F2026-0021-original.pdf', identite_numero: 'F2026-0021', identite_siren_vendeur: '444555666',
    identite_date: '2026-09-10', identite_nature: 'facture',
  }),
  pieceDeVenteD12('pb2', 'SARL Horizon Logistique, PDF déposé', 960, { nom_fichier: 'F2026-0022.pdf', facture_id: 'fb2' }),
  pieceDeVenteD12('pb3', 'Formation inter-entreprises facturée ailleurs', 2400, {
    nom_fichier: 'formation-octobre.pdf', vente_hors_des_factures: true,
  }),
]
const JOURNAL_D12: Ligne[] = [
  { id: 'jd1', dossier_id: 'd12', piece_id: 'pb2', geste: 'designation', facture_id: 'fb2', auteur_id: 'u1', fait_le: '2026-10-03T08:15:00Z' },
  // La formation, déclarée par un autre membre de l'équipe. Jusqu'au 02/12/2026 deux gestes du cabinet infirmier (d1), `jd2` et
  // `jd3`, la précédaient, la pièce « déplacée » ensuite : une pièce ne change plus de dossier (SECU4-Q2), et ces deux lignes
  // faisaient de la sauvegarde de d1 une sauvegarde aux liens perdus, que SAUVQ1-R1 n'atteste plus. Elles sont retirées, pas
  // déplacées : portées par d12, elles donnaient trois gestes au journal de la pièce, que `pieces-basculees/declaree` n'attend pas.
  { id: 'jd4', dossier_id: 'd12', piece_id: 'pb3', geste: 'declaration', facture_id: null, auteur_id: 'u-collegue', fait_le: '2026-10-03T08:20:00Z' },
]

// LES LOTS DEVANT LA JUMELLE INVERSÉE (ligne 28.65, chantier EC-Q3, étape VF6d). Une pièce de vente à valider que rien ne
// marque — ni désignée exemplaire d'une facture, ni déclarée vente hors des factures de l'application —, et le virement qui la
// paie : la garde G3 refuserait de la valider. « Valider la sélection » (Justificatifs) l'écarte avant le clic et le dit,
// comme la carte « Valider et rapprocher » (Banque). Ajoutés par `push`, comme ci-dessus. Tous FICTIFS.
pieces.push({
  ...piece('pd12-1', '2026-10-21', 'Verrerie Tournon', 1234.56, 205.76, null, 'a_valider'),
  dossier_id: 'd12', storage_path: 'd12/pd12-1.pdf', nom_fichier: 'releve-de-prestation-verrerie-tournon.pdf', type_piece: 'vente',
  facture_id: null, vente_hors_des_factures: false,
})
RELEVE_D12.push(mouvementDe('d12', 'b11', '2026-10-22', 'VIR SEPA VERRERIE TOURNON', 1234.56, 'non_rapprochee'))

// LE PONT PAR RÉGIME (ligne 28.65, chantier EC-Q3, étape VF6e), dans le dossier basculé d12. Les trois pièces de VF6c portent
// déjà leurs marques — « À désigner : c’est la facture F2026-0021 », « Exemplaire de la facture F2026-0022 », « Vente hors des
// factures de l’application ». S'y ajoutent l'original de F2026-0024, VALIDÉ sans être désigné — la facture source compte sa
// vente, et lui aussi : « Comptée deux fois » —, et une prestation déclarée hors des factures, à valider, dont le TTC est
// celui de F2026-0025, source sans exemplaire : le symptôme de VF6-Q4. Des montants qu'aucun mouvement de d12 ne porte.
// Ajoutés par `push`, comme ci-dessus. Tous FICTIFS.
PIECES_D12.push(
  pieceDeVenteD12('pb4', 'Maison de santé des Coteaux, original validé', 360, {
    nom_fichier: 'F2026-0024-original.pdf', statut: 'validee', identite_numero: 'F2026-0024', identite_siren_vendeur: '444555666',
    identite_date: '2026-09-22', identite_nature: 'facture',
  }),
  pieceDeVenteD12('pb5', 'Atelier Bleu, mission déclarée hors des factures', 240, {
    nom_fichier: 'mission-atelier-bleu.pdf', date_piece: '2026-10-12', vente_hors_des_factures: true,
  }),
)

// « MA BANQUE » NOMME LA FACTURE D'AVANT D'UN VIREMENT MIXTE (ligne 28.65, chantier EC-Q3, étape VF8h), dans le dossier
// basculé d12. Un bureau d'études règle d'un seul virement F2026-0012, émise avant la bascule — elle n'est pas source de sa
// vente, et son PDF validé en est l'exemplaire unique —, et F2026-0029, source : le cabinet a CLASSÉ ce virement par ses
// encaissements (le virement mixte, étape VF5h). Le détail du client « Ventes » et « Banque » nomme les deux factures.
// Ajoutés par `push`, comme ci-dessus : ni réservé, ni encaissement sans mouvement de plus. Tous FICTIFS.
LIGNES_D12.fb0 = [{ designation: 'Étude préalable à la refonte des procédures — juillet 2026', quantite: 2, prix_unitaire_ht: 225, taux_tva: 20 }]
LIGNES_D12.fb9 = [{ designation: 'Suivi de la refonte des procédures — octobre 2026', quantite: 1, prix_unitaire_ht: 200, taux_tva: 20 }]
FACTURES_D12.push(
  { ...factureD12('fb0', 'F2026-0012', '2026-07-15', 'Bureau d’études Fictif du Canal'), source_de_la_vente: false },
  factureD12('fb9', 'F2026-0029', '2026-10-01', 'Bureau d’études Fictif du Canal'),
)
LIGNES_DES_FACTURES_D12.push(...lignesDeFacture('fb0', LIGNES_D12.fb0), ...lignesDeFacture('fb9', LIGNES_D12.fb9))
const VIREMENT_MIXTE_D12: EncaissementFacture[] = [
  encaissementDuBanc({
    id: 'eb0', dossier_id: 'd12', facture_id: 'fb0', date_encaissement: '2026-10-23', montant: 540, ligne_bancaire_id: 'b12',
    cree_le: '2026-10-23T09:00:00Z',
  }),
  encaissementDuBanc({
    id: 'eb9', dossier_id: 'd12', facture_id: 'fb9', date_encaissement: '2026-10-23', montant: 240, ligne_bancaire_id: 'b12',
    cree_le: '2026-10-23T09:05:00Z',
  }),
]
ENCAISSEMENTS_D12.push(...VIREMENT_MIXTE_D12)
PARTS_D12.push(...VIREMENT_MIXTE_D12.map((e) => ({ encaissement_id: e.id, dossier_id: 'd12', taux: 20, montant: e.montant })))
RELEVE_D12.push(mouvementDe('d12', 'b12', '2026-10-23', 'VIR SEPA BUREAU ETUDES DU CANAL F2026-0012 F2026-0029', 780, 'rapprochee', {
  encaissements_de_factures: true,
}))
PIECES_D12.push(pieceDeVenteD12('pb6', 'Bureau d’études du Canal, PDF de F2026-0012', 540, {
  nom_fichier: 'F2026-0012.pdf', date_piece: '2026-07-15', statut: 'validee', facture_id: 'fb0',
}))

const pieceEreporting = (o: Ligne): Ligne => ({
  ...piece('p-er', '2027-10-05', 'Editeur Logiciel', 120, 0, 'c8', 'a_valider'),
  dossier_id: 'd7', storage_path: 'd7/er.pdf', nom_fichier: 'er.pdf', ...o,
})
const PIECES_EREPORTING: Ligne[] = [
  pieceEreporting({ id: ER.P1, nom_fichier: 'facture-logiciel.pdf', storage_path: 'd7/facture-logiciel.pdf' }),
  // Écartée : un fournisseur en dollars qui s’est révélé établi en France.
  pieceEreporting({
    id: ER.P9, date_piece: '2027-10-20', tiers: 'Atelier Fictif Sàrl', devise: 'USD', montant_ttc: 90, montant_devise: 97,
    taux_change: 0.927835, conversion_source: 'bce', nom_fichier: 'atelier-fictif.pdf', storage_path: 'd7/atelier-fictif.pdf',
  }),
  // Candidate : en dollars, sans fiche ni écart, en novembre.
  pieceEreporting({
    id: ER.P2, date_piece: '2027-11-02', tiers: 'Nuage Studio Inc', devise: 'USD', montant_ttc: 200, montant_devise: 216,
    taux_change: 0.925926, conversion_source: 'bce', nom_fichier: 'nuage-studio.pdf', storage_path: 'd7/nuage-studio.pdf',
  }),
]
const FICHES_EREPORTING: PieceHorsDeFrance[] = [
  ER.fiche({ id: ER.F1, dossier_id: 'd7', piece_id: ER.P1 }),
  // La version plus récente (après la déclaration du 2 novembre) : le numéro corrigé.
  ER.fiche({ id: ER.F2, dossier_id: 'd7', piece_id: ER.P1, remplace_id: ER.F1, numero: 'INV-1-CORR', cree_le: '2027-11-03T09:00:00Z' }),
]
const TAUX_EREPORTING: PieceHorsDeFranceTaux[] = [
  ER.taux({ fiche_id: ER.F1, dossier_id: 'd7' }),
  ER.taux({ fiche_id: ER.F2, dossier_id: 'd7' }),
]
const ECART_EREPORTING: PieceEcarteeEreporting = ER.ecart({ id: ER.X1, dossier_id: 'd7', piece_id: ER.P9 })

// Le monde tel qu'il était le 2 novembre, avant la deuxième version de la fiche : c'est lui que les déclarations ont lu.
const MONDE_DU_2_NOVEMBRE = ER.sources({
  regimes: ER.lu([REGIMES_EREPORTING[1]]),
  pieces: ER.lu([ER.piece({ id: ER.P1, dossier_id: 'd7' })]),
  fiches: ER.lu([FICHES_EREPORTING[0]]),
  taux: ER.lu([TAUX_EREPORTING[0]]),
  factures: ER.lu([ER.facture({ id: ER.V1, dossier_id: 'd7' })]),
  lignes: ER.lu([ER.ligne({ facture_id: ER.V1 })]),
  encaissements: ER.lu([ER.encaissement({ id: ER.E1, dossier_id: 'd7', facture_id: ER.V1 })]),
  parts: ER.lu([ER.part({ encaissement_id: ER.E1, dossier_id: 'd7' })]),
})
const DECLARATION_DES_ACHATS = ER.declaree('achats', ER.OCTOBRE, MONDE_DU_2_NOVEMBRE, { id: ER.D1 }, DOSSIER_EREPORTING)
const DECLARATION_DES_VENTES = ER.declaree('ventes', ER.OCTOBRE, MONDE_DU_2_NOVEMBRE, { id: ER.D2, cree_le: '2027-11-02T09:05:00Z' }, DOSSIER_EREPORTING)

const EREPORTING_D7 = {
  regimes: REGIMES_EREPORTING.map((r) => ({ ...r })),
  ecarts: [{ ...ECART_EREPORTING }],
  declarations: [DECLARATION_DES_ACHATS.declaration, DECLARATION_DES_VENTES.declaration].map((d) => ({ ...d })),
  sources: [...DECLARATION_DES_ACHATS.sources, ...DECLARATION_DES_VENTES.sources].map((s) => ({ ...s })),
  fiches: FICHES_EREPORTING.map((f) => ({ ...f })),
  taux: TAUX_EREPORTING.map((t) => ({ ...t })),
}
// « MA BANQUE », CÔTÉ CABINET (espace client, étape P9b) : sur le cabinet infirmier (d1), et pour les passes du cabinet
// seulement, la pièce du garage que l'accès « Claire » a proposée pour le prélèvement du garage (l12) — un montant qui ne
// concorde pas, et la pièce encore à valider —, une proposition retirée avant elle, et le fil : la question du cabinet, la
// réponse du client, longue. Rien de la passe du client n'en change.
const ENVOIS_DU_CLIENT_D1 = CLIENT_DU_BANC
  ? { propositions: [], precisions: [] }
  : {
    propositions: [
      { id: 'jc1', dossier_id: 'd1', ligne_bancaire_id: 'l12', piece_id: 'p5', auteur_id: 'u-claire', origine: 'client', created_at: '2026-09-19T08:00:00Z', retire_le: null, retire_par: null },
      { id: 'jc0', dossier_id: 'd1', ligne_bancaire_id: 'l12', piece_id: 'p7', auteur_id: 'u-claire', origine: 'client', created_at: '2026-09-18T18:00:00Z', retire_le: '2026-09-18T18:30:00Z', retire_par: 'u-claire' },
    ],
    precisions: [
      { id: 'qc1', dossier_id: 'd1', ligne_bancaire_id: 'l12', auteur_id: 'u1', origine: 'cabinet', texte: 'Ce prélèvement du garage est-il l’entretien du véhicule de tournée ? Le montant ne correspond à aucune facture reçue.', created_at: '2026-09-18T09:00:00Z' },
      { id: 'qc2', dossier_id: 'd1', ligne_bancaire_id: 'l12', auteur_id: 'u-claire', origine: 'client', texte: 'Oui : la vidange et les plaquettes du scooter de tournée.\nLa facture du garage porte aussi le pneu changé en août, réglé à part par chèque — je vous envoie la facture complète.', created_at: '2026-09-19T07:55:00Z' },
    ],
  }

// LE DOSSIER PERMANENT de la kinésithérapeute (ligne 41, étape R7, phase C) : la lettre de mission en deux versions (la seconde,
// au titre LONG, prolonge la première), un bail qui cite une facture dont l'empreinte a disparu, une description sans date, un
// contrat d'emprunt retiré, et une entrée sans citation à la validité close. La description de l'organisation comptable manque :
// l'information « rien n'est en vigueur » s'affiche. Des textes FICTIFS, sans nom de tiers ni donnée de patient.
const DOSSIER_PERMANENT_D9: Ligne[] = [
  {
    id: 'dp-d9-1', dossier_id: 'd9', nature: 'lettre_mission', titre: 'Lettre de mission', texte: 'Mission de présentation des comptes annuels.',
    piece_id: null, document_id: null, fichier_id: null, empreinte: null, valable_du: '2025-01-01', valable_jusqu_au: '2025-12-31',
    remplace_id: null, auteur: 'u1', cree_le: '2025-01-10T09:00:00Z', retire_le: null, retire_par: null,
  },
  {
    id: 'dp-d9-2', dossier_id: 'd9', nature: 'lettre_mission',
    titre: 'Lettre de mission reconduite pour les exercices 2026 à 2028, avenant sur les honoraires et la périodicité des rendez-vous',
    texte: 'Mission de présentation des comptes annuels, reconduite tacitement.\nLes honoraires et le calendrier des échanges sont ceux de l’avenant joint.',
    piece_id: null, document_id: null, fichier_id: null, empreinte: null, valable_du: '2026-01-01', valable_jusqu_au: '2028-12-31',
    remplace_id: 'dp-d9-1', auteur: 'u2', cree_le: '2026-01-12T09:00:00Z', retire_le: null, retire_par: null,
  },
  {
    id: 'dp-d9-3', dossier_id: 'd9', nature: 'bail', titre: 'Bail des locaux du cabinet', texte: null,
    piece_id: 'k1', document_id: null, fichier_id: null, empreinte: 'a'.repeat(64), valable_du: '2024-07-01', valable_jusqu_au: '2033-06-30',
    remplace_id: null, auteur: 'u1', cree_le: '2026-02-03T09:00:00Z', retire_le: null, retire_par: null,
  },
  {
    id: 'dp-d9-4', dossier_id: 'd9', nature: 'description', titre: 'Activité libérale de rééducation',
    texte: 'Exercice individuel en cabinet, patientèle conventionnée, déplacements à domicile.',
    piece_id: null, document_id: null, fichier_id: null, empreinte: null, valable_du: null, valable_jusqu_au: null,
    remplace_id: null, auteur: 'u1', cree_le: '2026-02-04T09:00:00Z', retire_le: null, retire_par: null,
  },
  {
    id: 'dp-d9-5', dossier_id: 'd9', nature: 'contrat_emprunt', titre: 'Emprunt du matériel de rééducation', texte: 'Remboursé par anticipation.',
    piece_id: null, document_id: null, fichier_id: null, empreinte: null, valable_du: '2021-03-01', valable_jusqu_au: '2024-02-28',
    remplace_id: null, auteur: 'u1', cree_le: '2026-02-05T09:00:00Z', retire_le: '2026-03-02T09:00:00Z', retire_par: 'u1',
  },
  // R7C2 : un contrat dont la facture citée a CHANGÉ depuis la citation (l'empreinte du jour n'est plus celle qui fut relevée) —
  // le volet de sa « Nouvelle version » le dit avant le clic, et l'enregistrement le fait confirmer. Titre long : il éprouve aussi
  // les largeurs.
  {
    id: 'dp-d9-6', dossier_id: 'd9', nature: 'contrat', titre: 'Contrat d’assurance de responsabilité civile professionnelle, avenant de 2025',
    texte: 'Garantie reconduite chaque année.', piece_id: 'k2', document_id: null, fichier_id: null, empreinte: 'c'.repeat(64),
    valable_du: '2025-04-02', valable_jusqu_au: null, remplace_id: null, auteur: 'u1', cree_le: '2026-02-06T09:00:00Z', retire_le: null, retire_par: null,
  },
]

// L'ADRESSE DE RÉCEPTION des factures électroniques (espace client, étape A6b1), vue du cabinet (Justificatifs › « Adresse de
// réception ») et du client « Ventes » (« Mes ventes › Tes plateformes › Ton adresse de réception ») : l'atelier (d7, SIREN
// 987654324) en a trois versions — une déclaration sans vérification, une version vérifiée sur la plateforme au NOM LONG et à
// l'identifiant LONG (la cellule et la ligne se coupent où il faut), déclarée par le titulaire, et la courante, À VENIR,
// vérifiée sur le portail de l'annuaire, déclarée par lui aussi (« par le client » au cabinet) ; le cabinet infirmier (d1, SIREN
// 123456789) une seule, non vérifiée ; les autres dossiers n'en ont aucune (le dossier sans SIRET, d4, dit pourquoi on ne peut
// pas déclarer). Fictives, comme tout le banc ; les auteurs sont les comptes du banc (`u1`, `u-bernard`).
const ADRESSES_RECEPTION_DU_BANC: Ligne[] = [
  {
    id: 'adr-d7-1', dossier_id: 'd7', forme: 'siren', identifiant: '987654324', plateforme: 'Plateforme fictive Alpha', prise_effet: '2026-07-01',
    verification: 'declaration', verifiee_le: null, remplace_id: null, auteur: 'u1', cree_le: '2026-08-20T09:00:00Z',
  },
  {
    id: 'adr-d7-2', dossier_id: 'd7', forme: 'siren_siret_routage', remplace_id: 'adr-d7-1', auteur: 'u-bernard', cree_le: '2026-09-11T08:30:00Z',
    identifiant: '987654324_98765432400019_SERVICE-COMPTABILITE-FACTURES-FOURNISSEURS-2026',
    plateforme: 'Plateforme de dématérialisation partenaire des experts-comptables et des entreprises de conseil',
    prise_effet: '2026-09-15', verification: 'plateforme', verifiee_le: '2026-09-10',
  },
  {
    id: 'adr-d7-3', dossier_id: 'd7', forme: 'siren_siret', identifiant: '987654324_98765432400019', plateforme: 'Plateforme fictive Alpha',
    prise_effet: '2027-03-01', verification: 'portail_annuaire', verifiee_le: '2026-10-01', remplace_id: 'adr-d7-2', auteur: 'u-bernard',
    cree_le: '2026-10-02T14:10:00Z',
  },
  {
    id: 'adr-d1-1', dossier_id: 'd1', forme: 'siren', identifiant: '123456789', plateforme: 'Plateforme fictive Bêta', prise_effet: '2026-09-01',
    verification: 'declaration', verifiee_le: null, remplace_id: null, auteur: 'u1', cree_le: '2026-09-02T09:00:00Z',
  },
]

// LE CATALOGUE D'ARTICLES de l'atelier de conseil (d7, espace client, étape A2a), vu du cabinet (l'onglet Factures › Articles) et
// de son client « Ventes » (« Mes ventes › Articles ») : six articles FICTIFS — un prix à six décimales qu'un affichage à deux
// arrondirait, une désignation et une description LONGUES (la cellule se coupe, l'infobulle garde le texte), une référence
// absente, un taux réduit, un article créé par le client puis modifié par le cabinet, un article créé par le client et un
// RETIRÉ par lui (« par le client » au cabinet). Les auteurs sont les comptes du banc : `u1` (le compte du banc : le cabinet,
// ou le client de la passe client) et `u-bernard` (le titulaire de l'atelier, reconnu par `memberships`).
const articleDuBanc = (o: Ligne): Ligne => ({
  dossier_id: 'd7', description: null, retire_le: null, retire_par: null, modifie_par: null, modifie_le: null, ...o,
})
// Des gestes RÉCENTS du titulaire de l'atelier (la carte « Espace client : ce qui a bougé » de la Vue d'ensemble du cabinet, étape
// B9b) : quelques jours avant « maintenant », que la carte juge à Paris sur sa fenêtre de trente jours.
const ilYAJours = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()

const ARTICLES_D7: Ligne[] = [
  articleDuBanc({
    id: 'art1', reference: 'CONS-H', designation: 'Séance de conseil en gestion', unite: 'HUR', prix_unitaire_ht: 90, taux_tva: 20, nature: 'services',
    description: 'Une heure en visioconférence ou à l’atelier, compte rendu écrit inclus sous quarante-huit heures, quel que soit le sujet traité pendant la séance.',
    cree_par: 'u1', cree_le: '2026-09-01T09:00:00Z',
  }),
  articleDuBanc({
    id: 'art2', reference: 'AUDIT-FORFAIT', unite: 'LS', prix_unitaire_ht: 1250, taux_tva: 20, nature: 'services',
    designation: 'Audit de l’organisation commerciale — forfait, déplacement, entretiens avec l’équipe et rapport de synthèse remis en main propre',
    cree_par: 'u-bernard', cree_le: ilYAJours(2),
  }),
  articleDuBanc({
    id: 'art3', reference: 'JOINT-NT', designation: 'Joint torique de remplacement', unite: 'H87', prix_unitaire_ht: 0.123456, taux_tva: 20, nature: 'biens',
    cree_par: 'u-bernard', cree_le: ilYAJours(3),
  }),
  articleDuBanc({
    id: 'art4', reference: null, designation: 'Abonnement mensuel de suivi', unite: 'MON', prix_unitaire_ht: 149.9, taux_tva: 20, nature: 'services',
    cree_par: 'u-bernard', cree_le: '2026-09-05T09:00:00Z', modifie_par: 'u1', modifie_le: '2026-09-20T09:00:00Z',
  }),
  articleDuBanc({
    id: 'art5', reference: 'SUPPORT-A4', designation: 'Supports pédagogiques imprimés', unite: 'C62', prix_unitaire_ht: 12.5, taux_tva: 5.5, nature: 'biens',
    cree_par: 'u1', cree_le: '2026-09-06T09:00:00Z',
  }),
  articleDuBanc({
    id: 'art6', reference: 'TARIF-2025', designation: 'Ancien tarif horaire', unite: 'HUR', prix_unitaire_ht: 80, taux_tva: 20, nature: 'services',
    cree_par: 'u1', cree_le: '2026-01-10T09:00:00Z', retire_par: 'u-bernard', retire_le: '2026-09-10T09:00:00Z',
  }),
]

// LE FICHIER DES CLIENTS du client (espace client, étape A4b1), vu du cabinet (l'onglet Factures › Clients) et de son client « Ventes »
// (« Mes ventes › Clients »). Les identifiants sont ceux des jeux d'essai du dépôt (`src/test/contacts.ts`, `src/test/facturesCii.ts`),
// jamais un SIREN pris au hasard : 123456782 et son établissement 12345678200010, 100000207 et son établissement 10000020700017
// (la commune de `facturesCii.ts`, avec son code service), 987654324. Aucune donnée réelle.
//  - l'atelier de conseil (d7) : une entreprise (e-mail long), un organisme public (code service, observations longues), une
//    association avec son SIREN seul, un particulier au nom très long, un client établi hors de France, un client retiré par son
//    titulaire (« par le client » au cabinet), un autre retiré par le cabinet, et un EFFACÉ qui ne doit paraître nulle part ;
//  - le cabinet infirmier (d1, dossier de SOINS) : une entreprise, une association avec son SIREN (admissible), et deux contacts
//    rangés avant le passage aux soins — un particulier et un client établi hors de France —, plus un particulier retiré (« Reprendre »
//    refusé), pour éprouver le signalement d'A4-Q4 et la ligne d'information.
const contactDuBanc = (o: Ligne): Ligne => ({
  dossier_id: 'd7', genre: 'client', adresse_electronique: null, code_service: null, email: null, observations: null, siren: null, siret: null,
  delai_paiement_jours: 30, retire_le: null, retire_par: null, efface_le: null, efface_par: null, modifie_par: null, modifie_le: null, ...o,
})
const CONTACTS_DU_BANC: Ligne[] = [
  contactDuBanc({
    id: 'ct1', type_client: 'assujetti', nom: 'Société Alpha Conseil', adresse: 'Zone d’activité des Essais, 13999 Démoville',
    siren: '123456782', siret: '12345678200010', email: 'comptabilite.fournisseurs@alpha-conseil-exemple.fr',
    cree_par: 'u1', cree_le: '2026-09-02T09:00:00Z',
  }),
  contactDuBanc({
    id: 'ct2', type_client: 'organisme_public', nom: 'Commune de Démoville — service des achats et de la commande publique',
    adresse: 'Hôtel de ville, place de la Mairie, 13999 Démoville', siren: '100000207', siret: '10000020700017',
    adresse_electronique: '100000207', code_service: 'SERVICE-ACHATS', delai_paiement_jours: 45,
    observations: 'Numéro d’engagement juridique obligatoire sur chaque facture ; dépôt sur Chorus Pro uniquement, jamais par e-mail.',
    cree_par: 'u-bernard', cree_le: ilYAJours(5),
  }),
  contactDuBanc({
    id: 'ct3', type_client: 'non_assujetti', nom: 'Association fictive des amis de l’atelier', adresse: 'Rue des Essais, 13999 Démoville',
    siren: '987654324', delai_paiement_jours: null, cree_par: 'u-bernard', cree_le: ilYAJours(6), modifie_par: 'u-bernard', modifie_le: ilYAJours(1),
  }),
  contactDuBanc({
    id: 'ct4', type_client: 'non_assujetti', nom: 'Client particulier fictif au nom volontairement très long pour éprouver le passage à la ligne',
    adresse: 'Impasse fictive, 13999 Démoville', email: 'particulier.fictif@exemple.fr', delai_paiement_jours: 0,
    cree_par: 'u1', cree_le: '2026-09-05T09:00:00Z',
  }),
  contactDuBanc({
    id: 'ct5', type_client: 'etranger', nom: 'Fictive Workshop Limited', adresse: '1 Example Street, Fictiveland', delai_paiement_jours: 60,
    cree_par: 'u1', cree_le: '2026-09-06T09:00:00Z',
  }),
  contactDuBanc({
    id: 'ct6', type_client: 'assujetti', nom: 'Ancienne société cliente', adresse: 'Avenue du Passé, 13999 Démoville',
    cree_par: 'u1', cree_le: '2026-01-10T09:00:00Z', retire_par: 'u-bernard', retire_le: '2026-09-10T09:00:00Z',
  }),
  contactDuBanc({
    id: 'ct7', type_client: 'assujetti', nom: 'Autre ancienne société cliente', adresse: 'Boulevard des Archives, 13999 Démoville',
    cree_par: 'u-bernard', cree_le: '2026-01-11T09:00:00Z', retire_par: 'u1', retire_le: '2026-09-11T09:00:00Z',
  }),
  contactDuBanc({
    id: 'ct8', type_client: null, nom: 'Contact effacé le 12/10/2026', adresse: null, delai_paiement_jours: null,
    cree_par: 'u-bernard', cree_le: '2026-01-12T09:00:00Z', efface_par: 'u1', efface_le: '2026-10-12T09:00:00Z',
  }),
  // Le cabinet infirmier (d1), dossier de soins.
  contactDuBanc({
    id: 'cs1', dossier_id: 'd1', type_client: 'assujetti', nom: 'Mutuelle fictive santé', adresse: '2 rue de la Prévoyance, 13999 Démoville',
    siren: '987654324', siret: '98765432400019', email: 'gestion@mutuelle-fictive-exemple.fr', cree_par: 'u-claire', cree_le: '2026-02-01T09:00:00Z',
  }),
  contactDuBanc({
    id: 'cs2', dossier_id: 'd1', type_client: 'non_assujetti', nom: 'Association fictive des patients', adresse: 'Salle des fêtes, 13999 Démoville',
    siren: '123456782', delai_paiement_jours: null, cree_par: 'u1', cree_le: '2026-02-02T09:00:00Z',
  }),
  contactDuBanc({
    id: 'cs3', dossier_id: 'd1', type_client: 'non_assujetti', nom: 'Particulier fictif rangé avant les soins', adresse: 'Impasse fictive, 13999 Démoville',
    delai_paiement_jours: null, cree_par: 'u1', cree_le: '2026-02-03T09:00:00Z',
  }),
  contactDuBanc({
    id: 'cs4', dossier_id: 'd1', type_client: 'etranger', nom: 'Fictive Health Limited', adresse: '3 Example Street, Fictiveland',
    delai_paiement_jours: null, cree_par: 'u1', cree_le: '2026-02-04T09:00:00Z',
  }),
  contactDuBanc({
    id: 'cs5', dossier_id: 'd1', type_client: 'non_assujetti', nom: 'Ancien particulier fictif', adresse: 'Allée fictive, 13999 Démoville',
    delai_paiement_jours: null, cree_par: 'u1', cree_le: '2026-02-05T09:00:00Z', retire_par: 'u1', retire_le: '2026-08-01T09:00:00Z',
  }),
]

// LES PARAMÈTRES DE FACTURATION de l'atelier (espace client, étape A5b1), vus du cabinet (l'onglet Factures › Paramètres) et de
// son client « Ventes » (« Mes ventes › Paramètres ») : une première version du cabinet, son RIB confirmé d'un même geste ; puis
// une version de son titulaire (u-bernard) qui change le RIB — seulement PROPOSÉ, le premier restant en vigueur —, avec des
// mentions et un titulaire longs, pour éprouver le passage à la ligne. IBAN FICTIFS (le code banque 99999, à clé juste, ceux des
// essais du dépôt) ; aucune donnée réelle.
// LE LOGO DES FACTURES de l'atelier (espace client, étape A5c2a) : la version courante désigne un petit PNG FICTIF de 160 × 48 pixels,
// construit ici de ses octets (une chaîne en base64, aucun fichier ajouté) et d'empreinte JUSTE — son SHA-256, calculé hors du banc sur
// ces mêmes octets : l'écran le recalcule avant de montrer l'image. Le chemin a la forme d'un logo (`<identifiant>/logos/<empreinte>.png`,
// l'identifiant au format de la base : ceux du banc, « d7 », ne l'ont pas). Le seau `ventes` du banc le rend ; un dépôt y range le fichier.
// Ce chemin ne commence donc pas par le dossier de sa version, ce que la base interdit (`parametres_facturation_logo_chemin_forme`) :
// toute version nouvelle tirée de la courante, logo repris, se dirait refusée (« le logo d'un autre dossier »). La passe du client, dont
// une visite remplit le formulaire « Modifier les paramètres » jusqu'à ce qu'il dise ce que deviendra le RIB, voit donc la même courante
// SANS logo ; celle du cabinet montre le logo et sa confirmation de retrait, et ne fait partir aucune version qui le reprendrait.
const EMPREINTE_DU_LOGO_DU_BANC = '14cafec1fc00ea04927c25274520f59c039061cf7c7595040682a5b10a4480d9'
const CHEMIN_DU_LOGO_DU_BANC = `a5c00000-0000-4000-8000-0000000000d7/logos/${EMPREINTE_DU_LOGO_DU_BANC}.png`
const OCTETS_DU_LOGO_DU_BANC = 'iVBORw0KGgoAAAANSUhEUgAAAKAAAAAwCAIAAAAZy+Y5AAAAlUlEQVR42u3cMQ3AIBRFURzVERbQhwdGlBDYcdBuhMJJrgLO9n5CeFLUwQVPAFiABViAtQS4j7ZhqADrz8C5Fn0GGDBgwIABAwYMGDBgwDoF2GRhyRJgwIABAwYMGDBgwIDdg2XJAgwYMGDAgAEDBgwYsNyDBRgwYMCAAQMGDBgwYMByDzZ0AL4DWH7ZEWABFmAB1msTjfYX2XeSUEUAAAAASUVORK5CYII='

const PARAMETRES_DU_BANC: Ligne[] = [
  {
    id: 'pf1', dossier_id: 'd7', delai_paiement_jours: 30, moyen_prefere: 'virement', escompte: 'Pas d’escompte pour paiement anticipé.',
    penalites: 'Pénalités de retard : taux d’intérêt appliqué par la Banque centrale européenne à son opération de refinancement la plus récente, majoré de 10 points de pourcentage (C. com., art. L441-10, II).',
    mentions_complementaires: null, pied_de_page: null, iban: 'FR9399999000010000000000100', bic: 'ESSAFR10', titulaire_compte: 'Atelier de conseil fictif',
    rib_etat: 'confirme', rib_confirme_par: 'u1', rib_confirme_le: '2026-09-01T08:00:00Z', remplace_id: null, auteur: 'u1', cree_le: '2026-09-01T08:00:00Z',
    logo_chemin: null, logo_sha256: null,
  },
  {
    id: 'pf2', dossier_id: 'd7', delai_paiement_jours: 45, moyen_prefere: 'virement', escompte: 'Pas d’escompte pour paiement anticipé.',
    penalites: 'Pénalités de retard : taux d’intérêt appliqué par la Banque centrale européenne à son opération de refinancement la plus récente, majoré de 10 points de pourcentage (C. com., art. L441-10, II).',
    mentions_complementaires: 'Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : quarante euros. Toute réclamation se fait par écrit dans les huit jours.',
    pied_de_page: 'Atelier de conseil fictif — société fictive au capital fictif — 13999 Démoville',
    iban: 'FR1299999000010000000000200', bic: null, titulaire_compte: 'Atelier de conseil fictif, compte professionnel principal de l’atelier',
    rib_etat: 'propose', rib_confirme_par: null, rib_confirme_le: null, remplace_id: 'pf1', auteur: 'u-bernard', cree_le: '2026-10-12T14:30:00Z',
    logo_chemin: CLIENT_DU_BANC ? null : CHEMIN_DU_LOGO_DU_BANC, logo_sha256: CLIENT_DU_BANC ? null : EMPREINTE_DU_LOGO_DU_BANC,
  },
]

// Le seau `ventes` du banc (étape A5c2a) : le logo ci-dessus, et ce qu'un dépôt y range. Comme le service : un nom déjà pris bute
// (une `StorageApiError` du SDK, que l'application reconnaît à ce qu'elle porte), un objet absent se dit « Object not found ».
function octetsDeBase64(texte: string): Uint8Array<ArrayBuffer> {
  const binaire = atob(texte)
  const octets = new Uint8Array(binaire.length)
  for (let i = 0; i < binaire.length; i++) octets[i] = binaire.charCodeAt(i)
  return octets
}
const SEAU_VENTES = new Map<string, Blob>([[CHEMIN_DU_LOGO_DU_BANC, new Blob([octetsDeBase64(OCTETS_DU_LOGO_DU_BANC)], { type: 'image/png' })]])
const erreurDuStockage = (status: number, statusCode: string, message: string) => ({ __isStorageError: true, status, statusCode, message })

// UNE FACTURE QUI A FIGÉ SES MENTIONS (étape A7b) : F2026-0015 du cabinet infirmier, entrepreneur individuel, à un EHPAD — ce
// qu'`enregistrer_facture` a écrit à sa validation : la dénomination avec « EI », le numéro de TVA calculé ce jour-là (aucun : le
// dossier est exonéré sans la case), les conditions et le RIB confirmé de la version en vigueur, le logo par son empreinte,
// l'unité et la référence de chaque ligne. Son aperçu n'imprime que ces colonnes ; l'impression se mesure sur un vrai PDF.
const FACTURE_FIGEE_D1: FactureEmise = {
  id: 'f15', dossier_id: 'd1', numero: 'F2026-0015', statut: 'validee', type: 'facture', facture_origine_id: null,
  date_emission: '2026-09-28', date_echeance: '2026-10-28',
  tiers_nom: 'EHPAD Les Tilleuls SAS', tiers_adresse: '4 allée des Tilleuls\n13090 Aix-en-Provence', tiers_siret: '77712345600017',
  montant_ht: 467, montant_tva: 0, montant_ttc: 467,
  mentions_legales: mentionTva('exonere', 'cgi_261_4_1'), notes: null, source_de_la_vente: false, acompte: false, date_versement_acompte: null,
  ...EMETTEUR_D1,
  superpdp_invoice_id: null, superpdp_dernier_statut: null, tiers_email: null,
  created_by: 'u1', valide_par: 'u1', created_at: '2026-09-28T08:30:00Z', validated_at: '2026-09-28T08:55:00Z',
  type_client: 'assujetti', tiers_siren: '777123456', tiers_adresse_electronique: null, code_service: null, numero_engagement: 'BC-2026-118',
  nature_operation: 'services', date_prestation: null, periode_debut: '2026-09-01', periode_fin: '2026-09-27',
  livraison_adresse: null, livraison_code_postal: null, livraison_ville: null, livraison_pays: null, option_debits: false,
  mentions_figees: true, statut_tva: 'exonere', article_exoneration: 'cgi_261_4_1', numero_tva_attribue: false, numero_tva_imprime: null,
  denomination_imprimee: 'Claire Moreau EI', forme_juridique: '1000', capital: null, rcs_ville: null,
  mentions_identite: 'Inscrite à l’Ordre national des infirmiers, conseil départemental des Bouches-du-Rhône (fictif)',
  parametres_id: 'pf-d1', moyen_prefere: 'virement', escompte: 'Pas d’escompte pour paiement anticipé.',
  penalites: 'Pénalités de retard : taux d’intérêt appliqué par la Banque centrale européenne à son opération de refinancement la plus récente, majoré de 10 points de pourcentage (C. com., art. L441-10, II).',
  mentions_complementaires: 'Toute réclamation se fait par écrit dans les huit jours.',
  pied_de_page: 'Claire Moreau EI — 12 rue des Mimosas, 13100 Aix-en-Provence — données fictives',
  logo_chemin: CHEMIN_DU_LOGO_DU_BANC, logo_sha256: EMPREINTE_DU_LOGO_DU_BANC,
  iban_imprime: 'FR7699999000010000000000600', bic_imprime: 'ESSAFR10', titulaire_imprime: 'Claire Moreau EI', rib_parametres_id: 'pf-d1',
  mandataire_nom: 'JD Consult', contact_id: null,
}
const LIGNES_FIGEES_D1: FactureLigne[] = [
  { id: 'f15-l1', facture_id: 'f15', ordre: 1, designation: 'Soins infirmiers auprès des résidents — forfait de septembre 2026', quantite: 1, prix_unitaire_ht: 392, taux_tva: 0, unite: 'LS', reference: 'FORF-RES', nature: 'services', article_id: null, reprise_facture_id: null },
  { id: 'f15-l2', facture_id: 'f15', ordre: 2, designation: 'Séances de pansements complexes', quantite: 3, prix_unitaire_ht: 25, taux_tva: 0, unite: 'C62', reference: 'PANS-02', nature: 'services', article_id: null, reprise_facture_id: null },
]

// `enregistrer_parametres_facturation` et `confirmer_rib` (étape A5b1), comme leurs fonctions en base pour ce que le banc montre :
// la version nouvelle remplace la courante, son RIB gardé tel quel garde son état, posé ou changé par le cabinet il est confirmé,
// par le client proposé ; la confirmation passe la courante à « confirmé ». Les refus, l'essai en base les juge.
// LES ÉCRITURES LIBRES DE L'EXPERT-COMPTABLE (EL2, en production depuis le 23/11/2026 ; la section de l'onglet Écritures) : la table
// `ecritures_libres`, vide au départ, et ses deux fonctions, comme la base les joue pour ce que l'écran peut éprouver — la pièce
// citée d'un autre dossier refusée, la version lue comparée, le numéro suivant de l'année (gardé par un remplacement dans la même
// année), l'écriture et son extourne posées au brouillon sous `ecriture_libre_id`, puis retirées avec elle. Les autres refus de la
// base (date, comptes, équilibre, règle de la trésorerie) sont dits par l'écran avant le clic : le banc ne les rejoue pas.
let ecrituresLibresDuBanc = 0
// Un levier du banc, lu à chaque appel (localStorage) : une visite de debordements.mjs le pose et le retire sans recharger le document.
const levierDuBanc = (cle: string): string | null => (typeof localStorage === 'undefined' ? null : localStorage.getItem(cle))

// LA CONTRE-PASSATION D'UNE ÉCRITURE LIBRE FIGÉE (EL7, en production depuis le 25/11/2026) : sous le levier `banc-ecritures-figees`,
// deux écritures libres FICTIVES de l'exercice 2025 validé de la kinésithérapeute (d9), donc figées — la part privée du téléphone,
// sous son poste de la 2035, qui se contre-passe, et une charge à payer du 31 décembre extournée, que son état retient, qui cite la
// facture du loyer de janvier 2026 (k4, d'un exercice OUVERT ; les trois pièces de 2025 sont déjà citées par la révision ou le dossier
// permanent, dont la phrase passe devant) : la fiche de cette pièce dit que sa citation ne se retire plus (ELQ8Q1-Q1 (A)).
// Levier retiré, elles partent avec ce qui les contre-passe (et ses lignes au brouillon) : les visites de la Révision de d9 et de sa
// Balance se mesurent sans elles, comme hier.
const ECRITURES_FIGEES_DU_BANC: Ligne[] = [
  {
    id: 'el-figee-1', dossier_id: 'd9', exercice: 2025, numero: 1, date: '2025-06-30', libelle: 'Part privée du téléphone 2025',
    motif: 'Usage privé de la ligne estimé à 30 % des factures du premier semestre', avec_extourne: false, piece_citee_id: null,
    lignes: [
      { compte: '108000', sens: 'debit', centimes: 12000, poste_2035: null, compte_lib: null },
      { compte: '626000', sens: 'credit', centimes: 12000, poste_2035: 'Fournitures de bureau, frais de documentation, de correspondance et de téléphone', compte_lib: null },
    ],
    version: 1, cree_par: 'u1', cree_le: '2025-07-01T08:30:00Z', modifie_par: null, modifie_le: null, contre_passe_id: null,
  },
  {
    id: 'el-figee-2', dossier_id: 'd9', exercice: 2025, numero: 2, date: '2025-12-31', libelle: 'Loyer de décembre 2025 facturé en janvier',
    motif: 'Charge à payer : le loyer de décembre 2025, facturé le 5 janvier 2026, rattaché à son exercice', avec_extourne: true, piece_citee_id: 'k4',
    lignes: [
      { compte: '613200', sens: 'debit', centimes: 70000, poste_2035: null, compte_lib: null },
      { compte: '408100', sens: 'credit', centimes: 70000, poste_2035: null, compte_lib: null },
    ],
    version: 1, cree_par: 'u1', cree_le: '2026-01-15T10:00:00Z', modifie_par: null, modifie_le: null, contre_passe_id: null,
  },
]
function ecrituresFigeesDuBanc(): void {
  const libres = TABLES.ecritures_libres ?? []
  const semees = ECRITURES_FIGEES_DU_BANC.map((e) => e.id)
  if (levierDuBanc('banc-ecritures-figees') === '1') {
    if (!libres.some((e) => semees.includes(String(e.id)))) TABLES.ecritures_libres = [...libres, ...ECRITURES_FIGEES_DU_BANC.map((e) => ({ ...e }))]
    return
  }
  const parties = libres.filter((e) => semees.includes(String(e.id)) || semees.includes(String(e.contre_passe_id))).map((e) => e.id)
  if (parties.length === 0) return
  TABLES.ecritures_libres = libres.filter((e) => !parties.includes(e.id))
  TABLES.ecritures_brouillon = (TABLES.ecritures_brouillon ?? []).filter((b) => !parties.includes(b.ecriture_libre_id))
}

function rpcDesEcrituresLibres(nom: string, args?: Ligne): { data: unknown; error: null | { message: string } } | null {
  ecrituresFigeesDuBanc()
  const libres = () => TABLES.ecritures_libres ?? []
  const changee = { data: null, error: { message: 'Cette écriture libre a changé depuis sa lecture : relire les écritures avant de l’écrire.' } }
  // `contre_passer_ecriture_libre` (EL7), pour ce que l'écran peut éprouver : la version lue comparée, une seule contre-passation par
  // écriture, l'écriture neuve au numéro suivant de son année, qui cite l'origine et porte ses lignes au sens inverse (sans poste,
  // hors de la 2035), ses lignes au brouillon. Les autres refus (date, libellé, motif, état), l'écran les dit avant le clic.
  if (nom === 'contre_passer_ecriture_libre' && args) {
    const origine = libres().find((x) => x.id === args.p_id)
    if (origine === undefined || origine.version !== args.p_version_lue) return changee
    if (libres().some((x) => x.contre_passe_id === origine.id)) {
      return { data: null, error: { message: 'Cette écriture libre a déjà sa contre-passation : une écriture ne se contre-passe qu’une fois.' } }
    }
    const c = (args.p_contre_passation ?? {}) as Ligne
    const date = String(c.date)
    const exercice = Number(date.slice(0, 4))
    const dossierId = String(origine.dossier_id)
    const numero = Math.max(0, ...libres().filter((x) => x.dossier_id === dossierId && x.exercice === exercice).map((x) => Number(x.numero))) + 1
    const id = `el-banc-${++ecrituresLibresDuBanc}`
    const maintenant = new Date().toISOString()
    const lignes = (origine.lignes as Ligne[]).map((l) => ({
      ...l, sens: l.sens === 'debit' ? 'credit' : 'debit', poste_2035: c.hors_de_la_2035 === true ? null : l.poste_2035,
    }))
    TABLES.ecritures_libres = [...libres(), {
      id, dossier_id: dossierId, exercice, numero, date, libelle: c.libelle, motif: c.motif, lignes, avec_extourne: false,
      piece_citee_id: null, version: 1, cree_par: session.user.id, cree_le: maintenant, modifie_par: null, modifie_le: null,
      contre_passe_id: origine.id,
    }]
    const proposees = (args.p_ecritures ?? []) as { date: string; libelle: string; lignes: { compte: string; sens: string; centimes: number }[] }[]
    TABLES.ecritures_brouillon = [
      ...(TABLES.ecritures_brouillon ?? []),
      ...proposees.flatMap((p, i) => p.lignes.map((l, j) => ({
        id: `${id}-${i}-${j}`, dossier_id: dossierId, piece_id: null, ligne_bancaire_id: null, ecriture_libre_id: id, date: p.date,
        compte: l.compte, libelle: p.libelle, sens: l.sens, montant: l.centimes / 100, statut: 'proposee', created_at: maintenant,
      }))),
    ]
    return { data: id, error: null }
  }
  if (nom === 'enregistrer_ecriture_libre' && args) {
    const dossierId = String(args.p_dossier_id)
    const e = (args.p_ecriture ?? {}) as Ligne
    const piece = e.piece_citee_id ?? null
    if (piece !== null && !(TABLES.pieces ?? []).some((p) => p.id === piece && p.dossier_id === dossierId)) {
      return { data: null, error: { message: 'La pièce citée n’est pas une pièce de ce dossier.' } }
    }
    const ancienne = e.id == null ? undefined : libres().find((x) => x.id === e.id && x.dossier_id === dossierId)
    if (e.id != null && (ancienne === undefined || ancienne.version !== args.p_version_lue)) return changee
    const date = String(e.date)
    const exercice = Number(date.slice(0, 4))
    const numero = ancienne !== undefined && ancienne.exercice === exercice ? Number(ancienne.numero)
      : Math.max(0, ...libres().filter((x) => x.dossier_id === dossierId && x.exercice === exercice).map((x) => Number(x.numero))) + 1
    const id = ancienne === undefined ? `el-banc-${++ecrituresLibresDuBanc}` : String(ancienne.id)
    const maintenant = new Date().toISOString()
    const ecrite: Ligne = {
      id, dossier_id: dossierId, exercice, numero, date, libelle: e.libelle, motif: e.motif, lignes: e.lignes,
      avec_extourne: e.avec_extourne, piece_citee_id: piece, version: ancienne === undefined ? 1 : Number(ancienne.version) + 1,
      cree_par: ancienne?.cree_par ?? session.user.id, cree_le: ancienne?.cree_le ?? maintenant,
      modifie_par: ancienne === undefined ? null : session.user.id, modifie_le: ancienne === undefined ? null : maintenant,
      // La colonne d'EL7, en base depuis le 25/11/2026 : nulle sur une écriture qui ne contre-passe rien.
      contre_passe_id: ancienne?.contre_passe_id ?? null,
    }
    TABLES.ecritures_libres = [...libres().filter((x) => x.id !== id), ecrite]
    const proposees = (args.p_ecritures ?? []) as { date: string; libelle: string; lignes: { compte: string; sens: string; centimes: number }[] }[]
    TABLES.ecritures_brouillon = [
      ...(TABLES.ecritures_brouillon ?? []).filter((b) => b.ecriture_libre_id !== id),
      ...proposees.flatMap((p, i) => p.lignes.map((l, j) => ({
        id: `${id}-${i}-${j}`, dossier_id: dossierId, piece_id: null, ligne_bancaire_id: null, ecriture_libre_id: id, date: p.date,
        compte: l.compte, libelle: p.libelle, sens: l.sens, montant: l.centimes / 100, statut: 'proposee', created_at: maintenant,
      }))),
    ]
    return { data: id, error: null }
  }
  if (nom === 'retirer_ecriture_libre' && args) {
    const ecriture = libres().find((x) => x.id === args.p_id)
    if (ecriture === undefined || ecriture.version !== args.p_version_lue) return changee
    const avant = (TABLES.ecritures_brouillon ?? []).length
    TABLES.ecritures_brouillon = (TABLES.ecritures_brouillon ?? []).filter((b) => b.ecriture_libre_id !== ecriture.id)
    TABLES.ecritures_libres = libres().filter((x) => x.id !== ecriture.id)
    return { data: avant - TABLES.ecritures_brouillon.length, error: null }
  }
  return null
}

// LES RÉGLAGES DE L'EXPORT VERS UN LOGICIEL (EXP-Q4 (A), en production depuis le 25/11/2026) : la table `reglages_d_export`, vide au
// départ, et `enregistrer_reglages_d_export`, comme la base la joue pour ce que l'écran éprouve — la version lue comparée, la ligne
// posée ou remplacée, la version rendue. Les refus de forme, l'écran les dit avant le clic. Le levier `banc-reglages-export` (lu à
// chaque appel) joue la lecture qui échoue (« refusee ») et la lecture lente (« lente », trois secondes : l'état « Lecture… »).
function rpcDesReglagesDExport(nom: string, args?: Ligne): { data: unknown; error: null | { message: string } } | null {
  // LA NOTE D'UN EXPORT PARTI (`noter_export_vers_un_logiciel`, le journal des exports), sous le levier `banc-ecritures` seul
  // (18/12/2026, l'étape 7.1 de demonstration.mjs) : la ligne posée telle que l'écran la relit, l'auteur et l'instant ceux du banc.
  if (nom === 'noter_export_vers_un_logiciel' && args && ecrituresTenues()) {
    const note: Ligne = {
      id: idDuBanc(), dossier_id: args.p_dossier_id, logiciel: args.p_logiciel, annee: args.p_annee, du: args.p_du, au: args.p_au,
      sans_a_nouveaux: args.p_sans_a_nouveaux, nb_ecritures: args.p_nb_ecritures, nb_lignes: args.p_nb_lignes,
      empreinte_du_fichier: args.p_empreinte_du_fichier, empreinte_des_lignes: args.p_empreinte_des_lignes,
      exporte_par: session.user.id, exporte_le: new Date().toISOString(),
    }
    TABLES.exports_vers_un_logiciel = [...(TABLES.exports_vers_un_logiciel ?? []), note]
    return { data: [{ id: note.id, exporte_le: note.exporte_le }], error: null }
  }
  if (nom !== 'enregistrer_reglages_d_export' || !args) return null
  const lignes = TABLES.reglages_d_export ?? []
  const gardee = lignes.find((l) => l.dossier_id === args.p_dossier_id && l.logiciel === args.p_logiciel)
  if ((gardee?.version ?? null) !== (args.p_version_lue ?? null)) {
    return { data: null, error: { message: 'Les réglages d’export de ce dossier ont changé depuis leur lecture : relis-les avant de les enregistrer.' } }
  }
  const r = (args.p_reglages ?? {}) as { longueur_des_comptes: number | null; forme_des_tiers: string | null; journaux: Record<string, string | null> }
  const version = Number(gardee?.version ?? 0) + 1
  const ecrite: Ligne = {
    id: gardee?.id ?? `re-banc-${lignes.length + 1}`, dossier_id: args.p_dossier_id, logiciel: args.p_logiciel,
    longueur_des_comptes: r.longueur_des_comptes, forme_des_tiers: r.forme_des_tiers,
    journal_ac: r.journaux.AC ?? null, journal_ve: r.journaux.VE ?? null, journal_bq: r.journaux.BQ ?? null,
    journal_od: r.journaux.OD ?? null, journal_an: r.journaux.AN ?? null,
    version, regle_par: session.user.id, regle_le: new Date().toISOString(),
  }
  TABLES.reglages_d_export = [...lignes.filter((l) => l !== gardee), ecrite]
  return { data: version, error: null }
}

// LES DEUX PURGES DE MINIMISATION ET L'ATTESTATION D'UNE SAUVEGARDE (29 et 30/11/2026, migrations 269 à 272). Les comptes que la
// base rendrait (trois lots d'empreintes, douze conversations), la purge qui les retire le temps de la page, et l'attestation d'un
// téléchargement, qui rend l'instant posé par la base. Le levier `banc-purges` joue ce que l'écran dit autrement : `zero` (rien à
// purger), `illisible` (la lecture refusée), `refus` (la purge refusée) ; `banc-attestation` = `refus` joue l'attestation refusée.
const PURGES_FAITES = new Set<string>()
function rpcDesPurges(nom: string, args?: Ligne): { data: unknown; error: null | { message: string } } | null {
  const levier = levierDuBanc('banc-purges')
  if (nom === 'empreintes_des_lots_purgeables' || nom === 'conversations_de_l_assistant_purgeables') {
    if (levier === 'illisible') return { data: null, error: { message: 'permission denied for function ' + nom } }
    const cle = nom.startsWith('empreintes') ? 'empreintes' : 'conversations'
    return { data: levier === 'zero' || PURGES_FAITES.has(cle) ? 0 : cle === 'empreintes' ? 3 : 12, error: null }
  }
  if (nom === 'purger_empreintes_des_lots' || nom === 'purger_conversations_de_l_assistant') {
    if (levier === 'refus') return { data: null, error: { message: 'Accès refusé à ce dossier.' } }
    const cle = nom.startsWith('purger_empreintes') ? 'empreintes' : 'conversations'
    PURGES_FAITES.add(cle)
    return { data: cle === 'empreintes' ? 3 : [{ conversations: 12, messages: 87 }], error: null }
  }
  if (nom === 'attester_sauvegarde_telechargee') {
    if (levierDuBanc('banc-attestation') === 'refus') return { data: null, error: { message: 'Accès refusé à ce dossier.' } }
    return { data: [{ faite_le: '2026-11-30T10:15:00+01:00' }], error: null }
  }
  void args
  return null
}

// « À FACTURER » (LM7, LM7R-Q2) sous le levier `banc-honoraires` : le cabinet désigne le cabinet infirmier (d1) comme son dossier, et
// la lettre de la kinésithérapeute (d9), en effet depuis le 1er janvier 2026, résiliée au 30 juin, a un forfait mensuel facturé en
// juin puis en juillet — les jours d'après la fin de la lettre, dits en attention — et une tâche à facturer. Sans levier, rien.
const HONORAIRES_DU_BANC: Record<string, Ligne[]> = {
  lettres_de_mission: [{
    id: 'lm1', dossier_id: 'd1', remplace_id: null, dossier_client_id: 'd9', date_effet: '2026-01-01', fin_initiale: null,
    reconduction_tacite: true, proposee_le: '2025-12-10T09:00:00Z', acceptee_le: '2025-12-15T09:00:00Z', refusee_le: null, retiree_le: null,
    fin_au: '2026-06-30', cree_le: '2025-12-10T09:00:00Z', premier_exercice: 2026,
    honoraires: [
      { forme: 'forfait', libelle: 'Tenue de la comptabilité et révision mensuelle des comptes', montant_ht: 150, periodicite: 'mois' },
      { forme: 'tache', libelle: 'Déclaration de résultat 2035 et annexes', montant_ht: 420, livrable: 'declaration_2035' },
    ],
  }],
  honoraires_factures: [
    { id: 'hf1', dossier_id: 'd1', facture_id: 'fh1', lettre_id: 'lm1', ligne: 1, periode_debut: '2026-06-01', periode_fin: '2026-06-30', facturation: 1, cree_le: '2026-07-02T09:00:00Z' },
    { id: 'hf2', dossier_id: 'd1', facture_id: 'fh2', lettre_id: 'lm1', ligne: 1, periode_debut: '2026-07-01', periode_fin: '2026-07-31', facturation: 1, cree_le: '2026-08-03T09:00:00Z' },
  ],
}
function honorairesDuBanc(table: string): Ligne[] | null {
  if (levierDuBanc('banc-honoraires') !== '1') return null
  if (table === 'cabinets') return (TABLES.cabinets ?? []).map((c) => ({ ...c, dossier_du_cabinet: 'd1' }))
  if (table === 'factures_emises') {
    const modele = (TABLES.factures_emises ?? []).find((f) => f.id === 'f13')
    if (!modele) return null
    const facture = (id: string, numero: string, jour: string) => ({ ...modele, id, numero, statut: 'validee', date_emission: jour, tiers_nom: 'Hélène Marchand', superpdp_invoice_id: null, superpdp_dernier_statut: null })
    return [...(TABLES.factures_emises ?? []), facture('fh1', 'M2026-0007', '2026-07-02'), facture('fh2', 'M2026-0009', '2026-08-03')]
  }
  return HONORAIRES_DU_BANC[table] ?? null
}

function rpcDesParametres(nom: string, args?: Ligne): { data: unknown; error: null } | null {
  const versions = () => TABLES.parametres_facturation ?? []
  if (nom === 'enregistrer_parametres_facturation' && args) {
    const p = (args.p_parametres ?? {}) as Ligne
    const courante = versions().find((v) => v.dossier_id === args.p_dossier_id && !versions().some((s) => s.remplace_id === v.id))
    const garde = courante !== undefined && p.iban === courante.iban && p.bic === courante.bic && p.titulaire_compte === courante.titulaire_compte
    const etat = p.iban == null ? null : garde ? courante.rib_etat : CLIENT_DU_BANC ? 'propose' : 'confirme'
    const confirme = etat === 'confirme' && !garde
    const ecrite: Ligne = {
      id: `pf${versions().length + 1}`, dossier_id: args.p_dossier_id, ...p, logo_chemin: p.logo_chemin ?? null, logo_sha256: p.logo_sha256 ?? null,
      rib_etat: etat,
      rib_confirme_par: garde ? courante.rib_confirme_par : confirme ? session.user.id : null,
      rib_confirme_le: garde ? courante.rib_confirme_le : confirme ? new Date().toISOString() : null,
      remplace_id: args.p_remplace_id ?? null, auteur: session.user.id, cree_le: new Date().toISOString(),
    }
    TABLES.parametres_facturation = [...versions(), ecrite]
    return { data: ecrite, error: null }
  }
  if (nom === 'confirmer_rib' && args) {
    const v = versions().find((x) => x.id === args.p_version_id)
    if (!v) return null
    const ecrite = { ...v, rib_etat: 'confirme', rib_confirme_par: session.user.id, rib_confirme_le: new Date().toISOString() }
    TABLES.parametres_facturation = versions().map((x) => (x.id === v.id ? ecrite : x))
    return { data: ecrite, error: null }
  }
  // `enregistrer_parametres_des_cotisations` (TNS-Q1, la carte du volet social, Clôture), sous le levier `banc-ecritures` (parcours.mjs,
  // 01/12/2026) : son EFFET seul, d'après son texte exporté — le début d'activité du dossier (`debuts_d_activite`, une ligne par
  // dossier) et les cases de l'exercice (`parametres_des_cotisations`, une par exercice), chacun écrit s'il change ; rend le nombre de
  // lignes écrites. Jamais ses refus (la version lue changée, l'exonération sans le cumul) : le banc n'est pas la base.
  if (nom === 'enregistrer_parametres_des_cotisations' && args && ecrituresTenues()) {
    const saisis = (args.p_saisis ?? {}) as Ligne
    const maintenant = new Date().toISOString()
    let n = 0
    const debuts = TABLES.debuts_d_activite ?? []
    const debut = debuts.find((d) => d.dossier_id === args.p_dossier_id)
    if ((debut?.date_debut ?? null) !== (saisis.debut_activite ?? null)) {
      TABLES.debuts_d_activite = debut
        ? debuts.map((d) => (d === debut ? { ...d, date_debut: saisis.debut_activite ?? null, updated_at: maintenant } : d))
        : [...debuts, { id: idDuBanc(), dossier_id: args.p_dossier_id, date_debut: saisis.debut_activite ?? null, created_at: maintenant, updated_at: maintenant }]
      n += 1
    }
    const cases = Object.fromEntries(['acre', 'taux_dentiste', 'cumul_emploi_retraite', 'dispense_complementaire', 'exoneration_zone_prioritaire']
      .filter((k) => k in saisis).map((k) => [k, saisis[k] ?? null]))
    const exercices = TABLES.parametres_des_cotisations ?? []
    const exercice = exercices.find((p) => p.dossier_id === args.p_dossier_id && p.annee === args.p_annee)
    if (Object.entries(cases).some(([k, v]) => (exercice?.[k] ?? null) !== v)) {
      TABLES.parametres_des_cotisations = exercice
        ? exercices.map((p) => (p === exercice ? { ...p, ...cases, updated_at: maintenant } : p))
        : [...exercices, { id: idDuBanc(), dossier_id: args.p_dossier_id, annee: args.p_annee, acre: null, taux_dentiste: null, cumul_emploi_retraite: null,
          dispense_complementaire: null, exoneration_zone_prioritaire: null, ...cases, created_at: maintenant, updated_at: maintenant }]
      n += 1
    }
    return { data: n, error: null }
  }
  return null
}

const POSTES_SITUATION_N = [
  { poste: 'Honoraires', montant: 4_820_000 },
  { poste: 'Gains divers — indemnités journalières et remboursements de frais de formation', montant: 135_050 },
  { poste: 'Loyers et charges locatives', montant: -980_000 },
  { poste: 'Honoraires rétrocédés — collaborateurs et remplaçants', montant: -612_340 },
  { poste: 'Frais de véhicule (barème kilométrique)', montant: -439_380 },
]
const POSTES_SITUATION_N1 = [
  { poste: 'Honoraires', montant: 4_310_000 },
  { poste: 'Loyers et charges locatives', montant: -940_000 },
  { poste: 'Frais de véhicule (barème kilométrique)', montant: -401_200 },
]
function chiffresDeLaSituation(debut: string, fin: string, postes: { poste: string; montant: number }[], tva: unknown) {
  const recettes = postes.filter((p) => p.montant > 0).reduce((t, p) => t + p.montant, 0)
  const depenses = postes.filter((p) => p.montant < 0).reduce((t, p) => t - p.montant, 0)
  return { periode: { debut, fin }, postes, recettes, depenses, resultat: recettes - depenses, tva }
}
function situationPubliee(id: string, arretee: string, statut: 'provisoire' | 'validee', publieeLe: string, avecN1: boolean, dossier = 'd7') {
  const annee = Number(arretee.slice(0, 4))
  return {
    id, dossier_id: dossier, annee, geste: 'publication', arretee_au: arretee, statut, remplace_id: null,
    auteur: 'u-cabinet', publiee_le: publieeLe,
    contenu: {
      version: 1, statut,
      ...chiffresDeLaSituation(`${annee}-01-01`, arretee, POSTES_SITUATION_N, dossier === 'd7' ? { assujetti: true, nette: 612_800 } : { assujetti: false }),
      n_moins_1: avecN1
        ? chiffresDeLaSituation(`${annee - 1}-01-01`, `${annee - 1}${arretee.slice(4)}`, POSTES_SITUATION_N1, dossier === 'd7' ? { assujetti: true, nette: -45_000 } : { assujetti: false })
        : null,
    },
  }
}
const SITUATIONS_PUBLIEES_D7 = [
  situationPubliee('sp-1', '2026-06-30', 'provisoire', '2026-07-08T09:10:00+02:00', false),
  situationPubliee('sp-2', '2026-09-30', 'provisoire', '2026-10-06T14:20:00+02:00', true),
  // Le cabinet infirmier (d1, exonéré) : le seul dossier dont la situation se PUBLIE (un assujetti est refusé tant que la TVA de la
  // période ne se calcule pas), avec une situation déjà publiée que « Retirer » vise.
  situationPubliee('sp-3', '2026-06-30', 'provisoire', '2026-07-08T09:10:00+02:00', true, 'd1'),
]
const SAISIES_2035_D1 = [
  { id: 'sa-1', dossier_id: 'd1', annee: 2026, code: 'CC', centimes: 184_560, note_annexe: 'Quote-part personnelle du loyer du cabinet (30 % de 4 800 €), du chauffage et du téléphone, et avantage en nature de l’usage personnel du véhicule : le détail est dans la note jointe à la liasse, avec les justificatifs du calcul.' },
  { id: 'sa-2', dossier_id: 'd1', annee: 2026, code: 'CL', centimes: 1_250_000, note_annexe: null },
  { id: 'sa-3', dossier_id: 'd1', annee: 2026, code: 'CS', centimes: 600_000, note_annexe: null },
  { id: 'sa-4', dossier_id: 'd1', annee: 2025, code: 'CC', centimes: 171_200, note_annexe: null },
]

// UNE PRÉVISION PUBLIÉE AU CLIENT (C8-Q2, `previsions_publiees`) : établie le 17/11/2026 sur un départ au 25/09/2026, donc un raccord
// de 66 jours — celui qui dépasse un mois. Composée des fonctions de l'application, pour que `contenuLu` la relise à l'identique.
function previsionPubliee(id: string, dossier: string, solde: number): Ligne {
  const encaissements = 150_000
  const decaissements = 120_000
  const periode = periodeDuRaccord('2026-09-25', '2026-11-01')
  if (periode === null) throw new Error('raccord attendu')
  const entrees = partDuRythme(encaissements, periode.du, periode.au)
  const sorties = partDuRythme(decaissements, periode.du, periode.au)
  const apresRaccord = solde + entrees - sorties
  const mois = ['2026-12', '2027-01', '2027-02'].map((m, i) => ({
    mois: m, solde_debut: apresRaccord + i * (encaissements - decaissements), encaissements, decaissements,
    solde_fin: apresRaccord + (i + 1) * (encaissements - decaissements),
  }))
  return {
    id, dossier_id: dossier, geste: 'publication', remplace_id: null, publiee_le: '2026-11-17T09:00:00Z',
    contenu: {
      version: 1, etablie_le: '2026-11-17', depart: { au: '2026-09-25', solde },
      rythme: { debut: '2025-11', fin: '2026-10', mois: 12, mois_observes: 12, encaissements, decaissements },
      raccord: { du: periode.du, au: periode.au, solde_debut: solde, encaissements: entrees, decaissements: sorties, solde_fin: apresRaccord },
      mois, avec_especes: false,
    },
  }
}

// DEUX COMPTES BANCAIRES (MCB1 à MCB7), joués par le levier `banc-comptes` (localStorage, lu à chaque appel) : sans lui, `comptes_bancaires`
// est vide et chaque visite d'avant reste celle d'un seul compte, à l'octet près. Avec lui, le cabinet infirmier (d1) et l'atelier (d7)
// portent un compte principal et un compte d'épargne, les mouvements et les relevés se partageant entre eux (un sur deux).
const COMPTES_DU_BANC: Ligne[] = ['d1', 'd7'].flatMap((dossier) => [
  { id: `cb-${dossier}-1`, dossier_id: dossier, libelle: 'Compte courant professionnel', principal: true, compte: null, compte_propre_depuis: null, ouvert_le: '2025-01-01', clos_le: null, fin_d_identifiant: '4412', created_by: 'u1', created_at: MAINTENANT },
  { id: `cb-${dossier}-2`, dossier_id: dossier, libelle: 'Compte épargne professionnelle (livret de trésorerie)', principal: false, compte: '512100', compte_propre_depuis: '2026-01-01', ouvert_le: '2026-01-01', clos_le: null, fin_d_identifiant: '9087', created_by: 'u1', created_at: MAINTENANT },
])
// UN COMPTE OUVERT EN COURS DE MOIS (25/12/2026), joué par `banc-comptes=ouverture` : l'atelier (d7) garde son compte principal, qui
// porte tout le relevé d'avant, et ouvre le 12/03/2026 un compte d'épargne dont le premier relevé contrôlé commence ce jour-là. « Mon
// année » et « Comparer les années » de ce compte disent mars « depuis le 12/03/2026 », un point creux, sans réclamer les jours où il
// n'existait pas (`joursAttendusDuMois`). Les autres valeurs du levier ne changent pas.
const COMPTES_A_L_OUVERTURE: Ligne[] = [
  { ...COMPTES_DU_BANC[2] },
  { ...COMPTES_DU_BANC[3], ouvert_le: '2026-03-12', compte_propre_depuis: '2026-03-12' },
]
function releveDuCompteOuvert(): { lignes: Ligne[]; controles: Ligne[] } {
  const lignes: Ligne[] = []
  const controles: Ligne[] = []
  let solde = 0
  const mouvements: [string, string, number][] = [['2026-03-12', 'VIR SEPA RECU VERSEMENT INITIAL EPARGNE', 5000], ['2026-03-27', 'VIR SEPA RECU VERSEMENT EPARGNE', 400]]
  for (let m = 4; m <= 11; m += 1) {
    const mm = String(m).padStart(2, '0')
    mouvements.push([`2026-${mm}-10`, 'VIR SEPA RECU VERSEMENT EPARGNE', 300 + m * 25])
    if (m % 3 === 0) mouvements.push([`2026-${mm}-22`, 'VIR SEPA EMIS VERS COMPTE COURANT', -650])
  }
  mouvements.forEach(([date, libelle, montant], i) => {
    lignes.push({ ...paiementTva(`ouv-${i + 1}`, date, libelle, montant, null), statut: 'non_rapprochee', compte_bancaire_id: 'cb-d7-2', source_fichier: 'releve-epargne-2026.csv' })
    solde = Math.round((solde + montant) * 100) / 100
  })
  controles.push({
    id: 'cb-ouv-2026', dossier_id: 'd7', compte_bancaire_id: 'cb-d7-2', source_fichier: 'releve-epargne-2026.csv', solde_initial: 0, solde_final: solde,
    somme_mouvements: solde, ecart: 0, coherent: true, periode_debut: '2026-03-12', periode_fin: '2026-11-30', created_at: MAINTENANT,
    // Seul relevé du compte, sans voisin : sa convention gardée (le matin du 12/03/2026, le solde nul de l'ouverture), sinon il ne couvre rien.
    convention_du_solde: 'matin',
  })
  return { lignes, controles }
}
const COMPTE_PRINCIPAL_DU_BANC: Ligne = {
  libelle: 'Compte courant professionnel', principal: true, compte: null, compte_propre_depuis: null, ouvert_le: null, clos_le: null,
  fin_d_identifiant: null, created_by: 'u1', created_at: MAINTENANT,
}
// CE QUE LE LEVIER `banc-ecritures` SÈME, UNE FOIS, à la première lecture (seconde passe du 28/11/2026) : sans lui, rien de ceci, et
// les visites de debordements.mjs mesurent les écrans d'hier.
// - Les comptes bancaires que le banc fabrique à la lecture (un principal par dossier, ou ceux de `banc-comptes`), semés dans leur
//   table puis lus d'elle : un compte ajouté, modifié ou retiré se relit (la carte « Comptes bancaires » de l'onglet Informations).
// - `dossiers.mentions_identite` (A7a), que la validation d'une facture lit avec l'identité légale : le banc ne la servait pas, et le
//   formulaire n'offrait jamais « Valider la facture » (« la colonne mentions_identite du dossier n'a pas été rendue »). Nulle, sauf
//   pour d6, qui ne porte à dessein aucune colonne de l'identité. L'atelier (d7) reçoit aussi son identité légale et son adresse,
//   sans lesquelles un accès « Ventes » ne valide pas (A7Q-Q1).
// - `lignes_bancaires.mode_reglement` (EXP58-Q1), que la fiche d'un mouvement lit pour offrir son mode : nul.
let semeSousLeLevier = false
function semerSousLeLevier(): void {
  if (semeSousLeLevier) return
  semeSousLeLevier = true
  const levier = levierDuBanc('banc-comptes')
  TABLES.comptes_bancaires = [...(levier === '1' ? COMPTES_DU_BANC.map((c) => ({ ...c }))
    : (TABLES.dossiers ?? []).filter((d) => d.id !== dossierDeCharge).map((d) => ({ ...COMPTE_PRINCIPAL_DU_BANC, id: `cb-${String(d.id)}-1`, dossier_id: d.id }))),
  ...comptesDeCharge.map((c) => ({ ...c }))]
  TABLES.dossiers = (TABLES.dossiers ?? []).map((d) => (d.id === 'd6' ? d : {
    mentions_identite: null, ...d,
    ...(d.id === 'd7' ? { denomination_imprimee: 'ATELIER BERNARD CONSEIL', forme_juridique: '5499', capital: 5000, rcs_ville: 'Lyon', adresse: '4 rue des Tanneurs\n69002 Lyon' } : {}),
  }))
  TABLES.lignes_bancaires = (TABLES.lignes_bancaires ?? []).map((l) => ({ mode_reglement: null, ...l }))
}
// LE DÉPART D'UN CLIENT (ligne 44, INAL5 ; la migration `depart_du_client`, en production depuis le 04/12/2026) sur le dossier de
// la kinésithérapeute (d9), le seul du banc à porter un exercice validé (2025) et aucun accès client. Sans levier, ni paquet
// téléchargé ni conservation : la carte « Le départ du client » dit le paquet de 2025 manquant, et la zone dangereuse retient la
// suppression. Le levier `banc-depart` : `remis` (le paquet de 2025 téléchargé, à l'empreinte de l'exercice : la suppression
// s'offre, sa confirmation le dit), `conserve` (et la conservation posée, jusqu'au 31/12/2035 : la suppression retenue jusque-là).
// Sous `banc-ecritures`, `conserver_le_dossier` et `lever_la_conservation` posent et lèvent la ligne, le temps de la page.
// Les octets d'un original de d9 : un texte fixe par pièce (le SHA-256 de celui de k2 est l'empreinte de dépôt que la pièce porte).
function originalDuBanc(chemin: string): Blob {
  const id = chemin.slice(3, -4)
  return new Blob([`Original fictif du banc : justificatif de la piece ${id}.`], { type: 'application/pdf' })
}
function departDuBanc(table: string): Ligne[] | null {
  const levier = levierDuBanc('banc-depart')
  if (table === 'paquets_d_archive_telecharges' && (levier === 'remis' || levier === 'conserve')) {
    return [...(TABLES.paquets_d_archive_telecharges ?? []), {
      id: 'pa-d9-2025', dossier_id: 'd9', annee: 2025, empreinte_exercice: VALIDATION_D9.valide.empreinte,
      empreinte_du_manifeste: '4b7e1d9a0c2f6e3b5a8d1c4f7e0a3b6d9c2e5f8a1b4d7e0c3f6a9b2d5e8c1f4a', nb_fichiers: 23, nb_non_verifiees: 0,
      telecharge_par: 'u1', telecharge_le: '2026-11-28T10:00:00Z',
    }]
  }
  if (table === 'conservations_des_dossiers' && levier === 'conserve') {
    return [...(TABLES.conservations_des_dossiers ?? []), {
      id: 'cv-d9', dossier_id: 'd9', jusqu_au: '2035-12-31', dernier_exercice: 2025, posee_par: 'u1', posee_le: '2026-12-01T09:00:00Z',
      levee_par: null, levee_le: null,
    }]
  }
  return null
}
function rpcDuDepart(nom: string, args?: Ligne): { data: unknown; error: null } | null {
  // Le journal du banc la note par `journaliserLaFonction`, comme les fonctions des purges.
  if (!ecrituresTenues() || !args) return null
  if (nom === 'conserver_le_dossier') {
    const annees = (TABLES.exercices_valides ?? []).filter((e) => e.dossier_id === args.p_dossier_id).map((e) => Number(e.annee))
    const dernier = Math.max(...annees)
    TABLES.conservations_des_dossiers = [...(TABLES.conservations_des_dossiers ?? []), {
      id: idDuBanc(), dossier_id: args.p_dossier_id, jusqu_au: `${dernier + 10}-12-31`, dernier_exercice: dernier, posee_par: 'u1',
      posee_le: new Date().toISOString(), levee_par: null, levee_le: null,
    }]
    return { data: null, error: null }
  }
  // Le téléchargement d'un paquet d'archive, enregistré APRÈS la remise du fichier au navigateur (INAL5) : une ligne par (dossier,
  // exercice), remplacée par le dernier téléchargement, comme la fonction de la base. La carte du départ la relit.
  if (nom === 'enregistrer_paquet_telecharge') {
    const reste = (TABLES.paquets_d_archive_telecharges ?? []).filter((p) => !(p.dossier_id === args.p_dossier_id && p.annee === args.p_annee))
    TABLES.paquets_d_archive_telecharges = [...reste, {
      id: idDuBanc(), dossier_id: args.p_dossier_id, annee: args.p_annee, empreinte_exercice: args.p_empreinte_exercice,
      empreinte_du_manifeste: args.p_empreinte_du_manifeste, nb_fichiers: args.p_nb_fichiers, nb_non_verifiees: args.p_nb_non_verifiees,
      telecharge_par: 'u1', telecharge_le: new Date().toISOString(),
    }]
    return { data: null, error: null }
  }
  if (nom === 'lever_la_conservation') {
    TABLES.conservations_des_dossiers = (TABLES.conservations_des_dossiers ?? []).map((c) => (c.dossier_id === args.p_dossier_id && c.levee_le == null
      ? { ...c, levee_par: 'u1', levee_le: new Date().toISOString() } : c))
    return { data: null, error: null }
  }
  return null
}

// L'AVIS DU RÉGIME DÉCLARATIF SPÉCIAL (BNC-138, Vue d'ensemble), joué par le levier `banc-micro-bnc` sur le cabinet infirmier (d1) :
// l'avis ne se juge que sur deux années entières couvertes par un relevé contrôlé (2024 et 2025, les deux années avant celle du
// banc) sans crédit à traiter. Un relevé contrôlé de vingt-quatre mois, et des recettes rapprochées sous la catégorie des
// honoraires : 72 000 € en 2024, 90 000 € en 2025 — 2025 au-dessus du seuil de 2026 (83 600 €), 2024 dessous : la phrase la plus
// longue de l'avis (« micro_apres_depassement »). Sans le levier, rien de ceci.
function regimeDuBanc(table: string): Ligne[] | null {
  if (levierDuBanc('banc-micro-bnc') !== '1') return null
  if (table !== 'lignes_bancaires' && table !== 'controles_releves_bancaires') return null
  const base = (TABLES[table] ?? []).map((l) => ({ ...l, compte_bancaire_id: l.compte_bancaire_id ?? `cb-${String(l.dossier_id)}-1` }))
  if (table === 'controles_releves_bancaires') {
    return [...base, {
      id: 'cb-d1-2024-2025', dossier_id: 'd1', compte_bancaire_id: 'cb-d1-1', source_fichier: 'releves-2024-2025.csv', solde_initial: 3000,
      solde_final: 165000, somme_mouvements: 162000, ecart: 0, coherent: true, periode_debut: '2024-01-01', periode_fin: '2025-12-31',
      convention_du_solde: 'matin',
      created_at: MAINTENANT,
    }]
  }
  const recettes: Ligne[] = []
  for (const [annee, montant] of [[2024, 18000], [2025, 22500]] as const) {
    for (const mois of ['03', '06', '09', '12']) {
      recettes.push({ ...ligne(`mb-${annee}-${mois}`, `${annee}-${mois}-15`, 'VIR CPAM HONORAIRES FICTIFS', montant, 'rapprochee', null, 'c9'), compte_bancaire_id: 'cb-d1-1', mode_reglement: null })
    }
  }
  return [...base, ...recettes]
}

// LA DATE DU SOLDE D'OUVERTURE À L'IMPORT ET LE RELEVÉ QUI NE TIENT PLUS (REL-BQ1, la migration n° 55 en production depuis le
// 18/12/2026), joués par le levier `banc-convention` sur le cabinet infirmier (d1) : deux relevés déjà contrôlés de son compte, août et
// septembre 2026, au matin. Août boucle encore sur les mouvements servis (sa somme est la leur) ; septembre a été importé avec 45 € de
// plus que ses mouvements d'aujourd'hui (un mouvement retiré depuis, dirait la base) : l'onglet Banque le dit « ne tient plus ».
// Septembre se clôt sur 5 000,00 € le 30/09 : un relevé d'octobre qui s'ouvre le 01/10 sur ce solde s'enchaîne à lui (le matin,
// prouvé par l'enchaînement) ; un relevé de novembre ne s'enchaîne à rien, et l'import pose la question. Sans le levier, rien de ceci.
function conventionDuBanc(table: string): Ligne[] | null {
  if (levierDuBanc('banc-convention') !== '1' || table !== 'controles_releves_bancaires') return null
  const base = (TABLES[table] ?? []).map((l) => ({ ...l, compte_bancaire_id: l.compte_bancaire_id ?? `cb-${String(l.dossier_id)}-1` }))
  // La somme des mouvements servis du cabinet infirmier sur une période, en centimes entiers (comme la relecture).
  const somme = (debut: string, fin: string) => (TABLES.lignes_bancaires ?? [])
    .filter((l) => l.dossier_id === 'd1' && String(l.date) >= debut && String(l.date) <= fin)
    .reduce((s, l) => s + Math.round(Number(l.montant) * 100), 0)
  const septembre = somme('2026-09-01', '2026-09-30') + 4500
  const aout = somme('2026-08-01', '2026-08-31')
  const finAout = 500000 - septembre
  const releve = (id: string, fichier: string, debut: string, fin: string, initial: number, mouvements: number): Ligne => ({
    id, dossier_id: 'd1', compte_bancaire_id: 'cb-d1-1', source_fichier: fichier, solde_initial: initial / 100, solde_final: (initial + mouvements) / 100,
    somme_mouvements: mouvements / 100, ecart: 0, coherent: true, periode_debut: debut, periode_fin: fin, created_at: MAINTENANT, convention_du_solde: 'matin',
  })
  return [...base,
    releve('cv-d1-08', 'releve-fictif-aout-2026.csv', '2026-08-01', '2026-08-31', finAout - aout, aout),
    releve('cv-d1-09', 'releve-fictif-septembre-2026.csv', '2026-09-01', '2026-09-30', finAout, septembre),
  ]
}

// LE REMÈDE D'UN RELEVÉ QUI NE TIENT PLUS (REL-BQ1-Q10, `REMEDE_DU_RELEVE_PREVU` levé le 20/12/2026), joué par le levier `banc-remede` AVEC
// `banc-convention` : les mouvements servis de septembre du cabinet infirmier y sont CEUX du relevé contrôlé (son fichier,
// « releve-fictif-septembre-2026.csv »), et cinq mouvements de plus, chacun pour une règle de la carte (relecture adverse du
// 19/12/2026 : le jumeau d'un mouvement importé avant ne prouve qu'au libellé compatible et au fichier daté comme le relevé) :
//   - deux mouvements entrés une seconde fois par un OFX importé une heure APRÈS le relevé : offerts au retrait (importés après),
//     l'un sous un libellé compatible avec son jumeau (le virement de la CPAM du 08/09), l'autre sous un tout autre libellé (celui du
//     22/09) — la phrase et la confirmation le disent « sous un autre libellé » ;
//   - un mouvement d'un PDF importé AVANT le relevé, au jour et au montant d'un mouvement du relevé mais sous un tout autre libellé :
//     refusé (le libellé) ;
//   - deux mouvements d'un export des cartes importé avant le relevé, qui date ses achats au jour de l'achat (l'énergie le 05/09, le
//     relevé le 06/09) : celui du 11/09 a un jumeau au libellé compatible, mais son fichier ne date pas comme le relevé — refusé (le
//     fichier) ; celui du 05/09 n'a aucun jumeau — refusé (rien ne le montre).
// Sans le levier, rien de ceci.
function remedeDuBanc(table: string): Ligne[] | null {
  if (levierDuBanc('banc-remede') !== '1' || levierDuBanc('banc-convention') !== '1' || table !== 'lignes_bancaires') return null
  const base = (TABLES[table] ?? []).map((l) => ({
    ...l, compte_bancaire_id: l.compte_bancaire_id ?? `cb-${String(l.dossier_id)}-1`,
    ...(l.dossier_id === 'd1' && String(l.date).startsWith('2026-09') && l.source_fichier === 'releve-septembre.csv'
      ? { source_fichier: 'releve-fictif-septembre-2026.csv' } : {}),
  }))
  const enTrop = (id: string, date: string, libelle: string, montant: number, fichier: string, importe: string): Ligne => ({
    ...ligne(id, date, libelle, montant, 'non_rapprochee', null),
    compte_bancaire_id: 'cb-d1-1', source_fichier: fichier, created_at: importe, mode_reglement: null,
  })
  return [...base,
    enTrop('lr-ofx', '2026-09-08', 'VIR CPAM TIERS PAYANT SEPT OFX', 2418.6, 'releve-fictif-septembre-2026.ofx', '2026-09-25T09:00:00Z'),
    enTrop('lr-ofx-autre', '2026-09-22', 'VIREMENT ASSURANCE MALADIE OFX', 1375.2, 'releve-fictif-septembre-2026.ofx', '2026-09-25T09:00:00Z'),
    enTrop('lr-pdf', '2026-09-15', 'PRELEVEMENT ABONNEMENT INTERNET', -39.99, 'releve-fictif-septembre-2026.pdf', '2026-09-24T10:00:00Z'),
    enTrop('lr-carte-1', '2026-09-11', 'CB PHARMA DISTRIB SUD 10/09', -186.4, 'export-cartes-septembre-2026.csv', '2026-09-24T11:00:00Z'),
    enTrop('lr-carte-2', '2026-09-05', 'CB ENERGIE SERVICES 05/09', -84.2, 'export-cartes-septembre-2026.csv', '2026-09-24T11:00:00Z'),
  ]
}

// LES FACTURES D'ACHAT REÇUES HORS DE LA PLATEFORME (FE-007, Vue d'ensemble), jouées par le levier `banc-hors-plateforme` : trois achats
// de septembre 2026 du cabinet infirmier (p1, p2, p3) reçoivent un texte lu qui porte l'identité d'une entreprise française (un numéro
// de TVA, deux SIREN nommés), un quatrième (p4) n'en a aucun : la recherche en nomme trois et dit celui qu'elle n'a pas pu examiner.
// Des identifiants fictifs, valides par leur clé. Sans le levier, rien de ceci.
function horsPlateformeDuBanc(table: string): Ligne[] | null {
  if (levierDuBanc('banc-hors-plateforme') !== '1' || table !== 'piece_textes_ocr') return null
  return [...(TABLES.piece_textes_ocr ?? []),
    { id: 'th1', dossier_id: 'd1', piece_id: 'p1', document_id: null, texte: 'TELECOM PLUS SAS\nTVA intracommunautaire FR44 732 829 320\nFacture 2026-0912\nTotal TTC 39,99 €' },
    { id: 'th2', dossier_id: 'd1', piece_id: 'p2', document_id: null, texte: 'PHARMA DISTRIB SUD\nSIREN 552 120 222\nFacture 2026-0910\nTotal TTC 186,40 €' },
    { id: 'th3', dossier_id: 'd1', piece_id: 'p3', document_id: null, texte: 'ENERGIE SERVICES\nRCS Lyon 542 107 651\nFacture 2026-0905\nTotal TTC 84,20 €' },
  ]
}

// LES ÉCRANS DU LOT 51 (état DAS2, chèques du passage d'année, amendes en charge), joués par le levier `banc-lot51` sur le cabinet
// infirmier (d1) : deux catégories (les honoraires rétrocédés, case AC ; les honoraires ne constituant pas des rétrocessions), quatre
// pièces validées payées par le relevé en 2026 — une remplaçante au-dessus du seuil de 2 400 € (deux versements de 1 500 €), un
// cabinet de conseil au-dessous, une pièce sans bénéficiaire lu —, deux chèques passés en janvier 2026 (l'exercice 2025 n'est pas
// validé) et un prélèvement de l'ANTAI classé en entretien du véhicule. Des noms et des montants fictifs. Sans le levier, rien de ceci.
function lot51DuBanc(table: string): Ligne[] | null {
  if (levierDuBanc('banc-lot51') !== '1') return null
  if (table === 'categories') {
    return [...(TABLES.categories ?? []),
      { id: 'c51r', libelle: 'Rétrocessions aux remplaçants', compte_comptable: '622600', poste_2035: 'Honoraires rétrocédés', code: 'c51r', dossier_id: null, ordre: 51 },
      { id: 'c51h', libelle: 'Honoraires versés', compte_comptable: '622610', poste_2035: 'Honoraires ne constituant pas des rétrocessions', code: 'c51h', dossier_id: null, ordre: 52 },
    ]
  }
  if (table === 'pieces') {
    return [...(TABLES.pieces ?? []),
      piece('p51r1', '2026-03-31', 'Claire Remplaçante, infirmière libérale', 1500, 0, 'c51r', 'validee'),
      piece('p51r2', '2026-06-30', 'Claire Remplaçante, infirmière libérale', 1500, 0, 'c51r', 'validee'),
      piece('p51h1', '2026-05-12', 'Cabinet Conseil Durand SARL', 840, 140, 'c51h', 'validee'),
      { ...piece('p51h2', '2026-07-10', '', 300, 0, 'c51h', 'validee'), tiers: null },
    ].map(avecLesColonnesDeLaPart)
  }
  if (table !== 'lignes_bancaires') return null
  const base = (TABLES.lignes_bancaires ?? []).map((l) => ({ ...l, compte_bancaire_id: l.compte_bancaire_id ?? `cb-${String(l.dossier_id)}-1` }))
  const ajout = (l: Ligne): Ligne => ({ ...l, compte_bancaire_id: 'cb-d1-1', mode_reglement: null })
  return [...base,
    ajout(ligne('m51-r1', '2026-04-02', 'VIR REMPLACEMENT MARS', -1500, 'rapprochee', 'p51r1')),
    ajout(ligne('m51-r2', '2026-07-02', 'VIR REMPLACEMENT JUIN', -1500, 'rapprochee', 'p51r2')),
    ajout(ligne('m51-h1', '2026-05-15', 'VIR CABINET CONSEIL DURAND', -840, 'rapprochee', 'p51h1')),
    ajout(ligne('m51-h2', '2026-07-12', 'VIR HONORAIRES JUILLET', -300, 'rapprochee', 'p51h2')),
    ajout(ligne('m51-ch1', '2026-01-07', 'REMISE CHEQUE N 1234567', 450, 'rapprochee', null, 'c9')),
    ajout(ligne('m51-ch2', '2026-01-12', 'CHEQUE N 0004521', -230, 'rapprochee', null, 'c7')),
    ajout(ligne('m51-am', '2026-10-03', 'PRLV ANTAI AMENDE FORFAITAIRE', -135, 'rapprochee', null, 'c5')),
  ]
}

// DEUX SEMIS POUR DEUX BOUTONS QUE LE BANC NE MONTRAIT PAS (06/12/2026), chacun sous son levier, lu à chaque appel, sans effet sur les autres visites :
// - `banc-cloture` : le cabinet infirmier (d1) a ses exercices 2025 et 2026 déjà clôturés (`exercices_clotures`) ; Clôture dit alors
//   « exercice clôturé » et offre « ↻ Effacer les textes lus devenus inutiles » au lieu de « Clôturer l'exercice ».
// - `banc-encaissements-anciens` : la consultante d12 (dossier basculé) a, en plus, une facture source de juin, son chèque de 120 €
//   encaissé le 12/06/2026 et le retour de ce chèque, un débit LIBRE du 22/10/2026 : 132 jours séparent l'encaissement du débit, bien
//   au-delà des 92 jours (CHOIX-Q2) — la fiche du débit n'en offre d'emblée que les récents et dit « Voir tous les encaissements (n) ».
function semisDuBanc(table: string): Ligne[] | null {
  if (levierDuBanc('banc-cloture') === '1' && table === 'exercices_clotures') {
    return [2025, 2026].map((annee) => ({ id: `ec-d1-${annee}`, dossier_id: 'd1', annee, created_at: `${annee + 1}-01-15T09:00:00Z` }))
  }
  if (levierDuBanc('banc-encaissements-anciens') !== '1') return null
  const lignes: LigneSaisie[] = [{ designation: 'Consultation de juin 2026 — bilan de la facturation', quantite: 1, prix_unitaire_ht: 100, taux_tva: 20 }]
  if (table === 'factures_emises') {
    const modele = factureD12('fb1', 'F2026-0003', '2026-06-02', 'Clinique des Pins, établissement fictif')
    return [...(TABLES.factures_emises ?? []), { ...modele, id: 'fbM', ...calculerTotaux(lignes) }]
  }
  if (table === 'facture_lignes') return [...(TABLES.facture_lignes ?? []), ...lignesDeFacture('fbM', lignes).map((l) => ({ ...l }))]
  if (table === 'encaissements_factures') {
    return [...(TABLES.encaissements_factures ?? []), { ...encaissementDuBanc({
      id: 'ebM', dossier_id: 'd12', facture_id: 'fbM', date_encaissement: '2026-06-12', montant: 120, moyen: 'cheque', cree_le: '2026-06-12T09:00:00Z',
    }) }]
  }
  if (table === 'encaissements_factures_taux') {
    return [...(TABLES.encaissements_factures_taux ?? []), { encaissement_id: 'ebM', dossier_id: 'd12', taux: 20, montant: 120 }]
  }
  if (table === 'lignes_bancaires') {
    return [...(TABLES.lignes_bancaires ?? []).map((l) => ({ ...l, compte_bancaire_id: l.compte_bancaire_id ?? `cb-${String(l.dossier_id)}-1` })),
      { ...mouvementDe('d12', 'bM', '2026-10-22', 'RETOUR CHEQUE IMPAYE REMISE 0068', -120, 'non_rapprochee'), compte_bancaire_id: 'cb-d12-1', mode_reglement: null }]
  }
  return null
}

function lignesDuBanc(table: string): Ligne[] {
  const semis = semisDuBanc(table)
  if (semis !== null) return semis
  const lot51 = lot51DuBanc(table)
  if (lot51 !== null) return lot51
  const remede = remedeDuBanc(table)
  if (remede !== null) return remede
  const convention = conventionDuBanc(table)
  if (convention !== null) return convention
  const horsPlateforme = horsPlateformeDuBanc(table)
  if (horsPlateforme !== null) return horsPlateforme
  const regime = regimeDuBanc(table)
  if (regime !== null) return regime
  const honoraires = honorairesDuBanc(table)
  if (honoraires !== null) return honoraires
  const depart = departDuBanc(table)
  if (depart !== null) return depart
  const base = TABLES[table] ?? []
  // SANS LE LEVIER, UN COMPTE PRINCIPAL PAR DOSSIER (28/11/2026). En base, chaque dossier a son compte principal et chaque mouvement,
  // chaque relevé contrôlé, son compte (MCB1, NOT NULL) ; `COMPTES_BANCAIRES_PREVUS` est levé depuis le 27/11/2026. Le banc ne servait
  // aucun compte et des mouvements sans compte : « Ma banque » du client (`partageDesComptes`) y lisait un mouvement d'un compte que
  // la lecture n'avait pas rendu, et taisait le solde, les mois, « Mon année » et « Comparer les années » à chaque visite (vu au
  // parcours du MVP). Un seul compte : les écrans se lisent comme avant les comptes multiples.
  const levier = typeof localStorage === 'undefined' ? null : localStorage.getItem('banc-comptes')
  if (ecrituresTenues()) {
    semerSousLeLevier()
    if (table === 'comptes_bancaires') return TABLES.comptes_bancaires
  }
  // Le dossier de charge tient ses deux comptes à lui, et ses mouvements les leurs, avec ou sans le levier.
  const horsCharge = (l: Ligne) => l.dossier_id !== dossierDeCharge
  if (levier === 'ouverture') {
    if (table === 'comptes_bancaires') return [...COMPTES_A_L_OUVERTURE, ...comptesDeCharge]
    if (table === 'lignes_bancaires' || table === 'controles_releves_bancaires') {
      const ouvert = releveDuCompteOuvert()
      return [...base.map((l) => ({ ...l, compte_bancaire_id: l.compte_bancaire_id ?? `cb-${String(l.dossier_id)}-1` })),
        ...(table === 'lignes_bancaires' ? ouvert.lignes : ouvert.controles)]
    }
    return base
  }
  if (levier !== '1') {
    if (table === 'comptes_bancaires') {
      // Un DOSSIER se juge par son identifiant (`horsCharge` lit le `dossier_id` d'une ligne : sur un dossier, il ne filtrait rien,
      // et le dossier de charge — ou celui de la démonstration — recevait en plus le compte principal du banc, vide).
      return [...(TABLES.dossiers ?? []).filter((d) => d.id !== dossierDeCharge).map((d) => ({ ...COMPTE_PRINCIPAL_DU_BANC, id: `cb-${String(d.id)}-1`, dossier_id: d.id })), ...comptesDeCharge]
    }
    if (table === 'lignes_bancaires' || table === 'controles_releves_bancaires') {
      return base.map((l) => ({ ...l, compte_bancaire_id: l.compte_bancaire_id ?? `cb-${String(l.dossier_id)}-1` }))
    }
    return base
  }
  if (table === 'comptes_bancaires') return [...COMPTES_DU_BANC, ...comptesDeCharge]
  if (table === 'lignes_bancaires' || table === 'controles_releves_bancaires') {
    return base.map((l, i) => (horsCharge(l) ? { ...l, compte_bancaire_id: `cb-${String(l.dossier_id)}-${i % 2 === 0 ? 1 : 2}` } : l))
  }
  return base
}

// LES DOCUMENTS ET LES DEMANDES DU CABINET, LES ACHATS ET LES NOTES DE FRAIS DU CLIENT, ET SES LETTRES DE MISSION (cabinet infirmier,
// d1) : ce que servent les tables des migrations de B2, B4, B7 et de LM6 (en production depuis le 03/12/2026), des données fictives.
// Le compte du banc (`u1`) dépose et répond ; `u-claire` est un autre accès du dossier.
// - Trois documents : la liasse (ouverte par le client), une attestation au titre et au nom de fichier longs (jamais ouverte), des comptes retirés.
// - Quatre demandes : une ouverte et relancée par e-mail, une en retard, une répondue, une close ; une réponse porte un fichier.
// - Les achats : une déclaration de paiement, une retirée, une échéance dépassée, une échéance de la plateforme.
// - Les notes de frais : un brouillon, une soumise, une approuvée (son justificatif cité), une refusée (son motif, long).
const DOCUMENTS_DU_CABINET_D1: Ligne[] = [
  { id: 'dc1', dossier_id: 'd1', titre: 'Liasse fiscale 2025', nature: 'liasse', exercice: 2025, chemin: 'd1/documents/20260512-5f1c0a9e4b7d4c3a8e2f6b1d9a0c7e35.pdf', nom_fichier: 'liasse-fiscale-2025.pdf', sha256: '5f1c0a9e4b7d4c3a8e2f6b1d9a0c7e355f1c0a9e4b7d4c3a8e2f6b1d9a0c7e35', taille: 184320, type_mime: 'application/pdf', publie_par: 'u-cabinet', publie_le: '2026-05-12T09:00:00Z', retire_par: null, retire_le: null },
  { id: 'dc2', dossier_id: 'd1', titre: 'Attestation de vigilance de l’Urssaf pour le troisième trimestre 2026, à présenter à tout donneur d’ordre', nature: 'attestation', exercice: null, chemin: 'd1/documents/20261110-9b2d7a1c3e5f4a6b8c0d2e4f6a8b0c1d.pdf', nom_fichier: 'attestation-de-vigilance-urssaf-troisieme-trimestre-2026-version-signee.pdf', sha256: '9b2d7a1c3e5f4a6b8c0d2e4f6a8b0c1d9b2d7a1c3e5f4a6b8c0d2e4f6a8b0c1d', taille: 52480, type_mime: 'application/pdf', publie_par: 'u-cabinet', publie_le: '2026-11-10T14:30:00Z', retire_par: null, retire_le: null },
  { id: 'dc3', dossier_id: 'd1', titre: 'Comptes annuels 2024', nature: 'comptes_annuels', exercice: 2024, chemin: 'd1/documents/20250610-1a3c5e7092b4d6f8a0c2e4f6b8d0a2c4.pdf', nom_fichier: 'comptes-annuels-2024.pdf', sha256: '1a3c5e7092b4d6f8a0c2e4f6b8d0a2c41a3c5e7092b4d6f8a0c2e4f6b8d0a2c4', taille: 98304, type_mime: 'application/pdf', publie_par: 'u-cabinet', publie_le: '2025-06-10T10:00:00Z', retire_par: 'u-cabinet', retire_le: '2026-05-12T09:05:00Z' },
]
const LECTURES_DES_DOCUMENTS_D1: Ligne[] = [
  { id: 'ld1', dossier_id: 'd1', document_id: 'dc1', lecteur: 'u1', lu_le: '2026-05-13T07:45:00Z' },
  { id: 'ld2', dossier_id: 'd1', document_id: 'dc1', lecteur: 'u-claire', lu_le: '2026-05-14T16:20:00Z' },
  { id: 'ld3', dossier_id: 'd1', document_id: 'dc3', lecteur: 'u-claire', lu_le: '2025-06-11T08:00:00Z' },
]
const DEMANDES_DU_CABINET_D1: Ligne[] = [
  { id: 'dm1', dossier_id: 'd1', objet: 'Relevé de la carte professionnelle d’octobre et de novembre 2026', detail: 'Le relevé mensuel de la carte, en PDF : le prélèvement du garage du 18 septembre n’a aucune facture au dossier, et deux autres frais de déplacement attendent le leur.', echeance: '2026-12-20', attendu: 'fichier', auteur: 'u-cabinet', ouverte_le: '2026-11-20T09:00:00Z', close_par: null, close_le: null, motif_de_cloture: null },
  { id: 'dm2', dossier_id: 'd1', objet: 'Confirmer le taux de la taxe sur les salaires de la secrétaire', detail: null, echeance: '2026-11-30', attendu: 'reponse', auteur: 'u-cabinet', ouverte_le: '2026-11-12T09:00:00Z', close_par: null, close_le: null, motif_de_cloture: null },
  { id: 'dm3', dossier_id: 'd1', objet: 'Contrat d’assurance responsabilité civile professionnelle', detail: 'Sa dernière page signée, avec le montant de la prime.', echeance: null, attendu: 'les_deux', auteur: 'u-cabinet', ouverte_le: '2026-10-05T09:00:00Z', close_par: null, close_le: null, motif_de_cloture: null },
  { id: 'dm4', dossier_id: 'd1', objet: 'Attestation de l’assurance maladie du premier semestre', detail: null, echeance: '2026-10-31', attendu: 'fichier', auteur: 'u-cabinet', ouverte_le: '2026-10-01T09:00:00Z', close_par: 'u-cabinet', close_le: '2026-11-05T11:00:00Z', motif_de_cloture: 'satisfaite' },
]
const REPONSES_AUX_DEMANDES_D1: Ligne[] = [
  { id: 'rp1', dossier_id: 'd1', demande_id: 'dm3', auteur: 'u1', texte: 'Voici la dernière page : la prime annuelle est de 312 €, payée en une fois en septembre.', fichier: 'piece', piece_id: 'p7', document_id: null, fichier_sha256: 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90', ecrite_le: '2026-10-07T10:30:00Z' },
  { id: 'rp2', dossier_id: 'd1', demande_id: 'dm4', auteur: 'u1', texte: null, fichier: 'piece', piece_id: 'p8', document_id: null, fichier_sha256: 'b1c2d3e4f5061728394a5b6c7d8e9fa0b1c2d3e4f5061728394a5b6c7d8e9fa0', ecrite_le: '2026-10-20T15:00:00Z' },
]
const RELANCES_DES_DEMANDES_D1: Ligne[] = [
  { id: 'rl1', dossier_id: 'd1', demande_id: 'dm1', canal: 'email', email_id: 'em1', relancee_par: 'u-cabinet', relancee_le: '2026-11-27T08:30:00Z' },
]
const PAIEMENTS_DECLARES_D1: Ligne[] = [
  { id: 'pd1', dossier_id: 'd1', piece_id: 'p3', date_paiement: '2026-09-30', moyen: 'virement', montant: 84.2, declare_par: 'u1', declare_le: '2026-10-01T08:00:00Z', retire_par: null, retire_le: null },
  { id: 'pd2', dossier_id: 'd1', piece_id: 'p4', date_paiement: '2026-09-05', moyen: 'cheque', montant: 312, declare_par: 'u1', declare_le: '2026-09-06T08:00:00Z', retire_par: 'u1', retire_le: '2026-09-07T09:00:00Z' },
]
const PIECES_VUES_D1: Ligne[] = [
  { id: 'pv1', dossier_id: 'd1', piece_id: 'p3', utilisateur: 'u1', vue_le: '2026-10-01T07:50:00Z' },
  { id: 'pv2', dossier_id: 'd1', piece_id: 'p4', utilisateur: 'u1', vue_le: '2026-09-06T07:50:00Z' },
]
// L'échéance d'une facture d'achat (B4) : nulle en base pour les pièces d'avant ; trois achats du cabinet infirmier en portent une.
const ECHEANCES_DES_ACHATS_D1: Record<string, Ligne> = {
  p1: { date_echeance: '2026-12-28', echeance_fixee_par: 'u1', echeance_fixee_le: '2026-11-30T09:00:00Z' },
  p2: { date_echeance: '2026-11-20', echeance_fixee_par: 'u-claire', echeance_fixee_le: '2026-10-12T09:00:00Z' },
  p17: { date_echeance: '2026-12-15', echeance_fixee_par: null, echeance_fixee_le: null },
}
const NOTES_DE_FRAIS_D1: Ligne[] = [
  { id: 'nf1', dossier_id: 'd1', auteur: 'u1', beneficiaire_salarie: null, date_depense: '2026-11-24', nature: 'repas', motif: 'Déjeuner avec le confrère qui reprend la patientèle de Tarascon', montant_ttc: 24.5, montant_tva: 2.23, distance_km: null, vehicule_type: null, puissance_fiscale: null, electrique: null, piece_id: null, etat: 'brouillon', version: 1, cree_le: '2026-11-24T18:00:00Z', soumise_le: null, approuvee_le: null, refusee_le: null, motif_refus: null, remboursee_le: null, date_remboursement: null, moyen_remboursement: null },
  { id: 'nf2', dossier_id: 'd1', auteur: 'u1', beneficiaire_salarie: null, date_depense: '2026-11-18', nature: 'hebergement', motif: 'Deux nuits à Lyon pour le congrès de formation continue', montant_ttc: 248, montant_tva: 22.55, distance_km: null, vehicule_type: null, puissance_fiscale: null, electrique: null, piece_id: 'p8', etat: 'soumise', version: 2, cree_le: '2026-11-19T09:00:00Z', soumise_le: '2026-11-19T09:10:00Z', approuvee_le: null, refusee_le: null, motif_refus: null, remboursee_le: null, date_remboursement: null, moyen_remboursement: null },
  { id: 'nf3', dossier_id: 'd1', auteur: 'u1', beneficiaire_salarie: null, date_depense: '2026-08-21', nature: 'fournitures', motif: 'Papier à en-tête et enveloppes', montant_ttc: 27.35, montant_tva: 4.56, distance_km: null, vehicule_type: null, puissance_fiscale: null, electrique: null, piece_id: 'p7', etat: 'approuvee', version: 3, cree_le: '2026-08-22T09:00:00Z', soumise_le: '2026-08-22T09:05:00Z', approuvee_le: '2026-08-25T10:00:00Z', refusee_le: null, motif_refus: null, remboursee_le: null, date_remboursement: null, moyen_remboursement: null },
  { id: 'nf4', dossier_id: 'd1', auteur: 'u1', beneficiaire_salarie: null, date_depense: '2026-07-14', nature: 'transport', motif: 'Taxi pour rejoindre le cabinet un jour de grève', montant_ttc: 42, montant_tva: 3.82, distance_km: null, vehicule_type: null, puissance_fiscale: null, electrique: null, piece_id: null, etat: 'refusee', version: 3, cree_le: '2026-07-15T09:00:00Z', soumise_le: '2026-07-15T09:05:00Z', approuvee_le: null, refusee_le: '2026-07-20T10:00:00Z', motif_refus: 'Aucun justificatif joint : le reçu du taxi est nécessaire pour que la dépense soit déductible.', remboursee_le: null, date_remboursement: null, moyen_remboursement: null },
]
// KM2027-Q1 (la n° 60, en production, `BAREME_DU_DERNIER_MILLESIME_PREVU` levé) : sous le levier `banc-notes-2027`, une note de
// kilomètres du 10/01/2027 soumise au barème de 2026 (`millesime_du_bareme`), celui de 2027 n'étant pas encore dans l'application —
// ce que la base rendra après la n° 60. Sans le levier, le banc d'hier : aucune note de 2027 (la base d'aujourd'hui la refuse).
const NOTE_DE_KILOMETRES_2027: Ligne = { id: 'nf5', dossier_id: 'd1', auteur: 'u1', beneficiaire_salarie: null, date_depense: '2027-01-10', nature: 'kilometres', motif: 'Tournée des patients de Saint-Martin-de-Crau, trois visites à domicile', montant_ttc: 23.81, montant_tva: 0, distance_km: 45, vehicule_type: 'voiture', puissance_fiscale: 3, electrique: false, piece_id: null, etat: 'soumise', version: 2, cree_le: '2027-01-10T18:00:00Z', soumise_le: '2027-01-10T18:05:00Z', approuvee_le: null, refusee_le: null, motif_refus: null, remboursee_le: null, date_remboursement: null, moyen_remboursement: null, millesime_du_bareme: 2026 }
const NOTES_DE_FRAIS_DU_BANC: Ligne[] = typeof localStorage !== 'undefined' && localStorage.getItem('banc-notes-2027') === '1'
  ? [...NOTES_DE_FRAIS_D1, NOTE_DE_KILOMETRES_2027] : NOTES_DE_FRAIS_D1
// Les deux lettres du cabinet infirmier (LM6) : la valeur de `lettres_de_mission_du_client`, dans l'ordre de leur proposition.
const MODELE_DES_LETTRES_D1 = { id: 'mod1', titre: 'Lettre de mission d’un praticien en trésorerie', conditions_generales: 'Les conditions générales du cabinet s’appliquent à la présente lettre.', missions: { tenue_comptable: 'Le cabinet tient la comptabilité en trésorerie à partir des pièces et du relevé que le client transmet.', declaration_2035: 'Le cabinet établit la déclaration de résultat n° 2035 et ses annexes.' }, clauses: { sous_traitance: 'Le cabinet peut confier une partie de sa mission à un sous-traitant, sous sa responsabilité et dans le respect du secret professionnel.' } }
const LETTRES_DU_CLIENT_D1: Ligne[] = [
  { id: 'lt1', remplace_id: null, missions: ['tenue_comptable', 'declaration_2035'], repartition: [{ tache: 'Transmettre chaque mois le relevé et les pièces', par: 'client' }, { tache: 'Tenir la comptabilité', par: 'cabinet' }], honoraires: [{ forme: 'forfait', libelle: 'Tenue de la comptabilité et révision mensuelle des comptes', montant_ht: 150, periodicite: 'mois' }, { forme: 'tache', libelle: 'Déclaration de résultat 2035 et annexes', montant_ht: 420, livrable: 'declaration_2035' }], date_effet: '2025-01-01', premier_exercice: 2025, fin_initiale: '2025-12-31', reconduction_tacite: true, preavis_mois: 3, signataire_nom: 'Claire Moreau', signataire_qualite: 'Infirmière libérale', signataire_designe: true, identite_client: { denomination: 'Cabinet infirmier Moreau', siret: '12345678900012', adresse: '12 rue des Lilas, 13200 Arles' }, identite_cabinet: { denomination: 'JD Consult', siret: '98765432100017', adresse: '4 rue des Tanneurs, 69002 Lyon' }, clauses: ['sous_traitance'], modele: MODELE_DES_LETTRES_D1, proposee_le: '2024-12-10T09:00:00Z', empreinte: 'c'.repeat(64), empreinte_verifiee: true, acceptee_le: '2024-12-15T09:00:00Z', mode_acceptation: 'papier', signee_le: '2024-12-14', refusee_le: null, retiree_le: null, fin_au: '2026-06-30' },
  { id: 'lt2', remplace_id: 'lt1', missions: ['tenue_comptable', 'declaration_2035'], repartition: [{ tache: 'Transmettre chaque mois le relevé et les pièces', par: 'client' }, { tache: 'Tenir la comptabilité', par: 'cabinet' }], honoraires: [{ forme: 'forfait', libelle: 'Tenue de la comptabilité et révision mensuelle des comptes', montant_ht: 165, periodicite: 'mois' }], date_effet: '2026-07-01', premier_exercice: 2026, fin_initiale: '2026-12-31', reconduction_tacite: true, preavis_mois: 3, signataire_nom: 'Claire Moreau', signataire_qualite: 'Infirmière libérale', signataire_designe: true, identite_client: { denomination: 'Cabinet infirmier Moreau', siret: '12345678900012', adresse: '12 rue des Lilas, 13200 Arles' }, identite_cabinet: { denomination: 'JD Consult', siret: '98765432100017', adresse: '4 rue des Tanneurs, 69002 Lyon' }, clauses: ['sous_traitance'], modele: MODELE_DES_LETTRES_D1, proposee_le: '2026-06-10T09:00:00Z', empreinte: 'd'.repeat(64), empreinte_verifiee: true, acceptee_le: null, mode_acceptation: null, signee_le: null, refusee_le: null, retiree_le: null, fin_au: null },
]

const TABLES: Record<string, Ligne[]> = {
  // LES PAIEMENTS DE L'ASSURANCE MALADIE DU CABINET INFIRMIER (conception 53, NOE4 à NOE6) : un import fictif d'août et de
  // septembre 2026, des agrégats seuls (une journée, un régime, une caisse, une part, des centimes, un nombre de factures) —
  // aucun nom, aucun numéro. Le paiement du 18/08 est associé au crédit classé en recette du 20/08 (`l8`) ; celui du 05/09
  // attend le crédit du 08/09 (`l3`), proposé ; celui du 10/09 n'a aucun crédit qui le verse ; le crédit du 22/09 (`l10`)
  // n'a aucun paiement : la Vue d'ensemble et la Révision (cycle Recettes) en disent deux attentions.
  imports_assurance_maladie: [
    { id: 'iam1', dossier_id: 'd1', periode_du: '2026-08-01', periode_au: '2026-09-30', nombre_de_rejets: 0, montant_rejete_centimes: 0, importe_par: 'u-banc', importe_le: '2026-10-02T09:00:00Z' },
  ],
  paiements_assurance_maladie: [
    ['pam1', '2026-08-18', 185040, 12], ['pam2', '2026-09-05', 241860, 20], ['pam3', '2026-09-10', 50000, 4],
  ].map(([id, journee, centimes, factures]) => ({
    id, dossier_id: 'd1', import_id: 'iam1', date_journee_comptable: journee, regime: 1, caisse: 751, organisme_complementaire: null,
    part: 'obligatoire', montant_centimes: centimes, regularisations_centimes: 0, nombre_de_factures: factures,
  })),
  // LE FACTURÉ À L'ASSURANCE MALADIE (BOR3 à BOR5) : deux bordereaux de télétransmission lus en août et en septembre, des agrégats seuls
  // (jour de création du lot, régime, caisse, part, centimes, nombres) — aucun numéro de lot, aucun nom. Le facturé d'août (part
  // obligatoire de la caisse 751) dépasse ce que NOEMIE en a payé (`pam1`) : « Ce que l'assurance maladie doit » a de quoi montrer.
  imports_factures_assurance_maladie: [
    { id: 'ifam1', dossier_id: 'd1', premier_lot_le: '2026-08-10', dernier_lot_le: '2026-09-14', nombre_de_lots: 4, nombre_de_factures: 40, importe_par: 'u-banc', importe_le: '2026-10-02T09:10:00Z' },
  ],
  factures_assurance_maladie: [
    ['fam1', '2026-08-10', 'obligatoire', 1, 751, null, 185040, 2, 12],
    ['fam2', '2026-08-24', 'obligatoire', 1, 751, null, 241860, 1, 20],
    ['fam3', '2026-09-14', 'obligatoire', 1, 751, null, 112500, 1, 8],
    ['fam4', '2026-09-14', 'complementaire', null, null, 4001, 18240, 1, 6],
  ].map(([id, jour, part, regime, caisse, organisme, centimes, lots, factures]) => ({
    id, dossier_id: 'd1', import_id: 'ifam1', date_creation_lot: jour, part, regime, caisse, organisme_complementaire: organisme,
    montant_centimes: centimes, nombre_de_lots: lots, nombre_de_factures: factures,
  })),
  paiements_assurance_maladie_mouvements: [
    { id: 'aam1', dossier_id: 'd1', paiement_id: 'pam1', ligne_bancaire_id: 'l8', associe_par: 'u-banc', associe_le: '2026-10-02T09:05:00Z' },
  ],
  // La trace des journées remplacées (NOE4R-Q2) : vide au départ, écrite par `remplacer_journees_assurance_maladie` sous le levier.
  remplacements_assurance_maladie: [],
  revision_seuils: REVUE_D9.seuils,
  revision_explications: REVUE_D9.explications,
  references_annuelles: REVUE_D9.reperes,
  references_postes_annuels: REVUE_D9.postes,
  revision_justifications: REVISION_D9.decisions,
  revision_preuves: REVISION_D9.preuves,
  revision_conclusions: CYCLES_D9.conclusions,
  revision_notes: CYCLES_D9.journal,
  revision_revues: CYCLES_D9.revues,
  // LA CAISSE DU CABINET INFIRMIER (ligne 26.6, étape C4 ; le drapeau `CAISSE_EXPORTEE` levé dans la copie de travail le temps du
  // banc — baissé, l'onglet n'existe pas et ces lignes ne sont lues par personne) : un apport, deux recettes, un prélèvement,
  // une recette remplacée par le client (retirée, puis sa remplaçante), un versement en banque (voir `l27`) — un solde de 513 €
  // en fin de période, sans jour négatif. Des totaux de jour et de nature : aucun nom.
  operations_caisse: [
    operationCaisse('oc1', 'apport', '2026-08-03', 200, null),
    operationCaisse('oc2', 'recette', '2026-08-04', 185, 'c9'),
    operationCaisse('oc3', 'recette', '2026-08-18', 96.5, 'c9'),
    operationCaisse('oc4', 'prelevement', '2026-08-21', 80, null),
    { ...operationCaisse('oc5', 'recette', '2026-09-02', 120, 'c9'), retire_le: '2026-09-03T08:00:00Z', retire_par: 'u1', origine: 'client' },
    { ...operationCaisse('oc6', 'recette', '2026-09-02', 132, 'c9'), remplace_id: 'oc5', origine: 'client' },
    operationCaisse('oc7', 'recette', '2026-09-19', 59.5, 'c9'),
    // Le paiement d'une pièce par la caisse, saisi par le praticien depuis « Mes pièces » (étape C12b), pour la seule passe
    // `client-caisse` : la papeterie (p7, un achat), payée en espèces le 20 septembre — « Mes pièces » le dit « par toi », « Ma
    // caisse » le nomme par le jour de dépôt de la pièce.
    ...(CAISSE_DU_CLIENT_DU_BANC ? [{ ...operationCaisse('oc8', 'paiement', '2026-09-20', -27.35, null), piece_id: 'p7', origine: 'client' }] : []),
  ],
  a_nouveaux: [
    aNouveau('an1', '512000', '51210000', 'Banque Populaire', 'debit', 8400),
    aNouveau('an2', '2154', '2154', 'Matériel médical', 'debit', 3200),
    aNouveau('an3', '28154', '28154', 'Amortissements du matériel médical', 'credit', 1280),
    aNouveau('an4', '164', '164', 'Emprunt matériel', 'credit', 2400),
    aNouveau('an5', '108', '108', 'Compte de l’exploitant', 'credit', 7920),
  ],
  // L'ONGLET DOCUMENTS ADMINISTRATIFS DU CABINET INFIRMIER (la fiche d'un document dans le volet, 16/11/2026) : un relevé, une
  // attestation en image — la seule dont le banc rend un aperçu (`APERCU_DU_BANC`) —, un export que rien ne prévisualise.
  documents_divers: [
    documentDivers('dv1', 'releve-banque-populaire-2026-09.pdf', 'releve_bancaire', '2026-10-02T08:00:00Z'),
    documentDivers('dv2', 'attestation-vigilance-urssaf-2026.png', 'attestation', '2026-09-15T08:00:00Z'),
    documentDivers('dv3', 'export-releve-snir-2026-T2.csv', 'autre', '2026-07-10T08:00:00Z'),
  ],
  agent_conversations: [
    message(1, 'user', 'Qu’est-ce qui reste à faire sur ce dossier ?'),
    message(2, 'assistant', '4 justificatifs sont à valider et 2 mouvements bancaires à rapprocher. Le prélèvement du 15/09 de Télécom Plus (39,99 €) correspond à la pièce du 12/09 : même montant, 3 jours d’écart.', ['points_a_traiter', 'lister_pieces']),
    message(3, 'user', 'Il reste une pièce sans catégorie ?'),
    message(4, 'assistant', 'Oui, une seule : LogiSoins, 29,00 € le 18/08/2026. C’est un abonnement de logiciel : une catégorie « Logiciels et abonnements » conviendrait.', ['lister_pieces']),
  ],
  // L'adresse du compte, que `create-cabinet` et `create-team-member` posent sur sa ligne : l'équipe l'affiche (sans elle, « — »).
  cabinet_admins: CLIENT_DU_BANC ? [] : [{ user_id: 'u1', cabinet_id: 'cab1', role: MEMBRE_DU_BANC ? 'comptable' : 'comptable_en_chef', email: 'cabinet@exemple.fr' }],
  // Les assignations du membre de l'équipe (23Q2Q2Q1-Q1) ; aucune pour le chef, qui tient tous les dossiers du cabinet.
  dossier_assignations: MEMBRE_DU_BANC
    ? DOSSIERS_ASSIGNES_AU_MEMBRE.map((dossierId) => ({ id: `da-u1-${dossierId}`, dossier_id: dossierId, user_id: 'u1', created_at: '2026-01-05T09:00:00Z' }))
    : [],
  // Les accès du cabinet infirmier et leurs deux droits (espace client, étape P1) : l'onglet Accès montre leurs cases —
  // l'une cochée, et une adresse longue, qui éprouve la fiche repliée sur téléphone. En client, le compte du banc y a le
  // sien, sans droit ; AuthContext le trouve par son identifiant, l'onglet par le dossier.
  memberships: [
    { id: 'm1', user_id: 'u-claire', dossier_id: 'd1', role: 'client', email: 'claire.moreau@exemple.fr', droit_ventes: true, droit_banque: false, droit_caisse: false, droit_comptes: false, droit_achats: true, droit_frais: false, droit_documents: true, created_at: '2026-01-05T09:30:00Z' },
    { id: 'm2', user_id: 'u-secretariat', dossier_id: 'd1', role: 'client', email: 'secretariat.cabinet-moreau@exemple.fr', droit_ventes: false, droit_banque: false, droit_caisse: false, droit_comptes: false, created_at: '2026-02-10T09:30:00Z' },
    ...(CLIENT_DU_BANC && !CLIENT_DU_DOSSIER_BASCULE
      ? [{ id: 'm-u1', user_id: 'u1', dossier_id: 'd1', role: 'client', email: 'client@exemple.fr', droit_ventes: CAISSE_DU_CLIENT_DU_BANC && !PRATICIEN_DU_BANC, droit_banque: CAISSE_DU_CLIENT_DU_BANC, droit_caisse: CAISSE_DU_CLIENT_DU_BANC, droit_comptes: false, droit_achats: CLIENT_DOCUMENTS_DU_BANC, droit_frais: CLIENT_DOCUMENTS_DU_BANC, droit_documents: CLIENT_DOCUMENTS_DU_BANC, created_at: '2026-01-05T09:00:00Z' }]
      : []),
    ...(CLIENT_DU_BANC && CLIENT_DU_DOSSIER_BASCULE
      ? [{ id: 'm-u1-d12', user_id: 'u1', dossier_id: 'd12', role: 'client', email: 'client@exemple.fr', droit_ventes: true, droit_banque: true, droit_caisse: false, droit_comptes: false, created_at: '2026-01-05T09:00:00Z' }]
      : []),
    // Le titulaire de l'atelier (d7) : l'accès que l'onglet Factures du cabinet reconnaît comme « le client » (étape P4c).
    { id: 'm-bernard-d7', user_id: 'u-bernard', dossier_id: 'd7', role: 'client', email: 'bernard@atelier-exemple.fr', droit_ventes: true, droit_banque: false, droit_caisse: false, droit_comptes: false, created_at: '2026-01-06T09:00:00Z' },
    ...(CLIENT_DU_BANC && VENTES_DU_BANC && !CLIENT_DU_DOSSIER_BASCULE
      ? [{ id: 'm-u1-d7',
 user_id: 'u1', dossier_id: 'd7', role: 'client', email: 'client@exemple.fr', droit_ventes: true, droit_banque: VENTES_DU_BANC === 'banque', droit_caisse: false, droit_comptes: true, created_at: '2026-01-05T09:00:00Z' }]
      : []),
    // La titulaire du dossier basculé (d12), « Ventes » et « Banque » : l'onglet Banque la reconnaît comme « le client ».
    { id: 'm-clara-d12', user_id: 'u-clara', dossier_id: 'd12', role: 'client', email: 'clara.fontaine@exemple-fictif.fr', droit_ventes: true, droit_banque: true, droit_caisse: false, droit_comptes: false, created_at: '2026-01-07T09:00:00Z' },
    // Le client du dossier archivé (d11), qu'aucune autre visite ne montre : la page de l'équipe reçoit son adresse, longue, et la
    // fonction du banc le reconnaît à cet accès — elle refuse alors avec le marqueur de l'entrée à confirmer (23Q2Q2-Q1).
    { id: 'm-equipe-d11', user_id: 'u-equipe', dossier_id: 'd11', role: 'client', email: 'secretariat.de-la-societe-civile-de-moyens@example.test', droit_ventes: false, droit_banque: false, droit_caisse: false, droit_comptes: false, created_at: '2026-01-08T09:00:00Z' },
    // Le membre de l'équipe, client d'un dossier qui ne lui est pas assigné (23Q2Q2Q1-Q1).
    ...(MEMBRE_DU_BANC
      ? [{ id: 'm-u1-d3', user_id: 'u1', dossier_id: DOSSIER_DONT_LE_MEMBRE_EST_CLIENT, role: 'client', email: 'membre.client@example.test', droit_ventes: false, droit_banque: false, droit_caisse: false, droit_comptes: false, created_at: '2026-01-05T09:00:00Z' }]
      : []),
  // Les trois cases neuves (B1, `droit_achats`, `droit_frais`, `droit_documents`) : fausses par défaut, comme en base ; la case
  // « Dossier » (B6, `droit_dossier`) : vraie sur tous les accès, comme en production (la migration l'a posée vraie sur les existants).
  ].map((m) => ({ droit_achats: false, droit_frais: false, droit_documents: false, droit_dossier: true, ...m })),
  notes_internes: NOTES_INTERNES,
  // Les documents et les demandes du cabinet (B2), les achats du client (B4) et ses notes de frais (B7), du cabinet infirmier.
  documents_cabinet: DOCUMENTS_DU_CABINET_D1,
  lectures_documents: LECTURES_DES_DOCUMENTS_D1,
  demandes_cabinet: DEMANDES_DU_CABINET_D1,
  demandes_reponses: REPONSES_AUX_DEMANDES_D1,
  relances_demandes: RELANCES_DES_DEMANDES_D1,
  // L'e-mail de la relance (`relances_demandes.email_id` → `emails_envoyes`) : sans sa ligne, la sauvegarde du dossier dit un lien perdu.
  emails_envoyes: [{ id: 'em1', dossier_id: 'd1', type: 'relance_pieces', destinataire: 'claire.moreau@exemple.fr', objet: 'Relevé de la carte professionnelle d’octobre et de novembre 2026', facture_id: null, devis_id: null, resend_id: null, envoye_par: 'u-cabinet', created_at: '2026-11-27T08:30:00Z' }],
  paiements_declares: PAIEMENTS_DECLARES_D1,
  pieces_vues: PIECES_VUES_D1,
  notes_de_frais: NOTES_DE_FRAIS_DU_BANC,
  // « Mes comptes » (étape C4b) et la publication du cabinet (C4a) : les situations que le cabinet a publiées à l'atelier (d7), DERRIÈRE
  // `SITUATIONS_PUBLIEES_EXPORTEES` (le banc le lève : `BANC_DRAPEAUX`, voir vite.config.ts) — baissé, aucune lecture. Le contenu
  // est celui que `publier_situation` fige : des centimes entiers, la recette positive et la dépense négative, un poste au nom
  // long pour éprouver le passage à la ligne, la comparaison avec N−1 sur l'une, et un statut provisoire puis validé.
  situations_publiees: SITUATIONS_PUBLIEES_D7,
  // Les saisies du cabinet de la 2035 (étapes 2035S3 à S5), DERRIÈRE `SAISIES_2035_EXPORTEES` : celles du cabinet infirmier (d1), dont
  // une note annexe longue. Des centimes, des codes de la liste fermée de `lib/saisies2035.ts`.
  // Les cases CD et CG (conception 66), servies quand le banc lève `CASES_SCM_ET_ETABLISSEMENT_PREVUES` (BANC_DRAPEAUX) : la
  // quote-part de la société civile de moyens et un cinquième de frais d'établissement étalés — baissé, la base les refuserait.
  saisies_2035: CASES_SCM_ET_ETABLISSEMENT_PREVUES ? [...SAISIES_2035_D1,
    { id: 'sa-scm', dossier_id: 'd1', annee: 2026, code: 'CD', centimes: 312_480, note_annexe: null },
    { id: 'sa-etab', dossier_id: 'd1', annee: 2026, code: 'CG', centimes: 48_000, note_annexe: null },
  ] : SAISIES_2035_D1,
  // `dossier_du_cabinet` (LM1, en production depuis le 12/11/2026) : aucun dossier du banc n'est désigné.
  cabinets: [CABINET_NEUF_DU_BANC
    ? { id: 'cab1', nom: 'Cabinet Neuf Expertise', couleur_primaire: null, police_google_font: null, logo_storage_path: null, dossier_du_cabinet: null }
    : { id: 'cab1', nom: 'JD Consult', couleur_primaire: null, police_google_font: null, logo_storage_path: LOGO_DU_BANC ? 'cab1/logo.png' : null, dossier_du_cabinet: null }],
  // LES OPTIONS DU CABINET (OPT1, en production depuis le 19/11/2026) : le cabinet du banc a tout ouvert, comme les cabinets
  // existants le jour de la migration — sans elles, chaque visite tomberait au socle seul et perdrait ses onglets.
  options_des_cabinets: CABINET_NEUF_DU_BANC && !MODULES_DU_CABINET_NEUF_OUVERTS ? [] : MODULES_OPTIONNELS.map((module) => ({ cabinet_id: 'cab1', module, ouverte: true })),
  // Pour le membre de l'équipe, ce que `dossiers_select` lui rend : ses dossiers assignés, et celui dont il est client.
  dossiers: CABINET_NEUF_DU_BANC === 'vide' ? [] : CABINET_NEUF_DU_BANC === 'dossier-neuf' ? [DOSSIER_NEUF] : MEMBRE_DU_BANC
    ? dossiers.filter((d) => [...DOSSIERS_ASSIGNES_AU_MEMBRE, DOSSIER_DONT_LE_MEMBRE_EST_CLIENT].includes(String(d.id)))
    : dossiers,
  categories,
  // Les trois colonnes d'échéance de B4 (nulles, sauf trois achats du cabinet infirmier) et, pour la passe `client-documents`, les deux
  // dépôts du praticien (un reçu validé, un ticket à valider) que sa réponse et ses notes de frais citent.
  pieces: [...pieces, ...TVA_D7.pieces, ...ENGAGEMENT_D8.pieces, ...SOURCES_D9.pieces, ...SOURCES_D10.pieces, ...PIECES_EREPORTING, ...PIECES_D12]
    .map((p) => ({
      date_echeance: null, echeance_fixee_par: null, echeance_fixee_le: null,
      ...(ECHEANCES_DES_ACHATS_D1[String(p.id)] ?? {}),
      ...(CLIENT_DOCUMENTS_DU_BANC && (p.id === 'p7' || p.id === 'p8') ? { uploaded_by: 'u1' } : {}),
      ...p,
      ...(CLIENT_DOCUMENTS_DU_BANC && (p.id === 'p7' || p.id === 'p8') ? { uploaded_by: 'u1' } : {}),
    })),
  // Le journal des désignations (étape VF6c) : la base le rend sous `admin_du_dossier` de chaque ligne, ici le cabinet du banc
  // voit les deux dossiers.
  designations_des_pieces: JOURNAL_D12,
  ecritures_brouillon: [
    // L'ACQUISITION de l'ordinateur du cabinet, telle que la génération l'écrit (lib/ecritures.ts) : sa facture sur
    // le compte de sa nature, au TTC — le dossier est exonéré —, à sa date, son paiement n'étant pas rapproché. Le
    // fauteuil, acquis avant la reprise du dossier, n'en a pas : la balance reprise porte déjà sa valeur (`an2`).
    { ...ecriturePiece('ac1', 'p13', null, '2026-02-15', '218300', 'debit', 1200), libelle: 'Informatique Pro' },
    { ...ecriturePiece('ac2', 'p14', null, '2026-03-10', '218200', 'debit', 4200), libelle: 'Moto Services' },
    // Les forfaits 2026 du cadre 7 : celui de la Peugeot, au barème (8 400 km × 0,357 + 1 395 = 4 393,80 €) ; celui
    // du scooter, écrit sur 2 400 km quand le cadre 7 en porte désormais 2 600 — à réécrire, et la Checklist le
    // réclame. Le cyclomoteur n'en a pas encore : l'exercice en cours ne se réclame pas.
    ecritureForfait('fk1', 've2', 'Indemnités kilométriques 2026 — Peugeot 208', '625110', 'debit', 4393.8),
    ecritureForfait('fk2', 've2', 'Indemnités kilométriques 2026 — Peugeot 208', '108000', 'credit', 4393.8),
    ecritureForfait('fk3', 've3', 'Indemnités kilométriques 2026 — Scooter de tournée', '625110', 'debit', 1348.8),
    ecritureForfait('fk4', 've3', 'Indemnités kilométriques 2026 — Scooter de tournée', '108000', 'credit', 1348.8),
    // La dotation 2026 de l'ordinateur du cabinet, telle que `ecrire_dotation_amortissement` l'écrit : au
    // 31 décembre, sans pièce ni mouvement, le 681100 face au compte d'amortissement de sa nature.
    { ...ecritureReleve('am1', '', '2026-12-31', '681100', 'Dotation 2026 — Ordinateur du cabinet', 'debit', 351.11), ligne_bancaire_id: null, immobilisation_id: 'i-d1b' },
    { ...ecritureReleve('am2', '', '2026-12-31', '281830', 'Dotation 2026 — Ordinateur du cabinet', 'credit', 351.11), ligne_bancaire_id: null, immobilisation_id: 'i-d1b' },
    ...ENGAGEMENT_D8.ecritures,
    ...RELEVE_D7.ecritures,
    ...TVA_LIQUIDEE_D7.ecritures,
    ...COTISATIONS_D1.ecritures,
    ...ECRITURES_D9,
    ...ECRITURES_D10,
    ecritureReleve('r1', 'l8', '2026-08-20', '706000', 'VIR CPAM REMBOURSEMENTS AOUT', 'credit', 1850.4),
    ecritureReleve('r2', 'l8', '2026-08-20', '512000', 'VIR CPAM REMBOURSEMENTS AOUT', 'debit', 1850.4),
    ecritureReleve('r3', 'l9', '2026-08-31', '627000', 'FRAIS TENUE DE COMPTE', 'debit', 8.5),
    ecritureReleve('r4', 'l9', '2026-08-31', '512000', 'FRAIS TENUE DE COMPTE', 'credit', 8.5),
    ecritureReleve('r5', 'l13', '2026-09-25', '108000', 'VIR COMPTE PERSO SEPTEMBRE', 'debit', 1500),
    ecritureReleve('r6', 'l13', '2026-09-25', '512000', 'VIR COMPTE PERSO SEPTEMBRE', 'credit', 1500),
    // Le prêt véhicule (em1) : son déblocage au crédit du 164000, et sa première échéance découpée —
    // capital au 164000, intérêts au 661100, assurance au 616800.
    ecritureReleve('r7', 'l15', '2026-07-28', '164000', 'DEBLOCAGE PRET VEHICULE', 'credit', 15000),
    ecritureReleve('r8', 'l15', '2026-07-28', '512000', 'DEBLOCAGE PRET VEHICULE', 'debit', 15000),
    ecritureReleve('r9', 'l16', '2026-08-28', '164000', 'PRLV ECHEANCE PRET VEHICULE', 'debit', 291.01),
    ecritureReleve('r10', 'l16', '2026-08-28', '661100', 'PRLV ECHEANCE PRET VEHICULE', 'debit', 45),
    ecritureReleve('r11', 'l16', '2026-08-28', '616800', 'PRLV ECHEANCE PRET VEHICULE', 'debit', 12.5),
    ecritureReleve('r12', 'l16', '2026-08-28', '512000', 'PRLV ECHEANCE PRET VEHICULE', 'credit', 348.51),
    // Les deux mouvements ventilés : une ligne par part, puis la banque.
    ecritureReleve('r13', 'l18', '2026-09-16', '626000', 'PRLV SEPA FORFAIT MOBILE', 'debit', 42),
    ecritureReleve('r14', 'l18', '2026-09-16', '108000', 'PRLV SEPA FORFAIT MOBILE', 'debit', 18),
    ecritureReleve('r15', 'l18', '2026-09-16', '512000', 'PRLV SEPA FORFAIT MOBILE', 'credit', 60),
    ecritureReleve('r16', 'l19', '2026-09-19', '706000', 'REMISE CB SEPTEMBRE', 'credit', 490),
    ecritureReleve('r17', 'l19', '2026-09-19', '627000', 'REMISE CB SEPTEMBRE', 'debit', 4.7),
    ecritureReleve('r18', 'l19', '2026-09-19', '512000', 'REMISE CB SEPTEMBRE', 'debit', 485.3),
    // Les trois pièces du virement groupé l20 : chacune sa charge, datée au virement, et sa contrepartie.
    ecriturePiece('g1', 'p9', null, '2026-09-23', '606300', 'debit', 264),
    ecriturePiece('g2', 'p9', 'l20', '2026-09-23', '512000', 'credit', 264),
    ecriturePiece('g3', 'p10', null, '2026-09-23', '606300', 'debit', 132),
    ecriturePiece('g4', 'p10', 'l20', '2026-09-23', '512000', 'credit', 132),
    ecriturePiece('g5', 'p11', null, '2026-09-23', '606300', 'credit', 24),
    ecriturePiece('g6', 'p11', 'l20', '2026-09-23', '512000', 'debit', 24),
    // Les deux mouvements écrits sur un compte de bilan : le compte choisi face à la banque, dans le sens du mouvement.
    ecritureReleve('r31', 'l24', '2026-09-12', '580000', 'VIR VERS LIVRET PRO', 'debit', 3000),
    ecritureReleve('r32', 'l24', '2026-09-12', '512000', 'VIR VERS LIVRET PRO', 'credit', 3000),
    ecritureReleve('r33', 'l25', '2026-07-03', '275000', 'DEPOT DE GARANTIE BAIL CABINET', 'debit', 1300),
    ecritureReleve('r34', 'l25', '2026-07-03', '512000', 'DEPOT DE GARANTIE BAIL CABINET', 'credit', 1300),
    // Le versement d'espèces classé sur la caisse (étape C4) : la banque au débit, la caisse au crédit.
    ecritureReleve('r35', 'l27', '2026-08-25', '512000', 'VERSEMENT ESPECES AGENCE', 'debit', 150),
    ecritureReleve('r36', 'l27', '2026-08-25', '530000', 'VERSEMENT ESPECES AGENCE', 'credit', 150),
  ],
  // Les parts du virement groupé l20, signées comme le relevé : les deux factures en sortie, l'avoir en
  // entrée, déduit du paiement.
  reglements_groupes: [
    { id: 'rg1', dossier_id: 'd1', ligne_bancaire_id: 'l20', piece_id: 'p9', montant: -264, created_at: MAINTENANT },
    { id: 'rg2', dossier_id: 'd1', ligne_bancaire_id: 'l20', piece_id: 'p10', montant: -132, created_at: MAINTENANT },
    { id: 'rg3', dossier_id: 'd1', ligne_bancaire_id: 'l20', piece_id: 'p11', montant: 24, created_at: MAINTENANT },
  ],
  // Les parts des deux mouvements ventilés, signées comme le relevé.
  ventilations_bancaires: [
    { id: 'vb1', dossier_id: 'd1', ligne_bancaire_id: 'l18', categorie_id: 'c1', part_personnelle: false, montant: -42, taux_tva: null, created_at: MAINTENANT },
    { id: 'vb2', dossier_id: 'd1', ligne_bancaire_id: 'l18', categorie_id: null, part_personnelle: true, montant: -18, taux_tva: null, created_at: MAINTENANT },
    { id: 'vb3', dossier_id: 'd1', ligne_bancaire_id: 'l19', categorie_id: 'c9', part_personnelle: false, montant: 490, taux_tva: null, created_at: MAINTENANT },
    { id: 'vb4', dossier_id: 'd1', ligne_bancaire_id: 'l19', categorie_id: 'c10', part_personnelle: false, montant: -4.7, taux_tva: null, created_at: MAINTENANT },
    ...RELEVE_D7.ventilations,
  ],
  // Un prêt du cabinet infirmier, débloqué fin juillet : 15 000 € à 3,6 % sur 48 mois, soit 336,01 € par
  // mois, plus 12,50 € d'assurance. C'est lui qui fait paraître l'emprunt dans Financement, le découpage
  // d'une échéance dans la fiche d'un mouvement (l17, à rapprocher) et les intérêts dans la 2035.
  previsions_publiees: [previsionPubliee('pp1', 'd1', 1_877_669), previsionPubliee('pp7', 'd7', 2_450_000)],
  emprunts: [{
    id: 'em1', dossier_id: 'd1', nom: 'Prêt véhicule', organisme_preteur: 'Banque Régionale', capital_initial: 15000,
    taux_annuel: 3.6, date_debut: '2026-07-28', duree_mois: 48, created_at: MAINTENANT,
  }],
  // L'ordinateur du dossier d7 est immobilisé : sa TVA va en ligne 19 de la CA3, pas en 20. Sans nature,
  // sa dotation ne se compose pas, et le registre le dit.
  //
  // Les biens du cabinet infirmier (lib/amortissements.ts) : le fauteuil de soins, mis en service le 1er
  // janvier 2022 et amorti sur dix ans — 1 280 € jusqu'à fin 2025, ceux de la balance reprise —, dont la
  // dotation 2026 (320 €) reste à écrire ; et un ordinateur acheté le 15 février 2026, dont la dotation 2026
  // (351,11 €, prorata temporis) est déjà écrite.
  //
  // L'écran de studio de la société en engagement (d8), mis en service le 1er septembre 2025 : sa dotation
  // 2025 (266,67 €) manque, et la Checklist la réclame.
  immobilisations: [
    {
      id: 'i-d7', dossier_id: 'd7', piece_id: 'a2', nature_id: null, libelle: 'Ordinateur portable', valeur: 1500,
      date_acquisition: '2026-06-18', date_mise_en_service: null, duree_annees: 3, created_at: MAINTENANT,
    },
    {
      id: 'i-d1', dossier_id: 'd1', piece_id: 'p12', nature_id: 'n2', libelle: 'Fauteuil de soins', valeur: 3200,
      date_acquisition: '2021-12-20', date_mise_en_service: '2022-01-01', duree_annees: 10, created_at: MAINTENANT,
    },
    {
      id: 'i-d1b', dossier_id: 'd1', piece_id: 'p13', nature_id: 'n1', libelle: 'Ordinateur du cabinet', valeur: 1200,
      date_acquisition: '2026-02-15', date_mise_en_service: null, duree_annees: 3, created_at: MAINTENANT,
    },
    {
      id: 'i-d1c', dossier_id: 'd1', piece_id: 'p14', nature_id: 'n3', libelle: 'Scooter de tournée', valeur: 4200,
      date_acquisition: '2026-03-10', date_mise_en_service: null, duree_annees: 5, created_at: MAINTENANT,
    },
    {
      id: 'i-d8', dossier_id: 'd8', piece_id: 'e4', nature_id: 'n1', libelle: 'Écran de studio', valeur: 2400,
      date_acquisition: '2025-09-01', date_mise_en_service: null, duree_annees: 3, created_at: MAINTENANT,
    },
    ...SOURCES_D9.immobilisations,
  ],
  natures_immobilisation: natures,
  // Le CADRE 7 du cabinet infirmier : la Peugeot en 2025 — avant la reprise du dossier, son forfait est dans les
  // comptes repris — et en 2026, écrit ; le scooter de tournée, à réécrire ; un cyclomoteur, à écrire.
  vehicules: [
    vehicule('ve1', 2025, 'Peugeot 208', 'voiture', 5, 'thermique', 'diesel', 11200),
    vehicule('ve2', 2026, 'Peugeot 208', 'voiture', 5, 'thermique', 'diesel', 8400),
    vehicule('ve3', 2026, 'Scooter de tournée', 'moto', 3, 'electrique', null, 2600, true),
    vehicule('ve4', 2026, null, 'cyclomoteur', 0, 'thermique', 'super_sans_plomb', 1200),
    ...SOURCES_D9.vehicules,
  ],
  // Les déclarations du premier et du deuxième trimestre, déposées (voir `DECLARATIONS_D7`) : l'historique de
  // l'onglet TVA les compare au calcul et dit la seconde payée.
  declarations_tva: TVA_LIQUIDEE_D7.declarations,
  // Le texte « lu » de la seule pièce sans catégorie : c'est ce qui fait offrir « Proposer une
  // catégorie » dans sa fiche. Écrit ici, fictif comme le reste.
  piece_textes_ocr: [{
    id: 't8', dossier_id: 'd1', piece_id: 'p8', document_id: null,
    texte: 'LOGISOINS SAS\nFacture n° 2026-0818\nAbonnement mensuel LogiSoins Premium — gestion des tournées et télétransmission\nTotal TTC 29,00 €',
  }, {
    // Le texte « lu » de la prestation du studio établi au Portugal (p19) : signaux et propositions de sa fiche.
    id: 't19', dossier_id: 'd1', piece_id: 'p19', document_id: null,
    texte: 'STUDIO LUMIÈRE LISBOA LDA\nVAT PT 123 456 789\nInvoice number: FT-2026/118\nReportage photographique — septembre 2026\n'
      + 'VAT reverse charge — Article 196 of Directive 2006/112/EC\nTotal EUR 250.00',
  }],
  pieces_hors_de_france: [...FICHES_HORS_DE_FRANCE, ...EREPORTING_D7.fiches],
  pieces_hors_de_france_taux: [...TAUX_HORS_DE_FRANCE, ...EREPORTING_D7.taux],
  // L'e-reporting de l'atelier (étape e5c, voir `EREPORTING_D7`).
  regimes_ereporting: EREPORTING_D7.regimes,
  pieces_ecartees_ereporting: EREPORTING_D7.ecarts,
  declarations_ereporting: EREPORTING_D7.declarations,
  declarations_ereporting_sources: EREPORTING_D7.sources,
  // Le volet social de l'exercice que Clôture affiche, déjà saisi : c'est ce qui fait paraître les
  // rubriques et l'estimation des cotisations dans les captures, au lieu d'un formulaire vide.
  volet_social_pamc: [{
    id: 'vs1', dossier_id: 'd1', annee: 2026, profession: 'auxiliaire_medical', remplacant: false,
    recettes_brutes: 64_000, honoraires_conventionnes: 61_500, depassements: 0, recettes_structures: null,
  }, {
    // Une profession libérale relevant de la CIPAV (ligne 27.1, RET-Q1), sur le dossier basculé : ni rubrique du SNIR,
    // la retraite recouvrée par l'Urssaf.
    id: 'vs12', dossier_id: 'd12', annee: 2026, profession: 'liberal_cipav', remplacant: false,
    recettes_brutes: 58_000, honoraires_conventionnes: null, depassements: null, recettes_structures: null,
  }],
  // Les règles d'affectation du cabinet infirmier (lib/reglesAffectation.ts) : trois mouvements
  // proposés sur deux catégories, et un prélèvement « telecom » que la règle reconnaît mais que le lot
  // écarte — sa facture (p1, du même montant) attend d'être rapprochée.
  regles_affectation_bancaire: [
    { id: 'ra1', dossier_id: 'd1', motif: 'cpam', sens: 'encaissement', categorie_id: 'c9', taux_tva: null, created_at: MAINTENANT },
    { id: 'ra2', dossier_id: 'd1', motif: 'frais', sens: 'decaissement', categorie_id: 'c10', taux_tva: null, created_at: MAINTENANT },
    { id: 'ra3', dossier_id: 'd1', motif: 'telecom', sens: 'decaissement', categorie_id: 'c1', taux_tva: null, created_at: MAINTENANT },
    // Le dossier basculé (d12, étape VF5a2) : une règle range les frais de tenue de compte, et une autre désigne le virement
    // réservé à l'encaissement de F2026-0022 — que la carte du lot dit écarté, avec les mots de la garde.
    { id: 'ra4', dossier_id: 'd12', motif: 'frais tenue', sens: 'decaissement', categorie_id: 'c10', taux_tva: null, created_at: MAINTENANT },
    { id: 'ra5', dossier_id: 'd12', motif: 'horizon', sens: 'encaissement', categorie_id: 'c9', taux_tva: 20, created_at: MAINTENANT },
  ],
  lignes_bancaires: [
    // Le mode de règlement posé (EXP58-Q1) : la fiche de ce mouvement le dit sous « Mode de règlement ».
    { ...ligne('l1', '2026-09-15', 'PRLV SEPA TELECOM PLUS', -39.99, 'non_rapprochee', null), mode_reglement: 'Prélèvement' },
    ligne('l2', '2026-09-11', 'CB PHARMA DISTRIB SUD', -186.4, 'non_rapprochee', null),
    ligne('l3', '2026-09-08', 'VIR CPAM TIERS PAYANT', 2418.6, 'non_rapprochee', null),
    ligne('l4', '2026-09-06', 'PRLV ENERGIE SERVICES', -84.2, 'rapprochee', 'p3'),
    ligne('l5', '2026-09-03', 'PRLV ASSURANCE PRO SANTE', -312, 'rapprochee', 'p4'),
    ligne('l6', '2026-09-01', 'PRLV SCI LES TILLEULS', -650, 'rapprochee', 'p6'),
    // Face à une pièce VALIDÉE (p7) : c'est la seule forme d'une « Pièce proposée » dans le panneau
    // d'un mouvement, une proposition ne portant que sur ce que le cabinet a relu.
    ligne('l7', '2026-08-24', 'CB PAPETERIE MODERNE', -27.35, 'non_rapprochee', null),
    // Deux mouvements AFFECTÉS sans justificatif : un virement de l'Assurance maladie en recette — pour
    // une infirmière, l'essentiel du chiffre d'affaires —, et des frais de tenue de compte.
    ligne('l8', '2026-08-20', 'VIR CPAM REMBOURSEMENTS AOUT', 1850.4, 'rapprochee', null, 'c9'),
    ligne('l9', '2026-08-31', 'FRAIS TENUE DE COMPTE', -8.5, 'rapprochee', null, 'c10'),
    // Deux mouvements à traiter que les règles d'affectation reconnaissent (voir
    // `regles_affectation_bancaire`) : la carte « Affectations proposées » les montre avec l3.
    ligne('l10', '2026-09-22', 'VIR CPAM TIERS PAYANT SEPT', 1375.2, 'non_rapprochee', null),
    ligne('l11', '2026-09-30', 'FRAIS OPPOSITION CHEQUE', -15, 'non_rapprochee', null),
    // Un acompte au garage : la facture (p5, 245,60 €) attend, d'un autre montant. Aucune paire « sans
    // doute », mais la fiche du mouvement avertit qu'un justificatif de ce tiers n'est rapproché de rien.
    ligne('l12', '2026-09-18', 'PRLV SEPA GARAGE DU CENTRE', -120, 'non_rapprochee', null),
    // Deux VIREMENTS PERSONNELS (lib/virementPersonnel.ts) : celui de septembre, écrit sur le compte de
    // l'exploitant ; celui de juillet, classé avant que ce classement s'écrive — sans écriture, l'onglet
    // Virements le montre et propose de l'écrire, et la Checklist le compte.
    { ...ligne('l13', '2026-09-25', 'VIR COMPTE PERSO SEPTEMBRE', -1500, 'ignoree', null), prelevement_personnel: true },
    { ...ligne('l14', '2026-07-25', 'VIR COMPTE PERSO JUILLET', -1200, 'ignoree', null), prelevement_personnel: true },
    // Le prêt véhicule : son déblocage et sa première échéance rapprochés, la deuxième à rapprocher — sa
    // fiche propose l'échéance n° 2 et son découpage (44,13 € d'intérêts, 12,50 € d'assurance).
    mouvementEmprunt('l15', '2026-07-28', 'DEBLOCAGE PRET VEHICULE', 15000, null, 0, 0),
    mouvementEmprunt('l16', '2026-08-28', 'PRLV ECHEANCE PRET VEHICULE', -348.51, 1, 45, 12.5),
    ligne('l17', '2026-09-28', 'PRLV ECHEANCE PRET VEHICULE', -348.51, 'non_rapprochee', null),
    // LA CAISSE (étape C4) : un versement d'espèces déjà classé sur le compte de la caisse, et un autre à traiter dont la fiche
    // propose « Versement d'espèces » avec le solde de la caisse ce jour-là.
    { ...ligne('l27', '2026-08-25', 'VERSEMENT ESPECES AGENCE', 150, 'rapprochee', null), compte_bilan: '530000' },
    ligne('l28', '2026-09-26', 'VERSEMENT ESPECES GUICHET', 90, 'non_rapprochee', null),
    // Deux mouvements VENTILÉS sur plusieurs comptes (lib/ventilationBanque.ts) : un forfait mobile payé
    // depuis le compte pro, professionnel pour 42 € et personnel pour 18 € ; et une remise de carte dont
    // la banque a retenu sa commission — 490 € d'honoraires, 4,70 € de frais, 485,30 € versés. Leurs
    // parts sont dans `ventilations_bancaires`, leurs écritures au brouillon.
    { ...ligne('l18', '2026-09-16', 'PRLV SEPA FORFAIT MOBILE', -60, 'rapprochee', null), ventilee: true },
    { ...ligne('l19', '2026-09-19', 'REMISE CB SEPTEMBRE', 485.3, 'rapprochee', null), ventilee: true },
    // Un VIREMENT qui règle plusieurs pièces (lib/reglementGroupe.ts) : deux factures d'un fournisseur, moins
    // l'avoir qu'il a consenti. Ses parts sont dans `reglements_groupes`, ses écritures au brouillon.
    { ...ligne('l20', '2026-09-23', 'VIR SEPA MEDICAL EQUIPEMENT PRO FACTURES AOUT SEPT', -372, 'rapprochee', null), reglement_groupe: true },
    // Deux mouvements ÉCRITS SUR UN COMPTE DE BILAN (lib/compteDeBilan.ts) : un virement vers le livret d'épargne du
    // cabinet, au 580000, et le dépôt de garantie versé pour le bail du cabinet, au 275000 — ni charge ni recette.
    { ...ligne('l24', '2026-09-12', 'VIR VERS LIVRET PRO', -3000, 'rapprochee', null), compte_bilan: '580000' },
    { ...ligne('l25', '2026-07-03', 'DEPOT DE GARANTIE BAIL CABINET', -1300, 'rapprochee', null), compte_bilan: '275000' },
    // Un mouvement IGNORÉ : le virement de la CPAM du 8 septembre, importé une seconde fois — un doublon, qui le reste. La
    // Checklist le compte parmi les mouvements absents du FEC, avec son montant.
    ligne('l26', '2026-09-08', 'VIR CPAM TIERS PAYANT', 2418.6, 'ignoree', null),
    ...COTISATIONS_D1.lignes,
    ...TVA_D7.lignes,
    ...RELEVE_D7.lignes,
    ...TVA_LIQUIDEE_D7.lignes,
    ...ENGAGEMENT_D8.lignes,
    ...SOURCES_D9.lignes,
    ...SOURCES_D10.lignes,
    ...BANQUE_DU_CLIENT_D7.lignes,
    ...RELEVE_D12,
  ],
  justificatifs_proposes: [...BANQUE_DU_CLIENT_D7.propositions, ...ENVOIS_DU_CLIENT_D1.propositions],
  precisions_mouvements: [...BANQUE_DU_CLIENT_D7.precisions, ...ENVOIS_DU_CLIENT_D1.precisions],
  controles_releves_bancaires: BANQUE_DU_CLIENT_D7.controles,
  cotisations_declarees: [...COTISATIONS_D1.echeances, ...SOURCES_D9.cotisations],
  // L'exercice 2025 de la kinésithérapeute, validé : ce qu'il garde, et sa 2035 telle qu'elle a été validée.
  exercices_valides: [VALIDATION_D9.valide],
  // Et l'ouverture de son exercice 2026, que cette validation a écrite.
  soldes_reportes: VALIDATION_D9.reportes,
  lettrages_manuels: ENGAGEMENT_D8.lettrages,
  // Les factures émises du cabinet infirmier, leurs lignes, leurs transmissions et l'historique de Super PDP (voir
  // `FACTURES_D1`), puis celle, jamais transmise, de l'atelier de conseil (`FACTURES_D7`, sans transmission ni événement) :
  // typées sur l'application, rendues au faux client en lignes nues.
  // Puis F2026-0008, acceptée par la plateforme de l'atelier, et la déclaration de ses encaissements (étape d4).
  // Puis F2026-0009, refusée par l'acheteur sur la plateforme du client, et les statuts lus de l'atelier (étape d7).
  // LES DEVIS DU CABINET INFIRMIER (étape P6b), lus seulement quand le banc lève `DEVIS_EXPORTES` (BANC_DRAPEAUX, vite.config.ts) :
  // D2026-0001, émis, de trente lignes — de quoi paginer le devis imprimé (impressionDevis.mjs) —, et un brouillon. Fictifs.
  devis: [
    { numero: 'D2026-0001', statut: 'emis', id: 'dv-banc-1', lignes: 30, emetteur: true },
    { numero: null, statut: 'brouillon', id: 'dv-banc-2', lignes: 2, emetteur: false },
  ].map(({ numero, statut, id, lignes, emetteur }) => {
    const detail = Array.from({ length: lignes }, (_, n) => ({
      designation: `Séance de soins fictive n° ${n + 1}, au cabinet ou à domicile selon la prescription`,
      quantite: 1 + (n % 3), prix_unitaire_ht: 45.5, taux_tva: 0,
    }))
    const ht = Math.round(detail.reduce((s, l) => s + l.quantite * l.prix_unitaire_ht, 0) * 100) / 100
    return {
      id, dossier_id: 'd1', numero, statut, date_emission: '2026-10-20', date_validite: '2026-11-20', objet: 'Soins fictifs du quatrième trimestre',
      tiers_nom: 'Résidence Fictive des Tilleuls', tiers_adresse: '4 allée Fictive\n75012 Paris', tiers_siret: '98765432100012', tiers_email: null,
      type_client: 'entreprise', tiers_siren: '987654321', tiers_adresse_electronique: null, code_service: null, numero_engagement: 'BC-2026-118',
      nature_operation: 'services', date_prestation: null, periode_debut: '2026-10-01', periode_fin: '2026-12-31',
      livraison_adresse: null, livraison_code_postal: null, livraison_ville: null, livraison_pays: null,
      lignes: detail, montant_ht: ht, montant_tva: 0, montant_ttc: ht,
      conditions: 'Paiement à réception de la facture, par virement.', mentions_legales: 'TVA non applicable, art. 261, 4, 1° du CGI.',
      notes: 'Note partagée fictive, jamais imprimée.',
      emetteur_nom: emetteur ? 'Cabinet infirmier fictif' : null, emetteur_siret: emetteur ? '12345678200010' : null,
      emetteur_adresse: emetteur ? '1 rue Fictive\n75001 Paris' : null,
      cree_par: 'u1', cree_le: '2026-10-20T08:00:00Z', emis_par: emetteur ? 'u1' : null, emis_le: emetteur ? '2026-10-20T08:05:00Z' : null,
      reponse: null, date_reponse: null, decide_par: null, decide_le: null,
    }
  }),
  devis_factures: [],
  factures_emises: [FACTURE_FIGEE_D1, ...FACTURES_D1, ...FACTURES_D7, FACTURE_REMISEE, BROUILLON_REMISE, FACTURE_F8, FACTURE_F9, ...(SANS_FACTURE_2027 ? [] : [FACTURE_E1]), ...FACTURES_D12].map((f) => ({ ...f })),
  facture_lignes: [
    ...LIGNES_FIGEES_D1, ...LIGNES_DES_FACTURES_D1, ...LIGNES_DES_FACTURES_D7, ...LIGNES_DES_REMISES, ...LIGNES_DE_F8, ...LIGNES_DE_F9, ...(SANS_FACTURE_2027 ? [] : lignesDeFacture(ER.V1, LIGNES_E1)),
    ...LIGNES_DES_FACTURES_D12,
    // Depuis le 10/12/2026 (RL2, `remises_des_lignes` en production), l'écran lit la remise de chaque ligne et se ferme devant une
    // colonne absente : seules les lignes de `LIGNES_DES_REMISES` sont remisées, la colonne est posée nulle sur les autres.
  ].map((l) => ({ remise_centimes: null, remise_motif: null, ...l })),
  statuts_factures_recus: STATUTS_D7.map((s) => ({ ...s })),
  transmissions_factures: [...TRANSMISSIONS_D1, ...TRANSMISSIONS_D7].map((t) => ({ ...t })),
  facture_superpdp_events: EVENEMENTS_SUPERPDP_D1.map((e) => ({ ...e })),
  encaissements_factures: [...ENCAISSEMENTS_D7, ...ENCAISSEMENTS_F8, ...(SANS_FACTURE_2027 ? [] : [ENCAISSEMENT_E1]), ENCAISSEMENT_A3, ...ENCAISSEMENTS_D12].map((e) => ({ ...e })),
  encaissements_factures_taux: [...PARTS_D7, ...PARTS_F8, ...(SANS_FACTURE_2027 ? [] : [PART_E1]), PART_A3, ...PARTS_D12].map((p) => ({ ...p })),
  transmissions_encaissements: [...DECLARATIONS_ENCAISSEMENTS_D7, ...DECLARATIONS_D12].map((d) => ({ ...d })),

  dossier_permanent: DOSSIER_PERMANENT_D9.map((e) => ({ ...e })),
  // Les pièces jointes que la réception par e-mail a écartées pour le cabinet infirmier (ligne 22.7) : un format refusé et
  // une pièce trop lourde, à signaler en tête de l'onglet Justificatifs, et une déjà vue, dans l'historique replié. Des
  // poids et des instants fictifs, aucun nom — la table n'en garde pas.
  pieces_jointes_ecartees: [
    { id: 'pje-1', dossier_id: 'd1', recue_le: '2026-09-24T07:42:00Z', raison: 'format', octets: 48_312, empreinte: '1'.repeat(64), vue_le: null, vue_par: null },
    { id: 'pje-2', dossier_id: 'd1', recue_le: '2026-09-22T15:05:00Z', raison: 'taille', octets: 27_403_212, empreinte: '2'.repeat(64), vue_le: null, vue_par: null },
    { id: 'pje-3', dossier_id: 'd1', recue_le: '2026-09-02T09:10:00Z', raison: 'format', octets: 3_871, empreinte: '3'.repeat(64), vue_le: '2026-09-03T08:00:00Z', vue_par: 'u1' },
    // Puis un dépôt qui a échoué avant toute lecture (ligne 22.8) : sa raison, et aucun poids — rien n'a été lu.
    { id: 'pje-4', dossier_id: 'd1', recue_le: '2026-09-25T10:15:00Z', raison: 'depot', octets: null, empreinte: '4'.repeat(64), vue_le: null, vue_par: null },
    // Puis une pièce jointe arrivée vide (ligne 22.91) : sa raison, et son poids de zéro.
    { id: 'pje-5', dossier_id: 'd1', recue_le: '2026-09-25T16:40:00Z', raison: 'vide', octets: 0, empreinte: '5'.repeat(64), vue_le: null, vue_par: null },
    // Et pour l'atelier (d7), la société du client du banc (ligne 22.9) : « Mes pièces » les dit à son client — un format
    // refusé, un dépôt échoué avant toute lecture, reçu à 23 h 30 en temps universel (le lendemain à Paris), une pièce
    // jointe arrivée vide, déjà vue par le cabinet (la marque ne change rien pour le client). Fictifs, aucun nom.
    { id: 'pje-6', dossier_id: 'd7', recue_le: '2026-10-08T07:40:00Z', raison: 'format', octets: 6_112, empreinte: '6'.repeat(64), vue_le: null, vue_par: null },
    { id: 'pje-7', dossier_id: 'd7', recue_le: '2026-10-02T23:30:00Z', raison: 'depot', octets: null, empreinte: '7'.repeat(64), vue_le: null, vue_par: null },
    { id: 'pje-8', dossier_id: 'd7', recue_le: '2026-09-29T08:05:00Z', raison: 'vide', octets: 0, empreinte: '8'.repeat(64), vue_le: '2026-09-30T08:00:00Z', vue_par: 'u1' },
  ],
  // L'adresse de réception des factures électroniques (espace client, étape A6b1) : voir ADRESSES_RECEPTION_DU_BANC.
  adresses_reception: ADRESSES_RECEPTION_DU_BANC.map((a) => ({ ...a })),
  // Le catalogue d'articles de l'atelier (espace client, étape A2a) : voir ARTICLES_D7.
  articles: ARTICLES_D7.map((a) => ({ ...a })),
  // Le fichier des clients (espace client, étape A4b1) : voir CONTACTS_DU_BANC. Chaque fiche porte le code que la base lui pose
  // (EXP58-Q2, `codes_des_clients`, en production depuis le 25/11/2026) : « C » et cinq chiffres, au rang de sa création dans son
  // dossier (le compteur de `contacts_numerotation`).
  contacts: CONTACTS_DU_BANC.map((c, i) => ({
    ...c, code_client: `C${String(CONTACTS_DU_BANC.slice(0, i + 1).filter((d) => d.dossier_id === c.dossier_id).length).padStart(5, '0')}`,
  })),
  // Les paramètres de facturation (espace client, étape A5b1) : voir PARAMETRES_DU_BANC.
  parametres_facturation: PARAMETRES_DU_BANC.map((v) => ({ ...v })),
  // LES TABLES DES MIGRATIONS PRÉPARÉES DU 04/12/2026, lues seulement quand le banc lève leur drapeau (BANC_DRAPEAUX ; baissé,
  // aucune lecture ne part). La sortie du scooter de tournée du cabinet infirmier, cédé en septembre (conception 63).
  sorties_d_immobilisations: [{
    id: 'so-d1c', dossier_id: 'd1', immobilisation_id: 'i-d1c', nature: 'cession', date_sortie: '2026-09-12', prix: 3500,
    quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [],
    deduits_du_cumul_repris: null, exoneration_numerateur: null, exoneration_denominateur: null, modifiee_le: '2026-09-15T10:00:00Z',
  }],
  // Une berline en location longue durée de l'atelier, aux frais réels en 2026 (conception 65) : l'atelier ne tient aucun
  // véhicule au barème, et le loyer au-delà du plafond se réintègre en CC.
  vehicules_au_reel: [{
    id: 'vr-d7', dossier_id: 'd7', annee: 2026, immobilisation_id: null, libelle: 'Berline en location longue durée', genre: 'voiture_particuliere',
    norme_co2: 'wltp', co2: 152, premiere_mise_en_circulation: '2025-03-01', part_pro_numerateur: 4, part_pro_denominateur: 5,
    loyer_non_deductible: 1840.5, loyers_de_l_annee: null, location_debut: '2026-01-01', location_fin: '2026-12-31', modifiee_le: '2026-02-03T09:00:00Z',
  }],
  // Les déductions du médecin de la généraliste du banc (d13, servie sous le drapeau seulement, conception 67).
  deductions_du_medecin: [{
    id: 'dm-d13', dossier_id: 'd13', annee: 2026, secteur: 'secteur_1', categorie: 'omnipraticien', option_2_pourcent: true,
    option_2_pourcent_saisie_le: '2026-02-10T09:00:00Z', honoraires_conventionnels_centimes: 9_850_000,
    depot_de_la_2035: 'pas_encore_deposee', modifiee_le: '2026-02-10T09:00:00Z',
  }],
  // Le journal des exports vers un logiciel (EXP-Q3 (A)) : un export ACD du cabinet infirmier, janvier à juin 2026.
  exports_vers_un_logiciel: [{
    id: 'ex-d1', dossier_id: 'd1', logiciel: 'acd', annee: 2026, du: '2026-01-01', au: '2026-06-30', sans_a_nouveaux: false,
    nb_ecritures: 42, nb_lignes: 96, empreinte_du_fichier: 'a1'.repeat(32), empreinte_des_lignes: 'b2'.repeat(32),
    exporte_par: 'u1', exporte_le: '2026-07-03T14:02:00Z',
  }],
}

// La pièce validée de la généraliste (d13), sous le même drapeau que son dossier : sa Clôture a une 2035 de 2026.
if (DEDUCTIONS_DU_MEDECIN_PREVUES) TABLES.pieces.push(pieceDe('d13', 'm1', '2026-03-04', 'Fournitures Médicales Rhône', 180, 'c2'))

// LES PIÈCES « AUTRE » DU CABINET INFIRMIER (86.90D, un dossier de santé), sous les drapeaux qu'elles éprouvent (24/12/2026) : un nom
// de patient FICTIF porté en tiers, que l'écran ne doit plus écrire. Sous `TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU`, une pièce payée
// par le relevé (« Générer » l'écrit « Pièce du 14/09/2026 ») et une autre que son mouvement attend (« Associer » dans Banque) ; sous
// `REFUS_DES_PIECES_AUTRES_EN_SANTE`, une pièce à valider sans catégorie, dont la fiche n'offre plus « Proposer une catégorie ».
// Baissés, rien de plus : les autres visites mesurent le banc d'hier.
if (TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU) {
  TABLES.pieces.push(
    { ...piece('pa1', '2026-09-14', 'Mme Lucie Garnier', 45, 0, 'c2', 'validee'), type_piece: 'autre', nom_fichier: 'remboursement-lucie-garnier.pdf' },
    { ...piece('pa2', '2026-09-20', 'M. Hugo Lefèvre', 30, 0, 'c2', 'validee'), type_piece: 'autre', nom_fichier: 'avoir-hugo-lefevre.pdf' },
  )
  TABLES.lignes_bancaires.push(
    ligne('la1', '2026-09-15', 'VIR REMBOURSEMENT PATIENT', -45, 'rapprochee', 'pa1'),
    ligne('la2', '2026-09-21', 'VIR AVOIR PATIENT', -30, 'non_rapprochee', null),
  )
}
// Sous `PACK_SANS_NOM_DE_PATIENT_PREVU`, une vente validée de septembre dont le chemin sort du dossier (le pack la dit manquante,
// sous le nom qu'il bâtit) et une pièce « autre » validée sans date (le pack la cite parmi les pièces sans date) : l'onglet Packs
// les nomme à l'écran, « Recette » et « Pièce », jamais le patient ni le nom du fichier déposé.
if (PACK_SANS_NOM_DE_PATIENT_PREVU) {
  TABLES.pieces.push(
    { ...piece('pk1', '2026-09-16', 'Mme Jeanne Patiente', 64, 0, 'c9', 'validee'), type_piece: 'vente', storage_path: 'd7/pk1.pdf', nom_fichier: 'facture-jeanne-patiente.pdf' },
    { ...piece('pk2', '2026-09-16', 'M. Paul Patient', 25, 0, 'c2', 'validee'), type_piece: 'autre', date_piece: null, nom_fichier: 'note-paul-patient.pdf' },
  )
}
if (REFUS_DES_PIECES_AUTRES_EN_SANTE) {
  TABLES.pieces.push({ ...piece('pa3', '2026-09-24', 'Mme Anaïs Robin', 18, 0, null, 'a_valider'), type_piece: 'autre', nom_fichier: 'attestation-anais-robin.pdf' })
}

// L'année de charge, chargée sous son seul levier : sans lui, le module n'est pas même importé.
if (CHARGE_DU_BANC) {
  const charge = await import('./chargeDuBanc')
  charge.ajouterLAnneeDeCharge(TABLES, CLIENT_DU_BANC)
  comptesDeCharge = charge.COMPTES_DE_CHARGE
  dossierDeCharge = charge.DOSSIER_DE_CHARGE
}

// Le dossier de démonstration, chargé sous son seul levier : il tient son compte bancaire à lui, comme le dossier de charge.
if (DEMONSTRATION_DU_BANC && !CHARGE_DU_BANC) {
  const demonstration = await import('./demonstrationDuBanc')
  const chargee = await demonstration.ajouterLaDemonstration(TABLES, CLIENT_DU_BANC)
  comptesDeCharge = chargee.comptes
  dossierDeCharge = chargee.dossier
}

// LA PART PERSONNELLE D'UNE PIÈCE (conception 64), le banc levant `PART_NON_DEDUCTIBLE_PREVUE` : chaque pièce porte ses colonnes
// (nulles), sans quoi les moteurs, le drapeau levé, se tairaient (« pièces lues sans la colonne ») — celles des leviers de charge,
// de démonstration et du lot 51 comprises, d'où la fonction et sa place après eux ; l'abonnement téléphonique du cabinet infirmier
// (p1) a sa part d'usage personnel, 30 % (7/10 professionnels : 27,99 € déductibles, 12,00 € personnels).
function avecLesColonnesDeLaPart(p: Ligne): Ligne {
  if (!PART_NON_DEDUCTIBLE_PREVUE) return p
  return {
    part_personnelle_raison: null, part_personnelle_centimes: null, repas_nombre: null, repas_valeur_domicile_centimes: null,
    repas_limite_centimes: null, usage_pro_numerateur: null, usage_pro_denominateur: null, part_personnelle_posee_par: null,
    part_personnelle_posee_le: null, ...p,
    ...(p.id === 'p1' ? {
      part_personnelle_raison: 'usage_mixte', part_personnelle_centimes: 1200, usage_pro_numerateur: 7, usage_pro_denominateur: 10,
      part_personnelle_posee_par: 'u1', part_personnelle_posee_le: '2026-09-14T09:00:00Z',
    } : {}),
  }
}
if (PART_NON_DEDUCTIBLE_PREVUE) TABLES.pieces = TABLES.pieces.map(avecLesColonnesDeLaPart)


// La connexion bancaire (ligne 24) : une banque du BAC À SABLE connectée au cabinet infirmier, son compte
// choisi parmi deux, et une récupération qui rend des mouvements FICTIFS — dont un déjà dans le relevé
// importé en fichier (l11), pour que l'aperçu dise ce qu'il écarte, et un libellé LONG, pour éprouver le
// passage à la ligne du tableau. Les autres dossiers n'ont pas de banque connectée : ils montrent
// « Connecter une banque », puis la liste que rend `banques`.
const CONNEXION_D1 = {
  banque_nom: 'Mock ASPSP', banque_pays: 'FI', type_acces: 'personal', environnement: 'SANDBOX', etat: 'active',
  valide_jusqu_au: '2027-03-20T10:00:00+00:00', derniere_recuperation: '2026-09-20T08:30:00+00:00',
  created_at: '2026-09-20T08:00:00+00:00', compte_empreinte: 'emp-courant',
  comptes: [
    { empreinte: 'emp-courant', nom: 'Compte professionnel', devise: 'EUR', iban_fin: '4821', mouvements_lisibles: true },
    { empreinte: 'emp-livret', nom: 'Livret professionnel', devise: 'EUR', iban_fin: '7730', mouvements_lisibles: true },
  ],
}

// LA PLATEFORME DU CLIENT (ligne 28.5, fenêtre « Plateforme du client » de l'onglet Pièces). Le cabinet infirmier a
// relié celle de sa cliente, qui a déjà livré une facture (p15). Une recherche rend quatre factures — une neuve au nom
// de fichier long, celle déjà importée, une que la plateforme traite encore et une qu'elle a rejetée — et écarte deux
// messages qui n'en sont pas. Le même dossier a aussi la synchronisation Super PDP configurée : les deux fenêtres
// disent le double import. Les autres dossiers n'ont ni l'une ni l'autre.
const CONNEXION_PLATEFORME_D1 = {
  nom: 'Plateforme Alpha', url_flux: 'https://flux.plateforme-alpha.example/afnor',
  url_jeton: 'https://flux.plateforme-alpha.example/oauth2/token', hote: 'flux.plateforme-alpha.example',
  client_id: 'cabinet-jd-consult', organisation_id: 'org-cabinet-infirmier-moreau', portee: null,
  recherche_depuis: '2026-09-30T08:00:00.000Z', derniere_recuperation: '2026-09-30T08:05:00.000Z',
  // Ses statuts n'ont jamais été relevés : l'onglet Factures le dit, et « Relire les statuts depuis le début » est le geste.
  cycle_vie_depuis: null as string | null, cycle_vie_lu_le: null as string | null,
  created_at: '2026-09-15T09:00:00.000Z', version: 'v-banc-1',
}

// Celle de l'atelier de conseil (d7) : une autre plateforme, reliée elle aussi — la fenêtre de transmission de sa facture
// jamais partie propose alors les DEUX canaux, Super PDP (voir `superpdp-credentials` plus bas) et celle-ci. Aucun écran
// de l'atelier n'appelle la plateforme avant qu'une fenêtre ne s'ouvre : ses autres visites ne changent pas.
const CONNEXION_PLATEFORME_D7 = {
  ...CONNEXION_PLATEFORME_D1,
  nom: 'Plateforme Bêta', url_flux: 'https://flux.plateforme-beta.example/afnor',
  url_jeton: 'https://flux.plateforme-beta.example/oauth2/token', hote: 'flux.plateforme-beta.example',
  organisation_id: 'org-atelier-bernard-conseil', version: 'v-banc-2',
  // Ses statuts ont été relevés jusqu'au bout la veille (étape d7) : la déclaration de F2026-0008 le dit.
  cycle_vie_depuis: '2026-10-08T06:45:00.000Z', cycle_vie_lu_le: '2026-10-08T07:45:00.000Z',
}

function fluxDuBanc(id: string, sens: 'achat' | 'vente', syntaxe: string, nom: string | null, etat: string) {
  return { id, sens, syntaxe, direction: sens === 'achat' ? 'In' : 'Out', nom, recu_le: '2026-10-06T07:30:00.000Z', mis_a_jour: '2026-10-06T07:31:00.000Z', etat }
}

function plateformeAgreee(corps: Ligne): { data: unknown; error: unknown } {
  const d1 = corps.dossierId === 'd1'
  switch (corps.action) {
    case 'statut':
      return { data: { connexion: d1 ? CONNEXION_PLATEFORME_D1 : corps.dossierId === 'd7' ? CONNEXION_PLATEFORME_D7 : null }, error: null }
    case 'tester':
      return { data: { ok: true }, error: null }
    case 'relever':
      return { data: releveDuBanc(corps), error: null }
    case 'lister':
      return {
        data: {
          hote: CONNEXION_PLATEFORME_D1.hote, version: CONNEXION_PLATEFORME_D1.version,
          depuis: CONNEXION_PLATEFORME_D1.recherche_depuis,
          flux: [
            fluxDuBanc('fx-neuve', 'achat', 'Factur-X', 'FA-2026-1004-PHARMA-DISTRIBUTION-SUD-RECAPITULATIF-MENSUEL-OCTOBRE.pdf', 'pret'),
            fluxDuBanc('fx-15', 'achat', 'CII', 'FA-2026-0930-BIOSANTE.xml', 'pret'),
            fluxDuBanc('fx-attente', 'vente', 'UBL', null, 'en_attente'),
            fluxDuBanc('fx-rejet', 'achat', 'CII', 'FA-2026-0927.xml', 'en_erreur'),
          ],
          ecartes: { autre_flux: 2, illisible: 0, format: 0, statut_inconnu: 0, doublons: 0 },
          complete: true, motif: null, jusqua: '2026-10-06T07:31:00.000Z',
        },
        error: null,
      }
    default:
      return { data: null, error: { message: 'maquette' } }
  }
}

function connexionBancaire(corps: Ligne): { data: unknown; error: unknown } {
  const d1 = corps.dossierId === 'd1'
  switch (corps.action) {
    case 'statut':
      return { data: { configuree: true, connexion: d1 ? CONNEXION_D1 : null }, error: null }
    case 'banques':
      return {
        data: {
          environnement: 'SANDBOX',
          banques: [
            { nom: 'Mock ASPSP', pays: 'FI', types_acces: ['business', 'personal'], accord_jours: 180 },
            { nom: 'Banque Fictive du Littoral', pays: 'FI', types_acces: ['personal'], accord_jours: 90 },
          ],
        },
        error: null,
      }
    case 'mouvements':
      return {
        data: {
          du: corps.du, au: corps.au, complete: true, motif: null, banque_nom: 'Mock ASPSP', environnement: 'SANDBOX',
          compte: { nom: 'Compte professionnel', iban_fin: '4821' }, avertissement: null,
          ecartes: { non_comptabilises: 1, autre_devise: 0, hors_periode: 0, illisibles: 0, doublons: 0 },
          mouvements: [
            { id_externe: 'eb:r:banc-1', date: '2026-09-29', libelle: 'PRLV SEPA LOGISOINS ABONNEMENT', montant: -29 },
            { id_externe: 'eb:r:banc-2', date: '2026-09-29', libelle: 'CB STATION SERVICE DU PORT', montant: -58.4 },
            {
              id_externe: 'eb:r:banc-3', date: '2026-09-30', montant: 312.8,
              libelle: 'VIR SEPA RECU / DE: MUTUELLE GENERALE DES PROFESSIONS DE SANTE / MOTIF: REMBOURSEMENTS TIERS PAYANT SEPTEMBRE 2026 / REF: 2026093000417',
            },
            { id_externe: 'eb:r:banc-4', date: '2026-09-30', libelle: 'FRAIS OPPOSITION CHEQUE', montant: -15 },
          ],
        },
        error: null,
      }
    default:
      return { data: null, error: { message: 'maquette' } }
  }
}

type Filtre = (l: Ligne) => boolean

// LES ÉCRITURES TENUES EN MÉMOIRE (levier `banc-ecritures`, 28/11/2026). Sans lui, `insert`, `update`, `upsert` et `delete` ne
// changent rien et les fonctions d'écriture répondent `false` : un geste qui écrit partait sans erreur, et l'écran relu restait
// tel quel (« Associer cette pièce », le mouvement toujours « Non rapproché »). Levier posé (lu à chaque appel), l'écriture
// s'applique aux lignes servies, le temps de la page — un rechargement rend le banc d'origine —, et un `select` qui la suit rend
// les lignes écrites, comme PostgREST (`count` aussi, quand l'appel le demande).
//
// LE BANC N'EST PAS LA BASE. Il n'y a ici ni RLS, ni contrainte, ni déclencheur, ni garde : une écriture que la base refuserait
// passe, et une valeur que la base poserait d'elle-même (un défaut de colonne, un déclencheur) n'est imitée que par le gabarit
// ci-dessous (la forme d'une ligne déjà servie de la table, ses colonnes à nul, ses booléens à faux). Ce mode juge l'ÉCRAN — ce
// qu'il envoie, ce qu'il relit, ce qu'il dit après —, jamais ce que la base accepterait : les refus se jugent par les essais de
// `supabase/essais/`. Un filtre que le banc ne sait pas appliquer à une écriture (`or`, `like`, `match`…) n'arrête rien : il est
// nommé au journal (`window.__ecrituresDuBanc`), que `gestes.mjs` relit et dit, pour qu'une écriture trop large ne passe pas
// pour juste.
const ecrituresTenues = (): boolean => levierDuBanc('banc-ecritures') === '1'
// LE REFUS JOUÉ (levier `banc-ecritures-refus`, une liste de tables et de fonctions séparées par des virgules) : l'écriture visée
// ne s'applique pas et rend une erreur comme PostgREST rend celle d'une fonction qui lève (`P0001`, un message en français, comme
// les refus de la base). Il éprouve le chemin de l'échec d'un geste — le message dit, le verrou relâché, l'écran inchangé —, jamais
// un refus réel : le banc ne sait pas ce que la base refuserait.
const ERREUR_DU_BANC = { message: 'Refus joué par le banc : cette écriture n’a pas été enregistrée.', code: 'P0001', details: null, hint: null }
const refuseeParLeBanc = (cible: string): boolean => ecrituresTenues()
  && (levierDuBanc('banc-ecritures-refus') ?? '').split(',').map((c) => c.trim()).includes(cible)
type EcritureDuBanc = { genre: string; table: string; lignes: number; filtresNonTenus: string[] }
const JOURNAL_DES_ECRITURES: EcritureDuBanc[] = []
if (typeof window !== 'undefined') (window as unknown as { __ecrituresDuBanc: EcritureDuBanc[] }).__ecrituresDuBanc = JOURNAL_DES_ECRITURES
// CE QUI PART, TEL QU'IL PART (outils/captures/saisies.mjs, 18/12/2026) : chaque appel d'une fonction (ses arguments) et chaque écriture
// demandée sur une table (ses valeurs), copiés au moment de l'appel, avec ou sans le levier, refusés ou non. Le journal des écritures
// ci-dessus ne dit que ce qui s'est appliqué, sans les valeurs : celui-ci dit le NOMBRE qu'un champ a fait partir, que le banc des
// saisies compare à ce qu'on a tapé. Aucune lecture n'y entre ; une page qui ne le lit pas est celle d'hier.
type RequeteDuBanc = { genre: string; cible: string; valeurs: unknown }
const REQUETES_PARTIES: RequeteDuBanc[] = []
if (typeof window !== 'undefined') (window as unknown as { __requetesDuBanc: RequeteDuBanc[] }).__requetesDuBanc = REQUETES_PARTIES
const copieDe = (v: unknown): unknown => (v === undefined ? null : JSON.parse(JSON.stringify(v)) as unknown)
// LE PASSAGE D'UN ESPACE À L'AUTRE (démonstration, 17/12/2026) : le faux vit dans la mémoire de SA page, et le cabinet et le praticien
// sont deux pages. Deux fonctions de la page, que seul `outils/captures/demonstration.mjs` appelle, portent d'une page à l'autre ce
// qu'une base partagée montrerait : `__tableDuBanc` lit une table telle que la page la tient, `__ajoutsAuBanc` y verse des lignes (les
// identifiants déjà là sont remplacés) ; un document du cabinet verse aussi son fichier au seau, que l'autre page ouvre. Aucune route,
// aucun levier : une page qui n'en appelle aucune est celle d'hier, à l'octet près.
if (typeof window !== 'undefined') {
  const passerelle = window as unknown as { __tableDuBanc: (t: string) => Ligne[]; __ajoutsAuBanc: (t: string, lignes: Ligne[]) => void }
  passerelle.__tableDuBanc = (table) => (TABLES[table] ?? []).map((l) => ({ ...l }))
  passerelle.__ajoutsAuBanc = (table, lignes) => {
    const ids = new Set(lignes.map((l) => l.id))
    TABLES[table] = [...(TABLES[table] ?? []).filter((l) => !ids.has(l.id)), ...lignes]
    if (table === 'documents_cabinet') for (const l of lignes) SEAU_DOCUMENTS.set(String(l.chemin), new Blob(['%PDF-1.4'], { type: 'application/pdf' }))
  }
}
// L'identifiant d'une ligne neuve, comme la base le tire (`gen_random_uuid`) : la page du banc est servie sur 127.0.0.1, contexte sûr.
const idDuBanc = (): string => crypto.randomUUID()
// Ce que la base poserait sur une ligne neuve, imité au plus près sans la connaître : la forme d'une ligne déjà servie de la table.
function gabaritDe(table: string): Ligne {
  // Le cabinet neuf sans dossier (`banc-cabinet-neuf` à `vide`) n'a aucune ligne de `dossiers` : son premier dossier prend la forme
  // du dossier neuf du banc, sans quoi il naissait sans `updated_at` ni statut de TVA, et ses gestes d'un champ refusaient (19/12/2026).
  const modele = (TABLES[table] ?? [])[0] ?? (table === 'dossiers' ? DOSSIER_NEUF : undefined)
  if (!modele) return {}
  const maintenant = new Date().toISOString()
  return Object.fromEntries(Object.entries(modele).map(([k, v]) => [
    k, typeof v === 'boolean' ? false : ['created_at', 'updated_at', 'cree_le', 'modifiee_le'].includes(k) ? maintenant : null,
  ]))
}
// Ce que la base pose d'elle-même sur un dossier neuf (« Nouveau dossier ») : ses valeurs par défaut (migrations `regime_tva_du_dossier`,
// `modele_comptable_du_dossier`) et ce que ses déclencheurs remplissent quand c'est nul — le cabinet de l'appelant (`cabinet_id`) et le
// code e-mail (`generate_code_email`, ici le nom en tirets et le début de l'identifiant). Sans eux, le dossier créé au banc n'avait aucun
// cabinet : `admin_du_dossier` le fermait au chef, et le parcours d'un dossier neuf s'arrêtait à sa création (relecture du 18/12/2026).
function defautsDUnDossierNeuf(id: string, valeurs: Ligne): Ligne {
  const base = String(valeurs.nom ?? 'dossier').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'dossier'
  return {
    cabinet_id: 'cab1', code_email: `${base}-${id.slice(0, 6)}`, mode_comptable: 'tresorerie', compte_notes_de_frais: '455000',
    tva_periodicite: 'trimestrielle', tva_sur_debits: false, numero_tva_attribue: false, ventes_par_les_factures: false, archive: false,
  }
}
function ligneNeuve(table: string, valeurs: Ligne): Ligne {
  const id = idDuBanc()
  // Un véhicule neuf (« + Ajouter un véhicule sur … », 18/12/2026) : les défauts de `vehicules` (20260916174910), sans quoi le
  // gabarit le rendait sans type et le `<select>` de la carte recevait `null`.
  const defauts = table === 'dossiers' ? defautsDUnDossierNeuf(id, valeurs)
    : table === 'vehicules' ? { type: 'voiture', puissance_fiscale: 0, bareme: 'bnc', km_professionnel: 0 } : {}
  return { ...gabaritDe(table), id, ...defauts, ...Object.fromEntries(Object.entries(valeurs).filter(([k, v]) => !(k in defauts) || v != null)) }
}
// LE COMPTE D'UN MOUVEMENT OU D'UN RELEVÉ ARRIVÉ SANS LE SIEN (`poser_compte_bancaire`, 20261112140805_comptes_bancaires.sql, § 4) :
// celui du dossier quand il n'en a qu'un, et le principal, créé au premier mouvement quand il n'en a aucun. Les comptes que le
// levier `banc-ecritures` sème le sont une fois, à la première lecture : un dossier créé ensuite au banc (« Nouveau dossier ») n'en
// avait aucun, ses mouvements importés citaient un compte que la lecture des comptes ne rendait pas, et la Vue d'ensemble, Banque et
// la validation disaient une lecture partielle que la base ne connaît pas (relecture du dossier neuf, 18/12/2026). Le refus de la
// base devant plusieurs comptes n'est pas imité : la ligne reste alors sans compte.
function poserLeCompteBancaire(ligne: Ligne): void {
  if (ligne.compte_bancaire_id != null || !ecrituresTenues()) return
  const comptes = (TABLES.comptes_bancaires ?? []).filter((c) => c.dossier_id === ligne.dossier_id)
  if (comptes.length === 1) { ligne.compte_bancaire_id = comptes[0].id; return }
  if (comptes.length > 1) return
  const principal: Ligne = {
    id: `cb-${String(ligne.dossier_id)}-1`, dossier_id: ligne.dossier_id, libelle: 'Compte principal', principal: true, compte: null,
    compte_propre_depuis: null, ouvert_le: null, clos_le: null, fin_d_identifiant: null, created_by: 'u1', created_at: new Date().toISOString(),
  }
  TABLES.comptes_bancaires = [...(TABLES.comptes_bancaires ?? []), principal]
  ligne.compte_bancaire_id = principal.id
}
// Les plans réglés au banc, par dossier (`regler_plan_du_dossier`), le temps de la page.
const PLANS_REGLES_DU_BANC = new Map<string, Ligne[]>()
type OperationDuBanc = { genre: 'insert' | 'update' | 'upsert' | 'delete'; valeurs: unknown; options?: Ligne }
// L'écriture, appliquée à la table (pas à la copie que `lignesDuBanc` décore : les deux ont le même ordre et la même longueur,
// sauf `comptes_bancaires` sans le levier `banc-comptes`, dont les lignes sont fabriquées à la lecture — une écriture y est
// tenue et reste invisible, ce que le journal dit par son nombre de lignes). Rend les lignes écrites, telles que relues.
function appliquerEcriture(table: string, op: OperationDuBanc, filtres: readonly Filtre[], nonTenus: readonly string[]): Ligne[] {
  lignesDuBanc(table) // sème la table d'abord, quand le banc la fabrique à la lecture (les comptes bancaires)
  const base = TABLES[table] ?? []
  TABLES[table] = base
  const decorees = lignesDuBanc(table)
  const retenus = decorees.length === base.length
    ? base.map((_, i) => i).filter((i) => filtres.every((f) => f(decorees[i])))
    : []
  const relue = (l: Ligne): Ligne => lignesDuBanc(table).find((x) => x.id === l.id) ?? l
  let ecrites: Ligne[] = []
  if (op.genre === 'insert' || op.genre === 'upsert') {
    const valeurs = (Array.isArray(op.valeurs) ? op.valeurs : [op.valeurs]) as Ligne[]
    const conflit = String(op.options?.onConflict ?? 'id').split(',').map((c) => c.trim())
    for (const v of valeurs) {
      const existante = op.genre === 'upsert'
        ? base.findIndex((l) => conflit.every((c) => c in v && l[c] === v[c]))
        : -1
      if (existante >= 0) {
        if (op.options?.ignoreDuplicates === true) continue
        base[existante] = { ...base[existante], ...v }
        ecrites.push(base[existante])
      } else {
        const neuve = ligneNeuve(table, v)
        if (table === 'lignes_bancaires' || table === 'controles_releves_bancaires') poserLeCompteBancaire(neuve)
        base.push(neuve)
        ecrites.push(neuve)
      }
    }
  } else if (op.genre === 'update') {
    // Sur une table dont la base tient la version (VERS-Q1), son déclencheur la renouvelle à chaque mise à jour : la ligne relue
    // porte la nouvelle, que l'écran garde pour son geste suivant.
    const tenue = (TABLES_A_VERSION_TENUE as readonly string[]).includes(table)
    for (const i of retenus) {
      base[i] = { ...base[i], ...(op.valeurs as Ligne), ...(tenue ? { [COLONNE_DE_VERSION]: new Date().toISOString() } : {}) }
      ecrites.push(base[i])
    }
  } else {
    const partantes = new Set(retenus)
    ecrites = retenus.map((i) => base[i])
    TABLES[table] = base.filter((_, i) => !partantes.has(i))
  }
  JOURNAL_DES_ECRITURES.push({ genre: op.genre, table, lignes: ecrites.length, filtresNonTenus: [...nonTenus] })
  if (nonTenus.length > 0) console.warn(`[banc] ${op.genre} sur ${table} : filtre(s) non tenu(s) par le banc — ${nonTenus.join(', ')}`)
  return op.genre === 'delete' ? ecrites : ecrites.map(relue)
}

// LES FONCTIONS D'ÉCRITURE QUE LES GESTES DU PARCOURS APPELLENT (levier `banc-ecritures`), imitées au plus juste de leur EFFET — ce
// que la fonction en base change aux lignes que l'écran relit —, d'après leur texte exporté (`supabase/schema/`) : jamais leurs
// refus, leurs vérifications ni leurs contrôles d'équilibre (le banc n'est pas la base, voir plus haut). Une fonction absente d'ici
// répond comme sans le levier.
function lignesDuBrouillonDe(dossierId: unknown, date: unknown, ecritures: unknown, lien: Ligne): Ligne[] {
  const maintenant = new Date().toISOString()
  return ((Array.isArray(ecritures) ? ecritures : []) as Ligne[]).map((e) => ligneNeuve('ecritures_brouillon', {
    dossier_id: dossierId, piece_id: null, ligne_bancaire_id: null, date, compte: e.compte, libelle: e.libelle ?? '',
    montant: Number(e.montant), sens: e.sens, statut: 'proposee', created_at: maintenant, ...lien,
  }))
}
// Le brouillon PROPRE à un mouvement (`lignesPropresAuMouvement.test.ts`) : ni d'une pièce, ni d'une facture, ni d'un encaissement.
const propreAuMouvement = (b: Ligne, ligneId: unknown) =>
  b.ligne_bancaire_id === ligneId && b.piece_id == null && b.facture_id == null && b.encaissement_id == null
function rpcDesGestes(nom: string, args?: Ligne): { data: unknown; error: null } | null {
  if (!ecrituresTenues() || !args) return null
  semerSousLeLevier()
  const journal = (lignes: number) => JOURNAL_DES_ECRITURES.push({ genre: `rpc ${nom}`, table: '', lignes, filtresNonTenus: [] })
  // `supprimer_echeance_cotisation` (« Retirer », la seconde écriture de « Réunir » ; 18/12/2026, l'étape 7.1 de demonstration.mjs) :
  // le mouvement qui la paie rendu à traiter et son brouillon propre retiré, puis l'échéance ; le nombre de lignes retirées.
  if (nom === 'supprimer_echeance_cotisation') {
    const id = args.p_cotisation_id
    const ligne = (TABLES.lignes_bancaires ?? []).find((l) => l.cotisation_id === id)
    if (ligne) {
      TABLES.lignes_bancaires = (TABLES.lignes_bancaires ?? []).map((l) => (l === ligne ? { ...l, statut: 'non_rapprochee', cotisation_id: null } : l))
      TABLES.ecritures_brouillon = (TABLES.ecritures_brouillon ?? []).filter((e) => !(e.ligne_bancaire_id === ligne.id && e.piece_id == null))
    }
    const avant = (TABLES.cotisations_declarees ?? []).length
    TABLES.cotisations_declarees = (TABLES.cotisations_declarees ?? []).filter((c) => c.id !== id)
    const retirees = avant - TABLES.cotisations_declarees.length
    journal(retirees)
    return { data: retirees, error: null }
  }
  const mouvements = () => TABLES.lignes_bancaires ?? []
  const brouillon = () => TABLES.ecritures_brouillon ?? []
  // `affecter_mouvement_bancaire`, `rapprocher_cotisation` : le mouvement rapproché (sa catégorie et son taux, ou son échéance),
  // son brouillon propre remplacé par l'écriture proposée, à sa date.
  const classer = (ligneId: unknown, champs: Ligne, ecritures: unknown): number => {
    const ligne = mouvements().find((l) => l.id === ligneId)
    if (!ligne) return 0
    TABLES.lignes_bancaires = mouvements().map((l) => (l.id === ligneId ? { ...l, ...champs, statut: 'rapprochee' } : l))
    const neuves = lignesDuBrouillonDe(ligne.dossier_id, ligne.date, ecritures, { ligne_bancaire_id: ligneId })
    TABLES.ecritures_brouillon = [...brouillon().filter((b) => !propreAuMouvement(b, ligneId)), ...neuves]
    return neuves.length
  }
  // Leurs retraits : le mouvement remis « à traiter », son brouillon sans pièce retiré.
  const declasser = (ligneId: unknown, champs: Ligne): number => {
    TABLES.lignes_bancaires = mouvements().map((l) => (l.id === ligneId ? { ...l, ...champs, statut: 'non_rapprochee' } : l))
    const avant = brouillon().length
    TABLES.ecritures_brouillon = brouillon().filter((b) => !(b.ligne_bancaire_id === ligneId && b.piece_id == null))
    return avant - TABLES.ecritures_brouillon.length
  }
  let data: unknown = null
  switch (nom) {
    case 'affecter_mouvement_bancaire':
      data = classer(args.p_ligne_bancaire_id, { categorie_id: args.p_categorie_id, taux_tva: args.p_taux_tva ?? null }, args.p_ecritures)
      break
    case 'affecter_mouvements_bancaires':
      data = ((args.p_affectations ?? []) as Ligne[]).reduce((n, a) => {
        classer(a.ligne_bancaire_id, { categorie_id: a.categorie_id, taux_tva: a.taux_tva ?? null }, a.ecritures)
        return n + 1
      }, 0)
      break
    case 'retirer_affectation_mouvement_bancaire':
      data = declasser(args.p_ligne_bancaire_id, { categorie_id: null, taux_tva: null })
      break
    case 'rapprocher_cotisation':
      data = classer(args.p_ligne_bancaire_id, { cotisation_id: args.p_cotisation_id }, args.p_ecritures)
      break
    case 'retirer_rapprochement_cotisation':
      data = declasser(args.p_ligne_bancaire_id, { cotisation_id: null })
      break
    // LES AUTRES CLASSEMENTS D'UN MOUVEMENT (seconde passe du 28/11/2026), d'après `jambe_de_banque_par_compte` et
    // `lignes_propres_au_mouvement` : le mouvement et ses champs, son brouillon propre remplacé par l'écriture que l'écran compose ;
    // leurs retraits, le mouvement remis « à traiter ».
    case 'ventiler_mouvement_bancaire': {
      const ligne = mouvements().find((l) => l.id === args.p_ligne_bancaire_id)
      data = classer(args.p_ligne_bancaire_id, { ventilee: true }, args.p_ecritures)
      TABLES.ventilations_bancaires = [
        ...(TABLES.ventilations_bancaires ?? []).filter((v) => v.ligne_bancaire_id !== args.p_ligne_bancaire_id),
        ...((args.p_parts ?? []) as Ligne[]).map((p) => ligneNeuve('ventilations_bancaires', {
          dossier_id: ligne?.dossier_id, ligne_bancaire_id: args.p_ligne_bancaire_id, categorie_id: p.categorie_id ?? null,
          part_personnelle: p.part_personnelle === true, montant: p.montant, taux_tva: p.taux_tva ?? null,
        })),
      ]
      break
    }
    case 'retirer_ventilation_mouvement_bancaire':
      data = declasser(args.p_ligne_bancaire_id, { ventilee: false })
      TABLES.ventilations_bancaires = (TABLES.ventilations_bancaires ?? []).filter((v) => v.ligne_bancaire_id !== args.p_ligne_bancaire_id)
      break
    // LES ÉCRITURES DU 31 DÉCEMBRE (parcours.mjs, 01/12/2026), d'après leur texte exporté : la dotation d'un bien pour un exercice,
    // et le forfait kilométrique d'un véhicule pour le sien — l'écriture d'hier de la même source remplacée par celle que l'écran
    // compose, au 31 décembre, sans pièce ni mouvement. Jamais leurs vérifications (le barème refait, le plan, l'exercice figé).
    case 'ecrire_dotation_amortissement': {
      const bien = (TABLES.immobilisations ?? []).find((i) => i.id === args.p_immobilisation_id)
      if (!bien) return null
      const date = `${args.p_annee}-12-31`
      const neuves = lignesDuBrouillonDe(bien.dossier_id, date, args.p_ecritures, { immobilisation_id: bien.id })
      TABLES.ecritures_brouillon = [...brouillon().filter((b) => !(b.immobilisation_id === bien.id && b.date === date && b.piece_id == null)), ...neuves]
      data = null
      break
    }
    // L'ÉCRITURE DE LA SORTIE D'UN BIEN (SORTIE3), d'après `ecrire_sortie_d_immobilisation` : celle d'hier de la même sortie remplacée
    // par ce que l'écran compose, au jour de la sortie, sans pièce ni mouvement ; une liste vide la retire. Jamais ses vérifications.
    case 'ecrire_sortie_d_immobilisation': {
      const sortie = (TABLES.sorties_d_immobilisations ?? []).find((x) => x.id === args.p_sortie_id)
      if (!sortie) return null
      const neuves = lignesDuBrouillonDe(sortie.dossier_id, sortie.date_sortie, args.p_ecritures, { sortie_id: sortie.id })
      TABLES.ecritures_brouillon = [...brouillon().filter((b) => b.sortie_id !== sortie.id), ...neuves]
      data = null
      break
    }
    case 'ecrire_forfait_kilometrique': {
      const vehicule = (TABLES.vehicules ?? []).find((v) => v.id === args.p_vehicule_id)
      if (!vehicule) return null
      const neuves = lignesDuBrouillonDe(vehicule.dossier_id, `${vehicule.annee}-12-31`, args.p_ecritures, { vehicule_id: vehicule.id })
      TABLES.ecritures_brouillon = [...brouillon().filter((b) => b.vehicule_id !== vehicule.id), ...neuves]
      data = null
      break
    }
    case 'classer_virement_personnel':
      data = classer(args.p_ligne_bancaire_id, { prelevement_personnel: true }, args.p_ecritures)
      TABLES.lignes_bancaires = mouvements().map((l) => (l.id === args.p_ligne_bancaire_id ? { ...l, statut: 'ignoree' } : l))
      break
    case 'retirer_virement_personnel':
      data = declasser(args.p_ligne_bancaire_id, { prelevement_personnel: false })
      break
    case 'ecrire_mouvement_compte_bilan':
      data = classer(args.p_ligne_bancaire_id, { compte_bilan: args.p_compte }, args.p_ecritures)
      break
    case 'retirer_mouvement_compte_bilan':
      data = declasser(args.p_ligne_bancaire_id, { compte_bilan: null })
      break
    case 'rapprocher_echeance_emprunt': {
      const debit = Number(mouvements().find((l) => l.id === args.p_ligne_bancaire_id)?.montant ?? 0) < 0
      data = classer(args.p_ligne_bancaire_id, {
        emprunt_id: args.p_emprunt_id, emprunt_echeance: debit ? args.p_echeance : null,
        emprunt_interets: debit ? args.p_interets ?? 0 : 0, emprunt_assurance: debit ? args.p_assurance ?? 0 : 0,
      }, args.p_ecritures)
      break
    }
    case 'retirer_echeance_emprunt':
      data = declasser(args.p_ligne_bancaire_id, { emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null })
      break
    // Le règlement groupé : ses parts, le mouvement rapproché ; la génération des pièces écrit leurs lignes (l'écran la relance).
    case 'regler_pieces_par_mouvement': {
      const ligne = mouvements().find((l) => l.id === args.p_ligne_bancaire_id)
      TABLES.lignes_bancaires = mouvements().map((l) => (l.id === args.p_ligne_bancaire_id ? { ...l, statut: 'rapprochee', reglement_groupe: true } : l))
      TABLES.reglements_groupes = [
        ...(TABLES.reglements_groupes ?? []).filter((r) => r.ligne_bancaire_id !== args.p_ligne_bancaire_id),
        ...((args.p_parts ?? []) as Ligne[]).map((p) => ligneNeuve('reglements_groupes', {
          dossier_id: ligne?.dossier_id, ligne_bancaire_id: args.p_ligne_bancaire_id, piece_id: p.piece_id, montant: p.montant,
        })),
      ]
      TABLES.ecritures_brouillon = brouillon().filter((b) => !(b.ligne_bancaire_id === args.p_ligne_bancaire_id && b.facture_id == null && b.encaissement_id == null))
      data = null
      break
    }
    case 'retirer_reglement_groupe':
      TABLES.lignes_bancaires = mouvements().map((l) => (l.id === args.p_ligne_bancaire_id ? { ...l, statut: 'non_rapprochee', reglement_groupe: false } : l))
      TABLES.reglements_groupes = (TABLES.reglements_groupes ?? []).filter((r) => r.ligne_bancaire_id !== args.p_ligne_bancaire_id)
      TABLES.ecritures_brouillon = brouillon().filter((b) => !(b.ligne_bancaire_id === args.p_ligne_bancaire_id && b.facture_id == null && b.encaissement_id == null))
      data = null
      break
    // « Écarter la proposition » du client : marquée retirée, jamais supprimée (`banque_du_client`).
    case 'retirer_proposition':
      TABLES.justificatifs_proposes = (TABLES.justificatifs_proposes ?? []).map((j) => (j.id === args.p_proposition_id
        ? { ...j, retire_le: new Date().toISOString(), retire_par: session.user.id } : j))
      data = null
      break
    // « Ouvrir la demande » (B2, `ouvrir_demande`) : la demande ouverte par le compte du banc, que la liste relue montre (la
    // démonstration, DEROULE.md 5.1, 17/12/2026 : sans cet effet, le message disait la demande ouverte et la liste restait vide).
    case 'ouvrir_demande': {
      const id = `dm-banc-${(TABLES.demandes_cabinet ?? []).length + 1}`
      TABLES.demandes_cabinet = [...(TABLES.demandes_cabinet ?? []), {
        id, dossier_id: args.p_dossier_id, objet: args.p_objet, detail: args.p_detail ?? null, echeance: args.p_echeance ?? null,
        attendu: args.p_attendu, auteur: session.user.id, ouverte_le: new Date().toISOString(), close_par: null, close_le: null, motif_de_cloture: null,
      }]
      data = id
      break
    }
    // « Publier le document » (B2, `publier_document_du_cabinet`) : le document publié par le compte du banc, que la liste relue montre ;
    // `marquer_document_lu` : la première ouverture du lecteur, datée une fois (la démonstration, DEROULE.md 5.1 et 5.2).
    case 'publier_document_du_cabinet': {
      const document = ligneNeuve('documents_cabinet', {
        id: args.p_document_id, dossier_id: args.p_dossier_id, titre: args.p_titre, nature: args.p_nature, exercice: args.p_exercice ?? null,
        chemin: args.p_chemin, nom_fichier: args.p_nom_fichier, sha256: null, taille: null, type_mime: 'application/pdf', publie_par: session.user.id, publie_le: new Date().toISOString(),
        retire_par: null, retire_le: null,
      })
      TABLES.documents_cabinet = [...(TABLES.documents_cabinet ?? []), document]
      data = document
      break
    }
    case 'marquer_document_lu': {
      const document = (TABLES.documents_cabinet ?? []).find((d) => d.id === args.p_document_id)
      if (!document) return null
      if (!(TABLES.lectures_documents ?? []).some((l) => l.document_id === document.id && l.lecteur === session.user.id)) {
        TABLES.lectures_documents = [...(TABLES.lectures_documents ?? []), ligneNeuve('lectures_documents', {
          dossier_id: document.dossier_id, document_id: document.id, lecteur: session.user.id, lu_le: new Date().toISOString(),
        })]
      }
      data = null
      break
    }
    // « Répondre à la demande » (B2, `repondre_a_la_demande`) : la réponse écrite par le compte du banc, que la liste relue montre
    // (la démonstration, DEROULE.md 5.3, 17/12/2026) ; sans fichier joint ici (`piece_id` et `document_id` passés tels quels).
    case 'repondre_a_la_demande': {
      const demande = (TABLES.demandes_cabinet ?? []).find((d) => d.id === args.p_demande_id)
      if (!demande) return null
      const reponse = ligneNeuve('demandes_reponses', {
        dossier_id: demande.dossier_id, demande_id: demande.id, auteur: session.user.id, texte: args.p_texte ?? null,
        fichier: args.p_piece_id ? 'piece' : args.p_document_id ? 'document' : null, piece_id: args.p_piece_id ?? null,
        document_id: args.p_document_id ?? null, fichier_sha256: null, ecrite_le: new Date().toISOString(),
      })
      TABLES.demandes_reponses = [...(TABLES.demandes_reponses ?? []), reponse]
      data = reponse.id
      break
    }
    // Les notes de frais (B7) : « Enregistrer » écrit le brouillon du compte du banc (version 1) ; « Soumettre » et « Approuver »
    // changent son état et sa version, comme les fonctions (la démonstration, DEROULE.md 5.4). Ni refus ni calcul : l'effet seul.
    case 'enregistrer_note_de_frais': {
      const note = ligneNeuve('notes_de_frais', {
        dossier_id: args.p_dossier_id, auteur: session.user.id, beneficiaire_salarie: args.p_beneficiaire_salarie ?? null,
        date_depense: args.p_date, nature: args.p_nature, motif: args.p_motif, montant_ttc: args.p_montant_ttc, montant_tva: args.p_montant_tva ?? 0,
        distance_km: args.p_distance_km ?? null, vehicule_type: args.p_vehicule_type ?? null, puissance_fiscale: args.p_puissance_fiscale ?? null,
        electrique: args.p_electrique ?? null, piece_id: args.p_piece_id ?? null, etat: 'brouillon', version: 1,
        cree_le: new Date().toISOString(), soumise_le: null, approuvee_le: null, refusee_le: null, motif_refus: null,
        remboursee_le: null, date_remboursement: null, moyen_remboursement: null,
        // Le millésime du barème que la préparée n° 60 garde avec des kilomètres (KM2027-Q1) : servi seulement à une lecture qui
        // nomme la colonne (voir `requete`), comme la base après la n° 60.
        millesime_du_bareme: args.p_nature === 'kilometres' && typeof args.p_date === 'string'
          ? millesimeDuBaremeDesNotes(Number(args.p_date.slice(0, 4))) : null,
      })
      TABLES.notes_de_frais = [...(TABLES.notes_de_frais ?? []), note]
      data = note.id
      break
    }
    case 'soumettre_note_de_frais':
    case 'approuver_note_de_frais': {
      const soumission = nom === 'soumettre_note_de_frais'
      const maintenant = new Date().toISOString()
      TABLES.notes_de_frais = (TABLES.notes_de_frais ?? []).map((n) => (n.id === args.p_note_id
        ? { ...n, version: Number(n.version) + 1, ...(soumission ? { etat: 'soumise', soumise_le: maintenant } : { etat: 'approuvee', approuvee_le: maintenant }) } : n))
      data = null
      break
    }
    // Le mode de règlement, posé mouvement par mouvement, rendu comme la fonction le rend.
    case 'poser_modes_de_reglement': {
      const lignes = (args.p_lignes ?? []) as string[]
      const modes = (args.p_modes ?? []) as string[]
      TABLES.lignes_bancaires = mouvements().map((l) => {
        const i = lignes.indexOf(String(l.id))
        return i >= 0 ? { ...l, mode_reglement: modes[i] } : l
      })
      data = lignes.map((id, i) => ({ ligne_bancaire_id: id, mode_de_reglement: modes[i] }))
      break
    }
    // `enregistrer_operation_caisse` rend l'opération écrite ; ses lignes au brouillon la citent (`operation_caisse_id`), à sa date.
    case 'enregistrer_operation_caisse':
      data = operationDeCaisseEcrite(args.p_dossier_id, {
        genre: args.p_genre, date: args.p_date, montant: args.p_montant, categorie_id: args.p_categorie_id,
        taux_tva: args.p_taux_tva, encaissements_du_jour: args.p_encaissements_du_jour, ecritures: args.p_ecritures,
      }, null)
      break
    // « Saisir un mois » (C12A-Q1) : tout le mois d'un seul tenant, chaque opération comme la précédente ; la fonction rend leurs
    // identifiants. `remplacer_operation_caisse` : l'ancienne marquée retirée, la nouvelle qui la cite (`remplace_id`).
    case 'enregistrer_operations_de_caisse':
      data = ((args.p_operations ?? []) as Ligne[]).map((o) => (operationDeCaisseEcrite(args.p_dossier_id, o, null) as Ligne).id)
      break
    case 'remplacer_operation_caisse': {
      const ancienne = (TABLES.operations_caisse ?? []).find((o) => o.id === args.p_operation_id)
      if (!ancienne) return null
      retirerLOperation(args.p_operation_id)
      data = operationDeCaisseEcrite(args.p_dossier_id, {
        genre: args.p_genre, date: args.p_date, montant: args.p_montant, categorie_id: args.p_categorie_id,
        taux_tva: args.p_taux_tva, encaissements_du_jour: args.p_encaissements_du_jour, ecritures: args.p_ecritures,
      }, ancienne.id)
      break
    }
    // « Corriger » un paiement par la caisse (C12B-Q1) : le paiement d'origine retiré, le nouveau qui cite la même pièce.
    case 'remplacer_paiement_par_la_caisse': {
      const ancien = (TABLES.operations_caisse ?? []).find((o) => o.id === args.p_operation_id)
      if (!ancien) return null
      retirerLOperation(args.p_operation_id)
      const nouveau = ligneNeuve('operations_caisse', {
        ...ancien, id: idDuBanc(), date: args.p_date, montant: args.p_montant, origine: CLIENT_DU_BANC ? 'client' : 'cabinet',
        remplace_id: ancien.id, cree_par: session.user.id, cree_le: new Date().toISOString(), retire_le: null, retire_par: null,
      })
      TABLES.operations_caisse = [...(TABLES.operations_caisse ?? []), nouveau]
      data = nouveau
      break
    }
    // `regler_piece_par_la_caisse` : le paiement d'une pièce par la caisse, une opération `paiement` qui cite la pièce, au montant
    // signé que l'écran envoie. Ses lignes au brouillon, la base ne les écrit pas ici (la génération de la pièce les répartit) : rien.
    case 'regler_piece_par_la_caisse': {
      const operation = ligneNeuve('operations_caisse', {
        dossier_id: args.p_dossier_id, genre: 'paiement', date: args.p_date, montant: args.p_montant, categorie_id: null, taux_tva: null,
        encaissements_du_jour: null, piece_id: args.p_piece_id, origine: CLIENT_DU_BANC ? 'client' : 'cabinet', remplace_id: null,
        cree_par: session.user.id, cree_le: new Date().toISOString(), retire_le: null, retire_par: null,
      })
      TABLES.operations_caisse = [...(TABLES.operations_caisse ?? []), operation]
      data = operation
      break
    }
    case 'retirer_operation_caisse':
      retirerLOperation(args.p_operation_id)
      data = null
      break
    // Le seuil d'un sens (`regler_seuil_du_chiffre_d_affaires`, CA2-Q1) : la ligne du dossier créée au premier réglage, le seul seuil
    // visé changé avec son auteur et son instant ; rend le seuil écrit.
    case 'regler_seuil_du_chiffre_d_affaires': {
      const sens = args.p_sens === 'baisse' ? 'baisse' : 'hausse'
      const maintenant = new Date().toISOString()
      const seuils = TABLES.seuils_du_chiffre_d_affaires ?? []
      const existant = seuils.find((s) => s.dossier_id === args.p_dossier_id)
      const champs = {
        [`seuil_de_${sens}`]: args.p_seuil, [`seuil_de_${sens}_regle_par`]: session.user.id, [`seuil_de_${sens}_regle_le`]: maintenant,
        regle_par: session.user.id, regle_le: maintenant,
      }
      TABLES.seuils_du_chiffre_d_affaires = existant
        ? seuils.map((s) => (s === existant ? { ...s, ...champs } : s))
        : [...seuils, {
          id: idDuBanc(), dossier_id: args.p_dossier_id, seuil_de_hausse: null, seuil_de_baisse: null,
          seuil_de_hausse_regle_par: null, seuil_de_hausse_regle_le: null, seuil_de_baisse_regle_par: null, seuil_de_baisse_regle_le: null,
          ...champs,
        }]
      // Rendu tel quel : un seuil est un nombre, que le journal ne doit pas prendre pour un nombre de lignes écrites.
      journal(1)
      return { data: args.p_seuil ?? null, error: null }
    }
    // LES PAIEMENTS ET LE FACTURÉ DE L'ASSURANCE MALADIE (NOE3, NOE5, BOR3), d'après leur texte exporté : l'import et ses agrégats,
    // les paiements déjà importés écartés (même journée, régime, caisse, part et organisme) ; l'association d'un crédit, et son
    // retrait ; le facturé par lot, dont le banc ne garde aucune empreinte (la clé du dossier n'est pas imitée).
    case 'importer_paiements_assurance_maladie': {
      const imp = (args.p_import ?? {}) as { paiements?: Ligne[]; rejets?: Ligne }
      const deja = TABLES.paiements_assurance_maladie ?? []
      const meme = (p: Ligne, e: Ligne) => p.dossier_id === args.p_dossier_id && p.date_journee_comptable === e.date_journee_comptable
        && (p.regime ?? null) === (e.regime ?? null) && (p.caisse ?? null) === (e.caisse ?? null) && p.part === e.part
        && (p.organisme_complementaire ?? null) === (e.organisme_complementaire ?? null)
      const paiements = imp.paiements ?? []
      // La période d'un import est celle de ses seuls paiements INSÉRÉS (NOE4R-Q1 (A)) : une journée passée, déjà en base aux
      // mêmes chiffres, ne l'étend pas.
      const inseres = paiements.filter((e) => !deja.some((p) => meme(p, e)))
      const dates = inseres.map((e) => String(e.date_journee_comptable)).sort()
      const importLigne = {
        id: idDuBanc(), dossier_id: args.p_dossier_id, periode_du: dates[0] ?? null, periode_au: dates[dates.length - 1] ?? null,
        nombre_de_rejets: Number(imp.rejets?.nombre ?? 0), montant_rejete_centimes: Number(imp.rejets?.montant_centimes ?? 0),
        importe_par: session.user.id, importe_le: new Date().toISOString(),
      }
      TABLES.imports_assurance_maladie = [...(TABLES.imports_assurance_maladie ?? []), importLigne]
      TABLES.paiements_assurance_maladie = [...deja, ...inseres.map((e) => ligneNeuve('paiements_assurance_maladie', {
        dossier_id: args.p_dossier_id, import_id: importLigne.id, date_journee_comptable: e.date_journee_comptable, regime: e.regime ?? null,
        caisse: e.caisse ?? null, organisme_complementaire: e.organisme_complementaire ?? null, part: e.part,
        montant_centimes: e.montant_centimes, regularisations_centimes: e.regularisations_centimes ?? 0, nombre_de_factures: e.nombre_de_factures,
      }))]
      data = importLigne
      break
    }
    // Le retrait d'un import (ses paiements avec lui) et le remplacement d'une journée (NOE4R-Q2) : l'EFFET seul, d'après le texte
    // exporté — les paiements en base de même clé et d'autres chiffres retirés et tracés, puis l'import comme ci-dessus. Ni la
    // version lue (`p_paiements_lus`), ni une journée associée, ni un exercice validé ne se jugent ici : la base seule les refuse.
    case 'retirer_import_assurance_maladie': {
      const avant = (TABLES.paiements_assurance_maladie ?? []).length
      TABLES.paiements_assurance_maladie = (TABLES.paiements_assurance_maladie ?? []).filter((p) => p.import_id !== args.p_import_id)
      TABLES.imports_assurance_maladie = (TABLES.imports_assurance_maladie ?? []).filter((i) => i.id !== args.p_import_id)
      data = avant - (TABLES.paiements_assurance_maladie ?? []).length
      break
    }
    case 'remplacer_journees_assurance_maladie': {
      const imp = (args.p_import ?? {}) as { paiements?: Ligne[] }
      const cle = (p: Ligne) => [p.date_journee_comptable, p.regime ?? null, p.caisse ?? null, p.part, p.organisme_complementaire ?? null].join('|')
      const fichier = new Map((imp.paiements ?? []).map((e) => [cle(e), e]))
      const differe = (p: Ligne, e: Ligne) => p.montant_centimes !== e.montant_centimes
        || (p.regularisations_centimes ?? 0) !== (e.regularisations_centimes ?? 0) || p.nombre_de_factures !== e.nombre_de_factures
      const remplaces = (TABLES.paiements_assurance_maladie ?? []).filter((p) => p.dossier_id === args.p_dossier_id
        && fichier.has(cle(p)) && differe(p, fichier.get(cle(p)) as Ligne))
      TABLES.paiements_assurance_maladie = (TABLES.paiements_assurance_maladie ?? []).filter((p) => !remplaces.includes(p))
      const resultat = rpcDesGestes('importer_paiements_assurance_maladie', { p_dossier_id: args.p_dossier_id, p_import: args.p_import })
      JOURNAL_DES_ECRITURES.pop()
      const importId = (resultat?.data as Ligne | null)?.id
      TABLES.remplacements_assurance_maladie = [...(TABLES.remplacements_assurance_maladie ?? []), ...remplaces.map((p) => {
        const e = fichier.get(cle(p)) as Ligne
        return ligneNeuve('remplacements_assurance_maladie', {
          dossier_id: args.p_dossier_id, import_id: importId, ancien_import_id: p.import_id, date_journee_comptable: p.date_journee_comptable,
          regime: p.regime ?? null, caisse: p.caisse ?? null, organisme_complementaire: p.organisme_complementaire ?? null, part: p.part,
          ancien_montant_centimes: p.montant_centimes, ancien_regularisations_centimes: p.regularisations_centimes ?? 0,
          ancien_nombre_de_factures: p.nombre_de_factures, nouveau_montant_centimes: e.montant_centimes,
          nouveau_regularisations_centimes: e.regularisations_centimes ?? 0, nouveau_nombre_de_factures: e.nombre_de_factures,
          remplace_par: session.user.id, remplace_le: new Date().toISOString(),
        })
      })]
      data = resultat?.data ?? null
      break
    }
    case 'associer_paiements_assurance_maladie': {
      const paiements = (args.p_paiements ?? []) as string[]
      const lignes = (args.p_lignes ?? []) as string[]
      const neuves = paiements.map((p, i) => ({
        id: idDuBanc(), dossier_id: args.p_dossier_id, paiement_id: p, ligne_bancaire_id: lignes[i], associe_par: session.user.id,
        associe_le: new Date().toISOString(),
      }))
      TABLES.paiements_assurance_maladie_mouvements = [...(TABLES.paiements_assurance_maladie_mouvements ?? []), ...neuves]
      data = neuves
      break
    }
    case 'defaire_association_assurance_maladie': {
      const toutes = TABLES.paiements_assurance_maladie_mouvements ?? []
      data = toutes.filter((a) => a.ligne_bancaire_id === args.p_ligne_bancaire_id)
      TABLES.paiements_assurance_maladie_mouvements = toutes.filter((a) => a.ligne_bancaire_id !== args.p_ligne_bancaire_id)
      break
    }
    case 'importer_factures_assurance_maladie': {
      const imp = (args.p_import ?? {}) as { lots?: Ligne[]; agregats?: Ligne[] }
      const lots = imp.lots ?? []
      const dates = lots.map((l) => String(l.cree_le)).sort()
      const importLigne = {
        id: idDuBanc(), dossier_id: args.p_dossier_id, premier_lot_le: dates[0] ?? null, dernier_lot_le: dates[dates.length - 1] ?? null,
        nombre_de_lots: lots.length, nombre_de_factures: lots.reduce((s, l) => s + Number(l.nombre_de_factures ?? 0), 0),
        importe_par: session.user.id, importe_le: new Date().toISOString(),
      }
      TABLES.imports_factures_assurance_maladie = [...(TABLES.imports_factures_assurance_maladie ?? []), importLigne]
      TABLES.factures_assurance_maladie = [...(TABLES.factures_assurance_maladie ?? []), ...(imp.agregats ?? []).map((t) => ligneNeuve('factures_assurance_maladie', {
        dossier_id: args.p_dossier_id, import_id: importLigne.id, date_creation_lot: t.date_creation_lot, part: t.part, regime: t.regime ?? null,
        caisse: t.caisse ?? null, organisme_complementaire: t.organisme_complementaire ?? null, montant_centimes: t.montant_centimes,
        nombre_de_lots: t.nombre_de_lots, nombre_de_factures: t.nombre_de_factures,
      }))]
      data = importLigne
      break
    }
    // `changer_droits_acces` : chaque droit non nul posé sur l'accès, les autres inchangés ; rend l'accès tel qu'écrit. La trace des
    // droits (P1-trace) n'est pas imitée.
    case 'changer_droits_acces': {
      const colonnes: Record<string, string> = {
        p_ventes: 'droit_ventes', p_banque: 'droit_banque', p_caisse: 'droit_caisse', p_comptes: 'droit_comptes',
        p_achats: 'droit_achats', p_frais: 'droit_frais', p_documents: 'droit_documents', p_dossier: 'droit_dossier',
      }
      const champs = Object.fromEntries(Object.entries(colonnes).filter(([p]) => typeof args[p] === 'boolean').map(([p, c]) => [c, args[p]]))
      TABLES.memberships = (TABLES.memberships ?? []).map((m) => (m.id === args.p_membership_id ? { ...m, ...champs } : m))
      data = (TABLES.memberships ?? []).find((m) => m.id === args.p_membership_id) ?? null
      break
    }
    // LA REPRISE D'UNE BALANCE, EN DEUX TEMPS (PC6 ; relecture du dossier neuf, 18/12/2026) : le banc ne réglait pas le plan, la carte
    // relisait le défaut et s'arrêtait au premier temps. `regler_plan_du_dossier` remplace le plan ENTIER du dossier (les rôles qui
    // s'écartent du défaut), que `plan_du_dossier` rend ensuite avec l'origine « dossier » ; `enregistrer_a_nouveaux` remplace
    // l'ouverture du dossier par ses lignes, à sa date et sous sa source.
    case 'regler_plan_du_dossier':
      PLANS_REGLES_DU_BANC.set(String(args.p_dossier_id), (args.p_comptes ?? []) as Ligne[])
      data = ((args.p_comptes ?? []) as Ligne[]).length
      break
    case 'enregistrer_a_nouveaux': {
      const lignes = ((args.p_lignes ?? []) as Ligne[]).map((l) => ligneNeuve('a_nouveaux', {
        dossier_id: args.p_dossier_id, date: args.p_date, compte: l.compte, compte_origine: l.compte_origine === '' ? null : l.compte_origine,
        libelle: l.libelle ?? '', sens: l.sens, montant: Number(l.montant), source_nom: args.p_source_nom,
        source_empreinte: args.p_source_empreinte, created_at: new Date().toISOString(),
      }))
      TABLES.a_nouveaux = [...(TABLES.a_nouveaux ?? []).filter((a) => a.dossier_id !== args.p_dossier_id), ...lignes]
      data = lignes.length
      break
    }
    default:
      return null
  }
  journal(typeof data === 'number' ? data : 1)
  return { data, error: null }
}
// Une opération de caisse écrite (`enregistrer_operation_caisse`, et chaque opération d'un mois), ses lignes au brouillon citant
// l'opération, à sa date ; `remplace` : l'opération qu'elle remplace, ou nul.
function operationDeCaisseEcrite(dossierId: unknown, o: Ligne, remplace: unknown): Ligne {
  const operation = ligneNeuve('operations_caisse', {
    dossier_id: dossierId, genre: o.genre, date: o.date, montant: o.montant, categorie_id: o.categorie_id ?? null,
    taux_tva: o.taux_tva ?? null, encaissements_du_jour: o.genre === 'recette' ? (o.encaissements_du_jour ?? []) : null,
    piece_id: null, origine: CLIENT_DU_BANC ? 'client' : 'cabinet', remplace_id: remplace ?? null, cree_par: session.user.id,
    cree_le: new Date().toISOString(), retire_le: null, retire_par: null,
  })
  TABLES.operations_caisse = [...(TABLES.operations_caisse ?? []), operation]
  TABLES.ecritures_brouillon = [...(TABLES.ecritures_brouillon ?? []), ...lignesDuBrouillonDe(dossierId, o.date, o.ecritures, { operation_caisse_id: operation.id })]
  return operation
}
function retirerLOperation(operationId: unknown): void {
  TABLES.operations_caisse = (TABLES.operations_caisse ?? []).map((o) => (o.id === operationId
    ? { ...o, retire_le: new Date().toISOString(), retire_par: session.user.id } : o))
  TABLES.ecritures_brouillon = (TABLES.ecritures_brouillon ?? []).filter((b) => b.operation_caisse_id !== operationId)
}

// LES FONCTIONS DE LA VENTE (levier `banc-ecritures`, seconde passe du 28/11/2026) : la facture, son avoir, ses encaissements et leur
// contre-passation ; le devis, sa réponse, la facture et l'acompte qu'on en tire. Même règle que `rpcDesGestes` : l'EFFET seul, d'après
// le texte exporté (`enregistrer_facture` de `dossier_du_cabinet`, `annuler_encaissement` de `registre_virement_mixte`, les fonctions du
// devis de `devis_citent_un_contact` et `devis_du_client`), jamais un refus ni un contrôle de montant. Le numéro suit le modèle par
// défaut de la série (`MODELES_PAR_DEFAUT`) : le cabinet valide dans celle du mandataire, le client dans la sienne, comme
// `attribuer_numero_facture` ; le compteur est le plus grand numéro servi de ce début, plus un.
function numeroDuBanc(table: string, dossierId: unknown, modele: string, annee: string): string {
  const prefixe = modele.split('{N')[0].replace('{AAAA}', annee)
  const servis = (TABLES[table] ?? []).filter((f) => f.dossier_id === dossierId && typeof f.numero === 'string' && f.numero.startsWith(prefixe))
    .map((f) => Number(String(f.numero).slice(prefixe.length))).filter((n) => Number.isInteger(n))
  return `${prefixe}${String(Math.max(0, ...servis) + 1).padStart(4, '0')}`
}
// Les lignes d'une facture, remplacées en entier (`delete` puis `insert`, comme la fonction), dans l'ordre reçu.
function lignesDeLaFactureEcrites(factureId: unknown, lignes: unknown): void {
  const recues = (Array.isArray(lignes) ? lignes : []) as Ligne[]
  TABLES.facture_lignes = [
    ...(TABLES.facture_lignes ?? []).filter((l) => l.facture_id !== factureId),
    ...recues.map((l, i) => ligneNeuve('facture_lignes', { facture_id: factureId, ordre: i + 1, reprise_facture_id: null, ...l })),
  ]
}
// Ce que la validation fige d'une facture (A7a), lu comme la base le lit : le statut de TVA du dossier, sa dénomination, la version
// en vigueur de ses paramètres et son RIB, le mandataire quand le cabinet valide. Le logo n'est pas servi : aucun ne se fige.
function mentionsFigeesDuBanc(dossierId: unknown): Ligne {
  const dossier = (TABLES.dossiers ?? []).find((d) => d.id === dossierId) ?? {}
  const versions = (TABLES.parametres_facturation ?? []).filter((v) => v.dossier_id === dossierId)
  const courante = versions[versions.length - 1] ?? {}
  return {
    mentions_figees: true, statut_tva: dossier.statut_tva ?? null, article_exoneration: dossier.article_exoneration ?? null,
    numero_tva_attribue: dossier.numero_tva_attribue ?? false, numero_tva_imprime: null,
    denomination_imprimee: dossier.denomination_imprimee ?? null, forme_juridique: dossier.forme_juridique ?? null,
    capital: dossier.capital ?? null, rcs_ville: dossier.rcs_ville ?? null, mentions_identite: dossier.mentions_identite ?? null,
    parametres_id: courante.id ?? null, moyen_prefere: courante.moyen_prefere ?? null, escompte: courante.escompte ?? null,
    penalites: courante.penalites ?? null, mentions_complementaires: courante.mentions_complementaires ?? null,
    pied_de_page: courante.pied_de_page ?? null, logo_chemin: null, logo_sha256: null,
    rib_parametres_id: null, iban_imprime: null, bic_imprime: null, titulaire_imprime: null,
    mandataire_nom: CLIENT_DU_BANC ? null : 'JD Consult',
  }
}
function rpcDesVentes(nom: string, args?: Ligne): { data: unknown; error: null } | null {
  if (!ecrituresTenues() || !args) return null
  semerSousLeLevier()
  const maintenant = new Date().toISOString()
  const factures = () => TABLES.factures_emises ?? []
  const emetteur = CLIENT_DU_BANC ? 'client' : 'mandataire'
  let data: unknown = null
  switch (nom) {
    case 'enregistrer_facture': {
      const p = (args.p_facture ?? {}) as Ligne
      let id = args.p_facture_id as string | null
      if (id == null) {
        // Un avoir reprend de sa facture ses parties et ce qu'elle dit de l'opération ; l'appelant donne la date, le motif, les
        // mentions et les montants.
        const origine = p.type === 'avoir' ? factures().find((f) => f.id === p.facture_origine_id) : undefined
        const reprises = origine ? Object.fromEntries(Object.entries(origine).filter(([k]) => /^(tiers_|livraison_|type_client|code_service|numero_engagement|nature_operation|date_prestation|periode_|emetteur_|contact_id)/.test(k))) : {}
        const neuve = ligneNeuve('factures_emises', {
          ...reprises, ...p, dossier_id: args.p_dossier_id, type: p.type ?? 'facture', statut: 'brouillon', numero: null,
          source_de_la_vente: false, acompte: false, created_by: session.user.id, created_at: maintenant,
        })
        TABLES.factures_emises = [...factures(), neuve]
        id = String(neuve.id)
      } else {
        TABLES.factures_emises = factures().map((f) => (f.id === id ? { ...f, ...p } : f))
      }
      lignesDeLaFactureEcrites(id, args.p_lignes)
      let numero: string | null = null
      if (args.p_valider === true) {
        const facture = factures().find((f) => f.id === id) ?? {}
        const type = facture.type === 'avoir' ? 'avoir' : 'facture'
        numero = numeroDuBanc('factures_emises', args.p_dossier_id, MODELES_PAR_DEFAUT[emetteur][type], String(facture.date_emission ?? '').slice(0, 4))
        TABLES.factures_emises = factures().map((f) => (f.id === id ? {
          ...f, statut: 'validee', numero, validated_at: maintenant, valide_par: session.user.id, option_debits: false,
          ...mentionsFigeesDuBanc(args.p_dossier_id),
        } : f))
      }
      data = [{ facture_id: id, numero }]
      break
    }
    case 'supprimer_brouillon_facture':
      TABLES.factures_emises = factures().filter((f) => f.id !== args.p_facture_id)
      TABLES.facture_lignes = (TABLES.facture_lignes ?? []).filter((l) => l.facture_id !== args.p_facture_id)
      data = args.p_facture_id
      break
    // `enregistrer_encaissement` : l'encaissement et ses parts par taux, telles que l'écran les envoie.
    case 'enregistrer_encaissement': {
      const encaissement = ligneNeuve('encaissements_factures', {
        dossier_id: args.p_dossier_id, facture_id: args.p_facture_id, date_encaissement: args.p_date, montant: args.p_montant,
        moyen: args.p_moyen, ligne_bancaire_id: args.p_ligne_bancaire_id ?? null, annule_id: null, motif: null,
        cree_par: session.user.id, cree_le: maintenant, retire_le: null, retire_par: null, compte_contrepartie: null,
      })
      TABLES.encaissements_factures = [...(TABLES.encaissements_factures ?? []), encaissement]
      TABLES.encaissements_factures_taux = [...(TABLES.encaissements_factures_taux ?? []),
        ...((args.p_repartition ?? []) as Ligne[]).map((r) => ({ encaissement_id: encaissement.id, dossier_id: args.p_dossier_id, taux: r.taux, montant: r.montant }))]
      data = encaissement.id
      break
    }
    // `annuler_encaissement` : la contre-passation, montant pour montant, qui cite l'encaissement qu'elle défait, et ses parts opposées.
    case 'annuler_encaissement': {
      const cible = (TABLES.encaissements_factures ?? []).find((e) => e.id === args.p_encaissement_id)
      if (!cible) return null
      const annulation = ligneNeuve('encaissements_factures', {
        ...cible, id: idDuBanc(), date_encaissement: args.p_date, montant: -Number(cible.montant), annule_id: cible.id, motif: args.p_motif,
        ligne_bancaire_id: args.p_ligne_bancaire_id ?? null, cree_par: session.user.id, cree_le: maintenant, retire_le: null, retire_par: null,
      })
      TABLES.encaissements_factures = [...(TABLES.encaissements_factures ?? []), annulation]
      TABLES.encaissements_factures_taux = [...(TABLES.encaissements_factures_taux ?? []),
        ...(TABLES.encaissements_factures_taux ?? []).filter((t) => t.encaissement_id === cible.id)
          .map((t) => ({ ...t, encaissement_id: annulation.id, montant: -Number(t.montant) }))]
      data = annulation.id
      break
    }
    case 'retirer_encaissement':
      TABLES.encaissements_factures = (TABLES.encaissements_factures ?? []).map((e) => (e.id === args.p_encaissement_id
        ? { ...e, retire_le: maintenant, retire_par: session.user.id } : e))
      break
    // `enregistrer_devis` : le brouillon créé ou réécrit (ses lignes dans la colonne `lignes`), émis avec son numéro quand on l'émet.
    case 'enregistrer_devis': {
      const p = (args.p_devis ?? {}) as Ligne
      const devis = () => TABLES.devis ?? []
      let id = args.p_devis_id as string | null
      if (id == null) {
        const neuf = ligneNeuve('devis', {
          ...p, dossier_id: args.p_dossier_id, numero: null, statut: 'brouillon', lignes: args.p_lignes, cree_par: session.user.id, cree_le: maintenant,
          emis_par: null, emis_le: null, reponse: null, date_reponse: null, decide_par: null, decide_le: null,
        })
        TABLES.devis = [...devis(), neuf]
        id = String(neuf.id)
      } else TABLES.devis = devis().map((d) => (d.id === id ? { ...d, ...p, lignes: args.p_lignes } : d))
      let numero: string | null = null
      if (args.p_emettre === true) {
        const ecrit = devis().find((d) => d.id === id) ?? {}
        numero = numeroDuBanc('devis', args.p_dossier_id, 'D{AAAA}-{N:4}', String(ecrit.date_emission ?? '').slice(0, 4))
        TABLES.devis = devis().map((d) => (d.id === id ? { ...d, statut: 'emis', numero, emis_par: session.user.id, emis_le: maintenant } : d))
      }
      data = [{ devis_id: id, numero }]
      break
    }
    case 'supprimer_brouillon_devis':
      TABLES.devis = (TABLES.devis ?? []).filter((d) => d.id !== args.p_devis_id)
      data = args.p_devis_id
      break
    case 'decider_devis':
      TABLES.devis = (TABLES.devis ?? []).map((d) => (d.id === args.p_devis_id
        ? { ...d, reponse: args.p_reponse, date_reponse: args.p_date, decide_par: session.user.id, decide_le: maintenant } : d))
      data = (TABLES.devis ?? []).find((d) => d.id === args.p_devis_id) ?? null
      break
    // `facturer_devis` et `facturer_acompte_devis` : un brouillon de facture tiré du devis, lié au devis par `devis_factures` sous son
    // rôle. Ses lignes, par le module que la base redit (lib/acompteDevis.ts) : l'acompte par `preparerAcompte`, la finale par
    // `lignesDeLaFinale`, qui reprend chaque acompte validé du devis.
    case 'facturer_devis':
    case 'facturer_acompte_devis': {
      const devis = (TABLES.devis ?? []).find((d) => d.id === args.p_devis_id)
      if (!devis) return null
      const acompte = nom === 'facturer_acompte_devis'
      const lignesDevis = (devis.lignes ?? []) as unknown as LigneDuDevisPourAcompte[]
      const acomptesValides: AcompteValide[] = (TABLES.devis_factures ?? []).filter((l) => l.devis_id === devis.id && l.role === 'acompte')
        .map((l) => factures().find((f) => f.id === l.facture_id && f.statut === 'validee')).filter((f): f is Ligne => f != null)
        .map((f) => ({
          id: String(f.id), numero: String(f.numero), date: String(f.date_emission),
          lignes: (TABLES.facture_lignes ?? []).filter((x) => x.facture_id === f.id) as unknown as AcompteValide['lignes'],
        }))
      let lignes: Ligne[]
      if (acompte) {
        const prepare = preparerAcompte({
          numeroDevis: String(devis.numero ?? ''), lignesDevis, acomptesValides, demande: args.p_demande as DemandeAcompte,
          etat: { accepte: true, finaleActive: false, acompteEnBrouillon: false, mode: 'tresorerie' },
        })
        if (!prepare.ok) return null
        lignes = prepare.lignes as unknown as Ligne[]
      } else lignes = lignesDeLaFinale(lignesDevis, acomptesValides) as unknown as Ligne[]
      const totaux = calculerTotaux(lignes as never)
      const parties = Object.fromEntries(Object.entries(devis).filter(([k]) => /^(tiers_|livraison_|type_client|code_service|numero_engagement|nature_operation|date_prestation|periode_|emetteur_|contact_id|mentions_legales)/.test(k)))
      const facture = ligneNeuve('factures_emises', {
        ...parties, dossier_id: args.p_dossier_id, type: 'facture', statut: 'brouillon', numero: null, date_emission: maintenant.slice(0, 10),
        source_de_la_vente: false, acompte, date_versement_acompte: acompte ? (args.p_date_versement ?? null) : null,
        montant_ht: totaux.montant_ht, montant_tva: totaux.montant_tva, montant_ttc: totaux.montant_ttc,
        created_by: session.user.id, created_at: maintenant,
      })
      TABLES.factures_emises = [...factures(), facture]
      lignesDeLaFactureEcrites(facture.id, lignes)
      TABLES.devis_factures = [...(TABLES.devis_factures ?? []), {
        id: idDuBanc(),
        dossier_id: args.p_dossier_id, devis_id: devis.id, facture_id: facture.id, cree_par: session.user.id, cree_le: maintenant, role: acompte ? 'acompte' : 'finale',
      }]
      data = facture.id
      break
    }
    // LES FICHES DES CLIENTS (« Clients », 02/12/2026, VENTE2) : `enregistrer_contact` crée ou réécrit TOUS les champs reçus,
    // `retirer_contact`, `reprendre_contact` et `effacer_contact` posent leur marque, `importer_contacts` crée chaque ligne d'un
    // tenant ; chacune rend ce que la base rend (la ligne écrite, les identifiants créés). L'effet seul : ni refus, ni unicité.
    case 'enregistrer_contact':
    case 'importer_contacts': {
      const contacts = () => TABLES.contacts ?? []
      const creer = (c: Ligne): Ligne => {
        const rang = contacts().filter((d) => d.dossier_id === args.p_dossier_id).length + 1
        const neuf = ligneNeuve('contacts', {
          ...c, dossier_id: args.p_dossier_id, genre: 'client', dossier_client_id: null, delie_le: null, delie_par: null,
          retire_le: null, retire_par: null, efface_le: null, efface_par: null, cree_par: session.user.id, cree_le: maintenant,
          modifie_par: null, modifie_le: null, code_client: `C${String(rang).padStart(5, '0')}`,
        })
        TABLES.contacts = [...contacts(), neuf]
        return neuf
      }
      if (nom === 'importer_contacts') {
        data = ((args.p_contacts ?? []) as Ligne[]).map((c) => creer(c).id)
        break
      }
      const id = args.p_contact_id as string | null
      if (id == null) data = creer((args.p_contact ?? {}) as Ligne)
      else {
        TABLES.contacts = contacts().map((c) => (c.id === id ? { ...c, ...(args.p_contact as Ligne), modifie_par: session.user.id, modifie_le: maintenant } : c))
        data = contacts().find((c) => c.id === id) ?? null
      }
      break
    }
    case 'retirer_contact':
    case 'reprendre_contact':
    case 'effacer_contact': {
      const id = args.p_contact_id
      const marque: Ligne = nom === 'retirer_contact' ? { retire_le: maintenant, retire_par: session.user.id }
        : nom === 'reprendre_contact' ? { retire_le: null, retire_par: null, modifie_le: maintenant, modifie_par: session.user.id }
          : {
            efface_le: maintenant, efface_par: session.user.id, retire_le: null, retire_par: null, type_client: null, adresse: null,
            siren: null, siret: null, adresse_electronique: null, code_service: null, email: null, delai_paiement_jours: null, observations: null,
            nom: `Contact effacé le ${maintenant.slice(8, 10)}/${maintenant.slice(5, 7)}/${maintenant.slice(0, 4)}`,
          }
      TABLES.contacts = (TABLES.contacts ?? []).map((c) => (c.id === id ? { ...c, ...marque } : c))
      data = (TABLES.contacts ?? []).find((c) => c.id === id) ?? null
      break
    }
    default:
      return null
  }
  JOURNAL_DES_ECRITURES.push({ genre: `rpc ${nom}`, table: '', lignes: 1, filtresNonTenus: [] })
  return { data, error: null }
}

// Les fonctions que le banc jouait avant le levier (les paramètres, les écritures libres, les réglages de l'export) écrivent avec ou
// sans lui ; sous lui, elles se disent aussi au journal.
function journaliserLaFonction<T>(nom: string, rendu: T | null): T | null {
  if (rendu !== null && ecrituresTenues()) JOURNAL_DES_ECRITURES.push({ genre: `rpc ${nom}`, table: '', lignes: 1, filtresNonTenus: [] })
  return rendu
}

function requete(table: string) {
  const filtres: Filtre[] = []
  let tete = false
  let unique: 'single' | 'maybe' | null = null
  let debut = 0
  let fin = Number.MAX_SAFE_INTEGER
  const sur = (col: string, test: (v: unknown) => boolean): Filtre => (l) => !(col in l) || test(l[col])
  const chaine: Record<string, unknown> = {}
  const soi = () => chaine
  // Sous le levier `banc-ecritures` seulement (voir `appliquerEcriture`) : l'écriture demandée, ses filtres que le banc ne tient
  // pas, et si un `select` la suit. Sans lui, rien de tout cela n'est posé et la chaîne répond comme hier.
  let operation: OperationDuBanc | null = null
  let retour = false
  let colonnes = ''
  const nonTenus: string[] = []
  const ecriture = (genre: OperationDuBanc['genre']) => (valeurs?: unknown, options?: Ligne) => {
    REQUETES_PARTIES.push({ genre, cible: table, valeurs: genre === 'delete' ? null : copieDe(valeurs) })
    if (ecrituresTenues()) operation = genre === 'delete' ? { genre, valeurs: null, options: valeurs as Ligne | undefined } : { genre, valeurs, options }
    return chaine
  }
  const nonTenu = (nom: string) => (...a: unknown[]) => {
    if (operation) nonTenus.push(`${nom}(${a.map((x) => JSON.stringify(x)).join(', ')})`)
    return chaine
  }
  const compare = (x: unknown, v: unknown) => (typeof x === 'number' && typeof v === 'number' ? x - v : String(x).localeCompare(String(v)))
  Object.assign(chaine, {
    select: (c?: string, options?: { head?: boolean }) => { colonnes = c ?? ''; tete = !!options?.head; retour = true; return chaine },
    insert: ecriture('insert'), update: ecriture('update'), upsert: ecriture('upsert'), delete: ecriture('delete'),
    // LA JOINTURE DES LIGNES DE FACTURE (étape VF4c2) : `facture_lignes` se filtre sur une colonne de SA facture
    // (`factures_emises.dossier_id`, `factures_emises.source_de_la_vente` — lib/ventesFactureesLecture.ts), qu'une ligne ne
    // porte pas. `sur` laissait passer toute colonne absente : chaque lecture des ventes facturées recevait les lignes de
    // TOUTES les factures du banc, et se disait incomplète. Jugée ici sur la facture de la ligne, comme la base.
    eq: (c: string, v: unknown) => {
      if (c.startsWith('factures_emises.')) {
        const champ = c.slice('factures_emises.'.length)
        filtres.push((l) => (TABLES.factures_emises ?? []).some((f) => f.id === l.facture_id && f[champ] === v))
      } else filtres.push(sur(c, (x) => x === v))
      return chaine
    },
    neq: (c: string, v: unknown) => { filtres.push(sur(c, (x) => x !== v)); return chaine },
    in: (c: string, vs: unknown[]) => { filtres.push(sur(c, (x) => vs.includes(x))); return chaine },
    is: (c: string, v: unknown) => { filtres.push(sur(c, (x) => x === v)); return chaine },
    not: (c: string, op: string, v: unknown) => { filtres.push(sur(c, (x) => (op === 'is' ? x !== v : true))); return chaine },
    gte: (c: string, v: string) => { filtres.push(sur(c, (x) => x == null || String(x) >= v)); return chaine },
    lte: (c: string, v: string) => { filtres.push(sur(c, (x) => x == null || String(x) <= v)); return chaine },
    // Une écriture tient `gt` et `lt` ; une lecture les ignore, comme hier. Les autres filtres d'une écriture sont nommés au journal.
    gt: (c: string, v: unknown) => { if (operation) filtres.push(sur(c, (x) => x != null && compare(x, v) > 0)); return chaine },
    lt: (c: string, v: unknown) => { if (operation) filtres.push(sur(c, (x) => x != null && compare(x, v) < 0)); return chaine },
    like: nonTenu('like'), ilike: nonTenu('ilike'), or: nonTenu('or'), filter: nonTenu('filter'), match: nonTenu('match'),
    contains: nonTenu('contains'), order: soi, limit: soi,
    range: (d: number, f: number) => { debut = d; fin = f; return chaine },
    single: () => { unique = 'single'; return chaine },
    maybeSingle: () => { unique = 'maybe'; return chaine },
    then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => {
      if (table === 'ecritures_libres' || table === 'ecritures_brouillon') ecrituresFigeesDuBanc()
      if (operation && refuseeParLeBanc(table)) {
        JOURNAL_DES_ECRITURES.push({ genre: `${operation.genre} refusé`, table, lignes: 0, filtresNonTenus: [] })
        operation = null
        return Promise.resolve({ data: null, error: ERREUR_DU_BANC, count: null, status: 400, statusText: 'Bad Request' }).then(suite, echec)
      }
      if (operation) {
        const ecrites = appliquerEcriture(table, operation, filtres, nonTenus)
        const data = !retour ? null : unique ? (ecrites[0] ?? null) : ecrites
        const compte = operation.options?.count === 'exact' ? ecrites.length : null
        operation = null
        return Promise.resolve({ data, error: null, count: compte, status: 200, statusText: 'OK' }).then(suite, echec)
      }
      // `notes_de_frais.millesime_du_bareme` (la préparée n° 60) n'est rendue qu'à une lecture qui la nomme : le drapeau baissé, la
      // lecture ne la demande pas et l'écran la reçoit absente, comme aujourd'hui (le banc rend sinon les lignes entières).
      const lignes = lignesDuBanc(table).filter((l) => filtres.every((f) => f(l))).map((l) => (table === 'notes_de_frais'
        && 'millesime_du_bareme' in l && !colonnes.includes('millesime_du_bareme')
        ? Object.fromEntries(Object.entries(l).filter(([k]) => k !== 'millesime_du_bareme')) : l))
      let reponse: unknown
      if (unique) reponse = { data: lignes[0] ?? null, error: null }
      else if (tete) reponse = { data: null, error: null, count: lignes.length }
      // Sous l'année de charge, une page de 1 000 lignes au plus, comme PostgREST : `lireTout` fait ses vraies pages.
      else if (CHARGE_DU_BANC) reponse = { data: lignes.slice(debut, Math.min(fin, debut + LIGNES_PAR_PAGE_DE_POSTGREST - 1) + 1), error: null, count: lignes.length }
      else reponse = { data: lignes.slice(debut, fin + 1), error: null, count: lignes.length }
      // Les réglages de l'export (voir `rpcDesReglagesDExport`) : la lecture refusée, ou rendue après trois secondes.
      const reglages = table === 'reglages_d_export' ? levierDuBanc('banc-reglages-export') : null
      if (reglages === 'refusee') reponse = { data: null, error: { message: 'permission denied for table reglages_d_export', code: '42501' }, count: null }
      if (reglages === 'lente') return new Promise((r) => setTimeout(() => r(reponse), 3000)).then(suite, echec)
      // UNE LECTURE REFUSÉE OU LENTE, POUR TOUTE TABLE (02/12/2026) : `banc-lecture-refusee` et `banc-lecture-lente` portent une liste
      // de tables séparées par des virgules (`*` pour toutes, la lente seulement) ; la refusée rend l'erreur de la RLS, la lente rend
      // sa réponse après quatre secondes. Ce qu'un écran dit d'une lecture qui manque, et les gestes qu'il retient pendant ce temps.
      const tablesDuLevier = (nom: string) => (levierDuBanc(nom) ?? '').split(',').map((c) => c.trim()).filter(Boolean)
      if (tablesDuLevier('banc-lecture-refusee').includes(table)) {
        reponse = { data: null, error: { message: `permission denied for table ${table}`, code: '42501', details: null, hint: null }, count: null }
      }
      // LA LECTURE PARTIELLE (02/12/2026) : `banc-lecture-partielle` (une liste de tables, `*` pour toutes) annonce une ligne de plus
      // que ce qu'il rend, comme un PostgREST plafonné qui le tait ; `lireTout` le voit et l'écran doit le dire, sans geste.
      const partielles = tablesDuLevier('banc-lecture-partielle')
      if ((partielles.includes(table) || partielles.includes('*')) && typeof (reponse as { count?: unknown }).count === 'number') {
        reponse = { ...(reponse as object), count: (reponse as { count: number }).count + 1 }
      }
      const lentes = tablesDuLevier('banc-lecture-lente')
      if (lentes.includes(table) || lentes.includes('*')) return new Promise((r) => setTimeout(() => r(reponse), 4000)).then(suite, echec)
      return Promise.resolve(reponse).then(suite, echec)
    },
  })
  return chaine
}

const session = { user: { id: 'u1', email: CLIENT_DU_BANC ? 'client@exemple.fr' : 'cabinet@exemple.fr' }, access_token: 'faux' }
const SANS_SESSION_DU_BANC = typeof localStorage === 'undefined' ? false : localStorage.getItem('banc-sans-session') === '1'
/** Le seul mot de passe que la connexion du banc accepte (levier `banc-sans-session`). */
const MOT_DE_PASSE_DU_BANC = 'Banc-Praticien-2026!'
const SESSION_DU_BANC = { ouverte: !SANS_SESSION_DU_BANC }
const ABONNES_DE_LA_SESSION = new Set<(evenement: string, s: typeof session | null) => void>()
const sessionOuverte = () => (SESSION_DU_BANC.ouverte ? session : null)

// `couverture_du_releve` : les mois (au premier jour) où le relevé du dossier porte un mouvement ;
// `droits_sur_le_dossier` : comme en base, le cabinet gère les ventes et la banque ; un client, selon les cases de son
// accès (`memberships`).
// La quatrième clé de `etat_facture_electronique` (étape C3, en production depuis le 07/11/2026) : des PHASES, jamais une période
// calculée — le statut du dossier, ses régimes d'e-reporting actifs et leurs fréquences, ses déclarations actives récentes. L'atelier
// de conseil (d7) a un régime confirmé (transactions et paiements chaque mois) et la première période des ventes déjà déclarée :
// la carte dit « prête » pour les achats et les paiements, « déclarée le … » pour les ventes. Le cabinet infirmier (d1) n'en a
// aucun : « régime pas encore confirmé », la phrase la plus longue du volet. Un autre dossier rend la fonction d'hier (sans la clé).
function ereportingDuBanc(dossierId: string | undefined): { ereporting?: unknown } {
  if (dossierId !== 'd7' && dossierId !== 'd1') return {}
  const statut = dossierId === 'd7'
    ? { statut_tva: 'redevable', article_exoneration: null, tva_periodicite: 'trimestrielle', tva_sur_debits: false }
    : { statut_tva: 'exonere', article_exoneration: 'cgi_261_4_1', tva_periodicite: 'trimestrielle', tva_sur_debits: false }
  return {
    ereporting: {
      statut_du_dossier: statut,
      regimes: dossierId === 'd7'
        ? [{ depuis: '2026-01-01', ...statut, frequence_transactions: 'mois', frequence_paiements: 'mois' }]
        : [],
      declarations: dossierId === 'd7'
        ? [{ objet: 'ventes', debut: '2027-09-01', fin: '2027-09-30', declaree_le: '2026-11-02T09:30:00+01:00' }]
        : [],
    },
  }
}

function rpcDuBanc(nom: string, dossierId: string | undefined): { data: unknown; error: null | { message: string } } {
  if (nom === 'couverture_du_releve') {
    const mois = new Set((TABLES.lignes_bancaires ?? []).filter((l) => l.dossier_id === dossierId)
      .map((l) => String(l.date).slice(0, 7) + '-01'))
    return { data: [...mois].sort(), error: null }
  }
  if (nom === 'droits_sur_le_dossier') {
    const acces = (TABLES.memberships ?? []).find((m) => m.dossier_id === dossierId && m.user_id === session.user.id)
    const droits = {
      cabinet: !CLIENT_DU_BANC,
      membre: acces !== undefined,
      ventes: !CLIENT_DU_BANC || acces?.droit_ventes === true,
      banque: !CLIENT_DU_BANC || acces?.droit_banque === true,
      caisse: !CLIENT_DU_BANC || acces?.droit_caisse === true,
      // La case « Comptes » (étape C4a, en production depuis le 07/11/2026) : la clé que la fonction rend depuis.
      comptes: !CLIENT_DU_BANC || acces?.droit_comptes === true,
      // Les trois cases de B1 (`achats`, `frais`, `documents`), que les écrans de B3a, B5, B8 et de LM6 relisent à la base.
      achats: !CLIENT_DU_BANC || acces?.droit_achats === true,
      frais: !CLIENT_DU_BANC || acces?.droit_frais === true,
      documents: !CLIENT_DU_BANC || acces?.droit_documents === true,
      // La case « Dossier » (B6) : la clé que la fonction rend depuis le 06/12/2026 ; `lit_le_dossier` n'est appelé par aucun écran.
      dossier: !CLIENT_DU_BANC || acces?.droit_dossier === true,
    }
    return { data: droits, error: null }
  }
  // « Mes lettres de mission » (LM6) : la valeur que `lettres_de_mission_du_client` rend (vingt-six clés par lettre, rien d'une
  // autre), sous la case « Documents » — sans elle, le refus de la base (42501). Le cabinet infirmier a deux lettres : l'ancienne,
  // acceptée sur papier puis remplacée ; la dernière, proposée, pas encore acceptée.
  if (nom === 'lettres_de_mission_du_client') {
    const acces = (TABLES.memberships ?? []).find((m) => m.dossier_id === dossierId && m.user_id === session.user.id)
    if (CLIENT_DU_BANC && acces?.droit_documents !== true) return { data: null, error: { message: 'Accès refusé à ce dossier.', code: '42501' } as { message: string } }
    return { data: { dossier_du_cabinet_designe: true, lettres: dossierId === 'd1' ? LETTRES_DU_CLIENT_D1 : [] }, error: null }
  }
  // `etat_facture_electronique` (espace client, étape A6b2) : la plateforme du client et Super PDP, reliés ou non, et l'adresse de
  // réception COURANTE (la version qu'aucune autre ne remplace), comme la fonction en base — jamais un secret, un identifiant de
  // connexion ni une adresse de service. Le cabinet infirmier (d1) a sa plateforme et son adresse déclarée sans vérification :
  // « Active », non vérifiée ; l'atelier de conseil (d7) a la sienne et une adresse qui ne prend effet qu'en 2027 : « À
  // compléter », « À venir » ; un autre dossier n'a rien. Les identifiants sont des UUID, que le module de l'état exige.
  if (nom === 'etat_facture_electronique') {
    const uuidDuBanc = (texte: string) => {
      const hex = [...texte].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('').padEnd(32, '0').slice(0, 32)
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
    }
    const versions = (TABLES.adresses_reception ?? []).filter((a) => a.dossier_id === dossierId)
    const courante = versions.find((a) => !versions.some((b) => b.remplace_id === a.id))
    const connexion = dossierId === 'd1' ? CONNEXION_PLATEFORME_D1 : dossierId === 'd7' ? CONNEXION_PLATEFORME_D7 : null
    const superpdp = dossierId === 'd1' || dossierId === 'd7'
    return {
      data: {
        plateforme: connexion === null
          ? { reliee: false, nom: null, creee_le: null, derniere_recuperation: null, statuts_lus_le: null }
          : {
            reliee: true, nom: connexion.nom, creee_le: connexion.created_at, derniere_recuperation: connexion.derniere_recuperation,
            statuts_lus_le: connexion.cycle_vie_lu_le,
          },
        superpdp: superpdp ? { relie: true, depuis: '2026-09-05T14:00:00+02:00' } : { relie: false, depuis: null },
        ...ereportingDuBanc(dossierId),
        adresse: courante === undefined ? null : {
          id: uuidDuBanc(String(courante.id)), forme: courante.forme, identifiant: courante.identifiant,
          plateforme: courante.plateforme, prise_effet: courante.prise_effet, verification: courante.verification,
          verifiee_le: courante.verifiee_le, auteur: uuidDuBanc(String(courante.auteur)), cree_le: courante.cree_le,
        },
      },
      error: null,
    }
  }
  // `dernier_changement_de_rib` (espace client, étape A5b3b) : le jour à Paris, le geste, l'auteur, l'état et l'effet du dernier
  // changement du RIB des factures, jamais le RIB — comme la fonction en base. Les jours se comptent à partir d'AUJOURD'HUI (l'avis
  // dure trente jours : des dates figées s'éteindraient). L'atelier de conseil (d7), que le client des passes porte : un RIB proposé
  // depuis un accès client, il y a trois jours, sur un RIB confirmé qui reste en vigueur — attente au cabinet comme chez le client.
  // Le cabinet infirmier (d1) : un RIB proposé il y a quarante jours, que le cabinet voit encore (il attend son geste) et que le
  // client — qui n'y porte aucune case — ne lit pas. d2 : posé par le cabinet il y a dix jours ; d3 : retiré il y a deux jours ;
  // d4 : une réponse illisible (la ligne discrète) ; d5 : changé il y a vingt-neuf jours (le dernier jour) ; d6 : il y a trente
  // jours (plus rien) ; les autres dossiers n'ont jamais changé de RIB.
  if (nom === 'dernier_changement_de_rib') {
    const jourDeParis = (decalage: number) => new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date(Date.now() - decalage * 86_400_000))
    const rendu = (jour: string, geste: string, auteur: string, etat: string, ribEnVigueur: string) =>
      ({ data: { changement: { jour, geste, auteur, etat, rib_en_vigueur: ribEnVigueur } }, error: null })
    if (dossierId === 'd7') return rendu(jourDeParis(3), 'change', 'client', 'propose', 'inchange')
    if (dossierId === 'd1') return rendu(jourDeParis(40), 'pose', 'client', 'propose', 'aucun')
    if (dossierId === 'd2') return rendu(jourDeParis(10), 'pose', 'cabinet', 'confirme', 'pose')
    if (dossierId === 'd3') return rendu(jourDeParis(2), 'retire', 'inconnu', 'retire', 'retire')
    if (dossierId === 'd4') return { data: { changement: { jour: jourDeParis(1) } }, error: null }
    if (dossierId === 'd5') return rendu(jourDeParis(29), 'confirme', 'cabinet', 'confirme', 'change')
    if (dossierId === 'd6') return rendu(jourDeParis(30), 'confirme', 'cabinet', 'confirme', 'change')
    // d11 : un dossier ARCHIVÉ (il n'est pas dans la liste des dossiers du banc, qui n'offre que les dossiers en cours) dont un RIB
    // proposé attend toujours, depuis cinquante-cinq jours — la liste de `dossiers_au_rib_a_confirmer` le rend, marqué.
    if (dossierId === 'd11') return rendu(jourDeParis(55), 'pose', 'client', 'propose', 'aucun')
    return { data: { changement: null }, error: null }
  }
  // `dossiers_au_rib_a_confirmer` (espace client, étape A5b3d) : les dossiers dont le dernier changement du RIB est un RIB PROPOSÉ,
  // le plus ancien d'abord, puis l'identifiant — comme la fonction en base. Chaque élément reprend la réponse de
  // `dernier_changement_de_rib` ci-dessus (la même, jamais une seconde copie) : le tableau de bord et la Vue d'ensemble ne peuvent pas
  // se contredire. Le cabinet infirmier (d1, 40 jours), l'atelier (d7, 3 jours) et un dossier archivé (d11, 55 jours, au nom long).
  // Le levier `banc-rib-liste` (localStorage, lu à chaque appel) joue les autres états : « refusee » (le refus de la fonction),
  // « illisible » (une valeur d'une autre forme), « vide » (aucun dossier n'attend).
  if (nom === 'dossiers_au_rib_a_confirmer') {
    const levier = typeof localStorage === 'undefined' ? null : localStorage.getItem('banc-rib-liste')
    if (levier === 'refusee') return { data: null, error: { message: 'Seul le cabinet lit les RIB à confirmer.' } }
    if (levier === 'illisible') return { data: { dossiers: 'pas une liste' }, error: null }
    // Le cabinet neuf (`banc-cabinet-neuf`) n'a aucun des dossiers du banc : aucun n'attend sa confirmation. Sans cela, ses huit modules
    // ouverts, son tableau de bord nommait trois dossiers d'un autre cabinet (parcoursDuCabinetNeuf.mjs, 19/12/2026).
    if (levier === 'vide' || CABINET_NEUF_DU_BANC) return { data: { dossiers: [] }, error: null }
    const uuid = (texte: string) => {
      const hex = [...texte].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('').padEnd(32, '0').slice(0, 32)
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
    }
    const NOMS_ARCHIVES: Record<string, string> = { d11: 'Société civile de moyens des cabinets infirmiers associés de la vallée' }
    const elements = ['d11', 'd1', 'd7'].map((id) => {
      const rendu = rpcDuBanc('dernier_changement_de_rib', id).data as { changement: { jour: string } }
      return {
        jour: rendu.changement.jour, dossier_id: uuid(id), archive: id in NOMS_ARCHIVES,
        nom: NOMS_ARCHIVES[id] ?? String(dossiers.find((d) => d.id === id)?.nom), changement: rendu.changement,
      }
    }).sort((a, b) => (a.jour < b.jour ? -1 : a.jour > b.jour ? 1 : a.dossier_id < b.dossier_id ? -1 : 1))
    return { data: { dossiers: elements.map((e) => ({ dossier_id: e.dossier_id, nom: e.nom, archive: e.archive, changement: e.changement })) }, error: null }
  }
  // `plan_du_dossier` (ligne 43, étape PC3) : le plan effectif d'un dossier, un rôle par ligne dans l'ordre du catalogue ;
  // aucun dossier du banc n'en règle un, chacun lit donc le défaut de chaque rôle, comme en base — les deux du change compris
  // depuis leur migration (12/11/2026), que la lecture exige le drapeau levé.
  // TROIS LECTURES DE L'ONGLET INFORMATIONS QUE LE BANC NE SERVAIT PAS (28/11/2026, parcours du MVP) : la réponse par défaut
  // (`false`) n'a la forme d'aucune, et chaque carte disait sa lecture manquée à chaque visite. `modele_du_cabinet` (PC5) a la forme
  // de `plan_du_dossier` : aucun cabinet du banc n'en règle un, chaque rôle a l'origine « application ». `missions_du_client` (LM5-Q2) :
  // aucun dossier du cabinet désigné, aucune lettre. `etat_de_la_numerotation` (A9a) : les quatre séries de l'année sous leur modèle
  // par défaut, rien d'émis, d'importé ni de validé — le banc ne rejoue pas la numérotation, la carte se mesure.
  if (nom === 'modele_du_cabinet') return rpcDuBanc('plan_du_dossier', dossierId)
  if (nom === 'missions_du_client') return { data: { dossier_du_cabinet_designe: false, lettres: [] }, error: null }
  if (nom === 'etat_de_la_numerotation') {
    return {
      data: (['client', 'mandataire'] as const).flatMap((emetteur) => (['facture', 'avoir'] as const).map((nature) => ({
        nature, emetteur, modele: MODELES_PAR_DEFAUT[emetteur][nature], annuel: true, depuis: null, modele_par_defaut: true, premier: 1,
        emis: null, importes: 0, valides: 0, fin: null, trous: [], refus: null, prochain_numero: null,
      }))),
      error: null,
    }
  }
  if (nom === 'plan_du_dossier') {
    return {
      // Le rôle des autres impôts (EXP58-Q6, en production depuis le 19/11/2026, 243) aussi : sans lui, le plan était
      // « incomplet », et chaque visite d'un dossier ne mesurait plus que la phrase qui le dit.
      // Les trois rôles de la sortie d'une immobilisation (SORTIE3, migration n° 30 préparée) : servis quand le banc lève
      // `ECRITURES_DES_SORTIES_PREVUES` (BANC_DRAPEAUX), comme la base les rendra après le collage — sans eux, le plan lu sous le
      // drapeau levé serait « incomplet » et aucun onglet ne se monterait.
      // Un plan réglé au banc (`regler_plan_du_dossier`, sous `banc-ecritures`) l'emporte, rôle par rôle, avec l'origine « dossier ».
      data: [...ROLES_COMPTABLES, ...ROLES_DU_CHANGE, ROLE_AUTRES_IMPOTS, ...(ECRITURES_DES_SORTIES_PREVUES ? ROLES_DE_LA_SORTIE : [])].map((r) => {
        const regle = (PLANS_REGLES_DU_BANC.get(String(dossierId)) ?? []).find((c) => c.role === r.role)
        return regle === undefined
          ? { role: r.role, compte: r.compteDefaut, libelle: r.libelleDefaut, prefixe_auxiliaire: r.prefixeAuxiliaireDefaut, origine: 'application' }
          : { role: r.role, compte: regle.compte, libelle: regle.libelle ?? r.libelleDefaut, prefixe_auxiliaire: regle.prefixe_auxiliaire ?? r.prefixeAuxiliaireDefaut, origine: 'dossier' }
      }),
      error: null,
    }
  }
  // `pieces_jointes_ecartees_du_client` (ligne 22.9) : le jour à Paris, la raison et le poids des pièces jointes écartées
  // du dossier, de la plus récente à la plus ancienne, comme la fonction en base. Le banc ne juge pas la fenêtre de 90
  // jours (l'essai en base la juge) : il mesure la carte de « Mes pièces ».
  if (nom === 'pieces_jointes_ecartees_du_client') {
    const jourAParis = (instant: string) => new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date(instant))
    return {
      data: (TABLES.pieces_jointes_ecartees ?? []).filter((e) => e.dossier_id === dossierId)
        .sort((a, b) => String(b.recue_le).localeCompare(String(a.recue_le)))
        .map((e) => ({ jour: jourAParis(String(e.recue_le)), raison: e.raison, octets: e.octets })),
      error: null,
    }
  }
  // `phase_des_exercices` (étape C2, en production depuis le 07/11/2026) : l'exercice en cours et le précédent attendent
  // leurs pièces, le troisième est validé, sa 2035 enregistrée — la forme exacte que lib/etatDuDossier.ts lit.
  if (nom === 'phase_des_exercices') {
    const annee = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric' }).format(new Date()))
    // Le dossier de démonstration dit ses exercices tels qu'ils sont : 2025 validé (sa 2035 dans l'instantané), le reste en cours.
    if (DEMONSTRATION_DU_BANC && dossierId === dossierDeCharge) {
      const valides = (TABLES.exercices_valides ?? []).filter((e) => e.dossier_id === dossierId)
      return {
        data: [annee, annee - 1, annee - 2].map((a) => {
          const v = valides.find((e) => e.annee === a)
          return v === undefined
            ? { annee: a, phase: 'pieces_attendues', valide_le: null, declaration_2035: false }
            : { annee: a, phase: 'validee', valide_le: String(v.valide_le).slice(0, 10), declaration_2035: true }
        }),
        error: null,
      }
    }
    return {
      data: [
        { annee, phase: 'pieces_attendues', valide_le: null, declaration_2035: false },
        { annee: annee - 1, phase: 'pieces_attendues', valide_le: null, declaration_2035: false },
        { annee: annee - 2, phase: 'validee', valide_le: `${annee - 1}-04-30`, declaration_2035: true },
      ],
      error: null,
    }
  }
  // `admin_du_dossier` (23Q2Q2Q1-Q1), comme la fonction en base (migration `hierarchie_comptables`) : le dossier est ouvert au compte
  // s'il est dans l'équipe du cabinet du dossier, chef, ou assigné à ce dossier — jamais par un accès client.
  // `modules_ouverts_du_dossier` (OPT1) : les modules du cabinet du dossier, dans l'ordre de la liste fermée — tous, le cabinet du
  // banc ayant tout ouvert (la table ci-dessus), pour un dossier que le banc porte.
  if (nom === 'modules_ouverts_du_dossier') {
    const dossier = (TABLES.dossiers ?? []).find((d) => d.id === dossierId)
    const ouverts = (TABLES.options_des_cabinets ?? []).filter((o) => o.cabinet_id === (dossier?.cabinet_id ?? 'cab1') && o.ouverte === true)
    return { data: MODULES_OPTIONNELS.filter((m) => ouverts.some((o) => o.module === m)), error: null }
  }
  if (nom === 'admin_du_dossier') {
    const dossier = (TABLES.dossiers ?? []).find((d) => d.id === dossierId)
    const equipe = (TABLES.cabinet_admins ?? []).find((a) => a.user_id === session.user.id && a.cabinet_id === dossier?.cabinet_id)
    const assigne = (TABLES.dossier_assignations ?? []).some((a) => a.dossier_id === dossierId && a.user_id === session.user.id)
    return { data: equipe !== undefined && (equipe.role === 'comptable_en_chef' || assigne), error: null }
  }
  // `pieces_citees_de_la_simulation` (A8Q5-Q2, migration `reprises_au_client`, en production depuis le 11/11/2026), que « Ma
  // simulation » lit : les pièces citées par un lien actif d'une facture reprise — le banc n'en porte aucune.
  if (nom === 'pieces_citees_de_la_simulation') return { data: [], error: null }
  // `pieces_hors_de_la_caisse_du_client` (A8Q5Q3Q2Q2-Q1, migration `especes_du_client_hors_des_reprises`, en production depuis le
  // 16/11/2026), que « Mes pièces » lit avant d'offrir un geste de la caisse : les pièces citées par un lien ACTIF d'une facture
  // reprise, leurs seuls identifiants, triés — comme la fonction en base. Le banc ne porte pas la table des liens (que les écrans
  // du cabinet liraient avec leurs factures reprises) : ses liens sont `PIECES_HORS_DE_LA_CAISSE`, l'original de la passe
  // `client-caisse` seul. Sans cette réponse, la liste était « illisible » et « Mes pièces » n'offrait plus aucun geste.
  if (nom === 'pieces_hors_de_la_caisse_du_client') {
    const pieces = PIECES_HORS_DE_LA_CAISSE.filter((l) => l.dossier_id === dossierId && l.retire_le === null).map((l) => l.piece_id).sort()
    return { data: pieces, error: null }
  }
  // Une fonction que le banc ne sert pas : la réponse d'hier (faux, sans erreur), et son nom au journal des appels non servis, que
  // parcours.mjs relève — un écran qui prend ce `false` pour une réponse de la base dirait un état que personne n'a lu.
  // (`is_super_admin` y est servie : le compte du banc ne l'est pas, sauf sous le levier `banc-super`, jugé plus haut.)
  if (nom !== 'verifier_exercice_valide' && nom !== 'is_super_admin') nonServi(`rpc ${nom}`)
  return { data: nom === 'verifier_exercice_valide', error: null }
}

// `caisse_du_client` (ligne 26.6, étape C10), pour « Ma caisse » : la caisse d'un dossier jour par jour, comme la fonction en base
// — le report des années d'avant au 1er janvier, les opérations non retirées (un prélèvement en moins), les mouvements classés sur
// la caisse (un versement en banque en moins), les espèces des factures sources (un encaissement en espèces sans mouvement, ou
// la contre-passation sans mouvement d'un tel encaissement — sans elles, la caisse du dossier de démonstration, dont vingt et une
// factures sont réglées en espèces, se disait négative, 04/12/2026), le solde cumulé ; ni ouverture, ni jour figé au banc. Une
// requête qui se pagine (`order`, `range`) et annonce son compte, comme une fonction qui rend une table.
function caisseDuClientDuBanc(args?: Ligne) {
  const dossierId = args?.p_dossier_id
  const annee = Number(args?.p_annee)
  const encaissements = (TABLES.encaissements_factures ?? []).filter((e) => e.dossier_id === dossierId)
  const sources = new Set((TABLES.factures_emises ?? []).filter((f) => f.dossier_id === dossierId && f.source_de_la_vente === true).map((f) => f.id))
  const especesSansMouvement = (e: Ligne) => {
    if (e.annule_id == null) return e.moyen === 'especes'
    const origine = encaissements.find((o) => o.id === e.annule_id)
    return origine !== undefined && origine.ligne_bancaire_id == null && origine.moyen === 'especes'
  }
  const flux = [
    ...(TABLES.operations_caisse ?? []).filter((o) => o.dossier_id === dossierId && o.retire_le == null)
      .map((o) => ({ jour: String(o.date), source: 'operations', centimes: Math.round((o.genre === 'prelevement' ? -1 : 1) * Number(o.montant) * 100) })),
    ...(TABLES.lignes_bancaires ?? []).filter((l) => l.dossier_id === dossierId && l.compte_bilan === '530000')
      .map((l) => ({ jour: String(l.date), source: 'releve', centimes: -Math.round(Number(l.montant) * 100) })),
    ...encaissements.filter((e) => sources.has(e.facture_id) && e.retire_le == null && e.ligne_bancaire_id == null && especesSansMouvement(e))
      .map((e) => ({ jour: String(e.date_encaissement), source: 'facture', centimes: Math.round(Number(e.montant) * 100) })),
  ]
  const debutAnnee = `${annee}-01-01`
  const report = flux.filter((f) => f.jour < debutAnnee).reduce((t, f) => t + f.centimes, 0)
  const jours = new Set(flux.filter((f) => f.jour.startsWith(`${annee}-`)).map((f) => f.jour))
  if (report !== 0) jours.add(debutAnnee)
  let solde = report
  const lignes = [...jours].sort().map((jour) => {
    const du = (source: string) => flux.filter((f) => f.jour === jour && f.source === source).reduce((t, f) => t + f.centimes, 0)
    const r = jour === debutAnnee ? report : 0
    solde += du('operations') + du('releve') + du('facture')
    return {
      jour, report: r / 100, ouverture: 0, operations: du('operations') / 100, releve: du('releve') / 100, especes_des_factures: du('facture') / 100,
      encaissements_du_jour: [], solde: solde / 100, fige: false,
    }
  })
  let debut = 0
  let fin = Number.MAX_SAFE_INTEGER
  const chaine: Record<string, unknown> = {
    order: () => chaine,
    range: (d: number, f: number) => { debut = d; fin = f; return chaine },
    then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) =>
      Promise.resolve({ data: lignes.slice(debut, fin + 1), error: null, count: lignes.length }).then(ok, ko),
  }
  return chaine
}

/** `ventes_facturees_de_la_simulation` pour le dossier de démonstration (exonéré, en trésorerie) : voir son appel. */
function ventesDeLaSimulationDeLaDemonstration(dossierId: string, annee: number) {
  const sources = (TABLES.factures_emises ?? []).filter((f) => f.dossier_id === dossierId && f.source_de_la_vente === true && f.statut === 'validee')
  const ids = new Set(sources.map((f) => String(f.id)))
  const parMois: Record<string, number> = {}
  for (const e of TABLES.encaissements_factures ?? []) {
    const jour = String(e.date_encaissement)
    if (e.dossier_id !== dossierId || e.retire_le != null || !ids.has(String(e.facture_id)) || !jour.startsWith(`${annee}-`)) continue
    parMois[jour.slice(0, 7)] = (parMois[jour.slice(0, 7)] ?? 0) + Math.round(Number(e.montant) * 100)
  }
  return { par_mois: parMois, sources: [...ids].sort() }
}

// `achats_regles_par_le_releve` : un tableau d'identifiants de pièces, la forme que `achatsReglesDeLaReponse` exige (des UUID ; les
// identifiants courts des dossiers du banc, « p3 », n'en sont pas et ne se rendent pas : la liste reste lisible).
const UUID_DU_BANC = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function achatsReglesDuBanc(dossierId: string): string[] {
  const achats = new Set((TABLES.pieces ?? []).filter((p) => p.dossier_id === dossierId && p.type_piece === 'achat').map((p) => String(p.id)))
  const reglees = (TABLES.lignes_bancaires ?? [])
    .filter((l) => l.dossier_id === dossierId && l.statut === 'rapprochee' && l.piece_id != null && achats.has(String(l.piece_id)))
    .map((l) => String(l.piece_id))
  return [...new Set(reglees)].filter((id) => UUID_DU_BANC.test(id))
}

// `plafonds_de_l_assistant` (OPT1-Q3, migration `plafonds_hors_du_client`, en production depuis le 20/11/2026), que l'écran des
// cabinets du super-administrateur lit : les rôles de l'API ne lisent plus les deux plafonds dans `cabinets`. Une ligne par
// cabinet du banc, aucun plafond posé ; une requête qui se pagine et annonce son compte, comme une fonction qui rend une table.
function plafondsDuBanc() {
  return tableDeFonction((TABLES.cabinets ?? []).map((c) => ({ cabinet_id: c.id, limite_ia_alerte_usd: null, limite_ia_blocage_usd: null })))
}
// `consommation_de_l_assistant(p_depuis)` (ASSIST-Q1, en production depuis le 29/11/2026), que la même page lit depuis la levée de
// `CONSOMMATION_TENUE_PAR_LA_FONCTION` : une ligne de décompte par cabinet du banc, fictive. Sans elle, le faux rendait une réponse
// qui ne se pagine pas, et la page levait « supabase.rpc(...).order is not a function » à chaque visite de /comptes-master.
function consommationDuBanc() {
  return tableDeFonction((TABLES.cabinets ?? []).map((c) => ({
    cabinet_id: c.id, tokens_entree: 184_300, tokens_sortie: 22_750, tokens_entree_depuis: 41_200, tokens_sortie_depuis: 5_300,
  })))
}
// Une fonction qui rend une table : la requête se trie, se pagine et annonce son compte.
function tableDeFonction(lignes: Record<string, unknown>[]) {
  let debut = 0
  let fin = Number.MAX_SAFE_INTEGER
  const chaine: Record<string, unknown> = {
    order: () => chaine,
    range: (d: number, f: number) => { debut = d; fin = f; return chaine },
    then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) =>
      Promise.resolve({ data: lignes.slice(debut, fin + 1), error: null, count: lignes.length }).then(ok, ko),
  }
  return chaine
}

// Le second facteur (« Sécurité du compte », ligne 51.5, étape C7) : un téléphone confirmé et une tablette dont l'inscription
// est restée inachevée ; « Ajouter l'appareil » rend une clé et un code QR fictifs, et tout code se refuse. La session du banc
// n'en porte aucun : la porte de l'application reste ouverte.
const FACTEURS_DU_BANC = [
  { id: 'f-banc-1', friendly_name: 'Téléphone de Jérémy', factor_type: 'totp', status: 'verified', created_at: '2026-11-02T08:15:00Z', updated_at: '2026-11-02T08:16:00Z' },
  { id: 'f-banc-2', friendly_name: 'Tablette du cabinet', factor_type: 'totp', status: 'unverified', created_at: '2026-11-05T17:40:00Z', updated_at: '2026-11-05T17:40:00Z' },
]
const QR_DU_BANC = "data:image/svg+xml;utf-8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 21 21'><path d='M0 0h7v7H0zM14 0h7v7h-7zM0 14h7v7H0zM9 9h3v3H9zM15 15h2v2h-2zM9 1h2v5H9zM1 9h5v2H1z'/></svg>"

// LE JOURNAL DES ENVOIS AU STOCKAGE (BOR6, outils/captures/refusDesBordereaux.mjs) : chaque appel à `upload`, quel que soit le
// seau, y est noté (le seau, le chemin, le poids) AVANT la réponse de la maquette. Le faux client vit dans la page, aucune
// requête `storage/v1/object` ne part sur le réseau : l'essai compte donc ces appels pour prouver qu'un fichier refusé n'a
// jamais atteint le stockage.
const DEPOTS_DU_BANC: { seau: string; chemin: string; taille: number }[] = []
if (typeof window !== 'undefined') (window as unknown as { __depotsDuBanc: typeof DEPOTS_DU_BANC }).__depotsDuBanc = DEPOTS_DU_BANC

// LES APPELS QUE LE BANC NE SERT PAS (parcours.mjs, 01/12/2026) : une fonction SQL ou une Edge Function sans réponse à elle, un seau
// qui répond « maquette ». Le faux répond comme hier ; le journal `window.__nonServisDuBanc` les nomme, pour qu'un écran qui avale
// la réponse ne passe pas inaperçu au parcours (qui les dit en remarque, et en faute quand l'étape les attend servis).
const NON_SERVIS_DU_BANC: string[] = []
if (typeof window !== 'undefined') (window as unknown as { __nonServisDuBanc: string[] }).__nonServisDuBanc = NON_SERVIS_DU_BANC
function nonServi(quoi: string): void {
  NON_SERVIS_DU_BANC.push(quoi)
}

// LE SEAU DES PIÈCES ET LA LECTURE D'UNE PIÈCE, SOUS LE LEVIER `banc-ecritures` (parcours.mjs, 01/12/2026) : le dépôt d'une pièce
// (Justificatifs du cabinet, « Mes pièces » du client) lit le fichier par `extract-piece` puis l'envoie au seau `pieces`. Sans le
// levier, les deux répondent « maquette » comme hier. Sous lui, le seau garde le fichier le temps de la page (l'aperçu le rend), et
// la lecture est FICTIVE : elle ne lit que les lignes balisées d'un fichier écrit par le banc (« BANC-TIERS: », « BANC-DATE: »
// AAAA-MM-JJ, « BANC-TTC: », « BANC-TVA: », « BANC-SENS: vente »), jamais un vrai document ; un fichier sans balise rend une lecture
// ratée (une erreur), comme Textract sur une page illisible. Le banc n'est pas Textract : ce mode juge l'écran du dépôt.
const SEAU_PIECES = new Map<string, Blob>()
// Le seau `documents-cabinet` : un document que le cabinet publie sous `banc-ecritures` y dépose son fichier, que la page ouvre (la démonstration, 5.1).
const SEAU_DOCUMENTS = new Map<string, Blob>()
// LES SIX FACTURES DE LA DÉMONSTRATION, SOUS LE LEVIER `banc-lectures-demonstration` (04/12/2026) : les PDF de
// outils/demonstration/fichiers/ ne portent aucune balise `BANC-…`, donc la lecture fictive ci-dessous les refuse. Sous ce levier
// (`1`), un fichier reconnu à son empreinte SHA-256 rend la lecture que son contenu dit (tiers, date, montants lus dans le PDF,
// écrits en dur ici) ; tout autre fichier suit la règle d'avant. Les PDF ne sont pas touchés.
const LECTURES_DE_LA_DEMONSTRATION: Record<string, { tiers: string; date: string; ttc: number; tva: number; numero: string }> = {
  'eb64b2f68226e63b3b0fb427aa5762ff1e5c83bb33270c9a289074036df41575': { tiers: 'Médifourni Fictif', date: '2026-12-02', ttc: 117.6, tva: 19.6, numero: 'MF-2026-1207' },
  'babe2241f3b3e58569af4080900d6737286f6fa4ec2ed248b3a7aac37ca2a2c8': { tiers: 'Papeterie des Tilleuls Fictive', date: '2026-12-03', ttc: 75, tva: 12.5, numero: 'PT-48211' },
  'bd7b6491cb74272eb31582a20ffd46b1141e3b6bbebf0f21861fd9f225006c68': { tiers: 'Hygiène Plus Démo', date: '2026-12-08', ttc: 100.8, tva: 16.8, numero: 'HPD-2026-0931' },
  'c007ee3ad0743c8f4c558d5a1c1c99a2abc5a6c5fb639d5893a833660fa6807f': { tiers: 'Orthomat Fictif', date: '2026-12-10', ttc: 151.8, tva: 25.3, numero: 'OF-77812' },
  '4a1b0a8e6bbc084d415b2c0b51c29b5d1a794efe374a05e0330b5fb59f80b25e': { tiers: 'Informatique Fictive', date: '2026-12-14', ttc: 53.88, tva: 8.98, numero: 'IF-2026-552' },
  'bccb74a0f25098c9841ea903ef1e1e9c4dfbc821af46ee99f37d6f251e060809': { tiers: 'Énergie Imaginaire', date: '2026-12-15', ttc: 77, tva: 12.83, numero: 'EI-2026-12-0042' },
}
async function empreinteDuBanc(octets: Uint8Array): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null
  const somme = new Uint8Array(await crypto.subtle.digest('SHA-256', octets.slice().buffer as ArrayBuffer))
  return Array.from(somme, (o) => o.toString(16).padStart(2, '0')).join('')
}
async function lectureFictiveDuBanc(corps: unknown): Promise<{ data: unknown; error: unknown }> {
  // Un `ArrayBuffer` se reconnaît à sa marque, pas par `instanceof` : celui d'un autre domaine d'exécution (le test d'écran) y échoue.
  const octets = Object.prototype.toString.call(corps) === '[object ArrayBuffer]' ? new Uint8Array(corps as ArrayBuffer)
    : corps instanceof Blob ? new Uint8Array(await corps.arrayBuffer()) : null
  const texte = octets === null ? '' : new TextDecoder('latin1').decode(octets)
  const balise = (nom: string) => texte.match(new RegExp(`BANC-${nom}: ?([^\\n\\r)]+)`))?.[1]?.trim() ?? null
  const empreinte = octets !== null && levierDuBanc('banc-lectures-demonstration') === '1' ? await empreinteDuBanc(octets) : null
  const connue = empreinte === null ? undefined : LECTURES_DE_LA_DEMONSTRATION[empreinte]
  if (connue !== undefined) {
    return {
      data: {
        tiers: connue.tiers, date_piece: connue.date, montant_ttc: connue.ttc, montant_tva: connue.tva, montant_ht: Math.round((connue.ttc - connue.tva) * 100) / 100,
        confiance: 'haute', classification: 'facture',
        texte_ocr: `FACTURE\n${connue.tiers}\nFacture n° ${connue.numero}\nTotal TTC ${connue.ttc}`, lecture_2035: { recettes: null, charges_sociales_personnelles: null, resultat: null },
      },
      error: null,
    }
  }
  // UN REFUS CODÉ D'EXTRACT-PIECE (24/12/2026) : « BANC-REFUS: numero_de_securite_sociale » rend le 422 qu'`extract-piece` rend, sa
  // constante levée, sur un document qui porte un numéro de sécurité sociale (PATIENT-DOC-Q1) — le code et une phrase, rien de lu.
  // L'écran du dépôt (cabinet, « Mes pièces ») dit alors son refus, sans rien déposer.
  const refus = balise('REFUS')
  if (refus !== null) {
    const reponse = new Response(JSON.stringify({ error: 'Document refusé (essai du banc).', code: refus }), { status: 422, headers: { 'Content-Type': 'application/json' } })
    return { data: null, error: { name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code', context: reponse } }
  }
  const tiers = balise('TIERS')
  const ttc = balise('TTC')
  if (tiers === null || ttc === null) {
    const reponse = new Response(JSON.stringify({ error: 'Lecture fictive du banc : aucune balise dans ce fichier.' }), { status: 422, headers: { 'Content-Type': 'application/json' } })
    return { data: null, error: { name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code', context: reponse } }
  }
  const montantTtc = Number(ttc)
  const tva = balise('TVA') === null ? 0 : Number(balise('TVA'))
  return {
    data: {
      tiers, date_piece: balise('DATE'), montant_ttc: montantTtc, montant_tva: tva, montant_ht: Math.round((montantTtc - tva) * 100) / 100,
      confiance: 'haute', classification: balise('SENS') === 'vente' ? 'facture_vente' : 'facture',
      texte_ocr: `FACTURE\n${tiers}\nTotal TTC ${ttc}`, lecture_2035: { recettes: null, charges_sociales_personnelles: null, resultat: null },
    },
    error: null,
  }
}

function rpcServie(nom: string, args?: { p_dossier_id?: string } & Ligne): unknown {
  return (refuseeParLeBanc(nom)
    ? Promise.resolve((JOURNAL_DES_ECRITURES.push({ genre: `rpc ${nom} refusé`, table: '', lignes: 0, filtresNonTenus: [] }), { data: null, error: ERREUR_DU_BANC }))
    : nom === 'caisse_du_client'
    ? caisseDuClientDuBanc(args)
    : nom === 'plafonds_de_l_assistant'
      ? plafondsDuBanc()
      : nom === 'consommation_de_l_assistant'
        ? consommationDuBanc()
      // Le levier `banc-super` : le compte du banc est super-administrateur (la page des cabinets et de leurs modules, /comptes-master).
      : nom === 'is_super_admin' && levierDuBanc('banc-super') === '1'
        ? Promise.resolve({ data: true, error: null })
      // `honoraires_deposes_au_dossier` (LM8, migration `depot_des_honoraires`, en production depuis le 12/11/2026), que « Mes pièces »
      // lit pour nommer une facture d'honoraires du cabinet : le banc n'en dépose aucune, une liste vide lue en entier. Sans elle, la
      // réponse par défaut (`false`) n'est pas une liste, et « Mes pièces » disait au client « On n'a pas pu lire quelles pièces ton
      // cabinet a déposées pour ses honoraires » à chaque visite (vu au parcours du MVP, 28/11/2026).
      : nom === 'honoraires_deposes_au_dossier'
        ? Promise.resolve({ data: [], error: null, count: 0 })
      // `achats_regles_par_le_releve` (ACHREG-Q2 (B), 303), que « Mes achats » lit : sans réponse, l'écran du praticien disait « Ce que
      // ton relevé a réglé n'a pas pu être lu » à chaque visite (démonstration rejouée, 17/12/2026). L'effet seul, comme la base le rend :
      // les pièces d'achat du dossier qu'un mouvement rapproché du relevé cite ; les parts des virements groupés ne sont pas jouées.
      // `doublon_au_depot` (B6b, 296), que le dépôt du client appelle à la place de sa lecture des pièces depuis la case « Dossier » :
      // sans réponse, la vérification levait, et « Mes pièces » refusait tout dépôt (parcours à 390 px, 18/12/2026). L'effet seul, comme
      // la base le rend : une pièce ou un document du dossier à la même empreinte du fichier (le texte lu n'est pas comparé ici).
      : nom === 'doublon_au_depot'
        ? Promise.resolve({ data: ['pieces', 'documents_divers'].some((t) => lignesDuBanc(t)
          .some((l) => l.dossier_id === args?.p_dossier_id && args?.p_empreinte_fichier != null && l.storage_hash === args.p_empreinte_fichier)), error: null })
      : nom === 'achats_regles_par_le_releve'
        ? Promise.resolve({ data: achatsReglesDuBanc(String(args?.p_dossier_id)), error: null })
      // `ventes_facturees_de_la_simulation` (VF8e), que « Ma simulation » lit pour toute société : un dossier qui n'a pas basculé
      // n'en a aucune, et la fonction le rend ainsi (« Un dossier qui n'a pas basculé : rien », migration
      // `simulation_des_ventes_facturees`). Sans cette réponse, la simulation de l'atelier (d7) disait ses factures « pas affichées
      // en entier » et ne se calculait pas. Le dossier basculé (d12) n'est pas servi : sa simulation le dit.
      : nom === 'ventes_facturees_de_la_simulation' && (TABLES.dossiers ?? []).some((d) => d.id === args?.p_dossier_id && d.ventes_par_les_factures !== true)
        ? Promise.resolve({ data: { par_mois: {}, sources: [] }, error: null })
      // Le dossier de démonstration, basculé, en trésorerie et exonéré (04/12/2026, le parcours du client, demonstrationClient.mjs) :
      // sans réponse, « Ma simulation » du praticien se taisait sous « Tes factures validées dans l'application n'ont pas pu être
      // affichées en entier ». La part de chaque encaissement non retiré d'une facture source, au mois de son encaissement — ce que
      // `calcul_vente_facturee` rend d'un dossier exonéré en trésorerie, où le hors-taxes est le montant ; tout autre dossier basculé
      // reste non servi.
      : nom === 'ventes_facturees_de_la_simulation' && args?.p_dossier_id === dossierDeCharge && DEMONSTRATION_DU_BANC
        ? Promise.resolve({ data: ventesDeLaSimulationDeLaDemonstration(String(args?.p_dossier_id), Number(args?.p_annee)), error: null })
      : Promise.resolve(journaliserLaFonction(nom, rpcDesParametres(nom, args) ?? rpcDesEcrituresLibres(nom, args) ?? rpcDesReglagesDExport(nom, args) ?? rpcDesPurges(nom, args) ?? rpcDuDepart(nom, args))
        ?? rpcDesGestes(nom, args)
        ?? rpcDesVentes(nom, args)
        ?? rpcDuBanc(nom, args?.p_dossier_id)))
}

// UNE FONCTION SQL REFUSÉE OU LENTE (relecture adverse du 02/12/2026, suite de l'espace du praticien) : les leviers de lecture
// (`banc-lecture-refusee`, `-partielle`, `-lente`) ne jugeaient que les TABLES ; beaucoup d'écrans du client lisent par une fonction
// (« Ma banque », « Ma caisse », l'état du dossier, l'aperçu de l'e-reporting, le RIB, « Ma simulation »…). `banc-fonction-refusee`
// (une liste de noms séparés par des virgules, `*` pour toutes) rend l'erreur d'un refus de la base, `42501`, comme PostgREST ;
// `banc-fonction-lente` (même forme) rend la réponse servie après quatre secondes. La réponse d'une fonction se lit en promesse ou
// en chaîne (`caisse_du_client`, que `lireTout` pagine) : la chaîne garde ses maillons, et seule son issue change.
const fonctionsDuLevier = (cle: string): string[] => (levierDuBanc(cle) ?? '').split(',').map((c) => c.trim()).filter(Boolean)
const visee = (liste: string[], nom: string): boolean => liste.includes(nom) || liste.includes('*')
function issueDifferee(rendu: unknown, issue: (r: Promise<unknown>) => Promise<unknown>): unknown {
  const maillons: Record<string, unknown> = {}
  const cible = rendu as Record<string, unknown>
  for (const cle of ['select', 'eq', 'in', 'order', 'range', 'limit', 'gte', 'lte', 'neq', 'is']) {
    maillons[cle] = (...a: unknown[]) => {
      const suite = typeof cible?.[cle] === 'function' ? (cible[cle] as (...x: unknown[]) => unknown)(...a) : cible
      return issueDifferee(suite, issue)
    }
  }
  for (const cle of ['maybeSingle', 'single']) {
    maillons[cle] = () => issue(Promise.resolve(typeof cible?.[cle] === 'function' ? (cible[cle] as () => unknown)() : cible))
  }
  maillons.then = (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => issue(Promise.resolve(rendu as unknown)).then(suite, echec)
  return maillons
}
// Le journal des fonctions appelées (`window.__fonctionsDuBanc`), dans l'ordre : ce qu'un écran lit par fonction, que la visite relit.
const FONCTIONS_APPELEES: string[] = []
if (typeof window !== 'undefined') (window as unknown as { __fonctionsDuBanc: string[] }).__fonctionsDuBanc = FONCTIONS_APPELEES
function fonctionDuBanc(nom: string, servie: () => unknown): unknown {
  FONCTIONS_APPELEES.push(nom)
  if (visee(fonctionsDuLevier('banc-fonction-refusee'), nom)) {
    const refus = { data: null, error: { message: `permission denied for function ${nom}`, code: '42501', details: null, hint: null }, count: null }
    return issueDifferee(null, () => Promise.resolve(refus))
  }
  const rendu = servie()
  if (visee(fonctionsDuLevier('banc-fonction-lente'), nom)) {
    return issueDifferee(rendu, (r) => new Promise((ok) => setTimeout(() => ok(r), 4000)))
  }
  return rendu
}

export const supabase = {
  auth: {
    refreshSession: () => Promise.resolve({ data: { session, user: session.user }, error: null }),
    mfa: {
      listFactors: () => Promise.resolve({
        data: { all: FACTEURS_DU_BANC, totp: FACTEURS_DU_BANC.filter((f) => f.status === 'verified'), phone: [], webauthn: [] }, error: null,
      }),
      getAuthenticatorAssuranceLevel: () => Promise.resolve({ data: { currentLevel: 'aal2', nextLevel: 'aal2', currentAuthenticationMethods: [] }, error: null }),
      // Sous le levier `banc-ecritures` (« Sécurité du compte » jouée par gestes.mjs, 02/12/2026, VENTE2), le registre des appareils
      // se TIENT : l'inscription ajoute un facteur inachevé, le code `123456` le confirme (tout autre est refusé, comme le service le
      // refuse), le retrait l'ôte ; chaque appel se dit au journal. Sans le levier, les réponses d'hier, figées.
      enroll: (p: { friendlyName?: string }) => {
        const id = ecrituresTenues() ? `f-banc-${idDuBanc().slice(0, 8)}` : 'f-banc-neuf'
        if (ecrituresTenues()) {
          FACTEURS_DU_BANC.push({ id, friendly_name: p.friendlyName ?? '', factor_type: 'totp', status: 'unverified', created_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          JOURNAL_DES_ECRITURES.push({ genre: 'mfa enroll', table: '', lignes: 1, filtresNonTenus: [] })
        }
        return Promise.resolve({
          data: { id, type: 'totp', friendly_name: p.friendlyName, totp: { qr_code: QR_DU_BANC, secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', uri: 'otpauth://totp/Banc:praticien?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Banc' } },
          error: null,
        })
      },
      challenge: () => Promise.resolve({ data: { id: 'defi-banc', type: 'totp', expires_at: 0 }, error: null }),
      verify: (p: { factorId?: string; code?: string }) => {
        const facteur = FACTEURS_DU_BANC.find((f) => f.id === p.factorId)
        if (ecrituresTenues()) JOURNAL_DES_ECRITURES.push({ genre: 'mfa verify', table: '', lignes: 1, filtresNonTenus: [] })
        if (ecrituresTenues() && facteur && p.code === '123456') {
          facteur.status = 'verified'
          return Promise.resolve({ data: { access_token: 'jeton-du-banc', token_type: 'bearer', expires_in: 3600, refresh_token: 'r', user: session.user }, error: null })
        }
        return Promise.resolve({ data: null, error: { name: 'AuthApiError', code: 'mfa_verification_failed', status: 422, message: 'Invalid TOTP code entered' } })
      },
      unenroll: (p: { factorId?: string }) => {
        if (ecrituresTenues()) {
          const i = FACTEURS_DU_BANC.findIndex((f) => f.id === p.factorId)
          if (i >= 0) FACTEURS_DU_BANC.splice(i, 1)
          JOURNAL_DES_ECRITURES.push({ genre: 'mfa unenroll', table: '', lignes: 1, filtresNonTenus: [] })
          return Promise.resolve({ data: { id: p.factorId }, error: null })
        }
        return Promise.resolve({ data: { id: 'f-banc-2' }, error: null })
      },
    },
    // LA CONNEXION (levier `banc-sans-session`, 18/12/2026, parcoursDuPraticien.mjs) : sans session au départ, l'écran de connexion ;
    // `signInWithPassword` accepte le seul mot de passe `MOT_DE_PASSE_DU_BANC` (un autre est refusé, comme le service le refuse) et
    // annonce la session aux abonnés d'`onAuthStateChange`. Sans le levier, la session d'hier, toujours là.
    getSession: () => Promise.resolve({ data: { session: sessionOuverte() }, error: null }),
    getUser: () => Promise.resolve({ data: { user: sessionOuverte()?.user ?? null }, error: null }),
    onAuthStateChange: (rappel: (evenement: string, s: typeof session | null) => void) => {
      ABONNES_DE_LA_SESSION.add(rappel)
      return { data: { subscription: { unsubscribe() { ABONNES_DE_LA_SESSION.delete(rappel) } } } }
    },
    signInWithPassword: (p: { email?: string; password?: string }) => {
      REQUETES_PARTIES.push({ genre: 'auth', cible: 'signInWithPassword', valeurs: { email: p.email ?? null } })
      if (p.password !== MOT_DE_PASSE_DU_BANC) {
        return Promise.resolve({ data: { user: null, session: null }, error: { name: 'AuthApiError', code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' } })
      }
      SESSION_DU_BANC.ouverte = true
      for (const rappel of ABONNES_DE_LA_SESSION) rappel('SIGNED_IN', session)
      return Promise.resolve({ data: { user: session.user, session }, error: null })
    },
    signOut: () => Promise.resolve({ error: null }),
    // « Envoyer un lien de réinitialisation » (onglet Accès) : la demande est acceptée, et rien ne part vers personne.
    resetPasswordForEmail: (adresse: string) => {
      REQUETES_PARTIES.push({ genre: 'auth', cible: 'resetPasswordForEmail', valeurs: { email: adresse } })
      return Promise.resolve({ data: {}, error: null })
    },
  },
  // « Vérifier l'empreinte » d'un exercice validé répond « intacte » ; la couverture du relevé et les droits de
  // l'appelant (espace client, étape P7), comme leurs fonctions en base ; tout autre appel, faux.
  rpc: (nom: string, args?: { p_dossier_id?: string } & Ligne) => {
    REQUETES_PARTIES.push({ genre: 'rpc', cible: nom, valeurs: copieDe(args) })
    return fonctionDuBanc(nom, () => rpcServie(nom, args))
  },
  from: (table: string) => requete(table),
  storage: {
    // Le seau `ventes` (étape A5c2a) rend et range les logos ; les autres seaux restent une maquette.
    from: (seau: string) => ({
      getPublicUrl: () => ({ data: { publicUrl: LOGO_DU_BANC ?? '' } }),
      createSignedUrl: (chemin: string) => {
        if (seau === 'pieces' && chemin.startsWith('d1/documents/') && chemin.endsWith('.png')) return Promise.resolve({ data: { signedUrl: APERCU_DU_BANC }, error: null })
        if (seau === 'documents-cabinet' && SEAU_DOCUMENTS.has(chemin)) return Promise.resolve({ data: { signedUrl: APERCU_DU_BANC }, error: null })
        // Une pièce déposée au banc (sous le levier) : son aperçu est l'image fictive du banc.
        if (seau === 'pieces' && SEAU_PIECES.has(chemin)) return Promise.resolve({ data: { signedUrl: APERCU_DU_BANC }, error: null })
        nonServi(`stockage ${seau} : url signée`)
        return Promise.resolve({ data: null, error: { message: 'maquette' } })
      },
      download: (chemin: string) => {
        if (seau === 'pieces' && SEAU_PIECES.has(chemin)) return Promise.resolve({ data: SEAU_PIECES.get(chemin), error: null })
        // Les originaux des pièces de la kinésithérapeute (d9), que le paquet d'archive de son exercice validé relit.
        if (seau === 'pieces' && /^d9\/k\d+\.pdf$/.test(chemin)) return Promise.resolve({ data: originalDuBanc(chemin), error: null })
        if (seau !== 'ventes') {
          nonServi(`stockage ${seau} : téléchargement`)
          return Promise.resolve({ data: null, error: { message: 'maquette' } })
        }
        const fichier = SEAU_VENTES.get(chemin)
        return Promise.resolve(fichier ? { data: fichier, error: null } : { data: null, error: erreurDuStockage(400, '404', 'Object not found') })
      },
      list: () => Promise.resolve({ data: [], error: null }),
      upload: (chemin: string, corps: Blob) => {
        DEPOTS_DU_BANC.push({ seau, chemin, taille: corps.size })
        // LE DÉPÔT EN PANNE, SOUS LE LEVIER `banc-depot-en-erreur` (`1`, debordements.mjs, `rejeu/*`) : le seau répond 429 (le débit), un échec que
        // « Réessayer les fichiers en erreur » (lib/rejeuDuLot.ts) peut faire passer — un refus de la base, lui, ne se rejoue pas.
        if (levierDuBanc('banc-depot-en-erreur') === '1') return Promise.resolve({ data: null, error: erreurDuStockage(429, '429', 'Too many requests (essai du banc)') })
        if (seau === 'pieces' && ecrituresTenues()) {
          if (SEAU_PIECES.has(chemin)) return Promise.resolve({ data: null, error: erreurDuStockage(409, '409', 'The resource already exists') })
          SEAU_PIECES.set(chemin, corps)
          JOURNAL_DES_ECRITURES.push({ genre: 'upload', table: 'pieces', lignes: 1, filtresNonTenus: [] })
          return Promise.resolve({ data: { path: chemin }, error: null })
        }
        if (seau === 'documents-cabinet' && ecrituresTenues()) {
          if (SEAU_DOCUMENTS.has(chemin)) return Promise.resolve({ data: null, error: erreurDuStockage(409, '409', 'The resource already exists') })
          SEAU_DOCUMENTS.set(chemin, corps)
          JOURNAL_DES_ECRITURES.push({ genre: 'upload', table: 'documents-cabinet', lignes: 1, filtresNonTenus: [] })
          return Promise.resolve({ data: { path: chemin }, error: null })
        }
        // Le seau `packs` sous le même levier (24/12/2026) : un pack généré s'y dépose, et l'onglet Packs dit ensuite ce que le pack
        // porte à part — les pièces manquantes et les pièces sans date, sous les noms qu'il leur bâtit (PATIENT-PACK-Q1).
        if (seau === 'packs' && ecrituresTenues()) {
          JOURNAL_DES_ECRITURES.push({ genre: 'upload', table: 'packs', lignes: 1, filtresNonTenus: [] })
          return Promise.resolve({ data: { path: chemin }, error: null })
        }
        if (seau !== 'ventes') {
          nonServi(`stockage ${seau} : dépôt`)
          return Promise.resolve({ data: null, error: { message: 'maquette' } })
        }
        if (SEAU_VENTES.has(chemin)) return Promise.resolve({ data: null, error: erreurDuStockage(409, '409', 'The resource already exists') })
        SEAU_VENTES.set(chemin, corps)
        return Promise.resolve({ data: { path: chemin }, error: null })
      },
      remove: () => Promise.resolve({ data: null, error: null }),
    }),
  },
  // « Proposer une catégorie » répond une proposition retenue, avec un extrait LONG : c'est lui qui
  // éprouve le passage à la ligne dans le volet. La connexion bancaire répond pour le cabinet infirmier
  // (voir CONNEXION_D1), et sa plateforme du client et sa synchronisation Super PDP aussi (voir
  // CONNEXION_PLATEFORME_D1) ; l'atelier de conseil (d7) a les deux également, pour la transmission de sa facture
  // (voir CONNEXION_PLATEFORME_D7). Tout le reste reste une maquette.
  functions: {
    invoke: (nom: string, options?: { body?: Ligne }) => {
      // Sous le levier `banc-ecritures` : une fonction se refuse comme une écriture (le levier `banc-ecritures-refus` la nomme), et
      // `send-email` répond l'envoi fait, sans rien envoyer — le journal le dit.
      if (refuseeParLeBanc(nom)) {
        JOURNAL_DES_ECRITURES.push({ genre: `invoke ${nom} refusé`, table: '', lignes: 0, filtresNonTenus: [] })
        const reponse = new Response(JSON.stringify({ error: ERREUR_DU_BANC.message }), { status: 400, headers: { 'Content-Type': 'application/json' } })
        return Promise.resolve({ data: null, error: { name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code', context: reponse } })
      }
      if (nom === 'send-email' && ecrituresTenues()) {
        JOURNAL_DES_ECRITURES.push({ genre: `invoke ${nom}`, table: '', lignes: 1, filtresNonTenus: [] })
        // Le journal des e-mails du dossier, que la fonction tient (VENTE2, 02/12/2026) : « Relancée le … » se relit après l'envoi.
        const corps = options?.body ?? {}
        TABLES.emails_envoyes = [...(TABLES.emails_envoyes ?? []), {
          id: idDuBanc(), dossier_id: corps.dossierId ?? null, type: corps.type ?? null, facture_id: corps.factureId ?? null,
          destinataire: corps.destinataire ?? null, created_at: new Date().toISOString(),
        }]
        // La relance par e-mail d'une demande du cabinet (B3b, migration `relance_des_demandes_par_email`) : la fonction inscrit la
        // relance, datée, canal « email », et le dit (`relanceInscrite`) — sans quoi l'écran dirait l'e-mail parti sans relance.
        if (corps.type === 'relance_demande') {
          const demande = (TABLES.demandes_cabinet ?? []).find((d) => d.id === corps.demandeId)
          TABLES.relances_demandes = [...(TABLES.relances_demandes ?? []), {
            id: idDuBanc(), dossier_id: demande?.dossier_id ?? corps.dossierId ?? null, demande_id: corps.demandeId ?? null, canal: 'email',
            email_id: null, relancee_par: 'u1', relancee_le: new Date().toISOString(),
          }]
          return Promise.resolve({ data: { ok: true, relanceInscrite: true }, error: null })
        }
        return Promise.resolve({ data: { ok: true }, error: null })
      }
      if (nom === 'proposer-categorie') {
        return Promise.resolve({ data: { issue: 'retenue', categorieId: 'c8', indice: 'Abonnement mensuel LogiSoins Premium — gestion des tournées et télétransmission' }, error: null })
      }
      if (nom === 'banque-connexion') return Promise.resolve(connexionBancaire(options?.body ?? {}))
      if (nom === 'plateforme-agreee') return Promise.resolve(plateformeAgreee(options?.body ?? {}))
      if (nom === 'superpdp-credentials') {
        const configured = options?.body?.dossierId === 'd1' || options?.body?.dossierId === 'd7'
        return Promise.resolve({ data: { configured, client_id: configured ? 'app-superpdp-moreau' : null }, error: null })
      }
      // L'entrée dans l'équipe d'un client d'un dossier du cabinet (23Q2Q2-Q1) : l'adresse d'un accès du banc est celle d'un
      // client ; sans confirmation, la fonction refuse en 409, son corps portant le marqueur que la page de l'équipe lit pour
      // ouvrir sa confirmation — la fenêtre que le banc mesure. Confirmé, il entre ; toute autre adresse reste une maquette.
      if (nom === 'create-team-member') {
        const adresse = String(options?.body?.email ?? '').toLowerCase()
        const client = (TABLES.memberships ?? []).some((m) => String(m.email ?? '').toLowerCase() === adresse)
        if (client && options?.body?.entreeConfirmee !== true) {
          const corps = {
            error: "Cette adresse est celle d'un client d'un dossier de ce cabinet : il n'entre dans l'équipe qu'après votre confirmation, qui lui retirera ses accès client ; rien n'a été changé.",
            entreeAConfirmer: true,
          }
          const reponse = new Response(JSON.stringify(corps), { status: 409, headers: { 'Content-Type': 'application/json' } })
          return Promise.resolve({ data: null, error: { name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code', context: reponse } })
        }
        if (client) return Promise.resolve({ data: { ok: true, compte: 'existant' }, error: null })
        // Une adresse neuve, sous le seul levier `banc-ecritures` (le cabinet neuf invite son premier membre, 19/12/2026) : la fonction crée
        // le compte et sa ligne de l'équipe au rôle choisi, et rend `compte: "cree"` ; l'écran relit l'équipe. Une adresse de l'équipe
        // reste une maquette.
        if (ecrituresTenues() && adresse !== '' && !(TABLES.cabinet_admins ?? []).some((a) => String(a.email ?? '').toLowerCase() === adresse)) {
          TABLES.cabinet_admins = [...(TABLES.cabinet_admins ?? []), {
            user_id: idDuBanc(), cabinet_id: 'cab1', role: options?.body?.role === 'comptable_en_chef' ? 'comptable_en_chef' : 'comptable', email: adresse,
          }]
          JOURNAL_DES_ECRITURES.push({ genre: `invoke ${nom}`, table: 'cabinet_admins', lignes: 1, filtresNonTenus: [] })
          return Promise.resolve({ data: { ok: true, compte: 'cree' }, error: null })
        }
      }
      // L'accès d'un client neuf (`create-client-access`, relecture du dossier neuf, 18/12/2026), sous le seul levier `banc-ecritures` :
      // la fonction crée le compte et l'accès sans aucune case (toutes fausses par défaut en base), et rend `compte: "cree"` ; l'écran
      // relit la liste, puis coche « Dossier » d'un dirigeant par `changer_droits_acces`. Une adresse déjà là reste une maquette.
      if (nom === 'create-client-access' && ecrituresTenues()) {
        const corps = options?.body ?? {}
        const adresse = String(corps.email ?? '').toLowerCase()
        if (adresse !== '' && !(TABLES.memberships ?? []).some((m) => String(m.email ?? '').toLowerCase() === adresse)) {
          TABLES.memberships = [...(TABLES.memberships ?? []), {
            id: idDuBanc(), user_id: idDuBanc(), dossier_id: corps.dossierId ?? null, role: 'client', email: adresse,
            droit_ventes: false, droit_banque: false, droit_caisse: false, droit_comptes: false, droit_achats: false, droit_frais: false,
            droit_documents: false, droit_dossier: false, created_at: new Date().toISOString(),
          }]
          JOURNAL_DES_ECRITURES.push({ genre: `invoke ${nom}`, table: 'memberships', lignes: 1, filtresNonTenus: [] })
          return Promise.resolve({ data: { ok: true, compte: 'cree' }, error: null })
        }
      }
      // La lecture fictive d'une pièce déposée (voir `lectureFictiveDuBanc`), sous le seul levier `banc-ecritures`.
      if (nom === 'extract-piece' && ecrituresTenues()) {
        JOURNAL_DES_ECRITURES.push({ genre: `invoke ${nom}`, table: '', lignes: 0, filtresNonTenus: [] })
        return lectureFictiveDuBanc(options?.body)
      }
      nonServi(`invoke ${nom}`)
      return Promise.resolve({ data: null, error: { message: 'maquette' } })
    },
  },
}
