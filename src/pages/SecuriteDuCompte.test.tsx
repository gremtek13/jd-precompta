import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { motsDuCabinet } from '../lib/espaceVentes'
import SecuriteDuCompte from './SecuriteDuCompte'

// « SÉCURITÉ DU COMPTE » (ligne 51.5, étape C7), devant un faux `supabase.auth.mfa` qui tient ses facteurs comme le service :
// ce qu'aucun calcul pur ne voit — l'ajout (le code QR, la clé par groupes), le code refusé avant le clic, le verrou de la
// confirmation, la relecture après chaque geste, le retrait confirmé par son nom puis la session renouvelée, la session à
// actualiser, et les mots du client.

const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'
type FacteurFaux = { id: string; friendly_name: string; factor_type: string; status: string; created_at: string }
const faux = vi.hoisted(() => ({
  facteurs: [] as FacteurFaux[],
  niveaux: { currentLevel: 'aal1', nextLevel: 'aal1' },
  appels: [] as string[],
  retenue: null as null | Promise<void>,
  // Un code que le service refuse (le code de son erreur, comme auth-js le rend).
  refusVerify: null as null | { code: string; status: number; message: string },
  // Une réponse perdue (auth-js : `AuthRetryableFetchError`, statut 0) : le geste a-t-il quand même abouti chez le service ?
  coupe: null as null | { geste: 'enroll' | 'verify' | 'unenroll'; abouti: boolean },
  // L'adresse `otpauth://` que le service rend avec le code QR (`totp.uri`).
  uri: '',
}))
const COUPURE = { name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' }
// Un facteur que le service ne connaît plus (retiré d'un autre onglet, ou effacé par lui) : GoTrue rend ce code.
const FACTEUR_INTROUVABLE = { code: 'mfa_factor_not_found', status: 404, message: 'Factor not found' }

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      refreshSession: async () => {
        faux.appels.push('refreshSession')
        if (faux.facteurs.every((f) => f.status !== 'verified')) faux.niveaux = { currentLevel: 'aal1', nextLevel: 'aal1' }
        return { data: { session: null, user: null }, error: null }
      },
      mfa: {
        listFactors: async () => {
          faux.appels.push('listFactors')
          return { data: { all: faux.facteurs.map((f) => ({ ...f })) }, error: null }
        },
        getAuthenticatorAssuranceLevel: async () => ({ data: { ...faux.niveaux, currentAuthenticationMethods: [] }, error: null }),
        enroll: async (p: { friendlyName: string }) => {
          faux.appels.push(`enroll ${p.friendlyName}`)
          if (faux.coupe?.geste !== 'enroll' || faux.coupe.abouti) {
            faux.facteurs.push({ id: 'f-neuf', friendly_name: p.friendlyName, factor_type: 'totp', status: 'unverified', created_at: '2026-11-06T10:00:00Z' })
          }
          if (faux.coupe?.geste === 'enroll') return { data: null, error: COUPURE }
          return { data: { id: 'f-neuf', type: 'totp', totp: { qr_code: 'data:image/svg+xml;utf-8,<svg/>', secret: SECRET, uri: faux.uri } }, error: null }
        },
        challenge: async (p: { factorId: string }) => {
          faux.appels.push(`challenge ${p.factorId}`)
          if (!faux.facteurs.some((f) => f.id === p.factorId)) return { data: null, error: FACTEUR_INTROUVABLE }
          return { data: { id: 'c1' }, error: null }
        },
        verify: async (p: { factorId: string; code: string }) => {
          faux.appels.push(`verify ${p.factorId} ${p.code}`)
          if (faux.retenue) await faux.retenue
          if (faux.refusVerify) return { data: null, error: faux.refusVerify }
          if (faux.coupe?.geste === 'verify') {
            // Le service a vérifié, mais la réponse se perd : la session reste au niveau d'avant, sa copie dit déjà `aal2` à venir.
            if (faux.coupe.abouti) {
              faux.facteurs = faux.facteurs.map((f) => (f.id === p.factorId ? { ...f, status: 'verified' } : f))
              faux.niveaux = { currentLevel: 'aal1', nextLevel: 'aal2' }
            }
            return { data: null, error: COUPURE }
          }
          faux.facteurs = faux.facteurs.map((f) => (f.id === p.factorId ? { ...f, status: 'verified' } : f))
          faux.niveaux = { currentLevel: 'aal2', nextLevel: 'aal2' }
          return { data: {}, error: null }
        },
        unenroll: async (p: { factorId: string }) => {
          faux.appels.push(`unenroll ${p.factorId}`)
          if (!faux.facteurs.some((f) => f.id === p.factorId)) return { data: null, error: FACTEUR_INTROUVABLE }
          if (faux.coupe?.geste !== 'unenroll' || faux.coupe.abouti) faux.facteurs = faux.facteurs.filter((f) => f.id !== p.factorId)
          if (faux.coupe?.geste === 'unenroll') return { data: null, error: COUPURE }
          return { data: { id: p.factorId }, error: null }
        },
      },
    },
  },
}))

const TELEPHONE: FacteurFaux = { id: 'f1', friendly_name: 'Téléphone', factor_type: 'totp', status: 'verified', created_at: '2026-11-01T09:00:00Z' }

function retenue() {
  let relacher!: () => void
  const promesse = new Promise<void>((r) => { relacher = r })
  return { promesse, relacher }
}

beforeEach(() => {
  faux.facteurs = []
  faux.niveaux = { currentLevel: 'aal1', nextLevel: 'aal1' }
  faux.appels = []
  faux.retenue = null
  faux.refusVerify = null
  faux.coupe = null
  faux.uri = ''
})

describe('Sécurité du compte', () => {
  it('ajoute un appareil : la clé par groupes, le code refusé avant le clic, une seule vérification pour deux clics, puis la relecture', async () => {
    render(<SecuriteDuCompte espace="cabinet" />)
    expect(await screen.findByText(/^Aucun appareil n’est inscrit : ce compte/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Ajouter l’appareil/ }))
    expect(await screen.findByAltText('Code QR de l’appareil « Téléphone »')).toBeTruthy()
    expect(screen.getByText('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP')).toBeTruthy()
    expect(faux.appels).toEqual(['listFactors', 'enroll Téléphone', 'listFactors'])

    const confirmer = screen.getByRole('button', { name: 'Confirmer « Téléphone »' }) as HTMLButtonElement
    fireEvent.change(screen.getByLabelText('Code à six chiffres'), { target: { value: '12345' } })
    expect(screen.getByText('Le code compte six chiffres, sans lettre ni signe.')).toBeTruthy()
    expect(confirmer.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Code à six chiffres'), { target: { value: '123 456' } })
    expect(confirmer.disabled).toBe(false)

    const r = retenue()
    faux.retenue = r.promesse
    act(() => {
      fireEvent.click(confirmer)
      fireEvent.click(confirmer)
    })
    await act(async () => { r.relacher() })
    expect(await screen.findByText('Appareil confirmé : la prochaine connexion demandera son code.')).toBeTruthy()
    expect(faux.appels.filter((a) => a.startsWith('verify'))).toEqual(['verify f-neuf 123456'])
    expect(faux.appels.at(-1)).toBe('listFactors')
    expect(screen.getByText('Actif')).toBeTruthy()
  })

  it('un code refusé par le service se dit en français, au registre du cabinet, et rien n’est confirmé (relecture adverse du 12/12/2026)', async () => {
    faux.refusVerify = { code: 'mfa_verification_failed', status: 422, message: 'Invalid TOTP code entered' }
    render(<SecuriteDuCompte espace="cabinet" />)
    await screen.findByText(/^Aucun appareil n’est inscrit : ce compte/)
    fireEvent.click(screen.getByRole('button', { name: /Ajouter l’appareil/ }))
    await screen.findByAltText('Code QR de l’appareil « Téléphone »')
    fireEvent.change(screen.getByLabelText('Code à six chiffres'), { target: { value: '000000' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmer « Téléphone »' })) })
    const refus = await screen.findByRole('alert')
    expect(refus.textContent).toBe('Ce code n’est pas le bon, ou il a expiré : saisissez celui que l’application affiche maintenant.')
    expect(screen.queryByText(/Invalid TOTP/)).toBeNull()
    expect((screen.getByLabelText('Code à six chiffres') as HTMLInputElement).value).toBe('')
    expect(screen.queryByText('Appareil confirmé : la prochaine connexion demandera son code.')).toBeNull()
  })

  // securite-du-compte#1 (relecture du 01/01/2027) : le facteur de l'inscription disparaît du service avant la confirmation (un
  // second onglet l'a retiré, ou le service l'a effacé) ; le refus rendu ne fermait rien, et le code QR restait avec deux boutons
  // qui échouaient à l'identique. La liste relue tranche, comme pour une réponse perdue.
  it('un code confirmé sur une inscription disparue ferme le code QR, et dit d’ajouter l’appareil de nouveau', async () => {
    render(<SecuriteDuCompte espace="cabinet" />)
    fireEvent.click(await screen.findByRole('button', { name: /Ajouter l’appareil/ }))
    await screen.findByAltText('Code QR de l’appareil « Téléphone »')
    faux.facteurs = []
    fireEvent.change(screen.getByLabelText('Code à six chiffres'), { target: { value: '123456' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmer « Téléphone »' })) })
    expect(await screen.findByLabelText('Nom de l’appareil')).toBeTruthy()
    expect(screen.queryByAltText('Code QR de l’appareil « Téléphone »')).toBeNull()
    expect((await screen.findByRole('alert')).textContent).toBe('L’appareil « Téléphone » n’est plus inscrit : ajoutez-le de nouveau.')
  })

  it('abandonner une inscription déjà retirée ailleurs ferme le code QR, sans erreur', async () => {
    render(<SecuriteDuCompte espace="client" />)
    fireEvent.click(await screen.findByRole('button', { name: /Ajouter l’appareil/ }))
    await screen.findByAltText('Code QR de l’appareil « Téléphone »')
    faux.facteurs = []
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Abandonner' })) })
    expect(faux.appels.filter((a) => a.startsWith('unenroll'))).toEqual(['unenroll f-neuf'])
    expect(await screen.findByLabelText('Nom de l’appareil')).toBeTruthy()
    expect(screen.queryByAltText('Code QR de l’appareil « Téléphone »')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  // RELECTURE ADVERSE DU 12/12/2026 (les premiers écrans) : chaque geste, deux clics dans le même `act`.
  it('deux clics sur « Ajouter l’appareil » ne commencent qu’une inscription ; deux sur « Abandonner » n’en retirent qu’une', async () => {
    render(<SecuriteDuCompte espace="cabinet" />)
    const ajouter = await screen.findByRole('button', { name: 'Ajouter l’appareil' })
    await act(async () => {
      fireEvent.click(ajouter)
      fireEvent.click(ajouter)
    })
    await screen.findByAltText('Code QR de l’appareil « Téléphone »')
    expect(faux.appels.filter((a) => a.startsWith('enroll'))).toEqual(['enroll Téléphone'])
    const abandonner = screen.getByRole('button', { name: 'Abandonner' })
    await act(async () => {
      fireEvent.click(abandonner)
      fireEvent.click(abandonner)
    })
    expect(faux.appels.filter((a) => a.startsWith('unenroll'))).toEqual(['unenroll f-neuf'])
    expect(await screen.findByRole('button', { name: 'Ajouter l’appareil' })).toBeTruthy()
  })

  it('deux clics sur « Retirer « Téléphone » » n’en retirent qu’un, une seule session renouvelée', async () => {
    faux.facteurs = [TELEPHONE]
    faux.niveaux = { currentLevel: 'aal2', nextLevel: 'aal2' }
    render(<SecuriteDuCompte espace="cabinet" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer' }))
    const confirmer = screen.getByRole('button', { name: 'Retirer « Téléphone »' })
    await act(async () => {
      fireEvent.click(confirmer)
      fireEvent.click(confirmer)
    })
    expect(await screen.findByText('« Téléphone » est retiré.')).toBeTruthy()
    expect(faux.appels.filter((a) => a === 'unenroll f1' || a === 'refreshSession')).toEqual(['unenroll f1', 'refreshSession'])
  })

  it('retire un appareil après une confirmation qui le nomme, puis renouvelle la session', async () => {
    faux.facteurs = [TELEPHONE]
    faux.niveaux = { currentLevel: 'aal2', nextLevel: 'aal2' }
    render(<SecuriteDuCompte espace="cabinet" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer' }))
    expect(screen.getByText('Retirer « Téléphone » ? Ses codes ne seront plus acceptés. C’est le dernier appareil confirmé : '
      + 'ce compte se connectera de nouveau avec son seul mot de passe.')).toBeTruthy()
    expect(faux.appels).toEqual(['listFactors'])
    fireEvent.click(screen.getByRole('button', { name: 'Retirer « Téléphone »' }))
    expect(await screen.findByText('« Téléphone » est retiré.')).toBeTruthy()
    expect(faux.appels).toEqual(['listFactors', 'unenroll f1', 'refreshSession', 'listFactors'])
    expect(screen.getByText(/^Aucun appareil n’est inscrit/)).toBeTruthy()
  })

  it('une session qui ne dit plus ce que le service sait propose de l’actualiser, et rien d’autre', async () => {
    faux.niveaux = { currentLevel: 'aal2', nextLevel: 'aal2' }
    render(<SecuriteDuCompte espace="cabinet" />)
    const actualiser = await screen.findByRole('button', { name: 'Actualiser la session' })
    expect(screen.queryByRole('button', { name: /Ajouter l’appareil/ })).toBeNull()
    fireEvent.click(actualiser)
    expect(await screen.findByRole('button', { name: /Ajouter l’appareil/ })).toBeTruthy()
    expect(faux.appels).toEqual(['listFactors', 'refreshSession', 'listFactors'])
  })

  it('tutoie le client, sans aucune forme du cabinet, la liste, la confirmation et l’ajout ouverts', async () => {
    faux.facteurs = [TELEPHONE, { ...TELEPHONE, id: 'f2', friendly_name: 'Tablette', status: 'unverified' }]
    faux.niveaux = { currentLevel: 'aal2', nextLevel: 'aal2' }
    render(<SecuriteDuCompte espace="client" />)
    fireEvent.click((await screen.findAllByRole('button', { name: 'Retirer' }))[0])
    expect(screen.getByText(/ton compte se connectera de nouveau avec ton seul mot de passe/)).toBeTruthy()
    expect(motsDuCabinet(document.body.textContent ?? '')).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    fireEvent.click(screen.getByRole('button', { name: /Ajouter l’appareil/ }))
    expect(await screen.findByText(/^Scanne ce code QR avec ton application/)).toBeTruthy()
    expect(motsDuCabinet(document.body.textContent ?? '')).toEqual([])
  })

  // UNE RÉPONSE PERDUE N'EST PAS UN ÉCHEC (relecture adverse du 13/12/2026) : la liste relue tranche, et la phrase le dit.
  describe('une réponse perdue', () => {
    const lireLeMessage = () => document.body.textContent ?? ''

    it('inscription coupée MAIS aboutie : la phrase dit l’inscription inachevée à retirer, et le nom pris la nomme', async () => {
      faux.coupe = { geste: 'enroll', abouti: true }
      render(<SecuriteDuCompte espace="cabinet" />)
      fireEvent.click(await screen.findByRole('button', { name: /Ajouter l’appareil/ }))
      const alerte = await screen.findByRole('alert')
      expect(alerte.textContent).toContain('l’appareil « Téléphone » est inscrit, mais sa clé ne vous est pas parvenue')
      expect(alerte.textContent).toContain('Retirez cette inscription inachevée dans la liste')
      expect(lireLeMessage()).not.toMatch(/réessayez|Failed to fetch/)
      expect(screen.getByText('Inscription inachevée')).toBeTruthy()
      fireEvent.change(screen.getByLabelText('Nom de l’appareil'), { target: { value: 'Téléphone' } })
      expect(screen.getByText('Une inscription inachevée porte déjà ce nom : retirez-la dans la liste des appareils, ou choisissez un autre nom.')).toBeTruthy()
      expect((screen.getByRole('button', { name: /Ajouter l’appareil/ }) as HTMLButtonElement).disabled).toBe(true)
    })

    it('inscription coupée, la liste relue n’en montre rien : on peut recommencer, la phrase le dit', async () => {
      faux.coupe = { geste: 'enroll', abouti: false }
      render(<SecuriteDuCompte espace="client" />)
      fireEvent.click(await screen.findByRole('button', { name: /Ajouter l’appareil/ }))
      const alerte = await screen.findByRole('alert')
      expect(alerte.textContent).toContain('la liste ne montre aucun appareil « Téléphone » : tu peux ajouter l’appareil de nouveau.')
      expect(lireLeMessage()).not.toMatch(/réessaie|Failed to fetch/)
    })

    it('confirmation coupée MAIS aboutie : la liste relue tranche — confirmé, l’inscription se ferme et l’appareil est dit actif', async () => {
      render(<SecuriteDuCompte espace="cabinet" />)
      fireEvent.click(await screen.findByRole('button', { name: /Ajouter l’appareil/ }))
      await screen.findByAltText('Code QR de l’appareil « Téléphone »')
      faux.coupe = { geste: 'verify', abouti: true }
      fireEvent.change(screen.getByLabelText('Code à six chiffres'), { target: { value: '123456' } })
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmer « Téléphone »' })) })
      expect(await screen.findByText('Appareil confirmé : la prochaine connexion demandera son code.')).toBeTruthy()
      expect(screen.queryByAltText('Code QR de l’appareil « Téléphone »')).toBeNull()
      expect(screen.getByText('Actif')).toBeTruthy()
      expect(lireLeMessage()).not.toMatch(/réessayez|Failed to fetch/)
    })

    it('confirmation coupée, l’appareil reste non confirmé : l’inscription reste ouverte, le code se redonne', async () => {
      render(<SecuriteDuCompte espace="cabinet" />)
      fireEvent.click(await screen.findByRole('button', { name: /Ajouter l’appareil/ }))
      await screen.findByAltText('Code QR de l’appareil « Téléphone »')
      faux.coupe = { geste: 'verify', abouti: false }
      fireEvent.change(screen.getByLabelText('Code à six chiffres'), { target: { value: '123456' } })
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmer « Téléphone »' })) })
      const alerte = await screen.findByRole('alert')
      expect(alerte.textContent).toContain('l’appareil « Téléphone » n’apparaît pas confirmé : saisissez de nouveau le code')
      expect(screen.getByAltText('Code QR de l’appareil « Téléphone »')).toBeTruthy()
      expect((screen.getByLabelText('Code à six chiffres') as HTMLInputElement).value).toBe('')
      expect(lireLeMessage()).not.toMatch(/réessayez|Failed to fetch/)
    })

    it('retrait coupé MAIS abouti : l’appareil a quitté la liste, le retrait est dit fait', async () => {
      faux.facteurs = [TELEPHONE]
      faux.niveaux = { currentLevel: 'aal2', nextLevel: 'aal2' }
      faux.coupe = { geste: 'unenroll', abouti: true }
      render(<SecuriteDuCompte espace="cabinet" />)
      fireEvent.click(await screen.findByRole('button', { name: 'Retirer' }))
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retirer « Téléphone »' })) })
      expect(await screen.findByText('« Téléphone » est retiré ; la session s’actualisera à son prochain renouvellement.')).toBeTruthy()
      expect(lireLeMessage()).not.toMatch(/réessayez|Failed to fetch/)
    })

    it('retrait coupé, l’appareil figure toujours : il n’est pas retiré, la phrase le dit', async () => {
      faux.facteurs = [TELEPHONE]
      faux.niveaux = { currentLevel: 'aal2', nextLevel: 'aal2' }
      faux.coupe = { geste: 'unenroll', abouti: false }
      render(<SecuriteDuCompte espace="client" />)
      fireEvent.click(await screen.findByRole('button', { name: 'Retirer' }))
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retirer « Téléphone »' })) })
      const alerte = await screen.findByRole('alert')
      expect(alerte.textContent).toContain('« Téléphone » figure toujours dans la liste : l’appareil n’est pas retiré, tu peux recommencer.')
      expect(lireLeMessage()).not.toMatch(/réessaie|Failed to fetch/)
    })

    it('« Abandonner » coupé mais abouti : l’inscription se ferme', async () => {
      render(<SecuriteDuCompte espace="cabinet" />)
      fireEvent.click(await screen.findByRole('button', { name: /Ajouter l’appareil/ }))
      await screen.findByAltText('Code QR de l’appareil « Téléphone »')
      faux.coupe = { geste: 'unenroll', abouti: true }
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Abandonner' })) })
      expect(await screen.findByRole('button', { name: /Ajouter l’appareil/ })).toBeTruthy()
      expect(screen.queryByAltText('Code QR de l’appareil « Téléphone »')).toBeNull()
      expect(lireLeMessage()).not.toMatch(/réessayez|Failed to fetch/)
    })
  })
})

// Le téléphone qui affiche le code QR ne peut pas le scanner (parcours du praticien, 18/12/2026) : un lien ouvre l'adresse
// `otpauth://` que le service rend, telle quelle, dans l'application d'authentification du même appareil.
describe('le lien vers l’application d’authentification', () => {
  const URI = `otpauth://totp/Banc:moi@exemple.fr?secret=${SECRET}&issuer=Banc`

  it('au cabinet, vouvoyé, l’adresse du service telle quelle, à côté de « Copier la clé »', async () => {
    faux.uri = URI
    render(<SecuriteDuCompte espace="cabinet" />)
    await screen.findByText(/^Aucun appareil n’est inscrit : ce compte/)
    fireEvent.click(screen.getByRole('button', { name: /Ajouter l’appareil/ }))
    const lien = await screen.findByRole('link', { name: 'Ouvrir dans votre application d’authentification' })
    expect(lien.getAttribute('href')).toBe(URI)
    expect(lien.parentElement).toBe(screen.getByRole('button', { name: 'Copier la clé' }).parentElement)
  })

  it('au client, tutoyé ; le lien part avec le code QR, une fois l’appareil confirmé', async () => {
    faux.uri = URI
    render(<SecuriteDuCompte espace="client" />)
    await screen.findByText(/^Aucun appareil n’est inscrit/)
    fireEvent.click(screen.getByRole('button', { name: /Ajouter l’appareil/ }))
    const lien = await screen.findByRole('link', { name: 'Ouvrir dans ton application d’authentification' })
    expect(lien.getAttribute('href')).toBe(URI)
    expect(motsDuCabinet(document.body.textContent ?? '')).toEqual([])
    fireEvent.change(screen.getByLabelText('Code à six chiffres'), { target: { value: '123456' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmer « Téléphone »' })) })
    await screen.findByText('Actif')
    expect(screen.queryByRole('link')).toBeNull()
    expect(document.body.innerHTML).not.toContain('otpauth:')
  })

  it('sans adresse otpauth:// rendue par le service, aucun lien', async () => {
    faux.uri = 'javascript:alert(1)'
    render(<SecuriteDuCompte espace="cabinet" />)
    await screen.findByText(/^Aucun appareil n’est inscrit : ce compte/)
    fireEvent.click(screen.getByRole('button', { name: /Ajouter l’appareil/ }))
    await screen.findByAltText('Code QR de l’appareil « Téléphone »')
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByRole('button', { name: 'Copier la clé' })).toBeTruthy()
  })
})
