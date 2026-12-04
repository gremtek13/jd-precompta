import { fireEvent, within } from '@testing-library/react'

// Les gestes secondaires d'une ligne de facture vivent sous son menu « … » (`MenuDeLigne`) : ces deux aides l'ouvrent, puis
// rendent l'entrée par son rôle `menuitem`. Un menu absent — aucune entrée — fait lever la première et rendre null la seconde.
const BOUTON_DU_MENU = /^Autres gestes/

function ouvrir(ligne: HTMLElement): HTMLElement | null {
  const bouton = within(ligne).queryByRole('button', { name: BOUTON_DU_MENU })
  if (!bouton) return null
  if (bouton.getAttribute('aria-expanded') !== 'true') fireEvent.click(bouton)
  return ligne
}

export function gesteDeLigne(ligne: HTMLElement, nom: string): HTMLElement {
  const ouverte = ouvrir(ligne)
  if (!ouverte) throw new Error(`Aucun menu « … » sur cette ligne : le geste « ${nom} » n'y est pas.`)
  return within(ouverte).getByRole('menuitem', { name: nom })
}

// Tous les menus « … » de l'écran ouverts, puis chaque entrée de ce nom : pour compter un geste sur l'ensemble des lignes.
export function gestesDeToutesLesLignes(nom: string): HTMLElement[] {
  for (const bouton of Array.from(document.querySelectorAll<HTMLElement>('button[aria-haspopup="menu"]'))) {
    if (BOUTON_DU_MENU.test(bouton.getAttribute('aria-label') ?? '') && bouton.getAttribute('aria-expanded') !== 'true') fireEvent.click(bouton)
  }
  return within(document.body).queryAllByRole('menuitem', { name: nom })
}

export function gesteDeLigneOuNull(ligne: HTMLElement, nom: string): HTMLElement | null {
  const ouverte = ouvrir(ligne)
  return ouverte ? within(ouverte).queryByRole('menuitem', { name: nom }) : null
}
