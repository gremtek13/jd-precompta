import type { MouvementBancaire } from './affectationBanque'
import { partAutresImpotsSelon } from './autresImpotsDesCotisations'
import { cotisationsComptees } from './cotisationRapprochee'
import { formatDate, formatMoney } from './format'
import type { CotisationDeclaree, ModeComptable } from './types'
import { estFigee } from './validationExercice'

// LA CONTRIBUTION À LA FORMATION PROFESSIONNELLE RESTÉE EN BK (comparaison n° 6, cotisations sociales, rang 1 ; règles SOC-039,
// SOC-042, SOC-043 et PAMC-023 du référentiel, docs/referentiel/regles-comptables-france-4-social-cet.txt).
//
// LA RÈGLE. Tout entrepreneur individuel d'une activité libérale doit chaque année la contribution à la formation
// professionnelle (CFP), un forfait de 120 € (163 € avec un conjoint collaborateur), « réglée le 5 novembre ou le 20 novembre »
// avec les cotisations sociales prélevées chaque mois, le 5 novembre avec celles prélevées chaque trimestre (service-public.gouv.fr,
// Entreprendre, fiche F23459 « Contribution à la formation professionnelle (CFP) », vérifiée le 01/01/2026, lue le 04/12/2026 ;
// le montant n'y est pas daté, ce module n'en écrit aucun). Ce n'est pas une cotisation sociale personnelle : le cabinet la range,
// avec la CURPS d'un praticien conventionné, parmi les autres impôts (case BS de la 2035-A), par la part « autres impôts » d'une
// échéance de l'Urssaf (EXP58-Q6 (A), lib/autresImpotsDesCotisations.ts). Une part non saisie laisse toute l'échéance en BK et
// en BT, BS sans elle, et le revenu brut social (DD), qui rend BK, la compte en trop.
//
// CE QUI SE DIT, EN ATTENTION DE LA VUE D'ENSEMBLE, JAMAIS UN PRÉALABLE : un exercice non validé, en trésorerie, où une échéance
// de l'Urssaf comptée en novembre ou en décembre — celle qui appelle la CFP — est là, et où AUCUNE échéance comptée dans
// l'exercice ne porte de part « autres impôts ». Un indice, pas une preuve : la CFP a pu être payée à part et classée ailleurs,
// ou ne pas être appelée l'année d'un début d'activité ; la phrase le dit.
//
// CE QUI SE TAIT, sans rien deviner :
//   - le drapeau de la part baissé (`AUTRES_IMPOTS_DES_COTISATIONS_PREVUS`, un paramètre OBLIGATOIRE) : rien ne se saisirait ;
//   - l'engagement : la 2035 d'un BNC en trésorerie seule ;
//   - un exercice validé (figé : la part ne s'y saisit plus) ;
//   - un exercice dont une échéance comptée n'a pas sa colonne `montant_autres_impots` dans la ligne lue (une colonne absente
//     n'est pas une colonne nulle) ;
//   - une échéance sans organisme dit, prévisionnelle (une estimation du cabinet) ou dont le rapprochement ne s'écrit pas : elle
//     ne déclenche rien ;
//   - avant novembre : l'échéance de la CFP n'est pas encore comptée.
// La lecture partielle du relevé (qui daterait mal une échéance) se passe par l'appelant, comme pour les prévisionnelles ; celle
// des échéances, `lectureIncomplete` de la Vue d'ensemble la dit.

/** Un exercice dont l'échéance de novembre de l'Urssaf est là sans part « autres impôts », et ces échéances. */
export interface ExerciceSansFormationProfessionnelle {
  annee: number
  /** Les échéances de l'Urssaf comptées en novembre ou en décembre de l'exercice, dans l'ordre des dates. */
  echeances: { cotisation: CotisationDeclaree; date: string; montant: number }[]
}

export function exercicesSansFormationProfessionnelle(e: {
  cotisations: readonly CotisationDeclaree[]
  lignes: readonly MouvementBancaire[]
  mode: ModeComptable
  frontiere: string | null
  /** `AUTRES_IMPOTS_DES_COTISATIONS_PREVUS`, passé par l'appelant : obligatoire, sans défaut. */
  autresImpotsPrevus: boolean
}): ExerciceSansFormationProfessionnelle[] {
  if (!e.autresImpotsPrevus || e.mode !== 'tresorerie') return []
  const parAnnee = new Map<number, ReturnType<typeof cotisationsComptees>>()
  for (const c of cotisationsComptees(e.cotisations, e.lignes, e.mode)) {
    const annee = Number(c.date.slice(0, 4))
    if (!Number.isInteger(annee)) continue
    const groupe = parAnnee.get(annee)
    if (groupe) groupe.push(c)
    else parAnnee.set(annee, [c])
  }
  const resultat: ExerciceSansFormationProfessionnelle[] = []
  for (const [annee, comptees] of parAnnee) {
    if (estFigee(`${annee}-12-31`, e.frontiere)) continue
    if (comptees.some((c) => !('montant_autres_impots' in c.cotisation))) continue
    if (comptees.some((c) => partAutresImpotsSelon(true, c.cotisation) !== null)) continue
    const echeances = comptees
      .filter((c) => c.refus === null && !c.cotisation.previsionnel && c.cotisation.organisme === 'urssaf' && c.date.slice(5, 7) >= '11')
      .map((c) => ({ cotisation: c.cotisation, date: c.date, montant: c.montant }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.cotisation.id.localeCompare(b.cotisation.id))
    if (echeances.length > 0) resultat.push({ annee, echeances })
  }
  return resultat.sort((a, b) => a.annee - b.annee)
}

export const LIBELLE_FORMATION_PROFESSIONNELLE_NON_SAISIE =
  'exercice[s] dont aucune échéance de l’Urssaf ne porte la part « autres impôts » — la contribution à la formation professionnelle, '
  + 'appelée en novembre, reste probablement en BK'

/** Le détail du point : chaque exercice et ses échéances de novembre et de décembre, puis le geste et ce qui peut l'excuser. */
export function detailDeLaFormationProfessionnelleNonSaisie(exercices: readonly ExerciceSansFormationProfessionnelle[]): string | undefined {
  if (exercices.length === 0) return undefined
  const lignes = exercices.map((x) => `${x.annee} : ${x.echeances.map((c) => `échéance de l’Urssaf du ${formatDate(c.date)} (${formatMoney(c.montant)})`).join(', ')}`)
  return `${lignes.join(' ; ')}. Dans Cotisations, saisissez sur l’échéance qui l’appelle la part que l’avis de l’Urssaf attribue `
    + 'à la contribution à la formation professionnelle (et à la CURPS d’un praticien conventionné) : elle passe en BS, BK baisse '
    + 'd’autant. Rien à faire si elle a été payée à part et classée en autres impôts, ou si elle n’a pas été appelée cette année-là.'
}
