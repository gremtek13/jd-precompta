import { PARTS_DES_BIENS_DES_CONTROLES_ABSENTES } from './partProfessionnelleDesBiensDesMoteurs'
import { VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS } from './vehiculesAuReelDesMoteurs'
import { createHash } from 'node:crypto'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { candidatsPieces, candidatsPiecesDesMouvements, piecesDuMemeMontant, piecesEnDeviseEnFace, piecesEnFaceDuReleve, planRapprochementAutomatique } from './appariementBanque'
import { justificatifPossible, signalDuJustificatifPossible } from './reglesAffectation'
import { horsDesNotesDeLExploitant } from './noteDeFraisEnTresorerie'
import { beforeAll, describe, expect, it } from 'vitest'
import { recettesDeCaisseDuDossier, recettesPourLesMoteurs } from './recettesDeCaisse'
import { concordance2035, SORTIES_ABSENTES_DE_LA_CONCORDANCE } from './concordance2035'
import { operationsDeCaisseDuDossier, operationsPourLesControles } from './controlesDeLaCaisse'
import type { LectureDesControles } from './controlesAssuranceMaladie'
import { cotisationsComptees } from './cotisationRapprochee'
import { calculerDeclaration2035 } from './declaration2035'
import { analyserEcritures, calculerBalance, ecrituresSansObjet, piecesAComptabiliser } from './ecritures'
import { ecrituresDesVentesPourLa2035, etatsDesVentesFacturees, mouvementsClassesParEncaissements } from './ecrituresVentesFactureesEcran'
import { AUCUNE_PIECE_CITEE } from './facturesSources'
import { CHAMPS_BNC_NON_EXPORTES, formaterFec, numeroterFec } from './fec'
import { dateAParis, formatMoney } from './format'
import { INVENTAIRE_SANS_OBJET } from './inventaireDeLaValidation'
import { AUCUNE_CONSERVATION } from './departDuClient'
import { CONDITIONS_DES_SORTIES_SANS_OBJET, SORTIES_SANS_OBJET } from './sortiesDeLaValidation'
import { paiementsParLaCaisseDuDossier } from './paiementParLaCaisse'
import { partsDuReleve } from './partsDuReleve'
import { pisteAudit } from './pisteAudit'
import { pointsDeLaChecklist } from './pointsDeLaChecklist'
import { prealablesDeValidation } from './prealablesValidation'
import { paiementsDesPieces, piecesPayees } from './rattachement'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import type { EcritureBrouillon, Piece } from './types'
import { ventesDeLaChecklist } from './ventesDeLaChecklist'
import { SANS_ACOMPTE, ventesFacturees } from './ventesFacturees'
import { ANNEE, BANQUES, CATEGORIES, D, genererAnnee, LECTURE_DES_COMPTES, MODELE, PLAN, type AnneeDeCharge } from '../test/anneeDeCharge'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import { ACCES_SANS_OBJET } from './auteursVentes'
import { bilanDeLExercice } from './bilan'
import { INVENTAIRE_DES_CONTROLES_SANS_OBJET } from './inventaireDesControles'
import { candidatsDeLaVente, candidatsDuMouvement, horsDesLotsAvecLesCandidats, ventesDuReleve } from './mouvementsDesVentes'
import { defautsDeNumerotation } from './validationExercice'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'
import { PARTS_PERSONNELLES_ABSENTES } from './partsPersonnellesDesMoteurs'
import { citationsSansLecture } from './relevesRetenusParLeRemede'

// LES OPTIMISATIONS DU BANC DE CHARGE RENDENT CE QUE RENDAIT LE CODE D'AVANT, À L'OCTET (27/11/2026 ; outils/charge/annee.mts,
// HISTORIQUE.md « LE BANC DE CHARGE D'UNE ANNÉE, AU NIVEAU D'AUJOURD'HUI »). Chaque calcul accéléré — `dateAParis` et
// `formatMoney` (un formateur construit une fois), `ecrituresSansObjet` et `analyserEcritures` (des index au lieu d'un
// parcours par groupe), `etatsDesVentesFacturees` (la composition indexée par source) — et les écrans qui les composent (la
// piste d'audit, la Vue d'ensemble, les préalables de la validation) sont rejoués sur l'année du banc, et leur rendu,
// sérialisé (une `Map` et un `Set` dans l'ordre de leurs entrées), comparé à l'empreinte SHA-256 relevée sur le code
// d'AVANT l'optimisation, au commit 0236b386 : l'ancien code est retiré, son rendu reste. Une empreinte qui change dit qu'un
// résultat a changé — jamais « à mettre à jour » sans comprendre lequel.

function serialiser(x: unknown): string {
  return JSON.stringify(x, (_k, v: unknown) => {
    if (v instanceof Map) return { '§Map': [...v.entries()] }
    if (v instanceof Set) return { '§Set': [...v.values()] }
    if (typeof v === 'number' && !Number.isFinite(v)) return `§${String(v)}`
    if (typeof v === 'function') return '§fonction'
    return v
  })
}
const empreinte = (x: unknown) => createHash('sha256').update(serialiser(x), 'utf8').digest('hex')

// LA TUILE « RELEVÉS » (JANV-Q2, 19/12/2026) : un champ AJOUTÉ au rendu de la Vue d'ensemble — les mois de l'exercice que le cabinet
// clôt encore, par le calcul d'hier (`manquantsDe`) —, rien de ce qu'elle rendait déjà n'a changé : le rendu d'avant reste comparé à
// son empreinte, sans lui ; le champ a ses tests (pointsDeLaChecklist.test.ts, ChecklistTab.test.tsx).
function sansLaTuileDesReleves<T extends { relevesDeLaTuile: unknown }>(points: T): Omit<T, 'relevesDeLaTuile'> {
  const { relevesDeLaTuile, ...reste } = points
  void relevesDeLaTuile
  return reste
}

// Les empreintes relevées sur le code d'avant (0236b386), l'année du banc au facteur 1.
// Sept relevées de nouveau le 02/12/2026 (ecrituresSansObjet, analyserEcritures, etatsDesVentes, etatsDesVentesAReecrire,
// pisteAudit, checklist, prealables ; les deux des états des ventes portent aussi DEMO2-Q7, plus bas) : DEMO2-Q4 (A), « Générer » n'écrit plus la charge seule des 100 pièces de l'année que rien
// ne paie encore (`attendSonPaiement`) — le brouillon perd ces 100 lignes (5 316 → 5 216), et les identifiants séquentiels des
// lignes qui les suivaient se décalent. Le générateur d'hier rétabli (sa garde retirée), les sept empreintes d'avant reviennent à
// l'octet (celles du commit 2e55f8fb : 98d30e2c…, 1086e041…, c74014eb…, 07fc3950…, 7b9840c1…, 88ff2989…, 2182a3d8…) : ni le
// préalable neuf, ni le motif neuf de la concordance n'ont rien changé d'autre.
const ATTENDUES = {
  dateAParis: '670813af5b36685258ad7e00464bf4fbc5970f6b8a7ae38be4d384413393e0c4',
  formatMoney: '808625741997319fb9c80107b597cc294edc3a03e33cf37804c7696dff8fd8a1',
  // Relevée de nouveau le 07/12/2026 (PARTND en production) : les pièces de l'année portent `part_personnelle_centimes: null`,
  // comme la base les rend depuis la migration, et les entrées de `ecrituresSansObjet` les recopient ; la clé nulle ôtée de la
  // sérialisation, l'empreinte d'avant (aff4a3fb…) revient à l'octet, et les douze autres n'ont pas bougé.
  ecrituresSansObjet: 'cc1efcc9426bba3ff88e602863c8f89b8c67b35cc6c8d11600a92f8350b68005',
  analyserEcritures: '3afb6d97634660206ea1ae7aa47c750d40123d238d294445b939fabea50f55d8',
  // Relevées de nouveau le 02/12/2026, sous DEUX causes, chacune prouvée seule (RACC, le raccord des deux lots) :
  // - DEMO2-Q7 (A) fait porter à chaque source les exercices de ses écritures (`annees`), que la section des ventes facturées
  //   range par l'exercice choisi ;
  // - DEMO2-Q4 (A), ci-dessus, retire du brouillon les 100 lignes des pièces que rien ne paie (les identifiants se décalent).
  // Le champ `annees` retiré du rendu, les trois reviennent à celles de DEMO2-Q4 seul (149cf739…, a4a35fab…, 44e0f9df…) ; le
  // générateur d'hier rétabli, `annees` gardé, à celles de DEMO2-Q7 seul (08c6e738…, 2cf0710f…, 8abbfc43…) ; les deux retirés,
  // à celles d'avant (07fc3950…, a4a35fab…, 7b9840c1…). `etatsDesVentesAEcrire`, jouée sans les écritures des ventes (chaque
  // source « à écrire »), ne porte aucun identifiant du brouillon : DEMO2-Q4 ne la change pas. Ni un état ni un motif n'a changé.
  etatsDesVentes: '55391fdd2579c6a4dde6cff8b5afa7b23d1c362674f60494e6dcaaafacc0c532',
  etatsDesVentesAEcrire: '2cf0710fad14199e7744a49adbacad7cf758fa5cdcfcb5ca8707444ccdf4e4bc',
  etatsDesVentesAReecrire: '68e6822e9ece2e1606166ac6749f3c788cbd29ccb1c1c9f6b9a95c5af9c9d602',
  // Relevée de nouveau le 02/12/2026 : EXPDEMO-Q3 (A) fait dire à une pièce sans empreinte SHA-256 (celles du banc n'en ont pas)
  // « sans empreinte, référence <PieceRef> ». Cette mention retirée du rendu, l'empreinte d'avant revient à l'octet (629321b5…).
  pisteAudit: '6161fc133daa3782e6fc5d94c5aed689a2587cd99827d76abda0a37a4fc63a91',
  // Relevée de nouveau le 27/11/2026 : BOR6T-Q2 (309aae1f) a ajouté le point `bordereaux-deposes`, à zéro sans recherche, à la
  // liste de tous les points. Ce point retiré du rendu, l'empreinte d'avant revient à l'octet (393a216b…) : rien d'autre n'a changé.
  // Et le 28/11/2026 : chaque point qui mène à Pièces ou à Banque porte l'exercice de ses éléments (`exercice`). `exerciceDesDates`
  // rendant toujours rien, l'empreinte d'avant revient à l'octet (1539672b…) : ni un compte ni un libellé n'a changé.
  // Et le 02/12/2026 (relecture à l'écran d'un dossier de santé) : le détail de quatre points de NOE6 nomme le filtre de Banque de
  // ses crédits, et les contrôles rendent le statut des mouvements (`statutsDuReleve`). Les deux retirés du rendu, l'empreinte
  // d'avant revient à l'octet (a2b3110e…).
  // Et le 03/12/2026 (relecture des libellés côté cabinet) : les libellés de `exemplaires-a-designer` (sans « le pont ») et de
  // `cotisations-classees-par-categorie` (« la ligne 25 (BK) de la 2035 »). Les deux anciens remis, l'empreinte d'avant revient
  // à l'octet (0d7ec044…) : rien d'autre n'a changé.
  // Et le 04/12/2026 (relecture d'usage de la démonstration) : l'espace insécable avant le « ? » du libellé de
  // `doublons-probables`, que le point d'interrogation ne quitte plus seul à la ligne. L'espace ordinaire remise, l'empreinte
  // d'avant revient à l'octet (7d2b38cb…).
  // Et le 04/12/2026 (les pluriels accordés, lib/pluriel.ts) : chaque libellé s'accorde avec son nombre, plus de « (s) ».
  // Seuls les libellés ont changé ; l'empreinte d'avant : 7dbc5fb4….
  // Et le 04/12/2026 (FE-007) : le point `achats-recus-hors-de-la-plateforme`, à zéro sans recherche, entre dans la liste. Ce point
  // retiré du rendu, l'empreinte d'avant revient à l'octet (ef5a650d…) : rien d'autre n'a changé.
  // Et le même jour : le point `das2-a-deposer` (lib/etatDas2.ts) entre en fin de liste (prouvé seul : a6d8de76… → ef5a650d… ce point retiré) ;
  // l'empreinte ci-dessous est celle des deux points réunis, relevée, pas prouvée par retrait.
  // Et le même jour (BNC-027, BNC-136) : le point `cheques-du-passage-d-annee` (lib/chequesDuPassageDAnnee.ts) entre en fin de
  // liste. Ce point retiré du rendu, l'empreinte d'avant revient à l'octet (6d6eede5…) : rien d'autre n'a changé.
  // Et le même jour (BNC-048) : le point `amendes-en-charge` (lib/amendesEnCharge.ts) entre en fin de liste. Ce point retiré du
  // rendu, l'empreinte d'avant revient à l'octet (fb9372db…) : rien d'autre n'a changé.
  // Et le même jour (TVA-179 à TVA-182) : le point `franchise-en-base-depassee` (lib/seuilsDeLaFranchise.ts), à zéro hors de la
  // franchise, entre dans la liste. Ce point retiré du rendu, l'empreinte d'avant revenait à l'octet avant la réunion des deux points ; celle-ci est relevée des deux réunis.
  // Et le même jour (BNC-066) : le point `assurances-vie-en-charge` (lib/assurancesVieEnCharge.ts) entre en fin de liste. Ce point
  // retiré du rendu, l'empreinte d'avant revient à l'octet (df07ab53…) : rien d'autre n'a changé, la règle des amendes mise en
  // commun (`chargesMarquees`) comprise.
  // Et le même jour (BNC-064, comparaison n° 4) : le point `petit-outillage-au-dela-du-seuil` (lib/petitOutillageAuDelaDuSeuil.ts)
  // entre en fin de liste. Ce point retiré du rendu (le code d'avant, 370c8b49), l'empreinte d'avant revenait à l'octet avant la réunion avec le point des assurances-vie ; celle-ci est relevée des deux réunis.
  // Et le même jour (comparaison n° 6, SOC-043, PAMC-023) : le point `formation-professionnelle-non-saisie`
  // (lib/formationProfessionnelleNonSaisie.ts) entre en fin de liste. Ce point retiré du rendu, l'empreinte d'avant revient à
  // l'octet (4d3e6712…) : rien d'autre n'a changé.
  // Et le même jour (TS-001 à TS-003, comparaison n° 5) : le point `taxe-sur-les-salaires-a-examiner` (lib/taxeSurLesSalaires.ts)
  // entre en fin de liste. Ce point retiré du rendu, l'empreinte d'avant revient à l'octet (4d3e6712…) : rien d'autre n'a changé.
  // Les deux points réunis (CFP non saisie, puis taxe sur les salaires) : l'empreinte relevée sur les deux.
  // Et le même jour (conception 65, VEHCLO) : le point `vehicules-au-reel-a-reprendre`, à zéro les véhicules absents, entre dans la
  // liste. Ce point retiré du rendu, l'empreinte d'avant revient à l'octet (8993b78f…) : rien d'autre n'a changé.
  // Et le même jour (comparaison n° 7, PCG-104) : le point `exercices-a-clore` (lib/delaiDeCloture.ts) entre en fin de liste. Ce
  // point retiré du rendu, l'empreinte d'avant revient à l'octet (8993b78f…) : rien d'autre n'a changé.
  // Les lots réunis (véhicules à reprendre, puis exercices à clore) : l'empreinte relevée sur l'ensemble.
  // Et le même jour (comparaison n° 4, le registre relu) : les points `mise-en-service-avant-l-acquisition`
  // (lib/miseEnServiceAvantLAcquisition.ts) et `bien-inscrit-sous-le-seuil` (lib/bienInscritSousLeSeuil.ts) entrent en fin de
  // liste. Les deux retirés du rendu, l'empreinte d'avant revient à l'octet (09db2f6f…) ; le second seul retiré, beafad56….
  // Et le même jour (comparaison n° 2, ERP-001) : le point `caisse-d-un-dossier-redevable` (lib/caisseDUnRedevable.ts) entre en fin
  // de liste. Ce point retiré du rendu, l'empreinte d'avant revient à l'octet (1052b271…) : rien d'autre n'a changé.
  // Et le même jour (comparaison n° 8, NOT-084) : le point `impots-personnels-en-charge` (lib/impotsPersonnelsEnCharge.ts) entre en
  // fin de liste. Ce point retiré du rendu, l'empreinte d'avant revient à l'octet (37a3164b…) : rien d'autre n'a changé.
  // Et le même jour (comparaison n° 8, NOT-075 ; comparaison n° 4, AMT-003) : les points `indemnites-journalieres-a-verifier`
  // (lib/indemnitesJournalieresDUneAld.ts) puis `terrains-amortis` (lib/terrainAmorti.ts) entrent en fin de liste. Les deux retirés du
  // rendu, l'empreinte d'avant revient à l'octet (4ebd34c3…) ; le second seul retiré, 7ec55753….
  // Relevée de nouveau le 07/12/2026 (ASSVIE-Q1 (B)) : le point `assurances-vie-a-confirmer` (lib/assurancesVieEnCharge.ts) entre en
  // fin de liste. Ce point retiré du rendu, l'empreinte d'avant revient à l'octet (0b6d7276…) : rien d'autre n'a changé, MANQUE3-Q1 (B)
  // compris (aucun forfait post-stationnement dans l'année tirée).
  // Relevée de nouveau le 07/12/2026 (IMMO5-Q1 (A)) : le point `durees-ecartees-de-leur-nature` (lib/dureeEcarteeDeSaNature.ts) entre
  // en fin de liste. Ce point retiré du rendu, l'empreinte d'avant revient à l'octet (c70c792f…) : rien d'autre n'a changé.
  // Relevée de nouveau le 07/12/2026 (VEHLOC-Q1 (B)) : le point `loyers-de-vehicules-avec-une-part` (lib/loyersDesVehiculesLoues.ts)
  // entre après celui du petit outillage. Ce point retiré du rendu, l'empreinte d'avant revient à l'octet (2e8172cf…) : rien d'autre
  // n'a changé (aucun véhicule aux frais réels dans l'année tirée, le drapeau baissé).
  // Relevée de nouveau le 07/12/2026 (conception 63, la sortie d'un bien devant la validation) : le point `sorties-a-reprendre`
  // (lib/sortiesDeLaValidation.ts), à zéro les sorties absentes, entre dans la liste. Ce point retiré des quatre listes du rendu,
  // l'empreinte d'avant revient à l'octet (eb01bd34…) : rien d'autre n'a changé.
  // Relevée de nouveau le 08/12/2026 (SORTIE2Q1-Q2 (A)) : le point `exonerations-non-retenues` (lib/sortiesDeLaValidation.ts), à zéro
  // les sorties absentes, entre après `sorties-a-reprendre`. Ce point retiré des listes du rendu, l'empreinte d'avant revient à
  // l'octet (58d26a00…) : rien d'autre n'a changé.
  // Et le même jour (OEC9Q2-Q1 (A)) : le point `montants-inhabituels` (lib/montantsInhabituels.ts) entre après les chèques du passage
  // d'année. Ce point retiré des listes du rendu, l'empreinte d'avant revient à l'octet (c8639737…) : rien d'autre n'a changé.
  // Relevée de nouveau le 09/12/2026 (TVACMP-Q2 (B), TVACMP-Q3 (B)) : les points `autoliquidation-hors-de-france`
  // (lib/autoliquidationHorsDeFrance.ts) et `tva-exclue-du-droit-a-deduction` (lib/tvaExclueDuDroitADeduction.ts), à zéro (statut
  // non lu, fiches absentes), entrent après la caisse d'un dossier redevable. Les deux retirés du rendu, l'empreinte d'avant revient
  // à l'octet (7083aa8c…) : rien d'autre n'a changé.
  // Et le 10/12/2026 (`nature_taxable_des_recettes` en production, 310) : `NATURE_TAXABLE_PREVUE` levé, le point
  // `franchise-des-recettes-taxables-depassee` entre dans la liste de tous les points, à zéro sur le dossier du banc. Le drapeau
  // remis baissé, l'empreinte d'avant revient à l'octet (62926f42…) : rien d'autre n'a changé.
  // Et le 12/12/2026 : le paramétrage d'un dossier neuf entre dans les points de la Vue d'ensemble
  // (`pointsDuParametrageDUnDossierNeuf`, cinq attentions sur ce qui a été lu), le dossier du banc en portant ; l'empreinte d'avant
  // était 69cd21c0….
  // Et le 13/12/2026 (MANQ2Q1-Q5 (A)) : le point `factures-deja-payees-sans-encaissement` (lib/dejaPayeesSansEncaissement.ts), à zéro
  // le drapeau baissé, entre après celui des justificatifs de notes de frais. Ce point retiré des quatre listes du rendu,
  // l'empreinte d'avant revient à l'octet (a056e849…) : rien d'autre n'a changé.
  // Et le 13/12/2026 (CONC-SORTIE-Q1 (A)) : les points `prix-de-cession-encaisses` et `prix-de-cession-au-dela`
  // (lib/prixDeCessionEncaisse.ts) entrent dans la liste de tous les points, à zéro sur le dossier du banc. Le rendu sérialisé
  // d'avant et celui d'après, comparés ligne à ligne, ne diffèrent que de ces deux lignes ; l'empreinte d'avant était e92f479a….
  // Et le 14/12/2026 (2035-REJET-Q1 (A)) : le point `paiements-rejetes-non-repris` entre dans la liste. Ce point retiré du rendu,
  // l'empreinte d'avant revient à l'octet (13dd456a…) : rien d'autre n'a changé.
  // Et le 14/12/2026 (RECEP2-Q1b (A)) : le point `pdf-non-lus-recus-par-email` (lib/pdfNonLusRecusParEmail.ts), à zéro sur le dossier
  // du banc, entre après celui des pièces à faible confiance. Ce point retiré de toutes les listes du rendu, l'empreinte d'avant
  // revient à l'octet (99ac0814…, celle de 2035-REJET-Q1) : rien d'autre n'a changé.
  // Et le 17/12/2026 (BANQUE-SANSCONTRE-Q1 (A)) : le point `rapproches-sans-contrepartie` (lib/rapprochesSansContrepartie.ts) entre
  // avant celui des rapprochés sans justificatif. Ce point retiré du rendu, l'empreinte d'avant revient à l'octet (9c1eebe9…) : rien
  // d'autre n'a changé.
  // Et le 18/12/2026 (REL-BQ1-Q5 (A), la n° 55 en production, 326) : `COUVERTURE_RELUE_PREVUE` levé, le point
  // `releves-qui-ne-tiennent-plus` (lib/relevesQuiNeTiennentPlus.ts) entre dans la liste de tous les points, troisième, à zéro sur
  // le dossier du banc : ses relevés, fidèles, tiennent tous (les mois reçus et manquants n'ont pas bougé). Le drapeau remis baissé
  // par un accesseur, l'empreinte d'avant revient à l'octet (8220c3b1…) : rien d'autre n'a changé.
  // Et le 28/12/2026 (IJ-GAINS-Q1 (A)) : le point `indemnites-journalieres-en-gains-divers` (lib/indemnitesJournalieresEnGainsDivers.ts)
  // entre après celui des indemnités journalières à vérifier. Ce point retiré du rendu, l'empreinte d'avant revient à l'octet
  // (33ea7281…) : rien d'autre n'a changé.
  // Et le 28/12/2026 (BIENREPRIS4-Q1 (A)) : le point `cumuls-apres-la-validation-en-ecart` (lib/cumulsApresLaValidationConfrontes.ts)
  // entre après ceux de la reprise des immobilisations, à zéro (le drapeau de la n° 142 baissé). Ce point retiré du rendu,
  // l'empreinte d'avant revient à l'octet (4ce0bae6…) : rien d'autre n'a changé.
  checklist: '3480f26239053a38d96759399017dfd34c1f26a06f8a2a2f7169269ba4603980',
  // Relevée de nouveau le 29/11/2026 : BALQ1-Q1 (A) a récrit le message du préalable `ecritures-desequilibrees` (il nomme la
  // correction de la pièce). L'ancien message remis, l'empreinte d'avant revient à l'octet (75e5e77a…) : rien d'autre n'a changé.
  // Et le 04/12/2026 : les messages qui comptent s'accordent avec leur nombre (lib/pluriel.ts) ; l'empreinte d'avant : b2c955c4….
  // Et le 12/12/2026 (relecture adverse des préalables) : le champ `exerciceDeLaCible` entre dans les préalables dont les éléments
  // comptés sont d'un autre exercice (le bouton de l'onglet y règle l'en-tête). Ce champ retiré du rendu, l'empreinte d'avant
  // revient à l'octet (62cba188…) : rien d'autre n'a changé.
  // Et le 29/12/2026 (`SOLDE_D_OUVERTURE_PREVU` levé, la n° 69 en production) : le second compte du banc, ouvert au 01/01/2026 sur un
  // relevé parti de 10 000 €, n'a pas son solde d'ouverture écrit — `soldes-d-ouverture-a-reprendre` entre, bloquant, et
  // `ouverture-sans-reprise` ne nomme plus que le compte principal (le second a désormais son remède). Le drapeau rebaissé,
  // l'empreinte d'avant revient à l'octet (9777df29…) : rien d'autre n'a changé.
  prealables: 'd0135145854c2854ae821c3e963d7dae7207cebf26222063fb7dadc00c7b0f41',
  candidatsPieces: 'd17f190725fcb77be61dafac808fca9fc272f2b5194e1b20c1a401603b3de081',
  planAutomatique: '7848021bda2a831f466150029dd79a722cf5a34507448199ffbdf3de56bd0227',
  // Relevée de nouveau le 02/12/2026 : le centime d'écart se compte en centimes entiers (`aUnCentimePres`), et non plus en
  // virgule flottante. Seules les pièces fictives aux bornes, aux montants à trois décimales (+0,004, +0,0101, +0,015), en
  // sont touchées ; l'empreinte de l'année (candidatsPieces, planAutomatique) n'a pas bougé.
  planAutomatiqueAuxBornes: 'cfc3d30c5a7298dd258578e1bbc44e9893d5602004820e3371b41fcd4bf2a91c',
}

let a: AnneeDeCharge
// Les empreintes de tous les calculs se relèvent ici, une fois, avec l'année générée : dans le test, elles approchaient son délai sous la charge.
let relevees: Record<keyof typeof ATTENDUES, string>
beforeAll(() => {
  a = genererAnnee(1, false)
  relevees = releve()
})

const VALEURS = [0, -0, 0.005, 0.015, 1, -1, 12.34, -12.345, 999.995, 1234.5, -98765.43, 1e9 + 0.01, 0.1 + 0.2, Number.NaN, null]
// Des instants autour des changements d'heure de Paris, du Nouvel An et de minuit UTC.
const INSTANTS = [
  '2026-01-01T00:00:00Z', '2025-12-31T22:59:59Z', '2025-12-31T23:00:00Z', '2026-03-29T00:59:59Z', '2026-03-29T01:00:00Z',
  '2026-10-25T00:59:59Z', '2026-10-25T01:00:00Z', '2026-06-30T21:59:59.999Z', '2026-06-30T22:00:00Z', '2026-12-31T23:30:00+00:00',
  '2026-07-14T12:00:00+02:00', '2024-02-29T23:00:00Z', '2026-05-01',
]

describe('les optimisations du banc de charge rendent le rendu d\'avant', () => {
  it('relève les empreintes', () => {
    // Comparées une à une : l'écart nomme le calcul qui a changé.
    expect(relevees).toEqual(ATTENDUES)
  })
  // La table de la liste de l'onglet Banque (lib/propositionsDuReleve.ts) : les candidates de chaque mouvement, bâties une fois
  // sur l'index, rendent l'empreinte du parcours ligne à ligne — sur l'année, et aux bornes de la tolérance du montant.
  it('la table des candidates de chaque mouvement rend celle du parcours ligne à ligne', () => {
    const libres = a.lignes.filter((l) => l.statut === 'non_rapprochee')
    const paiements = paiementsDesPieces(a.lignes, [], [], paiementsParLaCaisseDuDossier(a.caisseLue, D)!)
    const ventes = ventesFacturees({ dossierId: D, factures: a.factures, lignes: a.lignesDeFacture, encaissements: a.encaissements, parts: a.parts, acomptes: SANS_ACOMPTE, piecesCitees: AUCUNE_PIECE_CITEE })
    const table = candidatsPiecesDesMouvements(libres, a.pieces, piecesPayees(paiements), ventes.sources)
    expect(empreinte(libres.map((l) => table.get(l.id)!.map((p) => p.id)))).toBe(ATTENDUES.candidatsPieces)
    const ECARTS = [-0.03, -0.021, -0.02, -0.011, -0.01, -0.005, 0, 0.004, 0.01, 0.0101, 0.015, 0.02, 0.025]
    const piecesAuxBornes: Piece[] = libres.slice(0, 200).flatMap((l, i) => ECARTS.map((d, j) => ({
      ...a.pieces[(i * 13 + j) % a.pieces.length], id: `borne-${i}-${j}`, date_piece: l.date, facture_id: null,
      montant_ttc: j === 6 && i % 7 === 0 ? null : (j % 2 === 0 ? 1 : -1) * Math.round((Math.abs(l.montant) + d) * 1000) / 1000,
    })))
    const auxBornes = candidatsPiecesDesMouvements(libres.slice(0, 200), piecesAuxBornes, new Set(), new Set())
    expect(libres.slice(0, 200).map((l) => auxBornes.get(l.id)!.map((p) => p.id)))
      .toEqual(libres.slice(0, 200).map((l) => candidatsPieces(l, piecesAuxBornes, new Set(), new Set()).map((p) => p.id)))
  })
})

function releve(): Record<keyof typeof ATTENDUES, string> {
  const brouillon = a.brouillon
  const libres = a.lignes.filter((l) => l.statut === 'non_rapprochee')
  // Aux bornes de la tolérance du montant : pour chaque mouvement, des pièces à quelques centimes près, dans les deux sens,
  // et une sans montant — ce que l'index du lot doit trouver, ou écarter, comme le parcours d'hier.
  const ECARTS = [-0.03, -0.021, -0.02, -0.011, -0.01, -0.005, 0, 0.004, 0.01, 0.0101, 0.015, 0.02, 0.025]
  const piecesAuxBornes: Piece[] = libres.slice(0, 200).flatMap((l, i) => ECARTS.map((d, j) => ({
    ...a.pieces[(i * 13 + j) % a.pieces.length], id: `borne-${i}-${j}`, date_piece: l.date, facture_id: null,
    montant_ttc: j === 6 && i % 7 === 0 ? null : (j % 2 === 0 ? 1 : -1) * Math.round((Math.abs(l.montant) + d) * 1000) / 1000,
  })))
  const paiementsDeLaCaisse = paiementsParLaCaisseDuDossier(a.caisseLue, D)!
  const paiements = paiementsDesPieces(a.lignes, [], [], paiementsDeLaCaisse)
  const ventes = ventesFacturees({ dossierId: D, factures: a.factures, lignes: a.lignesDeFacture, encaissements: a.encaissements, parts: a.parts, acomptes: SANS_ACOMPTE, piecesCitees: AUCUNE_PIECE_CITEE })
  const aComptabiliser = piecesAComptabiliser(a.pieces, CATEGORIES, new Map(), ventes.sources)
  const operationsDeCaisse = operationsPourLesControles(operationsDeCaisseDuDossier(a.caisseLue, D))!
  const etats = (b: readonly EcritureBrouillon[], anneesValidees: number[]) => etatsDesVentesFacturees({
    sources: a.sourcesEcritures, brouillon: b, mode: MODELE.mode, plan: PLAN, banques: BANQUES, anneesValidees, ventesParLesFactures: true,
  })
  // Sans les écritures des ventes : chaque source « à écrire », ses refus jugés.
  const sansLesVentes = brouillon.filter((b) => b.facture_id == null && b.encaissement_id == null && !(b.ligne_bancaire_id && a.lignes.find((l) => l.id === b.ligne_bancaire_id)?.encaissements_de_factures))
  // Une ligne sur trois des écritures d'encaissement déplacée d'un jour : « à réécrire ».
  let n = 0
  const decales = brouillon.map((b) => (b.encaissement_id != null && n++ % 3 === 0 ? { ...b, date: b.date === `${ANNEE}-12-31` ? b.date : `${b.date.slice(0, 8)}${String(Math.min(28, Number(b.date.slice(8)) + 1)).padStart(2, '0')}` } : b))

  const recettesDeCaisse = recettesPourLesMoteurs(recettesDeCaisseDuDossier(a.caisseLue, D, CATEGORIES, false))!
  const parts = partsDuReleve(a.lignes, CATEGORIES, [], false)
  const comptees = cotisationsComptees(a.cotisations, a.lignes, MODELE.mode)
  const pourLa2035 = ecrituresDesVentesPourLa2035({
    dossierId: D, ventesParLesFactures: true, facturesSources: ventes.sources, lecture: { dossierId: D, etat: 'lue', sources: a.sourcesEcritures },
    mode: MODELE.mode, plan: PLAN, banques: BANQUES,
  })
  if (pourLa2035.etat !== 'pret') throw new Error(pourLa2035.etat)
  const declaration = calculerDeclaration2035(ANNEE, a.pieces, CATEGORIES, a.immobilisations, comptees, [], false, paiements, parts, [], PLAN, ventes, pourLa2035.ecritures, recettesDeCaisse, a.libres, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS)
  const concordance = concordance2035(declaration, brouillon, {
    piecesValidees: new Set(a.pieces.map((p) => p.id)), piecesImmobilisees: new Set(a.immobilisations.map((i) => i.piece_id ?? '')),
    mouvementsDesVentesFacturees: mouvementsClassesParEncaissements(a.lignes),
  }, null, SORTIES_ABSENTES_DE_LA_CONCORDANCE)
  const lectureDuReleve = { dossierId: D, etat: 'lue' as const, sources: a.sourcesEcritures }
  const luControles: LectureDesControles = {
    etat: 'lus', imports: { lignes: a.importsAm, complete: true, motif: null },
    paiements: { lignes: a.paiementsAm, complete: true, motif: null }, associations: { lignes: a.associationsAm, complete: true, motif: null },
  }
  const facturesEmises = a.factures.map((f) => ({ ...f, emetteur_siret: null, superpdp_invoice_id: null }))

  return {
    dateAParis: empreinte([...INSTANTS, ...a.pieces.map((p) => p.created_at), ...a.encaissements.map((e) => e.cree_le)].map((i) => dateAParis(i))),
    formatMoney: empreinte(VALEURS.map((v) => formatMoney(v))),
    ecrituresSansObjet: empreinte([
      ecrituresSansObjet(brouillon, a.pieces, CATEGORIES, new Map(), null, PLAN, ventes.sources),
      // Une catégorie sans compte, et des pièces retirées du jeu fourni : les motifs et l'artefact de filtrage.
      ecrituresSansObjet(brouillon, a.pieces.slice(200), CATEGORIES.map((c) => (c.code === 'fournitures' ? { ...c, compte_comptable: null } : c)), new Map(), `${ANNEE}-03-31`, PLAN, ventes.sources),
    ]),
    analyserEcritures: empreinte([
      analyserEcritures(brouillon, aComptabiliser, false, paiements, MODELE, null, new Set(), BANQUES, PARTS_PERSONNELLES_ABSENTES),
      analyserEcritures(decales, aComptabiliser.slice(100), false, paiements, MODELE, `${ANNEE}-02-28`, new Set([a.pieces[7].id]), BANQUES, PARTS_PERSONNELLES_ABSENTES),
    ]),
    etatsDesVentes: empreinte(etats(brouillon, [])),
    etatsDesVentesAEcrire: empreinte(etats(sansLesVentes, [])),
    etatsDesVentesAReecrire: empreinte([etats(decales, []), etats(decales, [ANNEE - 1])]),
    pisteAudit: empreinte(pisteAudit(brouillon, a.pieces, a.lignes, [], {
      ouverture: null,
      immobilisations: a.immobilisations, factures: a.pieces, vehicules: [], caisse: operationsDeCaisse, plan: PLAN, banques: BANQUES,
      ventes: { ecritures: a.compositionDesVentes, factures: a.factures, encaissements: a.encaissements, exemplaires: [], transmissions: [], piecesCitees: AUCUNE_PIECE_CITEE },
      ecrituresLibres: a.libres,
    }, PARTS_PERSONNELLES_ABSENTES)),
    checklist: empreinte(sansLaTuileDesReleves(pointsDeLaChecklist({
      notesDeFrais: { etat: 'sans_objet' as const }, facturesDejaPayees: { etat: 'sans_objet' as const },
      piecesValidees: a.pieces, piecesAValider: [], cotisations: a.cotisations, lignes: a.lignes, relevesIncoherents: [], controlesReleves: a.controles,
      comptesBancaires: LECTURE_DES_COMPTES, doublonsTexte: [],
      immobilisations: a.immobilisations, natures: [], categories: CATEGORIES, ecritures: brouillon, emprunts: [], ventilations: [],
      ventilationsPartielles: false, reglements: [], reglementsPartiels: false, paiementsPartiels: false, lettragesManuels: [], vehicules: [],
      declarationsTva: [], declarationsPartielles: false, facturesEmises, transmissions: [], jumellesPartielles: false,
      facturesSources: ventes.sources, info: null, infoInconnue: null, anneesCloturees: [], ouverture: null, ouvertureIncomplete: null,
      aNouveaux: [], soldesReportes: [], entreesDeLOuvertureIncompletes: null, ventesFacturees: lectureDuReleve, caisse: a.caisseLue,
      entreesDeLaCaisseIncompletes: null, entreesDeLaDas2Incompletes: null, entreesDesRapprochementsIncompletes: null, entreesDeLaRepriseDesBiensIncompletes: null, entreesDesCumulsApresLaValidationIncompletes: null, inventaire: { etat: 'sans_objet' },
      assuranceMaladie: { lu: luControles, releveComplet: true }, bordereauxDeposes: null, numerosDeSecuriteSociale: null, facturesHorsPlateforme: null, libellesARegenererEnSante: null, franchise: null, fichesHorsDeFrance: null, vehiculesAuReel: VEHICULES_AU_REEL_DES_CONTROLES_ABSENTS, partsDesBiens: PARTS_DES_BIENS_DES_CONTROLES_ABSENTES, ecrituresLibres: ECRITURES_LIBRES_ABSENTES, sorties: SORTIES_ABSENTES, conditionsDesSorties: CONDITIONS_DES_SORTIES_SANS_OBJET,
    }, {
      assujettiTva: false, periodiciteTva: 'mensuelle', statutTva: null, modele: MODELE, frontiere: null, anneesValidees: [],
      aujourdHui: `${ANNEE}-12-31`, anneeCourante: ANNEE, moisEcoules: 11, premierJourDuMois: `${ANNEE}-12-01`,
      premiereAnneeTenue: null, offreAssuranceMaladie: { codeNaf: '86.22C', moduleOuvert: true },
    }))),
    candidatsPieces: empreinte(libres.map((l) => candidatsPieces(l, a.pieces, piecesPayees(paiements), ventes.sources).map((p) => p.id))),
    planAutomatique: empreinte(planRapprochementAutomatique(libres, a.pieces, a.cotisations, {
      pieces: piecesPayees(paiements), cotisations: new Set(a.lignes.map((l) => l.cotisation_id).filter((id): id is string => id != null)),
    }, new Map([[libres[3].id, 'réservé']]), ventes.sources, [])),
    planAutomatiqueAuxBornes: empreinte([
      planRapprochementAutomatique(libres.slice(0, 200), piecesAuxBornes, [], { pieces: new Set(), cotisations: new Set() }, new Map(), new Set(), []),
      planRapprochementAutomatique(libres.slice(0, 200), piecesAuxBornes, [], { pieces: new Set(piecesAuxBornes.filter((_, i) => i % 5 === 0).map((p) => p.id)), cotisations: new Set() }, new Map(), new Set(), [], 0),
      libres.slice(0, 200).map((l) => candidatsPieces(l, piecesAuxBornes, new Set(), new Set()).map((p) => p.id)),
    ]),
    prealables: empreinte(prealablesDeValidation({
      notesDeFrais: { etat: 'sans_objet' as const }, facturesDejaPayees: { etat: 'sans_objet' as const },
      annee: ANNEE, anneeCourante: ANNEE + 1, aujourdHui: `${ANNEE + 1}-01-15`, modele: MODELE, assujettiTva: false, anneesValidees: [],
      lectureIncomplete: null, ecrituresLibres: a.libres, piecesValidees: a.pieces, piecesAValider: [], categories: CATEGORIES, immobilisations: a.immobilisations,
      natures: [], ecritures: brouillon, lignes: a.lignes, ventilations: [], reglements: [], encaissees: [], cotisations: a.cotisations,
      vehicules: [], emprunts: [], aNouveaux: [], soldesReportes: [], declarationsTva: [], periodiciteTva: 'mensuelle',
      controlesReleves: a.controles, comptesBancaires: LECTURE_DES_COMPTES, doublonsTexte: [], facturesEmises, transmissions: [], facturesSources: ventes.sources, piecesCitees: ventes.piecesCitees,
      citationsDuRemede: citationsSansLecture(LECTURE_DES_COMPTES, a.lignes, a.controles, null),
      etatsDesVentes: etats(brouillon, []),
      ventesDeLaChecklist: ventesDeLaChecklist(lectureDuReleve, null), operationsDeCaisse, champsBnc: CHAMPS_BNC_NON_EXPORTES,
      declaration, saisies2035: AUCUNE_SAISIE_2035, inventaire: INVENTAIRE_SANS_OBJET, conservation: AUCUNE_CONSERVATION, sorties: SORTIES_SANS_OBJET, conditionsDesSorties: CONDITIONS_DES_SORTIES_SANS_OBJET, concordance,
    })),
  }
}

// LE LOT DE CHARGE-Q2 (30/11/2026) : la balance (et le bilan qui la lit), les défauts de la numérotation, l'ordre des lignes du
// FEC, les ventes du relevé et les ventes facturées, accélérés par des index et des listes complétées en place. Leur rendu est
// relevé sur des jeux TIRÉS de l'année du banc — l'ordre de chaque liste mélangé, une part des encaissements, des parts et des
// lignes de facture retirée (ce qui fait naître des ventes écartées), tous les mouvements du relevé lus avec les ventes —, et
// comparé à l'empreinte relevée sur le code d'AVANT ce lot (4f0754d8) : une liste dont l'ordre changerait, ou un index qui
// perdrait un élément, change l'empreinte.
// Les cinq relevées de nouveau le 02/12/2026 : le brouillon de l'année a perdu les 100 lignes des pièces que rien ne paie encore
// (DEMO2-Q4, ci-dessus) ; son mélange tire moins de nombres et décale tout le tirage — ventesDuReleve et ventesFacturees
// comprises, qui ne lisent pas le brouillon. Le générateur d'hier rétabli, les cinq empreintes d'avant reviennent à l'octet
// (7db7aa2c…, 03e3b38f…, 9fffdf71…, ebaa78d5…, cf1be733…).
const ATTENDUES_DU_TIRAGE = {
  balance: '0326f5998ded6feb1b6420993b873ef1469f5a01974312f64af8f2ec08702347',
  bilan: '2a035b0c8e79e0744adb3e7b97ed175c8154d80c4eb7bfdc5c7bb416098e017c',
  numerotation: '16eb27ab99b49e2a89c41db11bae536e3e46ff50b432c9b42938702e9a5fffd6',
  ventesDuReleve: '648a4a43faad280ce89ce663d57609d1985e7a2da7822df5b83f28253c57423f',
  ventesFacturees: '59eb5efa66708578cccd8d536e4b412dc6625ed2c84b88b7ee1233efbd8fa11c',
}

function melange<T>(suivant: () => number, liste: readonly T[]): T[] {
  const copie = [...liste]
  for (let i = copie.length - 1; i > 0; i--) {
    const j = entierTire(suivant, i + 1)
    ;[copie[i], copie[j]] = [copie[j], copie[i]]
  }
  return copie
}
const sansUnePart = <T,>(suivant: () => number, liste: readonly T[], part: number) => liste.filter(() => suivant() >= part)

function releveDuTirage(graine: number): Record<keyof typeof ATTENDUES_DU_TIRAGE, unknown> {
  const t = tirage(graine)
  const brouillon = melange(t, a.brouillon)
  // Plusieurs éléments sous une même clé, que l'année du banc ne porte pas : un avoir pour une facture sur dix, une seconde
  // ligne pour une sur cinq, et un encaissement sur cinq coupé en deux, chacun sa part.
  const avoirs = a.factures.filter(() => t() < 0.1).map((f) => ({ ...f, id: `${f.id}-avoir`, type: 'avoir' as const, facture_origine_id: f.id, numero: `A-${f.numero}` }))
  const lignesEnPlus = [
    ...avoirs.map((f) => ({ ...a.lignesDeFacture[0], facture_id: f.id, prix_unitaire_ht: 10 })),
    ...a.lignesDeFacture.filter(() => t() < 0.2).map((l) => ({ ...l, ordre: 2, prix_unitaire_ht: 5 })),
  ]
  const coupes = a.encaissements.filter(() => t() < 0.2)
  const coupe = new Set(coupes.map((e) => e.id))
  const moitie = (m: number) => Math.round(m * 50) / 100
  const encaissementsCoupes = coupes.flatMap((e) => [{ ...e, montant: moitie(e.montant) }, { ...e, id: `${e.id}-bis`, montant: Math.round((e.montant - moitie(e.montant)) * 100) / 100 }])
  const partsCoupees = encaissementsCoupes.map((e) => ({ ...a.parts.find((p) => p.encaissement_id === e.id.replace('-bis', ''))!, encaissement_id: e.id, montant: e.montant }))
  const encaissements = sansUnePart(t, melange(t, [...a.encaissements.filter((e) => !coupe.has(e.id)), ...encaissementsCoupes]), 0.05)
  const parts = sansUnePart(t, melange(t, [...a.parts.filter((p) => !coupe.has(p.encaissement_id)), ...partsCoupees]), 0.03)
  const lignesDeFacture = sansUnePart(t, melange(t, [...a.lignesDeFacture, ...lignesEnPlus]), 0.02)
  const factures = melange(t, [...a.factures, ...avoirs])
  const sources = {
    ...a.sourcesEcritures, factures, lignes: lignesDeFacture, encaissements, parts, mouvements: melange(t, a.lignes),
  }
  const numerotation = numeroterFec(brouillon, a.pieces, CATEGORIES, [], MODELE, a.lignes, a.compositionDesVentes,
    operationsPourLesControles(operationsDeCaisseDuDossier(a.caisseLue, D))!, CHAMPS_BNC_NON_EXPORTES, a.libres)
  return {
    balance: calculerBalance(brouillon, CATEGORIES, []),
    bilan: bilanDeLExercice({ exercice: ANNEE, ecritures: brouillon, categories: CATEGORIES, reprise: [], reportes: [], anneesValidees: [], pieces: a.pieces, modele: MODELE, aujourdHui: `${ANNEE}-11-07`, inventaire: INVENTAIRE_DES_CONTROLES_SANS_OBJET }),
    numerotation: [defautsDeNumerotation(numerotation), formaterFec(numerotation, new Map(), MODELE.mode)],
    ventesDuReleve: ventesDuReleve(true, D, { dossierId: D, etat: 'lue', sources }, ACCES_SANS_OBJET),
    ventesFacturees: ventesFacturees({ dossierId: D, factures, lignes: lignesDeFacture, encaissements, parts, acomptes: SANS_ACOMPTE, piecesCitees: AUCUNE_PIECE_CITEE }),
  }
}

describe('le lot de CHARGE-Q2 rend, sur des jeux tirés, le rendu d\'avant', () => {
  it('relève les empreintes de quatre tirages', () => {
    const rendus = [20261130, 1, 77, 4242].map(releveDuTirage)
    const relevees = Object.fromEntries(Object.keys(ATTENDUES_DU_TIRAGE)
      .map((cle) => [cle, empreinte(rendus.map((r) => r[cle as keyof typeof ATTENDUES_DU_TIRAGE]))]))
    // Le tirage fait naître des ventes écartées, et le relevé des mouvements classés : sinon l'empreinte ne garderait que le chemin heureux.
    expect(rendus.every((r) => (r.ventesFacturees as ReturnType<typeof ventesFacturees>).ecartees.length > 0)).toBe(true)
    expect(rendus.every((r) => (r.ventesFacturees as ReturnType<typeof ventesFacturees>).documents.some((d) => d.avoirId !== null))).toBe(true)
    expect(rendus.every((r) => {
      const v = r.ventesDuReleve as ReturnType<typeof ventesDuReleve>
      return v.etat === 'lue' && [...v.mouvements.values()].some((m) => m.etat === 'classe')
    })).toBe(true)
    expect(relevees).toEqual(ATTENDUES_DU_TIRAGE)
  })
})

// LE BANC DE CHARGE REJOUÉ À LA TAILLE D'UN PRATICIEN (24/12/2026) : le signal d'un justificatif possible (`justificatifPossible`,
// lib/reglesAffectation.ts), posé à chaque mouvement du relevé, jugeait toutes les pièces pour chaque mouvement et normalisait le
// libellé du mouvement ET le tiers de chaque pièce pour chaque paire (`tiersConfirmeParBanque`). Préparé une fois pour le relevé
// (`signalDuJustificatifPossible` : un index par montant, `piecesEnFaceDuReleve`, et les tiers des pièces libres rangés sous leurs
// cinq premières lettres), son rendu sur chaque mouvement de l'année et sur quatre variantes (une pièce sur dix en devise, des
// restes à régler, un tiers sur trois en minuscules, le type d'une pièce sur quatre inversé) est comparé à l'empreinte relevée sur le code d'avant (40a0989d).
const ATTENDUE_DU_JUSTIFICATIF = 'c5651a70a2e5bb717e5eb1a1f34b4bf9581b10092415a9fc45194375802944fd'

describe('le signal d\'un justificatif possible rend, préparé pour le relevé, le rendu d\'avant', () => {
  it('sur chaque mouvement de l\'année, et quatre variantes', () => {
    const paiements = paiementsDesPieces(a.lignes, [], [], paiementsParLaCaisseDuDossier(a.caisseLue, D)!)
    const ventes = ventesFacturees({ dossierId: D, factures: a.factures, lignes: a.lignesDeFacture, encaissements: a.encaissements, parts: a.parts, acomptes: SANS_ACOMPTE, piecesCitees: AUCUNE_PIECE_CITEE })
    const lecture = { dossierId: D, etat: 'lue' as const, sources: { ...a.sourcesEcritures, mouvements: a.lignes } }
    const candidats = candidatsDeLaVente(ventesDuReleve(true, D, lecture, ACCES_SANS_OBJET), lecture, [], new Set(a.associationsAm.map((x) => x.ligne_bancaire_id)))
    const piecesRapprochees = piecesPayees(paiements)
    const base = {
      pieces: horsDesNotesDeLExploitant(a.pieces.filter((p) => p.statut === 'validee'), MODELE.mode), piecesRapprochees,
      restesARegler: new Map<string, number>(), paiements, cotisations: a.cotisations,
      cotisationsRapprochees: new Set(a.lignes.map((l) => l.cotisation_id).filter((id): id is string => id != null)), ventes: candidats, facturesSources: ventes.sources,
    }
    const enDevise = base.pieces.map((p, i) => (i % 10 !== 0 ? p : {
      ...p, devise: 'USD', montant_devise: p.montant_ttc, taux_change: i % 20 === 0 ? null : 1, montant_ttc: i % 20 === 0 ? null : p.montant_ttc,
    }))
    const restes = new Map([...piecesRapprochees].slice(0, 150).map((id, i) => [id, 10 + i]))
    const minuscules = base.pieces.map((p, i) => (i % 3 === 0 ? { ...p, tiers: p.tiers?.toLowerCase() ?? null } : p))
    const inverses = base.pieces.map((p, i) => (i % 4 === 0 ? { ...p, type_piece: p.type_piece === 'vente' ? 'achat' as const : 'vente' as const } : p))
    const variantes = [base, { ...base, pieces: enDevise }, { ...base, restesARegler: restes }, { ...base, pieces: minuscules }, { ...base, pieces: inverses }]
    const rendus = variantes.map((j) => a.lignes.map(signalDuJustificatifPossible(j)))
    // Chaque chemin est atteint : sinon l'empreinte ne garderait que le montant.
    const phrases = new Set(rendus.flat())
    for (const debut of ['Une pièce du même montant attend', 'Une pièce du même montant, de sens contraire', 'Une pièce en devise, d’un montant compatible',
      'Une pièce en devise, datée', 'Un justificatif de ce tiers', 'Une pièce payée en partie']) {
      expect([...phrases].some((x) => x?.startsWith(debut)), debut).toBe(true)
    }
    expect(empreinte(rendus)).toBe(ATTENDUE_DU_JUSTIFICATIF)
    // Posé seul, mouvement par mouvement (la fiche d'un mouvement), le même rendu.
    const echantillon = a.lignes.filter((_, i) => i % 15 === 0)
    expect(echantillon.map((l) => justificatifPossible(l, variantes[1]))).toEqual(echantillon.map(signalDuJustificatifPossible(variantes[1])))
    // L'index des pièces en face rend, dans le même ordre, ce que rendent les deux questions posées sur toutes les pièces.
    const index = piecesEnFaceDuReleve(enDevise, piecesRapprochees, ventes.sources)
    for (const l of a.lignes) {
      expect(index.memeMontant(l)).toEqual(piecesDuMemeMontant(l, enDevise, piecesRapprochees, ventes.sources))
      expect(index.enDevise(l)).toEqual(piecesEnDeviseEnFace(l, enDevise, piecesRapprochees, ventes.sources))
    }
  })
})

// Et le même jour : `rapprochementProposeParLEncaissement` et les candidats d'un mouvement filtraient le registre entier des
// encaissements pour chaque mouvement ; un mouvement qu'aucun encaissement ne cite les saute (`mouvementsCites`). Le rendu des
// candidats de chaque mouvement et des mouvements hors des lots, sur l'année et sur l'année dont un encaissement sur cinq perd son
// mouvement (des encaissements sans mouvement, candidats des crédits) et un sur sept passe à une facture d'avant la bascule, comparé
// à l'empreinte relevée sur le code d'avant (40a0989d).
const ATTENDUE_DES_CANDIDATS = '1d574ae69c88deb50c2369439065e69663bee44419c78f87e1e0f0b8ee20a232'

describe('les candidats de la vente rendent, sans filtrer le registre pour chaque mouvement, le rendu d\'avant', () => {
  it('sur l\'année, et des encaissements détachés de leur mouvement', () => {
    const detaches = new Set(a.encaissements.filter((_, i) => i % 5 === 0).map((e) => e.id))
    const avant = new Set(a.factures.filter((_, i) => i % 7 === 3).map((f) => f.id))
    const variantes = [a.sourcesEcritures, {
      ...a.sourcesEcritures,
      encaissements: a.sourcesEcritures.encaissements.map((e) => (detaches.has(e.id) ? { ...e, ligne_bancaire_id: null } : e)),
      factures: a.sourcesEcritures.factures.map((f) => (avant.has(f.id) ? { ...f, source_de_la_vente: false } : f)),
    }]
    const rendus = variantes.map((sources) => {
      const lecture = { dossierId: D, etat: 'lue' as const, sources: { ...sources, mouvements: a.lignes } }
      const ventes = ventesDuReleve(true, D, lecture, ACCES_SANS_OBJET)
      const candidats = candidatsDeLaVente(ventes, lecture, [], new Set(a.associationsAm.map((x) => x.ligne_bancaire_id)))
      return [a.lignes.map((l) => candidatsDuMouvement(candidats, l)), horsDesLotsAvecLesCandidats(new Map(), candidats, a.lignes)]
    })
    expect((rendus[1][0] as unknown[][]).some((x) => x.length > 0)).toBe(true)
    expect(empreinte(rendus)).toBe(ATTENDUE_DES_CANDIDATS)
  })
})
