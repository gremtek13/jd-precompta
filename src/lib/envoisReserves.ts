// LES ENVOIS D'E-MAILS RÉSERVÉS EN BASE (MAIL-PLAFOND-Q1 (A)) ET L'ENVOI À L'ISSUE INCONNUE NOTÉ ET COMPTÉ (MAIL-ISSUE-Q1 (A)),
// tranchés par le cabinet le 14/12/2026 sur la recommandation. La migration `envois_reserves_et_issue_inconnue` (la préparée 51,
// appliquée par l'outil le 14/12/2026 sur l'accord du cabinet, MAILPLAFOND-migration (A) : en production, 321,
// supabase/schema/20261214161347_…) pose le compteur des envois du jour, que send-email écrit SEULE sous la clé du service, et la
// colonne `emails_envoyes.issue_inconnue`. L'application n'en lit rien : ce module ne redit que les noms, le plafond et le drapeau,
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
