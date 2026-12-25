// SIM-COUV-Q1 (A), PRÉPARÉE LE 24/12/2026, TRANCHÉE (A) PAR LE CABINET LE 25/12/2026 (lib/projectionAttendLeReleve.ts). Levé,
// « Ma simulation » et la projection de l'onglet Estimation se TAISENT tant qu'un mois écoulé de l'année n'est pas couvert par un relevé contrôlé (la règle de « Mon
// année », `moisRecusDuReleve`), et disent le dernier mois couvert ; baissé, les deux écrans d'hier, à l'octet, sans aucune
// requête de plus. Une feuille : aucun import (les tests la forcent par `vi.mock`).

/** Levé le 25/12/2026 (SIM-COUV-Q1 (A)) ; baissé, les deux écrans d'hier, que leurs tests jouent encore par `vi.mock`. */
export const PROJECTION_ATTEND_LE_RELEVE_PREVUE: boolean = true
