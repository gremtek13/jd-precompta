import { useState } from 'react'

// LE CLAVIER DES FENÊTRES (FEN-Q1 (A), réponse du cabinet du 02/12/2026 : « Échap ferme une fenêtre sans saisie, demande
// confirmation s'il y a une saisie ; Tab enfermé ; étendu à toutes les fenêtres »). Le voisin de `useFocusDeLaFenetre`
// (lib/focusApresGeste.ts), qui l'appelle : Tab et Maj+Tab tournent dans la fenêtre du dessus, sur ses éléments focalisables
// visibles et actifs ; Échap y ferme par la fonction même du bouton « Annuler » ou « Fermer », jamais pendant une écriture, et
// demande d'abord confirmation quand la fenêtre DÉCLARE une saisie modifiée — rien ne se devine dans le DOM.

export interface FermetureDeLaFenetre {
  /** La fonction du bouton « Annuler » ou « Fermer » de la fenêtre — Échap n'en appelle pas d'autre. */
  fermer: () => void
  /** Une écriture est en cours (l'état qui désactive les boutons de la fenêtre, ou son verrou lu au moment de la touche). */
  enCours: boolean | (() => boolean)
  /** Ce que la fermeture ferait perdre quand la saisie a changé (« la facture en cours de saisie ») ; nul sinon. */
  saisieModifiee: string | null
}

/** La question posée avant de fermer par Échap une fenêtre dont la saisie a changé : elle nomme ce qu'on perd. */
export function questionDeLaFermeture(perdu: string): string {
  return `Fermer cette fenêtre sans enregistrer ? Ce qui sera perdu : ${perdu}.`
}

/** Une saisie, mise en texte par valeur (clés triées, un fichier par son nom, sa taille et sa date) : deux saisies se comparent. */
function enTexte(v: unknown): string {
  return JSON.stringify(v, (_cle, valeur: unknown) => {
    if (typeof File !== 'undefined' && valeur instanceof File) return { fichier: valeur.name, taille: valeur.size, date: valeur.lastModified }
    if (valeur instanceof Set) return { ensemble: [...valeur].map((x) => enTexte(x)).sort() }
    if (valeur instanceof Map) return { table: [...valeur].map(([k, x]) => [enTexte(k), enTexte(x)]).sort() }
    if (valeur !== null && typeof valeur === 'object' && !Array.isArray(valeur)) {
      return Object.fromEntries(Object.entries(valeur as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
    }
    return valeur === undefined ? null : valeur
  }) ?? 'null'
}

/** Une saisie diffère-t-elle de celle de départ ? Comparée par valeur : la fenêtre passe ce qu'elle tient. */
export function saisieDiffere(actuelle: unknown, depart: unknown): boolean {
  return enTexte(actuelle) !== enTexte(depart)
}

/**
 * La saisie de départ, retenue au premier rendu où elle est `prete` (un brouillon dont les lignes se lisent ne l'est qu'une
 * fois lu), et si celle d'aujourd'hui en diffère. Pas encore prête : rien n'est modifié. Une saisie qui cesse d'être prête (le
 * formulaire d'une fenêtre refermé sans la quitter, FEN1-Q1) oublie son départ : rouverte et pré-remplie autrement, elle retient
 * le nouveau, au premier rendu où elle l'est de nouveau — jamais le départ d'une ouverture précédente.
 */
export function useSaisieModifiee(saisie: unknown, prete: boolean): boolean {
  const texte = enTexte(saisie)
  const [depart, setDepart] = useState<string | null>(() => (prete ? texte : null))
  if (!prete) {
    if (depart !== null) setDepart(null)
    return false
  }
  if (depart === null) {
    // L'état d'un rendu précédent, ajusté pendant le rendu (le motif que React documente) : retenu une fois par ouverture.
    setDepart(texte)
    return false
  }
  return texte !== depart
}

type FenetreOuverte = { carte: () => HTMLElement | null }

// Les fenêtres ouvertes, dans l'ordre de leur ouverture : seule celle du dessus répond au clavier.
const fenetresOuvertes: FenetreOuverte[] = []

/** Ouvre une fenêtre dans la pile ; la fonction rendue l'en retire. */
export function empilerLaFenetre(fenetre: FenetreOuverte): () => void {
  fenetresOuvertes.push(fenetre)
  return () => {
    const i = fenetresOuvertes.indexOf(fenetre)
    if (i >= 0) fenetresOuvertes.splice(i, 1)
  }
}

/** La fenêtre du dessus : la dernière ouverte, encore dans la page, qui ne contient aucune autre fenêtre ouverte. */
export function estLaFenetreDuDessus(fenetre: FenetreOuverte): boolean {
  for (let i = fenetresOuvertes.length - 1; i >= 0; i--) {
    const carte = fenetresOuvertes[i].carte()
    if (carte === null || !carte.isConnected) continue
    const contientUneAutre = fenetresOuvertes.some((f, j) => {
      const autre = j === i ? null : f.carte()
      return autre !== null && autre !== carte && autre.isConnected && carte.contains(autre)
    })
    if (!contientUneAutre) return fenetresOuvertes[i] === fenetre
  }
  return false
}

const FOCALISABLES = [
  'a[href]', 'area[href]', 'button', 'input', 'select', 'textarea', 'iframe', 'summary',
  '[tabindex]', '[contenteditable=""]', '[contenteditable="true"]', 'audio[controls]', 'video[controls]',
].join(', ')

/** Les éléments que Tab parcourt dans la fenêtre : actifs, visibles, sans tabindex négatif ; un arrêt par groupe radio. */
export function focalisablesDe(carte: HTMLElement): HTMLElement[] {
  const vue = carte.ownerDocument.defaultView
  const visible = (el: HTMLElement) => {
    if (el.closest('[hidden], [inert]') !== null) return false
    for (let n: HTMLElement | null = el; n !== null && n !== carte.parentElement; n = n.parentElement) {
      const style = vue?.getComputedStyle(n)
      if (style && (style.display === 'none' || style.visibility === 'hidden')) return false
      // Le contenu d'un <details> fermé ne s'atteint pas, son <summary> si.
      const parent = n.parentElement
      if (parent instanceof HTMLDetailsElement && !parent.open && n.tagName !== 'SUMMARY') return false
    }
    return true
  }
  const groupes = new Map<string, HTMLInputElement[]>()
  for (const r of carte.querySelectorAll<HTMLInputElement>('input[type="radio"][name]')) {
    if (r.disabled) continue
    groupes.set(r.name, [...(groupes.get(r.name) ?? []), r])
  }
  return [...carte.querySelectorAll<HTMLElement>(FOCALISABLES)].filter((el) => {
    if (el.tabIndex < 0) return false
    if ((el as HTMLButtonElement).disabled === true) return false
    if (el instanceof HTMLInputElement && el.type === 'hidden') return false
    if (el instanceof HTMLInputElement && el.type === 'radio' && el.name !== '') {
      // Le navigateur ne s'arrête qu'une fois par groupe : sur le bouton coché, sinon sur le premier.
      const groupe = groupes.get(el.name) ?? []
      if (el !== (groupe.find((r) => r.checked) ?? groupe[0])) return false
    }
    return visible(el)
  })
}

/** Le titre de la fenêtre, rendu focalisable sans entrer dans le parcours, sinon la carte elle-même. */
export function titreDeLaFenetre(carte: HTMLElement): HTMLElement {
  const cible = carte.querySelector<HTMLElement>('h1, h2, h3') ?? carte
  if (cible.tabIndex < 0 && !cible.hasAttribute('tabindex')) cible.setAttribute('tabindex', '-1')
  return cible
}

/** Où va Tab (ou Maj+Tab) dans la fenêtre : l'élément suivant ou précédent, en tournant ; rien ne sort de la carte. */
export function destinationDeTab(carte: HTMLElement, arriere: boolean): HTMLElement {
  const liste = focalisablesDe(carte)
  if (liste.length === 0) return titreDeLaFenetre(carte)
  const actif = carte.ownerDocument.activeElement
  const ici = actif instanceof HTMLElement ? liste.indexOf(actif) : -1
  if (ici >= 0) return liste[(ici + (arriere ? liste.length - 1 : 1)) % liste.length]
  if (actif instanceof HTMLElement && actif !== carte && carte.contains(actif)) {
    // Le focus tient un élément hors du parcours (le titre) : le suivant ou le précédent dans l'ordre du document.
    const suit = (el: HTMLElement) => (actif.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    if (arriere) return [...liste].reverse().find((el) => !suit(el)) ?? liste[liste.length - 1]
    return liste.find(suit) ?? liste[0]
  }
  return arriere ? liste[liste.length - 1] : liste[0]
}

/**
 * Une touche pressée pendant que la fenêtre est ouverte. Rien si une autre fenêtre est au-dessus, si la touche a déjà été
 * traitée (`defaultPrevented`) ou en pleine composition. Tab : le focus tourne dans la carte. Échap : sous une écriture, rien ;
 * avec une saisie modifiée, la question d'abord ; puis la fonction du bouton.
 */
export function toucheDansLaFenetre(e: KeyboardEvent, fenetre: FenetreOuverte, fermeture: FermetureDeLaFenetre): void {
  if (e.defaultPrevented || e.isComposing || !estLaFenetreDuDessus(fenetre)) return
  const carte = fenetre.carte()
  if (carte === null) return
  if (e.key === 'Tab') {
    e.preventDefault()
    destinationDeTab(carte, e.shiftKey).focus()
    return
  }
  if (e.key !== 'Escape') return
  e.preventDefault()
  const enCours = typeof fermeture.enCours === 'function' ? fermeture.enCours() : fermeture.enCours
  if (enCours) return
  if (fermeture.saisieModifiee !== null && !window.confirm(questionDeLaFermeture(fermeture.saisieModifiee))) return
  fermeture.fermer()
}
