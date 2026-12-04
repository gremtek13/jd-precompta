import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { ModeComptable } from '../lib/types'

// LE MODE COMPTABLE DU DOSSIER OUVERT, DE SA PAGE À LA BARRE LATÉRALE (LIB-Q4 (A), 04/12/2026). La barre latérale nomme l'écran
// Bilan « Situation de clôture » en trésorerie (lib/ongletsDossier.ts, `libelleSelonLeMode`) ; elle vit dans la coque, au-dessus
// de la page du dossier, et ne lit pas le dossier. La page, elle, le lit déjà (DossierDetail : le modèle comptable, gardé avec
// l'identifiant du dossier) : elle PUBLIE ce mode ici, avec cet identifiant, et la barre ne le reprend que pour le dossier
// qu'elle montre. Rien n'est relu, rien n'est supposé : tant que la page n'a rien publié pour ce dossier, le mode est nul, et la
// barre dit « Bilan », le libellé d'hier.
//
// Deux contextes : la page ne lit que la fonction de publication, stable, et ne se rend pas de nouveau quand le mode change.

interface ModeLu { dossierId: string; mode: ModeComptable }
type Publier = (dossierId: string, mode: ModeComptable | null) => void

const ModeLuContexte = createContext<ModeLu | null>(null)
const PublierContexte = createContext<Publier | null>(null)

export function FournisseurDuModeDuDossier({ children }: { children: ReactNode }) {
  const [lu, setLu] = useState<ModeLu | null>(null)
  // Un mode nul retire celui de CE dossier seulement : la page qui quitte un dossier ne retire pas celui qu'une autre a publié.
  const publier = useCallback<Publier>((dossierId, mode) => {
    setLu((ancien) => {
      if (mode === null) return ancien !== null && ancien.dossierId === dossierId ? null : ancien
      return ancien !== null && ancien.dossierId === dossierId && ancien.mode === mode ? ancien : { dossierId, mode }
    })
  }, [])
  return (
    <PublierContexte.Provider value={publier}>
      <ModeLuContexte.Provider value={lu}>{children}</ModeLuContexte.Provider>
    </PublierContexte.Provider>
  )
}

/** Le mode publié pour `dossierId`, nul s'il ne l'a pas été (ou hors du fournisseur : un écran rendu seul par son test). */
export function useModeDuDossierOuvert(dossierId: string | null): ModeComptable | null {
  const lu = useContext(ModeLuContexte)
  return dossierId !== null && lu !== null && lu.dossierId === dossierId ? lu.mode : null
}

/** La page du dossier publie le mode qu'elle a lu pour `dossierId` (nul tant qu'elle ne l'a pas lu), et le retire en partant.
 *  Hors du fournisseur, rien. */
export function usePublierLeModeDuDossier(dossierId: string | null, mode: ModeComptable | null): void {
  const publier = useContext(PublierContexte)
  useEffect(() => {
    if (publier === null || dossierId === null) return
    publier(dossierId, mode)
    return () => publier(dossierId, null)
  }, [publier, dossierId, mode])
}
