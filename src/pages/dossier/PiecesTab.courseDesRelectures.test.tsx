import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AnneeProvider } from '../../context/AnneeContext'
import { EmplacementPanneauDroit, FournisseurPanneauDroit } from '../../components/PanneauDroit'
import PiecesTab from './PiecesTab'
import type { Piece } from '../../lib/types'
import type { ModeleComptable } from '../../lib/engagement'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../../test/modeles'

// PIECES-COURSE-Q1 (A), 29/12/2026 : LE CHARGEMENT DE L'ONGLET ET SES QUATRE RELECTURES PARTAGENT UN NUMÉRO PAR ÉTAT.
//
// Depuis COURSES-SETAWAIT-Q1, chaque relecture d'après un geste de la fiche — la caisse, les factures proposées, les fiches hors
// de France, les écarts d'e-reporting — ne pose son résultat que si elle est la dernière de SA sorte. Le chargement complet de
// l'onglet posait les mêmes quatre états sous un compteur à lui : une relecture lente, partie avant un chargement complet et
// revenue après lui, posait un état plus ancien par-dessus le sien. Ici, chacune des quatre : la relecture part et la base la
// retient (elle rend la base d'AVANT), le chargement complet part ensuite et revient (la base d'APRÈS), puis la relecture lente
// revient en dernier — l'écran garde l'état du chargement complet.
//
// La fiche est doublée : elle montre ce qu'elle REÇOIT des quatre états (la « marque » portée par le motif de chaque lecture) et
// offre les quatre relectures ; les quatre lectures sont doublées, chacune rendant la marque de la base au moment de la demande.
// Données FICTIVES.

const D = 'dossier-de-test'

type Sorte = 'caisse' | 'factures' | 'fiches' | 'ecarts'

const faux = vi.hoisted(() => ({
  parTable: {} as Record<string, Record<string, unknown>[]>,
  // L'état de la base des quatre lectures doublées, et, posée par un test, la porte qui retient une sorte.
  version: 'v1',
  retenues: {} as Partial<Record<'caisse' | 'factures' | 'fiches' | 'ecarts', Promise<void>>>,
}))

// La réponse d'une lecture doublée : la marque de la base AU MOMENT DE LA DEMANDE, rendue à la libération de sa porte.
function lectureDoublee<T>(sorte: Sorte, reponse: (marque: string) => T): Promise<T> {
  const lue = reponse(faux.version)
  const retenue = faux.retenues[sorte]
  return retenue ? retenue.then(() => lue) : Promise.resolve(lue)
}

vi.mock('../../lib/caisseDuDossierLecture', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/caisseDuDossierLecture')>()),
  lireLaCaisseDuDossier: (dossierId: string) => lectureDoublee('caisse', (marque) => ({ dossierId, etat: 'incomplete' as const, motif: marque })),
}))
vi.mock('../../lib/exemplairesDesFacturesLecture', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/exemplairesDesFacturesLecture')>()),
  lireLesFacturesProposees: () => lectureDoublee('factures', (marque) => ({ lignes: [], complete: false, motif: marque })),
}))
vi.mock('../../lib/piecesHorsDeFranceLecture', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/piecesHorsDeFranceLecture')>()),
  lireFichesHorsDeFrance: () => lectureDoublee('fiches', (marque) => ({ fiches: [], taux: [], motif: marque })),
}))
vi.mock('../../lib/regimesEreportingLecture', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/regimesEreportingLecture')>()),
  lireEcarts: () => lectureDoublee('ecarts', (marque) => ({ lignes: [], complete: false, motif: marque })),
}))

// La marque d'un état reçu par la fiche : le motif de sa lecture, « — » avant elle.
function marqueDe(lecture: unknown): string {
  return typeof lecture === 'object' && lecture !== null && 'motif' in lecture ? String(lecture.motif) : '—'
}

vi.mock('./FichePiece', () => ({
  default: (props: {
    caisse: { lecture: unknown; relire: () => Promise<void> } | null
    exemplaire: { factures: unknown; relireLesFactures: () => Promise<void> }
    horsDeFrance: { lecture: unknown; relire: () => Promise<void>; ecarts: unknown; relireEcarts: () => Promise<void> }
  }) => (
    <div>
      <p data-testid="marque-caisse">{marqueDe(props.caisse?.lecture)}</p>
      <p data-testid="marque-factures">{marqueDe(props.exemplaire.factures)}</p>
      <p data-testid="marque-fiches">{marqueDe(props.horsDeFrance.lecture)}</p>
      <p data-testid="marque-ecarts">{marqueDe(props.horsDeFrance.ecarts)}</p>
      <button onClick={() => { void props.caisse?.relire() }}>Relire caisse</button>
      <button onClick={() => { void props.exemplaire.relireLesFactures() }}>Relire factures</button>
      <button onClick={() => { void props.horsDeFrance.relire() }}>Relire fiches</button>
      <button onClick={() => { void props.horsDeFrance.relireEcarts() }}>Relire ecarts</button>
    </div>
  ),
}))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatIn } = await import('../../test/filtresPostgrest')
  function chaine(table: string) {
    let operation = 'select'
    let unique = false
    const predicats: ((l: Record<string, unknown>) => boolean)[] = []
    let debut = 0
    let fin = Number.MAX_SAFE_INTEGER
    const c: Record<string, unknown> = {}
    const soi = () => c
    Object.assign(c, {
      select: soi, order: soi, neq: soi, gte: soi, lte: soi, lt: soi, gt: soi, not: soi, is: soi, or: soi, limit: soi,
      eq: (colonne: string, v: unknown) => { predicats.push(predicatEq(colonne, v)); return c },
      in: (colonne: string, valeurs: unknown[]) => { predicats.push(predicatIn(colonne, valeurs)); return c },
      range: (d: number, f: number) => { debut = d; fin = f; return c },
      maybeSingle: () => { unique = true; return c },
      single: () => { unique = true; return c },
      update: () => { operation = 'update'; return c },
      insert: () => { operation = 'insert'; return c },
      delete: () => { operation = 'delete'; return c },
      then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => {
        if (operation !== 'select' || unique) return Promise.resolve({ data: null, error: null }).then(suite, echec)
        const toutes = filtrer(faux.parTable[table] ?? [], predicats)
        return Promise.resolve({ data: toutes.slice(debut, fin + 1), error: null, count: toutes.length }).then(suite, echec)
      },
    })
    return c
  }
  return {
    supabase: {
      from: (table: string) => chaine(table),
      rpc: () => Promise.resolve({ data: [], error: null }),
      auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1' } } }) },
      storage: { from: () => ({ createSignedUrl: () => Promise.resolve({ data: null, error: { message: 'non utilisé' } }) }) },
    },
  }
})
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ monCabinetId: 'cabinet-de-test' }) }))
vi.mock('../../lib/doublonsTexte', () => ({ chargerDoublonsDeTexte: async () => [] }))
vi.mock('../../lib/texteOcr', () => ({
  piecesAvecTexteOcr: async () => ({ avecTexte: new Set<string>(), erreur: null }),
  texteOcrDeLaPiece: async () => ({ texte: null, erreur: null }),
  texteOcrExploitable: (texte: string | null | undefined) => texte?.trim() || null,
}))

function piece(o: Partial<Piece> & Pick<Piece, 'id'>): Piece {
  return {
    dossier_id: D, uploaded_by: null, source: 'upload', storage_path: `${D}/${o.id}.pdf`, nom_fichier: `${o.id}.pdf`, storage_hash: null,
    date_piece: '2025-06-02', tiers: 'Fournisseur fictif', montant_ht: null, montant_tva: null, montant_ttc: 42, devise: 'EUR',
    montant_devise: null, taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'a_valider', confiance: 'haute', superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null,
    part_personnelle_centimes: null, vente_hors_des_factures: false, created_at: '2026-11-20T09:00:00Z', updated_at: '2026-11-20T09:00:00Z', ...o,
  }
}

// La caisse ne se tient qu'en trésorerie : sans elle, la fiche ne reçoit aucune caisse à relire.
const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }

function rendre() {
  return render(
    <FournisseurPanneauDroit>
      <AnneeProvider defaut="toutes">
        <PiecesTab codeNaf={undefined} dossierId={D} ventesParLesFactures={false} modele={TRESORERIE} assujettiTva={false} />
      </AnneeProvider>
      <EmplacementPanneauDroit />
    </FournisseurPanneauDroit>,
  )
}

const ligneDe = (tiers: string) => [...document.querySelectorAll('tbody tr')]
  .find((tr) => tr.querySelector('td[data-libelle="Tiers"]')?.textContent?.trim() === tiers) as HTMLElement
async function ouvrirLaFiche(tiers: string) {
  await waitFor(() => expect(ligneDe(tiers)).toBeDefined())
  const cellule = ligneDe(tiers).querySelector('td[data-libelle="Tiers"]') as HTMLElement
  await act(async () => { cellule.click() })
  await screen.findByRole('button', { name: 'Relire caisse' })
}
const marque = (sorte: Sorte) => screen.getByTestId(`marque-${sorte}`).textContent

beforeEach(() => {
  faux.parTable = { pieces: [piece({ id: 'a', tiers: 'ALPHA' })] as unknown as Record<string, unknown>[] }
  faux.version = 'v1'
  faux.retenues = {}
  vi.spyOn(window, 'alert').mockImplementation(() => {})
  vi.spyOn(window, 'confirm').mockImplementation(() => true)
  // « + Sous-dossier » relance le chargement complet de l'onglet (`load`) après son insertion.
  vi.spyOn(window, 'prompt').mockImplementation(() => 'Sous-dossier fictif')
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('PIECES-COURSE-Q1 — une relecture lente revenue après le chargement complet ne pose plus un état plus ancien', () => {
  const sortes: { sorte: Sorte; bouton: string }[] = [
    { sorte: 'caisse', bouton: 'Relire caisse' },
    { sorte: 'factures', bouton: 'Relire factures' },
    { sorte: 'fiches', bouton: 'Relire fiches' },
    { sorte: 'ecarts', bouton: 'Relire ecarts' },
  ]

  it.each(sortes)('la relecture de « $sorte »', async ({ sorte, bouton }) => {
    rendre()
    await ouvrirLaFiche('ALPHA')
    await waitFor(() => expect(marque(sorte)).toBe('v1'))

    // La relecture part sur la base d'avant (v2), et la base la retient.
    let liberer = () => {}
    faux.version = 'v2'
    faux.retenues[sorte] = new Promise<void>((r) => { liberer = r })
    await act(async () => { screen.getByRole('button', { name: bouton }).click() })
    delete faux.retenues[sorte]

    // Le chargement complet part ensuite, sur la base d'après (v3), et revient.
    faux.version = 'v3'
    await act(async () => { screen.getByRole('button', { name: '+ Sous-dossier' }).click() })
    await waitFor(() => expect(marque(sorte)).toBe('v3'))

    // La relecture lente revient en dernier, avec la base d'avant : elle n'écrit plus par-dessus.
    await act(async () => { liberer() })
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(marque(sorte)).toBe('v3')
  })

  it.each(sortes)('la relecture de « $sorte » partie APRÈS le chargement complet écrit encore la sienne', async ({ sorte, bouton }) => {
    rendre()
    await ouvrirLaFiche('ALPHA')
    await waitFor(() => expect(marque(sorte)).toBe('v1'))

    // Le chargement complet part et la base retient la sorte (il lit v2) ; la relecture part après lui et lit v3.
    let liberer = () => {}
    faux.version = 'v2'
    faux.retenues[sorte] = new Promise<void>((r) => { liberer = r })
    await act(async () => { screen.getByRole('button', { name: '+ Sous-dossier' }).click() })
    delete faux.retenues[sorte]
    faux.version = 'v3'
    await act(async () => { screen.getByRole('button', { name: bouton }).click() })
    await waitFor(() => expect(marque(sorte)).toBe('v3'))

    // Le chargement complet revient en dernier : son état de cette sorte, plus ancien, ne s'écrit pas.
    await act(async () => { liberer() })
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(marque(sorte)).toBe('v3')
  })
})
