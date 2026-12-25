// OFXJOUR-Q1 (B), PRÉPARÉE LE 24/12/2026, TRANCHÉE (B) LE 25/12/2026 (lib/jourLaisseOuvertDeLOfx.ts). Levé, l'aperçu de
// l'import d'un OFX (onglet Banque) dit le jour que le contrôle laisse ouvert, puis, au fichier suivant, le jour qu'aucun relevé contrôlé ne
// couvre — deux attentions, jamais un refus ; baissé, l'aperçu d'hier, à l'octet. La règle d'import ne change pas. Une feuille :
// aucun import (les tests la forcent par `vi.mock`).

/** Levé le 25/12/2026 (OFXJOUR-Q1 (B)) ; baissé, l'aperçu d'hier, que BanqueTab.test.tsx joue encore par `vi.mock`. */
export const JOUR_LAISSE_OUVERT_DIT_PREVU: boolean = true
