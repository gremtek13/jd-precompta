// LE DRAPEAU DU PACK SANS NOM DE PATIENT (PATIENT-PACK-Q1, préparé le 24/12/2026, LEVÉ le 25/12/2026 sur la réponse (A) du
// cabinet). Une feuille : aucun import. Son module : lib/tiersDuPack.ts, branché dans lib/packGenerator.ts.

/** LE PACK TAIT-IL LE TIERS D'UNE PIÈCE DE VENTE, ET CELUI D'UNE PIÈCE « AUTRE » D'UN DOSSIER DE SANTÉ ? Levé (PATIENT-PACK-Q1 (A),
 *  25/12/2026) : le tiers que le FEC tait devient « Recette » ou « Pièce » dans les noms et les feuilles, le nom déposé remplacé
 *  par le nom bâti. Baissé, le pack ne lisait rien de plus et s'écrivait à l'octet comme hier : cet état reste éprouvé par
 *  packGenerator.test.ts tant que son code existe. */
export const PACK_SANS_NOM_DE_PATIENT_PREVU: boolean = true
