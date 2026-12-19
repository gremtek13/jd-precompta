import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import DevisSaisieModal from './DevisSaisieModal'
import { ligneDevisVide, saisieDuDevis, type CibleDevis, type EmissionAJuger } from '../../lib/devis'

// LA DATE ET LA VALIDITÉ D'UN DEVIS NEUF SUIVENT LE JOUR (relecture du 19/12/2026, lib/jourDeParis.ts) : la vue donne le jour de
// Paris relu (`useJourDeParis`) ; tant que la saisie ne les a pas changées, la date proposée est ce jour et la validité celle
// qu'il donne par défaut (un mois). Une date ou une validité saisie ne bouge plus ; un brouillon garde les siennes.

vi.mock('../../lib/supabase', () => ({ supabase: {} }))
vi.mock('../../lib/devis', async (original) => {
  const vrai = await original<typeof import('../../lib/devis')>()
  return { ...vrai, DEVIS_CITENT_UN_CONTACT: false }
})

const EMISSION: EmissionAJuger = {
  dossier: { nom: 'D', siret: '12345678200010', adresse: '1 rue', forme_juridique: '5710', denomination_imprimee: 'D SAS' },
  cabinet: true,
}
const OUVERTURE = '2026-12-31'

function fenetre(aujourdHui: string, onEnregistrer = vi.fn(), cible: CibleDevis = { nouveau: true }) {
  return (
    <DevisSaisieModal
      espace="cabinet" dossierId="d1" statutTva="redevable" articleExoneration={null} cible={cible}
      depart={saisieDuDevis(null, { aujourdHui: OUVERTURE, statutTva: 'redevable', articleExoneration: null })}
      lignesDeDepart={[{ ...ligneDevisVide('redevable', 'l0'), designation: 'Prestation', quantite: '1', prix: '100' }]}
      aujourdHui={aujourdHui} emission={EMISSION} occupe={false} erreur={null} retenue={null} onClose={vi.fn()} onEnregistrer={onEnregistrer}
    />
  )
}
const date = () => (document.querySelector('#devis-date') as HTMLInputElement).value
const validite = () => (document.querySelector('#devis-validite') as HTMLInputElement).value

describe('DevisSaisieModal — la fenêtre d’un devis neuf restée ouverte passé minuit', () => {
  it('la date et la validité suivent le jour, et partent ainsi', () => {
    const onEnregistrer = vi.fn()
    const { rerender } = render(fenetre(OUVERTURE, onEnregistrer))
    expect([date(), validite()]).toEqual(['2026-12-31', '2027-01-31'])
    rerender(fenetre('2027-01-02', onEnregistrer))
    expect([date(), validite()]).toEqual(['2027-01-02', '2027-02-02'])
    fireEvent.change(document.querySelector('#devis-client')!, { target: { value: 'Client SARL' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' }))
    expect(onEnregistrer.mock.calls[0][0]).toMatchObject({ dateEmission: '2027-01-02', dateValidite: '2027-02-02' })
  })

  it('une validité saisie ne bouge plus, la date continue de suivre', () => {
    const { rerender } = render(fenetre(OUVERTURE))
    fireEvent.change(document.querySelector('#devis-validite')!, { target: { value: '2027-03-15' } })
    rerender(fenetre('2027-01-02'))
    expect([date(), validite()]).toEqual(['2027-01-02', '2027-03-15'])
  })

  it('une date saisie ne bouge plus', () => {
    const { rerender } = render(fenetre(OUVERTURE))
    fireEvent.change(document.querySelector('#devis-date')!, { target: { value: '2026-12-30' } })
    rerender(fenetre('2027-01-02'))
    expect(date()).toBe('2026-12-30')
  })
})
