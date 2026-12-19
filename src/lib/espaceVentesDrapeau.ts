// QUI VOIT « MES VENTES », À PART DE lib/espaceVentes.ts (19/12/2026). La coque (App.tsx, Layout.tsx) le lit au démarrage :
// l'importer de lib/espaceVentes.ts tirait dans le morceau d'entrée tout ce module et ce qu'il importe. lib/espaceVentes.ts le
// réexporte sous le même nom : ses appelants, et les tests qui le forcent par `vi.mock` de ce module, restent valables ; seuls
// les fichiers du démarrage l'importent d'ici (coqueSansModuleLourd.test.ts). Une feuille : aucun import.

/**
 * « Mes ventes » s'offre-t-il au client (sa route, App.tsx ; son entrée, Layout.tsx) ? Avec la case « Ventes » sur la société
 * AFFICHÉE, et seulement une fois les ventes du client en base (`VENTES_DU_CLIENT_EXPORTEES`, étape P2) : avant elles, la
 * RLS rendrait ses factures VIDES sans erreur, et l'écran dirait « Aucune facture » d'une société qui en a.
 */
export function mesVentesOuvertes(ventesExportees: boolean, droitVentes: boolean): boolean {
  return ventesExportees && droitVentes
}
