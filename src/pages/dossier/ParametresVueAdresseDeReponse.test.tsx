import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ParametresVue from './ParametresVue'
import { motsDuCabinet } from '../../lib/espaceVentes'
import { LIBELLE_ADRESSE_DE_REPONSE_PARAMETRES, LIBELLE_ADRESSE_DE_REPONSE_PARAMETRES_CLIENT } from '../../lib/droitsAcces'
import { REFUS_DE_L_ADRESSE_DE_REPONSE } from '../../lib/adresseDeReponse'
import { phraseDeLAdresseDeReponse } from '../../lib/parametresFacturationVue'
import type { AccesDuDossier } from '../../lib/auteursVentes'
import { versionParametres } from '../../test/parametresFacturation'
import type { ParametresFacturation } from '../../lib/types'

// L'ADRESSE DE RÉPONSE DES E-MAILS DANS LE FORMULAIRE DES PARAMÈTRES (MAIL-REPONSE-Q1 (A)), au cabinet et au client « Ventes »,
// sous un faux client qui applique les filtres. Le drapeau `ADRESSE_DE_REPONSE_PREVUE` joué dans ses deux états (un accesseur) :
//  1. baissé : ni champ, ni ligne dans la carte, et ce qui part est la saisie d'hier, à l'octet — la clé ne part pas ;
//  2. levé, la colonne lue : la carte la dit, le champ part de la courante sous le libellé de l'espace et sa phrase, son refus se
//     dit avant le clic (« Enregistrer » grisé, rien ne part), un changement de la seule adresse s'enregistre, vide part nul ;
//  3. levé, la colonne NON lue (la ligne lue ne la porte pas) : ni champ, ni clé — la base reprend l'adresse remplacée ;
//  4. levé, sans aucune version : le champ offert vide, la clé nulle avec les propositions.
// Aucune donnée réelle ; les adresses sont du domaine réservé `example.test`.

const etat = vi.hoisted(() => ({ prevue: false }))
vi.mock('../../lib/adresseDeReponse', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../lib/adresseDeReponse')>()
  return { ...m, get ADRESSE_DE_REPONSE_PREVUE() { return etat.prevue } }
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
        if (nom !== 'enregistrer_parametres_facturation') throw new Error(`Fonction non attendue : ${nom}`)
        const p = params.p_parametres as Record<string, unknown>
        const ecrite = {
          id: `v${faux.versions.length + 1}`, dossier_id: params.p_dossier_id, ...p, rib_etat: null, rib_confirme_par: null,
          rib_confirme_le: null, remplace_id: params.p_remplace_id, auteur: 'u-moi', cree_le: '2027-11-20T10:00:00Z',
        }
        faux.versions = [...faux.versions, ecrite]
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

// La courante, sans la colonne (la base d'aujourd'hui) ou avec elle (la migration appliquée).
const SANS_COLONNE: ParametresFacturation = versionParametres({ id: 'v1', escompte: 'Pas d’escompte.' })
const AVEC_ADRESSE: ParametresFacturation = { ...SANS_COLONNE, adresse_de_reponse: 'praticien@example.test' }
// Les neuf clés d'hier, dans leur ordre : ce qui part le drapeau baissé.
const CLES_D_HIER = ['delai_paiement_jours', 'moyen_prefere', 'escompte', 'penalites', 'mentions_complementaires', 'pied_de_page', 'iban', 'bic', 'titulaire_compte']

const libelle = (espace: Espace) => (espace === 'client' ? LIBELLE_ADRESSE_DE_REPONSE_PARAMETRES_CLIENT : LIBELLE_ADRESSE_DE_REPONSE_PARAMETRES)
const fenetre = () => screen.getByRole('dialog')
const champ = (l: string | RegExp) => within(fenetre()).getByLabelText(l) as HTMLInputElement
const saisir = (l: string | RegExp, valeur: string) => fireEvent.change(champ(l), { target: { value: valeur } })
const enregistrer = () => within(fenetre()).getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement
const parti = () => faux.rpcs[0].params.p_parametres as Record<string, unknown>

async function ouvrir(espace: Espace, geste = 'Modifier les paramètres') {
  monter(espace)
  fireEvent.click(await screen.findByRole('button', { name: geste }))
}

beforeEach(() => {
  etat.prevue = false
  faux.versions = [{ ...SANS_COLONNE }]
  faux.rpcs = []
})

describe.each(['cabinet', 'client'] as const)('L’adresse de réponse — drapeau baissé (%s)', (espace) => {
  it('ni champ ni ligne dans la carte ; ce qui part est la saisie d’hier, sans la clé', async () => {
    await ouvrir(espace)
    expect(screen.queryByText(/Adresse de réponse/)).toBeNull()
    expect(within(fenetre()).queryByLabelText(libelle(espace))).toBeNull()
    saisir(/^Délai de paiement/, '12')
    await act(async () => { fireEvent.click(enregistrer()) })
    expect(faux.rpcs).toHaveLength(1)
    expect(Object.keys(parti())).toEqual(CLES_D_HIER)
  })

  it('même si la ligne lue portait la colonne : rien n’en est dit, rien n’en part', async () => {
    faux.versions = [{ ...AVEC_ADRESSE }]
    await ouvrir(espace)
    expect(screen.queryByText(/Adresse de réponse/)).toBeNull()
    saisir(/^Délai de paiement/, '12')
    await act(async () => { fireEvent.click(enregistrer()) })
    expect(Object.keys(parti())).toEqual(CLES_D_HIER)
  })
})

describe.each(['cabinet', 'client'] as const)('L’adresse de réponse — drapeau levé, la colonne lue (%s)', (espace) => {
  beforeEach(() => {
    etat.prevue = true
    faux.versions = [{ ...AVEC_ADRESSE }]
  })

  it('la carte la dit ; le champ part de la courante, sous le libellé de l’espace et sa phrase', async () => {
    monter(espace)
    const carte = within(await screen.findByLabelText('Adresse de réponse des e-mails'))
    expect(carte.getByText('praticien@example.test')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier les paramètres' }))
    expect(champ(libelle(espace)).value).toBe('praticien@example.test')
    expect(champ(libelle(espace)).getAttribute('type') ?? 'text').toBe('text')
    expect(champ(libelle(espace)).hasAttribute('required')).toBe(false)
    expect(within(fenetre()).getByText(phraseDeLAdresseDeReponse(espace))).toBeTruthy()
    expect(enregistrer().disabled).toBe(true)
    if (espace === 'client') expect(motsDuCabinet(document.body.textContent ?? '')).toEqual([])
  })

  it('le refus du module se dit avant le clic, grise « Enregistrer », et rien ne part', async () => {
    await ouvrir(espace)
    saisir(libelle(espace), 'a@example.test, b@example.test')
    expect(within(fenetre()).getByText(REFUS_DE_L_ADRESSE_DE_REPONSE)).toBeTruthy()
    expect(enregistrer().disabled).toBe(true)
    fireEvent.click(enregistrer())
    expect(faux.rpcs).toEqual([])
    // Dans l'ordre de la base : un refus d'un rang d'hier passe devant celui de l'adresse, au dixième.
    saisir(/^Délai de paiement/, '61')
    expect(within(fenetre()).getByText('Le délai de paiement est un nombre entier de jours, de 0 à 60.')).toBeTruthy()
    expect(within(fenetre()).queryByText(REFUS_DE_L_ADRESSE_DE_REPONSE)).toBeNull()
  })

  it('l’adresse seule changée s’enregistre : la clé part, bords retirés, avec la saisie d’hier', async () => {
    await ouvrir(espace)
    saisir(libelle(espace), '  secretariat@example.test ')
    expect(enregistrer().disabled).toBe(false)
    await act(async () => { fireEvent.click(enregistrer()) })
    expect(faux.rpcs).toHaveLength(1)
    expect(Object.keys(parti())).toEqual([...CLES_D_HIER, 'adresse_de_reponse'])
    expect(parti().adresse_de_reponse).toBe('secretariat@example.test')
    expect(await screen.findByText('secretariat@example.test')).toBeTruthy()
  })

  it('vidée, elle part nulle : aucune adresse, et la carte dit « Aucune »', async () => {
    await ouvrir(espace)
    saisir(libelle(espace), '   ')
    expect(within(fenetre()).queryByText(REFUS_DE_L_ADRESSE_DE_REPONSE)).toBeNull()
    await act(async () => { fireEvent.click(enregistrer()) })
    expect(parti().adresse_de_reponse).toBeNull()
    expect(within(await screen.findByLabelText('Adresse de réponse des e-mails')).getByText('Aucune')).toBeTruthy()
  })
})

describe('L’adresse de réponse — drapeau levé, d’autres cas', () => {
  beforeEach(() => { etat.prevue = true })

  it('la colonne non lue : ni ligne, ni champ, ni clé — la base reprend l’adresse de la version remplacée', async () => {
    faux.versions = [{ ...SANS_COLONNE }]
    await ouvrir('cabinet')
    expect(screen.queryByText(/Adresse de réponse/)).toBeNull()
    saisir(/^Délai de paiement/, '12')
    await act(async () => { fireEvent.click(enregistrer()) })
    expect(Object.keys(parti())).toEqual(CLES_D_HIER)
  })

  it('sans aucune version : le champ offert vide, la clé nulle avec les propositions', async () => {
    faux.versions = []
    await ouvrir('client', 'Renseigner les paramètres')
    expect(champ(LIBELLE_ADRESSE_DE_REPONSE_PARAMETRES_CLIENT).value).toBe('')
    await act(async () => { fireEvent.click(enregistrer()) })
    expect(faux.rpcs).toHaveLength(1)
    expect(parti()).toMatchObject({ delai_paiement_jours: 30, adresse_de_reponse: null })
  })

  it('l’historique nomme le changement de l’adresse', async () => {
    faux.versions = [
      { ...AVEC_ADRESSE },
      { ...AVEC_ADRESSE, id: 'v2', remplace_id: 'v1', adresse_de_reponse: 'autre@example.test', cree_le: '2027-10-02T09:00:00Z' },
    ]
    monter('cabinet')
    expect(await screen.findByText('Historique')).toBeTruthy()
    expect(screen.getAllByText(/Adresse de réponse des e-mails/).length).toBeGreaterThan(1)
  })
})
