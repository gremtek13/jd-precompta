import { useEffect, useRef } from 'react'

// LE FOCUS RENDU APRÈS UN GESTE (GESTES-Q1 (A), réponse du cabinet du 29/11/2026). Après un geste qui écrit (associer, affecter,
// valider, enregistrer une opération de caisse…), le bouton cliqué quitte souvent l'écran, et le focus clavier retombait sur la
// page entière : au clavier ou au lecteur d'écran, on perdait sa place. Dans les fiches d'un mouvement et d'une pièce, puis dans
// la caisse — là où l'on enchaîne les gestes —, le focus perdu se rend, une fois le geste fini (relecture comprise), au message
// de résultat du conteneur (`data-focus-apres-geste`), sinon à son premier titre, sinon au conteneur lui-même. Un focus encore
// tenu par un élément de la page ne se déplace jamais : seul un focus PERDU se rend. Le banc des gestes
// (outils/captures/gestes.mjs) en fait une faute sur ces écrans.

/** Le focus est-il perdu — rendu au document, ou tenu par un élément qui a quitté la page ? */
export function focusPerdu(doc: Document): boolean {
  const actif = doc.activeElement
  return actif === null || actif === doc.body || actif === doc.documentElement || !actif.isConnected
}

/** L'élément qui reçoit le focus rendu dans ce conteneur : le message de résultat, sinon le premier titre, sinon lui-même. */
export function cibleDuFocus(conteneur: HTMLElement): HTMLElement {
  return conteneur.querySelector<HTMLElement>('[data-focus-apres-geste]')
    ?? conteneur.querySelector<HTMLElement>('h1, h2, h3, h4')
    ?? conteneur
}

/** Rend le focus dans le conteneur s'il est perdu ; dit s'il l'a rendu. */
export function rendreLeFocus(conteneur: HTMLElement | null): boolean {
  if (!conteneur || !conteneur.isConnected || !focusPerdu(conteneur.ownerDocument)) return false
  const cible = cibleDuFocus(conteneur)
  // Un titre ou un message n'est pas focalisable de lui-même : `tabindex="-1"` le rend focalisable sans l'ajouter au parcours.
  if (cible.tabIndex < 0 && !cible.hasAttribute('tabindex')) cible.setAttribute('tabindex', '-1')
  cible.focus({ preventScroll: true })
  return true
}

/**
 * Le crochet des écrans : `enCours` vrai pendant le geste (le verrou de l'écran, relâché après la relecture). À la fin du geste,
 * le focus perdu se rend dans le conteneur que la référence désigne — tout de suite, puis une fois encore après le rendu qui
 * suit (une relecture peut retirer le bouton un instant plus tard).
 */
export function useFocusApresGeste<T extends HTMLElement>(enCours: boolean) {
  const conteneur = useRef<T | null>(null)
  const avant = useRef(enCours)
  useEffect(() => {
    const finDuGeste = avant.current && !enCours
    avant.current = enCours
    if (!finDuGeste) return
    rendreLeFocus(conteneur.current)
    const suite = setTimeout(() => { rendreLeFocus(conteneur.current) }, 0)
    return () => clearTimeout(suite)
  }, [enCours])
  return conteneur
}
