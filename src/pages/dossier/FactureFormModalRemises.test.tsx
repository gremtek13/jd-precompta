import { CABINET_DU_DOSSIER } from '../../test/mentionsFigees'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SANS_ACOMPTE } from '../../lib/acomptesDesFactures'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FactureFormModal from './FactureFormModal'
import { NON_BASCULE } from '../../test/factures'
import { MOTS_DES_REMISES } from '../../lib/remiseParLigne'

// LA REMISE D'UNE LIGNE DANS LE FORMULAIRE D'UNE FACTURE (RL3, docs/conceptions/68-remise-par-ligne.md). Le drapeau
// `REMISES_DES_LIGNES_PREVUES` joue ses deux états : baissé, aucune colonne et la ligne d'hier au caractère près ; levé, la
// colonne, le montant d'un pourcentage dit avant le clic (RL-Q1 (A)), le motif exigé (RL-Q2 (A)) et le refus de la base dit
// avant le clic, sous ses mots. Données FICTIVES.

const drapeau = vi.hoisted(() => ({ remises: false }))
vi.mock('../../lib/remiseParLigne', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/remiseParLigne')>()),
  get REMISES_DES_LIGNES_PREVUES() { return drapeau.remises },
}))
vi.mock('../../lib/mentionsFigees', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/mentionsFigees')>()), MENTIONS_FIGEES_EXPORTEES: false,
}))

const faux = vi.hoisted(() => ({ appels: [] as { nom: string; args: Record<string, unknown> }[] }))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (nom: string, args: Record<string, unknown>) => {
      faux.appels.push({ nom, args })
      return new Promise(() => {})
    },
    from: (table: string) => {
      if (table === 'articles' || table === 'contacts') {
        const vide = { select: () => vide, eq: () => vide, order: () => vide, range: () => Promise.resolve({ data: [], error: null, count: 0 }) }
        return vide
      }
      throw new Error(`Table non attendue dans ce test : ${table}`)
    },
  },
}))

function monter() {
  faux.appels = []
  render(
    <FactureFormModal acompte={SANS_ACOMPTE} modelesDeNumerotation={null} facturesDeLaSerie={[]} reglageDesVentes={NON_BASCULE} espace="cabinet"
      dossierId="d1" dossierNom="Cabinet de test" dossierSiret={null} dossierAdresse={null} statutTva="redevable" articleExoneration={null}
      numeroTvaAttribue={false} tvaSurDebits={false} facture={null}
      onAdresseUpdated={() => {}} mandataire={CABINET_DU_DOSSIER} missionsDuDossier={null} onClose={() => {}} onSaved={() => {}}
    />,
  )
  fireEvent.change(document.querySelector('#tiers-nom')!, { target: { value: 'Client SARL' } })
  const champs = document.querySelectorAll('tbody tr')[0].querySelectorAll('input')
  fireEvent.change(champs[0], { target: { value: 'Séance' } })
  fireEvent.change(champs[1], { target: { value: '3' } })
  fireEvent.change(champs[2], { target: { value: '33.33' } })
}

const valider = () => screen.getByRole('button', { name: 'Valider la facture' }) as HTMLButtonElement
const remise = () => screen.getByLabelText('Remise, ligne 1')
const motif = () => screen.getByLabelText('Motif de la remise, ligne 1')
const envoi = () => faux.appels[0].args as { p_facture: Record<string, unknown>; p_lignes: Record<string, unknown>[] }

beforeEach(() => { drapeau.remises = false })
afterEach(cleanup)

describe('FactureFormModal — la remise d’une ligne, drapeau baissé', () => {
  it('aucune colonne « Remise », et la ligne part sans aucune clé de remise, comme hier', async () => {
    monter()
    expect(screen.queryByText('Remise', { selector: 'th' })).toBeNull()
    expect(screen.queryByLabelText('Remise, ligne 1')).toBeNull()
    await act(async () => { valider().click() })
    expect(envoi().p_lignes).toEqual([{ designation: 'Séance', quantite: 3, prix_unitaire_ht: 33.33, taux_tva: 20 }])
    expect(envoi().p_facture).toMatchObject({ montant_ht: 99.99, montant_tva: 20, montant_ttc: 119.99 })
  })
})

describe('FactureFormModal — la remise d’une ligne, drapeau levé', () => {
  beforeEach(() => { drapeau.remises = true })

  it('sans remise saisie, la ligne part sans clé de remise', async () => {
    monter()
    expect(screen.getByText('Remise', { selector: 'th' })).toBeTruthy()
    await act(async () => { valider().click() })
    expect(envoi().p_lignes).toEqual([{ designation: 'Séance', quantite: 3, prix_unitaire_ht: 33.33, taux_tva: 20 }])
  })

  it('un pourcentage montre son montant avant le clic, et seul ce montant part, l’en-tête net de la remise', async () => {
    monter()
    fireEvent.change(screen.getByLabelText('Remise en, ligne 1'), { target: { value: 'pourcentage' } })
    fireEvent.change(remise(), { target: { value: '10' } })
    fireEvent.change(motif(), { target: { value: 'Fidélité' } })
    // 10 % de 99,99 € : 10,00 € (999,9 centimes, arrondi).
    expect(document.querySelector('[data-remise-calculee]')!.textContent).toMatch(/soit 10,00/)
    await act(async () => { valider().click() })
    expect(envoi().p_lignes).toEqual([
      { designation: 'Séance', quantite: 3, prix_unitaire_ht: 33.33, taux_tva: 20, remise_centimes: 1000, remise_motif: 'Fidélité' },
    ])
    // 99,99 − 10,00 = 89,99 € HT ; TVA 18,00 € (17,998) ; TTC 107,99 €.
    expect(envoi().p_facture).toMatchObject({ montant_ht: 89.99, montant_tva: 18, montant_ttc: 107.99 })
  })

  it('une remise sans motif se refuse avant le clic, sous les mots de la base, et les deux boutons se ferment', async () => {
    monter()
    fireEvent.change(remise(), { target: { value: '5' } })
    const refus = document.querySelector('[data-refus="remise"]')
    expect(refus?.textContent).toBe(MOTS_DES_REMISES.ensemble(1))
    expect(valider().disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Enregistrer le brouillon' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(motif(), { target: { value: 'Geste commercial' } })
    expect(document.querySelector('[data-refus="remise"]')).toBeNull()
    expect(valider().disabled).toBe(false)
  })

  it('une remise plus forte que la ligne se refuse avant le clic, sous les mots de la base', () => {
    monter()
    fireEvent.change(remise(), { target: { value: '100' } })
    fireEvent.change(motif(), { target: { value: 'Erreur' } })
    expect(document.querySelector('[data-refus="remise"]')?.textContent).toBe(MOTS_DES_REMISES.depasse(1, '100,00', '99,99'))
    expect(valider().disabled).toBe(true)
  })
})
