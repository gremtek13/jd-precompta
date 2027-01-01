// LA DOUBLE AUTHENTIFICATION EXIGÉE (espace client, partie C, étape C7, second temps ; ligne 51.5) : la règle et les mots,
// sans JSX ni lecture. La base : migration `deux_facteurs_exiges` (PRÉPARÉE, PAS APPLIQUÉE), qui exige le second facteur
// compte par compte (SEC-Q3) — une policy restrictive sur chaque table, la pré-requête de PostgREST pour les fonctions — et
// porte les fonctions du cabinet (SEC-Q4). Le récit : HISTORIQUE.md, « LA DOUBLE AUTHENTIFICATION, SECOND TEMPS ».
//
// LE DRAPEAU, baissé : tant que la migration n'est pas en base, aucun écran n'appelle ses fonctions (elles n'existent pas)
// et la porte de l'application reste celle du premier temps. Il se lève avec la migration, après la simulation.

import type { EtatDuCompte, Niveau } from './doubleAuthentification'

export const DEUX_FACTEURS_EXIGES_EXPORTE = false

export type GenreDuCompte = 'chef' | 'membre' | 'client'

/** Une ligne de `deux_facteurs_des_comptes` : jamais le nom, le type ni la clé d'un facteur. */
export interface CompteDeuxFacteurs {
  userId: string
  email: string | null
  genre: GenreDuCompte
  aUnFacteur: boolean
  exigeeDepuis: string | null
  dernierRetrait: string | null
  peutExiger: boolean
  peutLever: boolean
  peutRetirer: boolean
}

function texteOuNul(v: unknown): string | null | undefined {
  return v === null ? null : typeof v === 'string' ? v : undefined
}

/** Une ligne lue, ou nul si sa forme n'est pas celle que la fonction rend : la liste entière se dit alors illisible. */
export function compteLu(brut: unknown): CompteDeuxFacteurs | null {
  if (typeof brut !== 'object' || brut === null) return null
  const r = brut as Record<string, unknown>
  const email = texteOuNul(r.email)
  const exigeeDepuis = texteOuNul(r.exigee_depuis)
  const dernierRetrait = texteOuNul(r.dernier_retrait)
  const booleens = [r.a_un_facteur, r.peut_exiger, r.peut_lever, r.peut_retirer]
  if (typeof r.user_id !== 'string' || email === undefined || exigeeDepuis === undefined || dernierRetrait === undefined
    || (r.genre !== 'chef' && r.genre !== 'membre' && r.genre !== 'client') || booleens.some((b) => typeof b !== 'boolean')) {
    return null
  }
  return {
    userId: r.user_id, email, genre: r.genre, aUnFacteur: r.a_un_facteur as boolean, exigeeDepuis, dernierRetrait,
    peutExiger: r.peut_exiger as boolean, peutLever: r.peut_lever as boolean, peutRetirer: r.peut_retirer as boolean,
  }
}

export type GesteDesDeuxFacteurs = 'exiger' | 'lever' | 'retirer'

/** Les gestes que la ligne offre : ceux que la base dit permis à l'appelant, et que l'état du compte rend utiles. */
export function gestesDuCompte(c: CompteDeuxFacteurs): GesteDesDeuxFacteurs[] {
  const gestes: GesteDesDeuxFacteurs[] = []
  if (c.peutExiger && c.aUnFacteur && c.exigeeDepuis === null) gestes.push('exiger')
  if (c.peutLever && c.exigeeDepuis !== null) gestes.push('lever')
  if (c.peutRetirer && c.aUnFacteur) gestes.push('retirer')
  return gestes
}

/**
 * SEC2-Q2 (« oui aux deux », 07/11/2026) : ce qui affaiblit un compte — lever son exigence, retirer ses appareils — demande
 * que son auteur ait lui-même donné son code, un jeton `aal2`, super-administrateur compris (sans quoi un mot de passe de
 * chef volé suffirait à lever l'exigence d'un autre compte). La base le refuse en 42501 sous ces mots, après l'autorité et
 * avant toute lecture (`lever_deux_facteurs`, `retirer_second_facteur`) ; l'écran les redit avant le clic. Exiger renforce
 * le compte : il ne le demande pas.
 */
export const CODE_AVANT_D_AFFAIBLIR =
  'Pour lever l’exigence d’un compte ou retirer ses appareils, donnez d’abord votre propre code, depuis « Sécurité du compte ».'

/**
 * Le refus que la base opposerait au geste, dit avant le clic, ou nul. `niveau` : celui du jeton de la session
 * (`niveauDuJeton`), que la base lit (`auth.jwt() ->> 'aal'`) ; nul — un jeton sans `aal`, ou illisible —, il se lit
 * refusé, comme la base lit une revendication absente.
 */
export function refusDuGesteAvantLeClic(geste: GesteDesDeuxFacteurs, niveau: Niveau | null): string | null {
  return geste !== 'exiger' && niveau !== 'aal2' ? CODE_AVANT_D_AFFAIBLIR : null
}

/** Les cases d'un accès client qui recommandent l'exigence (SEC-Q2, MEG3-Q4) : « Caisse » seule n'y suffit pas. */
export const CASES_QUI_RECOMMANDENT: readonly string[] = ['ventes', 'banque', 'achats', 'documents']

/**
 * Les mêmes, les lectures du client resserrées (B6B-Q2 (A), 04/12/2026 : « au lever de B6c ») : « Dossier » s'y ajoute, puisque
 * c'est alors elle seule qui ouvre les pièces des autres, leurs fichiers et leur texte lu. Avant B6c, tout accès les lit, case
 * ou non : la recommander ne distinguerait rien. `lecturesResserrees` est `LECTURES_DU_CLIENT_RESSERREES` (lib/caseDossier.ts),
 * passé par l'appelant au rendu, jamais lu au chargement de ce module.
 */
export function casesQuiRecommandent(lecturesResserrees: boolean): readonly string[] {
  return lecturesResserrees ? [...CASES_QUI_RECOMMANDENT, 'dossier'] : CASES_QUI_RECOMMANDENT
}

/** La phrase de la liste des comptes : les cases qui recommandent, dans les mots de l'onglet Accès. */
export function phraseDeLaRecommandation(lecturesResserrees: boolean): string {
  return 'Un compte exigé donne le code de son application d’authentification à chaque connexion ; recommandée pour le cabinet, '
    + 'l’équipe et tout accès client qui porte '
    + (lecturesResserrees ? '« Ventes », « Banque », « Achats », « Documents » ou « Dossier ».' : '« Ventes », « Banque », « Achats » ou « Documents ».')
}

/**
 * SEC-Q1 et SEC-Q2 : le chef, l'équipe et le super-administrateur, toujours ; un accès client qui porte « Ventes »,
 * « Banque », « Achats » ou « Documents », et « Dossier » une fois les lectures resserrées (B6B-Q2 (A)). Une recommandation :
 * rien n'est posé sans le geste du cabinet (SEC-Q3).
 */
export function exigenceRecommandee(
  c: Pick<CompteDeuxFacteurs, 'genre'>, cases: Readonly<Record<string, boolean>> | null, lecturesResserrees: boolean,
): boolean {
  if (c.genre !== 'client') return true
  return cases !== null && casesQuiRecommandent(lecturesResserrees).some((k) => cases[k] === true)
}

/** Les cases d'un accès client, telles que l'onglet Accès les lit (`droit_<case>`) ; « Dossier » depuis B6b (absente : faux). */
const CASES_DES_ACCES = ['ventes', 'banque', 'caisse', 'comptes', 'achats', 'frais', 'documents', 'dossier'] as const
type CaseDUnAcces = (typeof CASES_DES_ACCES)[number]
export type AccesAuxCases = { user_id: string } & { [K in CaseDUnAcces as `droit_${K}`]?: boolean | null }

/**
 * Les cases de chaque accès lu, par compte, pour la recommandation de SEC-Q2 (`exigenceRecommandee`) : une colonne absente
 * de la ligne (sa migration pas encore en base) se lit fausse ; deux accès d'un même compte réunissent leurs cases.
 * L'onglet Accès ne les passe que d'une liste lue EN ENTIER.
 */
export function casesDesAcces(acces: readonly AccesAuxCases[]): Record<string, Readonly<Record<string, boolean>>> {
  const cases: Record<string, Readonly<Record<string, boolean>>> = {}
  for (const a of acces) {
    const deja = cases[a.user_id]
    cases[a.user_id] = Object.fromEntries(CASES_DES_ACCES.map((k) => [k, deja?.[k] === true || a[`droit_${k}`] === true]))
  }
  return cases
}

/** L'état d'un compte en une phrase, au vous du cabinet. */
export function etatDuCompteEnMots(c: CompteDeuxFacteurs, date: (iso: string) => string): string {
  const facteur = c.aUnFacteur ? 'application d’authentification inscrite' : 'aucune application d’authentification'
  const exigence = c.exigeeDepuis !== null ? `double authentification exigée depuis le ${date(c.exigeeDepuis)}` : 'non exigée'
  const retrait = c.dernierRetrait !== null ? ` ; second facteur retiré le ${date(c.dernierRetrait)}` : ''
  return `${facteur} ; ${exigence}${retrait}`
}

/** La confirmation d'un geste : elle nomme le compte et dit ce qui change pour lui. */
export function confirmationDuGeste(geste: GesteDesDeuxFacteurs, c: CompteDeuxFacteurs): string {
  const qui = c.email ?? 'ce compte'
  if (geste === 'exiger') {
    return `Exiger la double authentification de ${qui} ? À chaque connexion, ce compte donnera le code de son application `
      + 'd’authentification ; sans lui, il n’ouvre plus rien de l’application.'
  }
  if (geste === 'lever') {
    return `Ne plus exiger la double authentification de ${qui} ? Le compte pourra de nouveau tout ouvrir avec son seul mot `
      + 'de passe.'
  }
  // Vrai depuis la relecture adverse du 07/11/2026 : la base refuse aussitôt tout jeton émis avant le retrait, `aal2`
  // compris, exigence ou non (`deux_facteurs_satisfaits` le compare à la trace) ; avant, l'appareil perdu gardait l'accès
  // jusqu'à l'expiration de son jeton.
  return `Retirer le second facteur de ${qui} (appareil perdu) ? Toutes ses applications d’authentification sont retirées et `
    + 'toutes ses sessions fermées, sur chaque appareil : dès maintenant, l’application refuse ce qu’elles demandent, même avec le '
    + 'code déjà donné. '
    + (c.exigeeDepuis !== null
      ? 'L’exigence reste : à sa prochaine connexion, il inscrira un nouvel appareil avant tout écran. '
      : 'Il se reconnectera ensuite avec son seul mot de passe. ')
    + 'Le retrait est tracé.'
}

/** Ce que la porte de l'application lit d'un compte (`ma_double_authentification`). */
export interface MonExigence { exigee: boolean; satisfaite: boolean; espace: 'cabinet' | 'client' | null }

export function monExigenceLue(brut: unknown): MonExigence | null {
  if (typeof brut !== 'object' || brut === null) return null
  const r = brut as Record<string, unknown>
  if (typeof r.exigee !== 'boolean' || typeof r.satisfaite !== 'boolean'
    || (r.espace !== null && r.espace !== 'cabinet' && r.espace !== 'client')) return null
  return { exigee: r.exigee, satisfaite: r.satisfaite, espace: r.espace }
}

export type ExigenceLue = { etat: 'lecture' } | { etat: 'illisible' } | { etat: 'lue'; valeur: MonExigence }

export type PorteDeLExigence = 'ouverte' | 'lecture' | 'illisible' | 'inscription' | 'reconnexion'

/**
 * La porte du second temps, AVANT tout écran (SEC-Q3) : un compte exigé sans facteur vérifié est mené à l'inscription ;
 * un compte exigé qui a un facteur passe par la porte du code (premier temps, `porteDeLApplication`). Une lecture pas encore
 * revenue attend ; illisible, rien ne s'ouvre (le côté fermé : la base refuserait tout de toute façon à un compte exigé). Le
 * drapeau baissé : la porte du premier temps, seule.
 *
 * LE RETRAIT DU SECOND FACTEUR (prep-20#3, relecture des préparées du 01/01/2027) : la base refuse alors tout jeton émis avant
 * lui, `aal2` compris, exigé ou non, et GoTrue a fermé ses sessions. « satisfaite » est `deux_facteurs_satisfaits()` — vraie à
 * `aal2` ou sans exigence, sauf un retrait postérieur au jeton : fausse alors que le niveau ou l'absence d'exigence la rendrait
 * vraie, elle ne peut venir que de lui, et la session ne peut plus rien ouvrir. Elle se reconnecte, avant tout écran (hier, la
 * porte s'ouvrait — à `aal2` sans rien lire — et chaque écran tombait sur le refus DF403). Un compte exigé à `aal1` n'est pas
 * satisfait de toute façon : l'inscription sans facteur, le code avec.
 */
export function porteDeLExigence(exporte: boolean, niveau: Niveau | null, lue: ExigenceLue, etat: EtatDuCompte): PorteDeLExigence {
  if (!exporte) return 'ouverte'
  if (lue.etat === 'lecture') return 'lecture'
  if (lue.etat === 'illisible') return 'illisible'
  const { exigee, satisfaite } = lue.valeur
  if (satisfaite) return 'ouverte'
  if (niveau === 'aal2' || !exigee) return 'reconnexion'
  return etat === 'sans-facteur' ? 'inscription' : 'ouverte'
}

/** Ce que dit la porte de la reconnexion : à l'infinitif, sans tu ni vous, comme celle d'une lecture illisible. */
export const SESSION_FERMEE_PAR_LE_RETRAIT =
  'Le second facteur de ce compte a été retiré : cette session est fermée et ne peut plus rien ouvrir. Se reconnecter pour continuer.'
