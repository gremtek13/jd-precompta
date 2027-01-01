// Edge Function : réception des pièces envoyées par e-mail (Palier 4).
//
// Le client configure un transfert automatique de ses e-mails de prélèvement récurrent vers une
// adresse dédiée <code_dossier>@precompta.jdarnis.fr — sans jamais donner accès à sa messagerie.
// Resend reçoit ces e-mails et appelle cette fonction via un webhook "email.received" à chaque
// réception ; on récupère les pièces jointes, on les dépose dans le Storage du dossier correspondant,
// on les fait passer par la même extraction/classification que l'import manuel ou en masse (voir
// extract-piece), puis on crée une pièce ou un document "à valider" selon le résultat — exactement
// comme un dépôt manuel, rien n'est jamais validé automatiquement.
//
// Sécurité : cette fonction est publique (pas de vérification JWT Supabase, Resend n'en envoie pas) —
// la seule authentification est la signature du webhook (RESEND_WEBHOOK_SECRET), vérifiée avant tout
// traitement. Elle utilise la clé secrète Supabase pour écrire directement en base et au storage,
// sans passer par les policies RLS (il n'y a pas d'utilisateur authentifié dans ce flux) — et pour
// appeler extract-piece en tant que service (le client web l'appelle avec la session de l'utilisateur,
// ici il n'y en a pas).

// LE SDK DE RESEND, ÉPINGLÉ À SA VERSION (relecture adverse du 19/12/2026) : la demande d'une pièce jointe part sous un délai,
// par le `signal` que `attachments.get(options, requestOptions)` passe à son `fetch` — ce que la 6.50 fait (lu dans son code
// publié), et que rien ne promet d'une autre version. Sous `@6`, la plateforme prendrait la dernière 6.x : une version qui
// ignorerait le signal rendrait le délai muet, une autre qui changerait la forme de ses erreurs fausserait le partage entre
// échec passager et échec définitif. receiveEmailRejeu.test.ts refuse toute autre forme.
import { Resend } from "npm:resend@6.50.0"
import { createClient } from "npm:@supabase/supabase-js@2"

// Le "to" d'un e-mail reçu peut être un simple "code@domaine" ou "Nom <code@domaine>" selon le
// client mail d'origine du transfert — on isole l'adresse dans les deux cas.
function extractEmail(raw: string): string {
  const match = raw.match(/<([^>]+)>/)
  return (match ? match[1] : raw).trim().toLowerCase()
}

// LE DOMAINE DE COLLECTE, ET LUI SEUL, DÉSIGNE UN DOSSIER (relecture adverse de sécurité des Edge Functions, 27/11/2026). Le
// dossier se lisait dans la partie locale du PREMIER destinataire de l'e-mail, quel que soit son domaine : un fournisseur qui
// écrit à la fois à son client et à l'adresse de collecte voyait son e-mail perdu sans trace (« adresse inconnue », 200, que
// Resend ne rejoue pas), et la partie locale d'une adresse d'un autre domaine désignait le dossier qui porte ce code. Seule
// une adresse `<code>@<domaine de collecte>` désigne un dossier, la première de l'en-tête. Le domaine est celui que compose
// `src/lib/adresseCollecte.ts` (`DOMAINE_COLLECTE_EMAIL`), redit ici — la fonction est auto-portée — et confronté à lui par
// adresseCollecte.test.ts.
const DOMAINE_COLLECTE = "precompta.jdarnis.fr"

// L'ADRESSE DE COLLECTE HORS DE `to` (relecture adverse de receive-email, 12/12/2026). Le dossier ne se cherchait que dans `to` :
// un praticien qui met l'adresse de collecte en copie ou en copie cachée, ou un transfert automatique dont l'en-tête garde
// l'adresse d'origine — Resend rend alors l'adresse de livraison sous `received_for`, tirée des en-têtes `Received`
// (resend.com/docs/webhooks/emails/received) —, voyait ses pièces jointes perdues sans trace (« aucun destinataire
// exploitable », 200, que Resend ne rejoue pas). Toute adresse au domaine de collecte désigne le dossier, `to` d'abord, puis
// `cc`, `bcc` et `received_for` : le domaine seul fait foi, et l'expéditeur, qui écrit ces en-têtes, n'y gagne rien qu'il ne
// puisse déjà en écrivant l'adresse dans `to`. Un champ qui n'est pas une liste, ou un élément qui n'est pas un texte, ne
// compte pas.
function destinatairesDeLEvenement(donnees: Record<string, unknown>): string[] {
  const textes = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])
  return [...textes(donnees.to), ...textes(donnees.cc), ...textes(donnees.bcc), ...textes(donnees.received_for)]
}

/** Le genre d'une exception, jamais son message : celui d'un `fetch` porte l'adresse demandée (relecture du 12/12/2026). */
function genreDeLException(err: unknown): string {
  const nom = err !== null && typeof err === "object" ? (err as { name?: unknown }).name : undefined
  return typeof nom === "string" && /^[A-Za-z_]{1,40}$/.test(nom) ? nom : "exception"
}

// LE CODE ET LE GENRE D'UNE ERREUR RENDUE, JAMAIS SON MESSAGE (relecture adverse de receive-email, 12/12/2026). Le journal
// recopiait l'objet d'erreur de Resend et celui du stockage tels quels, et le message de PostgREST d'une écriture refusée : celui
// d'un 22P02 cite la valeur refusée (« invalid input syntax for type … : "<valeur>" »), celui du stockage la clé du fichier
// (« Invalid key: … »), celui de Resend ce qu'il veut. Ne restent que trois mots courts que la fonction ne compose pas : le code
// (SQLSTATE, `PGRST…`), le genre (`name` : `not_found`, `StorageApiError`…) et le statut HTTP, chacun sous sa forme, sinon
// rien ; aucun des trois, « sans code ». Le détail, l'indice et le message ne se lisent jamais.
function genreDeLErreur(erreur: unknown): string {
  if (erreur === null || typeof erreur !== "object") return "sans code"
  const { code, name, status } = erreur as { code?: unknown; name?: unknown; status?: unknown }
  const mot = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_]{1,40}$/.test(v) ? v : null)
  const statut = typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599 ? String(status) : null
  const parties = [mot(code), mot(name), statut].filter((p): p is string => p !== null)
  return parties.length === 0 ? "sans code" : [...new Set(parties)].join(" ")
}

// L'ÉCHEC PASSAGER ET L'ÉCHEC DÉFINITIF D'UNE PIÈCE JOINTE (relecture adverse du 19/12/2026). La demande faite à Resend partait
// depuis le matin sous un délai de 4 s, et tout échec — un délai dépassé comme une pièce jointe que Resend ne connaît plus — se
// consignait en dépôt échoué, la réception rendant 200 : Resend ne rejouait plus, et le client devait renvoyer. Avant le délai,
// une API lente faisait tomber la fonction au mur, Resend rejouait, et la réservation, reprise après quatre minutes, récupérait
// la pièce jointe seule. Désormais un échec PASSAGER — un délai dépassé ou un abandon, le réseau coupé (le flux d'un
// téléchargement compris), un 5xx, un 408, un 425 ou un 429, la base ou le stockage momentanément en erreur, une exception —
// laisse la réservation À REPRENDRE, ne consigne rien, et la réception rend 503 : Resend rejoue. Un échec DÉFINITIF — un autre
// 4xx de Resend ou du téléchargement (la pièce jointe n'existe plus), un refus rendu par la base, le stockage qui refuse le
// fichier — se consigne en dépôt échoué comme avant ; le format, le poids, le vide et le bordereau restent des issues finales.
/** Un statut HTTP qui dit « plus tard » : 408, 425, 429, ou une erreur du serveur (5xx). */
export function statutPassager(statut: number): boolean {
  return statut === 408 || statut === 425 || statut === 429 || (statut >= 500 && statut <= 599)
}

// LA CLÉ ET LE LIEN QUI SE RÉPARENT (seconde relecture adverse du 19/12/2026). Un 401 ou un 403 de l'API de Resend dit la clé
// refusée — révoquée, changée, restreinte à l'envoi —, celui du lien de téléchargement un lien expiré : tenus pour définitifs, toutes
// les pièces jointes reçues pendant que la clé est cassée se consignaient en dépôt échoué, et chaque client devait tout renvoyer,
// alors que la clé se répare et que chaque rejeu redemande un lien neuf. Ils se rejouent comme un échec passager, et se consignent
// à la dernière tentative si rien n'a changé (au plus huit demandes de métadonnées, sans lecture payée).
/** Un statut de Resend (son API, ou le lien de téléchargement qu'elle rend) qui se répare : passager, 401 ou 403. */
export function statutPassagerDeResend(statut: number): boolean {
  return statut === 401 || statut === 403 || statutPassager(statut)
}

// Les genres d'erreur passagers de l'API de Resend (resend.com/docs/api-reference/errors, lue le 19/12/2026 : 429, 500, 503), lus
// quand l'erreur ne porte pas son statut : `application_error` est aussi celui d'un `fetch` qui lève ou s'abandonne (le SDK 6.50
// le rend, `statusCode` nul).
const GENRES_PASSAGERS_DE_RESEND = new Set([
  "application_error", "service_unavailable", "dns_lookup_failed", "rate_limit_exceeded",
  // La clé refusée (401, 403 ; `statutPassagerDeResend`), sous son seul genre.
  "missing_api_key", "invalid_api_key", "restricted_api_key",
])

/** L'erreur que le SDK de Resend rend est-elle passagère ? Son statut d'abord, sinon son genre ; un genre inconnu est définitif. */
export function echecPassagerDeResend(erreur: unknown): boolean {
  if (erreur === null || typeof erreur !== "object") return false
  const { statusCode, name } = erreur as { statusCode?: unknown; name?: unknown }
  if (typeof statusCode === "number" && Number.isInteger(statusCode)) return statutPassagerDeResend(statusCode)
  return typeof name === "string" && GENRES_PASSAGERS_DE_RESEND.has(name)
}

/** L'erreur du stockage est-elle passagère ? Sans statut (le réseau, `StorageUnknownError`), ou un statut passager. */
export function echecPassagerDuStockage(erreur: unknown): boolean {
  if (erreur === null || typeof erreur !== "object") return true
  const { status } = erreur as { status?: unknown }
  return !(typeof status === "number" && Number.isInteger(status)) || statutPassager(status)
}

/**
 * Le refus RENDU par la base est-il passager ? Les classes SQLSTATE de la connexion (08), d'une transaction à reprendre (40 :
 * sérialisation, interblocage), des ressources (53) et d'une instruction interrompue (57 : délai, arrêt), les erreurs de
 * connexion de PostgREST (PGRST000 à PGRST003), ou un statut passager.
 */
export function refusPassagerDeLaBase(erreur: unknown): boolean {
  if (erreur === null || typeof erreur !== "object") return false
  const { code, status } = erreur as { code?: unknown; status?: unknown }
  if (typeof code === "string" && (/^(08|40|53|57)[0-9A-Z]{3}$/.test(code) || /^PGRST00[0-3]$/.test(code))) return true
  return typeof status === "number" && Number.isInteger(status) && statutPassager(status)
}

// LA DERNIÈRE TENTATIVE DE RESEND (resend.com/docs/webhooks/retries-and-replays, lue le 19/12/2026) : huit tentatives, la première
// tout de suite, chacune des suivantes après l'échec de la précédente, 5 s, 5 min, 30 min, 2 h, 5 h, 10 h et 10 h plus tard. La
// septième part au plus tôt 17 h 35 après l'évènement (et au plus tard vers 17 h 50, chaque tentative tenant 150 s au plus), la
// huitième au plus tôt 27 h 35 après. Aucun en-tête ne dit le rang d'une tentative, et la réservation ne compte pas les siennes
// (sa reprise remet `reservee_le` à l'heure) : l'âge de l'évènement, que Resend signe (`created_at`, le même à chaque tentative),
// les départage. Au-delà de 22 h, la tentative est la dernière — ou un rejeu que le cabinet demande — : un échec passager s'y
// consigne enfin en dépôt échoué, et la réception rend 200, comme avant. Un `created_at` absent ou illisible tient chaque tentative
// pour la dernière (le côté qui laisse une trace) : la consigne d'hier.
const DERNIERE_TENTATIVE_APRES_MS = 79_200_000
// UN INSTANT À VENIR (seconde relecture adverse du 19/12/2026) : un `created_at` loin devant l'horloge de la fonction — celle de
// Resend ou la nôtre fausse — ne vieillissait jamais assez : chaque tentative passait pour une première, et la huitième rendait
// encore 503, la pièce jointe perdue sans trace. Au-delà d'une heure d'avance, l'instant se tient pour illisible (la dernière).
const AVANCE_ADMISE_DE_L_INSTANT_MS = 3_600_000

/** Vrai quand l'évènement créé à `creeLe` (ISO 8601) a plus de 22 h à `maintenantMs`, ou quand son instant ne se lit pas. */
export function derniereTentative(creeLe: unknown, maintenantMs: number): boolean {
  if (typeof creeLe !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(creeLe)) return true
  const instant = Date.parse(creeLe)
  if (!Number.isFinite(instant) || instant - maintenantMs > AVANCE_ADMISE_DE_L_INSTANT_MS) return true
  return maintenantMs - instant >= DERNIERE_TENTATIVE_APRES_MS
}

/** Le code du dossier que désigne le premier destinataire au domaine de collecte, ou null : aucun n'en désigne. */
function codeDeCollecte(destinataires: readonly string[]): string | null {
  const suffixe = `@${DOMAINE_COLLECTE}`
  return destinataires.map(extractEmail)
    .filter((adresse) => adresse.endsWith(suffixe))
    .map((adresse) => adresse.slice(0, -suffixe.length))
    .find((code) => code !== "") ?? null
}

async function hashBytes(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes)
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("")
}

// Doit lister TOUTES les classifications que rend `extract-piece`, y compris celles ajoutées après
// coup : cette union était restée à quatre valeurs alors que la classification en rendait six, et un
// type qui ment ne protège de rien — c'est ce qui a laissé passer le défaut corrigé plus bas.
interface ExtractionPiece {
  classification: "releve_bancaire" | "cotisation" | "attestation" | "autre" | "facture" | "facture_vente"
  date_piece: string | null
  tiers: string | null
  montant_ht: number | null
  montant_tva: number | null
  montant_ttc: number | null
  confiance: "haute" | "moyenne" | "basse"
  // La date vient de la règle de dernier recours (la première du document) : la confiance écrite ne dépasse alors pas
  // « moyenne » (`confianceDeLExtraction`, bloc dateDeduite plus bas).
  _date_deduite?: boolean
  // Le texte lu par Textract : la devise s'y lit (`deviseDuTexte`, bloc copié plus bas), comme aux trois autres dépôts.
  texte_ocr?: string | null
}

// Où va un document une fois classé, et sous quelle forme. Copie assumée de `orientationDe`
// (src/lib/extraction.ts) : cette fonction est auto-portée, elle ne peut rien importer de src/.
//
// **C'est la troisième copie de cette règle, et celle qui a été oubliée.** `depot.ts` et
// `importFichiers.ts` ont été unifiés derrière `orientationDe` quand les bordereaux de
// télétransmission sont devenus des recettes ; ce chemin-ci, lui, est resté sur son test binaire
// `classification === "facture"`. Conséquence en production : un bordereau reçu par e-mail tombait
// dans la branche « Documents » avec `categorie: "facture_vente"`, une valeur que le CHECK de
// `documents_divers` refuse — l'insertion échouait, la pièce jointe était perdue et le fichier restait
// orphelin dans le stockage. Le client envoyait son bordereau, rien n'arrivait, et seul un
// `console.error` en gardait trace.
//
// La leçon tient en une ligne : une règle dupliquée se corrige dans TOUTES ses copies le même jour.
// `receiveEmailOrientation.test.ts` lit désormais cette source-ci et la source de `src/lib` pour
// vérifier qu'elles rendent la même chose sur toutes les classifications.
type ClassificationDocument = ExtractionPiece["classification"]
type CategorieDocument = "releve_bancaire" | "cotisation" | "attestation" | "autre"
type Orientation =
  | { destination: "pieces"; type_piece: "achat" | "vente" }
  | { destination: "documents"; categorie: CategorieDocument }

function orientationDe(classification: ClassificationDocument): Orientation {
  if (classification === "facture") return { destination: "pieces", type_piece: "achat" }
  if (classification === "facture_vente") return { destination: "pieces", type_piece: "vente" }
  return { destination: "documents", categorie: classification }
}

// ── LES PAGES LUES À LA RÉCEPTION (EXTRACT-PAGES-Q1 (B), tranchée par le cabinet le 14/12/2026 ; `pages_lues_a_la_reception`, en production, 322) ──
// extract-piece compte, pour la seule clé secrète, les PAGES que Textract lit pour un dossier dans le jour de Paris, sous un
// plafond (son bloc du même nom) : il lui faut le dossier de la pièce jointe, que cet en-tête lui dit. Au plafond, elle rend 429
// sans rien lire, et la pièce jointe se dépose sans lecture, comme toute lecture refusée (« extract-piece a répondu … » au
// journal) ; le plafond des documents (RECEP-Q1) reste. La constante, LEVÉE avec le rangement de la migration dans l'export, et
// son jumeau `PAGES_LUES_A_LA_RECEPTION_EN_BASE` de src/lib/pagesLuesALaReception.ts (edgePagesLuesALaReception.test.ts les veut
// égaux). Baissée (l'état d'avant, et celui du retour) : l'appel d'hier, sans l'en-tête. Levée, cette fonction se déploie AVANT
// extract-piece : l'en-tête ne gêne pas une extract-piece qui ne le lit pas encore, quand une extract-piece levée refuse une lecture
// qui ne dit pas son dossier ; au retour, extract-piece se rebaisse d'abord, puis celle-ci.
const PAGES_LUES_A_LA_RECEPTION_EN_BASE = true
const EN_TETE_DU_DOSSIER_DE_LA_RECEPTION = "x-dossier-reception"

/** Les en-têtes de l'appel à extract-piece : la clé secrète en `apikey`, jamais en porteur, et, levée, le dossier. */
function enTetesDeLaLecture(cleSecrete: string, dossierId: string): Record<string, string> {
  return PAGES_LUES_A_LA_RECEPTION_EN_BASE
    ? { apikey: cleSecrete, [EN_TETE_DU_DOSSIER_DE_LA_RECEPTION]: dossierId }
    : { apikey: cleSecrete }
}
// ── FIN DES PAGES LUES À LA RÉCEPTION ──

// Même appel que celui que fait le navigateur (lib/extraction.ts côté client) mais depuis le serveur —
// pas de session utilisateur ici, donc la clé secrète sert d'autorisation. Elle part dans l'en-tête
// `apikey` et nulle part ailleurs : ce n'est pas un jeton, et la plateforme refuse une clé de cette
// forme en `Authorization` (voir `appelantAutorise` dans extract-piece). Best-effort : un échec
// (Textract, format refusé...) ne doit pas bloquer l'import, juste laisser les champs vides à compléter
// à la main, comme pour un dépôt manuel dont l'extraction aurait échoué. Mais un refus se JOURNALISE :
// muet, un changement de contrat entre les deux fonctions ferait arriver chaque pièce jointe sans
// lecture, et rien ne le dirait.
//
// UN BORDEREAU RECONNU PAR LA LECTURE (BOR6, troisième partie, 27/11/2026) : une photo d'un bordereau de télétransmission, ou un
// PDF numérisé, échappe à la lecture de la couche de texte ci-dessous (`formeDUnBordereauDansLePdf`) ; extract-piece le
// reconnaît sur sa lecture (Textract) et le refuse sous un code (422, `bordereau`), sans rien citer au modèle ni rien rendre. Ce
// refus n'est pas une lecture ratée : la pièce jointe s'écarte, comme le bordereau en PDF. D'où la lecture AVANT le stockage.
//
// LA LECTURE BORNÉE PAR LE BUDGET DE LA RÉCEPTION (relecture adverse du 12/12/2026) : l'appel n'avait aucun délai, et une lecture
// longue menait la réception jusqu'au mur de la plateforme, qui la coupe sans réponse. Il s'abandonne à `delaiMs` (ce qui reste
// avant `MARGE_APRES_LA_LECTURE_MS`, voir le budget plus bas) : rien ne se dépose alors, comme sur une panne passagère
// (RECEP-BUDGET-Q1 (A), réponse du cabinet du 28/12/2026 ; la pièce jointe se déposait sans lecture, et la photo d'un bordereau
// entrait) — la réception rend 503, Resend rejoue, et à la dernière tentative la pièce jointe se consigne en dépôt échoué. La
// minuterie passe par `setTimeout`, que le harnais des contrats sait rendre immédiate.
//
// LE NUMÉRO DE SÉCURITÉ SOCIALE LU (PATIENT-DOC-Q1 (A), préparé le 24/12/2026) : extract-piece, sa constante levée, refuse en 422
// `numero_de_securite_sociale` le document dont la lecture porte un numéro à clé juste. Le code se reconnaît ici quelle que soit
// la constante de cette fonction (`NUMEROS_DE_SECURITE_SOCIALE_ECARTES_A_LA_RECEPTION`) : tant qu'extract-piece est baissée, il
// n'arrive jamais.
//
// UNE PANNE PASSAGÈRE DE LA LECTURE NE DÉPOSE RIEN (RECEP-PASSAGER-Q1 (A), réponse du cabinet du 27/12/2026). Une lecture en panne
// déposait la pièce jointe SANS lecture : la photo d'un bordereau, que seule la lecture reconnaît, entrait alors au dossier. Une
// panne passagère — extract-piece injoignable, un 5xx autre que 500 (la plateforme, le compteur des pages qui ne répond pas, 503),
// un 500 qu'extract-piece marque `lecture_passagere` (Textract ou S3 en panne ou au débit dépassé), un 429 qui n'est pas le
// plafond des pages — rend `passagere` : rien ne se dépose, la réception rend 503 et Resend rejoue l'e-mail ; à la dernière
// tentative, la pièce jointe se consigne en dépôt échoué (`echecPassager`). Le plafond atteint (le 429 `plafond_des_pages`)
// reste un dépôt sans lecture, comme tout refus définitif (un document que Textract ne lira jamais). Le temps qui manque à la
// lecture — trop peu pour la lancer, ou la lecture abandonnée à l'échéance — suit le chemin de la panne (RECEP-BUDGET-Q1 (A)).
// Les deux codes sont ceux d'extract-piece (receiveEmailLecturePassagere.test.ts les confronte).
const CODE_DE_LA_LECTURE_PASSAGERE = "lecture_passagere"
const CODE_DU_PLAFOND_DES_PAGES = "plafond_des_pages"
type LectureDUnePieceJointe =
  | { etat: "lue"; extraction: ExtractionPiece } | { etat: "bordereau" } | { etat: "numero_de_securite_sociale" } | { etat: "ratee" }
  | { etat: "abandonnee" } | { etat: "passagere" }

/** Le code que porte le corps d'un refus d'extract-piece, lu sous sa borne ; nul s'il n'en porte pas. */
async function codeDuRefusDeLaLecture(res: Response): Promise<unknown> {
  const corps = await jsonSousSaBorne(res, BORNE_D_UN_REFUS_DE_LA_LECTURE)
  return corps !== null && typeof corps === "object" ? (corps as { code?: unknown }).code : undefined
}

async function classifierEtExtraire(
  bytes: Uint8Array, supabaseUrl: string, cleSecrete: string, delaiMs: number, dossierId: string,
): Promise<LectureDUnePieceJointe> {
  const abandon = new AbortController()
  const minuterie = setTimeout(() => abandon.abort(), delaiMs)
  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/extract-piece`, {
      method: "POST",
      headers: enTetesDeLaLecture(cleSecrete, dossierId),
      body: bytes,
      signal: abandon.signal,
    })
    if (!res.ok) {
      if (res.status === 422) {
        const code = await codeDuRefusDeLaLecture(res)
        if (code === "bordereau") return { etat: "bordereau" }
        if (code === "numero_de_securite_sociale") return { etat: "numero_de_securite_sociale" }
      } else if (res.status === 429 || res.status === 500) {
        const code = await codeDuRefusDeLaLecture(res)
        if (res.status === 429 ? code !== CODE_DU_PLAFOND_DES_PAGES : code === CODE_DE_LA_LECTURE_PASSAGERE) {
          console.error(`[receive-email] extract-piece a répondu ${res.status}, une panne passagère : rien de déposé, l'e-mail se rejouera`)
          return { etat: "passagere" }
        }
      } else if (res.status > 500) {
        console.error(`[receive-email] extract-piece a répondu ${res.status}, une panne passagère : rien de déposé, l'e-mail se rejouera`)
        await res.body?.cancel().catch(() => {})
        return { etat: "passagere" }
      }
      console.error(`[receive-email] extract-piece a répondu ${res.status} : pièce jointe déposée sans lecture`)
      // Le corps d'un autre refus ne se lit pas : il s'annule (déjà lu sous sa borne, un 422 ne s'annule plus, sans effet).
      await res.body?.cancel().catch(() => {})
      return { etat: "ratee" }
    }
    // La lecture rendue, lue sous sa borne (relecture de sécurité du 19/12/2026) comme toute réponse d'un appel sortant : au-delà,
    // ou hors JSON, une lecture ratée — la pièce jointe se dépose sans lecture, et la relecture groupée du cabinet la reprend.
    const result = await jsonSousSaBorne(res, BORNE_DE_LA_LECTURE_RENDUE)
    if (result === null || typeof result !== "object") {
      console.error("[receive-email] lecture d'extract-piece illisible ou au-delà de sa borne : pièce jointe déposée sans lecture")
      return { etat: "ratee" }
    }
    return (result as { error?: unknown }).error ? { etat: "ratee" } : { etat: "lue", extraction: result as ExtractionPiece }
  } catch (err) {
    if (abandon.signal.aborted) {
      console.error(`[receive-email] lecture abandonnée après ${Math.round(delaiMs / 1000)} s (budget de la réception) : rien de déposé, l'e-mail se rejouera`)
      return { etat: "abandonnee" }
    }
    // extract-piece injoignable (le réseau, la plateforme) : une panne passagère, rien de déposé (RECEP-PASSAGER-Q1 (A)).
    console.error("Appel extract-piece échoué:", genreDeLException(err))
    return { etat: "passagere" }
  } finally {
    clearTimeout(minuterie)
  }
}

/** `faire`, sous un signal que la minuterie abandonne après `delaiMs` ; la minuterie se lève quoi qu'il arrive. */
async function sousDelai<T>(delaiMs: number, faire: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const abandon = new AbortController()
  const minuterie = setTimeout(() => abandon.abort(), delaiMs)
  try {
    return await faire(abandon.signal)
  } finally {
    clearTimeout(minuterie)
  }
}

// LE RETRAIT D'UN FICHIER DÉPOSÉ, VÉRIFIÉ (DEPOT-EDGE-Q1) : « retire » quand le stockage le rend retiré (le bloc
// retraitDuDepot) ; « refusé » sur une erreur, « sans effet » sur une réponse qui ne le nomme pas, « interrompu » sur une
// exception. Ne lève jamais, et ne journalise rien : l'appelant compte ce qui reste.
async function retirerLeFichierDepose(
  supabase: ReturnType<typeof createClient>, chemin: string,
): Promise<"retire" | "refusé" | "sans effet" | "interrompu"> {
  try {
    const { data, error } = await supabase.storage.from("pieces").remove([chemin])
    if (error) return "refusé"
    return cheminsRetires([chemin], nomsRendusRetires(data)).length === 1 ? "retire" : "sans effet"
  } catch {
    return "interrompu"
  }
}

// LA TRACE D'UNE PIÈCE JOINTE ÉCARTÉE (ligne 22.7 ; décision du cabinet du 13/10/2026, S226-Q3). Écartée sans trace,
// elle manquait à tout le monde : le client croyait l'avoir envoyée, le cabinet n'en savait rien — le journal de la
// fonction ne se garde qu'un temps et ne s'ouvre pas depuis l'application. Une ligne par pièce jointe dans
// `pieces_jointes_ecartees`, que l'onglet Justificatifs du cabinet lit : le dossier, la raison, le poids — jamais le nom
// du fichier, son extension, l'expéditeur ni l'objet. Resend rejoue le webhook quand la fonction échoue en cours de
// route : la clé — le dossier, et l'EMPREINTE des deux identifiants que Resend donne à la pièce jointe, jamais ces
// identifiants eux-mêmes, qui désigneraient un e-mail qu'on peut relire chez Resend — fait qu'un rejeu n'écrit rien de
// plus (`on conflict do nothing`). L'erreur se lit et se journalise sans lever — ce qui lèverait en chemin aussi : rien
// ne recharge derrière, et la pièce jointe suivante se traite.
//
// LE DÉPÔT QUI A ÉCHOUÉ (ligne 22.8 ; décision du cabinet du 13/10/2026, S227-Q3). Les autres pertes d'une pièce jointe
// — Resend ne la rend pas, son téléchargement échoue, la recherche de doublon tombe, le stockage ou l'insertion refusent,
// une exception — n'avaient, elles aussi, que le journal : la fonction répond 200, et Resend ne rejoue pas. Elles
// s'écrivent sous la raison `depot`, avec le poids de la pièce jointe s'il a été lu, INCONNU (null) sinon — jamais
// deviné : la migration `pieces_jointes_ecartees_depot` ne l'admet que pour cette raison. Une pièce jointe déjà au
// dossier (même empreinte) n'est pas une perte : rien ne s'écrit. Depuis la relecture adverse du 19/12/2026, seul un échec
// DÉFINITIF s'y écrit d'emblée ; un échec passager se rejoue, et ne s'y écrit qu'à la dernière tentative de Resend
// (`statutPassager`, `derniereTentative`).
//
// LA PIÈCE JOINTE ARRIVÉE VIDE (ligne 22.91 ; décision du cabinet du 13/10/2026, S228-Q2). Une pièce jointe de 0 octet
// n'était que sautée : elle s'écrit sous la raison `vide`, au poids ZÉRO — la migration `pieces_jointes_ecartees_vide`
// n'admet zéro que pour elle, et ne l'admet pas d'un autre poids.
//
// Le gestionnaire l'appelle par `noterLaPieceJointeEcartee`, sa jumelle propre à chaque réception, qui retient aussi les
// dépôts échoués de CETTE réception (EDGE-Q2 ; SECU5, relecture de sécurité du 02/12/2026).
//
// LA TRACE QUE LA BASE N'ÉCRIT PAS (edge-receive-email-1901#1, relecture adverse du 01/01/2027) : l'issue se rend — écrite (ou
// déjà là : l'upsert n'écrit rien), passagère (la base momentanément en erreur, `refusPassagerDeLaBase`, ou une exception), ou
// refusée (une contrainte). Elle se perdait sans trace sous un 200 : une trace passagère se rejoue désormais, comme le dépôt
// (la règle d'en tête, 19/12/2026) — la réservation reste ouverte, la réception rend 503 ; un refus définitif garde le journal.
async function consignerLaPieceJointeEcartee(
  supabase: ReturnType<typeof createClient>, dossierId: string, emailId: string, pieceJointeId: string,
  raison: "format" | "taille" | "depot" | "vide" | "bordereau" | "numero_de_securite_sociale", octets: number | null,
): Promise<"ecrite" | "passagere" | "refusee"> {
  let erreur: string | null
  let issue: "ecrite" | "passagere" | "refusee" = "ecrite"
  try {
    const empreinte = await hashBytes(new TextEncoder().encode(JSON.stringify([emailId, pieceJointeId])))
    const { error } = await supabase
      .from("pieces_jointes_ecartees")
      .upsert({ dossier_id: dossierId, raison, octets, empreinte }, { onConflict: "dossier_id,empreinte", ignoreDuplicates: true })
    erreur = error ? genreDeLErreur(error) : null
    if (error) issue = refusPassagerDeLaBase(error) ? "passagere" : "refusee"
  } catch (err) {
    erreur = genreDeLException(err)
    issue = "passagere"
  }
  if (erreur !== null) {
    console.error(`[receive-email] pièce jointe écartée NON consignée (${raison}, ${octets === null ? "poids inconnu" : `${octets} octets`}) : ${erreur}`)
  }
  return issue
}

// LES ÉLÉMENTS DE L'E-MAIL QUI NE SONT PAS DES PIÈCES JOINTES, COMPTÉS AU JOURNAL (ligne 22.92 ; décision du cabinet du
// 13/10/2026, S228-Q4). Resend range dans `attachments` tout fichier que porte l'e-mail, chacun avec sa disposition et
// son type DÉCLARÉ (documentation publique de l'événement `email.received` : resend.com/docs/webhooks/emails/received,
// dont l'exemple porte une image « inline ») ; la boucle de dépôt ne prend que
// les vraies pièces jointes (`"attachment"`), et les autres partaient sans aucune trace — or un PDF « inline » peut être
// une facture que le client croit avoir envoyée. Avant de décider, le cabinet veut les COMPTER sur les e-mails réels :
// leur nombre, par disposition (inline, une autre, aucune) et par famille de type DÉCLARÉ (PDF, image, autre). Ce type
// n'est ici qu'un compte, jamais une décision de dépôt — celle-ci se prend sur le nom et les octets (bornes des seaux,
// ligne 22.6). Rien n'est lu chez Resend, téléchargé, déposé ni écrit en base pour eux ; et la ligne ne porte ni leur
// nom, ni leur identifiant, ni leur disposition ou leur type tels quels — un en-tête MIME peut porter le nom du fichier
// (`name=`, `filename=`) — : des comptes seulement.
type DispositionComptee = "inline" | "autre" | "aucune"
type FamilleComptee = "pdf" | "image" | "autre"

function dispositionComptee(brute: unknown): DispositionComptee {
  if (brute === undefined || brute === null || brute === "") return "aucune"
  if (typeof brute !== "string") return "autre"
  return brute.split(";")[0].trim().toLowerCase() === "inline" ? "inline" : "autre"
}

function familleComptee(brut: unknown): FamilleComptee {
  if (typeof brut !== "string") return "autre"
  const type = brut.split(";")[0].trim().toLowerCase()
  if (type === "application/pdf") return "pdf"
  return type.startsWith("image/") ? "image" : "autre"
}

/** Ce que le journal dit des éléments de `attachments` qui ne sont pas des pièces jointes : des comptes, sans nom. */
function compteDesElementsIntegres(elements: readonly unknown[]): string {
  const comptes: Record<DispositionComptee, Record<FamilleComptee, number>> = {
    inline: { pdf: 0, image: 0, autre: 0 }, autre: { pdf: 0, image: 0, autre: 0 }, aucune: { pdf: 0, image: 0, autre: 0 },
  }
  let total = 0
  for (const element of elements) {
    const e = (element !== null && typeof element === "object" ? element : {}) as Record<string, unknown>
    // Le complément EXACT du filtre des pièces jointes : tout ce qui n'est pas `"attachment"`, l'absence comprise.
    if (e.content_disposition === "attachment") continue
    comptes[dispositionComptee(e.content_disposition)][familleComptee(e.content_type)] += 1
    total += 1
  }
  const dits = (d: DispositionComptee) => {
    const c = comptes[d]
    return `${c.pdf + c.image + c.autre} (PDF ${c.pdf}, image ${c.image}, autre ${c.autre})`
  }
  return `${total} élément(s) de l'e-mail hors pièces jointes, non déposé(s) — inline ${dits("inline")} ; `
    + `autre disposition ${dits("autre")} ; sans disposition ${dits("aucune")}`
}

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

// ── DÉBUT COPIE bornesDesPieces ──────────────────────────────────────────────────────────────────────────────────────
// LA BORNE D'UNE PIÈCE ET LE TYPE SOUS LEQUEL ELLE SE DÉPOSE (ligne 22.6). L'original vit dans src/lib/bornesStockage.ts ;
// il est copié À L'IDENTIQUE dans receive-email, auto-portée, et bornesDesPiecesCopie.test.ts compare la copie au
// caractère près et l'exécute contre l'original.

/**
 * La plus grande pièce déposée, 20 Mio (20 971 520 octets) : décision du cabinet du 13/10/2026 (S226-Q1), la borne que
 * receive-email appliquait déjà aux pièces jointes. Au-dessus du plus gros fichier d'aujourd'hui (1,4 Mo) et d'une photo
 * de téléphone (3 à 15 Mo), en dessous du plafond du plan gratuit (50 Mo) ; la lecture automatique, elle, s'arrête à
 * 10 Mio (extract-piece). La changer, c'est la changer ici, dans cette copie, et par une nouvelle migration du seau :
 * `bornes_du_stockage` est appliquée.
 */
export const TAILLE_MAX_PIECE = 20 * 1024 * 1024

/** Le type d'une pièce d'après son extension : celles que l'application accepte depuis toujours. */
const TYPES_PAR_EXTENSION: ReadonlyMap<string, string> = new Map([
  ['pdf', 'application/pdf'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['png', 'image/png'], ['csv', 'text/csv'],
])

/** Le type d'une pièce d'après ses premiers octets, quand son nom ne le dit pas : PDF, JPEG ou PNG. */
function typeParSignature(o: Uint8Array): string | null {
  if (o[0] === 0x25 && o[1] === 0x50 && o[2] === 0x44 && o[3] === 0x46) return 'application/pdf'
  if (o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff) return 'image/jpeg'
  if (o[0] === 0x89 && o[1] === 0x50 && o[2] === 0x4e && o[3] === 0x47) return 'image/png'
  return null
}

// UNE PHOTO HEIC SOUS UN NOM D'IMAGE (relecture adverse du dépôt depuis un iPhone, 19/12/2026). L'iPhone photographie en HEIC
// (HEIF) ; Mail d'iOS en joint souvent, une application de partage peut la renommer « .jpg », et Safari d'un Mac peut transcoder
// une photo en HEIC sans changer de lui-même ce qu'il annonce (https://bugs.webkit.org/show_bug.cgi?id=303803). Sous ce nom,
// l'extension la faisait partir en `image/jpeg`, que ni Textract (JPEG, PNG, PDF, TIFF :
// https://docs.aws.amazon.com/textract/latest/dg/limits-document.html) ni le poste du cabinet ne lisent. Ses octets font foi :
// la boîte ISO « ftyp » d'une marque HEVC (ISO/IEC 23008-12, annexe B) à l'octet 4. Une autre marque ISO (AVIF, `mif1`) n'est
// pas dite HEIC : rien n'est deviné au-delà de la liste. Dans ce bloc, pour que la réception par e-mail l'écarte aussi.
const MARQUES_HEIC = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs'])

/** Les premiers octets d'un HEIC : la boîte « ftyp » d'une marque HEVC. */
function marqueHeic(debut: Uint8Array): boolean {
  if (debut.length < 12) return false
  const texte = String.fromCharCode(...debut.subarray(4, 12))
  return texte.startsWith('ftyp') && MARQUES_HEIC.has(texte.slice(4))
}

/**
 * Le type sous lequel une pièce se dépose, ou null si l'application ne la prend pas : son extension d'abord, comme
 * l'import l'a toujours fait ; sinon sa signature — un PDF renommé sans extension reste un PDF. Le type que déclare le
 * navigateur ou l'expéditeur d'un e-mail ne compte pas. Une extension d'image (JPEG, PNG) sur les octets d'un HEIC ne
 * vaut rien : la pièce n'est pas prise.
 */
export function typeDUnePiece(nom: string, debut: Uint8Array): string | null {
  const point = nom.lastIndexOf('.')
  const parExtension = point < 0 ? undefined : TYPES_PAR_EXTENSION.get(nom.slice(point + 1).toLowerCase())
  if ((parExtension === 'image/jpeg' || parExtension === 'image/png') && marqueHeic(debut)) return null
  return parExtension ?? typeParSignature(debut)
}
// ── FIN COPIE bornesDesPieces ────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT COPIE formatOfxQif ─────────────────────────────────────────────────────────────────────────────────────────
// Copié À L'IDENTIQUE dans receive-email (PRATOFX-Q2 (A), décision du cabinet du 21/12/2026 : un relevé reçu par e-mail se
// reconnaît par la même règle) ; releveOfxQifALaReceptionCopie.test.ts compare la copie au caractère près et l'exécute.
export type FormatOfxQif = 'ofx-sgml' | 'ofx-xml' | 'qif'

/**
 * Le format d'un relevé d'après le début de son texte : l'en-tête d'un OFX 1.x (`OFXHEADER:100`), la déclaration d'un OFX 2.x
 * (`<?OFX`, après une éventuelle déclaration XML et des commentaires), la première ligne d'un QIF (`!Type`, `!Account`,
 * `!Option`, `!Clear`) — sinon null.
 */
export function formatOfxQif(texte: string): FormatOfxQif | null {
  const t = texte.replace(/^\uFEFF/, '').trimStart()
  if (/^OFXHEADER\s*:\s*100\b/i.test(t)) return 'ofx-sgml'
  // Le corps d'un commentaire ne franchit jamais un « --> » : un seul découpage d'une suite de commentaires, donc un temps
  // linéaire. Le corps paresseux d'hier pouvait s'étendre jusqu'au « --> » suivant, et une suite de k commentaires non suivie
  // de « <?OFX » essayait ses 2^(k-1) découpages : quarante commentaires, 321 octets, ne se jugeaient pas en une minute
  // (relecture du 01/01/2027, nl-11#1). Seul un « --> » orphelin entre deux commentaires, hors de la syntaxe XML, cesse de passer.
  if (/^(<\?xml[^>]*\?>\s*)?(<!--(?:(?!-->)[\s\S])*-->\s*)*<\?OFX\b/i.test(t)) return 'ofx-xml'
  if (/^!(Type|Account|Option|Clear)\b/i.test(t)) return 'qif'
  return null
}
// ── FIN COPIE formatOfxQif ───────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT COPIE releveOfxQif ─────────────────────────────────────────────────────────────────────────────────────────
// Ce qui fait un relevé OFX ou QIF, son extension ET le début de son contenu, et le type sous lequel il se dépose : copié À
// L'IDENTIQUE dans receive-email (PRATOFX-Q2 (A), décision du cabinet du 21/12/2026), avec le bloc formatOfxQif ;
// releveOfxQifALaReceptionCopie.test.ts compare la copie au caractère près et l'exécute contre ce module.
/** Le type sous lequel un relevé OFX ou QIF part au seau des pièces. */
export const TYPE_D_UN_RELEVE_OFX_QIF = 'text/plain'

/** Les extensions d'un relevé OFX ou QIF, celles que la réponse du cabinet nomme. */
const EXTENSIONS_D_UN_RELEVE_OFX_QIF: ReadonlySet<string> = new Set(['ofx', 'qif'])

/**
 * Ce que l'on lit d'un fichier pour reconnaître son format : 16 Kio. L'en-tête d'un OFX 1.x et la première ligne d'un QIF
 * tiennent dans les premiers octets ; un OFX 2.x peut faire précéder sa déclaration d'une déclaration XML et de commentaires,
 * que l'import lit en entier (`formatOfxQif`) — au-delà de 16 Kio de commentaires, le fichier n'est pas reconnu ici, et son
 * refus le dit.
 */
export const OCTETS_LUS_POUR_LE_FORMAT = 16 * 1024

function extensionDe(nom: string): string | null {
  const point = nom.lastIndexOf('.')
  return point < 0 ? null : nom.slice(point + 1).toLowerCase()
}

/** Le nom d'un fichier porte-t-il l'extension d'un relevé OFX ou QIF ? */
export function porteLExtensionDUnReleveOfxQif(nom: string): boolean {
  const extension = extensionDe(nom)
  return extension !== null && EXTENSIONS_D_UN_RELEVE_OFX_QIF.has(extension)
}

/**
 * Le début d'un fichier en texte, pour sa reconnaissance : l'UTF-16 annoncé par sa marque d'ordre, sinon l'UTF-8 indulgent (sa
 * marque retirée) — les en-têtes que la règle reconnaît sont en ASCII, qu'un octet d'un autre encodage plus loin ne trouble pas.
 * La lecture du relevé, elle, se fait à l'import, par `decoderReleve`, qui en juge l'encodage entier.
 */
export function texteDuDebut(debut: Uint8Array): string {
  if (debut[0] === 0xff && debut[1] === 0xfe) return new TextDecoder('utf-16le').decode(debut.subarray(2))
  if (debut[0] === 0xfe && debut[1] === 0xff) return new TextDecoder('utf-16be').decode(debut.subarray(2))
  return new TextDecoder('utf-8').decode(debut)
}

/** Le début d'un fichier a-t-il la forme d'un relevé OFX ou QIF, par la règle de l'import de l'onglet Banque ? */
export function aLaFormeDUnReleveOfxQif(debut: Uint8Array): boolean {
  return formatOfxQif(texteDuDebut(debut)) !== null
}

// ── FIN COPIE releveOfxQif ───────────────────────────────────────────────────────────────────────────────────────────

/**
 * Le type sous lequel une pièce jointe REÇUE PAR E-MAIL se dépose (RECEP2-Q1a (C), décision du cabinet du 14/12/2026) : le
 * type de l'application (`typeDUnePiece`, la copie), sauf quand ses premiers octets sont ceux d'un PDF — un PDF renommé
 * « .csv » ou « .jpg » se dépose alors sous son vrai type, passe en lecture (dans la limite des lectures du jour) et peut être
 * reconnu comme bordereau de télétransmission par extract-piece, au lieu d'entrer en relevé bancaire sans avoir été lu. Hors
 * de la copie, que bornesDesPiecesCopie.test.ts compare au caractère près : la règle ne vaut que pour la réception par e-mail.
 *
 * UN RELEVÉ OFX OU QIF (PRATOFX-Q2 (A), décision du cabinet du 21/12/2026 : « par la même règle (extension et contenu) » que le
 * dépôt du praticien, PRAT-OFX-Q1) : son extension (`.ofx`, `.qif`) ET le début de son contenu (`aLaFormeDUnReleveOfxQif`, les
 * deux blocs copiés ci-dessus) en font un relevé, déposé en texte brut — jamais un type XML, qui pourrait porter du script —, un
 * type que le seau des pièces admet (la migration `bornes_du_stockage`). L'extension seule, ou le contenu seul, ne suffisent
 * pas : la pièce jointe suit la règle d'hier, et s'écarte sous `format`. Après le PDF : un PDF ainsi nommé reste un PDF, lu.
 * `debut` : les premiers octets, `OCTETS_LUS_POUR_LE_FORMAT` au plus (16 Kio, ce que juge le dépôt du praticien).
 */
export function typeDeLaPieceJointe(nom: string, debut: Uint8Array): string | null {
  if (typeParSignature(debut) === "application/pdf") return "application/pdf"
  if (porteLExtensionDUnReleveOfxQif(nom) && aLaFormeDUnReleveOfxQif(debut)) return TYPE_D_UN_RELEVE_OFX_QIF
  return typeDUnePiece(nom, debut)
}

// ── DÉBUT COPIE dateDeduite ──────────────────────────────────────────────────────────────────────────────────────────
// LE PLAFOND D'UNE DATE DÉDUITE, AUX QUATRE CHEMINS QUI ÉCRIVENT UNE EXTRACTION (PIECES-Q1, option (A)). L'original vit dans
// src/lib/dateDeduite.ts ; il est copié À L'IDENTIQUE dans receive-email, auto-portée — le quatrième chemin, la pièce jointe
// reçue par e-mail, qui écrivait la confiance d'extract-piece sans plafond (relecture du 04/11/2026) —, et
// dateDeduiteCopie.test.ts compare la copie au caractère près et l'exécute contre l'original.

/** Ce qu'une extraction dit de sa date et de sa confiance : les seuls champs que la règle lit. */
export interface LectureDeLaDate {
  date_piece: string | null
  _date_deduite?: boolean
}

/** La date de cette extraction vient-elle de la règle de dernier recours ? Seulement si elle en a rendu une. */
export function dateDeduite(extraction: LectureDeLaDate): boolean {
  return extraction._date_deduite === true && !!extraction.date_piece
}

/** La confiance qu'une pièce reçoit de son extraction : « haute » redescend à « moyenne » quand sa date est déduite. */
export function confianceDeLExtraction(
  extraction: LectureDeLaDate & { confiance: 'haute' | 'moyenne' | 'basse' },
): 'haute' | 'moyenne' | 'basse' {
  return dateDeduite(extraction) && extraction.confiance === 'haute' ? 'moyenne' : extraction.confiance
}
// ── FIN COPIE dateDeduite ────────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT COPIE retraitDuDepot ───────────────────────────────────────────────────────────────────────────────────────
// UN FICHIER DÉPOSÉ NE SE RETIRE QUE SUR UN REFUS RENDU PAR LA BASE, ET SON RETRAIT SE VÉRIFIE (la règle des écrans depuis le
// 28/11/2026 et DEPOT-CLIENT-Q1 ; portée aux Edge Functions par DEPOT-EDGE-Q1 (A), 01/12/2026, tranchée en autonomie sur la
// recommandation, à la demande du cabinet du 30/11/2026). L'original vit dans src/lib/retraitDuDepot.ts ; il est copié À
// L'IDENTIQUE dans receive-email et plateforme-agreee, auto-portées, et retraitDuDepotCopie.test.ts compare les copies au
// caractère près et les exécute contre l'original.

/**
 * L'erreur est-elle un REFUS que la base a rendu (une erreur PostgREST qui porte un code : 42501, P0001, 23514, 23505…) ? Seule
 * une réponse dit que rien n'a été écrit, et autorise à retirer le fichier déposé juste avant ; une coupure, un délai, une
 * réponse sans code (le client rend alors un code vide) laissent l'écriture incertaine — retirer le fichier risquerait une
 * ligne qui ne désigne plus rien, et un orphelin vaut mieux.
 */
export function refusRenduParLaBase(erreur: unknown): boolean {
  if (erreur === null || typeof erreur !== 'object') return false
  const code = (erreur as { code?: unknown }).code
  return typeof code === 'string' && code.trim() !== ''
}

/**
 * Les noms que la réponse d'un retrait rend : le stockage supprime en nommant les objets qu'il a supprimés, sous leur nom
 * entier. Nul quand la réponse n'est pas une liste : rien ne s'y lit retiré.
 */
export function nomsRendusRetires(donnees: unknown): string[] | null {
  if (!Array.isArray(donnees)) return null
  return donnees
    .map((o) => (o !== null && typeof o === 'object' ? (o as { name?: unknown }).name : undefined))
    .filter((n): n is string => typeof n === 'string')
}

/**
 * Les chemins demandés que la réponse NOMME retirés — jamais un succès supposé : un objet que le stockage ne retire pas (sa
 * policy, ou déjà absent) n'est pas rendu, sans erreur ; une erreur ou une réponse illisible (`rendus` nul) n'en nomme aucun.
 */
export function cheminsRetires(demandes: readonly string[], rendus: readonly string[] | null): string[] {
  if (rendus === null) return []
  return demandes.filter((c) => rendus.includes(c))
}
// ── FIN COPIE retraitDuDepot ─────────────────────────────────────────────────────────────────────────────────────────

// L'EMPREINTE UNIQUE AU DOSSIER (COURSES-BASE-Q1 (A)) : la migration PRÉPARÉE n° 72 (`empreinte_unique_au_dossier`) pose une
// contrainte unique sur (dossier_id, storage_hash) de `pieces` et de `documents_divers`. Une pièce jointe dont le même fichier est
// arrivé au dossier entre la relecture de l'empreinte et l'insertion (un autre e-mail qui le porte, le dépôt du client, l'import du
// cabinet, au même instant) y reçoit 23505 au nom de l'une des deux contraintes, que PostgREST rend en 409 sous son `message`
// (« duplicate key value violates unique constraint "…" » ; `details` recopie le dossier et l'empreinte, jamais journalisé).
// Levée, ce refus se traite comme le doublon que la relecture aurait vu : le fichier qu'on vient de déposer se retire (le retrait
// vérifié, un reste compté), rien ne se consigne pour le cabinet, la réservation s'achève, le journal compte un doublon ; tout
// autre 23505 (`pieces_flux_unique`, une clé primaire) garde son sort d'hier. Baissée, la réception d'hier, à l'octet : le refus
// se consigne en dépôt échoué. Jumelle d'EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE (src/lib/empreinteUniqueAuDossier.ts), que
// receiveEmailEmpreinteUnique.test.ts lui lie : levée dans le même commit que l'application, après la migration.
const EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE = false

// ── DÉBUT COPIE empreinteUniqueAuDossier ─────────────────────────────────────────────────────────────────────────────────
// Copié À L'IDENTIQUE dans receive-email, auto-portée (la reconnaissance du refus de la préparée 72 à la réception par e-mail) ;
// empreinteUniqueAuDossierCopie.test.ts compare la copie à ce bloc, la compile seule et l'exécute contre ce module.
/** Les deux contraintes de la migration, au nom que la base cite dans son refus. */
export const CONTRAINTE_DES_PIECES = 'pieces_empreinte_unique_au_dossier'
export const CONTRAINTE_DES_DOCUMENTS = 'documents_divers_empreinte_unique_au_dossier'

const AU_NOM_D_UNE_CONTRAINTE = new RegExp(`"(${CONTRAINTE_DES_PIECES}|${CONTRAINTE_DES_DOCUMENTS})"`)

/**
 * Le refus que rend la base quand une insertion, ou une mise à jour, heurte l'une des deux contraintes : le code 23505 ET le nom
 * de la contrainte dans son message (« duplicate key value violates unique constraint "…" »), jamais le code seul — une autre
 * clé unique (`pieces_flux_unique`, la clé primaire) dit autre chose. Faux, le drapeau baissé : la base ne le rend pas.
 */
export function estLeDoublonDeLEmpreinte(erreur: unknown, migrationEnBase: boolean): boolean {
  if (!migrationEnBase || erreur === null || typeof erreur !== 'object') return false
  const { code, message } = erreur as { code?: unknown; message?: unknown }
  return code === '23505' && typeof message === 'string' && AU_NOM_D_UNE_CONTRAINTE.test(message)
}
// ── FIN COPIE empreinteUniqueAuDossier ───────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT COPIE deviseDuTexte ────────────────────────────────────────────────────────────────────────────────────────
// LA DEVISE LUE SUR LE TEXTE D'UNE PIÈCE. L'original vit ici ; il est copié À L'IDENTIQUE dans receive-email, auto-portée (la
// pièce jointe reçue par e-mail, qui écrivait en euros les montants d'une facture en dollars : relecture du 28/11/2026), et
// deviseDuTexteCopie.test.ts compare la copie au caractère près et l'exécute contre l'original.
export const DEVISE_PIVOT = 'EUR'

// Les devises que la BCE cote et qu'on peut rencontrer sur une facture de fournisseur courant. La
// liste sert à reconnaître un symbole, pas à restreindre : une devise absente d'ici reste saisissable
// à la main, elle ne sera simplement pas devinée toute seule.
const SYMBOLES: [RegExp, string][] = [
  [/\bUSD\b|\$(?=\s?\d)|\bUS\$/, 'USD'],
  [/\bGBP\b|£/, 'GBP'],
  [/\bCHF\b/, 'CHF'],
  [/\bJPY\b|¥/, 'JPY'],
  [/\bCAD\b|\bCA\$/, 'CAD'],
  [/\bAUD\b|\bAU\$/, 'AUD'],
  [/\bSEK\b/, 'SEK'],
  [/\bNOK\b/, 'NOK'],
  [/\bDKK\b/, 'DKK'],
  [/\bPLN\b/, 'PLN'],
]

// L'euro l'emporte dès qu'il est présent, même si un autre symbole traîne ailleurs sur le document.
// Le cas courant est la facture d'un prestataire étranger libellée en euros qui rappelle ses tarifs
// en dollars, ou qui porte une adresse américaine : y lire « USD » convertirait une facture déjà en
// euros, et retrancherait un sixième du montant sans que rien ne le signale.
const MARQUEURS_EURO = /€|\bEUR\b/

export function deviseDuTexte(texte: string | null | undefined): string | null {
  if (!texte) return null
  const majuscules = texte.toUpperCase()
  if (MARQUEURS_EURO.test(majuscules)) return DEVISE_PIVOT
  for (const [motif, code] of SYMBOLES) {
    if (motif.test(majuscules)) return code
  }
  return null
}
// ── FIN COPIE deviseDuTexte ──────────────────────────────────────────────────────────────────────────────────────────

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

// ── DÉBUT COPIE texteDUnPdf ──────────────────────────────────────────────────────────────────────────────────────────
// LA COUCHE DE TEXTE D'UN PDF, LUE SANS PDF.JS (conception 59, BOR6, seconde partie : écarter un bordereau de télétransmission
// à la réception par e-mail, AVANT tout dépôt). L'original vit dans src/lib/texteDUnPdf.ts ; il est copié À L'IDENTIQUE dans
// receive-email, auto-portée, et texteDUnPdfCopie.test.ts compare la copie au caractère près et l'exécute contre l'original.
//
// POURQUOI PAS PDF.JS : mesuré le 21/11/2026 (HISTORIQUE.md, « BOR6, SECONDE PARTIE »), pdf.js demande 14,8 s de calcul et
// 420 Mo de mémoire pour un PDF de texte de 5 Mio (3 400 pages), quand une Edge Function n'a que 2 s de calcul et 256 Mo par
// requête ; son code pèse 3,3 Mo. Ce lecteur-ci ne fait que ce que la reconnaissance demande : il trouve les objets du
// fichier (les flux d'objets compris), décompresse les flux par le `DecompressionStream` natif, suit l'arbre des pages, et
// interprète les opérateurs de texte du contenu de chaque page (et de ses formulaires) en fragments positionnés, de la forme
// que pdf.js rend : le texte, l'abscisse et l'ordonnée de son origine, sa largeur quand la police la donne, sa hauteur.
// Les polices simples (WinAnsi, une table « Differences »), composites (Identity-H ou un CMap embarqué), et leur ToUnicode.
//
// CE QU'IL NE LIT PAS, ET QUI REND « ILLISIBLE » OU UN TEXTE VIDE : un fichier chiffré, un filtre autre que FlateDecode,
// ASCIIHexDecode et ASCII85Decode, un prédicteur, une police composite sous un CMap prédéfini autre qu'Identity, une police
// qui ne dit pas ses caractères. Ce qui ne se lit pas ne se reconnaît pas : à la réception, la pièce jointe part comme avant
// (BOR6-Q1 (A)).
//
// BORNÉ : la somme des octets décompressés et la durée de la lecture ont leur plafond, l'horloge est injectée ; au-delà, la
// lecture s'arrête et rend « illisible » sous la raison `borne`. NE REJETTE JAMAIS, et ne rend jamais un morceau du fichier
// dans une raison : les raisons sont des codes fixes. Rien ne sort d'ici : ni réseau, ni journal, ni stockage.

/** Un fragment de texte d'une page, de la forme que pdf.js rend : le texte et sa position. */
export interface FragmentDuPdf {
  texte: string
  x: number
  y: number
  largeur?: number
  hauteur?: number
}

/** Une page lue : ses fragments, dans l'ordre du contenu. */
export interface PageDuPdf {
  fragments: FragmentDuPdf[]
}

export type RaisonIllisible = 'pas-un-pdf' | 'chiffre' | 'sans-page' | 'borne' | 'erreur'

/** `pages` : le nombre de pages lues ; `arrete` : la lecture s'est arrêtée sur la demande de `surLaPage`. */
export type LectureDuTexte = { etat: 'lu'; pages: number; arrete: boolean } | { etat: 'illisible'; raison: RaisonIllisible }

export interface BornesDuTexte {
  /** La somme des octets décompressés, au plus. */
  octetsDecompressesMax: number
  /** La durée de la lecture, au plus, en millisecondes, mesurée par `maintenant`. */
  dureeMaxMs: number
  maintenant: () => number
}

type Valeur = null | boolean | number | Nom | Chaine | Reference | Valeur[] | Dico | Flux
interface Nom { t: 'nom'; v: string }
interface Chaine { t: 'chaine'; v: Uint8Array }
interface Reference { t: 'ref'; n: number }
interface Dico { t: 'dico'; v: Map<string, Valeur> }
interface Flux { t: 'flux'; dico: Dico; debut: number; fin: number; source: Uint8Array }
interface Mot { t: 'mot'; v: string }
type Jeton = number | Nom | Chaine | Mot

function estMot(v: Valeur | Mot | null): v is Mot {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && v.t === 'mot'
}

/** La lecture s'arrête au-delà d'une borne : levée ici, attrapée en tête, jamais au-dehors. */
class Borne extends Error {}

const ESPACE = new Uint8Array(256)
for (const c of [0, 9, 10, 12, 13, 32]) ESPACE[c] = 1
const DELIMITEUR = new Uint8Array(256)
for (const c of '()<>[]{}/%') DELIMITEUR[c.charCodeAt(0)] = 1

function latin1(o: Uint8Array, debut: number, fin: number): string {
  let s = ''
  for (let i = debut; i < fin; i++) s += String.fromCharCode(o[i])
  return s
}

/** Le lecteur de jetons d'un morceau d'octets, sous la syntaxe des objets et du contenu des pages. */
class Lexeur {
  i: number
  private retour: Jeton[] = []
  /** Faux dans le contenu d'une page, qui ne porte aucune référence : un nombre ne fait pas lire les deux jetons qui suivent. */
  readonly o: Uint8Array
  readonly fin: number
  private readonly references: boolean
  /** La durée de la lecture, tous les 65 536 jetons : un seul objet, un seul tableau, en porte des millions (relecture du
   *  01/01/2027 : un tableau de 24 millions de nombres, d'un fichier de quelques Kio, se lisait 2,6 s d'un tenant). */
  private readonly verifier: (() => void) | null
  private jetons = 0
  constructor(o: Uint8Array, debut: number, fin: number, references = true, verifier: (() => void) | null = null) {
    this.o = o
    this.i = debut
    this.fin = fin
    this.references = references
    this.verifier = verifier
  }

  sauterLesEspaces(): void {
    const o = this.o
    while (this.i < this.fin) {
      const c = o[this.i]
      if (ESPACE[c]) this.i++
      else if (c === 0x25) {
        while (this.i < this.fin && o[this.i] !== 10 && o[this.i] !== 13) this.i++
      } else break
    }
  }

  rendre(j: Jeton): void {
    this.retour.push(j)
  }

  /** Le jeton suivant, ou null à la fin. */
  jeton(): Jeton | null {
    if (this.retour.length > 0) return this.retour.pop() as Jeton
    if (this.verifier !== null && (++this.jetons & 0xffff) === 0) this.verifier()
    this.sauterLesEspaces()
    const o = this.o
    if (this.i >= this.fin) return null
    const c = o[this.i]
    if (c === 0x2f) { // nom
      let j = this.i + 1
      let s = ''
      while (j < this.fin && !ESPACE[o[j]] && !DELIMITEUR[o[j]]) {
        if (o[j] === 0x23 && j + 2 < this.fin) {
          const h = parseInt(latin1(o, j + 1, j + 3), 16)
          if (!Number.isNaN(h)) { s += String.fromCharCode(h); j += 3; continue }
        }
        s += String.fromCharCode(o[j])
        j++
      }
      this.i = j
      return { t: 'nom', v: s }
    }
    if (c === 0x28) return this.chaineLitterale()
    if (c === 0x3c) {
      if (o[this.i + 1] === 0x3c) { this.i += 2; return { t: 'mot', v: '<<' } }
      return this.chaineHexa()
    }
    if (c === 0x3e) {
      if (o[this.i + 1] === 0x3e) { this.i += 2; return { t: 'mot', v: '>>' } }
      this.i++
      return { t: 'mot', v: '>' }
    }
    if (c === 0x5b || c === 0x5d || c === 0x7b || c === 0x7d || c === 0x29) {
      this.i++
      return { t: 'mot', v: String.fromCharCode(c) }
    }
    let j = this.i
    while (j < this.fin && !ESPACE[o[j]] && !DELIMITEUR[o[j]]) j++
    if (j === this.i) j++
    const s = latin1(o, this.i, j)
    this.i = j
    // Un nombre commence par un chiffre, un signe ou un point ; « 12.5.3 » ou « - » restent des mots.
    if ((c >= 0x30 && c <= 0x39) || c === 0x2b || c === 0x2d || c === 0x2e) {
      const n = Number(s)
      if (s.length > 0 && !Number.isNaN(n) && !/[eExX]/.test(s)) return n
    }
    return { t: 'mot', v: s }
  }

  private chaineLitterale(): Chaine {
    const o = this.o
    const sortie: number[] = []
    let profondeur = 1
    let j = this.i + 1
    while (j < this.fin) {
      const c = o[j]
      if (c === 0x5c) {
        const d = o[j + 1]
        j += 2
        if (d === 0x6e) sortie.push(10)
        else if (d === 0x72) sortie.push(13)
        else if (d === 0x74) sortie.push(9)
        else if (d === 0x62) sortie.push(8)
        else if (d === 0x66) sortie.push(12)
        else if (d === 13) { if (o[j] === 10) j++ }
        else if (d === 10) { /* suite de ligne */ }
        else if (d >= 0x30 && d <= 0x37) {
          let v = d - 0x30
          for (let k = 0; k < 2 && o[j] >= 0x30 && o[j] <= 0x37; k++, j++) v = v * 8 + (o[j] - 0x30)
          sortie.push(v & 0xff)
        } else if (d !== undefined) sortie.push(d)
        continue
      }
      if (c === 0x28) profondeur++
      else if (c === 0x29) {
        profondeur--
        if (profondeur === 0) { j++; break }
      }
      sortie.push(c)
      j++
    }
    this.i = j
    return { t: 'chaine', v: Uint8Array.from(sortie) }
  }

  private chaineHexa(): Chaine {
    const o = this.o
    // Le « > » se cherche jusqu'à la fin du morceau, jamais au-delà (relecture du 01/01/2027) : la recherche courait jusqu'au bout
    // des octets, et cinquante mille objets « < » d'un flux d'objets (0,7 Mio) la relançaient chacun, 4,7 s et 1,2 Go.
    let fin = o.subarray(0, this.fin).indexOf(0x3e, this.i + 1)
    if (fin < 0) fin = this.fin
    const sortie = new Uint8Array((fin - this.i) >> 1)
    let n = 0
    let moitie = -1
    for (let j = this.i + 1; j < fin; j++) {
      const c = o[j]
      const v = c >= 0x30 && c <= 0x39 ? c - 0x30 : c >= 0x41 && c <= 0x46 ? c - 0x37 : c >= 0x61 && c <= 0x66 ? c - 0x57 : -1
      if (v < 0) continue
      if (moitie < 0) moitie = v
      else { sortie[n++] = moitie * 16 + v; moitie = -1 }
    }
    if (moitie >= 0) sortie[n++] = moitie * 16
    this.i = fin + 1
    return { t: 'chaine', v: sortie.subarray(0, n) }
  }

  /** Une valeur entière : un nombre, un nom, une chaîne, un tableau, un dictionnaire, une référence `n g R`. */
  valeur(profondeur = 0): Valeur | Mot | null {
    const j = this.jeton()
    if (j === null) return null
    if (typeof j === 'number') {
      if (!this.references) return j
      const g = this.jeton()
      if (typeof g === 'number' && Number.isInteger(j) && Number.isInteger(g)) {
        const r = this.jeton()
        if (r !== null && typeof r === 'object' && r.t === 'mot' && r.v === 'R') return { t: 'ref', n: j }
        if (r !== null) this.rendre(r)
      }
      if (g !== null) this.rendre(g)
      return j
    }
    if (j.t !== 'mot') return j
    if (profondeur > 64) return null
    if (j.v === '[') {
      const tableau: Valeur[] = []
      for (;;) {
        const v = this.valeur(profondeur + 1)
        if (v === null) return tableau
        if (estMot(v)) {
          if (v.v === ']') return tableau
          continue
        }
        tableau.push(v)
      }
    }
    if (j.v === '<<') {
      const dico = new Map<string, Valeur>()
      for (;;) {
        const cle = this.jeton()
        if (cle === null) return { t: 'dico', v: dico }
        if (typeof cle === 'object' && cle.t === 'mot' && cle.v === '>>') return { t: 'dico', v: dico }
        if (typeof cle !== 'object' || cle.t !== 'nom') continue
        const v = this.valeur(profondeur + 1)
        if (v === null) return { t: 'dico', v: dico }
        if (estMot(v)) {
          if (v.v === '>>') return { t: 'dico', v: dico }
          continue
        }
        dico.set(cle.v, v)
      }
    }
    if (j.v === 'true') return true
    if (j.v === 'false') return false
    if (j.v === 'null') return null
    return j
  }
}

const estDico = (v: unknown): v is Dico => typeof v === 'object' && v !== null && !Array.isArray(v) && (v as Dico).t === 'dico'
const estFlux = (v: unknown): v is Flux => typeof v === 'object' && v !== null && !Array.isArray(v) && (v as Flux).t === 'flux'
const nomDe = (v: unknown): string | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && (v as Nom).t === 'nom' ? (v as Nom).v : null

/** Cherche `motif` dans `o` à partir de `depuis`, par la recherche native de son premier octet. */
function chercher(o: Uint8Array, motif: string, depuis: number, fin = o.length): number {
  const premier = motif.charCodeAt(0)
  // La recherche native s'arrête à `fin` (relecture du 01/01/2027) : elle courait jusqu'au bout du fichier, et trois cent mille
  // objets sans « s » (3,4 Mio) y cherchaient chacun leur « stream », 17 s.
  const champ = fin < o.length ? o.subarray(0, Math.max(0, fin)) : o
  let i = depuis
  for (;;) {
    i = champ.indexOf(premier, i)
    if (i < 0 || i + motif.length > fin) return -1
    let k = 1
    while (k < motif.length && o[i + k] === motif.charCodeAt(k)) k++
    if (k === motif.length) return i
    i++
  }
}

/** Le document : ses objets, lus par leur marque `n g obj`, sans la table des références (souvent fausse, jamais nécessaire). */
class FichierPdf {
  readonly objets = new Map<number, Valeur>()
  chiffre = false
  catalogue: Dico | null = null
  readonly pagesEnVrac: Dico[] = []
  /** Les polices déjà lues, d'une page à l'autre : une police se lit une fois par fichier. */
  readonly polices = new Map<Dico, Police>()
  private octetsRestants: number

  readonly o: Uint8Array
  private readonly bornes: BornesDuTexte
  private readonly debutMs: number
  constructor(o: Uint8Array, bornes: BornesDuTexte, debutMs: number) {
    this.o = o
    this.bornes = bornes
    this.debutMs = debutMs
    this.octetsRestants = bornes.octetsDecompressesMax
  }

  verifierLaDuree(): void {
    if (this.bornes.maintenant() - this.debutMs > this.bornes.dureeMaxMs) throw new Borne()
  }

  /** Les objets du fichier, dans l'ordre : un objet redéfini plus loin (une mise à jour incrémentale) remplace le premier. */
  lireLesObjets(): void {
    const o = this.o
    const verifier = () => this.verifierLaDuree()
    // La première position d'où « endstream » s'est cherché en vain : plus loin, il ne se trouvera pas non plus. Cent mille
    // « stream » sans fin le cherchaient chacun jusqu'au bout du fichier (relecture du 01/01/2027).
    let sansFinDeFlux = Infinity
    let i = 0
    for (let candidats = 1; ; candidats++) {
      if ((candidats & 0xfff) === 0) this.verifierLaDuree()
      const j = chercher(o, 'obj', i)
      if (j < 0) break
      i = j + 3
      if (j === 0 || !ESPACE[o[j - 1]] || (j + 3 < o.length && !ESPACE[o[j + 3]] && !DELIMITEUR[o[j + 3]])) continue
      // « n g obj » : deux entiers avant le mot.
      let k = j - 1
      while (k >= 0 && ESPACE[o[k]]) k--
      const finG = k + 1
      while (k >= 0 && o[k] >= 0x30 && o[k] <= 0x39) k--
      if (k + 1 === finG) continue
      const finN = k
      while (k >= 0 && ESPACE[o[k]]) k--
      if (k === finN) continue
      const finNum = k + 1
      while (k >= 0 && o[k] >= 0x30 && o[k] <= 0x39) k--
      if (k + 1 === finNum) continue
      const numero = Number(latin1(o, k + 1, finNum))
      const lexeur = new Lexeur(o, j + 3, o.length, true, verifier)
      const valeur = lexeur.valeur()
      // Ce que la valeur a lu, un commentaire compris, ne porte aucun objet : la recherche reprend après. Cent mille « obj %… »
      // sur une seule ligne relisaient chacun le commentaire jusqu'au bout (relecture du 01/01/2027).
      if (estMot(valeur)) { i = Math.max(i, lexeur.i); continue }
      lexeur.sauterLesEspaces()
      let position = lexeur.i
      if (estDico(valeur) && chercher(o, 'stream', position, position + 6) === position) {
        let debut = position + 6
        if (o[debut] === 13) debut++
        if (o[debut] === 10) debut++
        const longueur = valeur.v.get('Length')
        let fin = -1
        if (typeof longueur === 'number' && Number.isInteger(longueur) && longueur >= 0 && debut + longueur <= o.length) {
          // Une fin de ligne sépare les données de « endstream » (ISO 32000-1, § 7.3.8.1) : au-delà de 64 blancs, la longueur ne
          // vaut pas, et « endstream » se cherche. Vingt mille longueurs qui visaient les mêmes 2 Mio de blancs les parcouraient.
          let e = debut + longueur
          const blancs = Math.min(o.length, e + 64)
          while (e < blancs && ESPACE[o[e]]) e++
          if (chercher(o, 'endstream', e, e + 9) === e) fin = debut + longueur
        }
        if (fin < 0) {
          const e = debut < sansFinDeFlux ? chercher(o, 'endstream', debut) : -1
          // Sans fin, le dictionnaire lu ne porte aucun objet : la recherche reprend à « stream ».
          if (e < 0) { sansFinDeFlux = Math.min(sansFinDeFlux, debut); i = Math.max(i, position); continue }
          fin = e
          while (fin > debut && (o[fin - 1] === 10 || o[fin - 1] === 13)) fin--
        }
        this.objets.set(numero, { t: 'flux', dico: valeur, debut, fin, source: o })
        position = fin + 9
      } else {
        this.objets.set(numero, valeur as Valeur)
      }
      i = Math.max(i, position)
    }
  }

  /** Le chiffrement se dit dans la remorque, ou dans le dictionnaire d'un flux de références. */
  repererLeChiffrement(): void {
    const o = this.o
    let i = 0
    for (;;) {
      const j = chercher(o, '/Encrypt', i)
      if (j < 0) return
      i = j + 8
      if (i < o.length && !ESPACE[o[i]] && !DELIMITEUR[o[i]]) continue
      this.chiffre = true
      return
    }
  }

  resoudre(v: Valeur | undefined, profondeur = 0): Valeur {
    if (v === undefined) return null
    if (typeof v === 'object' && v !== null && !Array.isArray(v) && v.t === 'ref') {
      if (profondeur > 16) return null
      return this.resoudre(this.objets.get(v.n), profondeur + 1)
    }
    return v
  }

  dans(d: Dico, cle: string): Valeur {
    return this.resoudre(d.v.get(cle))
  }

  /** Les octets décodés d'un flux, ou null quand un filtre n'est pas lu. Lève `Borne` au-delà du plafond des octets. */
  async decoder(f: Flux): Promise<Uint8Array | null> {
    let donnees = f.source.subarray(f.debut, f.fin)
    const filtre = this.dans(f.dico, 'Filter')
    const filtres = (Array.isArray(filtre) ? filtre : filtre === null ? [] : [filtre]).map((x) => nomDe(this.resoudre(x)))
    const parametres = this.dans(f.dico, 'DecodeParms')
    const listeParametres = Array.isArray(parametres) ? parametres : [parametres]
    for (let k = 0; k < filtres.length; k++) {
      // La durée, à chaque filtre : chacun relit toutes les données, et un flux en enchaîne autant qu'il veut.
      this.verifierLaDuree()
      const p = this.resoudre(listeParametres[k] ?? null)
      if (estDico(p)) {
        const predicteur = this.dans(p, 'Predictor')
        if (typeof predicteur === 'number' && predicteur > 1) return null
      }
      const nom = filtres[k]
      if (nom === 'FlateDecode' || nom === 'Fl') {
        const sortie = await this.inflater(donnees)
        if (sortie === null) return null
        donnees = sortie
      } else if (nom === 'ASCIIHexDecode' || nom === 'AHx') {
        const hexa = new Uint8Array(donnees.length + 1)
        hexa[0] = 0x3c
        hexa.set(donnees, 1)
        const j = new Lexeur(hexa, 0, hexa.length).jeton()
        donnees = typeof j === 'object' && j !== null && j.t === 'chaine' ? j.v : new Uint8Array(0)
      } else if (nom === 'ASCII85Decode' || nom === 'A85') {
        donnees = ascii85(donnees)
      } else {
        return null
      }
      this.octetsRestants -= donnees.length
      if (this.octetsRestants < 0) throw new Borne()
    }
    this.verifierLaDuree()
    return donnees
  }

  private async inflater(donnees: Uint8Array): Promise<Uint8Array | null> {
    for (const format of ['deflate', 'deflate-raw'] as const) {
      const morceaux: Uint8Array[] = []
      let total = 0
      let depasse = false
      try {
        const lecteur = new Blob([donnees.slice()]).stream().pipeThrough(new DecompressionStream(format)).getReader()
        for (;;) {
          const { done, value } = await lecteur.read()
          if (done) break
          total += value.length
          if (total > this.octetsRestants) {
            await lecteur.cancel().catch(() => undefined)
            depasse = true
            break
          }
          morceaux.push(value)
        }
      } catch {
        // Un flux tronqué ou suivi d'octets en trop : ce qui a été décompressé se garde, comme pdf.js le fait.
        if (total === 0) continue
      }
      if (depasse) throw new Borne()
      const sortie = new Uint8Array(total)
      let position = 0
      for (const m of morceaux) { sortie.set(m, position); position += m.length }
      return sortie
    }
    return null
  }

  /** Les objets des flux d'objets (PDF 1.5) qu'aucun objet direct ne définit déjà. */
  async lireLesFluxDObjets(): Promise<void> {
    const entier = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
    const verifier = () => this.verifierLaDuree()
    const flux = [...this.objets.values()].filter((v): v is Flux => estFlux(v) && nomDe(this.dans(v.dico, 'Type')) === 'ObjStm')
    for (const f of flux) {
      const octets = await this.decoder(f)
      const n = this.dans(f.dico, 'N')
      const premier = this.dans(f.dico, 'First')
      if (octets === null || typeof n !== 'number' || typeof premier !== 'number') continue
      const entete = new Lexeur(octets, 0, Math.min(premier, octets.length))
      // Des entiers, aux décalages croissants (ISO 32000-1, § 7.5.7) : chaque objet se lit dans sa tranche, jusqu'au décalage du
      // suivant. Lu jusqu'au bout du flux, un grand objet que cent mille décalages désignaient se relisait cent mille fois
      // (relecture du 01/01/2027) ; la première paire qui sort de la règle arrête la liste.
      const paires: [number, number][] = []
      for (let k = 0; k < n && k < 100_000; k++) {
        const numero = entete.jeton()
        const decalage = entete.jeton()
        if (!entier(numero) || !entier(decalage)) break
        if (paires.length > 0 && decalage <= paires[paires.length - 1][1]) break
        paires.push([numero, decalage])
      }
      for (let p = 0; p < paires.length; p++) {
        if ((p & 0xff) === 0xff) this.verifierLaDuree()
        const [numero, decalage] = paires[p]
        if (this.objets.has(numero) || premier + decalage >= octets.length) continue
        const fin = p + 1 < paires.length ? Math.min(premier + paires[p + 1][1], octets.length) : octets.length
        const v = new Lexeur(octets, premier + decalage, fin, true, verifier).valeur()
        if (estMot(v)) continue
        this.objets.set(numero, v as Valeur)
      }
    }
    for (const v of this.objets.values()) {
      if (!estDico(v)) continue
      const type = nomDe(this.dans(v, 'Type'))
      if (type === 'Catalog' && this.catalogue === null) this.catalogue = v
      if (type === 'Page') this.pagesEnVrac.push(v)
    }
  }

  /** Les pages dans l'ordre de l'arbre ; à défaut d'arbre lisible, dans l'ordre du fichier. */
  pages(): Dico[] {
    const vues = new Set<Dico>()
    const rangees: Dico[] = []
    let appels = 0
    const parcourir = (noeud: Valeur, profondeur: number) => {
      // La durée, tous les 4 096 enfants : un tableau `Kids` en porte autant que le fichier a de références.
      if ((++appels & 0xfff) === 0) this.verifierLaDuree()
      if (!estDico(noeud) || vues.has(noeud) || profondeur > 32) return
      vues.add(noeud)
      const kids = this.dans(noeud, 'Kids')
      if (Array.isArray(kids)) for (const k of kids) parcourir(this.resoudre(k), profondeur + 1)
      else if (nomDe(this.dans(noeud, 'Type')) === 'Page' || this.dans(noeud, 'Contents') !== null) rangees.push(noeud)
    }
    if (this.catalogue !== null) parcourir(this.dans(this.catalogue, 'Pages'), 0)
    return rangees.length > 0 ? rangees : this.pagesEnVrac
  }

  /** Une clé d'une page, héritée de ses parents quand elle ne la porte pas (les ressources). */
  herite(page: Dico, cle: string): Valeur {
    let noeud: Valeur = page
    for (let k = 0; k < 32 && estDico(noeud); k++) {
      const v = this.dans(noeud, cle)
      if (v !== null) return v
      noeud = this.dans(noeud, 'Parent')
    }
    return null
  }
}

function ascii85(o: Uint8Array): Uint8Array {
  const sortie: number[] = []
  let groupe: number[] = []
  for (let i = 0; i < o.length; i++) {
    const c = o[i]
    if (c === 0x7e) break
    if (ESPACE[c]) continue
    if (c === 0x7a && groupe.length === 0) { sortie.push(0, 0, 0, 0); continue }
    if (c < 0x21 || c > 0x75) continue
    groupe.push(c - 0x21)
    if (groupe.length === 5) {
      let v = 0
      for (const g of groupe) v = v * 85 + g
      sortie.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff)
      groupe = []
    }
  }
  if (groupe.length > 1) {
    const n = groupe.length
    while (groupe.length < 5) groupe.push(84)
    let v = 0
    for (const g of groupe) v = v * 85 + g
    const octets = [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff]
    sortie.push(...octets.slice(0, n - 1))
  }
  return Uint8Array.from(sortie)
}

// ── Les polices : la longueur d'un code, son texte, sa largeur. ──

/** Les octets 0x80 à 0x9F de WinAnsiEncoding ; le reste est l'ASCII et le Latin-1. */
const WIN_ANSI_80 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ'
const ACCENTS: Record<string, string> = {
  acute: '́', grave: '̀', circumflex: '̂', dieresis: '̈', cedilla: '̧', tilde: '̃', ring: '̊',
}
const NOMS_DE_GLYPHES: Record<string, string> = {
  space: ' ', exclam: '!', quotedbl: '"', numbersign: '#', dollar: '$', percent: '%', ampersand: '&', quotesingle: '\'',
  quoteright: '’', quoteleft: '‘', parenleft: '(', parenright: ')', asterisk: '*', plus: '+', comma: ',', hyphen: '-',
  minus: '-', period: '.', slash: '/', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7',
  eight: '8', nine: '9', colon: ':', semicolon: ';', less: '<', equal: '=', greater: '>', question: '?', at: '@',
  bracketleft: '[', backslash: '\\', bracketright: ']', underscore: '_', braceleft: '{', bar: '|', braceright: '}',
  germandbls: 'ß', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', fi: 'fi', fl: 'fl', Euro: '€', degree: '°', endash: '–', emdash: '—',
  nbspace: ' ', guillemotleft: '«', guillemotright: '»',
}

function texteDuGlyphe(nom: string): string {
  if (nom.length === 1) return nom
  const connu = NOMS_DE_GLYPHES[nom]
  if (connu !== undefined) return connu
  const accent = /^([A-Za-z])(acute|grave|circumflex|dieresis|cedilla|tilde|ring)$/.exec(nom)
  if (accent !== null) return (accent[1] + ACCENTS[accent[2]]).normalize('NFC')
  const uni = /^uni([0-9A-Fa-f]{4})$/.exec(nom) ?? /^u([0-9A-Fa-f]{4,6})$/.exec(nom)
  if (uni !== null) {
    const point = parseInt(uni[1], 16)
    if (point <= 0x10ffff && (point < 0xd800 || point > 0xdfff)) return String.fromCodePoint(point)
  }
  return ''
}

interface PlageDeCodes { octets: number; bas: Uint8Array; haut: Uint8Array }
interface CMapLu {
  plages: PlageDeCodes[]
  unicode: Map<number, string>
  plagesUnicode: { bas: number; haut: number; base: string | string[] }[]
  cid: Map<number, number>
  plagesCid: { bas: number; haut: number; cid: number }[]
}

function versNombre(o: Uint8Array): number {
  let v = 0
  for (const c of o) v = v * 256 + c
  return v
}

function utf16(o: Uint8Array): string {
  let s = ''
  for (let i = 0; i + 1 < o.length; i += 2) s += String.fromCharCode(o[i] * 256 + o[i + 1])
  if (o.length === 1) s += String.fromCharCode(o[0])
  return s
}

/** Un CMap (ToUnicode, ou l'encodage embarqué d'une police composite) : ses plages de codes, ses textes, ses CID. */
function lireCMap(octets: Uint8Array, verifier: () => void): CMapLu {
  const lu: CMapLu = { plages: [], unicode: new Map(), plagesUnicode: [], cid: new Map(), plagesCid: [] }
  const lexeur = new Lexeur(octets, 0, octets.length, true, verifier)
  const chaine = (v: unknown): Uint8Array | null =>
    typeof v === 'object' && v !== null && !Array.isArray(v) && (v as Chaine).t === 'chaine' ? (v as Chaine).v : null
  let section: string | null = null
  const operandes: (Valeur | Mot)[] = []
  for (let garde = 0; garde < 2_000_000; garde++) {
    const v = lexeur.valeur()
    if (v === null && lexeur.i >= lexeur.fin) break
    if (estMot(v)) {
      if (v.v.startsWith('begin')) { section = v.v; operandes.length = 0; continue }
      if (v.v.startsWith('end')) { section = null; operandes.length = 0; continue }
      continue
    }
    if (section === null) continue
    operandes.push(v)
    if (section === 'begincodespacerange' && operandes.length === 2) {
      const [bas, haut] = operandes.map(chaine)
      // Mille plages au plus : la longueur de chaque code se cherche parmi elles, et un CMap réel en déclare quelques-unes.
      if (bas !== null && haut !== null && bas.length === haut.length && bas.length >= 1 && bas.length <= 4 && lu.plages.length < 1_000) {
        lu.plages.push({ octets: bas.length, bas, haut })
      }
      operandes.length = 0
    } else if (section === 'beginbfchar' && operandes.length === 2) {
      const source = chaine(operandes[0])
      const cible = operandes[1]
      if (source !== null) {
        const texte = chaine(cible)
        if (texte !== null) lu.unicode.set(versNombre(source), utf16(texte))
        else if (nomDe(cible) !== null) lu.unicode.set(versNombre(source), texteDuGlyphe(nomDe(cible) as string))
      }
      operandes.length = 0
    } else if (section === 'beginbfrange' && operandes.length === 3) {
      const [bas, haut] = operandes.slice(0, 2).map(chaine)
      const cible = operandes[2]
      if (bas !== null && haut !== null && lu.plagesUnicode.length < 50_000) {
        const texte = chaine(cible)
        if (texte !== null) lu.plagesUnicode.push({ bas: versNombre(bas), haut: versNombre(haut), base: utf16(texte) })
        else if (Array.isArray(cible)) {
          lu.plagesUnicode.push({ bas: versNombre(bas), haut: versNombre(haut), base: cible.map((c) => utf16(chaine(c) ?? new Uint8Array(0))) })
        }
      }
      operandes.length = 0
    } else if (section === 'begincidchar' && operandes.length === 2) {
      const source = chaine(operandes[0])
      if (source !== null && typeof operandes[1] === 'number') lu.cid.set(versNombre(source), operandes[1])
      operandes.length = 0
    } else if (section === 'begincidrange' && operandes.length === 3) {
      const [bas, haut] = operandes.slice(0, 2).map(chaine)
      if (bas !== null && haut !== null && typeof operandes[2] === 'number' && lu.plagesCid.length < 50_000) {
        lu.plagesCid.push({ bas: versNombre(bas), haut: versNombre(haut), cid: operandes[2] })
      }
      operandes.length = 0
    }
  }
  return lu
}

function texteDuCMap(cmap: CMapLu, code: number): string | undefined {
  const direct = cmap.unicode.get(code)
  if (direct !== undefined) return direct
  for (const p of cmap.plagesUnicode) {
    if (code < p.bas || code > p.haut) continue
    if (Array.isArray(p.base)) return p.base[code - p.bas] ?? ''
    if (p.base === '') return ''
    const dernier = p.base.charCodeAt(p.base.length - 1) + (code - p.bas)
    return p.base.slice(0, -1) + String.fromCharCode(dernier & 0xffff)
  }
  return undefined
}

interface Police {
  /** La longueur, en octets, du code qui commence en `i`. */
  longueur(o: Uint8Array, i: number): number
  texte(code: number): string
  /** La largeur d'un code en millièmes de l'unité de texte, ou undefined quand la police ne la dit pas. */
  largeur(code: number): number | undefined
}

async function lirePolice(doc: FichierPdf, police: Dico): Promise<Police> {
  // La durée, à chaque police : une page en nomme autant que son contenu a de `Tf`.
  doc.verifierLaDuree()
  const verifier = () => doc.verifierLaDuree()
  const sousType = nomDe(doc.dans(police, 'Subtype'))
  const toUnicodeFlux = doc.dans(police, 'ToUnicode')
  const toUnicodeOctets = estFlux(toUnicodeFlux) ? await doc.decoder(toUnicodeFlux) : null
  const toUnicode = toUnicodeOctets === null ? null : lireCMap(toUnicodeOctets, verifier)

  if (sousType === 'Type0') {
    const descendantes = doc.dans(police, 'DescendantFonts')
    const descendante = doc.resoudre(Array.isArray(descendantes) ? descendantes[0] : null)
    const encodage = doc.dans(police, 'Encoding')
    const identite = nomDe(encodage) === 'Identity-H' || nomDe(encodage) === 'Identity-V'
    const embarque = estFlux(encodage) ? await doc.decoder(encodage) : null
    const cmapEncodage = embarque === null ? null : lireCMap(embarque, verifier)
    const lisible = identite || cmapEncodage !== null
    const plages = cmapEncodage?.plages.length ? cmapEncodage.plages : toUnicode?.plages.length ? toUnicode.plages : null
    const largeurs = new Map<number, number>()
    let parDefaut = 1000
    if (estDico(descendante)) {
      const dw = doc.dans(descendante, 'DW')
      if (typeof dw === 'number') parDefaut = dw
      const w = doc.dans(descendante, 'W')
      if (Array.isArray(w)) {
        // Un CID est un entier sûr (relecture du 01/01/2027, edge-receive-email-951#1) : au-delà de 2^53, « c++ » ne changeait plus
        // c, la table ne grandissait plus, et la boucle ne finissait pas — un PDF de 600 octets gelait receive-email. Un entier qui
        // n'est pas sûr ou une plage inversée arrêtent la lecture ; deux cent mille largeurs posées au plus (une police en a 65 536
        // CID), même quand des plages qui se recouvrent ne font plus grandir la table.
        const cid = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v)
        let tours = 0
        for (let k = 0; k < w.length && largeurs.size < 100_000 && tours < 200_000;) {
          const premier = doc.resoudre(w[k])
          const suivant = doc.resoudre(w[k + 1])
          if (!cid(premier)) break
          if (Array.isArray(suivant)) {
            for (let r = 0; r < suivant.length && largeurs.size < 100_000 && tours < 200_000; r++, tours++) {
              const v = doc.resoudre(suivant[r])
              if (typeof v === 'number') largeurs.set(premier + r, v)
            }
            k += 2
          } else {
            const largeur = doc.resoudre(w[k + 2])
            if (!cid(suivant) || suivant < premier || typeof largeur !== 'number') break
            for (let c = premier; c <= suivant && largeurs.size < 100_000 && tours < 200_000; c++, tours++) largeurs.set(c, largeur)
            k += 3
          }
        }
      }
    }
    const cidDe = (code: number): number => {
      if (cmapEncodage === null) return code
      const direct = cmapEncodage.cid.get(code)
      if (direct !== undefined) return direct
      for (const p of cmapEncodage.plagesCid) if (code >= p.bas && code <= p.haut) return p.cid + (code - p.bas)
      return code
    }
    return {
      longueur: (o, i) => longueurParPlages(plages, o, i, 2),
      texte: (code) => (lisible && toUnicode !== null ? texteDuCMap(toUnicode, code) ?? '' : ''),
      largeur: (code) => largeurs.get(cidDe(code)) ?? parDefaut,
    }
  }

  // Une police simple : un octet par code.
  const table: string[] = []
  for (let c = 0; c < 256; c++) table.push(c >= 0x80 && c <= 0x9f ? WIN_ANSI_80[c - 0x80] : String.fromCharCode(c))
  const encodage = doc.dans(police, 'Encoding')
  if (estDico(encodage)) {
    const differences = doc.dans(encodage, 'Differences')
    if (Array.isArray(differences)) {
      let code = 0
      for (const d of differences) {
        const v = doc.resoudre(d)
        if (typeof v === 'number') code = v
        else if (nomDe(v) !== null && code >= 0 && code < 256) table[code++] = texteDuGlyphe(nomDe(v) as string)
      }
    }
  }
  const premier = doc.dans(police, 'FirstChar')
  const largeurs = doc.dans(police, 'Widths')
  const type3 = sousType === 'Type3'
  return {
    longueur: () => 1,
    texte: (code) => (toUnicode !== null ? texteDuCMap(toUnicode, code) : undefined) ?? table[code] ?? '',
    largeur: (code) => {
      if (type3 || !Array.isArray(largeurs) || typeof premier !== 'number') return undefined
      const v = doc.resoudre(largeurs[code - premier])
      return typeof v === 'number' ? v : undefined
    },
  }
}

function longueurParPlages(plages: PlageDeCodes[] | null, o: Uint8Array, i: number, parDefaut: number): number {
  if (plages === null) return parDefaut
  for (let n = 1; n <= 4; n++) {
    for (const p of plages) {
      if (p.octets !== n || i + n > o.length) continue
      let dedans = true
      for (let k = 0; k < n && dedans; k++) dedans = o[i + k] >= p.bas[k] && o[i + k] <= p.haut[k]
      if (dedans) return n
    }
  }
  return 1
}

// ── Le contenu d'une page : les opérateurs de texte, en fragments positionnés. ──

type Matrice = [number, number, number, number, number, number]
const IDENTITE: Matrice = [1, 0, 0, 1, 0, 0]

function produit(m: Matrice, n: Matrice): Matrice {
  return [
    m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5],
  ]
}

function matriceDe(v: unknown): Matrice | null {
  if (!Array.isArray(v) || v.length !== 6 || !v.every((x) => typeof x === 'number' && Number.isFinite(x))) return null
  return v as Matrice
}

interface EtatGraphique {
  ctm: Matrice
  police: Police | null
  taille: number
  espacementCaracteres: number
  espacementMots: number
  echelle: number
  interligne: number
}

const FRAGMENTS_MAX = 2_000_000

class Interprete {
  readonly fragments: FragmentDuPdf[] = []
  private formulaires = 0

  private readonly doc: FichierPdf
  constructor(doc: FichierPdf) {
    this.doc = doc
  }

  private async police(ressources: Valeur, nom: string): Promise<Police | null> {
    const dictionnaire = estDico(ressources) ? this.doc.dans(ressources, 'Font') : null
    const police = estDico(dictionnaire) ? this.doc.dans(dictionnaire, nom) : null
    if (!estDico(police)) return null
    const connue = this.doc.polices.get(police)
    if (connue !== undefined) return connue
    const lue = await lirePolice(this.doc, police)
    this.doc.polices.set(police, lue)
    return lue
  }

  async contenu(octets: Uint8Array, ressources: Valeur, ctmInitiale: Matrice, profondeur: number): Promise<void> {
    const lexeur = new Lexeur(octets, 0, octets.length, false, () => this.doc.verifierLaDuree())
    const parNom = new Map<string, Police | null>()
    const pile: EtatGraphique[] = []
    let e: EtatGraphique = { ctm: ctmInitiale, police: null, taille: 0, espacementCaracteres: 0, espacementMots: 0, echelle: 1, interligne: 0 }
    let tm: Matrice = IDENTITE
    let tlm: Matrice = IDENTITE
    const operandes: (Valeur | Mot)[] = []
    const nombre = (k: number): number => {
      const v = operandes[operandes.length - k]
      return typeof v === 'number' ? v : 0
    }
    const montrer = (elements: readonly (Valeur | Mot)[]) => {
      const police = e.police
      if (police === null) return
      let texte = ''
      let avance = 0
      let largeurConnue = true
      let codes = 0
      const debut = produit(tm, e.ctm)
      for (const el of elements) {
        if (typeof el === 'number') {
          const decalage = (-el / 1000) * e.taille * e.echelle
          if (el < -250 && texte !== '' && !texte.endsWith(' ')) texte += ' '
          avance += decalage
          continue
        }
        if (typeof el !== 'object' || el === null || Array.isArray(el) || el.t !== 'chaine') continue
        const o = el.v
        for (let i = 0; i < o.length;) {
          // La durée, tous les 64 codes : chacun se cherche parmi les plages de sa police, jusqu'à cinquante mille.
          if ((++codes & 0x3f) === 0) this.doc.verifierLaDuree()
          const n = police.longueur(o, i)
          let code = 0
          for (let k = 0; k < n && i + k < o.length; k++) code = code * 256 + o[i + k]
          texte += police.texte(code)
          const l = police.largeur(code)
          if (l === undefined) largeurConnue = false
          else avance += ((l / 1000) * e.taille + e.espacementCaracteres + (n === 1 && code === 32 ? e.espacementMots : 0)) * e.echelle
          i += n
        }
      }
      if (texte.trim() !== '' && this.fragments.length < FRAGMENTS_MAX) {
        const echelleX = Math.hypot(debut[0], debut[1])
        this.fragments.push({
          texte,
          x: debut[4],
          y: debut[5],
          largeur: largeurConnue ? avance * echelleX : undefined,
          hauteur: e.taille * Math.hypot(debut[2], debut[3]),
        })
      }
      if (largeurConnue) tm = produit([1, 0, 0, 1, avance, 0], tm)
    }
    const allerALaLigne = (tx: number, ty: number) => {
      tlm = produit([1, 0, 0, 1, tx, ty], tlm)
      tm = tlm
    }
    for (let compte = 0; ; compte++) {
      if ((compte & 0xfff) === 0) this.doc.verifierLaDuree()
      const v = lexeur.valeur()
      if (v === null) {
        if (lexeur.i >= lexeur.fin) break
        operandes.push(null)
        continue
      }
      if (typeof v !== 'object' || v === null || Array.isArray(v) || v.t !== 'mot') {
        operandes.push(v)
        if (operandes.length > 64) operandes.shift()
        continue
      }
      const op = v.v
      switch (op) {
        case 'q': pile.push({ ...e }); break
        case 'Q': e = pile.pop() ?? e; break
        case 'cm': { const m = matriceDe(operandes.slice(-6)); if (m) e.ctm = produit(m, e.ctm); break }
        case 'BT': tm = IDENTITE; tlm = IDENTITE; break
        case 'Tf': {
          const nom = nomDe(operandes[operandes.length - 2])
          e.taille = nombre(1)
          if (nom === null) e.police = null
          else if (parNom.has(nom)) e.police = parNom.get(nom) ?? null
          else { e.police = await this.police(ressources, nom); parNom.set(nom, e.police) }
          break
        }
        case 'Tc': e.espacementCaracteres = nombre(1); break
        case 'Tw': e.espacementMots = nombre(1); break
        case 'Tz': e.echelle = nombre(1) / 100; break
        case 'TL': e.interligne = nombre(1); break
        case 'Td': allerALaLigne(nombre(2), nombre(1)); break
        case 'TD': e.interligne = -nombre(1); allerALaLigne(nombre(2), nombre(1)); break
        case 'Tm': { const m = matriceDe(operandes.slice(-6)); if (m) { tm = m; tlm = m } break }
        case 'T*': allerALaLigne(0, -e.interligne); break
        case 'Tj': montrer(operandes.slice(-1)); break
        case '\'': allerALaLigne(0, -e.interligne); montrer(operandes.slice(-1)); break
        case '"': e.espacementMots = nombre(3); e.espacementCaracteres = nombre(2); allerALaLigne(0, -e.interligne); montrer(operandes.slice(-1)); break
        case 'TJ': { const t = operandes[operandes.length - 1]; if (Array.isArray(t)) montrer(t); break }
        case 'Do': await this.formulaire(nomDe(operandes[operandes.length - 1]), ressources, e.ctm, profondeur); break
        case 'BI': sauterLImage(lexeur); break
        default: break
      }
      operandes.length = 0
    }
  }

  private async formulaire(nom: string | null, ressources: Valeur, ctm: Matrice, profondeur: number): Promise<void> {
    if (nom === null || profondeur >= 4 || ++this.formulaires > 2_000) return
    const xobjets = estDico(ressources) ? this.doc.dans(ressources, 'XObject') : null
    const f = estDico(xobjets) ? this.doc.dans(xobjets, nom) : null
    if (!estFlux(f) || nomDe(this.doc.dans(f.dico, 'Subtype')) !== 'Form') return
    const octets = await this.doc.decoder(f)
    if (octets === null) return
    const propres = this.doc.dans(f.dico, 'Resources')
    const matrice = matriceDe(this.doc.dans(f.dico, 'Matrix')) ?? IDENTITE
    await this.contenu(octets, propres ?? ressources, produit(matrice, ctm), profondeur + 1)
  }
}

/** Une image en ligne (`BI … ID … EI`) : ses octets ne sont pas du contenu. */
function sauterLImage(lexeur: Lexeur): void {
  const o = lexeur.o
  const id = chercher(o, 'ID', lexeur.i, lexeur.fin)
  if (id < 0) { lexeur.i = lexeur.fin; return }
  let i = id + 3
  for (;;) {
    const ei = chercher(o, 'EI', i, lexeur.fin)
    if (ei < 0) { lexeur.i = lexeur.fin; return }
    if (ESPACE[o[ei - 1]] && (ei + 2 >= lexeur.fin || ESPACE[o[ei + 2]])) { lexeur.i = ei + 2; return }
    i = ei + 2
  }
}

/**
 * Le texte des pages d'un PDF, page après page, remis à `surLaPage` ; la lecture s'arrête quand elle rend vrai. Une page
 * dont le contenu ne se décode pas rend une page sans fragment. Ne rejette jamais.
 */
export async function lireLeTexteDUnPdf(
  octets: Uint8Array, bornes: BornesDuTexte, surLaPage: (page: PageDuPdf) => boolean,
): Promise<LectureDuTexte> {
  try {
    const entete = chercher(octets, '%PDF-', 0, Math.min(octets.length, 1029))
    if (entete < 0) return { etat: 'illisible', raison: 'pas-un-pdf' }
    const doc = new FichierPdf(octets, bornes, bornes.maintenant())
    doc.repererLeChiffrement()
    if (doc.chiffre) return { etat: 'illisible', raison: 'chiffre' }
    doc.lireLesObjets()
    doc.verifierLaDuree()
    await doc.lireLesFluxDObjets()
    const pages = doc.pages()
    if (pages.length === 0) return { etat: 'illisible', raison: 'sans-page' }
    let lues = 0
    for (const page of pages) {
      const interprete = new Interprete(doc)
      const contenus = doc.dans(page, 'Contents')
      const flux = (Array.isArray(contenus) ? contenus.map((c) => doc.resoudre(c)) : [contenus]).filter(estFlux)
      const morceaux: Uint8Array[] = []
      for (const f of flux) {
        const decode = await doc.decoder(f)
        if (decode !== null) morceaux.push(decode, Uint8Array.of(10))
      }
      const total = morceaux.reduce((s, m) => s + m.length, 0)
      const contenu = new Uint8Array(total)
      let position = 0
      for (const m of morceaux) { contenu.set(m, position); position += m.length }
      await interprete.contenu(contenu, doc.herite(page, 'Resources'), IDENTITE, 0)
      lues++
      if (surLaPage({ fragments: interprete.fragments })) return { etat: 'lu', pages: lues, arrete: true }
    }
    return { etat: 'lu', pages: lues, arrete: false }
  } catch (e) {
    return { etat: 'illisible', raison: e instanceof Borne ? 'borne' : 'erreur' }
  }
}
// ── FIN COPIE texteDUnPdf ────────────────────────────────────────────────────────────────────────────────────────────

// LE BORDEREAU DE TÉLÉTRANSMISSION ÉCARTÉ À LA RÉCEPTION (conception 59, BOR6, seconde partie ; BOR-Q9 (A), décision du cabinet :
// refuser au dépôt dans le navigateur, écarter à la réception par e-mail). Un bordereau porte des noms de patients, et
// l'application n'est pas hébergée chez un hébergeur de données de santé (RGPD.md § 8.7) : une pièce jointe PDF qui en a la
// forme (`porteLaFormeDUnBordereau`, la règle du navigateur, copiée) ne se dépose jamais — ni au stockage, ni chez Textract —, et
// se dit au cabinet sous la raison `bordereau`, que la migration `pieces_jointes_ecartees_bordereau` ajoute (en production depuis
// le 21/11/2026). Le texte se lit ici, sans pdf.js (`lireLeTexteDUnPdf`, copié) : ce qui ne se lit pas (chiffré, filtre inconnu,
// au-delà des bornes) ne se reconnaît pas, et part comme avant (BOR6-Q1 (A)).
//
// LEVÉE le 22/11/2026, après l'essai d'un vrai bordereau par le cabinet (BOR6R-Q1). La baisser rend la réception d'avant : tout
// PDF déposé sans lecture de son texte (l'état baissé reste éprouvé par bordereauxALaReceptionHttp.test.ts). Elle se baisse
// AVANT tout retour de la migration (supabase/preparees/retour/…_retour_pieces_jointes_ecartees_bordereau.sql) ; la préparée 71
// en base, ce retour vient après le sien, et se refuse tant que la liste des raisons porte la sixième (prep-71#1).
const BORDEREAUX_ECARTES_A_LA_RECEPTION = true

// LE DOCUMENT QUI PORTE UN NUMÉRO DE SÉCURITÉ SOCIALE, ÉCARTÉ À LA RÉCEPTION (PATIENT-DOC-Q1 (A), préparé le 24/12/2026) : une
// feuille de soins, une ordonnance, un décompte reçus par e-mail, qu'extract-piece levée refuse sur sa lecture (422
// `numero_de_securite_sociale`), ne se déposent jamais. LEVÉE, la pièce jointe se consigne écartée sous la raison du même nom —
// que la préparée 71 (`pieces_jointes_ecartees_numero_de_securite_sociale`, à coller) ajoute à la contrainte —, et compte au
// plafond des lectures du jour (sa lecture a eu lieu). BAISSÉE, la base ne connaît pas la raison : la pièce jointe ainsi refusée
// s'écarte SANS trace (le côté fermé : ni déposée, ni consignée), et le journal la compte — ce qui n'arrive que d'extract-piece
// levée avant cette fonction, l'ordre que le jour du oui interdit (cette fonction d'abord, puis extract-piece ; le retour à
// rebours). Levée dès que le drapeau de l'application l'est (`REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE`,
// src/lib/numerosDeSecuriteSocialeDrapeau.ts, le jumeau de la constante d'extract-piece) : edgeNumerosDeSecuriteSociale.test.ts le veut.
const NUMEROS_DE_SECURITE_SOCIALE_ECARTES_A_LA_RECEPTION = false

// LES BORNES DE LA LECTURE. Une Edge Function a 2 s de calcul par requête : la lecture de TOUS les PDF d'un e-mail tient dans
// une même seconde de durée (mesurée par l'horloge, qui ne compte pas moins que le calcul ; la durée de leurs seules lectures, pas
// celle des téléchargements ni des lectures d'extract-piece qui les séparent, scen-depot-mail#1), et chaque PDF dans 48 Mio d'octets
// décompressés (la mémoire est de 256 Mo, la pièce jointe en prend jusqu'à 20). Mesuré le 21/11/2026 : un bordereau de
// quelques pages se reconnaît en quelques dizaines de millisecondes ; un PDF de 30 pages de texte se lit en une centaine.
const LECTURE_DES_PDF_MS = 1000
const OCTETS_DECOMPRESSES_MAX = 48 * 1024 * 1024

// LE BUDGET DE TEMPS D'UNE RÉCEPTION (relecture adverse de receive-email, 12/12/2026). La plateforme coupe une exécution au mur
// (150 s, le budget du plan free qu'extract-piece garde aussi : `MUR_PLATEFORME_MS`, extractPieceBudget.test.ts), sans réponse.
// Les pièces jointes se traitent l'une après l'autre, chacune jusqu'à une lecture qui peut à elle seule durer près de 140 s : la
// coupure tombait au milieu d'une pièce jointe RÉSERVÉE et pas achevée ; le rejeu de Resend la jugeait « prise », traitait la
// suite, rendait 200, et Resend ne rejouait plus — la pièce jointe perdue, sans trace. Désormais :
//   - aucune pièce jointe ne s'ENGAGE (ni réservée, ni téléchargée) au-delà de `ENGAGEMENT_MAX_MS` depuis l'entrée dans le
//     gestionnaire : ce qui est fini s'achève, et la réception rend 503 — Resend rejoue, et le rejeu reprend ce qui n'a pas été
//     engagé (ce qui est achevé, il le saute sans rien refaire) ;
//   - le téléchargement s'abandonne à `DELAI_DU_TELECHARGEMENT_MS` (un dépôt échoué, consigné, comme un téléchargement qui lève) ;
//   - la lecture s'abandonne quand il ne reste plus que `MARGE_APRES_LA_LECTURE_MS` avant le mur — de quoi déposer 20 Mio, insérer
//     la ligne, garder le texte, achever les réservations et répondre —, et ne part pas s'il reste moins de `LECTURE_MINIMALE_MS` :
//     rien ne se dépose alors, comme sur une panne passagère de la lecture (RECEP-BUDGET-Q1 (A), 28/12/2026 : la pièce jointe se
//     déposait sans lecture, comme au-delà du plafond, et la photo d'un bordereau entrait) — 503, Resend rejoue, et à la dernière
//     tentative la pièce jointe se consigne en dépôt échoué (`echecPassager`).
// Une pièce jointe engagée au dernier instant tient sous le mur : 80 s, plus 20 s de téléchargement, 1 s de lecture des PDF et
// 15 s de lecture minimale, et la demande faite à Resend sous son délai de 4 s, laissent encore 5 s avant l'échéance des lectures
// (125 s), puis 25 s. `receiveEmailBudget.test.ts` refait cette somme sur les constantes servies.
//
// LA DEMANDE FAITE À RESEND (relecture de sécurité du 19/12/2026) : elle n'avait aucun délai — « la marge la couvre », disait-on,
// mais une API qui ne répond pas tenait la réception jusqu'au mur. Elle part sous `DELAI_DE_LA_DEMANDE_A_RESEND_MS` : le SDK
// (`npm:resend@6.50.0`, épinglé : `attachments.get(options, requestOptions)` passe `signal` à son `fetch`) rend alors une
// erreur passagère : la pièce jointe reste à reprendre, rien ne se consigne, et la réception rend 503 pour que Resend rejoue
// (`echecPassagerDeResend`, relecture adverse du 19/12/2026). La demande ne rend que les métadonnées d'une pièce jointe (son
// adresse de téléchargement) ; 4 s en couvrent des dizaines de fois la durée ordinaire.
const MUR_DE_LA_PLATEFORME_MS = 150_000
const ENGAGEMENT_MAX_MS = 80_000
const DELAI_DE_LA_DEMANDE_A_RESEND_MS = 4_000
const DELAI_DU_TELECHARGEMENT_MS = 20_000
// LES BORNES DE LECTURE DES RÉPONSES (relecture de sécurité du 19/12/2026 ; `reponseSousSaBorne`). Le corps d'une pièce jointe
// téléchargée : celle d'une pièce du seau (`TAILLE_MAX_PIECE`, 20 Mio) — au-delà, elle s'écarte sous la raison `taille`, sans
// être lue en entier. La lecture rendue par extract-piece (des champs et le texte lu) : extract-piece ne lit que 10 Mio
// (`TAILLE_MAX_LECTURE`), un PDF d'au plus 3 000 pages (`PAGES_AU_PIRE_D_UN_PDF`) ; 3 000 pages de texte dense, quelque 5 000
// caractères chacune, une partie accentuée (deux octets en UTF-8) et échappée en JSON, tiennent sous 32 Mio — une borne qui ne
// coupe aucune lecture réelle et garde la mémoire de la fonction (256 Mo, la pièce jointe déjà dedans). Son refus (le code d'un
// bordereau, `{ error, code }`) : quelques dizaines d'octets, 64 Kio.
const BORNE_DE_LA_LECTURE_RENDUE = 32 * 1024 * 1024
const BORNE_D_UN_REFUS_DE_LA_LECTURE = 64 * 1024
const MARGE_APRES_LA_LECTURE_MS = 25_000
const LECTURE_MINIMALE_MS = 15_000

// LE PLAFOND DES LECTURES AUTOMATIQUES (RECEP-Q1 (A), réponse du cabinet du 27/11/2026 ; relecture adverse de sécurité des
// Edge Functions du même jour). Quiconque connaît l'adresse de collecte d'un dossier y envoie des pièces jointes, et chacune
// partait chez extract-piece — Textract, puis le modèle — sans plafond : une dépense que l'expéditeur, pas le cabinet, décidait.
// Au-delà de PLAFOND_DES_LECTURES_PAR_JOUR pièces jointes reçues par e-mail et lues pour un même dossier dans le jour de Paris,
// la pièce jointe se dépose SANS lecture automatique, comme une lecture ratée (« à valider », champs vides, en tête de la
// relecture groupée du cabinet) : rien ne se perd, rien ne se dépense. Sans migration, le compte se lit dans ce que la base
// garde déjà de la réception du jour : les pièces d'origine `email`, les documents du dossier (la table ne dit pas leur
// origine : ceux du cabinet se comptent aussi — le côté fermé) et les pièces jointes écartées comme bordereau (une lecture
// les a peut-être reconnues). Trois comptes bornés au dossier (ses index), lus AVANT la première lecture de l'e-mail, puis
// tenus à la main dans la boucle ; un compte illisible ne dépose rien et rejoue l'e-mail (RECEP-PASSAGER-Q1 (A)). Le compte se LIT, il ne se
// réserve pas : deux e-mails traités ensemble peuvent dépasser le plafond de leurs pièces jointes (une réservation demanderait
// une fonction SQL). Le journal dit COMBIEN de pièces jointes sont parties sans lecture, et pourquoi — jamais le compte lu.
//
// UN BORDEREAU AU-DELÀ DU PLAFOND (BOR6) : celui qui porte une couche de texte se reconnaît toujours, avant la lecture et sans
// dépense (`formeDUnBordereauDansLePdf`) ; une PHOTO ou un PDF numérisé, que seule la lecture reconnaît, n'est plus lu, donc
// plus reconnu : il entre au stockage comme une pièce non lue, et la relecture du cabinet (« Extraire », la relecture groupée)
// le reconnaît alors et le dit (`BORDEREAU_DEJA_AU_DOSSIER`) — RECEPQ1-Q1, au cabinet.
export const PLAFOND_DES_LECTURES_PAR_JOUR = 100

// LA RÉSERVATION D'UNE PIÈCE JOINTE REÇUE (EDGE-Q2 (A), tranchée par le cabinet sur la recommandation, préparée le 02/12/2026).
// Resend rejoue un webhook resté sans réponse ; la recherche du doublon (l'empreinte du fichier) précède la lecture, qui dure
// plusieurs secondes : un rejeu arrivé pendant que la première réception lit encore déposait la même pièce deux fois, et payait
// deux lectures. Chaque pièce jointe se RÉSERVE en base avant tout traitement (son téléchargement compris), sous l'empreinte des
// deux identifiants que Resend lui donne — celle des pièces jointes écartées, jamais les identifiants, l'objet, l'expéditeur ni
// le nom du fichier —, par `reserver_une_reception` (la migration préparée `lectures_directes_et_receptions_reservees`), unique
// en base : une réception qui ne l'obtient pas la saute, et le rejeu rend 200 sans rien refaire. Après la boucle, chaque
// réservation dont l'issue est FINALE (déposée, déjà au dossier, écartée pour son format, son poids, vide ou bordereau)
// s'ACHÈVE (`achever_une_reception`) ; celle d'un dépôt échoué (la raison `depot`) reste ouverte, et se reprend après quatre
// minutes (le mur d'une fonction est à 150 s) : un rejeu plus tardif — celui que le cabinet demande à Resend pour une pièce
// jointe perdue — la traite comme aujourd'hui, et le dédoublonnage par l'empreinte du fichier attrape une pièce déposée avant une
// interruption. Une réservation qui ne répond pas : la pièce jointe se consigne en dépôt échoué, et rien ne se dépose — le côté
// fermé, comme toute autre perte. La constante, BAISSÉE jusqu'à ce que la migration soit en base, et son jumeau
// `RECEPTIONS_RESERVEES_EN_BASE` de src/lib/lecturesDirectesEtReceptions.ts (edgeLecturesDirectesEtReceptions.test.ts les veut
// égaux, et joue les deux états). Baissée : la fonction d'hier, rien n'est réservé ni achevé.
const RECEPTIONS_RESERVEES_EN_BASE = true

/**
 * Réserve une pièce jointe : `a_nous` quand elle est à cette réception, `prise` quand une autre l'a (achevée ou non), et son
 * empreinte dans les deux cas ; « illisible » sinon.
 */
async function reserverLaPieceJointe(
  supabase: ReturnType<typeof createClient>, dossierId: string, emailId: string, pieceJointeId: string,
): Promise<{ etat: "a_nous" | "prise"; empreinte: string } | "illisible"> {
  try {
    // L'empreinte de `consignerLaPieceJointeEcartee`, au caractère près (edgeLecturesDirectesEtReceptions.test.ts les confronte).
    const empreinte = await hashBytes(new TextEncoder().encode(JSON.stringify(Array.of(emailId, pieceJointeId))))
    const { data, error } = await supabase.rpc("reserver_une_reception", { p_dossier: dossierId, p_empreinte: empreinte })
    if (error || typeof data !== "boolean") {
      console.error(`[receive-email] réservation de la pièce jointe illisible (${genreDeLErreur(error)}) : ${pieceJointeId}`)
      return "illisible"
    }
    return { etat: data ? "a_nous" : "prise", empreinte }
  } catch {
    console.error(`[receive-email] réservation de la pièce jointe interrompue : ${pieceJointeId}`)
    return "illisible"
  }
}

// UNE PIÈCE JOINTE « PRISE » ET PAS ACHEVÉE (relecture adverse du 12/12/2026). `reserver_une_reception` rend faux dans deux cas
// qu'elle ne distingue pas : la réservation est ACHEVÉE (le rejeu n'a rien à refaire), ou une autre réception la tient depuis
// moins de quatre minutes — encore en cours, ou coupée au mur avant d'avoir fini. Dans le second cas, répondre 200 faisait
// cesser les rejeux de Resend, et une réception coupée perdait la pièce jointe sans trace. Sans migration : le rôle du service
// lit la table (la migration `lectures_directes_et_receptions_reservees` le lui garantit, son contrôle de fin), et
// `achevee_le` les départage ; nulle, ou illisible (le côté qui ne perd rien), la réception rend 503 et Resend rejoue plus tard,
// quand la réservation sera achevée ou reprenable. Ce que la table ne dit pas : une réservation laissée ouverte par un DÉPÔT
// ÉCHOUÉ d'une réception finie (consigné « dépôt ») se lit comme une réception en cours — le rejeu attend alors ses quatre
// minutes et la reprend, ce qui ne perd rien.
/** Vrai quand la réservation de cette empreinte est achevée ; faux si elle ne l'est pas, ou si la base ne le dit pas. */
async function reservationAchevee(supabase: ReturnType<typeof createClient>, empreinte: string, pieceJointeId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.from("receptions_reservees").select("achevee_le").eq("empreinte", empreinte).maybeSingle()
    if (error) {
      console.error(`[receive-email] état de la réservation illisible (${genreDeLErreur(error)}) : ${pieceJointeId}`)
      return false
    }
    return data !== null && typeof data.achevee_le === "string"
  } catch {
    console.error(`[receive-email] état de la réservation illisible (interrompue) : ${pieceJointeId}`)
    return false
  }
}

/** Achève la réservation d'une pièce jointe ; un échec se journalise (la réservation se reprendra après quatre minutes). */
async function acheverLaPieceJointe(supabase: ReturnType<typeof createClient>, empreinte: string, pieceJointeId: string): Promise<void> {
  try {
    const { error } = await supabase.rpc("achever_une_reception", { p_empreinte: empreinte })
    if (error) console.error(`[receive-email] réservation de la pièce jointe non achevée (${genreDeLErreur(error)}) : ${pieceJointeId}`)
  } catch {
    console.error(`[receive-email] réservation de la pièce jointe non achevée (interrompue) : ${pieceJointeId}`)
  }
}

// LA CLÉ D'UN FICHIER SANS SON NOM (PATIENT-Q2 (A), 02/12/2026) : la règle de src/lib/cleDuFichier.ts, copiée à l'identique
// (cleDuFichierCopie.test.ts). Le nom de la pièce jointe reste dans la ligne, jamais dans la clé du stockage.
// ── DÉBUT COPIE cleDuFichier ─────────────────────────────────────────────────────────────────────────────────────────
/** L'extension d'un fichier du seau des pièces, tirée du type décidé par l'application ; `null` pour un type qu'il n'admet pas. */
function extensionDuTypeDeLaPiece(type: string): "pdf" | "jpg" | "png" | "csv" | "txt" | null {
  const sansParametres = type.split(";")[0].trim().toLowerCase()
  if (sansParametres === "application/pdf") return "pdf"
  if (sansParametres === "image/jpeg") return "jpg"
  if (sansParametres === "image/png") return "png"
  if (sansParametres === "text/csv") return "csv"
  if (sansParametres === "text/plain") return "txt"
  return null
}

/** Trente-deux chiffres hexadécimaux tirés au hasard (128 bits), par le générateur cryptographique de la plateforme. */
function identifiantAleatoireDuFichier(): string {
  const octets = new Uint8Array(16)
  crypto.getRandomValues(octets)
  return Array.from(octets, (o) => o.toString(16).padStart(2, "0")).join("")
}

/**
 * La clé d'un fichier déposé au seau des pièces : `<dossier>/<sous-dossier>/<horodatage>-<aléatoire>.<extension>`, sans le
 * nom du fichier. `sousDossier` : `documents` pour un avis de cotisation, rien sinon. Un type que le seau n'admet pas LÈVE :
 * la clé ne se compose qu'après les bornes du seau, qui l'ont déjà refusé.
 */
function cleDuFichierDepose(
  dossierId: string, horodatage: number, type: string, sousDossier: "documents" | null = null,
  aleatoire: string = identifiantAleatoireDuFichier(),
): string {
  const extension = extensionDuTypeDeLaPiece(type)
  if (extension === null) throw new Error(`Type de fichier sans extension connue pour le seau des pièces : ${type}`)
  if (!/^[0-9a-f]{32}$/.test(aleatoire)) throw new Error("L'identifiant aléatoire d'un fichier tient en trente-deux chiffres hexadécimaux.")
  if (!Number.isSafeInteger(horodatage) || horodatage < 0) throw new Error("L'horodatage d'un fichier est un entier positif.")
  return `${dossierId}/${sousDossier === null ? "" : `${sousDossier}/`}${horodatage}-${aleatoire}.${extension}`
}
// ── FIN COPIE cleDuFichier ───────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT JOUR DE PARIS ──────────────────────────────────────────────────────────────────────────────────────────────
// Le jour de Paris qui contient l'instant `ms`, en instants : de son minuit à celui du lendemain (23 ou 25 heures aux
// changements d'heure). La fonction tourne en UTC ; compté en UTC, le plafond repartirait à 1 h ou 2 h du matin.
// Minuit tombe à Paris la veille à 22 h ou 23 h UTC, et l'heure change à 1 h UTC : l'avance de Paris lue à minuit UTC
// d'un jour est donc celle de son minuit. `plafondEmails.test.ts` confronte ce bloc à `dateAParis` (src/lib/format.ts).
function jourDeParis(ms: number): { debut: string; fin: string } {
  const parties = (instant: number) => Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Paris", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(instant)).map((p) => [p.type, Number(p.value)]))
  const ici = parties(ms)
  const minuit = (jour: number) => {
    const t = Date.UTC(ici.year, ici.month - 1, jour)
    const p = parties(t)
    return t - (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t)
  }
  return { debut: new Date(minuit(ici.day)).toISOString(), fin: new Date(minuit(ici.day + 1)).toISOString() }
}
// ── FIN JOUR DE PARIS ────────────────────────────────────────────────────────────────────────────────────────────────

/** Les pièces jointes déjà lues pour ce dossier dans le jour de Paris, ou `null` si la base ne le dit pas (le côté fermé). */
async function lecturesDuJour(supabase: ReturnType<typeof createClient>, dossierId: string): Promise<number | null> {
  try {
    const { debut, fin } = jourDeParis(Date.now())
    // Les écartées après une lecture : le bordereau, et, la constante levée, le numéro de sécurité sociale (PATIENT-DOC-Q1 (A)) ;
    // baissée, la requête d'hier, à l'octet.
    const ecartees = supabase.from("pieces_jointes_ecartees").select("id", { count: "exact", head: true }).eq("dossier_id", dossierId)
    const [pieces, documents, bordereaux] = await Promise.all([
      supabase.from("pieces").select("id", { count: "exact", head: true })
        .eq("dossier_id", dossierId).eq("source", "email").gte("created_at", debut).lt("created_at", fin),
      supabase.from("documents_divers").select("id", { count: "exact", head: true })
        .eq("dossier_id", dossierId).gte("created_at", debut).lt("created_at", fin),
      (NUMEROS_DE_SECURITE_SOCIALE_ECARTES_A_LA_RECEPTION
        ? ecartees.in("raison", ["bordereau", "numero_de_securite_sociale"])
        : ecartees.eq("raison", "bordereau")).gte("recue_le", debut).lt("recue_le", fin),
    ])
    const erreur = pieces.error ?? documents.error ?? bordereaux.error
    if (erreur) {
      console.error(`[receive-email] compte des lectures du jour illisible (${genreDeLErreur(erreur)})`)
      return null
    }
    const comptes = [pieces.count, documents.count, bordereaux.count]
    // Un compte absent n'est pas zéro : la réponse ne dit rien, la lecture se ferme.
    if (!comptes.every((c) => typeof c === "number" && Number.isSafeInteger(c) && c >= 0)) {
      console.error("[receive-email] compte des lectures du jour illisible (compte absent de la réponse)")
      return null
    }
    return (comptes as number[]).reduce((a, b) => a + b, 0)
  } catch (err) {
    console.error(`[receive-email] compte des lectures du jour illisible (${genreDeLException(err)})`)
    return null
  }
}

/** La forme d'un bordereau dans ce PDF : reconnue, absente, ou illisible (et la raison, un code fixe). */
async function formeDUnBordereauDansLePdf(
  bytes: Uint8Array, finDesLecturesMs: number,
): Promise<{ forme: "bordereau" | "absente" } | { forme: "illisible"; raison: string }> {
  const reste = finDesLecturesMs - performance.now()
  if (reste <= 0) return { forme: "illisible", raison: "borne" }
  const lu = await lireLeTexteDUnPdf(
    bytes,
    { octetsDecompressesMax: OCTETS_DECOMPRESSES_MAX, dureeMaxMs: reste, maintenant: () => performance.now() },
    (page) => porteLaFormeDUnBordereau([page]),
  )
  if (lu.etat === "illisible") return { forme: "illisible", raison: lu.raison }
  return { forme: lu.arrete ? "bordereau" : "absente" }
}

// LA RÉPONSE D'UN APPEL SORTANT LUE SOUS SA BORNE (relecture de sécurité du 19/12/2026). La règle du dépôt (lot 4) : chaque appel
// sortant sous un délai ET une borne de lecture. Le téléchargement d'une pièce jointe lisait son corps EN ENTIER
// (le tampon entier de la réponse, sous son délai seulement) avant que son poids ne se compare à `TAILLE_MAX_PIECE` : un expéditeur qui
// joint un fichier de plusieurs centaines de mégaoctets faisait tout tenir en mémoire (256 Mo pour la fonction) avant l'écart.
// La forme est celle de `corpsDuWebhookSousSaBorne` (et de `corpsSousSaBorne` d'extract-piece) : un `Content-Length` qui
// annonce plus que la borne refuse sans rien lire (RFC 9110, § 8.6), le flux annulé ; sinon le flux se lit morceau par
// morceau et s'annule dès que la somme dépasse la borne — un en-tête absent ou qui ment ne garde jamais plus que la borne et
// un morceau. Au-delà, ce qui est su du poids : celui qu'annonce l'en-tête (un entier exact), sinon rien (`null`) — au moins
// la borne et un octet, jamais deviné. Ne lève que si le flux lève (le délai de l'appelant l'abandonne, le réseau le coupe).
type ReponseBornee = { octets: Uint8Array<ArrayBuffer> } | { auDela: number | null }

async function reponseSousSaBorne(res: Response, borne: number): Promise<ReponseBornee> {
  const annonce = res.headers.get("Content-Length")?.trim() ?? ""
  if (/^\d+$/.test(annonce) && Number(annonce) > borne) {
    await res.body?.cancel().catch(() => {})
    return { auDela: Number.isSafeInteger(Number(annonce)) ? Number(annonce) : null }
  }
  if (res.body === null) return { octets: new Uint8Array(0) }
  const lecteur = res.body.getReader()
  const morceaux: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await lecteur.read()
    if (done) break
    total += value.byteLength
    if (total > borne) {
      // Le reste ne se lit pas : le flux s'annule, et ce qui en est déjà lu se jette.
      await lecteur.cancel().catch(() => {})
      return { auDela: null }
    }
    morceaux.push(value)
  }
  const octets = new Uint8Array(total)
  let position = 0
  for (const morceau of morceaux) {
    octets.set(morceau, position)
    position += morceau.byteLength
  }
  return { octets }
}

/** Le JSON d'une réponse lu sous sa borne : `undefined` au-delà, ou s'il n'est pas du JSON. Ne lève que si le flux lève. */
async function jsonSousSaBorne(res: Response, borne: number): Promise<unknown> {
  const lu = await reponseSousSaBorne(res, borne)
  if ("auDela" in lu) return undefined
  try {
    return JSON.parse(new TextDecoder().decode(lu.octets))
  } catch {
    return undefined
  }
}

// LE CORPS DU WEBHOOK LU SOUS SA BORNE (relecture adverse des seize Edge Functions, 02/12/2026). La seule porte de la
// fonction est la signature Svix, calculée sur le corps ENTIER : il se lisait donc en entier (`req.text()`) avant de savoir qui
// l'envoie, et n'importe qui (`verify_jwt` faux) pouvait faire tenir en mémoire autant que la passerelle laisse passer — la
// mémoire d'une fonction est de 256 Mo. Un événement `email.received` de Resend ne porte que les MÉTADONNÉES de l'e-mail
// (destinataires, objet, liste des pièces jointes, dont le contenu se télécharge ensuite) : 10 Mio laissent une marge de
// plusieurs centaines de fois. Comme dans extract-piece : un `Content-Length` qui annonce plus refuse sans rien lire (RFC 9110,
// § 8.6), le flux s'abandonne dès que la somme dépasse la borne (un en-tête absent ou menteur), et le refus est un 413
// (§ 15.5.14). Les en-têtes Svix se jugent avant : une requête qui ne les porte pas n'est pas lue du tout.
const BORNE_DU_WEBHOOK = 10 * 1024 * 1024

/** Le corps lu sans jamais en garder plus que `borne` octets ; `null` dès qu'il la dépasse (annoncé ou lu). */
async function corpsDuWebhookSousSaBorne(req: Request, borne: number): Promise<Uint8Array | null> {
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

Deno.serve(async (req: Request) => {
  // L'entrée dans le gestionnaire : le budget de la réception se compte d'ici (le mur de la plateforme ne voit que la requête).
  const debutMs = Date.now()
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 })
  }

  const resendApiKey = Deno.env.get("RESEND_API_KEY")
  const webhookSecret = Deno.env.get("RESEND_WEBHOOK_SECRET")
  if (!resendApiKey || !webhookSecret) {
    console.error("RESEND_API_KEY ou RESEND_WEBHOOK_SECRET manquant")
    return new Response("Configuration serveur incomplète", { status: 500 })
  }

  const svixId = req.headers.get("svix-id")
  const svixTimestamp = req.headers.get("svix-timestamp")
  const svixSignature = req.headers.get("svix-signature")
  if (!svixId || !svixTimestamp || !svixSignature) {
    return new Response("En-têtes de signature manquants", { status: 400 })
  }
  // Le corps brut (texte, pas encore parsé) est nécessaire à la vérification de signature — lu SOUS SA BORNE, puisque rien ne
  // dit encore qui l'envoie (`corpsDuWebhookSousSaBorne`).
  const octetsDuCorps = await corpsDuWebhookSousSaBorne(req, BORNE_DU_WEBHOOK)
  if (octetsDuCorps === null) {
    return new Response("Corps du webhook trop volumineux.", { status: 413 })
  }
  const rawBody = new TextDecoder().decode(octetsDuCorps)

  const resend = new Resend(resendApiKey)

  let event
  try {
    event = resend.webhooks.verify({
      payload: rawBody,
      headers: { id: svixId, timestamp: svixTimestamp, signature: svixSignature },
      webhookSecret,
    })
  } catch (err) {
    console.error("Signature webhook invalide:", genreDeLException(err))
    return new Response("Signature invalide", { status: 401 })
  }

  if (event.type !== "email.received") {
    // On ne s'abonne qu'à cet événement côté Resend, mais on répond calmement si un autre arrive.
    return new Response("ok", { status: 200 })
  }

  // `from` et `subject` ne se lisent pas : rien de cette fonction n'en a besoin, et ne pas les nommer garantit qu'aucune
  // ligne de journal ne les recopie.
  const { email_id, attachments } = event.data
  const to = destinatairesDeLEvenement(event.data)
  // La dernière tentative de Resend (voir `DERNIERE_TENTATIVE_APRES_MS`), jugée une fois, sur l'instant que Resend a signé.
  const derniere = derniereTentative(event.created_at, Date.now())

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!
  const cleSecrete = cleSupabase("SUPABASE_SECRET_KEYS", Deno.env.get("SUPABASE_SECRET_KEYS"))
  const supabase = createClient(supabaseUrl, cleSecrete)

  // LE JOURNAL NE PORTE QUE DES COMPTES (ligne 23-journalEmail ; décision du cabinet du 18/10/2026) : ni l'adresse d'un
  // destinataire, ni son code de collecte, ni l'expéditeur, ni l'objet — un objet peut nommer un patient, une adresse
  // désigne une personne, et le journal de la fonction se garde et se lit ailleurs que dans l'application. Chaque ligne
  // ci-dessous dit COMBIEN (de destinataires, de pièces jointes, de pièces importées), jamais DE QUI ni DE QUOI ;
  // l'identifiant que Resend donne à l'e-mail reste, opaque : c'est lui qui retrouve l'e-mail chez Resend, où seul le
  // cabinet peut le lire.
  const codeEmail = codeDeCollecte(to)
  if (!codeEmail) {
    console.error(`[receive-email] aucun destinataire exploitable : ${to.length} destinataire(s) reçu(s), e-mail ${email_id}`)
    return new Response("ok", { status: 200 })
  }

  const { data: dossier, error: dossierError } = await supabase
    .from("dossiers")
    .select("id")
    .eq("code_email", codeEmail)
    .maybeSingle()

  if (dossierError) {
    // Le code de PostgREST, jamais son message, son détail ni l'objet entier : le journal ne recopie rien de la requête.
    console.error(`[receive-email] lecture du dossier refusée (${genreDeLErreur(dossierError)})`)
    return new Response("Erreur base de données", { status: 500 })
  }
  // UN DOSSIER CONSERVÉ (INAL5 : le départ du client, l'archive de dix ans) : son adresse se traite comme inconnue (RECEP2-Q3 (A),
  // décision du cabinet du 14/12/2026). Rien ne s'y dépose plus — la base refusait déjà la pièce (`garder_dossier_conserve`),
  // et la trace disait alors un « dépôt échoué » trompeur ; un document y entrait, sa lecture payée à chaque fois. Lue AVANT
  // toute pièce jointe téléchargée ou lue ; une lecture refusée tombe du côté fermé, en 500, et Resend rejoue. Au journal, la
  // ligne de l'adresse inconnue, la même : rien n'y distingue un dossier conservé.
  let conserve = false
  if (dossier) {
    const { data: conservation, error: conservationError } = await supabase
      .from("conservations_des_dossiers")
      .select("id")
      .eq("dossier_id", dossier.id)
      .is("levee_le", null)
      .limit(1)
      .maybeSingle()
    if (conservationError) {
      console.error(`[receive-email] lecture de la conservation du dossier refusée (${genreDeLErreur(conservationError)})`)
      return new Response("Erreur base de données", { status: 500 })
    }
    conserve = conservation !== null
  }
  if (!dossier || conserve) {
    // Adresse inconnue (faute de frappe côté client, ancien transfert...) — on ignore silencieusement
    // plutôt que de renvoyer une erreur, ce qui ferait retenter Resend inutilement. Le journal dit qu'elle est
    // inconnue et combien l'e-mail portait de destinataires et de fichiers : ni l'adresse, ni son code, ni l'expéditeur,
    // ni l'objet — l'identifiant de l'e-mail suffit à le retrouver chez Resend.
    console.warn(`[receive-email] adresse de collecte inconnue : e-mail ${email_id}, ${to.length} destinataire(s), ${(attachments ?? []).length} fichier(s) joint(s)`)
    return new Response("ok", { status: 200 })
  }


  // Seules les vraies pièces jointes nous intéressent — pas les images intégrées à une signature
  // (logo...), qui arrivent avec content_disposition "inline".
  const fichiers = (attachments ?? []).filter((a) => a.content_disposition === "attachment")
  // Les autres se COMPTENT, sans nom (ligne 22.92), avant toute pièce jointe : le compte reste au journal même si la
  // boucle s'arrête en route.
  console.log(`[receive-email] dossier ${dossier.id} : ${compteDesElementsIntegres(attachments ?? [])}`)

  let nbImportees = 0
  // Le compte des lectures du jour (RECEP-Q1) : `undefined` tant qu'aucune pièce jointe n'a demandé de lecture, `null` s'il
  // est illisible (chaque pièce jointe lue de l'e-mail en échec passager), sinon tenu à la main à chaque lecture demandée.
  let lectures: number | null | undefined = undefined
  let nbSansLecture = 0
  // Les pièces jointes réservées par cette réception (EDGE-Q2), achevées après la boucle, et celles qu'une autre réception du
  // même e-mail avait déjà prises : sautées, comptées au journal.
  const reservees: { empreinte: string; pieceJointe: string }[] = []
  let nbDejaPrises = 0
  // Les pièces jointes que la base a vues au dossier à l'insertion (COURSES-BASE-Q1 (A), la constante levée) : des doublons, comptés.
  let nbDejaAuDossierParLaBase = 0
  // Parmi elles, celles qu'une autre réception tient sans les avoir achevées : la réception rend 503, Resend rejouera.
  let nbPrisesNonAchevees = 0
  // LE BUDGET DE TEMPS (voir `ENGAGEMENT_MAX_MS`) : les pièces jointes laissées à un rejeu, et les lectures que le temps a
  // retenues ou abandonnées (rien de déposé : des échecs passagers, RECEP-BUDGET-Q1 (A)).
  let nbLaisseesAuRejeu = 0
  let nbSansLectureFauteDeTemps = 0
  // PATIENT-DOC-Q1 (A) : les pièces jointes refusées par extract-piece pour un numéro de sécurité sociale lu, écartées sans trace
  // tant que la constante de cette fonction est baissée (voir `NUMEROS_DE_SECURITE_SOCIALE_ECARTES_A_LA_RECEPTION`).
  let nbNumerosEcartesSansTrace = 0
  const echeanceDesLecturesMs = debutMs + MUR_DE_LA_PLATEFORME_MS - MARGE_APRES_LA_LECTURE_MS
  // Les pièces jointes dont le dépôt a échoué À CETTE RÉCEPTION : leur réservation ne s'achève pas, un rejeu après quatre minutes
  // la reprend. Un ensemble à elle, jamais au module (SECU5, 02/12/2026) : l'isolat sert plusieurs requêtes à la fois, et le
  // rejeu de Resend arrivé pendant que cette réception lit encore — le cas même d'EDGE-Q2 — effaçait, en finissant, la marque
  // de ses dépôts échoués ; elle achevait alors la réservation d'une pièce jointe perdue, que le rejeu tardif ne reprenait plus.
  const depotsEchoues = new Set<string>()
  const noterLaPieceJointeEcartee: typeof consignerLaPieceJointeEcartee = async (client, dossierId, emailId, pieceJointeId, raison, poids) => {
    if (raison === "depot") depotsEchoues.add(pieceJointeId)
    const issue = await consignerLaPieceJointeEcartee(client, dossierId, emailId, pieceJointeId, raison, poids)
    // Une trace que la base n'a pas écrite, momentanément en erreur, se rejoue (edge-receive-email-1901#1) : un échec passager de la
    // réception (voir `echecsPassagers`) ; à la dernière tentative de Resend, il n'y a rien de mieux que le journal.
    if (issue === "passagere" && !derniere) echecsPassagers.add(pieceJointeId)
    return issue
  }
  // LES ÉCHECS PASSAGERS DE CETTE RÉCEPTION (voir `statutPassager`) : leur réservation ne s'achève pas, rien ne se consigne, et la
  // réception rend 503 — Resend rejoue, et le rejeu reprend la pièce jointe (après quatre minutes, la réservation morte) sans
  // rien refaire de ce qui est achevé. À la dernière tentative, l'échec passager se consigne en dépôt échoué, comme un définitif.
  const echecsPassagers = new Set<string>()
  let nbPassagersConsignes = 0
  // LA DERNIÈRE TENTATIVE NE LAISSE RIEN AU REJEU (seconde relecture adverse du 19/12/2026) : il n'y en a plus. Une pièce jointe que le
  // budget n'engage pas, ou qu'une autre réception tient sans l'avoir achevée, rendait encore 503 — Resend ne rejoue pas après la
  // huitième, et elle se perdait sans trace. Elles se consignent en dépôt échoué après la boucle, sauf celle dont la réservation se
  // lit achevée (une tentative d'avant l'a finie) ; une réservation illisible se consigne (le côté qui laisse une trace).
  const nonDeposeesALaDerniere: string[] = []
  const echecPassager = async (pieceJointeId: string, poids: number | null): Promise<void> => {
    if (derniere) {
      nbPassagersConsignes++
      await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, pieceJointeId, "depot", poids)
      return
    }
    echecsPassagers.add(pieceJointeId)
  }
  // La seconde commune des lectures de PDF de cet e-mail (BOR6), comptée en temps de LECTURE seulement : chaque lecture en retranche
  // sa durée mesurée. Une échéance d'horloge posée avant la boucle (scen-depot-mail#1, relecture adverse du 01/01/2027) se
  // consommait aussi aux téléchargements et aux lectures d'extract-piece des pièces jointes d'avant : un bordereau en fin d'e-mail
  // n'était plus lu, et au-delà du plafond des lectures il entrait au dossier sans aucune lecture.
  let resteDesLecturesPdfMs = LECTURE_DES_PDF_MS
  let nbEngagees = 0
  for (const fichier of fichiers) {
    // Le budget, avant d'engager la pièce jointe : au-delà, rien de plus ne s'engage, et le rejeu reprendra la suite.
    if (Date.now() - debutMs > ENGAGEMENT_MAX_MS) {
      if (derniere) nonDeposeesALaDerniere.push(...fichiers.slice(nbEngagees).map((f) => f.id))
      else nbLaisseesAuRejeu = fichiers.length - nbEngagees
      break
    }
    nbEngagees++
    // La réservation (EDGE-Q2), avant tout traitement de la pièce jointe, son téléchargement compris.
    if (RECEPTIONS_RESERVEES_EN_BASE) {
      const reservee = await reserverLaPieceJointe(supabase, dossier.id, email_id, fichier.id)
      if (reservee === "illisible") {
        // La base momentanément en erreur : un échec passager (la réservation a peut-être été posée ; morte après quatre minutes).
        await echecPassager(fichier.id, null)
        continue
      }
      if (reservee.etat === "prise") {
        nbDejaPrises++
        if (!(await reservationAchevee(supabase, reservee.empreinte, fichier.id))) {
          if (derniere) nonDeposeesALaDerniere.push(fichier.id)
          else nbPrisesNonAchevees++
        }
        continue
      }
      reservees.push({ empreinte: reservee.empreinte, pieceJointe: fichier.id })
    }
    // Vrai entre le dépôt au stockage et la réponse de l'insertion : le fichier n'est désigné par aucune ligne connue.
    let fichierSansLigne = false
    // Le poids de la pièce jointe, une fois téléchargée : inconnu (null) tant que rien n'a été lu — Resend ne l'a pas
    // rendue, son téléchargement a échoué, une exception est venue avant —, et dit tel quel au cabinet, jamais deviné.
    let octets: number | null = null
    try {
      // La demande des métadonnées, sous son délai (voir `DELAI_DE_LA_DEMANDE_A_RESEND_MS`).
      const { data: detail, error: attachError } = await sousDelai<{ data: { download_url: string } | null; error: unknown }>(DELAI_DE_LA_DEMANDE_A_RESEND_MS, (signal) =>
        resend.emails.receiving.attachments.get({ emailId: email_id, id: fichier.id }, { signal }))
      if (attachError || !detail) {
        console.error(`Récupération pièce jointe échouée: ${fichier.id} (${genreDeLErreur(attachError)})`)
        // Un 4xx de Resend (hors 401, 403, 408, 425 et 429) : la pièce jointe n'existe plus, un dépôt échoué. Tout autre échec — un
        // délai dépassé, le réseau, un 5xx, un 429, la clé refusée, une réponse sans erreur ni données — est passager.
        if (attachError && !echecPassagerDeResend(attachError)) await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "depot", null)
        else await echecPassager(fichier.id, null)
        continue
      }

      // Le téléchargement, corps compris, sous son délai (le budget) : abandonné, il lève, et la pièce jointe se consigne en
      // dépôt échoué, comme un téléchargement que le réseau coupe. Le corps se lit SOUS LA BORNE D'UNE PIÈCE
      // (`reponseSousSaBorne`, relecture de sécurité du 19/12/2026), jamais en entier avant elle.
      const telecharge = await sousDelai(DELAI_DU_TELECHARGEMENT_MS, async (signal) => {
        const res = await fetch(detail.download_url, { signal })
        if (!res.ok) {
          await res.body?.cancel().catch(() => {})
          return { statut: res.status }
        }
        return await reponseSousSaBorne(res, TAILLE_MAX_PIECE)
      })
      if ("statut" in telecharge) {
        console.error("Téléchargement pièce jointe échoué:", fichier.id, telecharge.statut)
        if (statutPassagerDeResend(telecharge.statut)) await echecPassager(fichier.id, null)
        else await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "depot", null)
        continue
      }
      // LA BORNE DU SEAU DES PIÈCES (ligne 22.6), jugée pendant la lecture : au-delà, la pièce jointe s'écarte avant tout envoi,
      // journalisée sans son nom, et se consigne pour le cabinet (ligne 22.7) sous la raison `taille` — au poids qu'annonçait
      // l'en-tête, sinon à la borne et un octet, le « au moins » que l'écran dit sans chiffre (`phraseDeLaRaison`). Avant le
      // format : une pièce jointe trop lourde ne se lit pas assez pour qu'il se juge.
      if ("auDela" in telecharge) {
        octets = telecharge.auDela ?? TAILLE_MAX_PIECE + 1
        console.warn(telecharge.auDela === null
          ? `Pièce jointe écartée, plus de ${TAILLE_MAX_PIECE} octets (lecture arrêtée à la borne) : ${fichier.id}`
          : `Pièce jointe écartée, ${octets} octets annoncés au-delà de la borne de ${TAILLE_MAX_PIECE} : ${fichier.id}`)
        await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "taille", octets)
        continue
      }
      const bytes = telecharge.octets
      octets = bytes.byteLength
      // UNE PIÈCE JOINTE ARRIVÉE VIDE (0 octet ; ligne 22.91) : il n'y a rien à déposer ni à lire — ni le stockage ni
      // extract-piece ne la voient —, mais le client croit l'avoir envoyée. Elle se consigne pour le cabinet sous sa
      // raison, au poids zéro, une fois (la clé de toute pièce jointe écartée), et se journalise sans son nom. Ni « son
      // format et son poids allaient » ni « renvoie-la telle quelle » ne sont vrais d'elle : l'écran demande au client de
      // vérifier son fichier.
      if (bytes.byteLength === 0) {
        console.warn(`Pièce jointe écartée, arrivée vide (0 octet) : ${fichier.id}`)
        await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "vide", 0)
        continue
      }
      // LES BORNES DU SEAU DES PIÈCES (ligne 22.6), celles que l'application applique à tout dépôt : le type se décide
      // sur le nom et les premiers octets — jamais sur celui que DÉCLARE l'expéditeur, qui partait tel quel au stockage
      // —, et une pièce jointe hors des bornes est écartée avant tout envoi, journalisée sans son nom, et consignée pour
      // le cabinet (ligne 22.7). Le poids s'est jugé au téléchargement (plus haut) : `bytes` tient sous la borne.
      const nomFichier = fichier.filename || `piece-${fichier.id}`
      const type = typeDeLaPieceJointe(nomFichier, bytes.subarray(0, OCTETS_LUS_POUR_LE_FORMAT))
      if (type === null) {
        console.warn(`Pièce jointe écartée, format non pris en charge (PDF, JPEG, PNG, CSV, ou relevé OFX ou QIF) : ${fichier.id}`)
        await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "format", bytes.byteLength)
        continue
      }
      // UN BORDEREAU DE TÉLÉTRANSMISSION (BOR6) : jugé sur un PDF, après les bornes et AVANT le doublon, le stockage et Textract.
      // Reconnu, il s'écarte et se consigne au poids lu ; illisible, il part comme avant, et le journal n'en dit que le code.
      // Un PDF à ses premiers octets aussi, quel que soit son nom (relecture du 28/11/2026) : sous « .csv » ou « .jpg », un
      // bordereau prenait le type de son extension et n'était pas lu — et, en « .csv », ni Textract ni le classement ne le lisaient.
      // Depuis RECEP2-Q1a, `type` est celui des octets pour un PDF : le second terme reste, pour le jour où la règle changerait.
      if (BORDEREAUX_ECARTES_A_LA_RECEPTION && (type === "application/pdf" || typeParSignature(bytes.subarray(0, 16)) === "application/pdf")) {
        const debutDeLaLecture = performance.now()
        const lecture = await formeDUnBordereauDansLePdf(bytes, debutDeLaLecture + resteDesLecturesPdfMs)
        resteDesLecturesPdfMs -= performance.now() - debutDeLaLecture
        if (lecture.forme === "bordereau") {
          console.warn(`Pièce jointe écartée, forme d'un bordereau de télétransmission : ${fichier.id}`)
          await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "bordereau", bytes.byteLength)
          continue
        }
        if (lecture.forme === "illisible") {
          console.warn(`[receive-email] texte du PDF non lu (${lecture.raison}), pièce jointe déposée comme avant : ${fichier.id}`)
        }
      }

      // Même détection de doublon que les autres points d'entrée (import manuel, en masse) — un
      // transfert automatique peut renvoyer plusieurs fois le même e-mail (relance client, règle de
      // transfert mal configurée...).
      const hash = await hashBytes(bytes)
      const [pieces, documents] = await Promise.all([
        supabase.from("pieces").select("id", { count: "exact", head: true }).eq("dossier_id", dossier.id).eq("storage_hash", hash),
        supabase.from("documents_divers").select("id", { count: "exact", head: true }).eq("dossier_id", dossier.id).eq("storage_hash", hash),
      ])
      // UN `count` NUL EST INDISCERNABLE D'UN « AUCUN DOUBLON TROUVÉ ». C'est mot pour mot le défaut
      // que `fichierDejaPresent` (src/lib/extraction.ts) a été corrigé pour ne plus avoir, resté
      // entier sur cette troisième copie — que la fonction soit auto-portée n'y change rien, et le
      // commentaire ci-dessus promettait justement « la même détection que les autres points
      // d'entrée ».
      //
      // ON SAUTE LA PIÈCE JOINTE plutôt que de la déposer : un doublon est PERMANENT et compte la
      // même charge deux fois en 2035 comme en balance, alors qu'une pièce jointe non déposée laisse
      // la trace que laisse déjà tout échec de cette fonction — et le dossier continue de réclamer
      // le document sur les trois écrans « ce qu'il reste à envoyer », donc le manque se voit.
      // Le twin de `src/` LÈVE ; ici il n'y a aucun opérateur pour recevoir une exception.
      const erreurDoublon = pieces.error ?? documents.error
      if (erreurDoublon) {
        console.error(`Détection de doublon impossible, pièce jointe ignorée: ${fichier.id} (${genreDeLErreur(erreurDoublon)})`)
        // Une lecture que la base n'a pas faite : la base momentanément en erreur, un échec passager.
        await echecPassager(fichier.id, octets)
        continue
      }
      // Déjà au dossier : ce n'est pas une perte, rien ne s'écrit pour le cabinet.
      if ((pieces.count ?? 0) > 0 || (documents.count ?? 0) > 0) {
        console.log(`Pièce jointe déjà présente (hash identique), ignorée: ${fichier.id}`)
        continue
      }

      // LA LECTURE AVANT LE STOCKAGE (BOR6, troisième partie, 27/11/2026) : un bordereau que seule la lecture reconnaît (une
      // photo, un PDF numérisé) s'écarte sans avoir été déposé. Un CSV n'est jamais envoyé à Textract (relevés/factures en PDF
      // ou image uniquement) — classé directement en relevé bancaire sur son extension, comme les autres points d'entrée. Un
      // relevé OFX ou QIF non plus (PRATOFX-Q2 (A)), que Textract ne lit pas : rangé en relevé bancaire sans lecture, comme le
      // dépôt du praticien — ni lecture comptée au plafond du jour, ni page réservée. Les autres formats passent par la même
      // extraction/classification que l'import manuel ou en masse.
      // Le type décidé ci-dessus, jamais le nom (RECEP2-Q1a (C)) : un PDF nommé « .csv » ou « .ofx » est lu comme un PDF.
      const releveSansLecture = type === "text/csv" || type === TYPE_D_UN_RELEVE_OFX_QIF
      // LE PLAFOND DES LECTURES (RECEP-Q1) : jugé avant l'appel, sur le compte lu une fois pour l'e-mail. Au-delà, la pièce jointe
      // part comme une lecture ratée, sans rien envoyer à extract-piece. Un compte ILLISIBLE est une panne passagère du compteur
      // (RECEP-PASSAGER-Q1 (A)) : rien ne se dépose, et Resend rejoue l'e-mail — à la dernière tentative, un dépôt échoué.
      let lecture: LectureDUnePieceJointe | null = null
      if (!releveSansLecture) {
        if (lectures === undefined) lectures = await lecturesDuJour(supabase, dossier.id)
        if (lectures === null) {
          await echecPassager(fichier.id, octets)
          continue
        }
        if (lectures >= PLAFOND_DES_LECTURES_PAR_JOUR) {
          nbSansLecture++
          lecture = { etat: "ratee" }
        } else if (echeanceDesLecturesMs - Date.now() < LECTURE_MINIMALE_MS) {
          // Trop tard pour une lecture qui finisse avant l'échéance : rien n'est envoyé, et rien ne se dépose — le chemin d'une
          // panne passagère (RECEP-BUDGET-Q1 (A)) : Resend rejoue, et à la dernière tentative un dépôt échoué.
          nbSansLectureFauteDeTemps++
          await echecPassager(fichier.id, octets)
          continue
        } else {
          lectures++
          lecture = await classifierEtExtraire(bytes, supabaseUrl, cleSecrete, echeanceDesLecturesMs - Date.now(), dossier.id)
          if (lecture.etat === "abandonnee") nbSansLectureFauteDeTemps++
        }
      }
      // Une panne passagère de la lecture (RECEP-PASSAGER-Q1 (A)), ou la lecture abandonnée faute de temps (RECEP-BUDGET-Q1 (A)) :
      // rien ne se dépose, Resend rejoue.
      if (lecture?.etat === "passagere" || lecture?.etat === "abandonnee") {
        await echecPassager(fichier.id, octets)
        continue
      }
      // Sous la même constante que l'écart d'un PDF : baissée (le retour de la migration 249, qui ne connaît plus la raison
      // `bordereau`), la pièce jointe part comme une lecture ratée, sans texte.
      if (BORDEREAUX_ECARTES_A_LA_RECEPTION && lecture?.etat === "bordereau") {
        console.warn(`Pièce jointe écartée, lecture d'un bordereau de télétransmission : ${fichier.id}`)
        await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "bordereau", bytes.byteLength)
        continue
      }
      // Un numéro de sécurité sociale lu (PATIENT-DOC-Q1 (A)) : jamais déposé ; consigné sous sa raison la constante levée, sinon
      // écarté sans trace et compté au journal.
      if (lecture?.etat === "numero_de_securite_sociale") {
        if (NUMEROS_DE_SECURITE_SOCIALE_ECARTES_A_LA_RECEPTION) {
          console.warn(`Pièce jointe écartée, lecture d'un numéro de sécurité sociale : ${fichier.id}`)
          await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "numero_de_securite_sociale", bytes.byteLength)
        } else {
          nbNumerosEcartesSansTrace++
        }
        continue
      }
      const extraction = lecture?.etat === "lue" ? lecture.extraction : null

      const path = cleDuFichierDepose(dossier.id, Date.now(), type)

      // Un Blob du type décidé ci-dessus : c'est lui que le stockage juge (supabase-js envoie un Blob en multipart, la
      // partie portant son type).
      const { error: uploadError } = await supabase.storage
        .from("pieces")
        .upload(path, new Blob([bytes], { type }))
      if (uploadError) {
        console.error(`Upload storage échoué: ${fichier.id} (${genreDeLErreur(uploadError)})`)
        if (echecPassagerDuStockage(uploadError)) {
          // LE DÉPÔT SANS RÉPONSE (seconde relecture adverse du 19/12/2026) : le stockage a pu écrire le fichier avant que la réponse se
          // perde, et le rejeu le déposera sous une autre clé — un fichier que rien ne désigne, qui restait sans être compté. Aucune
          // ligne ne peut le désigner (l'insertion n'est pas partie, la clé est tirée au hasard) : il se retire, et ce que le
          // stockage ne dit pas retiré ni absent se compte (DEPOT-EDGE-Q1). « Sans effet » : il n'était pas là.
          const resultat = await retirerLeFichierDepose(supabase, path)
          if (resultat === "refusé" || resultat === "interrompu") {
            console.error(`[receive-email] 1 fichier peut-être laissé dans le stockage, le dépôt sans réponse, retrait ${resultat} : pièce jointe ${fichier.id}`)
          }
          await echecPassager(fichier.id, octets)
        } else await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "depot", octets)
        continue
      }
      // Le fichier est au stockage, sans ligne qui le désigne tant que l'insertion n'a pas répondu : une exception d'ici à
      // l'insertion (le `catch` plus bas) le laisse en place, et le journal le compte (DEPOT-EDGE-Q1).
      fichierSansLigne = true

      const classification = releveSansLecture ? "releve_bancaire" : (extraction?.classification ?? "facture")
      const orientation = orientationDe(classification)
      // UNE PIÈCE ÉCRITE DANS UNE AUTRE DEVISE (relecture du 28/11/2026) : les montants d'une pièce sont TOUJOURS en euros
      // (src/lib/devises.ts) ; ce chemin-ci écrivait ceux que la lecture rend, dans la monnaie du document — des dollars dans
      // une comptabilité en euros, sans rien pour les distinguer —, là où les trois autres dépôts convertissent
      // (`montantsPourPiece`). Sans appeler la BCE d'ici (aucun appel tiers hors d'un clic), la pièce s'écrit comme la
      // conversion au taux introuvable : les montants en euros NULS, la devise et le montant d'origine gardés — visiblement
      // incomplète, impossible à valider sans TTC, et la fiche la convertit au taux de la BCE d'un clic.
      const deviseLue = extraction ? deviseDuTexte(extraction.texte_ocr) : null
      const enDevise = deviseLue !== null && deviseLue !== DEVISE_PIVOT

      const { data: ecrite, error: insertError } = orientation.destination === "pieces"
        ? await supabase.from("pieces").insert({
            dossier_id: dossier.id,
            source: "email",
            storage_path: path,
            storage_hash: hash,
            nom_fichier: nomFichier,
            type_piece: orientation.type_piece,
            statut: "a_valider",
            date_piece: extraction?.date_piece ?? null,
            tiers: extraction?.tiers ?? null,
            montant_ht: enDevise ? null : extraction?.montant_ht ?? null,
            montant_tva: enDevise ? null : extraction?.montant_tva ?? null,
            montant_ttc: enDevise ? null : extraction?.montant_ttc ?? null,
            ...(enDevise ? { devise: deviseLue, montant_devise: extraction?.montant_ttc ?? null } : {}),
            // Une date DÉDUITE plafonne la confiance à « moyenne », comme aux trois autres chemins du dépôt (PIECES-Q1).
            confiance: extraction ? confianceDeLExtraction(extraction) : null,
          }).select("id").single()
        : await supabase.from("documents_divers").insert({
            dossier_id: dossier.id,
            storage_path: path,
            storage_hash: hash,
            nom_fichier: nomFichier,
            categorie: orientation.categorie,
          }).select("id").single()

      if (insertError) {
        // LE MÊME FICHIER ARRIVÉ AU DOSSIER PENDANT LA LECTURE (COURSES-BASE-Q1 (A), la constante levée) : le doublon que la relecture
        // aurait vu — ni perte ni consignation, la réservation achevée. Le refus est rendu par la base : le fichier déposé repart.
        if (estLeDoublonDeLEmpreinte(insertError, EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE)) {
          const resultat = await retirerLeFichierDepose(supabase, path)
          if (resultat !== "retire") {
            console.error(`[receive-email] 1 fichier laissé dans le stockage sans pièce qui le désigne, la pièce jointe déjà au dossier (retrait ${resultat}) : ${fichier.id}`)
          }
          fichierSansLigne = false
          nbDejaAuDossierParLaBase++
          console.log(`Pièce jointe déjà présente (la base a vu son empreinte au dossier), ignorée: ${fichier.id}`)
          continue
        }
        // Le code de PostgREST, jamais son détail, qui recopie la ligne refusée — le nom du fichier, le tiers et les montants
        // lus —, ni son message, qui cite la valeur refusée (22P02).
        console.error(`Insertion échouée: ${fichier.id} (${genreDeLErreur(insertError)})`)
        // LE FICHIER DÉPOSÉ NE SE RETIRE QUE SUR UN REFUS RENDU PAR LA BASE (DEPOT-EDGE-Q1 (A), 01/12/2026 ; le bloc
        // retraitDuDepot, la règle des écrans). Refusée, la ligne n'est pas écrite : le fichier, que rien ne désigne, repart
        // — et son retrait se VÉRIFIE, sur ce que le stockage rend retiré. Sans réponse de la base (une coupure, un délai, une
        // erreur sans code), la ligne a pu être écrite : retirer le fichier laisserait une pièce qui ne désigne plus rien. Il
        // reste, et le journal le COMPTE — un compte et la pièce jointe, jamais un chemin ni un nom (le journal ne porte que
        // des comptes, 23-journalEmail).
        if (refusRenduParLaBase(insertError)) {
          const resultat = await retirerLeFichierDepose(supabase, path)
          if (resultat !== "retire") {
            console.error(`[receive-email] 1 fichier laissé dans le stockage sans pièce qui le désigne (retrait ${resultat}) : pièce jointe ${fichier.id}`)
          }
        } else {
          console.error(`[receive-email] 1 fichier laissé dans le stockage, l'insertion sans réponse de la base (la pièce peut-être écrite) : pièce jointe ${fichier.id}`)
        }
        fichierSansLigne = false
        // Sans réponse de la base, ou un refus passager (un délai, une transaction à reprendre) : un échec passager, que le rejeu
        // de Resend reprend — si la pièce avait été écrite malgré tout, son empreinte la retrouve au dossier (le doublon plus haut)
        // et rien ne s'écrit deux fois ; sinon elle s'écrit cette fois. Un refus définitif (une contrainte, une garde) se consigne
        // en dépôt échoué, et le client renvoie la pièce.
        if (!refusRenduParLaBase(insertError) || refusPassagerDeLaBase(insertError)) await echecPassager(fichier.id, octets)
        else await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "depot", octets)
        continue
      }
      fichierSansLigne = false

      // PIECE-Q1 (A), décision du cabinet du 29/11/2026 : le texte lu se garde dans `piece_textes_ocr`, comme aux trois autres
      // chemins du dépôt (src/lib/texteOcr.ts, `enregistrerTexteOcr`) — l'empreinte du texte attrape alors deux exports d'une
      // même facture reçue par e-mail, et la fiche le relit. Une écriture de confort : son échec se journalise (son code, jamais
      // le texte) et ne retire pas la pièce déposée.
      const texteLu = (extraction?.texte_ocr ?? "").trim()
      if (texteLu !== "" && typeof ecrite?.id === "string") {
        const colonne = orientation.destination === "pieces" ? "piece_id" : "document_id"
        const { error: erreurTexte } = await supabase.from("piece_textes_ocr")
          .upsert({ dossier_id: dossier.id, [colonne]: ecrite.id, texte: texteLu }, { onConflict: colonne })
        if (erreurTexte) console.error(`[receive-email] texte lu non enregistré : ${fichier.id} (${genreDeLErreur(erreurTexte)})`)
      }
      nbImportees++
    } catch (err) {
      console.error("Erreur traitement pièce jointe:", fichier.id, genreDeLException(err))
      // Une exception entre le dépôt et la réponse de l'insertion : la ligne a pu être écrite, le fichier n'est pas retiré —
      // et il se compte (DEPOT-EDGE-Q1).
      if (fichierSansLigne) {
        console.error(`[receive-email] 1 fichier laissé dans le stockage, l'insertion interrompue (la pièce peut-être écrite) : pièce jointe ${fichier.id}`)
      }
      // Une exception — le réseau coupé, un flux de téléchargement interrompu, un délai abandonné, une écriture qui lève — est
      // un échec passager : le rejeu la reprend, et l'empreinte du fichier attrape une pièce écrite malgré l'exception.
      await echecPassager(fichier.id, octets)
    }
  }

  // Les réservations de cette réception (EDGE-Q2) : achevées quand l'issue est finale, laissées ouvertes sur un dépôt échoué de
  // cette réception — rien ne reste d'une réception à l'autre, ni d'une requête à celle que l'isolat sert en même temps.
  for (const { empreinte, pieceJointe } of reservees) {
    if (!depotsEchoues.has(pieceJointe) && !echecsPassagers.has(pieceJointe)) await acheverLaPieceJointe(supabase, empreinte, pieceJointe)
  }
  let nbNonDeposeesConsignees = 0
  for (const pieceJointe of nonDeposeesALaDerniere) {
    if (RECEPTIONS_RESERVEES_EN_BASE) {
      const empreinte = await hashBytes(new TextEncoder().encode(JSON.stringify(Array.of(email_id, pieceJointe))))
      if (await reservationAchevee(supabase, empreinte, pieceJointe)) continue
    }
    nbNonDeposeesConsignees++
    await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, pieceJointe, "depot", null)
  }
  if (nbNonDeposeesConsignees > 0) {
    console.warn(`[receive-email] dernière tentative de Resend pour l'e-mail ${email_id} : ${nbNonDeposeesConsignees} pièce(s) jointe(s) ni déposée(s) ni achevée(s) consignée(s) en dépôt échoué`)
  }
  if (nbPassagersConsignes > 0) {
    console.warn(`[receive-email] dernière tentative de Resend pour l'e-mail ${email_id} : ${nbPassagersConsignes} échec(s) passager(s) consigné(s) en dépôt échoué`)
  }
  if (nbDejaAuDossierParLaBase > 0) {
    // Un compte, jamais une empreinte ni un nom : le même fichier déjà au dossier, que la relecture n'avait pas encore vu.
    console.log(`[receive-email] ${nbDejaAuDossierParLaBase} pièce(s) jointe(s) de l'e-mail ${email_id} déjà au dossier, vue(s) par la base à l'insertion`)
  }
  if (nbDejaPrises > 0) {
    // Un rejeu de Resend, ou deux réceptions du même e-mail ensemble : un compte, jamais une pièce jointe.
    console.log(`[receive-email] ${nbDejaPrises} pièce(s) jointe(s) de l'e-mail ${email_id} déjà prise(s) par une autre réception`)
  }
  if (nbSansLecture > 0) {
    // Un compte et sa raison, jamais le compte lu ni une pièce jointe : le cabinet voit les pièces « à valider » non lues.
    console.warn(`[receive-email] lecture automatique non faite : ${nbSansLecture} pièce(s) jointe(s) de l'e-mail ${email_id} (plafond de ${PLAFOND_DES_LECTURES_PAR_JOUR} lectures par jour atteint)`)
  }
  if (nbNumerosEcartesSansTrace > 0) {
    console.warn(`[receive-email] numéro de sécurité sociale lu, pièces jointes de l'e-mail ${email_id} écartées sans trace (la raison n'est pas en base) : ${nbNumerosEcartesSansTrace}`)
  }
  if (nbSansLectureFauteDeTemps > 0) {
    console.warn(`[receive-email] temps de lecture épuisé : ${nbSansLectureFauteDeTemps} pièce(s) jointe(s) de l'e-mail ${email_id}, rien de déposé`)
  }
  console.log(`E-mail ${email_id} → dossier ${dossier.id} : ${nbImportees}/${fichiers.length} pièce(s) importée(s)`)
  // LA RÉCEPTION INACHEVÉE SE REJOUE (relecture adverse du 12/12/2026) : des pièces jointes laissées au rejeu par le budget, ou
  // tenues par une autre réception qui ne les a pas achevées, ou en échec passager (relecture adverse du 19/12/2026). 503, que
  // Resend rejoue (quelques secondes, puis quelques minutes plus tard) : le rejeu saute ce qui est achevé, reprend ce qui n'a pas
  // été engagé, et une réservation morte après quatre minutes. Un compte au journal, jamais une pièce jointe.
  if (nbLaisseesAuRejeu > 0 || nbPrisesNonAchevees > 0 || echecsPassagers.size > 0) {
    console.warn(`[receive-email] réception inachevée de l'e-mail ${email_id} : ${nbLaisseesAuRejeu} pièce(s) jointe(s) laissée(s) au rejeu par le budget de temps, ${nbPrisesNonAchevees} prise(s) par une réception pas achevée, ${echecsPassagers.size} en échec passager — 503, Resend rejouera`)
    return new Response("Réception inachevée : Resend rejouera les pièces jointes qui restent.", { status: 503 })
  }
  return new Response("ok", { status: 200 })
})
