// « PROPOSER UNE CATÉGORIE » N'EST PAS OFFERT SUR UNE PIÈCE DE VENTE (PATIENT-Q1 (A), 02/12/2026 ; RGPD.md § 8.7).
//
// Le texte lu d'une pièce de vente nomme le client — chez un praticien de santé, un patient —, que l'assistant tait déjà
// (VF9C-Q1). `proposer-categorie` la refuse en 422 avant toute dépense, sur son type ENREGISTRÉ comme sur celui que la
// fiche affiche ; la fiche n'offre pas le bouton dans les mêmes cas, pour que le refus ne soit jamais la seule réponse.
// Une pièce de vente mal typée « achat » n'est pas couverte (PATIENT-Q3) : c'est le type qui décide.

import type { TypePiece } from './types'

/** Vrai si la fiche peut offrir « Proposer une catégorie » pour ce type affiché et ce type enregistré. */
export function propositionDeCategorieOfferte(typeAffiche: TypePiece, typeEnregistre: TypePiece | null): boolean {
  return typeAffiche !== 'vente' && typeEnregistre !== 'vente'
}
