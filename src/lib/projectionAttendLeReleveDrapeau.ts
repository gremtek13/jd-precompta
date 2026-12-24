// SIM-COUV-Q1 (A), PRÉPARÉE LE 24/12/2026, PAS TRANCHÉE (lib/projectionAttendLeReleve.ts). Levé, « Ma simulation » et la projection
// de l'onglet Estimation se TAISENT tant qu'un mois écoulé de l'année n'est pas couvert par un relevé contrôlé (la règle de « Mon
// année », `moisRecusDuReleve`), et disent le dernier mois couvert ; baissé, les deux écrans d'hier, à l'octet, sans aucune
// requête de plus. Une feuille : aucun import (les tests la forcent par `vi.mock`).

/** Baissé jusqu'à la réponse du cabinet à SIM-COUV-Q1. */
export const PROJECTION_ATTEND_LE_RELEVE_PREVUE = false
