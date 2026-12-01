import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AnneeProvider } from '../../context/AnneeContext'
import { EmplacementPanneauDroit, FournisseurPanneauDroit } from '../../components/PanneauDroit'
import PiecesTab, { phraseDesPiecesNonValidees } from './PiecesTab'
import type { Piece } from '../../lib/types'
import { REFUS_VALIDATION_D_UNE_VENTE } from '../../lib/exemplairesDesFactures'

// « VALIDER LA SÉLECTION » DEVANT LA GARDE G3 (ligne 28.65, chantier EC-Q3, étape VF6d ; lib/lotsDeLaJumelleInversee.ts). La
// sélection part en UNE mise à jour : dans un dossier basculé, une seule pièce de vente que G3 refuserait — ni désignée ni
// déclarée, ou que le pont rattache à une facture qu'elle ne désigne pas — faisait échouer la sélection entière. L'écran
// l'écarte AVANT le clic, dit combien et pourquoi sous les mots de la base, et n'envoie que le reste. Le plan est éprouvé à
// part ; ici, le CÂBLAGE : ce que le faux client voit partir, deux clics dans le même `act`, une lecture partielle, et un
// dossier qui n'a pas basculé, où rien ne change. Données FICTIVES.

const D = 'dossier-de-test'

const faux = vi.hoisted(() => ({
  parTable: {} as Record<string, Record<string, unknown>[]>,
  // `table` → N : le serveur ne rend que N lignes en annonçant le vrai total (une lecture INCOMPLÈTE).
  muet: {} as Record<string, number>,
  // Chaque mise à jour qui part : la table, la valeur, les identifiants visés.
  majs: [] as { table: string; valeur: unknown; ids: unknown[] }[],
}))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatIn, predicatIs } = await import('../../test/filtresPostgrest')
  function chaine(table: string) {
    let operation = 'select'
    let unique = false
    let valeur: unknown = null
    const ids: unknown[] = []
    const predicats: ((l: Record<string, unknown>) => boolean)[] = []
    let debut = 0
    let fin = Number.MAX_SAFE_INTEGER
    const c: Record<string, unknown> = {}
    const soi = () => c
    Object.assign(c, {
      select: soi, order: soi, neq: soi, gte: soi, lte: soi, lt: soi, gt: soi, not: soi,
      // `.is` d'une mise à jour s'APPLIQUE (audit du 28/11/2026) : il retient la version lue.
      is: (colonne: string, v: null) => { if (operation === 'update') predicats.push(predicatIs(colonne, v)); return c }, or: soi, limit: soi,
      eq: (colonne: string, v: unknown) => {
        if (colonne === 'id') ids.push(v)
        if (colonne.startsWith('factures_emises.')) {
          const champ = colonne.slice('factures_emises.'.length)
          predicats.push((l) => (faux.parTable.factures_emises ?? []).some((f) => f.id === l.facture_id && f[champ] === v))
        } else predicats.push(predicatEq(colonne, v))
        return c
      },
      in: (colonne: string, valeurs: unknown[]) => {
        if (colonne === 'id') ids.push(...valeurs)
        predicats.push(predicatIn(colonne, valeurs))
        return c
      },
      range: (d: number, f: number) => { debut = d; fin = f; return c },
      maybeSingle: () => { unique = true; return c },
      single: () => { unique = true; return c },
      update: (v: unknown) => { operation = 'update'; valeur = v; return c },
      insert: (v: unknown) => { operation = 'insert'; valeur = v; return c },
      delete: () => { operation = 'delete'; return c },
      then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => {
        if (operation === 'update') {
          faux.majs.push({ table, valeur, ids: [...ids] })
          // Le serveur applique la mise à jour : la relecture qui suit la voit.
          // Ses filtres APPLIQUÉS (audit du 28/11/2026) : seules les lignes qu'ils laissent passer s'écrivent, et se rendent.
          const visees = filtrer(faux.parTable[table] ?? [], predicats)
          faux.parTable[table] = (faux.parTable[table] ?? []).map((l) => (visees.includes(l) ? { ...l, ...(valeur as object) } : l))
          const rendues = visees.map((l) => ({ id: l.id }))
          return Promise.resolve({ data: unique ? (rendues[0] ?? null) : rendues, error: null, count: rendues.length }).then(suite, echec)
        }
        if (operation !== 'select' || unique) return Promise.resolve({ data: null, error: null }).then(suite, echec)
        const toutes = filtrer(faux.parTable[table] ?? [], predicats)
        const muet = faux.muet[table]
        return Promise.resolve({
          data: toutes.slice(debut, Math.min(fin + 1, muet ?? Number.MAX_SAFE_INTEGER)), error: null, count: toutes.length,
        }).then(suite, echec)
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
  texteOcrDeLaPiece: async () => null,
  texteOcrExploitable: (texte: string | null | undefined) => texte?.trim() || null,
}))

function piece(o: Partial<Piece> & Pick<Piece, 'id'>): Piece {
  return {
    dossier_id: D, uploaded_by: null, source: 'upload', storage_path: `${D}/${o.id}.pdf`, nom_fichier: `${o.id}.pdf`, storage_hash: null,
    date_piece: '2026-06-02', tiers: 'Client fictif', montant_ht: null, montant_tva: null, montant_ttc: 120, devise: 'EUR',
    montant_devise: null, taux_change: null, conversion_source: null, categorie_id: 'cat-1', sous_dossier_id: null, type_piece: 'vente',
    statut: 'a_valider', confiance: 'haute', superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null,
    vente_hors_des_factures: false, created_at: '2026-06-02T09:00:00Z', updated_at: '2026-06-02T09:00:00Z', ...o,
  }
}

// Une facture source, F2026-0021, transmise par la plateforme du client sous le flux 9.
const FACTURE = {
  id: 'f1', dossier_id: D, statut: 'validee', type: 'facture', numero: 'F2026-0021', date_emission: '2026-05-20',
  emetteur_siret: '12345678900012', superpdp_invoice_id: null, tiers_nom: 'Librairie Rocher', montant_ttc: 120,
  source_de_la_vente: true, facture_origine_id: null, nature_operation: 'services', option_debits: false, date_prestation: null,
}

// Cinq pièces à valider : un achat ; une vente que rien ne marque ; l'exemplaire désigné de F2026-0021 ; la jumelle de
// F2026-0021, revenue de la plateforme et pas encore désignée ; une vente déclarée hors des factures de l'application.
// Toutes catégorisées, sauf l'exemplaire : celui d'une facture source n'en attend aucune (VALSEL-Q1), la confirmation se tait.
const PIECES = [
  piece({ id: 'achat', type_piece: 'achat', tiers: 'Fournisseur fictif' }),
  piece({ id: 'vente-nue' }),
  piece({ id: 'exemplaire', facture_id: 'f1', categorie_id: null }),
  piece({ id: 'jumelle', flux_hote: 'pa.exemple.fr', flux_id: 'flux-9' }),
  piece({ id: 'declaree', vente_hors_des_factures: true }),
]

function poser() {
  faux.muet = {}
  faux.majs = []
  faux.parTable = {
    pieces: PIECES.map((p) => ({ ...p })) as unknown as Record<string, unknown>[],
    factures_emises: [FACTURE],
    transmissions_factures: [{ id: 't1', dossier_id: D, facture_id: 'f1', canal: 'plateforme', hote: 'pa.exemple.fr', flux_id: 'flux-9' }],
  }
}

beforeEach(poser)
afterEach(() => { cleanup(); vi.restoreAllMocks() })

function rendre(ventesParLesFactures: boolean) {
  return render(
    <FournisseurPanneauDroit>
      <AnneeProvider defaut="toutes">
        <PiecesTab dossierId={D} ventesParLesFactures={ventesParLesFactures} />
      </AnneeProvider>
      <EmplacementPanneauDroit />
    </FournisseurPanneauDroit>,
  )
}

const espaces = (s: string) => s.replace(/\s/g, ' ')
const mots = (cle: (typeof REFUS_VALIDATION_D_UNE_VENTE)[number]['cle'], ...valeurs: string[]) => {
  let modele: string = REFUS_VALIDATION_D_UNE_VENTE.find((r) => r.cle === cle)?.modele ?? ''
  for (const v of valeurs) modele = modele.replace('%', v)
  return modele
}

async function toutSelectionner() {
  const bouton = await screen.findByRole('button', { name: 'Tout sélectionner' })
  await act(async () => { bouton.click() })
}
const validees = () => faux.majs.filter((m) => m.table === 'pieces').map((m) => m.ids)
const resume = () => screen.queryAllByText((_, e) => e?.tagName === 'SUMMARY' && /ne se valid(?:e|ent) pas en lot/.test(e.textContent ?? ''))

describe('dans un dossier basculé : la sélection écarte ce que G3 refuserait, et le dit avant le clic', () => {
  it('combien, pourquoi ; seules les autres partent, en un envoi, et les écartées restent sélectionnées', async () => {
    rendre(true)
    await toutSelectionner()
    const bouton = screen.getByRole('button', { name: 'Valider la sélection (3 sur 5)' })
    const [r] = resume()
    expect(espaces(r.textContent ?? '')).toBe('2 pièces de la sélection ne se valident pas en lot : elles restent à valider.')
    const details = r.closest('details') as HTMLElement
    const lignes = [...details.querySelectorAll('li')].map((li) => espaces(li.textContent ?? ''))
    expect(lignes).toEqual([
      `vente-nue.pdf — ${mots('ni_designee_ni_declaree', 'vente-nue.pdf')}`,
      `jumelle.pdf — ${mots('pont_une_facture', 'jumelle.pdf', 'F2026-0021')}`,
    ])
    // Rien n'est parti avant le clic ; deux clics du même rendu n'envoient qu'une fois.
    expect(faux.majs).toEqual([])
    await act(async () => { bouton.click(); bouton.click() })
    await waitFor(() => expect(validees()).toEqual([['achat', 'exemplaire', 'declaree']]))
    expect(faux.majs[0].valeur).toEqual({ statut: 'validee' })
    // Les deux écartées restent sélectionnées, à valider : le bouton n'a plus rien à envoyer, et le dit.
    const reste = await screen.findByRole('button', { name: 'Valider la sélection (0 sur 2)' }) as HTMLButtonElement
    expect(reste.disabled).toBe(true)
    await act(async () => { reste.click() })
    expect(validees()).toHaveLength(1)
  })

  it('une sélection que G3 accepte entière : le bouton d’hier, aucune note', async () => {
    faux.parTable.pieces = faux.parTable.pieces.filter((p) => p.id !== 'vente-nue' && p.id !== 'jumelle')
    rendre(true)
    await toutSelectionner()
    const bouton = screen.getByRole('button', { name: 'Valider la sélection (3)' })
    expect(resume()).toEqual([])
    // L'exemplaire de la facture source part sans catégorie et sans un mot : le point de la Vue d'ensemble ne le dit pas.
    const confirmation = vi.spyOn(window, 'confirm')
    await act(async () => { bouton.click() })
    await waitFor(() => expect(validees()).toEqual([['achat', 'exemplaire', 'declaree']]))
    expect(confirmation).not.toHaveBeenCalled()
  })

  // AUDIT DU 28/11/2026 : la validation en lot vise les pièces encore « à valider », et lit les lignes rendues. Une pièce
  // validée depuis un autre onglet — ou que la base écarte — passait pour validée par ce clic, et quittait la sélection.
  it('une pièce qui n’est plus à valider depuis la lecture se compte et se dit', async () => {
    faux.parTable.pieces = faux.parTable.pieces.filter((p) => p.id !== 'vente-nue' && p.id !== 'jumelle')
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre(true)
    await toutSelectionner()
    const bouton = screen.getByRole('button', { name: 'Valider la sélection (3)' })
    // Une autre session valide l'achat entre la lecture et le clic.
    faux.parTable.pieces = faux.parTable.pieces.map((p) => (p.id === 'achat' ? { ...p, statut: 'validee' } : p))
    await act(async () => { bouton.click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledWith(phraseDesPiecesNonValidees(1, 3)))
    // La base garde les deux autres validées, l'achat tel que l'autre session l'a laissé.
    expect(faux.parTable.pieces.filter((p) => p.statut === 'validee').map((p) => p.id).sort()).toEqual(['achat', 'declaree', 'exemplaire'])
  })

  it('les transmissions lues en partie : aucune pièce de vente ne part, l’achat si — la raison le dit', async () => {
    faux.muet = { transmissions_factures: 0 }
    rendre(true)
    await toutSelectionner()
    const bouton = screen.getByRole('button', { name: 'Valider la sélection (1 sur 5)' })
    expect(espaces(resume()[0].textContent ?? '')).toBe('4 pièces de la sélection ne se valident pas en lot : elles restent à valider.')
    expect(espaces((resume()[0].closest('details') as HTMLElement).textContent ?? ''))
      .toContain('Les factures émises du dossier ne sont pas lues en entier (')
    await act(async () => { bouton.click() })
    await waitFor(() => expect(validees()).toEqual([['achat']]))
  })

  it('les factures émises lues en partie : de même', async () => {
    faux.muet = { factures_emises: 0 }
    rendre(true)
    await toutSelectionner()
    screen.getByRole('button', { name: 'Valider la sélection (1 sur 5)' })
  })
})

// VALSEL-Q1 (A) : une pièce qui partirait sans catégorie se NOMME dans la confirmation, rien n'est écarté ; Annuler n'envoie rien.
// La facture d'un bien du registre, lu en entier, ne se nomme pas — la règle du point de la Vue d'ensemble.
describe('la pièce sans catégorie se nomme avant de partir', () => {
  it('la confirmation la nomme ; Annuler n’envoie rien, OK envoie toute la sélection', async () => {
    faux.parTable.pieces = faux.parTable.pieces.map((p) => (p.id === 'achat' ? { ...p, categorie_id: null } : p))
    faux.parTable.immobilisations = []
    rendre(false)
    await toutSelectionner()
    const bouton = screen.getByRole('button', { name: 'Valider la sélection (5)' })
    expect(resume()).toEqual([])
    let message = ''
    const confirmation = vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return false })
    await act(async () => { bouton.click() })
    expect(confirmation).toHaveBeenCalledTimes(1)
    expect(message).toContain('• achat.pdf — sans catégorie : elle n’entre ni dans la 2035 ni au FEC')
    expect(message).not.toContain('exemplaire.pdf')
    expect(validees()).toEqual([])
    confirmation.mockReturnValue(true)
    await act(async () => { bouton.click() })
    await waitFor(() => expect(validees()).toEqual([['achat', 'vente-nue', 'exemplaire', 'jumelle', 'declaree']]))
  })

  it('la facture d’un bien du registre ne se nomme pas ; le registre lu en partie, elle se nomme, et la phrase le dit', async () => {
    faux.parTable.pieces = [piece({ id: 'ordinateur', type_piece: 'achat', categorie_id: null })] as unknown as Record<string, unknown>[]
    faux.parTable.immobilisations = [{ id: 'bien-1', dossier_id: D, piece_id: 'ordinateur' }, { id: 'bien-2', dossier_id: D, piece_id: null }]
    rendre(false)
    await toutSelectionner()
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await act(async () => { screen.getByRole('button', { name: 'Valider la sélection (1)' }).click() })
    await waitFor(() => expect(validees()).toEqual([['ordinateur']]))
    expect(confirmation).not.toHaveBeenCalled()
    cleanup()

    poser()
    faux.parTable.pieces = [piece({ id: 'ordinateur', type_piece: 'achat', categorie_id: null })] as unknown as Record<string, unknown>[]
    faux.parTable.immobilisations = [{ id: 'bien-1', dossier_id: D, piece_id: 'ordinateur' }, { id: 'bien-2', dossier_id: D, piece_id: null }]
    faux.muet = { immobilisations: 1 }
    rendre(false)
    await toutSelectionner()
    let message = ''
    confirmation.mockImplementation((m?: string) => { message = m ?? ''; return false })
    await act(async () => { screen.getByRole('button', { name: 'Valider la sélection (1)' }).click() })
    expect(message).toContain('• ordinateur.pdf — sans catégorie : elle n’entre ni dans la 2035 ni au FEC, sauf si elle justifie un '
      + 'bien du registre, qui n’a pas été lu en entier')
    expect(validees()).toEqual([])
  })
})

describe('dans un dossier qui n’a pas basculé : comme hier', () => {
  it('toute la sélection part, en un envoi, sans note', async () => {
    rendre(false)
    await toutSelectionner()
    const bouton = screen.getByRole('button', { name: 'Valider la sélection (5)' })
    expect(resume()).toEqual([])
    await act(async () => { bouton.click() })
    await waitFor(() => expect(validees()).toEqual([['achat', 'vente-nue', 'exemplaire', 'jumelle', 'declaree']]))
    await waitFor(() => expect(screen.queryByRole('button', { name: /Valider la sélection/ })).toBeNull())
  })
})
