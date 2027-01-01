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

// LE LIEN DES PIÈCES PORTE SA DEMANDE (nl-15#1, relecture du 01/01/2027). « N pièces à valider » compte les pièces à valider du
// dossier sur TOUTES les années, et celles sans date ; Justificatifs s'ouvrait sur l'exercice par défaut (l'exercice encore réclamé,
// 2026 en janvier 2027), où les reçus de janvier et la pièce dont la lecture a raté ne paraissaient pas — la ligne ne menait pas là
// où sa phrase se règle. Le lien porte donc un état de navigation, que la page du dossier garde avec son dossier et que Justificatifs
// prend une fois : le filtre « À valider » sur tous les exercices — ce que le clic du cabinet demande, comme le bouton d'un point de
// la Vue d'ensemble règle l'exercice. Les autres lignes n'en portent aucun.

/** L'état de navigation de la demande des pièces à valider. */
export interface EtatDesPiecesAValider { piecesAValider: true }

/** L'état que porte le lien d'une ligne des priorités : la demande des pièces à valider quand il mène à Justificatifs, sinon aucun. */
export function etatDuLienDeLaPriorite(r: RaisonsDUnePriorite): EtatDesPiecesAValider | undefined {
  return ongletDeLaPriorite(r) === 'pieces' ? { piecesAValider: true } : undefined
}

/** L'état de navigation porte-t-il cette demande ? Tout autre état (une autre arrivée, aucun) : non. */
export function piecesAValiderDemandees(etat: unknown): boolean {
  return typeof etat === 'object' && etat !== null && (etat as { piecesAValider?: unknown }).piecesAValider === true
}

/** La demande gardée par la page du dossier, avec son dossier : un onglet d'un autre dossier ne la prend jamais. */
export interface DemandeDesPiecesAValider { readonly dossierId: string }
