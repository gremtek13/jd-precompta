// LE DRAPEAU DE « MA TRÉSORERIE » ET QUI LA VOIT, À PART DE lib/tresorerieClient.ts (19/12/2026). La coque (App.tsx,
// Layout.tsx) les lit au démarrage : l'importer de lib/tresorerieClient.ts tirait dans le morceau d'entrée tout ce module et ce
// qu'il importe. lib/tresorerieClient.ts les réexporte sous les mêmes noms : ses appelants, et les tests qui les forcent par
// `vi.mock` de ce module, restent valables ; seuls les fichiers du démarrage les importent d'ici
// (coqueSansModuleLourd.test.ts). Une feuille : aucun import.

/**
 * La page « Ma trésorerie » (sa route, App.tsx ; son entrée, Layout.tsx) : LEVÉ le 15/11/2026 sur C8-Q1 (A) « l'ouvrir
 * maintenant », après sa vérification au banc (outils/captures/, la passe `client-banque`). Aucune migration ne l'attendait.
 * Son état d'avant reste éprouvé tant que le drapeau existe (espaceClientTresorerie.test.tsx joue les deux par un accesseur).
 */
export const TRESORERIE_A_90_JOURS_OFFERTE: boolean = true

/** La page s'offre-t-elle ? Avec son drapeau, et quand « Ma banque » s'offre sur la société affichée (`maBanqueOuverte`). */
export function maTresorerieOuverte(offerte: boolean, maBanque: boolean): boolean {
  return offerte && maBanque
}
