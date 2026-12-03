import { act, render } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { cibleDuFocus, rendreLeFocus, useFocusApresGeste, useFocusDeLaFenetre, useFocusRenduDansLOnglet } from './focusApresGeste'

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

  // Vu au banc des fenêtres (03/12/2026) : un titre de l'onglet AVANT la fenêtre, le bouton du geste désactivé dans la fenêtre,
  // et le repli de l'onglet sortait le focus de la fenêtre modale.
  it('l’onglet : une fenêtre modale ouverte garde le focus perdu, même derrière un titre de l’onglet', async () => {
    function Onglet() {
      const [occupe, setOccupe] = useState(false)
      const onglet = useFocusRenduDansLOnglet<HTMLDivElement>()
      return (
        <div ref={onglet.ref} onFocusCapture={onglet.onFocusCapture}>
          <h2>Notes de frais du client</h2>
          <div role="dialog" aria-modal="true" aria-labelledby="titre-fenetre-essai">
            <h2 id="titre-fenetre-essai">Adresse de réception</h2>
            <button type="button" disabled={occupe} onClick={(e) => { setOccupe(true); e.currentTarget.blur() /* le navigateur rend le focus au document, jsdom non */; setTimeout(() => { setOccupe(false) }, 0) }}>Déclarer</button>
          </div>
        </div>
      )
    }
    const { getByRole } = render(<Onglet />)
    const declarer = getByRole('button', { name: 'Déclarer' })
    declarer.focus()
    await act(async () => { declarer.click(); await new Promise((r) => setTimeout(r, 10)) })
    expect(document.activeElement).toBe(getByRole('heading', { name: 'Adresse de réception' }))
    expect(getByRole('heading', { name: 'Notes de frais du client' }).hasAttribute('tabindex')).toBe(false)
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

// LE FOCUS D'UNE FENÊTRE DE LA VENTE (02/12/2026) : vu dans un navigateur, « + Nouvelle facture » ouvrait sa fenêtre le focus resté
// sur le bouton derrière le voile, et la fermer rendait le focus au document.
describe('le focus d’une fenêtre', () => {
  function Fenetre({ champ = false }: { champ?: boolean }) {
    const fenetre = useFocusDeLaFenetre<HTMLDivElement>({ fermer: () => {}, enCours: false, saisieModifiee: null })
    return (
      <div ref={fenetre} role="dialog" aria-modal="true" aria-labelledby="titre-essai">
        <h2 id="titre-essai">Nouvelle facture</h2>
        {/* oxlint-disable-next-line jsx-a11y/no-autofocus -- le cas éprouvé : un champ qui prend le focus lui-même */}
        {champ && <input aria-label="Client" autoFocus />}
        <button type="button">Annuler</button>
      </div>
    )
  }
  function Ecran({ champ = false }: { champ?: boolean }) {
    const [ouverte, setOuverte] = useState(false)
    return (
      <div>
        <button type="button" onClick={() => setOuverte(true)}>+ Nouvelle facture</button>
        <button type="button" onClick={() => setOuverte(false)}>Fermer de dehors</button>
        {ouverte && <Fenetre champ={champ} />}
      </div>
    )
  }

  it('le titre prend le focus à l’ouverture, le bouton qui l’a ouverte le reprend à la fermeture', () => {
    const { getByRole } = render(<Ecran />)
    const ouvrir = getByRole('button', { name: '+ Nouvelle facture' })
    ouvrir.focus()
    act(() => { ouvrir.click() })
    const titre = getByRole('heading', { name: 'Nouvelle facture' })
    expect(document.activeElement).toBe(titre)
    expect(titre.getAttribute('tabindex')).toBe('-1')
    expect(getByRole('dialog', { name: 'Nouvelle facture' })).toBeTruthy()
    // Fermée depuis la fenêtre (son bouton disparaît avec elle) : le focus revient au bouton d'ouverture.
    getByRole('button', { name: 'Annuler' }).focus()
    act(() => { getByRole('button', { name: 'Fermer de dehors' }).click() })
    expect(document.activeElement).toBe(ouvrir)
  })

  it('un champ qui a pris le focus le garde ; un focus tenu ailleurs dans la page ne se déplace pas à la fermeture', () => {
    const { getByRole } = render(<Ecran champ />)
    const ouvrir = getByRole('button', { name: '+ Nouvelle facture' })
    ouvrir.focus()
    act(() => { ouvrir.click() })
    expect(document.activeElement).toBe(getByRole('textbox', { name: 'Client' }))
    const dehors = getByRole('button', { name: 'Fermer de dehors' })
    dehors.focus()
    act(() => { dehors.click() })
    expect(document.activeElement).toBe(dehors)
  })

  // Vu sur la confirmation d'une suppression (02/12/2026) : le champ `autoFocus` prenait le focus avant l'effet, qui le retenait
  // comme l'élément d'avant ; parti avec la fenêtre, le focus retombait au document.
  it('un champ qui a pris le focus à l’ouverture n’empêche pas de le rendre au bouton d’ouverture', () => {
    const { getByRole } = render(<Ecran champ />)
    const ouvrir = getByRole('button', { name: '+ Nouvelle facture' })
    ouvrir.focus()
    act(() => { ouvrir.click() })
    expect(document.activeElement).toBe(getByRole('textbox', { name: 'Client' }))
    act(() => { getByRole('button', { name: 'Fermer de dehors' }).click() })
    expect(document.activeElement).toBe(ouvrir)
  })
})

