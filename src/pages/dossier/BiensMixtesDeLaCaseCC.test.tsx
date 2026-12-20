import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import BiensMixtesDeLaCaseCC from './BiensMixtesDeLaCaseCC'
import type { ReintegrationsDesBiensMixtes } from '../../lib/partProfessionnelleDesBiens'

// CE QUE LES BIENS MIXTES AJOUTENT À LA CASE CC, DIT SOUS SA SAISIE (MIXTE3) : rien sans réintégration calculée (le drapeau baissé) ;
// calculée, le montant et le détail bien par bien, « à ne pas ressaisir » ; une part refusée, rien n'est ajouté, dit.

afterEach(cleanup)

const calculee: ReintegrationsDesBiensMixtes = {
  annee: 2026, centimes: 33333, refus: [],
  biens: [{ immobilisationId: 'b1', libelle: 'Ordinateur', part: { numerateur: 2, denominateur: 3 }, dotation: 100000, deductible: 66667, partPersonnelle: 33333 }],
}

describe('BiensMixtesDeLaCaseCC', () => {
  it('rien sans réintégration calculée', () => {
    const { container } = render(<BiensMixtesDeLaCaseCC reintegrations={undefined} enCarte={false} />)
    expect(container.textContent).toBe('')
  })

  it('calculée : le montant, « à ne pas ressaisir », et chaque bien', () => {
    render(<BiensMixtesDeLaCaseCC reintegrations={calculee} enCarte />)
    expect(screen.getByText(/333,33\s€ ajoutés à la case CC par le calcul — à ne pas ressaisir/)).toBeTruthy()
    expect(screen.getByText(/Ordinateur : 333,33\s€ de part personnelle/)).toBeTruthy()
  })

  it('une part refusée : rien n’est ajouté, et la raison se dit', () => {
    render(<BiensMixtesDeLaCaseCC reintegrations={{ ...calculee, refus: [{ immobilisationId: 'b9', libelle: 'Téléphone', refus: 'Le bien de cette part n’est plus au registre.' }] }} enCarte />)
    expect(screen.getByText(/rien n’est ajouté à la case CC tant qu’une part de 2026 est refusée/)).toBeTruthy()
    expect(screen.getByText('Téléphone : Le bien de cette part n’est plus au registre.')).toBeTruthy()
  })
})
