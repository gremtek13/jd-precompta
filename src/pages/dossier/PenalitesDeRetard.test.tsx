import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import PenalitesDeRetard from './PenalitesDeRetard'
import { penalitesDeRetard, TAUX_REFINANCEMENT_BCE } from '../../lib/relances'
import '../../test/ecrans'

// an-penalites-bce#1 : le taux du 1er semestre 2027 manque ; la fenêtre de relance montre l'indemnité et la part calculable, et
// dit la part sans taux, jamais un total partiel présenté comme entier. Données FICTIVES.
describe('PenalitesDeRetard', () => {
  const entree = { typeClient: 'assujetti' as const, mentionsFigees: true, penalitesFigees: null, resteCentimes: 100_000, tauxBce: TAUX_REFINANCEMENT_BCE }

  it('un semestre sans taux : l’indemnité, la part de 2026, et le 1er semestre 2027 dit non saisi', () => {
    const penalites = penalitesDeRetard({ ...entree, dateEcheance: '2026-12-15', aujourdHui: '2027-01-15' })
    const { container } = render(<PenalitesDeRetard jours={31} relanceDite={null} penalites={penalites} texteFige={null} />)
    const texte = container.textContent ?? ''
    expect(texte).toMatch(/Indemnité forfaitaire pour frais de recouvrement : 40,00\s€/)
    expect(texte).toMatch(/du 16\/12\/2026 au 31\/12\/2026 : 16 jours à 12,40 % l’an/)
    expect(texte).toMatch(/5,44\s€ jusqu’au 31\/12\/2026/)
    expect(texte).toMatch(/du 01\/01\/2027 au 15\/01\/2027 : 15 jours, taux du 1er semestre 2027 non saisi/)
    expect(texte).toMatch(/le total des pénalités attend ce taux/)
    expect(screen.queryByText(/^Pénalités de retard : /)).toBeNull()
  })

  it('un semestre au taux connu : l’écran d’hier', () => {
    const penalites = penalitesDeRetard({ ...entree, dateEcheance: '2026-12-15', aujourdHui: '2026-12-31' })
    const { container } = render(<PenalitesDeRetard jours={16} relanceDite={null} penalites={penalites} texteFige={null} />)
    expect(container.textContent).toMatch(/Pénalités de retard : 5,44\s€ ; indemnité forfaitaire\s+pour frais de recouvrement : 40,00\s€\./)
    expect(container.textContent).not.toMatch(/non saisi/)
  })
})
