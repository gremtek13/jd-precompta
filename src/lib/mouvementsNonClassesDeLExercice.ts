import { anneeDe } from './format'
import { accorderLeGroupe } from './pluriel'
import type { LigneBancaire } from './types'

// LES MOUVEMENTS DU RELEVÉ NON CLASSÉS, DITS AU-DESSUS DE LA 2035 (CLOT-VIDE-Q1 (A), réponse du cabinet du 18/12/2026). La 2035
// d'un exercice ne compte que les mouvements classés : un relevé importé et pas encore traité donne une 2035 vide, ou amputée, sans
// que rien le dise là où on la lit. La règle est CELLE du point « ligne bancaire non rapprochée » de la Vue d'ensemble
// (lib/pointsDeLaChecklist.ts, qui appelle `lignesNonRapprochees`) — jamais une seconde : un mouvement `non_rapprochee`, hors de
// ceux qu'un encaissement de facture source réserve (ils se classent par leurs encaissements et se comptent à part), réduite ici
// aux mouvements datés de l'exercice.
//
// Muette quand il n'y en a aucun ; « non comptés » sur un relevé lu en partie ou des ventes facturées lues en partie (on ne saurait
// pas lesquels sont réservés) ; absente d'un exercice validé, que plus rien ne classe. Un module PUR.

/** Ce que la règle lit des ventes facturées de la Vue d'ensemble (`VentesDeLaChecklist`, lib/ventesDeLaChecklist.ts) : les seuls
 *  identifiants des mouvements réservés. */
export type VentesDesNonClasses =
  | { etat: 'sans_objet' }
  | { etat: 'incomplete'; motif: string }
  | { etat: 'lue'; reserves: readonly { readonly id: string }[] }

/** Les mouvements non rapprochés, hors de ceux qu'un encaissement de facture source réserve : le point de la Vue d'ensemble. */
export function lignesNonRapprochees<L extends Pick<LigneBancaire, 'id' | 'statut'>>(
  lignes: readonly L[], ventes: VentesDesNonClasses,
): L[] {
  const reserves = new Set(ventes.etat === 'lue' ? ventes.reserves.map((m) => m.id) : [])
  return lignes.filter((l) => l.statut === 'non_rapprochee' && !reserves.has(l.id))
}

export type MouvementsNonClasses =
  /** Rien à dire : aucun, l'exercice validé, ou les lectures pas encore revenues. */
  | { etat: 'muet' }
  /** Une lecture partielle : le nombre ne s'affirme pas. */
  | { etat: 'non_comptes'; motif: string }
  | { etat: 'comptes'; nombre: number }

export function mouvementsNonClassesDeLExercice(e: {
  annee: number
  /** Tout le relevé du dossier, lu en entier (sinon `lectureIncomplete`). */
  lignes: readonly Pick<LigneBancaire, 'id' | 'statut' | 'date'>[]
  /** Le motif d'une lecture partielle du relevé (ou d'une autre source de l'écran), nul sinon. */
  lectureIncomplete: string | null
  /** Les ventes facturées telles que la Vue d'ensemble les lit ; nulles tant qu'elles ne sont pas revenues. */
  ventes: VentesDesNonClasses | null
  exerciceValide: boolean
}): MouvementsNonClasses {
  if (e.exerciceValide) return { etat: 'muet' }
  if (e.lectureIncomplete !== null) return { etat: 'non_comptes', motif: e.lectureIncomplete }
  if (e.ventes === null) return { etat: 'muet' }
  if (e.ventes.etat === 'incomplete') return { etat: 'non_comptes', motif: e.ventes.motif }
  const nombre = lignesNonRapprochees(e.lignes, e.ventes).filter((l) => anneeDe(l.date) === e.annee).length
  return nombre === 0 ? { etat: 'muet' } : { etat: 'comptes', nombre }
}

/** La phrase au-dessus de la 2035, ou nulle quand elle se tait. */
export function phraseDesMouvementsNonClasses(m: MouvementsNonClasses, annee: number): string | null {
  if (m.etat === 'muet') return null
  if (m.etat === 'non_comptes') {
    return `Les mouvements du relevé de ${annee} qui ne sont pas encore classés ne sont pas comptés (${m.motif}) : `
      + 'un mouvement non classé n’est pas dans cette 2035.'
  }
  return accorderLeGroupe(m.nombre,
    `mouvement[s] du relevé de ${annee} [n’est|ne sont] pas encore classé[s] : [il n’est|ils ne sont] pas dans cette 2035.`)
}
