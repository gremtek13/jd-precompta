import { describe, expect, it } from 'vitest'
import { CANDIDATES_DE_LA_BARRE_DU_BAS, entreesDeLaBarreDuBas } from './barreDuBasDuClient'

// LA BARRE DU BAS DU TÉLÉPHONE DU CLIENT (MOB-Q1 (A)) : l'accueil, les pièces, puis les deux premières ouvertes parmi les ventes,
// la banque, la caisse et les comptes, dans cet ordre ; jamais plus de quatre entrées.

const TOUTES = ['/accueil', '/mes-pieces', '/mes-ventes', '/ma-banque', '/ma-caisse', '/mes-comptes', '/mes-documents',
  '/mon-analyse', '/ma-tresorerie', '/mon-echeancier', '/mes-informations', '/ma-simulation']

describe('entreesDeLaBarreDuBas', () => {
  it('toutes ouvertes : l’accueil, les pièces, les ventes et la banque', () => {
    expect([...entreesDeLaBarreDuBas(TOUTES)]).toEqual(['/accueil', '/mes-pieces', '/mes-ventes', '/ma-banque'])
  })

  it('les candidates prennent les places dans leur ordre, jamais plus de deux', () => {
    expect([...entreesDeLaBarreDuBas(['/accueil', '/mes-pieces', '/mes-comptes', '/ma-caisse'])])
      .toEqual(['/accueil', '/mes-pieces', '/ma-caisse', '/mes-comptes'])
    expect([...entreesDeLaBarreDuBas(['/accueil', '/mes-pieces', '/ma-banque', '/mes-comptes', '/ma-caisse'])])
      .toEqual(['/accueil', '/mes-pieces', '/ma-banque', '/ma-caisse'])
    for (let n = 0; n <= CANDIDATES_DE_LA_BARRE_DU_BAS.length; n += 1) {
      const ouvertes = ['/accueil', '/mes-pieces', ...CANDIDATES_DE_LA_BARRE_DU_BAS.slice(0, n), '/ma-simulation']
      expect(entreesDeLaBarreDuBas(ouvertes).size, String(n)).toBe(2 + Math.min(n, 2))
    }
  })

  it('aucune candidate : l’accueil et les pièces ; une entrée fermée n’y entre jamais', () => {
    expect([...entreesDeLaBarreDuBas(['/accueil', '/mes-pieces', '/mon-echeancier', '/ma-simulation'])]).toEqual(['/accueil', '/mes-pieces'])
    expect(entreesDeLaBarreDuBas([]).size).toBe(0)
  })
})
