// UNE FACTURE DE PLUSIEURS PAGES, UN SEUL FICHIER (DEPOT-PAGES-Q1, décision du cabinet du 19/12/2026). Chaque fichier envoyé devient
// une pièce (lib/depot.ts) : trois photos d'une facture de trois pages en faisaient trois pièces, que le cabinet devait rapprocher ou
// retirer. Rien ne les réunit après coup ; la consigne se dit donc AVANT, en une ligne permanente, aux deux endroits d'où le client
// envoie : sous la zone de dépôt de « Mes pièces » (ClientUpload.tsx) et sous le bouton « Prendre une photo » de l'accueil
// (ClientHome.tsx), qui ne prend qu'une page. La forme de lib/consigneDuBordereau.ts : les mots écrits une fois, ici.
//
// Elle nomme la numérisation du téléphone, sans marque ni application : la plupart des téléphones savent numériser plusieurs pages
// en un PDF, et l'application n'en promet rien de plus — elle reçoit le PDF comme tout autre fichier. Aux mots du client (le
// tutoiement, NEUF4-Q1 (A)).
//
// Un module PUR : ni base, ni horloge.

/** Le cœur de la consigne, écrit une fois et repris aux deux endroits (en minuscule : il suit un deux-points). */
export const UNE_FACTURE_EN_UN_SEUL_PDF =
  'une facture de plusieurs pages s’envoie en un seul fichier PDF (numérise-la avec ton téléphone)'

/** La ligne de « Mes pièces », sous ce que la zone de dépôt accepte. */
export const LIGNE_DES_PAGES_DANS_MES_PIECES = `Chaque fichier devient une pièce : ${UNE_FACTURE_EN_UN_SEUL_PDF}, pas une photo par page.`

/** La ligne de l'accueil, sous le bouton « Prendre une photo » : la photo ne prend qu'une page, le PDF se dépose dans « Mes pièces ». */
export const LIGNE_DES_PAGES_SOUS_LA_PHOTO = `La photo ne prend qu’une page : ${UNE_FACTURE_EN_UN_SEUL_PDF}, à déposer dans « Mes pièces ».`

/**
 * Ce que la zone de dépôt de « Mes pièces » accepte, accordé à la consigne : plusieurs PIÈCES à la fois — jamais « plusieurs fichiers »,
 * qu'on lisait aussi comme les pages d'une même facture —, chacune en un fichier. `poidsMax` : le plafond d'un fichier, déjà écrit
 * (`poids(TAILLE_MAX_PIECE)`). Un relevé bancaire aussi en OFX ou en QIF (PRAT-OFX-Q1 (A), lib/releveOfxQifDuPraticien.ts).
 */
export function ceQueLaZoneAccepte(poidsMax: string): string {
  return `Factures, reçus, notes de frais, relevés bancaires (CSV, OFX ou QIF), appels de cotisation — plusieurs pièces à la fois, un fichier par pièce, ${poidsMax} au plus chacun.`
}
