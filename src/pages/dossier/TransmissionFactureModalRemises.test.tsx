import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TransmissionFactureModal from './TransmissionFactureModal'
import { facture as factureCii, ligne } from '../../test/facturesCii'
import { factureEnBase, fauxTables, ligneEnBase, poserLesTables } from '../../test/acomptesFactures'
import { ACCES_EN_COURS } from '../../lib/auteursVentes'
import type { Ligne } from '../../test/filtresPostgrest'

// LA REMISE D'UNE LIGNE DANS LA FENÊTRE DE TRANSMISSION (RL5 bis, 09/12/2026). Avant le clic, la fenêtre juge la facture comme
// les fonctions qui la transmettent (`refusDuCii`) ; celles-ci lisent la remise de chaque ligne sous leur constante jumelle
// (RL4), la fenêtre sous `REMISES_DES_LIGNES_PREVUES`, dont ces cas jouent les deux états (un accesseur). Baissé : la lecture
// d'hier, au caractère près. Levé : la remise lue, une facture remisée jugée transmissible, et une ligne rendue sans sa remise
// ne se juge pas. Le faux client ne rend que les colonnes demandées que la ligne porte (src/test/acomptesFactures.ts). FICTIF.
const drapeau = vi.hoisted(() => ({ remises: false }))
vi.mock('../../lib/remiseParLigne', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/remiseParLigne')>()),
  get REMISES_DES_LIGNES_PREVUES() { return drapeau.remises },
}))
vi.mock('../../lib/devis', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../lib/devis')>()), ACOMPTES_PREVUS: false }))
vi.mock('../../lib/supabase', async () => ({ supabase: (await import('../../test/acomptesFactures')).fauxClient }))

// 1 000 € HT remisés de 100 € : l'en-tête, net, vaut 900 € HT (la base le tient, `garder_montants_a_la_validation`).
const REMISEE = ligne({ ordre: 1, designation: 'Mission d’aménagement', prix_unitaire_ht: 1000, remise_centimes: 10_000, remise_motif: 'Remise de fidélité' })
const FACTURE = factureCii([REMISEE], { id: 'fin', numero: 'F2026-0007' })

const LECTURE_D_HIER = 'facture_lignes: ordre, designation, quantite, prix_unitaire_ht, taux_tva, unite, reference'
const REFUS_DES_MONTANTS = 'Les montants enregistrés de la facture ne se retrouvent pas dans ses lignes : elle ne peut pas être transmise telle quelle.'

function tables(ligneEnRegistre: Ligne): Record<string, Ligne[]> {
  return {
    factures_emises: [factureEnBase({ id: 'fin', numero: 'F2026-0007', date_emission: '2026-09-15' })],
    facture_lignes: [ligneEnRegistre],
    devis_factures: [],
    devis: [],
    transmissions_factures: [],
    statuts_factures_recus: [],
    facture_superpdp_events: [],
  }
}

// La ligne telle que la base la garde après la 42 (sa remise posée), ou avant elle (aucune des deux colonnes).
const AVEC_SA_REMISE = ligneEnBase({ id: 'l1', facture_id: 'fin', ...REMISEE })
const SANS_LES_COLONNES = (() => {
  const { remise_centimes: _r, remise_motif: _m, ...reste } = AVEC_SA_REMISE
  return reste
})()

function monter() {
  render(<TransmissionFactureModal espace="cabinet" acces={ACCES_EN_COURS} dossierId="d1" facture={FACTURE} statutTva="redevable"
    articleExoneration={null} numeroTvaAttribue={false} onClose={() => {}} onUpdated={() => {}} />)
}

beforeEach(() => {
  fauxTables.invoke = (nom) => Promise.resolve(nom === 'plateforme-agreee'
    ? { data: { connexion: null }, error: null }
    : { data: { configured: true }, error: null })
})
afterEach(() => { cleanup(); drapeau.remises = false })

describe('TransmissionFactureModal — la remise d’une ligne (RL5 bis)', () => {
  it('drapeau baissé : la lecture des lignes d’hier, au caractère près — une remise en base n’est pas lue, et l’en-tête net ne s’y retrouve pas', async () => {
    poserLesTables(tables(AVEC_SA_REMISE))
    monter()
    expect(await screen.findByText(REFUS_DES_MONTANTS)).toBeTruthy()
    expect(fauxTables.demandes.filter((d) => d.startsWith('facture_lignes:'))).toEqual([LECTURE_D_HIER])
  })

  it('drapeau levé : la remise lue avec la ligne, et la facture remisée jugée comme la fonction la jugera — transmissible', async () => {
    drapeau.remises = true
    poserLesTables(tables(AVEC_SA_REMISE))
    monter()
    expect(await screen.findByRole('button', { name: 'Envoyer par Super PDP' })).toBeTruthy()
    expect(document.body.textContent).not.toContain(REFUS_DES_MONTANTS)
    expect(fauxTables.demandes.filter((d) => d.startsWith('facture_lignes:'))).toEqual([`${LECTURE_D_HIER}, remise_centimes, remise_motif`])
  })

  it('drapeau levé, une ligne rendue sans sa remise : la lecture se dit ratée, rien n’est proposé', async () => {
    drapeau.remises = true
    poserLesTables(tables(SANS_LES_COLONNES))
    monter()
    expect(await screen.findByText(/^Les lignes de la facture n’ont pas pu être lues \(la remise d’une ligne n’est pas lue\)\. On ne sait donc pas/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Envoyer par Super PDP' })).toBeNull()
  })
})
