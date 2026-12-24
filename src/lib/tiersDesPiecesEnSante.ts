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
  return regleDeSante(codeNaf, imports)
}

/** La même règle, sans le drapeau du FEC : pour un appelant qui a le sien (le pack, PATIENT-PACK-Q1 ; « Proposer une catégorie »,
 *  PATIENT-CAT-Q1), et qui ne l'appelle que son drapeau levé. Le côté fermé de `dossierDeSanteAuModele`, sans défaut. */
export function regleDeSante(codeNaf: string | null | undefined, imports: ImportsDeLaSection): TiersDesPiecesEnSante {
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

/** La règle telle qu'un écran la tient (`useRegleDuTiersDesPieces`, lib/regleDuTiersDesPiecesLecture.ts) : la règle que reçoit la
 *  préparation de ses pièces, et ce qui manque pour la connaître. `nonLue` nul : connue — le drapeau baissé (la règle d'hier), ou
 *  ses lectures revenues. Non nul : rien de ce qui compose ou exporte les écritures d'une pièce ne part — la règle du côté fermé
 *  (le dossier tenu pour de santé) n'est qu'une provision, que le code NAF ou les imports, une fois lus, peuvent retourner. */
export interface RegleDuTiersLue {
  readonly regle: TiersDesPiecesEnSante
  readonly nonLue: string | null
}

/** Le drapeau baissé : la règle d'hier, connue, sans rien lire. */
export const REGLE_DU_TIERS_D_HIER: RegleDuTiersLue = { regle: TIERS_DES_PIECES_COMME_HIER, nonLue: null }

/** Ce qui retient une écriture tant que la règle n'est pas lue : un motif, comme ceux des lectures incomplètes, que l'écran
 *  place dans sa phrase (le cabinet seul compose). */
export const MOTIF_DU_TIERS_NON_LU = 'le code NAF du dossier ou ses imports de l’assurance maladie ne sont pas encore lus'

/** La phrase d'un geste retenu par ce motif. */
export function phraseDuTiersNonLu(motif: string): string {
  return `La règle du nom porté par une pièce « autre » d’un dossier de santé n’est pas encore connue (${motif}) : ses écritures attendent, elles pourraient porter ce nom.`
}

/**
 * La règle d'un écran, d'après le code NAF que la page a lu (`undefined` pas encore lu), ce que la lecture des imports a compté
 * (`importsDesComptes` ; `null`, pas encore revenue) et ce que l'écran sait déjà de ses propres imports (l'onglet Banque, par la
 * lecture de sa section, `importsDeLaLecture` ; `null` sinon), sans défaut. Un import que l'écran a lu, même après le compte (un
 * import fait depuis), prouve un import. Une lecture refusée ou partielle rend `inconnu` : le côté fermé, de santé. Le drapeau
 * baissé, la règle d'hier, rien d'attendu.
 */
export function regleDuTiersLue(
  codeNaf: string | null | undefined, importsComptes: ImportsDeLaSection | null, importsDeLEcran: ImportsDeLaSection | null,
): RegleDuTiersLue {
  if (!TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU) return REGLE_DU_TIERS_D_HIER
  const prouve = importsComptes === 'au-moins-un' || importsDeLEcran === 'au-moins-un'
  const imports: ImportsDeLaSection = prouve ? 'au-moins-un' : importsComptes ?? 'inconnu'
  const lue = codeNaf !== undefined && (importsComptes !== null || prouve)
  return { regle: regleDuTiersDesPieces(codeNaf, imports), nonLue: lue ? null : MOTIF_DU_TIERS_NON_LU }
}
