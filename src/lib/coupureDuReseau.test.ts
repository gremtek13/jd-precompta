import { describe, expect, it } from 'vitest'
import {
  COUPURE_AVANT_LA_REPONSE, COUPURE_D_UNE_LECTURE, estUneCoupureDuReseau, estUneErreurDePasserelle, gesteDImportCoupe, gesteDuCabinetCoupe,
  PASSERELLE_AVANT_LA_REPONSE, remplacerLaCoupure,
} from './coupureDuReseau'
import { messageErreur } from './messageErreur'
import { GESTE_PEUT_ETRE_ENREGISTRE, issueDuGesteRefuse, refusDuGesteDeCaisse } from './caisseClient'

// UNE CONNEXION COUPÉE, DITE EN FRANÇAIS (relecture adverse de l'espace du praticien, 12/12/2026) : reconnue aux seuls messages des
// moteurs, sous les formes que supabase-js leur donne ; jamais un refus de la base.
describe('estUneCoupureDuReseau', () => {
  it('reconnaît les messages des trois moteurs, nus ou portés par supabase-js', () => {
    expect(estUneCoupureDuReseau(new TypeError('Load failed'))).toBe(true)
    expect(estUneCoupureDuReseau(new TypeError('Failed to fetch'))).toBe(true)
    expect(estUneCoupureDuReseau(new TypeError('NetworkError when attempting to fetch resource.'))).toBe(true)
    // postgrest-js : un objet nu, le message préfixé du nom de l'erreur.
    expect(estUneCoupureDuReseau({ message: 'TypeError: Load failed', details: '', hint: '', code: '' })).toBe(true)
    // Un message composé qui l'enchâsse (la vérification des doublons au dépôt).
    expect(estUneCoupureDuReseau(new Error('Vérification des doublons impossible : TypeError: Failed to fetch'))).toBe(true)
  })

  it('ne prend pour une coupure ni un refus de la base, ni une erreur sans message', () => {
    expect(estUneCoupureDuReseau({ message: 'new row violates row-level security policy', code: '42501' })).toBe(false)
    expect(estUneCoupureDuReseau({ message: 'Ta caisse passerait sous zéro le 12/03/2026.', code: 'P0001' })).toBe(false)
    expect(estUneCoupureDuReseau(null)).toBe(false)
    expect(estUneCoupureDuReseau({})).toBe(false)
  })
})

describe('la coupure, à la source (12/12/2026)', () => {
  it('reste reconnue après sa traduction par messageErreur, recomposée dans une autre erreur', () => {
    const recomposee = new Error(`Vérification des doublons impossible : ${messageErreur(new TypeError('Load failed'))}`)
    expect(estUneCoupureDuReseau(recomposee)).toBe(true)
    expect(estUneCoupureDuReseau(new Error(`Lecture impossible : ${COUPURE_D_UNE_LECTURE}`))).toBe(true)
  })
  it('un morceau de l’application non chargé n’est pas une coupure : il a sa phrase', () => {
    expect(estUneCoupureDuReseau(new TypeError('Failed to fetch dynamically imported module: x.js'))).toBe(false)
  })
  it('remplacerLaCoupure ne touche qu’au fragment du moteur', () => {
    expect(remplacerLaCoupure('TypeError: Load failed')).toBe(COUPURE_AVANT_LA_REPONSE)
    expect(remplacerLaCoupure('NetworkError when attempting to fetch resource.')).toBe(COUPURE_AVANT_LA_REPONSE)
    expect(remplacerLaCoupure('Taux de change illisibles : TypeError: Failed to fetch'))
      .toMatch(/^Taux de change illisibles : la connexion à internet s’est coupée avant la réponse — /)
    expect(remplacerLaCoupure('duplicate key value')).toBe('duplicate key value')
  })
})

describe('le refus d’un geste de caisse, aux mots du client', () => {
  it('une coupure : la phrase qui dit le geste peut-être enregistré, seule, sans « n’a pas été »', () => {
    const refus = refusDuGesteDeCaisse({ message: 'TypeError: Load failed', code: '' })
    expect(refus).toBe(GESTE_PEUT_ETRE_ENREGISTRE)
    expect(issueDuGesteRefuse('Ta saisie n’a pas été enregistrée', refus))
      .toBe(`La${GESTE_PEUT_ETRE_ENREGISTRE.slice(2)}.`)
  })

  it('un refus de la base : ses mots, derrière ce qui n’a pas été fait', () => {
    const refus = refusDuGesteDeCaisse({ message: 'Ta caisse passerait sous zéro.', code: 'P0001' })
    expect(issueDuGesteRefuse('Ta saisie n’a pas été enregistrée', refus)).toBe('Ta saisie n’a pas été enregistrée : Ta caisse passerait sous zéro.')
    expect(refusDuGesteDeCaisse({})).toBe('raison inconnue')
  })
})

describe('le geste du cabinet parti sans réponse', () => {
  it('dit le geste peut-être fait, en français, sur une coupure seulement', () => {
    expect(gesteDuCabinetCoupe({ message: 'TypeError: Load failed' }, 'l’échéance est peut-être enregistrée'))
      .toBe('La connexion à internet s’est coupée avant la réponse : l’échéance est peut-être enregistrée. Relisez la liste une fois le réseau revenu, avant de recommencer.')
    expect(gesteDuCabinetCoupe({ message: 'permission denied', code: '42501' }, 'x')).toBeNull()
  })

  // Le troisième paramètre nomme ce qui se relit quand l'écran n'est pas une liste (le plan, le modèle, une carte de réglage) ;
  // omis, la phrase d'hier à l'octet.
  it('nomme ce qui se relit, « la liste » par défaut', () => {
    const coupure = { message: 'TypeError: Failed to fetch' }
    expect(gesteDuCabinetCoupe(coupure, 'le plan est peut-être réglé', 'le plan du dossier'))
      .toBe('La connexion à internet s’est coupée avant la réponse : le plan est peut-être réglé. Relisez le plan du dossier une fois le réseau revenu, avant de recommencer.')
    expect(gesteDuCabinetCoupe(coupure, 'x', undefined)).toBe(gesteDuCabinetCoupe(coupure, 'x'))
    expect(gesteDuCabinetCoupe(coupure, 'x')).toContain('. Relisez la liste une fois le réseau revenu, avant de recommencer.')
    expect(gesteDuCabinetCoupe({ message: 'permission denied' }, 'x', 'le plan')).toBeNull()
  })
})

// COUP-Q1 (A), 14/12/2026 : une erreur de passerelle (502 à 530) est une réponse perdue, partout.
describe('une erreur de passerelle est une réponse perdue (COUP-Q1)', () => {
  it('reconnue au statut d’auth-js ou du stockage, ou au corps que postgrest-js recopie', () => {
    for (const statut of [502, 503, 504, 520, 524, 530]) {
      expect(estUneErreurDePasserelle({ name: 'AuthRetryableFetchError', status: statut, message: 'Bad Gateway' }), `auth ${statut}`).toBe(true)
      expect(estUneErreurDePasserelle({ __isStorageError: true, status: statut, message: 'x' }), `stockage ${statut}`).toBe(true)
      expect(estUneErreurDePasserelle({ message: `error code: ${statut}` }), `relais ${statut}`).toBe(true)
    }
    expect(estUneErreurDePasserelle({ __isStorageError: true, statusCode: '502', message: 'x' })).toBe(true)
    expect(estUneErreurDePasserelle({ message: '<html><head><title>502 Bad Gateway</title></head></html>' })).toBe(true)
    expect(estUneErreurDePasserelle({ message: '<title>example.com | 522: Connection timed out</title>' })).toBe(true)
    expect(estUneErreurDePasserelle({ message: '504 Gateway Time-out' })).toBe(true)
    expect(estUneErreurDePasserelle({ message: 'An invalid response was received from the upstream server' })).toBe(true)
    expect(estUneErreurDePasserelle('The upstream server is timing out')).toBe(true)
    // Les bornes : ni 500, ni 501, ni 531 ; un refus de la base garde le sien ; un 503 de PostgREST lui-même n'en est pas.
    for (const statut of [500, 501, 531]) {
      expect(estUneErreurDePasserelle({ name: 'AuthRetryableFetchError', status: statut, message: 'x' }), `auth ${statut}`).toBe(false)
      expect(estUneErreurDePasserelle({ message: `error code: ${statut}` }), `relais ${statut}`).toBe(false)
    }
    expect(estUneErreurDePasserelle({ name: 'AuthApiError', status: 502, message: 'Bad Gateway' })).toBe(false)
    expect(estUneErreurDePasserelle({ code: 'PGRST001', message: 'Database client error. Retrying the connection.' })).toBe(false)
    expect(estUneErreurDePasserelle({ message: 'La facture 502 est déjà validée.' })).toBe(false)
    expect(estUneErreurDePasserelle({ message: 'Bad Gateway' })).toBe(false)
    expect(estUneErreurDePasserelle(null)).toBe(false)
  })

  it('les gestes la disent « peut-être fait » ; messageErreur ne recopie jamais la page du relais', () => {
    const passerelle = { message: '<html><title>502 Bad Gateway</title></html>' }
    expect(estUneCoupureDuReseau(passerelle)).toBe(true)
    expect(gesteDuCabinetCoupe(passerelle, 'l’échéance est peut-être enregistrée')).toContain('l’échéance est peut-être enregistrée')
    expect(messageErreur(passerelle)).toBe(PASSERELLE_AVANT_LA_REPONSE)
    expect(messageErreur('error code: 520')).toBe(PASSERELLE_AVANT_LA_REPONSE)
    expect(PASSERELLE_AVANT_LA_REPONSE).toContain('un enregistrement a peut-être abouti')
    // Recomposée dans un message plus long, elle se reconnaît encore.
    expect(estUneCoupureDuReseau(new Error(`Le dépôt : ${messageErreur(passerelle)}`))).toBe(true)
    expect(messageErreur({ message: 'permission denied' })).toBe('permission denied')
  })

  // erreurs-coupures#2 (01/01/2027) : la connexion de l'utilisateur tient, c'est le service qui n'a pas répondu. « La connexion à
  // internet s'est coupée… une fois le réseau revenu » l'envoyait vérifier son wifi, et contredisait `messageErreur`.
  it('un geste coupé par un relais le dit du service, jamais de la connexion à internet (erreurs-coupures#2)', () => {
    const passerelle = { message: '<html><title>502 Bad Gateway</title></html>' }
    const dit = gesteDuCabinetCoupe(passerelle, 'l’échéance est peut-être enregistrée', 'les échéances')
    expect(dit).toBe('Le service n’a pas rendu sa réponse (un relais en amont a répondu à sa place) : l’échéance est peut-être '
      + 'enregistrée. Relisez les échéances avant de recommencer.')
    expect(gesteDuCabinetCoupe({ name: 'AuthRetryableFetchError', status: 524, message: 'x' }, 'x')).toMatch(/^Le service n’a pas rendu sa réponse/)
    // Déjà dite par `messageErreur`, puis recomposée : toujours le service, et toujours une réponse perdue.
    expect(gesteDuCabinetCoupe(new Error(`Le dépôt : ${messageErreur('error code: 520')}`), 'x')).toMatch(/^Le service n’a pas rendu sa réponse/)
    expect(estUneCoupureDuReseau(new Error(`x : ${dit}`))).toBe(true)
    // La coupure garde sa phrase, à l'octet.
    expect(gesteDuCabinetCoupe({ message: 'TypeError: Load failed' }, 'x'))
      .toBe('La connexion à internet s’est coupée avant la réponse : x. Relisez la liste une fois le réseau revenu, avant de recommencer.')
    // L'import et le retrait, dans les deux registres.
    expect(gesteDImportCoupe('import', 'client', passerelle)).toBe('Le service n’a pas rendu sa réponse (un relais en amont a répondu à sa '
      + 'place) : ton import est peut-être fait. Regarde tes imports avant de le refaire.')
    expect(gesteDImportCoupe('retrait', 'cabinet', { message: 'error code: 530' })).toBe('Le service n’a pas rendu sa réponse (un relais en '
      + 'amont a répondu à sa place) : le retrait est peut-être fait. Relisez les imports avant de le refaire.')
    expect(gesteDImportCoupe('import', 'cabinet', new TypeError('Failed to fetch'))).toBe('La connexion à internet s’est coupée avant la '
      + 'réponse : l’import est peut-être fait. Relisez les imports une fois le réseau revenu, avant de le refaire.')
    expect(gesteDImportCoupe('retrait', 'client', { message: 'Load failed' })).toBe('La connexion à internet s’est coupée avant la réponse : '
      + 'ton retrait est peut-être fait. Regarde tes imports une fois le réseau revenu, avant de le refaire.')
  })
})
