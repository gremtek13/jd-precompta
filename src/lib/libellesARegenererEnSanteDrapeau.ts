// LE DRAPEAU DES LIBELLÉS D'AVANT LA RÈGLE DU TIERS EN SANTÉ (PATIENT-FEC-Q2, préparé le 25/12/2026) : une feuille sans import, que
// la Vue d'ensemble et l'onglet Écritures lisent ; la règle vit dans lib/libellesARegenererEnSante.ts. LEVÉ le 27/12/2026 sur la
// réponse (A) du cabinet : une attention de la Vue d'ensemble et la pièce « à régénérer » dans l'onglet Écritures, aucun geste
// automatique. Baissé (l'état d'hier, éprouvé par l'accesseur d'EcrituresTab.test.tsx et `pointDesLibellesSelon`) : aucun point de
// plus, et « Écritures à régénérer » ne liste que les pièces d'hier.
export const LIBELLES_A_REGENERER_EN_SANTE_PREVUS: boolean = true
