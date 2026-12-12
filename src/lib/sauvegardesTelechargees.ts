// LA DATE DE CHAQUE SAUVEGARDE TÉLÉCHARGÉE D'UN DOSSIER, GARDÉE EN BASE (SAUVQ1-Q1 (A), tranchée par le cabinet le 29/11/2026).
// La migration `sauvegardes_telechargees` (supabase/schema/20261129140356_…, en production depuis le 29/11/2026, 269, par
// l'outil) garde une ligne par sauvegarde remise au navigateur — le dossier, l'auteur, l'instant, le nombre de lignes, aucun
// contenu —, écrite par `attester_sauvegarde_telechargee` seule et lue par le cabinet du dossier. Le drapeau levé, la carte de
// la sauvegarde l'atteste après le téléchargement (SauvegardeCard.tsx), et la confirmation d'une suppression rappelle la
// dernière quel que soit l'onglet ou le jour (InformationsTab.tsx, lib/avantLaSuppression.ts). Baissé (le retour de la
// migration), rien ne se lit ni ne s'écrit : la base n'a plus la table. Le récit : HISTORIQUE.md, « 29/11/2026 — VERS-Q1,
// SAUVQ1-Q1, RGPD5 ET PIECE-Q1 », « 29/11/2026 — LM7R-Q1 ET SAUVQ1-Q1 EN PRODUCTION (268, 269) ».
// sauvegardesTelechargees.test.ts confronte ce module au texte de la migration.
import { messageErreur } from './messageErreur'

/** La migration `sauvegardes_telechargees` est en production. LEVÉ depuis le 29/11/2026 (269) ; baissé, l'état d'avant, que
 *  les tests jouent encore : rien ne se lit ni ne s'écrit. */
export const SAUVEGARDES_TELECHARGEES_PREVUES: boolean = true

/** Les tables de la migration, au plan de sauvegarde derrière le drapeau (une table du cabinet, hors de l'export d'un dossier). */
export const TABLES_DES_SAUVEGARDES_TELECHARGEES = ['sauvegardes_telechargees'] as const

/** La borne du nombre de lignes, celle de la contrainte `sauvegardes_telechargees_nb_lignes` et de l'attestation. */
export const NB_LIGNES_MAXIMUM = 100_000_000

/** Ce dont ce module se sert du client de Supabase : une lecture et un appel de fonction. */
export interface ClientDesSauvegardes {
  from(table: 'sauvegardes_telechargees'): {
    select(colonnes: string): {
      eq(colonne: string, valeur: string): {
        order(colonne: string, options: { ascending: boolean }): {
          order(colonne: string, options: { ascending: boolean }): {
            limit(n: number): { maybeSingle(): PromiseLike<{ data: unknown; error: unknown }> }
          }
        }
      }
    }
  }
  rpc(fonction: 'attester_sauvegarde_telechargee', args: { p_dossier_id: string; p_nb_lignes: number }): PromiseLike<{ data: unknown; error: unknown }>
}

/** La dernière sauvegarde gardée en base, lue ; aucune ; illisible ; ou pas gardée du tout (le drapeau baissé). */
export type DerniereSauvegarde =
  | { etat: 'lue'; faiteLe: string; nbLignes: number }
  | { etat: 'aucune' }
  | { etat: 'illisible'; message: string }
  | { etat: 'non_gardee' }

/** Lit la dernière sauvegarde téléchargée du dossier. Ne lève jamais : un échec se dit « illisible », jamais « aucune ». */
export async function lireLaDerniereSauvegarde(
  client: ClientDesSauvegardes,
  dossierId: string,
  prevues: boolean = SAUVEGARDES_TELECHARGEES_PREVUES,
): Promise<DerniereSauvegarde> {
  if (!prevues) return { etat: 'non_gardee' }
  try {
    const { data, error } = await client.from('sauvegardes_telechargees').select('faite_le, nb_lignes').eq('dossier_id', dossierId)
      .order('faite_le', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle()
    if (error) return { etat: 'illisible', message: messageErreur(error, 'La dernière sauvegarde n’a pas pu être lue.') }
    if (data === null || data === undefined) return { etat: 'aucune' }
    const ligne = data as { faite_le?: unknown; nb_lignes?: unknown }
    if (typeof ligne.faite_le !== 'string' || typeof ligne.nb_lignes !== 'number') {
      return { etat: 'illisible', message: 'La dernière sauvegarde a été lue sous une forme inattendue.' }
    }
    return { etat: 'lue', faiteLe: ligne.faite_le, nbLignes: ligne.nb_lignes }
  } catch (erreur) {
    return { etat: 'illisible', message: messageErreur(erreur, 'La dernière sauvegarde n’a pas pu être lue.') }
  }
}

/** L'issue d'une attestation : écrite (l'instant posé par la base), refusée (le message), ou pas gardée (le drapeau baissé). */
export type Attestation = { etat: 'attestee'; faiteLe: string } | { etat: 'refusee'; message: string } | { etat: 'non_gardee' }

/**
 * Pourquoi une sauvegarde téléchargée ne s'atteste pas en base (SAUVQ1-R1 (A), sur la recommandation, en autonomie, 30/11/2026),
 * null quand elle s'atteste. L'attestation dit qu'une sauvegarde de ce dossier est à l'abri, et la confirmation d'une suppression la
 * rappelle d'un autre onglet ou d'un autre jour ; une sauvegarde qui ne se restaurerait pas en l'état — un lien vers une ligne
 * qu'elle ne porte pas, que la restauration refuse quel qu'il soit, effaçable compris (lib/sauvegardeDonnees.ts) — ou à laquelle
 * manque un logo des factures ne l'est pas, ni, depuis le 12/12/2026, celle qu'un membre de l'équipe a faite, sans les
 * affectations. Les trois réserves sont celles que la carte connaît (`SauvegardeDeLOnglet`).
 */
export function raisonDeNePasAttester(s: { restaurable: boolean; logosManquants: boolean; affectationsNonPortees: boolean }): string | null {
  const reserves = [
    s.restaurable ? null : 'elle ne pourra pas être restaurée en l’état (des liens y pointent une ligne qu’elle ne contient pas)',
    s.logosManquants ? 'un logo des factures n’a pas pu y entrer' : null,
    // Une sauvegarde faite par un membre de l'équipe ne porte pas les affectations (lib/affectationsHorsDeLaSauvegarde.ts) :
    // l'attestation dirait « complète » ; la base n'a qu'un nombre de lignes, aucune réserve, donc elle ne s'atteste pas.
    s.affectationsNonPortees ? 'faite par un compte qui n’est pas chef du cabinet, elle ne porte pas les affectations des membres de l’équipe' : null,
  ].filter((r): r is string => r !== null)
  if (reserves.length === 0) return null
  return `Sa date n’est pas gardée en base : ${reserves.join(' ; ')}. La confirmation d’une suppression de ce dossier ne la `
    + 'rappellera que depuis cet onglet ; ailleurs, elle rappellera la dernière sauvegarde complète.'
}

// UNE ATTESTATION COUPÉE AVANT LA RÉPONSE (relecture adverse du 12/12/2026). La base a pu garder la date sans que la réponse
// revienne : la carte ne dit pas « n’a pas pu être gardée » (elle le disait, suivi de la phrase de la coupure, contraire), elle dit
// l'issue inconnue et où la vérifier — la confirmation d'une suppression relit la dernière date gardée.
export const ATTESTATION_COUPEE =
  'La sauvegarde est téléchargée ; la connexion à internet s’est coupée avant que la base confirme sa date : elle est peut-être '
  + 'gardée. La confirmation d’une suppression de ce dossier dira la dernière date gardée en base.'

/** Un nombre de lignes que l'attestation accepte : un entier de 0 à la borne. */
export function nombreDeLignesAccepte(nbLignes: number): boolean {
  return Number.isInteger(nbLignes) && nbLignes >= 0 && nbLignes <= NB_LIGNES_MAXIMUM
}

/** Atteste une sauvegarde téléchargée. Ne lève jamais ; un nombre hors des bornes se refuse avant l'appel, aux mots de la base. */
export async function attesterLaSauvegarde(
  client: ClientDesSauvegardes,
  dossierId: string,
  nbLignes: number,
  prevues: boolean = SAUVEGARDES_TELECHARGEES_PREVUES,
): Promise<Attestation> {
  if (!prevues) return { etat: 'non_gardee' }
  if (!nombreDeLignesAccepte(nbLignes)) return { etat: 'refusee', message: 'Le nombre de lignes d’une sauvegarde va de 0 à cent millions.' }
  try {
    const { data, error } = await client.rpc('attester_sauvegarde_telechargee', { p_dossier_id: dossierId, p_nb_lignes: nbLignes })
    if (error) return { etat: 'refusee', message: messageErreur(error, 'La sauvegarde n’a pas pu être attestée.') }
    const ligne = Array.isArray(data) ? (data[0] as { faite_le?: unknown } | undefined) : undefined
    if (!ligne || typeof ligne.faite_le !== 'string') return { etat: 'refusee', message: 'La base n’a rendu aucune attestation.' }
    return { etat: 'attestee', faiteLe: ligne.faite_le }
  } catch (erreur) {
    return { etat: 'refusee', message: messageErreur(erreur, 'La sauvegarde n’a pas pu être attestée.') }
  }
}

/** Ce que la confirmation d'une suppression dit de la dernière sauvegarde gardée en base (`date` formate l'instant). */
export function phraseDeLaDerniereSauvegarde(derniere: DerniereSauvegarde, date: (instant: string) => string): string | null {
  switch (derniere.etat) {
    case 'lue': return `Dernière sauvegarde complète téléchargée : le ${date(derniere.faiteLe)} (${derniere.nbLignes} lignes).`
    case 'aucune': return 'Aucune sauvegarde de ce dossier n’est gardée en base : en télécharger une avant de supprimer.'
    case 'illisible': return 'La date de la dernière sauvegarde n’a pas pu être lue : en télécharger une avant de supprimer.'
    case 'non_gardee': return null
  }
}
