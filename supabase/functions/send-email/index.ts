// Edge Function : envoi d'e-mails au client depuis l'app — facture ou devis par e-mail, relance pour
// obtenir des pièces. Utilise le même compte Resend et le même domaine que receive-email (réception),
// precompta.jdarnis.fr, déjà vérifié en envoi ET en réception (voir Dashboard Resend).
//
// Trois modèles (voir payload.type) :
// - "facture" : envoie le détail d'une facture déjà validée (lignes, montants, mentions légales) en
//   corps d'e-mail HTML. PAS de pièce jointe PDF pour l'instant — générer un vrai PDF côté serveur
//   est un chantier à part (voir FactureApercu, qui s'appuie sur l'impression navigateur) : à ajouter
//   si les cabinets réclament la pièce jointe une fois ce premier envoi en usage.
// - "devis" (espace client, étape P6c2) : le détail d'un devis ÉMIS, sur le patron de la facture — un brouillon n'est
//   pas une offre et ne part pas. L'e-mail n'en montre que ce que le devis imprime et qui se lit dans un e-mail (numéro,
//   dates d'émission et de validité, objet, lignes, totaux, conditions, mentions légales, émetteur figé) : jamais les
//   notes (partagées avec le client « Ventes », mais qui ne s'impriment pas), ni l'adresse électronique du client, ni la
//   réponse enregistrée — ces colonnes ne sont même pas lues. Rien ne s'écrit sur le devis : émis, il est figé par la
//   base (`garder_devis`), et l'adresse du destinataire ne s'y mémorise pas comme sur une facture. À DÉPLOYER APRÈS la
//   migration `envoi_des_devis` (supabase/schema/20261105070313_envoi_des_devis.sql, en production depuis le 05/11/2026), qui admet le type « devis » au journal et y pose
//   `devis_id` : avant elle, la ligne de journal d'un devis serait refusée par la base.
// - "relance_pieces" : simple rappel invitant le client à se connecter à son espace pour déposer ses
//   pièces — aucun lien magique/jeton, le client se connecte normalement, comme d'habitude.
// - "relance_facture" (espace client, étape C5 de la ligne 51.5) : le rappel d'une facture validée EN RETARD — son numéro,
//   son montant TTC et son échéance —, jamais ses pénalités, que l'écran calcule et montre (src/lib/relances.ts). Admis
//   seulement sous `RELANCES_EN_BASE` (plus bas) : la ligne de journal d'une relance demande la migration
//   `relances_des_factures`, en production depuis le 07/11/2026.
// - "relance_demande" (espace client, étape B3b de la ligne 51.5) : le rappel d'une demande du cabinet encore OUVERTE —
//   son objet et son échéance, que l'accès lit déjà dans « Mes demandes », jamais son détail, ni un message libre —, envoyé
//   à l'adresse que porte l'ACCÈS choisi (`memberships.email`), jamais à une adresse du corps de la requête. Le journal et
//   la relance au canal « email » s'inscrivent d'un seul tenant, après l'envoi (`journaliser_relance_de_demande`). Signée
//   du nom du cabinet du dossier, lu en base (B3B-Q3), « Votre cabinet comptable » s'il ne se lit pas. Admis
//   seulement sous `RELANCES_DE_DEMANDES_EN_BASE` (plus bas), levée depuis que la migration `relance_des_demandes_par_email`
//   est en production (le 04/12/2026). Elle entre dans le plafond commun de trente e-mails par dossier et par jour de Paris,
//   celui d'un accès client, bien que le cabinet seul l'envoie (B3BR-Q1 (A)) : un clic répété n'inonde pas un client.
//   Sous `CASE_DOSSIER_EN_BASE` (plus bas), elle ne part que vers un accès qui porte la case « Dossier » (B6C-Q3 (A)).
//
// Chaque envoi est journalisé (table emails_envoyes) : un cabinet doit toujours pouvoir retrouver qui
// a reçu quoi et quand, jamais un envoi "silencieux" qu'on ne peut plus vérifier après coup.
//
// Qui peut quoi (`QUI_PEUT_QUOI`, espace client, étapes P3 et P6c2) : la facture et le devis, le cabinet du dossier et
// le client dont l'accès porte la case « Ventes », de même la relance d'une facture en retard ; la relance de pièces, le
// cabinet seul. Les droits se lisent avec le jeton de
// l'appelant (bloc droitsDeLAppelant) avant toute autre lecture ; un client ne dépasse pas trente e-mails par dossier
// et par jour de Paris (`PLAFOND_CLIENT_PAR_JOUR`), comptés dans le journal avant l'envoi — le domaine d'envoi est
// celui du cabinet ; la relance d'une demande, que le cabinet seul envoie, entre dans le même plafond (B3BR-Q1 (A)).

import { Resend } from "npm:resend@6.50.0"
import { createClient } from "npm:@supabase/supabase-js@2"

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

const DOMAINE_ENVOI = "precompta.jdarnis.fr"
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// L'EXPÉDITEUR ET L'OBJET D'UN E-MAIL (relecture adverse de sécurité des Edge Functions, 27/11/2026). Le nom affiché est lu en
// base, d'une valeur que l'appelant choisit en partie : l'`emetteur_nom` d'une facture, qu'`enregistrer_facture` prend du corps
// de son appelant — le client « Ventes » compris : la base juge le SIRET et l'adresse de l'émetteur, jamais son nom —, celui
// d'un devis, le nom du dossier, celui du cabinet. Il partait tel quel dans l'en-tête `From`, et l'objet qui le cite, tel quel
// dans `Subject` : une virgule y faisait deux boîtes et « <…@…> » une seconde adresse (RFC 5322, § 3.4 : une liste de boîtes se
// sépare par des virgules, l'adresse d'une boîte s'écrit entre chevrons), un retour à la ligne une en-tête de plus (§ 2.2).
// Le nom part donc en CHAÎNE ENTRE GUILLEMETS (§ 3.2.4), sans caractère de contrôle ni séparateur de ligne, sans « < », « > »,
// « " » ni « \ », coupé à 120 caractères (jamais au milieu d'un caractère) ; vide, il signe comme la relance d'une demande dont
// le cabinet ne se lit pas (`SIGNATURE_DU_CABINET_PAR_DEFAUT`) ; l'objet perd ses caractères de contrôle, au journal comme chez
// Resend. Le corps de l'e-mail, lui, échappe déjà ce qu'il cite (`echapper`). Contrats : edgeFunctionsHttp.test.ts (send-email).
const CONTROLES = /[\p{Cc}\p{Zl}\p{Zp}]/gu

function expediteurDeLEmail(nom: string | null | undefined): string {
  const nettoye = (nom ?? "").replace(CONTROLES, " ").replace(/[<>"\\]/g, "").replace(/\s+/g, " ").trim()
  const affiche = Array.from(nettoye).slice(0, 120).join("").trim()
  return `"${affiche === "" ? SIGNATURE_DU_CABINET_PAR_DEFAUT : affiche}" <contact@${DOMAINE_ENVOI}>`
}

function objetDeLEmail(objet: string): string {
  return objet.replace(CONTROLES, " ").replace(/\s+/g, " ").trim()
}

// LE JOURNAL DE LA FONCTION (relecture adverse de send-email, 12/12/2026 ; la règle de receive-email) : une erreur rendue par la
// base s'y dit par son code, son nom et son statut — des mots d'une forme fermée —, jamais par son message, qui peut citer une
// valeur (un 22P02 cite le texte refusé, une contrainte la clé, un refus d'une garde ce qu'elle a lu) ; une exception, par son nom.
function genreDeLErreur(erreur: unknown): string {
  if (erreur === null || typeof erreur !== "object") return "sans code"
  const { code, name, status } = erreur as { code?: unknown; name?: unknown; status?: unknown }
  const mot = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_]{1,40}$/.test(v) ? v : null)
  const statut = typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599 ? String(status) : null
  const parties = [mot(code), mot(name), statut].filter((p): p is string => p !== null)
  return parties.length === 0 ? "sans code" : [...new Set(parties)].join(" ")
}

// L'ISSUE D'UN ENVOI PAR RESEND (relecture adverse de send-email, 12/12/2026). Le client de Resend ne lève pas : il rend une
// erreur, avec le statut HTTP de sa réponse (`statusCode`), ou sans statut (`application_error`) quand la réponse ne revient pas
// ou ne se lit pas — l'e-mail a pu partir. Seul un refus (un statut 4xx ; documentation publique des erreurs de l'API,
// resend.com/docs/api-reference/errors) dit que rien n'est parti ; une erreur sans statut prend le nom d'un refus de cette
// liste, et seulement lui. Un 5xx, une erreur sans statut d'un autre nom, une exception : l'issue est inconnue, la réponse le
// dit, et l'écran ne fait pas renvoyer à l'aveugle un e-mail que le client a peut-être déjà reçu. Rien ne se journalise : le
// journal des envois dit ce qui est parti (le choix d'y inscrire une issue inconnue est rapporté au cabinet).
const REFUS_DE_RESEND = new Set([
  "invalid_idempotency_key", "validation_error", "missing_api_key", "restricted_api_key", "invalid_api_key", "not_found",
  "method_not_allowed", "invalid_idempotent_request", "concurrent_idempotent_requests", "invalid_attachment",
  "invalid_from_address", "invalid_access", "invalid_parameter", "invalid_region", "missing_required_field",
  "monthly_quota_exceeded", "daily_quota_exceeded", "rate_limit_exceeded", "security_error",
])

// L'ENVOI SOUS UN DÉLAI (relecture du 01/01/2027, le défaut de receive-email du 19/12/2026 ici aussi) : un envoi sans délai, devant
// une API de Resend qui garde la connexion sans répondre, tenait la fonction jusqu'au mur (150 s) — tuée là, elle ne notait pas
// l'issue inconnue, et la réservation du jour restait prise sans trace. Le SDK, épinglé à la 6.50 (une autre version qui changerait
// la forme de ses erreurs fausserait le partage entre refus et issue inconnue), passe le `signal` de `emails.send(payload, options)`
// à son `fetch` ; abandonné, il rend `application_error` sans statut : l'issue inconnue, notée comme toute autre (bloc DES ENVOIS
// RÉSERVÉS EN BASE). Une minuterie plutôt qu'`AbortSignal.timeout`, que le harnais des Edge Functions sait faire tomber.
const DELAI_DE_L_ENVOI_A_RESEND_MS = 25_000

/** `faire`, sous un signal que la minuterie abandonne après `delaiMs` ; la minuterie se lève quoi qu'il arrive (copie de receive-email). */
async function sousDelai<T>(delaiMs: number, faire: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const abandon = new AbortController()
  const minuterie = setTimeout(() => abandon.abort(), delaiMs)
  try {
    return await faire(abandon.signal)
  } finally {
    clearTimeout(minuterie)
  }
}

/** L'erreur rendue par Resend est-elle un refus certain (rien n'est parti) ? Sinon, l'issue de l'envoi est inconnue. */
function envoiRefuseParResend(erreur: unknown): boolean {
  if (erreur === null || typeof erreur !== "object") return false
  const { statusCode, name } = erreur as { statusCode?: unknown; name?: unknown }
  if (typeof statusCode === "number" && Number.isInteger(statusCode)) return statusCode >= 400 && statusCode <= 499
  return typeof name === "string" && REFUS_DE_RESEND.has(name)
}

// CE QU'UN ACCÈS CLIENT ENVOIE (MAIL-DEST-Q1 (A), décision du cabinet du 14/12/2026) : le message borné, l'adresse connue en
// base. Copié à l'identique de src/lib/envoiDuClient.ts ; envoiDuClientCopie.test.ts compare la copie et l'exécute.
// ── DÉBUT COPIE envoiDuClient ──
/** La plus longue saisie d'un message personnel que la fonction accepte d'un accès client, en caractères (points de code). */
export const LONGUEUR_MAX_DU_MESSAGE_DU_CLIENT = 2000

/** Le refus d'un message trop long, au client (tutoyé), ou null. */
export function refusDuMessageDuClient(message: string | null | undefined): string | null {
  if (message == null) return null
  const longueur = [...message.trim()].length
  return longueur > LONGUEUR_MAX_DU_MESSAGE_DU_CLIENT
    ? `Ton message compte ${longueur} caractères : il en tient ${LONGUEUR_MAX_DU_MESSAGE_DU_CLIENT} au plus. Raccourcis-le, puis renvoie.`
    : null
}

/** Une adresse comparée à une autre : sans blancs autour, sans distinction de casse. */
function adresseNormalisee(adresse: string): string {
  return adresse.trim().toLowerCase()
}

/** Vrai quand le destinataire est l'une des adresses connues en base (les vides et les absentes écartées). */
export function adresseConnue(destinataire: string, connues: readonly (string | null | undefined)[]): boolean {
  const cible = adresseNormalisee(destinataire)
  if (cible === '') return false
  return connues.some((a) => typeof a === 'string' && a.trim() !== '' && adresseNormalisee(a) === cible)
}

/** Le refus d'une adresse inconnue, au client (tutoyé). */
export const REFUS_D_UNE_ADRESSE_INCONNUE =
  'Cette adresse n’est ni celle de la fiche de ton client ni celle déjà utilisée pour ce document : l’e-mail n’est pas parti. '
  + 'Ajoute-la d’abord à la fiche de ton client, puis renvoie.'
// ── FIN COPIE envoiDuClient ──

const ISSUE_DE_L_ENVOI_INCONNUE = "Resend n'a pas dit si l'e-mail est parti : l'issue de l'envoi n'est pas connue, et il n'est pas " +
  "journalisé. Vérifier auprès du destinataire avant de le renvoyer, pour qu'il ne le reçoive pas deux fois."

/** Un champ du corps qui se lit comme un texte : un texte, ou rien (absent, nul — « requis » le refuse ensuite). */
function texteOuAbsent(valeur: unknown): valeur is string | null | undefined {
  return valeur == null || typeof valeur === "string"
}

// QUI PEUT QUOI (conception de l'espace client, §3.5) : le droit que chaque modèle exige — « ventes », le cabinet du
// dossier ou un accès client qui porte la case « Ventes » ; « cabinet », le cabinet seul : la relance de pièces est
// celle que le cabinet adresse à son client. Le devis suit la facture (étape P6c2) : « Ventes » ouvre au client la création
// et l'émission de ses devis par la base, et leur envoi est le même geste que celui d'une facture. Un changement de
// décision est une ligne.
const QUI_PEUT_QUOI: Readonly<Record<string, DroitExige>> = {
  facture: "ventes",
  devis: "ventes",
  relance_pieces: "cabinet",
  relance_facture: "ventes",
  // La relance d'une demande du cabinet (étape B3b) : un geste du cabinet seul, comme la demande elle-même.
  relance_demande: "cabinet",
}

// LE MODULE DE CHAQUE MODÈLE (conception 56, OPT5 ; `MODULE_DE_LA_FONCTION` de src/lib/modulesDuCabinet.ts, que
// optionDuCabinetCopie.test.ts confronte à cette table) : la relance de pièces est du socle et ne lit rien ; la facture, le
// devis et la relance d'une facture, de la facturation ; la relance d'une demande, de l'espace client de gestion.
const MODULE_DU_MODELE: Readonly<Record<string, ModuleDuCabinet | "socle">> = {
  facture: "facturation",
  devis: "facturation",
  relance_pieces: "socle",
  relance_facture: "facturation",
  relance_demande: "espace_client",
}

// LA RELANCE D'UNE FACTURE EN RETARD (étape C5 ; MEG3-Q3, « oui » du cabinet) : la base n'admet sa ligne de journal,
// `relance_facture`, qu'avec la migration `relances_des_factures`, en production depuis le 07/11/2026
// (supabase/schema/20261107163303_relances_des_factures.sql) : la constante est levée. Baissée — l'état d'avant, que
// `relancesHttp.test.ts` joue encore en mémoire —, elle refuse ce type comme un type inconnu (400, mot pour mot le refus
// d'hier), avant toute lecture et tout envoi : un e-mail parti dont la ligne serait refusée APRÈS l'envoi ne compterait
// pas dans le plafond d'un accès client. L'ordre : la migration, puis la constante levée et la fonction redéployée, puis
// `RELANCES_EXPORTEES` (src/lib/relances.ts) ; `relancesHttp.test.ts` refuse le drapeau levé sur une constante baissée.
const RELANCES_EN_BASE = true

// LA RELANCE D'UNE DEMANDE DU CABINET PAR E-MAIL (étape B3b) : la base n'admet sa ligne de journal, `relance_demande`, et
// n'inscrit la relance au canal « email » qu'avec la migration `relance_des_demandes_par_email` (supabase/schema/
// 20261203180000, après B1 et B2), en production depuis le 04/12/2026. Baissée, la constante refusait ce type comme un type
// inconnu (400, mot pour mot le refus d'avant), avant toute lecture et tout envoi : un e-mail parti dont l'inscription serait
// refusée APRÈS l'envoi laisserait la demande muette — l'état d'avant, que `relancesDeDemandesHttp.test.ts` joue encore en
// mémoire. L'ordre : la migration, puis la constante levée et la fonction redéployée, puis
// `RELANCE_DES_DEMANDES_PAR_EMAIL_PREVUE` (src/lib/documentsEtDemandes.ts) ; `relancesDeDemandesHttp.test.ts` refuse le
// drapeau levé sur une constante baissée.
const RELANCES_DE_DEMANDES_EN_BASE = true

// LA CASE « DOSSIER » DE L'ACCÈS RELANCÉ (étape B6, B6C-Q3 (A), « oui » du cabinet du 04/12/2026) : sous B6c, un accès sans
// « Dossier » ne lit plus « Mes demandes » ; un e-mail qui lui nommerait l'objet et l'échéance d'une demande lui dirait ce que
// la base lui ferme, et l'enverrait chercher un écran qu'il n'a pas. La relance part donc vers un accès qui porte la case, lue
// avec son adresse ; sans elle, 400, rien d'envoyé ni d'inscrit (l'écran ne propose pas un tel accès,
// src/lib/documentsEtDemandesVue.ts). La colonne `memberships.droit_dossier` n'existe qu'avec la migration
// `case_dossier_de_l_acces` (B6a, préparée, collée par le cabinet) : baissée, la constante ne lit
// que l'adresse, comme hier ; levée avant la migration, la lecture de l'accès lèverait (503). L'ordre : B6a collée, puis la
// constante levée et la fonction redéployée, AVANT B6c (`caseDossierRelanceHttp.test.ts` refuse
// `LECTURES_DU_CLIENT_RESSERREES` levé sur une constante baissée). Refusée dès la colonne en base, et non au seul lever de B6c :
// avant B6c, un accès sans « Dossier » est un accès dont le cabinet a décoché la case, ou celui d'un dirigeant dont la case
// n'a pas été cochée à la création (dit à l'écran) ; et un seul redéploiement suffit, B6c n'en demandant aucun.
const CASE_DOSSIER_EN_BASE = true
const TYPES_ADMIS: readonly string[] = [
  ...(RELANCES_EN_BASE ? ["facture", "devis", "relance_pieces", "relance_facture"] : ["facture", "devis", "relance_pieces"]),
  ...(RELANCES_DE_DEMANDES_EN_BASE ? ["relance_demande"] : []),
]
const TYPES_EN_MOTS = TYPES_ADMIS.slice(0, -1).map((t) => `'${t}'`).join(", ") + ` ou '${TYPES_ADMIS[TYPES_ADMIS.length - 1]}'`

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// LE PLAFOND D'UN ACCÈS CLIENT (conception de l'espace client, §3.5 et §10) : un compte client qui enverrait en masse
// le ferait sous le domaine du cabinet. Trente e-mails par dossier et par jour de Paris, comptés dans le journal AVANT
// l'envoi. Le journal nomme le compte qui a envoyé (`envoye_par`), pas s'il était client ou cabinet : TOUS les e-mails
// du dossier ce jour-là comptent, ceux du cabinet compris — le côté fermé. Le cabinet, lui, n'est pas plafonné. Le
// plafond se LIT, il ne se réserve pas : deux envois partis ensemble le lisent avant que l'un ou l'autre ne soit
// journalisé, et peuvent le dépasser d'autant (une réservation tout ou rien demanderait une fonction SQL).
// LA RELANCE D'UNE DEMANDE (B3BR-Q1 (A), décision du cabinet du 04/12/2026) : un geste du cabinet seul, mais vers l'adresse
// d'un client, d'un clic qui se répète ; elle entre dans ce plafond commun, comptée avec tout le journal du dossier du jour,
// et se refuse au cabinet sous les mêmes trente. Les autres envois du cabinet restent sans plafond.
const PLAFOND_CLIENT_PAR_JOUR = 30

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

// ── LES ENVOIS RÉSERVÉS EN BASE (MAIL-PLAFOND-Q1 (A), MAIL-ISSUE-Q1 (A) ; `envois_reserves_et_issue_inconnue`, en production, 321) ──
// LEVÉE avec le rangement de la migration dans l'export (son jumeau : src/lib/envoisReserves.ts, que envoisReserves.test.ts
// confronte) ; baissée, la fonction lit le plafond au journal, comme avant (l'état du retour, rebaissée et redéployée d'abord).
// Levée, chaque envoi se RÉSERVE avant Resend par `reserver_un_envoi` : la ligne du jour du dossier se verrouille, et deux envois
// lancés ensemble ne passent jamais tous deux au-delà du plafond — la lecture d'hier les laissait le dépasser. Le plafond de trente
// pour un accès client et pour la relance d'une demande, la réservation tenant lieu du compte que le bloc du plafond lit
// (`compteDeLaReservation`, sans le message de la base) ; aucun pour le reste du cabinet, compté comme hier dans le même compte, au
// mieux (un compteur qui ne répond pas ne retient pas son envoi). Un refus certain de Resend REND la réservation ; un envoi dont
// l'issue n'est pas connue la garde et s'écrit au journal, `issue_inconnue` vraie, sans identifiant de Resend : il compte, et le
// cabinet le retrouve (MAIL-ISSUE-Q1). edgeEnvoisReserves.test.ts joue la fonction, la constante baissée et levée.
const ENVOIS_RESERVES_EN_BASE = true

const ISSUE_DE_L_ENVOI_INCONNUE_NOTEE =
  "Resend n'a pas dit si l'e-mail est parti : l'issue de l'envoi n'est pas connue. Il est noté comme tel au journal des envois, " +
  "et compté dans le plafond du jour. Vérifier auprès du destinataire avant de le renvoyer, pour qu'il ne le reçoive pas deux fois."

type ReservationDeLEnvoi = { jour: string | null }

/** La réservation de l'envoi (plafond nul : comptée sans plafond), sous la forme du compte que le bloc du plafond lit : zéro
 *  quand elle est prise, le plafond quand il est atteint, une erreur (son code seul) quand le compteur ne répond pas. */
async function compteDeLaReservation(
  admin: ReturnType<typeof createClient>, dossierId: string, plafond: number | null, reservation: ReservationDeLEnvoi,
): Promise<{ count: number | null; error: { raison: string } | null }> {
  const { data, error } = await admin.rpc("reserver_un_envoi", { p_dossier: dossierId, p_plafond: plafond })
  if (error) {
    // Le code de l'erreur par la citation commune seule : un « code » qui n'a pas la forme d'un mot fermé (une phrase, une valeur)
    // ne se cite pas (relecture adverse du 25/12/2026 : il se recopiait tel quel, réponse et journal).
    const cite = citationDeLErreur(error)
    console.error(`[send-email] compteur des envois illisible (${cite})`)
    // Une raison écrite ici, qui ne cite que le code (`raison`, jamais `message` : l'appelant cite une erreur de la base par son code).
    return { count: null, error: { raison: `compteur des envois illisible, ${cite}` } }
  }
  if (typeof data !== "string") return { count: plafond, error: null }
  reservation.jour = data
  return { count: 0, error: null }
}

/** Le refus certain de Resend : la réservation se rend (rien n'est parti). Au mieux : un échec se journalise, le compte reste haut. */
async function rendreLEnvoi(admin: ReturnType<typeof createClient>, dossierId: string, reservation: ReservationDeLEnvoi): Promise<void> {
  if (reservation.jour === null) return
  const { error } = await admin.rpc("rendre_un_envoi", { p_dossier: dossierId, p_jour: reservation.jour })
  if (error) console.error(`[send-email] envoi refusé par Resend, réservation non rendue (${genreDeLErreur(error)})`)
}

/** L'envoi à l'issue inconnue, noté au journal sans identifiant de Resend ; sa réservation reste. Non noté, le message d'hier. */
async function issueInconnueNotee(admin: ReturnType<typeof createClient>, ligne: Record<string, unknown>): Promise<Response> {
  const { error } = await admin.from("emails_envoyes").insert({ ...ligne, resend_id: null, issue_inconnue: true })
  if (error) {
    console.error(`[send-email] envoi à l'issue inconnue NON noté au journal (${genreDeLErreur(error)})`)
    return json({ error: ISSUE_DE_L_ENVOI_INCONNUE }, 502)
  }
  return json({ error: ISSUE_DE_L_ENVOI_INCONNUE_NOTEE }, 502)
}
// ── FIN DES ENVOIS RÉSERVÉS EN BASE ──────────────────────────────────────────────────────────────────────────────────

// ── L'ADRESSE DE RÉPONSE DU DOSSIER (MAIL-REPONSE-Q1 (A) ; `adresse_de_reponse`, en production, 323) ──────────────────
// LEVÉE avec le rangement de la migration dans l'export (son jumeau : src/lib/adresseDeReponse.ts, que adresseDeReponse.test.ts
// confronte) ; baissée, l'adresse de réponse est celle du compte qui envoie, et la base n'est pas lue, comme avant (l'état du
// retour, rebaissée et redéployée d'abord). Levée, la facture, le devis et la relance d'une facture — les e-mails qui partent au
// client du praticien — portent pour adresse de réponse celle que les paramètres de facturation du dossier disent, lue en base
// par `adresse_de_reponse_du_dossier` (la version courante), sous la clé du service ; sans adresse, celle du compte qui envoie,
// comme hier. Une lecture qui échoue, ou une valeur qui n'a pas la forme que la base exige, ne laisse rien partir (503) :
// l'adresse personnelle d'un membre du cabinet ne se substitue pas en silence à celle que le dossier a choisie. La relance de
// pièces et celle d'une demande, qui partent au praticien, répondent toujours à qui les envoie. edgeAdresseDeReponse.test.ts joue
// la fonction, la constante baissée et levée.
const ADRESSE_DE_REPONSE_EN_BASE = true
// MAIL-REPONSE-Q2 (C) (la préparée 66, `adresse_de_reponse_confirmee`, PAS APPLIQUÉE ; son jumeau : src/lib/adresseDeReponseConfirmee.ts,
// que adresseDeReponseConfirmee.test.ts confronte) : une adresse posée par un client « Ventes » n'est que PROPOSÉE, et ne vaut que
// pour les e-mails que son compte envoie, tant que le cabinet ne l'a pas confirmée. BAISSÉE, l'adresse se lit comme hier par
// `adresse_de_reponse_du_dossier` — dont la migration change le sens : l'adresse EN VIGUEUR, une proposée n'y vaut plus pour
// personne. LEVÉE avec le rangement de la migration dans l'export, elle se lit par `adresse_de_reponse_de_l_envoi`, qui rend en
// plus au compte qui l'a posée l'adresse qu'il a proposée. edgeAdresseDeReponse.test.ts joue la constante baissée et levée.
const ADRESSE_DE_REPONSE_CONFIRMEE_EN_BASE = false
const TYPES_A_L_ADRESSE_DU_DOSSIER: readonly string[] = ["facture", "devis", "relance_facture"]
const FORME_DE_L_ADRESSE_DE_REPONSE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+([.][A-Za-z0-9-]+)*[.][A-Za-z]{2,}$/

async function adresseDeReponse(
  admin: ReturnType<typeof createClient>, dossierId: string, type: string, adresseDeLAppelant: string | null, expediteur: string,
): Promise<{ adresse: string | undefined } | { refus: Response }> {
  if (!ADRESSE_DE_REPONSE_EN_BASE || !TYPES_A_L_ADRESSE_DU_DOSSIER.includes(type)) return { adresse: adresseDeLAppelant ?? undefined }
  const { data, error } = ADRESSE_DE_REPONSE_CONFIRMEE_EN_BASE
    ? await admin.rpc("adresse_de_reponse_de_l_envoi", { p_dossier: dossierId, p_expediteur: expediteur })
    : await admin.rpc("adresse_de_reponse_du_dossier", { p_dossier: dossierId })
  if (error || (data !== null && (typeof data !== "string" || data.length > 254 || !FORME_DE_L_ADRESSE_DE_REPONSE.test(data)))) {
    console.error(`[send-email] adresse de réponse du dossier illisible (${error ? genreDeLErreur(error) : "forme"})`)
    return {
      refus: json({
        error: "L'adresse de réponse des e-mails de ce dossier, dans ses paramètres de facturation, n'a pas pu être lue : " +
          "l'e-mail n'est pas parti. Réessayer dans un instant.",
      }, 503),
    }
  }
  return { adresse: data ?? adresseDeLAppelant ?? undefined }
}
// ── FIN DE L'ADRESSE DE RÉPONSE DU DOSSIER ───────────────────────────────────────────────────────────────────────────

// Le jour CIVIL de Paris de l'instant `ms`, « AAAA-MM-JJ » : une facture est en retard le lendemain de son échéance, au
// calendrier de Paris, pas à celui d'UTC où tourne la fonction (entre minuit et 1 h ou 2 h, ils diffèrent d'un jour).
function jourCivilDeParis(ms: number): string {
  const parties = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(ms))
  const partie = (type: string) => parties.find((p) => p.type === type)?.value ?? ""
  return `${partie("year")}-${partie("month")}-${partie("day")}`
}

interface FactureRow {
  id: string; numero: string | null; date_emission: string; date_echeance: string | null
  tiers_nom: string; montant_ht: number; montant_tva: number; montant_ttc: number
  mentions_legales: string | null; emetteur_nom: string | null; type: "facture" | "avoir"
  facture_origine_id: string | null; mentions_figees: boolean; denomination_imprimee: string | null
}

// LE NOM DE L'ÉMETTEUR QUE L'E-MAIL D'UNE FACTURE DIT (FACT-Q2 (B), réponse du cabinet du 27/11/2026) : son objet, sa signature et
// son expéditeur nommaient l'`emetteur_nom` de la facture — le nom interne du dossier, recopié à l'émission —, quand la facture
// figée imprime la dénomination qu'elle a figée à sa validation (`ceQueLaFactureImprime`). Ils disent désormais ce que la
// facture imprime, par le bloc qui suit, copié de src/lib/nomDeLEmetteur.ts au caractère près (nomDeLEmetteurCopie.test.ts) ;
// une facture d'avant garde son `emetteur_nom`. Le drapeau `mentions_figees` (NOT NULL en base) qui n'est pas un booléen est
// ILLISIBLE, jamais « d'avant » : rien ne part (503) plutôt qu'un e-mail sous un autre nom que celui de la facture. Le devis
// n'en a pas besoin : `enregistrer_devis` pose déjà la dénomination du dossier dans son `emetteur_nom` à l'émission.
// ── DÉBUT COPIE nomDeLEmetteur ───────────────────────────────────────────────────────────────────────────────────────
/** Ce qu'une facture lue porte de son émetteur : le drapeau des mentions figées, la dénomination figée, le nom recopié. */
export interface EmetteurDeLaFacture {
  mentions_figees?: boolean | null
  denomination_imprimee?: string | null
  emetteur_nom: string | null
}

/** Le nom que la facture imprime pour son émetteur : la dénomination figée d'une facture figée, sinon `emetteur_nom`. */
export function nomDeLEmetteur(f: EmetteurDeLaFacture): string | null {
  const denomination = f.denomination_imprimee
  if (f.mentions_figees === true && typeof denomination === 'string' && denomination.trim() !== '') return denomination
  return f.emetteur_nom
}
// ── FIN COPIE nomDeLEmetteur ─────────────────────────────────────────────────────────────────────────────────────────

/** Le refus d'une facture dont le drapeau des mentions figées ne se lit pas ; nul quand il se lit. */
function drapeauDesMentionsIllisible(f: { mentions_figees?: unknown }): string | null {
  return typeof f.mentions_figees === "boolean"
    ? null
    : "Le nom que la facture imprime pour son émetteur n'a pas pu être lu : l'e-mail n'a pas été envoyé. Réessayer dans un instant."
}
// Une ligne d'une facture ou d'un devis telle que l'e-mail la lit ; la remise et son motif, sur une facture seulement, et
// seulement sous REMISES_DES_LIGNES_EN_BASE (absents, aucune remise : la ligne d'hier).
interface LigneRow {
  designation: string; quantite: number; prix_unitaire_ht: number; taux_tva: number
  remise_centimes?: number | null; remise_motif?: string | null
}

// L'ACOMPTE D'UN DEVIS (P5b4c) : l'e-mail d'une facture d'acompte dit « Facture d'acompte F… », et celui de l'avoir d'un
// acompte, qu'il crédite une facture d'acompte. La marque vit dans une colonne que la migration `acomptes_des_devis` pose,
// en production : la constante est levée, et la fonction la lit. Baissée, elle ne la nommerait dans aucune lecture,
// passerait SANS_ACOMPTE_EMAIL, et l'e-mail serait celui d'avant la migration au caractère près, que le harnais rejoue
// encore (`acomptesBaisses`, src/test/fonctionsEdge.ts). Cette constante suit `ACOMPTES_PREVUS` (src/lib/devis.ts) :
// `copiesFacturation.test.ts` les lie, comme dans superpdp-emit et plateforme-agreee.
const ACOMPTES_EN_BASE = true

// LA REMISE D'UNE LIGNE (RL5 bis, MANQ2-Q3 (A)) : son montant et son motif vivent dans deux colonnes de `facture_lignes` que
// la migration PRÉPARÉE n° 42 (`remises_des_lignes`) pose, pas encore appliquée : la constante est baissée, et aucune lecture
// des lignes ne les nomme — l'e-mail d'une facture et le reste dû d'une relance lisent alors chaque ligne sans remise, au
// caractère près ceux d'aujourd'hui. Levée avec `REMISES_DES_LIGNES_PREVUES` (src/lib/remiseParLigne.ts), comme dans
// superpdp-emit et plateforme-agreee (`copiesFacturation.test.ts` les lie) : la 42 collée le 10/12/2026 (311), levée ; la
// fonction se redéploie avec elle, et le HT de chaque ligne de l'e-mail comme le reste dû se comptent nets de la remise, par le bloc
// remiseParLigne — le calcul de la base (`centimes_ligne_remisee`), jamais un autre.
const REMISES_DES_LIGNES_EN_BASE = true
const COLONNES_DES_LIGNES = "designation, quantite, prix_unitaire_ht, taux_tva"
  + (REMISES_DES_LIGNES_EN_BASE ? ", remise_centimes, remise_motif" : "")
const COLONNES_DU_RESTE_DU = "quantite, prix_unitaire_ht, taux_tva"
  + (REMISES_DES_LIGNES_EN_BASE ? ", remise_centimes" : "")

interface AcompteDeLEmail {
  // La facture est une facture d'acompte.
  acompte: boolean
  // L'avoir crédite cette facture d'acompte ; nul hors de ce cas.
  origine: { numero: string } | null
}

/** Ni acompte ni avoir d'un acompte : ce que passe la fonction tant qu'elle ne lit pas la marque. */
const SANS_ACOMPTE_EMAIL: AcompteDeLEmail = Object.freeze({ acompte: false, origine: null })

// La marque d'acompte de la facture et, pour un avoir, celle de la facture qu'il corrige, relues par l'identifiant ET le
// dossier. Une lecture en erreur, une ligne non rendue ou une marque qui n'est pas un booléen sont ILLISIBLES, jamais un
// « non » : l'e-mail ne part pas (503) plutôt que de dire « Facture » d'une facture d'acompte — un e-mail parti ne se
// rattrape pas.
async function acompteDeLEmail(
  admin: ReturnType<typeof createClient>,
  dossierId: string,
  factureId: string,
): Promise<AcompteDeLEmail | { erreur: string }> {
  if (!ACOMPTES_EN_BASE) return SANS_ACOMPTE_EMAIL
  const { data: marque, error: erreurMarque } = await admin.from("factures_emises")
    .select("type, acompte, facture_origine_id").eq("id", factureId).eq("dossier_id", dossierId).maybeSingle()
  if (erreurMarque || !marque || typeof marque.acompte !== "boolean") {
    return { erreur: `La marque d'acompte de la facture n'a pas pu être lue${erreurMarque ? ` (${citationDeLErreur(erreurMarque)})` : ""}. L'e-mail n'a pas été envoyé. Réessayer dans un instant.` }
  }
  if (marque.type !== "avoir") return { acompte: marque.acompte, origine: null }
  if (marque.acompte) {
    return { erreur: "Un avoir n'est jamais une facture d'acompte : sa marque contredit son type. L'e-mail n'a pas été envoyé." }
  }
  if (typeof marque.facture_origine_id !== "string") return SANS_ACOMPTE_EMAIL
  const { data: origine, error: erreurOrigine } = await admin.from("factures_emises")
    .select("numero, acompte").eq("id", marque.facture_origine_id).eq("dossier_id", dossierId).maybeSingle()
  if (erreurOrigine || !origine || typeof origine.acompte !== "boolean" || (origine.acompte && typeof origine.numero !== "string")) {
    return { erreur: `La marque d'acompte de la facture que l'avoir corrige n'a pas pu être lue${erreurOrigine ? ` (${citationDeLErreur(erreurOrigine)})` : ""}. L'e-mail n'a pas été envoyé. Réessayer dans un instant.` }
  }
  return { acompte: false, origine: origine.acompte ? { numero: origine.numero as string } : null }
}

// LA FACTURE QU'UN AVOIR CORRIGE (FACT-Q3 (B), réponse du cabinet du 27/11/2026) : l'e-mail de TOUT avoir la cite par son
// numéro — l'objet « Avoir A… sur la facture F… », le corps « qui crédite la facture F… » —, comme celui de l'avoir d'un
// acompte la citait seul (« sur la facture d'acompte F… »). Le numéro est relu ici, par l'identifiant que l'avoir porte
// (`facture_origine_id`, lu en base, jamais un texte de l'appelant) ET le dossier de la requête ; la marque d'acompte avec
// lui, par la lecture gardée de l'acompte (`acompteDeLEmail`), seule à nommer ses colonnes. Une lecture en erreur, une facture
// non rendue, un numéro qui ne se lit pas sont ILLISIBLES : rien ne part (503). Un avoir qui ne cite aucune facture (la base
// le permet d'un avoir d'avant) n'en nomme pas.
interface OrigineDeLAvoir {
  numero: string
}

async function origineDeLAvoir(
  admin: ReturnType<typeof createClient>,
  dossierId: string,
  facture: Pick<FactureRow, "type" | "facture_origine_id">,
): Promise<{ origine: OrigineDeLAvoir | null } | { erreur: string }> {
  if (facture.type !== "avoir" || typeof facture.facture_origine_id !== "string") return { origine: null }
  const { data: origine, error: erreurOrigine } = await admin.from("factures_emises")
    .select("numero").eq("id", facture.facture_origine_id).eq("dossier_id", dossierId).maybeSingle()
  const lue = origine as { numero?: unknown } | null
  if (erreurOrigine || !lue || typeof lue.numero !== "string" || lue.numero.trim() === "") {
    return { erreur: `L'e-mail d'un avoir cite la facture qu'il corrige, et la facture que l'avoir corrige n'a pas pu être lue${erreurOrigine ? ` (${citationDeLErreur(erreurOrigine)})` : ""}. L'e-mail n'a pas été envoyé. Réessayer dans un instant.` }
  }
  return { origine: { numero: lue.numero } }
}

// LA FACTURE ÉLECTRONIQUE TRANSMISE, DITE DANS L'E-MAIL (FE-023 ; DGFiP, FAQ de la facturation électronique, version du
// 01/09/2026, § 3.1 : un PDF ou un courriel n'est pas une facture électronique, qui porte des données structurées et
// transite par une plateforme agréée). Quand une plateforme a reçu la facture — une transmission de
// l'application « déposée » (la plateforme de l'émetteur l'a acceptée, statut 200, CGI ann. IV art. 41 septies G) ou
// « acceptée » —, l'acheteur reçoit deux fois la même facture : l'e-mail dit alors que c'est la facture électronique qui
// fait foi, et que lui n'en reprend le détail que pour information. Une transmission en cours (`envoi`), échouée ou
// rejetée n'a rien fait recevoir qui vaille facture : l'e-mail d'hier, à l'octet. La lecture par l'identifiant ET le
// dossier, sous la clé du service, après le contrôle de l'appelant ; en erreur, rien ne part (503) — l'acheteur pourrait
// tenir le message pour la facture.
const ETATS_D_UNE_FACTURE_RECUE = ["depose", "accepte"]

async function factureRecueParUnePlateforme(
  admin: ReturnType<typeof createClient>,
  dossierId: string,
  factureId: string,
): Promise<{ recue: boolean } | { erreur: string }> {
  const { data, error } = await admin.from("transmissions_factures")
    .select("id").eq("facture_id", factureId).eq("dossier_id", dossierId).in("etat", ETATS_D_UNE_FACTURE_RECUE).limit(1)
  if (error || !Array.isArray(data)) {
    return { erreur: `Les transmissions de la facture à une plateforme agréée n'ont pas pu être lues${error ? ` (${citationDeLErreur(error)})` : ""}. L'e-mail n'a pas été envoyé : il ne dirait pas si la facture électronique fait foi. Réessayer dans un instant.` }
  }
  return { recue: data.length > 0 }
}

// Les colonnes d'un devis que l'e-mail montre, et elles seules (la lecture ne nomme qu'elles) : ni `notes`, ni
// `tiers_email`, ni `reponse`. `lignes` est un `jsonb`, de la forme d'une ligne de facture : sa forme se vérifie avant
// l'envoi (`lignesDuDevis`).
interface DevisRow {
  id: string; numero: string | null; statut: string; date_emission: string; date_validite: string
  objet: string | null; lignes: unknown; montant_ht: number; montant_tva: number; montant_ttc: number
  conditions: string | null; mentions_legales: string | null; emetteur_nom: string | null
}

function formaterMontant(n: number): string {
  return n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €"
}

// ── DÉBUT COPIE montantsFacture ──────────────────────────────────────────────────────────────────────────────────────
// Ce bloc est recopié AU CARACTÈRE PRÈS dans les Edge Functions qui transmettent une facture (superpdp-emit,
// plateforme-agreee) et dans celle qui l'envoie par e-mail (send-email) : elles sont auto-portées, et le générateur de la
// facture électronique, que les deux premières recopient aussi, en dépend. `copiesFacturation.test.ts` compare chaque
// copie à celui-ci et l'exécute seule.

export interface LigneCalculee {
  montant_ht: number
  montant_tva: number
  montant_ttc: number
}

// LE CALCUL SE FAIT SUR LES DÉCIMAUX QUE LA BASE REÇOIT, EN ENTIERS. Une quantité, un prix et un taux partent en JSON,
// qui écrit d'un nombre son écriture décimale la plus courte (celle de `String`), et la base la garde EXACTEMENT, dans une
// colonne `numeric`. Le nombre binaire que tient le navigateur n'est pas ce décimal : 32,05 y vaut 32,04999999999999716…,
// si bien que 0,5 × 32,05 × 100 y faisait 1 602,4999… et que l'arrondi rendait 16,02 € d'une ligne de 16,025 €, quand le
// demi éloigné de zéro en fait 16,03 € (de même 0,5 × 2,01 et 1,5 × 0,15). La base refait ce calcul pour plafonner les
// encaissements (`centimes_ligne_facture`), en `numeric` depuis la correction de la facture (31/10/2026) : les deux côtés
// arrondissent le même décimal. Un nombre se lit donc comme un entier et une puissance de dix — « 32.05 », 3205 × 10⁻² ;
// « 1.5e-7 », 15 × 10⁻⁸ —, et le calcul se fait en entiers (BigInt), sans perte.
function enDecimal(x: number): [bigint, number] {
  const [mantisse, exposant = '0'] = String(x).split('e')
  const [entiere, fraction = ''] = mantisse.split('.')
  return [BigInt(entiere + fraction), Number(exposant) - fraction.length]
}

// `entier` × 10^`puissance`, à l'unité, le demi ÉLOIGNÉ DE ZÉRO dans les deux sens : la règle de `round` sur un `numeric`.
// Une ligne d'avoir à −0,125 € vaut −0,13 €, comme la même ligne d'une facture vaut 0,13 € : l'avoir, relu dans son sens
// par le générateur de la facture électronique (un avoir de la norme porte des montants positifs), retrouve les montants
// qu'on a enregistrés.
function aLUnite(entier: bigint, puissance: number): bigint {
  if (puissance >= 0) return entier * 10n ** BigInt(puissance)
  const diviseur = 10n ** BigInt(-puissance)
  const quotient = entier / diviseur
  const reste = entier % diviseur
  return 2n * (reste < 0n ? -reste : reste) >= diviseur ? quotient + (entier < 0n ? -1n : 1n) : quotient
}

// Chaque ligne est arrondie avant d'être sommée (comme le ferait n'importe quel logiciel de facturation), plutôt que de
// sommer des valeurs brutes puis d'arrondir le total : les deux méthodes peuvent différer d'un centime. Le HT au centime,
// puis la TVA sur ce HT, au centime ; le TTC, leur somme. Une valeur qui n'est pas un nombre fini ne fait pas un montant.
export function calculerLigne(quantite: number, prixUnitaireHt: number, tauxTva: number): LigneCalculee {
  if (!Number.isFinite(quantite) || !Number.isFinite(prixUnitaireHt) || !Number.isFinite(tauxTva)) {
    return { montant_ht: Number.NaN, montant_tva: Number.NaN, montant_ttc: Number.NaN }
  }
  const [q, puissanceQ] = enDecimal(quantite)
  const [p, puissanceP] = enDecimal(prixUnitaireHt)
  const [t, puissanceT] = enDecimal(tauxTva)
  const ht = aLUnite(q * p, puissanceQ + puissanceP + 2)
  const tva = aLUnite(ht * t, puissanceT - 2)
  return { montant_ht: Number(ht) / 100, montant_tva: Number(tva) / 100, montant_ttc: Number(ht + tva) / 100 }
}
// ── FIN COPIE montantsFacture ────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT COPIE remiseParLigne ───────────────────────────────────────────────────────────────────────────────────────
// Ce bloc est recopié AU CARACTÈRE PRÈS dans les Edge Functions qui transmettent une facture (superpdp-emit,
// plateforme-agreee), après celui de montantsFacture.ts dont il appelle `calculerLigne` : le générateur de la facture
// électronique (factureCii.ts) y prend le net d'une ligne remisée (BT-131) et sa TVA, le calcul même de la base
// (`centimes_ligne_remisee`), jamais un autre (RL4). `copiesFacturation.test.ts` compare chaque copie à celui-ci et l'exécute.

/** Le HT et la TVA d'une ligne, en centimes entiers. */
export interface CentimesDeLigne {
  ht: number
  tva: number
}

// Un zéro négatif (le sens d'un avoir appliqué à zéro) se rend comme zéro.
const sansZeroNegatif = (x: number): number => (x === 0 ? 0 : x)

// La TVA d'un HT en centimes, sur le décimal exact : `calculerLigne` d'une quantité égale au HT en euros, au prix d'un euro, rend
// `round(HT × taux × 0,01)` — le calcul même de la base, le demi éloigné de zéro. `String` écrit un nombre de centimes divisé
// par cent sous son décimal exact à deux chiffres (« 16.03 ») : `calculerLigne` le lit tel quel, en entiers.
function tvaDuHt(htCentimes: number, tauxTva: number): number {
  return Math.round(calculerLigne(htCentimes / 100, 1, tauxTva).montant_tva * 100)
}

/**
 * Le HT et la TVA d'une ligne, en centimes, dans le SENS DU DOCUMENT, nets de sa remise : la jumelle de `centimes_ligne_remisee`.
 * Sans remise (nulle), ceux de `centimes_ligne_facture` — le calcul d'hier, au centime près. Une valeur qui n'est pas un nombre
 * fini, ou une remise qui n'est pas un entier sûr, ne fait pas un montant.
 */
export function centimesDeLaLigneRemisee(
  quantite: number,
  prixUnitaireHt: number,
  tauxTva: number,
  avoir: boolean,
  remiseCentimes: number | null,
): CentimesDeLigne {
  const c = calculerLigne(quantite, prixUnitaireHt, tauxTva)
  if (Number.isNaN(c.montant_ht) || (remiseCentimes !== null && !Number.isSafeInteger(remiseCentimes))) {
    return { ht: Number.NaN, tva: Number.NaN }
  }
  const sens = avoir ? -1 : 1
  // Le brut dans le sens du document : l'arrondi éloigne le demi de zéro dans les deux sens, l'opposé d'un montant arrondi est
  // l'arrondi de l'opposé (la règle de `centimes_ligne_facture`, qui retourne la quantité d'un avoir avant d'arrondir).
  const brut = sens * Math.round(c.montant_ht * 100)
  if (remiseCentimes === null) {
    return { ht: sansZeroNegatif(brut), tva: sansZeroNegatif(sens * Math.round(c.montant_tva * 100)) }
  }
  const net = brut - remiseCentimes
  return { ht: sansZeroNegatif(net), tva: sansZeroNegatif(tvaDuHt(net, tauxTva)) }
}
// ── FIN COPIE remiseParLigne ─────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT COPIE resteDuDeLaFacture ───────────────────────────────────────────────────────────────────────────────────
// Ce bloc est recopié AU CARACTÈRE PRÈS dans send-email, qui relit le reste dû avant de relancer (C5-Q4, « oui » du
// cabinet du 08/11/2026) : une facture soldée ne se relance pas, et l'e-mail dit ce qu'il en reste dû. Il lit
// `centimesDeLaLigneRemisee`, du bloc remiseParLigne (qui lit lui-même `calculerLigne`, du bloc montantsFacture), que
// send-email recopie aussi. resteDuDeLaFactureCopie.test.ts compare la copie à celui-ci, l'exécute seule avec ces deux
// blocs-là, et confronte les deux au calcul de l'onglet Factures (`resteAEncaisser`, moins `dejaCredite`), sur une
// batterie dont des lignes portent une remise (RL5 bis, 09/12/2026).
/** Une ligne de la facture, telle que la base la garde ; sa remise, quand la lecture l'a rendue (nulle ou absente : aucune). */
export interface LigneDuReste {
  quantite: number
  prix_unitaire_ht: number
  taux_tva: number
  remise_centimes?: number | null
}

/** Un encaissement du registre de la facture : les contre-passations y sont, en négatif. */
export interface EncaissementDuReste {
  montant: number
  retire_le: string | null
}

/** Un avoir validé qui cite la facture : son TTC est stocké négatif. */
export interface AvoirDuReste {
  montant_ttc: number
}

export interface ResteDuDeLaFacture {
  ttcCentimes: number
  resteCentimes: number
}

/**
 * Le TTC d'une facture et ce qu'il en reste dû — ni encaissé ni crédité par un avoir —, en centimes entiers : le TTC de
 * chaque ligne au centime (le HT net de sa remise, puis la TVA sur ce net — le calcul de la base, `centimes_ligne_remisee` ;
 * sans remise, celui d'hier), moins les encaissements non retirés, NETS des contre-passations,
 * moins ce que les avoirs ont crédité. Null si une valeur n'est pas un nombre fini : rien ne s'en affirme.
 */
export function resteDuDeLaFacture(
  lignes: readonly LigneDuReste[],
  encaissements: readonly EncaissementDuReste[],
  avoirs: readonly AvoirDuReste[],
): ResteDuDeLaFacture | null {
  let ttcCentimes = 0
  for (const l of lignes) {
    // Une facture relancée n'est jamais un avoir : le sens du document est celui qu'elle enregistre.
    const c = centimesDeLaLigneRemisee(l.quantite, l.prix_unitaire_ht, l.taux_tva, false, l.remise_centimes ?? null)
    if (!Number.isFinite(c.ht) || !Number.isFinite(c.tva)) return null
    ttcCentimes += c.ht + c.tva
  }
  let encaisseCentimes = 0
  for (const e of encaissements) {
    if (e.retire_le != null) continue
    if (!Number.isFinite(e.montant)) return null
    encaisseCentimes += Math.round(e.montant * 100)
  }
  let crediteCentimes = 0
  for (const a of avoirs) {
    if (!Number.isFinite(a.montant_ttc)) return null
    crediteCentimes += Math.round(-a.montant_ttc * 100)
  }
  return { ttcCentimes, resteCentimes: ttcCentimes - encaisseCentimes - crediteCentimes }
}
// ── FIN COPIE resteDuDeLaFacture ─────────────────────────────────────────────────────────────────────────────────────

// `date_emission` et `date_echeance` sont des colonnes `date` de Postgres : une date CIVILE, qui n'a
// pas d'heure, donc pas de fuseau — son libellé est ce qu'il faut lire. Passer par `new Date(d)`
// l'interpréterait comme minuit UTC puis la replacerait dans le fuseau du runtime : juste tant que
// ce runtime est en UTC, et faux d'un jour le jour où il ne l'est plus, sur les dates d'une facture
// envoyée au client. Rien ne le dirait — l'e-mail est parti.
// Même correctif que `formatDate` dans src/lib/format.ts, où le défaut, lui, était VISIBLE : aux
// Antilles, en Guyane et en Polynésie, une pièce du 1er janvier s'affichait au 31 décembre.
function formaterDate(d: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(d)
    ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
    : new Date(d).toLocaleDateString("fr-FR")
}
// Échappement minimal — designation/tiers_nom/message viennent d'une saisie du cabinet, pas d'un
// tiers non authentifié, mais un e-mail HTML reste un contexte où un "<" mal placé casse le rendu.
function echapper(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

// Les colonnes d'une facture que la relance lit, et elles seules : ni l'adresse de son client, ni ses mentions ; le
// montant est son TTC, tel que la facture le porte. Ses lignes ne se lisent que pour leurs montants, avec ses
// encaissements et ses avoirs (`lireLeResteDu`) : le reste dû que l'e-mail dit, et qui refuse une facture soldée.
interface FactureRelancee {
  id: string; numero: string | null; statut: string; type: string; date_echeance: string | null
  montant_ttc: number | null; emetteur_nom: string | null; mentions_figees: boolean; denomination_imprimee: string | null
}

// Ce qui retient la relance, dit avant tout envoi : une facture validée — ni un brouillon ni un avoir —, qui porte son
// numéro et son montant, et dont l'échéance est PASSÉE au jour de Paris (le lendemain de l'échéance est le premier jour
// de retard, C. com., art. L441-10, II). Qu'il en reste dû, la fonction le relit ensuite (`refusDuResteDu`, C5-Q4).
function refusDeLaRelance(f: FactureRelancee, aujourdHui: string): { statut: number; message: string } | null {
  if (f.statut !== "validee" || f.type !== "facture") {
    return { statut: 400, message: "Seule une facture validée se relance — jamais un brouillon ni un avoir." }
  }
  if (typeof f.numero !== "string" || f.numero.trim() === "" || typeof f.montant_ttc !== "number" || !Number.isFinite(f.montant_ttc)) {
    return { statut: 500, message: "Cette facture validée ne porte pas son numéro ou son montant : la relance n'est pas partie." }
  }
  if (f.date_echeance == null) {
    return { statut: 400, message: "Cette facture ne porte pas d'échéance : elle n'est jamais en retard, et ne se relance pas." }
  }
  if (f.date_echeance >= aujourdHui) {
    return { statut: 400, message: `Cette facture n'est pas encore en retard (échéance le ${formaterDate(f.date_echeance)}) : elle ne se relance pas.` }
  }
  return null
}

// La relance ne lit le registre qu'en entier : au-delà de cette borne, une lecture rendrait une partie des lignes sans le
// dire (le plafond de PostgREST), et le reste dû serait faux. Le compte exact le vérifie ; une liste plus longue refuse.
const BORNE_DU_RESTE_DU = 1000

// Le reste dû de la facture relancée (C5-Q4) : ses lignes, ses encaissements (contre-passations comprises) et les avoirs
// VALIDÉS qui la citent — la somme que fait la base (`enregistrer_encaissement`) —, lus par le client admin, bornés à la
// facture et au dossier de la requête, chacun EN ENTIER. Une lecture en erreur n'est pas une facture soldée : 503, comme
// la lecture de la facture ; une lecture partielle, 500 ; le calcul est le bloc resteDuDeLaFacture, celui de l'écran.
async function lireLeResteDu(
  admin: ReturnType<typeof createClient>, dossierId: string, f: FactureRelancee & { montant_ttc: number },
): Promise<{ reste: ResteDuDeLaFacture } | { statut: number; message: string }> {
  const fin = BORNE_DU_RESTE_DU - 1
  const [lignes, encaissements, avoirs] = await Promise.all([
    admin.from("facture_lignes").select(COLONNES_DU_RESTE_DU, { count: "exact" })
      .eq("facture_id", f.id).order("id").range(0, fin),
    admin.from("encaissements_factures").select("montant, retire_le", { count: "exact" })
      .eq("dossier_id", dossierId).eq("facture_id", f.id).order("id").range(0, fin),
    admin.from("factures_emises").select("montant_ttc", { count: "exact" })
      .eq("dossier_id", dossierId).eq("facture_origine_id", f.id).eq("type", "avoir").eq("statut", "validee")
      .order("id").range(0, fin),
  ])
  const lectures = [
    ["Les lignes de la facture", lignes], ["Les encaissements de la facture", encaissements],
    ["Les avoirs de la facture", avoirs],
  ] as const
  for (const [quoi, lu] of lectures) {
    if (lu.error) {
      return { statut: 503, message: `${quoi} n'ont pas pu être lus (${citationDeLErreur(lu.error)}) : son reste dû ne se juge pas, et la relance n'est pas partie. Réessayer dans un instant.` }
    }
  }
  for (const [quoi, lu] of lectures) {
    if (!Array.isArray(lu.data) || lu.count !== lu.data.length) {
      return { statut: 500, message: `${quoi} ne se lisent pas en entier : son reste dû ne se juge pas, et la relance n'est pas partie.` }
    }
  }
  const reste = resteDuDeLaFacture(
    lignes.data as LigneDuReste[], encaissements.data as EncaissementDuReste[], avoirs.data as AvoirDuReste[],
  )
  if (reste === null || reste.ttcCentimes !== Math.round(f.montant_ttc * 100)) {
    return { statut: 500, message: "Le total de cette facture ne se retrouve pas dans ses lignes : la relance n'est pas partie." }
  }
  return { reste }
}

// Une facture soldée — encaissée, ou créditée par ses avoirs — ne se relance pas : 400, comme les autres états de la
// facture qui retiennent la relance (`refusDeLaRelance`).
function refusDuResteDu(reste: ResteDuDeLaFacture): { statut: number; message: string } | null {
  if (reste.resteCentimes <= 0) {
    return { statut: 400, message: "Il ne reste rien à régler sur cette facture — encaissée, ou créditée par un avoir : elle ne se relance pas." }
  }
  return null
}

function construireEmailRelanceFacture(
  f: FactureRelancee & { numero: string; montant_ttc: number; date_echeance: string }, reste: ResteDuDeLaFacture,
  messagePerso: string | null,
): { objet: string; html: string } {
  // Le nom que la facture relancée imprime (FACT-Q2) : sa dénomination figée, sinon son `emetteur_nom`.
  const emetteur = nomDeLEmetteur(f) ?? "Le cabinet"
  // Le reste dû ET le total : une facture payée en partie se relance pour ce qu'il en manque, et le client retrouve sa
  // facture à son total.
  const html = `
    <div style="font-family:sans-serif;color:#222;max-width:560px;">
      <p>Bonjour,</p>
      ${messagePerso ? `<p>${echapper(messagePerso)}</p>` : ""}
      <p>Sauf erreur de notre part, la facture <strong>${echapper(f.numero)}</strong>, d'un montant total de <strong>${formaterMontant(f.montant_ttc)}</strong> TTC, arrivée à échéance le ${formaterDate(f.date_echeance)}, n'a pas encore été entièrement réglée : il en reste <strong>${formaterMontant(reste.resteCentimes / 100)}</strong> à régler.</p>
      <p>Si le règlement est déjà parti, merci de ne pas tenir compte de ce message.</p>
      <p style="margin-top:24px;">Cordialement,<br>${echapper(emetteur)}</p>
    </div>`
  return { objet: `Relance — facture ${f.numero} — ${emetteur}`, html }
}

// Le HT net d'une ligne remisée, en euros, dans le sens que la facture enregistre (celui de son en-tête : négatif pour un
// avoir) : le net du bloc `remiseParLigne`, dans le sens du document, retourné pour un avoir ; un net nul se dit zéro.
function htNetDeLaLigne(l: LigneRow, avoir: boolean, remise: number): number {
  const net = centimesDeLaLigneRemisee(l.quantite, l.prix_unitaire_ht, l.taux_tva, avoir, remise).ht
  return net === 0 ? 0 : (avoir ? -net : net) / 100
}

function construireEmailFacture(
  facture: FactureRow, lignes: LigneRow[], messagePerso: string | null, acompte: AcompteDeLEmail, origine: OrigineDeLAvoir | null,
  recue: boolean,
): { objet: string; html: string } {
  // Le nom que la facture imprime (FACT-Q2) : sa dénomination figée, sinon son `emetteur_nom`.
  const emetteur = nomDeLEmetteur(facture) ?? "Le cabinet"
  const typeLabel = facture.type === "avoir" ? "Avoir" : "Facture"
  // L'acompte d'un devis : « Facture d'acompte ». Un avoir nomme la facture qu'il corrige (FACT-Q3), « d'acompte » quand la
  // lecture gardée de l'acompte l'a dit. Une facture sans acompte : l'e-mail d'hier.
  const dAcompte = typeLabel === "Facture" && acompte.acompte ? " d'acompte" : ""
  const corrigee = typeLabel === "Avoir" && origine ? `la facture${acompte.origine ? " d'acompte" : ""}` : null
  const surLAcompte = corrigee !== null && origine ? ` sur ${corrigee} ${origine.numero}` : ""
  const credite = corrigee !== null && origine ? `, qui crédite ${corrigee} <strong>${echapper(origine.numero)}</strong>` : ""
  const lignesHtml = lignes.map((l) => {
    // Le HT de la ligne tel que la facture le porte (le bloc `montantsFacture`, le calcul de l'application et de la base) :
    // calculé ici à part, en virgule flottante et le demi vers +∞, l'e-mail disait d'une ligne de 16,025 € qu'elle en
    // valait 16,02, et d'une ligne d'avoir à −0,125 € qu'elle en valait −0,12 : un centime d'écart avec la facture qu'il
    // détaille. Une ligne qui porte sa remise (RL5 bis) : son HT NET, dans le sens que la facture enregistre (négatif pour
    // un avoir), par le bloc `remiseParLigne`, et sous sa désignation la remise et son motif, comme l'aperçu les imprime
    // (RL-Q5 (A)). Sans remise — toujours, tant que REMISES_DES_LIGNES_EN_BASE est baissée —, la ligne d'hier.
    const remise = l.remise_centimes ?? null
    const ht = remise === null ? calculerLigne(l.quantite, l.prix_unitaire_ht, l.taux_tva).montant_ht : htNetDeLaLigne(l, facture.type === "avoir", remise)
    const sousLaLigne = remise === null ? "" : `<div style="font-size:0.85em;color:#666;">Remise (${echapper(l.remise_motif ?? "")}) : −&nbsp;${formaterMontant(remise / 100)}</div>`
    return `<tr><td style="padding:4px 8px;border-bottom:1px solid #eee;">${echapper(l.designation)}${sousLaLigne}</td><td style="padding:4px 8px;border-bottom:1px solid #eee;text-align:right;">${l.quantite}</td><td style="padding:4px 8px;border-bottom:1px solid #eee;text-align:right;">${formaterMontant(ht)}</td></tr>`
  }).join("")
  const html = `
    <div style="font-family:sans-serif;color:#222;max-width:560px;">
      <p>Bonjour,</p>
      ${messagePerso ? `<p>${echapper(messagePerso)}</p>` : ""}
      <p>Veuillez trouver ci-dessous le détail de ${typeLabel === "Avoir" ? "l'avoir" : `la facture${dAcompte}`} <strong>${echapper(facture.numero ?? "")}</strong>, émis${typeLabel === "Avoir" ? "" : "e"} le ${formaterDate(facture.date_emission)}${facture.date_echeance ? ` (échéance le ${formaterDate(facture.date_echeance)})` : ""}${credite}.</p>
      <table style="width:100%;border-collapse:collapse;margin:16px 0;">
        <thead><tr><th style="text-align:left;padding:4px 8px;border-bottom:2px solid #ccc;">Désignation</th><th style="text-align:right;padding:4px 8px;border-bottom:2px solid #ccc;">Qté</th><th style="text-align:right;padding:4px 8px;border-bottom:2px solid #ccc;">Montant HT</th></tr></thead>
        <tbody>${lignesHtml}</tbody>
      </table>
      <p style="text-align:right;margin:4px 0;">Total HT : ${formaterMontant(facture.montant_ht)}</p>
      <p style="text-align:right;margin:4px 0;">Total TVA : ${formaterMontant(facture.montant_tva)}</p>
      <p style="text-align:right;margin:4px 0;font-weight:bold;">Total TTC : ${formaterMontant(facture.montant_ttc)}</p>
      ${facture.mentions_legales ? `<p style="font-size:0.8em;color:#666;white-space:pre-line;">${echapper(facture.mentions_legales)}</p>` : ""}${recue ? `
      <p>${typeLabel === "Avoir" ? "L'avoir électronique, qui seul fait foi, est transmis" : "La facture électronique, qui seule fait foi, est transmise"} par la plateforme agréée de facturation électronique : ce message n'en reprend le détail que pour information.</p>` : ""}
      <p style="margin-top:24px;">Cordialement,<br>${echapper(emetteur)}</p>
    </div>`
  return { objet: `${typeLabel}${dAcompte} ${facture.numero ?? ""}${surLAcompte} — ${emetteur}`, html }
}

/**
 * Les lignes d'un devis, lues dans son `jsonb` : un tableau non vide de lignes dont chaque champ a son type, sinon `null`.
 * La base les vérifie à l'enregistrement (`enregistrer_devis` : une ligne au moins) ; une forme inattendue ici refuse
 * l'envoi plutôt que de faire partir un devis au détail faux ou vide — un e-mail parti ne se rattrape pas.
 */
function lignesDuDevis(brut: unknown): LigneRow[] | null {
  if (!Array.isArray(brut) || brut.length === 0) return null
  const lignes: LigneRow[] = []
  for (const l of brut) {
    if (l === null || typeof l !== "object" || Array.isArray(l)) return null
    const { designation, quantite, prix_unitaire_ht, taux_tva } = l as Record<string, unknown>
    if (typeof designation !== "string" || typeof quantite !== "number" || typeof prix_unitaire_ht !== "number"
      || typeof taux_tva !== "number" || ![quantite, prix_unitaire_ht, taux_tva].every(Number.isFinite)) {
      return null
    }
    lignes.push({ designation, quantite, prix_unitaire_ht, taux_tva })
  }
  return lignes
}

// Le devis, sur le patron de la facture : les mêmes lignes (le HT de chacune par le bloc `montantsFacture`, celui de
// l'aperçu du devis, src/lib/devis.ts), les mêmes totaux, et la validité dite avec la date, comme l'aperçu l'imprime
// (`LIBELLE_VALIDITE`). L'émetteur est celui que le devis a figé à son émission, jamais relu du dossier.
function construireEmailDevis(
  devis: DevisRow & { numero: string; emetteur_nom: string }, lignes: LigneRow[], messagePerso: string | null,
): { objet: string; html: string } {
  const lignesHtml = lignes.map((l) => {
    const ht = calculerLigne(l.quantite, l.prix_unitaire_ht, l.taux_tva).montant_ht
    return `<tr><td style="padding:4px 8px;border-bottom:1px solid #eee;">${echapper(l.designation)}</td><td style="padding:4px 8px;border-bottom:1px solid #eee;text-align:right;">${l.quantite}</td><td style="padding:4px 8px;border-bottom:1px solid #eee;text-align:right;">${formaterMontant(ht)}</td></tr>`
  }).join("")
  const objetDuDevis = devis.objet != null && devis.objet.trim() !== "" ? devis.objet : null
  const conditions = devis.conditions != null && devis.conditions.trim() !== "" ? devis.conditions : null
  const html = `
    <div style="font-family:sans-serif;color:#222;max-width:560px;">
      <p>Bonjour,</p>
      ${messagePerso ? `<p>${echapper(messagePerso)}</p>` : ""}
      <p>Veuillez trouver ci-dessous le détail du devis <strong>${echapper(devis.numero)}</strong>, émis le ${formaterDate(devis.date_emission)} et valable jusqu'au ${formaterDate(devis.date_validite)}.</p>
      ${objetDuDevis ? `<p>Objet : ${echapper(objetDuDevis)}</p>` : ""}
      <table style="width:100%;border-collapse:collapse;margin:16px 0;">
        <thead><tr><th style="text-align:left;padding:4px 8px;border-bottom:2px solid #ccc;">Désignation</th><th style="text-align:right;padding:4px 8px;border-bottom:2px solid #ccc;">Qté</th><th style="text-align:right;padding:4px 8px;border-bottom:2px solid #ccc;">Montant HT</th></tr></thead>
        <tbody>${lignesHtml}</tbody>
      </table>
      <p style="text-align:right;margin:4px 0;">Total HT : ${formaterMontant(devis.montant_ht)}</p>
      <p style="text-align:right;margin:4px 0;">Total TVA : ${formaterMontant(devis.montant_tva)}</p>
      <p style="text-align:right;margin:4px 0;font-weight:bold;">Total TTC : ${formaterMontant(devis.montant_ttc)}</p>
      ${conditions ? `<p style="white-space:pre-line;">${echapper(conditions)}</p>` : ""}
      ${devis.mentions_legales ? `<p style="font-size:0.8em;color:#666;white-space:pre-line;">${echapper(devis.mentions_legales)}</p>` : ""}
      <p style="margin-top:24px;">Cordialement,<br>${echapper(devis.emetteur_nom)}</p>
    </div>`
  return { objet: `Devis ${devis.numero} — ${devis.emetteur_nom}`, html }
}

// La demande que la relance lit, et elle seule : ni son détail (un texte libre, qui reste dans l'espace où l'accès le lit
// sous sa session), ni ses réponses, ni son auteur.
interface DemandeRelancee { id: string; objet: string; echeance: string | null; close_le: string | null }

// La signature d'une relance de demande dont le nom du cabinet ne se lit pas : celle d'hier, jamais un refus.
const SIGNATURE_DU_CABINET_PAR_DEFAUT = "Votre cabinet comptable"

// LE NOM DU CABINET QUI SIGNE LA RELANCE D'UNE DEMANDE (B3B-Q3, réponse (B)) : `cabinets.nom` du `cabinet_id` du dossier de
// la requête, lu ici par le client admin comme `enregistrer_facture` lit le mandataire — jamais un nom du corps de la
// requête, que l'appelant choisirait. Un nom illisible (une lecture en erreur ou qui lève, un dossier ou un cabinet
// introuvable, un nom absent ou vide) retombe sur la signature d'hier : l'e-mail part quand même, la demande étant juste.
// Le journal ne dit que la retombée, jamais un nom.
/**
 * Les adresses connues en base pour le document qu'un accès client envoie (MAIL-DEST-Q1 (A)) : celle déjà mémorisée sur lui
 * (`tiers_email`) et celle du contact qu'il cite (`contact_id`), lues par la clé du service, le document ET le contact dans le
 * dossier de la requête. Une lecture en erreur rend `illisible` : rien ne part.
 */
async function adressesConnuesDuDocument(
  admin: ReturnType<typeof createClient>, dossierId: string, table: "factures_emises" | "devis", documentId: string,
): Promise<{ adresses: (string | null)[] } | { illisible: string }> {
  const { data: document, error: erreurDocument } = await admin.from(table).select("tiers_email, contact_id")
    .eq("id", documentId).eq("dossier_id", dossierId).maybeSingle()
  if (erreurDocument) return { illisible: genreDeLErreur(erreurDocument) }
  const lu = document as { tiers_email?: unknown; contact_id?: unknown } | null
  const adresses: (string | null)[] = [typeof lu?.tiers_email === "string" ? lu.tiers_email : null]
  if (typeof lu?.contact_id === "string" && lu.contact_id !== "") {
    const { data: contact, error: erreurContact } = await admin.from("contacts").select("email")
      .eq("id", lu.contact_id).eq("dossier_id", dossierId).maybeSingle()
    if (erreurContact) return { illisible: genreDeLErreur(erreurContact) }
    const email = (contact as { email?: unknown } | null)?.email
    adresses.push(typeof email === "string" ? email : null)
  }
  return { adresses }
}

async function nomDuCabinetQuiSigne(admin: ReturnType<typeof createClient>, dossierId: string): Promise<string> {
  try {
    const { data: dossier, error: erreurDossier } = await admin.from("dossiers").select("cabinet_id").eq("id", dossierId).maybeSingle()
    const cabinetId = (dossier as { cabinet_id?: unknown } | null)?.cabinet_id
    if (erreurDossier || typeof cabinetId !== "string" || cabinetId === "") {
      console.warn("[send-email] relance : le cabinet du dossier ne se lit pas, signature par défaut")
      return SIGNATURE_DU_CABINET_PAR_DEFAUT
    }
    const { data: cabinet, error: erreurCabinet } = await admin.from("cabinets").select("nom").eq("id", cabinetId).maybeSingle()
    const nom = (cabinet as { nom?: unknown } | null)?.nom
    if (erreurCabinet || typeof nom !== "string" || nom.trim() === "") {
      console.warn("[send-email] relance : le nom du cabinet ne se lit pas, signature par défaut")
      return SIGNATURE_DU_CABINET_PAR_DEFAUT
    }
    return nom.trim()
  } catch {
    console.warn("[send-email] relance : la lecture du nom du cabinet a levé, signature par défaut")
    return SIGNATURE_DU_CABINET_PAR_DEFAUT
  }
}

// L'e-mail d'une relance de demande : un texte fixe, l'objet et l'échéance de la demande, et le chemin habituel — aucun
// lien porteur d'un jeton, aucun message libre —, signé du nom du cabinet (B3B-Q3). L'objet ne paraît que dans le corps,
// jamais dans le sujet (que l'aperçu d'une messagerie montre sans l'ouvrir).
function construireEmailRelanceDemande(demande: DemandeRelancee, signature: string): { objet: string; html: string } {
  const html = `
    <div style="font-family:sans-serif;color:#222;max-width:560px;">
      <p>Bonjour,</p>
      <p>Votre cabinet attend encore votre réponse à sa demande « <strong>${echapper(demande.objet)}</strong> »${demande.echeance ? `, attendue pour le ${formaterDate(demande.echeance)}` : ""}.</p>
      <p>Merci de vous connecter à votre espace habituel, rubrique « Mes demandes », pour y répondre ou y déposer ce qui est demandé.</p>
      <p style="margin-top:24px;">Cordialement,<br>${echapper(signature)}</p>
    </div>`
  return { objet: "Une demande de votre cabinet attend votre réponse", html }
}

function construireEmailRelance(dossierNom: string, messagePerso: string | null): { objet: string; html: string } {
  const html = `
    <div style="font-family:sans-serif;color:#222;max-width:560px;">
      <p>Bonjour,</p>
      ${messagePerso ? `<p>${echapper(messagePerso)}</p>` : `<p>Petit rappel : il nous manque encore des pièces (factures, relevés, justificatifs) pour continuer le suivi comptable de <strong>${echapper(dossierNom)}</strong>.</p>`}
      <p>Merci de vous connecter à votre espace habituel pour les déposer.</p>
      <p style="margin-top:24px;">Cordialement,<br>Votre cabinet comptable</p>
    </div>`
  return { objet: `Pièces à transmettre — ${dossierNom}`, html }
}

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

// ── DÉBUT COPIE droitsDeLAppelant ────────────────────────────────────────────────────────────────────────────────────
// Ce que l'appelant peut faire sur ce dossier (espace client, étape P3). Ses droits se lisent par
// `droits_sur_le_dossier` (migration `droits_des_acces_clients`, étape P1) avec SON jeton — sous la clé de service,
// `auth.uid()` serait nul —, avant toute lecture d'un secret et tout appel extérieur. Seul `true` accorde : une erreur,
// une exception, ou une réponse sans ses quatre cases booléennes rendent `illisible`, le côté fermé ; une case de plus
// (un domaine neuf, que la fonction SQL ajoute sans changer de signature) ne ferme rien. Le droit qu'une action exige
// est une DONNÉE de chaque fonction, sa table « qui peut quoi » : « cabinet » (`admin_du_dossier`), ou « ventes »
// (`gere_les_ventes` : le cabinet, ou un accès client qui porte la case « Ventes ») ; une action hors de la table n'est
// permise à personne. Copié à l'identique dans plateforme-agreee, superpdp-emit, superpdp-credentials et send-email :
// `droitsDeLAppelantCopie.test.ts` exécute chaque copie contre sa propre grille.
type DroitExige = "cabinet" | "ventes"
interface Droits { cabinet: boolean; membre: boolean; ventes: boolean; banque: boolean }

async function droitsDeLAppelant(
  appelant: { rpc: (nom: string, args: { p_dossier_id: string }) => PromiseLike<{ data: unknown; error: unknown }> },
  dossierId: string,
): Promise<{ droits: Droits } | { illisible: string }> {
  let lu: unknown
  try {
    const reponse = await appelant.rpc("droits_sur_le_dossier", { p_dossier_id: dossierId })
    if (reponse.error != null) {
      // Le code de l'erreur seul, jamais son message, qui part dans la réponse (la règle du lot 4, 25/12/2026).
      const code = (reponse.error as { code?: unknown }).code
      return { illisible: typeof code === "string" && /^[A-Za-z0-9_]{1,40}$/.test(code) ? `code ${code}` : "erreur de la base" }
    }
    lu = reponse.data
  } catch {
    return { illisible: "la base n'a pas répondu" }
  }
  if (lu === null || typeof lu !== "object" || Array.isArray(lu)) return { illisible: "réponse d'une autre forme" }
  const cases = lu as Record<string, unknown>
  if (!["cabinet", "membre", "ventes", "banque"].every((c) => typeof cases[c] === "boolean")) {
    return { illisible: "réponse d'une autre forme" }
  }
  const { cabinet, membre, ventes, banque } = cases as unknown as Droits
  return { droits: { cabinet, membre, ventes, banque } }
}

/** L'appelant porte-t-il le droit que la table exige pour cette action ? */
function actionPermise(table: Readonly<Record<string, DroitExige>>, action: string, droits: Droits): boolean {
  const exige = Object.prototype.hasOwnProperty.call(table, action) ? table[action] : null
  return exige === "cabinet" ? droits.cabinet : exige === "ventes" ? droits.ventes : false
}
// ── FIN COPIE droitsDeLAppelant ──────────────────────────────────────────────────────────────────────────────────────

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

// ── DÉBUT OPTION DU CABINET ──────────────────────────────────────────────────────────────────────────────────────────
// Les modules du cabinet (conception 56, § 3.2, étage 2 ; OPT5). Une fonction rangée sous un module optionnel
// (src/lib/modulesDuCabinet.ts, `MODULE_DE_LA_FONCTION`) le refuse en 403 quand le cabinet DU DOSSIER ne l'a pas ouvert,
// AVANT toute dépense et toute écriture, et APRÈS le contrôle de son appelant : un appelant qui n'est pas admis au dossier
// garde la réponse d'hier, qui ne dit pas si le dossier existe. Les modules se lisent au jeton de l'APPELANT, par
// `modules_ouverts_du_dossier` (migration `options_des_cabinets`, security definer : le cabinet du dossier et ses accès
// client) ; une réponse illisible, d'une autre forme, ou un module inconnu rend 503 — le côté fermé, comme les droits. Le
// socle ne lit rien. La liste et les mots sont ceux de modulesDuCabinet.ts ; bloc identique dans chaque fonction qui le
// porte, gardé par optionDuCabinetCopie.test.ts, joué en HTTP par edgeFunctionsOptionDuCabinet.test.ts.
const MODULES_DU_CABINET = [
  "tenue", "facturation", "facture_electronique", "assurance_maladie", "espace_client", "assistant", "honoraires",
  "connexion_bancaire",
] as const
type ModuleDuCabinet = typeof MODULES_DU_CABINET[number]
const REFUS_DU_MODULE_FERME = "Ce module n’est pas ouvert au cabinet de ce dossier."
const REFUS_DES_OPTIONS_ILLISIBLES = "Les options du cabinet de ce dossier n’ont pas pu être lues."

interface AppelantDesOptions {
  rpc: (fonction: "modules_ouverts_du_dossier", args: { p_dossier_id: string }) => PromiseLike<{ data: unknown; error: unknown }>
}

/** Les modules ouverts tels que la base les rend — des textes de la liste fermée, chacun une fois —, sinon nul. */
function modulesOuvertsLus(valeur: unknown): ModuleDuCabinet[] | null {
  if (!Array.isArray(valeur)) return null
  const connus: readonly string[] = MODULES_DU_CABINET
  if (!valeur.every((v): v is ModuleDuCabinet => typeof v === "string" && connus.includes(v))) return null
  if (new Set(valeur).size !== valeur.length) return null
  return valeur
}

/** Le refus du module que cet appel exige, ou nul : rien n'est lu pour le socle. */
async function refusDuModule(
  appelant: AppelantDesOptions, dossierId: string, module: ModuleDuCabinet | "socle",
): Promise<{ statut: 403 | 503; error: string } | null> {
  if (module === "socle") return null
  let ouverts: ModuleDuCabinet[] | null = null
  try {
    const { data, error } = await appelant.rpc("modules_ouverts_du_dossier", { p_dossier_id: dossierId })
    ouverts = error ? null : modulesOuvertsLus(data)
  } catch {
    ouverts = null
  }
  if (ouverts === null) return { statut: 503, error: REFUS_DES_OPTIONS_ILLISIBLES }
  return ouverts.includes(module) ? null : { statut: 403, error: REFUS_DU_MODULE_FERME }
}
// ── FIN OPTION DU CABINET ────────────────────────────────────────────────────────────────────────────────────────────

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }
  if (req.method !== "POST") {
    return json({ error: "Méthode non autorisée." }, 405)
  }

  const authHeader = req.headers.get("Authorization")
  if (!authHeader) {
    return json({ error: "Non authentifié." }, 401)
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!
  const clePublique = cleSupabase("SUPABASE_PUBLISHABLE_KEYS", Deno.env.get("SUPABASE_PUBLISHABLE_KEYS"))
  const cleSecrete = cleSupabase("SUPABASE_SECRET_KEYS", Deno.env.get("SUPABASE_SECRET_KEYS"))
  const resendApiKey = Deno.env.get("RESEND_API_KEY")
  if (!resendApiKey) {
    return json({ error: "RESEND_API_KEY non configuré côté serveur." }, 500)
  }

  const supabaseAsCaller = createClient(supabaseUrl, clePublique, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: callerData, error: callerError } = await supabaseAsCaller.auth.getUser()
  if (callerError || !callerData.user) {
    return json({ error: "Non authentifié." }, 401)
  }
  // La double authentification exigée (bloc DEUX FACTEURS) : refusée avant toute autre lecture.
  const refusDeuxFacteurs = await refusDesDeuxFacteurs(supabaseAsCaller)
  if (refusDeuxFacteurs) return refusDeuxFacteurs

  const admin = createClient(supabaseUrl, cleSecrete)

  let corps: unknown
  try {
    corps = await req.json()
  } catch {
    return json({ error: "Corps de requête invalide." }, 400)
  }
  // Un JSON lisible n'est pas encore un objet : lire un champ de `null` levait, et `Deno.serve` rendait alors un 500 en
  // texte brut, sans en-tête CORS, que la page ne pouvait pas lire ; un champ reçu en nombre faisait lever `.trim()`
  // (défauts connus des Edge Functions, corrigés ici comme dans create-cabinet). Absent ou nul, un champ tombe sur le
  // refus « requis » qui suit.
  if (corps === null || typeof corps !== "object" || Array.isArray(corps)) {
    return json({ error: "Corps de requête invalide : un objet JSON est attendu." }, 400)
  }
  const payload = corps as Record<string, unknown>
  for (const champ of ["dossierId", "type", "destinataire", "message", "factureId", "devisId", "demandeId", "accesId"]) {
    if (!texteOuAbsent(payload[champ])) {
      return json({ error: `Corps de requête invalide : « ${champ} » doit être un texte.` }, 400)
    }
  }
  const texte = (champ: string) => (payload[champ] as string | null | undefined)?.trim()
  const dossierId = texte("dossierId")
  const type = payload.type
  const destinataire = texte("destinataire")
  const messagePerso = texte("message") || null
  // La relance d'une demande (étape B3b) n'a pas de destinataire dans le corps : son adresse est celle de l'accès choisi.
  const relanceDeDemande = type === "relance_demande" && TYPES_ADMIS.includes(type)
  if (!dossierId || typeof type !== "string" || !TYPES_ADMIS.includes(type) || (!destinataire && !relanceDeDemande)) {
    return json({ error: `dossierId, type (${TYPES_EN_MOTS}) et destinataire sont requis.` }, 400)
  }
  // Le dossier, de la forme d'un UUID, jugé avec le corps (revue de sécurité du 12/12/2026) : un texte quelconque partait dans
  // l'appel des droits, dont le refus du cast se lisait « l'accès n'a pas pu être vérifié » (503).
  if (!UUID_REGEX.test(dossierId)) {
    return json({ error: "dossierId, l'identifiant du dossier, est requis." }, 400)
  }
  const demandeId = relanceDeDemande ? texte("demandeId") ?? null : null
  const accesId = relanceDeDemande ? texte("accesId") ?? null : null
  if (relanceDeDemande) {
    if (destinataire) {
      return json({ error: "L'adresse d'une relance de demande est celle de l'accès choisi, lue en base : le corps de la requête ne la porte pas." }, 400)
    }
    if (messagePerso) {
      return json({ error: "Une relance de demande part sous son texte : elle ne porte pas de message libre." }, 400)
    }
    if (!demandeId || !UUID_REGEX.test(demandeId) || !accesId || !UUID_REGEX.test(accesId)) {
      return json({ error: "demandeId et accesId, les identifiants de la demande et de l'accès, sont requis pour le modèle 'relance_demande'." }, 400)
    }
  } else if (!destinataire || !EMAIL_REGEX.test(destinataire)) {
    return json({ error: "Adresse e-mail du destinataire invalide." }, 400)
  }
  // Le devis se désigne par son identifiant, de la forme d'un UUID, jugée ici avec le reste du corps : une demande mal
  // formée est refusée de même pour tous, avant les droits, et un texte quelconque ne part jamais dans une requête à la
  // base (où le cast lèverait, et se lirait comme une panne).
  const devisId = type === "devis" ? texte("devisId") ?? null : null
  if (type === "devis" && (!devisId || !UUID_REGEX.test(devisId))) {
    return json({ error: "devisId, l'identifiant du devis, est requis pour le modèle 'devis'." }, 400)
  }
  // La facture envoyée, de même (revue de sécurité du 12/12/2026 : un identifiant quelconque partait dans la requête à la base,
  // dont le refus se lisait « Facture introuvable »).
  const factureEnvoyeeId = type === "facture" ? texte("factureId") ?? null : null
  if (type === "facture" && (!factureEnvoyeeId || !UUID_REGEX.test(factureEnvoyeeId))) {
    return json({ error: "factureId, l'identifiant de la facture, est requis pour le modèle 'facture'." }, 400)
  }
  // La facture relancée, de même : un UUID, jugé avec le corps.
  const factureRelanceeId = type === "relance_facture" ? texte("factureId") ?? null : null
  if (type === "relance_facture" && (!factureRelanceeId || !UUID_REGEX.test(factureRelanceeId))) {
    return json({ error: "factureId, l'identifiant de la facture, est requis pour le modèle 'relance_facture'." }, 400)
  }

  // Les droits de l'appelant, avec SON jeton, avant toute autre lecture. Sans le droit que le modèle exige, la réponse
  // d'avant l'espace client, mot pour mot : elle ne dit pas si le dossier existe.
  const lus = await droitsDeLAppelant(supabaseAsCaller, dossierId)
  if ("illisible" in lus) {
    return json({ error: `L'accès à ce dossier n'a pas pu être vérifié (${lus.illisible}).` }, 503)
  }
  if (!actionPermise(QUI_PEUT_QUOI, type, lus.droits)) {
    return json({ error: "Dossier introuvable." }, 404)
  }
  // Le module du modèle, au cabinet du dossier (bloc OPTION DU CABINET) : après l'appelant, avant toute lecture et tout
  // envoi ; la relance de pièces, du socle, ne lit rien. Un type sans module se refuse comme un type inconnu (le côté fermé ;
  // la table les nomme tous, optionDuCabinetCopie.test.ts le garde).
  const moduleDuModele = MODULE_DU_MODELE[type]
  if (moduleDuModele === undefined) return json({ error: `dossierId, type (${TYPES_EN_MOTS}) et destinataire sont requis.` }, 400)
  const refusModule = await refusDuModule(supabaseAsCaller, dossierId, moduleDuModele)
  if (refusModule) return json({ error: refusModule.error }, refusModule.statut)

  // Une lecture en erreur n'est pas un dossier absent (revue de sécurité du 12/12/2026) : 503 qui le dit, rien ne part.
  const { data: dossierRow, error: erreurDossier } = await admin.from("dossiers").select("nom").eq("id", dossierId).maybeSingle()
  if (erreurDossier) {
    return json({ error: `Le dossier n'a pas pu être lu (${citationDeLErreur(erreurDossier)}). L'e-mail n'a pas été envoyé. Réessayer dans un instant.` }, 503)
  }
  if (!dossierRow) {
    return json({ error: "Dossier introuvable." }, 404)
  }

  let objet: string, html: string
  let factureId: string | null = null
  // L'adresse où part l'e-mail : celle du corps, sauf pour la relance d'une demande (l'accès choisi, lu en base).
  let adresse: string = destinataire ?? ""
  // Nom affiché comme expéditeur — celui que la facture imprime (sa dénomination figée, sinon son `emetteur_nom`, FACT-Q2)
  // quand il y en a un, sinon celui du dossier ; la relance de pièces et celle d'une demande, le nom du cabinet (MAIL-EXPED-Q1).
  let nomExpediteur = dossierRow.nom

  if (type === "facture" && factureEnvoyeeId) {
    factureId = factureEnvoyeeId
    // La facture, par son identifiant ET le dossier de la requête ; une lecture en erreur n'est pas une facture absente :
    // elle se dit (503), comme celle d'une relance, et rien ne part (revue de sécurité du 12/12/2026).
    const { data: factureData, error: factureError } = await admin
      .from("factures_emises")
      .select("id, numero, statut, type, date_emission, date_echeance, tiers_nom, montant_ht, montant_tva, montant_ttc, mentions_legales, emetteur_nom, facture_origine_id, mentions_figees, denomination_imprimee")
      .eq("id", factureId).eq("dossier_id", dossierId).maybeSingle()
    if (factureError) {
      return json({ error: `La facture n'a pas pu être lue (${citationDeLErreur(factureError)}). L'e-mail n'a pas été envoyé. Réessayer dans un instant.` }, 503)
    }
    if (!factureData) {
      return json({ error: "Facture introuvable." }, 404)
    }
    if (factureData.statut !== "validee") {
      return json({ error: "Seule une facture validée peut être envoyée par e-mail." }, 400)
    }
    const drapeauIllisible = drapeauDesMentionsIllisible(factureData)
    if (drapeauIllisible) {
      return json({ error: drapeauIllisible }, 503)
    }
    // SA JUMELLE SIX LIGNES PLUS HAUT LIT SON ERREUR, PAS ELLE. `(lignesData ?? [])` sur une lecture
    // refusée construisait une facture au bon en-tête et au bon total, SANS AUCUNE LIGNE, et
    // l'envoyait au client — un e-mail parti ne se rattrape pas, et le cabinet n'en saurait rien
    // puisque la fonction répond « ok ». On refuse d'envoyer : c'est le seul moment où c'est encore
    // possible.
    // ET UNE LISTE TRONQUÉE FAIT LE MÊME DÉGÂT, sans erreur (revue de sécurité du 12/12/2026) : PostgREST plafonne une lecture
    // sans le dire, et l'e-mail partait au bon total sous un détail coupé. Le compte exact le vérifie, sous un tri total,
    // comme la relance (`lireLeResteDu`) : lues en partie, rien ne part.
    const { data: lignesData, error: lignesError, count: lignesComptees } = await admin
      .from("facture_lignes")
      .select(COLONNES_DES_LIGNES, { count: "exact" })
      .eq("facture_id", factureId)
      .order("ordre").order("id")
    if (lignesError) {
      return json({ error: `Les lignes de la facture n'ont pas pu être lues (${citationDeLErreur(lignesError)}). L'e-mail n'a pas été envoyé : il serait parti sans son détail. Réessayer dans un instant.` }, 503)
    }
    if (!Array.isArray(lignesData) || lignesComptees !== lignesData.length) {
      return json({ error: "Les lignes de la facture ne se lisent pas en entier : l'e-mail n'a pas été envoyé, il serait parti sans tout son détail." }, 500)
    }
    // La marque d'acompte, lue seulement sous sa constante (rien de lu tant qu'elle est baissée) : illisible, rien ne part.
    const acompte = await acompteDeLEmail(admin, dossierId, factureId)
    if ("erreur" in acompte) {
      return json({ error: acompte.erreur }, 503)
    }
    // La facture qu'un avoir corrige, relue ici (FACT-Q3) : illisible, rien ne part.
    const corrigee = await origineDeLAvoir(admin, dossierId, factureData as FactureRow)
    if ("erreur" in corrigee) {
      return json({ error: corrigee.erreur }, 503)
    }
    // La facture qu'une plateforme a reçue (FE-023) : l'e-mail le dit ; illisible, rien ne part.
    const transmise = await factureRecueParUnePlateforme(admin, dossierId, factureId)
    if ("erreur" in transmise) {
      return json({ error: transmise.erreur }, 503)
    }
    const construit = construireEmailFacture(factureData as FactureRow, (lignesData ?? []) as LigneRow[], messagePerso, acompte, corrigee.origine, transmise.recue)
    objet = construit.objet
    html = construit.html
    nomExpediteur = nomDeLEmetteur(factureData as FactureRow) ?? dossierRow.nom
  } else if (type === "devis" && devisId) {
    // Le devis, par son identifiant ET le dossier de la requête : un devis d'un autre dossier n'existe pas pour cet appel,
    // sous le même mot qu'un devis inconnu — les droits ne valent que pour CE dossier. Seules les colonnes que l'e-mail
    // montre sont lues. Une lecture en erreur n'est pas un devis absent : elle se dit (503), et rien ne part.
    const { data: devisData, error: devisError } = await admin
      .from("devis")
      .select("id, numero, statut, date_emission, date_validite, objet, lignes, montant_ht, montant_tva, montant_ttc, conditions, mentions_legales, emetteur_nom")
      .eq("id", devisId).eq("dossier_id", dossierId).maybeSingle()
    if (devisError) {
      return json({ error: `Le devis n'a pas pu être lu (${citationDeLErreur(devisError)}). L'e-mail n'a pas été envoyé. Réessayer dans un instant.` }, 503)
    }
    if (!devisData) {
      return json({ error: "Devis introuvable." }, 404)
    }
    const devis = devisData as DevisRow
    // Un brouillon n'est pas une offre : il n'a ni numéro ni émetteur figé, et peut encore changer. Même statut que la
    // facture non validée.
    if (devis.statut !== "emis") {
      return json({ error: "Seul un devis émis s'envoie par e-mail : un brouillon n'est pas encore une offre." }, 400)
    }
    // Émis, la base lui a posé son numéro et son émetteur ; un devis qui ne les porte pas, ou dont les lignes n'ont pas
    // leur forme, ne part pas — l'aperçu le dit de même illisible (`ceQueLeDevisImprime`).
    const lignesDevis = lignesDuDevis(devis.lignes)
    const numero = devis.numero?.trim() ? devis.numero : null
    const emetteur = devis.emetteur_nom?.trim() ? devis.emetteur_nom : null
    if (numero === null || emetteur === null || lignesDevis === null) {
      return json({ error: "Ce devis émis ne porte pas son numéro, son émetteur ou des lignes lisibles : l'e-mail n'a pas été envoyé." }, 500)
    }
    const construit = construireEmailDevis({ ...devis, numero, emetteur_nom: emetteur }, lignesDevis, messagePerso)
    objet = construit.objet
    html = construit.html
    nomExpediteur = emetteur
  } else if (type === "relance_facture" && factureRelanceeId) {
    // La facture, par son identifiant ET le dossier de la requête ; une lecture en erreur n'est pas une facture absente.
    const { data: relancee, error: erreurRelancee } = await admin
      .from("factures_emises")
      .select("id, numero, statut, type, date_echeance, montant_ttc, emetteur_nom, mentions_figees, denomination_imprimee")
      .eq("id", factureRelanceeId).eq("dossier_id", dossierId).maybeSingle()
    if (erreurRelancee) {
      return json({ error: `La facture n'a pas pu être lue (${citationDeLErreur(erreurRelancee)}). La relance n'est pas partie. Réessayer dans un instant.` }, 503)
    }
    if (!relancee) {
      return json({ error: "Facture introuvable." }, 404)
    }
    const facture = relancee as FactureRelancee
    const refus = refusDeLaRelance(facture, jourCivilDeParis(Date.now()))
    if (refus) {
      return json({ error: refus.message }, refus.statut)
    }
    const drapeauIllisible = drapeauDesMentionsIllisible(facture)
    if (drapeauIllisible) {
      return json({ error: drapeauIllisible }, 503)
    }
    const relue = facture as FactureRelancee & { numero: string; montant_ttc: number; date_echeance: string }
    // Le reste dû, relu ici avant tout envoi (C5-Q4) : l'écran le juge, mais une facture soldée entre-temps, ou une
    // demande qui ne vient pas de l'écran, ne relance pas un client qui ne doit plus rien.
    const lu = await lireLeResteDu(admin, dossierId, relue)
    if ("statut" in lu) {
      return json({ error: lu.message }, lu.statut)
    }
    const solde = refusDuResteDu(lu.reste)
    if (solde) {
      return json({ error: solde.message }, solde.statut)
    }
    const construit = construireEmailRelanceFacture(relue, lu.reste, messagePerso)
    objet = construit.objet
    html = construit.html
    // Le journal cite la facture relancée : « Relancée le … » s'en déduit, rien d'autre ne se stocke.
    factureId = factureRelanceeId
    nomExpediteur = nomDeLEmetteur(facture) ?? dossierRow.nom
  } else if (relanceDeDemande && demandeId && accesId) {
    // La demande, par son identifiant ET le dossier de la requête ; une lecture en erreur n'est pas une demande absente.
    const { data: demandeLue, error: erreurDemande } = await admin.from("demandes_cabinet")
      .select("id, objet, echeance, close_le").eq("id", demandeId).eq("dossier_id", dossierId).maybeSingle()
    if (erreurDemande) {
      return json({ error: `La demande n'a pas pu être lue (${citationDeLErreur(erreurDemande)}). La relance n'est pas partie. Réessayez dans un instant.` }, 503)
    }
    if (!demandeLue) {
      return json({ error: "Demande introuvable." }, 404)
    }
    const demande = demandeLue as DemandeRelancee
    if (demande.close_le !== null) {
      return json({ error: "Cette demande est close : elle ne se relance plus." }, 400)
    }
    // L'adresse de l'accès, lue sur l'accès de CE dossier : jamais celle d'un compte qui n'y a pas d'accès.
    const { data: accesLu, error: erreurAcces } = await admin.from("memberships")
      .select(CASE_DOSSIER_EN_BASE ? "email, droit_dossier" : "email").eq("dossier_id", dossierId).eq("user_id", accesId).maybeSingle()
    if (erreurAcces) {
      return json({ error: `L'accès n'a pas pu être lu (${citationDeLErreur(erreurAcces)}). La relance n'est pas partie. Réessayez dans un instant.` }, 503)
    }
    if (!accesLu) {
      return json({ error: "Cet accès n'est pas un accès de ce dossier : la relance n'est pas partie." }, 404)
    }
    // B6C-Q3 (A) : la case « Dossier » relue avec l'adresse ; décochée, la relance se refuse ; illisible (une ligne sans la
    // colonne), elle se refuse aussi — le côté fermé —, sous d'autres mots.
    if (CASE_DOSSIER_EN_BASE) {
      const caseDossier = (accesLu as { droit_dossier?: unknown }).droit_dossier
      if (caseDossier === false) {
        return json({ error: "Cet accès ne porte pas la case « Dossier » : il ne lit pas « Mes demandes », la relance n'est pas partie." }, 400)
      }
      if (caseDossier !== true) {
        return json({ error: "La case « Dossier » de cet accès ne se lit pas : la relance n'est pas partie." }, 500)
      }
    }
    const adresseDeLAcces = typeof accesLu.email === "string" ? accesLu.email.trim() : ""
    if (!EMAIL_REGEX.test(adresseDeLAcces)) {
      return json({ error: "Cet accès ne porte pas d'adresse électronique lisible : la relance n'est pas partie." }, 400)
    }
    adresse = adresseDeLAcces
    // Signée du nom du cabinet tel que la base le porte (B3B-Q3), qui est aussi le nom de l'expéditeur.
    const signature = await nomDuCabinetQuiSigne(admin, dossierId)
    const construit = construireEmailRelanceDemande(demande, signature)
    objet = construit.objet
    html = construit.html
    nomExpediteur = signature
  } else {
    const construit = construireEmailRelance(dossierRow.nom, messagePerso)
    objet = construit.objet
    html = construit.html
    // MAIL-EXPED-Q1 (A), décision du cabinet du 14/12/2026 : la relance de pièces part sous le nom du cabinet, comme la relance
    // d'une demande — jamais le nom interne du dossier, que le praticien recevait pour expéditeur ; illisible, la signature par
    // défaut, qui ne refuse rien.
    nomExpediteur = await nomDuCabinetQuiSigne(admin, dossierId)
  }

  // L'objet tel qu'il part et se journalise : sur une ligne (voir `objetDeLEmail`).
  objet = objetDeLEmail(objet)

  // CE QU'UN ACCÈS CLIENT ENVOIE (MAIL-DEST-Q1 (A)) : son message tient en 2 000 caractères, et l'e-mail ne part qu'à une
  // adresse connue en base pour le document envoyé ; le cabinet reste libre. Jugé une fois le document lu, avant le plafond.
  if (!lus.droits.cabinet) {
    const refusMessage = refusDuMessageDuClient(messagePerso)
    if (refusMessage) return json({ error: refusMessage }, 400)
    const document = type === "devis" && devisId ? { table: "devis" as const, id: devisId }
      : type === "facture" && factureEnvoyeeId ? { table: "factures_emises" as const, id: factureEnvoyeeId }
      : type === "relance_facture" && factureRelanceeId ? { table: "factures_emises" as const, id: factureRelanceeId }
      : null
    // Un modèle sans document (le côté fermé : aucun n'est ouvert au client aujourd'hui) ne part pas.
    if (document === null) return json({ error: REFUS_D_UNE_ADRESSE_INCONNUE }, 400)
    const connues = await adressesConnuesDuDocument(admin, dossierId, document.table, document.id)
    if ("illisible" in connues) {
      return json({ error: `Les adresses connues de ce document n'ont pas pu être lues (${connues.illisible}) : l'e-mail n'est pas parti. Réessayer dans un instant.` }, 503)
    }
    if (!adresseConnue(adresse, connues.adresses)) return json({ error: REFUS_D_UNE_ADRESSE_INCONNUE }, 400)
  }

  // Le plafond d'un accès client, compté juste avant l'envoi : le dernier contrôle, une fois tout le reste jugé. Un
  // compte illisible refuse — l'e-mail parti ne se rattrape pas. Il compte tout le journal du dossier ce jour-là, quel
  // qu'en soit le type : les devis comme les factures et les relances. La relance d'une demande y entre aussi, envoyée par le
  // cabinet (B3BR-Q1 (A)) : ses refus le vouvoient, et ne lui proposent pas de l'envoyer lui-même.
  // MAIL-REPONSE-Q1 (constante levée) : l'adresse de réponse du dossier, lue avant le plafond, qui reste le dernier contrôle.
  const reponse = await adresseDeReponse(admin, dossierId, type, callerData.user.email ?? null, callerData.user.id)
  if ("refus" in reponse) return reponse.refus
  // MAIL-PLAFOND-Q1 : levée, la réservation tient lieu du compte (bloc DES ENVOIS RÉSERVÉS EN BASE) ; son jour sert à la rendre.
  const reservation: ReservationDeLEnvoi = { jour: null }
  if (!lus.droits.cabinet || relanceDeDemande) {
    const jour = jourDeParis(Date.now())
    const { count: envoyes, error: erreurCompte } = ENVOIS_RESERVES_EN_BASE
      ? await compteDeLaReservation(admin, dossierId, PLAFOND_CLIENT_PAR_JOUR, reservation) : await admin.from("emails_envoyes")
      .select("id", { count: "exact", head: true })
      .eq("dossier_id", dossierId).gte("created_at", jour.debut).lt("created_at", jour.fin)
    if (erreurCompte || typeof envoyes !== "number") {
      const raison = !erreurCompte ? "aucun compte rendu" : "raison" in erreurCompte ? erreurCompte.raison : citationDeLErreur(erreurCompte)
      return json({
        error: `Les e-mails envoyés aujourd'hui pour ce dossier n'ont pas pu être comptés (${raison}) : ` +
          (relanceDeDemande ? "la relance n'est pas partie. Réessayez dans un instant." : "l'e-mail n'est pas parti. Réessayer dans un instant."),
      }, 503)
    }
    if (envoyes >= PLAFOND_CLIENT_PAR_JOUR) {
      return json({
        error: relanceDeDemande
          ? `Ce dossier a déjà envoyé ${PLAFOND_CLIENT_PAR_JOUR} e-mails aujourd'hui, le plafond commun aux factures, aux devis ` +
            "et à leurs relances : cette relance n'est pas partie. Elle pourra partir demain."
          : `Ce dossier a déjà envoyé ${PLAFOND_CLIENT_PAR_JOUR} e-mails aujourd'hui, le plafond d'un accès ` +
            "client : celui-ci n'est pas parti. Il pourra partir demain, ou ton cabinet peut l'envoyer.",
      }, 429)
    }
  }

  // ── MAIL-PLAFOND-Q1 ET MAIL-ISSUE-Q1 (constante levée) : le reste du cabinet se compte aussi, sans plafond ; la ligne que le
  // journal recevrait, prête pour un envoi dont l'issue ne serait pas connue (celle d'une relance de demande, sans sa relance).
  if (ENVOIS_RESERVES_EN_BASE && lus.droits.cabinet && !relanceDeDemande) await compteDeLaReservation(admin, dossierId, null, reservation)
  const ligneDeLEnvoi: Record<string, unknown> = relanceDeDemande
    ? { dossier_id: dossierId, type, destinataire: adresse, objet, envoye_par: callerData.user.id }
    : { dossier_id: dossierId, type, destinataire, objet, facture_id: factureId, envoye_par: callerData.user.id,
        ...(type === "devis" ? { devis_id: devisId } : {}) }

  const resend = new Resend(resendApiKey)

  let envoi: { data: { id?: string } | null; error: unknown }
  try {
    // Sous son délai (bloc L'ENVOI SOUS UN DÉLAI) : abandonné, l'issue inconnue, jamais un second envoi.
    envoi = await sousDelai(DELAI_DE_L_ENVOI_A_RESEND_MS, (signal) => resend.emails.send({
      from: expediteurDeLEmail(nomExpediteur),
      to: adresse,
      replyTo: reponse.adresse,
      subject: objet,
      html,
    }, { signal }))
  } catch (exception) {
    // Une exception n'est pas un refus : l'issue est inconnue (bloc L'ISSUE D'UN ENVOI). Son nom seul au journal.
    console.error(`[send-email] issue de l'envoi inconnue (exception ${exception instanceof Error ? exception.name : "sans nom"})`)
    if (ENVOIS_RESERVES_EN_BASE) return await issueInconnueNotee(admin, ligneDeLEnvoi)
    return json({ error: ISSUE_DE_L_ENVOI_INCONNUE }, 502)
  }
  const { data: sent, error: sendError } = envoi
  // ── MAIL-PLAFOND-Q1 ET MAIL-ISSUE-Q1 (constante levée) : un refus certain rend la réservation ; une issue inconnue se note.
  if (ENVOIS_RESERVES_EN_BASE && sendError) {
    if (envoiRefuseParResend(sendError)) await rendreLEnvoi(admin, dossierId, reservation)
    else {
      console.error(`[send-email] issue de l'envoi inconnue (${genreDeLErreur({ ...(sendError as object), status: (sendError as { statusCode?: unknown }).statusCode })})`)
      return await issueInconnueNotee(admin, ligneDeLEnvoi)
    }
  }
  if (sendError) {
    if (!envoiRefuseParResend(sendError)) {
      console.error(`[send-email] issue de l'envoi inconnue (${genreDeLErreur({ ...(sendError as object), status: (sendError as { statusCode?: unknown }).statusCode })})`)
      return json({ error: ISSUE_DE_L_ENVOI_INCONNUE }, 502)
    }
    // EDGE-TIERS (A), décision du cabinet du 14/12/2026 : l'écran dit une phrase française et le code du refus seul, jamais le
    // texte de Resend (en anglais, écrit par un tiers, qui peut citer l'adresse) ; le journal en garde le code et le statut, sous
    // la règle du lot 4 (jamais le message d'un prestataire).
    const code = genreDeLErreur({ ...(sendError as object), status: (sendError as { statusCode?: unknown }).statusCode })
    console.error(`[send-email] envoi refusé par Resend (${code})`)
    return json({ error: `Échec de l'envoi : le service d'envoi a refusé l'e-mail (code ${code}). Il n'est pas parti.` }, 502)
  }

  // L'E-MAIL EST DÉJÀ PARTI À CE STADE, donc ces deux écritures ne peuvent plus rien annuler : elles
  // ne bloquent pas la réponse. Mais une écriture best-effort se JOURNALISE — sans quoi un journal
  // d'envoi muet est indiscernable d'un envoi qui n'a pas eu lieu, et c'est précisément ce que cette
  // table existe pour empêcher (voir l'en-tête : « un cabinet doit toujours pouvoir retrouver qui »).
  // L'appelant, lui, reçoit `ok: true` et n'apprendrait rien.
  // La ligne d'un devis nomme son devis (`devis_id`), jamais une facture ; celle d'une facture ou d'une relance ne nomme
  // pas la colonne du tout — elle s'écrit ainsi même si la fonction partait avant la migration `envoi_des_devis`.
  // La relance d'une demande s'inscrit d'un seul tenant — le journal et la relance au canal « email » —, par la fonction
  // que le rôle du service est seul à exécuter ; ce qui a pu changer depuis le contrôle (une demande close) ne la refuse
  // pas : ce qui est parti s'inscrit. Échouée, l'appelant l'apprend (`relanceInscrite`) : la demande ne la dira pas.
  if (relanceDeDemande) {
    const { error: erreurInscription } = await admin.rpc("journaliser_relance_de_demande", {
      p_dossier_id: dossierId, p_demande_id: demandeId, p_destinataire: adresse, p_objet: objet,
      p_resend_id: sent?.id ?? null, p_envoye_par: callerData.user.id,
    })
    if (erreurInscription) {
      console.error(`[send-email] relance de demande ENVOYÉE (resend_id=${sent?.id ?? "?"}) mais ni journalisée ni inscrite (${genreDeLErreur(erreurInscription)})`)
    }
    return json({ ok: true, relanceInscrite: !erreurInscription })
  }

  const { error: erreurJournal } = await admin.from("emails_envoyes").insert({
    dossier_id: dossierId, type, destinataire, objet,
    facture_id: factureId, resend_id: sent?.id ?? null, envoye_par: callerData.user.id,
    ...(type === "devis" ? { devis_id: devisId } : {}),
  })
  if (erreurJournal) {
    console.error(`[send-email] e-mail ENVOYÉ (resend_id=${sent?.id ?? "?"}) mais non journalisé (${genreDeLErreur(erreurJournal)})`)
  }

  // La facture mémorise l'adresse à laquelle elle est partie ; le devis, figé dès son émission, n'en reçoit rien.
  if (type === "facture" && factureId) {
    const { error: erreurEmail } = await admin.from("factures_emises").update({ tiers_email: destinataire }).eq("id", factureId)
    if (erreurEmail) {
      console.error(`[send-email] adresse du destinataire non mémorisée sur la facture ${factureId} (${genreDeLErreur(erreurEmail)})`)
    }
  }

  return json({ ok: true })
})
