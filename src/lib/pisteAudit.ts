import { libelleEcritureANouveau } from './aNouveaux'
import { estUneLigneDeSortie, referenceDeLaSortie } from './sortiesDesExports'
import {
  citationDesRelevesDuSoldeDOuverture, estUneLigneDuSoldeDOuverture, referenceDuSoldeDOuverture, relevesDuSoldeDOuverture,
  type RelevesDesSoldesDOuverture,
} from './soldeDOuvertureDesExports'
import { estUneBanque, type BanquesDuDossier } from './banqueDuMouvement'
import { resteRegleParSaReprise, type PiecesCitees } from './facturesSources'
import { mouvementJustifieParLeReleve, referenceDuReleve } from './affectationBanque'
import { nomDuVehicule } from './forfaitKilometrique'
import { empreinteCourte, referenceDUnePiece, referenceDeLaLiquidation, referenceDeLOuvertureEclatee, referenceDuPaiementPersonnel } from './fec'
import { exerciceDeLaLigneDInventaire, referenceDeLInventaire } from './pieceDeLInventaire'
import {
  ECRITURES_LIBRES_ABSENTES, auteurDeLaVersion, indexDesEcrituresLibres, instantDeLaVersion, referenceDeLEcritureLibre,
  type EcritureLibreDesExports, type EcrituresLibresDesExports,
} from './ecrituresLibresDesExports'
import { justificatifDeLaCaisse, operationsDe, type OperationsDeCaisse } from './controlesDeLaCaisse'
import type { EcritureVenteFacturee } from './ecrituresVentesFacturees'
import { MOYENS_ENCAISSEMENT } from './encaissementsFactures'
import { dateAParis, formatDate } from './format'
import { ligneCsvPourTableur, nombreCsv, type CelluleCsv } from './csvPourTableur'
import { bienReprisSansPiece } from './amortissements'
import { libelleDUnePiece, nomDuClientEcrit, tiersAuFec } from './libellesDesVentes'
import { libelleDeLEcritureDuReleve } from './libellesDuReleve'
import type { PlanComptable } from './planComptable'
import type { PartsPersonnelles } from './partsPersonnellesDesMoteurs'
import type {
  ANouveau, EcritureBrouillon, Immobilisation, LigneBancaire, OperationCaisse, Piece, TransmissionFacture, VehiculeDossier,
} from './types'
import {
  indexDesFactures, nomDuDocument, porteUneSourceDeVente, rattachementDesVentes, type IndexDesFactures,
  type VentesFactureesDesExports,
} from './ventesFactureesDesExports'

// Piste d'audit fiable — les ruptures de la chaîne « écriture → justificatif → opération réelle ».
//
// POURQUOI CE MODULE EXISTE, alors que `analyserEcritures` contrôle déjà le brouillon. Ses trois
// contrôles partent tous de la PIÈCE : ils regroupent les écritures par `piece_id`, et la toute
// première ligne de la boucle est `if (!e.piece_id) continue`. Une écriture sans pièce n'a donc pas
// de groupe, et devient invisible aux trois à la fois. C'est mot pour mot le défaut de
// `categoriesSansCompte` face à une pièce dont la catégorie est nulle (voir controles.ts) : un
// contrôle qui part d'un côté de la relation ne peut pas voir ce qui manque de l'autre.
//
// CE QUE ÇA COÛTE, mesuré en production le 19/09/2026. Une écriture de 199,99 € (compte 606100,
// « BOULANGER MARSEILLE ») n'a plus de `piece_id` : deux pièces du même fournisseur existaient, une
// a été supprimée, et Postgres a mis le lien à NULL — les deux clés étrangères d'`ecritures_brouillon`
// sont en `ON DELETE SET NULL`. Résultat, cette charge de 199,99 € :
//   - est comptée dans la Balance des comptes (`calculerBalance` regroupe par COMPTE, pas par pièce) ;
//   - est ABSENTE du FEC (`genererFec` fait le même `if (!e.piece_id) continue`, et c'est le bon
//     choix : inventer une référence de pièce serait pire) ;
//   - n'est signalée par AUCUN des trois contrôles d'intégrité.
// La balance et le fichier fiscal ne disent donc pas le même résultat, et rien ne l'annonce. C'est
// précisément ce qu'un contrôleur cherche en premier : montrez-moi la pièce de cette charge.
//
// Pur, sans accès à la base : ne prend que des lignes déjà chargées (voir l'en-tête de comptes.ts
// sur la raison pour laquelle les constantes PCG vivent à part).

export type MotifRupture =
  // L'écriture ne désigne aucun justificatif. Elle reste dans la balance et sort du FEC.
  | 'sans_justificatif'
  // L'écriture de contrepartie annonce un mouvement bancaire mais n'en nomme aucun. Elle ne peut
  // venir que d'une ligne bancaire supprimée (un relevé réimporté, par exemple) : l'insertion, elle,
  // pose toujours `ligne_bancaire_id` (voir contrepartieBanque.ts).
  | 'sans_mouvement'

export interface RuptureAudit {
  ecriture: EcritureBrouillon
  motif: MotifRupture
}

// Une écriture peut porter les deux ruptures à la fois (contrepartie banque dont la pièce ET la
// ligne ont disparu) : elle est alors rendue deux fois, une par motif. Les fusionner obligerait
// l'écran à traiter un cas composite pour n'économiser qu'une ligne.
//
// SAUF L'ÉCRITURE D'UN MOUVEMENT JUSTIFIÉ PAR LE RELEVÉ — affecté à une catégorie (ligne 26.6,
// lib/affectationBanque.ts) ou classé en virement personnel (lib/virementPersonnel.ts) : elle n'a pas de
// pièce, par construction, et son justificatif est le RELEVÉ. `idsJustifies` les désigne, lus sur les
// lignes (`idsMouvementsJustifiesParLeReleve`). Obligatoire : l'oublier ferait signaler chaque
// encaissement de l'Assurance maladie comme une écriture sans justificatif. Et l'écriture d'un mouvement
// qu'on a ensuite supprimé redevient une rupture : la clé est en `ON DELETE SET NULL`, son
// `ligne_bancaire_id` tombe à nul et ne désigne plus aucun mouvement.
//
// NI LA DOTATION AUX AMORTISSEMENTS (lib/amortissements.ts) : son justificatif est le TABLEAU
// D'AMORTISSEMENT du bien qu'elle désigne. Sa clé est SANS action à la suppression — un bien amorti ne
// se supprime qu'avec ses dotations —, donc `immobilisation_id` ne tombe jamais à nul sous elle, et le lire
// suffit, sans dépendre du registre chargé à côté. NI LE FORFAIT KILOMÉTRIQUE (lib/forfaitKilometrique.ts),
// pour la même raison : son justificatif est le BARÈME appliqué au kilométrage du cadre 7, et sa clé vers le
// véhicule est sans action elle aussi — un véhicule ne se retire qu'avec son forfait (`retirer_vehicule`). NI LA
// LIQUIDATION D'UNE DÉCLARATION DE TVA (lib/liquidationTva.ts) : son justificatif est la CA3, et sa clé est sans
// action — une déclaration ne se retire qu'avec sa liquidation (`retirer_declaration_tva`). NI LE PAIEMENT D'UNE
// ÉCHÉANCE DEPUIS LE COMPTE PERSONNEL (lib/cotisationPersonnelle.ts) : son justificatif est le relevé du compte
// personnel au jour du paiement, et sa clé est en cascade — l'écriture part avec son échéance, et la base ne la laisse
// retirer qu'avec le paiement : `cotisation_id` ne tombe jamais à nul sous elle. NI UNE OPÉRATION DE LA CAISSE (ligne 26.6,
// étape C3b ; lib/controlesDeLaCaisse.ts) : son justificatif est le brouillard du praticien, tenu hors de l'application, et sa
// clé est en cascade — la base n'écrit, ne change et ne retire ses lignes qu'avec elle (`garder_ecriture_de_caisse`) :
// `operation_caisse_id` ne tombe jamais à nul sous elle. Une ligne qui cite une opération peut porter aussi la pièce
// qu'un paiement par la caisse règle (étape C9a) : elle est alors jugée par sa pièce, comme la contrepartie de banque.
//
// Une ligne de banque se reconnaît au compte de la banque du PLAN du dossier (ligne 43, conception § 2.4), paramètre
// obligatoire : au compte par défaut, sous un plan qui la tient au 512100, une ligne sans mouvement se tairait. ET AU 512
// PROPRE DE CHAQUE COMPTE BANCAIRE (MCB5, quatrième partie ; `banques`, obligatoire) : la ligne d'un second compte sans
// mouvement rompt la piste comme celle du principal. Des comptes qui ne se savent pas : seule la banque du rôle se juge.
// NI L'ÉCLATEMENT DE L'OUVERTURE DE LA BANQUE ENTRE LES COMPTES BANCAIRES (ligne 26.6, MCB5, sixième partie ;
// lib/ouvertureEclatee.ts) : son justificatif est le relevé de chaque compte au 31 décembre qui précède, et sa clé vers le
// compte bancaire est sans action — un compte qui l'ouvre ne se supprime pas sous elle, et la base ne l'écrit, ne la change
// ni ne la retire que par `ecrire_ouverture_eclatee` : `ouverture_compte_bancaire_id` ne tombe jamais à nul sous elle. Ses
// deux lignes sont de la banque, sans mouvement par nature : ni l'une ni l'autre ne rompt la piste.
// NI UNE RÉGULARISATION D'INVENTAIRE (ligne 35, INV3 ; lib/inventaireDeLaValidation.ts) : son justificatif est l'ÉTAT
// D'INVENTAIRE de l'exercice de sa régularisation (PCG, art. 1214-40 et 1214-41), et sa clé vers elle est sans action — une
// régularisation ne se retire qu'après ses lignes (`retirer_operation_inventaire`), et la base ne les écrit qu'avec elle :
// `operation_inventaire_id` ne tombe jamais à nul sous elles.
// NI UNE ÉCRITURE LIBRE DE L'EXPERT-COMPTABLE (ligne 26.9, EL3 ; conception 54, § 5.7) : son justificatif est l'ÉTAT DES
// ÉCRITURES LIBRES de son exercice (EL-Q8 (A)), et sa clé vers elle est sans action — la base ne retire l'écriture qu'après ses
// lignes (`retirer_ecriture_libre`) : `ecriture_libre_id` ne tombe jamais à nul sous elles. Elle ne touche ni la banque ni la
// caisse (EL-Q4 (A)).
// NI L'ÉCRITURE DE LA SORTIE D'UNE IMMOBILISATION (SORTIE3), le drapeau de la migration n° 30 levé : son justificatif est la
// sortie du registre à son jour, et sa clé vers la sortie part en cascade avec elle — `sortie_id` ne tombe jamais à nul.
// NI LE SOLDE D'OUVERTURE D'UN COMPTE BANCAIRE AJOUTÉ (BANQUE-NEUF-Q1 (A), conception 72), le drapeau de la préparée 69 levé :
// son justificatif est le relevé qui commence au jour d'ouverture du compte, et sa clé vers le compte est sans action — la base ne
// l'écrit, ne la change ni ne la retire que par `ecrire_solde_d_ouverture`. Sa ligne de banque n'a pas de mouvement par nature
// (comme l'éclatement) : elle ne rompt pas la piste.
export function rupturesPisteAudit(
  ecritures: EcritureBrouillon[],
  idsJustifies: ReadonlySet<string>,
  plan: PlanComptable,
  banques: BanquesDuDossier,
): RuptureAudit[] {
  const ruptures: RuptureAudit[] = []
  for (const ecriture of ecritures) {
    if (!ecriture.piece_id && !ecritureDuReleve(ecriture, idsJustifies) && !ecriture.immobilisation_id && !ecriture.vehicule_id
      && !ecriture.declaration_tva_id && !ecriture.cotisation_id && !ecriture.operation_caisse_id
      && !ecriture.ouverture_compte_bancaire_id && !ecriture.operation_inventaire_id && !ecriture.ecriture_libre_id
      && !estUneLigneDeSortie(ecriture) && !estUneLigneDuSoldeDOuverture(ecriture)) {
      ruptures.push({ ecriture, motif: 'sans_justificatif' })
    }
    // L'éclatement de l'ouverture n'a de mouvement par nature : il reporte des soldes de relevés, pas une opération.
    if (estUneBanque(ecriture.compte, plan, banques) === true && !ecriture.ligne_bancaire_id && !ecriture.ouverture_compte_bancaire_id
      && !estUneLigneDuSoldeDOuverture(ecriture)) {
      ruptures.push({ ecriture, motif: 'sans_mouvement' })
    }
  }
  return ruptures
}

// Ce que la colonne « Fichier justificatif » dit d'un mouvement justifié par le relevé : le relevé, sous la référence que le
// FEC lui donne (`referenceDuReleve`, « Relevé du JJ/MM/AAAA »), jamais le nom du fichier importé, qui peut nommer un patient
// (INAL4-Q1, 11/11/2026 ; la colonne d'une pièce ne le dit plus depuis JJ1Q1-Q1).
function justificatifDuReleve(ligne: Pick<LigneBancaire, 'date'>): string {
  return referenceDuReleve(ligne)
}

// L'écriture d'un mouvement justifié par le relevé : sans pièce, et sur un mouvement qui l'est.
function ecritureDuReleve(e: EcritureBrouillon, idsJustifies: ReadonlySet<string>): boolean {
  return !e.piece_id && !!e.ligne_bancaire_id && idsJustifies.has(e.ligne_bancaire_id)
}

// DÉLIBÉRÉMENT ABSENT : « l'écriture désigne une pièce qui n'est pas dans le jeu fourni ».
// L'appelant le plus naturel (EcrituresTab) ne charge que les pièces VALIDÉES ; une pièce repassée
// « à valider » ferait donc crier au loup sur un artefact de filtrage, pas sur une rupture. Un
// avertissement qui se trompe souvent finit par ne plus être lu — et c'est celui-là qu'on ne peut
// pas se permettre de ne plus lire. Le seul signal retenu ici est `piece_id` nul, qui ne dépend
// d'aucun jeu de données à côté.

export interface AbsenceFec {
  nb: number
  debit: number
  credit: number
}

// Ce que la Balance des comptes affiche et que le FEC ne contiendra pas — à dire AVANT de
// télécharger le fichier, pas après. Le format FEC est rigide : impossible d'y écrire une feuille
// « lignes manquantes » comme le pack Excel le fait pour ses pièces. Le seul endroit où ce livrable
// incomplet peut se déclarer est donc l'écran qui l'engendre.
//
// Les écritures des mouvements justifiés par le relevé, elles, y sont — au journal de banque, avec le
// relevé pour pièce (voir `genererFec`) —, comme les dotations aux amortissements, les forfaits kilométriques
// et la liquidation de la TVA, au journal des opérations diverses avec le tableau d'amortissement, le barème ou la
// CA3 pour pièce, et le paiement d'une échéance depuis le compte personnel, avec le relevé de ce compte — et une opération de
// la caisse (étape C3b), au journal des ventes ou des opérations diverses, avec le récapitulatif de son jour : l'écran ne
// l'exporte que sur une caisse lue en entier, qui rend chaque opération qu'une ligne cite. Et l'éclatement de l'ouverture
// de la banque (MCB5), au journal des opérations diverses, les relevés au 31 décembre pour pièce. Et une régularisation
// d'inventaire (INV3), au même journal, l'état d'inventaire de son exercice pour pièce. Et une écriture libre (EL3), au même
// journal, l'état des écritures libres de son exercice pour pièce : l'écran ne l'exporte que sur des écritures libres lues en
// entier, qui rendent chaque écriture qu'une ligne cite.
export function absenceFec(ecritures: EcritureBrouillon[], idsJustifies: ReadonlySet<string>): AbsenceFec {
  const horsFec = ecritures.filter((e) =>
    !e.piece_id && !ecritureDuReleve(e, idsJustifies) && !e.immobilisation_id && !e.vehicule_id && !e.declaration_tva_id
    && !e.cotisation_id && !e.operation_caisse_id && !e.ouverture_compte_bancaire_id && !e.operation_inventaire_id
    && !e.ecriture_libre_id && !estUneLigneDeSortie(e) && !estUneLigneDuSoldeDOuverture(e))
  return {
    nb: horsFec.length,
    debit: horsFec.filter((e) => e.sens === 'debit').reduce((somme, e) => somme + e.montant, 0),
    credit: horsFec.filter((e) => e.sens === 'credit').reduce((somme, e) => somme + e.montant, 0),
  }
}

// ═══ L'export de la piste ═══════════════════════════════════════════════════════════════════════
//
// Ce que la loi demande n'est pas un contrôle mais une PRODUCTION : depuis chaque écriture, remonter
// au justificatif et à l'opération réelle, et redescendre dans l'autre sens, de façon continue et
// chronologique. Les trois maillons existaient déjà en base ; ce qui manquait était de pouvoir les
// poser sur une table, ce qu'un vérificateur demande à voir.
//
// UNE SEULE TABLE, LES DEUX SENS DEDANS. Une ligne par écriture, plus une ligne par justificatif
// validé qu'aucune écriture ne cite. Tout tient donc dans un seul tableau chronologique, et chaque
// trou se lit dans la même colonne `manque` — plutôt qu'en deux listes que personne ne recoupe.
// C'est la même discipline que la feuille « Pièces manquantes » d'un pack : un livrable incomplet le
// dit, il ne se contente pas d'être incomplet.
//
// L'EMPREINTE EST LA PREUVE, PAS LE NOM DU FICHIER. `storage_hash` (SHA-256 du contenu) est ce qui
// atteste qu'on parle bien du même justificatif que le jour de la saisie : un nom de fichier se
// change, une empreinte non. Elle est nulle sur les pièces déposées avant l'introduction du champ,
// et la colonne le montre alors vide plutôt que de laisser croire à une preuve qui n'existe pas.

export interface LignePisteAudit {
  // L'écriture. Nuls/vides sur une ligne qui part d'un justificatif non comptabilisé.
  ecritureId: string | null
  date: string
  compte: string
  libelle: string
  debit: number
  credit: number
  // Le justificatif.
  pieceId: string | null
  pieceTiers: string | null
  pieceDate: string | null
  pieceMontantTtc: number | null
  pieceFichier: string | null
  pieceEmpreinte: string | null
  // L'opération réelle.
  mouvementDate: string | null
  mouvementLibelle: string | null
  mouvementMontant: number | null
  // Ce qui manque sur CETTE ligne, en clair. Vide quand la chaîne est complète.
  manque: string[]
  // La PART PERSONNELLE de la pièce (conception 64, § 8, point 3 ; `citationDeLaPartPersonnelle`), sur chaque ligne de la pièce
  // qui en porte une, comme son montant : son motif, sa trace et son montant, des nombres seulement. Absente sans part, ou les
  // parts absentes (le drapeau `PART_NON_DEDUCTIBLE_PREVUE` baissé) : la ligne d'hier.
  partPersonnelle?: string
}

// `pieces` doit contenir les pièces VALIDÉES du dossier : ce sont les seules dont l'absence
// d'écriture est une information (une pièce « à valider » est la corbeille d'arrivée, la signaler
// noierait le signal — même raison que `piecesValideesSansCategorie` dans controles.ts).
//
// `aNouveaux` porte l'ouverture de l'exercice exporté (`ouvertureDeLExercice`, lib/reportDesSoldes.ts) : la
// balance reprise s'il est celui de la reprise (voir lib/aNouveaux.ts), les soldes reportés s'il suit un
// exercice validé. Leur justificatif est la balance reprise, et son EMPREINTE est la preuve de ce qui a été
// repris — exactement comme celle d'une pièce ; ou l'exercice validé dont viennent les soldes, et son empreinte
// chaînée (`exercices_valides.empreinte`) le maillon entre la fin d'un exercice et le début du suivant. Rien ne
// leur manque : un à-nouveau n'a ni pièce ni mouvement bancaire, par nature, et les en déclarer privés ferait lire
// une rupture là où la chaîne est complète.
//
// Le justificatif d'un mouvement JUSTIFIÉ PAR LE RELEVÉ (ligne 26.6, `mouvementJustifieParLeReleve` :
// affecté, rapproché d'un emprunt ou d'une échéance de cotisation, ventilé, écrit sur un compte de bilan ou
// classé en virement personnel) est le relevé qui le porte : son écriture n'a pas de pièce, et ce n'est pas une rupture.
// `lignesBancaires` suffit à le savoir — l'export relit le relevé en entier.
//
// Le justificatif d'une DOTATION AUX AMORTISSEMENTS est le TABLEAU D'AMORTISSEMENT du bien, que le
// registre permet de nommer ; la facture d'acquisition du bien en est la preuve, et son empreinte est
// rendue avec lui. Une dotation dont le bien a perdu sa facture le dit : c'est l'amortissement d'une
// dépense que plus rien ne justifie (voir `immobilisationSansJustificatif`). Obligatoire, sans valeur par
// défaut : l'oublier ferait nommer chaque dotation « bien hors du jeu chargé ».
//
// Le justificatif d'une OPÉRATION DE LA CAISSE (ligne 26.6, étape C3b) — une recette en espèces, des espèces rendues, un
// apport ou un prélèvement de l'exploitant — est le BROUILLARD DE CAISSE du praticien, au jour de l'opération : le
// récapitulatif de ce jour (PCG, art. 1032-2), tenu hors de l'application, qui n'en garde aucun fichier (la décision du
// 24/09/2026, et le secret : BOI-BNC-DECLA-10-20, § 280). Sans empreinte, comme le paiement d'une échéance depuis le compte
// personnel : la colonne reste vide plutôt que de laisser croire à une preuve. Rien ne lui « manque » : sa ligne est à sa
// place, et la Vue d'ensemble dit à part une opération dont l'écriture ne suit plus (`caisse-a-reprendre`).
//
// Le justificatif d'un FORFAIT KILOMÉTRIQUE est le BARÈME de l'exercice appliqué au kilométrage de la ligne
// du cadre 7 qu'il désigne : `vehicules` permet de les nommer. Rien n'en a d'empreinte, la colonne reste vide.
//
// Le justificatif d'une ligne d'une VENTE FACTURÉE (ligne 28.6, chantier EC-Q3, étape VF4c2 ; conception, § 8 et § 14) :
//   - d'une facture ou d'un avoir, le DOCUMENT lui-même — son numéro, son client, sa date, son TTC —, et pour preuve
//     l'empreinte de son EXEMPLAIRE désigné (`pieces.facture_id` : l'original revenu de la plateforme, ou le PDF), à défaut
//     celle du CII TRANSMIS (`transmissions_factures.sha256`, une transmission déposée ou acceptée) ; sans l'un ni l'autre,
//     la colonne reste VIDE, jamais remplacée par un nom ;
//   - d'un encaissement ou d'une contre-passation, son REGISTRE (`encaissements_factures`) — sa date, son moyen, son
//     montant, la facture qu'il règle —, et son MOUVEMENT s'il en cite un, dans les colonnes de l'opération réelle ;
//   - d'un mouvement que ses encaissements classent, le RELEVÉ qui le porte, comme un mouvement justifié par le relevé.
// Rien ne lui « manque » tant que sa ligne se rattache à son écriture composée (`rattachementDesVentes`) ; une ligne que la
// composition ne rend plus telle quelle (« à réécrire » ou « à retirer ») le dit, avec son justificatif quand même.
// Obligatoire, sans valeur par défaut : l'oublier ferait dire « justificatif manquant » à chaque vente d'un dossier qui a
// basculé.
export interface JustificatifsDesVentes extends VentesFactureesDesExports {
  /** Les pièces désignées exemplaires d'une facture ou d'un avoir, quel que soit leur statut : leur dépôt et leur empreinte,
   *  jamais leur nom (`designationDUnePiece`, JJ1Q1-Q1). */
  exemplaires: readonly Pick<Piece, 'id' | 'facture_id' | 'date_piece' | 'created_at' | 'storage_hash'>[]
  /**
   * Les pièces citées par une facture reprise, lien actif (étape A8c4 ; lib/facturesSources.ts) : en trésorerie, elles ne
   * s'écrivent qu'à leurs paiements. Sans écriture, une telle pièce n'en « manque » pas : le registre de sa facture
   * reprise règle son reste. Obligatoires, sans valeur par défaut.
   */
  piecesCitees: PiecesCitees
  /** Les transmissions des factures du dossier : l'empreinte du CII déposé, et la plateforme qui l'a reçu. */
  transmissions: readonly Pick<TransmissionFacture, 'id' | 'facture_id' | 'etat' | 'sha256' | 'hote'>[]
}

export interface RegistreAudit {
  immobilisations: readonly Immobilisation[]
  // Les factures d'acquisition, cherchées parmi TOUTES les pièces validées et non parmi celles de
  // l'exercice : un bien acheté en 2025 s'amortit encore en 2026, et sa facture est la preuve de sa
  // dotation 2026. Cherchées dans `pieces`, elles auraient manqué à chaque exercice après le premier.
  factures: readonly Piece[]
  // Les lignes du cadre 7. Obligatoires, sans valeur par défaut : les oublier ferait nommer chaque forfait
  // « véhicule hors du jeu chargé ».
  vehicules: readonly VehiculeDossier[]
  // Les ventes facturées et leurs preuves (ci-dessus).
  ventes: JustificatifsDesVentes
  // Les opérations de la caisse du dossier, lues en entier (lib/controlesDeLaCaisse.ts), ou la caisse absente : le paiement
  // d'une pièce par la caisse (étape C9a) se cite à sa ligne de caisse. Obligatoires, sans valeur par défaut : les oublier
  // ferait dire « opération de caisse hors du jeu chargé » à chaque paiement en espèces.
  caisse: OperationsDeCaisse
  // Le plan du dossier (ligne 43, conception § 2.4) : une ligne de banque sans mouvement se reconnaît au compte de SA
  // banque. Obligatoire, sans valeur par défaut : au compte par défaut, sous un autre plan, elle ne manquerait de rien.
  plan: PlanComptable
  // Les banques du dossier (MCB5, quatrième partie ; lib/banqueDuMouvement.ts) : la ligne du 512 propre d'un compte bancaire
  // sans mouvement manque aussi du sien. Obligatoire : oubliées, celles d'un second compte ne manqueraient de rien.
  banques: BanquesDuDossier
  // Les écritures libres du dossier, lues en entier, et l'adresse de qui les a écrites (EL3 ; lib/ecrituresLibresDesExports.ts).
  // FACULTATIVES, et leur absence est l'état du drapeau baissé (`ECRITURES_LIBRES_PREVUES`) : aucune ligne ne cite alors une
  // écriture libre. Oubliées le drapeau levé, une telle ligne le dit (« écriture libre hors du jeu chargé »), jamais muette.
  ecrituresLibres?: EcrituresLibresDesExports
  // L'ouverture du DOSSIER : la date de sa balance reprise (la table `a_nouveaux`), nulle pour un dossier né dans
  // l'application — jamais l'ouverture de l'exercice exporté, que `aNouveaux` porte. Un bien acquis avant elle s'inscrit sans
  // pièce (IMMO-Q2, `bienReprisSansPiece`) : la balance reprise porte sa valeur, et sa dotation ne manque d'aucune facture.
  // Obligatoire, sans valeur par défaut, comme pour la Vue d'ensemble (`immobilisationsSansJustificatif`) : oubliée, chaque
  // dotation d'un bien repris se disait rompue dans la piste exportée (la troisième passe de la répétition).
  ouverture: string | null
  // Les relevés contrôlés du dossier, lus en entier, que cite le solde d'ouverture d'un compte bancaire ajouté (BANQUENEUF3-Q1 (A) ;
  // lib/soldeDOuvertureDesExports.ts). FACULTATIFS, comme les écritures libres : absents le drapeau baissé (`SOLDE_D_OUVERTURE_PREVU`),
  // aucune ligne n'en est un ; oubliés le drapeau levé, la ligne le dit (« relevé hors du jeu chargé »), jamais muette.
  relevesDesSoldesDOuverture?: RelevesDesSoldesDOuverture
}

// LA PISTE D'AUDIT NE NOMME PAS UN PATIENT (JJ1Q1-Q1, tranchée par le cabinet le 07/11/2026 sur la recommandation ;
// HISTORIQUE.md, « JJ1Q1-Q1 : LA PISTE D'AUDIT NE NOMME PLUS UN PATIENT »). La piste part avec le FEC chez l'expert-comptable
// et, sur demande, chez l'administration ; chez un praticien, trois de ses colonnes pouvaient nommer un patient (CGI, art. 99 ;
// code pénal, art. 226-13 ; BOI-BNC-DECLA-10-20, § 280). Aucune règle n'est écrite ici, chacune est celle d'ailleurs :
//   - « Libellé bancaire » : le libellé du mouvement tel que l'écriture d'un mouvement du relevé l'écrit
//     (`libelleDeLEcritureDuReleve`, lib/libellesDuReleve.ts, JJ1-Q1) — un crédit, ou un débit dont une écriture porte un
//     produit ou un client, sous sa date ; tout autre débit, le texte de la banque. Les comptes sont ceux des écritures qui
//     citent le mouvement, de celles de leurs pièces, et de celles des encaissements qui le citent (`comptesDesMouvements`) ;
//   - « Tiers » d'une facture ou d'un encaissement : le client seulement quand c'est une entreprise (`nomDuClientEcrit`,
//     lib/libellesDesVentes.ts, le prédicat d'IdClient, FEC22-Q7) ; sinon la colonne se tait ;
//   - « Fichier justificatif » : jamais le nom du fichier déposé, mais sa date de dépôt à Paris et les huit premiers
//     caractères de l'empreinte que la pièce porte déjà (`designationDUnePiece`) ; sans empreinte, la pièce le dit, et sa
//     PieceRef (EXPDEMO-Q3 (A)). Le
//     libellé d'une pièce sans écriture, qui retombait sur lui, suit depuis JJ1Q1-Q2 la règle de ses écritures
//     (`libelleDUnePiece` : « Pièce du JJ/MM/AAAA » sans fournisseur lu).
// Rien ne change en base, ni dans le FEC, ni à l'écran : le relevé importé garde son texte.

// La longueur de l'empreinte courte (`LONGUEUR_DE_L_EMPREINTE_COURTE`, lib/fec.ts) est celle de PieceRef (JJ1Q1-Q3) : le
// FEC et la piste désignent la même pièce par les mêmes huit caractères ; son SHA-256 entier a sa colonne ici.

/** Ce que la piste dit d'une pièce à la place du nom de son fichier : son dépôt, au jour de Paris, et son empreinte courte.
 *  Sans empreinte de la forme d'un SHA-256 (`sha256DeLaPiece` nul : absente, ou d'une autre forme), la pièce le dit et se
 *  désigne par sa PieceRef, tirée par la fonction même du FEC (`referenceDUnePiece`) : le lecteur la retrouve dans le FEC et
 *  dans l'archive des justificatifs sous les mêmes caractères (EXPDEMO-Q3 (A), 02/12/2026). */
export function designationDUnePiece(piece: Pick<Piece, 'id' | 'date_piece' | 'created_at' | 'storage_hash'>): string {
  const depot = formatDate(dateAParis(piece.created_at))
  return sha256DeLaPiece(piece.storage_hash) === null
    ? `Pièce déposée le ${depot}, sans empreinte, référence ${referenceDUnePiece(piece)}`
    : `Pièce déposée le ${depot}, empreinte ${empreinteCourte(piece.storage_hash)}`
}

/** L'empreinte que la colonne « Empreinte SHA-256 » imprime : soixante-quatre chiffres hexadécimaux, sinon rien — une valeur
 *  d'une autre forme n'est pas un SHA-256, et la colonne ne l'affirme pas (EXPDEMO, relevé sur le dossier de démonstration). */
export function sha256DeLaPiece(storageHash: string | null | undefined): string | null {
  const empreinte = (storageHash ?? '').trim()
  return /^[0-9a-f]{64}$/i.test(empreinte) ? empreinte : null
}

/** Les comptes de l'écriture de chaque mouvement cité, tels que `libelleDeLEcritureDuReleve` les lit. */
function comptesDesMouvements(ecritures: readonly EcritureBrouillon[], index: IndexDesFactures): Map<string, string[]> {
  const comptesParPiece = new Map<string, string[]>()
  for (const e of ecritures) {
    if (e.piece_id) comptesParPiece.set(e.piece_id, [...(comptesParPiece.get(e.piece_id) ?? []), e.compte])
  }
  const comptes = new Map<string, string[]>()
  const ajouter = (mouvementId: string, ajout: readonly string[]) =>
    comptes.set(mouvementId, [...(comptes.get(mouvementId) ?? []), ...ajout])
  for (const e of ecritures) {
    if (e.ligne_bancaire_id) ajouter(e.ligne_bancaire_id, [e.compte, ...(e.piece_id ? comptesParPiece.get(e.piece_id) ?? [] : [])])
    const enc = e.encaissement_id == null ? undefined : index.encaissements.get(e.encaissement_id)
    if (enc?.ligne_bancaire_id) ajouter(enc.ligne_bancaire_id, [e.compte])
  }
  return comptes
}

// LE PAIEMENT D'UNE PIÈCE PAR LA CAISSE (étape C9a ; CAISSE-Q4, (B)) : sa ligne de caisse est jugée par sa PIÈCE, comme la
// contrepartie de banque — la pièce pour justificatif —, et l'opération réelle qu'elle cite est le paiement par la caisse :
// sa date, son montant signé comme le relevé, et ce qu'il est (« Paiement en espèces par la caisse », qui l'a saisi —
// le cabinet ou le client, jamais un nom —, et le brouillard du praticien de ce jour, tenu hors de l'application). Le
// relevé n'y est pour rien : les espèces n'y sont pas passées.
function libelleDuPaiementParLaCaisse(operation: Pick<OperationCaisse, 'date' | 'origine'>): string {
  const qui = operation.origine === 'client' ? 'saisi par le client' : 'saisi par le cabinet'
  return `Paiement en espèces par la caisse, ${qui} — ${justificatifDeLaCaisse(operation.date)}`
}

export function pisteAudit(
  ecritures: EcritureBrouillon[],
  pieces: Piece[],
  lignesBancaires: LigneBancaire[],
  aNouveaux: readonly ANouveau[],
  registre: RegistreAudit,
  // La part personnelle des pièces (conception 64, § 8, point 3 ; lib/partsPersonnellesDesMoteurs.ts), sans défaut : celles que la
  // génération a écrites au compte de l'exploitant, citées sur les lignes de leur pièce. Absentes (le drapeau baissé), rien n'est
  // cité, ni sur une pièce qui porterait la colonne : la piste d'hier, à l'octet.
  parts: PartsPersonnelles,
): LignePisteAudit[] {
  const pieceParId = new Map(pieces.map((p) => [p.id, p]))
  const ligneParId = new Map(lignesBancaires.map((l) => [l.id, l]))
  const bienParId = new Map(registre.immobilisations.map((i) => [i.id, i]))
  const factureParId = new Map(registre.factures.map((p) => [p.id, p]))
  const vehiculeParId = new Map(registre.vehicules.map((v) => [v.id, v]))
  const operationParId = new Map(operationsDe(registre.caisse).map((o) => [o.id, o]))
  const libres = registre.ecrituresLibres ?? ECRITURES_LIBRES_ABSENTES
  const libreParId = indexDesEcrituresLibres(libres)
  const auteurs = libres.etat === 'lues' ? libres.auteurs : new Map<string, string>()
  const piecesCitees = new Set(ecritures.map((e) => e.piece_id).filter((id): id is string => !!id))
  const ventes = rattachementDesVentes(ecritures, registre.ventes.ecritures)
  const index = indexDesFactures(registre.ventes)
  const comptesParMouvement = comptesDesMouvements(ecritures, index)
  const libelleDuMouvement = (m: LigneBancaire) => libelleDeLEcritureDuReleve(m, comptesParMouvement.get(m.id) ?? [])
  // Le 512 que chaque paire de l'éclatement ouvre : sa ligne qui n'est pas au compte du rôle.
  const comptesDesOuvertures = new Map(ecritures
    .filter((e) => e.ouverture_compte_bancaire_id && e.compte !== registre.plan.banque)
    .map((e) => [`${e.date}|${e.ouverture_compte_bancaire_id}`, e.compte]))

  // La part personnelle d'une pièce, citée sur chacune de ses lignes ; rien sans part (la clé absente, la ligne d'hier).
  const partDeLaPiece = (piece: Piece | null): Pick<LignePisteAudit, 'partPersonnelle'> => {
    const citation = piece ? citationDeLaPartPersonnelle(piece, parts) : null
    return citation === null ? {} : { partPersonnelle: citation }
  }

  const depuisEcritures = ecritures.map((e): LignePisteAudit => {
    if (porteUneSourceDeVente(e) || ventes.has(e.id)) {
      return ligneDUneVenteFacturee(e, ventes.get(e.id) ?? null, index, registre.ventes, ligneParId, libelleDuMouvement)
    }
    if (!e.piece_id && !e.ligne_bancaire_id && e.immobilisation_id) return ligneDeDotation(e, bienParId, factureParId, registre.ouverture)
    if (!e.piece_id && !e.ligne_bancaire_id && e.vehicule_id) return ligneDuForfait(e, vehiculeParId)
    if (!e.piece_id && !e.ligne_bancaire_id && e.declaration_tva_id) return ligneDeLiquidation(e)
    if (!e.piece_id && !e.ligne_bancaire_id && e.cotisation_id) return ligneDuPaiementPersonnel(e)
    if (!e.piece_id && !e.ligne_bancaire_id && e.operation_caisse_id) return ligneDeLaCaisse(e)
    if (!e.piece_id && !e.ligne_bancaire_id && e.operation_inventaire_id) return ligneDUneRegularisation(e)
    if (!e.piece_id && !e.ligne_bancaire_id && e.ecriture_libre_id) {
      const libre = libreParId.get(e.ecriture_libre_id) ?? null
      const citee = libre?.piece_citee_id ? pieceParId.get(libre.piece_citee_id) ?? factureParId.get(libre.piece_citee_id) ?? null : null
      return ligneDUneEcritureLibre(e, libre, citee, auteurs)
    }
    if (!e.piece_id && !e.ligne_bancaire_id && estUneLigneDeSortie(e)) return ligneDeLaSortie(e)
    if (!e.piece_id && !e.ligne_bancaire_id && estUneLigneDuSoldeDOuverture(e)) return ligneDuSoldeDOuverture(e, registre.relevesDesSoldesDOuverture)
    if (!e.piece_id && !e.ligne_bancaire_id && e.ouverture_compte_bancaire_id) {
      return ligneDeLOuvertureEclatee(e, comptesDesOuvertures.get(`${e.date}|${e.ouverture_compte_bancaire_id}`) ?? null)
    }
    const piece = e.piece_id ? pieceParId.get(e.piece_id) ?? null : null
    const mouvement = e.ligne_bancaire_id ? ligneParId.get(e.ligne_bancaire_id) ?? null : null
    const releve = !e.piece_id && mouvement && mouvementJustifieParLeReleve(mouvement) ? mouvement : null
    const manque: string[] = []
    if (!e.piece_id) { if (!releve) manque.push('justificatif') }
    // Distinguer « le lien est nul » de « le lien pointe une ligne absente du jeu fourni » : la
    // seconde n'est pas une rupture, c'est un filtre de l'appelant. Le dire autrement ferait passer
    // un artefact de chargement pour un défaut comptable.
    else if (!piece) manque.push('justificatif hors du jeu chargé')
    if (estUneBanque(e.compte, registre.plan, registre.banques) === true && !e.ligne_bancaire_id) manque.push('mouvement bancaire')
    // Même distinction côté banque. Avec `ON DELETE SET NULL` sur les deux clés, un mouvement
    // supprimé met le lien à NULL et tombe dans la branche précédente : ce cas-ci ne peut donc venir
    // que d'un jeu de lignes restreint par l'appelant. Le dire plutôt que de laisser trois colonnes
    // vides s'expliquer toutes seules — une colonne vide non commentée se lit comme une absence de
    // preuve, ce qui est exactement ce qu'un export de piste d'audit ne doit pas laisser croire.
    else if (e.ligne_bancaire_id && !mouvement) manque.push('mouvement hors du jeu chargé')
    // La ligne de caisse d'un paiement par la caisse : son opération, lue avec la caisse, ou la même distinction.
    const parLaCaisse = e.piece_id && e.operation_caisse_id ? operationParId.get(e.operation_caisse_id) ?? null : null
    if (e.piece_id && e.operation_caisse_id && !parLaCaisse) manque.push('opération de caisse hors du jeu chargé')

    return {
      ecritureId: e.id,
      date: e.date,
      compte: e.compte,
      libelle: e.libelle,
      debit: e.sens === 'debit' ? e.montant : 0,
      credit: e.sens === 'credit' ? e.montant : 0,
      pieceId: piece?.id ?? null,
      // Le tiers d'une pièce de vente se tait (JJ1-Q1, comme VF9C-Q1 pour l'assistant et FEC22-Q7 pour le FEC) : chez un
      // praticien, l'OCR y lit un patient. Celui d'un achat reste, le fournisseur.
      pieceTiers: tiersAuFec(piece ?? undefined).tiers,
      pieceDate: piece?.date_piece ?? releve?.date ?? null,
      pieceMontantTtc: piece?.montant_ttc ?? null,
      // Le relevé n'a pas d'empreinte connue ici : le mouvement n'est relié qu'au NOM du fichier
      // importé. La colonne reste vide plutôt que de laisser croire à une preuve d'intégrité. Une pièce se désigne par son
      // dépôt et son empreinte courte, jamais par le nom de son fichier (JJ1Q1-Q1).
      pieceFichier: piece ? designationDUnePiece(piece) : releve ? justificatifDuReleve(releve) : null,
      pieceEmpreinte: sha256DeLaPiece(piece?.storage_hash),
      mouvementDate: mouvement?.date ?? parLaCaisse?.date ?? null,
      mouvementLibelle: mouvement ? libelleDuMouvement(mouvement) : parLaCaisse ? libelleDuPaiementParLaCaisse(parLaCaisse) : null,
      mouvementMontant: mouvement?.montant ?? parLaCaisse?.montant ?? null,
      manque,
      ...partDeLaPiece(piece),
    }
  })

  // L'autre sens : un justificatif validé que rien ne comptabilise. Sa ligne porte la pièce et rien
  // de l'écriture — c'est justement ce qui manque. SAUF L'EXEMPLAIRE D'UNE FACTURE SOURCE (étape VF4c2) : la vente est
  // comptée par la facture, et lui n'a pas d'écriture à lui — le dire « sans écriture » ferait écrire une vente deux fois.
  const exemplaireDUneSource = (p: Piece) => {
    const f = p.facture_id == null ? undefined : index.factures.get(p.facture_id)
    return f !== undefined && f.source_de_la_vente === true ? f : null
  }
  // La pièce citée par une facture reprise (A8c4) : une pièce sans écriture ici n'a pas de paiement que le brouillon écrirait
  // — en engagement, elle s'écrit toujours à sa date, et n'arrive pas ici.
  const regleeParSaReprise = (p: Piece) => resteRegleParSaReprise(p, registre.ventes.piecesCitees, 'tresorerie')
  const depuisPieces = pieces
    .filter((p) => !piecesCitees.has(p.id))
    .map((p): LignePisteAudit => ({
      ecritureId: null,
      date: p.date_piece ?? '',
      compte: '',
      libelle: exemplaireDUneSource(p)
        ? `Exemplaire de : ${nomDuDocument(exemplaireDUneSource(p)!)} — la vente est comptée par la facture`
        : regleeParSaReprise(p)
        ? 'Réglée par le registre de sa facture reprise — seuls ses paiements d’avant la reprise s’écrivent'
        // Une pièce de vente, « Recette du JJ/MM/AAAA », jamais le tiers lu (JJ1-Q1, la règle de FEC22-Q7) ; un achat, son
        // fournisseur, sinon « Pièce du JJ/MM/AAAA » comme ses écritures, jamais le nom de son fichier (JJ1Q1-Q2) : sa
        // désignation reste dans sa colonne.
        : libelleDUnePiece(p),
      debit: 0,
      credit: 0,
      pieceId: p.id,
      pieceTiers: tiersAuFec(p).tiers,
      pieceDate: p.date_piece,
      pieceMontantTtc: p.montant_ttc,
      pieceFichier: designationDUnePiece(p),
      pieceEmpreinte: sha256DeLaPiece(p.storage_hash),
      mouvementDate: null,
      mouvementLibelle: null,
      mouvementMontant: null,
      // Une pièce sans date n'appartient à aucun exercice : elle apparaîtra donc dans l'export de
      // CHACUN d'eux (l'appelant ne peut pas la rattacher à l'un sans la retirer des autres, et la
      // taire serait pire — c'est la règle de la feuille « Pièces sans date » d'un pack). Le manque
      // est nommé pour que sa présence ne se lise jamais comme « elle est de cet exercice-là ».
      manque: exemplaireDUneSource(p) || regleeParSaReprise(p) ? [] : p.date_piece ? ['écriture'] : ['écriture', 'date'],
      ...partDeLaPiece(p),
    }))

  const depuisANouveaux = aNouveaux.map((a): LignePisteAudit => ({
    ecritureId: a.id,
    date: a.date,
    compte: a.compte,
    libelle: libelleEcritureANouveau(a),
    debit: a.sens === 'debit' ? a.montant : 0,
    credit: a.sens === 'credit' ? a.montant : 0,
    pieceId: null,
    pieceTiers: null,
    pieceDate: null,
    pieceMontantTtc: null,
    pieceFichier: a.source_nom,
    pieceEmpreinte: a.source_empreinte,
    mouvementDate: null,
    mouvementLibelle: null,
    mouvementMontant: null,
    manque: [],
  }))

  // Chronologique, comme l'exige une piste d'audit. Les lignes sans date (justificatif dont la date
  // n'a pas été lue) remontent en tête plutôt que de se perdre au milieu : une date absente est
  // précisément ce qu'il faut voir. `compte` puis `ecritureId` départagent à date égale, pour que
  // deux exports du même brouillon soient identiques — l'ordre de retour d'une requête ne l'est pas.
  return [...depuisANouveaux, ...depuisEcritures, ...depuisPieces].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.compte.localeCompare(b.compte) ||
      (a.ecritureId ?? a.pieceId ?? '').localeCompare(b.ecritureId ?? b.pieceId ?? ''),
  )
}

// Ce qui manque à une ligne d'une vente facturée que la composition ne rend plus telle quelle : son justificatif existe,
// c'est l'écriture qui n'est plus celle que sa source commande — la section « Ventes facturées » de l'onglet Écritures la
// dit « à réécrire » ou « à retirer », et le FEC la laisse dehors.
export const MANQUE_ECRITURE_PERIMEE = 'écriture qui n’est plus celle de sa source (à réécrire ou à retirer)'

const libelleDuMoyen = (moyen: string) => (MOYENS_ENCAISSEMENT.find((m) => m.moyen === moyen)?.libelle ?? moyen).toLowerCase()

// La ligne d'une vente facturée : sa facture, son registre ou son relevé pour justificatif (voir `JustificatifsDesVentes`).
function ligneDUneVenteFacturee(
  e: EcritureBrouillon,
  vente: EcritureVenteFacturee | null,
  index: IndexDesFactures,
  justificatifs: JustificatifsDesVentes,
  ligneParId: ReadonlyMap<string, LigneBancaire>,
  libelleDuMouvement: (m: LigneBancaire) => string,
): LignePisteAudit {
  // Une ligne de banque d'une vente facturée porte son mouvement par construction (la composition le pose sur elle) : rien
  // à vérifier là qu'une ligne rattachée ne garantisse déjà.
  const manque: string[] = []
  if (vente === null) manque.push(MANQUE_ECRITURE_PERIMEE)
  const base = {
    ecritureId: e.id, date: e.date, compte: e.compte, libelle: e.libelle,
    debit: e.sens === 'debit' ? e.montant : 0, credit: e.sens === 'credit' ? e.montant : 0, pieceId: null,
  }
  const sansJustificatif = { pieceTiers: null, pieceDate: null, pieceMontantTtc: null, pieceFichier: null, pieceEmpreinte: null }
  const operation = (mouvementId: string | null) => {
    const m = mouvementId == null ? null : ligneParId.get(mouvementId) ?? null
    // Même distinction qu'ailleurs : un mouvement cité mais absent du jeu chargé est un filtre de l'appelant.
    if (mouvementId != null && m === null) manque.push('mouvement hors du jeu chargé')
    return { mouvementDate: m?.date ?? null, mouvementLibelle: m ? libelleDuMouvement(m) : null, mouvementMontant: m?.montant ?? null }
  }

  if (e.facture_id != null) {
    const doc = index.factures.get(e.facture_id)
    if (!doc) {
      manque.push('justificatif hors du jeu chargé')
      return { ...base, ...sansJustificatif, ...operation(null), manque }
    }
    const exemplaires = justificatifs.exemplaires.filter((p) => p.facture_id === doc.id)
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    // Une seule transmission ACTIVE par facture (la base le garantit) ; seule une transmission déposée ou acceptée a remis
    // le CII à la plateforme.
    const transmis = justificatifs.transmissions.find((t) => t.facture_id === doc.id && (t.etat === 'depose' || t.etat === 'accepte'))
    const empreintes = exemplaires.map((p) => sha256DeLaPiece(p.storage_hash)).filter((h): h is string => h !== null)
    const preuve = exemplaires.length > 0 ? ` — exemplaire : ${exemplaires.map(designationDUnePiece).join(', ')}`
      : transmis ? ` — CII transmis à ${transmis.hote}` : ''
    return {
      // Le client, seulement quand c'est une entreprise (JJ1Q1-Q1, le prédicat d'IdClient).
      ...base, pieceTiers: nomDuClientEcrit(doc), pieceDate: doc.date_emission, pieceMontantTtc: doc.montant_ttc,
      pieceFichier: `${nomDuDocument(doc)}${preuve}`,
      pieceEmpreinte: exemplaires.length > 0 ? (empreintes.length > 0 ? empreintes.join(' ; ') : null) : transmis?.sha256 ?? null,
      ...operation(null), manque,
    }
  }
  if (e.encaissement_id != null) {
    const enc = index.encaissements.get(e.encaissement_id)
    if (!enc) {
      manque.push('justificatif hors du jeu chargé')
      return { ...base, ...sansJustificatif, ...operation(null), manque }
    }
    const facture = index.factures.get(enc.facture_id)
    const quoi = enc.annule_id == null ? 'encaissement' : 'contre-passation'
    return {
      ...base, pieceTiers: facture ? nomDuClientEcrit(facture) : null, pieceDate: enc.date_encaissement, pieceMontantTtc: enc.montant,
      pieceFichier: `Registre des encaissements : ${quoi} du ${formatDate(enc.date_encaissement)} (${libelleDuMoyen(enc.moyen)}) — `
        + (facture ? nomDuDocument(facture) : 'facture non lue'),
      pieceEmpreinte: null, ...operation(enc.ligne_bancaire_id), manque,
    }
  }
  // Une ligne d'un mouvement que ses encaissements classent : le relevé.
  const m = e.ligne_bancaire_id ? ligneParId.get(e.ligne_bancaire_id) ?? null : null
  return {
    ...base, pieceTiers: null, pieceDate: m?.date ?? null, pieceMontantTtc: null,
    pieceFichier: m ? justificatifDuReleve(m) : null, pieceEmpreinte: null, ...operation(e.ligne_bancaire_id), manque,
  }
}

// La ligne de l'écriture de la sortie d'une immobilisation (SORTIE3 ; lib/sortiesDesExports.ts), le drapeau de la migration n° 30
// levé : pour justificatif, la sortie du registre à son jour — la pièce du FEC —, l'acte de cession ou l'attestation de retrait que
// le cabinet garde à côté. Tout se tire de la ligne : ni le bien, ni l'acquéreur (jamais gardé). Rien du relevé : en trésorerie, le
// prix entre par le crédit du relevé classé au 757, qui a sa propre ligne.
// La ligne du solde d'ouverture d'un compte ajouté : le relevé qui commence au jour d'ouverture du compte pour justificatif, cité
// par sa période et son solde initial LUS EN BASE (BANQUENEUF3-Q1 (A)) ; l'empreinte de son fichier se dit non gardée, sauf le
// drapeau de la préparée n° 191 levé (BANQUENEUF4-Q1 (A)) : celle que l'import a gardée, relevé par relevé, et dans la colonne de
// l'empreinte du justificatif (`citationDesRelevesDuSoldeDOuverture`). Aucun relevé lu qui la justifie (retiré depuis) : la ligne
// manque de son justificatif ; les relevés absents du jeu chargé, elle le dit.
function ligneDuSoldeDOuverture(e: EcritureBrouillon, releves: RelevesDesSoldesDOuverture | undefined): LignePisteAudit {
  const cites = releves ? relevesDuSoldeDOuverture(e, releves) : []
  const manque = !releves ? ['relevé hors du jeu chargé'] : cites.length === 0 ? ['relevé contrôlé introuvable'] : []
  const citation = citationDesRelevesDuSoldeDOuverture(cites)
  return {
    ecritureId: e.id, date: e.date, compte: e.compte, libelle: e.libelle,
    debit: e.sens === 'debit' ? e.montant : 0, credit: e.sens === 'credit' ? e.montant : 0,
    pieceId: null, pieceTiers: null, pieceDate: e.date, pieceMontantTtc: null,
    pieceFichier: `${referenceDuSoldeDOuverture(e.date)} du compte bancaire ajouté (son solde initial)${citation.texte}`,
    pieceEmpreinte: citation.empreinte,
    mouvementDate: null, mouvementLibelle: null, mouvementMontant: null, manque,
  }
}

function ligneDeLaSortie(e: EcritureBrouillon): LignePisteAudit {
  return {
    ecritureId: e.id, date: e.date, compte: e.compte, libelle: e.libelle,
    debit: e.sens === 'debit' ? e.montant : 0, credit: e.sens === 'credit' ? e.montant : 0,
    pieceId: null, pieceTiers: null, pieceDate: e.date, pieceMontantTtc: null,
    pieceFichier: `Registre des immobilisations : ${referenceDeLaSortie(e.date)}`, pieceEmpreinte: null,
    mouvementDate: null, mouvementLibelle: null, mouvementMontant: null, manque: [],
  }
}

// La ligne d'une dotation : le tableau d'amortissement pour justificatif, au 31 décembre, et la facture
// d'acquisition du bien pour preuve — son nom et son empreinte. Rien du relevé : une dotation ne se paie
// pas.
function ligneDeDotation(
  e: EcritureBrouillon,
  bienParId: ReadonlyMap<string, Immobilisation>,
  factureParId: ReadonlyMap<string, Piece>,
  ouverture: string | null,
): LignePisteAudit {
  const bien = bienParId.get(e.immobilisation_id!) ?? null
  const facture = bien?.piece_id ? factureParId.get(bien.piece_id) ?? null : null
  const repris = bien !== null && bienReprisSansPiece(bien, ouverture)
  const manque: string[] = []
  // Même distinction qu'ailleurs : un lien nul est une rupture, un lien vers une ligne absente du jeu
  // chargé est un filtre de l'appelant. Un bien repris n'a pas de facture au registre : la balance reprise est sa preuve.
  if (!bien) manque.push('bien hors du jeu chargé')
  else if (!bien.piece_id && !repris) manque.push('facture d’acquisition')
  else if (bien.piece_id && !facture) manque.push('facture d’acquisition hors du jeu chargé')
  const tableau = `Tableau d'amortissement : ${bien?.libelle ?? 'bien'}${repris && ouverture ? ` — bien repris à l’ouverture du ${formatDate(ouverture)}` : ''}`
  return {
    ecritureId: e.id,
    date: e.date,
    compte: e.compte,
    libelle: e.libelle,
    debit: e.sens === 'debit' ? e.montant : 0,
    credit: e.sens === 'credit' ? e.montant : 0,
    pieceId: facture?.id ?? null,
    pieceTiers: facture?.tiers ?? null,
    pieceDate: e.date,
    pieceMontantTtc: null,
    pieceFichier: facture ? `${tableau} — facture : ${designationDUnePiece(facture)}` : tableau,
    pieceEmpreinte: sha256DeLaPiece(facture?.storage_hash),
    mouvementDate: null,
    mouvementLibelle: null,
    mouvementMontant: null,
    manque,
  }
}

// La ligne d'un forfait kilométrique : le barème de l'exercice pour justificatif, appliqué au véhicule et au
// kilométrage que déclare le cadre 7, au 31 décembre. Rien du relevé : le forfait ne se paie pas, il se doit
// au dirigeant.
function ligneDuForfait(e: EcritureBrouillon, vehiculeParId: ReadonlyMap<string, VehiculeDossier>): LignePisteAudit {
  const vehicule = vehiculeParId.get(e.vehicule_id!) ?? null
  const bareme = `Barème kilométrique ${e.date.slice(0, 4)}`
  return {
    ecritureId: e.id,
    date: e.date,
    compte: e.compte,
    libelle: e.libelle,
    debit: e.sens === 'debit' ? e.montant : 0,
    credit: e.sens === 'credit' ? e.montant : 0,
    pieceId: null,
    pieceTiers: null,
    pieceDate: e.date,
    pieceMontantTtc: null,
    pieceFichier: vehicule
      ? `${bareme} : ${nomDuVehicule(vehicule)}, ${vehicule.km_professionnel.toLocaleString('fr-FR')} km professionnels`
      : bareme,
    pieceEmpreinte: null,
    mouvementDate: null,
    mouvementLibelle: null,
    mouvementMontant: null,
    // Même distinction qu'ailleurs : la clé ne tombe jamais à nul sous un forfait, donc un véhicule absent ne
    // peut venir que d'un jeu de lignes restreint par l'appelant.
    manque: vehicule ? [] : ['véhicule hors du jeu chargé'],
  }
}

// La ligne d'une liquidation de TVA : la CA3 arrêtée au dernier jour de sa période pour justificatif — la pièce que
// le FEC lui donne (`referenceDeLaLiquidation`). Rien du relevé : la liquidation solde des comptes, son paiement est
// un mouvement à part, justifié par le relevé. Sans empreinte : la déclaration n'est pas un fichier déposé.
function ligneDeLiquidation(e: EcritureBrouillon): LignePisteAudit {
  return {
    ecritureId: e.id,
    date: e.date,
    compte: e.compte,
    libelle: e.libelle,
    debit: e.sens === 'debit' ? e.montant : 0,
    credit: e.sens === 'credit' ? e.montant : 0,
    pieceId: null,
    pieceTiers: null,
    pieceDate: e.date,
    pieceMontantTtc: null,
    pieceFichier: `Déclaration de TVA : ${referenceDeLaLiquidation(e.date)}`,
    pieceEmpreinte: null,
    mouvementDate: null,
    mouvementLibelle: null,
    mouvementMontant: null,
    manque: [],
  }
}

// La ligne d'une régularisation d'inventaire (ligne 35, INV3) : pour justificatif, l'ÉTAT D'INVENTAIRE de l'exercice de sa
// régularisation, daté du 31 décembre de cet exercice — la pièce que le FEC lui donne (« Inventaire AAAA »), pour l'extourne
// du 1er janvier suivant aussi ; la régularisation elle-même, par le libellé que la base a composé (« CCA 31/12/AAAA — … »).
// Sans empreinte : l'état d'inventaire n'est pas un fichier de l'application. Rien ne lui manque. La pièce que la
// régularisation cite, quand elle en cite une, se dira avec l'écran de l'inventaire (INV5), qui en lit les régularisations.
function ligneDUneRegularisation(e: EcritureBrouillon): LignePisteAudit {
  const exercice = exerciceDeLaLigneDInventaire(e.date)
  return {
    ecritureId: e.id,
    date: e.date,
    compte: e.compte,
    libelle: e.libelle,
    debit: e.sens === 'debit' ? e.montant : 0,
    credit: e.sens === 'credit' ? e.montant : 0,
    pieceId: null,
    pieceTiers: null,
    pieceDate: `${exercice}-12-31`,
    pieceMontantTtc: null,
    pieceFichier: `État d'inventaire au 31/12/${exercice} (${referenceDeLInventaire(exercice)})`,
    pieceEmpreinte: null,
    mouvementDate: null,
    mouvementLibelle: null,
    mouvementMontant: null,
    manque: [],
  }
}

// La ligne d'une écriture libre de l'expert-comptable (ligne 26.9, EL3 ; conception 54, § 5.7) : pour justificatif, l'ÉTAT DES
// ÉCRITURES LIBRES de son exercice — la pièce que le FEC lui donne (« EL<année>-<numéro> »), pour l'extourne du 1er janvier
// suivant aussi —, avec la version que la ligne porte, son auteur (l'adresse lue, sinon « le cabinet ») et son instant à
// Paris ; et, quand l'écriture en cite une, la pièce du dossier par son dépôt et son empreinte (`designationDUnePiece`), jamais
// son nom de fichier ni son tiers. Jamais le motif. Une pièce citée que le jeu chargé ne rend pas se dit ; une écriture libre
// que les lectures ne rendent pas aussi : l'export la dit, il ne la devine pas.
function ligneDUneEcritureLibre(
  e: EcritureBrouillon, libre: EcritureLibreDesExports | null, citee: Piece | null, auteurs: ReadonlyMap<string, string>,
): LignePisteAudit {
  const base: LignePisteAudit = {
    ecritureId: e.id, date: e.date, compte: e.compte, libelle: e.libelle,
    debit: e.sens === 'debit' ? e.montant : 0, credit: e.sens === 'credit' ? e.montant : 0,
    pieceId: null, pieceTiers: null, pieceDate: null, pieceMontantTtc: null, pieceFichier: null, pieceEmpreinte: null,
    mouvementDate: null, mouvementLibelle: null, mouvementMontant: null, manque: [],
  }
  if (libre === null) return { ...base, manque: ['écriture libre hors du jeu chargé'] }
  const instant = instantDeLaVersion(libre)
  const etat = `État des écritures libres ${libre.exercice} (${referenceDeLEcritureLibre(libre)}), version ${libre.version} `
    + `du ${formatDate(dateAParis(instant))} par ${auteurDeLaVersion(libre, auteurs)}`
  if (libre.piece_citee_id === null) return { ...base, pieceDate: libre.date, pieceFichier: etat }
  if (citee === null) return { ...base, pieceDate: libre.date, pieceFichier: etat, manque: ['pièce citée hors du jeu chargé'] }
  return {
    ...base, pieceDate: libre.date, pieceFichier: `${etat} ; pièce citée : ${designationDUnePiece(citee)}`,
    pieceEmpreinte: sha256DeLaPiece(citee.storage_hash),
  }
}

// La ligne de l'éclatement de l'ouverture de la banque (MCB5, sixième partie) : pour justificatif, le relevé au 31 décembre
// qui précède du compte bancaire dont la paire ouvre le 512 — désigné par ce 512, jamais par le libellé du compte (un texte
// libre) ni par celui d'un relevé ; la pièce du FEC, les relevés au 31 décembre de tous les comptes de l'écriture. Rien ne
// lui manque : elle n'a ni pièce ni mouvement, par nature. Sans empreinte : le contrôle d'un relevé ne garde pas celle du
// fichier importé, et la colonne reste vide plutôt que de laisser croire à une preuve.
function ligneDeLOuvertureEclatee(e: EcritureBrouillon, compteOuvert: string | null): LignePisteAudit {
  const veille = `${Number(e.date.slice(0, 4)) - 1}-12-31`
  return {
    ecritureId: e.id,
    date: e.date,
    compte: e.compte,
    libelle: e.libelle,
    debit: e.sens === 'debit' ? e.montant : 0,
    credit: e.sens === 'credit' ? e.montant : 0,
    pieceId: null,
    pieceTiers: null,
    pieceDate: veille,
    pieceMontantTtc: null,
    pieceFichier: compteOuvert === null ? referenceDeLOuvertureEclatee(e.date)
      : `Relevé au ${formatDate(veille)} du compte bancaire du ${compteOuvert} (${referenceDeLOuvertureEclatee(e.date)})`,
    pieceEmpreinte: null,
    mouvementDate: null,
    mouvementLibelle: null,
    mouvementMontant: null,
    manque: [],
  }
}

// La ligne du paiement d'une échéance de cotisation depuis le compte personnel de l'exploitant : le relevé de ce compte au
// jour du paiement pour justificatif — la pièce que le FEC lui donne (`referenceDuPaiementPersonnel`). Rien du relevé
// professionnel : l'argent n'y est pas passé. Sans empreinte : le relevé personnel n'est pas un fichier déposé, et le
// dire vide plutôt que de laisser croire à une preuve.
function ligneDuPaiementPersonnel(e: EcritureBrouillon): LignePisteAudit {
  return {
    ecritureId: e.id,
    date: e.date,
    compte: e.compte,
    libelle: e.libelle,
    debit: e.sens === 'debit' ? e.montant : 0,
    credit: e.sens === 'credit' ? e.montant : 0,
    pieceId: null,
    pieceTiers: null,
    pieceDate: e.date,
    pieceMontantTtc: null,
    pieceFichier: `Paiement depuis le compte personnel : ${referenceDuPaiementPersonnel(e.date)}`,
    pieceEmpreinte: null,
    mouvementDate: null,
    mouvementLibelle: null,
    mouvementMontant: null,
    manque: [],
  }
}

// La ligne d'une opération de la caisse : le brouillard du praticien au jour de l'opération pour justificatif
// (`justificatifDeLaCaisse`), la pièce que le FEC lui donne (« Caisse du … », `referenceDeLaCaisse`). Rien du relevé : les
// espèces n'y sont pas passées — leur versement en banque est un mouvement à part, justifié par le relevé. Sans empreinte.
function ligneDeLaCaisse(e: EcritureBrouillon): LignePisteAudit {
  return {
    ecritureId: e.id,
    date: e.date,
    compte: e.compte,
    libelle: e.libelle,
    debit: e.sens === 'debit' ? e.montant : 0,
    credit: e.sens === 'credit' ? e.montant : 0,
    pieceId: null,
    pieceTiers: null,
    pieceDate: e.date,
    pieceMontantTtc: null,
    pieceFichier: justificatifDeLaCaisse(e.date),
    pieceEmpreinte: null,
    mouvementDate: null,
    mouvementLibelle: null,
    mouvementMontant: null,
    manque: [],
  }
}

// LA PART PERSONNELLE D'UNE PIÈCE, CITÉE PAR LA PISTE (conception 64, § 8, point 3). L'écriture de la pièce porte sa part au compte
// de l'exploitant (un prélèvement, hors de la 2035) ; la piste dit d'où elle vient, de la trace que la pièce garde : le motif —
// les repas (BOI-BNC-BASE-40-60-60, § 120 à § 170 : le nombre de repas, la valeur du repas au domicile et la limite du repas
// normal APPLIQUÉES) ou l'usage mixte (BOI-BNC-BASE-40-10, § 240 : la fraction professionnelle) — et le montant que les moteurs
// ont retranché (les parts lues, jamais recalculé ici). Que des nombres et un motif d'une liste fermée : aucun texte saisi, qui
// pourrait nommer un patient. Un motif que la lecture ne rend pas se dit « non lu », jamais deviné.
const euros = (centimes: number) => `${(centimes / 100).toFixed(2).replace('.', ',')} €`

/** La citation de la part personnelle de `piece`, ou nul : sans part, ou les parts absentes (le drapeau baissé). */
export function citationDeLaPartPersonnelle(
  piece: Pick<Piece, 'id' | 'montant_ttc' | 'part_personnelle_raison' | 'repas_nombre' | 'repas_valeur_domicile_centimes'
    | 'repas_limite_centimes' | 'usage_pro_numerateur' | 'usage_pro_denominateur'>,
  parts: PartsPersonnelles,
): string | null {
  if (parts.etat === 'absentes') return null
  const centimes = parts.parPiece.get(piece.id)
  if (centimes === undefined) return null
  const montant = `part personnelle ${euros(centimes)}${piece.montant_ttc == null ? '' : ` sur ${euros(Math.round(piece.montant_ttc * 100))}`}`
  const p = piece
  if (p.part_personnelle_raison === 'repas' && p.repas_nombre != null && p.repas_valeur_domicile_centimes != null && p.repas_limite_centimes != null) {
    return `Repas (${p.repas_nombre} repas, valeur du repas au domicile ${euros(p.repas_valeur_domicile_centimes)}, `
      + `limite du repas normal ${euros(p.repas_limite_centimes)}, par repas) : ${montant}, au compte de l’exploitant, hors de la 2035`
  }
  if (p.part_personnelle_raison === 'usage_mixte' && p.usage_pro_numerateur != null && p.usage_pro_denominateur != null) {
    return `Usage mixte (part professionnelle ${p.usage_pro_numerateur}/${p.usage_pro_denominateur}) : ${montant}, `
      + 'au compte de l’exploitant, hors de la 2035'
  }
  return `Motif non lu : ${montant}, au compte de l’exploitant, hors de la 2035`
}

const COLONNES_PISTE = [
  'Date', 'Compte', 'Libellé écriture', 'Débit', 'Crédit',
  'Tiers', 'Date pièce', 'Montant pièce', 'Fichier justificatif', 'Empreinte SHA-256',
  'Date mouvement', 'Libellé bancaire', 'Montant mouvement', 'Ce qui manque',
]

// Le séparateur point-virgule et la virgule décimale sont la convention française d'Excel — un tableur qui ouvre ce fichier doit
// montrer des colonnes, pas une seule colonne de texte. Chaque cellule par `ligneCsvPourTableur` (lib/csvPourTableur.ts) : un
// libellé de banque, un tiers lu ou un nom de fichier qui commencerait comme une formule est neutralisé ; un montant, déclaré
// `nombreCsv`, reste un nombre.
const montantCsv = (v: number | null): CelluleCsv => (v === null ? '' : nombreCsv(v.toFixed(2).replace('.', ',')))

export function genererPisteAuditCsv(lignes: LignePisteAudit[]): string {
  // LA COLONNE DE LA PART PERSONNELLE (conception 64, § 8, point 3), la dernière, seulement quand une ligne en cite une : une piste
  // sans part — toute piste du drapeau baissé — garde ses quatorze colonnes d'hier, à l'octet.
  const avecLaPart = lignes.some((l) => l.partPersonnelle !== undefined)
  const corps = lignes.map((l) =>
    ligneCsvPourTableur([
      l.date, l.compte, l.libelle, montantCsv(l.debit), montantCsv(l.credit),
      l.pieceTiers ?? '', l.pieceDate ?? '', montantCsv(l.pieceMontantTtc),
      l.pieceFichier ?? '', l.pieceEmpreinte ?? '',
      l.mouvementDate ?? '', l.mouvementLibelle ?? '', montantCsv(l.mouvementMontant),
      l.manque.join(' + '),
      ...(avecLaPart ? [l.partPersonnelle ?? ''] : []),
    ]),
  )
  // BOM UTF-8. Sans lui, Excel en français ouvre le fichier en CP1252 et « Libellé » devient
  // « LibellÃ© » — sur un export destiné à être relu par un vérificateur, un accent cassé sur chaque
  // ligne jette le doute sur le reste. C'est le premier export CSV de l'application ; la règle est
  // donc posée ici.
  return '\uFEFF' + [ligneCsvPourTableur([...COLONNES_PISTE, ...(avecLaPart ? ['Part personnelle'] : [])]), ...corps].join('\r\n')
}

export function nomFichierPisteAudit(nomDossier: string, annee: number): string {
  // Les accents se retirent avant le filtre : « Café » donnait « caf », la lettre perdue avec son accent.
  return `piste-audit-${nomDossier.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase()}-${annee}.csv`
}
