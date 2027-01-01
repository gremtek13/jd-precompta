// Edge Function : émission de factures de vente via Super PDP (plateforme de dématérialisation
// partenaire agréée DGFiP, https://www.superpdp.tech) — complète superpdp-sync (dédié à la
// réception) et réutilise les mêmes identifiants OAuth2 par dossier (voir superpdp-credentials).
// La plateforme agréée du CLIENT, elle, reçoit ses factures par plateforme-agreee (« deposer ») : les
// deux canaux transmettent le MÊME fichier, et une seule transmission active par facture les tient.
//
// Flux d'émission (ligne 28.5 de la feuille de route, étape c) :
// 1. Relire la facture validée, ses lignes, le statut de TVA du dossier et, pour un avoir, la facture
//    qu'il corrige, puis la juger (`refusEmission`) AVANT tout appel : ce qui empêche de la transmettre
//    se dit tout ensemble, et rien ne part.
// 2. L'écrire en CII par le générateur de l'application (blocs recopiés de src/lib : montantsFacture,
//    statutTva, factureCii) — le fichier que factureCii.test.ts fait juger par le validateur officiel de
//    la norme EN 16931. Super PDP ne convertit plus rien : ce qui part est ce que les tests ont jugé.
// 3. Le faire valider par le schematron de Super PDP (POST /validation_reports) AVANT tout envoi réel —
//    un envoi une fois transmis part réellement vers le client, aucune annulation possible (seul un
//    avoir corrige). Mieux vaut un rejet synchrone et clair ici qu'un rejet découvert bien plus tard.
// 4. Réserver la transmission (transmissions_factures, canal superpdp) : une seule active par facture,
//    tous canaux confondus — ni deux clics ni un dépôt par la plateforme du client ne la transmettent
//    deux fois.
// 5. Transmettre (POST /invoices) — retourne un id Super PDP, mis en file d'attente asynchrone. Une
//    issue inconnue (pas de réponse, un 5xx, un 2xx sans id) laisse la transmission « envoi » : la
//    facture est peut-être partie, et repartir la transmettrait deux fois.
// 6. Relire le statut (GET /invoices/{id}) juste après l'envoi, et à la demande ensuite (action
//    "actualiser") — l'historique complet des invoice_events est conservé (voir migration
//    superpdp_emission_factures). L'envoi initial (200 OK) ne dit rien du sort réel de la facture.
//
// Deux actions (voir payload.action) :
// - "envoyer" : juge, écrit, valide, réserve et transmet une facture validée pas encore transmise.
// - "actualiser" : relit le statut d'une facture déjà transmise et met à jour son historique.
//
// Qui peut quoi (`QUI_PEUT_QUOI`, espace client, étape P3) : les deux actions au cabinet du dossier et au client dont
// l'accès porte la case « Ventes », lus avec le jeton de l'appelant (bloc droitsDeLAppelant) avant toute lecture de la
// facture et des identifiants ; la transmission réservée garde le compte qui l'a demandée (`cree_par`).
//
// Les journaux ne portent ni le fichier transmis ni la raison d'un refus, qui revient à l'écran du
// cabinet : des codes de retour, des nombres et, pour une erreur inattendue, son message.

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

const SUPERPDP_ENDPOINT = "https://api.superpdp.tech"

/** Un champ du corps qui se lit comme un texte : un texte, ou rien (absent, nul — « requis » le refuse ensuite). */
function texteOuAbsent(valeur: unknown): valeur is string | null | undefined {
  return valeur == null || typeof valeur === "string"
}

// Le dossier et la facture se désignent par un identifiant de la forme d'un UUID, jugé avec le corps, avant les droits (revue
// de sécurité du 12/12/2026) : un texte quelconque partait dans la requête à la base, et le refus du cast se lisait comme une
// panne (503). Comme plateforme-agreee.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// QUI PEUT QUOI (conception de l'espace client, §3.5) : le droit que chaque action exige — « ventes », le cabinet du
// dossier ou un accès client qui porte la case « Ventes » ; « cabinet », le cabinet seul. Un changement de décision est
// une ligne.
const QUI_PEUT_QUOI: Readonly<Record<string, DroitExige>> = {
  envoyer: "ventes",
  actualiser: "ventes",
}

// LA CASE « DÉJÀ PAYÉE » (MANQ2-Q1 (A)) : elle vit dans une colonne de `factures_emises` que la migration PRÉPARÉE n° 44
// (`facture_deja_payee`) pose, pas encore appliquée : la constante est baissée, et la lecture de la facture ne la nomme pas — le
// générateur lit alors toute facture sans la case, sous le cadre d'hier (B1, S1, M1 ; B4, S4, M4 après acompte). Levée avec
// `FACTURE_DEJA_PAYEE_PREVUE` (src/lib/factureDejaPayee.ts), que `copiesFacturation.test.ts` lui lie, la migration en base : la
// fonction se redéploie avec elle — non redéployée, une facture cochée partirait sous le cadre d'hier. Elle se baisse, la
// fonction redéployée, AVANT tout retour de la migration (elle lirait une colonne absente).
const FACTURE_DEJA_PAYEE_EN_BASE = false

// La facture telle que le générateur la lit, avec l'émetteur qu'elle a figé, la facture qu'un avoir corrige et son
// identifiant chez Super PDP.
const COLONNES_FACTURE = "id, numero, statut, type, facture_origine_id, date_emission, date_echeance, tiers_nom, tiers_adresse, " +
  "tiers_siret, montant_ht, montant_tva, montant_ttc, mentions_legales, type_client, tiers_siren, " +
  "tiers_adresse_electronique, code_service, numero_engagement, nature_operation, date_prestation, periode_debut, " +
  "periode_fin, livraison_adresse, livraison_code_postal, livraison_ville, livraison_pays, option_debits, emetteur_nom, " +
  "emetteur_siret, emetteur_adresse, superpdp_invoice_id, mentions_figees, statut_tva, article_exoneration, " +
  "numero_tva_attribue, numero_tva_imprime, moyen_prefere, escompte, penalites, iban_imprime, bic_imprime, titulaire_imprime, " +
  "denomination_imprimee"
  + (FACTURE_DEJA_PAYEE_EN_BASE ? ", deja_payee" : "")
type FactureLue = FactureEnBase & { id: string; facture_origine_id: string | null; superpdp_invoice_id: number | null }
interface InvoiceEvent { id: number; status_code: string; status_text: string; created_at: string }

// L'ACOMPTE D'UN DEVIS (P5b4a) : la marque d'acompte d'une facture et les reprises de ses lignes vivent dans des colonnes
// que la migration `acomptes_des_devis` pose, en production : la constante est levée, et la fonction les lit. Baissée, elle
// ne les nommerait dans aucune lecture et passerait SANS_ACOMPTE_CII — sa lecture et son CII d'avant la migration, que le
// harnais rejoue encore (`acomptesBaisses`, src/test/fonctionsEdge.ts). Cette constante suit `ACOMPTES_PREVUS`
// (src/lib/devis.ts) : `copiesFacturation.test.ts` les lie.
const ACOMPTES_EN_BASE = true

// LA REMISE D'UNE LIGNE (RL4, MANQ2-Q3 (A)) : son montant et son motif vivent dans deux colonnes de `facture_lignes` que la
// migration PRÉPARÉE n° 42 (`remises_des_lignes`) pose, pas encore appliquée : la constante est baissée, et la lecture des
// lignes ne les nomme pas — le générateur lit alors chaque ligne sans remise, son fichier d'aujourd'hui. Levée avec
// `REMISES_DES_LIGNES_PREVUES` (src/lib/remiseParLigne.ts), que `copiesFacturation.test.ts` lui lie : la 42 collée le 10/12/2026
// (311), levée ; la fonction se redéploie avec elle. Une ligne remisée lue sans sa remise ne partirait pas : son en-tête, net, ne se
// retrouverait pas dans des lignes brutes (`refusEmission`).
const REMISES_DES_LIGNES_EN_BASE = true
const COLONNES_DES_LIGNES = "ordre, designation, quantite, prix_unitaire_ht, taux_tva, unite, reference"
  + (REMISES_DES_LIGNES_EN_BASE ? ", remise_centimes, remise_motif" : "")

// La marque d'acompte de la facture et la date de son versement, celle de la facture qu'un avoir corrige, les reprises de
// ses lignes et les factures d'acompte qu'elles citent, relues une à une : un échec de lecture rend son message, et une
// valeur qui manque est illisible, jamais un « non » (`acompteLu`, puis `refusEmission`).
async function acompteDeLaFacture(
  admin: ReturnType<typeof createClient>,
  dossierId: string,
  factureId: string,
  origineId: string | null,
): Promise<AcompteCii | { erreur: string }> {
  if (!ACOMPTES_EN_BASE) return SANS_ACOMPTE_CII
  const { data: marque, error: erreurMarque } = await admin.from("factures_emises")
    .select("acompte, date_versement_acompte").eq("id", factureId).eq("dossier_id", dossierId).maybeSingle()
  if (erreurMarque || !marque) {
    return { erreur: `La marque d'acompte de la facture n'a pas pu être lue (${erreurMarque ? citationDeLErreur(erreurMarque) : "facture introuvable"}).` }
  }
  const { data: lignes, error: erreurLignes, count } = await admin.from("facture_lignes")
    .select("ordre, reprise_facture_id", { count: "exact" }).eq("facture_id", factureId).order("ordre")
  if (erreurLignes || !lignes || count !== lignes.length) {
    return { erreur: `Les reprises d'acompte de la facture n'ont pas pu être lues${erreurLignes ? ` (${citationDeLErreur(erreurLignes)})` : " en entier"}.` }
  }
  let origine: { acompte?: unknown } | null = null
  if (origineId) {
    const { data, error } = await admin.from("factures_emises")
      .select("acompte").eq("id", origineId).eq("dossier_id", dossierId).maybeSingle()
    if (error) return { erreur: `La marque d'acompte de la facture corrigée n'a pas pu être lue (${citationDeLErreur(error)}).` }
    origine = data
  }
  const repris: { id: string; numero: string | null; date_emission: string; acompte?: unknown }[] = []
  const ids = new Set(lignes.map((l) => l.reprise_facture_id).filter((id): id is string => typeof id === "string"))
  for (const id of ids) {
    const { data, error } = await admin.from("factures_emises")
      .select("id, numero, date_emission, acompte").eq("id", id).eq("dossier_id", dossierId).maybeSingle()
    if (error) return { erreur: `Une facture d'acompte reprise n'a pas pu être lue (${citationDeLErreur(error)}).` }
    if (data) repris.push(data)
  }
  return acompteLu(marque, lignes, origine, repris)
}

// ── DÉBUT RÉSEAU SUPER PDP ───────────────────────────────────────────────────────────────────────────────────────────
// LE MUR DU RÉSEAU (relecture adverse du 12/12/2026, comme plateforme-agreee et superpdp-sync). Seul l'envoi avait un délai :
// le jeton, la validation et le statut n'en avaient pas, et aucune action n'avait de mur. Super PDP lente, l'envoi partait après
// deux minutes, et la fonction, coupée à 150 s pendant l'envoi ou juste après, laissait une transmission réservée dont personne
// ne saurait l'issue. Chaque appel dure donc 25 s au plus, aucun ne
// part après 120 s depuis le début de la requête, ni n'en dépasse le reste ; une réponse se lit sous deux mégaoctets (un détail
// de facture en tient quelques dizaines de kilo-octets), au-delà elle est « trop lourde », jamais lue en entier. Ce qui ne
// répond pas se dit sans réponse — jamais le message d'une exception, ni le corps de la réponse, qui ne reviennent pas à l'écran.
const DELAI_APPEL_MS = 25_000
const MUR_DU_RESEAU_MS = 120_000
const RESTE_MINIMAL_D_UN_APPEL_MS = 1_000
const MAX_JSON_OCTETS = 2 * 1024 * 1024

type ReponseSuperPdp = { statut: number; corps: unknown } | { statut: number; tropLourd: true } | { sansReponse: true }

async function corpsBorne(reponse: Response, max: number): Promise<Uint8Array | null> {
  const annonce = Number(reponse.headers.get("content-length") ?? "")
  if (Number.isFinite(annonce) && annonce > max) {
    try {
      await reponse.body?.cancel()
    } catch {
      // Un flux déjà interrompu ne retient rien.
    }
    return null
  }
  if (!reponse.body) return new Uint8Array(0)
  const lecteur = reponse.body.getReader()
  const morceaux: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await lecteur.read()
    if (done) break
    total += value.length
    if (total > max) {
      try {
        await lecteur.cancel()
      } catch {
        // Idem.
      }
      return null
    }
    morceaux.push(value)
  }
  const octets = new Uint8Array(total)
  let position = 0
  for (const morceau of morceaux) {
    octets.set(morceau, position)
    position += morceau.length
  }
  return octets
}

/** Un appel à Super PDP sous le mur : `echeance`, l'instant (horloge de la fonction) après lequel plus rien ne part. */
async function appelerSuperPdp(url: string | URL, init: RequestInit, echeance: number): Promise<ReponseSuperPdp> {
  const reste = echeance - Date.now()
  if (!(reste >= RESTE_MINIMAL_D_UN_APPEL_MS)) return { sansReponse: true }
  try {
    const reponse = await fetch(url, { ...init, signal: AbortSignal.timeout(Math.min(DELAI_APPEL_MS, reste)) })
    const octets = await corpsBorne(reponse, MAX_JSON_OCTETS)
    if (octets === null) return { statut: reponse.status, tropLourd: true }
    let corps: unknown = null
    try {
      corps = octets.length === 0 ? null : JSON.parse(new TextDecoder().decode(octets))
    } catch {
      corps = null
    }
    return { statut: reponse.status, corps }
  } catch {
    return { sansReponse: true }
  }
}

/** Ce qu'une réponse qui n'est pas celle attendue dit à l'écran : son statut, jamais son corps. */
function refusDeSuperPdp(quoi: string, r: ReponseSuperPdp): { statut: 502 | 504; error: string } {
  if ("sansReponse" in r) return { statut: 504, error: `Super PDP n'a pas répondu à temps (${quoi}).` }
  if ("tropLourd" in r) return { statut: 502, error: `Super PDP a rendu une réponse trop lourde (${quoi}, plus de deux mégaoctets).` }
  return { statut: 502, error: `Super PDP a répondu ${r.statut} (${quoi}).` }
}

/**
 * Le jeton de l'application du dossier. Un refus ne rend que son statut et ce qu'il faut vérifier : la raison que Super PDP
 * donne (`error_description`, en anglais) ne revient ni à l'écran ni au journal.
 */
async function obtenirToken(clientId: string, clientSecret: string, echeance: number): Promise<{ jeton: string } | { statut: 502 | 504; error: string }> {
  const r = await appelerSuperPdp(`${SUPERPDP_ENDPOINT}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret }).toString(),
  }, echeance)
  const jeton = "corps" in r ? (r.corps as { access_token?: unknown } | null)?.access_token : undefined
  if ("corps" in r && r.statut === 200 && typeof jeton === "string" && jeton !== "") return { jeton }
  if ("corps" in r && (r.statut === 400 || r.statut === 401)) {
    return { statut: 502, error: `Super PDP a refusé les identifiants du dossier (${r.statut}) : vérifiez le client_id et le client_secret.` }
  }
  return refusDeSuperPdp("jeton", r)
}
// ── FIN RÉSEAU SUPER PDP ─────────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT ENVOI ─────────────────────────────────────────────────────────────────────────────────
// Ce que la réponse de Super PDP à l'envoi (POST /v1.beta/invoices) permet de dire. Un 2xx qui rend un id entier est
// un envoi. Un refus 4xx n'a rien envoyé : Super PDP rend alors {http_status_code, message} ; depuis EDGE-TIERS (A) (décision
// du cabinet du 14/12/2026), son message — un texte anglais écrit par un tiers — ne passe plus : la transmission et l'écran
// disent une phrase française et le statut seul, le journal le statut (la règle du lot 4 : jamais le message d'un
// prestataire). La raison se lit sur Super PDP. Tout le reste —
// pas de réponse, une réponse coupée, un 5xx, un 2xx sans id — laisse l'issue INCONNUE : la transmission reste
// « envoi », et la facture ne repart pas sans qu'on ait vérifié sur Super PDP qu'elle n'y est pas.
const HOTE_SUPERPDP = "api.superpdp.tech"
const DELAI_ENVOI_MS = 25_000

/** Le jour à Paris : une facture ne se date pas dans l'avenir, et la fonction tourne en UTC. */
function dateDeParis(ms: number): string {
  const parties = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(ms))
  const partie = (type: string) => parties.find((p) => p.type === type)?.value ?? ""
  return `${partie("year")}-${partie("month")}-${partie("day")}`
}

async function empreinteSha256(octets: Uint8Array<ArrayBuffer>): Promise<string> {
  const condensat = new Uint8Array(await crypto.subtle.digest("SHA-256", octets))
  return [...condensat].map((o) => o.toString(16).padStart(2, "0")).join("")
}

function issueDeLEnvoi(statut: number, corps: unknown):
  | { etat: "depose"; id: number; detail: null }
  | { etat: "echec" | "envoi"; detail: string } {
  if (statut >= 200 && statut < 300) {
    const id = (corps as { id?: unknown } | null)?.id
    if (typeof id === "number" && Number.isSafeInteger(id) && id > 0) return { etat: "depose", id, detail: null }
    return {
      etat: "envoi",
      detail: `Super PDP a répondu ${statut} sans identifiant de facture : elle est peut-être partie. Vérifiez sur Super PDP avant toute nouvelle tentative.`,
    }
  }
  if (statut >= 400 && statut < 500) {
    return {
      etat: "echec",
      detail: `Super PDP a refusé la facture (statut ${statut}). Rien n'a été envoyé : la raison du refus se lit sur Super PDP.`,
    }
  }
  return {
    etat: "envoi",
    detail: `${statut === 0 ? "Super PDP n'a pas répondu à temps" : `Super PDP a répondu ${statut}`} : la facture est peut-être ` +
      "partie. Vérifiez sur Super PDP avant toute nouvelle tentative.",
  }
}
// ── FIN ENVOI ───────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT SUIVI ─────────────────────────────────────────────────────────────────────────────────
// Ce que l'historique d'une facture chez Super PDP dit de sa transmission. Les codes « fr: » sont ceux que publient les
// spécifications externes de la DGFiP : le statut d'une facture (§ 3.6.4, tableau 8) — 213 « Rejetée », un contrôle de
// la plateforme d'émission ou de réception a trouvé une anomalie ; 202 « Reçue par la plateforme » du destinataire, et
// tout ce qui la suit — et celui d'un flux (§ 3.4.4, tableau 2) : 501 « Irrecevable ». Un rejet rend la transmission
// REJETÉE ; une réception la rend ACCEPTÉE, et ce qu'en fait l'acheteur (approuvée, refusée, encaissée) se lit dans
// l'historique, pas sur elle. Un code propre à Super PDP ne décide que s'il est sans ambiguïté : « api:invalid », la
// facture rejetée avant l'envoi. Tout le reste — déposée, émise, un code inconnu — la laisse déposée.
const REJETS_SUPERPDP = new Set(["fr:213", "fr:501", "api:invalid"])
const RECEPTIONS_SUPERPDP = new Set([
  "fr:202", "fr:203", "fr:204", "fr:205", "fr:206", "fr:207", "fr:208", "fr:209", "fr:210", "fr:211", "fr:212",
])

function suiteDeLHistorique(evenements: { id: number; status_code: string; status_text: string }[]):
  { etat: "accepte" | "rejete"; detail: string | null } | null {
  const tries = [...evenements].sort((a, b) => a.id - b.id)
  // Un rejet l'emporte sur une réception, quel que soit leur ordre : une facture rejetée s'annule par un avoir interne.
  const rejet = tries.find((e) => REJETS_SUPERPDP.has(e.status_code))
  if (rejet) {
    const texte = typeof rejet.status_text === "string"
      ? rejet.status_text.replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim().slice(0, 300)
      : ""
    return { etat: "rejete", detail: `Super PDP : ${rejet.status_code}${texte ? ` — ${texte}` : ""}.` }
  }
  return tries.some((e) => RECEPTIONS_SUPERPDP.has(e.status_code)) ? { etat: "accepte", detail: null } : null
}
// ── FIN SUIVI ───────────────────────────────────────────────────────────────────────────────────

// Les trois types que les blocs du générateur nomment, déclarés comme src/lib/types.ts les déclare
// (copiesFacturation.test.ts le vérifie).
type StatutTva = 'redevable' | 'franchise' | 'exonere'
type ArticleExoneration = 'cgi_261_4_1' | 'cgi_261_4_4_a' | 'cgi_261_4_4_b' | 'cgi_261_c_2'
type NatureOperation = 'biens' | 'services' | 'mixte'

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

// ── DÉBUT COPIE statutTva ────────────────────────────────────────────────────────────────────────────────────────────
// Ce bloc est recopié AU CARACTÈRE PRÈS dans les Edge Functions qui transmettent une facture (superpdp-emit,
// plateforme-agreee) : le générateur de la facture électronique, qu'elles recopient aussi, en tire le motif d'une
// ligne à 0 % et le refus d'une ligne taxée. `copiesFacturation.test.ts` compare chaque copie à celui-ci et l'exécute.

export interface Exoneration {
  code: ArticleExoneration
  // Ce que l'article exonère, pour la liste de choix.
  objet: string
  // La disposition, telle qu'une facture la cite.
  reference: string
  // La mention de la facture : la référence de la disposition qui exonère (CGI, ann. II, art. 242 nonies A).
  mention: string
  // Le code du motif d'exonération (BT-121 de la norme EN 16931), dans la liste VATEX que la France a complétée. La
  // facture électronique (factureCii.ts) transmet le code ET le texte, et le validateur officiel de la norme les accepte.
  vatex: string
}

// La liste fermée de la base (`dossiers_article_exoneration_check`) : `statutTva.test.ts` la confronte à la
// migration exportée. Un article qui n'y est pas se saisit à la main sur la facture.
export const EXONERATIONS: readonly Exoneration[] = [
  {
    code: 'cgi_261_4_1',
    objet: 'Soins dispensés par les professions médicales et paramédicales',
    reference: 'art. 261, 4, 1° du CGI',
    mention: 'Exonération de TVA, art. 261, 4, 1° du CGI.',
    vatex: 'VATEX-FR-CGI261-4',
  },
  {
    code: 'cgi_261_4_4_a',
    objet: 'Enseignement scolaire ou universitaire, formation professionnelle continue',
    reference: 'art. 261, 4, 4° a du CGI',
    mention: 'Exonération de TVA, art. 261, 4, 4° a du CGI.',
    vatex: 'VATEX-FR-CGI261-4',
  },
  {
    code: 'cgi_261_4_4_b',
    objet: 'Cours particuliers donnés par une personne physique à ses élèves',
    reference: 'art. 261, 4, 4° b du CGI',
    mention: 'Exonération de TVA, art. 261, 4, 4° b du CGI.',
    vatex: 'VATEX-FR-CGI261-4',
  },
  {
    code: 'cgi_261_c_2',
    objet: 'Assurance et réassurance, courtage et intermédiation en assurance',
    reference: 'art. 261 C, 2° du CGI',
    mention: 'Exonération de TVA, art. 261 C, 2° du CGI.',
    vatex: 'VATEX-FR-CGI261C-2',
  },
]

export function exonerationDe(article: ArticleExoneration | null): Exoneration | null {
  return article == null ? null : EXONERATIONS.find((e) => e.code === article) ?? null
}

export const MENTION_FRANCHISE = 'TVA non applicable, art. 293 B du CGI.'
export const VATEX_FRANCHISE = 'VATEX-FR-FRANCHISE'

export interface MotifExoneration {
  // La catégorie de TVA de la ligne (BT-151) : E, exonérée — la franchise en base comprise, dans la norme.
  categorie: 'E'
  code: string
  texte: string
}

// Le motif d'une ligne à 0 % qu'on transmet à une plateforme (BT-120, BT-121), ou la raison de ne pas la
// transmettre : un motif faux part dans une facture que l'administration reçoit, et ne se reprend que par un avoir.
export function motifExoneration(
  statut: StatutTva | null, article: ArticleExoneration | null,
): { motif: MotifExoneration; refus: null } | { motif: null; refus: string } {
  if (statut == null) {
    return { motif: null, refus: 'Le statut de TVA du dossier est à préciser : à choisir dans l’onglet TVA du dossier avant de transmettre une facture.' }
  }
  if (statut === 'franchise') {
    return { motif: { categorie: 'E', code: VATEX_FRANCHISE, texte: MENTION_FRANCHISE }, refus: null }
  }
  const exoneration = exonerationDe(article)
  if (exoneration) {
    return { motif: { categorie: 'E', code: exoneration.vatex, texte: exoneration.mention }, refus: null }
  }
  return {
    motif: null,
    refus: statut === 'exonere'
      ? 'Le dossier est exonéré sans article d’exonération : l’article est à choisir dans l’onglet TVA du dossier avant de transmettre une facture à 0 %.'
      : 'Une ligne à 0 % d’un dossier redevable demande l’article de son exonération : à choisir dans l’onglet TVA du dossier, ou le taux est à corriger.',
  }
}

// Une ligne qui porte de la TVA sur la facture d'un dossier qui n'en facture pas. Toute personne qui mentionne la
// TVA sur une facture en devient redevable du seul fait de l'avoir facturée (CGI, art. 283, 3) : c'est une
// facture à corriger par un avoir, pas à transmettre.
export function refusTauxPositif(statut: StatutTva | null, taux: number): string | null {
  if (taux <= 0) return null
  const tauxLu = `${String(taux).replace('.', ',')}\u00a0%`
  if (statut === 'franchise') {
    return `Un dossier en franchise en base ne facture pas de TVA : une ligne à ${tauxLu} la rendrait due (art. 283, 3 du CGI). `
      + 'S’il a dépassé les seuils de la franchise, il est redevable : son statut de TVA est à changer.'
  }
  if (statut === 'exonere') {
    return `Un dossier exonéré ne facture pas de TVA : une ligne à ${tauxLu} la rendrait due (art. 283, 3 du CGI). `
      + 'Si une partie de son activité est taxable, il est redevable, avec l’article de son exonération.'
  }
  return null
}
// ── FIN COPIE statutTva ──────────────────────────────────────────────────────────────────────────────────────────────

// LE NOM QUE LA FACTURE IMPRIME POUR SON ÉMETTEUR (FACT-Q5 (A), réponse du cabinet du 27/11/2026) : le nom du vendeur (BT-27)
// d'une facture figée est la dénomination qu'elle a figée, celle que le papier imprime, et non le nom interne du dossier
// recopié dans `emetteur_nom` ; le générateur (`donneesDeLaFacture`) le prend de ce bloc, copié de src/lib/nomDeLEmetteur.ts
// au caractère près (copiesFacturation.test.ts, nomDeLEmetteurCopie.test.ts). Une facture d'avant s'écrit comme hier.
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

// ── DÉBUT COPIE factureCii ───────────────────────────────────────────────────────────────────────────────────────────
// Ce bloc est recopié AU CARACTÈRE PRÈS dans les Edge Functions qui transmettent une facture (superpdp-emit,
// plateforme-agreee), après ceux de montantsFacture.ts, de remiseParLigne.ts et de statutTva.ts : elles sont auto-portées, et ce qu'elles
// transmettent doit être le fichier que les tests de ce module ont passé au validateur officiel. Il ne nomme rien
// d'autre hors de lui que trois types, que chaque fonction déclare comme types.ts les déclare (StatutTva,
// ArticleExoneration, NatureOperation). `copiesFacturation.test.ts` compare chaque copie à celui-ci et l'exécute.

export const PROFIL_EN16931 = 'urn:cen.eu:en16931:2017'

// L'unité « pièce » de la recommandation 20 de la CEE-ONU : l'application ne distingue pas encore les unités par ligne
// (une heure, un kilogramme), et la règle BR-23 en exige une sur chaque ligne.
export const UNITE_GENERIQUE = 'C62'

// Les taux que la DGFiP admet (règle G1.24), en pour cent.
export const TAUX_ADMIS: readonly number[] = [0, 0.9, 1.05, 1.75, 2.1, 5.5, 7, 8.5, 9.2, 9.6, 10, 13, 19.6, 20, 20.6]

// L'adresse électronique d'une partie dans l'annuaire de la facturation électronique : le schéma « FRCTC electronic
// address » (0225 de la liste ISO 6523, que l'annexe 7 de la DGFiP ajoute), dont la valeur est le SIREN, puis au besoin
// le SIRET, un code de routage ou un suffixe, séparés par « _ » (règles G1.93, G1.95 et G1.115).
export const SCHEMA_ADRESSE_ELECTRONIQUE = '0225'
const SCHEMA_SIREN = '0002'
const SCHEMA_SIRET = '0009'

const NS = {
  rsm: 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100',
  qdt: 'urn:un:unece:uncefact:data:standard:QualifiedDataType:100',
  ram: 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100',
  udt: 'urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100',
} as const

export interface VendeurCii {
  // L'identité de l'émetteur, telle que la facture l'a figée à sa validation (emetteur_nom, emetteur_siret,
  // emetteur_adresse) — jamais celle d'aujourd'hui.
  nom: string | null
  siret: string | null
  adresse: string | null
  // Le numéro de TVA intracommunautaire du dossier (BT-31). Celui d'un dossier redevable se calcule sur son SIREN
  // (`numeroTvaFrancais`) ; un dossier en franchise ou exonéré n'en a pas toujours un : il se calcule de même quand le
  // cabinet a dit qu'il en a un (`numero_tva_attribue`), et le module ne l'invente jamais.
  numeroTva: string | null
  // Le cabinet a dit que ce dossier en franchise ou exonéré a un numéro de TVA (la case de l'onglet TVA) : s'il manque
  // encore, c'est qu'il ne se calcule pas, et ce n'est plus la case qui se réclame.
  numeroTvaAttribue: boolean
  statutTva: StatutTva | null
  articleExoneration: ArticleExoneration | null
}

export interface OrigineCii {
  numero: string | null
  date_emission: string
}

// Une ligne de la facture (`facture_lignes`), telle que le générateur la lit.
export interface LigneCii {
  ordre: number
  designation: string
  quantite: number
  prix_unitaire_ht: number
  taux_tva: number
  // Sa provenance, figée avec la facture (étape A7a) : l'unité (BT-130, un code de la recommandation 20 de la CEE-ONU, la
  // liste fermée des articles) et la référence de l'article (BT-155). Le générateur ne les lit que d'une facture qui a
  // figé ses mentions (`mentions_figees`) ; nulles, ou absentes d'une lecture d'avant, elles ne changent rien.
  unite?: string | null
  reference?: string | null
  // La remise de la ligne (MANQ2-Q3 (A), RL4 ; docs/conceptions/68-remise-par-ligne.md) : un nombre entier de centimes,
  // positif dans le sens du document, et son motif, que la base pose ensemble et fige avec la facture (préparée n° 42,
  // `remises_des_lignes`). FACULTATIVES : nulles, ou absentes d'une lecture qui ne les nomme pas, aucune remise — et la ligne
  // s'écrit à l'octet près comme hier. Posées, la ligne porte son BG-27 et son net (BT-131), calculé par
  // `centimesDeLaLigneRemisee` (bloc remiseParLigne), jamais autrement.
  remise_centimes?: number | null
  remise_motif?: string | null
}

// La facture (`factures_emises`), telle que le générateur la lit : les colonnes dont il se sert, sous leurs types en
// base. FactureEmise (types.ts) en porte d'autres, et le compilateur vérifie qu'elle se lit comme celle-ci
// (copiesFacturation.test.ts) : une valeur ajoutée à l'une de ses listes fermées ne passerait pas ici en silence.
export interface FactureCii {
  numero: string | null
  statut: 'brouillon' | 'validee'
  type: 'facture' | 'avoir'
  date_emission: string
  date_echeance: string | null
  tiers_nom: string
  tiers_adresse: string | null
  tiers_siret: string | null
  montant_ht: number
  montant_tva: number
  montant_ttc: number
  mentions_legales: string | null
  type_client: 'assujetti' | 'organisme_public' | 'non_assujetti' | 'etranger' | null
  tiers_siren: string | null
  tiers_adresse_electronique: string | null
  code_service: string | null
  numero_engagement: string | null
  nature_operation: NatureOperation | null
  date_prestation: string | null
  periode_debut: string | null
  periode_fin: string | null
  livraison_adresse: string | null
  livraison_code_postal: string | null
  livraison_ville: string | null
  livraison_pays: string | null
  option_debits: boolean | null
  // CE QUE LA FACTURE A FIGÉ À SA VALIDATION (étape A7a, en base depuis le 29/10/2026 ; le CII les lit depuis A7c) : vrai
  // seulement sur une facture validée depuis, qui porte alors son statut et son numéro de TVA, ses conditions de paiement
  // et le RIB confirmé du jour. Une facture d'avant a `mentions_figees` faux et le reste nul, et s'écrit comme hier, à
  // l'octet près. FACULTATIVES, comme dans FactureEmise : une lecture qui ne les porte pas n'a rien figé.
  mentions_figees?: boolean
  statut_tva?: StatutTva | null
  article_exoneration?: ArticleExoneration | null
  numero_tva_attribue?: boolean | null
  numero_tva_imprime?: string | null
  // Un des moyens de `parametres_facturation_moyen_prefere_check` (MOYENS_DE_PAIEMENT_CII).
  moyen_prefere?: string | null
  escompte?: string | null
  penalites?: string | null
  iban_imprime?: string | null
  bic_imprime?: string | null
  titulaire_imprime?: string | null
  // La dénomination que la facture a figée (A7a), que le papier imprime pour l'émetteur : le nom du vendeur (BT-27) d'une
  // facture figée depuis FACT-Q5, par la règle de l'aperçu et de l'e-mail (`nomDeLEmetteur`, bloc copié à côté de celui-ci).
  denomination_imprimee?: string | null
  // LA CASE « DÉJÀ PAYÉE » (MANQ2-Q1 (A) ; migration n° 44 `facture_deja_payee`, préparée, pas appliquée) : vraie, la facture
  // est payée à son émission, et elle part sous le cadre B2, S2 ou M2 (`CADRES_DEJA_PAYEE`). FACULTATIVE : une lecture qui ne
  // la porte pas — les fonctions ne la nomment que sous `FACTURE_DEJA_PAYEE_EN_BASE` — n'a rien dit, et la facture part sous
  // le cadre d'hier, à l'octet près.
  deja_payee?: boolean | null
}

// ── Ce que la facture a figé : ses conditions de paiement (étape A7c) ───────────────────────────────────────────────
// L'aperçu imprimé (lib/mentionsFigeesVue.ts, `ceQueLaFactureImprime`) et le CII les composent par cette seule fonction :
// le texte que l'acheteur lit sur le papier est celui qu'il reçoit dans le fichier.

// L'indemnité forfaitaire pour frais de recouvrement : un montant que la loi fixe (C. com., art. D441-5), qu'aucun paramètre
// ne porte ; elle se dit, comme l'escompte et les pénalités, d'une facture à un professionnel (C. com., art. L441-9, I).
export const INDEMNITE_DE_RECOUVREMENT = 'Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : 40 € '
  + '(C. com., art. D441-5).'

// Les moyens de paiement d'un dossier (`parametres_facturation_moyen_prefere_check`), sous le libellé de l'écran
// (MOYENS_ENCAISSEMENT d'encaissementsFactures.ts, que factureCii.test.ts confronte à celui-ci) et le code UNTDID 4461 que
// le CII en transmet (BT-81 ; règle BR-CL-16 des artefacts EN 16931 v1.3.16, qui en tient la liste). Le virement est
// SEPA (58 : un IBAN figé est celui d'un compte de la zone) ; l'effet de commerce, la lettre de change que le créancier
// tire sur son débiteur (70) ; la compensation, celle entre partenaires (97) ; « autre » n'en désigne aucun (1).
export const MOYENS_DE_PAIEMENT_CII: Readonly<Record<string, { libelle: string; code: string }>> = Object.freeze({
  virement: { libelle: 'Virement', code: '58' },
  cheque: { libelle: 'Chèque', code: '20' },
  carte: { libelle: 'Carte bancaire', code: '48' },
  prelevement: { libelle: 'Prélèvement', code: '59' },
  especes: { libelle: 'Espèces', code: '10' },
  effet: { libelle: 'Effet de commerce', code: '70' },
  compensation: { libelle: 'Compensation', code: '97' },
  autre: { libelle: 'Autre', code: '1' },
})

// Le code « instrument non défini » (UNTDID 4461) : un RIB figé sans moyen préféré ne dit pas comment payer.
const MOYEN_NON_DEFINI = '1'

export interface ConditionsFigees {
  // Chacune est le texte imprimé, ou nulle quand la facture ne le porte pas.
  moyen: string | null
  escompte: string | null
  penalites: string | null
  indemnite: string | null
}

/**
 * Les conditions de paiement qu'une facture qui a figé ses mentions imprime, de ses seules colonnes : le moyen préféré,
 * puis, à un professionnel (une entreprise assujettie ou un organisme public), l'escompte, les pénalités et l'indemnité
 * forfaitaire. Un texte vide n'est pas imprimé.
 */
export function conditionsFigees(
  f: Pick<FactureCii, 'type_client' | 'moyen_prefere' | 'escompte' | 'penalites'>,
): ConditionsFigees {
  const professionnel = f.type_client === 'assujetti' || f.type_client === 'organisme_public'
  const texte = (t: string | null | undefined) => (t == null || t === '' ? null : t)
  const moyen = f.moyen_prefere ? MOYENS_DE_PAIEMENT_CII[f.moyen_prefere]?.libelle ?? f.moyen_prefere : null
  return {
    moyen: moyen ? `Moyen de paiement préféré : ${moyen.toLowerCase()}.` : null,
    escompte: professionnel ? texte(f.escompte) : null,
    penalites: professionnel ? texte(f.penalites) : null,
    indemnite: professionnel ? INDEMNITE_DE_RECOUVREMENT : null,
  }
}

// ── L'acompte d'un devis (étape P5b4a ; conception : HISTORIQUE.md, « L'ACOMPTE D'UN DEVIS : LA CONCEPTION (P5B) ») ──
// La migration `acomptes_des_devis` marque la facture d'acompte (`factures_emises.acompte`, figée, jamais un avoir ; la
// date de son versement, `date_versement_acompte`, nulle le jour de la facture) et chaque ligne de la facture FINALE qui
// en reprend une, au signe opposé (`facture_lignes.reprise_facture_id`). Sources : annexe 7 v1.9 des spécifications
// externes de la DGFiP, G1.01 (386, la facture d'acompte ; 503, son avoir), G1.02 (B4, S4, M4 : « facture définitive
// après acompte »), G1.60 (ni 386 ni 503 sous ces cadres) ; annexe 1 v1.2, BT-9 (« date de versement en cas
// d'acompte ») et BG-3 (la facture finale faisant référence aux factures de pré-paiement).
//
// UN SEUL BG-3 PASSE LE SCHÉMA : le schéma CII D16B de la norme (artefacts de validation 1.3.16, HeaderTradeSettlementType)
// n'admet qu'un `InvoiceReferencedDocument` d'en-tête, quand le modèle sémantique en admet plusieurs et le format F1 D22B
// de la DGFiP aussi. La finale cite donc en BG-3 le plus ancien des acomptes qu'elle reprend, et TOUS dans ses conditions
// de paiement (BT-20) comme dans ses lignes (« Reprise de l'acompte F… du … ») : la référence aux différentes factures
// d'acompte (BOI-TVA-DECLA-30-20-20-10, § 60) est dans le document.

/** Une facture d'acompte qu'une ligne de la finale reprend, telle que la base la rend : `acompte` nul s'il n'est pas lu. */
export interface FactureDAcompteCii {
  id: string
  numero: string | null
  date_emission: string
  acompte: boolean | null
}

/** Une ligne de la finale qui reprend un acompte : son rang en base, et la facture reprise (nulle : illisible). */
export interface RepriseCii {
  ordre: number
  factureId: string | null
}

/**
 * La marque d'acompte et les reprises d'une facture. Un paramètre OBLIGATOIRE du générateur : une fonction qui ne lit pas
 * ces colonnes (la base de production ne les a pas encore) passe `SANS_ACOMPTE_CII`, et la facture s'écrit comme hier.
 */
export interface AcompteCii {
  // La facture est-elle une facture d'acompte ? Nul : la marque n'est pas lue.
  acompte: boolean | null
  // La date du versement de l'acompte (BT-9), quand elle diffère de celle de la facture.
  dateVersement: string | null
  // L'avoir : la facture qu'il corrige est-elle une facture d'acompte ? Nul : pas lu ; faux hors d'un avoir.
  origineAcompte: boolean | null
  reprises: readonly RepriseCii[]
  // Les factures d'acompte que les reprises citent, lues une par une.
  acomptesRepris: readonly FactureDAcompteCii[]
}

/** Ni acompte ni reprise : ce que passe une fonction qui ne lit pas les colonnes de l'acompte. */
export const SANS_ACOMPTE_CII: AcompteCii = Object.freeze({
  acompte: false,
  dateVersement: null,
  origineAcompte: false,
  reprises: Object.freeze([]),
  acomptesRepris: Object.freeze([]),
})

/**
 * L'acompte d'une facture, tel que les lignes lues le portent. Une valeur qui n'a pas la forme de sa colonne (absente
 * de la lecture, ou d'un autre type) est ILLISIBLE, jamais un « non » : le générateur refuse alors de transmettre.
 */
export function acompteLu(
  facture: { acompte?: unknown; date_versement_acompte?: unknown },
  lignes: readonly { ordre: number; reprise_facture_id?: unknown }[],
  origine: { acompte?: unknown } | null,
  repris: readonly { id: string; numero: string | null; date_emission: string; acompte?: unknown }[],
): AcompteCii {
  const versement = facture.date_versement_acompte
  const versementLu = versement === null || typeof versement === 'string'
  return {
    acompte: typeof facture.acompte === 'boolean' && versementLu ? facture.acompte : null,
    dateVersement: typeof versement === 'string' ? versement : null,
    origineAcompte: origine === null ? false : typeof origine.acompte === 'boolean' ? origine.acompte : null,
    reprises: lignes
      .filter((l) => l.reprise_facture_id !== null)
      .map((l) => ({ ordre: l.ordre, factureId: typeof l.reprise_facture_id === 'string' ? l.reprise_facture_id : null })),
    acomptesRepris: repris.map((r) => ({
      id: r.id, numero: r.numero, date_emission: r.date_emission, acompte: typeof r.acompte === 'boolean' ? r.acompte : null,
    })),
  }
}

export interface DonneesCii {
  facture: FactureCii
  lignes: LigneCii[]
  vendeur: VendeurCii
  // La facture qu'un avoir corrige (règles BR-55 et G1.31 : son numéro, et sa date).
  origine: OrigineCii | null
  acompte: AcompteCii
  // AAAA-MM-JJ : une facture ne se date pas dans l'avenir (règle G1.07).
  aujourdHui: string
}

// ── Identifiants ───────────────────────────────────────────────────────────────────────────────────────────────────

// La clé de Luhn : le dernier chiffre d'un SIREN ou d'un SIRET contrôle les autres (INSEE). Elle attrape la faute de
// frappe que l'annuaire refuserait — après la transmission, et sans dire laquelle.
function luhn(chiffres: string): boolean {
  let somme = 0
  for (let i = 0; i < chiffres.length; i++) {
    let d = Number(chiffres[chiffres.length - 1 - i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    somme += d
  }
  return somme % 10 === 0
}

export function sirenValide(siren: string | null | undefined): siren is string {
  return siren != null && /^\d{9}$/.test(siren) && luhn(siren)
}

// Les établissements de La Poste (SIREN 356000000), trop nombreux pour la clé de Luhn, ont un SIRET dont la somme des
// chiffres est un multiple de 5 (INSEE) ; son siège (35600000000048) garde la clé de Luhn.
const SIEGE_DE_LA_POSTE = '35600000000048'

export function siretValide(siret: string | null | undefined): siret is string {
  if (siret == null || !/^\d{14}$/.test(siret)) return false
  if (siret.startsWith('356000000') && siret !== SIEGE_DE_LA_POSTE) {
    return [...siret].reduce((s, c) => s + Number(c), 0) % 5 === 0
  }
  return luhn(siret)
}

export function sirenDe(siret: string | null | undefined): string | null {
  const chiffres = (siret ?? '').replace(/\s/g, '')
  return /^\d{9}(\d{5})?$/.test(chiffres) ? chiffres.slice(0, 9) : null
}

// Le numéro de TVA intracommunautaire français d'une entreprise : FR, une clé de deux chiffres, le SIREN (CGI, art. 286
// ter ; clé = (12 + 3 × (SIREN modulo 97)) modulo 97).
export function numeroTvaFrancais(siren: string): string {
  const cle = (12 + 3 * (Number(siren) % 97)) % 97
  return `FR${String(cle).padStart(2, '0')}${siren}`
}

// ── Adresse ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface AdresseStructuree {
  lignes: string[]
  codePostal: string | null
  ville: string | null
}

// Une adresse saisie en texte libre, rangée dans les champs de la norme (BT-35 à BT-38) : la ligne qui commence par un
// code postal français de cinq chiffres donne le code postal et la ville, les autres sont les lignes de l'adresse.
// Une adresse sur une seule ligne qui finit par « , 75001 Paris » se lit de même. Rien d'autre n'est interprété : sans
// code postal reconnu, tout reste dans les lignes, telles qu'écrites.
export function adresseStructuree(texte: string | null): AdresseStructuree {
  let lignes = (texte ?? '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l !== '')
  if (lignes.length === 1) {
    const m = /^(.+?),\s*(\d{5}\s+\S.*)$/.exec(lignes[0])
    if (m) lignes = [m[1].trim(), m[2].trim()]
  }
  for (let i = lignes.length - 1; i >= 0; i--) {
    const m = /^(\d{5})\s+(\S.*)$/.exec(lignes[i])
    if (m) return { lignes: lignes.filter((_, j) => j !== i), codePostal: m[1], ville: m[2] }
  }
  return { lignes, codePostal: null, ville: null }
}

// ── Lignes et montants ─────────────────────────────────────────────────────────────────────────────────────────────

export type CategorieTva = 'S' | 'E'

export interface LigneDocument {
  numero: number
  libelle: string
  // Dans le sens du document : positives sur une facture comme sur un avoir, sauf une remise, négative.
  quantite: number
  prix: number
  taux: number
  categorie: CategorieTva
  // Le montant NET de la ligne (BT-131), et sa TVA : nets de la remise de la ligne quand elle en porte une.
  htCentimes: number
  tvaCentimes: number
  // La remise de la ligne (BG-27 : BT-136 son montant, positif ; BT-139 son motif), ou nulle.
  remise: { centimes: number; motif: string } | null
}

export interface GroupeTva {
  categorie: CategorieTva
  taux: number
  baseCentimes: number
  tvaCentimes: number
  codeMotif: string | null
  motif: string | null
}

export interface MontantsDocument {
  lignes: LigneDocument[]
  groupes: GroupeTva[]
  htCentimes: number
  tvaCentimes: number
  ttcCentimes: number
}

const centimes = (euros: number) => Math.round(euros * 100)

// La ligne dans le sens du document. Le prix d'une ligne de la norme n'est jamais négatif (règle BR-27, G1.16) : une
// remise saisie avec un prix négatif se transmet avec une quantité négative, au même produit — donc au même montant,
// au bit près, puisque le produit de deux flottants ne dépend pas de leurs signes.
//
// UNE LIGNE QUI PORTE SA REMISE (RL4) : sa quantité et son prix restent ceux du brut (BT-129, BT-146), sa remise part en
// BG-27, et son montant (BT-131) est le NET — « quantité × prix net, moins les remises de ligne » (EN 16931-1, BT-131) —, sa
// TVA calculée sur ce net (CGI, art. 267, II). Les deux viennent de `centimesDeLaLigneRemisee` sur les valeurs ENREGISTRÉES
// de la ligne, le calcul de `centimes_ligne_remisee` qui a fait l'en-tête : la base de chaque taux est la somme des nets
// (BR-S-08, BR-E-08), le total des lignes aussi (BR-CO-10). Une ligne sans remise se calcule comme hier, par le même chemin.
export function montantsDuDocument(facture: Pick<FactureCii, 'type'>, lignes: LigneCii[], motif: { code: string; texte: string } | null): MontantsDocument {
  const sens = facture.type === 'avoir' ? -1 : 1
  const triees = [...lignes].sort((a, b) => a.ordre - b.ordre)
  const doc: LigneDocument[] = triees.map((l, i) => {
    let quantite = l.quantite * sens
    let prix = l.prix_unitaire_ht
    if (prix < 0) {
      quantite = -quantite
      prix = -prix
    }
    const remise = l.remise_centimes ?? null
    let htCentimes: number
    let tvaCentimes: number
    if (remise === null) {
      const c = calculerLigne(quantite, prix, l.taux_tva)
      htCentimes = centimes(c.montant_ht)
      tvaCentimes = centimes(c.montant_tva)
    } else {
      const c = centimesDeLaLigneRemisee(l.quantite, l.prix_unitaire_ht, l.taux_tva, facture.type === 'avoir', remise)
      htCentimes = c.ht
      tvaCentimes = c.tva
    }
    return {
      numero: i + 1,
      libelle: l.designation,
      quantite: quantite === 0 ? 0 : quantite,
      prix,
      taux: l.taux_tva,
      categorie: l.taux_tva > 0 ? 'S' : 'E',
      htCentimes,
      tvaCentimes,
      remise: remise === null ? null : { centimes: remise, motif: l.remise_motif ?? '' },
    }
  })
  const groupes: GroupeTva[] = []
  for (const l of doc) {
    let g = groupes.find((x) => x.categorie === l.categorie && x.taux === l.taux)
    if (!g) {
      g = {
        categorie: l.categorie,
        taux: l.taux,
        baseCentimes: 0,
        tvaCentimes: 0,
        codeMotif: l.categorie === 'E' ? motif?.code ?? null : null,
        motif: l.categorie === 'E' ? motif?.texte ?? null : null,
      }
      groupes.push(g)
    }
    g.baseCentimes += l.htCentimes
    g.tvaCentimes += l.tvaCentimes
  }
  // Dans un ordre qui ne dépend pas de la saisie : les taux du plus fort au plus faible.
  groupes.sort((a, b) => b.taux - a.taux)
  const htCentimes = doc.reduce((s, l) => s + l.htCentimes, 0)
  const tvaCentimes = doc.reduce((s, l) => s + l.tvaCentimes, 0)
  return { lignes: doc, groupes, htCentimes, tvaCentimes, ttcCentimes: htCentimes + tvaCentimes }
}

// ── Ce qui empêche de transmettre ──────────────────────────────────────────────────────────────────────────────────

// Un nombre décimal écrit sans exposant, avec au plus `decimales` chiffres après le point ; null s'il en porte plus, ou
// s'il ne s'écrit pas exactement — infini, ou au-delà de 2^53 unités de sa dernière décimale, où un nombre à virgule
// flottante ne dit plus ses derniers chiffres : `Number.isSafeInteger` écarte les deux. Les quantités admettent quatre
// décimales (G1.15), les prix six (G1.16). L'écart toléré suit la grandeur de `x * f` (quelques unités de la dernière
// position du flottant, 2^-50 de sa valeur) : fixe à 1e-6, il refusait un prix à deux décimales dès 16 384 €, où l'erreur
// du flottant sur `x * 10^6` le dépasse (edge-plateforme-agreee-2001#1, relecture adverse du 01/01/2027) ; une décimale de
// trop reste refusée, son écart valant au moins 0,1 sur `x * f`.
export function decimal(x: number, decimales: number): string | null {
  const f = 10 ** decimales
  const entier = Math.round(x * f)
  if (!Number.isSafeInteger(entier) || Math.abs(x * f - entier) > Math.max(1e-6, Math.abs(x * f) * 2 ** -50)) return null
  const a = Math.abs(entier)
  const fraction = String(a % f).padStart(decimales, '0').replace(/0+$/, '')
  return `${entier < 0 ? '-' : ''}${Math.floor(a / f)}${fraction ? `.${fraction}` : ''}`
}

// Une date AAAA-MM-JJ écrite JJ/MM/AAAA, comme l'écrit formatDate (format.ts), que le bloc ne peut pas nommer ;
// une valeur d'une autre forme est rendue telle quelle.
function dateLisible(iso: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso
}

const NUMERO_ADMIS = /^[A-Za-z0-9 +_/-]{1,35}$/
const BORNES = '(années 2000 à 2099)'

// Le numéro d'une facture (G1.05) : 35 caractères au plus, chiffres, lettres, espace, « - », « + », « _ » et « / »,
// sans espace en tête, en fin ni doublé.
export function numeroAdmis(numero: string): boolean {
  return NUMERO_ADMIS.test(numero) && numero.trim() === numero && !numero.includes('  ')
}

const ADRESSE_ELECTRONIQUE = /^\d{9}(_[A-Za-z0-9._-]+(_[A-Za-z0-9_-]+)?)?$/

// Une année de 2000 à 2099, dans toute date que la facture transmet (règle G1.36).
function anneeAdmise(date: string): boolean {
  const annee = Number(date.slice(0, 4))
  return annee >= 2000 && annee <= 2099
}

// Les codes d'exonération qui sortent une facture entre entreprises de la facturation électronique (règle G2.32) :
// une facture qui ne porte QUE des opérations exonérées par les articles 261 à 261 E ne se transmet pas — sauf à un
// organisme public, que la règle excepte. La règle en énumère dix-neuf, et ce sont exactement les codes de la liste
// VATEX qui commencent ainsi (artefacts de validation 1.3.16) : le préfixe ne désigne rien d'autre.
function exonerationHorsChamp(code: string | null): boolean {
  return code != null && code.startsWith('VATEX-FR-CGI261')
}

// Tout ce qui empêche de transmettre la facture, dans l'ordre où l'écran le dit ; vide quand elle peut partir.
export function refusEmission(d: DonneesCii): string[] {
  const { facture: f, vendeur: v } = d
  const refus: string[] = []

  if (f.statut !== 'validee' || !f.numero) return ['Seule une facture validée se transmet.']
  if (!numeroAdmis(f.numero)) {
    refus.push(`Le numéro ${f.numero} ne peut pas être transmis : 35 caractères au plus — chiffres, lettres, espace, « - », « + », « _ » et « / ».`)
  }
  if (!anneeAdmise(f.date_emission)) refus.push(`La date d’émission (${dateLisible(f.date_emission)}) n’est pas une date admise ${BORNES}.`)
  else if (f.date_emission > d.aujourdHui) refus.push(`La facture est datée du ${dateLisible(f.date_emission)}, qui n’est pas encore arrivé.`)

  // Le destinataire. Un particulier et un client établi hors de France ne reçoivent pas de facture électronique :
  // l'opération se déclare par l'e-reporting.
  switch (f.type_client) {
    case null:
      refus.push('La facture doit dire à qui elle est adressée : une entreprise assujettie, ou un organisme public.')
      break
    case 'non_assujetti':
      refus.push('Une facture à un particulier ne passe pas par la plateforme : l’opération se déclare par l’e-reporting.')
      break
    case 'etranger':
      refus.push('Une facture à un client établi hors de France ne passe pas par la plateforme : l’opération se déclare par l’e-reporting.')
      break
  }
  const versEntreprise = f.type_client === 'assujetti' || f.type_client === 'organisme_public'

  if (f.nature_operation == null) {
    refus.push('La facture doit dire si elle porte sur des livraisons de biens, des prestations de services, ou les deux.')
  }

  // Le vendeur.
  const sirenVendeur = sirenDe(v.siret)
  if (videAlEcriture(v.nom)) refus.push('Le nom du dossier manque à la facture.')
  if (!sirenValide(sirenVendeur)) refus.push('Le SIRET du dossier, figé sur la facture, ne donne pas un SIREN valide (neuf chiffres et leur clé).')
  if (!v.adresse?.trim()) refus.push('L’adresse du dossier manque à la facture.')

  // Le client.
  if (versEntreprise) {
    if (videAlEcriture(f.tiers_nom)) refus.push('Le nom du client manque.')
    if (!sirenValide(f.tiers_siren)) refus.push('Le SIREN du client manque ou ne passe pas sa clé de contrôle.')
    if (!f.tiers_adresse?.trim()) refus.push('L’adresse du client manque.')
    const siret = f.tiers_siret?.replace(/\s/g, '') ?? null
    if (f.type_client === 'organisme_public' && !siret) {
      refus.push('Un organisme public se désigne par son SIRET (Chorus Pro) : celui du service destinataire est à indiquer.')
    }
    // Ce qui découle du SIREN ne se juge que sur un SIREN valide : son refus est déjà dit, et le redire sous une autre
    // forme ferait chercher deux fautes là où il n'y en a qu'une.
    if (siret) {
      if (!siretValide(siret)) refus.push('Le SIRET du client ne passe pas sa clé de contrôle.')
      else if (sirenValide(f.tiers_siren) && !siret.startsWith(f.tiers_siren)) refus.push('Le SIRET du client ne commence pas par son SIREN.')
    }
    const adresse = f.tiers_adresse_electronique
    if (adresse != null && !ADRESSE_ELECTRONIQUE.test(adresse)) {
      refus.push('L’adresse de facturation électronique du client n’a pas la forme que l’annuaire publie : SIREN, SIREN_SIRET ou SIREN_suffixe.')
    } else if (adresse != null && sirenValide(f.tiers_siren) && !adresse.startsWith(f.tiers_siren)) {
      refus.push('L’adresse de facturation électronique du client ne commence pas par son SIREN.')
    }
  }

  // La TVA, ligne par ligne.
  const motifConnu = motifExoneration(v.statutTva, v.articleExoneration)
  if (v.statutTva == null && motifConnu.refus) refus.push(motifConnu.refus)
  const triees = [...d.lignes].sort((a, b) => a.ordre - b.ordre)
  if (triees.length === 0) refus.push('La facture n’a aucune ligne.')
  const motifs = new Set<string>()
  triees.forEach((l, i) => {
    const n = i + 1
    if (videAlEcriture(l.designation)) refus.push(`Ligne ${n} : sa désignation manque.`)
    if (decimal(l.quantite, 4) == null) refus.push(`Ligne ${n} : la quantité ne s’écrit pas avec quatre décimales au plus.`)
    if (decimal(Math.abs(l.prix_unitaire_ht), 6) == null) refus.push(`Ligne ${n} : le prix ne s’écrit pas avec six décimales au plus.`)
    for (const r of refusDeLaRemise(f, l)) refus.push(`Ligne ${n} : ${r}`)
    if (!TAUX_ADMIS.includes(l.taux_tva)) {
      refus.push(`Ligne ${n} : le taux de ${String(l.taux_tva).replace('.', ',')} % n’est pas un taux de TVA admis.`)
    } else if (l.taux_tva > 0) {
      const r = refusTauxPositif(v.statutTva, l.taux_tva)
      if (r) refus.push(`Ligne ${n} : ${r}`)
    } else if (v.statutTva != null && motifConnu.refus) {
      motifs.add(motifConnu.refus)
    }
  })
  for (const m of motifs) refus.push(m)

  const motif = motifConnu.motif ? { code: motifConnu.motif.code, texte: motifConnu.motif.texte } : null
  const m = montantsDuDocument(f, triees, motif)
  const sens = f.type === 'avoir' ? -1 : 1
  if (triees.length > 0) {
    if (m.ttcCentimes <= 0) {
      refus.push(f.type === 'avoir'
        ? 'Un avoir crédite un montant : son total doit être positif.'
        : 'Le total de la facture n’est pas positif : un montant à rendre au client se fait par un avoir.')
    }
    if (centimes(sens * f.montant_ht) !== m.htCentimes || centimes(sens * f.montant_tva) !== m.tvaCentimes
      || centimes(sens * f.montant_ttc) !== m.ttcCentimes) {
      refus.push('Les montants enregistrés de la facture ne se retrouvent pas dans ses lignes : elle ne peut pas être transmise telle quelle.')
    }
  }

  // Entre entreprises, une facture qui ne porte que des opérations exonérées par l'article 261 sort du champ (G2.32) :
  // c'est alors tout ce qu'il y a à dire, et réclamer le numéro de TVA du dossier laisserait croire qu'il suffirait.
  const horsChamp = f.type_client === 'assujetti' && m.groupes.length > 0
    && m.groupes.every((g) => g.categorie === 'E' && exonerationHorsChamp(g.codeMotif))
  if (horsChamp) {
    refus.push('Une facture dont toutes les opérations sont exonérées par les articles 261 à 261 E du CGI n’entre pas dans la facturation électronique entre entreprises.')
  }

  // Une ligne à 0 % ou au taux normal demande le numéro de TVA du vendeur (règles BR-S-02, BR-E-02, G1.47). Celui d'un
  // dossier redevable découle de son SIREN, comme celui d'un dossier en franchise ou exonéré dont le cabinet a dit qu'il
  // en a un, et un statut à préciser se dit déjà : un numéro absent ne se réclame que s'il ne découle pas d'une faute
  // déjà dite.
  if (triees.length > 0 && !horsChamp) {
    if (!v.numeroTva) {
      if ((v.statutTva === 'franchise' || v.statutTva === 'exonere') && !v.numeroTvaAttribue) {
        refus.push('Le numéro de TVA intracommunautaire du dossier est nécessaire à une facture sans TVA (règle G1.47 de la DGFiP) : '
          + 's’il en a un, sa case se coche dans l’onglet TVA du dossier, sous son statut de TVA.')
      } else if (v.statutTva !== null && sirenValide(sirenVendeur)) {
        refus.push('Le numéro de TVA intracommunautaire du dossier manque.')
      }
    } else if (sirenValide(sirenVendeur) && v.numeroTva !== numeroTvaFrancais(sirenVendeur)) {
      refus.push('Le numéro de TVA intracommunautaire du dossier ne correspond pas à son SIREN.')
    }
  }

  // Ce que la facture doit dire du paiement et de l'opération.
  if (f.type === 'facture' && !f.date_echeance) {
    refus.push('La date d’échéance est à indiquer : la facture porte la date à laquelle le règlement doit intervenir (art. L441-9 du code de commerce).')
  }
  if (f.type === 'facture' && f.date_echeance && !anneeAdmise(f.date_echeance)) refus.push(`La date d’échéance n’est pas une date admise ${BORNES}.`)
  if (f.type === 'avoir') {
    if (!d.origine || !d.origine.numero) refus.push('L’avoir doit citer la facture qu’il corrige.')
    else {
      // La facture corrigée se transmet par son numéro et sa date (BT-25, BT-26) : les mêmes règles que les siens.
      if (!numeroAdmis(d.origine.numero)) refus.push(`Le numéro de la facture corrigée (${d.origine.numero}) ne peut pas être transmis.`)
      if (!anneeAdmise(d.origine.date_emission)) refus.push(`La date de la facture corrigée n’est pas une date admise ${BORNES}.`)
    }
  }
  if (f.periode_debut && f.periode_fin) {
    if (!anneeAdmise(f.periode_debut) || !anneeAdmise(f.periode_fin)) refus.push(`La période de la prestation porte une date qui n’est pas admise ${BORNES}.`)
    else if (f.periode_fin < f.periode_debut) refus.push('La période de la prestation finit avant de commencer.')
  }
  if (f.date_prestation && !anneeAdmise(f.date_prestation)) refus.push(`La date de la livraison ou de la prestation n’est pas une date admise ${BORNES}.`)

  for (const r of refusDeLAcompte(d, triees)) refus.push(r)
  const dejaPayee = refusDeLaCaseDejaPayee(d)
  if (dejaPayee) refus.push(dejaPayee)
  return refus
}

// Les deux refus que la base oppose à la case « déjà payée » (`enregistrer_facture`, préparée n° 44), mot pour mot : une
// facture qui les porterait ne viendrait que d'une écriture que la base aurait refusée, et le générateur ne lui choisit pas de
// cadre. lib/factureDejaPayee.ts les redit à l'écran, avant le clic.
export const REFUS_DE_LA_CASE_DEJA_PAYEE = Object.freeze({
  avoir: 'Un avoir ne se dit pas déjà payé : la case « déjà payée » est celle d’une facture.',
  reprise: 'Une facture qui reprend un acompte part sous le cadre « après acompte » (B4, S4 ou M4) : elle ne se dit pas déjà payée, '
    + 'aucun cadre de facturation ne disant les deux (DGFiP, règle G1.02).',
})

function refusDeLaCaseDejaPayee(d: DonneesCii): string | null {
  if (d.facture.deja_payee !== true) return null
  if (d.facture.type === 'avoir') return REFUS_DE_LA_CASE_DEJA_PAYEE.avoir
  return d.acompte.reprises.length > 0 ? REFUS_DE_LA_CASE_DEJA_PAYEE.reprise : null
}

// Ce que la remise d'une ligne empêche de transmettre (RL4). La base la juge déjà à l'enregistrement (préparée n° 42 :
// `enregistrer_facture`, la garde `garder_remises_des_lignes`) ; le générateur ne transmet pas pour autant ce qu'il lirait
// d'une autre forme : une remise de ligne a son montant (BR-41), en deux décimales au plus (BR-DEC-24 : un nombre entier de
// centimes), et un motif (BR-42) — celui que la facture imprime, sans code (RL-Q2 (A)) —, qui ne s'écrit pas vide ; elle ne se
// porte que sur une ligne au brut positif, qu'elle ne dépasse pas (le net va de zéro au brut : BR-27, un prix net jamais
// négatif, et la remise attachée à SA ligne, docs/conceptions/68-remise-par-ligne.md, § 3).
function refusDeLaRemise(f: Pick<FactureCii, 'type'>, l: LigneCii): string[] {
  const remise = l.remise_centimes ?? null
  const motif = l.remise_motif ?? null
  if (remise === null) return motif === null ? [] : ['un motif de remise sans montant de remise.']
  if (!Number.isSafeInteger(remise) || remise < 1) return ['le montant de sa remise n’est pas un nombre entier de centimes, d’un centime au moins.']
  const refus: string[] = []
  if (videAlEcriture(motif)) refus.push('le motif de sa remise manque.')
  const brut = centimesDeLaLigneRemisee(l.quantite, l.prix_unitaire_ht, l.taux_tva, f.type === 'avoir', null).ht
  if (!(brut > 0)) refus.push('une remise ne se porte que sur une ligne d’un montant positif.')
  else if (remise > brut) refus.push(`sa remise (${montant(remise).replace('.', ',')} €) dépasse son montant hors taxes (${montant(brut).replace('.', ',')} €).`)
  return refus
}

// Ce que l'acompte d'un devis empêche de transmettre : une marque illisible, une reprise qui ne dit pas l'acompte qu'elle
// reprend (son BG-3 manquerait), un acompte cité qu'aucune ligne ne reprend, une reprise qui ne se déduit pas.
function refusDeLAcompte(d: DonneesCii, triees: LigneCii[]): string[] {
  const { facture: f, acompte: a } = d
  const refus: string[] = []
  if (a.acompte === null) {
    refus.push('La marque d’acompte de la facture n’est pas lue : on ne sait pas si c’est une facture d’acompte (code 386), et elle ne peut pas être transmise.')
  } else if (a.acompte && f.type === 'avoir') {
    refus.push('Un avoir n’est jamais une facture d’acompte : sa marque contredit son type.')
  }
  if (f.type === 'avoir' && a.origineAcompte === null) {
    refus.push('La marque d’acompte de la facture corrigée n’est pas lue : on ne sait pas si l’avoir crédite un acompte (code 503) ou une facture (381).')
  }
  if (a.dateVersement !== null) {
    if (a.acompte === false) refus.push('Une date de versement n’appartient qu’à une facture d’acompte.')
    else if (a.acompte && !anneeAdmise(a.dateVersement)) refus.push(`La date du versement de l’acompte n’est pas une date admise ${BORNES}.`)
    else if (a.acompte && a.dateVersement > d.aujourdHui) {
      refus.push(`Le versement de l’acompte est daté du ${dateLisible(a.dateVersement)}, qui n’est pas encore arrivé.`)
    }
  }
  if (a.reprises.length === 0 && a.acomptesRepris.length === 0) return refus
  if (a.acompte === true) return [...refus, 'Une facture d’acompte ne reprend pas d’acompte.']
  if (f.type === 'avoir') {
    return [...refus, 'L’avoir d’une facture finale qui défait ses reprises d’acomptes ne se transmet pas encore : son cadre de facturation n’est pas tranché.']
  }
  if (a.acompte === null) return refus
  const doc = montantsDuDocument(f, triees, null).lignes
  const parId = new Map(a.acomptesRepris.map((r) => [r.id, r]))
  const cites = new Set<string>()
  for (const r of a.reprises) {
    const i = triees.findIndex((l) => l.ordre === r.ordre)
    if (i < 0) {
      refus.push('Une reprise d’acompte désigne une ligne que la facture n’a pas.')
      continue
    }
    const n = i + 1
    if (r.factureId === null) {
      refus.push(`Ligne ${n} : on ne sait pas quelle facture d’acompte elle reprend.`)
      continue
    }
    cites.add(r.factureId)
    const repris = parId.get(r.factureId)
    if (!repris) refus.push(`Ligne ${n} : la facture d’acompte qu’elle reprend n’est pas lue — sa référence (BG-3) manquerait.`)
    else if (repris.acompte !== true) refus.push(`Ligne ${n} : la facture qu’elle reprend (${repris.numero ?? 'sans numéro'}) n’est pas une facture d’acompte.`)
    if (doc[i].quantite >= 0) refus.push(`Ligne ${n} : la reprise d’un acompte se déduit — sa quantité doit être négative.`)
  }
  for (const r of a.acomptesRepris) {
    if (!cites.has(r.id)) refus.push(`L’acompte ${r.numero ?? '(sans numéro)'} est cité sans qu’aucune ligne de la facture ne le reprenne.`)
    else if (!r.numero || !numeroAdmis(r.numero)) refus.push(`Le numéro de l’acompte repris (${r.numero ?? 'aucun'}) ne peut pas être transmis.`)
    else if (!anneeAdmise(r.date_emission)) refus.push(`La date de l’acompte repris ${r.numero} n’est pas une date admise ${BORNES}.`)
  }
  return refus
}

// ── Écriture ───────────────────────────────────────────────────────────────────────────────────────────────────────

interface Noeud {
  nom: string
  attributs?: Record<string, string>
  texte?: string
  enfants?: (Noeud | null)[]
}

// Les caractères que XML 1.0 n'admet pas sont retirés, les autres échappés.
const HORS_DE_XML = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu
function echapper(t: string): string {
  return t
    .replace(HORS_DE_XML, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const uneLigne = (t: string) => t.replace(/\s+/g, ' ').trim()
// Un texte que l'écriture viderait — des blancs et des caractères qu'`echapper` retire (un caractère de commande collé d'un
// PDF, une moitié de paire de substitution) — : son élément partirait vide (BR-25, BR-6, BR-7). Relecture FE2.
const videAlEcriture = (t: string | null | undefined) => uneLigne((t ?? '').replace(HORS_DE_XML, '')) === ''

function el(nom: string, contenu: string | (Noeud | null)[], attributs?: Record<string, string>): Noeud {
  return typeof contenu === 'string' ? { nom, attributs, texte: contenu } : { nom, attributs, enfants: contenu }
}

function serialiser(n: Noeud, profondeur: number): string {
  const retrait = '  '.repeat(profondeur)
  const attributs = Object.entries(n.attributs ?? {}).map(([k, v]) => ` ${k}="${echapper(v)}"`).join('')
  if (n.texte !== undefined) return `${retrait}<${n.nom}${attributs}>${echapper(n.texte)}</${n.nom}>`
  const enfants = (n.enfants ?? []).filter((e): e is Noeud => e !== null)
  if (enfants.length === 0) return `${retrait}<${n.nom}${attributs}/>`
  return [`${retrait}<${n.nom}${attributs}>`, ...enfants.map((e) => serialiser(e, profondeur + 1)), `${retrait}</${n.nom}>`].join('\n')
}

const date102 = (iso: string) => iso.slice(0, 10).replace(/-/g, '')

function dateCii(nom: string, iso: string, prefixe: 'udt' | 'qdt' = 'udt'): Noeud {
  return el(nom, [el(`${prefixe}:DateTimeString`, date102(iso), { format: '102' })])
}

function montant(c: number): string {
  const a = Math.abs(c)
  return `${c < 0 ? '-' : ''}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`
}

function adresseCii(nom: string, adresse: AdresseStructuree, pays: string): Noeud {
  const lignes = adresse.lignes.length > 3 ? [...adresse.lignes.slice(0, 2), adresse.lignes.slice(2).join(', ')] : adresse.lignes
  return el(nom, [
    adresse.codePostal ? el('ram:PostcodeCode', adresse.codePostal) : null,
    lignes[0] ? el('ram:LineOne', lignes[0]) : null,
    lignes[1] ? el('ram:LineTwo', lignes[1]) : null,
    lignes[2] ? el('ram:LineThree', lignes[2]) : null,
    adresse.ville ? el('ram:CityName', adresse.ville) : null,
    el('ram:CountryID', pays),
  ])
}

const CADRES: Record<NatureOperation, string> = { biens: 'B1', services: 'S1', mixte: 'M1' }
// La facture définitive après acompte (G1.02) ; ni la facture d'acompte (386) ni son avoir (503) n'y vont (G1.60).
const CADRES_APRES_ACOMPTE: Record<NatureOperation, string> = { biens: 'B4', services: 'S4', mixte: 'M4' }
// La facture déjà payée (G1.02 : « Dépôt d'une facture de bien […], de prestation de service […], double déjà payée ») : celle
// dont la case est cochée (MANQ2-Q1 (A)) ; jamais un avoir, ni la finale qui reprend un acompte (`refusDeLaCaseDejaPayee`).
const CADRES_DEJA_PAYEE: Record<NatureOperation, string> = { biens: 'B2', services: 'S2', mixte: 'M2' }

// Le cadre de facturation (BT-23, règle G1.02) : le dépôt d'une facture de biens, de services, ou des deux. La facture
// définitive après acompte prend B4, S4 ou M4 (`CADRES_APRES_ACOMPTE`), la facture déjà payée B2, S2 ou M2
// (`cadreDUneFactureDejaPayee`) ; les cadres de sous-traitance ou de cotraitance ne sont pas modélisés.
export function cadreDeFacturation(nature: NatureOperation): string {
  return CADRES[nature]
}

export function cadreDUneFactureDejaPayee(nature: NatureOperation): string {
  return CADRES_DEJA_PAYEE[nature]
}

// L'option pour la TVA sur les débits ne vise que les prestations de services : sur une facture de biens seuls, elle
// ne dit rien (règle G1.43).
function optionDebitsApplicable(f: Pick<FactureCii, 'option_debits' | 'nature_operation'>): boolean {
  return f.option_debits === true && (f.nature_operation === 'services' || f.nature_operation === 'mixte')
}

export type ResultatCii = { xml: string; refus: [] } | { xml: null; refus: string[] }

// La facture en CII, ou ce qui l'empêche de l'être.
export function factureCii(d: DonneesCii): ResultatCii {
  const refus = refusEmission(d)
  if (refus.length > 0) return { xml: null, refus }
  const { facture: f, vendeur: v } = d
  const motifConnu = motifExoneration(v.statutTva, v.articleExoneration).motif
  const motif = motifConnu ? { code: motifConnu.code, texte: motifConnu.texte } : null
  const m = montantsDuDocument(f, d.lignes, motif)
  const sirenVendeur = sirenDe(v.siret) as string
  const siretClient = f.tiers_siret?.replace(/\s/g, '') || null
  // L'option pour les débits se dit dans chaque ventilation de TVA (règle G1.43, et S1.13 des spécifications : la même
  // valeur partout), dès que le prestataire a opté — comme la mention imprimée (11° bis), qui ne regarde pas les lignes.
  const debits = optionDebitsApplicable(f)
  // L'adresse de livraison n'existe que sur une facture de biens ou mixte : la base le garantit
  // (factures_emises_livraison_de_biens), et ses quatre champs vont ensemble (factures_emises_livraison_complete).
  const livraison = f.livraison_adresse && f.livraison_code_postal && f.livraison_ville && f.livraison_pays
    ? { lignes: [uneLigne(f.livraison_adresse)], codePostal: f.livraison_code_postal, ville: f.livraison_ville, pays: f.livraison_pays }
    : null
  // L'acompte d'un devis : la facture d'acompte (386), son avoir (503), la finale qui en reprend (380, cadre 4). Sans
  // acompte (`SANS_ACOMPTE_CII`), rien de ce qui suit ne change le document d'hier.
  const a = d.acompte
  const estAcompte = f.type === 'facture' && a.acompte === true
  const finale = f.type === 'facture' && a.reprises.length > 0
  const codeType = f.type === 'avoir' ? (a.origineAcompte === true ? '503' : '381') : estAcompte ? '386' : '380'
  const nature = f.nature_operation as NatureOperation
  // La case « déjà payée » (MANQ2-Q1 (A)) : le cadre B2, S2 ou M2 (G1.02), et — MANQ2Q1-Q1 (B), réponse du cabinet du
  // 12/12/2026 — le montant déjà payé (BT-113, `TotalPrepaidAmount`) au TTC, le net à payer (BT-115) à zéro, comme EN 16931
  // les définit (BR-CO-16 : BT-115 = BT-112 − BT-113 + BT-114, sans arrondi BT-114 ici). Jamais sur un avoir ni sur la finale qui
  // reprend un acompte : `refusDeLaCaseDejaPayee` les a refusés avant. Fausse ou absente, le document d'hier, sans BT-113.
  const payeeALEmission = f.deja_payee === true
  const cadre = finale ? CADRES_APRES_ACOMPTE[nature] : payeeALEmission ? cadreDUneFactureDejaPayee(nature) : cadreDeFacturation(nature)
  // BT-9 : la date du versement d'un acompte, quand elle diffère de celle de la facture ; sinon l'échéance.
  const versement = estAcompte && a.dateVersement && a.dateVersement !== f.date_emission ? a.dateVersement : null
  const echeance = f.type === 'facture' ? versement ?? f.date_echeance : null
  // Les acomptes que la finale reprend, du plus ancien au plus récent : le premier en BG-3, tous dans BT-20.
  const repris = finale
    ? [...a.acomptesRepris].sort((x, y) => {
      const cx = `${x.date_emission} ${x.numero as string}`
      const cy = `${y.date_emission} ${y.numero as string}`
      return cx < cy ? -1 : cx > cy ? 1 : 0
    })
    : []
  const cites = repris.map((r) => `${r.numero as string} du ${dateLisible(r.date_emission)}`)
  const conditions = f.type === 'avoir' && d.origine?.numero
    ? `Avoir sur la facture ${a.origineAcompte === true ? 'd’acompte ' : ''}${d.origine.numero} du ${dateLisible(d.origine.date_emission)}.`
    : finale
      ? `Facture définitive après ${cites.length > 1 ? `les acomptes ${cites.join(', ')}` : `l’acompte ${cites[0]}`}, repris en déduction.`
      : null
  const reference = f.type === 'avoir' && d.origine?.numero
    ? { numero: d.origine.numero, date: d.origine.date_emission }
    : finale ? { numero: repris[0].numero as string, date: repris[0].date_emission } : null

  // CE QUE LA FACTURE A FIGÉ (étape A7c). Sur une facture d'avant (`mentions_figees` faux ou absent), rien de ce qui suit
  // n'ajoute un octet au document d'hier : chaque élément neuf se lit sous `figee`. Les sources : le modèle sémantique et
  // la syntaxe CII des artefacts EN 16931 v1.3.16 (BT-13, BT-20, BT-21, BT-22, BG-16, BT-81, BT-84 à BT-86, BT-130,
  // BT-155 ; règles BR-49, BR-50, BR-61, BR-CL-08, BR-CL-16, BR-CL-23) ; l'annexe 7 v1.9 des spécifications externes de
  // la DGFiP (v3.2 du 30/04/2026), règle G1.52 : le code du sujet d'une note (BT-21) est de la liste UNTDID 4451, « en
  // particulier AAB » pour la mention de l'escompte, TXD et BLU pour l'assujetti unique et l'écotaxe. Elle ne nomme aucun
  // code pour les pénalités de retard ni pour l'indemnité forfaitaire, et l'annexe 1 v1.2 (BT-21, BT-22) ni le dossier
  // général non plus : ces deux mentions restent dans les conditions de paiement (BT-20), où les range l'art. L441-9 du
  // code de commerce, sans qu'un code soit choisi à la place de la DGFiP.
  const figee = f.mentions_figees === true
  const conditionsDuPapier = figee ? conditionsFigees(f) : null
  const textesDesConditions = conditionsDuPapier
    ? [conditionsDuPapier.moyen, conditionsDuPapier.penalites, conditionsDuPapier.indemnite].filter((x): x is string => x !== null)
    : []
  const termes = [conditions, ...textesDesConditions].filter((x): x is string => x !== null)
  const descriptionDesTermes = termes.length > 0 ? termes.join(' ') : null
  // Les instructions de paiement (BG-16) : le RIB CONFIRMÉ que la facture a figé, sous le moyen préféré (BT-81) — sans
  // moyen figé, l'instrument « non défini », jamais un virement supposé. L'IBAN (BT-84), le titulaire (BT-85) et le BIC
  // (BT-86) sont ceux que le papier imprime.
  const iban = figee && f.iban_imprime ? f.iban_imprime : null
  const codeDuMoyen = f.moyen_prefere ? MOYENS_DE_PAIEMENT_CII[f.moyen_prefere]?.code ?? MOYEN_NON_DEFINI : MOYEN_NON_DEFINI
  const triees = [...d.lignes].sort((x, y) => x.ordre - y.ordre)

  const lignes = m.lignes.map((l, i) => el('ram:IncludedSupplyChainTradeLineItem', [
    el('ram:AssociatedDocumentLineDocument', [el('ram:LineID', String(l.numero))]),
    el('ram:SpecifiedTradeProduct', [
      figee && triees[i].reference?.trim() ? el('ram:SellerAssignedID', uneLigne(triees[i].reference as string)) : null,
      el('ram:Name', uneLigne(l.libelle)),
    ]),
    el('ram:SpecifiedLineTradeAgreement', [
      el('ram:NetPriceProductTradePrice', [el('ram:ChargeAmount', decimal(l.prix, 6) as string)]),
    ]),
    el('ram:SpecifiedLineTradeDelivery', [el('ram:BilledQuantity', decimal(l.quantite, 4) as string, {
      unitCode: figee && triees[i].unite ? triees[i].unite as string : UNITE_GENERIQUE,
    })]),
    el('ram:SpecifiedLineTradeSettlement', [
      el('ram:ApplicableTradeTax', [
        el('ram:TypeCode', 'VAT'),
        el('ram:CategoryCode', l.categorie),
        el('ram:RateApplicablePercent', decimal(l.taux, 2) as string),
      ]),
      // La remise de la ligne (BG-27), à sa place dans le schéma CII D16B (LineTradeSettlementType : après la taxe et la
      // période, avant le total de la ligne) : un indicateur « faux » (une remise, non des frais, BG-28), son montant
      // (BT-136, `ActualAmount`) et son motif en texte (BT-139, `Reason`) ; ni base ni pourcentage (BT-137, BT-138 : RL-Q1
      // (A), le montant seul gardé), ni code (BT-140 : RL-Q2 (A)). Absente, rien n'est écrit : le fichier d'hier.
      l.remise
        ? el('ram:SpecifiedTradeAllowanceCharge', [
          el('ram:ChargeIndicator', [el('udt:Indicator', 'false')]),
          el('ram:ActualAmount', montant(l.remise.centimes)),
          el('ram:Reason', uneLigne(l.remise.motif)),
        ])
        : null,
      el('ram:SpecifiedTradeSettlementLineMonetarySummation', [el('ram:LineTotalAmount', montant(l.htCentimes))]),
    ]),
  ]))

  const document = el('rsm:CrossIndustryInvoice', [
    el('rsm:ExchangedDocumentContext', [
      el('ram:BusinessProcessSpecifiedDocumentContextParameter', [el('ram:ID', cadre)]),
      el('ram:GuidelineSpecifiedDocumentContextParameter', [el('ram:ID', PROFIL_EN16931)]),
    ]),
    el('rsm:ExchangedDocument', [
      el('ram:ID', f.numero as string),
      el('ram:TypeCode', codeType),
      dateCii('ram:IssueDateTime', f.date_emission),
      // Seules les mentions légales partent avec la facture (BT-22). Les notes n'y figurent pas, ni le motif d'un avoir
      // rangé avec elles : l'écran le dit en les saisissant, l'aperçu ne les imprime pas, l'acheteur n'en reçoit rien.
      // Elles ne sont pas internes pour autant : le client qui porte la case « Ventes » les lit (`ventes_du_client`).
      f.mentions_legales?.trim() ? el('ram:IncludedNote', [el('ram:Content', f.mentions_legales.trim())]) : null,
      // L'escompte figé, en note de sujet AAB (G1.52) : la mention que le papier imprime parmi les conditions de paiement.
      conditionsDuPapier?.escompte
        ? el('ram:IncludedNote', [el('ram:Content', conditionsDuPapier.escompte), el('ram:SubjectCode', 'AAB')])
        : null,
    ]),
    el('rsm:SupplyChainTradeTransaction', [
      ...lignes,
      el('ram:ApplicableHeaderTradeAgreement', [
        f.type_client === 'organisme_public' && f.code_service ? el('ram:BuyerReference', uneLigne(f.code_service)) : null,
        el('ram:SellerTradeParty', [
          el('ram:Name', uneLigne(v.nom as string)),
          el('ram:SpecifiedLegalOrganization', [el('ram:ID', sirenVendeur, { schemeID: SCHEMA_SIREN })]),
          adresseCii('ram:PostalTradeAddress', adresseStructuree(v.adresse), 'FR'),
          el('ram:URIUniversalCommunication', [el('ram:URIID', sirenVendeur, { schemeID: SCHEMA_ADRESSE_ELECTRONIQUE })]),
          el('ram:SpecifiedTaxRegistration', [el('ram:ID', v.numeroTva as string, { schemeID: 'VA' })]),
        ]),
        el('ram:BuyerTradeParty', [
          siretClient ? el('ram:GlobalID', siretClient, { schemeID: SCHEMA_SIRET }) : null,
          el('ram:Name', uneLigne(f.tiers_nom)),
          el('ram:SpecifiedLegalOrganization', [el('ram:ID', f.tiers_siren as string, { schemeID: SCHEMA_SIREN })]),
          adresseCii('ram:PostalTradeAddress', adresseStructuree(f.tiers_adresse), 'FR'),
          el('ram:URIUniversalCommunication', [
            el('ram:URIID', f.tiers_adresse_electronique ?? (f.tiers_siren as string), { schemeID: SCHEMA_ADRESSE_ELECTRONIQUE }),
          ]),
        ]),
        // Le numéro d'engagement d'un organisme public ; depuis A7a, le bon de commande de tout acheteur (BT-13), qu'une
        // facture figée transmet comme elle l'imprime.
        (figee || f.type_client === 'organisme_public') && f.numero_engagement
          ? el('ram:BuyerOrderReferencedDocument', [el('ram:IssuerAssignedID', uneLigne(f.numero_engagement))])
          : null,
      ]),
      el('ram:ApplicableHeaderTradeDelivery', [
        livraison
          ? el('ram:ShipToTradeParty', [adresseCii('ram:PostalTradeAddress', livraison, livraison.pays)])
          : null,
        f.date_prestation
          ? el('ram:ActualDeliverySupplyChainEvent', [dateCii('ram:OccurrenceDateTime', f.date_prestation)])
          : null,
      ]),
      el('ram:ApplicableHeaderTradeSettlement', [
        el('ram:InvoiceCurrencyCode', 'EUR'),
        iban
          ? el('ram:SpecifiedTradeSettlementPaymentMeans', [
            el('ram:TypeCode', codeDuMoyen),
            el('ram:PayeePartyCreditorFinancialAccount', [
              el('ram:IBANID', iban),
              f.titulaire_imprime?.trim() ? el('ram:AccountName', uneLigne(f.titulaire_imprime)) : null,
            ]),
            f.bic_imprime?.trim() ? el('ram:PayeeSpecifiedCreditorFinancialInstitution', [el('ram:BICID', f.bic_imprime.trim())]) : null,
          ])
          : null,
        ...m.groupes.map((g) => el('ram:ApplicableTradeTax', [
          el('ram:CalculatedAmount', montant(g.tvaCentimes)),
          el('ram:TypeCode', 'VAT'),
          g.motif ? el('ram:ExemptionReason', g.motif) : null,
          el('ram:BasisAmount', montant(g.baseCentimes)),
          el('ram:CategoryCode', g.categorie),
          g.codeMotif ? el('ram:ExemptionReasonCode', g.codeMotif) : null,
          debits ? el('ram:DueDateTypeCode', '5') : null,
          el('ram:RateApplicablePercent', decimal(g.taux, 2) as string),
        ])),
        f.periode_debut && f.periode_fin
          ? el('ram:BillingSpecifiedPeriod', [dateCii('ram:StartDateTime', f.periode_debut), dateCii('ram:EndDateTime', f.periode_fin)])
          : null,
        el('ram:SpecifiedTradePaymentTerms', [
          descriptionDesTermes ? el('ram:Description', descriptionDesTermes) : null,
          echeance ? dateCii('ram:DueDateDateTime', echeance) : null,
        ]),
        el('ram:SpecifiedTradeSettlementHeaderMonetarySummation', [
          el('ram:LineTotalAmount', montant(m.htCentimes)),
          el('ram:TaxBasisTotalAmount', montant(m.htCentimes)),
          el('ram:TaxTotalAmount', montant(m.tvaCentimes), { currencyID: 'EUR' }),
          el('ram:GrandTotalAmount', montant(m.ttcCentimes)),
          // BT-113 entre le total TTC et le net à payer, l'ordre du schéma CII D16B (TradeSettlementHeaderMonetarySummationType).
          payeeALEmission ? el('ram:TotalPrepaidAmount', montant(m.ttcCentimes)) : null,
          el('ram:DuePayableAmount', montant(payeeALEmission ? 0 : m.ttcCentimes)),
        ]),
        reference
          ? el('ram:InvoiceReferencedDocument', [
            el('ram:IssuerAssignedID', reference.numero),
            dateCii('ram:FormattedIssueDateTime', reference.date, 'qdt'),
          ])
          : null,
      ]),
    ]),
  ], { 'xmlns:rsm': NS.rsm, 'xmlns:qdt': NS.qdt, 'xmlns:ram': NS.ram, 'xmlns:udt': NS.udt })

  return { xml: `<?xml version="1.0" encoding="UTF-8"?>\n${serialiser(document, 0)}\n`, refus: [] }
}
// La facture telle que la base la garde, avec l'émetteur qu'elle a figé à sa validation.
export interface FactureEnBase extends FactureCii {
  emetteur_nom: string | null
  emetteur_siret: string | null
  emetteur_adresse: string | null
}

// Ce que le générateur reçoit, assemblé depuis la base — le même assemblage pour l'écran qui dit les refus avant le clic
// et pour les fonctions qui transmettent. Le vendeur est l'émetteur que la facture a figé. Une facture qui a figé ses
// mentions (A7a) transmet le statut de TVA, l'article d'exonération, la case du numéro et le numéro de TVA qu'elle a
// figés (`numero_tva_imprime`, que la base a calculé à la validation comme `numeroTvaImprime`) — jamais une valeur du
// dossier, qui a pu changer depuis. Une facture d'avant prend le statut du dossier aujourd'hui, et son numéro de TVA se
// calcule sur le SIREN figé ; un dossier en franchise ou exonéré n'a de numéro que si le cabinet l'a dit
// (`numero_tva_attribue`, décision du 08/10/2026) : sans cela, aucun n'est inventé, et `refusEmission` le réclame.
export interface DossierCii {
  statut_tva: StatutTva | null
  article_exoneration: ArticleExoneration | null
  numero_tva_attribue: boolean
}

export function donneesDeLaFacture(
  facture: FactureEnBase,
  lignes: LigneCii[],
  dossier: DossierCii,
  origine: OrigineCii | null,
  acompte: AcompteCii,
  aujourdHui: string,
): DonneesCii {
  const siren = sirenDe(facture.emetteur_siret)
  const sansNumero = (dossier.statut_tva === 'franchise' || dossier.statut_tva === 'exonere') && !dossier.numero_tva_attribue
  const tva = facture.mentions_figees === true
    ? {
      numeroTva: facture.numero_tva_imprime ?? null,
      numeroTvaAttribue: facture.numero_tva_attribue === true,
      statutTva: facture.statut_tva ?? null,
      articleExoneration: facture.article_exoneration ?? null,
    }
    : {
      numeroTva: !sansNumero && sirenValide(siren) ? numeroTvaFrancais(siren) : null,
      numeroTvaAttribue: dossier.numero_tva_attribue,
      statutTva: dossier.statut_tva,
      articleExoneration: dossier.article_exoneration,
    }
  return {
    facture,
    lignes,
    vendeur: {
      // Le nom que la facture imprime (FACT-Q5 (A), réponse du cabinet du 27/11/2026) : la dénomination figée d'une facture
      // figée, sinon `emetteur_nom` — une facture d'avant s'écrit à l'octet près comme hier.
      nom: nomDeLEmetteur(facture),
      siret: facture.emetteur_siret,
      adresse: facture.emetteur_adresse,
      ...tva,
    },
    origine,
    acompte,
    aujourdHui,
  }
}
// ── FIN COPIE factureCii ─────────────────────────────────────────────────────────────────────────────────────────────

// L'HISTORIQUE RENDU PAR SUPER PDP (relecture adverse du 12/12/2026) : il partait tel quel dans la table, dans le jugement de la
// transmission et dans la réponse — un `events` qui n'était pas une liste, ou un événement nul, faisait lever la fonction (500,
// un message de moteur en anglais) ; un identifiant qui n'était pas un entier, un code qui n'était pas un texte, s'écrivaient ou
// décidaient d'un rejet. Seul un événement entier se lit : un identifiant entier positif, un code et un texte de statut, une date
// lisible ; les autres s'écartent et se comptent, leur valeur jamais recopiée. Cinq cents au plus : une facture en porte quelques-uns.
const MAX_EVENEMENTS = 500
const CODE_DE_STATUT = /^[A-Za-z0-9:._-]{1,64}$/

function evenementsLus(corps: unknown): { evenements: InvoiceEvent[]; ecartes: number } {
  const brut = corps !== null && typeof corps === "object" ? (corps as { events?: unknown }).events : undefined
  if (brut === undefined || brut === null) return { evenements: [], ecartes: 0 }
  if (!Array.isArray(brut)) return { evenements: [], ecartes: 1 }
  const evenements: InvoiceEvent[] = []
  let ecartes = Math.max(0, brut.length - MAX_EVENEMENTS)
  for (const e of brut.slice(0, MAX_EVENEMENTS)) {
    const v = e !== null && typeof e === "object" ? e as Record<string, unknown> : null
    const lisible = v !== null && Number.isSafeInteger(v.id) && (v.id as number) > 0 &&
      typeof v.status_code === "string" && CODE_DE_STATUT.test(v.status_code) &&
      typeof v.status_text === "string" && typeof v.created_at === "string" && Number.isFinite(Date.parse(v.created_at))
    if (!lisible) {
      ecartes++
      continue
    }
    evenements.push({
      id: v.id as number, status_code: v.status_code as string,
      status_text: (v.status_text as string).replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim().slice(0, 300),
      created_at: v.created_at as string,
    })
  }
  return { evenements, ecartes }
}

// Relit l'état complet d'une facture déjà transmise (GET /invoices/{id} inclut son tableau
// `events`), enregistre les événements pas encore connus (idempotent — voir la contrainte unique
// facture_id+superpdp_event_id de la migration) et dénormalise le plus récent sur
// factures_emises.superpdp_dernier_statut. Renvoie l'ensemble des événements lisibles pour l'affichage ; une lecture qui
// n'aboutit pas rend son refus, sans le corps de la réponse.
async function actualiserStatut(
  admin: ReturnType<typeof createClient>, headers: Record<string, string>,
  dossierId: string, factureId: string, superpdpInvoiceId: number, echeance: number,
): Promise<{ dernierStatut: string | null; evenements: InvoiceEvent[]; ecartes: number } | { statut: 502 | 504; error: string }> {
  const r = await appelerSuperPdp(`${SUPERPDP_ENDPOINT}/v1.beta/invoices/${superpdpInvoiceId}`, { headers }, echeance)
  if (!("corps" in r) || r.statut < 200 || r.statut >= 300) return refusDeSuperPdp("statut de la facture", r)
  const { evenements, ecartes } = evenementsLus(r.corps)
  if (ecartes > 0) console.warn(`[superpdp-emit] ${ecartes} événement(s) illisible(s) écarté(s)`)
  if (evenements.length > 0) {
    const lignes = evenements.map((e) => ({
      dossier_id: dossierId, facture_id: factureId, superpdp_event_id: e.id,
      status_code: e.status_code, status_text: e.status_text, occurred_at: e.created_at,
    }))
    // CE QUI EST RENDU VIENT DE L'API, PAS DE LA BASE : un échec d'écriture ici ne se voit donc pas
    // tout de suite — l'écran affiche les événements fraîchement lus, et c'est à la RÉOUVERTURE de
    // la modale, qui relit la table, que l'historique se révèle vide sous un statut bien présent.
    // Non bloquant (la facture est déjà partie chez la plateforme), mais journalisé : sur cette
    // fonction, le diagnostic passe par les logs de production, ce sandbox ne pouvant pas appeler
    // l'API Super PDP.
    const { error: erreurEvenements } = await admin.from("facture_superpdp_events").upsert(lignes, { onConflict: "facture_id,superpdp_event_id", ignoreDuplicates: true })
    if (erreurEvenements) {
      console.error(`[superpdp-emit] ${lignes.length} événement(s) non enregistré(s) pour la facture ${factureId} : ${citationDeLErreur(erreurEvenements)}`)
    }
  }
  const dernier = [...evenements].sort((a, b) => a.id - b.id).at(-1) ?? null
  // Le numéro se repose avec le statut : un envoi réussi dont l'écriture du numéro a échoué le retrouve ici.
  const { error: erreurStatut } = await admin.from("factures_emises")
    .update({ superpdp_dernier_statut: dernier?.status_code ?? null, superpdp_invoice_id: superpdpInvoiceId }).eq("id", factureId)
  if (erreurStatut) {
    console.error(`[superpdp-emit] statut « ${dernier?.status_code ?? "aucun"} » non écrit sur la facture ${factureId} : ${citationDeLErreur(erreurStatut)}`)
  }
  return { dernierStatut: dernier?.status_code ?? null, evenements, ecartes }
}

// UN DÉPÔT QUE LA TRANSMISSION N'A PAS ENREGISTRÉ (superpdp-emit#1, relecture adverse du 01/01/2027). Super PDP a reçu la facture
// et rendu son numéro, mais l'écriture de l'issue sur la transmission a échoué : elle restait « envoi », sans numéro, pour toujours
// — le report ci-dessous ne vise qu'une transmission déposée de ce numéro, l'écran la disait abandonnable après un quart d'heure
// (son abandon écrit « rien n'est parti »), et un rejet qui suivait ne s'y reportait pas. Une transmission Super PDP de la facture
// restée « envoi » sans numéro reçoit donc le numéro relu et l'état « déposée », avant la suite de l'historique — seulement
// passé le mur d'une fonction (150 s) depuis sa réservation : plus aucun envoi ne peut alors l'écrire lui-même. Elle se compte
// d'abord (une lecture, sans liste) : l'actualisation d'une transmission en règle n'écrit rien de plus qu'hier.
const FIN_DE_TOUT_ENVOI_MS = 150_000

// Ce que l'historique dit se reporte sur la transmission DÉPOSÉE de ce numéro (`suiteDeLHistorique`). Rejetée ou
// acceptée, elle ne change plus — le déclencheur le garantit —, et le report ne vaut que tant qu'elle est déposée :
// deux actualisations concurrentes ne s'écrasent pas. Non bloquant, comme l'historique : la facture est partie, et une
// prochaine actualisation le refera ; journalisé, sans rien de la facture.
async function reporterSurLaTransmission(
  admin: ReturnType<typeof createClient>, factureId: string, superpdpInvoiceId: number, evenements: InvoiceEvent[],
): Promise<void> {
  const limite = new Date(Date.now() - FIN_DE_TOUT_ENVOI_MS).toISOString()
  const { count: restees, error: erreurDesRestees } = await admin.from("transmissions_factures")
    .select("id", { count: "exact", head: true })
    .eq("facture_id", factureId).eq("canal", "superpdp").eq("etat", "envoi").is("flux_id", null).lt("cree_le", limite)
  if (erreurDesRestees) console.error(`[superpdp-emit] transmissions restées « envoi » non lues : ${citationDeLErreur(erreurDesRestees)}`)
  if ((restees ?? 0) > 0) {
    const { error: erreurReprise } = await admin.from("transmissions_factures")
      .update({ etat: "depose", flux_id: String(superpdpInvoiceId) })
      .eq("facture_id", factureId).eq("canal", "superpdp").eq("etat", "envoi").is("flux_id", null).lt("cree_le", limite)
    if (erreurReprise) console.error(`[superpdp-emit] transmission restée « envoi » non reprise : ${citationDeLErreur(erreurReprise)}`)
  }
  const suite = suiteDeLHistorique(evenements)
  if (!suite) return
  const { error } = await admin.from("transmissions_factures")
    .update({ etat: suite.etat, detail: suite.detail })
    .eq("facture_id", factureId).eq("canal", "superpdp").eq("flux_id", String(superpdpInvoiceId)).eq("etat", "depose")
  if (error) console.error(`[superpdp-emit] statut « ${suite.etat} » non reporté sur la transmission : ${citationDeLErreur(error)}`)
}

// ── DÉBUT COPIE refusDeLaReservation ─────────────────────────────────────────────────────────────────────────────────────
// Copié À L'IDENTIQUE dans superpdp-emit et plateforme-agreee, auto-portées ; refusDeLaReservationCopie.test.ts compare chaque
// copie à ce bloc, la compile seule et l'exécute contre ce module.
/** Les refus de la garde des transmissions à l'insertion : la raison que lève la base, au mot près, et la phrase rendue en 409. */
export const REFUS_DE_LA_GARDE_DES_TRANSMISSIONS: readonly { raison: string; phrase: string }[] = [
  {
    raison: "Seule une facture validée de son dossier se transmet.",
    phrase: "Seule une facture validée se transmet, et celle-ci ne l'est pas : rien n'a été envoyé.",
  },
  {
    raison: "Une facture rejetée ne repart pas : elle s'annule par un avoir interne, qui ne se transmet pas, puis une nouvelle facture.",
    phrase: "Cette facture a été rejetée par la plateforme qui l'a reçue : elle ne repart pas. Elle s'annule par un avoir interne, "
      + "qui ne se transmet pas, puis par une nouvelle facture. Rien n'a été envoyé.",
  },
  {
    raison: "Une facture refusée ou rejetée sur sa plateforme ne part pas : elle s'annule par un avoir interne, qui ne se transmet pas, "
      + "puis une nouvelle facture.",
    phrase: "Cette facture a été refusée par son acheteur, ou rejetée, sur sa plateforme : elle ne repart pas. Elle s'annule par un "
      + "avoir interne, qui ne se transmet pas, puis par une nouvelle facture. Rien n'a été envoyé.",
  },
  {
    raison: "Cet avoir annule une facture rejetée ou refusée : c'est un avoir interne, qui ne se transmet pas.",
    phrase: "Cet avoir annule une facture rejetée ou refusée : c'est un avoir interne, il ne se transmet pas. Rien n'a été envoyé.",
  },
]

/**
 * La réponse d'une réservation refusée, hors du 23505 que chaque fonction dit elle-même : un refus connu de la garde (23514 ET sa
 * raison au mot près) en 409 sous sa phrase ; tout autre refus, une panne ou une insertion qui ne rend aucune ligne, en 500 sous le
 * code seul — jamais le message de la base.
 */
export function refusDeLaReservation(erreur: unknown): { statut: 409 | 500; error: string } {
  const { code, message } = (erreur !== null && typeof erreur === "object" ? erreur : {}) as { code?: unknown; message?: unknown }
  if (code === "23514" && typeof message === "string") {
    const connu = REFUS_DE_LA_GARDE_DES_TRANSMISSIONS.find((r) => r.raison === message)
    if (connu) return { statut: 409, error: connu.phrase }
  }
  const cite = typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)
    ? `code ${code}`
    : erreur !== null && erreur !== undefined ? "erreur sans code" : "aucune ligne rendue"
  return { statut: 500, error: `La transmission n'a pas pu être réservée (${cite}) : rien n'a été envoyé.` }
}
// ── FIN COPIE refusDeLaReservation ───────────────────────────────────────────────────────────────────────────────────────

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
  // Le mur du réseau se compte depuis l'arrivée de la requête (bloc RÉSEAU SUPER PDP).
  const echeance = Date.now() + MUR_DU_RESEAU_MS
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
  for (const champ of ["dossierId", "factureId", "action"]) {
    if (!texteOuAbsent(payload[champ])) {
      return json({ error: `Corps de requête invalide : « ${champ} » doit être un texte.` }, 400)
    }
  }
  const dossierId = (payload.dossierId as string | null | undefined)?.trim()
  const factureId = (payload.factureId as string | null | undefined)?.trim()
  const action = payload.action
  if (!dossierId || !factureId || (action !== "envoyer" && action !== "actualiser")) {
    return json({ error: "dossierId, factureId et action ('envoyer' ou 'actualiser') sont requis." }, 400)
  }
  if (!UUID.test(dossierId) || !UUID.test(factureId)) {
    return json({ error: "dossierId et factureId, les identifiants du dossier et de la facture, sont requis." }, 400)
  }

  // Les droits de l'appelant, avec SON jeton, avant toute lecture de la facture et des identifiants. Sans le droit que
  // l'action exige, la réponse d'avant l'espace client, mot pour mot : elle ne dit pas si le dossier existe.
  const lus = await droitsDeLAppelant(supabaseAsCaller, dossierId)
  if ("illisible" in lus) {
    return json({ error: `L'accès à ce dossier n'a pas pu être vérifié (${lus.illisible}).` }, 503)
  }
  if (!actionPermise(QUI_PEUT_QUOI, action, lus.droits)) {
    return json({ error: "Dossier introuvable." }, 404)
  }
  // Le module « Facture électronique » du cabinet du dossier (bloc OPTION DU CABINET) : après l'appelant, avant toute
  // lecture de la facture et tout appel à la plateforme.
  const refusModule = await refusDuModule(supabaseAsCaller, dossierId, "facture_electronique")
  if (refusModule) return json({ error: refusModule.error }, refusModule.statut)

  const { data: factureData, error: factureError } = await admin
    .from("factures_emises")
    .select(COLONNES_FACTURE)
    .eq("id", factureId).eq("dossier_id", dossierId).maybeSingle()
  if (factureError) {
    return json({ error: `La facture n'a pas pu être lue (${citationDeLErreur(factureError)}).` }, 503)
  }
  if (!factureData) {
    return json({ error: "Facture introuvable." }, 404)
  }
  const facture = factureData as FactureLue

  // Une lecture en erreur n'est pas une absence (revue de sécurité du 12/12/2026) : « non configurés » ferait ressaisir des
  // identifiants sur une panne passagère. 503 qui le dit, comme superpdp-credentials ; le secret ne se cite jamais.
  const { data: creds, error: erreurCreds } = await admin
    .from("superpdp_credentials")
    .select("client_id, client_secret")
    .eq("dossier_id", dossierId)
    .maybeSingle()
  if (erreurCreds) {
    return json({ error: `Les identifiants Super PDP du dossier n'ont pas pu être lus (${citationDeLErreur(erreurCreds)}).` }, 503)
  }
  if (!creds) {
    return json({ error: "Identifiants Super PDP non configurés pour ce dossier." }, 400)
  }

  // La facture à envoyer — ses lignes, le statut de TVA du dossier et, pour un avoir, la facture qu'il corrige — se lit
  // et se juge AVANT tout appel à Super PDP : ce qui empêche de la transmettre se dit tout ensemble, et rien ne part.
  let fichier: { xml: string; sha256: string } | null = null
  if (action === "envoyer") {
    if (facture.superpdp_invoice_id) {
      return json({ error: "Cette facture a déjà été transmise via Super PDP." }, 409)
    }
    // Les lignes, EN ENTIER (revue de sécurité du 12/12/2026) : PostgREST plafonne une lecture sans le dire, et une facture
    // transmise sans une partie de ses lignes ne se rattrape pas. Le compte exact le vérifie, sous un tri total.
    const { data: lignesData, error: lignesError, count: lignesComptees } = await admin
      .from("facture_lignes")
      .select(COLONNES_DES_LIGNES, { count: "exact" })
      .eq("facture_id", factureId)
      .order("ordre").order("id")
    if (lignesError) {
      return json({ error: `Les lignes de la facture n'ont pas pu être lues (${citationDeLErreur(lignesError)}).` }, 503)
    }
    if (!Array.isArray(lignesData) || lignesComptees !== lignesData.length) {
      return json({ error: "Les lignes de la facture ne se lisent pas en entier : elle n'a pas été transmise." }, 500)
    }
    const { data: tva, error: tvaError } = await admin
      .from("dossiers")
      .select("statut_tva, article_exoneration, numero_tva_attribue")
      .eq("id", dossierId)
      .maybeSingle()
    if (tvaError || !tva) {
      return json({ error: `Le statut de TVA du dossier n'a pas pu être lu (${tvaError ? citationDeLErreur(tvaError) : "dossier introuvable"}).` }, 503)
    }
    let origine: OrigineCii | null = null
    if (facture.type === "avoir" && facture.facture_origine_id) {
      const { data: origineData, error: origineError } = await admin
        .from("factures_emises")
        .select("numero, date_emission")
        .eq("id", facture.facture_origine_id).eq("dossier_id", dossierId).maybeSingle()
      if (origineError) {
        return json({ error: `La facture que l'avoir corrige n'a pas pu être lue (${citationDeLErreur(origineError)}).` }, 503)
      }
      origine = origineData ? { numero: origineData.numero, date_emission: origineData.date_emission } : null
    }
    const acompte = await acompteDeLaFacture(admin, dossierId, factureId, facture.type === "avoir" ? facture.facture_origine_id : null)
    if ("erreur" in acompte) {
      return json({ error: acompte.erreur }, 503)
    }
    const donnees = donneesDeLaFacture(facture, (lignesData ?? []) as LigneCii[], tva, origine, acompte, dateDeParis(Date.now()))
    const refus = refusEmission(donnees)
    if (refus.length > 0) {
      return json({ error: `Cette facture ne peut pas être transmise telle quelle : ${refus.join(" ")}`, refus }, 422)
    }
    const cii = factureCii(donnees)
    if (cii.xml === null) {
      return json({ error: `Cette facture ne peut pas être transmise telle quelle : ${cii.refus.join(" ")}`, refus: cii.refus }, 422)
    }
    fichier = { xml: cii.xml, sha256: await empreinteSha256(new TextEncoder().encode(cii.xml)) }
  }

  // Le numéro de la facture chez Super PDP : celui qu'elle porte ou, si son écriture a échoué après un envoi réussi,
  // celui que sa transmission a gardé — sans quoi elle ne se suivrait plus.
  let numeroSuperPdp = facture.superpdp_invoice_id
  if (action === "actualiser" && !numeroSuperPdp) {
    const { data: transmise, error: erreurTransmise } = await admin
      .from("transmissions_factures")
      .select("flux_id")
      .eq("facture_id", factureId).eq("canal", "superpdp").not("flux_id", "is", null)
      .order("cree_le", { ascending: false }).limit(1).maybeSingle()
    if (erreurTransmise) {
      return json({ error: `La transmission de la facture n'a pas pu être lue (${citationDeLErreur(erreurTransmise)}).` }, 503)
    }
    const lu = Number(transmise?.flux_id)
    if (Number.isSafeInteger(lu) && lu > 0) numeroSuperPdp = lu
  }
  // Sans ce numéro, il n'y a rien à relever : le refus se juge sans Super PDP, donc AVANT la demande du jeton — aucun appel
  // ne part, et des identifiants révoqués ne le font pas passer pour un refus des identifiants.
  if (action === "actualiser" && !numeroSuperPdp) {
    return json({ error: "Cette facture n'a jamais été transmise via Super PDP." }, 400)
  }

  // Posé juste avant l'envoi : une exception attrapée après ne dit jamais « rien n'est parti ».
  let envoiParti = false
  try {
    const jeton = await obtenirToken(creds.client_id, creds.client_secret, echeance)
    if ("error" in jeton) {
      return json({ error: action === "envoyer" ? `${jeton.error} Rien n'a été envoyé.` : jeton.error }, jeton.statut)
    }
    const headers = { Authorization: `Bearer ${jeton.jeton}` }

    if (action === "actualiser") {
      if (!numeroSuperPdp) throw new Error("Le numéro de la facture chez Super PDP n'a pas été lu.")
      const relu = await actualiserStatut(admin, headers, dossierId, factureId, numeroSuperPdp, echeance)
      if ("error" in relu) return json({ error: `${relu.error} L'historique n'a pas changé.` }, relu.statut)
      await reporterSurLaTransmission(admin, factureId, numeroSuperPdp, relu.evenements)
      return json({ ok: true, dernier_statut: relu.dernierStatut, evenements: relu.evenements, evenements_ecartes: relu.ecartes })
    }

    // action === "envoyer"
    if (!fichier) throw new Error("La facture à envoyer n'a pas été préparée.")

    // 1. Validation schematron de Super PDP AVANT tout envoi réel — voir en-tête de fichier.
    const form = new FormData()
    form.append("file_name", new File([fichier.xml], `facture-${facture.numero ?? facture.id}.xml`, { type: "application/xml" }))
    const validation = await appelerSuperPdp(`${SUPERPDP_ENDPOINT}/v1.beta/validation_reports`, { method: "POST", body: form }, echeance)
    console.log(`[superpdp-emit] validation ${"statut" in validation ? validation.statut : "sans réponse"}`)
    if (!("corps" in validation) || validation.statut < 200 || validation.statut >= 300) {
      const refus = refusDeSuperPdp("validation", validation)
      return json({ error: `${refus.error} Rien n'a été envoyé.` }, refus.statut)
    }
    const validationBody = validation.corps as { data?: { is_valid?: unknown; subreports?: unknown }[] } | null
    const rapport = Array.isArray(validationBody?.data) ? validationBody.data[0] : undefined
    if (rapport?.is_valid === false) {
      // is_valid vaut false dès qu'un contrôle échoue, y compris un simple avertissement (ex.
      // BR-FR-05 sur les mentions de pénalités/escompte, ou BR-FR-08 sur le mode de facturation) —
      // observé en sandbox : un rapport composé uniquement d'avertissements (flag="warning" dans
      // `raw`, ou schematron nommé "..._WARNING.xslt") est malgré tout marqué is_valid=false, alors
      // que ces règles ne sont pas bloquantes pour la transmission réelle (voir doc "Erreurs" : le
      // POST /invoices lui-même est l'arbitre final). On ne bloque donc ici que s'il reste au moins
      // un message qui n'est PAS un avertissement, jamais sur is_valid seul. Ces messages sont la raison que le cabinet doit
      // lire (les règles de la norme, que le validateur nomme) : ils reviennent à l'écran, nettoyés et bornés, jamais au journal.
      type Msg = { message?: unknown; raw?: unknown }
      const sousRapports = Array.isArray(rapport.subreports) ? rapport.subreports as { messages?: unknown; failures?: unknown }[] : []
      const messagesBloquants = sousRapports
        .flatMap((s) => [...(Array.isArray(s?.failures) ? s.failures as Msg[] : []), ...(Array.isArray(s?.messages) ? s.messages as Msg[] : [])])
        .filter((m) => !(typeof m?.raw === "string" && m.raw.includes('flag="warning"')))
        .map((m) => typeof m?.message === "string" ? m.message.replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim().slice(0, 300) : "message illisible")
      if (messagesBloquants.length > 0) {
        console.log(`[superpdp-emit] validation : ${messagesBloquants.length} message(s) bloquant(s)`)
        return json({ error: `Facture non conforme selon le validateur Super PDP : ${[...new Set(messagesBloquants)].slice(0, 5).join(" ; ")}` }, 400)
      }
      console.log(`[superpdp-emit] validation is_valid=false mais uniquement des avertissements — envoi maintenu`)
    }

    // L'envoi ne part qu'avec son délai entier devant lui, sous le mur : parti plus tard, il serait coupé par l'arrêt de la
    // fonction, ou par un délai raccourci — une issue inconnue fabriquée, une transmission réservée que rien ne dirait. Rien
    // n'est encore réservé : la facture se renvoie d'un clic.
    if (!(echeance - Date.now() >= DELAI_ENVOI_MS)) {
      return json({ error: "Super PDP a trop tardé avant l'envoi (jeton, validation) : rien n'a été envoyé ni réservé, recommencez dans un instant." }, 504)
    }

    // 2. La transmission se RÉSERVE avant de partir : une seule active par facture, tous canaux confondus (index
    // unique), si bien que deux clics, deux onglets ou un dépôt par la plateforme du client ne la transmettent pas deux
    // fois. Elle garde le compte qui l'a demandée, le cabinet ou le client (`cree_par`, étape P2) : posé ici, à la
    // réservation, puisque la garde de la table refuse qu'il change ensuite.
    const { data: reservee, error: erreurReservation } = await admin
      .from("transmissions_factures")
      .insert({
        dossier_id: dossierId, facture_id: factureId, canal: "superpdp", hote: HOTE_SUPERPDP, sha256: fichier.sha256,
        cree_par: callerData.user.id,
      })
      .select("id")
      .maybeSingle()
    if (erreurReservation?.code === "23505") {
      return json({ error: "Cette facture a déjà une transmission en cours ou faite : elle ne repart pas.", deja: true }, 409)
    }
    if (erreurReservation || !reservee) {
      // La garde de la table refuse (une facture refusée par son acheteur, rejetée, un avoir interne…) : un refus définitif, en 409
      // sous une phrase d'ici ; tout autre refus, en 500 sous son code. Jamais le texte de la base (règle du lot 4).
      const refus = refusDeLaReservation(erreurReservation)
      console.error(`[superpdp-emit] transmission non réservée : ${refus.statut}`)
      return json({ error: refus.error }, refus.statut)
    }

    // 3. Envoi réel — irréversible, voir en-tête de fichier. external_id (l'id de notre facture,
    // 36 caractères comme tout uuid) sert à la retrouver côté Super PDP en cas de doute.
    // Le délai entier est devant lui (vérifié plus haut) : `appelerSuperPdp` le lui donne. Pas de réponse, ou une réponse coupée :
    // l'issue reste inconnue (statut 0). Une réponse trop lourde garde son statut, sans corps : un 2xx sans identifiant reste
    // une issue inconnue.
    envoiParti = true
    const envoi = await appelerSuperPdp(`${SUPERPDP_ENDPOINT}/v1.beta/invoices?external_id=${encodeURIComponent(facture.id)}`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/xml" },
      body: fichier.xml,
    }, echeance)
    const statutEnvoi = "statut" in envoi ? envoi.statut : 0
    const corpsEnvoi: unknown = "corps" in envoi ? envoi.corps : null
    const issue = issueDeLEnvoi(statutEnvoi, corpsEnvoi)
    console.log(`[superpdp-emit] envoi ${statutEnvoi}, ${issue.etat}`)
    const suivi = issue.etat === "depose"
      ? { etat: issue.etat, flux_id: String(issue.id), detail: issue.detail }
      : issue.etat === "echec" ? { etat: issue.etat, detail: issue.detail } : { detail: issue.detail }
    const { error: erreurSuivi } = await admin
      .from("transmissions_factures")
      .update(suivi)
      .eq("id", reservee.id).eq("etat", "envoi")
    if (erreurSuivi) {
      console.error(`[superpdp-emit] issue de l'envoi non enregistrée sur la transmission : ${citationDeLErreur(erreurSuivi)}`)
    }
    if (issue.etat !== "depose") {
      // Un refus que la transmission n'a pas enregistré la laisse réservée : le dire, sans quoi « Rien n'a été envoyé »
      // ferait recliquer sur un refus « déjà une transmission en cours ».
      const encoreReservee = erreurSuivi && issue.etat === "echec"
        ? " Ce refus n'a pas pu être enregistré : la transmission reste réservée, et la facture ne repartira qu'après vérification."
        : ""
      return json({ error: `${issue.detail}${encoreReservee}` }, 502)
    }

    // LA FACTURE EST PARTIE : plus rien ne se dit en échec (relecture adverse du 12/12/2026). Un numéro que la facture n'a pas
    // pu noter, ou un premier statut que Super PDP n'a pas rendu, faisaient répondre « Erreur inattendue » (500) à une facture
    // transmise. La transmission déposée garde le numéro, et « Actualiser » le retrouve ; la réponse le dit, en succès.
    // Un dépôt que la transmission n'a pas enregistré (superpdp-emit#1, voir `reporterSurLaTransmission`) se retente une fois ;
    // encore en échec, la réponse dit le numéro sous lequel la facture est partie, et que sa transmission ne s'abandonne pas.
    let suiviEcrit = !erreurSuivi
    if (!suiviEcrit) {
      const { error: erreurDuSecondSuivi } = await admin.from("transmissions_factures").update(suivi).eq("id", reservee.id).eq("etat", "envoi")
      if (erreurDuSecondSuivi) console.error(`[superpdp-emit] dépôt toujours non enregistré sur la transmission : ${citationDeLErreur(erreurDuSecondSuivi)}`)
      else suiviEcrit = true
    }
    const avertissements: string[] = []
    const { error: updateError } = await admin.from("factures_emises").update({ superpdp_invoice_id: issue.id }).eq("id", factureId)
    if (updateError) {
      console.error(`[superpdp-emit] numéro Super PDP non écrit sur la facture : ${citationDeLErreur(updateError)}`)
    }
    if (!suiviEcrit) {
      avertissements.push(updateError
        // L'état se nomme comme l'écran le nomme (jourd-5#2) : « Issue inconnue », jamais « en cours », qu'il n'affiche pas.
        ? `La facture est partie sous le numéro Super PDP ${issue.id}, que ni sa transmission ni la facture n'ont pu noter : sa transmission reste « Issue inconnue » et ne doit pas être abandonnée ; le numéro se retrouve sur Super PDP.`
        : `La facture est partie sous le numéro Super PDP ${issue.id}, mais sa transmission n'a pas pu l'enregistrer : elle ne doit pas être abandonnée ; « Actualiser », dans quelques minutes, la reprendra.`)
    } else if (updateError) {
      avertissements.push("Son numéro Super PDP n'a pas pu être noté sur la facture : « Actualiser » le reprendra de sa transmission.")
    }

    // Relit immédiatement l'état (plutôt que de se fier au seul champ `events`, optionnel, de la
    // réponse de création) pour afficher un premier statut sans attendre un clic sur "Actualiser".
    const relu = await actualiserStatut(admin, headers, dossierId, factureId, issue.id, echeance)
    if ("error" in relu) {
      avertissements.push(`Son premier statut n'a pas pu être relu (${relu.error}) : « Actualiser » le relira.`)
      return json({ ok: true, superpdp_invoice_id: issue.id, dernier_statut: null, evenements: [], avertissement: avertissements.join(" ") })
    }
    await reporterSurLaTransmission(admin, factureId, issue.id, relu.evenements)

    return json({
      ok: true, superpdp_invoice_id: issue.id, dernier_statut: relu.dernierStatut, evenements: relu.evenements,
      evenements_ecartes: relu.ecartes, ...(avertissements.length > 0 ? { avertissement: avertissements.join(" ") } : {}),
    })
  } catch (err) {
    // Le genre seul, au journal comme à l'écran — le message d'une exception peut porter ce que Super PDP a rendu. Après le
    // départ de l'envoi (ce qui le suit se dit sans lever), l'issue est inconnue : elle ne se dit jamais « rien n'est parti ».
    console.error(`[superpdp-emit] erreur inattendue (${err instanceof Error ? err.name : typeof err})`)
    return json({
      error: envoiParti
        ? "Une erreur inattendue a suivi l'envoi à Super PDP : la facture est peut-être partie. Vérifiez sur Super PDP avant toute nouvelle tentative."
        : "Une erreur inattendue a interrompu l'échange avec Super PDP, avant tout envoi : rien n'est parti.",
    }, 500)
  }
})
