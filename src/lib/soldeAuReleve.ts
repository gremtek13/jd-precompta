// LE SOLDE, LU AU RELEVÉ, À PART DE lib/banqueClient.ts (19/12/2026). L'accueil du client (pages/ClientHome.tsx) le lit par la
// carte du solde (lib/soldeDeLAccueil.ts, lib/banqueClientParCompte.ts) : l'importer de lib/banqueClient.ts tirait dans ce
// premier écran tout ce module et ce qu'il importe. lib/banqueClient.ts le réexporte sous le même nom : ses appelants, et les
// tests qui le forcent par `vi.mock` de ce module, restent valables (accueilSansModuleLourd.test.ts). Une feuille : aucun import.

import type { LectureComplete } from './lectureComplete'
import type { ControleReleveBancaire } from './types'

// L'ordre d'écriture : l'instant, puis l'identifiant pour départager deux lignes du même instant.
export function chronologique<T extends { created_at: string; id: string }>(a: T, b: T): number {
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? -1 : 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

export type SoldeLu =
  | { etat: 'muet'; motif: string }
  | { etat: 'aucun_releve' }
  | { etat: 'aucun_solde_sur'; releves: number }
  | { etat: 'lu'; solde: number; au: string }

/**
 * Le solde final du relevé le plus récent dont le contrôle de solde est COHÉRENT et la période datée (la fin de période
 * la plus tardive ; à égalité, le contrôle enregistré le dernier). Un relevé incohérent ou sans date ne donne pas de solde :
 * on ne date pas un solde qu'on ne sait pas dater, et on ne montre pas un solde que le relevé lui-même contredit.
 */
export function soldeAuReleve(controles: LectureComplete<Pick<ControleReleveBancaire,
  'id' | 'solde_final' | 'coherent' | 'periode_fin' | 'created_at'>>): SoldeLu {
  if (!controles.complete) return { etat: 'muet', motif: controles.motif ?? 'les relevés contrôlés n’ont pas été lus en entier' }
  if (controles.lignes.length === 0) return { etat: 'aucun_releve' }
  let retenu: (typeof controles.lignes)[number] | null = null
  for (const c of controles.lignes) {
    if (!c.coherent || !c.periode_fin) continue
    if (retenu === null || c.periode_fin > (retenu.periode_fin as string)
      || (c.periode_fin === retenu.periode_fin && chronologique(c, retenu) > 0)) retenu = c
  }
  if (retenu === null) return { etat: 'aucun_solde_sur', releves: controles.lignes.length }
  return { etat: 'lu', solde: retenu.solde_final, au: retenu.periode_fin as string }
}
