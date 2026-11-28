import { describe, expect, it } from 'vitest'
import { motsDuCabinet } from './espaceVentes'
import {
  CONSEQUENCE_DE_LA_PROJECTION_MUETTE, CONSEQUENCE_DES_REPERES_PARTIELS, PROJECTION_MUETTE, motifDeLaProjectionMuette,
} from './projectionDeLaSimulation'

// LA PROJECTION DE « MA SIMULATION » MUETTE SUR UNE LECTURE PARTIELLE (RACLI-Q1 (A)). Données FICTIVES.

describe('la projection de « Ma simulation » sur une lecture partielle', () => {
  it('toutes les lectures entières, le dossier lu : la projection parle', () => {
    expect(motifDeLaProjectionMuette([null, null], null)).toBeNull()
    expect(motifDeLaProjectionMuette([], null)).toBeNull()
  })

  it('une lecture partielle : muette, sous le motif de la première', () => {
    expect(motifDeLaProjectionMuette([null, '500 sur 812', 'autre'], 'dossier introuvable')).toBe('500 sur 812')
  })

  it('le dossier non lu : muette aussi', () => {
    expect(motifDeLaProjectionMuette([null], 'dossier introuvable')).toBe('dossier introuvable')
  })

  it('aux mots du client', () => {
    for (const t of [PROJECTION_MUETTE, CONSEQUENCE_DE_LA_PROJECTION_MUETTE, CONSEQUENCE_DES_REPERES_PARTIELS]) {
      expect(motsDuCabinet(t), t).toEqual([])
    }
  })
})
