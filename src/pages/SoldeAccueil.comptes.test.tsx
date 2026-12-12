import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { formatMoney } from '../lib/format'
import { TITRE_DU_SOLDE } from '../lib/soldeDeLAccueil'
import SoldeAccueil from './SoldeAccueil'

// LE SOLDE DE L'ACCUEIL, COMPTE PAR COMPTE (relecture adverse du 12/12/2026) : un compte clos montrait son dernier solde sous
// son seul nom, comme un compte vivant ; « Ma banque » disait déjà « clos le … ». La lecture est simulée : la règle du partage
// se joue dans soldeDeLAccueil.test.ts. Données FICTIVES.

const ctl = (id: string, compte: string, periode_fin: string, solde_final: number) => ({
  id, solde_final, coherent: true, periode_fin, created_at: `${periode_fin}T08:00:00Z`, compte_bancaire_id: compte,
})
const compte = (id: string, libelle: string, principal: boolean, o: { fin_d_identifiant?: string | null; clos_le?: string | null } = {}) => ({
  id, libelle, principal, fin_d_identifiant: null, ouvert_le: null, clos_le: null, ...o,
})

vi.mock('../lib/banqueClientLecture', () => ({
  useSoldeDuClient: () => ({
    etat: 'lu',
    controles: { complete: true, motif: null, lignes: [ctl('c1', 'P', '2026-10-31', 1234.56), ctl('c2', 'L', '2026-03-31', 0)] },
    comptes: { etat: 'lus', comptes: [compte('P', 'Compte fictif', true), compte('L', 'Livret fictif', false, { fin_d_identifiant: '4821', clos_le: '2026-03-31' })] },
  }),
}))

describe('SoldeAccueil — plusieurs comptes', () => {
  it('chaque compte son solde ; le compte clos le dit sous son nom', () => {
    render(<MemoryRouter><SoldeAccueil dossierId="d-a" /></MemoryRouter>)
    const carte = screen.getByRole('heading', { name: TITRE_DU_SOLDE }).closest('section') as HTMLElement
    const texte = (carte.textContent ?? '').replace(/\s+/g, ' ')
    expect(texte).toContain('Livret fictif — numéro se terminant par 4821, clos le 31/03/2026')
    expect(texte).toContain(formatMoney(1234.56).replace(/\s+/g, ' '))
    expect(texte).not.toMatch(/Compte fictif —/)
  })
})
