import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import DevisReponseModal from './DevisReponseModal'
import { refusDeLaReponse } from '../../lib/devis'
import { devis } from '../../test/devis'

// UN REFUS DE LA BASE NE CACHE PAS LE REFUS D'AVANT LE CLIC (relecture adverse des ventes, 12/12/2026). Après un refus rendu, la
// fenêtre ne montrait plus que lui : une date de réponse changée ensuite grisait « Enregistrer la réponse » sans que sa raison
// se dise. Données FICTIVES.
describe.each(['cabinet', 'client'] as const)('DevisReponseModal — le refus de la base et celui de la saisie — %s', (espace) => {
  it('les deux se disent : le refus rendu, et la raison qui grise le bouton', () => {
    const d = devis({ dossier_id: 'd1', numero: 'D2026-0002', statut: 'emis', date_emission: '2026-10-01', date_validite: '2026-11-30' })
    render(
      <DevisReponseModal
        espace={espace} dossierId="d1" devis={d} aujourdHui="2026-11-04"
        occupe={false} erreur="Le devis D2026-0002 a déjà sa réponse." onClose={() => {}} onRepondre={() => {}}
      />,
    )
    fireEvent.click(screen.getByLabelText('Refusé'))
    // Une réponse datée de l'avenir : la base la refuserait, la fenêtre le dit avant le clic.
    fireEvent.change(screen.getByLabelText('Date de la réponse'), { target: { value: '2026-12-01' } })
    expect(screen.getByRole('alert').textContent).toBe('Le devis D2026-0002 a déjà sa réponse.')
    const raison = refusDeLaReponse('d1', d, { reponse: 'refusee', dateReponse: '2026-12-01' }, '2026-11-04') as string
    expect(raison).toBeTruthy()
    expect(document.body.textContent).toContain(raison)
    expect((screen.getByRole('button', { name: 'Enregistrer la réponse' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

// LA FENÊTRE RESTÉE OUVERTE PASSÉ MINUIT (relecture du 19/12/2026, lib/jourDeParis.ts) : la date de la réponse suit le jour que
// la vue lui donne tant qu'on n'y a pas touché ; elle se figeait à l'ouverture, et la réponse partait datée de la veille.
describe('DevisReponseModal — la date de la réponse suit le jour de la vue', () => {
  const d = devis({ dossier_id: 'd1', numero: 'D2026-0002', statut: 'emis', date_emission: '2026-10-01', date_validite: '2027-01-31' })
  const fenetre = (aujourdHui: string, onRepondre: (s: unknown) => void = () => {}) => (
    <DevisReponseModal espace="cabinet" dossierId="d1" devis={d} aujourdHui={aujourdHui}
      occupe={false} erreur={null} onClose={() => {}} onRepondre={onRepondre} />
  )

  it('le jour change : la date proposée et ce qui part le suivent', () => {
    const recu: unknown[] = []
    const { rerender } = render(fenetre('2026-12-31', (s) => recu.push(s)))
    fireEvent.click(screen.getByLabelText('Accepté'))
    expect((screen.getByLabelText('Date de la réponse') as HTMLInputElement).value).toBe('2026-12-31')
    rerender(fenetre('2027-01-01', (s) => recu.push(s)))
    expect((screen.getByLabelText('Date de la réponse') as HTMLInputElement).value).toBe('2027-01-01')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la réponse' }))
    expect(recu).toEqual([{ reponse: 'acceptee', dateReponse: '2027-01-01' }])
  })

  it('une date saisie ne bouge plus', () => {
    const { rerender } = render(fenetre('2026-12-31'))
    fireEvent.change(screen.getByLabelText('Date de la réponse'), { target: { value: '2026-12-30' } })
    rerender(fenetre('2027-01-01'))
    expect((screen.getByLabelText('Date de la réponse') as HTMLInputElement).value).toBe('2026-12-30')
  })
})
