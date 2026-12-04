import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import DevisEmailModal from './DevisEmailModal'
import { devis } from '../../test/devis'

// LE REGISTRE DE LA FENÊTRE (04/12/2026, relecture d'usage avant la démonstration) : l'envoi d'un devis s'ouvre des deux espaces ;
// l'indication du message disait « Laisse vide » au cabinet, qui se vouvoie (NEUF-Q4 (A)), comme l'envoi d'une facture.
function monter(espace: 'cabinet' | 'client') {
  render(
    <DevisEmailModal
      espace={espace} dossierId='d1' devis={devis({ dossier_id: 'd1', numero: 'D2026-0001', statut: 'emis', tiers_email: 'client@exemple.fr' })} etat='en_attente'
      occupe={false} erreur={null} onClose={() => {}} onEnvoyer={() => {}}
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
