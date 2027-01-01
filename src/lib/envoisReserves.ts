// LES ENVOIS D'E-MAILS RÉSERVÉS EN BASE (MAIL-PLAFOND-Q1 (A)) ET L'ENVOI À L'ISSUE INCONNUE NOTÉ ET COMPTÉ (MAIL-ISSUE-Q1 (A)),
// tranchés par le cabinet le 14/12/2026 sur la recommandation. La migration `envois_reserves_et_issue_inconnue` (la préparée 51,
// appliquée par l'outil le 14/12/2026 sur l'accord du cabinet, MAILPLAFOND-migration (A) : en production, 321,
// supabase/schema/20261214161347_…) pose le compteur des envois du jour, que send-email écrit SEULE sous la clé du service, et la
// colonne `emails_envoyes.issue_inconnue`. L'application n'en lit rien : ce module redit les noms, le plafond, le drapeau (et, plus bas, l'issue inconnue d'un envoi),
// pour que envoisReserves.test.ts confronte la migration, son retour, ses essais et la constante de send-email à une seule source ;
// edgeEnvoisReserves.test.ts joue la fonction en HTTP, la constante levée et, tant que son code existe, baissée.
//
// LE DRAPEAU, JUMEAU DE LA CONSTANTE DE SEND-EMAIL (le test les veut égaux), LEVÉ avec le rangement de la migration dans l'export ;
// send-email se redéploie depuis ce commit. Levé, chaque envoi se RÉSERVE avant Resend, sous le verrou de la ligne du jour du
// dossier (le plafond de trente pour un accès client et pour la relance d'une demande ; compté sans plafond pour le reste du
// cabinet), se REND quand Resend le refuse, et un envoi dont l'issue n'est pas connue s'écrit au journal, `issue_inconnue` vraie,
// sans identifiant de Resend, sa réservation gardée. Baissé (l'état d'avant, et celui du retour, qui se joue la constante rebaissée
// et send-email redéployée d'abord), send-email lit le plafond au journal avant l'envoi, et un envoi à l'issue inconnue n'est ni
// noté ni compté.

import { extraireErreurFonction, MOTS_DES_REFUS_DES_FONCTIONS } from './invokeErreur'

/** Vrai quand la migration est en base : le jumeau de la constante de send-email. */
export const ENVOIS_RESERVES_EN_BASE: boolean = true

/** Les e-mails d'un dossier par jour de Paris sous le plafond : celui de send-email (`PLAFOND_CLIENT_PAR_JOUR`), inchangé. */
export const PLAFOND_DES_ENVOIS_PAR_JOUR = 30

/** La borne que la migration pose sur le compteur et sur le plafond. */
export const BORNE_DU_PLAFOND_DES_ENVOIS = 100_000

export const TABLE_DES_ENVOIS_DU_JOUR = 'envois_du_jour' as const

/** La table de la migration, au plan de sauvegarde derrière le drapeau (src/lib/sauvegarde.ts) : hors de l'export d'un dossier. */
export const TABLES_DES_ENVOIS_DU_JOUR = [TABLE_DES_ENVOIS_DU_JOUR] as const

export const FONCTIONS_DES_ENVOIS = { reserver: 'reserver_un_envoi', rendre: 'rendre_un_envoi' } as const

/** La colonne du journal qui note un envoi dont Resend n'a pas dit l'issue. */
export const COLONNE_DE_L_ISSUE_INCONNUE = 'issue_inconnue' as const

// UN ENVOI DONT L'ISSUE N'EST PAS CONNUE, RECONNU PAR L'ÉCRAN (envoyer-email#1 et #2, relecture adverse du 01/01/2027). L'e-mail a pu
// partir : la connexion coupée avant la réponse (`FunctionsFetchError`), le délai de la plateforme dépassé (504, 546), une passerelle
// qui rend 502 sans la phrase de la fonction, ou send-email qui dit elle-même que Resend n'a pas dit si l'e-mail est parti (502, noté
// au journal ou non). L'écran qui l'apprend ne le traite pas comme un refus : il se relit (la relance notée « issue inconnue »), et
// n'offre pas de renvoyer à l'aveugle (DEVQ-1 (B)). Un refus certain de Resend (502 « Il n'est pas parti ») n'en est pas un.

/** Le début commun des deux phrases de send-email pour un envoi dont Resend n'a pas dit l'issue (envoisReserves.test.ts les confronte). */
export const DEBUT_DE_L_ISSUE_INCONNUE = "Resend n'a pas dit si l'e-mail est parti : l'issue de l'envoi n'est pas connue"

function statutDeLaReponse(error: unknown): number | null {
  if (!error || typeof error !== 'object' || !('context' in error)) return null
  const context = (error as { context?: unknown }).context
  return context instanceof Response ? context.status : null
}

/** Vrai quand l'erreur d'`invoke('send-email')` laisse l'issue de l'envoi inconnue : l'e-mail a pu partir. */
export async function issueDeLEnvoiInconnue(error: unknown): Promise<boolean> {
  if (!error) return false
  const phrase = await extraireErreurFonction(error, '')
  if (phrase === MOTS_DES_REFUS_DES_FONCTIONS.reseau || phrase === MOTS_DES_REFUS_DES_FONCTIONS.delai) return true
  if (phrase.startsWith(DEBUT_DE_L_ISSUE_INCONNUE)) return true
  // Une passerelle qui rend 502 sans la phrase de la fonction : la fonction a pu envoyer avant de tomber.
  return statutDeLaReponse(error) === 502 && phrase === MOTS_DES_REFUS_DES_FONCTIONS.indisponible
}
