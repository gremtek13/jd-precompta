import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ClientHome from './ClientHome'

// L'ACCUEIL DU CLIENT SUIT LA PREMIÈRE ANNÉE TENUE DU DOSSIER AFFICHÉ (NEUF3Q3-Q1 (A), 03/12/2026, lib/premiereAnneeTenue.ts) : le
// dossier dit 2026, l'exercice 2025 — ni clos ni validé — ne se réclame plus ; nul, il se réclame comme hier ; drapeau baissé, nul
// aussi, même si la ligne porte une année. Le drapeau est joué par un accesseur ; la société affichée seule compte.
vi.mock('../lib/couvertureReleve', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/couvertureReleve')>(),
  COUVERTURE_EXPORTEE: true,
}))

// B6c (297) : la portée des lectures — la case « Dossier » relue à la base — se joue dans ClientHome.lecturesResserrees.test.tsx
// et ClientUpload.lecturesResserrees.test.tsx ; ici, celle d'un accès « Dossier », comme chaque accès de la production.
vi.mock('../lib/lecturesDuClientLecture', async (importOriginal) => {
  const DOSSIER_ENTIER = { etat: 'dossier' as const }
  return { ...await importOriginal<typeof import('../lib/lecturesDuClientLecture')>(), usePorteeDesLectures: () => DOSSIER_ENTIER }
})

vi.mock('../lib/premiereAnneeTenue', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/premiereAnneeTenue')>(),
  get PREMIERE_ANNEE_TENUE_PREVUE() { return faux.drapeau },
}))

const faux = vi.hoisted(() => ({
  drapeau: true,
  parTable: {} as Record<string, unknown[]>,
  demandees: [] as string[],
  rpcs: [] as { nom: string; args: unknown }[],
  // Ce que rend `phase_des_exercices`, lue par la carte « Ton dossier chez ton cabinet » : aucun exercice d'emblée.
  phases: [] as unknown[],
  // Ce que rend `couverture_du_releve` : une valeur, ou un refus.
  couverture: { data: [] as unknown, error: null as { message: string } | null },
  // La réponse de la couverture attend que le test la libère : l'écran se regarde PENDANT la lecture.
  porteCouverture: null as Promise<void> | null,
}))

vi.mock('../lib/depot', () => ({ deposerFichier: async () => ({ statut: 'erreur', message: 'non joué ici' }) }))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const chaine: Record<string, unknown> = {}
      let debut = 0
      let fin = Number.MAX_SAFE_INTEGER
      Object.assign(chaine, {
        select: () => chaine,
        eq: () => chaine,
        order: () => chaine,
        range: (d: number, f: number) => { debut = d; fin = f; return chaine },
        maybeSingle: () => Promise.resolve({ data: (faux.parTable[table] ?? [])[0] ?? null, error: null }),
        then: (suite: (r: { data: unknown[]; error: null; count: number }) => unknown) => {
          faux.demandees.push(table)
          const toutes = faux.parTable[table] ?? []
          return Promise.resolve({ data: toutes.slice(debut, fin + 1), error: null, count: toutes.length }).then(suite)
        },
      })
      return chaine
    },
    rpc: (nom: string, args: unknown) => {
      faux.rpcs.push({ nom, args })
      const reponse = async () => {
        // Les pièces jointes écartées (ligne 22.94), lues à part par l'accueil : aucune, lue en entier. Ce fichier est celui de
        // la couverture, pas de cette ligne (ClientHome.ecartees.test.tsx), et la couverture ne leur est pas rendue.
        if (nom === 'pieces_jointes_ecartees_du_client') return { data: [], error: null, count: null, status: 200, statusText: '' }
        // L'état du dossier chez le cabinet (étape C2, en production depuis le 07/11/2026), lu par sa carte : aucun exercice.
        if (nom === 'phase_des_exercices') return { data: faux.phases, error: null, count: null, status: 200, statusText: '' }
        await faux.porteCouverture
        return { ...faux.couverture, count: null, status: faux.couverture.error ? 400 : 200, statusText: '' }
      }
      return { then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => reponse().then(suite, echec) }
    },
  },
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ dossierActifId: 'dossier-de-test', prenom: null, mesSocietes: [] }),
}))

function poser(dossier: Record<string, unknown>) {
  faux.parTable = {
    dossiers: [{ id: 'dossier-de-test', nom: 'Dossier de test', ...dossier }],
    pieces: [],
    documents_divers: [],
    lignes_bancaires: [],
    cotisations_declarees: [],
    // Aucun exercice clos : sans la première année tenue, 2025 se réclame encore.
    exercices_clotures: [],
  }
  faux.demandees = []
  faux.rpcs = []
  faux.phases = []
  faux.couverture = { data: ['2026-01-01', '2026-02-01'], error: null }
  faux.porteCouverture = null
}

function monter() {
  return render(<MemoryRouter><ClientHome /></MemoryRouter>)
}

beforeEach(() => { faux.drapeau = true; vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-09-25T10:00:00Z')) })
afterEach(() => { vi.useRealTimers() })

describe('ClientHome — la première année tenue du dossier affiché', () => {
  it('le dossier dit 2026 : l’exercice 2025 ne se réclame plus, 2026 toujours', async () => {
    poser({ premiere_annee_tenue: 2026 })
    monter()
    expect(await screen.findByText('Relevés bancaires 2026')).toBeTruthy()
    expect(screen.queryByText('Relevés bancaires 2025')).toBeNull()
  })

  it('le dossier ne dit rien (nul) : 2025 se réclame comme hier', async () => {
    poser({ premiere_annee_tenue: null })
    monter()
    expect(await screen.findByText('Relevés bancaires 2025')).toBeTruthy()
    expect(screen.getByText('Relevés bancaires 2026')).toBeTruthy()
  })

  it('une colonne absente de la lecture se lit « non dite » : 2025 se réclame', async () => {
    poser({})
    monter()
    expect(await screen.findByText('Relevés bancaires 2025')).toBeTruthy()
  })

  it('drapeau baissé : l’année que porterait la ligne n’est pas lue, 2025 se réclame comme hier', async () => {
    faux.drapeau = false
    poser({ premiere_annee_tenue: 2026 })
    monter()
    expect(await screen.findByText('Relevés bancaires 2025')).toBeTruthy()
  })

  it('une année hors de la borne de la base se lit « non dite » : 2025 se réclame', async () => {
    poser({ premiere_annee_tenue: 1999 })
    monter()
    expect(await screen.findByText('Relevés bancaires 2025')).toBeTruthy()
  })

  // etat-du-dossier#1 : la carte « Ton dossier chez ton cabinet » reçoit la même première année que les tuiles.
  it('la carte de l’état du dossier suit la même première année : 2025 n’y est plus réclamé ; nulle, comme hier', async () => {
    const phases = [
      { annee: 2026, phase: 'pieces_attendues', valide_le: null, declaration_2035: false },
      { annee: 2025, phase: 'pieces_attendues', valide_le: null, declaration_2035: false },
    ]
    poser({ premiere_annee_tenue: 2026 })
    faux.phases = phases
    const { unmount } = monter()
    expect(await screen.findByText('Exercice 2026')).toBeTruthy()
    expect(screen.queryByText('Ton cabinet attend encore tes pièces de 2025.')).toBeNull()
    unmount()
    poser({ premiere_annee_tenue: null })
    faux.phases = phases
    monter()
    expect(await screen.findByText('Ton cabinet attend encore tes pièces de 2025.')).toBeTruthy()
  })

  it('la ligne gardée d’une autre société ne sert jamais : seule l’année du dossier affiché compte', async () => {
    poser({ id: 'une-autre-societe', premiere_annee_tenue: 2026 })
    monter()
    expect(await screen.findByText('Relevés bancaires 2025')).toBeTruthy()
  })
})

// CABNEUF-Q5 : un dossier créé le 19/12/2026 pour une tenue qui commence en 2027 — rien n'est réclamé avant, l'exercice en cours
// compris : ni relevé, ni appel, ni pièce de 2026, aucun anneau, et jamais « tous reçus » d'une année que le cabinet ne tient pas.
describe('ClientHome — une tenue qui commence l’an prochain (CABNEUF-Q5)', () => {
  it('le 19 décembre 2026, tenu depuis 2027 : rien à envoyer avant janvier 2027', async () => {
    vi.setSystemTime(new Date('2026-12-19T10:00:00Z'))
    poser({ premiere_annee_tenue: 2027 })
    monter()
    expect(await screen.findByText('Relevés bancaires 2026')).toBeTruthy()
    expect(screen.getAllByText('Rien à envoyer avant janvier 2027')).toHaveLength(2)
    expect(screen.queryByText('Relevés bancaires 2025')).toBeNull()
    expect(screen.queryByText('Appels de cotisation 2026')).toBeNull()
    expect(screen.queryByText('Factures et documents 2026')).toBeNull()
    expect(screen.queryAllByRole('img', { name: /sur .* à jour/ })).toHaveLength(0)
    expect(screen.queryByText('tous reçus')).toBeNull()
    expect(screen.queryByText('aucun appel reçu')).toBeNull()
    expect(screen.getAllByText('rien à envoyer encore')).toHaveLength(2)
  })
})

// L'ACCUEIL RESTÉ OUVERT SUIT LE JOUR (JANV-Q10, décision du cabinet du 19/12/2026) : un téléphone laissé sur l'accueil le soir du
// 31 janvier disait encore « Rien à envoyer encore » le 1er février, jusqu'au geste suivant. L'exercice 2026 est clos : en janvier
// 2027, rien n'est attendu (JANV-Q4) ; le 1er février, le relevé de janvier l'est. L'écran change sans clic, sans rien relire en base.
describe('ClientHome — l’accueil resté ouvert passe le jour (JANV-Q10)', () => {
  function poserJanvier() {
    poser({ premiere_annee_tenue: null })
    faux.parTable.exercices_clotures = [{ annee: 2026 }]
    faux.couverture = { data: [], error: null }
  }
  const lectures = () => faux.demandees.length + faux.rpcs.length
  // L'écran entier revenu, la carte de l'état du dossier comprise (sa lecture part après les autres) : ce qui se lit ensuite est une
  // relecture.
  const toutLu = () => screen.findByRole('heading', { name: 'Ton dossier chez ton cabinet' })

  it('le 31 janvier à 23 h 59 (Paris), minuit passe : « Rien à envoyer encore » laisse place à l’anneau, sans clic ni lecture', async () => {
    // La minuterie de minuit est une `setTimeout` : elle se simule ; l'horloge suit le temps réel le temps des lectures (quelques
    // millisecondes), loin de minuit.
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2027-01-31T22:59:00Z'))
    poserJanvier()
    monter()
    expect(await screen.findByText('Rien à envoyer encore pour 2027')).toBeTruthy()
    await toutLu()
    expect(screen.queryAllByRole('img', { name: /sur .* à jour/ })).toHaveLength(0)
    const avant = lectures()
    // La minuterie de minuit (lib/jourDeParis.ts) part une seconde après minuit à Paris.
    act(() => { vi.advanceTimersByTime(2 * 60 * 1000) })
    expect(screen.queryByText('Rien à envoyer encore pour 2027')).toBeNull()
    expect(screen.getAllByRole('img', { name: /sur .* à jour/ })).toHaveLength(1)
    expect(lectures()).toBe(avant)
  })

  it('le lendemain, au retour sur l’onglet : l’écran se met à jour de lui-même', async () => {
    vi.setSystemTime(new Date('2027-01-31T19:00:00Z'))
    poserJanvier()
    monter()
    expect(await screen.findByText('Rien à envoyer encore pour 2027')).toBeTruthy()
    await toutLu()
    const avant = lectures()
    vi.setSystemTime(new Date('2027-02-01T07:30:00Z'))
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(screen.queryByText('Rien à envoyer encore pour 2027')).toBeNull()
    expect(screen.getAllByRole('img', { name: /sur .* à jour/ })).toHaveLength(1)
    expect(lectures()).toBe(avant)
  })

  it('un jour ordinaire, le retour sur l’onglet ne change rien et ne relit rien', async () => {
    vi.setSystemTime(new Date('2027-03-10T09:00:00Z'))
    poserJanvier()
    monter()
    const reste = (await screen.findByRole('heading', { name: 'Ce qu’il reste à envoyer' })).closest('section')
    expect(await screen.findByText('Relevés bancaires 2027')).toBeTruthy()
    const rendu = reste?.innerHTML
    expect(rendu).toContain('janvier, février')
    await toutLu()
    const avant = lectures()
    vi.setSystemTime(new Date('2027-03-10T09:00:30Z'))
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(reste?.innerHTML).toBe(rendu)
    expect(lectures()).toBe(avant)
  })
})
