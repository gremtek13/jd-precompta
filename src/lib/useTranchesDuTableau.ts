import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

// LE RENDU PAR TRANCHES D'UN LONG TABLEAU (28/11/2026, outils/captures/charge.mjs). Sur une année réelle — 1 500 pièces,
// 3 000 mouvements —, un tableau rendu en entier pesait près de 29 000 nœuds, et chaque geste qui touche l'écran (une frappe,
// un tri, une case cochée, la fiche ouverte qui marque sa ligne) refaisait ces 1 500 lignes : plusieurs secondes, CPU ralenti
// ×4. Seules les PREMIÈRES lignes de la liste affichée se rendent, la suite arrive par tranches quand le bas du tableau
// approche (ou d'un clic, sans `IntersectionObserver`), et tout se rend avant une impression.
//
// Ce que la tranche NE change PAS, et ne doit jamais changer : elle ne coupe que le RENDU. La liste filtrée et triée reste
// entière chez l'écran — la sélection, « Tout sélectionner », le compteur de la recherche, un total, un export, un lot et
// « précédent / suivant » la lisent, jamais `visibles`. La ligne retenue (la fiche ouverte) est toujours rendue, même au-delà
// de la tranche : « suivant » ne mène pas à une ligne absente.

/** Le nombre de lignes d'une tranche. */
export const LIGNES_PAR_TRANCHE = 200

/**
 * Combien de lignes se rendent : la tranche demandée, étendue jusqu'à la ligne retenue (son rang, ou -1), sans dépasser le
 * total. Pur, pour être testé seul.
 */
export function lignesRendues(total: number, demandees: number, rangRetenu: number): number {
  return Math.min(total, Math.max(demandees, rangRetenu + 1))
}

export interface TranchesDuTableau<T> {
  /** Les lignes à RENDRE — jamais à compter, sélectionner ni exporter. */
  visibles: readonly T[]
  /** Les lignes de la liste qui ne sont pas encore rendues. */
  restantes: number
  /** Rend la tranche suivante. */
  afficherLaSuite: () => void
  /** À poser sur un élément sous le tableau : sa venue à l'écran rend la tranche suivante. */
  sentinelle: (element: Element | null) => void
}

/** L'état des tranches d'un tableau, sans la liste : ce qu'un écran pose avant un retour anticipé (la règle des crochets). */
export interface EtatDesTranches {
  demandees: number
  afficherLaSuite: () => void
  sentinelle: (element: Element | null) => void
}

/**
 * Les tranches d'un tableau. `cleRemise` (le dossier) ramène à la première tranche ; `rangRetenu` est le rang, dans
 * `lignes`, de la ligne qui doit rester rendue (la fiche ouverte), ou -1.
 */
export function useTranchesDuTableau<T>(lignes: readonly T[], cleRemise: string | null | undefined, rangRetenu = -1): TranchesDuTableau<T> {
  return tranchesDe(lignes, useEtatDesTranches(cleRemise), rangRetenu)
}

/** Les tranches d'une liste sous un état (`useEtatDesTranches`) ; `rangRetenu` comme dans `useTranchesDuTableau`. */
export function tranchesDe<T>(lignes: readonly T[], etat: EtatDesTranches, rangRetenu = -1): TranchesDuTableau<T> {
  const rendues = lignesRendues(lignes.length, etat.demandees, rangRetenu)
  return {
    visibles: rendues >= lignes.length ? lignes : lignes.slice(0, rendues), restantes: lignes.length - rendues,
    afficherLaSuite: etat.afficherLaSuite, sentinelle: etat.sentinelle,
  }
}

/** L'état des tranches seul, pour un écran qui le pose avant un retour anticipé et découpe sa liste après (`tranchesDe`). */
export function useEtatDesTranches(cleRemise: string | null | undefined): EtatDesTranches {
  const [retenu, setRetenu] = useState<{ cle: string | null | undefined; nombre: number }>({ cle: cleRemise, nombre: LIGNES_PAR_TRANCHE })
  const demandees = retenu.cle === cleRemise ? retenu.nombre : LIGNES_PAR_TRANCHE
  const afficherLaSuite = useCallback(() => {
    setRetenu((r) => ({ cle: cleRemise, nombre: (r.cle === cleRemise ? r.nombre : LIGNES_PAR_TRANCHE) + LIGNES_PAR_TRANCHE }))
  }, [cleRemise])

  // Avant une impression, tout se rend, d'un rendu SYNCHRONE : l'image imprimée se prend juste après l'évènement.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const avantImpression = () => flushSync(() => setRetenu({ cle: cleRemise, nombre: Number.MAX_SAFE_INTEGER }))
    window.addEventListener('beforeprint', avantImpression)
    return () => window.removeEventListener('beforeprint', avantImpression)
  }, [cleRemise])

  // La sentinelle : un observateur par élément posé, retiré quand l'élément part.
  const observateur = useRef<IntersectionObserver | null>(null)
  const sentinelle = useCallback((element: Element | null) => {
    observateur.current?.disconnect()
    observateur.current = null
    if (element === null || typeof IntersectionObserver === 'undefined') return
    const o = new IntersectionObserver((entrees) => {
      if (entrees.some((e) => e.isIntersecting)) afficherLaSuite()
    }, { rootMargin: '600px 0px' })
    o.observe(element)
    observateur.current = o
  }, [afficherLaSuite])

  return { demandees, afficherLaSuite, sentinelle }
}
