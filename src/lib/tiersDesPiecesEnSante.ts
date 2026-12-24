import type { Piece } from './types'
import { dossierDeSanteAuModele, type ImportsDeLaSection } from './sectionAssuranceMaladie'
import { TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU } from './tiersDesPiecesEnSanteDrapeau'

export { TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU }

// LE TIERS D'UNE PIÈCE « AUTRE » NE PART PAS AU FEC D'UN DOSSIER DE SANTÉ (PATIENT-FEC-Q1, réponse (A) recommandée, préparée le
// 24/12/2026 derrière son drapeau baissé).
//
// CE QUI EST ÉTABLI (tiersDesPiecesEnSante.test.ts, sur l'année tirée des derniers lots) : le tiers lu d'une pièce, hors d'une pièce
// de vente, devient le libellé de ses écritures (`libelleDUnePiece`, lib/libellesDesVentes.ts) — donc EcritureLib du FEC, à dix-huit
// comme à vingt-deux champs, le libellé de la piste d'audit et la colonne `pieceTiers` de celle-ci, et les quatre profils d'export
// (ACD, Quadra, TRA, texte délimité), qui remettent en forme le FEC — et, en ENGAGEMENT seulement, le compte auxiliaire de son 401
// (`tiersAuFec`, CompAuxNum et CompAuxLib ; en trésorerie, aucune ligne d'une pièce n'est au compte d'un tiers). Dans un dossier de
// santé, une pièce « autre » peut porter le nom d'un patient (une feuille de soins, un décompte) : l'assistant le tait déjà
// (PATIENT-Q3, `dossierDeSanteAuModele`), le FEC non.
//
// LA RÈGLE (A), drapeau levé : dans un dossier de santé — la règle de la section, celle que l'assistant applique (code NAF de la
// division 86 ou de la liste fermée, des imports de l'assurance maladie, ou un code ou des imports qu'on ne lit pas : le côté fermé) —,
// une pièce « autre » s'écrit comme une pièce sans tiers lu : « Pièce du JJ/MM/AAAA » (`libelleDUnePiece`), et au compte « divers »
// en engagement (`auxiliaireDuTiers`). Rien d'autre ne change : son compte, ses montants, ses dates.
//
// CE QU'ELLE NE FAIT PAS. Une pièce d'ACHAT garde son tiers : c'est son fournisseur, que le FEC doit nommer. Une note d'honoraires
// au nom d'un patient rangée en achat est une ERREUR DE CLASSEMENT que rien ne devine (le type est celui que la classification ou le
// cabinet a posé) : son tiers part au FEC, comme celui de tout achat. La pièce de vente se tait déjà (FEC22-Q7, JJ1-Q1). Le pack
// (lib/packGenerator.ts) ne lit pas le FEC : il nomme chaque fichier et remplit sa colonne « Tiers » du tiers lu, pour tout type —
// hors de cette règle. L'état des écritures libres ne lit aucun tiers (son type ne le porte pas).
//
// OÙ ELLE S'APPLIQUE : sur la PIÈCE qui entre dans ce qui compose ou exporte ses écritures (`pieceAuxEcritures`,
// `piecesAuxEcritures`), jamais dans les écrans qui la montrent au cabinet. Plutôt qu'un paramètre de plus sur les compositions et les
// exports eux-mêmes (`lignesPourPiece`, `ecrituresAGenerer`, `numeroterFec`, `pisteAudit`… : quelque quatre cents appels, presque tous
// des tests), la règle est le paramètre OBLIGATOIRE de la seule fonction qui prépare la pièce ; ses appelants de l'application sont
// comptés (tiersDesPiecesEnSanteAppelants.test.ts) et le drapeau ne se lève pas tant que l'un d'eux compose sans elle.
//
// CE QUI EST DÉJÀ AU BROUILLON garde son libellé (la règle de FEC22Q7-Q1) : seules les écritures composées ensuite le portent ;
// « Régénérer » les récrit. Le contrôle des écritures ne compare pas les libellés : rien ne se dit « à régénérer » pour autant. Le FEC
// d'un exercice VALIDÉ se relit des colonnes figées en base (CompAuxNum, CompAuxLib) : il ne change pas. Aucune fonction SQL ne
// recompose le libellé ni l'auxiliaire d'une pièce (la validation range ceux que l'application lui donne) : aucune migration.

/** La règle que reçoit la préparation d'une pièce : `comme_hier`, l'absence dite (le drapeau baissé, ou un appelant qui ne la porte
 *  pas encore) ; `regle`, le dossier jugé de santé ou non. */
export type TiersDesPiecesEnSante = { readonly etat: 'comme_hier' } | { readonly etat: 'regle'; readonly sante: boolean }

/** L'absence de la règle, dite : le tiers de chaque pièce part comme hier. */
export const TIERS_DES_PIECES_COMME_HIER: TiersDesPiecesEnSante = { etat: 'comme_hier' }

/** La règle d'un dossier, d'après son code NAF lu (`undefined` pas encore lu) et ce qu'on sait de ses imports de l'assurance maladie,
 *  sans défaut : la règle de la section, du côté fermé (`dossierDeSanteAuModele`). Le drapeau baissé, la règle d'hier. */
export function regleDuTiersDesPieces(codeNaf: string | null | undefined, imports: ImportsDeLaSection): TiersDesPiecesEnSante {
  if (!TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU) return TIERS_DES_PIECES_COMME_HIER
  return { etat: 'regle', sante: dossierDeSanteAuModele(codeNaf, imports) }
}

/** Le tiers d'une pièce se tait-il sous cette règle ? Une pièce « autre » d'un dossier de santé seulement. */
export function tiersTuSousLaRegle(piece: Pick<Piece, 'type_piece'>, regle: TiersDesPiecesEnSante): boolean {
  return regle.etat === 'regle' && regle.sante && piece.type_piece === 'autre'
}

/** La pièce telle que ses écritures et ses exports la lisent : son tiers mis à nul sous la règle, la pièce elle-même sinon (le même
 *  objet : à l'octet comme hier). Rien d'autre ne change. */
export function pieceAuxEcritures<P extends Pick<Piece, 'type_piece' | 'tiers'>>(piece: P, regle: TiersDesPiecesEnSante): P {
  return tiersTuSousLaRegle(piece, regle) && piece.tiers != null ? { ...piece, tiers: null } : piece
}

/** Les pièces telles que leurs écritures et leurs exports les lisent (`pieceAuxEcritures`, une à une) ; la liste elle-même quand
 *  aucune ne change. */
export function piecesAuxEcritures<P extends Pick<Piece, 'type_piece' | 'tiers'>>(pieces: readonly P[], regle: TiersDesPiecesEnSante): P[] {
  const preparees = pieces.map((p) => pieceAuxEcritures(p, regle))
  return preparees.every((p, i) => p === pieces[i]) ? (pieces as P[]) : preparees
}
