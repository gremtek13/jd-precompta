// QUI VOIT « MES DOCUMENTS » ET « MES DEMANDES », À PART DE lib/documentsEtDemandesVue.ts (19/12/2026). La coque (App.tsx,
// Layout.tsx) les lit au démarrage : l'importer de lib/documentsEtDemandesVue.ts tirait dans le morceau d'entrée tout ce module
// et ce qu'il importe. lib/documentsEtDemandesVue.ts les réexporte sous les mêmes noms : ses appelants, et les tests qui les
// forcent par `vi.mock` de ce module, restent valables ; seuls les fichiers du démarrage les importent d'ici
// (coqueSansModuleLourd.test.ts). Une feuille : aucun import.

/**
 * « Mes documents » existe-t-il ? Avec la migration (`DOCUMENTS_ET_DEMANDES_PREVUS`) ET la case « Documents » sur la
 * société AFFICHÉE, lue à la connexion ; l'écran la relit à la base. Sans elle, la RLS rendrait les documents VIDES.
 */
export function mesDocumentsOuverts(migrationEnBase: boolean, droitDocuments: boolean): boolean {
  return migrationEnBase && droitDocuments
}

/**
 * « Mes demandes » existe-t-il ? Avec la migration, sans la case « Documents » (MEG2-Q9) ; la case « Dossier », sans laquelle
 * la base ne les lit plus depuis B6c (297), ses appelants la jugent (`dossierEntier`, la portée relue à la base).
 */
export function mesDemandesOuvertes(migrationEnBase: boolean): boolean {
  return migrationEnBase
}
