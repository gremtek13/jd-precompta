import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import ClientDemandes from './ClientDemandes'
import { gesteDuClientCoupe } from '../lib/gesteDuClientCoupe'
import { motsDuCabinet } from '../lib/espaceVentes'
import { REFUS } from '../lib/documentsEtDemandes'
import type { DemandeDuCabinet, ReponseALaDemande } from '../lib/documentsEtDemandesVue'
import type { MesDemandesLues } from '../lib/documentsEtDemandesLecture'

// « Mes demandes » (étape B3a), à tout accès : la lecture est mockée ; la base, par `rpc`. L'écran garde : rien avant le
// retour ; aucune demande sur une lecture partielle ; le vide d'une liste entière seulement ; répondre — un texte, un dépôt
// que la base admettrait —, un envoi pour deux clics, la réponse telle qu'elle part, puis la relecture ; le refus avant le
// clic ; une demande close sans formulaire ; des dépôts lus en partie, aucun proposé ; les mots du client.

const faux = vi.hoisted(() => ({
  lecture: null as MesDemandesLues | null,
  lectures: 0,
  appels: [] as { nom: string; args: Record<string, unknown> }[],
  retenir: [] as (() => void)[],
  erreur: null as unknown,
}))

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ dossierActifId: 'd1', session: { user: { id: 'u1' } } }) }))
vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: (nom: string, args: Record<string, unknown>) => {
      faux.appels.push({ nom, args })
      return new Promise((r) => { faux.retenir.push(() => r({ data: faux.erreur ? null : {}, error: faux.erreur })) })
    },
  },
}))
vi.mock('../lib/documentsEtDemandesLecture', () => ({
  lireMesDemandes: () => { faux.lectures++; return faux.lecture ? Promise.resolve(faux.lecture) : new Promise(() => {}) },
}))

beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-11T10:00:00Z')) })
afterAll(() => { vi.useRealTimers() })
afterEach(() => { faux.lecture = null; faux.lectures = 0; faux.appels = []; faux.retenir = []; faux.erreur = null })

const demande = (p: Partial<DemandeDuCabinet>): DemandeDuCabinet => ({
  id: 'dm1', dossier_id: 'd1', objet: 'Ton relevé de décembre', detail: 'Le relevé complet, en PDF.', echeance: '2026-11-30',
  attendu: 'les_deux', auteur: 'u0', ouverte_le: '2026-11-05T09:00:00Z', close_par: null, close_le: null, motif_de_cloture: null, ...p,
})
const lue = <T,>(lignes: T[], complete = true) => ({ lignes, complete, motif: complete ? null : 'lecture interrompue' })
const lecture = (demandes: DemandeDuCabinet[], reponses: ReponseALaDemande[] = [], p: Partial<MesDemandesLues> = {}): MesDemandesLues => ({
  dossierId: 'd1', demandes: lue(demandes), reponses: lue(reponses),
  relances: lue([{ id: 'x1', dossier_id: 'd1', demande_id: 'dm1', canal: 'ecran', email_id: null, relancee_par: 'u0', relancee_le: '2026-11-09T09:00:00Z' }]),
  pieces: lue([
    { id: 'p1', dossier_id: 'd1', nom_fichier: 'releve-decembre.pdf', created_at: '2026-11-06T09:00:00Z', uploaded_by: 'u1' },
    { id: 'p0', dossier_id: 'd1', nom_fichier: 'ancien.pdf', created_at: '2026-11-01T09:00:00Z', uploaded_by: 'u1' },
  ]),
  documentsDivers: lue([]),
  ...p,
})

describe('« Mes demandes »', () => {
  it('rien avant le retour ; une lecture partielle ne montre aucune demande ; une liste entière vide le dit', async () => {
    const premier = render(<ClientDemandes />, { wrapper: MemoryRouter })
    expect(screen.getByText('Chargement…')).toBeTruthy()
    premier.unmount()
    faux.lecture = lecture([demande({})], [], { reponses: lue([], false) })
    const second = render(<ClientDemandes />, { wrapper: MemoryRouter })
    expect(await screen.findByText(/Les demandes de ton cabinet n'ont pas pu être/)).toBeTruthy()
    expect(screen.queryByText('Ton relevé de décembre')).toBeNull()
    second.unmount()
    faux.lecture = lecture([])
    render(<ClientDemandes />, { wrapper: MemoryRouter })
    expect(await screen.findByText('Ton cabinet ne t’a fait aucune demande pour l’instant.')).toBeTruthy()
  })

  it('répondre : un texte et un dépôt fait depuis la demande ; un envoi pour deux clics, tel qu’il part ; puis la relecture', async () => {
    faux.lecture = lecture([demande({})])
    render(<ClientDemandes />, { wrapper: MemoryRouter })
    const carte = await screen.findByRole('listitem', { name: 'Demande « Ton relevé de décembre »' })
    expect(within(carte).getByText(/ton cabinet t’a relancé le 09\/11\/2026/)).toBeTruthy()
    const options = within(carte).getAllByRole('option').map((o) => o.textContent)
    expect(options.some((o) => o?.includes('releve-decembre.pdf'))).toBe(true)
    expect(options.some((o) => o?.includes('ancien.pdf'))).toBe(false)
    expect((within(carte).getByRole('button', { name: 'Envoyer ma réponse' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(within(carte).getByLabelText(/^Ta réponse/), { target: { value: 'Le voici.' } })
    fireEvent.change(within(carte).getByLabelText(/^Fichier à joindre/), { target: { value: 'piece:p1' } })
    const bouton = within(carte).getByRole('button', { name: 'Envoyer ma réponse' })
    act(() => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(faux.appels).toEqual([{ nom: 'repondre_a_la_demande', args: {
      p_demande_id: 'dm1', p_texte: 'Le voici.', p_piece_id: 'p1', p_document_id: null,
    } }])
    const avant = faux.lectures
    await act(async () => { faux.retenir.forEach((r) => r()) })
    await waitFor(() => expect(faux.lectures).toBe(avant + 1))
    expect(await screen.findByText('Ta réponse est envoyée à ton cabinet.')).toBeTruthy()
    expect(motsDuCabinet(globalThis.document.body.textContent ?? '')).toEqual([])
  })

  it('le refus se dit avant le clic ; celui de la base, après, au tutoiement', async () => {
    faux.lecture = lecture([demande({})])
    render(<ClientDemandes />, { wrapper: MemoryRouter })
    const carte = await screen.findByRole('listitem', { name: 'Demande « Ton relevé de décembre »' })
    fireEvent.change(within(carte).getByLabelText(/^Ta réponse/), { target: { value: 'x'.repeat(4001) } })
    expect(within(carte).getByText(REFUS.texteDeLaReponse)).toBeTruthy()
    fireEvent.change(within(carte).getByLabelText(/^Ta réponse/), { target: { value: 'Ci-joint.' } })
    faux.erreur = { message: REFUS.pasSonDepot, code: '22023' }
    fireEvent.click(within(carte).getByRole('button', { name: 'Envoyer ma réponse' }))
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect(await screen.findByText(`Ta réponse n’est pas partie : ${REFUS.pasSonDepot}`)).toBeTruthy()
  })

  it('une connexion coupée pendant l’envoi ne se dit pas « pas partie », ni en anglais : la réponse est peut-être partie', async () => {
    faux.lecture = lecture([demande({})])
    render(<ClientDemandes />, { wrapper: MemoryRouter })
    const carte = await screen.findByRole('listitem', { name: 'Demande « Ton relevé de décembre »' })
    fireEvent.change(within(carte).getByLabelText(/^Ta réponse/), { target: { value: 'Ci-joint.' } })
    faux.erreur = { message: 'TypeError: Load failed', details: '', hint: '', code: '' }
    fireEvent.click(within(carte).getByRole('button', { name: 'Envoyer ma réponse' }))
    await act(async () => { faux.retenir.forEach((r) => r()) })
    expect(await screen.findByText(gesteDuClientCoupe('reponse'))).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/Load failed|n’est pas partie/)
  })

  // UNE RÉPONSE PERDUE NE SE RENVOIE PAS (relecture adverse du 13/12/2026) : une réponse ne se retire pas, un second clic sur la même
  // saisie en écrirait une deuxième. Le bouton se retient tant que la saisie est celle qui est partie ; la relecture entière tranche.
  const COUPURE = { message: 'TypeError: Load failed', details: '', hint: '', code: '' }
  const reponseDeMoi = (p: Partial<ReponseALaDemande> = {}): ReponseALaDemande => ({
    id: 'r1', dossier_id: 'd1', demande_id: 'dm1', auteur: 'u1', texte: 'Ci-joint.', fichier: null, piece_id: null,
    document_id: null, fichier_sha256: null, ecrite_le: '2026-11-11T10:00:00Z', ...p,
  })
  async function ouvrirEtCouper(relue: MesDemandesLues) {
    faux.lecture = lecture([demande({})])
    render(<ClientDemandes />, { wrapper: MemoryRouter })
    const carte = await screen.findByRole('listitem', { name: 'Demande « Ton relevé de décembre »' })
    fireEvent.change(within(carte).getByLabelText(/^Ta réponse/), { target: { value: 'Ci-joint.' } })
    faux.erreur = COUPURE
    fireEvent.click(within(carte).getByRole('button', { name: 'Envoyer ma réponse' }))
    faux.lecture = relue
    const avant = faux.lectures
    await act(async () => { faux.retenir.forEach((r) => r()); faux.retenir = [] })
    await waitFor(() => expect(faux.lectures).toBe(avant + 1))
    return carte
  }
  const envoyer = (carte: HTMLElement) => within(carte).getByRole('button', { name: 'Envoyer ma réponse' }) as HTMLButtonElement

  it('une réponse partie sans retour : « Envoyer ma réponse » reste retenu tant que la saisie est celle qui est partie', async () => {
    const carte = await ouvrirEtCouper(lecture([demande({})]))
    expect(await screen.findByText(gesteDuClientCoupe('reponse'))).toBeTruthy()
    expect((within(carte).getByLabelText(/^Ta réponse/) as HTMLTextAreaElement).value).toBe('Ci-joint.')
    expect(envoyer(carte).disabled).toBe(true)
    fireEvent.click(envoyer(carte))
    expect(faux.appels).toHaveLength(1)
  })

  it('la relecture entière montre la réponse neuve de moi, identique : c’est fait, la saisie se vide', async () => {
    const carte = await ouvrirEtCouper(lecture([demande({})], [reponseDeMoi()]))
    expect(await screen.findByText('Ta réponse est envoyée à ton cabinet.')).toBeTruthy()
    expect((within(carte).getByLabelText(/^Ta réponse/) as HTMLTextAreaElement).value).toBe('')
    expect(document.body.textContent).not.toMatch(/peut-être partie/)
    expect(faux.appels).toHaveLength(1)
  })

  it('une réponse d’un autre accès, ou déjà lue avant le geste, ne tranche pas : le bouton reste retenu', async () => {
    faux.lecture = lecture([demande({})], [reponseDeMoi({ id: 'r0' })])
    render(<ClientDemandes />, { wrapper: MemoryRouter })
    const carte = await screen.findByRole('listitem', { name: 'Demande « Ton relevé de décembre »' })
    fireEvent.change(within(carte).getByLabelText(/^Ta réponse/), { target: { value: 'Ci-joint.' } })
    faux.erreur = COUPURE
    fireEvent.click(envoyer(carte))
    faux.lecture = lecture([demande({})], [reponseDeMoi({ id: 'r0' }), reponseDeMoi({ id: 'r2', auteur: 'u9' })])
    const avant = faux.lectures
    await act(async () => { faux.retenir.forEach((r) => r()); faux.retenir = [] })
    await waitFor(() => expect(faux.lectures).toBe(avant + 1))
    expect(envoyer(carte).disabled).toBe(true)
    expect((within(carte).getByLabelText(/^Ta réponse/) as HTMLTextAreaElement).value).toBe('Ci-joint.')
  })

  it('changer la saisie (le texte, ou le dépôt) rend le bouton', async () => {
    const carte = await ouvrirEtCouper(lecture([demande({})]))
    expect(envoyer(carte).disabled).toBe(true)
    fireEvent.change(within(carte).getByLabelText(/^Ta réponse/), { target: { value: 'Ci-joint, avec le fichier.' } })
    expect(envoyer(carte).disabled).toBe(false)
    fireEvent.change(within(carte).getByLabelText(/^Ta réponse/), { target: { value: 'Ci-joint.' } })
    expect(envoyer(carte).disabled).toBe(true)
    fireEvent.change(within(carte).getByLabelText(/^Fichier à joindre/), { target: { value: 'piece:p1' } })
    expect(envoyer(carte).disabled).toBe(false)
    fireEvent.click(envoyer(carte))
    expect(faux.appels).toHaveLength(2)
  })

  it('une demande close n’a pas de formulaire ; des dépôts lus en partie, aucun n’est proposé, le texte peut partir', async () => {
    faux.lecture = lecture([demande({ close_le: '2026-11-08T09:00:00Z', motif_de_cloture: 'satisfaite' }), demande({ id: 'dm2', objet: 'Ton bail' })],
      [{ id: 'r1', dossier_id: 'd1', demande_id: 'dm1', auteur: 'u2', texte: 'Fait.', fichier: null, piece_id: null, document_id: null,
        fichier_sha256: null, ecrite_le: '2026-11-07T09:00:00Z' }],
      { pieces: lue([], false) })
    render(<ClientDemandes />, { wrapper: MemoryRouter })
    const close = await screen.findByRole('listitem', { name: 'Demande « Ton relevé de décembre »' })
    expect(within(close).getByText('Cette demande est close : ton cabinet n’attend plus de réponse.')).toBeTruthy()
    expect(within(close).getByText(/Un autre accès de ton dossier, le 07\/11\/2026/)).toBeTruthy()
    expect(within(close).queryByRole('button')).toBeNull()
    expect(screen.getByText(/Les fichiers à joindre n'ont pas pu être/)).toBeTruthy()
    const ouverte = screen.getByRole('listitem', { name: 'Demande « Ton bail »' })
    expect((within(ouverte).getByLabelText(/^Fichier à joindre/) as HTMLSelectElement).disabled).toBe(true)
    fireEvent.change(within(ouverte).getByLabelText(/^Ta réponse/), { target: { value: 'Je te l’envoie demain.' } })
    expect((within(ouverte).getByRole('button', { name: 'Envoyer ma réponse' }) as HTMLButtonElement).disabled).toBe(false)
  })

  // Relecture du parcours du praticien à 390 px (04/12/2026) : « Toi, le 20/10/2026 Fichier joint : une pièce. » se lisait d'une traite.
  it('une réponse sans texte : le fichier joint suit la date d’un tiret', async () => {
    faux.lecture = lecture([demande({})], [{ id: 'r1', dossier_id: 'd1', demande_id: 'dm1', auteur: 'u1', texte: null, fichier: 'piece',
      piece_id: 'p1', document_id: null, fichier_sha256: 'b'.repeat(64), ecrite_le: '2026-11-07T09:00:00Z' }])
    render(<ClientDemandes />, { wrapper: MemoryRouter })
    const carte = await screen.findByRole('listitem', { name: 'Demande « Ton relevé de décembre »' })
    expect(within(carte).getByText('Fichier joint : une pièce.').parentElement?.textContent).toBe('Toi, le 07/11/2026 — Fichier joint : une pièce.')
  })

  // DEMDOC-Q1 (A) : la règle gardée — un document du dossier, déposé par le cabinet ou un autre accès depuis la demande, se joint —
  // et les mots rendus vrais de ce que la liste offre : ni « déposé dans « Mes pièces » » ni « dépôt » seuls.
  it('le choix du fichier dit ce que la liste offre : ses pièces, et tout document du dossier depuis la demande', async () => {
    faux.lecture = lecture([demande({})], [], {
      documentsDivers: lue([{ id: 'x1', dossier_id: 'd1', nom_fichier: 'attestation-du-cabinet.pdf', created_at: '2026-11-07T09:00:00Z', uploaded_by: null }]),
    })
    render(<ClientDemandes />, { wrapper: MemoryRouter })
    const carte = await screen.findByRole('listitem', { name: 'Demande « Ton relevé de décembre »' })
    const choix = within(carte).getByLabelText(
      'Fichier à joindre (une pièce que tu as déposée, ou un document de ton dossier, depuis l’ouverture de cette demande)') as HTMLSelectElement
    const options = within(choix).getAllByRole('option').map((o) => o.textContent)
    expect(options.some((o) => o?.includes('attestation-du-cabinet.pdf'))).toBe(true)
    expect(options.some((o) => o?.includes('releve-decembre.pdf'))).toBe(true)
    expect(screen.queryByText(/déposé dans « Mes pièces » depuis/)).toBeNull()
    expect(screen.getByText(/un document ajouté à ton dossier depuis la demande, par toi, un autre accès ou ton cabinet, se choisit aussi/)).toBeTruthy()
  })

  it('sans rien à joindre, la liste le dit sans parler de « dépôt »', async () => {
    faux.lecture = lecture([demande({})], [], { pieces: lue([]) })
    render(<ClientDemandes />, { wrapper: MemoryRouter })
    const carte = await screen.findByRole('listitem', { name: 'Demande « Ton relevé de décembre »' })
    expect(within(carte).getAllByRole('option').map((o) => o.textContent)).toEqual(['Aucun fichier à joindre'])
  })

  // Relecture de « Mes pièces » (04/12/2026) : on ne pouvait pas déposer depuis une demande sans chercher « Mes pièces ».
  it('une demande ouverte qui attend un fichier mène à « Mes pièces » ; ni une close, ni celle qui n’attend qu’une réponse', async () => {
    faux.lecture = lecture([
      demande({ id: 'dm1', objet: 'Ton relevé', attendu: 'fichier' }),
      demande({ id: 'dm2', objet: 'Ton bail', attendu: 'les_deux' }),
      demande({ id: 'dm3', objet: 'Ta question', attendu: 'reponse' }),
      demande({ id: 'dm4', objet: 'Ton ancien relevé', attendu: 'fichier', close_le: '2026-11-08T09:00:00Z', motif_de_cloture: 'satisfaite' }),
    ])
    render(<ClientDemandes />, { wrapper: MemoryRouter })
    const releve = await screen.findByRole('listitem', { name: 'Demande « Ton relevé »' })
    const lien = within(releve).getByRole('link', { name: 'Déposer dans « Mes pièces »' })
    expect(lien.getAttribute('href')).toBe('/mes-pieces')
    expect(within(screen.getByRole('listitem', { name: 'Demande « Ton bail »' })).queryByRole('link')).not.toBeNull()
    expect(within(screen.getByRole('listitem', { name: 'Demande « Ta question »' })).queryByRole('link')).toBeNull()
    expect(within(screen.getByRole('listitem', { name: 'Demande « Ton ancien relevé »' })).queryByRole('link')).toBeNull()
  })

  it('une relance partie par e-mail se dit « par e-mail » (B3b)', async () => {
    faux.lecture = lecture([demande({})], [], {
      relances: lue([{ id: 'x2', dossier_id: 'd1', demande_id: 'dm1', canal: 'email', email_id: 'e1', relancee_par: 'u0', relancee_le: '2026-11-10T09:00:00Z' }]),
    })
    render(<ClientDemandes />, { wrapper: MemoryRouter })
    const carte = await screen.findByRole('listitem', { name: 'Demande « Ton relevé de décembre »' })
    expect(within(carte).getByText(/ton cabinet t’a relancé par e-mail le 10\/11\/2026/)).toBeTruthy()
  })
})
