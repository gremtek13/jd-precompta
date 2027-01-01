import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import PaiementsAssuranceMaladie from './PaiementsAssuranceMaladie'
import { REFUS_DE_LA_FONCTION, refusDuConflit } from '../lib/paiementsAssuranceMaladie'
import {
  EXPLICATION_DES_REJETS_NON_DITS, PREMIERE_LIGNE_SANS_EN_TETE, REJETS_NON_DITS_COURT, phraseApresLImport,
} from '../lib/paiementsAssuranceMaladieVue'
import { refusDuRetraitDImportDit } from '../lib/associationsAssuranceMaladieVue'
import { motsDuCabinet } from '../lib/espaceVentes'
import { REFUS_DU_REMPLACEMENT, refusDeLaJourneeAssocieeDit } from '../lib/remplacementDesJourneesAssuranceMaladie'
import type { PaiementsLus } from '../lib/paiementsAssuranceMaladieLecture'
import type { ImportAssuranceMaladie, PaiementAssuranceMaladie, RemplacementAssuranceMaladie } from '../lib/types'

// L'écran des paiements de l'assurance maladie (NOE4) : drapeau baissé, rien n'est monté ni lu ; rien avant le retour ; une
// lecture partielle n'offre aucun geste ; le fichier — FABRIQUÉ, des noms et des numéros manifestement faux — ne montre que ses
// en-têtes et leurs genres, l'aperçu que des agrégats ; le refus de la base dit avant le clic ; la confirmation nomme ce qui
// part ; un envoi pour deux clics (le verrou) ; la phrase de NOE3-Q1 et la relecture après l'import.

const faux = vi.hoisted(() => ({
  drapeau: true,
  // Le drapeau du remplacement d'une journée (NOE4R-Q2) : baissé, son état tant que sa migration n'est pas en base.
  remplacement: false,
  lecture: null as PaiementsLus | null,
  lectures: 0,
  // Les lectures du fichier par `lireLesPaiements` : la fenêtre ne la refait qu'à une clé qui change (le fichier, le réglage).
  lecturesDuFichier: 0,
  appels: [] as { nom: string; args: Record<string, unknown> }[],
  retenir: [] as (() => void)[],
  // La réponse que rend la base au prochain appel (un refus, pour l'éprouver).
  erreur: null as { message: string; code: string; details?: string; hint?: string } | null,
}))

vi.mock('../lib/paiementsAssuranceMaladie', async (original) => {
  const o = await original<typeof import('../lib/paiementsAssuranceMaladie')>()
  return {
    ...o,
    get PAIEMENTS_ASSURANCE_MALADIE_PREVUS() { return faux.drapeau },
    lireLesPaiements: (...args: Parameters<typeof o.lireLesPaiements>) => { faux.lecturesDuFichier++; return o.lireLesPaiements(...args) },
  }
})
vi.mock('../lib/remplacementDesJourneesAssuranceMaladie', async (original) => ({
  ...await original<typeof import('../lib/remplacementDesJourneesAssuranceMaladie')>(),
  get REMPLACEMENT_DES_JOURNEES_PREVU() { return faux.remplacement },
}))
vi.mock('../lib/paiementsAssuranceMaladieLecture', () => ({
  lireLesPaiementsAssuranceMaladie: () => { faux.lectures++; return faux.lecture ? Promise.resolve(faux.lecture) : new Promise(() => {}) },
}))
vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: (nom: string, args: Record<string, unknown>) => {
      faux.appels.push({ nom, args })
      const erreur = faux.erreur
      return new Promise((r) => { faux.retenir.push(() => r(erreur ? { data: null, error: erreur } : { data: {}, error: null })) })
    },
  },
}))

beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-17T10:00:00Z')) })
afterAll(() => { vi.useRealTimers() })
afterEach(() => { faux.drapeau = true; faux.remplacement = false; faux.lecture = null; faux.lectures = 0; faux.lecturesDuFichier = 0; faux.appels = []; faux.retenir = []; faux.erreur = null })

const lue = <T,>(lignes: T[], complete = true) => ({ lignes, complete, motif: complete ? null : 'lecture interrompue' })
const lus = (paiements: PaiementAssuranceMaladie[] = [], complete = true): PaiementsLus =>
  ({ dossierId: 'd1', etat: 'lus', imports: lue([]), paiements: lue(paiements, complete), associations: null, remplacements: null })

// Ce qui ne doit jamais paraître à l'écran : les valeurs du fichier qui ne sont pas des agrégats.
const SECRETS = ['F-778801', 'DUPONT-ESSAI', 'Jeannine', 'MARTIN-FICTIF', 'LEFAUX', '2 99 99 99', '26,50', '19,00']
const EXPORT = [
  'N° facture;Nom du patient;NIR;Journée comptable;Caisse;Montant AMO;Statut AMO',
  'F-778801;DUPONT-ESSAI Jeannine;2 99 99 99 999 999 01;02/11/2026;691;26,50;Payée',
  'F-778802;MARTIN-FICTIF Paul;1 99 99 99 999 999 02;02/11/2026;691;19,00;Payée',
  'F-778803;LEFAUX Zoé;2 99 99 99 999 999 03;03/11/2026;691;12,00;Rejetée',
  '',
].join('\n')

function fichier(texte: string): File {
  const octets = new TextEncoder().encode(texte)
  const f = new File([octets as Uint8Array<ArrayBuffer>], 'paiements.csv', { type: 'text/csv' })
  Object.defineProperty(f, 'arrayBuffer', { value: async () => octets.buffer.slice(0) })
  return f
}

const fenetre = () => screen.getByRole('dialog')
const lisible = (t: string | null) => (t ?? '').replace(/[  ]/g, ' ')

async function ouvrirEtDeposer(texte = EXPORT) {
  fireEvent.click(await screen.findByRole('button', { name: 'Importer un fichier de paiements' }))
  const entree = within(fenetre()).getByLabelText(/^Fichier CSV/) as HTMLInputElement
  Object.defineProperty(entree, 'files', { value: [fichier(texte)], configurable: true })
  await act(async () => { fireEvent.change(entree) })
}

function regler() {
  const f = within(fenetre())
  fireEvent.click(f.getByLabelText('Part obligatoire'))
  fireEvent.change(f.getByLabelText('Journée comptable'), { target: { value: '3' } })
  fireEvent.change(f.getByLabelText('Montant payé'), { target: { value: '5' } })
  fireEvent.change(f.getByLabelText('Statut (au choix)'), { target: { value: '6' } })
  fireEvent.change(f.getByLabelText('Numéro de la caisse (au choix)'), { target: { value: '4' } })
}

describe('les paiements de l’assurance maladie, à l’écran', () => {
  it('drapeau baissé : rien n’est monté, rien n’est lu', () => {
    faux.drapeau = false
    const { container } = render(<PaiementsAssuranceMaladie anneesValidees={null} espace="client" dossierId="d1" codeNaf="86.90D" />)
    expect(container.innerHTML).toBe('')
    expect(faux.lectures).toBe(0)
  })

  it('hors d’un code NAF de santé, absent, illisible ou pas lu, sans import (NOE4-Q1 (C)) : rien n’est monté, dans les deux espaces', async () => {
    // Les imports se lisent (NOE4Q1-Q2 (A) : un import l'emporterait) ; aucun, ou pas encore revenus, rien ne se monte.
    for (const lecture of [lus([], true), null]) {
      faux.lecture = lecture
      for (const espace of ['client', 'cabinet'] as const) {
        for (const codeNaf of ['69.20Z', '87.10A', null, undefined, 'Infirmier']) {
          const { container, unmount } = render(<PaiementsAssuranceMaladie anneesValidees={null} espace={espace} dossierId="d1" codeNaf={codeNaf} />)
          await act(async () => {})
          expect(container.innerHTML, `${espace} ${String(codeNaf)}`).toBe('')
          unmount()
        }
      }
    }
  })

  it('dès qu’un import est lu (NOE4Q1-Q2 (A)) : la section reste offerte, gestes compris, quel que soit le code NAF', async () => {
    const IMPORT_LU: ImportAssuranceMaladie = {
      id: 'i1', dossier_id: 'd1', periode_du: '2026-03-03', periode_au: '2026-03-03', nombre_de_rejets: 0,
      montant_rejete_centimes: 0, importe_par: 'u', importe_le: '2026-03-06T09:00:00Z',
    }
    const avecUnImport: PaiementsLus = { dossierId: 'd1', etat: 'lus', imports: lue([IMPORT_LU]), paiements: lue([]), associations: null, remplacements: null }
    faux.lecture = avecUnImport
    const vue = render(<PaiementsAssuranceMaladie anneesValidees={null} espace="cabinet" dossierId="d1" codeNaf="69.20Z" />)
    expect(await screen.findByRole('button', { name: 'Importer un fichier de paiements' })).toBeTruthy()
    vue.unmount()
    // Une lecture partielle qui ne rend aucune ligne ne prouve rien : le code décide seul.
    const enPartie: PaiementsLus = { dossierId: 'd1', etat: 'lus', imports: lue([], false), paiements: lue([]), associations: null, remplacements: null }
    faux.lecture = enPartie
    const { container } = render(<PaiementsAssuranceMaladie anneesValidees={null} espace="client" dossierId="d1" codeNaf={null} />)
    await act(async () => {})
    expect(container.innerHTML).toBe('')
  })

  it('rien avant le retour ; une lecture partielle n’offre aucun geste', async () => {
    const premier = render(<PaiementsAssuranceMaladie anneesValidees={null} espace="client" dossierId="d1" codeNaf="86.90D" />)
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    premier.unmount()
    faux.lecture = lus([], false)
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="client" dossierId="d1" codeNaf="86.90D" />)
    expect(await screen.findByText(/Tes paiements importés/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('le fichier ne montre que ses en-têtes et leurs genres ; rien n’est choisi d’avance ; l’aperçu n’a que des agrégats', async () => {
    faux.lecture = lus()
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="cabinet" dossierId="d1" codeNaf="86.90D" />)
    await ouvrirEtDeposer()
    // Le champ se vide à chaque choix : le nom du fichier lu se dit dessous, jamais « aucun fichier » à côté de l'aperçu (banc, 360 px,
    // 18/12/2026).
    expect((within(fenetre()).getByLabelText(/^Fichier CSV/) as HTMLInputElement).value).toBe('')
    expect(within(fenetre()).getByText('Fichier choisi : paiements.csv')).toBeTruthy()
    const colonnes = within(fenetre()).getByRole('table', { name: 'Colonnes du fichier' })
    const ligneDuNom = within(colonnes).getByText('Nom du patient').closest('tr') as HTMLElement
    expect(within(ligneDuNom).getByText('texte')).toBeTruthy()
    expect(within(fenetre()).getByText(/L’aperçu attend : Cocher la part obligatoire/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Importer' }) as HTMLButtonElement).disabled).toBe(true)
    regler()
    const apercu = within(fenetre()).getByRole('table', { name: 'Aperçu des paiements' })
    expect(within(apercu).getAllByRole('row')).toHaveLength(2)
    expect(lisible(apercu.textContent)).toContain('45,50 €')
    expect(lisible(fenetre().textContent)).toContain('1 rejet, 12,00 €')
    for (const s of SECRETS) expect(document.body.textContent).not.toContain(s)
  })

  it('un fichier SANS en-tête : sa première ligne de données ne s’affiche jamais, les colonnes se nomment par leur rang, la case décochée', async () => {
    faux.lecture = lus()
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="client" dossierId="d1" codeNaf="86.90D" />)
    await ouvrirEtDeposer(EXPORT.split('\n').slice(1).join('\n'))
    const f = within(fenetre())
    const caseEnTete = f.getByLabelText('La première ligne est un en-tête (les noms des colonnes)') as HTMLInputElement
    expect(caseEnTete.checked).toBe(false)
    expect(f.getByText(PREMIERE_LIGNE_SANS_EN_TETE)).toBeTruthy()
    const colonnes = f.getByRole('table', { name: 'Colonnes du fichier' })
    expect([...colonnes.querySelectorAll('tbody tr td:first-child')].map((c) => c.textContent))
      .toEqual(['Colonne 1', 'Colonne 2', 'Colonne 3', 'Colonne 4', 'Colonne 5', 'Colonne 6', 'Colonne 7'])
    expect(lisible(fenetre().textContent)).toContain('3 lignes.')
    for (const s of SECRETS) expect(document.body.textContent).not.toContain(s)
    // Cochée quand même : la ligne est ôtée des données, et ses cellules ne deviennent toujours pas des noms.
    fireEvent.click(caseEnTete)
    expect(lisible(fenetre().textContent)).toContain('2 lignes, l’en-tête ôté.')
    expect(f.getAllByText('Colonne 1').length).toBeGreaterThan(0)
    for (const s of SECRETS) expect(document.body.textContent).not.toContain(s)
  })

  it('la lecture du fichier ne se refait qu’à une clé qui change : un clic sur « Importer » ne relit rien, un réglage changé relit', async () => {
    faux.lecture = lus()
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="cabinet" dossierId="d1" codeNaf="86.90D" />)
    await ouvrirEtDeposer()
    expect((within(fenetre()).getByLabelText('La première ligne est un en-tête (les noms des colonnes)') as HTMLInputElement).checked).toBe(true)
    expect(within(fenetre()).queryByText(PREMIERE_LIGNE_SANS_EN_TETE)).toBeNull()
    regler()
    const apres = faux.lecturesDuFichier
    expect(apres).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Importer 1 paiement' }))
    expect(screen.getByRole('button', { name: 'Confirmer l’import' })).toBeTruthy()
    expect(faux.lecturesDuFichier).toBe(apres)
    fireEvent.change(within(fenetre()).getByLabelText('Statut (au choix)'), { target: { value: '' } })
    expect(faux.lecturesDuFichier).toBe(apres + 1)
  })

  it('le refus de la base se dit avant le clic : un paiement déjà en base avec d’autres chiffres, puis rien de neuf', async () => {
    const enBase = (montant: number): PaiementAssuranceMaladie => ({
      id: 'p1', dossier_id: 'd1', import_id: 'i1', date_journee_comptable: '2026-11-02', regime: null, caisse: 691, organisme_complementaire: null,
      part: 'obligatoire', montant_centimes: montant, regularisations_centimes: 0, nombre_de_factures: 2,
    })
    faux.lecture = lus([enBase(9999)])
    const premier = render(<PaiementsAssuranceMaladie anneesValidees={null} espace="client" dossierId="d1" codeNaf="86.90D" />)
    await ouvrirEtDeposer()
    regler()
    expect(within(fenetre()).getByText(refusDuConflit('2026-11-02'))).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Importer' }) as HTMLButtonElement).disabled).toBe(true)
    premier.unmount()
    faux.lecture = lus([enBase(4550)])
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="client" dossierId="d1" codeNaf="86.90D" />)
    await ouvrirEtDeposer()
    regler()
    expect(within(fenetre()).getByText(REFUS_DE_LA_FONCTION.rienDeNeuf)).toBeTruthy()
    expect(faux.appels).toEqual([])
  })

  it('la confirmation nomme ce qui part ; un envoi pour deux clics, tel qu’il part ; puis la phrase de NOE3-Q1 et la relecture', async () => {
    faux.lecture = lus()
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="client" dossierId="d1" codeNaf="86.90D" />)
    await ouvrirEtDeposer()
    regler()
    fireEvent.click(screen.getByRole('button', { name: 'Importer 1 paiement' }))
    expect(lisible(within(fenetre()).getByRole('status').textContent))
      .toMatch(/^1 paiement de l’assurance maladie part dans ton espace, journée comptable du 02\/11\/2026, pour 45,50 € au total ; rejets du fichier : 1 rejet, 12,00 €\. Rien d’autre ne part/)
    const confirmer = screen.getByRole('button', { name: 'Confirmer l’import' })
    act(() => { fireEvent.click(confirmer); fireEvent.click(confirmer) })
    expect(faux.appels).toEqual([{
      nom: 'importer_paiements_assurance_maladie',
      args: {
        p_dossier_id: 'd1',
        p_import: {
          version: 1,
          paiements: [{ date_journee_comptable: '2026-11-02', regime: null, caisse: 691, organisme_complementaire: null, part: 'obligatoire', montant_centimes: 4550, regularisations_centimes: 0, nombre_de_factures: 2 }],
          rejets: { nombre: 1, montant_centimes: 1200 },
        },
      },
    }])
    const avant = faux.lectures
    await act(async () => { faux.retenir.forEach((r) => r()) })
    // Texte discret, comme ses voisins (le banc de la démonstration le lisait en corps normal).
    expect((await screen.findByText(phraseApresLImport('client'))).className).toBe('muted')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(faux.lectures).toBe(avant + 1)
  })

  // Relecture adverse de « Ma banque » (12/12/2026) : une connexion coupée pendant l'import disait « TypeError: Load failed » —
  // de l'anglais, au téléphone ; et la base a pu écrire sans que la réponse revienne. La phrase le dit, dans les deux registres.
  it('une connexion coupée pendant l’import : ni l’anglais du navigateur, l’import peut-être fait, dans les deux espaces', async () => {
    for (const espace of ['client', 'cabinet'] as const) {
      faux.lecture = lus()
      faux.erreur = { message: 'TypeError: Load failed', details: 'TypeError: Load failed', hint: '', code: '' }
      const { unmount } = render(<PaiementsAssuranceMaladie anneesValidees={null} espace={espace} dossierId="d1" codeNaf="86.90D" />)
      await ouvrirEtDeposer()
      regler()
      fireEvent.click(screen.getByRole('button', { name: 'Importer 1 paiement' }))
      fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’import' }))
      await act(async () => { faux.retenir.splice(0).forEach((r) => r()) })
      const dit = document.body.textContent ?? ''
      expect(dit).not.toMatch(/Load failed/)
      expect(dit).toContain(espace === 'client'
        ? 'La connexion à internet s’est coupée avant la réponse : ton import est peut-être fait. Regarde tes imports une fois le réseau revenu, avant de le refaire.'
        : 'La connexion à internet s’est coupée avant la réponse : l’import est peut-être fait. Relisez les imports une fois le réseau revenu, avant de le refaire.')
      unmount()
    }
  })

  // erreurs-coupures#2 (01/01/2027) : un relais qui répond à la place du service n'est pas une connexion coupée.
  it('un relais qui répond à la place du service pendant l’import : le service le dit, jamais la connexion', async () => {
    for (const espace of ['client', 'cabinet'] as const) {
      faux.lecture = lus()
      faux.erreur = { message: '<html><head><title>502 Bad Gateway</title></head></html>', details: '', hint: '', code: '' }
      const { unmount } = render(<PaiementsAssuranceMaladie anneesValidees={null} espace={espace} dossierId="d1" codeNaf="86.90D" />)
      await ouvrirEtDeposer()
      regler()
      fireEvent.click(screen.getByRole('button', { name: 'Importer 1 paiement' }))
      fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’import' }))
      await act(async () => { faux.retenir.splice(0).forEach((r) => r()) })
      const dit = document.body.textContent ?? ''
      expect(dit).not.toMatch(/Bad Gateway|connexion à internet|réseau revenu/)
      expect(dit).toContain(espace === 'client'
        ? 'Le service n’a pas rendu sa réponse (un relais en amont a répondu à sa place) : ton import est peut-être fait. Regarde tes imports avant de le refaire.'
        : 'Le service n’a pas rendu sa réponse (un relais en amont a répondu à sa place) : l’import est peut-être fait. Relisez les imports avant de le refaire.')
      unmount()
    }
  })

  // Relecture adverse du 12/12/2026 : la coupure disait « l'import est peut-être fait… » mais la liste n'était pas relue, et la
  // fenêtre restait sur son aperçu d'avant, « Confirmer l'import » toujours offert alors que la base avait pris l'import.
  it('une connexion coupée pendant l’import : la liste est relue, et l’import que la base a pris n’est plus réoffert', async () => {
    faux.lecture = lus()
    faux.erreur = { message: 'TypeError: Load failed', code: '' }
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="cabinet" dossierId="d1" codeNaf="86.90D" />)
    await ouvrirEtDeposer()
    regler()
    fireEvent.click(screen.getByRole('button', { name: 'Importer 1 paiement' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’import' }))
    const avant = faux.lectures
    // La base a pris l'import : la relecture qui suit la coupure le trouve.
    faux.lecture = {
      dossierId: 'd1', etat: 'lus', imports: lue([IMPORT]), associations: null, remplacements: null,
      paiements: lue([{ ...PAYE, montant_centimes: 4550 }]),
    }
    await act(async () => { faux.retenir.splice(0).forEach((r) => r()) })
    expect(faux.lectures).toBe(avant + 1)
    expect(within(fenetre()).getByText(/l’import est peut-être fait/)).toBeTruthy()
    expect(within(fenetre()).getByText(REFUS_DE_LA_FONCTION.rienDeNeuf)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Confirmer l’import' })).toBeNull()
    expect(faux.appels).toHaveLength(1)
  })

  it('une connexion coupée pendant un retrait : la liste est relue, l’import retiré par la base ne se réoffre pas au retrait', async () => {
    for (const espace of ['cabinet', 'client'] as const) {
      faux.lecture = avecAssociations([])
      faux.erreur = { message: 'TypeError: Failed to fetch', code: '' }
      const vue = render(<PaiementsAssuranceMaladie anneesValidees={null} espace={espace} dossierId="d1" codeNaf="86.90D" />)
      fireEvent.click(await screen.findByRole('button', { name: 'Retirer' }))
      fireEvent.click(screen.getByRole('button', { name: 'Retirer cet import' }))
      const avant = faux.lectures
      faux.lecture = { dossierId: 'd1', etat: 'lus', imports: lue([]), paiements: lue([]), associations: lue([]), remplacements: null }
      await act(async () => { faux.retenir.splice(0).forEach((r) => r()) })
      expect(faux.lectures, espace).toBe(avant + 1)
      expect(document.body.textContent, espace).toContain(espace === 'client'
        ? 'ton retrait est peut-être fait'
        : 'le retrait est peut-être fait')
      expect(document.body.textContent).not.toMatch(/Failed to fetch/)
      expect(screen.queryByRole('button', { name: 'Retirer cet import' }), espace).toBeNull()
      vue.unmount()
    }
  })

  // NOE5b : un import dont un paiement est associé à un crédit du relevé ne s'offre pas au retrait, et dit pourquoi, dans les
  // deux espaces ; des associations lues en partie, aucun geste.
  const IMPORT = { id: 'i1', dossier_id: 'd1', periode_du: '2026-11-02', periode_au: '2026-11-03', nombre_de_rejets: 0,
    montant_rejete_centimes: 0, importe_par: 'u1', importe_le: '2026-11-04T09:00:00Z' }
  const PAYE: PaiementAssuranceMaladie = { id: 'p1', dossier_id: 'd1', import_id: 'i1', date_journee_comptable: '2026-11-02', regime: null,
    caisse: 691, organisme_complementaire: null, part: 'obligatoire', montant_centimes: 4550, regularisations_centimes: 0, nombre_de_factures: 2 }
  const ASSOCIEE = { id: 'a1', dossier_id: 'd1', paiement_id: 'p1', ligne_bancaire_id: 'm1', associe_par: 'u1', associe_le: '2026-11-05T09:00:00Z' }
  const avecAssociations = (lignes: typeof ASSOCIEE[], complete = true): PaiementsLus =>
    ({ dossierId: 'd1', etat: 'lus', imports: lue([IMPORT]), paiements: lue([PAYE]), associations: lue(lignes, complete), remplacements: null })

  // noemie-ecran#1 (relecture adverse du 26/12/2026) : un dossier que ses seuls imports rendent éligible (un code hors de la
  // santé) ; la relecture qui suit une coupure échoue, ne prouve plus d'import — la section disparaissait, et avec elle le
  // « peut-être fait ». Une fois un import prouvé, seule une lecture ENTIÈRE qui n'en rend aucun retire la section.
  it('un code hors de la santé, un retrait coupé puis une relecture refusée : la section reste, le « peut-être fait » dit', async () => {
    for (const espace of ['cabinet', 'client'] as const) {
      faux.lecture = avecAssociations([])
      faux.erreur = { message: 'TypeError: Failed to fetch', code: '' }
      const vue = render(<PaiementsAssuranceMaladie anneesValidees={null} espace={espace} dossierId="d1" codeNaf="62.01Z" />)
      fireEvent.click(await screen.findByRole('button', { name: 'Retirer' }))
      fireEvent.click(screen.getByRole('button', { name: 'Retirer cet import' }))
      faux.lecture = { dossierId: 'd1', etat: 'echec', motif: 'la connexion à internet s’est coupée pendant la lecture : il suffit de relire, ou de recharger la page' }
      await act(async () => { faux.retenir.splice(0).forEach((r) => r()) })
      expect(document.body.textContent, espace).toContain(espace === 'client' ? 'ton retrait est peut-être fait' : 'le retrait est peut-être fait')
      vue.unmount()
    }
  })

  it('un code hors de la santé : une lecture entière qui ne rend plus aucun import retire la section', async () => {
    faux.lecture = avecAssociations([])
    faux.erreur = null
    const { container } = render(<PaiementsAssuranceMaladie anneesValidees={null} espace="cabinet" dossierId="d1" codeNaf="62.01Z" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Retirer cet import' }))
    faux.lecture = { dossierId: 'd1', etat: 'lus', imports: lue([]), paiements: lue([]), associations: lue([]), remplacements: null }
    await act(async () => { faux.retenir.splice(0).forEach((r) => r()) })
    expect(container.innerHTML).toBe('')
  })

  it('un code hors de la santé, la lecture partagée : un import prouvé, puis aucun lu en entier, puis une lecture refusée — rien ne revient', () => {
    const vue = (lu: PaiementsLus) => <PaiementsAssuranceMaladie anneesValidees={null} espace="cabinet" dossierId="d1" codeNaf="62.01Z" partagee={{ lu, relire: async () => {} }} />
    const echec: PaiementsLus = { dossierId: 'd1', etat: 'echec', motif: 'refus de la base' }
    const { container, rerender } = render(vue(avecAssociations([])))
    expect(container.innerHTML).not.toBe('')
    rerender(vue(echec))
    expect(container.innerHTML).not.toBe('')
    rerender(vue({ dossierId: 'd1', etat: 'lus', imports: lue([]), paiements: lue([]), associations: lue([]), remplacements: null }))
    expect(container.innerHTML).toBe('')
    rerender(vue(echec))
    expect(container.innerHTML).toBe('')
  })

  it('un import associé : « Retirer » n’est pas offert, et la raison se dit avant le clic, dans les deux espaces', async () => {
    for (const espace of ['cabinet', 'client'] as const) {
      faux.lecture = avecAssociations([ASSOCIEE])
      const vue = render(<PaiementsAssuranceMaladie anneesValidees={null} espace={espace} dossierId="d1" codeNaf="86.90D" />)
      // La cellule courte, la raison dite une fois sous le tableau.
      expect(await screen.findByText(`Associé au relevé. ${refusDuRetraitDImportDit(espace)}`)).toBeTruthy()
      expect(screen.getByText('Associé au relevé').getAttribute('title')).toBe(refusDuRetraitDImportDit(espace))
      expect(screen.queryByRole('button', { name: 'Retirer' })).toBeNull()
      vue.unmount()
    }
    faux.lecture = avecAssociations([])
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="cabinet" dossierId="d1" codeNaf="86.90D" />)
    expect(await screen.findByRole('button', { name: 'Retirer' })).toBeTruthy()
    expect(screen.queryByText(/^Associé au relevé/)).toBeNull()
  })

  // scen-noemie-annee#2 (relecture du 01/01/2027) : un import dont un paiement tombe dans un exercice validé s'offrait au retrait
  // et se confirmait (« le même fichier pourra s'importer de nouveau »), puis la base le refusait. Le cabinet, qui lit les
  // exercices validés, le dit avant le clic ; le client, qui ne les lit pas, reste sur la règle d'hier (la base tranche).
  it('côté cabinet, un import d’un exercice validé n’offre pas « Retirer » et dit pourquoi ; le client garde le geste', async () => {
    faux.lecture = avecAssociations([])
    const vue = render(<PaiementsAssuranceMaladie anneesValidees={[2026]} espace="cabinet" dossierId="d1" codeNaf="86.90D" />)
    expect(await screen.findByText(`Exercice validé. ${REFUS_DE_LA_FONCTION.retraitExerciceValide}`)).toBeTruthy()
    expect(screen.getByText('Exercice validé').getAttribute('title')).toBe(REFUS_DE_LA_FONCTION.retraitExerciceValide)
    expect(screen.queryByRole('button', { name: 'Retirer' })).toBeNull()
    vue.unmount()
    // Une autre année validée : rien ne change.
    const autre = render(<PaiementsAssuranceMaladie anneesValidees={[2025]} espace="cabinet" dossierId="d1" codeNaf="86.90D" />)
    expect(await screen.findByRole('button', { name: 'Retirer' })).toBeTruthy()
    expect(screen.queryByText(/^Exercice validé/)).toBeNull()
    autre.unmount()
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="client" dossierId="d1" codeNaf="86.90D" />)
    expect(await screen.findByRole('button', { name: 'Retirer' })).toBeTruthy()
  })

  // Le banc de la démonstration du 03/12/2026 : la cellule « Rejets du fichier » portait une phrase à chaque ligne. Elle est
  // courte, et l'explication se dit une fois sous le tableau, seulement si une ligne l'abrège.
  it('des rejets que le fichier ne dit pas : une cellule courte par ligne, l’explication une seule fois', async () => {
    const SANS_REJETS = { ...IMPORT, nombre_de_rejets: null, montant_rejete_centimes: null }
    faux.lecture = { dossierId: 'd1', etat: 'lus', imports: lue([SANS_REJETS, { ...SANS_REJETS, id: 'i2' }]), paiements: lue([PAYE]),
      associations: lue([]), remplacements: null }
    const vue = render(<PaiementsAssuranceMaladie anneesValidees={null} espace="cabinet" dossierId="d1" codeNaf="86.90D" />)
    const cellules = await screen.findAllByText(REJETS_NON_DITS_COURT)
    expect(cellules).toHaveLength(2)
    expect(cellules[0].getAttribute('title')).toBe(EXPLICATION_DES_REJETS_NON_DITS)
    expect(screen.getAllByText(EXPLICATION_DES_REJETS_NON_DITS)).toHaveLength(1)
    expect(screen.queryByText(/pas dits par le fichier/)).toBeNull()
    vue.unmount()
    faux.lecture = avecAssociations([])
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="cabinet" dossierId="d1" codeNaf="86.90D" />)
    expect(await screen.findByText('aucun rejet')).toBeTruthy()
    expect(screen.queryByText(EXPLICATION_DES_REJETS_NON_DITS)).toBeNull()
  })

  it('des associations lues en partie : le bandeau, et aucun geste', async () => {
    faux.lecture = avecAssociations([ASSOCIEE], false)
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="cabinet" dossierId="d1" codeNaf="86.90D" />)
    expect(await screen.findByText(/Les associations des paiements au relevé n.ont pas pu être/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('une lecture partagée : la section ne lit pas elle-même, et montre ce qu’on lui confie sous ses imports', async () => {
    const lecture = { lu: avecAssociations([]), relire: () => Promise.resolve() }
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="cabinet" dossierId="d1" codeNaf="86.90D" partagee={lecture}><p>le rapprochement</p></PaiementsAssuranceMaladie>)
    expect(screen.getByText('le rapprochement')).toBeTruthy()
    expect(faux.lectures).toBe(0)
  })
})

// NOE4R-Q2 : le remplacement d'une journée, sous son drapeau levé (son état d'après la migration). Baissé, le conflit refuse
// l'import (le test « le refus de la base se dit avant le clic », plus haut, joue cet état).
describe('le remplacement d’une journée, à l’écran (NOE4R-Q2)', () => {
  const EN_BASE: PaiementAssuranceMaladie = { id: 'p1', dossier_id: 'd1', import_id: 'i1', date_journee_comptable: '2026-11-02', regime: null,
    caisse: 691, organisme_complementaire: null, part: 'obligatoire', montant_centimes: 9999, regularisations_centimes: 0, nombre_de_factures: 2 }
  const IMPORT_EN_BASE: ImportAssuranceMaladie = { id: 'i1', dossier_id: 'd1', periode_du: '2026-11-02', periode_au: '2026-11-02',
    nombre_de_rejets: 0, montant_rejete_centimes: 0, importe_par: 'u1', importe_le: '2026-11-04T09:00:00Z' }
  const avecLaBase = (associes: string[] = [], remplacements: RemplacementAssuranceMaladie[] = [], completes = true, montant = 9999): PaiementsLus => ({
    dossierId: 'd1', etat: 'lus', imports: lue([IMPORT_EN_BASE]), paiements: lue([{ ...EN_BASE, montant_centimes: montant }]),
    associations: lue(associes.map((p, i) => ({ id: `a${i}`, dossier_id: 'd1', paiement_id: p, ligne_bancaire_id: `m${i}`, associe_par: 'u1', associe_le: '2026-11-05T09:00:00Z' }))),
    remplacements: lue(remplacements, completes),
  })

  it('drapeau levé : la journée à remplacer est nommée avec ses deux totaux ; la confirmation la nomme ; un seul envoi, la version lue', async () => {
    faux.remplacement = true
    faux.lecture = avecLaBase()
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="client" dossierId="d1" codeNaf="86.90D" />)
    await ouvrirEtDeposer()
    regler()
    const journees = within(fenetre()).getByRole('list', { name: 'Journées à remplacer' })
    expect(lisible(journees.textContent)).toBe('Journée comptable du 02/11/2026 : 99,99 € à ce jour, 45,50 € après le remplacement — 1 paiement remplacé.')
    expect(within(fenetre()).queryByText(refusDuConflit('2026-11-02'))).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Remplacer la journée et importer' }))
    const confirmation = lisible(within(fenetre()).getByRole('status').textContent)
    // Au client, la base ne se nomme pas (relecture du 04/12/2026) : ses mots, sans « en base ».
    expect(confirmation).toMatch(/^Remplacer une journée comptable — le 02\/11\/2026, 99,99 € à ce jour, 45,50 € après\. 1 paiement déjà importé quitte/)
    expect(confirmation).not.toMatch(/en base/)
    expect(motsDuCabinet(confirmation)).toEqual([])
    expect(confirmation).toContain('il faudrait réimporter ton ancien fichier. 1 paiement de l’assurance maladie part dans ton espace')
    const confirmer = screen.getByRole('button', { name: 'Confirmer le remplacement' })
    act(() => { fireEvent.click(confirmer); fireEvent.click(confirmer) })
    expect(faux.appels).toEqual([{
      nom: 'remplacer_journees_assurance_maladie',
      args: {
        p_dossier_id: 'd1',
        p_import: {
          version: 1,
          paiements: [{ date_journee_comptable: '2026-11-02', regime: null, caisse: 691, organisme_complementaire: null, part: 'obligatoire', montant_centimes: 4550, regularisations_centimes: 0, nombre_de_factures: 2 }],
          rejets: { nombre: 1, montant_centimes: 1200 },
        },
        p_paiements_lus: ['p1'],
      },
    }])
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect(await screen.findByText(phraseApresLImport('client'))).toBeTruthy()
  })

  it('au cabinet, la journée et la confirmation gardent leurs mots : « en base »', async () => {
    faux.remplacement = true
    faux.lecture = avecLaBase()
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="cabinet" dossierId="d1" codeNaf="86.90D" />)
    await ouvrirEtDeposer()
    regler()
    const journees = within(fenetre()).getByRole('list', { name: 'Journées à remplacer' })
    expect(lisible(journees.textContent)).toBe('Journée comptable du 02/11/2026 : 99,99 € en base, 45,50 € après le remplacement — 1 paiement remplacé.')
    fireEvent.click(screen.getByRole('button', { name: 'Remplacer la journée et importer' }))
    expect(lisible(within(fenetre()).getByRole('status').textContent))
      .toMatch(/^Remplacer une journée comptable — le 02\/11\/2026, 99,99 € en base, 45,50 € après\. 1 paiement en base quitte/)
  })

  it('un refus de la base au clic (la version a changé) : il se dit, la section relit, et la confirmation donnée sur l’ancien aperçu tombe', async () => {
    faux.remplacement = true
    faux.lecture = avecLaBase()
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="cabinet" dossierId="d1" codeNaf="86.90D" />)
    await ouvrirEtDeposer()
    regler()
    fireEvent.click(screen.getByRole('button', { name: 'Remplacer la journée et importer' }))
    faux.erreur = { message: REFUS_DU_REMPLACEMENT.change, code: '22023' }
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Confirmer le remplacement' })) })
    // Entre la lecture et le clic, un autre geste a changé la journée : la base en porte désormais un autre montant.
    faux.lecture = avecLaBase([], [], true, 8888)
    const avant = faux.lectures
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect(await within(fenetre()).findByText(REFUS_DU_REMPLACEMENT.change)).toBeTruthy()
    expect(faux.lectures).toBe(avant + 1)
    expect(lisible(within(fenetre()).getByRole('list', { name: 'Journées à remplacer' }).textContent)).toContain('88,88 € en base')
    expect(within(fenetre()).queryByRole('status')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Confirmer le remplacement' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Remplacer la journée et importer' })).toBeTruthy()
  })

  it('une journée associée à un crédit du relevé : le refus se dit avant le clic, dans les deux espaces, et rien ne part', async () => {
    faux.remplacement = true
    for (const espace of ['client', 'cabinet'] as const) {
      faux.lecture = avecLaBase(['p1'])
      const vue = render(<PaiementsAssuranceMaladie anneesValidees={null} espace={espace} dossierId="d1" codeNaf="86.90D" />)
      await ouvrirEtDeposer()
      regler()
      expect(within(fenetre()).getByText(refusDeLaJourneeAssocieeDit('2026-11-02', espace))).toBeTruthy()
      expect((screen.getByRole('button', { name: 'Importer' }) as HTMLButtonElement).disabled).toBe(true)
      vue.unmount()
    }
    expect(faux.appels).toEqual([])
  })

  it('la trace : les journées remplacées dans la liste ; le retrait de l’import qui a remplacé dit qu’ils ne reviennent pas ; lue en partie, aucun geste', async () => {
    faux.remplacement = true
    const trace: RemplacementAssuranceMaladie = { id: 't1', dossier_id: 'd1', import_id: 'i1', ancien_import_id: 'i0',
      date_journee_comptable: '2026-11-02', regime: null, caisse: 691, organisme_complementaire: null, part: 'obligatoire',
      ancien_montant_centimes: 8000, ancien_regularisations_centimes: 0, ancien_nombre_de_factures: 1, nouveau_montant_centimes: 9999,
      nouveau_regularisations_centimes: 0, nouveau_nombre_de_factures: 2, remplace_par: 'u1', remplace_le: '2026-11-04T09:00:00Z' }
    faux.lecture = avecLaBase([], [trace])
    const vue = render(<PaiementsAssuranceMaladie anneesValidees={null} espace="cabinet" dossierId="d1" codeNaf="86.90D" />)
    const tableau = await screen.findByRole('table', { name: 'Journées remplacées' })
    expect(lisible(within(tableau).getAllByRole('row')[1].textContent)).toBe('02/11/202604/11/2026180,00 €99,99 €')
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }))
    expect(screen.getByText(/Il avait remplacé 1 paiement d’un import antérieur : il ne reviendra pas/)).toBeTruthy()
    vue.unmount()
    faux.lecture = avecLaBase([], [trace], false)
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="cabinet" dossierId="d1" codeNaf="86.90D" />)
    expect(await screen.findByText(/Les journées remplacées n.ont pas pu être/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})

// RELECTURE ADVERSE DU CÂBLAGE (12/12/2026) : ce que la fenêtre dit d'un fichier qu'elle ne peut pas lire, d'un fichier vide,
// d'une réponse perdue pendant un remplacement, et d'un refus d'avant quand un autre fichier est choisi.
describe('la fenêtre d’import, relue (12/12/2026)', () => {
  const EN_BASE: PaiementAssuranceMaladie = { id: 'p1', dossier_id: 'd1', import_id: 'i1', date_journee_comptable: '2026-11-02', regime: null,
    caisse: 691, organisme_complementaire: null, part: 'obligatoire', montant_centimes: 9999, regularisations_centimes: 0, nombre_de_factures: 2 }
  const IMPORT_EN_BASE: ImportAssuranceMaladie = { id: 'i1', dossier_id: 'd1', periode_du: '2026-11-02', periode_au: '2026-11-02',
    nombre_de_rejets: 0, montant_rejete_centimes: 0, importe_par: 'u1', importe_le: '2026-11-04T09:00:00Z' }
  const avecLaBase = (): PaiementsLus => ({
    dossierId: 'd1', etat: 'lus', imports: lue([IMPORT_EN_BASE]), paiements: lue([EN_BASE]), associations: lue([]), remplacements: lue([]),
  })

  async function deposer(f: File) {
    const entree = within(fenetre()).getByLabelText(/^Fichier CSV/) as HTMLInputElement
    Object.defineProperty(entree, 'files', { value: [f], configurable: true })
    await act(async () => { fireEvent.change(entree) })
  }

  it('un fichier que l’appareil ne lit pas (iCloud, retiré depuis son choix) : une phrase française, jamais le message du navigateur, dans les deux registres', async () => {
    for (const espace of ['client', 'cabinet'] as const) {
      faux.lecture = lus()
      const vue = render(<PaiementsAssuranceMaladie anneesValidees={null} espace={espace} dossierId="d1" codeNaf="86.90D" />)
      fireEvent.click(await screen.findByRole('button', { name: 'Importer un fichier de paiements' }))
      const illisible = new File(['x'], 'paiements.csv', { type: 'text/csv' })
      Object.defineProperty(illisible, 'arrayBuffer', {
        value: async () => { throw new DOMException('The requested file could not be read, typically due to permission problems that have occurred after a reference to a file was acquired.', 'NotReadableError') },
      })
      await deposer(illisible)
      const alerte = within(fenetre()).getByRole('alert').textContent ?? ''
      expect(alerte).not.toMatch(/requested|permission|could not/)
      expect(alerte).toBe(espace === 'client'
        ? 'Ton fichier n’a pas pu être lu sur cet appareil : rouvre-le ou enregistre-le de nouveau, puis choisis-le encore.'
        : 'Ce fichier n’a pas pu être lu sur cet appareil : le rouvrir ou l’enregistrer de nouveau, puis le choisir encore.')
      vue.unmount()
    }
  })

  it('un fichier vide, ou un en-tête seul : dit, sans réglage impossible ni aperçu, dans les deux registres', async () => {
    for (const espace of ['client', 'cabinet'] as const) {
      for (const texte of ['', `${EXPORT.split('\n')[0]}\n`]) {
        faux.lecture = lus()
        const vue = render(<PaiementsAssuranceMaladie anneesValidees={null} espace={espace} dossierId="d1" codeNaf="86.90D" />)
        await ouvrirEtDeposer(texte)
        expect(within(fenetre()).getByRole('alert').textContent).toBe(espace === 'client'
          ? 'Ton fichier ne porte aucune ligne de paiement : rien ne peut partir. Vérifie que c’est le bon fichier.'
          : 'Ce fichier ne porte aucune ligne de paiement : rien ne peut partir. Vérifier que c’est le bon fichier.')
        expect(within(fenetre()).queryByText('Le réglage des colonnes')).toBeNull()
        expect((screen.getByRole('button', { name: 'Importer' }) as HTMLButtonElement).disabled).toBe(true)
        vue.unmount()
      }
    }
  })

  it('une connexion coupée pendant un remplacement, la relecture refusée : la phrase reste dite, le remplacement peut-être fait', async () => {
    faux.remplacement = true
    faux.lecture = avecLaBase()
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="cabinet" dossierId="d1" codeNaf="86.90D" />)
    await ouvrirEtDeposer()
    regler()
    fireEvent.click(screen.getByRole('button', { name: 'Remplacer la journée et importer' }))
    faux.erreur = { message: 'TypeError: Failed to fetch', code: '' }
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Confirmer le remplacement' })) })
    // La relecture qui suit le refus tombe aussi sous la coupure.
    faux.lecture = { dossierId: 'd1', etat: 'echec', motif: 'la connexion à internet s’est coupée pendant la lecture : il suffit de relire, ou de recharger la page' }
    await act(async () => { faux.retenir.splice(0).forEach((r) => r()) })
    const dit = document.body.textContent ?? ''
    expect(dit).not.toMatch(/Failed to fetch/)
    expect(dit).toContain('La connexion à internet s’est coupée avant la réponse : l’import est peut-être fait. Relisez les imports une fois le réseau revenu, avant de le refaire.')
  })

  it('un refus de la base, puis un autre fichier choisi : le refus d’avant ne se dit plus sous le nouvel aperçu', async () => {
    faux.lecture = lus()
    render(<PaiementsAssuranceMaladie anneesValidees={null} espace="cabinet" dossierId="d1" codeNaf="86.90D" />)
    await ouvrirEtDeposer()
    regler()
    faux.erreur = { message: 'Ces paiements sont déjà tous importés : rien de neuf.', code: '22023' }
    fireEvent.click(screen.getByRole('button', { name: 'Importer 1 paiement' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’import' }))
    await act(async () => { faux.retenir.splice(0).forEach((r) => r()) })
    expect(within(fenetre()).getByText('Ces paiements sont déjà tous importés : rien de neuf.')).toBeTruthy()
    await deposer(fichier(EXPORT.replace(/02\/11\/2026/g, '05/11/2026')))
    expect(within(fenetre()).queryByText('Ces paiements sont déjà tous importés : rien de neuf.')).toBeNull()
  })
})
