// QUI VOIT « MES NOTES DE FRAIS », À PART DE lib/notesDeFraisVue.ts (19/12/2026). La coque (App.tsx, Layout.tsx) le lit au
// démarrage : l'importer de lib/notesDeFraisVue.ts tirait dans le morceau d'entrée tout ce module et ce qu'il importe.
// lib/notesDeFraisVue.ts le réexporte sous le même nom : ses appelants, et les tests qui le forcent par `vi.mock` de ce module,
// restent valables ; seuls les fichiers du démarrage l'importent d'ici (coqueSansModuleLourd.test.ts). Une feuille : aucun
// import.

/** « Mes notes de frais » existe-t-il ? Avec la migration, et la case « Notes de frais » OU « Achats » de la société affichée
 *  (relues ensuite à la base). B8-Q1, tranchée par le cabinet le 12/11/2026 : le dirigeant qui n'a que « Achats » approuve,
 *  refuse et rembourse les notes de ses salariés (MEG2-Q6 ; la base de B7 le lui permet déjà) ; la SAISIE d'une note reste à
 *  « Notes de frais » (`saisieOuverte`). */
export function mesNotesDeFraisOuvertes(migrationEnBase: boolean, droits: { frais: boolean; achats: boolean }): boolean {
  return migrationEnBase && (droits.frais || droits.achats)
}
