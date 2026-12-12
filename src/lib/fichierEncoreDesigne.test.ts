import { describe, expect, it } from 'vitest'
import { compteRendu, fichierReste, journalDuCompteIllisible } from './fichierEncoreDesigne'

// La règle commune aux deux sens de « C'est une facture » (relecture du 12/12/2026) : le fichier reste dès qu'une autre ligne
// le désigne, ou qu'un compte ne se lit pas ; les écrans la jouent dans DocumentsTab.test.tsx et PiecesTab.test.tsx.
describe('un fichier encore désigné', () => {
  it('un compte se lit seulement entier, positif ou nul, sans erreur', () => {
    expect(compteRendu(0, null)).toEqual({ lu: true, nombre: 0 })
    expect(compteRendu(2, null)).toEqual({ lu: true, nombre: 2 })
    expect(compteRendu(0, 'permission denied')).toEqual({ lu: false, raison: 'permission denied' })
    for (const count of [null, undefined, -1, 1.5, Number.NaN, '1']) expect(compteRendu(count, null)).toEqual({ lu: false, raison: 'compte absent' })
  })

  it('le fichier part seulement quand chaque compte se lit à zéro', () => {
    expect(fichierReste([])).toBe(false)
    expect(fichierReste([{ lu: true, nombre: 0 }, { lu: true, nombre: 0 }])).toBe(false)
    expect(fichierReste([{ lu: true, nombre: 0 }, { lu: true, nombre: 1 }])).toBe(true)
    expect(fichierReste([{ lu: true, nombre: 0 }, { lu: false, raison: 'coupure' }])).toBe(true)
  })

  it('le journal nomme la table et dit le fichier gardé, jamais le chemin', () => {
    expect(journalDuCompteIllisible('PiecesTab', 'documents_divers', 'permission denied'))
      .toBe('[PiecesTab] les documents qui désignent le fichier n’ont pas pu être comptés : le fichier reste au stockage (permission denied).')
    expect(journalDuCompteIllisible('DocumentsTab', 'pieces', 'compte absent')).toContain('les pièces qui désignent')
  })
})
