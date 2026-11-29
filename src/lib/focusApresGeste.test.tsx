import { act, render } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { cibleDuFocus, rendreLeFocus, useFocusApresGeste, useFocusRenduDansLOnglet } from './focusApresGeste'

// GESTES-Q1 (A) : après un geste, le focus PERDU se rend dans le conteneur — son message de résultat, sinon son titre, sinon
// lui-même ; un focus encore tenu ne bouge jamais. Données FICTIVES.

function Fiche({ message }: { message: boolean }) {
  const [enCours, setEnCours] = useState(false)
  const [bouton, setBouton] = useState(true)
  const conteneur = useFocusApresGeste<HTMLDivElement>(enCours)
  return (
    <div ref={conteneur}>
      <h3>La fiche</h3>
      {message && !bouton && <p data-focus-apres-geste="">Associé ✓</p>}
      {bouton && <button type="button" onClick={() => { setEnCours(true); setBouton(false) }}>Associer</button>}
      <button type="button" onClick={() => setEnCours(false)}>fin du geste</button>
      <input aria-label="ailleurs" />
    </div>
  )
}

describe('le focus rendu après un geste', () => {
  it('le bouton cliqué a quitté l’écran : le focus va au message de résultat', async () => {
    const { getByRole, getByText } = render(<Fiche message />)
    const associer = getByRole('button', { name: 'Associer' })
    associer.focus()
    await act(async () => { associer.click() })
    expect(document.activeElement === document.body || !document.activeElement?.isConnected).toBe(true)
    // La fin du geste, sans toucher au focus (le clic programmatique ne le déplace pas).
    await act(async () => { (getByRole('button', { name: 'fin du geste' }) as HTMLButtonElement).click() })
    expect(document.activeElement).toBe(getByText('Associé ✓'))
  })

  it('sans message : le titre, focalisable sans entrer dans le parcours', async () => {
    const { getByRole } = render(<Fiche message={false} />)
    const associer = getByRole('button', { name: 'Associer' })
    associer.focus()
    await act(async () => { associer.click() })
    await act(async () => { (getByRole('button', { name: 'fin du geste' }) as HTMLButtonElement).click() })
    const titre = getByRole('heading', { name: 'La fiche' })
    expect(document.activeElement).toBe(titre)
    expect(titre.getAttribute('tabindex')).toBe('-1')
  })

  it('un focus encore tenu ne se déplace jamais', async () => {
    const { getByRole } = render(<Fiche message />)
    await act(async () => { getByRole('button', { name: 'Associer' }).click() })
    const ailleurs = getByRole('textbox', { name: 'ailleurs' })
    ailleurs.focus()
    await act(async () => { (getByRole('button', { name: 'fin du geste' }) as HTMLButtonElement).click() })
    expect(document.activeElement).toBe(ailleurs)
    expect(rendreLeFocus(null)).toBe(false)
  })

  // Le geste qui remonte la fiche (ou dont le bouton vit hors d'elle) : l'onglet rend le focus à la fiche ouverte.
  it('l’onglet : la fiche remontée après le geste reçoit le focus perdu', async () => {
    function Onglet() {
      const [cle, setCle] = useState(1)
      const [occupe, setOccupe] = useState(false)
      const onglet = useFocusRenduDansLOnglet<HTMLDivElement>()
      return (
        <div ref={onglet.ref} onFocusCapture={onglet.onFocusCapture}>
          <h2>Banque</h2>
          <div key={cle} data-focus-apres-geste-conteneur=""><h3>{`Fiche ${cle}`}</h3>
            <button type="button" disabled={occupe} onClick={() => { setOccupe(true); setTimeout(() => { setOccupe(false); setCle((c) => c + 1) }, 0) }}>Valider</button>
          </div>
        </div>
      )
    }
    const { getByRole, findByRole } = render(<Onglet />)
    const valider = getByRole('button', { name: 'Valider' })
    valider.focus()
    await act(async () => { valider.click(); await new Promise((r) => setTimeout(r, 10)) })
    const titre = await findByRole('heading', { name: 'Fiche 2' })
    await act(async () => { await new Promise((r) => setTimeout(r, 10)) })
    expect(document.activeElement).toBe(titre)
  })

  it('la cible : le message, sinon le titre, sinon le conteneur', () => {
    const div = document.createElement('div')
    expect(cibleDuFocus(div)).toBe(div)
    div.innerHTML = '<h3>Titre</h3>'
    expect(cibleDuFocus(div).tagName).toBe('H3')
    div.innerHTML = '<h3>Titre</h3><p data-focus-apres-geste>Fait</p>'
    expect(cibleDuFocus(div).tagName).toBe('P')
  })
})
