import { describe, expect, it } from 'vitest'
import { RENVOI_AVANT_LA_SUPPRESSION, rappelDeLaCopieAvantLaSuppression, rappelDeLaSauvegarde } from './avantLaSuppression'
import type { CopieEnregistree } from './copieDesFichiers'

// LA ZONE DANGEREUSE RENVOIE À LA SAUVEGARDE ET À LA COPIE DES FICHIERS ATTESTÉE (SAUV-Q1 (A)), et la confirmation rappelle leur
// date. Données FICTIVES.

const copie = (o: Partial<CopieEnregistree> = {}): CopieEnregistree => ({
  id: 'c1', faite_le: '2026-11-20T22:30:00Z', nb_fichiers: 12, empreinte_du_manifeste: 'e'.repeat(64), nb_ecarts: 0, nb_manquants: 0,
  rangee_le: '2026-11-20T23:00:00Z', ...o,
})

describe('avant la suppression d’un dossier', () => {
  it('le renvoi nomme les deux gestes, dit ce qu’un pack ne porte pas, et ce que la suppression retire', () => {
    expect(RENVOI_AVANT_LA_SUPPRESSION).toContain('la sauvegarde des données')
    expect(RENVOI_AVANT_LA_SUPPRESSION).toContain('copie des fichiers attestée')
    expect(RENVOI_AVANT_LA_SUPPRESSION).toContain('Un pack ne porte que les pièces validées et datées')
    expect(RENVOI_AVANT_LA_SUPPRESSION).toContain('onglet Packs')
    expect(RENVOI_AVANT_LA_SUPPRESSION).toContain('rien de tout ça n’est récupérable ensuite')
  })

  it('la sauvegarde : aucune depuis l’ouverture de l’onglet, ou son nom, son jour et son heure à Paris, et ses réserves', () => {
    // La migration absente (le drapeau baissé) : la phrase d'avant SAUVQ1-Q1.
    expect(rappelDeLaSauvegarde(null, { etat: 'non_gardee' })).toMatch(/^Sauvegarde des données : aucune n’a été téléchargée/)
    const faite = { nom: 'sauvegarde-test.json', faiteLe: '2026-11-28T08:05:00Z', restaurable: true, logosManquants: false, affectationsNonPortees: false }
    expect(rappelDeLaSauvegarde(faite, null)).toBe('Sauvegarde des données : « sauvegarde-test.json », téléchargée le 28/11/2026 à 09:05.')
    // Celle de l'onglet l'emporte sur la dernière que la base garde, plus pauvre (ni nom ni réserves).
    expect(rappelDeLaSauvegarde(faite, { etat: 'lue', faiteLe: '2026-11-01T08:00:00Z', nbLignes: 3 })).toBe(rappelDeLaSauvegarde(faite, null))
    // Le jour de Paris, pas celui d'UTC.
    expect(rappelDeLaSauvegarde({ ...faite, faiteLe: '2026-11-27T23:30:00Z' }, null)).toContain('le 28/11/2026 à 00:30')
    expect(rappelDeLaSauvegarde({ ...faite, restaurable: false, logosManquants: true }, null)).toBe(
      'Sauvegarde des données : « sauvegarde-test.json », téléchargée le 28/11/2026 à 09:05 ; elle ne pourra pas être restaurée en '
      + 'l’état : des liens y pointent une ligne qu’elle ne contient pas ; un logo des factures n’a pas pu y entrer.',
    )
    expect(rappelDeLaSauvegarde({ ...faite, affectationsNonPortees: true }, null)).toBe(
      'Sauvegarde des données : « sauvegarde-test.json », téléchargée le 28/11/2026 à 09:05 ; elle ne porte pas les affectations '
      + 'des membres de l’équipe.',
    )
  })

  it('sans sauvegarde de l’onglet, la dernière que la base garde (SAUVQ1-Q1) : pas encore lue, lue, aucune, illisible', () => {
    expect(rappelDeLaSauvegarde(null, null)).toBe('Sauvegarde des données : aucune depuis l’ouverture de cet onglet, et la date de la '
      + 'dernière gardée en base n’est pas encore lue.')
    expect(rappelDeLaSauvegarde(null, { etat: 'lue', faiteLe: '2026-11-27T23:30:00Z', nbLignes: 42 })).toBe('Sauvegarde des données : '
      + 'aucune depuis l’ouverture de cet onglet. Dernière sauvegarde complète téléchargée : le 28/11/2026 à 00:30 (42 lignes).')
    expect(rappelDeLaSauvegarde(null, { etat: 'aucune' })).toBe('Sauvegarde des données : aucune depuis l’ouverture de cet onglet. '
      + 'Aucune sauvegarde de ce dossier n’est gardée en base : en télécharger une avant de supprimer.')
    // Une lecture ratée ne se dit jamais « aucune ».
    const illisible = rappelDeLaSauvegarde(null, { etat: 'illisible', message: 'refusé' })
    expect(illisible).toContain('n’a pas pu être lue')
    expect(illisible).not.toContain('Aucune sauvegarde')
  })

  it('la copie : pas encore lue, illisible, jamais faite, ou la date de la dernière complète et attestée', () => {
    expect(rappelDeLaCopieAvantLaSuppression(null)).toBe('Copie des fichiers : sa date n’est pas encore lue.')
    expect(rappelDeLaCopieAvantLaSuppression({ lue: false, motif: 'refusé' })).toContain('n’a pas pu être lue (refusé)')
    expect(rappelDeLaCopieAvantLaSuppression({ lue: true, derniere: copie({ rangee_le: null }), derniereComplete: null }))
      .toMatch(/aucune copie complète et attestée/)
    // Une copie attestée mais incomplète (les comptes sont du cabinet entier) n'est pas « aucune copie ».
    const incomplete = rappelDeLaCopieAvantLaSuppression({ lue: true, derniere: copie({ nb_manquants: 47 }), derniereComplete: null })
    expect(incomplete).toBe('Copie des fichiers : la dernière copie attestée, du 20/11/2026, n’est pas complète (0 écart, 47 fichiers '
      + 'manquants, dans ce dossier ou un autre du cabinet : son MANIFESTE.txt dit lesquels) ; aucune copie complète n’a encore été faite.')
    expect(rappelDeLaCopieAvantLaSuppression({ lue: true, derniere: copie({ nb_ecarts: 1, nb_manquants: 1 }), derniereComplete: null }))
      .toContain('(1 écart, 1 fichier manquant,')
    expect(rappelDeLaCopieAvantLaSuppression({ lue: true, derniere: null, derniereComplete: null })).toMatch(/aucune copie complète et attestée/)
    expect(rappelDeLaCopieAvantLaSuppression({ lue: true, derniere: copie(), derniereComplete: copie() }))
      .toBe('Copie des fichiers : la dernière complète et attestée date du 20/11/2026 ; les fichiers déposés depuis n’y sont pas.')
    // Le jour de Paris : 23 h 30 en UTC le 20 est déjà le 21 à Paris.
    expect(rappelDeLaCopieAvantLaSuppression({ lue: true, derniere: null, derniereComplete: copie({ faite_le: '2026-11-20T23:30:00Z' }) }))
      .toContain('date du 21/11/2026')
  })
})
