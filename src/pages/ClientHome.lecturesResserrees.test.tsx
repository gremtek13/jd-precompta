import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ClientHome from './ClientHome'
import { PHRASE_DE_TES_DEPOTS, PHRASE_DES_DERNIERS_ENVOIS_DU_DOSSIER } from '../lib/lecturesDuClient'
import { typo } from '../lib/typographie'

// L'ACCUEIL DU CLIENT DEVANT LE RESSERREMENT DES LECTURES (B6b, seconde partie ; conception 61, § 6.6). Les deux états du
// drapeau `LECTURES_DU_CLIENT_RESSERREES`, joués par un accesseur. Baissé : l'accueil d'hier, AUCUN appel de plus (la case
// n'est pas relue). Levé : la case « Dossier » relue à la base ; sans elle, « Tes dépôts » seuls — ses pièces et ses documents
// par leur auteur —, ni relevés, ni cotisations, ni « ce qu'il reste à envoyer », ni échéances, ni pièces jointes écartées, et
// aucune tuile des routes fermées ; illisible, rien de lu, et c'est dit.
const faux = vi.hoisted(() => ({
  leve: false,
  // Ce que rend `droits_sur_le_dossier` : la case, ou un refus.
  droits: { data: { dossier: true } as unknown, error: null as { message: string } | null },
  parTable: {} as Record<string, unknown[]>,
  // Chaque lecture d'une collection : la table et ses filtres `eq`.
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
vi.mock('../lib/depot', () => ({ deposerFichier: async () => ({ statut: 'erreur', message: 'non joué ici' }) }))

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
        maybeSingle: () => Promise.resolve({ data: (faux.parTable[table] ?? [])[0] ?? null, error: null }),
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
        return { data: [], error: null, count: null, status: 200, statusText: '' }
      }
      return { then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => reponse().then(suite, echec) }
    },
  },
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ dossierActifId: 'dossier-de-test', session: { user: { id: 'moi' } }, mesSocietes: [] }),
}))

function poser(leve: boolean, droits: { data?: unknown; error?: { message: string } | null }) {
  faux.leve = leve
  faux.droits = { data: droits.data ?? null, error: droits.error ?? null }
  faux.parTable = {
    dossiers: [{ id: 'dossier-de-test', nom: 'Dossier de test' }],
    pieces: [{ id: 'p1', dossier_id: 'dossier-de-test', nom_fichier: 'recu.pdf', statut: 'a_valider', created_at: '2026-09-20T10:00:00Z' }],
    documents_divers: [],
    cotisations_declarees: [],
    exercices_clotures: [],
  }
  faux.lectures = []
  faux.rpcs = []
}

const monter = () => render(<MemoryRouter><ClientHome /></MemoryRouter>)
const lu = (table: string) => faux.lectures.filter((l) => l.table === table)

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-09-25T10:00:00Z')) })
afterEach(() => { vi.useRealTimers() })

describe('ClientHome — le drapeau baissé : l’accueil d’hier', () => {
  it('ne relit pas la case, lit tout le dossier, et offre ses tuiles', async () => {
    poser(false, { data: { dossier: false } })
    monter()
    expect(await screen.findByText('Ce qu’il reste à envoyer')).toBeTruthy()
    expect(faux.rpcs).not.toContain('droits_sur_le_dossier')
    expect(lu('pieces')[0].filtres).toEqual([['dossier_id', 'dossier-de-test']])
    // L'accueil et la carte de ses échéances, chacun sa lecture.
    expect(lu('cotisations_declarees').length).toBeGreaterThan(0)
    expect(screen.getByText('Mon échéancier')).toBeTruthy()
    expect(screen.getByText('Mes informations')).toBeTruthy()
    expect(screen.queryByText(typo(PHRASE_DE_TES_DEPOTS))).toBeNull()
  })
})

describe('ClientHome — le drapeau levé', () => {
  it('avec la case « Dossier » relue : l’accueil d’hier', async () => {
    poser(true, { data: { dossier: true } })
    monter()
    expect(await screen.findByText('Ce qu’il reste à envoyer')).toBeTruthy()
    expect(faux.rpcs).toContain('droits_sur_le_dossier')
    expect(lu('pieces')[0].filtres).toEqual([['dossier_id', 'dossier-de-test']])
    expect(screen.getByText('Mon échéancier')).toBeTruthy()
    // DEMO-ENVOIS-Q1 (B) : la liste montre les pièces du dossier, la phrase le dit, plus « tout ce que tu as déposé ».
    expect(screen.getByText(PHRASE_DES_DERNIERS_ENVOIS_DU_DOSSIER)).toBeTruthy()
    expect(screen.queryByText('Tout ce que tu as déposé arrive ici')).toBeNull()
  })

  it('sans la case : « Tes dépôts » seuls, par leur auteur ; rien de ce que B6c ferme n’est lu ni offert', async () => {
    poser(true, { data: { dossier: false } })
    monter()
    expect(await screen.findByText(typo(PHRASE_DE_TES_DEPOTS))).toBeTruthy()
    expect(screen.getByText('recu.pdf')).toBeTruthy()
    expect(lu('pieces').map((l) => l.filtres)).toEqual([[['dossier_id', 'dossier-de-test'], ['uploaded_by', 'moi']]])
    expect(lu('documents_divers').map((l) => l.filtres)).toEqual([[['dossier_id', 'dossier-de-test'], ['deposant', 'moi']]])
    expect(lu('cotisations_declarees')).toEqual([])
    expect(lu('exercices_clotures')).toEqual([])
    await waitFor(() => expect(faux.rpcs).toContain('phase_des_exercices'))
    for (const fermee of ['couverture_du_releve', 'pieces_jointes_ecartees_du_client', 'honoraires_deposes_au_dossier']) {
      expect(faux.rpcs).not.toContain(fermee)
    }
    expect(screen.queryByText('Ce qu’il reste à envoyer')).toBeNull()
    expect(screen.queryByText(/^Relevés 2026/)).toBeNull()
    expect(screen.queryByText(/^Cotisations 2026/)).toBeNull()
    for (const tuile of ['Mon échéancier', 'Mes informations', 'Mes demandes']) expect(screen.queryByText(tuile)).toBeNull()
    // Le dépôt, lui, reste offert.
    expect(screen.getByText('Prendre une photo')).toBeTruthy()
  })

  it('la case illisible : rien de lu, et c’est dit', async () => {
    poser(true, { error: { message: 'permission denied' } })
    monter()
    expect((await screen.findByRole('alert')).textContent).toMatch(/Ton accès n’a pas pu être vérifié/)
    expect(lu('pieces')).toEqual([])
    expect(lu('documents_divers')).toEqual([])
    expect(screen.queryByText('Mon échéancier')).toBeNull()
  })
})
