import { extraireErreurFonction, type NatureDuRefus } from './invokeErreur'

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
//    fonction à 150 s, une connexion perdue. L'écran disait alors ce jargon au cabinet. La règle — la phrase de la fonction
//    quand elle existe, sinon une phrase par statut, une session expirée dite comme telle — vit depuis dans
//    `extraireErreurFonction` pour tous les écrans ; l'assistant n'y apporte que ses mots, vouvoyés (un écran du cabinet seul).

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

// ASSIST4-Q1 (A), 14/12/2026 : fermer le volet pendant une réponse démontait l'écran ; la réponse s'enregistrait, mais le volet
// rouvert montrait la question sans elle, et la reposer faisait un second appel facturé. La garde du panneau retient la fermeture
// tant que la réponse n'est pas revenue, sous cette phrase.
export const FERMETURE_RETENUE_PENDANT_LA_REPONSE = 'Une réponse de l’assistant est en cours : le volet reste ouvert jusqu’à son '
  + 'retour, pour qu’elle s’affiche ici. Il se fermera ensuite d’un clic.'

export const MOTS_DES_ERREURS_DE_L_ASSISTANT = {
  session: 'Votre session a expiré : reconnectez-vous, puis reposez la question.',
  // Une coupure ou le délai de la plateforme ne disent pas si la question est arrivée : si elle est partie, chaque appel au modèle
  // qu'elle a engagé compte au plafond du cabinet, réponse rendue ou non (relecture adverse du 12/12/2026) — l'écran le dit.
  reseau: 'L’assistant n’a pas pu être joint : vérifiez la connexion à Internet, puis reposez la question. Si elle était déjà partie, '
    + 'ce qu’elle a demandé au modèle a pu compter au plafond mensuel du cabinet.',
  delai: 'L’assistant n’a pas répondu dans le délai de la plateforme : reposez la question, plus précise ou en plusieurs fois. '
    + 'Ce qu’elle a déjà demandé au modèle compte au plafond mensuel du cabinet.',
  // Un relais qui répond à la place de la fonction (502 à 530, hors 504) le fait souvent aussitôt : ni le délai, ni une question
  // trop longue, et la question a pu ne jamais atteindre la fonction — « a pu compter », comme la coupure (jourb-6#2).
  relais: 'La réponse de l’assistant ne nous est pas parvenue (un relais a répondu à sa place) : reposez la question. Si elle était '
    + 'déjà partie, ce qu’elle a demandé au modèle a pu compter au plafond mensuel du cabinet.',
  frequence: 'Trop de questions en peu de temps : patientez une minute, puis reposez la question.',
  indisponible: 'L’assistant est momentanément indisponible : réessayez dans un instant.',
  inconnue: 'L’assistant n’a pas pu répondre : réessayez dans un instant.',
  vide: 'L’assistant n’a rendu aucune réponse : reposez la question.',
} as const satisfies Record<NatureDuRefus | 'inconnue' | 'vide' | 'relais', string>

/**
 * Ce que l'écran dit de l'erreur que `functions.invoke('agent-comptable')` rend : la règle commune de lib/invokeErreur.ts (la
 * phrase de la fonction — le plafond atteint, illisible, la question de plus de deux minutes, le dossier introuvable… —, sauf
 * sur un 401, où la session a expiré ; sans phrase, le statut ; sans réponse, la connexion), avec les mots de l'assistant.
 */
export async function messageDErreurDeLAssistant(erreur: unknown): Promise<string> {
  const phrase = await extraireErreurFonction(erreur, MOTS_DES_ERREURS_DE_L_ASSISTANT.inconnue, MOTS_DES_ERREURS_DE_L_ASSISTANT)
  // Le délai, sous un statut de relais autre que le 504 : les mots du relais (la phrase de la fonction, elle, reste telle quelle).
  return phrase === MOTS_DES_ERREURS_DE_L_ASSISTANT.delai && statutDeRelaisSansDelai(erreur) ? MOTS_DES_ERREURS_DE_L_ASSISTANT.relais : phrase
}

function statutDeRelaisSansDelai(erreur: unknown): boolean {
  if (!erreur || typeof erreur !== 'object' || !('context' in erreur)) return false
  const context = (erreur as { context?: unknown }).context
  if (!(context instanceof Response)) return false
  return context.status >= 502 && context.status <= 530 && context.status !== 504
}
