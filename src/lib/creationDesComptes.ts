// CE QUE L'ÉCRAN DIT APRÈS LA CRÉATION D'UN ACCÈS CLIENT OU D'UN MEMBRE DE L'ÉQUIPE (décision du cabinet du 10/10/2026).
//
// `create-client-access` et `create-team-member` ne touchent JAMAIS au mot de passe d'un compte qui existe déjà : ils le
// reprennent tel qu'il est (s'il est déjà lié au cabinet ; sinon ils refusent en 409, comme avant — sauf l'onglet Accès,
// qui rattache sur confirmation, voir plus bas), et disent lequel des deux cas s'est produit — `compte: "cree"` : le mot
// de passe saisi est celui du compte, le cabinet le communique ; `compte: "existant"` : il n'a pas servi, et le
// communiquer ferait chercher au titulaire un mot de passe qui n'ouvre rien.
// Le titulaire change le sien lui-même : « Mot de passe oublié » sur l'écran de connexion, ou, pour un client, le lien
// que le cabinet lui envoie depuis l'onglet Accès. Aucun appel ici : les écrans appellent, ce module décide de ce qui se
// dit (comme `recuperationMotDePasse.ts`), et de ce qui part.
import { libellesDesCases } from './droitsAcces'
import { SITUATIONS_PUBLIEES_EXPORTEES } from './situationsPubliees'
import { LECTURES_DU_CLIENT_RESSERREES } from './caseDossier'
import { DOCUMENTS_ET_DEMANDES_PREVUS } from './documentsEtDemandes'
import { ACHATS_DU_CLIENT_PREVUS } from './achatsClient'
import { NOTES_DE_FRAIS_PREVUES } from './notesDeFrais'
import { lettresDuClientPrevues } from './lettresDuClient'
import { TRESORERIE_A_90_JOURS_OFFERTE } from './tresorerieClient'
import { ACCES_RETIRES_A_L_ENTREE_PREVU, CE_QUI_EST_RETIRE_AU_CLIENT } from './accesRetiresALEntreeDansLEquipe'
import type { RoleCabinetAdmin } from './types'

/** Ce que la réponse dit du compte : créé (le mot de passe saisi est le sien), existant (il n'a pas servi), ou rien de sûr. */
export type CompteDeLaCreation = 'cree' | 'existant' | 'inconnu'

/**
 * Le compte, lu dans la réponse de la fonction. Un objet sans le champ vient d'une fonction d'avant le 10/10/2026, qui
 * répondait `{ ok: true }` après avoir posé le mot de passe saisi sur le compte, neuf ou repris : il est alors celui du
 * compte, comme pour un compte créé. Toute autre réponse ne dit rien de sûr, et l'écran ne promet rien.
 */
export function compteDeLaReponse(reponse: unknown): CompteDeLaCreation {
  if (reponse === null || typeof reponse !== 'object') return 'inconnu'
  const compte = (reponse as { compte?: unknown }).compte
  if (compte === 'existant') return 'existant'
  if (compte === 'cree' || compte === undefined) return 'cree'
  return 'inconnu'
}

// Le bouton de l'onglet Accès qui envoie au client le lien de « Mot de passe oublié » (`AccesTab.tsx`).
const BOUTON_DU_LIEN = '« Envoyer un lien de réinitialisation »'

/** Ce que l'onglet Accès dit d'un accès créé, avec l'adresse envoyée à la fonction. */
export function avisDeLAccesCree(adresse: string, compte: CompteDeLaCreation): string {
  if (compte === 'cree') return `L'accès de ${adresse} est créé : communiquez-lui le mot de passe initial que vous avez saisi.`
  if (compte === 'existant') {
    return `L'accès de ${adresse} est créé. Cette adresse avait déjà un compte : le client garde son mot de passe actuel, `
      + "et celui saisi ici n'a pas été posé — ne le lui communiquez pas. S'il ne s'en souvient plus, envoyez-lui un lien "
      + `depuis la liste des accès (${BOUTON_DU_LIEN}).`
  }
  return `L'accès de ${adresse} est créé, mais la réponse ne dit pas si cette adresse avait déjà un compte : le mot de `
    + "passe saisi n'est peut-être pas le sien. S'il ne lui ouvre pas de session, envoyez-lui un lien depuis la liste des "
    + `accès (${BOUTON_DU_LIEN}).`
}

/** Ce que l'écran de l'équipe dit d'un membre ajouté. Un membre n'a pas d'onglet Accès : son lien, il le demande lui-même. */
export function avisDuMembreAjoute(adresse: string, compte: CompteDeLaCreation): string {
  if (compte === 'cree') return `${adresse} a rejoint l'équipe : communiquez-lui le mot de passe que vous avez saisi.`
  const recours = "« Mot de passe oublié », sur l'écran de connexion, lui envoie un lien pour en choisir un autre."
  if (compte === 'existant') {
    return `${adresse} a rejoint l'équipe. Cette adresse avait déjà un compte : la personne garde son mot de passe `
      + "actuel, et celui saisi ici n'a pas été posé — ne le lui communiquez pas. Si elle ne s'en souvient plus, "
      + recours
  }
  return `${adresse} a rejoint l'équipe, mais la réponse ne dit pas si cette adresse avait déjà un compte : le mot de `
    + "passe saisi n'est peut-être pas le sien. S'il ne lui ouvre pas de session, " + recours
}

// ── LE RATTACHEMENT D'UN COMPTE QUE CE CABINET NE CONNAÎT PAS, OU PLUS (23-Q2) ──────────────────────────────────────────
// Décision du cabinet du 18/10/2026, à la question « un compte existant que le cabinet ne connaît pas, ou plus, doit-il
// pouvoir recevoir un accès créé depuis l'onglet Accès ? » : « rattacher après une confirmation qui nomme l'adresse et ce
// qu'elle ouvre ». Le cas qui compte : rendre un accès à un client dont on a retiré le dernier accès. Le risque : ouvrir
// le dossier à une adresse mal tapée, ou à la personne d'un autre cabinet, qui le verrait aussitôt avec son propre mot de
// passe — d'où la confirmation, qui nomme l'adresse telle qu'elle partira, le dossier, et ce que l'accès ouvre.
//
// `create-client-access` refuse le premier appel comme avant (409) et n'en dit pas plus ; son corps porte seulement le
// marqueur `rattachementAConfirmer: true`, qu'aucun texte n'a à analyser. L'onglet ouvre alors la confirmation ; confirmé,
// le second appel porte `rattachementConfirme: true` — le booléen, et lui seul —, avec l'adresse et le mot de passe du
// premier : la fonction exige le mot de passe, qui ne servirait qu'à un compte disparu entre-temps (créé alors, et
// l'avis le dirait). Un compte qui sert à l'équipe d'un cabinet ou à l'administration de l'application ne se rattache pas,
// même confirmé : la fonction le refuse, sans marqueur, et l'onglet le dit comme tout refus.

/** Le champ du corps qui confirme le rattachement : la fonction n'y lit que le booléen `true`. */
export const CHAMP_DE_LA_CONFIRMATION = 'rattachementConfirme'

/** Le marqueur du refus d'un compte que ce cabinet ne connaît pas : une confirmation est possible. */
export const MARQUEUR_DU_RATTACHEMENT = 'rattachementAConfirmer'

/** Le corps d'un appel de `create-client-access` : la confirmation n'y figure qu'au second appel, et y vaut `true`. */
export function corpsDeLaCreation(dossierId: string, email: string, password: string, confirme: boolean): Record<string, unknown> {
  return confirme ? { dossierId, email, password, [CHAMP_DE_LA_CONFIRMATION]: true } : { dossierId, email, password }
}

/** Le corps d'un refus porte-t-il ce marqueur ? Seul le booléen `true`, sur un objet, le porte. */
function porteLeMarqueur(corps: unknown, marqueur: string): boolean {
  if (corps === null || typeof corps !== 'object' || Array.isArray(corps)) return false
  return (corps as Record<string, unknown>)[marqueur] === true
}

/** Le corps d'un refus dit-il qu'une confirmation est possible ? Seul le booléen `true`, sur un objet, le dit. */
export function rattachementAConfirmer(corps: unknown): boolean {
  return porteLeMarqueur(corps, MARQUEUR_DU_RATTACHEMENT)
}

/**
 * Une COPIE du corps d'un refus de la fonction, prise AVANT `extraireErreurFonction`, qui lit l'original : le corps d'une
 * réponse ne se lit qu'une fois (le patron de `lib/receptionPlateforme.ts`). Rien à copier hors d'une réponse intacte.
 */
export function copieDuRefus(erreur: unknown): Response | null {
  const contexte = erreur !== null && typeof erreur === 'object' ? (erreur as { context?: unknown }).context : undefined
  return contexte instanceof Response && !contexte.bodyUsed ? contexte.clone() : null
}

/** La copie d'un refus porte-t-elle ce marqueur ? Absente, illisible ou d'une autre forme, elle ne le porte pas. */
async function copiePorteLeMarqueur(copie: Response | null, marqueur: string): Promise<boolean> {
  if (copie === null) return false
  try {
    return porteLeMarqueur(await copie.json(), marqueur)
  } catch {
    // Un corps qui n'est pas du JSON (un délai de la plateforme Supabase) ne porte aucun marqueur.
    return false
  }
}

/** La copie porte-t-elle le marqueur du rattachement ? Absente, illisible ou d'une autre forme, elle ne le porte pas. */
export async function refusARattacher(copie: Response | null): Promise<boolean> {
  return copiePorteLeMarqueur(copie, MARQUEUR_DU_RATTACHEMENT)
}

export interface ConfirmationDuRattachement {
  titre: string
  /** La phrase qui nomme l'adresse, en trois morceaux : l'écran met l'adresse dans `.courriel`, qui ne la coupe pas. */
  adresse: { avant: string; adresse: string; apres: string }
  paragraphes: readonly string[]
  /**
   * La case de la fenêtre qui envoie aussi le lien « Mot de passe oublié » au titulaire de l'adresse, dans le même geste
   * (ACCES-Q1 (A)) : son libellé. Cochée d'emblée ; décochée, rien ne part que le rattachement.
   */
  caseDuLien: string
  bouton: string
}

/**
 * Ce que dit la fenêtre de confirmation, avec l'adresse TELLE QU'ELLE PARTIRA (celle du premier appel, que le second
 * renvoie) et le nom du dossier. Ce que l'accès ouvre est la phrase de l'onglet, que l'appelant passe telle qu'il la dit sous
 * les modules du cabinet (`ceQueDonneUnAccesSousLesModules`, paramètre obligatoire : un module fermé ne promet rien), jamais une
 * règle recopiée ; un accès neuf arrive sans ses cases, que la phrase nomme par leur libellé.
 */
export function confirmationDuRattachement(adresse: string, dossierNom: string, ceQueDonneLAcces: string): ConfirmationDuRattachement {
  const cases = libellesDesCases()
  return {
    titre: 'Rattacher ce compte au dossier ?',
    adresse: {
      avant: "L'adresse ",
      adresse,
      apres: " a déjà un compte, que ce cabinet ne connaît pas, ou plus : il n'est rattaché à aucun de ses dossiers ni à "
        + `son équipe. Vérifiez que c'est bien celle de votre client : rattaché, ce compte ouvre aussitôt le dossier « ${dossierNom} » `
        + 'à la personne qui le tient, avec son propre mot de passe.',
    },
    paragraphes: [
      ceQueDonneLAcces,
      `L'accès arrive sans les cases ${cases} : vous les cochez ensuite dans la liste des accès, si besoin.`,
      "Le mot de passe initial que vous avez saisi ne sert pas : ce compte garde le sien, et rien n'y est changé.",
      // ACCES-Q1 (A), réponse du cabinet du 27/11/2026 (relecture adverse de sécurité des Edge Functions) : ce mot de passe,
      // ce cabinet ne l'a jamais vu ; un autre cabinet qui a ouvert ce compte au même client, ou quiconque l'a créé, peut le
      // connaître, et ouvrirait ce dossier.
      "Ce mot de passe a pu être choisi ailleurs, par un autre cabinet ou par celui qui a ouvert ce compte : quiconque le "
        + "connaît ouvrira ce dossier. Le lien « Mot de passe oublié » laisse au titulaire de l'adresse le choix d'un nouveau "
        + "mot de passe ; l'ancien reste valable tant qu'il n'en a pas choisi un autre par ce lien. Sans la case ci-dessous, vous "
        + `pouvez l'envoyer plus tard depuis la liste des accès (${BOUTON_DU_LIEN}).`,
    ],
    // L'adresse est nommée plus haut, sous `.courriel` : la case n'en répète aucune, qui se couperait au milieu d'un mot.
    caseDuLien: 'Envoyer aussi à cette adresse le lien « Mot de passe oublié »',
    bouton: 'Rattacher ce compte',
  }
}

/**
 * Ce que l'onglet dit du lien qui n'est pas parti après un rattachement (ACCES-Q1 (A)) : le rattachement tient — il ne se
 * défait pas pour un lien manqué —, l'erreur du lien aux mots de l'envoi depuis la liste (`erreurDuLien`, celle de
 * `messageErreurDuLienEnvoye`), et le geste qui reste.
 */
export function echecDuLienApresRattachement(erreurDuLien: string): string {
  return `Le compte est bien rattaché au dossier, mais le lien n'est pas parti : ${erreurDuLien} `
    + `Vous pouvez l'envoyer depuis la liste des accès (${BOUTON_DU_LIEN}).`
}

/** Un lien demandé depuis la liste des accès est encore en vol : celui du rattachement ne part pas à côté de lui. */
export const LIEN_DEJA_EN_COURS = 'un autre lien part en ce moment depuis la liste des accès.'

// ── L'ENTRÉE DANS L'ÉQUIPE D'UN CLIENT DE CE CABINET (23Q2Q2-Q1) ────────────────────────────────────────────────────────
// Décision du cabinet du 26/10/2026, à la recommandation : « le confirmer, en nommant l'adresse, le rôle et ce qu'il
// perd ». AuthContext range du côté du cabinet tout compte qui a une ligne d'équipe, avant de lire ses accès : entré dans
// l'équipe, le client d'un dossier de ce cabinet perdait son espace client sans que rien ne le dise, et une adresse mal
// tapée suffisait — choisi « Comptable en chef », il voyait tous les dossiers du cabinet. `create-team-member` refuse le
// premier appel en 409, avec le seul marqueur `entreeAConfirmer: true` ; la page de l'équipe ouvre alors sa
// confirmation ; confirmé, le second appel porte `entreeConfirmee: true` — le booléen, et lui seul —, avec l'adresse, le
// mot de passe et le rôle du premier. Le patron de 23-Q2, plus haut : `copieDuRefus` vaut pour les deux.

/** Le champ du corps qui confirme l'entrée dans l'équipe : la fonction n'y lit que le booléen `true`. */
export const CHAMP_DE_L_ENTREE = 'entreeConfirmee'

/** Le marqueur du refus d'un client de ce cabinet : son entrée dans l'équipe attend une confirmation. */
export const MARQUEUR_DE_L_ENTREE = 'entreeAConfirmer'

/** Le corps d'un appel de `create-team-member` : la confirmation n'y figure qu'au second appel, et y vaut `true`. */
export function corpsDuMembre(email: string, password: string, role: RoleCabinetAdmin, confirme: boolean): Record<string, unknown> {
  return confirme ? { email, password, role, [CHAMP_DE_L_ENTREE]: true } : { email, password, role }
}

/** Le corps d'un refus dit-il que l'entrée attend une confirmation ? Seul le booléen `true`, sur un objet, le dit. */
export function entreeAConfirmer(corps: unknown): boolean {
  return porteLeMarqueur(corps, MARQUEUR_DE_L_ENTREE)
}

/** La copie porte-t-elle le marqueur de l'entrée ? Absente, illisible ou d'une autre forme, elle ne le porte pas. */
export async function refusAConfirmerLEntree(copie: Response | null): Promise<boolean> {
  return copiePorteLeMarqueur(copie, MARQUEUR_DE_L_ENTREE)
}

/** Le nom d'un rôle de l'équipe, tel que la page le montre. */
export const LIBELLE_DU_ROLE: Readonly<Record<RoleCabinetAdmin, string>> = {
  comptable_en_chef: 'Comptable en chef',
  comptable: 'Comptable',
}

// Ce qu'un rôle ouvre, lu dans la base : `admin_du_dossier` ouvre au chef du cabinet tous ses dossiers, et
// `est_chef_du_cabinet` son équipe ; à un comptable, les dossiers qui lui sont assignés (migration `hierarchie_comptables`).
// « ne verra que », depuis 23Q2Q2Q1-Q1 : la liste des dossiers d'un membre de l'équipe ne montre que ceux que le cabinet lui
// ouvre (lib/dossiersOuverts.ts), jamais un dossier qu'elle ne lirait que par son accès client — ceux dont elle est cliente
// n'y paraissent donc que si tu les lui assignes, et leur adresse directe dit qu'ils ne lui sont pas ouverts.
const CE_QUE_DONNE_LE_ROLE: Readonly<Record<RoleCabinetAdmin, string>> = {
  comptable_en_chef: 'elle verra et tiendra tous les dossiers du cabinet, et gérera son équipe',
  comptable: 'elle ne verra que les dossiers que vous lui assignez, même parmi ceux dont elle est cliente',
}

/**
 * Ce que perd le client qui entre dans l'équipe, vérifié dans le code : AuthContext ne lit plus ses accès dès qu'il a une
 * ligne d'équipe, et l'application ne monte plus les écrans du client (App.tsx) ni leur navigation (Layout.tsx). AuthContext
 * ne relit les rôles qu'au changement d'identifiant — une ouverture de l'application, une connexion —, jamais sous une
 * session ouverte : d'où « dès qu'elle rouvrira l'application », et non « tout de suite ».
 */
// « Mes comptes » (étape C4b) n'y entre qu'avec sa migration (`SITUATIONS_PUBLIEES_EXPORTEES`) : avant, l'application ne
// monte pas l'écran, et la phrase reste celle d'hier. De même « Mes demandes » (à tout accès) et « Mes documents » (selon la
// case « Documents ») avec la leur (`DOCUMENTS_ET_DEMANDES_PREVUS`, étape B3a) ; « Mes achats » (selon la case « Achats »)
// avec la sienne (`ACHATS_DU_CLIENT_PREVUS`, étape B5) ; « Mes notes de frais » (selon la case « Notes de frais ») avec la
// sienne (`NOTES_DE_FRAIS_PREVUES`, étape B8) ; « Mes lettres de mission » (selon la case « Documents ») avec la sienne
// (`lettres_du_client`, `DRAPEAU_DES_LETTRES_DU_CLIENT`, étape LM6) ; « Ma trésorerie » (selon la case « Banque ») avec son
// drapeau (`TRESORERIE_A_90_JOURS_OFFERTE`, étape C8, sans migration).
//
// B6c (`LECTURES_DU_CLIENT_RESSERREES`) : « Mes informations », « Mon échéancier » et « Mes demandes » tiennent à la case
// « Dossier » (`ROUTES_DU_DOSSIER_ENTIER`) ; elles ne sont plus de tout accès. `caseDossier` dit ce que l'appelant sait des accès
// de la personne : `true`, tous la portent (les trois écrans se nomment hors des cases, comme hier) ; `false`, aucun ne la porte
// (ils ne se nomment pas) ; `null`, la case n'est pas lue, ou diffère d'un accès à l'autre (ils se nomment parmi les écrans
// « selon les cases »). Le drapeau baissé, la phrase d'hier, quelle que soit la valeur.
export function ceQuePerdLeClientSelon(
  comptesEnBase: boolean, documentsEnBase: boolean, achatsEnBase: boolean, fraisEnBase: boolean, lettresEnBase: boolean,
  tresorerieOfferte: boolean, caseDossier: boolean | null, lecturesResserrees: boolean,
): string {
  const horsDesCases = !lecturesResserrees || caseDossier === true
  const dossierSelonLaCase = lecturesResserrees && caseDossier === null
  const selonLesCases = [...(dossierSelonLaCase ? ['« Mes informations »', '« Mon échéancier »', ...(documentsEnBase ? ['« Mes demandes »'] : [])] : []),
    '« Mes ventes »', '« Ma banque »', '« Mon analyse »', ...(tresorerieOfferte ? ['« Ma trésorerie »'] : []), '« Ma caisse »',
    ...(comptesEnBase ? ['« Mes comptes »'] : []), ...(documentsEnBase ? ['« Mes documents »'] : []),
    ...(lettresEnBase ? ['« Mes lettres de mission »'] : []),
    ...(achatsEnBase ? ['« Mes achats »'] : []), ...(fraisEnBase ? ['« Mes notes de frais »'] : [])]
  return "Dès qu'elle rouvrira l'application, ce compte n'ouvrira plus que l'espace du cabinet : "
    + "la personne perd son espace client — l'accueil, « Mes pièces » (le dépôt de ses pièces et de ses documents, ses "
    + 'réponses à vos précisions), '
    + (horsDesCases ? '« Mes informations », « Ma simulation », « Mon échéancier »' + (documentsEnBase ? ', « Mes demandes »' : '') : '« Ma simulation »')
    + ' et, selon les cases de ses accès, '
    + `${selonLesCases.slice(0, -1).join(', ')} et ${selonLesCases[selonLesCases.length - 1]} —, pour chacune de ses sociétés.`
}

export const CE_QUE_PERD_LE_CLIENT = ceQuePerdLeClientSelon(
  SITUATIONS_PUBLIEES_EXPORTEES, DOCUMENTS_ET_DEMANDES_PREVUS, ACHATS_DU_CLIENT_PREVUS, NOTES_DE_FRAIS_PREVUES,
  lettresDuClientPrevues(), TRESORERIE_A_90_JOURS_OFFERTE, null, LECTURES_DU_CLIENT_RESSERREES)

/**
 * Ce qui restait avant la migration n° 48 : ses accès, en base, que l'application lui rouvrait dès qu'il n'avait plus de ligne
 * d'équipe (23Q2Q2-Q1). Plus vrai depuis la n° 48 en base (15/12/2026, ACCEQ-Q1 (A)) : la confirmation dit
 * `CE_QUI_EST_RETIRE_AU_CLIENT`, sous `ACCES_RETIRES_A_L_ENTREE_PREVU`, levé. Gardée, et éprouvée, tant que le drapeau existe :
 * le retour de la migration le rebaisse.
 */
export const CE_QUI_RESTE_AU_CLIENT = "Ses accès restent dans l'onglet Accès de ses dossiers : la retirer de l'équipe "
  + "(« Retirer ») lui rend son espace client, dès qu'elle rouvre l'application."

export interface ConfirmationDeLEntree {
  titre: string
  /** La phrase qui nomme l'adresse, en trois morceaux : l'écran met l'adresse dans `.courriel`, qui ne la coupe pas. */
  adresse: { avant: string; adresse: string; apres: string }
  paragraphes: readonly string[]
  bouton: string
}

/**
 * Ce que dit la fenêtre de confirmation, avec l'adresse et le rôle TELS QU'ILS PARTIRONT (ceux du premier appel, que le
 * second renvoie) : qui entre, comme quoi, et ce que la personne y perd. `accesRetires` : la base retire-t-elle ses accès
 * client à l'entrée (la migration n° 48, ACCEQ-Q1 (A), en base depuis le 15/12/2026) ? Par défaut, le drapeau, levé avec elle.
 */
export function confirmationDeLEntree(
  adresse: string, role: RoleCabinetAdmin, accesRetires: boolean = ACCES_RETIRES_A_L_ENTREE_PREVU,
): ConfirmationDeLEntree {
  return {
    titre: "Faire entrer ce client dans l'équipe ?",
    adresse: {
      avant: "L'adresse ",
      adresse,
      apres: " est celle d'un client d'un dossier de ce cabinet. Vérifiez que c'est bien celle de la personne que vous voulez "
        + `faire entrer dans l'équipe : elle y entrera comme « ${LIBELLE_DU_ROLE[role]} », et ${CE_QUE_DONNE_LE_ROLE[role]}.`,
    },
    paragraphes: [
      CE_QUE_PERD_LE_CLIENT,
      accesRetires ? CE_QUI_EST_RETIRE_AU_CLIENT : CE_QUI_RESTE_AU_CLIENT,
      "Le mot de passe que vous avez saisi ne sert pas : ce compte garde le sien, et rien n'y est changé. Si elle ne s'en "
        + "souvient plus, « Mot de passe oublié », sur l'écran de connexion, lui envoie un lien pour en choisir un autre.",
    ],
    bouton: "Faire entrer dans l'équipe",
  }
}
