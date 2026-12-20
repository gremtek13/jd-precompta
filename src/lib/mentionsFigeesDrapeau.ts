// LE DRAPEAU DES MENTIONS FIGÉES, À PART DE lib/mentionsFigees.ts (19/12/2026). L'accueil du client (pages/ClientHome.tsx) le lit
// par l'avis d'un changement de RIB (lib/changementDeRib.ts) : l'importer de lib/mentionsFigees.ts tirait dans ce premier écran
// tout ce module et ce qu'il importe. lib/mentionsFigees.ts le réexporte sous le même nom : ses appelants, et les tests qui le
// forcent par `vi.mock` de ce module, restent valables (accueilSansModuleLourd.test.ts). Une feuille : aucun import.

// LA MIGRATION EST EN BASE depuis le 29/10/2026 : `mentions_figees`, collée par le cabinet (version 20261029214359),
// puis `iban_hors_des_parametres`, par l'outil (version 20261029214732). Le drapeau est levé ; l'étape A7b s'y range : le
// formulaire d'une facture et la fenêtre d'un avoir envoient les clés neuves et disent ces refus avant le clic, l'aperçu
// imprime ce que la facture a figé (lib/mentionsFigeesVue.ts). Chaque fonction de ce module se juge sans lui.
export const MENTIONS_FIGEES_EXPORTEES: boolean = true
