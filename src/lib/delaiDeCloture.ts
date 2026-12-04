// LE DÉLAI DE CLÔTURE D'UN EXERCICE (comparaison n° 7, PCG-104 ; docs/referentiel/comparaison-7-tenue-et-fec.txt).
//
// LA RÈGLE. Le plan comptable général (règlement ANC n° 2014-03, art. 1031-4 ; art. 921-4 dans la numérotation que cite le
// BOFiP) : « une procédure de clôture destinée à figer la chronologie et à garantir l'intangibilité des enregistrements est mise
// en œuvre au plus tard avant l'expiration de la période suivante ». Le BOFiP (BOI-BIC-DECLA-30-10-20-40-20180720, § 130 et
// § 140, lu le 04/12/2026) : « au terme d'une période de douze mois […] il doit être obligatoirement procédé à la clôture de
// l'exercice » ; la clôture « peut donc intervenir à l'issue d'une période ou au terme de l'exercice » ; avant elle, les
// écritures sont au brouillard, modifiables (§ 90), et le livre-journal n'est régulier, sincère et probant qu'après leur
// validation (§ 110). Dans l'application, la période est l'exercice, et sa clôture est la validation (`valider_exercice`,
// lib/validationExercice.ts) : le brouillon d'un exercice reste modifiable tant qu'elle n'est pas faite. L'exercice Y écrit se
// valide donc au plus tard le 31 décembre de Y + 1.
//
// CE QUE CE MODULE DIT. Les exercices écrits — une écriture du brouillon ou un mouvement du relevé daté de l'année — révolus, non
// validés, postérieurs au dernier validé et pas antérieurs à la première année que le cabinet tient (NEUF3-Q3 (A)), dont le
// délai est passé, ou tombe dans les trois derniers mois de l'exercice suivant (à partir du 1er octobre : DELCLO-Q1, la
// recommandation, à confirmer). Une ATTENTION de la Vue d'ensemble et de la révision, jamais un préalable : la validation se fait
// à son heure, et un exercice laissé ouvert n'empêche rien de s'écrire. Muet sur une lecture partielle (le brouillon ou le
// relevé lus en partie) : il n'affirme rien qu'il n'a pas lu. Rien n'est écrit, rien n'est calculé de plus.
//
// CE QU'IL NE DIT PAS. Un exercice que plus rien ne réclame (`lib/resteAEnvoyer.ts` cesse de réclamer un exercice devenu N-2) :
// c'est précisément lui que ce point rattrape. L'opération d'une période figée, qui s'enregistre au premier jour de la période
// non figée avec la mention de sa date d'origine (même article, second alinéa ; § 130) : ni modélisée pour une pièce
// (`SuiteDansUnExerciceValide`, lib/ecritures.ts), ni ici.
import { anneeDe, formatDate } from './format'

/** Le premier mois de l'exercice suivant où le délai se dit avant d'être passé (DELCLO-Q1 (A) : le 1er octobre). */
export const MOIS_OU_LE_DELAI_SE_DIT = 10

export interface ExerciceAClore {
  annee: number
  // Le dernier jour où la clôture tient le délai : le 31 décembre de l'exercice suivant (AAAA-MM-JJ).
  limite: string
  // Aujourd'hui est après la limite.
  depasse: boolean
}

export interface EntreesDuDelaiDeCloture {
  // Le brouillon et le relevé du dossier : seules leurs DATES comptent. Lus en partie, `motifDeLecture` le dit.
  ecritures: readonly { date: string }[]
  lignes: readonly { date: string }[]
  anneesValidees: readonly number[]
  // La première année que le cabinet tient pour ce dossier, ou nulle (tout se juge). Sans valeur par défaut, comme ailleurs.
  premiereAnneeTenue: number | null
  // Aujourd'hui à Paris (AAAA-MM-JJ).
  aujourdHui: string
  // Le motif de la première lecture qui n'est pas entière, ou rien. Sans valeur par défaut : non nul, le module se tait.
  motifDeLecture: string | null
}

const DATE_CIVILE = /^\d{4}-\d{2}-\d{2}$/

/** Les exercices à clore, du plus ancien au plus récent ; vide sur une lecture partielle. */
export function exercicesAClore(e: EntreesDuDelaiDeCloture): ExerciceAClore[] {
  if (e.motifDeLecture !== null || !DATE_CIVILE.test(e.aujourdHui)) return []
  const anneeCourante = anneeDe(e.aujourdHui)
  // La validation se fait dans l'ordre des exercices : ce qui précède le dernier validé est figé, jamais « à clore ».
  const dernierValide = e.anneesValidees.length === 0 ? null : Math.max(...e.anneesValidees)
  const ecrites = new Set<number>()
  for (const { date } of [...e.ecritures, ...e.lignes]) if (DATE_CIVILE.test(date)) ecrites.add(anneeDe(date))
  const moisDuJour = Number(e.aujourdHui.slice(5, 7))
  return [...ecrites].sort((a, b) => a - b).flatMap((annee): ExerciceAClore[] => {
    if (annee >= anneeCourante || e.anneesValidees.includes(annee)) return []
    if (dernierValide !== null && annee <= dernierValide) return []
    if (e.premiereAnneeTenue !== null && annee < e.premiereAnneeTenue) return []
    const limite = `${annee + 1}-12-31`
    const depasse = e.aujourdHui > limite
    const seDit = depasse || moisDuJour >= MOIS_OU_LE_DELAI_SE_DIT
    return seDit ? [{ annee, limite, depasse }] : []
  })
}

export const LIBELLE_EXERCICES_A_CLORE =
  'exercice[s] écrit[s] et non validé[s] — la clôture se fait au plus tard avant la fin de l’exercice suivant'

/** La ligne sous le libellé : chaque exercice et son délai, puis la règle et ce qu'elle demande. */
export function detailDesExercicesAClore(exercices: readonly ExerciceAClore[]): string | undefined {
  if (exercices.length === 0) return undefined
  const chacun = exercices.map((x) => (x.depasse
    ? `${x.annee} : le délai est passé depuis le ${formatDate(x.limite)}`
    : `${x.annee} : à valider au plus tard le ${formatDate(x.limite)}`))
  return `${chacun.join(' ; ')}. Tant qu’un exercice n’est pas validé, ses écritures restent au brouillard, modifiables, et son `
    + 'livre-journal n’est pas définitif ; la clôture qui les fige se fait au plus tard avant la fin de l’exercice suivant '
    + '(PCG, art. 1031-4 ; BOI-BIC-DECLA-30-10-20-40, § 130). La validation se fait dans l’onglet Clôture, dans l’ordre des '
    + 'exercices. Ce point ne retient rien.'
}
