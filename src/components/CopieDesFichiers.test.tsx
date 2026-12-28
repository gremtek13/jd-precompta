import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '../test/ecrans'

// LA CARTE DE LA COPIE DES FICHIERS (INAL6), sur le tableau de bord : le drapeau baissé, rien ne se rend ni ne se lit ;
// levé, le rappel pour l'équipe (CFC-Q3 (A)), les gestes au chef seul, chacun sous un verrou (deux clics dans le même
// `act` : un appel). Le volume se dit avant le clic qui copie, et au-delà du plafond en mémoire, la copie ne part pas
// (CFC-Q1 (B)) ; la copie qui attend son manifeste offre de le recharger (CFC-Q2 (B)).

const etat = vi.hoisted(() => ({ prevue: false, estChef: true }))
const appels = vi.hoisted(() => ({
  copierLesFichiersDuCabinet: vi.fn(), lireLesCopiesDuCabinet: vi.fn(), preparerLaCopie: vi.fn(), attesterLaCopie: vi.fn(),
  lireSiLeCabinetAUnDossier: vi.fn(),
}))
vi.mock('../lib/copieDesFichiers', async (original) => {
  const m = await original<typeof import('../lib/copieDesFichiers')>()
  return { ...m, get COPIE_DES_FICHIERS_PREVUE() { return etat.prevue } }
})
vi.mock('../lib/copieDesFichiersLecture', () => appels)
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ estChef: etat.estChef, monCabinetId: 'cab-1' }) }))

import CopieDesFichiers, { LIBELLE_COPIER, LIBELLE_MANIFESTE, LIBELLE_MESURER } from './CopieDesFichiers'
import { ATTESTATION_COUPEE, ENREGISTREMENT_COUPE, PHRASE_SANS_DOSSIER, PLAFOND_EN_MEMOIRE } from '../lib/copieDesFichiers'
import { COUPURE_AVANT_LA_REPONSE } from '../lib/coupureDuReseau'
import { signalerMajDossiers } from '../lib/signalDesDossiers'
import { champDeFichierAuClavier } from '../test/champDeFichier'

const EN_ATTENTE = {
  id: '0b0b0b0b-0000-4000-8000-0000000000aa', faite_le: '2026-11-10T10:00:00Z', nb_fichiers: 3, empreinte_du_manifeste: 'a'.repeat(64),
  nb_ecarts: 0, nb_manquants: 0, rangee_le: null,
}

beforeEach(() => {
  etat.prevue = true
  etat.estChef = true
  for (const f of Object.values(appels)) f.mockReset()
  appels.lireLesCopiesDuCabinet.mockResolvedValue({ lue: true, derniere: null, derniereAttestee: null, derniereComplete: null })
  appels.lireSiLeCabinetAUnDossier.mockResolvedValue('au_moins_un')
  appels.preparerLaCopie.mockResolvedValue({ ok: true, preparation: { dossiers: 2, fichiers: 3, octets: 1024 * 1024, tailleInconnue: 0 } })
})

describe('la carte de la copie des fichiers', () => {
  it('drapeau baissé : rien ne se rend, rien ne se lit', () => {
    etat.prevue = false
    const { container } = render(<CopieDesFichiers />)
    expect(container.innerHTML).toBe('')
    expect(appels.lireLesCopiesDuCabinet).not.toHaveBeenCalled()
  })

  it('jamais faite : le rappel ; un membre de l’équipe qui n’est pas chef n’a aucun geste, même une copie en attente', async () => {
    etat.estChef = false
    appels.lireLesCopiesDuCabinet.mockResolvedValue({ lue: true, derniere: EN_ATTENTE, derniereAttestee: null, derniereComplete: null })
    render(<CopieDesFichiers />)
    expect(await screen.findByText(/La copie du 10\/11\/2026 attend son manifeste/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: LIBELLE_MESURER })).toBeNull()
    expect(screen.queryByLabelText(LIBELLE_MANIFESTE)).toBeNull()
  })

  it('le volume se dit avant le clic qui copie ; deux clics dans le même act : une seule copie, puis la relecture', async () => {
    let finir: (v: unknown) => void = () => {}
    appels.copierLesFichiersDuCabinet.mockReturnValue(new Promise((r) => { finir = r }))
    render(<CopieDesFichiers />)
    expect(screen.queryByRole('button', { name: LIBELLE_COPIER })).toBeNull()
    const mesurer = await screen.findByRole('button', { name: LIBELLE_MESURER })
    act(() => { fireEvent.click(mesurer); fireEvent.click(mesurer) })
    expect(appels.preparerLaCopie).toHaveBeenCalledTimes(1)
    expect(await screen.findByText(/2 dossiers, 3 fichiers, 1 Mio/)).toBeTruthy()
    const bouton = await screen.findByRole('button', { name: LIBELLE_COPIER })
    act(() => { fireEvent.click(bouton); fireEvent.click(bouton) })
    await waitFor(() => expect(appels.copierLesFichiersDuCabinet).toHaveBeenCalledTimes(1))
    await act(async () => { finir({ ok: false, message: 'Aucune copie, aucun ZIP : les pièces n’ont pas pu être lues en entier.' }) })
    expect((await screen.findByRole('alert')).textContent).toContain('aucun ZIP')
    await waitFor(() => expect(appels.lireLesCopiesDuCabinet).toHaveBeenCalledTimes(2))
  })

  it('sans écriture directe sur le disque, au-delà du plafond en mémoire : dit, et la copie ne part pas', async () => {
    appels.preparerLaCopie.mockResolvedValue({ ok: true, preparation: { dossiers: 1, fichiers: 900, octets: PLAFOND_EN_MEMOIRE + 1, tailleInconnue: 0 } })
    render(<CopieDesFichiers />)
    fireEvent.click(await screen.findByRole('button', { name: LIBELLE_MESURER }))
    expect((await screen.findByRole('alert')).textContent).toContain('la copie ne part pas d’ici')
    expect((screen.getByRole('button', { name: LIBELLE_COPIER }) as HTMLButtonElement).disabled).toBe(true)
  })

  // packs-copie#2 : les bornes du ZIP (4 Gio, 65 535 fichiers, le manifeste compté) se jugent avant le clic, sur le disque aussi.
  describe('les bornes du ZIP jugées avant le clic (packs-copie#2)', () => {
    const avecLeDisque = async (corps: () => Promise<void>) => {
      const w = window as unknown as { showSaveFilePicker?: unknown }
      w.showSaveFilePicker = () => Promise.reject(new Error('non appelé'))
      try { await corps() } finally { delete w.showSaveFilePicker }
    }
    it('sur le disque, au-delà de 4 Gio : dit, et la copie ne part pas', async () => {
      await avecLeDisque(async () => {
        appels.preparerLaCopie.mockResolvedValue({ ok: true, preparation: { dossiers: 1, fichiers: 10, octets: 0xffff_ffff + 1, tailleInconnue: 0 } })
        render(<CopieDesFichiers />)
        fireEvent.click(await screen.findByRole('button', { name: LIBELLE_MESURER }))
        const alerte = (await screen.findByRole('alert')).textContent ?? ''
        expect(alerte).toContain('du plus gros ZIP qu’écrit l’application')
        expect(alerte).toContain('la copie ne part pas d’ici')
        expect((screen.getByRole('button', { name: LIBELLE_COPIER }) as HTMLButtonElement).disabled).toBe(true)
      })
    })
    it('sur le disque, 65 535 fichiers et le manifeste : la borne du nombre se dit, et la copie ne part pas', async () => {
      await avecLeDisque(async () => {
        appels.preparerLaCopie.mockResolvedValue({ ok: true, preparation: { dossiers: 1, fichiers: 65_535, octets: 1024, tailleInconnue: 0 } })
        render(<CopieDesFichiers />)
        fireEvent.click(await screen.findByRole('button', { name: LIBELLE_MESURER }))
        const alerte = (await screen.findByRole('alert')).textContent ?? ''
        expect(alerte).toMatch(/65\s535 fichiers, le plus grand nombre qu’un ZIP sans ZIP64 porte/)
        expect((screen.getByRole('button', { name: LIBELLE_COPIER }) as HTMLButtonElement).disabled).toBe(true)
      })
    })
    it('sur le disque, 65 534 fichiers et le manifeste entrent : la copie part', async () => {
      await avecLeDisque(async () => {
        appels.preparerLaCopie.mockResolvedValue({ ok: true, preparation: { dossiers: 1, fichiers: 65_534, octets: 1024, tailleInconnue: 0 } })
        render(<CopieDesFichiers />)
        fireEvent.click(await screen.findByRole('button', { name: LIBELLE_MESURER }))
        expect((await screen.findByRole('button', { name: LIBELLE_COPIER }) as HTMLButtonElement).disabled).toBe(false)
        expect(screen.queryByRole('alert')).toBeNull()
      })
    })
  })

  it('une copie avec un écart le dit ; puis elle attend son manifeste', async () => {
    appels.copierLesFichiersDuCabinet.mockResolvedValue({ ok: true, bilan: {
      copieId: EN_ATTENTE.id, dossiers: 1, fichiers: 3, verifies: 1, ecarts: 1, nonVerifies: 1, manquants: 0, octets: 10, octetsDuZip: 400,
      repartition: ['A : 3 fichier(s)'], enregistrementRefuse: null,
    } })
    render(<CopieDesFichiers />)
    fireEvent.click(await screen.findByRole('button', { name: LIBELLE_MESURER }))
    fireEvent.click(await screen.findByRole('button', { name: LIBELLE_COPIER }))
    expect(await screen.findByText(/1 écart d’empreinte et 0 fichier manquant/)).toBeTruthy()
    expect(screen.getByText('A : 3 fichier(s)')).toBeTruthy()
    expect(screen.getByText(/recharger son MANIFESTE.txt : la copie ne compte qu’alors/)).toBeTruthy()
  })

  // Relecture adverse du 12/12/2026 : la réponse de l'enregistrement, ou de l'attestation, perdue par une connexion coupée se
  // disait « la copie ne s’est pas enregistrée : » suivi de « un enregistrement a peut-être abouti » ; l'issue est inconnue.
  it('l’enregistrement coupé par le réseau : l’issue inconnue, jamais « ne s’est pas enregistrée »', async () => {
    appels.copierLesFichiersDuCabinet.mockResolvedValue({ ok: true, bilan: {
      copieId: EN_ATTENTE.id, dossiers: 1, fichiers: 3, verifies: 3, ecarts: 0, nonVerifies: 0, manquants: 0, octets: 10, octetsDuZip: 400,
      repartition: ['A : 3 fichier(s)'], enregistrementRefuse: COUPURE_AVANT_LA_REPONSE,
    } })
    render(<CopieDesFichiers />)
    fireEvent.click(await screen.findByRole('button', { name: LIBELLE_MESURER }))
    fireEvent.click(await screen.findByRole('button', { name: LIBELLE_COPIER }))
    expect(await screen.findByText(ENREGISTREMENT_COUPE)).toBeTruthy()
    expect(screen.queryByText(/ne s’est pas enregistrée/)).toBeNull()
  })

  it('l’attestation coupée par le réseau : l’issue inconnue, dite', async () => {
    appels.lireLesCopiesDuCabinet.mockResolvedValue({ lue: true, derniere: EN_ATTENTE, derniereAttestee: null, derniereComplete: null })
    appels.attesterLaCopie.mockResolvedValue({ ok: false, message: COUPURE_AVANT_LA_REPONSE })
    render(<CopieDesFichiers />)
    const champ = await screen.findByLabelText(LIBELLE_MANIFESTE)
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['x'], 'MANIFESTE.txt', { type: 'text/plain' })] } }) })
    expect((await screen.findByRole('alert')).textContent).toBe(ATTESTATION_COUPEE)
  })

  // LE MANIFESTE AU CLAVIER (25/12/2026) : le champ, caché par `hidden`, ne s'atteignait pas par Tab. Il reste dans le parcours,
  // nommé par son bouton, et se désactive pendant l'attestation.
  it('le champ du manifeste s’atteint au clavier, nommé par son bouton, et se désactive pendant l’attestation', async () => {
    appels.lireLesCopiesDuCabinet.mockResolvedValue({ lue: true, derniere: EN_ATTENTE, derniereAttestee: null, derniereComplete: null })
    let finir: (v: unknown) => void = () => {}
    appels.attesterLaCopie.mockReturnValue(new Promise((r) => { finir = r }))
    render(<CopieDesFichiers />)
    await screen.findByLabelText(LIBELLE_MANIFESTE)
    const champ = champDeFichierAuClavier(LIBELLE_MANIFESTE)
    expect(champ.accept).toBe('.txt,text/plain')
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['x'], 'MANIFESTE.txt', { type: 'text/plain' })] } }) })
    expect((screen.getByLabelText(LIBELLE_MANIFESTE) as HTMLInputElement).disabled).toBe(true)
    await act(async () => { finir({ ok: false, message: 'Ce manifeste est celui d’une autre copie.' }) })
    expect((await screen.findByRole('alert')).textContent).toContain('d’une autre copie')
  })

  it('le manifeste rechargé : attesté sous verrou, le refus dit', async () => {
    appels.lireLesCopiesDuCabinet.mockResolvedValue({ lue: true, derniere: EN_ATTENTE, derniereAttestee: null, derniereComplete: null })
    appels.attesterLaCopie.mockResolvedValue({ ok: false, message: 'Ce manifeste est celui d’une autre copie.' })
    render(<CopieDesFichiers />)
    const champ = await screen.findByLabelText(LIBELLE_MANIFESTE)
    const fichier = new File(['x'], 'MANIFESTE.txt', { type: 'text/plain' })
    await act(async () => { fireEvent.change(champ, { target: { files: [fichier] } }) })
    expect(appels.attesterLaCopie).toHaveBeenCalledWith('cab-1', EN_ATTENTE, fichier)
    expect((await screen.findByRole('alert')).textContent).toContain('d’une autre copie')
  })

  it('le manifeste d’une copie incomplète, reconnu : la carte ne dit pas « attestée » seul, elle dit ce qui manque', async () => {
    const incomplete = { ...EN_ATTENTE, nb_ecarts: 1, nb_manquants: 2 }
    appels.lireLesCopiesDuCabinet.mockResolvedValue({ lue: true, derniere: incomplete, derniereAttestee: null, derniereComplete: null })
    appels.attesterLaCopie.mockResolvedValue({ ok: true })
    render(<CopieDesFichiers />)
    const champ = await screen.findByLabelText(LIBELLE_MANIFESTE)
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['x'], 'MANIFESTE.txt', { type: 'text/plain' })] } }) })
    const dit = (await screen.findByText(/Manifeste reconnu/)).textContent ?? ''
    expect(dit).toContain('1 écart')
    expect(dit).toContain('2 fichiers manquants')
    expect(dit).toContain('ne compte pas comme une copie complète')
  })
})

// NEUF3-Q2 (A), 02/12/2026 : le premier jour d'un cabinet neuf. Sans AUCUN dossier, archivés compris, lus en entier par le
// chef, le rappel se tait et « Mesurer » aussi ; partielle, refusée ou pas encore revenue, la lecture ne prouve rien et le
// rappel reste ; un membre de l'équipe ne voit pas tous les dossiers : rien ne se lit pour lui, le rappel reste.
describe('la carte de la copie des fichiers d’un cabinet sans dossier (NEUF3-Q2)', () => {
  const ALERTE = /Aucune copie complète des fichiers des dossiers/

  it('aucun dossier, lus en entier : le rappel se tait, sans pastille ni « Mesurer »', async () => {
    appels.lireSiLeCabinetAUnDossier.mockResolvedValue('aucun')
    const { container } = render(<CopieDesFichiers />)
    expect(await screen.findByText(PHRASE_SANS_DOSSIER)).toBeTruthy()
    expect(screen.queryByText(ALERTE)).toBeNull()
    expect(screen.queryByRole('button', { name: LIBELLE_MESURER })).toBeNull()
    expect(container.querySelector('.check-dot')).toBeNull()
    expect(container.querySelector('.avis-rib-attente')).toBeNull()
    expect(appels.lireSiLeCabinetAUnDossier).toHaveBeenCalledWith('cab-1')
  })

  it('lecture partielle ou refusée (inconnus) : le rappel reste, avec ses gestes', async () => {
    appels.lireSiLeCabinetAUnDossier.mockResolvedValue('inconnus')
    render(<CopieDesFichiers />)
    expect(await screen.findByText(ALERTE)).toBeTruthy()
    await waitFor(() => expect(appels.lireSiLeCabinetAUnDossier).toHaveBeenCalledTimes(1))
    expect(screen.queryByText(PHRASE_SANS_DOSSIER)).toBeNull()
    expect(screen.getByRole('button', { name: LIBELLE_MESURER })).toBeTruthy()
  })

  it('pas encore revenue : le rappel reste', async () => {
    appels.lireSiLeCabinetAUnDossier.mockReturnValue(new Promise(() => {}))
    render(<CopieDesFichiers />)
    expect(await screen.findByText(ALERTE)).toBeTruthy()
    expect(screen.queryByText(PHRASE_SANS_DOSSIER)).toBeNull()
  })

  it('un membre de l’équipe qui n’est pas chef : rien ne se lit des dossiers, le rappel reste', async () => {
    etat.estChef = false
    appels.lireSiLeCabinetAUnDossier.mockResolvedValue('aucun')
    render(<CopieDesFichiers />)
    expect(await screen.findByText(ALERTE)).toBeTruthy()
    expect(appels.lireSiLeCabinetAUnDossier).not.toHaveBeenCalled()
  })

  it('un dossier créé depuis le tableau de bord : relue sur signal, le rappel revient', async () => {
    appels.lireSiLeCabinetAUnDossier.mockResolvedValue('aucun')
    render(<CopieDesFichiers />)
    expect(await screen.findByText(PHRASE_SANS_DOSSIER)).toBeTruthy()
    appels.lireSiLeCabinetAUnDossier.mockResolvedValue('au_moins_un')
    await act(async () => { signalerMajDossiers() })
    expect(await screen.findByText(ALERTE)).toBeTruthy()
    expect(appels.lireSiLeCabinetAUnDossier).toHaveBeenCalledTimes(2)
  })

  it('le drapeau baissé : la lecture des dossiers ne part pas non plus', () => {
    etat.prevue = false
    render(<CopieDesFichiers />)
    expect(appels.lireSiLeCabinetAUnDossier).not.toHaveBeenCalled()
  })
})
