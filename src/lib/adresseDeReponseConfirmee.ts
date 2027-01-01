// L'ADRESSE DE RÉPONSE POSÉE PAR LE CLIENT NE VAUT QUE POUR SES PROPRES ENVOIS TANT QUE LE CABINET NE L'A PAS CONFIRMÉE
// (MAIL-REPONSE-Q2 (C), réponse du cabinet du 20/12/2026 sur la recommandation ; la préparée 66, `adresse_de_reponse_confirmee`,
// PAS APPLIQUÉE : supabase/preparees/20261220141700_adresse_de_reponse_confirmee.sql). Depuis 323, l'adresse de réponse qu'un
// client « Ventes » saisit vaut aussitôt pour tous les e-mails du dossier, ceux du cabinet compris : un compte de client volé y met
// la sienne, et les réponses des débiteurs aux relances du cabinet arrivent au voleur. La migration la tient comme le RIB : posée
// par le cabinet du dossier, confirmée d'emblée ; par un client, PROPOSÉE — elle ne vaut que pour les e-mails que son compte
// envoie, tant que le cabinet ne l'a pas confirmée (`confirmer_adresse_de_reponse`).
//
// Ce module la redit pour l'écran, et adresseDeReponseConfirmee.test.ts le confronte au texte de la migration et à send-email :
//   - `ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE`, BAISSÉ tant que la migration n'est pas en base, comme la constante
//     `ADRESSE_DE_REPONSE_CONFIRMEE_EN_BASE` de send-email : baissé, l'écran ne dit ni l'état ni « Confirmer l'adresse », à
//     l'octet près comme hier ; levé avec le rangement de la migration dans l'export ;
//   - les refus de `confirmer_adresse_de_reponse`, mot pour mot, et leur ordre, dits avant le clic sur les versions lues ;
//   - l'adresse EN VIGUEUR, la règle de `adresse_de_reponse_du_dossier` (66) : celle de la version courante si elle n'est pas
//     proposée, sinon celle de la dernière version d'avant qui ne l'est pas — ou aucune.
// Les mots sont neutres : l'écran sert les deux espaces, et rien ici ne tutoie ni ne vouvoie, hors de la confirmation, que le
// cabinet seul voit.

import { remplirModele } from './encaissementsFactures'
import { jourEtHeureAParis, versionCourante, type RefusParametres, type VersionDeLaChaine } from './parametresFacturation'

/** BAISSÉ : la préparée 66 (`adresse_de_reponse_confirmee`) n'est pas en base. */
export const ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE: boolean = false

/** Les deux états d'une adresse de réponse (la contrainte `parametres_facturation_adresse_de_reponse_etat`). */
export const ETATS_DE_L_ADRESSE_DE_REPONSE = ['proposee', 'confirmee'] as const
export type EtatDeLAdresseDeReponse = (typeof ETATS_DE_L_ADRESSE_DE_REPONSE)[number]

/** Ce qu'il faut d'une version pour dire l'état de son adresse : les colonnes, absentes de la lecture sans la migration. */
export type VersionDeLAdresse = VersionDeLaChaine & {
  adresse_de_reponse?: string | null
  adresse_de_reponse_etat?: EtatDeLAdresseDeReponse | null
}

/** Les refus de `confirmer_adresse_de_reponse`, dans l'ordre de son texte, mot pour mot. */
export const REFUS_CONFIRMATION_ADRESSE = [
  { cle: 'acces', rang: 1, code: '42501', modele: 'Accès refusé à ce dossier.' },
  { cle: 'introuvable', rang: 2, code: 'P0002', modele: 'Version des paramètres de facturation introuvable dans ce dossier.' },
  {
    cle: 'pas_courante', rang: 3, code: '22023',
    modele: "D'autres paramètres de facturation ont été enregistrés entre-temps (le %) : relire avant de confirmer l'adresse de réponse.",
  },
  { cle: 'sans_adresse', rang: 4, code: '22023', modele: "Cette version n'a pas d'adresse de réponse à confirmer." },
  { cle: 'deja_confirmee', rang: 5, code: '22023', modele: "L'adresse de réponse de cette version est déjà confirmée." },
] as const
export type CleRefusConfirmationAdresse = (typeof REFUS_CONFIRMATION_ADRESSE)[number]['cle']

/**
 * L'état de l'adresse d'une version : `proposee`, `confirmee`, nul sans adresse — ou `non lu` quand la lecture n'a pas rendu les
 * colonnes (la migration pas en base), ou qu'une adresse s'y lit sans état (la base l'interdit) : rien ne se dit alors.
 */
export function etatDeLAdresse(v: VersionDeLAdresse): EtatDeLAdresseDeReponse | null | 'non lu' {
  if (v.adresse_de_reponse === undefined || v.adresse_de_reponse_etat === undefined) return 'non lu'
  if (v.adresse_de_reponse === null) return null
  return v.adresse_de_reponse_etat === 'proposee' || v.adresse_de_reponse_etat === 'confirmee' ? v.adresse_de_reponse_etat : 'non lu'
}

/**
 * Ce que `confirmer_adresse_de_reponse` opposerait à la confirmation de cette version, ou nul ; `rompue` quand les versions lues
 * ne font pas une chaîne (une lecture partielle) : rien ne se propose alors. L'accès (rang 1) se juge par l'écran, qui n'offre le
 * geste qu'au cabinet.
 */
export function refusDeConfirmerLAdresse(
  dossierId: string, versionId: string, versions: readonly VersionDeLAdresse[],
): RefusParametres<CleRefusConfirmationAdresse> | null | 'rompue' {
  const refus = (cle: CleRefusConfirmationAdresse, ...valeurs: string[]): RefusParametres<CleRefusConfirmationAdresse> => {
    const { modele } = REFUS_CONFIRMATION_ADRESSE.find((r) => r.cle === cle) as { modele: string }
    return { cle, message: remplirModele(modele, valeurs) }
  }
  const duDossier = versions.filter((v) => v.dossier_id === dossierId)
  const version = duDossier.find((v) => v.id === versionId)
  if (!version) return refus('introuvable')
  const courante = versionCourante(duDossier, dossierId)
  if (courante === 'rompue') return 'rompue'
  if (courante?.id !== version.id) return refus('pas_courante', jourEtHeureAParis((courante as VersionDeLAdresse).cree_le))
  const etat = etatDeLAdresse(version)
  if (etat === 'non lu') return 'rompue'
  if (etat === null) return refus('sans_adresse')
  if (etat === 'confirmee') return refus('deja_confirmee')
  return null
}

/**
 * L'adresse EN VIGUEUR des versions lues d'un dossier, la règle d'`adresse_de_reponse_du_dossier` (66) : depuis la courante, on
 * remonte la chaîne tant que la version est proposée ; la première qui ne l'est pas donne l'adresse (nulle : aucune) ; une chaîne
 * toute proposée n'en a aucune. `rompue` sur une chaîne qui ne se suit pas, `non lue` sur un état qu'on n'a pas lu.
 */
export function adresseEnVigueur(versions: readonly VersionDeLAdresse[], dossierId: string): string | null | 'rompue' | 'non lue' {
  const duDossier = versions.filter((v) => v.dossier_id === dossierId)
  const courante = versionCourante(duDossier, dossierId)
  if (courante === 'rompue') return 'rompue'
  const parId = new Map(duDossier.map((v) => [v.id, v]))
  for (let v: VersionDeLAdresse | undefined = courante ?? undefined; v !== undefined;
    v = v.remplace_id === null ? undefined : parId.get(v.remplace_id)) {
    const etat = etatDeLAdresse(v)
    if (etat === 'non lu') return 'non lue'
    if (etat !== 'proposee') return v.adresse_de_reponse ?? null
  }
  return null
}

/** La pastille de l'adresse de la courante : « Proposée » seulement — une adresse confirmée n'en porte pas. */
export function pastilleDeLAdresse(v: VersionDeLAdresse): 'Proposée' | null {
  return etatDeLAdresse(v) === 'proposee' ? 'Proposée' : null
}

/**
 * Ce que l'écran dit sous une adresse proposée, aux deux espaces, en mots neutres : à qui elle vaut, et à quoi répondent en
 * attendant les factures, les devis et les relances de factures des autres comptes — les seuls types que send-email range à
 * l'adresse du dossier (`TYPES_A_L_ADRESSE_DU_DOSSIER`) ; la relance de pièces et celle d'une demande répondent toujours à qui
 * les envoie, et la phrase ne les nomme pas (preparees-66-67-68#1). Nul pour une adresse qui n'est pas proposée, ou sur des
 * versions mal lues.
 */
export function phraseDeLAdresseProposee(versions: readonly VersionDeLAdresse[], dossierId: string, v: VersionDeLAdresse): string | null {
  if (etatDeLAdresse(v) !== 'proposee') return null
  const enVigueur = adresseEnVigueur(versions, dossierId)
  if (enVigueur === 'rompue' || enVigueur === 'non lue') return null
  return 'Proposée : elle ne vaut que pour les e-mails du compte qui l’a posée, tant que le cabinet ne l’a pas confirmée. '
    + (enVigueur === null
      ? 'Les factures, les devis et les relances de factures des autres comptes répondent en attendant à l’adresse du compte qui les envoie.'
      : `Les factures, les devis et les relances de factures des autres comptes répondent en attendant à ${enVigueur}.`)
}

/** Ce que la confirmation dit au cabinet, avant le clic : ce que le geste change, et la vérification à faire. */
export const CONFIRMATION_DE_L_ADRESSE = {
  titre: 'Confirmer l’adresse de réponse',
  bouton: 'Confirmer l’adresse',
  // Les seuls types que send-email range à l'adresse du dossier (`TYPES_A_L_ADRESSE_DU_DOSSIER`), pour tout compte qui les envoie
  // (`adresse_de_reponse_de_l_envoi`, l'adresse en vigueur) ; « tous les e-mails du dossier » mentait pour les autres (jour-13#1).
  fait: 'Confirmée, elle vaudra pour les factures, les devis et les relances de factures du dossier, quel que soit le compte qui '
    + 'les envoie : les réponses des clients du praticien y arriveront. La relance de pièces et celle d’une demande répondent '
    + 'toujours à qui les envoie.',
  conseil: 'Vérifiez auprès du praticien, par un autre moyen qu’un e-mail, qu’il a bien choisi cette adresse : un compte volé la '
    + 'changerait pour recevoir les réponses de ses clients.',
} as const
