// Edge Function : synchronisation des factures (reçues ET émises) via Super PDP (plateforme de
// dématérialisation partenaire agréée DGFiP, https://www.superpdp.tech). Aucun dossier n'émet
// actuellement de facture de vente électronique — en pratique cette synchro ne remonte donc pour
// l'instant que des achats — mais les deux sens sont gérés dès maintenant : l'expert-comptable en
// aura besoin dès qu'un dossier facturera via une PDP, pas seulement pour la réception.
//
// Fonctionnement : Super PDP normalise n'importe quel format reçu (Factur-X, UBL, CII...) en une
// structure unique "en_invoice" (norme EN16931) — on n'a donc jamais besoin de parser un PDF ou un
// XML nous-mêmes, contrairement à une intégration Factur-X faite maison. On y lit directement tiers,
// dates et montants, avec une confiance "haute" (donnée structurée officielle, pas de l'OCR).
//
// Chaque dossier a ses propres identifiants OAuth2 (voir superpdp-credentials) : une application
// Super PDP est rattachée à une seule entreprise/SIRET, impossible de mutualiser.
//
// Comme tout import (voir ImportDossierModal, receive-email) : une facture importée arrive en
// statut "a_valider", jamais validée automatiquement — rien ne s'écrit comme définitif sans un clic
// explicite du cabinet. La déduplication se fait par superpdp_invoice_id (voir migration), pas par
// contenu : une resynchronisation répétée ne réimporte jamais deux fois la même facture.
//
// Le document attaché à la pièce est un résumé texte lisible généré à partir de en_invoice (Super PDP
// ne semble pas exposer de téléchargement du fichier original reçu dans son API actuelle — seulement
// la structure normalisée) : si une telle route existe, on pourra la brancher ici pour joindre le
// vrai PDF/XML plus tard sans rien changer au reste du flux.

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

/** Un champ du corps qui se lit comme un texte : un texte, ou rien (absent, nul — « requis » le refuse ensuite). */
function texteOuAbsent(valeur: unknown): valeur is string | null | undefined {
  return valeur == null || typeof valeur === "string"
}

// Le dossier se désigne par un identifiant de la forme d'un UUID, jugé avec le corps (revue de sécurité du 12/12/2026) : un
// texte quelconque partait dans l'appel à la base, dont le refus du cast se lisait comme une panne.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const SUPERPDP_ENDPOINT = "https://api.superpdp.tech"
// Borne défensive : évite qu'une synchronisation ne tourne indéfiniment sur un très gros historique.
// Largement suffisant en usage normal (une synchro régulière ne rattrape jamais des milliers de
// factures d'un coup) ; augmenter si un dossier a un vrai retard à rattraper. Elle compte les factures
// NOUVELLES (celles que le dossier n'a pas déjà) ; la relève lit au plus vingt pages de la liste.
const MAX_FACTURES_PAR_SYNC = 100
const PAGES_PAR_SYNC = 20

interface EnInvoiceMontant { value: string; currency_code: string }
interface EnInvoiceParty { name: string }
interface EnInvoice {
  number: string
  issue_date: string
  // Le type du document (BT-3, liste UNTDID 1001), un entier selon la référence publique de l'API ; lu sans rien supposer.
  type_code?: unknown
  seller: EnInvoiceParty
  buyer: EnInvoiceParty
  totals: {
    total_without_vat: string
    total_vat_amount: EnInvoiceMontant
    total_with_vat: string
  }
  lines?: { item_information?: { name?: string }; net_amount?: string }[]
}
interface InvoiceListItem { id: number; direction: "in" | "out" }

// L'IDENTIFIANT D'UNE FACTURE RENDU PAR SUPER PDP (relecture adverse de sécurité des Edge Functions, 27/11/2026). La liste le
// rend dans un JSON que rien ne vérifiait : il partait tel quel dans l'adresse du détail (`/v1.beta/invoices/${id}`), dans
// celle de la page suivante (`starting_after_id`), dans le chemin du stockage (`<dossier>/superpdp-${id}.txt`) et dans la
// colonne `superpdp_invoice_id` (un bigint). Une valeur qui n'est pas un entier exact — « ../ », « 1?x= », un nombre décimal
// ou trop grand pour se relire à l'identique — pouvait viser une autre adresse de la plateforme ou un autre chemin du seau
// (le premier segment, le dossier, ne change pas, mais `superpdp-` suivi d'autre chose, si). Un élément ne part donc
// nulle part sans `Number.isSafeInteger` : sinon il s'écarte et se COMPTE, sa valeur jamais recopiée au journal ni dans la
// réponse ; et la pagination s'arrête sur un dernier identifiant qui ne se lit pas.
const identifiantLisible = (id: unknown): id is number => Number.isSafeInteger(id)
interface InvoiceDetail { id: number; direction: "in" | "out"; en_invoice?: EnInvoice }

// ── DÉBUT COPIE typesDeDocument (copié dans superpdp-sync ; typesDeDocumentCopie.test.ts) ──────────────────────────────────
// Les types de document (BT-3) : ceux que la norme EN 16931 admet (règle BR-CL-01, liste UNTDID 1001), tels que les
// publient les artefacts de validation de la Commission européenne — en UBL, la liste des avoirs (CreditNoteTypeCode)
// et celle des factures (InvoiceTypeCode), où 81, un avoir, figure aussi : il compte en avoir. Sans la facture proforma
// (325), qui n'est pas une pièce comptable. Les types que la DGFiP admet (règle G1.01 de ses spécifications externes :
// 380 et 381, 384 rectificative, 386 d'acompte, 389 autofacture, 393 affacturée, 261 autofacture d'avoir, 396 avoir
// affacturé, 471 à 473 et 500 à 503 leurs combinaisons) y figurent tous. factureElectronique.test.ts épingle les deux.
export const TYPES_AVOIR = new Set(['81', '83', '261', '262', '296', '308', '381', '396', '420', '458', '502', '503', '532'])
export const TYPES_FACTURE = new Set([
  '71', '80', '82', '84', '102', '130', '202', '203', '204', '211', '218', '219', '295', '326', '331', '380', '382',
  '383', '384', '385', '386', '387', '388', '389', '390', '393', '394', '395', '456', '457', '471', '472', '473', '500',
  '501', '527', '553', '575', '623', '633', '751', '780', '817', '870', '875', '876', '877', '935',
])
// ── FIN COPIE typesDeDocument ───────────────────────────────────────────────────────────────────────────────────────────────

// LE TYPE DU DOCUMENT (superpdp-sync#2, relecture adverse du 01/01/2027). Un avoir s'importait comme une facture : ses montants
// tels que rendus, en confiance « haute », « Facture » dans le résumé et le nom du fichier — une charge, ou une recette, comptée
// là où elle se réduit. La référence publique de l'API (https://www.superpdp.tech, GET /v1.beta/invoices/{id}, version
// 1.45.0.beta) dit le type (`en_invoice.type_code`, BT-3) ; elle ne dit pas le signe des montants d'un avoir normalisé (la norme
// les porte positifs, le type disant l'avoir ; `amount_due_for_payment` « peut être négatif »). Rien ne se devine : un avoir, ou un
// type absent ou que la norme ne nomme pas, s'importe SANS montants, en confiance « basse », le résumé et le nom du fichier le
// disant — ses montants se saisissent à la lecture du document. Seul un type de facture garde ses montants, comme hier.
// Le type lu (`bt3`) n'est repris dans le résumé que de la forme d'un code de la liste : quatre chiffres au plus.
type NatureDuDocument = { nature: "facture" | "avoir" | null; bt3: string | null }
function natureDuDocument(inv: EnInvoice): NatureDuDocument {
  const brut = inv.type_code
  const bt3 = typeof brut === "number" && Number.isSafeInteger(brut) && brut >= 0 && brut <= 9999 ? String(brut)
    : typeof brut === "string" && /^[0-9]{1,4}$/.test(brut) ? brut
    : null
  if (bt3 !== null && TYPES_AVOIR.has(bt3)) return { nature: "avoir", bt3 }
  if (bt3 !== null && TYPES_FACTURE.has(bt3)) return { nature: "facture", bt3 }
  return { nature: null, bt3 }
}
const NOM_DU_DOCUMENT = { facture: "Facture", avoir: "Avoir", inconnu: "Document" } as const

// ── DÉBUT PAGINATION ─────────────────────────────────────────────────────────────────────────────
// PostgREST plafonne le nombre de lignes rendues par requête (réglage « Max rows », 1 000 par
// défaut) et ne le signale PAS. Copie auto-portée de `src/lib/lectureComplete.ts` (une Edge Function
// n'importe rien de `src/`), gardée par un test qui EXTRAIT cette boucle et l'exécute contre la
// copie de `src/` — les trois décisions de l'original sont conservées mot pour mot : on avance de ce
// qui a été RENDU, le compte annoncé fait foi (et son absence vaut incomplet), le tri est TOTAL.
interface TrancheLue<T> {
  data: T[] | null
  error: { message: string } | null
  count: number | null
}

interface LectureComplete<T> {
  lignes: T[]
  complete: boolean
  motif: string | null
}

const TAILLE_TRANCHE = 500

// L'accord d'un mot avec un nombre : le pluriel commence à deux (« 1 ligne lue », « 2 lignes lues »).
function accordDe(n: number, mot: string): string {
  return n >= 2 ? `${mot}s` : mot
}

// La cause d'un refus : son code seul, jamais le message de la base, que le motif porterait au modèle ou au journal (la règle
// du lot 4, 25/12/2026). src/ dit en plus la coupure du réseau en français (`causeDuRefus`) : seule divergence, que
// edgeFunctionsPaginees.test.ts tient.
function codeDuRefusDeLaTranche(error: unknown): string {
  const code = error !== null && typeof error === "object" ? (error as { code?: unknown }).code : undefined
  return typeof code === "string" && /^[A-Za-z0-9_]{1,40}$/.test(code) ? `code ${code}` : "erreur sans code"
}

// Une liste qu'une écriture change entre deux tranches (lectures-socle#1, 01/01/2027) : le compte annoncé qui change, ou une ligne
// d'une tranche précédente qui revient (son `id`), la fait relire une fois, entière ; changée encore, elle se dit partielle. Une
// lecture d'une seule tranche est un instantané : jamais relue. La règle et son pourquoi : src/lib/lectureComplete.ts.
const LISTE_CHANGEE_PENDANT_LA_LECTURE =
  "la liste a changé pendant la lecture, et encore pendant sa relecture : il suffit de relire, ou de recharger la page"

function identifiantDe(ligne: unknown): unknown {
  if (ligne === null || typeof ligne !== "object") return undefined
  const id = (ligne as { id?: unknown }).id
  return typeof id === "string" || typeof id === "number" ? id : undefined
}

async function unePasse<T>(
  tranche: (debut: number, fin: number) => PromiseLike<TrancheLue<T>>,
  taille: number,
): Promise<{ lecture: LectureComplete<T>; changee: boolean }> {
  const lignes: T[] = []
  let annonce: number | null = null
  const recus = new Set<unknown>()
  const changee = () => ({ lecture: { lignes, complete: false, motif: LISTE_CHANGEE_PENDANT_LA_LECTURE }, changee: true })

  for (;;) {
    const { data, error, count } = await tranche(lignes.length, lignes.length + taille - 1)
    if (error) {
      return { lecture: { lignes, complete: false, motif: `lecture interrompue après ${lignes.length} ${accordDe(lignes.length, 'ligne')} : ${codeDuRefusDeLaTranche(error)}` }, changee: false }
    }
    if (count != null) {
      if (annonce != null && count !== annonce) return changee()
      annonce = count
    }
    const lot = data ?? []
    const identifiants = lot.map(identifiantDe).filter((id) => id !== undefined)
    if (identifiants.some((id) => recus.has(id))) return changee()
    for (const id of identifiants) recus.add(id)
    lignes.push(...lot)

    if (lot.length === 0) break
    if (annonce != null && lignes.length >= annonce) break
    if (annonce == null && lot.length < taille) break
  }

  if (annonce == null) {
    return { lecture: { lignes, complete: false, motif: `la base n'a pas annoncé de total : ${lignes.length} ${accordDe(lignes.length, 'ligne')} ${accordDe(lignes.length, 'lue')}, sans garantie que ce soit tout` }, changee: false }
  }
  if (lignes.length !== annonce) {
    return { lecture: { lignes, complete: false, motif: `${lignes.length} ${accordDe(lignes.length, 'ligne')} ${accordDe(lignes.length, 'lue')} sur ${annonce} ${accordDe(annonce, 'annoncée')}` }, changee: false }
  }
  return { lecture: { lignes, complete: true, motif: null }, changee: false }
}

async function lireTout<T>(
  tranche: (debut: number, fin: number) => PromiseLike<TrancheLue<T>>,
  taille: number = TAILLE_TRANCHE,
): Promise<LectureComplete<T>> {
  const premiere = await unePasse(tranche, taille)
  if (!premiere.changee) return premiere.lecture
  return (await unePasse(tranche, taille)).lecture
}
// ── FIN PAGINATION ───────────────────────────────────────────────────────────────────────────────

// ── DÉBUT RÉSEAU SUPER PDP ───────────────────────────────────────────────────────────────────────────────────────────
// LE MUR DU RÉSEAU (relecture adverse du 12/12/2026, comme plateforme-agreee). Aucun appel à Super PDP n'avait de délai, et une
// synchronisation en enchaîne jusqu'à cent vingt et un (le jeton, vingt pages, cent détails) : Super PDP lente, la fonction était
// coupée à 150 s, sans réponse, des pièces écrites que personne ne voyait dites. Chaque appel dure donc 25 s au plus, aucun ne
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

// Résumé texte lisible d'une facture EN16931 — sert de document attaché à la pièce en l'absence
// d'accès au fichier original (voir note en tête de fichier). Volontairement simple, pas un vrai
// rendu de facture : juste de quoi identifier le document sans ambiguïté à l'ouverture.
function resumeTexteFacture(inv: EnInvoice, invoiceId: number, direction: "in" | "out", type: NatureDuDocument): string {
  const lignes = (inv.lines ?? [])
    .map((l) => `  - ${l.item_information?.name ?? "(sans libellé)"} : ${l.net_amount ?? "?"} € HT`)
    .join("\n")
  // Le titre et la réserve disent la nature lue (superpdp-sync#2) : une pièce sans montants ne se lit pas comme une facture.
  const titre = type.nature === "facture" ? `Facture ${direction === "in" ? "reçue" : "émise"}`
    : `${type.nature === "avoir" ? NOM_DU_DOCUMENT.avoir : NOM_DU_DOCUMENT.inconnu} ${direction === "in" ? "reçu" : "émis"}`
  const reserve = type.nature === "avoir"
    ? `Un avoir (type ${type.bt3}) : ses montants ne sont pas repris sur la pièce, leur signe n'étant pas sûr ; à saisir à la lecture du document.\n`
    : type.nature === null
      ? `Type du document ${type.bt3 === null ? "absent ou illisible" : `${type.bt3}, que la norme ne nomme pas`} : ni une facture ni un avoir connus, ses montants ne sont pas repris sur la pièce ; à vérifier.\n`
      : ""
  return `${titre} via Super PDP (id ${invoiceId})
${reserve}Numéro : ${inv.number}
Date d'émission : ${inv.issue_date}
Fournisseur : ${inv.seller?.name ?? "?"}
Client : ${inv.buyer?.name ?? "?"}

Total HT : ${inv.totals?.total_without_vat ?? "?"} €
Total TVA : ${inv.totals?.total_vat_amount?.value ?? "?"} €
Total TTC : ${inv.totals?.total_with_vat ?? "?"} €
${lignes ? `\nLignes :\n${lignes}\n` : ""}
Ce document est un résumé généré automatiquement à partir des données structurées transmises par
Super PDP — à vérifier comme toute pièce "à valider", pas un rendu du fichier original.
`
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
  // Un JSON lisible n'est pas encore un objet : lire un champ de `null` levait, et `Deno.serve` rendait alors un 500
  // en texte brut, sans en-tête CORS, que la page ne pouvait pas lire (le patron d'agent-comptable, 09/10/2026). Le
  // navigateur envoie toujours un objet ; tout le reste se refuse ici, avant le dossier et avant Super PDP.
  if (corps === null || typeof corps !== "object" || Array.isArray(corps)) {
    return json({ error: "Corps de requête invalide : un objet JSON est attendu." }, 400)
  }
  // Même porte pour un champ reçu sous une autre forme qu'un texte (un nombre) : `.trim()` y levait. Absent ou nul,
  // le champ tombe sur le refus « requis » juste après.
  const dossierIdLu = (corps as { dossierId?: unknown }).dossierId
  if (!texteOuAbsent(dossierIdLu)) {
    return json({ error: "dossierId doit être un texte." }, 400)
  }
  const dossierId = dossierIdLu?.trim()
  if (!dossierId || !UUID.test(dossierId)) {
    return json({ error: "dossierId, l'identifiant du dossier, est requis." }, 400)
  }

  // Un seul appel, avec le JWT de l'appelant : réutilise exactement la même fonction que les règles de
  // sécurité de la base (voir migration hiérarchie_comptables) — super-admin, chef de cabinet ou
  // comptable simple assigné à ce dossier précisément. Une lecture en erreur n'est pas un refus (revue de sécurité du
  // 12/12/2026) : 503 qui le dit, comme superpdp-emit, rien de lu ni d'appelé.
  const { data: aAcces, error: erreurAcces } = await supabaseAsCaller.rpc("admin_du_dossier", { p_dossier_id: dossierId })
  if (erreurAcces) {
    return json({ error: `L'accès à ce dossier n'a pas pu être vérifié (${citationDeLErreur(erreurAcces)}).` }, 503)
  }
  if (!aAcces) {
    return json({ error: "Dossier introuvable." }, 404)
  }
  // Le module « Facture électronique » du cabinet du dossier (bloc OPTION DU CABINET) : après l'appelant, avant toute
  // lecture des identifiants et tout appel à la plateforme.
  const refusModule = await refusDuModule(supabaseAsCaller, dossierId, "facture_electronique")
  if (refusModule) return json({ error: refusModule.error }, refusModule.statut)

  // Une lecture en erreur n'est pas une absence (revue de sécurité du 12/12/2026) : « non configurés » ferait ressaisir des
  // identifiants sur une panne passagère. 503 qui le dit, comme superpdp-credentials et superpdp-emit ; le secret ne se
  // cite jamais (seul le message de l'erreur de lecture part).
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

  try {
    // LA MÊME LECTURE QUE LE DÉDOUBLONNAGE, ET C'EST LA PLUS COÛTEUSE DES TROIS COPIES. Elle se fait avant le jeton et la
    // liste depuis superpdp-sync#1 (la relève s'arrête sur les factures nouvelles) : refusée, elle ne coûte aucun appel.
    // Son erreur était jetée : une lecture refusée rendait `idsConnus` VIDE, donc `aTraiter` =
    // TOUTES les factures de la page, et la synchronisation réimportait en un clic celles déjà
    // présentes — jusqu'à MAX_FACTURES_PAR_SYNC pièces en double, venues d'une plateforme agréée
    // DGFiP, donc autant de charges comptées deux fois. Et rien ne l'aurait dit : la fonction
    // répond « N importées », ce qui est vrai.
    // ET UNE LISTE TRONQUÉE FAIT LE MÊME DÉGÂT QU'UNE LISTE VIDE, en moins visible : un dossier qui
    // dépasse le plafond de PostgREST réimporte tout ce qui tombe au-delà de la coupure. C'est le
    // raisonnement de `chargerHashsExistants`, qui LÈVE pour cette raison exacte — une liste
    // d'empreintes tronquée n'est pas une liste plus courte, c'est un dédoublonnage qui laisse
    // passer tout ce qu'elle ne contient pas.
    const lectureDeja = await lireTout<{ superpdp_invoice_id: number }>((debut, fin) =>
      admin
        .from("pieces")
        .select("superpdp_invoice_id", { count: "exact" })
        .eq("dossier_id", dossierId)
        .not("superpdp_invoice_id", "is", null)
        .order("id")
        .range(debut, fin))
    if (!lectureDeja.complete) {
      return json({
        error: `Les factures déjà importées n'ont pas pu être lues en entier (${lectureDeja.motif}). La synchronisation est interrompue : sans cette liste, elle réimporterait celles qui sont déjà là. Réessayez dans un instant.`,
      }, 503)
    }
    const idsConnus = new Set(lectureDeja.lignes.map((p) => p.superpdp_invoice_id))

    const jeton = await obtenirToken(creds.client_id, creds.client_secret, echeance)
    if ("error" in jeton) return json({ error: `${jeton.error} Rien n'a été importé.` }, jeton.statut)
    const headers = { Authorization: `Bearer ${jeton.jeton}` }


    // LA RELÈVE, DES PLUS RÉCENTES AUX PLUS ANCIENNES (superpdp-sync#1, relecture adverse du 01/01/2027). La page suivante se
    // demandait par `starting_after_id`, et la boucle suivait `has_after` : sous `order=desc`, la référence publique de l'API
    // (https://www.superpdp.tech, GET /v1.beta/invoices, version 1.45.0.beta) les dit des identifiants plus GRANDS — la première
    // page n'en laisse aucun. La synchronisation ne lisait que les cent factures les plus récentes : celles d'au-delà n'étaient
    // jamais importées, et rien ne le disait. La page suivante se demande par `ending_before_id` (les identifiants strictement
    // plus petits que le dernier de la page) tant que `has_before` le dit ; les factures déjà au dossier se lisent d'abord (plus
    // haut), et la relève s'arrête à MAX_FACTURES_PAR_SYNC factures nouvelles, à PAGES_PAR_SYNC pages, sur un dernier
    // identifiant illisible ou qui ne recule pas, ou quand le reste du mur ne laisse plus un appel entier pour une page de plus :
    // si Super PDP en garde d'autres, plus anciennes, la réponse le dit (`tronquee`), jamais le silence. Une page qui ne se lit
    // pas arrête tout, avant le moindre import.
    //
    // CE QUE LA RELANCE FAIT, SELON LA COUPURE (jourd-5#1, jourd-6#1, relecture adverse du 01/01/2027). Rien ne se garde d'une
    // synchronisation à l'autre : chacune repart de la plus récente. Arrêtée à cent factures NOUVELLES, une relance va plus loin,
    // les factures importées devenues connues ; arrêtée à vingt pages, sur un identifiant illisible ou une page qui ne recule pas,
    // elle relit les mêmes pages et s'arrête au même endroit ; arrêtée par la lenteur de Super PDP, elle ne va plus loin que s'il
    // répond plus vite. La phrase dit chacune, et ne promet que ce que la relance fait.
    const aTraiter: InvoiceListItem[] = []
    const vues = new Set<number>()
    let ecartees = 0
    let dejaConnues = 0
    let coupure: "nouvelles" | "historique" | "lenteur" | null = null
    let avant: number | undefined
    releve: for (let page = 0; ; page++) {
      if (page === PAGES_PAR_SYNC || (page > 0 && echeance - Date.now() < DELAI_APPEL_MS + RESTE_MINIMAL_D_UN_APPEL_MS)) {
        coupure = page === PAGES_PAR_SYNC ? "historique" : "lenteur"
        break
      }
      const url = new URL(`${SUPERPDP_ENDPOINT}/v1.beta/invoices`)
      url.searchParams.set("order", "desc")
      if (avant !== undefined) url.searchParams.set("ending_before_id", String(avant))
      const r = await appelerSuperPdp(url, { headers }, echeance)
      if (!("corps" in r) || r.statut < 200 || r.statut >= 300) {
        const refus = refusDeSuperPdp("liste des factures", r)
        return json({ error: `${refus.error} Rien n'a été importé.` }, refus.statut)
      }
      const body = r.corps as { data?: unknown; has_before?: unknown } | null
      const data: unknown[] = Array.isArray(body?.data) ? body.data : []
      // Les deux sens : "in" (reçue → achat) et "out" (émise → vente) — voir note en tête de fichier.
      for (const element of data) {
        // Un élément sans identifiant lisible s'écarte ici, avant toute adresse et tout chemin, et se compte.
        const id = element !== null && typeof element === "object" ? (element as { id?: unknown }).id : undefined
        if (!identifiantLisible(id)) {
          ecartees++
          continue
        }
        if (vues.has(id)) continue
        vues.add(id)
        if (idsConnus.has(id)) {
          dejaConnues++
          continue
        }
        if (aTraiter.length === MAX_FACTURES_PAR_SYNC) {
          coupure = "nouvelles"
          break releve
        }
        aTraiter.push(element as InvoiceListItem)
      }
      if (body?.has_before !== true) break
      const dernier = data.length === 0 ? undefined : (data[data.length - 1] as { id?: unknown } | null)?.id
      if (!identifiantLisible(dernier) || (avant !== undefined && dernier >= avant) || aTraiter.length === MAX_FACTURES_PAR_SYNC) {
        coupure = aTraiter.length === MAX_FACTURES_PAR_SYNC ? "nouvelles" : "historique"
        break
      }
      avant = dernier
    }

    let importees = 0
    let enAttenteTraitement = 0
    const erreurs: string[] = []
    if (ecartees > 0) {
      // Le compte seul, au journal comme dans la réponse : jamais la valeur rendue.
      console.warn(`[superpdp-sync] ${ecartees} élément(s) de la liste sans identifiant lisible, écarté(s)`)
      erreurs.push(`${ecartees} facture(s) rendue(s) par Super PDP sans identifiant lisible : écartée(s), rien d'importé pour elle(s).`)
    }

    // Au mur du réseau, la boucle s'arrête : ce qui reste n'a pas de pièce, et la synchronisation suivante le reprend.
    let restantes = 0
    for (const [rang, item] of aTraiter.entries()) {
      if (!(echeance - Date.now() >= RESTE_MINIMAL_D_UN_APPEL_MS)) {
        restantes = aTraiter.length - rang
        break
      }
      try {
        const r = await appelerSuperPdp(`${SUPERPDP_ENDPOINT}/v1.beta/invoices/${item.id}`, { headers }, echeance)
        const detail = "corps" in r && r.statut >= 200 && r.statut < 300 && r.corps !== null && typeof r.corps === "object"
          ? r.corps as InvoiceDetail
          : null
        if (!detail) {
          erreurs.push(`Facture ${item.id} : ${refusDeSuperPdp("détail", r).error}`)
          continue
        }
        if (!detail.en_invoice) {
          // Encore en cours de traitement côté Super PDP (asynchrone) — pas encore d'erreur, sera
          // repris à la prochaine synchronisation puisqu'aucune pièce n'a été créée pour cet id.
          enAttenteTraitement++
          continue
        }

        const inv = detail.en_invoice
        // Achat (reçue) : le tiers est le fournisseur (seller). Vente (émise) : le tiers est le
        // client facturé (buyer) — comme pour une pièce de vente saisie normalement.
        const estAchat = item.direction === "in"
        const tiers = estAchat ? inv.seller?.name : inv.buyer?.name
        const type = natureDuDocument(inv)
        const texte = resumeTexteFacture(inv, item.id, item.direction, type)
        const nomFichier = `${NOM_DU_DOCUMENT[type.nature ?? "inconnu"]} Super PDP ${inv.number || item.id} - ${tiers ?? "tiers inconnu"}.txt`
        // Les montants d'un type de facture seul (superpdp-sync#2) ; ceux d'un avoir ou d'un type inconnu se saisissent.
        const totaux = type.nature === "facture" ? inv.totals : undefined
        // LA CLÉ DU RÉSUMÉ EST TIRÉE AU HASARD, SANS ÉCRASEMENT (SPDP-Q2 (A), 14/12/2026) : sous la clé fixe
        // `<dossier>/superpdp-<id>.txt`, déposée en écrasant, deux synchronisations concurrentes écrivaient le même objet, et
        // retirer le fichier d'une pièce refusée aurait pu effacer celui de l'autre. La clé de tout dépôt (le bloc
        // cleDuFichier, PATIENT-Q2), jamais un objet existant remplacé.
        const path = cleDuFichierDepose(dossierId, Date.now(), "text/plain")
        const { error: uploadError } = await admin.storage.from("pieces").upload(path, new Blob([texte], { type: "text/plain" }), { upsert: false })
        if (uploadError) {
          // Le message du stockage ne part ni à l'écran ni au journal (la règle du lot 4) : rien n'est déposé, rien ne s'écrit.
          erreurs.push(`Facture ${item.id} : le document n'a pas pu être enregistré, rien d'importé pour elle.`)
          continue
        }

        const { error: insertError } = await admin.from("pieces").insert({
          dossier_id: dossierId,
          source: "superpdp",
          storage_path: path,
          nom_fichier: nomFichier,
          superpdp_invoice_id: item.id,
          type_piece: estAchat ? "achat" : "vente",
          statut: "a_valider",
          date_piece: inv.issue_date || null,
          tiers: tiers || null,
          montant_ht: totaux?.total_without_vat ? Number(totaux.total_without_vat) : null,
          montant_tva: totaux?.total_vat_amount?.value ? Number(totaux.total_vat_amount.value) : null,
          montant_ttc: totaux?.total_with_vat ? Number(totaux.total_with_vat) : null,
          confiance: type.nature === "facture" ? "haute" : "basse",
        })
        if (insertError) {
          // LE RÉSUMÉ NE REPART QUE SUR UN REFUS RENDU PAR LA BASE, SON RETRAIT VÉRIFIÉ (SPDP-Q2 (A), la règle de DEPOT-EDGE-Q1) :
          // sans réponse, la pièce a pu être écrite, et la retirer la laisserait sans fichier ; il reste, et la réponse le dit.
          // Une pièce écrite se reconnaît à la synchronisation suivante (`superpdp_invoice_id`). Le code seul, jamais le message.
          const code = typeof insertError.code === "string" && /^[0-9A-Z]{1,12}$/.test(insertError.code) ? insertError.code : "sans code"
          if (!refusRenduParLaBase(insertError)) {
            console.error(`[superpdp-sync] facture ${item.id} : la base n'a pas répondu, le résumé déposé laissé`)
            erreurs.push(`Facture ${item.id} : la base n'a pas répondu, on ne sait pas si la pièce a été écrite ; son document reste. La synchronisation suivante reconnaît une facture déjà importée.`)
            continue
          }
          const laisse = !(await retirerLeResume(admin, path))
          erreurs.push(`Facture ${item.id} : la pièce n'a pas pu être écrite (${code}).${laisse ? " Son document n'a pas pu être retiré : il reste dans le dossier, sans pièce qui le désigne." : ""}`)
          continue
        }
        importees++
      } catch (err) {
        // Le genre seul, au journal comme à l'écran : le message d'une exception peut porter ce que Super PDP a rendu.
        console.error(`[superpdp-sync] facture ${item.id} : erreur inattendue (${err instanceof Error ? err.name : typeof err})`)
        erreurs.push(`Facture ${item.id} : une erreur inattendue l'a arrêtée, rien d'importé pour elle.`)
      }
    }
    if (coupure === "nouvelles") {
      erreurs.push("D'autres factures, plus anciennes, restent chez Super PDP : cette synchronisation ne les a pas lues. Relancez-la pour les importer.")
    } else if (coupure === "historique") {
      erreurs.push("Super PDP garde des factures plus anciennes que cette synchronisation n'a pas pu lire. Une nouvelle synchronisation repart des plus récentes et s'arrêtera au même endroit : elle ne les lira pas non plus. Vérifiez sur Super PDP celles qui manqueraient au dossier.")
    } else if (coupure === "lenteur") {
      erreurs.push("Super PDP a répondu trop lentement : cette synchronisation s'est arrêtée avant de lire les factures plus anciennes. Une nouvelle synchronisation repart des plus récentes : elle ne les atteindra que si Super PDP répond plus vite.")
    }
    if (restantes > 0) {
      erreurs.push(`${restantes} facture(s) restent à importer : Super PDP a tardé, et la fonction s'est arrêtée avant d'être coupée — relancez la synchronisation.`)
    }

    return json({
      importees,
      deja_connues: dejaConnues,
      en_attente_traitement: enAttenteTraitement,
      ecartees,
      restantes,
      tronquee: coupure !== null,
      erreurs,
    })
  } catch (err) {
    console.error(`[superpdp-sync] erreur inattendue (${err instanceof Error ? err.name : typeof err})`)
    return json({ error: "Une erreur inattendue a interrompu la synchronisation : relancez-la dans un instant." }, 500)
  }
})

// Le retrait du résumé d'une pièce refusée, VÉRIFIÉ (SPDP-Q2 (A), DEPOT-EDGE-Q1) : retiré seulement si le stockage le NOMME
// retiré (le bloc retraitDuDepot) ; une erreur, une exception ou une réponse qui ne le nomme pas le laissent, compté au
// journal — jamais le chemin. Ne lève jamais.
async function retirerLeResume(admin: ReturnType<typeof createClient>, chemin: string): Promise<boolean> {
  let retires: string[] = []
  try {
    const { data, error } = await admin.storage.from("pieces").remove([chemin])
    retires = error ? [] : cheminsRetires([chemin], nomsRendusRetires(data))
  } catch {
    retires = []
  }
  if (retires.length === 0) console.error("[superpdp-sync] 1 résumé déposé non retiré")
  return retires.length === 1
}

// Le bloc de src/lib/retraitDuDepot.ts, copié au caractère près (retraitDuDepotCopie.test.ts).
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

// Le bloc de src/lib/cleDuFichier.ts, copié au caractère près (cleDuFichierCopie.test.ts).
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
