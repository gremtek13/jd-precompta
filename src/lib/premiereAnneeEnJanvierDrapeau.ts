// LE DRAPEAU DE PREMIERE-ANNEE-JANV-Q1 (B), la réponse recommandée au cabinet le 24/12/2026, tranchée (B) le 25/12/2026 : en
// JANVIER seulement, au jour de Paris, « Nouveau dossier » propose l'année PRÉCÉDENTE comme première année tenue — un dossier ouvert ce mois-là l'est le plus souvent pour
// l'exercice qui vient de finir, dont la 2035 reste à faire (le parcours du cabinet rejoué les 05 et 20/01/2027) ; hors janvier,
// l'année en cours, comme CABNEUF-Q4 l'a tranché le 19/12/2026. La règle : `premiereAnneeProposeeLe` (lib/premiereAnneeTenue.ts).
// Une feuille : aucun import.

/** LEVÉ le 25/12/2026 : l'année proposée suit le jour de Paris tant que la saisie n'a pas changé (`useJourDeParis`). Baissé,
 *  « Nouveau dossier » proposait l'année en cours, lue à l'ouverture de la fenêtre ; DossiersList.test.tsx joue les deux états. */
export const PREMIERE_ANNEE_PRECEDENTE_EN_JANVIER_PREVUE: boolean = true
