// LE DRAPEAU DE LA CAISSE, À PART DE lib/caisse.ts (19/12/2026). Les onglets d'un dossier (lib/ongletsDossier.ts, que la coque
// lit) le lisent au démarrage : l'importer de lib/caisse.ts tirait dans le morceau d'entrée tout ce module et ce qu'il importe.
// lib/caisse.ts le réexporte sous le même nom : ses appelants, et les tests qui le forcent par `vi.mock` de ce module, restent
// valables ; seuls les fichiers du démarrage l'importent d'ici (coqueSansModuleLourd.test.ts). Une feuille : aucun import.

// LE DRAPEAU. LES DEUX MIGRATIONS SONT EN BASE depuis le 30/10/2026 : `caisse`, par l'outil (version 20261030073812),
// puis `caisse_retrait_et_versement`, collée par le cabinet (version 20261030123801), toutes deux dans l'export. Le
// drapeau est levé : la table se lit (`caisseLecture.ts`), la sauvegarde la porte (`sauvegarde.ts`), le compte de bilan
// du relevé (`compteDeBilan.ts`) et la reprise (`aNouveaux.ts`) la connaissent, et les moteurs comptent ses recettes.
// Baissé, l'application se conduisait comme avant la caisse : les fonctions `…Selon` gardent cet état, que les tests
// jouent encore.
export const CAISSE_EXPORTEE = true
