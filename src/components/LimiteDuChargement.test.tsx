import { Component, lazy, Suspense, type ReactNode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LimiteDuChargement from './LimiteDuChargement'
import { estUnMorceauPerime, PHRASE_DU_MORCEAU_PERIME } from '../lib/morceauPerime'

// Ce qu'aucun calcul pur ne voit : un écran `lazy` dont le morceau n'existe plus (le site republié pendant que l'onglet restait
// ouvert) montre la phrase et « Recharger », sans rien recharger de lui-même ; une autre erreur n'est pas avalée.
class LimiteDuTest extends Component<{ children: ReactNode }, { vue: string | null }> {
  state = { vue: null as string | null }
  static getDerivedStateFromError(e: unknown) { return { vue: (e as { message: string }).message } }
  render() { return this.state.vue === null ? this.props.children : <p>attrapée plus haut : {this.state.vue}</p> }
}

function montage(erreur: unknown) {
  const Ecran = lazy(() => Promise.reject(erreur))
  return render(
    <LimiteDuTest>
      <LimiteDuChargement>
        <Suspense fallback={<p>Chargement…</p>}><Ecran /></Suspense>
      </LimiteDuChargement>
    </LimiteDuTest>,
  )
}

describe('LimiteDuChargement', () => {
  afterEach(() => vi.restoreAllMocks())

  it('un morceau périmé : la phrase neutre et « Recharger », qui recharge au clic seulement', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const recharger = vi.fn()
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload: recharger })
    montage(new TypeError('Failed to fetch dynamically imported module: https://compta.example/assets/ClientHome-abc.js'))
    expect(await screen.findByText(PHRASE_DU_MORCEAU_PERIME)).toBeTruthy()
    expect(screen.queryByText(/attrapée plus haut/)).toBeNull()
    expect(recharger).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Recharger' }))
    expect(recharger).toHaveBeenCalledTimes(1)
  })

  it('une autre erreur se relance telle quelle vers la limite d’au-dessus', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    montage(new Error('autre chose'))
    expect(await screen.findByText('attrapée plus haut : autre chose')).toBeTruthy()
    expect(screen.queryByText(PHRASE_DU_MORCEAU_PERIME)).toBeNull()
  })

  it('l’adresse qui change efface l’avis : l’écran suivant se monte, la limite restée en place', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Perime = lazy(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module: x')))
    const vue = render(<LimiteDuChargement adresse="/mes-ventes"><Suspense fallback={<p>Chargement…</p>}><Perime /></Suspense></LimiteDuChargement>)
    expect(await screen.findByText(PHRASE_DU_MORCEAU_PERIME)).toBeTruthy()
    // Même adresse : l'avis reste.
    vue.rerender(<LimiteDuChargement adresse="/mes-ventes"><p>Accueil</p></LimiteDuChargement>)
    expect(screen.getByText(PHRASE_DU_MORCEAU_PERIME)).toBeTruthy()
    vue.rerender(<LimiteDuChargement adresse="/accueil"><p>Accueil</p></LimiteDuChargement>)
    expect(screen.getByText('Accueil')).toBeTruthy()
    expect(screen.queryByText(PHRASE_DU_MORCEAU_PERIME)).toBeNull()
  })

  it('reconnaît les messages des trois moteurs et de Vite, rien d’autre', () => {
    for (const m of ['Failed to fetch dynamically imported module: x', 'error loading dynamically imported module: x',
      'Importing a module script failed.', 'Unable to preload CSS for /assets/a.css',
      // WebKit, un morceau disparu servi en page HTML (un repli de l'hébergeur, un portail de Wi-Fi public).
      '\'text/html\' is not a valid JavaScript MIME type.']) expect(estUnMorceauPerime(new TypeError(m))).toBe(true)
    for (const v of [new Error('Failed to fetch'), new Error('Load failed'), { message: 42 }, null, 'Failed to fetch dynamically imported module']) {
      expect(estUnMorceauPerime(v)).toBe(false)
    }
  })

  it('la phrase ne tutoie ni ne vouvoie', () => {
    expect(PHRASE_DU_MORCEAU_PERIME).not.toMatch(/\b(tu|te|ton|ta|tes|vous|votre|vos)\b/i)
  })

  // Le moteur ne distingue pas un déploiement d'une connexion perdue (un iPhone dans un tunnel) : recharger hors connexion perdrait
  // l'application entière, la phrase dit donc les deux causes et d'attendre la connexion.
  it('la phrase dit les deux causes, la mise à jour et la connexion coupée', () => {
    expect(PHRASE_DU_MORCEAU_PERIME).toMatch(/mise à jour/)
    expect(PHRASE_DU_MORCEAU_PERIME).toMatch(/connexion est coupée/)
    expect(PHRASE_DU_MORCEAU_PERIME).toMatch(/une fois la connexion revenue/)
  })
})
