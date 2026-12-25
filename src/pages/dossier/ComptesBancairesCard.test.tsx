import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../../test/ecrans'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import type { LectureDeLaFiche } from '../../lib/ficheDesComptesBancairesLecture'
import type { CompteDuReleve } from '../../lib/importParCompte'
import { COUPURE_AVANT_LA_REPONSE } from '../../lib/coupureDuReseau'
import { messageErreur } from '../../lib/messageErreur'

// LA CARTE « COMPTES BANCAIRES » (ligne 26.6, MCB6) : ce qu'aucun calcul pur ne voit — le drapeau `COMPTES_BANCAIRES_PREVUS`
// joué dans ses deux états par un accesseur (baissé, la carte ne rend ni ne lit rien), « Chargement… » avant la lecture,
// l'absence de tout geste sur une lecture illisible, le refus dit avant le clic, la confirmation qui nomme ce qui se fige, le
// verrou (deux clics du même `act`, un seul appel), la relecture après le geste, le champ figé. Données FICTIVES.

const etat = vi.hoisted(() => ({ prevue: false }))
const appels = vi.hoisted(() => ({ lire: vi.fn(), creer: vi.fn(), corriger: vi.fn(), retirer: vi.fn() }))

vi.mock('../../lib/comptesBancaires', async (original) => {
  const reel = await original<typeof import('../../lib/comptesBancaires')>()
  return { ...reel, get COMPTES_BANCAIRES_PREVUS() { return etat.prevue } }
})
// COMPTEPROPRE-Q1 (recommandation (A), pas tranchée), `AVIS_DU_512_PROPRE_A_LA_CREATION_PREVU` BAISSÉ : ses deux états par l'accesseur.
const avisDu512 = vi.hoisted(() => ({ leve: null as boolean | null }))
vi.mock('../../lib/ficheDesComptesBancaires', async (original) => {
  const reel = await original<typeof import('../../lib/ficheDesComptesBancaires')>()
  return { ...reel, get AVIS_DU_512_PROPRE_A_LA_CREATION_PREVU() { return avisDu512.leve ?? reel.AVIS_DU_512_PROPRE_A_LA_CREATION_PREVU } }
})
// Le solde d'ouverture d'un compte ajouté (la préparée 69), drapeau baissé : `sans_objet`, la carte d'hier (son test à part,
// ComptesBancairesCardSoldeDOuverture.test.tsx).
vi.mock('../../lib/soldeDOuvertureLecture', () => ({
  lireLesSoldesDOuverture: (dossierId: string) => Promise.resolve({ dossierId, etat: 'sans_objet' }),
  ecrireLeSoldeDOuverture: () => Promise.resolve({ ok: false, message: 'drapeau baissé' }),
}))
vi.mock('../../lib/ficheDesComptesBancairesLecture', () => ({
  lireLaFiche: appels.lire, creerLeCompte: appels.creer, corrigerLeCompte: appels.corriger, retirerLeCompte: appels.retirer,
}))

import ComptesBancairesCard from './ComptesBancairesCard'

const PRINCIPAL: CompteDuReleve = { id: 'cb-p', libelle: 'Compte principal', principal: true, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: null, clos_le: null }
const SECOND: CompteDuReleve = { id: 'cb-2', libelle: 'Compte pro 2', principal: false, fin_d_identifiant: '4567', compte: '512100', compte_propre_depuis: '2026-01-01', ouvert_le: '2025-03-01', clos_le: null }
// Un compte créé par erreur : ni mouvement, ni relevé, ni écriture d'ouverture.
const ERREUR: CompteDuReleve = { id: 'cb-3', libelle: 'Compte en trop', principal: false, fin_d_identifiant: null, compte: '512200', compte_propre_depuis: '2027-01-01', ouvert_le: '2026-05-01', clos_le: null }

function lue(comptes: CompteDuReleve[], dossierId = 'd1', exercices: Extract<LectureDeLaFiche, { etat: 'lue' }>['exercices'] = { etat: 'lus', annees: [] }): LectureDeLaFiche {
  return {
    dossierId, etat: 'lue', comptes, exercices,
    usages: new Map([
      ['cb-p', { mouvements: 12, releves: 2, ouvertures: 0, soldesDOuverture: 0, premiere: '2025-01-02', derniere: '2026-03-01' }],
      ['cb-2', { mouvements: 3, releves: 1, ouvertures: 0, soldesDOuverture: 0, premiere: '2025-03-04', derniere: '2026-02-10' }],
    ]),
  }
}

const monter = (dossierId = 'd1') => render(<ComptesBancairesCard dossierId={dossierId} plan={PLAN_PAR_DEFAUT} mode="tresorerie" />)
const carte = () => screen.getByTestId('comptes-bancaires')
const bouton = (nom: string | RegExp) => within(carte()).getByRole('button', { name: nom }) as HTMLButtonElement

beforeEach(() => {
  etat.prevue = true
  appels.lire.mockReset().mockResolvedValue(lue([PRINCIPAL, SECOND]))
  appels.creer.mockReset().mockResolvedValue({ ok: true })
  appels.corriger.mockReset().mockResolvedValue({ ok: true })
  appels.retirer.mockReset().mockResolvedValue({ ok: true })
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})
afterEach(() => {
  etat.prevue = false
  avisDu512.leve = null
  vi.restoreAllMocks()
})

describe('le drapeau de la carte', () => {
  it('baissé : elle ne rend rien et ne lit rien (l’état d’avant)', () => {
    etat.prevue = false
    const { container } = monter()
    expect(container.querySelector('[data-testid="comptes-bancaires"]')).toBeNull()
    expect(appels.lire).not.toHaveBeenCalled()
  })

  it('levé : « Chargement… » avant la lecture, puis chaque compte, son 512 et ce que la base permet encore', async () => {
    let rendre: (l: LectureDeLaFiche) => void = () => {}
    appels.lire.mockReturnValue(new Promise<LectureDeLaFiche>((r) => { rendre = r }))
    monter()
    expect(within(carte()).getByText('Chargement…')).toBeDefined()
    expect(within(carte()).queryByRole('button')).toBeNull()
    await act(async () => { rendre(lue([PRINCIPAL, SECOND])) })
    const second = screen.getByTestId('compte-bancaire-cb-2')
    expect(second.textContent).toContain('au 512100 depuis le 01/01/2026 (avant, au 512000 du compte principal)')
    expect(second.textContent).toContain('Identifiant •••• 4567')
    expect(second.textContent).toContain('son compte du plan et la date depuis laquelle il le tient ne changent plus')
    expect(screen.getByTestId('compte-bancaire-cb-p').textContent).toContain('au 512000, le compte de banque du plan')
  })
})

describe('une lecture illisible', () => {
  it('se dit, et n’offre aucun geste', async () => {
    appels.lire.mockResolvedValue({ dossierId: 'd1', etat: 'illisible', motif: 'les mouvements du relevé : lecture incomplète' })
    monter()
    expect((await within(carte()).findByRole('alert')).textContent).toContain('les mouvements du relevé : lecture incomplète')
    expect(within(carte()).queryByRole('button')).toBeNull()
  })
})

describe('créer un compte', () => {
  it('le refus se dit avant le clic ; la confirmation nomme ce qui se figera ; un seul appel pour deux clics ; la relecture suit', async () => {
    monter()
    fireEvent.click(await within(carte()).findByRole('button', { name: 'Ajouter un compte bancaire' }))
    expect((screen.getByLabelText(/^Son compte du plan/) as HTMLInputElement).value).toBe('512200')
    expect((screen.getByLabelText(/^Nom du compte \(le client qui porte la case « Banque » le lit\)$/) as HTMLInputElement).value).toBe('')
    fireEvent.change(screen.getByLabelText(/^Nom du compte/), { target: { value: 'Compte pro 3' } })
    // Sans date d'ouverture, le refus de l'application se dit, et rien ne part.
    expect(within(carte()).getByRole('status').textContent).toMatch(/^La date d’ouverture du compte se donne à sa création/)
    expect(bouton('Créer le compte').disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Ouvert le'), { target: { value: '2026-02-01' } })
    fireEvent.change(screen.getByLabelText(/^Qu’il tient depuis/), { target: { value: '2025' } })
    expect(within(carte()).getByRole('status').textContent).toMatch(/^Un compte bancaire tient son propre compte du plan depuis le 1er janvier 2026 au plus tôt/)
    fireEvent.change(screen.getByLabelText(/^Qu’il tient depuis/), { target: { value: '2026' } })
    expect(bouton('Créer le compte').disabled).toBe(false)
    appels.lire.mockClear()
    await act(async () => {
      fireEvent.click(bouton('Créer le compte'))
      fireEvent.click(bouton('Créer le compte'))
    })
    await waitFor(() => expect(appels.lire).toHaveBeenCalledTimes(1))
    expect(appels.creer).toHaveBeenCalledTimes(1)
    expect(appels.creer).toHaveBeenCalledWith('d1', {
      libelle: 'Compte pro 3', principal: false, compte: '512200', compte_propre_depuis: '2026-01-01', ouvert_le: '2026-02-01', clos_le: null, fin_d_identifiant: null,
    })
    expect(vi.mocked(window.confirm).mock.calls[0][0]).toMatch(/Son compte du plan et cette date se figeront à son premier mouvement ou relevé/)
    expect(within(carte()).getByText('Le compte « Compte pro 3 » est créé ✓')).toBeDefined()
  })

  it('un dossier sans compte crée son principal, sans compte du plan à saisir', async () => {
    appels.lire.mockResolvedValue(lue([]))
    monter()
    fireEvent.click(await within(carte()).findByRole('button', { name: 'Créer le compte principal' }))
    expect(screen.queryByLabelText(/^Son compte du plan/)).toBeNull()
    fireEvent.change(screen.getByLabelText('Ouvert le'), { target: { value: '2024-06-01' } })
    await act(async () => { fireEvent.click(bouton('Créer le compte')) })
    expect(appels.creer).toHaveBeenCalledWith('d1', expect.objectContaining({ principal: true, compte: null, compte_propre_depuis: null, libelle: 'Compte principal' }))
  })

  it('un refus de la base se dit, et rien n’est annoncé comme fait', async () => {
    appels.creer.mockResolvedValue({ ok: false, message: 'refus de la base' })
    monter()
    fireEvent.click(await within(carte()).findByRole('button', { name: 'Ajouter un compte bancaire' }))
    fireEvent.change(screen.getByLabelText(/^Nom du compte/), { target: { value: 'Compte pro 3' } })
    fireEvent.change(screen.getByLabelText('Ouvert le'), { target: { value: '2026-02-01' } })
    await act(async () => { fireEvent.click(bouton('Créer le compte')) })
    expect(within(carte()).getByText('Rien n’a changé : refus de la base')).toBeDefined()
  })

  // RELECTURE ADVERSE DU 12/12/2026 (créer un dossier et le régler) : la réponse perdue se disait « Rien n’a changé : La connexion
  // à internet s’est coupée avant la réponse : … a peut-être abouti » — un compte peut-être créé, affirmé non créé.
  it('une connexion coupée ne dit pas « Rien n’a changé » : l’issue est inconnue', async () => {
    appels.creer.mockResolvedValue({ ok: false, message: messageErreur({ message: 'TypeError: Load failed' }, 'la création a échoué') })
    monter()
    fireEvent.click(await within(carte()).findByRole('button', { name: 'Ajouter un compte bancaire' }))
    fireEvent.change(screen.getByLabelText(/^Nom du compte/), { target: { value: 'Compte pro 3' } })
    fireEvent.change(screen.getByLabelText('Ouvert le'), { target: { value: '2026-02-01' } })
    await act(async () => { fireEvent.click(bouton('Créer le compte')) })
    expect(within(carte()).getByText(COUPURE_AVANT_LA_REPONSE)).toBeDefined()
    expect(within(carte()).queryByText(/Rien n’a changé/)).toBeNull()
  })
})

describe('corriger un compte', () => {
  it('un compte qui porte des mouvements : son compte et sa date se figent à l’écran, sa fin d’identifiant se corrige', async () => {
    monter()
    fireEvent.click(await within(carte()).findByRole('button', { name: 'Corriger « Compte pro 2 »' }))
    expect((screen.getByLabelText(/^Son compte du plan/) as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByLabelText(/^Qu’il tient depuis/) as HTMLInputElement).disabled).toBe(true)
    expect(bouton('Enregistrer la correction').disabled).toBe(true)
    expect(within(carte()).getByRole('status').textContent).toBe('Rien n’est changé.')
    fireEvent.change(screen.getByLabelText(/^Fin de l’identifiant/), { target: { value: '9876' } })
    await act(async () => { fireEvent.click(bouton('Enregistrer la correction')) })
    expect(vi.mocked(window.confirm).mock.calls[0][0]).toBe('Corriger la fin de l’identifiant du compte « Compte pro 2 » ?')
    expect(appels.corriger).toHaveBeenCalledWith('d1', 'cb-2', expect.objectContaining({ fin_d_identifiant: '9876', compte: '512100', compte_propre_depuis: '2026-01-01' }))
  })

  it('une confirmation refusée n’écrit rien', async () => {
    vi.mocked(window.confirm).mockReturnValue(false)
    monter()
    fireEvent.click(await within(carte()).findByRole('button', { name: 'Corriger « Compte principal »' }))
    fireEvent.change(screen.getByLabelText(/^Nom du compte/), { target: { value: 'Compte courant' } })
    await act(async () => { fireEvent.click(bouton('Enregistrer la correction')) })
    expect(appels.corriger).not.toHaveBeenCalled()
  })
})

describe('MCB6-Q1 : retirer un compte créé par erreur', () => {
  it('offert au seul compte vierge ; les autres disent pourquoi ; un appel pour deux clics, nommé, puis relu', async () => {
    appels.lire.mockResolvedValue(lue([PRINCIPAL, SECOND, ERREUR]))
    monter()
    const retirer = await within(carte()).findByRole('button', { name: 'Retirer « Compte en trop »' })
    expect(within(carte()).queryByRole('button', { name: 'Retirer « Compte pro 2 »' })).toBeNull()
    expect(within(carte()).queryByRole('button', { name: 'Retirer « Compte principal »' })).toBeNull()
    expect(screen.getByTestId('retrait-refuse-cb-2').textContent).toBe('Le compte bancaire « Compte pro 2 » porte des mouvements ou des relevés : il ne se retire pas.')
    expect(screen.getByTestId('retrait-refuse-cb-p').textContent).toBe('Le compte bancaire « Compte principal » porte des mouvements ou des relevés : il ne se retire pas.')
    appels.lire.mockClear()
    await act(async () => {
      fireEvent.click(retirer)
      fireEvent.click(retirer)
    })
    await waitFor(() => expect(appels.lire).toHaveBeenCalledTimes(1))
    expect(appels.retirer).toHaveBeenCalledTimes(1)
    expect(appels.retirer).toHaveBeenCalledWith('d1', 'cb-3')
    expect(vi.mocked(window.confirm)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(window.confirm).mock.calls[0][0]).toMatch(/^Retirer le compte bancaire « Compte en trop » \? .*Son compte du plan, le 512200, redevient libre\.$/)
    expect(within(carte()).getByText('Le compte « Compte en trop » est retiré ✓')).toBeDefined()
  })

  it('le principal vierge d’un dossier qui tient un autre compte ne se retire pas, aux mots de la base', async () => {
    appels.lire.mockResolvedValue({ ...lue([PRINCIPAL, ERREUR]), usages: new Map() } as LectureDeLaFiche)
    monter()
    expect((await screen.findByTestId('retrait-refuse-cb-p')).textContent)
      .toBe('Un dossier qui tient un compte bancaire tient son compte principal : le premier créé, qui suit le compte de banque du plan.')
    expect(within(carte()).queryByRole('button', { name: 'Retirer « Compte principal »' })).toBeNull()
    expect(bouton('Retirer « Compte en trop »')).toBeDefined()
  })

  it('une confirmation refusée n’écrit rien ; un refus de la base se dit, et rien n’est annoncé comme fait', async () => {
    appels.lire.mockResolvedValue(lue([PRINCIPAL, ERREUR]))
    vi.mocked(window.confirm).mockReturnValue(false)
    monter()
    const retirer = await within(carte()).findByRole('button', { name: 'Retirer « Compte en trop »' })
    await act(async () => { fireEvent.click(retirer) })
    expect(appels.retirer).not.toHaveBeenCalled()
    vi.mocked(window.confirm).mockReturnValue(true)
    appels.retirer.mockResolvedValue({ ok: false, message: 'refus de la base' })
    await act(async () => { fireEvent.click(bouton('Retirer « Compte en trop »')) })
    expect(within(carte()).getByText('Rien n’a changé : refus de la base')).toBeDefined()
    expect(within(carte()).queryByText(/est retiré/)).toBeNull()
  })

  it('un retrait sans réponse ne dit pas « Rien n’a changé »', async () => {
    appels.lire.mockResolvedValue(lue([PRINCIPAL, ERREUR]))
    appels.retirer.mockResolvedValue({ ok: false, message: messageErreur({ message: 'TypeError: Failed to fetch' }, 'le retrait a échoué') })
    monter()
    const retirer = await within(carte()).findByRole('button', { name: 'Retirer « Compte en trop »' })
    await act(async () => { fireEvent.click(retirer) })
    expect(within(carte()).getByText(COUPURE_AVANT_LA_REPONSE)).toBeDefined()
    expect(within(carte()).queryByText(/Rien n’a changé/)).toBeNull()
  })
})

describe('MCB6-Q2 : le compte propre ne part pas d’un exercice validé', () => {
  it('la saisie neuve part de l’année qui suit le dernier validé ; une année validée se refuse avant le clic', async () => {
    appels.lire.mockResolvedValue(lue([PRINCIPAL, SECOND], 'd1', { etat: 'lus', annees: [2025, 2026] }))
    monter()
    fireEvent.click(await within(carte()).findByRole('button', { name: 'Ajouter un compte bancaire' }))
    expect((screen.getByLabelText(/^Qu’il tient depuis/) as HTMLInputElement).value).toBe('2027')
    // La phrase de la carte dit la seconde condition de la règle, et l'année de ce dossier (tirée du module).
    // La phrase passe par typo() : l'espace avant « : » est insécable, ramenée ici à une espace simple.
    const phrase = (carte().textContent ?? '').replace(/[\u00a0\u202f]/g, ' ')
    expect(phrase).toContain('et après le dernier exercice validé du dossier')
    expect(phrase).toContain('Pour ce dossier : le 1er janvier 2027 au plus tôt.')
    fireEvent.change(screen.getByLabelText(/^Nom du compte/), { target: { value: 'Compte pro 3' } })
    fireEvent.change(screen.getByLabelText('Ouvert le'), { target: { value: '2026-02-01' } })
    expect(bouton('Créer le compte').disabled).toBe(false)
    fireEvent.change(screen.getByLabelText(/^Qu’il tient depuis/), { target: { value: '2026' } })
    expect(within(carte()).getByRole('status').textContent).toMatch(/^L’exercice 2026 du dossier est validé : .*2027 au plus tôt/)
    expect(bouton('Créer le compte').disabled).toBe(true)
  })

  it('des exercices validés illisibles retiennent la date, et le disent ; le nom d’un compte se corrige encore', async () => {
    appels.lire.mockResolvedValue(lue([PRINCIPAL, SECOND], 'd1', { etat: 'illisibles', motif: 'lecture incomplète' }))
    monter()
    fireEvent.click(await within(carte()).findByRole('button', { name: 'Ajouter un compte bancaire' }))
    fireEvent.change(screen.getByLabelText(/^Nom du compte/), { target: { value: 'Compte pro 3' } })
    fireEvent.change(screen.getByLabelText('Ouvert le'), { target: { value: '2026-02-01' } })
    expect(within(carte()).getByRole('status').textContent).toMatch(/^Les exercices validés du dossier n’ont pas pu être lus en entier \(lecture incomplète\)/)
    expect(bouton('Créer le compte').disabled).toBe(true)
    fireEvent.click(bouton('Annuler'))
    fireEvent.click(bouton('Corriger « Compte pro 2 »'))
    fireEvent.change(screen.getByLabelText(/^Nom du compte/), { target: { value: 'Compte pro B' } })
    expect(bouton('Enregistrer la correction').disabled).toBe(false)
  })
})

describe('MCBR2-Q1 : le solde du 31 décembre du dernier exercice validé, dans aucun compte', () => {
  it('la création le dit avant le clic, la confirmation le reprend, et le bouton reste offert ; muet ouvert après', async () => {
    appels.lire.mockResolvedValue(lue([PRINCIPAL, SECOND], 'd1', { etat: 'lus', annees: [2026] }))
    monter()
    fireEvent.click(await within(carte()).findByRole('button', { name: 'Ajouter un compte bancaire' }))
    fireEvent.change(screen.getByLabelText(/^Nom du compte/), { target: { value: 'Compte pro 3' } })
    expect((screen.getByLabelText(/^Qu’il tient depuis/) as HTMLInputElement).value).toBe('2027')
    fireEvent.change(screen.getByLabelText('Ouvert le'), { target: { value: '2027-01-01' } })
    expect(within(carte()).queryByRole('note')).toBeNull()
    fireEvent.change(screen.getByLabelText('Ouvert le'), { target: { value: '2026-09-01' } })
    const note = within(carte()).getByRole('note')
    expect(note.textContent).toMatch(/^Ce compte est ouvert le 01\/09\/2026, avant la fin de l’exercice 2026, déjà validé/)
    expect(note.textContent).toContain('L’exercice 2027 ne se validera que si ce solde était nul')
    expect(bouton('Créer le compte').disabled).toBe(false)
    await act(async () => { fireEvent.click(bouton('Créer le compte')) })
    expect(vi.mocked(window.confirm).mock.calls[0][0]).toMatch(/n’est dans aucun compte, l’exercice 2026 s’étant validé sans lui/)
    expect(appels.creer).toHaveBeenCalledWith('d1', expect.objectContaining({ ouvert_le: '2026-09-01', compte_propre_depuis: '2027-01-01' }))
  })

  it('des exercices validés illisibles ne disent rien de ce solde', async () => {
    appels.lire.mockResolvedValue(lue([PRINCIPAL, SECOND], 'd1', { etat: 'illisibles', motif: 'coupée' }))
    monter()
    fireEvent.click(await within(carte()).findByRole('button', { name: 'Corriger « Compte pro 2 »' }))
    fireEvent.change(screen.getByLabelText(/^Nom du compte/), { target: { value: 'Compte pro B' } })
    expect(within(carte()).queryByRole('note')).toBeNull()
  })
})

describe('COMPTEPROPRE-Q1 : l’avis du 512 propre dans le formulaire d’ajout', () => {
  const avis = () => within(carte()).queryByTestId('avis-du-512-propre')
  const texte = () => avis()?.textContent?.replace(/[\u00a0\u202f]/g, ' ') ?? null

  it('baissé (l’état d’aujourd’hui) : le formulaire d’ajout ne dit rien avant « Créer le compte »', async () => {
    avisDu512.leve = false
    monter()
    fireEvent.click(await within(carte()).findByRole('button', { name: 'Ajouter un compte bancaire' }))
    expect(avis()).toBeNull()
    expect(within(carte()).queryByText(/ne se changeront plus/)).toBeNull()
  })

  it('levé : la phrase se dit avant le bouton, et suit la saisie telle qu’elle part', async () => {
    avisDu512.leve = true
    monter()
    fireEvent.click(await within(carte()).findByRole('button', { name: 'Ajouter un compte bancaire' }))
    // Sans date d'ouverture, la saisie ne se juge pas : sans compte ni date.
    expect(texte()).toBe('Choisissez maintenant le compte du plan et l’année : après le premier mouvement ou relevé de ce compte, ils '
      + 'ne se changeront plus. Ses mouvements s’écriront à son propre compte du plan à partir du 1er janvier de l’année choisie, et au '
      + '512000 du compte principal avant.')
    fireEvent.change(screen.getByLabelText(/^Nom du compte/), { target: { value: 'Compte pro 3' } })
    fireEvent.change(screen.getByLabelText('Ouvert le'), { target: { value: '2026-02-01' } })
    fireEvent.change(screen.getByLabelText(/^Qu’il tient depuis/), { target: { value: '2027' } })
    expect(texte()).toMatch(/Ses mouvements s’écriront au 512200 à partir du 01\/01\/2027, et au 512000 du compte principal avant\.$/)
    // Avant le bouton.
    const position = (avis() as HTMLElement).compareDocumentPosition(bouton('Créer le compte'))
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  // Relecture adverse du 25/12/2026 : une saisie que l'application refuse (une année validée, une année d'avant l'ouverture) ne se
  // dit jamais comme ce qui s'écrira — l'avis reprend la phrase sans compte ni date.
  it('levé : une année refusée ne se dit pas comme celle où s’écriront les mouvements', async () => {
    avisDu512.leve = true
    appels.lire.mockResolvedValue(lue([PRINCIPAL, SECOND], 'd1', { etat: 'lus', annees: [2025, 2026] }))
    monter()
    fireEvent.click(await within(carte()).findByRole('button', { name: 'Ajouter un compte bancaire' }))
    fireEvent.change(screen.getByLabelText(/^Nom du compte/), { target: { value: 'Compte pro 3' } })
    fireEvent.change(screen.getByLabelText('Ouvert le'), { target: { value: '2026-02-01' } })
    expect(texte()).toMatch(/Ses mouvements s’écriront au 512200 à partir du 01\/01\/2027, et au 512000 du compte principal avant\.$/)
    fireEvent.change(screen.getByLabelText(/^Qu’il tient depuis/), { target: { value: '2026' } })
    expect(within(carte()).getByRole('status').textContent).toMatch(/^L’exercice 2026 du dossier est validé/)
    expect(texte()).toMatch(/Ses mouvements s’écriront à son propre compte du plan à partir du 1er janvier de l’année choisie, et au 512000 du compte principal avant\.$/)
    expect(texte()).not.toMatch(/2026/)
  })

  it('levé : ni à la création du principal, ni à la correction d’un compte', async () => {
    avisDu512.leve = true
    appels.lire.mockResolvedValue(lue([]))
    const { unmount } = monter()
    fireEvent.click(await within(carte()).findByRole('button', { name: 'Créer le compte principal' }))
    expect(avis()).toBeNull()
    unmount()
    appels.lire.mockResolvedValue(lue([PRINCIPAL, ERREUR]))
    monter()
    fireEvent.click(await within(carte()).findByRole('button', { name: 'Corriger « Compte en trop »' }))
    expect(avis()).toBeNull()
  })
})
