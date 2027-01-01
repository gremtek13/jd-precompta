import { createHmac, timingSafeEqual } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { format } from 'node:util'
import { AuthApiError, AuthWeakPasswordError } from '@supabase/supabase-js'
import ts from 'typescript'
import { predicatEq, predicatIn, predicatIs, predicatNot, predicatOr, type Ligne, type Predicat } from './filtresPostgrest'
import { REGLE_D_UN_PROJET_NEUF, jugementDuService, type RegleDuService } from './regleDuService'
import { ROLES_DE_LA_BASE } from './rolesDeLaBase'
import { clesPrimairesDuSchema, fichiersDuSchema, fichiersPrepares, relationsDuSchema, type RelationDuSchema } from './schema'

// LES EDGE FUNCTIONS APPELÉES EN HTTP, DANS LA SUITE — DEPUIS LEUR VRAIE SOURCE, SANS RÉSEAU, SANS SECRET, SANS APPEL
// FACTURÉ (ligne 23 de la feuille de route).
//
// Jusqu'ici une Edge Function était gardée par des BLOCS — extraits de sa source, transpilés, exécutés — et par des
// scanners qui lisent son TEXTE. Ce que rien ne faisait, c'est l'APPELER : avec une session ou sans, avec un compte
// rattaché à rien, un client, un membre d'équipe qui n'est pas assigné au dossier, un corps illisible. L'ordre « contrôle
// de l'appelant, puis dépense » se lisait sur la source par des positions de chaînes, et chaque déploiement se vérifiait
// à la main. Les appeler une fois déployées demanderait des secrets et des appels facturés, depuis une CI qui n'a ni
// l'un ni l'autre. Ce harnais lève l'obstacle sans le payer.
//
// LA FORME, ET POURQUOI CELLE-CI :
//   - la source ENTIÈRE de `supabase/functions/<fonction>/index.ts` est transpilée par le compilateur du projet
//     (`ts.transpileModule`, en CommonJS) puis exécutée par `new Function` — l'idiome des gardes de copie, appliqué au
//     fichier au lieu d'un bloc. Rien n'est écrit sur disque et aucun chargeur de modules n'intervient : une source
//     MUTÉE se charge comme la vraie, en mémoire, sans que le fichier servi pendant la suite change d'un octet ;
//   - ses imports (`npm:`, `jsr:`) se résolvent vers des FAUX déclarés ici, et un import que le harnais ne connaît pas
//     LÈVE : une version de SDK changée, un module ajouté se voient au premier chargement ;
//   - `Deno` est un faux à deux portes : `Deno.serve` CAPTURE le gestionnaire, `Deno.env.get` rend un environnement
//     d'essai dont les clés sont FABRIQUÉES (`sb_publishable_…`, `sb_secret_…` trop courts pour passer pour de vraies,
//     voir `clesSupabase.test.ts`) ;
//   - `fetch`, `console`, `Date` et `setTimeout` lui sont passés en paramètres : la fonction ne voit QUE le réseau que le
//     test déclare (un hôte inconnu lève, et la tentative se compte), ses journaux se relisent, et son horloge se décale
//     sans toucher à celle de la suite ;
//   - le MONDE qu'elle rencontre — la base, dont les filtres s'APPLIQUENT et dont les clés (primaires, étrangères) sont
//     lues dans le schéma exporté ; la RLS des lectures faites avec le jeton de l'appelant ; le service
//     d'authentification, qui dit qui est la session ; la passerelle et son `verify_jwt`, lu dans `config.toml` ; le
//     stockage, AWS, Bedrock, Resend — est un objet du test, qui JOURNALISE tout ce qu'on lui demande. Un contrat se juge
//     sur ce journal : « aucune dépense avant le contrôle » est un journal sans dépense, pas une relecture de l'ordre
//     des lignes.
// Le gestionnaire capturé reçoit de vraies `Request` et rend de vraies `Response`.
//
// CE QUE CE HARNAIS NE PROUVE PAS, annoncé plutôt que laissé croire : que les faux se comportent comme les vrais
// services. Chaque faux reproduit ce que la documentation publique du service décrit — la signature d'un webhook Svix,
// l'en-tête porteur que lit le service d'authentification, la ligne unique de PostgREST (PGRST116) — et lève sur toute
// forme qu'il ne modélise pas, plutôt que de répondre au hasard. Un premier appel réel reste la seule preuve qu'une
// plateforme répond comme on le croit.

// ── LES SOURCES ET LEUR CONFIGURATION ────────────────────────────────────────────────────────────────────────────────

export const RACINE_FONCTIONS = new URL('../../supabase/functions/', import.meta.url)
const CONFIG = new URL('../../supabase/config.toml', import.meta.url)

/** Toutes les fonctions du dépôt : chaque dossier de `supabase/functions/`. Le garde part d'ici, jamais d'une liste. */
export function slugsDesFonctions(): string[] {
  return readdirSync(RACINE_FONCTIONS, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
}

/** La source servie d'une fonction. Un dossier sans `index.ts` lève : la plateforme ne saurait pas quoi déployer. */
export function sourceDe(slug: string): string {
  return readFileSync(new URL(`${slug}/index.ts`, RACINE_FONCTIONS), 'utf8')
}

/**
 * Une copie MUTÉE d'une source, en mémoire : chaque remplacement se pose UNE fois, et une ancre absente ou ambiguë
 * lève — une mutation qui ne s'applique pas ne prouve rien. Le fichier servi pendant la suite ne change jamais.
 */
export function muter(source: string, remplacements: readonly (readonly [string, string])[]): string {
  let mutee = source
  for (const [avant, apres] of remplacements) {
    const n = mutee.split(avant).length - 1
    if (n !== 1) throw new Error(`ancre trouvée ${n} fois : ${avant.slice(0, 80)}`)
    mutee = mutee.replace(avant, () => apres)
  }
  return mutee
}

/** La constante des fonctions qui lisent l'acompte d'un devis (P5b4a, P5b4c), telle qu'elle est servie : levée. */
export const ACOMPTES_LEVES = 'const ACOMPTES_EN_BASE = true'
/** La même, baissée : la source d'avant la migration `acomptes_des_devis`. */
export const ACOMPTES_BAISSES = 'const ACOMPTES_EN_BASE = false'

/**
 * La source d'une fonction telle qu'elle se servait avant la migration `acomptes_des_devis` : `ACOMPTES_EN_BASE` baissée,
 * en mémoire, rien d'autre de changé — son état d'avant reste éprouvé tant que son code existe. La réécriture remplace
 * EXACTEMENT une occurrence de la constante levée — absente, ou posée deux fois, elle lève (`muter`) : un scénario
 * « constante baissée » joué sur une source qui ne la porte pas ne prouverait rien. Le fichier servi ne change pas.
 */
export function acomptesBaisses(source: string): string {
  return muter(source, [[ACOMPTES_LEVES, ACOMPTES_BAISSES]])
}

/** La constante de plateforme-agreee qui lit l'auteur d'une connexion (B4RS-Q1), baissée : la source d'avant sa migration. */
export const AUTEUR_DES_CONNEXIONS_BAISSE = 'const AUTEUR_DES_CONNEXIONS_EN_BASE = false'
/** La même, levée, telle qu'elle est servie depuis la migration `auteur_des_connexions_plateformes` (en production le 15/11/2026). */
export const AUTEUR_DES_CONNEXIONS_LEVE = 'const AUTEUR_DES_CONNEXIONS_EN_BASE = true'

/**
 * La source de plateforme-agreee telle qu'elle se servait AVANT la migration `auteur_des_connexions_plateformes` : la
 * constante baissée, en mémoire, rien d'autre de changé — son état d'avant reste éprouvé tant que son code existe. Une
 * occurrence exactement de la constante levée, sinon `muter` lève.
 */
export function auteurDesConnexionsBaissee(source: string): string {
  return muter(source, [[AUTEUR_DES_CONNEXIONS_LEVE, AUTEUR_DES_CONNEXIONS_BAISSE]])
}

/** La constante de create-client-access qui atteste l'ouverture d'un accès (P1TQ2-Q1), baissée : la source d'avant sa migration. */
export const OUVERTURES_ATTESTEES_BAISSEES = 'const OUVERTURES_ATTESTEES_EN_BASE = false'
/** La même, levée, telle qu'elle est servie depuis la migration `auteur_des_ouvertures_d_acces` (en production le 16/11/2026). */
export const OUVERTURES_ATTESTEES_LEVEES = 'const OUVERTURES_ATTESTEES_EN_BASE = true'

/**
 * La source de create-client-access telle qu'elle se servait AVANT la migration `auteur_des_ouvertures_d_acces` : la constante
 * baissée, en mémoire, rien d'autre de changé — son état d'avant reste éprouvé tant que son code existe. Une occurrence
 * exactement de la constante levée, sinon `muter` lève.
 */
export function ouverturesAttesteesBaissees(source: string): string {
  return muter(source, [[OUVERTURES_ATTESTEES_LEVEES, OUVERTURES_ATTESTEES_BAISSEES]])
}

/** La constante de send-email qui admet la relance d'une facture (étape C5), baissée : la source d'avant sa migration. */
export const RELANCES_BAISSEES = 'const RELANCES_EN_BASE = false'
/** La même, levée, telle qu'elle est servie depuis la migration `relances_des_factures` (en production le 07/11/2026). */
export const RELANCES_LEVEES = 'const RELANCES_EN_BASE = true'

/**
 * La source de send-email telle qu'elle se servait AVANT la migration `relances_des_factures` : `RELANCES_EN_BASE` baissée,
 * en mémoire, rien d'autre de changé — son état d'avant reste éprouvé tant que son code existe. Une occurrence exactement
 * de la constante levée, sinon `muter` lève.
 */
export function relancesBaissees(source: string): string {
  return muter(source, [[RELANCES_LEVEES, RELANCES_BAISSEES]])
}

/** La constante de send-email qui admet la relance d'une demande (étape B3b), baissée : la source d'avant sa migration. */
export const RELANCES_DE_DEMANDES_BAISSEES = 'const RELANCES_DE_DEMANDES_EN_BASE = false'
/** La même, levée, telle qu'elle est servie depuis la migration `relance_des_demandes_par_email` (en production le 04/12/2026). */
export const RELANCES_DE_DEMANDES_LEVEES = 'const RELANCES_DE_DEMANDES_EN_BASE = true'

/**
 * La source de send-email telle qu'elle se servait AVANT la migration `relance_des_demandes_par_email` : la constante
 * baissée, en mémoire, rien d'autre de changé — son état d'avant reste éprouvé tant que son code existe. Une occurrence
 * exactement de la constante levée, sinon `muter` lève.
 */
export function relancesDeDemandesBaissees(source: string): string {
  return muter(source, [[RELANCES_DE_DEMANDES_LEVEES, RELANCES_DE_DEMANDES_BAISSEES]])
}

/**
 * La constante de send-email qui relit la case « Dossier » de l'accès relancé (B6C-Q3 (A)), telle qu'elle est servie depuis le
 * 06/12/2026 : levée, `case_dossier_de_l_acces` (B6a) étant en base (296) et la fonction redéployée avant B6c.
 */
export const CASE_DOSSIER_LEVEE = 'const CASE_DOSSIER_EN_BASE = true'
/** La même, baissée : l'état d'avant B6a, gardé éprouvé tant que son code existe. */
export const CASE_DOSSIER_BAISSEE = 'const CASE_DOSSIER_EN_BASE = false'

/** La source de send-email telle qu'elle se servait avant B6a : la constante baissée, en mémoire, rien d'autre de changé. */
export function caseDossierBaissee(source: string): string {
  return muter(source, [[CASE_DOSSIER_LEVEE, CASE_DOSSIER_BAISSEE]])
}

/** La constante de agent-comptable qui tient la consommation de l'assistant (ASSIST-Q1), baissée : la source d'avant sa migration. */
export const CONSOMMATION_TENUE_BAISSEE = 'const CONSOMMATION_TENUE_PAR_LA_FONCTION = false'
/** La même, levée, telle qu'elle est servie depuis la migration `consommations_de_l_assistant` (en production le 29/11/2026). */
export const CONSOMMATION_TENUE_LEVEE = 'const CONSOMMATION_TENUE_PAR_LA_FONCTION = true'

/**
 * La source de agent-comptable telle qu'elle se servait AVANT la migration `consommations_de_l_assistant` : la constante
 * baissée, en mémoire, rien d'autre de changé — son état d'avant reste éprouvé tant que son code existe. Une occurrence
 * exactement de la constante levée, sinon `muter` lève.
 */
export function consommationTenueBaissee(source: string): string {
  return muter(source, [[CONSOMMATION_TENUE_LEVEE, CONSOMMATION_TENUE_BAISSEE]])
}

/** La constante d'extract-piece qui compte les lectures directes (EDGE-Q1), baissée : la source d'avant sa migration. */
export const LECTURES_DIRECTES_BAISSEES = 'const PLAFOND_DES_LECTURES_DIRECTES_EN_BASE = false'
/** La même, levée, telle qu'elle est servie depuis la migration `lectures_directes_et_receptions_reservees` (en production le 03/12/2026). */
export const LECTURES_DIRECTES_LEVEES = 'const PLAFOND_DES_LECTURES_DIRECTES_EN_BASE = true'

/** La source d'extract-piece telle qu'elle se servait AVANT la migration : la constante baissée, rien d'autre de changé — son
 *  état d'avant reste éprouvé tant que son code existe. Une occurrence exactement de la constante levée, sinon `muter` lève. */
export function lecturesDirectesBaissees(source: string): string {
  return muter(source, [[LECTURES_DIRECTES_LEVEES, LECTURES_DIRECTES_BAISSEES]])
}

/** La constante de receive-email qui réserve chaque pièce jointe reçue (EDGE-Q2), baissée : la source d'avant sa migration. */
export const RECEPTIONS_RESERVEES_BAISSEES = 'const RECEPTIONS_RESERVEES_EN_BASE = false'
/** La même, levée, telle qu'elle est servie depuis la migration `lectures_directes_et_receptions_reservees` (en production le 03/12/2026). */
export const RECEPTIONS_RESERVEES_LEVEES = 'const RECEPTIONS_RESERVEES_EN_BASE = true'

/** La source de receive-email telle qu'elle se servait AVANT la migration : la constante baissée, rien d'autre de changé. */
export function receptionsReserveesBaissees(source: string): string {
  return muter(source, [[RECEPTIONS_RESERVEES_LEVEES, RECEPTIONS_RESERVEES_BAISSEES]])
}

/** La constante de send-email qui compte chaque envoi au compteur de la base (MAIL-PLAFOND-Q1, MAIL-ISSUE-Q1), baissée : la
 *  source d'avant sa migration, et celle du retour. */
export const ENVOIS_RESERVES_BAISSEES = 'const ENVOIS_RESERVES_EN_BASE = false'
/** La même, levée, telle qu'elle est servie depuis la migration `envois_reserves_et_issue_inconnue` (en production, 321). */
export const ENVOIS_RESERVES_LEVEES = 'const ENVOIS_RESERVES_EN_BASE = true'

/** La source de send-email telle qu'elle se servait AVANT la migration : la constante baissée, rien d'autre de changé — son
 *  état d'avant reste éprouvé tant que son code existe. Une occurrence exactement de la constante levée, sinon `muter` lève. */
export function envoisReservesBaissees(source: string): string {
  return muter(source, [[ENVOIS_RESERVES_LEVEES, ENVOIS_RESERVES_BAISSEES]])
}

/** La constante d'extract-piece et de receive-email qui compte les pages lues à la réception (EXTRACT-PAGES-Q1), baissée : la
 *  source d'avant sa migration, et celle du retour. */
export const PAGES_LUES_BAISSEES = 'const PAGES_LUES_A_LA_RECEPTION_EN_BASE = false'
/** La même, levée, telle qu'elle est servie depuis la migration `pages_lues_a_la_reception` (en production, 322). */
export const PAGES_LUES_LEVEES = 'const PAGES_LUES_A_LA_RECEPTION_EN_BASE = true'

/** La source d'extract-piece ou de receive-email telle qu'elle se servait AVANT la migration : la constante baissée, rien
 *  d'autre de changé. Une occurrence exactement de la constante levée, sinon `muter` lève. */
export function pagesLuesBaissees(source: string): string {
  return muter(source, [[PAGES_LUES_LEVEES, PAGES_LUES_BAISSEES]])
}

/** La constante d'extract-piece qui rend la réservation d'une lecture que Textract refuse d'emblée (PAGES-Q3 (B), la préparée 67),
 *  baissée : la source servie tant que la migration n'est pas en base, et celle de son retour. */
export const PAGES_RENDUES_BAISSEES = 'const PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE = false'
/** La même, levée : la source d'extract-piece une fois la migration rangée dans l'export. */
export const PAGES_RENDUES_LEVEES = 'const PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE = true'

/** La source d'extract-piece telle qu'elle se servira, la préparée 67 en base : la constante levée, rien d'autre de changé. Une
 *  occurrence exactement de la constante baissée, sinon `muter` lève. */
export function pagesRenduesLevees(source: string): string {
  return muter(source, [[PAGES_RENDUES_BAISSEES, PAGES_RENDUES_LEVEES]])
}

/** L'adresse en vigueur des versions des paramètres d'un dossier, au sens de la préparée 66 (une version sans l'état de son adresse
 *  n'est pas proposée : la base d'aujourd'hui, la version courante). */
function adresseEnVigueurDuFaux(monde: Monde, dossierId: string): unknown {
  const versions = (monde.base.parametres_facturation ?? []).filter((p) => p.dossier_id === dossierId)
  let v = versions.find((p) => !versions.some((s) => s.remplace_id === p.id))
  for (let pas = 0; v !== undefined && pas <= versions.length; pas++) {
    if (v.adresse_de_reponse_etat !== 'proposee') return v.adresse_de_reponse ?? null
    const precedente: unknown = v.remplace_id
    v = versions.find((p) => p.id === precedente)
  }
  return null
}

/** La constante de send-email qui lit l'adresse de réponse confirmée (MAIL-REPONSE-Q2 (C), la préparée 66), baissée : la source
 *  servie tant que la migration n'est pas en base, et celle de son retour. */
export const ADRESSE_CONFIRMEE_BAISSEE = 'const ADRESSE_DE_REPONSE_CONFIRMEE_EN_BASE = false'
/** La même, levée : la source de send-email une fois la migration rangée dans l'export. */
export const ADRESSE_CONFIRMEE_LEVEE = 'const ADRESSE_DE_REPONSE_CONFIRMEE_EN_BASE = true'

/** La source de send-email telle qu'elle se servira, la préparée 66 en base : la constante levée, rien d'autre de changé. Une
 *  occurrence exactement de la constante baissée, sinon `muter` lève. */
export function adresseConfirmeeLevee(source: string): string {
  return muter(source, [[ADRESSE_CONFIRMEE_BAISSEE, ADRESSE_CONFIRMEE_LEVEE]])
}

/** La constante de send-email qui lit l'adresse de réponse du dossier (MAIL-REPONSE-Q1), baissée : la source d'avant sa
 *  migration, et celle du retour. */
export const ADRESSE_DE_REPONSE_BAISSEE = 'const ADRESSE_DE_REPONSE_EN_BASE = false'
/** La même, levée, telle qu'elle est servie depuis la migration `adresse_de_reponse` (en production, 323). */
export const ADRESSE_DE_REPONSE_LEVEE = 'const ADRESSE_DE_REPONSE_EN_BASE = true'

/** La source de send-email telle qu'elle se servait AVANT la migration : la constante baissée, rien d'autre de changé — son
 *  état d'avant reste éprouvé tant que son code existe. Une occurrence exactement de la constante levée, sinon `muter` lève. */
export function adresseDeReponseBaissee(source: string): string {
  return muter(source, [[ADRESSE_DE_REPONSE_LEVEE, ADRESSE_DE_REPONSE_BAISSEE]])
}

/**
 * Le `verify_jwt` d'une fonction, tel que `supabase/config.toml` le fixe — la valeur que tout déploiement repasse. Une
 * fonction sans section lève : la passerelle la traiterait à `true`, et le harnais ne devine pas.
 */
export function verifyJwtDe(slug: string): boolean {
  const texte = readFileSync(CONFIG, 'utf8')
  const section = new RegExp(`^\\[functions\\.${slug.replace(/[-]/g, '\\-')}\\]\\s*\\nverify_jwt = (true|false)$`, 'm')
    .exec(texte)
  if (!section) throw new Error(`config.toml ne fixe pas verify_jwt pour « ${slug} »`)
  return section[1] === 'true'
}

// ── L'ENVIRONNEMENT D'ESSAI : RIEN DE VRAI ───────────────────────────────────────────────────────────────────────────
// Des valeurs FABRIQUÉES, de la forme que les fonctions vérifient (le préfixe des clés de Supabase), jamais assez
// longues pour passer pour une clé réelle : `clesSupabase.test.ts` refuse tout fichier suivi qui porterait
// `sb_secret_` suivi de vingt caractères. Aucun secret n'est lu, ni pour « vérifier une forme ».

export const URL_PROJET = 'https://projet-essai.supabase.invalid'
export const CLE_PUBLIABLE = 'sb_publishable_harnais'
export const CLE_SECRETE = 'sb_secret_harnais'
export const SECRET_AWS = 'secret-aws-du-harnais'
export const CLE_RESEND = 'cle-resend-du-harnais'
/** Le secret d'un webhook Svix : `whsec_` puis une clé en base 64 (documentation publique de Svix). */
export const SECRET_WEBHOOK = `whsec_${Buffer.from('secret-du-webhook-du-harnais').toString('base64')}`

export type Environnement = Record<string, string | undefined>

export function environnementEssai(): Environnement {
  return {
    SUPABASE_URL: URL_PROJET,
    SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: CLE_PUBLIABLE }),
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: CLE_SECRETE }),
    AWS_ACCESS_KEY_ID: 'identifiant-aws-du-harnais',
    AWS_SECRET_ACCESS_KEY: SECRET_AWS,
    AWS_REGION: 'eu-central-1',
    AWS_TEXTRACT_BUCKET: 'seau-du-harnais',
    RESEND_API_KEY: CLE_RESEND,
    RESEND_WEBHOOK_SECRET: SECRET_WEBHOOK,
  }
}

// ── LE MONDE QUE LA FONCTION RENCONTRE ───────────────────────────────────────────────────────────────────────────────

export type Role = 'service' | 'authentifie' | 'anonyme' | 'refuse'
export type Operation = 'select' | 'insert' | 'upsert' | 'update' | 'delete'

/** Ce que la fonction a demandé au monde, dans l'ordre. Rien de ce qui passe ici n'est un secret ni un mot de passe. */
export type Evenement =
  | { genre: 'client'; cle: 'publiable' | 'secrete' | 'inconnue'; porteur: boolean }
  | { genre: 'session'; utilisateur: string | null }
  | { genre: 'comptes'; operation: string }
  | { genre: 'lecture'; table: string; role: Role; filtres: string[] }
  | { genre: 'ecriture'; table: string; operation: Exclude<Operation, 'select'>; role: Role }
  | { genre: 'rpc'; nom: string; role: Role }
  | { genre: 'stockage'; seau: string; operation: string; chemins: string[] }
  | { genre: 'reseau'; hote: string; methode: string; chemin: string; declare: boolean }
  | { genre: 'client-aws'; service: 'textract' | 's3' | 'bedrock'; region: unknown }
  | { genre: 'aws'; service: 'textract' | 's3'; commande: string; region: unknown }
  | { genre: 'modele'; modele: unknown; region: unknown }
  | { genre: 'resend'; operation: 'verifier' | 'envoyer' | 'piece-jointe' }

export interface ErreurFactice {
  message: string
  code?: string
  status?: number
  details?: string
}

/**
 * Une panne posée par le test : la prochaine demande qui lui correspond rend cette erreur — `fois` : combien de fois ;
 * `sauter` : combien de demandes correspondantes passent d'abord (la seconde lecture d'une table, pas la première).
 */
export type Panne = {
  erreur: ErreurFactice; fois?: number; sauter?: number
  /**
   * La demande ABOUTIT, puis sa réponse se perd (relecture du 01/01/2027, les réponses perdues) : l'écriture d'une table ou l'opération
   * d'administration des comptes se fait, et la fonction reçoit l'erreur quand même — un `fetch` qui lève après l'envoi. Sans lui, la
   * panne refuse avant rien faire, comme toujours.
   */
  apresEcriture?: boolean
  /**
   * La demande ne reçoit JAMAIS de réponse (relecture du 01/01/2027) : la lecture d'une table ou l'opération d'administration des
   * comptes reste pendante, comme une connexion que le serveur garde ouverte. `erreur` n'est pas rendue ; seul un délai de la
   * fonction en sort. Pour les tables et l'administration des comptes.
   */
  sansReponse?: boolean
} & (
  | { table: string; operation?: Operation }
  | { rpc: string }
  | { auth: 'getUser' | 'createUser' | 'listUsers' | 'updateUserById' | 'getUserById' | 'deleteUser' }
  | { stockage: 'upload' | 'remove' | 'list' }
)

export type Traitant = (requete: Request) => Response | Promise<Response>

export interface Compte {
  id: string
  email: string
}

export interface Monde {
  /** Les tables de `public`, ligne par ligne. Une table que le schéma exporté ne connaît pas lève à la première demande. */
  base: Record<string, Ligne[]>
  /**
   * Les contraintes d'unicité au-delà de la clé primaire, que le schéma exporté ne porte pas sous une forme lue ici. Une contrainte
   * NOMMÉE (celles d'une migration préparée, la 72 : `pieces_empreinte_unique_au_dossier`) se refuse sous son nom, son `details`
   * portant les valeurs comme Postgres les cite ; une liste de colonnes seule, sous un nom tiré d'elles.
   */
  uniques: Record<string, (string[] | { nom: string; colonnes: string[] })[]>
  /** Ce que la base remplit elle-même à l'insertion (une valeur par défaut, un déclencheur). */
  defauts: Record<string, (ligne: Ligne) => Ligne>
  /** `auth.users`. */
  comptes: Compte[]
  /**
   * La règle des mots de passe du projet, que le service applique à la création d'un compte (`regleDuService.ts`) :
   * celle d'un projet neuf par défaut ; un scénario pose celle du projet relevée le 10/10/2026, ou une autre.
   */
  regleDesMotsDePasse: RegleDuService
  /** Les jetons de session que le service d'authentification reconnaît (et que la passerelle tient pour des JWT signés). */
  sessions: Record<string, string>
  /** Le réseau, hôte par hôte. Un hôte absent lève : le réseau du harnais est FERMÉ. */
  hotes: Record<string, Traitant>
  /**
   * Les trois cases de B1 (migration `trois_cases_de_l_acces`, en production depuis le 03/12/2026, 285) : `droits_sur_le_dossier`
   * rend la clé « achats » (étape B4r). Absent, le monde suit l'export ; à faux, la base d'avant B1 — l'état d'avant, éprouvé
   * tant que le code d'une fonction le lit ; à vrai, la base de B1, quel que soit l'export.
   */
  troisCasesEnBase?: boolean
  /** Le stockage rend une liste VIDE, sans erreur, à tout retrait : il ne retire rien (DEPOT-EDGE-Q1). */
  retraitsSansEffet?: boolean
  /**
   * Le stockage ÉCRIT le fichier déposé, puis la réponse se perd : l'appelant reçoit cette erreur, sans statut (relecture adverse
   * du 19/12/2026, receive-email). Consommée au premier dépôt.
   */
  depotEcritSansReponse?: ErreurFactice
  /** Combien de dépôts réussissent avant celui dont la réponse se perd (`depotEcritSansReponse`) ; 0 par défaut, le premier. */
  depotsAvantLaPerte?: number
  textract: ((commande: string, entree: Record<string, unknown>) => unknown) | null
  s3: ((commande: string, entree: Record<string, unknown>) => unknown) | null
  // `options` : ce que la fonction passe en second argument de `messages.create` — le signal qui borne l'appel
  // (extract-piece, relecture du 04/11/2026, D6), le délai et le nombre de tentatives (agent-comptable, ASSIST1-Q1). Un modèle
  // du harnais peut écouter le signal pour se laisser abandonner, et relever le reste.
  modele: ((demande: Record<string, unknown>, options?: OptionsDeLAppel) => unknown) | null
  resend: {
    envoyer: ((message: Record<string, unknown>) => unknown) | null
    pieceJointe: ((demande: Record<string, unknown>) => unknown) | null
    /**
     * Resend ne répond pas à la demande d'une pièce jointe (relecture de sécurité du 19/12/2026) : le faux SDK attend l'abandon
     * du signal que la fonction lui passe, puis rend l'erreur du SDK (6.50 : un `fetch` abandonné rend `application_error`,
     * jamais ne lève). Sans signal, la demande attendrait jusqu'au mur : le faux le note (`notes.demandeSansDelai`) et rend une
     * erreur à lui, pour que le scénario finisse et le dise.
     */
    sansReponse?: boolean
    /**
     * Resend ne répond pas à l'ENVOI d'un e-mail (relecture du 01/01/2027, send-email) : même règle que `sansReponse` — le faux
     * attend l'abandon du signal passé en second argument de `emails.send`, puis rend l'erreur du SDK 6.50 (`application_error`,
     * sans statut). Sans signal, l'envoi attendrait jusqu'au mur : le faux le note (`notes.envoiSansDelai`) et rend une erreur à
     * lui, pour que le scénario finisse et le dise. Ajouté sans changer les pannes existantes.
     */
    envoiSansReponse?: boolean
  }
  fichiers: Map<string, unknown>
  pannes: Panne[]
  /** Les lignes que PostgREST rend au plus par requête (« Max rows », 1 000 par défaut), sans le dire. */
  maxLignes: number
  /** Ce qu'on ajoute à l'horloge réelle, DANS la fonction seulement (une fenêtre datée, un mois de plafond). */
  decalageHorloge: number
  /** Ce que chaque mesure fine de la fonction (`performance.now()`) ajoute à l'horloge : une lecture de PDF que le monde rend lente. */
  avanceParMesureFine: number
  /** Les minuteries de la fonction partent tout de suite (un sondage de deux secondes ne fait pas attendre la suite). */
  minuteriesImmediates: boolean
  journal: Evenement[]
  journaux: { niveau: string; texte: string }[]
  /** Les exceptions que la fonction a laissé filer jusqu'à `Deno.serve`. */
  exceptions: unknown[]
  /** Les valeurs qu'aucune réponse ni aucun journal ne doit porter : les secrets du monde. */
  secrets: string[]
  /** Les valeurs d'une pièce ou d'un document : jamais dans un journal, jamais dans une réponse d'erreur. */
  sensibles: string[]
  /**
   * Le texte (`message`, `details`, `hint`) de chaque panne RENDUE à la fonction : jamais dans une réponse ni dans un journal — la
   * règle du lot 4, le code ou le statut seul (25/12/2026, `citationDeLErreur`). `jugerScenario` le cherche partout.
   */
  textesDesPannes: string[]
  /** Ce qu'un scénario relève en chemin (une demande faite au modèle, un appel d'une fonction à une autre). */
  notes: Record<string, unknown[]>
  /**
   * Les sources de vente facturée que la base juge EN DÉFAUT (`ventes_facturees_de_l_exercice`), une ligne par source :
   * `dossier_id`, puis les colonnes que la fonction rend (`source`, `source_id`, `jour`, `etat`, `motif`, `detail`, `nom`).
   * La recomposition qui les juge ne se refait pas ici — `recompositionDesVentes.sql` la garde en base — : le scénario les
   * pose, et le faux tient la porte de la fonction, sa période et son ordre.
   */
  sourcesEnDefaut: Ligne[]
  /**
   * La base du jour où les migrations PRÉPARÉES (`supabase/preparees/`) seront appliquées : l'export, puis elles, dans
   * l'ordre de leurs noms. Faux par défaut — le schéma est l'export, rien d'autre. Un scénario qui éprouve une fonction
   * qui ne se déploiera qu'APRÈS une migration préparée le lève (send-email et l'envoi d'un devis, étape P6c2) ; ses
   * tables et ses clés étrangères sont alors celles du texte préparé, pas une supposition.
   */
  schemaPrepare: boolean
  /**
   * La double authentification exigée (C7, second temps ; migration `deux_facteurs_exiges`, PRÉPARÉE) : les comptes que
   * le cabinet a exigés, les jetons de session qui portent `aal2`, et ceux émis avant le dernier retrait du second facteur
   * de leur compte (la base compare leur `iat` à `retraits_deux_facteurs`). `deux_facteurs_satisfaits` les lit comme la
   * base : faux pour un jeton d'avant un retrait, quels que soient son niveau et l'exigence ; sinon vrai sans exigence, ou
   * sur un jeton `aal2`. Vides par défaut : personne n'est exigé, rien n'est retiré.
   */
  deuxFacteurs: { exiges: string[]; jetonsAal2: string[]; jetonsAvantRetrait: string[] }
  /**
   * Les modules FERMÉS de chaque cabinet (migration `options_des_cabinets`, OPT1 ; OPT5) : `modules_ouverts_du_dossier`
   * rend les autres. Vide par défaut : un cabinet existant le jour de la migration a tout ouvert, et les fonctions jouent
   * comme hier.
   */
  modulesFermes: Record<string, string[]>
  /**
   * Le compteur des lectures directes d'extract-piece (EDGE-Q1, migration PRÉPARÉE `lectures_directes_et_receptions_reservees`),
   * par compte, le jour du scénario : ce que `compter_une_lecture_directe` avance. Vide par défaut.
   */
  lecturesDirectes: Record<string, number>
  /**
   * Les réservations des pièces jointes reçues (EDGE-Q2, même migration), par empreinte : le dossier, l'instant de la
   * réservation et celui de l'achèvement (millisecondes de l'horloge du monde). Vide par défaut.
   */
  receptionsReservees: Record<string, { dossier: string; reserveeLe: number; acheveeLe: number | null }>
  /**
   * Le compteur des envois d'e-mails de send-email (MAIL-PLAFOND-Q1, migration `envois_reserves_et_issue_inconnue`, en production, 321),
   * par dossier, le jour du scénario : ce que `reserver_un_envoi` avance et `rendre_un_envoi` fait reculer. Vide par défaut.
   */
  envoisDuJour: Record<string, number>
  /**
   * Le compteur des pages lues à la réception d'extract-piece (EXTRACT-PAGES-Q1, migration `pages_lues_a_la_reception`, en production, 322),
   * par dossier, le jour du scénario : ce que `reserver_des_pages` avance du pire et `regler_des_pages` ramène aux pages rendues.
   * Vide par défaut.
   */
  pagesDuJour: Record<string, number>
  /**
   * Les pages rendues du même compteur (PAGES-Q3 (B), la préparée 67 `pages_rendues_au_refus_d_emblee`), par dossier, le jour du
   * scénario : ce que `rendre_des_pages` ajoute quand il retire une réservation du compte, sous le plafond qu'on lui dit. Vide par défaut.
   */
  pagesRenduesDuJour: Record<string, number>
}

/** Ce qu'une fonction SQL qui rend un tableau (`returns text[]`) rend : UNE valeur, que PostgREST ne pagine ni ne tronque
 *  — à la différence des lignes d'une fonction qui rend un ensemble. */
class TableauScalaire {
  readonly valeurs: readonly unknown[]
  constructor(valeurs: readonly unknown[]) {
    this.valeurs = valeurs
  }
}

/** Les modules de la liste fermée de la base, dans son ordre (`c_modules` de `modules_ouverts_du_dossier`, que
 *  edgeFunctionsOptionDuCabinet.test.ts confronte au texte exporté). */
export const MODULES_DE_LA_BASE = [
  'tenue', 'facturation', 'facture_electronique', 'assurance_maladie', 'espace_client', 'assistant', 'honoraires',
  'connexion_bancaire',
] as const

export function nouveauMonde(): Monde {
  return {
    base: {},
    uniques: {},
    defauts: {},
    comptes: [],
    regleDesMotsDePasse: REGLE_D_UN_PROJET_NEUF,
    sessions: {},
    deuxFacteurs: { exiges: [], jetonsAal2: [], jetonsAvantRetrait: [] },
    modulesFermes: {},
    lecturesDirectes: {},
    receptionsReservees: {},
    envoisDuJour: {},
    pagesDuJour: {},
    pagesRenduesDuJour: {},
    hotes: {},
    textract: null,
    s3: null,
    modele: null,
    resend: { envoyer: null, pieceJointe: null },
    fichiers: new Map(),
    pannes: [],
    maxLignes: 1000,
    decalageHorloge: 0,
    avanceParMesureFine: 0,
    minuteriesImmediates: false,
    journal: [],
    journaux: [],
    exceptions: [],
    secrets: [CLE_SECRETE, SECRET_AWS, CLE_RESEND, SECRET_WEBHOOK],
    sensibles: [],
    textesDesPannes: [],
    notes: {},
    sourcesEnDefaut: [],
    schemaPrepare: false,
  }
}

/** La panne qui répond à cette demande, consommée si elle a un nombre de fois. */
function panneDe(monde: Monde, correspond: (p: Panne) => boolean): ErreurFactice | null {
  return panneEtSonMoment(monde, correspond)?.erreur ?? null
}

/** La panne qui répond à cette demande, et si elle vient après l'écriture (`apresEcriture`) ; consommée comme `panneDe`. */
function panneEtSonMoment(
  monde: Monde, correspond: (p: Panne) => boolean,
): { erreur: ErreurFactice; apresEcriture: boolean; sansReponse: boolean } | null {
  const index = monde.pannes.findIndex(correspond)
  if (index < 0) return null
  const panne = monde.pannes[index]
  if (panne.sauter !== undefined && panne.sauter > 0) {
    panne.sauter -= 1
    return null
  }
  if (panne.fois !== undefined) {
    panne.fois -= 1
    if (panne.fois <= 0) monde.pannes.splice(index, 1)
  }
  // Un `code` qui n'a pas la forme d'un mot fermé (la règle de `citationDeLErreur`) est un texte comme un autre : une phrase, une
  // valeur, qu'aucune fonction ne cite (relecture adverse du 25/12/2026, `compteDeLaReservation` de send-email le recopiait).
  const codeQuiNEstPasUnMot = typeof panne.erreur.code === 'string' && !/^[A-Za-z0-9_]{1,40}$/.test(panne.erreur.code)
    ? panne.erreur.code : undefined
  for (const t of [panne.erreur.message, panne.erreur.details, (panne.erreur as { hint?: unknown }).hint, codeQuiNEstPasUnMot]) {
    if (typeof t === 'string' && t.length >= 8 && !monde.textesDesPannes.includes(t)) monde.textesDesPannes.push(t)
  }
  // Une AuthError, une StorageError sont des `Error` : `${erreur}` ou `String(erreur)` rend leur nom ET leur message. La panne se
  // dit de même (une propriété non énumérable : ni JSON.stringify ni une comparaison d'objets ne la voient), pour que le harnais
  // voie le message sortir par un gabarit (relecture adverse du 25/12/2026, `textesDesPannes`).
  if (!Object.prototype.hasOwnProperty.call(panne.erreur, 'toString')) {
    Object.defineProperty(panne.erreur, 'toString', {
      value(this: ErreurFactice) { return `Error: ${this.message}` }, enumerable: false, configurable: true, writable: true,
    })
  }
  return { erreur: panne.erreur, apresEcriture: panne.apresEcriture === true, sansReponse: panne.sansReponse === true }
}

let compteurIdentifiants = 0
/** Un identifiant de la forme d'un uuid, DÉTERMINISTE : un essai rejoué rend les mêmes lignes. */
export function identifiantGenere(): string {
  compteurIdentifiants += 1
  return `00000000-0000-4000-8000-${compteurIdentifiants.toString(16).padStart(12, '0')}`
}

// ── LE SCHÉMA : CE QUE LA BASE SAIT DE SES TABLES ────────────────────────────────────────────────────────────────────
// Lu une fois dans l'export (`src/test/schema.ts`) : les tables qui existent, leur clé primaire, leurs clés étrangères.
// Une fonction qui demande une table inconnue se fait répondre ce que répond PostgREST (PGRST205) ; une insertion qui
// désigne une ligne absente, ou la suppression d'un parent encore désigné, ce que répond Postgres (23503).

interface Schema {
  cles: Map<string, string[]>
  relations: RelationDuSchema[]
}
let schemaLu: Schema | null = null
let schemaPrepareLu: Schema | null = null
/** Le schéma que voit la base du monde : l'export, ou l'export suivi des migrations préparées (`Monde.schemaPrepare`). */
function schema(monde: Pick<Monde, 'schemaPrepare'>): Schema {
  const lire = (fichiers: { chemin: string; texte: string }[]): Schema =>
    ({ cles: clesPrimairesDuSchema(fichiers), relations: relationsDuSchema(fichiers) })
  if (monde.schemaPrepare) return (schemaPrepareLu ??= lire([...fichiersDuSchema(), ...fichiersPrepares()]))
  return (schemaLu ??= lire(fichiersDuSchema()))
}

// ── LA BASE : UN PostgREST QUI APPLIQUE CE QU'ON LUI DEMANDE ─────────────────────────────────────────────────────────

/** La RLS des lectures faites avec un jeton d'utilisateur, recopiée des policies du schéma exporté — table par table. */
type Politique = (ligne: Ligne, utilisateur: string | null, monde: Monde) => boolean

/** `admin_du_dossier` (migration `hierarchie_comptables`) : super-admin, chef du cabinet du dossier, ou membre assigné. */
export function adminDuDossier(monde: Monde, utilisateur: string | null, dossierId: unknown): boolean {
  if (!utilisateur) return false
  if ((monde.base.super_admins ?? []).some((s) => s.user_id === utilisateur)) return true
  const dossier = (monde.base.dossiers ?? []).find((d) => d.id === dossierId)
  if (!dossier) return false
  return (monde.base.cabinet_admins ?? []).some((ca) =>
    ca.user_id === utilisateur && ca.cabinet_id === dossier.cabinet_id && (
      ca.role === 'comptable_en_chef'
      || (monde.base.dossier_assignations ?? []).some((da) => da.dossier_id === dossierId && da.user_id === utilisateur)
    ))
}

function membreDuDossier(monde: Monde, utilisateur: string | null, dossierId: unknown): boolean {
  return !!utilisateur && (monde.base.memberships ?? []).some((m) => m.dossier_id === dossierId && m.user_id === utilisateur)
}

// LE MOT « CAISSE » (ligne 26.6, étape C10 ; la migration `caisse_du_client`, préparée) : le jour où elle entre dans l'export,
// `client_du_dossier` lit la case `droit_caisse` et `droits_sur_le_dossier` rend la clé `caisse` — le faux suit l'export,
// comme les gardes qui le confrontent à la DERNIÈRE définition de chaque fonction ; `fonctionsEdge.test.ts` joue les deux
// états, et confronte le second au texte préparé.
export const CAISSE_DU_CLIENT_EXPORTEE = fichiersDuSchema().some((f) => /\/\d{14}_caisse_du_client\.sql$/.test(f.chemin))

// LE MOT « COMPTES » (ligne 51.5, étape C4a ; la migration `situations_publiees`, en production le 07/11/2026) : depuis qu'elle est
// dans l'export, `client_du_dossier` lit la case `droit_comptes` et `droits_sur_le_dossier` rend la clé `comptes` (le cabinet
// du dossier, ou un accès qui porte la case) ; `fonctionsEdge.test.ts` confronte cet état au texte préparé. Les Edge
// Functions ne lisent que leurs quatre clés (bloc droitsDeLAppelant) : une clé de plus ne les change pas.
export const SITUATIONS_PUBLIEES_EXPORTEE = fichiersDuSchema().some((f) => /\/\d{14}_situations_publiees\.sql$/.test(f.chemin))

// LES TROIS MOTS DE B1 (ligne 51.5, étape B1 ; la migration `trois_cases_de_l_acces`, en production depuis le 03/12/2026,
// 285) : depuis qu'elle est dans l'export, `client_du_dossier` lit `droit_achats`, `droit_frais` et `droit_documents`, et
// `droits_sur_le_dossier` rend leurs trois clés (le cabinet, ou l'accès qui porte la case) ; les Edge Functions ne lisent que
// leurs quatre clés, sauf `plateforme-agreee`, qui lit « achats » (B4r).
export const TROIS_CASES_EXPORTEE = fichiersDuSchema().some((f) => /\/\d{14}_trois_cases_de_l_acces\.sql$/.test(f.chemin))

// LE MOT « DOSSIER » (B6a ; la migration `case_dossier_de_l_acces`, rangée dans l'export sous 296) : depuis qu'elle y est,
// `client_du_dossier` lit `droit_dossier` et `droits_sur_le_dossier` rend la clé `dossier` (le cabinet, ou l'accès qui porte la
// case). Elle suppose B1 : un monde d'avant B1 (`troisCasesEnBase` à faux) ne la porte pas. Les Edge Functions ne lisent que
// leurs clés ; `send-email` relit la colonne elle-même, sous sa constante `CASE_DOSSIER_EN_BASE`.
export const CASE_DOSSIER_EXPORTEE = fichiersDuSchema().some((f) => /\/\d{14}_case_dossier_de_l_acces\.sql$/.test(f.chemin))

/**
 * La case de `memberships` que chaque droit lit dans `client_du_dossier` (migration `droits_des_acces_clients`, étape
 * P1 ; « caisse » depuis la migration `caisse_du_client`) : `true` pour « membre » (un accès quelconque) ; tout autre mot
 * ne vaut rien. `fonctionsEdge.test.ts` confronte cette table, et les deux suivantes, au texte de la migration.
 */
export function casesDesDroitsSelon(
  caisseExportee: boolean, comptesExportee: boolean, troisCasesExportee: boolean, caseDossierExportee: boolean,
): Readonly<Record<string, string | true>> {
  return {
    membre: true,
    ventes: 'droit_ventes',
    banque: 'droit_banque',
    ...(caisseExportee ? { caisse: 'droit_caisse' } : {}),
    ...(comptesExportee ? { comptes: 'droit_comptes' } : {}),
    ...(troisCasesExportee ? { achats: 'droit_achats', frais: 'droit_frais', documents: 'droit_documents' } : {}),
    ...(caseDossierExportee ? { dossier: 'droit_dossier' } : {}),
  }
}
export const CASES_DES_DROITS: Readonly<Record<string, string | true>> =
  casesDesDroitsSelon(CAISSE_DU_CLIENT_EXPORTEE, SITUATIONS_PUBLIEES_EXPORTEE, TROIS_CASES_EXPORTEE, CASE_DOSSIER_EXPORTEE)

/** Les cases de B1 et de B6a dans un monde : B6a suppose B1, et un monde d'avant B1 n'a ni l'une ni l'autre. */
function casesDeB1EtB6a(monde: Monde): { troisCases: boolean; caseDossier: boolean } {
  const troisCases = monde.troisCasesEnBase ?? TROIS_CASES_EXPORTEE
  return { troisCases, caseDossier: troisCases && CASE_DOSSIER_EXPORTEE }
}

/** `client_du_dossier(dossier, droit)` : un accès de l'appelant à CE dossier, qui porte ce droit. */
export function clientDuDossier(monde: Monde, utilisateur: string | null, dossierId: unknown, droit: unknown): boolean {
  const { troisCases, caseDossier } = casesDeB1EtB6a(monde)
  const cases = casesDesDroitsSelon(CAISSE_DU_CLIENT_EXPORTEE, SITUATIONS_PUBLIEES_EXPORTEE, troisCases, caseDossier)
  if (!utilisateur || typeof droit !== 'string' || !Object.hasOwn(cases, droit)) return false
  const caseLue = cases[droit]
  return (monde.base.memberships ?? []).some((m) =>
    m.dossier_id === dossierId && m.user_id === utilisateur && (caseLue === true || m[caseLue] === true))
}

type TermesDesDroits = Readonly<Record<string, readonly ('admin_du_dossier' | `client_du_dossier:${string}`)[]>>

/**
 * Chaque clé de `droits_sur_le_dossier`, et ce qu'elle vaut : le OU de ses termes — `admin_du_dossier`, ou
 * `client_du_dossier` sous le droit nommé (`gere_les_ventes`, `gere_la_banque` et `gere_la_caisse` déroulées).
 */
export function droitsDuDossierSelon(
  caisseExportee: boolean, comptesExportee: boolean, troisCasesExportee: boolean, caseDossierExportee: boolean,
): TermesDesDroits {
  return {
    cabinet: ['admin_du_dossier'],
    membre: ['client_du_dossier:membre'],
    ventes: ['admin_du_dossier', 'client_du_dossier:ventes'],
    banque: ['admin_du_dossier', 'client_du_dossier:banque'],
    ...(caisseExportee ? { caisse: ['admin_du_dossier', 'client_du_dossier:caisse'] } : {}),
    ...(comptesExportee ? { comptes: ['admin_du_dossier', 'client_du_dossier:comptes'] } : {}),
    ...(troisCasesExportee ? {
      achats: ['admin_du_dossier', 'client_du_dossier:achats'],
      frais: ['admin_du_dossier', 'client_du_dossier:frais'],
      documents: ['admin_du_dossier', 'client_du_dossier:documents'],
    } : {}),
    ...(caseDossierExportee ? { dossier: ['admin_du_dossier', 'client_du_dossier:dossier'] } : {}),
  }
}
export const DROITS_DU_DOSSIER: TermesDesDroits = droitsDuDossierSelon(
  CAISSE_DU_CLIENT_EXPORTEE, SITUATIONS_PUBLIEES_EXPORTEE, TROIS_CASES_EXPORTEE, CASE_DOSSIER_EXPORTEE)

/** `droits_sur_le_dossier(dossier)` : l'objet que la fonction SQL rend, une case par clé. */
export function droitsSurLeDossier(monde: Monde, utilisateur: string | null, dossierId: unknown): Record<string, boolean> {
  const { troisCases, caseDossier } = casesDeB1EtB6a(monde)
  const termesDesDroits = droitsDuDossierSelon(CAISSE_DU_CLIENT_EXPORTEE, SITUATIONS_PUBLIEES_EXPORTEE, troisCases, caseDossier)
  return Object.fromEntries(Object.entries(termesDesDroits).map(([cle, termes]) => [cle, termes.some((terme) =>
    terme === 'admin_du_dossier'
      ? adminDuDossier(monde, utilisateur, dossierId)
      : clientDuDossier(monde, utilisateur, dossierId, terme.slice('client_du_dossier:'.length)))]))
}

// LES LECTURES DU CLIENT RESSERRÉES (B6c, la migration `lectures_du_client_resserrees`, en production depuis le 06/12/2026, 297) :
// sans la case « Dossier », un accès client ne lit que ses propres dépôts — les pièces dont il est l'auteur, leur texte lu et celui
// des documents qu'il a déposés — et aucune catégorie propre au dossier. Le faux appliquait encore la règle d'avant, un accès
// quelconque lisant tout le dossier (faux-clients#1, 01/01/2027) ; `fonctionsEdge.test.ts` confronte ces prédicats à l'export. Un
// monde d'avant B1 (`troisCasesEnBase`, donc sans la case « Dossier ») garde la règle d'hier.
export const LECTURES_DU_CLIENT_RESSERREES_EXPORTEE = fichiersDuSchema()
  .some((f) => /\/\d{14}_lectures_du_client_resserrees\.sql$/.test(f.chemin))

function lecturesResserrees(monde: Monde): boolean {
  return LECTURES_DU_CLIENT_RESSERREES_EXPORTEE && casesDeB1EtB6a(monde).caseDossier
}

/** La branche du client qui lit le dossier ENTIER : l'accès « Dossier » depuis B6c, un accès quelconque avant. */
function clientQuiLitLeDossier(monde: Monde, utilisateur: string | null, dossierId: unknown): boolean {
  return lecturesResserrees(monde) ? clientDuDossier(monde, utilisateur, dossierId, 'dossier') : membreDuDossier(monde, utilisateur, dossierId)
}

/** La branche de ses dépôts (B6c) : une pièce dont l'accès est l'auteur, ou le texte de sa pièce ou de son document, sur SON dossier. */
function texteDeSesDepots(ligne: Ligne, utilisateur: string, monde: Monde): boolean {
  const piece = ligne.piece_id != null && (monde.base.pieces ?? []).some((p) =>
    p.id === ligne.piece_id && p.dossier_id === ligne.dossier_id && p.uploaded_by === utilisateur)
  const document = ligne.document_id != null && (monde.base.documents_divers ?? []).some((d) =>
    d.id === ligne.document_id && d.dossier_id === ligne.dossier_id && d.deposant === utilisateur)
  return piece || document
}

// `pieces_select`, `piece_textes_ocr_select` et `categories_select`, dans leur dernière définition (297, ci-dessus) ;
// `categories_select` réservée aux connectés depuis `categories_et_natures_reservees_aux_connectes`.
const POLITIQUES_LECTURE: Record<string, Politique> = {
  pieces: (l, u, m) => adminDuDossier(m, u, l.dossier_id) || clientQuiLitLeDossier(m, u, l.dossier_id)
    || (lecturesResserrees(m) && !!u && l.uploaded_by === u && clientDuDossier(m, u, l.dossier_id, 'membre')),
  piece_textes_ocr: (l, u, m) => adminDuDossier(m, u, l.dossier_id) || clientQuiLitLeDossier(m, u, l.dossier_id)
    || (lecturesResserrees(m) && !!u && texteDeSesDepots(l, u, m) && clientDuDossier(m, u, l.dossier_id, 'membre')),
  categories: (l, u, m) => !!u && (l.dossier_id == null || adminDuDossier(m, u, l.dossier_id) || clientQuiLitLeDossier(m, u, l.dossier_id)),
  // `pieces_des_factures_reprises_lecture` (migration `piece_d_une_facture_reprise`, A8-Q5) : le cabinet du dossier seul.
  pieces_des_factures_reprises: (l, u, m) => adminDuDossier(m, u, l.dossier_id),
  // L'INVENTAIRE (ligne 35, INV7), que l'assistant lit au jeton de l'appelant le drapeau levé : les lectures des trois
  // migrations PRÉPARÉES — `operations_inventaire_lecture` (INV2), `provisions_cabinet` (INV4), `inventaires_declares_lecture`
  // (INV3), le cabinet du dossier seul —, et `ecritures_brouillon_all` de l'export (`admin_du_dossier`).
  operations_inventaire: (l, u, m) => adminDuDossier(m, u, l.dossier_id),
  provisions: (l, u, m) => adminDuDossier(m, u, l.dossier_id),
  inventaires_declares: (l, u, m) => adminDuDossier(m, u, l.dossier_id),
  ecritures_brouillon: (l, u, m) => adminDuDossier(m, u, l.dossier_id),
  // LES ÉCRITURES LIBRES DE L'EXPERT-COMPTABLE (EL6), que l'assistant lit au jeton de l'appelant : `ecritures_libres_lecture`
  // (migration EL2, `admin_du_dossier`), le cabinet du dossier seul.
  ecritures_libres: (l, u, m) => adminDuDossier(m, u, l.dossier_id),
  // LES COMPTES BANCAIRES DU DOSSIER (MCB1, la migration `comptes_bancaires`), que l'assistant lit au jeton de l'appelant depuis
  // que `COMPTES_BANCAIRES_PREVUS` est levé (MCB5g en production, 27/11/2026) : `comptes_bancaires_cabinet` (`admin_du_dossier`)
  // et `comptes_bancaires_lecture_banque` (`client_du_dossier(dossier_id, 'banque')`).
  comptes_bancaires: (l, u, m) => adminDuDossier(m, u, l.dossier_id) || clientDuDossier(m, u, l.dossier_id, 'banque'),
  // LES SORTIES DU REGISTRE (conception 63), que l'assistant lit au jeton de l'appelant depuis que sa jumelle
  // `ECRITURES_DES_SORTIES_PREVUES` est levée (07/12/2026) : `sorties_d_immobilisations_cabinet` (`admin_du_dossier`), le cabinet
  // du dossier seul — aucune branche client.
  sorties_d_immobilisations: (l, u, m) => adminDuDossier(m, u, l.dossier_id),
  // LA SANTÉ DU DOSSIER, que `proposer-categorie` lit au jeton de l'appelant sa constante `REFUS_DES_PIECES_AUTRES_EN_SANTE` levée
  // (PATIENT-CAT-Q1) : `dossiers_select` (le cabinet du dossier, ou un accès client par `memberships`), et
  // `imports_assurance_maladie_lecture` et `imports_factures_assurance_maladie_lecture` (`admin_du_dossier`), avec leur branche
  // `_lecture_banque` (`client_du_dossier(dossier_id, 'banque')`).
  dossiers: (l, u, m) => adminDuDossier(m, u, l.id) || membreDuDossier(m, u, l.id),
  imports_assurance_maladie: (l, u, m) => adminDuDossier(m, u, l.dossier_id) || clientDuDossier(m, u, l.dossier_id, 'banque'),
  imports_factures_assurance_maladie: (l, u, m) => adminDuDossier(m, u, l.dossier_id) || clientDuDossier(m, u, l.dossier_id, 'banque'),
}

/** Qui appelle une fonction SQL : le compte de la session (nul sous une clé seule), et le rôle sous lequel PostgREST la sert. */
interface Appelant { utilisateur: string | null; role: Role; jeton?: string | null }

// L'ordre de `ventes_facturees_de_l_exercice` : le genre de la source, après son jour.
const RANG_DU_GENRE: Readonly<Record<string, number>> = { facture: 0, avoir: 1, encaissement: 2 }

// Les fonctions SQL qu'une fonction appelle par `rpc`, avec ce que fait leur corps. Une autre LÈVE. Un corps lève une
// `ErreurPostgrest` pour un refus de la base (un droit d'exécution qui manque), rendu en `{ error }` comme le vrai.
const FONCTIONS_SQL: Record<string, (monde: Monde, appelant: Appelant, args: Record<string, unknown>) => unknown> = {
  admin_du_dossier: (monde, { utilisateur }, args) => adminDuDossier(monde, utilisateur, args.p_dossier_id),
  // `attester_connexion_plateforme(p_dossier_id, p_version)` (migration `auteur_des_connexions_plateformes`, en production,
  // B4RS-Q1) : exécutable par authenticated, jamais par l'anonyme ; le cabinet du dossier seul (`admin_du_dossier`, sous la
  // session), sinon 42501 avant toute lecture ; la connexion à CETTE version (`updated_at`), sinon 22023 ; elle pose
  // l'auteur (le compte de la session, jamais un paramètre) et rend l'instant.
  attester_connexion_plateforme: (monde, { utilisateur, role }, args) => {
    if (Object.keys(args).sort().join() !== 'p_dossier_id,p_version') {
      throw new Error(`Faux PostgREST : attester_connexion_plateforme(${JSON.stringify(args)}) n'est pas modélisé`)
    }
    if (role === 'anonyme') {
      throw new ErreurPostgrest({ code: '42501', message: 'permission denied for function attester_connexion_plateforme', status: 403 })
    }
    if (!utilisateur || !adminDuDossier(monde, utilisateur, args.p_dossier_id)) {
      throw new ErreurPostgrest({ code: '42501', message: 'Accès refusé à ce dossier.', status: 403 })
    }
    const connexion = (monde.base.connexions_plateformes ?? [])
      .find((c) => c.dossier_id === args.p_dossier_id && c.updated_at === args.p_version)
    if (!connexion) {
      throw new ErreurPostgrest({
        code: '22023', status: 400,
        message: 'La connexion à la plateforme a changé entre-temps, ou a été retirée : l\'enregistrer de nouveau.',
      })
    }
    const le = new Date().toISOString()
    connexion.ecrite_par = utilisateur
    connexion.ecrite_le = le
    monde.journal.push({ genre: 'ecriture', table: 'connexions_plateformes', operation: 'update', role })
    return le
  },
  // `attester_ouverture_d_acces(p_dossier_id, p_acces_id)` (migration PRÉPARÉE `auteur_des_ouvertures_d_acces`, P1TQ2-Q1) :
  // exécutable par authenticated, jamais par l'anonyme ; le cabinet du dossier seul (`admin_du_dossier`, sous la session),
  // sinon 42501 avant toute lecture ; l'accès encore dans ce dossier, une fois, sinon 22023 ; l'auteur est le compte de la
  // session, jamais un paramètre. Le monde ne porte pas la trace : l'arrivée se lit à l'accès, l'attestation dans le journal.
  attester_ouverture_d_acces: (monde, { utilisateur, role }, args) => {
    if (Object.keys(args).sort().join() !== 'p_acces_id,p_dossier_id') {
      throw new Error(`Faux PostgREST : attester_ouverture_d_acces(${JSON.stringify(args)}) n'est pas modélisé`)
    }
    if (role === 'anonyme') {
      throw new ErreurPostgrest({ code: '42501', message: 'permission denied for function attester_ouverture_d_acces', status: 403 })
    }
    if (!utilisateur || !adminDuDossier(monde, utilisateur, args.p_dossier_id)) {
      throw new ErreurPostgrest({ code: '42501', message: 'Accès refusé à ce dossier.', status: 403 })
    }
    const acces = (monde.base.memberships ?? []).find((m) => m.id === args.p_acces_id && m.dossier_id === args.p_dossier_id)
    const deja = (monde.base.auteurs_des_ouvertures ?? []).some((a) => a.acces_id === args.p_acces_id)
    if (!acces || acces.user_id === utilisateur || deja) {
      throw new ErreurPostgrest({
        code: '22023', status: 400,
        message: 'Cette ouverture d\'accès ne s\'atteste pas : aucune arrivée de cet accès dans ce dossier, écrite sans session dans les cinq dernières minutes et pas encore attestée.',
      })
    }
    const le = new Date().toISOString()
    monde.base.auteurs_des_ouvertures = [...(monde.base.auteurs_des_ouvertures ?? []),
      { id: identifiantGenere(), dossier_id: args.p_dossier_id, acces_id: args.p_acces_id, trace_id: identifiantGenere(), auteur_id: utilisateur, atteste_le: le }]
    monde.journal.push({ genre: 'ecriture', table: 'auteurs_des_ouvertures', operation: 'insert', role })
    return le
  },
  // `compter_une_lecture_directe(p_compte, p_plafond)` (migration PRÉPARÉE `lectures_directes_et_receptions_reservees`,
  // EDGE-Q1) : exécutable par le service seul, 42501 sinon ; 22023 sur un compte nul ou un plafond hors de 1..100000 ; le compte
  // du jour de Paris avancé d'un et rendu, ou nul au plafond (rien n'est alors compté).
  compter_une_lecture_directe: (monde, { role }, args) => {
    if (Object.keys(args).sort().join() !== 'p_compte,p_plafond') {
      throw new Error(`Faux PostgREST : compter_une_lecture_directe(${JSON.stringify(args)}) n'est pas modélisé`)
    }
    if (role !== 'service') {
      throw new ErreurPostgrest({ code: '42501', message: 'permission denied for function compter_une_lecture_directe', status: 403 })
    }
    const plafond = args.p_plafond
    if (typeof args.p_compte !== 'string' || typeof plafond !== 'number' || !Number.isInteger(plafond) || plafond < 1 || plafond > 100_000) {
      throw new ErreurPostgrest({ code: '22023', message: 'Le plafond des lectures directes tient entre 1 et 100000.', status: 400 })
    }
    // Le jour de Paris, que la base pose, ne se modélise pas : un scénario se joue dans la journée (l'essai de la base,
    // lecturesDirectesEtReceptionsReservees.sql, éprouve le jour).
    const cle = args.p_compte
    const nombre = monde.lecturesDirectes[cle] ?? 0
    if (nombre >= plafond) return null
    monde.lecturesDirectes[cle] = nombre + 1
    return nombre + 1
  },
  // `reserver_une_reception(p_dossier, p_empreinte)` (même migration, EDGE-Q2) : exécutable par le service seul ; vrai quand
  // la pièce jointe est à cette réception (neuve, ou reprise d'une réservation du même dossier, non achevée, de plus de quatre
  // minutes), faux sinon.
  reserver_une_reception: (monde, { role }, args) => {
    if (Object.keys(args).sort().join() !== 'p_dossier,p_empreinte') {
      throw new Error(`Faux PostgREST : reserver_une_reception(${JSON.stringify(args)}) n'est pas modélisé`)
    }
    if (role !== 'service') {
      throw new ErreurPostgrest({ code: '42501', message: 'permission denied for function reserver_une_reception', status: 403 })
    }
    if (typeof args.p_dossier !== 'string' || typeof args.p_empreinte !== 'string' || !/^[0-9a-f]{64}$/.test(args.p_empreinte)) {
      throw new ErreurPostgrest({ code: '23514', message: 'new row violates check constraint', status: 400 })
    }
    const maintenant = Date.now() + monde.decalageHorloge
    const deja = monde.receptionsReservees[args.p_empreinte]
    if (deja && (deja.acheveeLe !== null || deja.dossier !== args.p_dossier || deja.reserveeLe >= maintenant - 4 * 60_000)) return false
    monde.receptionsReservees[args.p_empreinte] = { dossier: args.p_dossier, reserveeLe: maintenant, acheveeLe: null }
    return true
  },
  // `achever_une_reception(p_empreinte)` (même migration, EDGE-Q2) : exécutable par le service seul ; vrai quand une réservation
  // non achevée s'achève, faux sinon.
  achever_une_reception: (monde, { role }, args) => {
    if (Object.keys(args).join() !== 'p_empreinte') {
      throw new Error(`Faux PostgREST : achever_une_reception(${JSON.stringify(args)}) n'est pas modélisé`)
    }
    if (role !== 'service') {
      throw new ErreurPostgrest({ code: '42501', message: 'permission denied for function achever_une_reception', status: 403 })
    }
    const reservee = typeof args.p_empreinte === 'string' ? monde.receptionsReservees[args.p_empreinte] : undefined
    if (!reservee || reservee.acheveeLe !== null) return false
    reservee.acheveeLe = Date.now() + monde.decalageHorloge
    return true
  },
  // `reserver_un_envoi(p_dossier, p_plafond)` (migration `envois_reserves_et_issue_inconnue`, en production, 321, MAIL-PLAFOND-Q1) :
  // exécutable par le service seul, 42501 sinon ; 22023 sur un dossier nul ou un plafond hors de 1..100000 (nul : compté sans
  // plafond) ; le compte du jour du dossier avancé d'un et le jour de Paris rendu, ou nul au plafond (rien n'est alors compté).
  // Le jour, que la base pose, ne départage pas les comptes ici : un scénario se joue dans la journée (l'essai de la base,
  // envoisReservesEtIssueInconnue.sql, éprouve le jour).
  reserver_un_envoi: (monde, { role }, args) => {
    if (Object.keys(args).sort().join() !== 'p_dossier,p_plafond') {
      throw new Error(`Faux PostgREST : reserver_un_envoi(${JSON.stringify(args)}) n'est pas modélisé`)
    }
    if (role !== 'service') {
      throw new ErreurPostgrest({ code: '42501', message: 'permission denied for function reserver_un_envoi', status: 403 })
    }
    const plafond = args.p_plafond
    if (typeof args.p_dossier !== 'string'
      || (plafond !== null && (typeof plafond !== 'number' || !Number.isInteger(plafond) || plafond < 1 || plafond > 100_000))) {
      throw new ErreurPostgrest({ code: '22023', message: 'Le plafond des envois tient entre 1 et 100000, ou se tait.', status: 400 })
    }
    const nombre = monde.envoisDuJour[args.p_dossier] ?? 0
    if (plafond !== null && nombre >= plafond) return null
    monde.envoisDuJour[args.p_dossier] = nombre + 1
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(Date.now() + monde.decalageHorloge))
  },
  // `rendre_un_envoi(p_dossier, p_jour)` (même migration) : exécutable par le service seul ; vrai quand le compte du dossier
  // recule d'un (jamais sous zéro), faux sinon.
  rendre_un_envoi: (monde, { role }, args) => {
    if (Object.keys(args).sort().join() !== 'p_dossier,p_jour' || typeof args.p_jour !== 'string') {
      throw new Error(`Faux PostgREST : rendre_un_envoi(${JSON.stringify(args)}) n'est pas modélisé`)
    }
    if (role !== 'service') {
      throw new ErreurPostgrest({ code: '42501', message: 'permission denied for function rendre_un_envoi', status: 403 })
    }
    const nombre = typeof args.p_dossier === 'string' ? monde.envoisDuJour[args.p_dossier] ?? 0 : 0
    if (nombre <= 0) return false
    monde.envoisDuJour[String(args.p_dossier)] = nombre - 1
    return true
  },
  // `reserver_des_pages(p_dossier, p_pire, p_plafond)` (migration `pages_lues_a_la_reception`, en production, 322, EXTRACT-PAGES-Q1) :
  // exécutable par le service seul, 42501 sinon ; 22023 sur un dossier nul, un pire hors de 1..3000 ou un plafond hors de
  // 1..1000000 ; tant que le compte du jour du dossier est sous le plafond, il avance du pire et le jour de Paris se rend, sinon
  // nul (rien n'est alors compté). Le jour ne départage pas les comptes ici, comme pour les envois.
  reserver_des_pages: (monde, { role }, args) => {
    if (Object.keys(args).sort().join() !== 'p_dossier,p_pire,p_plafond') {
      throw new Error(`Faux PostgREST : reserver_des_pages(${JSON.stringify(args)}) n'est pas modélisé`)
    }
    if (role !== 'service') {
      throw new ErreurPostgrest({ code: '42501', message: 'permission denied for function reserver_des_pages', status: 403 })
    }
    const entier = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
    if (typeof args.p_dossier !== 'string' || !entier(args.p_pire, 1, 3_000) || !entier(args.p_plafond, 1, 1_000_000)) {
      throw new ErreurPostgrest({ code: '22023', message: 'Le pire d\'une lecture tient entre 1 et 3000 pages.', status: 400 })
    }
    const pages = monde.pagesDuJour[args.p_dossier] ?? 0
    if (pages >= Number(args.p_plafond)) return null
    monde.pagesDuJour[args.p_dossier] = pages + Number(args.p_pire)
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(Date.now() + monde.decalageHorloge))
  },
  // `regler_des_pages(p_dossier, p_jour, p_reserve, p_lues)` (même migration) : exécutable par le service seul ; 22023 hors des
  // bornes ; le compte du dossier ramené du réservé aux pages lues (jamais sous zéro), vrai quand il existe, faux sinon.
  regler_des_pages: (monde, { role }, args) => {
    if (Object.keys(args).sort().join() !== 'p_dossier,p_jour,p_lues,p_reserve' || typeof args.p_jour !== 'string') {
      throw new Error(`Faux PostgREST : regler_des_pages(${JSON.stringify(args)}) n'est pas modélisé`)
    }
    if (role !== 'service') {
      throw new ErreurPostgrest({ code: '42501', message: 'permission denied for function regler_des_pages', status: 403 })
    }
    const entier = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
    if (typeof args.p_dossier !== 'string' || !entier(args.p_reserve, 1, 3_000) || !entier(args.p_lues, 0, 3_000)) {
      throw new ErreurPostgrest({ code: '22023', message: 'Une lecture se règle de 1 à 3000 pages réservées, et de 0 à 3000 pages lues.', status: 400 })
    }
    const pages = monde.pagesDuJour[args.p_dossier]
    if (pages === undefined) return false
    monde.pagesDuJour[args.p_dossier] = Math.max(pages - Number(args.p_reserve) + Number(args.p_lues), 0)
    return true
  },
  // `rendre_des_pages(p_dossier, p_jour, p_reserve, p_plafond)` (la préparée 67, `pages_rendues_au_refus_d_emblee`, PAGES-Q3 (B)) :
  // exécutable par le service seul, 42501 sinon ; 22023 hors des bornes ; tant que les pages rendues du dossier, plus le réservé,
  // restent sous le plafond, le réservé quitte le compte (jamais sous zéro) et s'ajoute aux pages rendues : vrai ; sinon faux, rien
  // ne change. Faux aussi sans compte du dossier.
  rendre_des_pages: (monde, { role }, args) => {
    if (Object.keys(args).sort().join() !== 'p_dossier,p_jour,p_plafond,p_reserve' || typeof args.p_jour !== 'string') {
      throw new Error(`Faux PostgREST : rendre_des_pages(${JSON.stringify(args)}) n'est pas modélisé`)
    }
    if (role !== 'service') {
      throw new ErreurPostgrest({ code: '42501', message: 'permission denied for function rendre_des_pages', status: 403 })
    }
    const entier = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
    if (typeof args.p_dossier !== 'string' || !entier(args.p_reserve, 1, 3_000) || !entier(args.p_plafond, 1, 1_000_000)) {
      throw new ErreurPostgrest({ code: '22023', message: 'Une réservation se rend de 1 à 3000 pages.', status: 400 })
    }
    const pages = monde.pagesDuJour[args.p_dossier]
    const rendues = monde.pagesRenduesDuJour[args.p_dossier] ?? 0
    if (pages === undefined || rendues + Number(args.p_reserve) > Number(args.p_plafond)) return false
    monde.pagesDuJour[args.p_dossier] = Math.max(pages - Number(args.p_reserve), 0)
    monde.pagesRenduesDuJour[args.p_dossier] = rendues + Number(args.p_reserve)
    return true
  },
  // `adresse_de_reponse_du_dossier(p_dossier)` (migration `adresse_de_reponse`, en production, 323, MAIL-REPONSE-Q1) :
  // exécutable par le service seul, 42501 sinon ; l'adresse de réponse de la version courante des paramètres de facturation du
  // dossier — celle qu'aucune ne remplace —, ou nulle. La préparée 66 (`adresse_de_reponse_confirmee`, MAIL-REPONSE-Q2 (C)) en
  // change le sens, que le faux suit dès qu'une version porte l'état de son adresse : l'adresse EN VIGUEUR — on remonte la chaîne
  // depuis la courante tant que la version est « proposee » ; une chaîne toute proposée n'en a aucune.
  adresse_de_reponse_du_dossier: (monde, { role }, args) => {
    if (Object.keys(args).join() !== 'p_dossier') {
      throw new Error(`Faux PostgREST : adresse_de_reponse_du_dossier(${JSON.stringify(args)}) n'est pas modélisé`)
    }
    if (role !== 'service') {
      throw new ErreurPostgrest({ code: '42501', message: 'permission denied for function adresse_de_reponse_du_dossier', status: 403 })
    }
    return adresseEnVigueurDuFaux(monde, String(args.p_dossier))
  },
  // `adresse_de_reponse_de_l_envoi(p_dossier, p_expediteur)` (la préparée 66, PAS APPLIQUÉE, MAIL-REPONSE-Q2 (C)) : exécutable par
  // le service seul, 42501 sinon ; l'adresse proposée de la version courante si ce compte l'a posée, sinon l'adresse en vigueur.
  adresse_de_reponse_de_l_envoi: (monde, { role }, args) => {
    if (Object.keys(args).sort().join() !== 'p_dossier,p_expediteur') {
      throw new Error(`Faux PostgREST : adresse_de_reponse_de_l_envoi(${JSON.stringify(args)}) n'est pas modélisé`)
    }
    if (role !== 'service') {
      throw new ErreurPostgrest({ code: '42501', message: 'permission denied for function adresse_de_reponse_de_l_envoi', status: 403 })
    }
    const versions = (monde.base.parametres_facturation ?? []).filter((p) => p.dossier_id === args.p_dossier)
    const courante = versions.find((p) => !versions.some((s) => s.remplace_id === p.id))
    if (!courante) return null
    if (courante.adresse_de_reponse_etat === 'proposee' && courante.adresse_de_reponse_posee_par === args.p_expediteur) {
      return courante.adresse_de_reponse ?? null
    }
    return adresseEnVigueurDuFaux(monde, String(args.p_dossier))
  },
  // `plan_du_dossier(p_dossier_id)` (migration `plan_comptable_des_dossiers`, ligne 43) : AUX DROITS DE L'APPELANT
  // (ni `security definer`, ni réservée au service), son corps refuse en 42501 qui n'est pas admis au dossier — le rôle du
  // service compris, sans session : `admin_du_dossier` lit `auth.uid()`. Puis une ligne par rôle du catalogue, dans son
  // ordre : la ligne que le dossier règle (`monde.base.plan_comptable_dossier`), sinon le défaut — le `coalesce` du corps.
  plan_du_dossier: (monde, { utilisateur }, args) => {
    const dossierId = args.p_dossier_id
    if (typeof dossierId !== 'string' || Object.keys(args).length !== 1) {
      throw new Error(`Faux PostgREST : plan_du_dossier(${JSON.stringify(args)}) n'est pas modélisé`)
    }
    if (!adminDuDossier(monde, utilisateur, dossierId)) {
      throw new ErreurPostgrest({ code: '42501', message: 'Accès refusé à ce dossier.', status: 403 })
    }
    const regles = (monde.base.plan_comptable_dossier ?? []).filter((p) => p.dossier_id === dossierId)
    return [...ROLES_DE_LA_BASE].sort((a, b) => a.ordre - b.ordre).map((r) => {
      const p = regles.find((x) => x.role === r.role)
      return {
        role: r.role, compte: p?.compte ?? r.compteDefaut, libelle: p?.libelle ?? r.libelleDefaut,
        prefixe_auxiliaire: p?.prefixe_auxiliaire ?? r.prefixeAuxiliaireDefaut, origine: p?.origine ?? 'application',
      }
    })
  },
  // `deux_facteurs_satisfaits()` (migration `deux_facteurs_exiges`, PRÉPARÉE) : exécutable par authenticated et le
  // service, jamais par l'anonyme ; vraie sans compte ; fausse pour un jeton émis avant le retrait du second facteur du
  // compte ; sinon vraie sans exigence, ou sur un jeton `aal2`.
  deux_facteurs_satisfaits: (monde, { utilisateur, role, jeton }, args) => {
    if (Object.keys(args).length !== 0) throw new Error('Faux PostgREST : deux_facteurs_satisfaits ne prend aucun argument')
    if (role === 'anonyme') {
      throw new ErreurPostgrest({ code: '42501', message: 'permission denied for function deux_facteurs_satisfaits', status: 403 })
    }
    if (!utilisateur) return true
    if (jeton != null && monde.deuxFacteurs.jetonsAvantRetrait.includes(jeton)) return false
    return !monde.deuxFacteurs.exiges.includes(utilisateur) || (jeton != null && monde.deuxFacteurs.jetonsAal2.includes(jeton))
  },
  droits_sur_le_dossier: (monde, { utilisateur }, args) => droitsSurLeDossier(monde, utilisateur, args.p_dossier_id),
  // `modules_ouverts_du_dossier(p_dossier_id)` (migration `options_des_cabinets`, en production, OPT1) : exécutable par
  // authenticated, jamais par l'anonyme ; security definer ; au cabinet du dossier (`admin_du_dossier`) et à chacun de ses
  // accès client (`client_du_dossier(…, 'membre')`), sinon 42501 — un dossier inconnu aussi, sous les mêmes mots ; puis
  // les modules ouverts du cabinet du dossier, dans l'ordre de la liste fermée.
  modules_ouverts_du_dossier: (monde, { utilisateur, role }, args) => {
    if (Object.keys(args).join() !== 'p_dossier_id') {
      throw new Error(`Faux PostgREST : modules_ouverts_du_dossier(${JSON.stringify(args)}) n'est pas modélisé`)
    }
    if (role === 'anonyme') {
      throw new ErreurPostgrest({ code: '42501', message: 'permission denied for function modules_ouverts_du_dossier', status: 403 })
    }
    const dossierId = args.p_dossier_id
    if (dossierId == null || !(adminDuDossier(monde, utilisateur, dossierId) || clientDuDossier(monde, utilisateur, dossierId, 'membre'))) {
      throw new ErreurPostgrest({ code: '42501', message: 'Accès refusé à ce dossier.', status: 403 })
    }
    const dossier = (monde.base.dossiers ?? []).find((d) => d.id === dossierId)
    const fermes: readonly string[] = dossier ? monde.modulesFermes[String(dossier.cabinet_id)] ?? [] : MODULES_DE_LA_BASE
    return new TableauScalaire(MODULES_DE_LA_BASE.filter((m) => !fermes.includes(m)))
  },
  // `ventes_facturees_de_l_exercice(p_dossier_id, p_annee)` (migration `validation_des_ventes_facturees`) : exécutable
  // par le rôle du service SEUL — la migration la retire à `public`, `anon` et `authenticated`, et le relevé du catalogue
  // du 27/10/2026 le confirme —, aux droits de l'appelant. Rien pour une année nulle, ni pour un dossier qui n'a pas
  // basculé (`coalesce(ventes_par_les_factures, false)`) ; sinon, les sources en défaut de la période qui va de la
  // frontière des exercices validés (`frontiere_validation`, exclue) au 31 décembre de l'année, dans l'ordre de la base —
  // le jour, le genre, l'identifiant. Ce qu'elle juge en défaut, le scénario le pose (`monde.sourcesEnDefaut`).
  // `journaliser_relance_de_demande(...)` (migration `relance_des_demandes_par_email`, étape B3b, en production le 04/12/2026) : exécutable par
  // le rôle du service SEUL ; la ligne du journal « relance_demande » et la relance au canal « email » qui la cite, d'un
  // seul tenant, dans le dossier de la demande ; une demande inconnue ou d'un autre dossier, ou un destinataire, un objet
  // ou un auteur vides : 22023, rien d'écrit. Les deux écritures se journalisent comme celles du faux PostgREST.
  journaliser_relance_de_demande: (monde, { role }, args) => {
    if (role !== 'service') {
      throw new ErreurPostgrest({ code: '42501', message: 'permission denied for function journaliser_relance_de_demande', status: 403 })
    }
    const cles = ['p_dossier_id', 'p_demande_id', 'p_destinataire', 'p_objet', 'p_resend_id', 'p_envoye_par']
    if (Object.keys(args).sort().join() !== [...cles].sort().join()) {
      throw new Error(`Faux PostgREST : journaliser_relance_de_demande(${JSON.stringify(args)}) n'est pas modélisé`)
    }
    const demande = (monde.base.demandes_cabinet ?? []).find((d) => d.id === args.p_demande_id)
    if (!demande || demande.dossier_id !== args.p_dossier_id) {
      throw new ErreurPostgrest({ code: '22023', message: 'Cette demande n\'est pas une demande de ce dossier : la relance par e-mail ne s\'inscrit pas.', status: 400 })
    }
    const vide = (v: unknown) => typeof v !== 'string' || v.trim() === ''
    if (vide(args.p_destinataire) || vide(args.p_objet) || vide(args.p_envoye_par)) {
      throw new ErreurPostgrest({ code: '22023', message: 'Une relance par e-mail s\'inscrit avec son destinataire, son objet et son auteur.', status: 400 })
    }
    const email = {
      id: identifiantGenere(), dossier_id: demande.dossier_id, type: 'relance_demande', destinataire: args.p_destinataire,
      objet: args.p_objet, facture_id: null, resend_id: args.p_resend_id ?? null, envoye_par: args.p_envoye_par,
      created_at: new Date().toISOString(),
    }
    const relance = {
      id: identifiantGenere(), dossier_id: demande.dossier_id, demande_id: demande.id, canal: 'email', email_id: email.id,
      relancee_par: args.p_envoye_par, relancee_le: email.created_at,
    }
    ;(monde.base.emails_envoyes ??= []).push(email)
    monde.journal.push({ genre: 'ecriture', table: 'emails_envoyes', operation: 'insert', role })
    ;(monde.base.relances_demandes ??= []).push(relance)
    monde.journal.push({ genre: 'ecriture', table: 'relances_demandes', operation: 'insert', role })
    return relance
  },
  ventes_facturees_de_l_exercice: (monde, { role }, args) => {
    if (role !== 'service') {
      throw new ErreurPostgrest({ code: '42501', message: 'permission denied for function ventes_facturees_de_l_exercice', status: 403 })
    }
    const { p_dossier_id: dossierId, p_annee: annee } = args
    if (typeof dossierId !== 'string' || (annee !== null && !Number.isInteger(annee)) || Object.keys(args).length !== 2) {
      throw new Error(`Faux PostgREST : ventes_facturees_de_l_exercice(${JSON.stringify(args)}) n'est pas modélisé`)
    }
    const dossier = (monde.base.dossiers ?? []).find((d) => d.id === dossierId)
    if (annee === null || dossier?.ventes_par_les_factures !== true) return []
    const validees = (monde.base.exercices_valides ?? []).filter((e) => e.dossier_id === dossierId).map((e) => Number(e.annee))
    const frontiere = validees.length > 0 ? `${Math.max(...validees)}-12-31` : null
    const fin = `${String(annee)}-12-31`
    const rang = (genre: unknown) => RANG_DU_GENRE[String(genre)] ?? 3
    return monde.sourcesEnDefaut
      .filter((s) => s.dossier_id === dossierId && String(s.jour) <= fin && (frontiere === null || String(s.jour) > frontiere))
      .sort((a, b) => comparer(a.jour, b.jour) || rang(a.source) - rang(b.source) || comparer(a.source_id, b.source_id))
      .map((s) => Object.fromEntries(Object.entries(s).filter(([colonne]) => colonne !== 'dossier_id')))
  },
}

const PGRST116 = (n: number): ErreurFactice => ({
  code: 'PGRST116',
  message: 'JSON object requested, multiple (or no) rows returned',
  details: `The result contains ${n} rows`,
  status: 406,
})

interface Jointure {
  relation: string
  selection: Selection
  // Le sens de la clé étrangère, lue dans le schéma : `parent` — la table lue la cite, la ressource est une ligne ou null ;
  // `enfants` — elle cite la table lue, la ressource est une LISTE, vide quand rien ne la cite (VF9CQ1B : le mouvement d'une
  // ligne du brouillon embarque ses propres lignes).
  sens: 'parent' | 'enfants'
  // La colonne de la clé, dans l'enfant : la table lue pour un parent, la ressource pour des enfants.
  colonne: string
  // `relation!inner(…)` écarte la ligne sans elle (sans aucun enfant) ; `relation(…)` la garde, elle à null (ou une liste
  // vide) — la jointure à gauche de PostgREST (étape VF9C-Q1 : `lister_ecritures` lit la pièce de chaque ligne, une ligne
  // sans pièce comprise). Au premier niveau seulement : plus bas, elle n'est pas modélisée.
  interne: boolean
}

interface Selection {
  colonnes: string[] | '*'
  jointures: Jointure[]
}

/** Découpe sur les virgules de premier niveau : `pieces!inner(id, dossier_id)` est UNE entrée. */
function entreesDeSelection(texte: string): string[] {
  const out: string[] = []
  let profondeur = 0
  let courant = ''
  for (const c of texte) {
    if (c === '(') profondeur++
    if (c === ')') profondeur--
    if (c === ',' && profondeur === 0) { out.push(courant.trim()); courant = '' } else courant += c
  }
  if (courant.trim()) out.push(courant.trim())
  return out
}

function analyserSelection(s: Schema, table: string, texte: string, profondeur = 0): Selection {
  const colonnes: string[] = []
  const jointures: Jointure[] = []
  let tout = false
  for (const entree of entreesDeSelection(texte)) {
    if (entree === '*') { tout = true; continue }
    if (/^\w+$/.test(entree)) { colonnes.push(entree); continue }
    const jointure = /^(\w+)((?:!\w+)*)\(([\s\S]*)\)$/.exec(entree)
    if (jointure) {
      // Une ressource embarquée se rattache par LA clé étrangère entre les deux tables — lue dans le schéma, jamais
      // supposée —, dans un sens ou dans l'autre ; deux clés rendraient l'embarquement ambigu, ce que PostgREST refuse
      // (PGRST201), sauf sous un INDICE (`relation!indice(…)`, 22/12/2026 : la préparée 69 pose une seconde clé entre le
      // brouillon et les comptes bancaires) : le nom de la clé, ou sa colonne, comme PostgREST. `!inner` à part ; tout autre
      // modificateur, ou deux indices, n'est pas modélisé.
      const modificateurs = jointure[2].split('!').filter((m) => m !== '')
      const indices = modificateurs.filter((m) => m !== 'inner')
      if (indices.length > 1 || indices.includes('left')) throw new Error(`Faux PostgREST : « ${entree} », ses modificateurs ne sont pas modélisés`)
      const indice = indices[0]
      const vise = (r: RelationDuSchema) => indice === undefined || r.nom === indice || r.colonne === indice
      const versLeParent = s.relations.filter((r) => r.enfant === table && r.parent === jointure[1] && vise(r))
      const versLesEnfants = s.relations.filter((r) => r.enfant === jointure[1] && r.parent === table && vise(r))
      if (versLeParent.length + versLesEnfants.length === 0) {
        throw new Error(`Faux PostgREST : aucune clé entre « ${table} » et « ${jointure[1]} »${indice ? ` sous l'indice « ${indice} »` : ''} dans le schéma exporté`)
      }
      if (versLeParent.length + versLesEnfants.length > 1) {
        throw new Error(`Faux PostgREST : plusieurs clés entre « ${table} » et « ${jointure[1]} » — un embarquement ambigu, pas modélisé`)
      }
      const interne = modificateurs.includes('inner')
      if (interne && profondeur > 0) throw new Error(`Faux PostgREST : « ${entree} », une jointure interne imbriquée, n'est pas modélisée`)
      const [cle, sens] = versLeParent.length === 1 ? [versLeParent[0], 'parent' as const] : [versLesEnfants[0], 'enfants' as const]
      jointures.push({
        relation: jointure[1], selection: analyserSelection(s, jointure[1], jointure[3], profondeur + 1), sens, colonne: cle.colonne,
        interne,
      })
      continue
    }
    throw new Error(`Faux PostgREST : la sélection « ${entree} » n'est pas modélisée`)
  }
  return { colonnes: tout ? '*' : colonnes, jointures }
}

function projeter(ligne: Ligne, selection: Selection): Ligne {
  const sortie: Ligne = {}
  if (selection.colonnes === '*') Object.assign(sortie, ligne)
  else for (const c of selection.colonnes) sortie[c] = ligne[c] ?? null
  for (const j of selection.jointures) {
    const embarquee = ligne[j.relation]
    sortie[j.relation] = j.sens === 'enfants'
      ? (Array.isArray(embarquee) ? embarquee.map((e) => projeter(e as Ligne, j.selection)) : [])
      : embarquee && typeof embarquee === 'object' ? projeter(embarquee as Ligne, j.selection) : null
  }
  return sortie
}

/** La ressource embarquée est-elle là : une ligne, ou au moins un enfant. */
function presente(valeur: unknown): boolean {
  return Array.isArray(valeur) ? valeur.length > 0 : valeur != null
}

/** Une comparaison de PostgREST : un NULL ne compare jamais, un nombre se compare en nombre, le reste en texte. */
function comparer(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  const x = String(a)
  const y = String(b)
  return x < y ? -1 : x > y ? 1 : 0
}

function predicatComparaison(colonne: string, operateur: 'neq' | 'gt' | 'gte' | 'lt' | 'lte', valeur: unknown): Predicat {
  return (ligne) => {
    const v = ligne[colonne]
    if (v == null || valeur == null) return false
    const c = comparer(v, valeur)
    if (operateur === 'neq') return c !== 0
    if (operateur === 'gt') return c > 0
    if (operateur === 'gte') return c >= 0
    if (operateur === 'lt') return c < 0
    return c <= 0
  }
}

/**
 * `like` / `ilike` : `%` (ou `*`, que PostgREST admet dans une adresse, sans échappement) pour une suite, `_` pour un caractère ;
 * la barre oblique inverse, le caractère d'échappement de LIKE par défaut, rend le suivant littéral (SECU5-Q1) — sauf `*`, que
 * PostgREST a déjà changé en `%`, qui devient un `%` littéral.
 */
function predicatMotif(colonne: string, motif: string, casse: boolean): Predicat {
  const litteral = (c: string) => c.replace(/[.+?^${}()|[\]\\*]/g, '\\$&')
  const caracteres = [...motif.replace(/\*/g, '%')]
  let corps = ''
  for (let i = 0; i < caracteres.length; i += 1) {
    const c = caracteres[i]
    if (c === '\\' && i + 1 < caracteres.length) { i += 1; corps += litteral(caracteres[i]); continue }
    corps += c === '%' ? '.*' : c === '_' ? '.' : litteral(c)
  }
  const expression = new RegExp(`^${corps}$`, casse ? 's' : 'is')
  return (ligne) => typeof ligne[colonne] === 'string' && expression.test(ligne[colonne] as string)
}

/** Un filtre : sur la ligne lue (`relation` nulle), ou sur une ressource qu'elle embarque (`pieces.dossier_id`). */
interface Filtre { texte: string; relation: string | null; predicat: Predicat }

// UN FILTRE SUR UNE RESSOURCE EMBARQUÉE S'APPLIQUE À ELLE, COMME DANS PostgREST (faux-clients#2, 01/01/2027). Le parent qui ne le
// remplit pas la perd — nulle pour un parent, ses enfants filtrés pour une liste — et reste ; seule la jointure `!inner` l'écarte
// ensuite, faute de ressource (`lire`). Le faux écartait le parent sous toute jointure : un oubli de `!inner` dans une fonction, qui
// lit alors en production des lignes qu'elle croyait écartées (celles d'un autre dossier, sous la clé du service), passait au vert.
function surColonne(colonne: string, fabrique: (c: string) => Predicat): { relation: string | null; predicat: Predicat } {
  const point = colonne.indexOf('.')
  if (point < 0) return { relation: null, predicat: fabrique(colonne) }
  return { relation: colonne.slice(0, point), predicat: fabrique(colonne.slice(point + 1)) }
}

export interface ReponseBase {
  data: unknown
  error: ErreurFactice | null
  count: number | null
  status: number
  statusText: string
}

interface ContexteClient {
  monde: Monde
  role: Role
  utilisateur: string | null
  refus: ErreurFactice | null
  /** Le jeton porteur d'un compte connecté : son niveau (`aal1`, `aal2`) se lit dans `monde.deuxFacteurs`. */
  jeton?: string | null
}

/** Une requête PostgREST que l'on CONSTRUIT puis qu'on attend : elle part au `then`, comme la vraie. */
class RequeteFactice {
  private operation: Operation = 'select'
  private colonnes = '*'
  private compte = false
  private tete = false
  private readonly filtres: Filtre[] = []
  private readonly ordres: { colonne: string; croissant: boolean; nullsEnPremier: boolean | undefined }[] = []
  private plage: [number, number] | null = null
  private limite: number | null = null
  private unique: 'une' | 'au-plus-une' | null = null
  private valeurs: Ligne[] = []
  private surConflit: string[] | null = null
  private ignorerDoublons = false
  private retour: string | null = null
  private readonly table: string
  private readonly contexte: ContexteClient

  constructor(table: string, contexte: ContexteClient) {
    this.table = table
    this.contexte = contexte
  }

  select(colonnes = '*', options?: { count?: string; head?: boolean }) {
    if (this.operation !== 'select') {
      this.retour = colonnes
      return this
    }
    if (options?.count !== undefined && options.count !== 'exact') {
      throw new Error(`Faux PostgREST : count « ${options.count} » n'est pas modélisé`)
    }
    this.colonnes = colonnes
    this.compte = options?.count === 'exact'
    this.tete = options?.head === true
    return this
  }

  insert(valeurs: Ligne | Ligne[], options?: Record<string, unknown>) {
    if (options && Object.keys(options).length > 0) throw new Error('Faux PostgREST : options d’insertion non modélisées')
    this.operation = 'insert'
    this.valeurs = Array.isArray(valeurs) ? valeurs : [valeurs]
    return this
  }

  upsert(valeurs: Ligne | Ligne[], options?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.operation = 'upsert'
    this.valeurs = Array.isArray(valeurs) ? valeurs : [valeurs]
    this.surConflit = options?.onConflict ? options.onConflict.split(',').map((c) => c.trim()) : null
    this.ignorerDoublons = options?.ignoreDuplicates === true
    return this
  }

  update(valeurs: Ligne) {
    this.operation = 'update'
    this.valeurs = [valeurs]
    return this
  }

  delete() {
    this.operation = 'delete'
    return this
  }

  private filtre(texte: string, { relation, predicat }: { relation: string | null; predicat: Predicat }) {
    this.filtres.push({ texte, relation, predicat })
    return this
  }

  eq(colonne: string, valeur: unknown) { return this.filtre(`eq ${colonne} ${String(valeur)}`, surColonne(colonne, (c) => predicatEq(c, valeur))) }
  neq(colonne: string, valeur: unknown) { return this.filtre(`neq ${colonne} ${String(valeur)}`, surColonne(colonne, (c) => predicatComparaison(c, 'neq', valeur))) }
  gt(colonne: string, valeur: unknown) { return this.filtre(`gt ${colonne} ${String(valeur)}`, surColonne(colonne, (c) => predicatComparaison(c, 'gt', valeur))) }
  gte(colonne: string, valeur: unknown) { return this.filtre(`gte ${colonne} ${String(valeur)}`, surColonne(colonne, (c) => predicatComparaison(c, 'gte', valeur))) }
  lt(colonne: string, valeur: unknown) { return this.filtre(`lt ${colonne} ${String(valeur)}`, surColonne(colonne, (c) => predicatComparaison(c, 'lt', valeur))) }
  lte(colonne: string, valeur: unknown) { return this.filtre(`lte ${colonne} ${String(valeur)}`, surColonne(colonne, (c) => predicatComparaison(c, 'lte', valeur))) }
  in(colonne: string, valeurs: readonly unknown[]) { return this.filtre(`in ${colonne} ${valeurs.map(String).join(',')}`, surColonne(colonne, (c) => predicatIn(c, valeurs))) }
  is(colonne: string, valeur: unknown) { return this.filtre(`is ${colonne} ${String(valeur)}`, surColonne(colonne, (c) => predicatIs(c, valeur))) }
  not(colonne: string, operateur: string, valeur: unknown) { return this.filtre(`not ${colonne} ${operateur} ${String(valeur)}`, surColonne(colonne, (c) => predicatNot(c, operateur, valeur))) }
  or(expression: string) { return this.filtre(`or ${expression}`, { relation: null, predicat: predicatOr(expression) }) }
  like(colonne: string, motif: string) { return this.filtre(`like ${colonne} ${motif}`, surColonne(colonne, (c) => predicatMotif(c, motif, true))) }
  ilike(colonne: string, motif: string) { return this.filtre(`ilike ${colonne} ${motif}`, surColonne(colonne, (c) => predicatMotif(c, motif, false))) }

  order(colonne: string, options?: { ascending?: boolean; nullsFirst?: boolean }) {
    this.ordres.push({ colonne, croissant: options?.ascending !== false, nullsEnPremier: options?.nullsFirst })
    return this
  }

  range(debut: number, fin: number) {
    this.plage = [debut, fin]
    return this
  }

  limit(n: number) {
    this.limite = n
    return this
  }

  single() {
    this.unique = 'une'
    return this
  }

  maybeSingle() {
    this.unique = 'au-plus-une'
    return this
  }

  then<A = ReponseBase, B = never>(
    accepte?: ((r: ReponseBase) => A | PromiseLike<A>) | null,
    rejette?: ((e: unknown) => B | PromiseLike<B>) | null,
  ): Promise<A | B> {
    return Promise.resolve().then(() => this.executer()).then(accepte, rejette)
  }

  private lignes(): Ligne[] {
    const { monde } = this.contexte
    if (!schema(monde).cles.has(this.table)) {
      throw new ErreurPostgrest({ code: 'PGRST205', message: `Could not find the table 'public.${this.table}' in the schema cache`, status: 404 })
    }
    // `receptions_reservees` (EDGE-Q2) vit dans `monde.receptionsReservees`, que les deux fonctions de la migration tiennent :
    // le service la LIT (le contrôle final de la migration lui garantit SELECT) pour distinguer une réservation achevée d'une
    // réservation en cours ; il ne l'écrit que par ces fonctions, et une écriture directe n'est pas modélisée.
    if (this.table === 'receptions_reservees') {
      if (this.operation !== 'select') {
        throw new Error('Faux PostgREST : une écriture directe de « receptions_reservees » n\'est pas modélisée (les fonctions de la migration seules)')
      }
      return Object.entries(monde.receptionsReservees).map(([empreinte, r]) => ({
        empreinte,
        dossier_id: r.dossier,
        reservee_le: new Date(r.reserveeLe).toISOString(),
        achevee_le: r.acheveeLe === null ? null : new Date(r.acheveeLe).toISOString(),
      }))
    }
    return (monde.base[this.table] ??= [])
  }

  private executer(): ReponseBase {
    const { monde, role, utilisateur, refus } = this.contexte
    if (this.operation === 'select') {
      monde.journal.push({ genre: 'lecture', table: this.table, role, filtres: this.filtres.map((f) => f.texte) })
    } else {
      monde.journal.push({ genre: 'ecriture', table: this.table, operation: this.operation, role })
    }
    if (refus) return echec(refus)
    const trouvee = panneEtSonMoment(monde, (p) => 'table' in p && p.table === this.table && (p.operation ?? this.operation) === this.operation)
    // Une demande sans réponse reste pendante : la promesse que `then` enchaîne ne se résout jamais (`sansReponse`).
    if (trouvee?.sansReponse) return new Promise<never>(() => {}) as unknown as ReponseBase
    if (trouvee && !trouvee.apresEcriture) return echec(trouvee.erreur)
    if (trouvee) {
      // L'écriture passe, sa réponse se perd : ce qu'elle a écrit reste, la fonction reçoit l'erreur (`apresEcriture`). Sous le
      // jeton d'un utilisateur, la même garde que le chemin ordinaire : aucune RLS d'écriture n'est modélisée (jourb-9#4).
      if (this.operation !== 'select' && role !== 'service') {
        throw new Error(`Faux PostgREST : une écriture de « ${this.table} » avec le jeton d'un utilisateur n'est pas modélisée`)
      }
      try {
        if (this.operation !== 'select') this.ecrire()
      } catch (e) {
        if (!(e instanceof ErreurPostgrest)) throw e
      }
      return echec(trouvee.erreur)
    }
    try {
      if (this.operation === 'select') return this.lire(role, utilisateur)
      if (role !== 'service') {
        throw new Error(`Faux PostgREST : une écriture de « ${this.table} » avec le jeton d'un utilisateur n'est pas modélisée`)
      }
      return this.ecrire()
    } catch (e) {
      if (e instanceof ErreurPostgrest) return echec(e.erreur)
      throw e
    }
  }

  private lire(role: Role, utilisateur: string | null): ReponseBase {
    const { monde } = this.contexte
    const selection = analyserSelection(schema(monde), this.table, this.colonnes)
    let lignes = this.lignes().map((l) => this.embarquer({ ...l }, selection))
    if (role !== 'service') {
      const politique = POLITIQUES_LECTURE[this.table]
      if (!politique) throw new Error(`Faux PostgREST : la RLS de « ${this.table} » n'est pas modélisée pour un jeton d'utilisateur`)
      lignes = lignes.filter((l) => politique(l, role === 'authentifie' ? utilisateur : null, monde))
    }
    for (const f of this.filtres) {
      if (f.relation === null) { lignes = lignes.filter((l) => f.predicat(l)); continue }
      const relation = f.relation
      if (!selection.jointures.some((j) => j.relation === relation)) {
        throw new Error(`Faux PostgREST : le filtre « ${f.texte} » vise « ${relation} », que la sélection n’embarque pas`)
      }
      // La ressource perd ce qui ne remplit pas le filtre ; le parent reste (surColonne).
      for (const l of lignes) {
        const embarquee = l[relation]
        l[relation] = Array.isArray(embarquee)
          ? embarquee.filter((e) => f.predicat(e as Ligne))
          : embarquee != null && f.predicat(embarquee as Ligne) ? embarquee : null
      }
    }
    for (const j of selection.jointures) if (j.interne) lignes = lignes.filter((l) => presente(l[j.relation]))
    const total = lignes.length
    lignes = this.trier(lignes)
    if (this.plage) lignes = lignes.slice(this.plage[0], this.plage[1] + 1)
    if (this.limite !== null) lignes = lignes.slice(0, this.limite)
    lignes = lignes.slice(0, monde.maxLignes)
    const rendues = lignes.map((l) => projeter(l, selection))
    return this.rendre(this.tete ? null : rendues, this.compte ? total : null, 200)
  }

  /** Attache à la ligne chaque ressource que la sélection embarque, à toute profondeur : son parent, ou ses enfants. */
  private embarquer(ligne: Ligne, selection: Selection): Ligne {
    for (const j of selection.jointures) {
      const table = this.contexte.monde.base[j.relation] ?? []
      if (j.sens === 'parent') {
        const parent = table.find((p) => p.id === ligne[j.colonne])
        ligne[j.relation] = parent ? this.embarquer({ ...parent }, j.selection) : null
      } else {
        ligne[j.relation] = ligne.id == null ? [] : table.filter((e) => e[j.colonne] === ligne.id).map((e) => this.embarquer({ ...e }, j.selection))
      }
    }
    return ligne
  }

  private trier(lignes: Ligne[]): Ligne[] {
    return trierLignes(lignes, this.ordres)
  }

  private rendre(lignes: Ligne[] | null, compte: number | null, status: number): ReponseBase {
    if (this.unique === null) return { data: lignes, error: null, count: compte, status, statusText: 'OK' }
    const liste = lignes ?? []
    if (liste.length > 1 || (this.unique === 'une' && liste.length === 0)) return echec(PGRST116(liste.length))
    return { data: liste[0] ?? null, error: null, count: compte, status, statusText: 'OK' }
  }

  private cle(): string[] {
    return schema(this.contexte.monde).cles.get(this.table) ?? []
  }

  private memeCle(a: Ligne, b: Ligne, colonnes: string[]): boolean {
    return colonnes.length > 0 && colonnes.every((c) => a[c] != null && a[c] === b[c])
  }

  private doublon(ligne: Ligne, existantes: Ligne[]): ErreurFactice | null {
    const contraintes = [this.cle(), ...(this.contexte.monde.uniques[this.table] ?? [])]
    for (const contrainte of contraintes) {
      const colonnes = Array.isArray(contrainte) ? contrainte : contrainte.colonnes
      if (existantes.some((e) => e !== ligne && this.memeCle(e, ligne, colonnes))) {
        if (!Array.isArray(contrainte)) {
          // Ce que PostgREST rend d'un 23505 (409, le message et le détail de Postgres tels quels), relevé sur une réplique le
          // 24/12/2026 : le nom de la contrainte dans `message`, les valeurs de la clé dans `details`.
          return {
            code: '23505',
            message: `duplicate key value violates unique constraint "${contrainte.nom}"`,
            details: `Key (${colonnes.join(', ')})=(${colonnes.map((c) => String(ligne[c])).join(', ')}) already exists.`,
            status: 409,
          }
        }
        return {
          code: '23505',
          message: `duplicate key value violates unique constraint "${this.table}_${colonnes.join('_')}_key"`,
          details: `Key (${colonnes.join(', ')}) already exists.`,
          status: 409,
        }
      }
    }
    return null
  }

  /** Les clés étrangères de la ligne : chaque valeur non nulle doit désigner une ligne qui existe. */
  private referencesManquantes(ligne: Ligne): ErreurFactice | null {
    const { monde } = this.contexte
    for (const r of schema(monde).relations.filter((rel) => rel.enfant === this.table)) {
      const valeur = ligne[r.colonne]
      if (valeur == null) continue
      const existe = r.parent === 'auth.users'
        ? monde.comptes.some((c) => c.id === valeur)
        : r.parent.includes('.') || (monde.base[r.parent] ?? []).some((p) => p[(schema(monde).cles.get(r.parent) ?? ['id'])[0]] === valeur)
      if (!existe) {
        return {
          code: '23503',
          message: `insert or update on table "${this.table}" violates foreign key constraint "${r.nom}"`,
          details: `Key (${r.colonne})=(${String(valeur)}) is not present in table "${r.parent}".`,
          status: 409,
        }
      }
    }
    return null
  }

  private ecrire(): ReponseBase {
    const { monde } = this.contexte
    // Une écriture n'embarque rien : un filtre sur une ressource embarquée n'y a pas de sens (faux-clients#2). Hier il ne visait
    // aucune ligne, en silence ; il se lirait aujourd'hui sur la ligne elle-même — une forme non modélisée se signale.
    const embarque = this.filtres.find((f) => f.relation !== null)
    if (embarque) throw new Error(`Faux PostgREST : le filtre « ${embarque.texte} » sur une ressource embarquée, dans une écriture, n'est pas modélisé`)
    const lignes = this.lignes()
    let touchees: Ligne[] = []
    if (this.operation === 'insert' || this.operation === 'upsert') {
      // Tout ou rien : les lignes se jugent toutes avant que la première ne s'écrive, comme dans une instruction SQL.
      const cle = this.surConflit ?? this.cle()
      const ajoutees: Ligne[] = []
      const misesAJour: { ligne: Ligne; valeur: Ligne }[] = []
      for (const valeur of this.valeurs) {
        const existante = this.operation === 'upsert' ? [...lignes, ...ajoutees].find((l) => this.memeCle(l, valeur, cle)) : undefined
        if (existante) {
          if (!this.ignorerDoublons) misesAJour.push({ ligne: existante, valeur })
          continue
        }
        const complete: Ligne = { ...(monde.defauts[this.table]?.(valeur) ?? {}), ...valeur }
        if (this.cle().length === 1 && this.cle()[0] === 'id' && complete.id == null) complete.id = identifiantGenere()
        const faute = this.doublon(complete, [...lignes, ...ajoutees]) ?? this.referencesManquantes(complete)
        if (faute) return echec(faute)
        ajoutees.push(complete)
      }
      for (const { ligne, valeur } of misesAJour) Object.assign(ligne, valeur)
      lignes.push(...ajoutees)
      touchees = [...misesAJour.map((m) => m.ligne), ...ajoutees]
    } else if (this.operation === 'update') {
      const cibles = lignes.filter((l) => this.filtres.every((f) => f.predicat(l)))
      for (const l of cibles) {
        const apres = { ...l, ...this.valeurs[0] }
        const faute = this.doublon(apres, lignes.filter((x) => x !== l)) ?? this.referencesManquantes(apres)
        if (faute) return echec(faute)
      }
      for (const l of cibles) Object.assign(l, this.valeurs[0])
      touchees = cibles
    } else {
      const cibles = lignes.filter((l) => this.filtres.every((f) => f.predicat(l)))
      const faute = supprimer(monde, this.table, cibles)
      if (faute) return echec(faute)
      touchees = cibles
    }
    if (this.retour === null) return { data: null, error: null, count: null, status: this.operation === 'insert' ? 201 : 204, statusText: 'OK' }
    const selection = analyserSelection(schema(this.contexte.monde), this.table, this.retour)
    return this.rendre(touchees.map((l) => projeter(l, selection)), null, 200)
  }
}

interface Ordre { colonne: string; croissant: boolean; nullsEnPremier: boolean | undefined }

/** Le tri de PostgREST, colonne après colonne : NULLS LAST en ordre croissant, NULLS FIRST en ordre décroissant. */
function trierLignes(lignes: Ligne[], ordres: readonly Ordre[]): Ligne[] {
  if (ordres.length === 0) return lignes
  return [...lignes].sort((a, b) => {
    for (const o of ordres) {
      const x = a[o.colonne]
      const y = b[o.colonne]
      if (x == null && y == null) continue
      // Postgres : NULLS LAST en ordre croissant, NULLS FIRST en ordre décroissant, sauf demande contraire.
      const nullsEnPremier = o.nullsEnPremier ?? !o.croissant
      if (x == null) return nullsEnPremier ? -1 : 1
      if (y == null) return nullsEnPremier ? 1 : -1
      const c = comparer(x, y)
      if (c !== 0) return o.croissant ? c : -c
    }
    return 0
  })
}

/**
 * L'appel d'une fonction SQL (`rpc`), qui part au `then` comme la vraie requête. Le résultat d'une fonction qui rend des
 * LIGNES se trie, se tranche et se compte comme une table — PostgREST lui applique `order`, `range`, `limit`, le compte
 * annoncé (`count: "exact"`) et son plafond de lignes (« Max rows ») sans le dire. Sur une fonction qui rend une valeur,
 * rien de cela n'est modélisé : demandé, il LÈVE.
 */
class AppelFactice {
  private readonly ordres: Ordre[] = []
  private plage: [number, number] | null = null
  private limite: number | null = null
  private readonly nom: string
  private readonly args: Record<string, unknown>
  private readonly compte: boolean
  private readonly contexte: ContexteClient

  constructor(nom: string, args: Record<string, unknown>, compte: boolean, contexte: ContexteClient) {
    this.nom = nom
    this.args = args
    this.compte = compte
    this.contexte = contexte
  }

  order(colonne: string, options?: { ascending?: boolean; nullsFirst?: boolean }) {
    this.ordres.push({ colonne, croissant: options?.ascending !== false, nullsEnPremier: options?.nullsFirst })
    return this
  }

  range(debut: number, fin: number) {
    this.plage = [debut, fin]
    return this
  }

  limit(n: number) {
    this.limite = n
    return this
  }

  then<A = ReponseBase, B = never>(
    accepte?: ((r: ReponseBase) => A | PromiseLike<A>) | null,
    rejette?: ((e: unknown) => B | PromiseLike<B>) | null,
  ): Promise<A | B> {
    return Promise.resolve().then(() => this.executer()).then(accepte, rejette)
  }

  private executer(): ReponseBase {
    const { monde, role, utilisateur, refus, jeton } = this.contexte
    monde.journal.push({ genre: 'rpc', nom: this.nom, role })
    if (refus) return echec(refus)
    const panne = panneDe(monde, (p) => 'rpc' in p && p.rpc === this.nom)
    if (panne) return echec(panne)
    const corps = FONCTIONS_SQL[this.nom]
    if (!corps) throw new Error(`Faux PostgREST : la fonction SQL « ${this.nom} » n'est pas modélisée`)
    let rendu: unknown
    try {
      rendu = corps(monde, { utilisateur, role, jeton }, this.args)
    } catch (e) {
      if (e instanceof ErreurPostgrest) return echec(e.erreur)
      throw e
    }
    // Un tableau SCALAIRE (`returns text[]`) est une valeur, pas des lignes : PostgREST ne le tronque pas.
    if (rendu instanceof TableauScalaire) {
      if (this.ordres.length > 0 || this.plage || this.limite !== null || this.compte) {
        throw new Error(`Faux PostgREST : un tri, une tranche ou un compte sur « ${this.nom} », qui ne rend pas de lignes`)
      }
      return { data: [...rendu.valeurs], error: null, count: null, status: 200, statusText: 'OK' }
    }
    if (!Array.isArray(rendu)) {
      if (this.ordres.length > 0 || this.plage || this.limite !== null || this.compte) {
        throw new Error(`Faux PostgREST : un tri, une tranche ou un compte sur « ${this.nom} », qui ne rend pas de lignes`)
      }
      return { data: rendu, error: null, count: null, status: 200, statusText: 'OK' }
    }
    const total = rendu.length
    let lignes = trierLignes(rendu as Ligne[], this.ordres)
    if (this.plage) lignes = lignes.slice(this.plage[0], this.plage[1] + 1)
    if (this.limite !== null) lignes = lignes.slice(0, this.limite)
    lignes = lignes.slice(0, monde.maxLignes)
    return { data: lignes, error: null, count: this.compte ? total : null, status: 200, statusText: 'OK' }
  }
}

/** Une erreur de PostgREST, levée là où le calcul la découvre et rendue en `{ error }` comme la vraie. */
class ErreurPostgrest {
  readonly erreur: ErreurFactice
  constructor(erreur: ErreurFactice) {
    this.erreur = erreur
  }
}

function echec(erreur: ErreurFactice): ReponseBase {
  return { data: null, error: { ...erreur }, count: null, status: erreur.status ?? 400, statusText: 'Erreur' }
}

/**
 * Une suppression, avec ce que les clés étrangères en font : refusée (23503) si un enfant la désigne sans règle, en
 * cascade, ou en remettant le lien à NULL. Tout ou rien, comme dans Postgres : rien ne change si un refus apparaît.
 */
function supprimer(monde: Monde, table: string, cibles: Ligne[]): ErreurFactice | null {
  const aSupprimer = new Map<string, Set<Ligne>>()
  const aVider: { ligne: Ligne; colonne: string }[] = []
  const parcourir = (t: string, lignes: Ligne[]): ErreurFactice | null => {
    const deja = aSupprimer.get(t) ?? new Set<Ligne>()
    aSupprimer.set(t, deja)
    const nouvelles = lignes.filter((l) => !deja.has(l))
    for (const l of nouvelles) deja.add(l)
    const pk = (schema(monde).cles.get(t) ?? ['id'])[0]
    for (const r of schema(monde).relations.filter((rel) => rel.parent === t)) {
      const enfants = (monde.base[r.enfant] ?? []).filter((e) => nouvelles.some((l) => e[r.colonne] != null && e[r.colonne] === l[pk]))
      if (enfants.length === 0) continue
      if (r.aLaSuppression === 'bloque') {
        return {
          code: '23503',
          message: `update or delete on table "${t}" violates foreign key constraint "${r.nom}" on table "${r.enfant}"`,
          details: `Key is still referenced from table "${r.enfant}".`,
          status: 409,
        }
      }
      if (r.aLaSuppression === 'met_a_null') {
        for (const e of enfants) aVider.push({ ligne: e, colonne: r.colonne })
        continue
      }
      const faute = parcourir(r.enfant, enfants)
      if (faute) return faute
    }
    return null
  }
  const faute = parcourir(table, cibles)
  if (faute) return faute
  for (const { ligne, colonne } of aVider) ligne[colonne] = null
  for (const [t, lignes] of aSupprimer) monde.base[t] = (monde.base[t] ?? []).filter((l) => !lignes.has(l))
  return null
}

// ── L'AUTHENTIFICATION ───────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Le jeton que le service d'authentification lit dans un en-tête : `Bearer <jeton>` (ou `bearer`), séparés par UNE
 * espace, sans blanc final — la forme que GoTrue extrait (`^(?:B|b)earer (\S+$)`, dépôt public supabase/auth).
 */
export function jetonPorteur(entete: string | null | undefined): string | null {
  return /^(?:B|b)earer (\S+)$/.exec(entete ?? '')?.[1] ?? null
}

function utilisateurDe(monde: Monde, jeton: string | null): Compte | null {
  const id = jeton ? monde.sessions[jeton] : undefined
  return id ? monde.comptes.find((c) => c.id === id) ?? null : null
}

function serviceAuthentification(monde: Monde, contexte: { cle: 'publiable' | 'secrete' | 'inconnue'; autorisation: string | null }) {
  const reponseCompte = (compte: Compte | null, erreur: ErreurFactice | null) =>
    ({ data: { user: compte ? { id: compte.id, email: compte.email, aud: 'authenticated', role: 'authenticated' } : null }, error: erreur })
  const refusAdmin = { status: 403, code: 'not_admin', message: 'User not allowed' }
  const admin = <T>(operation: 'createUser' | 'listUsers' | 'updateUserById' | 'getUserById' | 'deleteUser', faire: () => T) => {
    monde.journal.push({ genre: 'comptes', operation })
    if (contexte.cle !== 'secrete') return { data: { user: null, users: [] }, error: refusAdmin }
    const trouvee = panneEtSonMoment(monde, (p) => 'auth' in p && p.auth === operation)
    if (trouvee?.sansReponse) return new Promise<never>(() => {}) as unknown as T
    if (trouvee && trouvee.apresEcriture) faire()
    if (trouvee) return { data: { user: null, users: [] }, error: trouvee.erreur }
    return faire()
  }
  return {
    // Sans argument, la session vient de l'en-tête `Authorization` que le client porte (`hasCustomAuthorizationHeader`
    // d'auth-js) ; sans en-tête ni session, auth-js rend « Auth session missing! » sans rien demander au service.
    getUser: async (jwt?: string) => {
      if (!jwt && !contexte.autorisation) {
        return reponseCompte(null, { message: 'Auth session missing!', status: 400, code: 'session_missing' })
      }
      if (contexte.cle === 'inconnue') return reponseCompte(null, { message: 'Invalid API key', status: 401 })
      const jeton = jwt ?? jetonPorteur(contexte.autorisation)
      const panne = panneDe(monde, (p) => 'auth' in p && p.auth === 'getUser')
      const compte = panne ? null : utilisateurDe(monde, jeton)
      monde.journal.push({ genre: 'session', utilisateur: compte?.id ?? null })
      if (panne) return reponseCompte(null, panne)
      if (!compte) return reponseCompte(null, { message: 'invalid JWT: unable to parse or verify signature', status: 403, code: 'bad_jwt' })
      return reponseCompte(compte, null)
    },
    admin: {
      // Dans l'ordre d'`adminUserCreate` (supabase/auth) : l'adresse d'abord, puis le mot de passe, sous la règle du monde.
      // Les erreurs sont les VRAIES classes d'auth-js, celles que le SDK déployé rend : `code`, `status` et `reasons` s'y
      // lisent comme en production — 422 pour l'adresse déjà inscrite COMME pour le mot de passe refusé.
      createUser: async (attributs: { email?: string; password?: string; email_confirm?: unknown }) => admin('createUser', () => {
        const email = String(attributs.email ?? '').toLowerCase()
        if (monde.comptes.some((c) => c.email.toLowerCase() === email)) {
          return reponseCompte(null, new AuthApiError('A user with this email address has already been registered', 422, 'email_exists'))
        }
        if (typeof attributs.password === 'string' && attributs.password !== '') {
          const jugement = jugementDuService(attributs.password, monde.regleDesMotsDePasse)
          if (!jugement.admis) {
            return reponseCompte(null, jugement.code === 'weak_password'
              ? new AuthWeakPasswordError(jugement.message, jugement.statut, jugement.raisons)
              : new AuthApiError(jugement.message, jugement.statut, jugement.code))
          }
        }
        const compte = { id: identifiantGenere(), email }
        monde.comptes.push(compte)
        // L'adresse confirmée ou non à la création (`email_confirm`, filet du 01/01/2027) : créé sans elle, le compte naît non
        // confirmé, et sa connexion se refuse (« Email not confirmed ») sans qu'aucun e-mail ne parte. Seul ce booléen se note.
        ;(monde.notes.adressesConfirmeesALaCreation ??= []).push({ email, confirmee: attributs.email_confirm === true })
        return reponseCompte(compte, null)
      }),
      listUsers: async (options?: { page?: number; perPage?: number }) => admin('listUsers', () => {
        const parPage = options?.perPage ?? 50
        const page = options?.page ?? 1
        const users = monde.comptes.slice((page - 1) * parPage, page * parPage).map((c) => ({ id: c.id, email: c.email }))
        return { data: { users, aud: 'authenticated' }, error: null }
      }),
      updateUserById: async (id: string) => admin('updateUserById', () => {
        const compte = monde.comptes.find((c) => c.id === id) ?? null
        return compte ? reponseCompte(compte, null) : reponseCompte(null, { status: 404, code: 'user_not_found', message: 'User not found' })
      }),
      getUserById: async (id: string) => admin('getUserById', () => {
        const compte = monde.comptes.find((c) => c.id === id) ?? null
        return compte ? reponseCompte(compte, null) : reponseCompte(null, { status: 404, code: 'user_not_found', message: 'User not found' })
      }),
      // Le retrait d'un compte (`DELETE /admin/users/{id}`), qui rend le compte retiré ; un identifiant inconnu, 404.
      deleteUser: async (id: string) => admin('deleteUser', () => {
        const indice = monde.comptes.findIndex((c) => c.id === id)
        if (indice < 0) return reponseCompte(null, { status: 404, code: 'user_not_found', message: 'User not found' })
        const [compte] = monde.comptes.splice(indice, 1)
        return reponseCompte(compte, null)
      }),
    },
  }
}

// ── LE CLIENT SUPABASE ───────────────────────────────────────────────────────────────────────────────────────────────

/** Le rôle sous lequel PostgREST sert une requête : la clé, puis le jeton porteur s'il y en a un. */
function contexteDe(monde: Monde, cle: 'publiable' | 'secrete' | 'inconnue', autorisation: string | null): ContexteClient {
  if (cle === 'inconnue') return { monde, role: 'refuse', utilisateur: null, refus: { message: 'Invalid API key', status: 401 } }
  if (cle === 'secrete') {
    if (autorisation) throw new Error('Faux client : la clé secrète AVEC un jeton d’utilisateur n’est pas modélisée')
    return { monde, role: 'service', utilisateur: null, refus: null }
  }
  if (!autorisation) return { monde, role: 'anonyme', utilisateur: null, refus: null }
  const compte = utilisateurDe(monde, jetonPorteur(autorisation))
  if (!compte) return { monde, role: 'refuse', utilisateur: null, refus: { code: 'PGRST301', message: 'JWT invalide', status: 401 } }
  return { monde, role: 'authentifie', utilisateur: compte.id, refus: null, jeton: jetonPorteur(autorisation) }
}

function clientSupabase(monde: Monde, env: Environnement, url: unknown, cleRecue: unknown, options: unknown) {
  if (!url) throw new Error('supabaseUrl is required.')
  if (url !== env.SUPABASE_URL) throw new Error(`Faux client : un client vers « ${String(url)} », qui n'est pas le projet d'essai`)
  if (!cleRecue) throw new Error('supabaseKey is required.')
  const entetes = (options as { global?: { headers?: Record<string, string> } } | undefined)?.global?.headers ?? {}
  const autorisation = Object.entries(entetes).find(([nom]) => nom.toLowerCase() === 'authorization')?.[1] ?? null
  const cle = cleRecue === CLE_SECRETE ? 'secrete' : cleRecue === CLE_PUBLIABLE ? 'publiable' : 'inconnue'
  monde.journal.push({ genre: 'client', cle, porteur: autorisation !== null })
  const contexte = () => contexteDe(monde, cle, autorisation)
  return {
    from: (table: string) => new RequeteFactice(table, contexte()),
    rpc: (nom: string, args: Record<string, unknown> = {}, options?: { count?: string }) => {
      if (options && Object.keys(options).some((cle) => cle !== 'count')) throw new Error('Faux PostgREST : options de rpc non modélisées')
      if (options?.count !== undefined && options.count !== 'exact') throw new Error(`Faux PostgREST : count « ${options.count} » n'est pas modélisé`)
      return new AppelFactice(nom, args, options?.count === 'exact', contexte())
    },
    auth: serviceAuthentification(monde, { cle, autorisation }),
    storage: {
      from: (seau: string) => ({
        upload: async (chemin: string, corps: unknown, opts?: { upsert?: boolean }) => {
          monde.journal.push({ genre: 'stockage', seau, operation: 'upload', chemins: [chemin] })
          if (cle !== 'secrete') throw new Error('Faux stockage : un dépôt avec le jeton d’un utilisateur n’est pas modélisé')
          const panne = panneDe(monde, (p) => 'stockage' in p && p.stockage === 'upload')
          if (panne) return { data: null, error: panne }
          const nom = `${seau}/${chemin}`
          if (monde.fichiers.has(nom) && !opts?.upsert) return { data: null, error: { message: 'The resource already exists', status: 409 } }
          monde.fichiers.set(nom, corps)
          if (monde.depotEcritSansReponse && (monde.depotsAvantLaPerte ?? 0) > 0) {
            monde.depotsAvantLaPerte = (monde.depotsAvantLaPerte ?? 0) - 1
          } else if (monde.depotEcritSansReponse) {
            const perdue = monde.depotEcritSansReponse
            monde.depotEcritSansReponse = undefined
            return { data: null, error: perdue }
          }
          return { data: { path: chemin }, error: null }
        },
        // `list` : les ENFANTS DIRECTS du chemin, comme le stockage les rend — un fichier sous son nom relatif, un
        // sous-dossier sous le nom de son premier segment et un `id` nul —, triés par nom, par pages (`limit`, `offset`).
        // `search` : ceux dont le nom COMMENCE par le texte, sans égard à la casse — le `ilike prefixe || search || '%'` de la
        // fonction `storage.search` du stockage ; un texte qui porte un joker de `ilike` (`%`, `_`) n'est pas modélisé.
        list: async (chemin: string, opts?: { limit?: number; offset?: number; sortBy?: { column: string; order: string }; search?: string }) => {
          monde.journal.push({ genre: 'stockage', seau, operation: 'list', chemins: [chemin] })
          if (opts && Object.keys(opts).some((c) => !['limit', 'offset', 'sortBy', 'search'].includes(c))) throw new Error('Faux stockage : options de list non modélisées')
          if (opts?.search !== undefined && /[%_\\]/.test(opts.search)) throw new Error('Faux stockage : un joker de recherche n’est pas modélisé')
          if (opts?.sortBy && (opts.sortBy.column !== 'name' || opts.sortBy.order !== 'asc')) throw new Error('Faux stockage : seul le tri par nom croissant est modélisé')
          const panne = panneDe(monde, (p) => 'stockage' in p && p.stockage === 'list')
          if (panne) return { data: null, error: panne }
          const prefixe = chemin === '' ? `${seau}/` : `${seau}/${chemin.replace(/\/+$/, '')}/`
          const entrees = new Map<string, { name: string; id: string | null }>()
          for (const nom of monde.fichiers.keys()) {
            if (!nom.startsWith(prefixe)) continue
            const reste = nom.slice(prefixe.length)
            const premier = reste.split('/')[0]
            entrees.set(premier, reste.includes('/') ? { name: premier, id: null } : { name: reste, id: `objet-${reste}` })
          }
          const cherche = opts?.search?.toLowerCase()
          const triees = [...entrees.values()]
            .filter((e) => cherche === undefined || e.name.toLowerCase().startsWith(cherche))
            .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
          const debut = opts?.offset ?? 0
          return { data: triees.slice(debut, debut + (opts?.limit ?? 100)), error: null }
        },
        remove: async (chemins: string[]) => {
          monde.journal.push({ genre: 'stockage', seau, operation: 'remove', chemins })
          const panne = panneDe(monde, (p) => 'stockage' in p && p.stockage === 'remove')
          if (panne) return { data: null, error: panne }
          // Comme le stockage : la liste des objets VRAIMENT supprimés, sous leur nom entier — un objet absent n'y est pas, sans
          // erreur. `retraitsSansEffet` : le stockage répond sans rien retirer (la policy qui ne l'ouvre pas, DEPOT-EDGE-Q1).
          if (monde.retraitsSansEffet) return { data: [], error: null }
          const retires = chemins.filter((c) => monde.fichiers.has(`${seau}/${c}`))
          for (const c of retires) monde.fichiers.delete(`${seau}/${c}`)
          return { data: retires.map((name) => ({ name })), error: null }
        },
      }),
    },
  }
}

// ── AWS, BEDROCK, RESEND ─────────────────────────────────────────────────────────────────────────────────────────────

/** Une commande d'un SDK AWS : son nom et son entrée, rien d'autre. */
function commande(nom: string) {
  return class {
    readonly nom = nom
    readonly input: Record<string, unknown>
    constructor(input: Record<string, unknown>) {
      this.input = input
    }
  }
}

function clientAws(monde: Monde, env: Environnement, service: 'textract' | 's3') {
  return class {
    readonly config: { region?: unknown; credentials?: { accessKeyId?: unknown; secretAccessKey?: unknown } }
    constructor(config: { region?: unknown; credentials?: { accessKeyId?: unknown; secretAccessKey?: unknown } }) {
      this.config = config
      monde.journal.push({ genre: 'client-aws', service, region: config?.region })
    }
    async send(c: { nom: string; input: Record<string, unknown> }) {
      monde.journal.push({ genre: 'aws', service, commande: c.nom, region: this.config?.region })
      // AWS refuse une signature faite d'autres identifiants que ceux du compte : la fonction doit passer les siens.
      if (this.config?.credentials?.secretAccessKey !== env.AWS_SECRET_ACCESS_KEY) {
        throw Object.assign(new Error('The security token included in the request is invalid.'), { name: 'UnrecognizedClientException' })
      }
      const traitant = service === 'textract' ? monde.textract : monde.s3
      if (!traitant) throw new Error(`Harnais : appel ${service} « ${c.nom} » non attendu par le test`)
      return traitant(c.nom, c.input)
    }
  }
}

/** Le second argument de `messages.create` : les options d'UN appel, que le vrai SDK lit (`RequestOptions`). */
export interface OptionsDeLAppel {
  signal?: AbortSignal
  timeout?: number
  maxRetries?: number
}

/** L'erreur d'API du SDK d'Anthropic (`Anthropic.APIError`), seul usage qu'en fait `agent-comptable`. */
export class ErreurApiModele {
  readonly status: number
  readonly message: string
  readonly name = 'APIError'
  constructor(status: number, message: string) {
    this.status = status
    this.message = message
  }
}

function clientBedrock(monde: Monde) {
  return class {
    readonly options: { awsRegion?: unknown }
    readonly messages: { create: (demande: Record<string, unknown>, options?: OptionsDeLAppel) => Promise<unknown> }
    constructor(options: { awsRegion?: unknown }) {
      this.options = options
      monde.journal.push({ genre: 'client-aws', service: 'bedrock', region: options?.awsRegion })
      this.messages = {
        create: async (demande, optionsDeLAppel) => {
          monde.journal.push({ genre: 'modele', modele: demande?.model, region: options?.awsRegion })
          if (!monde.modele) throw new Error('Harnais : appel au modèle non attendu par le test')
          return monde.modele(demande, optionsDeLAppel)
        },
      }
    }
  }
}

/**
 * La vérification d'un webhook Svix, telle que la documentation publique de Svix la décrit (« Verifying webhooks
 * manually ») : le contenu signé est `${id}.${horodatage}.${corps}`, la clé est la partie base 64 du secret après
 * `whsec_`, la signature est un HMAC-SHA256 en base 64 précédé de `v1,` (plusieurs, séparées d'une espace), et un
 * horodatage écarté de plus de cinq minutes est refusé. `resend.webhooks.verify` lève sur toute signature fausse.
 */
export function verifierWebhookSvix(
  corps: string, entetes: { id?: unknown; timestamp?: unknown; signature?: unknown }, secret: unknown, maintenantS: number,
): unknown {
  const { id, timestamp, signature } = entetes
  if (typeof id !== 'string' || typeof timestamp !== 'string' || typeof signature !== 'string' || typeof secret !== 'string') {
    throw new Error('Missing required headers')
  }
  const horodatage = Number(timestamp)
  if (!Number.isInteger(horodatage)) throw new Error('Invalid Signature Headers')
  if (maintenantS - horodatage > 300) throw new Error('Message timestamp too old')
  if (horodatage - maintenantS > 300) throw new Error('Message timestamp too new')
  const cle = Buffer.from(secret.startsWith('whsec_') ? secret.slice('whsec_'.length) : secret, 'base64')
  const attendue = createHmac('sha256', cle).update(`${id}.${timestamp}.${corps}`).digest()
  for (const partie of signature.split(' ')) {
    const [version, valeur] = partie.split(',')
    if (version !== 'v1' || !valeur) continue
    const recue = Buffer.from(valeur, 'base64')
    if (recue.length === attendue.length && timingSafeEqual(recue, attendue)) return JSON.parse(corps)
  }
  throw new Error('No matching signature found')
}

/** Les en-têtes qu'envoie Resend pour un corps donné, signés par un secret donné (celui du projet par défaut). */
export function signerWebhook(corps: string, options: { secret?: string; id?: string; horodatageS?: number } = {}): Record<string, string> {
  const id = options.id ?? 'msg_harnais'
  const horodatage = String(options.horodatageS ?? Math.floor(Date.now() / 1000))
  const secret = options.secret ?? SECRET_WEBHOOK
  const cle = Buffer.from(secret.slice('whsec_'.length), 'base64')
  const signature = createHmac('sha256', cle).update(`${id}.${horodatage}.${corps}`).digest('base64')
  return { 'svix-id': id, 'svix-timestamp': horodatage, 'svix-signature': `v1,${signature}` }
}

function clientResend(monde: Monde, env: Environnement) {
  const maintenantS = () => Math.floor((Date.now() + monde.decalageHorloge) / 1000)
  return class {
    readonly cle: unknown
    readonly webhooks: { verify: (demande: { payload: string; headers: Record<string, unknown>; webhookSecret: unknown }) => unknown }
    readonly emails: {
      send: (message: Record<string, unknown>, options?: { signal?: unknown }) => Promise<unknown>
      receiving: { attachments: { get: (demande: Record<string, unknown>, options?: { signal?: unknown }) => Promise<unknown> } }
    }
    constructor(cle: unknown) {
      this.cle = cle
      this.webhooks = {
        verify: ({ payload, headers, webhookSecret }) => {
          monde.journal.push({ genre: 'resend', operation: 'verifier' })
          return verifierWebhookSvix(payload, headers, webhookSecret, maintenantS())
        },
      }
      const refusCle = { data: null, error: { name: 'validation_error', message: 'API key is invalid' } }
      this.emails = {
        send: async (message, options) => {
          monde.journal.push({ genre: 'resend', operation: 'envoyer' })
          if (cle !== env.RESEND_API_KEY) return refusCle
          if (monde.resend.envoiSansReponse) {
            const signal = options?.signal
            if (!(signal instanceof AbortSignal)) {
              ;(monde.notes.envoiSansDelai ??= []).push(message.subject)
              return { data: null, error: { name: 'harnais_envoi_sans_delai', message: 'aucun signal' } }
            }
            await new Promise<void>((rendre) => {
              if (signal.aborted) rendre()
              else signal.addEventListener('abort', () => rendre(), { once: true })
            })
            return { data: null, error: { name: 'application_error', statusCode: null, message: 'Unable to fetch data. The request could not be resolved.' } }
          }
          if (!monde.resend.envoyer) throw new Error('Harnais : envoi d’e-mail non attendu par le test')
          return monde.resend.envoyer(message)
        },
        receiving: {
          attachments: {
            get: async (demande, options) => {
              monde.journal.push({ genre: 'resend', operation: 'piece-jointe' })
              if (cle !== env.RESEND_API_KEY) return refusCle
              if (!monde.resend.pieceJointe) throw new Error('Harnais : lecture de pièce jointe non attendue par le test')
              if (monde.resend.sansReponse) {
                const signal = options?.signal
                if (!(signal instanceof AbortSignal)) {
                  ;(monde.notes.demandeSansDelai ??= []).push(demande.id)
                  return { data: null, error: { name: 'harnais_demande_sans_delai', message: 'aucun signal' } }
                }
                await new Promise<void>((rendre) => {
                  if (signal.aborted) rendre()
                  else signal.addEventListener('abort', () => rendre(), { once: true })
                })
                return { data: null, error: { name: 'application_error', statusCode: null, message: 'Unable to fetch data. The request could not be resolved.' } }
              }
              return monde.resend.pieceJointe(demande)
            },
          },
        },
      }
    }
  }
}

// ── LE RÉSEAU FERMÉ ──────────────────────────────────────────────────────────────────────────────────────────────────

function reseau(monde: Monde) {
  return async (entree: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const requete = new Request(entree, init)
    const adresse = new URL(requete.url)
    const traitant = monde.hotes[adresse.host]
    monde.journal.push({ genre: 'reseau', hote: adresse.host, methode: requete.method, chemin: `${adresse.pathname}${adresse.search}`, declare: !!traitant })
    if (!traitant) throw new TypeError(`Réseau fermé : l'hôte « ${adresse.host} » n'est pas déclaré par le test`)
    return traitant(requete)
  }
}

// ── LE CHARGEMENT D'UNE FONCTION ─────────────────────────────────────────────────────────────────────────────────────

const transpilees = new Map<string, string>()

/**
 * Transpile une source à l'avance — dans un `beforeAll`, jamais dans un test : la plus longue (`agent-comptable`, plus de
 * 3 000 lignes) prend plusieurs secondes sur une machine chargée, et un test n'a pas à payer le compilateur.
 */
export function prechauffer(source: string): void {
  transpiler(source)
}

/** Le compilateur du projet, en CommonJS : les `import` deviennent des `require` que le harnais résout. */
function transpiler(source: string): string {
  let js = transpilees.get(source)
  if (js === undefined) {
    js = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
      fileName: 'index.ts',
    }).outputText
    transpilees.set(source, js)
  }
  return js
}

/**
 * La mesure fine de la fonction (`performance.now()`) : la vraie, décalée comme l'horloge — le temps qu'un scénario fait passer (un
 * téléchargement de deux secondes) passe aussi pour elle (scen-depot-mail#1, relecture adverse du 01/01/2027) ; et chaque mesure
 * avance l'horloge de `avanceParMesureFine`, une lecture de PDF rendue lente sans toucher à son texte.
 */
function mesureFine(monde: Monde): { now: () => number } {
  return {
    now: () => {
      monde.decalageHorloge += monde.avanceParMesureFine
      return performance.now() + monde.decalageHorloge
    },
  }
}

/** L'horloge de la fonction : la vraie, décalée de ce que le monde demande — jamais figée, un sondage doit finir. */
function horloge(monde: Monde): DateConstructor {
  const Reelle = Date
  class DateDuMonde extends Reelle {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(Reelle.now() + monde.decalageHorloge)
      else super(...(args as [string | number | Date]))
    }
    static now(): number {
      return Reelle.now() + monde.decalageHorloge
    }
  }
  return DateDuMonde as unknown as DateConstructor
}

export interface Resultat {
  statut: number
  texte: string
  /** Le corps lu en JSON, ou `undefined` s'il n'en est pas. */
  json: unknown
  entetes: Headers
  /** La passerelle a refusé la requête : la fonction n'a pas tourné. */
  parLaPasserelle: boolean
  /** L'exception que la fonction a laissé filer : `Deno.serve` rend alors 500, en texte brut et sans en-tête CORS. */
  exception: unknown
  /** La fonction a lu le corps de la requête. */
  corpsLu: boolean
}

export interface FonctionChargee {
  slug: string
  source: string
  verifyJwt: boolean
  /** La réponse telle que la plateforme la rend, passerelle comprise : ce qu'une AUTRE fonction reçoit d'elle. */
  repondre: (requete: Request, options?: { passerelle?: boolean }) => Promise<{ reponse: Response; parLaPasserelle: boolean; exception: unknown }>
  /** La même, lue : statut, texte, JSON, en-têtes, et ce que la fonction a fait du corps. */
  appeler: (requete: Request, options?: { passerelle?: boolean }) => Promise<Resultat>
}

/**
 * Charge une fonction dans un monde : sa source (la vraie, ou une copie mutée), son environnement (celui d'essai, que
 * le test peut amender), ses imports résolus vers les faux. Le gestionnaire est capturé par `Deno.serve`, et `appeler`
 * le joue derrière la passerelle de la plateforme — `verify_jwt` lu dans `config.toml` — ou sans elle.
 */
export function chargerFonction(
  slug: string, monde: Monde,
  // `createClient` : un autre client que le faux PostgREST du monde — celui d'outils/repetition/fonctionsEnBase.mts, qui joue les
  // requêtes de la fonction sur une RÉPLIQUE (25/12/2026). Absent, le faux du monde, comme toujours.
  options: { source?: string; env?: Environnement; createClient?: (url: unknown, cle: unknown, opts?: unknown) => unknown } = {},
): FonctionChargee {
  const source = options.source ?? sourceDe(slug)
  const env: Environnement = { ...environnementEssai(), ...options.env }
  const supabase = { createClient: options.createClient ?? ((url: unknown, cle: unknown, opts?: unknown) => clientSupabase(monde, env, url, cle, opts)) }
  const modules: Record<string, unknown> = {
    'npm:@supabase/supabase-js@2': supabase,
    'jsr:@supabase/supabase-js@2': supabase,
    'jsr:@supabase/functions-js/edge-runtime.d.ts': {},
    'npm:@aws-sdk/client-textract@3': {
      TextractClient: clientAws(monde, env, 'textract'),
      DetectDocumentTextCommand: commande('DetectDocumentText'),
      StartDocumentTextDetectionCommand: commande('StartDocumentTextDetection'),
      GetDocumentTextDetectionCommand: commande('GetDocumentTextDetection'),
    },
    'npm:@aws-sdk/client-s3@3': {
      S3Client: clientAws(monde, env, 's3'),
      PutObjectCommand: commande('PutObject'),
      DeleteObjectCommand: commande('DeleteObject'),
    },
    'npm:@anthropic-ai/bedrock-sdk@0.33.4': { default: clientBedrock(monde) },
    'npm:@anthropic-ai/sdk@0.124.0': { default: { APIError: ErreurApiModele } },
    // receive-email et send-email épinglent le SDK à sa version (la 6.50, qui passe le `signal` de la demande à son `fetch`) ; la majeure
    // seule reste déclarée pour une source d'avant (une copie mutée).
    'npm:resend@6': { Resend: clientResend(monde, env) },
    'npm:resend@6.50.0': { Resend: clientResend(monde, env) },
  }
  // `__esModule` : le compilateur enveloppe un import par défaut (`__importDefault`) sauf s'il vient d'un module ES — ce
  // que sont les vrais SDK. Sans lui, `new AnthropicBedrock(…)` viserait l'enveloppe et lèverait.
  const requerir = (specificateur: string) => {
    if (!(specificateur in modules)) throw new Error(`Import non déclaré au harnais : « ${specificateur} »`)
    return { __esModule: true, ...(modules[specificateur] as object) }
  }

  let gestionnaire: ((requete: Request) => Promise<Response> | Response) | null = null
  const Deno = {
    serve: (...args: unknown[]) => {
      if (gestionnaire) throw new Error(`${slug} : Deno.serve appelé deux fois`)
      const rappel = args.find((a) => typeof a === 'function')
      if (!rappel) throw new Error(`${slug} : Deno.serve sans gestionnaire`)
      gestionnaire = rappel as (requete: Request) => Promise<Response>
    },
    env: { get: (nom: string) => env[nom] },
  }
  const journal = (niveau: string) => (...args: unknown[]) => { monde.journaux.push({ niveau, texte: format(...args) }) }
  const consoleDuMonde = { log: journal('log'), info: journal('info'), warn: journal('warn'), error: journal('error'), debug: journal('debug') }
  const minuterie = (rappel: () => void, delai?: number) => {
    const m = setTimeout(rappel, monde.minuteriesImmediates ? 0 : delai)
    // Une minuterie de la fonction (le filet de 22 s de l'assistant) ne retient pas la suite une fois la réponse rendue.
    ;(m as unknown as { unref?: () => void }).unref?.()
    return m
  }
  const exportes: Record<string, unknown> = {}
  const executer = new Function('require', 'exports', 'module', 'Deno', 'fetch', 'console', 'Date', 'setTimeout', 'performance', transpiler(source))
  executer(requerir, exportes, { exports: exportes }, Deno, reseau(monde), consoleDuMonde, horloge(monde), minuterie, mesureFine(monde))
  if (!gestionnaire) throw new Error(`${slug} : aucun Deno.serve au chargement`)
  const capture: (requete: Request) => Promise<Response> | Response = gestionnaire
  const verifyJwt = verifyJwtDe(slug)

  const repondre: FonctionChargee['repondre'] = async (requete, opts = {}) => {
    if ((opts.passerelle ?? true) && verifyJwt && requete.method !== 'OPTIONS') {
      const refus = refusDeLaPasserelle(monde, requete)
      if (refus) return { reponse: refus, parLaPasserelle: true, exception: null }
    }
    try {
      const reponse = await capture(requete)
      if (!(reponse instanceof Response)) throw new TypeError(`${slug} : le gestionnaire n'a pas rendu une Response`)
      return { reponse, parLaPasserelle: false, exception: null }
    } catch (e) {
      monde.exceptions.push(e)
      // Ce que rend `Deno.serve` quand le gestionnaire lève : un 500 en texte brut, sans en-tête CORS.
      return { reponse: new Response('Internal Server Error', { status: 500 }), parLaPasserelle: false, exception: e }
    }
  }

  return {
    slug,
    source,
    verifyJwt,
    repondre,
    appeler: async (requete, opts = {}) => {
      const { reponse, parLaPasserelle, exception } = await repondre(requete, opts)
      const texte = await reponse.text()
      let json: unknown
      try {
        json = JSON.parse(texte)
      } catch {
        json = undefined
      }
      return { statut: reponse.status, texte, json, entetes: reponse.headers, parLaPasserelle, exception, corpsLu: requete.bodyUsed }
    },
  }
}

/**
 * Le projet d'essai vu du réseau : `/functions/v1/<fonction>` mène à la fonction chargée dans le MÊME monde, passerelle
 * comprise — c'est ainsi que `receive-email` et la sonde d'`evaluer-extraction` atteignent la vraie `extract-piece`.
 * Une fonction absente rend ce que rend la plateforme, un 404.
 */
export function projetSurLeReseau(fonctions: readonly FonctionChargee[]): Traitant {
  return async (requete) => {
    const nom = /^\/functions\/v1\/([\w-]+)$/.exec(new URL(requete.url).pathname)?.[1]
    const fonction = fonctions.find((f) => f.slug === nom)
    if (!fonction) return Response.json({ code: 'NOT_FOUND', message: 'Requested function was not found' }, { status: 404 })
    return (await fonction.repondre(requete)).reponse
  }
}

/** L'hôte du projet d'essai, celui que les fonctions joignent par `SUPABASE_URL`. */
export const HOTE_PROJET = new URL(URL_PROJET).host

/**
 * La passerelle de la plateforme, pour une fonction à `verify_jwt = true` : un JWT signé du projet dans
 * `Authorization: Bearer`, sinon 401 sans que la fonction tourne. Elle ne vérifie que la signature — jamais qu'un compte
 * est rattaché à quoi que ce soit — et ne sait lire qu'un jeton : une clé publishable ou secrète présentée en porteur est
 * refusée (« Invalid JWT »). Le préflight CORS (OPTIONS) passe.
 */
function refusDeLaPasserelle(monde: Monde, requete: Request): Response | null {
  const entete = requete.headers.get('Authorization')
  if (!entete) return Response.json({ code: 401, message: 'Missing authorization header' }, { status: 401 })
  const jeton = /^Bearer (\S+)$/i.exec(entete)?.[1]
  if (!jeton || !(jeton in monde.sessions)) return Response.json({ code: 401, message: 'Invalid JWT' }, { status: 401 })
  return null
}

// ── CE QUE LES CONTRATS JUGENT ───────────────────────────────────────────────────────────────────────────────────────

/** Ce qui coûte ou laisse une trace hors de la fonction. Rien de tout cela ne part avant le contrôle de l'appelant. */
export function depensesDe(journal: readonly Evenement[]): Evenement[] {
  return journal.filter((e) =>
    e.genre === 'reseau' || e.genre === 'aws' || e.genre === 'modele' || e.genre === 'ecriture' || e.genre === 'stockage'
    || e.genre === 'comptes' || (e.genre === 'resend' && e.operation !== 'verifier'))
}

/** Une dépense dite en quelques mots, pour un message d'échec qui se lit. */
export function decrire(e: Evenement): string {
  switch (e.genre) {
    case 'reseau': return `réseau ${e.methode} ${e.hote}${e.chemin.split('?')[0]}`
    case 'aws': return `AWS ${e.service} ${e.commande}`
    // Le modèle sans son identifiant : aucun identifiant de modèle ne s'écrit hors des fonctions qui l'appellent.
    case 'modele': return 'modèle'
    case 'ecriture': return `écriture ${e.operation} ${e.table}`
    case 'stockage': return `stockage ${e.operation} ${e.seau}`
    case 'comptes': return `comptes ${e.operation}`
    case 'resend': return `Resend ${e.operation}`
    case 'lecture': return `lecture ${e.table} (${e.role})`
    case 'rpc': return `rpc ${e.nom} (${e.role})`
    case 'session': return 'session demandée au service d’authentification'
    case 'client': return `client Supabase (${e.cle})`
    case 'client-aws': return `client ${e.service}`
  }
}

/**
 * Les secrets et les valeurs de pièce que porte un texte rendu ou journalisé. Un secret se cherche entier ; une valeur
 * de pièce, par MORCEAUX de huit caractères — le message d'une erreur de `JSON.parse` n'en cite qu'un fragment
 * (« …"{"tiers": Quarzbuch"… »), et un fragment de nom est déjà une fuite. D'où des marqueurs inventés, qu'aucun texte
 * légitime ne contient.
 */
export function fuitesDans(texte: string, monde: Monde, valeursSensibles: boolean): string[] {
  const secrets = monde.secrets.filter((v) => v.length >= 4 && texte.includes(v))
  if (!valeursSensibles) return secrets
  const morceaux = monde.sensibles.filter((v) =>
    Array.from({ length: Math.max(1, v.length - 7) }, (_, i) => v.slice(i, i + 8)).some((m) => texte.includes(m)))
  return [...secrets, ...morceaux]
}

// ── LES PERSONNES ET LE MONDE DE RÉFÉRENCE ───────────────────────────────────────────────────────────────────────────

export const ID = {
  cabinet: 'c1000000-0000-4000-8000-000000000001',
  autreCabinet: 'c2000000-0000-4000-8000-000000000002',
  dossier: 'd1000000-0000-4000-8000-000000000001',
  dossierAutreCabinet: 'd2000000-0000-4000-8000-000000000002',
  dossierVoisin: 'd3000000-0000-4000-8000-000000000003',
} as const

/** Qui appelle. `inscrit` est ce que donne l'inscription publique, ouverte sur ce projet : une session rattachée à rien. */
export type Personne =
  | 'chef' | 'comptableAssigne' | 'comptableNonAssigne' | 'chefAutreCabinet' | 'client' | 'inscrit' | 'superAdmin'

export const PERSONNES: Record<Personne, { id: string; email: string; jeton: string }> = {
  chef: { id: 'a1000000-0000-4000-8000-000000000001', email: 'chef@cabinet-un.invalid', jeton: 'jeton-de-session-chef' },
  comptableAssigne: { id: 'a2000000-0000-4000-8000-000000000002', email: 'assigne@cabinet-un.invalid', jeton: 'jeton-de-session-assigne' },
  comptableNonAssigne: { id: 'a3000000-0000-4000-8000-000000000003', email: 'voisin@cabinet-un.invalid', jeton: 'jeton-de-session-voisin' },
  chefAutreCabinet: { id: 'a4000000-0000-4000-8000-000000000004', email: 'chef@cabinet-deux.invalid', jeton: 'jeton-de-session-autre-chef' },
  client: { id: 'a5000000-0000-4000-8000-000000000005', email: 'client@exemple.invalid', jeton: 'jeton-de-session-client' },
  inscrit: { id: 'a6000000-0000-4000-8000-000000000006', email: 'inscrit@exemple.invalid', jeton: 'jeton-de-session-inscrit' },
  superAdmin: { id: 'a7000000-0000-4000-8000-000000000007', email: 'super@plateforme.invalid', jeton: 'jeton-de-session-super' },
}

const SANS_BASCULE = { ventes_par_les_factures: false, ventes_par_les_factures_depuis: null }
// Le modèle comptable que la table pose par défaut (`mode_comptable` et `compte_notes_de_frais`, NOT NULL, migration du
// modèle comptable) : l'assistant juge le compte du dirigeant au plan du dossier (ligne 43, étape PC3b), et une valeur
// absente de la ligne se lirait nulle — un compte qu'aucun rôle ne tient, qui fermerait l'assistant pour tout dossier.
const MODELE_PAR_DEFAUT = { mode_comptable: 'tresorerie', compte_notes_de_frais: '455000' }
// Un code NAF lisible hors de la santé (69.20Z, activités comptables) : sans code lisible, l'assistant tient le dossier pour un
// dossier de santé, le côté fermé (ASSIST3-Q2 (A)) ; les mondes qui jugent la santé posent le leur.
const HORS_SANTE = { code_naf: '69.20Z' }

/**
 * Deux cabinets, trois dossiers, et les sept personnes : un chef et deux comptables du premier cabinet (l'un assigné au
 * dossier, l'autre à son voisin seulement), le chef du second, un client du dossier, un compte inscrit seul, et le
 * super-administrateur. Le tout fictif.
 */
export function mondeDeReference(): Monde {
  const monde = nouveauMonde()
  monde.comptes = Object.values(PERSONNES).map(({ id, email }) => ({ id, email }))
  monde.sessions = Object.fromEntries(Object.values(PERSONNES).map(({ id, jeton }) => [jeton, id]))
  monde.base = {
    cabinets: [
      { id: ID.cabinet, nom: 'Cabinet fictif un', limite_ia_alerte_usd: null, limite_ia_blocage_usd: null },
      { id: ID.autreCabinet, nom: 'Cabinet fictif deux', limite_ia_alerte_usd: null, limite_ia_blocage_usd: null },
    ],
    // La source des ventes (`ventes_par_les_factures`, NOT NULL, faux par défaut ; sa date, nulle) telle que la table la
    // pose : une valeur absente de la ligne se lirait nulle, et l'assistant appliquerait sa garde (VF9a) à tout dossier.
    dossiers: [
      { id: ID.dossier, nom: 'Dossier fictif', cabinet_id: ID.cabinet, code_email: 'dossier-fictif', ...SANS_BASCULE, ...MODELE_PAR_DEFAUT, ...HORS_SANTE },
      { id: ID.dossierAutreCabinet, nom: 'Dossier d’un autre cabinet', cabinet_id: ID.autreCabinet, code_email: 'autre-cabinet', ...SANS_BASCULE, ...MODELE_PAR_DEFAUT, ...HORS_SANTE },
      { id: ID.dossierVoisin, nom: 'Dossier voisin', cabinet_id: ID.cabinet, code_email: 'dossier-voisin', ...SANS_BASCULE, ...MODELE_PAR_DEFAUT, ...HORS_SANTE },
    ],
    cabinet_admins: [
      { user_id: PERSONNES.chef.id, cabinet_id: ID.cabinet, role: 'comptable_en_chef', email: PERSONNES.chef.email },
      { user_id: PERSONNES.comptableAssigne.id, cabinet_id: ID.cabinet, role: 'comptable', email: PERSONNES.comptableAssigne.email },
      { user_id: PERSONNES.comptableNonAssigne.id, cabinet_id: ID.cabinet, role: 'comptable', email: PERSONNES.comptableNonAssigne.email },
      { user_id: PERSONNES.chefAutreCabinet.id, cabinet_id: ID.autreCabinet, role: 'comptable_en_chef', email: PERSONNES.chefAutreCabinet.email },
    ],
    dossier_assignations: [
      { id: 'e1000000-0000-4000-8000-000000000001', dossier_id: ID.dossier, user_id: PERSONNES.comptableAssigne.id },
      { id: 'e3000000-0000-4000-8000-000000000003', dossier_id: ID.dossierVoisin, user_id: PERSONNES.comptableNonAssigne.id },
    ],
    // Ses trois cases (étape P1 ; « Caisse » depuis la migration `caisse_du_client`, étape C10) à leur valeur par défaut,
    // fausses : un scénario qui veut un client « Ventes » les coche.
    memberships: [
      {
        id: 'f1000000-0000-4000-8000-000000000001', user_id: PERSONNES.client.id, dossier_id: ID.dossier, role: 'client',
        email: PERSONNES.client.email, droit_ventes: false, droit_banque: false, droit_caisse: false,
      },
    ],
    super_admins: [{ user_id: PERSONNES.superAdmin.id }],
  }
  monde.uniques = {
    memberships: [['user_id', 'dossier_id']],
    // La clé d'idempotence des pièces jointes écartées (migration `pieces_jointes_ecartees`, ligne 22.7) : un rejeu de
    // Resend ne peut pas écrire deux fois la même pièce jointe d'un dossier.
    pieces_jointes_ecartees: [['dossier_id', 'empreinte']],
  }
  return monde
}

/** Une requête comme le navigateur l'envoie : `apikey` publishable, la session en porteur s'il y en a une, du JSON. */
export function requeteDe(
  slug: string,
  options: {
    personne?: Personne | null
    corps?: unknown
    corpsBrut?: string | Uint8Array<ArrayBuffer>
    methode?: string
    entetes?: Record<string, string>
    apikey?: string | null
  } = {},
): Request {
  const entetes: Record<string, string> = { 'x-client-info': 'supabase-js/2', ...(options.entetes ?? {}) }
  const apikey = options.apikey === undefined ? CLE_PUBLIABLE : options.apikey
  if (apikey !== null) entetes.apikey = apikey
  if (options.personne) entetes.Authorization = `Bearer ${PERSONNES[options.personne].jeton}`
  const methode = options.methode ?? 'POST'
  let corps: string | Uint8Array<ArrayBuffer> | undefined
  if (options.corpsBrut !== undefined) corps = options.corpsBrut
  else if (options.corps !== undefined) {
    corps = JSON.stringify(options.corps)
    entetes['Content-Type'] = 'application/json'
  }
  return new Request(`${URL_PROJET}/functions/v1/${slug}`, {
    method: methode,
    headers: entetes,
    body: methode === 'GET' || methode === 'HEAD' || methode === 'OPTIONS' ? undefined : corps,
  })
}

/** Le préflight CORS d'un navigateur avant un `functions.invoke` : la méthode et les en-têtes qu'il va envoyer. */
export function preflightDe(slug: string, entetesDemandes: readonly string[]): Request {
  return new Request(`${URL_PROJET}/functions/v1/${slug}`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://compta.jdarnis.fr',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': entetesDemandes.join(','),
    },
  })
}
