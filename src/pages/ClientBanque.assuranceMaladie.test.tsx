import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useEffect } from 'react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ClientBanque from './ClientBanque'
import { ModulesFournis } from '../context/ModulesOuverts'
import {
  ARRIVEE_SUR_L_ASSURANCE_MALADIE, LIEN_DU_CREDIT, LIEN_VERS_L_ASSURANCE_MALADIE, PHRASE_DU_CREDIT_DE_L_ASSURANCE_MALADIE,
  SENS_SANS_JUSTIFICATIF_DU_CREDIT,
} from '../lib/assuranceMaladieDansMaBanque'
import { motsDuCabinet } from '../lib/espaceVentes'
import type { MouvementDuClient } from '../lib/banqueClient'

// L'ASSURANCE MALADIE ATTEINTE D'UN GESTE DANS « MA BANQUE » (relecture du 04/12/2026). Ce que ces cas gardent :
//  1. un dossier de santé : le lien en tête, qui pose le focus sur le titre des paiements, placé dans le bloc de l'ancre ;
//  2. hors de la santé, ou le module fermé : ni lien ni phrase ;
//  3. l'arrivée demandée par l'état de navigation (« Mes pièces ») : le focus sur le titre, puis l'état effacé ;
//  4. la fiche d'un crédit que son libellé dit de l'assurance maladie : la phrase et son lien ; un autre crédit, rien.
// Les trois sections sont remplacées : la première par son seul titre (le composant a ses tests). Données FICTIVES.

const faux = vi.hoisted(() => ({
  codeNaf: '86.90E' as string | null | undefined,
  ecritures: [] as string[],
  rpcs: [] as string[],
  tables: {} as Record<string, Record<string, unknown>[]>,
}))

vi.mock('../components/PaiementsAssuranceMaladie', () => ({
  default: () => (
    <section aria-labelledby="paiements-am-titre">
      <h3 id="paiements-am-titre" tabIndex={-1}>Paiements de l’assurance maladie</h3>
    </section>
  ),
}))
vi.mock('../components/FactureAssuranceMaladie', () => ({ default: () => null }))
vi.mock('../components/DuContrePaye', () => ({ default: () => null }))
vi.mock('../lib/codeNafDuDossierLecture', () => ({ useCodeNafDuDossier: () => faux.codeNaf }))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ dossierActifId: 'd1', session: { user: { id: 'u-client' }, access_token: 'jeton-fictif' } }),
}))

vi.mock('../lib/supabase', async () => {
  const { filtrer, predicatEq } = await import('../test/filtresPostgrest')
  return {
    supabase: {
      rpc: (nom: string) => {
        if (nom === 'droits_sur_le_dossier') {
          return Promise.resolve({ data: { cabinet: false, membre: true, ventes: false, banque: true }, error: null })
        }
        faux.rpcs.push(nom)
        return Promise.resolve({ data: null, error: null })
      },
      from: (table: string) => {
        if (!(table in faux.tables)) throw new Error(`Table non attendue : ${table}`)
        const predicats: ((l: Record<string, unknown>) => boolean)[] = []
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        const c: Record<string, unknown> = {}
        const ecrire = (op: string) => () => { faux.ecritures.push(`${table} ${op}`); return c }
        Object.assign(c, {
          select: () => c,
          eq: (col: string, v: unknown) => { predicats.push(predicatEq(col, v)); return c },
          order: () => c,
          range: (d: number, f: number) => { debut = d; fin = f; return c },
          insert: ecrire('insert'), update: ecrire('update'), delete: ecrire('delete'), upsert: ecrire('upsert'),
          then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => Promise.resolve().then(() => {
            const toutes = filtrer(faux.tables[table], predicats)
            return { data: toutes.slice(debut, Math.min(fin + 1, toutes.length)), error: null, count: toutes.length }
          }).then(suite, echec),
        })
        return c
      },
    },
  }
})

const mouvement = (o: Partial<MouvementDuClient>): MouvementDuClient => ({
  id: 'l0', dossier_id: 'd1', date: '2026-03-15', libelle: 'VIR FICTIF', montant: 100, statut: 'non_rapprochee', piece_id: null,
  cotisation_id: null, categorie_id: null, emprunt_id: null, ventilee: false, reglement_groupe: false, compte_bilan: null,
  declaration_tva_id: null, prelevement_personnel: false, encaissements_de_factures: false, created_at: '2026-03-20T08:00:00Z',
  compte_bancaire_id: 'P', ...o,
})

beforeEach(() => {
  Object.assign(faux, { codeNaf: '86.90E', ecritures: [], rpcs: [] })
  faux.tables = {
    lignes_bancaires: [
      { ...mouvement({ id: 'l1', libelle: 'VIR CPAM DE PARIS 260312', montant: 245.3 }) },
      { ...mouvement({ id: 'l2', libelle: 'VIR M. FICTIF HONORAIRES', montant: 60, date: '2026-03-16' }) },
    ],
    justificatifs_proposes: [], precisions_mouvements: [], reglements_groupes: [], pieces: [],
    controles_releves_bancaires: [], factures_emises: [], encaissements_factures: [],
  }
})
afterEach(() => {
  expect(faux.ecritures, 'aucune écriture directe d’une table').toEqual([])
  expect(faux.rpcs, 'aucun geste').toEqual([])
})

// L'état de navigation, tel que la route le porte après le montage (l'arrivée l'efface).
let etatVu: unknown = 'jamais lu'
function EtatDeNavigation() {
  const etat = useLocation().state
  useEffect(() => { etatVu = etat }, [etat])
  return null
}

async function monter(entree: string | { pathname: string; state: unknown } = '/ma-banque', modules?: 'socle') {
  etatVu = 'jamais lu'
  const ecran = <MemoryRouter initialEntries={[entree]}><ClientBanque /><EtatDeNavigation /></MemoryRouter>
  render(modules === 'socle' ? <ModulesFournis etat={{ etat: 'lus', ouverts: [] }}>{ecran}</ModulesFournis> : ecran)
  await screen.findByRole('heading', { name: 'Ma banque' })
  await act(async () => {})
}
const titre = () => document.getElementById('paiements-am-titre')
const ligne = (libelle: string) => screen.getByText(libelle).closest('tr') as HTMLElement
async function ouvrir(libelle: string) {
  await act(async () => { fireEvent.click(within(ligne(libelle)).getByRole('button', { name: 'Ouvrir' })) })
}

describe('« Ma banque » : l’assurance maladie atteinte d’un geste', () => {
  it('un dossier de santé : le lien en tête mène au titre des paiements, dans le bloc de l’ancre', async () => {
    await monter()
    const lien = await screen.findByRole('button', { name: LIEN_VERS_L_ASSURANCE_MALADIE })
    // Le lien vient avant le relevé : en tête de l'écran.
    expect(lien.compareDocumentPosition(screen.getByText('VIR CPAM DE PARIS 260312')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(document.getElementById('assurance-maladie')?.contains(titre())).toBe(true)
    act(() => { fireEvent.click(lien) })
    expect(document.activeElement).toBe(titre())
  })

  it('hors de la santé : ni lien, ni phrase dans la fiche du crédit', async () => {
    faux.codeNaf = '62.01Z'
    await monter()
    expect(screen.queryByRole('button', { name: LIEN_VERS_L_ASSURANCE_MALADIE })).toBeNull()
    await ouvrir('VIR CPAM DE PARIS 260312')
    expect(screen.queryByText(PHRASE_DU_CREDIT_DE_L_ASSURANCE_MALADIE, { exact: false })).toBeNull()
    expect(screen.queryByRole('button', { name: LIEN_DU_CREDIT })).toBeNull()
  })

  it('le module fermé au cabinet : ni lien, ni phrase', async () => {
    await monter('/ma-banque', 'socle')
    expect(screen.queryByRole('button', { name: LIEN_VERS_L_ASSURANCE_MALADIE })).toBeNull()
    await ouvrir('VIR CPAM DE PARIS 260312')
    expect(screen.queryByRole('button', { name: LIEN_DU_CREDIT })).toBeNull()
  })

  it('l’arrivée demandée par « Mes pièces » : le focus sur le titre des paiements, puis l’état effacé', async () => {
    await monter({ pathname: '/ma-banque', state: ARRIVEE_SUR_L_ASSURANCE_MALADIE })
    expect(document.activeElement).toBe(titre())
    expect(etatVu).toBeNull()
  })

  it('l’arrivée tient à la présence des sections, non au code NAF : sections montées sans le lien, le focus arrive', async () => {
    faux.codeNaf = '62.01Z'
    await monter({ pathname: '/ma-banque', state: ARRIVEE_SUR_L_ASSURANCE_MALADIE })
    expect(screen.queryByRole('button', { name: LIEN_VERS_L_ASSURANCE_MALADIE })).toBeNull()
    expect(document.activeElement).toBe(titre())
    expect(etatVu).toBeNull()
  })

  it('sans demande d’arrivée, le focus ne bouge pas', async () => {
    await monter()
    expect(document.activeElement).not.toBe(titre())
  })

  it('la fiche d’un crédit de l’assurance maladie : la phrase tutoyée et son lien ; un autre crédit, rien', async () => {
    await monter()
    await ouvrir('VIR CPAM DE PARIS 260312')
    const note = screen.getByRole('note')
    expect(note.textContent).toContain(PHRASE_DU_CREDIT_DE_L_ASSURANCE_MALADIE)
    expect(motsDuCabinet(note.textContent ?? '')).toEqual([])
    // Le crédit reconnu ne reçoit plus l'invitation à envoyer une facture ou un reçu, que la phrase contredirait.
    expect(screen.queryByText(/envoie-le ici/)).toBeNull()
    expect(screen.queryByText(/Si tu as sa facture ou son reçu/)).toBeNull()
    expect(screen.getByText(SENS_SANS_JUSTIFICATIF_DU_CREDIT, { exact: false })).toBeTruthy()
    act(() => { fireEvent.click(within(note).getByRole('button', { name: LIEN_DU_CREDIT })) })
    expect(document.activeElement).toBe(titre())

    await ouvrir('VIR M. FICTIF HONORAIRES')
    expect(screen.queryByRole('button', { name: LIEN_DU_CREDIT })).toBeNull()
    // Un autre crédit garde l'invitation d'ordinaire.
    expect(screen.getByText(/Si tu as sa facture ou son reçu, envoie-le ici/)).toBeTruthy()
  })
})
