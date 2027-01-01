import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import DemandesAuClient from './DemandesAuClient'
import { REFUS } from '../../lib/documentsEtDemandes'
import type { AccesARelancerLus, DemandesDuCabinetLues } from '../../lib/documentsEtDemandesLecture'
import type { DemandeDuCabinet, ReponseALaDemande } from '../../lib/documentsEtDemandesVue'

// « Demandes au client », côté cabinet (étape B3a). La lecture est mockée ; la base, par `rpc`. L'écran garde : rien avant le
// retour ; ouvrir, relancer et clore, chacun un appel pour deux clics, puis la relecture ; le refus avant le clic ; la
// clôture confirmée qui nomme la demande et le motif ; l'état déduit ; les réponses et ce qu'elles joignent ; aucune demande
// ni aucun geste sur une lecture partielle.

const faux = vi.hoisted(() => ({
  lecture: null as DemandesDuCabinetLues | null,
  lectures: 0,
  appels: [] as { nom: string; args: Record<string, unknown> }[],
  retenir: [] as (() => void)[],
  // La relance par e-mail (B3b) : les deux drapeaux, les accès lus, la réponse de `send-email`.
  drapeaux: { documents: true, relance: false },
  // La case « Dossier » (B6C-Q3 (A)) : lue sous `CASE_DOSSIER_PREVUE` seulement ; les deux états joués par un accesseur.
  caseDossier: false,
  acces: null as AccesARelancerLus | null,
  accesLus: 0,
  reponse: { data: { ok: true, relanceInscrite: true } as unknown, error: null as unknown },
  // Ce que rend la base à un geste (`rpc`).
  rendu: { data: {} as unknown, error: null as unknown },
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (nom: string, args: Record<string, unknown>) => {
      faux.appels.push({ nom, args })
      return new Promise((r) => { faux.retenir.push(() => r(faux.rendu)) })
    },
    functions: {
      invoke: (nom: string, options: { body: Record<string, unknown> }) => {
        faux.appels.push({ nom, args: options.body })
        return new Promise((r) => { faux.retenir.push(() => r(faux.reponse)) })
      },
    },
  },
}))
const apercu = vi.hoisted(() => ({ appels: [] as string[], retenir: [] as (() => void)[] }))
vi.mock('../../lib/apercu', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/apercu')>()),
  ouvrirApercu: (_seau: string, chemin: string) => {
    apercu.appels.push(chemin)
    return new Promise((r) => { apercu.retenir.push(() => r({ ok: true })) })
  },
}))
vi.mock('../../lib/documentsEtDemandesLecture', () => ({
  lireLesDemandesDuCabinet: () => { faux.lectures++; return faux.lecture ? Promise.resolve(faux.lecture) : new Promise(() => {}) },
  lireLesAccesARelancer: () => { faux.accesLus++; return faux.acces ? Promise.resolve(faux.acces) : new Promise(() => {}) },
}))
vi.mock('../../lib/documentsEtDemandes', async (original) => {
  const vrai = await original<typeof import('../../lib/documentsEtDemandes')>()
  return {
    ...vrai,
    get DOCUMENTS_ET_DEMANDES_PREVUS() { return faux.drapeaux.documents },
    get RELANCE_DES_DEMANDES_PAR_EMAIL_PREVUE() { return faux.drapeaux.relance },
  }
})

vi.mock('../../lib/caseDossier', async (original) => {
  const vrai = await original<typeof import('../../lib/caseDossier')>()
  return { ...vrai, get CASE_DOSSIER_PREVUE() { return faux.caseDossier } }
})

beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-11T10:00:00Z')) })
afterAll(() => { vi.useRealTimers() })
afterEach(() => {
  faux.lecture = null; faux.lectures = 0; faux.appels = []; faux.retenir = []; apercu.appels = []; apercu.retenir = []
  faux.drapeaux = { documents: true, relance: false }; faux.acces = null; faux.accesLus = 0; faux.caseDossier = false
  faux.reponse = { data: { ok: true, relanceInscrite: true }, error: null }
  faux.rendu = { data: {}, error: null }
})

const demande = (p: Partial<DemandeDuCabinet>): DemandeDuCabinet => ({
  id: 'dm1', dossier_id: 'd1', objet: 'Relevé de décembre', detail: null, echeance: null, attendu: 'fichier', auteur: 'u0',
  ouverte_le: '2026-11-01T09:00:00Z', close_par: null, close_le: null, motif_de_cloture: null, ...p,
})
const lue = <T,>(lignes: T[]) => ({ lignes, complete: true, motif: null })
const lecture = (demandes: DemandeDuCabinet[], reponses: ReponseALaDemande[] = [], p: Partial<DemandesDuCabinetLues> = {}): DemandesDuCabinetLues => ({
  dossierId: 'd1', demandes: lue(demandes), reponses: lue(reponses), relances: lue([]),
  pieces: lue([{ id: 'p1', dossier_id: 'd1', nom_fichier: 'releve-decembre.pdf', storage_path: 'd1/p1.pdf' }]), documentsDivers: lue([]),
  ...p,
})
const relacher = async () => { await act(async () => { faux.retenir.forEach((r) => r()) }) }

describe('les demandes au client (cabinet)', () => {
  it('rien n’est offert ni affirmé avant le retour de la lecture', () => {
    render(<DemandesAuClient dossierId="d1" />)
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Ouvrir la demande' })).toBeNull()
  })

  it('ouvrir : le refus avant le clic, puis un appel pour deux clics, la saisie telle qu’elle part, la relecture', async () => {
    faux.lecture = lecture([])
    render(<DemandesAuClient dossierId="d1" />)
    expect(await screen.findByText('Aucune demande n’est ouverte à ce dossier.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/^Objet/), { target: { value: 'Attestation Urssaf' } })
    fireEvent.change(screen.getByLabelText(/^Échéance/), { target: { value: '2026-11-10' } })
    expect(screen.getByText(REFUS.echeance)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Ouvrir la demande' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(/^Échéance/), { target: { value: '2026-11-30' } })
    fireEvent.change(screen.getByLabelText('Ce que vous attendez'), { target: { value: 'les_deux' } })
    const bouton = screen.getByRole('button', { name: 'Ouvrir la demande' })
    act(() => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(faux.appels).toEqual([{ nom: 'ouvrir_demande', args: {
      p_dossier_id: 'd1', p_objet: 'Attestation Urssaf', p_detail: null, p_echeance: '2026-11-30', p_attendu: 'les_deux',
    } }])
    const avant = faux.lectures
    await relacher()
    await waitFor(() => expect(faux.lectures).toBe(avant + 1))
    expect(await screen.findByText(/La demande « Attestation Urssaf » est ouverte/)).toBeTruthy()
  })

  // UNE RÉPONSE PERDUE (relecture adverse du câblage, 12/12/2026) : « La demande n’a pas été ouverte » se disait d'une demande que la
  // base a peut-être ouverte, et la saisie restée là la renvoyait d'un clic — une seconde demande, qui ne se retire plus (elle se
  // clôt seulement). La phrase dit « peut-être ouverte », et le bouton se retient tant que la saisie reste celle qui est partie.
  it('ouvrir, la réponse perdue : « peut-être ouverte », la liste relue, le bouton retenu tant que la saisie ne change pas', async () => {
    faux.lecture = lecture([])
    faux.rendu = { data: null, error: { message: 'TypeError: Load failed' } }
    render(<DemandesAuClient dossierId="d1" />)
    await screen.findByText('Aucune demande n’est ouverte à ce dossier.')
    fireEvent.change(screen.getByLabelText(/^Objet/), { target: { value: 'Attestation Urssaf' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir la demande' }))
    const avant = faux.lectures
    await relacher()
    await waitFor(() => expect(faux.lectures).toBe(avant + 1))
    const alerte = await screen.findByRole('alert')
    expect(alerte.textContent).toBe('La connexion à internet s’est coupée avant la réponse : la demande « Attestation Urssaf » est peut-être ouverte. Relisez la liste une fois le réseau revenu, avant de recommencer.')
    const bouton = screen.getByRole('button', { name: 'Ouvrir la demande' }) as HTMLButtonElement
    expect(bouton.disabled).toBe(true)
    fireEvent.click(bouton)
    expect(faux.appels).toHaveLength(1)
    fireEvent.change(screen.getByLabelText(/^Objet/), { target: { value: 'Attestation Urssaf 2026' } })
    expect((screen.getByRole('button', { name: 'Ouvrir la demande' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('relancer et clore, la réponse perdue : « peut-être », jamais « n’a pas été »', async () => {
    faux.lecture = lecture([demande({})])
    faux.rendu = { data: null, error: { message: 'TypeError: Failed to fetch' } }
    render(<DemandesAuClient dossierId="d1" />)
    const carte = await screen.findByRole('listitem', { name: 'Demande « Relevé de décembre »' })
    fireEvent.click(within(carte).getByRole('button', { name: 'Relancer à l’écran' }))
    await relacher()
    expect((await screen.findByRole('alert')).textContent).toBe('La connexion à internet s’est coupée avant la réponse : la relance de la demande « Relevé de décembre » est peut-être enregistrée. Relisez la liste une fois le réseau revenu, avant de recommencer.')
    fireEvent.click(within(screen.getByRole('listitem', { name: 'Demande « Relevé de décembre »' })).getByRole('button', { name: 'Clore' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clore la demande' }))
    await relacher()
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/la demande « Relevé de décembre » est peut-être close\./))
  })

  it('« Ouvrir » le fichier d’une réponse : deux clics dans le même rendu n’ouvrent qu’une fois', async () => {
    faux.lecture = lecture([demande({ id: 'dm2', objet: 'Contrat de bail' })],
      [{ id: 'r1', dossier_id: 'd1', demande_id: 'dm2', auteur: 'u1', texte: 'Le voici', fichier: 'piece', piece_id: 'p1',
        document_id: null, fichier_sha256: 'b'.repeat(64), ecrite_le: '2026-11-03T09:00:00Z' }])
    render(<DemandesAuClient dossierId="d1" />)
    const bouton = await screen.findByRole('button', { name: 'Ouvrir' })
    act(() => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(apercu.appels).toEqual(['d1/p1.pdf'])
    await act(async () => { apercu.retenir.forEach((r) => r()) })
    act(() => { fireEvent.click(bouton) })
    expect(apercu.appels).toHaveLength(2)
    await act(async () => { apercu.retenir.forEach((r) => r()) })
  })

  it('l’état déduit, la réponse et son fichier ; relancer puis clore, un appel pour deux clics chacun', async () => {
    faux.lecture = lecture([demande({ echeance: '2026-11-05' }), demande({ id: 'dm2', objet: 'Contrat de bail' })],
      [{ id: 'r1', dossier_id: 'd1', demande_id: 'dm2', auteur: 'u1', texte: 'Le voici', fichier: 'piece', piece_id: 'p1',
        document_id: null, fichier_sha256: 'b'.repeat(64), ecrite_le: '2026-11-03T09:00:00Z' }])
    render(<DemandesAuClient dossierId="d1" />)
    const premiere = await screen.findByRole('listitem', { name: 'Demande « Relevé de décembre »' })
    expect(within(premiere).getByText('En retard')).toBeTruthy()
    const seconde = screen.getByRole('listitem', { name: 'Demande « Contrat de bail »' })
    expect(within(seconde).getByText('Répondue')).toBeTruthy()
    expect(within(seconde).getByText('Fichier joint : « releve-decembre.pdf ».')).toBeTruthy()
    // Relecture du 12/12/2026 : le nom joint, choisi par le client, passe à la ligne plutôt que d'élargir la carte.
    expect(within(seconde).getByText('Fichier joint : « releve-decembre.pdf ».').classList.contains('nom-fichier')).toBe(true)
    const relancer = within(premiere).getByRole('button', { name: 'Relancer à l’écran' })
    act(() => { fireEvent.click(relancer); fireEvent.click(relancer) })
    expect(faux.appels).toEqual([{ nom: 'relancer_demande', args: { p_demande_id: 'dm1' } }])
    await relacher()
    await screen.findByText(/est relancée dans l’espace du client/)
    fireEvent.change(within(premiere).getByLabelText('Motif de clôture'), { target: { value: 'remplacee' } })
    fireEvent.click(within(premiere).getByRole('button', { name: 'Clore' }))
    const fenetre = screen.getByRole('alertdialog')
    expect(fenetre.textContent).toContain('Clore la demande « Relevé de décembre »')
    expect(fenetre.textContent).toContain('Motif : Remplacée par une autre demande.')
    const clore = screen.getByRole('button', { name: 'Clore la demande' })
    act(() => { fireEvent.click(clore); fireEvent.click(clore) })
    expect(faux.appels.slice(1)).toEqual([{ nom: 'clore_demande', args: { p_demande_id: 'dm1', p_motif: 'remplacee' } }])
    await relacher()
    expect(await screen.findByText(/est close \(Remplacée par une autre demande\)/)).toBeTruthy()
  })

  it('une demande close n’offre plus de geste ; un fichier joint supprimé depuis reste dit', async () => {
    faux.lecture = lecture([demande({ close_le: '2026-11-04T09:00:00Z', close_par: 'u0', motif_de_cloture: 'sans_objet' })],
      [{ id: 'r1', dossier_id: 'd1', demande_id: 'dm1', auteur: 'u1', texte: null, fichier: 'piece', piece_id: null,
        document_id: null, fichier_sha256: 'b'.repeat(64), ecrite_le: '2026-11-03T09:00:00Z' }])
    render(<DemandesAuClient dossierId="d1" />)
    const carte = await screen.findByRole('listitem', { name: 'Demande « Relevé de décembre »' })
    expect(within(carte).getByText('Close')).toBeTruthy()
    expect(within(carte).getByText(/close le 04\/11\/2026 \(Sans objet\)/)).toBeTruthy()
    expect(within(carte).getByText('Un fichier était joint (une pièce) ; il n’est plus au dossier.').parentElement?.textContent)
      .toBe('Réponse du 03/11/2026 — Un fichier était joint (une pièce) ; il n’est plus au dossier.')
    expect(within(carte).queryByRole('button')).toBeNull()
  })

  it('une lecture partielle des réponses ne montre aucune demande et n’offre aucun geste', async () => {
    faux.lecture = lecture([demande({})], [], { reponses: { lignes: [], complete: false, motif: 'lecture interrompue' } })
    render(<DemandesAuClient dossierId="d1" />)
    expect(await screen.findByText(/Les réponses n'ont pas pu être lues en entier/)).toBeTruthy()
    expect(screen.queryByRole('listitem')).toBeNull()
    expect(screen.queryByText(/Aucune demande/)).toBeNull()
    fireEvent.change(screen.getByLabelText(/^Objet/), { target: { value: 'Attestation' } })
    expect((screen.getByRole('button', { name: 'Ouvrir la demande' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('la relance d’une demande par e-mail (B3b)', () => {
  const accesLus = (lignes: { user_id: string; email: string | null; droit_dossier?: boolean }[], complete = true): AccesARelancerLus => ({
    dossierId: 'd1',
    acces: { lignes, complete, motif: complete ? null : 'lecture interrompue' },
  })
  const leve = () => { faux.drapeaux = { documents: true, relance: true } }

  it('drapeaux baissés : aucun accès lu, aucun bouton, la relance se dit sans e-mail', async () => {
    for (const drapeaux of [{ documents: true, relance: false }, { documents: false, relance: true }]) {
      faux.drapeaux = drapeaux
      faux.lecture = lecture([demande({})])
      faux.acces = accesLus([{ user_id: 'u1', email: 'client@exemple.invalid' }])
      const rendu = render(<DemandesAuClient dossierId="d1" />)
      await screen.findByRole('listitem', { name: 'Demande « Relevé de décembre »' })
      expect(screen.queryByRole('button', { name: 'Relancer par e-mail' })).toBeNull()
      expect(screen.getByText(/La relance se lit dans l’espace du client, sans e-mail/)).toBeTruthy()
      expect(faux.accesLus).toBe(0)
      rendu.unmount()
    }
  })

  it('un seul accès, proposé d’office : la confirmation nomme l’adresse et ce qui part ; un envoi pour deux clics, puis la relecture', async () => {
    leve()
    faux.lecture = lecture([demande({ echeance: '2026-11-20' })])
    faux.acces = accesLus([{ user_id: 'u1', email: 'client@exemple.invalid' }, { user_id: 'u2', email: null }])
    render(<DemandesAuClient dossierId="d1" />)
    const carte = await screen.findByRole('listitem', { name: 'Demande « Relevé de décembre »' })
    expect(await screen.findByText(/Un accès sans adresse électronique lisible ne se propose pas/)).toBeTruthy()
    fireEvent.click(within(carte).getByRole('button', { name: 'Relancer par e-mail' }))
    const fenetre = screen.getByRole('alertdialog')
    expect(fenetre.textContent).toContain('Relancer par e-mail la demande « Relevé de décembre »')
    expect(fenetre.textContent).toContain('L’e-mail part à client@exemple.invalid')
    expect(fenetre.textContent).toContain('et son échéance, le 20/11/2026')
    expect(fenetre.textContent).toContain('signé du nom de votre cabinet')
    expect(within(fenetre).queryByRole('combobox')).toBeNull()
    const envoyer = screen.getByRole('button', { name: 'Envoyer la relance' })
    act(() => { fireEvent.click(envoyer); fireEvent.click(envoyer) })
    expect(faux.appels).toEqual([{ nom: 'send-email', args: { dossierId: 'd1', type: 'relance_demande', demandeId: 'dm1', accesId: 'u1' } }])
    const avant = faux.lectures
    await relacher()
    await waitFor(() => expect(faux.lectures).toBe(avant + 1))
    expect(await screen.findByText(/est relancée par e-mail à client@exemple\.invalid/)).toBeTruthy()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('plusieurs accès : aucun choisi d’office, le bouton retenu jusqu’au choix ; l’e-mail parti sans s’inscrire se dit', async () => {
    leve()
    faux.lecture = lecture([demande({})])
    faux.acces = accesLus([{ user_id: 'u2', email: 'zoe@exemple.invalid' }, { user_id: 'u1', email: 'anne@exemple.invalid' }])
    faux.reponse = { data: { ok: true, relanceInscrite: false }, error: null }
    render(<DemandesAuClient dossierId="d1" />)
    const carte = await screen.findByRole('listitem', { name: 'Demande « Relevé de décembre »' })
    fireEvent.click(within(carte).getByRole('button', { name: 'Relancer par e-mail' }))
    const fenetre = screen.getByRole('alertdialog')
    expect(fenetre.textContent).toContain('sans échéance')
    expect((screen.getByRole('button', { name: 'Envoyer la relance' }) as HTMLButtonElement).disabled).toBe(true)
    // Le refus se dit une fois, sous le texte, jamais en plus en tête de la confirmation.
    expect(within(fenetre).getAllByText('Choisissez l’accès à qui l’e-mail part.')).toHaveLength(1)
    fireEvent.change(within(fenetre).getByLabelText('Accès à relancer'), { target: { value: 'u2' } })
    expect(fenetre.textContent).toContain('L’e-mail part à zoe@exemple.invalid')
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer la relance' }))
    expect(faux.appels).toEqual([{ nom: 'send-email', args: { dossierId: 'd1', type: 'relance_demande', demandeId: 'dm1', accesId: 'u2' } }])
    await relacher()
    expect(await screen.findByText(/L’e-mail est parti à zoe@exemple\.invalid, mais la relance n’a pas pu être inscrite/)).toBeTruthy()
  })

  it('un refus de la fonction se dit ; rien ne se croit parti', async () => {
    leve()
    faux.lecture = lecture([demande({})])
    faux.acces = accesLus([{ user_id: 'u1', email: 'client@exemple.invalid' }])
    faux.reponse = { data: { error: 'Cette demande est close : elle ne se relance plus.' }, error: null }
    render(<DemandesAuClient dossierId="d1" />)
    const carte = await screen.findByRole('listitem', { name: 'Demande « Relevé de décembre »' })
    fireEvent.click(within(carte).getByRole('button', { name: 'Relancer par e-mail' }))
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer la relance' }))
    await relacher()
    expect(await screen.findByText('La relance par e-mail n’est pas partie : Cette demande est close : elle ne se relance plus.')).toBeTruthy()
  })

  it('la connexion coupée à l’envoi : « peut-être partie », jamais « n’est pas partie »', async () => {
    leve()
    faux.lecture = lecture([demande({})])
    faux.acces = accesLus([{ user_id: 'u1', email: 'client@exemple.invalid' }])
    faux.reponse = { data: null, error: { name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' } }
    render(<DemandesAuClient dossierId="d1" />)
    const carte = await screen.findByRole('listitem', { name: 'Demande « Relevé de décembre »' })
    fireEvent.click(within(carte).getByRole('button', { name: 'Relancer par e-mail' }))
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer la relance' }))
    await relacher()
    const alerte = await screen.findByRole('alert')
    expect(alerte.textContent).toMatch(/^La relance par e-mail est peut-être partie : La connexion à internet s’est coupée/)
    expect(alerte.textContent).not.toMatch(/n’est pas partie/)
  })

  it('un 502 du relais à l’envoi : « peut-être partie », jamais « n’est pas partie » (erreurs-coupures#1)', async () => {
    // Le relais a répondu à la place de `send-email`, qui a pu faire partir l'e-mail : le dire « pas parti » fait recliquer, et
    // le client reçoit la relance deux fois.
    leve()
    faux.lecture = lecture([demande({})])
    faux.acces = accesLus([{ user_id: 'u1', email: 'client@exemple.invalid' }])
    faux.reponse = { data: null, error: { context: new Response('<html><title>502 Bad Gateway</title></html>', { status: 502 }) } }
    render(<DemandesAuClient dossierId="d1" />)
    const carte = await screen.findByRole('listitem', { name: 'Demande « Relevé de décembre »' })
    fireEvent.click(within(carte).getByRole('button', { name: 'Relancer par e-mail' }))
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer la relance' }))
    await relacher()
    const alerte = await screen.findByRole('alert')
    expect(alerte.textContent).toMatch(/^La relance par e-mail est peut-être partie : Le serveur n’a pas répondu à temps : l’opération a pu aboutir/)
    expect(alerte.textContent).not.toMatch(/n’est pas partie|indisponible/)
  })

  it('un 502 de send-email qui dit l’issue inconnue : « peut-être partie », jamais « n’est pas partie » (jourb-6#1)', async () => {
    // Resend n'a pas dit si l'e-mail est parti : la phrase est de send-email elle-même, pas du relais ; recliquer enverrait la
    // relance deux fois.
    leve()
    faux.lecture = lecture([demande({})])
    faux.acces = accesLus([{ user_id: 'u1', email: 'client@exemple.invalid' }])
    const phrase = "Resend n'a pas dit si l'e-mail est parti : l'issue de l'envoi n'est pas connue. Il est noté comme tel au journal."
    faux.reponse = { data: null, error: { context: new Response(JSON.stringify({ error: phrase }), { status: 502 }) } }
    render(<DemandesAuClient dossierId="d1" />)
    const carte = await screen.findByRole('listitem', { name: 'Demande « Relevé de décembre »' })
    fireEvent.click(within(carte).getByRole('button', { name: 'Relancer par e-mail' }))
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer la relance' }))
    await relacher()
    const alerte = await screen.findByRole('alert')
    expect(alerte.textContent).toBe(`La relance par e-mail est peut-être partie : ${phrase}`)
  })

  it.each([
    ['un 503 du relais, sans phrase : « peut-être partie »', new Response('', { status: 503 }), /^La relance par e-mail est peut-être partie : /],
    ['un 503 d’une fonction qui n’a pas démarré : « n’est pas partie »', new Response('', { status: 503, headers: { 'sb-error-code': 'BOOT_ERROR' } }),
      /^La relance par e-mail n’est pas partie : Le service est momentanément indisponible/],
  ] as const)('%s (suite2-envois#1)', async (_cas, contexte, attendu) => {
    leve()
    faux.lecture = lecture([demande({})])
    faux.acces = accesLus([{ user_id: 'u1', email: 'client@exemple.invalid' }])
    faux.reponse = { data: null, error: { context: contexte } }
    render(<DemandesAuClient dossierId="d1" />)
    const carte = await screen.findByRole('listitem', { name: 'Demande « Relevé de décembre »' })
    fireEvent.click(within(carte).getByRole('button', { name: 'Relancer par e-mail' }))
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer la relance' }))
    await relacher()
    expect((await screen.findByRole('alert')).textContent).toMatch(attendu)
  })

  it('des accès lus en partie, ou sans adresse, n’offrent aucun bouton, et le disent', async () => {
    leve()
    faux.lecture = lecture([demande({})])
    faux.acces = accesLus([{ user_id: 'u1', email: 'client@exemple.invalid' }], false)
    const premier = render(<DemandesAuClient dossierId="d1" />)
    expect(await screen.findByText(/Les accès du dossier n'ont pas pu être lus en entier/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Relancer par e-mail' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Relancer à l’écran' })).toBeTruthy()
    premier.unmount()
    faux.acces = accesLus([{ user_id: 'u1', email: null }])
    render(<DemandesAuClient dossierId="d1" />)
    expect(await screen.findByText(/Aucun accès de ce dossier ne porte d’adresse électronique lisible/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Relancer par e-mail' })).toBeNull()
  })

  it('B6C-Q3 (A) : la case « Dossier » lue, l’accès qui ne la porte pas ne se propose pas, et se compte ; baissée, comme hier', async () => {
    leve()
    faux.lecture = lecture([demande({})])
    const acces = [{ user_id: 'u1', email: 'client@exemple.invalid', droit_dossier: false }, { user_id: 'u2', email: 'zoe@exemple.invalid', droit_dossier: true }]
    faux.acces = accesLus(acces)
    const premier = render(<DemandesAuClient dossierId="d1" />)
    const carte = await screen.findByRole('listitem', { name: 'Demande « Relevé de décembre »' })
    fireEvent.click(await within(carte).findByRole('button', { name: 'Relancer par e-mail' }))
    expect(within(screen.getByRole('alertdialog')).getAllByRole('option').map((o) => o.textContent)).toContain('client@exemple.invalid')
    premier.unmount()
    faux.caseDossier = true
    render(<DemandesAuClient dossierId="d1" />)
    const carteLevee = await screen.findByRole('listitem', { name: 'Demande « Relevé de décembre »' })
    expect(await screen.findByText(/Un accès sans la case « Dossier » ne se propose pas à la relance par e-mail : il ne lit pas « Mes demandes »\./)).toBeTruthy()
    fireEvent.click(within(carteLevee).getByRole('button', { name: 'Relancer par e-mail' }))
    // Seul l'accès « Dossier » reste : proposé d'office, aucun choix.
    expect(screen.getByRole('alertdialog').textContent).toContain('L’e-mail part à zoe@exemple.invalid')
    expect(within(screen.getByRole('alertdialog')).queryByRole('combobox')).toBeNull()
  })

  it('avant le retour des accès, aucun bouton', async () => {
    leve()
    faux.lecture = lecture([demande({})])
    render(<DemandesAuClient dossierId="d1" />)
    await screen.findByRole('listitem', { name: 'Demande « Relevé de décembre »' })
    expect(faux.accesLus).toBe(1)
    expect(screen.queryByRole('button', { name: 'Relancer par e-mail' })).toBeNull()
  })
})
