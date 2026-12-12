import { ecartEnJours, sensCoherent } from './appariementBanque'
import { montantDeLEcheance } from './cotisationRapprochee'
import { accorderLeGroupe } from './pluriel'
import type { CotisationDeclaree, LigneBancaire, Piece } from './types'

// LE CHOIX À LA MAIN DE LA FICHE D'UN MOUVEMENT (pages/dossier/FicheMouvement.tsx, « Choisir une pièce ») : l'ORDRE des pièces
// et les ÉCHÉANCES offertes. Pur, sans lecture.
//
// LES PIÈCES : un score, pas un filtre — aucune n'est retirée, on peut toujours associer une pièce d'une autre année ou de
// l'autre sens (31/10/2026 : une pièce de sens contraire choisie à la main se DIT sans se refuser, l'opérateur sait peut-être
// ce que la pièce ne dit pas). Mais celles du sens du mouvement passent d'abord : sur un crédit, une dépense du même montant
// prenait la tête de la liste devant les recettes (parcours de la démonstration, 04/12/2026). Puis le montant identique, puis
// la proximité de date. Un avoir d'achat (montant négatif) est du sens d'un crédit (`sensCoherent`) ; le rejet d'un
// prélèvement (REJET-Q1, lib/rejetDuPaiement.ts) a sa propre liste, et sa reprise est un débit face à une dépense.
//
// LES ÉCHÉANCES : seules celles que `rapprocher_cotisation` pourrait accepter sur CE mouvement, quel que soit son état — la base
// refuse toujours une échéance de zéro euro, un appel sur un encaissement, un remboursement sur un prélèvement, et une échéance
// payée depuis le compte personnel (`refusRapprochementCotisationSelon`, mêmes mots). Les offrir pour griser « Associer »
// remplissait la liste d'un crédit de tous les appels de l'année, et d'une prévisionnelle à « 0,00 € ». Celles qu'on écarte se
// COMPTENT, et la fiche le dit : l'opérateur qui cherche son échéance apprend pourquoi elle n'est pas là.

/**
 * Le score d'un candidat du choix à la main : montant identique (au centime, en valeur absolue) d'abord, puis la proximité de
 * date. Plus petit, meilleur.
 */
export function scoreCorrespondance(montantRef: number | null, dateRef: string | null, ligne: Pick<LigneBancaire, 'montant' | 'date'>): number {
  // En centimes entiers, comme `aUnCentimePres` (lib/appariementBanque.ts) : en virgule flottante, 100,00 contre 100,01 passait
  // pour un autre montant, 12,34 contre 12,35 pour le même (relecture adverse du 12/12/2026).
  const montantOk = montantRef != null
    && Math.abs(Math.round(Math.abs(montantRef) * 100) - Math.round(Math.abs(ligne.montant) * 100)) <= 1
  const jours = dateRef ? ecartEnJours(dateRef, ligne.date) : Number.MAX_SAFE_INTEGER
  return (montantOk ? 0 : 1_000_000) + jours
}

/**
 * Les pièces du choix à la main, ordonnées : celles du sens du mouvement d'abord, puis le score (`scoreCorrespondance`, sur
 * le montant attendu — le reste d'une pièce payée en partie). Tri stable : à égalité, l'ordre reçu.
 */
export function piecesDuChoixOrdonnees<P extends Piece>(
  pieces: readonly P[], ligne: LigneBancaire, montantAttendu: (p: P) => number | null,
): P[] {
  const sens = (p: P) => (sensCoherent(p, ligne) ? 0 : 1)
  return [...pieces].sort((a, b) => sens(a) - sens(b)
    || scoreCorrespondance(montantAttendu(a), a.date_piece, ligne) - scoreCorrespondance(montantAttendu(b), b.date_piece, ligne))
}

type EcheanceDuChoix = Pick<CotisationDeclaree, 'id' | 'echeance' | 'montant_appele' | 'montant_verse' | 'paiement_personnel_le'>

/** Ce que la base refuse toujours d'une échéance sur ce mouvement, quel que soit son état ; nul : elle peut s'offrir. */
function jamaisSurCeMouvement(c: EcheanceDuChoix, ligne: Pick<LigneBancaire, 'montant'>): boolean {
  const montant = montantDeLEcheance(c)
  if (montant === 0) return true
  if (montant > 0 && ligne.montant > 0) return true
  if (montant < 0 && ligne.montant < 0) return true
  return c.paiement_personnel_le != null
}

export interface EcheancesDuChoix<C> {
  /** Les échéances offertes, ordonnées par `scoreCorrespondance`. */
  offertes: C[]
  /** Celles qu'aucun rapprochement de ce mouvement ne pourrait écrire, comptées. */
  ecartees: number
}

/**
 * Les échéances du choix à la main : ni rapprochées d'un autre mouvement, ni de celles que la base refuserait toujours sur ce
 * mouvement (zéro euro, l'autre sens, payée depuis le compte personnel) ; ordonnées par le score.
 */
export function echeancesDuChoix<C extends EcheanceDuChoix>(
  cotisations: readonly C[], rapprochees: ReadonlySet<string>, ligne: Pick<LigneBancaire, 'montant' | 'date'>,
): EcheancesDuChoix<C> {
  const libres = cotisations.filter((c) => !rapprochees.has(c.id))
  const offertes = libres.filter((c) => !jamaisSurCeMouvement(c, ligne))
    .sort((a, b) => scoreCorrespondance(montantDeLEcheance(a), a.echeance, ligne) - scoreCorrespondance(montantDeLEcheance(b), b.echeance, ligne))
  return { offertes, ecartees: libres.length - offertes.length }
}

/** La phrase des échéances écartées, sous la liste ; nulle quand aucune ne l'est. */
export function phraseDesEcheancesEcartees(ecartees: number, ligne: Pick<LigneBancaire, 'montant'>): string | null {
  if (ecartees === 0) return null
  const autreSens = ligne.montant > 0 ? 'un appel de cotisation' : 'un remboursement'
  return `${accorderLeGroupe(ecartees, 'échéance[s] de cotisation non rapprochée[s] ne s’offre[nt]')} pas ici : la base ne `
    + `rapproche de ce mouvement ni une échéance de zéro euro, ni ${autreSens}, ni une échéance payée depuis le compte personnel.`
}
