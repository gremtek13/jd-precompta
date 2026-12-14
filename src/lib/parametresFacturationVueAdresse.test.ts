import { describe, expect, it, vi } from 'vitest'
import { REFUS_DE_L_ADRESSE_DE_REPONSE } from './adresseDeReponse'
import { motsDuCabinet } from './espaceVentes'
import {
  SAISIE_VIDE, champsChanges, parametresEnvoyes, phraseDeLAdresseDeReponse, refusDeLaSaisieParametres, rienNeChange, saisieDeLaVersion,
  saisieProposee,
} from './parametresFacturationVue'
import { versionParametres } from '../test/parametresFacturation'
import type { ParametresFacturation } from './types'

// L'ADRESSE DE RÉPONSE DANS LE MODULE DE LA VUE DES PARAMÈTRES (MAIL-REPONSE-Q1 (A)) : le drapeau `ADRESSE_DE_REPONSE_PREVUE`
// joué dans ses deux états (un accesseur). Baissé, la saisie, ce qui part et l'historique sont ceux d'hier ; levé, l'adresse
// part de la courante, se compte dans « rien ne change », se juge au dixième rang et se nomme dans l'historique. L'écran :
// pages/dossier/ParametresVueAdresseDeReponse.test.tsx.

const etat = vi.hoisted(() => ({ prevue: false }))
vi.mock('./adresseDeReponse', async (importOriginal) => {
  const m = await importOriginal<typeof import('./adresseDeReponse')>()
  return { ...m, get ADRESSE_DE_REPONSE_PREVUE() { return etat.prevue } }
})

const SANS_COLONNE = versionParametres({ id: 'v1' })
const AVEC: ParametresFacturation = { ...SANS_COLONNE, adresse_de_reponse: 'praticien@example.test' }
const SANS_ADRESSE: ParametresFacturation = { ...SANS_COLONNE, adresse_de_reponse: null }

describe('drapeau baissé : la saisie d’hier, à l’octet', () => {
  it('ni clé dans la saisie, ni clé qui part, ni changement nommé — même une colonne lue', () => {
    etat.prevue = false
    expect(Object.keys(saisieDeLaVersion(AVEC))).toEqual(Object.keys(SAISIE_VIDE))
    expect(Object.keys(saisieProposee())).toEqual(Object.keys(SAISIE_VIDE))
    expect(parametresEnvoyes(AVEC, { ...saisieDeLaVersion(AVEC), adresseDeReponse: 'autre@example.test' })).not.toHaveProperty('adresse_de_reponse')
    expect(rienNeChange(AVEC, { ...saisieDeLaVersion(AVEC), adresseDeReponse: 'autre@example.test' })).toBe(true)
    expect(refusDeLaSaisieParametres('d1', 'v1', { ...saisieDeLaVersion(AVEC), adresseDeReponse: 'a b' }, [AVEC])).toBeNull()
    expect(champsChanges({ ...AVEC, id: 'v2', remplace_id: 'v1', adresse_de_reponse: 'autre@example.test' }, AVEC)).toEqual([])
  })
})

describe('drapeau levé', () => {
  it('la saisie part de la courante ; une colonne non lue ne s’offre pas', () => {
    etat.prevue = true
    expect(saisieDeLaVersion(AVEC).adresseDeReponse).toBe('praticien@example.test')
    expect(saisieDeLaVersion(SANS_ADRESSE).adresseDeReponse).toBe('')
    expect(saisieDeLaVersion(SANS_COLONNE)).not.toHaveProperty('adresseDeReponse')
    expect(saisieProposee().adresseDeReponse).toBe('')
  })

  it('« rien ne change » compte l’adresse, telle qu’elle part', () => {
    etat.prevue = true
    expect(rienNeChange(AVEC, saisieDeLaVersion(AVEC))).toBe(true)
    expect(rienNeChange(AVEC, { ...saisieDeLaVersion(AVEC), adresseDeReponse: ' praticien@example.test ' })).toBe(true)
    expect(rienNeChange(AVEC, { ...saisieDeLaVersion(AVEC), adresseDeReponse: '' })).toBe(false)
    expect(rienNeChange(SANS_ADRESSE, { ...saisieDeLaVersion(SANS_ADRESSE), adresseDeReponse: 'a@example.test' })).toBe(false)
    expect(rienNeChange(null, { ...SAISIE_VIDE, adresseDeReponse: '' })).toBe(true)
    expect(rienNeChange(null, { ...SAISIE_VIDE, adresseDeReponse: 'a@example.test' })).toBe(false)
  })

  it('le refus au dixième rang, après ceux d’hier ; nulle, rien à refuser', () => {
    etat.prevue = true
    const saisie = { ...saisieDeLaVersion(AVEC), adresseDeReponse: 'a b@example.test' }
    expect(refusDeLaSaisieParametres('d1', 'v1', saisie, [AVEC])).toEqual({ cle: 'adresse_de_reponse', message: REFUS_DE_L_ADRESSE_DE_REPONSE })
    expect(refusDeLaSaisieParametres('d1', 'v1', { ...saisie, delai: '61' }, [AVEC])).toMatchObject({ cle: 'delai' })
    expect(refusDeLaSaisieParametres('d1', 'v1', { ...saisie, adresseDeReponse: '' }, [AVEC])).toBeNull()
    // La clé admise au troisième rang (la migration en base, `champsAdmisParLaBase`) : aucun « champ inconnu ».
    expect(refusDeLaSaisieParametres('d1', 'v1', { ...saisie, adresseDeReponse: 'autre@example.test' }, [AVEC])).toBeNull()
  })

  it('l’historique nomme l’adresse changée, jamais d’une colonne non lue', () => {
    etat.prevue = true
    const v2 = { ...AVEC, id: 'v2', remplace_id: 'v1', adresse_de_reponse: 'autre@example.test' }
    expect(champsChanges(v2, AVEC)).toEqual(['Adresse de réponse des e-mails'])
    expect(champsChanges({ ...v2, adresse_de_reponse: 'praticien@example.test' }, AVEC)).toEqual([])
    expect(champsChanges(v2, SANS_COLONNE)).toEqual([])
  })
})

describe('la phrase sous le champ', () => {
  it('à quoi l’adresse sert, vouvoyée au cabinet, tutoyée au client, sans un mot du cabinet', () => {
    for (const espace of ['cabinet', 'client'] as const) {
      expect(phraseDeLAdresseDeReponse(espace)).toMatch(/l’e-mail d’une facture, d’un devis ou de la relance d’une facture,/)
      expect(phraseDeLAdresseDeReponse(espace)).toContain('Vide, elle arrive à l’adresse du compte qui a envoyé l’e-mail.')
    }
    expect(phraseDeLAdresseDeReponse('client')).toContain('tes clients')
    // La relance de pièces, qui part au praticien, répond toujours à qui l'envoie (send-email) : le cabinet seul l'envoie, et
    // seul son espace le lit.
    expect(phraseDeLAdresseDeReponse('cabinet')).toContain('La relance de pièces garde l’adresse du compte qui l’envoie.')
    expect(phraseDeLAdresseDeReponse('client')).not.toMatch(/pièces/)
    expect(motsDuCabinet(phraseDeLAdresseDeReponse('client'))).toEqual([])
  })
})
