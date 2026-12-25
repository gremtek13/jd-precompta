import { libelleDUnePiece } from './libellesDesVentes'
import { LIBELLES_A_REGENERER_EN_SANTE_PREVUS } from './libellesARegenererEnSanteDrapeau'
import { accorder, accorderLeGroupe, formeDuGroupe } from './pluriel'
import { pieceAuxEcritures, tiersTuSousLaRegle, type RegleDuTiersLue } from './tiersDesPiecesEnSante'
import type { EcritureBrouillon, Piece } from './types'
import { estFigee } from './validationExercice'

export { LIBELLES_A_REGENERER_EN_SANTE_PREVUS }

// LES LIBELLÉS D'AVANT LA RÈGLE DU TIERS DES PIÈCES « AUTRE » D'UN DOSSIER DE SANTÉ (PATIENT-FEC-Q2, recommandation (A) ; préparé le
// 25/12/2026 derrière `LIBELLES_A_REGENERER_EN_SANTE_PREVUS`, BAISSÉ : la question est au cabinet).
//
// LE DÉFAUT. Depuis PATIENT-FEC-Q1 (A), levée le 25/12/2026, la composition des écritures tait le tiers d'une pièce « autre » d'un
// dossier de santé : « Pièce du JJ/MM/AAAA » (`libelleDUnePiece` sur `pieceAuxEcritures`, lib/tiersDesPiecesEnSante.ts). Ce qui
// était DÉJÀ au brouillon garde son libellé (la règle de FEC22Q7-Q1) : le tiers lu, peut-être le nom d'un patient, que le FEC, la
// piste d'audit et les exports reprennent jusqu'à « Régénérer ». Et rien ne le disait : le contrôle des écritures
// (`analyserEcritures`, lib/ecritures.ts) compare la date, le compte, le sens, le montant et le mouvement de chaque ligne, jamais
// son libellé ; une pièce dont seul le libellé est d'hier n'était pas « à régénérer », et l'onglet Écritures ne lui offrait pas
// « Régénérer ». Aucun des contrôles d'aujourd'hui ne couvre ce cas : ce module le juge.
//
// LA RÈGLE. Une ligne du brouillon d'une pièce que la règle tait (`tiersTuSousLaRegle`) dont le libellé n'est pas, au caractère
// près, celui que la composition d'aujourd'hui écrit pour elle — RECOMPOSÉ par la même fonction, jamais cherché comme un nom dans
// le texte. Toute autre pièce garde la règle de FEC22Q7-Q1 : un libellé d'hier ne s'y signale pas (un tiers corrigé depuis, par
// exemple). Une ligne d'un exercice VALIDÉ ne se réécrit plus — la base la fige, et le FEC de l'exercice se relit d'elle : elle se
// compte À PART, dite, jamais « à régénérer ». « Régénérer » ne reprend que la part datée après la frontière, comme pour toute pièce.
//
// MUET — aucun compte, jamais « aucune » : la règle pas encore lue (`nonLue`), ou une lecture dont le point dépend lue en partie (le
// brouillon, les pièces, leurs catégories). Le module ne nomme jamais le tiers ni ne recopie un libellé : il rend des identifiants
// de pièces et des nombres.

/** Ce que le module juge : le brouillon et les pièces que la génération compose (lus en entier), la règle telle que l'écran la
 *  tient, le motif d'une lecture qui n'est pas entière, et la frontière des exercices validés. Sans défaut. */
export interface EntreesDesLibellesARegenerer {
  readonly ecritures: readonly Pick<EcritureBrouillon, 'piece_id' | 'libelle' | 'date'>[]
  readonly pieces: readonly Pick<Piece, 'id' | 'type_piece' | 'tiers' | 'date_piece'>[]
  readonly tiers: RegleDuTiersLue
  readonly incompletes: string | null
  readonly frontiere: string | null
}

/** Muet, ou lu : les pièces dont une ligne OUVERTE porte un libellé d'hier (dans l'ordre des pièces reçues), le nombre de ces
 *  lignes, et à part celles d'un exercice validé. */
export type LibellesARegenerer =
  | { readonly etat: 'muet'; readonly motif: string }
  | {
    readonly etat: 'lu'
    readonly pieces: readonly string[]
    readonly lignes: number
    readonly figees: { readonly pieces: number; readonly lignes: number }
  }

export function libellesARegenererEnSante(e: EntreesDesLibellesARegenerer): LibellesARegenerer {
  if (e.incompletes !== null) return { etat: 'muet', motif: e.incompletes }
  if (e.tiers.nonLue !== null) return { etat: 'muet', motif: e.tiers.nonLue }
  // Le libellé que la composition écrit aujourd'hui, pour chaque pièce que la règle tait — et pour elles seules.
  const attendus = new Map<string, string>()
  for (const p of e.pieces) {
    if (tiersTuSousLaRegle(p, e.tiers.regle)) attendus.set(p.id, libelleDUnePiece(pieceAuxEcritures(p, e.tiers.regle)))
  }
  const ouvertes = new Set<string>()
  const figees = new Set<string>()
  let lignesOuvertes = 0
  let lignesFigees = 0
  for (const l of e.ecritures) {
    if (l.piece_id === null) continue
    const attendu = attendus.get(l.piece_id)
    if (attendu === undefined || l.libelle === attendu) continue
    // Figée comme partout ailleurs (« Régénérer » ne retire que ce qui est daté après la frontière) : par sa date.
    if (estFigee(l.date, e.frontiere)) {
      figees.add(l.piece_id)
      lignesFigees++
    } else {
      ouvertes.add(l.piece_id)
      lignesOuvertes++
    }
  }
  return {
    etat: 'lu',
    pieces: e.pieces.filter((p) => ouvertes.has(p.id)).map((p) => p.id),
    lignes: lignesOuvertes,
    figees: { pieces: figees.size, lignes: lignesFigees },
  }
}

/** Ce que la Vue d'ensemble reçoit pour son point : nul le drapeau baissé — aucun point de plus, la liste est celle d'hier — ;
 *  sinon la règle telle que l'écran la tient et le motif de la lecture du dossier qui n'est pas entière. Le drapeau en paramètre,
 *  sans défaut : ses deux états se jouent. */
export interface PointDesLibellesARegenerer {
  readonly tiers: RegleDuTiersLue
  readonly incompletes: string | null
}

export function pointDesLibellesSelon(
  drapeau: boolean, tiers: RegleDuTiersLue, incompletes: string | null,
): PointDesLibellesARegenerer | null {
  return drapeau ? { tiers, incompletes } : null
}

/** Le libellé du point de la Vue d'ensemble, au gabarit de `accorderLeGroupe` ; jamais un tiers, jamais un libellé recopié. */
export const LIBELLE_DU_POINT_DES_LIBELLES =
  'pièce[s] « autre » d’un dossier de santé dont l’écriture garde un libellé d’avant la règle du tiers, que le FEC reprend'

/** Ce que le point dit des lignes d'un exercice validé : la base les fige, le FEC de l'exercice se relit d'elles, et rien ne les
 *  réécrit. Rien sans elles. */
export function detailDesLibellesFiges(r: LibellesARegenerer): string | undefined {
  if (r.etat !== 'lu' || r.figees.lignes === 0) return undefined
  const n = r.figees.lignes
  return `${accorderLeGroupe(n, 'ligne[s] d’un exercice validé [garde|gardent]')} aussi un libellé d’avant la règle `
    + `(${accorder(r.figees.pieces, 'pièce')}) : la base ${formeDuGroupe(n, '[la|les]')} fige, et le FEC d’un exercice validé se `
    + 'relit des lignes figées ; « Régénérer » ne reprend que la part datée après la validation.'
}

/** La phrase de l'onglet Écritures sous une pièce que seul son libellé met « à régénérer ». */
export const PHRASE_DU_LIBELLE_D_HIER =
  'Son écriture garde un libellé d’avant la règle des pièces « autre » d’un dossier de santé, que le FEC reprend : « Régénérer » '
  + 'la récrit sous « Pièce du … », sans rien changer d’autre.'
