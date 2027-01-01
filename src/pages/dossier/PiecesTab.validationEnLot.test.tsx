import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AnneeProvider } from '../../context/AnneeContext'
import { EmplacementPanneauDroit, FournisseurPanneauDroit } from '../../components/PanneauDroit'
import PiecesTab, { phraseDesPiecesNonValidees } from './PiecesTab'
import type { Piece } from '../../lib/types'
import { REFUS_VALIDATION_D_UNE_VENTE, REFUS_VALIDATION_D_UNE_VENTE_SANS_NOM_DE_FICHIER } from '../../lib/exemplairesDesFactures'
import { laPieceALEcran } from '../../test/pieceDansLesRefus'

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
  // Posée, une mise à jour attend qu'elle se résolve avant de s'appliquer et de répondre : un enregistrement lent.
  retenue: null as Promise<void> | null,
  // Posé à N : la N-ième mise à jour se perd (une coupure), rien de cette tranche n'est appliqué.
  coupureALaMiseAJour: null as number | null,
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
          if (faux.coupureALaMiseAJour === faux.majs.length) {
            return Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' }, count: null }).then(suite, echec)
          }
          // Le serveur applique la mise à jour : la relecture qui suit la voit.
          // Ses filtres APPLIQUÉS (audit du 28/11/2026) : seules les lignes qu'ils laissent passer s'écrivent, et se rendent.
          const appliquer = () => {
            const visees = filtrer(faux.parTable[table] ?? [], predicats)
            faux.parTable[table] = (faux.parTable[table] ?? []).map((l) => (visees.includes(l) ? { ...l, ...(valeur as object) } : l))
            const rendues = visees.map((l) => ({ id: l.id }))
            return { data: unique ? (rendues[0] ?? null) : rendues, error: null, count: rendues.length }
          }
          return (faux.retenue ?? Promise.resolve()).then(appliquer).then(suite, echec)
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
  texteOcrDeLaPiece: async () => ({ texte: null, erreur: null }),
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
  faux.retenue = null
  faux.coupureALaMiseAJour = null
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
        <PiecesTab codeNaf={undefined} dossierId={D} ventesParLesFactures={ventesParLesFactures} />
      </AnneeProvider>
      <EmplacementPanneauDroit />
    </FournisseurPanneauDroit>,
  )
}

const espaces = (s: string) => s.replace(/\s/g, ' ')
// Les mots de G3 tels que l'écran les dit : la pièce par `laPieceALEcran` (son fichier hier, sa date et son montant sous la
// préparée n° 141), dans le modèle sans nom de fichier, qui rend celui d'hier à l'octet.
const mots = (cle: (typeof REFUS_VALIDATION_D_UNE_VENTE)[number]['cle'], ...valeurs: string[]) => {
  let modele: string = REFUS_VALIDATION_D_UNE_VENTE_SANS_NOM_DE_FICHIER.find((r) => r.cle === cle)?.modele ?? ''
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
      espaces(`vente-nue.pdf — ${mots('ni_designee_ni_declaree', laPieceALEcran('vente-nue.pdf', '02/06/2026', 120))}`),
      espaces(`jumelle.pdf — ${mots('pont_une_facture', laPieceALEcran('jumelle.pdf', '02/06/2026', 120), 'F2026-0021')}`),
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

// RELECTURE DU 12/12/2026 : « Tout sélectionner » sous « Toutes » prend les pièces déjà validées. Le bouton les comptait,
// la mise à jour les visait, et l'écran disait ensuite qu'elles « n'ont pas été validées […] la base ne l'a pas laissé
// écrire », en les gardant sélectionnées. Désormais le bouton compte ce qui part, rien de faux ne se dit, la sélection se vide.
describe('une pièce déjà validée dans la sélection', () => {
  it('ne se compte pas dans le bouton, ne part pas, ne se dit pas « non validée », et quitte la sélection', async () => {
    faux.parTable.pieces = faux.parTable.pieces.map((p) => (p.id === 'jumelle' || p.id === 'vente-nue' ? { ...p, statut: 'validee' } : p))
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre(false)
    await toutSelectionner()
    const bouton = screen.getByRole('button', { name: 'Valider la sélection (3 sur 5)' })
    expect(screen.getByText('2 pièces de la sélection sont déjà validées : rien ne part pour elles.')).toBeTruthy()
    await act(async () => { bouton.click(); bouton.click() })
    await waitFor(() => expect(validees()).toEqual([['achat', 'exemplaire', 'declaree']]))
    expect(alerte).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('button', { name: /Valider la sélection/ })).toBeNull())
  })

  it('une sélection toute validée : le bouton n’envoie rien et le dit', async () => {
    faux.parTable.pieces = faux.parTable.pieces.map((p) => ({ ...p, statut: 'validee' }))
    rendre(false)
    await toutSelectionner()
    const bouton = screen.getByRole('button', { name: 'Valider la sélection (0 sur 5)' }) as HTMLButtonElement
    expect(bouton.disabled).toBe(true)
    expect(screen.getByText('5 pièces de la sélection sont déjà validées : rien ne part pour elles.')).toBeTruthy()
  })
})

// RELECTURE DU 12/12/2026 : « Tout désélectionner » se décidait sur le NOMBRE de cochées, égal à celui des lignes affichées.
describe('« Tout sélectionner » juge les lignes affichées, pas un nombre', () => {
  it('deux pièces cochées sous « À valider », puis deux autres affichées sous « Validées » : le bouton propose de les sélectionner', async () => {
    faux.parTable.pieces = [
      piece({ id: 'a1', type_piece: 'achat' }), piece({ id: 'a2', type_piece: 'achat' }),
      piece({ id: 'v1', type_piece: 'achat', statut: 'validee' }), piece({ id: 'v2', type_piece: 'achat', statut: 'validee' }),
    ] as unknown as Record<string, unknown>[]
    rendre(false)
    await act(async () => { (await screen.findByRole('button', { name: 'À valider' })).click() })
    await toutSelectionner()
    screen.getByRole('button', { name: 'Tout désélectionner' })
    await act(async () => { screen.getByRole('button', { name: 'Validées' }).click() })
    const bouton = screen.getByRole('button', { name: 'Tout sélectionner' })
    await act(async () => { bouton.click() })
    // Le geste coche les lignes affichées, et elles seules, comme hier : la sélection est celle qu'on voit.
    screen.getByRole('button', { name: 'Tout désélectionner' })
    expect(screen.getByRole('button', { name: 'Valider la sélection (0 sur 2)' })).toBeTruthy()
  })
})

// RELECTURE DU 12/12/2026, un cas joué : un enregistrement lent de la fiche A, la fiche B ouverte entre-temps. La réponse de A
// appelle `onClose` ; la fermeture du volet ne vise que l'ouverture qui l'occupe encore (lib/panneauDroit.ts), et B reste.
describe('la fiche : une réponse pour une pièce quittée ne ferme pas la fiche courante', () => {
  it('« Enregistrer sans valider » sur A, B ouverte pendant l’envoi : la fiche de B reste ouverte', async () => {
    faux.parTable.pieces = [
      piece({ id: 'pa', type_piece: 'achat', tiers: 'Fournisseur A' }), piece({ id: 'pb', type_piece: 'achat', tiers: 'Fournisseur B' }),
    ] as unknown as Record<string, unknown>[]
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    rendre(false)
    const ligneA = await screen.findByText('Fournisseur A')
    await act(async () => { ligneA.click() })
    const tiers = await screen.findByLabelText(/Tiers|Fournisseur/) as HTMLInputElement
    const { fireEvent } = await import('@testing-library/react')
    await act(async () => { fireEvent.change(tiers, { target: { value: 'Fournisseur A corrigé' } }) })
    let liberer: () => void = () => {}
    faux.retenue = new Promise<void>((r) => { liberer = r })
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer sans valider' }).click() })
    await act(async () => { screen.getByText('Fournisseur B').click() })
    await waitFor(() => expect(screen.getByText('Justificatif 2 sur 2')).toBeTruthy())
    await act(async () => { liberer(); await faux.retenue })
    await waitFor(() => expect(faux.parTable.pieces.find((p) => p.id === 'pa')?.tiers).toBe('Fournisseur A corrigé'))
    // La fiche de B est toujours là.
    await waitFor(() => expect(screen.getByText('Justificatif 2 sur 2')).toBeTruthy())
  })
})

// RELECTURE DU 12/12/2026 : la pièce changée ailleurs depuis sa lecture se refuse (rien d'écrasé), et le message disait « la liste
// est relue : vérifiez la pièce, puis enregistrez de nouveau ». Mais la fiche garde la version qu'elle a lue : enregistrer de
// nouveau se refusait encore, sans fin. Le message dit le remède qui marche — rouvrir la pièce —, et ce remède marche.
describe('la fiche d’une pièce changée ailleurs depuis sa lecture', () => {
  it('se refuse sans rien écraser, se refuse encore tant qu’elle reste ouverte, et s’enregistre une fois rouverte', async () => {
    faux.parTable.pieces = [
      piece({ id: 'pa', type_piece: 'achat', tiers: 'Fournisseur A' }), piece({ id: 'pb', type_piece: 'achat', tiers: 'Fournisseur B' }),
    ] as unknown as Record<string, unknown>[]
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { fireEvent } = await import('@testing-library/react')
    rendre(false)
    const ligneA = await screen.findByText('Fournisseur A')
    await act(async () => { ligneA.click() })
    const tiers = await screen.findByLabelText(/Tiers|Fournisseur/) as HTMLInputElement
    // Une autre session corrige la date de la pièce.
    faux.parTable.pieces = faux.parTable.pieces.map((p) => (p.id === 'pa' ? { ...p, date_piece: '2026-06-03' } : p))
    await act(async () => { fireEvent.change(tiers, { target: { value: 'Fournisseur A corrigé' } }) })
    const enregistrer = () => act(async () => { screen.getByRole('button', { name: 'Enregistrer sans valider' }).click() })
    await enregistrer()
    const { PIECE_CHANGEE_DEPUIS } = await import('./FichePiece')
    await waitFor(() => expect(screen.getByText(PIECE_CHANGEE_DEPUIS)).toBeTruthy())
    expect(PIECE_CHANGEE_DEPUIS).toContain('rouvrez la pièce')
    await enregistrer()
    await waitFor(() => expect(faux.majs.filter((m) => m.table === 'pieces')).toHaveLength(2))
    expect(faux.parTable.pieces.find((p) => p.id === 'pa')).toMatchObject({ tiers: 'Fournisseur A', date_piece: '2026-06-03' })
    // Rouverte : la fiche lit la version relue, et l'enregistrement passe.
    await act(async () => { screen.getByText('Fournisseur B').click() })
    await act(async () => { screen.getAllByText('Fournisseur A')[0].click() })
    await waitFor(() => expect(screen.getByText(/Justificatif \d sur 2/)).toBeTruthy())
    await act(async () => { fireEvent.change(screen.getByLabelText(/Tiers|Fournisseur/), { target: { value: 'Fournisseur A corrigé' } }) })
    await enregistrer()
    await waitFor(() => expect(faux.parTable.pieces.find((p) => p.id === 'pa')).toMatchObject({ tiers: 'Fournisseur A corrigé', date_piece: '2026-06-03' }))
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

// UNE GROSSE SÉLECTION PART PAR TRANCHES (relecture du 26/12/2026). PostgREST met les valeurs d'un `in` dans l'adresse, et une
// sélection de toute une année « à valider » partait en une seule requête : une adresse trop longue que la passerelle refuserait
// laissait la sélection entière non validée. Elle part par tranches de 200, la règle de lib/sauvegardeDonnees.ts ; une tranche
// refusée ou coupée arrête le lot, qui dit combien sont validées sur combien.
describe('une sélection de 450 pièces part par tranches de 200 au plus', () => {
  const ACHATS = Array.from({ length: 450 }, (_, i) => piece({
    id: `achat-${String(i).padStart(3, '0')}`, type_piece: 'achat', tiers: `Fournisseur ${i}`, montant_ttc: 10 + i,
  }))
  function poserLesAchats() { faux.parTable.pieces = ACHATS.map((p) => ({ ...p })) as unknown as Record<string, unknown>[] }

  it('trois requêtes, 200, 200 et 50 identifiants, et les 450 validées', async () => {
    poserLesAchats()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre(false)
    await toutSelectionner()
    const bouton = await screen.findByRole('button', { name: 'Valider la sélection (450)' })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(validees().map((ids) => ids.length)).toEqual([200, 200, 50]))
    expect(new Set(validees().flat()).size).toBe(450)
    await waitFor(() => expect(faux.parTable.pieces.every((p) => p.statut === 'validee')).toBe(true))
    expect(alerte).not.toHaveBeenCalled()
  })

  it('la deuxième tranche coupée : le lot s’arrête et dit « 200 sur 450 », la suite ne part pas', async () => {
    poserLesAchats()
    faux.coupureALaMiseAJour = 2
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    rendre(false)
    await toutSelectionner()
    const bouton = await screen.findByRole('button', { name: 'Valider la sélection (450)' })
    await act(async () => { bouton.click() })
    await waitFor(() => expect(alerte).toHaveBeenCalledTimes(1))
    expect(validees().map((ids) => ids.length)).toEqual([200, 200])
    const dit = espaces(String(alerte.mock.calls[0][0]))
    expect(dit).toContain('200 pièces validées sur 450')
    expect(dit).toMatch(/connexion à internet s’est coupée avant la réponse/)
    expect(faux.parTable.pieces.filter((p) => p.statut === 'validee')).toHaveLength(200)
    // Les 250 non validées restent sélectionnées, pour réessayer.
    expect(await screen.findByRole('button', { name: 'Valider la sélection (250)' })).toBeTruthy()
  })
})
