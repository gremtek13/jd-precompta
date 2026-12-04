import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider, useAuth } from './AuthContext'

// LA CASE « DOSSIER » LUE PAR LE CONTEXTE, LE DRAPEAU LEVÉ (B6b, relecture adverse du 04/12/2026) : la lecture des accès du
// client demande `droit_dossier`, et le droit `dossier` arrive dans `droitsParDossier`. Retirer la colonne de la constante des
// colonnes (AuthContext.tsx) fait rougir ce test : la colonne n'est plus demandée, le droit reste faux. L'état baissé est celui
// d'AuthContext.test.tsx, qui garde la lecture d'hier au caractère près.

vi.mock('../lib/caseDossier', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/caseDossier')>(),
  CASE_DOSSIER_PREVUE: true,
}))
vi.mock('../lib/troisCasesDeLAcces', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/troisCasesDeLAcces')>(),
  TROIS_CASES_EXPORTEES: true,
}))

const faux = vi.hoisted(() => ({
  acces: [] as Record<string, unknown>[],
  colonnesLues: [] as string[],
}))

vi.mock('../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatIn } = await import('../test/filtresPostgrest')
  return {
    supabase: {
      auth: {
        getSession: async () => ({ data: { session: { access_token: 'jeton', user: { id: 'u3', email: 'client@exemple.fr' } } } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
        signOut: () => Promise.resolve({ error: null }),
      },
      from: (table: string) => {
        let colonnes = ''
        const predicats: ReturnType<typeof predicatEq>[] = []
        const chaine: Record<string, unknown> = {}
        Object.assign(chaine, {
          select: (c: string) => { colonnes = c; return chaine },
          eq: (colonne: string, valeur: string) => { predicats.push(predicatEq(colonne, valeur)); return chaine },
          in: (colonne: string, valeurs: string[]) => { predicats.push(predicatIn(colonne, valeurs)); return chaine },
          maybeSingle: async () => ({ data: null, error: null }),
          then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => {
            const reponse = () => {
              if (table === 'memberships') {
                faux.colonnesLues.push(colonnes)
                const noms = colonnes.split(',').map((c) => c.trim())
                // Comme PostgREST : une colonne que la requête ne nomme pas n'arrive pas.
                return {
                  data: filtrer(faux.acces, predicats).map((l) => Object.fromEntries(noms.filter((n) => n in l).map((n) => [n, l[n]]))),
                  error: null,
                }
              }
              if (table === 'dossiers') return { data: [{ id: 'd1', nom: 'Société d1', cabinet_id: 'c1' }], error: null }
              throw new Error(`lecture inattendue : ${table}`)
            }
            return Promise.resolve().then(reponse).then(suite, echec)
          },
        })
        return chaine
      },
      rpc: () => Promise.resolve({ data: false, error: null }),
    },
  }
})

function Sonde() {
  const { loading, droitsParDossier: droits } = useAuth()
  return <p>{loading ? 'chargement' : `dossier=${droits.d1?.dossier === true ? 'oui' : 'non'}`}</p>
}

beforeEach(() => { faux.colonnesLues = [] })

describe('AuthProvider — la case « Dossier », drapeau levé', () => {
  it('la lecture demande `droit_dossier`, et le droit `dossier` arrive dans le contexte', async () => {
    faux.acces = [{
      id: 'm1', user_id: 'u3', dossier_id: 'd1', role: 'client', email: null,
      droit_ventes: false, droit_banque: false, droit_caisse: false, droit_comptes: false,
      droit_achats: false, droit_frais: false, droit_documents: false, droit_dossier: true,
    }]
    render(<AuthProvider><Sonde /></AuthProvider>)
    expect(await screen.findByText('dossier=oui')).toBeTruthy()
    expect(faux.colonnesLues.some((c) => c.includes('droit_dossier'))).toBe(true)
  })

  it('une case « Dossier » décochée n’accorde rien', async () => {
    faux.acces = [{ id: 'm1', user_id: 'u3', dossier_id: 'd1', role: 'client', email: null, droit_dossier: false }]
    render(<AuthProvider><Sonde /></AuthProvider>)
    expect(await screen.findByText('dossier=non')).toBeTruthy()
  })
})
