import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ContexteDossier } from '../../test/exercicesValides'
import BanqueTab, { MOUVEMENT_CHANGE_DEPUIS } from './BanqueTab'
import { EmplacementPanneauDroit, FournisseurPanneauDroit } from '../../components/PanneauDroit'
import type {
  Categorie, ControleReleveBancaire, CotisationDeclaree, DeclarationTva, EcritureBrouillon, LettrageManuel, LigneBancaire, OperationCaisse, Piece,
  RegleAffectationBancaire, RegleBancaireIgnoree, ReglementGroupe, VentilationBancaire,
} from '../../lib/types'
import type { ModeleComptable } from '../../lib/engagement'
import type { Emprunt } from '../../lib/emprunts'
import { REFUS_PAIEMENT_TVA_CLASSE } from '../../lib/liquidationTva'
import type { Predicat } from '../../test/filtresPostgrest'
import { NON_VALIDEE } from '../../test/ecritures'
import { PLAN_DECALE, PLAN_PAR_DEFAUT, PREFIXES_DECALES } from '../../lib/planComptable'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../../test/modeles'
import { aujourdHuiAParis, formatDate, formatMoney } from '../../lib/format'
import { PHRASE_DE_LA_PIECE_CHANGEE, phraseDeLaCoupureDuLot } from '../../lib/versionDeLaPieceAssociee'
import { REFUS_SANS_CONVENTION } from '../../lib/couvertureRelue'
import { PHRASE_DES_CONTROLES_NON_LUS } from '../../lib/importDansUnMoisCouvert'
import { REFUS_OUVERTURE_ILLISIBLE, REFUS_SANS_OUVERTURE } from '../../lib/controleDeLOfxParLEnchainement'
import { createHash } from 'node:crypto'

// « Tout rapprocher automatiquement » n'avait AUCUN verrou en `useRef`, contrairement à son voisin
// `validerEtRapprocherLot` juste au-dessus dans le fichier : il ne se désactivait que via
// `rapprochementAuto`, un ÉTAT React qui ne prend effet qu'au rendu suivant. Un double clic partait
// donc deux fois dans le même lot — même défaut que VehiculesCard, ImportDossierModal et « C'est une
// facture » (DocumentsTab), retrouvé ici en écrivant le test plutôt qu'en relisant le code.
const faux = vi.hoisted(() => ({
  lignes: [] as LigneBancaire[],
  pieces: [] as unknown[],
  updatesLignes: [] as Record<string, unknown>[],
  // Les mouvements qu'une mise à jour EN LOT désigne (`.in('id', …)`) : ceux qu'une règle « toujours ignorer » neuve fait
  // ignorer parmi les mouvements déjà importés.
  idsMisAJour: [] as unknown[][],
  // La promesse de la première mise à jour de ligne bancaire est gardée en attente : c'est la
  // fenêtre réelle pendant laquelle un second clic arrive. La résoudre tout de suite supprimerait
  // la fenêtre même que le verrou est censé fermer.
  resoudreUpdateLigne: null as null | (() => void),
  // La lecture des relevés déjà classés dans Documents, refusée à la demande.
  erreurReleves: null as string | null,
  // La relecture d'une pièce sous sa version (VERROU57-Q2, Q4), refusée ou coupée à la demande.
  erreurRelecturePiece: null as { message: string } | null,
  // La relecture d'un mouvement avant `rapprocher_cotisation` (sql-5#1), refusée ou coupée à la demande.
  erreurRelectureMouvement: null as { message: string } | null,
  // La mise à jour des montants d'une pièce refusée par la base (sql-15#1 : la garde de la part personnelle, 23514).
  erreurMajPiece: null as { code: string; message: string } | null,
  // Mises à jour de ligne appliquées tout de suite, pour les tests qui ne regardent pas la fenêtre
  // d'attente — ou refusées, pour ceux qui regardent ce que l'écran fait d'un échec.
  majImmediate: false,
  // La base qui n'annonce pas le nombre de lignes écrites par une mise à jour en lot (le compte demandé reste sans réponse).
  compteMuet: false,
  erreurMajLigne: null as string | null,
  // La RELECTURE du relevé retenue à la demande : c'est la fenêtre pendant laquelle le panneau montre
  // encore l'état d'avant, et que le verrou doit couvrir.
  retenirLectureLignes: false,
  resoudreLectureLignes: null as null | (() => void),
  // Ce que le faux serveur fait d'un import (`insert` sur `lignes_bancaires`) AU MOMENT où il l'écrit : y poser les mouvements
  // écrits, ou retenir la relecture qui suit. Nul, l'insertion n'est que comptée. Posé à l'insertion, et non avant le clic :
  // depuis les courses du 24/12/2026, l'import relit le relevé juste avant d'écrire, et un mouvement posé avant le clic s'y
  // lirait comme l'import d'un autre onglet.
  aLInsertionDesLignes: null as null | (() => void),
  updatesPieces: [] as Record<string, unknown>[],
  insertions: [] as { table: string; valeur: Record<string, unknown> }[],
  // Le serveur qui cesse de rendre au-delà de N lignes d'une table tout en annonçant le vrai total :
  // la panne qui produit une lecture INCOMPLÈTE (voir lib/lectureComplete.ts). Par table, parce que
  // chaque lot ne regarde pas les mêmes lectures.
  muet: {} as Record<string, number>,
  // Ce que « lit » le faux pdf.js : des lignes de texte avec l'abscisse de leur montant.
  lignesPdf: [] as { texte: string; xFin: number }[],
  // Les lignes d'écriture de la pièce, que la contrepartie banque lit avant d'écrire ; vides, elle
  // renonce (rien à compléter). Et les dates qu'elle réécrit, avec leurs filtres.
  ecritures: [] as { id: string; compte: string; ligne_bancaire_id?: string | null }[],
  updatesEcritures: [] as { valeur: Record<string, unknown>; filtres: string[] }[],
  // Les suppressions d'écritures, avec leurs filtres : c'est ce qui dit QUELLES lignes l'annulation
  // d'un rapprochement retire.
  suppressionsEcritures: [] as string[][],
  faceALExploitant: 1 as number | null,
  // L'insertion d'une écriture refusée par la base : c'est ce qui fait dire à l'écran que l'écriture
  // de la banque n'a pas pu être créée.
  // Une chaîne (le message seul), ou l'erreur entière telle que PostgREST la rend, son code compris (VALID-RAPP-Q3).
  erreurInsertionEcritures: null as string | { message: string; code: string } | null,
  // Les catégories du dossier (ligne 26.6), et les appels aux fonctions SQL de l'affectation — que le
  // faux serveur APPLIQUE au relevé, pour que la relecture montre le mouvement dans son nouvel état.
  categories: [] as Categorie[],
  rpcs: [] as { nom: string; args: Record<string, unknown> }[],
  erreurRpc: null as string | null,
  // Le rang (à partir de 1, tous appels confondus) du seul appel que le faux serveur refuse — le virement entre comptes inachevé.
  erreurRpcAuRang: null as number | null,
  // Les règles d'affectation, ce que l'écran en écrit (`upsert`) et en retire (`delete`) — et le refus
  // de l'un ou l'autre à la demande.
  reglesAffectation: [] as RegleAffectationBancaire[],
  upserts: [] as { table: string; valeur: Record<string, unknown>; options: unknown }[],
  suppressionsRegles: [] as string[][],
  erreurUpsert: null as string | null,
  erreurSuppressionRegle: null as string | null,
  // Le lot refusé au N-ième envoi (1 pour le premier) : ce qui dit ce que l'écran annonce d'un refus au
  // milieu d'un lot découpé en envois.
  refusAuEnvoi: null as number | null,
  // L'envoi d'un lot dont la réponse ne revient pas : la base l'ÉCRIT, le navigateur ne reçoit que l'erreur du moteur.
  coupureAuEnvoi: null as number | null,
  // Les échéances de cotisation : un justificatif possible pour le lot des règles, et une lecture qui
  // peut être partielle comme les autres.
  cotisations: [] as CotisationDeclaree[],
  // Les emprunts du dossier (lib/echeanceEmprunt.ts) : une lecture qui peut être partielle, et deux
  // fonctions SQL que le faux serveur APPLIQUE au relevé.
  emprunts: [] as Emprunt[],
  // Les parts des mouvements ventilés (lib/ventilationBanque.ts) : une lecture qui peut être partielle, et
  // deux fonctions SQL que le faux serveur APPLIQUE au relevé et à ses parts.
  ventilations: [] as VentilationBancaire[],
  // Les parts des virements qui règlent plusieurs pièces (lib/reglementGroupe.ts) : une lecture qui peut être
  // partielle, et deux fonctions SQL que le faux serveur APPLIQUE au relevé et à ses parts.
  reglements: [] as ReglementGroupe[],
  // La connexion bancaire de la carte (ConnexionBancaireCard) : aucune par défaut. Les tests de CÂBLAGE la
  // programment — la connexion que rend `statut`, et ce que rend la récupération.
  connexionBancaire: null as null | { connexion: Record<string, unknown>; recuperation: Record<string, unknown> },
  // Les règles « toujours ignorer » du dossier : elles décident du statut ÉCRIT à l'import d'un mouvement.
  reglesIgnorees: [] as RegleBancaireIgnoree[],
  // Le retrait d'une règle « toujours ignorer » que la base refuse, avec sa raison.
  erreurRetraitRegleIgnoree: null as string | null,
  // L'insertion d'une règle « toujours ignorer » écrite en base, mais sa réponse perdue (connexion coupée).
  coupureInsertionRegleIgnoree: false,
  // Les écritures VALIDÉES et les biens que lit `lirePiecesFigees` : ce qu'un exercice validé a figé. Servies à part
  // des écritures que la contrepartie banque relit, sur le filtre que la lecture pose (`statut=validee`).
  ecrituresValidees: [] as { id: string; statut: string; date: string; piece_id: string | null; immobilisation_id: string | null }[],
  immobilisations: [] as { id: string; piece_id: string | null }[],
  // Les lettrages faits à la main (lib/lettragesLecture.ts), et le brouillon que leur lecture relit — servi FILTRÉ comme
  // la requête le demande, comptes de tiers seulement : un faux qui rendrait tout ne verrait pas une liste de comptes
  // amputée.
  lettrages: [] as LettrageManuel[],
  brouillon: [] as EcritureBrouillon[],
  // Les déclarations de TVA du dossier (lib/liquidationTva.ts) : une lecture qui peut être partielle, et deux fonctions
  // SQL que le faux serveur APPLIQUE au relevé — le lien et le statut, l'écriture n'étant pas relue ici.
  declarations: [] as DeclarationTva[],
  // Les opérations de la caisse du dossier (lib/caisseLecture.ts) : aucune par défaut. Un paiement d'une pièce par la caisse
  // (étape C9a) est un paiement de plus de cette pièce, que l'alignement sur la banque compte (relecture du 01/11/2026).
  operationsCaisse: [] as OperationCaisse[],
  // Les contrôles des relevés déjà importés (lib/controlesReleves.ts) : aucun par défaut ; `null` : leur lecture refusée.
  controlesReleves: [] as ControleReleveBancaire[] | null,
  // L'écriture du contrôle refusée, sa lecture permise (relecture adverse du 25/12/2026 : une lecture refusée retient l'import).
  ecritureDesControlesRefusee: false,
  comptesBancaires: [] as { id: string; libelle: string; principal: boolean; fin_d_identifiant: string | null; compte: string | null;
    compte_propre_depuis: string | null; ouvert_le: string | null; clos_le: string | null }[],
  // Lecture après lecture, ce que rendent les comptes (le premier rendu, puis le suivant…) ; vide : `comptesBancaires`.
  comptesParLecture: [] as unknown[][],
  // La lecture des comptes refusée (contrepartie-banque#1) : les 512 du dossier ne se savent pas.
  erreurComptes: null as string | null,
  updatesComptes: [] as { valeur: Record<string, unknown>; filtres: string[] }[],
  // L'import d'un relevé dont la réponse ne revient pas (relecture du 12/12/2026) : la base ÉCRIT les lignes, et le navigateur ne
  // reçoit que l'erreur du moteur, « TypeError: Failed to fetch ».
  coupureALImport: false,
  // Le retrait d'un mouvement (le remède d'un relevé qui ne tient plus, REL-BQ1-Q10) : les identifiants demandés ; refusé, la
  // base ne rend aucune ligne et le mouvement reste.
  retraitsDeLignes: [] as unknown[],
  retraitDeLigneRefuse: false,
  // Les tables COMPTÉES par une ligne d'en-tête (`select(…, { head: true })`) : la règle du tiers en santé (PATIENT-FEC-Q1) compte
  // ainsi les imports de l'assurance maladie, le drapeau levé seulement.
  comptesEnTete: [] as string[],
  // Ces comptes restent sans réponse (la règle du tiers pas encore lue, le drapeau levé) : ce que l'écran dit pendant ce temps.
  comptesEnAttente: false,
}))

// BanqueTab importe aussi lib/pdfText (import de relevé PDF), qui charge pdf.js — celui-ci touche au
// DOM dès l'import (voir CLAUDE.md, « Même règle pour les dépendances navigateur ») et lève sous
// jsdom faute de `DOMMatrix`. Aucune fonctionnalité PDF n'est exercée par ce test : le module est
// donc remplacé, exactement comme `lib/supabase` l'est ci-dessous pour ce qui parle à la base.
vi.mock('../../lib/pdfText', () => ({ extractPdfLignes: async () => faux.lignesPdf }))
// LE TIERS D'UNE PIÈCE « AUTRE » D'UN DOSSIER DE SANTÉ (PATIENT-FEC-Q1) : un accesseur, BAISSÉ comme le vrai (`reinitialiser`).
const drapeauTiers = vi.hoisted(() => ({ leve: false }))
vi.mock('../../lib/tiersDesPiecesEnSanteDrapeau', () => ({ get TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU() { return drapeauTiers.leve } }))
// LE DRAPEAU DU PAIEMENT PAR LA CAISSE (ligne 26.6, étape C9a), ÉCRIT : un accesseur, BAISSÉ par défaut (`reinitialiser`) —
// l'état d'aujourd'hui, quelle que soit la valeur du module, que la migration lèvera. Levé, la redate d'une pièce écarte la
// ligne d'une opération de caisse (lib/contrepartieBanque.ts) : les cas « levé » le disent filtre pour filtre.
const drapeauDuPaiement = vi.hoisted(() => ({ leve: false }))
vi.mock('../../lib/paiementParLaCaisse', async (original) => {
  const module = await original<typeof import('../../lib/paiementParLaCaisse')>()
  // Et les paiements que l'écran passe aux moteurs, selon le MÊME accesseur : le module les tire de sa propre constante,
  // que l'accesseur ne remplace pas.
  return {
    ...module, get PAIEMENT_PAR_LA_CAISSE_EXPORTE() { return drapeauDuPaiement.leve },
    paiementsParLaCaisseDuDossier: (...args: Parameters<typeof module.paiementsParLaCaisseDuDossier>) =>
      module.paiementsParLaCaisseDuDossierSelon(drapeauDuPaiement.leve, ...args),
  }
})
// LE DRAPEAU DU SENS DES RÈGLES « TOUJOURS IGNORER » (REGLES-Q1 ; la migration `sens_des_regles_ignorees`, préparée), ÉCRIT :
// un accesseur, BAISSÉ par défaut (`reinitialiser`) — l'état d'aujourd'hui, quelle que soit la valeur du module, que la
// migration lèvera ; levé, une règle retient le sens du mouvement qui la crée (les cas « levé » le disent).
const drapeauDuSens = vi.hoisted(() => ({ leve: false }))
vi.mock('../../lib/sensDesReglesIgnorees', async (original) => {
  const module = await original<typeof import('../../lib/sensDesReglesIgnorees')>()
  return { ...module, get SENS_DES_REGLES_IGNOREES_EXPORTE() { return drapeauDuSens.leve } }
})
// Plusieurs comptes bancaires (MCB2) : le drapeau `COMPTES_BANCAIRES_PREVUS` joué dans ses deux états ; baissé (le défaut),
// l'import ne lit aucun compte et n'en écrit aucun, comme avant MCB ; levé, il lit `faux.comptesBancaires`.
const drapeauDesComptes = vi.hoisted(() => ({ leve: false }))
// IMPORT-COMPTE-Q1 (A), préparée le 25/12/2026 : le drapeau `RETRAIT_D_UN_IMPORT_PREVU`, BAISSÉ comme le vrai, levé par son bloc.
const drapeauDuRetrait = vi.hoisted(() => ({ leve: false }))
vi.mock('../../lib/retraitDUnImport', async (original) => {
  const module = await original<typeof import('../../lib/retraitDUnImport')>()
  return { ...module, get RETRAIT_D_UN_IMPORT_PREVU() { return drapeauDuRetrait.leve } }
})
vi.mock('../../lib/comptesBancaires', async (original) => {
  const module = await original<typeof import('../../lib/comptesBancaires')>()
  return { ...module, get COMPTES_BANCAIRES_PREVUS() { return drapeauDesComptes.leve } }
})
// La date de valeur (EXP58-Q4) : baissé, l'import lit, montre et écrit ce qu'il écrivait hier ; levé, il la garde.
const drapeauDateDeValeur = vi.hoisted(() => ({ leve: false }))
vi.mock('../../lib/dateDeValeur', async (original) => {
  const module = await original<typeof import('../../lib/dateDeValeur')>()
  return { ...module, get DATE_DE_VALEUR_PREVUE() { return drapeauDateDeValeur.leve } }
})
// REL-BQ1 : le drapeau `COUVERTURE_RELUE_PREVUE` joué par un accesseur — baissé par défaut, comme le vrai : l'écran d'hier ;
// levé par les cas de la convention du solde et des relevés qui ne tiennent plus (en fin de fichier), qui le rebaissent.
const drapeauDeLaCouverture = vi.hoisted(() => ({ leve: false }))
vi.mock('../../lib/couvertureRelue', async (original) => {
  const module = await original<typeof import('../../lib/couvertureRelue')>()
  return { ...module, get COUVERTURE_RELUE_PREVUE() { return drapeauDeLaCouverture.leve } }
})
// BANQUENEUF4-Q1 (A), la n° 191 : le drapeau `EMPREINTE_DU_RELEVE_PREVUE` joué par un accesseur — baissé par défaut, son état d'avant
// (levé depuis le 28/12/2026, 341) : l'import d'hier ; levé par les cas de l'empreinte du fichier (en fin de fichier), qui le rebaissent.
const drapeauDeLEmpreinte = vi.hoisted(() => ({ leve: false }))
vi.mock('../../lib/empreinteDuReleve', async (original) => {
  const module = await original<typeof import('../../lib/empreinteDuReleve')>()
  return { ...module, get EMPREINTE_DU_RELEVE_PREVUE() { return drapeauDeLEmpreinte.leve } }
})
// OFX-COUV-Q1 (A), tranchée le 20/12/2026 : le drapeau `CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU` joué par un accesseur — LEVÉ
// par défaut, comme le vrai ; baissé par le cas qui garde l'import d'un OFX d'hier (en fin de fichier), qui le relève.
// OFXJOUR-Q1 (B), tranchée le 25/12/2026 : le drapeau `JOUR_LAISSE_OUVERT_DIT_PREVU`, LEVÉ comme le vrai, baissé par son bloc.
const drapeauDuJourOuvert = vi.hoisted(() => ({ leve: true }))
vi.mock('../../lib/jourLaisseOuvertDrapeau', () => ({ get JOUR_LAISSE_OUVERT_DIT_PREVU() { return drapeauDuJourOuvert.leve } }))
const drapeauDeLOfx = vi.hoisted(() => ({ leve: true }))
vi.mock('../../lib/controleDeLOfxParLEnchainement', async (original) => {
  const module = await original<typeof import('../../lib/controleDeLOfxParLEnchainement')>()
  return { ...module, get CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU() { return drapeauDeLOfx.leve } }
})
// REL-BQ1-Q10 (A), tranchée le 20/12/2026 : le drapeau `REMEDE_DU_RELEVE_PREVU` joué de même — LEVÉ par défaut, comme le vrai ;
// baissé par le cas qui garde la carte d'hier.
const drapeauDuRemede = vi.hoisted(() => ({ leve: true }))
vi.mock('../../lib/remedeDuReleve', async (original) => {
  const module = await original<typeof import('../../lib/remedeDuReleve')>()
  return { ...module, get REMEDE_DU_RELEVE_PREVU() { return drapeauDuRemede.leve } }
})
// LES JUMEAUX À L'IMPORT (lib/jumeauxALImport.ts) : le drapeau `JUMEAUX_A_L_IMPORT_PREVUS` joué de même — LEVÉ par défaut, comme le
// vrai depuis le 20/12/2026 (JUMEAUX-Q1 (A)) ; baissé par le cas de l'import d'hier (en fin de fichier), qui le relève.
const drapeauDesJumeaux = vi.hoisted(() => ({ leve: true }))
vi.mock('../../lib/jumeauxALImport', async (original) => {
  const module = await original<typeof import('../../lib/jumeauxALImport')>()
  return { ...module, get JUMEAUX_A_L_IMPORT_PREVUS() { return drapeauDesJumeaux.leve } }
})
// LE BOUTON D'IMPORT D'UN RELEVÉ, sous ses deux formes (banc du 19/12/2026) : « Importer N lignes » compte ce qui ENTRERA (la phrase
// « N lignes entreront »), et « Aucune ligne à importer », grisé, quand rien n'entre. Un cas qui ne tient pas au nombre le prend
// par ce motif ; un cas qui le dit le nomme en entier.
const BOUTON_D_IMPORT = /^(?:Importer \d+ lignes?|Aucune ligne à importer)$/
// Le justificatif qu'on ouvre depuis la fiche d'un mouvement : le chemin demandé, sans ouvrir d'onglet.
const justificatifs = vi.hoisted(() => ({ ouverts: [] as string[] }))
vi.mock('../../lib/depot', () => ({
  ouvrirJustificatif: async (chemin: string) => { justificatifs.ouverts.push(chemin) },
}))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatIn, predicatIs, predicatNot, predicatOr } = await import('../../test/filtresPostgrest')
  const compteDeLExploitant = (await import('../../lib/planComptable')).PLAN_PAR_DEFAUT.exploitant
  function chaine(table: string) {
    let operation = 'select'
    let idFiltre: unknown = null
    // Les identifiants d'une mise à jour EN LOT (`.in('id', …)`), et le compte que l'appelant demande (`update(valeurs,
    // { count: 'exact' })`) : le faux serveur n'applique le lot qu'à ces lignes, filtres compris, et rend le nombre écrit.
    let idsEnLot: unknown[] | null = null
    let compteDemande = false
    let valeurMaj: Record<string, unknown> = {}
    let valeurUpsert: Record<string, unknown>[] = []
    const filtres: string[] = []
    // Les filtres APPLIQUÉS aux catégories (voir src/test/filtresPostgrest.ts) : lues sur le seul
    // dossier au lieu du dossier ET du cabinet, elles disparaissent toutes en production — aucune n'y
    // appartient à un dossier —, et un faux qui ignorait les deux filtres ne pouvait pas le voir.
    const predicats: Predicat[] = []
    // Une lecture du brouillon restreinte à des COMPTES : celle des lettrages faits à la main, servie par `faux.brouillon`.
    let surDesComptes = false
    let unique = false
    let enTete = false
    let debut = 0
    let fin = Number.MAX_SAFE_INTEGER
    const c: Record<string, unknown> = {}
    Object.assign(c, {
      select: (_colonnes?: string, options?: { head?: boolean }) => { if (options?.head) { faux.comptesEnTete.push(table); enTete = true } return c },
      // `.select('id').maybeSingle()` après une mise à jour : la ligne écrite, ou rien.
      maybeSingle: () => { unique = true; return c },
      eq: (colonne: string, valeur: unknown) => {
        if (colonne === 'id') idFiltre = valeur
        filtres.push(`${colonne}=${valeur}`)
        predicats.push(predicatEq(colonne, valeur))
        return c
      },
      neq: (colonne: string, valeur: unknown) => { filtres.push(`${colonne}!=${valeur}`); return c },
      // Le retrait d'un règlement en engagement écarte les lignes d'une vente facturée (R1) : `.is(colonne, null)`.
      is: (colonne: string, valeur: unknown) => { filtres.push(`${colonne} is ${valeur}`); predicats.push(predicatIs(colonne, valeur)); return c },
      not: (colonne: string, operateur: string, valeur: unknown) => { predicats.push(predicatNot(colonne, operateur, valeur)); return c },
      or: (expression: string) => { predicats.push(predicatOr(expression)); return c },
      order: () => c,
      in: (colonne: string, valeurs: unknown[]) => {
        if (colonne === 'compte') surDesComptes = true
        if (table === 'lignes_bancaires' && operation === 'update' && colonne === 'id') { faux.idsMisAJour.push(valeurs); idsEnLot = valeurs }
        predicats.push(predicatIn(colonne, valeurs))
        return c
      },
      delete: () => { operation = 'delete'; return c },
      update: (valeur: Record<string, unknown>, options?: { count?: string }) => {
        operation = 'update'
        valeurMaj = valeur
        compteDemande = options?.count === 'exact'
        if (table === 'lignes_bancaires') faux.updatesLignes.push(valeur)
        if (table === 'pieces') faux.updatesPieces.push(valeur)
        if (table === 'ecritures_brouillon') faux.updatesEcritures.push({ valeur, filtres })
        if (table === 'comptes_bancaires') faux.updatesComptes.push({ valeur, filtres })
        return c
      },
      insert: (valeur: Record<string, unknown>) => {
        operation = 'insert'
        faux.insertions.push({ table, valeur })
        if (table === 'lignes_bancaires') faux.aLInsertionDesLignes?.()
        return c
      },
      upsert: (valeur: Record<string, unknown>, options: unknown) => {
        operation = 'upsert'
        valeurUpsert = Array.isArray(valeur) ? valeur : [valeur]
        faux.upserts.push({ table, valeur, options })
        return c
      },
      range: (d: number, f: number) => { debut = d; fin = f; return c },
      then: (suite: (r: unknown) => unknown) => {
        if (enTete && faux.comptesEnAttente) return new Promise<never>(() => {})
        const muet = faux.muet[table]
        if (operation === 'select' && muet != null) {
          const toutes = table === 'lignes_bancaires' ? faux.lignes : table === 'pieces' ? faux.pieces
            : table === 'categories' ? filtrer(faux.categories, predicats)
              : table === 'regles_affectation_bancaire' ? filtrer(faux.reglesAffectation, predicats)
                : table === 'cotisations_declarees' ? faux.cotisations
                  : table === 'emprunts' ? faux.emprunts
                    : table === 'ventilations_bancaires' ? faux.ventilations
                      : table === 'reglements_groupes' ? faux.reglements
                        : table === 'regles_bancaires_ignorees' ? faux.reglesIgnorees
                          : table === 'immobilisations' ? faux.immobilisations
                            : table === 'declarations_tva' ? faux.declarations
                            : table === 'lettrages_manuels' ? filtrer(faux.lettrages, predicats)
                              : table === 'ecritures_brouillon' && surDesComptes ? filtrer(faux.brouillon, predicats) : []
          const rendu = toutes.slice(debut, Math.min(fin + 1, muet))
          return Promise.resolve({ data: rendu, error: null, count: toutes.length }).then(suite)
        }
        if (table === 'lignes_bancaires' && operation === 'update' && faux.erreurMajLigne) {
          return Promise.resolve({ data: null, error: { message: faux.erreurMajLigne } }).then(suite)
        }
        // Le faux serveur n'applique la mise à jour qu'aux lignes que TOUS ses filtres désignent — `statut=non_rapprochee`
        // compris, la condition des rapprochements — et rend celles qu'il a écrites, comme `.select('id')`.
        // Un lot (`.in('id', …)`) désigne ses lignes comme `.eq('id', …)` la sienne : sans ce second cas, le faux n'en écrivait aucune.
        const visees = () => new Set(filtrer(faux.lignes.filter((l) => (idsEnLot ? idsEnLot.includes(l.id) : l.id === idFiltre)), predicats).map((l) => l.id))
        // Le compte n'est rendu que s'il est demandé, et jamais quand `faux.compteMuet` le tait (la base qui ne le rend pas).
        const compte = (ids: Set<string>) => (compteDemande && !faux.compteMuet ? { count: ids.size } : {})
        const ecrites = (ids: Set<string>) => (unique ? ([...ids].map((id) => ({ id }))[0] ?? null) : [...ids].map((id) => ({ id })))
        if (table === 'lignes_bancaires' && operation === 'update' && faux.majImmediate) {
          const ids = visees()
          faux.lignes = faux.lignes.map((l) => (ids.has(l.id) ? { ...l, ...valeurMaj } as LigneBancaire : l))
          return Promise.resolve({ data: ecrites(ids), error: null, ...compte(ids) }).then(suite)
        }
        if (table === 'lignes_bancaires' && operation === 'update') {
          // La mise à jour reste en attente jusqu'à `resoudreUpdateLigne` : c'est la fenêtre
          // réseau réelle pendant laquelle un second clic arriverait. Une fois « résolue », elle
          // applique réellement la valeur — sinon le rechargement suivant verrait une ligne encore
          // "non_rapprochee" et le bouton réapparaîtrait à tort.
          return new Promise((resoudre) => {
            faux.resoudreUpdateLigne = () => {
              // `as` ici seulement : on simule le serveur qui applique un `update` partiel. La FABRIQUE,
              // elle, reste typée sans `as` — c'est là que le compilateur doit mordre.
              const ids = visees()
              faux.lignes = faux.lignes.map((l) => (ids.has(l.id) ? { ...l, ...valeurMaj } as LigneBancaire : l))
              resoudre({ data: ecrites(ids), error: null, ...compte(ids) })
            }
          }).then(suite)
        }
        if (table === 'lignes_bancaires' && operation === 'select' && faux.retenirLectureLignes) {
          faux.retenirLectureLignes = false
          return new Promise((resoudre) => {
            faux.resoudreLectureLignes = () => resoudre({ data: faux.lignes, error: null, count: faux.lignes.length })
          }).then(suite)
        }
        if (table === 'lignes_bancaires' && operation === 'upsert') {
          // L'import de la connexion bancaire : le faux serveur ÉCRIT les lignes et rend celles qu'il a
          // écrites, comme `ignoreDuplicates` — un identifiant externe déjà présent n'est ni réécrit ni rendu.
          const deja = new Set(faux.lignes.map((l) => l.id_externe))
          const ecrites = valeurUpsert.filter((l) => !deja.has(String(l.id_externe)))
          // Le compte bancaire, comme le déclencheur de la base le pose : celui que l'écriture dit, sinon le seul du dossier.
          faux.lignes = [...faux.lignes, ...ecrites.map((l, i): LigneBancaire => ({
            id: `importee-${faux.lignes.length + i}`, dossier_id: String(l.dossier_id),
            compte_bancaire_id: typeof l.compte_bancaire_id === 'string' ? l.compte_bancaire_id : 'cb-essai', date: String(l.date),
            libelle: String(l.libelle), montant: Number(l.montant), statut: l.statut as LigneBancaire['statut'],
            piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
            source_fichier: String(l.source_fichier), libelle_brut: null, emprunt_id: null, emprunt_echeance: null,
            emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: String(l.id_externe),
            created_at: '2025-06-20T09:00:00Z',
            encaissements_de_factures: false,
          }))]
          return Promise.resolve({ data: ecrites.map((l) => ({ id_externe: l.id_externe })), error: null }).then(suite)
        }
        if (table === 'lignes_bancaires' && operation === 'insert' && faux.coupureALImport) {
          faux.coupureALImport = false
          const ecrites = faux.insertions[faux.insertions.length - 1].valeur as unknown as Record<string, unknown>[]
          faux.lignes = [...faux.lignes, ...ecrites.map((l, i) => ligneDeTest({
            id: `coupee-${i}`, date: String(l.date), libelle: String(l.libelle), montant: Number(l.montant), source_fichier: String(l.source_fichier),
          }))]
          return Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' } }).then(suite)
        }
        if (table === 'lignes_bancaires' && operation === 'delete') {
          faux.retraitsDeLignes.push(idFiltre)
          if (faux.retraitDeLigneRefuse || !faux.lignes.some((l) => l.id === idFiltre)) return Promise.resolve({ data: null, error: null }).then(suite)
          faux.lignes = faux.lignes.filter((l) => l.id !== idFiltre)
          return Promise.resolve({ data: { id: idFiltre }, error: null }).then(suite)
        }
        // La relecture d'un mouvement juste avant `rapprocher_cotisation` (sql-5#1) : une ligne au plus, filtres appliqués.
        if (table === 'lignes_bancaires' && operation === 'select' && unique) {
          if (faux.erreurRelectureMouvement) return Promise.resolve({ data: null, error: faux.erreurRelectureMouvement }).then(suite)
          return Promise.resolve({ data: filtrer(faux.lignes, predicats)[0] ?? null, error: null }).then(suite)
        }
        if (table === 'lignes_bancaires') {
          return Promise.resolve({ data: faux.lignes, error: null, count: faux.lignes.length }).then(suite)
        }
        if (table === 'regles_bancaires_ignorees' && operation === 'delete') {
          // Refusé, le retrait n'applique rien : la relecture rend la règle toujours là.
          if (faux.erreurRetraitRegleIgnoree) {
            return Promise.resolve({ data: null, error: { message: faux.erreurRetraitRegleIgnoree } }).then(suite)
          }
          // VERS-Q4 : la suppression lit la ligne retirée — et, comme la base, ne rend rien d'une ligne déjà partie.
          const presente = faux.reglesIgnorees.some((r) => r.id === idFiltre)
          faux.reglesIgnorees = faux.reglesIgnorees.filter((r) => r.id !== idFiltre)
          return Promise.resolve({ data: presente ? { id: idFiltre } : null, error: null }).then(suite)
        }
        if (table === 'regles_bancaires_ignorees' && operation === 'insert' && faux.coupureInsertionRegleIgnoree) {
          const valeur = faux.insertions[faux.insertions.length - 1].valeur
          faux.reglesIgnorees = [...faux.reglesIgnorees, { id: 'regle-coupee', created_at: '2025-06-30T00:00:00Z', ...valeur } as typeof faux.reglesIgnorees[number]]
          return Promise.resolve({ data: null, error: { message: 'TypeError: Load failed', details: '', hint: '', code: '' } }).then(suite)
        }
        if (table === 'regles_bancaires_ignorees') {
          return Promise.resolve({ data: faux.reglesIgnorees, error: null, count: faux.reglesIgnorees.length }).then(suite)
        }
        if (table === 'ecritures_brouillon' && operation === 'select' && filtres.includes('statut=validee')) {
          return Promise.resolve({ data: faux.ecrituresValidees, error: null, count: faux.ecrituresValidees.length }).then(suite)
        }
        if (table === 'immobilisations') {
          return Promise.resolve({ data: faux.immobilisations, error: null, count: faux.immobilisations.length }).then(suite)
        }
        if (table === 'declarations_tva') {
          const lues = filtrer(faux.declarations, predicats)
          return Promise.resolve({ data: lues, error: null, count: lues.length }).then(suite)
        }
        if (table === 'lettrages_manuels') {
          const lus = filtrer(faux.lettrages, predicats)
          return Promise.resolve({ data: lus, error: null, count: lus.length }).then(suite)
        }
        if (table === 'ecritures_brouillon' && operation === 'select' && surDesComptes) {
          const lues = filtrer(faux.brouillon, predicats)
          return Promise.resolve({ data: lues, error: null, count: lues.length }).then(suite)
        }
        // GEN-Q3 : le compte des lignes d'une pièce FACE À L'EXPLOITANT, que `rendreAuxDatesDeFacture` lit avant de redater ou de
        // retirer — `faux.faceALExploitant` (1 par défaut : la note de frais, qui garde son écriture, rendue à sa date).
        if (table === 'ecritures_brouillon' && operation === 'select' && filtres.includes(`compte=${compteDeLExploitant}`)) {
          return Promise.resolve({ data: null, error: null, count: faux.faceALExploitant }).then(suite)
        }
        if (table === 'ecritures_brouillon') {
          if (operation === 'delete') faux.suppressionsEcritures.push([...filtres])
          return Promise.resolve(operation === 'select'
            ? { data: faux.ecritures, error: null, count: faux.ecritures.length }
            : operation === 'insert' && faux.erreurInsertionEcritures
              ? { data: null, error: typeof faux.erreurInsertionEcritures === 'string' ? { message: faux.erreurInsertionEcritures } : faux.erreurInsertionEcritures }
              : { data: null, error: null }).then(suite)
        }
        if (table === 'regles_affectation_bancaire') {
          if (operation === 'upsert') {
            return Promise.resolve(faux.erreurUpsert ? { data: null, error: { message: faux.erreurUpsert } } : { data: null, error: null }).then(suite)
          }
          if (operation === 'delete') {
            faux.suppressionsRegles.push([...filtres])
            if (faux.erreurSuppressionRegle) return Promise.resolve({ data: null, error: { message: faux.erreurSuppressionRegle } }).then(suite)
            // Comme la base : une règle déjà partie, la suppression ne rend aucune ligne.
            const presente = faux.reglesAffectation.some((r) => r.id === idFiltre)
            faux.reglesAffectation = faux.reglesAffectation.filter((r) => r.id !== idFiltre)
            return Promise.resolve({ data: presente ? { id: idFiltre } : null, error: null }).then(suite)
          }
          const lues = filtrer(faux.reglesAffectation, predicats)
          return Promise.resolve({ data: lues, error: null, count: lues.length }).then(suite)
        }
        if (table === 'cotisations_declarees') {
          return Promise.resolve({ data: faux.cotisations, error: null, count: faux.cotisations.length }).then(suite)
        }
        if (table === 'emprunts') {
          return Promise.resolve({ data: faux.emprunts, error: null, count: faux.emprunts.length }).then(suite)
        }
        if (table === 'ventilations_bancaires') {
          return Promise.resolve({ data: faux.ventilations, error: null, count: faux.ventilations.length }).then(suite)
        }
        if (table === 'reglements_groupes') {
          return Promise.resolve({ data: faux.reglements, error: null, count: faux.reglements.length }).then(suite)
        }
        if (table === 'categories') {
          const lues = filtrer(faux.categories, predicats)
          return Promise.resolve({ data: lues, error: null, count: lues.length }).then(suite)
        }
        if (table === 'documents_divers' && faux.erreurReleves) {
          return Promise.resolve({ data: null, error: { message: faux.erreurReleves }, count: null }).then(suite)
        }
        if (table === 'comptes_bancaires' && operation === 'select') {
          if (faux.erreurComptes) return Promise.resolve({ data: null, error: { message: faux.erreurComptes }, count: null }).then(suite)
          const comptes = faux.comptesParLecture.length > 0 ? faux.comptesParLecture.shift()! : faux.comptesBancaires
          return Promise.resolve({ data: comptes, error: null, count: comptes.length }).then(suite)
        }
        if (table === 'controles_releves_bancaires') {
          if (faux.controlesReleves === null || (operation !== 'select' && faux.ecritureDesControlesRefusee)) {
            return Promise.resolve({ data: null, error: { message: 'permission denied' }, count: null }).then(suite)
          }
          return Promise.resolve({ data: faux.controlesReleves, error: null, count: faux.controlesReleves.length }).then(suite)
        }
        if (table === 'operations_caisse') {
          return Promise.resolve({ data: faux.operationsCaisse, error: null, count: faux.operationsCaisse.length }).then(suite)
        }
        if (table === 'pieces') {
          // Le `count` est OBLIGATOIRE ici : sans total annoncé, `lireTout` déclare la lecture
          // INCOMPLÈTE (voir lib/lectureComplete.ts) et l'écran bascule sur son bandeau de lecture
          // partielle. Les tests d'avant passaient dans cet état dégradé — donc pour une raison qui
          // n'était pas celle qu'ils annonçaient. C'est le coût récurrent de `lireTout`, et il se
          // paie une fois par faux client.
          // La relecture d'« Associer » (VERROU57-Q2) : la pièce sous sa version lue, filtres appliqués, une ligne au plus.
          if (operation === 'update' && faux.erreurMajPiece) return Promise.resolve({ data: null, error: faux.erreurMajPiece }).then(suite)
          if (unique && operation === 'select' && faux.erreurRelecturePiece) return Promise.resolve({ data: null, error: faux.erreurRelecturePiece }).then(suite)
          if (unique && operation === 'select') return Promise.resolve({ data: filtrer(faux.pieces, predicats)[0] ?? null, error: null }).then(suite)
          return Promise.resolve({ data: faux.pieces, error: null, count: faux.pieces.length }).then(suite)
        }
        // regles_bancaires_ignorees, controles_releves_bancaires,
        // ecritures_brouillon (lu avant contrepartie — vide fait renoncer à l'insertion, ce qui
        // évite d'avoir à modéliser aussi cette écriture ici) : rien de tout ça n'intervient dans
        // ce que ce test vérifie.
        return Promise.resolve({ data: [], error: null, count: 0 }).then(suite)
      },
    })
    return c
  }
  // Les deux fonctions SQL de l'affectation : le faux serveur refuse à la demande, sinon il applique au
  // relevé ce que la vraie fonction écrit — la catégorie et le statut, l'écriture n'étant pas relue ici.
  function rpc(nom: string, args: Record<string, unknown>) {
    faux.rpcs.push({ nom, args })
    // IMPORT-COMPTE-Q1 et Q2 (A), la préparée n° 128 : les mouvements du compte qui portent le nom, et le contrôle s'il y en a un,
    // retirés, la trace rendue ; sans contrôle, ceux du seul lot désigné (l'instant de leur insertion, RETRAITIMPORT-Q6 (A)).
    if (nom === 'retirer_import_de_releve') {
      const k = args.p_controle_id === null ? null : (faux.controlesReleves ?? []).find((c) => c.id === args.p_controle_id)
      if (k === undefined || (k !== null && (k.compte_bancaire_id !== args.p_compte_bancaire_id || k.source_fichier !== args.p_source_fichier))) {
        return Promise.resolve({ data: null, error: { code: '23514', message: 'Ce relevé n\'est plus celui que vous avez lu.' } })
      }
      const retires = faux.lignes.filter((l) => l.compte_bancaire_id === args.p_compte_bancaire_id && l.source_fichier === args.p_source_fichier
        && (k !== null || l.created_at === args.p_lot))
      faux.lignes = faux.lignes.filter((l) => !retires.includes(l))
      if (k !== null) faux.controlesReleves = (faux.controlesReleves ?? []).filter((c) => c.id !== k.id)
      return Promise.resolve({ data: { retrait: 'trace-1', mouvements: retires.length }, error: null })
    }
    if (faux.erreurRpc) return Promise.resolve({ data: null, error: { message: faux.erreurRpc } })
    if (faux.erreurRpcAuRang === faux.rpcs.length) return Promise.resolve({ data: null, error: { message: 'refus simulé au rang' } })
    if (nom === 'affecter_mouvements_bancaires') {
      const envoi = args.p_affectations as { ligne_bancaire_id: string; categorie_id: string; taux_tva: number | null }[]
      const rang = faux.rpcs.filter((r) => r.nom === nom).length
      if (faux.refusAuEnvoi === rang) {
        return Promise.resolve({ data: null, error: { message: 'Le mouvement du 02/06/2025 (-100,00 €) n\'est plus à traiter : il a changé depuis l\'affichage.' } })
      }
      faux.lignes = faux.lignes.map((l): LigneBancaire => {
        const a = envoi.find((x) => x.ligne_bancaire_id === l.id)
        return a ? { ...l, categorie_id: a.categorie_id, taux_tva: a.taux_tva, statut: 'rapprochee' } : l
      })
      if (faux.coupureAuEnvoi === rang) return Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' } })
      return Promise.resolve({ data: envoi.length, error: null })
    }
    const id = args.p_ligne_bancaire_id
    // La ventilation (lib/ventilationBanque.ts) : les parts remplacent celles du mouvement, ou partent avec
    // la ventilation — l'écriture n'étant pas relue ici.
    if (nom === 'ventiler_mouvement_bancaire') {
      const parts = args.p_parts as { categorie_id: string | null; part_personnelle: boolean; montant: number; taux_tva: number | null }[]
      faux.ventilations = [
        ...faux.ventilations.filter((v) => v.ligne_bancaire_id !== id),
        ...parts.map((part, i): VentilationBancaire => ({
          id: `part-${String(id)}-${i}`, dossier_id: 'dossier-de-test', ligne_bancaire_id: String(id),
          categorie_id: part.categorie_id, part_personnelle: part.part_personnelle, montant: part.montant, taux_tva: part.taux_tva,
          created_at: '2025-06-02T10:00:00Z',
        })),
      ]
    }
    if (nom === 'retirer_ventilation_mouvement_bancaire') faux.ventilations = faux.ventilations.filter((v) => v.ligne_bancaire_id !== id)
    // Le règlement de plusieurs pièces (lib/reglementGroupe.ts) : les parts remplacent celles du mouvement, ou
    // partent avec le règlement — les écritures n'étant pas relues ici.
    if (nom === 'regler_pieces_par_mouvement') {
      const parts = args.p_parts as { piece_id: string; montant: number }[]
      faux.reglements = [
        ...faux.reglements.filter((r) => r.ligne_bancaire_id !== id),
        ...parts.map((part, i): ReglementGroupe => ({
          id: `groupe-${String(id)}-${i}`, dossier_id: 'dossier-de-test', ligne_bancaire_id: String(id),
          piece_id: part.piece_id, montant: part.montant, created_at: '2025-06-02T10:00:00Z',
        })),
      ]
    }
    if (nom === 'retirer_reglement_groupe') faux.reglements = faux.reglements.filter((r) => r.ligne_bancaire_id !== id)
    faux.lignes = faux.lignes.map((l): LigneBancaire => {
      if (l.id !== id) return l
      // Le mouvement personnel (lib/virementPersonnel.ts) : classé et écrit, ou remis à traiter et
      // retiré — l'écriture n'étant pas relue ici non plus.
      if (nom === 'classer_virement_personnel') return { ...l, statut: 'ignoree', prelevement_personnel: true }
      if (nom === 'retirer_virement_personnel') return { ...l, statut: 'non_rapprochee', prelevement_personnel: false }
      // L'échéance d'emprunt (lib/echeanceEmprunt.ts) : rapprochée avec son découpage, ou retirée.
      if (nom === 'rapprocher_echeance_emprunt') {
        return {
          ...l, statut: 'rapprochee', emprunt_id: String(args.p_emprunt_id), emprunt_echeance: args.p_echeance as number | null,
          emprunt_interets: Number(args.p_interets), emprunt_assurance: Number(args.p_assurance),
        }
      }
      if (nom === 'retirer_echeance_emprunt') {
        return { ...l, statut: 'non_rapprochee', emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null }
      }
      if (nom === 'ventiler_mouvement_bancaire') return { ...l, statut: 'rapprochee', ventilee: true, id_externe: null }
      if (nom === 'retirer_ventilation_mouvement_bancaire') return { ...l, statut: 'non_rapprochee', ventilee: false, id_externe: null }
      if (nom === 'regler_pieces_par_mouvement') return { ...l, statut: 'rapprochee', reglement_groupe: true }
      if (nom === 'retirer_reglement_groupe') return { ...l, statut: 'non_rapprochee', reglement_groupe: false, compte_bilan: null, declaration_tva_id: null }
      // L'échéance de cotisation (lib/cotisationRapprochee.ts) : rapprochée avec son écriture, ou retirée.
      if (nom === 'rapprocher_cotisation') return { ...l, statut: 'rapprochee', cotisation_id: String(args.p_cotisation_id) }
      if (nom === 'retirer_rapprochement_cotisation') return { ...l, statut: 'non_rapprochee', cotisation_id: null }
      // Le compte de bilan (lib/compteDeBilan.ts) : écrit avec son écriture, ou remis à traiter et retiré.
      if (nom === 'ecrire_mouvement_compte_bilan') return { ...l, statut: 'rapprochee', compte_bilan: String(args.p_compte) }
      if (nom === 'retirer_mouvement_compte_bilan') return { ...l, statut: 'non_rapprochee', compte_bilan: null, declaration_tva_id: null }
      // Le paiement d'une déclaration de TVA (lib/liquidationTva.ts) : rapproché avec son écriture, ou retiré.
      if (nom === 'rapprocher_declaration_tva') return { ...l, statut: 'rapprochee', declaration_tva_id: String(args.p_declaration_id) }
      if (nom === 'retirer_rapprochement_declaration_tva') return { ...l, statut: 'non_rapprochee', declaration_tva_id: null }
      return nom === 'affecter_mouvement_bancaire'
        ? { ...l, categorie_id: String(args.p_categorie_id), taux_tva: (args.p_taux_tva as number | null | undefined) ?? null, statut: 'rapprochee' }
        : { ...l, categorie_id: null, taux_tva: null, statut: 'non_rapprochee' }
    })
    return Promise.resolve({ data: 2, error: null })
  }
  // La carte de connexion bancaire (ConnexionBancaireCard) lit l'état de la connexion à l'ouverture :
  // aucune par défaut, et rien de configuré — la carte a ses propres tests. Les tests de CÂBLAGE programment
  // une connexion et sa récupération. Toute autre action serait un appel au prestataire que ces tests n'ont
  // pas prévu, et se nomme.
  const functions = {
    invoke: (nom: string, options: { body: { action?: unknown } }) => {
      const action = options.body.action
      if (nom === 'banque-connexion' && action === 'statut') {
        return Promise.resolve({
          data: { configuree: faux.connexionBancaire !== null, connexion: faux.connexionBancaire?.connexion ?? null }, error: null,
        })
      }
      if (nom === 'banque-connexion' && action === 'mouvements' && faux.connexionBancaire) {
        return Promise.resolve({ data: faux.connexionBancaire.recuperation, error: null })
      }
      throw new Error(`Appel de fonction non attendu dans ce test : ${nom} ${String(action)}`)
    },
  }
  return { supabase: { from: (table: string) => chaine(table), rpc, functions } }
})

// TYPÉ, et sans `as`, comme `pieceDeTest` juste en dessous : le compilateur confronte alors chaque
// champ à `LigneBancaire`, donc à la table. Il a sorti `created_at`, absent depuis toujours de ce
// jeu d'essai — même remède que les cinq colonnes manquantes du `piece()` de PiecesTab.
function ligneDeTest(o: Partial<LigneBancaire> = {}): LigneBancaire {
  return {
    id: 'ligne-1', dossier_id: 'dossier-de-test', compte_bancaire_id: 'cb-essai', date: '2025-06-02', montant: -100,
    libelle: 'PRLV SEPA FOURNISSEUR', libelle_brut: null, statut: 'non_rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
    created_at: '2025-06-02T09:00:00Z', encaissements_de_factures: false, ...o,
  }
}

// TYPÉ, et sans `as` : le compilateur vérifie alors chaque champ contre `Piece`, donc contre la
// table. Le jeu d'essai portait `devise: null`, impossible en base (NOT NULL DEFAULT 'EUR') — et ce
// n'était pas inerte ici : `reglerPieceSurBanque` sort sur `!piece.devise` AVANT son test
// `=== 'EUR'`, donc le test exerçait la branche du champ absent au lieu de celle d'une pièce en
// euros. Un jeu d'essai infidèle ne fait pas qu'affaiblir un test : il lui fait prouver autre chose.
function pieceDeTest(o: Partial<Piece> = {}): Piece {
  return {
    id: 'piece-1', dossier_id: 'dossier-de-test', uploaded_by: null, source: 'upload',
    storage_path: 'dossier/facture.pdf', nom_fichier: 'facture.pdf', storage_hash: null,
    date_piece: '2025-06-01', tiers: 'Fournisseur', montant_ht: null, montant_tva: null,
    montant_ttc: 100, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2025-06-01T09:00:00Z', updated_at: '2025-06-01T09:00:00Z', ...o,
  }
}

function reinitialiser() {
  drapeauDuPaiement.leve = false
  drapeauDuSens.leve = false
  faux.idsMisAJour = []
  faux.lignes = [ligneDeTest()]
  faux.pieces = [pieceDeTest()]
  faux.updatesLignes = []
  faux.resoudreUpdateLigne = null
  faux.erreurReleves = null
  faux.erreurRelecturePiece = null
  faux.erreurRelectureMouvement = null
  faux.erreurMajPiece = null
  faux.majImmediate = false
  faux.compteMuet = false
  faux.erreurMajLigne = null
  faux.retenirLectureLignes = false
  faux.resoudreLectureLignes = null
  faux.aLInsertionDesLignes = null
  faux.updatesPieces = []
  faux.insertions = []
  faux.comptesBancaires = []
  faux.comptesParLecture = []
  faux.erreurComptes = null
  faux.updatesComptes = []
  drapeauDesComptes.leve = false
  drapeauDateDeValeur.leve = false
  faux.muet = {}
  faux.lignesPdf = []
  faux.ecritures = []
  faux.updatesEcritures = []
  faux.suppressionsEcritures = []
  faux.faceALExploitant = 1
  faux.erreurInsertionEcritures = null
  faux.categories = []
  faux.rpcs = []
  faux.erreurRpc = null
  faux.erreurRpcAuRang = null
  faux.reglesAffectation = []
  faux.upserts = []
  faux.suppressionsRegles = []
  faux.erreurUpsert = null
  faux.erreurSuppressionRegle = null
  faux.refusAuEnvoi = null
  faux.coupureAuEnvoi = null
  faux.coupureALImport = false
  faux.retraitsDeLignes = []
  faux.retraitDeLigneRefuse = false
  faux.cotisations = []
  faux.emprunts = []
  faux.ventilations = []
  faux.reglements = []
  faux.connexionBancaire = null
  faux.reglesIgnorees = []
  faux.erreurRetraitRegleIgnoree = null
  faux.coupureInsertionRegleIgnoree = false
  faux.ecrituresValidees = []
  faux.immobilisations = []
  faux.lettrages = []
  faux.brouillon = []
  faux.declarations = []
  faux.operationsCaisse = []
  faux.controlesReleves = []
  faux.ecritureDesControlesRefusee = false
  faux.comptesEnTete = []
  faux.comptesEnAttente = false
  drapeauTiers.leve = false
}

// L'onglet dans la coque du panneau de droite, comme dans l'application : sans elle,
// `usePanneauDroit` lève (voir lib/panneauDroit.ts) — un bouton qui n'ouvrirait rien ne doit pas
// passer pour un bouton qui marche.
const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
const ENGAGEMENT: ModeleComptable = { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }

// `valides` : les exercices validés que la page du dossier fournit à ses onglets (DossierDetail).
function rendre(modele: ModeleComptable = TRESORERIE, assujettiTva = false, valides: readonly number[] = []) {
  return render(
    <FournisseurPanneauDroit>
      <ContexteDossier annee="toutes" valides={valides}>
        <BanqueTab dossierId="dossier-de-test" modele={modele} assujettiTva={assujettiTva} ventesParLesFactures={false} statutTva="redevable" codeNaf="86.90D" />
      </ContexteDossier>
      <EmplacementPanneauDroit />
    </FournisseurPanneauDroit>,
  )
}

const volet = () => screen.getByRole('complementary', { name: 'Panneau contextuel' })

afterEach(() => { vi.restoreAllMocks() })

describe('BanqueTab — Tout rapprocher automatiquement', () => {
  it('ne rapproche le lot qu\'une fois quand le bouton est cliqué deux fois de suite', async () => {
    reinitialiser()
    rendre()
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })

    // Les deux clics partent dans le MÊME `act` : deux `fireEvent.click` de suite ne reproduisent
    // PAS un double clic, chacun ouvre son propre `act` qui re-rend le composant avant le suivant.
    await act(async () => {
      bouton.click()
      bouton.click()
    })

    expect(faux.updatesLignes).toHaveLength(1)
    expect(faux.updatesLignes[0]).toMatchObject({ statut: 'rapprochee', piece_id: 'piece-1' })

    await act(async () => { faux.resoudreUpdateLigne?.() })
    await waitFor(() => expect(screen.queryByRole('button', { name: /Tout rapprocher automatiquement/ })).toBeNull())
  })

  // DEUX PIÈCES QUI CONVIENNENT AUSSI BIEN L'UNE QUE L'AUTRE — le cas réel de ce dossier, deux
  // dépôts du même document au même montant et à la même date. L'écran faisait
  // `piecesValidees.find(...)` : la PREMIÈRE DE LA LISTE gagnait, en masse et sur un seul clic, sans
  // que rien ne le dise. `planRapprochementAutomatique` refuse désormais, et l'écran DIT ce qu'il
  // laisse — un bouton qui annonce N en en traitant moins ne dit pas où sont passées les autres.
  //
  // Aucun test de `src/lib` ne peut voir ceci : le plan est juste, c'est son CÂBLAGE à l'écran qui
  // décide de ce qui s'écrit en base et de ce que l'opérateur lit.
  it('ne rapproche rien et le dit quand deux pièces se disputent le mouvement', async () => {
    reinitialiser()
    faux.pieces = [
      pieceDeTest({ id: 'piece-1', nom_fichier: 'mai.pdf' }),
      pieceDeTest({ id: 'piece-2', nom_fichier: 'juin.pdf' }),
    ]
    rendre()

    await screen.findByText(/plusieurs pièces ou échéances possibles/)
    expect(screen.queryByRole('button', { name: /Tout rapprocher automatiquement/ })).toBeNull()
    expect(faux.updatesLignes).toHaveLength(0)
  })

  // RAPP2-Q2 (A) : un second dépôt du même document resté « à valider » rend le mouvement ambigu — il sort du lot, et rien
  // ne s'écrit sur l'une ni sur l'autre.
  it('un second dépôt resté à valider du même montant fait sortir le mouvement du lot (RAPP2-Q2)', async () => {
    reinitialiser()
    faux.pieces = [
      pieceDeTest({ id: 'piece-1', nom_fichier: 'mai.pdf' }),
      pieceDeTest({ id: 'piece-2', nom_fichier: 'mai-bis.pdf', statut: 'a_valider' }),
    ]
    rendre()

    await screen.findByText(/plusieurs pièces ou échéances possibles/)
    expect(screen.queryByRole('button', { name: /Tout rapprocher automatiquement/ })).toBeNull()
    expect(faux.updatesLignes).toHaveLength(0)
  })

  // VERROU57-Q4 (A) : chaque pièce du lot est relue sous la version lue ; changée depuis (un autre onglet, une autre session),
  // elle s'écarte, comptée « N sur M », rien ne s'y écrit, et l'écran se relit — puis la pièce relue se rapproche.
  it('écarte la pièce changée depuis sa lecture, le dit « N sur M », relit, puis rapproche la pièce relue (VERROU57-Q4)', async () => {
    reinitialiser()
    faux.majImmediate = true
    rendre()
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    faux.pieces = [pieceDeTest({ updated_at: '2025-06-02T08:00:00Z' })]
    await act(async () => { bouton.click(); bouton.click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/^1 rapprochement sur 1 a été écarté : 1 pièce a changé depuis que l’écran l’a lue/)))
    expect(alerte).toHaveBeenCalledTimes(1)
    expect(faux.updatesLignes).toEqual([])
    // La relecture de l'écran a repris la version d'aujourd'hui : le lot relu rapproche la pièce.
    await waitFor(() => expect(screen.getByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ }).hasAttribute('disabled')).toBe(false))
    await act(async () => { screen.getByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ }).click() })
    await waitFor(() => expect(faux.updatesLignes).toEqual([expect.objectContaining({ statut: 'rapprochee', piece_id: 'piece-1' })]))
    expect(alerte).toHaveBeenCalledTimes(1)
  })

  it('une relecture coupée arrête le lot avant toute écriture et le dit « 0 sur M » ; refusée, la pièce s’écarte', async () => {
    reinitialiser()
    faux.majImmediate = true
    rendre()
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    faux.erreurRelecturePiece = { message: 'TypeError: Failed to fetch' }
    await act(async () => { bouton.click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(phraseDeLaCoupureDuLot(1)))
    expect(faux.updatesLignes).toEqual([])
    faux.erreurRelecturePiece = { message: 'permission denied' }
    await waitFor(() => expect(screen.getByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ }).hasAttribute('disabled')).toBe(false))
    await act(async () => { screen.getByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/^1 rapprochement sur 1 a été écarté : 1 pièce n’a pas pu être relue/)))
    expect(faux.updatesLignes).toEqual([])
    expect(alerte).toHaveBeenCalledTimes(2)
  })

  // RELECTURE ADVERSE DU 24/12/2026 : une pièce écartée et un rapprochement refusé — « les autres ont bien été appliqués » était faux,
  // aucun ne l'ayant été ; l'écran dit combien sont confirmés.
  it('un écart et un refus dans le même lot : l’écran dit les rapprochements confirmés, jamais « les autres appliqués »', async () => {
    reinitialiser()
    faux.majImmediate = true
    const papeterie = { id: 'piece-2', tiers: 'Papeterie', nom_fichier: 'papeterie.pdf', montant_ttc: 42, date_piece: '2025-06-20' }
    faux.pieces = [pieceDeTest(), pieceDeTest(papeterie)]
    faux.lignes = [ligneDeTest(), ligneDeTest({ id: 'ligne-2', libelle: 'CB PAPETERIE', montant: -42, date: '2025-06-21' })]
    rendre()
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(2\)/ })
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    faux.pieces = [pieceDeTest(), pieceDeTest({ ...papeterie, updated_at: '2025-06-22T08:00:00Z' })]
    faux.erreurMajLigne = 'refus simulé'
    await act(async () => { bouton.click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledTimes(2))
    expect(alerte.mock.calls[0][0]).toMatch(/^1 rapprochement sur 2 a été écarté : 1 pièce a changé/)
    expect(alerte.mock.calls[1][0]).toBe('1 rapprochement sur 2 n\'a pas pu être enregistré (refus simulé) — 0 rapprochement confirmé sur 2.')
  })

  // GARDE SYMÉTRIQUE, et elle porte tout : sans elle, « l'écran refuse l'ambiguïté » serait satisfait
  // par un écran qui n'affiche JAMAIS le bouton et crie à l'ambiguïté sur un relevé ordinaire.
  it('ne crie pas à l’ambiguïté quand une seule pièce convient', async () => {
    reinitialiser()
    rendre()

    await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    expect(screen.queryByText(/plusieurs pièces ou échéances possibles/)).toBeNull()
  })
})

// UNE PASTILLE VERTE QUI SURVIT À CE QU'ELLE AFFIRMAIT. Les deux clés du côté banque
// (`piece_id`, `cotisation_id`) sont en `ON DELETE SET NULL` : supprimer la pièce ou l'échéance ne
// bloque pas, elle défait le lien en silence et `statut` reste `'rapprochee'`. L'écran affichait
// alors « Rapproché » en vert, indiscernable d'un vrai rapprochement — une pièce sans tiers rend
// exactement le même libellé nu — pendant que la Checklist, qui ne compte que les
// `non_rapprochee`, se taisait.
//
// Aucun test de `src/lib` ne peut le voir : `mouvementRapprocheSansObjet` est juste, c'est son
// CÂBLAGE à la pastille qui décide de ce que l'opérateur lit.
describe('BanqueTab — un mouvement rapproché qui ne désigne plus rien', () => {
  it("le dit au lieu d'afficher la pastille verte", async () => {
    reinitialiser()
    faux.lignes = [ligneDeTest({ statut: 'rapprochee', piece_id: null, cotisation_id: null })]
    rendre()

    // L'écran s'ouvre sur « Non rapprochés » : c'est justement ce filtre qui fait disparaître le
    // mouvement orphelin de la vue par défaut, une raison de plus pour que sa pastille dise vrai.
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })

    await screen.findByText('Rapproché sans justificatif')
    expect(screen.queryAllByText(/^Rapproché$/)).toHaveLength(0)

    // LE PANNEAU EST UNE SECONDE COPIE DE LA MÊME PASTILLE, et il faut l'OUVRIR pour la voir : une
    // assertion qui reste sur la liste laisserait le panneau mentir tout seul, et la mutation qui
    // ne corrige qu'un des deux sites passerait au vert.
    await act(async () => { screen.getByText('PRLV SEPA FOURNISSEUR').click() })
    expect(screen.queryAllByText('Rapproché sans justificatif')).toHaveLength(2)
    expect(screen.queryAllByText(/^Rapproché$/)).toHaveLength(0)
  })

  // GARDE SYMÉTRIQUE : sans elle, « la pastille ne ment plus » serait satisfait par un écran qui
  // crierait au justificatif manquant sur TOUS les rapprochements, y compris les vrais.
  it('laisse la pastille verte à un rapprochement qui désigne bien une pièce', async () => {
    reinitialiser()
    faux.lignes = [ligneDeTest({ statut: 'rapprochee', piece_id: 'piece-1' })]
    rendre()

    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })

    await screen.findByText(/Rapproché — Fournisseur/)
    expect(screen.queryAllByText('Rapproché sans justificatif')).toHaveLength(0)

    // Le panneau dit le rapprochement par sa pastille ET par la pièce qu'il désigne.
    await act(async () => { screen.getByText('PRLV SEPA FOURNISSEUR').click() })
    expect(within(volet()).getByText('Rapproché')).toBeTruthy()
    expect(within(volet()).getByText('Rapproché avec')).toBeTruthy()
    expect(within(volet()).getByText('Fournisseur')).toBeTruthy()
    expect(screen.queryAllByText('Rapproché sans justificatif')).toHaveLength(0)
  })
})

// LA BANQUE FAIT FOI, MAIS SOUS UN SEUIL (décision du cabinet, 23/09/2026). Sous le seuil la pièce
// est ALIGNÉE au rapprochement, donc il ne reste aucun écart à montrer ; au-dessus on ne touche à
// rien — un écart large est presque toujours un paiement partiel — et c'est cette pastille qui le dit.
//
// JUGÉ SUR LE TOTAL PAYÉ DE LA PIÈCE, jamais mouvement par mouvement : la pastille d'avant comparait chaque
// mouvement à sa pièce, et criait deux fois sur une facture réglée en deux fois.
//
// Aucun test de `src/lib` ne peut voir son CÂBLAGE, qui décide de ce que l'opérateur lit. Et rien d'autre ne
// le dirait tant que les écritures ne sont pas générées : le déséquilibre n'existe qu'une fois la charge écrite.
describe('BanqueTab — une pièce payée en partie, ou de trop', () => {
  const RESTE = /Reste .*500,00.*à payer sur la pièce/

  it("affiche le reste à payer, dans la liste ET dans le panneau", async () => {
    reinitialiser()
    faux.pieces = [pieceDeTest({ montant_ttc: 1000 })]
    faux.lignes = [ligneDeTest({ statut: 'rapprochee', piece_id: 'piece-1', montant: -500 })]
    rendre()

    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await screen.findByText(RESTE)

    // LE PANNEAU EST UNE SECONDE COPIE, et il faut l'OUVRIR : une assertion restée sur la liste
    // laisserait le panneau mentir tout seul, et la mutation qui ne corrige qu'un des deux sites
    // passerait au vert.
    await act(async () => { screen.getByText('PRLV SEPA FOURNISSEUR').click() })
    expect(screen.queryAllByText(RESTE)).toHaveLength(2)
  })

  // LE CAS QUI A FAIT RÉÉCRIRE CETTE PASTILLE : un acompte rapproché de la pièce, puis le solde réglé par la part
  // d'un virement groupé. Chacun des deux paiements s'écarte de 500 € de la pièce ; leur total la règle.
  it('se tait sur une pièce réglée en deux fois', async () => {
    reinitialiser()
    faux.pieces = [pieceDeTest({ montant_ttc: 1000 })]
    faux.lignes = [
      ligneDeTest({ id: 'ligne-1', statut: 'rapprochee', piece_id: 'piece-1', montant: -500, libelle: 'ACOMPTE' }),
      ligneDeTest({ id: 'ligne-2', statut: 'rapprochee', montant: -500, reglement_groupe: true, libelle: 'SOLDE GROUPE' }),
    ]
    faux.reglements = [{ id: 'g1', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'ligne-2', piece_id: 'piece-1', montant: -500, created_at: '2025-06-02T10:00:00Z' }]
    rendre()

    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await screen.findByText('SOLDE GROUPE')
    expect(screen.queryAllByText(/à payer sur|de trop/)).toHaveLength(0)

    await act(async () => { screen.getByText('ACOMPTE').click() })
    expect(within(volet()).queryAllByText(/à payer sur|de trop/)).toHaveLength(0)
  })

  // GARDE SYMÉTRIQUE — sans elle, « l'écran signale le reste » serait satisfait par un écran qui crie sur TOUS
  // les rapprochements, y compris les exacts et ceux que le seuil absorbe.
  it('se tait sur un paiement exact et sur un écart sous le seuil', async () => {
    reinitialiser()
    faux.pieces = [pieceDeTest({ montant_ttc: 100 }), pieceDeTest({ id: 'piece-2', montant_ttc: 100 })]
    faux.lignes = [
      ligneDeTest({ id: 'ligne-1', statut: 'rapprochee', piece_id: 'piece-1', montant: -100 }),
      ligneDeTest({ id: 'ligne-2', statut: 'rapprochee', piece_id: 'piece-2', montant: -99.97, libelle: 'PRLV AVEC ESCOMPTE' }),
    ]
    rendre()

    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await screen.findByText('PRLV AVEC ESCOMPTE')
    expect(screen.queryAllByText(/à payer sur|de trop/)).toHaveLength(0)
  })

  // Le trop-payé a son point dans la Checklist (`piecesPayeesEnTrop`) : il a donc sa pastille, dans les deux modèles.
  it('dit une pièce payée de trop, dans la liste ET dans le panneau, en engagement aussi', async () => {
    for (const modele of [TRESORERIE, ENGAGEMENT]) {
      reinitialiser()
      faux.pieces = [pieceDeTest({ montant_ttc: 100 })]
      faux.lignes = [ligneDeTest({ statut: 'rapprochee', piece_id: 'piece-1', montant: -150 })]
      const { unmount } = rendre(modele)

      await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
      await screen.findByText(/Pièce payée .*50,00.*de trop/)
      await act(async () => { screen.getByText('PRLV SEPA FOURNISSEUR').click() })
      expect(screen.queryAllByText(/Pièce payée .*50,00.*de trop/)).toHaveLength(2)
      expect(screen.queryAllByText(/à payer sur/)).toHaveLength(0)
      unmount()
    }
  })

  // En engagement, une facture payée en partie est une dette qui court encore, au 401 : rien à signaler.
  it('se tait en engagement sur une pièce payée en partie', async () => {
    reinitialiser()
    faux.pieces = [pieceDeTest({ montant_ttc: 1000 })]
    faux.lignes = [ligneDeTest({ statut: 'rapprochee', piece_id: 'piece-1', montant: -500 })]
    rendre(ENGAGEMENT)

    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await screen.findByText('PRLV SEPA FOURNISSEUR')
    expect(screen.queryAllByText(/à payer sur/)).toHaveLength(0)
  })

  // Sur un virement qui règle plusieurs pièces, la liste dit combien restent payées en partie ou l'ont été de
  // trop ; la fiche, lesquelles. Ici trois pièces : l'une payée en partie, l'autre exactement, la dernière de trop.
  it('dit, sur un virement groupé, les pièces payées en partie ou de trop', async () => {
    reinitialiser()
    faux.pieces = [
      pieceDeTest({ montant_ttc: 1000, tiers: 'Grossiste' }),
      pieceDeTest({ id: 'piece-2', montant_ttc: 100, tiers: 'Papeterie' }),
      pieceDeTest({ id: 'piece-3', montant_ttc: 50, tiers: 'Imprimeur' }),
    ]
    faux.lignes = [ligneDeTest({ statut: 'rapprochee', montant: -680, reglement_groupe: true, libelle: 'VIREMENT GROUPE' })]
    faux.reglements = [
      { id: 'g1', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'ligne-1', piece_id: 'piece-1', montant: -500, created_at: '2025-06-02T10:00:00Z' },
      { id: 'g2', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'ligne-1', piece_id: 'piece-2', montant: -100, created_at: '2025-06-02T10:00:00Z' },
      { id: 'g3', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'ligne-1', piece_id: 'piece-3', montant: -80, created_at: '2025-06-02T10:00:00Z' },
    ]
    rendre()

    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await screen.findByText(/Reste .*500,00.*à payer sur une pièce/)
    expect(screen.getByText(/Une pièce payée .*30,00.*de trop/)).toBeTruthy()

    await act(async () => { screen.getByText('VIREMENT GROUPE').click() })
    expect(within(volet()).getByText(/Reste .*500,00.*à payer sur une pièce/)).toBeTruthy()
    const restes = within(volet()).getAllByText(/: reste .*à payer — rapprochez le paiement qui manque/)
    expect(restes).toHaveLength(1)
    expect(restes[0].textContent).toMatch(/Grossiste/)
    const trops = within(volet()).getAllByText(/: payée .*30,00.*de trop — un paiement en double \?/)
    expect(trops).toHaveLength(1)
    expect(trops[0].textContent).toMatch(/Imprimeur/)
  })

  // Un paiement non lu ferait paraître une pièce réglée payée en partie : le reste se tait sur le relevé ou les
  // parts lus en partie — et le bandeau de lecture partielle dit pourquoi.
  it('se tait sur un relevé ou des parts lus en partie', async () => {
    for (const table of ['lignes_bancaires', 'reglements_groupes']) {
      reinitialiser()
      faux.pieces = [pieceDeTest({ montant_ttc: 1000 })]
      faux.lignes = [
        ligneDeTest({ id: 'ligne-1', statut: 'rapprochee', piece_id: 'piece-1', montant: -500, libelle: 'ACOMPTE' }),
        ligneDeTest({ id: 'ligne-2', statut: 'rapprochee', montant: -500, reglement_groupe: true, libelle: 'SOLDE GROUPE' }),
      ]
      faux.reglements = [{ id: 'g1', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'ligne-2', piece_id: 'piece-1', montant: -500, created_at: '2025-06-02T10:00:00Z' }]
      faux.muet = { [table]: table === 'lignes_bancaires' ? 1 : 0 }
      const { unmount } = rendre()

      await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
      await screen.findAllByText(/n.ont pas pu être lu/)
      expect(screen.queryAllByText(/à payer sur/)).toHaveLength(0)
      unmount()
    }
  })
})

// LE SECOND PAIEMENT D'UNE PIÈCE PAYÉE EN PARTIE (ligne 26) : un acompte de 300 € rapproché de la facture de 1 000 €,
// puis le solde par un autre virement qui ne paie qu'elle. Tenue pour rapprochée dès son acompte, la pièce ne s'offrait
// plus au solde — et le règlement groupé exige deux pièces — : elle restait « payée en partie », ce que la validation de
// son exercice refuse, sans geste pour la régler.
describe('BanqueTab — le second paiement d’une pièce payée en partie', () => {
  function poserAcompte(montantSolde = -700) {
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = [pieceDeTest({ montant_ttc: 1000 })]
    faux.lignes = [
      ligneDeTest({ id: 'acompte', libelle: 'ACOMPTE FOURNISSEUR', montant: -300, statut: 'rapprochee', piece_id: 'piece-1' }),
      ligneDeTest({ id: 'solde', libelle: 'SOLDE FOURNISSEUR', montant: montantSolde }),
    ]
  }
  const optionsDePiece = () => [...(within(volet()).getByLabelText('Pièce') as HTMLSelectElement).options].map((o) => o.textContent ?? '')
  const choisir = async (id: string) => {
    await act(async () => { fireEvent.change(within(volet()).getByLabelText('Pièce'), { target: { value: id } }) })
  }

  it('la fiche du solde offre la pièce pour son reste, et l’associe au clic — en trésorerie comme en engagement', async () => {
    for (const modele of [TRESORERIE, ENGAGEMENT]) {
      poserAcompte()
      const { unmount } = rendre(modele)
      await ouvrir('SOLDE FOURNISSEUR')
      expect(optionsDePiece().filter((t) => /reste 700,00\s€ sur 1\s000,00\s€/.test(t))).toHaveLength(1)
      // Et l'affectation à une catégorie, plus bas, le dit avant le clic : ce solde compterait la dépense deux fois.
      within(volet()).getByText(/Une pièce payée en partie attend son solde : ce mouvement le règle peut-être\. Avant d’affecter/)
      await choisir('piece-1')
      within(volet()).getByText('Cette pièce est déjà payée en partie : ce mouvement en règle le reste.')
      await act(async () => { within(volet()).getByRole('button', { name: 'Associer' }).click() })
      await waitFor(() => expect(faux.updatesLignes).toEqual([expect.objectContaining({ statut: 'rapprochee', piece_id: 'piece-1' })]))
      unmount()
    }
  })

  it('refuse avant le clic un mouvement qui dépasse le reste, ou qui va dans le mauvais sens', async () => {
    for (const [montant, refus] of [[-900, /dépasse ce qu’il reste à régler de la pièce « Fournisseur »/], [700, /mauvais sens pour la pièce « Fournisseur »/]] as const) {
      poserAcompte(montant)
      const { unmount } = rendre()
      await ouvrir('SOLDE FOURNISSEUR')
      await choisir('piece-1')
      within(volet()).getByText(refus)
      expect((within(volet()).getByRole('button', { name: 'Associer' }) as HTMLButtonElement).disabled).toBe(true)
      expect(within(volet()).queryByText(/en règle le reste/)).toBeNull()
      expect(faux.updatesLignes).toHaveLength(0)
      unmount()
    }
  })

  // GARDES SYMÉTRIQUES : une pièce réglée — au seuil près — ne s'offre plus, et sur des parts lues en partie, un
  // paiement non lu ferait paraître une pièce réglée payée en partie : rien n'est offert.
  it('n’offre ni une pièce réglée, ni une pièce payée en partie sur une lecture partielle', async () => {
    poserAcompte()
    // 996 € payés sur 1 000 : le reste de 4 € tient sous le seuil (5 € au plus) — la pièce est réglée.
    faux.lignes = faux.lignes.map((l) => (l.id === 'acompte' ? { ...l, montant: -996 } : l))
    const { unmount } = rendre()
    await ouvrir('SOLDE FOURNISSEUR')
    expect(within(volet()).queryByLabelText('Pièce')).toBeNull()
    unmount()

    // Le relevé lu en partie : un troisième mouvement, trié après les deux autres, n'est pas servi.
    poserAcompte()
    faux.lignes = [...faux.lignes, ligneDeTest({ id: 'zz-autre', libelle: 'AUTRE MOUVEMENT', montant: -12 })]
    faux.muet = { lignes_bancaires: 2 }
    const { unmount: demonter } = rendre()
    await ouvrir('SOLDE FOURNISSEUR')
    expect(within(volet()).queryByLabelText('Pièce')).toBeNull()
    demonter()

    // Les parts des virements groupés lues en partie : une part non lue paie peut-être cette pièce.
    poserAcompte()
    faux.reglements = [{ id: 'g1', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'ailleurs', piece_id: 'piece-autre', montant: -10, created_at: '2025-06-02T10:00:00Z' }]
    faux.muet = { reglements_groupes: 0 }
    rendre()
    await ouvrir('SOLDE FOURNISSEUR')
    expect(within(volet()).queryByLabelText('Pièce')).toBeNull()
  })

  // UNE PIÈCE FIGÉE PAR UN EXERCICE VALIDÉ. En ENGAGEMENT, sa facture validée se règle : le solde de la dette, payé
  // l'année suivante, s'offre pour son reste. En TRÉSORERIE elle ne se rapproche plus d'aucun mouvement — la rapprocher
  // la redaterait, ce que la base refuse —, et son reste ne s'offre pas non plus. CAS DÉFENSIF, annoncé comme tel, de
  // ce côté-là : la validation refuse en trésorerie un exercice qui porte une pièce payée en partie.
  it('une pièce figée payée en partie s’offre en engagement, pas en trésorerie — cas défensif', async () => {
    for (const [modele, offerte] of [[ENGAGEMENT, true], [TRESORERIE, false]] as const) {
      poserAcompte()
      faux.pieces = [pieceDeTest({ montant_ttc: 1000, date_piece: '2025-12-10' })]
      faux.lignes = faux.lignes.map((l) => ({ ...l, date: l.id === 'acompte' ? '2025-12-15' : '2026-01-20' }))
      faux.ecrituresValidees = [{ id: 'ev-facture', statut: 'validee', date: '2025-12-10', piece_id: 'piece-1', immobilisation_id: null }]
      const { unmount } = rendre(modele, false, [2025])
      await ouvrir('SOLDE FOURNISSEUR')
      if (offerte) {
        expect(optionsDePiece().filter((t) => /reste 700,00\s€ sur 1\s000,00\s€/.test(t))).toHaveLength(1)
      } else {
        expect(within(volet()).queryByLabelText('Pièce')).toBeNull()
      }
      unmount()
    }
  })

  // Une pièce SANS paiement s'offre comme avant, à son montant : c'est le premier paiement. Et la pièce dont le RESTE
  // vaut le mouvement vient en tête, comme une pièce de son montant — même quand l'autre est plus proche en date.
  it('offre toujours une pièce sans paiement, à son montant, après celle dont le reste vaut le mouvement', async () => {
    poserAcompte()
    faux.pieces = [...faux.pieces, pieceDeTest({ id: 'piece-2', tiers: 'Papeterie', montant_ttc: 250, date_piece: '2025-06-02' })]
    rendre()
    await ouvrir('SOLDE FOURNISSEUR')
    expect(optionsDePiece().filter((t) => /Papeterie — 250,00\s€$/.test(t))).toHaveLength(1)
    expect(optionsDePiece()[1]).toMatch(/reste 700,00\s€ sur 1\s000,00\s€/)
    await choisir('piece-2')
    expect(within(volet()).queryByText(/en règle le reste/)).toBeNull()
    expect((within(volet()).getByRole('button', { name: 'Associer' }) as HTMLButtonElement).disabled).toBe(false)
  })
})

// REJET-Q1 (tranchée le 01/11/2026 : « l'ouvrir ») : la prime prélevée le 20/12/2025, rejetée le 28/12, reprise le 05/01/2026.
// La fiche du rejet propose la pièce sur son signal et dit, avant le clic, ce que le geste change à la 2035 ; la fiche de la
// reprise offre ensuite la même pièce pour son montant entier. Rien ne part avant le clic, et deux clics n'écrivent qu'une fois.
describe('BanqueTab — le prélèvement rejeté puis repris, rapproché de sa pièce (REJET-Q1)', () => {
  function poserLeRejet(montantRejet = 1200, piece: Partial<Piece> = {}) {
    reinitialiser()
    faux.majImmediate = true
    // Une catégorie au poste de la 2035 et sa part personnelle lue : sans elles, la fiche ne chiffre rien (moteur-2035-paiements#1).
    faux.categories = [categorieDeTest({ id: 'cat-assurance', code: 'assurances', libelle: 'Assurances', compte_comptable: '616000', poste_2035: 'Assurances' })]
    faux.pieces = [pieceDeTest({ montant_ttc: 1200, tiers: 'Assureur fictif', date_piece: '2025-12-01', categorie_id: 'cat-assurance', part_personnelle_centimes: null, ...piece })]
    faux.lignes = [
      ligneDeTest({ id: 'debit', date: '2025-12-20', libelle: 'PRLV ASSUREUR FICTIF', montant: -1200, statut: 'rapprochee', piece_id: 'piece-1' }),
      ligneDeTest({ id: 'rejet', date: '2025-12-28', libelle: 'REJET PRLV ASSUREUR FICTIF', montant: montantRejet }),
      ligneDeTest({ id: 'reprise', date: '2026-01-05', libelle: 'REPRISE PRLV ASSUREUR FICTIF', montant: -1200 }),
    ]
  }

  // fiche-mouvement-2#2 : deux crédits du même montant ignorés les mois d'avant ne font pas de « ne pas comptabiliser » le geste
  // principal d'un rejet proposé.
  it('un rejet proposé n’est pas proposé à l’ignorer comme les précédents', async () => {
    poserLeRejet()
    faux.lignes.push(
      ligneDeTest({ id: 'avant-1', date: '2025-10-28', libelle: 'REJET PRLV ASSUREUR FICTIF', montant: 1200, statut: 'ignoree' }),
      ligneDeTest({ id: 'avant-2', date: '2025-11-28', libelle: 'REJET PRLV ASSUREUR FICTIF', montant: 1200, statut: 'ignoree' }),
    )
    rendre()
    await ouvrir('REJET PRLV ASSUREUR FICTIF')
    within(volet()).getByRole('heading', { name: 'Paiement rejeté proposé' })
    expect(within(volet()).queryAllByRole('button', { name: /comme les 2 précédents/ })).toHaveLength(0)
    expect(within(volet()).getByRole('button', { name: 'Associer comme son rejet' })).toBeTruthy()
  })

  // moteur-2035-paiements#1 : la fiche annonçait le TTC entier d'une pièce dont la 2035 ne compte que la charge déductible, ou
  // qu'elle écarte (le bien du registre) ; elle dit ce que le moteur compte, ou se tait sous sa raison.
  it('une pièce à part personnelle : l’effet annoncé est sa charge déductible ; la pièce d’un bien du registre : aucun chiffre', async () => {
    poserLeRejet(1200, { part_personnelle_centimes: 60000 })
    const { unmount } = rendre()
    await ouvrir('REJET PRLV ASSUREUR FICTIF')
    within(volet()).getByText(/^La 2035 compte sa charge déductible, 600,00\s€, sa part personnelle retranchée\.$/)
    within(volet()).getByText(/^2035 de 2025 : inchangée — la pièce y compte pour 600,00\s€\.$/)
    expect(within(volet()).queryByText(/y compte pour 1\s200,00/)).toBeNull()
    unmount()

    poserLeRejet()
    faux.immobilisations = [{ id: 'bien-1', piece_id: 'piece-1' }]
    rendre()
    await ouvrir('REJET PRLV ASSUREUR FICTIF')
    within(volet()).getByText(/^La pièce justifie un bien du registre : la 2035 compte sa dotation, jamais son paiement/)
    expect(within(volet()).queryByText(/y compte pour/)).toBeNull()
  })

  it('propose la pièce sur son signal, dit l’effet sur la 2035, et n’écrit qu’une fois sur deux clics ; puis offre la reprise', async () => {
    poserLeRejet()
    rendre()
    await ouvrir('REJET PRLV ASSUREUR FICTIF')
    within(volet()).getByRole('heading', { name: 'Paiement rejeté proposé' })
    within(volet()).getByText(/Paiement du 20\/12\/2025 de 1\s200,00\s€ rapproché de cette pièce : même montant, au centime près/)
    within(volet()).getByText(/La banque ne relie pas deux mouvements/)
    within(volet()).getByText(/^2035 de 2025 : inchangée — la pièce y compte pour 1\s200,00\s€\.$/)
    within(volet()).getByText(/le 01\/12\/2025, date de sa facture, faute de paiement net connu/)
    within(volet()).getByText(/La pièce passe de « payée » à « à régler »/)
    // Rien n'est parti à l'ouverture.
    expect(faux.updatesLignes).toHaveLength(0)
    const bouton = within(volet()).getByRole('button', { name: 'Associer comme son rejet' })
    await act(async () => { bouton.click(); bouton.click() })
    await waitFor(() => expect(faux.updatesLignes).toEqual([expect.objectContaining({ statut: 'rapprochee', piece_id: 'piece-1' })]))
    // Un rejet ne règle pas la pièce sur la banque : ses montants ne bougent pas.
    expect(faux.updatesPieces).toEqual([])

    // La reprise : la pièce, ses paiements soldés, s'offre pour son montant entier, et la fiche dit ce que la reprise change.
    await ouvrir('REPRISE PRLV ASSUREUR FICTIF')
    const options = [...(within(volet()).getByLabelText('Pièce') as HTMLSelectElement).options].map((o) => o.textContent ?? '')
    expect(options.filter((t) => /Assureur fictif — reste 1\s200,00\s€ sur 1\s200,00\s€/.test(t))).toHaveLength(1)
    await act(async () => { fireEvent.change(within(volet()).getByLabelText('Pièce'), { target: { value: 'piece-1' } }) })
    within(volet()).getByText('Le paiement de cette pièce a été rejeté : ce mouvement en est la reprise.')
    within(volet()).getByText(/^2035 de 2025 : la pièce y compte pour 0,00\s€ au lieu de 1\s200,00\s€/)
    within(volet()).getByText(/^2035 de 2026 : la pièce y compte pour 1\s200,00\s€ au lieu de 0,00\s€/)
    expect(within(volet()).queryByText('Cette pièce est déjà payée en partie : ce mouvement en règle le reste.')).toBeNull()
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer' }).click() })
    await waitFor(() => expect(faux.updatesLignes).toHaveLength(2))
    expect(faux.updatesLignes[1]).toEqual(expect.objectContaining({ statut: 'rapprochee', piece_id: 'piece-1' }))
  })

  it('n’offre pas un rejet plus grand que ce que la pièce a reçu, et ne propose rien sans signal', async () => {
    poserLeRejet(1300)
    const { unmount } = rendre()
    await ouvrir('REJET PRLV ASSUREUR FICTIF')
    expect(within(volet()).queryByRole('heading', { name: /Paiement rejeté proposé|Le rejet d’un paiement/ })).toBeNull()
    expect(within(volet()).queryByLabelText('Pièce dont ce mouvement défait un paiement')).toBeNull()
    unmount()

    // Un rejet partiel n'a le montant d'aucun paiement : il ne s'offre pas, il se classe à part.
    poserLeRejet(200)
    const { unmount: demonter } = rendre()
    await ouvrir('REJET PRLV ASSUREUR FICTIF')
    expect(within(volet()).queryByRole('heading', { name: /Paiement rejeté proposé|Le rejet d’un paiement/ })).toBeNull()
    demonter()

    // Le paiement hors des huit semaines : la pièce est au choix seulement, jamais en tête, et rien ne part avant « Associer ».
    poserLeRejet()
    faux.lignes = faux.lignes.map((l) => (l.id === 'debit' ? { ...l, date: '2025-09-01' } : l))
    rendre()
    await ouvrir('REJET PRLV ASSUREUR FICTIF')
    within(volet()).getByRole('heading', { name: 'Le rejet d’un paiement' })
    expect(within(volet()).queryByRole('button', { name: 'Associer comme son rejet' })).toBeNull()
    await act(async () => {
      fireEvent.change(within(volet()).getByLabelText('Pièce dont ce mouvement défait un paiement'), { target: { value: 'piece-1' } })
    })
    within(volet()).getByText(/La pièce passe de « payée » à « à régler »/)
    expect(faux.updatesLignes).toHaveLength(0)
  })

  // Une pièce figée par un exercice validé ne se rapproche plus, en trésorerie — son rejet non plus. Et sur des parts de
  // virements groupés lues en partie, un paiement non lu ferait accepter un rejet de trop : rien n'est offert.
  it('n’offre le rejet ni d’une pièce figée, ni sur des paiements lus en partie', async () => {
    poserLeRejet()
    faux.lignes = faux.lignes.map((l) => (l.id === 'rejet' ? { ...l, date: '2026-01-03' } : l))
    faux.ecrituresValidees = [{ id: 'ev-prime', statut: 'validee', date: '2025-12-20', piece_id: 'piece-1', immobilisation_id: null }]
    const { unmount } = rendre(TRESORERIE, false, [2025])
    await ouvrir('REJET PRLV ASSUREUR FICTIF')
    expect(within(volet()).queryByRole('heading', { name: /Paiement rejeté proposé|Le rejet d’un paiement/ })).toBeNull()
    unmount()

    poserLeRejet()
    faux.reglements = [{ id: 'g1', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'ailleurs', piece_id: 'piece-autre', montant: -10, created_at: '2025-06-02T10:00:00Z' }]
    faux.muet = { reglements_groupes: 0 }
    rendre()
    await ouvrir('REJET PRLV ASSUREUR FICTIF')
    expect(within(volet()).queryByRole('heading', { name: /Paiement rejeté proposé|Le rejet d’un paiement/ })).toBeNull()
  })

  // Une pièce en devise ne se réaligne jamais sur un rejet : payée par un acompte de 300 € et un solde de 900 €, le rejet du
  // solde la laisserait, réglée sur le total, à 300 €.
  it('une pièce en devise n’est pas réalignée sur le montant d’un rejet', async () => {
    poserLeRejet(900, { devise: 'USD', montant_devise: 1300 })
    faux.lignes = [
      ligneDeTest({ id: 'acompte', date: '2025-12-05', libelle: 'PRLV ACOMPTE ASSUREUR', montant: -300, statut: 'rapprochee', piece_id: 'piece-1' }),
      ...faux.lignes.map((l) => (l.id === 'debit' ? { ...l, montant: -900 } : l)),
    ]
    rendre()
    await ouvrir('REJET PRLV ASSUREUR FICTIF')
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer comme son rejet' }).click() })
    await waitFor(() => expect(faux.updatesLignes).toEqual([expect.objectContaining({ statut: 'rapprochee', piece_id: 'piece-1' })]))
    expect(faux.updatesPieces).toEqual([])
  })
})

// LES RELEVÉS DÉJÀ CLASSÉS, LUS EN PARTIE, LE DISENT DANS L'IMPORT. Leur lecture s'écrivait
// UNE LECTURE PARTIELLE NE COMMANDE AUCUN PAIEMENT DE PIÈCE (fiche-mouvement-1#1, ventilation-groupe#1, 26/12/2026). Une pièce payée
// en entier par un mouvement non lu, ou par une part non lue d'un virement groupé, paraît à régler : « Associer » et le règlement
// groupé la paieraient une seconde fois, la base ne le refusant pas. Le geste se retient, et la fiche dit quelle lecture manque.
describe('BanqueTab — le relevé ou les parts groupées lus en partie retiennent le paiement d’une pièce', () => {
  function poser() {
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = [pieceDeTest({ montant_ttc: 120 })]
    faux.lignes = [
      ligneDeTest({ id: 'm1', libelle: 'PRLV SEPA FOURNISSEUR', montant: -120 }),
      // Après la coupure de la lecture : ce mouvement, qui paie déjà la pièce, n'est pas servi.
      ligneDeTest({ id: 'm2', libelle: 'PAYE AILLEURS', montant: -120, statut: 'rapprochee', piece_id: 'piece-1' }),
    ]
  }
  const associer = () => within(volet()).queryAllByRole('button', { name: /^Associer/ }) as HTMLButtonElement[]

  for (const [cas, lecture, phrase] of [
    ['le relevé lu', () => { faux.muet = { lignes_bancaires: 1 } }, /Le relevé n’a pas pu être lu en entier \(.+\) : une pièce déjà payée par un mouvement non lu paraîtrait à payer/],
    ['les parts des virements groupés lues', () => {
      faux.lignes = [faux.lignes[0]]
      faux.reglements = [{ id: 'g1', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'ailleurs', piece_id: 'piece-1', montant: -120, created_at: '2025-06-02T10:00:00Z' }]
      faux.muet = { reglements_groupes: 0 }
    }, /Les parts des virements qui règlent plusieurs pièces n’ont pas pu être lues en entier \(.+\) : une pièce déjà payée par une part non lue paraîtrait à payer/],
  ] as const) {
    it(`${cas} en partie : « Associer » grisé partout, la raison dite, et rien ne part`, async () => {
      poser()
      lecture()
      rendre()
      await ouvrir('PRLV SEPA FOURNISSEUR')
      expect(associer().length).toBeGreaterThan(0)
      expect(associer().every((b) => b.disabled)).toBe(true)
      expect(within(volet()).getByText(phrase)).toBeTruthy()
      for (const b of associer()) await act(async () => { b.click() })
      expect(faux.updatesLignes).toEqual([])
      expect(faux.rpcs.filter((r) => /rapproch|regler/.test(r.nom))).toEqual([])
    })
  }

  it('le relevé lu en partie : « Régler plusieurs pièces » est suspendu sous une phrase qui nomme le relevé', async () => {
    poser()
    faux.pieces = [...faux.pieces, pieceDeTest({ id: 'piece-2', tiers: 'Papeterie', montant_ttc: 50 })]
    faux.muet = { lignes_bancaires: 1 }
    rendre()
    await ouvrir('PRLV SEPA FOURNISSEUR')
    await act(async () => { within(volet()).getByRole('button', { name: 'Régler plusieurs pièces…' }).click() })
    expect(within(volet()).getByText(/Le relevé n’a pas pu être lu en entier : une pièce déjà payée peut paraître à régler\. Régler plusieurs pièces est suspendu/)).toBeTruthy()
    const regler = within(volet()).getByRole('button', { name: 'Régler ces pièces' }) as HTMLButtonElement
    expect(regler.disabled).toBe(true)
    await act(async () => { regler.click() })
    expect(faux.rpcs.filter((r) => r.nom === 'regler_pieces_par_mouvement')).toEqual([])
  })

  it('tout lu : « Associer » offert, sans la phrase — le garde symétrique', async () => {
    poser()
    faux.lignes = [faux.lignes[0]]
    rendre()
    await ouvrir('PRLV SEPA FOURNISSEUR')
    expect(associer().some((b) => !b.disabled)).toBe(true)
    expect(within(volet()).queryByText(/paraîtrait à payer/)).toBeNull()
  })
})

// `lireTout(…).then((lecture) => …)` — une forme que le scanner ne voyait pas — et jetait son
// drapeau : tronquée, la liste cache un relevé déjà classé, qu'on croit alors devoir redemander.
describe('BanqueTab — les relevés déjà classés dans Documents', () => {
  it('lus en partie, ils le disent', async () => {
    reinitialiser()
    faux.erreurReleves = 'refus simulé'
    rendre()
    expect(await screen.findByText(/Les relevés déjà classés dans Documents n'ont pas pu être lus en entier \(lecture interrompue après 0 ligne : la base n’a pas rendu la suite de la liste, code inconnu\)/)).toBeTruthy()
    expect(document.body.textContent).not.toContain('refus simulé')
  })

  it('lus en entier, ils se taisent', async () => {
    reinitialiser()
    rendre()
    expect(await screen.findByText('Importer un relevé bancaire')).toBeTruthy()
    expect(screen.queryAllByText(/Les relevés déjà classés dans Documents n'ont pas pu/)).toHaveLength(0)
  })
})

// LE RAPPROCHEMENT D'UN MOUVEMENT DANS LE PANNEAU DE DROITE (étape 2 de l'interface d'ordinateur).
// Il remplace une fenêtre qui recouvrait l'écran — et c'est ce qui change le plus : la liste reste
// cliquable à côté, donc « Tout rapprocher » et une action du panneau peuvent désormais se croiser sur
// le même mouvement. Ce qui ferait mentir le panneau sans que rien ne casse visiblement : une pièce
// « proposée » quand deux conviennent aussi bien (l'ordre de tri trancherait à la place de
// l'opérateur), trois coches sous une pièce que la banque ne confirme pas, un choix dans la liste
// déroulante qui rapproche dès qu'on y touche, une action qui part deux fois, et un panneau qui
// retombe sur l'état d'avant l'action.
// Par la ligne du RELEVÉ : le même libellé apparaît aussi dans les tableaux « Rapprochements certains »
// et « À trancher par vous », qui ne s'ouvrent pas. Cherchée HORS de l'`act` : dedans, React
// retient les mises à jour du chargement jusqu'à la sortie, et la ligne n'apparaîtrait jamais.
async function ouvrir(libelle = 'PRLV SEPA FOURNISSEUR') {
  const cellules = await screen.findAllByText(libelle)
  const cellule = cellules.find((e) => e.closest('tr')?.classList.contains('clickable'))
  if (!cellule) throw new Error(`Aucune ligne du relevé ne porte « ${libelle} »`)
  await act(async () => { cellule.click() })
}

describe('BanqueTab — le justificatif qu’on ouvre depuis un mouvement', () => {
  it('une facture reçue en XML de la plateforme du client s’ouvre par sa version lisible', async () => {
    reinitialiser()
    justificatifs.ouverts = []
    faux.pieces = [pieceDeTest({
      source: 'plateforme', storage_path: 'dossier/fa.xml', nom_fichier: 'fa.xml', lisible_path: 'dossier/fa-lisible.pdf',
      flux_hote: 'pa.exemple.fr', flux_id: 'flux-1',
    })]
    rendre()
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Voir le justificatif' }).click() })
    expect(justificatifs.ouverts).toEqual(['dossier/fa-lisible.pdf'])
  })

  // GARDE SYMÉTRIQUE : une pièce déposée s'ouvre par son seul fichier.
  it('une pièce déposée s’ouvre par son fichier', async () => {
    reinitialiser()
    justificatifs.ouverts = []
    rendre()
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Voir le justificatif' }).click() })
    expect(justificatifs.ouverts).toEqual(['dossier/facture.pdf'])
  })
})

describe('BanqueTab — le mouvement dans le panneau de droite', () => {
  it('associe la pièce proposée et RESTE sur le mouvement, dans son nouvel état', async () => {
    reinitialiser()
    faux.majImmediate = true
    rendre()
    await ouvrir()

    expect(within(volet()).getByText('Mouvement 1 sur 1')).toBeTruthy()
    expect(within(volet()).getByText('Pièce proposée')).toBeTruthy()
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette pièce' }).click() })

    // Comme dans la maquette : on voit ce qu'on vient de faire, et l'annulation est à portée de main.
    // Le mouvement a quitté la liste « Non rapprochés », et le panneau le dit plutôt que de mentir
    // sur sa place.
    await waitFor(() => expect(within(volet()).getByText('Rapproché avec')).toBeTruthy())
    expect(faux.updatesLignes).toEqual([expect.objectContaining({ statut: 'rapprochee', piece_id: 'piece-1' })])
    expect(within(volet()).getByText('Mouvement hors de la liste affichée')).toBeTruthy()
    expect(within(volet()).getByRole('button', { name: 'Annuler le rapprochement' })).toBeTruthy()
  })

  it('la ligne ouverte est surlignée dans la liste, et ne l’est plus panneau fermé', async () => {
    reinitialiser()
    rendre()
    await ouvrir()
    const ligne = screen.getAllByText('PRLV SEPA FOURNISSEUR').map((e) => e.closest('tr')).find((tr) => tr != null)!
    expect(ligne.className).toContain('ligne-ouverte')
    await act(async () => { within(volet()).getByRole('button', { name: 'Fermer le panneau' }).click() })
    expect(ligne.className).not.toContain('ligne-ouverte')
    expect(volet().childElementCount).toBe(0)
  })

  it('justifie la pièce proposée par ses signaux', async () => {
    reinitialiser()
    rendre()
    await ouvrir()
    const panneau = within(volet())
    expect(panneau.getByText('Même montant, au centime près')).toBeTruthy()
    expect(panneau.getByText('1 jour d’écart avec la pièce')).toBeTruthy()
    expect(panneau.getByText('Fournisseur retrouvé dans le libellé bancaire')).toBeTruthy()
    expect(panneau.queryAllByText(/Sens contraire/)).toHaveLength(0)
  })

  // GARDE SYMÉTRIQUE du précédent : sans elle, « le panneau justifie » serait satisfait par un
  // panneau qui coche TOUT — or c'est précisément le fournisseur et le sens qui séparent une
  // concordance d'une coïncidence (voir lib/appariementBanque.ts).
  it('dit ce que la banque ne confirme pas, au lieu de le cocher', async () => {
    reinitialiser()
    faux.pieces = [pieceDeTest({ tiers: 'Transmedical' })]
    faux.lignes = [ligneDeTest({ libelle: 'PRLV SEPA ABONNEMENT' })]
    rendre()
    await ouvrir('PRLV SEPA ABONNEMENT')
    const panneau = within(volet())
    expect(panneau.getByText('Pièce proposée')).toBeTruthy()
    expect(panneau.getByText('Fournisseur non retrouvé dans le libellé bancaire')).toBeTruthy()
    expect(panneau.queryAllByText('Fournisseur retrouvé dans le libellé bancaire')).toHaveLength(0)
  })

  // LE SENS CONTRAIRE NE SE PROPOSE PLUS (relecture du 31/10/2026) : un achat face à un crédit du même montant était la
  // « pièce proposée », sous un seul avertissement, et « Tout rapprocher » l'écrivait — la recette sortait de la 2035.
  // Choisie à la main, elle se DIT, sans se refuser.
  it('ne propose pas un achat à un crédit du même montant ; choisi à la main, le sens contraire se dit', async () => {
    reinitialiser()
    faux.pieces = [pieceDeTest({ tiers: 'Transmedical' })]
    faux.lignes = [ligneDeTest({ montant: 100, libelle: 'VIR SEPA REMBOURSEMENT' })]
    rendre()
    await ouvrir('VIR SEPA REMBOURSEMENT')
    const panneau = within(volet())
    expect(panneau.queryByText('Pièce proposée')).toBeNull()
    expect(screen.queryByRole('button', { name: /Tout rapprocher automatiquement/ })).toBeNull()
    expect(panneau.queryAllByText(/Sens contraire/)).toHaveLength(0)
    await act(async () => { fireEvent.change(panneau.getByLabelText('Pièce'), { target: { value: 'piece-1' } }) })
    expect(panneau.getByText(/^Sens contraire : la pièce attend un paiement, le relevé montre un crédit\. Associée, elle ferait de ce mouvement le paiement d’une dépense/)).toBeTruthy()
    expect((panneau.getByRole('button', { name: 'Associer' }) as HTMLButtonElement).disabled).toBe(false)
  })

  // GARDE SYMÉTRIQUE : une pièce du bon sens choisie à la main ne crie pas au sens contraire.
  it('choisie à la main, une pièce du bon sens ne dit rien du sens', async () => {
    reinitialiser()
    faux.pieces = [pieceDeTest({ tiers: 'Transmedical', date_piece: '2025-04-01' })]
    rendre()
    await ouvrir()
    const panneau = within(volet())
    await act(async () => { fireEvent.change(panneau.getByLabelText('Pièce'), { target: { value: 'piece-1' } }) })
    expect(panneau.queryAllByText(/Sens contraire/)).toHaveLength(0)
  })

  // DEUX PIÈCES QUI CONVIENNENT AUSSI BIEN : le cas que « Tout rapprocher » refuse de trancher. En
  // mettre une en avant sous « Pièce proposée », avec le bouton principal, le trancherait à la place
  // de l'opérateur — par l'ordre de tri.
  it('ne propose aucune des deux pièces qui conviennent aussi bien : il les montre toutes', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = [
      pieceDeTest({ id: 'piece-1', nom_fichier: 'mai.pdf' }),
      pieceDeTest({ id: 'piece-2', nom_fichier: 'juin.pdf' }),
    ]
    rendre()
    await ouvrir()
    const panneau = within(volet())
    expect(panneau.getByText('2 pièces conviennent aussi bien')).toBeTruthy()
    expect(panneau.queryAllByText('Pièce proposée')).toHaveLength(0)
    expect(panneau.queryAllByRole('button', { name: 'Associer cette pièce' })).toHaveLength(0)

    const boutons = panneau.getAllByRole('button', { name: 'Associer celle-ci' })
    expect(boutons).toHaveLength(2)
    await act(async () => { boutons[1].click() })
    await waitFor(() => expect(faux.updatesLignes).toEqual([expect.objectContaining({ piece_id: 'piece-2' })]))
  })

  // Dans la fenêtre d'avant, choisir dans la liste déroulante RAPPROCHAIT : sur une liste qui a le
  // focus, les flèches du clavier changent la valeur, donc la première pièce venue partait sans avoir
  // été choisie. Le choix ne s'applique plus qu'au clic sur « Associer ».
  it('le choix à la main ne rapproche qu’au clic sur « Associer »', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = [pieceDeTest({ montant_ttc: 250 })]
    rendre()
    await ouvrir()
    const panneau = within(volet())
    expect(panneau.getByText('Aucune pièce proposée pour ce mouvement.')).toBeTruthy()

    await act(async () => { fireEvent.change(panneau.getByLabelText('Pièce'), { target: { value: 'piece-1' } }) })
    expect(faux.updatesLignes).toHaveLength(0)

    await act(async () => { panneau.getByRole('button', { name: 'Associer' }).click() })
    await waitFor(() => expect(faux.updatesLignes).toEqual([expect.objectContaining({ piece_id: 'piece-1' })]))
  })

  // Trois clics dans le MÊME rendu, et pas deux : un verrou posé DANS le `try` laisse le refus du
  // deuxième sortir par le `finally`, qui relâche le verrou du premier — le troisième passe alors
  // (voir CLAUDE.md, « Le verrou se pose AVANT le `try` »).
  // VERROU57-Q2 (A) : « Associer » relit la pièce sous la version qu'il a lue ; changée depuis (un autre onglet, une autre
  // session), rien ne s'écrit, la phrase le dit, et l'écran se relit — puis la pièce relue s'associe.
  it('« Associer » refuse une pièce changée depuis sa lecture, le dit, relit, puis associe la pièce relue', async () => {
    reinitialiser()
    faux.majImmediate = true
    rendre()
    await ouvrir()
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    // Un autre onglet a changé la pièce (sa catégorie) : la base a tenu sa version.
    faux.pieces = [pieceDeTest({ updated_at: '2025-06-02T08:00:00Z' })]
    const associer = within(volet()).getByRole('button', { name: 'Associer cette pièce' })
    await act(async () => { associer.click(); associer.click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(PHRASE_DE_LA_PIECE_CHANGEE))
    expect(alerte).toHaveBeenCalledTimes(1)
    expect(faux.updatesLignes).toEqual([])
    // La relecture de l'écran a repris la version d'aujourd'hui : la pièce relue s'associe.
    await waitFor(() => expect(within(volet()).getByRole('button', { name: 'Associer cette pièce' }).hasAttribute('disabled')).toBe(false))
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette pièce' }).click() })
    await waitFor(() => expect(faux.updatesLignes).toEqual([expect.objectContaining({ statut: 'rapprochee', piece_id: 'piece-1' })]))
    expect(alerte).toHaveBeenCalledTimes(1)
    alerte.mockRestore()
  })

  it('n’associe qu’une fois, même sur trois clics rapprochés', async () => {
    reinitialiser()
    rendre()
    await ouvrir()
    const bouton = within(volet()).getByRole('button', { name: 'Associer cette pièce' })
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(faux.updatesLignes).toHaveLength(1)
  })

  // LE VERROU EST PARTAGÉ. Tant que le rapprochement vivait dans une fenêtre qui recouvrait l'écran,
  // on ne pouvait pas lancer « Tout rapprocher » en arbitrant une ligne ; le panneau laisse la liste
  // cliquable, donc les deux peuvent se croiser — et deux écritures qui se croisent laissent une
  // contrepartie banque pour une pièce que le mouvement ne désigne plus.
  it('une action du panneau en cours retient « Tout rapprocher », et inversement', async () => {
    reinitialiser()
    rendre()
    await ouvrir()
    const associer = within(volet()).getByRole('button', { name: 'Associer cette pièce' })
    const toutRapprocher = screen.getByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    await act(async () => { associer.click(); toutRapprocher.click() })
    expect(faux.updatesLignes).toHaveLength(1)
    expect(toutRapprocher.hasAttribute('disabled')).toBe(true)
  })

  it('« Tout rapprocher » en cours retient le panneau', async () => {
    reinitialiser()
    rendre()
    await ouvrir()
    const associer = within(volet()).getByRole('button', { name: 'Associer cette pièce' })
    const toutRapprocher = screen.getByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    await act(async () => { toutRapprocher.click(); associer.click() })
    expect(faux.updatesLignes).toHaveLength(1)
    expect(associer.hasAttribute('disabled')).toBe(true)
  })

  // Relâché avant la relecture du relevé, le verrou laisserait le panneau montrer « Associer cette
  // pièce » sur un mouvement DÉJÀ rapproché, le temps que la relecture revienne — et un second clic
  // referait le rapprochement.
  it('reste verrouillé tant que la relecture du relevé n’est pas revenue', async () => {
    reinitialiser()
    faux.majImmediate = true
    rendre()
    await ouvrir()
    faux.retenirLectureLignes = true
    const associer = within(volet()).getByRole('button', { name: 'Associer cette pièce' })
    await act(async () => { associer.click() })
    await waitFor(() => expect(faux.resoudreLectureLignes).not.toBeNull())
    expect(associer.hasAttribute('disabled')).toBe(true)

    await act(async () => { faux.resoudreLectureLignes?.() })
    await waitFor(() => expect(within(volet()).getByText('Rapproché avec')).toBeTruthy())
  })

  // L'échec se DIT, et l'écran ne reste pas figé : c'était la moitié silencieuse de l'ancien
  // `ignorer`, dont le résultat n'était pas lu — sans conséquence tant que la fenêtre se fermait sur
  // l'action, trompeur maintenant que le panneau reste sur le mouvement.
  it('un refus est dit, et le panneau redevient utilisable', async () => {
    reinitialiser()
    faux.erreurMajLigne = 'refus simulé'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne pas comptabiliser' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/n'a pas pu être ignoré : refus simulé/)))
    expect(within(volet()).getByRole('button', { name: 'Ne pas comptabiliser' }).hasAttribute('disabled')).toBe(false)
    expect(within(volet()).getByText('Non rapproché')).toBeTruthy()
  })

  // Rapproché sous le filtre « Non rapprochés », le mouvement quitte la liste : « Suivant » mène au
  // mouvement qui a pris sa place, et on enchaîne sans revenir à la liste.
  it('« Suivant » mène, après une association, au mouvement qui a pris sa place', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.lignes = [
      ligneDeTest({ id: 'ligne-1' }),
      ligneDeTest({ id: 'ligne-2', montant: -42, libelle: 'PRLV SEPA AUTRE CHOSE' }),
    ]
    rendre()
    await ouvrir()
    expect(within(volet()).getByText('Mouvement 1 sur 2')).toBeTruthy()
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette pièce' }).click() })
    await waitFor(() => expect(within(volet()).getByText('Mouvement hors de la liste affichée')).toBeTruthy())

    expect(within(volet()).getByRole('button', { name: 'Mouvement précédent' }).hasAttribute('disabled')).toBe(true)
    await act(async () => { within(volet()).getByRole('button', { name: 'Mouvement suivant' }).click() })
    expect(within(volet()).getByText('Mouvement 1 sur 1')).toBeTruthy()
    expect(within(volet()).getAllByText('PRLV SEPA AUTRE CHOSE').length).toBeGreaterThan(0)
  })

  it('un mouvement ignoré se remet à traiter', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.lignes = [ligneDeTest({ statut: 'ignoree' })]
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'Ignorés' })).click() })
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Remettre à traiter' }).click() })
    await waitFor(() => expect(within(volet()).getByText('Non rapproché')).toBeTruthy())
    expect(faux.updatesLignes).toEqual([expect.objectContaining({ statut: 'non_rapprochee', piece_id: null })])
    // Sans `cotisation_id` : un rapprochement d'échéance posé entre-temps ailleurs ferait refuser la mise à
    // jour, au lieu d'être défait en silence en laissant son écriture au brouillon.
    expect(faux.updatesLignes[0]).not.toHaveProperty('cotisation_id')
  })
})

// L'ÉCRITURE D'UNE PIÈCE SUIT SON PAIEMENT (lib/rattachement.ts, lib/contrepartieBanque.ts) : datée
// au paiement quand on la rapproche, rendue à sa date de facture quand on annule. Ce qui se joue ici
// est le CÂBLAGE — que l'écran passe la pièce et le mouvement à ces deux fonctions.
describe('BanqueTab — l’écriture suit le paiement', () => {
  it('rapprocher une pièce déjà passée en écriture la date au paiement', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.ecritures = [{ id: 'e1', compte: '606100' }]
    rendre()
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette pièce' }).click() })
    await waitFor(() => expect(within(volet()).getByText('Rapproché avec')).toBeTruthy())

    expect(faux.updatesEcritures).toEqual([{ valeur: { date: '2025-06-02' }, filtres: ['piece_id=piece-1', 'compte!=512000'] }])
    expect(faux.insertions).toContainEqual({ table: 'ecritures_brouillon', valeur: expect.objectContaining({ compte: '512000', date: '2025-06-02' }) })
  })

  // GEN-Q3 : seule la note de frais de l'exploitant, une ligne à son compte restée (`faux.faceALExploitant`), est redatée.
  it('annuler le rapprochement rend l’écriture d’une note de frais de l’exploitant à la date de sa facture', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = [pieceDeTest({ type_piece: 'note_frais' })]
    faux.lignes = [ligneDeTest({ statut: 'rapprochee', piece_id: 'piece-1' })]
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Annuler le rapprochement' }).click() })
    await waitFor(() => expect(within(volet()).getByText('Non rapproché')).toBeTruthy())

    expect(faux.updatesEcritures).toEqual([{ valeur: { date: '2025-06-01' }, filtres: ['piece_id=piece-1'] }])
  })

  // GEN-Q3 (A) : l'achat que plus aucun paiement ne règle perd son écriture — rien n'est redaté —, même quand une ligne à
  // l'exploitant lui reste (`faux.faceALExploitant` à 1 : sa part personnelle, PARTND ; relecture du 24/12/2026).
  it('GEN-Q3 : annuler le rapprochement retire l’écriture d’un achat que plus aucun paiement ne règle, et la fiche l’a dit avant le clic', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.lignes = [ligneDeTest({ statut: 'rapprochee', piece_id: 'piece-1' })]
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await ouvrir()
    expect(within(volet()).getByText(/retire aussi l’écriture de cette pièce si aucun autre paiement ne la\s+règle/)).toBeTruthy()
    await act(async () => { within(volet()).getByRole('button', { name: 'Annuler le rapprochement' }).click() })
    await waitFor(() => expect(within(volet()).getByText('Non rapproché')).toBeTruthy())
    expect(faux.updatesEcritures).toEqual([])
    expect(faux.suppressionsEcritures).toContainEqual(['piece_id=piece-1'])
  })

  // contrepartie-banque#1 (26/12/2026) : les comptes bancaires illisibles, la pièce ne saurait si un second compte au 512 propre
  // la paie encore — son écriture partait en entier. L'annulation ne défait rien, et le dit.
  it('contrepartie-banque#1 : des comptes bancaires illisibles, l’annulation ne défait rien, et le dit', async () => {
    reinitialiser()
    faux.majImmediate = true
    drapeauDesComptes.leve = true
    faux.erreurComptes = 'refus simulé'
    faux.lignes = [ligneDeTest({ statut: 'rapprochee', piece_id: 'piece-1' })]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Annuler le rapprochement' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(
      /^Le rapprochement n’a pas été annulé : rien n’a changé\. Les comptes bancaires du dossier n’ont pas été lus en entier \(/,
    )))
    expect(faux.lignes[0]).toMatchObject({ statut: 'rapprochee', piece_id: 'piece-1' })
    expect(faux.suppressionsEcritures).toEqual([])
    expect(faux.updatesEcritures).toEqual([])
    alerte.mockRestore()
  })

  // AUDIT DU 28/11/2026 : la remise « à traiter » retient le mouvement tel que lu — son statut et sa pièce. Rapproché d'une
  // AUTRE pièce depuis un autre onglet, il était délié sans un mot, et l'écriture retirée était celle de la pièce lue ici.
  it('un mouvement rapproché d’une autre pièce depuis la lecture n’est pas délié, et le dit', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.lignes = [ligneDeTest({ statut: 'rapprochee', piece_id: 'piece-1' })]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await ouvrir()
    faux.lignes = faux.lignes.map((l) => ({ ...l, piece_id: 'piece-2' }))
    await act(async () => { within(volet()).getByRole('button', { name: 'Annuler le rapprochement' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(MOUVEMENT_CHANGE_DEPUIS))
    expect(faux.lignes[0]).toMatchObject({ statut: 'rapprochee', piece_id: 'piece-2' })
    expect(faux.updatesEcritures).toEqual([])
    alerte.mockRestore()
  })

  it('levé : rapprocher date la pièce au paiement, la ligne d’une opération de caisse écartée de la redate', async () => {
    reinitialiser()
    drapeauDuPaiement.leve = true
    faux.majImmediate = true
    faux.ecritures = [{ id: 'e1', compte: '606100' }]
    rendre()
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette pièce' }).click() })
    await waitFor(() => expect(within(volet()).getByText('Rapproché avec')).toBeTruthy())

    expect(faux.updatesEcritures).toEqual([{ valeur: { date: '2025-06-02' }, filtres: ['piece_id=piece-1', 'compte!=512000', 'operation_caisse_id is null'] }])
    expect(faux.insertions).toContainEqual({ table: 'ecritures_brouillon', valeur: expect.objectContaining({ compte: '512000', date: '2025-06-02' }) })
  })

  it('levé : annuler rend la note de frais à sa facture, la ligne d’une opération de caisse écartée', async () => {
    reinitialiser()
    drapeauDuPaiement.leve = true
    faux.majImmediate = true
    faux.pieces = [pieceDeTest({ type_piece: 'note_frais' })]
    faux.lignes = [ligneDeTest({ statut: 'rapprochee', piece_id: 'piece-1' })]
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Annuler le rapprochement' }).click() })
    await waitFor(() => expect(within(volet()).getByText('Non rapproché')).toBeTruthy())

    expect(faux.updatesEcritures).toEqual([{ valeur: { date: '2025-06-01' }, filtres: ['piece_id=piece-1', 'operation_caisse_id is null'] }])
  })
})

// LE TROISIÈME CHEMIN DE RAPPROCHEMENT N'APPELAIT PAS LE RÈGLEMENT SUR LA BANQUE. Le rapprochement à
// la main et le lot « sans doute possible » règlent la pièce sur le montant réellement débité avant
// d'écrire la contrepartie (voir lib/reglementBanque.ts) ; « Tout rapprocher » ne le faisait pas, donc
// une pièce en devise rapprochée par lui restait « provisoire » au cours BCE alors que la banque
// venait de donner son montant réel.
describe('BanqueTab — Tout rapprocher règle la pièce sur la banque', () => {
  it('une pièce en devise passe au montant réellement débité', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = [pieceDeTest({ devise: 'USD', montant_devise: 120, montant_ttc: 100, taux_change: 1.2, conversion_source: 'bce' })]
    rendre()
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(faux.updatesPieces).toEqual([expect.objectContaining({ conversion_source: 'banque' })]))
  })
})

// sql-15#1 : LA PIÈCE QUI PORTE UNE PART PERSONNELLE GARDE SON TTC (la garde `garder_part_personnelle`). Le rapprochement
// n'essaie plus de l'aligner, la fiche le dit avant « Associer », et ce qui n'a pas suivi la banque se dit après — un refus
// rendu par la base aussi, qui tombait dans un `console.error`, le rapprochement annoncé réussi.
describe('BanqueTab — le montant d’une pièce qui n’a pas suivi la banque se dit', () => {
  // Un provisoire de 99,50 € face au débit de 100 € : le règlement changerait le TTC, que la garde garde.
  const pieceAvecSaPart = (o: Partial<Piece> = {}): Piece => pieceDeTest({
    devise: 'USD', montant_devise: 120, montant_ttc: 99.5, taux_change: 1.206, conversion_source: 'bce',
    part_personnelle_raison: 'usage_mixte', part_personnelle_centimes: 5000, ...o,
  })

  // jourc-7#1 : le débit tombe au centime sur le provisoire ; la garde ne refuse rien, la pièce quitte son cours provisoire.
  it('« Associer » une pièce en devise dont le TTC ne change pas : la mise à jour part, rien à dire', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = [pieceAvecSaPart({ montant_ttc: 100, taux_change: 1.2 })]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir('PRLV SEPA FOURNISSEUR')
    expect(within(volet()).queryByText(/Cette pièce porte une part personnelle : son montant ne suivra pas/)).toBeNull()
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette pièce' }).click() })
    await waitFor(() => expect(faux.updatesPieces.filter((u) => 'montant_ttc' in u)).toEqual([expect.objectContaining({ montant_ttc: 100, taux_change: 1.2, conversion_source: 'banque' })]))
    expect(alerte).not.toHaveBeenCalledWith(expect.stringContaining('n’a pas suivi la banque'))
    alerte.mockRestore()
  })

  // Un provisoire qui n'est pas le débit n'est pas proposé : la pièce se choisit à la main, et la fiche dit l'avis sous le choix.
  it('« Associer » une pièce choisie : la fiche le dit avant, aucune mise à jour du montant, et l’alerte le dit après', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = [pieceAvecSaPart()]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir('PRLV SEPA FOURNISSEUR')
    await act(async () => { fireEvent.change(within(volet()).getByLabelText('Pièce'), { target: { value: 'piece-1' } }) })
    expect(within(volet()).getByText(/Cette pièce porte une part personnelle : son montant ne suivra pas celui de la banque/)).toBeTruthy()
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringContaining('Le montant de la pièce n’a pas suivi la banque (la pièce porte une part personnelle')))
    expect(faux.updatesPieces.filter((u) => 'montant_ttc' in u)).toEqual([])
    alerte.mockRestore()
  })

  // Le lot ne prend qu'une pièce dont le provisoire tombe sur le débit : la part n'y retient rien (jourc-7#1), et un refus
  // rendu par la base s'y dit, la pièce nommée.
  it('« Tout rapprocher » : la pièce à sa part part alignée ; un refus rendu se dit, la pièce nommée', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = [pieceAvecSaPart({ montant_ttc: 100, taux_change: 1.2 })]
    faux.erreurMajPiece = { code: '23514', message: 'Cette pièce porte une part personnelle : retirez-la avant de changer son montant, son type ou la date d\'un repas, puis posez-la de nouveau.' }
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/n’a pas suivi la banque \(Fournisseur : Cette pièce porte une part personnelle/)))
    alerte.mockRestore()
  })

  it('un refus rendu par la base se dit, au lieu d’un rapprochement annoncé réussi', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = [pieceDeTest({ devise: 'USD', montant_devise: 120, montant_ttc: 100, taux_change: 1.2, conversion_source: 'bce' })]
    faux.erreurMajPiece = { code: '23514', message: 'Cette pièce porte une part personnelle : retirez-la avant de changer son montant, son type ou la date d\'un repas, puis posez-la de nouveau.' }
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => {})
    rendre()
    await ouvrir('PRLV SEPA FOURNISSEUR')
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette pièce' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringContaining('Le montant de la pièce n’a pas suivi la banque (Cette pièce porte une part personnelle')))
    alerte.mockRestore()
    erreurs.mockRestore()
  })

  // jourc-7#2, jourc-10#2, jourc-15#1 : la réponse perdue pendant l'alignement ne se dit pas « n'a pas suivi la banque » — la base
  // a peut-être aligné la pièce ; la phrase dit « peut-être », et l'écriture de banque ne se compose pas sur des montants inconnus.
  it('« Associer » sous une coupure de l’alignement : « peut-être », jamais « n’a pas suivi »', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = [pieceDeTest({ devise: 'USD', montant_devise: 120, montant_ttc: 100, taux_change: 1.2, conversion_source: 'bce' })]
    faux.erreurMajPiece = { code: '', message: 'TypeError: Failed to fetch' }
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir('PRLV SEPA FOURNISSEUR')
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette pièce' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringContaining('le montant de la pièce a peut-être suivi la banque')))
    expect(alerte).not.toHaveBeenCalledWith(expect.stringContaining('n’a pas suivi la banque'))
    alerte.mockRestore()
  })
})

// jourc-24#1 : la première lecture du PDF choisi est celle de son empreinte (le drapeau levé). Un fichier que le navigateur ne lit
// plus (iCloud, une clé retirée) se disait par le message anglais du navigateur, la phrase de lib/pdfText jamais atteinte.
describe('BanqueTab — un PDF que le navigateur ne lit plus', () => {
  it('se dit « Le fichier n’a pas pu être lu », jamais en anglais', async () => {
    reinitialiser()
    drapeauDeLEmpreinte.leve = true
    try {
      rendre()
      await act(async () => { (await screen.findByRole('button', { name: 'PDF' })).click() })
      const fichier = new File(['%PDF'], 'releve.pdf', { type: 'application/pdf' })
      Object.defineProperty(fichier, 'arrayBuffer', {
        value: () => Promise.reject(new DOMException('The requested file could not be read, typically due to permission problems.', 'NotReadableError')),
      })
      const champ = document.querySelector('input[type=file][accept=".pdf,application/pdf"]') as HTMLInputElement
      await act(async () => { fireEvent.change(champ, { target: { files: [fichier] } }) })
      expect(await screen.findByText('Le fichier n’a pas pu être lu : choisissez-le de nouveau.')).toBeTruthy()
      expect(screen.queryByText(/requested file could not be read/)).toBeNull()
    } finally {
      drapeauDeLEmpreinte.leve = false
    }
  })
})

// UNE LECTURE PARTIELLE NE COMMANDE PAS D'ÉCRITURE. Les bandeaux disaient déjà que les mouvements, les
// pièces ou les règles n'avaient été lus qu'en partie ; les boutons qui ÉCRIVENT à partir de ces
// listes restaient ouverts. L'import dédoublonne contre les mouvements LUS — et aucun écran ne permet
// de retirer un mouvement bancaire ; les deux lots n'écrivent que ce qui n'a qu'UN candidat, et une
// unicité ne se juge que sur tout ce qui existe.
describe('BanqueTab — import d’un relevé', () => {
  // Un import qui écarte des doublons le DIT par une alerte : c'est elle qui prouve, dans le cas
  // passant, que le dédoublonnage a bien tourné contre les mouvements lus.
  const alertes: string[] = []
  beforeEach(() => {
    alertes.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
  })

  const CSV = 'Date;Libellé;Montant\n02/06/2025;PRLV SEPA FOURNISSEUR;-100,00\n05/06/2025;VIR CLIENT DUPONT;250,00\n'

  async function deposer() {
    const fichier = new File([CSV], 'releve-juin.csv', { type: 'text/csv' })
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [fichier] } }) })
    return screen.findByRole('button', { name: BOUTON_D_IMPORT })
  }

  // La garde posée DANS les gestionnaires (`if (lectureIncomplete) return`) n'est atteinte par aucun
  // clic, le bouton étant déjà grisé : la retirer laisse ces tests verts, et c'est attendu. C'est une
  // seconde ceinture, comme le refus côté gestionnaire de ClotureTab — la dire gardée serait faux.
  it('se suspend sur un relevé lu à moitié, plutôt que de réimporter ce qu’il n’a pas lu', async () => {
    reinitialiser()
    // Le mouvement du 02/06 est en base, mais la lecture n'en rend rien : le dédoublonnage le
    // croirait absent, et l'importerait une seconde fois.
    faux.muet = { lignes_bancaires: 0 }
    rendre()

    const bouton = await deposer()
    expect(screen.getByText(/Import suspendu/)).toBeTruthy()
    // Le relevé lu à moitié ne retient rien : les deux opérations entreraient, et le bouton le dit, grisé.
    expect(bouton.textContent).toBe('Importer 2 lignes')
    expect(bouton.hasAttribute('disabled')).toBe(true)
    await act(async () => { bouton.click() })
    expect(faux.insertions.filter((i) => i.table === 'lignes_bancaires')).toHaveLength(0)
  })

  it('importe, sur une lecture complète, la seule ligne qui manque', async () => {
    // Le garde symétrique : sans lui, « l'import se suspend » serait satisfait par un import qui ne
    // part JAMAIS.
    reinitialiser()
    rendre()

    const bouton = await deposer()
    expect(screen.queryByText(/Import suspendu/)).toBeNull()
    // Le bouton compte ce qui entrera, comme la phrase (banc du 19/12/2026) : il disait « Importer 2 lignes ».
    expect(bouton.textContent).toBe('Importer 1 ligne')
    expect(screen.getByText('Ne s’importeront pas : 1 déjà au relevé. 1 ligne entrera.')).toBeTruthy()
    await act(async () => { bouton.click() })

    const lot = faux.insertions.filter((i) => i.table === 'lignes_bancaires')
    expect(lot).toHaveLength(1)
    expect(lot[0].valeur).toEqual([expect.objectContaining({ libelle: 'VIR CLIENT DUPONT', montant: 250 })])
    expect(alertes).toEqual([expect.stringContaining('1 déjà présente, ignorée')])
  })

  // Le chemin PDF porte la même garde et le même verrou que le CSV — un chemin qu'on ne teste pas
  // est celui où une mutation passe inaperçue.
  async function deposerPdf() {
    faux.lignesPdf = [
      { texte: '02/06/2025 PRLV SEPA FOURNISSEUR -100,00', xFin: 0 },
      { texte: '05/06/2025 VIR CLIENT DUPONT 250,00', xFin: 0 },
    ]
    await act(async () => { (await screen.findByRole('button', { name: 'PDF' })).click() })
    const fichier = new File(['%PDF'], 'releve-juin.pdf', { type: 'application/pdf' })
    const champ = document.querySelector('input[type=file][accept=".pdf,application/pdf"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [fichier] } }) })
    return screen.findByRole('button', { name: BOUTON_D_IMPORT })
  }

  it('se suspend aussi par le chemin PDF', async () => {
    reinitialiser()
    faux.muet = { lignes_bancaires: 0 }
    rendre()

    const bouton = await deposerPdf()
    expect(bouton.hasAttribute('disabled')).toBe(true)
    await act(async () => { bouton.click() })
    expect(faux.insertions.filter((i) => i.table === 'lignes_bancaires')).toHaveLength(0)
  })

  it("n'importe qu'une fois un relevé PDF cliqué trois fois", async () => {
    reinitialiser()
    rendre()

    const bouton = await deposerPdf()
    expect(bouton.textContent).toBe('Importer 1 ligne')
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })

    const lot = faux.insertions.filter((i) => i.table === 'lignes_bancaires')
    expect(lot).toHaveLength(1)
    expect(lot[0].valeur).toEqual([expect.objectContaining({ libelle: 'VIR CLIENT DUPONT', montant: 250 })])
  })

  it("trois clics rapprochés n'importent le relevé qu'une fois", async () => {
    // Chaque clic dédoublonnait contre la MÊME liste d'avant : deux imports partis dans le même rendu
    // inséraient tous deux le relevé entier. Trois et non deux : un verrou posé dans le `try` serait
    // relâché par le deuxième clic et laisserait passer le troisième.
    reinitialiser()
    rendre()

    const bouton = await deposer()
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })

    expect(faux.insertions.filter((i) => i.table === 'lignes_bancaires')).toHaveLength(1)
  })

  // LE RELEVÉ QUI NE BOUCLE PAS SE DIT EN EUROS (28/11/2026, vu au banc des gestes) : l'alerte écrivait ses montants par
  // `toFixed(2)` — « Solde d'ouverture 1000.00 € + mouvements 1204.50 € » —, à l'anglaise, quand tout l'écran les écrit
  // « 1 000,00 € ». Le relevé : 1 000 € d'ouverture, 250 € reçus, 100 € payés, une clôture à 1 050 € (il manque 100 €).
  it('dit le relevé qui ne boucle pas en montants écrits comme le reste de l’écran', async () => {
    reinitialiser()
    rendre()
    const csv = 'Date;Libellé;Montant\n01/06/2025;SOLDE AU 31/05/2025;1 000,00\n02/06/2025;PRLV SEPA FOURNISSEUR;-100,00\n'
      + '05/06/2025;VIR CLIENT MARTIN;250,00\n30/06/2025;SOLDE AU 30/06/2025;1 050,00\n'
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([csv], 'releve-juin-incomplet.csv', { type: 'text/csv' })] } }) })
    const bouton = await screen.findByRole('button', { name: BOUTON_D_IMPORT })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(alertes.some((a) => a.includes('Ce relevé ne boucle pas'))).toBe(true))
    const alerte = alertes.find((a) => a.includes('Ce relevé ne boucle pas')) ?? ''
    expect(alerte).not.toMatch(/\d\.\d{2} €/)
    expect(alerte).toContain(`Solde d'ouverture ${formatMoney(1000)} + mouvements ${formatMoney(150)} = ${formatMoney(1150)}`)
    expect(alerte).toContain(`le solde de clôture indique ${formatMoney(1050)}`)
    expect(alerte).toContain(`Écart de ${formatMoney(100)}`)
  })

  // IMPORT-Q1 (A), 28/11/2026 : la colonne du solde courant, prouvée, tire le contrôle conservé en base ; rompue, l'aperçu le
  // dit avant le clic, et aucun contrôle ne se tire d'elle.
  it('la colonne du solde courant qui suit chaque montant tire le contrôle, gardé en base', async () => {
    reinitialiser()
    rendre()
    const csv = 'Date;Libellé;Débit;Crédit;Solde\n01/06/2025;SOLDE PRECEDENT;;;1 000,00\n02/06/2025;PRLV SEPA FOURNISSEUR;-100,00;;900,00\n'
      + '05/06/2025;VIR CLIENT MARTIN;;250,00;1 150,00\n'
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([csv], 'releve-juin-solde.csv', { type: 'text/csv' })] } }) })
    expect(await screen.findByText(/^Soldes tirés de la colonne du solde courant/)).toBeTruthy()
    const bouton = await screen.findByRole('button', { name: BOUTON_D_IMPORT })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(faux.upserts.some((u) => u.table === 'controles_releves_bancaires')).toBe(true))
    expect(faux.upserts.find((u) => u.table === 'controles_releves_bancaires')?.valeur).toMatchObject({
      solde_initial: 1000, solde_final: 1150, coherent: true, periode_debut: '2025-06-01', periode_fin: '2025-06-05',
    })
  })

  it('la colonne du solde courant rompue se dit avant le clic, et ne tire aucun contrôle', async () => {
    reinitialiser()
    rendre()
    const csv = 'Date;Libellé;Débit;Crédit;Solde\n02/06/2025;PRLV SEPA FOURNISSEUR;-100,00;;900,00\n'
      + '05/06/2025;VIR CLIENT MARTIN;;250,00;1 050,00\n'
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([csv], 'releve-juin-rompu.csv', { type: 'text/csv' })] } }) })
    expect(await screen.findByText(/La colonne du solde courant ne suit pas les montants à partir de l’opération du 05\/06\/2025/)).toBeTruthy()
    const bouton = await screen.findByRole('button', { name: BOUTON_D_IMPORT })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(alertes.some((a) => a.includes('ne suit pas les montants'))).toBe(true))
    expect(faux.upserts.some((u) => u.table === 'controles_releves_bancaires')).toBe(false)
  })
})

// RELECTURE ADVERSE DE L'ÉCRAN D'IMPORT (12/12/2026) : le MVP importe une année de relevés par fichier, mois par mois.
describe('BanqueTab — l’import d’un relevé, relu', () => {
  const alertes: string[] = []
  beforeEach(() => {
    alertes.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
  })
  const CSV = 'Date;Libellé;Montant\n02/06/2025;PRLV SEPA FOURNISSEUR;-100,00\n05/06/2025;VIR CLIENT DUPONT;250,00\n'
  const lot = () => faux.insertions.filter((i) => i.table === 'lignes_bancaires')
  async function deposer(contenu: string, nom: string) {
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([contenu], nom, { type: 'text/csv' })] } }) })
  }

  // Une connexion coupée pendant l'import ne dit pas « rien n'est écrit » en anglais : la base a pu tout écrire. L'écran le dit,
  // relit le relevé, et le second clic se dédoublonne contre ce qui est vraiment entré — il ne double pas le relevé.
  it('une connexion coupée pendant l’import se dit « peut-être importé », et le second clic ne double rien', async () => {
    reinitialiser()
    rendre()
    await deposer(CSV, 'releve-juin.csv')
    faux.coupureALImport = true
    await act(async () => { screen.getByRole('button', { name: 'Importer 1 ligne' }).click() })
    expect(lot()).toHaveLength(1)
    const message = await screen.findByText(/la connexion à internet s’est coupée avant la réponse/i)
    expect(message.textContent).not.toMatch(/TypeError|Failed to fetch/)
    expect(message.textContent).toMatch(/peut-être importé/)
    // Le relevé relu : le même fichier, cliqué de nouveau, ne réimporte pas ce qui est entré.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Aucune ligne à importer' }).hasAttribute('disabled')).toBe(true))
    expect(lot()).toHaveLength(1)
    expect(screen.getByText(/Ce relevé semble déjà importé/)).toBeTruthy()
  })

  it('le chemin PDF dit de même la connexion coupée, et ne double rien', async () => {
    reinitialiser()
    rendre()
    faux.lignesPdf = [
      { texte: '02/06/2025 PRLV SEPA FOURNISSEUR -100,00', xFin: 0 },
      { texte: '05/06/2025 VIR CLIENT DUPONT 250,00', xFin: 0 },
    ]
    await act(async () => { (await screen.findByRole('button', { name: 'PDF' })).click() })
    const champ = document.querySelector('input[type=file][accept=".pdf,application/pdf"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF'], 'releve-juin.pdf', { type: 'application/pdf' })] } }) })
    faux.coupureALImport = true
    await act(async () => { (await screen.findByRole('button', { name: 'Importer 1 ligne' })).click() })
    const message = await screen.findByText(/la connexion à internet s’est coupée avant la réponse/i)
    expect(message.textContent).not.toMatch(/TypeError|Failed to fetch/)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Aucune ligne à importer' }).hasAttribute('disabled')).toBe(true))
    expect(lot()).toHaveLength(1)
  })

  // Un fichier vide déposé après un premier relevé gardait l'aperçu du premier, sous le nom du second : « Importer » écrivait
  // le premier relevé avec le nom du fichier vide.
  it('un fichier vide déposé après un premier relevé n’en garde pas l’aperçu', async () => {
    reinitialiser()
    rendre()
    await deposer(CSV, 'releve-juin.csv')
    await screen.findByRole('button', { name: 'Importer 1 ligne' })
    await deposer('', 'releve-juillet.csv')
    expect(await screen.findByText('Fichier vide ou illisible.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: BOUTON_D_IMPORT })).toBeNull()
    expect(lot()).toHaveLength(0)
  })

  // Ce qui ne s'importera pas se dit AVANT le clic : les opérations déjà au relevé et celles d'un exercice validé ; un fichier
  // dont rien n'entrerait n'offre pas l'import.
  it('dit avant le clic les opérations déjà au relevé et celles d’un exercice validé', async () => {
    reinitialiser()
    rendre(TRESORERIE, false, [2025])
    await deposer('Date;Libellé;Montant\n02/06/2025;PRLV SEPA FOURNISSEUR;-100,00\n05/06/2025;VIR CLIENT DUPONT;250,00\n'
      + '10/01/2026;VIR CLIENT MARTIN;300,00\n', 'releve.csv')
    // Trois opérations au fichier, une seule entrera : le bouton dit celle-là (il disait « Importer 3 lignes »).
    const bouton = await screen.findByRole('button', { name: 'Importer 1 ligne' })
    expect(screen.getByText(/^Ne s’importeront pas : 1 déjà au relevé, 1 datée d’un exercice validé \(au plus tard le 31\/12\/2025\)\. 1 ligne entrera\.$/)).toBeTruthy()
    expect(bouton.hasAttribute('disabled')).toBe(false)
  })

  // Le contrôle de solde que la base refuse n'était que journalisé : le bilan le dit, le relevé restant importé.
  it('le bilan dit le contrôle de solde que la base n’a pas gardé', async () => {
    reinitialiser()
    faux.lignes = []
    faux.ecritureDesControlesRefusee = true
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    rendre()
    await deposer('Date;Libellé;Montant\n01/06/2025;SOLDE AU 31/05/2025;1 000,00\n05/06/2025;VIR CLIENT MARTIN;250,00\n'
      + '30/06/2025;SOLDE AU 30/06/2025;1 250,00\n', 'releve-juin.csv')
    await act(async () => { (await screen.findByRole('button', { name: /Importer 1 ligne\b/ })).click() })
    await waitFor(() => expect(alertes).toHaveLength(1))
    expect(lot()).toHaveLength(1)
    expect(alertes[0]).toContain('Le contrôle de solde de ce relevé n’a pas pu être gardé (permission denied)')
    journal.mockRestore()
  })

  // Relecture adverse du 25/12/2026 : les contrôles du dossier illisibles, l'import d'un fichier qui en écrirait un sous son nom
  // ne part pas — l'upsert remplacerait peut-être celui d'un autre relevé du même nom, que rien n'aurait jugé.
  it('les contrôles du dossier illisibles : l’import d’un relevé contrôlé ne part pas, et le dit', async () => {
    reinitialiser()
    faux.lignes = []
    faux.controlesReleves = null
    vi.spyOn(console, 'error').mockImplementation(() => {})
    rendre()
    await deposer('Date;Libellé;Montant\n01/06/2025;SOLDE AU 31/05/2025;1 000,00\n05/06/2025;VIR CLIENT MARTIN;250,00\n'
      + '30/06/2025;SOLDE AU 30/06/2025;1 250,00\n', 'releve-juin.csv')
    const bouton = await screen.findByRole('button', { name: /Importer 1 ligne\b/ })
    expect(screen.getByText(/^Les relevés déjà importés n’ont pas été lus en entier/)).toBeTruthy()
    expect(bouton.hasAttribute('disabled')).toBe(true)
  })

  it('un relevé déjà importé en entier n’offre pas l’import, et le dit avant le clic', async () => {
    reinitialiser()
    faux.lignes = [
      ligneDeTest({ id: 'a', date: '2025-06-02', libelle: 'PRLV SEPA FOURNISSEUR', montant: -100 }),
      ligneDeTest({ id: 'b', date: '2025-06-05', libelle: 'VIR CLIENT DUPONT', montant: 250 }),
    ]
    rendre()
    await deposer(CSV, 'releve-juin.csv')
    // Rien n'entre : l'import n'écrirait rien, pas même un contrôle de solde ; le bouton le dit, grisé (il disait « Importer 2 lignes »).
    const bouton = await screen.findByRole('button', { name: 'Aucune ligne à importer' })
    expect(screen.getByText(/Ce relevé semble déjà importé/)).toBeTruthy()
    expect(bouton.hasAttribute('disabled')).toBe(true)
  })
})

// LE RELEVÉ IMPORTÉ EN OFX OU EN QIF (`lib/releveOfxQif.ts`) : reconnu au contenu, il saute la détection des colonnes, dit
// le format lu et le solde que la banque donne, et passe par le même aperçu signé et la même écriture qu'un CSV. Fichiers
// FICTIFS (code banque 99999).
describe('BanqueTab — l’import d’un relevé par compte bancaire (MCB2)', () => {
  const alertes: string[] = []
  beforeEach(() => {
    alertes.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
  })
  const CSV = 'Date;Libellé;Montant\n02/06/2025;PRLV SEPA FOURNISSEUR;-100,00\n05/06/2025;VIR CLIENT DUPONT;250,00\n'
  const PRINCIPAL = { id: 'cb-p', libelle: 'Compte principal', principal: true, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: null, clos_le: null }
  const SECOND = { id: 'cb-s', libelle: 'Compte pro bis', principal: false, fin_d_identifiant: null, compte: '512100', compte_propre_depuis: '2026-01-01', ouvert_le: null, clos_le: null }
  const lot = () => faux.insertions.filter((i) => i.table === 'lignes_bancaires')
  // Le relevé déjà en base est celui du compte principal.
  function avecComptes(...comptes: typeof faux.comptesBancaires) {
    reinitialiser()
    drapeauDesComptes.leve = true
    faux.comptesBancaires = comptes
    faux.lignes = faux.lignes.map((l) => ({ ...l, compte_bancaire_id: 'cb-p' }))
  }
  async function deposer(contenu = CSV, nom = 'releve-juin.csv') {
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([contenu], nom)] } }) })
    return screen.findByRole('button', { name: BOUTON_D_IMPORT })
  }
  const choisir = async (id: string) => {
    const liste = await screen.findByLabelText('Compte bancaire dont ce relevé est l’extrait')
    await act(async () => { fireEvent.change(liste, { target: { value: id } }) })
  }
  const OFX = 'OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\nENCODING:USASCII\r\nCHARSET:1252\r\n\r\n'
    + '<OFX><BANKMSGSRSV1><STMTTRNRS><TRNUID>0<STMTRS><CURDEF>EUR<BANKACCTFROM><BANKID>99999<BRANCHID>00001<ACCTID>00012345678'
    + '<ACCTTYPE>CHECKING</BANKACCTFROM><BANKTRANLIST>'
    + '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103<TRNAMT>-45.20<FITID>F1<NAME>CB PHARMACIE FICTIVE</STMTTRN>'
    + '<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261105<TRNAMT>250.00<FITID>F2<NAME>VIR PATIENT FICTIF</STMTTRN>'
    + '</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>'

  it('drapeau baissé : aucun compte lu ni écrit, comme avant MCB', async () => {
    reinitialiser()
    rendre()
    const bouton = await deposer()
    expect(screen.queryByLabelText('Compte bancaire dont ce relevé est l’extrait')).toBeNull()
    await act(async () => { bouton.click() })
    expect(lot()).toHaveLength(1)
    expect(Object.keys((lot()[0].valeur as unknown as Record<string, unknown>[])[0])).not.toContain('compte_bancaire_id')
  })

  it('un seul compte : pris sans rien demander, écrit sur chaque mouvement, et le dédoublonnage le lit', async () => {
    avecComptes(PRINCIPAL)
    rendre()
    const bouton = await deposer()
    expect(screen.queryByLabelText('Compte bancaire dont ce relevé est l’extrait')).toBeNull()
    await act(async () => { bouton.click() })
    expect(lot()[0].valeur).toEqual([expect.objectContaining({ libelle: 'VIR CLIENT DUPONT', compte_bancaire_id: 'cb-p' })])
    expect(alertes).toEqual([expect.stringContaining('1 déjà présente, ignorée')])
  })

  it('deux comptes : aucun par défaut, l’import grisé et dit ; choisi, le relevé de l’autre compte n’est plus un doublon', async () => {
    avecComptes(PRINCIPAL, SECOND)
    rendre()
    const bouton = await deposer()
    expect(screen.getByText(/Ce dossier tient 2 comptes bancaires : choisissez celui/)).toBeTruthy()
    expect(bouton.hasAttribute('disabled')).toBe(true)
    await act(async () => { bouton.click() })
    expect(lot()).toHaveLength(0)
    await choisir('cb-s')
    const actif = screen.getByRole('button', { name: /Importer 2 lignes/ })
    expect(actif.hasAttribute('disabled')).toBe(false)
    await act(async () => { actif.click() })
    // Le prélèvement du 02/06 est au relevé du compte principal : sous le second compte, il s'importe.
    expect(lot()[0].valeur).toEqual([
      expect.objectContaining({ libelle: 'PRLV SEPA FOURNISSEUR', compte_bancaire_id: 'cb-s' }),
      expect.objectContaining({ libelle: 'VIR CLIENT DUPONT', compte_bancaire_id: 'cb-s' }),
    ])
  })

  // Relecture adverse du 27/11/2026 : le compte choisi pour un relevé restait choisi pour le fichier suivant — importé,
  // le relevé d'après (celui de l'autre compte) entrait sous le même compte sans qu'on le choisisse, dédoublonné contre le
  // mauvais relevé, et un mouvement importé sous le mauvais compte ne se retire pas. Le choix vaut pour UN relevé.
  const JUILLET = 'Date;Libellé;Montant\n03/07/2025;PRLV SEPA ASSURANCE;-80,00\n09/07/2025;VIR CLIENT MARTIN;300,00\n'
  it('le compte choisi vaut pour un relevé : importé, le fichier suivant le redemande ; choisi avant le fichier, il le garde', async () => {
    avecComptes(PRINCIPAL, SECOND)
    rendre()
    await deposer()
    await choisir('cb-s')
    await act(async () => { screen.getByRole('button', { name: /Importer 2 lignes/ }).click() })
    expect(lot()).toHaveLength(1)
    const suivant = await deposer(JUILLET, 'releve-juillet.csv')
    expect((screen.getByLabelText('Compte bancaire dont ce relevé est l’extrait') as HTMLSelectElement).value).toBe('')
    expect(screen.getByText(/Ce dossier tient 2 comptes bancaires : choisissez celui/)).toBeTruthy()
    expect(suivant.hasAttribute('disabled')).toBe(true)
    await act(async () => { suivant.click() })
    expect(lot()).toHaveLength(1)

    // Choisi avant de déposer le fichier, le compte vaut pour ce fichier-là.
    avecComptes(PRINCIPAL, SECOND)
    cleanup()
    rendre()
    await choisir('cb-s')
    const garde = await deposer()
    expect((screen.getByLabelText('Compte bancaire dont ce relevé est l’extrait') as HTMLSelectElement).value).toBe('cb-s')
    expect(garde.hasAttribute('disabled')).toBe(false)
  })

  it('un autre fichier déposé à la place du premier redemande le compte', async () => {
    avecComptes(PRINCIPAL, SECOND)
    rendre()
    await deposer()
    await choisir('cb-s')
    const remplace = await deposer(JUILLET, 'releve-juillet.csv')
    expect((screen.getByLabelText('Compte bancaire dont ce relevé est l’extrait') as HTMLSelectElement).value).toBe('')
    expect(remplace.hasAttribute('disabled')).toBe(true)
  })

  it('le nom d’un relevé de l’autre compte se refuse avant le clic', async () => {
    avecComptes(PRINCIPAL, SECOND)
    faux.lignes = faux.lignes.map((l) => ({ ...l, source_fichier: 'releve-juin.csv' }))
    rendre()
    await deposer()
    await choisir('cb-s')
    expect(screen.getByText(/Le relevé « releve-juin\.csv » est déjà importé sous le compte « Compte principal »/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Importer 2 lignes/ }).hasAttribute('disabled')).toBe(true)
  })

  // Relecture adverse du 25/12/2026 : l'écran passait `controlesReleves ?? []` à `refusDuNomDuFichier` — les contrôles illisibles, le
  // nom du fichier n'était jugé que contre les mouvements, et un relevé sans contrôle à écrire restait importable sous un compte.
  it('les contrôles du dossier illisibles : l’import sous un compte ne part pas, et le dit', async () => {
    avecComptes(PRINCIPAL, SECOND)
    faux.controlesReleves = null
    vi.spyOn(console, 'error').mockImplementation(() => {})
    rendre()
    await deposer(CSV, 'releve-avril.csv')
    await choisir('cb-s')
    expect(screen.getByText(/^Les relevés déjà importés n’ont pas été lus en entier : l’import ne sait pas si le nom de ce fichier/)).toBeTruthy()
    const bouton = screen.getByRole('button', { name: BOUTON_D_IMPORT })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    await act(async () => { bouton.click() })
    expect(lot()).toHaveLength(0)
  })

  // LA RÉPÉTITION EN BASE (25/12/2026, outils/repetition/importsEnBase.mts) : le contrôle d'un relevé de mai, remplacé par celui de
  // juin sous le même nom de fichier, sans un mot ; une opération d'avant l'ouverture du compte, refusée par la base au clic seulement.
  it('le nom d’un autre relevé du dossier se refuse avant le clic : son contrôle serait remplacé', async () => {
    avecComptes(PRINCIPAL)
    faux.controlesReleves = [{
      id: 'k-mai', dossier_id: 'd1', compte_bancaire_id: 'cb-p', source_fichier: 'releve.csv', solde_initial: 800, solde_final: 1000,
      somme_mouvements: 200, ecart: 0, coherent: true, periode_debut: '2025-05-01', periode_fin: '2025-05-31', created_at: '2025-06-01T08:00:00Z',
      convention_du_solde: 'matin',
    } as ControleReleveBancaire]
    rendre()
    const csv = 'Date;Libellé;Débit;Crédit;Solde\n01/06/2025;SOLDE PRECEDENT;;;1 000,00\n03/06/2025;PRLV SEPA ASSURANCE;-100,00;;900,00\n'
      + '09/06/2025;VIR CLIENT MARTIN;;250,00;1 150,00\n'
    const bouton = await deposer(csv, 'releve.csv')
    expect(screen.getByText(/Un relevé est déjà importé sous le nom « releve\.csv », du 01\/05\/2025 au 31\/05\/2025 : son contrôle serait remplacé/)).toBeTruthy()
    expect(bouton.hasAttribute('disabled')).toBe(true)
    await act(async () => { bouton.click() })
    expect(lot()).toHaveLength(0)
    expect(faux.upserts.some((u) => u.table === 'controles_releves_bancaires')).toBe(false)
  })

  it('une opération datée hors de la période du compte se refuse avant le clic, et rien ne part', async () => {
    avecComptes({ ...PRINCIPAL, ouvert_le: '2025-06-06' })
    rendre()
    const bouton = await deposer()
    expect(screen.getByText(/Le compte « Compte principal » est tenu depuis le 06\/06\/2025 : 1 opération de ce fichier tombe hors de cette période \(le 05\/06\/2025\)/)).toBeTruthy()
    expect(bouton.hasAttribute('disabled')).toBe(true)
    await act(async () => { bouton.click() })
    expect(lot()).toHaveLength(0)
  })

  it('un OFX d’un autre compte se refuse ; le premier OFX d’un compte lui donne la fin de son identifiant', async () => {
    avecComptes({ ...PRINCIPAL, fin_d_identifiant: '5678' }, SECOND)
    faux.lignes = []
    rendre()
    await deposer(OFX, 'releve.ofx')
    await choisir('cb-s')
    expect(screen.getByText(/Ce relevé OFX est celui du compte « Compte principal »/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Importer 2 lignes/ }).hasAttribute('disabled')).toBe(true)

    avecComptes(PRINCIPAL)
    faux.lignes = []
    cleanup()
    rendre()
    const bouton = await deposer(OFX, 'releve.ofx')
    await act(async () => { bouton.click() })
    expect(lot()).toHaveLength(1)
    expect(faux.updatesComptes).toEqual([{ valeur: { fin_d_identifiant: '5678' }, filtres: ['id=cb-p', 'fin_d_identifiant is null'] }])
  })
})

describe('BanqueTab — un relevé OFX ou QIF', () => {
  const alertes: string[] = []
  beforeEach(() => {
    alertes.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
  })
  const ofx = (stmtrs: readonly string[]) => 'OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\nENCODING:USASCII\r\nCHARSET:1252\r\n\r\n'
    + `<OFX><BANKMSGSRSV1>${stmtrs.map((s) => `<STMTTRNRS><TRNUID>0${s}</STMTTRNRS>`).join('')}</BANKMSGSRSV1></OFX>`
  const stmtrs = (operations: string) => '<STMTRS><CURDEF>EUR<BANKACCTFROM><BANKID>99999<BRANCHID>00001<ACCTID>00012345678'
    + `<ACCTTYPE>CHECKING</BANKACCTFROM><BANKTRANLIST>${operations}</BANKTRANLIST>`
    + '<LEDGERBAL><BALAMT>1500.00<DTASOF>20261130</LEDGERBAL></STMTRS>'
  const operation = (type: string, date: string, montant: string, nom: string) =>
    `<STMTTRN><TRNTYPE>${type}<DTPOSTED>${date}<TRNAMT>${montant}<FITID>F${date}<NAME>${nom}</STMTTRN>`
  const OFX = ofx([stmtrs(operation('DEBIT', '20261103230000[-5:EST]', '-45.20', 'CB PHARMACIE FICTIVE')
    + operation('CREDIT', '20261105', '250.00', 'VIR PATIENT FICTIF'))])
  const lot = () => faux.insertions.filter((i) => i.table === 'lignes_bancaires')
  async function deposer(contenu: string, nom = 'releve.ofx') {
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([contenu], nom)] } }) })
  }

  it('dit le format lu, n’offre aucun réglage de colonnes, montre l’aperçu signé et importe les montants signés', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    expect(await screen.findByText(/en OFX \(« Money »\) ou en QIF \(« Quicken »\)/)).toBeTruthy()
    await deposer(OFX)
    const bouton = await screen.findByRole('button', { name: /Importer 2 lignes/ })
    expect(screen.getByText(/Fichier lu : OFX 1\.x \(SGML, « Money »\)/)).toBeTruthy()
    expect(document.getElementById('colDate')).toBeNull()
    expect(document.getElementById('colMontant')).toBeNull()
    const resume = screen.getByText(/2 opérations :/).textContent ?? ''
    expect(resume.replace(/\s/g, ' ')).toMatch(/1 débit pour -45,20 €, 1 crédit pour 250,00 € ; 1 ligne de solde/)
    expect(screen.getByText(/Solde comptable donné par la banque au 30\/11\/2026/)).toBeTruthy()
    expect(screen.getByText('Débit')).toBeTruthy()
    expect(screen.getByText('Solde, non importée')).toBeTruthy()

    await act(async () => { bouton.click() })
    expect(lot()).toHaveLength(1)
    // La date de la banque, jamais convertie de fuseau : le 3 novembre à 23 h à New York reste le 3 novembre.
    expect(lot()[0].valeur).toEqual([
      expect.objectContaining({ date: '2026-11-03', libelle: 'CB PHARMACIE FICTIVE', montant: -45.2, source_fichier: 'releve.ofx' }),
      expect.objectContaining({ date: '2026-11-05', libelle: 'VIR PATIENT FICTIF', montant: 250, source_fichier: 'releve.ofx' }),
    ])
    // Ni le numéro du compte, ni le code banque, ni le guichet dans ce qui s'écrit.
    expect(JSON.stringify(lot()[0].valeur)).not.toMatch(/99999|00001|00012345678/)
  })

  it('dit douteuse avant le clic l’opération dont le signe contredit le type, la fait confirmer, et ne la retourne pas', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    await deposer(ofx([stmtrs(operation('DEBIT', '20261103', '45.20', 'CB PHARMACIE FICTIVE')
      + operation('DEBIT', '20261104', '-12.00', 'CB BOULANGERIE FICTIVE'))]))
    const bouton = await screen.findByRole('button', { name: /Importer 2 lignes/ })
    expect(screen.getByText(/Une opération a un montant dont le signe contredit le type/)).toBeTruthy()
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await act(async () => { bouton.click() })
    expect(confirmation).toHaveBeenCalledWith(expect.stringMatching(/signe contredit le type[\s\S]*Importer quand même \?/))
    expect(lot()).toHaveLength(0)
    confirmation.mockReturnValue(true)
    await act(async () => { bouton.click() })
    expect(lot()[0].valeur).toEqual([expect.objectContaining({ montant: 45.2 }), expect.objectContaining({ montant: -12 })])
  })

  it('refuse un fichier qui porte deux comptes, sans aperçu ni bouton d’import', async () => {
    reinitialiser()
    rendre()
    await deposer(ofx([stmtrs(operation('DEBIT', '20261103', '-1.00', 'A')), stmtrs(operation('DEBIT', '20261104', '-2.00', 'B'))]))
    expect(await screen.findByText(/Fichier OFX 1\.x \(SGML, « Money »\) refusé : .*exportez un compte à la fois/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: BOUTON_D_IMPORT })).toBeNull()
  })

  it('lit un QIF, reconnu au contenu sous un nom de CSV', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    await deposer('!Type:Bank\r\nD03/11/2026\r\nT-45,20\r\nPCB PHARMACIE FICTIVE\r\n^\r\nD15/11/2026\r\nT250,00\r\nPVIR PATIENT FICTIF\r\n^\r\n', 'export.csv')
    const bouton = await screen.findByRole('button', { name: /Importer 2 lignes/ })
    expect(screen.getByText(/Fichier lu : QIF \(« Quicken »\)/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(lot()[0].valeur).toEqual([expect.objectContaining({ montant: -45.2 }), expect.objectContaining({ montant: 250 })])
  })
})

describe('BanqueTab — les lots de rapprochement sur une lecture partielle', () => {
  it('suspend « Tout rapprocher » quand la jumelle d’une pièce peut ne pas avoir été lue', async () => {
    // Deux dépôts du même document : lus ensemble, le plan refuse de trancher (test plus haut). Lus
    // à moitié, la seconde disparaît et la première paraît seule candidate.
    reinitialiser()
    faux.pieces = [
      pieceDeTest({ id: 'piece-1', nom_fichier: 'mai.pdf' }),
      pieceDeTest({ id: 'piece-2', nom_fichier: 'juin.pdf' }),
    ]
    faux.muet = { pieces: 1 }
    rendre()

    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/Rapprochement automatique suspendu/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(faux.updatesLignes).toHaveLength(0)
  })

  it('suspend la validation en lot, qui validerait la pièce sur cette fausse certitude', async () => {
    reinitialiser()
    faux.pieces = [
      pieceDeTest({ id: 'piece-1', nom_fichier: 'mai.pdf', statut: 'a_valider' }),
      pieceDeTest({ id: 'piece-2', nom_fichier: 'juin.pdf', statut: 'a_valider' }),
    ]
    faux.muet = { pieces: 1 }
    rendre()

    const bouton = await screen.findByRole('button', { name: 'Valider et rapprocher cette pièce' })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/Validation en lot suspendue/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(faux.updatesPieces).toHaveLength(0)
    expect(faux.updatesLignes).toHaveLength(0)
  })

  it('valide en lot, sur une lecture complète, la pièce qui n’a qu’un mouvement possible', async () => {
    // Le garde symétrique du précédent.
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = [pieceDeTest({ id: 'piece-1', statut: 'a_valider' })]
    rendre()

    const bouton = await screen.findByRole('button', { name: 'Valider et rapprocher cette pièce' })
    expect(screen.queryByText(/Validation en lot suspendue/)).toBeNull()
    await act(async () => { bouton.click() })
    await waitFor(() => expect(faux.updatesPieces).toEqual([expect.objectContaining({ statut: 'validee' })]))
  })
})

// « VALIDER ET RAPPROCHER » DEVANT UNE ÉCHÉANCE DE COTISATION (relecture adverse du 12/12/2026 ; `sousLesEcheancesEnFace`,
// lib/appariementBanque.ts). L'avis d'appel de l'Urssaf déposé en pièce passait pour certain, et le lot le validait et le
// rapprochait du prélèvement qu'une échéance de l'onglet Cotisations attendait aussi.
describe('BanqueTab — « Valider et rapprocher » devant une échéance de cotisation', () => {
  function preparer(cotisation: Partial<CotisationDeclaree> | null) {
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = [pieceDeTest({ id: 'avis', tiers: 'URSSAF', statut: 'a_valider' })]
    faux.lignes = [ligneDeTest({ libelle: 'PRLV SEPA URSSAF' })]
    faux.cotisations = cotisation === null ? [] : [{
      id: 'cot-1', dossier_id: 'dossier-de-test', echeance: '2025-06-05', montant_appele: 100, montant_verse: null,
      montant_csg_crds: 9.7, previsionnel: false, created_at: '2025-01-10T09:00:00Z', paiement_personnel_le: null, ...cotisation,
    }]
  }

  it('la paire passe « à trancher », sous sa raison, et le lot ne l’écrit pas', async () => {
    preparer({})
    rendre()
    const carte = (await screen.findByRole('heading', { name: /^À trancher par vous/ })).closest('.card') as HTMLElement
    expect(within(carte).getByText('une échéance de cotisation attend aussi ce mouvement')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Valider et rapprocher cette pièce' })).toBeNull()
    expect(faux.updatesPieces).toHaveLength(0)
  })

  it('sans échéance du même montant, la paire reste certaine', async () => {
    preparer({ montant_appele: 99 })
    rendre()
    expect(await screen.findByRole('button', { name: 'Valider et rapprocher cette pièce' })).toBeTruthy()
  })

  it('les échéances lues en partie suspendent le lot', async () => {
    preparer({ montant_appele: 99 })
    faux.muet = { cotisations_declarees: 0 }
    rendre()
    const bouton = await screen.findByRole('button', { name: 'Valider et rapprocher cette pièce' })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/Validation en lot suspendue/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(faux.updatesPieces).toHaveLength(0)
  })
})

// EN ENGAGEMENT (lib/engagement.ts), le rapprochement écrit le RÈGLEMENT de la facture et ne redate
// rien ; l'annuler retirez ce règlement-là. Le calcul est testé à part : ici, que l'écran passe le
// modèle du dossier aux deux fonctions.
describe('BanqueTab — en engagement', () => {
  it('rapprocher écrit le règlement du mouvement, 401 contre 512, sans redater la facture', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.ecritures = [{ id: 'e1', compte: '606100', ligne_bancaire_id: null }, { id: 'e2', compte: '401000', ligne_bancaire_id: null }]
    rendre(ENGAGEMENT)
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette pièce' }).click() })
    await waitFor(() => expect(within(volet()).getByText('Rapproché avec')).toBeTruthy())

    expect(faux.updatesEcritures).toEqual([])
    expect(faux.insertions).toContainEqual({
      table: 'ecritures_brouillon',
      valeur: [
        expect.objectContaining({ compte: '401000', sens: 'debit', montant: 100, date: '2025-06-02', ligne_bancaire_id: 'ligne-1' }),
        expect.objectContaining({ compte: '512000', sens: 'credit', montant: 100, date: '2025-06-02', ligne_bancaire_id: 'ligne-1' }),
      ],
    })
  })

  it('dit que l’écriture de RÈGLEMENT n’a pas pu être créée, pas une « contrepartie banque »', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.erreurInsertionEcritures = 'refus simulé'
    faux.ecritures = [{ id: 'e1', compte: '606100', ligne_bancaire_id: null }, { id: 'e2', compte: '401000', ligne_bancaire_id: null }]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre(ENGAGEMENT)
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette pièce' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(
      "Le rapprochement est enregistré, mais l'écriture de règlement n'a pas pu être créée : refus simulé",
    ))
  })

  it('et parle de contrepartie banque en trésorerie — le garde symétrique', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.erreurInsertionEcritures = 'refus simulé'
    faux.ecritures = [{ id: 'e1', compte: '606100', ligne_bancaire_id: null }]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre(TRESORERIE)
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette pièce' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(
      "Le rapprochement est enregistré, mais l'écriture de contrepartie banque n'a pas pu être créée : refus simulé",
    ))
  })

  // VALID-RAPP-Q3 (25/12/2026) : le mouvement d'un second compte au 512 propre (512100) — la contrepartie s'y écrit, et la base la
  // refusait (23514, la garde des lignes de pièce de PC4) avant la n° 76 (en production depuis le 25/12/2026, 336). Le refus, que
  // le faux rend ici, se dit en clair (lib/refusDeLaBanquePropre.ts), jamais « le plan de ce dossier tient le rôle « banque »… ».
  // Comptes FICTIFS.
  const SECOND_AU_512_PROPRE = [
    { id: 'cb-p', libelle: 'Compte principal', principal: true, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: null, clos_le: null },
    { id: 'cb-s', libelle: 'Compte pro bis', principal: false, fin_d_identifiant: null, compte: '512100', compte_propre_depuis: '2025-01-01', ouvert_le: null, clos_le: null },
  ]
  function surLeSecondCompte() {
    reinitialiser()
    faux.majImmediate = true
    drapeauDesComptes.leve = true
    faux.comptesBancaires = SECOND_AU_512_PROPRE
    faux.lignes = faux.lignes.map((l) => ({ ...l, compte_bancaire_id: 'cb-s' }))
    faux.ecritures = [{ id: 'e1', compte: '606100', ligne_bancaire_id: null }]
  }
  it('« Associer » sur le mouvement d’un second compte au 512 propre écrit la contrepartie à ce 512', async () => {
    surLeSecondCompte()
    rendre(TRESORERIE)
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette pièce' }).click() })
    await waitFor(() => expect(faux.insertions).toContainEqual({ table: 'ecritures_brouillon', valeur: expect.objectContaining({ compte: '512100', date: '2025-06-02' }) }))
  })

  it('et le refus de la base se dit en clair : le rapprochement enregistré, la ligne de banque qui attend une mise à jour', async () => {
    surLeSecondCompte()
    faux.erreurInsertionEcritures = {
      code: '23514',
      message: 'Une ligne de pièce au compte « 512100 » : sous cette racine, le plan de ce dossier tient le rôle « banque » au compte « 512000 ».',
    }
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre(TRESORERIE)
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette pièce' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(
      "Le rapprochement est enregistré, mais l'écriture de contrepartie banque n’a pas pu être créée : la base refuse une ligne de "
        + 'banque au compte « 512100 », le compte propre du compte bancaire qui a payé cette pièce : les comptes bancaires du dossier ont '
        + 'changé depuis la lecture de cette page (la date depuis laquelle un compte tient son propre compte du plan) ; rechargez la page.',
    ))
  })

  it('annuler le rapprochement retirez le règlement de ce mouvement, et ne redate rien', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.lignes = [ligneDeTest({ statut: 'rapprochee', piece_id: 'piece-1' })]
    rendre(ENGAGEMENT)
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Annuler le rapprochement' }).click() })
    await waitFor(() => expect(within(volet()).getByText('Non rapproché')).toBeTruthy())

    // Les lignes propres du mouvement seulement, jamais celles d'une vente facturée (R1, `retirerContrepartieBanque`).
    expect(faux.suppressionsEcritures).toEqual([['ligne_bancaire_id=ligne-1', 'facture_id is null', 'encaissement_id is null']])
    expect(faux.updatesEcritures).toEqual([])
  })
})

// LIGNE 26.6 : un mouvement qui n'aura jamais de facture — des frais bancaires, un encaissement de
// l'Assurance maladie — s'affecte à une catégorie. Ce que ce bloc garde et qu'aucun test de `src/lib`
// ne peut voir : que l'écran passe par la fonction SQL (jamais une mise à jour directe de la ligne,
// qui laisserait l'écriture derrière), avec l'écriture composée pour CE mouvement, au clic seulement,
// une seule fois, et qu'il dise avant le clic ce que la base refuserait.
function categorieDeTest(o: Partial<Categorie> = {}): Categorie {
  return {
    id: 'cat-frais', dossier_id: null, code: 'frais_bancaires', libelle: 'Frais bancaires', ordre: 70,
    compte_comptable: '627000', poste_2035: 'Frais financiers', ...o,
  }
}

describe('BanqueTab — affecter un mouvement sans justificatif à une catégorie', () => {
  const FRAIS = categorieDeTest()
  const RECETTES = categorieDeTest({
    id: 'cat-recettes', code: 'ventes_prestations', libelle: 'Ventes / prestations', ordre: 10,
    compte_comptable: '706000', poste_2035: 'Recettes',
  })
  const BILAN = categorieDeTest({ id: 'cat-bilan', code: 'exploitant', libelle: 'Exploitant', ordre: 90, compte_comptable: '108000', poste_2035: null })

  function preparer(ligne: Partial<LigneBancaire> = {}) {
    reinitialiser()
    faux.pieces = []
    faux.categories = [FRAIS, RECETTES, BILAN]
    faux.lignes = [ligneDeTest({ libelle: 'FRAIS TENUE DE COMPTE', montant: -8.5, ...ligne })]
  }
  const choisir = (id: string) => fireEvent.change(within(volet()).getByLabelText('Catégorie'), { target: { value: id } })
  async function voirLesRapproches() {
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
  }

  it('n’affecte qu’au clic sur « Affecter », par la base, et reste sur le mouvement', async () => {
    preparer()
    rendre()
    await ouvrir('FRAIS TENUE DE COMPTE')
    // Changer la liste n'écrit rien : sur une liste qui a le focus, les flèches du clavier la changent.
    choisir('cat-frais')
    expect(faux.rpcs).toEqual([])
    await act(async () => { within(volet()).getByRole('button', { name: 'Affecter' }).click() })

    await waitFor(() => expect(within(volet()).getByText('Affecté à « Frais bancaires »')).toBeTruthy())
    expect(faux.rpcs).toEqual([{
      nom: 'affecter_mouvement_bancaire',
      args: {
        p_ligne_bancaire_id: 'ligne-1',
        p_categorie_id: 'cat-frais',
        p_ecritures: [
          { compte: '627000', sens: 'debit', montant: 8.5, libelle: 'FRAIS TENUE DE COMPTE' },
          { compte: '512000', sens: 'credit', montant: 8.5, libelle: 'FRAIS TENUE DE COMPTE' },
        ],
        p_taux_tva: null,
      },
    }])
    // Jamais une mise à jour directe de la ligne : l'affectation et son écriture partent ensemble.
    expect(faux.updatesLignes).toEqual([])
    expect(within(volet()).getByRole('button', { name: 'Annuler l’affectation' })).toBeTruthy()
  })

  it('écrit un encaissement en recette sur un dossier exonéré : la banque au débit, le produit au crédit', async () => {
    preparer({ libelle: 'VIR CPAM', montant: 250 })
    rendre()
    await ouvrir('VIR CPAM')
    choisir('cat-recettes')
    await act(async () => { within(volet()).getByRole('button', { name: 'Affecter' }).click() })
    expect(faux.rpcs[0].args.p_ecritures).toEqual([
      { compte: '706000', sens: 'credit', montant: 250, libelle: 'Crédit du relevé du 02/06/2025' },
      { compte: '512000', sens: 'debit', montant: 250, libelle: 'Crédit du relevé du 02/06/2025' },
    ])
  })

  const choisirTaux = (taux: string) => fireEvent.change(within(volet()).getByLabelText('Taux de TVA de cette recette'), { target: { value: taux } })

  it('sur un dossier assujetti, une recette demande son taux — rien n’est deviné — et s’écrit au hors taxe avec sa TVA', async () => {
    preparer({ libelle: 'VIR CPAM', montant: 120 })
    rendre(TRESORERIE, true)
    await ouvrir('VIR CPAM')
    choisir('cat-recettes')
    // Le taux manque : le bouton attend, et la fiche pose la question — sans crier à l'erreur.
    expect((within(volet()).getByLabelText('Taux de TVA de cette recette') as HTMLSelectElement).value).toBe('')
    expect(within(volet()).getByText(/le relevé ne dit pas celle d’une recette : choisissez son taux/)).toBeTruthy()
    expect(within(volet()).getByRole('button', { name: 'Affecter' }).hasAttribute('disabled')).toBe(true)
    expect(within(volet()).queryByText(/porte son taux/)).toBeNull()
    expect(faux.rpcs).toEqual([])

    choisirTaux('20')
    expect(within(volet()).getByText(/Recette au hors taxe : 100,00.*TVA collectée \(445710\) : 20,00/)).toBeTruthy()
    await act(async () => { within(volet()).getByRole('button', { name: 'Affecter' }).click() })
    expect(faux.rpcs).toEqual([{
      nom: 'affecter_mouvement_bancaire',
      args: {
        p_ligne_bancaire_id: 'ligne-1',
        p_categorie_id: 'cat-recettes',
        p_ecritures: [
          { compte: '706000', sens: 'credit', montant: 100, libelle: 'Crédit du relevé du 02/06/2025' },
          { compte: '445710', sens: 'credit', montant: 20, libelle: 'Crédit du relevé du 02/06/2025' },
          { compte: '512000', sens: 'debit', montant: 120, libelle: 'Crédit du relevé du 02/06/2025' },
        ],
        p_taux_tva: 20,
      },
    }])
    // Le taux affecté se lit ensuite sur le mouvement.
    await waitFor(() => expect(within(volet()).getByText(/Compte 706000 · Recettes · TVA 20 %/)).toBeTruthy())
  })

  it('une recette exonérée d’un dossier assujetti s’écrit entière, sans ligne de TVA, au taux zéro', async () => {
    preparer({ libelle: 'VIR CPAM', montant: 250 })
    rendre(TRESORERIE, true)
    await ouvrir('VIR CPAM')
    choisir('cat-recettes')
    choisirTaux('0')
    expect(within(volet()).getByText(/Sans TVA : la recette entière, en E2 de la CA3/)).toBeTruthy()
    await act(async () => { within(volet()).getByRole('button', { name: 'Affecter' }).click() })
    expect(faux.rpcs[0].args).toEqual({
      p_ligne_bancaire_id: 'ligne-1',
      p_categorie_id: 'cat-recettes',
      p_ecritures: [
        { compte: '706000', sens: 'credit', montant: 250, libelle: 'Crédit du relevé du 02/06/2025' },
        { compte: '512000', sens: 'debit', montant: 250, libelle: 'Crédit du relevé du 02/06/2025' },
      ],
      p_taux_tva: 0,
    })
  })

  it('une dépense du même dossier ne demande aucun taux, et n’emporte pas celui choisi pour une recette', async () => {
    preparer({ libelle: 'VIR CPAM', montant: 250 })
    rendre(TRESORERIE, true)
    await ouvrir('VIR CPAM')
    choisir('cat-recettes')
    choisirTaux('20')
    // Une dépense : pas de TVA déductible sans facture, donc pas de taux — et pas celui resté de la recette.
    choisir('cat-frais')
    expect(within(volet()).queryByLabelText('Taux de TVA de cette recette')).toBeNull()
    await act(async () => { within(volet()).getByRole('button', { name: 'Affecter' }).click() })
    expect(faux.rpcs[0].args.p_taux_tva).toBeNull()
    expect((faux.rpcs[0].args.p_ecritures as { compte: string }[]).map((l) => l.compte)).toEqual(['627000', '512000'])
  })

  it('sur un dossier exonéré, aucune recette ne demande de taux', async () => {
    preparer({ libelle: 'VIR CPAM', montant: 250 })
    rendre()
    await ouvrir('VIR CPAM')
    choisir('cat-recettes')
    expect(within(volet()).queryByLabelText('Taux de TVA de cette recette')).toBeNull()
    expect(within(volet()).getByRole('button', { name: 'Affecter' }).hasAttribute('disabled')).toBe(false)
  })

  it('nomme un encaissement rangé sur une dépense, sans le refuser — c’est un remboursement', async () => {
    preparer({ libelle: 'VIR CPAM', montant: 250 })
    rendre()
    await ouvrir('VIR CPAM')
    choisir('cat-frais')
    expect(within(volet()).getByText(/C’est un encaissement, et cette catégorie est une dépense/)).toBeTruthy()
    expect(within(volet()).getByRole('button', { name: 'Affecter' }).hasAttribute('disabled')).toBe(false)
    // Le garde symétrique : rangé en recette, il n'y a rien à dire.
    choisir('cat-recettes')
    expect(within(volet()).queryByText(/C’est un encaissement/)).toBeNull()
  })

  it('ne propose que les comptes de charge et de produit, les dépenses d’abord pour un paiement', async () => {
    preparer()
    rendre()
    await ouvrir('FRAIS TENUE DE COMPTE')
    const options = within(within(volet()).getByLabelText('Catégorie')).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['— Choisir —', 'Frais bancaires (627000)', 'Ventes / prestations (706000)'])
  })

  it('n’affecte qu’une fois, même sur trois clics rapprochés', async () => {
    preparer()
    rendre()
    await ouvrir('FRAIS TENUE DE COMPTE')
    choisir('cat-frais')
    const bouton = within(volet()).getByRole('button', { name: 'Affecter' })
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(faux.rpcs).toHaveLength(1)
  })

  it('dit une affectation que la base refuse, et le mouvement reste à traiter', async () => {
    preparer()
    faux.erreurRpc = 'refus simulé'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir('FRAIS TENUE DE COMPTE')
    choisir('cat-frais')
    await act(async () => { within(volet()).getByRole('button', { name: 'Affecter' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/L'affectation n'a pas pu être enregistrée : refus simulé/)))
    expect(within(volet()).getByText('Non rapproché')).toBeTruthy()
  })

  it('la liste dit « Affecté » et la catégorie, jamais un « Rapproché » nu ni « sans justificatif »', async () => {
    preparer({ statut: 'rapprochee', categorie_id: 'cat-frais' })
    rendre()
    await voirLesRapproches()
    expect(await screen.findByText('Affecté — Frais bancaires')).toBeTruthy()
    expect(screen.queryByText('Rapproché')).toBeNull()
    expect(screen.queryByText('Rapproché sans justificatif')).toBeNull()
  })

  it('annule l’affectation par la base, jamais par une remise à « à traiter »', async () => {
    preparer({ statut: 'rapprochee', categorie_id: 'cat-frais' })
    rendre()
    await voirLesRapproches()
    await ouvrir('FRAIS TENUE DE COMPTE')
    expect(within(volet()).getByText('Affecté à « Frais bancaires »')).toBeTruthy()
    // Pas « Rapproché avec » : sa preuve est le relevé, pas une pièce.
    expect(within(volet()).queryByText('Rapproché avec')).toBeNull()
    await act(async () => { within(volet()).getByRole('button', { name: 'Annuler l’affectation' }).click() })
    await waitFor(() => expect(within(volet()).getByText('Non rapproché')).toBeTruthy())
    expect(faux.rpcs).toEqual([{ nom: 'retirer_affectation_mouvement_bancaire', args: { p_ligne_bancaire_id: 'ligne-1' } }])
    expect(faux.updatesLignes).toEqual([])
  })

  it('dit une annulation que la base refuse, et le mouvement reste affecté', async () => {
    preparer({ statut: 'rapprochee', categorie_id: 'cat-frais' })
    faux.erreurRpc = 'refus simulé'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await voirLesRapproches()
    await ouvrir('FRAIS TENUE DE COMPTE')
    await act(async () => { within(volet()).getByRole('button', { name: 'Annuler l’affectation' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/L'affectation n'a pas pu être annulée : refus simulé/)))
    expect(within(volet()).getByText('Affecté à « Frais bancaires »')).toBeTruthy()
    expect(within(volet()).getByRole('button', { name: 'Annuler l’affectation' }).hasAttribute('disabled')).toBe(false)
  })

  // LE VERROU EST PARTAGÉ AVEC LES LOTS, et le bouton le montre : sans cela il resterait cliquable
  // pendant « Tout rapprocher », et le clic, refusé par le verrou, ne ferait visiblement rien.
  it('« Tout rapprocher » en cours retient aussi l’affectation', async () => {
    preparer()
    faux.pieces = [pieceDeTest()]
    faux.lignes = [ligneDeTest(), ligneDeTest({ id: 'ligne-2', libelle: 'FRAIS TENUE DE COMPTE', montant: -8.5 })]
    rendre()
    await ouvrir('FRAIS TENUE DE COMPTE')
    choisir('cat-frais')
    const affecter = within(volet()).getByRole('button', { name: 'Affecter' })
    expect(affecter.hasAttribute('disabled')).toBe(false)
    await act(async () => { screen.getByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ }).click() })
    expect(affecter.hasAttribute('disabled')).toBe(true)
    await act(async () => { affecter.click() })
    expect(faux.rpcs).toEqual([])
  })

  // Le compte d'une catégorie se change dans Écritures, après coup : un mouvement affecté quand elle
  // portait un compte de charge ne compte plus dans aucun total si elle porte maintenant un compte de
  // bilan, et c'est sur ce mouvement que l'opérateur doit l'apprendre.
  it('dit, sur un mouvement affecté, un compte qui n’est plus de charge ni de produit', async () => {
    preparer({ statut: 'rapprochee', categorie_id: 'cat-frais' })
    rendre()
    await voirLesRapproches()
    await ouvrir('FRAIS TENUE DE COMPTE')
    // Le garde symétrique : affecté à une catégorie de charge, il n'y a rien à en dire.
    expect(within(volet()).queryByText(/n’est plus un compte de charge ou de produit/)).toBeNull()
    cleanup()

    preparer({ statut: 'rapprochee', categorie_id: 'cat-bilan' })
    rendre()
    await voirLesRapproches()
    await ouvrir('FRAIS TENUE DE COMPTE')
    expect(within(volet()).getByText(/Le compte de cette catégorie n’est plus un compte de charge ou de produit/)).toBeTruthy()
  })

  it('la liste montre « TVA à choisir » sur une recette affectée sans taux d’un dossier assujetti, et le taux des autres', async () => {
    const ligne = () => screen.getAllByText('VIR CPAM').find((e) => e.closest('tr')?.classList.contains('clickable'))!.closest('tr')!
    preparer({ libelle: 'VIR CPAM', montant: 120, statut: 'rapprochee', categorie_id: 'cat-recettes' })
    rendre(TRESORERIE, true)
    await voirLesRapproches()
    await waitFor(() => expect(ligne().textContent).toMatch(/TVA à choisir/))
    // La fiche dit quoi faire, et propose de choisir le taux.
    await ouvrir('VIR CPAM')
    expect(within(volet()).getByText(/cette recette n’a pas de taux : sa TVA n’est dans aucune/)).toBeTruthy()
    expect((within(volet()).getByLabelText('Taux de TVA de cette recette') as HTMLSelectElement).value).toBe('')
    cleanup()

    // Le garde symétrique : avec son taux, la pastille le dit et rien n'est à choisir.
    preparer({ libelle: 'VIR CPAM', montant: 120, statut: 'rapprochee', categorie_id: 'cat-recettes', taux_tva: 20 })
    rendre(TRESORERIE, true)
    await voirLesRapproches()
    await waitFor(() => expect(ligne().textContent).toMatch(/Affecté — Ventes \/ prestations · TVA 20\u00a0%/))
    expect(ligne().textContent).not.toMatch(/TVA à choisir/)
    await ouvrir('VIR CPAM')
    expect((within(volet()).getByLabelText('Taux de TVA de cette recette') as HTMLSelectElement).value).toBe('20')
    cleanup()

    // Un dossier qui a cessé d'être assujetti : le taux gardé ne se montre plus, et rien n'est à choisir.
    preparer({ libelle: 'VIR CPAM', montant: 120, statut: 'rapprochee', categorie_id: 'cat-recettes', taux_tva: 20 })
    rendre()
    await voirLesRapproches()
    await waitFor(() => expect(ligne().textContent).toMatch(/Affecté — Ventes \/ prestations/))
    expect(ligne().textContent).not.toMatch(/TVA/)
    await ouvrir('VIR CPAM')
    expect(within(volet()).queryByText(/TVA 20 %/)).toBeNull()
  })

  it('dit qu’aucune catégorie n’a de compte de charge ou de produit, au lieu d’une liste vide', async () => {
    preparer()
    faux.categories = [BILAN]
    rendre()
    await ouvrir('FRAIS TENUE DE COMPTE')
    expect(within(volet()).getByText(/Aucune catégorie de ce dossier n’a de compte de charge ou de produit/)).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: 'Affecter' })).toBeNull()
  })

  it('dit des catégories lues en partie, sans quoi la liste de choix manquerait d’une catégorie en silence', async () => {
    preparer()
    faux.muet = { categories: 1 }
    rendre()
    expect(await screen.findByText(/Les catégories n'ont pas pu être lues en entier/)).toBeTruthy()
    // Le garde symétrique : lues en entier, rien à dire.
    cleanup()
    preparer()
    rendre()
    await screen.findAllByText('FRAIS TENUE DE COMPTE')
    expect(screen.queryByText(/Les catégories n'ont pas pu être lues/)).toBeNull()
  })

  it('dit, sur un mouvement affecté, ce que la 2035 ne comptera pas', async () => {
    preparer({ statut: 'rapprochee', categorie_id: 'cat-divers' })
    faux.categories = [...faux.categories, categorieDeTest({ id: 'cat-divers', code: 'divers', libelle: 'Divers', compte_comptable: '628000', poste_2035: null })]
    rendre()
    await voirLesRapproches()
    await ouvrir('FRAIS TENUE DE COMPTE')
    expect(within(volet()).getByText(/Cette catégorie n’a pas de poste 2035/)).toBeTruthy()
    // Réaffecter part de la catégorie en place : sans rien changer, il réécrit l'écriture.
    expect((within(volet()).getByLabelText('Catégorie') as HTMLSelectElement).value).toBe('cat-divers')
  })
})

function regleDeTest(o: Partial<RegleAffectationBancaire> = {}): RegleAffectationBancaire {
  return {
    id: 'regle-1', dossier_id: 'dossier-de-test', motif: 'cpam', sens: 'encaissement', categorie_id: 'cat-recettes',
    taux_tva: null, created_at: '2025-07-01T09:00:00Z', ...o,
  }
}

// LES RÈGLES PROPOSENT, LE CLIC ÉCRIT (lib/reglesAffectation.ts). Ce qu'aucun test de `src/lib` ne peut
// voir : que le lot parte sur le clic et pas avant, par la fonction SQL et pas autrement, UNE fois
// sous trois clics, qu'il se suspende sur une lecture partielle, qu'il laisse de côté un mouvement
// dont la pièce est au dossier — et qu'une règle retenue depuis la fiche parte APRÈS l'affectation.
describe('BanqueTab — les règles d’affectation et le lot', () => {
  const FRAIS = categorieDeTest()
  const RECETTES = categorieDeTest({
    id: 'cat-recettes', code: 'ventes_prestations', libelle: 'Ventes / prestations', ordre: 10,
    compte_comptable: '706000', poste_2035: 'Recettes',
  })
  const ASSURANCE = categorieDeTest({ id: 'cat-assurance', code: 'assurance', libelle: 'Assurance', ordre: 30, compte_comptable: '616100', poste_2035: "Primes d'assurance" })

  function preparer() {
    reinitialiser()
    faux.pieces = []
    faux.categories = [FRAIS, RECETTES, ASSURANCE]
    faux.lignes = [
      ligneDeTest({ id: 'l-cpam-1', libelle: 'VIR CPAM 13 SOINS', montant: 250, date: '2025-06-03' }),
      ligneDeTest({ id: 'l-cpam-2', libelle: 'VIR CPAM 13 SOINS', montant: 180, date: '2025-06-10' }),
      ligneDeTest({ id: 'l-frais', libelle: 'FRAIS TENUE DE COMPTE', montant: -8.5, date: '2025-06-05' }),
      ligneDeTest({ id: 'l-swiss-1', libelle: 'PRLV SEPA SWISSLIFE', montant: -60, date: '2025-06-07' }),
      ligneDeTest({ id: 'l-swiss-2', libelle: 'PRLV SEPA SWISSLIFE', montant: -60, date: '2025-07-07' }),
    ]
    faux.reglesAffectation = [
      regleDeTest(),
      regleDeTest({ id: 'regle-2', motif: 'frais', sens: 'decaissement', categorie_id: 'cat-frais' }),
    ]
  }
  const envoisDuLot = () => faux.rpcs.filter((r) => r.nom === 'affecter_mouvements_bancaires')
  const choisir = (id: string) => fireEvent.change(within(volet()).getByLabelText('Catégorie'), { target: { value: id } })

  it('propose ce que les règles reconnaissent, et ne l’écrit qu’au clic, en un envoi', async () => {
    preparer()
    rendre()
    expect(await screen.findByText('Affectations proposées par vos règles (3)')).toBeTruthy()
    expect(screen.getByText(/2 mouvements,/).closest('li')?.textContent).toMatch(/^Ventes \/ prestations \(706000\) : 2 mouvements, 430,00/)
    expect(screen.getByText(/1 mouvement,/).closest('li')?.textContent).toMatch(/^Frais bancaires \(627000\) : 1 mouvement, -8,50/)
    // Rien n'est écrit au chargement : la règle propose, elle n'écrit pas.
    expect(faux.rpcs).toEqual([])

    await act(async () => { screen.getByRole('button', { name: 'Affecter les 3' }).click() })

    expect(envoisDuLot()).toEqual([{
      nom: 'affecter_mouvements_bancaires',
      args: {
        p_affectations: [
          { ligne_bancaire_id: 'l-cpam-1', categorie_id: 'cat-recettes', taux_tva: null, ecritures: [
            { compte: '706000', sens: 'credit', montant: 250, libelle: 'Crédit du relevé du 03/06/2025' },
            { compte: '512000', sens: 'debit', montant: 250, libelle: 'Crédit du relevé du 03/06/2025' },
          ] },
          { ligne_bancaire_id: 'l-cpam-2', categorie_id: 'cat-recettes', taux_tva: null, ecritures: [
            { compte: '706000', sens: 'credit', montant: 180, libelle: 'Crédit du relevé du 10/06/2025' },
            { compte: '512000', sens: 'debit', montant: 180, libelle: 'Crédit du relevé du 10/06/2025' },
          ] },
          { ligne_bancaire_id: 'l-frais', categorie_id: 'cat-frais', taux_tva: null, ecritures: [
            { compte: '627000', sens: 'debit', montant: 8.5, libelle: 'FRAIS TENUE DE COMPTE' },
            { compte: '512000', sens: 'credit', montant: 8.5, libelle: 'FRAIS TENUE DE COMPTE' },
          ] },
        ],
      },
    }])
    // Le relevé relu, plus rien n'est proposé : la carte disparaît.
    await waitFor(() => expect(screen.queryByText(/Affectations proposées par vos règles/)).toBeNull())
    expect(faux.updatesLignes).toEqual([])
  })

  it('sur un dossier assujetti, une règle de recette porte son taux : le lot l’écrit au hors taxe, sa TVA à côté', async () => {
    preparer()
    faux.reglesAffectation = [
      regleDeTest({ taux_tva: 20 }),
      regleDeTest({ id: 'regle-2', motif: 'frais', sens: 'decaissement', categorie_id: 'cat-frais' }),
    ]
    rendre(TRESORERIE, true)
    expect(await screen.findByText('Affectations proposées par vos règles (3)')).toBeTruthy()
    // Le taux de la règle se lit sur chaque recette proposée, pas sur la dépense.
    expect(screen.getAllByText('Ventes / prestations (TVA 20 %)')).toHaveLength(2)
    expect(screen.getAllByText('Frais bancaires').some((e) => e.tagName === 'TD')).toBe(true)

    await act(async () => { screen.getByRole('button', { name: 'Affecter les 3' }).click() })
    const envoi = envoisDuLot()[0].args.p_affectations as { ligne_bancaire_id: string; taux_tva: number | null; ecritures: unknown }[]
    expect(envoi.find((a) => a.ligne_bancaire_id === 'l-cpam-1')).toEqual({
      ligne_bancaire_id: 'l-cpam-1', categorie_id: 'cat-recettes', taux_tva: 20, ecritures: [
        { compte: '706000', sens: 'credit', montant: 208.33, libelle: 'Crédit du relevé du 03/06/2025' },
        { compte: '445710', sens: 'credit', montant: 41.67, libelle: 'Crédit du relevé du 03/06/2025' },
        { compte: '512000', sens: 'debit', montant: 250, libelle: 'Crédit du relevé du 03/06/2025' },
      ],
    })
    expect(envoi.find((a) => a.ligne_bancaire_id === 'l-frais')?.taux_tva).toBeNull()
  })

  it('sur un dossier assujetti, une règle de recette SANS taux ne propose rien : le lot dirait une TVA qu’on ne connaît pas', async () => {
    preparer()
    rendre(TRESORERIE, true)
    expect(await screen.findByText('Affectations proposées par vos règles (1)')).toBeTruthy()
    expect(screen.getByText(/2 mouvements que l'affectation refuserait/)).toBeTruthy()
    expect(screen.getAllByText(/cette règle n’en dit pas/)).toHaveLength(2)
    await act(async () => { screen.getByRole('button', { name: 'Affecter ce mouvement' }).click() })
    expect((envoisDuLot()[0].args.p_affectations as { ligne_bancaire_id: string }[]).map((a) => a.ligne_bancaire_id)).toEqual(['l-frais'])
  })

  it('la fiche présélectionne le taux de la règle, et la règle retenue garde le taux choisi', async () => {
    preparer()
    faux.reglesAffectation = [regleDeTest({ taux_tva: 20 })]
    rendre(TRESORERIE, true)
    await ouvrir('VIR CPAM 13 SOINS')
    expect((within(volet()).getByLabelText('Catégorie') as HTMLSelectElement).value).toBe('cat-recettes')
    expect((within(volet()).getByLabelText('Taux de TVA de cette recette') as HTMLSelectElement).value).toBe('20')
    expect(within(volet()).getByText(/dans cette catégorie\s*, à 20 %/)).toBeTruthy()
    // L'opérateur corrigez le taux et retient la règle : elle garde celui qu'il a choisi.
    fireEvent.change(within(volet()).getByLabelText('Taux de TVA de cette recette'), { target: { value: '10' } })
    await act(async () => { within(volet()).getByRole('checkbox').click() })
    await act(async () => { within(volet()).getByRole('button', { name: 'Affecter' }).click() })
    expect(faux.rpcs[0].args.p_taux_tva).toBe(10)
    expect(faux.upserts).toHaveLength(1)
    expect(faux.upserts[0].valeur).toMatchObject({ sens: 'encaissement', categorie_id: 'cat-recettes', taux_tva: 10 })
  })

  it('la liste signale un mouvement qu’une règle propose', async () => {
    preparer()
    rendre()
    const ligne = (await screen.findAllByText('FRAIS TENUE DE COMPTE')).find((e) => e.closest('tr')?.classList.contains('clickable'))
    expect(ligne?.closest('tr')?.textContent).toMatch(/Non rapproché · suggestion/)
    // Le garde symétrique : un mouvement qu'aucune règle ne reconnaît reste sans suggestion.
    const autre = (await screen.findAllByText('PRLV SEPA SWISSLIFE')).find((e) => e.closest('tr')?.classList.contains('clickable'))
    expect(autre?.closest('tr')?.textContent).not.toMatch(/suggestion/)
  })

  it('écarte du lot un mouvement dont la pièce est au dossier, et le dit', async () => {
    preparer()
    faux.pieces = [pieceDeTest({ id: 'p-cpam', tiers: null, type_piece: 'vente', montant_ttc: 250, date_piece: '2025-06-01', statut: 'a_valider' })]
    rendre()
    expect(await screen.findByText('Affectations proposées par vos règles (2)')).toBeTruthy()
    expect(screen.getByText(/1 mouvement à rapprocher plutôt qu'affecter/)).toBeTruthy()
    expect(screen.getByText(/Une pièce du même montant attend un rapprochement/)).toBeTruthy()
    // Un seul mouvement : la phrase s'accorde, et il s'ouvre d'ici (relecture au navigateur du 18/12/2026).
    expect(screen.getByText(/^Une règle le reconnaît, mais son justificatif est peut-être au dossier : affecté, il compterait dans la 2035 à côté de sa pièce\. Ouvrez-le pour le rapprocher\.$/)).toBeTruthy()
    const aRapprocher = screen.getByText(/Une pièce du même montant attend un rapprochement/).closest('li') as HTMLElement
    await act(async () => { within(aRapprocher).getByRole('button', { name: 'Ouvrir' }).click() })
    const libelle = (aRapprocher.textContent ?? '').split(' — ')[1]
    await waitFor(() => expect(volet().textContent).toContain(libelle))

    await act(async () => { screen.getByRole('button', { name: 'Affecter les 2' }).click() })
    const envoyes = (envoisDuLot()[0].args.p_affectations as { ligne_bancaire_id: string }[]).map((a) => a.ligne_bancaire_id)
    expect(envoyes).toEqual(['l-cpam-2', 'l-frais'])
  })

  // LE SOLDE D'UNE PIÈCE PAYÉE EN PARTIE (ligne 26) : rapprochée de son acompte, la pièce échappait au contrôle du
  // justificatif, et une règle au nom du fournisseur aurait affecté le solde — la dépense comptée une seconde fois.
  it('écarte du lot le solde d’une pièce payée en partie, et le dit', async () => {
    preparer()
    faux.reglesAffectation = [...faux.reglesAffectation, regleDeTest({ id: 'regle-3', motif: 'swisslife', sens: 'decaissement', categorie_id: 'cat-assurance' })]
    faux.pieces = [pieceDeTest({ id: 'p-swiss', tiers: 'Swisslife', montant_ttc: 120, date_piece: '2025-06-01' })]
    faux.lignes = faux.lignes.map((l) => (l.id === 'l-swiss-1' ? { ...l, statut: 'rapprochee' as const, piece_id: 'p-swiss' } : l))
    rendre()
    expect(await screen.findByText('Affectations proposées par vos règles (3)')).toBeTruthy()
    expect(screen.getByText(/1 mouvement à rapprocher plutôt qu'affecter/)).toBeTruthy()
    expect(screen.getByText(/Une pièce payée en partie attend son solde/)).toBeTruthy()
  })

  it('suspend le lot sur une lecture partielle des règles, et le dit', async () => {
    preparer()
    faux.muet = { regles_affectation_bancaire: 1 }
    rendre()
    expect(await screen.findByText(/Les règles d’affectation n'ont pas pu être lues en entier/)).toBeTruthy()
    expect(screen.getByText(/Affectation en lot suspendue/)).toBeTruthy()
    const bouton = screen.getByRole('button', { name: /^Affecter les / })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    await act(async () => { bouton.click() })
    expect(envoisDuLot()).toEqual([])
  })

  it('suspend aussi le lot sur une lecture partielle des pièces — un justificatif non lu ne s’écarte pas', async () => {
    preparer()
    faux.pieces = [pieceDeTest({ id: 'p-cpam', tiers: null, type_piece: 'vente', montant_ttc: 250, date_piece: '2025-06-01' })]
    faux.muet = { pieces: 0 }
    rendre()
    expect(await screen.findByText(/Affectation en lot suspendue/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Affecter les / }).hasAttribute('disabled')).toBe(true)
  })

  it('suspend aussi le lot sur une lecture partielle des catégories — une règle y viserait une catégorie non lue', async () => {
    preparer()
    faux.muet = { categories: 2 }
    rendre()
    expect(await screen.findByText(/Affectation en lot suspendue/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Affecter les / }).hasAttribute('disabled')).toBe(true)
  })

  it('suspend aussi le lot sur un relevé lu en partie', async () => {
    preparer()
    faux.muet = { lignes_bancaires: 4 }
    rendre()
    expect(await screen.findByText(/Affectation en lot suspendue/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Affecter les / }).hasAttribute('disabled')).toBe(true)
  })

  it('suspend aussi le lot sur des échéances de cotisation lues en partie — une échéance non lue ne s’écarte pas', async () => {
    preparer()
    faux.cotisations = [{
      id: 'cot-1', dossier_id: 'dossier-de-test', echeance: '2025-06-05', montant_appele: 90, montant_verse: null,
      montant_csg_crds: null, previsionnel: false, created_at: '2025-01-10T09:00:00Z', paiement_personnel_le: null,
    }]
    faux.muet = { cotisations_declarees: 0 }
    rendre()
    expect(await screen.findByText(/Affectation en lot suspendue/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Affecter les / }).hasAttribute('disabled')).toBe(true)
  })

  // Relecture adverse du 12/12/2026 : lues en partie, les parts des virements groupés vident les restes à régler
  // (`restesARegler`), et le lot ne voyait plus « une pièce payée en partie attend son solde » — le solde affecté en lot, la
  // dépense comptait deux fois. Les paiements par la caisse vident les mêmes restes ; ils suspendent le lot de même.
  it('suspend aussi le lot sur des parts de virements groupés lues en partie — le solde d’une pièce payée en partie ne s’y voit plus', async () => {
    preparer()
    faux.reglements = [{ id: 'g1', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'ailleurs', piece_id: 'piece-autre', montant: -10, created_at: '2025-06-02T10:00:00Z' }]
    faux.muet = { reglements_groupes: 0 }
    rendre()
    expect(await screen.findByText(/Affectation en lot suspendue/)).toBeTruthy()
    const bouton = screen.getByRole('button', { name: /^Affecter les / })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    await act(async () => { bouton.click() })
    expect(envoisDuLot()).toEqual([])
  })

  it('dit où sont passés les mouvements qu’une règle reconnaît, même quand elle n’en propose aucun', async () => {
    preparer()
    faux.reglesAffectation = [regleDeTest({ id: 'regle-3', motif: 'swisslife', sens: 'decaissement', categorie_id: 'cat-assurance' })]
    faux.pieces = [pieceDeTest({ id: 'p-swiss', tiers: 'Swisslife Prévoyance', montant_ttc: 720, date_piece: '2025-01-15' })]
    rendre()
    expect(await screen.findByText('Affectations proposées par vos règles (0)')).toBeTruthy()
    expect(screen.getByText(/2 mouvements à rapprocher plutôt qu'affecter/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Affecter les / })).toBeNull()
  })

  it('dit les mouvements que l’affectation refuserait, et pourquoi — jamais dans le lot', async () => {
    preparer()
    rendre(TRESORERIE, true)
    expect(await screen.findByText('Affectations proposées par vos règles (1)')).toBeTruthy()
    const refus = screen.getByText(/2 mouvements que l'affectation refuserait/).closest('details')
    expect(refus?.textContent?.replace(/[\u00a0\u202f]/g, ' ')).toMatch(/règle « cpam »\) : .*assujetti à la TVA/)
  })

  it('dit les mouvements où des règles se contredisent, sans en proposer aucun', async () => {
    preparer()
    faux.reglesAffectation.push(regleDeTest({ id: 'regle-3', motif: 'soins', sens: 'encaissement', categorie_id: 'cat-frais' }))
    rendre()
    expect(await screen.findByText('Affectations proposées par vos règles (1)')).toBeTruthy()
    const conflits = screen.getByText(/2 mouvements où des règles se contredisent/).closest('details')
    expect(conflits?.textContent?.replace(/[\u00a0\u202f]/g, ' ')).toMatch(/VIR CPAM 13 SOINS : « cpam », « soins »/)
  })

  it('le dit aussi dans la fiche, et n’y présélectionne rien', async () => {
    preparer()
    faux.reglesAffectation.push(regleDeTest({ id: 'regle-3', motif: 'soins', sens: 'encaissement', categorie_id: 'cat-frais' }))
    rendre()
    await ouvrir('VIR CPAM 13 SOINS')
    expect(within(volet()).getByText(/Plusieurs règles reconnaissent ce libellé sans s’accorder sur la catégorie/)).toBeTruthy()
    expect((within(volet()).getByLabelText('Catégorie') as HTMLSelectElement).value).toBe('')
  })

  it('n’affecte le lot qu’une fois, même sur trois clics rapprochés', async () => {
    preparer()
    rendre()
    const bouton = await screen.findByRole('button', { name: 'Affecter les 3' })
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(envoisDuLot()).toHaveLength(1)
  })

  it('découpe un grand lot en envois de cent, et dit ce qui est passé avant un refus', async () => {
    preparer()
    faux.lignes = Array.from({ length: 150 }, (_, i) => ligneDeTest({
      id: `l${i}`, libelle: 'VIR CPAM 13 SOINS', montant: 10 + i, date: `2025-06-${String((i % 28) + 1).padStart(2, '0')}`,
    }))
    faux.refusAuEnvoi = 2
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    const bouton = await screen.findByRole('button', { name: 'Affecter les 150' })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(alerte).toHaveBeenCalled())
    expect(envoisDuLot().map((r) => (r.args.p_affectations as unknown[]).length)).toEqual([100, 50])
    expect(alerte).toHaveBeenCalledWith(expect.stringMatching(
      /^100 mouvements affectés, puis l'envoi suivant a été refusé, et rien de cet envoi n'a été écrit : Le mouvement du 02\/06\/2025/))
    // Les cent premiers sont écrits : le relevé est relu, et la carte ne propose plus que les cinquante
    // autres — sans relecture, elle en annoncerait cent cinquante, dont cent déjà affectés.
    await waitFor(() => expect(screen.getByText('Affectations proposées par vos règles (50)')).toBeTruthy())
  })

  it('refusé dès le premier envoi, le lot dit que rien de cet envoi n’a été écrit', async () => {
    preparer()
    faux.refusAuEnvoi = 1
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    const bouton = await screen.findByRole('button', { name: 'Affecter les 3' })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/^Le lot a été refusé, et rien de cet envoi n'a été écrit : /)))
    expect(screen.getByText('Affectations proposées par vos règles (3)')).toBeTruthy()
  })

  // LE REFUS RELIT LE RELEVÉ (vague du 26/12/2026) : refusé dès le premier envoi — un mouvement traité depuis un autre onglet —, le lot
  // ne relisait pas, contre le contrat de `sousVerrou`, et la carte réoffrait le même lot, refusé à chaque clic.
  it('refusé dès le premier envoi, le lot relit le relevé', async () => {
    preparer()
    faux.refusAuEnvoi = 1
    // L'autre onglet a ignoré l'un des trois : ce que la relecture d'après le refus doit montrer.
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {
      faux.lignes = faux.lignes.map((l, i) => (i === 0 ? { ...l, statut: 'ignoree' as const } : l))
    })
    rendre()
    const bouton = await screen.findByRole('button', { name: 'Affecter les 3' })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByText('Affectations proposées par vos règles (2)')).toBeTruthy())
  })

  // UNE COUPURE N'EST PAS UN REFUS (relecture adverse du 12/12/2026) : la base a écrit l'envoi, la réponse s'est perdue. Le lot
  // disait « rien de cet envoi n'a été écrit », et, au premier envoi, ne relisait pas le relevé : la carte proposait encore les
  // trois mouvements déjà affectés.
  it('coupé dès le premier envoi, le lot dit son issue incertaine et relit le relevé', async () => {
    preparer()
    faux.coupureAuEnvoi = 1
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    const bouton = await screen.findByRole('button', { name: 'Affecter les 3' })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledTimes(1))
    expect(alerte).toHaveBeenCalledWith('0 mouvement affecté sur 3 avant la coupure. La connexion à internet s’est coupée avant la réponse : '
      + '3 mouvements de l’envoi en cours sont peut-être affectés. Relisez la liste une fois le réseau revenu, avant de recommencer.')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Affecter les 3' })).toBeNull())
  })

  it('coupé au second envoi, il compte le premier, confirmé, et s’arrête', async () => {
    preparer()
    faux.lignes = Array.from({ length: 150 }, (_, i) => ligneDeTest({
      id: `l${i}`, libelle: 'VIR CPAM 13 SOINS', montant: 10 + i, date: `2025-06-${String((i % 28) + 1).padStart(2, '0')}`,
    }))
    faux.coupureAuEnvoi = 2
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    const bouton = await screen.findByRole('button', { name: 'Affecter les 150' })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(
      /^100 mouvements affectés sur 150 avant la coupure\. La connexion à internet s’est coupée avant la réponse : 50 mouvements de l’envoi en cours sont peut-être affectés\./)))
    expect(alerte.mock.calls.flat().join(' ')).not.toMatch(/rien de cet envoi|TypeError|Failed to fetch/)
  })

  it('retire une règle après une confirmation qui dit ce qu’on perd, sans toucher aux mouvements', async () => {
    preparer()
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false)
    rendre()
    const retirer = await screen.findByRole('button', { name: 'Retirer la règle « frais »' })
    await act(async () => { retirer.click() })
    expect(confirmation).toHaveBeenCalledWith(expect.stringMatching(/« frais » \(paiements → Frais bancaires\)[\s\S]*Les mouvements déjà affectés le restent/))
    expect(faux.suppressionsRegles).toEqual([])

    confirmation.mockReturnValue(true)
    await act(async () => { retirer.click() })
    expect(faux.suppressionsRegles).toEqual([['id=regle-2']])
    expect(faux.rpcs).toEqual([])
    await waitFor(() => expect(screen.getByText('Affectations proposées par vos règles (2)')).toBeTruthy())
  })

  it('deux clics du même rendu sur une règle d’affectation ne la retirent qu’une fois, sans dire un refus', async () => {
    // Le retrait lit la ligne retirée : sans verrou, le second envoi ne la trouvait plus, et l'écran disait « La règle n'a pas
    // pu être retirée » d'une règle bien partie (relecture du 12/12/2026).
    preparer()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    const retirer = await screen.findByRole('button', { name: 'Retirer la règle « frais »' })
    await act(async () => { retirer.click(); retirer.click() })
    await waitFor(() => expect(screen.getByText('Affectations proposées par vos règles (2)')).toBeTruthy())
    expect(alerte).not.toHaveBeenCalled()
    expect(faux.suppressionsRegles).toEqual([['id=regle-2']])
  })

  it('dit un retrait de règle que la base refuse', async () => {
    preparer()
    faux.erreurSuppressionRegle = 'refus simulé'
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    const retirer = await screen.findByRole('button', { name: 'Retirer la règle « frais »' })
    await act(async () => { retirer.click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith("La règle n'a pas pu être retirée : refus simulé"))
  })

  it('présélectionne dans la fiche la catégorie qu’une règle propose, et le dit — sans rien écrire', async () => {
    preparer()
    rendre()
    await ouvrir('FRAIS TENUE DE COMPTE')
    expect((within(volet()).getByLabelText('Catégorie') as HTMLSelectElement).value).toBe('cat-frais')
    expect(within(volet()).getByText(/Une règle range les paiements contenant « frais » dans cette catégorie/)).toBeTruthy()
    expect(faux.rpcs).toEqual([])
    // Une autre catégorie choisie, la phrase se tait : elle parlerait d'une catégorie qui n'est plus celle-là.
    choisir('cat-assurance')
    expect(within(volet()).queryByText(/Une règle range les paiements/)).toBeNull()
  })

  it('ne parle d’aucune règle sur un mouvement déjà affecté', async () => {
    preparer()
    faux.lignes = faux.lignes.map((l) => (l.id === 'l-frais' ? { ...l, statut: 'rapprochee' as const, categorie_id: 'cat-frais' } : l))
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await ouvrir('FRAIS TENUE DE COMPTE')
    expect(within(volet()).getByText('Affecté à « Frais bancaires »')).toBeTruthy()
    expect(within(volet()).queryByText(/Une règle range/)).toBeNull()
  })

  it('retient une règle depuis la fiche : l’affectation d’abord, puis la règle normalisée', async () => {
    preparer()
    rendre()
    await ouvrir('PRLV SEPA SWISSLIFE')
    choisir('cat-assurance')
    await act(async () => { within(volet()).getByRole('checkbox').click() })
    expect((within(volet()).getByLabelText('Motif de la règle') as HTMLInputElement).value).toBe('swisslife')
    expect(within(volet()).getByText(/1 autre mouvement à traiter le contient : il sera proposé/)).toBeTruthy()
    fireEvent.change(within(volet()).getByLabelText('Motif de la règle'), { target: { value: '  SwissLife ' } })

    await act(async () => { within(volet()).getByRole('button', { name: 'Affecter' }).click() })

    expect(faux.rpcs.map((r) => r.nom)).toEqual(['affecter_mouvement_bancaire'])
    expect(faux.upserts).toEqual([{
      table: 'regles_affectation_bancaire',
      valeur: { dossier_id: 'dossier-de-test', motif: 'swisslife', sens: 'decaissement', categorie_id: 'cat-assurance', taux_tva: null },
      options: { onConflict: 'dossier_id,motif,sens' },
    }])
  })

  it('n’écrit pas la règle quand l’affectation est refusée — une règle sans affectation proposerait un choix que personne n’a fait', async () => {
    preparer()
    faux.erreurRpc = 'refus simulé'
    vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir('PRLV SEPA SWISSLIFE')
    choisir('cat-assurance')
    await act(async () => { within(volet()).getByRole('checkbox').click() })
    await act(async () => { within(volet()).getByRole('button', { name: 'Affecter' }).click() })
    expect(faux.rpcs.map((r) => r.nom)).toEqual(['affecter_mouvement_bancaire'])
    expect(faux.upserts).toEqual([])
  })

  it('n’écrit aucune règle quand la case n’est pas cochée', async () => {
    preparer()
    rendre()
    await ouvrir('PRLV SEPA SWISSLIFE')
    choisir('cat-assurance')
    await act(async () => { within(volet()).getByRole('button', { name: 'Affecter' }).click() })
    expect(faux.rpcs.map((r) => r.nom)).toEqual(['affecter_mouvement_bancaire'])
    expect(faux.upserts).toEqual([])
  })

  it('refuse, avant le clic, un motif qui ne nomme personne', async () => {
    preparer()
    rendre()
    await ouvrir('PRLV SEPA SWISSLIFE')
    choisir('cat-assurance')
    await act(async () => { within(volet()).getByRole('checkbox').click() })
    fireEvent.change(within(volet()).getByLabelText('Motif de la règle'), { target: { value: 'PRLV SEPA' } })
    expect(within(volet()).getByText(/il désignerait un type d’opération, pas un tiers/)).toBeTruthy()
    expect(within(volet()).getByRole('button', { name: 'Affecter' }).hasAttribute('disabled')).toBe(true)
  })

  it('dit la règle que la nouvelle remplacerait', async () => {
    preparer()
    faux.reglesAffectation.push(regleDeTest({ id: 'regle-3', motif: 'swisslife', sens: 'decaissement', categorie_id: 'cat-frais' }))
    rendre()
    await ouvrir('PRLV SEPA SWISSLIFE')
    choisir('cat-assurance')
    await act(async () => { within(volet()).getByRole('checkbox').click() })
    expect(within(volet()).getByText(/Elle remplacera la règle qui les range en « Frais bancaires »/)).toBeTruthy()
    // Le garde symétrique : la même catégorie choisie, rien n'est remplacé.
    choisir('cat-frais')
    expect(within(volet()).queryByText(/Elle remplacera/)).toBeNull()
  })

  it('ne dit pas remplacer une règle de l’autre sens', async () => {
    preparer()
    faux.reglesAffectation.push(regleDeTest({ id: 'regle-3', motif: 'swisslife', sens: 'encaissement', categorie_id: 'cat-recettes' }))
    rendre()
    await ouvrir('PRLV SEPA SWISSLIFE')
    choisir('cat-assurance')
    await act(async () => { within(volet()).getByRole('checkbox').click() })
    expect(within(volet()).getByText(/1 autre mouvement à traiter le contient/)).toBeTruthy()
    expect(within(volet()).queryByText(/Elle remplacera/)).toBeNull()
  })

  it('dit une règle que la base refuse, le mouvement restant affecté', async () => {
    preparer()
    faux.erreurUpsert = 'refus simulé'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir('PRLV SEPA SWISSLIFE')
    choisir('cat-assurance')
    await act(async () => { within(volet()).getByRole('checkbox').click() })
    await act(async () => { within(volet()).getByRole('button', { name: 'Affecter' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(
      "Le mouvement est affecté, mais la règle n'a pas pu être enregistrée : refus simulé"))
    await waitFor(() => expect(within(volet()).getByText('Affecté à « Assurance »')).toBeTruthy())
  })

  it('ne retient aucune règle sur une lecture partielle des règles', async () => {
    preparer()
    faux.muet = { regles_affectation_bancaire: 1 }
    rendre()
    await ouvrir('PRLV SEPA SWISSLIFE')
    expect(within(volet()).getByRole('checkbox').hasAttribute('disabled')).toBe(true)
    expect(within(volet()).getByText(/Les règles d’affectation n’ont pas pu être lues en entier/)).toBeTruthy()
  })

  it('des règles relues en partie, fiche ouverte et case cochée, suspendent l’affectation', async () => {
    preparer()
    rendre()
    await ouvrir('PRLV SEPA SWISSLIFE')
    choisir('cat-assurance')
    await act(async () => { within(volet()).getByRole('checkbox').click() })
    // Une relecture du relevé arrive pendant que la fiche est ouverte — ici après le retrait d'une autre
    // règle —, et elle ne lit les règles qu'en partie.
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.muet = { regles_affectation_bancaire: 0 }
    await act(async () => { screen.getByRole('button', { name: 'Retirer la règle « frais »' }).click() })
    await waitFor(() => expect(within(volet()).getByText(/Les règles d’affectation n’ont pas pu être lues en entier/)).toBeTruthy())
    expect(within(volet()).getByRole('button', { name: 'Affecter' }).hasAttribute('disabled')).toBe(true)
  })

  it('avertit, avant d’affecter, qu’un justificatif de ce tiers attend un rapprochement', async () => {
    preparer()
    faux.pieces = [pieceDeTest({ id: 'p-swiss', tiers: 'Swisslife Prévoyance', montant_ttc: 720, date_piece: '2025-01-15' })]
    rendre()
    await ouvrir('PRLV SEPA SWISSLIFE')
    expect(within(volet()).getByText(/Un justificatif de ce tiers n’est rapproché d’aucun mouvement\. Avant d’affecter/)).toBeTruthy()
    // Le cabinet se vouvoie (relevé en jouant la démonstration, 02/12/2026) : « vérifie » s'y lisait.
    expect(within(volet()).getByText(/Avant d’affecter, vérifiez que ce n’est pas ce paiement/)).toBeTruthy()
    // Le garde symétrique : sans pièce de ce tiers, rien à dire.
    cleanup()
    preparer()
    rendre()
    await ouvrir('PRLV SEPA SWISSLIFE')
    expect(within(volet()).queryByText(/Avant d’affecter/)).toBeNull()
  })
})

// UN VIREMENT PERSONNEL S'ÉCRIT (lib/virementPersonnel.ts) : sur le compte du dirigeant, face à la
// banque, par la fonction de la base qui vérifiez l'écriture et l'écrit AVEC le classement. Le bouton le
// classait par une simple mise à jour, sans rien écrire — et « Remettre à traiter » doit maintenant
// retirer l'écriture avec lui, par la base aussi.
describe('BanqueTab — le mouvement personnel s’écrit', () => {
  function preparer(ligne: Partial<LigneBancaire> = {}) {
    reinitialiser()
    faux.pieces = []
    faux.lignes = [ligneDeTest({ libelle: 'VIR COMPTE PERSO', montant: -500, ...ligne })]
  }

  it('classe et écrit par la base, sur le compte de l’exploitant, et reste sur le mouvement', async () => {
    preparer()
    rendre()
    await ouvrir('VIR COMPTE PERSO')
    // Dit avant le clic : où il s'écrira.
    expect(within(volet()).getByText(/il s’écrit sur le compte 108000 \(Compte de l'exploitant\)/)).toBeTruthy()
    await act(async () => { within(volet()).getByRole('button', { name: 'Mouvement personnel' }).click() })

    await waitFor(() => expect(within(volet()).getByRole('heading', { name: 'Mouvement personnel' })).toBeTruthy())
    expect(faux.rpcs).toEqual([{
      nom: 'classer_virement_personnel',
      args: {
        p_ligne_bancaire_id: 'ligne-1',
        p_ecritures: [
          { compte: '108000', sens: 'debit', montant: 500, libelle: 'VIR COMPTE PERSO' },
          { compte: '512000', sens: 'credit', montant: 500, libelle: 'VIR COMPTE PERSO' },
        ],
      },
    }])
    // Plus de mise à jour directe du relevé : un classement sans son écriture manquerait au FEC.
    expect(faux.updatesLignes).toEqual([])
  })

  it('en engagement, sur le compte choisi pour le dirigeant', async () => {
    preparer({ montant: 2000, libelle: 'VIR APPORT' })
    rendre(ENGAGEMENT)
    await ouvrir('VIR APPORT')
    expect(within(volet()).getByText(/il s’écrit sur le compte 455000 \(Associés — comptes courants\)/)).toBeTruthy()
    await act(async () => { within(volet()).getByRole('button', { name: 'Mouvement personnel' }).click() })

    await waitFor(() => expect(faux.rpcs).toHaveLength(1))
    expect(faux.rpcs[0].args.p_ecritures).toEqual([
      { compte: '455000', sens: 'credit', montant: 2000, libelle: 'Crédit du relevé du 02/06/2025' },
      { compte: '512000', sens: 'debit', montant: 2000, libelle: 'Crédit du relevé du 02/06/2025' },
    ])
  })

  it('un refus de la base se dit, et le mouvement reste à traiter', async () => {
    preparer()
    faux.erreurRpc = 'refus simulé'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir('VIR COMPTE PERSO')
    await act(async () => { within(volet()).getByRole('button', { name: 'Mouvement personnel' }).click() })

    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/Le mouvement n'a pas pu être classé en mouvement personnel : refus simulé/)))
    expect(within(volet()).getByText('Non rapproché')).toBeTruthy()
  })

  it('un mouvement de zéro euro est refusé avant l’appel', async () => {
    preparer({ montant: 0 })
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir('VIR COMPTE PERSO')
    await act(async () => { within(volet()).getByRole('button', { name: 'Mouvement personnel' }).click() })

    expect(alerte).toHaveBeenCalledWith('Un mouvement de zéro euro n’a rien à écrire.')
    expect(faux.rpcs).toEqual([])
  })

  it('remettre à traiter un mouvement personnel passe par la base, qui retire son écriture', async () => {
    preparer({ statut: 'ignoree', prelevement_personnel: true })
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'Ignorés' })).click() })
    await ouvrir('VIR COMPTE PERSO')
    expect(within(volet()).getByText(/« Remettre à traiter » retire aussi son écriture/)).toBeTruthy()
    await act(async () => { within(volet()).getByRole('button', { name: 'Remettre à traiter' }).click() })

    await waitFor(() => expect(within(volet()).getByText('Non rapproché')).toBeTruthy())
    expect(faux.rpcs).toEqual([{ nom: 'retirer_virement_personnel', args: { p_ligne_bancaire_id: 'ligne-1' } }])
    expect(faux.updatesLignes).toEqual([])
  })

  it('un mouvement ignoré qui n’est pas un mouvement personnel se remet à traiter sans la base', async () => {
    // Garde SYMÉTRIQUE : sans lui, « un mouvement personnel passe par la base » serait satisfait par un
    // écran qui y envoie TOUS les mouvements ignorés — et la fonction refuse ceux qui n'en sont pas.
    preparer({ statut: 'ignoree' })
    faux.majImmediate = true
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'Ignorés' })).click() })
    await ouvrir('VIR COMPTE PERSO')
    await act(async () => { within(volet()).getByRole('button', { name: 'Remettre à traiter' }).click() })

    await waitFor(() => expect(within(volet()).getByText('Non rapproché')).toBeTruthy())
    expect(faux.rpcs).toEqual([])
  })
})

// UNE ÉCHÉANCE DE COTISATION RAPPROCHÉE S'ÉCRIT (lib/cotisationRapprochee.ts). Ce qu'aucun test de `src/lib`
// ne peut voir : que le rapprochement parte par la fonction de la base avec son écriture — jamais par une
// mise à jour de la ligne —, depuis la fiche comme depuis « Tout rapprocher » ; que l'annulation passe par
// la base, qui retirez l'écriture ; que ce que la base refuserait soit dit avant le clic ; et qu'un
// rapprochement qui ne peut pas s'écrire se voie dans la liste et la fiche.
describe('BanqueTab — une échéance de cotisation rapprochée s’écrit', () => {
  function echeance(o: Partial<CotisationDeclaree> = {}): CotisationDeclaree {
    return {
      id: 'cot-1', dossier_id: 'dossier-de-test', echeance: '2025-06-05', montant_appele: 100, montant_verse: null,
      montant_csg_crds: 9.7, previsionnel: false, created_at: '2025-01-10T09:00:00Z', paiement_personnel_le: null, ...o,
    }
  }
  function preparer(ligne: Partial<LigneBancaire> = {}, cotisation: Partial<CotisationDeclaree> = {}) {
    reinitialiser()
    faux.pieces = []
    faux.cotisations = [echeance(cotisation)]
    faux.lignes = [ligneDeTest({ libelle: 'PRLV URSSAF', date: '2025-06-06', ...ligne })]
  }

  it('rapproche l’échéance proposée par la base, avec son écriture, et reste sur le mouvement', async () => {
    preparer()
    rendre()
    await ouvrir('PRLV URSSAF')
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette échéance' }).click() })

    await waitFor(() => expect(within(volet()).getByRole('heading', { name: 'Rapproché avec' })).toBeTruthy())
    expect(faux.rpcs).toEqual([{
      nom: 'rapprocher_cotisation',
      args: {
        p_ligne_bancaire_id: 'ligne-1',
        p_cotisation_id: 'cot-1',
        p_ecritures: [
          { compte: '512000', sens: 'credit', montant: 100, libelle: 'PRLV URSSAF' },
          { compte: '646000', sens: 'debit', montant: 90.3, libelle: 'PRLV URSSAF' },
          { compte: '108000', sens: 'debit', montant: 9.7, libelle: 'PRLV URSSAF' },
        ],
      },
    }])
    // Plus de mise à jour directe du relevé : un rapprochement sans son écriture manquerait au FEC.
    expect(faux.updatesLignes).toEqual([])
  })

  // RAPP2-Q1 (A) : l'avis d'appel déposé en pièce et l'échéance saisie conviennent tous deux. La fiche les montre « aussi bien »,
  // sans geste principal ; chacun s'associe par son bouton.
  it('une pièce et une échéance qui conviennent toutes deux : montrées aussi bien, aucune promue (RAPP2-Q1)', async () => {
    preparer()
    faux.pieces = [pieceDeTest({ id: 'piece-urssaf', tiers: 'URSSAF', montant_ttc: 100, date_piece: '2025-06-05' })]
    rendre()
    await ouvrir('PRLV URSSAF')
    const panneau = within(volet())
    expect(panneau.getByRole('heading', { name: '1 pièce et 1 échéance de cotisation conviennent aussi bien' })).toBeTruthy()
    expect(panneau.queryByRole('heading', { name: 'Pièce proposée' })).toBeNull()
    expect(panneau.queryByRole('heading', { name: 'Échéance proposée' })).toBeNull()
    // Aucun geste principal : les deux boutons sont secondaires, côte à côte.
    const associerPiece = panneau.getByRole('button', { name: 'Associer cette pièce' })
    const associerEcheance = panneau.getByRole('button', { name: 'Associer cette échéance' })
    expect(associerPiece.className).not.toMatch(/btn-primary/)
    expect(associerEcheance.className).not.toMatch(/btn-primary/)
    expect([...volet().querySelectorAll('.btn-primary')].map((b) => b.textContent)).not.toContain('Associer cette pièce')
    await act(async () => { associerEcheance.click() })
    await waitFor(() => expect(faux.rpcs.map((r) => r.nom)).toEqual(['rapprocher_cotisation']))
  })

  // RAPP2-Q1 (A), par le MÊME calcul que « Valider et rapprocher » (`echeancesEnFace`) : une échéance à six jours du prélèvement,
  // hors de la fenêtre du rapprochement assisté mais dans celle de l'appariement, ne laisse plus la pièce seule en tête.
  it('une échéance dans la fenêtre de l’appariement, à six jours : encore aussi bien, aucune promue (RAPP2-Q1)', async () => {
    preparer({}, { echeance: '2025-06-12' })
    faux.pieces = [pieceDeTest({ id: 'piece-urssaf', tiers: 'URSSAF', montant_ttc: 100, date_piece: '2025-06-05' })]
    rendre()
    await ouvrir('PRLV URSSAF')
    const panneau = within(volet())
    expect(panneau.getByRole('heading', { name: '1 pièce et 1 échéance de cotisation conviennent aussi bien' })).toBeTruthy()
    expect(panneau.queryByRole('heading', { name: 'Pièce proposée' })).toBeNull()
    expect([...volet().querySelectorAll('.btn-primary')].map((b) => b.textContent)).not.toContain('Associer cette pièce')
    expect(panneau.getByRole('button', { name: 'Associer cette échéance' }).className).not.toMatch(/btn-primary/)
  })

  it('une échéance hors de la fenêtre de l’appariement, à huit jours : la pièce seule est proposée (RAPP2-Q1)', async () => {
    preparer({}, { echeance: '2025-06-14' })
    faux.pieces = [pieceDeTest({ id: 'piece-urssaf', tiers: 'URSSAF', montant_ttc: 100, date_piece: '2025-06-05' })]
    rendre()
    await ouvrir('PRLV URSSAF')
    const panneau = within(volet())
    expect(panneau.queryByRole('heading', { name: /conviennent aussi bien/ })).toBeNull()
    expect(panneau.getByRole('heading', { name: 'Pièce proposée' })).toBeTruthy()
    expect([...volet().querySelectorAll('.btn-primary')].map((b) => b.textContent)).toContain('Associer cette pièce')
  })

  it('en engagement, la CSG-CRDS reste au 646000', async () => {
    preparer()
    rendre(ENGAGEMENT)
    await ouvrir('PRLV URSSAF')
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette échéance' }).click() })

    await waitFor(() => expect(faux.rpcs).toHaveLength(1))
    expect(faux.rpcs[0].args.p_ecritures).toEqual([
      { compte: '512000', sens: 'credit', montant: 100, libelle: 'PRLV URSSAF' },
      { compte: '646000', sens: 'debit', montant: 100, libelle: 'PRLV URSSAF' },
    ])
  })

  it('une CSG-CRDS plus grande que le mouvement : dit avant le clic, et rien ne part', async () => {
    preparer({}, { montant_csg_crds: 150 })
    rendre()
    await ouvrir('PRLV URSSAF')

    const bouton = within(volet()).getByRole('button', { name: 'Associer cette échéance' })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    expect(within(volet()).getByText(/La CSG-CRDS de cette échéance \(150,00\s€\) dépasse le mouvement \(100,00\s€\)\./)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(faux.rpcs).toEqual([])
  })

  it('le choix à la main n’offre pas ce que la base refuserait toujours : un appel sur un encaissement, compté et dit', async () => {
    // Le sens écarte l'échéance des propositions ET du choix à la main (lib/choixALaMain.ts, 04/12/2026) : l'offrir pour
    // griser « Associer » remplissait la liste d'un crédit de tous les appels de l'année. La fiche dit pourquoi elle manque,
    // et ne la dit pas « déjà rapprochée ».
    preparer({ montant: 100, libelle: 'VIR URSSAF' })
    rendre()
    await ouvrir('VIR URSSAF')
    expect(within(volet()).queryByLabelText('Échéance de cotisation')).toBeNull()
    expect(volet().querySelector('[data-note="echeances-ecartees"]')?.textContent).toBe(
      '1 échéance de cotisation non rapprochée ne s’offre pas ici : la base ne rapproche de ce mouvement ni une échéance de '
      + 'zéro euro, ni un appel de cotisation, ni une échéance payée depuis le compte personnel.')
    expect(within(volet()).queryByText(/déjà rapprochées d’un autre mouvement/)).toBeNull()
  })

  it('le choix à la main d’un prélèvement offre l’appel, jamais une échéance de zéro euro', async () => {
    preparer({ montant: -250 }, { montant_appele: 0, montant_verse: null })
    rendre()
    await ouvrir('PRLV URSSAF')
    expect(within(volet()).queryByLabelText('Échéance de cotisation')).toBeNull()
    expect(volet().querySelector('[data-note="echeances-ecartees"]')?.textContent).toMatch(/^1 échéance de cotisation .* ni un remboursement,/)
  })

  it('annuler le rapprochement passe par la base, qui retire son écriture', async () => {
    preparer({ statut: 'rapprochee', cotisation_id: 'cot-1' })
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await ouvrir('PRLV URSSAF')
    await act(async () => { within(volet()).getByRole('button', { name: 'Annuler le rapprochement' }).click() })

    await waitFor(() => expect(within(volet()).getByText('Non rapproché')).toBeTruthy())
    expect(faux.rpcs).toEqual([{ nom: 'retirer_rapprochement_cotisation', args: { p_ligne_bancaire_id: 'ligne-1' } }])
    expect(faux.updatesLignes).toEqual([])
  })

  it('« Tout rapprocher » passe une échéance par la base, avec son écriture', async () => {
    preparer()
    rendre()
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    await act(async () => { bouton.click() })

    await waitFor(() => expect(faux.rpcs).toHaveLength(1))
    expect(faux.rpcs[0]).toEqual({
      nom: 'rapprocher_cotisation',
      args: expect.objectContaining({ p_ligne_bancaire_id: 'ligne-1', p_cotisation_id: 'cot-1' }),
    })
    expect(faux.updatesLignes).toEqual([])
  })

  // sql-5#1 : `rapprocher_cotisation` REMPLACE sans refus le rapprochement d'un mouvement rapproché d'une autre échéance depuis la
  // lecture du relevé. Le mouvement se relit juste avant l'appel : changé, rien ne part et l'écran le dit.
  it('« Associer cette échéance » ne part pas sur un mouvement rapproché d’une autre échéance depuis la lecture', async () => {
    preparer()
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir('PRLV URSSAF')
    // Un autre onglet le rapproche de l'échéance CARMF entre-temps.
    faux.lignes = faux.lignes.map((l) => ({ ...l, statut: 'rapprochee', cotisation_id: 'cot-carmf' }))
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette échéance' }).click() })

    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringContaining('ce mouvement n’est plus à traiter')))
    expect(faux.rpcs.filter((r) => r.nom === 'rapprocher_cotisation')).toEqual([])
    alerte.mockRestore()
  })

  it('« Associer cette échéance » ne part pas quand la relecture du mouvement est refusée', async () => {
    preparer()
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir('PRLV URSSAF')
    faux.erreurRelectureMouvement = { message: 'permission denied' }
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette échéance' }).click() })

    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringContaining('le mouvement n’a pas pu être relu avant d’écrire')))
    expect(faux.rpcs.filter((r) => r.nom === 'rapprocher_cotisation')).toEqual([])
    alerte.mockRestore()
  })

  it('« Tout rapprocher » écarte et compte le mouvement rapproché d’une autre échéance depuis la lecture', async () => {
    preparer()
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    faux.lignes = faux.lignes.map((l) => ({ ...l, statut: 'rapprochee', cotisation_id: 'cot-carmf' }))
    await act(async () => { bouton.click() })

    await waitFor(() => expect(alerte).toHaveBeenCalledWith('1 mouvement sur 1 n’a pas été rapproché : il n’est plus à traiter (ignoré ou classé entre-temps, depuis un autre écran). Rien n’y a été écrit.'))
    expect(faux.rpcs.filter((r) => r.nom === 'rapprocher_cotisation')).toEqual([])
    alerte.mockRestore()
  })

  it('« Tout rapprocher » s’arrête avant toute écriture quand la relecture d’un mouvement est coupée', async () => {
    preparer()
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    faux.erreurRelectureMouvement = { message: 'TypeError: Failed to fetch' }
    await act(async () => { bouton.click() })

    await waitFor(() => expect(alerte).toHaveBeenCalledWith(phraseDeLaCoupureDuLot(1)))
    expect(faux.rpcs.filter((r) => r.nom === 'rapprocher_cotisation')).toEqual([])
    alerte.mockRestore()
  })

  it('« Ne s’écrit pas » sur un encaissement rapproché d’un appel, et la fiche dit pourquoi', async () => {
    preparer({ montant: 100, statut: 'rapprochee', cotisation_id: 'cot-1' })
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })

    expect(await screen.findByText('Ne s’écrit pas')).toBeTruthy()
    await ouvrir('PRLV URSSAF')
    expect(within(volet()).getByText(/Ce rapprochement ne peut pas s’écrire : Ce mouvement est un encaissement/)).toBeTruthy()
    expect(within(volet()).getByText(/Annulez-le pour le refaire\./)).toBeTruthy()
    // Et la fiche ne prétend pas dire comment il s'écrit.
    expect(within(volet()).queryByText(/S’écrit face à la banque/)).toBeNull()
  })

  // LIGNE 26.6 (d) : d'un exercice validé, ni le mouvement ni l'échéance ne changent plus. La pastille appellerait un
  // geste que la base refuse, et la fiche ne conseille plus d'annuler ; ce qu'elle dit reste vrai — il manque au FEC.
  it('d’un exercice validé, ni pastille ni conseil d’annuler : le rapprochement ne change plus', async () => {
    preparer({ montant: 100, statut: 'rapprochee', cotisation_id: 'cot-1' })
    rendre(TRESORERIE, false, [2025])
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })

    expect(await screen.findByText(/Rapproché — Cotisation du 05\/06\/2025/)).toBeTruthy()
    expect(screen.queryByText('Ne s’écrit pas')).toBeNull()
    await ouvrir('PRLV URSSAF')
    expect(within(volet()).getByText(/Ce rapprochement ne peut pas s’écrire : Ce mouvement est un encaissement/)).toBeTruthy()
    expect(within(volet()).queryByText(/Annulez-le pour le refaire/)).toBeNull()
  })

  it('la fiche dit comment l’échéance payée s’écrit — sans le 108000 en engagement', async () => {
    // Sans cette note, une échéance écrite et une échéance rapprochée avant que le rapprochement écrive se
    // ressemblaient dans la fiche : elle ne lit pas le brouillon, et renvoie à l'onglet Cotisations.
    preparer({ statut: 'rapprochee', cotisation_id: 'cot-1' })
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await ouvrir('PRLV URSSAF')
    expect(within(volet()).getByText(/S’écrit face à la banque : 90,30\s€ au 646000 — Cotisations sociales personnelles de l'exploitant ; 9,70\s€ au 108000 — Compte de l'exploitant \(sa CSG-CRDS\)\. « Annuler le rapprochement » retire aussi son écriture ; l’onglet Cotisations dit si elle manque, et l’écrit\./)).toBeTruthy()

    cleanup()
    preparer({ statut: 'rapprochee', cotisation_id: 'cot-1' })
    rendre(ENGAGEMENT)
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await ouvrir('PRLV URSSAF')
    expect(within(volet()).getByText(/S’écrit face à la banque : 100,00\s€ au 646000 — Cotisations sociales personnelles de l'exploitant\./)).toBeTruthy()
    expect(within(volet()).queryByText(/108000/)).toBeNull()
  })

  it('aucune pastille sur un prélèvement qui paie son appel', async () => {
    // Garde SYMÉTRIQUE : sans lui, « la pastille dit le rapprochement qui ne s'écrit pas » serait
    // satisfait par une pastille sur TOUT rapprochement d'échéance.
    preparer({ statut: 'rapprochee', cotisation_id: 'cot-1' })
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })

    expect(await screen.findByText(/Rapproché — Cotisation du 05\/06\/2025/)).toBeTruthy()
    expect(screen.queryByText('Ne s’écrit pas')).toBeNull()
    await ouvrir('PRLV URSSAF')
    expect(within(volet()).queryByText(/ne peut pas s’écrire/)).toBeNull()
  })

  it('« Tout rapprocher » écrit dans le modèle du dossier : en engagement, la CSG-CRDS reste au 646000', async () => {
    preparer()
    rendre(ENGAGEMENT)
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    await act(async () => { bouton.click() })

    await waitFor(() => expect(faux.rpcs).toHaveLength(1))
    expect(faux.rpcs[0].args.p_ecritures).toEqual([
      { compte: '512000', sens: 'credit', montant: 100, libelle: 'PRLV URSSAF' },
      { compte: '646000', sens: 'debit', montant: 100, libelle: 'PRLV URSSAF' },
    ])
  })

  it('la pastille suit le modèle : une CSG-CRDS au-delà du mouvement ne gêne qu’en trésorerie', async () => {
    // En trésorerie la CSG-CRDS passe au 108000 : plus grande que le prélèvement, l'écriture est impossible.
    preparer({ statut: 'rapprochee', cotisation_id: 'cot-1' }, { montant_csg_crds: 150 })
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    expect(await screen.findByText('Ne s’écrit pas')).toBeTruthy()

    // En engagement elle reste au 646000 avec le reste : rien n'empêche l'écriture.
    cleanup()
    preparer({ statut: 'rapprochee', cotisation_id: 'cot-1' }, { montant_csg_crds: 150 })
    rendre(ENGAGEMENT)
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    expect(await screen.findByText(/Rapproché — Cotisation du 05\/06\/2025/)).toBeTruthy()
    expect(screen.queryByText('Ne s’écrit pas')).toBeNull()
  })

  it('parmi plusieurs échéances, celle que la base refuserait ne s’associe pas, et dit pourquoi', async () => {
    preparer()
    faux.cotisations = [echeance(), echeance({ id: 'cot-2', echeance: '2025-06-07', montant_csg_crds: 150 })]
    rendre()
    await ouvrir('PRLV URSSAF')

    const boutons = within(volet()).getAllByRole('button', { name: 'Associer celle-ci' })
    expect(boutons).toHaveLength(2)
    const refuses = boutons.filter((b) => b.hasAttribute('disabled'))
    expect(refuses).toHaveLength(1)
    expect(refuses[0].getAttribute('title')).toMatch(/La CSG-CRDS de cette échéance \(150,00\s€\) dépasse le mouvement \(100,00\s€\)\./)
    await act(async () => { refuses[0].click() })
    expect(faux.rpcs).toEqual([])
  })

  it('rapprocher une pièce ne touche pas au lien d’une échéance : la base refuserait le conflit', async () => {
    // Le lien vers une échéance n'est plus remis à zéro par la mise à jour d'une pièce : posé entre-temps
    // ailleurs, il ferait refuser la mise à jour au lieu d'être défait en silence, son écriture laissée.
    reinitialiser()
    faux.majImmediate = true
    rendre()
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette pièce' }).click() })

    await waitFor(() => expect(faux.updatesLignes).toHaveLength(1))
    expect(faux.updatesLignes[0]).toEqual({ statut: 'rapprochee', piece_id: 'piece-1' })
  })
})

// UNE ÉCHÉANCE D'EMPRUNT SE DÉCOUPE ET S'ÉCRIT (lib/echeanceEmprunt.ts). Ce qu'aucun test de `src/lib` ne
// peut voir : que le découpage PROPOSÉ ne parte qu'au clic, par la fonction SQL et jamais par une mise à
// jour de la ligne, UNE fois sous trois clics ; que les champs se corrigent et que le capital suive ; qu'un
// paiement qui ne ressemble à rien garde le geste replié ; que la liste et la fiche disent l'échéance au
// lieu d'un « Rapproché » nu — et qu'un paiement qui ressemble à une échéance n'entre pas dans le lot des
// règles, où son capital serait affecté en charge.
// COTISR-Q1 (B), suite du 02/12/2026 : l'échéance datée d'un exercice validé qu'un rapprochement fait ou défait changerait
// d'exercice de compte — la phrase de l'onglet Cotisations (`avisDuChangementDExercice`), dite dans la fiche avant le geste,
// jamais refusée ; rien d'affirmé sur un exercice ouvert ni sur des échéances lues en partie.
describe('BanqueTab — l’échéance qui changerait d’exercice de compte (COTISR-Q1)', () => {
  function echeance(o: Partial<CotisationDeclaree> = {}): CotisationDeclaree {
    return {
      id: 'cot-1', dossier_id: 'dossier-de-test', echeance: '2025-12-31', montant_appele: 100, montant_verse: null,
      montant_csg_crds: 9.7, previsionnel: false, created_at: '2025-01-10T09:00:00Z', paiement_personnel_le: null, ...o,
    }
  }
  function preparer(ligne: Partial<LigneBancaire> = {}) {
    reinitialiser()
    faux.pieces = []
    faux.cotisations = [echeance()]
    faux.lignes = [ligneDeTest({ libelle: 'PRLV URSSAF', date: '2026-01-05', montant: -100, ...ligne })]
  }
  const avis = () => volet().querySelectorAll('[data-avis="changement-d-exercice"]')
  const AVANT = /L'exercice 2025 est validé : datée du 31\/12\/2025, cette échéance y compte\. Rapprochée dans l’onglet Banque d’un mouvement d’un exercice ouvert, elle changera d’exercice de compte/
  const APRES = /L'exercice 2025 est validé : datée du 31\/12\/2025, cette échéance compte pourtant dans l’exercice ouvert du prélèvement du 05\/01\/2026 .* Ce rapprochement défait dans l’onglet Banque, elle reviendra dans l’exercice validé et ne se supprimera plus\./

  it('l’échéance proposée le dit avant « Associer », qui part quand même', async () => {
    preparer()
    rendre(TRESORERIE, false, [2025])
    await ouvrir('PRLV URSSAF')
    expect(within(volet()).getByRole('heading', { name: 'Échéance proposée' })).toBeTruthy()
    expect(avis()).toHaveLength(1)
    expect(avis()[0].textContent).toMatch(AVANT)
    const bouton = within(volet()).getByRole('button', { name: 'Associer cette échéance' })
    expect(bouton.hasAttribute('disabled')).toBe(false)
    await act(async () => { bouton.click() })
    await waitFor(() => expect(faux.rpcs).toHaveLength(1))
    expect(faux.rpcs[0]).toEqual({ nom: 'rapprocher_cotisation', args: expect.objectContaining({ p_cotisation_id: 'cot-1' }) })
  })

  it('l’échéance choisie à la main le dit sous la liste, avant « Associer »', async () => {
    // Un montant qui ne correspond pas : rien n'est proposé, le choix à la main l'offre.
    preparer({ montant: -250 })
    rendre(TRESORERIE, false, [2025])
    await ouvrir('PRLV URSSAF')
    expect(avis()).toHaveLength(0)
    const liste = within(volet()).getByLabelText('Échéance de cotisation') as HTMLSelectElement
    await act(async () => { fireEvent.change(liste, { target: { value: 'cot-1' } }) })
    const champ = liste.closest('.field') as HTMLElement
    expect(champ.querySelector('[data-avis="changement-d-exercice"]')?.textContent).toMatch(AVANT)
    expect(within(champ).getByRole('button', { name: 'Associer' }).hasAttribute('disabled')).toBe(false)
  })

  it('l’échéance rapprochée le dit avant « Annuler le rapprochement », qui part quand même', async () => {
    preparer({ statut: 'rapprochee', cotisation_id: 'cot-1' })
    rendre(TRESORERIE, false, [2025])
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await ouvrir('PRLV URSSAF')
    expect(avis()).toHaveLength(1)
    expect(avis()[0].textContent).toMatch(APRES)
    await act(async () => { within(volet()).getByRole('button', { name: 'Annuler le rapprochement' }).click() })
    await waitFor(() => expect(faux.rpcs).toEqual([{ nom: 'retirer_rapprochement_cotisation', args: { p_ligne_bancaire_id: 'ligne-1' } }]))
  })

  it('rien ne se dit sur un exercice ouvert, ni sur des échéances lues en partie', async () => {
    preparer()
    rendre(TRESORERIE, false, [])
    await ouvrir('PRLV URSSAF')
    expect(within(volet()).getByRole('heading', { name: 'Échéance proposée' })).toBeTruthy()
    expect(avis()).toHaveLength(0)
    cleanup()

    preparer({ statut: 'rapprochee', cotisation_id: 'cot-1' })
    rendre(TRESORERIE, false, [])
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await ouvrir('PRLV URSSAF')
    expect(within(volet()).getByRole('heading', { name: 'Rapproché avec' })).toBeTruthy()
    expect(avis()).toHaveLength(0)
    cleanup()

    // La seconde échéance n'est pas lue : ce qu'elle dirait des paiements n'est pas connu, et rien ne s'affirme.
    preparer()
    faux.cotisations = [echeance(), echeance({ id: 'cot-2', echeance: '2025-11-30', montant_appele: 80 })]
    faux.muet = { cotisations_declarees: 1 }
    rendre(TRESORERIE, false, [2025])
    await ouvrir('PRLV URSSAF')
    expect(within(volet()).getByRole('heading', { name: 'Échéance proposée' })).toBeTruthy()
    expect(avis()).toHaveLength(0)
  })

  it('rien non plus sur un mouvement figé par la validation : aucun geste ne s’y offre', async () => {
    preparer({ date: '2025-12-30' })
    rendre(TRESORERIE, false, [2025])
    await ouvrir('PRLV URSSAF')
    expect(within(volet()).getByRole('heading', { name: 'Échéance proposée' })).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: 'Associer cette échéance' })).toBeNull()
    expect(avis()).toHaveLength(0)
    cleanup()

    preparer({ statut: 'rapprochee', cotisation_id: 'cot-1', date: '2025-12-31' })
    rendre(TRESORERIE, false, [2025])
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await ouvrir('PRLV URSSAF')
    expect(within(volet()).getByRole('heading', { name: 'Rapproché avec' })).toBeTruthy()
    expect(avis()).toHaveLength(0)
  })
})

describe('BanqueTab — une échéance d’emprunt se découpe et s’écrit', () => {
  // 12 000 € à 3,6 % sur 24 mois depuis le 5 janvier 2025 : mensualité 518,97 €, et l'échéance 1 (5 février)
  // porte 36,00 € d'intérêts pour 482,97 € de capital ; l'échéance 3 (5 avril), 33,10 € pour 485,87 €.
  const EMPRUNT: Emprunt = {
    id: 'emp-1', dossier_id: 'dossier-de-test', nom: 'Prêt matériel', organisme_preteur: 'Banque du Midi',
    capital_initial: 12000, taux_annuel: 3.6, date_debut: '2025-01-05', duree_mois: 24, created_at: '2025-01-05T10:00:00Z', updated_at: '2025-01-05T10:00:00Z',
  }
  // Le prélèvement porte 21,03 € de plus que l'échéance : l'assurance de l'emprunteur.
  const ECHEANCE = { libelle: 'PRLV ECHEANCE PRET', montant: -540, date: '2025-02-06' }
  const RAPPROCHEE: Partial<LigneBancaire> = {
    ...ECHEANCE, statut: 'rapprochee', emprunt_id: 'emp-1', emprunt_echeance: 1, emprunt_interets: 36, emprunt_assurance: 21.03,
  }

  function preparer(ligne: Partial<LigneBancaire> = ECHEANCE) {
    reinitialiser()
    faux.pieces = []
    faux.emprunts = [EMPRUNT]
    faux.lignes = [ligneDeTest({ ...ECHEANCE, ...ligne })]
  }
  const champ = (nom: string) => within(volet()).getByLabelText(nom) as HTMLInputElement
  const saisir = (nom: string, valeur: string) => fireEvent.change(champ(nom), { target: { value: valeur } })
  const rapprochements = () => faux.rpcs.filter((r) => r.nom === 'rapprocher_echeance_emprunt')
  async function voirLesRapproches() {
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
  }

  // fiche-mouvement-2#2 : les échéances d'un dossier repris, ignorées avant les à-nouveaux, ne rendent pas « ne pas
  // comptabiliser » principal sur l'échéance que la fiche propose.
  it('une échéance d’emprunt plausible n’est pas proposée à l’ignorer comme les précédents', async () => {
    preparer({ ...ECHEANCE, date: '2025-04-06' })
    faux.lignes.push(
      ligneDeTest({ id: 'avant-1', ...ECHEANCE, date: '2025-02-06', statut: 'ignoree' }),
      ligneDeTest({ id: 'avant-2', ...ECHEANCE, date: '2025-03-06', statut: 'ignoree' }),
    )
    rendre()
    await ouvrir('PRLV ECHEANCE PRET')
    expect(within(volet()).getByText('Échéance d’emprunt proposée')).toBeTruthy()
    expect(within(volet()).queryAllByRole('button', { name: /comme les 2 précédents/ })).toHaveLength(0)
  })

  it('propose l’échéance à laquelle le paiement ressemble, et ne l’écrit qu’au clic, par la base', async () => {
    preparer()
    rendre()
    await ouvrir('PRLV ECHEANCE PRET')
    expect(within(volet()).getByText('Échéance d’emprunt proposée')).toBeTruthy()
    expect(champ('Échéance n°').value).toBe('1')
    expect(champ('Intérêts (661100)').value).toBe('36,00')
    expect(champ('Assurance (616800)').value).toBe('21,03')
    expect(within(volet()).getByText(/L’échéancier prévoit 518,97.*le 05\/02\/2025.*21,03.*de plus/)).toBeTruthy()
    expect(within(volet()).getByText(/Capital remboursé/).textContent).toMatch(/482,97/)
    // Ce que l'affectation coûterait, dit sous « Sans justificatif » ; et une proposition existe, donc
    // l'écran ne dit pas qu'il n'y en a aucune.
    expect(within(volet()).getByText(/ressemble à une échéance d’emprunt \(ci-dessus\) : affecté à une catégorie, son capital compterait en charge/)).toBeTruthy()
    expect(within(volet()).queryByText('Aucune pièce proposée pour ce mouvement.')).toBeNull()
    expect(faux.rpcs).toEqual([])

    await act(async () => { within(volet()).getByRole('button', { name: 'Rapprocher de cette échéance' }).click() })

    expect(faux.rpcs).toEqual([{
      nom: 'rapprocher_echeance_emprunt',
      args: {
        p_ligne_bancaire_id: 'ligne-1', p_emprunt_id: 'emp-1', p_echeance: 1, p_interets: 36, p_assurance: 21.03,
        p_ecritures: [
          { compte: '164000', sens: 'debit', montant: 482.97, libelle: 'PRLV ECHEANCE PRET' },
          { compte: '661100', sens: 'debit', montant: 36, libelle: 'PRLV ECHEANCE PRET' },
          { compte: '616800', sens: 'debit', montant: 21.03, libelle: 'PRLV ECHEANCE PRET' },
          { compte: '512000', sens: 'credit', montant: 540, libelle: 'PRLV ECHEANCE PRET' },
        ],
      },
    }])
    // Jamais une mise à jour directe de la ligne : le rapprochement et son écriture partent ensemble.
    expect(faux.updatesLignes).toEqual([])
    // La fiche RESTE sur le mouvement, dans son nouvel état.
    await waitFor(() => expect(within(volet()).getByText('Échéance n° 1 — Prêt matériel')).toBeTruthy())
    expect(within(volet()).getByRole('button', { name: 'Annuler le rapprochement' })).toBeTruthy()
  })

  it('changer de numéro repropose les intérêts de ce mois-là, sans rien écrire', async () => {
    preparer()
    rendre()
    await ouvrir('PRLV ECHEANCE PRET')
    saisir('Échéance n°', '3')
    expect(champ('Intérêts (661100)').value).toBe('33,10')
    expect(champ('Assurance (616800)').value).toBe('21,03')
    expect(within(volet()).getByText(/L’échéancier prévoit 518,97.*le 05\/04\/2025/)).toBeTruthy()
    // Loin du mouvement, c'est dit : une échéance éloignée d'un mois n'est sans doute pas la bonne.
    expect(within(volet()).getByText(/Cette échéance tombe à 58 jours du mouvement/)).toBeTruthy()
    expect(faux.rpcs).toEqual([])
    await act(async () => { within(volet()).getByRole('button', { name: 'Rapprocher de cette échéance' }).click() })
    expect(rapprochements()[0].args).toMatchObject({ p_echeance: 3, p_interets: 33.1, p_assurance: 21.03 })
  })

  it('corriger les montants recalcule le capital, et refuse ce que la base refuserait', async () => {
    preparer()
    rendre()
    await ouvrir('PRLV ECHEANCE PRET')
    saisir('Intérêts (661100)', '30.5')
    expect(within(volet()).getByText(/Capital remboursé/).textContent).toMatch(/488,47/)

    saisir('Intérêts (661100)', '600')
    expect(within(volet()).getByText(/Découpage impossible : les intérêts et l’assurance sont positifs, au centime, et ne dépassent pas le prélèvement/)).toBeTruthy()
    expect(within(volet()).queryByText(/Capital remboursé/)).toBeNull()
    const bouton = within(volet()).getByRole('button', { name: 'Rapprocher de cette échéance' })
    expect(bouton.hasAttribute('disabled')).toBe(true)

    saisir('Intérêts (661100)', '36')
    saisir('Assurance (616800)', '')
    expect(within(volet()).getByText('Saisissez les intérêts et l’assurance — 0 s’il n’y en a pas.')).toBeTruthy()
    expect(bouton.hasAttribute('disabled')).toBe(true)
    await act(async () => { bouton.click() })
    expect(faux.rpcs).toEqual([])

    saisir('Assurance (616800)', '0')
    expect(bouton.hasAttribute('disabled')).toBe(false)
  })

  it('refuse une échéance déjà payée par un autre mouvement, en disant lequel', async () => {
    preparer({ ...ECHEANCE, date: '2025-03-06' })
    faux.lignes.push(ligneDeTest({ ...RAPPROCHEE, id: 'ligne-payee', date: '2025-02-05', libelle: 'PRLV ECHEANCE PRET FEVRIER' }))
    rendre()
    await ouvrir('PRLV ECHEANCE PRET')
    // L'échéance 1 est payée : c'est la 2 qui est proposée.
    expect(champ('Échéance n°').value).toBe('2')
    saisir('Échéance n°', '1')
    expect(within(volet()).getByText('L’échéance n° 1 de cet emprunt est déjà rapprochée du mouvement du 05/02/2025.')).toBeTruthy()
    expect(within(volet()).getByRole('button', { name: 'Rapprocher de cette échéance' }).hasAttribute('disabled')).toBe(true)
  })

  it('un paiement qui ne ressemble à aucune échéance garde le geste, replié', async () => {
    preparer({ libelle: 'PRLV SEPA TRANSMEDICAL', montant: -38.4, date: '2025-02-06' })
    rendre()
    await ouvrir('PRLV SEPA TRANSMEDICAL')
    expect(within(volet()).queryByText('Échéance d’emprunt proposée')).toBeNull()
    expect(within(volet()).getByText('Aucune pièce proposée pour ce mouvement.')).toBeTruthy()
    expect(within(volet()).queryByText(/ressemble à une échéance/)).toBeNull()
    expect(within(volet()).queryByLabelText('Échéance n°')).toBeNull()

    await act(async () => { within(volet()).getByRole('button', { name: 'Rapprocher d’un emprunt…' }).click() })
    // Le seul emprunt du dossier est choisi, et son échéance la plus proche proposée — ramenée à ce que le
    // prélèvement peut porter, et l'écart dit.
    expect((within(volet()).getByLabelText('Emprunt') as HTMLSelectElement).value).toBe('emp-1')
    expect(champ('Échéance n°').value).toBe('1')
    expect(champ('Intérêts (661100)').value).toBe('36,00')
    expect(champ('Assurance (616800)').value).toBe('0,00')
    expect(within(volet()).getByText(/Le prélèvement est inférieur de 480,57/)).toBeTruthy()
    await act(async () => { within(volet()).getByRole('button', { name: 'Rapprocher de cette échéance' }).click() })
    expect(rapprochements()).toHaveLength(1)
  })

  it('un déblocage : les fonds reçus, au crédit du 164', async () => {
    preparer({ libelle: 'VIR DEBLOCAGE PRET', montant: 12000, date: '2025-01-07' })
    rendre()
    await ouvrir('VIR DEBLOCAGE PRET')
    expect(within(volet()).getByText('Déblocage d’emprunt proposé')).toBeTruthy()
    expect(within(volet()).queryByLabelText('Échéance n°')).toBeNull()
    expect(within(volet()).getByText(/ressemble au déblocage d’un emprunt \(ci-dessus\) : affecté à une catégorie, il compterait en recette/)).toBeTruthy()
    await act(async () => { within(volet()).getByRole('button', { name: 'Rapprocher du déblocage' }).click() })
    expect(faux.rpcs).toEqual([{
      nom: 'rapprocher_echeance_emprunt',
      args: {
        p_ligne_bancaire_id: 'ligne-1', p_emprunt_id: 'emp-1', p_echeance: null, p_interets: 0, p_assurance: 0,
        p_ecritures: [
          { compte: '164000', sens: 'credit', montant: 12000, libelle: 'Crédit du relevé du 07/01/2025' },
          { compte: '512000', sens: 'debit', montant: 12000, libelle: 'Crédit du relevé du 07/01/2025' },
        ],
      },
    }])
    await waitFor(() => expect(within(volet()).getByText('Déblocage d’emprunt — Prêt matériel')).toBeTruthy())
  })

  it('n’écrit qu’une fois, même sur trois clics rapprochés', async () => {
    preparer()
    rendre()
    await ouvrir('PRLV ECHEANCE PRET')
    const bouton = within(volet()).getByRole('button', { name: 'Rapprocher de cette échéance' })
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(rapprochements()).toHaveLength(1)
  })

  // Relâché avant la relecture, le verrou laisserait le formulaire cliquable sur un mouvement déjà
  // rapproché : un second clic réécrirait le rapprochement. Le bouton le montre.
  it('reste verrouillé tant que la relecture du relevé n’est pas revenue', async () => {
    preparer()
    rendre()
    await ouvrir('PRLV ECHEANCE PRET')
    faux.retenirLectureLignes = true
    await act(async () => { within(volet()).getByRole('button', { name: 'Rapprocher de cette échéance' }).click() })
    expect(within(volet()).getByRole('button', { name: 'Rapprocher de cette échéance' }).hasAttribute('disabled')).toBe(true)
    await act(async () => { faux.resoudreLectureLignes?.() })
    await waitFor(() => expect(within(volet()).getByText('Échéance n° 1 — Prêt matériel')).toBeTruthy())
  })

  it('un refus de la base se dit, et le mouvement reste à traiter', async () => {
    preparer()
    faux.erreurRpc = 'refus simulé'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir('PRLV ECHEANCE PRET')
    await act(async () => { within(volet()).getByRole('button', { name: 'Rapprocher de cette échéance' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/Le rapprochement de l'emprunt n'a pas pu être enregistré : refus simulé/)))
    expect(within(volet()).getByText('Non rapproché')).toBeTruthy()
  })

  it('la liste dit l’échéance et l’emprunt, jamais un « Rapproché » nu ni « sans justificatif »', async () => {
    preparer(RAPPROCHEE)
    rendre()
    await voirLesRapproches()
    expect(await screen.findByText('Échéance n° 1 — Prêt matériel')).toBeTruthy()
    expect(screen.queryByText(/^Rapproché$/)).toBeNull()
    expect(screen.queryByText('Rapproché sans justificatif')).toBeNull()
  })

  it('la fiche montre le découpage, et annulez le rapprochement par la base', async () => {
    preparer(RAPPROCHEE)
    rendre()
    await voirLesRapproches()
    await ouvrir('PRLV ECHEANCE PRET')
    const decoupage = within(volet()).getByText('Capital remboursé (164000)').closest('dl')
    expect(decoupage?.textContent).toMatch(/Capital remboursé \(164000\)482,97.*Intérêts \(661100\)36,00.*Assurance \(616800\)21,03/)
    expect(within(volet()).queryByText('Rapproché avec')).toBeNull()
    expect(within(volet()).queryByText(/^Rapproché$/)).toBeNull()
    await act(async () => { within(volet()).getByRole('button', { name: 'Annuler le rapprochement' }).click() })
    await waitFor(() => expect(within(volet()).getByText('Non rapproché')).toBeTruthy())
    expect(faux.rpcs).toEqual([{ nom: 'retirer_echeance_emprunt', args: { p_ligne_bancaire_id: 'ligne-1' } }])
    expect(faux.updatesLignes).toEqual([])
  })

  it('dit une annulation que la base refuse, et le mouvement reste rapproché', async () => {
    preparer(RAPPROCHEE)
    faux.erreurRpc = 'refus simulé'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await voirLesRapproches()
    await ouvrir('PRLV ECHEANCE PRET')
    await act(async () => { within(volet()).getByRole('button', { name: 'Annuler le rapprochement' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/Le rapprochement de l'emprunt n'a pas pu être annulé : refus simulé/)))
    expect(within(volet()).getByText('Échéance n° 1 — Prêt matériel')).toBeTruthy()
  })

  it('corrigez le découpage d’une échéance déjà rapprochée, depuis celui que la base garde', async () => {
    preparer(RAPPROCHEE)
    rendre()
    await voirLesRapproches()
    await ouvrir('PRLV ECHEANCE PRET')
    expect(within(volet()).queryByLabelText('Intérêts (661100)')).toBeNull()
    await act(async () => { within(volet()).getByRole('button', { name: 'Corriger le découpage…' }).click() })
    expect(champ('Échéance n°').value).toBe('1')
    expect(champ('Intérêts (661100)').value).toBe('36,00')
    expect(champ('Assurance (616800)').value).toBe('21,03')
    saisir('Intérêts (661100)', '35')
    await act(async () => { within(volet()).getByRole('button', { name: 'Enregistrer le découpage' }).click() })
    expect(rapprochements()[0].args).toMatchObject({
      p_echeance: 1, p_interets: 35, p_assurance: 21.03,
      p_ecritures: [
        { compte: '164000', sens: 'debit', montant: 483.97, libelle: 'PRLV ECHEANCE PRET' },
        { compte: '661100', sens: 'debit', montant: 35, libelle: 'PRLV ECHEANCE PRET' },
        { compte: '616800', sens: 'debit', montant: 21.03, libelle: 'PRLV ECHEANCE PRET' },
        { compte: '512000', sens: 'credit', montant: 540, libelle: 'PRLV ECHEANCE PRET' },
      ],
    })
  })

  // Le découpage de départ d'une correction est celui que la BASE GARDE, validé sur le tableau de la
  // banque — pas la proposition de l'échéancier. Dans le cas ci-dessus les deux coïncident, et c'est ce qui
  // laissait passer la mutation qui repart de la proposition : d'où des montants qui s'en écartent.
  it('repart du découpage gardé, même quand il s’écarte de l’échéancier', async () => {
    preparer({ ...RAPPROCHEE, emprunt_interets: 35.1, emprunt_assurance: 22 })
    rendre()
    await voirLesRapproches()
    await ouvrir('PRLV ECHEANCE PRET')
    await act(async () => { within(volet()).getByRole('button', { name: 'Corriger le découpage…' }).click() })
    expect(champ('Intérêts (661100)').value).toBe('35,10')
    expect(champ('Assurance (616800)').value).toBe('22,00')
  })

  it('dit qu’une échéance rapprochée désigne un emprunt qui n’a pas été lu', async () => {
    preparer(RAPPROCHEE)
    faux.emprunts = []
    rendre()
    await voirLesRapproches()
    await ouvrir('PRLV ECHEANCE PRET')
    expect(within(volet()).getByText('L’emprunt rapproché ne figure pas parmi les emprunts lus.')).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: 'Corriger le découpage…' })).toBeNull()
  })

  it('la liste signale un paiement qui ressemble à une échéance', async () => {
    preparer()
    faux.lignes.push(ligneDeTest({ id: 'autre', libelle: 'PRLV SEPA TRANSMEDICAL', montant: -38.4, date: '2025-02-06' }))
    rendre()
    const ligne = (await screen.findAllByText('PRLV ECHEANCE PRET')).find((e) => e.closest('tr')?.classList.contains('clickable'))
    expect(ligne?.closest('tr')?.textContent).toMatch(/Non rapproché · suggestion/)
    const autre = (await screen.findAllByText('PRLV SEPA TRANSMEDICAL')).find((e) => e.closest('tr')?.classList.contains('clickable'))
    expect(autre?.closest('tr')?.textContent).not.toMatch(/suggestion/)
  })

  it('un dossier sans emprunt ne parle pas d’emprunt', async () => {
    preparer()
    faux.emprunts = []
    rendre()
    await ouvrir('PRLV ECHEANCE PRET')
    expect(within(volet()).queryByText(/emprunt/i)).toBeNull()
  })

  const FRAIS = categorieDeTest()
  function preparerLot() {
    preparer({ libelle: 'PRLV BANQUE DU MIDI ECHEANCE' })
    faux.categories = [FRAIS]
    faux.lignes.push(ligneDeTest({ id: 'l-frais', libelle: 'FRAIS BANQUE DU MIDI', montant: -8.5, date: '2025-02-10' }))
    faux.reglesAffectation = [regleDeTest({ motif: 'banque du midi', sens: 'decaissement', categorie_id: 'cat-frais' })]
  }

  // Une règle au nom de la banque désigne ses frais ET ses échéances : affectée en lot à « Frais
  // bancaires », l'échéance y porterait son capital en charge.
  it('écarte du lot des règles un paiement qui ressemble à une échéance, et le dit', async () => {
    preparerLot()
    rendre()
    expect(await screen.findByText('Affectations proposées par vos règles (1)')).toBeTruthy()
    expect(screen.getByText(/1 mouvement à rapprocher plutôt qu'affecter/)).toBeTruthy()
    expect(screen.getByText(/Il ressemble à l’échéance n° 1 de l’emprunt « Prêt matériel » : à rapprocher de l’emprunt, pas à affecter/)).toBeTruthy()
    await act(async () => { screen.getByRole('button', { name: 'Affecter ce mouvement' }).click() })
    const envoi = faux.rpcs.find((r) => r.nom === 'affecter_mouvements_bancaires')
    expect(envoi).toBeTruthy()
    expect((envoi!.args.p_affectations as { ligne_bancaire_id: string }[]).map((a) => a.ligne_bancaire_id)).toEqual(['l-frais'])
  })

  it('suspend le lot sur une lecture partielle des emprunts, et le dit — jusque dans la fiche', async () => {
    preparerLot()
    faux.muet = { emprunts: 0 }
    rendre()
    expect(await screen.findByText(/Les emprunts n'ont pas pu être lus en entier/)).toBeTruthy()
    expect(screen.getByText(/Affectation en lot suspendue/)).toBeTruthy()
    // Sans les emprunts, l'échéance n'est plus reconnue : le lot la proposerait avec les frais — c'est
    // précisément ce que la suspension empêche d'écrire.
    const bouton = screen.getByRole('button', { name: 'Affecter les 2' })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    await act(async () => { bouton.click() })
    expect(faux.rpcs.filter((r) => r.nom === 'affecter_mouvements_bancaires')).toEqual([])
    await ouvrir('PRLV BANQUE DU MIDI ECHEANCE')
    expect(within(volet()).getByText(/La liste des emprunts n’a pas pu être lue en entier/)).toBeTruthy()
  })
})

describe('BanqueTab — ventiler un mouvement sur plusieurs comptes', () => {
  const TELEPHONE = categorieDeTest({
    id: 'cat-tel', code: 'telephone', libelle: 'Téléphone', ordre: 40, compte_comptable: '626000',
    poste_2035: 'Frais postaux et de télécommunications',
  })
  const FRAIS = categorieDeTest()
  const RECETTES = categorieDeTest({
    id: 'cat-recettes', code: 'ventes_prestations', libelle: 'Ventes / prestations', ordre: 10,
    compte_comptable: '706000', poste_2035: 'Recettes',
  })
  const PARTS: VentilationBancaire[] = [
    {
      id: 'part-1', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'ligne-1', categorie_id: 'cat-tel', part_personnelle: false,
      montant: -84, taux_tva: null, created_at: '2025-06-02T10:00:00Z',
    },
    {
      id: 'part-2', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'ligne-1', categorie_id: null, part_personnelle: true,
      montant: -36, taux_tva: null, created_at: '2025-06-02T10:00:00Z',
    },
  ]
  const VENTILEE: Partial<LigneBancaire> = { statut: 'rapprochee', ventilee: true, id_externe: null }

  function preparer(ligne: Partial<LigneBancaire> = {}, parts: VentilationBancaire[] = []) {
    reinitialiser()
    faux.pieces = []
    faux.categories = [TELEPHONE, FRAIS, RECETTES]
    faux.lignes = [ligneDeTest({ libelle: 'PRLV OPERATEUR MOBILE', montant: -120, ...ligne })]
    faux.ventilations = parts
  }
  async function voirLesRapproches() {
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
  }
  async function deplier() {
    await act(async () => { within(volet()).getByRole('button', { name: 'Ventiler sur plusieurs comptes…' }).click() })
  }
  function saisir(numero: number, cible: string, montant: string) {
    fireEvent.change(within(volet()).getByLabelText(`Compte de la part ${numero}`), { target: { value: cible } })
    fireEvent.change(within(volet()).getByLabelText(`Montant de la part ${numero}`), { target: { value: montant } })
  }
  const ventilations = () => faux.rpcs.filter((r) => r.nom === 'ventiler_mouvement_bancaire')

  it('ne ventile qu’au clic, par la base, et reste sur le mouvement ventilé', async () => {
    preparer()
    rendre()
    await ouvrir('PRLV OPERATEUR MOBILE')
    await deplier()
    saisir(1, 'cat-tel', '84')
    saisir(2, 'dirigeant', '36')
    expect(within(volet()).getByText('Les parts font le mouvement.')).toBeTruthy()
    expect(faux.rpcs).toEqual([])
    await act(async () => { within(volet()).getByRole('button', { name: 'Ventiler' }).click() })

    await waitFor(() => expect(within(volet()).getByText('Ventilé sur 2 comptes')).toBeTruthy())
    expect(faux.rpcs).toEqual([{
      nom: 'ventiler_mouvement_bancaire',
      args: {
        p_ligne_bancaire_id: 'ligne-1',
        // Signées comme le relevé : l'opérateur a saisi « 84 » et « 36 » dans le sens du paiement.
        p_parts: [
          { categorie_id: 'cat-tel', part_personnelle: false, montant: -84, taux_tva: null },
          { categorie_id: null, part_personnelle: true, montant: -36, taux_tva: null },
        ],
        p_ecritures: [
          { compte: '626000', sens: 'debit', montant: 84, libelle: 'PRLV OPERATEUR MOBILE' },
          { compte: '108000', sens: 'debit', montant: 36, libelle: 'PRLV OPERATEUR MOBILE' },
          { compte: '512000', sens: 'credit', montant: 120, libelle: 'PRLV OPERATEUR MOBILE' },
        ],
      },
    }])
    // Jamais une mise à jour directe de la ligne : la ventilation, ses parts et son écriture partent ensemble.
    expect(faux.updatesLignes).toEqual([])
    const parts = within(volet()).getByText('Téléphone (626000)').closest('dl')
    expect(parts?.textContent).toMatch(/Téléphone \(626000\)84,00.*Part personnelle \(108000\)36,00/)
    expect(within(volet()).getByRole('button', { name: 'Annuler la ventilation' })).toBeTruthy()
  })

  it('en engagement, la part personnelle va au compte choisi pour le dirigeant', async () => {
    preparer()
    rendre(ENGAGEMENT)
    await ouvrir('PRLV OPERATEUR MOBILE')
    await deplier()
    saisir(1, 'cat-tel', '84')
    saisir(2, 'dirigeant', '36')
    expect(within(volet()).getByText(/La part personnelle s’écrit sur le compte 455000/)).toBeTruthy()
    await act(async () => { within(volet()).getByRole('button', { name: 'Ventiler' }).click() })
    expect((ventilations()[0].args.p_ecritures as { compte: string }[]).map((e) => e.compte)).toEqual(['626000', '455000', '512000'])
  })

  it('demande chaque part avant de crier à l’erreur, puis dit le reste à ventiler', async () => {
    preparer()
    rendre()
    await ouvrir('PRLV OPERATEUR MOBILE')
    await deplier()
    const bouton = () => within(volet()).getByRole('button', { name: 'Ventiler' })
    // Deux lignes vides : une consigne, pas une faute.
    expect(within(volet()).getByText('Choisissez le compte et le montant de chaque part.')).toBeTruthy()
    expect(within(volet()).queryByText(/Chaque part/)).toBeNull()
    expect(bouton().hasAttribute('disabled')).toBe(true)
    saisir(1, 'cat-tel', '84')
    saisir(2, 'dirigeant', '30')
    expect(within(volet()).getByText(/Reste à ventiler : 6,00/)).toBeTruthy()
    expect(within(volet()).getByText(/Les parts font 114,00.*au lieu des 120,00.*du mouvement\./)).toBeTruthy()
    expect(bouton().hasAttribute('disabled')).toBe(true)
    saisir(2, 'dirigeant', '40')
    expect(within(volet()).getByText(/Les parts dépassent le mouvement de 4,00/)).toBeTruthy()
    expect(bouton().hasAttribute('disabled')).toBe(true)
    saisir(2, 'dirigeant', '36')
    expect(bouton().hasAttribute('disabled')).toBe(false)
  })

  it('la remise nette de sa commission : un montant négatif va en sens inverse', async () => {
    preparer({ libelle: 'REMISE CB', montant: 95 })
    rendre()
    await ouvrir('REMISE CB')
    await deplier()
    saisir(1, 'cat-recettes', '100')
    saisir(2, 'cat-frais', '-5')
    // Ni l'une ni l'autre ne diminue sa catégorie : aucune mise en garde.
    expect(within(volet()).queryByText(/diminue/)).toBeNull()
    await act(async () => { within(volet()).getByRole('button', { name: 'Ventiler' }).click() })
    expect(ventilations()[0].args).toMatchObject({
      p_parts: [
        { categorie_id: 'cat-recettes', part_personnelle: false, montant: 100 },
        { categorie_id: 'cat-frais', part_personnelle: false, montant: -5 },
      ],
      p_ecritures: [
        { compte: '706000', sens: 'credit', montant: 100 },
        { compte: '627000', sens: 'debit', montant: 5 },
        { compte: '512000', sens: 'debit', montant: 95 },
      ],
    })
  })

  it('nomme une part qui diminue sa catégorie, sans la refuser — c’est un remboursement', async () => {
    preparer({ libelle: 'REMISE CB', montant: 95 })
    rendre()
    await ouvrir('REMISE CB')
    await deplier()
    saisir(1, 'cat-recettes', '90')
    saisir(2, 'cat-frais', '5')
    expect(within(volet()).getByText(/La part « Frais bancaires » diminue sa catégorie au lieu de l’augmenter/)).toBeTruthy()
    expect(within(volet()).getByRole('button', { name: 'Ventiler' }).hasAttribute('disabled')).toBe(false)
  })

  it('sur un dossier assujetti, une part de recette demande son taux, et s’écrit au hors taxe avec sa TVA', async () => {
    preparer({ libelle: 'REMISE CB', montant: 95 })
    rendre(TRESORERIE, true)
    await ouvrir('REMISE CB')
    await deplier()
    saisir(1, 'cat-recettes', '100')
    saisir(2, 'cat-frais', '-5')
    // Le taux de la recette manque : le bouton attend, et le formulaire pose la question. La commission, une
    // dépense, n'en demande pas.
    expect(within(volet()).getByText('Choisissez le taux de TVA de chaque part de recette : le relevé ne le dit pas.')).toBeTruthy()
    expect(within(volet()).getByRole('button', { name: 'Ventiler' }).hasAttribute('disabled')).toBe(true)
    expect(within(volet()).queryByLabelText('Taux de TVA de la part 2')).toBeNull()
    expect(faux.rpcs).toEqual([])

    fireEvent.change(within(volet()).getByLabelText('Taux de TVA de la part 1'), { target: { value: '20' } })
    expect(within(volet()).getByText(/hors taxe 83,33.*TVA 16,67/)).toBeTruthy()
    await act(async () => { within(volet()).getByRole('button', { name: 'Ventiler' }).click() })
    expect(ventilations()).toEqual([{
      nom: 'ventiler_mouvement_bancaire',
      args: {
        p_ligne_bancaire_id: 'ligne-1',
        p_parts: [
          { categorie_id: 'cat-recettes', part_personnelle: false, montant: 100, taux_tva: 20 },
          { categorie_id: 'cat-frais', part_personnelle: false, montant: -5, taux_tva: null },
        ],
        p_ecritures: [
          { compte: '706000', sens: 'credit', montant: 83.33, libelle: 'Crédit du relevé du 02/06/2025' },
          { compte: '445710', sens: 'credit', montant: 16.67, libelle: 'Crédit du relevé du 02/06/2025' },
          { compte: '627000', sens: 'debit', montant: 5, libelle: 'Crédit du relevé du 02/06/2025' },
          { compte: '512000', sens: 'debit', montant: 95, libelle: 'Crédit du relevé du 02/06/2025' },
        ],
      },
    }])
  })

  it('un taux choisi pour une recette ne part pas avec la part si elle devient une dépense', async () => {
    preparer({ libelle: 'REMISE CB', montant: 95 })
    rendre(TRESORERIE, true)
    await ouvrir('REMISE CB')
    await deplier()
    saisir(1, 'cat-recettes', '100')
    fireEvent.change(within(volet()).getByLabelText('Taux de TVA de la part 1'), { target: { value: '20' } })
    saisir(1, 'cat-tel', '100')
    saisir(2, 'cat-frais', '-5')
    await act(async () => { within(volet()).getByRole('button', { name: 'Ventiler' }).click() })
    expect((ventilations()[0].args.p_parts as { taux_tva: number | null }[]).map((p) => p.taux_tva)).toEqual([null, null])
  })

  it('sur un dossier exonéré, aucune part ne demande de taux', async () => {
    preparer({ libelle: 'REMISE CB', montant: 95 })
    rendre()
    await ouvrir('REMISE CB')
    await deplier()
    saisir(1, 'cat-recettes', '100')
    saisir(2, 'cat-frais', '-5')
    expect(within(volet()).queryByLabelText('Taux de TVA de la part 1')).toBeNull()
    expect(within(volet()).getByRole('button', { name: 'Ventiler' }).hasAttribute('disabled')).toBe(false)
  })

  it('la liste montre « TVA à choisir » sur un mouvement ventilé dont une part de recette n’a pas de taux, sur un dossier assujetti', async () => {
    const parts = (taux: number | null): VentilationBancaire[] => [
      { ...PARTS[0], categorie_id: 'cat-recettes', montant: 100, taux_tva: taux },
      { ...PARTS[1], categorie_id: 'cat-frais', part_personnelle: false, montant: -5 },
    ]
    const ligne = () => screen.getAllByText('REMISE CB').find((e) => e.closest('tr')?.classList.contains('clickable'))!.closest('tr')!
    preparer({ ...VENTILEE, libelle: 'REMISE CB', montant: 95 }, parts(null))
    rendre(TRESORERIE, true)
    await voirLesRapproches()
    await waitFor(() => expect(ligne().textContent).toMatch(/Ventilé sur 2 comptes/))
    expect(ligne().textContent).toMatch(/TVA à choisir/)
    cleanup()

    // Le garde symétrique : la part porte son taux.
    preparer({ ...VENTILEE, libelle: 'REMISE CB', montant: 95 }, parts(20))
    rendre(TRESORERIE, true)
    await voirLesRapproches()
    await waitFor(() => expect(ligne().textContent).toMatch(/Ventilé sur 2 comptes/))
    expect(ligne().textContent).not.toMatch(/TVA à choisir/)
    cleanup()

    // Et sur un dossier exonéré, rien à choisir.
    preparer({ ...VENTILEE, libelle: 'REMISE CB', montant: 95 }, parts(null))
    rendre()
    await voirLesRapproches()
    await waitFor(() => expect(ligne().textContent).toMatch(/Ventilé sur 2 comptes/))
    expect(ligne().textContent).not.toMatch(/TVA à choisir/)
  })

  it('la fiche d’un mouvement ventilé dit le taux de chaque part de recette, et nomme celle qui n’en a pas', async () => {
    const parts = (taux: number | null): VentilationBancaire[] => [
      { ...PARTS[0], categorie_id: 'cat-recettes', montant: 100, taux_tva: taux },
      { ...PARTS[1], categorie_id: 'cat-frais', part_personnelle: false, montant: -5 },
    ]
    preparer({ ...VENTILEE, libelle: 'REMISE CB', montant: 95 }, parts(20))
    rendre(TRESORERIE, true)
    await voirLesRapproches()
    await ouvrir('REMISE CB')
    expect(within(volet()).getByText('Ventes / prestations (706000) · TVA 20 %')).toBeTruthy()
    expect(within(volet()).queryByText(/n’a pas de taux/)).toBeNull()
    cleanup()

    preparer({ ...VENTILEE, libelle: 'REMISE CB', montant: 95 }, parts(null))
    rendre(TRESORERIE, true)
    await voirLesRapproches()
    await ouvrir('REMISE CB')
    expect(within(volet()).getByText(
      'Le dossier est assujetti à la TVA et la part « Ventes / prestations (706000) » n’a pas de taux : sa TVA n’est dans aucune déclaration, et la 2035 la compte en recette. Modifiez la ventilation pour choisir son taux.',
    )).toBeTruthy()
    expect(within(volet()).queryByText(/· TVA/)).toBeNull()
    cleanup()

    // Deux parts de recette sans taux : la phrase les compte.
    preparer({ ...VENTILEE, libelle: 'REMISE CB', montant: 95 }, [
      { ...PARTS[0], categorie_id: 'cat-recettes', montant: 60, taux_tva: null },
      { ...PARTS[1], categorie_id: 'cat-frais', part_personnelle: false, montant: -5 },
      { ...PARTS[1], id: 'part-3', categorie_id: 'cat-formation', part_personnelle: false, montant: 40, taux_tva: null },
    ])
    faux.categories = [...faux.categories, categorieDeTest({
      id: 'cat-formation', code: 'formation', libelle: 'Formations dispensées', ordre: 11, compte_comptable: '706100', poste_2035: 'Recettes',
    })]
    rendre(TRESORERIE, true)
    await voirLesRapproches()
    await ouvrir('REMISE CB')
    expect(within(volet()).getByText(/et 2 parts de recette n’ont pas de taux : leur TVA n’est dans aucune déclaration/)).toBeTruthy()
    cleanup()

    // Le garde symétrique : sur un dossier exonéré, le taux gardé en base ne s'écrit plus — ni montré, ni
    // réclamé.
    preparer({ ...VENTILEE, libelle: 'REMISE CB', montant: 95 }, parts(20))
    rendre()
    await voirLesRapproches()
    await ouvrir('REMISE CB')
    expect(within(volet()).getByText('Ventes / prestations (706000)')).toBeTruthy()
    expect(within(volet()).queryByText(/· TVA/)).toBeNull()
    expect(within(volet()).queryByText(/n’a pas de taux/)).toBeNull()
  })

  it('ajoute et retire une part, jamais en dessous de deux', async () => {
    preparer()
    rendre()
    await ouvrir('PRLV OPERATEUR MOBILE')
    await deplier()
    expect(within(volet()).queryByRole('button', { name: /Retirer la part/ })).toBeNull()
    await act(async () => { within(volet()).getByRole('button', { name: 'Ajouter une part' }).click() })
    saisir(1, 'cat-tel', '60')
    saisir(2, 'cat-frais', '24')
    saisir(3, 'dirigeant', '36')
    expect(within(volet()).getByText('Les parts font le mouvement.')).toBeTruthy()
    await act(async () => { within(volet()).getByRole('button', { name: 'Retirer la part 2' }).click() })
    // La part retirée est bien la deuxième : il reste le téléphone et la part personnelle.
    expect((within(volet()).getByLabelText('Compte de la part 2') as HTMLSelectElement).value).toBe('dirigeant')
    expect(within(volet()).getByText(/Reste à ventiler : 24,00/)).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: /Retirer la part/ })).toBeNull()
  })

  it('ne ventile qu’une fois, même sur trois clics rapprochés', async () => {
    preparer()
    rendre()
    await ouvrir('PRLV OPERATEUR MOBILE')
    await deplier()
    saisir(1, 'cat-tel', '84')
    saisir(2, 'dirigeant', '36')
    const bouton = within(volet()).getByRole('button', { name: 'Ventiler' })
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(ventilations()).toHaveLength(1)
  })

  // Relâché avant la relecture, le verrou laisserait le formulaire cliquable sur un mouvement déjà ventilé.
  it('reste verrouillé tant que la relecture du relevé n’est pas revenue', async () => {
    preparer()
    rendre()
    await ouvrir('PRLV OPERATEUR MOBILE')
    await deplier()
    saisir(1, 'cat-tel', '84')
    saisir(2, 'dirigeant', '36')
    faux.retenirLectureLignes = true
    await act(async () => { within(volet()).getByRole('button', { name: 'Ventiler' }).click() })
    expect(within(volet()).getByRole('button', { name: 'Ventiler' }).hasAttribute('disabled')).toBe(true)
    await act(async () => { faux.resoudreLectureLignes?.() })
    await waitFor(() => expect(within(volet()).getByText('Ventilé sur 2 comptes')).toBeTruthy())
  })

  // LE VERROU EST PARTAGÉ AVEC LES LOTS, comme pour l'affectation.
  it('« Tout rapprocher » en cours retient aussi la ventilation', async () => {
    preparer()
    faux.pieces = [pieceDeTest()]
    faux.lignes = [ligneDeTest(), ligneDeTest({ id: 'ligne-2', libelle: 'PRLV OPERATEUR MOBILE', montant: -120 })]
    rendre()
    await ouvrir('PRLV OPERATEUR MOBILE')
    await deplier()
    saisir(1, 'cat-tel', '84')
    saisir(2, 'dirigeant', '36')
    const ventiler = within(volet()).getByRole('button', { name: 'Ventiler' })
    expect(ventiler.hasAttribute('disabled')).toBe(false)
    await act(async () => { screen.getByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ }).click() })
    expect(ventiler.hasAttribute('disabled')).toBe(true)
    await act(async () => { ventiler.click() })
    expect(ventilations()).toEqual([])
  })

  it('un refus de la base se dit, et le mouvement reste à traiter', async () => {
    preparer()
    faux.erreurRpc = 'refus simulé'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir('PRLV OPERATEUR MOBILE')
    await deplier()
    saisir(1, 'cat-tel', '84')
    saisir(2, 'dirigeant', '36')
    await act(async () => { within(volet()).getByRole('button', { name: 'Ventiler' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/La ventilation n'a pas pu être enregistrée : refus simulé/)))
    expect(within(volet()).getByText('Non rapproché')).toBeTruthy()
  })

  it('ne propose de ventiler ni un mouvement affecté, ni un mouvement de zéro euro', async () => {
    preparer({ statut: 'rapprochee', categorie_id: 'cat-tel' })
    rendre()
    await voirLesRapproches()
    await ouvrir('PRLV OPERATEUR MOBILE')
    expect(within(volet()).queryByRole('button', { name: 'Ventiler sur plusieurs comptes…' })).toBeNull()
    cleanup()
    preparer({ montant: 0 })
    rendre()
    await ouvrir('PRLV OPERATEUR MOBILE')
    expect(within(volet()).queryByRole('button', { name: 'Ventiler sur plusieurs comptes…' })).toBeNull()
  })

  it('la liste dit « Ventilé sur 2 comptes », jamais un « Rapproché » nu ni « sans justificatif »', async () => {
    preparer(VENTILEE, PARTS)
    rendre()
    await voirLesRapproches()
    expect(await screen.findByText('Ventilé sur 2 comptes')).toBeTruthy()
    expect(screen.queryByText(/^Rapproché$/)).toBeNull()
    expect(screen.queryByText('Rapproché sans justificatif')).toBeNull()
  })

  it('la fiche montre les parts dans le sens du mouvement, et annulez la ventilation par la base', async () => {
    preparer(VENTILEE, PARTS)
    rendre()
    await voirLesRapproches()
    await ouvrir('PRLV OPERATEUR MOBILE')
    const parts = within(volet()).getByText('Téléphone (626000)').closest('dl')
    expect(parts?.textContent).toMatch(/Téléphone \(626000\)84,00.*Part personnelle \(108000\)36,00/)
    expect(within(volet()).queryByText('Rapproché avec')).toBeNull()
    expect(within(volet()).queryByText(/^Rapproché$/)).toBeNull()
    await act(async () => { within(volet()).getByRole('button', { name: 'Annuler la ventilation' }).click() })
    await waitFor(() => expect(within(volet()).getByText('Non rapproché')).toBeTruthy())
    expect(faux.rpcs).toEqual([{ nom: 'retirer_ventilation_mouvement_bancaire', args: { p_ligne_bancaire_id: 'ligne-1' } }])
    expect(faux.updatesLignes).toEqual([])
  })

  it('dit une annulation que la base refuse, et le mouvement reste ventilé', async () => {
    preparer(VENTILEE, PARTS)
    faux.erreurRpc = 'refus simulé'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await voirLesRapproches()
    await ouvrir('PRLV OPERATEUR MOBILE')
    await act(async () => { within(volet()).getByRole('button', { name: 'Annuler la ventilation' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/La ventilation n'a pas pu être annulée : refus simulé/)))
    expect(within(volet()).getByText('Ventilé sur 2 comptes')).toBeTruthy()
  })

  it('modifie une ventilation en repartant de ses parts', async () => {
    preparer(VENTILEE, PARTS)
    rendre()
    await voirLesRapproches()
    await ouvrir('PRLV OPERATEUR MOBILE')
    await act(async () => { within(volet()).getByRole('button', { name: 'Modifier la ventilation…' }).click() })
    // Les parts en place, dans le sens du mouvement.
    expect((within(volet()).getByLabelText('Compte de la part 1') as HTMLSelectElement).value).toBe('cat-tel')
    expect((within(volet()).getByLabelText('Montant de la part 1') as HTMLInputElement).value).toBe('84.00')
    expect((within(volet()).getByLabelText('Compte de la part 2') as HTMLSelectElement).value).toBe('dirigeant')
    expect((within(volet()).getByLabelText('Montant de la part 2') as HTMLInputElement).value).toBe('36.00')
    saisir(1, 'cat-tel', '96')
    saisir(2, 'dirigeant', '24')
    await act(async () => { within(volet()).getByRole('button', { name: 'Enregistrer la ventilation' }).click() })
    expect(ventilations()[0].args.p_parts).toEqual([
      { categorie_id: 'cat-tel', part_personnelle: false, montant: -96, taux_tva: null },
      { categorie_id: null, part_personnelle: true, montant: -24, taux_tva: null },
    ])
  })

  it('modifie une ventilation d’un dossier assujetti en repartant du taux de chaque part de recette', async () => {
    preparer({ ...VENTILEE, libelle: 'REMISE CB', montant: 95 }, [
      { ...PARTS[0], categorie_id: 'cat-recettes', montant: 100, taux_tva: 20 },
      { ...PARTS[1], id: 'part-2', categorie_id: 'cat-frais', part_personnelle: false, montant: -5, taux_tva: null },
    ])
    rendre(TRESORERIE, true)
    await voirLesRapproches()
    await ouvrir('REMISE CB')
    await act(async () => { within(volet()).getByRole('button', { name: 'Modifier la ventilation…' }).click() })
    expect((within(volet()).getByLabelText('Taux de TVA de la part 1') as HTMLSelectElement).value).toBe('20')
    expect(within(volet()).queryByLabelText('Taux de TVA de la part 2')).toBeNull()
    await act(async () => { within(volet()).getByRole('button', { name: 'Enregistrer la ventilation' }).click() })
    expect(ventilations()[0].args.p_parts).toEqual([
      { categorie_id: 'cat-recettes', part_personnelle: false, montant: 100, taux_tva: 20 },
      { categorie_id: 'cat-frais', part_personnelle: false, montant: -5, taux_tva: null },
    ])
  })

  it('des parts lues en partie : l’écran le dit, et la modification est suspendue', async () => {
    preparer(VENTILEE, PARTS)
    faux.muet = { ventilations_bancaires: 1 }
    rendre()
    expect(await screen.findByText(/Les parts des mouvements ventilés n'ont pas pu être lues en entier/)).toBeTruthy()
    await voirLesRapproches()
    await ouvrir('PRLV OPERATEUR MOBILE')
    expect(within(volet()).getByText(/celles de ce mouvement peuvent manquer ci-dessous/)).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: 'Modifier la ventilation…' })).toBeNull()
    // Le garde symétrique : lues en entier, la modification est offerte.
    cleanup()
    preparer(VENTILEE, PARTS)
    rendre()
    await voirLesRapproches()
    await ouvrir('PRLV OPERATEUR MOBILE')
    expect(within(volet()).getByRole('button', { name: 'Modifier la ventilation…' })).toBeTruthy()
  })

  it('dit une part dont la catégorie n’a pas de poste 2035', async () => {
    preparer(VENTILEE, PARTS)
    faux.categories = [{ ...TELEPHONE, poste_2035: null }, FRAIS, RECETTES]
    rendre()
    await voirLesRapproches()
    await ouvrir('PRLV OPERATEUR MOBILE')
    expect(within(volet()).getByText(/« Téléphone » n’a pas de poste 2035 : sa part n’entre dans aucun total/)).toBeTruthy()
  })

  // Trouvé par mutation : l'alerte retirée laissait ce fichier vert. Le compte d'une catégorie qui quitte
  // les comptes de résultat — une catégorie devenue compte de bilan — retire sa part de la 2035 et rend
  // l'écriture fausse ; c'est la fiche, où l'on arbitre le mouvement, qui doit le dire.
  it('dit une part dont la catégorie n’a plus de compte de charge ou de produit', async () => {
    preparer(VENTILEE, PARTS)
    faux.categories = [{ ...TELEPHONE, compte_comptable: '467000' }, FRAIS, RECETTES]
    rendre()
    await voirLesRapproches()
    await ouvrir('PRLV OPERATEUR MOBILE')
    expect(within(volet()).getByText(/Le compte de « Téléphone » n’est plus un compte de charge ou de produit/)).toBeTruthy()
    // Le garde symétrique : une catégorie de résultat ne déclenche rien.
    cleanup()
    preparer(VENTILEE, PARTS)
    rendre()
    await voirLesRapproches()
    await ouvrir('PRLV OPERATEUR MOBILE')
    expect(within(volet()).queryByText(/n’est plus un compte de charge ou de produit/)).toBeNull()
  })

  // Trouvé par mutation aussi : des parts qui ne font plus le mouvement — un chemin défensif, la base
  // vérifiant la somme — se disent dans la fiche ; sur des parts lues en partie, jamais, une part non lue
  // passerait pour une part manquante.
  it('dit des parts qui ne font plus le mouvement, et se tait sur des parts lues en partie', async () => {
    const MAL_VENTILEES = [PARTS[0], { ...PARTS[1], montant: -30 }]
    preparer(VENTILEE, MAL_VENTILEES)
    rendre()
    await voirLesRapproches()
    await ouvrir('PRLV OPERATEUR MOBILE')
    expect(within(volet()).getByText(/Les parts enregistrées ne font plus le montant du mouvement/)).toBeTruthy()
    cleanup()
    preparer(VENTILEE, MAL_VENTILEES)
    faux.muet = { ventilations_bancaires: 1 }
    rendre()
    await voirLesRapproches()
    await ouvrir('PRLV OPERATEUR MOBILE')
    expect(within(volet()).queryByText(/ne font plus le montant du mouvement/)).toBeNull()
  })

  // Trouvé par mutation : l'ordre des catégories proposées n'était gardé par rien. Comme pour l'affectation,
  // le sens du mouvement décide : les dépenses d'abord pour un paiement, les recettes d'abord pour un
  // encaissement — l'erreur la plus facile est de choisir dans le mauvais groupe.
  it('propose d’abord les catégories du sens du mouvement', async () => {
    const groupes = () => [...within(volet()).getByLabelText('Compte de la part 1').querySelectorAll('optgroup')].map((g) => g.getAttribute('label'))
    preparer()
    rendre()
    await ouvrir('PRLV OPERATEUR MOBILE')
    await deplier()
    expect(groupes()).toEqual(['Dépenses', 'Recettes', 'Hors résultat'])
    cleanup()
    preparer({ libelle: 'REMISE CB', montant: 485.3 })
    rendre()
    await ouvrir('REMISE CB')
    await deplier()
    expect(groupes()).toEqual(['Recettes', 'Dépenses', 'Hors résultat'])
  })
})

// UN VIREMENT QUI RÈGLE PLUSIEURS PIÈCES (ligne 26, lib/reglementGroupe.ts). Le calcul est gardé par ses
// propres tests ; ici, ce qu'aucun d'eux ne voit : que le geste ne part qu'au clic et par la base, que chaque
// part reçoive SA contrepartie, que les pièces d'un règlement annulé retournent à la date de leur facture, et
// qu'une pièce réglée par une part cesse d'être candidate partout ailleurs sur cet écran.
describe('BanqueTab — un virement qui règle plusieurs pièces', () => {
  const ALPHA = pieceDeTest({ id: 'piece-a', tiers: 'Alpha', nom_fichier: 'alpha.pdf', montant_ttc: 300, date_piece: '2025-05-20' })
  const BETA = pieceDeTest({ id: 'piece-b', tiers: 'Beta', nom_fichier: 'beta.pdf', montant_ttc: 200, date_piece: '2025-05-25' })
  const AVOIR_BETA = pieceDeTest({ id: 'avoir-b', tiers: 'Beta', nom_fichier: 'avoir.pdf', montant_ttc: -50, date_piece: '2025-05-28' })
  const GAMMA = pieceDeTest({ id: 'piece-c', tiers: 'Gamma', nom_fichier: 'gamma.pdf', montant_ttc: 200, date_piece: '2025-05-26' })
  const part = (id: string, pieceId: string | null, montant: number): ReglementGroupe => ({
    id, dossier_id: 'dossier-de-test', ligne_bancaire_id: 'ligne-1', piece_id: pieceId, montant, created_at: '2025-06-02T10:00:00Z',
  })
  const PARTS = [part('groupe-1', 'piece-a', -300), part('groupe-2', 'piece-b', -200)]
  const REGLE: Partial<LigneBancaire> = { statut: 'rapprochee', reglement_groupe: true }

  function preparer(ligne: Partial<LigneBancaire> = {}, parts: ReglementGroupe[] = []) {
    reinitialiser()
    faux.pieces = [ALPHA, BETA, AVOIR_BETA, GAMMA]
    faux.lignes = [ligneDeTest({ libelle: 'VIR FOURNISSEURS', montant: -500, ...ligne })]
    faux.reglements = parts
  }
  async function voirLesRapproches() {
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
  }
  async function deplier() {
    await act(async () => { within(volet()).getByRole('button', { name: 'Régler plusieurs pièces…' }).click() })
  }
  function choisir(numero: number, pieceId: string, montant?: string) {
    fireEvent.change(within(volet()).getByLabelText(`Pièce ${numero}`), { target: { value: pieceId } })
    if (montant !== undefined) fireEvent.change(within(volet()).getByLabelText(`Part de la pièce ${numero}`), { target: { value: montant } })
  }
  const saisie = (numero: number) => (within(volet()).getByLabelText(`Part de la pièce ${numero}`) as HTMLInputElement).value
  const bouton = (nom = 'Régler ces pièces') => within(volet()).getByRole('button', { name: nom })
  const reglementsRpc = () => faux.rpcs.filter((r) => r.nom === 'regler_pieces_par_mouvement')

  it('règle les pièces au clic, par la base, une contrepartie par part, et reste sur le mouvement', async () => {
    preparer()
    faux.ecritures = [{ id: 'charge', compte: '606100', ligne_bancaire_id: null }]
    rendre()
    await ouvrir('VIR FOURNISSEURS')
    await deplier()
    // Choisir une pièce propose ce qu'il en reste à régler.
    choisir(1, 'piece-a')
    choisir(2, 'piece-b')
    expect([saisie(1), saisie(2)]).toEqual(['300.00', '200.00'])
    expect(within(volet()).getByText('Les parts font le mouvement.')).toBeTruthy()
    expect(faux.rpcs).toEqual([])
    await act(async () => { bouton().click() })

    await waitFor(() => expect(within(volet()).getByText('Règle 2 pièces')).toBeTruthy())
    expect(reglementsRpc()).toEqual([{
      nom: 'regler_pieces_par_mouvement',
      // Signées comme le relevé : l'opérateur a saisi « 300 » et « 200 », qui règlent deux factures d'achat.
      args: { p_ligne_bancaire_id: 'ligne-1', p_parts: [{ piece_id: 'piece-a', montant: -300 }, { piece_id: 'piece-b', montant: -200 }] },
    }])
    // Jamais une mise à jour directe du mouvement : le règlement et ses parts partent ensemble, par la base.
    expect(faux.updatesLignes).toEqual([])
    // Chaque part reçoit sa contrepartie banque, à son montant et à la date du mouvement…
    expect(faux.insertions.filter((i) => i.table === 'ecritures_brouillon').map((i) => i.valeur)).toEqual([
      expect.objectContaining({ piece_id: 'piece-a', ligne_bancaire_id: 'ligne-1', compte: '512000', montant: 300, sens: 'credit', date: '2025-06-02' }),
      expect.objectContaining({ piece_id: 'piece-b', ligne_bancaire_id: 'ligne-1', compte: '512000', montant: 200, sens: 'credit', date: '2025-06-02' }),
    ])
    // … et chaque pièce, réglée entière par sa part, passe à la date du paiement.
    expect(faux.updatesEcritures.map((u) => [u.valeur, u.filtres])).toEqual([
      [{ date: '2025-06-02' }, ['piece_id=piece-a', 'compte!=512000']],
      [{ date: '2025-06-02' }, ['piece_id=piece-b', 'compte!=512000']],
    ])
    const parts = within(volet()).getByText(/Alpha — 20\/05\/2025/).closest('dl')
    expect(parts?.textContent).toMatch(/Alpha — 20\/05\/2025 \(facture de 300,00.*\)300,00.*Beta — 25\/05\/2025 \(facture de 200,00.*\)200,00/)
    expect(bouton('Annuler le règlement groupé')).toBeTruthy()
    expect(within(volet()).queryByText('Rapproché avec')).toBeNull()
  })

  // VERROU57-Q4 (A) : les parts font ensemble le mouvement — une seule pièce changée depuis sa lecture retient tout le règlement,
  // la phrase dit combien sur combien, rien ne part, et l'écran se relit.
  it('ne règle rien quand une pièce a changé depuis sa lecture, et le dit (VERROU57-Q4)', async () => {
    preparer()
    rendre()
    await ouvrir('VIR FOURNISSEURS')
    await deplier()
    choisir(1, 'piece-a')
    choisir(2, 'piece-b')
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    // Un autre onglet a changé Beta : la base a tenu sa version.
    faux.pieces = [ALPHA, { ...BETA, updated_at: '2025-06-02T08:00:00Z' }, AVOIR_BETA, GAMMA]
    await act(async () => { bouton().click(); bouton().click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(
      /^Le règlement groupé n’a pas été enregistré \(1 pièce sur 2\) : 1 pièce a changé depuis que l’écran l’a lue/)))
    expect(alerte).toHaveBeenCalledTimes(1)
    expect(reglementsRpc()).toEqual([])
    expect(faux.insertions.filter((i) => i.table === 'ecritures_brouillon')).toEqual([])
  })

  it('levé : les mêmes parts, chaque pièce datée au paiement, la ligne d’une opération de caisse écartée', async () => {
    preparer()
    drapeauDuPaiement.leve = true
    faux.ecritures = [{ id: 'charge', compte: '606100', ligne_bancaire_id: null }]
    rendre()
    await ouvrir('VIR FOURNISSEURS')
    await deplier()
    choisir(1, 'piece-a')
    choisir(2, 'piece-b')
    await act(async () => { bouton().click() })

    await waitFor(() => expect(within(volet()).getByText('Règle 2 pièces')).toBeTruthy())
    expect(reglementsRpc()).toEqual([{
      nom: 'regler_pieces_par_mouvement',
      args: { p_ligne_bancaire_id: 'ligne-1', p_parts: [{ piece_id: 'piece-a', montant: -300 }, { piece_id: 'piece-b', montant: -200 }] },
    }])
    expect(faux.insertions.filter((i) => i.table === 'ecritures_brouillon').map((i) => i.valeur)).toEqual([
      expect.objectContaining({ piece_id: 'piece-a', ligne_bancaire_id: 'ligne-1', compte: '512000', montant: 300, sens: 'credit', date: '2025-06-02' }),
      expect.objectContaining({ piece_id: 'piece-b', ligne_bancaire_id: 'ligne-1', compte: '512000', montant: 200, sens: 'credit', date: '2025-06-02' }),
    ])
    expect(faux.updatesEcritures.map((u) => [u.valeur, u.filtres])).toEqual([
      [{ date: '2025-06-02' }, ['piece_id=piece-a', 'compte!=512000', 'operation_caisse_id is null']],
      [{ date: '2025-06-02' }, ['piece_id=piece-b', 'compte!=512000', 'operation_caisse_id is null']],
    ])
  })

  it('en engagement, chaque part écrit le règlement de sa facture', async () => {
    preparer()
    faux.ecritures = [{ id: 'facture', compte: '606100', ligne_bancaire_id: null }]
    rendre(ENGAGEMENT)
    await ouvrir('VIR FOURNISSEURS')
    await deplier()
    choisir(1, 'piece-a')
    choisir(2, 'piece-b')
    await act(async () => { bouton().click() })
    await waitFor(() => expect(reglementsRpc()).toHaveLength(1))
    await waitFor(() => expect(faux.insertions.filter((i) => i.table === 'ecritures_brouillon')).toHaveLength(2))
    const reglements = faux.insertions.filter((i) => i.table === 'ecritures_brouillon').map((i) => i.valeur as unknown as Record<string, unknown>[])
    expect(reglements.map((r) => r.map((l) => [l.piece_id, l.compte, l.sens, l.montant, l.ligne_bancaire_id]))).toEqual([
      [['piece-a', '401000', 'debit', 300, 'ligne-1'], ['piece-a', '512000', 'credit', 300, 'ligne-1']],
      [['piece-b', '401000', 'debit', 200, 'ligne-1'], ['piece-b', '512000', 'credit', 200, 'ligne-1']],
    ])
    // Rien n'est redaté en engagement : la facture reste à sa date.
    expect(faux.updatesEcritures).toEqual([])
  })

  it('demande chaque part avant de crier à l’erreur, puis dit le reste à répartir', async () => {
    preparer()
    rendre()
    await ouvrir('VIR FOURNISSEURS')
    await deplier()
    expect(within(volet()).getByText('Choisissez la pièce et le montant de chaque part.')).toBeTruthy()
    // Demander n'est pas refuser : aucune alerte tant que les parts ne sont pas saisies.
    const section = within(volet()).getByRole('heading', { name: 'Plusieurs pièces' }).closest('section')!
    expect(section.querySelectorAll('.fiche-mouvement-alerte')).toHaveLength(0)
    choisir(1, 'piece-a')
    expect(section.querySelectorAll('.fiche-mouvement-alerte')).toHaveLength(0)
    expect(bouton().hasAttribute('disabled')).toBe(true)
    choisir(1, 'piece-a', '300')
    choisir(2, 'piece-b', '150')
    expect(within(volet()).getByText(/Reste à répartir : 50,00/)).toBeTruthy()
    expect(within(volet()).getByText(/Les parts font 450,00.*au lieu des 500,00.*du mouvement\./)).toBeTruthy()
    expect(bouton().hasAttribute('disabled')).toBe(true)
    choisir(2, 'piece-b', '250')
    expect(within(volet()).getByText(/Les parts dépassent le mouvement de 50,00/)).toBeTruthy()
    expect(bouton().hasAttribute('disabled')).toBe(true)
    choisir(2, 'piece-b', '200')
    expect(bouton().hasAttribute('disabled')).toBe(false)
  })

  it('un avoir se déduit : sa part, saisie positive, part dans l’autre sens', async () => {
    preparer({ montant: -450 })
    rendre()
    await ouvrir('VIR FOURNISSEURS')
    await deplier()
    choisir(1, 'piece-a')
    choisir(2, 'piece-b')
    await act(async () => { within(volet()).getByRole('button', { name: 'Ajouter une pièce' }).click() })
    choisir(3, 'avoir-b')
    expect(saisie(3)).toBe('50.00')
    expect(within(volet()).getByText('Les parts font le mouvement.')).toBeTruthy()
    await act(async () => { bouton().click() })
    expect(reglementsRpc()[0].args.p_parts).toEqual([
      { piece_id: 'piece-a', montant: -300 }, { piece_id: 'piece-b', montant: -200 }, { piece_id: 'avoir-b', montant: 50 },
    ])
    // Réglé, le mouvement montre ses parts DANS SON SENS : l'avoir y figure en négatif, nommé comme tel, et
    // les trois font le virement — montrées toutes positives, elles feraient 550 € pour un virement de 450 €.
    await waitFor(() => expect(within(volet()).getByText('Règle 3 pièces')).toBeTruthy())
    const parts = within(volet()).getByText(/Beta — 28\/05\/2025/).closest('dl')
    expect(parts?.textContent).toMatch(/Alpha — 20\/05\/2025 \(facture de 300,00[^)]*\)300,00/)
    expect(parts?.textContent).toMatch(/Beta — 28\/05\/2025 \(avoir de 50,00[^)]*\)[-−]50,00/)
  })

  it('refuse avant le clic une part qui paierait une pièce deux fois, et dit ce qu’il en reste', async () => {
    preparer({ montant: -400 })
    // Alpha a déjà reçu un acompte de 100 € par un autre mouvement : il en reste 200 à régler.
    faux.lignes = [...faux.lignes, ligneDeTest({ id: 'acompte', libelle: 'ACOMPTE ALPHA', montant: -100, statut: 'rapprochee', piece_id: 'piece-a' })]
    rendre()
    await ouvrir('VIR FOURNISSEURS')
    await deplier()
    expect(within(within(volet()).getByLabelText('Pièce 1')).getByRole('option', { name: /Alpha.*\(reste 200,00.*\)/ })).toBeTruthy()
    choisir(1, 'piece-a', '250')
    choisir(2, 'piece-b', '150')
    expect(within(volet()).getByText(/La part de la pièce « Alpha » dépasse ce qu’il en reste à régler \(200,00.*\) : une pièce ne se paie pas deux fois\./)).toBeTruthy()
    expect(bouton().hasAttribute('disabled')).toBe(true)
    choisir(1, 'piece-a', '200')
    choisir(2, 'piece-b', '200')
    expect(bouton().hasAttribute('disabled')).toBe(false)
  })

  it('n’offre pas une pièce déjà réglée, ni deux fois la même', async () => {
    preparer({ montant: -400 })
    faux.lignes = [...faux.lignes, ligneDeTest({ id: 'paye', libelle: 'PRLV GAMMA', montant: -200, statut: 'rapprochee', piece_id: 'piece-c' })]
    rendre()
    await ouvrir('VIR FOURNISSEURS')
    await deplier()
    const options = (numero: number) => [...(within(volet()).getByLabelText(`Pièce ${numero}`) as HTMLSelectElement).options].map((o) => o.value)
    expect(options(1)).not.toContain('piece-c')
    choisir(1, 'piece-a')
    expect(options(2)).not.toContain('piece-a')
    expect(options(1)).toContain('piece-a')
  })

  it('ne règle qu’une fois, même sur trois clics rapprochés', async () => {
    preparer()
    rendre()
    await ouvrir('VIR FOURNISSEURS')
    await deplier()
    choisir(1, 'piece-a')
    choisir(2, 'piece-b')
    const regler = bouton()
    await act(async () => { regler.click(); regler.click(); regler.click() })
    expect(reglementsRpc()).toHaveLength(1)
  })

  it('un refus de la base se dit, et le mouvement reste à traiter', async () => {
    preparer()
    faux.erreurRpc = 'refus simulé'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir('VIR FOURNISSEURS')
    await deplier()
    choisir(1, 'piece-a')
    choisir(2, 'piece-b')
    await act(async () => { bouton().click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/Le règlement groupé n'a pas pu être enregistré : refus simulé/)))
    expect(within(volet()).getByText('Non rapproché')).toBeTruthy()
    expect(faux.insertions).toEqual([])
  })

  it('une contrepartie refusée est dite, le règlement restant enregistré', async () => {
    preparer()
    faux.ecritures = [{ id: 'charge', compte: '606100', ligne_bancaire_id: null }]
    faux.erreurInsertionEcritures = 'insertion refusée'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir('VIR FOURNISSEURS')
    await deplier()
    choisir(1, 'piece-a')
    choisir(2, 'piece-b')
    await act(async () => { bouton().click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(
      /Le règlement groupé est enregistré, mais des écritures n'ont pas pu suivre :\nAlpha : insertion refusée\nBeta : insertion refusée/,
    )))
    await waitFor(() => expect(within(volet()).getByText('Règle 2 pièces')).toBeTruthy())
  })

  it('la liste dit « Règle 2 pièces », jamais un « Rapproché » nu ni « sans justificatif »', async () => {
    preparer(REGLE, PARTS)
    rendre()
    await voirLesRapproches()
    expect(await screen.findByText('Règle 2 pièces')).toBeTruthy()
    expect(screen.queryByText(/^Rapproché( —.*)?$/)).toBeNull()
    expect(screen.queryByText('Rapproché sans justificatif')).toBeNull()
    // La fiche non plus : sa pastille dit le règlement, jamais un « Rapproché » qui ferait chercher UNE pièce.
    await ouvrir('VIR FOURNISSEURS')
    expect(within(volet()).getByText('Règle 2 pièces', { selector: '.badge' })).toBeTruthy()
    expect(within(volet()).queryAllByText('Rapproché', { selector: '.badge' })).toHaveLength(0)
  })

  // GEN-Q3 : deux achats que plus aucun paiement ne règle perdent leur écriture, une ligne à l'exploitant restée ou non.
  it('annulez le règlement par la base, et ses achats perdent leur écriture', async () => {
    preparer(REGLE, PARTS)
    rendre()
    await voirLesRapproches()
    await ouvrir('VIR FOURNISSEURS')
    await act(async () => { bouton('Annuler le règlement groupé').click() })
    await waitFor(() => expect(within(volet()).getByText('Non rapproché')).toBeTruthy())
    expect(faux.rpcs).toEqual([{ nom: 'retirer_reglement_groupe', args: { p_ligne_bancaire_id: 'ligne-1' } }])
    expect(faux.updatesLignes).toEqual([])
    expect(faux.updatesEcritures).toEqual([])
    expect(faux.suppressionsEcritures).toEqual([['piece_id=piece-a'], ['piece_id=piece-b']])
  })

  it('levé : l’annulation retire de même l’écriture de ses achats, la caisse lue d’abord', async () => {
    preparer(REGLE, PARTS)
    drapeauDuPaiement.leve = true
    rendre()
    await voirLesRapproches()
    await ouvrir('VIR FOURNISSEURS')
    await act(async () => { bouton('Annuler le règlement groupé').click() })
    await waitFor(() => expect(within(volet()).getByText('Non rapproché')).toBeTruthy())
    expect(faux.rpcs).toEqual([{ nom: 'retirer_reglement_groupe', args: { p_ligne_bancaire_id: 'ligne-1' } }])
    expect(faux.updatesLignes).toEqual([])
    expect(faux.updatesEcritures).toEqual([])
    expect(faux.suppressionsEcritures).toEqual([['piece_id=piece-a'], ['piece_id=piece-b']])
  })

  // contrepartie-banque#1 (26/12/2026) : les comptes bancaires illisibles, une pièce relâchée ne saurait si un second compte au 512
  // propre la paie encore. Le règlement s'annule par la base ; l'écriture de ses pièces reste, et la phrase le dit.
  it('contrepartie-banque#1 : des comptes illisibles, l’annulation dit que l’écriture des pièces n’est pas revenue, rien ne s’efface', async () => {
    preparer(REGLE, PARTS)
    drapeauDesComptes.leve = true
    faux.erreurComptes = 'refus simulé'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await voirLesRapproches()
    await ouvrir('VIR FOURNISSEURS')
    await act(async () => { bouton('Annuler le règlement groupé').click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(
      /^Le règlement groupé est annulé, mais les écritures de ses pièces n'ont pas pu revenir à la date de leur facture : Les comptes bancaires du dossier n’ont pas été lus en entier \(/,
    )))
    expect(faux.rpcs).toEqual([{ nom: 'retirer_reglement_groupe', args: { p_ligne_bancaire_id: 'ligne-1' } }])
    expect(faux.suppressionsEcritures).toEqual([])
    expect(faux.updatesEcritures).toEqual([])
  })

  it('contrepartie-banque#1 : des comptes illisibles, le règlement modifié dit la pièce relâchée restée, sans rien en effacer', async () => {
    preparer(REGLE, PARTS)
    drapeauDesComptes.leve = true
    faux.erreurComptes = 'refus simulé'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await voirLesRapproches()
    await ouvrir('VIR FOURNISSEURS')
    await act(async () => { within(volet()).getByRole('button', { name: 'Modifier le règlement…' }).click() })
    choisir(2, 'piece-c')
    await act(async () => { bouton('Enregistrer le règlement').click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(
      /^Le règlement groupé est enregistré, mais des écritures n'ont pas pu suivre :\nretour à la date de facture : Les comptes bancaires du dossier n’ont pas été lus en entier \(/,
    )))
    expect(reglementsRpc()).toHaveLength(1)
    expect(faux.suppressionsEcritures).toEqual([])
    expect(faux.updatesEcritures).toEqual([])
  })

  it('dit une annulation que la base refuse, et le mouvement reste réglé', async () => {
    preparer(REGLE, PARTS)
    faux.erreurRpc = 'refus simulé'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await voirLesRapproches()
    await ouvrir('VIR FOURNISSEURS')
    await act(async () => { bouton('Annuler le règlement groupé').click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/Le règlement groupé n'a pas pu être annulé : refus simulé/)))
    expect(within(volet()).getByText('Règle 2 pièces')).toBeTruthy()
    expect(faux.updatesEcritures).toEqual([])
  })

  it('modifie un règlement en repartant de ses parts, et l’achat qui en sort perd son écriture', async () => {
    preparer(REGLE, PARTS)
    rendre()
    await voirLesRapproches()
    await ouvrir('VIR FOURNISSEURS')
    await act(async () => { within(volet()).getByRole('button', { name: 'Modifier le règlement…' }).click() })
    expect((within(volet()).getByLabelText('Pièce 1') as HTMLSelectElement).value).toBe('piece-a')
    expect([saisie(1), saisie(2)]).toEqual(['300.00', '200.00'])
    choisir(2, 'piece-c')
    await act(async () => { bouton('Enregistrer le règlement').click() })
    await waitFor(() => expect(reglementsRpc()).toHaveLength(1))
    expect(reglementsRpc()[0].args.p_parts).toEqual([{ piece_id: 'piece-a', montant: -300 }, { piece_id: 'piece-c', montant: -200 }])
    await waitFor(() => expect(faux.suppressionsEcritures).toContainEqual(['piece_id=piece-b']))
    expect(faux.updatesEcritures.filter((u) => u.filtres[0] === 'piece_id=piece-b')).toEqual([])
  })

  it('levé : l’achat qui sort du règlement modifié perd de même son écriture', async () => {
    preparer(REGLE, PARTS)
    drapeauDuPaiement.leve = true
    rendre()
    await voirLesRapproches()
    await ouvrir('VIR FOURNISSEURS')
    await act(async () => { within(volet()).getByRole('button', { name: 'Modifier le règlement…' }).click() })
    choisir(2, 'piece-c')
    await act(async () => { bouton('Enregistrer le règlement').click() })
    await waitFor(() => expect(reglementsRpc()).toHaveLength(1))
    expect(reglementsRpc()[0].args.p_parts).toEqual([{ piece_id: 'piece-a', montant: -300 }, { piece_id: 'piece-c', montant: -200 }])
    await waitFor(() => expect(faux.suppressionsEcritures).toContainEqual(['piece_id=piece-b']))
    expect(faux.updatesEcritures.filter((u) => u.filtres[0] === 'piece_id=piece-b')).toEqual([])
  })

  // REGLGROUPE-Q1 (A), réponse du cabinet du 25/12/2026 : la pièce que le règlement refait relâche — ici une note de frais de
  // l'exploitant d'un ancien règlement, qui garde son écriture et retourne à sa date — est redatée à la date que la BASE rend au
  // moment d'écrire, jamais à celle que l'écran a lue avant qu'elle change ailleurs (la relecture refusée : contrepartieBanque.test.ts).
  it('REGLGROUPE-Q1 : la pièce relâchée retourne à la date relue en base, pas à celle que l’écran a lue', async () => {
    const NOTE_BETA = { ...BETA, type_piece: 'note_frais' as const }
    preparer(REGLE, PARTS)
    faux.pieces = [ALPHA, NOTE_BETA, AVOIR_BETA, GAMMA]
    rendre()
    await voirLesRapproches()
    await ouvrir('VIR FOURNISSEURS')
    await act(async () => { within(volet()).getByRole('button', { name: 'Modifier le règlement…' }).click() })
    choisir(2, 'piece-c')
    // Changée ailleurs depuis la lecture de l'écran : sa date de facture n'est plus le 25/05.
    faux.pieces = [ALPHA, { ...NOTE_BETA, date_piece: '2025-05-30' }, AVOIR_BETA, GAMMA]
    await act(async () => { bouton('Enregistrer le règlement').click() })
    await waitFor(() => expect(faux.updatesEcritures.filter((u) => u.filtres[0] === 'piece_id=piece-b'))
      .toEqual([{ valeur: { date: '2025-05-30' }, filtres: ['piece_id=piece-b'] }]))
  })

  it('REGLGROUPE-Q1 : la pièce relâchée qui n’est plus en base n’est ni redatée ni retirée, et rien ne se dit à tort', async () => {
    const NOTE_BETA = { ...BETA, type_piece: 'note_frais' as const }
    preparer(REGLE, PARTS)
    faux.pieces = [ALPHA, NOTE_BETA, AVOIR_BETA, GAMMA]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await voirLesRapproches()
    await ouvrir('VIR FOURNISSEURS')
    await act(async () => { within(volet()).getByRole('button', { name: 'Modifier le règlement…' }).click() })
    choisir(2, 'piece-c')
    // La pièce relâchée n'est plus en base (aucune ligne rendue au filtre de son identifiant) ; les deux parts y restent.
    faux.pieces = [ALPHA, AVOIR_BETA, GAMMA]
    await act(async () => { bouton('Enregistrer le règlement').click() })
    await waitFor(() => expect(reglementsRpc()).toHaveLength(1))
    await waitFor(() => expect(faux.updatesEcritures.filter((u) => u.filtres[0] === 'piece_id=piece-b')).toEqual([]))
    expect(faux.suppressionsEcritures).not.toContainEqual(['piece_id=piece-b'])
    expect(alerte).not.toHaveBeenCalledWith(expect.stringMatching(/retour à la date de facture/))
  })

  it('dit une part dont la pièce a été supprimée depuis', async () => {
    preparer(REGLE, [PARTS[0], part('groupe-2', null, -200)])
    rendre()
    await voirLesRapproches()
    await ouvrir('VIR FOURNISSEURS')
    expect(within(volet()).getByText('Pièce supprimée')).toBeTruthy()
    expect(within(volet()).getByText(/Une pièce que ce mouvement réglait a été supprimée : sa part \(200,00.*\) ne justifie plus rien/)).toBeTruthy()
    // Le garde symétrique : un règlement dont toutes les pièces existent ne dit rien.
    cleanup()
    preparer(REGLE, PARTS)
    rendre()
    await voirLesRapproches()
    await ouvrir('VIR FOURNISSEURS')
    expect(within(volet()).queryByText(/ne justifie plus rien/)).toBeNull()
  })

  // ventilation-groupe#2 : la part d'une pièce non lue ne se disait pas « inexistante » à tort ; la modification attend la liste entière.
  it('des pièces lues en partie : la modification du règlement est retenue, sous une phrase qui le dit', async () => {
    preparer(REGLE, PARTS)
    faux.muet = { pieces: 1 }
    rendre()
    await voirLesRapproches()
    await ouvrir('VIR FOURNISSEURS')
    expect(within(volet()).queryByRole('button', { name: 'Modifier le règlement…' })).toBeNull()
    expect(within(volet()).getByText(/Les pièces du dossier n’ont pas pu être lues en entier : une pièce de ce règlement peut manquer/)).toBeTruthy()
    expect(within(volet()).queryByText('Cette pièce n’existe pas pour ce dossier.')).toBeNull()
  })

  it('des parts lues en partie : l’écran le dit, et régler, modifier et annuler sont suspendus', async () => {
    preparer(REGLE, PARTS)
    faux.lignes = [...faux.lignes, ligneDeTest({ id: 'ligne-2', libelle: 'VIR CLIENTS', montant: -400 })]
    faux.muet = { reglements_groupes: 1 }
    rendre()
    expect(await screen.findByText(/Les parts des virements qui règlent plusieurs pièces n'ont pas pu être lues en entier/)).toBeTruthy()
    await ouvrir('VIR CLIENTS')
    await deplier()
    expect(within(volet()).getByText(/Régler plusieurs pièces est suspendu/)).toBeTruthy()
    choisir(1, 'piece-c')
    choisir(2, 'piece-b')
    expect(bouton().hasAttribute('disabled')).toBe(true)
    await voirLesRapproches()
    await ouvrir('VIR FOURNISSEURS')
    // Le nombre de pièces n'est pas dit sur des parts lues en partie : il serait faux.
    expect(within(volet()).getByText('Règle plusieurs pièces', { selector: '.badge' })).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: 'Modifier le règlement…' })).toBeNull()
    expect(bouton('Annuler le règlement groupé').hasAttribute('disabled')).toBe(true)
  })

  it('une pièce que règle un virement groupé n’est plus candidate ailleurs, ni au lot « Valider et rapprocher »', async () => {
    const monter = (groupe: boolean) => {
      reinitialiser()
      faux.pieces = [{ ...ALPHA, statut: 'a_valider' }, BETA]
      faux.lignes = [
        ligneDeTest({ libelle: 'VIR FOURNISSEURS', montant: -500, ...(groupe ? REGLE : {}) }),
        ligneDeTest({ id: 'ligne-2', libelle: 'PRLV ALPHA', montant: -300, date: '2025-05-21' }),
      ]
      faux.reglements = groupe ? PARTS : []
      rendre()
    }
    monter(true)
    await ouvrir('PRLV ALPHA')
    expect(within(volet()).queryByRole('option', { name: /Alpha/ })).toBeNull()
    expect(screen.queryByText(/Rapprochements certains/)).toBeNull()
    // Le garde symétrique : la même pièce, que rien ne paie, est bien candidate — sans quoi ce test serait
    // satisfait par un écran qui ne propose jamais rien.
    cleanup()
    monter(false)
    await ouvrir('PRLV ALPHA')
    expect(within(volet()).getByRole('option', { name: /Alpha/ })).toBeTruthy()
    expect(screen.getByText(/Rapprochements certains \(1\)/)).toBeTruthy()
  })

  // LA DÉMONSTRATION REJOUÉE À 1 024 PX (17/12/2026) : la cellule « Pièce » du lot portait `.nom-fichier` (`anywhere`) même pour
  // un fournisseur, et le libellé bancaire insécable la réduisait à 64 px — « Médi|fourn|i ». Le nom d'un fournisseur se coupe
  // entre ses mots ; seul un nom de fichier garde la classe.
  it('le lot « Rapprochements certains » ne coupe pas le nom d’un fournisseur au milieu d’un mot', async () => {
    reinitialiser()
    faux.pieces = [{ ...ALPHA, statut: 'a_valider' }, BETA]
    faux.lignes = [ligneDeTest({ id: 'ligne-2', libelle: 'PRLV ALPHA', montant: -300, date: '2025-05-21' })]
    faux.reglements = []
    rendre()
    const titre = await screen.findByText(/Rapprochements certains \(1\)/)
    const carte = titre.closest('.card') as HTMLElement
    const cellule = within(carte).getByRole('cell', { name: 'Alpha' })
    expect(cellule.getAttribute('data-libelle')).toBe('Pièce')
    expect(cellule.classList.contains('nom-fichier')).toBe(false)
    expect(cellule.querySelector('.nom-fichier')).toBeNull()
  })

  it('une lecture partielle des parts suspend les lots de rapprochement', async () => {
    reinitialiser()
    faux.reglements = [part('ailleurs', 'piece-autre', -50)]
    faux.muet = { reglements_groupes: 0 }
    rendre()
    expect(await screen.findByText(/Rapprochement automatique suspendu : une lecture est incomplète/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Tout rapprocher automatiquement/ }).hasAttribute('disabled')).toBe(true)
  })

  it('offre d’abord les pièces que le mouvement règle dans son sens, puis les plus proches en date', async () => {
    preparer()
    rendre()
    await ouvrir('VIR FOURNISSEURS')
    await deplier()
    const options = [...(within(volet()).getByLabelText('Pièce 1') as HTMLSelectElement).options].map((o) => o.value)
    // Un paiement règle d'abord des factures d'achat — la plus proche du virement en tête : Gamma le 26/05, Beta le
    // 25/05, Alpha le 20/05 —, et l'avoir, qui se règle par une entrée, vient après elles bien qu'il soit le plus
    // proche en date.
    expect(options).toEqual(['', 'piece-c', 'piece-b', 'piece-a', 'avoir-b'])
  })

  it('ne propose de retirer une pièce qu’au-delà de deux : un règlement groupé en porte au moins deux', async () => {
    preparer()
    rendre()
    await ouvrir('VIR FOURNISSEURS')
    await deplier()
    expect(within(volet()).queryAllByRole('button', { name: /^Retirer la pièce/ })).toHaveLength(0)
    await act(async () => { within(volet()).getByRole('button', { name: 'Ajouter une pièce' }).click() })
    expect(within(volet()).getAllByRole('button', { name: /^Retirer la pièce/ })).toHaveLength(3)
    await act(async () => { within(volet()).getByRole('button', { name: 'Retirer la pièce 3' }).click() })
    expect(within(volet()).queryByLabelText('Pièce 3')).toBeNull()
    expect(within(volet()).queryAllByRole('button', { name: /^Retirer la pièce/ })).toHaveLength(0)
  })

  it('choisir une pièce n’écrase pas un montant déjà saisi', async () => {
    preparer()
    rendre()
    await ouvrir('VIR FOURNISSEURS')
    await deplier()
    fireEvent.change(within(volet()).getByLabelText('Part de la pièce 1'), { target: { value: '250' } })
    choisir(1, 'piece-a')
    expect(saisie(1)).toBe('250')
    // Le garde symétrique : sur une part vide, choisir propose ce qu'il reste à régler.
    choisir(2, 'piece-b')
    expect(saisie(2)).toBe('200.00')
  })

  it('une pièce en devise passe au débit réel — au total de ses paiements quand elle est payée aussi ailleurs', async () => {
    const USD = pieceDeTest({
      id: 'piece-usd', tiers: 'Delta', nom_fichier: 'delta.pdf', date_piece: '2025-05-27',
      devise: 'USD', montant_devise: 108, montant_ttc: 100, taux_change: 1.08, conversion_source: 'bce',
    })
    // Seule payée par sa part : le débit réel, 103 €, dépasse le provisoire de l'écart de change — et le devient.
    preparer({ montant: -403 })
    faux.pieces = [ALPHA, USD]
    rendre()
    await ouvrir('VIR FOURNISSEURS')
    await deplier()
    choisir(1, 'piece-a')
    choisir(2, 'piece-usd', '103')
    expect(bouton().hasAttribute('disabled')).toBe(false)
    await act(async () => { bouton().click() })
    await waitFor(() => expect(faux.updatesPieces).toEqual([expect.objectContaining({ montant_ttc: 103, conversion_source: 'banque' })]))

    // Un acompte l'a déjà payée en partie : elle passe au TOTAL que la banque a payé pour elle — l'acompte et sa part,
    // 101 € —, jamais à sa part seule, qui n'en est qu'une fraction (lib/reglementBanque.ts).
    cleanup()
    preparer({ montant: -351 })
    faux.pieces = [ALPHA, USD]
    faux.lignes = [...faux.lignes, ligneDeTest({ id: 'acompte', libelle: 'ACOMPTE DELTA', montant: -50, statut: 'rapprochee', piece_id: 'piece-usd' })]
    rendre()
    await ouvrir('VIR FOURNISSEURS')
    await deplier()
    choisir(1, 'piece-a')
    choisir(2, 'piece-usd', '51')
    await act(async () => { bouton().click() })
    await waitFor(() => expect(reglementsRpc()).toHaveLength(1))
    await waitFor(() => expect(within(volet()).getByText('Règle 2 pièces')).toBeTruthy())
    expect(faux.updatesPieces).toEqual([expect.objectContaining({ montant_ttc: 101, conversion_source: 'banque' })])
  })

  // PAYÉE EN DEUX FOIS, UNE PIÈCE EN EUROS SE RÈGLE SUR LE TOTAL DE SES PAIEMENTS : 300 € payés 150 + 149,99 passent à
  // 299,99 — sous le seuil, la banque fait foi. Réglée sur sa part seule, elle gardait un centime que rien n'écrit, qui
  // déséquilibrait son écriture et faisait refuser la validation de son exercice.
  it('une pièce en euros payée en deux fois s’aligne sur le total de ses paiements, sous le seuil', async () => {
    preparer({ montant: -349.99 })
    faux.lignes = [...faux.lignes, ligneDeTest({ id: 'acompte', libelle: 'ACOMPTE ALPHA', montant: -150, statut: 'rapprochee', piece_id: 'piece-a' })]
    rendre()
    await ouvrir('VIR FOURNISSEURS')
    await deplier()
    choisir(1, 'piece-a', '149.99')
    choisir(2, 'piece-b', '200')
    await act(async () => { bouton().click() })
    await waitFor(() => expect(reglementsRpc()).toHaveLength(1))
    await waitFor(() => expect(faux.updatesPieces).toEqual([expect.objectContaining({ montant_ttc: 299.99 })]))

    // Réglée de nouveau, son ancienne part du MÊME mouvement ne compte pas : seule la nouvelle s'ajoute à l'acompte.
    cleanup()
    preparer({ ...REGLE, montant: -349.99 }, [part('groupe-1', 'piece-a', -249.99), part('groupe-2', 'piece-b', -100)])
    faux.lignes = [...faux.lignes, ligneDeTest({ id: 'acompte', libelle: 'ACOMPTE ALPHA', montant: -150, statut: 'rapprochee', piece_id: 'piece-a' })]
    rendre()
    await voirLesRapproches()
    await ouvrir('VIR FOURNISSEURS')
    await act(async () => { within(volet()).getByRole('button', { name: 'Modifier le règlement…' }).click() })
    choisir(1, 'piece-a', '149.99')
    choisir(2, 'piece-b', '200')
    await act(async () => { bouton('Enregistrer le règlement').click() })
    await waitFor(() => expect(reglementsRpc()).toHaveLength(1))
    await waitFor(() => expect(faux.updatesPieces).toEqual([expect.objectContaining({ montant_ttc: 299.99 })]))
  })

  // ET LA CAISSE EST UN PAIEMENT DE PLUS (relecture du 01/11/2026, le défaut 2 (a)) : une pièce de 300 € payée 150 € en espèces,
  // puis 149,99 € par la part d'un virement, s'aligne sur le TOTAL de ses paiements, la caisse comprise — 299,99 € ; sans la
  // caisse (le drapeau baissé : aucun paiement par la caisse ne se lit), sa part seule n'en est qu'une moitié, et rien ne
  // s'aligne. C'est `reglerSiLibre` qui passe le paiement par la caisse parmi les autres (lib/reglementBanque.ts).
  it('une pièce payée en partie par la caisse s’aligne sur le total de ses paiements, la caisse comprise', async () => {
    const paiementEnEspeces: OperationCaisse = {
      id: 'op-especes', dossier_id: 'dossier-de-test', genre: 'paiement', date: '2025-05-22', montant: -150, categorie_id: null,
      taux_tva: null, encaissements_du_jour: null, piece_id: 'piece-a', origine: 'cabinet', remplace_id: null,
      cree_le: '2025-05-22T10:00:00Z', cree_par: 'chef', retire_le: null, retire_par: null,
    }
    for (const leve of [true, false]) {
      cleanup()
      preparer({ montant: -349.99 })
      drapeauDuPaiement.leve = leve
      faux.operationsCaisse = [paiementEnEspeces]
      rendre()
      await ouvrir('VIR FOURNISSEURS')
      await deplier()
      choisir(1, 'piece-a', '149.99')
      choisir(2, 'piece-b', '200')
      await act(async () => { bouton().click() })
      await waitFor(() => expect(reglementsRpc()).toHaveLength(1))
      await waitFor(() => expect(within(volet()).getByText('Règle 2 pièces')).toBeTruthy())
      expect(faux.updatesPieces).toEqual(leve ? [expect.objectContaining({ montant_ttc: 299.99 })] : [])
    }
  })

  it('ne dit pas le nombre de pièces sur des parts lues en partie, même quand il en a lu plusieurs', async () => {
    preparer(REGLE, [...PARTS.map((p, i) => (i === 1 ? { ...p, montant: -150 } : p)), part('groupe-3', 'piece-c', -50)])
    faux.muet = { reglements_groupes: 2 }
    rendre()
    await voirLesRapproches()
    expect(await screen.findByText('Règle plusieurs pièces')).toBeTruthy()
    expect(screen.queryAllByText(/^Règle \d+ pièces$/)).toHaveLength(0)
    await ouvrir('VIR FOURNISSEURS')
    expect(within(volet()).getByText('Règle plusieurs pièces', { selector: '.badge' })).toBeTruthy()
    expect(within(volet()).queryAllByText(/^Règle \d+ pièces$/)).toHaveLength(0)
    // Deux parts lues sur trois ne font pas le mouvement : sur une lecture partielle, ce n'est pas un écart.
    expect(within(volet()).queryAllByText(/ne font plus le montant du mouvement/)).toHaveLength(0)
  })

  it('une lecture partielle des parts suspend aussi la validation en lot', async () => {
    reinitialiser()
    faux.pieces = [{ ...ALPHA, statut: 'a_valider' }]
    faux.lignes = [ligneDeTest({ id: 'ligne-2', libelle: 'PRLV ALPHA', montant: -300, date: '2025-05-21' })]
    faux.reglements = [part('ailleurs', 'piece-autre', -50)]
    faux.muet = { reglements_groupes: 0 }
    rendre()
    expect(await screen.findByText(/Validation en lot suspendue : une lecture est incomplète/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Valider et rapprocher cette pièce' }).hasAttribute('disabled')).toBe(true)
  })

  it('ne propose de régler plusieurs pièces ni sur un mouvement déjà rapproché, ni sur un mouvement de zéro euro', async () => {
    preparer({ statut: 'rapprochee', piece_id: 'piece-a' })
    rendre()
    await voirLesRapproches()
    await ouvrir('VIR FOURNISSEURS')
    expect(within(volet()).queryByRole('button', { name: 'Régler plusieurs pièces…' })).toBeNull()
    cleanup()
    preparer({ montant: 0 })
    rendre()
    await ouvrir('VIR FOURNISSEURS')
    expect(within(volet()).queryByRole('button', { name: 'Régler plusieurs pièces…' })).toBeNull()
  })
})

// LA CARTE DE CONNEXION BANCAIRE DANS L'ONGLET. Ses propres tests la montent seule, avec ses props écrites à
// la main : rien n'y vérifiez que l'onglet lui passe SON relevé, SES règles et SA suspension — or c'est le
// relevé qui écarte un mouvement déjà importé d'un fichier, les règles qui décident du statut écrit, et la
// suspension qui empêche d'importer sur une lecture partielle. Une carte branchée sur une liste vide
// importerait en double, en silence.
describe('BanqueTab — la connexion bancaire', () => {
  const connexion = {
    banque_nom: 'Mock ASPSP', banque_pays: 'FI', type_acces: 'personal', environnement: 'SANDBOX', etat: 'active',
    valide_jusqu_au: '2099-01-01T00:00:00+00:00', derniere_recuperation: null, created_at: '2025-06-01T08:00:00+00:00',
    compte_empreinte: 'emp-courant',
    comptes: [{ empreinte: 'emp-courant', nom: 'Compte courant', devise: 'EUR', iban_fin: '0042', mouvements_lisibles: true }],
  }
  const recuperation = {
    du: '2025-06-01', au: '2025-06-30', complete: true, motif: null, banque_nom: 'Mock ASPSP', environnement: 'SANDBOX',
    compte: { nom: 'Compte courant', iban_fin: '0042' }, avertissement: null,
    ecartes: { non_comptabilises: 0, autre_devise: 0, hors_periode: 0, illisibles: 0, doublons: 0 },
    mouvements: [
      // Le même mouvement que la ligne du relevé importé en fichier : même date, même montant.
      { id_externe: 'eb:r:fichier', date: '2025-06-02', libelle: 'PRLV SEPA FOURNISSEUR — FICTIF SA', montant: -100 },
      { id_externe: 'eb:r:assurance', date: '2025-06-10', libelle: 'PRLV SEPA ASSURANCE FICTIVE', montant: -50 },
    ],
  }
  const regle = (motif: string): RegleBancaireIgnoree => ({ id: `r-${motif}`, dossier_id: 'dossier-de-test', motif, sens: null, created_at: '2025-06-01T09:00:00Z' })

  async function recuperer() {
    const bouton = await screen.findByRole('button', { name: 'Récupérer les mouvements' })
    await act(async () => { bouton.click() })
  }

  it('la carte reçoit le relevé, les règles et le rechargement de l’onglet', async () => {
    reinitialiser()
    faux.connexionBancaire = { connexion, recuperation }
    faux.reglesIgnorees = [regle('assurance fictive')]
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    rendre()
    await recuperer()
    // Le relevé de l'onglet : le mouvement déjà importé d'un fichier est écarté de l'import.
    expect(screen.getByText('1 à importer').parentElement!.textContent).toContain('1 déjà dans un relevé importé en fichier')
    await act(async () => { screen.getByRole('button', { name: 'Importer 1 mouvement' }).click() })
    // Les règles de l'onglet : le statut écrit est celui qu'elles décident.
    const importe = faux.upserts.find((u) => u.table === 'lignes_bancaires')
    expect(importe?.valeur).toEqual([expect.objectContaining({ id_externe: 'eb:r:assurance', statut: 'ignoree' })])
    // Le rechargement de l'onglet : relue, la carte sait que ce mouvement est désormais au relevé — une
    // seconde récupération ne le proposerait plus. Sans lui, elle le reproposerait jusqu'à recharger la page.
    await screen.findByText(/1 mouvement importé dans le relevé/)
    await recuperer()
    const apercu = (await screen.findByText('0 à importer')).parentElement!.textContent!
    expect(apercu).toContain('1 déjà importé,')
  })

  it('une lecture partielle du relevé suspend l’import de la banque', async () => {
    reinitialiser()
    faux.connexionBancaire = { connexion, recuperation }
    faux.muet = { lignes_bancaires: 0 }
    rendre()
    await recuperer()
    expect(screen.getByText(/Import suspendu : une lecture de l'onglet est incomplète/)).toBeTruthy()
    expect((screen.getByRole('button', { name: /^Importer \d/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('une lecture partielle des règles « toujours ignorer » la suspend aussi', async () => {
    reinitialiser()
    faux.connexionBancaire = { connexion, recuperation }
    faux.reglesIgnorees = [regle('assurance fictive')]
    faux.muet = { regles_bancaires_ignorees: 0 }
    rendre()
    await recuperer()
    expect(screen.getByText(/Import suspendu : une lecture de l'onglet est incomplète/)).toBeTruthy()
    expect((screen.getByRole('button', { name: /^Importer \d/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('une lecture complète n’est pas suspendue — le garde symétrique', async () => {
    reinitialiser()
    faux.connexionBancaire = { connexion, recuperation }
    rendre()
    await recuperer()
    expect(screen.queryByText(/Import suspendu/)).toBeNull()
    expect((screen.getByRole('button', { name: /^Importer \d/ }) as HTMLButtonElement).disabled).toBe(false)
  })
  // LIGNE 26.6 (d) : la frontière de validation vient de l'onglet — la carte, montée seule, reçoit la sienne écrite à
  // la main. Le mouvement de juin 2025 déjà importé d'un fichier reste « déjà dans un relevé » ; l'autre tombe dans
  // l'exercice validé, ne s'importe pas, et la carte le dit.
  it('la carte reçoit la frontière de validation de l’onglet', async () => {
    reinitialiser()
    faux.connexionBancaire = { connexion, recuperation }
    rendre(TRESORERIE, false, [2025])
    await recuperer()
    expect(screen.getByText('0 à importer').parentElement!.textContent).toContain('1 déjà dans un relevé importé en fichier')
    expect(screen.getByText(/Un mouvement daté d’un exercice validé, au plus tard le 31\/12\/2025, ne s’importe pas/)).toBeTruthy()
  })
})

// LIGNE 26.7 : UN MOUVEMENT VERS UN COMPTE DE BILAN S'ÉCRIT (lib/compteDeBilan.ts). Ce qu'aucun test de `src/lib` ne
// peut voir : que l'écriture parte par la fonction de la base avec le compte — jamais par une mise à jour de la ligne —,
// qu'un compte tapé se lise et se refuse AVANT le clic avec le chemin qui convient, jugé sur le modèle et le compte du
// dirigeant du dossier, que la remise à traiter passe par la base, que la liste et la fiche disent le compte au lieu d'un
// « Rapproché » nu, et que le verrou partagé tienne.
describe('BanqueTab — un mouvement vers un compte de bilan s’écrit', () => {
  function preparer(ligne: Partial<LigneBancaire> = {}) {
    reinitialiser()
    faux.pieces = []
    faux.lignes = [ligneDeTest({ libelle: 'VIR VERS LIVRET A', montant: -1000, ...ligne })]
  }
  const ECRIT = { statut: 'rapprochee' as const, compte_bilan: '580000' }
  async function voirLesRapproches() {
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
  }
  function taper(saisie: string) {
    fireEvent.change(within(volet()).getByLabelText('Autre compte de bilan (classe 1 à 5)'), { target: { value: saisie } })
  }
  async function deplierAutreCompte() {
    await act(async () => { within(volet()).getByRole('button', { name: 'Autre compte de bilan…' }).click() })
  }

  it('écrit un virement entre comptes au 580000 par la base, et reste sur le mouvement', async () => {
    preparer()
    rendre()
    await ouvrir('VIR VERS LIVRET A')
    expect(within(volet()).getByRole('heading', { name: 'Sur un compte de bilan' })).toBeTruthy()
    await act(async () => { within(volet()).getByRole('button', { name: 'Virement entre comptes (580000)' }).click() })

    await waitFor(() => expect(within(volet()).getByRole('heading', { name: 'Écrit sur un compte de bilan' })).toBeTruthy())
    expect(faux.rpcs).toEqual([{
      nom: 'ecrire_mouvement_compte_bilan',
      args: {
        p_ligne_bancaire_id: 'ligne-1',
        p_compte: '580000',
        p_ecritures: [
          { compte: '580000', sens: 'debit', montant: 1000, libelle: 'VIR VERS LIVRET A' },
          { compte: '512000', sens: 'credit', montant: 1000, libelle: 'VIR VERS LIVRET A' },
        ],
      },
    }])
    // Plus de mise à jour directe du relevé : un compte sans son écriture manquerait au FEC.
    expect(faux.updatesLignes).toEqual([])
    const panneau = within(volet())
    expect(panneau.getByText('Écrit au 580000')).toBeTruthy()
    expect(panneau.getByText('Virement entre comptes')).toBeTruthy()
    expect(panneau.getByText('Compte 580000 — Virements internes · au débit')).toBeTruthy()
    // Ce que le 580000 garde, dit sur le mouvement écrit.
    expect(panneau.getByText(/le 580000 garde le solde de ce qui y a été versé/)).toBeTruthy()
    // Pas « Rapproché » ni « Rapproché avec » : sa preuve est le relevé.
    expect(panneau.queryByText(/^Rapproché$/)).toBeNull()
    expect(panneau.queryByText('Rapproché avec')).toBeNull()
    expect(panneau.getByRole('button', { name: 'Remettre à traiter' })).toBeTruthy()
  })

  it('un dépôt de garantie rendu s’écrit au crédit du 275000', async () => {
    preparer({ libelle: 'VIR RESTITUTION DEPOT', montant: 1500 })
    rendre()
    await ouvrir('VIR RESTITUTION DEPOT')
    await act(async () => { within(volet()).getByRole('button', { name: 'Dépôt de garantie (275000)' }).click() })

    await waitFor(() => expect(within(volet()).getByRole('heading', { name: 'Écrit sur un compte de bilan' })).toBeTruthy())
    expect(faux.rpcs[0].args.p_ecritures).toEqual([
      { compte: '275000', sens: 'credit', montant: 1500, libelle: 'Crédit du relevé du 02/06/2025' },
      { compte: '512000', sens: 'debit', montant: 1500, libelle: 'Crédit du relevé du 02/06/2025' },
    ])
    expect(within(volet()).getByText('Compte 275000 — Dépôts et cautionnements versés · au crédit')).toBeTruthy()
  })

  it('un compte tapé se lit sous la forme de l’application, se nomme, et s’écrit', async () => {
    preparer()
    rendre()
    await ouvrir('VIR VERS LIVRET A')
    await deplierAutreCompte()
    const ecrire = () => within(volet()).getByRole('button', { name: 'Écrire sur ce compte' })
    // Rien de tapé n'est pas un refus : le bouton attend, sans message en rouge.
    expect(ecrire().hasAttribute('disabled')).toBe(true)
    expect(within(volet()).queryAllByText(/Un compte se désigne/)).toHaveLength(0)

    taper('27 41')
    expect(within(volet()).getByText('Compte 274100 — Prêts, face à la banque.')).toBeTruthy()
    expect(ecrire().hasAttribute('disabled')).toBe(false)
    await act(async () => { ecrire().click() })

    await waitFor(() => expect(within(volet()).getByRole('heading', { name: 'Écrit sur un compte de bilan' })).toBeTruthy())
    expect(faux.rpcs).toEqual([expect.objectContaining({
      nom: 'ecrire_mouvement_compte_bilan',
      args: expect.objectContaining({ p_compte: '274100' }),
    })])
    // Un compte que l'application ne propose pas : le plan comptable le nomme, et la phrase du 580000 ne s'y ajoute pas.
    expect(within(volet()).getByText('Prêts')).toBeTruthy()
    expect(within(volet()).getByText('Compte 274100 · au débit')).toBeTruthy()
    expect(within(volet()).queryAllByText(/le 580000 garde le solde/)).toHaveLength(0)
  })

  it('un compte qui a son chemin se refuse avant le clic, en disant où va le mouvement', async () => {
    preparer()
    rendre()
    await ouvrir('VIR VERS LIVRET A')
    await deplierAutreCompte()
    taper('512')
    expect(within(volet()).getByText(/Le 512 est le compte du relevé lui-même/)).toBeTruthy()
    expect(within(volet()).getByRole('button', { name: 'Écrire sur ce compte' }).hasAttribute('disabled')).toBe(true)
    taper('6061')
    expect(within(volet()).getByText('Un compte de charge ou de produit (classe 6 ou 7) s’affecte par une catégorie.')).toBeTruthy()
    taper('27a')
    expect(within(volet()).getByText('Un numéro de compte ne s’écrit qu’avec des chiffres.')).toBeTruthy()
    expect(faux.rpcs).toEqual([])
  })

  // LE COMPTE DU DIRIGEANT EST CELUI DU DOSSIER : en engagement le 455000 est le sien, et « Mouvement personnel » l'écrit ;
  // en trésorerie le dirigeant est au 108000, et le 455000 se choisit. Une fiche qui jugerait le compte sur un modèle
  // figé laisserait passer l'un ou refuserait l'autre.
  it('en engagement, le compte du dirigeant se refuse ; en trésorerie, le même compte s’écrit', async () => {
    preparer()
    rendre(ENGAGEMENT)
    await ouvrir('VIR VERS LIVRET A')
    await deplierAutreCompte()
    taper('455')
    expect(within(volet()).getByText(/passent par « Virement personnel », qui les écrit sur son compte \(455000\)/)).toBeTruthy()
    expect(within(volet()).getByRole('button', { name: 'Écrire sur ce compte' }).hasAttribute('disabled')).toBe(true)
    cleanup()

    preparer()
    rendre(TRESORERIE)
    await ouvrir('VIR VERS LIVRET A')
    await deplierAutreCompte()
    taper('455')
    expect(within(volet()).queryAllByText(/passent par « Virement personnel »/)).toHaveLength(0)
    expect(within(volet()).getByRole('button', { name: 'Écrire sur ce compte' }).hasAttribute('disabled')).toBe(false)
  })

  it('n’écrit qu’une fois, même sur trois clics rapprochés', async () => {
    preparer()
    rendre()
    await ouvrir('VIR VERS LIVRET A')
    const bouton = within(volet()).getByRole('button', { name: 'Virement entre comptes (580000)' })
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(faux.rpcs).toHaveLength(1)
  })

  // Relâché avant la relecture, le verrou laisserait le bouton cliquable sur un mouvement déjà écrit : un second clic
  // réécrirait le compte.
  it('reste verrouillé tant que la relecture du relevé n’est pas revenue', async () => {
    preparer()
    rendre()
    await ouvrir('VIR VERS LIVRET A')
    faux.retenirLectureLignes = true
    await act(async () => { within(volet()).getByRole('button', { name: 'Virement entre comptes (580000)' }).click() })
    expect(within(volet()).getByRole('button', { name: 'Virement entre comptes (580000)' }).hasAttribute('disabled')).toBe(true)
    await act(async () => { faux.resoudreLectureLignes?.() })
    await waitFor(() => expect(within(volet()).getByRole('heading', { name: 'Écrit sur un compte de bilan' })).toBeTruthy())
  })

  it('un refus de la base se dit, et le mouvement reste à traiter', async () => {
    preparer()
    faux.erreurRpc = 'refus simulé'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir('VIR VERS LIVRET A')
    await act(async () => { within(volet()).getByRole('button', { name: 'Dépôt de garantie (275000)' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/Le mouvement n'a pas pu être écrit au compte 275000 : refus simulé/)))
    expect(within(volet()).getByText('Non rapproché')).toBeTruthy()
  })

  // DÉFENSIF : un mouvement à traiter qui porte un autre classement — un drapeau de mouvement personnel resté d'avant —
  // se refuse une fois, en tête, et aucun compte ne s'offre.
  it('un mouvement déjà classé se refuse avant le clic', async () => {
    preparer({ prelevement_personnel: true })
    rendre()
    await ouvrir('VIR VERS LIVRET A')
    expect(within(volet()).getByText(/annule d’abord ce classement/)).toBeTruthy()
    expect(within(volet()).getByRole('button', { name: 'Virement entre comptes (580000)' }).hasAttribute('disabled')).toBe(true)
  })

  it('un mouvement de zéro euro ne s’offre pas à un compte de bilan', async () => {
    preparer({ montant: 0 })
    rendre()
    await ouvrir('VIR VERS LIVRET A')
    expect(within(volet()).getByRole('heading', { name: 'Sans justificatif' })).toBeTruthy()
    expect(within(volet()).queryAllByRole('heading', { name: 'Sur un compte de bilan' })).toHaveLength(0)
  })

  it('la liste dit le compte et son libellé, jamais un « Rapproché » nu ni « sans justificatif »', async () => {
    preparer(ECRIT)
    rendre()
    await voirLesRapproches()
    expect(await screen.findByText('Écrit au 580000 — Virements internes')).toBeTruthy()
    expect(screen.queryByText(/^Rapproché$/)).toBeNull()
    expect(screen.queryByText('Rapproché sans justificatif')).toBeNull()
  })

  it('remettre à traiter passe par la base, qui retirez l’écriture avec le compte', async () => {
    preparer(ECRIT)
    rendre()
    await voirLesRapproches()
    await ouvrir('VIR VERS LIVRET A')
    await act(async () => { within(volet()).getByRole('button', { name: 'Remettre à traiter' }).click() })
    await waitFor(() => expect(within(volet()).getByText('Non rapproché')).toBeTruthy())
    expect(faux.rpcs).toEqual([{ nom: 'retirer_mouvement_compte_bilan', args: { p_ligne_bancaire_id: 'ligne-1' } }])
    expect(faux.updatesLignes).toEqual([])
  })

  it('une remise à traiter que la base refuse se dit, et le compte reste', async () => {
    preparer(ECRIT)
    faux.erreurRpc = 'refus simulé'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await voirLesRapproches()
    await ouvrir('VIR VERS LIVRET A')
    await act(async () => { within(volet()).getByRole('button', { name: 'Remettre à traiter' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/Le mouvement n'a pas pu être remis à traiter : refus simulé/)))
    expect(within(volet()).getByText('Écrit au 580000')).toBeTruthy()
  })

  it('changer de compte réécrit par la même fonction, qui remplacez le compte et l’écriture', async () => {
    preparer(ECRIT)
    rendre()
    await voirLesRapproches()
    await ouvrir('VIR VERS LIVRET A')
    // Replié tant qu'on ne le demande pas.
    expect(within(volet()).queryAllByRole('button', { name: 'Dépôt de garantie (275000)' })).toHaveLength(0)
    await act(async () => { within(volet()).getByRole('button', { name: 'Changer de compte…' }).click() })
    await act(async () => { within(volet()).getByRole('button', { name: 'Dépôt de garantie (275000)' }).click() })
    await waitFor(() => expect(within(volet()).getByText('Écrit au 275000')).toBeTruthy())
    expect(faux.rpcs).toEqual([expect.objectContaining({
      nom: 'ecrire_mouvement_compte_bilan', args: expect.objectContaining({ p_compte: '275000' }),
    })])
  })

  it('figé par un exercice validé, il se lit sans rien proposer', async () => {
    preparer(ECRIT)
    rendre(TRESORERIE, false, [2025])
    await voirLesRapproches()
    await ouvrir('VIR VERS LIVRET A')
    expect(within(volet()).getByRole('heading', { name: 'Écrit sur un compte de bilan' })).toBeTruthy()
    expect(within(volet()).queryAllByRole('button', { name: 'Changer de compte…' })).toHaveLength(0)
    expect(within(volet()).queryAllByRole('button', { name: 'Remettre à traiter' })).toHaveLength(0)
  })

  // « Ignorer » n'écrit rien : la fiche le dit avant le clic, et sur un mouvement ignoré.
  it('dit qu’un mouvement ignoré n’est écrit nulle part', async () => {
    preparer()
    rendre()
    await ouvrir('VIR VERS LIVRET A')
    expect(within(volet()).getByText(/« Ne pas comptabiliser » n’écrit rien, ni au brouillon ni au FEC/)).toBeTruthy()
    cleanup()

    preparer({ statut: 'ignoree' })
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'Ignorés' })).click() })
    await ouvrir('VIR VERS LIVRET A')
    expect(within(volet()).getByText(/Ignoré : ce mouvement n’est écrit nulle part/)).toBeTruthy()
    cleanup()

    // Le garde symétrique : un mouvement personnel est classé « ignoré » lui aussi, mais il s'écrit sur le compte du
    // dirigeant — lui dire qu'il n'est écrit nulle part serait faux.
    preparer({ statut: 'ignoree', prelevement_personnel: true })
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'Ignorés' })).click() })
    await ouvrir('VIR VERS LIVRET A')
    expect(within(volet()).getByRole('heading', { name: 'Mouvement personnel' })).toBeTruthy()
    expect(within(volet()).queryAllByText(/Ignoré : ce mouvement n’est écrit nulle part/)).toHaveLength(0)
  })
})

// LIGNE 26.8 : LE PRÉLÈVEMENT DE LA TVA SE RAPPROCHE DE SA DÉCLARATION, le remboursement d'un crédit aussi
// (lib/liquidationTva.ts). Ce qu'aucun test de `src/lib` ne peut voir : que la fiche PROPOSE la déclaration que le
// mouvement règle exactement — et aucune quand plusieurs conviennent, ou quand le relevé est lu en partie —, qu'elle
// écrive par la base et pas autrement, UNE fois sous trois clics, qu'elle annule par la base, et que le lot des règles
// laisse de côté un prélèvement qui paie une déclaration.
function declarationDeTest(o: Partial<DeclarationTva> = {}): DeclarationTva {
  return {
    id: 'decl-t1', dossier_id: 'dossier-de-test', periode_debut: '2025-01-01', periode_fin: '2025-03-31',
    tva_declaree: 1200, credit_anterieur: 0, remboursement_demande: 0, date_declaration: '2025-04-15', notes: null,
    created_at: '2025-04-15T10:00:00Z',
    cases: { l16: 1500, l19: 0, l20: 300, l21: 0, l22: 0, l23: 300, l25: 0, l26: 0, l27: 0, l28: 1200, l32: 1200 },
    tva_collectee: 1500.4, tva_deductible: 300.2, tva_deductible_immobilisations: 0, ...o,
  }
}

describe('BanqueTab — le paiement et le remboursement de la TVA', () => {
  const T2 = declarationDeTest({ id: 'decl-t2', periode_debut: '2025-04-01', periode_fin: '2025-06-30', date_declaration: '2025-07-15' })
  const CREDIT = declarationDeTest({
    id: 'decl-credit', periode_debut: '2025-04-01', periode_fin: '2025-06-30', tva_declaree: -900, remboursement_demande: 800,
    cases: { l16: 100, l19: 0, l20: 1000, l21: 0, l22: 0, l23: 1000, l25: 900, l26: 800, l27: 100, l28: 0, l32: 0 },
    tva_collectee: 100, tva_deductible: 1000, date_declaration: '2025-07-15',
  })
  function preparer(ligne: Partial<LigneBancaire> = {}, declarations: DeclarationTva[] = [declarationDeTest()]) {
    reinitialiser()
    faux.pieces = []
    faux.declarations = declarations
    faux.lignes = [ligneDeTest({ libelle: 'PRLV SEPA DGFIP TVA', montant: -1200, date: '2025-04-28', ...ligne })]
  }
  const PAYE = { statut: 'rapprochee' as const, declaration_tva_id: 'decl-t1' }
  // Les options de la liste, espaces insécables du montant ramenées à des espaces ordinaires.
  const options = (liste: HTMLSelectElement) => [...liste.options].map((o) => (o.textContent ?? '').replace(/\s/g, ' '))
  async function voirLesRapproches() {
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
  }

  it('propose la déclaration dont le prélèvement règle exactement la TVA, et la rapproche par la base', async () => {
    preparer()
    rendre(TRESORERIE, true)
    await ouvrir('PRLV SEPA DGFIP TVA')
    const panneau = within(volet())
    expect(panneau.getByRole('heading', { name: 'Paiement de TVA proposé' })).toBeTruthy()
    expect(panneau.getByText('Déclaration de TVA du 1er trimestre 2025')).toBeTruthy()
    expect(panneau.getByText('Déposée le 15/04/2025 · 1 200,00 € à payer')).toBeTruthy()
    expect(panneau.getByText('Même montant que la TVA qui reste à payer')).toBeTruthy()
    expect(panneau.getByText('28 jours d’écart avec la fin de la période')).toBeTruthy()
    // Une proposition remplace « Aucune pièce proposée » : ce mouvement a quelque chose en face.
    expect(panneau.queryByText('Aucune pièce proposée pour ce mouvement.')).toBeNull()
    // Sous « Sans justificatif », l'affectation est déconseillée, en disant pourquoi.
    expect(panneau.getByText('Ce paiement ressemble au paiement d’une déclaration de TVA (ci-dessus) : affecté à une catégorie, la TVA compterait en charge.')).toBeTruthy()

    await act(async () => { panneau.getByRole('button', { name: 'Rapprocher de cette déclaration' }).click() })

    await waitFor(() => expect(within(volet()).getByRole('heading', { name: 'Paiement de TVA' })).toBeTruthy())
    expect(faux.rpcs).toEqual([{
      nom: 'rapprocher_declaration_tva',
      args: {
        p_ligne_bancaire_id: 'ligne-1',
        p_declaration_id: 'decl-t1',
        p_ecriture: [
          { compte: '512000', sens: 'credit', montant: 1200, libelle: 'PRLV SEPA DGFIP TVA' },
          { compte: '445510', sens: 'debit', montant: 1200, libelle: 'PRLV SEPA DGFIP TVA' },
        ],
      },
    }])
    // Plus de mise à jour directe du relevé : un lien sans son écriture manquerait au FEC.
    expect(faux.updatesLignes).toEqual([])
    const apres = within(volet())
    expect(apres.getByText('Paiement de TVA — 1er trimestre 2025')).toBeTruthy()
    expect(apres.getByText('Déposée le 15/04/2025 · payée')).toBeTruthy()
    expect(apres.getByText(/le prélèvement solde la TVA à décaisser \(445510\), face à la banque\. « Annuler le rapprochement » retire aussi son écriture\./)).toBeTruthy()
    // Pas de « Rapproché » nu, ni « Rapproché avec » : sa preuve est le relevé.
    expect(apres.queryByText(/^Rapproché$/)).toBeNull()
    expect(apres.queryByText('Rapproché avec')).toBeNull()
    expect(apres.getByRole('button', { name: 'Annuler le rapprochement' })).toBeTruthy()
  })

  it('le remboursement d’un crédit reçu se rapproche de sa déclaration, au 445830', async () => {
    preparer({ libelle: 'VIR DGFIP REMBOURSEMENT CREDIT TVA', montant: 800, date: '2025-09-02' }, [CREDIT])
    rendre(TRESORERIE, true)
    await ouvrir('VIR DGFIP REMBOURSEMENT CREDIT TVA')
    const panneau = within(volet())
    expect(panneau.getByRole('heading', { name: 'Remboursement de TVA proposé' })).toBeTruthy()
    expect(panneau.getByText('Déposée le 15/07/2025 · remboursement de 800,00 € attendu')).toBeTruthy()
    expect(panneau.getByText('Même montant que le remboursement encore attendu')).toBeTruthy()
    await act(async () => { panneau.getByRole('button', { name: 'Rapprocher de cette déclaration' }).click() })
    await waitFor(() => expect(within(volet()).getByText('Remboursement de TVA — 2e trimestre 2025')).toBeTruthy())
    expect(faux.rpcs[0].args.p_ecriture).toEqual([
      { compte: '512000', sens: 'debit', montant: 800, libelle: 'Crédit du relevé du 02/09/2025' },
      { compte: '445830', sens: 'credit', montant: 800, libelle: 'Crédit du relevé du 02/09/2025' },
    ])
    expect(within(volet()).getByText('Déposée le 15/07/2025 · remboursement reçu')).toBeTruthy()
  })

  // Deux trimestres qui attendent le même montant : mettre le premier en avant trancherait par l'ordre de tri.
  it('deux déclarations qui conviennent aussi bien : aucune n’est mise en avant, chacune se choisit', async () => {
    preparer({ date: '2025-07-28' }, [declarationDeTest(), T2])
    rendre(TRESORERIE, true)
    await ouvrir('PRLV SEPA DGFIP TVA')
    const panneau = within(volet())
    expect(panneau.getByRole('heading', { name: '2 déclarations de TVA conviennent aussi bien' })).toBeTruthy()
    expect(panneau.queryAllByRole('heading', { name: 'Paiement de TVA proposé' })).toHaveLength(0)
    expect(panneau.queryAllByRole('button', { name: 'Rapprocher de cette déclaration' })).toHaveLength(0)
    const boutons = panneau.getAllByRole('button', { name: 'Rapprocher de celle-ci' })
    expect(boutons).toHaveLength(2)
    // La plus récente d'abord : le 2e trimestre.
    expect(panneau.getAllByText(/^Déclaration de TVA du/).map((e) => e.textContent)).toEqual([
      'Déclaration de TVA du 2e trimestre 2025', 'Déclaration de TVA du 1er trimestre 2025',
    ])
    await act(async () => { boutons[1].click() })
    await waitFor(() => expect(faux.rpcs).toHaveLength(1))
    expect(faux.rpcs[0].args.p_declaration_id).toBe('decl-t1')
  })

  it('une déclaration qu’il ne règle pas exactement se choisit à la main', async () => {
    preparer({ montant: -500 })
    rendre(TRESORERIE, true)
    await ouvrir('PRLV SEPA DGFIP TVA')
    const panneau = within(volet())
    expect(panneau.queryAllByRole('heading', { name: 'Paiement de TVA proposé' })).toHaveLength(0)
    expect(panneau.getByRole('heading', { name: 'Paiement de TVA' })).toBeTruthy()
    const liste = panneau.getByLabelText('Déclaration de TVA') as HTMLSelectElement
    expect(options(liste)).toEqual(['— Choisir —', '1er trimestre 2025 — TVA à payer 1 200,00 €'])
    const rapprocher = panneau.getByRole('button', { name: 'Rapprocher' })
    // Rien ne part au changement de la liste : sur une liste qui a le focus, les flèches changent la valeur.
    expect(rapprocher.hasAttribute('disabled')).toBe(true)
    fireEvent.change(liste, { target: { value: 'decl-t1' } })
    expect(faux.rpcs).toEqual([])
    await act(async () => { rapprocher.click() })
    await waitFor(() => expect(faux.rpcs).toEqual([expect.objectContaining({
      nom: 'rapprocher_declaration_tva', args: expect.objectContaining({ p_declaration_id: 'decl-t1' }),
    })]))
  })

  it('le choix dit ce qu’une déclaration a déjà reçu, et rien avant la fin de sa période', async () => {
    preparer({ montant: -500 })
    faux.lignes.push(ligneDeTest({ id: 'acompte', libelle: 'PRLV DGFIP ACOMPTE', montant: -700, date: '2025-04-20', ...PAYE }))
    rendre(TRESORERIE, true)
    await ouvrir('PRLV SEPA DGFIP TVA')
    // Le reste vaut 500 : le solde est proposé, et le choix dit ce qui a déjà été payé.
    expect(within(volet()).getByText('Déposée le 15/04/2025 · payée 700,00 € sur 1 200,00 €')).toBeTruthy()
    const liste = within(volet()).getByLabelText('Déclaration de TVA') as HTMLSelectElement
    expect(options(liste)).toContain('1er trimestre 2025 — TVA à payer 1 200,00 €, payé 700,00 €')
    cleanup()

    preparer({ date: '2025-03-20' })
    rendre(TRESORERIE, true)
    await ouvrir('PRLV SEPA DGFIP TVA')
    expect(within(volet()).getByText('Aucune déclaration enregistrée avant ce mouvement n’a de TVA à payer.')).toBeTruthy()
    expect(within(volet()).queryAllByLabelText('Déclaration de TVA')).toHaveLength(0)
  })

  // DÉFENSIF : un mouvement à traiter qui porte un autre classement — un drapeau resté d'avant — se refuse avant le clic.
  it('un mouvement déjà classé se refuse avant le clic', async () => {
    preparer({ prelevement_personnel: true })
    rendre(TRESORERIE, true)
    await ouvrir('PRLV SEPA DGFIP TVA')
    expect(within(volet()).getAllByText(/annule d’abord ce classement/).length).toBeGreaterThan(0)
    expect(within(volet()).getByRole('button', { name: 'Rapprocher de cette déclaration' }).hasAttribute('disabled')).toBe(true)
  })

  it('n’écrit qu’une fois, même sur trois clics rapprochés', async () => {
    preparer()
    rendre(TRESORERIE, true)
    await ouvrir('PRLV SEPA DGFIP TVA')
    const bouton = within(volet()).getByRole('button', { name: 'Rapprocher de cette déclaration' })
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(faux.rpcs).toHaveLength(1)
  })

  // Relâché avant la relecture, le verrou laisserait le bouton cliquable sur un mouvement déjà rapproché.
  it('reste verrouillé tant que la relecture du relevé n’est pas revenue', async () => {
    preparer()
    rendre(TRESORERIE, true)
    await ouvrir('PRLV SEPA DGFIP TVA')
    faux.retenirLectureLignes = true
    await act(async () => { within(volet()).getByRole('button', { name: 'Rapprocher de cette déclaration' }).click() })
    expect(within(volet()).getByRole('button', { name: 'Rapprocher de cette déclaration' }).hasAttribute('disabled')).toBe(true)
    await act(async () => { faux.resoudreLectureLignes?.() })
    await waitFor(() => expect(within(volet()).getByRole('heading', { name: 'Paiement de TVA' })).toBeTruthy())
  })

  it('un refus de la base se dit, et le mouvement reste à traiter', async () => {
    preparer()
    faux.erreurRpc = 'refus simulé'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre(TRESORERIE, true)
    await ouvrir('PRLV SEPA DGFIP TVA')
    await act(async () => { within(volet()).getByRole('button', { name: 'Rapprocher de cette déclaration' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith("Le rapprochement n'a pas pu être enregistré : refus simulé"))
    expect(within(volet()).getByText('Non rapproché')).toBeTruthy()
  })

  it('la liste dit la période payée, jamais un « Rapproché » nu', async () => {
    preparer(PAYE)
    rendre(TRESORERIE, true)
    await voirLesRapproches()
    expect(await screen.findByText('Paiement de TVA — 1er trimestre 2025')).toBeTruthy()
    expect(screen.queryByText(/^Rapproché$/)).toBeNull()
    expect(screen.queryByText('Rapproché sans justificatif')).toBeNull()
  })

  it('annuler le rapprochement passe par la base, qui retirez l’écriture avec le lien', async () => {
    preparer(PAYE)
    rendre(TRESORERIE, true)
    await voirLesRapproches()
    await ouvrir('PRLV SEPA DGFIP TVA')
    await act(async () => { within(volet()).getByRole('button', { name: 'Annuler le rapprochement' }).click() })
    await waitFor(() => expect(within(volet()).getByText('Non rapproché')).toBeTruthy())
    expect(faux.rpcs).toEqual([{ nom: 'retirer_rapprochement_declaration_tva', args: { p_ligne_bancaire_id: 'ligne-1' } }])
    expect(faux.updatesLignes).toEqual([])
  })

  it('une annulation que la base refuse se dit, et le lien reste', async () => {
    preparer(PAYE)
    faux.erreurRpc = 'refus simulé'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre(TRESORERIE, true)
    await voirLesRapproches()
    await ouvrir('PRLV SEPA DGFIP TVA')
    await act(async () => { within(volet()).getByRole('button', { name: 'Annuler le rapprochement' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith("Le rapprochement n'a pas pu être annulé : refus simulé"))
    expect(within(volet()).getByText('Paiement de TVA — 1er trimestre 2025')).toBeTruthy()
  })

  it('changer de déclaration réécrit par la même fonction, qui remplacez le lien et l’écriture', async () => {
    preparer({ ...PAYE, date: '2025-07-28' }, [declarationDeTest(), T2])
    rendre(TRESORERIE, true)
    await voirLesRapproches()
    await ouvrir('PRLV SEPA DGFIP TVA')
    // Replié tant qu'on ne le demande pas.
    expect(within(volet()).queryAllByLabelText('Déclaration de TVA')).toHaveLength(0)
    await act(async () => { within(volet()).getByRole('button', { name: 'Changer de déclaration…' }).click() })
    fireEvent.change(within(volet()).getByLabelText('Déclaration de TVA'), { target: { value: 'decl-t2' } })
    await act(async () => { within(volet()).getByRole('button', { name: 'Rapprocher de celle-ci' }).click() })
    await waitFor(() => expect(within(volet()).getByText('Paiement de TVA — 2e trimestre 2025')).toBeTruthy())
    expect(faux.rpcs).toEqual([expect.objectContaining({
      nom: 'rapprocher_declaration_tva', args: expect.objectContaining({ p_declaration_id: 'decl-t2' }),
    })])
  })

  it('figé par un exercice validé, il se lit sans rien proposer', async () => {
    preparer(PAYE)
    rendre(TRESORERIE, true, [2025])
    await voirLesRapproches()
    await ouvrir('PRLV SEPA DGFIP TVA')
    expect(within(volet()).getByRole('heading', { name: 'Paiement de TVA' })).toBeTruthy()
    expect(within(volet()).queryAllByRole('button', { name: 'Changer de déclaration…' })).toHaveLength(0)
    expect(within(volet()).queryAllByRole('button', { name: 'Annuler le rapprochement' })).toHaveLength(0)
  })

  it('une déclaration non lue se dit sur le mouvement qui la paie', async () => {
    preparer(PAYE, [])
    rendre(TRESORERIE, true)
    await voirLesRapproches()
    expect(await screen.findByText('Paiement de TVA')).toBeTruthy()
    await ouvrir('PRLV SEPA DGFIP TVA')
    expect(within(volet()).getByText('La déclaration rapprochée ne figure pas parmi les déclarations de TVA lues.')).toBeTruthy()
  })

  // Un paiement non lu ferait passer une déclaration payée pour une déclaration qui attend exactement ce montant.
  it('sur un relevé lu en partie, aucune déclaration n’est proposée, et ce qu’elles ont reçu ne se dit pas', async () => {
    preparer()
    faux.lignes.push(ligneDeTest({ id: 'non-lu', libelle: 'PRLV DGFIP', montant: -1200, date: '2025-04-20', ...PAYE }))
    faux.muet = { lignes_bancaires: 1 }
    rendre(TRESORERIE, true)
    await ouvrir('PRLV SEPA DGFIP TVA')
    const panneau = within(volet())
    expect(panneau.queryAllByRole('heading', { name: 'Paiement de TVA proposé' })).toHaveLength(0)
    expect(panneau.getByText(/Le relevé n’a pas pu être lu en entier : ce que chaque déclaration a déjà reçu n’est pas connu, et aucune n’est proposée\./)).toBeTruthy()
    const liste = panneau.getByLabelText('Déclaration de TVA') as HTMLSelectElement
    expect(options(liste)).toContain('1er trimestre 2025 — TVA à payer 1 200,00 €')
    expect(screen.queryByText('Non rapproché · suggestion')).toBeNull()
  })

  // Le paiement LU ne dit pas tout ce qu'elle a reçu : un autre, au-delà de la coupure, a pu la solder. « Payé 700 » serait
  // une moitié de vérité qui se lirait comme un reste à payer.
  it('sur un relevé lu en partie, le paiement lu d’une déclaration ne se dit ni au choix ni sur le mouvement qui la paie', async () => {
    function avecUnAcompteLuEtUnMouvementNonLu() {
      preparer({ montant: -500 })
      faux.lignes.push(
        ligneDeTest({ id: 'acompte', libelle: 'PRLV DGFIP ACOMPTE', montant: -700, date: '2025-04-20', ...PAYE }),
        ligneDeTest({ id: 'non-lu', libelle: 'PRLV DGFIP', montant: -500, date: '2025-04-22', ...PAYE }),
      )
      faux.muet = { lignes_bancaires: 2 }
    }
    avecUnAcompteLuEtUnMouvementNonLu()
    rendre(TRESORERIE, true)
    await ouvrir('PRLV SEPA DGFIP TVA')
    expect(options(within(volet()).getByLabelText('Déclaration de TVA') as HTMLSelectElement))
      .toEqual(['— Choisir —', '1er trimestre 2025 — TVA à payer 1 200,00 €'])
    cleanup()

    avecUnAcompteLuEtUnMouvementNonLu()
    rendre(TRESORERIE, true)
    await voirLesRapproches()
    await ouvrir('PRLV DGFIP ACOMPTE')
    expect(within(volet()).getByText('Paiement de TVA — 1er trimestre 2025')).toBeTruthy()
    expect(within(volet()).getByText('Déposée le 15/04/2025')).toBeTruthy()
    expect(within(volet()).queryByText(/payée/)).toBeNull()
  })

  // DÉFENSIF : aucune contrainte ne lie `piece_id` au statut — un mouvement à traiter peut porter une pièce restée d'avant.
  // La liste n'offre que les déclarations qui attendent ce mouvement, mais le refus du MOUVEMENT tient toujours : choisie,
  // la déclaration se refuse avant le clic, et le dit sous la liste.
  it('une déclaration choisie pour un mouvement qui porte encore une pièce se refuse, sous la liste, avant le clic', async () => {
    preparer({ montant: -500, piece_id: 'piece-restee' })
    rendre(TRESORERIE, true)
    await ouvrir('PRLV SEPA DGFIP TVA')
    const liste = within(volet()).getByLabelText('Déclaration de TVA') as HTMLSelectElement
    const champ = within(liste.closest('.field') as HTMLElement)
    expect(champ.queryByText(REFUS_PAIEMENT_TVA_CLASSE)).toBeNull()
    fireEvent.change(liste, { target: { value: 'decl-t1' } })
    expect(champ.getByText(REFUS_PAIEMENT_TVA_CLASSE)).toBeTruthy()
    const rapprocher = champ.getByRole('button', { name: 'Rapprocher' })
    expect(rapprocher.hasAttribute('disabled')).toBe(true)
    await act(async () => { rapprocher.click() })
    expect(faux.rpcs).toEqual([])
  })

  it('la liste signale la suggestion — pas sur un relevé lu en partie', async () => {
    preparer()
    rendre(TRESORERIE, true)
    expect(await screen.findByText('Non rapproché · suggestion')).toBeTruthy()
  })

  it('un prélèvement qui ressemble au précédent ignoré n’est pas proposé à l’ignorer : la TVA s’écrit', async () => {
    preparer({ date: '2025-04-28' })
    faux.lignes.push(
      ligneDeTest({ id: 'avant-1', libelle: 'PRLV SEPA DGFIP TVA', montant: -1200, date: '2025-02-27', statut: 'ignoree' }),
      ligneDeTest({ id: 'avant-2', libelle: 'PRLV SEPA DGFIP TVA', montant: -1200, date: '2025-03-28', statut: 'ignoree' }),
    )
    rendre(TRESORERIE, true)
    await ouvrir('PRLV SEPA DGFIP TVA')
    expect(within(volet()).queryAllByRole('button', { name: /comme les 2 précédents/ })).toHaveLength(0)
    expect(within(volet()).getByRole('button', { name: 'Rapprocher de cette déclaration' })).toBeTruthy()
  })

  it('un dossier sans déclaration ne parle pas de déclaration de TVA', async () => {
    preparer({}, [])
    rendre(TRESORERIE, true)
    await ouvrir('PRLV SEPA DGFIP TVA')
    expect(within(volet()).queryAllByRole('heading', { name: /TVA/ })).toHaveLength(0)
  })

  const FRAIS = categorieDeTest()
  function preparerLot() {
    preparer()
    faux.categories = [FRAIS]
    faux.lignes.push(ligneDeTest({ id: 'l-frais', libelle: 'PRLV SEPA DGFIP FRAIS', montant: -8.5, date: '2025-05-10' }))
    faux.reglesAffectation = [regleDeTest({ motif: 'dgfip', sens: 'decaissement', categorie_id: 'cat-frais' })]
  }

  // Une règle au nom du Trésor désigne la TVA comme ses frais : affectée en lot, la TVA compterait en charge.
  it('le lot des règles écarte un prélèvement qui paie exactement une déclaration, et le dit', async () => {
    preparerLot()
    rendre(TRESORERIE, true)
    expect(await screen.findByText('Affectations proposées par vos règles (1)')).toBeTruthy()
    expect(screen.getByText(/1 mouvement à rapprocher plutôt qu'affecter/)).toBeTruthy()
    expect(screen.getByText(/: Il ressemble au paiement de la TVA du 1er trimestre 2025 : à rapprocher de sa déclaration, pas à affecter — la TVA compterait en charge\.$/)).toBeTruthy()
    await act(async () => { screen.getByRole('button', { name: 'Affecter ce mouvement' }).click() })
    const envoi = faux.rpcs.find((r) => r.nom === 'affecter_mouvements_bancaires')
    expect((envoi!.args.p_affectations as { ligne_bancaire_id: string }[]).map((a) => a.ligne_bancaire_id)).toEqual(['l-frais'])
  })

  it('suspend le lot sur une lecture partielle des déclarations, et le dit — jusque dans la fiche', async () => {
    preparerLot()
    faux.muet = { declarations_tva: 0 }
    rendre(TRESORERIE, true)
    expect(await screen.findByText(/Les déclarations de TVA n'ont pas pu être lues en entier/)).toBeTruthy()
    expect(screen.getByText(/Affectation en lot suspendue/)).toBeTruthy()
    // Sans les déclarations, le prélèvement n'est plus reconnu : le lot le proposerait avec les frais — c'est
    // précisément ce que la suspension empêche d'écrire.
    const bouton = screen.getByRole('button', { name: 'Affecter les 2' })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    await act(async () => { bouton.click() })
    expect(faux.rpcs.filter((r) => r.nom === 'affecter_mouvements_bancaires')).toEqual([])
    await ouvrir('PRLV SEPA DGFIP TVA')
    expect(within(volet()).getByText('Les déclarations de TVA n’ont pas pu être lues en entier : une déclaration peut manquer à ce choix. Rechargez la page.')).toBeTruthy()
  })
})

// LIGNE 26.6 (d) : CE QU'UN EXERCICE VALIDÉ A FIGÉ. Un mouvement daté au plus tard à la frontière ne s'importe, ne se
// rapproche, ne se classe et ne se modifie plus — la base le refuse (`garder_mouvement_valide`). Ce qu'aucun test de
// `src/lib` ne voit : que l'écran lise les exercices validés que la page du dossier lui fournit, écarte ces lignes des
// deux imports en le disant, ne propose plus aucun geste sur un mouvement figé — en le disant aussi —, et ne réclame
// plus le taux de TVA qu'il ne pourrait plus recevoir.
describe('BanqueTab — un exercice validé', () => {
  const alertes: string[] = []
  beforeEach(() => {
    alertes.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
  })
  const RECETTES = categorieDeTest({
    id: 'cat-recettes', code: 'ventes_prestations', libelle: 'Ventes / prestations', ordre: 10,
    compte_comptable: '706000', poste_2035: 'Recettes',
  })
  const EMPRUNT: Emprunt = {
    id: 'emp-1', dossier_id: 'dossier-de-test', nom: 'Prêt matériel', organisme_preteur: 'Banque du Midi',
    capital_initial: 12000, taux_annuel: 3.6, date_debut: '2025-01-05', duree_mois: 24, created_at: '2025-01-05T10:00:00Z', updated_at: '2025-01-05T10:00:00Z',
  }
  async function voirLesRapproches() {
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
  }
  // `bouton` : ce que le bouton dit — ce qui ENTRERA, jamais le nombre d'opérations du fichier.
  async function deposerCsv(csv: string, bouton = 'Importer 2 lignes') {
    const fichier = new File([csv], 'releve.csv', { type: 'text/csv' })
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [fichier] } }) })
    return screen.findByRole('button', { name: bouton })
  }
  const lot = () => faux.insertions.filter((i) => i.table === 'lignes_bancaires')

  it('l’import d’un fichier écarte la ligne d’un exercice validé, importe les autres, et le dit', async () => {
    reinitialiser()
    faux.lignes = []
    rendre(TRESORERIE, false, [2025])
    const bouton = await deposerCsv('Date;Libellé;Montant\n05/06/2025;VIR CLIENT DUPONT;250,00\n10/01/2026;VIR CLIENT MARTIN;300,00\n', 'Importer 1 ligne')
    await act(async () => { bouton.click() })
    expect(lot()).toHaveLength(1)
    expect(lot()[0].valeur).toEqual([expect.objectContaining({ libelle: 'VIR CLIENT MARTIN', montant: 300 })])
    expect(alertes).toEqual([expect.stringMatching(
      /1 ligne importée, 1 datée d’un exercice validé, non importée\.[\s\S]*Une ligne datée d’un exercice validé, au plus tard le 31\/12\/2025, ne s’importe pas/,
    )])
  })

  it('plusieurs lignes d’un exercice validé se disent au pluriel', async () => {
    reinitialiser()
    faux.lignes = []
    rendre(TRESORERIE, false, [2025])
    const bouton = await deposerCsv(
      'Date;Libellé;Montant\n05/06/2025;VIR CLIENT DUPONT;250,00\n06/06/2025;VIR CLIENT DURAND;120,00\n10/01/2026;VIR CLIENT MARTIN;300,00\n', 'Importer 1 ligne')
    await act(async () => { bouton.click() })
    expect(lot()[0].valeur).toEqual([expect.objectContaining({ libelle: 'VIR CLIENT MARTIN' })])
    expect(alertes).toEqual([expect.stringMatching(
      /2 datées d’un exercice validé[\s\S]*2 lignes datées d’un exercice validé, au plus tard le 31\/12\/2025, ne s’importent pas — un exercice validé ne reçoit plus de mouvement\. Le relevé de cet exercice ne les porte pas/,
    )])
  })

  it('un relevé dont rien n’est à importer le dit, sans rien envoyer', async () => {
    // Le 02/06/2025 est déjà au relevé ; le 05/06/2025 tombe dans l'exercice validé.
    reinitialiser()
    rendre(TRESORERIE, false, [2025])
    const bouton = await deposerCsv('Date;Libellé;Montant\n02/06/2025;PRLV SEPA FOURNISSEUR;-100,00\n05/06/2025;VIR CLIENT DUPONT;250,00\n', 'Aucune ligne à importer')
    await act(async () => { bouton.click() })
    expect(lot()).toHaveLength(0)
    expect(screen.getByText(/Rien à importer : une ligne datée d’un exercice validé, au plus tard le 31\/12\/2025, ne s’importe pas.*L’autre est déjà au relevé\./)).toBeTruthy()
  })

  // Le garde symétrique : sans exercice validé, la même ligne s'importe, et rien n'est dit.
  it('sans exercice validé, la ligne de 2025 s’importe', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposerCsv('Date;Libellé;Montant\n05/06/2025;VIR CLIENT DUPONT;250,00\n10/01/2026;VIR CLIENT MARTIN;300,00\n')
    await act(async () => { bouton.click() })
    expect(lot()[0].valeur).toHaveLength(2)
    expect(alertes).toEqual([])
  })

  it('le chemin PDF écarte aussi la ligne d’un exercice validé, et le dit', async () => {
    reinitialiser()
    faux.lignes = []
    faux.lignesPdf = [
      { texte: '05/06/2025 VIR CLIENT DUPONT 250,00', xFin: 0 },
      { texte: '10/01/2026 VIR CLIENT MARTIN 300,00', xFin: 0 },
    ]
    rendre(TRESORERIE, false, [2025])
    await act(async () => { (await screen.findByRole('button', { name: 'PDF' })).click() })
    const fichier = new File(['%PDF'], 'releve.pdf', { type: 'application/pdf' })
    const champ = document.querySelector('input[type=file][accept=".pdf,application/pdf"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [fichier] } }) })
    const bouton = await screen.findByRole('button', { name: 'Importer 1 ligne' })
    await act(async () => { bouton.click() })
    expect(lot()).toHaveLength(1)
    expect(lot()[0].valeur).toEqual([expect.objectContaining({ libelle: 'VIR CLIENT MARTIN', montant: 300 })])
    expect(alertes).toEqual([expect.stringMatching(/Une ligne datée d’un exercice validé, au plus tard le 31\/12\/2025, ne s’importe pas/)])
  })

  it('le chemin PDF dont rien n’est à importer le dit aussi, sans rien envoyer', async () => {
    reinitialiser()
    faux.lignes = []
    faux.lignesPdf = [
      { texte: '05/06/2025 VIR CLIENT DUPONT 250,00', xFin: 0 },
      { texte: '06/06/2025 VIR CLIENT DURAND 120,00', xFin: 0 },
    ]
    rendre(TRESORERIE, false, [2025])
    await act(async () => { (await screen.findByRole('button', { name: 'PDF' })).click() })
    const fichier = new File(['%PDF'], 'releve.pdf', { type: 'application/pdf' })
    const champ = document.querySelector('input[type=file][accept=".pdf,application/pdf"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [fichier] } }) })
    const bouton = await screen.findByRole('button', { name: 'Aucune ligne à importer' })
    await act(async () => { bouton.click() })
    expect(lot()).toHaveLength(0)
    expect(screen.getByText(/Rien à importer : 2 lignes datées d’un exercice validé, au plus tard le 31\/12\/2025, ne s’importent pas/)).toBeTruthy()
  })

  it('la fiche d’un mouvement figé ne propose plus rien, et dit l’exercice qui le fige', async () => {
    reinitialiser()
    faux.lignes = [ligneDeTest({ statut: 'rapprochee', piece_id: 'piece-1' })]
    rendre(TRESORERIE, false, [2025])
    await voirLesRapproches()
    await ouvrir()
    expect(within(volet()).getByText(/L'exercice 2025 est validé : ce mouvement ne se rapproche, ne se classe et ne se modifie plus/)).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: 'Annuler le rapprochement' })).toBeNull()
    cleanup()

    // Figé par la validation d'un exercice POSTÉRIEUR : la phrase de la base, pas « validé ».
    reinitialiser()
    faux.lignes = [ligneDeTest({ statut: 'rapprochee', piece_id: 'piece-1' })]
    rendre(TRESORERIE, false, [2026])
    await voirLesRapproches()
    await ouvrir()
    expect(within(volet()).getByText(/L'exercice 2025 est figé par la validation de l'exercice 2026 : ce mouvement ne se rapproche/)).toBeTruthy()
    cleanup()

    // Le garde symétrique : le lendemain de la frontière, le geste est là, et rien n'est dit.
    reinitialiser()
    faux.lignes = [ligneDeTest({ statut: 'rapprochee', piece_id: 'piece-1' })]
    rendre(TRESORERIE, false, [2024])
    await voirLesRapproches()
    await ouvrir()
    expect(within(volet()).getByRole('button', { name: 'Annuler le rapprochement' })).toBeTruthy()
    expect(within(volet()).queryByText(/ne se modifie plus/)).toBeNull()
  })

  it('un mouvement affecté figé ne se réaffecte plus, et son taux n’est plus réclamé', async () => {
    const ligne = () => screen.getAllByText('VIR CPAM').find((e) => e.closest('tr')?.classList.contains('clickable'))!.closest('tr')!
    reinitialiser()
    faux.pieces = []
    faux.categories = [RECETTES]
    faux.lignes = [ligneDeTest({ libelle: 'VIR CPAM', montant: 120, statut: 'rapprochee', categorie_id: 'cat-recettes' })]
    rendre(TRESORERIE, true, [2025])
    await voirLesRapproches()
    await waitFor(() => expect(ligne().textContent).toMatch(/Affecté/))
    expect(ligne().textContent).not.toMatch(/TVA à choisir/)
    await ouvrir('VIR CPAM')
    expect(within(volet()).getByText(/ne se modifie plus/)).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: 'Annuler l’affectation' })).toBeNull()
    expect(within(volet()).queryByRole('button', { name: 'Réaffecter' })).toBeNull()
    expect(within(volet()).queryByLabelText('Catégorie')).toBeNull()
    expect(within(volet()).queryByText(/cette recette n’a pas de taux/)).toBeNull()
  })

  it('un mouvement ventilé, réglé en groupe ou d’emprunt figé ne se modifie plus', async () => {
    reinitialiser()
    faux.categories = [RECETTES]
    faux.emprunts = [EMPRUNT]
    faux.lignes = [
      ligneDeTest({ id: 'l-vent', libelle: 'REMISE CB', montant: 95, statut: 'rapprochee', ventilee: true }),
      ligneDeTest({ id: 'l-groupe', libelle: 'VIR FOURNISSEURS', montant: -100, statut: 'rapprochee', reglement_groupe: true }),
      ligneDeTest({
        id: 'l-emprunt', libelle: 'PRLV ECHEANCE PRET', montant: -540, date: '2025-02-06', statut: 'rapprochee',
        emprunt_id: 'emp-1', emprunt_echeance: 1, emprunt_interets: 36, emprunt_assurance: 21.03,
      }),
    ]
    faux.ventilations = [
      { id: 'v1', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-vent', categorie_id: 'cat-recettes', part_personnelle: false, montant: 100, taux_tva: null, created_at: '2025-06-02T10:00:00Z' },
      { id: 'v2', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-vent', categorie_id: null, part_personnelle: true, montant: -5, taux_tva: null, created_at: '2025-06-02T10:00:00Z' },
    ]
    faux.reglements = [{ id: 'g1', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-groupe', piece_id: 'piece-1', montant: -100, created_at: '2025-06-02T10:00:00Z' }]
    rendre(TRESORERIE, false, [2025])
    await voirLesRapproches()

    await ouvrir('REMISE CB')
    expect(within(volet()).getByText(/ne se modifie plus/)).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: 'Modifier la ventilation…' })).toBeNull()
    expect(within(volet()).queryByRole('button', { name: 'Annuler la ventilation' })).toBeNull()

    await ouvrir('VIR FOURNISSEURS')
    expect(within(volet()).getByText(/ne se modifie plus/)).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: 'Modifier le règlement…' })).toBeNull()
    expect(within(volet()).queryByRole('button', { name: 'Annuler le règlement groupé' })).toBeNull()

    await ouvrir('PRLV ECHEANCE PRET')
    expect(within(volet()).getByText(/ne se modifie plus/)).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: 'Corriger le découpage…' })).toBeNull()
    expect(within(volet()).queryByRole('button', { name: 'Annuler le rapprochement' })).toBeNull()
  })

  // Les catégories restent libres après une validation : leur compte ou leur poste peut changer. Les alertes qui en
  // découlent demandent de réaffecter ou de modifier la ventilation — un geste que la base refuse sur un mouvement
  // figé. Elles se taisent ; la fiche dit pourquoi rien ne se modifie.
  it('les alertes d’un mouvement affecté ou ventilé figé, qui demanderaient un geste impossible, se taisent', async () => {
    const HORS_RESULTAT = categorieDeTest({ id: 'cat-hors', libelle: 'Ancienne recette', code: 'autre', compte_comptable: '467000', poste_2035: 'Recettes' })
    const SANS_POSTE = categorieDeTest({ id: 'cat-sans-poste', libelle: 'Honoraires reçus', code: 'autre', compte_comptable: '706100', poste_2035: null })
    const ALERTES = [
      /n’est plus un compte de charge ou de produit/, /ne sont plus des comptes de charge ou de produit/,
      /pas de taux/, /pas de poste 2035/,
    ]
    const jeu = () => {
      reinitialiser()
      faux.pieces = []
      faux.categories = [RECETTES, HORS_RESULTAT, SANS_POSTE]
      faux.lignes = [
        ligneDeTest({ id: 'l-hors', libelle: 'VIR ANCIEN', montant: 80, statut: 'rapprochee', categorie_id: 'cat-hors' }),
        ligneDeTest({ id: 'l-poste', libelle: 'VIR HONORAIRES', montant: 60, statut: 'rapprochee', categorie_id: 'cat-sans-poste', taux_tva: 0 }),
        ligneDeTest({ id: 'l-vent', libelle: 'REMISE CB', montant: 300, statut: 'rapprochee', ventilee: true }),
      ]
      faux.ventilations = [
        { id: 'v1', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-vent', categorie_id: 'cat-recettes', part_personnelle: false, montant: 100, taux_tva: null, created_at: '2025-06-02T10:00:00Z' },
        { id: 'v2', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-vent', categorie_id: 'cat-hors', part_personnelle: false, montant: 120, taux_tva: null, created_at: '2025-06-02T10:00:00Z' },
        { id: 'v3', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-vent', categorie_id: 'cat-sans-poste', part_personnelle: false, montant: 80, taux_tva: 0, created_at: '2025-06-02T10:00:00Z' },
      ]
    }
    const ligneDu = (libelle: string) => screen.getAllByText(libelle).find((e) => e.closest('tr')?.classList.contains('clickable'))!.closest('tr')!
    const parcourir = async (attendu: 'tues' | 'dits') => {
      await voirLesRapproches()
      // La pastille de la liste comme l'alerte de la fiche : la part de recette sans taux d'un mouvement ventilé figé
      // ne se réclame plus.
      await waitFor(() => expect(ligneDu('REMISE CB').textContent).toMatch(/Ventilé/))
      if (attendu === 'tues') expect(ligneDu('REMISE CB').textContent).not.toMatch(/TVA à choisir/)
      else expect(ligneDu('REMISE CB').textContent).toMatch(/TVA à choisir/)
      for (const libelle of ['VIR ANCIEN', 'VIR HONORAIRES', 'REMISE CB']) {
        await ouvrir(libelle)
        const texte = volet().textContent!
        const dites = ALERTES.filter((a) => a.test(texte))
        if (attendu === 'tues') expect(dites, libelle).toEqual([])
        else expect(dites.length, libelle).toBeGreaterThan(0)
      }
    }
    jeu()
    rendre(TRESORERIE, true, [2025])
    await parcourir('tues')
    cleanup()
    // Le garde symétrique : sans exercice validé, chacun des trois mouvements porte son alerte — le jeu les
    // déclenche bien toutes.
    jeu()
    rendre(TRESORERIE, true)
    await parcourir('dits')
  })

  it('un mouvement personnel ou une échéance de cotisation figés ne se remettent plus à traiter, et la fiche ne le promet pas', async () => {
    reinitialiser()
    faux.pieces = []
    faux.cotisations = [{
      id: 'cot-1', dossier_id: 'dossier-de-test', echeance: '2025-06-05', montant_appele: 100, montant_verse: null,
      montant_csg_crds: 9.7, previsionnel: false, created_at: '2025-01-10T09:00:00Z', paiement_personnel_le: null,
    }]
    faux.lignes = [
      ligneDeTest({ id: 'l-perso', libelle: 'VIR COMPTE PERSO', montant: -500, statut: 'ignoree', prelevement_personnel: true }),
      ligneDeTest({ id: 'l-urssaf', libelle: 'PRLV URSSAF', montant: -100, date: '2025-06-06', statut: 'rapprochee', cotisation_id: 'cot-1' }),
    ]
    rendre(TRESORERIE, false, [2025])
    await act(async () => { (await screen.findByRole('button', { name: 'Tous' })).click() })

    await ouvrir('VIR COMPTE PERSO')
    expect(within(volet()).getByText(/Ni charge ni recette : il s’écrit sur le compte/)).toBeTruthy()
    expect(within(volet()).getByText(/ne se modifie plus/)).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: 'Remettre à traiter' })).toBeNull()
    expect(within(volet()).queryByText(/« Remettre à traiter » retire aussi son écriture/)).toBeNull()

    await ouvrir('PRLV URSSAF')
    expect(within(volet()).getByText(/S’écrit face à la banque/)).toBeTruthy()
    expect(within(volet()).getByText(/ne se modifie plus/)).toBeTruthy()
    expect(within(volet()).queryByRole('button', { name: 'Annuler le rapprochement' })).toBeNull()
    expect(within(volet()).queryByText(/« Annuler le rapprochement » retire aussi son écriture/)).toBeNull()
  })
})

// UNE PIÈCE QU'UN EXERCICE VALIDÉ A FIGÉE (lib/piecesFigeesLecture.ts). En TRÉSORERIE, une pièce qui porte elle-même une
// écriture validée s'équilibre sans paiement — une note de frais, face au compte de l'exploitant — : la rapprocher la
// redaterait au paiement, ce que la base refuse, et la 2035 de l'exercice suivant la compterait une seconde fois. Elle
// n'est donc plus proposée, ni choisie, ni réglée en groupe, et un paiement du même montant ne s'affecte pas en lot. En
// ENGAGEMENT, sa facture validée se règle normalement. Dans les deux, aucune pièce figée ne s'aligne plus sur la banque.
describe('BanqueTab — une pièce figée par un exercice validé', () => {
  const NOTE = pieceDeTest({ id: 'note-1', type_piece: 'note_frais', tiers: 'Restaurant du Port', nom_fichier: 'note.pdf', date_piece: '2025-12-30', montant_ttc: 1000 })
  const ECRITURE_DE_LA_NOTE = { id: 'ev-note', statut: 'validee', date: '2025-12-30', piece_id: 'note-1', immobilisation_id: null }
  const FRAIS = categorieDeTest()
  function preparer({ figee = true, montant = -1000, date = '2026-01-02' }: { figee?: boolean; montant?: number; date?: string } = {}) {
    reinitialiser()
    faux.pieces = [NOTE]
    faux.lignes = [ligneDeTest({ id: 'l-rembt', libelle: 'VIR REMBOURSEMENT FRAIS', date, montant })]
    faux.ecrituresValidees = figee ? [ECRITURE_DE_LA_NOTE] : []
  }
  const texte = () => volet().textContent!.replace(/\s/g, ' ')
  const ligneDuReleve = (libelle: string) =>
    screen.getAllByText(libelle).find((e) => e.closest('tr')?.classList.contains('clickable'))!.closest('tr')!

  // fiche-mouvement-2#2 : le remboursement possible d'une note ne se propose pas à l'ignorer comme les précédents.
  it('le remboursement possible d’une note n’est pas proposé à l’ignorer comme les précédents', async () => {
    preparer()
    faux.lignes.push(
      ligneDeTest({ id: 'avant-1', libelle: 'VIR REMBOURSEMENT FRAIS', date: '2025-11-02', montant: -1000, statut: 'ignoree' }),
      ligneDeTest({ id: 'avant-2', libelle: 'VIR REMBOURSEMENT FRAIS', date: '2025-12-02', montant: -1000, statut: 'ignoree' }),
    )
    rendre(TRESORERIE, false, [2025])
    await ouvrir('VIR REMBOURSEMENT FRAIS')
    expect(within(volet()).getByRole('button', { name: 'Classer en mouvement personnel' })).toBeTruthy()
    expect(within(volet()).queryAllByRole('button', { name: /comme les 2 précédents/ })).toHaveLength(0)
  })

  it('en trésorerie, la note figée n’est plus proposée, ni choisie, ni réglée en groupe — et la fiche le dit', async () => {
    preparer()
    rendre(TRESORERIE, false, [2025])
    await ouvrir('VIR REMBOURSEMENT FRAIS')
    expect(within(volet()).queryByRole('button', { name: 'Associer cette pièce' })).toBeNull()
    expect(within(volet()).queryByLabelText('Pièce')).toBeNull()
    // Une note de frais de l'exploitant, en trésorerie, ne se propose plus à aucun mouvement (conception 58, § 2.1) : la fiche
    // propose le mouvement personnel à la place, figée ou non.
    expect(texte()).toMatch(/Une note de frais de l’exploitant du 30\/12\/2025, de 1 000,00 €, est peut-être remboursée par ce mouvement\./)
    expect(within(volet()).getByRole('button', { name: 'Classer en mouvement personnel' })).toBeTruthy()
    // « Déjà rapprochées » serait faux : la note n'est payée par rien.
    expect(texte()).toMatch(/déjà rapprochées d’un autre mouvement, ou figées par un exercice validé/)
    await act(async () => { within(volet()).getByRole('button', { name: 'Régler plusieurs pièces…' }).click() })
    const options = [...(within(volet()).getByLabelText('Pièce 1') as HTMLSelectElement).options].map((o) => o.value)
    expect(options).not.toContain('note-1')
    // Ni l'avertissement de l'affectation, qui l'appellerait « une pièce qui attend un rapprochement ».
    expect(texte()).not.toMatch(/attend un rapprochement/)
    // Ni la liste, ni les lots : pas de suggestion sur la ligne, rien « à trancher », pas de « Tout rapprocher ».
    expect(ligneDuReleve('VIR REMBOURSEMENT FRAIS').textContent).not.toMatch(/suggestion/)
    expect(screen.queryByText(/À trancher par vous/)).toBeNull()
    expect(screen.queryByRole('button', { name: /Tout rapprocher automatiquement/ })).toBeNull()
  })

  // Le garde symétrique : la même pièce, sans exercice validé, est proposée — le jeu la propose bien. Un achat : la note de
  // frais de l'exploitant, en trésorerie, n'est plus proposée du tout (le cas suivant).
  it('sans écriture validée, la même pièce est proposée, et rien n’est dit de la validation', async () => {
    preparer({ figee: false })
    faux.pieces = [{ ...NOTE, type_piece: 'achat' }]
    rendre(TRESORERIE, false, [2025])
    await ouvrir('VIR REMBOURSEMENT FRAIS')
    expect(within(volet()).getByRole('button', { name: 'Associer cette pièce' })).toBeTruthy()
    expect(texte()).not.toMatch(/exercice validé/)
    expect(texte()).toMatch(/Une pièce du même montant attend un rapprochement/)
    expect(ligneDuReleve('VIR REMBOURSEMENT FRAIS').textContent).toMatch(/suggestion/)
    expect(screen.getByText(/À trancher par vous/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })).toBeTruthy()
  })

  it('une pièce figée qui n’est pas une note de frais ne propose pas le mouvement personnel', async () => {
    preparer()
    faux.pieces = [{ ...NOTE, type_piece: 'achat' }]
    rendre(TRESORERIE, false, [2025])
    await ouvrir('VIR REMBOURSEMENT FRAIS')
    expect(texte()).toMatch(/porte une écriture d’un exercice validé : elle ne se rapproche plus d’aucun mouvement\./)
    expect(texte()).not.toMatch(/est peut-être remboursée par ce mouvement/)
    expect(within(volet()).queryByRole('button', { name: 'Classer en mouvement personnel' })).toBeNull()
  })

  // CONCEPTION 58, § 2.1 : en trésorerie, la note de frais de l'exploitant n'est le justificatif d'aucun mouvement, figée ou
  // non. Ni proposée, ni au choix, ni au règlement groupé, ni dans les lots ; la fiche propose le mouvement personnel.
  it('en trésorerie, une note non figée n’est ni proposée, ni au choix, ni dans les lots ; le mouvement personnel l’est', async () => {
    preparer({ figee: false })
    rendre(TRESORERIE, false, [2025])
    await ouvrir('VIR REMBOURSEMENT FRAIS')
    expect(within(volet()).queryByRole('button', { name: 'Associer cette pièce' })).toBeNull()
    expect(within(volet()).queryByLabelText('Pièce')).toBeNull()
    expect(texte()).not.toMatch(/exercice validé/)
    expect(texte()).toMatch(/Une note de frais de l’exploitant du 30\/12\/2025, de 1 000,00 €, est peut-être remboursée par ce mouvement\./)
    await act(async () => { within(volet()).getByRole('button', { name: 'Régler plusieurs pièces…' }).click() })
    const options = [...(within(volet()).getByLabelText('Pièce 1') as HTMLSelectElement).options].map((o) => o.value)
    expect(options).not.toContain('note-1')
    expect(ligneDuReleve('VIR REMBOURSEMENT FRAIS').textContent).not.toMatch(/suggestion/)
    expect(screen.queryByRole('button', { name: /Tout rapprocher automatiquement/ })).toBeNull()
  })

  it('« Classer en mouvement personnel » classe le mouvement par le geste du mouvement personnel', async () => {
    preparer({ figee: false })
    rendre(TRESORERIE, false, [2025])
    await ouvrir('VIR REMBOURSEMENT FRAIS')
    await act(async () => { within(volet()).getByRole('button', { name: 'Classer en mouvement personnel' }).click() })
    await waitFor(() => expect(faux.rpcs.filter((r) => r.nom === 'classer_virement_personnel')).toHaveLength(1))
  })

  it('un crédit du même montant qu’une note ne propose pas le mouvement personnel', async () => {
    preparer({ figee: false, montant: 1000 })
    rendre(TRESORERIE, false, [2025])
    await ouvrir('VIR REMBOURSEMENT FRAIS')
    expect(texte()).not.toMatch(/est peut-être remboursée par ce mouvement/)
  })

  it('en engagement, la facture figée se règle — sans s’aligner sur le montant de la banque', async () => {
    preparer({ montant: -999.99 })
    faux.majImmediate = true
    rendre(ENGAGEMENT, false, [2025])
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(faux.updatesLignes).toEqual([{ statut: 'rapprochee', piece_id: 'note-1' }]))
    expect(faux.updatesPieces).toEqual([])
  })

  // Le garde symétrique de l'alignement : la même pièce, non figée, passe au montant de la banque.
  it('non figée, la même pièce s’aligne sur le montant de la banque', async () => {
    preparer({ figee: false, montant: -999.99 })
    faux.majImmediate = true
    rendre(ENGAGEMENT, false, [2025])
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(faux.updatesPieces).toEqual([expect.objectContaining({ montant_ttc: 999.99 })]))
  })

  it('en engagement, l’associer à la main ou la régler en groupe ne l’aligne pas non plus', async () => {
    preparer({ montant: -999.99 })
    faux.majImmediate = true
    rendre(ENGAGEMENT, false, [2025])
    await ouvrir('VIR REMBOURSEMENT FRAIS')
    expect(texte()).not.toMatch(/exercice validé/)
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette pièce' }).click() })
    await waitFor(() => expect(faux.updatesLignes).toEqual([{ statut: 'rapprochee', piece_id: 'note-1' }]))
    expect(faux.updatesPieces).toEqual([])
    cleanup()

    // Réglée en groupe avec une autre pièce, dont la part est son seul paiement : c'est le cas où la part l'alignerait.
    preparer({ montant: -1499.99 })
    faux.pieces = [NOTE, pieceDeTest({ id: 'piece-autre', tiers: 'Autre', nom_fichier: 'autre.pdf', date_piece: '2025-12-28', montant_ttc: 500 })]
    rendre(ENGAGEMENT, false, [2025])
    await ouvrir('VIR REMBOURSEMENT FRAIS')
    await act(async () => { within(volet()).getByRole('button', { name: 'Régler plusieurs pièces…' }).click() })
    fireEvent.change(within(volet()).getByLabelText('Pièce 1'), { target: { value: 'note-1' } })
    fireEvent.change(within(volet()).getByLabelText('Part de la pièce 1'), { target: { value: '999.99' } })
    fireEvent.change(within(volet()).getByLabelText('Pièce 2'), { target: { value: 'piece-autre' } })
    await act(async () => { within(volet()).getByRole('button', { name: 'Régler ces pièces' }).click() })
    await waitFor(() => expect(faux.rpcs.filter((r) => r.nom === 'regler_pieces_par_mouvement')).toHaveLength(1))
    expect(faux.updatesPieces).toEqual([])
  })

  it('en trésorerie, une facture figée par le seul bien qu’elle justifie reste proposée, sans s’aligner', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = [pieceDeTest({ id: 'facture-bien', tiers: 'Matériel Médical', date_piece: '2025-12-30', montant_ttc: 1000 })]
    faux.lignes = [ligneDeTest({ id: 'l-bien', libelle: 'PRLV MATERIEL MEDICAL', date: '2026-01-02', montant: -999.99 })]
    faux.immobilisations = [{ id: 'bien-1', piece_id: 'facture-bien' }]
    faux.ecrituresValidees = [{ id: 'ev-dotation', statut: 'validee', date: '2025-12-31', piece_id: null, immobilisation_id: 'bien-1' }]
    rendre(TRESORERIE, false, [2025])
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(faux.updatesLignes).toEqual([{ statut: 'rapprochee', piece_id: 'facture-bien' }]))
    expect(faux.updatesPieces).toEqual([])
  })

  it('une lecture partielle des pièces figées le dit, et suspend le rapprochement automatique en trésorerie', async () => {
    preparer({ figee: false })
    // Un achat : en trésorerie, la note de frais de l'exploitant n'entre dans aucun lot (conception 58, § 2.1).
    faux.pieces = [{ ...NOTE, type_piece: 'achat' }]
    faux.immobilisations = [{ id: 'bien-1', piece_id: null }, { id: 'bien-2', piece_id: null }]
    faux.muet = { immobilisations: 1 }
    rendre(TRESORERIE, false, [2025])
    expect(await screen.findByText(/Les écritures validées et les immobilisations du dossier n'ont pas pu être lues en entier/)).toBeTruthy()
    expect(screen.getByText(/peut donc être proposée au rapprochement : l’application refuserait d’en redater les écritures validées/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ }).hasAttribute('disabled')).toBe(true)
    cleanup()

    // En engagement, la pièce figée se règle de toute façon : le lot reste ouvert, et le bandeau dit l'autre conséquence.
    preparer({ figee: false })
    faux.immobilisations = [{ id: 'bien-1', piece_id: null }, { id: 'bien-2', piece_id: null }]
    faux.muet = { immobilisations: 1 }
    rendre(ENGAGEMENT, false, [2025])
    expect(await screen.findByText(/peut donc paraître encore alignable sur le montant de la banque/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ }).hasAttribute('disabled')).toBe(false)
  })

  it('un paiement du même montant qu’une note figée ne s’affecte pas en lot, et le lot dit pourquoi', async () => {
    preparer()
    faux.categories = [FRAIS]
    faux.reglesAffectation = [regleDeTest({ motif: 'remboursement', sens: 'decaissement', categorie_id: 'cat-frais' })]
    rendre(TRESORERIE, false, [2025])
    expect(await screen.findByText('Affectations proposées par vos règles (0)')).toBeTruthy()
    expect(screen.getByText(/1 mouvement à rapprocher plutôt qu'affecter/)).toBeTruthy()
    expect(screen.getByText(/Une note de frais de l’exploitant du même montant est peut-être remboursée par ce mouvement : à classer en mouvement personnel, pas à affecter/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Affecter les / })).toBeNull()
  })

  // NDF-Q1 (A) : le remboursement se cherche dans les quatre-vingt-douze jours qui suivent la note — la note du 30/12/2025
  // remboursée le 20/02/2026, à cinquante-deux jours, se dit dans la fiche et retient le lot ; le 02/04/2026, à
  // quatre-vingt-treize, plus rien ne la nomme, et la règle affecte.
  it('NDF-Q1 : à cinquante-deux jours de la note, la fiche propose le mouvement personnel et le lot retient le débit', async () => {
    preparer({ figee: false, date: '2026-02-20' })
    faux.categories = [FRAIS]
    faux.reglesAffectation = [regleDeTest({ motif: 'remboursement', sens: 'decaissement', categorie_id: 'cat-frais' })]
    rendre(TRESORERIE, false, [2025])
    expect(await screen.findByText('Affectations proposées par vos règles (0)')).toBeTruthy()
    expect(screen.getByText(/Une note de frais de l’exploitant du même montant est peut-être remboursée par ce mouvement : à classer en mouvement personnel, pas à affecter/)).toBeTruthy()
    await ouvrir('VIR REMBOURSEMENT FRAIS')
    expect(texte()).toMatch(/Une note de frais de l’exploitant du 30\/12\/2025, de 1 000,00 €, est peut-être remboursée par ce mouvement\./)
    expect(within(volet()).getByRole('button', { name: 'Classer en mouvement personnel' })).toBeTruthy()
  })

  it('NDF-Q1 : à quatre-vingt-treize jours de la note, ni la fiche ni le lot ne la nomment', async () => {
    preparer({ figee: false, date: '2026-04-02' })
    faux.categories = [FRAIS]
    faux.reglesAffectation = [regleDeTest({ motif: 'remboursement', sens: 'decaissement', categorie_id: 'cat-frais' })]
    rendre(TRESORERIE, false, [2025])
    expect(await screen.findByText('Affectations proposées par vos règles (1)')).toBeTruthy()
    expect(screen.queryByText(/Une note de frais de l’exploitant du même montant/)).toBeNull()
    await ouvrir('VIR REMBOURSEMENT FRAIS')
    expect(texte()).not.toMatch(/est peut-être remboursée par ce mouvement/)
  })

  it('une pièce figée qui n’est pas une note de frais ne retient pas le paiement du lot', async () => {
    preparer()
    faux.pieces = [{ ...NOTE, type_piece: 'achat' }]
    faux.categories = [FRAIS]
    faux.reglesAffectation = [regleDeTest({ motif: 'remboursement', sens: 'decaissement', categorie_id: 'cat-frais' })]
    rendre(TRESORERIE, false, [2025])
    expect(await screen.findByText('Affectations proposées par vos règles (1)')).toBeTruthy()
    expect(screen.queryByText(/Une note de frais de l’exploitant du même montant/)).toBeNull()
  })

  // « Déjà rapprochées » quand rien n'est figé : la phrase d'avant, sans parler de validation.
  it('sans pièce figée, la fiche dit « toutes déjà rapprochées », sans parler de validation', async () => {
    reinitialiser()
    faux.pieces = [NOTE]
    faux.lignes = [
      ligneDeTest({ id: 'l-paie', libelle: 'CB RESTAURANT DU PORT', date: '2025-12-30', montant: -1000, statut: 'rapprochee', piece_id: 'note-1' }),
      ligneDeTest({ id: 'l-autre', libelle: 'VIR DIVERS', date: '2026-01-02', montant: -50 }),
    ]
    rendre(TRESORERIE)
    await ouvrir('VIR DIVERS')
    expect(texte()).toMatch(/Toutes les pièces et échéances de ce dossier sont déjà rapprochées d’un autre mouvement — si aucune/)
    expect(texte()).not.toMatch(/figées par un exercice validé/)
  })

  // CAS DÉFENSIF, annoncé comme tel : en trésorerie, une pièce figée déjà portée par le règlement groupé d'un mouvement
  // non figé ne se produit pas (payée en partie dans l'exercice validé, elle en aurait empêché la validation). Si elle
  // se produisait, modifier le règlement devrait encore la montrer, au lieu de faire repartir sa part sans pièce.
  it('une pièce figée déjà portée par ce règlement y reste lisible — cas défensif', async () => {
    reinitialiser()
    faux.pieces = [
      NOTE, pieceDeTest({ id: 'piece-autre', tiers: 'Autre', nom_fichier: 'autre.pdf', date_piece: '2025-12-28', montant_ttc: 500 }),
      { ...NOTE, id: 'note-2', tiers: 'Taxi Bleu', nom_fichier: 'taxi.pdf' },
    ]
    faux.lignes = [ligneDeTest({ id: 'l-groupe', libelle: 'VIR GROUPE', date: '2026-01-02', montant: -1500, statut: 'rapprochee', reglement_groupe: true })]
    faux.reglements = [
      { id: 'g1', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-groupe', piece_id: 'note-1', montant: -1000, created_at: '2026-01-02T10:00:00Z' },
      { id: 'g2', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-groupe', piece_id: 'piece-autre', montant: -500, created_at: '2026-01-02T10:00:00Z' },
    ]
    faux.ecrituresValidees = [ECRITURE_DE_LA_NOTE, { ...ECRITURE_DE_LA_NOTE, id: 'ev-note-2', piece_id: 'note-2' }]
    rendre(TRESORERIE, false, [2025])
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await ouvrir('VIR GROUPE')
    await act(async () => { within(volet()).getByRole('button', { name: 'Modifier le règlement…' }).click() })
    const choix = within(volet()).getByLabelText('Pièce 1') as HTMLSelectElement
    expect(choix.value).toBe('note-1')
    // Une autre note figée, que ce règlement ne porte pas, ne s'y ajoute pas.
    expect([...choix.options].map((o) => o.value)).not.toContain('note-2')
  })

  // Le garde symétrique : sans note figée, la règle le propose.
  it('sans pièce du même montant, la règle propose le paiement', async () => {
    preparer()
    faux.pieces = []
    faux.categories = [FRAIS]
    faux.reglesAffectation = [regleDeTest({ motif: 'remboursement', sens: 'decaissement', categorie_id: 'cat-frais' })]
    rendre(TRESORERIE, false, [2025])
    expect(await screen.findByText('Affectations proposées par vos règles (1)')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Affecter ce mouvement' })).toBeTruthy()
  })
})

// UNE FACTURE QU'UN LETTRAGE FAIT À LA MAIN SOLDE AVEC SON AVOIR N'ATTEND AUCUN MOUVEMENT BANCAIRE (ligne 32, seconde
// brique). Comptée parmi les montants introuvables dans le relevé, elle portait une alerte « à vérifier » — et un point
// en erreur dans la Checklist, qui mène ici — qu'aucun paiement ne viendrait jamais éteindre. Seul un lettrage qui TIENT
// l'écarte, revérifié sur les lignes des comptes de tiers que l'onglet relit (lib/lettragesLecture.ts).
describe('BanqueTab — une pièce lettrée à la main n’attend pas de mouvement bancaire', () => {
  const FACTURE = pieceDeTest({ id: 'f-duval', tiers: 'Imprimerie Duval', nom_fichier: 'duval-facture.pdf', montant_ttc: 240 })
  const AVOIR = pieceDeTest({ id: 'a-duval', tiers: 'Imprimerie Duval', nom_fichier: 'duval-avoir.pdf', montant_ttc: -240 })

  function ligneDuBrouillon(id: string, pieceId: string, compte: string, sens: 'debit' | 'credit', montant: number): EcritureBrouillon {
    return {
      id, dossier_id: 'dossier-de-test', piece_id: pieceId, ligne_bancaire_id: null, immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null,
      date: '2025-06-01', compte, libelle: 'Imprimerie Duval', sens, montant, statut: 'proposee', created_at: '2025-06-02T09:00:00Z',
      encaissement_id: null, facture_id: null,
      ...NON_VALIDEE,
    }
  }

  // Les écritures des deux factures en engagement : la charge et sa TVA, et le 401 qui porte le TTC.
  function brouillonDuval(montantAvoir = 240): EcritureBrouillon[] {
    return [
      ligneDuBrouillon('e1', 'f-duval', '606400', 'debit', 200),
      ligneDuBrouillon('e2', 'f-duval', '445660', 'debit', 40),
      ligneDuBrouillon('e3', 'f-duval', '401000', 'credit', 240),
      ligneDuBrouillon('e4', 'a-duval', '606400', 'credit', montantAvoir - 40),
      ligneDuBrouillon('e5', 'a-duval', '445660', 'credit', 40),
      ligneDuBrouillon('e6', 'a-duval', '401000', 'debit', montantAvoir),
    ]
  }

  const LETTRAGE: LettrageManuel[] = [
    { id: 'lm1', dossier_id: 'dossier-de-test', groupe: 'g1', piece_id: 'f-duval', compte: '401000', created_at: '2025-06-03T09:00:00Z' },
    { id: 'lm2', dossier_id: 'dossier-de-test', groupe: 'g1', piece_id: 'a-duval', compte: '401000', created_at: '2025-06-03T09:00:00Z' },
  ]

  function preparer() {
    reinitialiser()
    faux.lignes = [ligneDeTest({ id: 'l-autre', libelle: 'PRLV SEPA AUTRE CHOSE', montant: -999 })]
    faux.pieces = [FACTURE, AVOIR]
    faux.brouillon = brouillonDuval()
    faux.lettrages = LETTRAGE
  }

  const ecarts = () => screen.getByText(/validée[s]? sans mouvement bancaire correspondant/).textContent ?? ''

  it('un lettrage qui tient retirez la facture et son avoir des montants introuvables et des pièces sans mouvement', async () => {
    preparer()
    rendre(ENGAGEMENT)
    await screen.findByText('Écarts à vérifier')
    expect(screen.queryByText(/ne correspond(ent)? à aucun mouvement bancaire/)).toBeNull()
    expect(ecarts()).toMatch(/· 0 pièce validée sans mouvement bancaire correspondant/)
    expect(screen.queryByText(/Les lettrages faits à la main n.ont pas pu être lus/)).toBeNull()
  })

  // Le garde symétrique : sans lettrage, les deux montants sont introuvables, et l'écran le dit.
  it('sans lettrage, la facture et son avoir restent des montants introuvables', async () => {
    preparer()
    faux.lettrages = []
    rendre(ENGAGEMENT)
    expect(await screen.findByText('2 montants ne correspondent à aucun mouvement bancaire')).toBeTruthy()
    expect(ecarts()).toMatch(/· 2 pièces validées sans mouvement bancaire correspondant/)
  })

  // Un lettrage qui ne se solde plus — l'avoir ne vaut plus que 200 € — laisse la facture attendre son paiement : c'est
  // que le lettrage TIENNE qui compte, pas d'avoir été lettré.
  it('un lettrage qui ne se solde plus laisse les deux pièces parmi les montants introuvables', async () => {
    preparer()
    faux.pieces = [FACTURE, { ...AVOIR, montant_ttc: -200 }]
    faux.brouillon = brouillonDuval(200)
    rendre(ENGAGEMENT)
    expect(await screen.findByText('2 montants ne correspondent à aucun mouvement bancaire')).toBeTruthy()
    expect(ecarts()).toMatch(/· 2 pièces validées sans mouvement bancaire correspondant/)
  })

  // Le lettrage se revérifie sur les lignes des COMPTES DE TIERS : sans elles, il ne se vérifie pas, et ne retire rien.
  it('le lettrage se revérifie sur les lignes du 401 : sans elles, il ne retire rien', async () => {
    preparer()
    faux.brouillon = brouillonDuval().filter((e) => e.compte !== '401000')
    rendre(ENGAGEMENT)
    expect(await screen.findByText('2 montants ne correspondent à aucun mouvement bancaire')).toBeTruthy()
  })

  // Le lettrage se revérifie sur TOUTES les pièces que l'onglet lit, comme la carte des comptes de tiers : un avoir
  // repassé « à valider » garde son écriture, et le lettrage tient encore. Revérifié sur les seules validées, il ne
  // tiendrait plus — « une de ses pièces n'a pas pu être lue » —, et la facture redeviendrait un montant introuvable.
  it('un avoir repassé « à valider » ne défait pas le lettrage qui le compte', async () => {
    preparer()
    faux.pieces = [FACTURE, { ...AVOIR, statut: 'a_valider' }]
    rendre(ENGAGEMENT)
    await screen.findByText('Écarts à vérifier')
    expect(screen.queryByText(/ne correspond(ent)? à aucun mouvement bancaire/)).toBeNull()
    expect(ecarts()).toMatch(/· 0 pièce validée sans mouvement bancaire correspondant/)
  })

  it('des lettrages lus en partie le disent, en engagement', async () => {
    preparer()
    faux.muet = { lettrages_manuels: 1 }
    rendre(ENGAGEMENT)
    expect(await screen.findByText(/Les lettrages faits à la main n.ont pas pu être lus en entier/)).toBeTruthy()
    expect(screen.getByText(/Une facture qu’un lettrage solde avec son avoir peut donc paraître sans mouvement bancaire/)).toBeTruthy()
  })

  it('les lignes des comptes de tiers lues en partie le disent aussi', async () => {
    preparer()
    faux.muet = { ecritures_brouillon: 0 }
    rendre(ENGAGEMENT)
    expect(await screen.findByText(/Les lettrages faits à la main n.ont pas pu être lus en entier/)).toBeTruthy()
    expect(await screen.findByText('2 montants ne correspondent à aucun mouvement bancaire')).toBeTruthy()
  })

  // En trésorerie, rien ne se lettre : un lettrage y est impossible (la base le refuse, et le modèle ne change plus une
  // fois le brouillon écrit). CAS DÉFENSIF, annoncé comme tel : s'il s'en trouvait un, il ne retirerait rien, et une
  // lecture partielle des lettrages ne s'y dirait pas.
  it('en trésorerie, un lettrage ne retire rien et sa lecture partielle ne se dit pas — cas défensif', async () => {
    preparer()
    faux.muet = { lettrages_manuels: 1 }
    rendre(TRESORERIE)
    await screen.findByText('Écarts à vérifier')
    expect(screen.queryByText(/Les lettrages faits à la main/)).toBeNull()
    faux.muet = {}
    cleanup()
    rendre(TRESORERIE)
    expect(await screen.findByText('2 montants ne correspondent à aucun mouvement bancaire')).toBeTruthy()
  })
})

// « ÉCARTS À VÉRIFIER » NE COMPTE QU'UNE FOIS LE RELEVÉ LU. Ses trois comptes se calculent sur le relevé, les pièces et
// les cotisations : avant leur lecture, la carte disait « 0 mouvement(s) bancaire(s) non rapproché(s) (0,00 €) · 0
// pièce(s)… » d'un dossier qui en a peut-être des centaines. Elle suit la règle du tableau des mouvements : `loading`
// repasse à vrai à chaque relecture.
describe('BanqueTab — les écarts à vérifier attendent le relevé', () => {
  function carteDesEcarts(): string {
    const titre = screen.getByRole('heading', { name: 'Écarts à vérifier' })
    return titre.nextElementSibling?.textContent ?? ''
  }

  it('dit « Chargement… » tant que le relevé n’est pas revenu, puis les comptes lus', async () => {
    reinitialiser()
    faux.retenirLectureLignes = true
    rendre()
    await waitFor(() => expect(faux.resoudreLectureLignes).not.toBeNull())
    await act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 0)) })

    expect(carteDesEcarts()).toBe('Chargement…')
    expect(screen.queryAllByText(/mouvements? bancaires? non rapprochés?/)).toHaveLength(0)

    await act(async () => { faux.resoudreLectureLignes?.() })
    await waitFor(() => expect(carteDesEcarts()).toMatch(/^1 mouvement bancaire non rapproché/))
  })

  // Ni « Chargement… », ni un compte affirmé (relecture adverse du 12/12/2026) : « 0 mouvement bancaire non rapproché (0,00 €) »
  // d'un relevé dont rien n'est revenu. Un compte ne se dit que de listes toutes lues en entier.
  it('un relevé lu en partie tait les comptes, sous son bandeau, sans « Chargement… »', async () => {
    reinitialiser()
    faux.muet = { lignes_bancaires: 0 }
    rendre()
    expect(await screen.findByText(/Les mouvements bancaires n.ont pas pu être lus en entier/)).toBeTruthy()
    await waitFor(() => expect(carteDesEcarts()).toMatch(/^Ces comptes se taisent tant qu’une lecture reste partielle \(voir plus haut\) : /))
    expect(carteDesEcarts()).not.toMatch(/non rapproché|sans mouvement bancaire/)
  })

  // LE DOSSIER NEUF (relecture du 18/12/2026) : « 0 mouvement bancaire non rapproché (0,00 €) · 0 pièce… » se lisait comme un
  // contrôle fait sur des données, et la liste vide disait « dans ce filtre » d'un dossier sans relevé. Lus en entier et vides,
  // les trois comptes se disent en une phrase, et la liste nomme le premier geste.
  it('un dossier sans mouvement ni pièce dit « Aucun écart » et renvoie à l’import du premier relevé', async () => {
    reinitialiser()
    faux.lignes = []
    faux.pieces = []
    rendre()
    await waitFor(() => expect(carteDesEcarts()).toBe(
      'Aucun écart : aucun mouvement à rapprocher, aucune pièce validée ni échéance de cotisation qui attende le sien.'))
    expect(screen.getByText(/^Aucun mouvement bancaire dans le dossier : importez le premier relevé/)).toBeTruthy()
    expect(screen.queryByText('Aucun mouvement bancaire dans ce filtre.')).toBeNull()
  })
})

// LA SŒUR DE « UNE LECTURE PARTIELLE NE COMMANDE PAS D'ÉCRITURE » : UNE LECTURE PAS ENCORE REVENUE. Pendant la lecture de
// l'onglet, le relevé et les règles « toujours ignorer » sont vides : un fichier importé là se dédoublonnait contre rien —
// chaque mouvement déjà au relevé une seconde fois, et sans la règle qui l'ignore —, et aucun écran ne retire un mouvement
// bancaire. La suspension de la lecture tronquée ne couvrait que le relevé lu EN PARTIE. Chaque chemin d'import se tente
// donc la lecture retenue (rien ne part, et l'écran dit pourquoi), puis la lecture revenue (seul le nouveau part, ignoré).
describe('BanqueTab — l’import attend la fin de la lecture du relevé', () => {
  const regle = (motif: string): RegleBancaireIgnoree => ({ id: `r-${motif}`, dossier_id: 'dossier-de-test', motif, sens: null, created_at: '2025-06-01T09:00:00Z' })
  const lot = () => faux.insertions.filter((i) => i.table === 'lignes_bancaires')
  const attente = /Le relevé du dossier est en cours de lecture : l'import attend la fin de la lecture/

  beforeEach(() => {
    reinitialiser()
    // Au relevé : le prélèvement du 02/06/2025 (`ligneDeTest`), déjà importé d'un fichier. Une règle ignore l'assurance.
    faux.reglesIgnorees = [regle('assurance fictive')]
    faux.retenirLectureLignes = true
    vi.spyOn(window, 'alert').mockImplementation(() => {})
  })

  async function revenir() {
    await act(async () => { faux.resoudreLectureLignes!() })
    await waitFor(() => expect(screen.queryAllByText(attente)).toEqual([]))
  }

  it('un fichier CSV', async () => {
    rendre()
    const fichier = new File(
      ['Date;Libellé;Montant\n02/06/2025;PRLV SEPA FOURNISSEUR;-100,00\n10/06/2025;PRLV SEPA ASSURANCE FICTIVE;-50,00\n'],
      'releve.csv', { type: 'text/csv' },
    )
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [fichier] } }) })
    const bouton = await screen.findByRole('button', { name: /Importer 2 lignes/ }) as HTMLButtonElement
    expect(screen.getByText(attente)).toBeTruthy()
    expect(bouton.disabled).toBe(true)
    await act(async () => { bouton.click() })
    expect(lot()).toEqual([])

    // Le relevé lu, le bouton ne compte plus le mouvement du 02/06 qui y est déjà : il suit la lecture.
    await revenir()
    await act(async () => { (screen.getByRole('button', { name: 'Importer 1 ligne' }) as HTMLButtonElement).click() })
    expect(lot()).toHaveLength(1)
    expect(lot()[0].valeur).toEqual([expect.objectContaining({ libelle: 'PRLV SEPA ASSURANCE FICTIVE', statut: 'ignoree' })])
  })

  // Et la RELECTURE qui suit un import : le relevé lu d'avant ne porte pas encore ce qui vient d'être écrit — le même
  // fichier déposé de nouveau s'y importerait une seconde fois. L'import attend aussi cette lecture-là.
  it('un fichier CSV déposé de nouveau pendant la relecture qui suit son import', async () => {
    faux.retenirLectureLignes = false
    rendre()
    const csv = 'Date;Libellé;Montant\n10/06/2025;PRLV SEPA ASSURANCE FICTIVE;-50,00\n'
    const deposer = async () => {
      const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
      await act(async () => { fireEvent.change(champ, { target: { files: [new File([csv], 'releve.csv', { type: 'text/csv' })] } }) })
      return await screen.findByRole('button', { name: /Importer 1 ligne/ }) as HTMLButtonElement
    }
    const premier = await deposer()
    await waitFor(() => expect(premier.disabled).toBe(false))
    // Le serveur écrit le mouvement ; la relecture qui suit est retenue.
    faux.aLInsertionDesLignes = () => {
      faux.lignes = [...faux.lignes, ligneDeTest({ id: 'importee', date: '2025-06-10', libelle: 'PRLV SEPA ASSURANCE FICTIVE', montant: -50 })]
      faux.retenirLectureLignes = true
      faux.aLInsertionDesLignes = null
    }
    await act(async () => { premier.click() })
    expect(lot()).toHaveLength(1)

    const second = await deposer()
    expect(screen.getByText(attente)).toBeTruthy()
    expect(second.disabled).toBe(true)
    await act(async () => { second.click() })
    expect(lot()).toHaveLength(1)

    await revenir()
    await act(async () => { (screen.getByRole('button', { name: 'Aucune ligne à importer' }) as HTMLButtonElement).click() })
    expect(lot()).toHaveLength(1)
    expect(screen.getByText('Ce relevé semble déjà importé (mêmes date, libellé et montant).')).toBeTruthy()
  })

  it('un relevé PDF', async () => {
    faux.lignesPdf = [
      { texte: '02/06/2025 PRLV SEPA FOURNISSEUR -100,00', xFin: 0 },
      { texte: '10/06/2025 PRLV SEPA ASSURANCE FICTIVE -50,00', xFin: 0 },
    ]
    rendre()
    const pdf = await screen.findByRole('button', { name: 'PDF' })
    await act(async () => { pdf.click() })
    const champ = document.querySelector('input[type=file][accept=".pdf,application/pdf"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF'], 'releve.pdf', { type: 'application/pdf' })] } }) })
    const bouton = await screen.findByRole('button', { name: /Importer 2 lignes/ }) as HTMLButtonElement
    expect(screen.getByText(attente)).toBeTruthy()
    expect(bouton.disabled).toBe(true)
    await act(async () => { bouton.click() })
    expect(lot()).toEqual([])

    // Le relevé lu, le bouton ne compte plus le mouvement du 02/06 qui y est déjà : il suit la lecture.
    await revenir()
    await act(async () => { (screen.getByRole('button', { name: 'Importer 1 ligne' }) as HTMLButtonElement).click() })
    expect(lot()).toHaveLength(1)
    expect(lot()[0].valeur).toEqual([expect.objectContaining({ libelle: 'PRLV SEPA ASSURANCE FICTIVE', statut: 'ignoree' })])
  })

  it('la connexion bancaire, qui lit sa connexion à part et plus vite', async () => {
    faux.connexionBancaire = {
      connexion: {
        banque_nom: 'Mock ASPSP', banque_pays: 'FI', type_acces: 'personal', environnement: 'SANDBOX', etat: 'active',
        valide_jusqu_au: '2099-01-01T00:00:00+00:00', derniere_recuperation: null, created_at: '2025-06-01T08:00:00+00:00',
        compte_empreinte: 'emp-courant',
        comptes: [{ empreinte: 'emp-courant', nom: 'Compte courant', devise: 'EUR', iban_fin: '0042', mouvements_lisibles: true }],
      },
      recuperation: {
        du: '2025-06-01', au: '2025-06-30', complete: true, motif: null, banque_nom: 'Mock ASPSP', environnement: 'SANDBOX',
        compte: { nom: 'Compte courant', iban_fin: '0042' }, avertissement: null,
        ecartes: { non_comptabilises: 0, autre_devise: 0, hors_periode: 0, illisibles: 0, doublons: 0 },
        mouvements: [
          { id_externe: 'eb:r:fichier', date: '2025-06-02', libelle: 'PRLV SEPA FOURNISSEUR — FICTIF SA', montant: -100 },
          { id_externe: 'eb:r:assurance', date: '2025-06-10', libelle: 'PRLV SEPA ASSURANCE FICTIVE', montant: -50 },
        ],
      },
    }
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    rendre()
    // Cherché HORS de l'`act` : la carte paraît après sa propre lecture (CLAUDE.md, « Tests »).
    const recuperer = await screen.findByRole('button', { name: 'Récupérer les mouvements' })
    await act(async () => { recuperer.click() })
    // Contre un relevé pas encore lu, les deux paraissent à importer : le bouton les compte, mais ne part pas.
    const bouton = await screen.findByRole('button', { name: 'Importer 2 mouvements' }) as HTMLButtonElement
    // Dit deux fois, et c'est juste : par l'aperçu de la banque, et par l'import d'un fichier juste en dessous.
    expect(screen.getAllByText(attente)).toHaveLength(2)
    expect(bouton.disabled).toBe(true)
    await act(async () => { bouton.click() })
    expect(faux.upserts.filter((u) => u.table === 'lignes_bancaires')).toEqual([])

    await revenir()
    await act(async () => { screen.getByRole('button', { name: 'Importer 1 mouvement' }).click() })
    const importe = faux.upserts.filter((u) => u.table === 'lignes_bancaires')
    expect(importe).toHaveLength(1)
    expect(importe[0].valeur).toEqual([expect.objectContaining({ id_externe: 'eb:r:assurance', statut: 'ignoree' })])
  })
})

// LES COURSES DU 24/12/2026 (lib/relectureAvantDEcrire.ts) : le dédoublonnage compare le fichier aux mouvements que l'onglet a
// lus, et rien en base ne refuse un mouvement entré deux fois. Établi à deux sessions sur une réplique : le même relevé importé
// de deux onglets entrait deux fois. Le relevé se relit donc juste avant d'importer ; ici, « l'autre onglet » est le faux
// serveur, qui reçoit le mouvement entre la lecture de l'écran et le clic.
describe('BanqueTab — le relevé relu avant d’importer, contre un autre onglet', () => {
  const lot = () => faux.insertions.filter((i) => i.table === 'lignes_bancaires')
  const importeAilleurs = () => ligneDeTest({ id: 'autre-onglet', date: '2025-06-10', libelle: 'PRLV SEPA ASSURANCE FICTIVE', montant: -50 })

  beforeEach(() => {
    reinitialiser()
    vi.spyOn(window, 'alert').mockImplementation(() => {})
  })

  async function deposerLeCsv() {
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    const csv = 'Date;Libellé;Montant\n10/06/2025;PRLV SEPA ASSURANCE FICTIVE;-50,00\n'
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([csv], 'releve.csv', { type: 'text/csv' })] } }) })
    const bouton = await screen.findByRole('button', { name: 'Importer 1 ligne' }) as HTMLButtonElement
    await waitFor(() => expect(bouton.disabled).toBe(false))
    return bouton
  }

  it('un CSV : le mouvement importé d’un autre onglet depuis l’aperçu n’entre pas une seconde fois', async () => {
    rendre()
    const bouton = await deposerLeCsv()
    faux.lignes = [...faux.lignes, importeAilleurs()]
    await act(async () => { bouton.click() })
    expect(lot()).toEqual([])
    expect(await screen.findByText(/Le relevé de ce dossier a changé depuis l’aperçu/)).toBeTruthy()
    // Relu : l'aperçu, refait sur le relevé relu, ne compte plus rien à importer.
    expect(await screen.findByRole('button', { name: 'Aucune ligne à importer' })).toBeTruthy()
  })

  it('un CSV : rien n’a changé depuis l’aperçu, l’import part comme hier', async () => {
    rendre()
    const bouton = await deposerLeCsv()
    await act(async () => { bouton.click() })
    await waitFor(() => expect(lot()).toHaveLength(1))
    expect(screen.queryByText(/a changé depuis l’aperçu/)).toBeNull()
  })

  // La relecture juge les IDENTITÉS des mouvements, jamais leur état (relecture adverse du 24/12/2026) : un collègue qui classe,
  // rapproche ou ignore un mouvement pendant l'aperçu ne fait aucun doublon, et l'import n'a pas à s'arrêter pour lui.
  it('un CSV : un mouvement classé d’un autre onglet depuis l’aperçu n’arrête pas l’import', async () => {
    rendre()
    const bouton = await deposerLeCsv()
    faux.lignes = faux.lignes.map((l) => ({ ...l, statut: 'ignoree' as const, categorie_id: 'cat-classee' }))
    await act(async () => { bouton.click() })
    await waitFor(() => expect(lot()).toHaveLength(1))
    expect(screen.queryByText(/a changé depuis l’aperçu/)).toBeNull()
  })

  it('un CSV : une relecture qui ne revient pas en entier n’importe rien, et le dit', async () => {
    rendre()
    const bouton = await deposerLeCsv()
    faux.muet = { ...faux.muet, lignes_bancaires: 0 }
    await act(async () => { bouton.click() })
    expect(lot()).toEqual([])
    expect(await screen.findByText(/Le relevé du dossier n’a pas pu être relu avant l’import/)).toBeTruthy()
  })

  it('un relevé PDF : de même', async () => {
    faux.lignesPdf = [{ texte: '10/06/2025 PRLV SEPA ASSURANCE FICTIVE -50,00', xFin: 0 }]
    rendre()
    const pdf = await screen.findByRole('button', { name: 'PDF' })
    await act(async () => { pdf.click() })
    const champ = document.querySelector('input[type=file][accept=".pdf,application/pdf"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF'], 'releve.pdf', { type: 'application/pdf' })] } }) })
    const bouton = await screen.findByRole('button', { name: 'Importer 1 ligne' }) as HTMLButtonElement
    await waitFor(() => expect(bouton.disabled).toBe(false))
    faux.lignes = [...faux.lignes, importeAilleurs()]
    await act(async () => { bouton.click() })
    expect(lot()).toEqual([])
    expect(await screen.findByText(/Le relevé de ce dossier a changé depuis l’aperçu/)).toBeTruthy()
  })
})

// LES DEUX LOTS DE RAPPROCHEMENT, PENDANT UNE RELECTURE. À la première lecture ils n'existent pas (leurs listes sont
// vides) ; à une relecture — ici celle qui suit le retrait d'une règle « toujours ignorer » —, ils restaient offerts sur
// le plan d'avant, où la pièce paraît seule candidate alors qu'un jumeau du mouvement vient d'entrer au relevé. Ils
// attendent la fin de la lecture, le disent, puis le plan relu tranche : deux mouvements, plus de certitude.
describe('BanqueTab — les lots de rapprochement attendent la relecture', () => {
  const regle: RegleBancaireIgnoree = { id: 'r-loyer', dossier_id: 'dossier-de-test', motif: 'loyer fictif', sens: null, created_at: '2025-06-01T09:00:00Z' }
  const jumeau = () => ligneDeTest({ id: 'ligne-2', libelle: 'PRLV SEPA FOURNISSEUR BIS' })

  async function relireAvecUnJumeau() {
    // Le jumeau entre au relevé (importé d'un autre écran) ; la relecture qui suit le retrait de la règle est retenue.
    faux.lignes = [...faux.lignes, jumeau()]
    faux.retenirLectureLignes = true
    await act(async () => { screen.getByTitle('Retirer cette règle').click() })
  }

  it('« Tout rapprocher automatiquement »', async () => {
    reinitialiser()
    faux.reglesIgnorees = [regle]
    rendre()
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ }) as HTMLButtonElement
    await relireAvecUnJumeau()
    expect(bouton.disabled).toBe(true)
    expect(screen.getByText(/le rapprochement automatique attend la fin de la lecture/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(faux.updatesLignes).toEqual([])

    await act(async () => { faux.resoudreLectureLignes!() })
    await screen.findByText(/plusieurs pièces ou échéances possibles/)
    expect(screen.queryByRole('button', { name: /Tout rapprocher automatiquement/ })).toBeNull()
    expect(faux.updatesLignes).toEqual([])
  })

  it('« Valider et rapprocher »', async () => {
    reinitialiser()
    faux.reglesIgnorees = [regle]
    faux.pieces = [pieceDeTest({ id: 'piece-1', statut: 'a_valider' })]
    rendre()
    const bouton = await screen.findByRole('button', { name: 'Valider et rapprocher cette pièce' }) as HTMLButtonElement
    await relireAvecUnJumeau()
    expect(bouton.disabled).toBe(true)
    expect(screen.getByText(/la validation en lot attend la fin de la lecture/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(faux.updatesPieces).toEqual([])
    expect(faux.updatesLignes).toEqual([])

    await act(async () => { faux.resoudreLectureLignes!() })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Valider et rapprocher cette pièce' })).toBeNull())
    expect(faux.updatesPieces).toEqual([])
  })

  // Le garde symétrique : la relecture revenue, sans jumeau, le lot repart.
  it('la relecture revenue sans jumeau, « Tout rapprocher » repart', async () => {
    reinitialiser()
    faux.reglesIgnorees = [regle]
    rendre()
    await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    faux.retenirLectureLignes = true
    await act(async () => { screen.getByTitle('Retirer cette règle').click() })
    await act(async () => { faux.resoudreLectureLignes!() })
    await waitFor(() => expect(screen.queryByText(/attend la fin de la lecture/)).toBeNull())
    await act(async () => { screen.getByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ }).click() })
    expect(faux.updatesLignes).toEqual([expect.objectContaining({ statut: 'rapprochee', piece_id: 'piece-1' })])
  })
})

// UN RETRAIT REFUSÉ SE DIT (09/10/2026, `ecrituresVerifiees.test.ts`). Retirer une règle « toujours ignorer » jetait le
// résultat de sa suppression : refusée, la règle restait active et continuait d'ignorer les mouvements importés, sans
// un mot, quand l'opérateur la croyait retirée. Rouge sur le code d'avant.
describe('BanqueTab — le retrait d’une règle « toujours ignorer »', () => {
  const regleIgnoree = (motif: string): RegleBancaireIgnoree => ({
    id: `r-${motif}`, dossier_id: 'dossier-de-test', motif, sens: null, created_at: '2025-06-01T09:00:00Z',
  })

  it('refusé, il le dit avec la raison de la base, et la règle reste', async () => {
    reinitialiser()
    faux.reglesIgnorees = [regleIgnoree('assurance fictive')]
    faux.erreurRetraitRegleIgnoree = 'permission denied for table regles_bancaires_ignorees'
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    const bouton = await screen.findByTitle('Retirer cette règle')
    await act(async () => { bouton.click() })

    expect(alerte).toHaveBeenCalledWith('La règle n’a pas pu être retirée : permission denied for table regles_bancaires_ignorees.')
    expect(await screen.findByText('assurance fictive')).toBeTruthy()
  })

  it('accepté, il ne dit rien, et la règle part', async () => {
    // Le garde SYMÉTRIQUE : sans lui, « dit son refus » serait satisfait par un écran qui crie à chaque retrait.
    reinitialiser()
    faux.reglesIgnorees = [regleIgnoree('assurance fictive')]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    const bouton = await screen.findByTitle('Retirer cette règle')
    await act(async () => { bouton.click() })

    await waitFor(() => expect(screen.queryByText('assurance fictive')).toBeNull())
    expect(alerte).not.toHaveBeenCalled()
    expect(faux.reglesIgnorees).toEqual([])
  })
  it('deux clics du même rendu ne la retirent qu’une fois, et ne disent pas un refus d’une règle bien partie', async () => {
    // Le retrait lit la ligne retirée : sans verrou, le second envoi ne la trouvait plus, et l'écran disait « La règle n'a pas
    // pu être retirée » d'une règle que le premier venait de retirer (relecture du 12/12/2026).
    reinitialiser()
    faux.reglesIgnorees = [regleIgnoree('assurance fictive')]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    const bouton = await screen.findByTitle('Retirer cette règle')
    await act(async () => { bouton.click(); bouton.click() })

    await waitFor(() => expect(screen.queryByText('assurance fictive')).toBeNull())
    expect(alerte).not.toHaveBeenCalled()
  })
})

// LE PLAN DU DOSSIER (ligne 43, étape PC3) : la fiche d'un mouvement compose ses écritures aux comptes DU PLAN — ceux que
// les fonctions de la base relisent au même plan depuis l'étape PC2 — et nomme ces comptes-là.
describe('BanqueTab — sous le plan du dossier', () => {
  const DECALE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: PLAN_DECALE.associe, plan: PLAN_DECALE, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_DECALES }
  const EMPRUNT: Emprunt = {
    id: 'emp-1', dossier_id: 'dossier-de-test', nom: 'Prêt matériel', organisme_preteur: 'Banque du Midi',
    capital_initial: 12000, taux_annuel: 3.6, date_debut: '2025-01-05', duree_mois: 24, created_at: '2025-01-05T10:00:00Z', updated_at: '2025-01-05T10:00:00Z',
  }

  it('propose l’échéance d’un emprunt aux comptes du plan, et l’écrit sur eux', async () => {
    reinitialiser()
    faux.pieces = []
    faux.emprunts = [EMPRUNT]
    faux.lignes = [ligneDeTest({ libelle: 'PRLV ECHEANCE PRET', montant: -540, date: '2025-02-06' })]
    rendre(DECALE)
    await ouvrir('PRLV ECHEANCE PRET')
    expect((within(volet()).getByLabelText('Intérêts (661110)') as HTMLInputElement).value).toBe('36,00')
    expect((within(volet()).getByLabelText('Assurance (616810)') as HTMLInputElement).value).toBe('21,03')
    expect(within(volet()).getAllByText(/au compte 164100/).length).toBeGreaterThan(0)
    expect(volet().textContent).not.toMatch(/164000|661100|616800|512000/)

    await act(async () => { within(volet()).getByRole('button', { name: 'Rapprocher de cette échéance' }).click() })
    expect(faux.rpcs[0].args.p_ecritures).toEqual([
      { compte: '164100', sens: 'debit', montant: 482.97, libelle: 'PRLV ECHEANCE PRET' },
      { compte: '661110', sens: 'debit', montant: 36, libelle: 'PRLV ECHEANCE PRET' },
      { compte: '616810', sens: 'debit', montant: 21.03, libelle: 'PRLV ECHEANCE PRET' },
      { compte: '512100', sens: 'credit', montant: 540, libelle: 'PRLV ECHEANCE PRET' },
    ])
  })

  it('affecte une recette taxée avec la TVA collectée du plan, et la nomme', async () => {
    reinitialiser()
    faux.pieces = []
    faux.categories = [categorieDeTest({
      id: 'cat-recettes', code: 'ventes_prestations', libelle: 'Ventes / prestations', ordre: 10, compte_comptable: '706000', poste_2035: 'Recettes',
    })]
    faux.lignes = [ligneDeTest({ libelle: 'VIR CPAM', montant: 120 })]
    rendre(DECALE, true)
    await ouvrir('VIR CPAM')
    fireEvent.change(within(volet()).getByLabelText('Catégorie'), { target: { value: 'cat-recettes' } })
    fireEvent.change(within(volet()).getByLabelText('Taux de TVA de cette recette'), { target: { value: '20' } })
    expect(within(volet()).getByText(/Recette au hors taxe : 100,00.*TVA collectée \(445711\) : 20,00/)).toBeTruthy()
    await act(async () => { within(volet()).getByRole('button', { name: 'Affecter' }).click() })
    expect(faux.rpcs[0].args.p_ecritures).toEqual([
      { compte: '706000', sens: 'credit', montant: 100, libelle: 'Crédit du relevé du 02/06/2025' },
      { compte: '445711', sens: 'credit', montant: 20, libelle: 'Crédit du relevé du 02/06/2025' },
      { compte: '512100', sens: 'debit', montant: 120, libelle: 'Crédit du relevé du 02/06/2025' },
    ])
  })
})

// RELECTURE DE L'IMPORT (31/10/2026) — des défauts prouvés par la relecture (`it.fails`), CORRIGÉS le même jour : les tests
// sont devenus ordinaires. Les formats de banques sont des jeux FICTIFS.
describe('Relecture — import d’un relevé CSV', () => {
  const alertes: string[] = []
  beforeEach(() => {
    alertes.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
  })
  const insere = () => faux.insertions.filter((i) => i.table === 'lignes_bancaires').flatMap((i) => i.valeur as unknown as Record<string, unknown>[])
  const controles = () => faux.upserts.filter((u) => u.table === 'controles_releves_bancaires').map((u) => u.valeur)
  // `lignes` : celles qui ENTRERONT, que le bouton compte (banc du 19/12/2026) ; aucune, il le dit.
  async function deposer(csv: string | Uint8Array<ArrayBuffer>, lignes: number, nom = 'releve-mars.csv') {
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([csv], nom, { type: 'text/csv' })] } }) })
    return screen.findByRole('button', { name: lignes === 0 ? 'Aucune ligne à importer' : new RegExp(`^Importer ${lignes} lignes?$`) })
  }

  // Deux achats identiques le même jour (deux passages à la pharmacie) ont la même signature (date, libellé, montant) :
  // le second était pris pour un DOUBLON du premier, DANS LE MÊME FICHIER, et le contrôle de solde, qui porte sur toutes
  // les lignes du fichier, enregistrait cohérent un relevé auquel il manquait 12,50 €.
  const CSV_JUMEAUX = [
    'Date;Libellé;Montant',
    '01/03/2025;SOLDE CREDITEUR AU 28/02/2025;1 000,00',
    '05/03/2025;CB PHARMACIE DU CENTRE;-12,50',
    '05/03/2025;CB PHARMACIE DU CENTRE;-12,50',
    '31/03/2025;SOLDE CREDITEUR AU 31/03/2025;975,00',
  ].join('\n')
  it('importe les deux opérations identiques d’un même relevé, et le contrôle porte sur ce qui entre', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposer(CSV_JUMEAUX, 2)
    await act(async () => { bouton.click() })
    expect(insere()).toHaveLength(2)
    expect(alertes).toEqual([expect.stringContaining('2 lignes importées, 2 lignes de solde écartées.')])
    expect(controles()).toEqual([expect.objectContaining({ coherent: true, somme_mouvements: -25 })])
  })
  it('n’en importe qu’une quand le relevé en porte déjà une : n − m, par multiplicité', async () => {
    reinitialiser()
    faux.lignes = [ligneDeTest({ id: 'deja', date: '2025-03-05', libelle: 'CB PHARMACIE DU CENTRE', montant: -12.5, source_fichier: 'releve-mars.csv' })]
    // Le jumeau qui reste à importer tombe le jour d'un mouvement déjà importé : le recouvrement se dit, même sous le même
    // nom de fichier, et se confirme.
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    rendre()
    const bouton = await deposer(CSV_JUMEAUX, 1)
    await act(async () => { bouton.click() })
    expect(confirmation).toHaveBeenCalledWith(expect.stringMatching(/« releve-mars\.csv » — 1 mouvement du 05\/03\/2025 au 05\/03\/2025/))
    expect(insere()).toHaveLength(1)
    expect(alertes).toEqual([expect.stringContaining('1 ligne importée, 1 déjà présente, ignorée, 2 lignes de solde écartées.')])
  })
  it('et un relevé redéposé dont chaque jumeau est déjà en base ne s’importe pas', async () => {
    reinitialiser()
    const jumeau = { date: '2025-03-05', libelle: 'CB PHARMACIE DU CENTRE', montant: -12.5, source_fichier: 'releve-mars.csv' }
    faux.lignes = [ligneDeTest({ id: 'a', ...jumeau }), ligneDeTest({ id: 'b', ...jumeau })]
    rendre()
    const bouton = await deposer(CSV_JUMEAUX, 0)
    await act(async () => { bouton.click() })
    expect(insere()).toHaveLength(0)
    expect(screen.getByText('Ce relevé semble déjà importé (mêmes date, libellé et montant).')).toBeTruthy()
  })

  // En « Deux colonnes (Débit / Crédit) », un montant illisible ou absent valait 0 (`?? 0`) : la ligne s'importait à
  // 0,00 €, sans alerte. Ici « 1 234,56 EUR » : la ligne est écartée, et comptée.
  it('n’importe pas à zéro euro une ligne dont le débit est illisible : elle est écartée et comptée', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposer('Date;Libellé;Débit;Crédit\n05/03/2025;PRLV LOYER CABINET;1 234,56 EUR;\n07/03/2025;VIR CPAM;;120,00\n', 1)
    // La détection règle déjà les deux colonnes ; le choix explicite ne change rien.
    expect((document.getElementById('mode') as HTMLSelectElement).value).toBe('debit_credit')
    expect(screen.getByText(/Écartée : montant illisible/)).toBeTruthy()
    await act(async () => { fireEvent.change(document.getElementById('mode')!, { target: { value: 'debit_credit' } }) })
    await act(async () => { bouton.click() })
    expect(insere().map((l) => [l.libelle, l.montant])).toEqual([['VIR CPAM', 120]])
    expect(alertes).toEqual([expect.stringContaining('1 ligne importée, 1 ignorée (1 montant illisible).')])
  })
  it('écarte aussi une ligne sans montant, et une opération à zéro', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposer('Date;Libellé;Débit;Crédit\n05/03/2025;FRAIS OFFERTS;0,00;\n06/03/2025;COMMENTAIRE;;\n07/03/2025;VIR CPAM;;120,00\n', 1)
    await act(async () => { bouton.click() })
    expect(insere().map((l) => l.montant)).toEqual([120])
    expect(alertes).toEqual([expect.stringContaining('2 ignorées (1 sans montant, 1 montant nul)')])
  })

  // Export Crédit Agricole (fictif) : débits POSITIFS dans « Débit euros », en windows-1252 avec ses accents.
  it('règle un export Crédit Agricole en deux colonnes, et chaque débit sort', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    // Le symbole euro sur l'octet 0x80 : lu par `blob.text()`, il devenait U+FFFD, et le montant illisible.
    const texte = 'Date;Libellé;Débit euros;Crédit euros\n02/01/2025;CB PHARMACIE;45,20 €;\n07/01/2025;VIR CPAM;;120,00 €\n'
    const octets = Uint8Array.from([...texte].map((c) => (c === '€' ? 0x80 : c.charCodeAt(0))))
    const bouton = await deposer(octets, 2)
    expect(screen.getByText(/Fichier lu en windows-1252/)).toBeTruthy()
    // L'aperçu dit le montant INTERPRÉTÉ et son sens, avant le clic.
    expect(screen.getByText('Débit')).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(insere().map((l) => [l.libelle, l.montant])).toEqual([['CB PHARMACIE', -45.2], ['VIR CPAM', 120]])
  })

  // IMPREL-Q1 (A) : un tableur qui enregistre en « Texte Unicode » écrit de l'UTF-16 précédé de sa marque. Lu en windows-1252,
  // chaque caractère se doublait d'un octet nul, et aucune ligne ne s'importait.
  const utf16le = (texte: string) => {
    const o = new Uint8Array(2 + texte.length * 2)
    o[0] = 0xff
    o[1] = 0xfe
    for (let i = 0; i < texte.length; i++) { o[2 + 2 * i] = texte.charCodeAt(i) & 0xff; o[3 + 2 * i] = texte.charCodeAt(i) >> 8 }
    return o
  }
  it('lit un relevé en UTF-16 annoncé par sa marque d’ordre, et le dit (IMPREL-Q1)', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposer(utf16le('Date;Libellé;Montant\r\n02/01/2025;CB PHARMACIE;-45,20\r\n07/01/2025;VIR CPAM;120,00\r\n'), 2)
    expect(screen.getByText(/Fichier lu en UTF-16 \(petit-boutiste\)/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(insere().map((l) => [l.libelle, l.montant])).toEqual([['CB PHARMACIE', -45.2], ['VIR CPAM', 120]])
  })
  it('refuse un fichier dont la marque UTF-16 est démentie par ses octets, sans aperçu (IMPREL-Q1)', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    // Une moitié de caractère seule : trois octets après la marque.
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    const octets = Uint8Array.from([0xff, 0xfe, 0x44, 0x00, 0x61])
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([octets], 'releve.csv', { type: 'text/csv' })] } }) })
    expect(await screen.findByText(/s’annonce en UTF-16 \(petit-boutiste\) par sa marque d’ordre/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: BOUTON_D_IMPORT })).toBeNull()
  })

  // Relecture adverse du 12/12/2026 : deux découpages qui perdaient des opérations sans rien dire se refusent avant l'aperçu.
  it('refuse, sans aperçu, un fichier à virgules dont les montants portent une virgule décimale sans guillemets', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    const texte = 'Date,Libellé,Montant\n02/01/2025,CB PHARMACIE,-45,20\n07/01/2025,VIR CPAM,120,00\n'
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([texte], 'releve.csv', { type: 'text/csv' })] } }) })
    expect(await screen.findByText(/serait coupé en deux cellules/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: BOUTON_D_IMPORT })).toBeNull()
  })
  it('refuse, sans aperçu, un fichier dont un guillemet n’est jamais fermé ; un guillemet au milieu d’un libellé se lit', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    const ouvert = 'Date;Libellé;Montant\n02/01/2025;"CB DARTY;-45,20\n07/01/2025;VIR CPAM;120,00\n'
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([ouvert], 'releve.csv', { type: 'text/csv' })] } }) })
    expect(await screen.findByText(/n’est jamais fermé/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: BOUTON_D_IMPORT })).toBeNull()
    const bouton = await deposer('Date;Libellé;Montant\n02/01/2025;CB ECRAN 27" DARTY;-45,20\n07/01/2025;VIR CPAM;120,00\n'
      + '08/01/2025;CB PNEU 17" NORAUTO;-60,10\n09/01/2025;CB PHARMACIE;-12,50\n', 4)
    await act(async () => { bouton.click() })
    expect(insere().map((l) => [l.libelle, l.montant])).toEqual([
      ['CB ECRAN 27" DARTY', -45.2], ['VIR CPAM', 120], ['CB PNEU 17" NORAUTO', -60.1], ['CB PHARMACIE', -12.5],
    ])
  })

  // IMPREL-Q2 (A) : un fichier coupé en route, sans fin de ligne ni soldes, dont la dernière ligne est la seule sans décimales.
  const CSV_COUPE = 'Date;Libellé;Montant\n02/01/2025;CB PHARMACIE;-45,20\n03/01/2025;VIR CPAM;120,00\n04/01/2025;CB BOULANGERIE;-12'
  it('avertit d’une dernière ligne sans décimales dans un fichier sans fin de ligne ni soldes, sans refuser (IMPREL-Q2)', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposer(CSV_COUPE, 3)
    expect(screen.getByText(/est la seule dont le montant n’a pas de décimales/)).toBeTruthy()
    expect((bouton as HTMLButtonElement).disabled).toBe(false)
  })
  it('se tait sur le même fichier fini par une fin de ligne (IMPREL-Q2)', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    await deposer(`${CSV_COUPE}\n`, 3)
    expect(screen.queryByText(/est la seule dont le montant n’a pas de décimales/)).toBeNull()
  })

  // Export CIC (fictif) : la colonne Solde, remplie sur toutes les lignes, n'est jamais un montant ; choisie à la main
  // comme tel, l'import se refuse.
  const CIC = [
    'Date;Date de valeur;Débit;Crédit;Libellé;Solde',
    '02/01/2025;02/01/2025;-45,20;;CB PHARMACIE DU CENTRE;1 954,80',
    '03/01/2025;03/01/2025;;120,00;VIR CPAM DES YVELINES;2 074,80',
  ].join('\n')
  it('n’importe jamais le solde courant d’un export CIC comme montant', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposer(CIC, 2)
    expect((document.getElementById('colSolde') as HTMLSelectElement).value).toBe('5')
    await act(async () => { bouton.click() })
    expect(insere().map((l) => [l.libelle, l.montant])).toEqual([['CB PHARMACIE DU CENTRE', -45.2], ['VIR CPAM DES YVELINES', 120]])
  })
  it('refuse l’import quand la colonne du solde est choisie comme montant', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposer(CIC, 2) as HTMLButtonElement
    await act(async () => { fireEvent.change(document.getElementById('mode')!, { target: { value: 'signe' } }) })
    await act(async () => { fireEvent.change(document.getElementById('colMontant')!, { target: { value: '5' } }) })
    expect(screen.getByText(/La colonne 6 est celle du solde courant du compte/)).toBeTruthy()
    expect(bouton.disabled).toBe(true)
    await act(async () => { bouton.click() })
    expect(insere()).toEqual([])
  })

  // Un virement qui « solde » une note d'honoraires est une recette ; seuls les deux vrais soldes sont écartés.
  it('retient le virement dont le libellé dit « solde » jusqu’à ce qu’il soit tranché, puis l’importe et vérifiez le relevé', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposer([
      'Date;Libellé;Montant',
      '01/03/2025;SOLDE CREDITEUR AU 28/02/2025;1 000,00',
      '05/03/2025;VIR M DUPONT SOLDE NOTE HONORAIRES;60,00',
      '10/03/2025;PRLV SEPA ORANGE;-40,00',
      '31/03/2025;SOLDE CREDITEUR AU 31/03/2025;1 020,00',
    ].join('\n'), 1) as HTMLButtonElement
    // Nommée, avec son choix ; le refus dit avant le clic, le bouton grisé.
    expect(screen.getByText(/05\/03\/2025 — « VIR M DUPONT SOLDE NOTE HONORAIRES » —/)).toBeTruthy()
    expect(screen.getByText(/Une ligne dit « solde » sans en avoir la forme/)).toBeTruthy()
    expect(bouton.disabled).toBe(true)
    await act(async () => { bouton.click() })
    expect(insere()).toEqual([])
    // Les soldes retenus sont nommés, pas seulement comptés.
    expect(screen.getByText(/Prises? pour des soldes, non importées? : 01\/03\/2025 — « SOLDE CREDITEUR AU 28\/02\/2025 »/)).toBeTruthy()
    const choix = screen.getByRole('combobox', { name: /Ligne du 05\/03\/2025 « VIR M DUPONT SOLDE NOTE HONORAIRES » : opération, solde ou ligne à ignorer/ })
    await act(async () => { fireEvent.change(choix, { target: { value: 'operation' } }) })
    const pret = screen.getByRole('button', { name: /Importer 2 lignes/ }) as HTMLButtonElement
    expect(pret.disabled).toBe(false)
    await act(async () => { pret.click() })
    expect(insere().map((l) => l.libelle)).toEqual(['VIR M DUPONT SOLDE NOTE HONORAIRES', 'PRLV SEPA ORANGE'])
    expect(controles()).toEqual([expect.objectContaining({ coherent: true })])
  })
  // IMPORT-TOTAL-Q1 (A) : une ligne datée qui a la forme d'un total retient l'import ; « Ignorer la ligne » l'écarte et la
  // compte. « TOTAL ENERGIES », une vraie dépense, s'importe sans clic.
  it('retient une ligne « Total des opérations » jusqu’à ce qu’elle soit tranchée, puis l’ignore à la demande', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposer([
      'Date;Libellé;Montant',
      '01/03/2025;SOLDE CREDITEUR AU 28/02/2025;1 000,00',
      '10/03/2025;PRLV SEPA ORANGE;-40,00',
      '12/03/2025;CB TOTAL ENERGIES;-60,00',
      '31/03/2025;Total des opérations;-100,00',
      '31/03/2025;SOLDE CREDITEUR AU 31/03/2025;900,00',
    ].join('\n'), 2) as HTMLButtonElement
    expect(screen.getByText(/Une ligne a la forme d’un total : dites pour chacune si c’est un mouvement, un solde, ou une ligne à ignorer/)).toBeTruthy()
    expect(bouton.disabled).toBe(true)
    const choix = screen.getByRole('combobox', { name: /Ligne du 31\/03\/2025 « Total des opérations » : opération, solde ou ligne à ignorer/ })
    await act(async () => { fireEvent.change(choix, { target: { value: 'ignorer' } }) })
    const pret = screen.getByRole('button', { name: /Importer 2 lignes/ }) as HTMLButtonElement
    expect(pret.disabled).toBe(false)
    await act(async () => { pret.click() })
    expect(insere().map((l) => [l.libelle, l.montant])).toEqual([['PRLV SEPA ORANGE', -40], ['CB TOTAL ENERGIES', -60]])
    expect(controles()).toEqual([expect.objectContaining({ coherent: true })])
    expect(alertes.join('\n')).toMatch(/1 ignorée \(1 ignorée à la main\)/)
  })
  // IMPORT-FUTUR-Q1 (A) : « 01/01/69 » lu 2069 ne s'importe pas ; l'aperçu le dit avant le clic.
  it('écarte une opération datée à venir et le dit avant le clic', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposer('Date;Libellé;Montant\n10/03/2025;PRLV SEPA ORANGE;-40,00\n01/01/69;VIR CPAM;120,00\n', 1) as HTMLButtonElement
    expect(screen.getByText(/1 opération datée après aujourd’hui \(\d{2}\/\d{2}\/\d{4}\) : elle ne s’importe pas/)).toBeTruthy()
    expect(screen.getByText(/1 ignorée \(1 date à venir\)/)).toBeTruthy()
    expect(bouton.textContent).toMatch(/Importer 1 ligne/)
    await act(async () => { bouton.click() })
    expect(insere().map((l) => l.libelle)).toEqual(['PRLV SEPA ORANGE'])
  })
  // Le contrôle de solde se fait sans l'opération à venir (côté fermé) : quand le solde de clôture la compte, le relevé est
  // gardé « ne boucle pas », et l'écart se dit pour ce qu'il est, avant le clic et après l'import, avec son remède.
  it('garde « ne boucle pas » un relevé dont le solde de clôture compte une opération à venir, et le dit avant et après', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposer([
      'Date;Libellé;Montant',
      '01/03/2025;SOLDE AU 28/02/2025;1 000,00',
      '10/03/2025;PRLV SEPA ORANGE;-40,00',
      '01/01/69;VIR CPAM;120,00',
      '31/03/2025;SOLDE AU 31/03/2025;1 080,00',
    ].join('\n'), 1) as HTMLButtonElement
    expect(screen.getByText(/Le solde de clôture du fichier compte déjà l’opération datée après aujourd’hui \(le 01\/01\/2069, « VIR CPAM »/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(insere().map((l) => l.libelle)).toEqual(['PRLV SEPA ORANGE'])
    expect(controles()).toEqual([expect.objectContaining({ coherent: false })])
    expect(alertes.join('\n')).toMatch(/Ce relevé ne boucle pas\.[\s\S]*réimportez ce fichier sous le même nom : elle seule s’importera/)
  })
  // IMPORT-FUTUR-Q2 (A), tranchée le 27/12/2026 : un solde de clôture daté après aujourd'hui (2069, au-delà de tout jour de la
  // machine) ramène la fin du contrôle au jour de l'import ; l'aperçu le dit avant le clic, et le contrôle gardé s'y arrête.
  it('ramène au jour de l’import la fin du contrôle d’un solde de clôture daté à venir, et le dit avant le clic', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposer([
      'Date;Libellé;Montant',
      '01/03/2025;SOLDE AU 28/02/2025;1 000,00',
      '10/03/2025;PRLV SEPA ORANGE;-40,00',
      '31/12/2069;SOLDE AU 31/12/2069;960,00',
    ].join('\n'), 1) as HTMLButtonElement
    const jour = aujourdHuiAParis()
    expect(screen.getByTestId('solde-au-jour-de-l-import').textContent).toBe(`Le solde de clôture du fichier est daté du 31/12/2069, après `
      + `aujourd’hui (${formatDate(jour)}) : le contrôle s’arrête à aujourd’hui, et ce relevé ne couvre que jusqu’au ${formatDate(jour)}. `
      + 'Les jours qui suivent attendent le relevé suivant.')
    await act(async () => { bouton.click() })
    expect(controles()).toEqual([expect.objectContaining({ coherent: true, periode_debut: '2025-03-01', periode_fin: jour })])
  })
  // diff-11#1, diff-22#1 : les deux soldes datés à venir (2069) ; la phrase du jour de l'import dit pourquoi rien ne se contrôle,
  // et « Aucune ligne de solde reconnue » ne se dit ni dans l'aperçu ni après l'import, les deux lignes l'étant.
  it('ne dit pas « Aucune ligne de solde reconnue » de deux soldes datés après aujourd’hui', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposer([
      'Date;Libellé;Montant',
      '01/03/2025;PRLV SEPA ORANGE;-40,00',
      '01/12/2069;SOLDE AU 30/11/2069;1 000,00',
      '31/12/2069;SOLDE AU 31/12/2069;960,00',
    ].join('\n'), 1) as HTMLButtonElement
    expect(screen.getByTestId('solde-au-jour-de-l-import').textContent).toMatch(/^Les deux soldes du fichier sont datés après aujourd’hui/)
    expect(screen.queryByText(/Aucune ligne de solde reconnue/)).toBeNull()
    await act(async () => { bouton.click() })
    expect(insere().map((l) => l.libelle)).toEqual(['PRLV SEPA ORANGE'])
    expect(controles()).toEqual([])
    expect(alertes.join('\n')).toMatch(/2 lignes de solde écartées/)
    expect(alertes.join('\n')).not.toMatch(/Aucune ligne de solde reconnue/)
    // jour-12#1 : le fichier a ses deux soldes, écartés parce qu'à venir ; le bilan ne dit pas qu'il ne les a pas.
    expect(alertes.join('\n')).not.toMatch(/n’a pas ses deux soldes/)
  })
  it('dit, avant et après l’import, un relevé qui n’a pas exactement deux soldes', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposer('Date;Libellé;Montant\n01/03/2025;SOLDE AU 28/02/2025;1 000,00\n10/03/2025;PRLV SEPA ORANGE;-40,00\n', 1)
    expect(screen.getByText(/1 ligne de solde reconnue, alors qu’il en faut exactement deux/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(alertes).toEqual([expect.stringMatching(/1 ligne de solde reconnue, alors qu’il en faut exactement deux/)])
    expect(controles()).toEqual([])
  })

  // Le même mois importé en PDF puis en CSV n'a pas les mêmes libellés : avertir, et ne rien écrire sans confirmation.
  const DEJA_EN_PDF = [
    ligneDeTest({ id: 'pdf-1', date: '2025-03-02', libelle: 'PHARMACIE DU CENTRE CB', montant: -12.5, source_fichier: 'releve-mars.pdf' }),
    ligneDeTest({ id: 'pdf-2', date: '2025-03-28', libelle: 'VIREMENT CPAM', montant: 120, source_fichier: 'releve-mars.pdf' }),
  ]
  const CSV_MARS = 'Date;Libellé;Montant\n02/03/2025;CB PHARMACIE DU CENTRE;-12,50\n28/03/2025;VIR CPAM;120,00\n'
  it('avertit d’un relevé dont la période recouvre un relevé déjà importé, et n’écrit rien sans confirmation', async () => {
    reinitialiser()
    faux.lignes = DEJA_EN_PDF
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false)
    rendre()
    const bouton = await deposer(CSV_MARS, 2)
    expect(screen.getByText(/recouvre celle d’un relevé déjà importé : « releve-mars\.pdf » — 2 mouvements du 02\/03\/2025 au 28\/03\/2025/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(confirmation).toHaveBeenCalledWith(expect.stringMatching(/releve-mars\.pdf[\s\S]*Importer quand même \?/))
    expect(insere()).toEqual([])
    confirmation.mockReturnValue(true)
    await act(async () => { bouton.click() })
    expect(insere()).toHaveLength(2)
  })
  it('ne dit rien d’un relevé qui commence le lendemain du dernier mouvement déjà importé', async () => {
    reinitialiser()
    faux.lignes = DEJA_EN_PDF
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false)
    rendre()
    const bouton = await deposer('Date;Libellé;Montant\n29/03/2025;VIR M MARTIN;60,00\n15/04/2025;PRLV SEPA ORANGE;-40,00\n', 2, 'releve-avril.csv')
    expect(screen.queryByText(/recouvre celle d’un relevé déjà importé/)).toBeNull()
    await act(async () => { bouton.click() })
    expect(confirmation).not.toHaveBeenCalled()
    expect(insere()).toHaveLength(2)
  })

  it('le chemin PDF importe aussi les deux opérations identiques d’un même relevé', async () => {
    reinitialiser()
    faux.lignes = []
    faux.lignesPdf = [
      { texte: '05/03/2025 CB PHARMACIE DU CENTRE -12,50', xFin: 0 },
      { texte: '05/03/2025 CB PHARMACIE DU CENTRE -12,50', xFin: 0 },
    ]
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'PDF' })).click() })
    const champ = document.querySelector('input[type=file][accept=".pdf,application/pdf"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF'], 'releve-mars.pdf', { type: 'application/pdf' })] } }) })
    const bouton = await screen.findByRole('button', { name: /Importer 2 lignes/ })
    await act(async () => { bouton.click() })
    expect(insere()).toHaveLength(2)
  })

  // Une vraie ligne de solde que la liste ne connaît pas, en Débit / Crédit : tranchée « solde », elle n'entre pas comme
  // un crédit du montant du solde.
  it('une ligne à trancher dite « solde » par le cabinet ne s’importe pas, et sert au contrôle', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    await deposer([
      'Date;Libellé;Débit;Crédit',
      '01/01/2025;SOLDE COMPTE JOINT AU 31/12/2024;;1 000,00',
      '05/01/2025;CB PHARMACIE;12,50;',
      '31/01/2025;SOLDE EN VOTRE FAVEUR AU 31/01/2025;;987,50',
    ].join('\n'), 1)
    const choix = screen.getByRole('combobox', { name: /Ligne du 01\/01\/2025 « SOLDE COMPTE JOINT AU 31\/12\/2024 »/ })
    await act(async () => { fireEvent.change(choix, { target: { value: 'solde' } }) })
    await act(async () => { (screen.getByRole('button', { name: /Importer 1 ligne/ }) as HTMLButtonElement).click() })
    expect(insere().map((l) => [l.libelle, l.montant])).toEqual([['CB PHARMACIE', -12.5]])
    expect(controles()).toEqual([expect.objectContaining({ coherent: true })])
  })

  // Après un préambule, les données commencent après l'en-tête : ni le préambule ni l'en-tête ne sont comptés.
  it('ne compte ni le préambule ni l’en-tête parmi les lignes, et le dit', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposer('Compte courant n° 0123456789;\nPériode du 01/03/2025 au 31/03/2025;\nDate;Libellé;Montant\n05/03/2025;CB PHARMACIE;-12,50\n07/03/2025;VIR CPAM;120,00\n', 2)
    expect(screen.getByText(/Non lues avant les données : 3 lignes, préambule et en-tête/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(insere()).toHaveLength(2)
    expect(alertes).toEqual([])
  })
  it('dit une première ligne retirée comme en-tête sans être reconnue comme tel', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    await deposer('Opérations du compte;;\n05/03/2025;CB PHARMACIE;-12,50\n07/03/2025;VIR CPAM;120,00\n', 2)
    expect(screen.getByText(/La ligne 1 est retirée comme en-tête sans être reconnue comme tel/)).toBeTruthy()
  })

  // Le même nom de fichier ne protège de rien : relu avec un autre libellé, ses mouvements entreraient deux fois.
  it('avertit aussi d’un relevé du même nom dont les mouvements ne se reconnaissent pas', async () => {
    reinitialiser()
    faux.lignes = DEJA_EN_PDF.map((l) => ({ ...l, source_fichier: 'releve-mars.csv' }))
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false)
    rendre()
    const bouton = await deposer(CSV_MARS, 2)
    await act(async () => { bouton.click() })
    expect(confirmation).toHaveBeenCalledWith(expect.stringMatching(/« releve-mars\.csv »/))
    expect(insere()).toEqual([])
  })

  async function deposerPdf(lignes: { texte: string; xFin: number }[], nombre: number) {
    faux.lignesPdf = lignes
    await act(async () => { (await screen.findByRole('button', { name: 'PDF' })).click() })
    const champ = document.querySelector('input[type=file][accept=".pdf,application/pdf"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF'], 'releve-mars.pdf', { type: 'application/pdf' })] } }) })
    return screen.findByRole('button', { name: new RegExp(`Importer ${nombre} lignes?\\b`) })
  }
  it('le chemin PDF n’importe pas une opération dont le montant a été effacé, et la compte', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    await deposerPdf([{ texte: '05/03/2025 CB PHARMACIE -12,50', xFin: 0 }, { texte: '07/03/2025 VIR CPAM 120,00', xFin: 0 }], 2)
    await act(async () => { fireEvent.change(screen.getByRole('textbox', { name: 'Ligne 2 : montant' }), { target: { value: '' } }) })
    const bouton = screen.getByRole('button', { name: /Importer 1 ligne/ })
    await act(async () => { bouton.click() })
    expect(insere().map((l) => [l.libelle, l.montant])).toEqual([['CB PHARMACIE', -12.5]])
    expect(alertes).toEqual([expect.stringContaining('1 ligne importée, 1 à 0,00 € ignorée.')])
  })
  // R1-colle (01/01/2027) : un signe collé à une lettre (« FRAIS-12,50 ») ne se lit plus depuis nl-19#1, et la ligne datée
  // disparaissait de l'aperçu sans rien dire. Elle y reste, nommée, son montant vide à saisir ; sans lui, elle ne s'importe pas
  // et se compte ; saisi, elle s'importe à ce montant.
  it('le chemin PDF montre la ligne au montant illisible, ne l’importe pas sans montant saisi, et la compte', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    await deposerPdf([{ texte: '05/03/2025 FRAIS-12,50', xFin: 0 }, { texte: '07/03/2025 VIR CPAM 120,00', xFin: 0 }], 1)
    expect((screen.getByRole('textbox', { name: 'Ligne 1 : montant' }) as HTMLInputElement).value).toBe('')
    expect(document.querySelector('[data-montants-illisibles]')?.textContent)
      .toContain('1 ligne datée dont le montant ne se lit pas, et qu’aucune lecture ne devine : 05/03/2025 — « FRAIS-12,50 »')
    await act(async () => { screen.getByRole('button', { name: /Importer 1 ligne/ }).click() })
    expect(insere().map((l) => [l.libelle, l.montant])).toEqual([['VIR CPAM', 120]])
    expect(alertes).toEqual([expect.stringContaining('1 ligne importée, 1 au montant illisible ignorée.')])
  })
  it('le chemin PDF importe la ligne au montant illisible à celui que le cabinet saisit', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    await deposerPdf([{ texte: '05/03/2025 FRAIS-12,50', xFin: 0 }, { texte: '07/03/2025 VIR CPAM 120,00', xFin: 0 }], 1)
    await act(async () => { fireEvent.change(screen.getByRole('textbox', { name: 'Ligne 1 : montant' }), { target: { value: '-12,50' } }) })
    expect(document.querySelector('[data-montants-illisibles]')).toBeNull()
    await act(async () => { screen.getByRole('button', { name: /Importer 2 lignes/ }).click() })
    expect(insere().map((l) => [l.libelle, l.montant])).toEqual([['FRAIS-12,50', -12.5], ['VIR CPAM', 120]])
  })
  // LA SAISIE D'UN NOMBRE (lib/saisieDecimale.ts, 18/12/2026) : un montant corrigé à la française part tel quel ; une saisie
  // qui se lit de deux façons retient l'import, sous sa raison, et rien ne part à sa place.
  it('le chemin PDF importe un montant corrigé à la française (« 1 234,56 »), jamais 123456', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    await deposerPdf([{ texte: '05/03/2025 CB PHARMACIE -12,50', xFin: 0 }, { texte: '07/03/2025 VIR CPAM 120,00', xFin: 0 }], 2)
    await act(async () => { fireEvent.change(screen.getByRole('textbox', { name: 'Ligne 2 : montant' }), { target: { value: '1 234,56' } }) })
    await act(async () => { screen.getByRole('button', { name: /Importer 2 lignes/ }).click() })
    expect(insere().map((l) => [l.libelle, l.montant])).toEqual([['CB PHARMACIE', -12.5], ['VIR CPAM', 1234.56]])
  })
  // nl-19#1 (relecture adverse du 01/01/2027) : la date de valeur imprimée juste avant le montant ne s'y colle plus. L'aperçu
  // montre 250 et l'import écrit 250, par la même lecture ; avant, « 05/03/25 250,00 » se lisait 25 250,00 €, dans l'aperçu
  // comme à l'import.
  it('le chemin PDF ne colle pas au montant la date de valeur imprimée juste avant lui, dans l’aperçu comme à l’import', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    await deposerPdf([{ texte: '05/03/2025 CB PHARMACIE 04/03 -12,50', xFin: 0 }, { texte: '07/03/2025 VIR CPAM 05/03/25 250,00', xFin: 0 }], 2)
    expect((screen.getByRole('textbox', { name: 'Ligne 2 : montant' }) as HTMLInputElement).value).toBe('250')
    await act(async () => { screen.getByRole('button', { name: /Importer 2 lignes/ }).click() })
    expect(insere().map((l) => [l.libelle, l.montant])).toEqual([['CB PHARMACIE 04/03', -12.5], ['VIR CPAM 05/03/25', 250]])
  })
  it('le chemin PDF retient l’import sur un montant qui se lit de deux façons (« 1,234.56 »), et le dit', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    await deposerPdf([{ texte: '05/03/2025 CB PHARMACIE -12,50', xFin: 0 }, { texte: '07/03/2025 VIR CPAM 120,00', xFin: 0 }], 2)
    await act(async () => { fireEvent.change(screen.getByRole('textbox', { name: 'Ligne 2 : montant' }), { target: { value: '1,234.56' } }) })
    expect(screen.getByText(/Ligne 2, montant : « 1,234\.56 » se lit de deux façons/)).toBeTruthy()
    const bouton = screen.getByRole('button', { name: /Importer 2 lignes/ }) as HTMLButtonElement
    expect(bouton.disabled).toBe(true)
    await act(async () => { bouton.click() })
    expect(insere()).toEqual([])
  })
  it('le chemin PDF coche « solde » d’office une ligne à trancher, et la nomme', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    await deposerPdf([
      { texte: '05/03/2025 VIR M DUPONT SOLDE NOTE HONORAIRES 60,00', xFin: 0 }, { texte: '07/03/2025 CB PHARMACIE -12,50', xFin: 0 },
    ], 1)
    expect(screen.getByText(/Cochées « solde » d’office parce que leur libellé dit « solde » sans en avoir la forme[\s\S]*05\/03\/2025 — « VIR M DUPONT SOLDE NOTE HONORAIRES »/)).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: 'Ligne 1 : solde plutôt qu\'opération' })) })
    expect(screen.getByText(/\(décochée : importée\)/)).toBeTruthy()
    await act(async () => { (screen.getByRole('button', { name: /Importer 2 lignes/ }) as HTMLButtonElement).click() })
    expect(insere()).toHaveLength(2)
  })
  // LE FICHIER CHOISI LA VEILLE (relecture du 19/12/2026, lib/jourDeParis.ts) : le jour qui écarte une opération « à venir » se
  // lisait au choix du fichier ; il se relit au retour sur l'onglet, et l'aperçu comme l'import le suivent.
  it('le chemin PDF choisi le 31 décembre et importé le 1er janvier n’écarte plus l’opération du jour', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-12-31T16:00:00Z'))
      reinitialiser()
      faux.lignes = []
      rendre()
      await deposerPdf([
        { texte: '30/12/2026 PRLV SEPA ORANGE -40,00', xFin: 0 }, { texte: '01/01/2027 VIR CPAM 120,00', xFin: 0 },
      ], 1)
      vi.setSystemTime(new Date('2027-01-01T08:00:00Z'))
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
      act(() => { document.dispatchEvent(new Event('visibilitychange')) })
      const bouton = screen.getByRole('button', { name: /Importer 2 lignes/ }) as HTMLButtonElement
      await act(async () => { bouton.click() })
      expect(insere().map((l) => l.libelle)).toEqual(['PRLV SEPA ORANGE', 'VIR CPAM'])
    } finally {
      vi.useRealTimers()
    }
  })
  // IMPORT-FUTUR-PDF (A), réponse du cabinet du 14/12/2026 : la règle du CSV (« 01/01/69 » lu 2069 ne s'importe pas), ses deux
  // phrases avant le clic, le contrôle gardé « ne boucle pas » et l'écart dit après l'import, avec son remède.
  it('le chemin PDF écarte une opération datée à venir, le dit avant le clic, et garde le contrôle sans elle', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposerPdf([
      { texte: '01/03/2025 SOLDE AU 28/02/2025 1 000,00', xFin: 0 },
      { texte: '10/03/2025 PRLV SEPA ORANGE -40,00', xFin: 0 },
      { texte: '01/01/69 VIR CPAM 120,00', xFin: 0 },
      { texte: '31/03/2025 SOLDE AU 31/03/2025 1 080,00', xFin: 0 },
    ], 1) as HTMLButtonElement
    expect(screen.getByText(/1 opération datée après aujourd’hui \(\d{2}\/\d{2}\/\d{4}\) : elle ne s’importe pas/)).toBeTruthy()
    expect(screen.getByText(/Le solde de clôture du fichier compte déjà l’opération datée après aujourd’hui \(le 01\/01\/2069, « VIR CPAM »/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(insere().map((l) => l.libelle)).toEqual(['PRLV SEPA ORANGE'])
    expect(controles()).toEqual([expect.objectContaining({ coherent: false })])
    expect(alertes.join('\n')).toMatch(/1 ligne importée, 1 datée à venir ignorée[\s\S]*Ce relevé ne boucle pas\.[\s\S]*réimportez ce fichier sous le même nom : elle seule s’importera/)
  })  // IMPORT-FUTUR-Q2 (A) : la règle du CSV, sur le PDF — la ligne de solde de clôture datée à venir ramenée au jour de l'import.
  it('le chemin PDF ramène au jour de l’import la fin du contrôle d’un solde de clôture daté à venir, et le dit avant le clic', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposerPdf([
      { texte: '01/03/2025 SOLDE AU 28/02/2025 1 000,00', xFin: 0 },
      { texte: '10/03/2025 PRLV SEPA ORANGE -40,00', xFin: 0 },
      { texte: '31/12/69 SOLDE AU 31/12/2069 960,00', xFin: 0 },
    ], 1) as HTMLButtonElement
    const jour = aujourdHuiAParis()
    expect(screen.getByTestId('solde-au-jour-de-l-import').textContent).toMatch(new RegExp(`^Le solde de clôture du fichier est daté du 31/12/2069, `
      + `après aujourd’hui \\(${formatDate(jour)}\\) : le contrôle s’arrête à aujourd’hui`))
    await act(async () => { bouton.click() })
    expect(controles()).toEqual([expect.objectContaining({ coherent: true, periode_debut: '2025-03-01', periode_fin: jour })])
  })
  // jour-12#1 : deux soldes datés à venir sur un PDF ; le bilan ne dit pas « Ce relevé n'a pas ses deux soldes ».
  it('le chemin PDF ne dit pas d’un relevé aux deux soldes datés à venir qu’il n’a pas ses deux soldes', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    const bouton = await deposerPdf([
      { texte: '10/03/2025 PRLV SEPA ORANGE -40,00', xFin: 0 },
      { texte: '01/12/69 SOLDE AU 30/11/2069 1 000,00', xFin: 0 },
      { texte: '31/12/69 SOLDE AU 31/12/2069 960,00', xFin: 0 },
    ], 1) as HTMLButtonElement
    expect(screen.getByTestId('solde-au-jour-de-l-import').textContent).toMatch(/^Les deux soldes du fichier sont datés après aujourd’hui/)
    await act(async () => { bouton.click() })
    expect(insere().map((l) => l.libelle)).toEqual(['PRLV SEPA ORANGE'])
    expect(alertes.join('\n')).not.toMatch(/n’a pas ses deux soldes/)
  })
})

// LES LOTS DU RELEVÉ (relecture du 31/10/2026) : un rapprochement n'écrase pas un mouvement qui n'est plus à traiter.
// Le plan se calcule sur le relevé LU ; un autre onglet a pu, entre-temps, ignorer le mouvement. La mise à jour était
// sans condition : la ligne ignorée devenait « rapprochée », sans un mot.
describe('BanqueTab — un rapprochement ne vise qu’un mouvement encore à traiter', () => {
  const alertes: string[] = []
  beforeEach(() => {
    alertes.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
  })
  const ignoreeAilleurs = () => { faux.lignes = faux.lignes.map((l) => ({ ...l, statut: 'ignoree' as const })) }

  it('« Tout rapprocher » : ignoré depuis un autre onglet, le mouvement reste ignoré, sans contrepartie, et l’écran le dit', async () => {
    reinitialiser()
    faux.majImmediate = true
    // La pièce est déjà passée en écriture : rapprochée, elle recevrait sa contrepartie banque — c'est ce qui la rend visible.
    faux.ecritures = [{ id: 'e1', compte: '606100', ligne_bancaire_id: null }]
    rendre()
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    ignoreeAilleurs()
    await act(async () => { bouton.click() })
    expect(faux.lignes.map((l) => [l.statut, l.piece_id])).toEqual([['ignoree', null]])
    expect(alertes).toEqual(['1 mouvement sur 1 n’a pas été rapproché : il n’est plus à traiter (ignoré ou classé entre-temps, depuis un autre écran). Rien n’y a été écrit.'])
    expect(faux.updatesPieces).toEqual([])
    expect(faux.insertions.filter((i) => i.table === 'ecritures_brouillon')).toEqual([])
  })

  it('« Tout rapprocher » : encore à traiter, il se rapproche, sans alerte — le garde symétrique', async () => {
    reinitialiser()
    faux.majImmediate = true
    rendre()
    faux.ecritures = [{ id: 'e1', compte: '606100', ligne_bancaire_id: null }]
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    await act(async () => { bouton.click() })
    expect(faux.lignes.map((l) => [l.statut, l.piece_id])).toEqual([['rapprochee', 'piece-1']])
    expect(alertes).toEqual([])
    await waitFor(() => expect(faux.insertions).toContainEqual({ table: 'ecritures_brouillon', valeur: expect.objectContaining({ compte: '512000' }) }))
  })

  it('« Valider et rapprocher » : la pièce se valide, le mouvement ignoré entre-temps ne se rapproche pas, et l’échec le dit', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = [pieceDeTest({ statut: 'a_valider' })]
    rendre()
    const bouton = await screen.findByRole('button', { name: 'Valider et rapprocher cette pièce' })
    ignoreeAilleurs()
    await act(async () => { bouton.click() })
    expect(faux.lignes.map((l) => [l.statut, l.piece_id])).toEqual([['ignoree', null]])
    expect(alertes).toEqual([expect.stringContaining('validée, mais son mouvement n’est plus à traiter (ignoré ou classé entre-temps) — non rapprochée')])
  })

  it('la fiche : « Associer cette pièce » ne réécrit pas un mouvement ignoré entre-temps', async () => {
    reinitialiser()
    faux.majImmediate = true
    rendre()
    await ouvrir()
    ignoreeAilleurs()
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette pièce' }).click() })
    expect(faux.lignes.map((l) => l.statut)).toEqual(['ignoree'])
    expect(alertes).toEqual(['Le rapprochement n’a pas été enregistré : ce mouvement n’est plus à traiter (ignoré ou classé entre-temps, depuis un autre écran).'])
  })
})

// « IGNORER » ET « TOUJOURS IGNORER » (03/11/2026) : même famille que le describe d'au-dessus. La fiche et la règle jugent le
// mouvement sur le relevé LU ; un autre onglet a pu, entre-temps, le rapprocher d'une pièce. La mise à jour, sans condition de
// statut, le remettait « ignoré » et déliait sa pièce sans un mot. Elle ne vise plus qu'un mouvement encore « à traiter ».
describe('BanqueTab — « Ignorer » et « Toujours ignorer » ne visent qu’un mouvement encore à traiter', () => {
  const alertes: string[] = []
  beforeEach(() => {
    alertes.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
    // La confirmation qui nomme les mouvements déjà importés que la règle ignore (vague du 26/12/2026), acceptée.
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })
  const rapprocheeAilleurs = (id: string) => {
    faux.lignes = faux.lignes.map((l) => (l.id === id ? { ...l, statut: 'rapprochee' as const, piece_id: 'piece-1' } : l))
  }
  const regleInseree = () => faux.insertions.filter((i) => i.table === 'regles_bancaires_ignorees').map((i) => i.valeur)
  // Deux paiements du même tiers, du même sens : la règle « cpam » les reconnaît tous deux, et la fiche ouvre le premier.
  const deuxPrelevements = () => [
    ligneDeTest({ id: 'ligne-1', libelle: 'PRLV CPAM PARTICIPATION', montant: -2 }),
    ligneDeTest({ id: 'ligne-2', libelle: 'PRLV CPAM FRANCHISE', montant: -1, date: '2025-06-04' }),
  ]
  const etat = () => faux.lignes.map((l) => [l.id, l.statut, l.piece_id])

  it('« Ignorer » : rapproché depuis un autre onglet, le mouvement garde son statut et sa pièce, et l’écran le dit', async () => {
    reinitialiser()
    faux.majImmediate = true
    rendre()
    await ouvrir()
    rapprocheeAilleurs('ligne-1')
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne pas comptabiliser' }).click() })
    expect(faux.updatesLignes).toEqual([{ statut: 'ignoree', piece_id: null }])
    expect(etat()).toEqual([['ligne-1', 'rapprochee', 'piece-1']])
    expect(alertes).toEqual(['Le mouvement n’a pas été ignoré : il n’est plus à traiter (ignoré ou classé entre-temps, depuis un autre écran). Rien n’y a été écrit.'])
  })

  it('« Ignorer » : encore à traiter, le mouvement devient ignoré, sans alerte — le garde symétrique', async () => {
    reinitialiser()
    faux.majImmediate = true
    rendre()
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne pas comptabiliser' }).click() })
    expect(etat()).toEqual([['ligne-1', 'ignoree', null]])
    expect(alertes).toEqual([])
  })

  it('« Toujours ignorer » : un mouvement rapproché ailleurs après la lecture garde sa pièce, et l’écran compte ce qui n’est pas parti', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.lignes = deuxPrelevements()
    vi.spyOn(window, 'prompt').mockReturnValue('cpam')
    rendre()
    await ouvrir('PRLV CPAM PARTICIPATION')
    rapprocheeAilleurs('ligne-2')
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' }).click() })
    // La règle d'abord : elle vaut pour les prochains imports même si un mouvement a changé.
    expect(regleInseree()).toEqual([{ dossier_id: 'dossier-de-test', motif: 'cpam' }])
    // La mise à jour vise les DEUX mouvements — celui de la fiche compris, tous deux « à traiter » sur le relevé lu.
    expect(faux.idsMisAJour).toEqual([['ligne-1', 'ligne-2']])
    expect(etat()).toEqual([['ligne-1', 'ignoree', null], ['ligne-2', 'rapprochee', 'piece-1']])
    expect(alertes).toEqual(['La règle est enregistrée, mais 1 mouvement sur 2 n’a pas été ignoré : il n’est plus à traiter (ignoré ou classé entre-temps, depuis un autre écran). Rien n’y a été écrit.'])
  })

  it('« Toujours ignorer » : plusieurs mouvements partis ailleurs, l’alerte s’accorde au pluriel', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.lignes = [...deuxPrelevements(), ligneDeTest({ id: 'ligne-3', libelle: 'PRLV CPAM REGUL', montant: -3, date: '2025-06-05' })]
    vi.spyOn(window, 'prompt').mockReturnValue('cpam')
    rendre()
    await ouvrir('PRLV CPAM PARTICIPATION')
    rapprocheeAilleurs('ligne-2')
    rapprocheeAilleurs('ligne-3')
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' }).click() })
    expect(etat()).toEqual([['ligne-1', 'ignoree', null], ['ligne-2', 'rapprochee', 'piece-1'], ['ligne-3', 'rapprochee', 'piece-1']])
    expect(alertes).toEqual(['La règle est enregistrée, mais 2 mouvements sur 3 n’ont pas été ignorés : ils ne sont plus à traiter (ignorés ou classés entre-temps, depuis un autre écran). Rien n’y a été écrit.'])
  })

  it('« Toujours ignorer » : tous encore à traiter, tous ignorés, sans alerte de compte — le garde symétrique', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.lignes = deuxPrelevements()
    vi.spyOn(window, 'prompt').mockReturnValue('cpam')
    rendre()
    await ouvrir('PRLV CPAM PARTICIPATION')
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' }).click() })
    expect(regleInseree()).toEqual([{ dossier_id: 'dossier-de-test', motif: 'cpam' }])
    expect(etat()).toEqual([['ligne-1', 'ignoree', null], ['ligne-2', 'ignoree', null]])
    expect(alertes).toEqual([])
  })

  it('« Toujours ignorer » : la base qui ne rend pas le nombre écrit le dit — un échec signale, il ne se tait pas', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.compteMuet = true
    faux.lignes = deuxPrelevements()
    vi.spyOn(window, 'prompt').mockReturnValue('cpam')
    rendre()
    await ouvrir('PRLV CPAM PARTICIPATION')
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' }).click() })
    expect(alertes).toEqual(['La règle est enregistrée, mais la base n’a pas rendu le nombre de mouvements ignorés : la relecture montre leur état.'])
  })

  it('« Toujours ignorer » : un refus de la mise à jour est dit avec sa raison, la règle restant enregistrée', async () => {
    reinitialiser()
    faux.erreurMajLigne = 'refus simulé'
    faux.lignes = deuxPrelevements()
    vi.spyOn(window, 'prompt').mockReturnValue('cpam')
    rendre()
    await ouvrir('PRLV CPAM PARTICIPATION')
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' }).click() })
    expect(regleInseree()).toEqual([{ dossier_id: 'dossier-de-test', motif: 'cpam' }])
    expect(alertes).toEqual(['La règle est enregistrée, mais les mouvements déjà importés n\'ont pas pu être ignorés : refus simulé'])
  })
})

// « TOUJOURS IGNORER » (relecture du 31/10/2026) : le motif se juge comme celui d'une règle d'affectation, et une règle
// qui ne retient pas son sens nomme, avant le clic, les mouvements de l'autre sens qu'elle ferait ignorer.
describe('BanqueTab — « Ne jamais comptabiliser ce libellé… »', () => {
  const alertes: string[] = []
  beforeEach(() => {
    alertes.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
  })
  const regleInseree = () => faux.insertions.filter((i) => i.table === 'regles_bancaires_ignorees').map((i) => i.valeur)
  async function toujoursIgnorer(libelle: string) {
    await ouvrir(libelle)
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' }).click() })
  }

  it('propose le mot qui nomme le tiers, et refuse un motif trop commun avant d’écrire', async () => {
    reinitialiser()
    faux.pieces = []
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('PRLV SEPA')
    rendre()
    await toujoursIgnorer('PRLV SEPA FOURNISSEUR')
    expect(prompt.mock.calls[0][1]).toBe('fournisseur')
    expect(alertes).toEqual([expect.stringMatching(/^La règle n’a pas été enregistrée\. Ce motif ne contient que des mots communs aux relevés/)])
    expect(regleInseree()).toEqual([])
  })

  it('un motif qui nomme le tiers s’enregistre sous sa forme normalisée', async () => {
    reinitialiser()
    faux.pieces = []
    vi.spyOn(window, 'prompt').mockReturnValue('  Fournisseur ')
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    rendre()
    await toujoursIgnorer('PRLV SEPA FOURNISSEUR')
    expect(regleInseree()).toEqual([{ dossier_id: 'dossier-de-test', motif: 'fournisseur' }])
    expect(confirmer).not.toHaveBeenCalled()
    expect(faux.updatesLignes).toEqual([{ statut: 'ignoree', piece_id: null }])
  })

  it('née d’un débit, la règle nomme les encaissements qu’elle reconnaît ; refusée, rien ne part', async () => {
    reinitialiser()
    faux.pieces = []
    faux.lignes = [
      ligneDeTest({ id: 'debit', libelle: 'PRLV CPAM PARTICIPATION', montant: -2 }),
      ligneDeTest({ id: 'recette', libelle: 'VIR CPAM DES YVELINES', montant: 120, date: '2025-06-03' }),
    ]
    vi.spyOn(window, 'prompt').mockReturnValue('cpam')
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    rendre()
    await toujoursIgnorer('PRLV CPAM PARTICIPATION')
    expect(confirmer).toHaveBeenCalledTimes(1)
    const question = String(confirmer.mock.calls[0][0])
    expect(question).toMatch(/^Ce motif reconnaît aussi 1 encaissement du relevé :\n03\/06\/2025 — VIR CPAM DES YVELINES — /)
    expect(question).toContain('un encaissement ignoré sort des recettes')
    expect(regleInseree()).toEqual([])
    expect(faux.updatesLignes).toEqual([])
  })

  it('les règles inopérantes se disent dans la liste', async () => {
    reinitialiser()
    faux.reglesIgnorees = [
      { id: 'r1', dossier_id: 'dossier-de-test', motif: 'prlv', sens: null, created_at: '2025-06-01T09:00:00Z' },
      { id: 'r2', dossier_id: 'dossier-de-test', motif: 'macsf', sens: null, created_at: '2025-06-01T09:00:00Z' },
    ]
    rendre()
    expect(await screen.findByText('prlv (inopérante : motif trop commun)')).toBeTruthy()
    expect(screen.getByText('macsf')).toBeTruthy()
  })

  // LE SENS RETENU (REGLES-Q1), le drapeau levé : la règle née d'un débit ne vise que les débits — à sa création, sur les
  // mouvements déjà importés, et à l'import (plus bas) —, et l'onglet le dit.
  const releveCpam = () => [
    ligneDeTest({ id: 'debit', libelle: 'PRLV CPAM PARTICIPATION', montant: -2 }),
    ligneDeTest({ id: 'recette', libelle: 'VIR CPAM DES YVELINES', montant: 120, date: '2025-06-03' }),
    ligneDeTest({ id: 'autre-debit', libelle: 'PRLV CPAM FRANCHISE', montant: -1, date: '2025-06-04' }),
  ]

  it('levé : née d’un débit, la règle retient « decaissement », ne demande rien de l’autre sens, et n’ignore que les débits', async () => {
    reinitialiser()
    drapeauDuSens.leve = true
    faux.pieces = []
    faux.lignes = releveCpam()
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('cpam')
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    rendre()
    await toujoursIgnorer('PRLV CPAM PARTICIPATION')
    expect(String(prompt.mock.calls[0][0])).toContain('tout futur paiement dont le libellé contient un mot commençant ainsi sera automatiquement ignoré ; les encaissements, non.')
    // Rien de l'autre sens à confirmer : la seule question nomme l'autre débit déjà importé que la règle ignore.
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(String(confirmer.mock.calls[0][0])).toMatch(/^Cette règle fait aussi ignorer, tout de suite, 1 autre mouvement déjà importé encore à traiter\. [^\n]*\n04\/06\/2025 — PRLV CPAM FRANCHISE — /)
    expect(regleInseree()).toEqual([{ dossier_id: 'dossier-de-test', motif: 'cpam', sens: 'decaissement' }])
    expect(faux.updatesLignes).toEqual([{ statut: 'ignoree', piece_id: null }])
    expect(faux.idsMisAJour).toEqual([['debit', 'autre-debit']])
    expect(alertes).toEqual([])
  })

  it('levé : née d’un crédit, « encaissement », et seuls les crédits', async () => {
    reinitialiser()
    drapeauDuSens.leve = true
    faux.pieces = []
    faux.lignes = releveCpam()
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('cpam')
    rendre()
    await toujoursIgnorer('VIR CPAM DES YVELINES')
    expect(String(prompt.mock.calls[0][0])).toContain('tout futur encaissement dont le libellé contient')
    expect(regleInseree()).toEqual([{ dossier_id: 'dossier-de-test', motif: 'cpam', sens: 'encaissement' }])
    expect(faux.idsMisAJour).toEqual([['recette']])
  })

  it('baissé : la question, la confirmation de l’autre sens et la ligne d’hier, sans clé `sens`', async () => {
    reinitialiser()
    faux.pieces = []
    faux.lignes = releveCpam()
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('cpam')
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    rendre()
    await toujoursIgnorer('PRLV CPAM PARTICIPATION')
    expect(prompt.mock.calls[0][0]).toBe('Mot-clé stable qui identifie ce type de mouvement récurrent, sans pièce à fournir. Les lignes déjà importées encore à '
      + 'traiter dont le libellé contient un mot commençant ainsi seront ignorées tout de suite, sauf celles qui ont peut-être leur justificatif en face (la confirmation qui suit les nomme), et toute future '
      + 'ligne dont le libellé contient un mot commençant ainsi sera automatiquement ignorée. Un mouvement ignoré ne compte ni au FEC ni dans la 2035.')
    // L'autre sens, puis les mouvements déjà importés que la règle ignore.
    expect(confirmer).toHaveBeenCalledTimes(2)
    expect(regleInseree()).toEqual([{ dossier_id: 'dossier-de-test', motif: 'cpam' }])
    expect(faux.idsMisAJour).toEqual([['debit', 'recette', 'autre-debit']])
  })

  it('levé : un mouvement de zéro euro ne crée pas de règle, et le dit avant de demander le motif', async () => {
    reinitialiser()
    drapeauDuSens.leve = true
    faux.pieces = []
    faux.lignes = [ligneDeTest({ id: 'zero', libelle: 'CPAM REGUL', montant: 0 })]
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('cpam')
    rendre()
    await toujoursIgnorer('CPAM REGUL')
    expect(alertes).toEqual(['La règle n’a pas été enregistrée. Un mouvement de zéro euro n’a pas de sens, et une règle « toujours ignorer » retient le sens du mouvement qui la crée : créez-la depuis un paiement ou un encaissement de ce tiers.'])
    expect(prompt).not.toHaveBeenCalled()
    expect(regleInseree()).toEqual([])
    expect(faux.updatesLignes).toEqual([])
  })

  it('baissé : un mouvement de zéro euro crée sa règle, comme hier', async () => {
    reinitialiser()
    faux.pieces = []
    faux.lignes = [ligneDeTest({ id: 'zero', libelle: 'CPAM REGUL', montant: 0 })]
    vi.spyOn(window, 'prompt').mockReturnValue('cpam')
    rendre()
    await toujoursIgnorer('CPAM REGUL')
    expect(alertes).toEqual([])
    expect(regleInseree()).toEqual([{ dossier_id: 'dossier-de-test', motif: 'cpam' }])
  })

  it('levé : la même règle — même motif, même sens — se dit avant d’écrire', async () => {
    reinitialiser()
    drapeauDuSens.leve = true
    faux.pieces = []
    faux.lignes = releveCpam()
    faux.reglesIgnorees = [{ id: 'r1', dossier_id: 'dossier-de-test', motif: 'cpam', sens: 'decaissement', created_at: '2025-06-01T09:00:00Z' }]
    vi.spyOn(window, 'prompt').mockReturnValue('cpam')
    rendre()
    await toujoursIgnorer('PRLV CPAM PARTICIPATION')
    expect(alertes).toEqual(['La règle n’a pas été enregistrée. La règle « cpam » (paiements) existe déjà.'])
    expect(regleInseree()).toEqual([])
    expect(faux.updatesLignes).toEqual([])
  })

  it('levé : une règle des deux sens du même motif n’empêche pas celle d’un sens — le chemin qui la remplace', async () => {
    reinitialiser()
    drapeauDuSens.leve = true
    faux.pieces = []
    faux.lignes = releveCpam()
    faux.reglesIgnorees = [{ id: 'r1', dossier_id: 'dossier-de-test', motif: 'cpam', sens: null, created_at: '2025-06-01T09:00:00Z' }]
    vi.spyOn(window, 'prompt').mockReturnValue('cpam')
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    rendre()
    await toujoursIgnorer('PRLV CPAM PARTICIPATION')
    expect(alertes).toEqual([])
    expect(regleInseree()).toEqual([{ dossier_id: 'dossier-de-test', motif: 'cpam', sens: 'decaissement' }])
  })

  it('levé : la liste dit le sens de chaque règle — « les deux sens » pour une règle d’avant', async () => {
    reinitialiser()
    drapeauDuSens.leve = true
    faux.reglesIgnorees = [
      { id: 'r1', dossier_id: 'dossier-de-test', motif: 'cpam', sens: 'decaissement', created_at: '2025-06-01T09:00:00Z' },
      { id: 'r2', dossier_id: 'dossier-de-test', motif: 'epargne alpha', sens: 'encaissement', created_at: '2025-06-01T09:00:00Z' },
      { id: 'r3', dossier_id: 'dossier-de-test', motif: 'macsf', sens: null, created_at: '2025-06-01T09:00:00Z' },
      { id: 'r4', dossier_id: 'dossier-de-test', motif: 'prlv', sens: null, created_at: '2025-06-01T09:00:00Z' },
    ]
    rendre()
    expect(await screen.findByText('cpam · paiements')).toBeTruthy()
    expect(screen.getByText('epargne alpha · encaissements')).toBeTruthy()
    expect(screen.getByText('macsf · les deux sens')).toBeTruthy()
    expect(screen.getByText('prlv (inopérante : motif trop commun) · les deux sens')).toBeTruthy()
  })

  it('baissé : la liste d’hier, même quand la règle porte un sens', async () => {
    reinitialiser()
    faux.reglesIgnorees = [{ id: 'r1', dossier_id: 'dossier-de-test', motif: 'cpam', sens: 'decaissement', created_at: '2025-06-01T09:00:00Z' }]
    rendre()
    expect(await screen.findByText('cpam')).toBeTruthy()
    // Le sens de la règle, jamais dit (la section des paiements de l'assurance maladie, ouverte sur ce code NAF de santé, nomme
    // aussi des « paiements » : la recherche vise la seule ligne de la règle).
    expect(screen.queryByText(/^cpam · /)).toBeNull()
  })
})

// L'ALERTE D'IMPORT DIT, RÈGLE PAR RÈGLE, CE QUE « TOUJOURS IGNORER » A FAIT (relecture du 31/10/2026) : une règle ne
// retient pas son sens, et un encaissement ignoré sort des recettes sans que rien ne le montre.
describe('BanqueTab — l’import compte les mouvements ignorés par règle', () => {
  const alertes: string[] = []
  beforeEach(() => {
    alertes.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
  })
  const regle = (motif: string): RegleBancaireIgnoree => ({ id: `r-${motif}`, dossier_id: 'dossier-de-test', motif, sens: null, created_at: '2025-06-01T09:00:00Z' })
  async function importer(csv: string, lignes: number) {
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([csv], 'releve-juin.csv', { type: 'text/csv' })] } }) })
    const bouton = await screen.findByRole('button', { name: new RegExp(`Importer ${lignes} lignes?\\b`) })
    await act(async () => { bouton.click() })
  }

  it('compte les ignorés et les encaissements parmi eux, et dit la règle inopérante', async () => {
    reinitialiser()
    faux.lignes = []
    faux.reglesIgnorees = [regle('dupont'), regle('prlv')]
    rendre()
    await importer('Date;Libellé;Montant\n02/06/2025;PRLV SEPA FOURNISSEUR;-100,00\n05/06/2025;VIR CLIENT DUPONT;250,00\n', 2)
    const lot = faux.insertions.filter((i) => i.table === 'lignes_bancaires').flatMap((i) => i.valeur as unknown as Record<string, unknown>[])
    expect(lot.map((l) => [l.libelle, l.statut])).toEqual([['PRLV SEPA FOURNISSEUR', 'non_rapprochee'], ['VIR CLIENT DUPONT', 'ignoree']])
    expect(alertes).toHaveLength(1)
    expect(alertes[0]).toContain('1 mouvement ignoré par une règle « toujours ignorer » : « dupont » 1 (dont 1 encaissement).')
    expect(alertes[0]).toContain('La règle « prlv » ne fait plus rien ignorer')
  })

  it('sans règle qui reconnaisse quoi que ce soit, l’import ne dit rien de plus — le garde symétrique', async () => {
    reinitialiser()
    faux.lignes = []
    faux.reglesIgnorees = [regle('macsf')]
    rendre()
    await importer('Date;Libellé;Montant\n02/06/2025;PRLV SEPA FOURNISSEUR;-100,00\n', 1)
    expect(faux.insertions.filter((i) => i.table === 'lignes_bancaires')).toHaveLength(1)
    expect(alertes).toEqual([])
  })

  // LE SENS RETENU (REGLES-Q1) : levé, la règle née d'un débit laisse à traiter l'encaissement qu'elle reconnaît, et l'alerte
  // nomme chaque règle avec son sens ; une règle d'avant, des deux sens, dit encore les encaissements qu'elle a fait ignorer.
  const CSV_CPAM = 'Date;Libellé;Montant\n02/06/2025;PRLV CPAM PARTICIPATION;-2,00\n05/06/2025;VIR CPAM DES YVELINES;120,00\n'
  const statutsImportes = () => faux.insertions.filter((i) => i.table === 'lignes_bancaires')
    .flatMap((i) => i.valeur as unknown as Record<string, unknown>[]).map((l) => [l.libelle, l.statut])

  it('levé : la règle née d’un débit n’ignore pas l’encaissement qu’elle reconnaît, et l’alerte dit son sens', async () => {
    reinitialiser()
    drapeauDuSens.leve = true
    faux.lignes = []
    faux.reglesIgnorees = [{ ...regle('cpam'), sens: 'decaissement' }]
    rendre()
    await importer(CSV_CPAM, 2)
    expect(statutsImportes()).toEqual([['PRLV CPAM PARTICIPATION', 'ignoree'], ['VIR CPAM DES YVELINES', 'non_rapprochee']])
    expect(alertes).toHaveLength(1)
    expect(alertes[0]).toContain('1 mouvement ignoré par une règle « toujours ignorer » : « cpam » (paiements) 1.')
    expect(alertes[0]).not.toContain('encaissement ignoré')
  })

  it('levé : une règle d’avant fait ignorer les deux, et l’alerte le dit sous ses mots neufs', async () => {
    reinitialiser()
    drapeauDuSens.leve = true
    faux.lignes = []
    faux.reglesIgnorees = [{ ...regle('cpam'), sens: null }]
    rendre()
    await importer(CSV_CPAM, 2)
    expect(statutsImportes()).toEqual([['PRLV CPAM PARTICIPATION', 'ignoree'], ['VIR CPAM DES YVELINES', 'ignoree']])
    expect(alertes[0]).toContain('« cpam » (les deux sens) 2 (dont 1 encaissement). Une règle des deux sens fait ignorer aussi les encaissements')
  })

  it('baissé : le sens lu ne compte pas — l’import et l’alerte d’hier', async () => {
    reinitialiser()
    faux.lignes = []
    faux.reglesIgnorees = [{ ...regle('cpam'), sens: 'decaissement' }]
    rendre()
    await importer(CSV_CPAM, 2)
    expect(statutsImportes()).toEqual([['PRLV CPAM PARTICIPATION', 'ignoree'], ['VIR CPAM DES YVELINES', 'ignoree']])
    expect(alertes[0]).toContain('2 mouvements ignorés par une règle « toujours ignorer » : « cpam » 2 (dont 1 encaissement).'
      + ' Une règle ne retient pas encore le sens du mouvement')
  })
})

// RELEVE-Q1 (08/11/2026) : la suite des soldes d'un relevé importé au suivant, dite dès l'import — dans l'aperçu, dans l'alerte
// de fin d'import —, et montrée par l'onglet, où mène le point de la Vue d'ensemble. Une alerte seulement : l'import part.
describe('RELEVE-Q1 — la rupture de solde entre deux relevés', () => {
  const alertes: string[] = []
  beforeEach(() => {
    alertes.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
  })
  // Août exporté jusqu'au 15 : son contrôle boucle, il finit à 1 000,00 €.
  const AOUT_AU_15: ControleReleveBancaire = {
    id: 'controle-aout', dossier_id: 'dossier-de-test', compte_bancaire_id: 'cb-essai', source_fichier: 'releve-aout.csv', solde_initial: 1200, solde_final: 1000,
    somme_mouvements: -200, ecart: 0, coherent: true, periode_debut: '2025-08-01', periode_fin: '2025-08-15', created_at: '2025-09-02T10:00:00Z',
  }
  const LIGNE_AOUT = { id: 'aout', date: '2025-08-10', libelle: 'PRLV LOYER', montant: -200, source_fichier: 'releve-aout.csv' }
  // Septembre s'ouvre à 750,00 € : la seconde quinzaine d'août, 250,00 €, manque.
  const CSV_SEPTEMBRE = [
    'Date;Libellé;Montant',
    '01/09/2025;SOLDE CREDITEUR AU 01/09/2025;750,00',
    '12/09/2025;VIR HONORAIRES;50,00',
    '30/09/2025;SOLDE CREDITEUR AU 30/09/2025;800,00',
  ].join('\n')
  // `bouton` : ce que le bouton dit, ce qui entrera (banc du 19/12/2026).
  async function deposer(csv: string, nom: string, bouton = 'Importer 1 ligne') {
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([csv], nom, { type: 'text/csv' })] } }) })
    return screen.findByRole('button', { name: bouton })
  }
  const RUPTURE = /Le relevé du 01\/08\/2025 au 15\/08\/2025 \(« releve-aout\.csv »\) finit à 1\s000,00\s€ ; le relevé du 01\/09\/2025 au 30\/09\/2025 \(« releve-septembre\.csv »\) s'ouvre à 750,00\s€ : un écart de 250,00\s€\./

  it('l’aperçu de septembre dit la rupture avec août, l’import part quand même, et l’alerte la redit', async () => {
    reinitialiser()
    faux.lignes = [ligneDeTest(LIGNE_AOUT)]
    faux.controlesReleves = [AOUT_AU_15]
    rendre()
    const bouton = await deposer(CSV_SEPTEMBRE, 'releve-septembre.csv')
    expect(screen.getByText(RUPTURE)).toBeTruthy()
    expect((bouton as HTMLButtonElement).disabled).toBe(false)
    await act(async () => { bouton.click() })
    expect(faux.insertions.filter((i) => i.table === 'lignes_bancaires')).toHaveLength(1)
    expect(alertes).toEqual([expect.stringMatching(RUPTURE)])
    expect(alertes[0]).toMatch(/^1 ligne importée, 2 lignes de solde écartées\.\n\n⚠ Le relevé du 01\/08\/2025/)
  })

  it('deux relevés qui se suivent : ni l’aperçu ni l’alerte n’en disent rien', async () => {
    reinitialiser()
    // Août entier, cette fois : il finit à 750,00 €, où septembre s'ouvre.
    faux.controlesReleves = [{ ...AOUT_AU_15, periode_fin: '2025-08-31', solde_final: 750, somme_mouvements: -450 }]
    faux.lignes = [ligneDeTest({ ...LIGNE_AOUT, montant: -450 })]
    rendre()
    const bouton = await deposer(CSV_SEPTEMBRE, 'releve-septembre.csv')
    expect(screen.queryByText(/ne se suivent pas|finit à/)).toBeNull()
    await act(async () => { bouton.click() })
    expect(alertes).toEqual([expect.not.stringMatching(/finit à|ne se comparent pas/)])
  })

  it('l’onglet montre la rupture des relevés déjà importés, en « à regarder », chaque période et l’écart nommés', async () => {
    reinitialiser()
    const septembre: ControleReleveBancaire = {
      ...AOUT_AU_15, id: 'controle-septembre', source_fichier: 'releve-septembre.csv', solde_initial: 750, solde_final: 800, somme_mouvements: 50,
      periode_debut: '2025-09-01', periode_fin: '2025-09-30',
    }
    faux.lignes = [ligneDeTest(LIGNE_AOUT), ligneDeTest({ id: 'sept', date: '2025-09-12', libelle: 'VIR HONORAIRES', montant: 50, source_fichier: 'releve-septembre.csv' })]
    faux.controlesReleves = [septembre, AOUT_AU_15]
    rendre()
    const titre = await screen.findByText('Deux relevés ne se suivent pas')
    const carte = titre.closest('.card') as HTMLElement
    expect(within(carte).getByText('à regarder')).toBeTruthy()
    expect(within(carte).getByText(RUPTURE)).toBeTruthy()
  })

  it('les contrôles déjà en base illisibles : l’aperçu le dit, et l’onglet n’affirme aucune rupture', async () => {
    reinitialiser()
    faux.lignes = [ligneDeTest(LIGNE_AOUT)]
    faux.controlesReleves = null
    vi.spyOn(console, 'error').mockImplementation(() => {})
    rendre()
    await deposer(CSV_SEPTEMBRE, 'releve-septembre.csv')
    expect(screen.getByText('Les relevés déjà importés n’ont pas pu être relus : la suite des soldes avec ce relevé n’est pas vérifiée.')).toBeTruthy()
    expect(screen.queryByText(/ne se suivent pas/)).toBeNull()
  })
})

// LE RAPPROCHEMENT PAR COMPTE BANCAIRE ET LE VIREMENT ENTRE COMPTES (lot MCB3, lib/virementsInternes.ts) : drapeau
// `COMPTES_BANCAIRES_PREVUS` joué dans ses deux états. Deux comptes, un débit sur le principal, le crédit du même montant sur
// l'autre deux jours plus tard. Mouvements FICTIFS.
describe('BanqueTab — le virement entre deux comptes du dossier (MCB3)', () => {
  const PRINCIPAL = { id: 'cb-p', libelle: 'Compte principal', principal: true, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: null, clos_le: null }
  const SECOND = { id: 'cb-s', libelle: 'Compte pro bis', principal: false, fin_d_identifiant: null, compte: '512100', compte_propre_depuis: '2026-01-01', ouvert_le: null, clos_le: null }
  const alertes: string[] = []
  function preparer(leve: boolean) {
    reinitialiser()
    alertes.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
    drapeauDesComptes.leve = leve
    faux.comptesBancaires = [PRINCIPAL, SECOND]
    faux.pieces = []
    faux.lignes = [
      ligneDeTest({ id: 'deb', date: '2026-03-12', libelle: 'VIR VERS COMPTE BIS', montant: -1500, compte_bancaire_id: 'cb-p' }),
      ligneDeTest({ id: 'cre', date: '2026-03-14', libelle: 'VIR DE COMPTE PRINCIPAL', montant: 1500, compte_bancaire_id: 'cb-s' }),
    ]
  }
  const ecrits = () => faux.rpcs.filter((r) => r.nom === 'ecrire_mouvement_compte_bilan')

  it('drapeau baissé : ni compte ni virement proposé dans la fiche, comme avant MCB', async () => {
    preparer(false)
    rendre()
    await ouvrir('VIR VERS COMPTE BIS')
    expect(within(volet()).queryByText('Compte bancaire')).toBeNull()
    expect(within(volet()).queryByRole('heading', { name: 'Virement entre comptes proposé' })).toBeNull()
  })

  it('drapeau levé : la fiche dit le compte, propose l’autre moitié, et un double clic écrit les deux au 580000 une fois', async () => {
    preparer(true)
    rendre()
    await ouvrir('VIR VERS COMPTE BIS')
    await waitFor(() => expect(within(volet()).getByText('Compte principal')).toBeTruthy())
    expect(within(volet()).getByRole('heading', { name: 'Virement entre comptes proposé' })).toBeTruthy()
    expect(within(volet()).getByText(/« Compte pro bis »/)).toBeTruthy()
    const bouton = within(volet()).getByRole('button', { name: 'Virement entre comptes avec le mouvement du 14/03/2026' })
    await act(async () => { bouton.click(); bouton.click() })
    await waitFor(() => expect(ecrits()).toHaveLength(2))
    expect(ecrits().map((r) => [r.args.p_ligne_bancaire_id, r.args.p_compte])).toEqual([['deb', '580000'], ['cre', '580000']])
    // Chaque moitié face à la banque de SON compte (MCB5, lib/banqueDuMouvement.ts) : le principal au 512 du rôle, le
    // « Compte pro bis », qui tient le 512100 depuis le 01/01/2026, au sien.
    expect((ecrits()[0].args.p_ecritures as { compte: string; sens: string; montant: number }[])
      .map((l) => [l.compte, l.sens, l.montant]).sort()).toEqual([['512000', 'credit', 1500], ['580000', 'debit', 1500]])
    expect((ecrits()[1].args.p_ecritures as { compte: string; sens: string; montant: number }[])
      .map((l) => [l.compte, l.sens, l.montant]).sort()).toEqual([['512100', 'debit', 1500], ['580000', 'credit', 1500]])
    expect(alertes).toEqual([])
  })

  it('le lot des règles ne prend pas un virement à confirmer ; le drapeau baissé, il le prend comme hier', async () => {
    for (const leve of [false, true]) {
      preparer(leve)
      faux.categories = [categorieDeTest({
        id: 'cat-recettes', code: 'ventes_prestations', libelle: 'Ventes / prestations', ordre: 10, compte_comptable: '706000', poste_2035: 'Recettes',
      })]
      faux.reglesAffectation = [regleDeTest({ motif: 'compte principal' })]
      rendre()
      if (!leve) {
        expect(await screen.findByText('Affectations proposées par vos règles (1)')).toBeTruthy()
      } else {
        expect(await screen.findByText(/1 a en face un mouvement du montant opposé sur un autre compte bancaire/)).toBeTruthy()
        expect(screen.queryByText('Affectations proposées par vos règles (1)')).toBeNull()
      }
      cleanup()
    }
  })

  it('le second refusé : le virement se dit inachevé, et la fiche du second propose de le compléter', async () => {
    preparer(true)
    faux.erreurRpcAuRang = 2
    rendre()
    await ouvrir('VIR VERS COMPTE BIS')
    await waitFor(() => expect(within(volet()).getByText('Compte principal')).toBeTruthy())
    await act(async () => { within(volet()).getByRole('button', { name: 'Virement entre comptes avec le mouvement du 14/03/2026' }).click() })
    await waitFor(() => expect(alertes).toEqual([expect.stringContaining('Le virement entre comptes est inachevé')]))
    await ouvrir('VIR DE COMPTE PRINCIPAL')
    const completer = await waitFor(() => within(volet()).getByRole('button', { name: 'Virement entre comptes avec le mouvement du 12/03/2026' }))
    expect(completer.textContent).toBe('Écrire ce mouvement au 580000')
    await act(async () => { completer.click() })
    await waitFor(() => expect(ecrits().map((r) => r.args.p_ligne_bancaire_id)).toEqual(['deb', 'cre', 'cre']))
  })

  // UN COMPTE CRÉÉ AILLEURS (relecture adverse du 27/11/2026) : le relevé rend un mouvement d'un compte que la lecture des
  // comptes ne rend pas. Sous la banque du rôle (aucun compte lu ne tient son 512), il s'écrivait au 512 du rôle ; il se refuse,
  // et la fiche le dit avant le clic. Puis les comptes se relisent avec le relevé : le compte est connu, la note se tait.
  it('un mouvement d’un compte que la lecture ne rend pas : la fiche le dit avant le clic', async () => {
    preparer(true)
    faux.comptesBancaires = [PRINCIPAL]
    rendre()
    await ouvrir('VIR DE COMPTE PRINCIPAL')
    await waitFor(() => expect(within(volet()).getByText(/n’est pas dans la lecture des comptes du dossier/)).toBeTruthy())
    expect(within(volet()).getByRole('status').textContent).toMatch(/Rechargez la page/)
  })

  it('les comptes se relisent avec le relevé : un compte paru entre la lecture du montage et celle du relevé est connu', async () => {
    preparer(true)
    // Les lectures du montage (celle de l'onglet, celle de la carte d'import) ne rendent que le principal ; le second compte
    // paraît avant que le relevé soit lu (une autre session). Sans la relecture qui suit le relevé, la fiche le refuserait.
    faux.comptesParLecture = [[PRINCIPAL], [PRINCIPAL]]
    faux.comptesBancaires = [PRINCIPAL, SECOND]
    rendre()
    await ouvrir('VIR DE COMPTE PRINCIPAL')
    await waitFor(() => expect(within(volet()).getByText('Compte pro bis')).toBeTruthy())
    expect(within(volet()).queryByText(/n’est pas dans la lecture des comptes du dossier/)).toBeNull()
  })
})

// LE TRI PAR UN CLIC SUR L'EN-TÊTE (demande du cabinet du 16/11/2026, lib/triDesTableaux.ts).
describe('BanqueTab — le tri des mouvements par un clic sur l’en-tête', () => {
  const LIBELLES = ['PRLV ALPHA', 'PRLV BETA', 'PRLV GAMMA']
  const ordre = () => [...document.querySelectorAll('tbody tr.clickable')]
    .map((tr) => LIBELLES.find((l) => tr.textContent!.includes(l)))
    .filter((l): l is string => !!l)
  const enTete = (nom: string) => screen.getByRole('button', { name: new RegExp(`^${nom}`) })
  const poserTrois = () => {
    reinitialiser()
    faux.lignes = [
      ligneDeTest({ id: 'l1', libelle: 'PRLV ALPHA', montant: -300, date: '2025-06-01' }),
      ligneDeTest({ id: 'l2', libelle: 'PRLV BETA', montant: -100, date: '2025-06-03' }),
      ligneDeTest({ id: 'l3', libelle: 'PRLV GAMMA', montant: -200, date: '2025-06-02' }),
    ]
  }

  it('croissant, décroissant, puis l’ordre d’origine, et aria-sort le dit', async () => {
    poserTrois()
    rendre()
    await screen.findAllByText('PRLV ALPHA')
    const origine = ordre()
    await act(async () => { fireEvent.click(enTete('Montant')) })
    expect(ordre()).toEqual(['PRLV ALPHA', 'PRLV GAMMA', 'PRLV BETA'])
    expect(enTete('Montant').closest('th')!.getAttribute('aria-sort')).toBe('ascending')
    await act(async () => { fireEvent.click(enTete('Montant')) })
    expect(ordre()).toEqual(['PRLV BETA', 'PRLV GAMMA', 'PRLV ALPHA'])
    expect(enTete('Montant').closest('th')!.getAttribute('aria-sort')).toBe('descending')
    await act(async () => { fireEvent.click(enTete('Montant')) })
    expect(ordre()).toEqual(origine)
    expect(enTete('Montant').closest('th')!.getAttribute('aria-sort')).toBe('none')
  })

  it('la fiche d’un mouvement suit l’ordre TRIÉ', async () => {
    poserTrois()
    rendre()
    await screen.findAllByText('PRLV ALPHA')
    await act(async () => { fireEvent.click(enTete('Date')) })
    expect(ordre()).toEqual(['PRLV ALPHA', 'PRLV GAMMA', 'PRLV BETA'])
    await ouvrir('PRLV GAMMA')
    expect(within(volet()).getByText('Mouvement 2 sur 3')).toBeTruthy()
    await act(async () => { within(volet()).getByRole('button', { name: 'Mouvement suivant' }).click() })
    expect(within(volet()).getByText('Mouvement 3 sur 3')).toBeTruthy()
    expect(within(volet()).getAllByText('PRLV BETA').length).toBeGreaterThan(0)
  })
})

// EXP58-Q4 : la date de valeur d'un relevé, gardée avec le mouvement sous `DATE_DE_VALEUR_PREVUE`. Le câblage que les modules ne
// voient pas : la colonne reconnue dans le réglage, montrée dans l'aperçu, écrite dans le lot ; le dédoublonnage qui ne la
// regarde pas ; la ligne discrète de la fiche d'un mouvement.
describe('BanqueTab — la date de valeur d’un relevé (EXP58-Q4)', () => {
  const alertes: string[] = []
  beforeEach(() => {
    alertes.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
  })
  const CSV_VALEUR = 'Date;Date de valeur;Libellé;Montant\n02/06/2025;03/06/2025;PRLV SEPA FOURNISSEUR;-100,00\n'
    + '05/06/2025;06/06/2025;VIR CLIENT DUPONT;250,00\n'

  async function deposer() {
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([CSV_VALEUR], 'releve-juin.csv')] } }) })
    // Le prélèvement du 02/06 est déjà au relevé : une seule ligne entrera, et le bouton la compte.
    return screen.findByRole('button', { name: 'Importer 1 ligne' })
  }

  it('drapeau baissé : ni réglage, ni colonne dans l’aperçu, ni date_valeur dans le lot — l’import d’hier', async () => {
    reinitialiser()
    rendre()
    const bouton = await deposer()
    expect(document.getElementById('colDateValeur')).toBeNull()
    expect(screen.queryByRole('columnheader', { name: 'Date de valeur' })).toBeNull()
    await act(async () => { bouton.click() })
    const lot = faux.insertions.filter((i) => i.table === 'lignes_bancaires')
    expect(lot).toHaveLength(1)
    expect(lot[0].valeur).toEqual([expect.objectContaining({ libelle: 'VIR CLIENT DUPONT', montant: 250 })])
    expect(lot[0].valeur as unknown as Record<string, unknown>[]).toEqual([expect.not.objectContaining({ date_valeur: expect.anything() })])
    expect(Object.keys((lot[0].valeur as unknown as Record<string, unknown>[])[0])).not.toContain('date_valeur')
  })

  it('drapeau levé : la colonne reconnue, montrée avant le clic, écrite avec le mouvement ; le doublon reconnu sans elle', async () => {
    reinitialiser()
    drapeauDateDeValeur.leve = true
    rendre()
    const bouton = await deposer()
    expect((document.getElementById('colDateValeur') as HTMLSelectElement).value).toBe('1')
    expect(screen.getByRole('columnheader', { name: 'Date de valeur' })).toBeTruthy()
    expect(screen.getByText('Date de valeur gardée sur 2 opérations.')).toBeTruthy()
    await act(async () => { bouton.click() })
    const lot = faux.insertions.filter((i) => i.table === 'lignes_bancaires')
    expect(lot).toHaveLength(1)
    // Le prélèvement du 02/06 est déjà en base (mêmes date, libellé et montant) : il se reconnaît, la date de valeur à part.
    expect(lot[0].valeur).toEqual([expect.objectContaining({ libelle: 'VIR CLIENT DUPONT', montant: 250, date_valeur: '2025-06-06' })])
    expect(alertes).toEqual([expect.stringContaining('1 déjà présente, ignorée')])
  })

  // Les listes de choix des colonnes nomment chaque colonne par son numéro ET son titre lu dans l'en-tête (28/11/2026) : le cabinet
  // ne compte plus les colonnes de l'aperçu. Sans en-tête, le numéro seul — la première ligne est alors une opération.
  it('les colonnes se choisissent sous leur titre d’en-tête ; sans en-tête, sous leur numéro seul', async () => {
    reinitialiser()
    rendre()
    await deposer()
    const options = (id: string) => [...(document.getElementById(id) as HTMLSelectElement).options].map((o) => o.textContent)
    expect(options('colDate')).toEqual(['Colonne 1 — Date', 'Colonne 2 — Date de valeur', 'Colonne 3 — Libellé', 'Colonne 4 — Montant'])
    expect(options('colSolde')).toEqual(['Aucune', 'Colonne 1 — Date', 'Colonne 2 — Date de valeur', 'Colonne 3 — Libellé', 'Colonne 4 — Montant'])
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: 'La première ligne est un en-tête' })) })
    expect(options('colDate')).toEqual(['Colonne 1', 'Colonne 2', 'Colonne 3', 'Colonne 4'])
  })

  it('drapeau levé : « Aucune » ne garde rien, et la colonne du libellé se refuse', async () => {
    reinitialiser()
    drapeauDateDeValeur.leve = true
    rendre()
    const bouton = await deposer()
    const choix = document.getElementById('colDateValeur') as HTMLSelectElement
    await act(async () => { fireEvent.change(choix, { target: { value: '2' } }) })
    expect(screen.getByText(/La colonne 3 est déjà lue comme le libellé/)).toBeTruthy()
    expect(bouton.hasAttribute('disabled')).toBe(true)
    await act(async () => { fireEvent.change(choix, { target: { value: '' } }) })
    expect(screen.queryByRole('columnheader', { name: 'Date de valeur' })).toBeNull()
    await act(async () => { bouton.click() })
    const lot = faux.insertions.filter((i) => i.table === 'lignes_bancaires')
    expect(lot).toHaveLength(1)
    expect(Object.keys((lot[0].valeur as unknown as Record<string, unknown>[])[0])).not.toContain('date_valeur')
  })

  it('la fiche d’un mouvement dit sa date de valeur sous le drapeau, et rien sans lui', async () => {
    reinitialiser()
    faux.lignes = [ligneDeTest({ date_valeur: '2025-06-03' })]
    rendre()
    await ouvrir()
    expect(within(volet()).queryByText(/Date de valeur selon la banque/)).toBeNull()
  })

  it('… levé : une ligne discrète', async () => {
    reinitialiser()
    drapeauDateDeValeur.leve = true
    faux.lignes = [ligneDeTest({ date_valeur: '2025-06-03' })]
    rendre()
    await ouvrir()
    expect(within(volet()).getByText('Date de valeur selon la banque : 03/06/2025')).toBeTruthy()
  })
})

// VUE-Q3 (A) : le bouton d'un point de la Vue d'ensemble ouvre Banque sur le filtre qu'il désigne — la page du dossier garde la
// demande, l'onglet la prend une fois, sans aucune écriture. Données FICTIVES.
describe('BanqueTab — le filtre demandé par un point de la Vue d’ensemble', () => {
  function rendreAvecDemande(dossierDemande: string, pris: () => void) {
    return render(
      <FournisseurPanneauDroit>
        <ContexteDossier annee="toutes" valides={[]}>
          <BanqueTab dossierId="dossier-de-test" modele={TRESORERIE} assujettiTva={false} ventesParLesFactures={false} statutTva="redevable" codeNaf="86.90D"
            filtreDemande={{ dossierId: dossierDemande, filtre: 'rapprochee' }} onFiltreDemandePris={pris} />
        </ContexteDossier>
        <EmplacementPanneauDroit />
      </FournisseurPanneauDroit>,
    )
  }

  it('s’ouvre sur « Rapprochés », rend la demande, et n’écrit rien', async () => {
    reinitialiser()
    faux.lignes = [ligneDeTest({ statut: 'rapprochee', piece_id: null, cotisation_id: null })]
    const pris = vi.fn()
    rendreAvecDemande('dossier-de-test', pris)
    // Sans un clic sur « Rapprochés » : le mouvement rapproché se montre d'emblée.
    await screen.findByText('Rapproché sans justificatif')
    expect(pris).toHaveBeenCalled()
    expect(faux.updatesLignes).toHaveLength(0)
  })

  it('une demande d’un autre dossier ne change rien : « Non rapprochés », comme hier', async () => {
    reinitialiser()
    faux.lignes = [ligneDeTest({ statut: 'rapprochee', piece_id: null, cotisation_id: null })]
    const pris = vi.fn()
    rendreAvecDemande('autre-dossier', pris)
    await screen.findByRole('button', { name: 'Rapprochés' })
    await act(async () => { await Promise.resolve() })
    expect(screen.queryByText('Rapproché sans justificatif')).toBeNull()
    expect(pris).not.toHaveBeenCalled()
  })

  // Relecture à l'écran du 02/12/2026 : un point qui cite un crédit classé et un crédit ignoré nomme « Tous ».
  it('« Tous » : les deux statuts se montrent d’emblée', async () => {
    reinitialiser()
    faux.lignes = [
      ligneDeTest({ id: 'l1', statut: 'rapprochee', piece_id: null, cotisation_id: null }),
      ligneDeTest({ id: 'l2', statut: 'ignoree', piece_id: null, cotisation_id: null, libelle: 'VIR FICTIF IGNORE' }),
    ]
    const pris = vi.fn()
    render(
      <FournisseurPanneauDroit>
        <ContexteDossier annee="toutes" valides={[]}>
          <BanqueTab dossierId="dossier-de-test" modele={TRESORERIE} assujettiTva={false} ventesParLesFactures={false} statutTva="redevable" codeNaf="86.90D"
            filtreDemande={{ dossierId: 'dossier-de-test', filtre: 'toutes' }} onFiltreDemandePris={pris} />
        </ContexteDossier>
        <EmplacementPanneauDroit />
      </FournisseurPanneauDroit>,
    )
    await screen.findByText('Rapproché sans justificatif')
    expect(screen.getAllByText('VIR FICTIF IGNORE').length).toBeGreaterThan(0)
    expect(pris).toHaveBeenCalled()
  })
})

// RELECTURE ADVERSE DE L'ÉCRAN (12/12/2026) : un mouvement changé ou supprimé par une autre session pendant que sa fiche est
// ouverte. Un refus de la base le dit, et la fiche se RELIT : restée sur l'état lu, elle offrait les mêmes gestes, que la base
// refusait de nouveau, jusqu'au rechargement de la page.
describe('BanqueTab — la fiche d’un mouvement changé ailleurs se relit après un refus', () => {
  it('« Annuler le rapprochement » refusé (rapproché d’une autre pièce ailleurs) : la fiche montre l’autre pièce', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = [pieceDeTest(), pieceDeTest({ id: 'piece-2', tiers: 'Autre Fournisseur Fictif', nom_fichier: 'autre.pdf' })]
    faux.lignes = [ligneDeTest({ statut: 'rapprochee', piece_id: 'piece-1' })]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'Rapprochés' })).click() })
    await ouvrir()
    faux.lignes = faux.lignes.map((l) => ({ ...l, piece_id: 'piece-2' }))
    await act(async () => { within(volet()).getByRole('button', { name: 'Annuler le rapprochement' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(MOUVEMENT_CHANGE_DEPUIS))
    await waitFor(() => expect(within(volet()).getAllByText(/Autre Fournisseur Fictif/).length).toBeGreaterThan(0))
  })

  it('« Affecter » refusé par la base (ignoré ailleurs) : le refus dit tel quel, la fiche montre le mouvement ignoré', async () => {
    reinitialiser()
    faux.pieces = []
    faux.categories = [categorieDeTest()]
    faux.lignes = [ligneDeTest({ libelle: 'FRAIS TENUE DE COMPTE', montant: -8.5 })]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir('FRAIS TENUE DE COMPTE')
    fireEvent.change(within(volet()).getByLabelText('Catégorie'), { target: { value: 'cat-frais' } })
    faux.lignes = faux.lignes.map((l): LigneBancaire => ({ ...l, statut: 'ignoree' }))
    faux.erreurRpc = 'Ce mouvement n’est plus à traiter.'
    await act(async () => { within(volet()).getByRole('button', { name: 'Affecter' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith('L\'affectation n\'a pas pu être enregistrée : Ce mouvement n’est plus à traiter.'))
    await waitFor(() => expect(within(volet()).getByText('Ignoré')).toBeTruthy())
    expect(within(volet()).queryByRole('button', { name: 'Affecter' })).toBeNull()
  })

  it('deux gestes différents dans le même `act` : un seul part', async () => {
    reinitialiser()
    rendre()
    await ouvrir()
    const associer = within(volet()).getByRole('button', { name: 'Associer cette pièce' })
    const ignorer = within(volet()).getByRole('button', { name: 'Ne pas comptabiliser' })
    await act(async () => { associer.click(); ignorer.click() })
    expect(faux.updatesLignes).toHaveLength(1)
    expect(faux.updatesLignes[0]).toMatchObject({ statut: 'rapprochee' })
  })

  it('un mouvement supprimé ailleurs : la fiche le dit au lieu de disparaître sans un mot', async () => {
    reinitialiser()
    faux.majImmediate = true
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir()
    faux.lignes = []
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne pas comptabiliser' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalled())
    await waitFor(() => expect(within(volet()).getByText(/Ce mouvement n’est plus dans le relevé lu/)).toBeTruthy())
    await act(async () => { within(volet()).getByRole('button', { name: 'Fermer le panneau' }).click() })
    expect(volet().childElementCount).toBe(0)
  })
})

describe('BanqueTab — relecture adverse de l’écran : le lot des règles et le filtre du mois', () => {
  // Le lot des règles attendait-il la fin d'une relecture, comme les deux autres lots ? Non : une règle retirée, son plan
  // restait à l'écran pendant la relecture qui suit le retrait, et « Affecter » l'écrivait selon la règle retirée.
  it('pendant la relecture qui suit le retrait d’une règle, le lot des règles ne part pas', async () => {
    reinitialiser()
    faux.pieces = []
    faux.categories = [categorieDeTest()]
    faux.lignes = [ligneDeTest({ id: 'l-frais', libelle: 'FRAIS TENUE DE COMPTE', montant: -8.5 })]
    faux.reglesAffectation = [regleDeTest({ id: 'regle-2', motif: 'frais', sens: 'decaissement', categorie_id: 'cat-frais' })]
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    rendre()
    const retirer = await screen.findByRole('button', { name: 'Retirer la règle « frais »' })
    const affecter = screen.getByRole('button', { name: 'Affecter ce mouvement' })
    faux.retenirLectureLignes = true
    await act(async () => { retirer.click() })
    await waitFor(() => expect(faux.resoudreLectureLignes).not.toBeNull())
    await act(async () => { affecter.click() })
    expect(faux.rpcs.filter((r) => r.nom === 'affecter_mouvements_bancaires')).toEqual([])
    expect(affecter.hasAttribute('disabled')).toBe(true)
    await act(async () => { faux.resoudreLectureLignes?.() })
  })

  // Le mois choisi disparaissait des boutons quand plus aucun mouvement du statut filtré n'y tombait — le dernier mouvement
  // de juin traité sous « Non rapprochés » — et restait en vigueur, caché : la liste disait « Aucun mouvement bancaire dans ce
  // filtre » sans qu'aucun bouton montre le filtre ni ne permette de le reconnaître.
  it('le mois choisi reste montré, et effaçable, quand plus aucun mouvement du statut n’y tombe', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = []
    faux.lignes = [
      ligneDeTest({ id: 'l-juin', libelle: 'PRLV SEPA JUIN', date: '2025-06-02' }),
      ligneDeTest({ id: 'l-juillet', libelle: 'PRLV SEPA JUILLET', date: '2025-07-02' }),
    ]
    rendre()
    await screen.findAllByText('PRLV SEPA JUILLET')
    await act(async () => { (await screen.findByRole('button', { name: 'Juin' })).click() })
    await ouvrir('PRLV SEPA JUIN')
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne pas comptabiliser' }).click() })
    await waitFor(() => expect(screen.getByText('Aucun mouvement bancaire dans ce filtre.')).toBeTruthy())
    expect(screen.getByRole('button', { name: 'Juin' }).className).toContain('btn-primary')
    await act(async () => { screen.getByRole('button', { name: 'Tous les mois' }).click() })
    expect(screen.getAllByText('PRLV SEPA JUILLET').length).toBeGreaterThan(0)
  })
})

describe('BanqueTab — « Ne jamais comptabiliser ce libellé… » sur un motif qui ne reconnaît pas le mouvement', () => {
  // Le motif tapé à la place du proposé ne reconnaissait pas le mouvement ouvert : la règle s'écrivait, le mouvement restait
  // à traiter, et rien ne le disait — l'opérateur le croyait écarté.
  it('ne crée pas la règle, et le dit', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.pieces = []
    vi.spyOn(window, 'prompt').mockReturnValue('AUTREMOT')
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(expect.stringMatching(/^La règle n’a pas été enregistrée : le motif « autremot » ne reconnaît pas ce mouvement/)))
    expect(faux.insertions.filter((i) => i.table === 'regles_bancaires_ignorees')).toEqual([])
  })
})

// UNE COUPURE PENDANT UN GESTE DU RELEVÉ (relecture adverse du 12/12/2026 : le cabinet rapproche l'année d'un praticien sous un
// réseau qui peut tomber). Une réponse perdue n'est pas un refus : la base a pu écrire. Aucun message ne dit l'échec, ni en
// anglais (« TypeError: Failed to fetch »), et un lot s'arrête au lieu de continuer vers le même réseau absent.
describe('BanqueTab — une connexion coupée pendant un geste du relevé', () => {
  const COUPURE = 'TypeError: Failed to fetch'
  const alertes: string[] = []
  beforeEach(() => {
    alertes.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
  })

  it('« Valider et rapprocher » : coupé au premier mouvement, le lot s’arrête et dit la pièce validée, peut-être rapprochée', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.erreurMajLigne = COUPURE
    faux.pieces = [
      pieceDeTest({ statut: 'a_valider' }),
      pieceDeTest({ id: 'piece-2', tiers: 'Papeterie', nom_fichier: 'papeterie.pdf', montant_ttc: 42, date_piece: '2025-06-20' }),
    ].map((p) => ({ ...p, statut: 'a_valider' as const }))
    faux.lignes = [ligneDeTest(), ligneDeTest({ id: 'ligne-2', libelle: 'CB PAPETERIE', montant: -42, date: '2025-06-21' })]
    rendre()
    const bouton = await screen.findByRole('button', { name: /^Valider et rapprocher/ })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(alertes).toHaveLength(1))
    // Un seul mouvement tenté : le lot ne continue pas vers le second.
    expect(faux.updatesLignes).toHaveLength(1)
    expect(alertes[0]).toMatch(/^0 pièce validée et rapprochée sur 2 avant la coupure\. La connexion à internet s’est coupée avant la réponse : « (Fournisseur|Papeterie) » est validée, et peut-être rapprochée\./)
    expect(alertes[0]).not.toMatch(/TypeError|Failed to fetch/)
  })

  it('« Tout rapprocher » : une réponse perdue ne se dit ni « n’a pas pu être enregistré » ni « les autres ont bien été appliqués »', async () => {
    reinitialiser()
    faux.erreurMajLigne = COUPURE
    rendre()
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(alertes).toHaveLength(1))
    expect(alertes[0]).toBe('0 rapprochement confirmé sur 1. La connexion à internet s’est coupée avant la réponse : 1 rapprochement parti sans réponse '
      + 'est peut-être enregistré ; une pièce ainsi rapprochée attend alors l\'écriture de contrepartie banque, que « Régénérer » (Écritures) remet en place. '
      + 'Relisez la liste une fois le réseau revenu, avant de recommencer.')
    // Et aucune contrepartie écrite sur une issue inconnue.
    expect(faux.insertions.filter((i) => i.table === 'ecritures_brouillon')).toEqual([])
  })

  // RELECTURE ADVERSE DU 12/12/2026 : l'insertion de la règle coupée disait seulement l'issue inconnue. Or la règle a peut-être été
  // écrite, et les mouvements déjà importés qu'elle reconnaît, eux, ne l'ont pas été : le geste ne se refait pas (la même règle se
  // refuse), et rien ne les reprend (une règle ne joue qu'à l'import). L'écran le dit, et dit le remède.
  it('« Toujours ignorer » : l’insertion coupée dit la règle peut-être enregistrée et les mouvements déjà importés non ignorés', async () => {
    reinitialiser()
    faux.coupureInsertionRegleIgnoree = true
    faux.lignes = [
      ligneDeTest({ id: 'ligne-1', libelle: 'PRLV CPAM PARTICIPATION', montant: -2 }),
      ligneDeTest({ id: 'ligne-2', libelle: 'PRLV CPAM FRANCHISE', montant: -1, date: '2025-06-04' }),
    ]
    vi.spyOn(window, 'prompt').mockReturnValue('cpam')
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    rendre()
    await ouvrir('PRLV CPAM PARTICIPATION')
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' }).click() })
    await waitFor(() => expect(alertes).toHaveLength(1))
    expect(alertes[0]).toBe('La connexion à internet s’est coupée avant la réponse : la règle est peut-être enregistrée, mais 2 mouvements '
      + 'déjà importés qu’elle reconnaît n’ont pas été ignorés — s’ils restent à traiter, « Ne pas comptabiliser » les ignore un à un. '
      + 'Relisez la liste une fois le réseau revenu, avant de recommencer.')
    expect(faux.updatesLignes).toEqual([])
  })

  it('« Toujours ignorer » : la mise à jour coupée dit la règle enregistrée et les mouvements peut-être ignorés', async () => {
    reinitialiser()
    faux.erreurMajLigne = COUPURE
    faux.lignes = [
      ligneDeTest({ id: 'ligne-1', libelle: 'PRLV CPAM PARTICIPATION', montant: -2 }),
      ligneDeTest({ id: 'ligne-2', libelle: 'PRLV CPAM FRANCHISE', montant: -1, date: '2025-06-04' }),
    ]
    vi.spyOn(window, 'prompt').mockReturnValue('cpam')
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    rendre()
    await ouvrir('PRLV CPAM PARTICIPATION')
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' }).click() })
    await waitFor(() => expect(alertes).toHaveLength(1))
    expect(alertes[0]).toBe('La connexion à internet s’est coupée avant la réponse : la règle est enregistrée, et 2 mouvements déjà importés sont '
      + 'peut-être ignorés. Relisez la liste une fois le réseau revenu, avant de recommencer.')
  })

  it('« Associer cette pièce » : la contrepartie coupée se dit peut-être créée, jamais « n’a pas pu être créée »', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.erreurInsertionEcritures = COUPURE
    faux.ecritures = [{ id: 'e1', compte: '606100', ligne_bancaire_id: null }]
    rendre(TRESORERIE)
    await ouvrir()
    await act(async () => { within(volet()).getByRole('button', { name: 'Associer cette pièce' }).click() })
    await waitFor(() => expect(alertes).toHaveLength(1))
    expect(alertes[0]).toBe('La connexion à internet s’est coupée avant la réponse : le rapprochement est enregistré, l\'écriture de contrepartie '
      + 'banque peut-être créée. Relisez la liste une fois le réseau revenu, avant de recommencer.')
  })
})

// REL-BQ1-Q3 et Q4 (A), décisions du cabinet du 17/12/2026 (la préparée n° 55) : l'import garde la date du solde d'ouverture que
// le fichier prouve, et la demande au cabinet sinon, avant le clic ; l'onglet dit le relevé qui ne tient plus depuis son import.
// Le drapeau `COUVERTURE_RELUE_PREVUE` dans ses deux états : baissé, l'import et l'onglet d'hier, à l'octet. Données FICTIVES.
describe('REL-BQ1 — la date du solde d’ouverture à l’import, et le relevé qui ne tient plus', () => {
  const alertes: string[] = []
  beforeEach(() => {
    alertes.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
  })
  afterEach(() => { drapeauDeLaCouverture.leve = false })
  const controles = () => faux.upserts.filter((u) => u.table === 'controles_releves_bancaires').map((u) => u.valeur as unknown as Record<string, unknown>)
  // Mars : aucune opération le jour du solde d'ouverture (le 01/03) — le fichier ne prouve rien.
  const CSV_SANS_LE_PREMIER = ['Date;Libellé;Montant', '01/03/2025;SOLDE CREDITEUR AU 01/03/2025;1 000,00', '05/03/2025;CB PHARMACIE;-12,50',
    '31/03/2025;SOLDE CREDITEUR AU 31/03/2025;987,50'].join('\n')
  // Avril : un virement le jour du solde d'ouverture, que le relevé boucle en le comptant — le matin.
  const CSV_AVEC_LE_PREMIER = ['Date;Libellé;Montant', '01/04/2025;SOLDE CREDITEUR AU 01/04/2025;987,50', '01/04/2025;VIR HONORAIRES;20,00',
    '30/04/2025;SOLDE CREDITEUR AU 30/04/2025;1 007,50'].join('\n')
  // `bouton` : ce que le bouton dit, ce qui entrera (banc du 19/12/2026).
  async function deposer(csv: string, nom: string, bouton = 'Importer 1 ligne') {
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([csv], nom, { type: 'text/csv' })] } }) })
    return screen.findByRole('button', { name: bouton })
  }
  const JUIN: ControleReleveBancaire = {
    id: 'controle-juin', dossier_id: 'dossier-de-test', compte_bancaire_id: 'cb-essai', source_fichier: 'releve-juin.csv', solde_initial: 1000,
    solde_final: 950, somme_mouvements: -50, ecart: 0, coherent: true, periode_debut: '2025-06-01', periode_fin: '2025-06-30',
    created_at: '2025-07-02T10:00:00Z', convention_du_solde: 'matin',
  }
  const PHRASE_DE_JUIN = 'Le relevé du 01/06/2025 au 30/06/2025 (« releve-juin.csv ») ne tient plus depuis son import : les mouvements de sa '
    + 'période font 50,00\u00a0€ de moins qu’à l’import.'

  // REL-BQ1-Q6 (A) : février, déjà importé et contrôlé, clos sur le solde d'ouverture de mars — la veille (le matin) ou le jour
  // même (la veille au soir).
  const FEVRIER: ControleReleveBancaire = { ...JUIN, id: 'controle-fevrier', source_fichier: 'releve-fevrier.csv', solde_initial: 1050,
    solde_final: 1000, somme_mouvements: -50, periode_debut: '2025-02-01', periode_fin: '2025-02-28', convention_du_solde: null }
  const FEVRIER_AU_SOIR: ControleReleveBancaire = { ...FEVRIER, id: 'controle-fevrier-soir', source_fichier: 'releve-fevrier-soir.csv',
    periode_debut: '2025-01-31', periode_fin: '2025-03-01' }

  it('baissé : aucune question, le contrôle part sans la colonne, et aucun relevé ne se dit « ne tient plus »', async () => {
    reinitialiser()
    faux.controlesReleves = [FEVRIER, JUIN]
    rendre()
    const bouton = await deposer(CSV_SANS_LE_PREMIER, 'releve-mars.csv')
    expect(screen.queryByText(/Le solde d’ouverture de ce relevé/)).toBeNull()
    expect(screen.queryByText(REFUS_SANS_CONVENTION)).toBeNull()
    expect(screen.queryByText('Un relevé ne tient plus depuis son import')).toBeNull()
    await act(async () => { bouton.click() })
    await waitFor(() => expect(controles()).toHaveLength(1))
    expect('convention_du_solde' in controles()[0]).toBe(false)
  })

  it('levé : le fichier qui ne prouve rien pose la question, sans choix d’emblée, et l’import l’attend avant le clic', async () => {
    reinitialiser()
    drapeauDeLaCouverture.leve = true
    rendre()
    const bouton = await deposer(CSV_SANS_LE_PREMIER, 'releve-mars.csv')
    expect(screen.getByText('Le solde d’ouverture de ce relevé, au 01/03/2025 : celui du matin, ou celui du soir ?')).toBeTruthy()
    const choix = screen.getAllByRole('radio') as HTMLInputElement[]
    expect(choix.map((c) => c.checked)).toEqual([false, false, false])
    expect(screen.getByText(REFUS_SANS_CONVENTION)).toBeTruthy()
    expect((bouton as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { fireEvent.click(screen.getByLabelText(/^Le soir du 01\/03\/2025/)) })
    expect(screen.queryByText(REFUS_SANS_CONVENTION)).toBeNull()
    expect((bouton as HTMLButtonElement).disabled).toBe(false)
    await act(async () => { bouton.click() })
    await waitFor(() => expect(controles()).toHaveLength(1))
    expect(controles()[0]).toMatchObject({ periode_debut: '2025-03-01', coherent: true, convention_du_solde: 'veille_au_soir' })
  })

  it('levé : « je ne sais pas » garde une convention nulle ; le fichier qui la prouve la pose sans rien demander', async () => {
    reinitialiser()
    drapeauDeLaCouverture.leve = true
    rendre()
    let bouton = await deposer(CSV_SANS_LE_PREMIER, 'releve-mars.csv')
    await act(async () => { fireEvent.click(screen.getByLabelText(/^Je ne sais pas/)) })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(controles()).toHaveLength(1))
    expect(controles()[0]).toMatchObject({ convention_du_solde: null })
    bouton = await deposer(CSV_AVEC_LE_PREMIER, 'releve-avril.csv')
    expect(screen.queryByText(/Le solde d’ouverture de ce relevé/)).toBeNull()
    expect((bouton as HTMLButtonElement).disabled).toBe(false)
    await act(async () => { bouton.click() })
    await waitFor(() => expect(controles()).toHaveLength(2))
    expect(controles()[1]).toMatchObject({ periode_debut: '2025-04-01', convention_du_solde: 'matin' })
  })

  it('levé : le relevé précédent du compte, clos la veille sur le solde d’ouverture, prouve le matin — aucune question, la convention gardée (REL-BQ1-Q6 (A))', async () => {
    reinitialiser()
    drapeauDeLaCouverture.leve = true
    faux.controlesReleves = [FEVRIER]
    rendre()
    const bouton = await deposer(CSV_SANS_LE_PREMIER, 'releve-mars.csv')
    expect(screen.queryByText(/Le solde d’ouverture de ce relevé/)).toBeNull()
    expect(screen.queryByText(REFUS_SANS_CONVENTION)).toBeNull()
    expect((bouton as HTMLButtonElement).disabled).toBe(false)
    await act(async () => { bouton.click() })
    await waitFor(() => expect(controles()).toHaveLength(1))
    expect(controles()[0]).toMatchObject({ periode_debut: '2025-03-01', coherent: true, convention_du_solde: 'matin' })
  })

  it('levé : le précédent clos le jour même sur ce solde prouve la veille au soir, gardée', async () => {
    reinitialiser()
    drapeauDeLaCouverture.leve = true
    faux.controlesReleves = [FEVRIER_AU_SOIR]
    rendre()
    const bouton = await deposer(CSV_SANS_LE_PREMIER, 'releve-mars.csv')
    expect(screen.queryByText(/Le solde d’ouverture de ce relevé/)).toBeNull()
    await act(async () => { bouton.click() })
    await waitFor(() => expect(controles()).toHaveLength(1))
    expect(controles()[0]).toMatchObject({ periode_debut: '2025-03-01', convention_du_solde: 'veille_au_soir' })
  })

  it('levé : la question prend le cadre de la charte, sans style en ligne qui défasse la rangée d’un choix au téléphone (banc, 18/12/2026)', async () => {
    reinitialiser()
    drapeauDeLaCouverture.leve = true
    rendre()
    await deposer(CSV_SANS_LE_PREMIER, 'releve-mars.csv')
    const question = screen.getByRole('group', { name: 'Le solde d’ouverture de ce relevé, au 01/03/2025 : celui du matin, ou celui du soir ?' })
    expect(question.className).toBe('field')
    expect(question.hasAttribute('style')).toBe(false)
    expect(within(question).getAllByRole('radio').map((r) => (r.closest('label') as HTMLLabelElement).hasAttribute('style'))).toEqual([false, false, false])
  })

  it('levé : un relevé déjà importé ne pose pas la question — seule la raison qui retient l’import se dit (banc, 18/12/2026)', async () => {
    reinitialiser()
    drapeauDeLaCouverture.leve = true
    faux.lignes = [ligneDeTest({ id: 'deja', date: '2025-03-05', libelle: 'CB PHARMACIE', montant: -12.5 })]
    rendre()
    const bouton = await deposer(CSV_SANS_LE_PREMIER, 'releve-mars-bis.csv', 'Aucune ligne à importer')
    expect(screen.getByText('Ce relevé semble déjà importé (mêmes date, libellé et montant).')).toBeTruthy()
    expect(screen.queryByText(/Le solde d’ouverture de ce relevé/)).toBeNull()
    expect(screen.queryByText(REFUS_SANS_CONVENTION)).toBeNull()
    expect((bouton as HTMLButtonElement).disabled).toBe(true)
  })

  it('levé : un précédent clos la veille sur un autre solde ne prouve rien — la question se pose, l’import l’attend', async () => {
    reinitialiser()
    drapeauDeLaCouverture.leve = true
    faux.controlesReleves = [{ ...FEVRIER, solde_final: 999.99 }]
    rendre()
    const bouton = await deposer(CSV_SANS_LE_PREMIER, 'releve-mars.csv')
    expect(screen.getByText('Le solde d’ouverture de ce relevé, au 01/03/2025 : celui du matin, ou celui du soir ?')).toBeTruthy()
    expect((bouton as HTMLButtonElement).disabled).toBe(true)
  })

  // Relecture adverse du 18/12/2026 (la règle de l'OFX, recopiée) : deux comptes et aucun choisi, l'écran jugeait la convention
  // contre AUCUN relevé et posait la question que l'enchaînement avec le relevé précédent du bon compte aurait prouvée.
  const DEUX_COMPTES = [
    { id: 'cb-essai', libelle: 'Compte principal', principal: true, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: null, clos_le: null },
    { id: 'cb-s', libelle: 'Compte pro bis', principal: false, fin_d_identifiant: null, compte: '512100', compte_propre_depuis: '2026-01-01', ouvert_le: null, clos_le: null },
  ]
  it('levé : tant que le compte du relevé n’est pas choisi, rien ne se juge ni ne se demande ; choisi, le relevé précédent du compte prouve la convention', async () => {
    reinitialiser()
    drapeauDeLaCouverture.leve = true
    drapeauDesComptes.leve = true
    faux.comptesBancaires = DEUX_COMPTES
    faux.controlesReleves = [FEVRIER]
    rendre()
    const bouton = await deposer(CSV_SANS_LE_PREMIER, 'releve-mars.csv')
    expect(screen.getByText(/Ce dossier tient 2 comptes bancaires : choisissez celui/)).toBeTruthy()
    expect(screen.queryByText(/Le solde d’ouverture de ce relevé/)).toBeNull()
    expect(screen.queryByText(REFUS_SANS_CONVENTION)).toBeNull()
    expect((bouton as HTMLButtonElement).disabled).toBe(true)
    const liste = await screen.findByLabelText('Compte bancaire dont ce relevé est l’extrait')
    await act(async () => { fireEvent.change(liste, { target: { value: 'cb-essai' } }) })
    expect(screen.queryByText(/Le solde d’ouverture de ce relevé/)).toBeNull()
    expect((bouton as HTMLButtonElement).disabled).toBe(false)
    await act(async () => { bouton.click() })
    await waitFor(() => expect(controles()).toHaveLength(1))
    expect(controles()[0]).toMatchObject({ compte_bancaire_id: 'cb-essai', periode_debut: '2025-03-01', convention_du_solde: 'matin' })
  })

  it('levé : la réponse donnée pour un compte ne part pas sur l’autre — changer de compte remet la question à zéro', async () => {
    reinitialiser()
    drapeauDeLaCouverture.leve = true
    drapeauDesComptes.leve = true
    faux.comptesBancaires = DEUX_COMPTES
    rendre()
    const bouton = await deposer(CSV_SANS_LE_PREMIER, 'releve-mars.csv')
    const liste = await screen.findByLabelText('Compte bancaire dont ce relevé est l’extrait')
    await act(async () => { fireEvent.change(liste, { target: { value: 'cb-essai' } }) })
    await act(async () => { fireEvent.click(screen.getByLabelText(/^Le soir du 01\/03\/2025/)) })
    expect((bouton as HTMLButtonElement).disabled).toBe(false)
    await act(async () => { fireEvent.change(liste, { target: { value: 'cb-s' } }) })
    expect((screen.getAllByRole('radio') as HTMLInputElement[]).map((c) => c.checked)).toEqual([false, false, false])
    expect(screen.getByText(REFUS_SANS_CONVENTION)).toBeTruthy()
    expect((bouton as HTMLButtonElement).disabled).toBe(true)
  })

  it('levé : un relevé dont un mouvement de sa période a changé depuis son import se dit, avec son écart ; celui qui tient, non', async () => {
    reinitialiser()
    drapeauDeLaCouverture.leve = true
    // Mai, sans mouvement, chaîné au matin avec juin : il tient. Juin a été importé à -50 €, son relevé en porte -100 €.
    const MAI: ControleReleveBancaire = { ...JUIN, id: 'controle-mai', source_fichier: 'releve-mai.csv', solde_initial: 1000, solde_final: 1000,
      somme_mouvements: 0, periode_debut: '2025-05-01', periode_fin: '2025-05-31', convention_du_solde: null }
    faux.controlesReleves = [MAI, JUIN]
    rendre()
    const titre = await screen.findByText('Un relevé ne tient plus depuis son import')
    const carte = titre.closest('.card') as HTMLElement
    // La liste des relevés seule, enfant direct de la carte : le remède (REL-BQ1-Q10, levé le 20/12/2026) monte dans la même carte
    // sa propre liste, après la lecture de ses citations — compter tous les `listitem` de la carte rendait le test dépendant de
    // l'instant où cette lecture revient (un sur trois rouge, le fichier entier joué).
    const listeDesReleves = carte.querySelector(':scope > ul') as HTMLElement
    const lignes = within(listeDesReleves).getAllByRole('listitem').map((li) => li.textContent ?? '')
    expect(lignes.map((l) => l.replace(/[\u00a0\u202f]/g, ' '))).toEqual([PHRASE_DE_JUIN.replace(/[\u00a0\u202f]/g, ' ')])
    // Le nom du fichier ne se détache jamais de ses guillemets en fin de ligne (le banc : ponctuation orpheline à 390 px).
    expect(lignes[0]).toContain('(«\u00a0releve-juin.csv\u00a0»)')
  })
})

// OFX-COUV-Q1 (A), OFXV-Q1 (A) et OFXV-Q3 (B), tranchées le 20/12/2026 (lib/controleDeLOfxParLEnchainement.ts) : un OFX ne donne que son solde de clôture ; son solde
// d'ouverture se tire du relevé précédent du compte, sinon se demande avant le clic. Le drapeau dans ses deux états : baissé, l'import
// d'un OFX d'hier, à l'octet (aucune phrase, aucune question, aucun contrôle). Données FICTIVES.
describe('OFX-COUV-Q1 — le relevé OFX contrôlé par l’enchaînement, ou par le solde d’ouverture saisi', () => {
  const alertes: string[] = []
  beforeEach(() => {
    alertes.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
  })
  afterEach(() => { drapeauDeLOfx.leve = true; drapeauDeLaCouverture.leve = false })
  const controles = () => faux.upserts.filter((u) => u.table === 'controles_releves_bancaires').map((u) => u.valeur as unknown as Record<string, unknown>)
  const lot = () => faux.insertions.filter((i) => i.table === 'lignes_bancaires')
  // Novembre 2026 : deux opérations (-45,20 € et +250,00 €), le solde comptable du 30/11 à 1 204,80 €.
  const OFX = 'OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\nENCODING:USASCII\r\nCHARSET:1252\r\n\r\n'
    + '<OFX><SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS><DTSERVER>20261205<LANGUAGE>FRA</SONRS></SIGNONMSGSRSV1>'
    + '<BANKMSGSRSV1><STMTTRNRS><TRNUID>0<STMTRS><CURDEF>EUR<BANKACCTFROM><BANKID>99999<BRANCHID>00001<ACCTID>00012345678'
    + '<ACCTTYPE>CHECKING</BANKACCTFROM><BANKTRANLIST><DTSTART>20261101<DTEND>20261130'
    + '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103<TRNAMT>-45.20<FITID>F1<NAME>CB PHARMACIE FICTIVE</STMTTRN>'
    + '<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261105<TRNAMT>250.00<FITID>F2<NAME>VIR PATIENT FICTIF</STMTTRN>'
    + '</BANKTRANLIST><LEDGERBAL><BALAMT>1204.80<DTASOF>20261130</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>'
  // Octobre, déjà importé et contrôlé, clos le 31/10 sur 1 000,00 €.
  const OCTOBRE: ControleReleveBancaire = {
    id: 'controle-octobre', dossier_id: 'dossier-de-test', compte_bancaire_id: 'cb-essai', source_fichier: 'releve-octobre.csv',
    solde_initial: 900, solde_final: 1000, somme_mouvements: 100, ecart: 0, coherent: true, periode_debut: '2026-10-01',
    periode_fin: '2026-10-31', created_at: '2026-11-02T10:00:00Z', convention_du_solde: 'matin',
  }
  async function deposer(contenu: string, nom = 'releve-novembre.ofx') {
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([contenu], nom)] } }) })
    return screen.findByRole('button', { name: /Importer 2 lignes/ }) as Promise<HTMLButtonElement>
  }

  it('baissé : l’import d’hier — ni phrase, ni question, ni contrôle gardé', async () => {
    reinitialiser()
    drapeauDeLOfx.leve = false
    drapeauDeLaCouverture.leve = true
    faux.controlesReleves = [OCTOBRE]
    rendre()
    const bouton = await deposer(OFX)
    expect(screen.queryByText(/Le solde d’ouverture de ce relevé/)).toBeNull()
    expect(bouton.disabled).toBe(false)
    await act(async () => { bouton.click() })
    await waitFor(() => expect(lot()).toHaveLength(1))
    expect(controles()).toHaveLength(0)
    expect(alertes.join('\n')).toMatch(/1 ligne de solde reconnue, alors qu’il en faut exactement deux/)
  })

  it('levé : le relevé précédent du compte, clos la veille, donne le solde d’ouverture — dit avant le clic, le contrôle gardé au matin', async () => {
    reinitialiser()
    drapeauDeLOfx.leve = true
    drapeauDeLaCouverture.leve = true
    faux.controlesReleves = [OCTOBRE]
    rendre()
    const bouton = await deposer(OFX)
    expect(screen.getByText(/^Le solde d’ouverture de ce relevé est celui du relevé précédent de ce compte \(« releve-octobre\.csv »\), clos le 31\/10\/2026/)).toBeTruthy()
    expect(screen.queryByRole('group', { name: /Le solde d’ouverture de ce relevé OFX/ })).toBeNull()
    expect(bouton.disabled).toBe(false)
    await act(async () => { bouton.click() })
    await waitFor(() => expect(controles()).toHaveLength(1))
    expect(controles()[0]).toMatchObject({ source_fichier: 'releve-novembre.ofx', solde_initial: 1000, solde_final: 1204.8, somme_mouvements: 204.8,
      ecart: 0, coherent: true, periode_debut: '2026-11-01', periode_fin: '2026-11-30', convention_du_solde: 'matin' })
    expect(alertes.join('\n')).not.toMatch(/sans vérification de son arithmétique/)
  })

  it('levé : sans relevé précédent, la question se pose sans montant ni choix d’emblée, l’import l’attend, et le solde saisi se garde', async () => {
    reinitialiser()
    drapeauDeLOfx.leve = true
    drapeauDeLaCouverture.leve = true
    rendre()
    const bouton = await deposer(OFX)
    const question = screen.getByRole('group', { name: 'Le solde d’ouverture de ce relevé OFX, au matin du 01/11/2026' })
    expect(question.className).toBe('field')
    expect(within(question).getAllByRole('radio').map((r) => (r as HTMLInputElement).checked)).toEqual([false, false])
    expect(within(question).queryByRole('textbox')).toBeNull()
    expect(screen.getByText(REFUS_SANS_OUVERTURE)).toBeTruthy()
    expect(bouton.disabled).toBe(true)
    await act(async () => { fireEvent.click(within(question).getByLabelText(/^Je saisis le solde du matin du 01\/11\/2026/)) })
    expect(screen.getByText(REFUS_OUVERTURE_ILLISIBLE)).toBeTruthy()
    expect(bouton.disabled).toBe(true)
    await act(async () => { fireEvent.change(screen.getByLabelText('Solde au matin du 01/11/2026, en euros'), { target: { value: '1 000,00' } }) })
    expect(screen.queryByText(REFUS_OUVERTURE_ILLISIBLE)).toBeNull()
    expect(bouton.disabled).toBe(false)
    await act(async () => { bouton.click() })
    await waitFor(() => expect(controles()).toHaveLength(1))
    expect(controles()[0]).toMatchObject({ solde_initial: 1000, solde_final: 1204.8, coherent: true, periode_debut: '2026-11-01',
      convention_du_solde: 'matin' })
  })

  // Relecture adverse du 18/12/2026 : le solde saisi était lu sans que l'écran dise ce qu'il donnait — une faute de frappe
  // s'importait en relevé qui ne boucle pas, gardé en base, sans avoir été dite avant le clic.
  it('levé : le solde saisi dit, avant le clic, l’écart qu’il donne', async () => {
    reinitialiser()
    drapeauDeLOfx.leve = true
    drapeauDeLaCouverture.leve = true
    rendre()
    await deposer(OFX)
    const question = screen.getByRole('group', { name: 'Le solde d’ouverture de ce relevé OFX, au matin du 01/11/2026' })
    await act(async () => { fireEvent.click(within(question).getByLabelText(/^Je saisis le solde du matin du 01\/11\/2026/)) })
    await act(async () => { fireEvent.change(screen.getByLabelText('Solde au matin du 01/11/2026, en euros'), { target: { value: '900' } }) })
    expect(screen.getByText(/^Avec le solde saisi \(900,00\s€\) et les opérations du fichier, le relevé donne 1\s104,80\s€/)).toBeTruthy()
    // OFXV-Q3 (B), tranchée le 20/12/2026 : tant que le solde saisi ne fait pas boucler le relevé, l'import est retenu, dit avant le clic.
    const bouton = screen.getByRole('button', { name: /Importer 2 lignes/ }) as HTMLButtonElement
    expect(screen.getByText(/^Avec le solde d’ouverture saisi, le relevé ne boucle pas \(écart de 100,00\s€\) : l’import l’attend\./)).toBeTruthy()
    expect(bouton.disabled).toBe(true)
    await act(async () => { fireEvent.change(screen.getByLabelText('Solde au matin du 01/11/2026, en euros'), { target: { value: '1 000' } }) })
    expect(screen.getByText(/^Avec le solde saisi et les opérations du fichier, le relevé retrouve le solde comptable du 30\/11\/2026/)).toBeTruthy()
    expect(screen.queryByText(/le relevé ne boucle pas \(écart de/)).toBeNull()
    expect(bouton.disabled).toBe(false)
    // « Je n'ai pas ce solde » reste offert, sous un solde qui ne boucle pas : il rend l'import, sans contrôle.
    await act(async () => { fireEvent.change(screen.getByLabelText('Solde au matin du 01/11/2026, en euros'), { target: { value: '900' } }) })
    expect(bouton.disabled).toBe(true)
    await act(async () => { fireEvent.click(screen.getByLabelText(/^Je n’ai pas ce solde : importer le relevé sans contrôle/)) })
    expect(bouton.disabled).toBe(false)
    await act(async () => { bouton.click() })
    await waitFor(() => expect(lot()).toHaveLength(1))
    expect(controles()).toHaveLength(0)
  })

  // OFXV-Q1 (A), tranchée le 20/12/2026 : enchaîné au relevé précédent clos le soir du premier jour du fichier, les opérations de ce
  // jour, déjà comptées par lui, ne s'importent pas — dit avant le clic, absentes du lot, comptées après.
  it('levé : enchaîné « veille au soir », les opérations du jour de jonction ne s’importent pas, dit avant le clic', async () => {
    reinitialiser()
    drapeauDeLaCouverture.leve = true
    // Un relevé CSV d'octobre au 1er novembre au soir, sur 1 000,00 € : la pharmacie du 1er (-45,20 €) y est déjà, sous un autre libellé.
    faux.controlesReleves = [{ ...OCTOBRE, source_fichier: 'releve-au-01-11.csv', periode_fin: '2026-11-01' }]
    const jonction = OFX.replace('<DTPOSTED>20261103', '<DTPOSTED>20261101').replace('<BALAMT>1204.80', '<BALAMT>1250.00')
    rendre()
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([jonction], 'releve-novembre.ofx')] } }) })
    const bouton = await screen.findByRole('button', { name: /Importer 1 ligne/ }) as HTMLButtonElement
    expect(screen.getByText(/^1 opération du fichier datée du 01\/11\/2026 ne s’importe pas : le relevé précédent « releve-au-01-11\.csv », clos le soir de ce jour, la compte déjà/)).toBeTruthy()
    expect(screen.getByText(/clos le 01\/11\/2026 sur 1\s000,00\s€ ; les opérations du fichier datées du 01\/11\/2026 y sont déjà comptées : elles ne se comptent pas une seconde fois, et ne s’importent pas\./)).toBeTruthy()
    expect(bouton.disabled).toBe(false)
    await act(async () => { bouton.click() })
    await waitFor(() => expect(lot()).toHaveLength(1))
    expect((lot()[0].valeur as unknown as { libelle: string }[]).map((l) => l.libelle)).toEqual(['VIR PATIENT FICTIF'])
    await waitFor(() => expect(controles()).toHaveLength(1))
    expect(controles()[0]).toMatchObject({ solde_initial: 1000, solde_final: 1250, coherent: true, convention_du_solde: 'veille_au_soir' })
    expect(alertes.join('\n')).toMatch(/1 opération du jour de jonction, déjà comptée par le relevé précédent, non importée/)
  })

  // Relecture adverse du 18/12/2026 : deux comptes et aucun choisi, l'écran jugeait l'enchaînement contre AUCUN relevé et disait
  // « aucun relevé contrôlé de ce compte ne se termine le 31/10/2026 » d'un compte qu'il ne connaissait pas, en demandant un solde.
  it('levé : tant que le compte du relevé n’est pas choisi, rien ne se juge ni ne se demande ; choisi, le relevé précédent du compte donne l’ouverture', async () => {
    reinitialiser()
    drapeauDeLOfx.leve = true
    drapeauDeLaCouverture.leve = true
    drapeauDesComptes.leve = true
    faux.comptesBancaires = [
      { id: 'cb-essai', libelle: 'Compte principal', principal: true, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: null, clos_le: null },
      { id: 'cb-s', libelle: 'Compte pro bis', principal: false, fin_d_identifiant: null, compte: '512100', compte_propre_depuis: '2026-01-01', ouvert_le: null, clos_le: null },
    ]
    faux.controlesReleves = [OCTOBRE]
    rendre()
    await deposer(OFX)
    expect(screen.getByText(/Ce dossier tient 2 comptes bancaires : choisissez celui/)).toBeTruthy()
    expect(screen.queryByRole('group', { name: /Le solde d’ouverture de ce relevé OFX/ })).toBeNull()
    expect(screen.queryByText(/Aucun relevé contrôlé de ce compte/)).toBeNull()
    const liste = await screen.findByLabelText('Compte bancaire dont ce relevé est l’extrait')
    await act(async () => { fireEvent.change(liste, { target: { value: 'cb-essai' } }) })
    expect(screen.getByText(/^Le solde d’ouverture de ce relevé est celui du relevé précédent de ce compte \(« releve-octobre\.csv »\)/)).toBeTruthy()
    expect(screen.queryByRole('group', { name: /Le solde d’ouverture de ce relevé OFX/ })).toBeNull()
  })

  it('levé : la réponse donnée pour un compte ne part pas sur l’autre — changer de compte remet la question à zéro', async () => {
    reinitialiser()
    drapeauDeLOfx.leve = true
    drapeauDeLaCouverture.leve = true
    drapeauDesComptes.leve = true
    faux.comptesBancaires = [
      { id: 'cb-essai', libelle: 'Compte principal', principal: true, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: null, clos_le: null },
      { id: 'cb-s', libelle: 'Compte pro bis', principal: false, fin_d_identifiant: null, compte: '512100', compte_propre_depuis: '2026-01-01', ouvert_le: null, clos_le: null },
    ]
    rendre()
    const bouton = await deposer(OFX)
    const liste = await screen.findByLabelText('Compte bancaire dont ce relevé est l’extrait')
    await act(async () => { fireEvent.change(liste, { target: { value: 'cb-essai' } }) })
    await act(async () => { fireEvent.click(screen.getByLabelText(/^Je n’ai pas ce solde : importer le relevé sans contrôle/)) })
    expect(bouton.disabled).toBe(false)
    await act(async () => { fireEvent.change(liste, { target: { value: 'cb-s' } }) })
    const question = screen.getByRole('group', { name: 'Le solde d’ouverture de ce relevé OFX, au matin du 01/11/2026' })
    expect(within(question).getAllByRole('radio').map((r) => (r as HTMLInputElement).checked)).toEqual([false, false])
    expect(screen.getByText(REFUS_SANS_OUVERTURE)).toBeTruthy()
    expect(bouton.disabled).toBe(true)
  })

  it('levé : « je n’ai pas ce solde » importe le relevé sans contrôle, comme hier', async () => {
    reinitialiser()
    drapeauDeLOfx.leve = true
    drapeauDeLaCouverture.leve = true
    rendre()
    const bouton = await deposer(OFX)
    await act(async () => { fireEvent.click(screen.getByLabelText(/^Je n’ai pas ce solde : importer le relevé sans contrôle/)) })
    expect(bouton.disabled).toBe(false)
    await act(async () => { bouton.click() })
    await waitFor(() => expect(lot()).toHaveLength(1))
    expect(controles()).toHaveLength(0)
  })

  // IMPORT-FUTUR-Q3 (A), tranchée le 28/12/2026 : la règle d'IMPORT-FUTUR-Q2 (A) pour un OFX. Exporté le 20/12 au solde comptable
  // imprimé au 31/12 (fictif), il se contrôlait jusqu'au 30 ; ramené au jour de l'import, il s'arrête à la veille, dit avant le clic.
  it('levé : un solde comptable daté après aujourd’hui est ramené au jour de l’import, dit avant le clic, le contrôle gardé à la veille', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-12-20T10:00:00Z'))
      reinitialiser()
      drapeauDeLOfx.leve = true
      drapeauDeLaCouverture.leve = true
      faux.controlesReleves = [{ ...OCTOBRE, id: 'controle-novembre', source_fichier: 'releve-novembre.csv', periode_debut: '2026-11-01',
        periode_fin: '2026-11-30', created_at: '2026-12-02T10:00:00Z' }]
      rendre()
      const bouton = await deposer(OFX.replace('<DTSERVER>20261205', '<DTSERVER>20261220')
        .replace('<DTSTART>20261101<DTEND>20261130', '<DTSTART>20261201<DTEND>20261231')
        .replace('<DTPOSTED>20261103', '<DTPOSTED>20261203').replace('<DTPOSTED>20261105', '<DTPOSTED>20261205')
        .replace('<DTASOF>20261130', '<DTASOF>20261231'), 'export-decembre.ofx')
      expect(screen.getByTestId('solde-au-jour-de-l-import').textContent).toBe('Le solde comptable du fichier est daté du 31/12/2026, '
        + 'après aujourd’hui (20/12/2026) : il est tenu pour celui d’aujourd’hui, et le contrôle s’arrête à aujourd’hui au plus tard. '
        + 'Les jours qui suivent attendent le relevé suivant.')
      expect(screen.getByText(/Le solde comptable est celui du 20\/12\/2026 : rien ne dit que la banque avait clos ce jour/)).toBeTruthy()
      await act(async () => { bouton.click() })
      await waitFor(() => expect(controles()).toHaveLength(1))
      expect(controles()[0]).toMatchObject({ solde_initial: 1000, solde_final: 1204.8, coherent: true, periode_debut: '2026-12-01',
        periode_fin: '2026-12-19', convention_du_solde: 'matin' })
    } finally {
      vi.useRealTimers()
    }
  })
})

// OFXJOUR-Q1 (B), tranchée le 25/12/2026 (lib/jourLaisseOuvertDeLOfx.ts) : un OFX téléchargé le dernier jour d'un mois se contrôle
// jusqu'à la veille ; un fichier suivant qui commence le 1er laissait ce jour hors de tout contrôle, sans que rien ne le dise.
// Levé, l'aperçu le dit, deux attentions avant le clic ; baissé, l'aperçu d'hier.
describe('OFXJOUR-Q1 (B) — le jour qu’un OFX laisse ouvert, dit avant le clic', () => {
  afterEach(() => { drapeauDuJourOuvert.leve = true; drapeauDeLaCouverture.leve = false })
  const entete = (serveur: string) => 'OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\nENCODING:USASCII\r\nCHARSET:1252\r\n\r\n'
    + `<OFX><SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS><DTSERVER>${serveur}<LANGUAGE>FRA</SONRS></SIGNONMSGSRSV1>`
    + '<BANKMSGSRSV1><STMTTRNRS><TRNUID>0<STMTRS><CURDEF>EUR<BANKACCTFROM><BANKID>99999<BRANCHID>00001<ACCTID>00012345678'
    + '<ACCTTYPE>CHECKING</BANKACCTFROM><BANKTRANLIST><DTSTART>20261101<DTEND>20261130'
    + '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103<TRNAMT>-45.20<FITID>F1<NAME>CB PHARMACIE FICTIVE</STMTTRN>'
    + '<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261105<TRNAMT>250.00<FITID>F2<NAME>VIR PATIENT FICTIF</STMTTRN>'
    + '</BANKTRANLIST><LEDGERBAL><BALAMT>1204.80<DTASOF>20261130</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>'
  // Novembre téléchargé le 30 au soir : le solde comptable de ce jour, la banque répondant le même jour.
  const TELECHARGE_LE_30 = entete('20261130')
  const TELECHARGE_EN_DECEMBRE = entete('20261205')
  const OCTOBRE: ControleReleveBancaire = {
    id: 'controle-octobre', dossier_id: 'dossier-de-test', compte_bancaire_id: 'cb-essai', source_fichier: 'releve-octobre.ofx',
    solde_initial: 900, solde_final: 1000, somme_mouvements: 100, ecart: 0, coherent: true, periode_debut: '2026-10-01',
    periode_fin: '2026-10-31', created_at: '2026-11-02T10:00:00Z', convention_du_solde: 'matin',
  }
  // Octobre téléchargé le 31 : contrôlé jusqu'au 30, le 31 laissé ouvert.
  const OCTOBRE_OUVERT: ControleReleveBancaire = { ...OCTOBRE, periode_fin: '2026-10-30' }
  async function deposer(contenu: string) {
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([contenu], 'releve-novembre.ofx')] } }) })
    return screen.findByRole('button', { name: /Importer 2 lignes/ }) as Promise<HTMLButtonElement>
  }
  const JOUR_OUVERT = 'Le prochain fichier de ce compte doit commencer le 30/11/2026 : s’il commence plus tard, ce jour ne sera couvert '
    + 'par aucun relevé, et novembre 2026 ne comptera jamais comme couvert.'

  it('baissé : ni l’une ni l’autre attention, l’aperçu d’hier', async () => {
    reinitialiser()
    drapeauDuJourOuvert.leve = false
    drapeauDeLaCouverture.leve = true
    faux.controlesReleves = [OCTOBRE]
    rendre()
    await deposer(TELECHARGE_LE_30)
    expect(document.querySelector('[data-jour-laisse-ouvert]')).toBeNull()
    cleanup()
    reinitialiser()
    drapeauDuJourOuvert.leve = false
    drapeauDeLaCouverture.leve = true
    faux.controlesReleves = [OCTOBRE_OUVERT]
    rendre()
    await deposer(TELECHARGE_EN_DECEMBRE)
    expect(document.querySelector('[data-jours-sans-releve]')).toBeNull()
  })

  it('levé, au premier fichier : le jour laissé ouvert et ce que le fichier suivant doit faire, sans rien retenir', async () => {
    reinitialiser()
    drapeauDuJourOuvert.leve = true
    drapeauDeLaCouverture.leve = true
    faux.controlesReleves = [OCTOBRE]
    rendre()
    const bouton = await deposer(TELECHARGE_LE_30)
    expect(document.querySelector('[data-jour-laisse-ouvert]')?.textContent).toBe(JOUR_OUVERT)
    expect(document.querySelector('[data-jours-sans-releve]')).toBeNull()
    expect(bouton.disabled).toBe(false)
  })

  it('levé, au fichier suivant qui commence après le jour laissé ouvert : ce jour n’est couvert par aucun relevé, une attention', async () => {
    reinitialiser()
    drapeauDuJourOuvert.leve = true
    drapeauDeLaCouverture.leve = true
    faux.controlesReleves = [OCTOBRE_OUVERT]
    rendre()
    const bouton = await deposer(TELECHARGE_EN_DECEMBRE)
    expect(document.querySelector('[data-jours-sans-releve]')?.textContent).toBe('Le 31/10/2026 n’est couvert par aucun relevé contrôlé '
      + 'de ce compte : le relevé précédent s’arrête la veille, et ce fichier commence le lendemain. Retéléchargez le relevé à partir de '
      + 'ce jour (le 31/10/2026) : sinon, octobre 2026 ne comptera jamais comme couvert. L’import de ce fichier reste possible.')
    // Une attention : la question du solde d'ouverture retient seule ; « Je n'ai pas ce solde » rend l'import, l'attention dite.
    await act(async () => { fireEvent.click(screen.getByLabelText(/^Je n’ai pas ce solde : importer le relevé sans contrôle/)) })
    expect(bouton.disabled).toBe(false)
    expect(document.querySelector('[data-jours-sans-releve]')).toBeTruthy()
  })
})

// REL-BQ1-Q10 (A) et REMEDE-Q2 (A), tranchées le 20/12/2026 (lib/remedeDuReleve.ts, RemedeDuReleve.tsx) : dans la carte « Un relevé ne tient plus depuis
// son import », les mouvements que l'import du relevé n'a pas écrits et leur retrait. Le drapeau dans ses deux états : baissé, la
// carte d'hier, sans aucun geste. Données FICTIVES : juin 2025, « EDF » entré une seconde fois par un autre fichier.
describe('REL-BQ1-Q10 — le remède d’un relevé qui ne tient plus', () => {
  afterEach(() => { drapeauDuRemede.leve = true; drapeauDeLaCouverture.leve = false })
  const JUIN: ControleReleveBancaire = {
    id: 'controle-juin', dossier_id: 'dossier-de-test', compte_bancaire_id: 'cb-essai', source_fichier: 'releve-juin.csv', solde_initial: 1000,
    solde_final: 950, somme_mouvements: -50, ecart: 0, coherent: true, periode_debut: '2025-06-01', periode_fin: '2025-06-30',
    created_at: '2025-07-02T10:00:00Z', convention_du_solde: 'matin',
  }
  const DEUX_FOIS = [
    ligneDeTest({ id: 'du-releve', montant: -50, libelle: 'PRLV SEPA EDF', source_fichier: 'releve-juin.csv', created_at: '2025-07-02T10:00:00Z' }),
    ligneDeTest({ id: 'en-trop', montant: -50, libelle: 'EDF', source_fichier: 'export.ofx', created_at: '2025-07-05T09:00:00Z' }),
  ]

  it('baissé : la carte d’hier, sans les mouvements en trop ni aucun geste', async () => {
    reinitialiser()
    drapeauDuRemede.leve = false
    drapeauDeLaCouverture.leve = true
    faux.controlesReleves = [JUIN]
    faux.lignes = DEUX_FOIS
    rendre()
    const carte = (await screen.findByText('Un relevé ne tient plus depuis son import')).closest('.card') as HTMLElement
    expect(within(carte).queryByText('Les mouvements que leur import n’a pas écrits')).toBeNull()
    expect(within(carte).queryByRole('button')).toBeNull()
  })

  it('levé : le mouvement entré une seconde fois se montre avec son jumeau, et son retrait s’offre', async () => {
    reinitialiser()
    drapeauDeLaCouverture.leve = true
    drapeauDuRemede.leve = true
    faux.controlesReleves = [JUIN]
    faux.lignes = DEUX_FOIS
    rendre()
    const carte = (await screen.findByText('Un relevé ne tient plus depuis son import')).closest('.card') as HTMLElement
    expect(await within(carte).findByRole('button', { name: 'Retirer ce mouvement' })).toBeTruthy()
    const liste = within(carte).getByRole('list', { name: 'Mouvements en trop du relevé « releve-juin.csv »' })
    expect(within(liste).getAllByRole('listitem').map((li) => li.textContent?.replace(/[\u00a0\u202f]/g, ' ').split(' : ')[0]))
      .toEqual(['02/06/2025 — EDF — -50,00 €'])
  })

  // Relecture adverse du 18/12/2026 : le remède était démonté par la relecture qui suit le retrait (`loading`), et la phrase qui en
  // dit l'issue partait avec lui — un retrait refusé par la base ne se disait plus.
  it('levé : un retrait que la base refuse se dit encore après la relecture qui le suit', async () => {
    reinitialiser()
    drapeauDeLaCouverture.leve = true
    drapeauDuRemede.leve = true
    faux.controlesReleves = [JUIN]
    faux.lignes = DEUX_FOIS
    faux.retraitDeLigneRefuse = true
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    rendre()
    const carte = (await screen.findByText('Un relevé ne tient plus depuis son import')).closest('.card') as HTMLElement
    const bouton = await within(carte).findByRole('button', { name: 'Retirer ce mouvement' })
    // La relecture qui suit le retrait retenue : l'onglet est « en relecture », comme le navigateur l'est le temps du réseau.
    faux.retenirLectureLignes = true
    await act(async () => { bouton.click() })
    await waitFor(() => expect(faux.resoudreLectureLignes).not.toBeNull())
    expect(faux.retraitsDeLignes).toEqual(['en-trop'])
    // Pendant la relecture : la phrase reste, et aucun geste ne part.
    expect(within(carte).getByRole('status').textContent).toMatch(/^Le mouvement n’a pas été retiré : /)
    expect((within(carte).getByRole('button', { name: 'Retirer ce mouvement' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { faux.resoudreLectureLignes?.() })
    // La relecture revenue, la phrase reste et le geste s'offre de nouveau.
    await waitFor(() => expect((within(carte).getByRole('button', { name: 'Retirer ce mouvement' }) as HTMLButtonElement).disabled).toBe(false))
    expect(within(carte).getByRole('status').textContent).toMatch(/^Le mouvement n’a pas été retiré : /)
  })

  // Relecture adverse du 19/12/2026 (la répétition : un mois en CSV, puis en OFX contrôlé par l'enchaînement) : deux relevés
  // contrôlés qui se recouvrent montraient chacun les mouvements de l'autre, retirables des deux côtés — les deux exemplaires
  // d'une opération s'effaçaient. L'onglet passe les contrôles au remède : la ligne de l'OFX, importé après, ne retire rien du CSV.
  it('levé : deux relevés contrôlés qui se recouvrent — un seul chemin, depuis la ligne du premier importé', async () => {
    reinitialiser()
    drapeauDeLaCouverture.leve = true
    drapeauDuRemede.leve = true
    const OFX: ControleReleveBancaire = { ...JUIN, id: 'controle-ofx', source_fichier: 'export.ofx', created_at: '2025-07-05T09:00:01Z' }
    faux.controlesReleves = [JUIN, OFX]
    faux.lignes = DEUX_FOIS
    rendre()
    const carte = (await screen.findByText('2 relevés ne tiennent plus depuis leur import')).closest('.card') as HTMLElement
    const duCsv = await within(carte).findByRole('list', { name: 'Mouvements en trop du relevé « releve-juin.csv »' })
    expect(await within(duCsv).findByRole('button', { name: 'Retirer ce mouvement' })).toBeTruthy()
    const deLOfx = within(carte).getByRole('list', { name: 'Mouvements en trop du relevé « export.ofx »' })
    expect(within(deLOfx).queryByRole('button')).toBeNull()
    expect(deLOfx.textContent).toMatch(/Il fait partie du relevé contrôlé «\sreleve-juin\.csv\s», importé avant celui-ci/)
  })
})

// LE MODE STRICT DE L'APPLICATION (main.tsx ; enquête du 19/12/2026, un « Chargement… » resté vingt secondes au banc du cabinet
// neuf) : le mode strict monte l'onglet, le démonte et le remonte — deux lectures partent, la première périmée par le démontage
// simulé (lib/derniereLecture.ts). Revenue la DERNIÈRE, elle ne doit ni écrire ni laisser le tableau en « Chargement… » : seule la
// seconde, courante, pose le relevé et sort du chargement.
describe('BanqueTab — le mode strict de l’application', () => {
  it('la lecture du premier montage, périmée, revient la dernière : le tableau sort de « Chargement… » et le reste', async () => {
    reinitialiser()
    faux.retenirLectureLignes = true
    render(
      <StrictMode>
        <FournisseurPanneauDroit>
          <ContexteDossier annee="toutes" valides={[]}>
            <BanqueTab dossierId="dossier-de-test" modele={TRESORERIE} assujettiTva={false} ventesParLesFactures={false} statutTva="redevable" codeNaf="86.90D" />
          </ContexteDossier>
          <EmplacementPanneauDroit />
        </FournisseurPanneauDroit>
      </StrictMode>,
    )
    // La seconde lecture, immédiate, a posé le relevé ; la première attend encore sa réponse.
    await screen.findByText('PRLV SEPA FOURNISSEUR')
    expect(faux.resoudreLectureLignes).not.toBeNull()
    const tableau = screen.getByText('PRLV SEPA FOURNISSEUR').closest('.card') as HTMLElement
    expect(within(tableau).queryByText('Chargement…')).toBeNull()
    // Elle revient, avec un relevé VIDE : périmée, elle n'écrit rien — ni le vide, ni « Chargement… ».
    faux.lignes = []
    await act(async () => { faux.resoudreLectureLignes?.() })
    expect(screen.getByText('PRLV SEPA FOURNISSEUR')).toBeTruthy()
    expect(within(tableau).queryByText('Chargement…')).toBeNull()
  })
})

// LE MÊME MOIS SOUS DEUX FORMATS (lib/jumeauxALImport.ts, `JUMEAUX_A_L_IMPORT_PREVUS`, levé le 20/12/2026). Juin est au relevé, importé en CSV et
// contrôlé (il tient : −900,00 − 12,50 = −912,50) ; le fichier redéposé porte le prélèvement de l'Urssaf sous un NAME d'OFX tronqué
// (un jumeau probable), un paiement d'un AUTRE tiers au jour et au montant d'un mouvement de juin (un jumeau possible), et un
// virement neuf.
describe('BanqueTab — import : les jumeaux d’un mouvement entré sous un autre format', () => {
  const alertes: string[] = []
  const confirmations: string[] = []
  beforeEach(() => {
    alertes.length = 0
    confirmations.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { confirmations.push(String(m)); return true })
  })
  afterEach(() => {
    drapeauDesJumeaux.leve = true
    drapeauDeLaCouverture.leve = false
  })
  const JUIN: ControleReleveBancaire = {
    id: 'controle-juin', dossier_id: 'dossier-de-test', compte_bancaire_id: 'cb-essai', source_fichier: 'releve-juin.csv', solde_initial: 1000,
    solde_final: 87.5, somme_mouvements: -912.5, ecart: 0, coherent: true, periode_debut: '2025-06-01', periode_fin: '2025-06-30',
    created_at: '2025-07-02T10:00:00Z', convention_du_solde: 'matin',
  }
  function enBase() {
    reinitialiser()
    faux.lignes = [
      ligneDeTest({ id: 'urssaf', date: '2025-06-05', libelle: 'PRLV SEPA URSSAF FICTIVE COTISATIONS PROVISIONNELLES', montant: -900, source_fichier: 'releve-juin.csv' }),
      ligneDeTest({ id: 'boulangerie', date: '2025-06-12', libelle: 'CB BOULANGERIE FICTIVE', montant: -12.5, source_fichier: 'releve-juin.csv' }),
    ]
    faux.controlesReleves = [JUIN]
  }
  // Le virement neuf est de juillet : dans les jours de juin, le fichier porte les jours et les montants du relevé contrôlé (il
  // CONCORDE avec lui, relecture adverse du 19/12/2026).
  const CSV = 'Date;Libellé;Montant\n05/06/2025;PRLV SEPA URSSAF FICTIVE COTISAT;-900,00\n12/06/2025;CB PHARMACIE FICTIVE;-12,50\n'
    + '02/07/2025;VIR CLIENT DUPONT;250,00\n'
  // `bouton` : ce que le bouton dit — ce qui entrera, les cases des jumeaux comprises (banc du 19/12/2026).
  async function deposer(contenu: string, bouton: string) {
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([contenu], 'releve-juin-bis.csv', { type: 'text/csv' })] } }) })
    return screen.findByRole('button', { name: bouton })
  }
  const inserees = () => faux.insertions.filter((i) => i.table === 'lignes_bancaires')
    .flatMap((i) => (i.valeur as unknown as { libelle: string }[]).map((l) => l.libelle))

  it('baissé : l’import d’hier — aucun jumeau dit, les trois opérations entrent', async () => {
    enBase()
    drapeauDeLaCouverture.leve = true
    drapeauDesJumeaux.leve = false
    rendre()
    const bouton = await deposer(CSV, 'Importer 3 lignes')
    expect(screen.queryByText(/probablement déjà au relevé/)).toBeNull()
    expect(screen.queryByRole('checkbox', { name: /Importer/ })).toBeNull()
    // Le recouvrement de juin, sous la phrase d'hier : ses mouvements entreraient deux fois.
    expect(screen.getByText(/ses mouvements entreraient deux fois : le dédoublonnage ne reconnaît que les mêmes date, libellé et montant/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(inserees()).toEqual(['PRLV SEPA URSSAF FICTIVE COTISAT', 'CB PHARMACIE FICTIVE', 'VIR CLIENT DUPONT'])
  })

  it('levé : le jumeau probable est dit et décoché, le possible coché ; l’import n’écrit que les deux autres, et le dit', async () => {
    enBase()
    drapeauDeLaCouverture.leve = true
    drapeauDesJumeaux.leve = true
    rendre()
    // Le jumeau probable, décoché, n'entrera pas : le bouton compte les deux autres, comme la phrase.
    const bouton = await deposer(CSV, 'Importer 2 lignes')
    expect(screen.getByText(/^Une opération de ce fichier est probablement déjà au relevé sous un autre libellé/)).toBeTruthy()
    const probable = screen.getByRole('checkbox', { name: /Importer quand même — 05\/06\/2025 — « PRLV SEPA URSSAF FICTIVE COTISAT »/ }) as HTMLInputElement
    const possible = screen.getByRole('checkbox', { name: /^Importer — 12\/06\/2025 — « CB PHARMACIE FICTIVE ».*« CB BOULANGERIE FICTIVE » \(« releve-juin\.csv »\) — libellés différents$/ }) as HTMLInputElement
    expect([probable.checked, possible.checked]).toEqual([false, true])
    // Le recouvrement de juin le dit aussi : la liste sous une case, et ce qui entrerait encore deux fois.
    expect(screen.getByText(/une opération au jour et au montant d’un mouvement déjà au relevé, sous un autre libellé, est listée sous une case/)).toBeTruthy()
    expect(screen.queryByText(/ses mouvements entreraient deux fois/)).toBeNull()
    expect(screen.getByText('Ne s’importeront pas : 1 déjà au relevé sous un autre libellé (non cochée ci-dessus). 2 lignes entreront.')).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(inserees()).toEqual(['CB PHARMACIE FICTIVE', 'VIR CLIENT DUPONT'])
    expect(alertes).toEqual([expect.stringMatching(/^2 lignes importées, 1 opération déjà au relevé sous un autre libellé, non importée\./)])
  })

  it('levé : le cabinet coche le probable et décoche le possible, l’import suit son choix', async () => {
    enBase()
    drapeauDeLaCouverture.leve = true
    drapeauDesJumeaux.leve = true
    rendre()
    const bouton = await deposer(CSV, 'Importer 2 lignes')
    // Le probable coché entre : le bouton suit la case, avant que le possible décoché ne le ramène à deux.
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /^Importer quand même/ })) })
    expect(bouton.textContent).toBe('Importer 3 lignes')
    expect(screen.queryByText(/^Ne s’importeront pas/)).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /^Importer — 12\/06/ })) })
    expect(bouton.textContent).toBe('Importer 2 lignes')
    // Le possible décoché ne s'importe pas : compté avec les jumeaux non cochés, sans « probablement ».
    expect(screen.getByText('Ne s’importeront pas : 1 déjà au relevé sous un autre libellé (non cochée ci-dessus). 2 lignes entreront.')).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(inserees()).toEqual(['PRLV SEPA URSSAF FICTIVE COTISAT', 'VIR CLIENT DUPONT'])
  })

  // jumeaux-import#1 (relecture adverse du 26/12/2026) : le choix du cabinet gardé comme « changé » se retournait quand le compte du
  // relevé changeait. Juin contrôlé sous le compte principal (le prélèvement de l'Urssaf y est un jumeau probable) ; le même
  // prélèvement au relevé du second compte, sans contrôle (un jumeau seulement possible, coché d'emblée).
  it('levé : le compte du relevé changé après une case cochée, la case du jumeau reprend le défaut du nouveau compte', async () => {
    enBase()
    drapeauDeLaCouverture.leve = true
    drapeauDesJumeaux.leve = true
    drapeauDesComptes.leve = true
    const compte = (id: string, libelle: string, principal: boolean) => ({ id, libelle, principal, fin_d_identifiant: null,
      compte: principal ? null : '512100', compte_propre_depuis: principal ? null : '2025-01-01', ouvert_le: null, clos_le: null })
    faux.comptesBancaires = [compte('cb-p', 'Compte principal', true), compte('cb-s', 'Compte pro bis', false)]
    faux.lignes = [
      ...faux.lignes.map((l) => ({ ...l, compte_bancaire_id: 'cb-p' })),
      ligneDeTest({ id: 'urssaf-bis', compte_bancaire_id: 'cb-s', date: '2025-06-05', libelle: 'PRLV SEPA URSSAF FICTIVE COTISATIONS PROVISIONNELLES', montant: -900, source_fichier: 'releve-bis.csv' }),
    ]
    faux.controlesReleves = [{ ...JUIN, compte_bancaire_id: 'cb-p' }]
    rendre()
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([CSV], 'releve-juin-bis.csv', { type: 'text/csv' })] } }) })
    const liste = await screen.findByLabelText('Compte bancaire dont ce relevé est l’extrait')
    await act(async () => { fireEvent.change(liste, { target: { value: 'cb-p' } }) })
    const probable = await screen.findByRole('checkbox', { name: /^Importer quand même — 05\/06\/2025/ }) as HTMLInputElement
    expect(probable.checked).toBe(false)
    await act(async () => { fireEvent.click(probable) })
    expect((screen.getByRole('checkbox', { name: /^Importer quand même — 05\/06\/2025/ }) as HTMLInputElement).checked).toBe(true)
    // Sous le second compte, le même prélèvement n'est qu'un jumeau possible : coché d'emblée, et il le reste.
    await act(async () => { fireEvent.change(liste, { target: { value: 'cb-s' } }) })
    const possible = await screen.findByRole('checkbox', { name: /^Importer — 05\/06\/2025/ }) as HTMLInputElement
    expect(possible.checked).toBe(true)
    // Revenu au principal sans rien cocher sous l'autre, son choix pour ce compte revient : coché.
    await act(async () => { fireEvent.change(liste, { target: { value: 'cb-p' } }) })
    expect((await screen.findByRole('checkbox', { name: /^Importer quand même — 05\/06\/2025/ }) as HTMLInputElement).checked).toBe(true)
    // Décoché sous le second compte, son choix vaut pour lui seul : le principal reprend son défaut.
    await act(async () => { fireEvent.change(liste, { target: { value: 'cb-s' } }) })
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /^Importer — 05\/06\/2025/ })) })
    expect((screen.getByRole('checkbox', { name: /^Importer — 05\/06\/2025/ }) as HTMLInputElement).checked).toBe(false)
    await act(async () => { fireEvent.change(liste, { target: { value: 'cb-p' } }) })
    expect((await screen.findByRole('checkbox', { name: /^Importer quand même — 05\/06\/2025/ }) as HTMLInputElement).checked).toBe(false)
  })

  it('levé : un choix fait sous un compte ne passe pas à un autre où le jumeau est aussi probable', async () => {
    enBase()
    drapeauDeLaCouverture.leve = true
    drapeauDesJumeaux.leve = true
    drapeauDesComptes.leve = true
    const compte = (id: string, libelle: string, principal: boolean) => ({ id, libelle, principal, fin_d_identifiant: null,
      compte: principal ? null : '512100', compte_propre_depuis: principal ? null : '2025-01-01', ouvert_le: null, clos_le: null })
    faux.comptesBancaires = [compte('cb-p', 'Compte principal', true), compte('cb-s', 'Compte pro bis', false)]
    // Juin sous les deux comptes, contrôlé sous chacun : le prélèvement de l'Urssaf y est un jumeau probable des deux côtés.
    faux.lignes = [
      ...faux.lignes.map((l) => ({ ...l, compte_bancaire_id: 'cb-p' })),
      ...faux.lignes.map((l) => ({ ...l, id: `${l.id}-bis`, compte_bancaire_id: 'cb-s', source_fichier: 'releve-bis.csv' })),
    ]
    faux.controlesReleves = [{ ...JUIN, compte_bancaire_id: 'cb-p' },
      { ...JUIN, id: 'controle-juin-bis', compte_bancaire_id: 'cb-s', source_fichier: 'releve-bis.csv' }]
    rendre()
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([CSV], 'releve-juin-bis.csv', { type: 'text/csv' })] } }) })
    const liste = await screen.findByLabelText('Compte bancaire dont ce relevé est l’extrait')
    await act(async () => { fireEvent.change(liste, { target: { value: 'cb-p' } }) })
    await act(async () => { fireEvent.click(await screen.findByRole('checkbox', { name: /^Importer quand même — 05\/06\/2025/ })) })
    expect((screen.getByRole('checkbox', { name: /^Importer quand même — 05\/06\/2025/ }) as HTMLInputElement).checked).toBe(true)
    await act(async () => { fireEvent.change(liste, { target: { value: 'cb-s' } }) })
    expect((await screen.findByRole('checkbox', { name: /^Importer quand même — 05\/06\/2025/ }) as HTMLInputElement).checked).toBe(false)
  })

  it('levé : un fichier dont tout est déjà au relevé se refuse avant le clic, et le dit', async () => {
    enBase()
    drapeauDeLaCouverture.leve = true
    drapeauDesJumeaux.leve = true
    rendre()
    const bouton = await deposer('Date;Libellé;Montant\n05/06/2025;PRLV SEPA URSSAF FICTIVE COTISAT;-900,00\n', 'Aucune ligne à importer')
    expect(screen.getByText('Ce relevé semble déjà importé : 1 opération sous un autre libellé (non cochée ci-dessus). Cochez la case de celles qui n’y sont pas.')).toBeTruthy()
    expect((bouton as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /^Importer quand même/ })) })
    expect((bouton as HTMLButtonElement).disabled).toBe(false)
    expect(bouton.textContent).toBe('Importer 1 ligne')
  })

  it('levé, un fichier qui porte en juin une opération que le relevé contrôlé de juin n’a pas : le jumeau n’est que possible', async () => {
    // Le relevé de juin tient, et ne porte pas ce virement du 20/06 : l'un des deux ne dit pas tout — rien n'est écarté d'office.
    enBase()
    drapeauDeLaCouverture.leve = true
    drapeauDesJumeaux.leve = true
    rendre()
    const bouton = await deposer(CSV.replace('02/07/2025', '20/06/2025'), 'Importer 3 lignes')
    expect(screen.queryByText(/probablement déjà au relevé/)).toBeNull()
    expect((screen.getByRole('checkbox', { name: /^Importer — 05\/06\/2025.*le fichier ne porte pas les mêmes opérations que le relevé contrôlé de ce jour$/ }) as HTMLInputElement).checked).toBe(true)
    await act(async () => { bouton.click() })
    expect(inserees()).toEqual(['PRLV SEPA URSSAF FICTIVE COTISAT', 'CB PHARMACIE FICTIVE', 'VIR CLIENT DUPONT'])
  })

  it('levé, sans relevé contrôlé qui tienne : le jumeau n’est que possible, et s’importe', async () => {
    enBase()
    faux.controlesReleves = []
    drapeauDeLaCouverture.leve = true
    drapeauDesJumeaux.leve = true
    rendre()
    const bouton = await deposer(CSV, 'Importer 3 lignes')
    expect((screen.getByRole('checkbox', { name: /^Importer — 05\/06\/2025.*jour qu’aucun relevé contrôlé ne couvre$/ }) as HTMLInputElement).checked).toBe(true)
    await act(async () => { bouton.click() })
    expect(inserees()).toEqual(['PRLV SEPA URSSAF FICTIVE COTISAT', 'CB PHARMACIE FICTIVE', 'VIR CLIENT DUPONT'])
  })
})

// PATIENT-FEC-Q1 : la contrepartie qu'« Associer » écrit pour une pièce « autre » d'un dossier de santé (le code NAF 86.90D de
// `rendre`) porte « Pièce du JJ/MM/AAAA », le drapeau levé ; baissé, le nom que la pièce porte, comme hier, et aucun compte des
// imports ne part.
describe('BanqueTab — le tiers d’une pièce « autre » d’un dossier de santé', () => {
  const associer = async () => {
    faux.majImmediate = true
    faux.pieces = [pieceDeTest({ type_piece: 'autre', tiers: 'Mme PATIENTE FICTIVE' })]
    faux.ecritures = [{ id: 'e1', compte: '606100' }]
    rendre()
    await ouvrir()
    const bouton = within(volet()).getByRole('button', { name: 'Associer cette pièce' })
    await waitFor(() => expect(bouton.hasAttribute('disabled')).toBe(false))
    await act(async () => { bouton.click() })
    await waitFor(() => expect(within(volet()).getByText('Rapproché avec')).toBeTruthy())
    return faux.insertions.filter((i) => i.table === 'ecritures_brouillon').map((i) => i.valeur.libelle)
  }

  it('baissé : la contrepartie porte le nom de la pièce, et les imports ne se comptent pas', async () => {
    reinitialiser()
    expect(await associer()).toEqual(['Mme PATIENTE FICTIVE'])
    expect(faux.comptesEnTete).toEqual([])
  })

  it('levé, les imports pas encore comptés : les deux lots attendent et le disent, sans « Rechargez la page »', async () => {
    reinitialiser()
    drapeauTiers.leve = true
    faux.comptesEnAttente = true
    faux.pieces = [pieceDeTest({ id: 'piece-1' })]
    rendre()
    const tout = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    expect(tout.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/^Le rapprochement automatique attend : La règle du nom porté par une pièce « autre »/)).toBeTruthy()
    expect(screen.queryByText(/Rapprochement automatique suspendu/)).toBeNull()
    expect(screen.queryByText(/Rechargez/)).toBeNull()
  })

  it('levé, les imports pas encore comptés : la validation en lot attend et le dit', async () => {
    reinitialiser()
    drapeauTiers.leve = true
    faux.comptesEnAttente = true
    faux.pieces = [pieceDeTest({ id: 'piece-1', statut: 'a_valider' })]
    rendre()
    const bouton = await screen.findByRole('button', { name: 'Valider et rapprocher cette pièce' })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/^La validation en lot attend : La règle du nom porté par une pièce « autre »/)).toBeTruthy()
    expect(screen.queryByText(/Validation en lot suspendue/)).toBeNull()
  })

  it('levé : la contrepartie porte « Pièce du 01/06/2025 », les imports comptés d’abord', async () => {
    reinitialiser()
    drapeauTiers.leve = true
    expect(await associer()).toEqual(['Pièce du 01/06/2025'])
    expect([...faux.comptesEnTete].sort()).toEqual(['imports_assurance_maladie', 'imports_factures_assurance_maladie'])
  })
})

// IMPORT-TARDIF-Q1 (A), réponse du cabinet du 25/12/2026 (lib/importDansUnMoisCouvert.ts) : un relevé de février qui porte une
// opération de décembre, décembre contrôlé et cohérent, s'importait sans un mot, et la carte « Un relevé ne tient plus » ne le
// disait qu'après coup. L'aperçu le dit ; l'import se confirme, rien d'écrit sans le oui. Données FICTIVES.
describe('IMPORT-TARDIF-Q1 — une opération dans un mois qu’un relevé contrôlé couvre déjà', () => {
  const confirmations: string[] = []
  let refuserLAvis = true
  beforeEach(() => {
    confirmations.length = 0
    refuserLAvis = true
    vi.spyOn(window, 'alert').mockImplementation(() => {})
    // Le recouvrement (la période du fichier recouvre décembre) se confirme ; l'avis du relevé contrôlé, refusé à la demande.
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => {
      confirmations.push(String(m))
      return !(refuserLAvis && String(m).includes('qu’un relevé contrôlé couvre déjà'))
    })
  })
  afterEach(() => { drapeauDeLaCouverture.leve = false })
  const DECEMBRE: ControleReleveBancaire = {
    id: 'controle-decembre', dossier_id: 'dossier-de-test', compte_bancaire_id: 'cb-essai', source_fichier: 'releve-decembre.csv',
    solde_initial: 1000, solde_final: 1300, somme_mouvements: 300, ecart: 0, coherent: true, periode_debut: '2024-12-01',
    periode_fin: '2024-12-31', created_at: '2025-01-03T10:00:00Z', convention_du_solde: 'matin',
  }
  function enBase() {
    reinitialiser()
    drapeauDeLaCouverture.leve = true
    faux.lignes = [
      ligneDeTest({ id: 'dec-1', date: '2024-12-03', libelle: 'VIR CPAM FICTIVE', montant: 100, source_fichier: 'releve-decembre.csv' }),
      ligneDeTest({ id: 'dec-2', date: '2024-12-20', libelle: 'VIR MUTUELLE FICTIVE', montant: 200, source_fichier: 'releve-decembre.csv' }),
    ]
    faux.controlesReleves = [DECEMBRE]
  }
  async function deposer(contenu: string, bouton: string, nom = 'releve-fevrier.csv') {
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([contenu], nom, { type: 'text/csv' })] } }) })
    return screen.findByRole('button', { name: bouton }) as Promise<HTMLButtonElement>
  }
  const inserees = () => faux.insertions.filter((i) => i.table === 'lignes_bancaires')
    .flatMap((i) => (i.valeur as unknown as { libelle: string }[]).map((l) => l.libelle))
  const avis = () => document.querySelector('[data-dans-un-releve-controle]')?.textContent ?? null
  const FEVRIER_AVEC_DECEMBRE = 'Date;Libellé;Montant\n03/02/2025;PRLV SEPA ORANGE;-40,00\n15/12/2024;CB PHARMACIE FICTIVE;-12,50\n'

  it('l’aperçu nomme l’opération, son mois et le relevé ; refusée, rien ne s’écrit ; confirmée, l’import part', async () => {
    enBase()
    rendre()
    const bouton = await deposer(FEVRIER_AVEC_DECEMBRE, 'Importer 2 lignes')
    expect(avis()).toBe('1 opération de ce fichier tombe dans des jours qu’un relevé contrôlé couvre déjà — « releve-decembre.csv » '
      + '(du 01/12/2024 au 31/12/2024) : 1 opération de décembre 2024. Importée, ce relevé ne tiendra plus : la carte « Un relevé ne '
      + 'tient plus depuis son import » le dira, et ses jours ne compteront plus comme couverts. Une telle opération est le plus '
      + 'souvent déjà au relevé sous une autre date ou un autre libellé : vérifiez avant d’importer.')
    await act(async () => { bouton.click() })
    expect(confirmations.some((c) => /couvre déjà[\s\S]*Importer quand même \?$/.test(c))).toBe(true)
    expect(inserees()).toEqual([])
    refuserLAvis = false
    await act(async () => { bouton.click() })
    await waitFor(() => expect(inserees()).toEqual(['PRLV SEPA ORANGE', 'CB PHARMACIE FICTIVE']))
  })

  it('l’opération de décembre déjà au relevé, que le dédoublonnage écarte : ni avis ni confirmation', async () => {
    enBase()
    rendre()
    const bouton = await deposer('Date;Libellé;Montant\n03/02/2025;PRLV SEPA ORANGE;-40,00\n20/12/2024;VIR MUTUELLE FICTIVE;200,00\n', 'Importer 1 ligne')
    expect(avis()).toBeNull()
    await act(async () => { bouton.click() })
    expect(confirmations.some((c) => c.includes('qu’un relevé contrôlé couvre déjà'))).toBe(false)
    await waitFor(() => expect(inserees()).toEqual(['PRLV SEPA ORANGE']))
  })

  // Relecture adverse du 25/12/2026 (avant fusion) : les contrôles du dossier illisibles, un fichier SANS solde (aucun contrôle à
  // écrire, donc aucun refus du nom) s'importait sans un mot, l'avis tombant du côté ouvert. Il se dit et se confirme.
  it('les contrôles du dossier illisibles, un fichier sans solde : l’avis dit qu’il ne sait pas, et l’import se confirme', async () => {
    enBase()
    faux.controlesReleves = null
    vi.spyOn(console, 'error').mockImplementation(() => {})
    rendre()
    const bouton = await deposer(FEVRIER_AVEC_DECEMBRE, 'Importer 2 lignes')
    expect(avis()).toBe(PHRASE_DES_CONTROLES_NON_LUS)
    await act(async () => { bouton.click() })
    expect(confirmations.some((c) => c.startsWith(PHRASE_DES_CONTROLES_NON_LUS) && c.endsWith('Importer quand même ?'))).toBe(true)
  })

  // import-par-compte#1 (relecture adverse du 26/12/2026) : le relevé du même nom ne s'écarte que si l'import écrit un contrôle qui
  // le remplace. Un fichier sans solde, sous le nom du relevé de décembre, n'écrit aucun contrôle : l'ancien cessait de tenir sans un mot.
  it('un fichier sans solde sous le nom du relevé contrôlé : l’avis le dit, l’ancien contrôle n’étant pas remplacé', async () => {
    enBase()
    rendre()
    const bouton = await deposer('Date;Libellé;Montant\n15/12/2024;CB PHARMACIE FICTIVE;-12,50\n', 'Importer 1 ligne', 'releve-decembre.csv')
    expect(avis()).toMatch(/^1 opération de ce fichier tombe dans des jours qu’un relevé contrôlé couvre déjà — « releve-decembre\.csv » \(du 01\/12\/2024 au 31\/12\/2024\) : 1 opération de décembre 2024\./)
    await act(async () => { bouton.click() })
    expect(confirmations.some((c) => /couvre déjà[\s\S]*Importer quand même \?$/.test(c))).toBe(true)
    expect(inserees()).toEqual([])
  })

  it('le même relevé réimporté avec ses soldes : son contrôle refait remplace l’ancien, rien à dire', async () => {
    enBase()
    rendre()
    const csv = 'Date;Libellé;Montant\n01/12/2024;SOLDE CREDITEUR AU 01/12/2024;1000,00\n03/12/2024;VIR CPAM FICTIVE;100,00\n'
      + '15/12/2024;CB PHARMACIE FICTIVE;-12,50\n20/12/2024;VIR MUTUELLE FICTIVE;200,00\n31/12/2024;SOLDE CREDITEUR AU 31/12/2024;1287,50\n'
    await deposer(csv, 'Importer 1 ligne', 'releve-decembre.csv')
    expect(avis()).toBeNull()
  })

  it('un fichier de février seul : rien à dire', async () => {
    enBase()
    rendre()
    const bouton = await deposer('Date;Libellé;Montant\n03/02/2025;PRLV SEPA ORANGE;-40,00\n10/02/2025;VIR CPAM FICTIVE;60,00\n', 'Importer 2 lignes')
    expect(avis()).toBeNull()
    await act(async () => { bouton.click() })
    expect(confirmations).toEqual([])
    await waitFor(() => expect(inserees()).toEqual(['PRLV SEPA ORANGE', 'VIR CPAM FICTIVE']))
  })
})

// IMPORT-COMPTE-Q1 (A), préparée le 25/12/2026 (lib/retraitDUnImport.ts, la préparée n° 128) : un relevé du compte principal importé
// sous le second compte (le cas 6d de outils/repetition/importsEnBase.mts). Baissé, la carte « Relevés importés » n'est pas montée et
// la phrase de l'import dit le seul remède d'aujourd'hui ; levé, la carte, son retrait, puis le même fichier sous le bon compte.
describe('IMPORT-COMPTE-Q1 — « Relevés importés » et le retrait d’un import sous le mauvais compte', () => {
  afterEach(() => { drapeauDuRetrait.leve = false })
  const CSV = 'Date;Libellé;Montant\n02/06/2025;PRLV SEPA FOURNISSEUR;-100,00\n05/06/2025;VIR CLIENT DUPONT;250,00\n'
  const PRINCIPAL = { id: 'cb-p', libelle: 'Compte principal', principal: true, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: null, clos_le: null }
  const SECOND = { id: 'cb-s', libelle: 'Compte pro bis', principal: false, fin_d_identifiant: null, compte: '512100', compte_propre_depuis: '2026-01-01', ouvert_le: null, clos_le: null }
  const JUIN: ControleReleveBancaire = {
    id: 'k-juin', dossier_id: 'dossier-de-test', compte_bancaire_id: 'cb-s', source_fichier: 'releve-juin.csv', solde_initial: 1000,
    solde_final: 1150, somme_mouvements: 150, ecart: 0, coherent: true, periode_debut: '2025-06-02', periode_fin: '2025-06-05',
    created_at: '2025-07-01T08:00:00Z', convention_du_solde: 'matin',
  }
  function sousLeMauvaisCompte() {
    reinitialiser()
    drapeauDesComptes.leve = true
    faux.comptesBancaires = [PRINCIPAL, SECOND]
    faux.lignes = [
      ligneDeTest({ id: 'l-1', compte_bancaire_id: 'cb-s', source_fichier: 'releve-juin.csv', created_at: '2025-07-01T08:00:00Z' }),
      ligneDeTest({ id: 'l-2', compte_bancaire_id: 'cb-s', date: '2025-06-05', montant: 250, libelle: 'VIR CLIENT DUPONT', source_fichier: 'releve-juin.csv', created_at: '2025-07-01T08:00:00Z' }),
    ]
    faux.controlesReleves = [JUIN]
  }
  async function deposerSousLePrincipal() {
    const champ = document.querySelector('input[type=file][accept^=".csv,text/csv"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([CSV], 'releve-juin.csv')] } }) })
    await screen.findByRole('button', { name: BOUTON_D_IMPORT })
    const liste = await screen.findByLabelText('Compte bancaire dont ce relevé est l’extrait')
    await act(async () => { fireEvent.change(liste, { target: { value: 'cb-p' } }) })
  }

  it('baissé : aucune carte, et la phrase de l’import dit de renommer le fichier', async () => {
    sousLeMauvaisCompte()
    rendre()
    await deposerSousLePrincipal()
    expect(screen.getByText(/Le relevé « releve-juin\.csv » est déjà importé sous le compte « Compte pro bis » : .* renommez le fichier avant de l’importer ; sinon/)).toBeTruthy()
    expect(screen.queryByText('Relevés importés (1)')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Retirer cet import' })).toBeNull()
  })

  it('levé : la carte offre le retrait ; retiré, l’onglet se relit, et le même fichier s’importe sous le bon compte', async () => {
    sousLeMauvaisCompte()
    drapeauDuRetrait.leve = true
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await deposerSousLePrincipal()
    expect(screen.getByText(/retirez d’abord cet import \(carte « Relevés importés », plus bas\), ou renommez le fichier/)).toBeTruthy()
    const bouton = await screen.findByRole('button', { name: 'Retirer cet import' })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(faux.rpcs.filter((r) => r.nom === 'retirer_import_de_releve')).toEqual([{ nom: 'retirer_import_de_releve', args: {
      p_dossier_id: 'dossier-de-test', p_compte_bancaire_id: 'cb-s', p_source_fichier: 'releve-juin.csv', p_controle_id: 'k-juin', p_lot: null,
      p_periode_debut_lue: '2025-06-02', p_periode_fin_lue: '2025-06-05', p_mouvements_lus: 2,
    } }]))
    expect(await screen.findByText(/^Import retiré : « releve-juin\.csv » et 2 mouvements ne sont plus sous le compte « Compte pro bis »/)).toBeTruthy()
    // Relu : plus aucun relevé contrôlé, la carte s'efface, et le nom du fichier est libre sous le principal.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Retirer cet import' })).toBeNull())
    await waitFor(() => expect(screen.queryByText(/est déjà importé sous le compte « Compte pro bis »/)).toBeNull())
    expect(screen.getByRole('button', { name: /Importer 2 lignes/ }).hasAttribute('disabled')).toBe(false)
  })

  it('IMPORT-COMPTE-Q2 (A), levé : le même relevé importé SANS contrôle sous le mauvais compte se retire aussi, puis s’importe sous le bon', async () => {
    sousLeMauvaisCompte()
    faux.controlesReleves = []
    drapeauDuRetrait.leve = true
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre()
    await deposerSousLePrincipal()
    expect(screen.getByText(/Le relevé « releve-juin\.csv » est déjà importé sous le compte « Compte pro bis » : .*retirez d’abord cet import \(carte « Relevés importés », plus bas\)/)).toBeTruthy()
    const bouton = await screen.findByRole('button', { name: 'Retirer cet import' })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(faux.rpcs.filter((r) => r.nom === 'retirer_import_de_releve')).toEqual([{ nom: 'retirer_import_de_releve', args: {
      p_dossier_id: 'dossier-de-test', p_compte_bancaire_id: 'cb-s', p_source_fichier: 'releve-juin.csv', p_controle_id: null,
      p_lot: '2025-07-01T08:00:00Z', p_periode_debut_lue: '2025-06-02', p_periode_fin_lue: '2025-06-05', p_mouvements_lus: 2,
    } }]))
    expect(await screen.findByText(/^Import retiré : « releve-juin\.csv » et 2 mouvements ne sont plus sous le compte « Compte pro bis »/)).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Retirer cet import' })).toBeNull())
    await waitFor(() => expect(screen.queryByText(/est déjà importé sous le compte « Compte pro bis »/)).toBeNull())
    expect(screen.getByRole('button', { name: /Importer 2 lignes/ }).hasAttribute('disabled')).toBe(false)
  })

  // RETRAITIMPORT-Q7 (A) : une banque qui nomme chaque export pareil — deux imports sans soldes du même nom sous le mauvais compte,
  // deux lignes de la carte ; le fichier ne s'importe qu'une fois les deux retirés, et la phrase de l'import dit combien.
  function deuxImportsDuMemeNom() {
    sousLeMauvaisCompte()
    faux.controlesReleves = []
    faux.lignes = [
      ...faux.lignes,
      ligneDeTest({ id: 'l-3', compte_bancaire_id: 'cb-s', date: '2025-07-03', montant: -40, libelle: 'PRLV SEPA TELECOM', source_fichier: 'releve-juin.csv', created_at: '2025-08-01T08:00:00Z' }),
    ]
  }
  it('RETRAITIMPORT-Q7 (A), levé : deux imports tiennent le nom sous l’autre compte, la phrase dit les deux, chacun sur sa ligne de la carte', async () => {
    deuxImportsDuMemeNom()
    drapeauDuRetrait.leve = true
    rendre()
    await deposerSousLePrincipal()
    expect(screen.getByText(/« Compte pro bis » : .*S’il est bien l’extrait de « Compte principal », retirez d’abord les 2 imports qui tiennent ce nom sous ce compte, chacun sur sa ligne de la carte « Relevés importés », plus bas, ou renommez le fichier avant de l’importer ; sinon/)).toBeTruthy()
    expect(await screen.findAllByRole('button', { name: 'Retirer cet import' })).toHaveLength(2)
  })
  it('RETRAITIMPORT-Q7 (A), baissé : les mêmes deux imports, la phrase d’hier, renommer le fichier', async () => {
    deuxImportsDuMemeNom()
    rendre()
    await deposerSousLePrincipal()
    expect(screen.getByText(/Le relevé « releve-juin\.csv » est déjà importé sous le compte « Compte pro bis » : .* renommez le fichier avant de l’importer ; sinon/)).toBeTruthy()
    expect(screen.queryByText(/imports qui tiennent ce nom/)).toBeNull()
  })
})

// LE NOM DU FICHIER D'UN APERÇU (vague du 26/12/2026) : un seul nom servait l'aperçu du CSV et celui du PDF, qui survivent tous
// deux au changement de sous-onglet. Un CSV choisi, puis un PDF, puis retour au CSV : le relevé de janvier partait sous le nom du
// PDF, et le PDF importé ensuite partait sans nom — alors que le nom relie un contrôle à ses mouvements.
describe('BanqueTab — chaque aperçu garde le nom de son fichier', () => {
  const insere = () => faux.insertions.filter((i) => i.table === 'lignes_bancaires').flatMap((i) => i.valeur as unknown as Record<string, unknown>[])
  const controles = () => faux.upserts.filter((u) => u.table === 'controles_releves_bancaires').map((u) => u.valeur)
  const CSV = ['Date;Libellé;Montant', '01/01/2025;SOLDE AU 31/12/2024;1 000,00', '10/01/2025;PRLV SEPA ORANGE;-40,00',
    '31/01/2025;SOLDE AU 31/01/2025;960,00'].join('\n')
  it('un PDF choisi après un CSV : chacun s’importe sous son propre nom', async () => {
    reinitialiser()
    faux.lignes = []
    vi.spyOn(window, 'alert').mockImplementation(() => {})
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    rendre()
    const champCsv = (await waitFor(() => document.querySelector('input[type=file][accept^=".csv,text/csv"]'))) as HTMLInputElement
    await act(async () => { fireEvent.change(champCsv, { target: { files: [new File([CSV], 'releve_2025-01.csv', { type: 'text/csv' })] } }) })
    await screen.findByRole('button', { name: /^Importer 1 ligne$/ })
    faux.lignesPdf = [{ texte: '01/02/2025 SOLDE AU 31/01/2025 960,00', xFin: 0 }, { texte: '12/02/2025 VIR CPAM 120,00', xFin: 0 },
      { texte: '28/02/2025 SOLDE AU 28/02/2025 1 080,00', xFin: 0 }]
    await act(async () => { screen.getByRole('button', { name: 'PDF' }).click() })
    const champPdf = document.querySelector('input[type=file][accept=".pdf,application/pdf"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champPdf, { target: { files: [new File(['%PDF'], 'releve_2025-02.pdf', { type: 'application/pdf' })] } }) })
    await screen.findByRole('button', { name: /Importer 1 ligne\b/ })
    await act(async () => { screen.getByRole('button', { name: 'CSV, OFX, QIF' }).click() })
    await act(async () => { (await screen.findByRole('button', { name: /^Importer 1 ligne$/ })).click() })
    await waitFor(() => expect(insere()).toHaveLength(1))
    expect(insere()[0]).toEqual(expect.objectContaining({ libelle: 'PRLV SEPA ORANGE', source_fichier: 'releve_2025-01.csv' }))
    expect(controles()).toEqual([expect.objectContaining({ source_fichier: 'releve_2025-01.csv' })])
    await act(async () => { screen.getByRole('button', { name: 'PDF' }).click() })
    await act(async () => { (await screen.findByRole('button', { name: /Importer 1 ligne\b/ })).click() })
    await waitFor(() => expect(insere()).toHaveLength(2))
    expect(insere()[1]).toEqual(expect.objectContaining({ libelle: 'VIR CPAM', source_fichier: 'releve_2025-02.pdf' }))
    expect(controles()[1]).toEqual(expect.objectContaining({ source_fichier: 'releve_2025-02.pdf' }))
  })
})

// « TOUT RAPPROCHER » ET LA CONTREPARTIE COUPÉE (vague du 26/12/2026) : la règle « une réponse perdue n'est pas un échec » valait pour
// « Associer » et « Valider et rapprocher », pas pour la phase des contreparties de « Tout rapprocher », qui disait « n'a pas pu être
// créée » une écriture peut-être en base.
describe('BanqueTab — « Tout rapprocher » : la contrepartie coupée', () => {
  const alertes: string[] = []
  beforeEach(() => {
    alertes.length = 0
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
  })
  it('se dit peut-être créée, jamais « n’a pas pu être créée », et l’écran se relit', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.erreurInsertionEcritures = 'TypeError: Failed to fetch'
    faux.ecritures = [{ id: 'e1', compte: '606100', ligne_bancaire_id: null }]
    rendre(TRESORERIE)
    const bouton = await screen.findByRole('button', { name: /Tout rapprocher automatiquement \(1\)/ })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(alertes).toHaveLength(1))
    expect(alertes[0]).not.toMatch(/pas pu être créée/)
    expect(alertes[0]).toBe('La connexion à internet s’est coupée avant la réponse : 1 écriture de contrepartie banque est peut-être créée — '
      + 'sinon « Régénérer » (Écritures) la remet en place ; les rapprochements, eux, sont enregistrés. '
      + 'Relisez la liste une fois le réseau revenu, avant de recommencer.')
  })
})

// « NE JAMAIS COMPTABILISER CE LIBELLÉ… » ET LES MOUVEMENTS DÉJÀ IMPORTÉS (vague du 26/12/2026) : la question ne parlait que des
// futurs, en citant deux assurances que la 2035 déduit, alors que la règle ignore aussitôt les mouvements déjà importés qu'elle
// reconnaît — celui qu'une pièce validée attend compris. La question le dit, et une confirmation les nomme avant d'écrire.
describe('BanqueTab — « Ne jamais comptabiliser ce libellé… » nomme les mouvements déjà importés', () => {
  const regleInseree = () => faux.insertions.filter((i) => i.table === 'regles_bancaires_ignorees').map((i) => i.valeur)
  beforeEach(() => { vi.spyOn(window, 'alert').mockImplementation(() => {}) })
  function releveMacsf() {
    faux.pieces = [pieceDeTest({ id: 'piece-rcp', tiers: 'Assurance RCP', nom_fichier: 'rcp.pdf', montant_ttc: 1240, date_piece: '2025-06-01' })]
    faux.lignes = [
      ligneDeTest({ id: 'petit', libelle: 'PRLV SEPA MACSF-ASSU DOUBLE', montant: -19.72, date: '2025-06-02' }),
      ligneDeTest({ id: 'autre', libelle: 'PRLV SEPA MACSF-ASSU MENSUEL', montant: -19.72, date: '2025-06-05' }),
      ligneDeTest({ id: 'rcp', libelle: 'PRLV SEPA MACSF-ASSU RCP', montant: -1240, date: '2025-06-03' }),
    ]
  }
  it('la question dit l’effet immédiat, sans citer d’assurance en exemple', async () => {
    reinitialiser()
    releveMacsf()
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null)
    rendre()
    await ouvrir('PRLV SEPA MACSF-ASSU DOUBLE')
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' }).click() })
    const question = String(prompt.mock.calls[0][0])
    expect(question).not.toMatch(/MACSF|SWISSLIFE/)
    expect(question).toContain('déjà importées encore à traiter dont le libellé contient un mot commençant ainsi seront ignorées tout de suite')
    expect(question).toContain('Un mouvement ignoré ne compte ni au FEC ni dans la 2035.')
  })
  // REGLEIGNORE-Q2 (A), 27/12/2026 : celui qu'une pièce validée attend reste HORS de la règle, à traiter, compté à part.
  it('la confirmation nomme ceux qu’elle ignorera, et compte à part celui qu’une pièce validée attend ; refusée, rien ne part', async () => {
    reinitialiser()
    releveMacsf()
    vi.spyOn(window, 'prompt').mockReturnValue('macsf')
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    rendre()
    await ouvrir('PRLV SEPA MACSF-ASSU DOUBLE')
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' }).click() })
    expect(confirmer).toHaveBeenCalledTimes(1)
    const question = String(confirmer.mock.calls[0][0])
    expect(question).toMatch(/^Cette règle fait aussi ignorer, tout de suite, 1 autre mouvement déjà importé encore à traiter\. /)
    expect(question).toMatch(/\n05\/06\/2025 — PRLV SEPA MACSF-ASSU MENSUEL — [^\n]*\n\n/)
    expect(question).toMatch(/\n\n1 autre mouvement qu’elle reconnaît a peut-être son justificatif en face — une pièce, une échéance ou une déclaration : il reste hors de la règle, à traiter :\n03\/06\/2025 — PRLV SEPA MACSF-ASSU RCP — [^\n]* : Une pièce du même montant attend un rapprochement\.\n\nCréer la règle \?$/)
    expect(regleInseree()).toEqual([])
    expect(faux.updatesLignes).toEqual([])
  })
  it('acceptée, la règle s’écrit et seuls les deux mouvements sans justificatif en face s’ignorent (REGLEIGNORE-Q2)', async () => {
    reinitialiser()
    releveMacsf()
    faux.majImmediate = true
    vi.spyOn(window, 'prompt').mockReturnValue('macsf')
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    rendre()
    await ouvrir('PRLV SEPA MACSF-ASSU DOUBLE')
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' }).click() })
    await waitFor(() => expect(regleInseree()).toEqual([{ dossier_id: 'dossier-de-test', motif: 'macsf' }]))
    await waitFor(() => expect(faux.idsMisAJour).toEqual([['petit', 'autre']]))
  })
  it('seul celui qu’une pièce attend reconnu : la confirmation le compte à part, et seul le mouvement choisi s’ignore', async () => {
    reinitialiser()
    releveMacsf()
    faux.lignes = faux.lignes.filter((l) => l.id !== 'autre')
    faux.majImmediate = true
    vi.spyOn(window, 'prompt').mockReturnValue('macsf')
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    rendre()
    await ouvrir('PRLV SEPA MACSF-ASSU DOUBLE')
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' }).click() })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(String(confirmer.mock.calls[0][0])).toMatch(/^Cette règle ne fait ignorer tout de suite aucun autre mouvement déjà importé\.\n\n1 autre mouvement qu’elle reconnaît a peut-être son justificatif en face/)
    await waitFor(() => expect(faux.idsMisAJour).toEqual([['petit']]))
  })
  it('le mouvement choisi s’ignore même s’il a une pièce en face : c’est le choix du cabinet', async () => {
    reinitialiser()
    releveMacsf()
    faux.majImmediate = true
    vi.spyOn(window, 'prompt').mockReturnValue('macsf')
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    rendre()
    await ouvrir('PRLV SEPA MACSF-ASSU RCP')
    await act(async () => { within(volet()).getByRole('button', { name: 'Ne jamais comptabiliser ce libellé…' }).click() })
    await waitFor(() => expect(faux.idsMisAJour).toEqual([['petit', 'autre', 'rcp']]))
  })
})

// LE CSV CHOISI LA VEILLE (vague du 26/12/2026) : le jour qui écarte une opération « à venir » se relisait pour le PDF seul (19/12/2026) ;
// l'interprétation d'un CSV ou d'un OFX gardait le jour du choix du fichier, et l'aperçu disait « datée après aujourd'hui (01/01/2027) »
// une opération du jour même.
describe('BanqueTab — le CSV choisi le 31 décembre et importé le 1er janvier', () => {
  const insere = () => faux.insertions.filter((i) => i.table === 'lignes_bancaires').flatMap((i) => i.valeur as unknown as Record<string, unknown>[])
  it('n’écarte plus l’opération du jour, ni à l’aperçu ni à l’import', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-12-31T22:55:00Z'))
      reinitialiser()
      faux.lignes = []
      vi.spyOn(window, 'alert').mockImplementation(() => {})
      rendre()
      const champ = (await waitFor(() => document.querySelector('input[type=file][accept^=".csv,text/csv"]'))) as HTMLInputElement
      const csv = 'Date;Libellé;Montant\n30/12/2026;PRLV SEPA ORANGE;-40,00\n01/01/2027;VIR CPAM;120,00\n'
      await act(async () => { fireEvent.change(champ, { target: { files: [new File([csv], 'releve.csv', { type: 'text/csv' })] } }) })
      await screen.findByRole('button', { name: /^Importer 1 ligne$/ })
      vi.setSystemTime(new Date('2027-01-01T08:00:00Z'))
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
      act(() => { document.dispatchEvent(new Event('visibilitychange')) })
      expect(screen.queryByText(/datée après aujourd’hui/)).toBeNull()
      const bouton = screen.getByRole('button', { name: /^Importer 2 lignes$/ }) as HTMLButtonElement
      await act(async () => { bouton.click() })
      expect(insere().map((l) => l.libelle)).toEqual(['PRLV SEPA ORANGE', 'VIR CPAM'])
    } finally {
      vi.useRealTimers()
    }
  })
})

// LE BILAN DE « VALIDER ET RAPPROCHER » (vague du 26/12/2026) : une pièce validée et rapprochée dont seule l'écriture de banque a été
// refusée se comptait parmi les échecs, et le bilan la retirait des pièces validées et rapprochées.
describe('BanqueTab — « Valider et rapprocher » : une contrepartie refusée', () => {
  it('laisse la pièce comptée validée et rapprochée, son écriture de banque dite à part', async () => {
    reinitialiser()
    faux.majImmediate = true
    faux.erreurInsertionEcritures = 'insertion refusée'
    faux.ecritures = [{ id: 'e1', compte: '606100', ligne_bancaire_id: null }]
    faux.pieces = [
      pieceDeTest(),
      pieceDeTest({ id: 'piece-2', tiers: 'Papeterie', nom_fichier: 'papeterie.pdf', montant_ttc: 42, date_piece: '2025-06-20' }),
    ].map((p) => ({ ...p, statut: 'a_valider' as const }))
    faux.lignes = [ligneDeTest(), ligneDeTest({ id: 'ligne-2', libelle: 'CB PAPETERIE', montant: -42, date: '2025-06-21' })]
    const alertes: string[] = []
    vi.spyOn(window, 'alert').mockImplementation((m?: unknown) => { alertes.push(String(m)) })
    rendre(TRESORERIE)
    const bouton = await screen.findByRole('button', { name: /^Valider et rapprocher/ })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(alertes).toHaveLength(1))
    expect(alertes[0]).toMatch(/^2 pièces validées et rapprochées\.\n\nValidées et rapprochées, sans l'écriture de contrepartie banque — « Régénérer » \(Écritures\) la remet en place :\nFournisseur : insertion refusée\nPapeterie : insertion refusée$/)
  })
})

// LES JOURS SANS RELEVÉ AVANT UN CSV OU UN PDF (vague du 26/12/2026) : un OFX contrôlé jusqu'au 30/12, puis janvier en CSV ou en PDF
// qui commence le 01/01 — le 31/12 n'était dit nulle part, l'attention ne se calculant que pour un OFX.
describe('OFXJOUR-Q1 (B) — les jours sans relevé avant un fichier CSV ou PDF', () => {
  afterEach(() => { drapeauDuJourOuvert.leve = true; drapeauDeLaCouverture.leve = false })
  const DECEMBRE_OUVERT: ControleReleveBancaire = {
    id: 'controle-decembre', dossier_id: 'dossier-de-test', compte_bancaire_id: 'cb-essai', source_fichier: 'releve-decembre.ofx',
    solde_initial: 900, solde_final: 1000, somme_mouvements: 100, ecart: 0, coherent: true, periode_debut: '2024-12-01',
    periode_fin: '2024-12-30', created_at: '2025-01-02T10:00:00Z', convention_du_solde: 'matin',
  }
  const ATTENDUE = /^Le 31\/12\/2024 n’est couvert par aucun relevé contrôlé de ce compte/
  it('un CSV de janvier à deux soldes dit le 31/12 non couvert', async () => {
    reinitialiser()
    drapeauDuJourOuvert.leve = true
    drapeauDeLaCouverture.leve = true
    faux.lignes = []
    faux.controlesReleves = [DECEMBRE_OUVERT]
    rendre()
    const champ = (await waitFor(() => document.querySelector('input[type=file][accept^=".csv,text/csv"]'))) as HTMLInputElement
    const csv = 'Date;Libellé;Montant\n01/01/2025;SOLDE CREDITEUR AU 31/12/2024;1 000,00\n10/01/2025;PRLV SEPA ORANGE;-40,00\n31/01/2025;SOLDE CREDITEUR AU 31/01/2025;960,00\n'
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([csv], 'releve-janvier.csv', { type: 'text/csv' })] } }) })
    await screen.findByRole('button', { name: /^Importer 1 ligne$/ })
    expect(document.querySelector('[data-jours-sans-releve]')?.textContent).toMatch(ATTENDUE)
  })
  it('un PDF de janvier à deux soldes le dit aussi ; baissé, ni l’un ni l’autre', async () => {
    reinitialiser()
    drapeauDuJourOuvert.leve = true
    faux.lignes = []
    faux.controlesReleves = [DECEMBRE_OUVERT]
    faux.lignesPdf = [{ texte: '01/01/2025 SOLDE CREDITEUR 1 000,00', xFin: 0 }, { texte: '10/01/2025 PRLV SEPA ORANGE -40,00', xFin: 0 },
      { texte: '31/01/2025 SOLDE CREDITEUR 960,00', xFin: 0 }]
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'PDF' })).click() })
    const champ = document.querySelector('input[type=file][accept=".pdf,application/pdf"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF'], 'releve-janvier.pdf', { type: 'application/pdf' })] } }) })
    await screen.findByRole('button', { name: /Importer 1 ligne\b/ })
    expect(document.querySelector('[data-jours-sans-releve]')?.textContent).toMatch(ATTENDUE)
    cleanup()
    reinitialiser()
    drapeauDuJourOuvert.leve = false
    faux.lignes = []
    faux.controlesReleves = [DECEMBRE_OUVERT]
    rendre()
    const champCsv = (await waitFor(() => document.querySelector('input[type=file][accept^=".csv,text/csv"]'))) as HTMLInputElement
    const csv = 'Date;Libellé;Montant\n01/01/2025;SOLDE CREDITEUR;1 000,00\n10/01/2025;PRLV SEPA ORANGE;-40,00\n31/01/2025;SOLDE CREDITEUR;960,00\n'
    await act(async () => { fireEvent.change(champCsv, { target: { files: [new File([csv], 'releve-janvier.csv', { type: 'text/csv' })] } }) })
    await screen.findByRole('button', { name: /^Importer 1 ligne$/ })
    expect(document.querySelector('[data-jours-sans-releve]')).toBeNull()
  })
})

// BANQUENEUF4-Q1 (A), réponse du cabinet du 27/12/2026 (la préparée n° 191) : l'import garde l'empreinte du fichier lu avec son
// contrôle — le SHA-256 des octets que l'aperçu a lus, CSV ou PDF —, pour la piste d'audit du solde d'ouverture d'un compte ajouté.
// Le drapeau `EMPREINTE_DU_RELEVE_PREVUE` dans ses deux états : baissé, le contrôle d'hier, sans la colonne. Données FICTIVES.
describe('BANQUENEUF4 — l’empreinte du fichier d’un relevé, gardée avec son contrôle', () => {
  beforeEach(() => { vi.spyOn(window, 'alert').mockImplementation(() => {}) })
  afterEach(() => { drapeauDeLEmpreinte.leve = false })
  const controles = () => faux.upserts.filter((u) => u.table === 'controles_releves_bancaires').map((u) => u.valeur as unknown as Record<string, unknown>)
  const sha256 = (contenu: string) => createHash('sha256').update(Buffer.from(contenu, 'utf8')).digest('hex')
  const CSV_JANVIER = 'Date;Libellé;Montant\n01/01/2025;SOLDE CREDITEUR AU 01/01/2025;1 000,00\n10/01/2025;PRLV SEPA ORANGE;-40,00\n'
    + '31/01/2025;SOLDE CREDITEUR AU 31/01/2025;960,00\n'
  async function importerLeCsv(csv: string, nom: string) {
    const champ = (await waitFor(() => document.querySelector('input[type=file][accept^=".csv,text/csv"]'))) as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([csv], nom, { type: 'text/csv' })] } }) })
    const bouton = await screen.findByRole('button', { name: /^Importer 1 ligne$/ })
    await act(async () => { bouton.click() })
  }

  it('baissé : le contrôle part sans la colonne, comme hier', async () => {
    reinitialiser()
    faux.lignes = []
    rendre()
    await importerLeCsv(CSV_JANVIER, 'releve-janvier.csv')
    await waitFor(() => expect(controles()).toHaveLength(1))
    expect(controles()[0]).toMatchObject({ source_fichier: 'releve-janvier.csv', coherent: true })
    expect('empreinte_du_fichier' in controles()[0]).toBe(false)
  })

  it('levé : le contrôle d’un CSV porte le SHA-256 de ses octets ; le fichier lu ensuite porte le sien, jamais celui d’avant', async () => {
    reinitialiser()
    faux.lignes = []
    drapeauDeLEmpreinte.leve = true
    rendre()
    await importerLeCsv(CSV_JANVIER, 'releve-janvier.csv')
    await waitFor(() => expect(controles()).toHaveLength(1))
    expect(controles()[0]).toMatchObject({ source_fichier: 'releve-janvier.csv', empreinte_du_fichier: sha256(CSV_JANVIER) })
    // Le même mois réexporté, sous un autre nom : ses octets diffèrent, son empreinte aussi.
    const reexporte = CSV_JANVIER.replace('PRLV SEPA ORANGE', 'PRLV SEPA ORANGE FRANCE')
    faux.lignes = []
    await importerLeCsv(reexporte, 'releve-janvier-bis.csv')
    await waitFor(() => expect(controles()).toHaveLength(2))
    expect(controles()[1]).toMatchObject({ source_fichier: 'releve-janvier-bis.csv', empreinte_du_fichier: sha256(reexporte) })
    expect(sha256(reexporte)).not.toBe(sha256(CSV_JANVIER))
  })

  it('levé : le contrôle d’un PDF porte le SHA-256 de ses propres octets', async () => {
    reinitialiser()
    faux.lignes = []
    drapeauDeLEmpreinte.leve = true
    faux.lignesPdf = [{ texte: '01/01/2025 SOLDE CREDITEUR 1 000,00', xFin: 0 }, { texte: '10/01/2025 PRLV SEPA ORANGE -40,00', xFin: 0 },
      { texte: '31/01/2025 SOLDE CREDITEUR 960,00', xFin: 0 }]
    rendre()
    await act(async () => { (await screen.findByRole('button', { name: 'PDF' })).click() })
    const champ = document.querySelector('input[type=file][accept=".pdf,application/pdf"]') as HTMLInputElement
    const contenu = '%PDF-1.4 relevé fictif de janvier'
    await act(async () => { fireEvent.change(champ, { target: { files: [new File([contenu], 'releve-janvier.pdf', { type: 'application/pdf' })] } }) })
    const bouton = await screen.findByRole('button', { name: /Importer 1 ligne\b/ })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(controles()).toHaveLength(1))
    expect(controles()[0]).toMatchObject({ source_fichier: 'releve-janvier.pdf', empreinte_du_fichier: sha256(contenu) })
  })
})
