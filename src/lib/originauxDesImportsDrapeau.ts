// LE DRAPEAU DES ORIGINAUX DES FACTURES REPRISES (A8d2a) : une feuille sans import, que lib/bornesStockage.ts réexporte sous le
// même nom (le récit du drapeau y reste). La copie des fichiers du tableau de bord (lib/copieDesFichiersLecture.ts) le lit ici,
// sans tirer les bornes des seaux (tableauDeBordSansModuleLourd.test.ts).

/** La migration `originaux_des_imports` est-elle en base ? Oui depuis le 11/11/2026 (A8d2a, version 20261111131855). */
export const ORIGINAUX_DES_IMPORTS_PREVUS: boolean = true
