import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SortieDUnBien from './SortieDUnBien'
import type { SortieEnBase } from '../../lib/sortieDImmobilisationEnBase'
import type { Immobilisation } from '../../lib/types'
import type { EtatDeLaSortieEcrite } from '../../lib/etatDeLaSortieEcrite'
import {
  PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES, REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES, type PartsProfessionnellesDesBiens,
} from '../../lib/partProfessionnelleDesBiens'
import { MOTIF_DES_PARTS_PROFESSIONNELLES } from '../../lib/partProfessionnelleDesBiensDesMoteurs'
import { REFUS_DE_DEUX_PARTS_D_UNE_ANNEE } from '../../lib/sortieDImmobilisation'
import {
  calculAvecLesParts, exerciceAvecLaSaisie, jugerLaSaisie, lignesDuCalcul, phraseDuReport, SAISIE_DE_SORTIE_VIDE,
} from '../../lib/sortieDImmobilisationVue'

// LA SORTIE D'UN BIEN, À L'ÉCRAN (conception 63, SORTIE2) — l'état LEVÉ du drapeau : l'onglet ne monte ce composant que sous
// `SORTIE_D_IMMOBILISATION_PREVUE` (l'état baissé : ImmobilisationsTabSortie.test.tsx). Ce que garde ce test : le calcul et les
// refus dits avant le clic, ce que l'écriture envoie, son verrou, sa ligne relue, et aucun geste sur une lecture partielle ou
// une sortie figée.
const faux = vi.hoisted(() => ({
  ecrites: [] as { table: string; op: string; valeur: unknown; filtres: [string, unknown][] }[],
  rendu: { data: { id: 's-1' } as unknown, error: null as unknown },
  retenue: null as Promise<void> | null,
  relacher: null as (() => void) | null,
  rpcs: [] as { nom: string; args: unknown }[],
  rpcRendu: { data: 5 as unknown, error: null as unknown },
}))

// Le drapeau des écritures (SORTIE3), joué dans ses deux états par un accesseur : baissé, la phrase « pas encore » ; levé (vu au
// banc le 04/12/2026), elle mentirait, et seule la phrase du prix encaissé reste.
const drapeau = vi.hoisted(() => ({ ecritures: false }))
vi.mock('../../lib/rolesDeLaSortie', async (importOriginal) => {
  const vrai = await importOriginal<typeof import('../../lib/rolesDeLaSortie')>()
  return { ...vrai, get ECRITURES_DES_SORTIES_PREVUES() { return drapeau.ecritures } }
})

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (nom: string, args: unknown) => {
      faux.rpcs.push({ nom, args })
      return (faux.retenue ?? Promise.resolve()).then(() => faux.rpcRendu)
    },
    from: (table: string) => {
      const op = { table, op: '', valeur: undefined as unknown, filtres: [] as [string, unknown][] }
      const c = {
        insert: (v: unknown) => { op.op = 'insert'; op.valeur = v; return c },
        update: (v: unknown) => { op.op = 'update'; op.valeur = v; return c },
        delete: () => { op.op = 'delete'; return c },
        eq: (k: string, v: unknown) => { op.filtres.push([k, v]); return c },
        select: () => c,
        maybeSingle: () => {
          faux.ecrites.push(op)
          return (faux.retenue ?? Promise.resolve()).then(() => faux.rendu)
        },
      }
      return c
    },
  },
}))

const VEHICULE: Immobilisation = {
  id: 'v-1', dossier_id: 'd1', piece_id: 'piece-1', nature_id: 'n-vehicule', libelle: 'Véhicule',
  valeur: 30_000, date_acquisition: '2020-12-10', date_mise_en_service: '2020-12-11', duree_annees: 5,
  created_at: '2020-12-10T09:00:00Z',
}
const GARDEE: SortieEnBase = {
  id: 's-1', dossier_id: 'd1', immobilisation_id: 'v-1', nature: 'cession', date_sortie: '2023-06-01', prix: 18_000,
  quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: 9_900, annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: null, exoneration_denominateur: null,
  modifiee_le: '2023-06-02T10:00:00Z',
}

let relire: ReturnType<typeof vi.fn<() => Promise<void>>>
let fermer: ReturnType<typeof vi.fn<() => void>>
// Le message qui survit à la relecture, porté par l'onglet au-dessus de la fiche ; et ce qu'il en était dit quand la relecture partait.
let direDansLOnglet: ReturnType<typeof vi.fn<(message: string | null) => void>>
let ditAvantLaRelecture: string | null
type Conditions = { debutActivite: string | null; recettes: Map<number, number>; motif: string | null }
const monter = (o: {
  sortie?: SortieEnBase | null; anneesValidees?: number[]; gestesRetenus?: string | null; ecriture?: EtatDeLaSortieEcrite | null
  conditions?: Conditions; autres?: { bien: Immobilisation; sortie: SortieEnBase }[]
  partsDesBiens?: PartsProfessionnellesDesBiens | null
} = {}) => render(
  <SortieDUnBien dossierId="d1" bien={VEHICULE} sortie={o.sortie ?? null}
    sorties={[...(o.sortie ? [o.sortie] : []), ...(o.autres ?? []).map((a) => a.sortie)]}
    immobilisations={[VEHICULE, ...(o.autres ?? []).map((a) => a.bien)]}
    conditions={o.conditions ?? { debutActivite: null, recettes: new Map(), motif: null }} anneesValidees={o.anneesValidees ?? []}
    gestesRetenus={o.gestesRetenus ?? null} relire={relire} direDansLOnglet={direDansLOnglet} fermer={fermer} ecriture={o.ecriture ?? null} ecritureIllisible={null}
    partsDesBiens={'partsDesBiens' in o ? o.partsDesBiens ?? null : PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES} />,
)
const saisir = (libelle: RegExp, valeur: string) => fireEvent.change(screen.getByLabelText(libelle), { target: { value: valeur } })
const saisirLeBofip = () => {
  saisir(/^Date de sortie/, '2023-06-01')
  saisir(/^Prix de cession/, '18000')
  saisir(/^Base amortissable admise/, '9900')
}

beforeEach(() => {
  drapeau.ecritures = false
  faux.rpcs = []
  faux.rpcRendu = { data: 5, error: null }
  faux.ecrites = []
  faux.rendu = { data: { id: 's-1' }, error: null }
  faux.retenue = null
  faux.relacher = null
  ditAvantLaRelecture = null
  direDansLOnglet = vi.fn()
  relire = vi.fn(() => { ditAvantLaRelecture = direDansLOnglet.mock.calls.at(-1)?.[0] ?? null; return Promise.resolve() })
  fermer = vi.fn()
})
afterEach(() => { vi.restoreAllMocks() })

describe('SortieDUnBien — le calcul et les refus avant le clic', () => {
  it('le calcul du BOFiP s’affiche avant le clic, et le report en CB', () => {
    monter()
    saisirLeBofip()
    const table = screen.getByRole('table', { name: 'Calcul de la sortie de Véhicule' })
    expect(table.textContent).toMatch(/15\s166,67\s€/)
    // Une étiquette de ligne, pas un en-tête de colonne : en casse ordinaire (relecture au navigateur du 18/12/2026).
    for (const th of table.querySelectorAll('th[scope="row"]')) expect((th as HTMLElement).style.textTransform).toBe('none')
    expect(screen.getAllByText(/^2\s833,33\s€$/).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText(/en CB \(ligne 35\)/)).toBeTruthy()
    // L'étalement non traité (SORTIE-Q10) et les écritures absentes (SORTIE-Q9), toujours dits.
    expect(screen.getByText(/n’est pas traité/)).toBeTruthy()
    expect(screen.getByText(/ne s’écrivent pas encore/)).toBeTruthy()
  })

  it('le drapeau des écritures levé, la phrase « pas encore » se tait : le prix encaissé seul reste dit', () => {
    drapeau.ecritures = true
    monter()
    saisirLeBofip()
    expect(screen.queryByText(/ne s’écrivent pas encore/)).toBeNull()
    expect(screen.getByText(/^Le prix encaissé au relevé se classe hors des recettes/)).toBeTruthy()
  })

  it('le prix se lit par la règle commune des nombres : « 18 000,00 € » lu, « 18 00 » refusé avant le clic', () => {
    monter()
    saisirLeBofip()
    saisir(/^Prix de cession/, '18 000,00 €')
    expect(screen.getByRole('table', { name: 'Calcul de la sortie de Véhicule' }).textContent).toMatch(/15\s166,67\s€/)
    saisir(/^Prix de cession/, '18 00')
    expect(document.querySelector('[data-refus-de-la-sortie]')?.textContent).toMatch(/Le prix se saisit en euros/)
    expect((screen.getByRole('button', { name: 'Sortir du registre' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('une date d’un exercice validé se refuse avant le clic, aux mots de la garde', () => {
    monter({ anneesValidees: [2023] })
    saisirLeBofip()
    expect(document.querySelector('[data-refus-de-la-sortie]')?.textContent).toMatch(/sort plus du registre/)
    expect((screen.getByRole('button', { name: 'Sortir du registre' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('SortieDUnBien — l’écriture', () => {
  it('insère la saisie telle qu’elle part, sous un verrou, relit puis ferme', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.retenue = new Promise((r) => { faux.relacher = r })
    monter()
    saisirLeBofip()
    const formulaire = screen.getByRole('form', { name: 'Sortie du registre de Véhicule' })
    act(() => { fireEvent.submit(formulaire); fireEvent.submit(formulaire) })
    expect(faux.ecrites).toHaveLength(1)
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(confirmer.mock.calls[0][0]).toMatch(/« Véhicule ».*plus-value de 2\s833,33\s€/)
    expect(faux.ecrites[0]).toMatchObject({
      table: 'sorties_d_immobilisations', op: 'insert',
      valeur: {
        dossier_id: 'd1', immobilisation_id: 'v-1', nature: 'cession', date_sortie: '2023-06-01', prix: 18_000,
        quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: 9_900, annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: null, exoneration_denominateur: null,
      },
    })
    await act(async () => { faux.relacher!() })
    await waitFor(() => expect(fermer).toHaveBeenCalledTimes(1))
    expect(relire).toHaveBeenCalledTimes(1)
  })

  // 12/12/2026 : « Relisez l'onglet », et rien ne relisait. Le message part dans l'onglet AVANT la relecture (la fiche s'y remonte).
  it('aucune ligne rendue : rien n’est écrit, l’onglet le dit et se relit, sans fermer', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.rendu = { data: null, error: null }
    monter()
    saisirLeBofip()
    fireEvent.submit(screen.getByRole('form', { name: 'Sortie du registre de Véhicule' }))
    await waitFor(() => expect(relire).toHaveBeenCalledTimes(1))
    expect(ditAvantLaRelecture).toMatch(/a changé depuis sa lecture, ou la base l’a refusée : rien n’est écrit\. L’onglet est relu/)
    expect(direDansLOnglet.mock.calls[0]).toEqual([null])
    expect(fermer).not.toHaveBeenCalled()
  })

  it('un refus de la base se dit', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.rendu = { data: null, error: { message: 'Le bien de cette sortie n’est pas de ce dossier.' } }
    monter()
    saisirLeBofip()
    fireEvent.submit(screen.getByRole('form', { name: 'Sortie du registre de Véhicule' }))
    expect((await screen.findByRole('alert')).textContent).toContain('n’est pas de ce dossier')
  })

  // Relecture adverse de la Clôture (12/12/2026) : la réponse perdue disait « Load failed » ou « n’a pas été enregistrée » sans
  // relire, et le formulaire restait offert sur une sortie peut-être écrite.
  it('une réponse perdue se dit « peut-être » en français, et l’onglet se relit avant de relâcher', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.rendu = { data: null, error: { message: 'TypeError: Load failed' } }
    monter()
    saisirLeBofip()
    fireEvent.submit(screen.getByRole('form', { name: 'Sortie du registre de Véhicule' }))
    await waitFor(() => expect(relire).toHaveBeenCalledTimes(1))
    expect(ditAvantLaRelecture).toMatch(/la sortie est peut-être enregistrée/)
    expect(ditAvantLaRelecture).not.toMatch(/Load failed|n’a pas été/)
    expect(fermer).not.toHaveBeenCalled()
  })

  it('la correction retient la version lue, le retrait aussi', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter({ sortie: GARDEE })
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la sortie' }))
    await waitFor(() => expect(fermer).toHaveBeenCalledTimes(1))
    expect(faux.ecrites[0]).toMatchObject({ op: 'delete', table: 'sorties_d_immobilisations' })
    expect(faux.ecrites[0].filtres).toEqual([['id', 's-1'], ['dossier_id', 'd1'], ['modifiee_le', '2023-06-02T10:00:00Z']])
  })
})

// SORTIE2-Q1 (B) : l'exonération de l'article 151 septies retenue part avec la sortie, au taux proposé ; ses refus se disent avant
// le clic et retiennent le bouton. Recettes de 100 000 € en 2021 et en 2022 : (2 × 126 000 − 200 000) / (2 × 36 000) = 13/18.
describe('SortieDUnBien — l’exonération de l’article 151 septies (SORTIE2-Q1)', () => {
  const PROPOSEE: Conditions = { debutActivite: '2010-01-01', recettes: new Map([[2021, 10_000_000], [2022, 10_000_000]]), motif: null }
  const ORDINATEUR: Immobilisation = { ...VEHICULE, id: 'v-2', piece_id: 'piece-2', libelle: 'Ordinateur' }
  const SANS_EXONERATION: SortieEnBase = { ...GARDEE, id: 's-2', immobilisation_id: 'v-2' }
  const caseDuTaux = () => screen.getByLabelText(/^Retenir l’exonération de l’article 151 septies \(13\/18\)/) as HTMLInputElement
  const cocher = () => fireEvent.click(caseDuTaux())
  const bouton = (nom: string) => screen.getByRole('button', { name: nom }) as HTMLButtonElement

  // SORTIE2Q1-Q2 (A) : de plein droit, la case est cochée d'emblée au taux proposé, sans un clic.
  it('proposée, la case est cochée d’emblée, et le taux part avec la sortie', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter({ conditions: PROPOSEE })
    saisirLeBofip()
    expect(caseDuTaux().checked).toBe(true)
    expect(screen.queryByText(/choix du déclarant/)).toBeNull()
    fireEvent.submit(screen.getByRole('form', { name: 'Sortie du registre de Véhicule' }))
    await waitFor(() => expect(fermer).toHaveBeenCalledTimes(1))
    expect(faux.ecrites[0]).toMatchObject({ op: 'insert', valeur: { exoneration_numerateur: 13, exoneration_denominateur: 18 } })
  })

  it('décochée par le cabinet, la sortie part sans taux', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter({ conditions: PROPOSEE })
    saisirLeBofip()
    cocher()
    expect(caseDuTaux().checked).toBe(false)
    fireEvent.submit(screen.getByRole('form', { name: 'Sortie du registre de Véhicule' }))
    await waitFor(() => expect(fermer).toHaveBeenCalledTimes(1))
    expect(faux.ecrites[0]).toMatchObject({ op: 'insert', valeur: { exoneration_numerateur: null, exoneration_denominateur: null } })
  })

  it('sans proposition, aucune case : la sortie part sans taux', () => {
    monter()
    saisirLeBofip()
    expect(screen.queryByLabelText(/^Retenir l’exonération/)).toBeNull()
    expect(bouton('Sortir du registre').disabled).toBe(false)
  })

  it('gardée alors que l’exercice ne la propose plus, elle se refuse avant le clic', () => {
    monter({ sortie: { ...GARDEE, exoneration_numerateur: 13, exoneration_denominateur: 18 } })
    expect((screen.getByLabelText(/^Retenir l’exonération/) as HTMLInputElement).checked).toBe(true)
    expect(document.querySelector('[data-refus-de-l-exoneration]')?.textContent).toMatch(/n’est pas proposée pour cet exercice/)
    expect(bouton('Corriger la sortie').disabled).toBe(true)
  })

  // Le désaccord se disait par un refus : deux sorties de l'exercice ne pouvaient plus changer de choix, ni l'une ni l'autre. Il se
  // dit sans refuser ; la 2035 les refuse toutes, et `sorties-a-reprendre` retient la validation d'ici là.
  it('autre que celle d’une autre sortie de l’exercice, elle se dit avant le clic, sans refuser', () => {
    monter({ conditions: PROPOSEE, autres: [{ bien: ORDINATEUR, sortie: SANS_EXONERATION }] })
    saisirLeBofip()
    // Cochée d'emblée (SORTIE2Q1-Q2 (A)) : l'autre sortie, sans exonération, ne la suit pas — l'avis se dit d'emblée.
    expect(caseDuTaux().checked).toBe(true)
    expect(document.querySelector('[data-refus-de-l-exoneration]')).toBeNull()
    expect(document.querySelector('[data-avis-de-l-exoneration]')?.textContent)
      .toMatch(/^D’autres sorties de 2023 gardent un autre choix de l’exonération/)
    expect(bouton('Sortir du registre').disabled).toBe(false)
    cocher()
    expect(document.querySelector('[data-avis-de-l-exoneration]')).toBeNull()
    expect(bouton('Sortir du registre').disabled).toBe(false)
  })
})

// LES PARTS PROFESSIONNELLES DES BIENS (conception 71, R6 ; MIXTE4) : l'onglet passe celles que la 2035 lit. Absentes — le drapeau
// `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` baissé —, le calcul d'hier (les tests plus haut) ; lues, les amortissements déduits à la
// part de chaque année, avant le clic comme dans l'exercice ; nulles (non lues en entier), rien ne se calcule ni ne part.
describe('SortieDUnBien — les parts professionnelles des biens (MIXTE4)', () => {
  const part = (annee: number, n: number, d: number) => ({
    id: `p-${annee}`, dossier_id: 'd1', immobilisation_id: 'v-1', annee, part_pro_numerateur: n, part_pro_denominateur: d,
    cree_par: null, cree_le: '2024-01-01T00:00:00Z', modifiee_le: '2024-01-01T00:00:00Z',
  })
  // Un dixième d'usage professionnel chaque année : les amortissements déduits tombent sous la plus-value, et le partage change.
  const LUES: PartsProfessionnellesDesBiens = { etat: 'lues', parts: [2020, 2021, 2022, 2023].map((a) => part(a, 1, 10)) }
  const bouton = (nom: string) => screen.getByRole('button', { name: nom }) as HTMLButtonElement
  const BOFIP = { ...SAISIE_DE_SORTIE_VIDE, date: '2023-06-01', prix: '18000', baseDeductible: '9900' }
  const lignesAffichees = () => [...screen.getByRole('table', { name: 'Calcul de la sortie de Véhicule' }).querySelectorAll('tr')]
    .map((tr) => [tr.querySelector('th')?.textContent, tr.querySelector('td')?.textContent])

  it('lues : le calcul affiché est celui du module avec les parts, et l’exercice les compte', () => {
    const avec = jugerLaSaisie(VEHICULE, BOFIP, [], LUES)
    const sans = jugerLaSaisie(VEHICULE, BOFIP, [], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)
    if (!avec.sortie || !sans.sortie) throw new Error('la saisie du BOFiP se juge')
    // Le jeu d'essai mord : les parts changent bien le calcul.
    expect(avec.calcul).not.toEqual(sans.calcul)
    monter({ partsDesBiens: LUES })
    saisirLeBofip()
    expect(lignesAffichees()).toEqual(lignesDuCalcul(avec.calcul, avec.sortie.quotePart).map((l) => [l.libelle, l.valeur]))
    const exercice = exerciceAvecLaSaisie([VEHICULE], [], 'v-1', 'd1', avec.sortie, null, LUES)
    expect(phraseDuReport(exercice)).not.toBe(phraseDuReport(exerciceAvecLaSaisie([VEHICULE], [], 'v-1', 'd1', sans.sortie, null, PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)))
    // Le texte entier, espaces fines comprises (le normaliseur de Testing Library les ramène à des espaces dans le DOM seul).
    expect([...document.querySelectorAll('p')].some((p) => p.textContent === phraseDuReport(exercice))).toBe(true)
    expect(bouton('Sortir du registre').disabled).toBe(false)
  })

  it('absentes : le calcul d’hier, au centime', () => {
    const sans = jugerLaSaisie(VEHICULE, BOFIP, [], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)
    if (!sans.sortie) throw new Error('la saisie du BOFiP se juge')
    monter()
    saisirLeBofip()
    expect(lignesAffichees()).toEqual(lignesDuCalcul(sans.calcul, sans.sortie.quotePart).map((l) => [l.libelle, l.valeur]))
    // Rien de la quote-part des parts (MIXTE3-Q1 (A)) : ni table année par année, ni phrase, ni avis.
    expect(screen.queryByRole('table', { name: 'Amortissements déduits de Véhicule, année par année' })).toBeNull()
    expect(document.querySelector('[data-quote-part-de-la-sortie]')).toBeNull()
    expect(document.querySelector('[data-avis-de-la-quote-part]')).toBeNull()
  })

  it('lues : la quote-part et son calcul se disent avant le clic, les déduits année par année, et l’avis (MIXTE3-Q1 (A))', () => {
    const avec = jugerLaSaisie(VEHICULE, BOFIP, [], LUES)
    if (!avec.sortie) throw new Error('la saisie du BOFiP se juge')
    const dit = calculAvecLesParts('v-1', avec.sortie, LUES)
    if (!dit) throw new Error('le bien porte ses parts')
    monter({ partsDesBiens: LUES })
    saisirLeBofip()
    const table = screen.getByRole('table', { name: 'Amortissements déduits de Véhicule, année par année' })
    expect([...table.querySelectorAll('tr')].map((tr) => [tr.querySelector('th')?.textContent, tr.querySelector('td')?.textContent]))
      .toEqual(dit.lignes.map((l) => [l.libelle, l.valeur]))
    expect(dit.lignes).toHaveLength(4)
    expect(document.querySelector('[data-quote-part-de-la-sortie]')?.textContent).toBe(dit.phrase)
    // L'usage entier sous des parts d'un dixième : l'avis, et le geste reste offert.
    expect(document.querySelector('[data-avis-de-la-quote-part]')?.textContent).toBe(dit.avis)
    expect(dit.avis).not.toBeNull()
    expect(bouton('Sortir du registre').disabled).toBe(false)
  })

  it('une part d’une année qui suit la sortie : refusée avant le clic, aux mots de la garde inverse (MIXTE3-Q2 (A))', () => {
    monter({ partsDesBiens: { etat: 'lues', parts: [part(2021, 1, 2), part(2024, 1, 2)] } })
    saisirLeBofip()
    expect(document.querySelector('[data-refus-de-la-sortie]')?.textContent)
      .toBe(REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES.sortieAvantUnePart.replace('%', '2024'))
    expect(bouton('Sortir du registre').disabled).toBe(true)
  })

  it('deux parts d’une même année : la sortie se refuse avant le clic', () => {
    monter({ partsDesBiens: { etat: 'lues', parts: [part(2021, 1, 2), { ...part(2021, 3, 4), id: 'p-bis' }] } })
    saisirLeBofip()
    expect(document.querySelector('[data-refus-de-la-sortie]')?.textContent).toBe(REFUS_DE_DEUX_PARTS_D_UNE_ANNEE)
    expect(bouton('Sortir du registre').disabled).toBe(true)
  })

  it('nulles (non lues en entier) : aucun calcul, le motif dit, rien ne part', () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter({ partsDesBiens: null })
    saisirLeBofip()
    expect(screen.queryByRole('table', { name: 'Calcul de la sortie de Véhicule' })).toBeNull()
    expect(document.querySelector('[data-refus-de-la-sortie]')?.textContent).toBe(MOTIF_DES_PARTS_PROFESSIONNELLES)
    fireEvent.submit(screen.getByRole('form', { name: 'Sortie du registre de Véhicule' }))
    expect(confirmer).not.toHaveBeenCalled()
    expect(faux.ecrites).toEqual([])
  })
})

describe('SortieDUnBien — aucun geste', () => {
  it('sur une lecture partielle', () => {
    monter({ gestesRetenus: 'Une lecture est partielle (voir plus haut) : aucun geste de sortie. Rechargez la page.' })
    saisirLeBofip()
    expect(screen.queryByRole('button', { name: 'Sortir du registre' })).toBeNull()
    expect(screen.getByText(/aucun geste de sortie/)).toBeTruthy()
  })

  it('sur une sortie de l’exercice validé : ni correction ni retrait', () => {
    monter({ sortie: GARDEE, anneesValidees: [2023] })
    expect(screen.queryByRole('button', { name: 'Corriger la sortie' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Retirer la sortie' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Fermer' })).toBeTruthy()
  })
})

// L'ÉCRITURE DE LA SORTIE (SORTIE3, le branchement) : l'onglet passe son état le drapeau `ECRITURES_DES_SORTIES_PREVUES` levé, nul
// sinon. Ce que garde ce test : rien n'en est dit ni offert sans état (le drapeau baissé), le geste n'appelle que
// `ecrire_sortie_d_immobilisation`, avec les lignes de l'état, sous son verrou, et un refus se dit sans bouton.
describe('L’écriture de la sortie', () => {
  const LIGNES = [
    { compte: '681100', sens: 'debit' as const, montant: 2500, libelle: 'Dotation 2023 jusqu’à la sortie — Véhicule' },
    { compte: '281820', sens: 'credit' as const, montant: 2500, libelle: 'Dotation 2023 jusqu’à la sortie — Véhicule' },
  ]

  it('sans état (le drapeau baissé), ni phrase ni bouton', () => {
    monter({ sortie: GARDEE, ecriture: null })
    expect(document.querySelector('[data-ecriture-de-la-sortie]')).toBeNull()
    expect(screen.queryByRole('button', { name: /écriture|Écrire la sortie|Réécrire/ })).toBeNull()
  })

  it('retirer une sortie écrite : la confirmation dit que son écriture au brouillon part avec elle', () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    monter({ sortie: GARDEE, ecriture: { etat: 'a_jour' } })
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la sortie' }))
    expect(confirmer.mock.calls[0][0]).toContain('Son écriture au brouillon part avec elle')
    expect(faux.ecrites).toEqual([])
  })

  it('« Écrire la sortie » n’appelle que la fonction de la base, une fois sous deux clics, puis relit', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    let relacher!: () => void
    faux.retenue = new Promise<void>((r) => { relacher = r })
    monter({ sortie: GARDEE, ecriture: { etat: 'a_ecrire', lignes: LIGNES } })
    const bouton = screen.getByRole('button', { name: 'Écrire la sortie' })
    act(() => { fireEvent.click(bouton); fireEvent.click(bouton) })
    relacher()
    await waitFor(() => expect(relire).toHaveBeenCalledTimes(1))
    expect(faux.rpcs).toEqual([{ nom: 'ecrire_sortie_d_immobilisation', args: { p_sortie_id: 's-1', p_ecritures: LIGNES } }])
    expect(faux.ecrites).toEqual([])
  })

  // Relecture adverse du 12/12/2026 : « Écrire la sortie » posait son verrou, mais « Retirer la sortie » et « Corriger la sortie » ne
  // le regardaient pas — le retrait partait sous l'écriture en vol, l'une des deux refusée par la base, ou l'écriture posée sur
  // une sortie retirée. Les trois gestes d'un même bien ne partent qu'un à la fois.
  it('« Écrire la sortie » puis « Retirer la sortie » dans le même instant : l’écriture seule part', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    let relacher!: () => void
    faux.retenue = new Promise<void>((r) => { relacher = r })
    monter({ sortie: GARDEE, ecriture: { etat: 'a_ecrire', lignes: LIGNES } })
    const ecrire = screen.getByRole('button', { name: 'Écrire la sortie' })
    const retirer = screen.getByRole('button', { name: 'Retirer la sortie' })
    const formulaire = screen.getByRole('form', { name: 'Sortie du registre de Véhicule' })
    act(() => { fireEvent.click(ecrire); fireEvent.click(retirer); fireEvent.submit(formulaire) })
    relacher()
    await waitFor(() => expect(relire).toHaveBeenCalledTimes(1))
    expect(faux.rpcs).toHaveLength(1)
    expect(faux.ecrites).toEqual([])
  })

  it('l’erreur de la base se dit, et rien n’est relu', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.rpcRendu = { data: null, error: { message: 'L’écriture proposée ne correspond pas à la sortie de ce bien.' } }
    monter({ sortie: GARDEE, ecriture: { etat: 'a_reecrire', lignes: LIGNES } })
    fireEvent.click(screen.getByRole('button', { name: 'Réécrire la sortie' }))
    expect((await screen.findByRole('alert')).textContent).toContain('ne correspond pas à la sortie de ce bien')
    expect(relire).not.toHaveBeenCalled()
  })

  it('l’écriture de la sortie partie sans réponse se dit « peut-être » et relit', async () => {
    drapeau.ecritures = true
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    faux.rpcRendu = { data: null, error: { message: 'TypeError: Failed to fetch' } }
    monter({ sortie: GARDEE, ecriture: { etat: 'a_ecrire', lignes: LIGNES } })
    fireEvent.click(screen.getByRole('button', { name: 'Écrire la sortie' }))
    await waitFor(() => expect(relire).toHaveBeenCalledTimes(1))
    expect(ditAvantLaRelecture).toMatch(/l’écriture de la sortie est peut-être faite/)
    expect(ditAvantLaRelecture).not.toMatch(/Failed to fetch/)
  })

  it('« Retirer l’écriture de la sortie » envoie une liste vide', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter({ sortie: GARDEE, ecriture: { etat: 'a_retirer' } })
    fireEvent.click(screen.getByRole('button', { name: 'Retirer l’écriture de la sortie' }))
    await waitFor(() => expect(relire).toHaveBeenCalledTimes(1))
    expect(faux.rpcs).toEqual([{ nom: 'ecrire_sortie_d_immobilisation', args: { p_sortie_id: 's-1', p_ecritures: [] } }])
  })

  it('un refus se dit avant le clic, sans bouton ; à jour ou validée, aucun geste', () => {
    const { unmount } = monter({ sortie: GARDEE, ecriture: { etat: 'refusee', refus: 'La sortie du 01/06/2023 ne s’écrit pas avant son jour.' } })
    expect(document.querySelector('[data-ecriture-de-la-sortie]')?.textContent).toContain('ne s’écrit pas avant son jour')
    expect(screen.queryByRole('button', { name: /Écrire la sortie|Réécrire la sortie|Retirer l’écriture/ })).toBeNull()
    unmount()
    for (const ecriture of [{ etat: 'a_jour' }, { etat: 'validee' }] as const) {
      const r = monter({ sortie: GARDEE, ecriture })
      expect(screen.queryByRole('button', { name: /Écrire la sortie|Réécrire|Retirer l’écriture/ })).toBeNull()
      r.unmount()
    }
  })

  it('une lecture partielle n’offre pas le geste', () => {
    monter({ sortie: GARDEE, ecriture: { etat: 'a_ecrire', lignes: LIGNES }, gestesRetenus: 'Une lecture est partielle.' })
    expect(screen.queryByRole('button', { name: 'Écrire la sortie' })).toBeNull()
  })
})
