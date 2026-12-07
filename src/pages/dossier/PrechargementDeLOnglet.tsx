import type { ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { prechargerLOngletDeLAdresse } from './chargeursDesOnglets'

// Posé par App.tsx autour de la page d'un dossier (elle-même chargée à sa première visite) : dès que la route est reconnue, le
// morceau de l'onglet de l'adresse part EN PARALLÈLE de celui de la page, au lieu d'attendre qu'elle se rende. L'appel se fait
// pendant le rendu, et non dans un effet : la page qu'il entoure se suspend tant que son morceau n'est pas arrivé, et un effet
// n'aurait couru qu'après — le second aller-retour, en série, qu'on veut supprimer. Il est sans conséquence s'il se répète : le
// navigateur ne charge un module qu'une fois. Ce composant n'importe AUCUN onglet : il vit dans l'entrée.
export default function PrechargementDeLOnglet({ children }: { children: ReactNode }) {
  const { tab } = useParams<{ tab?: string }>()
  prechargerLOngletDeLAdresse(tab)
  return children
}
