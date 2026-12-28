// Les mots de la base, ses montants au format de l'écran (`montantsDesRefus.ts`).
import { montantsAuFormatDeLApplication as auFormat } from '../../lib/montantsDesRefus'
import { CABINET_DU_DOSSIER } from '../../test/mentionsFigees'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SANS_ACOMPTE, acompteDeLaFacture, type AcompteDeLaFacture } from '../../lib/acomptesDesFactures'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FactureFormModal from './FactureFormModal'
import { NON_BASCULE } from '../../test/factures'
import { MOTS_DES_REMISES, MOTS_DE_LA_SAISIE, REMISE_HORS_DE_LA_CHAINE_D_UN_DEVIS } from '../../lib/remiseParLigne'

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

// Une facture tirée d'un devis SANS acompte (RL5 bis) : son seul lien de `devis_factures` porte le rôle « finale », et la lecture
// des acomptes la dit « finale » — ce que la garde `garder_remises_des_lignes` refuse (« un lien de devis_factures la cite »).
const TIREE_D_UN_DEVIS: AcompteDeLaFacture = acompteDeLaFacture({
  dossierId: 'd1', etat: 'lue', mode: 'tresorerie',
  devis: [{ id: 'dv1', numero: 'D2026-0001', lignes: [{ designation: 'Mission', quantite: 1, prix_unitaire_ht: 1000, taux_tva: 20 }] }],
  liens: [{ id: 'l1', devis_id: 'dv1', facture_id: 'ff1', cree_le: '2026-10-20T08:00:00Z', role: 'finale' }],
  factures: [{ id: 'ff1', numero: null, statut: 'brouillon', type: 'facture', date_emission: '2026-10-20', montant_ttc: 1200, acompte: false, facture_origine_id: null }],
  lignes: [], versements: [], lignesDesFinales: [],
}, 'ff1')

function monter(acompte: AcompteDeLaFacture = SANS_ACOMPTE) {
  faux.appels = []
  render(
    <FactureFormModal acompte={acompte} modelesDeNumerotation={null} facturesDeLaSerie={[]} reglageDesVentes={NON_BASCULE} espace="cabinet"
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

  // facture-form#1 (relecture du 26/12/2026) : l'aperçu de transmission jugeait les lignes SANS leur remise contre un en-tête
  // net de remise, et disait la facture « ne se retrouve pas dans ses lignes ».
  it('une remise de ligne ne rend pas la facture « non transmissible » : l’aperçu juge les lignes avec leur remise', () => {
    monter()
    fireEvent.change(remise(), { target: { value: '10' } })
    fireEvent.change(motif(), { target: { value: 'Fidélité' } })
    expect(document.body.textContent).not.toContain('ne se retrouvent pas dans ses lignes')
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
    expect(document.querySelector('[data-refus="remise"]')?.textContent).toBe(auFormat(MOTS_DES_REMISES.depasse(1, '100,00', '99,99')))
    expect(valider().disabled).toBe(true)
  })

  // LE REFUS SUIT LA LIGNE AFFICHÉE (relecture adverse des factures émises, 12/12/2026) : les refus étaient numérotés sur les
  // lignes qui PARTENT ; une ligne vide avant une ligne remisée, et le refus disait « Ligne 1 » de la ligne affichée en 2. Il se
  // dit désormais contre sa ligne, sous les mots du module, et le résumé sous les lignes la nomme par son rang affiché.
  it('une ligne vide avant la ligne remisée : le refus se dit contre la ligne 2, et le résumé la nomme « Ligne 2 »', () => {
    monter()
    fireEvent.click(screen.getByRole('button', { name: '+ Ligne' }))
    const [premiere, seconde] = document.querySelectorAll('tbody tr')
    const champs = seconde.querySelectorAll('input')
    fireEvent.change(champs[0], { target: { value: 'Séance' } })
    fireEvent.change(champs[1], { target: { value: '3' } })
    fireEvent.change(champs[2], { target: { value: '33.33' } })
    // La ligne affichée en 1 se vide : elle ne part pas.
    fireEvent.change(premiere.querySelectorAll('input')[0], { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Remise, ligne 2'), { target: { value: '5' } })
    expect(document.querySelector('[data-refus="remise"]')?.textContent).toBe(MOTS_DES_REMISES.ensemble(2))
    expect(seconde.querySelector('[data-refus-de-la-ligne="remise"]')?.textContent).toBe(MOTS_DES_REMISES.ensemble(2))
    expect(premiere.querySelector('[data-refus-de-la-ligne="remise"]')).toBeNull()
    expect(valider().disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Motif de la remise, ligne 2'), { target: { value: 'Geste' } })
    expect(document.querySelector('[data-refus-de-la-ligne="remise"]')).toBeNull()
    expect(document.querySelector('[data-refus="remise"]')).toBeNull()
  })

  it('une saisie qui ne fait pas un montant se dit aussi contre sa ligne affichée', () => {
    monter()
    fireEvent.click(screen.getByRole('button', { name: '+ Ligne' }))
    const [premiere, seconde] = document.querySelectorAll('tbody tr')
    const champs = seconde.querySelectorAll('input')
    fireEvent.change(champs[0], { target: { value: 'Séance' } })
    fireEvent.change(champs[1], { target: { value: '1' } })
    fireEvent.change(champs[2], { target: { value: '50' } })
    fireEvent.change(premiere.querySelectorAll('input')[0], { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Remise, ligne 2'), { target: { value: '1.234' } })
    fireEvent.change(screen.getByLabelText('Motif de la remise, ligne 2'), { target: { value: 'Geste' } })
    expect(seconde.querySelector('[data-refus-de-la-ligne="remise"]')?.textContent).toBe(MOTS_DE_LA_SAISIE.euros(2))
    expect(document.querySelector('[data-refus="remise"]')?.textContent).toBe(MOTS_DE_LA_SAISIE.euros(2))
  })

  it('deux lignes refusées : chacune dit le sien contre elle, le résumé dit le premier que la base opposerait', () => {
    monter()
    fireEvent.click(screen.getByRole('button', { name: '+ Ligne' }))
    const [premiere, seconde] = document.querySelectorAll('tbody tr')
    const champs = seconde.querySelectorAll('input')
    fireEvent.change(champs[0], { target: { value: 'Frais' } })
    fireEvent.change(champs[1], { target: { value: '1' } })
    fireEvent.change(champs[2], { target: { value: '10' } })
    // Ligne 1 : une remise plus forte que la ligne (la garde) ; ligne 2 : une remise sans motif (la forme, que la base juge d'abord).
    fireEvent.change(remise(), { target: { value: '100' } })
    fireEvent.change(motif(), { target: { value: 'Erreur' } })
    fireEvent.change(screen.getByLabelText('Remise, ligne 2'), { target: { value: '1' } })
    expect(premiere.querySelector('[data-refus-de-la-ligne="remise"]')?.textContent).toBe(auFormat(MOTS_DES_REMISES.depasse(1, '100,00', '99,99')))
    expect(seconde.querySelector('[data-refus-de-la-ligne="remise"]')?.textContent).toBe(MOTS_DES_REMISES.ensemble(2))
    expect(document.querySelector('[data-refus="remise"]')?.textContent).toBe(MOTS_DES_REMISES.ensemble(2))
  })
})

describe('FactureFormModal — la remise d’une ligne sur la chaîne d’un devis (RL5 bis)', () => {
  it('une facture tirée d’un devis sans acompte se lit « finale » : son lien de devis_factures la désigne', () => {
    expect(TIREE_D_UN_DEVIS.etat).toBe('finale')
  })

  it('les mots de l’avis sont ceux du refus de la base, sans le numéro d’une ligne', () => {
    expect(REMISE_HORS_DE_LA_CHAINE_D_UN_DEVIS.endsWith(MOTS_DES_REMISES.devis(1).replace('Ligne 1 : ', ''))).toBe(true)
  })

  it('drapeau levé : ni colonne « Remise » ni saisie, l’avis dit pourquoi avant tout clic', () => {
    drapeau.remises = true
    monter(TIREE_D_UN_DEVIS)
    expect(screen.queryByLabelText('Remise, ligne 1')).toBeNull()
    expect(document.querySelector('[data-remise-hors-du-devis]')?.textContent).toBe(REMISE_HORS_DE_LA_CHAINE_D_UN_DEVIS)
  })

  it('drapeau levé, une facture hors d’un devis : la colonne, et aucun avis', () => {
    drapeau.remises = true
    monter()
    expect(remise()).toBeTruthy()
    expect(document.querySelector('[data-remise-hors-du-devis]')).toBeNull()
  })

  it('drapeau baissé, la même facture tirée d’un devis : aucun avis, comme hier', () => {
    monter(TIREE_D_UN_DEVIS)
    expect(document.querySelector('[data-remise-hors-du-devis]')).toBeNull()
    expect(screen.queryByLabelText('Remise, ligne 1')).toBeNull()
  })
})
