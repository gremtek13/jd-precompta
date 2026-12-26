import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FichePiece, { PIECE_CHANGEE_DEPUIS } from './FichePiece'
import type { Piece } from '../../lib/types'
import type { DonneesHorsDeFrance } from './FicheHorsDeFrance'
import { ECARTS_ET_DECLARATIONS_VIDES } from '../../test/ereportingDeLaPiece'
import { TIERS_DES_PIECES_COMME_HIER } from '../../lib/tiersDesPiecesEnSante'
import type { PieceEtSaPart } from '../../lib/partNonDeductibleVue'

// POSER LA PART PUIS VALIDER LA MÊME FICHE (relecture du 26/12/2026). Les fonctions de la part écrivent sur la ligne de la pièce, et
// la base y avance `updated_at` (`_version_tenue_par_la_base`) : la fiche, qui retient cette version à son enregistrement, se
// refusait toujours ensuite (PIECE_CHANGEE_DEPUIS). Ce test joue le parcours entier sur un faux client qui tient la version comme
// la base : la fiche écrit sous la version que la base a rendue après le geste, et le filtre sur `updated_at` reste posé.

const HORS_DE_FRANCE: DonneesHorsDeFrance = {
  lecture: { fiches: [], taux: [], motif: null }, relire: async () => {}, anneeFigeante: null, gelIncomplet: null, pieces: [],
  ...ECARTS_ET_DECLARATIONS_VIDES,
}

const faux = vi.hoisted(() => ({
  version: '2026-03-12T09:00:00Z',
  part: null as number | null,
  rpc: [] as string[],
  misesAJour: [] as { payload: Record<string, unknown>; filtres: [string, unknown][]; ecrite: boolean }[],
  lectureDeLaVersion: 'ok' as 'ok' | 'refusee',
}))

vi.mock('../../lib/partNonDeductible', async (original) => ({
  ...await original<typeof import('../../lib/partNonDeductible')>(),
  get PART_NON_DEDUCTIBLE_PREVUE() { return true },
}))
vi.mock('./AchatDeLaPiece', () => ({ default: () => null }))
// La lecture de la section : la pièce telle que le faux la tient (ses tests à elle éprouvent la vraie lecture).
vi.mock('../../lib/partNonDeductibleLecture', () => ({
  lireLaPartDeLaPiece: async (dossierId: string, pieceId: string) => {
    const piece: PieceEtSaPart = {
      id: pieceId, dossier_id: dossierId, nom_fichier: 'restaurant.pdf', type_piece: 'achat', statut: 'a_valider',
      date_piece: '2026-03-12', montant_ttc: 18, part_personnelle_raison: faux.part === null ? null : 'repas',
      part_personnelle_centimes: faux.part, repas_nombre: faux.part === null ? null : 1,
      repas_valeur_domicile_centimes: faux.part === null ? null : 550, repas_limite_centimes: faux.part === null ? null : 2140,
      usage_pro_numerateur: null, usage_pro_denominateur: null,
      part_personnelle_posee_par: faux.part === null ? null : 'u1', part_personnelle_posee_le: faux.part === null ? null : '2026-03-13',
    }
    return { etat: 'lue', dossierId, pieceId, piece, immobilisee: false }
  },
}))
vi.mock('../../lib/supabase', () => {
  // La base avance la version à chaque mise à jour de la pièce, comme `tenir_la_version()`.
  let horloge = 0
  const avancer = () => { horloge += 1; faux.version = `2026-03-13T10:00:0${horloge}Z` }
  return {
    supabase: {
      rpc: (nom: string) => {
        faux.rpc.push(nom)
        if (nom === 'poser_part_des_repas') faux.part = 550
        if (nom === 'retirer_part_personnelle') faux.part = null
        avancer()
        return Promise.resolve({ data: null, error: null })
      },
      from: (table: string) => {
        if (table === 'piece_textes_ocr') {
          return { select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }) }) }
        }
        if (table === 'pieces') {
          return {
            select: (colonnes: string) => {
              const lecture = {
                eq: () => lecture,
                maybeSingle: () => Promise.resolve(faux.lectureDeLaVersion === 'refusee'
                  ? { data: null, error: { message: 'refus', code: '42501' } }
                  : { data: colonnes.includes('updated_at') ? { id: 'piece-1', updated_at: faux.version } : { id: 'piece-1' }, error: null }),
              }
              return lecture
            },
            update: (payload: Record<string, unknown>) => {
              const filtres: [string, unknown][] = []
              const requete = {
                eq: (c: string, v: unknown) => { filtres.push([c, v]); return requete },
                is: (c: string, v: unknown) => { filtres.push([c, v]); return requete },
                select: () => ({
                  maybeSingle: () => {
                    const retenue = filtres.find(([c]) => c === 'updated_at')
                    const ecrite = retenue === undefined || retenue[1] === faux.version
                    faux.misesAJour.push({ payload, filtres: [...filtres], ecrite })
                    if (ecrite) avancer()
                    return Promise.resolve({ data: ecrite ? { id: 'piece-1' } : null, error: null })
                  },
                }),
              }
              return requete
            },
          }
        }
        throw new Error(`Table non attendue dans ce test : ${table}`)
      },
      storage: { from: () => ({ createSignedUrl: () => Promise.resolve({ data: null, error: { message: 'non utilisé' } }) }) },
      auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1' } } }) },
    },
  }
})
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ monCabinetId: null }) }))
vi.mock('../../lib/extraction', () => ({
  hashFichier: () => Promise.resolve('empreinte-de-test'),
  fichierDejaPresent: () => Promise.resolve(false),
  extractPiece: () => { throw new Error('aucune extraction attendue') },
}))

function noteDeRestaurant(): Piece {
  return {
    id: 'piece-1', dossier_id: 'd1', uploaded_by: 'u1', source: 'upload',
    storage_path: 'd1/1700000000000-restaurant.pdf', nom_fichier: 'restaurant.pdf', storage_hash: 'h',
    date_piece: '2026-03-12', tiers: 'Brasserie du Port', montant_ht: 16.36, montant_tva: 1.64,
    montant_ttc: 18, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'a_valider', confiance: 'haute', superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null,
    facture_id: null, vente_hors_des_factures: false,
    created_at: '2026-03-12T09:00:00Z', updated_at: '2026-03-12T09:00:00Z',
  }
}

function monter(onValidee = vi.fn(), onSaved = vi.fn()) {
  render(
    <FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER}
      dossierId="d1" categories={[]} sousDossiers={[]} tiersCategories={[]} tiersCategoriesCabinet={[]} tiersConnus={[]}
      piece={noteDeRestaurant()} commentaires={[]} onClose={() => {}} onSaved={onSaved} onValidee={onValidee} horsDeFrance={HORS_DE_FRANCE}
      onCommentaireAjoute={() => {}} onCommentaireSupprime={() => {}} figeePar={null}
    />,
  )
  return { onValidee, onSaved }
}

afterEach(() => {
  cleanup()
  faux.version = '2026-03-12T09:00:00Z'; faux.part = null; faux.rpc = []; faux.misesAJour = []; faux.lectureDeLaVersion = 'ok'
  vi.restoreAllMocks()
})

async function poserUnRepas() {
  fireEvent.change(await screen.findByLabelText('Raison'), { target: { value: 'repas' } })
  fireEvent.change(screen.getByLabelText('Nombre de repas de la note'), { target: { value: '1' } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Poser la part' })) })
  expect(await screen.findByText('La part personnelle est posée.')).toBeTruthy()
}

describe('FichePiece — poser la part non déductible, puis valider la même fiche', () => {
  it('poser une part puis valider la fiche écrit la pièce sous la version que la base a rendue', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { onValidee } = monter()
    await poserUnRepas()
    expect(faux.rpc).toEqual(['poser_part_des_repas'])
    const versionApresLaPart = faux.version
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Valider' })) })
    await waitFor(() => expect(faux.misesAJour).toHaveLength(1))
    const [miseAJour] = faux.misesAJour
    // La règle VERS-Q1 reste : la mise à jour retient la version, celle que le geste de la part a laissée.
    expect(miseAJour.filtres).toContainEqual(['updated_at', versionApresLaPart])
    expect(miseAJour.ecrite).toBe(true)
    expect(miseAJour.payload.statut).toBe('validee')
    expect(screen.queryByText(PIECE_CHANGEE_DEPUIS)).toBeNull()
    expect(onValidee).toHaveBeenCalledWith('piece-1')
  })

  it('retirer la part puis enregistrer : la même version rendue', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    await poserUnRepas()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retirer la part' })) })
    expect(await screen.findByText(/La part personnelle est retirée/)).toBeTruthy()
    const versionApresLeRetrait = faux.version
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer sans valider' })) })
    await waitFor(() => expect(faux.misesAJour).toHaveLength(1))
    expect(faux.misesAJour[0].filtres).toContainEqual(['updated_at', versionApresLeRetrait])
    expect(faux.misesAJour[0].ecrite).toBe(true)
    expect(screen.queryByText(PIECE_CHANGEE_DEPUIS)).toBeNull()
  })

  it('la version illisible après le geste : la fiche garde celle qu’elle a lue et le refus se dit, jamais sans filtre', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.lectureDeLaVersion = 'refusee'
    monter()
    await poserUnRepas()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Valider' })) })
    await waitFor(() => expect(faux.misesAJour).toHaveLength(1))
    expect(faux.misesAJour[0].filtres).toContainEqual(['updated_at', '2026-03-12T09:00:00Z'])
    expect(faux.misesAJour[0].ecrite).toBe(false)
    expect(await screen.findByText(PIECE_CHANGEE_DEPUIS)).toBeTruthy()
  })
})
