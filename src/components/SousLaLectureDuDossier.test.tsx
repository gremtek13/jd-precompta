import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SousLaLectureDuDossier from './SousLaLectureDuDossier'
import { PHRASE_DE_LA_ROUTE_FERMEE } from '../lib/lecturesDuClient'

// LA PORTE DES ROUTES DU DOSSIER ENTIER (B6b, seconde partie ; conception 61, § 6.6) : « Mes informations », « Mes demandes »,
// « Mon échéancier ». Baissé : l'écran, sur-le-champ, sans relire la case. Levé : l'écran ne se MONTE que sur la case relue et
// vraie — avant, ni lecture ni geste ; sans elle, la page le dit ; illisible, aussi.
const faux = vi.hoisted(() => ({
  droits: { data: null as unknown, error: null as { message: string } | null },
  rpcs: [] as { nom: string; args: unknown }[],
  // La réponse attend que le test la libère : la porte se regarde PENDANT la lecture.
  porte: null as Promise<void> | null,
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: (nom: string, args: unknown) => {
      faux.rpcs.push({ nom, args })
      const reponse = async () => { await faux.porte; return { ...faux.droits, count: null, status: 200, statusText: '' } }
      return { then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => reponse().then(suite, echec) }
    },
  },
}))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ dossierActifId: 'dossier-de-test' }) }))

// L'écran gardé : il ne doit pas même se monter quand la porte est fermée.
const montes = vi.hoisted(() => ({ n: 0 }))
function Ecran() { montes.n += 1; return <p>L’écran gardé</p> }

function poser(droits: { data?: unknown; error?: { message: string } | null }) {
  faux.droits = { data: droits.data ?? null, error: droits.error ?? null }
  faux.rpcs = []
  faux.porte = null
  montes.n = 0
}
const monter = (resserrees: boolean) =>
  render(<SousLaLectureDuDossier titre="Mes informations" resserrees={resserrees}><Ecran /></SousLaLectureDuDossier>)

beforeEach(() => poser({ data: { dossier: true } }))

describe('la porte, le drapeau baissé', () => {
  it('monte l’écran sur-le-champ, sans relire la case — même d’un accès qui ne l’a pas', () => {
    poser({ data: { dossier: false } })
    monter(false)
    expect(screen.getByText('L’écran gardé')).toBeTruthy()
    expect(faux.rpcs).toEqual([])
  })
})

describe('la porte, le drapeau levé', () => {
  it('relit la case sur la société affichée, et ne monte rien avant son retour', async () => {
    let liberer = () => {}
    faux.porte = new Promise((r) => { liberer = r })
    monter(true)
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(montes.n).toBe(0)
    expect(faux.rpcs).toEqual([{ nom: 'droits_sur_le_dossier', args: { p_dossier_id: 'dossier-de-test' } }])
    liberer()
    expect(await screen.findByText('L’écran gardé')).toBeTruthy()
  })

  it('sans la case : la page le dit, l’écran ne se monte pas', async () => {
    poser({ data: { dossier: false } })
    monter(true)
    expect((await screen.findByRole('status')).textContent).toBe(PHRASE_DE_LA_ROUTE_FERMEE)
    expect(screen.getByRole('heading', { name: 'Mes informations' })).toBeTruthy()
    expect(montes.n).toBe(0)
  })

  it('la case illisible (refus, forme inattendue) : le côté fermé, et c’est dit', async () => {
    for (const droits of [{ error: { message: 'permission denied' } }, { data: { ventes: true } }]) {
      poser(droits)
      const { unmount } = monter(true)
      expect((await screen.findByRole('alert')).textContent).toMatch(/Ton accès n’a pas pu être vérifié/)
      expect(montes.n).toBe(0)
      unmount()
    }
  })
})
