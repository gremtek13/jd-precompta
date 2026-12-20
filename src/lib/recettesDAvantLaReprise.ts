import { formatMoney } from './format'
import { lireLesCentimes, MONTANT_POSITIF } from './saisieDecimale'

// LES RECETTES D'AVANT LA REPRISE, POUR LE SEUL CALCUL DE L'EXONÉRATION DE L'ARTICLE 151 SEPTIES (SORTIE151-Q1 (A), décision du
// cabinet du 20/12/2026 : « Laisser le cabinet saisir les recettes des années d'avant la reprise (au plus deux), pour ce seul
// calcul »). À la sortie d'un bien, l'exonération se propose sur la moyenne des recettes HT encaissées des deux années civiles qui
// précèdent celle de la sortie (CGI, art. 151 septies, II ; BOI-BIC-PVMV-40-10-10-30, § 70 ; hypothèse H7 de la conception 63 : la
// case AD, ligne 4, des 2035). L'application ne les lit que dans les 2035 qu'elle a VALIDÉES : un dossier repris — première année
// tenue 2025 — n'en a aucune pour 2023 ni pour 2024, et l'exonération d'une sortie de 2025 ou de 2026 ne se calculait pas.
//
// Le cabinet dit donc, pour un dossier dont la première année tenue P est dite, la case AD de la 2035 déposée de P − 2 et de P − 1,
// en base (`recettes_d_avant_la_reprise`, la préparée n° 68 : le cabinet seul, aucune branche client). Ce module en dit la règle :
// les deux années, la fusion avec les recettes des 2035 validées (une 2035 validée fait foi sur sa propre année, jamais doublée),
// et les refus de la garde, aux mots de la base, avant le clic. La lecture vit à part (lib/recettesDAvantLaRepriseLecture.ts) ;
// l'écran dans pages/dossier/RecettesDAvantLaReprise.tsx.
//
// LA SAISIE NE NOURRIT QUE LA PROPOSITION. Une sortie garde son taux d'exonération, figé avec elle ; la proposition et ses contrôles
// (`sorties-a-reprendre`, `exonerations-non-retenues`) ne jugent que les exercices ouverts. Une ligne reste donc ouverte tant que
// l'un des DEUX exercices qui la lisent (l'année qui la suit et la suivante) l'est : gelée au premier, le cas même de la fiche —
// 2025 validé sans 2024 dit, une sortie en 2026 — serait resté insoluble.

/** Le drapeau de la migration `recettes_d_avant_la_reprise` (la préparée n° 68, SORTIE151-Q1 (A)) : BAISSÉ tant qu'elle n'est pas
 *  en base. Baissé, rien ne lit ni n'écrit la table, la sauvegarde ne la nomme pas, l'écran ne se monte pas, et les conditions de
 *  l'article 151 septies sont celles d'hier, à l'octet — l'état que les tests gardent éprouvé. Il se lève dans le commit qui range
 *  la migration dans l'export. */
export const RECETTES_D_AVANT_LA_REPRISE_PREVUES: boolean = false

/** La table de la migration, que le plan de sauvegarde tient derrière le drapeau. */
export const TABLES_DES_RECETTES_D_AVANT_LA_REPRISE = ['recettes_d_avant_la_reprise'] as const

/** Les colonnes que l'application lit, dans l'ordre de la table. */
export const COLONNES_DES_RECETTES_D_AVANT_LA_REPRISE = 'id, dossier_id, annee, recettes_centimes, cree_par, cree_le, modifiee_le'

/** Une ligne de la table, telle que la base l'écrit. */
export interface RecetteDAvantLaReprise {
  id: string
  dossier_id: string
  annee: number
  /** La case AD de la 2035 déposée pour cette année, en centimes entiers, jamais négative. */
  recettes_centimes: number
  cree_par: string | null
  cree_le: string
  /** La version de la ligne : une correction ou un retrait ne part que sur elle. */
  modifiee_le: string
}

/** Ce que la lecture rend : rien (le drapeau baissé), les lignes du dossier et sa première année tenue, ou le motif d'un échec. */
export type LectureDesRecettesDAvantLaReprise =
  | { dossierId: string; etat: 'absentes' }
  | { dossierId: string; etat: 'lues'; premiereAnneeTenue: number | null; lignes: RecetteDAvantLaReprise[] }
  | { dossierId: string; etat: 'illisibles'; motif: string }

const BORNE_DES_CENTIMES = 999_999_999_999

/** Une ligne lue, si elle a la forme que la base écrit et qu'elle est du dossier lu ; sinon nul (la lecture devient illisible). */
export function recetteDeLaLigne(l: unknown, dossierId: string): RecetteDAvantLaReprise | null {
  if (typeof l !== 'object' || l === null) return null
  const r = l as Record<string, unknown>
  if (typeof r.id !== 'string' || r.dossier_id !== dossierId) return null
  if (typeof r.annee !== 'number' || !Number.isInteger(r.annee) || r.annee < 1998 || r.annee > 2099) return null
  if (typeof r.recettes_centimes !== 'number' || !Number.isSafeInteger(r.recettes_centimes)
    || r.recettes_centimes < 0 || r.recettes_centimes > BORNE_DES_CENTIMES) return null
  if (r.cree_par !== null && typeof r.cree_par !== 'string') return null
  if (typeof r.cree_le !== 'string' || typeof r.modifiee_le !== 'string') return null
  return {
    id: r.id, dossier_id: dossierId, annee: r.annee, recettes_centimes: r.recettes_centimes,
    cree_par: r.cree_par as string | null, cree_le: r.cree_le, modifiee_le: r.modifiee_le,
  }
}

/** Les deux années qui précèdent la première année tenue, dans l'ordre ; aucune quand elle n'est pas dite. */
export function anneesDAvantLaReprise(premiereAnneeTenue: number | null): number[] {
  if (premiereAnneeTenue == null || !Number.isInteger(premiereAnneeTenue)) return []
  return [premiereAnneeTenue - 2, premiereAnneeTenue - 1]
}

/**
 * Les recettes que l'exonération lit : celles des 2035 validées (la case AD de leur instantané, en centimes, nulles quand il ne se lit
 * pas), complétées des saisies des deux années qui précèdent la première année tenue — et d'elles seules : une saisie d'une autre
 * année (la première année tenue a changé depuis) ne compte pas, et une année validée garde sa 2035, même illisible. Rend une
 * nouvelle table ; ne touche pas à celle qu'elle reçoit.
 */
export function recettesAvecCellesDAvantLaReprise(
  validees: ReadonlyMap<number, number | null>, lecture: LectureDesRecettesDAvantLaReprise,
): Map<number, number | null> {
  const recettes = new Map(validees)
  if (lecture.etat !== 'lues') return recettes
  const annees = anneesDAvantLaReprise(lecture.premiereAnneeTenue)
  for (const l of lecture.lignes) {
    if (annees.includes(l.annee) && !recettes.has(l.annee)) recettes.set(l.annee, l.recettes_centimes)
  }
  return recettes
}

/** Le motif qu'une lecture illisible ajoute à ceux des conditions de l'exonération, sinon nul. */
export function motifDesRecettesDAvantLaReprise(lecture: LectureDesRecettesDAvantLaReprise): string | null {
  return lecture.etat === 'illisibles' ? `les recettes d’avant la reprise : ${lecture.motif}` : null
}

// ── Les refus de la garde, aux mots de la base (`garder_recettes_d_avant_la_reprise`, confrontés au texte de la migration par
// recettesDAvantLaReprise.test.ts), dits avant le clic. L'apostrophe est celle de la base (droite) : le message rendu par un refus
// et celui-ci sont les mêmes caractères.

export const REFUS_SANS_PREMIERE_ANNEE =
  "Les recettes d'avant la reprise ne se saisissent que dans un dossier dont la première année tenue est dite (onglet Informations)."

export function refusHorsDesDeuxAnnees(premiere: number): string {
  return `Seules les recettes des deux années qui précèdent la première année tenue (${premiere - 2} et ${premiere - 1}) se saisissent ici.`
}

export function refusDeLAnneeValidee(annee: number): string {
  return `L'exercice ${annee} est validé : ses recettes se lisent dans sa 2035 validée, elles ne se saisissent pas ici.`
}

export type GesteSurLesRecettes = 'poser' | 'corriger' | 'retirer'

export function refusDuGel(annee: number, geste: GesteSurLesRecettes): string {
  const verbe = geste === 'poser' ? 'ne se saisissent plus' : geste === 'corriger' ? 'ne changent plus' : 'ne se retirent plus'
  return `Les recettes de ${annee} ${verbe} : les exercices ${annee + 1} et ${annee + 2}, les seuls qui les lisent, sont validés.`
}

/** Une ligne gelée : les deux exercices qui la lisent sont validés (la dernière année validée du dossier en est la frontière). */
export function estGelee(annee: number, derniereAnneeValidee: number | null): boolean {
  return derniereAnneeValidee != null && annee + 2 <= derniereAnneeValidee
}

/** Le refus que la base opposerait à ce geste sur cette année, dans l'ordre de sa garde, sinon nul. */
export function refusDuGeste(
  geste: GesteSurLesRecettes, annee: number, premiereAnneeTenue: number | null, anneesValidees: readonly number[],
): string | null {
  const derniere = anneesValidees.length > 0 ? Math.max(...anneesValidees) : null
  if (estGelee(annee, derniere)) return refusDuGel(annee, geste)
  if (geste === 'retirer') return null
  if (premiereAnneeTenue == null) return REFUS_SANS_PREMIERE_ANNEE
  if (!anneesDAvantLaReprise(premiereAnneeTenue).includes(annee)) return refusHorsDesDeuxAnnees(premiereAnneeTenue)
  // La garde juge l'année validée à la pose ET à la correction (une ligne ne change pas d'année : elle ne peut l'être qu'après).
  if (anneesValidees.includes(annee)) return refusDeLAnneeValidee(annee)
  return null
}

/** La saisie d'un montant : la règle commune des nombres saisis (positif, au centime), en centimes entiers ; vide, refusée. */
export type SaisieDesRecettes = { etat: 'lue'; centimes: number } | { etat: 'refusee'; motif: string }

export function lireLaSaisieDesRecettes(texte: string): SaisieDesRecettes {
  const lu = lireLesCentimes(texte, MONTANT_POSITIF)
  if (lu.etat === 'vide') return { etat: 'refusee', motif: 'Saisissez le montant net des recettes (case AD de la 2035 déposée).' }
  if (lu.etat === 'refusee') return { etat: 'refusee', motif: lu.raison }
  if (lu.centimes > BORNE_DES_CENTIMES) return { etat: 'refusee', motif: 'Ce montant dépasse ce que la base garde.' }
  return { etat: 'lue', centimes: lu.centimes }
}

/** Ce que l'écran dit d'une année : sa ligne lue, ou rien encore, et le refus du geste qu'il offrirait. */
export interface AnneeDAvantLaReprise {
  annee: number
  ligne: RecetteDAvantLaReprise | null
  /** Le refus d'une pose (rien de saisi) ou d'une correction (une ligne lue), sinon nul. */
  refusDeLaSaisie: string | null
  /** Le refus du retrait d'une ligne lue, sinon nul ; nul aussi sans ligne. */
  refusDuRetrait: string | null
}

/** Les deux années de l'écran, de la plus ancienne à la plus récente ; aucune sans première année tenue. */
export function anneesDeLEcran(
  lecture: Extract<LectureDesRecettesDAvantLaReprise, { etat: 'lues' }>, anneesValidees: readonly number[],
): AnneeDAvantLaReprise[] {
  return anneesDAvantLaReprise(lecture.premiereAnneeTenue).map((annee) => {
    const ligne = lecture.lignes.find((l) => l.annee === annee) ?? null
    return {
      annee, ligne,
      refusDeLaSaisie: refusDuGeste(ligne ? 'corriger' : 'poser', annee, lecture.premiereAnneeTenue, anneesValidees),
      refusDuRetrait: ligne ? refusDuGeste('retirer', annee, lecture.premiereAnneeTenue, anneesValidees) : null,
    }
  })
}

/** La phrase d'en-tête de l'écran. */
export const PHRASE_DES_RECETTES_D_AVANT_LA_REPRISE =
  'Pour l’exonération de l’article 151 septies, la moyenne des recettes des deux années qui précèdent la sortie : celles d’une année '
  + 'que l’application n’a pas tenue se saisissent ici, d’après la case AD (ligne 4) de la 2035 déposée pour elle. Elles ne servent à '
  + 'rien d’autre, et une 2035 validée fait foi sur sa propre année.'

/** La confirmation du retrait, qui nomme ce qui part. */
export function confirmationDuRetraitDesRecettes(l: RecetteDAvantLaReprise): string {
  return `Retirer les recettes de ${l.annee} (${formatMoney(l.recettes_centimes / 100)}) ? L’exonération des sorties qui les lisent ne se `
    + 'calculera plus tant qu’elles ne sont pas dites de nouveau.'
}
