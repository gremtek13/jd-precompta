import { describe, expect, it } from 'vitest'
import { estUneCoupureDuReseau, gesteDuCabinetCoupe } from './coupureDuReseau'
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
})
