import type { CaseDossierLue } from './caseDossier'

// B6B, SECONDE PARTIE : LES ÉCRANS DU CLIENT DEVANT LE RESSERREMENT (conception 61, § 3.2 et § 6.6). B6c (la migration PRÉPARÉE
// `lectures_du_client_resserrees`) ferme à un accès sans la case « Dossier » les pièces des autres, leur texte lu, leurs
// fichiers et leur fil, les documents administratifs des autres, les cotisations, les repères annuels, les informations du
// dossier, les demandes du cabinet, et quatre fonctions (la couverture du relevé, les pièces jointes écartées, les honoraires
// déposés, la réponse à une demande). Or une lecture que la RLS refuse rend ZÉRO ligne sans erreur : un écran d'avant croirait
// le dossier vide (« un resserrement vient en dernier »). Ce module dit, AVANT B6c, ce que chaque écran du client devient :
// les routes qui ne lisent que du fermé se ferment et le disent, l'accueil et « Mes pièces » ne montrent que « Tes dépôts »,
// « Mon analyse » tait ce qu'elle ne lirait qu'en partie. Tout derrière `LECTURES_DU_CLIENT_RESSERREES`, passé par l'appelant :
// baissé, chaque fonction rend ce qu'hier faisait (le dossier entier), et aucun appel de plus ne part.
//
// Il n'importe qu'un type : ni la base, ni le réseau, ni l'horloge. La lecture de la case : lib/lecturesDuClientLecture.ts.

/** Les routes du client qui ne lisent que ce que B6c ferme sans « Dossier » (conception 61, § 6.6, l'inventaire). */
export const ROUTES_DU_DOSSIER_ENTIER = ['/mes-informations', '/mes-demandes', '/mon-echeancier'] as const
export type RouteDuDossierEntier = (typeof ROUTES_DU_DOSSIER_ENTIER)[number]

/**
 * L'accès lit-il le dossier entier ? Baissé, toujours (la base l'ouvre à tout accès). Levé, la case « Dossier » telle
 * qu'AuthContext l'a lue : de quoi cacher une entrée ou une tuile — jamais de quoi ouvrir un écran, que la case relue juge
 * (`porteeDuRendu`).
 */
export function litLeDossierEntier(resserrees: boolean, caseDossier: boolean): boolean {
  return !resserrees || caseDossier
}

/** Ce que l'accès lit des pièces et des documents du dossier, tel que la base le dira sous B6c. */
export type PorteeDesLectures =
  | { etat: 'en_cours' }
  | { etat: 'dossier' }
  | { etat: 'ses_depots' }
  | { etat: 'illisible'; motif: string }

/** La portée tirée de la case relue (`caseDossierDuRendu`) : illisible, le côté fermé — jamais « le dossier entier ». */
export function porteeDuRendu(lue: CaseDossierLue): PorteeDesLectures {
  if (lue.etat === 'illisible') return { etat: 'illisible', motif: lue.motif }
  return lue.dossier ? { etat: 'dossier' } : { etat: 'ses_depots' }
}

/** L'écran peut-il lire le dossier entier ? Seule la portée « dossier » l'ouvre ; en cours, illisible ou ses dépôts : non. */
export const ouvreLeDossierEntier = (p: PorteeDesLectures): boolean => p.etat === 'dossier'
/** L'écran peut-il lire les dépôts de l'accès, et eux seuls ? (« Tes dépôts ».) */
export const neLitQueSesDepots = (p: PorteeDesLectures): boolean => p.etat === 'ses_depots'

/**
 * Le filtre des lectures de « Tes dépôts » : l'auteur d'une pièce (`uploaded_by`), le déposant d'un document (`deposant`, que
 * B6a a posé). Nul quand la session ne se lit pas — le côté fermé : l'écran ne lit rien.
 */
export function filtreDeSesDepots(moi: string | null | undefined): { pieces: ['uploaded_by', string]; documents: ['deposant', string] } | null {
  if (typeof moi !== 'string' || moi === '') return null
  return { pieces: ['uploaded_by', moi], documents: ['deposant', moi] }
}

// ── Les mots (tutoiement, aucun nom d'onglet du cabinet) ──────────────────────────────────────────────────────────────────

export const TITRE_DE_TES_DEPOTS = 'Tes dépôts'

/** Sous « Mes derniers envois » d'un accès « Dossier » : la liste montre les pièces du dossier, pas seulement celles que
 *  l'accès a déposées (une pièce déposée par le cabinet y paraît aussi) ; la phrase le dit (DEMO-ENVOIS-Q1 (B), 20/12/2026). */
export const PHRASE_DES_DERNIERS_ENVOIS_DU_DOSSIER = 'Les dernières pièces de ton dossier arrivent ici'

/** Sous « Tes dépôts » : ce que l'accès voit, et ce qu'il ne voit pas (B6-Q5 : un envoi par e-mail n'a pas d'auteur). */
export const PHRASE_DE_TES_DEPOTS = 'Tu ne vois ici que ce que tu as déposé toi-même depuis cet espace. Les pièces des autres '
  + 'personnes du dossier, et ce qui arrive par e-mail, restent chez ton cabinet.'

/** Une route du dossier entier, fermée à l'accès. */
export const PHRASE_DE_LA_ROUTE_FERMEE = 'Cette page porte sur tout le dossier, et ton accès ne couvre que ce que tu déposes '
  + 'toi-même. Si tu en as besoin, demande à ton cabinet d’ouvrir ton accès à tout le dossier.'

/** La case relue n'a pas répondu : rien ne s'affiche, et c'est dit. */
export function phraseDeLaPorteeIllisible(): string {
  return 'Ton accès n’a pas pu être vérifié : rien ne s’affiche tant qu’il ne l’est pas. Recharge la page dans un instant.'
}
