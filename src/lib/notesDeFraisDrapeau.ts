// LE DRAPEAU DES NOTES DE FRAIS, À PART DE lib/notesDeFrais.ts (19/12/2026). La coque (App.tsx, Layout.tsx) le lit au démarrage
// : l'importer de lib/notesDeFrais.ts tirait dans le morceau d'entrée tout ce module et ce qu'il importe. lib/notesDeFrais.ts
// le réexporte sous le même nom : ses appelants, et les tests qui le forcent par `vi.mock` de ce module, restent valables ;
// seuls les fichiers du démarrage l'importent d'ici (coqueSansModuleLourd.test.ts). Une feuille : aucun import.

/** La migration est-elle en base ? Oui, depuis le 03/12/2026 : le drapeau suit l'export. Baissé, aucun écran ne lisait sa
 *  table ni n'appelait ses fonctions, et sa table restait hors du plan de sauvegarde (sauvegarde.ts, `auPlanDesNotesDeFrais`). */
export const NOTES_DE_FRAIS_PREVUES: boolean = true
