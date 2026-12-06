import type { Domaine } from './droitsAcces'

// LA CASE « DOSSIER » D'UN ACCÈS CLIENT (espace client, ligne 51.5, étape B6a ; conception 61, B6-Q1 à B6-Q8 tranchées (A) par
// le cabinet le 04/12/2026). La migration `case_dossier_de_l_acces` (supabase/schema/20261205180000, 296, collée par le
// cabinet dans l'éditeur SQL : son texte porte un `drop constraint`) pose la neuvième case, `memberships.droit_dossier` — la
// lecture de tout le dossier, celle de chaque accès d'avant elle (B6-Q8) —, sa garde (« Banque », « Caisse » et « Achats » la
// supposent, 23514, B6-Q2), la forme à neuf de `changer_droits_acces`, le prédicat `lit_le_dossier` que B6c donnera aux
// lectures, `documents_divers.deposant` et `doublon_au_depot`. Ce module en tient la règle et les mots ; B6b les a branchés
// (l'onglet Accès, la lecture des droits, la sauvegarde, le dépôt du client), derrière ce drapeau. Il n'importe qu'un type : ni la base, ni le réseau, ni l'horloge (caseDossier.test.ts le relit, et
// confronte chaque mot au texte de la migration et de son retour ; l'essai en base : supabase/essais/caseDossier.sql).

/**
 * Levé dans le commit qui range la migration dans l'export (296), fusionné après son collage seulement (conception 61, § 6.2) :
 * l'onglet Accès lit et coche la case, la sauvegarde la porte, le dépôt du client lit `doublon_au_depot`. Avant le collage, une
 * colonne absente aurait fait échouer ces lectures ; entre le collage et la mise en ligne, l'écran d'hier ne sait pas la cocher,
 * et un accès créé entre les deux ne reçoit pas « Banque », « Caisse » ni « Achats » (23514). L'état baissé reste éprouvé par
 * les tests qui le forcent (`vi.mock`) tant que son code existe.
 */
export const CASE_DOSSIER_PREVUE = true

/**
 * Les lectures du client resserrées par la case (B6c, conception 61, § 3.1). Levé dans le commit qui range la migration du
 * resserrement dans l'export (`lectures_du_client_resserrees`, 297, appliquée par l'outil), fusionné après son application
 * seulement : sans « Dossier », un accès ne lit plus que ses propres dépôts, l'option « Un salarié » s'offre à la création
 * (B6-Q1 (A)), et les écrans du client ne lisent plus que ce que la base leur ouvre (B6b, seconde partie, § 6.6 :
 * `lib/lecturesDuClient.ts`). Baissé, la base ouvrait à tout accès le dossier entier et aucun écran ne changeait ; cet état
 * reste éprouvé par les tests qui le forcent (un accesseur sous `vi.mock`) tant que son code existe. « Un resserrement vient en
 * dernier » : chaque accès de la production portait « Dossier » au jour de l'application (B6-Q8), aucun écran ne lisait donc
 * zéro ligne entre elle et la mise en ligne.
 */
export const LECTURES_DU_CLIENT_RESSERREES = true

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

/** Une case de la forme à neuf : depuis B6b, `Domaine` les connaît toutes les neuf, « Dossier » comprise. */
export type DomaineANeuf = Domaine

/** Ce que la garde lit d'un accès, tel que l'onglet Accès le tient (`DroitsAcces`, ou une partie). */
export type CasesDUnAcces = Readonly<Record<'dossier' | (typeof CASES_QUI_SUPPOSENT_LE_DOSSIER)[number], boolean>>

const casesDeLaGarde = (c: CasesDUnAcces): CasesDeLaGarde => ({
  droit_dossier: c.dossier, droit_banque: c.banque, droit_caisse: c.caisse, droit_achats: c.achats,
})

/**
 * B6b — LE REFUS D'UN CLIC, dit avant lui : l'accès tel que l'onglet l'a lu (`avant`), la case cliquée et sa valeur ; les mots
 * de `garder_droit_dossier` si l'accès PARTIRAIT ainsi, nul sinon. Le cabinet n'est jamais le super-administrateur qui insère :
 * un clic est une mise à jour. Une case hors de la garde (« Ventes », « Comptes »…) ne change rien à ce qu'elle juge, mais sur
 * un accès que la garde laisse passer tel quel (déjà sans « Dossier » sous « Banque », un accès d'une restauration), rien
 * n'arrive : nul.
 */
export function refusDuClicSurLaCaseDossier(avant: CasesDUnAcces, domaine: Domaine, valeur: boolean): string | null {
  const apres: CasesDUnAcces = domaine === 'dossier' || (CASES_QUI_SUPPOSENT_LE_DOSSIER as readonly string[]).includes(domaine)
    ? { ...avant, [domaine]: valeur }
    : avant
  return refusDeLaCaseDossier(casesDeLaGarde(avant), casesDeLaGarde(apres), false)
}

/**
 * Les colonnes d'une lecture de `memberships`, avec la case « Dossier » quand sa migration est en base (`caseDossier` : le
 * drapeau, passé par l'appelant) ; baissé, les colonnes d'hier au caractère près — demander une colonne absente ferait échouer
 * la lecture entière.
 */
export function colonnesAvecLaCaseDossier(colonnes: string, caseDossier: boolean): string {
  return caseDossier ? `${colonnes}, droit_dossier` : colonnes
}

/**
 * La clé « dossier » de `droits_sur_le_dossier` (B6a), lue à la base, jamais devinée : vraie si et seulement si la base rend
 * `true` sous cette clé ; une erreur, un rendu qui n'est pas un objet, une clé absente (une base d'avant B6a) ou d'un autre
 * type rendent la case ILLISIBLE, avec sa raison — le côté fermé, aucun geste. Pour les écrans du client qui en dépendront
 * (B6b, seconde partie ; conception 61, § 3.2).
 */
export type CaseDossierLue = { etat: 'lue'; dossier: boolean } | { etat: 'illisible'; motif: string }
export function caseDossierDuRendu(data: unknown, erreur: { message?: unknown } | null): CaseDossierLue {
  if (erreur !== null) return { etat: 'illisible', motif: typeof erreur.message === 'string' ? erreur.message : 'refus de la base' }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return { etat: 'illisible', motif: 'la base n’a pas rendu les droits' }
  const valeur = (data as Record<string, unknown>).dossier
  if (typeof valeur !== 'boolean') return { etat: 'illisible', motif: 'la base ne dit pas la case « Dossier »' }
  return { etat: 'lue', dossier: valeur }
}

// ── La question de la création d'un accès (B6-Q3 (A)) ──────────────────────────────────────────────────────────────────
// Un accès neuf naît sans « Dossier » (la colonne, fausse par défaut ; `create-client-access` insère un accès sans case) :
// l'onglet Accès demande « le dirigeant ou un salarié ? », sans choix d'office, et coche « Dossier » pour le dirigeant, par
// `changer_droits_acces`, sitôt l'accès créé et relu. Un salarié : rien de plus, l'accès reste sans la case.

/** La réponse à la question ; nulle tant que le cabinet n'a pas répondu. */
export type ProfilDeLAcces = 'dirigeant' | 'salarie'

export const QUESTION_DU_PROFIL = 'Pour qui est cet accès ?'
export const LIBELLE_DU_DIRIGEANT = 'Le dirigeant (tout le dossier : la case « Dossier » cochée)'
export const LIBELLE_DU_SALARIE = 'Un salarié (ses propres dépôts : la case « Dossier » décochée)'
export const REFUS_SANS_PROFIL = 'Dites d’abord pour qui est cet accès : le dirigeant ou un salarié.'

/**
 * Pourquoi l'option « Un salarié » ne s'offre pas, nul quand elle s'offre. B6-Q1 (A) : les accès ne vont qu'au dirigeant tant
 * que les lectures du client ne sont pas resserrées (`lecturesResserrees`, passé par l'appelant : la base, sinon, ouvrirait au
 * salarié tout le dossier, case ou non).
 */
export function raisonSansLeSalarie(lecturesResserrees: boolean): string | null {
  return lecturesResserrees
    ? null
    : 'Pas encore pour un salarié : tant que les lectures du dossier ne sont pas resserrées, la base ouvre à tout accès le '
      + 'dossier entier, case « Dossier » ou non. D’ici là, un accès ne s’ouvre qu’au dirigeant.'
}

/** Le profil n'est exigé que si la question s'affiche : « Dossier » prévue ET les trois cases ouvertes (B6b, relecture du 04/12/2026). */
export function profilExigeALaCreation(caseDossierPrevue: boolean, troisCasesExportees: boolean): boolean {
  return caseDossierPrevue && troisCasesExportees
}
/** Le refus de la création, dit avant le clic : aucun profil, ou un salarié qui ne s'offre pas encore. */
export function refusDuProfil(profil: ProfilDeLAcces | null, lecturesResserrees: boolean): string | null {
  if (profil === null) return REFUS_SANS_PROFIL
  return profil === 'salarie' ? raisonSansLeSalarie(lecturesResserrees) : null
}

/**
 * L'accès qu'une création vient d'ouvrir, retrouvé dans la liste relue : `create-client-access` ne rend pas son identifiant,
 * et range l'adresse telle qu'elle est partie, sans ses blancs de bord. Une liste lue en partie, aucune ligne ou plus d'une à
 * cette adresse : aucun accès — la case ne se coche pas au hasard, et la raison se dit.
 */
export function accesCreeDansLaListe(
  lignes: readonly { id: string; email: string | null }[], complete: boolean, adresse: string,
): { id: string } | { raison: string } {
  if (!complete) return { raison: 'la liste des accès relue après la création est incomplète' }
  const trouves = lignes.filter((l) => l.email === adresse.trim())
  if (trouves.length !== 1) return { raison: 'l’accès créé ne se retrouve pas, seul, dans la liste relue' }
  return { id: trouves[0].id }
}

/** Ce que dit la création quand la case « Dossier » du dirigeant n'a pas été cochée : l'accès reste, sans elle. */
export function dossierNonCocheALaCreation(adresse: string, raison: string): string {
  return `L’accès de ${adresse} est créé, mais la case « Dossier » n’a pas été cochée (${raison}) : cochez-la dans la liste `
    + 'des accès, avant « Banque », « Caisse » ou « Achats ».'
}

/** L'auteur d'une pièce déposée par le client (B6b) : le compte de la session, exigé — sans lui, rien ne part. */
export const REFUS_SANS_AUTEUR_AU_DEPOT = 'Ta session ne se lit pas : reconnecte-toi, puis dépose de nouveau ce fichier.'
/** Une ERREUR de la lecture du compte (réseau) n'est pas une session absente : elle se dit autrement, côté fermé comme elle. */
export const REFUS_VERIFICATION_DU_COMPTE_ECHOUEE = 'La vérification de ton compte n’a pas abouti : réessaie dans un instant, ton fichier n’est pas parti.'
export function auteurDuDepot(compteDeLaSession: string | null | undefined): { auteur: string } | { refus: string } {
  return typeof compteDeLaSession === 'string' && compteDeLaSession !== ''
    ? { auteur: compteDeLaSession }
    : { refus: REFUS_SANS_AUTEUR_AU_DEPOT }
}

/** Ce que rend `doublon_au_depot`, jugé : un booléen, sinon une erreur — jamais « pas de doublon » d'un rendu illisible. */
export function doublonDuRendu(data: unknown, erreur: { message?: unknown } | null): { doublon: boolean } | { erreur: string } {
  if (erreur !== null) {
    return { erreur: `Vérification des doublons impossible : ${typeof erreur.message === 'string' ? erreur.message : 'refus de la base'}` }
  }
  return typeof data === 'boolean' ? { doublon: data } : { erreur: 'Vérification des doublons impossible : la base n’a pas rendu de réponse lisible.' }
}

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
 * UNE LIGNE D'UNE SAUVEGARDE D'AVANT B6A, RESTAURÉE APRÈS ELLE (conception 61, § 6.2 ; branchée par B6b dans la
 * restauration, `contenuALaRestauration`) : un accès sans la clé `droit_dossier` la reçoit vraie, comme la migration l'a donnée aux accès d'alors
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
