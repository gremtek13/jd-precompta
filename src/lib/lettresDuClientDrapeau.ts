// LE DRAPEAU DES LETTRES DU CLIENT ET QUI LES VOIT, À PART DE lib/lettresDuClient.ts (19/12/2026). La coque (App.tsx,
// Layout.tsx) les lit au démarrage : l'importer de lib/lettresDuClient.ts tirait dans le morceau d'entrée tout ce module et ce
// qu'il importe. lib/lettresDuClient.ts les réexporte sous les mêmes noms : ses appelants, et les tests qui les forcent par
// `vi.mock` de ce module, restent valables ; seuls les fichiers du démarrage les importent d'ici
// (coqueSansModuleLourd.test.ts). Une feuille : aucun import.

/**
 * La migration `lettres_du_client` (LM6) : en production depuis le 03/12/2026, après LM1, B1 (la case « Documents ») et
 * LM4. Baissé, aucun écran ne s'offrait ni ne lisait. Levé après celui des documents (B2, `DOCUMENTS_ET_DEMANDES_PREVUS`) :
 * la case « Documents » dit les lettres à la suite des documents, jamais seule (droitsAcces.test.ts tient cet ordre).
 * Un objet, pour que les tests jouent ses deux états sans recharger le module.
 */
export const DRAPEAU_DES_LETTRES_DU_CLIENT = { prevues: true }

export function lettresDuClientPrevues(): boolean {
  return DRAPEAU_DES_LETTRES_DU_CLIENT.prevues
}

/** « Mes lettres de mission » s'offre avec sa migration et la case « Documents » sur la société AFFICHÉE. */
export function lettresDuClientOuvertes(migrationEnBase: boolean, droitDocuments: boolean): boolean {
  return migrationEnBase && droitDocuments
}
