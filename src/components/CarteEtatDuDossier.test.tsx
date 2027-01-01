import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../test/ecrans'
import CarteEtatDuDossier from './CarteEtatDuDossier'

// LA CARTE DE L'ÉTAT DU DOSSIER (ligne 51.5, étape C2). Ce qui se garde ici, qu'aucun calcul pur ne voit : drapeau baissé,
// ni appel ni carte ; levé, un squelette avant la lecture, jamais une liste vide ; une lecture refusée se DIT, sans
// exercice ; la réponse d'une société quittée ne s'affiche pas sous une autre. Le drapeau est joué dans ses deux états
// par un accesseur (CLAUDE.md, « Un drapeau d'export levé garde son état d'avant éprouvé »).
const etat = vi.hoisted(() => ({ leve: true, rpc: vi.fn() }))
vi.mock('../lib/supabase', () => ({ supabase: { rpc: etat.rpc } }))
vi.mock('../lib/etatDuDossier', async (original) => {
  const reel = await original<typeof import('../lib/etatDuDossier')>()
  return { ...reel, get ETAT_DU_DOSSIER_EXPORTE() { return etat.leve } }
})

const exercices = [
  { annee: 2026, phase: 'pieces_attendues', valide_le: null, declaration_2035: false },
  { annee: 2025, phase: 'validee', valide_le: '2026-04-30', declaration_2035: true },
]

beforeEach(() => {
  etat.leve = true
  etat.rpc.mockReset()
})

describe('la carte de l’état du dossier', () => {
  it('drapeau baissé : ni appel, ni carte', () => {
    etat.leve = false
    const { container } = render(<CarteEtatDuDossier dossierId="d1" premiereAnneeTenue={null} />)
    expect(container.innerHTML).toBe("")
    expect(etat.rpc).not.toHaveBeenCalled()
  })

  it('un squelette avant la lecture, puis chaque exercice aux mots du client, sans écrire', async () => {
    let rendre: (v: unknown) => void = () => {}
    etat.rpc.mockReturnValue(new Promise((r) => { rendre = r }))
    render(<CarteEtatDuDossier dossierId="d1" premiereAnneeTenue={null} />)
    expect(screen.getByLabelText('Chargement de l’état de ton dossier')).toBeTruthy()
    expect(screen.queryByText(/Exercice/)).toBeNull()
    await act(async () => { rendre({ data: exercices, error: null }) })
    expect(await screen.findByText('Exercice 2026')).toBeTruthy()
    expect(screen.getByText('Ton cabinet attend encore tes pièces de 2026.')).toBeTruthy()
    expect(screen.getByText('Comptes validés le 30/04/2026, ta 2035 est enregistrée.')).toBeTruthy()
    expect(etat.rpc).toHaveBeenCalledTimes(1)
    expect(etat.rpc).toHaveBeenCalledWith('phase_des_exercices', { p_dossier_id: 'd1' })
    expect(screen.queryByRole('button')).toBeNull()
  })

  // Le statut de chaque exercice se lit à une pastille (28/11/2026) : il n'était porté que par un attribut qu'aucun style ne lisait.
  it('chaque exercice porte la pastille de son statut', async () => {
    etat.rpc.mockResolvedValue({ data: [...exercices, { annee: 2024, phase: 'en_revision', valide_le: null, declaration_2035: false }], error: null })
    render(<CarteEtatDuDossier dossierId="d1" premiereAnneeTenue={null} />)
    await screen.findByText('Exercice 2026')
    const pastille = (annee: number) => screen.getByText(`Exercice ${annee}`).closest('li')!.querySelector('.check-dot')!.className
    expect(pastille(2026)).toContain('check-attention')
    expect(pastille(2025)).not.toMatch(/check-attention|check-neutre/)
    expect(pastille(2024)).toContain('check-neutre')
  })

  it('une lecture refusée se dit, sans exercice', async () => {
    etat.rpc.mockResolvedValue({ data: null, error: { message: 'Accès refusé à ce dossier.' } })
    render(<CarteEtatDuDossier dossierId="d1" premiereAnneeTenue={null} />)
    expect((await screen.findByRole('status')).textContent).toContain('L’état de ton dossier n’a pas pu être lu.')
    expect(screen.queryByText(/Exercice/)).toBeNull()
  })

  it('la réponse d’une société quittée ne s’affiche pas sous une autre', async () => {
    const rendus: ((v: unknown) => void)[] = []
    etat.rpc.mockImplementation(() => new Promise((r) => { rendus.push(r) }))
    const { rerender } = render(<CarteEtatDuDossier dossierId="d1" premiereAnneeTenue={null} />)
    rerender(<CarteEtatDuDossier dossierId="d2" premiereAnneeTenue={null} />)
    await act(async () => { rendus[0]({ data: exercices, error: null }) })
    expect(screen.queryByText('Exercice 2026')).toBeNull()
    expect(screen.getByLabelText('Chargement de l’état de ton dossier')).toBeTruthy()
    await act(async () => { rendus[1]({ data: [exercices[0]], error: null }) })
    await waitFor(() => expect(screen.getByText('Exercice 2026')).toBeTruthy())
    expect(screen.queryByText('Exercice 2025')).toBeNull()
  })
})

// L'EXERCICE QUI COMMENCE (parcours du praticien rejoué au 01/01 et au 15/01/2027) : en janvier, l'année du jour ne se réclame pas
// (JANV-Q4) — ni phrase « attend encore », ni pastille orange ; l'exercice précédent reste réclamé comme hier ; dès le 1er février,
// la phrase d'hier revient.
describe('la carte de l’état du dossier au passage d’année', () => {
  afterEach(() => { vi.useRealTimers() })
  const annees = [
    { annee: 2027, phase: 'pieces_attendues', valide_le: null, declaration_2035: false },
    { annee: 2026, phase: 'pieces_attendues', valide_le: null, declaration_2035: false },
  ]
  const pastille = (annee: number) => screen.getByText(`Exercice ${annee}`).closest('li')!.querySelector('.check-dot')!.className

  it('le 15 janvier 2027, l’exercice 2027 ne se réclame pas, 2026 si', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-15T10:00:00+01:00'))
    etat.rpc.mockResolvedValue({ data: annees, error: null })
    render(<CarteEtatDuDossier dossierId="d1" premiereAnneeTenue={null} />)
    await screen.findByText('Exercice 2027')
    expect(screen.getByText('Aucun mois de 2027 n’est encore fini : rien à envoyer avant février.')).toBeTruthy()
    expect(screen.queryByText('Ton cabinet attend encore tes pièces de 2027.')).toBeNull()
    expect(pastille(2027)).toContain('check-neutre')
    expect(screen.getByText('Ton cabinet attend encore tes pièces de 2026.')).toBeTruthy()
    expect(pastille(2026)).toContain('check-attention')
  })

  it('le 1er février 2027, la phrase et la pastille d’hier reviennent', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-02-01T00:30:00+01:00'))
    etat.rpc.mockResolvedValue({ data: annees, error: null })
    render(<CarteEtatDuDossier dossierId="d1" premiereAnneeTenue={null} />)
    await screen.findByText('Exercice 2027')
    expect(screen.getByText('Ton cabinet attend encore tes pièces de 2027.')).toBeTruthy()
    expect(pastille(2027)).toContain('check-attention')
  })
})

// etat-du-dossier#1 : la carte réclamait, en orange, les pièces d'une année que le cabinet ne tient pas, au-dessus des tuiles qui
// suivent la première année tenue (NEUF3Q3-Q1 (A)).
describe('la carte de l’état du dossier et la première année tenue', () => {
  afterEach(() => { vi.useRealTimers() })
  const annees = [
    { annee: 2027, phase: 'pieces_attendues', valide_le: null, declaration_2035: false },
    { annee: 2026, phase: 'pieces_attendues', valide_le: null, declaration_2035: false },
  ]

  it('ne réclame pas les pièces d’un exercice d’avant la première année tenue', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-03-10T10:00:00+01:00'))
    etat.rpc.mockResolvedValue({ data: annees, error: null })
    const { container } = render(<CarteEtatDuDossier dossierId="d1" premiereAnneeTenue={2027} />)
    await screen.findByText('Exercice 2027')
    expect(screen.queryByText('Exercice 2026')).toBeNull()
    expect(screen.queryByText('Ton cabinet attend encore tes pièces de 2026.')).toBeNull()
    expect(container.querySelectorAll('.check-attention')).toHaveLength(1)
  })

  it('une première année nulle garde le comportement d’hier', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-03-10T10:00:00+01:00'))
    etat.rpc.mockResolvedValue({ data: annees, error: null })
    render(<CarteEtatDuDossier dossierId="d1" premiereAnneeTenue={null} />)
    await screen.findByText('Exercice 2027')
    expect(screen.getByText('Ton cabinet attend encore tes pièces de 2026.')).toBeTruthy()
  })

  it('une première année à venir : aucune liste vide, la phrase qui la nomme', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T10:00:00+01:00'))
    etat.rpc.mockResolvedValue({ data: [
      { annee: 2026, phase: 'pieces_attendues', valide_le: null, declaration_2035: false },
      { annee: 2025, phase: 'pieces_attendues', valide_le: null, declaration_2035: false },
    ], error: null })
    render(<CarteEtatDuDossier dossierId="d1" premiereAnneeTenue={2027} />)
    expect(await screen.findByText('Ton cabinet tient ton dossier à partir de 2027 : rien à lui envoyer pour l’instant.')).toBeTruthy()
    expect(screen.queryByText(/Exercice/)).toBeNull()
    expect(screen.queryByRole('list')).toBeNull()
  })
})
