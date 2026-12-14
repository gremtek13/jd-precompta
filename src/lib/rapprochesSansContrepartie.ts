import type { EcritureBrouillon, LigneBancaire, Piece } from './types'

// LES MOUVEMENTS RAPPROCHÉS SANS CONTREPARTIE (BANQUE-SANSCONTRE-Q1 (A), conception 70, § 1). « Tout rapprocher » écrit en deux
// temps : la mise à jour du mouvement (« rapproché », sa pièce), puis la contrepartie de banque de la pièce dans le brouillon.
// Une coupure du réseau entre les deux laisse le mouvement rapproché sans elle ; le message de la coupure renvoie à
// « Régénérer », et rien ne le rappelait une fois fermé. En trésorerie, une pièce qu'aucun paiement ne réglait n'avait aucune
// écriture (DEMO2-Q4) : « pas encore générée », elle ne se disait nulle part avant la concordance de la clôture.
//
// LA RÈGLE, PURE. Un mouvement « rapproché » d'une pièce attend, au brouillon, une ligne de cette pièce qui le cite
// (`ligne_bancaire_id`) : la contrepartie de banque en trésorerie (`ligneContrepartieBanque`), le règlement en engagement
// (lib/engagement.ts) — les deux portent le mouvement. Ne se jugent pas, parce que rien ne s'y écrit ou que rien n'y peut
// plus s'écrire :
//   - une pièce qui n'est pas validée (la génération n'écrit que les pièces validées) ;
//   - l'exemplaire d'une facture source (son écriture est sans objet) ;
//   - une pièce que l'appelant dit RETENUE (sa part personnelle la retient, une note de l'exploitant que le relevé ne
//     justifie pas…) : la génération n'en écrit rien et le dit déjà ;
//   - un mouvement daté au plus tard de la frontière de validation : figé, « Régénérer » n'y écrit plus.
// Une pièce absente du jeu fourni ne se juge pas non plus. L'APPELANT se tait sur une lecture partielle (le relevé, les pièces,
// le brouillon) : une contrepartie non lue paraîtrait manquer.
// Rien ne s'écrit ici ; le remède reste « Régénérer » (Écritures).

export type MouvementRapproche = Pick<LigneBancaire, 'id' | 'date' | 'statut' | 'piece_id'>
export type PieceDuRapprochement = Pick<Piece, 'id' | 'statut'>
export type LigneDuBrouillon = Pick<EcritureBrouillon, 'piece_id' | 'ligne_bancaire_id'>

export function mouvementsRapprochesSansContrepartie<M extends MouvementRapproche>(entree: {
  lignes: readonly M[]
  pieces: readonly PieceDuRapprochement[]
  ecritures: readonly LigneDuBrouillon[]
  /** Les exemplaires des factures sources (lib/facturesSources.ts) : sans défaut. */
  exemplaires: ReadonlySet<string>
  /** Les pièces dont la génération n'écrit rien, et le dit : sans défaut. */
  retenues: ReadonlySet<string>
  /** La frontière de validation (AAAA-MM-JJ), ou null. */
  frontiere: string | null
}): M[] {
  const { lignes, pieces, ecritures, exemplaires, retenues, frontiere } = entree
  const statutDe = new Map(pieces.map((p) => [p.id, p.statut]))
  const contreparties = new Set<string>()
  for (const e of ecritures) {
    if (e.piece_id != null && e.ligne_bancaire_id != null) contreparties.add(`${e.piece_id}|${e.ligne_bancaire_id}`)
  }
  return lignes.filter((l) => {
    if (l.statut !== 'rapprochee' || l.piece_id == null) return false
    if (frontiere !== null && l.date <= frontiere) return false
    if (statutDe.get(l.piece_id) !== 'validee') return false
    if (exemplaires.has(l.piece_id) || retenues.has(l.piece_id)) return false
    return !contreparties.has(`${l.piece_id}|${l.id}`)
  })
}
