// L'EXERCICE QU'UN DOSSIER OUVRE D'EMBLÉE, CÔTÉ CABINET (JANV-Q1, décision du cabinet du 19/12/2026).
//
// Jamais « toutes » sur un dossier qui a déjà de l'historique : mélanger plusieurs exercices dans un total (Clôture, en
// particulier) n'a de sens que si le cabinet le choisit. Hier, l'année civile en cours dès qu'elle avait de l'activité : le
// 12 janvier, un relevé de janvier importé suffisait à ouvrir le dossier sur la nouvelle année, au moment où le cabinet clôt
// l'exercice d'avant. L'exercice d'emblée est désormais celui que le cabinet clôt encore (`exerciceEncoreReclame`, la règle de la
// Vue d'ensemble et du tableau de bord : le précédent tant qu'il n'est ni clos, ni validé, ni antérieur à la première année
// tenue), s'il a une année au sélecteur ; sinon la règle d'hier — l'année en cours si elle a de l'activité, sinon la précédente,
// sinon la plus récente, sinon « toutes » (un dossier neuf, rien à mélanger). Le choix à la main reste libre (AnneeProvider).
//
// Un module PUR : l'année en cours et l'exercice encore réclamé sont donnés par l'appelant, qui lit « maintenant » à Paris.

export function exerciceOuvertParDefaut(
  anneesDisponibles: readonly number[], anneeCourante: number, exerciceReclame: number,
): number | 'toutes' {
  if (anneesDisponibles.length === 0) return 'toutes'
  if (anneesDisponibles.includes(exerciceReclame)) return exerciceReclame
  if (anneesDisponibles.includes(anneeCourante)) return anneeCourante
  if (anneesDisponibles.includes(anneeCourante - 1)) return anneeCourante - 1
  return Math.max(...anneesDisponibles)
}
