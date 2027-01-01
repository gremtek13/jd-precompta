// LES DOCUMENTS ET LES DEMANDES DU CABINET, À L'ÉCRAN (espace client, ligne 51.5, étape B3a ; la base : B2,
// lib/documentsEtDemandes.ts). Ce module dit ce que les écrans montrent — les lignes telles que la base les rend, qui a
// ouvert un document, ce qu'une confirmation nomme, ce qu'un client peut joindre à sa réponse — sans lire ni écrire : la
// lecture vit dans lib/documentsEtDemandesLecture.ts, les gestes dans les écrans et lib/documentsEtDemandesEcriture.ts.
// Les écrans ne se montent que sous `DOCUMENTS_ET_DEMANDES_PREVUS`, baissé tant que la migration n'est pas en base.
//
// Ce que le CLIENT lit ici se dit à lui, au tutoiement, sans un mot du cabinet (MOTS_DU_CABINET, lib/espaceVentes.ts) :
// documentsEtDemandesVue.test.ts passe chacune de ses phrases au garde des mots.

import {
  CE_QU_ATTEND_UNE_DEMANDE, etatDUneDemande, MOTIFS_DE_CLOTURE, NATURES_DES_DOCUMENTS, type EtatDUneDemande,
} from './documentsEtDemandes'
import { formatDate } from './format'

// ── Les lignes, telles que la migration les pose ──────────────────────────────────────────────────────────────────────
export interface DocumentDuCabinet {
  id: string
  dossier_id: string
  titre: string
  nature: string
  exercice: number | null
  chemin: string
  nom_fichier: string
  sha256: string
  taille: number
  type_mime: string
  publie_par: string
  publie_le: string
  retire_par: string | null
  retire_le: string | null
}

export interface LectureDUnDocument {
  id: string
  dossier_id: string
  document_id: string
  lecteur: string
  lu_le: string
}

export interface DemandeDuCabinet {
  id: string
  dossier_id: string
  objet: string
  detail: string | null
  echeance: string | null
  attendu: string
  auteur: string
  ouverte_le: string
  close_par: string | null
  close_le: string | null
  motif_de_cloture: string | null
}

export interface ReponseALaDemande {
  id: string
  dossier_id: string
  demande_id: string
  auteur: string
  texte: string | null
  fichier: string | null
  piece_id: string | null
  document_id: string | null
  fichier_sha256: string | null
  ecrite_le: string
}

export interface RelanceDeLaDemande {
  id: string
  dossier_id: string
  demande_id: string
  canal: string
  email_id: string | null
  relancee_par: string
  relancee_le: string
}

/** Un accès du dossier, tel que le cabinet le lit (`memberships`) : le compte, son adresse, sa case « Documents ». */
export interface AccesDuDossier {
  user_id: string
  email: string | null
  droit_documents: boolean | null
}

/** Un dépôt du chemin d'aujourd'hui, qu'une réponse peut citer : une pièce ou un document du dossier. */
export interface DepotCitable {
  genre: 'piece' | 'document'
  id: string
  nom_fichier: string
  created_at: string
}

// ── Les mots d'une ligne ──────────────────────────────────────────────────────────────────────────────────────────────
/** La nature d'un document dite, ou « nature inconnue » — jamais une valeur devinée. */
export function natureDite(nature: string): string {
  return nature in NATURES_DES_DOCUMENTS ? NATURES_DES_DOCUMENTS[nature as keyof typeof NATURES_DES_DOCUMENTS] : 'Nature inconnue'
}

/** Ce qu'une demande attend, dit. */
export function attenduDit(attendu: string): string {
  return attendu in CE_QU_ATTEND_UNE_DEMANDE ? CE_QU_ATTEND_UNE_DEMANDE[attendu as keyof typeof CE_QU_ATTEND_UNE_DEMANDE] : 'Inconnu'
}

/** Le motif d'une clôture, dit. */
export function motifDit(motif: string | null): string {
  return motif !== null && motif in MOTIFS_DE_CLOTURE ? MOTIFS_DE_CLOTURE[motif as keyof typeof MOTIFS_DE_CLOTURE] : 'Motif inconnu'
}

/**
 * Le titre d'un document, avec sa nature et son exercice : « Liasse 2025 — La liasse fiscale, exercice 2025 ». Les espaces à
 * l'intérieur des guillemets et avant le tiret sont insécables (règle typographique française) : sans elles, le titre d'une
 * fenêtre pouvait passer à la ligne entre le titre et « » », ou en commencer une par « » » ou par le tiret.
 */
export function documentDit(d: Pick<DocumentDuCabinet, 'titre' | 'nature' | 'exercice'>): string {
  return `«\u00a0${d.titre}\u00a0»\u00a0— ${natureDite(d.nature)}${d.exercice === null ? '' : `, exercice ${d.exercice}`}`
}

// ── Qui a ouvert un document (côté cabinet) ──────────────────────────────────────────────────────────────────────────
export interface OuvertureDite {
  /** L'adresse de l'accès ; nulle quand le compte n'est plus un accès du dossier (son accès retiré). */
  email: string | null
  lu_le: string
}

/**
 * Les premières ouvertures d'un document, par ordre de date, chacune sous l'adresse de son accès. Un compte qui n'est plus
 * un accès du dossier se dit sans adresse : la preuve reste, l'adresse ne se devine pas.
 */
export function ouverturesDuDocument(
  documentId: string, lectures: readonly LectureDUnDocument[], acces: readonly AccesDuDossier[],
): OuvertureDite[] {
  const parCompte = new Map(acces.map((a) => [a.user_id, a.email]))
  return lectures
    .filter((l) => l.document_id === documentId)
    .sort((a, b) => Date.parse(a.lu_le) - Date.parse(b.lu_le) || (a.id < b.id ? -1 : 1))
    .map((l) => ({ email: parCompte.get(l.lecteur) ?? null, lu_le: l.lu_le }))
}

/** Les accès qui portent la case « Documents » : ceux qui liront un document publié. */
export function lecteursDesDocuments(acces: readonly AccesDuDossier[]): string[] {
  return acces.filter((a) => a.droit_documents === true).map((a) => a.email ?? 'un accès sans adresse lue')
}

// ── Ce que nomment les confirmations du cabinet ───────────────────────────────────────────────────────────────────────
export interface Confirmation {
  titre: string
  paragraphes: readonly string[]
  bouton: string
}

/** Publier : le document, son fichier, et QUI le lira — les accès « Documents » lus en entier, ou personne. */
export function confirmationDeLaPublication(
  saisie: { titre: string; nature: string; exercice: number | null }, nomFichier: string, lecteurs: readonly string[],
): Confirmation {
  return {
    titre: `Publier ${documentDit(saisie)}`,
    paragraphes: [
      `Le fichier « ${nomFichier} » se dépose dans l’espace privé des documents du dossier, sous son empreinte : son nom n’y va pas, il reste dans la liste.`,
      lecteurs.length === 0
        ? 'Aucun accès de ce dossier ne porte la case « Documents » : personne ne le lira tant que vous ne la cochez pas sur un accès (onglet Accès client).'
        : `Le liront, dans leur espace : ${lecteurs.join(', ')} — les accès qui portent la case « Documents ». Leur première ouverture se date.`,
      'Un document publié ne se modifie pas : pour le corriger, retirez-le et publiez le bon.',
    ],
    bouton: 'Déposer et publier',
  }
}

/** Retirer : le document, et ce qui reste — le fichier, la ligne, la preuve de ses lectures (nul : non comptée, ouvertures lues en partie). */
export function confirmationDuRetrait(document: DocumentDuCabinet, nombreDOuvertures: number | null): Confirmation {
  return {
    titre: `Retirer ${documentDit(document)}`,
    paragraphes: [
      'Les accès « Documents » ne le liront plus. Le retrait ne se défait pas : pour le remettre, publiez-le de nouveau.',
      nombreDOuvertures === null
        ? 'Le fichier, la ligne et la preuve de ses ouvertures restent au dossier.'
        : nombreDOuvertures === 0
        ? 'Personne ne l’a encore ouvert. Le fichier et la ligne restent au dossier.'
        : `Le fichier, la ligne et la preuve de ${nombreDOuvertures === 1 ? 'sa première ouverture' : `ses ${nombreDOuvertures} premières ouvertures`} restent au dossier.`,
    ],
    bouton: 'Retirer le document',
  }
}

// ── La relance d'une demande par e-mail (étape B3b) ───────────────────────────────────────────────────────────────────
/** Un accès du dossier tel que la relance par e-mail le lit (`memberships`) : le compte, et son adresse. */
export interface AccesARelancer {
  user_id: string
  email: string | null
  /** La case « Dossier » (B6a), lue sous `CASE_DOSSIER_PREVUE` seulement ; absente avant elle. */
  droit_dossier?: boolean | null
}

// La forme d'adresse que `send-email` exige de l'accès (son `EMAIL_REGEX`) : un accès qui ne la porte pas serait refusé
// après le clic, il ne se propose donc pas.
const ADRESSE_LISIBLE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Les accès proposés à la relance par e-mail, et ceux qui ne le sont pas, comptés par raison. */
export interface AccesProposables {
  proposables: { user_id: string; email: string }[]
  sansAdresse: number
  /** D'adresse lisible, mais sans la case « Dossier » (B6C-Q3 (A)) : 0 tant que la case ne se lit pas. */
  sansDossier: number
}

/**
 * Les accès que la relance par e-mail peut viser (B3B-Q1 : un accès choisi à chaque relance), sur des accès LUS EN ENTIER :
 * ceux dont l'adresse est lisible, par ordre d'adresse, et le nombre de ceux qui n'en ont pas, que l'écran dit. La case
 * « Dossier » lue (`caseDossierLue`, `CASE_DOSSIER_PREVUE` passé par l'appelant au rendu), un accès qui ne la porte pas — ou
 * dont la ligne ne la dit pas : le côté fermé — ne se propose pas non plus (B6C-Q3 (A), « oui » du cabinet du 04/12/2026) :
 * sous B6c, il ne lit plus « Mes demandes », et `send-email` refuserait la relance (sa `CASE_DOSSIER_EN_BASE`).
 */
export function accesProposables(acces: readonly AccesARelancer[], caseDossierLue: boolean): AccesProposables {
  const lisibles = acces
    .map((a) => ({ user_id: a.user_id, email: (a.email ?? '').trim(), dossier: a.droit_dossier === true }))
    .filter((a) => ADRESSE_LISIBLE.test(a.email))
  const proposables = lisibles
    .filter((a) => !caseDossierLue || a.dossier)
    .map(({ user_id, email }) => ({ user_id, email }))
    .sort((a, b) => (a.email < b.email ? -1 : a.email > b.email ? 1 : a.user_id < b.user_id ? -1 : 1))
  return { proposables, sansAdresse: acces.length - lisibles.length, sansDossier: lisibles.length - proposables.length }
}

/** Ce que l'écran dit des accès qui ne se proposent pas, au vous du cabinet : une phrase par raison, aucune s'il n'y en a pas. */
export function phrasesDesAccesNonProposes(p: AccesProposables): string[] {
  const un = (n: number) => (n === 1 ? 'Un accès' : `${n} accès`)
  const verbe = (n: number) => (n === 1 ? 'se propose' : 'se proposent')
  if (p.proposables.length === 0) {
    return [p.sansDossier > 0
      ? 'Aucun accès de ce dossier ne porte à la fois une adresse électronique lisible et la case « Dossier » : la relance par e-mail ne s’offre pas.'
      : 'Aucun accès de ce dossier ne porte d’adresse électronique lisible : la relance par e-mail ne s’offre pas.']
  }
  return [
    ...(p.sansAdresse > 0 ? [`${un(p.sansAdresse)} sans adresse électronique lisible ne ${verbe(p.sansAdresse)} pas à la relance par e-mail.`] : []),
    ...(p.sansDossier > 0
      ? [`${un(p.sansDossier)} sans la case « Dossier » ne ${verbe(p.sansDossier)} pas à la relance par e-mail : `
        + `${p.sansDossier === 1 ? 'il ne lit' : 'ils ne lisent'} pas « Mes demandes ».`]
      : []),
  ]
}

/** Le choix d'office : l'accès s'il est seul, sinon aucun — le cabinet choisit (B3B-Q1). */
export function accesProposeDOffice(proposables: readonly { user_id: string }[]): string | null {
  return proposables.length === 1 ? proposables[0].user_id : null
}

/**
 * Le plafond commun (B3BR-Q1 (A), 04/12/2026) : la relance d'une demande compte, avec les e-mails des factures, des devis et
 * de leurs relances, dans les trente e-mails par dossier et par jour de Paris que `send-email` lit avant l'envoi (son
 * `PLAFOND_CLIENT_PAR_JOUR`) ; au-delà, son refus se dit après le clic, mot pour mot. Dit avant le clic, jamais calculé ici :
 * l'écran ne lit pas le journal des envois.
 */
export const PLAFOND_DE_LA_RELANCE_PAR_EMAIL =
  'Elle compte, avec les e-mails des factures, des devis et de leurs relances, dans les trente e-mails que ce dossier peut envoyer par jour : au-delà, elle ne part pas et attend le lendemain.'

/** Pourquoi la relance ne part pas encore : aucun accès choisi. */
export const CHOISIS_L_ACCES = 'Choisissez l’accès à qui l’e-mail part.'

/**
 * Relancer par e-mail : l'adresse où l'e-mail part, ce qu'il dit (l'objet et l'échéance, jamais le détail — B3B-Q2), la
 * signature du cabinet (B3B-Q3), et qu'un e-mail parti ne se rattrape pas.
 */
export function confirmationDeLaRelanceParEmail(
  demande: Pick<DemandeDuCabinet, 'objet' | 'echeance'>, adresse: string | null,
): Confirmation {
  return {
    titre: `Relancer par e-mail la demande « ${demande.objet} »`,
    paragraphes: [
      adresse === null ? CHOISIS_L_ACCES : `L’e-mail part à ${adresse}, l’adresse de cet accès.`,
      `Il dit l’objet de la demande, « ${demande.objet} »${demande.echeance === null ? ', sans échéance' : `, et son échéance, le ${formatDate(demande.echeance)}`}, et invite à y répondre depuis « Mes demandes ». Le détail de la demande ne part pas, ni aucun message libre.`,
      'Il est signé du nom de votre cabinet, tel que la base le porte.',
      'Un e-mail parti ne se rattrape pas. La relance s’inscrit ensuite, datée, dans l’espace du client.',
      PLAFOND_DE_LA_RELANCE_PAR_EMAIL,
    ],
    bouton: 'Envoyer la relance',
  }
}

/**
 * Ce que l'écran dit d'une relance partie (`send-email` a répondu `ok`) : inscrite, ou partie sans s'inscrire — la demande ne
 * la dira pas, et la renvoyer enverrait un second e-mail.
 */
export function issueDeLaRelanceParEmail(objet: string, adresse: string, relanceInscrite: unknown): { genre: 'ok' | 'erreur'; texte: string } {
  return relanceInscrite === true
    ? { genre: 'ok', texte: `La demande « ${objet} » est relancée par e-mail à ${adresse} ; la relance s’inscrit dans l’espace du client.` }
    : { genre: 'erreur', texte: `L’e-mail est parti à ${adresse}, mais la relance n’a pas pu être inscrite : la demande ne la dira pas. Ne la renvoyez pas, le client a reçu l’e-mail.` }
}

/** Les relances d'une demande, dites au cabinet : leur nombre et la dernière, « par e-mail » quand elle l'était. */
export function relancesDitesAuCabinet(relances: readonly RelanceDeLaDemande[]): string | null {
  if (relances.length === 0) return null
  const derniere = relances[relances.length - 1]
  return `relancée ${relances.length} fois, la dernière le ${formatDate(derniere.relancee_le)}${derniere.canal === 'email' ? ' par e-mail' : ''}`
}

/** La dernière relance, dite au client dans « Mes demandes » : « par e-mail » quand elle l'était. */
export function derniereRelanceDiteAuClient(derniere: RelanceDeLaDemande): string {
  return `ton cabinet t’a relancé${derniere.canal === 'email' ? ' par e-mail' : ''} le ${formatDate(derniere.relancee_le)}`
}

/** Clore : la demande, le motif, et ce que la clôture change (plus de réponse, plus de relance). */
export function confirmationDeLaCloture(demande: Pick<DemandeDuCabinet, 'objet'>, motif: string): Confirmation {
  return {
    titre: `Clore la demande « ${demande.objet} »`,
    paragraphes: [
      `Motif : ${motifDit(motif)}.`,
      'Une demande close ne se rouvre pas : le client n’y répond plus, et elle ne se relance plus. Les réponses déjà écrites restent.',
      ...(motif === 'remplacee' ? ['Ouvrez ensuite la demande qui la remplace : une demande ne se modifie pas.'] : []),
    ],
    bouton: 'Clore la demande',
  }
}

// ── Les demandes et leurs états ───────────────────────────────────────────────────────────────────────────────────────
export interface DemandeDite {
  demande: DemandeDuCabinet
  etat: EtatDUneDemande
  reponses: ReponseALaDemande[]
  relances: RelanceDeLaDemande[]
}

/**
 * Chaque demande avec son état DÉDUIT, ses réponses et ses relances par ordre de date — sur des listes lues EN ENTIER :
 * l'appelant ne l'appelle qu'alors (l'état « ouverte » d'une demande dont une réponse manquerait mentirait). Les demandes
 * ouvertes d'abord (en retard, puis ouvertes, puis répondues), les closes ensuite, chaque groupe de la plus récente à la
 * plus ancienne.
 */
export function demandesDites(
  demandes: readonly DemandeDuCabinet[], reponses: readonly ReponseALaDemande[], relances: readonly RelanceDeLaDemande[],
  aujourdhui: string,
): DemandeDite[] {
  const parDate = <T extends { id: string }>(date: (x: T) => string) => (a: T, b: T) =>
    Date.parse(date(a)) - Date.parse(date(b)) || (a.id < b.id ? -1 : 1)
  const rang: Record<EtatDUneDemande, number> = { en_retard: 0, ouverte: 1, repondue: 2, close: 3 }
  return demandes
    .map((demande) => {
      const siennes = reponses.filter((r) => r.demande_id === demande.id).sort(parDate((r) => r.ecrite_le))
      return {
        demande,
        etat: etatDUneDemande(demande, siennes.length, aujourdhui),
        reponses: siennes,
        relances: relances.filter((r) => r.demande_id === demande.id).sort(parDate((r) => r.relancee_le)),
      }
    })
    .sort((a, b) => rang[a.etat] - rang[b.etat] || parDate<DemandeDuCabinet>((d) => d.ouverte_le)(b.demande, a.demande))
}

/** Ce qu'une réponse a joint, dit — y compris quand le cabinet a supprimé le dépôt depuis (B2-Q3). */
export function fichierDeLaReponseDit(r: ReponseALaDemande, nomDuDepot: string | null): string | null {
  if (r.fichier === null) return null
  const genre = r.fichier === 'piece' ? 'une pièce' : 'un document'
  const lien = r.fichier === 'piece' ? r.piece_id : r.document_id
  if (lien === null) return `Un fichier était joint (${genre}) ; il n’est plus au dossier.`
  return nomDuDepot === null ? `Fichier joint : ${genre}.` : `Fichier joint : « ${nomDuDepot} ».`
}

// ── Côté client ───────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Ce que le client peut joindre à sa réponse, comme la base le juge (`repondre_a_la_demande`) : une pièce qu'il a déposée
 * lui-même, ou un document du dossier, depuis l'ouverture de la demande, qu'aucune réponse ne cite encore. Les plus
 * récents d'abord. Sur des listes lues en entier seulement : l'appelant n'offre rien sinon.
 */
export function depotsCitables(
  demande: Pick<DemandeDuCabinet, 'ouverte_le'>,
  pieces: readonly { id: string; nom_fichier: string; created_at: string; uploaded_by: string | null }[],
  documents: readonly { id: string; nom_fichier: string; created_at: string }[],
  reponses: readonly ReponseALaDemande[],
  moi: string,
): DepotCitable[] {
  const depuis = Date.parse(demande.ouverte_le)
  const pieceCitee = new Set(reponses.map((r) => r.piece_id).filter((x): x is string => x !== null))
  const documentCite = new Set(reponses.map((r) => r.document_id).filter((x): x is string => x !== null))
  const rendus: DepotCitable[] = [
    ...pieces
      .filter((p) => p.uploaded_by === moi && Date.parse(p.created_at) >= depuis && !pieceCitee.has(p.id))
      .map((p) => ({ genre: 'piece' as const, id: p.id, nom_fichier: p.nom_fichier, created_at: p.created_at })),
    ...documents
      .filter((d) => Date.parse(d.created_at) >= depuis && !documentCite.has(d.id))
      .map((d) => ({ genre: 'document' as const, id: d.id, nom_fichier: d.nom_fichier, created_at: d.created_at })),
  ]
  return rendus.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || (a.id < b.id ? -1 : 1))
}

/** Qui a écrit une réponse, dit au client : lui, ou un autre accès de son dossier — jamais un nom deviné. */
export function auteurDitAuClient(auteur: string, moi: string): string {
  return auteur === moi ? 'Toi' : 'Un autre accès de ton dossier'
}

/** La phrase d'en-tête de « Mes documents ». */
export const PRESENTATION_DE_MES_DOCUMENTS = 'Les documents que ton cabinet met à ta disposition : ta 2035, ta liasse, tes '
  + 'comptes annuels, une attestation, ta lettre de mission, un courrier. Ton cabinet voit que tu as ouvert un document, et '
  + 'quand : la première fois seulement.'

/** La phrase d'en-tête de « Mes demandes ». */
export const PRESENTATION_DE_MES_DEMANDES = 'Ce que ton cabinet te demande. Pour joindre un fichier, dépose-le d’abord dans '
  + '« Mes pièces », puis choisis-le ici ; un document ajouté à ton dossier depuis la demande, par toi, un autre accès ou ton '
  + 'cabinet, se choisit aussi. Ta réponse ne se modifie pas une fois envoyée ; tu peux en envoyer une autre tant que la '
  + 'demande n’est pas close.'

// Les mots du choix du fichier (DEMDOC-Q1 (A), tranchée le 27/12/2026 : la règle gardée, les textes rendus vrais) : la liste
// offre ce que `depotsCitables` rend — une pièce que le client a déposée lui-même, ou tout document du dossier, le sien, celui
// d'un autre accès ou celui du cabinet, depuis l'ouverture de la demande. Ni « ton dépôt » ni « déposé dans « Mes pièces » »
// seuls : un document du cabinet y figure aussi. (Le refus de la base, « un dépôt que tu as fait », attend sa migration.)
export const LIBELLE_DU_FICHIER_A_JOINDRE =
  'Fichier à joindre (une pièce que tu as déposée, ou un document de ton dossier, depuis l’ouverture de cette demande)'
export const AUCUN_FICHIER_A_JOINDRE = 'Aucun fichier à joindre'
/** Le bandeau d'une lecture partielle de ce qui se joint : les pièces de l'appelant et les documents du dossier. */
export const FICHIERS_A_JOINDRE = 'Les fichiers à joindre'

/** Le lien d'une demande vers « Mes pièces », où se fait le dépôt qu'elle attend. */
export const LIEN_DEPOSER_DANS_MES_PIECES = 'Déposer dans « Mes pièces »'

/**
 * Le lien vers « Mes pièces » s'offre-t-il sous une demande (relecture de « Mes pièces », 04/12/2026) ? Une demande ne reçoit
 * pas de fichier elle-même — elle cite un dépôt déjà fait (`depotsCitables`) — et le client devait quitter l'écran pour le
 * trouver. Seulement sur une demande OUVERTE (pas close) qui attend un fichier (`fichier` ou `les_deux`), et seulement si la
 * route existe pour cet accès (`mesPiecesOuverte` : la règle des modules du cabinet, celle qui monte la route) — jamais un
 * lien vers une adresse qui renverrait à l'accueil.
 */
export function lienDeDepotOffert(demande: Pick<DemandeDuCabinet, 'attendu' | 'close_le'>, mesPiecesOuverte: boolean): boolean {
  return mesPiecesOuverte && demande.close_le === null && (demande.attendu === 'fichier' || demande.attendu === 'les_deux')
}

/** Ce que dit « Mes documents » à un accès qui ne porte plus « Documents » sur la société affichée. */
export const SANS_LA_CASE_DOCUMENTS = 'Ton cabinet n’a pas ouvert « Documents » dans ton espace pour cette société : ses documents ne s’affichent '
  + 'pas ici. Demande-lui de l’ouvrir.'

// ── Les entrées de l'espace client ────────────────────────────────────────────────────────────────────────────────────
// Réexporté de lib/documentsEtDemandesVueDrapeau.ts, une feuille que le démarrage lit sans tirer ce module (coqueSansModuleLourd.test.ts).
export { mesDocumentsOuverts, mesDemandesOuvertes } from './documentsEtDemandesVueDrapeau'
