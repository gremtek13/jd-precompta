import { act, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ClientUpload from './ClientUpload'

// « MES PIÈCES » SUIT LA PREMIÈRE ANNÉE TENUE DU DOSSIER AFFICHÉ (NEUF3Q3-Q1 (A), 03/12/2026) — le pendant de
// ClientHome.premiereAnnee.test.tsx. L'écran ne lit pas la ligne du dossier en entier : il nomme la colonne, sous le drapeau
// (joué par un accesseur). Le dossier dit 2026 : 2025 ne se réclame plus ; nul, une lecture refusée ou le drapeau baissé : comme hier.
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
  // Ce que rend la lecture de la seule colonne `premiere_annee_tenue`.
  premiereAnnee: { data: null, error: null } as { data: unknown; error: { message: string } | null },
  colonnesDuDossier: [] as string[],
  parTable: {} as Record<string, unknown[]>,
  demandees: [] as string[],
  rpcs: [] as { nom: string; args: unknown }[],
  couverture: { data: [] as unknown, error: null as { message: string } | null },
  porteCouverture: null as Promise<void> | null,
  // Retient la lecture de la première année tenue (relecture adverse du 19/12/2026) : nulle, elle répond aussitôt.
  portePremiereAnnee: null as Promise<void> | null,
}))

vi.mock('../lib/depot', () => ({ deposerFichier: vi.fn() }))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const chaine: Record<string, unknown> = {}
      let debut = 0
      let fin = Number.MAX_SAFE_INTEGER
      let colonnes = '*'
      Object.assign(chaine, {
        select: (liste?: string) => { colonnes = liste ?? '*'; if (table === 'dossiers') faux.colonnesDuDossier.push(colonnes); return chaine },
        eq: () => chaine,
        order: () => chaine,
        // L'adresse e-mail du dossier (ligne 22.93) : un dossier SANS code, ce fichier n'étant pas celui de l'adresse
        // (ClientUpload.adresse.test.tsx) — rien ne s'en affiche, et aucune autre lecture n'en dépend.
        maybeSingle: () => (table === 'dossiers' && colonnes === 'premiere_annee_tenue'
          ? Promise.resolve(faux.portePremiereAnnee).then(() => faux.premiereAnnee)
          : Promise.resolve(table === 'dossiers'
            ? { data: { code_email: null }, error: null }
            : { data: null, error: { message: `lecture inattendue : ${table}` } })),
        range: (d: number, f: number) => { debut = d; fin = f; return chaine },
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
      // Les pièces jointes écartées (ligne 22.9), lues dès que leur fonction est en base (`ECARTEES_DU_CLIENT_EXPORTEES`) :
      // une base qui n'en a aucune — ce fichier garde la couverture, leur carte a son propre test.
      if (nom === 'pieces_jointes_ecartees_du_client') {
        return { then: (suite: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: null, status: 200, statusText: '' }).then(suite) }
      }
      // Les honoraires que le cabinet a déposés (ligne 47, LM8), lus depuis que leur fonction est en production (12/11/2026) :
      // aucun ici — leur section a son propre test (ClientUpload.honoraires.test.tsx).
      if (nom === 'honoraires_deposes_au_dossier') {
        return { then: (suite: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: 0, status: 200, statusText: '' }).then(suite) }
      }
      const reponse = async () => {
        await faux.porteCouverture
        return { ...faux.couverture, count: null, status: faux.couverture.error ? 400 : 200, statusText: '' }
      }
      return { then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => reponse().then(suite, echec) }
    },
  },
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ dossierActifId: 'dossier-de-test' }),
}))

function poser(premiereAnnee: { data: unknown; error?: { message: string } | null }) {
  faux.parTable = {
    pieces: [],
    documents_divers: [],
    lignes_bancaires: [],
    cotisations_declarees: [],
    piece_commentaires: [],
    // Aucun exercice clos : sans la première année tenue, 2025 se réclame encore.
    exercices_clotures: [],
  }
  faux.demandees = []
  faux.rpcs = []
  faux.colonnesDuDossier = []
  faux.couverture = { data: ['2026-01-01', '2026-02-01'], error: null }
  faux.porteCouverture = null
  faux.portePremiereAnnee = null
  faux.premiereAnnee = { data: premiereAnnee.data, error: premiereAnnee.error ?? null }
}

async function monter() {
  render(<MemoryRouter><ClientUpload /></MemoryRouter>)
  await screen.findByRole('heading', { name: 'Mes dépôts' })
  await waitFor(() => expect(screen.queryAllByText('Chargement…')).toHaveLength(0))
}

beforeEach(() => { faux.drapeau = true; vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-09-25T10:00:00Z')) })
afterEach(() => { vi.useRealTimers() })

describe('ClientUpload — la première année tenue du dossier affiché', () => {
  it('le dossier dit 2026 : l’exercice 2025 ne se réclame plus, 2026 toujours', async () => {
    poser({ data: { premiere_annee_tenue: 2026 } })
    await monter()
    expect(screen.getByText('Relevés bancaires 2026')).toBeTruthy()
    expect(screen.queryByText('Relevés bancaires 2025')).toBeNull()
    // La colonne seule est nommée, jamais la ligne en entier.
    expect(faux.colonnesDuDossier).toContain('premiere_annee_tenue')
  })

  it('le dossier ne dit rien (nul) : 2025 se réclame comme hier', async () => {
    poser({ data: { premiere_annee_tenue: null } })
    await monter()
    expect(screen.getByText('Relevés bancaires 2025')).toBeTruthy()
  })

  it('une lecture refusée se lit « non dite » : 2025 se réclame, le sens sûr', async () => {
    poser({ data: null, error: { message: 'refusé' } })
    await monter()
    expect(screen.getByText('Relevés bancaires 2025')).toBeTruthy()
  })

  it('drapeau baissé : la colonne n’est pas même nommée, 2025 se réclame comme hier', async () => {
    faux.drapeau = false
    poser({ data: { premiere_annee_tenue: 2026 } })
    await monter()
    expect(screen.getByText('Relevés bancaires 2025')).toBeTruthy()
    expect(faux.colonnesDuDossier).not.toContain('premiere_annee_tenue')
  })
})

// CABNEUF-Q5 : tenu depuis 2027, le 19/12/2026, « Mes pièces » ne réclame rien de 2026 — ni relevé, ni appel, ni pièce.
describe('ClientUpload — une tenue qui commence l’an prochain (CABNEUF-Q5)', () => {
  it('le 19 décembre 2026, tenu depuis 2027 : rien à envoyer avant janvier 2027', async () => {
    vi.setSystemTime(new Date('2026-12-19T10:00:00Z'))
    poser({ data: { premiere_annee_tenue: 2027 } })
    await monter()
    expect(screen.getByText('Relevés bancaires 2026')).toBeTruthy()
    expect(screen.getByText('Rien à envoyer avant janvier 2027')).toBeTruthy()
    expect(screen.queryByText('Relevés bancaires 2025')).toBeNull()
    expect(screen.queryByText('Appels de cotisation 2026')).toBeNull()
    expect(screen.queryByText('Factures et documents 2026')).toBeNull()
    expect(screen.queryByText(/Mois manquants/)).toBeNull()
  })

  // RELECTURE ADVERSE DU 19/12/2026 : la première année tenue se lit À PART, et la liste se montrait dès le reste revenu — tenu depuis
  // 2027, « Relevés bancaires 2026 — Mois manquants : janvier… novembre » s'affichait en rouge jusqu'au retour de l'année, puis
  // disparaissait. Tant qu'elle n'est pas revenue, rien n'est affirmé : « Chargement… ».
  it('la première année pas encore revenue : « Chargement… », jamais les mois de 2026 réclamés', async () => {
    vi.setSystemTime(new Date('2026-12-19T10:00:00Z'))
    poser({ data: { premiere_annee_tenue: 2027 } })
    let ouvrir: () => void = () => {}
    faux.portePremiereAnnee = new Promise<void>((r) => { ouvrir = r })
    render(<MemoryRouter><ClientUpload /></MemoryRouter>)
    await screen.findByRole('heading', { name: 'Mes dépôts' })
    await waitFor(() => expect(faux.demandees).toEqual(expect.arrayContaining(['exercices_clotures', 'cotisations_declarees'])))
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    expect(screen.queryByText(/Mois manquants/)).toBeNull()
    expect(screen.queryByText('Relevés bancaires 2025')).toBeNull()
    expect(screen.getAllByText('Chargement…').length).toBeGreaterThan(0)
    await act(async () => { ouvrir() })
    expect(await screen.findByText('Rien à envoyer avant janvier 2027')).toBeTruthy()
    expect(screen.queryByText(/Mois manquants/)).toBeNull()
  })
})

// « MES PIÈCES » RESTÉE OUVERTE SUIT LE JOUR (JANV-Q10, décision du cabinet du 19/12/2026) — le pendant de l'accueil
// (ClientHome.premiereAnnee.test.tsx). L'exercice 2026 est clos : en janvier 2027, aucun mois n'est fini et ni les appels ni les pièces
// ne se réclament (JANV-Q4) ; le 1er février, le relevé de janvier et les appels de l'année le sont. Sans clic, sans relire la base.
describe('ClientUpload — « Mes pièces » restée ouverte passe le jour (JANV-Q10)', () => {
  function poserJanvier() {
    poser({ data: { premiere_annee_tenue: null } })
    faux.parTable.exercices_clotures = [{ annee: 2026 }]
    faux.couverture = { data: [], error: null }
  }
  const lectures = () => faux.demandees.length + faux.rpcs.length

  it('le 31 janvier à 23 h 59 (Paris), minuit passe : le relevé de janvier et les appels se réclament, sans clic ni lecture', async () => {
    // La minuterie de minuit est une `setTimeout` : elle se simule ; l'horloge suit le temps réel le temps des lectures.
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2027-01-31T22:59:00Z'))
    poserJanvier()
    await monter()
    expect(screen.getByText('Aucun mois encore terminé cette année')).toBeTruthy()
    expect(screen.queryByText('Appels de cotisation 2027')).toBeNull()
    const avant = lectures()
    act(() => { vi.advanceTimersByTime(2 * 60 * 1000) })
    expect(screen.queryByText('Aucun mois encore terminé cette année')).toBeNull()
    expect(screen.getByText('Mois manquants : janvier')).toBeTruthy()
    expect(screen.getByText('Appels de cotisation 2027')).toBeTruthy()
    expect(lectures()).toBe(avant)
  })

  it('le lendemain, au retour sur l’onglet : la liste se met à jour d’elle-même', async () => {
    vi.setSystemTime(new Date('2027-01-31T19:00:00Z'))
    poserJanvier()
    await monter()
    expect(screen.getByText('Aucun mois encore terminé cette année')).toBeTruthy()
    const avant = lectures()
    vi.setSystemTime(new Date('2027-02-01T07:30:00Z'))
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(screen.getByText('Mois manquants : janvier')).toBeTruthy()
    expect(screen.getByText('Factures et documents 2027')).toBeTruthy()
    expect(lectures()).toBe(avant)
  })

  it('un jour ordinaire, le retour sur l’onglet ne change rien et ne relit rien', async () => {
    vi.setSystemTime(new Date('2027-03-10T09:00:00Z'))
    poserJanvier()
    await monter()
    const reste = screen.getByText('Relevés bancaires 2027').closest('.card')
    const rendu = reste?.innerHTML
    expect(rendu).toContain('janvier, février')
    const avant = lectures()
    vi.setSystemTime(new Date('2027-03-10T09:00:30Z'))
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(reste?.innerHTML).toBe(rendu)
    expect(lectures()).toBe(avant)
  })
})
