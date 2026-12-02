import { useEffect } from 'react'

// PRÉVENIR AVANT DE QUITTER LA PAGE (PRAT-Q3 (A), 02/12/2026, sur la recommandation, en autonomie) : tant qu'une saisie est tapée
// et pas encore partie, fermer l'onglet, recharger ou suivre un lien hors de l'application fait demander confirmation au navigateur
// (`beforeunload`). Le navigateur écrit seul sa phrase — aucune ne se choisit — et rien n'est stocké : la saisie n'est gardée nulle
// part, la mise en garde est tout ce qu'on lui doit. Une navigation DANS l'application (HashRouter) n'émet pas cet événement : elle
// n'est pas couverte, comme la garde du panneau de droite (CLAUDE.md, « Le panneau de droite »).
export function prevenirAvantDeQuitter(evenement: BeforeUnloadEvent): void {
  evenement.preventDefault()
  // Les navigateurs d'avant la norme ne demandent que si `returnValue` est posé ; sa valeur n'est plus affichée.
  evenement.returnValue = ''
}

export function useAvantDeQuitter(actif: boolean): void {
  useEffect(() => {
    if (!actif) return
    window.addEventListener('beforeunload', prevenirAvantDeQuitter)
    return () => window.removeEventListener('beforeunload', prevenirAvantDeQuitter)
  }, [actif])
}
