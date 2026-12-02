import { describe, expect, it } from 'vitest'
import {
  avisDuModule, carteDesModules, compteDesModulesOuverts, PHRASE_DU_SOCLE, PHRASE_ILLISIBLE, phraseDuModuleFerme,
  phraseDuModuleIllisible, QUI_OUVRE_UN_MODULE,
} from './moduleFerme'
import { LIBELLES_DES_MODULES, MODULES_OPTIONNELS } from './modulesDuCabinet'

// NEUF-Q2 (A), 02/12/2026 : ce qu'un module fermé dit au cabinet, et la carte « Modules de votre cabinet ».

describe('la phrase d’un onglet ou d’une section fermés par leur module', () => {
  it('nomme le module par son libellé, dit où il n’est pas ouvert et qui l’ouvre, au vouvoiement', () => {
    expect(phraseDuModuleFerme('L’onglet « Bilan »', 'tenue', 'dossier')).toBe(
      'L’onglet « Bilan » appartient au module « Tenue et déclarations », qui n’est pas ouvert au cabinet de ce dossier. '
      + 'Seul l’éditeur de l’application, son super-administrateur, ouvre un module à un cabinet.',
    )
    expect(phraseDuModuleFerme('L’assistant', 'assistant', 'cabinet')).toContain('qui n’est pas ouvert à votre cabinet.')
    for (const m of MODULES_OPTIONNELS) {
      const phrase = phraseDuModuleFerme('Cet écran', m, 'dossier')
      expect(phrase).toContain(`« ${LIBELLES_DES_MODULES[m]} »`)
      expect(phrase.endsWith(QUI_OUVRE_UN_MODULE)).toBe(true)
    }
  })

  it('illisibles, les options ne font jamais dire « pas ouvert »', () => {
    const phrase = phraseDuModuleIllisible('La préparation de la CA3', 'tenue', 'dossier')
    expect(phrase).toContain('« Tenue et déclarations »')
    expect(phrase).toContain('n’ont pas pu être lues')
    expect(phrase).not.toMatch(/pas ouvert/)
  })

  it('l’avis : rien en lecture ni le module ouvert ; fermé sur une lecture revenue ; illisible sur une lecture ratée', () => {
    expect(avisDuModule({ etat: 'lecture' }, 'X', 'tenue', 'dossier')).toBeNull()
    expect(avisDuModule({ etat: 'lus', ouverts: ['tenue'] }, 'X', 'tenue', 'dossier')).toBeNull()
    expect(avisDuModule({ etat: 'lus', ouverts: ['assistant'] }, 'X', 'tenue', 'dossier'))
      .toEqual({ genre: 'ferme', phrase: phraseDuModuleFerme('X', 'tenue', 'dossier') })
    expect(avisDuModule({ etat: 'illisibles' }, 'X', 'tenue', 'dossier'))
      .toEqual({ genre: 'illisible', phrase: phraseDuModuleIllisible('X', 'tenue', 'dossier') })
  })
})

describe('la carte « Modules de votre cabinet »', () => {
  it('au socle seul : les huit modules, fermés, dans l’ordre de la liste fermée', () => {
    const carte = carteDesModules({ etat: 'lus', ouverts: [] })
    if (carte.genre !== 'lus') throw new Error('attendu : lus')
    expect(carte.lignes.map((l) => l.module)).toEqual([...MODULES_OPTIONNELS])
    expect(carte.lignes.every((l) => !l.ouvert)).toBe(true)
    expect(carte.compte).toBe('Aucun des 8 modules n’est ouvert à votre cabinet.')
  })

  it('tout ouvert, puis en partie', () => {
    const tout = carteDesModules({ etat: 'lus', ouverts: MODULES_OPTIONNELS })
    if (tout.genre !== 'lus') throw new Error('attendu : lus')
    expect(tout.lignes.every((l) => l.ouvert)).toBe(true)
    expect(tout.compte).toBe('Les 8 modules sont ouverts à votre cabinet.')
    const partie = carteDesModules({ etat: 'lus', ouverts: ['facturation', 'honoraires'] })
    if (partie.genre !== 'lus') throw new Error('attendu : lus')
    expect(partie.lignes.filter((l) => l.ouvert).map((l) => l.module)).toEqual(['facturation', 'honoraires'])
    expect(partie.compte).toBe('2 modules sur 8 sont ouverts à votre cabinet.')
    expect(compteDesModulesOuverts(1)).toBe('Un module sur 8 est ouvert à votre cabinet.')
  })

  it('illisible : la carte le dit et ne rend aucune ligne ; en lecture, rien', () => {
    expect(carteDesModules({ etat: 'illisibles' })).toEqual({ genre: 'illisible', phrase: PHRASE_ILLISIBLE })
    expect(carteDesModules({ etat: 'lecture' })).toEqual({ genre: 'lecture' })
    expect(PHRASE_ILLISIBLE).not.toMatch(/\d|aucun des|est ouvert|sont fermés/i)
  })

  it('le socle se dit toujours ouvert, en minuscule après les deux-points', () => {
    expect(PHRASE_DU_SOCLE).toMatch(/^La précomptabilité est toujours ouverte : les dossiers, les pièces/)
  })
})
