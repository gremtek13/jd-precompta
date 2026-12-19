// LE DRAPEAU DE L'ONGLET « INVENTAIRE », À PART DE lib/inventaire.ts (19/12/2026). Les onglets d'un dossier
// (lib/ongletsDossier.ts, que la coque lit) le lisent au démarrage : l'importer de lib/inventaire.ts tirait dans le morceau
// d'entrée tout ce module et ce qu'il importe. lib/inventaire.ts le réexporte sous le même nom : ses appelants, et les tests
// qui le forcent par `vi.mock` de ce module, restent valables ; seuls les fichiers du démarrage l'importent d'ici
// (coqueSansModuleLourd.test.ts). Une feuille : aucun import.

/** L'ONGLET « INVENTAIRE » EST-IL OFFERT (ligne 35, INV5 ; src/pages/dossier/InventaireTab.tsx) ? Baissé, aucun onglet ne se monte
 *  ni ne paraît dans les deux navigations, et rien ne se lit : la liste des écrans est celle d'hier, au caractère près. Il ne se
 *  lève qu'avec `INVENTAIRE_PREVU` (l'onglet lit les trois tables et n'appelle que les fonctions des trois migrations) et la
 *  barrière de la mise en production (INV8) : levé seul, chaque lecture échouerait faute de table (`inventaireDeLEcranLecture.test.ts`
 *  garde l'implication). */
export const INVENTAIRE_EXPORTE: boolean = false
