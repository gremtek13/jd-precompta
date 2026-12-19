// LE DRAPEAU DE « MA CAISSE » ET QUI LA VOIT, À PART DE lib/caisseClient.ts (19/12/2026). La coque (App.tsx, Layout.tsx) les
// lit au démarrage : l'importer de lib/caisseClient.ts tirait dans le morceau d'entrée tout ce module et ce qu'il importe.
// lib/caisseClient.ts les réexporte sous les mêmes noms : ses appelants, et les tests qui les forcent par `vi.mock` de ce
// module, restent valables ; seuls les fichiers du démarrage les importent d'ici (coqueSansModuleLourd.test.ts). Une feuille :
// aucun import.

// LA MIGRATION EST EN BASE (`caisse_du_client`, version 20261102081129, appliquée le 02/11/2026) : la fonction de lecture et la
// branche « client » des fonctions de la caisse existent. Le drapeau dit seulement que la route et l'entrée de « Ma caisse »
// peuvent s'offrir ; baissé, aucun accès « Caisse » ne les verrait (la base refuserait sa lecture).
export const CAISSE_DU_CLIENT_EXPORTEE = true

/**
 * « Ma caisse » s'offre-t-elle au client (sa route, App.tsx ; son entrée, Layout.tsx ; sa tuile, ClientHome.tsx) ? Avec la
 * case « Caisse » sur la société AFFICHÉE (`AuthContext`, `droitsParDossier`), et la migration en base. L'écran relit la case
 * à la base avant tout : une case retirée depuis la connexion ne laisse rien lire.
 */
export function maCaisseOuverte(caisseDuClientExportee: boolean, droitCaisse: boolean): boolean {
  return caisseDuClientExportee && droitCaisse
}
