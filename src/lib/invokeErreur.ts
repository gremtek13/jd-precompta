import { estUneCoupureDuReseau, MORCEAU_NON_CHARGE } from './coupureDuReseau'
import { estUnMorceauPerime } from './morceauPerime'

// supabase-js ne remplit JAMAIS `data` sur une réponse non-2xx d'une Edge Function (voir
// @supabase/functions-js, FunctionsClient : `if (!response.ok) throw new FunctionsHttpError(response)`
// se produit AVANT toute lecture du corps de la réponse) — contrairement à ce qu'un certain nombre
// d'écrans de cette app supposaient (`data?.error`, toujours undefined sur une erreur, quel que soit
// le message JSON réellement renvoyé par la fonction). Le vrai message se lit sur
// `error.context` (la Response brute, jamais consommée à ce stade) via `.json()`.
//
// Découvert en testant l'émission Super PDP en conditions réelles : le serveur renvoyait bien
// "Le SIRET de l'émetteur... est manquant" en JSON avec un statut 400, mais l'écran affichait le
// message générique de repli faute de lire error.context — un bug d'affichage silencieux, présent
// depuis le début sur tous les appels de fonctions Edge de l'app (voir les usages de
// `supabase.functions.invoke`), pas seulement sur Super PDP.
//
// ET SANS PHRASE DE LA FONCTION, L'ANGLAIS DU CLIENT (relecture du 12/12/2026, généralisée depuis l'assistant). Un refus que la
// fonction n'a pas écrit — la passerelle qui refuse un jeton expiré (401, `{ code, message }` sans `error`), la plateforme qui
// coupe la fonction à 150 s (504, 546, page HTML), un 429, une connexion perdue (`FunctionsFetchError`, sans réponse) — se
// rabattait sur `error.message`, c'est-à-dire « Edge Function returned a non-2xx status code » ou « Failed to send a request to
// the Edge Function », affiché tel quel au cabinet ou au client. Et `invoke()` rend aussi, sans l'envelopper, toute erreur
// levée en lisant une réponse 2xx (un JSON tronqué : « Unexpected end of JSON input »). La règle, ici seule, que l'assistant
// reprend avec ses mots (lib/assistantDuNavigateur.ts) :
//   - un 401 dit la session expirée, quelle que soit la phrase du corps (toutes les fonctions y disent « Non authentifié. ») ;
//   - sinon la phrase de la fonction, quand elle en a écrit une non vide ;
//   - sinon une phrase par statut (429 ; 504, 546 et les relais de 502 à 530, une réponse perdue ; le 503 d'une fonction qui n'a
//     pas démarré), une connexion perdue se disant comme telle ;
//   - sinon le repli de l'appelant — JAMAIS `error.message`, qui n'est que l'anglais de supabase-js ou d'un `JSON.parse`.
// Les phrases sont IMPERSONNELLES (ni « vous » ni « tu ») : des écrans du client (« Ventes », sa banque, ses plateformes)
// passent par ici comme ceux du cabinet.

/** Ce qu'un refus sans phrase de la fonction dit de sa cause. */
export type NatureDuRefus = 'session' | 'reseau' | 'delai' | 'frequence' | 'indisponible'

export const MOTS_DES_REFUS_DES_FONCTIONS: Readonly<Record<NatureDuRefus, string>> = {
  session: 'La session a expiré : il faut se reconnecter, puis recommencer.',
  reseau: 'La connexion à internet s’est coupée, ou le serveur n’a pas pu être joint : l’opération a peut-être abouti, il faut le vérifier avant de recommencer.',
  delai: 'Le serveur n’a pas répondu à temps : l’opération a pu aboutir quand même, il faut le vérifier avant de recommencer.',
  frequence: 'Trop de demandes en peu de temps : il faut patienter une minute avant de recommencer.',
  indisponible: 'Le service est momentanément indisponible : il faut réessayer dans un instant.',
}

function reponseDuRefus(error: unknown): Response | null {
  if (!error || typeof error !== 'object' || !('context' in error)) return null
  const context = (error as { context?: unknown }).context
  return context instanceof Response ? context : null
}

/** La phrase que la fonction a écrite dans son corps (`{ error }`, une chaîne non vide), lue sur une COPIE, ou nul. */
async function phraseDuCorps(reponse: Response): Promise<string | null> {
  try {
    // Une copie : un appelant peut relire le corps après (ses drapeaux, son code) ; un corps déjà lu fait lever `clone`.
    const corps: unknown = await reponse.clone().json()
    const phrase = corps && typeof corps === 'object' ? (corps as { error?: unknown }).error : undefined
    return typeof phrase === 'string' && phrase.trim() !== '' ? phrase : null
  } catch {
    // Corps non-JSON (page d'erreur de la plateforme), vide ou déjà lu : aucune phrase.
    return null
  }
}

// UN RELAIS QUI RÉPOND À LA PLACE DE LA FONCTION EST UNE RÉPONSE PERDUE (erreurs-coupures#1, 01/01/2027 ; COUP-Q1 (A), jusque-là
// tenue pour PostgREST, le stockage et l'authentification seuls). Un 502 à 530 sans phrase de la fonction vient d'un relais en
// amont (la passerelle de Supabase, celle de Cloudflare) : la fonction a pu écrire — l'e-mail parti chez Resend, la facture
// déposée — avant que sa réponse se perde. « Indisponible, il faut réessayer » faisait recommencer, et partir un second e-mail ;
// il se dit désormais comme le délai passé (« l'opération a pu aboutir, il faut le vérifier »), que les appelants relisent. Seul
// le 503 que la plateforme rend d'une fonction qui n'a pas démarré (`BOOT_ERROR`, dans le corps ou l'en-tête `sb-error-code` :
// https://supabase.com/docs/guides/functions/status-codes et …/error-codes) n'a rien pu écrire : il reste « indisponible ».
const estUnStatutDeRelais = (statut: number) => statut >= 502 && statut <= 530

/** Vrai quand la plateforme dit que la fonction n'a pas démarré (`BOOT_ERROR`), lu sur une COPIE du corps. */
async function demarrageRate(reponse: Response): Promise<boolean> {
  if (reponse.headers.get('sb-error-code') === 'BOOT_ERROR') return true
  try {
    const corps: unknown = await reponse.clone().json()
    return !!corps && typeof corps === 'object' && (corps as { code?: unknown }).code === 'BOOT_ERROR'
  } catch {
    return false
  }
}

function natureDuStatut(statut: number, nonDemarree: boolean): NatureDuRefus | null {
  if (statut === 401) return 'session'
  if (statut === 429) return 'frequence'
  if (statut === 503 && nonDemarree) return 'indisponible'
  if (statut === 504 || statut === 546 || estUnStatutDeRelais(statut)) return 'delai'
  return null
}

/**
 * Ce qu'un refus d'Edge Function dit, en français : la phrase de la fonction, sinon celle de sa cause (`mots`, par nature :
 * l'assistant passe les siennes), sinon le repli de l'appelant. Jamais le message anglais du client Supabase.
 */
export async function extraireErreurFonction(
  error: unknown,
  repli = 'Une erreur est survenue.',
  mots: Readonly<Record<NatureDuRefus, string>> = MOTS_DES_REFUS_DES_FONCTIONS,
): Promise<string> {
  const reponse = reponseDuRefus(error)
  if (reponse) {
    if (reponse.status === 401) return mots.session
    const phrase = await phraseDuCorps(reponse)
    if (phrase !== null) return phrase
    const nature = natureDuStatut(reponse.status, reponse.status === 503 && await demarrageRate(reponse))
    return nature === null ? repli : mots[nature]
  }
  // Sans réponse : la requête n'est pas partie, ou rien n'est revenu (`FunctionsFetchError`, reconnue à son nom : le module
  // n'importe pas supabase-js, et une valeur d'une autre copie du paquet échapperait à `instanceof`).
  if (error && typeof error === 'object' && (error as { name?: unknown }).name === 'FunctionsFetchError') return mots.reseau
  // Une coupure levée hors de supabase-js (« TypeError: Failed to fetch » en lisant la réponse) se dit comme la connexion perdue,
  // jamais par le repli de l'appelant (« … n'a pas été enregistré », que l'issue inconnue contredirait) ; un morceau de
  // l'application qui n'a pas pu être chargé a sa phrase (12/12/2026).
  if (estUnMorceauPerime(error)) return MORCEAU_NON_CHARGE
  if (estUneCoupureDuReseau(error)) return mots.reseau
  return repli
}

// LE CODE D'UN REFUS, À CÔTÉ DE SA PHRASE (BOR6, 27/11/2026) : une fonction qui veut qu'un appelant RECONNAISSE un refus, sans
// lire sa phrase, rend `{ error, code }` — `extract-piece` refuse ainsi (422, `bordereau`) la lecture d'un document qui a la
// forme d'un bordereau de télétransmission. Le corps se lit sur une COPIE (`clone`) : `extraireErreurFonction` peut encore lire
// la phrase après. Rend `null` sur tout le reste (pas de réponse, corps illisible, pas de code) : un appelant qui ne reconnaît
// rien traite le refus comme hier.
export async function codeDeLErreurFonction(error: unknown): Promise<string | null> {
  if (!error || typeof error !== 'object' || !('context' in error)) return null
  const context = (error as { context?: unknown }).context
  if (!(context instanceof Response)) return null
  try {
    const body: unknown = await context.clone().json()
    if (body && typeof body === 'object' && typeof (body as { code?: unknown }).code === 'string') {
      return (body as { code: string }).code
    }
  } catch {
    // Corps non-JSON, ou déjà lu : aucun code.
  }
  return null
}
