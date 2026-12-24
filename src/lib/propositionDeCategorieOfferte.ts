// « PROPOSER UNE CATÉGORIE » N'EST PAS OFFERT SUR UNE PIÈCE DE VENTE (PATIENT-Q1 (A), 02/12/2026 ; RGPD.md § 8.7).
//
// Le texte lu d'une pièce de vente nomme le client — chez un praticien de santé, un patient —, que l'assistant tait déjà
// (VF9C-Q1). `proposer-categorie` la refuse en 422 avant toute dépense, sur son type ENREGISTRÉ comme sur celui que la
// fiche affiche ; la fiche n'offre pas le bouton dans les mêmes cas, pour que le refus ne soit jamais la seule réponse.
// Une pièce de vente mal typée « achat » n'est pas couverte (PATIENT-Q3) : c'est le type qui décide.
//
// NI SUR UNE PIÈCE « AUTRE » D'UN DOSSIER DE SANTÉ (PATIENT-CAT-Q1, réponse (A) recommandée, préparée le 24/12/2026 derrière
// `REFUS_DES_PIECES_AUTRES_EN_SANTE`, BAISSÉE) : son texte peut nommer un patient, que l'assistant tait déjà (PATIENT-Q3). La
// règle est celle du tiers d'une pièce au FEC (lib/tiersDesPiecesEnSante.ts, `tiersTuSousLaRegle` : la section de l'assurance
// maladie, au côté fermé), que la fiche reçoit de l'onglet (`useRegleDeSante`, lib/santeDuDossierLecture.ts : le code NAF que la
// page a déjà lu, les imports comptés le drapeau levé seulement). Baissée, la règle d'hier (`comme_hier`) : rien ne change.

import type { TypePiece } from './types'
import { tiersTuSousLaRegle, type TiersDesPiecesEnSante } from './tiersDesPiecesEnSante'

/** LA JUMELLE DE LA CONSTANTE DE `proposer-categorie` (le même nom, la même valeur, confrontées par
 *  edgeRefusDesPiecesAutresEnSante.test.ts). Levée avec elle, le jour de la réponse (A) du cabinet, et la fonction redéployée. */
export const REFUS_DES_PIECES_AUTRES_EN_SANTE: boolean = false

/** Vrai si la fiche peut offrir « Proposer une catégorie » pour ce type affiché et ce type enregistré, dans ce dossier (sa règle de
 *  santé, sans défaut : `comme_hier` le drapeau baissé). */
export function propositionDeCategorieOfferte(
  typeAffiche: TypePiece, typeEnregistre: TypePiece | null, sante: TiersDesPiecesEnSante,
): boolean {
  if (typeAffiche === 'vente' || typeEnregistre === 'vente') return false
  return !tiersTuSousLaRegle({ type_piece: typeAffiche }, sante)
    && !(typeEnregistre !== null && tiersTuSousLaRegle({ type_piece: typeEnregistre }, sante))
}
