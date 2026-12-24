import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ImmobilisationsTab from './ImmobilisationsTab'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import { AvecExercicesValides } from '../../test/exercicesValides'
import type { Immobilisation } from '../../lib/types'

// LA SORTIE D'UN BIEN DANS L'ONGLET IMMOBILISATIONS, SOUS SON DRAPEAU (conception 63, SORTIE2). Baissé — l'état de la production
// tant que `sorties_d_immobilisations` n'est pas en base —, l'onglet ne lit ni cette table ni les conditions de 151 septies, et
// n'offre aucun geste : l'écran d'hier. Levé (par un accesseur), il lit la table et offre « Sortir ce bien ». Le faux client rend
// chaque table vide, sauf le registre : ce test ne garde que ce que l'onglet DEMANDE et ce qu'il OFFRE.
const faux = vi.hoisted(() => ({
  tables: [] as string[],
  immobilisations: [] as unknown[],
  natures: [] as unknown[],
  sorties: [] as unknown[],
  parts: [] as unknown[],
  sortiesEnErreur: false,
  leve: false,
  ecrituresLevees: false,
  partsLevees: false,
  partsEnErreur: false,
}))

vi.mock('../../lib/sortieDImmobilisationEnBase', async (original) => {
  const reel = await original<typeof import('../../lib/sortieDImmobilisationEnBase')>()
  return { ...reel, get SORTIE_D_IMMOBILISATION_PREVUE() { return faux.leve } }
})
// Le drapeau de la migration n° 30 : levé, les dotations du registre lisent les sorties (SORTIE5).
vi.mock('../../lib/rolesDeLaSortie', async (original) => {
  const reel = await original<typeof import('../../lib/rolesDeLaSortie')>()
  return { ...reel, get ECRITURES_DES_SORTIES_PREVUES() { return faux.ecrituresLevees } }
})

// Le drapeau des parts professionnelles des biens (conception 71, MIXTE4) : levé, l'onglet lit les parts et les passe à la fiche.
vi.mock('../../lib/partProfessionnelleDesBiens', async (original) => {
  const reel = await original<typeof import('../../lib/partProfessionnelleDesBiens')>()
  return { ...reel, get PART_PROFESSIONNELLE_DES_BIENS_PREVUE() { return faux.partsLevees } }
})

vi.mock('../../lib/supabase', () => {
  const chaine = (table: string) => {
    let debut = 0
    let fin = 999
    const lignes = () => (table === 'immobilisations' ? faux.immobilisations : table === 'natures_immobilisation' ? faux.natures
      : table === 'sorties_d_immobilisations' ? faux.sorties : table === 'parts_professionnelles_des_biens' ? faux.parts : [])
    const c: Record<string, unknown> = {}
    for (const m of ['select', 'insert', 'update', 'delete', 'eq', 'neq', 'is', 'not', 'or', 'in', 'order', 'gte', 'lte', 'gt', 'lt', 'limit', 'filter', 'match']) c[m] = () => c
    c.range = (d: number, f: number) => { debut = d; fin = f; return c }
    // Une mise à jour ou un retrait de la sortie : aucune ligne rendue, la version lue a changé (le jeu d'essai la change avant le clic).
    c.maybeSingle = () => Promise.resolve({ data: null, error: null })
    c.single = () => Promise.resolve({ data: null, error: null })
    c.then = (ok?: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => (table === 'sorties_d_immobilisations' && faux.sortiesEnErreur)
      || (table === 'parts_professionnelles_des_biens' && faux.partsEnErreur)
      ? Promise.resolve({ data: null, error: { message: 'refusée' }, count: null }).then(ok, ko)
      : Promise.resolve({ data: lignes().slice(debut, fin + 1), error: null, count: lignes().length }).then(ok, ko)
    return c
  }
  return {
    supabase: {
      from: (table: string) => { faux.tables.push(table); return chaine(table) },
      rpc: () => Promise.resolve({ data: null, error: null }),
    },
  }
})

const BIEN: Immobilisation = {
  id: 'i-1', dossier_id: 'dossier-de-test', piece_id: 'piece-1', nature_id: 'n-info', libelle: 'Ordinateur', valeur: 12000,
  date_acquisition: '2025-07-01', date_mise_en_service: null, duree_annees: 5, created_at: '2025-07-01T09:00:00Z',
}

const NATURE = { id: 'n-info', dossier_id: null, libelle: 'Informatique', duree_annees_defaut: 5, ordre: 1, compte_immobilisation: '218300' }
const AUTRE: Immobilisation = { ...BIEN, id: 'i-2', libelle: 'Imprimante', piece_id: 'piece-2' }
// Le bien sorti le 01/03/2026 : la forme exacte que la base écrit (`sortieDeLaLigne`).
const SORTIE = {
  id: 's-1', dossier_id: 'dossier-de-test', immobilisation_id: 'i-1', nature: 'cession', date_sortie: '2026-03-01', prix: 9000,
  quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: null, exoneration_denominateur: null,
  modifiee_le: '2026-03-02T10:00:00Z',
}
const ligneDuBien = (libelle: string) => within(screen.getByRole('table', { name: 'Registre des immobilisations' })).getByText(libelle).closest('tr') as HTMLElement
const exercicesDeLaCarte = () => {
  const table = screen.queryByRole('table', { name: 'Dotations à écrire' })
  return table ? within(table).getAllByRole('row').slice(1).map((r) => r.textContent ?? '') : []
}

const monter = () => render(
  <AvecExercicesValides annees={[]}><ImmobilisationsTab codeNaf={null} dossierId="dossier-de-test" assujettiTva={false} plan={PLAN_PAR_DEFAUT} mode="tresorerie" /></AvecExercicesValides>,
)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-01T10:00:00'))
  faux.tables = []
  faux.immobilisations = [BIEN]
  faux.natures = [NATURE]
  faux.sorties = []
  faux.parts = []
  faux.sortiesEnErreur = false
  faux.leve = false
  faux.ecrituresLevees = false
  faux.partsLevees = false
  faux.partsEnErreur = false
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('ImmobilisationsTab — la sortie d’un bien (SORTIE2)', () => {
  it('drapeau baissé : ni la table des sorties ni les exercices validés lus, aucun geste', async () => {
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    expect(faux.tables).toContain('immobilisations')
    expect(faux.tables).not.toContain('sorties_d_immobilisations')
    expect(faux.tables).not.toContain('exercices_valides')
    expect(screen.queryByRole('button', { name: 'Sortir ce bien' })).toBeNull()
    expect(screen.queryByText(/^Sorti le/)).toBeNull()
  })

  it('drapeau levé : la table lue en entier, « Sortir ce bien » ouvre la saisie', async () => {
    faux.leve = true
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Sortir ce bien' }))
    expect(faux.tables).toContain('sorties_d_immobilisations')
    expect(screen.getByRole('form', { name: 'Sortie du registre de Ordinateur' })).toBeTruthy()
  })
})

describe('ImmobilisationsTab — un bien sorti ne se modifie ni ne se retire (SORTIE5)', () => {
  it('drapeau levé : la ligne du bien sorti le dit, sans « Modifier » ni « Retirer » ; l’autre bien les garde', async () => {
    faux.leve = true
    faux.immobilisations = [BIEN, AUTRE]
    faux.sorties = [SORTIE]
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    const sorti = within(ligneDuBien('Ordinateur'))
    expect(sorti.getByText(/Sorti du registre le 01\/03\/2026 : ce bien ne se modifie ni ne se retire plus/)).toBeTruthy()
    expect(sorti.queryByRole('button', { name: 'Modifier' })).toBeNull()
    expect(sorti.queryByRole('button', { name: 'Retirer' })).toBeNull()
    expect(within(ligneDuBien('Imprimante')).getByRole('button', { name: 'Modifier' })).toBeTruthy()
  })

  it('drapeau baissé : la table n’est pas lue, et l’écran d’hier offre ses gestes', async () => {
    faux.sorties = [SORTIE]
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    expect(within(ligneDuBien('Ordinateur')).getByRole('button', { name: 'Modifier' })).toBeTruthy()
    expect(within(ligneDuBien('Ordinateur')).getByRole('button', { name: 'Retirer' })).toBeTruthy()
  })

  it('les sorties illisibles : aucun bien ne se modifie ni ne se retire', async () => {
    faux.leve = true
    faux.sortiesEnErreur = true
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    const ligne = within(ligneDuBien('Ordinateur'))
    expect(ligne.getByText(/Les sorties du registre n’ont pas été lues en entier : aucun bien ne se modifie ni ne se retire/)).toBeTruthy()
    expect(ligne.queryByRole('button', { name: 'Modifier' })).toBeNull()
  })
})

describe('ImmobilisationsTab — les dotations d’un bien sorti (SORTIE5)', () => {
  // 12/12/2026 : le tableau d'amortissement d'un bien sorti montrait le plan entier (l'annuité pleine en 2026, des dotations après).
  it('le tableau d’amortissement d’un bien sorti : arrêté à la veille de la sortie, puis « Sorti le », aucune année après', async () => {
    faux.leve = true
    faux.sorties = [SORTIE]
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    fireEvent.click(within(ligneDuBien('Ordinateur')).getByRole('button', { name: /plan|tableau/i }))
    const lignes = within(screen.getByRole('table', { name: 'Tableau d’amortissement de Ordinateur' })).getAllByRole('row').slice(1)
      .map((r) => r.textContent ?? '')
    // 2025 : six mois de 12 000 € sur cinq ans ; 2026 : deux mois, jusqu'au 28/02 (la 2035, `dotationDeLExerciceAvecSortie`).
    expect(lignes.map((t) => t.slice(0, 4))).toEqual(['2025', '2026', 'Sort'])
    expect(lignes[0]).toMatch(/1\s200,00/)
    expect(lignes[1]).toMatch(/^2026\s*400,00/)
    expect(lignes[2]).toBe('Sorti le 01/03/2026')
  })

  it('drapeau baissé : le tableau d’amortissement entier, comme hier', async () => {
    faux.sorties = [SORTIE]
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    fireEvent.click(within(ligneDuBien('Ordinateur')).getByRole('button', { name: /plan|tableau/i }))
    const lignes = within(screen.getByRole('table', { name: 'Tableau d’amortissement de Ordinateur' })).getAllByRole('row').slice(1)
    expect(lignes.map((r) => (r.textContent ?? '').slice(0, 4))).toEqual(['2025', '2026', '2027', '2028', '2029', '2030'])
  })

  it('la migration n° 30 en base : plus de dotation du 31/12 l’année de la sortie ; 2025 reste à écrire', async () => {
    faux.leve = true
    faux.ecrituresLevees = true
    faux.sorties = [SORTIE]
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    const exercices = exercicesDeLaCarte()
    expect(exercices.some((t) => t.includes('2025'))).toBe(true)
    expect(exercices.some((t) => t.includes('2026'))).toBe(false)
  })

  it('sans elle (la base écrit encore la dotation entière) : la dotation d’hier, 2026 compris', async () => {
    faux.leve = true
    faux.sorties = [SORTIE]
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    expect(exercicesDeLaCarte().some((t) => t.includes('2026'))).toBe(true)
  })
})

// 12/12/2026 : « La sortie a changé depuis sa lecture » disait « Relisez l'onglet », mais rien ne relisait ; et la fiche, clée par la
// version de la sortie, aurait perdu son message à la relecture. L'onglet le porte au-dessus de la fiche, et relit sous le verrou.
describe('ImmobilisationsTab — une sortie changée depuis sa lecture', () => {
  const ouvrir = async () => {
    faux.leve = true
    faux.sorties = [SORTIE]
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    fireEvent.click(await within(await screen.findByRole('table', { name: 'Registre des immobilisations' })).findByRole('button', { name: 'Sortie' }))
    return screen.getByRole('form', { name: 'Sortie du registre de Ordinateur' })
  }

  it('la correction refusée : l’onglet relit, la fiche se remonte sur la version relue, le message reste dit', async () => {
    const fiche = await ouvrir()
    // Une autre session a corrigé la sortie depuis la lecture.
    faux.sorties = [{ ...SORTIE, date_sortie: '2026-03-04', modifiee_le: '2026-03-05T10:00:00Z' }]
    fireEvent.click(within(fiche).getByRole('button', { name: 'Corriger la sortie' }))
    await screen.findByRole('heading', { name: /Sorti le 04\/03\/2026/ })
    expect(screen.getByRole('alert').textContent).toMatch(/a changé depuis sa lecture, ou la base l’a refusée : rien n’est écrit/)
    expect(screen.getByRole('alert').textContent).not.toMatch(/Relisez l’onglet/)
  })

  it('le retrait refusé : la sortie retirée ailleurs, la fiche relue l’offre de nouveau, le message reste dit', async () => {
    const fiche = await ouvrir()
    faux.sorties = []
    fireEvent.click(within(fiche).getByRole('button', { name: 'Retirer la sortie' }))
    await screen.findByRole('heading', { name: 'Sortir ce bien du registre' })
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/rien n’est retiré/))
  })
})

// LES PARTS PROFESSIONNELLES DES BIENS PASSÉES À LA FICHE DE LA SORTIE (conception 71, R6 ; MIXTE4), les deux états du drapeau.
describe('ImmobilisationsTab — la fiche de la sortie reçoit les parts professionnelles des biens (MIXTE4)', () => {
  const ouvrir = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Sortir ce bien' }))
    return within(screen.getByRole('form', { name: 'Sortie du registre de Ordinateur' }))
  }

  it('drapeau baissé : la table des parts n’est pas lue, la fiche d’hier offre « Sortir du registre »', async () => {
    faux.leve = true
    monter()
    const fiche = await ouvrir()
    expect(faux.tables).not.toContain('parts_professionnelles_des_biens')
    expect(fiche.getByRole('button', { name: 'Sortir du registre' })).toBeTruthy()
    expect(fiche.queryByText(/parts professionnelles des biens/)).toBeNull()
  })

  it('drapeau levé, les parts lues en entier : la table lue, la fiche offre son geste', async () => {
    faux.leve = true
    faux.partsLevees = true
    monter()
    const fiche = await ouvrir()
    expect(faux.tables).toContain('parts_professionnelles_des_biens')
    expect(fiche.getByRole('button', { name: 'Sortir du registre' })).toBeTruthy()
  })

  it('drapeau levé, les parts illisibles : rien ne se calcule, aucun geste, le motif dit', async () => {
    faux.leve = true
    faux.partsLevees = true
    faux.partsEnErreur = true
    monter()
    const fiche = await ouvrir()
    expect(fiche.queryByRole('button', { name: 'Sortir du registre' })).toBeNull()
    expect(fiche.getByText(/^Les parts professionnelles des biens n’ont pas été lues en entier .*aucun geste de sortie/)).toBeTruthy()
  })
})

describe('ImmobilisationsTab — la date d’acquisition ne passe pas après une part professionnelle (MIXTE5-Q1 (A), la préparée 73)', () => {
  // La part de 2025 du bien acquis le 01/07/2025 : la forme exacte que la base écrit (`partDeLaLigne`).
  const PART = {
    id: 'p-1', dossier_id: 'dossier-de-test', immobilisation_id: 'i-1', annee: 2025, part_pro_numerateur: 2, part_pro_denominateur: 3,
    cree_par: null, cree_le: '2026-02-01T10:00:00Z', modifiee_le: '2026-02-01T10:00:00Z',
  }
  const REFUS = /^Ce bien porte une part professionnelle en 2025, une année qui précède cette date d'acquisition : retirez les parts/
  const modifier = async (date: string) => {
    fireEvent.click(within(await waitFor(() => ligneDuBien('Ordinateur'))).getByRole('button', { name: 'Modifier' }))
    const fiche = within(screen.getByRole('form', { name: 'Modifier Ordinateur' }))
    fireEvent.change(fiche.getByLabelText('Acquisition'), { target: { value: date } })
    return fiche
  }

  it('drapeau levé, les parts lues : une date en 2026 dit le refus de la base avant le clic, et « Enregistrer » se retient', async () => {
    faux.partsLevees = true
    faux.parts = [PART]
    monter()
    const fiche = await modifier('2026-01-15')
    expect(fiche.getByText(REFUS)).toBeTruthy()
    expect((fiche.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('… l’année même de la part, ou une date avancée : rien n’est dit', async () => {
    faux.partsLevees = true
    faux.parts = [PART]
    monter()
    const fiche = await modifier('2025-12-31')
    expect(fiche.queryByText(REFUS)).toBeNull()
    expect((fiche.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement).disabled).toBe(false)
    fireEvent.change(fiche.getByLabelText('Acquisition'), { target: { value: '2024-03-01' } })
    expect(fiche.queryByText(REFUS)).toBeNull()
  })

  it('drapeau levé, les parts illisibles : la date ne change pas, le motif dit', async () => {
    faux.partsLevees = true
    faux.partsEnErreur = true
    monter()
    const fiche = await modifier('2025-09-01')
    expect(fiche.getByText(/^Les parts professionnelles des biens n’ont pas été lues en entier : la date d’acquisition de ce bien ne se change pas/)).toBeTruthy()
    expect((fiche.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('drapeau baissé : la table des parts n’est pas lue, la fiche d’hier', async () => {
    faux.parts = [PART]
    monter()
    const fiche = await modifier('2026-01-15')
    expect(faux.tables).not.toContain('parts_professionnelles_des_biens')
    expect(fiche.queryByText(REFUS)).toBeNull()
    expect((fiche.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement).disabled).toBe(false)
  })
})
