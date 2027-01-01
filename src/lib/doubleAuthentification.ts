// LA DOUBLE AUTHENTIFICATION, PREMIER TEMPS (ligne 51.5, étape C7 ; MEG3-Q4) : un compte inscrit, s'il le veut, une
// application d'authentification (TOTP) comme second facteur, et la connexion lui demande alors son code avant tout écran.
// RIEN n'est exigé en base dans ce premier temps : la porte est celle de l'écran (App.tsx). Le second temps l'exigera dans
// les fonctions qui disent qui est du cabinet et dans les prédicats des cases du client (HISTORIQUE.md, « LA DOUBLE
// AUTHENTIFICATION, PREMIER TEMPS »).
//
// CE QUE DIT LE SERVICE (documentation de Supabase, « Multi-Factor Authentication » et la référence JavaScript de
// `mfa.unenroll` et `mfa.enroll`, relues le 06/11/2026 ; auth-js 2.112.4, GoTrueClient) :
// - le niveau de la session est la revendication `aal` de son jeton : `aal1` après un mot de passe ou un lien, `aal2`
//   après le code d'un second facteur ;
// - `getAuthenticatorAssuranceLevel()`, sans argument, n'appelle pas le service : il lit la session gardée — le niveau
//   dans son jeton, et `aal2` pour niveau suivant dès que la copie de l'utilisateur qu'elle porte (`user.factors`) compte
//   un facteur vérifié. `niveauxDeLaSession` fait le même calcul sur la session que l'application tient déjà : la porte
//   se décide DANS le rendu, sans attente ni écran de passage, et la session élevée par le code (« MFA_CHALLENGE_VERIFIED »)
//   l'ouvre aussitôt (confronté au vrai client dans doubleAuthentification.test.ts) ;
// - un facteur VÉRIFIÉ ne se retire que d'une session `aal2` ; un facteur inachevé, de toute session ;
// - le retrait ne fait redescendre la session qu'au renouvellement de son jeton (`refreshSession()` le rend immédiat) :
//   d'ici là, le jeton dit `aal2` d'un compte qui n'a plus de facteur — le « jeton à rafraîchir » ;
// - la première vérification d'un facteur ferme toutes les AUTRES sessions du compte ;
// - aucun code de secours n'existe : on conseille un second appareil.

import { messageErreur } from './messageErreur'
import { CONNEXION_COUPEE_EN_TETE, estUneErreurDePasserelle, MESSAGES_D_UNE_COUPURE } from './coupureDuReseau'

export type Niveau = 'aal1' | 'aal2'
export type EspaceDuCompte = 'cabinet' | 'client'
/**
 * Le cabinet se vouvoie, le client se tutoie. `neutre` : à l'infinitif, ni « tu » ni « vous » — pour l'écran qui paraît AVANT que le rôle
 * soit lu (le code demandé après un lien « Mot de passe oublié », App.tsx), qui parle comme l'écran du nouveau mot de passe ; sans lui,
 * un chef de cabinet se faisait tutoyer. `registreDe` ne le rend jamais : le cabinet et le client gardent leur registre.
 */
export type Registre = 'vous' | 'tu' | 'neutre'

export function registreDe(espace: EspaceDuCompte): Registre {
  return espace === 'cabinet' ? 'vous' : 'tu'
}

export interface Niveaux { actuel: Niveau | null; suivant: Niveau | null }

/** Un facteur tel que le service le décrit (`Factor` d'auth-js) : les seuls champs lus ici. */
export interface FacteurDuService {
  id: string
  friendly_name?: string | null
  factor_type: string
  status: string
  created_at?: string | null
}

export interface Facteur { id: string; nom: string; type: string; verifie: boolean; creeLe: string | null }

export function facteurDe(f: FacteurDuService): Facteur {
  return { id: f.id, nom: (f.friendly_name ?? '').trim(), type: f.factor_type, verifie: f.status === 'verified', creeLe: f.created_at ?? null }
}

/** La session telle que la porte la lit : son jeton, et la copie de l'utilisateur qu'elle porte. */
export interface SessionLue { access_token: string; user: { factors?: readonly FacteurDuService[] | null } }

/**
 * Le niveau qu'un jeton porte. Comme auth-js : un jeton sans `aal` — le service n'en émet pas — se lit nul, et la porte le
 * traite comme `aal1`. Un jeton illisible se lit nul aussi : devant un facteur vérifié, il demande le code (le côté fermé).
 */
export function niveauDuJeton(jeton: string): Niveau | null {
  const parties = jeton.split('.')
  if (parties.length !== 3) return null
  try {
    const base64 = parties[1].replace(/-/g, '+').replace(/_/g, '/')
    const binaire = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))
    const charge: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(binaire, (c) => c.charCodeAt(0))))
    if (!charge || typeof charge !== 'object' || Array.isArray(charge)) return null
    const aal = (charge as { aal?: unknown }).aal
    return aal === 'aal1' || aal === 'aal2' ? aal : null
  } catch {
    return null
  }
}

export function facteursDeLaSession(session: SessionLue): Facteur[] {
  return (session.user.factors ?? []).map(facteurDe)
}

/** Le calcul de `getAuthenticatorAssuranceLevel()` sans argument (auth-js), sur la session que l'application tient. */
export function niveauxDeLaSession(session: SessionLue): Niveaux {
  const actuel = niveauDuJeton(session.access_token)
  const verifies = facteursDeLaSession(session).filter((f) => f.verifie).length
  return { actuel, suivant: verifies > 0 ? 'aal2' : actuel }
}

/**
 * L'état d'un compte :
 * - `sans-facteur` : rien à demander, l'application s'ouvre ; « Sécurité du compte » propose d'inscrire un appareil ;
 * - `code-a-donner` : un facteur vérifié, et cette session n'a pas encore donné son code — AUCUN écran de l'application ;
 * - `verifie` : la session a donné son code ;
 * - `jeton-a-rafraichir` : le jeton ou la copie de l'utilisateur gardée dans la session ne disent plus ce que le service
 *   sait (un facteur retiré, ou vérifié ailleurs) ; l'application reste ouverte, et l'écran propose d'actualiser la session.
 * `facteurs` : la liste lue au service (`listFactors`), ou celle de la session ; nulle, les seuls niveaux décident.
 */
export type EtatDuCompte = 'sans-facteur' | 'code-a-donner' | 'verifie' | 'jeton-a-rafraichir'

export function etatDuCompte(niveaux: Niveaux, facteurs: readonly Facteur[] | null): EtatDuCompte {
  const { actuel, suivant } = niveaux
  if (facteurs === null) {
    if (suivant === 'aal2' && actuel !== 'aal2') return 'code-a-donner'
    return actuel === 'aal2' ? 'verifie' : 'sans-facteur'
  }
  const verifies = facteurs.filter((f) => f.verifie).length
  if (verifies === 0) return actuel === 'aal2' || suivant === 'aal2' ? 'jeton-a-rafraichir' : 'sans-facteur'
  if (actuel === 'aal2') return 'verifie'
  return suivant === 'aal2' ? 'code-a-donner' : 'jeton-a-rafraichir'
}

export function etatDeLaSession(session: SessionLue): EtatDuCompte {
  return etatDuCompte(niveauxDeLaSession(session), facteursDeLaSession(session))
}

/** Ce que la porte de l'application fait d'un état : seul le code à donner la ferme. */
export function porteDeLApplication(etat: EtatDuCompte): 'ouverte' | 'code' {
  return etat === 'code-a-donner' ? 'code' : 'ouverte'
}

// ── La saisie ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Le code tel qu'il part : sans ses espaces (les applications l'affichent souvent en deux groupes de trois). */
export function codeSaisi(saisie: string): string {
  return saisie.replace(/\s/g, '')
}

/** Le refus d'un code, dit avant le clic, sur la saisie telle qu'elle part ; nul pour six chiffres. */
export function refusDuCode(saisie: string): string | null {
  return /^[0-9]{6}$/.test(codeSaisi(saisie)) ? null : 'Le code compte six chiffres, sans lettre ni signe.'
}

/** Le nom proposé pour un appareil : « Téléphone », puis « Appareil 2 », « Appareil 3 »… — un nom qu'aucun ne porte. */
export function nomPropose(facteurs: readonly Facteur[]): string {
  const pris = new Set(facteurs.map((f) => f.nom))
  if (!pris.has('Téléphone')) return 'Téléphone'
  for (let n = 2; ; n++) if (!pris.has(`Appareil ${n}`)) return `Appareil ${n}`
}

/** La phrase du registre : vouvoyée, tutoyée, ou neutre (à l'infinitif). */
function dire(registre: Registre, vous: string, tu: string, neutre: string): string {
  return registre === 'vous' ? vous : registre === 'tu' ? tu : neutre
}

/** Le refus d'un nom : vide, ou déjà porté (le service refuse deux facteurs du même nom). */
export function refusDuNom(nom: string, facteurs: readonly Facteur[], registre: Registre): string | null {
  const net = nom.trim()
  if (net === '') return dire(registre, 'Donnez un nom à cet appareil.', 'Donne un nom à cet appareil.', 'Donner un nom à cet appareil.')
  const porteur = facteurs.find((f) => f.nom === net)
  // Un appareil NON CONFIRMÉ qui porte déjà le nom est une inscription inachevée (une réponse perdue à l'inscription, une
  // page quittée avant le code) : sa clé n'est plus montrée à personne, elle ne s'achève pas, elle se retire. Le dire ici — et
  // non « porte déjà ce nom » — dit quoi faire de la ligne qui bloque.
  if (porteur !== undefined && !porteur.verifie) {
    return dire(registre,
      'Une inscription inachevée porte déjà ce nom : retirez-la dans la liste des appareils, ou choisissez un autre nom.',
      'Une inscription inachevée porte déjà ce nom : retire-la dans la liste des appareils, ou choisis un autre nom.',
      'Une inscription inachevée porte déjà ce nom : la retirer dans la liste des appareils, ou choisir un autre nom.')
  }
  if (porteur !== undefined) {
    return dire(registre, 'Un appareil porte déjà ce nom : choisissez-en un autre.', 'Un appareil porte déjà ce nom : choisis-en un autre.',
      'Un appareil porte déjà ce nom : en choisir un autre.')
  }
  return null
}

/** La clé à recopier, par groupes de quatre : lisible, et aucun morceau ne se coupe en fin de ligne. */
export function secretEnGroupes(secret: string): string {
  return (secret.match(/.{1,4}/g) ?? []).join(' ')
}

// ── Les mots ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface MotsDuSecondFacteur {
  invitationCode: string
  invitationCodeRecuperation: string
  aucunAppareilPourLeCode: string
  codePerdu: string
  introduction: string
  aucunAppareil: string
  conseilSecondAppareil: string
  avantConfirmation: string
  scanner: string
  confirme: string
  jetonARafraichir: string
  copieImpossible: string
  /** Le lien qui ouvre l'adresse `otpauth://` dans l'application d'authentification du même téléphone. */
  ouvrirDansLApplication: string
  confirmationRetrait: (nom: string, dernierVerifie: boolean) => string
}

export const MOTS: Readonly<Record<Registre, MotsDuSecondFacteur>> = {
  vous: {
    invitationCode: 'Ce compte est protégé par un second facteur : saisissez le code à six chiffres qu’affiche votre application d’authentification.',
    invitationCodeRecuperation: 'Avant de choisir un nouveau mot de passe, saisissez le code à six chiffres qu’affiche votre application d’authentification.',
    aucunAppareilPourLeCode: 'Ce compte demande un second facteur, mais aucune application d’authentification n’y est inscrite : déconnectez-vous et prévenez l’administrateur de l’application.',
    codePerdu: 'Plus d’accès à votre application ? Aucun code de secours n’existe : seul l’administrateur de l’application peut retirer le second facteur de ce compte.',
    introduction: 'Un second facteur demande, à chaque connexion, le code à six chiffres d’une application d’authentification (Google Authenticator, Microsoft Authenticator, 1Password…), en plus du mot de passe. Il reste facultatif pour l’instant.',
    aucunAppareil: 'Aucun appareil n’est inscrit : ce compte se connecte avec son seul mot de passe.',
    conseilSecondAppareil: 'Aucun code de secours n’est fourni : inscrivez un second appareil (un autre téléphone, une tablette) pour garder l’accès si le premier se perd.',
    avantConfirmation: 'Confirmer cet appareil ferme les autres sessions de ce compte (sur d’autres navigateurs ou appareils) ; chaque connexion demandera ensuite un code.',
    scanner: 'Scannez ce code QR avec votre application d’authentification, ou saisissez-y la clé ci-dessous ; puis donnez le code à six chiffres qu’elle affiche.',
    confirme: 'Appareil confirmé : la prochaine connexion demandera son code.',
    jetonARafraichir: 'La session ne reflète pas encore le dernier changement des appareils de ce compte : actualisez-la avant tout autre geste.',
    copieImpossible: 'La copie a échoué : recopiez la clé à la main.',
    ouvrirDansLApplication: 'Ouvrir dans votre application d’authentification',
    confirmationRetrait: (nom, dernier) => `Retirer « ${nom} » ? Ses codes ne seront plus acceptés.`
      + (dernier ? ' C’est le dernier appareil confirmé : ce compte se connectera de nouveau avec son seul mot de passe.' : ''),
  },
  tu: {
    invitationCode: 'Ton compte est protégé par la double vérification : saisis le code à six chiffres qu’affiche ton application d’authentification.',
    invitationCodeRecuperation: 'Avant de choisir un nouveau mot de passe, saisis le code à six chiffres qu’affiche ton application d’authentification.',
    aucunAppareilPourLeCode: 'Ton compte demande la double vérification, mais aucune application d’authentification n’y est inscrite : déconnecte-toi et préviens ton cabinet.',
    codePerdu: 'Plus d’accès à ton application ? Aucun code de secours n’existe : demande à ton cabinet de faire retirer ta double vérification.',
    introduction: 'La double vérification demande, à chaque connexion, le code à six chiffres d’une application d’authentification (Google Authenticator, Microsoft Authenticator, 1Password…), en plus de ton mot de passe. Elle reste facultative pour l’instant.',
    aucunAppareil: 'Aucun appareil n’est inscrit : ton compte se connecte avec ton seul mot de passe.',
    conseilSecondAppareil: 'Aucun code de secours n’est fourni : inscris un second appareil (un autre téléphone, une tablette) pour garder l’accès si le premier se perd.',
    avantConfirmation: 'Confirmer cet appareil ferme les autres sessions de ton compte (sur d’autres navigateurs ou appareils) ; chaque connexion demandera ensuite un code.',
    scanner: 'Scanne ce code QR avec ton application d’authentification, ou saisis-y la clé ci-dessous ; puis donne le code à six chiffres qu’elle affiche.',
    confirme: 'Appareil confirmé : ta prochaine connexion demandera son code.',
    jetonARafraichir: 'Ta session ne reflète pas encore le dernier changement de tes appareils : actualise-la avant tout autre geste.',
    copieImpossible: 'La copie a échoué : recopie la clé à la main.',
    ouvrirDansLApplication: 'Ouvrir dans ton application d’authentification',
    confirmationRetrait: (nom, dernier) => `Retirer « ${nom} » ? Ses codes ne seront plus acceptés.`
      + (dernier ? ' C’est le dernier appareil confirmé : ton compte se connectera de nouveau avec ton seul mot de passe.' : ''),
  },
  neutre: {
    invitationCode: 'Ce compte est protégé par un second facteur : saisir le code à six chiffres qu’affiche l’application d’authentification.',
    invitationCodeRecuperation: 'Avant de choisir un nouveau mot de passe, saisir le code à six chiffres qu’affiche l’application d’authentification.',
    aucunAppareilPourLeCode: 'Ce compte demande un second facteur, mais aucune application d’authentification n’y est inscrite : se déconnecter et prévenir le cabinet ou l’administrateur de l’application.',
    codePerdu: 'Plus d’accès à l’application d’authentification ? Aucun code de secours n’existe : seul le cabinet, ou l’administrateur de l’application, peut faire retirer le second facteur de ce compte.',
    introduction: 'Un second facteur demande, à chaque connexion, le code à six chiffres d’une application d’authentification (Google Authenticator, Microsoft Authenticator, 1Password…), en plus du mot de passe. Il reste facultatif pour l’instant.',
    aucunAppareil: 'Aucun appareil n’est inscrit : ce compte se connecte avec son seul mot de passe.',
    conseilSecondAppareil: 'Aucun code de secours n’est fourni : inscrire un second appareil (un autre téléphone, une tablette) pour garder l’accès si le premier se perd.',
    avantConfirmation: 'Confirmer cet appareil ferme les autres sessions de ce compte (sur d’autres navigateurs ou appareils) ; chaque connexion demandera ensuite un code.',
    scanner: 'Scanner ce code QR avec l’application d’authentification, ou saisir la clé ci-dessous ; puis donner le code à six chiffres qu’elle affiche.',
    confirme: 'Appareil confirmé : la prochaine connexion demandera son code.',
    jetonARafraichir: 'La session ne reflète pas encore le dernier changement des appareils de ce compte : l’actualiser avant tout autre geste.',
    copieImpossible: 'La copie a échoué : recopier la clé à la main.',
    ouvrirDansLApplication: 'Ouvrir dans l’application d’authentification',
    confirmationRetrait: (nom, dernier) => `Retirer « ${nom} » ? Ses codes ne seront plus acceptés.`
      + (dernier ? ' C’est le dernier appareil confirmé : ce compte se connectera de nouveau avec son seul mot de passe.' : ''),
  },
}

// ── Un geste dont la réponse s'est perdue ───────────────────────────────────────────────────────────────────────────────
// UNE RÉPONSE PERDUE N'EST PAS UN ÉCHEC (relecture adverse de « Sécurité du compte », 13/12/2026). Une requête que le navigateur n'a
// pas pu mener (statut 0, « Failed to fetch ») disait « le service n'a pas répondu : réessayez » : or l'inscription, la
// confirmation ou le retrait ont pu aboutir sans que la réponse revienne, et recommencer à l'aveugle laisse une inscription
// inachevée qui bloque le nom, ou retire un appareil qui l'est déjà. La liste des appareils, relue en entier, TRANCHE : le
// constat se tire d'elle seule, jamais d'une supposition — et l'écran n'en tire aucune règle de sécurité, seulement ce qu'il dit.
export type GesteCoupe = 'inscription' | 'confirmation' | 'retrait'
/** Ce que la liste relue dit du geste : fait, pas fait, l'appareil a disparu (confirmation), ou rien (relecture manquée). */
export type Constat = 'fait' | 'pas-fait' | 'absent' | 'inconnu'

/** Une erreur du service qui n'a rien rendu : la requête n'a pas abouti à une réponse (le geste est peut-être fait). */
export function estUneReponseDuServicePerdue(erreur: unknown): boolean {
  const e = erreur && typeof erreur === 'object' ? erreur as { name?: unknown; status?: unknown; message?: unknown } : {}
  if (e.name === 'AuthRetryableFetchError' && e.status === 0) return true
  // Une passerelle en amont (502 à 530) a répondu à la place du service : la demande a pu aboutir (COUP-Q1 (A)), la liste tranche.
  if (estUneErreurDePasserelle(erreur)) return true
  const texte = typeof erreur === 'string' ? erreur : typeof e.message === 'string' ? e.message : ''
  return MESSAGES_D_UNE_COUPURE.test(texte)
}

/**
 * Ce que la liste relue dit d'un geste coupé. `cible` : le nom (inscription) ou l'identifiant (confirmation, retrait) de l'appareil.
 * Une liste qui n'a pas pu être relue (`null`) ne tranche rien.
 */
export function constatDApresLaRelecture(geste: GesteCoupe, relus: readonly Facteur[] | null, cible: { id: string; nom: string }): Constat {
  if (relus === null) return 'inconnu'
  if (geste === 'inscription') {
    const porteur = relus.find((f) => f.nom === cible.nom.trim())
    if (porteur === undefined) return 'pas-fait'
    return porteur.verifie ? 'inconnu' : 'fait'
  }
  const trouve = relus.find((f) => f.id === cible.id)
  if (geste === 'retrait') return trouve === undefined ? 'fait' : 'pas-fait'
  if (trouve === undefined) return 'absent'
  return trouve.verifie ? 'fait' : 'pas-fait'
}

/** La phrase d'un geste dont la réponse s'est perdue, selon ce que la liste relue en dit. */
export function gesteCoupeDit(geste: GesteCoupe, constat: Constat, nom: string, registre: Registre): string {
  const tete = CONNEXION_COUPEE_EN_TETE
  if (geste === 'inscription') {
    if (constat === 'fait') {
      return dire(registre,
        `${tete} avant la réponse : l’appareil « ${nom} » est inscrit, mais sa clé ne vous est pas parvenue. Retirez cette inscription inachevée dans la liste, puis ajoutez de nouveau l’appareil.`,
        `${tete} avant la réponse : l’appareil « ${nom} » est inscrit, mais sa clé ne t’est pas parvenue. Retire cette inscription inachevée dans la liste, puis ajoute de nouveau l’appareil.`,
        `${tete} avant la réponse : l’appareil « ${nom} » est inscrit, mais sa clé n’est pas parvenue. Retirer cette inscription inachevée dans la liste, puis ajouter de nouveau l’appareil.`)
    }
    if (constat === 'pas-fait') {
      return dire(registre,
        `${tete} avant la réponse, et la liste ne montre aucun appareil « ${nom} » : vous pouvez ajouter l’appareil de nouveau.`,
        `${tete} avant la réponse, et la liste ne montre aucun appareil « ${nom} » : tu peux ajouter l’appareil de nouveau.`,
        `${tete} avant la réponse, et la liste ne montre aucun appareil « ${nom} » : l’appareil peut être ajouté de nouveau.`)
    }
    return dire(registre,
      `${tete} avant la réponse : l’appareil « ${nom} » est peut-être inscrit. Regardez la liste des appareils une fois le réseau revenu, avant de recommencer.`,
      `${tete} avant la réponse : l’appareil « ${nom} » est peut-être inscrit. Regarde la liste des appareils une fois le réseau revenu, avant de recommencer.`,
      `${tete} avant la réponse : l’appareil « ${nom} » est peut-être inscrit. Regarder la liste des appareils une fois le réseau revenu, avant de recommencer.`)
  }
  if (geste === 'confirmation') {
    if (constat === 'pas-fait') {
      return dire(registre,
        `${tete} avant la réponse, et l’appareil « ${nom} » n’apparaît pas confirmé : saisissez de nouveau le code que l’application affiche maintenant.`,
        `${tete} avant la réponse, et l’appareil « ${nom} » n’apparaît pas confirmé : saisis de nouveau le code que l’application affiche maintenant.`,
        `${tete} avant la réponse, et l’appareil « ${nom} » n’apparaît pas confirmé : saisir de nouveau le code que l’application affiche maintenant.`)
    }
    if (constat === 'absent') {
      return dire(registre,
        `${tete} avant la réponse, et l’appareil « ${nom} » n’est plus inscrit : ajoutez-le de nouveau.`,
        `${tete} avant la réponse, et l’appareil « ${nom} » n’est plus inscrit : ajoute-le de nouveau.`,
        `${tete} avant la réponse, et l’appareil « ${nom} » n’est plus inscrit : l’ajouter de nouveau.`)
    }
    return dire(registre,
      `${tete} avant la réponse : l’appareil « ${nom} » est peut-être confirmé. Regardez la liste des appareils une fois le réseau revenu ; sinon, saisissez de nouveau le code affiché maintenant.`,
      `${tete} avant la réponse : l’appareil « ${nom} » est peut-être confirmé. Regarde la liste des appareils une fois le réseau revenu ; sinon, saisis de nouveau le code affiché maintenant.`,
      `${tete} avant la réponse : l’appareil « ${nom} » est peut-être confirmé. Regarder la liste des appareils une fois le réseau revenu ; sinon, saisir de nouveau le code affiché maintenant.`)
  }
  if (constat === 'pas-fait') {
    return dire(registre,
      `${tete} avant la réponse, et « ${nom} » figure toujours dans la liste : l’appareil n’est pas retiré, vous pouvez recommencer.`,
      `${tete} avant la réponse, et « ${nom} » figure toujours dans la liste : l’appareil n’est pas retiré, tu peux recommencer.`,
      `${tete} avant la réponse, et « ${nom} » figure toujours dans la liste : l’appareil n’est pas retiré, le geste peut être recommencé.`)
  }
  return dire(registre,
    `${tete} avant la réponse : « ${nom} » est peut-être retiré. Regardez la liste des appareils une fois le réseau revenu, avant de recommencer.`,
    `${tete} avant la réponse : « ${nom} » est peut-être retiré. Regarde la liste des appareils une fois le réseau revenu, avant de recommencer.`,
    `${tete} avant la réponse : « ${nom} » est peut-être retiré. Regarder la liste des appareils une fois le réseau revenu, avant de recommencer.`)
}

/** La phrase d'une inscription dont le facteur a disparu du service (retiré d'un autre onglet, ou effacé par le service), quand un
 *  refus RENDU de la confirmation et la liste relue le disent (securite-du-compte#1, relecture du 01/01/2027) : l'inscription se
 *  ferme, et l'appareil s'ajoute de nouveau. */
export function inscriptionDisparueDit(nom: string, registre: Registre): string {
  return dire(registre,
    `L’appareil « ${nom} » n’est plus inscrit : ajoutez-le de nouveau.`,
    `L’appareil « ${nom} » n’est plus inscrit : ajoute-le de nouveau.`,
    `L’appareil « ${nom} » n’est plus inscrit : l’ajouter de nouveau.`)
}

// ── Les refus du service ─────────────────────────────────────────────────────────────────────────────────────────────
export type Etape = 'lecture' | 'inscription' | 'verification' | 'retrait' | 'actualisation'

const ECHEC: Readonly<Record<Etape, string>> = {
  lecture: 'La sécurité du compte n’a pas pu être lue',
  inscription: 'L’appareil n’a pas pu être ajouté',
  verification: 'Le code n’a pas pu être vérifié',
  retrait: 'L’appareil n’a pas pu être retiré',
  actualisation: 'La session n’a pas pu être actualisée',
}

/**
 * Le refus du service, lu à son CODE (les codes d'erreur d'auth-js, lib/error-codes.ts), jamais à son seul statut ; un
 * refus inconnu se dit avec son message, par `messageErreur` — jamais une erreur nue.
 */
export function messageDuService(etape: Etape, erreur: unknown, registre: Registre): string {
  const e = erreur && typeof erreur === 'object' ? erreur as { code?: unknown; status?: unknown; name?: unknown } : {}
  const code = typeof e.code === 'string' ? e.code : null
  const statut = typeof e.status === 'number' ? e.status : null
  if (code === 'mfa_verification_failed') {
    return dire(registre, 'Ce code n’est pas le bon, ou il a expiré : saisissez celui que l’application affiche maintenant.',
      'Ce code n’est pas le bon, ou il a expiré : saisis celui que l’application affiche maintenant.',
      'Ce code n’est pas le bon, ou il a expiré : saisir celui que l’application affiche maintenant.')
  }
  if (code === 'mfa_challenge_expired') {
    return dire(registre, 'Le délai de vérification est passé : saisissez le code affiché maintenant.', 'Le délai de vérification est passé : saisis le code affiché maintenant.',
      'Le délai de vérification est passé : saisir le code affiché maintenant.')
  }
  if (code === 'insufficient_aal') {
    return dire(registre, 'Le service demande d’abord le code de cette session : déconnectez-vous, reconnectez-vous en donnant votre code, puis recommencez.',
      'Le service demande d’abord le code de cette session : déconnecte-toi, reconnecte-toi en donnant ton code, puis recommence.',
      'Le service demande d’abord le code de cette session : se déconnecter, se reconnecter en donnant le code, puis recommencer.')
  }
  if (code === 'mfa_factor_name_conflict') {
    return dire(registre, 'Un appareil porte déjà ce nom : choisissez-en un autre.', 'Un appareil porte déjà ce nom : choisis-en un autre.',
      'Un appareil porte déjà ce nom : en choisir un autre.')
  }
  if (code === 'too_many_enrolled_mfa_factors') {
    return dire(registre, 'Le nombre maximal d’appareils est atteint : retirez-en un avant d’en ajouter un autre.',
      'Le nombre maximal d’appareils est atteint : retires-en un avant d’en ajouter un autre.',
      'Le nombre maximal d’appareils est atteint : en retirer un avant d’en ajouter un autre.')
  }
  if (code === 'mfa_factor_not_found') return 'Cet appareil n’est plus inscrit.'
  if (code === 'mfa_totp_enroll_not_enabled' || code === 'mfa_totp_verify_not_enabled') {
    return 'Le service n’accepte pas les applications d’authentification en ce moment.'
  }
  if (code === 'mfa_ip_address_mismatch') {
    return dire(registre, 'La vérification doit se faire depuis la connexion qui l’a commencée : recommencez.',
      'La vérification doit se faire depuis la connexion qui l’a commencée : recommence.',
      'La vérification doit se faire depuis la connexion qui l’a commencée : recommencer.')
  }
  if (statut === 429 || code === 'over_request_rate_limit' || code === 'mfa_verification_rejected') {
    return dire(registre, 'Trop de tentatives en peu de temps : attendez quelques minutes, puis réessayez.',
      'Trop de tentatives en peu de temps : attends quelques minutes, puis réessaie.',
      'Trop de tentatives en peu de temps : attendre quelques minutes, puis réessayer.')
  }
  // auth-js fait de `session_not_found` une `AuthSessionMissingError` (lib/fetch.js, handleError).
  if (e.name === 'AuthSessionMissingError' || code === 'session_not_found' || code === 'session_expired') {
    return dire(registre, 'La session a pris fin : reconnectez-vous.', 'La session a pris fin : reconnecte-toi.', 'La session a pris fin : se reconnecter.')
  }
  // Une requête sans réponse : auth-js en fait une `AuthRetryableFetchError` de statut 0.
  if (e.name === 'AuthRetryableFetchError' && statut === 0) {
    return dire(registre, 'Le service de connexion n’a pas répondu : vérifiez la connexion à Internet, puis réessayez.',
      'Le service de connexion n’a pas répondu : vérifie la connexion à Internet, puis réessaie.',
      'Le service de connexion n’a pas répondu : vérifier la connexion à Internet, puis réessayer.')
  }
  // Une panne du service lui-même (une passerelle en amont : 502 à 530) : « Bad Gateway » ne se recopie pas. Le 500 garde son message,
  // qui dit parfois un réglage à lire (un SMTP mal réglé) ; la même règle que `lib/recuperationMotDePasse.ts`.
  if (e.name === 'AuthRetryableFetchError' && statut !== null && statut >= 502 && statut <= 530) {
    return dire(registre, 'Le service de connexion est momentanément indisponible. Réessayez dans un instant.',
      'Le service de connexion est momentanément indisponible. Réessaie dans un instant.',
      'Le service de connexion est momentanément indisponible. Réessayer dans un instant.')
  }
  return `${ECHEC[etape]} : ${messageErreur(erreur, dire(registre, 'erreur inattendue. Réessayez dans quelques minutes.',
    'erreur inattendue. Réessaie ; si cela dure, préviens ton cabinet.', 'erreur inattendue. Réessayer ; si cela dure, prévenir le cabinet.'))}`
}
