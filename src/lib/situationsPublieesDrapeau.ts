// LE DRAPEAU DES SITUATIONS PUBLIÉES ET QUI VOIT « MES COMPTES », À PART DE lib/situationsPubliees.ts (19/12/2026). La coque
// (App.tsx, Layout.tsx, AuthContext.tsx) les lit au démarrage : l'importer de lib/situationsPubliees.ts tirait dans le morceau
// d'entrée tout ce module et ce qu'il importe. lib/situationsPubliees.ts les réexporte sous les mêmes noms : ses appelants, et
// les tests qui les forcent par `vi.mock` de ce module, restent valables ; seuls les fichiers du démarrage les importent d'ici
// (coqueSansModuleLourd.test.ts). Une feuille : aucun import.

// LE DRAPEAU : levé le 07/11/2026, la migration dans l'export sous la version 20261107164102 (C4A-Q1, C4B-Q1 ;
// situationsPubliees.test.ts le lie au fichier) : la table entre au plan de sauvegarde (lib/sauvegarde.ts,
// `auPlanAujourdHui`), et les écrans de C4b s'ouvrent — « Publier au client », « Mes comptes », la case « Comptes ».
// Baissé — l'état d'avant, que leurs tests jouent encore (`vi.mock`, `vi.doMock`, `…Selon(false)`) —, rien de cela.
export const SITUATIONS_PUBLIEES_EXPORTEES = true

/** « Mes comptes » existe si la migration est en base et si la société AFFICHÉE porte la case « Comptes ». */
export function mesComptesOuverts(situationsPublieesExportees: boolean, droitComptes: boolean): boolean {
  return situationsPublieesExportees && droitComptes
}
