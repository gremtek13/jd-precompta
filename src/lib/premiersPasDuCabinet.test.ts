import { describe, expect, it } from 'vitest'
import { premiersPasDuCabinet } from './premiersPasDuCabinet'

// CABNEUF-Q3 : la carte « Premiers pas » ne se dit que d'une liste lue en entier, vide, au chef du cabinet.
const LU = { listeLueEnEntier: true, nombreDeDossiers: 0, estChef: true, roleEnChargement: false }

describe('premiersPasDuCabinet', () => {
  it('le chef d’un cabinet sans dossier : la charte, l’équipe, le premier dossier, chacun un chemin existant', () => {
    const gestes = premiersPasDuCabinet(LU)
    expect(gestes?.map((g) => [g.id, g.chemin])).toEqual([
      ['charte', '/apparence'], ['equipe', '/equipe'], ['dossier', '/dossiers?nouveau=1'],
    ])
  })
  it('un dossier, une lecture partielle ou pas revenue, un rôle inconnu : rien', () => {
    expect(premiersPasDuCabinet({ ...LU, nombreDeDossiers: 1 })).toBeNull()
    expect(premiersPasDuCabinet({ ...LU, listeLueEnEntier: false })).toBeNull()
    expect(premiersPasDuCabinet({ ...LU, roleEnChargement: true })).toBeNull()
  })
  it('un membre de l’équipe n’a aucun de ces trois gestes : rien', () => {
    expect(premiersPasDuCabinet({ ...LU, estChef: false })).toBeNull()
  })
})
