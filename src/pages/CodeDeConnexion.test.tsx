import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CodeDeConnexion from './CodeDeConnexion'
import type { Facteur } from '../lib/doubleAuthentification'

// LE CODE À LA CONNEXION (ligne 51.5, étape C7), relu le 12/12/2026 (les premiers écrans) : ce qu'aucun calcul pur ne voit — une
// seule vérification pour deux envois du même rendu, le refus du service dit en français et le code vidé, le bouton retenu tant
// que la saisie n'a pas six chiffres, « Se déconnecter » retenu pendant la vérification, et un compte sans appareil dit sans
// formulaire. Les appels (lib/doubleAuthentificationAppels.ts) ne rejettent jamais : ils sont simulés à leur issue.

const faux = vi.hoisted(() => ({
  appels: [] as string[],
  retenue: null as null | Promise<void>,
  issue: { ok: true, valeur: null } as { ok: true; valeur: null } | { ok: false; message: string },
}))
vi.mock('../lib/doubleAuthentificationAppels', () => ({
  verifierLeCode: async (facteurId: string, saisie: string) => {
    faux.appels.push(`${facteurId} ${saisie}`)
    if (faux.retenue) await faux.retenue
    return faux.issue
  },
}))

const TELEPHONE: Facteur = { id: 'f1', nom: 'Téléphone', type: 'totp', verifie: true, creeLe: null }
const TABLETTE: Facteur = { id: 'f2', nom: 'Tablette', type: 'totp', verifie: true, creeLe: null }
const INACHEVE: Facteur = { id: 'f3', nom: 'Ancien', type: 'totp', verifie: false, creeLe: null }

function retenue() {
  let relacher!: () => void
  const promesse = new Promise<void>((r) => { relacher = r })
  return { promesse, relacher }
}

beforeEach(() => {
  faux.appels = []
  faux.retenue = null
  faux.issue = { ok: true, valeur: null }
})

describe('CodeDeConnexion', () => {
  const verifier = () => screen.getByRole('button', { name: /^(Vérifier|Vérification…)$/ }) as HTMLButtonElement

  it('deux envois du même rendu ne font qu’une vérification ; « Se déconnecter » attend la réponse', async () => {
    const deconnexion = vi.fn()
    render(<CodeDeConnexion registre="vous" motif="connexion" email="chef@exemple-fictif.fr" facteurs={[TELEPHONE]} onDeconnexion={deconnexion} />)
    expect(verifier().disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Code à six chiffres'), { target: { value: '123 456' } })
    expect(verifier().disabled).toBe(false)
    const r = retenue()
    faux.retenue = r.promesse
    act(() => {
      fireEvent.submit(verifier().closest('form')!)
      fireEvent.submit(verifier().closest('form')!)
    })
    expect((screen.getByRole('button', { name: 'Se déconnecter' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { r.relacher() })
    expect(faux.appels).toEqual(['f1 123 456'])
    expect((screen.getByRole('button', { name: 'Se déconnecter' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('un code refusé se dit, la saisie vidée, et le geste suivant repart', async () => {
    faux.issue = { ok: false, message: 'Ce code n’est pas le bon, ou il a expiré : saisissez celui que l’application affiche maintenant.' }
    render(<CodeDeConnexion registre="vous" motif="connexion" email={null} facteurs={[TELEPHONE]} onDeconnexion={() => {}} />)
    fireEvent.change(screen.getByLabelText('Code à six chiffres'), { target: { value: '000000' } })
    await act(async () => { fireEvent.submit(verifier().closest('form')!) })
    expect(screen.getByRole('alert').textContent).toBe(faux.issue.ok ? '' : faux.issue.message)
    expect((screen.getByLabelText('Code à six chiffres') as HTMLInputElement).value).toBe('')
    fireEvent.change(screen.getByLabelText('Code à six chiffres'), { target: { value: '111111' } })
    await act(async () => { fireEvent.submit(verifier().closest('form')!) })
    expect(faux.appels).toEqual(['f1 000000', 'f1 111111'])
  })

  it('plusieurs appareils : le choix part avec le code ; une inscription inachevée n’en est pas un', async () => {
    render(<CodeDeConnexion registre="tu" motif="connexion" email={null} facteurs={[INACHEVE, TELEPHONE, TABLETTE]} onDeconnexion={() => {}} />)
    const choix = screen.getByLabelText('Appareil') as HTMLSelectElement
    expect([...choix.options].map((o) => o.textContent)).toEqual(['Téléphone', 'Tablette'])
    fireEvent.change(choix, { target: { value: 'f2' } })
    fireEvent.change(screen.getByLabelText('Code à six chiffres'), { target: { value: '222222' } })
    await act(async () => { fireEvent.submit(verifier().closest('form')!) })
    expect(faux.appels).toEqual(['f2 222222'])
  })

  // Après un lien « Mot de passe oublié », le rôle n'est pas encore lu (App.tsx) : le registre neutre ne tutoie ni ne vouvoie personne.
  it('au registre neutre : l’invitation du lien, la perte de l’application, ni « tu » ni « vous »', () => {
    render(<CodeDeConnexion registre="neutre" motif="recuperation" email={null} facteurs={[TELEPHONE]} onDeconnexion={() => {}} />)
    expect(screen.getByText('Avant de choisir un nouveau mot de passe, saisir le code à six chiffres qu’affiche l’application d’authentification.')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/\b(tu|ton|ta|tes|toi|vous|votre|vos)\b|saisis|saisissez/i)
  })

  it('aucun appareil vérifié : aucune saisie offerte, la raison dite, la déconnexion seule', () => {
    render(<CodeDeConnexion registre="vous" motif="connexion" email={null} facteurs={[INACHEVE]} onDeconnexion={() => {}} />)
    expect(screen.queryByLabelText('Code à six chiffres')).toBeNull()
    expect(screen.getByRole('alert').textContent).toMatch(/aucune application d’authentification n’y est inscrite : déconnectez-vous/)
    expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeTruthy()
  })
})
