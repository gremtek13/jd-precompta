import { sansCategorieQuiCompte } from './controles'
import type { FacturesSources } from './facturesSources'
import { formatMoney } from './format'
import { validationEnLot, type JugeDeLaValidation, type ValidationEnLot } from './lotsDeLaJumelleInversee'
import type { PiecePourDoublon } from './doublonsProbables'
import type { Piece } from './types'
import { accorderLeGroupe } from './pluriel'

// « VALIDER LA SÉLECTION » DIT TOUT CE QUI PART, ET TOUT CE QUI NE PART PAS (relecture du 04/11/2026, D7). Le bouton annonçait
// la sélection entière — « Valider la sélection (4) » — et n'en envoyait que trois : la pièce sans montant était filtrée en
// silence, la sélection se vidait, et elle restait « à valider » sans un mot. Les trois autres partaient sans un regard, celle
// dont la lecture n'a rendu aucune date et celle de confiance basse à 4 120 € comprises. La base n'y met aucun filet : elle
// accepte une pièce validée sans date, sans montant ni catégorie (l'essai de la relecture).
//
// DÉSORMAIS, UNE SEULE RÈGLE, AVANT LE CLIC :
//   - le nombre du bouton est celui qui part (`aValider`) ;
//   - une pièce ÉCARTÉE se nomme avec sa raison, dans la liste que l'écran montre déjà pour la garde G3 (étape VF6d) : sans
//     montant lu, puis ce que G3 refuserait. Elle reste sélectionnée, à valider ;
//   - une pièce qui part mais mérite un regard — sans date, de confiance basse, en doublon probable (D1) — se dit dans la
//     CONFIRMATION, qui la nomme : rien de ce qui part n'est tu. Annuler ne valide rien.
// Ce qui ne mérite aucun regard part comme hier, sans confirmation. Une pièce déjà validée ne change pas d'état : elle ne se
// signale pas.
//
// LA PIÈCE SANS CATÉGORIE (VALSEL-Q1 (A), 01/12/2026, tranchée en autonomie sur la recommandation, à la demande du cabinet du
// 30/11/2026). Elle partait sans un mot, et la Vue d'ensemble la disait aussitôt en ERREUR (« validée sans catégorie —
// invisibles en compta »). La confirmation la nomme désormais, la première de ses raisons, sans rien écarter ni bloquer : par
// la règle même du point (`sansCategorieQuiCompte`, lib/controles.ts), exceptions comprises — un bien immobilisé, l'exemplaire
// d'une facture source. Ces exceptions se lisent (les biens du registre, les factures sources) ; non lues en entier, l'écran
// tombe du côté qui NOMME, et la phrase dit l'exception qu'il n'a pas pu écarter : rien de ce qu'elle affirme n'est faux.

/** La raison d'une pièce écartée faute de montant : la validation en lot ne compte que ce qui a été lu. */
export const RAISON_SANS_MONTANT = 'aucun montant lu : elle se valide dans sa fiche, une fois son montant saisi.'

export interface PieceASignaler<P> {
  piece: P
  /** Ce qui mérite un regard, dans l'ordre : la catégorie, la date, la confiance, le doublon probable. */
  motifs: string[]
}

/**
 * Les exceptions du point « validée sans catégorie », lues par l'écran. Nulle : pas lue en entier — la pièce est nommée, et la
 * phrase dit l'exception qui n'a pas pu être écartée. `piecesDesBiens` : les pièces qui justifient un bien du registre ;
 * `sources` : les factures sources de leur vente (lib/facturesSources.ts).
 */
export interface ExceptionsDeLaCategorie {
  piecesDesBiens: ReadonlySet<string> | null
  sources: FacturesSources | null
}

/** Le mot de la confirmation pour une pièce sans catégorie. */
export const MOTIF_SANS_CATEGORIE = 'sans catégorie : elle n’entre ni dans la 2035 ni au FEC'

const AUCUNE: ReadonlySet<string> = new Set()

function motifSansCategorie(exceptions: ExceptionsDeLaCategorie): string {
  const inconnues = [
    exceptions.piecesDesBiens === null ? 'justifie un bien du registre, qui n’a pas été lu en entier' : null,
    exceptions.sources === null ? 'est l’exemplaire d’une facture source, les ventes n’ayant pas été lues en entier' : null,
  ].filter((x): x is string => x !== null)
  return inconnues.length === 0 ? MOTIF_SANS_CATEGORIE : `${MOTIF_SANS_CATEGORIE}, sauf si elle ${inconnues.join(', ou si elle ')}`
}

export interface SelectionDeLaValidation<P> extends ValidationEnLot<P> {
  /** Parmi `aValider`, les pièces que la confirmation nomme avant l'envoi. */
  aSignaler: PieceASignaler<P>[]
  /** Les pièces déjà validées à la lecture : ni envoyées, ni écartées — rien ne part pour elles. */
  dejaValidees: P[]
}

/** Ce que l'écran dit des pièces déjà validées de la sélection ; nul quand il n'y en a aucune. */
export function phraseDesDejaValidees(n: number): string | null {
  if (n === 0) return null
  return accorderLeGroupe(n, 'pièce[s] de la sélection [est|sont] déjà validée[s] : rien ne part pour [elle|elles].')
}

/**
 * La sélection telle que « Valider la sélection » l'enverra. `selection` : les pièces sélectionnées, lues, dans l'ordre de la
 * sélection ; `juge` : la garde G3 (lib/lotsDeLaJumelleInversee.ts) ; `doublons` : pour chaque pièce, les autres pièces qui la
 * doublent probablement (lib/doublonsProbables.ts, `parPiece`) ; `exceptions` : ce qui exempte une pièce sans catégorie du point
 * de la Vue d'ensemble. Rien n'a de valeur par défaut.
 */
export function selectionDeLaValidation<P extends Piece>(
  selection: readonly P[], juge: JugeDeLaValidation, doublons: ReadonlyMap<string, readonly PiecePourDoublon[]>,
  exceptions: ExceptionsDeLaCategorie,
): SelectionDeLaValidation<P> {
  // UNE PIÈCE DÉJÀ VALIDÉE NE PART PAS (relecture du 12/12/2026). « Tout sélectionner » sous « Toutes » la prend : elle était
  // comptée dans le bouton et envoyée à une mise à jour qui ne vise que les « à valider », puis l'écran la disait « pas
  // validée » ; sans montant, ou devant G3, il la disait même « reste à valider ». Elle se met à part AVANT tout jugement.
  const dejaValidees = selection.filter((p) => p.statut !== 'a_valider')
  const aJuger = selection.filter((p) => p.statut === 'a_valider')
  const sansMontant = aJuger.filter((p) => p.montant_ttc == null)
  const lot = validationEnLot(aJuger.filter((p) => p.montant_ttc != null), juge)
  const aSignaler = lot.aValider.flatMap((piece) => {
    const motifs: string[] = []
    // Les exceptions non lues valent « aucune » : la pièce est nommée, la phrase disant ce qui n'a pas pu être écarté.
    if (sansCategorieQuiCompte(piece, exceptions.piecesDesBiens ?? AUCUNE, exceptions.sources ?? AUCUNE)) {
      motifs.push(motifSansCategorie(exceptions))
    }
    if (!piece.date_piece) motifs.push('sans date : elle n’entre dans aucun exercice tant qu’elle n’en a pas')
    if (piece.confiance === 'basse') motifs.push(`confiance basse de la lecture (${formatMoney(piece.montant_ttc)}) : un champ est peut-être faux`)
    const autres = doublons.get(piece.id) ?? []
    if (autres.length > 0) motifs.push(`doublon probable de ${autres.map((a) => `« ${a.nom_fichier} »`).join(', ')}`)
    return motifs.length === 0 ? [] : [{ piece, motifs }]
  })
  return {
    aValider: lot.aValider,
    ecartees: [...sansMontant.map((piece) => ({ piece, raison: RAISON_SANS_MONTANT })), ...lot.ecartees],
    aSignaler,
    dejaValidees,
  }
}

/** Le texte de la confirmation, qui nomme ce qui mérite un regard ; nul quand rien ne le mérite — l'envoi part comme hier. */
export function confirmationDeLaSelection<P extends Pick<Piece, 'nom_fichier'>>(
  nbAValider: number, aSignaler: readonly PieceASignaler<P>[],
): string | null {
  if (aSignaler.length === 0) return null
  const tete = aSignaler.length === 1 ? 'L’une d’elles mérite un regard' : `${aSignaler.length} d’entre elles méritent un regard`
  const lignes = aSignaler.slice(0, 10).map((s) => `• ${s.piece.nom_fichier} — ${s.motifs.join(' ; ')}`)
  return `Valider ${nbAValider} pièce${nbAValider > 1 ? 's' : ''} ?\n\n${tete} avant :\n${lignes.join('\n')}`
    + (aSignaler.length > 10 ? `\n… et ${accorderLeGroupe(aSignaler.length - 10, 'autre[s]')}` : '')
    + '\n\nOK valide toute la sélection ; Annuler ne valide rien, pour les ouvrir une à une.'
}
