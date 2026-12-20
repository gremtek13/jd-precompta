import { useEffect, useState } from 'react'

// LA BULLE DE L'ASSISTANT S'EFFACE PENDANT LE DÉFILEMENT (ASSIST-BULLE-Q1 (B), 20/12/2026). Sur téléphone, la bulle fixe passait
// au-dessus des montants et des boutons de droite pendant qu'on fait défiler une liste (parcours du cabinet à 390 px, 19/12/2026) :
// elle s'efface dès qu'un défilement commence — celui de la page ou d'un conteneur, le défilement ne remontant pas, d'où l'écoute
// en capture — et revient quand il s'arrête depuis `DELAI_DU_RETOUR_DE_LA_BULLE_MS`. Ouverte, elle ne s'efface pas : c'est elle qui
// ferme l'assistant. Rien d'autre ne change : la bulle reste dans le document, son nom et son geste aussi.

export const DELAI_DU_RETOUR_DE_LA_BULLE_MS = 400

/** Suit les défilements de `cible` : `poser(true)` au premier, `poser(false)` quand aucun n'est venu depuis `delaiMs`. Rend de quoi
 *  arrêter le suivi (l'écoute retirée, la minuterie annulée). */
export function suivreLeDefilement(
  cible: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>,
  poser: (masquee: boolean) => void,
  delaiMs: number,
): () => void {
  let minuterie: ReturnType<typeof setTimeout> | null = null
  const surDefilement = () => {
    if (minuterie === null) poser(true)
    else clearTimeout(minuterie)
    minuterie = setTimeout(() => { minuterie = null; poser(false) }, delaiMs)
  }
  cible.addEventListener('scroll', surDefilement, { capture: true, passive: true })
  return () => {
    cible.removeEventListener('scroll', surDefilement, { capture: true })
    if (minuterie !== null) clearTimeout(minuterie)
  }
}

/** La bulle est-elle à effacer ? Faux tant que `actif` l'est (l'assistant ouvert), et toujours remise à faux quand il le devient. */
export function useBulleMasqueePendantLeDefilement(actif: boolean): boolean {
  const [masquee, setMasquee] = useState(false)
  useEffect(() => {
    if (!actif) return
    const arreter = suivreLeDefilement(window, setMasquee, DELAI_DU_RETOUR_DE_LA_BULLE_MS)
    return () => { arreter(); setMasquee(false) }
  }, [actif])
  return actif && masquee
}
