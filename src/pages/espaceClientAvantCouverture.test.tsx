import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ClientHome from './ClientHome'
import ClientSimulation from './ClientSimulation'
import ClientUpload from './ClientUpload'
import { SIMULATION_SANS_BANQUE } from '../lib/couvertureReleve'

// L'ESPACE CLIENT DRAPEAU BAISSÉ (étape P7) : ce qu'il était avant que la couverture du relevé soit en base — la
// migration `banque_du_client`, appliquée le 10/10/2026, que l'export porte depuis. `COUVERTURE_EXPORTEE` faux, RIEN ne
// change pour le client : l'Accueil et « Mes pièces » lisent les mouvements comme avant, sans appeler aucune fonction,
// et « Ma simulation » s'affiche à un accès qui ne porte aucune case. Le drapeau est FORCÉ ici, pour que ce
// comportement reste éprouvé après la bascule, tant que son code existe ; le drapeau levé se joue dans
// ClientHome.couverture.test.tsx, ClientUpload.couverture.test.tsx et ClientSimulation.banque.test.tsx, et les autres
// tests des trois écrans valent dans les deux états.
// SIM-COUV-Q1 (A), levé le 25/12/2026 : la projection lit les mois reçus du relevé, que ce faux ne sert pas ; tous reçus ici (ce
// que la projection attend se joue dans ClientSimulation.test.tsx). SIM-COUV-Q2 (A), levé le 27/12/2026 : les comptes un par un aussi,
// un seul, contrôlé depuis 2024 et tout reçu.
vi.mock('../lib/exportParPeriodeLecture', () => ({
  lireLesMoisRecusDuReleve: () => Promise.resolve({
    ok: true, recu: () => true, premierJourControle: '2024-01-01',
    parCompte: [{ nom: null, premierJourControle: '2024-01-01', attendu: () => true, recu: () => true, couverture: () => null }],
  }),
}))
vi.mock('../lib/couvertureReleve', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/couvertureReleve')>(),
  COUVERTURE_EXPORTEE: false,
}))
// Avant P7, la lecture des pièces jointes écartées (ligne 22.9, `pieces_jointes_ecartees_du_client`) n'existait pas
// davantage : « Mes pièces » n'appelait aucune fonction. Ce monde-là se force entier.
vi.mock('../lib/piecesJointesEcarteesClient', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/piecesJointesEcarteesClient')>(),
  ECARTEES_DU_CLIENT_EXPORTEES: false,
}))
// Ni l'état du dossier chez le cabinet (étape C2, `phase_des_exercices`, en production depuis le 07/11/2026) : l'accueil
// n'en demandait pas.
vi.mock('../lib/etatDuDossier', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/etatDuDossier')>(),
  ETAT_DU_DOSSIER_EXPORTE: false,
}))
// Ni les ventes facturées de « Ma simulation » (chantier EC-Q3, étape VF8e), que la base ne rend qu'à la case « Banque »
// (`ventes_facturees_de_la_simulation`, sous `gere_la_banque`, un prédicat de P7) : « Ma simulation » n'en demandait pas.
vi.mock('../lib/simulationVentesFacturees', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/simulationVentesFacturees')>(),
  SIMULATION_VENTES_FACTUREES_EXPORTEE: false,
}))
// Ni les honoraires que le cabinet dépose chez son client (ligne 47, LM8, `honoraires_deposes_au_dossier`, en production depuis
// le 12/11/2026) : « Mes pièces » n'en lisait pas.
vi.mock('../lib/depotDesHonoraires', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/depotDesHonoraires')>(),
  DEPOT_DES_HONORAIRES_PREVU: false,
}))
// Ni la case « Dossier » relue (B6c, `lectures_du_client_resserrees`, 297) : l'accueil et « Mes pièces » lisaient le dossier
// entier sans rien demander.
vi.mock('../lib/caseDossier', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/caseDossier')>(),
  LECTURES_DU_CLIENT_RESSERREES: false,
}))

const faux = vi.hoisted(() => ({
  parTable: {} as Record<string, unknown[]>,
  demandees: [] as string[],
  rpcs: [] as string[],
}))

// Une doublure sans filtres : ce fichier compte ce que les écrans DEMANDENT, pas ce qu'ils calculent (leurs propres
// tests le gardent). Toute méthode de chaîne rend la chaîne ; la lecture rend la table, en tranches.
vi.mock('../lib/supabase', () => {
  const chaine = (table: string): unknown => {
    let debut = 0
    let fin = Number.MAX_SAFE_INTEGER
    const lignes = () => faux.parTable[table] ?? []
    const proxy: unknown = new Proxy({}, {
      get: (_cible, cle) => {
        if (cle === 'then') {
          return (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => {
            faux.demandees.push(table)
            return Promise.resolve({ data: lignes().slice(debut, fin + 1), error: null, count: lignes().length }).then(suite, echec)
          }
        }
        if (cle === 'range') return (d: number, f: number) => { debut = d; fin = f; return proxy }
        if (cle === 'maybeSingle' || cle === 'single') {
          return () => { faux.demandees.push(table); return Promise.resolve({ data: lignes()[0] ?? null, error: null }) }
        }
        return () => proxy
      },
    })
    return proxy
  }
  return {
    supabase: {
      from: (table: string) => chaine(table),
      rpc: (nom: string) => { faux.rpcs.push(nom); return Promise.resolve({ data: null, error: { message: `fonction inattendue : ${nom}` } }) },
    },
  }
})

vi.mock('../lib/depot', () => ({ deposerFichier: async () => ({ statut: 'erreur', message: 'non joué ici' }) }))

// Un accès SANS AUCUNE CASE : drapeau baissé, rien ne lui est retiré.
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ dossierActifId: 'dossier-de-test', prenom: null, mesSocietes: [], droitsParDossier: {} }),
}))

function poser() {
  faux.parTable = {
    dossiers: [{ id: 'dossier-de-test', nom: 'Dossier de test', assujetti_tva: false, mode_comptable: 'tresorerie' }],
    // Janvier seul au relevé ; 2025 est clos : seul 2026 se réclame, et les mois disent tout.
    lignes_bancaires: [{ id: 'l1', dossier_id: 'dossier-de-test', date: '2026-01-15' }],
    exercices_clotures: [{ annee: 2025 }],
  }
  faux.demandees = []
  faux.rpcs = []
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-09-25T10:00:00Z')); poser() })
afterEach(() => { vi.useRealTimers() })

describe('l’espace client, drapeau baissé : rien ne change', () => {
  it('l’Accueil lit les mouvements, en tire les mois manquants, et n’appelle aucune fonction', async () => {
    render(<MemoryRouter><ClientHome /></MemoryRouter>)
    expect(await screen.findByText(/Mois manquants : février, mars/)).toBeTruthy()
    expect(faux.demandees).toContain('lignes_bancaires')
    expect(faux.rpcs).toEqual([])
  })

  it('« Mes pièces » de même', async () => {
    render(<MemoryRouter><ClientUpload /></MemoryRouter>)
    const libelle = await screen.findByText('Relevés bancaires 2026')
    await waitFor(() => expect(libelle.nextElementSibling?.textContent ?? '').toMatch(/^Mois manquants\s: février, mars/))
    expect(faux.demandees).toContain('lignes_bancaires')
    expect(faux.rpcs).toEqual([])
  })

  it('« Ma simulation » s’affiche à un accès sans aucune case, lit le relevé, et ne demande pas les droits à la base', async () => {
    render(<MemoryRouter><ClientSimulation /></MemoryRouter>)
    // SIM-MOIS-Q1 (A) : la date couverte se dit à la place de « à ce jour » (le faux couvre tout).
    expect(await screen.findByText(/^Recettes encaissées au \d{2}\/\d{2}\/\d{4}$/)).toBeTruthy()
    expect(screen.queryByText(SIMULATION_SANS_BANQUE.replace(/\u00a0/g, ' '))).toBeNull()
    expect(faux.demandees).toContain('lignes_bancaires')
    expect(faux.rpcs).toEqual([])
  })
})
