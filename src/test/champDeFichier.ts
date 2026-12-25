import { screen } from '@testing-library/react'
import { expect } from 'vitest'

// Le champ de fichier d'un dépôt, pris comme le clavier et le lecteur d'écran le prennent : par le nom que lui donne son
// libellé-bouton (lib/champsDeFichierAuClavier.test.ts garde la règle dans la source). Il est dans le parcours du clavier — ni
// `hidden`, ni `display: none`, un `tabIndex` positif ou nul —, masqué à la vue par la seule classe commune, et porté par le
// libellé qui reçoit son anneau de focus.
export function champDeFichierAuClavier(nom: string | RegExp): HTMLInputElement {
  const champ = screen.getByLabelText(nom, { selector: 'input[type="file"]' }) as HTMLInputElement
  expect(champ.hidden).toBe(false)
  expect(champ.style.display).not.toBe('none')
  expect(champ.style.visibility).not.toBe('hidden')
  expect(champ.tabIndex).toBeGreaterThanOrEqual(0)
  expect(champ.classList.contains('champ-de-fichier-masque')).toBe(true)
  expect(champ.parentElement?.tagName).toBe('LABEL')
  // Atteint par Tab : le focus s'y pose (jsdom refuse le focus à un élément désactivé, hors du parcours).
  if (!champ.disabled) {
    champ.focus()
    expect(document.activeElement).toBe(champ)
  }
  return champ
}
