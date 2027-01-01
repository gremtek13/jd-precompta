// LES DEUX PURGES DE MINIMISATION (RGPD5-Q1 (A) et RGPD5-Q2 (A), tranchées par le cabinet le 29/11/2026). La migration
// `purges_de_minimisation` (supabase/schema/20261129160000_…, en production depuis le 29/11/2026, 270, collée) pose, au cabinet
// du dossier seul, le compte et la purge des
// empreintes des lots de télétransmission (un an après la validation de toutes les années de leur import ; l'import et ses totaux
// restent) et des conversations de l'assistant (entières, quand leur dernier message a plus de douze mois). Rien ne se purge
// seul : une purge part d'un clic du cabinet, après une confirmation qui nomme ce qui part (l'onglet Informations,
// pages/dossier/PurgesDeMinimisation.tsx). Sans le drapeau, rien ne s'appelle. Le récit : HISTORIQUE.md, « 29/11/2026 — VERS-Q1,
// SAUVQ1-Q1, RGPD5 ET PIECE-Q1 », « 30/11/2026 — RGPD5, VERS-Q1 ET RGPD5Q1-Q1 EN PRODUCTION (270 À 272) » ; le registre : RGPD.md, §5.
// purgesDeMinimisation.test.ts confronte ce module au texte de la migration.
import { COUPURE_D_UNE_LECTURE, estUneCoupureDuReseau } from './coupureDuReseau'
import { messageErreur } from './messageErreur'
import { accorder, accorderLeGroupe } from './pluriel'

/** La migration `purges_de_minimisation` est en production (270, 29/11/2026), et l'écran l'offre. LEVÉ. */
export const PURGES_DE_MINIMISATION_PREVUES = true

// UNE CONNEXION COUPÉE (relecture adverse du câblage, 12/12/2026). Une purge partie sans que sa réponse revienne a pu être faite :
// l'écran disait « La purge n’a pas été faite : La connexion… », un constat faux. Elle rend désormais l'issue `coupee`, que
// `phraseDeLIssue` dit « peut-être faite » ; une purge refaite ne retire que ce qui reste (la base juge à son horloge). Une lecture
// du compte coupée se dit comme une lecture (rien n'a pu s'écrire), jamais « un enregistrement a peut-être abouti ».
function motifDeLaLecture(erreur: unknown): string {
  return estUneCoupureDuReseau(erreur) ? COUPURE_D_UNE_LECTURE : messageErreur(erreur, 'Ce qu’une purge retirerait n’a pas pu être lu.')
}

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
    if (erreur) return { etat: 'illisible', message: motifDeLaLecture(erreur) }
    const e = entier(empreintes.data)
    const c = entier(conversations.data)
    if (e === null || c === null) return { etat: 'illisible', message: 'Ce qu’une purge retirerait a été lu sous une forme inattendue.' }
    return { etat: 'lu', empreintes: e, conversations: c }
  } catch (erreur) {
    return { etat: 'illisible', message: motifDeLaLecture(erreur) }
  }
}

/** Les deux purges, chacune sa section de l'onglet Informations. */
export type QuoiPurger = 'empreintes' | 'conversations'

/** Ce qu'UNE purge retirerait maintenant : lu, illisible, ou pas offert (le drapeau baissé). */
export type Purgeable =
  | { etat: 'lu'; nombre: number }
  | { etat: 'illisible'; message: string }
  | { etat: 'non_offerte' }

const FONCTION_DU_COMPTE: Readonly<Record<QuoiPurger, FonctionDesPurges>> = {
  empreintes: 'empreintes_des_lots_purgeables',
  conversations: 'conversations_de_l_assistant_purgeables',
}

/** Lit le compte d'UNE purge (une section ne lit que le sien). Ne lève jamais : un échec se dit « illisible », jamais zéro. */
export async function lireLaPurgeable(
  client: ClientDesPurges,
  quoi: QuoiPurger,
  dossierId: string,
  prevues: boolean = PURGES_DE_MINIMISATION_PREVUES,
): Promise<Purgeable> {
  if (!prevues) return { etat: 'non_offerte' }
  try {
    const { data, error } = await client.rpc(FONCTION_DU_COMPTE[quoi], { p_dossier_id: dossierId })
    if (error) return { etat: 'illisible', message: motifDeLaLecture(error) }
    const n = entier(data)
    return n === null ? { etat: 'illisible', message: 'Ce qu’une purge retirerait a été lu sous une forme inattendue.' } : { etat: 'lu', nombre: n }
  } catch (erreur) {
    return { etat: 'illisible', message: motifDeLaLecture(erreur) }
  }
}

/** L'issue d'une purge : faite (ce que la base a retiré), refusée (le message), ou pas offerte (le drapeau baissé). */
export type IssueDeLaPurge =
  | { etat: 'faite'; empreintes: number }
  | { etat: 'faite'; conversations: number; messages: number }
  | { etat: 'refusee'; message: string }
  | { etat: 'coupee' }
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
    if (error) return estUneCoupureDuReseau(error) ? { etat: 'coupee' } : { etat: 'refusee', message: messageErreur(error, 'Les empreintes n’ont pas pu être purgées.') }
    const n = entier(data)
    return n === null ? { etat: 'refusee', message: 'La base n’a pas rendu le nombre d’empreintes retirées.' } : { etat: 'faite', empreintes: n }
  } catch (erreur) {
    return estUneCoupureDuReseau(erreur) ? { etat: 'coupee' } : { etat: 'refusee', message: messageErreur(erreur, 'Les empreintes n’ont pas pu être purgées.') }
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
    if (error) return estUneCoupureDuReseau(error) ? { etat: 'coupee' } : { etat: 'refusee', message: messageErreur(error, 'Les conversations n’ont pas pu être purgées.') }
    const ligne = Array.isArray(data) ? (data[0] as { conversations?: unknown; messages?: unknown } | undefined) : undefined
    const c = entier(ligne?.conversations)
    const m = entier(ligne?.messages)
    return c === null || m === null
      ? { etat: 'refusee', message: 'La base n’a pas rendu ce qu’elle a retiré.' }
      : { etat: 'faite', conversations: c, messages: m }
  } catch (erreur) {
    return estUneCoupureDuReseau(erreur) ? { etat: 'coupee' } : { etat: 'refusee', message: messageErreur(erreur, 'Les conversations n’ont pas pu être purgées.') }
  }
}

/** Purge l'une ou l'autre. Ne lève jamais. */
export function purger(client: ClientDesPurges, quoi: QuoiPurger, dossierId: string, prevues: boolean = PURGES_DE_MINIMISATION_PREVUES): Promise<IssueDeLaPurge> {
  return quoi === 'empreintes' ? purgerLesEmpreintes(client, dossierId, prevues) : purgerLesConversations(client, dossierId, prevues)
}

/** Ce que l'écran dit après une purge : ce que la base a retiré (zéro compris : quelqu'un a pu purger entre-temps), ou le refus. */
export function phraseDeLIssue(issue: IssueDeLaPurge): string {
  if (issue.etat === 'refusee') return `La purge n’a pas été faite : ${issue.message}`
  if (issue.etat === 'coupee') {
    return 'La connexion à internet s’est coupée avant la réponse : la purge est peut-être faite. Rechargez la page une fois le réseau '
      + 'revenu pour relire le compte ; une purge refaite ne retire que ce qui reste.'
  }
  if (issue.etat === 'non_offerte') return 'La purge n’est pas offerte.'
  if ('empreintes' in issue) {
    return issue.empreintes === 0
      ? 'Aucune empreinte n’a été retirée : il n’y avait plus rien à purger.'
      : `${accorderLeGroupe(issue.empreintes, 'empreinte[s] de lots retirée[s]')}.`
  }
  return issue.conversations === 0
    ? 'Aucune conversation n’a été retirée : il n’y avait plus rien à purger.'
    : `${accorderLeGroupe(issue.conversations, 'conversation[s] retirée[s]')}, avec ${accorder(issue.messages, 'message')}.`
}

/** Ce que la section dit du compte lu : rien à purger, ou combien. Jamais sur une lecture illisible ou pas revenue. */
export function phraseDuCompte(quoi: QuoiPurger, nombre: number): string {
  if (quoi === 'empreintes') {
    return nombre === 0
      ? 'Aucune empreinte de lot n’est à purger : aucun import qui porte encore ses empreintes n’a toutes ses années validées depuis plus d’un an.'
      : `${accorderLeGroupe(nombre, 'empreinte[s] de lots de télétransmission [peut|peuvent] être purgée[s]')} : toutes les années de leur import sont validées depuis plus d’un an.`
  }
  return nombre === 0
    ? 'Aucune conversation n’est à purger : aucune n’a son dernier message vieux de plus de douze mois.'
    : `${accorderLeGroupe(nombre, 'conversation[s] de l’assistant [peut|peuvent] être purgée[s]')} : leur dernier message a plus de douze mois.`
}

/** La confirmation qui NOMME ce qui part, avant le clic ; rien à purger, aucune confirmation (le bouton ne s'offre pas). */
export function confirmationDeLaPurge(quoi: 'empreintes' | 'conversations', nombre: number): string | null {
  if (!Number.isInteger(nombre) || nombre <= 0) return null
  return quoi === 'empreintes'
    ? `${accorderLeGroupe(nombre, 'empreinte[s] de lots de télétransmission, dont l’exercice est validé depuis plus d’un an, [va|vont] être retirée[s]')}. `
      + 'Les totaux du facturé restent ; un lot de ces périodes ne pourra plus être importé. Cette purge ne se défait pas.'
    : `${accorderLeGroupe(nombre, 'conversation[s] de l’assistant dont le dernier message a plus de douze mois [va|vont] être retirée[s]')}, avec tous leurs `
      + 'messages. Cette purge ne se défait pas.'
}
