import { jourDit, quiEcritLaCaisse, refus, refusDeLAncienne, sansLOperation, type DossierDeLaCaisse } from './caisse'
import {
  anneeFigee, caisseRejouee, dossierDuClient, refusDuRetraitDuClient, type DossierDuClient, type JourDeLaCaisseDuClient,
  type OperationDuClient,
} from './caisseClient'
import type { LectureDeLaCaisseDuClient } from './caisseClientLecture'
import { euros, lireLeMontantSaisi, soldeAuJour } from './caisseEcran'
import {
  CORRECTION_DU_PAIEMENT_EXPORTEE, correctionOfferteSelon, correctionSansChangement, jugerLaCorrectionDuClientSelon,
  motsDuRemedeSelon, RIEN_A_CORRIGER,
} from './correctionDuPaiement'
import { pourLEspace } from './espaceVentes'
import { formatDate } from './format'
import { montantsAuFormatDeLApplication } from './montantsDesRefus'
import {
  especesEntrentPour, jugerLeReglementDuClientSelon, PAIEMENT_PAR_LA_CAISSE_EXPORTE, type PieceDuPaiementDuClient,
  type SaisieDuReglement,
} from './paiementParLaCaisse'
import type { Piece } from './types'

// Un signe tapé, même devant un zéro (« -0 ») : la règle commune lit « -0 » comme 0, et le client ne signe jamais ses espèces.
const avecUnSigne = (texte: string): boolean => /^\s*[-\u2212]/.test(texte)

// LE PAIEMENT D'UNE PIÈCE PAR LA CAISSE, DEPUIS « MES PIÈCES » (espace client, ligne 26.6, étape C12b ; CAISSE2-Q4, (A)). La
// conception : HISTORIQUE.md, « LA CAISSE : LA SAISIE DU PRATICIEN ET LA PIÈCE RÉGLÉE PAR LA CAISSE — LA CONCEPTION REPRISE
// (CAISSE-Q1 ET Q4) », § 8, « Ce que voit le client » ; la base : `regler_piece_par_la_caisse` (la migration
// `paiement_par_la_caisse`), dont la migration `caisse_du_client` ouvre la branche du client, et `retirer_operation_caisse`.
//
// Le praticien qui porte la case « Caisse » dit qu'il a payé une pièce de « Mes pièces » en espèces de sa caisse — ou qu'il en
// a reçu les espèces, pour une pièce de vente — : un jour et un montant, LES SIENS. L'écran ne lui montre JAMAIS le montant de
// la pièce : il n'en lit que le SENS (`especesEntrentPour`, sur le signe du montant lu), pour signer ce qui part comme le relevé
// — une sortie pour un achat, une entrée pour une vente, l'inverse pour un avoir —, et le client tape un montant sans signe.
//
// CE MODULE NE RECOPIE AUCUNE RÈGLE DE LA BASE : les refus avant le clic sont ceux de `jugerLeReglementDuClientSelon`
// (lib/paiementParLaCaisse.ts, la branche du client), dans leur ordre et sous leurs mots, sur la caisse REJOUÉE de « Ma caisse »
// (lib/caisseClient.ts, `caisseRejouee`) ; le retrait, ceux de `refusDuRetraitDuClient`. Ce qu'il ne lit pas — l'ouverture du
// dossier, l'exemplaire d'une facture source, le plafond d'une pièce validée, le reste au centime (qui lit le relevé et le
// montant) — reste au jugement de la base, et l'écran redit sa phrase après le clic. Les seules règles propres à l'écran sont
// celles de SON formulaire : un montant sans signe, une date dans les années que la caisse a lues, une année que la lecture dit
// figée.
//
// PUR : aucun appel au réseau, aucun import du client Supabase (le type de la lecture seulement).

/** La première année de la caisse que « Mes pièces » lit : celle d'avant l'année en cours, comme « Ma caisse » l'offre. */
export function premiereAnneeLue(anneeEnCours: number): number {
  return anneeEnCours - 1
}

/** Une pièce se paie-t-elle par la caisse ? Une pièce d'achat ou de vente ; une note de frais est payée de la poche. */
export function payableParLaCaisse(piece: Pick<Piece, 'type_piece'>): boolean {
  return piece.type_piece === 'achat' || piece.type_piece === 'vente'
}

/**
 * La pièce telle que le jugement du client la lit : son type et le SENS de ses espèces. Le seul endroit où le montant de la
 * pièce est touché — pour son signe — ; il ne va pas plus loin.
 */
export function pieceVueParLeClient(piece: Pick<Piece, 'id' | 'type_piece' | 'montant_ttc'>): PieceDuPaiementDuClient {
  return { id: piece.id, type_piece: piece.type_piece, especesEntrent: especesEntrentPour(piece) }
}

// ── La caisse que « Mes pièces » lit ──────────────────────────────────────────────────────────────────────────────────

/** Ce que l'écran sait de la caisse, pour dire les paiements et offrir les gestes. */
export type CaisseDeMesPieces =
  /** La case « Caisse » n'est pas sur la société affichée : « Mes pièces » est celle d'hier. */
  | { etat: 'fermee' }
  /** Pas encore revenue : rien n'est dit, rien n'est offert. */
  | { etat: 'attente' }
  /**
   * Illisible, sans la case à la base, ou lue en partie : la phrase le dit ; aucun paiement n'est dit, aucun geste offert. Le motif
   * de la base (« permission denied for table … », « 1 ligne lue sur 2 ») n'est pas dans la phrase : l'écran le met en infobulle
   * (PRAT-Q1 (A), 02/12/2026 — la règle de `BandeauLecturePartielle` sous `technique={false}`) ; nul quand il n'y en a pas.
   */
  | { etat: 'muette'; texte: string; motif: string | null }
  | {
    etat: 'lue'
    operations: readonly OperationDuClient[]
    jours: readonly JourDeLaCaisseDuClient[]
    /** Le dossier tel que les règles le lisent, sur la caisse rejouée ; nul quand elle ne se rejoue pas ou ne s'ouvre pas. */
    dossier: DossierDeLaCaisse | null
    /** Pourquoi aucun geste ne s'offre, quand aucun ne s'offre ; nul sinon. */
    raison: string | null
  }

/**
 * Le paiement du client s'ouvre-t-il sur CE dossier ? Les refus que `regler_piece_par_la_caisse` opposerait à TOUT paiement du
 * client, dans son ordre et sous ses mots : l'accès « Caisse » d'un dossier ni exonéré ni en franchise (`qui_ecrit_la_caisse`),
 * puis le dossier en trésorerie. Le paiement ne lit pas la nature des recettes : sans elle, il s'ouvre.
 */
export function paiementDuClientOuvert(dossier: Pick<DossierDuClient, 'statut_tva' | 'mode_comptable'>): string | null {
  const qui = quiEcritLaCaisse({ cabinet: false, accesCaisse: true, statutTva: dossier.statut_tva })
  if (qui.refus) return qui.refus.message
  if (dossier.mode_comptable !== 'tresorerie') return refus('tresorerie').message
  return null
}

/**
 * La caisse de « Mes pièces », de la lecture : rien sans la case ; rien avant le retour, ni d'une autre société ou d'une autre
 * année ; sa phrase sur une lecture ratée ou partielle ; lue en entier, ses opérations, et ses gestes si la caisse se rejoue,
 * si le paiement du client s'ouvre et si les pièces sont lues en entier.
 */
export function caisseDeMesPieces(e: {
  ouverte: boolean
  lecture: LectureDeLaCaisseDuClient | null
  dossierId: string
  anneeEnCours: number
  moi: string
  aujourdhui: string
  // Les pièces de « Mes pièces » : lues en entier, pas encore revenues, ou lues en partie. Pas encore revenues, aucun geste et aucune
  // phrase : un échec ne s'affirme pas pendant le chargement (PRAT2, 02/12/2026).
  pieces: 'en_entier' | 'en_cours' | 'en_partie'
}): CaisseDeMesPieces {
  if (!e.ouverte) return { etat: 'fermee' }
  const l = e.lecture
  if (l === null || l.dossierId !== e.dossierId || l.annee !== premiereAnneeLue(e.anneeEnCours)) return { etat: 'attente' }
  if (l.etat === 'echec') {
    return { etat: 'muette', texte: 'Ta caisse n’a pas pu être lue : tes paiements en espèces ne s’affichent pas ici, et aucun ne t’est proposé. Relis ta caisse ; si elle ne s’affiche toujours pas, recharge la page.', motif: l.motif }
  }
  if (l.etat === 'sans_caisse') {
    return { etat: 'muette', texte: 'Ton cabinet n’a pas ouvert « Caisse » dans ton espace pour cette société : tes paiements en espèces ne s’affichent pas ici. Demande-lui de l’ouvrir.', motif: null }
  }
  if (!l.operations.complete || !l.jours.complete) {
    const motif = l.operations.motif ?? l.jours.motif ?? 'lecture incomplète'
    return { etat: 'muette', texte: 'Ta caisse n’a pas pu être lue en entier : tes paiements en espèces ne s’affichent pas ici, et aucun ne t’est proposé. Relis ta caisse ; si elle ne s’affiche toujours pas, recharge la page.', motif }
  }
  const base = { etat: 'lue' as const, operations: l.operations.lignes, jours: l.jours.lignes }
  const rejouee = caisseRejouee(l.jours.lignes, l.operations.lignes, premiereAnneeLue(e.anneeEnCours))
  if (rejouee.etat === null) {
    return { ...base, dossier: null, raison: `Ta caisse ne se recompose pas sur ce qui a été lu (${rejouee.motif}) : aucun paiement en espèces ne t’est proposé. Recharge la page ; si cela dure, dis-le à ton cabinet.` }
  }
  const fermee = paiementDuClientOuvert(l.dossier)
  if (fermee !== null) return { ...base, dossier: null, raison: fermee }
  if (e.pieces === 'en_cours') return { ...base, dossier: null, raison: null }
  if (e.pieces === 'en_partie') {
    return { ...base, dossier: null, raison: 'Tes pièces n’ont pas pu être lues en entier : aucun paiement en espèces ne t’est proposé. Recharge la page.' }
  }
  const dossier = dossierDuClient({ dossier: l.dossier, moi: e.moi, aujourdhui: e.aujourdhui }, l.nature, rejouee.etat)
  return { ...base, dossier, raison: null }
}

// ── Les paiements d'une pièce ─────────────────────────────────────────────────────────────────────────────────────────

/** Les paiements par la caisse d'une pièce, non retirés, du plus ancien au plus récent. */
export function paiementsDeLaPiece(pieceId: string, operations: readonly OperationDuClient[]): OperationDuClient[] {
  return operations.filter((o) => o.genre === 'paiement' && o.piece_id === pieceId && o.retire_le == null)
    .sort((a, b) => a.date.localeCompare(b.date) || a.cree_le.localeCompare(b.cree_le) || a.id.localeCompare(b.id))
}

/** Le paiement est-il du client LUI-MÊME — la règle de « Ma caisse » : ses seules saisies se retirent. */
export function paiementDuClientLuiMeme(o: Pick<OperationDuClient, 'origine' | 'cree_par'>, moi: string): boolean {
  return o.origine === 'client' && o.cree_par === moi
}

/** Qui a payé, pour le client : « par toi » pour ses seules saisies. */
export function auteurDuPaiement(o: Pick<OperationDuClient, 'origine' | 'cree_par'>, moi: string): string {
  if (o.origine === 'cabinet') return 'par ton cabinet'
  return paiementDuClientLuiMeme(o, moi) ? 'par toi' : 'depuis un autre accès'
}

/** Ce que la pièce dit d'un paiement : « Payée en espèces le 12/03/2026, 80,00 € (par toi) » ; « Encaissée » pour une entrée. */
export function paiementDit(o: Pick<OperationDuClient, 'date' | 'montant' | 'origine' | 'cree_par'>, moi: string): string {
  return `${o.montant > 0 ? 'Encaissée' : 'Payée'} en espèces le ${jourDit(o.date)}, ${euros(Math.abs(Math.round(o.montant * 100)))} (${auteurDuPaiement(o, moi)})`
}

/** Le geste qui ouvre le formulaire, selon le sens des espèces de la pièce. À la première personne, comme « + Préciser pour
 *  mon cabinet » : « Payée en espèces de ta caisse », un participe sur un bouton, se lisait comme un état de la pièce, jamais
 *  saisi (relecture du parcours du praticien à 390 px, 04/12/2026). */
export function libelleDuGeste(piece: PieceDuPaiementDuClient): string {
  return piece.especesEntrent ? 'Je l’ai encaissée en espèces' : 'Je l’ai payée en espèces'
}

/** La pièce nommée pour le client : par le jour de son dépôt, jamais par un fournisseur, un client ou un fichier. */
export function pieceNommee(deposeeLe: string): string {
  return `la pièce déposée le ${formatDate(deposeeLe)}`
}

/**
 * Une opération de genre `paiement`, nommée dans « Ma caisse » : par le jour de dépôt de sa pièce (`deposeeLe`, le
 * `created_at` lu), jamais par un fournisseur, un fichier ni un libellé ; sans ce jour (la pièce pas lue), par son sens seul.
 */
export function paiementDansMaCaisse(o: Pick<OperationDuClient, 'montant'>, deposeeLe: string | null): string {
  if (deposeeLe === null) return o.montant < 0 ? 'Pièce payée en espèces' : 'Espèces reçues pour une pièce'
  return `${o.montant < 0 ? 'Paiement' : 'Encaissement'} de ${pieceNommee(deposeeLe)}`
}

// ── Le formulaire, et ce qui en part ──────────────────────────────────────────────────────────────────────────────────

/** Ce que le praticien a tapé, tel quel : un jour, un montant SANS signe. */
export interface FormulaireDuPaiement { date: string; montant: string }

export const MONTANT_DU_PAIEMENT_ILLISIBLE = 'Le montant n’est pas un nombre : écris par exemple 80,00, sans signe.'
export const MONTANT_SANS_SIGNE = 'Écris le montant sans signe : ta caisse sait déjà si ces espèces sortent ou entrent.'

/** Une date d'avant la première année lue : la caisse rejouée ne la porte pas. */
export function avantLaCaisseLue(premiere: number): string {
  return `Ta caisse est lue ici depuis le 01/01/${premiere} : pour un paiement plus ancien, demande à ton cabinet.`
}

/** Une année que la lecture dit figée par la validation de ses comptes. */
export function anneeValidee(annee: number): string {
  return `Ton cabinet a validé tes comptes de ${annee} : ta caisse de cette année ne change plus.`
}

/** Ce qui part à `regler_piece_par_la_caisse` : la pièce, le jour, le montant SIGNÉ par le sens de ses espèces. */
export function saisieDuPaiement(f: FormulaireDuPaiement, piece: PieceDuPaiementDuClient): SaisieDuReglement {
  const lu = lireLeMontantSaisi(f.montant)
  const montant = typeof lu === 'number' ? (piece.especesEntrent ? lu : -lu) : null
  // `-0` n'est pas un montant : zéro reste zéro, que la base refuse sous ses mots.
  return { piece_id: piece.id, date: f.date === '' ? null : f.date, montant: montant === 0 ? 0 : montant }
}

export type VerdictDuPaiement =
  | { etat: 'vide' }
  | { etat: 'refuse'; message: string }
  | { etat: 'permis'; saisie: SaisieDuReglement; soldeApres: number }

/**
 * Le verdict du formulaire, avant le clic : les règles du formulaire, puis le refus de la base sur la saisie TELLE QU'ELLE
 * PART (`jugerLeReglementDuClientSelon`), aux mots du client ; permis, avec la caisse du jour après le paiement.
 */
export function verdictDuPaiement(f: FormulaireDuPaiement, piece: PieceDuPaiementDuClient, dossier: DossierDeLaCaisse,
  jours: readonly JourDeLaCaisseDuClient[], premiere: number): VerdictDuPaiement {
  return verdictDuPaiementSelon(PAIEMENT_PAR_LA_CAISSE_EXPORTE, f, piece, dossier, jours, premiere)
}

export function verdictDuPaiementSelon(enBase: boolean, f: FormulaireDuPaiement, piece: PieceDuPaiementDuClient,
  dossier: DossierDeLaCaisse, jours: readonly JourDeLaCaisseDuClient[], premiere: number): VerdictDuPaiement {
  if (f.date === '' || f.montant.trim() === '') return { etat: 'vide' }
  const lu = lireLeMontantSaisi(f.montant)
  if (lu === 'illisible') return { etat: 'refuse', message: MONTANT_DU_PAIEMENT_ILLISIBLE }
  if (lu !== null && (lu < 0 || avecUnSigne(f.montant))) return { etat: 'refuse', message: MONTANT_SANS_SIGNE }
  if (/^\d{4}-\d{2}-\d{2}$/.test(f.date) && f.date < `${premiere}-01-01`) return { etat: 'refuse', message: avantLaCaisseLue(premiere) }
  const annee = Number(f.date.slice(0, 4))
  if (anneeFigee(jours, annee) === true) return { etat: 'refuse', message: anneeValidee(annee) }
  const saisie = saisieDuPaiement(f, piece)
  const juge = jugerLeReglementDuClientSelon(enBase, saisie, dossier, [piece], 'nouveau-paiement')
  if (juge.etat === 'absent') return { etat: 'refuse', message: 'Le paiement d’une pièce par ta caisse ne s’offre pas encore.' }
  if (juge.etat === 'refuse') return { etat: 'refuse', message: montantsAuFormatDeLApplication(pourLEspace('client', juge.refus.message)) }
  return { etat: 'permis', saisie, soldeApres: soldeAuJour(juge.caisse, saisie.date!) }
}

/** La confirmation d'un paiement : la pièce par son dépôt, le jour, le montant, et la caisse du jour après lui. */
export function confirmationDuPaiement(saisie: SaisieDuReglement, deposeeLe: string, soldeApres: number): string {
  const montant = saisie.montant ?? 0
  const jour = jourDit(saisie.date ?? '')
  const centimes = euros(Math.abs(Math.round(montant * 100)))
  const quoi = montant > 0
    ? `Encaisser en espèces dans ta caisse ${pieceNommee(deposeeLe)} : ${centimes} reçus le ${jour} ?`
    : `Payer en espèces de ta caisse ${pieceNommee(deposeeLe)} : ${centimes} sortis le ${jour} ?`
  return `${quoi} Ta caisse du ${jour} passera à ${euros(soldeApres)}. Ton cabinet le retrouve dans ta caisse.`
}

/** Ce que l'écran dit une fois le paiement écrit. */
export function paiementEnregistre(saisie: SaisieDuReglement, deposeeLe: string): string {
  const montant = saisie.montant ?? 0
  return `Enregistré : ${pieceNommee(deposeeLe)}, ${montant > 0 ? 'encaissée' : 'payée'} en espèces le ${jourDit(saisie.date ?? '')}, `
    + `${euros(Math.abs(Math.round(montant * 100)))}.`
}

// ── Le retrait d'un paiement ──────────────────────────────────────────────────────────────────────────────────────────

/**
 * Le retrait s'offre-t-il sur CE paiement ? Les siens seulement (la base refuse les autres), sur une année que la lecture ne
 * dit pas figée ; nul quand il ne s'offre pas, sinon le refus avant le clic : un paiement d'avant la première année lue
 * (`premiere`, la même que celle du formulaire) — « Mes pièces » montre les paiements de TOUTES les années, la caisse rejouée
 * n'en porte que depuis le 1er janvier de `premiere`, et l'opération y serait introuvable —, puis celui de la base (la caisse
 * qui passerait sous zéro), ou rien.
 */
export function retraitDuPaiement(o: OperationDuClient, dossier: DossierDeLaCaisse, jours: readonly JourDeLaCaisseDuClient[], moi: string,
  premiere: number): { offert: false } | { offert: true; refus: string | null } {
  if (!paiementDuClientLuiMeme(o, moi) || o.retire_le != null) return { offert: false }
  if (o.date < `${premiere}-01-01`) return { offert: true, refus: avantLaCaisseLue(premiere) }
  if (anneeFigee(jours, Number(o.date.slice(0, 4))) === true) return { offert: false }
  return { offert: true, refus: refusDuRetraitDuClient(o.id, dossier) }
}

/**
 * La confirmation d'un retrait : ce qui part, et la caisse du jour après lui ; puis le remède (« Corriger », ou retirer puis
 * enregistrer le bon) quand la pièce en a un. `remedeOffert` est faux sur l'original d'une facture reprise (A8Q5Q3Q2Q2-Q1) :
 * la base refuse au client tout paiement neuf de cette pièce, la correction comme le paiement d'après le retrait, et l'écran
 * n'offre ni l'un ni l'autre — la phrase ne les conseille donc pas. Sans défaut : chaque appelant dit ce qu'il sait.
 */
export function confirmationDuRetraitDuPaiement(o: OperationDuClient, deposeeLe: string, dossier: DossierDeLaCaisse,
  remedeOffert: boolean): string {
  const apres = soldeAuJour(sansLOperation(dossier.caisse, o.id, 'maintenant'), o.date)
  const quoi = o.montant > 0 ? 'l’encaissement en espèces' : 'le paiement en espèces'
  const question = `Retirer ${quoi} du ${jourDit(o.date)}, ${euros(Math.abs(Math.round(o.montant * 100)))}, de ${pieceNommee(deposeeLe)} ? `
    + `Il reste dans l’historique de ta caisse, retiré, et ta caisse du ${jourDit(o.date)} passera à ${euros(apres)}.`
  return remedeOffert ? `${question} ${motsDuRemedeSelon(CORRECTION_DU_PAIEMENT_EXPORTEE).finDuRetraitDuClient}` : question
}

/** Ce que l'écran dit une fois le paiement retiré. */
export function paiementRetire(o: Pick<OperationDuClient, 'date' | 'montant'>): string {
  return `Retiré : ${o.montant > 0 ? 'l’encaissement en espèces' : 'le paiement en espèces'} du ${jourDit(o.date)}, `
    + `${euros(Math.abs(Math.round(o.montant * 100)))}.`
}

// ── La correction d'un paiement (C12B-Q1) ─────────────────────────────────────────────────────────────────────────────

// CORRIGER SON PAIEMENT D'UN SEUL GESTE (C12B-Q1 ; la migration `correction_du_paiement_par_la_caisse`, PRÉPARÉE, pas
// appliquée). Le praticien corrige le jour ou le montant d'un paiement qu'IL a saisi : la base écrit le nouveau, de la même
// pièce, et retire l'ancien, dans la même transaction (`remplacer_paiement_par_la_caisse`), sous les mots de son retrait. Les
// refus avant le clic sont ceux de `jugerLaCorrectionDuClientSelon` (lib/correctionDuPaiement.ts), sur la caisse rejouée ; ce
// qu'il ne lit pas reste au jugement de la base. Comme pour le paiement, l'écran ne montre jamais le montant de la pièce :
// celui de SES espèces, sans signe. Le drapeau `CORRECTION_DU_PAIEMENT_EXPORTEE` baissé, rien ne s'offre : « Mes pièces » est
// celle d'hier, au caractère près.

/**
 * La correction s'offre-t-elle sur CE paiement ? Le drapeau levé ; les siens seulement, non retirés (la base refuse les
 * autres), sur une année que la lecture ne dit pas figée — les termes du retrait ; nul quand elle ne s'offre pas, sinon le
 * refus de l'ancien avant toute saisie : un paiement d'avant la première année lue, puis celui de la base sur l'ancien
 * (`refusDeLAncienne`), aux mots du client.
 */
export function correctionDuPaiementSelon(enBase: boolean, o: OperationDuClient, dossier: DossierDeLaCaisse,
  jours: readonly JourDeLaCaisseDuClient[], moi: string, premiere: number): { offert: false } | { offert: true; refus: string | null } {
  if (!correctionOfferteSelon(enBase, o) || !paiementDuClientLuiMeme(o, moi)) return { offert: false }
  if (o.date < `${premiere}-01-01`) return { offert: true, refus: avantLaCaisseLue(premiere) }
  if (anneeFigee(jours, Number(o.date.slice(0, 4))) === true) return { offert: false }
  const ancien = refusDeLAncienne(o.id, dossier).refus
  return { offert: true, refus: ancien ? montantsAuFormatDeLApplication(pourLEspace('client', ancien.message)) : null }
}

/** La même, selon le drapeau. */
export function correctionDuPaiement(o: OperationDuClient, dossier: DossierDeLaCaisse, jours: readonly JourDeLaCaisseDuClient[],
  moi: string, premiere: number): { offert: false } | { offert: true; refus: string | null } {
  return correctionDuPaiementSelon(CORRECTION_DU_PAIEMENT_EXPORTEE, o, dossier, jours, moi, premiere)
}

/** Le formulaire tel qu'il s'ouvre sur un paiement : son jour, et ses espèces sans signe (« 40,00 »). */
export function formulaireDeLaCorrectionDuClient(o: Pick<OperationDuClient, 'date' | 'montant'>): FormulaireDuPaiement {
  const centimes = Math.round(Math.abs(o.montant) * 100)
  return { date: o.date, montant: `${Math.floor(centimes / 100)},${String(centimes % 100).padStart(2, '0')}` }
}

export type VerdictDeLaCorrectionDuClient =
  | { etat: 'vide' }
  | { etat: 'refuse'; message: string }
  /** Ce qui part, et la caisse du jour du nouveau — et de celui de l'ancien, quand le jour change. */
  | { etat: 'permis'; saisie: { operation_id: string; date: string; montant: number }; soldeApres: number; soldeDuJourAncien: number | null }

/**
 * Le verdict de la correction, avant le clic : les règles du formulaire — celles du paiement (un montant sans signe, une date
 * dans les années lues, une année que la lecture ne dit pas figée), et une correction qui change quelque chose —, puis le
 * refus de la base sur la saisie TELLE QU'ELLE PART (`jugerLaCorrectionDuClientSelon`), aux mots du client ; permis, avec la
 * caisse de ses jours.
 */
export function verdictDeLaCorrectionDuClientSelon(enBase: boolean, f: FormulaireDuPaiement, ancien: OperationDuClient,
  piece: PieceDuPaiementDuClient, dossier: DossierDeLaCaisse, jours: readonly JourDeLaCaisseDuClient[], premiere: number):
  VerdictDeLaCorrectionDuClient {
  const non = (message: string): VerdictDeLaCorrectionDuClient => ({ etat: 'refuse', message })
  if (f.date === '' || f.montant.trim() === '') return { etat: 'vide' }
  const lu = lireLeMontantSaisi(f.montant)
  if (lu === 'illisible') return non(MONTANT_DU_PAIEMENT_ILLISIBLE)
  if (lu !== null && (lu < 0 || avecUnSigne(f.montant))) return non(MONTANT_SANS_SIGNE)
  if (/^\d{4}-\d{2}-\d{2}$/.test(f.date) && f.date < `${premiere}-01-01`) return non(avantLaCaisseLue(premiere))
  const annee = Number(f.date.slice(0, 4))
  if (anneeFigee(jours, annee) === true) return non(anneeValidee(annee))
  const saisie = saisieDuPaiement(f, piece)
  if (correctionSansChangement(ancien, saisie)) return non(RIEN_A_CORRIGER)
  const juge = jugerLaCorrectionDuClientSelon(enBase, ancien.id, { date: saisie.date, montant: saisie.montant }, dossier, [piece],
    'maintenant', 'paiement-corrige')
  if (juge.etat === 'absent') return non('La correction d’un paiement par ta caisse ne s’offre pas encore.')
  if (juge.etat === 'refuse') return non(montantsAuFormatDeLApplication(pourLEspace('client', juge.refus.message)))
  const { date, montant } = juge.operation
  return {
    etat: 'permis', saisie: { operation_id: ancien.id, date, montant }, soldeApres: soldeAuJour(juge.caisse, date),
    soldeDuJourAncien: ancien.date === date ? null : soldeAuJour(juge.caisse, ancien.date),
  }
}

/** Le même, selon le drapeau. */
export function verdictDeLaCorrectionDuClient(f: FormulaireDuPaiement, ancien: OperationDuClient, piece: PieceDuPaiementDuClient,
  dossier: DossierDeLaCaisse, jours: readonly JourDeLaCaisseDuClient[], premiere: number): VerdictDeLaCorrectionDuClient {
  return verdictDeLaCorrectionDuClientSelon(CORRECTION_DU_PAIEMENT_EXPORTEE, f, ancien, piece, dossier, jours, premiere)
}

/** Des espèces nommées pour le client : « 40,00 € sortis le 03/03/2026 », « 80,00 € reçus le 06/03/2026 ». */
function especesDites(montant: number, date: string): string {
  return `${euros(Math.abs(Math.round(montant * 100)))} ${montant > 0 ? 'reçus' : 'sortis'} le ${jourDit(date)}`
}

/**
 * La confirmation d'une correction : ce qu'elle remplace et par quoi — l'ancien, son jour et ses espèces ; le nouveau —, la
 * pièce par son dépôt, et la caisse de leurs jours. Jamais le montant de la pièce.
 */
export function confirmationDeLaCorrectionDuClient(ancien: Pick<OperationDuClient, 'date' | 'montant'>,
  v: Extract<VerdictDeLaCorrectionDuClient, { etat: 'permis' }>, deposeeLe: string): string {
  const quoi = ancien.montant > 0 ? 'ton encaissement en espèces' : 'ton paiement en espèces'
  const caisses = `Ta caisse du ${jourDit(v.saisie.date)} passera à ${euros(v.soldeApres)}`
    + `${v.soldeDuJourAncien === null ? '' : `, celle du ${jourDit(ancien.date)} à ${euros(v.soldeDuJourAncien)}`}.`
  return `Corriger ${quoi} du ${jourDit(ancien.date)}, ${euros(Math.abs(Math.round(ancien.montant * 100)))}, de `
    + `${pieceNommee(deposeeLe)} : ${especesDites(v.saisie.montant, v.saisie.date)} à sa place ? L’ancien reste dans l’historique `
    + `de ta caisse, retiré. ${caisses} Ton cabinet le retrouve dans ta caisse.`
}

/** Ce que l'écran dit une fois la correction écrite. */
export function paiementCorrige(ancien: Pick<OperationDuClient, 'date' | 'montant'>,
  v: Extract<VerdictDeLaCorrectionDuClient, { etat: 'permis' }>, deposeeLe: string): string {
  return `Corrigé : ${pieceNommee(deposeeLe)}, ${especesDites(v.saisie.montant, v.saisie.date)}, à la place de `
    + `${especesDites(ancien.montant, ancien.date)}.`
}
