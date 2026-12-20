// LES DEUX SEUILS DE L'ANNEXE 2035-E, À PART DE lib/declaration2035E.ts (19/12/2026). L'accueil du client (pages/ClientHome.tsx)
// les lit par son échéancier (lib/echeancierClient.ts, lib/echeancesFiscales.ts) : l'importer de lib/declaration2035E.ts tirait
// dans ce premier écran tout ce module et ce qu'il importe. lib/declaration2035E.ts le réexporte sous le même nom : ses
// appelants, et les tests qui le forcent par `vi.mock` de ce module, restent valables (accueilSansModuleLourd.test.ts). Une
// feuille : aucun import.

// « Les informations de l'annexe n° 2035-E-SD doivent être remplies lorsque le chiffre d'affaires réalisé par l'entreprise
// au cours de la période de référence [...] est supérieur à 152 500 € hors taxes » [N, p. 11] — le seuil d'assujettissement
// à la CVAE (CGI, art. 1586 ter). Strictement supérieur : à 152 500 € pile, l'annexe n'est pas due.
export const SEUIL_ANNEXE_2035E = 152_500

// En dessous, le taux de la CVAE est nul : l'entreprise est « assujettie non redevable », elle déclare et ne paie rien
// (BOI-CVAE-LIQ-10 § 60, barème 2025 à 2029 ; brochure Impôts locaux 2026, aide-mémoire CVAE). À 500 000 € pile, la
// formule du barème rend encore zéro.
export const SEUIL_CVAE_A_PAYER = 500_000
