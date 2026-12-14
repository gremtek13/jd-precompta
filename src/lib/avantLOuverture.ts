// CE QUI PRÉCÈDE L'OUVERTURE DU DOSSIER SE TAIT (VUE-AVANTOUV-Q1 (A), réponse du cabinet du 14/12/2026). Un relevé importé depuis
// novembre 2025 pour une balance reprise au 1er janvier 2026 : les mouvements de 2025 n'appartiennent à aucun exercice que
// l'application valide, et leurs écritures n'ont rien à suivre. La Vue d'ensemble, qui juge toutes les années non validées, les
// disait en erreur (« écritures périmées », « échéances d'emprunt périmées », « pièces à régénérer ») avec un remède — réaffecter,
// régénérer, donc écrire en 2025 — qui ferait ensuite refuser la validation. La caisse tait déjà ses mouvements d'avant
// l'ouverture devant la validation (`caisse-mouvements-avant-ouverture`) ; ces trois points les taisent à leur tour.
//
// Côté DIT : sans ouverture lue (aucune reprise, ou sa lecture partielle), rien ne se tait. Un élément sans date ne se tait pas ;
// un élément dont UNE date est à l'ouverture ou après reste dit.

/** Les éléments que l'ouverture ne tait pas : ceux dont au moins une date est à l'ouverture ou après, ou qui n'en ont aucune. */
export function horsDeLAvantOuverture<T>(elements: readonly T[], datesDe: (e: T) => readonly string[], ouverture: string | null): T[] {
  if (ouverture === null) return [...elements]
  return elements.filter((e) => {
    const dates = datesDe(e)
    return dates.length === 0 || dates.some((d) => d >= ouverture)
  })
}
