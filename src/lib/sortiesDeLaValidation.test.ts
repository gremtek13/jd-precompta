import { describe, expect, it } from 'vitest'
import { ecritureDeLaSortie } from './ecrituresDeLaSortie'
import { PLAN_PAR_DEFAUT, type PlanComptable } from './planComptable'
import { formeDuGroupe } from './pluriel'
import { plusEtMoinsValuesPourLa2035, refusDesExonerationsEnDesaccord, sortieAJugerDeLaLigne, SORTIES_ABSENTES } from './sortieDImmobilisation'
import { PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES } from './partProfessionnelleDesBiens'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import {
  CONDITIONS_DES_SORTIES_SANS_OBJET, detailDesSortiesAReprendre, detailDesSortiesARetenir, exonerationsNonRetenues,
  exonerationsNonRetenuesDuDossier, MESSAGE_DES_EXONERATIONS_NON_RETENUES, MESSAGE_DES_SORTIES_A_ECRIRE,
  MESSAGE_DES_SORTIES_A_REPRENDRE, sortiesAReprendre, sortiesAReprendreDuDossier, SORTIES_SANS_OBJET, sortiesDeLaValidation,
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
  ouverture: null, frontiere: null, aujourdhui: '2027-03-01',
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

// LES SORTIES À REPRENDRE (conception 63, § 10, `sorties-a-reprendre`). Le bien de 12 000 €, amorti sur cinq ans depuis le 1er janvier
// 2023 et cédé 5 000 € le 1er juillet 2026 : 8 400 € d'amortissements jusqu'à la veille, 1 400 € de plus-value à court terme. Les
// recettes de 2024 et 2025, 100 000 € et 110 000 € : une moyenne de 105 000 €, l'exonération partielle au taux (126 000 − 105 000) /
// 36 000 = 7/12 (CGI art. 151 septies, II, 2° et IV ; BOI-BIC-PVMV-40-10-10-30, § 70).
describe('les sorties à reprendre', () => {
  const SOUTENUE = {
    etat: 'lues' as const,
    conditions: { debutActivite: '2010-01-01', recettes: new Map<number, number | null>([[2024, 10_000_000], [2025, 11_000_000]]), motif: null },
  }
  const gardee = (numerateur: number, denominateur: number, o: Partial<SortieEnBase> = {}): SortieEnBase =>
    ({ ...SORTIE, exoneration_numerateur: numerateur, exoneration_denominateur: denominateur, ...o })
  const pmv = (sorties: readonly SortieEnBase[], biens: readonly Immobilisation[] = [BIEN]) => plusEtMoinsValuesPourLa2035(2026, biens, sorties, PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)
  const AUTRE_BIEN = { ...BIEN, id: 'b-2', libelle: 'Fauteuil' } as Immobilisation
  const AUTRE = { ...SORTIE, id: 's-2', immobilisation_id: 'b-2' }

  it('sans plus et moins-values (les sorties absentes), aucune', () => {
    expect(sortiesAReprendre(undefined, SOUTENUE)).toEqual([])
  })

  it('une sortie que la 2035 refuse — le calcul, le bien parti, le désaccord des taux — se reprend, quelles que soient les conditions', () => {
    const avant = { ...BIEN, date_acquisition: '2026-08-01', date_mise_en_service: '2026-08-01' } as Immobilisation
    expect(sortiesAReprendre(pmv([SORTIE], [avant]), CONDITIONS_DES_SORTIES_SANS_OBJET)).toEqual([
      { annee: 2026, libelle: '« Échographe »', raison: 'La sortie, le 01/07/2026, précède l’acquisition du bien, le 01/08/2026.' },
    ])
    expect(sortiesAReprendre(pmv([SORTIE], []), SOUTENUE)).toEqual([
      { annee: 2026, libelle: 'un bien que le registre ne porte plus', raison: 'Le bien de cette sortie n’est plus au registre.' },
    ])
    expect(sortiesAReprendre(pmv([gardee(7, 12), AUTRE], [BIEN, AUTRE_BIEN]), SOUTENUE).map((s) => [s.libelle, s.raison])).toEqual([
      ['« Échographe »', refusDesExonerationsEnDesaccord(2026)], ['« Fauteuil »', refusDesExonerationsEnDesaccord(2026)],
    ])
  })

  it('une exonération gardée au taux que l’exercice propose ne se reprend pas — ni une exonération non gardée', () => {
    expect(sortiesAReprendre(pmv([gardee(7, 12)]), SOUTENUE)).toEqual([])
    expect(sortiesAReprendre(pmv([gardee(14, 24)]), SOUTENUE)).toEqual([])
    expect(sortiesAReprendre(pmv([SORTIE]), SOUTENUE)).toEqual([])
    expect(sortiesAReprendre(pmv([SORTIE]), { etat: 'lues', conditions: { ...SOUTENUE.conditions, debutActivite: null } })).toEqual([])
  })

  it('gardée à un autre taux, ou que l’exercice ne propose plus : chaque sortie de l’exercice, la raison dite', () => {
    const autreTaux = sortiesAReprendre(pmv([gardee(1, 2), gardee(1, 2, { id: 's-2', immobilisation_id: 'b-2' })], [BIEN, AUTRE_BIEN]), SOUTENUE)
    expect(autreTaux.map((s) => s.libelle)).toEqual(['« Échographe »', '« Fauteuil »'])
    expect(autreTaux[0].raison).toBe('l’exonération de l’article 151 septies est gardée au taux 1/2, et l’exercice la propose au taux 7/12 : corrigez la sortie.')
    const recente = { etat: 'lues' as const, conditions: { ...SOUTENUE.conditions, debutActivite: '2022-03-01' } }
    expect(sortiesAReprendre(pmv([gardee(7, 12)]), recente)[0].raison).toBe(
      'l’exonération de l’article 151 septies est gardée au taux 7/12, et l’exercice ne la propose plus. L’activité, commencée le 01/03/2022, '
      + 'n’a pas cinq ans au 31/12/2026 : l’article 151 septies ne s’applique pas. Corrigez la sortie.')
    // Au-delà de 126 000 € de moyenne : aucune exonération.
    const auDela = { etat: 'lues' as const, conditions: { ...SOUTENUE.conditions, recettes: new Map<number, number | null>([[2024, 12_600_000], [2025, 12_600_000]]) } }
    expect(sortiesAReprendre(pmv([gardee(7, 12)]), auDela)[0].raison).toMatch(/ne la propose plus\. La moyenne des recettes atteint 126 000 €/)
    // Une condition qui manque À LA LECTURE tait la proposition : côté fermé, le motif dit.
    const illisible = { etat: 'lues' as const, conditions: { debutActivite: '2010-01-01', recettes: new Map<number, number | null>(), motif: 'les exercices validés : lecture incomplète' } }
    expect(sortiesAReprendre(pmv([gardee(7, 12)]), illisible)[0].raison).toMatch(
      /ne sont pas toutes deux connues : l’exonération ne se calcule pas\. \(À la lecture : les exercices validés : lecture incomplète\.\) Corrigez la sortie\.$/)
    // Sans objet (le drapeau baissé) : rien que les refus.
    expect(sortiesAReprendre(pmv([gardee(1, 2)]), CONDITIONS_DES_SORTIES_SANS_OBJET)).toEqual([])
  })

  it('du dossier : chaque exercice non validé qui porte une sortie ; nul sur une lecture qui n’est pas revenue', () => {
    expect(sortiesAReprendreDuDossier(null, SOUTENUE, [BIEN], [], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)).toBeNull()
    expect(sortiesAReprendreDuDossier(LUES([gardee(1, 2)]), null, [BIEN], [], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)).toBeNull()
    expect(sortiesAReprendreDuDossier(SORTIES_ABSENTES, SOUTENUE, [BIEN], [], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)).toEqual([])
    expect(sortiesAReprendreDuDossier(LUES([gardee(1, 2)]), SOUTENUE, [BIEN], [], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)).toHaveLength(1)
    expect(sortiesAReprendreDuDossier(LUES([gardee(1, 2)]), SOUTENUE, [BIEN], [2026], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)).toEqual([])
    const enDeuxAns = sortiesAReprendreDuDossier(LUES([gardee(1, 2), { ...SORTIE, id: 's-3', immobilisation_id: 'b-3', date_sortie: '2027-02-01' }]), SOUTENUE, [BIEN], [], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)
    expect(enDeuxAns?.map((s) => [s.annee, s.libelle])).toEqual([[2026, '« Échographe »'], [2027, 'un bien que le registre ne porte plus']])
  })

  it('le message s’accorde et le détail nomme chaque sortie, son exercice et sa raison', () => {
    expect(formeDuGroupe(1, MESSAGE_DES_SORTIES_A_REPRENDRE)).toMatch(/^sortie du registre .* : la reprendre dans l'onglet Immobilisations/)
    expect(formeDuGroupe(2, MESSAGE_DES_SORTIES_A_REPRENDRE)).toMatch(/^sorties du registre .* : les reprendre dans l'onglet Immobilisations/)
    expect(detailDesSortiesAReprendre([])).toBeUndefined()
    expect(detailDesSortiesAReprendre([{ annee: 2026, libelle: '« Échographe »', raison: 'Donnez le prix.' }])).toBe('« Échographe » (2026) : Donnez le prix.')
  })
})

// SORTIE2Q1-Q2 (A), réponse du cabinet du 08/12/2026 : l'exonération de l'article 151 septies s'applique de plein droit ; proposée
// et qu'aucune sortie de l'exercice ne retient, elle se dit en attention — jamais un refus.
describe('l’exonération proposée mais non retenue', () => {
  const SOUTENUE = {
    etat: 'lues' as const,
    conditions: { debutActivite: '2010-01-01', recettes: new Map<number, number | null>([[2024, 10_000_000], [2025, 11_000_000]]), motif: null },
  }
  const gardee = (numerateur: number, denominateur: number, o: Partial<SortieEnBase> = {}): SortieEnBase =>
    ({ ...SORTIE, exoneration_numerateur: numerateur, exoneration_denominateur: denominateur, ...o })
  const pmv = (sorties: readonly SortieEnBase[], biens: readonly Immobilisation[] = [BIEN]) => plusEtMoinsValuesPourLa2035(2026, biens, sorties, PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)
  const AUTRE_BIEN = { ...BIEN, id: 'b-2', libelle: 'Fauteuil' } as Immobilisation

  it('proposée et décochée : chaque sortie de l’exercice, le taux dit', () => {
    // Recettes de 100 000 € et 110 000 € : (2 × 126 000 − 210 000) / (2 × 36 000) = 7/12.
    expect(exonerationsNonRetenues(pmv([SORTIE]), SOUTENUE)).toEqual([{
      annee: 2026, libelle: '« Échographe »',
      raison: 'l’exercice remplit les conditions d’une exonération au taux 7/12 de l’article 151 septies, et aucune sortie de 2026 ne la retient.',
    }])
    const totale = { etat: 'lues' as const, conditions: { ...SOUTENUE.conditions, recettes: new Map<number, number | null>([[2024, 5_000_000], [2025, 5_000_000]]) } }
    expect(exonerationsNonRetenues(pmv([SORTIE, { ...SORTIE, id: 's-2', immobilisation_id: 'b-2' }], [BIEN, AUTRE_BIEN]), totale).map((s) => [s.libelle, s.raison]))
      .toEqual([
        ['« Échographe »', 'l’exercice remplit les conditions d’une exonération totale de l’article 151 septies, et aucune sortie de 2026 ne la retient.'],
        ['« Fauteuil »', 'l’exercice remplit les conditions d’une exonération totale de l’article 151 septies, et aucune sortie de 2026 ne la retient.'],
      ])
  })

  it('retenue, non proposée, tue à la lecture, déjà à reprendre, ou sans objet : rien', () => {
    expect(exonerationsNonRetenues(pmv([gardee(7, 12)]), SOUTENUE)).toEqual([])
    // Retenue à un autre taux : `sorties-a-reprendre` le dit, pas cette attention.
    expect(exonerationsNonRetenues(pmv([gardee(1, 2)]), SOUTENUE)).toEqual([])
    expect(exonerationsNonRetenues(pmv([SORTIE]), { etat: 'lues', conditions: { ...SOUTENUE.conditions, debutActivite: '2022-03-01' } })).toEqual([])
    expect(exonerationsNonRetenues(pmv([SORTIE]), { etat: 'lues', conditions: { debutActivite: '2010-01-01', recettes: new Map(), motif: 'lecture incomplète' } })).toEqual([])
    // Des choix en désaccord : la 2035 refuse, `sorties-a-reprendre` le dit.
    expect(exonerationsNonRetenues(pmv([gardee(7, 12), { ...SORTIE, id: 's-2', immobilisation_id: 'b-2' }], [BIEN, AUTRE_BIEN]), SOUTENUE)).toEqual([])
    expect(exonerationsNonRetenues(pmv([SORTIE]), CONDITIONS_DES_SORTIES_SANS_OBJET)).toEqual([])
    expect(exonerationsNonRetenues(undefined, SOUTENUE)).toEqual([])
    // Une moins-value nette : rien à exonérer.
    expect(exonerationsNonRetenues(pmv([{ ...SORTIE, prix: 100 }]), SOUTENUE)).toEqual([])
  })

  it('du dossier : les exercices non validés ; nul sur une lecture qui n’est pas revenue', () => {
    expect(exonerationsNonRetenuesDuDossier(null, SOUTENUE, [BIEN], [], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)).toBeNull()
    expect(exonerationsNonRetenuesDuDossier(LUES(), null, [BIEN], [], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)).toBeNull()
    expect(exonerationsNonRetenuesDuDossier(SORTIES_ABSENTES, SOUTENUE, [BIEN], [], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)).toEqual([])
    expect(exonerationsNonRetenuesDuDossier(LUES(), SOUTENUE, [BIEN], [], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)).toHaveLength(1)
    expect(exonerationsNonRetenuesDuDossier(LUES(), SOUTENUE, [BIEN], [2026], PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)).toEqual([])
  })

  it('le message : la règle et le geste, jamais un refus ni un soupçon', () => {
    expect(formeDuGroupe(1, MESSAGE_DES_EXONERATIONS_NON_RETENUES)).toMatch(/^sortie du registre dont l'exonération .* de plein droit/)
    expect(formeDuGroupe(2, MESSAGE_DES_EXONERATIONS_NON_RETENUES)).toMatch(/^sorties du registre/)
    expect(MESSAGE_DES_EXONERATIONS_NON_RETENUES).not.toMatch(/avant la validation|retient|choix du déclarant/)
  })
})

// Filet du 01/01/2027 (filet-sorties-validation#1) : la borne de l'exercice est le 31 décembre COMPRIS, comme la base la juge
// (`garder_sorties_a_la_validation`, 20261214145638 : `s.date_sortie <= v_fin`) ; le lendemain n'en est plus.
describe('Filet du 01/01/2027 — une sortie du 31 décembre retient la validation de son exercice', () => {
  it('une mise au rebut du 31/12/2026 sans écriture est à écrire ; celle du 01/01/2027 ne retient pas 2026', () => {
    expect(etats(demande({ annee: 2026, sorties: LUES([{ ...SORTIE, date_sortie: '2026-12-31', nature: 'mise_au_rebut', prix: 0 }]) }))).toEqual(['a_ecrire'])
    expect(etats(demande({ annee: 2026, sorties: LUES([{ ...SORTIE, date_sortie: '2027-01-01', nature: 'mise_au_rebut', prix: 0 }]) }))).toEqual([])
  })
})
