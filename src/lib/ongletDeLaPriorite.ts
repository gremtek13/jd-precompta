import type { DossierTab } from './ongletsDossier'

// Un module PUR : la cible d'une ligne des priorités du tableau de bord du cabinet (pages/DossiersList.tsx).

// Les raisons qu'une ligne des priorités affiche, chacune sous sa source lue en entier — les mêmes conditions que ses badges.
export interface RaisonsDUnePriorite { pieces: boolean; relevesManquants: boolean; relevesPrecedents: boolean; cotisations: boolean }

/**
 * OÙ MÈNE UNE LIGNE DES PRIORITÉS (la relecture du tableau de bord, 12/12/2026) : là où sa phrase se règle. Toute ligne menait à la
 * Vue d'ensemble, « 3 pièces à valider » comprise. Une seule raison : les pièces à valider dans Justificatifs, les cotisations
 * absentes dans Cotisations (où l'échéancier se saisit) ; des relevés manquants à la Vue d'ensemble, dont « Documents attendus »
 * nomme les mois et l'exercice — Banque s'ouvrirait sur l'exercice de l'en-tête, sans dire lesquels manquent. Plusieurs raisons :
 * la Vue d'ensemble, qui les dit toutes (une ligne est UN lien, sur téléphone sa seule zone tactile).
 */
export function ongletDeLaPriorite(r: RaisonsDUnePriorite): DossierTab {
  const raisons = [r.pieces, r.relevesManquants || r.relevesPrecedents, r.cotisations].filter(Boolean).length
  if (raisons !== 1) return 'checklist'
  if (r.pieces) return 'pieces'
  if (r.cotisations) return 'cotisations'
  return 'checklist'
}
