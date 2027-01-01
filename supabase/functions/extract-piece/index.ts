// Edge Function : extraction automatique des champs d'une pièce (facture/reçu).
//
// DEUX ÉTAGES, ET LA SÉPARATION EST LE CŒUR DE CE FICHIER :
//
//   1. **Lire le texte** — Textract `DetectDocumentText` (OCR seul, ~1,50 $/1000 pages).
//   2. **Désigner les champs** — un modèle qui lit ce texte et CITE les champs, sans jamais calculer.
//
// Avant, un seul appel faisait les deux : `AnalyzeExpense`, à 10 $/1000 pages. On payait près de sept
// fois le prix de l'OCR pour un ÉTIQUETAGE si irrégulier qu'il fallait doubler chaque champ d'un
// repli sur texte brut — `INVOICE_RECEIPT_DATE` n'est sorti que sur 4 factures sur 22 d'un même
// fournisseur, alors que la date était lue à chaque fois. C'est ce repli qui travaillait déjà.
//
// LE CONTRAT DE CITATION vit dans `src/lib/extractionChamps.ts` et y est expliqué en entier : le
// modèle rend la chaîne TELLE QU'IMPRIMÉE ("1 234,56 €"), le code vérifie qu'elle figure dans le
// texte source, puis la passe aux analyseurs déjà éprouvés de ce fichier (`parseAmount`, `parseDate`).
// Une valeur inventée n'est nulle part dans le texte, donc rejetée. Mesuré sur les 41 textes réels du
// dossier : 209 citations, zéro invention, zéro erreur de montant.
//
// **ET L'ÉTAGE 2 EST BEST-EFFORT, L'ÉTAGE 1 NON.** Un échec du modèle (Bedrock indisponible, quota,
// JSON malformé) ne fait PAS échouer l'extraction : l'OCR est déjà payé et il porte l'essentiel — le
// texte conservé, la classification, la lecture 2035, l'échéancier de cotisation et le repli de date
// sur texte brut. Perdre le tiers et les montants coûte une saisie ; perdre le reste coûte le
// document. C'est aussi cette séparation qui prépare la marche 2 (OCR local) : seul l'étage 1 change.
//
// Le navigateur télécharge d'abord le fichier depuis le bucket Storage 'pieces' avec sa propre
// session (déjà autorisée par les policies RLS du bucket pour ce dossier), puis envoie les octets
// bruts ici. Aucune DONNÉE n'est donc à protéger ici : la fonction ne touche ni la base ni le storage
// Supabase, elle est un simple relais vers AWS, qui seul détient les identifiants.
// Ce qu'il faut protéger est la FACTURE, et ce paragraphe l'a oublié jusqu'au 25/09/2026 : il en
// concluait qu'aucune vérification d'appelant n'était nécessaire, alors que chaque appel est payé
// par le cabinet et que la clé publique de l'application suffisait à en lancer. D'où
// `appelantAutorise`, contrôlé avant toute lecture — et, depuis que la fonction est en
// `verify_jwt = false` (30/09/2026, voir ce bloc), seule barrière devant la dépense.
//
// Rien n'est jamais enregistré automatiquement : le résultat n'est qu'une suggestion que
// l'utilisateur valide ou corrige côté client avant sauvegarde.

import {
  TextractClient,
  DetectDocumentTextCommand,
  StartDocumentTextDetectionCommand,
  GetDocumentTextDetectionCommand,
} from "npm:@aws-sdk/client-textract@3"
import { S3Client, PutObjectCommand, DeleteObjectCommand } from "npm:@aws-sdk/client-s3@3"
import AnthropicBedrock from "npm:@anthropic-ai/bedrock-sdk@0.33.4"
import { createClient } from "npm:@supabase/supabase-js@2"

// Le modèle qui CITE. En changer invalide le feu vert donné par la mesure, donc c'est un choix à
// rouvrir avec une NOUVELLE mesure sur les textes réels, jamais en passant. Même région que Textract
// (voir le gestionnaire) : le texte OCR sort au même endroit que le document dont il vient, et
// `edgeFunctionsRegions.test.ts` le vérifie.
//
// HAIKU 4.5 DEPUIS LE 21/09/2026, sur mesure et non sur intuition — les deux modèles le même jour,
// même prompt, mêmes 43 textes du dossier réel, et la mesure REJOUÉE EN ENTIER dans la région de la
// production avant d'y toucher : 216 citations, zéro rejet, le compte exact de Sonnet. Couverture
// strictement à égalité, 4 champs gagnés contre 4 perdus, et 3 désaccords vrais qui sont des
// variantes de forme de la même valeur (« $24.00 » contre « $24.00 USD » : `parseAmount` rend 24 des
// deux côtés). Environ trois fois moins cher sur cet étage, qui pèse les deux tiers du coût d'une
// extraction courte.
//
// L'EXEMPLE QUI ILLUSTRAIT CETTE PHRASE ÉTAIT FAUX, et il cachait un défaut : « mercredi 23 juillet
// 2025 » contre « 23/07/2025 » était donné comme « deux branches de parseDate, même date ». Exécuté,
// le premier rendait `null` — une date PERDUE, pas une variante. Voir `parseDate` plus bas. Écrit par
// relecture, démenti par une exécution : c'est pour ça que les citations réelles sont désormais
// passées dans les vrais analyseurs, et pas seulement comparées entre elles.
//
// POURQUOI UN MODÈLE PLUS PETIT EST SÛR ICI, ET CE N'EST PAS DE LA CONFIANCE : le contrat de
// citation BORNE ce qu'il peut coûter. Le modèle DÉSIGNE une chaîne du document, `verifierCitations`
// refuse celle qui n'y figure pas, et les analyseurs éprouvés font le reste. Un modèle plus faible
// cite donc MOINS — ce qui coûte une saisie — mais ne peut pas faire entrer une valeur composée dans
// une comptabilité. C'est cette séparation qui rend le modèle interchangeable, et c'est elle qu'il
// faudrait revérifier avant d'en changer, pas seulement le palmarès du modèle.
//
// `extractionChampsCopie.test.ts` garde que le défaut d'`evaluer-extraction` nomme CE modèle : un
// harnais qui mesure autre chose que la production rend un feu vert sur autre chose que la chose.
const MODELE_CITATION = "eu.anthropic.claude-haiku-4-5-20251001-v1:0"

// LE MUR DE LA PLATEFORME EST À 150 s (plan free : « wall clock limit », et le même chiffre pour le
// délai d'inactivité qui rend un 504). Le franchir ne rend pas une erreur lisible — la requête est
// coupée — et fait perdre TOUT, y compris un texte OCR déjà facturé. On s'arrête donc avant lui, et
// on répartit le budget selon le contrat des deux étages (voir l'en-tête) : l'étage 1 n'est pas
// facultatif, l'étage 2 l'est.
const MUR_PLATEFORME_MS = 150_000
// Ce qui reste à faire une fois la citation rendue : suppression du fichier temporaire S3,
// sérialisation, trajet retour.
const MARGE_REPONSE_MS = 10_000
// En dessous de quoi l'étage 2 est SAUTÉ plutôt que tenté. Une citation coupée par le mur coûte le
// document entier ; une citation absente ne coûte qu'une saisie. Le contrat décide, pas l'optimisme.
const BUDGET_CITATION_MS = 30_000

// Ce que la lecture accepte, 10 Mio : au-delà, le fichier est refusé avant AWS. Le seau des pièces en admet 20 : un PDF
// entre les deux se dépose sans être lu, et l'application le dit AVANT l'envoi (`TAILLE_MAX_LECTURE` de
// src/lib/extraction.ts, que extractPieceBudget.test.ts confronte à celle-ci). Une image passe toujours : le navigateur la
// réencode en JPEG de 2 400 pixels au plus avant de l'envoyer.
const TAILLE_MAX_LECTURE = 10 * 1024 * 1024

// LE CORPS LU SOUS SA BORNE (relecture adverse de sécurité des Edge Functions, 27/11/2026). Lire le corps d'un bloc gardait le
// corps ENTIER en mémoire avant que la taille ne se juge : un appelant rattaché — ou la clé de receive-email — pouvait
// envoyer des centaines de mégaoctets, tous lus, avant le refus. La borne se juge désormais AVANT la lecture : l'en-tête
// `Content-Length` qui annonce plus que la borne refuse sans rien lire (RFC 9110, § 8.6 : la taille du contenu, en octets
// décimaux) ; puis le flux se lit morceau par morceau, et s'abandonne dès que la somme dépasse la borne — un en-tête absent
// (un envoi par morceaux) ou qui ment ne garde jamais plus que la borne et un morceau. La borne est celle de la lecture
// (`TAILLE_MAX_LECTURE`, 10 Mio, que src/lib/extraction.ts dit avant l'envoi), sous celle d'une pièce du seau
// (`TAILLE_MAX_PIECE`, 20 Mio, src/lib/bornesStockage.ts ; extractPieceBudget.test.ts les confronte). Le refus : 413 (RFC
// 9110, § 15.5.14, « Content Too Large »), en français, avant toute dépense chez AWS.
const REFUS_TROP_VOLUMINEUX = "Fichier trop volumineux pour l'extraction automatique (max 10 Mo)."

// ── DÉBUT COPIE citationDeLErreur ────────────────────────────────────────────────────────────────────────────────────────
// Copié À L'IDENTIQUE dans les Edge Functions qui citent une erreur reçue ; citationDeLErreurCopie.test.ts compare chaque copie
// à ce bloc, la compile seule et l'exécute contre ce module.
/** Le code, le statut ou le nom d'une erreur reçue, jamais son message : ce qu'une réponse ou un journal en dit. */
export function citationDeLErreur(erreur: unknown): string {
  if (erreur === null || erreur === undefined) return "aucune erreur rendue"
  if (typeof erreur !== "object") return "erreur sans code"
  const { code, status, statusCode, name } = erreur as { code?: unknown; status?: unknown; statusCode?: unknown; name?: unknown }
  const mot = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_]{1,40}$/.test(v) ? v : null)
  const leCode = mot(code)
  const leStatut = [status, statusCode].find((v) => typeof v === "number" && Number.isInteger(v) && v >= 100 && v <= 599)
  const parties = [leCode === null ? null : `code ${leCode}`, leStatut === undefined ? null : `statut ${leStatut}`]
    .filter((p): p is string => p !== null)
  if (parties.length > 0) return parties.join(", ")
  const leNom = mot(name)
  return leNom !== null && leNom !== "Error" ? `erreur ${leNom}` : "erreur sans code"
}
// ── FIN COPIE citationDeLErreur ──────────────────────────────────────────────────────────────────────────────────────────

// LE PLAFOND DES LECTURES DIRECTES (EDGE-Q1 (A), tranchée par le cabinet sur la recommandation, préparée le 02/12/2026). Tout
// compte rattaché — chef, membre, client — appelait cette fonction sans limite : une boucle hors de l'écran faisait payer au
// cabinet autant de lectures (Textract, puis le modèle) qu'elle voulait. Chaque lecture d'un COMPTE se compte désormais en base,
// par compte et par jour de Paris, dans un journal que la fonction écrit seule sous la clé du service
// (`lectures_directes_d_extract_piece`, `compter_une_lecture_directe`, la migration préparée
// `lectures_directes_et_receptions_reservees`) : au-delà du plafond, 429 sous le code `plafond`, avant toute dépense chez AWS ;
// un compteur qui ne répond pas, 503, de même — le côté fermé. Le compte se fait APRÈS le corps lu et jugé (un fichier vide ou
// trop gros ne coûte rien et ne se compte pas), AVANT Textract. La clé secrète de receive-email ne se compte pas : elle a son
// plafond par dossier (RECEP-Q1). Les écrans lisent le 429 comme une lecture ratée (src/lib/lectureAuDepot.ts) : la pièce se
// dépose sans texte. Le journal ne dit que le fait, jamais le compte. La constante, BAISSÉE jusqu'à ce que la migration soit en
// base, et son jumeau `PLAFOND_DES_LECTURES_DIRECTES_EN_BASE` de src/lib/lecturesDirectesEtReceptions.ts
// (edgeLecturesDirectesEtReceptions.test.ts les veut égaux, et joue les deux états). Baissée : la fonction d'hier.
const PLAFOND_DES_LECTURES_DIRECTES_EN_BASE = true
const PLAFOND_DES_LECTURES_DIRECTES_PAR_JOUR = 500
const CODE_DU_PLAFOND_DES_LECTURES = "plafond"
const REFUS_DU_PLAFOND_DES_LECTURES =
  "Le plafond des lectures automatiques de ce compte pour aujourd'hui est atteint : la pièce se dépose sans lecture, et se lira demain."
const REFUS_DU_COMPTEUR_DES_LECTURES =
  "Le compteur des lectures automatiques n'a pas répondu : la lecture n'est pas faite, recommencer dans un instant."

/** Compte une lecture directe d'un compte ; une réponse de refus (429 au plafond, 503 si le compteur ne répond pas), sinon nul. */
async function refusDuPlafondDesLectures(
  admin: { rpc: (nom: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string } | null }> },
  compte: string,
): Promise<Response | null> {
  let rendu: { data: unknown; error: { code?: string } | null }
  try {
    rendu = await sousSaBorne(() => admin.rpc("compter_une_lecture_directe", { p_compte: compte, p_plafond: PLAFOND_DES_LECTURES_DIRECTES_PAR_JOUR }), BORNE_D_UN_COMPTEUR_MS)
  } catch {
    console.error("[extract-piece] compteur des lectures directes injoignable")
    return json({ error: REFUS_DU_COMPTEUR_DES_LECTURES }, 503)
  }
  if (rendu.error) {
    console.error(`[extract-piece] compteur des lectures directes illisible (${citationDeLErreur(rendu.error)})`)
    return json({ error: REFUS_DU_COMPTEUR_DES_LECTURES }, 503)
  }
  if (rendu.data === null) {
    console.warn("[extract-piece] plafond des lectures directes du jour atteint : lecture refusée")
    return json({ error: REFUS_DU_PLAFOND_DES_LECTURES, code: CODE_DU_PLAFOND_DES_LECTURES }, 429)
  }
  if (typeof rendu.data !== "number" || !Number.isInteger(rendu.data) || rendu.data < 1) {
    console.error("[extract-piece] compteur des lectures directes : réponse d'une autre forme")
    return json({ error: REFUS_DU_COMPTEUR_DES_LECTURES }, 503)
  }
  return null
}

// ── LES PAGES LUES À LA RÉCEPTION (EXTRACT-PAGES-Q1 (B), tranchée par le cabinet le 14/12/2026 ; `pages_lues_a_la_reception`, en production, 322) ──
// Le plafond de la réception par e-mail compte des DOCUMENTS (RECEP-Q1, dans receive-email) ; Textract facture des PAGES, jusqu'à
// 3 000 pour un PDF lu par la voie asynchrone (AWS, « Set quotas in Amazon Textract Core » : « PDF and TIFF files have a limit of
// 500 MB in memory and a limit of 3,000 pages »), même quand la lecture s'abandonne — et quiconque connaît l'adresse de collecte
// d'un dossier y écrit. Pour la clé secrète seule (receive-email, qui dit son dossier dans `EN_TETE_DU_DOSSIER_DE_LA_RECEPTION`),
// la lecture RÉSERVE en base le pire de ses pages avant tout client AWS (`reserver_des_pages`, sous le verrou de la ligne du jour
// du dossier, accordée sous le plafond seulement), puis le RÈGLE aux pages que Textract a rendues (`regler_des_pages`, un bloc
// `PAGE` par page : « A document is made from one or more PAGE blocks », même documentation, « Document layout »). Une lecture
// qui échoue, s'abandonne, ou ne rend aucun bloc `PAGE`, garde son pire : le côté fermé. Au plafond, 429 sous un code, rien chez
// AWS ; un compteur qui ne répond pas, 503 ; un dossier absent ou mal formé, 400 — receive-email dépose alors la pièce jointe sans
// lecture. Un compte (le dépôt, la relecture du cabinet) ne réserve rien : son plafond reste en documents (EDGE-Q1). La constante,
// LEVÉE avec le rangement de la migration dans l'export, et son jumeau `PAGES_LUES_A_LA_RECEPTION_EN_BASE` de
// src/lib/pagesLuesALaReception.ts (edgePagesLuesALaReception.test.ts les veut égaux, et joue les deux états). Levée, elle se
// déploie APRÈS receive-email, qui dit son dossier : devant une receive-email d'hier, chaque lecture de la réception se refuserait
// en 400 et chaque pièce jointe se déposerait sans lecture, un bordereau photographié compris (BOR6, troisième partie). Baissée
// (l'état d'avant, et celui du retour, rebaissée et redéployée avant receive-email) : la fonction d'hier, et l'en-tête n'est pas lu.
// Le plafond, 10 000 pages, celui que le cabinet a retenu le 14/12/2026 (EXTRACTPAGES-Q2 (A)).
const PAGES_LUES_A_LA_RECEPTION_EN_BASE = true
const PLAFOND_DES_PAGES_PAR_JOUR = 10_000
const PAGES_AU_PIRE_D_UN_PDF = 3_000
const PAGES_AU_PIRE_D_UNE_IMAGE = 1
const EN_TETE_DU_DOSSIER_DE_LA_RECEPTION = "x-dossier-reception"
const CODE_DU_PLAFOND_DES_PAGES = "plafond_des_pages"
const REFUS_DU_PLAFOND_DES_PAGES =
  "Le plafond des pages lues aujourd'hui pour la réception par e-mail de ce dossier est atteint : la pièce jointe se dépose sans lecture."
const REFUS_DU_COMPTEUR_DES_PAGES =
  "Le compteur des pages lues à la réception n'a pas répondu : la lecture n'est pas faite."
const REFUS_SANS_DOSSIER_DE_LA_RECEPTION =
  "La lecture d'une pièce jointe reçue par e-mail demande le dossier de la réception : la lecture n'est pas faite."

type PagesReservees = { dossier: string; jour: string; pire: number }

/** Réserve le pire des pages d'une lecture de la réception ; une réponse de refus (400, 429, 503), sinon la réservation. */
async function reserverLesPagesDeLaReception(
  admin: { rpc: (nom: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string } | null }> },
  dossier: string | null,
  fichier: Uint8Array,
): Promise<PagesReservees | Response> {
  if (dossier === null || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(dossier)) {
    console.error("[extract-piece] lecture de la réception sans dossier lisible : lecture refusée")
    return json({ error: REFUS_SANS_DOSSIER_DE_LA_RECEPTION }, 400)
  }
  const pire = isPdf(fichier) ? PAGES_AU_PIRE_D_UN_PDF : PAGES_AU_PIRE_D_UNE_IMAGE
  let rendu: { data: unknown; error: { code?: string } | null }
  try {
    rendu = await sousSaBorne(() => admin.rpc("reserver_des_pages", { p_dossier: dossier, p_pire: pire, p_plafond: PLAFOND_DES_PAGES_PAR_JOUR }), BORNE_D_UN_COMPTEUR_MS)
  } catch {
    console.error("[extract-piece] compteur des pages de la réception injoignable")
    return json({ error: REFUS_DU_COMPTEUR_DES_PAGES }, 503)
  }
  if (rendu.error) {
    console.error(`[extract-piece] compteur des pages de la réception illisible (${citationDeLErreur(rendu.error)})`)
    return json({ error: REFUS_DU_COMPTEUR_DES_PAGES }, 503)
  }
  if (rendu.data === null) {
    console.warn("[extract-piece] plafond des pages lues à la réception atteint : lecture refusée")
    return json({ error: REFUS_DU_PLAFOND_DES_PAGES, code: CODE_DU_PLAFOND_DES_PAGES }, 429)
  }
  if (typeof rendu.data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(rendu.data)) {
    console.error("[extract-piece] compteur des pages de la réception : réponse d'une autre forme")
    return json({ error: REFUS_DU_COMPTEUR_DES_PAGES }, 503)
  }
  return { dossier, jour: rendu.data, pire }
}

/** Règle la réservation aux pages que Textract a rendues ; sans bloc `PAGE`, la garde à son pire. Ne lève jamais. */
async function reglerLesPagesDeLaReception(
  admin: { rpc: (nom: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string } | null }> },
  reservees: PagesReservees,
  blocs: readonly { BlockType?: string }[],
): Promise<void> {
  const lues = blocs.filter((b) => b.BlockType === "PAGE").length
  if (lues === 0) {
    console.warn("[extract-piece] pages de la lecture non rendues par Textract : le pire reste compté")
    return
  }
  if (lues === reservees.pire) return
  try {
    // Sous sa borne, comme les deux compteurs (relecture adverse du 01/01/2027) : sans elle, une base qui ne répondait pas menait la
    // lecture, déjà payée, jusqu'au mur de la plateforme, et receive-email la rejouait. Passée, le `catch` garde le pire.
    const { data, error } = await sousSaBorne(() => admin.rpc("regler_des_pages", {
      p_dossier: reservees.dossier, p_jour: reservees.jour, p_reserve: reservees.pire, p_lues: Math.min(lues, PAGES_AU_PIRE_D_UN_PDF),
    }), BORNE_D_UN_COMPTEUR_MS)
    if (error || data !== true) {
      console.error(`[extract-piece] règlement des pages de la réception refusé (${error ? citationDeLErreur(error) : "sans effet"}) : le pire reste compté`)
    }
  } catch {
    console.error("[extract-piece] règlement des pages de la réception injoignable : le pire reste compté")
  }
}

// LA RÉSERVATION RENDUE D'UNE LECTURE QUE TEXTRACT REFUSE D'EMBLÉE (PAGES-Q3 (B), réponse du cabinet du 20/12/2026, contre la
// recommandation de la fiche ; la préparée 67, `pages_rendues_au_refus_d_emblee`). Une lecture refusée gardait son pire : quatre
// PDF illisibles passaient le plafond du jour. « D'emblée », au plus étroit : l'appel qui OUVRE la lecture la refuse lui-même
// (StartDocumentTextDetection pour un PDF, DetectDocumentText pour une image), sous l'une des trois erreurs que la référence de
// l'API d'Amazon Textract attache au DOCUMENT (« Errors », HTTP 400 : BadDocumentException, « Amazon Textract isn't able to read
// the document » ; UnsupportedDocumentException ; DocumentTooLargeException) ; `marquerLeRefusDEmblee` le note au moment de cet
// appel, sans toucher à l'erreur (son nom reste celui que le `catch` dit). Tout le reste garde son pire : un travail lancé puis
// FAILED, ou abandonné à la borne du temps (la lecture a commencé), le débit, une panne, le dépôt sur S3. Le risque que la fiche
// nommait — aucune page publique d'AWS ne dit si un refus se facture (AWS facture « the number of pages and images processed ») —
// se borne en base : `rendre_des_pages` ne rend que sous `PLAFOND_DES_PAGES_RENDUES_PAR_JOUR` (10 000 pages par dossier et par
// jour de Paris, trois PDF) ; au-delà, la réservation se garde, et les pages rendues restent comptées jour par jour, à confronter
// à la facturation d'AWS. Ne lève jamais : un rendu refusé garde le pire, le côté fermé. La constante, BAISSÉE tant que la
// migration n'est pas en base, et son jumeau `PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE` de src/lib/pagesRenduesAuRefusDEmblee.ts
// (edgePagesRenduesAuRefusDEmblee.test.ts les veut égaux, et joue les deux états) ; baissée, la fonction d'hier.
const PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE = false
const PLAFOND_DES_PAGES_RENDUES_PAR_JOUR = 10_000
const REFUS_D_EMBLEE_DE_TEXTRACT: readonly string[] = ["BadDocumentException", "DocumentTooLargeException", "UnsupportedDocumentException"]
const refusDEmblee = new WeakSet<object>()

/** Note l'erreur de l'appel qui ouvre la lecture quand Textract y refuse le document lui-même. Branchée à côté de l'attente
 *  (un `.catch` posé sur la promesse de l'appel, à part), elle ne change pas le rejet : l'erreur remonte telle que Textract l'a rendue, sans
 *  être relevée par ce code (côté Edge Functions, on ne lève que des `new …`), et le gestionnaire la juge dans son `catch`. */
function marquerLeRefusDEmblee(err: unknown): void {
  if (err !== null && typeof err === "object" && REFUS_D_EMBLEE_DE_TEXTRACT.includes(String((err as { name?: unknown }).name))) {
    refusDEmblee.add(err)
  }
}

/** Rend la réservation d'une lecture que Textract a refusée d'emblée, sous le plafond des pages rendues ; sinon la garde. Ne lève
 *  jamais : appelée du `catch` du gestionnaire, elle ne reçoit qu'une FABRIQUE du client du service, appelée dans son propre
 *  `try`, et seulement pour un refus noté — sur toute autre erreur, ou la constante baissée, rien n'est créé ni appelé. */
async function rendreLesPagesDUnRefusDEmblee(
  admin: () => { rpc: (nom: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string } | null }> },
  reservees: PagesReservees,
  err: unknown,
): Promise<void> {
  if (!PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE || err === null || typeof err !== "object" || !refusDEmblee.has(err)) return
  try {
    const { data, error } = await sousSaBorne(() => admin().rpc("rendre_des_pages", {
      p_dossier: reservees.dossier, p_jour: reservees.jour, p_reserve: reservees.pire, p_plafond: PLAFOND_DES_PAGES_RENDUES_PAR_JOUR,
    }), BORNE_D_UN_COMPTEUR_MS)
    if (error) {
      console.error(`[extract-piece] réservation d'un refus d'emblée non rendue (${citationDeLErreur(error)}) : le pire reste compté`)
    } else if (data !== true) {
      console.warn("[extract-piece] plafond des pages rendues atteint : le pire du refus d'emblée reste compté")
    } else {
      console.log("[extract-piece] document refusé d'emblée par Textract : sa réservation est rendue")
    }
  } catch {
    console.error("[extract-piece] rendu des pages de la réception injoignable : le pire reste compté")
  }
}
// ── FIN DES PAGES LUES À LA RÉCEPTION ──

/** Le corps lu sans jamais en garder plus que `borne` octets ; `null` dès qu'il la dépasse (annoncé ou lu). */
async function corpsSousSaBorne(req: Request, borne: number): Promise<Uint8Array | null> {
  const annonce = req.headers.get("Content-Length")?.trim() ?? ""
  if (/^\d+$/.test(annonce) && Number(annonce) > borne) return null
  if (req.body === null) return new Uint8Array(0)
  const lecteur = req.body.getReader()
  const morceaux: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await lecteur.read()
    if (done) break
    total += value.byteLength
    if (total > borne) {
      // Le reste ne se lit pas : le flux s'annule, et ce qui en est déjà lu se jette.
      await lecteur.cancel().catch(() => {})
      return null
    }
    morceaux.push(value)
  }
  const octets = new Uint8Array(total)
  let position = 0
  for (const morceau of morceaux) {
    octets.set(morceau, position)
    position += morceau.byteLength
  }
  return octets
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  })
}

// CE QUI PART À L'ÉCRAN OU AU JOURNAL QUAND QUELQUE CHOSE LÈVE (relecture adverse du 12/12/2026). Le `catch` de la fonction
// rendait le message de toute erreur tel quel au navigateur — celui de Textract, de S3 ou de la base, en anglais —, et
// journalisait l'erreur entière ; celui de la citation rendait et journalisait le message du modèle, qui peut citer le document
// lu (une valeur de pièce, sur un dossier de santé un nom de patient). Seuls nos propres messages passent désormais : ceux
// qu'on lève sous `ErreurDeLaLecture`, et ceux des blocs copiés (APPELANT, PAGINATION, CLÉS SUPABASE), reconnus un par un
// dans le `catch`. Toute autre erreur se dit par son NOM (« UnsupportedDocumentException », « ThrottlingException ») et
// son statut HTTP quand elle en porte un, jamais par son message.
class ErreurDeLaLecture extends Error {}

// ── DÉBUT APPEL SOUS SA BORNE ──
// UN APPEL SORTANT SOUS SA BORNE (relecture adverse du 26/12/2026 ; le règlement et le rendu des pages de la réception, relecture
// adverse du 01/01/2027) : Textract, S3 et les deux compteurs n'avaient pas de délai
// par appel ; un appel qui ne répondait pas menait la requête jusqu'au mur de la plateforme (150 s), qui coupe sans réponse. Chaque
// appel part sous un signal d'abandon (le SDK d'AWS l'honore, `abortSignal`) et sous une course contre sa borne : passée, il lève
// `AppelSansReponse`, la requête répond. Les minuteries sont celles de la fonction, effacées dès que l'appel rend.
class AppelSansReponse extends Error {}
async function sousSaBorne<T>(appel: (signal: AbortSignal) => PromiseLike<T>, delaiMs: number): Promise<T> {
  const controle = new AbortController()
  let minuterie: ReturnType<typeof setTimeout> | undefined
  const abandon = new Promise<never>((_resoudre, rejeter) => {
    minuterie = setTimeout(() => {
      controle.abort()
      rejeter(new AppelSansReponse("appel sans réponse dans sa borne"))
    }, Math.max(0, delaiMs))
  })
  try {
    return await Promise.race([Promise.resolve(appel(controle.signal)), abandon])
  } finally {
    clearTimeout(minuterie)
  }
}
// ── FIN APPEL SOUS SA BORNE ──

/** La borne d'un appel à un compteur : il répond en quelques millisecondes ; au-delà, le compteur est tenu pour injoignable. */
const BORNE_D_UN_COMPTEUR_MS = 10_000
/** La borne du retrait du fichier temporaire de S3 : une règle de cycle de vie le purge de toute façon après un jour. */
const BORNE_DU_RETRAIT_TEMPORAIRE_MS = 5_000
const LECTURE_SANS_REPONSE =
  "Lecture automatique trop longue : le service de lecture n'a pas répondu à temps. Le fichier est bien déposé : « Relire les " +
  "documents » relance la lecture, ou les champs peuvent se saisir à la main."
/** Un appel à Textract ou à S3 de la lecture, sous la borne de la lecture. Sans réponse, il lève `AppelSansReponse`, que le `catch`
 *  du gestionnaire dit par la phrase de la lecture (`LECTURE_SANS_REPONSE`, en français) ; tout autre rejet passe tel quel, sans être
 *  relevé ici — aucune valeur nue levée (erreursSupabase.test.ts), et le même objet, que `marquerLeRefusDEmblee` note par son identité. */
function appelDeLaLecture<T>(appel: (signal: AbortSignal) => PromiseLike<T>, finLecture: number): Promise<T> {
  return sousSaBorne(appel, finLecture - Date.now())
}

// UNE PANNE PASSAGÈRE DE LA LECTURE SE DIT PAR UN CODE (RECEP-PASSAGER-Q1 (A), réponse du cabinet du 27/12/2026). receive-email
// déposait SANS lecture la pièce jointe dont la lecture tombait en panne, et la photo d'un bordereau de télétransmission, que seule
// la lecture reconnaît (BOR6), entrait au dossier. Elle rend désormais 503 à Resend, qui rejoue l'e-mail : il lui faut distinguer
// une panne d'un document que Textract ne lira jamais (BadDocumentException, un travail FAILED, une lecture trop longue), qui se
// dépose sans lecture comme hier. Le 500 du `catch` porte donc `code: "lecture_passagere"` quand AWS dit lui-même l'erreur
// passagère — une faute du service (`$fault` « server »), une erreur qu'il dit à reprendre (`$retryable`, le débit compris), ou
// l'un des noms que ses références d'API (Textract, S3) attachent à une panne ou à un débit dépassé —, et quand un appel de la
// lecture reste sans réponse dans sa borne (`AppelSansReponse`, diff-33#1). Le message ne change pas,
// ni le statut : le navigateur lit le message, et une receive-email d'hier, qui ne lit pas le code, dépose comme avant.
const CODE_DE_LA_LECTURE_PASSAGERE = "lecture_passagere"
const ERREURS_PASSAGERES_D_AWS: readonly string[] = [
  "ThrottlingException", "ProvisionedThroughputExceededException", "LimitExceededException", "InternalServerError",
  "ServiceUnavailable", "ServiceUnavailableException", "SlowDown", "RequestTimeout", "RequestTimeoutException", "TimeoutError",
]

/** Vrai quand AWS dit lui-même l'erreur passagère ; jamais pour nos propres messages. */
function lecturePassagere(err: unknown): boolean {
  if (err === null || typeof err !== "object" || err instanceof ErreurDeLaLecture) return false
  const e = err as { name?: unknown; $fault?: unknown; $retryable?: unknown }
  if (e.$fault === "server") return true
  if (e.$retryable !== undefined && e.$retryable !== null && e.$retryable !== false) return true
  return typeof e.name === "string" && ERREURS_PASSAGERES_D_AWS.includes(e.name)
}

function nomDeLErreur(err: unknown): string {
  const e = err !== null && typeof err === "object" ? err as { name?: unknown; status?: unknown } : {}
  const nom = typeof e.name === "string" && /^[A-Za-z][A-Za-z0-9_]{0,60}$/.test(e.name) && e.name !== "Error" ? e.name : "erreur interne"
  return typeof e.status === "number" && Number.isInteger(e.status) ? `${nom}, statut ${e.status}` : nom
}

interface TextractBlock {
  BlockType?: string
  Text?: string
  // La confiance de LISIBILITÉ du bloc — elle dit que les caractères ont été bien lus, pas que la
  // valeur est la bonne. Elle remplace la moyenne des confiances de champs d'AnalyzeExpense, qui
  // mesurait exactement la même chose sur six champs au lieu du texte entier.
  Confidence?: number
}

// ── DÉBUT COPIE extractionChamps ────────────────────────────────────────────────────────────────
// Recopié de `src/lib/extractionChamps.ts` (Edge Function auto-portée : aucun import de `src/`).
//
// ÉCRIT SANS ANNOTATIONS DE TYPE, DÉLIBÉRÉMENT. C'est ce qui permet à `extractionChampsCopie.test.ts`
// d'EXTRAIRE ce bloc et de l'EXÉCUTER contre l'original, plutôt que de le relire. Un garde-fou qui
// compare deux comportements attrape une dérive ; un qui compare deux textes attrape un reformatage.
const CHAMPS_CITES = ["tiers", "date", "devise", "totalTtc", "totalHt", "totalTva"]
const CHAMPS_MONTANT = ["totalTtc", "totalHt", "totalTva"]

function normaliser(texte) {
  return texte.replace(/\s+/g, " ").trim().toLowerCase()
}

function echapper(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

// Une citation présente ENTIÈRE : un nombre ne se coupe pas (relecture du 02/12/2026, la règle de src/lib).
function citationEntiere(texte, motif, cible, montant) {
  const avant = !/^\d/.test(cible) ? ""
    : montant && /^\d{3}(?!\d)/.test(cible) ? "(?<!\\d)(?<!\\d[.,])(?<!\\d )" : "(?<!\\d)(?<!\\d[.,])"
  const apres = /\d$/.test(cible) ? "(?!\\d)(?![.,]\\d)" : ""
  return new RegExp(avant + motif + apres).test(texte)
}

function verifierCitations(citations, texte) {
  const normalise = normaliser(texte)
  const sansBlancs = normalise.replace(/\s/g, "")
  const retenues = {}
  const rejetees = []

  for (const champ of CHAMPS_CITES) {
    const citation = citations[champ]
    if (citation == null) continue
    if (citation.trim() === "") {
      rejetees.push({ champ, citation, motif: "citation vide" })
      continue
    }
    const cible = normaliser(citation)
    const montant = CHAMPS_MONTANT.includes(champ)
    const borne = champ !== "tiers" && champ !== "devise"
    const trouvee = (borne ? citationEntiere(normalise, echapper(cible), cible, montant) : normalise.includes(cible))
      || (montant && sansBlancs.includes(cible.replace(/\s/g, ""))
        && citationEntiere(normalise, [...cible.replace(/\s/g, "")].map(echapper).join("\\s?"), cible.replace(/\s/g, ""), true))
    if (trouvee) retenues[champ] = citation
    else rejetees.push({ champ, citation, motif: "absente du texte" })
  }
  return { retenues, rejetees }
}
// ── FIN COPIE extractionChamps ──────────────────────────────────────────────────────────────────

const PROMPT_EXTRACTION = `Tu lis le texte OCR d'un document comptable français et tu en extrais six champs.

RÈGLE ABSOLUE : tu RECOPIES des extraits du texte, tu ne calcules ni ne reformules jamais.
Rends chaque champ exactement tel qu'il est imprimé, espaces et symboles compris ("1 234,56 €",
"1er juin 2025"). N'ajoute pas de zéro, ne convertis pas de format, ne corrige pas une faute.

Si un champ n'apparaît pas dans le texte, rends null. C'est une bonne réponse : une valeur absente
se corrige à la main, une valeur inventée passe inaperçue et fausse une déclaration.

- tiers : la raison sociale de l'ÉMETTEUR du document (le fournisseur), pas le destinataire.
- date : la date d'ÉMISSION du document. Pas l'échéance, pas la date de règlement, pas une période
  de validité, pas une date de mention légale.
- devise : le symbole ou le code monétaire tel qu'il accompagne les montants ("€", "EUR", "$",
  "USD"). Si le document n'en porte aucun, rends null.
- totalTtc : le montant total toutes taxes comprises.
- totalHt : le total hors taxes.
- totalTva : le montant de TVA. S'il y a plusieurs taux, rends null — le total sera recalculé.

Réponds uniquement par un objet JSON avec ces six clés.`

// Ce que le modèle a désigné sur ce document, après vérification.
interface Citation {
  retenues: Record<string, string>
  rejetees: { champ: string; citation: string; motif: string }[]
  erreur: string | null
  usage: { entree: number; sortie: number } | null
}

// Demande au modèle de CITER les champs, puis vérifie chaque citation contre le texte source.
//
// BEST-EFFORT PAR CONSTRUCTION — voir l'en-tête du fichier : tout échec rend des citations vides et
// laisse l'extraction se poursuivre sur le seul texte OCR. Le `catch` couvre Bedrock indisponible, un
// quota atteint, une réponse tronquée et un JSON malformé : aucun de ces cas ne justifie de perdre le
// texte d'un document qu'on vient de payer.
//
// LA DEVISE EST DEMANDÉE MAIS N'EST PAS RENDUE, et ce n'est pas un oubli. La règle qui transforme
// « $ » en « USD » vit dans `src/lib/devises.ts`, et `montantsPourPiece` la lit déjà sur le texte OCR
// qui remonte jusqu'à lui (voir le commentaire de `MontantsLus.texte_ocr`) : la rendre ici en ferait
// une SECONDE copie à tenir synchronisée, pour un gain nul. On la demande quand même parce qu'un
// modèle à qui l'on rappelle que les montants portent une monnaie cite mieux les montants — c'est
// la mesure sur les quatre factures en dollars du dossier qui l'a montré.
//
// L'APPEL AU MODÈLE A SON DÉLAI (relecture du 04/11/2026, D6 ; PIECES-Q4). Le budget de la citation n'était vérifié
// qu'AVANT l'appel : un modèle lent — un lot de quarante photos déposées ensemble, des quotas atteints, les tentatives du
// SDK — pouvait mener la requête jusqu'au mur de la plateforme, qui la coupe sans réponse et fait perdre le texte OCR déjà
// payé. `delaiMs` borne l'appel (le gestionnaire passe `BUDGET_CITATION_MS`, ce qu'il lui reste au moins quand il le
// tente) ; au-delà, l'appel est abandonné, et l'extraction rend ce qu'elle a — le texte, la classification, la date de
// repli — en le DISANT (`erreur`, rendue sous `_citation_erreur`), comme tout autre échec de l'étage 2. Une minuterie et
// un `AbortController` plutôt que `AbortSignal.timeout` : la même chose, mais une minuterie que le harnais des Edge
// Functions sait faire tomber sur-le-champ.
// UNE CITATION D'UNE AUTRE FORME QU'UN TEXTE (relecture adverse du 12/12/2026). Le contrat demande des chaînes, mais un modèle
// peut rendre un montant en nombre (987.65), une date en tableau, un tiers en objet. `verifierCitations` (la copie, qui suit
// src/lib) lit `.trim()` sur chaque champ : sur une autre forme, elle LEVAIT, le `catch` de `citerChamps` prenait la levée pour
// une panne du modèle, et TOUTES les citations du document se perdaient — le tiers et les montants bien cités avec. Un champ
// d'une autre forme s'écarte donc seul, ici, avant la vérification : il n'est pas un extrait du document, et ne peut pas le
// devenir (un nombre a perdu la forme imprimée, « 987,65 € »). Sa valeur ne repart pas : seul son genre se dit.
function citationsEnTexte(citations: Record<string, unknown>): { enTexte: Record<string, string | null>; autresFormes: Citation["rejetees"] } {
  const enTexte: Record<string, string | null> = {}
  const autresFormes: Citation["rejetees"] = []
  for (const champ of CHAMPS_CITES) {
    const valeur = Object.hasOwn(citations, champ) ? citations[champ] : null
    if (valeur == null) enTexte[champ] = null
    else if (typeof valeur === "string") enTexte[champ] = valeur
    else {
      const genre = Array.isArray(valeur) ? "un tableau" : typeof valeur === "number" ? "un nombre"
        : typeof valeur === "boolean" ? "un booléen" : "un objet"
      autresFormes.push({ champ, citation: "", motif: `citation d'une autre forme qu'un texte (${genre})` })
    }
  }
  return { enTexte, autresFormes }
}

async function citerChamps(texte: string, region: string, delaiMs: number): Promise<Citation> {
  const vide: Citation = { retenues: {}, rejetees: [], erreur: null, usage: null }
  if (!texte.trim()) return vide

  const abandon = new AbortController()
  const minuterie = setTimeout(() => abandon.abort(), delaiMs)
  try {
    const client = new AnthropicBedrock({
      awsRegion: region,
      awsAccessKey: Deno.env.get("AWS_ACCESS_KEY_ID"),
      awsSecretKey: Deno.env.get("AWS_SECRET_ACCESS_KEY"),
    })
    const reponse = await client.messages.create({
      model: MODELE_CITATION,
      max_tokens: 500,
      messages: [{ role: "user", content: `${PROMPT_EXTRACTION}\n\n--- TEXTE ---\n${texte}` }],
    }, { signal: abandon.signal })
    const usage = {
      entree: reponse.usage?.input_tokens ?? 0,
      sortie: reponse.usage?.output_tokens ?? 0,
    }
    const brut = reponse.content.find((b: { type: string }) => b.type === "text")
    const json = brut?.text?.match(/\{[\s\S]*\}/)?.[0]
    // UN JSON ILLISIBLE SE DIT SANS ÊTRE CITÉ. Le message d'erreur de `JSON.parse` reprend un fragment du texte qu'il
    // n'a pas pu lire (« …"{"tiers": Dupont M"… ») : ici la réponse du modèle, donc le document lui-même. Passé par le
    // `catch` plus bas, il partait au journal de la fonction — deux fois — et dans la réponse : un fragment de nom de
    // patient dans les journaux de production, là où l'en-tête promet « des comptes, jamais les valeurs ». Trouvé le
    // 09/10/2026 par le harnais HTTP des Edge Functions, qui joue la fonction avec un modèle qui répond mal.
    let citations: unknown = null
    try {
      citations = json ? JSON.parse(json) : null
    } catch {
      citations = null
    }
    if (!citations || typeof citations !== "object") return { ...vide, erreur: "réponse du modèle illisible", usage }
    const { enTexte, autresFormes } = citationsEnTexte(citations as Record<string, unknown>)
    const verifiees = verifierCitations(enTexte, texte)
    return { retenues: verifiees.retenues, rejetees: [...verifiees.rejetees, ...autresFormes], erreur: null, usage }
  } catch (err) {
    // Abandonné par le délai : dit comme tel, sans l'erreur du SDK (« Request was aborted. »), qui ne dit pas pourquoi.
    if (abandon.signal.aborted) {
      const erreur = `délai de la citation dépassé (${Math.round(delaiMs / 1000)} s)`
      console.error(`[extract-piece] citation des champs — ${erreur}`)
      return { ...vide, erreur }
    }
    // Le nom et le statut seuls : le message du modèle peut citer le document (voir `ErreurDeLaLecture`).
    const nom = nomDeLErreur(err)
    console.error(`[extract-piece] citation des champs — le modèle n'a pas répondu (${nom})`)
    return { ...vide, erreur: `le modèle de citation n'a pas répondu (${nom})` }
  } finally {
    clearTimeout(minuterie)
  }
}

// Reprend l'algorithme de src/lib/csv.ts (parseMontantBancaire) — fichier auto-porteur, voir
// l'en-tête — plutôt que d'en écrire une troisième version.
//
// Une seule différence, assumée : ici les lettres résiduelles sont retirées ("120,00 EUR"), parce
// que Textract rend le texte tel qu'imprimé sur la facture. Côté CSV, au contraire, refuser "12abc"
// est délibéré — c'est une cellule qui n'est pas un montant, et l'accepter fausserait la détection
// des colonnes. Les deux ne peuvent donc pas être strictement identiques.
//
// L'ancienne version était `parseFloat(raw.replace(/[^0-9.,-]/g,"").replace(",","."))`. Elle ne
// remplaçait que la *première* virgule, et parseFloat s'arrête au séparateur suivant :
//   "1.234,56" → "1.234.56" → 1,23 €   (une facture de 1 234,56 € enregistrée à 1,23 €)
//   "1,234.56" → "1.234.56" → 1,23 €
//   "45,20-"   → "45.20-"   → +45,20   (signe rejeté en fin perdu : un avoir devient une charge)
//   "(45,20)"  → "45,20"    → +45,20   (idem entre parenthèses)
// C'est le montant TTC et le HT de chaque pièce qui en dépendent — même défaut que celui corrigé
// dans csv.ts (import CSV) puis relevePdf.ts (import PDF), troisième occurrence.
//
// Le séparateur décimal ne peut pas être supposé : selon l'émetteur, le point sépare les milliers
// ("1.234,56") ou les décimales ("1,234.56"). On retient comme décimal le dernier séparateur suivi
// d'un ou deux chiffres en fin de chaîne — un montant n'a jamais trois décimales.
function parseAmount(raw?: string): number | null {
  if (!raw) return null
  // Le signe moins typographique (U+2212), qu'un logiciel de facturation peut imprimer à la place du trait d'union, se
  // lit comme lui — la règle de `parseMontantBancaire` : retiré avec les lettres, il rendait un avoir en positif.
  // Le tiret demi-cadratin (U+2013) et le tiret numérique (U+2012) COLLÉS aux chiffres aussi (R1-moins) ; séparés par un espace,
  // ils séparent un libellé du montant (« Consultation – 45,00 € ») et sont retirés avec les lettres.
  let s = raw.replace(/\u2212/g, "-").replace(/[\u2012\u2013](?=\d)|(?<=\d)[\u2012\u2013]/g, "-")
    .replace(/[\s\u00a0\u202f]/g, "").replace(/\u20ac/g, "")
  if (!s) return null
  // LES LETTRES AUTOUR DU NOMBRE, JAMAIS AU MILIEU (relecture du 02/12/2026) : \u00ab Total : -45,20 \u00bb garde son signe, et deux
  // nombres s\u00e9par\u00e9s par du texte (\u00ab 120,00 \u20ac TTC dont 20,00 \u20ac \u00bb, \u00ab 1 x 12,50 \u00bb) ne se soudent plus \u2014 ils ne sont pas un
  // montant. Le noyau : le signe, les chiffres et leurs s\u00e9parateurs, entre deux textes sans chiffre.
  const noyau = s.match(/^[^0-9]*?([(+-]*\d[\d.,]*[-)]*)[^0-9]*$/)
  if (!noyau) return null
  s = noyau[1]

  let negatif = false
  if (/^\(.+\)$/.test(s)) {
    negatif = true
    s = s.slice(1, -1)
  } else if (s.endsWith("-")) {
    negatif = true
    s = s.slice(0, -1)
  } else if (s.startsWith("-")) {
    negatif = true
    s = s.slice(1)
  } else if (s.startsWith("+")) {
    s = s.slice(1)
  }

  // Textract rend le texte tel qu'imprimé ("EUR", "TTC") : le noyau ci-dessus a laissé les lettres autour du nombre. Un signe dit deux fois (« (-12,50) », « --12 ») ne se lit pas : il ne reste ici que des chiffres et leurs séparateurs, ou
  // le montant est illisible (IMPORT-GROUPES-Q1 (A), la règle de `parseMontantBancaire`). Le noyau a déjà laissé les lettres.
  if (!/^\d[\d.,]*$/.test(s)) return null

  const dernierSeparateur = Math.max(s.lastIndexOf(","), s.lastIndexOf("."))
  let entier = s
  let decimales = ""
  if (dernierSeparateur !== -1 && /^\d{1,2}$/.test(s.slice(dernierSeparateur + 1))) {
    entier = s.slice(0, dernierSeparateur)
    decimales = s.slice(dernierSeparateur + 1)
  }
  if (!groupesDeMilliersBienFormes(entier, decimales ? s[dernierSeparateur] : "")) return null
  entier = entier.replace(/[.,]/g, "")
  if (!/^\d+$/.test(entier)) return null

  const n = Number(decimales ? entier + "." + decimales : entier)
  return Number.isNaN(n) ? null : (negatif ? -n : n)
}

// Les groupes de milliers bien formés, la règle de `groupesDeMilliersBienFormes` de src/lib/csv.ts (IMPORT-GROUPES-Q1 (A)) :
// un seul séparateur de milliers, autre que le décimal, un premier groupe de un à trois chiffres sans zéro de tête, puis des
// groupes de trois chiffres. « 0,123 », « 12.34.56 », « 1.234,567 » ne se lisent plus : la citation reste, le montant non.
function groupesDeMilliersBienFormes(entier: string, separateurDecimal: string): boolean {
  const separateurs = entier.match(/[.,]/g)
  if (!separateurs) return true
  const milliers = separateurs[0]
  if (separateurs.some((c) => c !== milliers) || milliers === separateurDecimal) return false
  const groupes = entier.split(milliers)
  return /^[1-9]\d{0,2}$/.test(groupes[0]) && groupes.slice(1).every((g) => /^\d{3}$/.test(g))
}

// Le calendrier est vérifié, pas seulement les bornes 1-12 et 1-31 : un « 31/02/2023 » lu de travers
// rendait « 2023-02-31 », une date qui n'existe pas. Postgres refuse la ligne (`date` invalide) et le
// dépôt échoue sur une erreur incompréhensible, ou la valeur voyage jusqu'à un tri qui la classe
// n'importe où. Même contrôle que `dateExiste` dans src/lib/csv.ts — jour 0 du mois suivant = dernier
// jour du mois visé, en UTC donc insensible au fuseau.
function toIsoDate(year: number, month: number, day: number): string | null {
  const iso = dateDuCalendrier(year, month, day)
  return iso === null || dateFuture(iso) ? null : iso
}

// LA DATE DU CALENDRIER, SANS LE REFUS DU FUTUR : la date d'une PIÈCE ne peut pas être à venir (`toIsoDate`), celle d'une
// ÉCHÉANCE d'un avis de cotisations l'est presque toujours — l'avis arrive avant ses prélèvements (répétition en base des gestes
// de janvier, 25/12/2026 : déposé le 20 janvier, l'échéancier de l'année de l'Urssaf ne proposait que son 5 janvier, et la
// section « PRÉVISIONNEL » de la CARPIMKO, que ce commentaire dit prélevée dès janvier, rien d'autre que son mois passé). Les
// deux lectures d'un avis (`lectureEcheancierEnLigne`, `lectureEcheancierParLignes`) passent par elle seule.
function dateDuCalendrier(year: number, month: number, day: number): string | null {
  // L'ANNÉE DOIT TENIR SUR QUATRE CHIFFRES, et ce n'est pas une coquetterie de format : c'est la
  // précondition dont `dateFuture` a besoin. Celui-ci compare des CHAÎNES (`iso > limite`), ce qui
  // n'ordonne correctement que des années de même longueur — « 12345-01-01 » se compare comme
  // inférieur à « 2026-09-21 » parce que '1' < '2', donc une année à cinq chiffres traversait le
  // refus du futur sans être vue.
  // Ce n'est pas théorique : `new Date()` lit « facture 12345 » comme le 1er janvier de l'an 12345,
  // et le dernier recours de `parseDate` le lui donne. Avant ce garde-fou, il en ressortait
  // « +012345-01 » — la forme ISO à année étendue, tronquée à dix caractères, c'est-à-dire une
  // chaîne qui n'est plus une date du tout, écrite telle quelle dans `pieces.date_piece`.
  // Le contrôle vit ICI parce que les trois branches de `parseDate` et `datesDeLaLigne` y passent
  // toutes : en le posant dans l'une d'elles, les autres resteraient ouvertes.
  if (!Number.isInteger(year) || year < 1000 || year > 9999) return null
  if (month < 1 || month > 12 || day < 1) return null
  if (day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

// Une pièce comptable ne peut pas être datée du futur : ce qu'on lit alors est une date de validité,
// d'échéance ou de fin de droits, pas la date du document. Constaté sur un import réel — un
// justificatif d'immatriculation ressorti au 27/09/2028.
//
// Le contrôle est ici, dans `toIsoDate`, et non dans la règle de repli : le repli passe déjà par la
// fenêtre `a > anneeReference + 1` de `datesDeLaLigne` et n'aurait jamais pu produire 2028. Cette
// date venait du champ INVOICE_RECEIPT_DATE étiqueté par Textract, qui rejoint `parseDate` sans
// aucune borne d'année. Placer le refus dans `toIsoDate` couvre les deux chemins d'un coup.
//
// Un jour de marge : la fonction tourne en UTC alors que les pièces sont datées à Paris (UTC+1/+2).
// Sans cette marge, une facture du jour même serait refusée en fin de soirée.
//
// Ne corrige QUE l'impossible. Une date passée mais fausse — un relevé de situation 2025 ressorti au
// 15/05/2023 parce que la première date lue était celle d'un contrat — reste à traiter par la règle
// de lecture elle-même : aucun contrôle de bornes ne peut la distinguer d'une pièce ancienne réelle.
function dateFuture(iso: string): boolean {
  const limite = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
  return iso > limite
}

// Les jours de la semaine, NOMMÉS — abrégés compris, l'OCR rendant « jeu. » aussi souvent que
// « jeudi ». Une classe générique (« des lettres avant le quantième ») ferait de « facture 12 juin
// 25 » une date : exactement la valeur plausible et fausse que le contrat de citation existe pour
// empêcher. Même parti pris que `MOIS_PAR_NOM` et que `MOTS_SANS_IDENTITE` : une liste explicite.
const JOUR_SEMAINE = /^(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|lun|mar|mer|jeu|ven|sam|dim)\.?\s+/i

function parseDate(raw?: string): string | null {
  if (!raw) return null
  // LE JOUR DE LA SEMAINE EST RETIRÉ AVANT TOUTE BRANCHE, et c'est une correction de la marche 1,
  // pas un raffinement. Les branches ci-dessous sont toutes ANCRÉES, et le commentaire qui le
  // justifiait disait vrai de son époque : « Textract rend la VALEUR du champ, pas la ligne ».
  // AnalyzeExpense était alors le seul appelant. Il n'en reste AUCUN — depuis la bascule vers
  // `DetectDocumentText`, cette fonction ne lit plus que la CITATION d'un modèle à qui l'on demande
  // de recopier la chaîne telle qu'elle est imprimée, jour de la semaine compris. L'ancrage ne
  // bornait donc plus une ligne, il faisait perdre la date.
  //
  // MESURÉ sur les 43 textes réels, et la mesure a corrigé l'intuition deux fois. « Combien de
  // documents impriment une date en toutes lettres précédée de quelque chose ? » rend 31 fois « le »
  // contre 1 fois un jour de la semaine — et conclurait qu'il faut traiter « le ». Mais ce qui
  // compte n'est pas ce que le document IMPRIME, c'est ce que le modèle CITE : sur 42 dates citées,
  // ZÉRO porte « le » (le modèle le laisse au document) et DEUX portent un jour de la semaine, qui
  // étaient les deux seules dates perdues. Compter la mauvaise population répondait à une autre
  // question, avec le même air de rigueur.
  const trimmed = raw.trim().replace(JOUR_SEMAINE, "")

  // ISO ou proche : AAAA-MM-JJ, AAAA/MM/JJ
  let m = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/)
  if (m) return toIsoDate(+m[1], +m[2], +m[3])

  // Format français/européen usuel sur les factures et reçus : JJ/MM/AAAA, JJ-MM-AAAA, JJ.MM.AAAA
  // (année sur 2 ou 4 chiffres). `new Date()` interprète ça à l'américaine (MM/JJ) et échoue
  // silencieusement dès que le jour dépasse 12 — d'où les dates manquantes malgré une extraction OK.
  m = trimmed.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/)
  if (m) {
    let year = +m[3]
    if (year < 100) year += year < 70 ? 2000 : 1900
    return toIsoDate(year, +m[2], +m[1])
  }

  // Mois français en toutes lettres (« 30 juin 2025 »), AVANT de déléguer à `new Date()`.
  //
  // Ce que `new Date()` en faisait n'était pas « rien » : V8 reconnaît un mois à ses TROIS premières
  // lettres en anglais, si bien que cinq mois français tombaient juste par collision — janvier→jan,
  // mars→mar, septembre→sep, octobre→oct, novembre→nov — et les sept autres rendaient `null`.
  // L'accent suffisait à faire basculer : « decembre » était lu, « décembre » perdu. Une lecture qui
  // marche cinq fois sur douze selon une règle que personne ne peut deviner est pire qu'une qui ne
  // marche jamais : elle n'a pas l'air cassée.
  //
  // Même table que le repli sur texte brut (`MOIS_PAR_NOM`), pour qu'un mois lu ici et là-bas soit le
  // même. Ancrée comme les deux branches au-dessus — l'ancrage borne ce qui est lu à ce qui a été
  // DÉSIGNÉ, il n'a jamais eu pour rôle d'écarter ce que le document imprime devant la date : c'est
  // le retrait du jour de la semaine, en tête de fonction, qui s'en charge.
  //
  // L'ANNÉE SUR DEUX CHIFFRES EST ADMISE ICI COMME ELLE L'EST PLUS HAUT : la branche numérique la
  // traite depuis toujours, et rien ne justifiait qu'un « 12 juin 25 » vaille moins qu'un
  // « 12/06/25 ». C'est la seconde des deux citations perdues du corpus. Le pivot (70) est celui de
  // la branche numérique — recopier la règle plutôt que d'en inventer une seconde.
  const mFr = sansAccents(trimmed.toLowerCase()).match(/^(\d{1,2})(?:er)?\s+([a-z]+)\.?\s+(\d{2,4})\b/)
  if (mFr) {
    const mois = MOIS_PAR_NOM[mFr[2]]
    if (mois) {
      let annee = +mFr[3]
      if (annee < 100) annee += annee < 70 ? 2000 : 1900
      return toIsoDate(annee, mois, +mFr[1])
    }
  }

  // Dernier recours pour les formats textuels (ex. "27 August 2026") que Date sait parfois lire.
  //
  // La date se relit sur le CALENDRIER CIVIL, jamais par `toISOString()` : `new Date("27 August
  // 2026")` rend minuit LOCAL, que `toISOString()` reconvertit en UTC — donc un jour EN ARRIÈRE
  // partout à l'est de Greenwich. Mesuré : « 27 August 2026 » rendait 2026-08-26 sous Europe/Paris
  // comme sous Pacific/Auckland, et 2026-08-27 sous UTC et America/New_York. Une pièce datée de la
  // veille part dans le mauvais mois, et un 1er du mois dans le mauvais exercice.
  // `toIsoDate` porte au passage le refus du futur et la validité du calendrier — le chemin est donc
  // le même que pour les deux branches au-dessus, au lieu de le refaire ici.
  const d = new Date(trimmed)
  if (Number.isNaN(d.getTime())) return null
  return toIsoDate(d.getFullYear(), d.getMonth() + 1, d.getDate())
}

// Repli de lecture de la date sur le texte OCR brut, quand le MODÈLE n'a cité aucune date — c'était
// « quand Textract n'a étiqueté aucun champ INVOICE_RECEIPT_DATE » avant la marche 1, et ce
// déclencheur-là n'existe plus. Même principe que `tvaDepuisTexteBrut` plus bas : le texte a bien été
// lu, c'est sa DÉSIGNATION qui manque. Constaté sur un fournisseur récurrent dont 18 factures sur 22
// sont ressorties sans date alors qu'elle y est imprimée en clair — et une pièce sans date n'entre
// ensuite dans aucun pack (voir packGenerator), donc le manque coûte cher.
//
// Volontairement prudent : dater une facture du jour où elle doit être *payée* la range dans le
// mauvais mois, parfois dans le mauvais exercice. Mieux vaut rendre null — le manque est désormais
// signalé à l'écran et dans le récapitulatif — que de remplir avec une date plausible mais fausse.

// Distincte de `MOIS_FR` plus bas, qui sert aux échéanciers de cotisation : celle-là est indexée en
// majuscules accentuées et rend "01".."12", celle-ci sans accents et rend un nombre. Les deux ne sont
// pas fusionnées ici parce que unifier reviendrait à toucher la lecture des cotisations, qui n'est
// pas couverte par des tests — à faire, mais pas en passant.
//
// LES ABRÉVIATIONS USUELLES (relecture adverse du 01/01/2027, edge-extract-piece-1#2) : les deux expressions qui consultent la
// table admettent un point après le mois, mais la table ne connaissait que les noms complets ; « 12 déc. 2026 », la forme des
// logiciels de caisse et des sites marchands, faisait perdre la date (« janv. », « sept. », « oct. » et « nov. » ne passaient
// que par la lecture anglaise du dernier recours). Les abréviations de l'usage français (janv., févr., avr., juil., sept., oct.,
// nov., déc.) et leurs formes courtes non ambiguës (jan, fev, sep), sans accent comme le reste de la table ; mars, mai, juin et
// août ne s'abrègent pas. Une forme qui désigne deux mois (« jui », juin ou juillet ; « ma », mars ou mai) n'y entre pas : elle
// ne se lit pas, plutôt qu'une date inventée.
const MOIS_PAR_NOM: Record<string, number> = {
  janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6,
  juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12,
  janv: 1, jan: 1, fevr: 2, fev: 2, avr: 4, juil: 7, sept: 9, sep: 9, oct: 10, nov: 11, dec: 12,
}

// Accents retirés pour que "février"/"fevrier" et "août"/"aout" tombent sur la même clé : l'OCR rend
// l'un ou l'autre selon la qualité du scan.
function sansAccents(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
}

// Libellés qui annoncent la date de la facture elle-même.
const LIBELLE_DATE_FACTURE = /\b(date\s*(?:de\s*)?(?:la\s*)?(?:facture|facturation|emission|edition)?|facturee?\s+le|facture\s+du|emise?\s+le)\b/
// « Marseille, le 30 juin 2025 » : la formule d'usage des factures et courriers français, où aucun
// libellé « Date » n'apparaît nulle part — c'est exactement la mise en page du fournisseur qui a
// motivé ce repli. Sans cette règle, la lecture ne tenait que parce que le document ne portait
// qu'une seule date (règle 3) : dès qu'il en porte une autre non exclue — « Livré le… », « Relevé
// arrêté au… » — elle échouait.
//
// Le lookahead exige un chiffre juste après, ou la fin de ligne quand la date tombe dans la colonne
// suivante. Sans lui, « Cordialement, le service comptable » passerait pour une annonce de date.
const LIBELLE_VILLE_LE = /,\s*le(?=\s*$|\s+\d)/
// Libellés qui annoncent une AUTRE date : échéance, règlement, livraison, commande, bornes de
// période. Une ligne qui en contient un est écartée, même si elle porte aussi une date valide.
const LIBELLE_AUTRE_DATE = /\b(echeance|reglement|payable|a\s*payer|date\s*limite|livraison|commande|periode|valable|naissance)\b/

const DATE_ISO_REGEX = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g
const DATE_NUMERIQUE_REGEX = /\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/g
const DATE_TEXTUELLE_REGEX = /\b(\d{1,2})(?:er)?\s+([a-z]+)\.?\s+(\d{4})\b/g

// Toutes les dates lisibles d'une ligne, en ISO. Une année aberrante est écartée : un numéro de
// facture ou une référence peut ressembler à une date par accident.
function datesDeLaLigne(ligne: string, anneeReference: number): string[] {
  const normalisee = sansAccents(ligne)
  const trouvees: string[] = []
  const ajouter = (a: number, m: number, j: number) => {
    if (a < 2000 || a > anneeReference + 1) return
    const iso = toIsoDate(a, m, j)
    if (iso) trouvees.push(iso)
  }

  for (const m of normalisee.matchAll(DATE_ISO_REGEX)) ajouter(+m[1], +m[2], +m[3])
  for (const m of normalisee.matchAll(DATE_NUMERIQUE_REGEX)) {
    let annee = +m[3]
    if (annee < 100) annee += annee < 70 ? 2000 : 1900
    // JJ/MM et non MM/JJ : ces documents sont français. Lire à l'américaine daterait du 1er décembre
    // une facture du 12 janvier, sans que rien ne le signale.
    ajouter(annee, +m[2], +m[1])
  }
  for (const m of normalisee.matchAll(DATE_TEXTUELLE_REGEX)) {
    const mois = MOIS_PAR_NOM[m[2]]
    if (mois) ajouter(+m[3], mois, +m[1])
  }
  return trouvees
}

type OrigineDate = "libelle" | "unique" | "premiere"

// Le diagnostic porte la ligne d'où chaque date a été lue : sans elle, un échec ne dit que « voici
// des dates », sans permettre de comprendre laquelle était la bonne ni pourquoi la règle a hésité.
function candidatsAvecLigne(utiles: { ligne: string; dates: string[] }[]): string[] {
  const vus = new Set<string>()
  const sortie: string[] = []
  for (const u of utiles) {
    for (const d of u.dates) {
      if (vus.has(d)) continue
      vus.add(d)
      sortie.push(`${d} \u2190 ${u.ligne.slice(0, 80)}`)
    }
  }
  return sortie
}

function dateDepuisTexteBrut(lignes: string[], anneeReference: number): { date: string | null; origine: OrigineDate | null; candidats: string[] } {
  const utiles = lignes.map((ligne) => {
    const normalisee = sansAccents(ligne)
    return {
      ligne,
      dates: datesDeLaLigne(ligne, anneeReference),
      estDateFacture: LIBELLE_DATE_FACTURE.test(normalisee) || LIBELLE_VILLE_LE.test(normalisee),
      estAutreDate: LIBELLE_AUTRE_DATE.test(normalisee),
    }
  })

  // 1. Une ligne qui annonce explicitement la date de facture, sans autre libellé trompeur.
  for (const u of utiles) {
    if (u.estDateFacture && !u.estAutreDate && u.dates.length > 0) return { date: u.dates[0], origine: "libelle", candidats: [] }
  }

  // 2. Le libellé seul sur sa ligne, la date plus bas — mise en page en tableau, où l'en-tête
  //    « Date » et sa valeur ne survivent pas sur la même ligne OCR. Même piège que la ventilation
  //    TVA des tickets de caisse, traitée plus bas.
  //
  //    La valeur n'est pas forcément sur la ligne juste après : entre « Date » et « 31/01/2023 » il
  //    reste les autres colonnes de l'en-tête puis le début de la ligne de valeurs. On regarde donc
  //    quelques lignes en avant, mais pas tout le document — au-delà, la première date rencontrée
  //    n'a plus de rapport avec l'en-tête et on retomberait à choisir au hasard.
  const PORTEE_APRES_LIBELLE = 5
  for (let i = 0; i < utiles.length - 1; i++) {
    const u = utiles[i]
    if (!u.estDateFacture || u.estAutreDate || u.dates.length > 0) continue
    for (let j = i + 1; j < Math.min(i + 1 + PORTEE_APRES_LIBELLE, utiles.length); j++) {
      const suivante = utiles[j]
      if (suivante.estAutreDate) continue
      if (suivante.dates.length > 0) return { date: suivante.dates[0], origine: "libelle", candidats: [] }
    }
  }

  // 3. Aucun libellé reconnu, mais le document ne porte qu'une seule date distincte : elle ne peut
  //    guère être autre chose que la sienne.
  const candidates = [...new Set(utiles.filter((u) => !u.estAutreDate).flatMap((u) => u.dates))]
  if (candidates.length === 1) return { date: candidates[0], origine: "unique", candidats: [] }

  // 4. Plusieurs dates, aucun libellé : on retient la première dans l'ordre de lecture. Une facture
  //    imprime sa propre date dans son en-tête, avant ses conditions de règlement et avant ses
  //    mentions légales de pied de page — l'ordre de lecture porte donc l'information.
  //
  //    Cette règle a d'abord été écartée : mieux valait rendre null que risquer de dater une pièce
  //    du jour où elle doit être payée. Un cas réel l'a tranchée. Sur huit factures d'un fournisseur,
  //    les dates vues étaient systématiquement, dans cet ordre : la date de facture (fin de mois),
  //    trois dates constantes d'un document à l'autre (mentions légales), et l'échéance au 5 du mois
  //    suivant. La première est la bonne à chaque fois, et recoupée avec les factures voisines déjà
  //    datées par Textract, elle forme une série strictement croissante avec les numéros de facture.
  //
  //    Le résultat est marqué "premiere" et remonté à part par l'appelant : une date déduite est
  //    proposée à la vérification, jamais présentée comme lue. C'est ce qui permet de retenir cette
  //    règle sans revenir sur le principe — ne jamais deviner en silence.
  if (candidates.length > 1) return { date: candidates[0], origine: "premiere", candidats: [] }

  return { date: null, origine: null, candidats: candidatsAvecLigne(utiles) }
}

// Certains tickets de caisse (restauration notamment) impriment un tableau de ventilation TVA par
// taux — "TVA 10 %   40,91   4,09   45,00" (HT, TVA, TTC) — comme du texte simple plutôt que comme
// un vrai tableau structuré. Textract ne le reconnaît alors pas comme un champ "TAX"/"SUBTOTAL" (rien
// dans SummaryFields), et pire : sur un ticket de caisse étroit, chaque colonne devient sa propre
// ligne OCR (constaté sur un cas réel) plutôt qu'une seule ligne "taux HT TVA TTC" — la mise en page
// horizontale ne survit pas à la reconnaissance. Le taux reste en revanche immédiatement suivi de
// ses 3 montants (HT, TVA, TTC) dans l'ordre de lecture, donc on parcourt les lignes en cherchant un
// taux isolé puis on prend les 3 lignes suivantes si elles ressemblent à des montants.
const TAUX_TVA_REGEX = /^(?:TVA\s*)?\d{1,2}(?:[.,]\d+)?\s*%$/i
const MONTANT_LIGNE_REGEX = /^[\d\s]+[.,]\d{2}$/

function lignesOcr(blocks: TextractBlock[]): string[] {
  return blocks.filter((b) => b.BlockType === "LINE" && b.Text).map((b) => b.Text!.trim())
}

function tvaDepuisTexteBrut(lignes: string[]): number | null {
  let montant: number | null = null
  for (let i = 0; i < lignes.length; i++) {
    if (!TAUX_TVA_REGEX.test(lignes[i])) continue
    const [ht, tva, ttc] = lignes.slice(i + 1, i + 4)
    if (MONTANT_LIGNE_REGEX.test(ht) && MONTANT_LIGNE_REGEX.test(tva) && MONTANT_LIGNE_REGEX.test(ttc)) {
      const montantTva = parseAmount(tva)
      if (montantTva != null) montant = (montant ?? 0) + montantTva
    }
  }
  return montant != null ? Number(montant.toFixed(2)) : null
}

// ── DÉBUT COPIE formeDUnBordereau ────────────────────────────────────────────────────────────────────────────────────
// LA FORME D'UN BORDEREAU DE TÉLÉTRANSMISSION, ET LES LIGNES D'UNE PAGE (BOR6). Ce bloc est copié À L'IDENTIQUE dans
// receive-email, auto-portée, qui écarte à la réception par e-mail la pièce jointe qui a cette forme (seconde partie de BOR6),
// et dans extract-piece, qui refuse de citer ou de rendre le texte d'un document dont la lecture (Textract) a cette forme — une
// photo, un PDF numérisé (troisième partie, 27/11/2026) ; bordereauALaReceptionCopie.test.ts et bordereauALaLectureCopie.test.ts
// comparent chaque copie au caractère près et l'exécutent contre l'original. La lecture des bordereaux, plus bas, s'en sert
// telle quelle.

/** Un fragment de texte tel que pdf.js le rend (`getTextContent`), réduit à ce qui sert : le texte et sa position. */
export interface FragmentDeTexte {
  texte: string
  /** L'abscisse du début du fragment (`transform[4]`). */
  x: number
  /** L'ordonnée de la ligne de base (`transform[5]`), qui croît vers le haut de la page. */
  y: number
  /** La largeur du fragment, quand pdf.js la donne : deux fragments qui se touchent se recollent sans espace. */
  largeur?: number
  /** La hauteur du fragment, quand pdf.js la donne : elle règle la tolérance d'une ligne. */
  hauteur?: number
}

/** Une page : ses lignes déjà recomposées, ou ses fragments positionnés. */
export type PageDeTexte = { lignes: readonly string[] } | { fragments: readonly FragmentDeTexte[] }

// ── La normalisation : minuscules, sans accents, espaces insécables ramenées, espaces réduites. ──

const ESPACES = /[   \t]/g

// Les caractères qui ne s'impriment pas et qu'une lecture laisse au milieu d'un mot (une césure conditionnelle, une espace sans
// largeur, une marque d'ordre des octets) : ôtés, jamais remplacés par une espace. Écrits par leurs points de code, pour que le
// source n'en porte aucun d'invisible (relecture adverse du 12/12/2026).
const INVISIBLES = new RegExp(`[${[0xad, 0x200b, 0x200c, 0x200d, 0x2060, 0xfeff].map((c) => String.fromCharCode(c)).join('')}]`, 'g')

// NFKD plutôt que NFD (relecture adverse du 12/12/2026) : il défait aussi les ligatures typographiques qu'un PDF imprime (« ﬁ »
// de « Bénéﬁciaire », sinon l'en-tête des colonnes ne se reconnaissait pas) et les formes de compatibilité.
function normaliserLaLigne(texte: string): string {
  return texte.replace(INVISIBLES, '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(ESPACES, ' ').toLowerCase().replace(/\s+/g, ' ').trim()
}

// ── Les lignes d'une page faite de fragments. ──

/** Les lignes d'une page de fragments : regroupés par ordonnée (du haut vers le bas), puis par abscisse. */
export function lignesDesFragments(fragments: readonly FragmentDeTexte[]): string[] {
  const utiles = fragments.filter((f) => f.texte.trim() !== '' && Number.isFinite(f.x) && Number.isFinite(f.y))
  const parOrdonnee = [...utiles].sort((a, b) => b.y - a.y || a.x - b.x)
  const groupes: FragmentDeTexte[][] = []
  for (const f of parOrdonnee) {
    const courant = groupes[groupes.length - 1]
    const tolerance = Math.max(2, (f.hauteur ?? 0) / 3)
    if (courant !== undefined && Math.abs(courant[0].y - f.y) <= tolerance) courant.push(f)
    else groupes.push([f])
  }
  return groupes.map((groupe) => {
    const tries = [...groupe].sort((a, b) => a.x - b.x)
    let ligne = ''
    let finPrecedente: number | null = null
    for (const f of tries) {
      // Deux fragments qui se touchent (pdf.js coupe parfois un mot) se recollent ; sinon une espace les sépare.
      const colle = finPrecedente !== null && f.largeur !== undefined && f.x - finPrecedente < 0.5
      ligne += (ligne === '' || colle ? '' : ' ') + f.texte
      finPrecedente = f.largeur !== undefined ? f.x + f.largeur : null
    }
    return ligne.replace(ESPACES, ' ').replace(/\s+/g, ' ').trim()
  })
}

const TITRE = 'bordereau de teletransmission'
const ENTETE_DES_COLONNES = 'facture date prescription numero assure nom beneficiaire naissance total caisse mutuelle assure'

function estUnPied(normalisee: string): boolean {
  const reste = normalisee.replace('realise par televitale', ' ').trim()
  if (reste === '') return normalisee !== ''
  return reste.split(' ').every((j) => /^\d{2}\/\d{2}\/\d{4}$/.test(j) || /^\d{1,3}\/\d{1,3}$/.test(j))
}

interface LigneDuFichier {
  page: number
  originale: string
  normalisee: string
  /** La première ligne de sa page qui ne soit ni vide ni un pied. */
  enTeteDePage: boolean
}

function lignesDuFichier(pages: readonly PageDeTexte[]): LigneDuFichier[] {
  const toutes: LigneDuFichier[] = []
  pages.forEach((page, indice) => {
    const brutes = 'lignes' in page ? page.lignes.map((l) => l.replace(ESPACES, ' ').replace(/\s+/g, ' ').trim()) : lignesDesFragments(page.fragments)
    let premiere = true
    for (const originale of brutes) {
      const normalisee = normaliserLaLigne(originale)
      if (normalisee === '') continue
      const pied = estUnPied(normalisee)
      toutes.push({ page: indice + 1, originale, normalisee, enTeteDePage: premiere && !pied })
      if (!pied) premiere = false
    }
  })
  return toutes
}

/** Le titre et les intitulés nominatifs des colonnes, réduits à leurs lettres (la reconnaissance tolérante, plus bas). */
const TITRE_EN_LETTRES = 'bordereaudeteletransmission'
const INTITULES_NOMINATIFS = ['numeroassure', 'nombeneficiaire', 'prescription', 'naissance'] as const

/**
 * Les lettres d'une ligne normalisée, pour la reconnaissance AU DÉPÔT seulement : les dates et les numéros de page d'un pied
 * ôtés, les confusions ordinaires d'une reconnaissance de caractères ramenées (« 0 » pour « o », « 1 » et « | » pour « l »),
 * puis tout ce qui n'est pas une lettre (espaces, tirets, deux-points). Un prix ne s'ôte pas : « Bordereau de
 * télétransmission 5,00 », la ligne d'un éditeur, garde des lettres de trop et ne fait pas le titre.
 */
function lettresDeLaLigne(normalisee: string): string {
  return normalisee.split(' ').filter((j) => !/^\d{2}\/\d{2}\/\d{4}$/.test(j) && !/^\d{1,3}\/\d{1,3}$/.test(j)).join('')
    .replace(/0/g, 'o').replace(/[1|]/g, 'l').replace(/[^a-z]/g, '')
}

/**
 * LA FORME D'UN BORDEREAU, AU DÉPÔT (lot BOR6, BOR-Q9 (A)) : vrai dès qu'une page du fichier porte l'un de ces signaux, chacun
 * suffisant :
 *   - une ligne qui EST le titre « Bordereau de Teletransmission », ou qui CONTIENT l'en-tête des colonnes (« … Numéro Assuré
 *     Nom Bénéficiaire Naissance … ») — les deux reconnaissances de la lecture ci-dessous, sous la même normalisation ;
 *   - (relecture adverse du 12/12/2026) une ligne dont les LETTRES font le titre (« B0RDEREAU », « Télé-transmission »,
 *     « Bordereau de Teletransmission 1/3 », une césure conditionnelle), ou deux lignes qui se suivent et le font ensemble (un
 *     titre coupé) ;
 *   - (même relecture) les quatre intitulés nominatifs des colonnes — « Numéro Assuré », « Nom Bénéficiaire », « prescription »,
 *     « Naissance » — dans les lettres de la page, dans n'importe quel ordre et sur n'importe quelles lignes : Textract rend une
 *     ligne par cellule d'un tableau, et une page dont la reconnaissance a abîmé le titre ne gardait sinon aucun signal.
 * Aucun autre contrôle (ni le lot, ni les totaux) : un bordereau que la lecture refuserait (mal formé, tronqué) porte les mêmes
 * noms, et se refuse au dépôt de même. Le titre n'est cherché qu'en ligne ENTIÈRE, aux dates et numéros de page près : une
 * facture de logiciel qui vend « l'impression du bordereau de télétransmission », ou le bordereau à son prix, ne se refuse pas
 * (refusDesBordereaux.test.ts et refusDesBordereauxFauxNegatifs.test.ts mesurent les faux positifs). Rend un booléen, jamais
 * une ligne.
 */
export function porteLaFormeDUnBordereau(pages: readonly PageDeTexte[]): boolean {
  const lignes = lignesDuFichier(pages)
  if (lignes.some((l) => l.normalisee === TITRE || l.normalisee.includes(ENTETE_DES_COLONNES))) return true
  const parPage = new Map<number, string[]>()
  for (const l of lignes) {
    const lettres = lettresDeLaLigne(l.normalisee)
    if (lettres === '') continue
    const page = parPage.get(l.page)
    if (page === undefined) parPage.set(l.page, [lettres])
    else page.push(lettres)
  }
  for (const lettres of parPage.values()) {
    for (let i = 0; i < lettres.length; i++) {
      if (lettres[i] === TITRE_EN_LETTRES) return true
      if (i + 1 < lettres.length && lettres[i] + lettres[i + 1] === TITRE_EN_LETTRES) return true
    }
    const toutes = lettres.join('')
    if (INTITULES_NOMINATIFS.every((intitule) => toutes.includes(intitule))) return true
  }
  return false
}
// ── FIN COPIE formeDUnBordereau ──────────────────────────────────────────────────────────────────────────────────────

/** Le code du refus d'une lecture qui a la forme d'un bordereau de télétransmission (BOR6) : lib/extraction.ts le lit. */
const CODE_D_UN_BORDEREAU_LU = "bordereau"

/** Sa phrase : neutre (le cabinet et le client la lisent), elle ne cite rien du document. */
const REFUS_D_UN_BORDEREAU_LU = "Ce document a la forme d'un bordereau de télétransmission : il porte des noms de patients et ne se " +
  "dépose pas au dossier, qui n'est pas hébergé pour des données de santé. Ses totaux s'importent depuis le PDF du bordereau, " +
  "dans la section « Facturé à l'assurance maladie »."

// LE DOCUMENT QUI PORTE UN NUMÉRO DE SÉCURITÉ SOCIALE (PATIENT-DOC-Q1 (A), préparé le 24/12/2026 ; HISTORIQUE.md, « 24/12/2026 —
// PATIENT-DOC-Q1 (A) »). Une feuille de soins, une ordonnance, un décompte de mutuelle ou un état des paiements nominatif passaient
// par cette lecture, puis par le modèle de citation, et leur texte se gardait avec la pièce ; l'application n'est pas hébergée pour
// des données de santé (RGPD.md § 8.7). LEVÉE, une lecture qui porte un numéro de sécurité sociale à clé juste
// (`porteUnNumeroDeSecuriteSociale`, src/lib/numeroDeSecuriteSociale.ts, copiée ci-dessous) se refuse APRÈS Textract et AVANT le
// modèle, comme le bordereau : 422 sous un code, rien de cité ni de rendu, le journal ne disant que le fait. BAISSÉE, la fonction
// d'hier, à l'octet pour ce que le modèle reçoit et ce qui est rendu : la règle ne tourne même pas. Jumelle de
// `REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE` (src/lib/numerosDeSecuriteSocialeDrapeau.ts), que edgeNumerosDeSecuriteSociale.test.ts
// veut égales et joue dans les deux états. Se lève APRÈS receive-email (qui sait alors consigner l'écart), et se rebaisse avant.
const REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE = false

// ── DÉBUT COPIE numeroDeSecuriteSociale ─────────────────────────────────────────────────────────────────────────────────
// LE NUMÉRO DE SÉCURITÉ SOCIALE DANS UNE LECTURE (PATIENT-DOC-Q1 (A)). Ce bloc est copié À L'IDENTIQUE dans extract-piece, qui
// refuse, sa constante levée, le document dont la lecture porte un numéro d'inscription au répertoire (NIR) à clé juste ;
// numeroDeSecuriteSocialeCopie.test.ts compare la copie au caractère près et l'exécute contre l'original. Rien n'en sort qu'un
// compte : jamais un numéro, ni un morceau de ligne qu'un journal porterait.
//
// La forme (cahier technique de la DSN, GIP-MDS, 2022.1, rubrique S21.G00.30.001) : SAAMMDDCCCNNN, puis la clé, 97 moins le reste
// de la division du nombre par 97. S vaut 1 ou 2, ou 7 ou 8 pour un numéro provisoire d'une Cpam ; MM, 01 à 12, 20, 30 à 42 ou 50
// à 99 ; DD, 01 à 99, ou 2A et 2B, lus 19 et 18 pour la clé ; CCC et NNN, 001 à 999 ; jamais plus de cinq 9 à la fin du corps,
// ce qui écarte aussi 1999999999999 et 2999999999999 (CCH-13, CCH-16).
//
// Quatre dispositions, et elles seules, chacune isolée de ce qui l'entoure : les quinze caractères d'un bloc ; les treize du
// corps, puis la clé après une espace ou un tiret ; les sept groupes 1, 2, 2, 2, 3, 3 et 2 séparés par une même espace, un même
// point ou un même tiret (la clé, aussi après « - ») ; les cases d'un formulaire, un caractère par case séparé d'une espace. Une
// suite collée à une autre par un trait d'union, une barre, un point ou une virgule (une référence, un montant) n'est pas un
// numéro ; des cases dans une suite plus longue de chiffres isolés non plus.

/** Le corps de treize caractères (2A et 2B compris) et sa clé de deux chiffres : un NIR à clé juste ? */
function nirAClefJuste(corps: string, cle: string): boolean {
  if (!/^[1278]\d{4}(?:\d{2}|2[AB])\d{6}$/.test(corps) || !/^\d{2}$/.test(cle)) return false
  const mois = Number(corps.slice(3, 5))
  if (!((mois >= 1 && mois <= 12) || mois === 20 || (mois >= 30 && mois <= 42) || mois >= 50)) return false
  const departement = corps.slice(5, 7)
  if (departement === "00" || corps.slice(7, 10) === "000" || corps.slice(10, 13) === "000" || /9{6}$/.test(corps)) return false
  const chiffres = corps.slice(0, 5) + (departement === "2A" ? "19" : departement === "2B" ? "18" : departement) + corps.slice(7)
  let reste = 0
  for (const c of chiffres) reste = (reste * 10 + Number(c)) % 97
  return Number(cle) === 97 - reste
}

/** Une suite de lettres ou de chiffres d'une ligne, et ce qui la sépare de la précédente (ou du début de la ligne). */
interface Morceau { texte: string; avant: string }

/** Les morceaux d'une ligne, et ce qui suit le dernier. Toute espace vaut une espace, tout tiret un trait d'union. */
function morceauxDeLaLigne(ligne: string): { morceaux: Morceau[]; queue: string } {
  // « º » et « ª », que l'écriture « Nº » colle au numéro, séparent comme « ° ».
  const texte = ligne.replace(/\s/g, " ").replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[ºª]/g, " ")
  const morceaux: Morceau[] = []
  let fin = 0
  for (const m of texte.matchAll(/[\p{L}\p{N}]+/gu)) {
    const debut = m.index ?? 0
    morceaux.push({ texte: m[0], avant: texte.slice(fin, debut) })
    fin = debut + m[0].length
  }
  return { morceaux, queue: texte.slice(fin) }
}

/** Ce qui colle deux morceaux en un seul nombre ou une seule référence : un seul signe, sans espace. */
const LIEN = /^[-/._,'’]$/
/** Ce qui peut précéder la clé : une à trois espaces, ou un tiret entouré ou non d'une espace. */
const AVANT_LA_CLE = /^(?: {1,3}| ?- ?)$/
const UN_CHIFFRE = /^\d$/

/** Les numéros des morceaux d'une ligne, ajoutés à `vus` (corps et clé, jamais rendus) ; vrai dès qu'un est trouvé. */
function relever(morceaux: readonly Morceau[], queue: string, vus: Set<string>): boolean {
  const n = morceaux.length
  const apres = (j: number) => (j + 1 < n ? morceaux[j + 1].avant : queue)
  // Isolé : ni collé par un lien au morceau d'avant ou d'après.
  const isole = (i: number, j: number) => !(i > 0 && LIEN.test(morceaux[i].avant)) && !(j + 1 < n && LIEN.test(apres(j)))
  const garder = (corps: string, cle: string) => {
    if (!nirAClefJuste(corps, cle)) return false
    vus.add(corps + cle)
    return true
  }
  let trouve = false
  for (let i = 0; i < n; i++) {
    const t = morceaux[i].texte
    // Les quinze caractères d'un bloc.
    if (t.length === 15 && isole(i, i) && garder(t.slice(0, 13), t.slice(13))) trouve = true
    // Le corps, puis la clé.
    if (t.length === 13 && i + 1 < n && AVANT_LA_CLE.test(morceaux[i + 1].avant) && isole(i, i + 1)
      && garder(t, morceaux[i + 1].texte)) trouve = true
    // Les sept groupes, sous un même séparateur.
    if (t.length === 1 && i + 6 < n) {
      const groupes = morceaux.slice(i, i + 7)
      const separateur = groupes[1].avant
      if ((separateur === " " || separateur === "." || separateur === "-")
        && groupes.map((g) => g.texte.length).join() === "1,2,2,2,3,3,2"
        && groupes.slice(2, 6).every((g) => g.avant === separateur)
        && (groupes[6].avant === separateur || AVANT_LA_CLE.test(groupes[6].avant)) && isole(i, i + 6)
        && garder(groupes.slice(0, 6).map((g) => g.texte).join(""), groupes[6].texte)) trouve = true
    }
    // Les cases d'un formulaire : treize caractères isolés, puis la clé en deux cases ou d'un bloc ; ni précédés ni suivis d'un
    // chiffre isolé (une suite plus longue n'est pas un numéro).
    if (t.length === 1 && i + 13 < n && !(i > 0 && morceaux[i].avant === " " && UN_CHIFFRE.test(morceaux[i - 1].texte))) {
      const cases = morceaux.slice(i, i + 13)
      if (cases.every((c, k) => c.texte.length === 1 && (k === 0 || c.avant === " "))) {
        const corps = cases.map((c) => c.texte).join("")
        const k = i + 13
        const enDeuxCases = k + 1 < n && morceaux[k].texte.length === 1 && morceaux[k + 1].texte.length === 1
          && morceaux[k + 1].avant === " "
        const fin = enDeuxCases ? k + 1 : k
        const cle = enDeuxCases ? morceaux[k].texte + morceaux[k + 1].texte : morceaux[k].texte
        if (AVANT_LA_CLE.test(morceaux[k].avant) && isole(i, fin)
          && !(fin + 1 < n && apres(fin) === " " && UN_CHIFFRE.test(morceaux[fin + 1].texte))
          && garder(corps, cle)) trouve = true
      }
    }
  }
  return trouve
}

/** Le nombre de numéros de sécurité sociale DISTINCTS, à clé juste, que portent ces lignes de lecture ; jamais lesquels. */
export function nombreDeNumerosDeSecuriteSociale(lignes: readonly string[]): number {
  const vus = new Set<string>()
  for (const ligne of lignes) {
    const { morceaux, queue } = morceauxDeLaLigne(ligne)
    relever(morceaux, queue, vus)
  }
  return vus.size
}

/** Vrai dès que ces lignes de lecture portent un numéro de sécurité sociale à clé juste. */
export function porteUnNumeroDeSecuriteSociale(lignes: readonly string[]): boolean {
  const vus = new Set<string>()
  for (const ligne of lignes) {
    const { morceaux, queue } = morceauxDeLaLigne(ligne)
    if (relever(morceaux, queue, vus)) return true
  }
  return false
}
// ── FIN COPIE numeroDeSecuriteSociale ───────────────────────────────────────────────────────────────────────────────────

/** Le code de ce refus (lib/refusDesNumerosDeSecuriteSociale.ts le redit) : la raison même de l'écart à la réception. */
const CODE_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU = "numero_de_securite_sociale"

/** Sa phrase : neutre (le cabinet et le client la lisent), elle ne cite rien du document, ni le numéro. */
const REFUS_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU = "Ce document porte un numéro de sécurité sociale : il peut porter des données de " +
  "santé, et ne se dépose pas au dossier, qui n'est pas hébergé pour elles. Rien n'en est rendu."

// ── DÉBUT COPIE titreDeFacture ───────────────────────────────────────────────────────────────────────────────────────
// LE NOM QUE SE DONNE UNE FACTURE L'EMPORTE SUR UN MOT CROISÉ DANS SON TEXTE (relecture du 04/11/2026, D4 ; PIECES-Q3, sur la
// recommandation). `classifieDocument` (extract-piece) cherchait ses mots dans le texte entier : « Votre attestation
// d'assurance est jointe » faisait d'une prime de responsabilité civile une attestation, « déclarations sociales (URSSAF,
// CARPIMKO) » des honoraires de l'expert-comptable un appel de cotisation, « Solde précédent » une facture de téléphone un
// relevé de banque — rangées dans Documents, hors de la 2035, sans justificatif pour le débit qui les paie. Un document dont
// l'une des premières lignes COMMENCE par « FACTURE » ou « NOTE D'HONORAIRES », et qui imprime un montant, est une facture.
//
// L'original vit ici ; il est copié À L'IDENTIQUE dans extract-piece, auto-portée, et titreDeFactureCopie.test.ts compare la
// copie au caractère près et l'exécute contre l'original. L'onglet Documents s'en sert aussi, sur le texte lu d'un document
// déjà rangé, pour dire « Facture probable » là où la lecture d'hier s'est trompée.

/**
 * Combien de lignes, en ordre de lecture, portent le titre : l'en-tête du fournisseur (nom, adresse, SIRET) passe souvent
 * avant le mot « FACTURE », imprimé à droite, que Textract lit après la colonne de gauche.
 */
export const LIGNES_DU_TITRE = 10

/**
 * Une ligne qui COMMENCE par le nom que se donne une facture — « FACTURE N° 25-118 », « Facture du 05/03/2025 », « Votre
 * facture », « Note d'honoraires » —, jamais « FACTURE CARTE » ni « FACTURE CB », libellés d'opération d'un relevé de banque.
 * Un mot du milieu d'une ligne (« LOT de 2 Factures », « paiement de la facture ») ne compte pas.
 */
const LIGNE_DE_TITRE_FACTURE = /^(VOTRE\s+)?(FACTURE|NOTE\s+D\W?\s*HONORAIRES)\b(?!\s+(CARTE|CB)\b)/

/** Un montant imprimé, à deux décimales : une facture en porte au moins un, un courrier qui la cite pas forcément. */
const MONTANT_IMPRIME = /\d[.,]\d{2}(?!\d)/

/** Le document se donne-t-il pour une facture, dans son titre, et imprime-t-il un montant ? */
export function titreDeFacture(lignes: readonly string[]): boolean {
  const titre = lignes.slice(0, LIGNES_DU_TITRE).map((ligne) => ligne.trim().toUpperCase())
  return titre.some((ligne) => LIGNE_DE_TITRE_FACTURE.test(ligne)) && lignes.some((ligne) => MONTANT_IMPRIME.test(ligne))
}
// ── FIN COPIE titreDeFacture ─────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT COPIE classificationDuDocument ───────────────────────────────────────────────────────────────────────────────────
// LA CLASSIFICATION PROPRE D'UN DOCUMENT LU (GARD-Q2 (A), 02/12/2026). `classifieDocument` décide, sur le texte que Textract a
// lu, si un document reste en PIÈCES (une facture, un bordereau de recette) ou part dans l'archive Documents (un relevé, un appel
// de cotisation, une attestation, un relevé d'activité ou d'épargne). Elle vivait dans extract-piece, hors de tout bloc copié :
// ses marqueurs et son seuil ne se gardaient que par une extraction ad hoc. L'original vit ici ; il est copié À L'IDENTIQUE dans
// extract-piece, auto-portée, juste après le bloc `titreDeFacture` dont il se sert, et classificationDuDocumentCopie.test.ts
// compare la copie au caractère près et l'exécute contre l'original. Rien de son comportement ne change.

// "facture" et "facture_vente" restent en PIÈCES, les autres partent dans l'archive Documents — c'est
// `orientationDe` (src/lib/extraction.ts) qui porte cette répartition côté application.
export type ClassificationDocument = "releve_bancaire" | "cotisation" | "attestation" | "autre" | "facture" | "facture_vente"

// Repère les documents qui ne sont pas des factures d'achat/vente avant même l'extraction HT/TVA/TTC —
// sur mots-clés caractéristiques cherchés dans le texte OCR brut (ces documents n'ont justement pas de
// champs de facture reconnus par Textract, donc pas de SummaryFields exploitables pour les distinguer).
// Aucun appel Textract supplémentaire : réutilise le même texte que la ventilation TVA ci-dessus. Le
// repli par défaut reste "facture" — en cas de doute, mieux vaut une pièce à vérifier qu'un document
// classé à tort dans une archive où personne ne relit les montants.
// Constaté sur un relevé Caisse d'Épargne réel : la mention explicite "relevé de compte" n'apparaît
// pas forcément (remplacée par "SYNTHESE DE VOTRE COMPTE" / "RESUME D'ACTIVITE" / "SOLDE PRECEDENT"
// selon la banque). Les codes d'opération ("VIR SEPA", "PRLV") sont un signal plus fiable mais peuvent
// apparaître une fois isolément sur une facture (conditions de paiement) — on exige plusieurs
// occurrences plutôt qu'une seule pour éviter un faux positif.
//
// DEUX FAMILLES DEPUIS LE 04/11/2026 (relecture, D4). Le nom du compte (« relevé de compte », « synthèse de votre compte »,
// « résumé d'activité ») ne s'imprime que sur un relevé, et passe avant tout. Un SOLDE (« solde précédent », « solde
// créditeur ») s'imprime aussi sur une facture de téléphone ou d'énergie, qui rappelle le solde de l'abonné : il ne vaut
// relevé que pour un document qui ne se donne pas pour une facture (`titreDeFacture`, plus bas).
const MARQUEURS_RELEVE_BANCAIRE = [
  /RELEV[EÉ]\s+DE\s+COMPTE/,
  /SYNTH[EÈ]SE\s+DE\s+VOTRE\s+COMPTE/,
  /R[EÉ]SUM[EÉ]\s+D.?ACTIVIT[EÉ]/,
]
const MARQUEURS_SOLDE = [
  /SOLDE\s+(CR[EÉ]DITEUR|D[EÉ]BITEUR|PR[EÉ]C[EÉ]DENT)/,
]

// Un APPEL DE COTISATION SOCIALE : l'organisme ET l'appel (ou l'échéancier), jamais l'un des deux seul (relecture du
// 04/11/2026, D4). « URSSAF » se lit sur les honoraires de l'expert-comptable qui fait les déclarations sociales, et
// « appel de cotisation » sur la cotisation à l'Ordre ou à un syndicat — une DÉPENSE, qu'aucune échéance de l'onglet
// Cotisations ne porte. Les cotisations sociales et provisionnelles, nommées comme telles, restent un marqueur à elles
// seules : elles ne s'impriment que sur un document de caisse. Les caisses de retraite des professions libérales de santé
// (CARPIMKO, CARMF, CARCDSF, CAVP) et la CIPAV y sont toutes : un appel de la CARMF restait une pièce d'achat (relecture adverse
// du 26/12/2026). Un mot entier pour les sigles courts, qu'un autre mot pourrait contenir. « APPEL » aussi (relecture adverse
// du 01/01/2027) : « Rappel : tout retard de paiement… », « appeler le cabinet » faisaient d'une facture qui cite l'URSSAF un appel
// de cotisation. Le `\b` de JavaScript n'est pas Unicode : « appelé » passe encore, ce qui reste un appel ; devant « É », il ne
// borne rien, et « échéancier » se cherche comme hier.
const ORGANISMES_SOCIAUX = /URSSAF|CARPIMKO|\bCARMF\b|\bCARCDSF\b|\bCIPAV\b|\bCAVP\b/
const APPEL_OU_ECHEANCIER = /\bAPPELS?\b|[EÉ]CH[EÉ]ANCIER/
const COTISATIONS_SOCIALES = /COTISATIONS?\s+(SOCIALES?|PROVISIONNELLES?)/

// Relevés d'ACTIVITÉ de l'Assurance Maladie (SNIR, relevé individuel d'activité et de prescriptions,
// relevé d'honoraires). Ce sont des états de ce que le praticien a facturé — jamais une dépense.
// Constaté en production : trois d'entre eux dormaient dans les Pièces du dossier test, statut « à
// valider », dont un à 52 357 € que l'OCR avait pris pour un montant de facture. Le jour où un
// opérateur leur donne une catégorie, les charges du dossier gonflent d'autant.
const MARQUEURS_RELEVE_ACTIVITE = [
  /RELEV[EÉ]\s+INDIVIDUEL\s+D.ACTIVIT[EÉ]/,
  /RELEV[EÉ]\s+D.HONORAIRES/,
  /\bSNIR\b/,
]

// Relevés de SITUATION d'un contrat d'épargne (assurance vie, épargne retraite, retraite
// professionnelle supplémentaire). Un relevé de situation donne un CAPITAL, pas un versement : ce
// n'est ni une charge ni une preuve de cotisation déductible — celle-ci passe par un avis de
// versement. Quatre d'entre eux étaient en Pièces pour 21 208 €.
//
// Volontairement fondés sur « relevé … de situation » et sur les libellés de produit, jamais sur le
// seul mot « assurance vie » : il figure aussi sur de vraies factures de courtier.
const MARQUEURS_SITUATION_EPARGNE = [
  /RELEV[EÉ]\s+(ANNUEL\s+|TRIMESTRIEL\s+)?(DE\s+)?SITUATION/,
  /[EÉ]PARGNE\s+RETRAITE/,
  /RETRAITE\s+PROFESSIONNELLE\s+SUPPL[EÉ]MENTAIRE/,
]

// Bordereau de télétransmission : le récapitulatif d'un lot de feuilles de soins électroniques envoyé
// à l'Assurance Maladie et aux mutuelles. C'est ce que le praticien a FACTURÉ, donc une pièce de
// RECETTE — la seule famille reconnue ici qui reste en Pièces sans être un achat.
//
// Le danger est double et silencieux : classé en achat (le défaut de tous les dépôts), son montant
// part en charge, et la recette qu'il justifie n'est comptée nulle part. Un même euro compte alors
// deux fois à l'envers dans le résultat.
//
// Le nom du document est réglementaire (SESAM-Vitale) et commun à tous les logiciels de facturation
// professionnels, contrairement à la mise en page : c'est donc lui, et lui seul, qui sert de marqueur.
// Les libellés propres à un éditeur (« LOT NON SECURISE », « Réalisé par ... ») sont volontairement
// écartés — ils ne diraient rien du bordereau du confrère qui utilise un autre logiciel. Ajouter une
// variante suppose de l'avoir lue sur un vrai document, jamais devinée.
const MARQUEURS_RECETTE = [
  /BORDEREAU\s+DE\s+T[EÉ]L[EÉ]TRANSMISSION/,
]

// Le SEUIL des codes d'opération bancaire (« VIR SEPA », « PRLV ») qui fait d'un document un relevé, sans le nom du compte : une
// facture en cite un ou deux (ses conditions de paiement, un rappel de prélèvement), un relevé bien davantage.
export const OCCURRENCES_D_UN_RELEVE = 3

export function classifieDocument(lignes: string[]): ClassificationDocument {
  const texte = lignes.join(" ").toUpperCase()
  const occurrencesOperationsBancaires = (texte.match(/VIR SEPA|PRLV\b/g) ?? []).length
  // En premier, volontairement : ce marqueur porte sur le TITRE du document, le signal le plus
  // spécifique de toute la fonction. Un mot-clé croisé au fil d'un long texte OCR (« attestation »
  // dans une mention de bas de page, un « PRLV » dans un libellé de règlement) ne doit pas primer sur
  // le nom que le document se donne lui-même — d'autant qu'ici l'erreur ne déclasse pas une pièce vers
  // une archive, elle perd une recette.
  if (MARQUEURS_RECETTE.some((m) => m.test(texte))) {
    return "facture_vente"
  }
  if (MARQUEURS_RELEVE_BANCAIRE.some((m) => m.test(texte)) || occurrencesOperationsBancaires >= OCCURRENCES_D_UN_RELEVE) {
    return "releve_bancaire"
  }
  // LE NOM QUE SE DONNE UNE FACTURE L'EMPORTE sur tout mot croisé plus loin (relecture du 04/11/2026, D4 ; voir le bloc
  // `titreDeFacture`) : une « attestation jointe », un « solde précédent », une « URSSAF » citée ne la sortent plus des
  // pièces. Après le bordereau et le nom d'un compte bancaire seulement, qui sont eux aussi le titre de leur document.
  if (titreDeFacture(lignes)) {
    return "facture"
  }
  if (MARQUEURS_SOLDE.some((m) => m.test(texte))) {
    return "releve_bancaire"
  }
  if ((ORGANISMES_SOCIAUX.test(texte) && APPEL_OU_ECHEANCIER.test(texte)) || COTISATIONS_SOCIALES.test(texte)) {
    return "cotisation"
  }
  // APRÈS les cotisations, volontairement : un courrier URSSAF parle lui aussi de « situation », et
  // c'est bien un appel de cotisation qu'il faut y voir, pas un relevé d'épargne.
  if (MARQUEURS_RELEVE_ACTIVITE.some((m) => m.test(texte)) || MARQUEURS_SITUATION_EPARGNE.some((m) => m.test(texte))) {
    return "autre"
  }
  // Constaté sur un avis de situation d'impôt réel : cet en-tête apparaît sur tout document officiel de
  // l'administration fiscale (avis d'impôt, taxe foncière, CFE...) — jamais sur une vraie facture.
  // Catégorie "attestation" la plus proche déjà existante, faute d'un poste dédié à ces documents.
  if (/ATTESTATION|CERTIFICAT\s+DE|[EÉ]CH[EÉ]ANCIER\s+ANNUEL|DIRECTION\s+G[EÉ]N[EÉ]RALE\s+DES\s+FINANCES\s+PUBLIQUES/.test(texte)) {
    return "attestation"
  }
  return "facture"
}
// ── FIN COPIE classificationDuDocument ─────────────────────────────────────────────────────────────────────────────────────

// Formulaire 2035 réel (généré par un logiciel comptable) : le formulaire précise "Ne portez qu'une
// somme par ligne (ne pas porter les centimes)" — les montants sont des entiers, jamais de virgule,
// avec l'espace comme séparateur de milliers. Uniquement des chiffres/espaces, donc, contrairement au
// motif décimal utilisé pour une facture.
const MONTANT_2035_REGEX = /^\d[\d\s]{0,9}$/

function parseMontant2035(raw: string): number | null {
  const n = parseInt(raw.replace(/\s/g, ""), 10)
  return Number.isNaN(n) ? null : n
}

// Cherche un montant sur la ligne d'un libellé donné (fin de ligne, cas d'un formulaire qui imprime
// "Libellé ... 12 345" sur une seule ligne visuelle) ou sur l'une des 2 lignes suivantes (cas où l'OCR
// sépare libellé et montant). Renvoie null plutôt qu'un mauvais numéro si rien de net — sur un
// formulaire aussi dense qu'une 2035, mieux vaut laisser le champ vide à compléter à la main que
// remonter un chiffre pris au hasard dans la grille.
function montantApresLibelle(lignes: string[], libelleRegex: RegExp): number | null {
  for (let i = 0; i < lignes.length; i++) {
    if (!libelleRegex.test(lignes[i])) continue
    const surLaLigne = lignes[i].match(/(\d[\d\s]{0,9})\s*$/)
    if (surLaLigne) {
      const montant = parseMontant2035(surLaLigne[1])
      if (montant != null) return montant
    }
    for (const suivante of lignes.slice(i + 1, i + 3)) {
      if (MONTANT_2035_REGEX.test(suivante.trim())) {
        const montant = parseMontant2035(suivante.trim())
        if (montant != null) return montant
      }
    }
  }
  return null
}

// Diagnostic temporaire : la ligne où un libellé a matché, plus les 4 suivantes — pour voir le vrai
// découpage en lignes que Textract produit sur un cas réel (une 2035 est une grille dense où le
// premier essai a remonté un numéro de ligne du formulaire au lieu d'un montant), plutôt que deviner
// un nouveau motif à l'aveugle. À retirer une fois le motif confirmé sur un cas réel.
function contexteAutourLibelle(lignes: string[], libelleRegex: RegExp): string[] {
  const contexte: string[] = []
  for (let i = 0; i < lignes.length; i++) {
    if (!libelleRegex.test(lignes[i])) continue
    contexte.push(`[${i}] ${lignes[i]}`, ...lignes.slice(i + 1, i + 5).map((l, j) => `[${i + 1 + j}] ${l}`))
  }
  return contexte
}

// Lecture best-effort d'une ancienne déclaration 2035 (revenus non commerciaux), pour préremplir le
// repère annuel de l'onglet Estimation sans ressaisir les chiffres à la main. Toujours à vérifier
// contre le document affiché : ce formulaire est une grille dense, moins linéaire qu'une facture ou
// un relevé, donc moins fiable que le reste de l'extraction.
//
// Confirmé sur un cas réel (diagnostic) : "Recettes (brutes|encaissées)" est un mauvais repère — le
// motif matche aussi "Montant de la TVA afférente aux recettes brutes" plus bas dans le formulaire, et
// la case AA elle-même (juste après le libellé "Recettes encaissées...") peut porter un montant très
// inférieur au vrai CA (2 € constaté, alors que "Montant net des recettes" donnait le bon chiffre
// juste après). "Montant net des recettes" (case AD) s'est révélé fiable et sans ambiguïté — on s'y
// tient plutôt que de deviner un repli supplémentaire non vérifié.
function lectureDeclaration2035(lignes: string[]): {
  recettes: number | null
  charges_sociales_personnelles: number | null
  resultat: number | null
  _diag_2035?: string[]
  _diag_resultat?: string[]
} {
  const recettes = montantApresLibelle(lignes, /MONTANT\s+NET\s+DES\s+RECETTES/i)
  const chargesSociales = montantApresLibelle(lignes, /CHARGES\s+SOCIALES\s+PERSONNELLES/i)

  // Confirmé sur un cas réel (diagnostic) : la première occurrence de "Bénéfice" dans le document est
  // bien la bonne — le chiffre de la page de garde ("1- Résultat fiscal") et celui du détail du calcul
  // ("Bénéfice (ligne 38 – ligne 45)") plus loin donnent la même valeur. Les autres mentions de
  // "Bénéfice" (case à cocher d'exonération, société civile de moyens...) arrivent toutes après dans
  // le document, donc jamais rencontrées en premier. Repli sur "Déficit" (négatif) si le client est en
  // perte plutôt qu'en bénéfice — jamais les deux à la fois sur une même déclaration.
  const benefice = montantApresLibelle(lignes, /B[EÉ]N[EÉ]FICE/i)
  const deficit = benefice == null ? montantApresLibelle(lignes, /D[EÉ]FICIT/i) : null
  const resultat = benefice ?? (deficit != null ? -deficit : null)

  return {
    recettes,
    charges_sociales_personnelles: chargesSociales,
    resultat,
    // Diagnostic temporaire : uniquement si le montant correspondant reste introuvable — même logique
    // que le repli TVA texte brut, pour ajuster sur un cas réel plutôt qu'à l'aveugle.
    ...(recettes == null || chargesSociales == null
      ? {
          _diag_2035: [
            ...contexteAutourLibelle(lignes, /MONTANT\s+NET\s+DES\s+RECETTES/i),
            ...contexteAutourLibelle(lignes, /CHARGES\s+SOCIALES\s+PERSONNELLES/i),
          ],
        }
      : {}),
    ...(resultat == null
      ? {
          _diag_resultat: [
            ...contexteAutourLibelle(lignes, /R[EÉ]SULTAT\s+FISCAL/i),
            ...contexteAutourLibelle(lignes, /B[EÉ]N[EÉ]FICE/i),
            ...contexteAutourLibelle(lignes, /D[EÉ]FICIT/i),
          ],
        }
      : {}),
  }
}

const MOIS_FR: Record<string, string> = {
  JANVIER: "01", "FÉVRIER": "02", FEVRIER: "02", MARS: "03", AVRIL: "04", MAI: "05", JUIN: "06",
  JUILLET: "07", AOUT: "08", "AOÛT": "08", SEPTEMBRE: "09", OCTOBRE: "10", NOVEMBRE: "11",
  "DÉCEMBRE": "12", DECEMBRE: "12",
}

// Format CARPIMKO réel : "10 JUILLET 2023  1191,00 EUROS", une ligne (jour mois année montant EUROS)
// par échéance — cherché sur le texte joint plutôt que ligne par ligne, faute de savoir si Textract
// regroupe une échéance sur une seule ligne ou la scinde. Un éventuel échéancier "PRÉVISIONNEL" (année
// suivante, pas encore un appel officiel) n'est plus exclu : la caisse le prélève en pratique dès les
// premiers mois de l'année suivante, donc remonté comme les autres mais marqué "previsionnel" pour ne
// pas le confondre avec un montant définitif — corrigé automatiquement quand l'appel définitif arrive
// (voir CotisationsTab.creerEcheancesProposees côté client).
function lectureEcheancierEnLigne(lignes: string[]): { date: string; montant: number; previsionnel: boolean }[] {
  const texte = lignes.join(" ")
  // Sans tenir à l'accent (25/12/2026) : une lecture qui l'a perdu marquait la suite comme un appel définitif.
  const idxPrevisionnel = texte.search(/PR[EÉ]VISIONNEL/i)
  // Le début de chaque ligne de Textract dans le texte joint : le libellé d'une suite se lit sur SA ligne.
  const debuts: number[] = []
  let position = 0
  for (const ligne of lignes) { debuts.push(position); position += ligne.length + 1 }

  const regex = /(\d{1,2})\s+(JANVIER|F[EÉ]VRIER|MARS|AVRIL|MAI|JUIN|JUILLET|AO[UÛ]T|SEPTEMBRE|OCTOBRE|NOVEMBRE|D[EÉ]CEMBRE)\s+(\d{4})\s+(\d[\d\s]*,\d{2})\s*EUROS/gi
  const echeances: { date: string; montant: number; previsionnel: boolean }[] = []
  let m: RegExpExecArray | null
  while ((m = regex.exec(texte))) {
    if (libelleHorsEcheance(texte, debuts, m.index)) continue
    const mois = MOIS_FR[m[2].toUpperCase()]
    const montant = parseFloat(m[4].replace(/\s/g, "").replace(",", "."))
    const date = mois ? dateDuCalendrier(+m[3], +mois, +m[1]) : null
    // Un montant nul n'est pas une échéance (25/12/2026).
    if (date && !Number.isNaN(montant) && montant > 0) {
      echeances.push({ date, montant, previsionnel: idxPrevisionnel !== -1 && m.index >= idxPrevisionnel })
    }
  }
  return sansDoublon(echeances)
}

// CE QUI PRÉCÈDE UNE DATE SUR SA LIGNE DIT SI C'EST UNE ÉCHÉANCE (25/12/2026, src/lib/edgeFormesDesAvisDeCotisation.test.ts). Un
// avis imprime sous la même forme « jour MOIS année montant EUROS » la date de son édition, le solde antérieur, la date limite de
// paiement et le total : chacun se proposait comme une échéance. Le libellé se lit sur la ligne de Textract où la date commence,
// après le dernier montant en euros de cette ligne (une ligne qui réunit un total et une échéance garde l'échéance), jamais sur
// une autre ligne : un en-tête « DATES LIMITES DE PAIEMENT » au-dessus du tableau ne tait aucune de ses lignes. « Prélèvement le »
// reste une échéance. Un solde n'est tu que sans « prélev… » sur sa ligne (relecture adverse du 25/12/2026) : « Solde de
// régularisation prélevé le 05 NOVEMBRE » est un prélèvement, « Solde antérieur au 31 DÉCEMBRE » un état du compte ; un total,
// une date limite, une édition, un cumul ou un arrêté restent tus, prélèvement nommé ou non (« Total prélevé au … »). « Édit » ne
// compte qu'en début de mot (relecture adverse du 26/12/2026) : il se trouvait dans « CRÉDIT » et « MÉDITERRANÉE », et le
// prélèvement nommé par sa banque se taisait ; la borne couvre les minuscules, que le drapeau /i lit aussi.
const LIBELLE_HORS_ECHEANCE = /TOTAL|LIMITE|(?<![A-Za-zÀ-ÿ])[EÉ]DIT|CUMUL|ARR[EÊ]T[EÉ]/i
const SOLDE = /SOLDE/i
const PRELEVEMENT = /PR[EÉ]L[EÈÉ]V/i
function libelleHorsEcheance(texte: string, debuts: readonly number[], index: number): boolean {
  // Le début de la ligne de la date, par dichotomie (relecture adverse du 25/12/2026) : le parcours de toutes les lignes pour
  // chaque date coûtait près d'une demi-seconde de plus sur un texte de 200 000 caractères, et la lecture tourne sur tout document.
  let bas = 0
  let haut = debuts.length - 1
  while (bas < haut) {
    const milieu = (bas + haut + 1) >> 1
    if (debuts[milieu] <= index) bas = milieu; else haut = milieu - 1
  }
  const avant = texte.slice(debuts[bas] ?? 0, index)
  const dernierMontant = avant.toUpperCase().lastIndexOf("EUROS")
  const libelle = dernierMontant === -1 ? avant : avant.slice(dernierMontant + 5)
  return LIBELLE_HORS_ECHEANCE.test(libelle) || (SOLDE.test(libelle) && !PRELEVEMENT.test(libelle))
}

// Jamais deux fois la même (date, montant) : un avis qui redit une échéance dans un récapitulatif la proposait deux fois. La
// première lecture reste, avec sa marque « prévisionnel ».
function sansDoublon(echeances: { date: string; montant: number; previsionnel: boolean }[]): { date: string; montant: number; previsionnel: boolean }[] {
  const vues = new Set<string>()
  return echeances.filter((e) => {
    const cle = `${e.date}|${e.montant}`
    if (vues.has(cle)) return false
    vues.add(cle)
    return true
  })
}

const JOUR_MOIS_REGEX = /^(\d{1,2})\s+(JANVIER|F[EÉ]VRIER|MARS|AVRIL|MAI|JUIN|JUILLET|AO[UÛ]T|SEPTEMBRE|OCTOBRE|NOVEMBRE|D[EÉ]CEMBRE)$/i
const MONTANT_EUROS_REGEX = /^([\d\s]+,\d{2})\s*€?$/

function montantEuros(ligne?: string): number | null {
  if (!ligne) return null
  const m = ligne.trim().match(MONTANT_EUROS_REGEX)
  if (!m) return null
  const n = parseFloat(m[1].replace(/\s/g, "").replace(",", "."))
  return Number.isNaN(n) ? null : n
}

// Format URSSAF réel (courrier de régularisation) : le tableau imprime une ligne "jour mois" (sans
// année, ex. "05 janvier"), suivie de 3 lignes de montants dans un ordre fixe — régularisation,
// cotisations provisionnelles, montant restant à payer. La 3e ligne (montant restant à payer) est le
// bon montant, sauf pour les mois déjà passés à la date du courrier où elle affiche "/" (déjà réglé
// au montant provisionnel d'origine) : on retombe alors sur la 2e ligne, toujours renseignée.
// L'année est prise sur l'en-tête "ÉCHÉANCIER DE COTISATIONS <année>", absente de la ligne de date.
function lectureEcheancierParLignes(lignes: string[]): { date: string; montant: number; previsionnel: boolean }[] {
  // L'année n'est que celle de l'en-tête (25/12/2026) : deux en-têtes d'années différentes (un tableau de l'année et un de la
  // suivante), et l'année de chaque ligne n'est plus sûre — la lecture se tait. Le même en-tête répété en haut des pages, non.
  const annees = new Set([...lignes.join(" ").matchAll(/[EÉ]CH[EÉ]ANCIER\s+DE\s+COTISATIONS\s+(\d{4})/gi)].map((a) => a[1]))
  if (annees.size !== 1) return []
  const [annee] = annees

  // Ce format (courrier de régularisation URSSAF) n'a pas de section "PRÉVISIONNEL" séparée comme
  // CARPIMKO — chaque échéance de ce tableau est déjà un montant à payer, jamais une estimation.
  const echeances: { date: string; montant: number; previsionnel: boolean }[] = []
  let moisPrecedent = 0
  for (let i = 0; i < lignes.length; i++) {
    const m = lignes[i].trim().match(JOUR_MOIS_REGEX)
    if (!m) continue
    const mois = MOIS_FR[m[2].toUpperCase()]
    if (!mois) continue
    const montant = montantDeLaLigne(lignes, i)
    if (montant == null) continue
    // Un mois qui recule (décembre puis janvier) : une année à cheval, que l'en-tête seul ne date pas. Tout se tait.
    if (+mois < moisPrecedent) return []
    moisPrecedent = +mois
    const date = dateDuCalendrier(+annee, +mois, +m[1])
    if (date) echeances.push({ date, montant, previsionnel: false })
  }
  return sansDoublon(echeances)
}

// Le reste à payer (la 3e ligne après la date), sinon la provision (la 2e) à la place d'un « / » (le mois déjà réglé) ou d'une
// cellule que Textract n'a pas rendue (la ligne suivante, une date ou « Total », une ligne sans chiffre — un pied de tableau,
// une phrase : la dernière ligne d'un tableau à deux montants, relecture adverse du 25/12/2026 —, ou la fin du texte). Un reste
// nul, négatif (une régularisation créditrice), dit « Néant » ou d'un tiret, ou d'une autre forme (« 110,00 € CR ») ne propose
// rien (25/12/2026) : la provision le remplaçait, et l'écran proposait un prélèvement que l'avis ne fait pas.
const MONTANT_NEGATIF_REGEX = /^[-−–]\s*[\d\s]+,\d{2}\s*€?$/
// Un reste à payer dit sans chiffre : rien n'est dû ce mois-là, la provision ne le remplace pas.
const RESTE_SANS_CHIFFRE_REGEX = /^(?:n[eé]ant|[-−–]+)$/i
function montantDeLaLigne(lignes: readonly string[], i: number): number | null {
  const reste = lignes[i + 3]?.trim()
  const montantDuReste = montantEuros(reste)
  if (montantDuReste != null) return montantDuReste > 0 ? montantDuReste : null
  if (reste !== undefined && MONTANT_NEGATIF_REGEX.test(reste)) return null
  const celluleAbsente = reste === undefined || reste === "/" || JOUR_MOIS_REGEX.test(reste) || /^total\b/i.test(reste)
    || (!/\d/.test(reste) && !RESTE_SANS_CHIFFRE_REGEX.test(reste))
  if (!celluleAbsente) return null
  const provision = montantEuros(lignes[i + 2])
  return provision != null && provision > 0 ? provision : null
}

function lectureAppelCotisation(lignes: string[]): { echeances: { date: string; montant: number; previsionnel: boolean }[]; _diag_cotisation?: string[] } {
  const echeances = lectureEcheancierEnLigne(lignes)
  const echeancesFinal = echeances.length > 0 ? echeances : lectureEcheancierParLignes(lignes)

  return {
    echeances: echeancesFinal,
    // Diagnostic temporaire : toujours renvoyé, pas seulement quand rien n'est trouvé — constaté sur un
    // cas réel (CARPIMKO) qu'une partie des échéances peut manquer (ex. l'année suivante) alors que le
    // reste a bien été trouvé, ce qui masquerait le problème si le diagnostic n'apparaissait qu'à zéro
    // résultat. Le texte OCR en entier, pas juste un contexte étroit autour d'un mot-clé — constaté par
    // ailleurs (URSSAF) que le tableau utile peut être loin de toute mention de ce mot-clé.
    _diag_cotisation: lignes.map((l, i) => `[${i}] ${l}`),
  }
}

// Le taux de TVA le plus élevé applicable en France. Au-delà, ce n'est pas une TVA : c'est une
// lecture fausse. Sert d'arbitre quand deux lectures se contredisent — une seule des deux peut être
// légale, et c'est celle-là qu'on retient.
const TAUX_TVA_MAXIMAL = 0.2
// Un centime, EN CENTIMES ENTIERS (relecture adverse du 12/12/2026) : les trois comparaisons qui suivent se faisaient en
// flottants, et le même centime d'arrondi passait sur 10 + 2 contre 12,01 mais tombait sur 100,10 + 20,02 contre 120,13
// (|120,12 − 120,13| vaut 0,0100…05 > 0,01) — un triplet juste dit incohérent. Chaque montant se compte en centimes
// (`Math.round(x * 100)`) avant toute comparaison, comme `piecesTvaImpossible` (src/lib/controles.ts).
const TOLERANCE_CENTIME = 1

type Redressement = "doublon_tva" | "arbitrage_soustraction" | "permutation_ht_tva"

interface MontantsResolus {
  montant_ht: number | null
  montant_tva: number | null
  montant_ttc: number | null
  /** Ce qu'il a fallu redresser. Une lecture redressée est juste, mais elle n'est plus « lue ». */
  redressement: Redressement | null
  /** Les trois montants sont présents, bouclent, et le taux est légal. */
  coherent: boolean
  /** Seul un TTC non nul est lu, ni hors taxe ni TVA, lus ou déduits : rien ne le contredit (TTCSEUL-Q1 (A)). */
  ttcSeul: boolean
}

function arrondi(n: number): number {
  return Math.round(n * 100) / 100
}

function tauxLegal(ht: number | null, tva: number | null): boolean {
  if (ht == null || tva == null) return false
  const htCentimes = Math.round(ht * 100)
  const tvaCentimes = Math.round(tva * 100)
  if (htCentimes === 0) return tvaCentimes === 0
  if (Math.sign(tvaCentimes) !== Math.sign(htCentimes) && tvaCentimes !== 0) return false
  // |TVA| ≤ |HT| × taux maximal + un centime, multiplié par cent pour rester en entiers (le taux en points : 20).
  return Math.abs(tvaCentimes) * 100 <= Math.abs(htCentimes) * Math.round(TAUX_TVA_MAXIMAL * 100) + TOLERANCE_CENTIME * 100
}

// Reconstitue les trois montants d'une pièce à partir de ce que Textract a étiqueté, en refusant
// d'écrire un triplet qui ne peut pas être vrai.
//
// Trois défauts constatés sur le corpus réel, chacun invisible pour qui ne regarde que la confiance
// de lecture — Textract avait parfaitement lu les caractères dans les trois cas :
//
// 1. LE MÊME TOTAL DE TVA COMPTÉ PLUSIEURS FOIS. Textract émet un champ "TAX" par détection, et une
//    facture imprime couramment son total de TVA deux ou trois fois (récapitulatif, pied de page,
//    tableau de ventilation). Les additionner triplait le montant : sur une facture Apple réelle,
//    79,84 € détecté 3 fois est devenu 239,52 € en base, en confiance « haute ».
//
// 2. UN SOUS-TOTAL LU À ZÉRO. Un HT à 0 sous un TTC non nul n'est pas une lecture, c'est un échec de
//    lecture : il donne un taux infini. Le traiter comme absent fait retomber sur la soustraction,
//    qui elle est juste (constaté sur une facture INPI : 0 / 188,81 au lieu de 178,64 / 10,17).
//
// 3. HT ET TVA PERMUTÉS. Le cas qu'aucun contrôle arithmétique ne peut voir : 69,60 + 480,40 = 550,00
//    boucle parfaitement. Seule la LÉGALITÉ le trahit — 690 % de TVA n'existe pas, alors que la
//    lecture inverse donne 14,5 %, taux normal pour une note de restaurant mêlant 10 % et 20 %.
//
// Règle d'arbitrage : quand le TOTAL et le SOUS-TOTAL sont tous deux lus, ils déterminent la TVA par
// soustraction, et une TVA détectée qui les contredit est une troisième lecture contre deux. On
// l'écarte — SAUF si la soustraction donne un taux illégal et la détection un taux légal, auquel cas
// c'est le sous-total qui était mal lu.
function resoudreMontants(
  totalLu: number | null,
  sousTotalLu: number | null,
  taxesDetectees: number[],
): MontantsResolus {
  let redressement: Redressement | null = null

  // Défaut 1 : on somme les montants DISTINCTS. Deux lignes de TVA réellement différentes (taux
  // multiples) restent additionnées ; le même montant détecté plusieurs fois ne compte qu'une fois.
  // Le cas perdant — deux lignes de TVA distinctes portant par coïncidence le même montant — est
  // rattrapé juste après par la soustraction quand le sous-total est lu, et reste bien plus rare que
  // le récapitulatif imprimé deux fois, qui est la norme.
  const distinctes = [...new Set(taxesDetectees)]
  if (distinctes.length < taxesDetectees.length) redressement = "doublon_tva"
  const tvaDetectee = distinctes.length > 0 ? arrondi(distinctes.reduce((a, b) => a + b, 0)) : null

  // Défaut 2 : un sous-total nul face à un total non nul est écarté, pas cru.
  const sousTotal = sousTotalLu === 0 && totalLu != null && totalLu !== 0 ? null : sousTotalLu

  let ht = sousTotal
  let tva = tvaDetectee
  const ttc = totalLu

  if (ttc != null && sousTotal != null) {
    const parSoustraction = arrondi(ttc - sousTotal)
    if (tvaDetectee == null || Math.abs(Math.round(tvaDetectee * 100) - Math.round(parSoustraction * 100)) <= TOLERANCE_CENTIME) {
      tva = parSoustraction
    } else if (!tauxLegal(sousTotal, parSoustraction) && tauxLegal(arrondi(ttc - tvaDetectee), tvaDetectee)) {
      // Le sous-total était la mauvaise lecture : on le refait à partir de la TVA détectée.
      ht = arrondi(ttc - tvaDetectee)
      tva = tvaDetectee
      redressement = "arbitrage_soustraction"
    } else {
      tva = parSoustraction
      redressement = "arbitrage_soustraction"
    }
  } else if (ttc != null && tva != null) {
    ht = arrondi(ttc - tva)
  }

  // Défaut 3 : la permutation, que seule la légalité peut trahir.
  if (ht != null && tva != null && !tauxLegal(ht, tva) && tauxLegal(tva, ht)) {
    const permute = ht
    ht = tva
    tva = permute
    redressement = "permutation_ht_tva"
  }

  const coherent = ttc != null && ht != null && tva != null
    && Math.abs(Math.round(ht * 100) + Math.round(tva * 100) - Math.round(ttc * 100)) <= TOLERANCE_CENTIME
    && tauxLegal(ht, tva)

  const ttcSeul = ttc != null && ttc !== 0 && ht == null && tva == null

  return { montant_ht: ht, montant_tva: tva, montant_ttc: ttc, redressement, coherent, ttcSeul }
}

// La confiance que les montants autorisent, l'un des trois plafonds de `extraireChamps`. « basse » est réservée aux montants qui
// se contredisent, ou qui manquent tous : une pièce qui n'imprime que son TTC (un ticket, la facture d'un fournisseur en
// franchise) n'a qu'un montant, que rien ne contredit, et reçoit « moyenne » (TTCSEUL-Q1 (A), 27/12/2026) — sinon chaque ticket
// d'un praticien exonéré entrait au point « confiance basse » de la Vue d'ensemble et au motif de la validation en lot. Un TTC lu
// à zéro reste « basse » : zéro sous une pièce n'est pas une lecture (le défaut 2 de `resoudreMontants`).
function gradeDesMontants(m: MontantsResolus): Grade {
  if (m.coherent) return m.redressement ? "moyenne" : "haute"
  return m.ttcSeul ? "moyenne" : "basse"
}

// Le cas « rien lu » : document illisible, image vide, page blanche. Rendu explicitement plutôt que
// par des champs nuls disséminés — l'appelant doit pouvoir distinguer « lu, rien trouvé » de « pas lu ».
function rienLu() {
  return {
    tiers: null, date_piece: null, montant_ht: null, montant_tva: null, montant_ttc: null,
    confiance: "basse" as const, classification: "facture" as const, texte_ocr: "",
    lecture_2035: { recettes: null, charges_sociales_personnelles: null, resultat: null, _diag_2035: undefined, _diag_resultat: undefined },
    lecture_cotisation: { echeances: [], _diag_cotisation: undefined },
  }
}

type Grade = "basse" | "moyenne" | "haute"
const RANG: Record<Grade, number> = { basse: 0, moyenne: 1, haute: 2 }
function pire(...grades: Grade[]): Grade {
  return grades.reduce((a, b) => (RANG[a] <= RANG[b] ? a : b))
}

function extraireChamps(blocks: TextractBlock[], lignes: string[], citation: Citation) {
  if (lignes.length === 0) return rienLu()

  const { retenues, rejetees } = citation

  // Les citations retenues passent aux analyseurs DÉJÀ ÉPROUVÉS de ce fichier, jamais à de nouveaux.
  // C'est tout l'intérêt du contrat : le modèle DÉSIGNE une chaîne du document, le code l'interprète
  // avec les règles d'avant. Arrondis, séparateurs de milliers, fuseaux — rien de tout cela ne dépend
  // du modèle, et rien n'est écrit une troisième fois.
  const montantTtc = parseAmount(retenues.totalTtc)
  const montantHtDeclare = parseAmount(retenues.totalHt)
  const tvaCitee = parseAmount(retenues.totalTva)

  // `resoudreMontants` garde son entrée en LISTE bien qu'il n'y ait plus qu'une TVA possible : il est
  // testé sous cette forme, et ses redressements (permutation HT/TVA, déduction par soustraction)
  // restent tous valables. Seul `doublon_tva` ne peut plus se déclencher — il réparait un artefact
  // d'AnalyzeExpense, qui émettait un champ par RÉPÉTITION du même total sur le document. Le retirer
  // maintenant ferait perdre sa batterie de tests sans rien simplifier.
  let montants = resoudreMontants(montantTtc, montantHtDeclare, tvaCitee == null ? [] : [tvaCitee])

  // Dernier recours : tableau de ventilation TVA imprimé comme texte simple (tickets de caisse).
  let lignesBrutesDiag: string[] | undefined
  if (montants.montant_tva == null) {
    const montant = tvaDepuisTexteBrut(lignes)
    if (montant != null) montants = resoudreMontants(montantTtc, montantHtDeclare, [montant])
    else lignesBrutesDiag = lignes
  }

  // Date : la citation d'abord, puis le repli sur texte brut — même ordre qu'avant, même raison. Le
  // repli n'a pas disparu avec AnalyzeExpense : il reste le seul recours quand le document n'imprime
  // aucun libellé de date reconnaissable, et c'est lui qui portait déjà l'essentiel du travail.
  let datePiece = parseDate(retenues.date)
  let datesDiag: string[] | undefined
  let dateDeduite = false
  if (!datePiece) {
    const repli = dateDepuisTexteBrut(lignes, new Date().getUTCFullYear())
    if (repli.date) {
      datePiece = repli.date
      dateDeduite = repli.origine === "premiere"
    } else if (repli.candidats.length > 0) {
      datesDiag = repli.candidats
    }
  }

  // TROIS PLAFONDS, ET AUCUN NE MESURE LA MÊME CHOSE. La confiance rendue est le pire des trois.
  //
  //   - La LISIBILITÉ, moyenne des confiances de blocs OCR. Elle dit que les caractères ont été bien
  //     lus, pas que la valeur est la bonne : les onze pièces à TVA démontrablement fausse du corpus
  //     étaient TOUTES en « haute ». C'est la même grandeur qu'avant, simplement mesurée sur le texte
  //     entier plutôt que sur six champs étiquetés.
  //   - La COHÉRENCE des montants entre eux (`resoudreMontants`) : la seule des trois qui juge le
  //     RÉSULTAT et non la lecture. Une pièce redressée est juste mais n'a plus été lue ; une pièce au TTC seul n'est
  //     contredite par rien (`gradeDesMontants`).
  //   - La CITATION. Un rejet est une invention ATTRAPÉE : le champ est écarté, donc la pièce n'en
  //     souffre pas directement — mais un modèle qui a composé une valeur sur CE document a pu en
  //     composer une autre qui, elle, figurait par hasard dans le texte. On descend d'un cran sans
  //     aller jusqu'à « basse » : la plupart des rejets portent sur un champ simplement absent du
  //     document, et les traiter en faute grave noierait le signal — le défaut que ce dépôt nomme
  //     « un avertissement qui se trompe souvent finit par ne plus être lu ».
  const lisibles = blocks.filter((b) => b.Confidence != null)
  const lisibilite = lisibles.length
    ? lisibles.reduce((somme, b) => somme + (b.Confidence ?? 0), 0) / lisibles.length
    : 0
  const confiance = pire(
    lisibilite >= 90 ? "haute" : lisibilite >= 70 ? "moyenne" : "basse",
    gradeDesMontants(montants),
    rejetees.length > 0 || citation.erreur ? "moyenne" : "haute",
  )

  return {
    tiers: retenues.tiers ?? null,
    date_piece: datePiece,
    montant_ttc: montants.montant_ttc,
    montant_tva: montants.montant_tva,
    montant_ht: montants.montant_ht,
    confiance,
    classification: classifieDocument(lignes),
    // Le texte lu, rendu tel quel — sans filtrage ni troncature. Il sert à classer le document, à
    // retrouver une date, à rattraper une TVA, et désormais à CITER les champs : c'est la seule
    // entrée de l'étage 2. Ce qui sera montré à l'opérateur doit être ce qui a été donné au modèle,
    // sinon on ne peut plus diagnostiquer une citation douteuse avec.
    texte_ocr: lignes.join("\n"),
    lecture_2035: lectureDeclaration2035(lignes),
    lecture_cotisation: lectureAppelCotisation(lignes),
    ...(lignesBrutesDiag ? { _lignes_brutes: lignesBrutesDiag } : {}),
    ...(datesDiag ? { _diag_dates: datesDiag } : {}),
    ...(dateDeduite ? { _date_deduite: true } : {}),
    ...(montants.redressement ? { _montants_redresses: montants.redressement } : {}),
    // Ce que le modèle a composé et qu'on a écarté — jamais en silence. Sans ce diagnostic, un champ
    // vide ne dit pas s'il était ABSENT du document ou INVENTÉ puis rejeté, et ces deux situations
    // n'appellent pas la même correction : la première se saisit à la main, la seconde se remonte.
    ...(rejetees.length > 0 ? { _citations_rejetees: rejetees } : {}),
    ...(citation.erreur ? { _citation_erreur: citation.erreur } : {}),
  }
}

// Un PDF commence toujours par la signature "%PDF" — permet de distinguer un PDF d'une image
// (JPEG/PNG) sans dépendre du nom de fichier ou d'un en-tête HTTP transmis par le client.
function isPdf(bytes: Uint8Array): boolean {
  return bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46
}

// LES FORMATS QUE TEXTRACT LIT, JUGÉS AUX PREMIERS OCTETS (relecture adverse du 12/12/2026). Textract ne lit que le PDF, le JPEG,
// le PNG et le TIFF (documentation publique d'AWS, « Amazon Textract hard limits » : « Supported file formats ») ; tout autre
// corps partait chez AWS — déposé sur S3 ou envoyé à `DetectDocumentText` —, entamait le plafond des lectures du compte, et
// revenait en 500 sous le message anglais de Textract. Il se refuse en 415 (RFC 9110, § 15.5.16), en français, AVANT le
// plafond et avant tout client AWS. Le type déclaré par l'appelant n'est pas lu : seuls les octets font foi, comme pour le PDF.
const REFUS_FORMAT_ILLISIBLE =
  "La lecture automatique ne lit que les PDF et les images JPEG, PNG ou TIFF : ce fichier n'a aucun de ces formats."
const SIGNATURE_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
function formatLisibleParTextract(bytes: Uint8Array): boolean {
  const commence = (signature: readonly number[]) => bytes.length >= signature.length && signature.every((o, i) => bytes[i] === o)
  return isPdf(bytes)
    || commence([0xff, 0xd8, 0xff]) // JPEG
    || commence(SIGNATURE_PNG)
    || commence([0x49, 0x49, 0x2a, 0x00]) || commence([0x4d, 0x4d, 0x00, 0x2a]) // TIFF, petit puis grand boutiste
}

// ── DÉBUT PAGINATION ────────────────────────────────────────────────────────────────────────────
// Recolle toutes les pages d'un job Textract asynchrone.
//
// ÉCRIT SANS ANNOTATIONS DE TYPE ET SUR UN FOURNISSEUR DE PAGES, DÉLIBÉRÉMENT : c'est ce qui permet
// à `extractPiecePagination.test.ts` de l'EXTRAIRE et de l'EXÉCUTER contre un faux pagineur. Vérifier
// la présence d'une boucle par une recherche de texte serait le contrôle faible que ce dépôt accepte
// faute de mieux ailleurs ; ici on peut faire mieux, donc on le fait.
//
// CE QUE CETTE BOUCLE EMPÊCHE : `GetDocumentTextDetection` PAGINE, et ne le signale QUE par un
// `NextToken`. Sans elle, un document de plusieurs pages rendrait ses mille premiers blocs et rien
// d'autre — texte OCR tronqué, donc classification faite sur un fragment, 2035 lue à moitié,
// échéancier de cotisation amputé, et un modèle à qui l'on demande de citer des champs dans un texte
// qu'on lui a coupé. Aucune erreur nulle part. C'est le piège que ce dépôt connaît sous le nom de
// « plafond de PostgREST », arrivé par une porte que le passage à la détection de texte vient
// d'ouvrir : `AnalyzeExpense` rendait ses pages autrement.
//
// L'absence de `NextToken` fait foi, et c'est suffisant ICI : contrairement à PostgREST, la fin est
// ANNONCÉE par l'API et non déduite d'une tranche plus courte que demandée. C'est la différence qui
// dispense d'un compte annoncé — et elle doit être vérifiée avant d'appliquer ce raccourci ailleurs.
//
// LA BORNE DE LA LECTURE (relecture adverse du 12/12/2026) : la boucle tournait après la fin du travail Textract sans regarder
// l'heure — un document aux pages sans fin la menait au-delà de `finLecture`, jusqu'au mur de la plateforme, qui coupe sans
// réponse. Avant chaque page de plus, l'heure (`maintenant`) se compare à la borne ; passée, la lecture LÈVE, en français :
// jamais un texte tronqué rendu comme s'il était entier (c'est le défaut que cette boucle existe pour empêcher).
//
// LE TEMPS D'UNE INTERROGATION (diff-36#2, relecture adverse du 01/01/2027) : une interrogation de Textract — une page de plus, ou
// l'état du travail (`detecterTextePdfAsync`) — ne part que sous une borne qui lui laisse le temps de répondre. Partie sous une borne
// nulle, elle levait « sans réponse » avant tout aller-retour, ce que receive-email prend pour une panne du service (diff-33#1),
// quand c'est le document qui est trop long pour le temps de la lecture : elle le dit alors, comme au-delà de la borne.
const LECTURE_TROP_LONGUE_EN_PAGINANT =
  "Lecture automatique trop longue : le document a plus de pages que le temps de la lecture n'en permet, et rien n'en est rendu " +
  "plutôt qu'un texte tronqué. Le fichier est bien déposé : les champs peuvent se saisir à la main, ou le document se déposer en plusieurs parties."
const RESTE_MINIMAL_D_UNE_INTERROGATION_MS = 3_000
async function collecterBlocs(premiere, pageSuivante, finLecture, maintenant) {
  const blocs = [...(premiere.Blocks ?? [])]
  let suite = premiere.NextToken
  while (suite) {
    if (finLecture - maintenant() < RESTE_MINIMAL_D_UNE_INTERROGATION_MS) throw new Error(LECTURE_TROP_LONGUE_EN_PAGINANT)
    const encore = await pageSuivante(suite)
    blocs.push(...(encore.Blocks ?? []))
    suite = encore.NextToken
  }
  return blocs
}
// ── FIN PAGINATION ──────────────────────────────────────────────────────────────────────────────

interface DetectionResult {
  Blocks?: TextractBlock[]
  NextToken?: string
  JobStatus?: string
}

// L'API synchrone `DetectDocumentText` ne traite qu'une page (ou une image) — un PDF de plusieurs
// pages échoue systématiquement. L'API asynchrone StartDocumentTextDetection/GetDocumentTextDetection
// gère le multi-pages mais impose que le document soit dans un bucket S3 (pas envoyé en direct) : on
// l'y dépose temporairement, on lance le job, on attend par sondage (pas de SNS — inutile pour une
// seule requête synchrone côté utilisateur), puis on supprime le fichier quel que soit le résultat, y
// compris en cas d'erreur.
async function detecterTextePdfAsync(
  fileBytes: Uint8Array, textract: TextractClient, region: string, finLecture: number,
): Promise<TextractBlock[]> {
  const debutLecture = Date.now()
  const bucket = Deno.env.get("AWS_TEXTRACT_BUCKET")
  if (!bucket) throw new ErreurDeLaLecture("AWS_TEXTRACT_BUCKET non configuré — lecture multi-pages indisponible.")

  const s3 = new S3Client({
    region,
    credentials: {
      accessKeyId: Deno.env.get("AWS_ACCESS_KEY_ID")!,
      secretAccessKey: Deno.env.get("AWS_SECRET_ACCESS_KEY")!,
    },
  })

  const key = `tmp/${crypto.randomUUID()}.pdf`
  await appelDeLaLecture((signal) => s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: fileBytes, ContentType: "application/pdf" }), { abortSignal: signal }), finLecture)

  try {
    // Un refus du DOCUMENT par l'appel qui ouvre la lecture se note ici, et ici seulement (bloc LES PAGES LUES À LA RÉCEPTION) : un
    // regard sur le rejet, à côté de l'attente, qui ne le change pas.
    const ouverture = appelDeLaLecture((signal) => textract.send(
      new StartDocumentTextDetectionCommand({ DocumentLocation: { S3Object: { Bucket: bucket, Name: key } } }), { abortSignal: signal },
    ), finLecture)
    ouverture.catch(marquerLeRefusDEmblee)
    const start = await ouverture
    const jobId = start.JobId
    if (!jobId) throw new ErreurDeLaLecture("Textract n'a pas renvoyé d'identifiant de job.")

    // Sondage toutes les 2 s jusqu'à la borne que le gestionnaire a calculée, et NON pendant une
    // durée fixe : ce qui décide n'est pas « combien de temps on accepte d'attendre » mais « combien
    // il reste avant que la plateforme ne coupe ». Le budget fixe de 50 s venait de la version
    // `AnalyzeExpense` et n'avait jamais rencontré de document long — le 21/09/2026, un PDF de
    // plusieurs pages l'a dépassé et l'extraction a été perdue alors que Textract travaillait encore.
    let page: DetectionResult | undefined
    while (Date.now() < finLecture) {
      await new Promise((resolve) => setTimeout(resolve, 2000))
      // Sous le temps d'une interrogation (bloc PAGINATION, diff-36#2), le travail n'a pas fini à temps : rien ne part de plus.
      if (finLecture - Date.now() < RESTE_MINIMAL_D_UNE_INTERROGATION_MS) break
      page = await appelDeLaLecture((signal) => textract.send(new GetDocumentTextDetectionCommand({ JobId: jobId }), { abortSignal: signal }), finLecture)
      // Les trois statuts finals que la référence de GetDocumentTextDetection énumère (IN_PROGRESS | SUCCEEDED | FAILED |
      // PARTIAL_SUCCESS) arrêtent l'attente : PARTIAL_SUCCESS s'attendait jusqu'à la borne, puis se disait « trop longue »
      // (edge-extract-piece-1701#2, relecture adverse du 01/01/2027). Un statut que la référence ne nomme pas s'attend comme hier.
      if (page.JobStatus === "SUCCEEDED" || page.JobStatus === "FAILED" || page.JobStatus === "PARTIAL_SUCCESS") break
    }

    if (!page || page.JobStatus !== "SUCCEEDED") {
      throw new ErreurDeLaLecture(
        page?.JobStatus === "FAILED"
          ? "Textract n'a pas pu lire ce document (illisible ou format non pris en charge)."
          // Une lecture partielle ne rend rien, comme avant (la règle de LECTURE_TROP_LONGUE_EN_PAGINANT : jamais un texte tronqué
          // rendu comme entier) ; la garder, avec ses pages lues, serait une décision du cabinet.
          : page?.JobStatus === "PARTIAL_SUCCESS"
          ? "Textract n'a lu qu'une partie de ce document : rien n'en est rendu plutôt qu'un texte incomplet. Le fichier est bien " +
            "déposé : les champs peuvent se saisir à la main."
          // « Réessaie » tout seul était un mauvais conseil : sur un document réellement long, une
          // seconde tentative échoue à l'identique. Le message dit donc ce qui s'est passé, que le
          // fichier est bien déposé (l'extraction est appelée APRÈS l'écriture de la ligne), et les
          // trois suites possibles — dont « Relire les documents », qui rejoue la lecture sans
          // redéposer le fichier.
          : `Lecture automatique trop longue : Textract n'avait pas fini au bout de ${
            Math.round((Date.now() - debutLecture) / 1000)
          } s. Le fichier est bien déposé : « Relire les documents » relance la lecture, les champs peuvent se saisir à la main, ou le document se déposer en plusieurs parties.`,
      )
    }

    // **GetDocumentTextDetection PAGINE, et ne le signale QUE par un `NextToken`.** Sans cette boucle,
    // un document de plusieurs pages rendrait ses mille premiers blocs et rien d'autre : texte OCR
    // tronqué, donc classification faite sur un fragment, 2035 lue à moitié, échéancier de cotisation
    // amputé, et un modèle à qui l'on demande de citer des champs dans un texte qu'on lui a coupé.
    // Aucune erreur nulle part. C'est mot pour mot le piège que ce dépôt connaît sous le nom de
    // « plafond de PostgREST », sur une autre API — et il arrive ici par une porte que le passage à
    // la détection de texte vient d'ouvrir : `AnalyzeExpense` rendait ses pages autrement.
    //
    // L'absence de `NextToken` fait foi, et c'est suffisant ici : contrairement à PostgREST, la fin
    // est ANNONCÉE par l'API plutôt que déduite d'une tranche plus courte que demandée.
    return await collecterBlocs(
      page,
      (suite: string) => appelDeLaLecture((signal) => textract.send(new GetDocumentTextDetectionCommand({ JobId: jobId, NextToken: suite }), { abortSignal: signal }), finLecture),
      finLecture,
      () => Date.now(),
    )
  } finally {
    // Filet de sécurité : même si la suppression échoue, une règle de cycle de vie sur le bucket
    // purge automatiquement le dossier tmp/ après 1 jour (voir configuration du bucket).
    await sousSaBorne((signal) => s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }), { abortSignal: signal }), BORNE_DU_RETRAIT_TEMPORAIRE_MS).catch((e) => console.error(`[extract-piece] retrait du fichier temporaire de S3 échoué (${nomDeLErreur(e)})`))
  }
}

// ── DÉBUT APPELANT ──────────────────────────────────────────────────────────────────────────────
// QUI APPELLE ? Jusqu'au 25/09/2026 cette fonction ne demandait qu'un jeton SIGNÉ (`verify_jwt`), et
// la clé publique historique de l'application en était un, servie à tout visiteur avec le code du
// site : n'importe qui pouvait lui faire lire des fichiers de 10 Mo en boucle, sur le compte AWS du
// cabinet — Textract et le modèle facturés à chaque appel. Même défaut que le harnais
// `evaluer-extraction`, refermé le même jour.
// Deux appelants légitimes, et deux seulement :
//   - une SESSION de l'application (dépôt, fiche d'une pièce, relectures), d'un compte RATTACHÉ.
//     La session est vérifiée auprès du service d'authentification, jamais sur sa seule signature.
//     Et elle ne suffit pas seule, voir `estRattache` ;
//   - `receive-email`, qui appelle de serveur à serveur avec la clé SECRÈTE du projet, faute de
//     session. Depuis le 30/09/2026 elle voyage dans l'en-tête `apikey` : les nouvelles clés de
//     Supabase ne sont pas des jetons, et la plateforme refuse d'en lire une en `Authorization`.
// C'est ce qui a fait passer la fonction à `verify_jwt = false` : la passerelle n'aurait laissé
// passer l'appel de `receive-email` qu'avec un jeton, qu'il n'a plus. Ce bloc est donc la SEULE
// barrière, et rien ne se dépense avant lui ; la clé secrète s'y compare à temps constant, puisque
// plus aucune passerelle ne la vérifie avant nous.
// `sessionRattachee` est passée en paramètre pour que `extractPieceAppelant.test.ts` exécute ce bloc
// sans réseau. Refuser ne coûte qu'une saisie à la main ; accepter à tort coûte une facture.
async function appelantAutorise(
  autorisation: string | null,
  apikey: string | null,
  cleSecrete: string,
  sessionRattachee: (jeton: string) => Promise<boolean>,
): Promise<boolean> {
  if (apikey && cleSecrete && egaliteConstante(apikey, cleSecrete)) return true
  const jeton = /^Bearer\s+(\S+)\s*$/i.exec(autorisation ?? "")?.[1]
  if (!jeton) return false
  return await sessionRattachee(jeton)
}

// Deux chaînes comparées sans s'arrêter à la première différence : le temps de réponse ne dit pas
// combien de caractères d'une clé devinée sont justes. Leur longueur, elle, n'est pas un secret.
function egaliteConstante(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a)
  const y = new TextEncoder().encode(b)
  if (x.length !== y.length) return false
  let difference = 0
  for (let i = 0; i < x.length; i++) difference |= x[i] ^ y[i]
  return difference === 0
}

// UNE SESSION VALIDE NE PROUVE PAS QU'ON EST UN UTILISATEUR DE L'APPLICATION, et c'est mesuré :
// l'inscription publique est OUVERTE sur ce projet (`disable_signup: false`, relu le 26/09/2026 sur
// `/auth/v1/settings`), donc n'importe qui obtient une vraie session avec la clé publique et une
// adresse jetable. Ce qui distingue un compte de l'application est d'être RATTACHÉ : une ligne
// `cabinet_admins` (chef ou membre d'équipe), `memberships` (client d'un dossier) ou `super_admins`.
// Un compte inscrit seul ne peut pas se la donner : `cabinet_admins` et `super_admins` n'ont aucune
// policy d'insertion, et `memberships` exige `admin_du_dossier` (relu dans `pg_policies` le même jour).
// Chaque entrée est le résultat d'un comptage `head: true`. Un rattachement LU suffit, même si une
// autre lecture a échoué ; sans rattachement lu, une lecture en échec LÈVE plutôt que de refuser en
// silence — ne pas savoir n'autorise pas une dépense, mais un refus muet ferait passer une panne pour
// un compte inconnu.
// Le CODE de la base seul, jamais son message : anglais (« canceling statement due to statement timeout »), il partait tel
// quel à l'écran par le `catch` d'extract-piece (relecture adverse du 12/12/2026).
function estRattache(comptes: { count: number | null; error: { code?: unknown } | null }[]): boolean {
  if (comptes.some((c) => !c.error && (c.count ?? 0) > 0)) return true
  const erreur = comptes.find((c) => c.error)?.error
  if (erreur) {
    const code = typeof erreur.code === "string" && /^[A-Za-z0-9_]{1,40}$/.test(erreur.code) ? erreur.code : "inconnu"
    throw new Error(`Rattachement de l'appelant invérifiable (code ${code}).`)
  }
  return false
}

// LE SERVICE D'AUTHENTIFICATION EN PANNE N'EST PAS UN JETON REFUSÉ (relecture adverse du 26/12/2026) : la fonction répondait
// 401 « demande d'être connecté » à une session valide quand le service ne répondait pas. Seule une réponse du service en 4xx
// (le jeton refusé, la session absente) refuse ; une réponse 5xx, un 429 ou aucune réponse (le statut 0 ou absent d'auth-js)
// lève SESSION_INVERIFIABLE, que la fonction rend en 503. Rien ne se dépense dans les deux cas.
const SESSION_INVERIFIABLE = "La vérification de la session n'a pas pu se faire : le service d'authentification n'a pas répondu, recommencez dans un instant."
function sessionInverifiable(error: { status?: unknown } | null): boolean {
  if (!error) return false
  const statut = typeof error.status === "number" ? error.status : 0
  return statut === 0 || statut === 429 || statut >= 500
}
// ── FIN APPELANT ────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT CLÉS SUPABASE ─────────────────────────────────────────────────────────────────────────
// Les clés d'API de Supabase, lues dans les variables que la plateforme pose elle-même. Les clés
// historiques (`anon`, `service_role`) étaient des jetons signés du projet, et Supabase les coupe à la
// fin de 2026 ; les nouvelles arrivent dans deux objets JSON « nom → clé », `SUPABASE_PUBLISHABLE_KEYS`
// et `SUPABASE_SECRET_KEYS`, et ce projet se sert de la clé nommée `default`. Une variable absente,
// illisible ou sans clé `default` de la bonne forme LÈVE : une clé vide ferait refuser chaque requête
// pour une raison que personne ne lirait. Le message ne cite jamais la clé.
// Bloc copié à l'identique dans chaque fonction qui parle à la base : `clesSupabase.test.ts` compare
// les copies et exécute celle-ci.
function cleSupabase(variable: "SUPABASE_PUBLISHABLE_KEYS" | "SUPABASE_SECRET_KEYS", brut: string | undefined): string {
  const prefixe = variable === "SUPABASE_SECRET_KEYS" ? "sb_secret_" : "sb_publishable_"
  if (!brut) throw new Error(`${variable} est absente de l'environnement de la fonction.`)
  let cles: unknown
  try {
    cles = JSON.parse(brut)
  } catch {
    throw new Error(`${variable} n'est pas un objet JSON lisible.`)
  }
  const cle = cles !== null && typeof cles === "object" ? (cles as Record<string, unknown>).default : undefined
  if (typeof cle !== "string" || !cle.startsWith(prefixe) || cle.length === prefixe.length) {
    throw new Error(`${variable} ne porte pas de clé « default » de la forme ${prefixe}…`)
  }
  return cle
}
// ── FIN CLÉS SUPABASE ───────────────────────────────────────────────────────────────────────────

// ── DÉBUT DEUX FACTEURS ──────────────────────────────────────────────────────────────────────────────────────────────
// La double authentification exigée d'un compte (C7, second temps ; migration `deux_facteurs_exiges`, PRÉPARÉE). Une
// fonction qui lit avec la clé secrète contourne la RLS et la pré-requête de PostgREST : elle refuse donc elle-même, en
// 403 et avant toute dépense, un jeton `aal1` d'un compte que le cabinet a exigé, et tout jeton émis avant le retrait du
// second facteur du compte (l'appareil perdu, `aal2` compris). La base le dit, lue au jeton de l'appelant
// (`deux_facteurs_satisfaits`, que la pré-requête laisse passer) ; une réponse illisible rend 503 (le côté fermé). Le
// drapeau reste baissé tant que la migration n'est pas en base : la fonction SQL n'existerait pas, et chaque appel
// tomberait en 503. Bloc identique dans chaque fonction qui agit pour un compte (edgeFunctionsDeuxFacteurs.test.ts).
const DEUX_FACTEURS_EXIGES_EN_BASE = false

interface AppelantDesDeuxFacteurs {
  rpc: (fonction: "deux_facteurs_satisfaits") => PromiseLike<{ data: unknown; error: unknown }>
}

async function refusDesDeuxFacteurs(appelant: AppelantDesDeuxFacteurs): Promise<Response | null> {
  if (!DEUX_FACTEURS_EXIGES_EN_BASE) return null
  let satisfaite: unknown = null
  try {
    const { data, error } = await appelant.rpc("deux_facteurs_satisfaits")
    satisfaite = error ? null : data
  } catch {
    satisfaite = null
  }
  if (satisfaite === true) return null
  if (satisfaite === false) {
    return json({
      error: "Cette session ne satisfait pas la double authentification de ce compte : donner le code de l'application d'authentification, ou se reconnecter si le second facteur a été retiré, avant de recommencer.",
    }, 403)
  }
  return json({ error: "La double authentification de ce compte n'a pas pu être vérifiée : recommencer dans un instant." }, 503)
}
// ── FIN DEUX FACTEURS ────────────────────────────────────────────────────────────────────────────────────────────────

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  // Compté à l'ENTRÉE, lecture du corps comprise : c'est le mur de la plateforme qu'on longe, et il
  // part de la requête, pas du lancement du job Textract.
  const debut = Date.now()
  // Le rendu de la réservation des pages d'une lecture refusée d'emblée (bloc LES PAGES LUES À LA RÉCEPTION), posé avec elle.
  let rendreAuRefusDEmblee: ((err: unknown) => Promise<void>) | null = null

  try {
    // AVANT de lire le corps : un appelant refusé ne doit rien coûter, pas même la lecture de ses
    // 10 Mo. Voir `appelantAutorise`.
    // Le compte de la session (EDGE-Q1), posé par le rappel quand le service d'authentification le reconnaît : nul sous la clé
    // secrète (receive-email), qui ne se compte pas ; un compte non rattaché ne va pas plus loin que le 401.
    let compteDeLAppelant: string | null = null
    const cleSecrete = cleSupabase("SUPABASE_SECRET_KEYS", Deno.env.get("SUPABASE_SECRET_KEYS"))
    const autorise = await appelantAutorise(
      req.headers.get("Authorization"),
      req.headers.get("apikey"),
      cleSecrete,
      async (jeton) => {
        const url = Deno.env.get("SUPABASE_URL")!
        const verificateur = createClient(url, cleSupabase("SUPABASE_PUBLISHABLE_KEYS", Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")))
        const { data, error } = await verificateur.auth.getUser(jeton)
        if (sessionInverifiable(error)) throw new Error(SESSION_INVERIFIABLE)
        if (error || !data.user) return false
        // Le rattachement se lit à la clé secrète : la réponse ne doit pas dépendre de ce que le
        // jeton de l'appelant a le droit de voir, et un compte inscrit seul n'en voit rien.
        const admin = createClient(url, cleSecrete)
        const id = data.user.id
        compteDeLAppelant = id
        const [chefs, clients, superAdmins] = await Promise.all([
          admin.from("cabinet_admins").select("user_id", { count: "exact", head: true }).eq("user_id", id),
          admin.from("memberships").select("user_id", { count: "exact", head: true }).eq("user_id", id),
          admin.from("super_admins").select("user_id", { count: "exact", head: true }).eq("user_id", id),
        ])
        return estRattache([chefs, clients, superAdmins])
      },
    )
    if (!autorise) {
      return json({ error: "La lecture d'un document demande d'être connecté à l'application." }, 401)
    }

    // La double authentification exigée (bloc DEUX FACTEURS) : pour un compte, jamais pour la clé secrète de receive-email.
    const jetonDeLAppelant = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get("Authorization") ?? "")?.[1]
    if (DEUX_FACTEURS_EXIGES_EN_BASE && jetonDeLAppelant && !egaliteConstante(req.headers.get("apikey") ?? "", cleSecrete)) {
      const refusDeuxFacteurs = await refusDesDeuxFacteurs(createClient(Deno.env.get("SUPABASE_URL")!,
        cleSupabase("SUPABASE_PUBLISHABLE_KEYS", Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")),
        { global: { headers: { Authorization: `Bearer ${jetonDeLAppelant}` } } }))
      if (refusDeuxFacteurs) return refusDeuxFacteurs
    }

    // Le corps, sous la borne de la lecture : au-delà, rien n'est gardé, et rien ne part chez AWS (`corpsSousSaBorne`).
    const fileBytes = await corpsSousSaBorne(req, TAILLE_MAX_LECTURE)
    if (fileBytes === null) {
      return json({ error: REFUS_TROP_VOLUMINEUX }, 413)
    }

    if (fileBytes.byteLength === 0) {
      return json({ error: "Fichier vide." }, 400)
    }

    // Un format que Textract ne lit pas (`formatLisibleParTextract`) : 415, avant le plafond et avant tout client AWS.
    if (!formatLisibleParTextract(fileBytes)) {
      return json({ error: REFUS_FORMAT_ILLISIBLE }, 415)
    }

    // Le plafond des lectures directes (EDGE-Q1), après le corps jugé, avant toute dépense chez AWS : un compte seulement.
    if (PLAFOND_DES_LECTURES_DIRECTES_EN_BASE && compteDeLAppelant !== null) {
      const refusDuPlafond = await refusDuPlafondDesLectures(createClient(Deno.env.get("SUPABASE_URL")!, cleSecrete), compteDeLAppelant)
      if (refusDuPlafond) return refusDuPlafond
    }

    // Les pages lues à la réception (EXTRACT-PAGES-Q1, bloc LES PAGES LUES À LA RÉCEPTION), au même moment : la clé secrète seule.
    let pagesReservees: PagesReservees | null = null
    if (PAGES_LUES_A_LA_RECEPTION_EN_BASE && compteDeLAppelant === null) {
      const reservation = await reserverLesPagesDeLaReception(createClient(Deno.env.get("SUPABASE_URL")!, cleSecrete),
        req.headers.get(EN_TETE_DU_DOSSIER_DE_LA_RECEPTION), fileBytes)
      if (reservation instanceof Response) return reservation
      pagesReservees = reservation
      // Une lecture que Textract refuse d'emblée rend cette réservation, dans le `catch` du gestionnaire ; toute autre erreur la garde.
      rendreAuRefusDEmblee = (err) =>
        rendreLesPagesDUnRefusDEmblee(() => createClient(Deno.env.get("SUPABASE_URL")!, cleSecrete), reservation, err)
    }

    // UNE SEULE région pour les trois clients AWS — Textract, le S3 du chemin asynchrone, et Bedrock.
    // Déclarée une fois plutôt que répétée : deux replis différents enverraient une partie des
    // documents, donc sur un dossier de santé des noms de patients, dans une autre juridiction, et le
    // registre RGPD annoncerait une région pour deux. `edgeFunctionsRegions.test.ts` le vérifie, et
    // cette forme-ci rend la faute structurellement impossible plutôt que seulement détectable.
    const region = Deno.env.get("AWS_REGION") ?? "eu-central-1"
    const textract = new TextractClient({
      region,
      credentials: {
        accessKeyId: Deno.env.get("AWS_ACCESS_KEY_ID")!,
        secretAccessKey: Deno.env.get("AWS_SECRET_ACCESS_KEY")!,
      },
    })

    // Les PDF passent par le chemin asynchrone (seul à supporter le multi-pages) ; les images
    // (JPEG/PNG re-encodées côté client) restent sur le chemin synchrone, plus rapide et sans S3.
    const finLecture = debut + MUR_PLATEFORME_MS - MARGE_REPONSE_MS - BUDGET_CITATION_MS
    // Une image : l'appel synchrone ouvre et finit la lecture ; son refus du document se note à côté de l'attente (bloc LES PAGES
    // LUES À LA RÉCEPTION), sans changer le rejet.
    const lireUneImage = async () => {
      const ouverture = appelDeLaLecture((signal) => textract.send(new DetectDocumentTextCommand({ Document: { Bytes: fileBytes } }), { abortSignal: signal }), finLecture)
      ouverture.catch(marquerLeRefusDEmblee)
      return (await ouverture).Blocks ?? []
    }
    const blocks = isPdf(fileBytes)
      ? await detecterTextePdfAsync(fileBytes, textract, region, finLecture)
      : await lireUneImage()
    // Le pire réservé, réglé aux pages que Textract a rendues (bloc LES PAGES LUES À LA RÉCEPTION), avant tout refus qui suit.
    if (pagesReservees) await reglerLesPagesDeLaReception(createClient(Deno.env.get("SUPABASE_URL")!, cleSecrete), pagesReservees, blocks)

    const lignes = lignesOcr(blocks)

    // UN BORDEREAU DE TÉLÉTRANSMISSION LU PAR TEXTRACT (conception 59, BOR6, troisième partie, 27/11/2026 ; BOR-Q9 (A)). Le
    // navigateur et receive-email refusent un PDF qui a la forme d'un bordereau AVANT tout envoi, par sa couche de texte ; une
    // PHOTO du bordereau, ou un PDF numérisé sans couche de texte, ne se lit qu'ici, et rien ne peut l'arrêter avant Textract
    // sans une reconnaissance de caractères dans le navigateur, écartée depuis le 21/09/2026. Ce qui reste possible, et se fait :
    // la lecture reconnue (`porteLaFormeDUnBordereau`, la règle du navigateur, copiée), aucune ligne ne part au modèle de
    // citation, aucun texte ni champ ne revient à l'appelant, et le refus porte un CODE (422, `bordereau`) que les deux chemins
    // du dépôt lisent AVANT le stockage (lib/extraction.ts, `lireAuDepot`) et receive-email avant le sien — un appelant d'avant
    // y voit une lecture ratée, et dépose sans texte. Le journal ne dit que le fait.
    if (porteLaFormeDUnBordereau([{ lignes }])) {
      console.log("[extract-piece] forme d'un bordereau de télétransmission : ni citation, ni texte rendu")
      return json({ error: REFUS_D_UN_BORDEREAU_LU, code: CODE_D_UN_BORDEREAU_LU }, 422)
    }
    // UN NUMÉRO DE SÉCURITÉ SOCIALE LU (PATIENT-DOC-Q1 (A)) : sous sa constante, la même issue que le bordereau, après lui (sa
    // phrase dit mieux un bordereau) — rien au modèle, rien rendu, le code que les chemins du dépôt et receive-email lisent.
    if (REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE && porteUnNumeroDeSecuriteSociale(lignes)) {
      console.log("[extract-piece] numéro de sécurité sociale lu : ni citation, ni texte rendu")
      return json({ error: REFUS_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU, code: CODE_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU }, 422)
    }

    // L'étage 2 n'est tenté que s'il reste de quoi l'achever. Le sauter rend le même objet qu'un
    // échec Bedrock — c'est la forme que le contrat best-effort prévoit déjà — et l'extraction
    // continue sur le seul texte OCR, qui porte l'essentiel.
    const resteApresOcr = debut + MUR_PLATEFORME_MS - MARGE_REPONSE_MS - Date.now()
    const citation: Citation = resteApresOcr >= BUDGET_CITATION_MS
      ? await citerChamps(lignes.join("\n"), region, BUDGET_CITATION_MS)
      : {
        retenues: {},
        rejetees: [],
        erreur: `temps insuffisant après la lecture OCR (${Math.round(resteApresOcr / 1000)} s restantes)`,
        usage: null,
      }

    // L'usage est JOURNALISÉ, pas compté par cabinet — décision assumée, écrite plutôt que tue.
    // Cette fonction ne reçoit que des OCTETS : pas de `dossier_id`, donc rien à quoi rattacher ce
    // coût sans changer son contrat et ses trois appelants. Le journal le rend interrogeable
    // (`query_logs`) dès aujourd'hui, ce qui est le morceau irréversible — des tokens non journalisés
    // ne se retrouvent jamais, un plafond s'ajoute quand on veut.
    // Le compteur reste à construire, et il devra être DISTINCT de celui de l'assistant comptable :
    // partagé, 5 000 documents par mois feraient sauter le plafond de l'assistant sans que personne
    // comprenne pourquoi.
    // Le COMPTE des rejets est journalisé, JAMAIS les valeurs : une citation rejetée est une chaîne
    // que le modèle a tirée du document, donc possiblement un nom de patient — elle n'a rien à faire
    // dans un journal. Le compte suffit à la seule question qu'on se pose ici : le contrat de
    // citation tient-il en production ? Sans lui il n'en reste rien, `_citations_rejetees` repartant
    // vers le navigateur et une relecture en masse le jetant (elle n'écrit que la date et le texte).
    if (citation.usage) {
      console.log(
        `[extract-piece] citation ${MODELE_CITATION} — ${citation.usage.entree} tokens entrée, ` +
          `${citation.usage.sortie} tokens sortie, ${Object.keys(citation.retenues).length} champ(s) cité(s), ` +
          `${citation.rejetees.length} rejeté(s)`,
      )
    }
    if (citation.erreur) console.log(`[extract-piece] citation non rendue — ${citation.erreur}`)

    return json(extraireChamps(blocks, lignes, citation))
  } catch (levee) {
    // Une lecture que Textract a refusée d'emblée rend sa réservation (bloc LES PAGES LUES À LA RÉCEPTION) ; toute autre la garde.
    // Le rejet tel que l'appel l'a levé : le refus noté l'est par son identité.
    if (rendreAuRefusDEmblee) await rendreAuRefusDEmblee(levee)
    // Un appel de la lecture resté sans réponse dans sa borne (`appelDeLaLecture`) se dit par la phrase de la lecture.
    const err = levee instanceof AppelSansReponse ? new ErreurDeLaLecture(LECTURE_SANS_REPONSE) : levee
    // Nos propres messages seuls (voir `ErreurDeLaLecture`) ; toute autre erreur par son nom, à l'écran comme au journal.
    const nom = nomDeLErreur(err)
    console.error(`[extract-piece] lecture interrompue (${nom})`)
    const message = err instanceof Error ? err.message : ""
    if (message === SESSION_INVERIFIABLE) return json({ error: message }, 503)
    // Un appel resté sans réponse est une panne du service, pas un document : son 500 porte le code de la lecture passagère, que
    // receive-email lit pour ne rien déposer (RECEP-PASSAGER-Q1 (A) ; diff-33#1, relecture adverse du 01/01/2027 : il partait sans
    // lui, la borne de la lecture tombant avant l'échéance de la réception, et la photo d'un bordereau entrait sans lecture). La
    // lecture trop longue d'un document (LECTURE_TROP_LONGUE_EN_PAGINANT) reste un refus définitif, sans code.
    if (levee instanceof AppelSansReponse) return json({ error: message, code: CODE_DE_LA_LECTURE_PASSAGERE }, 500)
    if (
      err instanceof ErreurDeLaLecture || message === LECTURE_TROP_LONGUE_EN_PAGINANT ||
      message.startsWith("Rattachement de l'appelant invérifiable") || /^SUPABASE_(SECRET|PUBLISHABLE)_KEYS /.test(message)
    ) {
      return json({ error: message }, 500)
    }
    const echec = `La lecture automatique du document a échoué (${nom}) : elle peut se relancer dans un instant, ou les champs se saisir à la main.`
    if (lecturePassagere(err)) return json({ error: echec, code: CODE_DE_LA_LECTURE_PASSAGERE }, 500)
    return json({ error: echec }, 500)
  }
})
