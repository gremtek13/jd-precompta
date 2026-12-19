// QUI VOIT « MA BANQUE », À PART DE lib/banqueClient.ts (19/12/2026). La coque (App.tsx, Layout.tsx) le lit au démarrage :
// l'importer de lib/banqueClient.ts tirait dans le morceau d'entrée tout ce module et ce qu'il importe. lib/banqueClient.ts le
// réexporte sous le même nom : ses appelants, et les tests qui le forcent par `vi.mock` de ce module, restent valables ; seuls
// les fichiers du démarrage l'importent d'ici (coqueSansModuleLourd.test.ts). Une feuille : aucun import.

/**
 * « Ma banque » s'offre-t-il au client (sa route, App.tsx ; son entrée, Layout.tsx ; sa tuile, ClientHome.tsx) ? Avec la
 * case « Banque » sur la société AFFICHÉE, et seulement une fois la banque du client en base (`COUVERTURE_EXPORTEE`, la
 * migration `banque_du_client` qui porte aussi ses deux registres) : avant elle, la RLS rendrait les propositions et le fil
 * VIDES sans erreur, et l'écran dirait « sans justificatif » d'un mouvement qui en a un.
 */
export function maBanqueOuverte(banqueExportee: boolean, droitBanque: boolean): boolean {
  return banqueExportee && droitBanque
}
