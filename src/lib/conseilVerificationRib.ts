// LE CONSEIL QUE DIT TOUTE CONFIRMATION D'UN RIB, À PART DE lib/parametresFacturationVue.ts (19/12/2026). L'accueil du client
// (pages/ClientHome.tsx) le lit par l'avis d'un changement de RIB (lib/changementDeRib.ts) : l'importer de
// lib/parametresFacturationVue.ts tirait dans ce premier écran tout ce module et ce qu'il importe.
// lib/parametresFacturationVue.ts le réexporte sous le même nom : ses appelants, et les tests qui le forcent par `vi.mock` de ce
// module, restent valables (accueilSansModuleLourd.test.ts). Une feuille : aucun import.

// Le conseil que dit toute confirmation d'un RIB proposé, par « Confirmer le RIB » comme par un enregistrement qui en garde
// l'IBAN (`ceQueDeviendraLeRib`) : une seule phrase, pour qu'aucun des deux chemins ne le taise.
export const CONSEIL_VERIFICATION_RIB = 'Avant de le confirmer, vérifiez-le auprès du client par un autre moyen que '
  + 'l’application — à un numéro de téléphone que vous connaissez déjà, par exemple : un accès « Ventes » peut être un '
  + 'compte volé, et un faux RIB détourne les paiements de tous ses clients.'
