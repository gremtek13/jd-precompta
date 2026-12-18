import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import ChampNombre from './ChampNombre'
import { ENTIER_POSITIF, MONTANT_POSITIF, MONTANT_SIGNE, lireLaSaisie } from '../lib/saisieDecimale'

function Formulaire({ envoyer }: { envoyer: (n: number | null) => void }) {
  const [texte, setTexte] = useState('')
  return (
    <form onSubmit={(e) => { e.preventDefault(); const l = lireLaSaisie(texte, MONTANT_POSITIF); envoyer(l.etat === 'lu' ? l.valeur : null) }}>
      <label htmlFor="m">Montant</label>
      <ChampNombre id="m" regles={MONTANT_POSITIF} value={texte} onChange={(e) => setTexte(e.target.value)} />
      <button type="submit">Envoyer</button>
    </form>
  )
}

describe('ChampNombre — un champ texte que la règle commune lit, jamais `type="number"`', () => {
  it('est un champ texte, au clavier décimal pour un montant positif, numérique pour un entier, entier pour un signé', () => {
    render(<>
      <ChampNombre aria-label="a" regles={MONTANT_POSITIF} defaultValue="" />
      <ChampNombre aria-label="b" regles={ENTIER_POSITIF} defaultValue="" />
      <ChampNombre aria-label="c" regles={MONTANT_SIGNE} defaultValue="" />
    </>)
    const [a, b, c] = ['a', 'b', 'c'].map((n) => screen.getByLabelText(n) as HTMLInputElement)
    expect([a.type, b.type, c.type]).toEqual(['text', 'text', 'text'])
    expect([a.inputMode, b.inputMode, c.getAttribute('inputmode')]).toEqual(['decimal', 'numeric', null])
  })

  it('« 45,90 » part 45,9 : le texte tapé reste celui qu’on a tapé, et le formulaire part', async () => {
    const envoyer = vi.fn()
    render(<Formulaire envoyer={envoyer} />)
    const champ = screen.getByLabelText('Montant') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { value: '45,90' } }) })
    expect(champ.value).toBe('45,90')
    expect(champ.validity.valid).toBe(true)
    await act(async () => { screen.getByRole('button', { name: 'Envoyer' }).click() })
    expect(envoyer).toHaveBeenCalledWith(45.9)
  })

  it('une saisie refusée se dit sous le champ une fois quitté, et le formulaire qui le porte ne part pas', async () => {
    const envoyer = vi.fn()
    render(<Formulaire envoyer={envoyer} />)
    const champ = screen.getByLabelText('Montant') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { value: '12,345' } }) })
    expect(screen.queryByRole('alert')).toBeNull()
    await act(async () => { fireEvent.blur(champ) })
    expect(screen.getByRole('alert').textContent).toBe('« 12,345 » : 2 décimales au plus (au centime).')
    expect(champ.getAttribute('aria-invalid')).toBe('true')
    expect(champ.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id)
    await act(async () => { screen.getByRole('button', { name: 'Envoyer' }).click() })
    expect(envoyer).not.toHaveBeenCalled()
    await act(async () => { fireEvent.change(champ, { target: { value: '12,34' } }) })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(champ.validity.valid).toBe(true)
  })

  it('non contrôlé, il juge le texte tapé depuis sa valeur de départ', async () => {
    render(<ChampNombre aria-label="km" regles={ENTIER_POSITIF} defaultValue="12500" />)
    const champ = screen.getByLabelText('km') as HTMLInputElement
    expect(champ.validity.valid).toBe(true)
    await act(async () => { fireEvent.change(champ, { target: { value: '12,5' } }); fireEvent.blur(champ) })
    expect(screen.getByRole('alert').textContent).toContain('un nombre entier')
  })

  // Relecture du 18/12/2026 : le refus remplaçait l'aide que l'écran reliait au champ ; il s'y ajoute.
  it('le refus s’ajoute à la description que l’écran relie au champ, sans la remplacer', async () => {
    render(<><p id="aide">Au centime.</p><ChampNombre aria-label="m" aria-describedby="aide" regles={MONTANT_POSITIF} defaultValue="" /></>)
    const champ = screen.getByLabelText('m') as HTMLInputElement
    expect(champ.getAttribute('aria-describedby')).toBe('aide')
    await act(async () => { fireEvent.change(champ, { target: { value: '1,234.5' } }); fireEvent.blur(champ) })
    expect(champ.getAttribute('aria-describedby')).toBe(`aide ${screen.getByRole('alert').id}`)
  })
})
