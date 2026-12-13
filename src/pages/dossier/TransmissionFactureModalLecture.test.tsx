import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TransmissionFactureModal from './TransmissionFactureModal'
import { facture as factureCii, ligne } from '../../test/facturesCii'
import { factureEnBase, fauxTables, ligneEnBase, poserLesTables } from '../../test/acomptesFactures'
import { ACCES_EN_COURS } from '../../lib/auteursVentes'
import type { FactureEmise } from '../../lib/types'
import type { Ligne } from '../../test/filtresPostgrest'

// UNE LECTURE RATÉE DANS LA FENÊTRE DE TRANSMISSION (PRAT3-Q1, 02/12/2026) : le message de la base remplaçait la phrase qui dit
// ce qui n'a pas pu être lu (« permission refusée. On ne sait donc pas si elle est déjà partie »). Au cabinet, la phrase d'abord,
// le message entre parenthèses ; au client, la phrase seule, le message en infobulle (PRAT-Q1). Le faux client APPLIQUE les
// filtres (src/test/acomptesFactures.ts). Données FICTIVES.
// Les acomptes hors du jeu : leurs lectures (et leurs refus) se jouent dans TransmissionFactureModalAcompte.test.tsx.
vi.mock('../../lib/devis', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../lib/devis')>()), ACOMPTES_PREVUS: false }))
vi.mock('../../lib/supabase', async () => ({ supabase: (await import('../../test/acomptesFactures')).fauxClient }))

const PRESTATION = ligne({ ordre: 1, designation: 'Mission d’aménagement', prix_unitaire_ht: 1000 })
const FACTURE = factureCii([PRESTATION], { id: 'fin', numero: 'F2026-0007' })
const AVOIR = factureCii([PRESTATION], { id: 'av1', numero: 'A2026-0001', type: 'avoir', facture_origine_id: 'a1' })

function tables(): Record<string, Ligne[]> {
  return {
    factures_emises: [
      factureEnBase({ id: 'fin', numero: 'F2026-0007', date_emission: '2026-09-15' }),
      factureEnBase({ id: 'a1', numero: 'F2026-0003', date_emission: '2026-09-01' }),
      factureEnBase({ id: 'av1', numero: 'A2026-0001', date_emission: '2026-09-20', type: 'avoir', facture_origine_id: 'a1' }),
    ],
    facture_lignes: [
      ligneEnBase({ id: 'l1', facture_id: 'fin', ...PRESTATION }),
      ligneEnBase({ id: 'l2', facture_id: 'av1', ...PRESTATION }),
    ],
    devis_factures: [],
    devis: [],
    transmissions_factures: [],
    statuts_factures_recus: [],
    facture_superpdp_events: [],
  }
}

function monter(espace: 'cabinet' | 'client', facture: FactureEmise = FACTURE) {
  render(espace === 'cabinet'
    ? <TransmissionFactureModal espace="cabinet" acces={ACCES_EN_COURS} dossierId="d1" facture={facture} statutTva="redevable"
        articleExoneration={null} numeroTvaAttribue={false} onClose={() => {}} onUpdated={() => {}} />
    : <TransmissionFactureModal espace="client" dossierId="d1" facture={facture} statutTva="redevable"
        articleExoneration={null} numeroTvaAttribue={false} onClose={() => {}} onUpdated={() => {}} />)
}

beforeEach(() => {
  fauxTables.invoke = (nom) => Promise.resolve(nom === 'plateforme-agreee'
    ? { data: { connexion: null }, error: null }
    : { data: { configured: true }, error: null })
})
afterEach(cleanup)

describe('TransmissionFactureModal — une lecture ratée dit d’abord ce qui n’a pas pu être lu (PRAT3-Q1)', () => {
  it('au cabinet, les lignes illisibles : la phrase, puis le message de la base entre parenthèses', async () => {
    poserLesTables(tables(), { facture_lignes: 'permission refusée' })
    monter('cabinet')
    expect(await screen.findByText(/^Les lignes de la facture n’ont pas pu être lues \(permission refusée\)\. On ne sait donc pas/)).toBeTruthy()
  })

  it('au client, les lignes illisibles : la phrase seule, le message en infobulle', async () => {
    poserLesTables(tables(), { facture_lignes: 'permission refusée' })
    monter('client')
    const phrase = await screen.findByText(/^Les lignes de la facture n’ont pas pu être lues\. On ne sait donc pas/)
    expect(phrase.getAttribute('title')).toBe('permission refusée')
    expect(document.body.textContent).not.toContain('permission refusée')
  })

  it('les transmissions illisibles : la phrase, puis le motif au cabinet ; la phrase seule au client', async () => {
    poserLesTables(tables(), { transmissions_factures: 'permission refusée' })
    monter('cabinet')
    expect(await screen.findByText(
      /^Les transmissions de la facture n’ont pas pu être lues en entier \(lecture interrompue après 0 ligne : la base n’a pas rendu la suite de la liste, code inconnu\)\. On ne sait donc pas/,
    )).toBeTruthy()
    cleanup()
    monter('client')
    const phrase = await screen.findByText(/^Les transmissions de la facture n’ont pas pu être lues en entier\. On ne sait donc pas/)
    expect(phrase.getAttribute('title')).toBe('lecture interrompue après 0 ligne : la base n’a pas rendu la suite de la liste, code inconnu')
    expect(document.body.textContent).not.toContain('permission refusée')
  })

  it('au cabinet, la facture que l’avoir corrige illisible : la phrase, puis le message', async () => {
    poserLesTables(tables(), { factures_emises: 'permission refusée' })
    monter('cabinet', AVOIR)
    expect(await screen.findByText(/^La facture que l’avoir corrige n’a pas pu être lue \(permission refusée\)\./)).toBeTruthy()
  })

  it('au cabinet, l’historique de Super PDP illisible : la phrase, puis le message', async () => {
    poserLesTables(tables(), { facture_superpdp_events: 'permission refusée' })
    monter('cabinet', { ...FACTURE, superpdp_invoice_id: 42 })
    expect(await screen.findByText(/^L'historique de Super PDP n'a pas pu être lu \(permission refusée\)\. On ne peut donc pas/)).toBeTruthy()
  })

  it('au client, l’historique de Super PDP illisible : la phrase seule, le message en infobulle', async () => {
    poserLesTables(tables(), { facture_superpdp_events: 'permission refusée' })
    monter('client', { ...FACTURE, superpdp_invoice_id: 42 })
    const phrase = await screen.findByText(/^L'historique de Super PDP n'a pas pu être lu\. On ne peut donc pas/)
    expect(phrase.getAttribute('title')).toBe('permission refusée')
    expect(document.body.textContent).not.toContain('permission refusée')
  })
})

// RELECTURE ADVERSE DU CÂBLAGE (12/12/2026) : les statuts lus sur la plateforme du client, illisibles, disaient au client le
// motif de la base dans la phrase (« … en entier (lecture interrompue après 0 ligne : … code 42501) ») ; et l'historique
// vide de Super PDP tutoyait le cabinet (« actualise dans quelques instants »).
describe('TransmissionFactureModal — les statuts illisibles et l’historique vide, dans les mots de chaque espace', () => {
  it('les statuts illisibles : le motif au cabinet ; au client, la phrase seule, le motif en infobulle', async () => {
    poserLesTables(tables(), { statuts_factures_recus: { message: 'permission refusée', code: '42501' } })
    monter('cabinet')
    expect(await screen.findByText(
      /^Les statuts de la facture lus sur la plateforme du client n’ont pas pu être lus en entier \(lecture interrompue après 0 ligne : la base n’a pas rendu la suite de la liste, code 42501\)\. On ne sait donc pas si l’acheteur l’a refusée/,
    )).toBeTruthy()
    cleanup()
    monter('client')
    const phrase = await screen.findByText(/n’ont pas pu être lus en entier\. On ne sait donc pas si l’acheteur l’a refusée/)
    expect(phrase.getAttribute('title')).toBe('lecture interrompue après 0 ligne : la base n’a pas rendu la suite de la liste, code 42501')
    expect(document.body.textContent).not.toContain('code 42501')
  })

  it('l’historique de Super PDP vide : « actualisez » au cabinet, « actualise » au client', async () => {
    poserLesTables(tables())
    monter('cabinet', { ...FACTURE, superpdp_invoice_id: 42 })
    expect(await screen.findByText('Aucun événement pour l’instant : actualisez dans quelques instants.')).toBeTruthy()
    cleanup()
    monter('client', { ...FACTURE, superpdp_invoice_id: 42 })
    expect(await screen.findByText('Aucun événement pour l’instant : actualise dans quelques instants.')).toBeTruthy()
  })
})
