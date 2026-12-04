import type { Domaine } from './droitsAcces'

// LA CASE « DOSSIER » D'UN ACCÈS CLIENT (espace client, ligne 51.5, étape B6a ; conception 61, B6-Q1 à B6-Q8 tranchées (A) par
// le cabinet le 04/12/2026). La migration `case_dossier_de_l_acces` (supabase/preparees/20261204164000, PRÉPARÉE, pas
// appliquée) pose la neuvième case, `memberships.droit_dossier` — la lecture de tout le dossier, celle de chaque accès
// d'aujourd'hui (B6-Q8) —, sa garde (« Banque », « Caisse » et « Achats » la supposent, 23514, B6-Q2), la forme à neuf de
// `changer_droits_acces`, le prédicat `lit_le_dossier` que B6c donnera aux lectures, `documents_divers.deposant` et
// `doublon_au_depot`. Ce module en tient la règle et les mots pour B6b, qui basculera les écrans : rien ne l'appelle tant que
// le drapeau est baissé. Il n'importe qu'un type : ni la base, ni le réseau, ni l'horloge (caseDossier.test.ts le relit, et
// confronte chaque mot au texte de la migration et de son retour ; l'essai en base : supabase/essais/caseDossier.sql).

/**
 * Baissé : aucun écran ne lit ni n'écrit la case. Il se lève avec B6b, le jour même du collage de la migration (conception 61,
 * § 6.2) : avant, l'onglet Accès ne saurait pas la cocher, et un accès créé entre les deux ne recevrait pas « Banque » (23514).
 */
export const CASE_DOSSIER_PREVUE = false

/** Les cases qui supposent « Dossier » sur le même accès (B6-Q2) : leurs écrans lisent les pièces de tout le dossier. */
export const CASES_QUI_SUPPOSENT_LE_DOSSIER = ['banque', 'caisse', 'achats'] as const satisfies readonly Domaine[]

/** Les mots de la garde `garder_droit_dossier` (23514), au caractère près. */
export const REFUS_SANS_LA_CASE_DOSSIER = 'Les droits « Banque », « Caisse » et « Achats » supposent le droit « Dossier » sur le '
  + 'même accès : leurs écrans lisent les pièces de tout le dossier.'

/** Les mots de la forme à neuf quand aucune case n'est donnée (22023), au caractère près. */
export const AUCUN_DROIT_A_CHANGER_A_NEUF = 'Aucun droit à changer : précise « Ventes », « Banque », « Caisse », « Comptes », « Achats », '
  + '« Notes de frais », « Documents » ou « Dossier ».'

/** Ce que la garde lit d'un accès. */
export interface CasesDeLaGarde {
  droit_dossier: boolean
  droit_banque: boolean
  droit_caisse: boolean
  droit_achats: boolean
}

/**
 * La garde, redite pour l'écran (le refus se dit avant le clic, sur l'accès TEL QU'IL PARTIRAIT) : les mots qu'elle rendrait
 * de l'écriture qui fait passer un accès de `avant` (nul : une insertion) à `apres`, ou nul si elle passe. Seul ce qui ARRIVE
 * se juge — une des trois cases cochée sur un accès sans « Dossier », « Dossier » décochée sous l'une d'elles, un accès inséré
 * ainsi — ; seule l'insertion du super-administrateur passe (la restauration rend ce qui a été), jamais sa mise à jour.
 */
export function refusDeLaCaseDossier(
  avant: Readonly<CasesDeLaGarde> | null, apres: Readonly<CasesDeLaGarde>, parLeSuperAdministrateur: boolean,
): string | null {
  if (apres.droit_dossier || !CASES_QUI_SUPPOSENT_LE_DOSSIER.some((c) => apres[`droit_${c}`])) return null
  if (avant === null) return parLeSuperAdministrateur ? null : REFUS_SANS_LA_CASE_DOSSIER
  const rienNArrive = !avant.droit_dossier && CASES_QUI_SUPPOSENT_LE_DOSSIER.every((c) => avant[`droit_${c}`] || !apres[`droit_${c}`])
  return rienNArrive ? null : REFUS_SANS_LA_CASE_DOSSIER
}

/** Une case de la forme à neuf : les huit de l'onglet d'aujourd'hui, et « Dossier ». */
export type DomaineANeuf = Domaine | 'dossier'

/** Les paramètres de la forme à neuf de `changer_droits_acces`, dans l'ordre de sa signature. */
export interface DemandeDeChangementANeuf {
  p_membership_id: string
  p_ventes: boolean | null
  p_banque: boolean | null
  p_caisse: boolean | null
  p_comptes: boolean | null
  p_achats: boolean | null
  p_frais: boolean | null
  p_documents: boolean | null
  p_dossier: boolean | null
}

/**
 * LA FORME À NEUF : ses neuf paramètres partent TOUJOURS (PostgREST choisit la forme par leurs noms ; les formes plus courtes,
 * que la migration garde comme des appels de la sienne, laissent « Dossier » nul, donc inchangé), le seul cliqué non nul.
 */
export function demandeDeChangementANeuf(membershipId: string, domaine: DomaineANeuf, valeur: boolean): DemandeDeChangementANeuf {
  const de = (d: DomaineANeuf) => (d === domaine ? valeur : null)
  return {
    p_membership_id: membershipId,
    p_ventes: de('ventes'),
    p_banque: de('banque'),
    p_caisse: de('caisse'),
    p_comptes: de('comptes'),
    p_achats: de('achats'),
    p_frais: de('frais'),
    p_documents: de('documents'),
    p_dossier: de('dossier'),
  }
}

/** Les mots de `doublon_au_depot` (22023), au caractère près. */
export const REFUS_EMPREINTE_DU_FICHIER = 'L’empreinte du fichier n’est pas un SHA-256 en hexadécimal minuscule.'
export const REFUS_RIEN_A_COMPARER = 'Rien à comparer : ni l’empreinte du fichier, ni un texte lu.'

/** L'empreinte que `doublon_au_depot` accepte : un SHA-256 en hexadécimal minuscule, celui de `hashFichier`. */
export const empreinteDuFichierRecevable = (empreinte: string): boolean => /^[0-9a-f]{64}$/.test(empreinte)

/** Les paramètres de `doublon_au_depot`. */
export interface DemandeDuDoublonAuDepot {
  p_dossier_id: string
  p_empreinte_fichier: string | null
  p_texte_lu: string | null
}

/**
 * Le doublon au dépôt, que l'accès sans « Dossier » ne verra plus en lisant (B6c) : la demande, ou le refus que la fonction
 * rendrait (22023), dit avant l'appel — une empreinte qui n'a pas la forme d'un SHA-256 en hexadécimal minuscule, ou ni
 * empreinte ni texte. Le texte lu part TEL QUEL : la base seule juge s'il porte un caractère visible et refait son empreinte,
 * par l'expression même de `piece_textes_ocr.texte_md5` (conception 61, § 6.1) ; la fonction ne rend qu'un booléen.
 */
export function demandeDuDoublonAuDepot(
  dossierId: string, empreinteFichier: string | null, texteLu: string | null,
): { demande: DemandeDuDoublonAuDepot } | { refus: string } {
  if (empreinteFichier !== null && !empreinteDuFichierRecevable(empreinteFichier)) return { refus: REFUS_EMPREINTE_DU_FICHIER }
  if (empreinteFichier === null && (texteLu === null || texteLu === '')) return { refus: REFUS_RIEN_A_COMPARER }
  return { demande: { p_dossier_id: dossierId, p_empreinte_fichier: empreinteFichier, p_texte_lu: texteLu } }
}

/**
 * UNE LIGNE D'UNE SAUVEGARDE D'AVANT B6A, RESTAURÉE APRÈS ELLE (conception 61, § 6.2 ; à brancher par B6b dans la
 * restauration) : un accès sans la clé `droit_dossier` la reçoit vraie, comme la migration l'a donnée aux accès d'alors
 * (B6-Q8) — sinon le défaut, faux, le rendrait avec « Banque », « Caisse » ou « Achats » sans « Dossier », que la garde laisse
 * passer à l'insertion du super-administrateur ; un document sans la clé `deposant` la reçoit nulle — sinon le défaut,
 * `auth.uid()`, en ferait le dépôt du compte qui restaure. Une ligne qui porte la clé, ou d'une autre table, revient telle
 * quelle (une copie).
 */
export function ligneDAvantLaCaseDossier(table: string, ligne: Readonly<Record<string, unknown>>): Record<string, unknown> {
  if (table === 'memberships' && !Object.hasOwn(ligne, 'droit_dossier')) return { ...ligne, droit_dossier: true }
  if (table === 'documents_divers' && !Object.hasOwn(ligne, 'deposant')) return { ...ligne, deposant: null }
  return { ...ligne }
}
