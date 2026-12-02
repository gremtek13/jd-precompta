// Le signal « la liste des dossiers a changé ailleurs » (création depuis le tableau de bord, désignation du dossier du
// cabinet) : un événement de la fenêtre, sans lecture ni client Supabase, pour que la barre latérale (lib/listeDossiers.ts)
// et la carte de la copie des fichiers (components/CopieDesFichiers.tsx, NEUF3-Q2) s'y abonnent sans tirer la base.
const EVENEMENT_MAJ = 'jd-precompta:dossiers-modifies'

export function signalerMajDossiers() {
  window.dispatchEvent(new Event(EVENEMENT_MAJ))
}

/** S'abonne au signal ; rend la fonction qui désabonne. */
export function ecouterMajDossiers(surSignal: () => void): () => void {
  window.addEventListener(EVENEMENT_MAJ, surSignal)
  return () => window.removeEventListener(EVENEMENT_MAJ, surSignal)
}
