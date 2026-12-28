// SIM-COUV-Q1 (A), PRÉPARÉE LE 24/12/2026, TRANCHÉE (A) PAR LE CABINET LE 25/12/2026 (lib/projectionAttendLeReleve.ts). Levé,
// « Ma simulation » et la projection de l'onglet Estimation se TAISENT tant qu'un mois écoulé de l'année n'est pas couvert par un relevé contrôlé (la règle de « Mon
// année », `moisRecusDuReleve`), et disent le dernier mois couvert ; baissé, les deux écrans d'hier, à l'octet, sans aucune
// requête de plus. Une feuille : aucun import (les tests la forcent par `vi.mock`).

/** Levé le 25/12/2026 (SIM-COUV-Q1 (A)) ; baissé, les deux écrans d'hier, que leurs tests jouent encore par `vi.mock`. */
export const PROJECTION_ATTEND_LE_RELEVE_PREVUE: boolean = true

// SIM-COUV-Q2, PRÉPARÉE LE 25/12/2026, TRANCHÉE (A) PAR LE CABINET LE 27/12/2026 (lib/projectionAttendLeReleve.ts,
// `attenteDeLaProjection`). Le défaut : le premier jour contrôlé était celui du DOSSIER, si bien qu'un second compte qui a des
// mouvements mais aucun relevé contrôlé faisait taire la projection toute l'année (« Aucun mois n'est encore couvert »), faux pour
// le compte principal. Levé, chaque compte n'est attendu qu'à partir de SON premier relevé contrôlé ; un compte qui n'en a aucun
// n'est pas attendu, et l'écran le nomme. Baissé, la règle du dossier d'hier, à l'octet.

/** Levé le 27/12/2026 (SIM-COUV-Q2 (A)) : la règle compte par compte ; baissé, la règle du dossier d'hier, que les tests des deux
 *  écrans et projectionAttendParCompte.test.ts jouent encore par `vi.mock`. */
export const PROJECTION_ATTEND_PAR_COMPTE_PREVUE: boolean = true
