import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../../test/ecrans'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import type { LectureDeLaFiche } from '../../lib/ficheDesComptesBancairesLecture'
import type { CompteDuReleve } from '../../lib/importParCompte'
import type { LectureDesSoldesDOuverture } from '../../lib/soldeDOuvertureLecture'
import { messageErreur } from '../../lib/messageErreur'
import { COUPURE_AVANT_LA_REPONSE } from '../../lib/coupureDuReseau'

// LE SOLDE D'OUVERTURE D'UN COMPTE AJOUTÉ DANS LA CARTE « COMPTES BANCAIRES » (BANQUE-NEUF-Q1 (A), conception 72, § 6 ; lot 3) :
// ce qu'aucun calcul pur ne voit — le drapeau `SOLDE_D_OUVERTURE_PREVU` baissé (la vraie lecture : aucune requête, rien de dit),
// l'état dit avant le clic, le refus de la recomposition dit sans geste, la lecture partielle sans geste, la confirmation qui nomme
// le montant, le 512 et le compte de l'exploitant, le verrou (deux clics du même `act`, un seul appel) et la relecture. FICTIF.

const etat = vi.hoisted(() => ({ solde: false }))
const appels = vi.hoisted(() => ({ lire: vi.fn(), soldes: vi.fn(), ecrire: vi.fn(), from: vi.fn(), rpc: vi.fn() }))

vi.mock('../../lib/supabase', () => ({ supabase: { from: appels.from, rpc: appels.rpc } }))
vi.mock('../../lib/comptesBancaires', async (original) => {
  const reel = await original<typeof import('../../lib/comptesBancaires')>()
  return { ...reel, COMPTES_BANCAIRES_PREVUS: true }
})
vi.mock('../../lib/soldeDOuvertureDrapeau', () => ({ get SOLDE_D_OUVERTURE_PREVU() { return etat.solde } }))
vi.mock('../../lib/ficheDesComptesBancairesLecture', () => ({
  lireLaFiche: appels.lire, creerLeCompte: vi.fn(), corrigerLeCompte: vi.fn(), retirerLeCompte: vi.fn(),
}))
// Drapeau baissé, la VRAIE lecture ; levé, celle du test (la vraie demanderait une colonne que la base n'a pas encore).
vi.mock('../../lib/soldeDOuvertureLecture', async (original) => {
  const reel = await original<typeof import('../../lib/soldeDOuvertureLecture')>()
  return {
    ...reel,
    lireLesSoldesDOuverture: (dossierId: string) => (etat.solde ? appels.soldes(dossierId) : reel.lireLesSoldesDOuverture(dossierId)),
    ecrireLeSoldeDOuverture: appels.ecrire,
  }
})

import ComptesBancairesCard from './ComptesBancairesCard'

const PRINCIPAL: CompteDuReleve = { id: 'cb-p', libelle: 'Compte principal', principal: true, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: '2025-01-01', clos_le: null }
const AJOUTE: CompteDuReleve = { id: 'cb-2', libelle: 'Compte pro 2', principal: false, fin_d_identifiant: null, compte: '512100', compte_propre_depuis: '2026-01-01', ouvert_le: '2026-03-01', clos_le: null }

const fiche = (dossierId = 'd1'): LectureDeLaFiche => ({
  dossierId, etat: 'lue', comptes: [PRINCIPAL, AJOUTE], exercices: { etat: 'lus', annees: [] },
  usages: new Map([['cb-2', { mouvements: 3, releves: 1, ouvertures: 0, soldesDOuverture: 0, premiere: '2026-03-02', derniere: '2026-03-30' }]]),
})
const RELEVE = { compte_bancaire_id: 'cb-2', solde_initial: 1234.56, periode_debut: '2026-03-01', coherent: true }
const soldesLus = (o: Partial<Extract<LectureDesSoldesDOuverture, { etat: 'lue' }>> = {}): LectureDesSoldesDOuverture =>
  ({ dossierId: 'd1', etat: 'lue', releves: [RELEVE], datesDeLaReprise: [], brouillon: [], ...o })
const ECRITES = [
  { date: '2026-03-01', compte: '512100', sens: 'debit' as const, montant: 1234.56, libelle: "Solde d'ouverture du 512100 au 01/03/2026", compte_bancaire_ajoute_id: 'cb-2' },
  { date: '2026-03-01', compte: PLAN_PAR_DEFAUT.exploitant, sens: 'credit' as const, montant: 1234.56, libelle: "Solde d'ouverture du 512100 au 01/03/2026", compte_bancaire_ajoute_id: 'cb-2' },
]

const monter = () => render(<ComptesBancairesCard dossierId="d1" plan={PLAN_PAR_DEFAUT} mode="tresorerie" />)
const ligne = () => screen.getByTestId('compte-bancaire-cb-2')
const gesteDuSolde = () => within(ligne()).queryByRole('button', { name: /solde d’ouverture/ }) as HTMLButtonElement | null

beforeEach(() => {
  etat.solde = true
  appels.lire.mockReset().mockResolvedValue(fiche())
  appels.soldes.mockReset().mockResolvedValue(soldesLus())
  appels.ecrire.mockReset().mockResolvedValue({ ok: true })
  appels.from.mockReset()
  appels.rpc.mockReset()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})
afterEach(() => {
  etat.solde = false
  vi.restoreAllMocks()
})

describe('le solde d’ouverture d’un compte ajouté, dans la carte', () => {
  it('drapeau baissé : la vraie lecture ne demande rien, la ligne ne dit rien et n’offre aucun geste (la carte d’hier)', async () => {
    etat.solde = false
    monter()
    await waitFor(() => expect(screen.getByTestId('compte-bancaire-cb-2')).toBeDefined())
    expect(screen.queryByTestId('solde-d-ouverture-cb-2')).toBeNull()
    expect(screen.queryByTestId('soldes-d-ouverture-illisibles')).toBeNull()
    expect(gesteDuSolde()).toBeNull()
    expect(appels.from).not.toHaveBeenCalled()
    expect(appels.rpc).not.toHaveBeenCalled()
  })

  it('à écrire : dit avant le clic ; la confirmation nomme le jour, le montant, le 512 et le compte de l’exploitant ; deux clics, un appel ; relue', async () => {
    monter()
    await waitFor(() => expect(gesteDuSolde()).not.toBeNull())
    expect(screen.getByTestId('solde-d-ouverture-cb-2').textContent).toContain('entre au dossier le 01/03/2026')
    expect(screen.queryByTestId('solde-d-ouverture-cb-p')).toBeNull()
    appels.soldes.mockResolvedValue(soldesLus({ brouillon: ECRITES }))
    const bouton = gesteDuSolde() as HTMLButtonElement
    await act(async () => { fireEvent.click(bouton); fireEvent.click(bouton) })
    await waitFor(() => expect(appels.soldes).toHaveBeenCalledTimes(2))
    expect(appels.ecrire).toHaveBeenCalledTimes(1)
    const confirmation = vi.mocked(window.confirm).mock.calls[0][0] as string
    expect(confirmation).toContain('01/03/2026')
    expect(confirmation).toContain('512100')
    expect(confirmation).toContain(PLAN_PAR_DEFAUT.exploitant)
    expect(confirmation).toContain('un virement interne')
    expect(appels.ecrire.mock.calls[0][0]).toEqual({
      p_dossier_id: 'd1', p_compte_bancaire_id: 'cb-2',
      p_ecritures: ECRITES.map(({ compte, sens, montant, libelle }) => ({ compte, sens, montant, libelle })),
    })
    await waitFor(() => expect(screen.getByTestId('solde-d-ouverture-cb-2').textContent).toContain('à jour'))
    expect(gesteDuSolde()).toBeNull()
    expect(within(screen.getByTestId('comptes-bancaires')).getByText(/est écrit ✓/)).toBeDefined()
  })

  it('la confirmation refusée : rien ne part', async () => {
    vi.mocked(window.confirm).mockReturnValue(false)
    monter()
    await waitFor(() => expect(gesteDuSolde()).not.toBeNull())
    await act(async () => { fireEvent.click(gesteDuSolde() as HTMLButtonElement) })
    expect(appels.ecrire).not.toHaveBeenCalled()
  })

  it('le refus de la recomposition se dit avant le clic, sans geste (aucun relevé qui boucle ce jour)', async () => {
    appels.soldes.mockResolvedValue(soldesLus({ releves: [{ ...RELEVE, coherent: false }] }))
    monter()
    await waitFor(() => expect(screen.getByTestId('solde-d-ouverture-cb-2').textContent).toContain('Aucun relevé contrôlé'))
    expect(gesteDuSolde()).toBeNull()
  })

  it('une écriture qui ne se recompose plus se dit à retirer, et le retrait part vide', async () => {
    appels.soldes.mockResolvedValue(soldesLus({ releves: [], brouillon: ECRITES }))
    monter()
    await waitFor(() => expect(gesteDuSolde()?.textContent).toContain('Retirer'))
    await act(async () => { fireEvent.click(gesteDuSolde() as HTMLButtonElement) })
    expect(appels.ecrire.mock.calls[0][0]).toEqual({ p_dossier_id: 'd1', p_compte_bancaire_id: 'cb-2', p_ecritures: [] })
  })

  it('la réponse perdue : la carte ne dit pas « rien n’a changé », dit l’issue inconnue, et relit avant de relâcher le verrou', async () => {
    let relache: () => void = () => {}
    appels.ecrire.mockResolvedValue({ ok: false, message: messageErreur(new TypeError('Failed to fetch'), 'l’écriture a échoué') })
    monter()
    await waitFor(() => expect(gesteDuSolde()).not.toBeNull())
    appels.soldes.mockImplementation(() => new Promise((r) => { relache = () => r(soldesLus({ brouillon: ECRITES })) }))
    await act(async () => { fireEvent.click(gesteDuSolde() as HTMLButtonElement) })
    await waitFor(() => expect(appels.soldes).toHaveBeenCalledTimes(2))
    // La relecture n'est pas revenue : le verrou tient, un second clic ne part pas.
    await act(async () => { const b = gesteDuSolde(); if (b) fireEvent.click(b) })
    expect(appels.ecrire).toHaveBeenCalledTimes(1)
    await act(async () => { relache() })
    const carte = screen.getByTestId('comptes-bancaires').textContent ?? ''
    expect(carte).toContain(COUPURE_AVANT_LA_REPONSE)
    expect(carte).not.toContain('Rien n’a changé')
    await waitFor(() => expect(screen.getByTestId('solde-d-ouverture-cb-2').textContent).toContain('à jour'))
  })

  it('lus en partie : la carte le dit et n’offre aucun geste du solde d’ouverture', async () => {
    appels.soldes.mockResolvedValue({ dossierId: 'd1', etat: 'illisible', motif: 'les relevés contrôlés : lecture incomplète' })
    monter()
    await waitFor(() => expect(screen.getByTestId('soldes-d-ouverture-illisibles').textContent).toContain('lecture incomplète'))
    expect(screen.queryByTestId('solde-d-ouverture-cb-2')).toBeNull()
    expect(gesteDuSolde()).toBeNull()
  })
})
