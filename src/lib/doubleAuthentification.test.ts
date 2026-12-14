import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import {
  MOTS, codeSaisi, constatDApresLaRelecture, estUneReponseDuServicePerdue, etatDeLaSession, etatDuCompte, facteurDe, gesteCoupeDit, messageDuService, niveauDuJeton, niveauxDeLaSession, nomPropose,
  porteDeLApplication, refusDuCode, refusDuNom, registreDe, secretEnGroupes, type Constat, type Etape, type Facteur, type GesteCoupe, type FacteurDuService, type Registre,
  type SessionLue,
} from './doubleAuthentification'
import { motsDuCabinet } from './espaceVentes'

// LA DOUBLE AUTHENTIFICATION, PREMIER TEMPS (ligne 51.5, étape C7) : l'état d'un compte, la porte de l'application, les refus
// dits avant le clic, et les mots des deux espaces. La porte se calcule sur la session que l'application tient — le même
// calcul que `getAuthenticatorAssuranceLevel()` d'auth-js, confronté ici au vrai client, sans aucun appel réseau.

const b64url = (valeur: unknown) => Buffer.from(JSON.stringify(valeur)).toString('base64url')
const jeton = (charge: Record<string, unknown>) => `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(charge)}.c2lnbmF0dXJl`

const VERIFIE: FacteurDuService = { id: 'f1', friendly_name: 'Téléphone', factor_type: 'totp', status: 'verified', created_at: '2026-11-01T09:00:00Z' }
const INACHEVE: FacteurDuService = { id: 'f2', friendly_name: 'Tablette', factor_type: 'totp', status: 'unverified', created_at: '2026-11-02T09:00:00Z' }

function session(charge: Record<string, unknown>, factors?: FacteurDuService[]): SessionLue {
  return { access_token: jeton({ sub: 'u1', ...charge }), user: { factors } }
}

const CAS = {
  'aal1, sans facteur': session({ aal: 'aal1' }),
  'aal1, un facteur vérifié': session({ aal: 'aal1' }, [VERIFIE]),
  'aal2, un facteur vérifié': session({ aal: 'aal2' }, [VERIFIE]),
  'aal2, plus aucun facteur': session({ aal: 'aal2' }, []),
  'aal1, un facteur inachevé seul': session({ aal: 'aal1' }, [INACHEVE]),
  'sans revendication, un facteur vérifié': session({}, [VERIFIE]),
}

describe('le niveau d’une session', () => {
  it('se lit dans le jeton : aal1, aal2, nul sans revendication ou sur un jeton illisible', () => {
    expect(niveauDuJeton(jeton({ aal: 'aal1' }))).toBe('aal1')
    expect(niveauDuJeton(jeton({ aal: 'aal2', nom: 'Hélène ~~~ ???' }))).toBe('aal2')
    expect(niveauDuJeton(jeton({}))).toBeNull()
    expect(niveauDuJeton(jeton({ aal: 'aal3' }))).toBeNull()
    expect(niveauDuJeton('faux')).toBeNull()
    expect(niveauDuJeton('a.%%%.c')).toBeNull()
    expect(niveauDuJeton(`a.${Buffer.from('[1]').toString('base64url')}.c`)).toBeNull()
  })

  it('est celui que rend le vrai client auth-js, sans appel au service', async () => {
    for (const [nom, s] of Object.entries(CAS)) {
      const memoire = new Map<string, string>()
      memoire.set('cle-essai', JSON.stringify({
        access_token: s.access_token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', aud: 'authenticated', factors: s.user.factors },
      }))
      const client = createClient('https://fictif.supabase.co', 'sb_publishable_fictif', {
        auth: {
          storageKey: 'cle-essai', persistSession: true, autoRefreshToken: false, detectSessionInUrl: false,
          storage: { getItem: (k) => memoire.get(k) ?? null, setItem: (k, v) => { memoire.set(k, v) }, removeItem: (k) => { memoire.delete(k) } },
        },
        global: { fetch: () => { throw new Error('aucun appel au service n’est attendu') } },
      })
      const { data, error } = await client.auth.mfa.getAuthenticatorAssuranceLevel()
      expect(error, nom).toBeNull()
      const attendu = niveauxDeLaSession(s)
      expect({ actuel: data?.currentLevel ?? null, suivant: data?.nextLevel ?? null }, nom).toEqual(attendu)
    }
  })
})

describe('l’état d’un compte et la porte de l’application', () => {
  it('sur la session : seul un facteur vérifié sans code donné ferme la porte', () => {
    const etats = Object.fromEntries(Object.entries(CAS).map(([nom, s]) => [nom, etatDeLaSession(s)]))
    expect(etats).toEqual({
      'aal1, sans facteur': 'sans-facteur',
      'aal1, un facteur vérifié': 'code-a-donner',
      'aal2, un facteur vérifié': 'verifie',
      'aal2, plus aucun facteur': 'jeton-a-rafraichir',
      'aal1, un facteur inachevé seul': 'sans-facteur',
      // Le côté fermé : un jeton qui ne dit pas aal2 devant un facteur vérifié demande le code.
      'sans revendication, un facteur vérifié': 'code-a-donner',
    })
    expect(Object.values(etats).map(porteDeLApplication)).toEqual(['ouverte', 'code', 'ouverte', 'ouverte', 'ouverte', 'code'])
    // Les sessions des bancs et des tests d'avant (un jeton qui n'en est pas un, aucun facteur) : la porte reste ouverte.
    expect(porteDeLApplication(etatDeLaSession({ access_token: 'faux', user: {} }))).toBe('ouverte')
  })

  it('sur la liste lue au service : le jeton ou la copie de l’utilisateur en retard se disent « à rafraîchir »', () => {
    const verifie: Facteur = facteurDe(VERIFIE)
    const inacheve: Facteur = facteurDe(INACHEVE)
    // Le facteur retiré : le service n'en a plus, la session garde aal2 ou la copie qui le comptait.
    expect(etatDuCompte({ actuel: 'aal2', suivant: 'aal2' }, [])).toBe('jeton-a-rafraichir')
    expect(etatDuCompte({ actuel: 'aal1', suivant: 'aal2' }, [inacheve])).toBe('jeton-a-rafraichir')
    // Un facteur vérifié que la copie de la session ne connaît pas encore.
    expect(etatDuCompte({ actuel: 'aal1', suivant: 'aal1' }, [verifie])).toBe('jeton-a-rafraichir')
    expect(etatDuCompte({ actuel: 'aal1', suivant: 'aal1' }, [inacheve])).toBe('sans-facteur')
    expect(etatDuCompte({ actuel: 'aal2', suivant: 'aal2' }, [verifie, inacheve])).toBe('verifie')
    expect(etatDuCompte({ actuel: 'aal1', suivant: 'aal2' }, [verifie])).toBe('code-a-donner')
    // Sans liste, les seuls niveaux.
    expect(etatDuCompte({ actuel: 'aal1', suivant: 'aal2' }, null)).toBe('code-a-donner')
    expect(etatDuCompte({ actuel: null, suivant: 'aal2' }, null)).toBe('code-a-donner')
    expect(etatDuCompte({ actuel: 'aal2', suivant: 'aal2' }, null)).toBe('verifie')
    expect(etatDuCompte({ actuel: 'aal1', suivant: 'aal1' }, null)).toBe('sans-facteur')
  })
})

describe('les refus dits avant le clic', () => {
  it('un code a six chiffres, ses espaces retirés', () => {
    expect(refusDuCode('123456')).toBeNull()
    expect(refusDuCode(' 123 456 ')).toBeNull()
    expect(refusDuCode('123 456')).toBeNull()
    expect(codeSaisi('123 456')).toBe('123456')
    for (const mauvais of ['', '12345', '1234567', '12345a', '123-456', '١٢٣٤٥٦', '１２３４５６']) {
      expect(refusDuCode(mauvais), mauvais).toBe('Le code compte six chiffres, sans lettre ni signe.')
    }
  })

  it('un nom non vide, qu’aucun appareil ne porte ; le nom proposé n’est jamais pris', () => {
    const tel = facteurDe(VERIFIE)
    expect(refusDuNom('  ', [], 'vous')).toBe('Donnez un nom à cet appareil.')
    expect(refusDuNom('', [], 'tu')).toBe('Donne un nom à cet appareil.')
    expect(refusDuNom(' Téléphone ', [tel], 'vous')).toBe('Un appareil porte déjà ce nom : choisissez-en un autre.')
    expect(refusDuNom('Tablette', [tel], 'tu')).toBeNull()
    // Une inscription inachevée (non confirmée) qui porte le nom : le refus la nomme et dit de la retirer (13/12/2026).
    const orphelin = facteurDe(INACHEVE)
    expect(refusDuNom('Tablette', [tel, orphelin], 'vous')).toBe('Une inscription inachevée porte déjà ce nom : retirez-la dans la liste des appareils, ou choisissez un autre nom.')
    expect(refusDuNom('Tablette', [orphelin], 'tu')).toBe('Une inscription inachevée porte déjà ce nom : retire-la dans la liste des appareils, ou choisis un autre nom.')
    expect(refusDuNom('Tablette', [orphelin], 'neutre')).toBe('Une inscription inachevée porte déjà ce nom : la retirer dans la liste des appareils, ou choisir un autre nom.')
    expect(nomPropose([])).toBe('Téléphone')
    expect(nomPropose([tel])).toBe('Appareil 2')
    expect(nomPropose([tel, { ...tel, id: 'x', nom: 'Appareil 2' }])).toBe('Appareil 3')
    expect(refusDuNom(nomPropose([tel]), [tel], 'vous')).toBeNull()
  })

  it('la clé se montre par groupes de quatre', () => {
    expect(secretEnGroupes('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP')).toBe('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP')
    expect(secretEnGroupes('ABCDEF')).toBe('ABCD EF')
  })
})

const GESTES_COUPES: GesteCoupe[] = ['inscription', 'confirmation', 'retrait']
const CONSTATS: Constat[] = ['fait', 'pas-fait', 'absent', 'inconnu']
const TOUTES_LES_COUPURES = (registre: Registre) => GESTES_COUPES.flatMap((g) => CONSTATS.map((c) => gesteCoupeDit(g, c, 'Téléphone', registre)))

describe('les mots des deux espaces', () => {
  const ETAPES: Etape[] = ['lecture', 'inscription', 'verification', 'retrait', 'actualisation']
  const CODES = [
    'mfa_verification_failed', 'mfa_challenge_expired', 'insufficient_aal', 'mfa_factor_name_conflict', 'too_many_enrolled_mfa_factors',
    'mfa_factor_not_found', 'mfa_totp_enroll_not_enabled', 'mfa_ip_address_mismatch', 'over_request_rate_limit', 'session_not_found', 'inconnu',
  ]
  const textes = (registre: Registre) => [
    ...Object.values(MOTS[registre]).map((m) => (typeof m === 'function' ? `${m('Téléphone', true)} ${m('Téléphone', false)}` : m)),
    ...ETAPES.flatMap((etape) => CODES.map((code) => messageDuService(etape, { code, message: 'refus du service' }, registre))),
    messageDuService('lecture', { name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' }, registre),
    refusDuNom('', [], registre) ?? '', refusDuNom('Téléphone', [facteurDe(VERIFIE)], registre) ?? '',
    refusDuNom('Tablette', [facteurDe(INACHEVE)], registre) ?? '', ...TOUTES_LES_COUPURES(registre),
  ]

  it('le client est tutoyé, sans aucune forme du cabinet (MOTS_DU_CABINET)', () => {
    expect(textes('tu').flatMap(motsDuCabinet)).toEqual([])
    expect(registreDe('client')).toBe('tu')
  })

  it('le cabinet est vouvoyé, sans tutoiement', () => {
    expect(textes('vous').filter((t) => /\b(tu|ton|ta|tes|toi)\b/i.test(t))).toEqual([])
    expect(registreDe('cabinet')).toBe('vous')
  })

  it('un refus se lit à son code, et un refus inconnu se dit avec son message — jamais une erreur nue', () => {
    expect(messageDuService('verification', { code: 'mfa_verification_failed', status: 422 }, 'vous')).toMatch(/^Ce code n’est pas le bon/)
    expect(messageDuService('retrait', { code: 'insufficient_aal', status: 401 }, 'tu')).toMatch(/^Le service demande d’abord le code/)
    expect(messageDuService('inscription', { status: 429 }, 'vous')).toMatch(/^Trop de tentatives/)
    expect(messageDuService('inscription', { name: 'AuthSessionMissingError', status: 400 }, 'tu')).toBe('La session a pris fin : reconnecte-toi.')
    expect(messageDuService('retrait', { message: 'Boom' }, 'vous')).toBe('L’appareil n’a pas pu être retiré : Boom')
    expect(messageDuService('lecture', null, 'vous')).toBe('La sécurité du compte n’a pas pu être lue : erreur inattendue. Réessayez dans quelques minutes.')
    expect(messageDuService('lecture', 'texte levé', 'tu')).toBe('La sécurité du compte n’a pas pu être lue : texte levé')
  })

  it('une panne du service (statuts 502 à 530 d’une requête « à réessayer ») se dit à chaque registre ; le 500 garde le message du service', () => {
    for (const statut of [502, 503, 504, 520, 530]) {
      const e = { name: 'AuthRetryableFetchError', status: statut, message: 'Bad Gateway' }
      expect(messageDuService('verification', e, 'vous'), `${statut}`).toBe('Le service de connexion est momentanément indisponible. Réessayez dans un instant.')
      expect(messageDuService('verification', e, 'tu'), `${statut}`).toBe('Le service de connexion est momentanément indisponible. Réessaie dans un instant.')
      expect(messageDuService('verification', e, 'neutre'), `${statut}`).toBe('Le service de connexion est momentanément indisponible. Réessayer dans un instant.')
    }
    const smtp = { name: 'AuthRetryableFetchError', status: 500, message: 'Error sending recovery email' }
    expect(messageDuService('verification', smtp, 'vous')).toBe('Le code n’a pas pu être vérifié : Error sending recovery email')
    expect(messageDuService('verification', { name: 'AuthRetryableFetchError', status: 501, message: 'Not Implemented' }, 'tu'))
      .toBe('Le code n’a pas pu être vérifié : Not Implemented')
  })
})

// LE REGISTRE NEUTRE : le code demandé après un lien « Mot de passe oublié » arrive avant que le rôle soit lu (App.tsx), donc avant de savoir
// s'il faut vouvoyer le cabinet ou tutoyer le client ; il parle comme l'écran du nouveau mot de passe, à l'infinitif.
describe('le registre neutre du code, avant que le rôle soit lu', () => {
  const ETAPES: Etape[] = ['lecture', 'inscription', 'verification', 'retrait', 'actualisation']
  const CODES = [
    'mfa_verification_failed', 'mfa_challenge_expired', 'insufficient_aal', 'mfa_factor_name_conflict', 'too_many_enrolled_mfa_factors',
    'mfa_factor_not_found', 'mfa_totp_enroll_not_enabled', 'mfa_ip_address_mismatch', 'over_request_rate_limit', 'session_not_found', 'inconnu',
  ]
  const textes = () => [
    ...Object.values(MOTS.neutre).map((m) => (typeof m === 'function' ? `${m('Téléphone', true)} ${m('Téléphone', false)}` : m)),
    ...ETAPES.flatMap((etape) => CODES.map((code) => messageDuService(etape, { code, message: 'refus du service' }, 'neutre'))),
    messageDuService('verification', { name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' }, 'neutre'),
    messageDuService('verification', undefined, 'neutre'),
    refusDuNom('', [], 'neutre') ?? '', refusDuNom('Téléphone', [facteurDe(VERIFIE)], 'neutre') ?? '',
    refusDuNom('Tablette', [facteurDe(INACHEVE)], 'neutre') ?? '', ...TOUTES_LES_COUPURES('neutre'),
  ]

  it('ne tutoie ni ne vouvoie : aucun pronom, aucun possessif, aucune forme de « vous »', () => {
    expect(textes().filter((t) => /(?<![\p{L}\p{N}_])(tu|toi|ton|ta|tes|te|vous|votre|vos)(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}_])t['’]/iu.test(t))).toEqual([])
    expect(textes().flatMap(motsDuCabinet)).toEqual([])
  })

  it('ne donne aucun ordre à l’impératif de la deuxième personne', () => {
    expect(textes().filter((t) => /\b(saisis|saisissez|déconnecte|déconnectez|reconnecte|reconnectez|recommence|recommencez|réessaie|réessayez|actualise|actualisez|choisis|choisissez|retire|retirez|recopie|recopiez|attends|attendez|vérifie|vérifiez|donnez|inscris|inscrivez|demandez|prévenez|préviens)\b/i.test(t))).toEqual([])
  })

  it('porte les mêmes clés que les deux autres registres', () => {
    expect(Object.keys(MOTS.neutre).sort()).toEqual(Object.keys(MOTS.vous).sort())
    expect(MOTS.neutre.invitationCodeRecuperation).toBe('Avant de choisir un nouveau mot de passe, saisir le code à six chiffres qu’affiche l’application d’authentification.')
  })

  it('dit chaque refus connu, comme les autres registres, à l’infinitif', () => {
    expect(messageDuService('verification', { code: 'mfa_verification_failed', status: 422 }, 'neutre'))
      .toBe('Ce code n’est pas le bon, ou il a expiré : saisir celui que l’application affiche maintenant.')
    expect(messageDuService('verification', { status: 429 }, 'neutre')).toBe('Trop de tentatives en peu de temps : attendre quelques minutes, puis réessayer.')
    expect(messageDuService('verification', { name: 'AuthSessionMissingError', status: 400 }, 'neutre')).toBe('La session a pris fin : se reconnecter.')
    expect(messageDuService('verification', { name: 'AuthRetryableFetchError', status: 0 }, 'neutre'))
      .toBe('Le service de connexion n’a pas répondu : vérifier la connexion à Internet, puis réessayer.')
    expect(messageDuService('verification', undefined, 'neutre')).toBe('Le code n’a pas pu être vérifié : erreur inattendue. Réessayer ; si cela dure, prévenir le cabinet.')
    expect(refusDuNom('', [], 'neutre')).toBe('Donner un nom à cet appareil.')
  })

  it('les deux registres existants ne changent pas d’un caractère', () => {
    expect(MOTS.vous.invitationCodeRecuperation).toBe('Avant de choisir un nouveau mot de passe, saisissez le code à six chiffres qu’affiche votre application d’authentification.')
    expect(MOTS.tu.invitationCodeRecuperation).toBe('Avant de choisir un nouveau mot de passe, saisis le code à six chiffres qu’affiche ton application d’authentification.')
    expect(registreDe('cabinet')).toBe('vous')
    expect(registreDe('client')).toBe('tu')
  })
})

// UNE RÉPONSE PERDUE N'EST PAS UN ÉCHEC (13/12/2026) : ce que la liste relue dit d'un geste coupé, et la phrase qui le dit.
describe('un geste dont la réponse s’est perdue', () => {
  const tel = facteurDe(VERIFIE)
  const tablette = facteurDe(INACHEVE)

  it('se reconnaît à une requête sans réponse (statut 0, « Failed to fetch »), jamais à un refus rendu', () => {
    expect(estUneReponseDuServicePerdue({ name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' })).toBe(true)
    expect(estUneReponseDuServicePerdue(new TypeError('Load failed'))).toBe(true)
    expect(estUneReponseDuServicePerdue('TypeError: Failed to fetch')).toBe(true)
    expect(estUneReponseDuServicePerdue({ code: 'mfa_verification_failed', status: 422, message: 'Invalid TOTP code entered' })).toBe(false)
    expect(estUneReponseDuServicePerdue({ name: 'AuthRetryableFetchError', status: 500, message: 'Error sending recovery email' })).toBe(false)
    expect(estUneReponseDuServicePerdue(null)).toBe(false)
    // COUP-Q1 (A) : une passerelle en amont (502 à 530) a répondu à la place du service, la liste relue tranche.
    expect(estUneReponseDuServicePerdue({ name: 'AuthRetryableFetchError', status: 502, message: 'Bad Gateway' })).toBe(true)
    expect(estUneReponseDuServicePerdue({ name: 'AuthRetryableFetchError', status: 530, message: 'x' })).toBe(true)
    expect(estUneReponseDuServicePerdue({ name: 'AuthRetryableFetchError', status: 501, message: 'x' })).toBe(false)
  })

  it('le constat se tire de la seule liste relue ; une liste non relue ne tranche rien', () => {
    expect(constatDApresLaRelecture('inscription', null, { id: '', nom: 'Tablette' })).toBe('inconnu')
    expect(constatDApresLaRelecture('inscription', [tel], { id: '', nom: 'Tablette' })).toBe('pas-fait')
    expect(constatDApresLaRelecture('inscription', [tel, tablette], { id: '', nom: ' Tablette ' })).toBe('fait')
    expect(constatDApresLaRelecture('inscription', [tel], { id: '', nom: 'Téléphone' })).toBe('inconnu')
    expect(constatDApresLaRelecture('confirmation', [tel, tablette], tablette)).toBe('pas-fait')
    expect(constatDApresLaRelecture('confirmation', [tel, { ...tablette, verifie: true }], tablette)).toBe('fait')
    expect(constatDApresLaRelecture('confirmation', [tel], tablette)).toBe('absent')
    expect(constatDApresLaRelecture('confirmation', null, tablette)).toBe('inconnu')
    expect(constatDApresLaRelecture('retrait', [tel, tablette], tablette)).toBe('pas-fait')
    expect(constatDApresLaRelecture('retrait', [tel], tablette)).toBe('fait')
    expect(constatDApresLaRelecture('retrait', null, tablette)).toBe('inconnu')
  })

  it('chaque phrase nomme l’appareil et ne dit jamais « réessayer » comme sur un échec net ; elle respecte son registre', () => {
    for (const registre of ['vous', 'tu', 'neutre'] as const) {
      const phrases = TOUTES_LES_COUPURES(registre)
      expect(phrases.every((p) => p.startsWith('La connexion à internet s’est coupée avant la réponse') && p.includes('« Téléphone »')), registre).toBe(true)
      expect(phrases.filter((p) => /réessay/i.test(p)), registre).toEqual([])
    }
  })
})
