// QUI VOIT « MON ANALYSE », À PART DE lib/analyseClient.ts (19/12/2026). La coque (App.tsx, Layout.tsx) le lit au démarrage :
// l'importer de lib/analyseClient.ts tirait dans le morceau d'entrée tout ce module et ce qu'il importe. lib/analyseClient.ts
// le réexporte sous le même nom : ses appelants, et les tests qui le forcent par `vi.mock` de ce module, restent valables ;
// seuls les fichiers du démarrage l'importent d'ici (coqueSansModuleLourd.test.ts). Une feuille : aucun import.

/**
 * « Mon analyse » s'offre-t-elle (sa route, App.tsx ; son entrée, Layout.tsx) ? Quand « Mes ventes » OU « Ma banque »
 * s'offre sur la société affichée — chacune sous la garde de sa propre route (`mesVentesOuvertes`, `maBanqueOuverte`).
 */
export function monAnalyseOuverte(mesVentes: boolean, maBanque: boolean): boolean {
  return mesVentes || maBanque
}
