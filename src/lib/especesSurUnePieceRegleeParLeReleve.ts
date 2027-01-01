import type { ReponseDeLaBase } from './couvertureReleve'
import { messageErreur } from './messageErreur'
import { ACHATS_REGLES_PAR_LE_RELEVE_PREVUS, achatsReglesDeLaReponse, type AchatsReglesLus } from './achatsReglesParLeReleve'
import { MOTS_DU_PAIEMENT } from './paiementParLaCaisse'
import type { Piece } from './types'

// « MES PIÈCES » NE PROPOSE PLUS DE PAYER EN ESPÈCES UNE FACTURE D'ACHAT QUE LE RELEVÉ RÈGLE DÉJÀ (COURSES2-Q1, l'établissement du
// 25/12/2026 sur une réplique : supabase/essais/coursesADeuxSessions.sql, scénario b2). Le praticien « Caisse » payait en espèces,
// de bonne foi et sans course, une pièce que son cabinet avait déjà rapprochée d'un mouvement : payée deux fois, retenue à la
// validation par `pieces-payees-en-trop`, que le cabinet devait défaire.
//
// LA LECTURE, CELLE DE « MES ACHATS » (ACHREG-Q2, `achats_regles_par_le_releve`, en production depuis le 08/12/2026, 303 ;
// lib/achatsReglesParLeReleve.ts), SOUS SES CASES : un accès qui porte « Achats » ET « Dossier » apprend, de chaque facture d'achat
// de son dossier, si le relevé la règle — un oui, rien d'autre. Rien n'est ouvert de plus : la même fonction, les mêmes cases. Sa
// LIMITE, celle de l'écran : un accès « Caisse » sans « Achats » n'en lit rien, une pièce de vente n'y est jamais (la fonction ne
// juge que les achats), ni un AVOIR D'ACHAT (une pièce d'achat au TTC négatif : « un avoir ne l'est jamais », dit le commentaire de
// la fonction, qui ne retient que `montant_ttc > 0`) — pour eux, « Mes pièces » est celle d'hier, et un avoir d'achat que le relevé
// règle se voit offrir le paiement en espèces, que la base refuse APRÈS le clic sous la phrase ci-dessous (la section 8 bis juge
// la valeur absolue du TTC : supabase/essais/caisseHorsDesPiecesRegleesParLeReleve.sql, étape « avoir d'achat rapproché »). Le
// dire avant le clic demanderait de récrire `achats_regles_par_le_releve` : une migration (relecture adverse du 26/12/2026,
// preparees-72-74#1). La base les tient depuis la n° 74
// (`caisse_hors_des_pieces_reglees_par_le_releve`, en production le 27/12/2026, 338, supabase/schema/20261227085430_…), dont le refus au client est la phrase
// ci-dessous, au caractère près (especesSurUnePieceRegleeParLeReleve.test.ts les confronte).
//
// LE CÔTÉ FERMÉ : la lecture demandée et pas encore revenue, ou ratée, le paiement en espèces d'une facture d'achat ne s'offre pas,
// et la phrase le dit ; le retrait d'un paiement déjà saisi reste offert (le geste qui défait). « Mes achats » garde, elle, ses
// gestes d'hier sur une lecture ratée : « J'ai payé » n'y écrit qu'une déclaration, ici un paiement entre dans la caisse.
//
// LES MOTS : ceux du client, sans un mot de la banque (un accès sans « Banque » ne la lit pas), ni « rapprochée » : son cabinet a
// enregistré le règlement. Pur : il n'importe jamais `supabase.ts` (l'écran passe la requête).

/** Le refus, au client, de la préparée 74 (8 bis) : la phrase que « Mes pièces » dit avant le clic — les mots de la base, gardés
 *  une fois dans lib/paiementParLaCaisse.ts. */
export const ESPECES_SUR_UNE_PIECE_REGLEE: string = MOTS_DU_PAIEMENT.reglee_par_le_releve_client.gabarit

/** La lecture ratée : aucun paiement en espèces d'une facture d'achat ne s'offre. */
export const REGLEMENTS_DU_RELEVE_ILLISIBLES = 'Ce que ton cabinet a déjà réglé de tes factures d\'achat n\'a pas pu être lu : '
  + 'aucun paiement en espèces ne t\'est proposé sur elles. Recharge la page.'

/** La lecture pas encore revenue. */
export const REGLEMENTS_DU_RELEVE_EN_LECTURE = 'Ce que ton cabinet a déjà réglé de tes factures d\'achat se lit encore : attends un '
  + 'instant.'

/** La fonction lue, la même que « Mes achats ». */
export const FONCTION_DES_REGLEMENTS_DU_RELEVE = 'achats_regles_par_le_releve'

/** La lecture est-elle demandée ? Les cases que la fonction exige, sur la caisse ouverte de « Mes pièces », le drapeau levé. */
export function reglementsDuReleveDemandesSelon(prevus: boolean, caisseOuverte: boolean,
  droits: { achats: boolean; dossier: boolean }): boolean {
  return prevus && caisseOuverte && droits.achats && droits.dossier
}

/** La même, selon le drapeau d'ACHREG-Q2. */
export function reglementsDuReleveDemandes(caisseOuverte: boolean, droits: { achats: boolean; dossier: boolean }): boolean {
  return reglementsDuReleveDemandesSelon(ACHATS_REGLES_PAR_LE_RELEVE_PREVUS, caisseOuverte, droits)
}

/**
 * La lecture telle que « Mes pièces » la fait : `lireLesReglementsDuReleve(supabase.rpc(FONCTION_DES_REGLEMENTS_DU_RELEVE,
 * { p_dossier_id }))`. Attendue, son erreur lue ; une valeur qui n'est pas un tableau d'identifiants est illisible, jamais un
 * ensemble vide deviné. Ne rejette jamais.
 */
export async function lireLesReglementsDuReleve(requete: PromiseLike<ReponseDeLaBase>): Promise<AchatsReglesLus> {
  let reponse: ReponseDeLaBase
  try {
    reponse = await requete
  } catch (erreur) {
    reponse = { data: null, error: erreur }
  }
  if (reponse.error) return { etat: 'illisibles', motif: messageErreur(reponse.error, 'la lecture n’a pas abouti') }
  const ids = achatsReglesDeLaReponse(reponse.data)
  return ids === null ? { etat: 'illisibles', motif: 'la réponse n’a pas la forme attendue' } : { etat: 'lus', ids }
}

/** Ce que « Mes pièces » sait des factures d'achat que le relevé règle. */
export type ReglementsDuReleve =
  /** La lecture n'est pas demandée (l'accès sans ses cases, la caisse fermée, le drapeau baissé) : « Mes pièces » d'hier. */
  | { etat: 'sans_objet' }
  /** Pas encore revenue, ou revenue pour une autre société : aucun paiement d'une facture d'achat ne s'offre. */
  | { etat: 'attente' }
  | { etat: 'illisibles'; motif: string }
  | { etat: 'lus'; ids: ReadonlySet<string> }

/** L'état, de la lecture gardée AVEC la société pour laquelle elle a été faite. */
export function reglementsDuReleveDeMesPieces(demandes: boolean, lue: { dossierId: string; lecture: AchatsReglesLus } | null,
  dossierId: string | undefined | null): ReglementsDuReleve {
  if (!demandes) return { etat: 'sans_objet' }
  if (lue === null || lue.dossierId !== dossierId) return { etat: 'attente' }
  if (lue.lecture.etat === 'non_demandes') return { etat: 'sans_objet' }
  if (lue.lecture.etat === 'illisibles') return { etat: 'illisibles', motif: lue.lecture.motif }
  return { etat: 'lus', ids: lue.lecture.ids }
}

/**
 * Le refus avant le clic, sur CETTE pièce : nul pour une pièce qui n'est pas une facture d'achat (la lecture n'en dit rien) ou
 * quand la lecture n'est pas demandée, et nul, la lecture revenue, pour un avoir d'achat (la lecture n'en rend jamais : la base
 * le refuse après le clic, voir la LIMITE en tête) ; la phrase sinon — la lecture en cours ou ratée, ou la pièce réglée par le relevé. Le
 * paiement et sa correction ne s'offrent pas sous elle ; le retrait d'un paiement saisi avant, si.
 */
export function especesRefuseesParLeReleve(piece: Pick<Piece, 'id' | 'type_piece'>, r: ReglementsDuReleve): string | null {
  if (piece.type_piece !== 'achat' || r.etat === 'sans_objet') return null
  if (r.etat === 'attente') return REGLEMENTS_DU_RELEVE_EN_LECTURE
  if (r.etat === 'illisibles') return REGLEMENTS_DU_RELEVE_ILLISIBLES
  return r.ids.has(piece.id) ? ESPECES_SUR_UNE_PIECE_REGLEE : null
}

/** Le motif d'une lecture ratée, pour l'infobulle de la phrase (PRAT-Q1 (A)) ; nul sinon. */
export function motifDesReglementsDuReleve(r: ReglementsDuReleve): string | null {
  return r.etat === 'illisibles' ? r.motif : null
}
