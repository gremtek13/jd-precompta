// QUI VOIT « MES ACHATS », À PART DE lib/achatsClientVue.ts (19/12/2026). La coque (App.tsx, Layout.tsx) le lit au démarrage :
// l'importer de lib/achatsClientVue.ts tirait dans le morceau d'entrée tout ce module et ce qu'il importe.
// lib/achatsClientVue.ts le réexporte sous le même nom : ses appelants, et les tests qui le forcent par `vi.mock` de ce module,
// restent valables ; seuls les fichiers du démarrage l'importent d'ici (coqueSansModuleLourd.test.ts). Une feuille : aucun
// import.

/** « Mes achats » existe-t-il ? Avec la migration, et la case « Achats » de la société affichée (relue ensuite à la base). */
export function mesAchatsOuverts(migrationEnBase: boolean, droitAchats: boolean): boolean {
  return migrationEnBase && droitAchats
}
