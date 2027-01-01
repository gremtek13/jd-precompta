import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { lireRetourDuLien } from './lib/recuperationMotDePasse'

// LA PORTE DU SECOND TEMPS (C7, la double authentification EXIGÉE en base ; préparée 20, drapeau baissé : levé ici par un
// accesseur), de bout en bout : le vrai AuthProvider, la vraie porte, la vraie lecture de `ma_double_authentification`.
// prep-20#3 (relecture des préparées du 01/01/2027) : après `retirer_second_facteur`, la base refuse tout jeton émis avant le
// retrait, code donné ou non, exigé ou non — et la porte ouvrait quand même l'application (à aal2 sans rien lire), dont chaque
// écran tombait sur le refus DF403. Elle mène désormais une telle session à la reconnexion, avant tout écran, et le dit aussi à
// l'onglet resté ouvert, quand on y revient.

const b64url = (valeur: unknown) => Buffer.from(JSON.stringify(valeur)).toString('base64url')
const jeton = (aal: string) => `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: 'u', aal })}.c2lnbmF0dXJl`
const FACTEUR = { id: 'f1', friendly_name: 'Téléphone', factor_type: 'totp', status: 'verified', created_at: '2026-11-01T09:00:00Z' }

type SessionFausse = { access_token: string; user: { id: string; email: string; factors?: unknown[] } }
const faux = vi.hoisted(() => ({
  rappel: null as null | ((evenement: string, session: unknown) => void),
  session: null as null | SessionFausse,
  chefs: new Set<string>(),
  exigence: null as unknown,
  lectureRatee: false,
  lectures: 0,
  deconnexions: 0,
  ecrans: [] as string[],
  visibilite: 'visible' as DocumentVisibilityState,
}))

vi.mock('./lib/deuxFacteursExiges', async (original) => {
  const m = await original<typeof import('./lib/deuxFacteursExiges')>()
  return { ...m, get DEUX_FACTEURS_EXIGES_EXPORTE() { return true } }
})

vi.mock('./lib/supabase', () => {
  function chaine(table: string) {
    let compte = ''
    const c = {
      select: () => c,
      eq: (_colonne: string, valeur: string) => { compte = valeur; return c },
      in: () => c,
      maybeSingle: async () => ({ data: table === 'cabinet_admins' && faux.chefs.has(compte) ? { cabinet_id: 'cab1', role: 'comptable_en_chef' } : null, error: null }),
      then: (resolu: (r: unknown) => unknown, rejete: (e: unknown) => unknown) =>
        Promise.resolve({ data: table === 'memberships' ? [{ dossier_id: 'd1' }] : [{ id: 'd1', nom: 'Dossier fictif', cabinet_id: 'cab1' }], error: null }).then(resolu, rejete),
    }
    return c
  }
  return {
    supabase: {
      auth: {
        getSession: async () => ({ data: { session: faux.session }, error: null }),
        onAuthStateChange: (rappel: (evenement: string, session: unknown) => void) => {
          faux.rappel = rappel
          return { data: { subscription: { unsubscribe: () => { faux.rappel = null } } } }
        },
        signOut: async () => {
          faux.deconnexions += 1
          faux.session = null
          faux.rappel?.('SIGNED_OUT', null)
          return { error: null }
        },
        updateUser: async () => ({ data: { user: null }, error: null }),
        mfa: { challenge: async () => ({ data: { id: 'c1' }, error: null }), verify: async () => ({ data: null, error: null }) },
      },
      from: (table: string) => chaine(table),
      rpc: async (nom: string) => {
        if (nom !== 'ma_double_authentification') return { data: false, error: null }
        faux.lectures += 1
        return faux.lectureRatee
          ? { data: null, error: { code: 'PGRST000', message: 'panne', details: null, hint: null } }
          : { data: faux.exigence, error: null }
      },
    },
  }
})

vi.mock('./components/Layout', async () => {
  const { Outlet } = await import('react-router-dom')
  return { default: () => <Outlet /> }
})
vi.mock('./pages/DossiersList', async () => {
  const { useEffect } = await import('react')
  return { default: function ListeDouble() { useEffect(() => { faux.ecrans.push('liste des dossiers') }, []); return <p>Liste des dossiers</p> } }
})
vi.mock('./pages/ClientHome', async () => {
  const { useEffect } = await import('react')
  return { default: function AccueilDouble() { useEffect(() => { faux.ecrans.push('accueil du client') }, []); return <p>Accueil du client</p> } }
})
vi.mock('./pages/DossierDetail', () => ({ default: () => <p>Dossier</p> }))
vi.mock('./pages/ClientUpload', () => ({ default: () => <p>Mes pièces</p> }))
vi.mock('./pages/ClientInformations', () => ({ default: () => <p>Mes informations</p> }))
vi.mock('./pages/ClientSimulation', () => ({ default: () => <p>Ma simulation</p> }))
vi.mock('./pages/SuperAdminPage', () => ({ default: () => <p>Comptes master</p> }))
vi.mock('./pages/EquipePage', () => ({ default: () => <p>Équipe</p> }))
vi.mock('./pages/CabinetBrandingPage', () => ({ default: () => <p>Apparence</p> }))
vi.mock('./pages/RetourBanque', () => ({ default: () => <p>Retour de la banque</p> }))

const CHEF = { id: 'u-chef', email: 'chef@cabinet-fictif.fr' }
const CLIENT = { id: 'u-client', email: 'client@exemple-fictif.fr' }
const RECONNEXION = /^Le second facteur de ce compte a été retiré/

function monter(session: SessionFausse, exigence: unknown) {
  faux.session = session
  faux.exigence = exigence
  render(<App retourDuLien={lireRetourDuLien('https://compta.jdarnis.fr/#/')} />)
}

function changerDeVisibilite(v: DocumentVisibilityState) {
  faux.visibilite = v
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
}

beforeEach(() => {
  faux.rappel = null
  faux.session = null
  faux.chefs = new Set([CHEF.id])
  faux.exigence = null
  faux.lectureRatee = false
  faux.lectures = 0
  faux.deconnexions = 0
  faux.ecrans = []
  faux.visibilite = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => faux.visibilite })
  window.location.hash = '#/'
})

describe('la porte du second temps, après un retrait du second facteur (prep-20#3)', () => {
  it('aal2, un retrait après le jeton : la reconnexion, aucun écran ; « Se reconnecter » ferme la session', async () => {
    monter({ access_token: jeton('aal2'), user: { ...CHEF, factors: [FACTEUR] } }, { exigee: true, satisfaite: false, espace: 'cabinet' })
    expect((await screen.findByRole('alert')).textContent).toMatch(RECONNEXION)
    expect(faux.ecrans).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Se reconnecter' }))
    await waitFor(() => expect(faux.deconnexions).toBe(1))
    expect(faux.ecrans).toEqual([])
  })

  it('aal1, un compte non exigé après un retrait : la reconnexion, ni l’application ni l’inscription', async () => {
    faux.chefs = new Set()
    monter({ access_token: jeton('aal1'), user: { ...CLIENT, factors: [] } }, { exigee: false, satisfaite: false, espace: 'client' })
    expect((await screen.findByRole('alert')).textContent).toMatch(RECONNEXION)
    expect(screen.queryByRole('heading', { name: 'Double authentification exigée' })).toBeNull()
    expect(faux.ecrans).toEqual([])
  })

  it('aal2 satisfaite : l’application, après la lecture de la porte', async () => {
    monter({ access_token: jeton('aal2'), user: { ...CHEF, factors: [FACTEUR] } }, { exigee: true, satisfaite: true, espace: 'cabinet' })
    expect(await screen.findByText('Liste des dossiers')).toBeTruthy()
    expect(faux.lectures).toBe(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('exigé sans facteur à aal1 : l’inscription, comme hier', async () => {
    monter({ access_token: jeton('aal1'), user: { ...CHEF, factors: [] } }, { exigee: true, satisfaite: false, espace: 'cabinet' })
    expect(await screen.findByRole('heading', { name: 'Double authentification exigée' })).toBeTruthy()
    expect(faux.ecrans).toEqual([])
  })

  it('l’onglet resté ouvert : au retour, la reconnexion remplace l’application ; une relecture ratée la laisse ouverte', async () => {
    monter({ access_token: jeton('aal2'), user: { ...CHEF, factors: [FACTEUR] } }, { exigee: false, satisfaite: true, espace: 'cabinet' })
    expect(await screen.findByText('Liste des dossiers')).toBeTruthy()
    // Une relecture ratée (le réseau, au retour) : rien ne se démonte, l'application reste.
    faux.lectureRatee = true
    changerDeVisibilite('hidden')
    changerDeVisibilite('visible')
    await waitFor(() => expect(faux.lectures).toBe(2))
    expect(screen.getByText('Liste des dossiers')).toBeTruthy()
    expect(faux.ecrans).toEqual(['liste des dossiers'])
    // Le retrait, fait depuis un autre appareil pendant que l'onglet était caché.
    faux.lectureRatee = false
    faux.exigence = { exigee: false, satisfaite: false, espace: 'cabinet' }
    changerDeVisibilite('hidden')
    changerDeVisibilite('visible')
    expect((await screen.findByRole('alert')).textContent).toMatch(RECONNEXION)
    expect(screen.queryByText('Liste des dossiers')).toBeNull()
  })
})
