import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ClientUpload from './ClientUpload'
import { deposerFichier, type ResultatDepot } from '../lib/depot'
import { DEPOT_SANS_CONNEXION } from '../lib/coupureDuReseau'
import { heureDuDepot } from '../lib/retourDuDepot'
import type { Piece } from '../lib/types'
import { typo } from '../lib/typographie'

// « MES PIÈCES » DEPUIS UN IPHONE (relecture adverse du 19/12/2026). L'appareil photo de l'iPhone nomme chaque photo
// « image.jpg » : dix refus « image.jpg : … » ne disaient pas lequel, et dix lignes « image.jpg » du même jour ne se
// distinguaient pas. Et un iPhone qui se met en veille au milieu d'un lot coupe le réseau : le bilan disait chaque fichier
// coupé, jamais combien étaient arrivés ni que le lot entier se redépose sans doublon. Le dépôt est simulé (lib/depot.ts a ses
// propres tests) : ce fichier garde le câblage de l'écran.
const faux = vi.hoisted(() => ({ parTable: {} as Record<string, unknown[]> }))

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
        maybeSingle: () => Promise.resolve(table === 'dossiers'
          ? { data: { code_email: null }, error: null }
          : { data: null, error: { message: `lecture inattendue : ${table}` } }),
        range: (d: number, f: number) => { debut = d; fin = f; return chaine },
        then: (suite: (r: { data: unknown[]; error: null; count: number }) => unknown) => {
          const toutes = faux.parTable[table] ?? []
          return Promise.resolve({ data: toutes.slice(debut, fin + 1), error: null, count: toutes.length }).then(suite)
        },
      })
      return chaine
    },
    rpc: async (nom: string) => {
      const { couvertureDe } = await import('../test/couvertureDuReleve')
      if (nom === 'pieces_jointes_ecartees_du_client') return { data: [], error: null }
      if (nom !== 'couverture_du_releve') return { data: null, error: { message: `fonction inattendue : ${nom}` } }
      return { data: couvertureDe([]), error: null }
    },
  },
}))

vi.mock('../lib/lecturesDuClientLecture', async (importOriginal) => {
  const DOSSIER_ENTIER = { etat: 'dossier' as const }
  return { ...await importOriginal<typeof import('../lib/lecturesDuClientLecture')>(), usePorteeDesLectures: () => DOSSIER_ENTIER }
})
vi.mock('../lib/depot', () => ({ deposerFichier: vi.fn() }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ dossierActifId: 'dossier-de-test' }) }))

function piece(o: Partial<Piece> = {}): Piece {
  return {
    id: 'p1', dossier_id: 'dossier-de-test', uploaded_by: null, source: 'upload',
    storage_path: 'dossier-de-test/a.jpg', nom_fichier: 'image.jpg', storage_hash: null,
    date_piece: '2026-09-01', tiers: 'FOURNISSEUR', montant_ht: null, montant_tva: null,
    montant_ttc: 120, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'a_valider', confiance: 'haute', superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2026-09-10T09:00:00Z', updated_at: '2026-09-10T09:00:00Z', ...o,
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-09-25T10:00:00Z'))
  faux.parTable = { pieces: [], documents_divers: [], cotisations_declarees: [], piece_commentaires: [], exercices_clotures: [] }
  vi.mocked(deposerFichier).mockReset()
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

async function monter() {
  const rendu = render(<MemoryRouter><ClientUpload /></MemoryRouter>)
  await waitFor(() => expect(screen.queryAllByText('Chargement…')).toHaveLength(0))
  return rendu
}

const photo = (contenu: string) => new File([contenu], 'image.jpg', { type: 'image/jpeg' })

function deposer(conteneur: HTMLElement, fichiers: File[]) {
  const champ = conteneur.querySelector('input[type="file"][multiple]') as HTMLInputElement
  return act(async () => { fireEvent.change(champ, { target: { files: fichiers } }) })
}

describe('« Mes pièces » depuis un iPhone', () => {
  it('dix photos « image.jpg » : chaque refus dit son rang dans le lot', async () => {
    const issues: ResultatDepot[] = [
      { statut: 'ok', cible: { type: 'piece', id: 'n1' } },
      { statut: 'erreur', message: 'il est vide (0 octet) : le fichier est à vérifier avant d’être renvoyé' },
      { statut: 'doublon' },
    ]
    vi.mocked(deposerFichier).mockImplementation(async (_d, f) => issues[Number(await f.text())])
    const { container } = await monter()
    await deposer(container, [photo('0'), photo('1'), photo('2')])
    const alerte = await screen.findByRole('alert')
    expect(alerte.textContent).toContain(typo('image.jpg (2e sur 3) : il est vide'))
    expect(alerte.textContent).toContain(typo('image.jpg (3e sur 3) : déjà déposé, pas réenvoyé.'))
    // Sans coupure, rien n'est dit de la connexion.
    expect(alerte.textContent).not.toMatch(/connexion/)
  })

  it('une coupure au milieu du lot : combien sont arrivés, et que le lot se redépose sans doublon', async () => {
    vi.mocked(deposerFichier).mockImplementation(async (_d, f) => (Number(await f.text()) < 2
      ? { statut: 'ok', cible: { type: 'piece', id: `n${await f.text()}` } }
      : { statut: 'erreur', message: DEPOT_SANS_CONNEXION, coupure: true }))
    const { container } = await monter()
    await deposer(container, [0, 1, 2, 3].map((i) => photo(String(i))))
    const alerte = await screen.findByRole('alert')
    expect(alerte.textContent).toContain(typo('image.jpg (3e sur 4) : la connexion à internet s’est coupée'))
    expect(alerte.textContent).toContain(typo('La connexion s’est coupée pendant l’envoi : 2 fichiers sur 4 sont arrivés.'))
    expect(alerte.textContent).toContain(typo('les fichiers déjà arrivés seront reconnus et pas envoyés deux fois.'))
    expect(screen.getByTestId('depot-reussi').textContent).toBe('2 fichiers envoyés')
  })

  it('deux dépôts du même nom disent leur heure ; un nom seul, sa date seule', async () => {
    faux.parTable.pieces = [
      piece({ id: 'p1', created_at: '2026-09-10T09:00:00Z' }),
      piece({ id: 'p2', created_at: '2026-09-10T09:07:00Z', storage_path: 'dossier-de-test/b.jpg' }),
      piece({ id: 'p3', nom_fichier: 'facture.pdf', created_at: '2026-09-10T08:00:00Z', storage_path: 'dossier-de-test/c.pdf' }),
    ]
    await monter()
    const cellules = screen.getAllByRole('cell').filter((c) => c.getAttribute('data-libelle') === 'Déposé le').map((c) => c.textContent)
    expect(cellules).toEqual([
      `10/09/2026 à ${heureDuDepot('2026-09-10T09:07:00Z')}`,
      `10/09/2026 à ${heureDuDepot('2026-09-10T09:00:00Z')}`,
      '10/09/2026',
    ])
  })
})
