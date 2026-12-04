import { describe, expect, it } from 'vitest'
import { calculerDeclaration2035 } from './declaration2035'
import {
  avecDesEcrituresLibresEnPlus, avertissementDeLaContrePassation, contrePassationCommeEcritureLibre, ID_DE_LA_CONTRE_PASSATION_PROPOSEE,
  type La2035DeLaContrePassation,
} from './caseNegativeDeLaContrePassation'
import { casesNegatives } from './cases2035'
import type { EcritureLibreDesExports, EcrituresLibresDesExports } from './ecrituresLibresDesExports'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { paiementsDesPieces } from './rattachement'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { ventesFactureesVides } from '../test/ventesFacturees'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'

// REPBASE2-Q1 (A) : la case que la contre-passation « sous les postes d'origine » rendrait négative se dit avant le clic, par le
// moteur même de la 2035 et par `casesNegatives`, la fonction de la carte de Clôture. Données FICTIVES.

const ecriture = (id: string, date: string, centimes: number, poste: string | null = 'Achats'): EcritureLibreDesExports => ({
  id, dossier_id: 'd1', exercice: Number(date.slice(0, 4)), numero: 1, date, libelle: 'Téléphone', avec_extourne: false,
  piece_citee_id: null, version: 1, cree_par: 'u1', cree_le: `${date}T09:00:00Z`, modifie_par: null, modifie_le: null,
  lignes: [
    { compte: '606100', sens: 'debit', centimes, poste_2035: poste, compte_lib: null },
    { compte: '108000', sens: 'credit', centimes, poste_2035: null, compte_lib: null },
  ],
})
const ORIGINE = ecriture('el-origine', '2025-06-30', 5000)
const lues = (ecritures: readonly EcritureLibreDesExports[]): EcrituresLibresDesExports => ({ etat: 'lues', ecritures, auteurs: new Map() })
// La 2035 du dossier telle que le crochet de Clôture la rend : le moteur, sur les écritures libres lues et celles en plus.
const la2035 = (libres: EcrituresLibresDesExports): La2035DeLaContrePassation => ({
  etat: 'lue',
  declarationDe: (annee, enPlus) => calculerDeclaration2035(
    annee, [], [], [], [], [], false, paiementsDesPieces([], [], [], []), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'),
    { etat: 'sans_bascule' }, CAISSE_ABSENTE, avecDesEcrituresLibresEnPlus(libres, enPlus), SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS),
})
const SAISIE = { date: '2026-01-01', libelle: ' Contre-passation de EL2025-0001 ', horsDeLa2035: false }
const juger = (o: { libres?: EcrituresLibresDesExports; hors?: boolean; date?: string; mode?: 'tresorerie' | 'engagement'; l?: La2035DeLaContrePassation }) =>
  avertissementDeLaContrePassation({
    dossierId: 'd1', mode: o.mode ?? 'tresorerie', ecriture: ORIGINE,
    saisie: { ...SAISIE, date: o.date ?? SAISIE.date, horsDeLa2035: o.hors ?? false }, la2035: o.l ?? la2035(o.libres ?? lues([ORIGINE])),
  })

describe('la contre-passation comme écriture libre', () => {
  it('ses lignes au sens inverse sous les postes d’origine, à sa date, le libellé rogné', () => {
    const c = contrePassationCommeEcritureLibre('d1', ORIGINE, SAISIE)
    expect(c).toMatchObject({ id: ID_DE_LA_CONTRE_PASSATION_PROPOSEE, exercice: 2026, date: '2026-01-01', libelle: 'Contre-passation de EL2025-0001', contre_passe_id: 'el-origine' })
    expect(c.lignes.map((l) => [l.compte, l.sens, l.centimes, l.poste_2035])).toEqual([['606100', 'credit', 5000, 'Achats'], ['108000', 'debit', 5000, null]])
  })

  it('ajoutée aux écritures lues, ou seule quand elles sont absentes ; rien en plus : la lecture telle quelle', () => {
    const c = contrePassationCommeEcritureLibre('d1', ORIGINE, SAISIE)
    const l = lues([ORIGINE])
    expect(avecDesEcrituresLibresEnPlus(l, [])).toBe(l)
    expect(avecDesEcrituresLibresEnPlus(l, [c])).toMatchObject({ etat: 'lues', ecritures: [ORIGINE, c] })
    expect(avecDesEcrituresLibresEnPlus({ etat: 'absentes' }, [c])).toMatchObject({ etat: 'lues', ecritures: [c] })
  })
})

describe('ce que le formulaire dit avant le clic', () => {
  it('sans rien en 2026, la case des achats passe sous zéro : nommée, ses montants, la carte de Clôture citée', () => {
    const a = juger({})
    expect(a.etat).toBe('negatives')
    if (a.etat !== 'negatives') return
    expect(a.annee).toBe(2026)
    expect(a.cases.map((c) => [c.sans, c.avec])).toEqual([[0, -50]])
    // La même case que la carte « Case négative » dirait une fois la contre-passation écrite.
    const ecrite = la2035(lues([ORIGINE, contrePassationCommeEcritureLibre('d1', ORIGINE, SAISIE)]))
    if (ecrite.etat !== 'lue') return
    expect(a.cases.map((c) => c.case.code)).toEqual(casesNegatives(ecrite.declarationDe(2026, [])).map((c) => c.case.code))
    expect(a.phrase).toContain('rend négative une case de la 2035 de 2026')
    expect(a.phrase).toContain('carte « Case négative » de Clôture retiendra la validation de 2026')
    expect(a.phrase).toContain('Hors de la 2035, la contre-passation n’a pas cet effet')
  })

  it('assez d’achats en 2026 : aucune case ne passe sous zéro, rien à dire ; trop peu : dit, de 30 à −20', () => {
    expect(juger({ libres: lues([ORIGINE, ecriture('el-2026', '2026-03-01', 10000)]) }).etat).toBe('aucune')
    const a = juger({ libres: lues([ORIGINE, ecriture('el-2026', '2026-03-01', 3000)]) })
    expect(a.etat === 'negatives' && a.cases.map((c) => [c.sans, c.avec])).toEqual([[30, -20]])
  })

  it('une case déjà négative sans elle n’est pas rendue négative par elle : la carte la dit déjà', () => {
    const remboursement = ecriture('el-remb', '2026-03-01', 1000)
    const inverse = { ...remboursement, lignes: remboursement.lignes.map((l) => ({ ...l, sens: l.sens === 'debit' ? 'credit' as const : 'debit' as const })) }
    expect(juger({ libres: lues([ORIGINE, inverse]) }).etat).toBe('aucune')
  })

  it('hors de la 2035, en engagement, sans poste, ou sous une date illisible : sans objet', () => {
    expect(juger({ hors: true }).etat).toBe('sans_objet')
    expect(juger({ mode: 'engagement' }).etat).toBe('sans_objet')
    expect(juger({ date: '' }).etat).toBe('sans_objet')
    expect(avertissementDeLaContrePassation({ dossierId: 'd1', mode: 'tresorerie', ecriture: ecriture('x', '2025-06-30', 5000, null),
      saisie: SAISIE, la2035: la2035(lues([])) }).etat).toBe('sans_objet')
  })

  it('muet, et le disant, tant que la 2035 n’est pas lue en entier', () => {
    expect(juger({ l: { etat: 'en_cours' } })).toEqual({ etat: 'muet', phrase: 'Ce que ce choix fait aux cases de la 2035 de 2026 se calcule…' })
    const a = juger({ l: { etat: 'illisible', motif: 'la caisse du dossier : lue en partie' } })
    expect(a.etat === 'muet' && a.phrase).toBe('Ce que ce choix fait aux cases de la 2035 de 2026 ne se dit pas : la caisse du dossier : '
      + 'lue en partie. La carte « Case négative » de Clôture le dira une fois la 2035 lue en entier.')
  })
})
