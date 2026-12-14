import { act, fireEvent, render, screen } from '@testing-library/react'
import { AuthApiError, AuthRetryableFetchError, AuthSessionMissingError, AuthWeakPasswordError } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { REGLE_DU_MOT_DE_PASSE } from '../lib/recuperationMotDePasse'
import NouveauMotDePasse from './NouveauMotDePasse'

// L'écran que la session d'un lien « Mot de passe oublié » rencontre avant tout autre (App.tsx). Ce qu'aucun calcul pur
// ne voit : les deux saisies et la longueur jugées AVANT l'appel, le verrou, l'erreur du service lue et dite, et la fin
// (`onTermine`) seulement sur un succès.

const faux = vi.hoisted(() => ({
  appels: [] as unknown[],
  // La réponse de updateUser, retenue tant qu'on ne la relâche pas.
  reponse: null as null | Promise<unknown>,
  resultat: { data: { user: { id: 'u-client' } }, error: null } as unknown,
  leve: null as unknown,
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      updateUser: async (attributs: unknown) => {
        faux.appels.push(attributs)
        if (faux.reponse) await faux.reponse
        if (faux.leve) throw faux.leve
        return faux.resultat
      },
    },
  },
}))

function retenue() {
  let relacher!: () => void
  const promesse = new Promise<void>((r) => { relacher = r })
  return { promesse, relacher }
}

// Un mot de passe qui suit la règle du projet : dix caractères au moins, une minuscule, une majuscule, un chiffre, un symbole.
const MOT_DE_PASSE = 'Un-mot-de-passe-fictif-1'

function monter() {
  const onTermine = vi.fn()
  const onDeconnexion = vi.fn()
  render(<NouveauMotDePasse email="client@exemple-fictif.fr" onTermine={onTermine} onDeconnexion={onDeconnexion} />)
  return { onTermine, onDeconnexion }
}

function saisir(motDePasse: string, confirmation: string) {
  fireEvent.change(screen.getByLabelText('Nouveau mot de passe'), { target: { value: motDePasse } })
  fireEvent.change(screen.getByLabelText('Confirmer le mot de passe'), { target: { value: confirmation } })
}

// La soumission du formulaire, sans la validation du navigateur (`minLength`) : c'est le jugement de l'écran qu'on éprouve.
const formulaire = () => screen.getByRole('button', { name: 'Enregistrer' }).closest('form')!

beforeEach(() => {
  faux.appels = []
  faux.reponse = null
  faux.resultat = { data: { user: { id: 'u-client' } }, error: null }
  faux.leve = null
})

describe('NouveauMotDePasse', () => {
  it('nomme le compte, pour la personne et pour son gestionnaire de mots de passe', () => {
    monter()
    const compte = screen.getByLabelText<HTMLInputElement>('Compte')
    expect(compte.value).toBe('client@exemple-fictif.fr')
    expect(compte.readOnly).toBe(true)
    expect(compte.autocomplete).toBe('username')
    expect(screen.getByLabelText<HTMLInputElement>('Nouveau mot de passe').autocomplete).toBe('new-password')
  })

  it('un mot de passe de moins de dix caractères ne part pas', () => {
    const { onTermine } = monter()
    saisir('Ab1!'.repeat(2), 'Ab1!'.repeat(2))
    fireEvent.submit(formulaire())
    expect(screen.getByRole('alert').textContent).toBe('Ce mot de passe ne suit pas la règle du mot de passe : il doit faire au moins 10 caractères.')
    expect(faux.appels).toEqual([])
    expect(onTermine).not.toHaveBeenCalled()
  })

  // LA RÈGLE DES MOTS DE PASSE DU PROJET (défaut 23.5, 10/10/2026) : dite avant le clic, appliquée avant tout appel, et le
  // refus du service — seul juge — dit en français, ce qui manque compris.
  it('dit la règle du projet sous le champ, avant le clic', () => {
    monter()
    const regle = screen.getByText(REGLE_DU_MOT_DE_PASSE)
    expect(screen.getByLabelText('Nouveau mot de passe').getAttribute('aria-describedby')).toBe(regle.id)
    expect(regle.textContent).toContain('une minuscule, une majuscule, un chiffre et un symbole')
  })

  it('un mot de passe sans majuscule, chiffre ni symbole ne part pas, et l’écran dit ce qui manque', () => {
    const { onTermine } = monter()
    saisir('motdepassesimple', 'motdepassesimple')
    fireEvent.submit(formulaire())
    expect(screen.getByRole('alert').textContent)
      .toBe('Ce mot de passe ne suit pas la règle du mot de passe : il doit contenir une majuscule, un chiffre et un symbole.')
    expect(faux.appels).toEqual([])
    expect(onTermine).not.toHaveBeenCalled()
  })

  // 23-Q5 : le maximum de bcrypt, 72 OCTETS. Trente-neuf caractères pour soixante-quatorze octets : la limite est dite sous
  // le champ, le refus se lit avant tout appel, et soixante-douze octets tout juste partent.
  it('un mot de passe de plus de 72 octets ne part pas, même court en caractères : la limite est dite avant le clic, puis le refus', async () => {
    const { onTermine } = monter()
    expect(screen.getByText(REGLE_DU_MOT_DE_PASSE).textContent).toContain('72 caractères au plus')
    const trop = `${'é'.repeat(35)}Aa1!`
    saisir(trop, trop)
    fireEvent.submit(formulaire())
    expect(screen.getByRole('alert').textContent).toBe(
      'Ce mot de passe ne suit pas la règle du mot de passe : il doit faire 72 caractères au plus (une lettre accentuée ou un symbole comme « € » en compte plusieurs, et celui-ci en compte 74).',
    )
    expect(faux.appels).toEqual([])
    expect(onTermine).not.toHaveBeenCalled()
    const juste = `${'é'.repeat(34)}Aa1!`
    saisir(juste, juste)
    await act(async () => { fireEvent.submit(formulaire()) })
    expect(faux.appels).toEqual([{ password: juste }])
    expect(onTermine).toHaveBeenCalledTimes(1)
  })

  // COUP-Q1 (A) : une erreur de passerelle (502 à 530) se lit comme une réponse perdue — le changement a pu atteindre le
  // service avant que la réponse ne se perde. L'écran dit l'issue inconnue, jamais « indisponible » ni l'anglais du relais,
  // et se libère : le même mot de passe repart, et le refus « déjà celui du compte » qui suit vaut succès.
  it('une panne du service (502) se dit en français, sans « Bad Gateway », comme une issue inconnue, et libère l’écran', async () => {
    faux.resultat = { data: { user: null }, error: new AuthRetryableFetchError('Bad Gateway', 502) }
    const { onTermine } = monter()
    saisir(MOT_DE_PASSE, MOT_DE_PASSE)
    await act(async () => { fireEvent.submit(formulaire()) })
    const alerte = screen.getByRole('alert').textContent ?? ''
    expect(alerte).toMatch(/^Le service de connexion n'a pas répondu : le mot de passe a peut-être été changé\. Réessayer avec le même mot de passe/)
    expect(alerte).not.toMatch(/Bad Gateway|502|indisponible/)
    expect(onTermine).not.toHaveBeenCalled()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Enregistrer' }).disabled).toBe(false)
    faux.resultat = { data: { user: null }, error: new AuthApiError('New password should be different from the old password.', 422, 'same_password') }
    await act(async () => { fireEvent.submit(formulaire()) })
    expect(faux.appels).toEqual([{ password: MOT_DE_PASSE }, { password: MOT_DE_PASSE }])
    expect(onTermine).toHaveBeenCalledTimes(1)
  })

  it('le refus du service (une règle réglée autrement au tableau de bord) se dit en français, avec ce qui manque', async () => {
    faux.resultat = { data: { user: null }, error: new AuthWeakPasswordError('Password should be at least 12 characters.', 422, ['length']) }
    const { onTermine } = monter()
    saisir(MOT_DE_PASSE, MOT_DE_PASSE)
    await act(async () => { fireEvent.submit(formulaire()) })
    expect(faux.appels).toEqual([{ password: MOT_DE_PASSE }])
    expect(screen.getByRole('alert').textContent).toBe(
      "Le service d'authentification refuse ce mot de passe : il ne suit pas la règle des mots de passe du projet, réglée au "
      + 'tableau de bord de Supabase — il est trop court. En choisir un autre.',
    )
    expect(onTermine).not.toHaveBeenCalled()
  })

  it('deux saisies différentes ne partent pas', () => {
    const { onTermine } = monter()
    saisir(MOT_DE_PASSE, `${MOT_DE_PASSE}-autre`)
    fireEvent.submit(formulaire())
    expect(screen.getByRole('alert').textContent).toBe('Les deux saisies ne sont pas identiques.')
    expect(faux.appels).toEqual([])
    expect(onTermine).not.toHaveBeenCalled()
  })

  it('dix caractères qui suivent la règle, identiques, partent, une fois, et l’application s’ouvre sur le succès', async () => {
    const { onTermine } = monter()
    saisir('Abcdefgh1!', 'Abcdefgh1!')
    await act(async () => { fireEvent.submit(formulaire()) })
    expect(faux.appels).toEqual([{ password: 'Abcdefgh1!' }])
    expect(onTermine).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('deux envois du même geste ne font qu’un appel', async () => {
    const r = retenue()
    faux.reponse = r.promesse
    const { onTermine } = monter()
    saisir(MOT_DE_PASSE, MOT_DE_PASSE)
    act(() => {
      fireEvent.submit(formulaire())
      fireEvent.submit(formulaire())
    })
    expect(faux.appels).toHaveLength(1)
    await act(async () => { r.relacher() })
    expect(onTermine).toHaveBeenCalledTimes(1)
  })

  it('trois envois non plus — le verrou est posé avant l’appel, pas après', async () => {
    const r = retenue()
    faux.reponse = r.promesse
    monter()
    saisir(MOT_DE_PASSE, MOT_DE_PASSE)
    act(() => {
      fireEvent.submit(formulaire())
      fireEvent.submit(formulaire())
      fireEvent.submit(formulaire())
    })
    expect(faux.appels).toHaveLength(1)
    await act(async () => { r.relacher() })
  })

  it('le verrou se relâche après un refus du service : le geste suivant repart', async () => {
    faux.resultat = { data: { user: null }, error: new AuthApiError('New password should be different from the old password.', 422, 'same_password') }
    const { onTermine } = monter()
    saisir(MOT_DE_PASSE, MOT_DE_PASSE)
    await act(async () => { fireEvent.submit(formulaire()) })
    expect(screen.getByRole('alert').textContent).toBe("C'est déjà le mot de passe de ce compte : en choisir un autre.")
    expect(onTermine).not.toHaveBeenCalled()
    faux.resultat = { data: { user: { id: 'u-client' } }, error: null }
    await act(async () => { fireEvent.submit(formulaire()) })
    expect(faux.appels).toHaveLength(2)
    expect(onTermine).toHaveBeenCalledTimes(1)
  })

  it('un mot de passe parti sans réponse a peut-être été changé : le refus « déjà celui du compte » qui suit vaut succès', async () => {
    faux.resultat = { data: { user: null }, error: new AuthRetryableFetchError('Failed to fetch', 0) }
    const { onTermine } = monter()
    saisir(MOT_DE_PASSE, MOT_DE_PASSE)
    await act(async () => { fireEvent.submit(formulaire()) })
    expect(screen.getByRole('alert').textContent).toMatch(/le mot de passe a peut-être été changé/)
    expect(onTermine).not.toHaveBeenCalled()
    faux.resultat = { data: { user: null }, error: new AuthApiError('New password should be different from the old password.', 422, 'same_password') }
    await act(async () => { fireEvent.submit(formulaire()) })
    expect(onTermine).toHaveBeenCalledTimes(1)
  })

  it('une session expirée se dit, avec le remède', async () => {
    faux.resultat = { data: { user: null }, error: new AuthSessionMissingError() }
    const { onTermine } = monter()
    saisir(MOT_DE_PASSE, MOT_DE_PASSE)
    await act(async () => { fireEvent.submit(formulaire()) })
    expect(screen.getByRole('alert').textContent)
      .toBe("La session ouverte par le lien a expiré : se déconnecter, puis redemander un lien depuis l'écran de connexion.")
    expect(onTermine).not.toHaveBeenCalled()
  })

  it('une erreur inconnue se dit avec le message du service, et une exception aussi', async () => {
    faux.resultat = { data: { user: null }, error: new AuthApiError('Password cannot be longer than 72 characters', 422, 'validation_failed') }
    const { onTermine } = monter()
    saisir(MOT_DE_PASSE, MOT_DE_PASSE)
    await act(async () => { fireEvent.submit(formulaire()) })
    expect(screen.getByRole('alert').textContent).toBe("Le mot de passe n'a pas pu être changé : Password cannot be longer than 72 characters")
    faux.leve = new Error('réseau coupé')
    await act(async () => { fireEvent.submit(formulaire()) })
    expect(screen.getByRole('alert').textContent).toBe("Le mot de passe n'a pas pu être changé : réseau coupé")
    expect(onTermine).not.toHaveBeenCalled()
  })

  it('« Se déconnecter » rend la main, et se refuse pendant l’enregistrement', async () => {
    const r = retenue()
    faux.reponse = r.promesse
    const { onDeconnexion } = monter()
    saisir(MOT_DE_PASSE, MOT_DE_PASSE)
    act(() => { fireEvent.submit(formulaire()) })
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Se déconnecter' }).disabled).toBe(true)
    await act(async () => { r.relacher() })
    fireEvent.click(screen.getByRole('button', { name: 'Se déconnecter' }))
    expect(onDeconnexion).toHaveBeenCalledTimes(1)
  })
})
