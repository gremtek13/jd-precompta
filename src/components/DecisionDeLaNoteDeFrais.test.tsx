import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { NoteDeFrais } from '../lib/notesDeFraisVue'
import DecisionDeLaNoteDeFrais, { type DecisionSaisie } from './DecisionDeLaNoteDeFrais'

// LA DÉCISION RESTÉE OUVERTE PASSÉ MINUIT (relecture du 19/12/2026, lib/jourDeParis.ts) : la date du remboursement se figeait
// au jour de l'ouverture, et partait datée de la veille. Elle suit le jour que l'écran lui donne (`useJourDeParis` chez les deux
// appelants) tant qu'on n'y a pas touché ; une date saisie ne bouge plus. Données FICTIVES.
const note: NoteDeFrais = {
  id: 'n1', dossier_id: 'd1', auteur: 'u1', beneficiaire_salarie: null, date_depense: '2026-12-02', nature: 'repas',
  motif: 'Déjeuner fictif', montant_ttc: 24.5, montant_tva: 0, distance_km: null, vehicule_type: null, puissance_fiscale: null,
  electrique: null, piece_id: 'p1', etat: 'approuvee', version: 2, cree_le: '2026-12-02T10:00:00Z', soumise_le: '2026-12-03T10:00:00Z',
  approuvee_le: '2026-12-04T10:00:00Z', refusee_le: null, motif_refus: null, remboursee_le: null, date_remboursement: null,
  moyen_remboursement: null,
}

function decision(aujourdhui: string, envoyer: (d: DecisionSaisie) => void = () => {}) {
  return (
    <DecisionDeLaNoteDeFrais note={note} genre="remboursement" espace="cabinet" libelleDuMotif="Motif" aujourdhui={aujourdhui}
      occupe={false} annuler={() => {}} envoyer={envoyer} />
  )
}
const laDate = () => screen.getByLabelText('Remboursée le') as HTMLInputElement

describe('DecisionDeLaNoteDeFrais — la date du remboursement suit le jour', () => {
  it('le jour change : la date proposée et ce qui part le suivent', () => {
    const recu: DecisionSaisie[] = []
    const { rerender } = render(decision('2026-12-31', (d) => recu.push(d)))
    expect(laDate().value).toBe('2026-12-31')
    rerender(decision('2027-01-01', (d) => recu.push(d)))
    expect(laDate().value).toBe('2027-01-01')
    fireEvent.change(screen.getByLabelText('Moyen du remboursement'), { target: { value: 'virement' } })
    fireEvent.click(screen.getByRole('button', { name: 'Déclarer le remboursement' }))
    expect(recu).toEqual([{ genre: 'remboursement', date: '2027-01-01', moyen: 'virement' }])
  })

  it('une date saisie ne bouge plus', () => {
    const { rerender } = render(decision('2026-12-31'))
    fireEvent.change(laDate(), { target: { value: '2026-12-20' } })
    rerender(decision('2027-01-01'))
    expect(laDate().value).toBe('2026-12-20')
  })
})
