import { describe, expect, it } from 'vitest'
import { motifDeLaLecture, scinderLeMotif } from './motifAuClient'

describe('le motif d’un échec dit au praticien (PRAT-Q1, PRAT2)', () => {
  it('la parenthèse finale est le message de la base : hors de la phrase, pour l’infobulle', () => {
    expect(scinderLeMotif('ton accès à ta banque n’a pas pu être vérifié (permission denied for function droits_sur_le_dossier)')).toEqual({
      phrase: 'ton accès à ta banque n’a pas pu être vérifié',
      technique: 'permission denied for function droits_sur_le_dossier',
    })
  })

  it('un message de la base qui porte lui-même des parenthèses reste entier dans l’infobulle', () => {
    expect(scinderLeMotif('ta caisse n’a pas pu être lue (erreur (42501) refusée)')).toEqual({
      phrase: 'ta caisse n’a pas pu être lue',
      technique: 'erreur (42501) refusée',
    })
  })

  it('un motif sans parenthèse finale est une phrase entière, sans infobulle', () => {
    expect(scinderLeMotif('ta société n’a pas été trouvée')).toEqual({ phrase: 'ta société n’a pas été trouvée', technique: null })
    expect(scinderLeMotif('refus')).toEqual({ phrase: 'refus', technique: null })
    // Une parenthèse au milieu ne se détache pas.
    expect(scinderLeMotif('ta banque (compte joint) n’est pas lue')).toEqual({ phrase: 'ta banque (compte joint) n’est pas lue', technique: null })
  })

  it('le motif d’une lecture ratée met le message de la base entre parenthèses, jamais seul (ClientVentes, la caisse)', () => {
    const motif = motifDeLaLecture('ta société n’a pas pu être lue', { message: 'permission denied for table dossiers', code: '42501' })
    expect(motif).toBe('ta société n’a pas pu être lue (permission denied for table dossiers)')
    expect(scinderLeMotif(motif)).toEqual({ phrase: 'ta société n’a pas pu être lue', technique: 'permission denied for table dossiers' })
    expect(motifDeLaLecture('ta caisse n’a pas pu être lue', new Error('réseau'))).toBe('ta caisse n’a pas pu être lue (réseau)')
    expect(motifDeLaLecture('ta caisse n’a pas pu être lue', { message: '' })).toBe('ta caisse n’a pas pu être lue')
    expect(motifDeLaLecture('ta caisse n’a pas pu être lue', null)).toBe('ta caisse n’a pas pu être lue')
  })

  it('une parenthèse seule ne laisse pas une phrase vide', () => {
    expect(scinderLeMotif(' (permission denied)')).toEqual({ phrase: ' (permission denied)', technique: null })
  })
})
