import { describe, expect, it } from 'vitest'
import { ecritureDeLaSortie } from './ecrituresDeLaSortie'
import { PLAN_PAR_DEFAUT, type PlanComptable } from './planComptable'
import { formeDuGroupe } from './pluriel'
import { sortieAJugerDeLaLigne, SORTIES_ABSENTES } from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import {
  detailDesSortiesARetenir, MESSAGE_DES_SORTIES_A_ECRIRE, SORTIES_SANS_OBJET, sortiesDeLaValidation,
  sortiesQuiRetiennentLaValidation, type DemandeDesSortiesARetenir,
} from './sortiesDeLaValidation'
import type { EcritureBrouillon, Immobilisation, NatureImmobilisation } from './types'

// LES SORTIES DU REGISTRE DEVANT LA VALIDATION (SORTIE4 ; lib/sortiesDeLaValidation.ts). Pur : le drapeau se décide chez l'appelant
// (`sortiesDeLaValidation`), le jugement retient une sortie de l'exercice dont l'écriture n'est pas à jour, et se tait sur le reste.

const AVEC_LES_ROLES: PlanComptable = {
  ...PLAN_PAR_DEFAUT, valeur_des_immobilisations_cedees: '657000', produits_des_cessions: '757000', creances_sur_cessions: '462000',
}
const NATURE = { id: 'n-1', compte_immobilisation: '218300' } as NatureImmobilisation
const BIEN = {
  id: 'b-1', dossier_id: 'd1', piece_id: null, nature_id: 'n-1', libelle: 'Échographe', valeur: 12_000,
  date_acquisition: '2023-01-01', date_mise_en_service: '2023-01-01', duree_annees: 5, created_at: '2023-01-02T09:00:00Z',
} as Immobilisation
const SORTIE: SortieEnBase = {
  id: 's-1', dossier_id: 'd1', immobilisation_id: 'b-1', nature: 'cession', date_sortie: '2026-07-01', prix: 5_000,
  quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: null, exoneration_denominateur: null,
  modifiee_le: '2026-07-02T10:00:00Z',
}
const LUES = (sorties: readonly SortieEnBase[] = [SORTIE]) => ({ etat: 'lues' as const, sorties })

const composee = (sortie = SORTIE) => ecritureDeLaSortie({
  sortie: sortieAJugerDeLaLigne(BIEN, sortie), libelleDuBien: BIEN.libelle, compteImmobilisation: '218300', mode: 'tresorerie',
  ouverture: null, aujourdhui: '2027-03-01',
  comptes: { dotations_amortissements: '681100', exploitant: '108000', valeur_des_immobilisations_cedees: '657000', produits_des_cessions: '757000', creances_sur_cessions: '462000' },
}).lignes!
const ecrites = (lignes = composee(), o: Partial<EcritureBrouillon> = {}): EcritureBrouillon[] =>
  lignes.map((l, i) => ({ id: `e-${i}`, sortie_id: 's-1', date: SORTIE.date_sortie, statut: 'proposee', immobilisation_id: null, ...l, ...o }) as EcritureBrouillon)

const demande = (o: Partial<DemandeDesSortiesARetenir> = {}): DemandeDesSortiesARetenir => ({
  annee: 2026, sorties: LUES(), anneesValidees: [], immobilisations: [BIEN], natures: [NATURE], ecritures: [], mode: 'tresorerie',
  ouverture: null, aujourdhui: '2027-03-01', plan: AVEC_LES_ROLES, ...o,
})
const etats = (d: DemandeDesSortiesARetenir) => sortiesQuiRetiennentLaValidation(d).map((s) => s.etat?.etat ?? 'sans_bien')

describe('ce que la validation reçoit des sorties', () => {
  it('le drapeau baissé : sans objet, quoi que la lecture dise — rien n’est calculé', () => {
    expect(sortiesDeLaValidation(null, false)).toBe(SORTIES_SANS_OBJET)
    expect(sortiesDeLaValidation(LUES(), false)).toBe(SORTIES_SANS_OBJET)
    expect(sortiesQuiRetiennentLaValidation(demande({ sorties: SORTIES_SANS_OBJET }))).toEqual([])
  })

  it('le drapeau levé : la lecture pas revenue suspend (nul), la table absente n’a rien, les sorties lues passent', () => {
    expect(sortiesDeLaValidation(null, true)).toBeNull()
    expect(sortiesDeLaValidation(SORTIES_ABSENTES, true)).toBe(SORTIES_SANS_OBJET)
    expect(sortiesDeLaValidation(LUES(), true)).toEqual(LUES())
  })
})

describe('les sorties qui retiennent la validation', () => {
  it('à écrire, puis plus rien quand le brouillon porte la composition', () => {
    expect(etats(demande())).toEqual(['a_ecrire'])
    expect(etats(demande({ ecritures: ecrites() }))).toEqual([])
  })

  it('à réécrire quand la sortie a changé depuis (le prix), à retirer quand plus rien n’est attendu', () => {
    // En trésorerie le prix n'entre pas : la date, elle, déplace l'écriture.
    expect(etats(demande({ ecritures: ecrites(composee(), { date: '2026-06-30' }) }))).toEqual(['a_reecrire'])
    // Une sortie d'avant l'ouverture n'écrit rien : la ligne qui reste est à retirer.
    expect(etats(demande({ ouverture: '2026-07-02', ecritures: ecrites() }))).toEqual(['a_retirer'])
    expect(etats(demande({ ouverture: '2026-07-02' }))).toEqual([])
  })

  it('refusée : la dotation du 31 décembre de l’année de la sortie encore écrite, le plan sans les rôles', () => {
    const dotation = { id: 'dot', immobilisation_id: 'b-1', date: '2026-12-31', statut: 'proposee' } as EcritureBrouillon
    expect(etats(demande({ ecritures: [dotation] }))).toEqual(['refusee'])
    expect(etats(demande({ plan: PLAN_PAR_DEFAUT }))).toEqual(['refusee'])
  })

  it('jusqu’au 31 décembre de l’exercice, hors des exercices validés ; une sortie de l’exercice suivant n’en est pas', () => {
    expect(etats(demande({ annee: 2025 }))).toEqual([])
    expect(etats(demande({ anneesValidees: [2026] }))).toEqual([])
    expect(etats(demande({ annee: 2027 }))).toEqual(['a_ecrire'])
  })

  // SORTIE8 : le filet en base (la préparée n° 33) juge aussi la sortie reportée après l'exercice dont une ligne y est encore datée
  // (son refus « reportée au … ») — l'écran la dit d'abord, aux mêmes bornes.
  it('une sortie reportée après l’exercice retient tant qu’une ligne de son écriture y est encore datée', () => {
    expect(etats(demande({ annee: 2025, ecritures: ecrites(composee(), { date: '2025-12-31' }) }))).toEqual(['a_reecrire'])
    expect(etats(demande({ annee: 2025, ecritures: ecrites(composee(), { date: '2025-01-01' }) }))).toEqual(['a_reecrire'])
    // Ses bornes : une ligne datée hors de l'exercice ne la fait pas juger ; une ligne d'une autre sortie non plus.
    expect(etats(demande({ annee: 2025, ecritures: ecrites(composee(), { date: '2024-12-31' }) }))).toEqual([])
    expect(etats(demande({ annee: 2025, ecritures: ecrites(composee(), { date: '2025-06-30', sortie_id: 's-autre' }) }))).toEqual([])
  })

  it('une écriture validée ne retient rien ; un bien que le registre lu ne porte pas retient, défensif', () => {
    expect(etats(demande({ ecritures: ecrites(composee(), { statut: 'validee' }) }))).toEqual([])
    expect(etats(demande({ immobilisations: [] }))).toEqual(['sans_bien'])
  })

  it('le message s’accorde, le détail nomme le bien, sa date et l’état, dans l’ordre des dates', () => {
    const autre: SortieEnBase = { ...SORTIE, id: 's-0', date_sortie: '2026-03-01', immobilisation_id: 'b-x' }
    const retenues = sortiesQuiRetiennentLaValidation(demande({ sorties: LUES([SORTIE, autre]) }))
    expect(retenues.map((s) => s.sortie.id)).toEqual(['s-0', 's-1'])
    expect(formeDuGroupe(2, MESSAGE_DES_SORTIES_A_ECRIRE)).toMatch(/^sorties du registre .* les écrire, les réécrire ou les retirer depuis l'onglet Immobilisations/)
    expect(formeDuGroupe(1, MESSAGE_DES_SORTIES_A_ECRIRE)).toMatch(/^sortie du registre .* l'écrire, la réécrire ou la retirer/)
    const detail = detailDesSortiesARetenir(retenues)
    expect(detail).toContain('un bien que le registre lu ne porte pas, sorti le 01/03/2026')
    expect(detail).toContain('« Échographe », sorti le 01/07/2026 : L’écriture de la sortie n’est pas encore au brouillon')
  })
})
