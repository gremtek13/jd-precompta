import type { LectureDesDeductionsDuMedecin } from './deductionsDuMedecinLecture'

// LE BLANCHISSAGE ET L'OPTION DES 2 % DU MÉDECIN DE SECTEUR 1 (BLANCH-Q2 (A), tranchée le 07/12/2026 : « le dire avant le clic,
// quand les déductions du médecin seront en base » — elles le sont depuis la migration 300, `deductions_du_medecin`). L'option
// des 2 % (DF de la 2035-B) couvre déjà le blanchissage (conception 67 : « aucun de ces frais en charges ») ; inscrire la charge
// évaluée vaut renoncement à l'option pour l'année, ou fait double emploi avec elle (BOI-BNC-SECT-40, § 130). L'évaluation le
// DIT avant « Proposer l'écriture libre », jamais ne le refuse : l'expert-comptable tranche.
//
// La règle, pure : la ligne de l'exercice dit le secteur 1 ET l'option choisie → l'avis ; toute autre ligne, ou aucune, ou la
// table pas en base (`absentes`) → rien (jamais un avis inventé d'un secteur ou d'une option non dits). Une lecture ratée ou
// partielle (`illisibles`) se dit, jamais le silence ; une lecture pas encore revenue, ou d'un autre dossier, se dit en cours.

export type AvisDeLOptionDes2Pourcent =
  | { genre: 'lecture'; phrase: string }
  | { genre: 'option-choisie'; phrase: string }
  | { genre: 'illisible'; phrase: string }

export const PHRASE_DE_LA_LECTURE_DE_L_OPTION = 'Lecture de l’option des 2 % du médecin conventionné…'

/** L'avis à dire avant la proposition de l'écriture, ou `null` (muet). */
export function avisDeLOptionDes2Pourcent(
  lecture: LectureDesDeductionsDuMedecin | null, dossierId: string, exercice: number,
): AvisDeLOptionDes2Pourcent | null {
  if (lecture === null || lecture.dossierId !== dossierId) return { genre: 'lecture', phrase: PHRASE_DE_LA_LECTURE_DE_L_OPTION }
  if (lecture.etat === 'absentes') return null
  if (lecture.etat === 'illisibles') {
    return {
      genre: 'illisible',
      phrase: `L’option des 2 % du médecin conventionné de ${exercice} est illisible (${lecture.motif}) : si le dossier l’a choisie, `
        + 'elle couvre déjà le blanchissage, et inscrire cette charge vaudrait renoncement à l’option (BOI-BNC-SECT-40, § 130). '
        + 'Vérifiez-la dans l’onglet Clôture avant de proposer l’écriture.',
    }
  }
  const ligne = lecture.lignes.find((l) => l.annee === exercice)
  if (ligne === undefined || ligne.secteur !== 'secteur_1' || ligne.option_2_pourcent !== true) return null
  return {
    genre: 'option-choisie',
    phrase: `L’option des 2 % du médecin conventionné de secteur 1 (DF) est choisie pour ${exercice} : elle couvre déjà le `
      + 'blanchissage. Inscrire cette charge vaut renoncement à l’option pour l’année, ou la compte deux fois '
      + '(BOI-BNC-SECT-40, § 130).',
  }
}
