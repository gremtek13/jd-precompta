// L'AIDE DE L'OPTAM, QUE L'ESTIMATION DES COTISATIONS NE CALCULE PAS (PAMC-010, comparaison n° 6, rang 05 ; 04/12/2026).
//
// Un médecin de secteur 2 adhérent à l'OPTAM ou à l'OPTAM-CO voit l'Assurance maladie prendre en charge une part de ses
// cotisations sur son activité aux tarifs opposables (référentiel PAMC-010 : urssaf.fr, « Exonérations des praticiens et
// auxiliaires médicaux », publié le 11/04/2024). Ce que la déclaration en demande se lit dans la notice officielle
// n° 52378#04, « 2041 DRI PAMC », campagne des revenus 2025 (impots.gouv.fr), § 5.1 : les rubriques « permettent le calcul de
// la prise en charge par l'Assurance Maladie de certaines de vos cotisations » ; § 5.1.6 et 5.1.7 : les honoraires aux tarifs
// opposables hors forfaits (DSAX/DSBX) et les honoraires totaux hors forfaits (DSAY/DSBY) « concerne[nt] uniquement les
// adhérents à l'OPTAM ».
//
// L'estimation (`voletSocialPamc.ts`, alignée sur le simulateur de l'Urssaf) ne donne aucune prise en charge à un médecin de
// secteur 2, adhérent ou non : l'application ne sait pas s'il adhère, et la règle de l'aide n'est pas relue à sa source
// (la page des taux des praticiens d'urssaf.fr était illisible le 04/12/2026). Rien ne se calcule ici : la phrase dit,
// sous l'estimation d'un médecin de secteur 2 seulement, ce qu'elle ne compte pas. Une case « OPTAM » par exercice et le
// calcul de l'aide demanderaient une migration (comparaison n° 6, rang 05).

import type { ProfessionLiberale } from './types'

export const PHRASE_DE_L_OPTAM =
  'Médecin de secteur 2 adhérent à l’OPTAM ou à l’OPTAM-CO : la part de ses cotisations que l’Assurance maladie prend en '
  + 'charge sur ses honoraires aux tarifs opposables (rubriques DSAX et DSAY de la déclaration sociale) n’est pas estimée ; '
  + 'l’estimation compte ses cotisations entières à sa charge, comme celles d’un médecin de secteur 2 qui n’adhère pas.'

/** La phrase, sous l'estimation d'un médecin de secteur 2 seulement ; nulle pour toute autre profession, ou sans profession. */
export function phraseDeLOptam(profession: ProfessionLiberale | null): string | null {
  return profession === 'medecin_secteur_2' ? PHRASE_DE_L_OPTAM : null
}
