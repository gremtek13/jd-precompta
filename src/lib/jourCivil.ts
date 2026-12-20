// UNE DATE CIVILE QUI EXISTE AU CALENDRIER, À PART DE lib/adressesReception.ts (19/12/2026). L'accueil du client
// (pages/ClientHome.tsx) la lit par l'avis d'un changement de RIB (lib/changementDeRib.ts) : l'importer de
// lib/adressesReception.ts tirait dans ce premier écran tout ce module et ce qu'il importe. lib/adressesReception.ts le réexporte
// sous le même nom : ses appelants, et les tests qui le forcent par `vi.mock` de ce module, restent valables
// (accueilSansModuleLourd.test.ts). Une feuille : aucun import.

const JOUR_CIVIL = /^(\d{4})-(\d{2})-(\d{2})$/

/** Une date civile AAAA-MM-JJ qui existe au calendrier (ni un 31 juin, ni un mois 13). */
export function estUnJourCivil(valeur: string): boolean {
  const m = JOUR_CIVIL.exec(valeur)
  if (!m) return false
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3])
}
