import type { HTMLAttributes, ReactNode } from 'react'
import { useFocusDeLaFenetre } from '../lib/focusApresGeste'
import type { FermetureDeLaFenetre } from '../lib/clavierDesFenetres'

// LA CARTE D'UNE FENÊTRE ÉCRITE DANS SA PAGE (FEN-Q1 (A), 02/12/2026) : une fenêtre rendue en ligne par un écran qui reste monté
// (la confirmation d'effacer un client, celle des modules d'un cabinet, la fiche liée, les fenêtres de l'équipe et du
// super-administrateur) ne peut pas appeler `useFocusDeLaFenetre` elle-même — le crochet suit le montage de la fenêtre. Cette
// carte le porte : montée avec la fenêtre, elle pose le focus, enferme Tab et ferme sur Échap par la fonction que l'écran dit.
export default function CarteDeFenetre({ fermeture, children, ...attributs }: {
  fermeture: FermetureDeLaFenetre
  children: ReactNode
} & HTMLAttributes<HTMLDivElement>) {
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>(fermeture)
  return <div ref={fenetre} {...attributs}>{children}</div>
}
