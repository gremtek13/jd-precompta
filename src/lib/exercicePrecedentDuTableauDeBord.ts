import { anneesQuiNeSeReclamentPlus, exercicesAReclamer, piecesEtAppelsReclames } from './resteAEnvoyer'
import { accorderLeGroupe } from './pluriel'

// LE TABLEAU DE BORD RÉCLAME L'EXERCICE PRÉCÉDENT (VUE-Q2 (A), réponse du cabinet du 29/11/2026). Il ne lisait que les relevés
// de l'année en cours : le 1er janvier, aucun mois n'est révolu, aucun dossier n'a de « relevé manquant », et la tuile « À
// jour » affirmait « relevés et cotisations reçus » au moment où le cabinet court après décembre. La Vue d'ensemble de chaque
// dossier, elle, réclame l'exercice précédent tant qu'il n'est ni clos ni validé (`exercicesAReclamer`,
// `anneesQuiNeSeReclamentPlus`, VUE-Q1 (A)) : le tableau de bord suit la MÊME règle, sous un badge à part. Les mois se
// comptent comme ceux de l'année en cours ici (un mois couvert dès qu'un mouvement du dossier y est daté), jamais compte par
// compte : le détail reste à la Vue d'ensemble. Les marques de clôture ou les exercices validés illisibles se passent vides —
// on continue de réclamer, le côté qui demande un document de trop, et l'écran dit ses indicateurs partiels.
//
// Un module PUR : ni base, ni horloge.

/** Les relevés de l'exercice précédent qui manquent encore à un dossier. */
export interface RelevesPrecedents { annee: number; manquants: number }

/**
 * L'exercice précédent est-il encore réclamé, et combien de ses mois n'ont aucun mouvement ? `annee` : l'année en cours ;
 * `moisPresents` : les mois (1 à 12) de l'année précédente où un mouvement du dossier est daté. Nul quand l'exercice n'est plus
 * réclamé (clos, validé, ou antérieur à la première année tenue, NEUF3-Q3 (A)) ou que ses douze mois sont couverts.
 * `premiereAnneeTenue` : celle du dossier, nulle quand le cabinet ne l'a pas dite (tout se réclame comme hier) — SANS valeur par
 * défaut, la règle de la Vue d'ensemble (`exercicesAReclamer`) que ce badge doit suivre.
 */
export function relevesPrecedentsManquants(
  annee: number, moisPresents: ReadonlySet<number>, anneesCloturees: readonly number[], anneesValidees: readonly number[],
  premiereAnneeTenue: number | null,
): RelevesPrecedents | null {
  const precedent = exercicesAReclamer(
    annee, 0, anneesQuiNeSeReclamentPlus(anneesCloturees, anneesValidees), premiereAnneeTenue,
  ).find((e) => !e.enCours)
  if (!precedent) return null
  const manquants = precedent.moisAttendus.filter((m) => !moisPresents.has(m)).length
  return manquants > 0 ? { annee: precedent.annee, manquants } : null
}

/** Le badge du tableau de bord, à part de celui de l'année en cours. */
export function badgeDesRelevesPrecedents(r: RelevesPrecedents): string {
  return accorderLeGroupe(r.manquants, `relevé[s] ${r.annee} manquant[s]`)
}

/**
 * L'ANNÉE DONT LES COTISATIONS SE RÉCLAMENT (COTIS-1ERJANV-Q1 (B), réponse du cabinet du 14/12/2026). Le 2 janvier, l'échéancier de
 * la nouvelle année n'est pas encore saisi, et chaque dossier passait « À examiner » sous « cotisations absentes ». La borne est
 * celle des relevés (VUE-Q2 (A)), par la clôture et jamais par une date : tant que l'exercice précédent se réclame (ni clos, ni
 * validé, ni antérieur à la première année tenue), ses cotisations se réclament ; une fois clos, celles de l'année en cours. Des
 * marques illisibles, passées vides, laissent l'exercice précédent réclamé — le côté qui demande.
 *
 * L'ANNÉE QUI COMMENCE NE SE RÉCLAME QU'APRÈS SON PREMIER MOIS (JANV-Q5) : quand l'exercice précédent ne se réclame plus, les
 * cotisations de l'année en cours ne se réclament pas avant la fin de janvier (`moisEcoules` nul, jour de Paris), la règle même de
 * la Vue d'ensemble et des écrans du client (`piecesEtAppelsReclames`, JANV-Q4) : rendu nul, rien n'est réclamé. Dès le 1er février
 * comme hier.
 */
export function anneeDesCotisationsReclamees(
  annee: number, moisEcoules: number, anneesCloturees: readonly number[], anneesValidees: readonly number[],
  premiereAnneeTenue: number | null,
): number | null {
  const [exercice] = exercicesAReclamer(
    annee, moisEcoules, anneesQuiNeSeReclamentPlus(anneesCloturees, anneesValidees), premiereAnneeTenue,
  )
  return piecesEtAppelsReclames(exercice) ? exercice.annee : null
}
