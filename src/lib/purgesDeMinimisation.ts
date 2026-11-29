// LES DEUX PURGES DE MINIMISATION (RGPD5-Q1 (A) et RGPD5-Q2 (A), tranchées par le cabinet le 29/11/2026). La migration préparée
// `purges_de_minimisation` (supabase/preparees/20261129122000_…) pose, au cabinet du dossier seul, le compte et la purge des
// empreintes des lots de télétransmission (un an après la validation de toutes les années de leur import ; l'import et ses totaux
// restent) et des conversations de l'assistant (entières, quand leur dernier message a plus de douze mois). Rien ne se purge
// seul : une purge part d'un clic du cabinet, après une confirmation qui nomme ce qui part. Sans le drapeau, rien ne s'appelle :
// la base n'a pas les fonctions. Le récit : HISTORIQUE.md, « 29/11/2026 — VERS-Q1, SAUVQ1-Q1, RGPD5 ET PIECE-Q1 » ; le registre :
// RGPD.md, §5. purgesDeMinimisation.test.ts confronte ce module au texte de la migration.
import { messageErreur } from './messageErreur'

/** La migration `purges_de_minimisation` est en production. BAISSÉ : préparée, pas appliquée. */
export const PURGES_DE_MINIMISATION_PREVUES = false

/** Les deux délais de la base, tels que la migration les écrit (l'horloge de la base juge, jamais celle du navigateur). */
export const DELAI_DES_EMPREINTES = "interval '1 year'"
export const DELAI_DES_CONVERSATIONS = "interval '12 months'"

/** Les fonctions de la migration que ce module appelle. */
export type FonctionDesPurges =
  | 'empreintes_des_lots_purgeables' | 'purger_empreintes_des_lots'
  | 'conversations_de_l_assistant_purgeables' | 'purger_conversations_de_l_assistant'

/** Ce dont ce module se sert du client de Supabase : un appel de fonction. */
export interface ClientDesPurges {
  rpc(fonction: FonctionDesPurges, args: { p_dossier_id: string }): PromiseLike<{ data: unknown; error: unknown }>
}

/** Ce qu'une purge retirerait maintenant : lu, illisible, ou pas offert (le drapeau baissé). */
export type Purgeables =
  | { etat: 'lu'; empreintes: number; conversations: number }
  | { etat: 'illisible'; message: string }
  | { etat: 'non_offertes' }

const entier = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null)

/** Lit les deux comptes. Ne lève jamais : un échec se dit « illisible », jamais zéro. */
export async function lireLesPurgeables(
  client: ClientDesPurges,
  dossierId: string,
  prevues: boolean = PURGES_DE_MINIMISATION_PREVUES,
): Promise<Purgeables> {
  if (!prevues) return { etat: 'non_offertes' }
  try {
    const [empreintes, conversations] = await Promise.all([
      client.rpc('empreintes_des_lots_purgeables', { p_dossier_id: dossierId }),
      client.rpc('conversations_de_l_assistant_purgeables', { p_dossier_id: dossierId }),
    ])
    const erreur = empreintes.error ?? conversations.error
    if (erreur) return { etat: 'illisible', message: messageErreur(erreur, 'Ce qu’une purge retirerait n’a pas pu être lu.') }
    const e = entier(empreintes.data)
    const c = entier(conversations.data)
    if (e === null || c === null) return { etat: 'illisible', message: 'Ce qu’une purge retirerait a été lu sous une forme inattendue.' }
    return { etat: 'lu', empreintes: e, conversations: c }
  } catch (erreur) {
    return { etat: 'illisible', message: messageErreur(erreur, 'Ce qu’une purge retirerait n’a pas pu être lu.') }
  }
}

/** L'issue d'une purge : faite (ce que la base a retiré), refusée (le message), ou pas offerte (le drapeau baissé). */
export type IssueDeLaPurge =
  | { etat: 'faite'; empreintes: number }
  | { etat: 'faite'; conversations: number; messages: number }
  | { etat: 'refusee'; message: string }
  | { etat: 'non_offerte' }

/** Purge les empreintes des lots purgeables du dossier. Ne lève jamais. */
export async function purgerLesEmpreintes(
  client: ClientDesPurges,
  dossierId: string,
  prevues: boolean = PURGES_DE_MINIMISATION_PREVUES,
): Promise<IssueDeLaPurge> {
  if (!prevues) return { etat: 'non_offerte' }
  try {
    const { data, error } = await client.rpc('purger_empreintes_des_lots', { p_dossier_id: dossierId })
    if (error) return { etat: 'refusee', message: messageErreur(error, 'Les empreintes n’ont pas pu être purgées.') }
    const n = entier(data)
    return n === null ? { etat: 'refusee', message: 'La base n’a pas rendu le nombre d’empreintes retirées.' } : { etat: 'faite', empreintes: n }
  } catch (erreur) {
    return { etat: 'refusee', message: messageErreur(erreur, 'Les empreintes n’ont pas pu être purgées.') }
  }
}

/** Purge les conversations de l'assistant purgeables du dossier. Ne lève jamais. */
export async function purgerLesConversations(
  client: ClientDesPurges,
  dossierId: string,
  prevues: boolean = PURGES_DE_MINIMISATION_PREVUES,
): Promise<IssueDeLaPurge> {
  if (!prevues) return { etat: 'non_offerte' }
  try {
    const { data, error } = await client.rpc('purger_conversations_de_l_assistant', { p_dossier_id: dossierId })
    if (error) return { etat: 'refusee', message: messageErreur(error, 'Les conversations n’ont pas pu être purgées.') }
    const ligne = Array.isArray(data) ? (data[0] as { conversations?: unknown; messages?: unknown } | undefined) : undefined
    const c = entier(ligne?.conversations)
    const m = entier(ligne?.messages)
    return c === null || m === null
      ? { etat: 'refusee', message: 'La base n’a pas rendu ce qu’elle a retiré.' }
      : { etat: 'faite', conversations: c, messages: m }
  } catch (erreur) {
    return { etat: 'refusee', message: messageErreur(erreur, 'Les conversations n’ont pas pu être purgées.') }
  }
}

/** La confirmation qui NOMME ce qui part, avant le clic ; rien à purger, aucune confirmation (le bouton ne s'offre pas). */
export function confirmationDeLaPurge(quoi: 'empreintes' | 'conversations', nombre: number): string | null {
  if (!Number.isInteger(nombre) || nombre <= 0) return null
  return quoi === 'empreintes'
    ? `${nombre} empreinte(s) de lots de télétransmission, dont l’exercice est validé depuis plus d’un an, vont être retirées. `
      + 'Les totaux du facturé restent ; un lot de ces périodes ne pourra plus être importé. Cette purge ne se défait pas.'
    : `${nombre} conversation(s) de l’assistant dont le dernier message a plus de douze mois vont être retirées, avec tous leurs `
      + 'messages. Cette purge ne se défait pas.'
}
