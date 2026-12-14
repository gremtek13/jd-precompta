import { paiementNet } from './alignementBanque'
import { horsDesNotesDeLExploitant } from './noteDeFraisEnTresorerie'
import type { PaiementsDesPieces } from './rattachement'
import type { ModeComptable, Piece } from './types'

/**
 * LES CONCURRENTES DE « TOUT RAPPROCHER » (RAPP2-Q2 (A), réponse du cabinet) : les pièces qui rendent un mouvement ambigu sans
 * jamais être rapprochées par le lot — un second dépôt du même document resté « à valider », et une pièce validée dont les
 * paiements se soldent à zéro (un rejet pas encore repris, REJET-Q1). `planRapprochementAutomatique` (lib/appariementBanque.ts)
 * les reçoit en paramètre obligatoire : une ligne qui en a une parmi ses candidates sort du lot, et le cabinet la traite à la
 * main. En trésorerie, jamais une note de frais de l'exploitant, qui ne justifie aucun mouvement (lib/noteDeFraisEnTresorerie.ts).
 *
 * Écrit une fois, ici : l'onglet Banque et le banc de charge (outils/charge/annee.mts) l'appellent, jamais une copie de la règle.
 * Sans valeur par défaut : les paiements sont ceux que l'écran a lus en entier, sinon il retient le lot.
 */
export function concurrentesDuLot<P extends Pick<Piece, 'id' | 'statut' | 'type_piece'>>(
  pieces: readonly P[],
  paiements: PaiementsDesPieces,
  mode: ModeComptable,
): P[] {
  return horsDesNotesDeLExploitant(pieces.filter((p) => p.statut === 'a_valider' || (p.statut === 'validee' && rejetNonRepris(p.id, paiements))), mode)
}

// Des paiements dont la somme signée est nulle : le mouvement a payé la pièce, un autre l'a défait, et rien ne l'a repris.
function rejetNonRepris(id: string, paiements: PaiementsDesPieces): boolean {
  const lus = paiements.get(id)
  return lus !== undefined && paiementNet(lus).centimes === 0
}
