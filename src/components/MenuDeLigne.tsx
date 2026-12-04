import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'

export interface EntreeDeMenuDeLigne {
  cle: string
  libelle: string
  onClick: () => void
  // Un geste refusé reste dans le menu, désactivé, sa raison (`title`) écrite sous son libellé : jamais retiré.
  disabled?: boolean
  title?: string
}

const MARGE = 8
const ECART = 6

// Le bas de l'écran que rien ne recouvre (relecture adverse du 04/12/2026) : sur téléphone, la barre du bas (`.nav-groupes`
// dans un dossier, `.sidebar nav` ailleurs — celle du client comprise) est fixée en bas de l'écran et recouvre ce qui passe
// dessous. Le panneau qui s'ouvrait à 70–200 px du bas y glissait ses dernières entrées : il ne remontait qu'au-delà de la
// fenêtre. Une barre ne compte que fixée, affichée et collée au bas de la fenêtre (sur ordinateur, la même `<nav>` est la
// barre latérale, et `.nav-groupes` la barre des onglets, dans le flux).
function basLibre(): number {
  let bas = window.innerHeight
  for (const barre of Array.from(document.querySelectorAll<HTMLElement>('.nav-groupes, .sidebar nav'))) {
    const style = window.getComputedStyle(barre)
    if (style.position !== 'fixed' || style.display === 'none' || style.visibility === 'hidden') continue
    const r = barre.getBoundingClientRect()
    if (r.height <= 0 || r.bottom < window.innerHeight - 1) continue
    bas = Math.min(bas, r.top)
  }
  return bas - MARGE
}

/**
 * Le menu « … » d'une ligne de tableau : les gestes secondaires y sont rangés, sans qu'aucun disparaisse.
 * Le panneau est posé en `fixed` d'après la place du bouton : un `.table-scroll` (overflow) le rognerait
 * sinon. Au clavier (motif « menu » de l'ARIA) : Flèche bas et haut en boucle, Début, Fin ; une entrée refusée
 * reste atteignable (`aria-disabled`), sa raison écrite sous elle et dite par `aria-describedby`. Il se ferme à
 * Échap, au clic dehors, quand le focus le quitte, au défilement ou au changement de taille qui DÉPLACENT le
 * bouton ; le focus revient au bouton après Échap ou un geste. Sans entrée, il n'existe pas.
 */
export default function MenuDeLigne({ libelle, entrees }: { libelle: string; entrees: EntreeDeMenuDeLigne[] }) {
  const [ouvert, setOuvert] = useState(false)
  const [place, setPlace] = useState<{ top: number; right: number } | null>(null)
  const racine = useRef<HTMLSpanElement>(null)
  const bouton = useRef<HTMLButtonElement>(null)
  const panneau = useRef<HTMLDivElement>(null)
  // Où était le bouton, et la largeur de la fenêtre, à l'ouverture : le panneau `fixed` n'est faux que si l'un a changé.
  const repere = useRef<{ top: number; left: number; largeur: number } | null>(null)
  const id = useId()

  function basculer() {
    if (ouvert) { setOuvert(false); return }
    const r = bouton.current?.getBoundingClientRect()
    setPlace(r ? { top: r.bottom + ECART, right: Math.max(MARGE, window.innerWidth - r.right) } : { top: 0, right: MARGE })
    repere.current = r ? { top: r.top, left: r.left, largeur: window.innerWidth } : null
    setOuvert(true)
  }

  // Posé d'abord sous le bouton ; si le bas libre de l'écran le rognerait (une ligne près du bas, ou au-dessus de la barre du
  // bas d'un téléphone), il remonte AU-DESSUS du bouton : sans quoi une entrée cachée ne s'atteindrait qu'en défilant, et le
  // défilement qui déplace le bouton ferme le menu.
  useLayoutEffect(() => {
    if (!ouvert || !panneau.current || !bouton.current) return
    const h = panneau.current.getBoundingClientRect().height
    const r = bouton.current.getBoundingClientRect()
    if (r.bottom + ECART + h <= basLibre()) return
    const dessus = r.top - ECART - h
    setPlace((p) => (p ? { ...p, top: Math.max(MARGE, dessus) } : p))
  }, [ouvert])

  useEffect(() => {
    if (!ouvert) return
    const items = Array.from(panneau.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
    ;(items.find((b) => b.getAttribute('aria-disabled') !== 'true') ?? items[0])?.focus()
    const clicDehors = (e: MouseEvent) => {
      if (racine.current && !racine.current.contains(e.target as Node)) setOuvert(false)
    }
    // `stopImmediatePropagation` : un autre écouteur d'Échap posé lui aussi sur `document` (une fenêtre, un panneau) le
    // recevrait malgré `stopPropagation`, qui n'arrête que la remontée : Échap fermerait le menu ET ce qui le porte.
    const echap = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); setOuvert(false); bouton.current?.focus() }
    }
    // Le recalage d'iOS à la fermeture du clavier fait défiler la page sans rien déplacer : il ne ferme rien. Seul un
    // défilement (ou un changement de taille) qui déplace le bouton laisse le panneau `fixed` loin de sa ligne, et le ferme.
    const siLeBoutonABouge = () => {
      const avant = repere.current
      const r = bouton.current?.getBoundingClientRect()
      if (!avant || !r || Math.abs(r.top - avant.top) > 1 || Math.abs(r.left - avant.left) > 1 || window.innerWidth !== avant.largeur) {
        setOuvert(false)
      }
    }
    document.addEventListener('mousedown', clicDehors)
    document.addEventListener('keydown', echap)
    window.addEventListener('resize', siLeBoutonABouge)
    window.addEventListener('scroll', siLeBoutonABouge, true)
    return () => {
      document.removeEventListener('mousedown', clicDehors)
      document.removeEventListener('keydown', echap)
      window.removeEventListener('resize', siLeBoutonABouge)
      window.removeEventListener('scroll', siLeBoutonABouge, true)
    }
  }, [ouvert])

  // Les flèches, Début et Fin : sur TOUTES les entrées, refusées comprises — leur raison se lit au focus.
  function clavier(e: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(panneau.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
    if (items.length === 0) return
    const i = items.indexOf(document.activeElement as HTMLElement)
    const n = items.length
    const cible = e.key === 'ArrowDown' ? (i + 1) % n
      : e.key === 'ArrowUp' ? (i <= 0 ? n - 1 : i - 1)
        : e.key === 'Home' ? 0
          : e.key === 'End' ? n - 1
            : null
    if (cible === null) return
    e.preventDefault()
    items[cible].focus()
  }

  if (entrees.length === 0) return null
  return (
    <span
      className="menu-de-ligne" ref={racine}
      // Le focus qui QUITTE le composant (Tab, un autre champ) ferme le menu. Sans `relatedTarget` (un clic de Safari, qui ne
      // focalise pas un bouton ; la fenêtre qui perd le focus), rien : le clic dehors a son propre écouteur.
      onBlur={(e) => {
        const vers = e.relatedTarget as Node | null
        if (ouvert && vers && racine.current && !racine.current.contains(vers)) setOuvert(false)
      }}
    >
      <button
        ref={bouton} type="button" className="btn btn-outline btn-sm menu-de-ligne-bouton"
        aria-label={libelle} aria-haspopup="menu" aria-expanded={ouvert} aria-controls={ouvert ? id : undefined}
        onClick={basculer}
      >
        {/* Repliée en fiche sur téléphone, la rangée des gestes donne à chaque bouton toute la largeur : « … » seul y occupait une
            ligne entière sans rien dire (relecture d'usage du 04/12/2026, à 390 px). Les mots ne paraissent que là (index.css) ;
            le nom du bouton reste `aria-label`, qui nomme la facture. */}
        <span aria-hidden="true">…</span>
        <span className="menu-de-ligne-texte" aria-hidden="true"> Autres gestes</span>
      </button>
      {ouvert && place && (
        <div
          ref={panneau} id={id} role="menu" aria-label={libelle} className="options-menu menu-de-ligne-panneau"
          style={{ top: place.top, right: place.right }} onKeyDown={clavier}
        >
          {entrees.map((e, i) => {
            const raison = e.disabled && e.title ? `${id}-raison-${i}` : undefined
            return (
              <button
                key={e.cle} type="button" role="menuitem" className="nav-menu-item menu-de-ligne-entree"
                aria-disabled={e.disabled ? true : undefined} title={e.title}
                aria-labelledby={`${id}-libelle-${i}`} aria-describedby={raison}
                onClick={() => {
                  if (e.disabled) return
                  setOuvert(false); bouton.current?.focus(); e.onClick()
                }}
              >
                <span id={`${id}-libelle-${i}`}>{e.libelle}</span>
                {raison && <span id={raison} className="menu-de-ligne-raison">{e.title}</span>}
              </button>
            )
          })}
        </div>
      )}
    </span>
  )
}
