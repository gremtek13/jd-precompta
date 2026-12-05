// LES CONDITIONS DE LA DISPENSE DE LA DÉCLARATION N° 1330-CVAE (référentiel des règles, NOT-155 ;
// docs/referentiel/comparaison-8-bnc-complement.txt). La carte de l'annexe 2035-E disait le cadre réservé aux mono-établissements
// et la dispense qu'il ouvre, sous deux conditions seulement (un seul établissement, aucun salarié plus de trois mois hors de
// l'entreprise) ; la notice en pose neuf, cumulatives.
//
// SOURCE, RELUE LE 05/12/2026 : notice 2035-NOT-SD 2026 (cerfa n° 50532#28, impots.gouv.fr,
// formulaires/2035-sd/2026/2035-sd_5385.pdf, sha256 356e1e8d…), annexe 2035-E, « Mesures de simplifications » : « Certaines
// entreprises sont dispensées du dépôt de la déclaration n° 1330-CVAE-SD sous les conditions cumulatives suivantes », puis les
// neuf tirets que CONDITIONS_DE_LA_DISPENSE reprend dans leur ordre, sans en retrancher.
//
// CE QUE LE MODULE FAIT : il DIT la liste, l'année où l'annexe est due. L'application ne tient ni les établissements, ni les
// salariés, ni la durée des exercices, ni les fusions : rien n'est vérifié, rien n'est refusé.

/** Les neuf conditions cumulatives, dans l'ordre de la notice. */
export const CONDITIONS_DE_LA_DISPENSE: readonly string[] = [
  'aucun exercice de plus de douze mois en dehors de l’année de création',
  'le cadre « Valeur ajoutée » de la déclaration de résultats dûment rempli',
  'un seul établissement au sens de la CFE',
  'aucun salarié exerçant son activité plus de trois mois sur un lieu hors de l’entreprise',
  'pas plusieurs activités relevant de déclarations de résultat de natures différentes',
  'pas une société civile de moyens',
  'pas plusieurs exercices clos au cours de la période de référence de la CVAE',
  'aucune fusion au cours de cette période',
  'pas une entreprise qui, sans salarié ni établissement en France, y loue ou y vend des immeubles',
]

/** La phrase de la carte de l'annexe 2035-E. */
export function phraseDesConditionsDeLaDispense(): string {
  return `La dispense de la déclaration 1330-CVAE suppose, toutes ensemble, ces conditions : ${CONDITIONS_DE_LA_DISPENSE.join(' ; ')} `
    + '(notice 2035, « Mesures de simplifications »). L’application ne vérifie aucune d’elles.'
}
