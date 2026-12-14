import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import DevisEmailModal from './DevisEmailModal'
import { devis } from '../../test/devis'
import { refusDeLEnvoiDuDevis } from '../../lib/devis'

// LE REGISTRE DE LA FENÊTRE (04/12/2026, relecture d'usage avant la démonstration) : l'envoi d'un devis s'ouvre des deux espaces ;
// l'indication du message disait « Laisse vide » au cabinet, qui se vouvoie (NEUF-Q4 (A)), comme l'envoi d'une facture.
function monter(espace: 'cabinet' | 'client') {
  render(
    <DevisEmailModal
      espace={espace} dossierId='d1' devis={devis({ dossier_id: 'd1', numero: 'D2026-0001', statut: 'emis', tiers_email: 'client@exemple.fr' })} etat='en_attente'
      occupe={false} erreur={null} retenue={null} onClose={() => {}} onEnvoyer={() => {}}
    />,
  )
  return screen.getByLabelText('Message personnalisé (facultatif)').getAttribute('placeholder')
}

describe('DevisEmailModal — le cabinet vouvoyé, le client tutoyé', () => {
  it('le cabinet lit « Laissez vide »', () => {
    expect(monter('cabinet')).toBe('Laissez vide pour le message par défaut.')
  })

  it('le client lit « Laisse vide »', () => {
    expect(monter('client')).toBe('Laisse vide pour le message par défaut.')
  })
})

// UN REFUS DE LA BASE NE CACHE PAS LE REFUS D'AVANT LE CLIC (relecture adverse des ventes, 12/12/2026). Après un refus rendu, la
// fenêtre ne montrait plus que lui : une adresse effacée ensuite grisait « Envoyer » sans que sa raison se dise.
describe('DevisEmailModal — le refus de la base et celui de la saisie', () => {
  it('les deux se disent : le refus rendu, et la raison qui grise le bouton', () => {
    const d = devis({ dossier_id: 'd1', numero: 'D2026-0001', statut: 'emis', tiers_email: null })
    render(
      <DevisEmailModal
        espace='cabinet' dossierId='d1' devis={d} etat='en_attente'
        occupe={false} erreur='Trente e-mails par jour au plus.' retenue={null} onClose={() => {}} onEnvoyer={() => {}}
      />,
    )
    expect(screen.getByRole('alert').textContent).toBe('Trente e-mails par jour au plus.')
    const raison = refusDeLEnvoiDuDevis('d1', d, '') as string
    expect(raison).toBeTruthy()
    expect(screen.getByText(raison)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Envoyer' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

// DEVQ-1 (B) : après un envoi parti sans réponse, « Envoyer » reste grisé et la fenêtre dit de relire la liste.
describe('DevisEmailModal — retenue après une coupure', () => {
  it('la phrase dite, « Envoyer » grisé sur une adresse pourtant valide', () => {
    const d = devis({ dossier_id: 'd1', numero: 'D2026-0001', statut: 'emis', tiers_email: 'client@exemple.fr' })
    render(
      <DevisEmailModal
        espace='cabinet' dossierId='d1' devis={d} etat='en_attente'
        occupe={false} erreur={null} retenue='Relisez la liste avant de recommencer.' onClose={() => {}} onEnvoyer={() => {}}
      />,
    )
    expect(screen.getByText('Relisez la liste avant de recommencer.')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Envoyer' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
