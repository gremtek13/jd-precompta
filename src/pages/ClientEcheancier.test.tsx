import { act, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ClientEcheancier from './ClientEcheancier'
import EcheancierAccueil from './EcheancierAccueil'
import { AVIS_CVAE_MASQUEE, ECHEANCIER_ILLISIBLE, ECHEANCIER_MONTANTS_INVERIFIABLES, ECHEANCIER_SANS_MONTANTS, ECHEANCIER_VIDE } from '../lib/echeancierClient'
import { formatMoney } from '../lib/format'

// « MON ÉCHÉANCIER » ET SA CARTE DE L'ACCUEIL (ligne 51.5, étape C1) : « Chargement… » tant que la lecture n'est pas revenue ;
// les dates pour tout accès, les montants des cotisations sous « Banque » seulement — et sans elle, la colonne n'est même pas
// DEMANDÉE ; une lecture partielle se dit au-dessus de ce qui a été lu, jamais « aucune échéance » ; illisible, l'écran le
// dit et ne montre rien d'autre. Le faux client applique les filtres par égalité et ne rend que les colonnes demandées.

const faux = vi.hoisted(() => ({
  parTable: {} as Record<string, Record<string, unknown>[]>,
  erreurs: {} as Record<string, { message: string } | undefined>,
  selects: [] as { table: string; colonnes: string }[],
  droits: {} as Record<string, { ventes: boolean; banque: boolean; caisse: boolean }>,
  // Les cases telles que la BASE les rend (`droits_sur_le_dossier`) : par défaut celles du contexte ; une case retirée
  // pendant la session les fait différer.
  droitsEnBase: null as Record<string, { ventes: boolean; banque: boolean; caisse: boolean }> | null,
  erreurDesDroits: null as { message: string } | null,
  rpc: [] as string[],
  porte: null as Promise<void> | null,
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: async (nom: string, args: { p_dossier_id: string }) => {
      faux.rpc.push(nom)
      await faux.porte
      if (nom !== 'droits_sur_le_dossier') return { data: null, error: { message: `fonction inconnue : ${nom}` } }
      if (faux.erreurDesDroits) return { data: null, error: faux.erreurDesDroits }
      const d = (faux.droitsEnBase ?? faux.droits)[args.p_dossier_id]
      return { data: d ?? { ventes: false, banque: false, caisse: false }, error: null }
    },
    from: (table: string) => {
      const filtres: [string, unknown][] = []
      let colonnes = '*'
      let debut = 0
      let fin = Number.MAX_SAFE_INTEGER
      const lignes = () => (faux.parTable[table] ?? [])
        .filter((l) => filtres.every(([c, v]) => l[c] === v))
        .map((l) => (colonnes === '*' ? l : Object.fromEntries(colonnes.split(',').map((c) => c.trim()).map((c) => [c, l[c]]))))
      const repondre = async <T,>(rendre: () => T) => { await faux.porte; return rendre() }
      const chaine: Record<string, unknown> = {
        select: (c: string) => { colonnes = c; faux.selects.push({ table, colonnes: c }); return chaine },
        eq: (c: string, v: unknown) => { filtres.push([c, v]); return chaine },
        order: () => chaine,
        range: (d: number, f: number) => { debut = d; fin = f; return chaine },
        maybeSingle: () => repondre(() => (faux.erreurs[table]
          ? { data: null, error: faux.erreurs[table] }
          : { data: lignes()[0] ?? null, error: null })),
        then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => repondre(() => (faux.erreurs[table]
          ? { data: null, error: faux.erreurs[table], count: null }
          : { data: lignes().slice(debut, fin + 1), error: null, count: lignes().length })).then(suite, echec),
      }
      return chaine
    },
  },
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ dossierActifId: 'd1', droitsParDossier: faux.droits }),
}))

function poser(statut_tva: string | null = 'franchise', tva_periodicite = 'trimestrielle', mode: string = 'tresorerie') {
  faux.parTable = {
    dossiers: [{ id: 'd1', statut_tva, tva_periodicite, mode_comptable: mode }, { id: 'd2', statut_tva: 'redevable', tva_periodicite: 'mensuelle', mode_comptable: 'tresorerie' }],
    cotisations_declarees: [
      { id: 'c-passee', dossier_id: 'd1', echeance: '2026-10-05', previsionnel: false, paiement_personnel_le: null, montant_appele: 111 },
      { id: 'c-novembre', dossier_id: 'd1', echeance: '2026-11-20', previsionnel: false, paiement_personnel_le: null, montant_appele: 1234.5 },
      { id: 'c-prevue', dossier_id: 'd1', echeance: '2027-02-05', previsionnel: true, paiement_personnel_le: null, montant_appele: 987 },
      { id: 'c-autre', dossier_id: 'd2', echeance: '2026-11-21', previsionnel: false, paiement_personnel_le: null, montant_appele: 5555 },
    ],
  }
  faux.erreurs = {}
  faux.selects = []
  faux.droits = {}
  faux.droitsEnBase = null
  faux.erreurDesDroits = null
  faux.rpc = []
  faux.porte = null
}

function avecBanque() { faux.droits = { d1: { ventes: false, banque: true, caisse: false } } }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-06T10:00:00Z'))
  poser()
})
afterEach(() => { vi.useRealTimers() })

function page() { return render(<MemoryRouter><ClientEcheancier /></MemoryRouter>) }
function carte() { return render(<MemoryRouter><div className="bento"><EcheancierAccueil dossierId="d1" /></div></MemoryRouter>) }

describe('« Mon échéancier »', () => {
  it('dit « Chargement… » tant que la lecture n’est pas revenue, puis ses échéances, rangées par mois', async () => {
    let ouvrir = () => {}
    faux.porte = new Promise<void>((r) => { ouvrir = r })
    page()
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByText(ECHEANCIER_VIDE)).toBeNull()
    expect(screen.queryByText(/Cotisations sociales/)).toBeNull()
    await act(async () => { ouvrir() })
    expect(await screen.findByRole('heading', { name: 'Novembre 2026' })).toBeTruthy()
    expect(screen.getByText('20 novembre 2026')).toBeTruthy()
    // Ni la cotisation passée, ni celle d'une autre société.
    expect(screen.queryByText('5 octobre 2026')).toBeNull()
    expect(screen.queryByText('21 novembre 2026')).toBeNull()
    expect(screen.getByText('Prévisionnelle')).toBeTruthy()
    expect(screen.queryByText('Chargement…')).toBeNull()
  })

  it('sans « Banque » : les dates, aucun montant, la colonne pas même demandée, et l’écran le dit', async () => {
    page()
    expect(await screen.findByText(ECHEANCIER_SANS_MONTANTS)).toBeTruthy()
    expect(document.body.textContent).not.toContain('€ ')
    expect(document.body.textContent).not.toContain(formatMoney(1234.5))
    expect(document.querySelector('.echeance-montant')).toBeNull()
    const cotisations = faux.selects.filter((s) => s.table === 'cotisations_declarees')
    expect(cotisations.length).toBeGreaterThan(0)
    expect(cotisations.every((s) => !s.colonnes.includes('montant'))).toBe(true)
  })

  it('avec « Banque » : le montant appelé, et l’estimation d’une prévisionnelle dite comme telle', async () => {
    avecBanque()
    page()
    await waitFor(() => expect(document.querySelector('[data-echeance="cotisation-c-novembre"] .echeance-montant')?.textContent).toBe(formatMoney(1234.5)))
    const prevue = document.querySelector('[data-echeance="cotisation-c-prevue"] .echeance-montant')
    expect(prevue?.textContent).toBe(`≈ ${formatMoney(987)}estimation`)
    expect(screen.queryByText(ECHEANCIER_SANS_MONTANTS)).toBeNull()
  })

  // MONECH-Q1 (A) : le versé quand il est saisi, sinon l'appelé ; un remboursement dit « remboursement attendu » ; une échéance à
  // 0 € sans montant. Sans « Banque », toujours aucun montant. Données FICTIVES.
  it('avec « Banque » : le versé saisi, un remboursement attendu, et une échéance couverte sans montant', async () => {
    const sup = (o: Record<string, unknown>) => ({ dossier_id: 'd1', previsionnel: false, paiement_personnel_le: null, ...o })
    faux.parTable.cotisations_declarees.push(
      sup({ id: 'c-couverte', echeance: '2026-12-05', montant_appele: 800, montant_verse: 0 }),
      sup({ id: 'c-versee', echeance: '2026-12-06', montant_appele: 800, montant_verse: 650 }),
      sup({ id: 'c-rembourse', echeance: '2026-12-07', montant_appele: -120, montant_verse: null }),
    )
    avecBanque()
    page()
    await waitFor(() => expect(document.querySelector('[data-echeance="cotisation-c-versee"] .echeance-montant')?.textContent).toBe(formatMoney(650)))
    expect(document.querySelector('[data-echeance="cotisation-c-rembourse"] .echeance-montant')?.textContent)
      .toBe(`${formatMoney(120)}remboursement attendu`)
    // L'échéance couverte reste dite, sans montant : jamais les 800 € de l'appel à payer.
    expect(document.querySelector('[data-echeance="cotisation-c-couverte"]')).not.toBeNull()
    expect(document.querySelector('[data-echeance="cotisation-c-couverte"] .echeance-montant')).toBeNull()
    expect(document.body.textContent).not.toContain(formatMoney(800))
  })

  // RELECTURE ADVERSE DE L'ESPACE DU PRATICIEN (30/11/2026) : la case « Banque » du contexte est lue à la connexion, et une
  // application installée reste ouverte des jours. Le cabinet retire « Banque » entre-temps : la base laisse encore lire les
  // montants des cotisations à tout accès (la règle est d'écran), donc l'écran seul les cachait — d'après une case périmée.
  // La case se relit à la base avant que la colonne soit demandée.
  it('« Banque » retirée pendant la session : la case relue à la base, aucun montant demandé ni montré', async () => {
    avecBanque()
    faux.droitsEnBase = { d1: { ventes: false, banque: false, caisse: false } }
    page()
    expect(await screen.findByText(ECHEANCIER_SANS_MONTANTS)).toBeTruthy()
    expect(document.body.textContent).not.toContain(formatMoney(1234.5))
    expect(faux.rpc).toContain('droits_sur_le_dossier')
    const cotisations = faux.selects.filter((s) => s.table === 'cotisations_declarees')
    expect(cotisations.length).toBeGreaterThan(0)
    expect(cotisations.every((s) => !s.colonnes.includes('montant'))).toBe(true)
  })

  // PRAT2 (02/12/2026) : illisible, la case n'est pas « absente » — la phrase le dit tel quel, le motif en infobulle, jamais « que
  // ton cabinet peut t'ouvrir », qui affirmait au praticien une case qu'on n'avait pas pu lire.
  it('« Banque » illisible à la base : le côté fermé, aucun montant, et la phrase dit l’accès non vérifié', async () => {
    avecBanque()
    faux.erreurDesDroits = { message: 'permission denied for function droits_sur_le_dossier' }
    page()
    const phrase = await screen.findByText(ECHEANCIER_MONTANTS_INVERIFIABLES)
    expect(phrase.getAttribute('title')).toContain('permission denied')
    expect(screen.queryByText(ECHEANCIER_SANS_MONTANTS)).toBeNull()
    expect(document.body.textContent).not.toContain('permission denied')
    expect(document.body.textContent).not.toContain(formatMoney(1234.5))
    expect(faux.selects.filter((s) => s.table === 'cotisations_declarees').every((s) => !s.colonnes.includes('montant'))).toBe(true)
  })

  it('la carte de l’accueil aussi : « Banque » illisible, l’accès dit non vérifié', async () => {
    avecBanque()
    faux.erreurDesDroits = { message: 'permission denied for function droits_sur_le_dossier' }
    carte()
    expect(await screen.findByText(ECHEANCIER_MONTANTS_INVERIFIABLES)).toBeTruthy()
    expect(screen.queryByText(ECHEANCIER_SANS_MONTANTS)).toBeNull()
    expect(document.body.textContent).not.toContain('permission denied')
  })

  it('la carte de l’accueil aussi : « Banque » retirée pendant la session, aucun montant', async () => {
    avecBanque()
    faux.droitsEnBase = { d1: { ventes: false, banque: false, caisse: false } }
    carte()
    expect(await screen.findByText(ECHEANCIER_SANS_MONTANTS)).toBeTruthy()
    expect(document.body.textContent).not.toContain(formatMoney(1234.5))
  })

  it('sans « Banque » : les mêmes échéances, aucun montant, ni versé ni appelé demandé', async () => {
    faux.parTable.cotisations_declarees.push({ id: 'c-rembourse', dossier_id: 'd1', echeance: '2026-12-07', previsionnel: false,
      paiement_personnel_le: null, montant_appele: -120, montant_verse: null })
    page()
    await screen.findByText(ECHEANCIER_SANS_MONTANTS)
    expect(document.querySelector('[data-echeance="cotisation-c-rembourse"]')).not.toBeNull()
    expect(document.querySelector('.echeance-montant')).toBeNull()
    expect(document.body.textContent).not.toContain('remboursement attendu')
  })

  it('la 2035 figure pour un BNC en trésorerie, pas pour un dossier en engagement', async () => {
    const LIASSE = /Déclaration de tes revenus 2026 \(2035\)/
    const { unmount } = page()
    expect(await screen.findByText(LIASSE)).toBeTruthy()
    unmount()
    poser('franchise', 'trimestrielle', 'engagement')
    page()
    expect(await screen.findByText('20 novembre 2026')).toBeTruthy()
    expect(screen.queryByText(LIASSE)).toBeNull()
    expect(screen.getAllByText(/CFE/).length).toBeGreaterThan(0)
  })

  it('la CVAE : masquée en trésorerie, la ligne le dit ; gardée en engagement, sans la ligne (CVAE-Q1 (A))', async () => {
    const { unmount } = page()
    expect(await screen.findByText(AVIS_CVAE_MASQUEE)).toBeTruthy()
    expect(screen.queryByText(/^CVAE/)).toBeNull()
    unmount()
    poser('franchise', 'trimestrielle', 'engagement')
    page()
    expect((await screen.findAllByText(/^CVAE/)).length).toBe(3)
    expect(screen.queryByText(AVIS_CVAE_MASQUEE)).toBeNull()
  })

  it('un modèle comptable illisible : lu en partie, la 2035 n’est pas affirmée', async () => {
    poser('franchise', 'trimestrielle', 'inconnu')
    page()
    expect(await screen.findByText(/Ton échéancier n'a pas pu être affiché en entier/)).toBeTruthy()
    expect(screen.queryByText(/Déclaration de tes revenus 2026 \(2035\)/)).toBeNull()
    expect(screen.queryByText(ECHEANCIER_VIDE)).toBeNull()
  })

  it('un dossier redevable mensuel : la CA3 au mois, sans jour', async () => {
    poser('redevable', 'mensuelle')
    page()
    expect(await screen.findByText('TVA d’octobre 2026 : déclaration (CA3) et paiement')).toBeTruthy()
    expect(screen.getAllByText('courant novembre 2026').length).toBe(1)
  })

  it('lu en partie : le bandeau le dit au-dessus de ce qui a été lu, et jamais « aucune échéance »', async () => {
    faux.erreurs = { cotisations_declarees: { message: 'refus fictif' } }
    page()
    expect(await screen.findByText(/Ton échéancier n'a pas pu être affiché en entier/)).toBeTruthy()
    // Le calendrier fiscal, lui, ne dépend d'aucune lecture.
    expect(screen.getAllByText(/CFE/).length).toBeGreaterThan(0)
    expect(screen.queryByText(ECHEANCIER_VIDE)).toBeNull()
    expect(screen.queryByText(/Cotisations sociales/)).toBeNull()
  })

  // echeancier#2 : le dossier non lu, les cotisations lues en entier — c'est la 2035 qui manque, pas les cotisations.
  it('le dossier non lu, les cotisations lues : le bandeau nomme la 2035, pas les cotisations', async () => {
    faux.erreurs = { dossiers: { message: 'refus fictif' } }
    page()
    const bandeau = await screen.findByText(/il peut manquer des échéances/)
    expect(bandeau.textContent).toContain('ta déclaration de revenus (2035)')
    expect(bandeau.textContent).not.toContain('cotisations')
  })

  // echeancier#1 : l'écran lisait le jour au rendu seul ; resté ouvert après minuit, l'échéance de la veille restait « à venir ».
  it('relit le jour de Paris à minuit, sans autre évènement : l’échéance de la veille n’est plus listée', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'], shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-11-20T22:58:00Z'))
    page()
    expect(await screen.findByText('20 novembre 2026')).toBeTruthy()
    act(() => { vi.advanceTimersByTime(3 * 60 * 1000) })
    await waitFor(() => expect(screen.queryByText('20 novembre 2026')).toBeNull())
  })

  it('illisible : l’écran le dit, et rien d’autre', async () => {
    faux.erreurs = { cotisations_declarees: { message: 'refus fictif' }, dossiers: { message: 'refus fictif' } }
    page()
    expect(await screen.findByText(ECHEANCIER_ILLISIBLE)).toBeTruthy()
    expect(document.querySelector('.echeance')).toBeNull()
    expect(screen.queryByText(ECHEANCIER_VIDE)).toBeNull()
  })
})

describe('la carte de l’accueil', () => {
  it('« Chargement… », puis les quatre premières échéances et le lien vers la page, sans montant sans « Banque »', async () => {
    let ouvrir = () => {}
    faux.porte = new Promise<void>((r) => { ouvrir = r })
    carte()
    expect(screen.getByText('Chargement…')).toBeTruthy()
    await act(async () => { ouvrir() })
    expect(await screen.findByText('20 novembre 2026')).toBeTruthy()
    expect(document.querySelectorAll('.echeance')).toHaveLength(4)
    expect(screen.getByRole('link', { name: 'Tout voir' }).getAttribute('href')).toBe('/mon-echeancier')
    expect(document.querySelector('.echeance-montant')).toBeNull()
    expect(screen.getByText(ECHEANCIER_SANS_MONTANTS)).toBeTruthy()
  })

  it('avec « Banque », le montant de la cotisation', async () => {
    avecBanque()
    carte()
    await waitFor(() => expect(document.querySelector('[data-echeance="cotisation-c-novembre"] .echeance-montant')?.textContent).toBe(formatMoney(1234.5)))
  })

  it('relit le jour de Paris à minuit, comme la page', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'], shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-11-20T22:58:00Z'))
    carte()
    expect(await screen.findByText('20 novembre 2026')).toBeTruthy()
    act(() => { vi.advanceTimersByTime(3 * 60 * 1000) })
    await waitFor(() => expect(screen.queryByText('20 novembre 2026')).toBeNull())
  })

  it('lue en partie, elle le dit ; illisible, elle le dit sans liste', async () => {
    faux.erreurs = { dossiers: { message: 'refus fictif' } }
    const { unmount } = carte()
    expect(await screen.findByText(/n’a pas pu être lu en entier/)).toBeTruthy()
    unmount()
    faux.erreurs = { dossiers: { message: 'refus fictif' }, cotisations_declarees: { message: 'refus fictif' } }
    carte()
    expect(await screen.findByText(ECHEANCIER_ILLISIBLE)).toBeTruthy()
    expect(document.querySelector('.echeance')).toBeNull()
  })
})
