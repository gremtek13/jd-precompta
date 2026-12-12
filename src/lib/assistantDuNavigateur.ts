import { extraireErreurFonction } from './invokeErreur'

// CE QUE L'ÉCRAN DE L'ASSISTANT ENVOIE ET CE QU'IL DIT D'UN REFUS (relecture adverse du 12/12/2026, AssistantTab).
//
// 1. LES BORNES DE LA FONCTION, REDITES. `agent-comptable` ne lit que les vingt derniers tours du fil, chacun coupé à 4 000
//    caractères (`historiqueDuClient`), et la question coupée à 4 000 caractères (`message.trim().slice(0, 4000)`). L'écran
//    envoyait le fil ENTIER — un fil de deux cents tours partait à chaque question, la fonction en jetant tout sauf la fin — et
//    une question de 20 000 caractères partait telle quelle : la fonction n'en lisait que le début, sans le dire, l'historique en
//    gardait le texte entier, et la réponse portait sur une question que personne n'avait posée. L'écran n'envoie plus que ce
//    que la fonction lit, et refuse avant le clic une question plus longue qu'elle. Les constantes sont confrontées à la source
//    de la fonction par assistantDuNavigateur.test.ts : rien ne se copie, la règle reste la sienne.
//
// 2. UN REFUS DIT EN FRANÇAIS. `extraireErreurFonction` rend la phrase du corps quand la fonction en a écrit une ; sinon, le
//    message du client Supabase, en anglais (« Edge Function returned a non-2xx status code », « Failed to send a request to
//    the Edge Function ») : la passerelle qui refuse un jeton expiré (401, sans champ `error`), la plateforme qui coupe la
//    fonction à 150 s, une connexion perdue. L'écran disait alors ce jargon au cabinet. Ici, la phrase de la fonction quand
//    elle existe, sinon une phrase par statut, et une session expirée se dit comme telle.

/** Les tours du fil que la fonction lit au plus (`MAX_TOURS_HISTORIQUE` d'agent-comptable). */
export const TOURS_LUS_PAR_LA_FONCTION = 20
/** Les caractères d'un tour que la fonction lit au plus (`MAX_CARACTERES_TOUR`). */
export const CARACTERES_LUS_D_UN_TOUR = 4000
/** Les caractères d'une question, une fois ses blancs retirés, que la fonction lit au plus. */
export const CARACTERES_LUS_D_UNE_QUESTION = 4000

export interface TourDuFil {
  role: 'user' | 'assistant'
  texte: string
}

/** Le fil tel que la fonction le lira : ses derniers tours, chacun à sa borne. */
export function historiqueEnvoye(messages: readonly TourDuFil[]): TourDuFil[] {
  return messages.slice(-TOURS_LUS_PAR_LA_FONCTION).map((m) => ({ role: m.role, texte: m.texte.slice(0, CARACTERES_LUS_D_UN_TOUR) }))
}

const nombre = new Intl.NumberFormat('fr-FR')

/** Le refus d'une question trop longue pour la fonction, ou nul. */
export function refusDeLaQuestion(saisie: string): string | null {
  const longueur = saisie.trim().length
  if (longueur <= CARACTERES_LUS_D_UNE_QUESTION) return null
  return `Votre question compte ${nombre.format(longueur)} caractères : l’assistant n’en lit que ${nombre.format(CARACTERES_LUS_D_UNE_QUESTION)}. `
    + 'Raccourcissez-la, ou posez-la en plusieurs fois.'
}

export const MOTS_DES_ERREURS_DE_L_ASSISTANT = {
  session: 'Votre session a expiré : reconnectez-vous, puis reposez la question.',
  reseau: 'L’assistant n’a pas pu être joint : vérifiez la connexion à Internet, puis reposez la question.',
  delai: 'L’assistant n’a pas répondu dans le délai de la plateforme : reposez la question, plus précise ou en plusieurs fois.',
  frequence: 'Trop de questions en peu de temps : patientez une minute, puis reposez la question.',
  indisponible: 'L’assistant est momentanément indisponible : réessayez dans un instant.',
  inconnue: 'L’assistant n’a pas pu répondre : réessayez dans un instant.',
  vide: 'L’assistant n’a rendu aucune réponse : reposez la question.',
} as const

function nomDe(erreur: unknown): string | null {
  if (!erreur || typeof erreur !== 'object') return null
  const nom = (erreur as { name?: unknown }).name
  return typeof nom === 'string' ? nom : null
}

function reponseDe(erreur: unknown): Response | null {
  if (!erreur || typeof erreur !== 'object' || !('context' in erreur)) return null
  const contexte = (erreur as { context?: unknown }).context
  return contexte instanceof Response ? contexte : null
}

/** La phrase que la fonction a écrite dans son corps (`{ error }`), lue sur une copie, ou nul. */
async function phraseDuCorps(reponse: Response): Promise<string | null> {
  try {
    const corps: unknown = await reponse.clone().json()
    const phrase = corps && typeof corps === 'object' ? (corps as { error?: unknown }).error : undefined
    return typeof phrase === 'string' && phrase.trim() !== '' ? phrase : null
  } catch {
    return null
  }
}

function parStatut(statut: number): string {
  if (statut === 401) return MOTS_DES_ERREURS_DE_L_ASSISTANT.session
  if (statut === 429) return MOTS_DES_ERREURS_DE_L_ASSISTANT.frequence
  if (statut === 504 || statut === 546) return MOTS_DES_ERREURS_DE_L_ASSISTANT.delai
  if (statut === 502 || statut === 503) return MOTS_DES_ERREURS_DE_L_ASSISTANT.indisponible
  return MOTS_DES_ERREURS_DE_L_ASSISTANT.inconnue
}

/**
 * Ce que l'écran dit de l'erreur que `functions.invoke('agent-comptable')` rend. La phrase de la fonction quand elle en a écrit
 * une (le plafond atteint, illisible, la question de plus de deux minutes, le dossier introuvable…), sauf sur un 401 : la
 * session a expiré, et c'est ce qu'il faut faire qui se dit. Sans phrase, le statut ; sans réponse, la connexion.
 */
export async function messageDErreurDeLAssistant(erreur: unknown): Promise<string> {
  const reponse = reponseDe(erreur)
  if (reponse) {
    if (reponse.status === 401) return MOTS_DES_ERREURS_DE_L_ASSISTANT.session
    if ((await phraseDuCorps(reponse)) !== null) return extraireErreurFonction(erreur, MOTS_DES_ERREURS_DE_L_ASSISTANT.inconnue)
    return parStatut(reponse.status)
  }
  if (nomDe(erreur) === 'FunctionsFetchError') return MOTS_DES_ERREURS_DE_L_ASSISTANT.reseau
  return MOTS_DES_ERREURS_DE_L_ASSISTANT.inconnue
}
