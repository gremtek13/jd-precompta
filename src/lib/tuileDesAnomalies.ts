import { accorderLeGroupe } from './pluriel'
import type { PrealablesDeLaRevision } from './prealablesDeLaRevision'

// LA TUILE « ANOMALIES » DE LA VUE D'ENSEMBLE (VUE-SEV-Q1 (A), VUE-SEV-Q2 (A), 21/12/2026). Elle disait « 1 point qui bloque la
// validation » en comptant ses propres points en erreur, quand Clôture en listait cinq : deux chiffres pour la même chose devant un
// expert-comptable. Elle compte désormais les préalables BLOQUANTS de l'exercice affiché tels que la carte « Valider l'exercice »
// de Clôture les juge — la même lecture et les mêmes calculs (pages/dossier/useClotureDuDossier.ts, lib/prealablesDeLaRevision.ts),
// jamais une règle recopiée. Sa valeur reste le nombre des anomalies de la liste « Travail à effectuer », qu'elle résume.
//
// Rien ne s'affirme d'une lecture pas revenue ni d'une lecture partielle : ni « bloque », ni « rien à signaler », ni le vert. Sous
// « Toutes », ou rendue hors d'un exercice choisi, aucun exercice n'a de préalables à compter : la tuile dit « à traiter » sans
// prétendre que quoi que ce soit retient une validation — et ne passe jamais au rouge, que seuls des préalables bloquants lus
// justifient. Sur une lecture partielle, la valeur ne se chiffre pas (« — », comme « Pièces à valider » et « Relevés ») : un compte
// tiré d'une partie des entrées, « 0 » surtout, affirmerait ce que la lecture ne prouve pas (relecture adverse du 24/12/2026). Un
// module PUR.

export type StatutDeLaTuile = 'ok' | 'warning' | 'danger' | 'neutral'

/** La valeur d'une tuile dont la lecture est partielle : aucun chiffre. */
export const VALEUR_SUR_UNE_LECTURE_PARTIELLE = '—'

export interface TuileDesAnomalies {
  valeur: number | typeof VALEUR_SUR_UNE_LECTURE_PARTIELLE
  statut: StatutDeLaTuile
  detail: string
}

/** Le détail d'une tuile dont les préalables ne sont pas encore revenus : rien d'affirmé. */
export const DETAIL_PREALABLES_EN_COURS = '…'

export function tuileDesAnomalies({ anomalies, lecturePartielle, exercice }: {
  // Les points de « Travail à effectuer » : leur nombre (la somme de leurs `nb`) et s'il y en a.
  anomalies: { total: number; points: number }
  // Vrai quand une lecture de la Vue d'ensemble est partielle : le vide ne s'affirme pas.
  lecturePartielle: boolean
  // L'exercice affiché et ses préalables ; nul sous « Toutes » ou hors d'un exercice choisi.
  exercice: { annee: number; prealables: PrealablesDeLaRevision } | null
}): TuileDesAnomalies {
  const valeur = lecturePartielle ? VALEUR_SUR_UNE_LECTURE_PARTIELLE : anomalies.total
  const sansPreuve = (detailVide: string): TuileDesAnomalies => ({
    valeur,
    statut: anomalies.points > 0 ? 'warning' : 'neutral',
    detail: anomalies.points > 0 ? 'à traiter' : detailVide,
  })
  const calme = (): TuileDesAnomalies => ({
    valeur,
    statut: anomalies.points > 0 ? 'warning' : lecturePartielle ? 'neutral' : 'ok',
    detail: anomalies.points > 0 ? 'à traiter' : lecturePartielle ? 'lecture partielle' : 'rien à signaler',
  })
  if (exercice === null) return calme()
  const { annee, prealables } = exercice
  switch (prealables.etat) {
    case 'en_cours':
      return sansPreuve(DETAIL_PREALABLES_EN_COURS)
    case 'incomplete':
      // La liste peut avoir ses points ; les préalables, eux, ne se comptent pas sur une partie des entrées.
      return { ...sansPreuve(''), detail: `préalables de ${annee} lus en partie` }
    case 'valide':
      return { ...calme(), detail: anomalies.points > 0 ? `à traiter · l’exercice ${annee} est validé` : `l’exercice ${annee} est validé` }
    case 'lus': {
      const n = prealables.bloquants.length
      if (n > 0) return { valeur, statut: 'danger', detail: accorderLeGroupe(n, `point[s] qui [bloque|bloquent] la validation de ${annee}`) }
      return calme()
    }
  }
}
