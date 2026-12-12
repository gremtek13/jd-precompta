import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PurgeDesConversationsDeLAssistant, PurgeDesEmpreintesAssuranceMaladie } from './PurgesDeMinimisation'
import {
  confirmationDeLaPurge, lireLaPurgeable, purgerLesConversations, purgerLesEmpreintes, type ClientDesPurges, type IssueDeLaPurge, type Purgeable,
  type QuoiPurger,
} from '../../lib/purgesDeMinimisation'

// LES DEUX PURGES DE MINIMISATION, À L'ÉCRAN (RGPD5-Q1 et Q2 (A)) : chaque section lit son compte, ne dit « rien à purger »
// que lu, n'offre le bouton que sur un compte non nul, ne purge qu'après une confirmation qui nomme ce qui part, une fois sous
// deux clics du même rendu, dit ce que la base a retiré, puis relit.

const faux = vi.hoisted(() => ({
  comptes: [] as Purgeable[],
  lectures: [] as [string, string][],
  purges: [] as [string, string][],
  issue: { etat: 'faite', empreintes: 2 } as IssueDeLaPurge,
  porte: null as Promise<void> | null,
  retenue: null as Promise<void> | null,
}))

vi.mock('../../lib/purgesDeMinimisationLecture', () => ({
  lireLaPurgeableDuDossier: async (quoi: string, dossierId: string) => {
    faux.lectures.push([quoi, dossierId])
    if (faux.retenue) await faux.retenue
    return faux.comptes.shift() ?? { etat: 'illisible', message: 'plus de réponse' }
  },
  purgerDuDossier: async (quoi: string, dossierId: string) => {
    faux.purges.push([quoi, dossierId])
    if (faux.porte) await faux.porte
    return faux.issue
  },
}))

let confirmer: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  faux.comptes = []
  faux.lectures = []
  faux.purges = []
  faux.issue = { etat: 'faite', empreintes: 2 }
  faux.porte = null
  faux.retenue = null
  confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
})

afterEach(() => { confirmer.mockRestore() })

function monter(quoi: QuoiPurger) {
  return render(quoi === 'empreintes'
    ? <PurgeDesEmpreintesAssuranceMaladie dossierId="d1" />
    : <PurgeDesConversationsDeLAssistant dossierId="d1" />)
}

const section = (quoi: QuoiPurger) => within(screen.getByTestId(`purge-${quoi}`))

describe('la purge des empreintes des lots (RGPD5-Q1)', () => {
  it('« Chargement… » avant la lecture, ni phrase ni bouton', async () => {
    let relacher: () => void = () => {}
    faux.retenue = new Promise<void>((r) => { relacher = r })
    faux.comptes = [{ etat: 'lu', nombre: 0 }]
    monter('empreintes')
    expect(section('empreintes').getByText('Chargement…')).toBeTruthy()
    expect(section('empreintes').queryByRole('button')).toBeNull()
    expect(section('empreintes').queryByText(/Aucune empreinte/)).toBeNull()
    await act(async () => { relacher() })
    expect(await screen.findByText(/^Aucune empreinte de lot n’est à purger/)).toBeTruthy()
  })

  it('zéro : « rien à purger », sans bouton', async () => {
    faux.comptes = [{ etat: 'lu', nombre: 0 }]
    monter('empreintes')
    expect(await screen.findByText(/^Aucune empreinte de lot n’est à purger/)).toBeTruthy()
    expect(section('empreintes').queryByRole('button')).toBeNull()
    expect(faux.lectures).toEqual([['empreintes', 'd1']])
  })

  it('illisible : dit, sans bouton, jamais zéro', async () => {
    faux.comptes = [{ etat: 'illisible', message: 'Accès refusé à ce dossier.' }]
    monter('empreintes')
    expect(await screen.findByText(/n’a pas pu être lu \(Accès refusé à ce dossier\.\)/)).toBeTruthy()
    expect(section('empreintes').queryByRole('button')).toBeNull()
    expect(section('empreintes').queryByText(/Aucune/)).toBeNull()
  })

  it('un compte non nul : la confirmation nomme ce qui part ; confirmée, la purge part, son issue se dit, le compte se relit', async () => {
    faux.comptes = [{ etat: 'lu', nombre: 2 }, { etat: 'lu', nombre: 2 }, { etat: 'lu', nombre: 0 }]
    monter('empreintes')
    const bouton = await screen.findByRole('button', { name: 'Purger les empreintes' })
    expect(section('empreintes').getByText(/^2 empreintes de lots de télétransmission peuvent être purgées/)).toBeTruthy()
    await act(async () => { fireEvent.click(bouton) })
    expect(confirmer).toHaveBeenCalledWith(confirmationDeLaPurge('empreintes', 2))
    expect(String(confirmer.mock.calls[0][0])).toContain('ne se défait pas')
    expect(faux.purges).toEqual([['empreintes', 'd1']])
    expect(screen.getByRole('status').textContent).toBe('2 empreintes de lots retirées.')
    expect(faux.lectures).toHaveLength(3)
    expect(section('empreintes').getByText(/^Aucune empreinte de lot n’est à purger/)).toBeTruthy()
    expect(section('empreintes').queryByRole('button')).toBeNull()
  })

  // Relecture adverse du 30/11/2026. Rouge avant : la confirmation nommait le compte lu au montage, peut-être la veille, et la
  // purge, qui juge à l'horloge de la base, retirait davantage que ce qu'elle annonçait.
  it('le compte se relit avant la confirmation : elle nomme le compte du moment, et un compte devenu nul ne demande rien', async () => {
    faux.comptes = [{ etat: 'lu', nombre: 2 }, { etat: 'lu', nombre: 5 }, { etat: 'lu', nombre: 0 }]
    faux.issue = { etat: 'faite', empreintes: 5 }
    monter('empreintes')
    const bouton = await screen.findByRole('button', { name: 'Purger les empreintes' })
    await act(async () => { fireEvent.click(bouton) })
    expect(confirmer).toHaveBeenCalledWith(confirmationDeLaPurge('empreintes', 5))
    expect(faux.purges).toEqual([['empreintes', 'd1']])
    cleanup()
    confirmer.mockClear()
    faux.purges = []
    faux.comptes = [{ etat: 'lu', nombre: 2 }, { etat: 'lu', nombre: 0 }]
    monter('empreintes')
    const second = await screen.findByRole('button', { name: 'Purger les empreintes' })
    await act(async () => { fireEvent.click(second) })
    expect(confirmer).not.toHaveBeenCalled()
    expect(faux.purges).toEqual([])
    expect(section('empreintes').getByText(/^Aucune empreinte de lot n’est à purger/)).toBeTruthy()
  })

  it('la confirmation refusée : rien ne part', async () => {
    confirmer.mockReturnValue(false)
    faux.comptes = [{ etat: 'lu', nombre: 2 }, { etat: 'lu', nombre: 2 }]
    monter('empreintes')
    const bouton = await screen.findByRole('button', { name: 'Purger les empreintes' })
    await act(async () => { fireEvent.click(bouton) })
    expect(faux.purges).toEqual([])
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('deux clics du même rendu : une seule purge (le verrou)', async () => {
    let ouvrir: () => void = () => {}
    faux.porte = new Promise<void>((r) => { ouvrir = r })
    faux.comptes = [{ etat: 'lu', nombre: 2 }, { etat: 'lu', nombre: 2 }, { etat: 'lu', nombre: 0 }]
    monter('empreintes')
    const bouton = await screen.findByRole('button', { name: 'Purger les empreintes' })
    await act(async () => { fireEvent.click(bouton); fireEvent.click(bouton) })
    expect(faux.purges).toHaveLength(1)
    await act(async () => { ouvrir() })
    expect(faux.purges).toHaveLength(1)
  })

  it('un refus de la base se dit, en erreur, et le compte se relit', async () => {
    faux.issue = { etat: 'refusee', message: 'Accès refusé à ce dossier.' }
    faux.comptes = [{ etat: 'lu', nombre: 2 }, { etat: 'lu', nombre: 2 }, { etat: 'lu', nombre: 2 }]
    monter('empreintes')
    const bouton = await screen.findByRole('button', { name: 'Purger les empreintes' })
    await act(async () => { fireEvent.click(bouton) })
    const statut = screen.getByRole('status')
    expect(statut.textContent).toBe('La purge n’a pas été faite : Accès refusé à ce dossier.')
    expect(statut.className).toBe('error-text')
    expect(faux.lectures).toHaveLength(3)
  })
})

describe('la purge des conversations de l’assistant (RGPD5-Q2)', () => {
  it('lit son compte par sa fonction, nomme ce qui part et dit ce que la base a retiré', async () => {
    faux.comptes = [{ etat: 'lu', nombre: 3 }, { etat: 'lu', nombre: 3 }, { etat: 'lu', nombre: 0 }]
    faux.issue = { etat: 'faite', conversations: 3, messages: 12 }
    monter('conversations')
    const bouton = await screen.findByRole('button', { name: 'Purger les conversations' })
    expect(faux.lectures).toEqual([['conversations', 'd1']])
    await act(async () => { fireEvent.click(bouton) })
    expect(String(confirmer.mock.calls[0][0])).toContain('3 conversations')
    expect(faux.purges).toEqual([['conversations', 'd1']])
    expect(screen.getByRole('status').textContent).toBe('3 conversations retirées, avec 12 messages.')
  })

  it('zéro : « rien à purger », sans bouton', async () => {
    faux.comptes = [{ etat: 'lu', nombre: 0 }]
    monter('conversations')
    expect(await screen.findByText(/^Aucune conversation n’est à purger/)).toBeTruthy()
    expect(section('conversations').queryByRole('button')).toBeNull()
  })
})

// RELECTURE ADVERSE DU CÂBLAGE (12/12/2026) : une purge partie sans réponse (la connexion coupée) disait « La purge n’a pas été
// faite : La connexion à internet s’est coupée avant la réponse… » — la base a pu purger, la réponse seule s'est perdue. Les
// fonctions du module, réelles, sur un client qui rend l'erreur du navigateur ; la section les montre.
describe('une connexion coupée (12/12/2026)', () => {
  const coupe: ClientDesPurges = {
    rpc: async () => ({ data: null, error: { message: 'TypeError: Load failed', details: '', hint: '', code: '' } }),
  } as unknown as ClientDesPurges

  for (const quoi of ['empreintes', 'conversations'] as const) {
    it(`${quoi} : la purge est peut-être faite, jamais « n’a pas été faite », ni l’anglais du navigateur`, async () => {
      faux.issue = quoi === 'empreintes' ? await purgerLesEmpreintes(coupe, 'd1', true) : await purgerLesConversations(coupe, 'd1', true)
      faux.comptes = [{ etat: 'lu', nombre: 2 }, { etat: 'lu', nombre: 2 }, await lireLaPurgeable(coupe, quoi, 'd1', true)]
      monter(quoi)
      const bouton = await screen.findByRole('button', { name: quoi === 'empreintes' ? 'Purger les empreintes' : 'Purger les conversations' })
      await act(async () => { fireEvent.click(bouton) })
      const statut = screen.getByRole('status').textContent ?? ''
      expect(statut).not.toMatch(/n’a pas été faite|Load failed/)
      expect(statut).toBe('La connexion à internet s’est coupée avant la réponse : la purge est peut-être faite. Rechargez la page une fois '
        + 'le réseau revenu pour relire le compte ; une purge refaite ne retire que ce qui reste.')
      // La relecture qui suit tombe sous la même coupure : une lecture, qui se refait, sans « un enregistrement a peut-être abouti ».
      const section = screen.getByTestId(`purge-${quoi}`).textContent ?? ''
      expect(section).toContain('n’a pas pu être lu (la connexion à internet s’est coupée pendant la lecture : il suffit de relire, ou de recharger la page)')
      expect(section).not.toMatch(/Load failed|enregistrement a peut-être abouti/)
    })
  }
})
