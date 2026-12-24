import { describe, expect, it, vi } from 'vitest'
import { erreurRejouable, libelleDuRejeu, phraseDesErreurs, rangsARejouer } from './rejeuDuLot'
import { DepotSansSaLigne } from './orphelinDuDepot'

const drapeauDesNumeros = vi.hoisted(() => ({ leve: false }))
vi.mock('./numerosDeSecuriteSocialeDrapeau', () => ({ get REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE() { return drapeauDesNumeros.leve } }))

// IMPORTLOT-REJEU-Q1 (A) : quels fichiers en erreur d'un lot du cabinet un nouvel essai peut faire passer.
describe('erreurRejouable', () => {
  it('la base a refusé la ligne et le fichier est resté : ne se réessaie pas', () => {
    expect(erreurRejouable(new DepotSansSaLigne('refus ; reste', 'reste'))).toBe(false)
  })

  it('une issue inconnue se réessaie : l’empreinte relue tranche', () => {
    expect(erreurRejouable(new DepotSansSaLigne('rien rendu ; incertain', 'incertain'))).toBe(true)
    expect(erreurRejouable(new DepotSansSaLigne('coupée', 'envoi_sans_reponse'))).toBe(true)
  })

  it('un refus rendu par la base ne se réessaie pas, un échec passager si', () => {
    for (const code of ['42501', '23514', '23505', 'P0001', '22P02', 'PGRST116']) {
      expect(erreurRejouable({ code, message: 'refus', details: null, hint: null }), code).toBe(false)
    }
    for (const code of ['57014', '40001', '40P01', '53300', '08006', '58030', 'PGRST000', 'PGRST003', 'PGRST301', 'PGRST303']) {
      expect(erreurRejouable({ code, message: 'passager', details: null, hint: null }), code).toBe(true)
    }
  })

  it('un refus du stockage : le fichier lui-même non, la session, le délai, la clé prise ou le débit si', () => {
    const stockage = (status?: number) => ({ __isStorageError: true, name: 'StorageApiError', message: 'refus', status, code: 'X' })
    for (const s of [400, 403, 404, 413, 415]) expect(erreurRejouable(stockage(s)), String(s)).toBe(false)
    for (const s of [401, 408, 409, 429, 500, 501]) expect(erreurRejouable(stockage(s)), String(s)).toBe(true)
    expect(erreurRejouable(stockage(undefined))).toBe(true)
  })

  it('une erreur sans code (le cache des taux illisible, une empreinte non calculée) se réessaie', () => {
    expect(erreurRejouable(new Error('Taux de change illisibles'))).toBe(true)
    expect(erreurRejouable({ code: '', message: 'sans code' })).toBe(true)
    expect(erreurRejouable('chaîne')).toBe(true)
    expect(erreurRejouable(null)).toBe(true)
  })
})

describe('rangsARejouer', () => {
  it('ne rend que les fichiers en erreur marqués rejouables, dans l’ordre', () => {
    expect(rangsARejouer([
      { statut: 'ok' },
      { statut: 'erreur', rejouable: true },
      { statut: 'erreur', rejouable: false },
      { statut: 'doublon' },
      { statut: 'erreur' },
      { statut: 'peut_etre', rejouable: true },
      { statut: 'erreur', rejouable: true },
    ])).toEqual([1, 6])
  })
})

describe('les mots du rejeu', () => {
  it('le bouton s’accorde', () => {
    expect(libelleDuRejeu(1)).toBe('Réessayer le fichier en erreur (1)')
    expect(libelleDuRejeu(3)).toBe('Réessayer les fichiers en erreur (3)')
  })

  it('la phrase dit ce qui se réessaie et pourquoi le reste non', () => {
    expect(phraseDesErreurs(0, 0)).toBe('')
    expect(phraseDesErreurs(1, 1)).toBe('1 fichier en erreur peut être réessayé. « Réessayer » ne renvoie que lui, par le même '
      + 'chemin que le premier envoi ; un fichier arrivé malgré son erreur se reconnaît à son empreinte et n’est pas doublé.')
    expect(phraseDesErreurs(3, 2)).toBe('2 fichiers en erreur peuvent être réessayés ; 1 autre a un refus qu’un nouvel essai ne '
      + 'changerait pas (format, poids, bordereau de télétransmission, ou refus rendu par la base). « Réessayer » ne renvoie qu’eux, '
      + 'par le même chemin que le premier envoi ; un fichier arrivé malgré son erreur se reconnaît à son empreinte et n’est pas doublé.')
    expect(phraseDesErreurs(2, 0)).toBe('2 fichiers en erreur ont un refus qu’un nouvel essai ne changerait pas (format, poids, '
      + 'bordereau de télétransmission, ou refus rendu par la base) : rien n’est à réessayer.')
    expect(phraseDesErreurs(4, 1)).toContain('; 3 autres ont un refus')
  })
})

// PATIENT-DOC-Q1, le drapeau levé : le refus d'un document qui porte un numéro de sécurité sociale ne se réessaie pas (banc du
// 24/12/2026 : la phrase ne le nommait pas parmi les refus qu'un nouvel essai ne change pas).
describe('phraseDesErreurs, le refus des numéros de sécurité sociale levé', () => {
  it('le nomme parmi les refus qu’un nouvel essai ne change pas ; baissé, la phrase d’hier', () => {
    try {
      drapeauDesNumeros.leve = true
      expect(phraseDesErreurs(1, 0)).toBe('1 fichier en erreur a un refus qu’un nouvel essai ne changerait pas (format, poids, '
        + 'bordereau de télétransmission, numéro de sécurité sociale, ou refus rendu par la base) : rien n’est à réessayer.')
    } finally {
      drapeauDesNumeros.leve = false
    }
    expect(phraseDesErreurs(1, 0)).not.toContain('sécurité sociale')
  })
})
