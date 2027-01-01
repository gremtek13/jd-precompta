import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ParametresVue from './ParametresVue'
import { motsDuCabinet } from '../../lib/espaceVentes'
import { CONFIRMATION_DE_L_ADRESSE } from '../../lib/adresseDeReponseConfirmee'
import type { AccesDuDossier } from '../../lib/auteursVentes'
import { versionParametres } from '../../test/parametresFacturation'
import type { ParametresFacturation } from '../../lib/types'

// L'ADRESSE DE RÉPONSE PROPOSÉE PAR LE CLIENT, CONFIRMÉE PAR LE CABINET (MAIL-REPONSE-Q2 (C), la préparée 66), à l'écran des
// paramètres, sous un faux client qui applique les filtres. Le drapeau `ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE` joué dans ses deux
// états (un accesseur), celui de 323 levé (il l'est en production) :
//  1. baissé : la carte dit l'adresse comme hier — ni pastille, ni phrase, ni « Confirmer l'adresse » —, même sur une version
//     qui porte l'état « proposee » ;
//  2. levé, une adresse proposée : la pastille et la phrase aux deux espaces, l'adresse en vigueur nommée ; « Confirmer
//     l'adresse » au cabinet seul, dont la confirmation nomme l'adresse et ce que le geste change, puis la fonction de la base ;
//  3. levé, une adresse confirmée : rien de plus qu'hier.
// Aucune donnée réelle ; les adresses sont du domaine réservé `example.test`.

const etat = vi.hoisted(() => ({ prevue: false }))
vi.mock('../../lib/adresseDeReponseConfirmee', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../lib/adresseDeReponseConfirmee')>()
  return { ...m, get ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE() { return etat.prevue } }
})

const faux = vi.hoisted(() => ({
  versions: [] as Record<string, unknown>[],
  rpcs: [] as { nom: string; params: Record<string, unknown> }[],
}))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq } = await import('../../test/filtresPostgrest')
  type Predicat = (ligne: Record<string, unknown>) => boolean
  return {
    supabase: {
      rpc: async (nom: string, params: Record<string, unknown>) => {
        faux.rpcs.push({ nom, params })
        if (nom !== 'confirmer_adresse_de_reponse') throw new Error(`Fonction non attendue : ${nom}`)
        const version = faux.versions.find((v) => v.id === params.p_version_id)
        if (!version) return { data: null, error: { code: 'P0002', message: 'Version des paramètres de facturation introuvable dans ce dossier.' } }
        const ecrite = { ...version, adresse_de_reponse_etat: 'confirmee', adresse_de_reponse_confirmee_par: 'u-moi', adresse_de_reponse_confirmee_le: '2027-11-20T10:00:00Z' }
        faux.versions = faux.versions.map((v) => (v.id === version.id ? ecrite : v))
        return { data: ecrite, error: null }
      },
      from: (table: string) => {
        if (table !== 'parametres_facturation') throw new Error(`Table non attendue dans ce test : ${table}`)
        const predicats: Predicat[] = []
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        const c: Record<string, unknown> = {}
        Object.assign(c, {
          select: () => c,
          eq: (colonne: string, valeur: unknown) => { predicats.push(predicatEq(colonne, valeur)); return c },
          order: () => c,
          range: (d: number, f: number) => { debut = d; fin = f; return c },
          then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => Promise.resolve().then(() => {
            const toutes = filtrer(faux.versions, predicats)
            return { data: toutes.slice(debut, Math.min(fin + 1, toutes.length)), error: null, count: toutes.length }
          }).then(suite, echec),
        })
        return c
      },
    },
  }
})

const ACCES_LUS: AccesDuDossier = { etat: 'lus', comptes: ['u-client'] }
type Espace = 'cabinet' | 'client'
const monter = (espace: Espace) => render(espace === 'client'
  ? <ParametresVue espace="client" dossierId="d1" />
  : <ParametresVue espace="cabinet" acces={ACCES_LUS} dossierId="d1" />)

// La chaîne : le cabinet a posé une adresse (confirmée), le client l'a changée (proposée).
const V1: ParametresFacturation = versionParametres({
  id: 'v1', adresse_de_reponse: 'cabinet@example.test', adresse_de_reponse_etat: 'confirmee', adresse_de_reponse_posee_par: 'u-cabinet',
  adresse_de_reponse_confirmee_par: 'u-cabinet', adresse_de_reponse_confirmee_le: '2027-10-01T09:00:00Z',
})
const V2: ParametresFacturation = versionParametres({
  id: 'v2', remplace_id: 'v1', auteur: 'u-client', cree_le: '2027-11-02T09:00:00Z', adresse_de_reponse: 'praticien@example.test',
  adresse_de_reponse_etat: 'proposee', adresse_de_reponse_posee_par: 'u-client', adresse_de_reponse_confirmee_par: null,
  adresse_de_reponse_confirmee_le: null,
})
const PHRASE = 'Proposée : elle ne vaut que pour les e-mails du compte qui l’a posée, tant que le cabinet ne l’a pas confirmée. '
  + 'Les factures, les devis et les relances de factures des autres comptes répondent en attendant à cabinet@example.test.'

beforeEach(() => {
  etat.prevue = false
  faux.versions = [{ ...V1 }, { ...V2 }]
  faux.rpcs = []
})

describe.each(['cabinet', 'client'] as const)('L’adresse proposée — drapeau baissé (%s)', (espace) => {
  it('la carte dit l’adresse comme hier : ni pastille, ni phrase, ni geste', async () => {
    monter(espace)
    const carte = within(await screen.findByLabelText('Adresse de réponse des e-mails'))
    expect(carte.getByText('praticien@example.test')).toBeTruthy()
    expect(screen.queryByText('Proposée')).toBeNull()
    expect(screen.queryByText(/^Proposée : /)).toBeNull()
    expect(screen.queryByRole('button', { name: CONFIRMATION_DE_L_ADRESSE.bouton })).toBeNull()
  })
})

describe.each(['cabinet', 'client'] as const)('L’adresse proposée — drapeau levé (%s)', (espace) => {
  beforeEach(() => { etat.prevue = true })

  it('la pastille et la phrase, qui nomme l’adresse en vigueur ; le geste au cabinet seul', async () => {
    monter(espace)
    const carte = within(await screen.findByLabelText('Adresse de réponse des e-mails'))
    expect(carte.getByText('Proposée')).toBeTruthy()
    expect(screen.getByText(PHRASE)).toBeTruthy()
    const bouton = screen.queryByRole('button', { name: CONFIRMATION_DE_L_ADRESSE.bouton })
    expect(bouton !== null).toBe(espace === 'cabinet')
    if (espace === 'client') expect(motsDuCabinet(document.body.textContent ?? '')).toEqual([])
  })

  it('une adresse confirmée : ni pastille, ni phrase, ni geste', async () => {
    faux.versions = [{ ...V1 }]
    monter(espace)
    await screen.findByLabelText('Adresse de réponse des e-mails')
    expect(screen.queryByText('Proposée')).toBeNull()
    expect(screen.queryByText(/^Proposée : /)).toBeNull()
    expect(screen.queryByRole('button', { name: CONFIRMATION_DE_L_ADRESSE.bouton })).toBeNull()
  })
})

describe('L’adresse proposée — la confirmation du cabinet, drapeau levé', () => {
  beforeEach(() => { etat.prevue = true })

  it('nomme l’adresse et ce que le geste change, part par la fonction de la base, puis la carte se relit', async () => {
    monter('cabinet')
    fireEvent.click(await screen.findByRole('button', { name: CONFIRMATION_DE_L_ADRESSE.bouton }))
    const fenetre = within(screen.getByRole('alertdialog'))
    expect(fenetre.getByText(CONFIRMATION_DE_L_ADRESSE.titre)).toBeTruthy()
    expect(fenetre.getByText('praticien@example.test')).toBeTruthy()
    expect(fenetre.getByText(CONFIRMATION_DE_L_ADRESSE.fait)).toBeTruthy()
    expect(fenetre.getByText(CONFIRMATION_DE_L_ADRESSE.conseil)).toBeTruthy()
    const confirmer = fenetre.getByRole('button', { name: CONFIRMATION_DE_L_ADRESSE.bouton }) as HTMLButtonElement
    expect(confirmer.disabled).toBe(false)
    await act(async () => { fireEvent.click(confirmer); fireEvent.click(confirmer) })
    expect(faux.rpcs).toEqual([{ nom: 'confirmer_adresse_de_reponse', params: { p_dossier_id: 'd1', p_version_id: 'v2' } }])
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    await waitFor(() => expect(screen.queryByText('Proposée')).toBeNull())
    expect(screen.getByText('Adresse de réponse confirmée.')).toBeTruthy()
  })
})
