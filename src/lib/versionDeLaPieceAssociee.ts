import { CONNEXION_COUPEE, estUneCoupureDuReseau } from './coupureDuReseau'
import { echecDuGeste, messageErreur } from './messageErreur'
import { accorderLeGroupe, formeDuGroupe, nombreEcrit } from './pluriel'

// « ASSOCIER » RETIENT LA VERSION DE LA PIÈCE QU'IL A LUE (VERROU57-Q2 (A), 20/12/2026). L'écran du relevé compose l'écriture de
// banque d'un rapprochement (`synchroniserContrepartieBanque`) sur la pièce telle qu'il l'a lue ; la migration n° 57
// (`verrou_de_la_piece_reglee`) ferme la course du type d'une pièce réglée, pas celle d'une pièce changée AVANT le rapprochement
// dans un autre onglet ou une autre session : son type, ses montants ou sa catégorie d'aujourd'hui ne sont plus ceux que l'écran
// va écrire. `pieces.updated_at` est tenue par la base à chaque mise à jour depuis la migration 271 (lib/versionTenueParLaBase.ts) :
// juste avant d'écrire, « Associer » relit la pièce SOUS la version qu'il a lue (un filtre d'égalité sur `updated_at`) ; sans
// ligne rendue, la pièce a changé — ou n'est plus lisible —, rien ne s'écrit, la phrase le dit et l'écran se relit. Une relecture
// refusée ou coupée retient le geste de même (le côté fermé). Ce module est PUR : il juge ce que la relecture a rendu.
//
// CE QU'IL NE FERME PAS : le temps entre cette relecture et la mise à jour du mouvement (quelques millisecondes) ; la base ne le
// juge pas, la mise à jour de `lignes_bancaires` ne pouvant filtrer sur la version d'une AUTRE table — laissé ainsi par
// le cabinet (VERROU57-Q3 (B), 21/12/2026 : la relecture de l'écran seule).

/** La colonne de la pièce que la relecture retient : la version que la base tient, jamais nulle (`Piece.updated_at`). */
export const VERSION_DE_LA_PIECE_ASSOCIEE = 'updated_at'

export const PHRASE_DE_LA_PIECE_CHANGEE = 'Le rapprochement n’a pas été enregistré : cette pièce a changé depuis que l’écran '
  + 'l’a lue (dans un autre onglet ou une autre session). L’écran se relit : vérifiez-la, puis associez-la de nouveau.'

/**
 * Le refus d'« Associer » d'après la relecture de la pièce sous sa version lue, ou nul quand elle est encore telle que lue.
 * `erreur` : celle de la relecture ; `ligne` : ce qu'elle a rendu (nul : aucune ligne à cette version).
 */
export function refusDeLaPieceRelue(erreur: unknown, ligne: { id: string } | null, pieceId: string): string | null {
  // Une coupure pendant la relecture : rien n'est parti (« Associer » rend la main avant d'écrire), jamais « peut-être ».
  if (erreur && estUneCoupureDuReseau(erreur)) {
    return `Le rapprochement n’a pas été enregistré : ${CONNEXION_COUPEE} pendant la relecture de la pièce, avant toute écriture. `
      + 'Associez-la de nouveau une fois le réseau revenu.'
  }
  if (erreur) return echecDuGeste('Le rapprochement n’a pas été enregistré : la pièce n’a pas pu être relue avant d’écrire', erreur)
  if (ligne === null || ligne.id !== pieceId) return PHRASE_DE_LA_PIECE_CHANGEE
  return null
}

// « TOUT RAPPROCHER » ET LE RÈGLEMENT GROUPÉ RELISENT CHAQUE PIÈCE (VERROU57-Q4 (A), 22/12/2026). Les deux lots composaient
// l'écriture de banque sur la pièce lue, sans la relire : chaque pièce du lot est relue sous sa version, comme par « Associer »,
// avant toute écriture. « Tout rapprocher » écarte la pièce changée (ou illisible), la compte et la dit (« N sur M »), écrit les
// autres, et l'écran se relit ; le règlement groupé, dont les parts font ensemble le mouvement, ne s'écrit pas du tout. Une
// relecture coupée arrête le lot AVANT toute écriture (une lecture n'a rien écrit : « rien », jamais « peut-être »). Rien en base :
// la relecture de l'écran seule (VERROU57-Q3 (B), 21/12/2026), sa fenêtre de quelques millisecondes comprise.

/** Ce que la relecture d'une pièce d'un lot a rendu : `ligne` nulle, aucune ligne à la version lue (ou pièce absente de l'écran). */
export type RelectureDUnePiece = { pieceId: string; erreur: unknown; ligne: { id: string } | null }

/** Le jugement des relectures d'un lot. */
export type RelecturesDuLot = {
  /** Les pièces encore telles que lues : elles seules s'écrivent. */
  telles: ReadonlySet<string>
  /** Changées depuis la lecture, ou plus lisibles à cette version. */
  changees: readonly string[]
  /** Relectures refusées par la base (une erreur rendue, pas une coupure) : côté fermé, rien ne s'écrit sur elles. */
  refusees: readonly { pieceId: string; erreur: unknown }[]
  /** Vrai quand une relecture au moins est partie sans réponse : le lot s'arrête avant toute écriture. */
  coupe: boolean
}

export function jugerLesRelectures(relectures: readonly RelectureDUnePiece[]): RelecturesDuLot {
  const telles = new Set<string>()
  const changees: string[] = []
  const refusees: { pieceId: string; erreur: unknown }[] = []
  let coupe = false
  for (const r of relectures) {
    if (r.erreur) {
      if (estUneCoupureDuReseau(r.erreur)) coupe = true
      else refusees.push({ pieceId: r.pieceId, erreur: r.erreur })
    } else if (r.ligne === null || r.ligne.id !== r.pieceId) changees.push(r.pieceId)
    else telles.add(r.pieceId)
  }
  return { telles, changees, refusees, coupe }
}

function raisonsDesEcarts(lot: RelecturesDuLot): string {
  const raisons: string[] = []
  const c = lot.changees.length
  if (c > 0) {
    raisons.push(`${accorderLeGroupe(c, 'pièce[s] [a|ont] changé')} depuis que l’écran ${formeDuGroupe(c, '[l’a lue|les a lues]')} `
      + '(dans un autre onglet ou une autre session)')
  }
  const r = lot.refusees.length
  if (r > 0) {
    raisons.push(`${accorderLeGroupe(r, 'pièce[s] n’[a|ont] pas pu être relue[s]')} avant d’écrire `
      + `(${messageErreur(lot.refusees[0].erreur, 'raison inconnue')})`)
  }
  return raisons.join(' ; ')
}

/** « Tout rapprocher » arrêté par une coupure pendant les relectures : rien n'a été écrit. */
export function phraseDeLaCoupureDuLot(total: number): string {
  return `Rien n’a été rapproché (0 sur ${nombreEcrit(total)}) : ${CONNEXION_COUPEE} pendant la relecture des pièces et des mouvements du lot, avant toute `
    + 'écriture. Relancez « Tout rapprocher » une fois le réseau revenu.'
}

/** « Tout rapprocher » : les rapprochements écartés parce que leur pièce a changé ou n'a pas pu être relue ; nul sans écart. */
export function phraseDesPiecesEcarteesDuLot(lot: RelecturesDuLot, total: number): string | null {
  const n = lot.changees.length + lot.refusees.length
  if (n === 0) return null
  // « Les autres suivent leur cours » seulement s'il en reste (relecture adverse du 24/12/2026 : tout le lot écarté, la phrase mentait).
  return `${accorderLeGroupe(n, 'rapprochement[s]')} sur ${nombreEcrit(total)} ${formeDuGroupe(n, '[a été écarté|ont été écartés]')} : ${raisonsDesEcarts(lot)}. Rien n’y a été écrit`
    + `${n < total ? ', les autres suivent leur cours' : ''} ; l’écran se relit : ${formeDuGroupe(n, '[vérifiez cette pièce|vérifiez ces pièces]')}, `
    + 'puis rapprochez de nouveau.'
}

/** Le règlement groupé retenu par la relecture de ses pièces, ou nul quand toutes sont encore telles que lues. */
export function refusDuReglementGroupeRelu(lot: RelecturesDuLot, total: number): string | null {
  if (lot.coupe) {
    return `Le règlement groupé n’a pas été enregistré : ${CONNEXION_COUPEE} pendant la relecture de ses pièces, avant toute `
      + 'écriture. Réglez-les de nouveau une fois le réseau revenu.'
  }
  const n = lot.changees.length + lot.refusees.length
  if (n === 0) return null
  return `Le règlement groupé n’a pas été enregistré (${nombreEcrit(n)} ${formeDuGroupe(n, 'pièce[s]')} sur ${nombreEcrit(total)}) : `
    + `${raisonsDesEcarts(lot)}. Rien n’a été écrit ; l’écran se relit : vérifiez les pièces, puis réglez de nouveau.`
}
