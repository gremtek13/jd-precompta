// LE DRAPEAU DU TIERS TU D'UNE PIÈCE « AUTRE » DANS UN DOSSIER DE SANTÉ (PATIENT-FEC-Q1, préparé le 24/12/2026, LEVÉ le
// 25/12/2026 sur la réponse (A) du cabinet). Une feuille : aucun import. Son module : lib/tiersDesPiecesEnSante.ts.

/** LE TIERS D'UNE PIÈCE « AUTRE » D'UN DOSSIER DE SANTÉ SE TAIT-IL DANS SES ÉCRITURES ET AU FEC ? Levé (PATIENT-FEC-Q1 (A),
 *  25/12/2026) : l'écriture d'une pièce « autre » d'un dossier de santé porte « Pièce du JJ/MM/AAAA » et le compte de tiers
 *  « divers ». Les écrans qui composent ou exportent les écritures d'une pièce sont tous branchés sur la règle
 *  (`tiersDesPiecesEnSanteAppelants.test.ts`, qui n'admet plus aucune exception levé). Baissé, `regleDuTiersDesPieces` rendait la
 *  règle d'hier, à l'octet : cet état reste éprouvé par les tests (`vi.mock`) tant que son code existe. */
export const TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU: boolean = true
