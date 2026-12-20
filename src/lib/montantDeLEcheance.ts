// LE MONTANT D'UNE ÉCHÉANCE DE COTISATION, À PART DE lib/cotisationRapprochee.ts (19/12/2026). L'accueil du client
// (pages/ClientHome.tsx) le lit par son échéancier (lib/echeancierClient.ts) : l'importer de lib/cotisationRapprochee.ts tirait
// dans ce premier écran tout ce module et ce qu'il importe. lib/cotisationRapprochee.ts le réexporte sous le même nom : ses
// appelants, et les tests qui le forcent par `vi.mock` de ce module, restent valables (accueilSansModuleLourd.test.ts). Une
// feuille : aucun import.

import type { CotisationDeclaree } from './types'

/** Le montant d'une échéance : le versement saisi, sinon l'appel. Son SIGNE dit ce qu'elle est. */
export function montantDeLEcheance(c: Pick<CotisationDeclaree, 'montant_verse' | 'montant_appele'>): number {
  return c.montant_verse ?? c.montant_appele
}
