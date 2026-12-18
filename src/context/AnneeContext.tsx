import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import type { ValeurAnnee } from '../components/AnneeTabs'

interface AnneeContextValue {
  annee: ValeurAnnee
  setAnnee: (v: ValeurAnnee) => void
}

const AnneeContext = createContext<AnneeContextValue | null>(null)

// Sélection d'exercice partagée entre les onglets d'un même dossier (Pièces, Banque, Écritures,
// Statistiques, Clôture — voir DossierDetail) : un cabinet qui choisit "2024" en consultant les
// pièces ne devrait pas avoir à le resélectionner en passant à Banque. Portée par DossierDetail,
// remise à zéro à chaque changement de dossier via `key={dossierId}` posé sur ce Provider.
// `defaut` est calculé par DossierDetail une fois les années réellement disponibles connues (jamais
// "toutes" par défaut sur un dossier qui a déjà de l'historique — voir calculerAnneeParDefaut) :
// "toutes" reste un choix explicite, pas l'état initial.
//
// UN DOSSIER NEUF (relecture du 18/12/2026) : monté sans aucune année, il partait de « toutes » — qu'aucun sélecteur n'offrait
// encore — et y restait quand DossierDetail, relisant ses années, en trouvait une (un premier relevé importé, une première pièce
// déposée) : Révision et Bilan demandaient de choisir un exercice que l'en-tête ne montrait pas. Tant que personne n'a choisi,
// une sélection partie de « toutes » suit le défaut que DossierDetail recalcule ; un défaut d'abord numérique ne bouge plus.
export function AnneeProvider({ defaut, children }: { defaut: ValeurAnnee; children: ReactNode }) {
  const [etat, setEtat] = useState<{ annee: ValeurAnnee; choisie: boolean }>({ annee: defaut, choisie: false })
  const annee = !etat.choisie && etat.annee === 'toutes' ? defaut : etat.annee
  const setAnnee = useCallback((v: ValeurAnnee) => setEtat({ annee: v, choisie: true }), [])
  return <AnneeContext.Provider value={{ annee, setAnnee }}>{children}</AnneeContext.Provider>
}

export function useAnnee(): AnneeContextValue {
  const ctx = useContext(AnneeContext)
  if (!ctx) throw new Error("useAnnee() doit être utilisé à l'intérieur d'un <AnneeProvider> (voir DossierDetail).")
  return ctx
}

// La même sélection, ou rien hors d'un <AnneeProvider> : la Vue d'ensemble y mène chaque point à l'exercice où ses éléments se
// voient (lib/pointsDeLaChecklist.ts, `exercice`) ; rendue seule (ses tests, la révision), elle ne choisit rien.
export function useAnneeSiPresente(): AnneeContextValue | null {
  return useContext(AnneeContext)
}
