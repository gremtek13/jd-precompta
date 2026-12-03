import { useEffect, useRef, useState } from 'react'
import { empilerLaFenetre, titreDeLaFenetre, toucheDansLaFenetre, type FermetureDeLaFenetre } from './clavierDesFenetres'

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

/**
 * LE FOCUS D'UNE FENÊTRE DE LA VENTE (02/12/2026, vu au banc dans un navigateur) : la facture, son aperçu, son avoir, ses
 * encaissements, l'envoi par e-mail s'ouvraient sans rôle de dialogue, le focus clavier resté sur le bouton DERRIÈRE le voile —
 * Tab parcourait la page masquée, et un lecteur d'écran n'annonçait rien ; fermées, elles rendaient le focus au document. À
 * l'ouverture, le focus va au titre de la fenêtre (sauf si un champ l'a déjà pris, `autoFocus`) ; à la fermeture, il revient à
 * l'élément qui l'avait avant elle, s'il est encore dans la page et que le focus est perdu ou resté dans la fenêtre qui part.
 *
 * L'élément d'avant se lit au PREMIER RENDU, pas dans l'effet (02/12/2026, vu sur la confirmation d'une suppression) : un champ
 * `autoFocus` de la fenêtre prend le focus pendant la validation du rendu, avant tout effet, et l'effet le prenait pour l'élément
 * d'avant — parti avec la fenêtre, le focus retombait au document. Lu dans l'effet seulement quand le rendu n'a rien vu.
 *
 * Échap et Tab (FEN-Q1 (A), 02/12/2026, toutes les fenêtres) : `fermeture`, sans défaut, que chaque fenêtre dit — la fonction de
 * son bouton « Annuler » ou « Fermer », son écriture en cours, sa saisie modifiée (lib/clavierDesFenetres.ts). La touche lit les
 * paramètres du DERNIER rendu (la saisie et le verrou du moment), jamais ceux de l'ouverture.
 */
export function useFocusDeLaFenetre<T extends HTMLElement>(fermeture: FermetureDeLaFenetre) {
  const fenetre = useRef<T | null>(null)
  const [avantLeRendu] = useState(() => (typeof document === 'undefined' ? null : elementActif(document)))
  const derniere = useRef(fermeture)
  useEffect(() => { derniere.current = fermeture })
  useEffect(() => {
    const doc = fenetre.current?.ownerDocument ?? document
    const carte = fenetre.current
    const vuDansLEffet = elementActif(doc)
    const avant = avantLeRendu ?? (vuDansLEffet !== null && carte !== null && carte.contains(vuDansLEffet) ? null : vuDansLEffet)
    if (carte && !carte.contains(doc.activeElement)) titreDeLaFenetre(carte).focus({ preventScroll: true })
    const ouverte = { carte: () => fenetre.current }
    const desempiler = empilerLaFenetre(ouverte)
    const surTouche = (e: KeyboardEvent) => toucheDansLaFenetre(e, ouverte, derniere.current)
    doc.addEventListener('keydown', surTouche)
    return () => {
      doc.removeEventListener('keydown', surTouche)
      desempiler()
      if (avant === null || !avant.isConnected) return
      if (focusPerdu(doc) || (carte !== null && carte.contains(doc.activeElement))) avant.focus({ preventScroll: true })
    }
    // `avantLeRendu` ne change jamais (l'état d'un premier rendu) : l'effet ne court qu'à l'ouverture.
  }, [avantLeRendu])
  return fenetre
}

/**
 * LE FOCUS RENDU À LA FERMETURE D'UNE FENÊTRE DONT L'OUVREUR A QUITTÉ LA PAGE (FEN2-Q1 (A) et FEN2-Q2 (A), 02/12/2026, vu au banc
 * des fenêtres). `useFocusDeLaFenetre` rend le focus à l'élément d'avant la fenêtre ; quand celui-ci a quitté la page — la
 * confirmation d'un remplacement ouverte depuis la fenêtre de choix, fermée avant elle ; le bouton d'un encart retiré le temps
 * de sa relecture —, le focus retombait au document. L'écran dit ici où il revient : `ouverte` porte la clé de la fenêtre ouverte
 * (nulle fermée), `cible` l'élément de repli pour cette clé. À la fermeture, tout de suite puis après le rendu qui suit, un focus
 * PERDU seulement se rend à la cible (un titre reçoit alors `tabindex="-1"`) ; un focus tenu (l'ouvreur retrouvé par la fenêtre elle-même) ne bouge jamais.
 */
export function useFocusRenduALaFermeture<K>(ouverte: K | null, cible: (cle: K) => HTMLElement | null) {
  const avant = useRef<K | null>(ouverte)
  const derniere = useRef(cible)
  useEffect(() => { derniere.current = cible })
  useEffect(() => {
    const quittee = avant.current
    avant.current = ouverte
    if (quittee === null || ouverte !== null) return
    const rendre = () => {
      const element = derniere.current(quittee)
      if (!element || !element.isConnected || !focusPerdu(element.ownerDocument)) return
      // Un titre n'est pas focalisable de lui-même : `tabindex="-1"` posé au moment de rendre le focus, jamais au rendu (le rendu
      // d'hier reste au caractère près, `FacturesTabAcomptes.test.tsx`).
      if (element.tabIndex < 0 && !element.hasAttribute('tabindex')) element.setAttribute('tabindex', '-1')
      element.focus({ preventScroll: true })
    }
    rendre()
    const suite = setTimeout(rendre, 0)
    return () => clearTimeout(suite)
  }, [ouverte])
}

/** L'élément qui tient le focus, sinon nul (le document, ou rien). */
function elementActif(doc: Document): HTMLElement | null {
  return doc.activeElement instanceof HTMLElement && doc.activeElement !== doc.body ? doc.activeElement : null
}

/** Les conteneurs de fiche qui reçoivent d'abord le focus rendu par un onglet (le panneau de droite, rendu par portail). */
export const CONTENEUR_DE_FICHE = '[data-focus-apres-geste-conteneur]'

/**
 * Le crochet d'un ONGLET (Banque, Justificatifs) : il couvre aussi le geste qui ferme ou remonte la fiche, ou dont le bouton vit
 * hors d'elle (un lot, une ligne du tableau). L'onglet retient le dernier élément focalisé dans son arbre React
 * (`onFocusCapture`, qui voit aussi les portails) ; dès que cet élément quitte la page et que le focus est perdu, le focus se rend
 * à la fiche ouverte (`CONTENEUR_DE_FICHE` : son message, sinon son titre), sinon à un élément stable de l'onglet (son message
 * marqué, son premier titre, sinon l'onglet lui-même). Un focus tenu ailleurs ne se déplace jamais.
 */
export function useFocusRenduDansLOnglet<T extends HTMLElement>() {
  const racine = useRef<T | null>(null)
  // Le dernier élément focalisé dans l'onglet ou dans une fiche (le panneau de droite vit hors de l'arbre de l'onglet), et s'il a
  // été désactivé pendant que le focus était perdu (un bouton désactivé le temps du geste rend le focus au document).
  const dernier = useRef<{ element: Element; desactive: boolean } | null>(null)
  const noter = (cible: EventTarget | null) => {
    if (!(cible instanceof Element)) return
    const dedans = (racine.current?.contains(cible) ?? false) || cible.closest(CONTENEUR_DE_FICHE) !== null
    dernier.current = dedans ? { element: cible, desactive: false } : null
  }
  useEffect(() => {
    // Le document, et non celui de la racine : l'onglet peut rendre « Chargement… » avant elle, et l'effet ne repasse pas.
    const doc = typeof document === 'undefined' ? null : document
    if (!doc || typeof MutationObserver === 'undefined') return
    const surFocus = (e: FocusEvent) => noter(e.target)
    doc.addEventListener('focusin', surFocus)
    // L'instant du dernier geste vu : un bouton de l'onglet ou d'une fiche désactivé (le verrou d'un geste le désactive). Un
    // geste lancé sans que le focus soit d'abord passé au bouton (un clic de programme) se voit ainsi aussi.
    let gesteVu = -Infinity
    const dansLOnglet = (n: Node) => (racine.current?.contains(n) ?? false) || (n instanceof Element && n.closest(CONTENEUR_DE_FICHE) !== null)
    const surveiller = new MutationObserver((changements) => {
      for (const c of changements) {
        if (c.type === 'attributes' && c.target instanceof HTMLButtonElement && c.target.disabled && dansLOnglet(c.target)) gesteVu = Date.now()
      }
      const quitte = dernier.current
      // Désactivé le temps du geste — noté même si le navigateur ne rend le focus au document qu'au rendu suivant.
      if (quitte && quitte.element.isConnected && quitte.element.matches(':disabled')) quitte.desactive = true
      if (!focusPerdu(doc) || !racine.current?.isConnected) return
      // Le focus perdu s'explique par un geste : l'élément focalisé a quitté la page ou a été désactivé, ou un geste vient d'être
      // vu (dix secondes). Sinon, c'est le choix de l'utilisateur, et rien ne bouge.
      const parLeFocalise = quitte !== null && (!quitte.element.isConnected || quitte.desactive)
      if (!parLeFocalise && Date.now() - gesteVu > 10_000) return
      if (quitte?.element.isConnected && quitte.element.matches(':disabled')) return
      // Une fenêtre modale ouverte garde le focus perdu (le bouton d'un geste, désactivé dans la fenêtre, le rend au document) :
      // le repli de l'onglet l'en sortirait, derrière le voile, sur le premier titre de la page (vu au banc des fenêtres le
      // 03/12/2026, une fois la section « Notes de frais du client » avant lui dans Justificatifs).
      const fenetres = doc.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')
      if (fenetres.length > 0) { rendreLeFocus(fenetres[fenetres.length - 1]); return }
      const fiche = doc.querySelector<HTMLElement>(CONTENEUR_DE_FICHE)
      rendreLeFocus(fiche ?? racine.current)
    })
    surveiller.observe(doc.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled'] })
    return () => { surveiller.disconnect(); doc.removeEventListener('focusin', surFocus) }
  }, [])
  const onFocusCapture = (e: { target: EventTarget | null }) => noter(e.target)
  return { ref: racine, onFocusCapture }
}
