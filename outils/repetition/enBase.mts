// LA RÉPÉTITION D'UNE ANNÉE, EN BASE (MVP-D6, cinquième passe) — l'année 2025 FICTIVE de la répétition tirée
// (src/test/repetitionTiree.ts, une graine fixe), écrite dans une RÉPLIQUE de la base par les fonctions SQL que l'application
// appelle, puis validée par `valider_exercice` avec la demande que l'application compose, puis l'ouverture de 2026.
//
// Mode d'emploi, depuis la racine du dépôt (`tsx` n'est pas une dépendance : le lanceur passe par Vite, déjà installé) :
//
//     node outils/repetition/lancer.mjs postgresql://postgres@127.0.0.1:<port>/<base> [--graine=20251] [--fois=1]
//
// `--fois=N` fond N années tirées (graines successives) en une seule, N fois plus grosse, pour mesurer `valider_exercice`.
// L'outil REFUSE une base nommée `postgres` (jamais la production) : il écrit. Il pose d'abord, en superutilisateur, ce
// que l'application ne fait pas (un compte et un cabinet jetables, ses modules ouverts, et les catégories communes de la
// production par supabase/schema/reprise/categories_communes.sql, idempotent, que `rejouer.py` pose aussi dans une base
// rebâtie : REPBASE-Q1), puis joue chaque geste SOUS LE CHEF DU CABINET
// par impersonation (`set role authenticated` et les revendications du jeton, comme supabase/essais/), chacun dans son bloc :
// un refus se dit sous son geste et n'arrête rien. Les identifiants fixes de l'année tirée prennent un préfixe propre à
// l'exécution : l'outil se rejoue sur la même réplique, chaque fois dans un dossier neuf.
//
// Ce que l'outil vérifie (le compte rendu, sur la sortie) : (1) chaque fonction ACCEPTE ce que l'application compose ;
// (2) les préalables de l'écran (lib/prealablesValidation.ts) et la réponse de `valider_exercice` concordent ; (3) le FEC
// relu des colonnes figées = le FEC composé avant la validation (ValidDate mise à part), l'empreinte vérifiée par
// `verifier_exercice_valide`, les tables figées refusant 2025 et acceptant 2026 ; (4) l'ouverture de 2026 = la clôture de
// 2025, 512 compris ; (5) la sauvegarde, le départ du client comme le cabinet le fait, et la restauration par le TypeScript de
// l'application, branché sur la réplique par le PostgREST de poche (postgrestDePoche.mts) : la suppression refusée au chef tant que
// le paquet d'archive de l'exercice validé manque, par la base et par l'application ; le paquet enregistré sous le chef
// (`enregistrerLePaquetTelecharge`) ; `exporterDossier` ; la suppression sous le chef (`supprimerDossierDefinitivement`, la seule
// que la garde du paquet juge) ; `restaurerSauvegarde` et `verifierRestauration` sous le super-administrateur, l'empreinte et le FEC
// du dossier restauré égaux à ceux d'avant, à l'octet (sinon un refus) ;
// `--restauration-sql` joue le double SQL d'hier, `--sans-restauration` saute tout), trois sauvegardes fautives refusées d'avance
// (302, 308, 310) et, sans ce refus, arrêtées par la base en cours de route (13f) ; `--sortie-validee` sort un bien en 2025, avant la
// validation, et éprouve après la restauration la sortie et le bien revenus figés (9s, 13e) ; (6) le temps
// de `valider_exercice`. Et, sauf `--sans-libres` (10L, 12L) : trois écritures libres de l'expert-comptable composées par
// lib/ecritureLibre.ts et passées par `enregistrer_ecriture_libre` — sous un poste, rattachée avec son extourne, hors de la
// 2035 —, quatre saisies que le module refuse confrontées aux refus de la base, la 2035 et le FEC avec elles, la validation,
// puis la contre-passation d'une écriture figée (`contre_passer_ecriture_libre`) et ses refus. Le dossier assujetti à la
// TVA, les règles et le lot de l'onglet Banque, « Ignorer », un second compte : `--assujetti` (assujettiEnBase.mts).
// (11f) Le FEC relu jugé par outils/fec/controleur.mjs, sans rien de src/ : ses fautes, et son résultat face à CP − CR de la
// 2035 validée, l'écart devant égaler les écritures libres hors de la 2035 (non jugé quand CB à CM portent quelque chose).
// (12r, sauf `--sans-vie`) Les premiers mois de 2026 comme le praticien les vivra, par de VRAIS FICHIERS lus comme l'onglet
// Banque les lit (fichiersDuPraticien.mts) : janvier, un CSV de la Caisse d'Épargne à préambule (enchaîné, convention prouvée) ;
// février, un CSV de LCL (au solde de la veille au soir) ; mars, un OFX (un seul solde : contrôlé par l'enchaînement avec
// février, OFX-COUV-Q1 (A), jusqu'au 30, le 31 n'étant pas clos au téléchargement) ;
// les mouvements et le contrôle reçus en base confrontés au fichier ; une échéance de cotisation rapprochée avec sa part
// « autres impôts » ; une pièce à part personnelle réglée puis générée ; (12g) son rapprochement annulé comme l'écran l'annule, son
// écriture retirée (GEN-Q3), puis rétablie. « Générer » et l'import d'un fichier relisent avant d'écrire, comme l'écran depuis le
// 24/12/2026 (lib/relectureAvantDEcrire.ts), et la relecture est éprouvée sur la lecture d'avant (un second onglet). (12n) L'export des paiements de l'assurance maladie de
// mars lu comme NOE4, importé, le lot « Associer les concordances », les cinq contrôles. (12t) Les bordereaux des mêmes factures
// en PDF lus comme BOR4, importés, « ce que l'assurance maladie doit ». La couverture relue confrontée à `couverture_du_releve`,
// aussi sous un mouvement ajouté hors du relevé (annulé) ; (12d) un prélèvement repris par un second fichier : le relevé qui ne
// tient plus, et ce que chaque remède de l'écran y fait. (12o, sauf `--sans-ofx`, sous une horloge d'après le 16/01/2027)
// D'avril à janvier 2027, onze OFX de plus, enchaînés (au matin, la veille au soir, un solde demandé), un mois repris en CSV
// par-dessus son OFX (les jumeaux, puis le remède), un relevé qui ne boucle pas puis remplacé, la couverture relue après
// chacun. (12p, sous `--second-compte`) Un second compte au 512 propre depuis 2026, son relevé de l'année importé, l'apport de
// l'exploitant, trois achats qu'il paie (l'un en deux fois), « Générer » : la ligne de banque au 512 du compte (VALID-RAPP-Q3, la
// préparée 76 ; sans elle la base la refuse), puis un rapprochement annulé comme l'écran l'annule et rétabli ; (12q) chaque autre
// chemin du relevé sur ce compte (encaissement d'une facture source, cotisation, assurance maladie, ventilation, règlement groupé,
// emprunt, compte de bilan, caisse, rejet, note de l'exploitant), puis le bilan et la preuve de révision de chaque 512. (12s, sous
// `--tout-le-parcours`, parcoursEnBase.mts) Le parcours du cabinet que rien ne jouait sous sa session, par les modules de l'écran,
// sur le compte principal : la ventilation, le règlement groupé, le prélèvement rejeté puis repris, la part des repas, le mode de
// règlement (porté au FEC relu), deux échéances réunies, modifiées, leur rapprochement annulé et rétabli, la caisse d'un mois et
// ses corrections, une pièce réglée par la caisse puis corrigée, « Générer ». (12u, sous `--tout-le-parcours`, sauf
// `--sans-retraits`, retraitsEnBase.mts) Chaque geste que 12s ne défaisait pas, fait puis défait par l'écran — ventilation et
// règlement groupé retirés puis refaits, virement personnel, compte de bilan, échéance d'emprunt, affectation, règle apprise et son
// lot, « Ne pas comptabiliser », « Toujours ignorer », le remède du relevé, une précision, un paiement personnel, sa régularisation
// et son retrait, les paramètres des cotisations, une pièce supprimée, citée, redatée, son type, son fichier —, puis le dossier
// confronté à son état d'avant, table par table, balance et Clôture. La Clôture de 2026. (12v) La validation de 2026, son FEC relu et
// jugé, l'ouverture de 2027 contre sa clôture : la base refuse un exercice qui n'est pas clos, l'étape se joue sous une horloge
// de 2027, le serveur de la réplique ET le lanceur sous libfaketime (paquet `faketime`), par exemple :
//     pg_ctl … stop, puis env LD_PRELOAD=/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1 FAKETIME="@2027-01-20 10:00:00" pg_ctl … start,
//     et le même préfixe devant `node outils/repetition/lancer.mjs …` ; l'étape 13 prouve alors la restauration des deux exercices.
// (12j, sauf `--sans-janvier`) Les gestes de janvier 2027 (gestesDeJanvier.mts) : un lot de trente fichiers importé par le cabinet
// (deux copies, un bordereau refusé), rejoué, puis deux sessions sur un même lot ; le relevé OFX déposé par le praticien ; l'avis
// de l'Urssaf qui porte un numéro de sécurité sociale (extract-piece levée, puis servie), l'avis de la CARPIMKO et sa prévisionnelle
// remplacée par l'appel définitif, les prélèvements de janvier rapprochés et écrits — le stockage et la lecture simulés (en tête du
// module), l'exercice validé relu sans changement.
// Le récit : HISTORIQUE.md, « LA RÉPÉTITION D'UNE ANNÉE, EN BASE ».

import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import type {
  ANouveau, Categorie, ControleReleveBancaire, SoldeReporte, CotisationDeclaree, EcritureBrouillon, Immobilisation,
  LigneBancaire, NatureImmobilisation, OperationCaisse, Piece, VehiculeDossier, ExerciceValide, ReglementGroupe, VentilationBancaire,
} from '../../src/lib/types'
import { genererEcheancier, type Emprunt as EmpruntLu } from '../../src/lib/emprunts'
import { ecritureDeLaVentilation, type PartSaisie } from '../../src/lib/ventilationBanque'
import { bilanDeLExercice } from '../../src/lib/bilan'
import { preuveDuCompte, type DonneesDesPreuves } from '../../src/lib/revisionPreuves'
import {
  ANNEE, CATEGORIES, D, FIN, MODELE, NATURE_MATERIEL, OUVERTURE, PLAN, RECETTES, composer, tirerLAnnee, type AnneeTiree, type Composition,
  type MouvementTire,
} from '../../src/test/repetitionTiree'
import { banquesDuDossier, modeleDuMouvement, planDuMouvement, type BanquesDuDossier } from '../../src/lib/banqueDuMouvement'
import { comptesDesRolesDuPlan, jugerLaCreation, saisieNeuve, type ExercicesValidesLus } from '../../src/lib/ficheDesComptesBancaires'
import type { CompteDuReleve } from '../../src/lib/importParCompte'
import { ecritureDuMouvement } from '../../src/lib/affectationBanque'
import { ecritureDuVirementPersonnel } from '../../src/lib/virementPersonnel'
import { ecritureDuCompteDeBilan } from '../../src/lib/compteDeBilan'
import { ecritureDeLEcheance } from '../../src/lib/echeanceEmprunt'
import { ecritureDeLaCotisation, cotisationsComptees } from '../../src/lib/cotisationRapprochee'
import { compteDesAutresImpots } from '../../src/lib/autresImpotsDesCotisations'
import { ecritureDuPaiementPersonnel } from '../../src/lib/cotisationPersonnelle'
import { ecritureDeLOperation } from '../../src/lib/caisse'
import { ecritureDeLaDotation, acquisitionsDesBiens } from '../../src/lib/amortissements'
import { ecritureDuForfait } from '../../src/lib/forfaitKilometrique'
import { mentionTva } from '../../src/lib/statutTva'
import { ecrituresAGenerer, piecesAComptabiliser, calculerBalance } from '../../src/lib/ecritures'
import { paiementsDesPieces } from '../../src/lib/rattachement'
import { partsDuReleve } from '../../src/lib/partsDuReleve'
import { recettesDeCaisseDuDossier, recettesPourLesMoteurs, type CaisseLue } from '../../src/lib/recettesDeCaisse'
import { operationsDeCaisseDuDossier, operationsPourLesControles } from '../../src/lib/controlesDeLaCaisse'
import { paiementsParLaCaisseDuDossier } from '../../src/lib/paiementParLaCaisse'
import { SANS_ACOMPTE, ventesFacturees, type PartVendue } from '../../src/lib/ventesFacturees'
import {
  argumentsDuGeste, ecrituresDesVentesPourLa2035, etatsDesVentesFacturees, mouvementsClassesParEncaissements,
  type EncaissementDesEcritures, type FactureDesEcritures, type SourcesDesEcrituresDeVente,
} from '../../src/lib/ecrituresVentesFactureesEcran'
import type { LigneDeFacture } from '../../src/lib/encaissementsFactures'
import { ecrituresDesVentesFacturees } from '../../src/lib/ecrituresVentesFacturees'
import { AUCUNE_PIECE_CITEE } from '../../src/lib/facturesSources'
import { calculerDeclaration2035 } from '../../src/lib/declaration2035'
import { valeursDesCases, arrondirPourFormulaire } from '../../src/lib/cases2035'
import { AUCUNE_SAISIE_2035 } from '../../src/lib/saisies2035'
import { concordance2035, sortiesDeLaConcordance } from '../../src/lib/concordance2035'
import { prealablesDeValidation, type ChampsBncDeLaValidation } from '../../src/lib/prealablesValidation'
import { CHAMPS_BNC_EXPORTES } from '../../src/lib/champsBncExportes'
import { ventesDeLaChecklist } from '../../src/lib/ventesDeLaChecklist'
import { INVENTAIRE_SANS_OBJET } from '../../src/lib/inventaireDeLaValidation'
import { AUCUNE_CONSERVATION, motsDuRefus } from '../../src/lib/departDuClient'
import { enregistrerLePaquetTelecharge } from '../../src/lib/departDuClientLecture'
import { supprimerDossierDefinitivement } from '../../src/lib/suppressionDossier'
import { CONDITIONS_DES_SORTIES_SANS_OBJET, sortiesDeLaValidation, type ConditionsDesSorties } from '../../src/lib/sortiesDeLaValidation'
import { ECRITURES_LIBRES_ABSENTES, type EcrituresLibresDesExports, type EcritureLibreDeLEtat } from '../../src/lib/ecrituresLibresDesExports'
import {
  composerEcrituresLibres, ecritureLibrePourLaBase, propositionDeLaRegle, refusDeLEcritureLibre, type ContexteDEcritureLibre, type SaisieDEcritureLibre,
} from '../../src/lib/ecritureLibre'
import { colonnesDesEcrituresLibres, ecritureLibreDeLaLigne, ecrituresLibresPourLesMoteurs } from '../../src/lib/ecrituresLibresVue'
import {
  composerLaContrePassation, contrePassationPourLaBase, refusDeLaContrePassation, saisieProposeeDeLaContrePassation,
} from '../../src/lib/contrePassationDesEcrituresLibres'
import { CHAMPS_BNC_NON_EXPORTES, formaterFec, numeroterFec, numerotationValidee, type ChampsBncDuFec } from '../../src/lib/fec'
import { demandeDeValidation, frontiereDeValidation, instantane2035, lireInstantane2035 } from '../../src/lib/validationExercice'
import { ouvertureDeLExercice } from '../../src/lib/reportDesSoldes'
import { periodesCouvertes, relireLesControles } from '../../src/lib/couvertureRelue'
import { moisRecusDuReleve } from '../../src/lib/hausseDuChiffreDAffaires'
import { RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU, relevesQuiNeTiennentPlus } from '../../src/lib/relevesQuiNeTiennentPlus'
import { enregistrerControleReleve } from '../../src/lib/controlesReleves'
import { confronterA2035, controlerLeFec } from '../fec/controleur.mjs'
import { aujourdHuiAParis } from '../../src/lib/format'
import { estLignePartagee, identiteLigne, planExportDossier, planReinsertion } from '../../src/lib/sauvegarde'
import { categoriesCommunesDeLaSauvegarde, refusDesCategoriesCommunes } from '../../src/lib/categoriesCommunesALaRestauration'
import type { SortiesDuRegistre } from '../../src/lib/sortieDImmobilisation'
import { vehiculesAuReelPourLesMoteurs } from '../../src/lib/vehiculesAuReelDesMoteurs'
import { vehiculeDeLaLigne, type VehiculeAuReelEnBase } from '../../src/lib/vehiculesAuReelVue'
import { partsPersonnellesPourLesMoteurs } from '../../src/lib/partsPersonnellesDesMoteurs'
import { sortieDeLaLigne, type SortieEnBase } from '../../src/lib/sortieDImmobilisationEnBase'
import { ecrituresAEnvoyer, etatDeLaSortieEcrite } from '../../src/lib/etatDeLaSortieEcrite'
import { compteDeLaNature } from '../../src/lib/ecrituresDeLaSortie'
import { ECRITURES_DES_SORTIES_PREVUES, ROLES_DE_LA_SORTIE } from '../../src/lib/rolesDeLaSortie'
import { partDUsageMixte } from '../../src/lib/partNonDeductible'
import { exporterDossier, restaurerSauvegarde, verifierRestauration } from '../../src/lib/sauvegardeDonnees'
import { COMPTE_AU_PLAN_GENERAL_EN_BASE_PREVU, refusDesComptesALaRestauration } from '../../src/lib/compteAuPlanGeneral'
import { REGISTRE_SANS_PART_EN_BASE_PREVU, refusDesPairesALaRestauration } from '../../src/lib/registreSansPartPersonnelle'
import { refusDesNaturesTaxablesALaRestauration } from '../../src/lib/franchiseDesRecettesTaxables'
import { brancherLaPoche, supabase as poche } from './postgrestDePoche.mts'
import { jouerLesGestesDeJanvier } from './gestesDeJanvier.mts'
import { jouerLeParcours, type SuiteDuParcours } from './parcoursEnBase.mts'
import { jouerLesRetraits } from './retraitsEnBase.mts'
import { jouerLesCotisationsEtBiens, type SuiteDesCotisationsEtBiens } from './cotisationsEtBiensEnBase.mts'
import { lireTout, type TrancheLue } from '../../src/lib/lectureComplete'
import {
  RELEVE_CHANGE_DEPUIS_L_APERCU, memesLignes, phraseDeLaRelectureIncomplete, phraseDesPiecesEcritesDepuisLaLecture, piecesEcritesDepuisLaLecture,
} from '../../src/lib/relectureAvantDEcrire'
import { retirerContrepartieBanque, synchroniserContrepartieBanque } from '../../src/lib/contrepartieBanque'
import { retenirLaVersionLue } from '../../src/lib/versionLue'
import { corpsDeLImportDuFacture } from '../../src/lib/importDuFactureAssuranceMaladie'
import { lireLeFactureAssuranceMaladie } from '../../src/lib/factureAssuranceMaladieLecture'
import { lireLesPaiementsAssuranceMaladie } from '../../src/lib/paiementsAssuranceMaladieLecture'
import { duContrePaye } from '../../src/lib/duContrePaye'
import { fenetreProposee } from '../../src/lib/duContrePayeVue'
import {
  csvCaisseEpargne, csvLcl, csvPaiementsAssuranceMaladie, enWindows1252, lireLeReleveCommeLOnglet, lireLesPaiementsCommeLaSection, ofxSgml, pdfDesBordereauxDeLExport, lireLesBordereauxCommeLaSection, reglageDeLExport,
  type FactureDeLExport, type OperationDuFichier,
} from './fichiersDuPraticien.mts'
import type { RegleDeSens } from '../../src/lib/sensDesReglesIgnorees'
import type { PaiementEnBase } from '../../src/lib/paiementsAssuranceMaladie'
import { rapprocherLesPaiements, type AssociationDuRapprochement, type PaiementDuRapprochement } from '../../src/lib/rapprochementAssuranceMaladie'
import { controlesDeLAssuranceMaladie, nombresDesControles, type MouvementControle } from '../../src/lib/controlesAssuranceMaladie'
import { identifiantsACiter, mouvementsEnTrop, refusDesCitations } from '../../src/lib/remedeDuReleve'
import { lireLesCitations, lireLesCitationsDeLaValidation, retirerLeMouvement } from '../../src/lib/remedeDuReleveLecture'
import type { CitationsDesMouvements } from '../../src/lib/remedeDuReleve'

// ── Les arguments ────────────────────────────────────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2)
const adresse = args.find((a) => !a.startsWith('--'))
const option = (nom: string, defaut: number) => Number(args.find((a) => a.startsWith(`--${nom}=`))?.slice(nom.length + 3) ?? defaut)
const GRAINE = option('graine', 20251)
const FOIS = option('fois', 1)
/** Les gestes laissés à faire (`--sans=a,b`), pour confronter ce que l'écran dit avant le clic à ce que la base refuse. */
const SANS = new Set(args.filter((a) => a.startsWith('--sans=')).flatMap((a) => a.slice(7).split(',')))
const GESTES_RETIRABLES = ['mouvement-libre', 'cotisation-non-rapprochee', 'encaissement-non-classe', 'piece-sans-ecriture', 'vente-non-ecrite',
  'dotation-non-ecrite', 'forfait-non-ecrit', 'paiement-personnel', 'piece-a-valider', 'associations-am', 'emprunt-non-rapproche', 'versement-non-ecrit']
for (const g of SANS) if (!GESTES_RETIRABLES.includes(g)) throw new Error(`Geste inconnu : ${g} (connus : ${GESTES_RETIRABLES.join(', ')}).`)
if (!adresse) throw new Error('Donnez l’adresse de la base : postgresql://postgres@127.0.0.1:<port>/<base>.')
const nomDeLaBase = new URL(adresse).pathname.replace(/^\//, '')
if (nomDeLaBase === '' || nomDeLaBase === 'postgres') throw new Error(`Base « ${nomDeLaBase} » refusée : l’outil écrit, il ne joue que sur une réplique.`)

// ── La base : psql, des gestes dans leur bloc ────────────────────────────────────────────────────────────────────────
const RUN = randomBytes(4).toString('hex')
const CHEF = `${RUN}-0000-4000-9000-000000000001`
const CABINET = `${RUN}-0000-4000-9000-000000000002`
const COMPTE_BANCAIRE = `${RUN}-0000-4000-9000-000000000003`
const remplacements: [string, string][] = []
/** Les identifiants fixes de l'année tirée, sous le préfixe de l'exécution ; les catégories et la nature, celles de la base. */
const R = (s: string) => {
  let r = s
  for (const [de, vers] of remplacements) r = r.replaceAll(de, vers)
  return r.replaceAll('00000000-0000-4000-8', `${RUN}-0000-4000-8`).replaceAll('cb-essai', COMPTE_BANCAIRE)
}
const DOSSIER = R(D)

function psql(script: string): { sortie: string; erreurs: string; code: number } {
  const r = spawnSync('psql', [adresse!, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: script, encoding: 'utf8', maxBuffer: 1 << 30 })
  return { sortie: r.stdout, erreurs: r.stderr, code: r.status ?? -1 }
}
function requete(sql: string): string {
  const r = psql(sql)
  if (r.code !== 0) throw new Error(`Requête refusée : ${r.erreurs}\n${sql.slice(0, 400)}`)
  return r.sortie.trim()
}
const lit = (s: string | null) => (s === null ? 'null' : `'${s.replaceAll("'", "''")}'`)
const js = (v: unknown) => `$J$${JSON.stringify(v)}$J$::jsonb`

interface Geste { tag: string; corps: string }
interface Issue { ok: boolean; retour: string; refus: string }
const JETON = (sub: string) => JSON.stringify({ sub, role: 'authenticated' })
/** Joue des gestes, chacun dans son bloc (une sous-transaction) : sous le chef du cabinet, ou en superutilisateur. */
function jouer(gestes: readonly Geste[], qui: 'chef' | 'postgres' = 'chef'): Map<string, Issue> {
  return jouerSous(qui === 'chef' ? CHEF : null, gestes)
}
function jouerSous(compte: string | null, gestes: readonly Geste[]): Map<string, Issue> {
  const tete = compte !== null
    ? `set role authenticated;\nselect set_config('request.jwt.claims', ${lit(JETON(compte))}, false);\n` : ''
  const corps = gestes.map((g, i) => `do $G$ declare r text; begin\n${R(g.corps)};\nset constraints all immediate;\n`
    + `raise notice 'OK§${i}§%', replace(coalesce(r, ''), E'\\n', ' ');\n`
    + `exception when others then raise notice 'REFUS§${i}§%§%', sqlstate, replace(sqlerrm, E'\\n', ' '); end $G$;`).join('\n')
  const r = psql(`set client_min_messages = notice;\n${tete}${corps}\n`)
  if (r.code !== 0) throw new Error(`Le script ne s'est pas joué : ${r.erreurs.slice(-1500)}`)
  const issues = new Map<string, Issue>()
  for (const ligne of r.erreurs.split('\n')) {
    const m = /NOTICE: {2}(OK|REFUS)§([^§]*)§(.*)$/.exec(ligne)
    if (!m) continue
    issues.set(gestes[Number(m[2])].tag, m[1] === 'OK' ? { ok: true, retour: m[3], refus: '' } : { ok: false, retour: '', refus: m[3] })
  }
  for (const g of gestes) if (!issues.has(g.tag)) issues.set(g.tag, { ok: false, retour: '', refus: 'aucune issue rendue' })
  return issues
}

// ── Le compte rendu ──────────────────────────────────────────────────────────────────────────────────────────────────
const refus: { etape: string; tag: string; refus: string }[] = []
const constats: string[] = []
function bilan(etape: string, issues: Map<string, Issue>) {
  const ko = [...issues].filter(([, i]) => !i.ok)
  for (const [tag, i] of ko) refus.push({ etape, tag, refus: i.refus })
  console.log(`${etape} : ${issues.size - ko.length}/${issues.size} accepté(s)${ko.length ? ` — refus : ${ko.slice(0, 4).map(([t, i]) => `${t} « ${i.refus} »`).join(' ; ')}` : ''}`)
}
const constat = (s: string) => { constats.push(s); console.log(`  · ${s}`) }

// ── L'année, éventuellement grossie ──────────────────────────────────────────────────────────────────────────────────
const RE_UUID = /00000000-0000-4000-8(\d{3})-(\d{12})/g
function decaler<T>(v: T, k: number): T {
  return JSON.parse(JSON.stringify(v).replace(RE_UUID, (u, genre: string, n: string) => (u === D || u === NATURE_MATERIEL.id ? u
    : `00000000-0000-4000-8${genre}-${String(Number(n) + k * 1_000_000).padStart(12, '0')}`))) as T
}
function fusionner(annees: AnneeTiree[]): AnneeTiree {
  if (annees.length === 1) return annees[0]
  const decalees = annees.map((a, k) => {
    const credits = new Map([...a.paiementsDuCredit].map(([rang, ids]) => [a.mouvements[rang], ids]))
    const mouvements = a.mouvements.map((x) => ({ ...decaler(x, k), libelle: `${x.libelle} ${k}` }))
    const credit = new Map<MouvementTire, string[]>()
    a.mouvements.forEach((x, i) => { const ids = credits.get(x); if (ids) credit.set(mouvements[i], decaler(ids, k)) })
    return { a, k, mouvements, credit }
  })
  const premiere = annees[0]
  const tous = decalees.flatMap((d) => d.mouvements).sort((x, y) => x.date.localeCompare(y.date))
  const paiementsDuCredit = new Map<number, string[]>()
  for (const d of decalees) for (const [x, ids] of d.credit) paiementsDuCredit.set(tous.indexOf(x), ids)
  const sommeDes = (compte: string) => decalees.reduce((s, d) => s + d.a.aNouveaux.filter((x) => x.compte === compte)
    .reduce((t, x) => t + (x.sens === 'debit' ? 1 : -1) * Math.round(x.montant * 100), 0), 0)
  const aNouveaux = premiere.aNouveaux.map((x) => { const net = sommeDes(x.compte); return { ...x, sens: net >= 0 ? 'debit' as const : 'credit' as const, montant: Math.abs(net) / 100 } })
  return {
    ...premiere,
    soldeOuverture: decalees.reduce((s, d) => s + Math.round(d.a.soldeOuverture * 100), 0) / 100,
    pieces: decalees.flatMap((d) => decaler(d.a.pieces, d.k)),
    immobilisations: decalees.flatMap((d) => decaler(d.a.immobilisations, d.k)),
    vehicules: decalees.flatMap((d) => decaler(d.a.vehicules, d.k)),
    cotisations: decalees.flatMap((d) => decaler(d.a.cotisations, d.k)),
    factures: decalees.flatMap((d) => decaler(d.a.factures, d.k)),
    operationsDeCaisse: decalees.flatMap((d) => decaler(d.a.operationsDeCaisse, d.k)),
    emprunts: decalees.flatMap((d) => decaler(d.a.emprunts, d.k)),
    // Une journée de deux graines se rencontre : chaque graine sous sa caisse, pour qu'un même paiement ne s'importe pas deux fois.
    paiementsAm: decalees.flatMap((d) => decaler(d.a.paiementsAm, d.k).map((p) => ({ ...p, caisse: (p.caisse ?? 0) + d.k, import_id: premiere.importAm.id }))),
    mouvements: tous, aNouveaux, paiementsDuCredit,
  }
}

const annee = fusionner(Array.from({ length: FOIS }, (_, k) => tirerLAnnee(GRAINE + k)))
// Les mouvements de l'emprunt d'une année fondue gardent leur emprunt : le composer n'en lit qu'un (le premier) ; une année
// grossie rapproche chaque échéance du sien, par le décalage de son libellé.
const empruntDuMouvement = (x: MouvementTire) => {
  const k = FOIS === 1 ? 0 : Number(x.libelle.split(' ').at(-1))
  return annee.emprunts[k]
}
const t0 = Date.now()
const compose: Composition = composer(annee)
console.log(`${SANS.size ? `GESTES LAISSÉS À FAIRE : ${[...SANS].join(', ')}\n` : ''}Année ${ANNEE}, graine ${GRAINE}, ×${FOIS} : ${annee.mouvements.length} mouvements, ${annee.pieces.length} pièces, `
  + `${annee.factures.length} factures, ${compose.brouillon.length} lignes au brouillon composé (${Date.now() - t0} ms) ; exécution ${RUN}.`)
if (!compose.validation.validable) {
  console.log(`  la composition elle-même n'est pas validable : ${compose.validation.prealables.filter((p) => p.bloquant).map((p) => p.message).join(' | ')}`)
}

// ── 0. Ce que l'application ne fait pas : le compte, le cabinet, ses modules, les catégories communes ─────────────────
// Les catégories communes de la production (REPBASE-Q1) : le fichier de la reprise, idempotent (une base rebâtie par
// `rejouer.py` les porte déjà ; une réplique d'avant le fichier les reçoit ici). Plus aucun identifiant ne se remplace : la
// sauvegarde du dossier citera ceux de la production, comme une sauvegarde de la production.
requete(`begin;\n${readFileSync(new URL('../../supabase/schema/reprise/categories_communes.sql', import.meta.url), 'utf8')}\ncommit;`)
const categoriesDeLaBase = JSON.parse(requete(`select coalesce(json_agg(c), '[]') from categories c where dossier_id is null`)) as Categorie[]
for (const k of CATEGORIES) {
  const enBase = categoriesDeLaBase.filter((c) => c.code === k.code)
  if (enBase.length !== 1 || enBase[0].id !== k.id || enBase[0].compte_comptable !== k.compte_comptable || enBase[0].poste_2035 !== k.poste_2035) {
    throw new Error(`La catégorie commune ${k.code} de la base n'est pas celle de la production (${JSON.stringify(enBase)}).`)
  }
}
const communesAvant = categoriesDeLaBase.length
// Une nature commune au 215400 : la production en porte une, et le semis des répliques la pose depuis le 17/12/2026
// (outils/leurre/semis/replique/1_semis_replique.sql) ; une copie semée avant ne l'a pas. Posée ici, en superutilisateur, à
// la ligne du semis, seulement si elle manque.
requete(`insert into natures_immobilisation (dossier_id, libelle, duree_annees_defaut, ordre, compte_immobilisation)
  select null, 'Matériel fictif au 215400', 5, 2, '215400'
  where not exists (select 1 from natures_immobilisation where dossier_id is null and compte_immobilisation = '215400')`)
const naturesDeLaBase = JSON.parse(requete(`select coalesce(json_agg(n), '[]') from natures_immobilisation n where dossier_id is null`)) as NatureImmobilisation[]
const nature = naturesDeLaBase.find((n) => n.compte_immobilisation === NATURE_MATERIEL.compte_immobilisation)
if (!nature) throw new Error('Aucune nature commune au 215400.')
remplacements.push([NATURE_MATERIEL.id, nature.id])
bilan('0. le cabinet jetable', jouer([
  { tag: 'compte', corps: `insert into auth.users (id, email) values ('${CHEF}', 'chef-${RUN}@repetition.invalid')` },
  { tag: 'cabinet', corps: `insert into cabinets (id, nom) values ('${CABINET}', 'Cabinet de répétition ${RUN}')` },
  { tag: 'chef', corps: `insert into cabinet_admins (user_id, cabinet_id, role, email) values ('${CHEF}', '${CABINET}', 'comptable_en_chef', 'chef-${RUN}@repetition.invalid')` },
  { tag: 'modules', corps: `insert into options_des_cabinets (cabinet_id, module, ouverte) select '${CABINET}', m, true from unnest(array['tenue','facturation','assurance_maladie','assistant','facture_electronique','connexion_bancaire','honoraires','espace_client']) m on conflict (cabinet_id, module) do update set ouverte = true` },
], 'postgres'))

// ── 1. Le dossier, son modèle, son statut de TVA, la bascule, son compte bancaire, sa balance reprise ─────────────────
const ventesDeFaitures = [...annee.factures].sort((a, b) => a.facture.date_emission.localeCompare(b.facture.date_emission))
bilan('1. le dossier', jouer([
  { tag: 'dossier', corps: `insert into dossiers (id, nom, code_naf, libelle_naf) values ('${DOSSIER}', 'RÉPÉTITION ${RUN}', '86.90E', 'Activités des professionnels de la rééducation')` },
  { tag: 'modèle', corps: `update dossiers set compte_notes_de_frais = '${MODELE.compteNotesDeFrais}' where id = '${DOSSIER}'` },
  { tag: 'statut de TVA', corps: `update dossiers set statut_tva = 'exonere', article_exoneration = 'cgi_261_4_1' where id = '${DOSSIER}'` },
  { tag: 'bascule', corps: `update dossiers set ventes_par_les_factures = true where id = '${DOSSIER}'` },
  { tag: 'compte bancaire', corps: `insert into comptes_bancaires (id, dossier_id, libelle, principal) values ('${COMPTE_BANCAIRE}', '${DOSSIER}', 'Compte courant', true)` },
  { tag: 'balance reprise', corps: `perform enregistrer_a_nouveaux('${DOSSIER}', '${OUVERTURE}', 'balance-${ANNEE - 1}.csv', '${'0'.repeat(56)}${RUN}', ${js(annee.aNouveaux.map((a) => ({ compte: a.compte, compte_origine: a.compte_origine ?? '', libelle: a.libelle, sens: a.sens, montant: a.montant })))})` },
]))

// ── 2. Les relevés importés, les pièces, les biens, le véhicule, les échéances, l'emprunt ─────────────────────────────
const lignesComposees = compose.lignes
bilan('2a. les relevés', jouer([
  ...chunk(lignesComposees, 200).map((lot, i) => ({ tag: `lot ${i}`, corps: `insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier, libelle_brut) select * from json_to_recordset(${js(lot.map((l) => ({ id: l.id, dossier_id: l.dossier_id, compte_bancaire_id: l.compte_bancaire_id, date: l.date, libelle: l.libelle, montant: l.montant, statut: 'non_rapprochee', source_fichier: l.source_fichier, libelle_brut: l.libelle_brut })))}::json) as x(id uuid, dossier_id uuid, compte_bancaire_id uuid, date date, libelle text, montant numeric, statut text, source_fichier text, libelle_brut text)` })),
  ...[...compose.releve.controles].map(([nom, k]) => ({ tag: `contrôle ${nom}`, corps: `insert into controles_releves_bancaires (dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final, somme_mouvements, ecart, coherent, periode_debut, periode_fin) values ('${DOSSIER}', '${COMPTE_BANCAIRE}', ${lit(nom)}, ${k.soldeInitial}, ${k.soldeFinal}, ${k.sommeMouvements}, ${k.ecart}, ${k.coherent}, ${lit(k.dateInitiale)}, ${lit(k.dateFinale)}) on conflict (dossier_id, source_fichier) do nothing` })),
]))
const pieceInseree = (p: Piece) => ({
  id: p.id, dossier_id: p.dossier_id, uploaded_by: CHEF, source: p.source, storage_path: p.storage_path, nom_fichier: p.nom_fichier,
  storage_hash: p.storage_hash, date_piece: p.date_piece, tiers: p.tiers, montant_ht: p.montant_ht, montant_tva: p.montant_tva,
  montant_ttc: p.montant_ttc, devise: p.devise, categorie_id: p.categorie_id, type_piece: p.type_piece, statut: p.statut, confiance: p.confiance,
  created_at: p.created_at,
})
const COLONNES_PIECE = Object.keys(pieceInseree(annee.pieces[0])).join(', ')
const piecesInserees = SANS.has('piece-a-valider') ? [...annee.pieces, annee.aValider] : annee.pieces
bilan('2b. les pièces, les biens, le véhicule, les échéances, l’emprunt', jouer([
  ...piecesInserees.map((p) => ({ tag: `pièce ${p.nom_fichier}`, corps: `insert into pieces (${COLONNES_PIECE}) select ${COLONNES_PIECE} from json_populate_record(null::pieces, ${js(pieceInseree(p))}::json)` })),
  ...annee.immobilisations.map((b) => ({ tag: `bien ${b.libelle} ${b.id.slice(-6)}`, corps: `insert into immobilisations (id, dossier_id, piece_id, nature_id, libelle, valeur, date_acquisition, date_mise_en_service, duree_annees) values ('${b.id}', '${DOSSIER}', ${lit(b.piece_id)}, '${b.nature_id}', ${lit(b.libelle)}, ${b.valeur}, '${b.date_acquisition}', ${lit(b.date_mise_en_service)}, ${b.duree_annees})` })),
  ...annee.vehicules.map((v) => ({ tag: `véhicule ${v.id.slice(-6)}`, corps: `insert into vehicules (id, dossier_id, annee, modele, type, puissance_fiscale, bareme, motorisation, carburant, km_professionnel, inscrit_immobilisations) values ('${v.id}', '${DOSSIER}', ${v.annee}, ${lit(v.modele)}, ${lit(v.type)}, ${v.puissance_fiscale}, ${lit(v.bareme)}, ${lit(v.motorisation)}, ${lit(v.carburant)}, ${v.km_professionnel}, ${v.inscrit_immobilisations})` })),
  ...annee.cotisations.map((k) => ({ tag: `échéance ${k.echeance} ${k.organisme} ${k.id.slice(-4)}`, corps: `insert into cotisations_declarees (id, dossier_id, echeance, montant_appele, montant_verse, montant_csg_crds, previsionnel, organisme, annee_payee, nature) values ('${k.id}', '${DOSSIER}', '${k.echeance}', ${k.montant_appele}, ${k.montant_verse}, ${k.montant_csg_crds}, ${k.previsionnel}, ${lit(k.organisme ?? null)}, ${k.annee_payee}, ${lit(k.nature ?? null)})` })),
  ...annee.emprunts.map((e) => ({ tag: `emprunt ${e.id.slice(-6)}`, corps: `insert into emprunts (id, dossier_id, nom, organisme_preteur, capital_initial, taux_annuel, date_debut, duree_mois) values ('${e.id}', '${DOSSIER}', ${lit(e.nom)}, null, ${e.capital_initial}, ${e.taux_annuel}, '${e.date_debut}', ${e.duree_mois})` })),
]))
// La date de dépôt de chaque pièce : sur une base qui tient la date de dépôt (la n° 64, `date_de_depot_tenue_par_la_base`, 334),
// une pièce insérée sous le chef prend l'instant de l'exécution à la place de celle que l'année tirée fournit ; seule la
// restauration (le super-administrateur, 13b) la garde. Aucun calcul de l'outil ne la lit (chaque pièce tirée porte sa date) :
// la ligne dit laquelle des deux la base a gardée, pour qu'une passe ne le taise pas.
{
  const fournies = piecesInserees.map((p) => ({ id: p.id, created_at: p.created_at }))
  const [gardees, total] = requete(R(`select count(*) filter (where p.created_at = f.created_at) || '|' || count(*) from pieces p join jsonb_to_recordset(${js(fournies)}) as f(id uuid, created_at timestamptz) on f.id = p.id`)).split('|')
  console.log(`  dates de dépôt des pièces : ${gardees} gardée(s) sur ${total} fournie(s)${gardees === total ? '' : ' (la base tient la date de dépôt : l’instant de l’exécution)'}`)
}

// ── 3. Les factures, validées dans l'ordre de leurs dates (la garde refuse une date d'avant la plus récente de la série) ─
const mention = mentionTva('exonere', 'cgi_261_4_1')
const issuesFactures = jouer(ventesDeFaitures.map((f) => ({
  tag: f.facture.id,
  corps: `select x.facture_id::text || '|' || coalesce(x.numero, '') into r from enregistrer_facture('${DOSSIER}', null, ${js({
    type: 'facture', type_client: 'non_assujetti', tiers_nom: f.facture.tiers_nom, date_emission: f.facture.date_emission, date_echeance: null,
    mentions_legales: mention, emetteur_nom: `RÉPÉTITION ${RUN}`, emetteur_siret: null, emetteur_adresse: null,
    montant_ht: f.facture.montant_ttc, montant_tva: 0, montant_ttc: f.facture.montant_ttc, contact_id: null, nature_operation: 'services',
  })}, ${js([{ designation: f.ligne.designation, quantite: f.ligne.quantite, prix_unitaire_ht: f.ligne.prix_unitaire_ht, taux_tva: 0 }])}, true) x`,
})))
bilan('3a. les factures (enregistrer_facture, validées)', issuesFactures)
const factureDeLaBase = new Map<string, string>()
// Le numéro que la base a donné (la série du mandataire, le cabinet validant), et celui que la composition a tiré : le FEC
// composé des deux côtés se compare sous les numéros de la composition.
const numeroDeLaComposition = new Map<string, string>()
for (const [tag, i] of issuesFactures) {
  if (!i.ok) continue
  const [id, numero] = i.retour.split('|')
  factureDeLaBase.set(R(tag), id)
  numeroDeLaComposition.set(numero, annee.factures.find((f) => f.facture.id === tag)!.facture.numero!)
}
const sousLesNumerosComposes = (fec: string) => fec.replaceAll(RUN, '00000000').replace(/M\d{4}-\d{4}/g, (n) => numeroDeLaComposition.get(n) ?? n)
const encaissementsComposes = compose.entrees.encaissements
const issuesEncaissements = jouer([...encaissementsComposes].sort((a, b) => a.date_encaissement.localeCompare(b.date_encaissement)).flatMap((e) => {
  const facture = factureDeLaBase.get(R(e.facture_id))
  if (!facture) return []
  return [{ tag: e.id, corps: `r := (select enregistrer_encaissement('${DOSSIER}', '${facture}', '${e.date_encaissement}', ${e.montant}, ${lit(e.moyen)}, ${e.ligne_bancaire_id ? `'${e.ligne_bancaire_id}'` : 'null'}, ${js([{ taux: 0, montant: e.montant }])}))::text` }]
}))
bilan('3b. les encaissements (enregistrer_encaissement)', issuesEncaissements)

// ── 4. La caisse ─────────────────────────────────────────────────────────────────────────────────────────────────────
bilan('4. la caisse', jouer([...annee.operationsDeCaisse].sort((a, b) => a.date.localeCompare(b.date)).map((op) => {
  if (op.genre === 'paiement') return { tag: `paiement ${op.date}`, corps: `perform regler_piece_par_la_caisse('${DOSSIER}', '${op.piece_id}', '${op.date}', ${op.montant})` }
  const categorie = CATEGORIES.find((k) => k.id === op.categorie_id) ?? null
  const ecritures = ecritureDeLOperation({ genre: op.genre, date: op.date, montant: op.montant, taux_tva: op.taux_tva, categorie }, MODELE)
  return { tag: `${op.genre} ${op.date}`, corps: `perform enregistrer_operation_caisse('${DOSSIER}', '${op.genre}', '${op.date}', ${op.montant}, ${op.categorie_id ? `'${op.categorie_id}'` : 'null'}, null, ${op.encaissements_du_jour === null ? 'null' : `array[${op.encaissements_du_jour.map((x) => `'${x}'`).join(',')}]::uuid[]`}, ${js(ecritures)})` }
})))

// ── 5. Chaque mouvement par SA fonction ──────────────────────────────────────────────────────────────────────────────
function gesteDuMouvement(l: LigneBancaire, x: MouvementTire): Geste | null {
  const k = x.classement
  const tag = `${l.date} ${l.libelle} ${l.id.slice(-4)}`
  switch (k.type) {
    case 'piece': return { tag, corps: `update lignes_bancaires set statut = 'rapprochee', piece_id = '${k.pieceId}' where id = '${l.id}' and statut = 'non_rapprochee' returning id into r; if r is null then raise exception 'aucune ligne rapprochée'; end if` }
    case 'categorie': return { tag, corps: `perform affecter_mouvement_bancaire('${l.id}', '${k.categorie.id}', ${js(ecritureDuMouvement(l, k.categorie.compte_comptable!, null, PLAN))}, null)` }
    case 'cotisation': return { tag, corps: `perform rapprocher_cotisation('${l.id}', '${k.cotisationId}', ${js(ecritureDeLaCotisation(l, annee.cotisations.find((c) => c.id === k.cotisationId)!, MODELE.mode, PLAN))})` }
    case 'personnel': return { tag, corps: `perform classer_virement_personnel('${l.id}', ${js(ecritureDuVirementPersonnel(l, MODELE))})` }
    case 'caisse': return { tag, corps: `perform ecrire_mouvement_compte_bilan('${l.id}', '${PLAN.caisse}', ${js(ecritureDuCompteDeBilan(l, PLAN.caisse, PLAN))})` }
    case 'emprunt': {
      const d = { echeance: k.echeance.numero, interets: k.echeance.interets, assurance: k.assurance }
      return { tag, corps: `perform rapprocher_echeance_emprunt('${l.id}', '${empruntDuMouvement(x).id}', ${d.echeance}, ${d.interets}, ${d.assurance}, ${js(ecritureDeLEcheance(l, d, PLAN))})` }
    }
    // L'année tirée n'en plante que pour le contre-calcul de la 2035, hors de la base (src/lib/contreCalcul2035.test.ts).
    case 'ventile': throw new Error('Un mouvement ventilé ne se rejoue pas ici.')
    case 'encaissements': return { tag, corps: `perform classer_mouvement_par_encaissements('${DOSSIER}', '${l.id}')` }
  }
}
const RETRAIT_DU_TYPE: Record<string, string> = {
  'mouvement-libre': 'categorie', 'cotisation-non-rapprochee': 'cotisation', 'encaissement-non-classe': 'encaissements',
  'emprunt-non-rapproche': 'emprunt', 'versement-non-ecrit': 'caisse',
}
const typesRetires = new Set([...SANS].flatMap((g) => (RETRAIT_DU_TYPE[g] ? [RETRAIT_DU_TYPE[g]] : [])))
const retires = new Set<string>()
for (const l of compose.lignes) {
  const t = compose.mouvementDeLaLigne.get(l.id)!.classement.type
  if (typesRetires.has(t) && ![...retires].some((id) => compose.mouvementDeLaLigne.get(id)!.classement.type === t)) retires.add(l.id)
}
const gestesDuReleve = compose.lignes.filter((l) => !retires.has(l.id)).flatMap((l) => { const g = gesteDuMouvement(l, compose.mouvementDeLaLigne.get(l.id)!); return g ? [g] : [] })
const issuesReleve = jouer(gestesDuReleve)
bilan('5. le relevé, mouvement par mouvement', issuesReleve)
const parType = new Map<string, [number, number]>()
compose.lignes.forEach((l) => {
  if (retires.has(l.id)) return
  const g = gesteDuMouvement(l, compose.mouvementDeLaLigne.get(l.id)!)!
  const t = compose.mouvementDeLaLigne.get(l.id)!.classement.type
  const [n, ok] = parType.get(t) ?? [0, 0]
  parType.set(t, [n + 1, ok + (issuesReleve.get(g.tag)?.ok ? 1 : 0)])
})
console.log(`  par geste : ${[...parType].map(([t, [n, ok]]) => `${t} ${ok}/${n}`).join(', ')}`)

// ── 6. L'échéance payée du compte personnel, et les paiements de l'assurance maladie ───────────────────────────────────
bilan('6a. le paiement personnel d’une échéance', jouer(annee.cotisations.filter((k) => k.paiement_personnel_le && !SANS.has('paiement-personnel')).map((k) => ({
  tag: k.id, corps: `perform enregistrer_paiement_personnel_cotisation('${DOSSIER}', '${k.id}', '${k.paiement_personnel_le}', ${js(ecritureDuPaiementPersonnel(k, MODELE))})`,
}))))
const importAm = {
  version: 1,
  paiements: annee.paiementsAm.map((p) => ({ date_journee_comptable: p.date_journee_comptable, regime: p.regime, caisse: p.caisse,
    organisme_complementaire: p.organisme_complementaire, part: p.part, montant_centimes: p.montant_centimes,
    regularisations_centimes: p.regularisations_centimes, nombre_de_factures: p.nombre_de_factures })),
  rejets: null,
}
bilan('6b. l’import des paiements de l’assurance maladie', jouer([{ tag: 'import', corps: `r := (select (importer_paiements_assurance_maladie('${DOSSIER}', ${js(importAm)})).id)::text` }]))
// Les paiements de la base retrouvés par leur clé (journée, organisme, part) ; puis associés à leur crédit, comme la fiche.
const paiementsDeLaBase = JSON.parse(requete(`select coalesce(json_agg(p), '[]') from paiements_assurance_maladie p where dossier_id = '${DOSSIER}'`)) as typeof annee.paiementsAm
const cle = (p: { date_journee_comptable: string; regime: number | null; caisse: number | null; part: string; montant_centimes: number }) => `${p.date_journee_comptable}|${p.regime}|${p.caisse}|${p.part}|${p.montant_centimes}`
const paiementDeLaBase = new Map(paiementsDeLaBase.map((p) => [cle(p), p.id]))
const associations: { paiement: string; ligne: string }[] = []
for (const [rang, ids] of annee.paiementsDuCredit) {
  const x = annee.mouvements[rang]
  const ligne = compose.lignes.find((l) => compose.mouvementDeLaLigne.get(l.id) === x)
  if (!ligne) continue
  for (const id of ids) {
    const p = annee.paiementsAm.find((q) => q.id === id)!
    const enBase = paiementDeLaBase.get(cle(p))
    if (enBase) associations.push({ paiement: enBase, ligne: ligne.id })
  }
}
bilan('6c. les associations aux crédits', jouer(chunk(SANS.has('associations-am') ? associations.filter((a) => a.ligne !== associations[0]?.ligne) : associations, 100).map((lot, i) => ({
  tag: `lot ${i}`, corps: `perform associer_paiements_assurance_maladie('${DOSSIER}', array[${lot.map((a) => `'${a.paiement}'`).join(',')}]::uuid[], array[${lot.map((a) => `'${a.ligne}'`).join(',')}]::uuid[])`,
}))))

// ── La lecture du dossier, comme les écrans la font (en entier), et ce que les moteurs en tirent ──────────────────────
interface Lu {
  pieces: Piece[]; categories: Categorie[]; natures: NatureImmobilisation[]; immobilisations: Immobilisation[]; vehicules: VehiculeDossier[]
  cotisations: CotisationDeclaree[]; lignes: LigneBancaire[]; brouillon: EcritureBrouillon[]; aNouveaux: ANouveau[]; caisse: OperationCaisse[]
  factures: FactureDesEcritures[]; lignesDeFacture: LigneDeFacture[]; encaissements: EncaissementDesEcritures[]; parts: PartVendue[]
  emprunts: EmpruntLu[]; controles: ControleReleveBancaire[]; comptes: CompteDuReleve[]; exercices: ExerciceValide[]
  /** Les ventilations et les règlements groupés du relevé (12q, `--second-compte`) : les moteurs les reçoivent comme l'écran. */
  ventilations: VentilationBancaire[]; reglements: ReglementGroupe[]
  soldesReportes: { compte: string; sens: 'debit' | 'credit'; montant: number; date: string }[]
  /** Les écritures libres lues comme l'onglet les lit (`ecritureLibreDeLaLigne`), puis passées aux moteurs. */
  libres: EcritureLibreDeLEtat[]; ecrituresLibres: EcrituresLibresDesExports
  /** Les sorties du registre, relues comme lib/sortiesDImmobilisationsLecture.ts les relit (`sortieDeLaLigne`). */
  sorties: SortieEnBase[]
  /** Les véhicules aux frais réels, relus comme lib/vehiculesAuReelLecture.ts les relit (`vehiculeDeLaLigne`). */
  vehiculesAuReel: VehiculeAuReelEnBase[]
}
function lire(): Lu {
  const t = (table: string, filtre = `dossier_id = '${DOSSIER}'`, ordre = 'id') => `'${table}', (select coalesce(json_agg(x order by ${ordre}), '[]') from ${table} x where ${filtre})`
  const json = requete(`select json_build_object(${[
    t('pieces'), t('categories', `dossier_id = '${DOSSIER}' or dossier_id is null`), t('natures_immobilisation', `dossier_id = '${DOSSIER}' or dossier_id is null`),
    t('immobilisations'), t('vehicules'), t('cotisations_declarees'), t('lignes_bancaires'), t('ecritures_brouillon'), t('a_nouveaux'), t('operations_caisse'),
    t('factures_emises'), t('facture_lignes', `facture_id in (select id from factures_emises where dossier_id = '${DOSSIER}')`, 'facture_id, ordre'),
    t('encaissements_factures'), t('encaissements_factures_taux', `encaissement_id in (select id from encaissements_factures where dossier_id = '${DOSSIER}')`, 'encaissement_id, taux'),
    t('emprunts'), t('controles_releves_bancaires'), t('sorties_d_immobilisations', `dossier_id = '${DOSSIER}'`, 'date_sortie, id'), t('comptes_bancaires'), t('exercices_valides', `dossier_id = '${DOSSIER}'`, 'annee'), t('soldes_reportes'),
    t('ventilations_bancaires'), t('reglements_groupes'), t('vehicules_au_reel', `dossier_id = '${DOSSIER}'`, 'annee, id'),
    `'ecritures_libres', (select coalesce(json_agg(x order by exercice, numero, id), '[]') from (select ${colonnesDesEcrituresLibres(true)} from ecritures_libres where dossier_id = '${DOSSIER}') x)`,
  ].join(', ')})`)
  const o = JSON.parse(json) as Record<string, unknown[]>
  const libres = (o.ecritures_libres as unknown[]).map((l) => ecritureLibreDeLaLigne(l, DOSSIER))
  if (libres.some((e) => e === null)) throw new Error('Une écriture libre de la base n’a pas la forme que l’onglet lit.')
  const ecrituresLibres = ecrituresLibresPourLesMoteurs({ dossierId: DOSSIER, etat: 'lues', ecritures: libres as EcritureLibreDeLEtat[], auteurs: new Map(), motifDesAuteurs: null }, DOSSIER)
  if (ecrituresLibres === null) throw new Error('Les écritures libres ne se passent pas aux moteurs.')
  const sorties = (o.sorties_d_immobilisations as unknown[]).map((l) => sortieDeLaLigne(l, DOSSIER))
  if (sorties.some((x) => x === null)) throw new Error('Une sortie du registre n’a pas la forme que la base écrit.')
  const parts = (o.encaissements_factures_taux as { encaissement_id: string; taux: number; montant: number }[]).map((p) => ({ ...p, dossier_id: DOSSIER }))
  return {
    pieces: o.pieces as Piece[], categories: o.categories as Categorie[], natures: o.natures_immobilisation as NatureImmobilisation[],
    immobilisations: o.immobilisations as Immobilisation[], vehicules: o.vehicules as VehiculeDossier[], cotisations: o.cotisations_declarees as CotisationDeclaree[],
    lignes: o.lignes_bancaires as LigneBancaire[], brouillon: o.ecritures_brouillon as EcritureBrouillon[], aNouveaux: o.a_nouveaux as ANouveau[],
    caisse: o.operations_caisse as OperationCaisse[], factures: o.factures_emises as FactureDesEcritures[], lignesDeFacture: o.facture_lignes as LigneDeFacture[],
    encaissements: o.encaissements_factures as EncaissementDesEcritures[], parts, emprunts: o.emprunts as EmpruntLu[],
    controles: o.controles_releves_bancaires as ControleReleveBancaire[], comptes: o.comptes_bancaires as CompteDuReleve[],
    exercices: o.exercices_valides as ExerciceValide[], soldesReportes: o.soldes_reportes as Lu['soldesReportes'],
    libres: libres as EcritureLibreDeLEtat[], ecrituresLibres, sorties: sorties as SortieEnBase[],
    ventilations: o.ventilations_bancaires as VentilationBancaire[], reglements: o.reglements_groupes as ReglementGroupe[],
    vehiculesAuReel: (o.vehicules_au_reel as unknown[]).map((l) => { const v = vehiculeDeLaLigne(l, DOSSIER); if (v === null) throw new Error('Un véhicule aux frais réels n’a pas la forme que la section lit.'); return v }),
  }
}

function moteurs(lu: Lu) {
  const banques: BanquesDuDossier = banquesDuDossier({ etat: 'lus', comptes: lu.comptes }, PLAN)
  const caisseLue: CaisseLue = { dossierId: DOSSIER, enBase: true, lignes: lu.caisse, complete: true, motif: null }
  const recettesDeCaisse = recettesPourLesMoteurs(recettesDeCaisseDuDossier(caisseLue, DOSSIER, lu.categories, false))
  const operationsDeCaisse = operationsPourLesControles(operationsDeCaisseDuDossier(caisseLue, DOSSIER))
  const paiementsDeLaCaisse = paiementsParLaCaisseDuDossier(caisseLue, DOSSIER)
  if (recettesDeCaisse === null || operationsDeCaisse === null || paiementsDeLaCaisse === null) throw new Error('La caisse de la base ne se lit pas.')
  const paiements = paiementsDesPieces(lu.lignes, lu.reglements, [], paiementsDeLaCaisse)
  const partsReleve = partsDuReleve(lu.lignes, lu.categories, lu.ventilations, false)
  const comptees = cotisationsComptees(lu.cotisations, lu.lignes, MODELE.mode)
  const ventes = ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE, dossierId: DOSSIER, factures: lu.factures, lignes: lu.lignesDeFacture, encaissements: lu.encaissements, parts: lu.parts, acomptes: SANS_ACOMPTE })
  // Tous les mouvements du dossier, comme `lireLesSourcesDesEcrituresDeVente` les lit : un mouvement RÉSERVÉ à un encaissement
  // (pas encore classé) en est, et la Vue d'ensemble comme les préalables le reconnaissent par là.
  const mouvementsDesEncaissements = lu.lignes
  const sourcesEcritures: SourcesDesEcrituresDeVente = {
    piecesCitees: AUCUNE_PIECE_CITEE, dossierId: DOSSIER, factures: lu.factures, lignes: lu.lignesDeFacture, encaissements: lu.encaissements, parts: lu.parts,
    mouvements: mouvementsDesEncaissements, exemplaires: [], reprises: [],
  }
  const pourLa2035 = ecrituresDesVentesPourLa2035({
    dossierId: DOSSIER, ventesParLesFactures: true, facturesSources: ventes.sources, lecture: { dossierId: DOSSIER, etat: 'lue', sources: sourcesEcritures },
    mode: MODELE.mode, plan: PLAN, banques,
  })
  const composition = ecrituresDesVentesFacturees({
    sources: { dossierId: DOSSIER, factures: lu.factures, lignes: lu.lignesDeFacture, encaissements: lu.encaissements, parts: lu.parts },
    mouvements: mouvementsDesEncaissements, comptesDeContrepartie: new Map(), exemplaires: [], mode: MODELE.mode, plan: PLAN, banques,
  })
  const acquisitions = acquisitionsDesBiens(lu.immobilisations, lu.natures, OUVERTURE)
  const validees = lu.pieces.filter((p) => p.statut === 'validee')
  // Les parts personnelles des pièces, lues comme l'onglet Écritures les lit (`partsPersonnellesPourLesMoteurs`) : la répétition
  // passait `PARTS_PERSONNELLES_ABSENTES`, qui écrit entière une pièce à part (12r en porte une).
  const parts = partsPersonnellesPourLesMoteurs(validees)
  if (parts === null) throw new Error('La part personnelle d’une pièce n’a pas été lue.')
  const generation = ecrituresAGenerer(DOSSIER, piecesAComptabiliser(validees, lu.categories, acquisitions, ventes.sources), lu.brouillon, false, paiements, MODELE, null, banques, parts)
  return { parts, banques, caisseLue, recettesDeCaisse, operationsDeCaisse, paiements, partsReleve, comptees, ventes, sourcesEcritures, pourLa2035, composition, generation, validees }
}

// ── 6v. Les variantes adverses (`--variante=a1|a2|b|c1|c2`), sur l'année tirée, avant « Générer » et la validation ─────
// a1 : avril importé une seconde fois sous un autre format (un OFX, libellés tronqués : le dédoublonnage ne les reconnaît pas,
//      le recouvrement confirmé), ses doublons laissés à traiter ; a2 : les mêmes, le cabinet classant chaque doublon comme
//      son original (une catégorie), « Ignorer » les autres — l'écran retient (`banque-au-releve-retenue`), la base valide,
//      un écart attendu (étape 10) ; b : un achat validé du 26/12 payé par un chèque passé au relevé
//      le 02/01 de l'année suivante ; c1 : une échéance rapprochée modifiée (+40 € de versé, tous de CSG-CRDS) sans que son
//      écriture soit réécrite (le second temps de « Modifier » perdu ; la base la retient depuis la 59, 329, l'issue attendue,
//      étape 10) ; c2 : la même, réécrite par `rapprocher_cotisation`.
const VARIANTE = args.find((a) => a.startsWith('--variante='))?.slice(11) ?? null
const SORTIES = args.find((a) => a.startsWith('--sorties='))?.slice(10) ?? null
if (SORTIES) mkdirSync(SORTIES, { recursive: true })
if (VARIANTE) {
  const lu = lire()
  const gestes: Geste[] = []
  if (VARIANTE === 'a1' || VARIANTE === 'a2') {
    const avril = lu.lignes.filter((l) => l.date.startsWith(`${ANNEE}-04`))
    const doublons = avril.map((l, i) => ({ ...l, id: `${RUN}-0000-4000-8998-${String(i).padStart(12, '0')}`, libelle: `${l.libelle.toUpperCase().slice(0, 16)} OFX`, statut: 'non_rapprochee' as const,
      piece_id: null, cotisation_id: null, categorie_id: null, compte_bilan: null, prelevement_personnel: false, emprunt_id: null, emprunt_echeance: null,
      emprunt_interets: null, emprunt_assurance: null, encaissements_de_factures: false, source_fichier: `releve-${ANNEE}-04.ofx`, libelle_brut: null }))
    gestes.push({ tag: `avril en OFX (${doublons.length} mouvements)`, corps: `insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier) select id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier from json_populate_recordset(null::lignes_bancaires, ${js(doublons.map((d) => ({ id: d.id, dossier_id: DOSSIER, compte_bancaire_id: COMPTE_BANCAIRE, date: d.date, libelle: d.libelle, montant: d.montant, statut: 'non_rapprochee', source_fichier: d.source_fichier })))}::json)` })
    bilan('6v. (a) avril importé une seconde fois, en OFX', jouer(gestes))
    console.log(`  6v. ${doublons.length} doublon(s) : ${avril.filter((l) => l.categorie_id).length} classé(s) par catégorie à l’original, ${avril.filter((l) => !l.categorie_id).length} autre(s)`)
    if (VARIANTE === 'a2') {
      const cat = new Map(lu.categories.map((k) => [k.id, k]))
      bilan('6v. (a2) les doublons classés comme leur original', jouer(doublons.map((d, i) => {
        const k = avril[i].categorie_id ? cat.get(avril[i].categorie_id!) : null
        return k ? { tag: `catégorie ${d.date} ${d.libelle}`, corps: `perform affecter_mouvement_bancaire('${d.id}', '${k.id}', ${js(ecritureDuMouvement(d, k.compte_comptable!, null, PLAN))}, null)` }
          : { tag: `ignorer ${d.date} ${d.libelle}`, corps: `update lignes_bancaires set statut = 'ignoree' where id = '${d.id}' and statut = 'non_rapprochee' returning id into r; if r is null then raise exception 'aucune ligne ignorée'; end if` }
      })))
    }
  } else if (VARIANTE === 'b') {
    const modele = lu.pieces.find((p) => p.statut === 'validee' && p.type_piece === 'achat' && p.categorie_id)!
    const id = `${RUN}-0000-4000-8997-000000000001`
    const piece = { ...pieceInseree(modele), id, dossier_id: DOSSIER, storage_path: `${DOSSIER}/piece-cheque.pdf`, nom_fichier: 'piece-cheque.pdf', storage_hash: `cheque-${RUN}`,
      date_piece: `${ANNEE}-12-26`, created_at: `${ANNEE}-12-27T10:00:00Z`, tiers: 'Fournisseur payé par chèque', montant_ht: 240, montant_tva: 0, montant_ttc: 240 }
    const ligne = `${RUN}-0000-4000-8997-000000000002`
    bilan('6v. (b) l’achat du 26/12 payé par un chèque passé au relevé le 02/01', jouer([
      { tag: 'pièce', corps: `insert into pieces (${COLONNES_PIECE}) select ${COLONNES_PIECE} from json_populate_record(null::pieces, ${js(piece)}::json)` },
      { tag: 'mouvement du 02/01', corps: `insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier) values ('${ligne}', '${DOSSIER}', '${COMPTE_BANCAIRE}', '${ANNEE + 1}-01-02', 'CHEQUE 0001234', -240, 'non_rapprochee', 'releve-${ANNEE + 1}-01.csv')` },
      { tag: 'rapprochement', corps: `update lignes_bancaires set statut = 'rapprochee', piece_id = '${id}' where id = '${ligne}' and statut = 'non_rapprochee' returning id into r; if r is null then raise exception 'aucune ligne rapprochée'; end if` },
    ]))
    console.log(`  6v. modèle : ${modele.nom_fichier} (catégorie ${lu.categories.find((k) => k.id === modele.categorie_id)?.libelle})`)
  } else if (VARIANTE === 'c1' || VARIANTE === 'c2') {
    const l = lu.lignes.find((x) => x.statut === 'rapprochee' && x.cotisation_id && x.date.startsWith(`${ANNEE}-0`))!
    const c = lu.cotisations.find((k) => k.id === l.cotisation_id)!
    console.log(`  6v. l’échéance ${c.echeance} ${c.organisme} : versé ${c.montant_verse}, appelé ${c.montant_appele}, CSG-CRDS ${c.montant_csg_crds} ; mouvement ${l.date} ${l.montant}`)
    const apres = { ...c, montant_verse: c.montant_verse === null ? null : Math.round((c.montant_verse + 40) * 100) / 100,
      montant_appele: c.montant_verse === null ? Math.round((c.montant_appele + 40) * 100) / 100 : c.montant_appele,
      montant_csg_crds: Math.round(((c.montant_csg_crds ?? 0) + 40) * 100) / 100 }
    const g: Geste[] = [{ tag: 'modifier l’échéance', corps: `update cotisations_declarees set montant_verse = ${apres.montant_verse ?? 'null'}, montant_appele = ${apres.montant_appele}, montant_csg_crds = ${apres.montant_csg_crds} where id = '${c.id}' returning id into r; if r is null then raise exception 'aucune échéance modifiée'; end if` }]
    if (VARIANTE === 'c2') g.push({ tag: 'réécrire son écriture', corps: `perform rapprocher_cotisation('${l.id}', '${c.id}', ${js(ecritureDeLaCotisation(l, apres, MODELE.mode, PLAN))})` })
    bilan(`6v. (${VARIANTE}) l’échéance rapprochée modifiée${VARIANTE === 'c2' ? ', son écriture réécrite' : ', son écriture laissée'}`, jouer(g))
  } else throw new Error(`Variante inconnue : ${VARIANTE}`)
}

// ── 6r. Le remède du relevé (REL-BQ1-Q10, `--remede`, relecture adverse du 19/12/2026) ─────────────────────────────────
// Après la variante, ce que la carte « Un relevé ne tient plus » de l'onglet Banque ferait, drapeau levé : les relevés qui ne
// tiennent plus (lib/relevesQuiNeTiennentPlus.ts), les mouvements que le remède désigne (lib/remedeDuReleve.ts, les contrôles
// passés), leurs citations lues par la lecture de l'écran, puis chaque retrait par la requête EXACTE de l'écran
// (`retirerLeMouvement`, sous le chef, par le PostgREST de poche), la citation relue juste avant comme l'écran la relit. Un
// mouvement à la fois, jusqu'à ce qu'aucune carte n'offre plus rien ; puis la couverture de la base.
const REMEDE = args.includes('--remede')
const CREES_AVANT_LA_RESTAURATION = new Map<string, string>()
if (REMEDE) {
  const etatDuReleve = () => {
    const l = lire()
    const ks = l.controles.filter((k) => k.compte_bancaire_id === COMPTE_BANCAIRE)
      .map((k) => ({ ...k, solde_initial: Number(k.solde_initial), solde_final: Number(k.solde_final), somme_mouvements: Number(k.somme_mouvements) }))
    const ls = l.lignes.filter((x) => x.compte_bancaire_id === COMPTE_BANCAIRE).map((x) => ({ ...x, montant: Number(x.montant) }))
    return { l, ks, ls, releves: relevesQuiNeTiennentPlus([{ nom: null, lignes: ls, controles: ks }]) }
  }
  const couverture = () => jouer([{ tag: 'couverture', corps: `r := (select couverture_du_releve('${DOSSIER}'))::text` }]).get('couverture')!
  brancherLaPoche(adresse!, CHEF)
  const depart = etatDuReleve()
  console.log(`6r. avant le remède : ${depart.releves === null ? 'muet (une part ne se relit pas)' : `${depart.releves.length} relevé(s) ne tien(nen)t plus : ${depart.releves.map((r) => `${r.controle.source_fichier} (${r.ecartCentimes / 100} €)`).join(', ')}`} ; `
    + `couverture de la base : ${couverture().retour.slice(0, 300)}`)
  const raisons = new Map<string, number>()
  if (depart.releves) {
    const premiers = depart.releves.map((r) => mouvementsEnTrop(r, depart.ls, null, null, depart.ks))
    const citations = await lireLesCitations(DOSSIER, identifiantsACiter(premiers))
    for (const r of depart.releves.map((x) => mouvementsEnTrop(x, depart.ls, citations, null, depart.ks))) {
      for (const m of r.mouvements) {
        const cle = m.refus === null ? `offert${m.jumeau ? ' (jumeau)' : ' (importé après)'}` : m.refus.slice(0, 70)
        raisons.set(`${r.releve.controle.source_fichier} : ${cle}`, (raisons.get(`${r.releve.controle.source_fichier} : ${cle}`) ?? 0) + 1)
      }
    }
    console.log(`  ce que la carte montre : ${[...raisons].map(([k, n]) => `${n} × ${k}`).join(' | ')}`)
  }
  let retraits = 0
  const refusDuRetrait: string[] = []
  for (let tour = 0; tour < 400; tour++) {
    const e = etatDuReleve()
    if (e.releves === null) { constat('6r. le relevé ne se relit pas en entier'); break }
    const sans = e.releves.map((r) => mouvementsEnTrop(r, e.ls, null, null, e.ks))
    const citations = await lireLesCitations(DOSSIER, identifiantsACiter(sans))
    if (citations === null) { constat('6r. les citations ne se lisent pas en entier'); break }
    const offert = e.releves.map((r) => mouvementsEnTrop(r, e.ls, citations, null, e.ks)).flatMap((r) => r.mouvements).find((m) => m.refus === null)
    if (!offert) break
    // Le geste de l'écran : les citations relues juste avant, puis la suppression filtrée, la ligne retirée lue.
    const refus = refusDesCitations(offert.ligne.id, await lireLesCitations(DOSSIER, [offert.ligne.id]))
    if (refus !== null) { refusDuRetrait.push(refus); break }
    const { data, error } = await retirerLeMouvement(DOSSIER, offert.ligne)
    if (error || !data) { refusDuRetrait.push(error ? `${error.code} ${error.message}` : 'aucune ligne retirée'); break }
    retraits++
  }
  const fin = etatDuReleve()
  console.log(`  ${retraits} retrait(s) acceptés par la base (requête de l'écran)${refusDuRetrait.length ? ` ; refusés : ${refusDuRetrait.join(' | ')}` : ''} ; `
    + `ensuite ${fin.releves === null ? 'muet' : `${fin.releves.length} relevé(s) ne tien(nen)t plus`} ; couverture de la base : ${couverture().retour.slice(0, 300)}`)
  if (fin.releves === null || fin.releves.length > 0) constat(`6r. le remède laisse ${fin.releves?.length ?? '?'} relevé(s) qui ne tiennent plus`)
  // Les refus de la base elle-même, dans des blocs annulés : un mouvement rapproché (la base l'accepte : l'écran seul le retient,
  // et la requête de l'écran, filtrée, n'en retire rien), et un mouvement qu'un encaissement de facture cite (la clé étrangère).
  const rapproche = fin.l.lignes.find((x) => x.statut === 'rapprochee' && x.piece_id !== null && x.compte_bancaire_id === COMPTE_BANCAIRE)
  const encaisse = fin.l.lignes.find((x) => x.encaissements_de_factures)
  const essais = jouer([
    ...(rapproche ? [{ tag: 'rapproché, suppression nue', corps: `delete from lignes_bancaires where id = '${rapproche.id}' returning id into r; if r is null then raise exception 'aucune ligne retirée'; end if; raise exception using errcode = 'P0003', message = 'annulé'` }] : []),
    ...(encaisse ? [{ tag: 'cité par un encaissement, suppression nue', corps: `delete from lignes_bancaires where id = '${encaisse.id}' returning id into r; raise exception using errcode = 'P0003', message = 'annulé'` }] : []),
  ])
  for (const [tag, i] of essais) console.log(`  ${tag} : ${i.ok ? 'ACCEPTÉ' : i.refus.startsWith('P0003') ? 'accepté par la base (bloc annulé)' : `refusé (${i.refus.slice(0, 160)})`}`)
  if (rapproche) {
    const { data, error } = await retirerLeMouvement(DOSSIER, { ...rapproche, statut: 'non_rapprochee', piece_id: null } as typeof rapproche)
    console.log(`  rapproché, par la requête de l'écran sur une lecture périmée (lu « à traiter ») : ${error ? `refus ${error.code}` : data ? 'RETIRÉ' : 'aucune ligne retirée (les filtres le protègent)'}`)
  }
  const cascade = requete(`select string_agg(conrelid::regclass::text || ' ' || confdeltype::text, ', ' order by conrelid::regclass::text) from pg_constraint where confrelid = 'public.lignes_bancaires'::regclass and contype = 'f'`)
  console.log(`  les clés étrangères vers lignes_bancaires (a : refus, c : cascade, n : set null) : ${cascade}`)
  for (const x of lire().lignes) CREES_AVANT_LA_RESTAURATION.set(`ligne ${x.id}`, String(x.created_at))
  for (const k of lire().controles) CREES_AVANT_LA_RESTAURATION.set(`controle ${k.id}`, String(k.created_at))
}

// LA RELECTURE AVANT D'ÉCRIRE (lib/relectureAvantDEcrire.ts, 24/12/2026) : « Générer » et l'import d'un relevé relisent, juste avant
// d'écrire, ce que leur décision a lu — l'outil passe par le même chemin que l'écran (EcrituresTab, BanqueTab), sous le chef, par le
// PostgREST de poche : les lignes du brouillon qui citent une pièce, ou les mouvements du dossier. Une session seule ne change rien
// entre les deux : un changement dit est un constat.
async function raisonDeLaGenerationRelue(pieces: readonly { id: string }[]): Promise<string | null> {
  brancherLaPoche(adresse!, CHEF)
  const relue = await lireTout<{ id: string; piece_id: string | null }>((debut, fin) =>
    poche.from('ecritures_brouillon').select('id, piece_id', { count: 'exact' }).eq('dossier_id', DOSSIER).not('piece_id', 'is', null).order('id').range(debut, fin) as unknown as PromiseLike<TrancheLue<{ id: string; piece_id: string | null }>>)
  if (!relue.complete) return phraseDeLaRelectureIncomplete('generer', relue.motif ?? '')
  const depuis = piecesEcritesDepuisLaLecture(pieces, relue.lignes)
  return depuis.length > 0 ? phraseDesPiecesEcritesDepuisLaLecture(depuis.length) : null
}
async function raisonDuReleveRelu(lues: readonly { id: string }[]): Promise<string | null> {
  brancherLaPoche(adresse!, CHEF)
  const relu = await lireTout<{ id: string }>((debut, fin) =>
    poche.from('lignes_bancaires').select('id', { count: 'exact' }).eq('dossier_id', DOSSIER).order('id').range(debut, fin) as unknown as PromiseLike<TrancheLue<{ id: string }>>)
  if (!relu.complete) return phraseDeLaRelectureIncomplete('importer', relu.motif ?? '')
  return memesLignes(lues, relu.lignes) ? null : RELEVE_CHANGE_DEPUIS_L_APERCU
}
async function generationRelueAvantDEcrire(etape: string, pieces: readonly { id: string }[]): Promise<boolean> {
  const raison = await raisonDeLaGenerationRelue(pieces)
  if (raison !== null) constat(`${etape} : ${raison}`)
  return raison === null
}
async function releveReluAvantLImport(etape: string, lues: readonly { id: string }[]): Promise<boolean> {
  const raison = await raisonDuReleveRelu(lues)
  if (raison !== null) constat(`${etape} : ${raison}`)
  return raison === null
}

// ── 7. La génération des écritures des pièces (« Générer », relu avant d'écrire comme l'écran) ─────────────────────────
{
  const m = moteurs(lire())
  const pieceRetiree = SANS.has('piece-sans-ecriture') ? m.generation.lignes.find((l) => l.piece_id && l.date.startsWith(`${ANNEE}-07`))?.piece_id ?? null : null
  if (await generationRelueAvantDEcrire('7. « Générer »', m.generation.pieces)) bilan('7. « Générer les écritures » des pièces', jouer(chunk(m.generation.lignes.filter((l) => l.piece_id !== pieceRetiree || pieceRetiree === null), 200).map((lot, i) => ({
    tag: `lot ${i}`, corps: `insert into ecritures_brouillon (${colonnes(lot)}) select ${colonnes(lot)} from json_populate_recordset(null::ecritures_brouillon, ${js(lot)}::json)`,
  }))))
}

// ── 8. Les écritures des ventes facturées (`ecrire_vente_facturee`, source par source) ────────────────────────────────
{
  const lu = lire()
  const m = moteurs(lu)
  const etats = etatsDesVentesFacturees({ sources: m.sourcesEcritures, brouillon: lu.brouillon, mode: MODELE.mode, plan: PLAN, banques: m.banques, anneesValidees: [], ventesParLesFactures: true })
  if (etats.etat !== 'lus') { constat(`les états des ventes facturées ne se calculent pas : ${JSON.stringify(etats).slice(0, 300)}`) } else {
    const aEcrire = etats.sources.filter((s) => s.geste === 'ecrire' || s.geste === 'reecrire').slice(SANS.has('vente-non-ecrite') ? 1 : 0)
    const autres = new Map<string, number>()
    for (const s of etats.sources) autres.set(String(s.etat), (autres.get(String(s.etat)) ?? 0) + 1)
    console.log(`  états des sources avant : ${[...autres].map(([k, n]) => `${k} ${n}`).join(', ')}`)
    bilan('8. « Écrire » les ventes facturées', jouer(aEcrire.map((s, i) => {
      const g = argumentsDuGeste(s, etats.contexte)
      if (g.fonction !== 'ecrire_vente_facturee') throw new Error('geste inattendu')
      const a = g.args
      return { tag: `source ${i} ${a.p_source}`, corps: `perform ecrire_vente_facturee('${a.p_dossier_id}', '${a.p_source}', '${a.p_source_id}', ${js(a.p_lignes)})` }
    })))
  }
}

// ── 9s. La sortie d'un bien en 2025, avant la validation (`--sortie-validee`) ──────────────────────────────────────────
// Le bien acquis par une pièce sort du registre le 30 septembre 2025 (une cession) : sa dotation de 2025 ne s'écrit pas (l'écriture
// de la sortie la porte jusqu'à la veille, 312), l'écriture de la sortie s'écrit par sa fonction, et l'écran de Clôture comme la 2035,
// la concordance et les préalables reçoivent la sortie lue (le filet de la validation, 313, la juge en base). L'exercice validé porte
// alors une sortie : la garde de la sortie (301) la refuserait pour tout auteur, super-administrateur compris ; la restauration (13)
// ne passe que parce que `exercices_valides` se réinsère après elle, et le bien sorti reste figé (314). Sans l'option, l'année d'hier.
const SORTIE_VALIDEE = args.includes('--sortie-validee')
/** Le plan de l'année tirée et les rôles de la sortie (657, 757, 462), que l'écran lit du catalogue. */
const PLAN_DES_SORTIES = { ...PLAN, ...Object.fromEntries(ROLES_DE_LA_SORTIE.map((r) => [r.role, r.compteDefaut])) } as typeof PLAN
/** Le modèle de l'année tirée sous ce plan : celui que l'écran lit en base porte les rôles de la sortie (312). */
const MODELE_DES_SORTIES = { ...MODELE, plan: PLAN_DES_SORTIES }
let CONDITIONS_DES_SORTIES: ConditionsDesSorties = CONDITIONS_DES_SORTIES_SANS_OBJET
const SORTIE_DE_2025 = `${RUN}-0000-4000-8063-000000002025`
let BIEN_SORTI: string | null = null
if (SORTIE_VALIDEE) {
  const lu = lire()
  const bien = lu.immobilisations.find((b) => b.piece_id !== null)!
  BIEN_SORTI = bien.id
  const sortie: SortieEnBase = {
    id: SORTIE_DE_2025, dossier_id: DOSSIER, immobilisation_id: bien.id, nature: 'cession', date_sortie: `${ANNEE}-09-30`,
    prix: 800, quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null,
    exoneration_numerateur: null, exoneration_denominateur: null, modifiee_le: '',
  }
  const etatSortie = etatDeLaSortieEcrite({
    sortie, bien, compteImmobilisation: compteDeLaNature(bien.nature_id, new Map(lu.natures.map((n) => [n.id, n]))), mode: MODELE.mode,
    ouverture: OUVERTURE, frontiere: frontiereDeValidation(lu.exercices.map((e) => e.annee)), aujourdhui: FIN, plan: PLAN_DES_SORTIES, lignesDesSorties: [], dotationsDuBien: [],
  })
  const lignesDeLaSortie = ecrituresAEnvoyer(etatSortie)
  if (lignesDeLaSortie === null) throw new Error(`9s. la sortie de ${ANNEE} ne se compose pas : ${JSON.stringify(etatSortie)}`)
  bilan(`9s. la sortie de « ${bien.libelle} » le ${sortie.date_sortie}`, jouer([
    { tag: 'sortie', corps: `insert into sorties_d_immobilisations (id, dossier_id, immobilisation_id, nature, date_sortie, prix, quote_part_numerateur, quote_part_denominateur, annees_sous_bareme) values ('${sortie.id}', '${DOSSIER}', '${bien.id}', 'cession', '${sortie.date_sortie}', ${sortie.prix}, 1, 1, '{}')` },
    { tag: 'écriture de la sortie', corps: `perform ecrire_sortie_d_immobilisation('${sortie.id}', ${js(lignesDeLaSortie)})` },
  ]))
  console.log(`  ${lignesDeLaSortie.length} ligne(s) : ${lignesDeLaSortie.map((l) => `${l.compte} ${l.sens} ${l.montant}`).join(', ')}`)
  CONDITIONS_DES_SORTIES = { etat: 'lues', conditions: { debutActivite: null, recettes: new Map(), motif: null } }
}

// ── 9. Les dotations et le forfait kilométrique ─────────────────────────────────────────────────────────────────────
{
  const lu = lire()
  bilan('9. les dotations et le forfait', jouer([
    ...lu.immobilisations.filter((b) => !(SANS.has('dotation-non-ecrite') && b.piece_id === null) && b.id !== BIEN_SORTI).map((b) => ({ tag: `dotation ${b.libelle} ${b.id.slice(-6)}`, corps: `perform ecrire_dotation_amortissement('${b.id}', ${ANNEE}, ${js(ecritureDeLaDotation(b, lu.natures.find((n) => n.id === b.nature_id)!.compte_immobilisation!, ANNEE, OUVERTURE, PLAN))})` })),
    ...lu.vehicules.filter(() => !SANS.has('forfait-non-ecrit')).map((v) => ({ tag: `forfait ${v.id.slice(-6)}`, corps: `perform ecrire_forfait_kilometrique('${v.id}', ${js(ecritureDuForfait(v, MODELE, null) ?? [])})` })),
  ]))
}

// ── 10. Ce que l'écran de Clôture dit, puis `valider_exercice` avec la demande qu'il compose ──────────────────────────
/** Les quatre champs d'un BNC que la validation porte, selon le drapeau, comme useClotureDuDossier.ts les bâtit (FEC22c2) :
 *  baissé, la demande d'hier ; levé (depuis le 04/12/2026), les entrées lues en entier — aucune fiche client dans l'année
 *  tirée, donc aucun code (EXP58-Q2). */
function champsDeLaValidation(lu: Lu): ChampsBncDeLaValidation {
  if (CHAMPS_BNC_EXPORTES === null) return { etat: 'non_exportes' }
  return {
    etat: 'exportes',
    entrees: {
      choix: CHAMPS_BNC_EXPORTES, registre: lu.encaissements,
      factures: lu.factures.map((f) => ({ id: f.id, numero: f.numero, statut: f.statut, tiers_siret: f.tiers_siret, source_de_la_vente: f.source_de_la_vente, codeDuClient: null })),
      cotisations: lu.cotisations, ventilations: lu.ventilations, acquisitions: acquisitionsDesBiens(lu.immobilisations, lu.natures, OUVERTURE), plan: PLAN,
    },
  }
}
/** Les mêmes, pour la numérotation de l'onglet Écritures, avec les paiements des pièces. */
function champsDuFec(lu: Lu, m: ReturnType<typeof moteurs>): ChampsBncDuFec {
  const c = champsDeLaValidation(lu)
  return c.etat === 'non_exportes' ? CHAMPS_BNC_NON_EXPORTES : { etat: 'exportes', entrees: { ...c.entrees, paiements: m.paiements } }
}
/** Ce qui cite les mouvements en trop, comme le crochet de Clôture le lit (VALID-RELEVE-Q2 (A), useClotureDuDossier.ts) : sous
 *  `RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU` seul, par la même fonction, sur le dossier lu ; baissé, nul (pas lu), sans requête. */
async function citationsDe(lu: Lu, anneesValidees: number[]): Promise<CitationsDesMouvements | null> {
  return !RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU ? null
    : lireLesCitationsDeLaValidation(DOSSIER, { etat: 'lus', comptes: lu.comptes }, lu.lignes, lu.controles, frontiereDeValidation(anneesValidees))
}

/** Ce que la carte de validation de Clôture calcule pour un exercice, sur le dossier lu en entier (useClotureDuDossier.ts). */
function ecranDeValidation(an: number, anneesValidees: number[], lu: Lu, citationsDuRemede: CitationsDesMouvements | null) {
  const m = moteurs(lu)
  // La forme de l'application (dix-huit arguments) : les parts personnelles lues et les sorties relues de la base, comme la Clôture
  // les passe (useClotureDuDossier.ts). La répétition appelait la forme d'hier (les parts absentes) et des sorties tenues à la main
  // (celle de 9s seule) : une pièce à part s'y comptait entière, une sortie de 2026 n'y était pas.
  const sortiesLues: SortiesDuRegistre = { etat: 'lues', sorties: lu.sorties }
  // Les véhicules aux frais réels lus comme la Clôture les passe (`vehiculesAuReelPourLesMoteurs`, 25/12/2026, 12k) : la répétition
  // passait `VEHICULES_AU_REEL_ABSENTS`, et la location aux frais réels de 12e (son loyer non déductible « à saisir ») ne comptait ni
  // en CC ni au préalable `vehicules-au-reel-a-reprendre`, que l'écran dit bloquant.
  const vehiculesAuReel = vehiculesAuReelPourLesMoteurs({ dossierId: DOSSIER, etat: 'lus', lignes: lu.vehiculesAuReel, sortiesDuRegistre: sortiesLues }, DOSSIER)
  if (vehiculesAuReel === null) throw new Error('Les véhicules aux frais réels ne se passent pas aux moteurs.')
  const declaration = calculerDeclaration2035(an, m.validees, lu.categories, lu.immobilisations, m.comptees, lu.vehicules, false, m.paiements, m.partsReleve, [], PLAN, m.ventes, pourLa2035Pret(m.pourLa2035), m.recettesDeCaisse, lu.ecrituresLibres, m.parts, sortiesLues, vehiculesAuReel)
  const valeurs = valeursDesCases(declaration, AUCUNE_SAISIE_2035).valeurs
  const concordance = concordance2035(declaration, lu.brouillon, {
    piecesValidees: new Set(m.validees.map((x) => x.id)), piecesImmobilisees: new Set(lu.immobilisations.map((i) => i.piece_id ?? '')),
    mouvementsDesVentesFacturees: mouvementsClassesParEncaissements(lu.lignes),
  }, null, sortiesDeLaConcordance(sortiesLues, lu.immobilisations, PLAN_DES_SORTIES, frontiereDeValidation(anneesValidees)))
  const lectureDesSources = { dossierId: DOSSIER, etat: 'lue' as const, sources: m.sourcesEcritures }
  const facturesEmises = lu.factures.map((f) => ({ ...f, emetteur_siret: null, superpdp_invoice_id: null }))
  const etat = prealablesDeValidation({
    notesDeFrais: { etat: 'sans_objet' as const }, facturesDejaPayees: { etat: 'sans_objet' as const }, annee: an, anneeCourante: an + 1, aujourdHui: `${an + 1}-01-20`, modele: MODELE_DES_SORTIES, assujettiTva: false, anneesValidees,
    lectureIncomplete: null, ecrituresLibres: lu.ecrituresLibres, piecesValidees: m.validees, piecesAValider: lu.pieces.filter((p) => p.statut === 'a_valider'),
    categories: lu.categories, immobilisations: lu.immobilisations, natures: lu.natures, ecritures: lu.brouillon, lignes: lu.lignes, ventilations: lu.ventilations, reglements: lu.reglements, encaissees: [],
    cotisations: lu.cotisations, vehicules: lu.vehicules, emprunts: lu.emprunts, aNouveaux: lu.aNouveaux, soldesReportes: lu.soldesReportes as unknown as SoldeReporte[], declarationsTva: [], periodiciteTva: 'mensuelle',
    comptesBancaires: { etat: 'lus', comptes: lu.comptes }, controlesReleves: lu.controles, doublonsTexte: [], facturesEmises, transmissions: [], facturesSources: m.ventes.sources,
    piecesCitees: m.ventes.piecesCitees,
    etatsDesVentes: etatsDesVentesFacturees({ sources: m.sourcesEcritures, brouillon: lu.brouillon, mode: MODELE.mode, plan: PLAN, banques: m.banques, anneesValidees, ventesParLesFactures: true }),
    ventesDeLaChecklist: ventesDeLaChecklist(lectureDesSources, null), operationsDeCaisse: m.operationsDeCaisse, champsBnc: champsDeLaValidation(lu),
    declaration, saisies2035: AUCUNE_SAISIE_2035, inventaire: INVENTAIRE_SANS_OBJET, conservation: AUCUNE_CONSERVATION, sorties: sortiesDeLaValidation(sortiesLues, ECRITURES_DES_SORTIES_PREVUES), conditionsDesSorties: CONDITIONS_DES_SORTIES, concordance,
    citationsDuRemede,
  })
  return { m, declaration, valeurs, etat, concordance }
}
const avant = lire()
const ecranSansLibres = ecranDeValidation(ANNEE, [], avant, await citationsDe(avant, []))
{
  const ma = ecranSansLibres.m
  const numerotationAvant = numeroterFec(avant.brouillon, ma.validees, avant.categories, avant.aNouveaux, MODELE, avant.lignes, ma.composition.ecritures, ma.operationsDeCaisse, CHAMPS_BNC_NON_EXPORTES, ECRITURES_LIBRES_ABSENTES)
  const fecSansLibres = formaterFec(numerotationAvant, new Map(), MODELE.mode)
  console.log(`10. le FEC composé de la base : ${fecSansLibres.split('\n').length - 1} lignes ; celui de la composition en modules : ${compose.fec.split('\n').length - 1} ; ${comparerFec(sousLesNumerosComposes(fecSansLibres), compose.fec)}`)
  console.log(`  brouillon : ${avant.brouillon.length} lignes en base, ${compose.brouillon.length} composées ; balance égale : ${egaliteDesBalances(calculerBalance(avant.brouillon, avant.categories, avant.aNouveaux), compose.balance)}`)
}

// ── 10L. Les écritures libres de l'expert-comptable (EL1, EL5, EL7) : composées par le module, passées par la fonction ───
// que l'onglet Écritures appelle ; leurs refus dits avant le clic confrontés à ceux de la base ; puis la 2035 et le FEC.
const AVEC_LIBRES = !args.includes('--sans-libres')
/** Le contexte que l'onglet lit avant de juger : la frontière, l'ouverture (les à-nouveaux), le jour de Paris. */
const contexteLibre = (frontiere: string | null): ContexteDEcritureLibre => ({ mode: 'tresorerie', frontiere, ouverture: OUVERTURE, aujourdhui: aujourdHuiAParis() })
const ligneLibre = (compte: string, sens: 'debit' | 'credit', centimes: number, poste2035: string | null) => ({ compte, sens, centimes, poste2035, compteLib: null })
const SAISIES_LIBRES: Record<string, SaisieDEcritureLibre> = {
  'sous un poste': {
    date: `${ANNEE}-11-30`, libelle: 'Frais de congrès réglés personnellement', motif: 'Facture du congrès payée par la carte personnelle.', avecExtourne: false,
    lignes: [ligneLibre('625600', 'debit', 18000, 'Frais de réception, de représentation et de congrès'), ligneLibre(PLAN.exploitant, 'credit', 18000, null)],
  },
  // Une charge rattachée (le 408 en face), du 31 décembre : la règle propose « hors de la 2035 » et l'extourne au 1er janvier.
  'rattachée, avec son extourne': propositionDeLaRegle({
    date: FIN, libelle: 'Facture d’énergie de décembre à recevoir', motif: 'Facture reçue en janvier.', avecExtourne: false,
    lignes: [ligneLibre('606100', 'debit', 30000, 'Achats'), ligneLibre('408000', 'credit', 30000, null)],
  }, 'tresorerie'),
  'hors de la 2035': {
    date: `${ANNEE}-12-15`, libelle: 'Charge exceptionnelle hors de la 2035', motif: 'Pénalité non déductible.', avecExtourne: false,
    lignes: [ligneLibre('658900', 'debit', 5000, null), ligneLibre(PLAN.exploitant, 'credit', 5000, null)],
  },
}
/** Des saisies que le module REFUSE : l'écran ne les enverrait pas ; la base doit les refuser aussi, au même code. */
const SAISIES_REFUSEES: Record<string, SaisieDEcritureLibre> = {
  'sur la banque': { ...SAISIES_LIBRES['sous un poste'], lignes: [ligneLibre('625600', 'debit', 100, null), ligneLibre(PLAN.banque, 'credit', 100, null)] },
  'déséquilibrée': { ...SAISIES_LIBRES['sous un poste'], lignes: [ligneLibre('625600', 'debit', 100, null), ligneLibre(PLAN.exploitant, 'credit', 90, null)] },
  'un poste sur le bilan': { ...SAISIES_LIBRES['sous un poste'], lignes: [ligneLibre('625600', 'debit', 100, null), ligneLibre(PLAN.exploitant, 'credit', 100, 'Recettes')] },
  'avant l’ouverture': { ...SAISIES_LIBRES['sous un poste'], date: `${ANNEE - 1}-12-30` },
}
/** Le geste, tel que la fonction le reçoit ; une saisie que le module refuse part avec ses lignes brutes, pour la base seule. */
const gesteLibre = (tag: string, saisie: SaisieDEcritureLibre, frontiere: string | null): Geste => {
  const proposees = composerEcrituresLibres(saisie, contexteLibre(frontiere))
    ?? [{ date: saisie.date, journal: 'OD', libelle: saisie.libelle.trim(), lignes: saisie.lignes.map((l) => ({ compte: l.compte, sens: l.sens, centimes: l.centimes })) }]
  return { tag, corps: `perform enregistrer_ecriture_libre('${DOSSIER}', ${js(ecritureLibrePourLaBase(saisie, null, null))}, ${js(proposees)}, null)` }
}
/** Ce que l'écran dit avant le clic, contre ce que la base répond : un refus du module doit être un refus de la base, et un geste
 *  que le module accepte doit passer. */
function confronterLesRefus(etape: string, saisies: Record<string, SaisieDEcritureLibre>, frontiere: string | null) {
  const issues = jouer(Object.entries(saisies).map(([tag, s]) => gesteLibre(tag, s, frontiere)))
  for (const [tag, s] of Object.entries(saisies)) {
    const dits = refusDeLEcritureLibre(s, contexteLibre(frontiere))
    const i = issues.get(tag)!
    const code = /^(\w{5})§/.exec(i.refus)?.[1] ?? null
    if (dits.length > 0 && i.ok) constat(`${etape} « ${tag} » : l’écran refuse (${dits[0].cle}), la base ACCEPTE`)
    else if (dits.length === 0 && !i.ok) constat(`${etape} « ${tag} » : l’écran n’en dit rien, la base refuse (« ${i.refus} »)`)
    else if (dits.length > 0 && code !== dits[0].code) constat(`${etape} « ${tag} » : l’écran dit ${dits[0].cle} (${dits[0].code}), la base ${code} (« ${i.refus} »)`)
    else console.log(`  ${etape} « ${tag} » : ${dits.length ? `refusée des deux côtés (${dits[0].cle}, ${code})` : 'acceptée'}`)
  }
  return issues
}
if (AVEC_LIBRES) {
  bilan('10L. les écritures libres (enregistrer_ecriture_libre)', confronterLesRefus('10L.', SAISIES_LIBRES, null))
  confronterLesRefus('10L. refusée', SAISIES_REFUSEES, null)
}

const lu10 = lire()
const { m: ma, declaration, valeurs, etat } = ecranDeValidation(ANNEE, [], lu10, await citationsDe(lu10, []))
console.log(`10. les préalables de l'écran : ${etat.validable ? 'validable' : 'NON validable'} ; ${etat.prealables.length} préalable(s)`
  + `${etat.prealables.length ? ` — ${etat.prealables.map((p) => `${p.bloquant ? "[bloquant] " : ""}${p.id} : ${p.message}`).join(' | ')}` : ''}`)
// Les écritures DE L'EXERCICE, comme les préalables et l'onglet Écritures les numérotent : l'extourne d'une écriture libre du
// 31 décembre, datée du 1er janvier suivant, n'est pas du FEC de l'exercice.
const numerotationAvant = numeroterFec(lu10.brouillon.filter((e) => e.date >= OUVERTURE && e.date <= FIN), ma.validees, lu10.categories, lu10.aNouveaux, MODELE, lu10.lignes, ma.composition.ecritures, ma.operationsDeCaisse, champsDuFec(lu10, ma), lu10.ecrituresLibres)
const fecAvant = formaterFec(numerotationAvant, new Map(), MODELE.mode)
if (AVEC_LIBRES) {
  const lignesLibres = fecAvant.split('\n').filter((l) => /\tEL\d{4}-\d{4}\t/.test(l) || /^OD\t/.test(l))
  console.log(`  le FEC avec les écritures libres : ${fecAvant.split('\n').length - 1} lignes, dont ${lignesLibres.length} des écritures libres :\n    ${lignesLibres.join('\n    ')}`)
  const diff = [...new Set([...valeurs.keys(), ...ecranSansLibres.valeurs.keys()])].filter((k) => (valeurs.get(k) ?? 0) !== (ecranSansLibres.valeurs.get(k) ?? 0))
  console.log(`  la 2035 avec les écritures libres : ${diff.map((k) => `${k} ${ecranSansLibres.valeurs.get(k) ?? 0} → ${valeurs.get(k) ?? 0}`).join(', ') || 'aucune case ne change'}`)
  if (etat.numerotation && formaterFec(etat.numerotation, new Map(), MODELE.mode) !== fecAvant) constat('la numérotation des préalables n’est pas celle du FEC composé avec les écritures libres')
}
/** Les faits hors du FEC pour outils/fec/contreCalcul2035.mjs, lus de la base (la CSG-CRDS des échéances payées dans l'année,
 *  le barème, le registre), comme src/lib/contreCalcul2035.test.ts les tire de l'année. */
function faitsDuContreCalcul(lu: Lu, an = ANNEE) {
  const payeeLe = new Map<string, string>()
  for (const l of lu.lignes) if (l.statut === 'rapprochee' && l.cotisation_id) payeeLe.set(l.cotisation_id, l.date)
  const csg = lu.cotisations.filter((k) => (k.paiement_personnel_le ?? payeeLe.get(k.id))?.startsWith(String(an)))
    // Une échéance remboursée rend sa CSG-CRDS (le sens de l'échéance, `csgDansLeSensDe`) : elle se retranche (24/12/2026).
    .reduce((s, k) => s + ((k.montant_verse ?? k.montant_appele) < 0 ? -1 : 1) * Math.round((k.montant_csg_crds ?? 0) * 100), 0)
  // Les écritures libres de l'exercice laissées hors de la 2035 (leurs lignes de charge ou de produit sans poste) : le 658900 de 10L
  // en 2025, et en 2026 la contre-passation de 12L, que l'écran propose hors de la 2035 (`saisieProposeeDeLaContrePassation`).
  // Un compte que les autres sources de l'année emploient (le 606100 de la charge rattachée) garde sa ligne : il passe après.
  const horsDesLibres = Object.fromEntries(lu.libres.filter((e) => e.date.startsWith(String(an))).flatMap((e) => e.lignes)
    .filter((l) => /^[67]/.test(l.compte) && l.poste_2035 === null).map((l) => [l.compte, 'hors']))
  return {
    exercice: an, csgCrdsPayee: csg / 100,
    // Le 658900 : la pénalité de l'écriture libre « hors de la 2035 » (10L), que l'expert sort de la déclaration — un fait de
    // classement donné au contre-calcul (BOI-BNC-BASE-40-10, § 100 : les amendes pénales ne se déduisent pas).
    lignesDesComptes: { ...horsDesLibres, '606100': 'BA', '613200': 'BF', '616100': 'BH', '616800': 'BH', '625100': 'BJ', '625110': 'BJ', '627000': 'BN', '628000': 'BM', '628100': 'BY', '646000': 'BK', '661100': 'BN', '658900': 'hors', '681100': 'CH', '706000': 'AA' },
    bareme: { option: true, compte: '625110', vehicules: lu.vehicules.filter((v) => v.annee === an && v.bareme === 'bnc').map((v) => ({ designation: v.modele ?? undefined, type: v.type, puissance: v.puissance_fiscale, km: v.km_professionnel, electrique: v.motorisation === 'electrique' })) },
    // Le registre, et la sortie de chaque bien sorti telle que la base la garde (sorties_d_immobilisations) : la date, le prix, la
    // quote-part, l'exonération retenue (SORTIE2-Q1 (B)), la part déduite d'un cumul repris ; le véhicule plafonné et les années
    // sous le barème passent tels quels, l'outil les dit hors de son champ.
    immobilisations: lu.immobilisations.map((b) => {
      const s = lu.sorties.find((x) => x.immobilisation_id === b.id)
      return {
        designation: b.libelle, valeur: b.valeur, miseEnService: b.date_mise_en_service ?? b.date_acquisition, duree: b.duree_annees, acquisition: b.date_acquisition,
        ...(b.cumul_repris != null && b.cumul_repris_au != null ? { cumulRepris: { montant: b.cumul_repris, au: b.cumul_repris_au } } : {}),
        ...(s ? { sortie: {
          date: s.date_sortie, prix: s.prix, nature: s.nature === 'mise_au_rebut' ? 'rebut' as const : s.nature,
          quotePart: { numerateur: s.quote_part_numerateur, denominateur: s.quote_part_denominateur },
          ...(s.exoneration_numerateur !== null && s.exoneration_denominateur !== null ? { exoneration: { numerateur: s.exoneration_numerateur, denominateur: s.exoneration_denominateur } } : {}),
          ...(s.deduits_du_cumul_repris !== null ? { deduitsDuCumulRepris: s.deduits_du_cumul_repris } : {}),
          ...(s.base_deductible !== null ? { baseDeductible: s.base_deductible } : {}),
          ...(s.annees_sous_bareme.length > 0 ? { anneesSousBareme: s.annees_sous_bareme } : {}),
        } } : {}),
      }
    }),
  }
}
if (SORTIES) {
  writeFileSync(`${SORTIES}/fec-avant.txt`, fecAvant)
  writeFileSync(`${SORTIES}/cases-avant.json`, JSON.stringify({ cases: Object.fromEntries(valeurs), arrondies: Object.fromEntries(arrondirPourFormulaire(valeurs, ANNEE)) }))
  writeFileSync(`${SORTIES}/faits.json`, JSON.stringify(faitsDuContreCalcul(lu10)))
  writeFileSync(`${SORTIES}/prealables.json`, JSON.stringify({ validable: etat.validable, prealables: etat.prealables.map((p) => ({ id: p.id, bloquant: p.bloquant, message: p.message })) }, null, 1))
}
const entete = { nom: `RÉPÉTITION ${RUN}`, activite: 'Activités des professionnels de la rééducation', siret: null }
const demande = demandeDeValidation(etat.numerotation ?? numerotationAvant, instantane2035(declaration, valeurs, arrondirPourFormulaire(valeurs, ANNEE), entete))
const issueValidation = jouer([{
  tag: 'valider_exercice',
  corps: `r := clock_timestamp()::text; perform valider_exercice('${DOSSIER}', ${ANNEE}, ${js(demande.p_lignes)}, ${js(demande.p_a_nouveaux)}, ${js(demande.p_declaration)}); r := (extract(epoch from clock_timestamp() - r::timestamptz) * 1000)::int::text`,
}])
bilan('10. valider_exercice', issueValidation)
const valide = issueValidation.get('valider_exercice')!
// La variante c1 (une échéance rapprochée modifiée, son écriture laissée) : depuis la 59 (`cotisations_a_la_validation`, 329,
// VALID-COTIS-Q1), la base la retient comme l'écran ; ce refus est l'issue attendue, pas un défaut de la répétition.
if (VARIANTE === 'c1') {
  const attendu = !valide.ok && !etat.validable && /^23514§L'écriture de l'échéance de cotisation .* n'est plus à jour/.test(valide.refus)
  if (attendu) {
    refus.splice(refus.findIndex((r) => r.etape === '10. valider_exercice'), 1)
    console.log('  refus attendu (la 59, 329) : la base retient l’échéance dont l’écriture n’est plus à jour, comme l’écran')
  } else constat(`10. (c1) l’échéance dont l’écriture n’est plus à jour : l’écran dit ${etat.validable ? 'validable' : 'non validable'}, la base ${valide.ok ? 'VALIDE (la 59 manque ?)' : `refuse autrement (« ${valide.refus} »)`}`)
}
if (valide.ok) console.log(`  durée de valider_exercice : ${valide.retour} ms (${demande.p_lignes.length} lignes demandées)`)
// Les préalables que l'écran seul tient, sans garde en base : la base valide quand l'écran ne retient que pour eux, et ce n'est
// pas une discordance. `banque-au-releve-retenue` (lib/banqueAuReleveRetenue.ts, VALID-BANQUE-Q1, le drapeau levé le
// 19/12/2026) : l'écart du 512 au relevé contrôlé du 31 décembre, la variante a2 (avril réimporté puis classé).
// `releves-qui-ne-tiennent-plus-retenus` (lib/relevesQuiNeTiennentPlus.ts, VALID-RELEVE-Q1, derrière son drapeau baissé) : un relevé
// contrôlé de l'exercice qui ne tient plus depuis son import — les variantes a1 et a2, drapeau levé.
const RETENUES_DE_L_ECRAN_SEUL = new Set(['banque-au-releve-retenue', 'releves-qui-ne-tiennent-plus-retenus'])
const bloquantsDeLEcran = etat.prealables.filter((p) => p.bloquant).map((p) => p.id)
if (!etat.validable && valide.ok && bloquantsDeLEcran.length > 0 && bloquantsDeLEcran.every((id) => RETENUES_DE_L_ECRAN_SEUL.has(id))) {
  console.log(`  écart attendu : l’écran retient (${bloquantsDeLEcran.join(', ')}, une règle d’écran sans garde en base), la base valide`)
} else if (etat.validable !== valide.ok) constat(`DISCORDANCE : l’écran dit ${etat.validable ? 'validable' : 'non validable'}, la base ${valide.ok ? 'valide' : `refuse (« ${valide.refus} »)`}`)

/** Le FEC de l'exercice validé, relu de ses colonnes figées comme l'onglet Écritures le relit (`numerotationValidee`) : 2025, sur
 *  la balance reprise ; un exercice suivant (12v), sur son ouverture (`ouvertureDeLExercice`, les soldes reportés). */
function fecValideRelu(annee = ANNEE): string {
  const lu = lire()
  const ex = lu.exercices.find((e) => e.annee === annee)
  if (!ex) return '(aucun exercice validé)'
  if (annee === ANNEE) return formaterFec(numerotationValidee(lu.brouillon.filter((e) => e.date <= FIN), lu.aNouveaux, ex.valide_le, CHAMPS_BNC_EXPORTES), new Map(), MODELE.mode)
  return formaterFec(numerotationValidee(lu.brouillon.filter((e) => e.date >= `${annee}-01-01` && e.date <= `${annee}-12-31`),
    ouvertureDeLExercice(lu.aNouveaux, lu.soldesReportes as unknown as SoldeReporte[], annee), ex.valide_le, CHAMPS_BNC_EXPORTES), new Map(), MODELE.mode)
}

// ── 11. Après la validation : l'empreinte, le FEC relu, les tables figées ────────────────────────────────────────────
if (valide.ok) {
  bilan('11a. verifier_exercice_valide', jouer([{ tag: 'empreinte', corps: `r := (select verifier_exercice_valide('${DOSSIER}', ${ANNEE}))::text; if r <> 'true' then raise exception 'empreinte : %', r; end if` }]))
  const apres = lire()
  const fecRelu = fecValideRelu()
  console.log(`  FEC relu des colonnes figées contre le FEC composé avant : ${comparerFec(fecRelu, fecAvant, true)}`)
  // Les quatre champs figés (FEC22b) : le drapeau levé, chaque ligne validée de l'exercice porte sa nature d'opération, et le
  // FEC relu a vingt-deux colonnes ; baissé, aucune, et dix-huit.
  const figees = apres.brouillon.filter((e) => e.statut === 'validee' && e.date >= OUVERTURE && e.date <= FIN)
  const avecChamps = figees.filter((e) => e.nature_operation !== null).length
  const colonnesRelues = fecRelu.split('\r\n')[0].split('\t').length
  console.log(`  les quatre champs figés : ${avecChamps} ligne(s) validée(s) sur ${figees.length} portent leur nature d'opération ; FEC relu à ${colonnesRelues} colonnes ; modes : ${[...new Set(figees.map((e) => e.mode_reglement ?? '(vide)'))].join(', ')}`)
  if (CHAMPS_BNC_EXPORTES !== null && (avecChamps !== figees.length || colonnesRelues !== 22)) constat('le drapeau levé, l’exercice ne s’est pas figé avec ses quatre champs')
  if (CHAMPS_BNC_EXPORTES === null && (avecChamps !== 0 || colonnesRelues !== 18)) constat('le drapeau baissé, l’exercice porte des champs d’un BNC')
  // 11f. Le FEC relu de l'exercice validé, jugé par le contrôleur indépendant (outils/fec/controleur.mjs : rien de src/, l'article
  // A47 A-1 et le plan général), puis confronté à la 2035 VALIDÉE (l'instantané relu comme la Clôture le relit) et au solde du
  // relevé du 31/12. Les écritures libres hors de la 2035 (10L) y font l'écart de résultat que la Clôture déclare, et lui seul ;
  // `--sans-libres` le joue sans elles.
  {
    const controle = controlerLeFec(new TextEncoder().encode(fecRelu), { exercice: ANNEE })
    if (SORTIES) {
      writeFileSync(`${SORTIES}/fec-relu.txt`, fecRelu)
      const inst = lireInstantane2035(apres.exercices.find((e) => e.annee === ANNEE)?.declaration)
      if (inst) writeFileSync(`${SORTIES}/cases-validees.json`, JSON.stringify({ cases: inst.cases, arrondies: inst.formulaire }))
    }
    const instantane = lireInstantane2035(apres.exercices.find((e) => e.annee === ANNEE)?.declaration)
    const releve3112 = apres.controles.filter((k) => k.periode_fin === FIN).map((k) => Number(k.solde_final))
    console.log(`11f. le contrôleur indépendant du FEC relu : ${controle.lignes.length} lignes, ${controle.ecritures} écritures, ${controle.vingtDeux ? '22' : '18'} champs, `
      + `${controle.fautes.length} faute(s)${controle.fautes.length ? ` (${controle.fautes.slice(0, 5).join(' | ')})` : ''}, ${controle.remarques.length} remarque(s)${controle.remarques.length ? ` (${controle.remarques.slice(0, 3).join(' | ')})` : ''}`)
    if (controle.fautes.length > 0) constat(`11f. le contrôleur indépendant trouve ${controle.fautes.length} faute(s) au FEC de l’exercice validé`)
    if (instantane === null) constat('11f. l’instantané validé de la 2035 ne se relit pas')
    else {
      const face = confronterA2035(controle, instantane.cases, releve3112.length === 1 ? { compte: PLAN.banque, releve: releve3112[0] } : null)
      console.log(`  confronté à la 2035 validée : recettes ${face.recettes}, charges ${face.charges} + BV ${face.bv}, résultat ${face.resultat}, banque ${face.soldeBanque}`)
      // Le contrôleur range chaque compte sous une ligne de la 2035 par son PRÉFIXE (la notice), l'application par la CATÉGORIE de la
      // pièce ou le poste saisi (la NatOp du FEC le porte) : un écart de ligne est une différence de classement, que l'on dit sans le
      // juger. Ce qui se juge : le résultat, qui ne s'écarte que des lignes des écritures libres hors de la 2035, que la Clôture déclare
      // (`ecritures-libres-hors-2035`), et la banque au relevé du 31/12.
      const lignesEcart = face.ecarts.filter((e) => /^[A-Z]{2} : /.test(e) || /^le compte /.test(e))
      if (lignesEcart.length > 0) console.log(`  lignes de la 2035 classées autrement par le contrôleur (préfixe du compte) : ${lignesEcart.join(' | ')}`)
      const enCentimes = (t: string) => Math.round(Number(t.replace(',', '.')) * 100)
      const caseEnCentimes = (k: string) => Math.round((instantane.cases[k] ?? 0) * 100)
      // L'effet sur le résultat des lignes de classe 6 ou 7 des écritures libres de l'exercice laissées hors de la 2035 (un crédit
      // l'augmente, un débit le diminue).
      const horsDeLa2035 = apres.libres.filter((e) => e.exercice === ANNEE).flatMap((e) => e.lignes)
        .filter((l) => /^[67]/.test(l.compte) && l.poste_2035 === null)
        .reduce((s, l) => s + (l.sens === 'credit' ? 1 : -1) * l.centimes, 0)
      // Le contrôleur ne confronte le résultat que sans plus-value ni divers à réintégrer ou déduire (CB à CM), que le FEC ne connaît pas.
      const autresCases = ['CB', 'CC', 'CD', 'CF', 'CG', 'CK', 'CL', 'CM'].some((k) => caseEnCentimes(k) !== 0)
      const ecartDuResultat = enCentimes(face.resultat) - (caseEnCentimes('CP') - caseEnCentimes('CR'))
      console.log(`  le résultat du FEC (moins BV) face à CP − CR de la 2035 validée : écart ${ecartDuResultat / 100} € ; les lignes des écritures libres hors de la 2035 : ${horsDeLa2035 / 100} €${autresCases ? ' (non jugé : la 2035 porte une plus-value ou des divers, CB à CM)' : ''}`)
      if (!autresCases && ecartDuResultat !== horsDeLa2035) constat(`11f. le résultat du FEC validé s’écarte de la 2035 validée de ${(ecartDuResultat - horsDeLa2035) / 100} € au-delà des écritures libres hors de la 2035`)
      const banque = face.ecarts.filter((e) => e.startsWith('banque '))
      if (banque.length > 0) constat(`11f. ${banque.join(' | ')}`)
    }
  }
  // Les tables figées : 2025 refusée, 2026 acceptée (chaque essai annulé : une exception volontaire défait ce qui a passé).
  const essai = (tag: string, sql: string, attendu: 'refus' | 'accepte'): Geste => ({
    tag: `${attendu} ${tag}`,
    corps: `begin ${sql}; raise exception using errcode = 'P0003', message = 'ACCEPTÉ'; exception when sqlstate 'P0003' then r := 'accepte'; when others then r := 'refus : ' || sqlerrm; end; if r not like '${attendu}%' then raise exception '% (attendu : ${attendu})', r; end if`,
  })
  const piece = apres.pieces.find((p) => p.statut === 'validee' && p.date_piece?.startsWith(`${ANNEE}-`) && p.type_piece === 'achat')!
  const ligne = apres.lignes.find((l) => l.date.startsWith(`${ANNEE}-`) && l.categorie_id)!
  const bien = apres.immobilisations.find((b) => b.piece_id !== null)!
  const cot = apres.cotisations.find((k) => k.echeance.startsWith(`${ANNEE}-`))!
  bilan('11b. les sources figées', jouer([
    essai('pièce de 2025 modifiée', `update pieces set tiers = 'Autre' where id = '${piece.id}'`, 'refus'),
    // Une pièce de 2025 arrivée tard s'insère (la garde des pièces ne juge que la modification et la suppression) : ses
    // écritures, elles, ne s'écriront pas dans l'exercice validé.
    essai('pièce de 2025 insérée', `insert into pieces (dossier_id, storage_path, nom_fichier, date_piece, statut, type_piece, montant_ttc) values ('${DOSSIER}', '${DOSSIER}/neuve.pdf', 'neuve.pdf', '${ANNEE}-06-01', 'validee', 'achat', 10)`, 'accepte'),
    essai('pièce de 2026 insérée', `insert into pieces (dossier_id, storage_path, nom_fichier, date_piece, statut, type_piece, montant_ttc) values ('${DOSSIER}', '${DOSSIER}/neuve.pdf', 'neuve.pdf', '${ANNEE + 1}-01-15', 'validee', 'achat', 10)`, 'accepte'),
    essai('mouvement de 2025 inséré', `insert into lignes_bancaires (dossier_id, compte_bancaire_id, date, libelle, montant, statut) values ('${DOSSIER}', '${COMPTE_BANCAIRE}', '${ANNEE}-12-30', 'TARDIF', -5, 'non_rapprochee')`, 'refus'),
    essai('mouvement de 2025 déclassé', `update lignes_bancaires set statut = 'non_rapprochee', categorie_id = null where id = '${ligne.id}'`, 'refus'),
    essai('mouvement de 2026 inséré', `insert into lignes_bancaires (dossier_id, compte_bancaire_id, date, libelle, montant, statut) values ('${DOSSIER}', '${COMPTE_BANCAIRE}', '${ANNEE + 1}-01-02', 'NEUF', -5, 'non_rapprochee')`, 'accepte'),
    essai('écriture de 2025 modifiée', `update ecritures_brouillon set libelle = 'x' where id = '${apres.brouillon.find((e) => e.date.startsWith(`${ANNEE}-06`))!.id}'`, 'refus'),
    essai('écriture de 2025 insérée', `insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, statut) values ('${DOSSIER}', '${ANNEE}-06-30', '606100', 'x', 1, 'debit', 'proposee')`, 'refus'),
    essai('bien de 2025 modifié', `update immobilisations set valeur = valeur + 1 where id = '${bien.id}'`, 'refus'),
    essai('échéance de 2025 modifiée', `update cotisations_declarees set montant_verse = montant_verse + 1 where id = '${cot.id}'`, 'refus'),
    essai('échéance de 2026 insérée', `insert into cotisations_declarees (dossier_id, echeance, montant_appele, montant_verse, montant_csg_crds) values ('${DOSSIER}', '${ANNEE + 1}-01-05', 100, 100, 30)`, 'accepte'),
    essai('opération de caisse de 2025', `perform enregistrer_operation_caisse('${DOSSIER}', 'prelevement', '${ANNEE}-12-30', 1, null, null, null, ${js(ecritureDeLOperation({ genre: 'prelevement', date: `${ANNEE}-12-30`, montant: 1, taux_tva: null, categorie: null }, MODELE))})`, 'refus'),
    essai('opération de caisse de 2026', `perform enregistrer_operation_caisse('${DOSSIER}', 'prelevement', '${ANNEE + 1}-01-03', 1, null, null, null, ${js(ecritureDeLOperation({ genre: 'prelevement', date: `${ANNEE + 1}-01-03`, montant: 1, taux_tva: null, categorie: null }, MODELE))})`, 'accepte'),
  ]))

  // ── 12. L'ouverture de 2026 : les soldes reportés contre la clôture de 2025 ─────────────────────────────────────────
  const balance = calculerBalance(apres.brouillon.filter((e) => e.date <= FIN), apres.categories, apres.aNouveaux.filter((a) => a.date === OUVERTURE))
  const cloture = new Map(balance.filter((b) => Math.round(b.solde * 100) !== 0).map((b) => [b.compte, Math.round(b.solde * 100)]))
  const ouverture = new Map<string, number>()
  for (const s of apres.soldesReportes) ouverture.set(s.compte, (ouverture.get(s.compte) ?? 0) + (s.sens === 'debit' ? 1 : -1) * Math.round(s.montant * 100))
  // Le compte de l'exploitant (108) et le résultat (classes 6 et 7) se versent au capital individuel (101) : ils se jugent
  // ensemble, sous « capitaux » ; tout autre compte de bilan, un à un.
  const groupe = (c: string) => (/^(10|6|7)/.test(c) ? 'capitaux' : c)
  const parGroupe = (m: Map<string, number>) => { const g = new Map<string, number>(); for (const [c, v] of m) g.set(groupe(c), (g.get(groupe(c)) ?? 0) + v); return g }
  const gc = parGroupe(cloture)
  const go = parGroupe(ouverture)
  const ecarts = [...new Set([...gc.keys(), ...go.keys()])].filter((c) => (gc.get(c) ?? 0) !== (go.get(c) ?? 0))
  const resultat = [...cloture].filter(([c]) => /^[67]/.test(c)).reduce((s, [, v]) => s + v, 0)
  console.log(`12. l'ouverture de ${ANNEE + 1} : ${apres.soldesReportes.length} soldes reportés ; 512 clôture ${(cloture.get(PLAN.banque) ?? 0) / 100} / ouverture ${(ouverture.get(PLAN.banque) ?? 0) / 100} `
    + `/ dernier relevé ${dernierSoldeDuReleve(compose) / 100} ; résultat ${-resultat / 100} ; capitaux ${(gc.get('capitaux') ?? 0) / 100} → ${(go.get('capitaux') ?? 0) / 100} ; `
    + `écarts : ${ecarts.length ? ecarts.map((c) => `${c} ${(gc.get(c) ?? 0) / 100} → ${(go.get(c) ?? 0) / 100}`).join(', ') : 'aucun'}`)
  if (ecarts.length > 0) constat(`l’ouverture de ${ANNEE + 1} n’est pas la clôture de ${ANNEE} : ${ecarts.join(', ')}`)
  // Un premier mouvement de 2026 : importé, puis affecté au loyer par sa fonction.
  const loyer = apres.categories.find((k) => k.code === 'loyer')!
  const neuf: LigneBancaire = { ...compose.lignes[0], id: `${RUN}-0000-4000-9000-000000002026`, date: `${ANNEE + 1}-01-03`, libelle: 'PRLV LOYER CABINET', montant: -700, statut: 'non_rapprochee', categorie_id: null, piece_id: null }
  bilan(`12b. un premier mouvement de ${ANNEE + 1}`, jouer([
    { tag: 'import', corps: `insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier) values ('${neuf.id}', '${DOSSIER}', '${COMPTE_BANCAIRE}', '${neuf.date}', '${neuf.libelle}', ${neuf.montant}, 'non_rapprochee', 'releve-${ANNEE + 1}-01.csv')` },
    { tag: 'affectation', corps: `perform affecter_mouvement_bancaire('${neuf.id}', '${loyer.id}', ${js(ecritureDuMouvement(neuf, loyer.compte_comptable!, null, PLAN))}, null)` },
    // Et les dotations de 2026, que l'écran de 2026 réclamerait : l'ouverture d'un exercice suivant, au bout de son année.
    ...apres.immobilisations.filter((b) => b.id !== BIEN_SORTI).map((b) => ({ tag: `dotation ${ANNEE + 1} ${b.id.slice(-6)}`, corps: `perform ecrire_dotation_amortissement('${b.id}', ${ANNEE + 1}, ${js(ecritureDeLaDotation(b, apres.natures.find((n) => n.id === b.nature_id)!.compte_immobilisation!, ANNEE + 1, OUVERTURE, PLAN))})` })),
  ]))

  // ── 12L. Les écritures libres après la validation : une saisie dans l'exercice figé, la contre-passation d'une figée ──────
  if (AVEC_LIBRES) {
    confronterLesRefus('12L.', { 'dans l’exercice validé': { ...SAISIES_LIBRES['sous un poste'], date: `${ANNEE}-12-20` } }, FIN)
    const contrePasser = (tag: string): void => {
      const lu = lire()
      const e1 = lu.libres.find((e) => e.libelle === SAISIES_LIBRES['sous un poste'].libelle && (e.contre_passe_id ?? null) === null)!
      const saisie = { ...saisieProposeeDeLaContrePassation(e1, FIN), motif: 'Le congrès a été remboursé.' }
      const ctx = contexteLibre(FIN)
      const dits = refusDeLaContrePassation(e1, saisie, ctx, lu.libres)
      const proposees = composerLaContrePassation(e1, saisie, ctx, lu.libres)
        ?? [{ date: saisie.date, journal: 'OD', libelle: saisie.libelle.trim(), lignes: e1.lignes.map((l) => ({ compte: l.compte, sens: l.sens === 'debit' ? 'credit' : 'debit', centimes: l.centimes })) }]
      const i = jouer([{ tag, corps: `perform contre_passer_ecriture_libre('${e1.id}', ${e1.version}, ${js(contrePassationPourLaBase(saisie))}, ${js(proposees)})` }]).get(tag)!
      const code = /^(\w{5})§/.exec(i.refus)?.[1] ?? null
      if (dits.length > 0 && i.ok) constat(`12L. ${tag} : l’écran refuse (${dits[0].cle}), la base ACCEPTE`)
      else if (dits.length === 0 && !i.ok) constat(`12L. ${tag} : l’écran n’en dit rien, la base refuse (« ${i.refus} »)`)
      else if (dits.length > 0 && code !== dits[0].code) constat(`12L. ${tag} : l’écran dit ${dits[0].cle} (${dits[0].code}), la base ${code} (« ${i.refus} »)`)
      else console.log(`  12L. ${tag} : ${dits.length ? `refusée des deux côtés (${dits[0].cle}, ${code})` : `acceptée (${saisie.date}, « ${saisie.libelle} »)`}`)
    }
    contrePasser('contre-passation de l’écriture figée')
    contrePasser('seconde contre-passation de la même')
  }
}

// ── 12c. Ce que l'écran dit de 2026 ouvert par les soldes reportés (au 20 janvier 2027, l'exercice clos) ────────────────
if (valide.ok) {
  const lu = lire()
  const { etat: e, valeurs: v } = ecranDeValidation(ANNEE + 1, [ANNEE], lu, await citationsDe(lu, [ANNEE]))
  console.log(`12c. l'écran de ${ANNEE + 1} : ${e.validable ? 'validable' : 'NON validable'} ; ${e.prealables.map((p) => `${p.bloquant ? '[bloquant] ' : ''}${p.id} : ${p.message}`).join(' | ') || 'aucun préalable'}`)
  if (AVEC_LIBRES) {
    const sans = ecranDeValidation(ANNEE + 1, [ANNEE], { ...lu, ecrituresLibres: ECRITURES_LIBRES_ABSENTES }, await citationsDe(lu, [ANNEE])).valeurs
    const diff = [...new Set([...v.keys(), ...sans.keys()])].filter((k) => (v.get(k) ?? 0) !== (sans.get(k) ?? 0))
    console.log(`  la 2035 de ${ANNEE + 1} et la contre-passation : ${diff.map((k) => `${k} ${sans.get(k) ?? 0} → ${v.get(k) ?? 0}`).join(', ') || 'aucune case ne change'}`)
  }
}

// ── 12e. Les données des migrations 298 à 314, dans 2026 ouvert (sauf `--sans-neuves`) ────────────────────────────────────
// Pour que la sauvegarde et la restauration qui suivent les portent : la sortie d'un bien et son écriture (301, 312 à 314), une
// pièce à part personnelle (299, 308), une facture validée à remise de ligne (311), le journal des exports (298), les déductions
// du médecin (300), une catégorie couverte par les 2 % (304), un véhicule aux frais réels (305), la case des seuils propres et deux
// natures de recette, « taxable » comprise (307, 310), une note de frais qui dit au nom de qui est son justificatif (309). Les gestes
// passent par les fonctions de l'application quand elle en a (sous le chef) ; la note de frais, que seul un accès client « Notes de
// frais » saisit, et la case des seuils propres entrent par la porte de la restauration (le super-administrateur jetable de 13a,
// créé ici). La facture est datée du 2 janvier : celle du 5 janvier (13d) suit dans la même série.
const SUPER = `${RUN}-0000-4000-9000-000000000004`
/** Les prélèvements de janvier de l'exercice ouvert après la validation (12o les porte au relevé, 12j les rapproche). */
const PRELEVEMENTS_DE_JANVIER = { urssaf: { date: `${ANNEE + 2}-01-05`, montant: -312 }, carpimko: { date: `${ANNEE + 2}-01-12`, montant: -418 } }
const AVEC_NEUVES = !args.includes('--sans-neuves')
if (valide.ok && AVEC_NEUVES) {
  const an = ANNEE + 1
  const lu = lire()
  // Le bien sorti en 2025 (`--sortie-validee`) ne sort pas deux fois : la sortie de 2026 prend alors l'autre bien, le repris.
  const bien = lu.immobilisations.find((b) => b.id !== BIEN_SORTI && (BIEN_SORTI !== null || b.piece_id !== null))!
  const sortie: SortieEnBase = {
    id: `${RUN}-0000-4000-8063-000000000001`, dossier_id: DOSSIER, immobilisation_id: bien.id, nature: 'cession', date_sortie: `${an}-06-30`,
    prix: 500, quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null,
    exoneration_numerateur: null, exoneration_denominateur: null, modifiee_le: '',
  }
  const plan = { ...PLAN, ...Object.fromEntries(ROLES_DE_LA_SORTIE.map((r) => [r.role, r.compteDefaut])) } as typeof PLAN
  const etatSortie = etatDeLaSortieEcrite({
    sortie, bien, compteImmobilisation: compteDeLaNature(bien.nature_id, new Map(lu.natures.map((n) => [n.id, n]))), mode: MODELE.mode,
    ouverture: OUVERTURE, frontiere: frontiereDeValidation(lu.exercices.map((e) => e.annee)), aujourdhui: `${an}-12-31`, plan, lignesDesSorties: [], dotationsDuBien: [],
  })
  const lignesDeLaSortie = ecrituresAEnvoyer(etatSortie)
  if (lignesDeLaSortie === null) throw new Error(`12e. la sortie ne se compose pas : ${JSON.stringify(etatSortie)}`)
  const PIECE_A_PART = `${RUN}-0000-4000-8064-000000000001`
  const CATEGORIE_DU_DOSSIER = `${RUN}-0000-4000-8067-000000000001`
  const part = partDUsageMixte({ ttcCentimes: 10001, fraction: { numerateur: 70, denominateur: 100 } })
  if (!part.ok) throw new Error('12e. la part ne se calcule pas')
  const sha = (s: string) => createHash('sha256').update(s).digest('hex')
  const recette = lu.categories.find((c) => c.dossier_id === null && c.compte_comptable === '706000')!
  const gain = lu.categories.find((c) => c.dossier_id === null && c.compte_comptable === '758000')!
  const charge = lu.categories.find((c) => c.dossier_id === null && c.compte_comptable === '616100')!
  bilan('12e. les données des migrations 298 à 314', jouer([
    { tag: 'sortie', corps: `insert into sorties_d_immobilisations (id, dossier_id, immobilisation_id, nature, date_sortie, prix, quote_part_numerateur, quote_part_denominateur, annees_sous_bareme) values ('${sortie.id}', '${DOSSIER}', '${bien.id}', 'cession', '${sortie.date_sortie}', ${sortie.prix}, 1, 1, '{}')` },
    // La dotation du 31 décembre de l'année de la sortie, que 12b a écrite, se retire : l'écriture de la sortie la porte jusqu'à la veille.
    { tag: `dotation ${an} du bien sorti retirée`, corps: `perform ecrire_dotation_amortissement('${bien.id}', ${an}, '[]'::jsonb)` },
    { tag: 'écriture de la sortie', corps: `perform ecrire_sortie_d_immobilisation('${sortie.id}', ${js(lignesDeLaSortie)})` },
    { tag: 'pièce à part', corps: `insert into pieces (id, dossier_id, uploaded_by, source, storage_path, nom_fichier, date_piece, tiers, montant_ttc, categorie_id, type_piece, statut) values ('${PIECE_A_PART}', '${DOSSIER}', '${CHEF}', 'upload', '${DOSSIER}/part.pdf', 'part.pdf', '${an}-02-10', 'Fournisseur mixte', 100.01, '${charge.id}', 'achat', 'validee')` },
    { tag: 'part d’usage mixte', corps: `perform poser_part_d_usage_mixte('${PIECE_A_PART}', 70, 100, ${part.personnelleCentimes})` },
    { tag: 'facture à remise', corps: `select x.numero into r from enregistrer_facture('${DOSSIER}', null, ${js({
      type: 'facture', type_client: 'non_assujetti', tiers_nom: 'Particulier', date_emission: `${an}-01-02`, date_echeance: null, mentions_legales: mention,
      emetteur_nom: `RÉPÉTITION ${RUN}`, emetteur_siret: null, emetteur_adresse: null, montant_ht: 110, montant_tva: 0, montant_ttc: 110, contact_id: null, nature_operation: 'services',
    })}, ${js([{ designation: 'Séances', quantite: 2, prix_unitaire_ht: 60, taux_tva: 0, remise_centimes: 1000, remise_motif: 'Remise de fidélité' }])}, true) x` },
    { tag: 'journal des exports', corps: `perform noter_export_vers_un_logiciel('${DOSSIER}', 'acd', ${ANNEE}, '${OUVERTURE}', '${FIN}', false, 10, 30, '${sha('fichier')}', '${sha('lignes')}')` },
    { tag: 'déductions du médecin', corps: `insert into deductions_du_medecin (dossier_id, annee, secteur, categorie, option_2_pourcent) values ('${DOSSIER}', ${an}, 'secteur_1', 'omnipraticien', true)` },
    { tag: 'catégorie du dossier', corps: `insert into categories (id, dossier_id, code, libelle, compte_comptable, poste_2035) values ('${CATEGORIE_DU_DOSSIER}', '${DOSSIER}', 'petit_materiel', 'Petit matériel', '606300', 'Achats')` },
    { tag: 'catégorie couverte', corps: `insert into categories_couvertes_par_les_2_pourcent (dossier_id, categorie_id) values ('${DOSSIER}', '${CATEGORIE_DU_DOSSIER}')` },
    { tag: 'véhicule aux frais réels', corps: `insert into vehicules_au_reel (dossier_id, annee, libelle, genre, part_pro_numerateur, part_pro_denominateur, location_debut) values ('${DOSSIER}', ${an}, 'Location fictive', 'hors_du_plafond', 1, 1, '${an}-01-01')` },
    { tag: 'nature taxable', corps: `insert into natures_de_recette_pour_la_franchise (dossier_id, categorie_id, nature) values ('${DOSSIER}', '${gain.id}', 'taxable')` },
    { tag: 'nature exonérée', corps: `insert into natures_de_recette_pour_la_franchise (dossier_id, categorie_id, nature) values ('${DOSSIER}', '${recette.id}', 'exoneree')` },
  ]))
  bilan('12e. par la porte de la restauration (super-administrateur jetable)', jouer([
    { tag: 'compte', corps: `insert into auth.users (id, email) values ('${SUPER}', 'super-${RUN}@repetition.invalid')` },
    { tag: 'super', corps: `insert into super_admins (user_id) values ('${SUPER}')` },
  ], 'postgres'))
  bilan('12e. la case des seuils propres et une note de frais', jouerSous(SUPER, [
    { tag: 'seuils propres', corps: `insert into professions_a_seuils_propres (dossier_id) values ('${DOSSIER}')` },
    { tag: 'note de frais', corps: `insert into notes_de_frais (dossier_id, auteur, date_depense, nature, motif, montant_ttc, montant_tva, piece_id, justificatif_au_nom_de, etat) values ('${DOSSIER}', '${CHEF}', '${an}-02-10', 'fournitures', 'Fournitures', 100.01, 0, '${PIECE_A_PART}', 'entreprise', 'brouillon')` },
  ]))
  const compte = (t: string) => requete(`select count(*) from ${t} where dossier_id = '${DOSSIER}'`)
  console.log(`  en base : ${['sorties_d_immobilisations', 'exports_vers_un_logiciel', 'deductions_du_medecin', 'categories_couvertes_par_les_2_pourcent', 'vehicules_au_reel', 'professions_a_seuils_propres', 'natures_de_recette_pour_la_franchise', 'notes_de_frais'].map((t) => `${t} ${compte(t)}`).join(', ')} ; lignes de la sortie ${requete(`select count(*) from ecritures_brouillon where sortie_id = '${sortie.id}'`)} ; part ${requete(`select part_personnelle_centimes from pieces where id = '${PIECE_A_PART}'`)} ; remises ${requete(`select count(*) from facture_lignes l join factures_emises f on f.id = l.facture_id where f.dossier_id = '${DOSSIER}' and l.remise_centimes is not null`)}`)
}

// ── 12r. Ce que le praticien fera en 2026, par les chemins de l'application (sauf `--sans-vie`) ─────────────────────────
// Deux relevés importés comme l'onglet Banque les importe (BanqueTab.tsx : le dédoublonnage par multiplicité, le contrôle des
// soldes du fichier, la convention du solde d'ouverture prouvée par l'enchaînement — REL-BQ1-Q6 (A), la n° 55 —, l'insertion des
// lignes et `enregistrerControleReleve` par le PostgREST de poche, sous le chef) : janvier, ouvert le MATIN du 1er sur le solde
// du 31/12/2025, puis février, ouvert la VEILLE AU SOIR sur celui du 31/01. La couverture relue des deux côtés
// (`couverture_du_releve` en base, lib/couvertureRelue.ts à l'écran), puis un mouvement de janvier ajouté hors du relevé (dans un
// bloc annulé) : les deux côtés retirent janvier. Une échéance de cotisation à part « autres impôts » (la CFP, EXP58-Q6) rapprochée
// par `rapprocher_cotisation`, deux frais bancaires affectés, la pièce à part personnelle de 12e rapprochée de son débit et
// écrite par « Générer » sur les parts lues (PARTND) ; puis la Clôture de 2026 : les cases, la concordance, les préalables.
// Elles partent avec la sauvegarde et la restauration qui suivent (13), qui les relisent ligne à ligne.
const AVEC_VIE = !args.includes('--sans-vie')
if (valide.ok && AVEC_NEUVES && AVEC_VIE) {
  const an = ANNEE + 1
  const PIECE_A_PART = `${RUN}-0000-4000-8064-000000000001`
  const duCompte = <T extends { compte_bancaire_id?: string | null }>(l: readonly T[]) => l.filter((x) => x.compte_bancaire_id === COMPTE_BANCAIRE)
  const montants = <T extends { montant: number | string }>(l: readonly T[]) => l.map((x) => ({ ...x, montant: Number(x.montant) }))
  const numeriques = (k: ControleReleveBancaire) => ({ ...k, solde_initial: Number(k.solde_initial), solde_final: Number(k.solde_final), somme_mouvements: Number(k.somme_mouvements) })
  const centimes = (x: number) => Math.round(x * 100)
  // L'import d'un FICHIER (des octets au format d'une banque), tel que BanqueTab.tsx le fait (`handleFile`, puis le bouton
  // « Importer » du CSV) : la lecture par fichiersDuPraticien.mts (les modules de l'écran, dans son ordre), puis l'insertion et
  // `enregistrerControleReleve` par le PostgREST de poche, sous le chef. Ce que la base a reçu se relit et se confronte à ce que
  // le fichier porte (`attendu` : les opérations écrites dans le fichier, les deux soldes s'il en a deux).
  // `choisi` : le compte que le sélecteur de l'onglet désigne (nul : le seul compte du dossier ; dès deux, l'écran en exige un).
  const importer = async (fichier: string, octets: Uint8Array, attendu: { operations: OperationDuFichier[]; soldes: { debut: number; fin: number; du: string; au: string } | null }, choisi: string | null) => {
    const lu = lire()
    const regles = JSON.parse(requete(`select coalesce(json_agg(r), '[]') from regles_affectation_bancaire r where dossier_id = '${DOSSIER}'`)) as RegleDeSens[]
    const lecture = lireLeReleveCommeLOnglet(octets, {
      dossierId: DOSSIER, nom: fichier, lignes: lu.lignes, controles: lu.controles.map(numeriques), comptes: { etat: 'lus', comptes: lu.comptes },
      choisi, regles, frontiere: `${ANNEE}-12-31`, aujourdhui: aujourdHuiAParis(),
    })
    if (lecture.refus !== null) {
      constat(`12r. le fichier « ${fichier} » (${lecture.format}) : l’écran le refuse (« ${lecture.refus} »)`)
      return { convention: null, k: undefined }
    }
    const { aInserer, controle, convention, conventionGardee, doublons } = lecture
    if (aInserer.length > 0 && !await releveReluAvantLImport(`12r. « ${fichier} »`, lu.lignes)) return { convention: null, k: undefined }
    brancherLaPoche(adresse!, CHEF)
    const { error } = aInserer.length === 0 ? { error: { code: 'écran', message: 'Aucune ligne exploitable (le bouton ne part pas)' } } : await poche.from('lignes_bancaires').insert(aInserer)
    const refusDuControle = error ? null : controle ? await enregistrerControleReleve(DOSSIER, fichier, controle, lecture.compteEcrit, conventionGardee) : null
    // La contre-épreuve de la relecture : le même import, rejoué sur l'aperçu d'avant (un second onglet), est retenu.
    if (!error && await raisonDuReleveRelu(lu.lignes) === null) constat(`12r. « ${fichier} » : la relecture avant l’import ne voit pas les mouvements entrés depuis l’aperçu`)
    if (!error && lecture.finAPoser !== null && lecture.compteEcrit !== null) {
      const { data, error: e2 } = await poche.from('comptes_bancaires').update({ fin_d_identifiant: lecture.finAPoser }).eq('id', lecture.compteEcrit).is('fin_d_identifiant', null).select('id').maybeSingle()
      if (e2 || !data) constat(`12r. « ${fichier} » : la fin d’identifiant ${lecture.finAPoser} non posée (${e2 ? `${e2.code} ${e2.message}` : 'aucune ligne'})`)
    }
    const apres = lire()
    const k = apres.controles.find((x) => x.source_fichier === fichier)
    // Ce que la base a reçu, confronté au fichier : chaque opération écrite (date, libellé, montant, date de valeur), en multiensemble.
    const sig = (o: { date: string; libelle: string; montant: number | string; date_valeur?: string | null }) => `${o.date}|${o.libelle}|${Number(o.montant).toFixed(2)}|${o.date_valeur ?? ''}`
    const recues = apres.lignes.filter((l) => l.source_fichier === fichier).map((l) => sig({ ...l, date_valeur: (l as { date_valeur?: string | null }).date_valeur ?? null })).sort()
    const dejaEnBase = lu.lignes.filter((l) => l.compte_bancaire_id === COMPTE_BANCAIRE).map((l) => `${l.date}|${l.libelle}|${Number(l.montant).toFixed(2)}`)
    const attendues = attendu.operations.map((o) => sig({ ...o, date_valeur: o.dateValeur ?? null })).filter((s) => {
      const i = dejaEnBase.indexOf(s.split('|').slice(0, 3).join('|'))
      if (i < 0) return true
      dejaEnBase.splice(i, 1)
      return false
    }).sort()
    const memes = JSON.stringify(recues) === JSON.stringify(attendues)
    const controleAttendu = attendu.soldes && k
      ? Number(k.solde_initial) === attendu.soldes.debut && Number(k.solde_final) === attendu.soldes.fin && k.periode_debut === attendu.soldes.du && k.periode_fin === attendu.soldes.au && k.coherent
      : attendu.soldes === null && k === undefined
    console.log(`  12r. le fichier « ${fichier} » (${lecture.format}) lu comme l’onglet : ${aInserer.length} ligne(s) insérée(s)${error ? ` — REFUSÉES (${error.code} ${error.message})` : ''}, ${doublons} déjà présente(s) ; `
      + `contrôle ${controle === null ? 'AUCUN (le fichier ne porte pas deux soldes)' : `${controle.coherent ? 'cohérent' : 'INCOHÉRENT'} (${controle.dateInitiale} → ${controle.dateFinale})`} ; convention ${convention.etat === 'prouvee' ? `prouvée par ${convention.par === 'fichier' ? 'le fichier' : 'l’enchaînement'} : ${convention.convention}` : convention.etat} ; `
      + `en base : ${refusDuControle ?? (k ? `contrôle ${k.periode_debut} → ${k.periode_fin}, convention_du_solde = ${k.convention_du_solde ?? 'nulle'}` : 'aucun contrôle')} ; `
      + `les mouvements reçus ${memes ? 'ÉGAUX à ceux du fichier' : `DIFFÈRENT du fichier : reçus ${recues.join(', ')} ; attendus ${attendues.join(', ')}`} ; le contrôle ${controleAttendu ? 'égal aux soldes du fichier' : 'DIFFÉRENT des soldes du fichier'}`
      + `${lecture.phraseEcartees ? ` ; écartées : ${lecture.phraseEcartees}` : ''}`)
    if (error) constat(`12r. l’import de « ${fichier} » : les lignes refusées (${error.code} ${error.message})`)
    if (refusDuControle) constat(`12r. l’import de « ${fichier} » : le contrôle refusé (${refusDuControle})`)
    if (!memes) constat(`12r. « ${fichier} » : la base n’a pas reçu les mouvements que le fichier porte`)
    if (!controleAttendu) constat(`12r. « ${fichier} » : le contrôle en base n’est pas celui des soldes du fichier`)
    return { convention, k, lecture }
  }

  const lu0 = lire()
  const e26Avant = ecranDeValidation(an, [ANNEE], lu0, await citationsDe(lu0, [ANNEE]))
  const relusDe2025 = relireLesControles(duCompte(lu0.controles).map(numeriques), montants(duCompte(lu0.lignes)))
  console.log(`12r. avant les relevés de ${an} : ${relusDe2025.filter((r) => r.tient).length}/${relusDe2025.length} relevé(s) tiennent${relusDe2025.some((r) => !r.tient) ? ` (${relusDe2025.filter((r) => !r.tient).map((r) => `${r.controle.source_fichier} : ${r.raison}`).join(', ')})` : ''}`)
  const dernier = duCompte(lu0.controles).map(numeriques).sort((a, b) => (a.periode_fin ?? '').localeCompare(b.periode_fin ?? '')).at(-1)!
  const s0 = centimes(dernier.solde_final)
  // Le relevé de janvier porte tout ce que la base tient déjà de janvier sur ce compte (le loyer de 12b, et, sous la variante b,
  // le chèque du 02/01 de l'achat de décembre) : un fichier qui en tairait un ne tiendrait pas, par la faute de l'outil.
  const dejaEnJanvier = duCompte(lu0.lignes).filter((l) => l.date.startsWith(`${an}-01`))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .map((l) => ({ date: l.date, libelle: l.libelle, montant: Number(l.montant) }))
  if (!dejaEnJanvier.some((o) => o.date === `${an}-01-03` && o.libelle === 'PRLV LOYER CABINET')) throw new Error('12r. le loyer de janvier (12b) manque.')
  const janvier = [
    ...dejaEnJanvier,
    { date: `${an}-01-12`, libelle: 'PRLV URSSAF COTISATIONS', montant: -412.3 },
    { date: `${an}-01-31`, libelle: 'FRAIS TENUE DE COMPTE', montant: -12.5 },
  ]
  const s1 = s0 + janvier.reduce((s, o) => s + centimes(o.montant), 0)
  const fevrier = [
    { date: `${an}-02-11`, libelle: 'CB FOURNISSEUR MIXTE', montant: -100.01 },
    { date: `${an}-02-28`, libelle: 'FRAIS TENUE DE COMPTE', montant: -12.5 },
  ]
  const s2 = s1 + fevrier.reduce((s, o) => s + centimes(o.montant), 0)
  // Janvier : l'export de la Caisse d'Épargne « 2020 » (la période du préambule date ses deux soldes) ; février : celui de LCL, à
  // tabulations et sans en-tête, ouvert sur le solde du 31/01 au soir ; mars : un OFX 1.x, dont le seul solde (LEDGERBAL) ne
  // contrôle rien, qui porte les crédits de l'assurance maladie (12n) et une date de valeur.
  const soldesJ = { du: `${an}-01-01`, au: `${an}-01-31`, debut: s0 / 100, fin: s1 / 100 }
  const imJ = await importer(`releve-${an}-01-repetition.csv`, csvCaisseEpargne({ du: soldesJ.du, au: soldesJ.au, soldeDebut: soldesJ.debut, soldeFin: soldesJ.fin, operations: janvier }), { operations: janvier, soldes: soldesJ }, null)
  const soldesF = { du: `${an}-01-31`, au: `${an}-02-28`, debut: s1 / 100, fin: s2 / 100 }
  const imF = await importer(`releve-${an}-02-repetition.txt`, csvLcl({ du: soldesF.du, au: soldesF.au, soldeDebut: soldesF.debut, soldeFin: soldesF.fin, operations: fevrier }), { operations: fevrier, soldes: soldesF }, null)
  if (imJ.k?.convention_du_solde !== 'matin') constat(`12r. janvier : la convention gardée est ${imJ.k?.convention_du_solde ?? 'nulle'}, attendue « matin » (l’enchaînement avec décembre)`)
  if (imF.k?.convention_du_solde !== 'veille_au_soir') constat(`12r. février : la convention gardée est ${imF.k?.convention_du_solde ?? 'nulle'}, attendue « veille_au_soir »`)
  const journeesAm = [`${an}-03-02`, `${an}-03-09`, `${an}-03-16`]
  const exportAm: FactureDeLExport[] = [
    { journee: journeesAm[0], regime: 1, caisse: 751, amo: { montant: 18.9, statut: 'Payé' }, amc: { montant: 8.1, statut: 'Payé' } },
    { journee: journeesAm[0], regime: 1, caisse: 751, amo: { montant: 26.5, statut: 'Payé' }, amc: null },
    { journee: journeesAm[0], regime: 1, caisse: 751, amo: { montant: 31.2, statut: 'Payé' }, amc: null },
    { journee: journeesAm[1], regime: 1, caisse: 751, amo: { montant: 44.1, statut: 'Payé' }, amc: { montant: 18.9, statut: 'Payé' } },
    { journee: journeesAm[1], regime: 1, caisse: 751, amo: { montant: 26.5, statut: 'Payé' }, amc: null },
    { journee: journeesAm[2], regime: 1, caisse: 751, amo: { montant: 52.3, statut: 'Payé' }, amc: null },
    { journee: journeesAm[2], regime: 1, caisse: 751, amo: { montant: 26.5, statut: 'Rejeté' }, amc: null },
    { journee: journeesAm[2], regime: 1, caisse: 751, amo: { montant: 18.9, statut: 'En attente' }, amc: null },
  ]
  // Le crédit d'une journée, deux jours après, sous la référence AAMMJJ (le troisième signal) : la somme de ses parts payées.
  const creditDe = (j: string) => exportAm.filter((f) => f.journee === j).reduce((s, f) => s + (f.amo.statut === 'Payé' ? centimes(f.amo.montant) : 0) + (f.amc?.statut === 'Payé' ? centimes(f.amc.montant) : 0), 0)
  const plusDeux = (j: string) => `${j.slice(0, 8)}${String(Number(j.slice(8)) + 2).padStart(2, '0')}`
  const mars: OperationDuFichier[] = [
    ...journeesAm.map((j) => ({ date: plusDeux(j), libelle: `VIR CPAM 751 ${j.slice(2).replaceAll('-', '')}`, montant: creditDe(j) / 100, dateValeur: plusDeux(j) })),
    // Un crédit de l'assurance maladie dont la journée n'est pas dans l'export : le contrôle « hors des imports » le dira.
    { date: `${an}-03-25`, libelle: `VIR CPAM 751 ${an % 100}0323`, montant: 61.2 },
    { date: `${an}-03-31`, libelle: 'FRAIS TENUE DE COMPTE', montant: -12.5 },
  ]
  const s3 = s2 + mars.reduce((s, o) => s + centimes(o.montant), 0)
  // Mars, téléchargé le 31 (DTSERVER = DTASOF = DTEND) : son solde d'ouverture tiré de février par l'enchaînement (OFX-COUV-Q1 (A)),
  // au matin du 1er ; le 31 n'est pas tenu pour clos, le contrôle s'arrête au 30 (le solde comptable moins les frais du 31).
  const fraisDu31 = mars.filter((o) => o.date === `${an}-03-31`).reduce((t, o) => t + centimes(o.montant), 0)
  const imM = await importer(`releve-${an}-03-repetition.ofx`, ofxSgml({ du: `${an}-03-01`, au: `${an}-03-31`, soldeFin: s3 / 100, acctid: '00012345678', operations: mars }),
    { operations: mars, soldes: { du: `${an}-03-01`, au: `${an}-03-30`, debut: s2 / 100, fin: (s3 - fraisDu31) / 100 } }, null)
  if (imM.lecture && imM.lecture.refus === null) {
    console.log(`  12r. mars en OFX : ${imM.lecture.ouverture?.etat === 'par_l_enchainement' ? `contrôlé par l’enchaînement avec « ${imM.lecture.ouverture.precedent.fichier} » (${imM.lecture.ouverture.convention}), jusqu’au ${imM.lecture.controle?.dateFinale}` : `NON enchaîné (${imM.lecture.ouverture?.etat ?? 'aucune ouverture'})`}`)
    if (imM.k?.convention_du_solde !== 'matin') constat(`12r. mars : la convention gardée est ${imM.k?.convention_du_solde ?? 'nulle'}, attendue « matin » (l’enchaînement avec février)`)
  }

  // Les gestes sur les mouvements importés : l'échéance à part « autres impôts » rapprochée, les frais affectés, la pièce à part.
  const lu1 = lire()
  const ligneDe = (date: string, libelle: string) => lu1.lignes.find((l) => l.date === date && l.libelle === libelle)!
  const urssaf = { ...ligneDe(`${an}-01-12`, 'PRLV URSSAF COTISATIONS'), montant: -412.3 }
  const frais = [ligneDe(`${an}-01-31`, 'FRAIS TENUE DE COMPTE'), ligneDe(`${an}-02-28`, 'FRAIS TENUE DE COMPTE')].map((l) => ({ ...l, montant: Number(l.montant) }))
  const achat = ligneDe(`${an}-02-11`, 'CB FOURNISSEUR MIXTE')
  const categorieFrais = lu1.categories.find((c) => c.dossier_id === null && c.code === 'frais_bancaires')!
  const modeleCot = annee.cotisations[0]
  const COT = `${RUN}-0000-4000-8065-000000000001`
  const cotisation = { montant_csg_crds: 90, montant_autres_impots: 25 }
  bilan('12r. l’échéance à part « autres impôts », les frais, la pièce à part', jouer([
    { tag: 'échéance', corps: `insert into cotisations_declarees (id, dossier_id, echeance, montant_appele, montant_verse, montant_csg_crds, montant_autres_impots, previsionnel, organisme, annee_payee, nature) values ('${COT}', '${DOSSIER}', '${an}-01-10', 412.3, 412.3, 90, 25, false, ${lit(modeleCot.organisme ?? null)}, ${an}, ${lit(modeleCot.nature ?? null)})` },
    { tag: 'rapprochement de l’échéance', corps: `perform rapprocher_cotisation('${urssaf.id}', '${COT}', ${js(ecritureDeLaCotisation(urssaf, cotisation, MODELE.mode, PLAN))})` },
    ...frais.map((l) => ({ tag: `frais ${l.date}`, corps: `perform affecter_mouvement_bancaire('${l.id}', '${categorieFrais.id}', ${js(ecritureDuMouvement(l, categorieFrais.compte_comptable!, null, PLAN))}, null)` })),
    { tag: 'pièce à part rapprochée', corps: `update lignes_bancaires set statut = 'rapprochee', piece_id = '${PIECE_A_PART}' where id = '${achat.id}' and statut = 'non_rapprochee' returning id into r; if r is null then raise exception 'aucune ligne rapprochée'; end if` },
  ]))
  const lu2 = lire()
  const m2 = moteurs(lu2)
  const aEcrire = m2.generation.lignes.filter((l) => l.piece_id === PIECE_A_PART)
  const autres = m2.generation.lignes.filter((l) => l.piece_id !== PIECE_A_PART)
  if (await generationRelueAvantDEcrire('12r. « Générer »', m2.generation.pieces)) bilan('12r. « Générer » la pièce à part (parts lues)', jouer(aEcrire.length === 0 ? [] : [{
    tag: 'génération', corps: `insert into ecritures_brouillon (${colonnes(aEcrire)}) select ${colonnes(aEcrire)} from json_populate_recordset(null::ecritures_brouillon, ${js(aEcrire)}::json)`,
  }]))
  if (aEcrire.length === 0) constat('12r. « Générer » n’écrit rien pour la pièce à part rapprochée')
  // La contre-épreuve de la relecture : la même génération, rejouée sur la lecture d'avant (un second onglet resté ouvert), est retenue.
  if (aEcrire.length > 0 && await raisonDeLaGenerationRelue(m2.generation.pieces) === null) constat('12r. la relecture avant « Générer » ne voit pas la pièce à part écrite depuis la lecture')
  if (autres.length > 0) constat(`12r. « Générer » attend aussi ${autres.length} ligne(s) d’autres pièces`)
  const lu3 = lire()
  const lignesDe = (filtre: (e: EcritureBrouillon) => boolean) => lu3.brouillon.filter(filtre).map((e) => `${e.compte} ${e.sens === 'debit' ? 'D' : 'C'} ${Number(e.montant).toFixed(2)}`).sort().join(', ')
  const partEnBase = Number(lu3.pieces.find((p) => p.id === PIECE_A_PART)?.part_personnelle_centimes ?? NaN)
  console.log(`  12r. l’échéance : ${lignesDe((e) => e.ligne_bancaire_id === urssaf.id)}`)
  console.log(`  12r. la pièce à part (part ${partEnBase / 100}) : ${lignesDe((e) => e.piece_id === PIECE_A_PART)}`)
  const ecritureCot = lu3.brouillon.filter((e) => e.ligne_bancaire_id === urssaf.id)
  const surLe = (compte: string) => ecritureCot.filter((e) => e.compte === compte).reduce((s, e) => s + centimes(Number(e.montant)), 0)
  if (surLe(compteDesAutresImpots(PLAN)) !== 2500 || surLe(PLAN.exploitant) !== 9000) constat(`12r. l’écriture de l’échéance ne porte pas 25 € au ${compteDesAutresImpots(PLAN)} et 90 € au ${PLAN.exploitant}`)
  const ecriturePart = lu3.brouillon.filter((e) => e.piece_id === PIECE_A_PART)
  const auCompteDeLExploitant = ecriturePart.filter((e) => e.compte === PLAN.exploitant && e.sens === 'debit').reduce((s, e) => s + centimes(Number(e.montant)), 0)
  if (auCompteDeLExploitant !== partEnBase) constat(`12r. la part personnelle (${partEnBase / 100}) n’est pas au débit du ${PLAN.exploitant} (${auCompteDeLExploitant / 100})`)

  // 12g. GEN-Q3 (A), le chemin de l'écran (BanqueTab, « Annuler le rapprochement ») : le mouvement remis à traiter sous sa version
  // lue, puis `retirerContrepartieBanque` sur la pièce telle que l'écran la lit. L'achat à part personnelle que plus aucun paiement ne
  // règle PERD son écriture (sa part au compte de l'exploitant ne le fait plus passer pour une note de frais, 24/12/2026) ; puis le
  // rapprochement rétabli et « Générer » relu avant d'écrire, ses lignes revenues à l'identique pour la suite.
  {
    const avantGen = lignesDe((e) => e.piece_id === PIECE_A_PART)
    brancherLaPoche(adresse!, CHEF)
    const { data: remis, error: eRemis } = await retenirLaVersionLue(
      poche.from('lignes_bancaires').update({ statut: 'non_rapprochee', piece_id: null, prelevement_personnel: false }).eq('id', achat.id),
      { statut: 'rapprochee', piece_id: PIECE_A_PART }, ['statut', 'piece_id'],
    ).select('id').maybeSingle()
    if (eRemis || !remis) constat(`12g. l’annulation du rapprochement de la pièce à part : ${eRemis ? `${eRemis.code} ${eRemis.message}` : 'aucune ligne'}`)
    else {
      const piece = lu3.pieces.find((p) => p.id === PIECE_A_PART) ?? null
      try { await retirerContrepartieBanque(achat.id, PIECE_A_PART, piece, MODELE, m2.banques) } catch (err) { constat(`12g. retirerContrepartieBanque : ${JSON.stringify(err).slice(0, 200)}`) }
      const restent = lire().brouillon.filter((e) => e.piece_id === PIECE_A_PART).length
      console.log(`  12g. l’achat à part dont le rapprochement est annulé : ${restent} ligne(s) au brouillon (GEN-Q3 : 0 attendue)`)
      if (restent !== 0) constat(`12g. GEN-Q3 : l’achat à part que plus aucun paiement ne règle garde ${restent} ligne(s) au brouillon`)
      const retabli = jouer([{ tag: 'rapprochement rétabli', corps: `update lignes_bancaires set statut = 'rapprochee', piece_id = '${PIECE_A_PART}' where id = '${achat.id}' and statut = 'non_rapprochee' returning id into r; if r is null then raise exception 'aucune ligne rapprochée'; end if` }])
      bilan('12g. le rapprochement de la pièce à part rétabli', retabli)
      const m4 = moteurs(lire())
      const deNouveau = m4.generation.lignes.filter((l) => l.piece_id === PIECE_A_PART)
      if (await generationRelueAvantDEcrire('12g. « Générer »', m4.generation.pieces)) bilan('12g. « Générer » de nouveau la pièce à part', jouer(deNouveau.length === 0 ? [] : [{
        tag: 'génération', corps: `insert into ecritures_brouillon (${colonnes(deNouveau)}) select ${colonnes(deNouveau)} from json_populate_recordset(null::ecritures_brouillon, ${js(deNouveau)}::json)`,
      }]))
      const lu5 = lire()
      const apresGen = lu5.brouillon.filter((e) => e.piece_id === PIECE_A_PART).map((e) => `${e.compte} ${e.sens === 'debit' ? 'D' : 'C'} ${Number(e.montant).toFixed(2)}`).sort().join(', ')
      if (apresGen !== avantGen) constat(`12g. la pièce à part régénérée ne retrouve pas ses lignes (${apresGen} au lieu de ${avantGen})`)
    }
  }

  // 12n. L'export des paiements de l'assurance maladie de mars, lu comme la section NOE4 le lit (fichiersDuPraticien.mts), importé
  // par `importer_paiements_assurance_maladie` sous le chef ; le lot « Associer les concordances » de l'onglet Banque
  // (`rapprocherLesPaiements`, ses concordances) ; les crédits classés en recette comme la fiche les classe ; les cinq contrôles de
  // lib/controlesAssuranceMaladie.ts. Attendu : trois journées agrégées (la part complémentaire à part), un rejet et une part en
  // attente comptés sans leur montant ; trois crédits associés au lot ; le crédit du 25 mars, dont la journée n'est pas dans
  // l'export, seul « hors des imports », et seul en recette sans paiement dans la confrontation de l'exercice.
  {
    const paiementsAvant = JSON.parse(requete(`select coalesce(json_agg(p), '[]') from paiements_assurance_maladie p where dossier_id = '${DOSSIER}'`)) as PaiementEnBase[]
    const lus = lireLesPaiementsCommeLaSection(csvPaiementsAssuranceMaladie(exportAm), reglageDeLExport(), aujourdHuiAParis(), paiementsAvant)
    if (lus.refus !== null) constat(`12n. l’export des paiements de mars : l’écran le refuse (« ${lus.refus} »)`)
    else {
      const attendus = journeesAm.flatMap((j) => {
        const de = exportAm.filter((f) => f.journee === j)
        const amo = de.filter((f) => f.amo.statut === 'Payé')
        const amc = de.filter((f) => f.amc?.statut === 'Payé')
        return [`${j}|obligatoire|${amo.reduce((s, f) => s + centimes(f.amo.montant), 0)}|${amo.length}`,
          ...(amc.length ? [`${j}|complementaire|${amc.reduce((s, f) => s + centimes(f.amc!.montant), 0)}|${amc.length}`] : [])]
      }).sort()
      const aggreges = lus.envoi.paiements.map((p) => `${p.date_journee_comptable}|${p.part}|${p.montant_centimes}|${p.nombre_de_factures}`).sort()
      console.log(`12n. l’export de mars lu comme la section NOE4 (colonnes ${lus.colonnes.join(' / ')}) : ${lus.envoi.paiements.length} paiement(s) agrégé(s), `
        + `rejets ${lus.envoi.rejets ? `${lus.envoi.rejets.nombre} (${lus.envoi.rejets.montant_centimes / 100} €)` : 'non dits'}, en attente ${lus.lecture.enAttente}, écartées ${lus.lecture.ecartees.length} ; `
        + `agrégats ${JSON.stringify(aggreges) === JSON.stringify(attendus) ? 'ÉGAUX à l’export' : `DIFFÉRENTS : ${aggreges.join(', ')} contre ${attendus.join(', ')}`}`)
      if (JSON.stringify(aggreges) !== JSON.stringify(attendus)) constat('12n. les agrégats de l’export de mars ne sont pas ceux de ses factures payées')
      if (lus.envoi.rejets?.nombre !== 1 || lus.lecture.enAttente !== 1) constat('12n. le rejet et la part en attente ne sont pas comptés')
      brancherLaPoche(adresse!, CHEF)
      const { error } = await poche.rpc('importer_paiements_assurance_maladie', { p_dossier_id: DOSSIER, p_import: lus.envoi })
      if (error) constat(`12n. l’import des paiements de mars refusé (${error.code} ${error.message})`)
      // Le lot « Associer les concordances », sur le relevé, les paiements et les associations lus en entier.
      const l4 = lire()
      const pa = JSON.parse(requete(`select coalesce(json_agg(p), '[]') from paiements_assurance_maladie p where dossier_id = '${DOSSIER}'`)) as PaiementDuRapprochement[]
      const as = JSON.parse(requete(`select coalesce(json_agg(a), '[]') from paiements_assurance_maladie_mouvements a where dossier_id = '${DOSSIER}'`)) as AssociationDuRapprochement[]
      const retenus = new Set([...l4.encaissements.map((e) => (e as { ligne_bancaire_id?: string | null }).ligne_bancaire_id ?? '').filter(Boolean),
        ...l4.lignes.filter((l) => (l as { encaissements_de_factures?: boolean }).encaissements_de_factures).map((l) => l.id)])
      const rappr = rapprocherLesPaiements({
        mouvements: { lignes: l4.lignes, complete: true }, paiements: { lignes: pa, complete: true }, associations: { lignes: as, complete: true },
        retenusParLesVentes: retenus, anneesValidees: new Set([ANNEE]), jour: aujourdHuiAParis(),
      })
      const concordances = rappr.etat === 'calcule' ? rappr.concordances.filter((c) => (l4.lignes.find((l) => l.id === c.mouvementId)?.date ?? '') >= `${an}-01-01`) : []
      const paires = concordances.flatMap((c) => c.paiementIds.map((p) => ({ p, l: c.mouvementId })))
      const { error: e2 } = paires.length === 0 ? { error: null } : await poche.rpc('associer_paiements_assurance_maladie', { p_dossier_id: DOSSIER, p_paiements: paires.map((x) => x.p), p_lignes: paires.map((x) => x.l) })
      const datesAssociees = concordances.map((c) => l4.lignes.find((l) => l.id === c.mouvementId)!.date).sort()
      console.log(`  12n. le lot « Associer les concordances » de ${an} : ${rappr.etat === 'calcule' ? `${concordances.length} crédit(s) (${datesAssociees.join(', ')})` : `MUET (${rappr.raison})`}${e2 ? ` — REFUSÉ (${e2.code} ${e2.message})` : ''}`)
      if (JSON.stringify(datesAssociees) !== JSON.stringify(journeesAm.map(plusDeux))) constat(`12n. le lot n’associe pas les trois crédits de mars (${datesAssociees.join(', ') || 'aucun'})`)
      if (e2) constat(`12n. l’association refusée (${e2.code} ${e2.message})`)
    }
    // Les crédits de mars en recette, les frais de mars en frais bancaires, comme la fiche d'un mouvement les affecte.
    const l5 = lire()
    const recette = l5.categories.find((c) => c.id === RECETTES.id)!
    const deMars = l5.lignes.filter((l) => l.source_fichier === `releve-${an}-03-repetition.ofx`).map((l) => ({ ...l, montant: Number(l.montant) }))
    bilan('12n. les mouvements de mars affectés', jouer(deMars.map((l) => {
      const cat = l.montant > 0 ? recette : categorieFrais
      return { tag: `${l.date} ${l.montant}`, corps: `perform affecter_mouvement_bancaire('${l.id}', '${cat.id}', ${js(ecritureDuMouvement(l, cat.compte_comptable!, null, PLAN))}, null)` }
    })))
    // Les cinq contrôles, comme la Vue d'ensemble les calcule (lib/controlesAssuranceMaladie.ts).
    const l6 = lire()
    const imports = JSON.parse(requete(`select coalesce(json_agg(i), '[]') from imports_assurance_maladie i where dossier_id = '${DOSSIER}'`)) as { periode_du: string; periode_au: string }[]
    const pa6 = JSON.parse(requete(`select coalesce(json_agg(p), '[]') from paiements_assurance_maladie p where dossier_id = '${DOSSIER}'`)) as PaiementDuRapprochement[]
    const as6 = JSON.parse(requete(`select coalesce(json_agg(a), '[]') from paiements_assurance_maladie_mouvements a where dossier_id = '${DOSSIER}'`)) as AssociationDuRapprochement[]
    const ctrl = controlesDeLAssuranceMaladie({
      drapeau: true, offre: { codeNaf: '86.90E', moduleOuvert: true },
      lu: { etat: 'lus', imports: { lignes: imports, complete: true, motif: null }, paiements: { lignes: pa6, complete: true, motif: null }, associations: { lignes: as6, complete: true, motif: null } },
      releve: { lignes: l6.lignes as MouvementControle[], complete: true }, retenusParLesVentes: new Set(l6.lignes.filter((l) => (l as { encaissements_de_factures?: boolean }).encaissements_de_factures).map((l) => l.id)),
      categories: l6.categories, ventilations: { lignes: [], complete: true }, anneesValidees: [ANNEE], jour: aujourdHuiAParis(),
    })
    if (ctrl.etat !== 'calcules') constat(`12n. les contrôles de l’assurance maladie ne se calculent pas (${ctrl.etat === 'muet' ? ctrl.raison : ctrl.etat})`)
    else {
      const de26 = (x: { date?: string; journee?: string }) => (x.date ?? x.journee ?? '') >= `${an}-01-01`
      const ex26 = ctrl.exercicesEnEcart?.find((e) => e.annee === an) ?? null
      const dits = {
        creditsSansPaiement: ctrl.creditsSansPaiement.filter(de26).length, creditsHorsDesImports: ctrl.creditsHorsDesImports.filter(de26).map((c) => c.date),
        paiementsSansCredit: ctrl.paiementsSansCredit.filter(de26).length, associationsARevoir: ctrl.associationsARevoir.filter(de26).length,
        exercice: ex26 ? { associes: ex26.paiementsAssociesCentimes / 100, enRecette: ex26.creditsEnRecetteCentimes / 100, sansPaiement: ex26.enRecetteSansPaiement.map((c) => c.date), aClasser: ex26.associesAClasser } : null,
      }
      console.log(`12n. les cinq contrôles de l’assurance maladie, pour ${an} : ${JSON.stringify(dits)} ; toutes années : ${JSON.stringify(nombresDesControles(ctrl))}`)
      if (dits.creditsSansPaiement !== 0 || dits.paiementsSansCredit !== 0 || dits.associationsARevoir !== 0) constat('12n. un contrôle de l’assurance maladie se lève en 2026 sans raison')
      if (JSON.stringify(dits.creditsHorsDesImports) !== JSON.stringify([`${an}-03-25`])) constat(`12n. le crédit du 25 mars n’est pas seul « hors des imports » (${dits.creditsHorsDesImports.join(', ')})`)
      if (JSON.stringify(dits.exercice?.sansPaiement ?? []) !== JSON.stringify([`${an}-03-25`])) constat('12n. la confrontation de 2026 ne dit pas le seul crédit du 25 mars en recette sans paiement')
    }
  }

  // 12t. Le facturé du même mois (BOR4) : les bordereaux de télétransmission des MÊMES factures, en PDF (la forme de la
  // démonstration, que BOR1 lit), ouverts par pdf.js hors navigateur, agrégés par BOR2, jugés avant l'envoi, importés par
  // `importer_factures_assurance_maladie` sous le chef (le corps composé au moment de l'appel, comme l'écran) ; puis « ce que
  // l'assurance maladie doit » (BOR5, lib/duContrePaye.ts) sur les deux côtés relus par les lectures de l'application, la fenêtre
  // que l'écran propose. Attendu : trois lots, huit factures, 244,90 € de part obligatoire et 27,00 € de complémentaire ; le
  // reste estimé égal au facturé moins le payé imputé ; dedans, les 45,40 € de la facture rejetée et de celle en attente, plus le
  // payé de la première journée, que la règle des sept premiers jours (DUCP-Q1 (A)) met à part sans l'imputer.
  {
    const lu = await lireLesBordereauxCommeLaSection(await pdfDesBordereauxDeLExport(exportAm), `bordereaux-${an}-03.pdf`, aujourdHuiAParis())
    if (lu.refus !== null) constat(`12t. les bordereaux de mars : l’écran les refuse (« ${lu.refus} »)`)
    else {
      const r = lu.facture.resume
      console.log(`12t. les bordereaux de mars lus comme la section BOR4 : ${lu.bordereaux} bordereau(x), ${r.nombreDeLots} lot(s), ${r.nombreDeFactures} facture(s), `
        + `obligatoire ${r.obligatoireCentimes / 100}, complémentaire ${r.complementaireCentimes / 100}, du ${r.premiereDate} au ${r.derniereDate}`)
      const attenduObligatoire = exportAm.reduce((t, f) => t + centimes(f.amo.montant), 0)
      const attenduComplementaire = exportAm.reduce((t, f) => t + (f.amc ? centimes(f.amc.montant) : 0), 0)
      if (r.nombreDeLots !== 3 || r.nombreDeFactures !== exportAm.length || r.obligatoireCentimes !== attenduObligatoire || r.complementaireCentimes !== attenduComplementaire) {
        constat(`12t. BOR2 ne rend pas le facturé des factures de l’export (attendu 3 lots, ${exportAm.length} factures, ${attenduObligatoire / 100} et ${attenduComplementaire / 100})`)
      }
      brancherLaPoche(adresse!, CHEF)
      const { error } = await poche.rpc('importer_factures_assurance_maladie', { p_dossier_id: DOSSIER, p_import: corpsDeLImportDuFacture(lu.facture) })
      console.log(`  12t. importer_factures_assurance_maladie : ${error ? `REFUSÉ (${error.code} ${error.message})` : 'accepté'}`)
      if (error) constat(`12t. l’import du facturé de mars refusé (${error.code} ${error.message})`)
      const { error: deuxieme } = await poche.rpc('importer_factures_assurance_maladie', { p_dossier_id: DOSSIER, p_import: corpsDeLImportDuFacture(lu.facture) })
      console.log(`  12t. le même envoi une seconde fois : ${deuxieme ? `refusé (${deuxieme.code} ${deuxieme.message.slice(0, 160)})` : 'ACCEPTÉ'}`)
      if (!deuxieme) constat('12t. le même lot s’importe deux fois')
      const [facture, paye] = await Promise.all([lireLeFactureAssuranceMaladie(DOSSIER, 'cabinet'), lireLesPaiementsAssuranceMaladie(DOSSIER, 'cabinet')])
      if (facture.etat !== 'lus' || paye.etat !== 'lus') constat('12t. le facturé ou le payé ne se relit pas')
      else {
        const fenetre = fenetreProposee(facture.imports.lignes, paye.imports.lignes, aujourdHuiAParis())
        const du = duContrePaye({ facture: { imports: facture.imports, totaux: facture.totaux }, paye: { imports: paye.imports, paiements: paye.paiements },
          fenetre: fenetre ?? { du: aujourdHuiAParis(), au: aujourdHuiAParis() }, aujourdHui: aujourdHuiAParis() })
        if (du.etat !== 'compte') constat(`12t. « ce que l’assurance maladie doit » ne se compte pas (${JSON.stringify(du)})`)
        else {
          const l = du.lignes.find((x) => x.caisse === 751)
          console.log(`  12t. ce que l’assurance maladie doit, lots du ${du.fenetre.du} au ${du.fenetre.au} (origine ${du.origine}, payé imputé dès le ${du.originePaye}) : `
            + (l ? `facturé ${l.factureCentimes / 100}, payé des journées ${l.payeDesJourneesCentimes / 100}, imputé ${l.payeImputeCentimes / 100}, reste ${l.resteEstimeCentimes / 100}, `
              + `à part ${l.payeAPartCentimes / 100} (${l.journeesAPart} journée(s)), sans lot en face ${l.payeSansLotEnFaceCentimes / 100}` : 'aucune ligne pour la caisse 751')
            + ` ; non comparables : ${du.nonComparables.map((n) => `${n.part} ${n.raison} ${(n.factureCentimes ?? 0) / 100}/${n.payeDesJourneesCentimes / 100}`).join(', ') || 'aucun'}`)
          const impaye = exportAm.filter((f) => f.amo.statut !== 'Payé').reduce((t, f) => t + centimes(f.amo.montant), 0)
          if (!l || l.factureCentimes !== attenduObligatoire || l.resteEstimeCentimes !== l.factureCentimes - l.payeImputeCentimes
            || l.resteEstimeCentimes !== impaye + l.payeAPartCentimes) {
            constat(`12t. le reste estimé n’est pas le facturé moins le payé imputé, ou pas ${impaye / 100} € plus le payé mis à part`)
          }
        }
      }
    }
  }

  // La couverture relue, des deux côtés, puis un mouvement de janvier ajouté hors du relevé (un bloc annulé en base, la même
  // ligne ajoutée à la lecture à l'écran).
  const moisDe = (r: string) => (r.replace(/[{}]/g, '').split(',').filter(Boolean)).filter((d) => d >= `${an}-01-01`)
  const couvertureAvant = jouer([{ tag: 'couverture', corps: `r := (select couverture_du_releve('${DOSSIER}'))::text` }]).get('couverture')!
  const tardif = { id: `${RUN}-0000-4000-8066-000000000001`, date: `${an}-01-15`, libelle: 'CB PHARMACIE', montant: -45 }
  const couvertureApres = jouer([{
    tag: 'couverture avec un mouvement ajouté', corps: `begin insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier) values ('${tardif.id}', '${DOSSIER}', '${COMPTE_BANCAIRE}', '${tardif.date}', '${tardif.libelle}', ${tardif.montant}, 'non_rapprochee', 'ajout-${an}-01.csv'); `
      + `r := (select couverture_du_releve('${DOSSIER}'))::text; raise exception using errcode = 'P0003', message = r; exception when sqlstate 'P0003' then r := sqlerrm; end`,
  }]).get('couverture avec un mouvement ajouté')!
  const lu7 = lire()
  const controles = duCompte(lu7.controles).map(numeriques)
  const lignes = montants(duCompte(lu7.lignes))
  const relusAvant = relireLesControles(controles, lignes)
  const qui = (k: ControleReleveBancaire) => k.source_fichier ?? k.id
  const ecran = (l: typeof lignes) => {
    const r = relevesQuiNeTiennentPlus([{ nom: null, lignes: l, controles }])
    const jours = periodesCouvertes(controles, l).filter((p) => p.fin >= `${an}-01-01`).map((p) => `${p.debut}..${p.fin}`)
    return { neTiennentPlus: r === null ? null : r.map((x) => `${qui(x.controle)} (écart ${x.ecartCentimes / 100})`), jours }
  }
  const eAvant = ecran(lignes)
  const eApres = ecran([...lignes, { ...lignes[0], ...tardif, statut: 'non_rapprochee', categorie_id: null, piece_id: null }])
  const tiennent = relusAvant.filter((r) => r.tient).length
  console.log(`12r. la couverture relue : ${tiennent}/${relusAvant.length} relevé(s) tiennent (${relusAvant.filter((r) => !r.tient).map((r) => `${qui(r.controle)} : ${r.raison}`).join(', ') || 'aucun qui ne tient pas'}) ; `
    + `conventions de ${an} : ${relusAvant.filter((r) => (r.controle.periode_debut ?? '') >= `${an}-01-01`).map((r) => `${qui(r.controle)} ${r.tient || r.raison === 'mouvements_changes' ? r.convention : '—'}`).join(', ')}`)
  console.log(`  en base, couverture_du_releve de ${an} : ${couvertureAvant.ok ? moisDe(couvertureAvant.retour).join(', ') || 'aucun mois' : `REFUS ${couvertureAvant.refus}`} ; à l’écran, jours couverts : ${eAvant.jours.join(', ') || 'aucun'} ; ne tiennent plus : ${eAvant.neTiennentPlus?.join(', ') || 'aucun'}`)
  console.log(`  un mouvement de janvier ajouté hors du relevé : en base ${couvertureApres.ok ? moisDe(couvertureApres.retour).join(', ') || 'aucun mois' : `REFUS ${couvertureApres.refus}`} ; à l’écran, jours couverts : ${eApres.jours.join(', ') || 'aucun'} ; ne tiennent plus : ${eApres.neTiennentPlus?.join(', ') || 'aucun'}`)
  const mois = (r: Issue) => (r.ok ? moisDe(r.retour) : [])
  // Une convention inconnue n'est pas « ne tient plus » (le module ne couvre rien de ce relevé, la base ne lui retire rien) : elle
  // se dit. Un relevé incohérent ou aux mouvements changés, avant tout ajout, est un constat.
  if (relusAvant.some((r) => !r.tient && r.raison !== 'convention_inconnue')) constat('12r. un relevé contrôlé du dossier ne tient pas, avant tout ajout')
  if (!mois(couvertureAvant).includes(`${an}-01-01`) || !mois(couvertureAvant).includes(`${an}-02-01`)) constat(`12r. la base ne dit pas janvier et février ${an} couverts`)
  if (mois(couvertureApres).includes(`${an}-01-01`) || !mois(couvertureApres).includes(`${an}-02-01`)) constat('12r. le mouvement ajouté : la base ne retire pas janvier seul')
  // Ce que le mouvement ajouté fait dire de PLUS à l'écran : un relevé qui ne tenait déjà pas (sous la variante a2, avril) n'est pas
  // de son fait. Le nom seul compte : l'écart d'un relevé déjà cité ne change pas (le mouvement est de janvier).
  const nomDe = (x: string) => x.replace(/ \(écart .*\)$/, '')
  const dejaCites = new Set((eAvant.neTiennentPlus ?? []).map(nomDe))
  const ajoutes = (eApres.neTiennentPlus ?? []).filter((x) => !dejaCites.has(nomDe(x)))
  if (eApres.neTiennentPlus === null || ajoutes.length !== 1 || !ajoutes[0].startsWith(`releve-${an}-01-`)) constat('12r. le mouvement ajouté : l’écran ne dit pas le seul relevé de janvier qui ne tient plus')

  // 12d. Un relevé qui ne tient plus, en vrai, et ce que le cabinet peut y faire aujourd'hui (REL-BQ1-Q4 (A) : la réparation est
  // « un second temps ») : une recherche d'opérations exportée du site de la banque (LCL, sans soldes) reprend le prélèvement de
  // l'Urssaf du 12/01 sous un autre libellé ; le dédoublonnage par signature ne le reconnaît pas, il entre deux fois, et janvier ne
  // tient plus. Puis les gestes possibles : réimporter le relevé de janvier (l'écran ne laisse rien partir), « Ignorer » le doublon
  // (le geste de la fiche), puis le retrait que la carte « Un relevé ne tient plus » offre depuis le 20/12/2026 (REL-BQ1-Q10 (A),
  // `mouvementsEnTrop` sur les citations lues, puis `retirerLeMouvement`, la requête de l'écran, sous le chef). La voie de la base
  // (une suppression nue) ne se joue plus que si la carte n'offre rien.
  {
    const etat = () => {
      const l = lire()
      const ks = duCompte(l.controles).map(numeriques)
      const ls = montants(duCompte(l.lignes))
      const r = relevesQuiNeTiennentPlus([{ nom: null, lignes: ls, controles: ks }])
      const base = jouer([{ tag: 'couverture', corps: `r := (select couverture_du_releve('${DOSSIER}'))::text` }]).get('couverture')!
      return { lu: l, neTiennentPlus: r === null ? ['(muet)'] : r.map((x) => qui(x.controle)), mois: mois(base) }
    }
    const recherche: OperationDuFichier[] = [{ date: `${an}-01-12`, libelle: 'PRLV SEPA URSSAF REF 2026-01', montant: -412.3 }]
    const octetsRecherche = enWindows1252(`${recherche.map((o) => `12/01/${an}\t-412,3\tPrélèvement\t\t${o.libelle}`).join('\r\n')}\r\n`)
    await importer(`recherche-${an}-01-12.txt`, octetsRecherche, { operations: recherche, soldes: null }, null)
    const e1 = etat()
    console.log(`12d. le prélèvement repris sous un autre libellé : en base ${e1.mois.join(', ') || 'aucun mois'} ; à l’écran ne tiennent plus : ${e1.neTiennentPlus.join(', ') || 'aucun'}`)
    if (e1.mois.includes(`${an}-01-01`) || !e1.neTiennentPlus.some((n) => n.startsWith(`releve-${an}-01-`))) constat('12d. le doublon n’a pas défait janvier')
    // Remède 1 : réimporter le fichier de janvier, par la chaîne de l'écran.
    const rejeu = lireLeReleveCommeLOnglet(csvCaisseEpargne({ du: soldesJ.du, au: soldesJ.au, soldeDebut: soldesJ.debut, soldeFin: soldesJ.fin, operations: janvier }), {
      dossierId: DOSSIER, nom: `releve-${an}-01-repetition.csv`, lignes: e1.lu.lignes, controles: e1.lu.controles.map(numeriques), comptes: { etat: 'lus', comptes: e1.lu.comptes },
      choisi: null, regles: [], frontiere: `${ANNEE}-12-31`, aujourdhui: aujourdHuiAParis(),
    })
    console.log(`  remède 1, réimporter le relevé de janvier : ${rejeu.refus !== null ? `refusé (« ${rejeu.refus} »)` : `${rejeu.aInserer.length} ligne(s) à insérer, ${rejeu.doublons} déjà présente(s) — ${rejeu.aInserer.length === 0 ? 'le bouton ne part pas (« Aucune ligne exploitable »), le contrôle n’est pas réécrit : rien ne se répare' : 'des lignes partiraient'}`}`)
    const doublon = e1.lu.lignes.find((l) => l.source_fichier === `recherche-${an}-01-12.txt`)!
    // Remède 2 : « Ignorer » le doublon, le geste de la fiche d'un mouvement (sur un mouvement encore à traiter).
    brancherLaPoche(adresse!, CHEF)
    const { data: ignore, error: eIgn } = await poche.from('lignes_bancaires').update({ statut: 'ignoree', piece_id: null }).eq('id', doublon.id).eq('statut', 'non_rapprochee').select('id').maybeSingle()
    const e3 = etat()
    console.log(`  remède 2, « Ignorer » le doublon : ${eIgn ? `REFUSÉ (${eIgn.code} ${eIgn.message})` : ignore ? 'ignoré' : 'rien écrit'} ; en base ${e3.mois.join(', ') || 'aucun mois'} ; à l’écran ne tiennent plus : ${e3.neTiennentPlus.join(', ') || 'aucun'}`)
    // Remède 3 : la carte « Un relevé ne tient plus » (REL-BQ1-Q10 (A)) : le doublon offert, puis retiré par la requête de l'écran.
    const ks3 = duCompte(e3.lu.controles).map(numeriques)
    const ls3 = montants(duCompte(e3.lu.lignes))
    const releves3 = relevesQuiNeTiennentPlus([{ nom: null, lignes: ls3, controles: ks3 }]) ?? []
    const frontiere3 = `${ANNEE}-12-31`
    const sans3 = releves3.map((r) => mouvementsEnTrop(r, ls3, null, frontiere3, ks3))
    const citations3 = await lireLesCitations(DOSSIER, identifiantsACiter(sans3))
    const designe = releves3.map((r) => mouvementsEnTrop(r, ls3, citations3, frontiere3, ks3)).flatMap((r) => r.mouvements).find((m) => m.ligne.id === doublon.id)
    let rendu = false
    if (!designe) console.log('  remède 3, la carte « Un relevé ne tient plus » : le doublon n’y est pas désigné')
    else if (designe.refus !== null) console.log(`  remède 3, la carte « Un relevé ne tient plus » : le doublon désigné, retrait retenu (« ${designe.refus.slice(0, 160)} »)`)
    else {
      const refusRelu = refusDesCitations(doublon.id, await lireLesCitations(DOSSIER, [doublon.id]))
      brancherLaPoche(adresse!, CHEF)
      const { data, error } = refusRelu === null ? await retirerLeMouvement(DOSSIER, designe.ligne) : { data: null, error: null }
      const e4 = etat()
      rendu = e4.mois.includes(`${an}-01-01`)
      console.log(`  remède 3, la carte « Un relevé ne tient plus » : le doublon offert${designe.jumeau ? ' (jumeau désigné)' : ''} ; retrait ${refusRelu !== null ? `retenu à la relecture (« ${refusRelu.slice(0, 120)} »)` : error ? `REFUSÉ (${error.code} ${error.message})` : data ? 'accepté (requête de l’écran)' : 'aucune ligne retirée'} ; en base ${e4.mois.join(', ') || 'aucun mois'} ; à l’écran ne tiennent plus : ${e4.neTiennentPlus.join(', ') || 'aucun'}`)
    }
    if (!rendu) {
      constat('12d. la carte « Un relevé ne tient plus » ne rend pas janvier : le doublon reste (voir le remède 3)')
      // Le doublon retiré pour de bon (la voie de la base), que la validation de 2026 ne bute pas sur un mouvement en double.
      bilan('12d. le doublon retiré (le retrait de la carte, sous le chef)', jouer([{ tag: 'retrait', corps: `delete from lignes_bancaires where id = '${doublon.id}' returning id into r; if r is null then raise exception 'aucune ligne retirée'; end if` }]))
      const e4 = etat()
      console.log(`  après le retrait : en base ${e4.mois.join(', ') || 'aucun mois'} ; à l’écran ne tiennent plus : ${e4.neTiennentPlus.join(', ') || 'aucun'}`)
    }
  }

  // 12o. L'ANNÉE EN OFX ENCHAÎNÉS, ET LES JUMEAUX (24/12/2026). La suite de mars (12r) jusqu'au passage de l'année, onze fichiers OFX
  // de plus que l'outil compose — douze avec mars —, chacun lu, partagé, contrôlé et écrit comme l'onglet Banque le fait (BanqueTab.tsx,
  // `ofxAControler`, `ouvertureDeLOfx`, `sansLesOperationsDeLaJonction`, `partageDuFichier`, `refusDeLOuverture`, `controleDeLOfx` ;
  // fichiersDuPraticien.mts, `lireLeReleveCommeLOnglet`) :
  //   - avril part du 31/03, que mars (téléchargé le 31) n'a pas clos : enchaîné au matin, l'opération du 31/03 un double exact ;
  //   - mai, puis le même mois en CSV de la Caisse d'Épargne par-dessus (les libellés longs que l'OFX tronque à 32 caractères, un
  //     autre au libellé incompatible) : les jumeaux probables retenus, le possible importé ; mai ne tient plus, la carte le dit,
  //     le remède (lib/remedeDuReleve.ts) le désigne seul et `retirerLeMouvement` le retire ;
  //   - juin, d'abord sans une opération (le solde comptable la compte) : un relevé qui ne boucle pas, gardé et dit ; puis le fichier
  //     complet, sous le même nom, remplace son contrôle ;
  //   - septembre part du 31/08, qu'août a clos (téléchargé le 01/09) : enchaîné la veille au soir, l'opération du 31/08 sous un autre
  //     libellé ne s'importe pas (OFXV-Q1 (A)) ;
  //   - octobre téléchargé le 31 : novembre, qui part du 1er, ne s'enchaîne pas ; la question du solde d'ouverture, sans réponse, puis
  //     une faute de frappe (OFXV-Q3 (B) : l'import retenu), puis le bon solde ;
  //   - décembre en deux fichiers, puis janvier 2027 enchaîné sur le 31/12.
  // Après chaque import : la base a reçu ce que l'écran annonçait, le contrôle et sa convention, la couverture relue des deux côtés
  // (`couverture_du_releve`, lib/couvertureRelue.ts), et « Un relevé ne tient plus » muet quand tout enchaîne. Puis chaque mouvement
  // de 2026 affecté, pour que la Clôture et la validation qui suivent (12v) jugent la banque au relevé du 31/12 (VALID-BANQUE-Q1).
  // Sous une horloge d'après le 16/01/2027 seulement (le fichier de janvier est daté du 15) ; sauf `--sans-ofx`.
  if (args.includes('--sans-ofx')) console.log('12o. l’année en OFX enchaînés : non jouée (--sans-ofx)')
  else if (aujourdHuiAParis() < `${an + 1}-01-16`) console.log(`12o. l’année en OFX enchaînés : non jouée (le jour de Paris est le ${aujourdHuiAParis()} ; le fichier de janvier ${an + 1} est daté du 15)`)
  else {
    const ACCT = '00012345678'
    const frontiere = `${ANNEE}-12-31`
    const finDuMois = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)
    const sig = (o: { date: string; libelle: string; montant: number | string }) => `${o.date}|${o.libelle}|${Number(o.montant).toFixed(2)}`
    const enFrancais = (c: number) => (c / 100).toFixed(2).replace('.', ',')
    // Ce que la base porte déjà de la période sur le compte (12e et 12r en ont écrit) : le fichier de la banque le porte aussi.
    const dejaDans = (du: string, au: string) => duCompte(lire().lignes).filter((l) => l.date >= du && l.date <= au)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).map((l) => ({ date: l.date, libelle: l.libelle, montant: Number(l.montant) }))
    const soldeAu = (jour: string) => {
      // Le solde du soir de `jour` : le solde d'ouverture de 2026 (le dernier relevé contrôlé de 2025) et les mouvements du compte.
      const k25 = duCompte(lu0.controles).map(numeriques).sort((a, b) => (a.periode_fin ?? '').localeCompare(b.periode_fin ?? '')).at(-1)!
      return centimes(k25.solde_final) + duCompte(lire().lignes).filter((l) => l.date > k25.periode_fin! && l.date <= jour).reduce((t, l) => t + centimes(Number(l.montant)), 0)
    }
    const couvertureDeLaBase = () => {
      const c = jouer([{ tag: 'couverture', corps: `r := (select couverture_du_releve('${DOSSIER}'))::text` }]).get('couverture')!
      return c.ok ? c.retour.replace(/[{}]/g, '').split(',').filter((d) => d >= `${an}-01-01`) : [`REFUS ${c.refus}`]
    }
    const ecranDuCompte = () => {
      const l = lire()
      const ks = duCompte(l.controles).map(numeriques)
      const ls = montants(duCompte(l.lignes))
      return { l, ks, ls, neTiennentPlus: relevesQuiNeTiennentPlus([{ nom: null, lignes: ls, controles: ks }]) }
    }
    /** Les mois de 2026 et 2027 qui portent un mouvement du compte : ce que la base dit couvert quand rien n'est perdu. */
    const moisAvecMouvements = () => [...new Set(duCompte(lire().lignes).filter((l) => l.date >= `${an}-01-01`).map((l) => `${l.date.slice(0, 7)}-01`))].sort()
    let fichiers = 0
    // Un import comme le bouton « Importer » : la lecture, puis l'insertion, le contrôle et la fin d'identifiant par le PostgREST de
    // poche, sous le chef ; puis ce que la base a reçu, confronté à ce que l'écran annonçait (`entrent`, le contrôle, sa convention).
    const importerOfx = async (nom: string, octets: Uint8Array, attendu: {
      entrent: OperationDuFichier[]; doublons?: number; jonction?: number; jumeauxRetenus?: number
      controle: { du: string; au: string; coherent: boolean; convention: 'matin' | 'veille_au_soir' } | null
      refus?: RegExp; reponse?: { choix: 'saisi'; texte: string } | { choix: 'sans_controle' } | null
      neTiennentPlus?: string[]
    }) => {
      const lu = lire()
      const regles = JSON.parse(requete(`select coalesce(json_agg(r), '[]') from regles_affectation_bancaire r where dossier_id = '${DOSSIER}'`)) as RegleDeSens[]
      const lecture = lireLeReleveCommeLOnglet(octets, {
        dossierId: DOSSIER, nom, lignes: lu.lignes, controles: lu.controles.map(numeriques), comptes: { etat: 'lus', comptes: lu.comptes },
        choisi: null, regles, frontiere, aujourdhui: aujourdHuiAParis(), reponseOuverture: attendu.reponse ?? null,
      })
      if (lecture.refus !== null) {
        console.log(`  12o. « ${nom} » : l’écran retient l’import (« ${lecture.refus.slice(0, 220)} »)`)
        if (!attendu.refus || !attendu.refus.test(lecture.refus)) constat(`12o. « ${nom} » : l’écran le retient, sans que ce soit attendu (« ${lecture.refus.slice(0, 160)} »)`)
        return null
      }
      if (attendu.refus) constat(`12o. « ${nom} » : l’écran l’importe, un refus était attendu (${attendu.refus})`)
      fichiers++
      const avant = new Map<string, number>()
      for (const l of duCompte(lu.lignes).filter((x) => x.source_fichier === nom)) avant.set(sig(l), (avant.get(sig(l)) ?? 0) + 1)
      if (!await releveReluAvantLImport(`12o. « ${nom} »`, lu.lignes)) return null
      brancherLaPoche(adresse!, CHEF)
      const { error } = await poche.from('lignes_bancaires').insert(lecture.aInserer)
      const refusDuControle = error || lecture.controle === null ? null
        : await enregistrerControleReleve(DOSSIER, nom, lecture.controle, lecture.compteEcrit, lecture.conventionGardee)
      if (!error && lecture.finAPoser !== null && lecture.compteEcrit !== null) {
        await poche.from('comptes_bancaires').update({ fin_d_identifiant: lecture.finAPoser }).eq('id', lecture.compteEcrit).is('fin_d_identifiant', null).select('id').maybeSingle()
      }
      const e = ecranDuCompte()
      const recues = duCompte(e.l.lignes).filter((x) => x.source_fichier === nom).map(sig).filter((s) => { const n = avant.get(s) ?? 0; if (n > 0) { avant.set(s, n - 1); return false } return true }).sort()
      const annoncees = lecture.aInserer.map(sig).sort()
      const prevues = attendu.entrent.map(sig).sort()
      const k = e.ks.find((x) => x.source_fichier === nom)
      const ouv = lecture.ouverture
      const dit = ouv === null ? 'pas un OFX' : ouv.etat === 'par_l_enchainement' ? `enchaîné sur « ${ouv.precedent.fichier} » (${ouv.convention})` : ouv.etat
      console.log(`  12o. « ${nom} » (${lecture.format}) : ${dit} ; ${lecture.aInserer.length} entrent, ${lecture.doublons} double(s) exact(s), ${lecture.deLaJonction} du jour de jonction, `
        + `${lecture.jumeaux.length} jumeau(x) (${lecture.jumeaux.map((j) => `${j.nature}${j.importee ? ' importé' : ' retenu'}`).join(', ') || '—'})${error ? ` — REFUSÉES (${error.code} ${error.message})` : ''} ; `
        + `contrôle ${lecture.controle === null ? 'aucun' : `${lecture.controle.dateInitiale} → ${lecture.controle.dateFinale} ${lecture.controle.coherent ? 'cohérent' : `QUI NE BOUCLE PAS (écart ${lecture.controle.ecart})`}`}${refusDuControle ? ` REFUSÉ (${refusDuControle})` : ''} ; `
        + `en base : ${k ? `${k.periode_debut} → ${k.periode_fin}, ${k.coherent ? 'cohérent' : 'incohérent'}, ${k.convention_du_solde ?? 'sans convention'}` : 'aucun contrôle'}`)
      if (error) constat(`12o. « ${nom} » : les lignes refusées (${error.code} ${error.message})`)
      if (refusDuControle) constat(`12o. « ${nom} » : le contrôle refusé (${refusDuControle})`)
      if (JSON.stringify(recues) !== JSON.stringify(annoncees)) constat(`12o. « ${nom} » : la base n’a pas reçu ce que l’écran annonçait (reçues ${recues.join(', ')} ; annoncées ${annoncees.join(', ')})`)
      if (JSON.stringify(annoncees) !== JSON.stringify(prevues)) constat(`12o. « ${nom} » : l’écran n’annonce pas ce que le fichier doit faire entrer (annoncées ${annoncees.join(', ')} ; prévues ${prevues.join(', ')})`)
      if (attendu.doublons !== undefined && lecture.doublons !== attendu.doublons) constat(`12o. « ${nom} » : ${lecture.doublons} double(s) exact(s), ${attendu.doublons} attendu(s)`)
      if ((attendu.jonction ?? 0) !== lecture.deLaJonction) constat(`12o. « ${nom} » : ${lecture.deLaJonction} opération(s) du jour de jonction écartée(s), ${attendu.jonction ?? 0} attendue(s)`)
      if ((attendu.jumeauxRetenus ?? 0) !== lecture.jumeauxRetenus) constat(`12o. « ${nom} » : ${lecture.jumeauxRetenus} jumeau(x) retenu(s), ${attendu.jumeauxRetenus ?? 0} attendu(s)`)
      const a = attendu.controle
      if (a === null ? k !== undefined : !k || k.periode_debut !== a.du || k.periode_fin !== a.au || k.coherent !== a.coherent || k.convention_du_solde !== a.convention) {
        constat(`12o. « ${nom} » : le contrôle en base (${k ? `${k.periode_debut} → ${k.periode_fin}, ${k.coherent}, ${k.convention_du_solde}` : 'aucun'}) n’est pas celui attendu (${a ? `${a.du} → ${a.au}, ${a.coherent}, ${a.convention}` : 'aucun'})`)
      }
      // La couverture, des deux côtés : l'écran ne dit plus tenir que les relevés attendus ; la base ne retire que leurs mois.
      const dits = e.neTiennentPlus === null ? ['(muet : lecture partielle)'] : e.neTiennentPlus.map((r) => r.controle.source_fichier ?? r.controle.id)
      const attendus = attendu.neTiennentPlus ?? []
      const base = couvertureDeLaBase()
      const perdus = moisAvecMouvements().filter((m) => !base.includes(m))
      console.log(`        ne tiennent plus : ${dits.join(', ') || 'aucun'} ; la base retire de la couverture : ${perdus.join(', ') || 'aucun mois'}`)
      if (JSON.stringify([...dits].sort()) !== JSON.stringify([...attendus].sort())) constat(`12o. après « ${nom} » : l’écran dit ne plus tenir ${dits.join(', ') || 'aucun'}, attendu ${attendus.join(', ') || 'aucun'}`)
      if (attendus.length === 0 && perdus.length > 0) constat(`12o. après « ${nom} » : tout tient, et la base retire ${perdus.join(', ')} de la couverture`)
      if (attendus.length > 0 && perdus.length === 0) constat(`12o. après « ${nom} » : un relevé ne tient plus, et la base ne retire aucun mois`)
      return lecture
    }
    const nomDe = (m: string) => `releve-${m}-ofx-enchaine.ofx`
    const mensuel = (a: number, m: number, plus: OperationDuFichier[] = []): OperationDuFichier[] => {
      const mm = String(m).padStart(2, '0')
      return [
        { date: `${a}-${mm}-06`, libelle: `REMISE CHEQUES ${a % 100}${mm}06`, montant: 900 + m * 10.25 },
        { date: `${a}-${mm}-09`, libelle: 'PRLV LOYER CABINET', montant: -700 },
        { date: `${a}-${mm}-14`, libelle: `VIR SEPA HONORAIRES ${mm}`, montant: 312.4 + m },
        ...plus,
        { date: finDuMois(a, m), libelle: 'FRAIS TENUE DE COMPTE', montant: -12.5 },
      ]
    }
    const fichier = (du: string, au: string, serveur: string, nouvelles: OperationDuFichier[], soldeFin?: number) => {
      const operations = [...dejaDans(du, au), ...nouvelles].sort((x, y) => x.date.localeCompare(y.date))
      const fin = soldeFin ?? soldeAu(du) - dejaDans(du, du).reduce((t, o) => t + centimes(o.montant), 0) + operations.reduce((t, o) => t + centimes(o.montant), 0)
      return { octets: ofxSgml({ du, au, serveur, acctid: ACCT, soldeFin: fin / 100, operations }), operations, fin }
    }
    const mars31 = `${an}-03-31`
    // Avril, du 31/03 au 30/04, téléchargé le 02/05 : le 31/03 rejoué (mars l'a déjà, à l'octet), le 30/04 clos.
    const avril = mensuel(an, 4)
    const fAvril = fichier(mars31, `${an}-04-30`, `${an}-05-02`, avril)
    await importerOfx(nomDe(`${an}-04`), fAvril.octets, { entrent: avril, doublons: dejaDans(mars31, mars31).length + dejaDans(`${an}-04-01`, `${an}-04-30`).length, controle: { du: mars31, au: `${an}-04-30`, coherent: true, convention: 'matin' } })
    // Mai, en OFX (les libellés tronqués à 32 caractères, comme NAME), puis le même mois en CSV de la Caisse d'Épargne.
    const longs = { logiciel: 'PRLV SEPA ABONNEMENT LOGICIEL MEDICAL MENSUEL', cheques: `REMISE CHEQUES ${an % 100}0520` }
    const maiOfx = mensuel(an, 5, [
      { date: `${an}-05-12`, libelle: longs.logiciel.slice(0, 32), montant: -59.9 },
      { date: `${an}-05-18`, libelle: 'CB PHARMACIE DU CENTRE', montant: -23.4 },
      { date: `${an}-05-20`, libelle: longs.cheques, montant: 640 },
    ])
    const fMai = fichier(`${an}-05-01`, `${an}-05-31`, `${an}-06-01`, maiOfx)
    await importerOfx(nomDe(`${an}-05`), fMai.octets, { entrent: maiOfx, controle: { du: `${an}-05-01`, au: `${an}-05-31`, coherent: true, convention: 'matin' } })
    const maiCsv = fMai.operations.map((o) => (o.libelle === longs.logiciel.slice(0, 32) ? { ...o, libelle: longs.logiciel }
      : o.libelle === longs.cheques ? { ...o, libelle: `${longs.cheques} AGENCE 0042` }
        : o.libelle === 'CB PHARMACIE DU CENTRE' ? { ...o, libelle: 'PAIEMENT CB 1805 PHARMA' } : o))
    const pharmaCsv = maiCsv.find((o) => o.libelle === 'PAIEMENT CB 1805 PHARMA')!
    const nomCsvMai = `releve-${an}-05-caisse-epargne.csv`
    const reMai = await importerOfx(nomCsvMai, csvCaisseEpargne({ du: `${an}-05-01`, au: `${an}-05-31`, soldeDebut: soldeAu(`${an}-04-30`) / 100, soldeFin: fMai.fin / 100, operations: maiCsv }), {
      entrent: [pharmaCsv], jumeauxRetenus: 2, controle: { du: `${an}-05-01`, au: `${an}-05-31`, coherent: true, convention: 'matin' },
      neTiennentPlus: [nomDe(`${an}-05`), nomCsvMai],
    })
    if (reMai) {
      const probables = reMai.jumeaux.filter((j) => j.nature === 'probable' && !j.importee).map((j) => j.operation.libelle).sort()
      const possibles = reMai.jumeaux.filter((j) => j.nature === 'possible' && j.importee).map((j) => `${j.operation.libelle} (${j.raison})`)
      console.log(`  12o. les jumeaux du CSV de mai : probables retenus ${probables.join(' | ') || 'aucun'} ; possibles importés ${possibles.join(' | ') || 'aucun'}`)
      if (JSON.stringify(probables) !== JSON.stringify([longs.logiciel, `${longs.cheques} AGENCE 0042`].sort())) constat('12o. le CSV de mai : les deux libellés longs ne sont pas retenus comme jumeaux probables')
    }
    // Le remède de la carte « Un relevé ne tient plus » (REL-BQ1-Q10 (A), REMEDE-Q2 (A)) : les mouvements que le module désigne et dont
    // il offre le retrait, sur les citations lues ; le retrait par la requête de l'écran, les citations relues juste avant.
    {
      const e = ecranDuCompte()
      const releves = e.neTiennentPlus ?? []
      const sans = releves.map((r) => mouvementsEnTrop(r, e.ls, null, frontiere, e.ks))
      const citations = await lireLesCitations(DOSSIER, identifiantsACiter(sans))
      const designes = releves.map((r) => mouvementsEnTrop(r, e.ls, citations, frontiere, e.ks)).flatMap((r) => r.mouvements.map((m) => ({ r, m })))
      const offerts = designes.filter((x) => x.m.refus === null)
      console.log(`  12o. la carte « Un relevé ne tient plus » : ${designes.length} mouvement(s) désigné(s), ${offerts.length} offert(s) (${offerts.map((x) => `${x.m.ligne.date} ${x.m.ligne.libelle} ${x.m.ligne.montant} de « ${x.m.ligne.source_fichier} », depuis « ${x.r.releve.controle.source_fichier} »${x.m.jumeau ? `, jumeau « ${x.m.jumeau.libelle} »` : ''}`).join(' ; ') || '—'})`)
      if (offerts.length !== 1 || offerts[0].m.ligne.libelle !== pharmaCsv.libelle) constat('12o. le remède n’offre pas le seul doublon du CSV de mai')
      for (const { m } of offerts.slice(0, 1)) {
        const refus = refusDesCitations(m.ligne.id, await lireLesCitations(DOSSIER, [m.ligne.id]))
        brancherLaPoche(adresse!, CHEF)
        const { data, error } = refus === null ? await retirerLeMouvement(DOSSIER, m.ligne) : { data: null, error: null }
        const apres = ecranDuCompte()
        const perdus = moisAvecMouvements().filter((x) => !couvertureDeLaBase().includes(x))
        console.log(`  12o. le retrait : ${refus ?? (error ? `REFUSÉ (${error.code} ${error.message})` : data ? 'accepté' : 'aucune ligne retirée')} ; ne tiennent plus : ${(apres.neTiennentPlus ?? []).map((r) => r.controle.source_fichier).join(', ') || 'aucun'} ; la base retire : ${perdus.join(', ') || 'aucun mois'}`)
        if (!data || (apres.neTiennentPlus ?? ['?']).length > 0 || perdus.length > 0) constat('12o. le retrait du doublon de mai ne fait pas tenir mai')
      }
    }
    // Juin, d'abord sans l'achat du 18 (le solde comptable le compte) : le relevé ne boucle pas, gardé comme tel ; puis le fichier
    // complet, sous le même nom, que l'écran juge sans lui-même (`ouvertureDeLOfx` écarte le contrôle du même fichier).
    const juin = mensuel(an, 6, [{ date: `${an}-06-18`, libelle: 'CB FOURNITURES BUREAU', montant: -45.9 }])
    const fJuin = fichier(`${an}-06-01`, `${an}-06-30`, `${an}-07-01`, juin)
    const juinIncomplet = juin.filter((o) => o.libelle !== 'CB FOURNITURES BUREAU')
    await importerOfx(nomDe(`${an}-06`), ofxSgml({ du: `${an}-06-01`, au: `${an}-06-30`, serveur: `${an}-07-01`, acctid: ACCT, soldeFin: fJuin.fin / 100, operations: fJuin.operations.filter((o) => o.libelle !== 'CB FOURNITURES BUREAU') }),
      { entrent: juinIncomplet, controle: { du: `${an}-06-01`, au: `${an}-06-30`, coherent: false, convention: 'matin' } })
    const luJuin = lire()
    const ecranJuin = ecranDeValidation(an, [ANNEE], luJuin, await citationsDe(luJuin, [ANNEE]))
    const incoherent = ecranJuin.etat.prealables.find((p) => p.id === 'releve-incoherent')
    console.log(`  12o. la Clôture de ${an} sous juin incomplet : ${incoherent ? `« ${incoherent.message} » (${incoherent.bloquant ? 'bloquant' : 'non bloquant'})` : 'aucun relevé incohérent dit'}`)
    if (!incoherent?.bloquant) constat('12o. juin incomplet : la Clôture ne retient pas la validation')
    await importerOfx(nomDe(`${an}-06`), fJuin.octets, { entrent: juin.filter((o) => o.libelle === 'CB FOURNITURES BUREAU'), controle: { du: `${an}-06-01`, au: `${an}-06-30`, coherent: true, convention: 'matin' } })
    // Juillet et août, téléchargés après la fin du mois : clos.
    for (const [m, serveur] of [[7, `${an}-08-03`], [8, `${an}-09-01`]] as const) {
      const ops = mensuel(an, m, m === 8 ? [{ date: `${an}-08-31`, libelle: 'CB PARKING GARE SNCF PARIS NORD', montant: -6 }] : [])
      const mm = String(m).padStart(2, '0')
      await importerOfx(nomDe(`${an}-${mm}`), fichier(`${an}-${mm}-01`, finDuMois(an, m), serveur, ops).octets, { entrent: ops, controle: { du: `${an}-${mm}-01`, au: finDuMois(an, m), coherent: true, convention: 'matin' } })
    }
    // Septembre part du 31/08, qu'août a clos : la veille au soir ; le parking du 31/08 sous un autre libellé (une autre banque, un
    // autre export) n'entre pas, et août tient encore.
    const septembre = mensuel(an, 9)
    const aout31 = `${an}-08-31`
    const fSept = fichier(aout31, `${an}-09-30`, `${an}-10-01`, septembre)
    const octetsSept = ofxSgml({ du: aout31, au: `${an}-09-30`, serveur: `${an}-10-01`, acctid: ACCT, soldeFin: fSept.fin / 100,
      operations: fSept.operations.map((o) => (o.date === aout31 && o.libelle === 'CB PARKING GARE SNCF PARIS NORD' ? { ...o, libelle: 'CARTE 3108 PARKING GARE' } : o)) })
    await importerOfx(nomDe(`${an}-09`), octetsSept, { entrent: septembre, jonction: dejaDans(aout31, aout31).length, controle: { du: aout31, au: `${an}-09-30`, coherent: true, convention: 'veille_au_soir' } })
    // Octobre, téléchargé le 31 : son contrôle s'arrête au 30 ; novembre, qui part du 1er, ne s'enchaîne sur rien.
    const octobre = mensuel(an, 10)
    const fOct = fichier(`${an}-10-01`, `${an}-10-31`, `${an}-10-31`, octobre)
    await importerOfx(nomDe(`${an}-10`), fOct.octets, { entrent: octobre, controle: { du: `${an}-10-01`, au: `${an}-10-30`, coherent: true, convention: 'matin' } })
    const novembre = mensuel(an, 11)
    const fNov = fichier(`${an}-11-01`, `${an}-11-30`, `${an}-12-01`, novembre)
    await importerOfx(nomDe(`${an}-11`), fNov.octets, { entrent: novembre, controle: null, refus: /saisissez-le, ou importez le relevé sans contrôle/ })
    await importerOfx(nomDe(`${an}-11`), fNov.octets, { entrent: novembre, controle: null, refus: /ne boucle pas \(écart de 100,00/, reponse: { choix: 'saisi', texte: enFrancais(fOct.fin + 10000) } })
    await importerOfx(nomDe(`${an}-11`), fNov.octets, { entrent: novembre, controle: { du: `${an}-11-01`, au: `${an}-11-30`, coherent: true, convention: 'matin' }, reponse: { choix: 'saisi', texte: enFrancais(fOct.fin) } })
    // Le 31/10 reste hors de tout contrôle : octobre, téléchargé de nouveau le 02/11 (tout y est déjà), se refuse avant toute écriture
    // — un fichier où rien n'entre ne garde pas de contrôle (`refusDeLaPart`), même quand il couvrirait le jour qui manque.
    await importerOfx(`releve-${an}-10-retelecharge.ofx`, fichier(`${an}-10-01`, `${an}-10-31`, `${an}-11-02`, []).octets, { entrent: [], controle: null, refus: /rien n’entre/ })
    // Décembre en deux fichiers (le 15 téléchargé le 16, puis la fin du mois le 2 janvier), puis janvier, téléchargé le 16.
    const dec1 = [{ date: `${an}-12-04`, libelle: 'REMISE CHEQUES 261204', montant: 455.5 }, { date: `${an}-12-09`, libelle: 'PRLV LOYER CABINET', montant: -700 }]
    await importerOfx(`releve-${an}-12-a-ofx-enchaine.ofx`, fichier(`${an}-12-01`, `${an}-12-15`, `${an}-12-16`, dec1).octets, { entrent: dec1, controle: { du: `${an}-12-01`, au: `${an}-12-15`, coherent: true, convention: 'matin' } })
    const dec2 = [{ date: `${an}-12-22`, libelle: 'VIR SEPA HONORAIRES 12', montant: 324.4 }, { date: `${an}-12-31`, libelle: 'FRAIS TENUE DE COMPTE', montant: -12.5 }]
    await importerOfx(`releve-${an}-12-b-ofx-enchaine.ofx`, fichier(`${an}-12-16`, `${an}-12-31`, `${an + 1}-01-02`, dec2).octets, { entrent: dec2, controle: { du: `${an}-12-16`, au: `${an}-12-31`, coherent: true, convention: 'matin' } })
    // Les prélèvements de janvier de l'Urssaf et de la CARPIMKO : les gestes de janvier (12j) les rapprochent des échéances que leurs
    // avis créent ; rien de 2026 ne les lit.
    const janvier27 = [{ date: `${an + 1}-01-06`, libelle: 'REMISE CHEQUES 270106', montant: 512 }, { date: `${an + 1}-01-09`, libelle: 'PRLV LOYER CABINET', montant: -700 },
      { date: PRELEVEMENTS_DE_JANVIER.urssaf.date, libelle: 'PRLV SEPA URSSAF COTISATIONS', montant: PRELEVEMENTS_DE_JANVIER.urssaf.montant },
      { date: PRELEVEMENTS_DE_JANVIER.carpimko.date, libelle: 'PRLV SEPA CARPIMKO', montant: PRELEVEMENTS_DE_JANVIER.carpimko.montant }]
    await importerOfx(nomDe(`${an + 1}-01`), fichier(`${an + 1}-01-01`, `${an + 1}-01-15`, `${an + 1}-01-16`, janvier27).octets, { entrent: janvier27, controle: { du: `${an + 1}-01-01`, au: `${an + 1}-01-15`, coherent: true, convention: 'matin' } })
    // Le relevé de l'année, de bout en bout : les jours couverts par des relevés qui tiennent, du 01/01 au 15/01 de l'année suivante.
    const fin = ecranDuCompte()
    const jours = periodesCouvertes(fin.ks, fin.ls).filter((p) => p.fin >= `${an}-01-01`).map((p) => `${p.debut}..${p.fin}`)
    const solde31 = soldeAu(`${an}-12-31`)
    const k31 = fin.ks.find((k) => k.periode_fin === `${an}-12-31`)
    console.log(`12o. ${fichiers} fichier(s) importé(s) ; à l’écran, jours couverts : ${jours.join(', ')} ; le solde du 31/12 : relevé ${k31 ? k31.solde_final : 'aucun'}, mouvements ${solde31 / 100}`)
    if (!k31 || centimes(k31.solde_final) !== solde31) constat('12o. le relevé contrôlé du 31/12 ne retrouve pas les mouvements du compte')
    if (jours.length !== 2 || !jours[0].endsWith(`${an}-10-30`) || jours[1] !== `${an}-11-01..${an + 1}-01-15`) constat(`12o. les jours couverts ne sont pas ceux attendus (seul le 31/10 manque) : ${jours.join(', ')}`)
    // Ce que « Mon année » et l'alerte du chiffre d'affaires en font (`moisRecusDuReleve`, un mois couvert jusqu'à sa fin) : octobre,
    // téléchargé le 31 et suivi d'un fichier qui part du 1er, ne l'est jamais — la base, qui ne juge que la présence des mouvements,
    // le dit couvert (OFXJOUR-Q1, au cabinet).
    const recu = moisRecusDuReleve([{ compte: fin.l.comptes.find((c) => c.id === COMPTE_BANCAIRE) ?? null, lignes: fin.ls, controles: fin.ks }])
    const nonRecus = Array.from({ length: 12 }, (_, i) => `${an}-${String(i + 1).padStart(2, '0')}`).filter((m) => !recu(m))
    const dansLaBase = couvertureDeLaBase()
    console.log(`12o. les mois de ${an} non reçus par « Mon année » et l’alerte du chiffre d’affaires : ${nonRecus.join(', ') || 'aucun'} ; la base dit couverts : ${dansLaBase.filter((m) => nonRecus.includes(m.slice(0, 7))).join(', ') || 'aucun d’eux'}`)
    if (JSON.stringify(nonRecus) !== JSON.stringify([`${an}-10`])) constat(`12o. les mois non reçus ne sont pas octobre seul : ${nonRecus.join(', ') || 'aucun'}`)
    // Chaque mouvement de 2026 venu de ces fichiers, affecté comme la fiche d'un mouvement l'affecte : la recette, le loyer, les frais.
    const l12 = lire()
    const recette = l12.categories.find((c) => c.id === RECETTES.id)!
    const loyer = l12.categories.find((k) => k.code === 'loyer')!
    const frais = l12.categories.find((c) => c.dossier_id === null && c.code === 'frais_bancaires')!
    const aAffecter = duCompte(l12.lignes).filter((l) => l.date >= `${an}-03-31` && l.date <= `${an}-12-31` && l.statut === 'non_rapprochee' && l.categorie_id === null && l.piece_id === null && /ofx-enchaine|caisse-epargne/.test(l.source_fichier ?? ''))
    bilan('12o. les mouvements de l’année en OFX affectés', jouer(aAffecter.map((l) => {
      const ligne = { ...l, montant: Number(l.montant) }
      const cat = ligne.montant > 0 ? recette : ligne.libelle === 'PRLV LOYER CABINET' ? loyer : frais
      return { tag: `${l.date} ${l.libelle} ${l.montant}`, corps: `perform affecter_mouvement_bancaire('${l.id}', '${cat.id}', ${js(ecritureDuMouvement(ligne, cat.compte_comptable!, null, PLAN))}, null)` }
    })))
  }

  // 12p. UN SECOND COMPTE AU 512 PROPRE QUI PAIE DES PIÈCES (VALID-RAPP-Q3, la préparée 76 ; 25/12/2026). Le compte créé par la
  // fiche « Comptes bancaires » (`jugerLaCreation`, son 512 propre depuis l'exercice ouvert), son relevé de l'année importé par
  // l'onglet (un CSV de la Caisse d'Épargne, le compte choisi au sélecteur), l'apport de l'exploitant classé en virement personnel,
  // les frais affectés, trois achats rapprochés (le troisième payé en deux fois) ; « Générer » relu avant d'écrire, d'un seul envoi
  // comme l'écran : la ligne de banque de chaque paiement au 512 du compte du mouvement — sans la 76 la garde la refuse (23514), et
  // l'envoi entier avec elle. Puis le second paiement « Associé » après la génération (`synchroniserContrepartieBanque`), la pièce
  // « Régénérée » ; un rapprochement annulé comme l'écran l'annule (`retirerContrepartieBanque`), puis rétabli et regénéré. La
  // Clôture, la validation de 2026 (le filet de la n° 75), le FEC, le contrôleur, l'ouverture de 2027 par compte et la restauration
  // (13) suivent avec lui.
  if (args.includes('--second-compte')) {
    const lp = lire()
    const exercicesP: ExercicesValidesLus = { etat: 'lus', annees: lp.exercices.map((e) => e.annee) }
    const rolesP = comptesDesRolesDuPlan(PLAN)
    const proposee = { ...saisieNeuve(lp.comptes, rolesP, exercicesP), libelle: 'Compte secondaire', ouvertLe: `${an}-01-02` }
    const jugement = jugerLaCreation(proposee, lp.comptes, rolesP, exercicesP)
    if (jugement.ligne === null) constat(`12p. l’écran refuse le second compte : ${jugement.refus}`)
    else {
      const cols = Object.keys(jugement.ligne).join(', ')
      const cree = jouer([{ tag: 'compte', corps: `insert into comptes_bancaires (dossier_id, ${cols}) select '${DOSSIER}', ${cols} from json_populate_record(null::comptes_bancaires, ${js(jugement.ligne)}::json) returning id into r` }])
      bilan(`12p. le second compte (${jugement.ligne.compte}, propre depuis ${jugement.ligne.compte_propre_depuis})`, cree)
      const SECOND = cree.get('compte')!.retour
      const BANQUE_B = jugement.ligne.compte!
      const PIECES_B = [1, 2, 3].map((n) => `${RUN}-0000-4000-8076-00000000000${n}`)
      const [P1, P2, P3] = PIECES_B
      // L'apport du jour de l'ouverture : le fichier prouve sa convention (le matin, `conventionALImport`) ; sans opération ce jour-là,
      // rien ne la prouverait (aucun relevé du compte avant lui) et l'écran poserait la question.
      const opsB: OperationDuFichier[] = [
        { date: `${an}-01-02`, libelle: 'VIR APPORT EXPLOITANT SECOND', montant: 1500 },
        { date: `${an}-02-12`, libelle: 'CB FOURNITURES SECOND', montant: -240 },
        { date: `${an}-05-22`, libelle: 'PRLV ABONNEMENT SECOND', montant: -89.9 },
        { date: `${an}-07-04`, libelle: 'VIR FOURNISSEUR DEUX FOIS 1', montant: -150 },
        { date: `${an}-08-04`, libelle: 'VIR FOURNISSEUR DEUX FOIS 2', montant: -150 },
        { date: `${an}-12-31`, libelle: 'FRAIS TENUE COMPTE SECOND', montant: -4.5 },
      ]
      // 12q (25/12/2026, la chasse aux frères de VALID-RAPP-Q3) : chaque autre chemin du relevé sur ce compte — l'encaissement d'une
      // facture source, une échéance de cotisation, un paiement de l'assurance maladie associé, une remise ventilée, un règlement
      // groupé, une échéance d'emprunt, un compte de bilan, un retrait pour la caisse, un prélèvement rejeté puis repris, le
      // remboursement d'une note de frais de l'exploitant —, au même relevé de l'année.
      const factureB = requete(`select coalesce(json_agg(x), '[]') from (select f.id, f.numero, f.montant_ttc, (select array_agg(distinct l.taux_tva) from facture_lignes l where l.facture_id = f.id) as taux from factures_emises f where f.dossier_id = '${DOSSIER}' and f.statut = 'validee' and f.source_de_la_vente and f.montant_ttc > 0 and not exists (select 1 from encaissements_factures e where e.facture_id = f.id) order by f.date_emission, f.id limit 1) x`)
      const [aEncaisser] = JSON.parse(factureB) as { id: string; numero: string; montant_ttc: number; taux: number[] }[]
      const empruntB = lp.emprunts[0] ?? null
      const echeanceB = empruntB === null ? null : genererEcheancier(empruntB).find((x) => x.date >= `${an}-09-01` && x.date <= `${an}-09-30`) ?? null
      const opsC: OperationDuFichier[] = [
        ...(aEncaisser ? [{ date: `${an}-02-20`, libelle: 'VIR CLIENT FACTURE SECOND', montant: Number(aEncaisser.montant_ttc) }] : []),
        { date: `${an}-03-12`, libelle: 'PRLV URSSAF SECOND', montant: -300 },
        { date: `${an}-04-10`, libelle: 'VIR CPAM SECOND', montant: 45 },
        { date: `${an}-04-15`, libelle: 'REMISE CB SECOND', montant: 196 },
        { date: `${an}-06-10`, libelle: 'PRLV GROUPE DEUX PIECES SECOND', montant: -130 },
        ...(echeanceB ? [{ date: `${an}-09-16`, libelle: 'PRLV ECHEANCE PRET SECOND', montant: -Math.round(echeanceB.mensualite * 100) / 100 }] : []),
        { date: `${an}-10-02`, libelle: 'VIR DEPOT GARANTIE SECOND', montant: -200 },
        { date: `${an}-10-20`, libelle: 'RETRAIT ESPECES SECOND', montant: -100 },
        { date: `${an}-11-05`, libelle: 'PRLV ASSURANCE SECOND', montant: -60 },
        { date: `${an}-11-12`, libelle: 'REJET PRLV ASSURANCE SECOND', montant: 60 },
        { date: `${an}-11-20`, libelle: 'PRLV ASSURANCE SECOND REPRIS', montant: -60 },
        { date: `${an}-11-25`, libelle: 'VIR REMBOURSEMENT NOTE SECOND', montant: -45 },
      ]
      const opsDuFichier = [...opsB, ...opsC].sort((a, b) => a.date.localeCompare(b.date))
      const finB = opsDuFichier.reduce((s, o) => s + centimes(o.montant), 0) / 100
      const imB = await importer(`releve-${an}-second-compte.csv`, csvCaisseEpargne({ du: `${an}-01-02`, au: `${an}-12-31`, soldeDebut: 0, soldeFin: finB, operations: opsDuFichier }),
        { operations: opsDuFichier, soldes: { du: `${an}-01-02`, au: `${an}-12-31`, debut: 0, fin: finB } }, SECOND)
      const achats = CATEGORIES.find((k) => k.code === 'achats_fournisseurs')!
      const autre = CATEGORIES.find((k) => k.code === 'autre')!
      const frais = CATEGORIES.find((k) => k.code === 'frais_bancaires')!
      const piecesB = [
        { id: P1, date: `${an}-02-10`, tiers: 'Fournitures du second compte', ttc: 240, categorie: achats.id },
        { id: P2, date: `${an}-05-20`, tiers: 'Abonnement du second compte', ttc: 89.9, categorie: autre.id },
        { id: P3, date: `${an}-07-01`, tiers: 'Fournisseur payé en deux fois', ttc: 300, categorie: achats.id },
      ]
      bilan('12p. les trois achats du second compte', jouer(piecesB.map((p) => ({
        tag: p.id, corps: `insert into pieces (id, dossier_id, uploaded_by, source, storage_path, nom_fichier, date_piece, tiers, montant_ttc, categorie_id, type_piece, statut) values ('${p.id}', '${DOSSIER}', '${CHEF}', 'upload', '${DOSSIER}/${p.id}.pdf', '${p.id.slice(-4)}.pdf', '${p.date}', '${p.tiers}', ${p.ttc}, '${p.categorie}', 'achat', 'validee')`,
      }))))
      // Les mouvements du second compte, chacun par SA fonction, composés sous le plan du mouvement (`planDuMouvement`, MCB5).
      const lB = lire()
      const banquesB = moteurs(lB).banques
      const duSecond = lB.lignes.filter((l) => l.compte_bancaire_id === SECOND).map((l) => ({ ...l, montant: Number(l.montant) }))
      const mouvement = (libelle: string) => duSecond.find((l) => l.libelle === libelle) ?? null
      const planB = (l: LigneBancaire) => { const p = planDuMouvement(PLAN, l, banquesB); if ('refus' in p) throw new Error(p.refus); return p.plan }
      const modeleB = (l: LigneBancaire) => { const m = modeleDuMouvement(MODELE, l, banquesB); if ('refus' in m) throw new Error(m.refus); return m.modele }
      const [apport, m1, m2, m3a, m3b, fraisB] = opsB.map((o) => mouvement(o.libelle))
      if ([apport, m1, m2, m3a, m3b, fraisB].some((l) => l === null)) constat(`12p. le relevé du second compte n’est pas en base (${imB.lecture ? 'importé' : 'refusé'})`)
      else {
        const rapprocher = (l: LigneBancaire, piece: string) => ({ tag: `rapprochement ${l.libelle}`, corps: `update lignes_bancaires set statut = 'rapprochee', piece_id = '${piece}' where id = '${l.id}' and statut = 'non_rapprochee' returning id into r; if r is null then raise exception 'aucune ligne rapprochée'; end if` })
        bilan('12p. le relevé du second compte classé', jouer([
          { tag: 'apport', corps: `perform classer_virement_personnel('${apport!.id}', ${js(ecritureDuVirementPersonnel(apport!, modeleB(apport!)))})` },
          { tag: 'frais', corps: `perform affecter_mouvement_bancaire('${fraisB!.id}', '${frais.id}', ${js(ecritureDuMouvement(fraisB!, frais.compte_comptable!, null, planB(fraisB!)))}, null)` },
          rapprocher(m1!, P1), rapprocher(m2!, P2), rapprocher(m3a!, P3),
        ]))
        // « Générer », relu avant d'écrire, d'un seul envoi : les trois pièces (la troisième pour son premier paiement).
        const mG = moteurs(lire())
        const deB = mG.generation.lignes.filter((l) => l.piece_id !== null && PIECES_B.includes(l.piece_id))
        const autres = mG.generation.lignes.length - deB.length
        const auB = deB.filter((l) => l.compte === BANQUE_B).length
        console.log(`12p. « Générer » compose ${deB.length} ligne(s) des pièces du second compte, dont ${auB} au ${BANQUE_B} (${autres} d’autres pièces)`)
        if (auB !== 3) constat(`12p. la génération ne compose pas une ligne au ${BANQUE_B} par paiement du second compte (${auB} au lieu de 3)`)
        const genere = await generationRelueAvantDEcrire('12p. « Générer »', mG.generation.pieces)
          ? jouer([{ tag: 'génération', corps: `insert into ecritures_brouillon (${colonnes(deB)}) select ${colonnes(deB)} from json_populate_recordset(null::ecritures_brouillon, ${js(deB)}::json)` }]).get('génération')!
          : null
        console.log(`12p. « Générer » les pièces du second compte : ${genere === null ? 'non joué (relecture)' : genere.ok ? 'ACCEPTÉ' : `REFUSÉ (« ${genere.refus.slice(0, 300)} »)`}`)
        // Le second paiement de la troisième pièce, « Associé » après la génération comme la fiche d'un mouvement l'associe : le
        // rapprochement (joué aussi quand la génération est refusée : aucun mouvement ne reste à traiter, et la validation atteint le
        // filet de la n° 75), puis la contrepartie de CE mouvement (`synchroniserContrepartieBanque`), au 512 du second compte, sans
        // redate (un autre paiement la date déjà) ; la pièce « à régénérer », puis « Régénérée » : retirée, puis écrite pour ses deux
        // paiements.
        bilan('12p. le second paiement de la troisième pièce rapproché', jouer([rapprocher(m3b!, P3)]))
        if (genere !== null && !genere.ok) constat(`12p. « Générer » les pièces du second compte est refusé (${genere.refus.slice(0, 160)})`)
        else if (genere !== null) {
          brancherLaPoche(adresse!, CHEF)
          const pieceP3 = lire().pieces.find((p) => p.id === P3)!
          try { await synchroniserContrepartieBanque(DOSSIER, pieceP3, { id: m3b!.id, date: m3b!.date, montant: m3b!.montant, compte_bancaire_id: SECOND }, MODELE, moteurs(lire()).banques) } catch (err) { constat(`12p. synchroniserContrepartieBanque : ${JSON.stringify(err).slice(0, 200)}`) }
          const contrepartie = lire().brouillon.filter((e) => e.piece_id === P3 && e.ligne_bancaire_id === m3b!.id)
          console.log(`  12p. la contrepartie du second paiement : ${contrepartie.map((e) => `${e.compte} ${e.sens} ${e.montant}`).join(', ') || 'AUCUNE'}`)
          if (contrepartie.length !== 1 || contrepartie[0].compte !== BANQUE_B) constat(`12p. la contrepartie du second paiement n’est pas une ligne au ${BANQUE_B}`)
          bilan('12p. « Régénérer » la troisième pièce : retirée', jouer([{ tag: 'retrait', corps: `delete from ecritures_brouillon where piece_id = '${P3}' and dossier_id = '${DOSSIER}'` }]))
          const reP3 = moteurs(lire()).generation.lignes.filter((l) => l.piece_id === P3)
          bilan('12p. « Régénérer » la troisième pièce : écrite', jouer(reP3.length === 0 ? [] : [{ tag: 'écriture', corps: `insert into ecritures_brouillon (${colonnes(reP3)}) select ${colonnes(reP3)} from json_populate_recordset(null::ecritures_brouillon, ${js(reP3)}::json)` }]))
          // Le rapprochement de la première pièce annulé comme l'écran l'annule (GEN-Q3), puis rétabli et regénéré.
          const avantP1 = lire().brouillon.filter((e) => e.piece_id === P1).map((e) => `${e.compte} ${e.sens === 'debit' ? 'D' : 'C'} ${Number(e.montant).toFixed(2)}`).sort().join(', ')
          brancherLaPoche(adresse!, CHEF)
          const { data: remis, error: eRemis } = await retenirLaVersionLue(
            poche.from('lignes_bancaires').update({ statut: 'non_rapprochee', piece_id: null, prelevement_personnel: false }).eq('id', m1!.id),
            { statut: 'rapprochee', piece_id: P1 }, ['statut', 'piece_id'],
          ).select('id').maybeSingle()
          if (eRemis || !remis) constat(`12p. l’annulation du rapprochement de la première pièce : ${eRemis ? `${eRemis.code} ${eRemis.message}` : 'aucune ligne'}`)
          else {
            try { await retirerContrepartieBanque(m1!.id, P1, lire().pieces.find((p) => p.id === P1) ?? null, MODELE, moteurs(lire()).banques) } catch (err) { constat(`12p. retirerContrepartieBanque : ${JSON.stringify(err).slice(0, 200)}`) }
            const restent = lire().brouillon.filter((e) => e.piece_id === P1).length
            console.log(`  12p. la première pièce dont le rapprochement est annulé : ${restent} ligne(s) au brouillon (0 attendue)`)
            if (restent !== 0) constat(`12p. la première pièce, que plus aucun paiement ne règle, garde ${restent} ligne(s)`)
            bilan('12p. le rapprochement de la première pièce rétabli', jouer([rapprocher(m1!, P1)]))
            const mR = moteurs(lire())
            const deP1 = mR.generation.lignes.filter((l) => l.piece_id === P1)
            if (await generationRelueAvantDEcrire('12p. « Générer » de nouveau', mR.generation.pieces)) bilan('12p. « Générer » de nouveau la première pièce', jouer(deP1.length === 0 ? [] : [{
              tag: 'génération', corps: `insert into ecritures_brouillon (${colonnes(deP1)}) select ${colonnes(deP1)} from json_populate_recordset(null::ecritures_brouillon, ${js(deP1)}::json)`,
            }]))
            const apresP1 = lire().brouillon.filter((e) => e.piece_id === P1).map((e) => `${e.compte} ${e.sens === 'debit' ? 'D' : 'C'} ${Number(e.montant).toFixed(2)}`).sort().join(', ')
            if (apresP1 !== avantP1) constat(`12p. la première pièce regénérée ne retrouve pas ses lignes (${apresP1} au lieu de ${avantP1})`)
          }
        }

        // 12q. LES AUTRES CHEMINS DU RELEVÉ SUR LE SECOND COMPTE (25/12/2026, la chasse aux frères de VALID-RAPP-Q3) : chacun par SA
        // fonction, composé sous le plan du mouvement (`planDuMouvement`, MCB5), comme l'écran ; puis « Générer » les quatre pièces.
        {
          const recettes = CATEGORIES.find((k) => k.code === 'ventes_prestations')!
          // Les catégories de l'année tirée seules (src/test/repetitionTiree.ts) : le loyer prélevé puis rejeté, la note « Autre ».
          const assurance = CATEGORIES.find((k) => k.code === 'loyer')!
          const notes = CATEGORIES.find((k) => k.code === 'autre')!
          const PIECES_C = [1, 2, 3, 4].map((n) => `${RUN}-0000-4000-8077-00000000000${n}`)
          const [P5, P6, P7, P8] = PIECES_C
          const COT_B = `${RUN}-0000-4000-8077-000000000011`
          const piecesC = [
            { id: P5, date: `${an}-06-05`, tiers: 'Premier fournisseur du règlement groupé', ttc: 80, categorie: achats.id, type: 'achat' },
            { id: P6, date: `${an}-06-06`, tiers: 'Second fournisseur du règlement groupé', ttc: 50, categorie: autre.id, type: 'achat' },
            { id: P7, date: `${an}-11-01`, tiers: 'Assureur prélevé puis rejeté', ttc: 60, categorie: assurance.id, type: 'achat' },
            { id: P8, date: `${an}-11-20`, tiers: 'Note de frais de l’exploitant', ttc: 45, categorie: notes.id, type: 'note_frais' },
          ]
          bilan('12q. les quatre pièces du second compte', jouer(piecesC.map((p) => ({
            tag: p.id, corps: `insert into pieces (id, dossier_id, uploaded_by, source, storage_path, nom_fichier, date_piece, tiers, montant_ttc, categorie_id, type_piece, statut) values ('${p.id}', '${DOSSIER}', '${CHEF}', 'upload', '${DOSSIER}/${p.id}.pdf', '${p.id.slice(-4)}.pdf', '${p.date}', '${p.tiers}', ${p.ttc}, '${p.categorie}', '${p.type}', 'validee')`,
          }))))
          // L'encaissement d'une facture source sur un crédit du second compte, le mouvement classé par ses encaissements, puis
          // « Écrire » les ventes facturées (la composition reçoit les banques, `ecriture_attendue_vente_facturee` la vérifie).
          const enc = mouvement('VIR CLIENT FACTURE SECOND')
          if (!aEncaisser || !enc) constat('12q. aucune facture source à encaisser sur le second compte')
          else if (aEncaisser.taux.length !== 1) constat(`12q. la facture ${aEncaisser.numero} porte plusieurs taux : non jouée`)
          else {
            bilan(`12q. l’encaissement de la facture source ${aEncaisser.numero} sur le second compte, et son classement`, jouer([
              { tag: 'encaissement', corps: `r := (select enregistrer_encaissement('${DOSSIER}', '${aEncaisser.id}', '${enc.date}', ${enc.montant}, 'virement', '${enc.id}', ${js([{ taux: Number(aEncaisser.taux[0] ?? 0), montant: enc.montant }])}))::text` },
              { tag: 'classement', corps: `perform classer_mouvement_par_encaissements('${DOSSIER}', '${enc.id}')` },
            ]))
            const lv = lire()
            const mv = moteurs(lv)
            const etats = etatsDesVentesFacturees({ sources: mv.sourcesEcritures, brouillon: lv.brouillon, mode: MODELE.mode, plan: PLAN, banques: mv.banques, anneesValidees: lv.exercices.map((e) => e.annee), ventesParLesFactures: true })
            if (etats.etat !== 'lus') constat(`12q. les états des ventes facturées ne se calculent pas : ${JSON.stringify(etats).slice(0, 200)}`)
            else {
              const aEcrire = etats.sources.filter((x) => x.geste === 'ecrire' || x.geste === 'reecrire')
              bilan(`12q. « Écrire » les ventes facturées (${aEcrire.length} source(s))`, jouer(aEcrire.map((x, i) => {
                const g = argumentsDuGeste(x, etats.contexte)
                if (g.fonction !== 'ecrire_vente_facturee') throw new Error('geste inattendu')
                return { tag: `source ${i} ${g.args.p_source}`, corps: `perform ecrire_vente_facturee('${g.args.p_dossier_id}', '${g.args.p_source}', '${g.args.p_source_id}', ${js(g.args.p_lignes)})` }
              })))
              const deLaVente = lire().brouillon.filter((e) => e.ligne_bancaire_id === enc.id)
              console.log(`  12q. l’écriture de l’encaissement : ${deLaVente.map((e) => `${e.compte} ${e.sens === 'debit' ? 'D' : 'C'} ${Number(e.montant).toFixed(2)}`).sort().join(' + ') || 'AUCUNE'}`)
              if (!deLaVente.some((e) => e.compte === BANQUE_B)) constat(`12q. l’écriture de l’encaissement n’a pas de ligne au ${BANQUE_B}`)
            }
          }
          // Une échéance de cotisation (la n° 59 la juge à la validation), puis un paiement de l'assurance maladie associé au crédit.
          const urssafB = mouvement('PRLV URSSAF SECOND')!
          const modeleCotB = annee.cotisations[0]
          bilan('12q. l’échéance de cotisation rapprochée sur le second compte', jouer([
            { tag: 'échéance', corps: `insert into cotisations_declarees (id, dossier_id, echeance, montant_appele, montant_verse, montant_csg_crds, montant_autres_impots, previsionnel, organisme, annee_payee, nature) values ('${COT_B}', '${DOSSIER}', '${an}-03-10', 300, 300, 60, 0, false, ${lit(modeleCotB.organisme ?? null)}, ${an}, ${lit(modeleCotB.nature ?? null)})` },
            { tag: 'rapprochement', corps: `perform rapprocher_cotisation('${urssafB.id}', '${COT_B}', ${js(ecritureDeLaCotisation(urssafB, { montant_csg_crds: 60, montant_autres_impots: 0 }, MODELE.mode, planB(urssafB)))})` },
          ]))
          const cpam = mouvement('VIR CPAM SECOND')!
          const modeleAm = annee.paiementsAm[0]
          if (!modeleAm) constat('12q. aucun paiement de l’assurance maladie à prendre pour modèle')
          else {
            const importB = { version: 1, paiements: [{ date_journee_comptable: `${an}-04-09`, regime: modeleAm.regime, caisse: modeleAm.caisse,
              organisme_complementaire: modeleAm.organisme_complementaire, part: modeleAm.part, montant_centimes: 4500, regularisations_centimes: 0, nombre_de_factures: 2 }], rejets: null }
            bilan('12q. un paiement de l’assurance maladie importé', jouer([{ tag: 'import', corps: `r := (select (importer_paiements_assurance_maladie('${DOSSIER}', ${js(importB)})).id)::text` }]))
            const pid = requete(`select id from paiements_assurance_maladie where dossier_id = '${DOSSIER}' and date_journee_comptable = '${an}-04-09' and montant_centimes = 4500 limit 1`)
            bilan('12q. le paiement associé au crédit du second compte, puis le crédit affecté', jouer([
              { tag: 'association', corps: `perform associer_paiements_assurance_maladie('${DOSSIER}', array['${pid}']::uuid[], array['${cpam.id}']::uuid[])` },
              { tag: 'affectation', corps: `perform affecter_mouvement_bancaire('${cpam.id}', '${recettes.id}', ${js(ecritureDuMouvement(cpam, recettes.compte_comptable!, null, planB(cpam)))}, null)` },
            ]))
          }
          // La remise ventilée (la recette et la commission retenue), le règlement groupé de deux pièces, l'échéance d'emprunt, le
          // dépôt de garantie au 275000, le retrait pour la caisse.
          const remise = mouvement('REMISE CB SECOND')!
          const partsV: PartSaisie[] = [
            { categorie_id: recettes.id, part_personnelle: false, montant: 200, taux_tva: null },
            { categorie_id: frais.id, part_personnelle: false, montant: -4, taux_tva: null },
          ]
          const ecritureV = ecritureDeLaVentilation(remise, partsV, CATEGORIES, modeleB(remise), false)
          if (ecritureV === null) constat('12q. la ventilation de la remise ne se compose pas')
          else bilan('12q. la remise ventilée sur le second compte', jouer([{ tag: 'ventilation', corps: `perform ventiler_mouvement_bancaire('${remise.id}', ${js(partsV)}, ${js(ecritureV)})` }]))
          const groupe = mouvement('PRLV GROUPE DEUX PIECES SECOND')!
          bilan('12q. le règlement groupé de deux pièces sur le second compte', jouer([{ tag: 'règlement', corps: `perform regler_pieces_par_mouvement('${groupe.id}', ${js([{ piece_id: P5, montant: -80 }, { piece_id: P6, montant: -50 }])})` }]))
          const pret = mouvement('PRLV ECHEANCE PRET SECOND')
          if (!pret || !echeanceB || !empruntB) constat('12q. aucune échéance d’emprunt de septembre à rapprocher sur le second compte')
          else {
            const d = { echeance: echeanceB.numero, interets: Math.round(echeanceB.interets * 100) / 100, assurance: 0 }
            bilan(`12q. l’échéance n° ${d.echeance} de l’emprunt rapprochée sur le second compte`, jouer([{ tag: 'échéance', corps: `perform rapprocher_echeance_emprunt('${pret.id}', '${empruntB.id}', ${d.echeance}, ${d.interets}, ${d.assurance}, ${js(ecritureDeLEcheance(pret, d, planB(pret)))})` }]))
          }
          const depot = mouvement('VIR DEPOT GARANTIE SECOND')!
          const retrait = mouvement('RETRAIT ESPECES SECOND')!
          bilan('12q. le dépôt de garantie au 275000 et le retrait pour la caisse, sur le second compte', jouer([
            { tag: 'dépôt', corps: `perform ecrire_mouvement_compte_bilan('${depot.id}', '275000', ${js(ecritureDuCompteDeBilan(depot, '275000', planB(depot)))})` },
            { tag: 'caisse', corps: `perform ecrire_mouvement_compte_bilan('${retrait.id}', '${PLAN.caisse}', ${js(ecritureDuCompteDeBilan(retrait, PLAN.caisse, planB(retrait)))})` },
          ]))
          // Le prélèvement rejeté puis repris, les trois mouvements rapprochés de la même pièce (`rejetAccepte`), et le remboursement
          // de la note de frais de l'exploitant en virement personnel (NDF-Q1).
          const [prlv, rejet, repris] = ['PRLV ASSURANCE SECOND', 'REJET PRLV ASSURANCE SECOND', 'PRLV ASSURANCE SECOND REPRIS'].map((x) => mouvement(x)!)
          const ndf = mouvement('VIR REMBOURSEMENT NOTE SECOND')!
          bilan('12q. le prélèvement, son rejet et sa reprise rapprochés ; la note remboursée en virement personnel', jouer([
            rapprocher(prlv, P7), rapprocher(rejet, P7), rapprocher(repris, P7),
            { tag: 'remboursement', corps: `perform classer_virement_personnel('${ndf.id}', ${js(ecritureDuVirementPersonnel(ndf, modeleB(ndf)))})` },
          ]))
          // « Générer », relu avant d'écrire, d'un seul envoi : les quatre pièces.
          const mq = moteurs(lire())
          const deC = mq.generation.lignes.filter((l) => l.piece_id !== null && PIECES_C.includes(l.piece_id))
          const auBC = deC.filter((l) => l.compte === BANQUE_B).length
          console.log(`12q. « Générer » compose ${deC.length} ligne(s) des quatre pièces, dont ${auBC} au ${BANQUE_B} : ${deC.map((e) => `${e.compte} ${e.sens === 'debit' ? 'D' : 'C'} ${Number(e.montant).toFixed(2)}`).join(', ')}`)
          const genC = deC.length > 0 && await generationRelueAvantDEcrire('12q. « Générer »', mq.generation.pieces)
            ? jouer([{ tag: 'génération', corps: `insert into ecritures_brouillon (${colonnes(deC)}) select ${colonnes(deC)} from json_populate_recordset(null::ecritures_brouillon, ${js(deC)}::json)` }]).get('génération')!
            : null
          console.log(`12q. « Générer » les quatre pièces : ${genC === null ? 'non joué' : genC.ok ? 'ACCEPTÉ' : `REFUSÉ (« ${genC.refus.slice(0, 300)} »)`}`)
          if (genC === null || !genC.ok) constat('12q. « Générer » les quatre pièces du second compte n’est pas accepté')
          const lr = lire()
          const sansEcriture = lr.lignes.filter((l) => l.compte_bancaire_id === SECOND && !lr.brouillon.some((e) => e.ligne_bancaire_id === l.id))
          if (sansEcriture.length > 0) constat(`12q. ${sansEcriture.length} mouvement(s) du second compte sans écriture : ${sansEcriture.map((l) => l.libelle).join(', ')}`)
        }
        // Ce que la base porte au 512 du second compte, contre son relevé du 31/12.
        const lF = lire()
        const auSecond = lF.brouillon.filter((e) => e.compte === BANQUE_B && e.date >= `${an}-01-01` && e.date <= `${an}-12-31`)
        const soldeB = auSecond.reduce((s, e) => s + (e.sens === 'debit' ? 1 : -1) * centimes(Number(e.montant)), 0) / 100
        const kB = lF.controles.find((k) => k.compte_bancaire_id === SECOND && k.periode_fin === `${an}-12-31`)
        console.log(`12p. le ${BANQUE_B} : ${auSecond.length} ligne(s), dont ${auSecond.filter((e) => e.piece_id !== null).length} de pièce ; solde ${soldeB} ; relevé du 31/12 ${kB ? kB.solde_final : 'aucun'} ; `
          + `pièces du second compte au brouillon : ${PIECES_B.map((p) => lF.brouillon.filter((e) => e.piece_id === p).map((e) => `${e.compte} ${e.sens === 'debit' ? 'D' : 'C'} ${Number(e.montant).toFixed(2)}`).sort().join(' + ') || '—').join(' | ')}`)
        if (!kB || centimes(Number(kB.solde_final)) !== centimes(soldeB)) constat(`12p. le ${BANQUE_B} ne retrouve pas le relevé du 31/12 du second compte`)
        // 12q. Le bilan de l'exercice (le 512 du second compte dans les disponibilités) et la preuve de révision de chaque 512.
        {
          const lb = lire()
          const reportes = lb.soldesReportes as unknown as SoldeReporte[]
          const b = bilanDeLExercice({
            exercice: an, ecritures: lb.brouillon, categories: lb.categories, reprise: lb.aNouveaux, reportes, anneesValidees: lb.exercices.map((e) => e.annee),
            pieces: lb.pieces, modele: MODELE, aujourdHui: `${an + 1}-01-20`, inventaire: { etat: 'sans_objet' },
          })
          if (b.etat !== 'etabli') constat(`12q. le bilan de ${an} ne s’établit pas (${b.motif})`)
          else {
            const dispo = b.actif.find((r) => r.id === 'disponibilites')
            const part = dispo?.contributions.find((c) => c.compte === BANQUE_B)
            const solde = b.soldes.find((x) => x.compte === BANQUE_B)?.centimes ?? null
            console.log(`12q. le bilan de ${an} : écart ${b.ecart} ; disponibilités ${dispo?.brut ?? '—'} (${dispo?.contributions.map((c) => `${c.compte} ${c.centimes}`).join(', ') ?? '—'}) ; le ${BANQUE_B} au solde ${solde}`)
            if (b.ecart !== 0 || !part || part.centimes !== solde) constat(`12q. le bilan de ${an} ne porte pas le ${BANQUE_B} à son solde dans les disponibilités`)
          }
          const donnees: DonneesDesPreuves = {
            annee: an, anneeCourante: an + 1, modele: MODELE, assujettiTva: false, periodiciteTva: 'mensuelle', ecritures: lb.brouillon, reprise: lb.aNouveaux,
            reportes, exercicesValides: lb.exercices, verificationPrecedent: null, lignes: lb.lignes, controlesReleves: lb.controles,
            comptesBancaires: { etat: 'lus', comptes: lb.comptes }, pieces: lb.pieces, documents: [], immobilisations: lb.immobilisations, natures: lb.natures,
            emprunts: lb.emprunts, declarationsTva: [], inventaire: { etat: 'sans_objet' }, ecrituresLibres: lb.ecrituresLibres,
            sorties: { etat: 'lues', sorties: lb.sorties }, caisse: { etat: 'sans_objet' },
          }
          for (const compte of [PLAN.banque, BANQUE_B]) {
            const soldeC = b.etat === 'etabli' ? (b.soldes.find((x) => x.compte === compte)?.centimes ?? 0) : 0
            const preuve = preuveDuCompte(compte, soldeC, donnees)
            console.log(`12q. la preuve de révision du ${compte} au 31/12/${an} : ${preuve.type}, ${preuve.verdict} (solde ${soldeC}, attendu ${preuve.attenduCentimes}) — ${preuve.resume.slice(0, 160)}`)
            if (preuve.type !== 'releve' || preuve.verdict !== 'concorde') constat(`12q. la preuve de révision du ${compte} ne concorde pas`)
          }
        }
      }
    }
  }

  // 12s. LE PARCOURS DU CABINET QUE LA RÉPÉTITION NE JOUAIT PAS (`--tout-le-parcours`, parcoursEnBase.mts) : la ventilation, le
  // règlement groupé, le prélèvement rejeté puis repris, la part des repas, le mode de règlement, deux échéances réunies et
  // modifiées, la caisse d'un mois et ses corrections, « Générer » — sur l'exercice ouvert, avant sa Clôture et sa validation.
  let suiteDuParcours: SuiteDuParcours | null = null
  if (args.includes('--tout-le-parcours')) {
    suiteDuParcours = await jouerLeParcours({
      an, dossier: DOSSIER, chef: CHEF, run: RUN, adresse: adresse!, compteBancaire: COMPTE_BANCAIRE, plan: PLAN, modele: MODELE,
      lire, moteurs: (l) => moteurs(l as Lu), jouer: (g) => jouer(g), bilan, constat, requete,
      generer: async (etape, pieces) => {
        const m = moteurs(lire())
        const lignes = m.generation.lignes.filter((l) => l.piece_id !== null && pieces.includes(l.piece_id))
        if (!(await generationRelueAvantDEcrire(etape, m.generation.pieces))) return null
        return jouer(lignes.length === 0 ? [] : [{ tag: 'génération', corps: `insert into ecritures_brouillon (${colonnes(lignes)}) select ${colonnes(lignes)} from json_populate_recordset(null::ecritures_brouillon, ${js(lignes)}::json)` }])
      },
    })
  }

  // 12u. CE QU'UN RETRAIT LAISSE DERRIÈRE LUI (`--tout-le-parcours`, sauf `--sans-retraits`, retraitsEnBase.mts) : chaque geste que 12s
  // ne défaisait pas, fait puis défait par l'écran, et le dossier revenu EXACTEMENT à l'état d'avant (tables, balance, Clôture).
  if (args.includes('--tout-le-parcours') && !args.includes('--sans-retraits')) {
    const generer = async (etape: string, pieces: readonly string[]) => {
      const m = moteurs(lire())
      const lignes = m.generation.lignes.filter((l) => l.piece_id !== null && pieces.includes(l.piece_id))
      if (!(await generationRelueAvantDEcrire(etape, m.generation.pieces))) return null
      return jouer(lignes.length === 0 ? [] : [{ tag: 'génération', corps: `insert into ecritures_brouillon (${colonnes(lignes)}) select ${colonnes(lignes)} from json_populate_recordset(null::ecritures_brouillon, ${js(lignes)}::json)` }])
    }
    await jouerLesRetraits({
      an, dossier: DOSSIER, chef: CHEF, run: RUN, adresse: adresse!, compteBancaire: COMPTE_BANCAIRE, plan: PLAN, modele: MODELE,
      lire, moteurs: (l) => moteurs(l as Lu), jouer: (g) => jouer(g), bilan, constat, requete, generer,
      cloture: async () => {
        const l = lire()
        const e = ecranDeValidation(an, [ANNEE], l, await citationsDe(l, [ANNEE]))
        return `${e.etat.validable ? 'validable' : 'NON validable'} ; préalables ${e.etat.prealables.map((p) => `${p.bloquant ? '!' : ''}${p.id}`).sort().join(', ') || 'aucun'} ; `
          + `concordance ${e.concordance.ecarts.map((x) => `${x.libelle} ${x.motif} ${x.declaration}/${x.ecritures}`).join(' | ') || 'sans écart'} ; `
          + ['AA', 'AB', 'AC', 'AD', 'AG', 'BA', 'BB', 'BC', 'BD', 'BE', 'BF', 'BG', 'BH', 'BJ', 'BK', 'BM', 'BN', 'BP', 'BR', 'BS', 'BT', 'BU', 'BV', 'BW', 'CB', 'CC', 'CH', 'CK', 'CP', 'CR'].map((k) => `${k} ${e.valeurs.get(k) ?? 0}`).join(' ')
      },
    })
  }

  // 12k. LES COTISATIONS ET LES IMMOBILISATIONS (`--cotisations-et-biens`, cotisationsEtBiensEnBase.mts) : l'avis choisi ligne par ligne,
  // la prévisionnelle remplacée, la réunion, les modifications, les rapprochements, le compte personnel, la régularisation, l'échéance
  // payée en janvier ; le bien acquis, le bien repris, les dotations, la cession, la mise au rebut, la location aux frais réels ; la
  // 2035 recalculée à la main ; chaque geste défait puis refait ; et, après 12v, les retraits tentés sur l'exercice figé.
  let suiteDesBiens: SuiteDesCotisationsEtBiens | null = null
  if (args.includes('--cotisations-et-biens')) {
    suiteDesBiens = await jouerLesCotisationsEtBiens({
      an, dossier: DOSSIER, chef: CHEF, run: RUN, adresse: adresse!, compteBancaire: COMPTE_BANCAIRE, ouverture: OUVERTURE,
      plan: PLAN_DES_SORTIES, modele: MODELE_DES_SORTIES, lire, banques: (l) => moteurs(l as Lu).banques,
      ecran: async (l, valides) => ecranDeValidation(an, valides, l as Lu, await citationsDe(l as Lu, valides)),
      jouer: (g) => jouer(g), bilan, constat, requete,
      generer: async (etape, pieces) => {
        const m = moteurs(lire())
        const lignes = m.generation.lignes.filter((l) => l.piece_id !== null && pieces.includes(l.piece_id))
        if (!(await generationRelueAvantDEcrire(etape, m.generation.pieces))) return null
        return jouer(lignes.length === 0 ? [] : [{ tag: 'génération', corps: `insert into ecritures_brouillon (${colonnes(lignes)}) select ${colonnes(lignes)} from json_populate_recordset(null::ecritures_brouillon, ${js(lignes)}::json)` }])
      },
    })
  }

  // La Clôture de 2026 : la 2035 compte la part professionnelle seule et la CFP en BS, la concordance avec les écritures tient.
  const lu8 = lire()
  const e26 = ecranDeValidation(an, [ANNEE], lu8, await citationsDe(lu8, [ANNEE]))
  const ecartsDe = (c: typeof e26.concordance) => c.ecarts.map((e) => `${e.libelle} ${e.date ?? ''} (${e.motif} : 2035 ${e.declaration}, écritures ${e.ecritures})`)
  const cases = (ks: string[]) => ks.map((k) => `${k} ${e26.valeurs.get(k) ?? 0}`).join(', ')
  console.log(`12r. la Clôture de ${an} : ${cases(['BJ', 'BK', 'BS', 'BT', 'BM', 'BR', 'CP', 'CR'])} ; ${e26.etat.validable ? 'validable' : 'NON validable'} ; `
    + `${e26.etat.prealables.map((p) => `${p.bloquant ? '[bloquant] ' : ''}${p.id}`).join(', ') || 'aucun préalable'}`)
  for (const p of e26.etat.prealables.filter((x) => x.bloquant)) console.log(`    [bloquant] ${p.id} : ${p.message.slice(0, 300)}`)
  console.log(`  les écarts de la concordance de ${an} avant les gestes de 12r : ${ecartsDe(e26Avant.concordance).join(' | ') || 'aucun'} ; après : ${ecartsDe(e26.concordance).join(' | ') || 'aucun'}`)
  if (e26.etat.prealables.some((p) => /^(concordance|desynchronisees|ecritures-a-generer|ecritures-desequilibrees|cotisations-sans-ecriture|exclusions-2035)$/.test(p.id))) constat(`12r. la concordance de ${an} ne tient pas : ${e26.etat.prealables.map((p) => p.id).join(', ')}`)

  // 12v. La validation de 2026 elle-même, la demande composée par la Clôture comme pour 2025 (10), puis son FEC relu des colonnes
  // figées (l'ouverture par les soldes reportés, comme l'onglet Écritures la passe : `ouvertureDeLExercice`), jugé par le contrôleur
  // indépendant, et l'ouverture de 2027 contre la clôture de 2026. La base refuse un exercice qui n'est pas clos (`now()` à Paris) :
  // à jouer sous une horloge de 2027 (le serveur et l'outil sous `faketime`, voir HISTORIQUE.md) ; avant, l'étape se dit et se saute.
  if (aujourdHuiAParis() <= `${an}-12-31`) console.log(`12v. la validation de ${an} : non jouée (le jour de Paris est le ${aujourdHuiAParis()}, l’exercice n’est pas clos)`)
  else {
    const fin26 = `${an}-12-31`
    const l9 = lire()
    const e9 = ecranDeValidation(an, [ANNEE], l9, await citationsDe(l9, [ANNEE]))
    const ouverture26 = ouvertureDeLExercice(l9.aNouveaux, l9.soldesReportes as unknown as SoldeReporte[], an)
    const numerotation26 = e9.etat.numerotation
      ?? numeroterFec(l9.brouillon.filter((e) => e.date >= `${an}-01-01` && e.date <= fin26), e9.m.validees, l9.categories, ouverture26, MODELE, l9.lignes, e9.m.composition.ecritures, e9.m.operationsDeCaisse, champsDuFec(l9, e9.m), l9.ecrituresLibres)
    const fec26 = formaterFec(numerotation26, new Map(), MODELE.mode)
    const demande26 = demandeDeValidation(numerotation26, instantane2035(e9.declaration, e9.valeurs, arrondirPourFormulaire(e9.valeurs, an), entete))
    const v26 = jouer([{ tag: 'valider_exercice', corps: `perform valider_exercice('${DOSSIER}', ${an}, ${js(demande26.p_lignes)}, ${js(demande26.p_a_nouveaux)}, ${js(demande26.p_declaration)})` }]).get('valider_exercice')!
    console.log(`12v. valider_exercice(${an}) : ${v26.ok ? 'ACCEPTÉ' : `REFUSÉ (« ${v26.refus} »)`} ; l’écran disait ${e9.etat.validable ? 'validable' : 'NON validable'} (${e9.etat.prealables.filter((p) => p.bloquant).map((p) => p.id).join(', ') || 'aucun bloquant'}) ; ${demande26.p_lignes.length} ligne(s) demandée(s)`)
    if (e9.etat.validable !== v26.ok) constat(`12v. DISCORDANCE pour ${an} : l’écran dit ${e9.etat.validable ? 'validable' : 'non validable'}, la base ${v26.ok ? 'valide' : `refuse (« ${v26.refus} »)`}`)
    if (v26.ok) {
      bilan(`12v. verifier_exercice_valide(${an})`, jouer([{ tag: 'empreinte', corps: `r := (select verifier_exercice_valide('${DOSSIER}', ${an}))::text; if r <> 'true' then raise exception 'empreinte : %', r; end if` }]))
      const l10 = lire()
      const ex = l10.exercices.find((e) => e.annee === an)!
      const relu = fecValideRelu(an)
      console.log(`  le FEC de ${an} relu des colonnes figées contre le FEC composé avant : ${comparerFec(relu, fec26, true)}`)
      suiteDuParcours?.juger(relu)
      await suiteDesBiens?.apresLaValidation()
      const controle = controlerLeFec(new TextEncoder().encode(relu), { exercice: an })
      console.log(`  le contrôleur indépendant : ${controle.lignes.length} lignes, ${controle.ecritures} écritures, ${controle.vingtDeux ? '22' : '18'} champs, ${controle.fautes.length} faute(s)${controle.fautes.length ? ` (${controle.fautes.slice(0, 5).join(' | ')})` : ''}`)
      if (controle.fautes.length > 0) constat(`12v. le contrôleur indépendant trouve ${controle.fautes.length} faute(s) au FEC de ${an}`)
      const instantane = lireInstantane2035(ex.declaration)
      // Les entrées du contre-calcul de cet exercice (outils/fec/contreCalcul2035.mjs), comme pour 2025 (10, 11).
      if (SORTIES) {
        writeFileSync(`${SORTIES}/fec-relu-${an}.txt`, relu)
        writeFileSync(`${SORTIES}/faits-${an}.json`, JSON.stringify(faitsDuContreCalcul(l10, an)))
        if (instantane) writeFileSync(`${SORTIES}/cases-validees-${an}.json`, JSON.stringify({ cases: instantane.cases, arrondies: instantane.formulaire }))
      }
      if (instantane !== null) {
        const face = confronterA2035(controle, instantane.cases, null)
        console.log(`  confronté à la 2035 validée de ${an} : recettes ${face.recettes}, charges ${face.charges} + BV ${face.bv}, résultat ${face.resultat}`)
      } else constat(`12v. l’instantané validé de la 2035 de ${an} ne se relit pas`)
      // L'ouverture de 2027 : les soldes reportés au 01/01/2027 contre la clôture de 2026 (l'ouverture de 2026 et ses écritures).
      const signe = (s: { sens: string; montant: number | string }) => (s.sens === 'debit' ? 1 : -1) * Math.round(Number(s.montant) * 100)
      const cloture = new Map<string, number>()
      for (const s of ouverture26) cloture.set(s.compte, (cloture.get(s.compte) ?? 0) + signe(s))
      for (const e of l10.brouillon.filter((x) => x.date >= `${an}-01-01` && x.date <= fin26)) cloture.set(e.compte, (cloture.get(e.compte) ?? 0) + signe(e))
      const ouverture27 = new Map<string, number>()
      for (const s of l10.soldesReportes.filter((x) => x.date >= `${an + 1}-01-01`)) ouverture27.set(s.compte, (ouverture27.get(s.compte) ?? 0) + signe(s))
      const groupe = (c: string) => (/^(10|6|7)/.test(c) ? 'capitaux' : c)
      const parGroupe = (m: Map<string, number>) => { const g = new Map<string, number>(); for (const [c, v] of m) if (v !== 0) g.set(groupe(c), (g.get(groupe(c)) ?? 0) + v); return g }
      const gc = parGroupe(cloture)
      const go = parGroupe(ouverture27)
      const ecarts = [...new Set([...gc.keys(), ...go.keys()])].filter((c) => (gc.get(c) ?? 0) !== (go.get(c) ?? 0))
      console.log(`12v. l’ouverture de ${an + 1} : ${ouverture27.size} compte(s) reporté(s) ; 512 clôture ${(cloture.get(PLAN.banque) ?? 0) / 100} / ouverture ${(ouverture27.get(PLAN.banque) ?? 0) / 100} ; `
        + `écarts : ${ecarts.length ? ecarts.map((c) => `${c} ${(gc.get(c) ?? 0) / 100} → ${(go.get(c) ?? 0) / 100}`).join(', ') : 'aucun'}`)
      if (ecarts.length > 0) constat(`12v. l’ouverture de ${an + 1} n’est pas la clôture de ${an} : ${ecarts.join(', ')}`)
      const lu27 = lire()
      const e27 = ecranDeValidation(an + 1, [ANNEE, an], lu27, await citationsDe(lu27, [ANNEE, an]))
      console.log(`  l’écran de ${an + 1} (rien n’y est encore écrit) : ${e27.etat.prealables.filter((p) => p.bloquant).map((p) => `${p.id} (${p.message.slice(0, 160)})`).join(' | ') || 'aucun bloquant'} ; écarts de la concordance : ${ecartsDe(e27.concordance).join(' | ') || 'aucun'}`)

      // 12j. Les gestes de janvier (gestesDeJanvier.mts) : l'import en lot, le dépôt du praticien, l'échéancier tiré d'un avis, sur
      // l'exercice ouvert ; puis l'exercice validé relu, qui n'a pas bougé, et l'écran de 2027 qui compte ce qu'ils ont écrit.
      if (args.includes('--sans-janvier') || args.includes('--sans-ofx')) console.log('12j. les gestes de janvier : non joués')
      else {
        const valide26 = requete(`select md5(row_to_json(x)::text) from exercices_valides x where dossier_id = '${DOSSIER}' and annee = ${an}`)
        await jouerLesGestesDeJanvier({
          adresse: adresse!, dossier: DOSSIER, chef: CHEF, run: RUN, an: an + 1, requete, constat, plan: PLAN, mode: MODELE.mode,
          prelevements: PRELEVEMENTS_DE_JANVIER,
        })
        if (requete(`select md5(row_to_json(x)::text) from exercices_valides x where dossier_id = '${DOSSIER}' and annee = ${an}`) !== valide26) constat(`12j. l’exercice validé de ${an} a changé`)
        if (v26.ok && requete(`select verifier_exercice_valide('${DOSSIER}', ${an})::text`) !== 'true') constat(`12j. l’empreinte de l’exercice validé de ${an} ne se vérifie plus`)
        const lu27j = lire()
        const e27j = ecranDeValidation(an + 1, [ANNEE, an], lu27j, await citationsDe(lu27j, [ANNEE, an]))
        console.log(`  l’écran de ${an + 1} après eux : ${e27j.etat.prealables.map((p) => `${p.bloquant ? '[bloquant] ' : ''}${p.id}`).join(', ') || 'aucun préalable'} ; BT ${e27j.valeurs.get('BT') ?? 0}, BK ${e27j.valeurs.get('BK') ?? 0}`)
        if (e27j.etat.prealables.some((p) => /^(cotisations-sans-ecriture|desynchronisees|ecritures-desequilibrees)$/.test(p.id))) constat(`12j. l’écran de ${an + 1} dit les cotisations de janvier mal écrites`)
      }
    }
  }
}

// ── 13. La sauvegarde du dossier validé, sa suppression par le chef, puis sa restauration par le super-administrateur ──
// LE DÉPART DU CLIENT (ligne 44, INAL5, `depart_du_client`, 291), comme le cabinet le fait : la garde de la suppression
// (`garder_depart_du_dossier`) refuse la ligne d'un dossier qui porte un exercice validé sans paquet d'archive téléchargé à son
// empreinte — sauf au super-administrateur, qu'elle laisse passer sans rien lire : une suppression par lui ne prouverait rien du
// paquet. Le cabinet remet le paquet (le bouton « Paquet d'archive » de l'onglet Écritures enregistre le téléchargement par
// `enregistrerLePaquetTelecharge`), puis supprime le dossier depuis l'onglet Informations (`supprimerDossierDefinitivement`, sous la
// session de son chef) ; la restauration est au super-administrateur (RestaurationCard). L'outil joue ces fonctions de
// l'application par le PostgREST de poche, après un témoin : sans le paquet, la suppression se refuse.
// La sauvegarde et la restauration de l'application (lib/sauvegardeDonnees.ts) par le PostgREST de poche, confrontées à leur
// double SQL : le plan de lecture et de réinsertion de lib/sauvegarde.ts (`planExportDossier`, `planReinsertion`), lu ici en SQL
// table par table selon son chemin ; le double écrit chaque étape par lots de même forme, comme `ecrireParLots` (PostgREST nomme
// l'union des clés), sous un super-administrateur jetable, dans la base même, déclencheurs compris. Une ligne partagée (une
// catégorie commune) s'écrit SEULEMENT si sa clé manque, comme `restaurerSauvegarde` (lib/sauvegardeDonnees.ts) : sous les
// identifiants de la production (REPBASE-Q1), aucune ne s'écrit, et le compte des communes ne bouge pas. Les fichiers du
// stockage ne sont pas restaurés (une sauvegarde n'en porte pas) ; leur retrait par la suppression du dossier se joue sur le faux
// stockage du PostgREST de poche depuis 12j.
if (valide.ok && !args.includes('--sans-restauration')) {
  // Chaque exercice validé du dossier : 2025, et 2026 quand 12v l'a validé (sous une horloge de 2027). La garde du départ les
  // nomme tous, un paquet par exercice, et la restauration se prouve sur chacun (l'empreinte et le FEC relu, à l'octet).
  const anneesValidees = requete(`select coalesce(string_agg(annee::text, ',' order by annee), '') from exercices_valides where dossier_id = '${DOSSIER}'`).split(',').filter(Boolean).map(Number)
  const derniereValidee = Math.max(...anneesValidees)
  const fecsAvantSauvegarde = new Map(anneesValidees.map((a) => [a, fecValideRelu(a)] as const))
  const empreintesAvant = new Map(anneesValidees.map((a) => [a, requete(`select empreinte from exercices_valides where dossier_id = '${DOSSIER}' and annee = ${a}`)] as const))
  // Le témoin, sous le chef, AVANT le paquet : la base refuse la ligne, avec ses mots (le geste s'annule s'il passait), et
  // l'application refuse avant de toucher au stockage, avec les mêmes (`refusDeLaSuppressionAuDepart`, sur le départ relu).
  const paquetManquant = motsDuRefus('paquetsManquants', anneesValidees.join(', '))
  const temoinDeLaBase = jouer([{ tag: 'suppression sans le paquet', corps: `begin delete from dossiers where id = '${DOSSIER}'; raise exception using errcode = 'P0003', message = 'ACCEPTÉE'; exception when sqlstate 'P0003' then r := 'ACCEPTÉE'; when others then r := sqlstate || ' ' || sqlerrm; end` }]).get('suppression sans le paquet')!
  const laBaseRefuse = temoinDeLaBase.ok && temoinDeLaBase.retour === `23514 ${paquetManquant}`
  let temoinDeLApplication = '(non jouée : la base ne refusait pas)'
  if (laBaseRefuse) {
    brancherLaPoche(adresse!, CHEF)
    try {
      await supprimerDossierDefinitivement(DOSSIER, { superAdministrateur: false })
      temoinDeLApplication = 'ACCEPTÉE'
    } catch (e) {
      temoinDeLApplication = e instanceof Error ? e.message : JSON.stringify(e)
    }
  }
  const resteApresLeTemoin = requete(`select count(*) from dossiers where id = '${DOSSIER}'`)
  console.log(`13. sans le paquet, sous le chef : la base ${laBaseRefuse ? 'refuse la ligne (23514, ses mots)' : `INATTENDU « ${temoinDeLaBase.ok ? temoinDeLaBase.retour : temoinDeLaBase.refus} »`}`
    + ` ; supprimerDossierDefinitivement ${temoinDeLApplication === paquetManquant ? 'refuse avant le stockage, aux mêmes mots' : `INATTENDU « ${temoinDeLApplication.slice(0, 300)} »`}`
    + ` ; le dossier ${resteApresLeTemoin === '1' ? 'reste' : 'EST PARTI'}`)
  if (!laBaseRefuse) refus.push({ etape: '13', tag: 'témoin de la base', refus: `la suppression sans le paquet : ${temoinDeLaBase.ok ? temoinDeLaBase.retour : temoinDeLaBase.refus}` })
  if (temoinDeLApplication !== paquetManquant) refus.push({ etape: '13', tag: 'témoin de l’application', refus: `supprimerDossierDefinitivement sans le paquet : ${temoinDeLApplication.slice(0, 300)}` })
  if (resteApresLeTemoin !== '1') throw new Error('13. le dossier est parti sans son paquet d’archive : la répétition s’arrête')
  // Le paquet d'archive de l'exercice validé, enregistré comme le bouton l'enregistre : par `enregistrerLePaquetTelecharge`, sous le
  // chef, à l'empreinte de l'exercice. Le ZIP ne se fabrique pas ici : les originaux des pièces citées sont au stockage, que la
  // réplique n'a pas, et la base ne voit pas le fichier (elle garde l'empreinte de l'exercice qu'il scelle et celle de son
  // manifeste) ; l'empreinte du manifeste est un bouche-trou à zéros, le fichier compté seul. Jusqu'au 12/12/2026, rien ne
  // l'enregistrait, la suppression se refusait, et la restauration qui suivait ne restaurait rien (chaque lot heurtait le dossier
  // resté). Noté AVANT la lecture de la sauvegarde, il en est, et se restaure avec elle.
  brancherLaPoche(adresse!, CHEF)
  const issuesDesPaquets = new Map<string, Issue>()
  for (const a of anneesValidees) {
    const paquet = await enregistrerLePaquetTelecharge({
      dossierId: DOSSIER, annee: a, empreinteExercice: empreintesAvant.get(a)!, empreinteDuManifeste: '0'.repeat(64), fichiers: 1, nonVerifiees: 0,
    })
    const paquetEnBase = requete(`select count(*) from paquets_d_archive_telecharges where dossier_id = '${DOSSIER}' and annee = ${a} and empreinte_exercice = ${lit(empreintesAvant.get(a)!)} and telecharge_par = '${CHEF}'`)
    issuesDesPaquets.set(`paquet ${a}`, paquet.ok ? { ok: true, retour: '', refus: '' } : { ok: false, retour: '', refus: paquet.message })
    issuesDesPaquets.set(`en base ${a}`, paquetEnBase === '1' ? { ok: true, retour: '', refus: '' } : { ok: false, retour: '', refus: `${paquetEnBase} paquet(s) du chef à l’empreinte de l’exercice ${a}` })
  }
  bilan(`13. le paquet d’archive de chaque exercice validé (${anneesValidees.join(', ')} ; enregistrerLePaquetTelecharge, sous le chef)`, issuesDesPaquets)
  const contenu: Record<string, Record<string, unknown>[]> = {}
  for (const { table, chemin } of planExportDossier()) {
    const filtre = chemin.acces === 'le_dossier' ? `id = '${DOSSIER}'`
      : chemin.acces === 'direct' ? `dossier_id = '${DOSSIER}'`
        : chemin.acces === 'partage' ? `dossier_id = '${DOSSIER}' or dossier_id is null`
          : chemin.acces === 'par_parent' ? (() => {
            const ids = (contenu[chemin.parent] ?? []).map((l) => String(l.id))
            return ids.length === 0 ? 'false' : `${chemin.colonne} in (${ids.map((i) => `'${i}'`).join(',')})`
          })() : 'false'
    // Lue SOUS LE CHEF DU CABINET, comme la sauvegarde de l'écran la lit (la RLS : `facture_numerotation`, sans policy, rend zéro ligne).
    contenu[table] = JSON.parse(requete(`set role authenticated; select set_config('request.jwt.claims', ${lit(JETON(CHEF))}, false) \\g /dev/null\nselect coalesce(json_agg(x), '[]') from ${table} x where ${filtre}`)) as Record<string, unknown>[]
  }
  const lignesSauvees = Object.values(contenu).reduce((n, l) => n + l.length, 0)
  // La sauvegarde de l'application (`exporterDossier`, sous le chef du cabinet, par le PostgREST de poche), confrontée table par table
  // à la lecture SQL ci-dessus : c'est elle que la restauration (13b) et les sauvegardes fautives (13f) reçoivent.
  brancherLaPoche(adresse!, CHEF)
  const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
  const empreinteDe = (table: string, lignes: Record<string, unknown>[]) => createHash('md5').update(lignes
    .filter((l) => !estLignePartagee(table, l))
    .map((l) => [identiteLigne(table, l), JSON.stringify(Object.fromEntries(Object.entries(l).sort(([a], [b]) => (a < b ? -1 : 1))))] as const)
    .sort(([a], [b]) => (a < b ? -1 : 1)).map(([, j]) => j).join('\n')).digest('hex').slice(0, 8)
  const ecartsDeLExport = [...new Set([...Object.keys(contenu), ...Object.keys(sauvegarde.contenu)])]
    .filter((t) => empreinteDe(t, contenu[t] ?? []) !== empreinteDe(t, sauvegarde.contenu[t] ?? []))
  console.log(`13. exporterDossier de l’application : ${Object.values(sauvegarde.contenu).reduce((n, l) => n + l.length, 0)} lignes ; contre la lecture SQL : ${ecartsDeLExport.length === 0 ? 'IDENTIQUE, table par table' : `écarts sur ${ecartsDeLExport.join(', ')}`}`)
  if (ecartsDeLExport.length > 0) constat(`13. exporterDossier diffère de la lecture SQL : ${ecartsDeLExport.join(', ')}`)
  const plan = planReinsertion(contenu)
  console.log(`13. la sauvegarde : ${lignesSauvees} lignes, ${Object.values(contenu).filter((l) => l.length > 0).length} tables ; tables hors de l'ordre : ${plan.tablesIgnorees.join(', ') || 'aucune'}`)
  // Le refus de l'application devant une catégorie commune qu'elle doublerait (REVUE-Q1), jugé par le même module, AVANT
  // toute suppression : sous les identifiants de la production (`categories_communes.sql` joué plus haut), il est vide.
  const refusDesCommunes = refusDesCategoriesCommunes(categoriesCommunesDeLaSauvegarde(contenu), {
    lue: true, lignes: JSON.parse(requete(`select coalesce(json_agg(c), '[]') from categories c where dossier_id is null`)) as Record<string, unknown>[],
  })
  console.log(`  refus des catégories communes : ${refusDesCommunes.length === 0 ? 'aucun' : refusDesCommunes.join(' ')}`)
  if (refusDesCommunes.length > 0) throw new Error('la restauration se refuserait : la répétition s’arrête avant la suppression')
  // 13a. La suppression, comme l'onglet Informations la fait : `supprimerDossierDefinitivement`, sous la session du chef (la RLS
  // `dossiers_delete`, la garde du départ, qui trouve le paquet, les cascades et leurs gardes). Le stockage n'est pas branché :
  // son inventaire se dit incomplet, et rien n'y est. Puis le super-administrateur jetable de la restauration.
  brancherLaPoche(adresse!, CHEF)
  const issuesSuppression = new Map<string, Issue>()
  try {
    const nettoyage = await supprimerDossierDefinitivement(DOSSIER, { superAdministrateur: false })
    issuesSuppression.set('suppression', { ok: true, refus: '',
      retour: `stockage ${nettoyage.inventaireIncomplet ? 'non inventorié (pas branché sur la réplique)' : 'inventorié'}, ${nettoyage.retires} fichier(s) retiré(s) sur ${nettoyage.demandes}` })
  } catch (e) {
    issuesSuppression.set('suppression', { ok: false, retour: '', refus: e instanceof Error ? e.message.slice(0, 600) : JSON.stringify(e).slice(0, 600) })
  }
  for (const [tag, issue] of jouer([
    { tag: 'compte', corps: `insert into auth.users (id, email) values ('${SUPER}', 'super-${RUN}@repetition.invalid') on conflict do nothing` },
    { tag: 'super', corps: `insert into super_admins (user_id) values ('${SUPER}') on conflict do nothing` },
  ], 'postgres')) issuesSuppression.set(tag, issue)
  if (issuesSuppression.get('suppression')!.ok) console.log(`  supprimerDossierDefinitivement : ${issuesSuppression.get('suppression')!.retour}`)
  bilan('13a. la suppression du dossier (supprimerDossierDefinitivement, sous le chef), et un super-administrateur jetable', issuesSuppression)
  // Un dossier resté en base : la « restauration » ne heurterait que lui, et la relecture le trouverait identique à la sauvegarde
  // sans rien prouver. La répétition s'arrête.
  if (!issuesSuppression.get('suppression')!.ok || requete(`select count(*) from dossiers where id = '${DOSSIER}'`) !== '0') {
    throw new Error('13a. le dossier n’a pas été supprimé : la restauration ne prouverait rien, la répétition s’arrête')
  }
  /** Le double SQL de `restaurerSauvegarde` : le plan de réinsertion, étape par étape, par lots de même forme. */
  const gestesDeLaRestauration = (c: Record<string, Record<string, unknown>[]>): Geste[] => {
    const p = planReinsertion(c)
    const gestes: Geste[] = []
    p.etapes.forEach((etape, i) => {
      const partagees = etape.lignes.filter((l) => estLignePartagee(etape.table, l))
      const presentes = partagees.length === 0 ? new Set<string>()
        : new Set((JSON.parse(requete(`select coalesce(json_agg(x), '[]') from ${etape.table} x where dossier_id is null`)) as Record<string, unknown>[]).map((l) => identiteLigne(etape.table, l)))
      const aEcrire = etape.lignes.filter((l) => !estLignePartagee(etape.table, l) || !presentes.has(identiteLigne(etape.table, l)))
      const parForme = new Map<string, Record<string, unknown>[]>()
      for (const l of aEcrire) { const k = JSON.stringify(Object.keys(l).sort()); parForme.set(k, [...(parForme.get(k) ?? []), l]) }
      let n = 0
      for (const lot of [...parForme.values()].flatMap((l) => chunk(l, 500))) {
        gestes.push({ tag: `${i} ${etape.table} ${n++} (${lot.length})`, corps: `insert into ${etape.table} (${colonnes(lot)}) select ${colonnes(lot)} from json_populate_recordset(null::${etape.table}, ${js(lot)}::json)` })
      }
    })
    for (const passe of p.secondePasse) for (const v of passe.valeurs) {
      gestes.push({ tag: `seconde passe ${passe.table} ${v.id}`, corps: `update ${passe.table} set ${passe.colonne} = ${lit(String(v.valeur))} where id = '${v.id}'` })
    }
    return gestes
  }

  // 13f. TROIS SAUVEGARDES FAUTIVES (les refus d'avance de 302, 308 et 310). (a) Le TypeScript les refuse avant toute écriture,
  // le message nommant ce qui est en faute ; (b) sans ce refus, la même réinsertion, jouée dans UNE transaction annulée (la base
  // n'en garde rien), s'arrête en cours de route, le dossier déjà écrit — ce que le refus d'avance évite. La nature « taxable »
  // n'est fautive que devant une base SANS 310 (le drapeau levé, l'application ne la refuse plus) : son refus se juge par le module
  // sous le drapeau baissé, et la base d'avant par le retour de 310 joué dans la transaction annulée.
  /** La réinsertion sans le refus d'avance, arrêtée au premier refus comme `ecrireParLots`, dans une transaction annulée. */
  const sansLeRefusDAvance = (c: Record<string, Record<string, unknown>[]>, prelude: string) => {
    const gestes = gestesDeLaRestauration(c)
    const corps = gestes.map((g, i) => `do $G$ begin if current_setting('rep.arret', true) = 'oui' then return; end if;\n${g.corps};\nset constraints all immediate;\n`
      + `raise notice 'OK§${i}§';\nexception when others then perform set_config('rep.arret', 'oui', true); raise notice 'REFUS§${i}§%§%', sqlstate, replace(sqlerrm, E'\\n', ' '); end $G$;`).join('\n')
    const r = psql(`set client_min_messages = notice;\nbegin;\n${prelude}\nset local role authenticated;\nselect set_config('request.jwt.claims', ${lit(JETON(SUPER))}, true);\n${corps}\n`
      + `do $D$ begin raise notice 'DOSSIER§%§%', (select count(*) from dossiers where id = '${DOSSIER}'), (select count(*) from pieces where dossier_id = '${DOSSIER}'); end $D$;\nrollback;\n`)
    if (r.code !== 0) throw new Error(`13f. la transaction annulée ne s'est pas jouée : ${r.erreurs.slice(-800)}`)
    let ecrites = 0
    let premier: string | null = null
    for (const ligne of r.erreurs.split('\n')) {
      const ok = /NOTICE: {2}OK§(\d+)§/.exec(ligne)
      if (ok) ecrites += Number(/\((\d+)\)$/.exec(gestes[Number(ok[1])].tag)?.[1] ?? 0)
      const ko = /NOTICE: {2}REFUS§(\d+)§([^§]*)§(.*)$/.exec(ligne)
      if (ko && premier === null) premier = `lot « ${gestes[Number(ko[1])].tag} » (${Number(ko[1]) + 1}e sur ${gestes.length}), ${ko[2]} « ${ko[3]} »`
    }
    const d = /NOTICE: {2}DOSSIER§(\d+)§(\d+)/.exec(r.erreurs)
    return { premier, ecrites, dossier: d?.[1] ?? '?', pieces: d?.[2] ?? '?' }
  }
  const PIECE_A_PART = `${RUN}-0000-4000-8064-000000000001`
  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T
  const fautives: { nom: string; contenu: Record<string, Record<string, unknown>[]>; prelude: string; refusDuModule: () => string[]; parLaRestauration: boolean; attendu: RegExp }[] = []
  {
    const c = clone(contenu)
    // Une ligne de charge d'après 2025, proposée de préférence ; 2026 validée (12v), ses lignes le sont toutes, et l'une d'elles sert.
    const charges = c.ecritures_brouillon.filter((l) => String(l.date) >= `${ANNEE + 1}-01-01` && /^6/.test(String(l.compte)))
    const ligne = charges.find((l) => l.statut === 'proposee') ?? charges[0]
    ligne.compte = `0${String(ligne.compte).slice(1)}`
    fautives.push({ nom: `(302) une ligne du brouillon au compte « ${String(ligne.compte)} »`, contenu: c, prelude: '', parLaRestauration: true,
      refusDuModule: () => refusDesComptesALaRestauration(c, COMPTE_AU_PLAN_GENERAL_EN_BASE_PREVU), attendu: new RegExp(`« ${String(ligne.compte)} »`) })
  }
  if (contenu.pieces?.some((p) => p.id === PIECE_A_PART)) {
    const c = clone(contenu)
    const modele = c.immobilisations.find((b) => b.id !== BIEN_SORTI)!
    c.immobilisations.push({ ...modele, id: `${RUN}-0000-4000-8065-000000000308`, libelle: 'Bien fautif (pièce à part)', piece_id: PIECE_A_PART,
      date_acquisition: `${ANNEE + 1}-02-10`, date_mise_en_service: `${ANNEE + 1}-02-10`, cumul_repris: null, cumul_repris_au: null })
    fautives.push({ nom: '(308) un bien du registre qui cite la pièce à part personnelle', contenu: c, prelude: '', parLaRestauration: true,
      refusDuModule: () => refusDesPairesALaRestauration(c, REGISTRE_SANS_PART_EN_BASE_PREVU), attendu: /« Bien fautif \(pièce à part\) »/ })
  }
  if (contenu.natures_de_recette_pour_la_franchise?.some((n) => n.nature === 'taxable')) {
    // La sauvegarde telle quelle : sa nature « taxable » (12e) n'est fautive que devant une base sans 310.
    const retour = readFileSync(new URL('../../supabase/preparees/retour/20261209130100_retour_nature_taxable_des_recettes.sql', import.meta.url), 'utf8')
    fautives.push({ nom: '(310) une nature « taxable », devant une base sans 310 (le drapeau baissé)', contenu, parLaRestauration: false,
      prelude: `delete from natures_de_recette_pour_la_franchise where nature = 'taxable';\n${retour}`,
      refusDuModule: () => refusDesNaturesTaxablesALaRestauration(contenu, false), attendu: /1 catégorie de nature « taxable »/ })
  }
  for (const f of fautives) {
    const module = f.refusDuModule()
    let parLaFonction = '(non jouée : le drapeau levé, l’application la restaure, et la base d’arrivée, à 310, l’admet)'
    if (f.parLaRestauration) {
      brancherLaPoche(adresse!, SUPER)
      try {
        await restaurerSauvegarde({ ...sauvegarde, contenu: f.contenu })
        parLaFonction = 'ACCEPTÉE'
        constat(`13f. ${f.nom} : restaurerSauvegarde l’a acceptée`)
      } catch (e) {
        const m = e instanceof Error ? e.message : JSON.stringify(e)
        parLaFonction = m.startsWith('Restauration refusée, rien n\'a été écrit') && f.attendu.test(m) ? 'refusée avant toute écriture, la ligne nommée' : `refusée autrement : ${m.slice(0, 300)}`
        if (!parLaFonction.startsWith('refusée avant')) constat(`13f. ${f.nom} : ${parLaFonction}`)
      }
    }
    const reste = requete(`select (select count(*) from dossiers where id = '${DOSSIER}') + (select count(*) from pieces where dossier_id = '${DOSSIER}')`)
    if (reste !== '0') constat(`13f. ${f.nom} : ${reste} ligne(s) du dossier en base après le refus`)
    const base = sansLeRefusDAvance(f.contenu, f.prelude)
    console.log(`13f. ${f.nom}\n  le module : ${module.length === 1 && f.attendu.test(module[0]) ? `refus nommé — « ${module[0].slice(0, 160)}… »` : `INATTENDU ${JSON.stringify(module)}`}`
      + `\n  restaurerSauvegarde : ${parLaFonction} ; en base ensuite : ${reste} ligne`
      + `\n  sans le refus d'avance (transaction annulée) : ${base.premier === null ? 'AUCUN REFUS' : `arrêtée au ${base.premier}`} ; ${base.ecrites} ligne(s) écrite(s) avant, dossier ${base.dossier === '1' ? 'créé' : 'absent'}, ${base.pieces} pièce(s)`)
    if (module.length !== 1 || !f.attendu.test(module[0])) constat(`13f. ${f.nom} : le module ne nomme pas la ligne`)
    if (base.premier === null || base.dossier !== '1') constat(`13f. ${f.nom} : sans le refus d'avance, la base ne s'arrête pas en cours de route`)
  }

  // 13b. LA RESTAURATION PAR LE TYPESCRIPT DE L'APPLICATION (`restaurerSauvegarde`, sous le super-administrateur jetable, par le
  // PostgREST de poche : un appel, une transaction) puis sa vérification (`verifierRestauration` : le dossier relu par
  // `exporterDossier` et confronté à la sauvegarde). `--restauration-sql` joue à la place le double SQL d'hier.
  let issuesRestauration: Map<string, Issue>
  if (args.includes('--restauration-sql')) {
    // Toute la restauration d'un seul tenant n'est pas ce que fait l'écran (un appel par lot) : chaque lot dans son bloc, comme
    // chaque appel de PostgREST dans sa transaction.
    issuesRestauration = jouerSous(SUPER, gestesDeLaRestauration(contenu))
  } else {
    brancherLaPoche(adresse!, SUPER)
    issuesRestauration = new Map()
    try {
      const r = await restaurerSauvegarde(sauvegarde)
      const n = Object.values(r.lignesParTable).reduce((a, b) => a + b, 0)
      issuesRestauration.set('restaurerSauvegarde', { ok: true, retour: `${n} lignes, ${r.partageesConservees} partagée(s) conservée(s), ${r.liensReposes} lien(s) reposé(s), ${r.logos.length} logo(s)`, refus: '' })
      const ecartsDeLApplication = await verifierRestauration(sauvegarde)
      issuesRestauration.set('verifierRestauration', ecartsDeLApplication.length === 0 ? { ok: true, retour: 'aucun écart', refus: '' }
        : { ok: false, retour: '', refus: `${ecartsDeLApplication.length} écart(s) : ${ecartsDeLApplication.slice(0, 5).map((x) => `${x.table} ${x.motif} ${x.identite ?? ''}`).join(' ; ')}` })
    } catch (e) {
      issuesRestauration.set('restaurerSauvegarde', { ok: false, retour: '', refus: e instanceof Error ? e.message.slice(0, 600) : JSON.stringify(e).slice(0, 600) })
    }
    for (const [tag, i] of issuesRestauration) if (i.ok) console.log(`  ${tag} : ${i.retour}`)
  }
  bilan(`13b. la restauration (super-administrateur, ${args.includes('--restauration-sql') ? 'le double SQL' : 'restaurerSauvegarde de l’application'})`, issuesRestauration)
  // 13b'. Le dossier restauré relu par le même chemin et confronté à la sauvegarde, ligne à ligne et colonne à colonne, comme
  // `verifierRestauration` (lib/sauvegardeDonnees.ts) : un déclencheur qui réécrirait une valeur à la réinsertion, ou une ligne
  // qu'une garde laisserait de côté, se verrait ici, ce que l'empreinte et le FEC ne disent que pour l'exercice validé (SAUV2).
  const relu: Record<string, Record<string, unknown>[]> = {}
  const ecartsRelus: string[] = []
  for (const { table, chemin } of planExportDossier()) {
    const filtre = chemin.acces === 'le_dossier' ? `id = '${DOSSIER}'`
      : chemin.acces === 'direct' ? `dossier_id = '${DOSSIER}'`
        : chemin.acces === 'partage' ? `dossier_id = '${DOSSIER}' or dossier_id is null`
          : chemin.acces === 'par_parent' ? (() => {
            const ids = (relu[chemin.parent] ?? []).map((l) => String(l.id))
            return ids.length === 0 ? 'false' : `${chemin.colonne} in (${ids.map((i) => `'${i}'`).join(',')})`
          })() : 'false'
    relu[table] = JSON.parse(requete(`set role authenticated; select set_config('request.jwt.claims', ${lit(JETON(CHEF))}, false) \\g /dev/null\nselect coalesce(json_agg(x), '[]') from ${table} x where ${filtre}`)) as Record<string, unknown>[]
    const avant = new Map((contenu[table] ?? []).map((l) => [identiteLigne(table, l), l]))
    const apres = new Map(relu[table].map((l) => [identiteLigne(table, l), l]))
    for (const [id, ligne] of avant) {
      const l2 = apres.get(id)
      if (!l2) { ecartsRelus.push(`${table} ${id} : absente`); continue }
      for (const c of Object.keys(ligne)) {
        if (JSON.stringify(ligne[c]) !== JSON.stringify(l2[c])) ecartsRelus.push(`${table} ${id} : ${c} ${JSON.stringify(ligne[c])} → ${JSON.stringify(l2[c])}`)
      }
    }
    for (const [id, ligne] of apres) if (!avant.has(id) && !estLignePartagee(table, ligne)) ecartsRelus.push(`${table} ${id} : en trop`)
  }
  console.log(`  le dossier restauré relu contre la sauvegarde : ${ecartsRelus.length === 0 ? 'IDENTIQUE, ligne à ligne' : `${ecartsRelus.length} écart(s)\n    ${ecartsRelus.slice(0, 20).join('\n    ')}`}`)
  // La date de dépôt d'une pièce (P4-DATE, la 64) : la base la tient pour qui insère sous la RLS, sauf le super-administrateur, que
  // la restauration est ; la colonne est déjà confrontée ci-dessus, la ligne la dit à part.
  {
    const avantP = (contenu.pieces ?? []) as Record<string, unknown>[]
    const relusP = new Map((relu.pieces ?? []).map((x) => [String(x.id), x]))
    const gardees = avantP.filter((x) => relusP.get(String(x.id))?.created_at === x.created_at).length
    console.log(`  dates de dépôt des pièces après la restauration : ${gardees} gardée(s) sur ${avantP.length}`)
    if (gardees !== avantP.length) constat(`13b. la restauration ne garde pas la date de dépôt de ${avantP.length - gardees} pièce(s)`)
  }
  // 6r, suite : l'instant d'import d'un mouvement et d'un contrôle, dont « importé avant / après » du remède dépend, après la restauration.
  if (REMEDE) {
    const restaures = new Map<string, string>([
      ...(relu.lignes_bancaires ?? []).map((x) => [`ligne ${String(x.id)}`, String(x.created_at)] as [string, string]),
      ...(relu.controles_releves_bancaires ?? []).map((x) => [`controle ${String(x.id)}`, String(x.created_at)] as [string, string]),
    ])
    const changes = [...CREES_AVANT_LA_RESTAURATION].filter(([k, v]) => restaures.has(k) && Date.parse(restaures.get(k)!) !== Date.parse(v))
    const absents = [...CREES_AVANT_LA_RESTAURATION.keys()].filter((k) => !restaures.has(k))
    console.log(`  6r. created_at après la restauration : ${CREES_AVANT_LA_RESTAURATION.size - absents.length} mouvements et contrôles relus, ${changes.length} changé(s)`
      + `${changes.length ? ` (${changes.slice(0, 3).map(([k, v]) => `${k} ${v} → ${restaures.get(k)}`).join(' ; ')})` : ''}${absents.length ? `, ${absents.length} absent(s)` : ''}`)
    if (changes.length > 0) constat('6r. la restauration change l’instant d’import des mouvements ou des contrôles : le remède désignerait autrement')
  }
  // L'empreinte de chaque table, avant et après : ses lignes (hors des communes), clés triées, dans l'ordre de leur identité.
  const parTable = Object.keys(contenu).filter((t) => (contenu[t] ?? []).some((l) => !estLignePartagee(t, l)))
    .map((t) => `${t} ${contenu[t].filter((l) => !estLignePartagee(t, l)).length} ${empreinteDe(t, contenu[t])}${empreinteDe(t, contenu[t]) === empreinteDe(t, relu[t] ?? []) ? '' : ` ≠ ${empreinteDe(t, relu[t] ?? [])}`}`)
  console.log(`  par table (lignes, empreinte avant ; « ≠ » l'après qui diffère) : ${parTable.join(', ')}`)
  if (ecartsRelus.length > 0) refus.push({ etape: '13b\'', tag: 'relecture', refus: `${ecartsRelus.length} écart(s) entre la sauvegarde et le dossier restauré` })
  const communesApres = Number(requete(`select count(*) from categories where dossier_id is null`))
  const doublons = requete(`select coalesce(string_agg(code, ', '), '') from (select code from categories where dossier_id is null group by code having count(*) > 1) d`)
  console.log(`  catégories communes : ${communesAvant} avant, ${communesApres} après la restauration ; en double : ${doublons || 'aucune'}`)
  bilan('13c. l’empreinte du dossier restauré', jouer(anneesValidees.map((a) => ({ tag: `empreinte ${a}`, corps: `r := (select verifier_exercice_valide('${DOSSIER}', ${a}))::text; if r <> 'true' then raise exception 'empreinte : %', r; end if` }))))
  for (const a of anneesValidees) {
    const empreinteAvant = empreintesAvant.get(a)!
    const empreinteApres = requete(`select empreinte from exercices_valides where dossier_id = '${DOSSIER}' and annee = ${a}`)
    const fecRestaure = comparerFec(fecValideRelu(a), fecsAvantSauvegarde.get(a)!)
    console.log(`  ${a} : empreinte gardée : ${empreinteAvant === empreinteApres ? 'la même' : `DIFFÉRENTE (${empreinteAvant} / ${empreinteApres})`} ; FEC relu du dossier restauré : ${fecRestaure}`)
    // La preuve de la restauration : l'empreinte et le FEC d'avant la sauvegarde, à l'octet. Un écart est un refus, au résumé.
    if (empreinteAvant !== empreinteApres) refus.push({ etape: '13c', tag: `empreinte ${a}`, refus: `différente après la restauration (${empreinteAvant} / ${empreinteApres})` })
    if (fecRestaure !== 'IDENTIQUES à l’octet') refus.push({ etape: '13c', tag: `FEC ${a}`, refus: fecRestaure.split('\n')[0] })
  }
  // Le dossier restauré continue : la frontière tient (le dernier exercice validé refusé), et la première facture de l'exercice
  // ouvert reprend sa série.
  const premiere = jouer([
    { tag: 'frontière', corps: `begin insert into lignes_bancaires (dossier_id, compte_bancaire_id, date, libelle, montant, statut) values ('${DOSSIER}', '${COMPTE_BANCAIRE}', '${derniereValidee}-12-30', 'TARDIF', -5, 'non_rapprochee'); r := 'accepte'; exception when others then r := 'refus'; end; if r <> 'refus' then raise exception 'un mouvement de ${derniereValidee} s’insère dans le dossier restauré'; end if` },
    { tag: 'première facture', corps: `select x.numero into r from enregistrer_facture('${DOSSIER}', null, ${js({
      type: 'facture', type_client: 'non_assujetti', tiers_nom: 'Particulier', date_emission: `${derniereValidee + 1}-01-05`, date_echeance: null, mentions_legales: mention,
      emetteur_nom: `RÉPÉTITION ${RUN}`, emetteur_siret: null, emetteur_adresse: null, montant_ht: 50, montant_tva: 0, montant_ttc: 50, contact_id: null, nature_operation: 'services',
    })}, ${js([{ designation: 'Séance', quantite: 1, prix_unitaire_ht: 50, taux_tva: 0 }])}, true) x` },
  ])
  bilan('13d. le dossier restauré continue', premiere)
  if (premiere.get('première facture')?.ok) console.log(`  la première facture de ${derniereValidee + 1} du dossier restauré : ${premiere.get('première facture')!.retour}`)
  // 13e. La sortie de l'exercice validé, après la restauration (`--sortie-validee`) : la sortie, son écriture et le bien sorti sont
  // revenus figés — chaque geste refusé, et par quelle garde (le message le dit) ; un geste accepté s'annule (P0003).
  if (SORTIE_VALIDEE && requete(`select count(*) from sorties_d_immobilisations s join immobilisations i on i.id = s.immobilisation_id where s.id = '${SORTIE_DE_2025}'`) !== '1') {
    constat(`13e. la sortie de ${ANNEE} et son bien ne sont pas revenus : rien à éprouver`)
  } else if (SORTIE_VALIDEE) {
    const tente = (tag: string, sql: string): Geste => ({
      tag, corps: `begin ${sql}; raise exception using errcode = 'P0003', message = 'ACCEPTÉ'; exception when sqlstate 'P0003' then r := 'ACCEPTÉ'; when others then r := sqlstate || ' ' || sqlerrm; end`,
    })
    const luApres = lire()
    const autreNature = luApres.natures.find((n) => n.id !== luApres.immobilisations.find((b) => b.id === BIEN_SORTI)!.nature_id)!
    const issues = jouer([
      tente('bien sorti : nature', `update immobilisations set nature_id = '${autreNature.id}' where id = '${BIEN_SORTI}'`),
      tente('bien sorti : valeur', `update immobilisations set valeur = valeur + 1 where id = '${BIEN_SORTI}'`),
      tente('bien sorti : durée', `update immobilisations set duree_annees = duree_annees + 1 where id = '${BIEN_SORTI}'`),
      tente('bien sorti : retrait', `delete from immobilisations where id = '${BIEN_SORTI}'`),
      tente('sortie : prix', `update sorties_d_immobilisations set prix = prix + 1 where id = '${SORTIE_DE_2025}'`),
      tente('sortie : retrait', `delete from sorties_d_immobilisations where id = '${SORTIE_DE_2025}'`),
      tente('écriture de la sortie : libellé', `update ecritures_brouillon set libelle = 'x' where sortie_id = '${SORTIE_DE_2025}'`),
      tente('écriture de la sortie : réécrite', `perform ecrire_sortie_d_immobilisation('${SORTIE_DE_2025}', '[]'::jsonb)`),
    ])
    for (const [tag, i] of issues) {
      console.log(`13e. ${tag} : ${i.ok ? i.retour : `ÉCHEC DU GESTE « ${i.refus} »`}`)
      if (!i.ok || i.retour === 'ACCEPTÉ') constat(`13e. ${tag} : la sortie de ${ANNEE} n’est pas revenue figée`)
    }
    // Les deux gardes du bien sorti (314), chacune derrière la garde de l'exercice validé qui répond la première : éprouvées une à
    // une, les gardes qui les précèdent désactivées dans une transaction annulée (rien n'en reste), sous le chef du cabinet.
    const derriere = (desactivees: string[]) => {
      const r = psql(`set client_min_messages = notice;\nbegin;\n${desactivees.map((t) => `alter table immobilisations disable trigger ${t};`).join('\n')}\n`
        + `set local role authenticated;\nselect set_config('request.jwt.claims', ${lit(JETON(CHEF))}, true);\n`
        + `do $T$ begin update immobilisations set valeur = valeur + 1 where id = '${BIEN_SORTI}'; raise notice 'ESSAI§ACCEPTÉ'; exception when others then raise notice 'ESSAI§% %', sqlstate, sqlerrm; end $T$;\nrollback;\n`)
      return /NOTICE: {2}ESSAI§(.*)/.exec(r.erreurs)?.[1] ?? `le script ne s’est pas joué : ${r.erreurs.slice(-300)}`
    }
    console.log(`13e. bien sorti : valeur, derrière la garde de l'exercice : ${derriere(['immobilisations_figees_par_la_validation'])}`)
    console.log(`13e. bien sorti : valeur, derrière les gardes de l'exercice et du bien sorti validé : ${derriere(['immobilisations_figees_par_la_validation', 'immobilisations_sortie_figee_par_la_validation'])}`)
    // Et à côté, ce que la garde de la sortie (301) refuserait à la restauration si `exercices_valides` passait avant elle : une sortie
    // datée de l'exercice validé, posée par le super-administrateur, dans une transaction annulée.
    const autre = luApres.immobilisations.find((b) => b.id !== BIEN_SORTI)!
    const sousLeSuper = jouerSous(SUPER, [tente('sortie de 2025 posée par le super-administrateur', `insert into sorties_d_immobilisations (dossier_id, immobilisation_id, nature, date_sortie, prix, quote_part_numerateur, quote_part_denominateur, annees_sous_bareme) values ('${DOSSIER}', '${autre.id}', 'mise_au_rebut', '${ANNEE}-11-30', 0, 1, 1, '{}')`)])
    for (const [tag, i] of sousLeSuper) console.log(`13e. ${tag} : ${i.ok ? i.retour : `ÉCHEC DU GESTE « ${i.refus} »`}`)
  }
}

// Les constats (« · ») se comptent ici aussi (01/01/2027) : jusque-là le résumé ne disait que les refus, et la veille du 15/01 rendait
// « 0 refus » sur une passe où 12s ne s'était pas joué. 12o sautée (l'horloge d'avant le 16/01), ce qui l'attend le dit en constat
// (les prélèvements de janvier de 12j, la preuve du 512000 au 31/12, 12s, 12u) : le résumé le rappelle, sous une horloge du 16/01
// ou après ils tombent à zéro (veille rejouée sous le 20/01/2027, tout-le-parcours et second-compte : 0 constat).
const ofxSautee = args.includes('--sans-ofx') || aujourdHuiAParis() < `${ANNEE + 2}-01-16`
console.log(`\nRÉSUMÉ — ${refus.length} refus, ${constats.length} constat(s)${constats.length && ofxSautee ? ' (12o non jouée : ce qui l’attend se constate)' : ''} : ${refus.length || constats.length ? '\n' + [...refus.map((r) => `  [${r.etape}] ${r.tag} : ${r.refus}`), ...constats.map((c) => `  · ${c}`)].slice(0, 60).join('\n') : 'aucun'}`)
console.log(`Dossier ${DOSSIER} (cabinet ${CABINET}) laissé dans la réplique.`)

// ── Utilitaires ──────────────────────────────────────────────────────────────────────────────────────────────────────
function pourLa2035Pret(p: ReturnType<typeof ecrituresDesVentesPourLa2035>) {
  if (p.etat !== 'pret') throw new Error(`Les écritures des ventes ne sont pas prêtes : ${p.etat}`)
  return p.ecritures
}
/** L'union des clés d'un lot, comme PostgREST la nomme : une colonne qu'aucune ligne ne porte prend son défaut. */
function colonnes(lot: readonly object[]): string {
  return [...new Set(lot.flatMap((l) => Object.keys(l)))].join(', ')
}
function chunk<T>(l: readonly T[], n: number): T[][] {
  return Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, (i + 1) * n))
}
function comparerFec(a: string, b: string, sansValidDate = false): string {
  const net = (s: string) => s.split('\n').map((l) => (sansValidDate ? l.split('\t').map((c, i) => (i === 15 ? '' : c)).join('\t') : l))
  const la = net(a)
  const lb = net(b)
  if (la.join('\n') === lb.join('\n')) return 'IDENTIQUES à l’octet'
  const diff = la.map((l, i) => [i, l, lb[i]] as const).filter(([, x, y]) => x !== y)
  return `${diff.length} ligne(s) diffèrent (${la.length} / ${lb.length}) ; la première, n° ${diff[0]?.[0]} :\n    ${diff[0]?.[1]}\n    ${diff[0]?.[2]}`
}
function egaliteDesBalances(a: { compte: string; solde: number }[], b: { compte: string; solde: number }[]): string {
  const m = (l: typeof a) => new Map(l.map((x) => [x.compte, Math.round(x.solde * 100)]))
  const ma = m(a)
  const mb = m(b)
  const ecarts = [...new Set([...ma.keys(), ...mb.keys()])].filter((c) => (ma.get(c) ?? 0) !== (mb.get(c) ?? 0))
  return ecarts.length === 0 ? 'oui' : `non (${ecarts.map((c) => `${c} ${(ma.get(c) ?? 0) / 100} / ${(mb.get(c) ?? 0) / 100}`).join(', ')})`
}
function dernierSoldeDuReleve(c: Composition): number {
  const k = [...c.releve.controles.values()].sort((x, y) => (x.dateFinale ?? '').localeCompare(y.dateFinale ?? '')).at(-1)
  return k ? Math.round(k.soldeFinal * 100) : 0
}
