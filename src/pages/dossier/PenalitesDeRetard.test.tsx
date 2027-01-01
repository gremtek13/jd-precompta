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
    expect(screen.queryByText(/^Pénalités de retard : /)).toBeNull()
    // jourc-21#2 : une part vient d'être calculée — la raison dit le TOTAL manquant, jamais « les pénalités ne se calculent pas » ;
    // « ce taux » n'a plus d'antécédent à chercher ; et le même rappel que l'écran calculé, puisque des montants s'affichent.
    expect(texte).not.toMatch(/les pénalités ne se calculent pas sans lui/)
    expect(texte).not.toMatch(/attend ce taux/)
    expect(texte).toMatch(/le total des pénalités attend le taux qui manque/)
    expect(texte).toMatch(/Le taux de la BCE du 1er semestre 2027 n’est pas encore dans l’application : le total des pénalités ne se calcule pas sans lui\./)
    expect(texte).toMatch(/montrées pour information, elles ne se\s+facturent jamais seules, et l’e-mail ne les cite pas/)
  })

  // jourc-22#1 : sous un taux manquant, un texte figé qui ne se lit pas se cite, comme dans l'écran calculé.
  it('un semestre sans taux et un texte figé illisible : l’origine du taux et le texte de la facture, cités', () => {
    const texteFige = 'Pénalités : 0,05 % par jour de retard.'
    const penalites = penalitesDeRetard({ ...entree, penalitesFigees: texteFige, dateEcheance: '2026-12-15', aujourdHui: '2027-01-15' })
    const { container } = render(<PenalitesDeRetard jours={31} relanceDite={null} penalites={penalites} texteFige={texteFige} />)
    expect(container.textContent).toContain(`Texte de la facture : « ${texteFige} ».`)
    const sansTexte = penalitesDeRetard({ ...entree, dateEcheance: '2026-12-15', aujourdHui: '2027-01-15' })
    const rendu = render(<PenalitesDeRetard jours={31} relanceDite={null} penalites={sansTexte} texteFige={null} />)
    expect(rendu.container.textContent).not.toContain('Texte de la facture')
  })

  it('un semestre au taux connu : l’écran d’hier', () => {
    const penalites = penalitesDeRetard({ ...entree, dateEcheance: '2026-12-15', aujourdHui: '2026-12-31' })
    const { container } = render(<PenalitesDeRetard jours={16} relanceDite={null} penalites={penalites} texteFige={null} />)
    expect(container.textContent).toMatch(/Pénalités de retard : 5,44\s€ ; indemnité forfaitaire\s+pour frais de recouvrement : 40,00\s€\./)
    expect(container.textContent).not.toMatch(/non saisi/)
  })
})
