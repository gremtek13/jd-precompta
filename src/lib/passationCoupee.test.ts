import { describe, expect, it } from 'vitest'
import { verdictDUnePassationCoupee, type EcritureEnvoyee } from './passationCoupee'
import type { LectureDesEcrituresLibres } from './ecrituresLibresVue'
import type { EcritureLibreDeLEtat } from './ecrituresLibresDesExports'

const ENVOYEE: EcritureEnvoyee = {
  id: null, date: '2025-06-30', libelle: 'Reclassement', motif: 'Mauvais compte', piece_citee_id: null, avec_extourne: false,
  lignes: [
    { compte: '626200', sens: 'debit', centimes: 5000, poste_2035: null, compte_lib: null },
    { compte: '606100', sens: 'credit', centimes: 5000, poste_2035: null, compte_lib: null },
  ],
}
const LUE: EcritureLibreDeLEtat = {
  id: 'e2', dossier_id: 'd1', exercice: 2025, numero: 2, date: '2025-06-30', libelle: 'Reclassement', motif: 'Mauvais compte',
  lignes: [
    { compte: '626200', sens: 'debit', centimes: 5000, poste_2035: null, compte_lib: null },
    { compte: '606100', sens: 'credit', centimes: 5000, poste_2035: null, compte_lib: null },
  ],
  avec_extourne: false, piece_citee_id: null, version: 1, cree_par: 'u1', cree_le: '2025-07-01T10:00:00Z', modifie_par: null, modifie_le: null,
}
const lues = (...ecritures: EcritureLibreDeLEtat[]): LectureDesEcrituresLibres =>
  ({ dossierId: 'd1', etat: 'lues', ecritures, auteurs: new Map(), motifDesAuteurs: null })

describe('le verdict d’une écriture libre neuve dont la réponse s’est perdue', () => {
  it('passée : une écriture neuve au même contenu', () => {
    expect(verdictDUnePassationCoupee(lues(LUE), new Set(['e1']), ENVOYEE)).toBe('passee')
  })
  it('absente : la liste lue en entier n’en porte aucune neuve', () => {
    expect(verdictDUnePassationCoupee(lues(), new Set(), ENVOYEE)).toBe('absente')
  })
  it('une écriture d’avant le geste au même contenu n’est pas la nôtre', () => {
    expect(verdictDUnePassationCoupee(lues(LUE), new Set(['e2']), ENVOYEE)).toBe('absente')
  })
  it('un contenu qui diffère d’un centime, d’un compte, d’un sens ou d’un motif n’est pas retrouvé', () => {
    const autre = (o: Partial<EcritureLibreDeLEtat>) => verdictDUnePassationCoupee(lues({ ...LUE, ...o }), new Set(), ENVOYEE)
    expect(autre({ lignes: [{ ...LUE.lignes[0], centimes: 5001 }, LUE.lignes[1]] })).toBe('absente')
    expect(autre({ lignes: [{ ...LUE.lignes[0], compte: '626300' }, LUE.lignes[1]] })).toBe('absente')
    expect(autre({ lignes: [{ ...LUE.lignes[0], sens: 'credit' }, LUE.lignes[1]] })).toBe('absente')
    expect(autre({ motif: 'Autre motif' })).toBe('absente')
    expect(autre({ date: '2025-07-01' })).toBe('absente')
    expect(autre({ avec_extourne: true })).toBe('absente')
    expect(autre({ piece_citee_id: 'p1' })).toBe('absente')
  })
  it('inconnue : une liste partielle, illisible ou absente ne juge rien', () => {
    expect(verdictDUnePassationCoupee({ dossierId: 'd1', etat: 'illisibles', motif: 'x' }, new Set(), ENVOYEE)).toBe('inconnue')
    expect(verdictDUnePassationCoupee({ dossierId: 'd1', etat: 'absentes' }, new Set(), ENVOYEE)).toBe('inconnue')
  })
})
