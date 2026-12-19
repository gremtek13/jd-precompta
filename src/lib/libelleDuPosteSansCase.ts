import { LIBELLE_DE_LA_LIGNE, POSTES_RATTACHES } from './cases2035'
import { SUGGESTIONS_COMPTE_PAR_CODE } from './ecritures'

// Le libellé que l'écran dit d'un poste de « Postes sans case » : la table de libellés que le dépôt a déjà — celle de la NatOp
// du FEC (`LIBELLE_DE_LA_LIGNE`), le poste que suggère le code stable d'une catégorie, ou un poste du formulaire écrit en
// code (« loyers_et_charges_locatives »). Un code qu'aucune de ces tables ne connaît reste affiché tel quel : jamais un
// libellé deviné.
const enCode = (texte: string): string =>
  texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')

const POSTES_PAR_CODE = new Map(POSTES_RATTACHES.map((p) => [enCode(p), LIBELLE_DE_LA_LIGNE.get(p) ?? p]))

export function libelleDuPosteSansCase(poste: string): string {
  return LIBELLE_DE_LA_LIGNE.get(poste)
    ?? SUGGESTIONS_COMPTE_PAR_CODE[poste]?.poste2035
    ?? POSTES_PAR_CODE.get(enCode(poste))
    ?? poste
}
