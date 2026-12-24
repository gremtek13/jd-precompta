// LE REFUS D'UN DOCUMENT QUI PORTE UN NUMÉRO DE SÉCURITÉ SOCIALE (PATIENT-DOC-Q1 (A), préparé le 24/12/2026), son DRAPEAU, à part
// de ses phrases (lib/refusDesNumerosDeSecuriteSociale.ts) : une feuille, sans import, que chaque écran lit à l'appel — jamais
// recopiée dans une constante d'un autre module au chargement —, de sorte qu'un test en joue les deux états par un accesseur
// (`vi.mock` de ce module).
//
// LE JUMEAU DE `REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE` D'EXTRACT-PIECE, que edgeNumerosDeSecuriteSociale.test.ts veut égale à lui
// (levée : une lecture qui porte un numéro à clé juste se refuse en 422 `numero_de_securite_sociale`, après Textract et avant le
// modèle, sans rien rendre) : les écrans ne disent le refus que quand il a lieu. Et `NUMEROS_DE_SECURITE_SOCIALE_ECARTES_A_LA_RECEPTION`
// de receive-email (levée : la pièce jointe ainsi refusée se consigne écartée sous cette raison, que la préparée 71 ajoute à la
// contrainte de `pieces_jointes_ecartees`), que le même test veut levée dès que lui l'est : elle se lève avant, et se rebaisse après.
//
// BAISSÉ, rien ne change : extract-piece lit et cite comme hier, à l'octet, ce que le modèle reçoit et ce qui se garde ; les
// écrans ne disent aucune consigne de plus. Le reconnaître (le code d'un refus, la raison d'un écart) ne dépend pas de lui : sans
// extract-piece levée, ni l'un ni l'autre n'arrive jamais, et un déploiement dans le désordre tombe du côté fermé (rien déposé).
//
// LE JOUR DU OUI, dans cet ordre : la préparée 71 collée ; la constante de receive-email levée, receive-email redéployée ; puis ce
// drapeau et la constante d'extract-piece levés dans un même commit, extract-piece redéployée depuis lui. Le retour, à rebours : ce
// drapeau et extract-piece d'abord, receive-email ensuite, puis le retour de la 71 (qui refuse tant qu'une ligne porte la raison).

/** Levé : un document dont la lecture porte un numéro de sécurité sociale à clé juste se refuse, et les écrans le disent. */
export const REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE: boolean = false
