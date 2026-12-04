import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'

export interface EntreeDeMenuDeLigne {
  cle: string
  libelle: string
  onClick: () => void
  // Un geste refusé reste dans le menu, désactivé, sa raison en `title` : jamais retiré.
  disabled?: boolean
  title?: string
}

/**
 * Le menu « … » d'une ligne de tableau : les gestes secondaires y sont rangés, sans qu'aucun disparaisse.
 * Le panneau est posé en `fixed` d'après la place du bouton : un `.table-scroll` (overflow) le rognerait
 * sinon. Il se ferme à Échap, au clic dehors, au défilement et au changement de taille ; le focus revient
 * au bouton. Sans entrée, il n'existe pas.
 */
export default function MenuDeLigne({ libelle, entrees }: { libelle: string; entrees: EntreeDeMenuDeLigne[] }) {
  const [ouvert, setOuvert] = useState(false)
  const [place, setPlace] = useState<{ top: number; right: number } | null>(null)
  const racine = useRef<HTMLSpanElement>(null)
  const bouton = useRef<HTMLButtonElement>(null)
  const panneau = useRef<HTMLDivElement>(null)
  const id = useId()

  function basculer() {
    if (ouvert) { setOuvert(false); return }
    const r = bouton.current?.getBoundingClientRect()
    setPlace(r ? { top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) } : { top: 0, right: 8 })
    setOuvert(true)
  }

  // Posé d'abord sous le bouton ; si le bas de l'écran le rognerait (une ligne près du bas), il remonte AU-DESSUS du bouton :
  // sans quoi une entrée hors de l'écran ne s'atteindrait qu'en défilant, et le défilement ferme le menu.
  useLayoutEffect(() => {
    if (!ouvert || !panneau.current || !bouton.current) return
    const h = panneau.current.getBoundingClientRect().height
    const r = bouton.current.getBoundingClientRect()
    const marge = 8
    if (r.bottom + 6 + h <= window.innerHeight - marge) return
    const dessus = r.top - 6 - h
    setPlace((p) => (p ? { ...p, top: Math.max(marge, dessus) } : p))
  }, [ouvert])

  useEffect(() => {
    if (!ouvert) return
    panneau.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus()
    const clicDehors = (e: MouseEvent) => {
      if (racine.current && !racine.current.contains(e.target as Node)) setOuvert(false)
    }
    const echap = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); setOuvert(false); bouton.current?.focus() }
    }
    const ferme = () => setOuvert(false)
    document.addEventListener('mousedown', clicDehors)
    document.addEventListener('keydown', echap)
    window.addEventListener('resize', ferme)
    window.addEventListener('scroll', ferme, true)
    return () => {
      document.removeEventListener('mousedown', clicDehors)
      document.removeEventListener('keydown', echap)
      window.removeEventListener('resize', ferme)
      window.removeEventListener('scroll', ferme, true)
    }
  }, [ouvert])

  if (entrees.length === 0) return null
  return (
    <span className="menu-de-ligne" ref={racine}>
      <button
        ref={bouton} type="button" className="btn btn-outline btn-sm menu-de-ligne-bouton"
        aria-label={libelle} aria-haspopup="menu" aria-expanded={ouvert} aria-controls={ouvert ? id : undefined}
        onClick={basculer}
      >
        …
      </button>
      {ouvert && place && (
        <div
          ref={panneau} id={id} role="menu" aria-label={libelle} className="options-menu menu-de-ligne-panneau"
          style={{ top: place.top, right: place.right }}
        >
          {entrees.map((e) => (
            <button
              key={e.cle} type="button" role="menuitem" className="nav-menu-item"
              disabled={e.disabled} title={e.title}
              onClick={() => { setOuvert(false); bouton.current?.focus(); e.onClick() }}
            >
              {e.libelle}
            </button>
          ))}
        </div>
      )}
    </span>
  )
}
