import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ClientUpload from './ClientUpload'
import { PHRASE_DE_TES_DEPOTS } from '../lib/lecturesDuClient'
import { typo } from '../lib/typographie'

// « MES PIÈCES » DEVANT LE RESSERREMENT DES LECTURES (B6b, seconde partie ; conception 61, § 6.6). Les deux états du drapeau
// `LECTURES_DU_CLIENT_RESSERREES`, joués par un accesseur. Baissé : l'écran d'hier, la case jamais relue. Levé et sans la case
// « Dossier » : « Tes dépôts » seuls, par leur auteur, sous la phrase qui le dit ; ni « ce qu'il reste à envoyer », ni la
// couverture, ni les cotisations, ni les pièces jointes écartées, ni les honoraires déposés, ni l'adresse de collecte ; le dépôt
// reste offert. Illisible : rien de lu, et c'est dit.
const faux = vi.hoisted(() => ({
  leve: false,
  droits: { data: { dossier: true } as unknown, error: null as { message: string } | null },
  parTable: {} as Record<string, unknown[]>,
  lectures: [] as { table: string; filtres: [string, unknown][] }[],
  rpcs: [] as string[],
}))

vi.mock('../lib/caseDossier', async (importOriginal) => {
  const reel = await importOriginal<typeof import('../lib/caseDossier')>()
  return { ...reel, get LECTURES_DU_CLIENT_RESSERREES() { return faux.leve } }
})
vi.mock('../lib/couvertureReleve', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/couvertureReleve')>(), COUVERTURE_EXPORTEE: true,
}))
vi.mock('../lib/depot', () => ({ deposerFichier: vi.fn() }))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const filtres: [string, unknown][] = []
      const chaine: Record<string, unknown> = {}
      Object.assign(chaine, {
        select: () => chaine,
        eq: (col: string, val: unknown) => { filtres.push([col, val]); return chaine },
        order: () => chaine,
        range: () => chaine,
        // L'adresse de collecte du dossier : un code, pour voir qu'elle ne s'affiche pas sans « Dossier ».
        maybeSingle: () => Promise.resolve(table === 'dossiers'
          ? { data: { code_email: 'abc123' }, error: null }
          : { data: null, error: { message: `lecture inattendue : ${table}` } }),
        then: (suite: (r: { data: unknown[]; error: null; count: number }) => unknown) => {
          faux.lectures.push({ table, filtres: [...filtres] })
          const toutes = faux.parTable[table] ?? []
          return Promise.resolve({ data: toutes, error: null, count: toutes.length }).then(suite)
        },
      })
      return chaine
    },
    rpc: (nom: string) => {
      faux.rpcs.push(nom)
      const reponse = async () => {
        if (nom === 'droits_sur_le_dossier') return { ...faux.droits, count: null, status: faux.droits.error ? 400 : 200, statusText: '' }
        return { data: [], error: null, count: 0, status: 200, statusText: '' }
      }
      return { then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => reponse().then(suite, echec) }
    },
  },
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ dossierActifId: 'dossier-de-test', session: { user: { id: 'moi' } } }),
}))

function poser(leve: boolean, droits: { data?: unknown; error?: { message: string } | null }) {
  faux.leve = leve
  faux.droits = { data: droits.data ?? null, error: droits.error ?? null }
  faux.parTable = {
    pieces: [{ id: 'p1', dossier_id: 'dossier-de-test', nom_fichier: 'recu.pdf', statut: 'a_valider', created_at: '2026-09-20T10:00:00Z' }],
    documents_divers: [],
    cotisations_declarees: [],
    piece_commentaires: [],
    exercices_clotures: [],
  }
  faux.lectures = []
  faux.rpcs = []
}

const monter = () => render(<MemoryRouter><ClientUpload /></MemoryRouter>)
const lu = (table: string) => faux.lectures.filter((l) => l.table === table)

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-09-25T10:00:00Z')) })
afterEach(() => { vi.useRealTimers() })

describe('« Mes pièces » — le drapeau baissé : l’écran d’hier', () => {
  it('ne relit pas la case, lit tout le dossier, dit ce qu’il reste à envoyer et l’adresse de collecte', async () => {
    poser(false, { data: { dossier: false } })
    monter()
    expect(await screen.findByText('Mes dépôts')).toBeTruthy()
    await waitFor(() => expect(screen.queryByText('Relevés bancaires 2026')).toBeTruthy())
    expect(faux.rpcs).not.toContain('droits_sur_le_dossier')
    expect(lu('pieces')[0].filtres).toEqual([['dossier_id', 'dossier-de-test']])
    expect(lu('cotisations_declarees')).toHaveLength(1)
    expect(await screen.findByText(/abc123/)).toBeTruthy()
    expect(screen.queryByTestId('tes-depots')).toBeNull()
  })
})

describe('« Mes pièces » — le drapeau levé', () => {
  it('avec la case relue : l’écran d’hier', async () => {
    poser(true, { data: { dossier: true } })
    monter()
    expect(await screen.findByText('Relevés bancaires 2026')).toBeTruthy()
    expect(faux.rpcs).toContain('droits_sur_le_dossier')
    expect(screen.getByText('Mes dépôts')).toBeTruthy()
  })

  it('sans la case : « Tes dépôts » seuls, par leur auteur, sous sa phrase ; rien de ce que B6c ferme', async () => {
    poser(true, { data: { dossier: false } })
    monter()
    expect((await screen.findByTestId('tes-depots')).textContent).toBe(typo(PHRASE_DE_TES_DEPOTS))
    expect(await screen.findByText('recu.pdf')).toBeTruthy()
    expect(screen.getByText('Tes dépôts')).toBeTruthy()
    expect(lu('pieces').map((l) => l.filtres)).toEqual([[['dossier_id', 'dossier-de-test'], ['uploaded_by', 'moi']]])
    expect(lu('documents_divers').map((l) => l.filtres)).toEqual([[['dossier_id', 'dossier-de-test'], ['deposant', 'moi']]])
    expect(lu('cotisations_declarees')).toEqual([])
    expect(lu('exercices_clotures')).toEqual([])
    for (const fermee of ['couverture_du_releve', 'pieces_jointes_ecartees_du_client', 'honoraires_deposes_au_dossier']) {
      expect(faux.rpcs).not.toContain(fermee)
    }
    expect(screen.queryByText('Ce qu’il reste à envoyer')).toBeNull()
    expect(screen.queryByText(/abc123/)).toBeNull()
    expect(screen.getByText('Choisir des fichiers')).toBeTruthy()
  })

  it('la case illisible : rien de lu, et c’est dit — jamais « aucun dépôt »', async () => {
    poser(true, { error: { message: 'permission denied' } })
    monter()
    expect((await screen.findByRole('alert')).textContent).toMatch(/Ton accès n’a pas pu être vérifié/)
    expect(lu('pieces')).toEqual([])
    expect(screen.queryByText('Aucun dépôt pour l’instant.')).toBeNull()
    expect(screen.queryByText('Ce qu’il reste à envoyer')).toBeNull()
  })
})
