import { describe, expect, it } from 'vitest'
import { DETAIL_PREALABLES_EN_COURS, VALEUR_SUR_UNE_LECTURE_PARTIELLE, tuileDesAnomalies } from './tuileDesAnomalies'
import type { PrealableDeValidation } from './prealablesValidation'

// VUE-SEV-Q1 (A), VUE-SEV-Q2 (A) : la tuile compte les préalables bloquants de l'exercice affiché, comme Clôture ; rien ne
// s'affirme d'une lecture pas revenue ni d'une lecture partielle.
const prealable = (id: string, bloquant: boolean) => ({ id, bloquant, message: id }) as unknown as PrealableDeValidation
const lus = (bloquants: number, attentions = 0) => ({
  etat: 'lus' as const,
  bloquants: Array.from({ length: bloquants }, (_, i) => prealable(`b${i}`, true)),
  attentions: Array.from({ length: attentions }, (_, i) => prealable(`a${i}`, false)),
})

describe('tuileDesAnomalies', () => {
  it('cinq préalables bloquants, une seule anomalie en erreur : la tuile dit les cinq de Clôture, au rouge', () => {
    const t = tuileDesAnomalies({ anomalies: { total: 1, points: 1 }, lecturePartielle: false, exercice: { annee: 2025, prealables: lus(5, 2) } })
    expect(t).toEqual({ valeur: 1, statut: 'danger', detail: '5 points qui bloquent la validation de 2025' })
  })

  it('un seul préalable bloquant : au singulier', () => {
    expect(tuileDesAnomalies({ anomalies: { total: 0, points: 0 }, lecturePartielle: false, exercice: { annee: 2026, prealables: lus(1) } }).detail)
      .toBe('1 point qui bloque la validation de 2026')
  })

  it('aucun bloquant : jamais le rouge, des attentions ne retiennent rien', () => {
    expect(tuileDesAnomalies({ anomalies: { total: 3, points: 2 }, lecturePartielle: false, exercice: { annee: 2026, prealables: lus(0, 4) } }))
      .toEqual({ valeur: 3, statut: 'warning', detail: 'à traiter' })
    expect(tuileDesAnomalies({ anomalies: { total: 0, points: 0 }, lecturePartielle: false, exercice: { annee: 2026, prealables: lus(0, 4) } }))
      .toEqual({ valeur: 0, statut: 'ok', detail: 'rien à signaler' })
    expect(tuileDesAnomalies({ anomalies: { total: 0, points: 0 }, lecturePartielle: true, exercice: { annee: 2026, prealables: lus(0) } }))
      .toEqual({ valeur: '—', statut: 'neutral', detail: 'lecture partielle' })
  })

  it('pas encore revenus : « … », ni rouge ni vert', () => {
    for (const points of [0, 2]) {
      const t = tuileDesAnomalies({ anomalies: { total: points, points }, lecturePartielle: false, exercice: { annee: 2026, prealables: { etat: 'en_cours' } } })
      expect(t.statut).not.toBe('danger')
      expect(t.statut).not.toBe('ok')
      expect(t.detail).toBe(points > 0 ? 'à traiter' : DETAIL_PREALABLES_EN_COURS)
    }
  })

  it('lus en partie : le dire, sans compte ni vert', () => {
    const t = tuileDesAnomalies({ anomalies: { total: 0, points: 0 }, lecturePartielle: false, exercice: { annee: 2026, prealables: { etat: 'incomplete', motif: 'm' } } })
    expect(t).toEqual({ valeur: 0, statut: 'neutral', detail: 'préalables de 2026 lus en partie' })
  })

  it('l’exercice validé : plus rien ne le retient', () => {
    expect(tuileDesAnomalies({ anomalies: { total: 0, points: 0 }, lecturePartielle: false, exercice: { annee: 2024, prealables: { etat: 'valide' } } }))
      .toEqual({ valeur: 0, statut: 'ok', detail: 'l’exercice 2024 est validé' })
  })

  it('hors d’un exercice choisi (« Toutes ») : « à traiter », jamais « bloque », jamais le rouge', () => {
    const t = tuileDesAnomalies({ anomalies: { total: 4, points: 2 }, lecturePartielle: false, exercice: null })
    expect(t).toEqual({ valeur: 4, statut: 'warning', detail: 'à traiter' })
  })

  // Relecture adverse du 24/12/2026 : sur une lecture partielle, « 0 » s'affichait sous « lecture partielle ». Aucun chiffre, dans
  // chaque état des préalables, comme les autres tuiles de la Vue d'ensemble.
  it('une lecture partielle : aucun chiffre, quel que soit l’état des préalables', () => {
    const etats = [lus(0), lus(2), { etat: 'en_cours' as const }, { etat: 'incomplete' as const, motif: 'm' }, { etat: 'valide' as const }]
    for (const points of [0, 3]) {
      expect(tuileDesAnomalies({ anomalies: { total: points, points }, lecturePartielle: true, exercice: null }).valeur).toBe(VALEUR_SUR_UNE_LECTURE_PARTIELLE)
      for (const prealables of etats) {
        expect(tuileDesAnomalies({ anomalies: { total: points, points }, lecturePartielle: true, exercice: { annee: 2026, prealables } }).valeur)
          .toBe(VALEUR_SUR_UNE_LECTURE_PARTIELLE)
      }
    }
    // Tout lu, le chiffre revient.
    expect(tuileDesAnomalies({ anomalies: { total: 0, points: 0 }, lecturePartielle: false, exercice: null }).valeur).toBe(0)
  })
})
