import { describe, expect, it } from 'vitest'
import type { LigneANouveau } from './aNouveaux'
import { planDepuisLaBalance } from './planDepuisLaBalance'
import { LECTURE_DES_A_NOUVEAUX, REFUS_SANS_LES_A_NOUVEAUX_LUS, refusDuPlanSousDesANouveaux,
  changementsDuPlan,
  confirmationDuReglage,
  etatDuPlanPropose,
  nomDuRole,
  phraseDesBanquesReunies,
  refusDesRolesHorsDeLaLecture,
} from './planDepuisLaBalanceVue'
import { PLAN_LU_PAR_DEFAUT } from '../test/modeles'

// Les mots et l'état de la carte de la balance quand la reprise propose le plan (PC6). La règle est celle du module
// (planDepuisLaBalance.test.ts) : ici, l'état que l'écran en tire et ce qu'il nomme.

const ligne = (compte: string, libelle: string, debit: number, credit: number) => ({ compte, libelle, debit, credit })
const DEUX_BANQUES = [ligne('5121', 'Banque A', 100, 0), ligne('5122', 'Banque B', 50, 0), ligne('108', 'Exploitant', 0, 150)]

describe('etatDuPlanPropose', () => {
  it('demande un choix tant qu’un rôle au choix n’en a pas, puis dit ce qui change', () => {
    const propositions = planDepuisLaBalance(DEUX_BANQUES, PLAN_LU_PAR_DEFAUT, [])
    expect(etatDuPlanPropose(propositions, {}, PLAN_LU_PAR_DEFAUT, [], 0, true)).toEqual({ etat: 'a_choisir', roles: ['banque'] })
    const etat = etatDuPlanPropose(propositions, { banque: '512100' }, PLAN_LU_PAR_DEFAUT, [], 0, true)
    expect(etat.etat).toBe('a_regler')
    if (etat.etat !== 'a_regler') return
    expect(etat.changements.map((c) => c.role)).toEqual(['banque', 'exploitant'])
    expect(confirmationDuReglage(etat.changements)).toContain('– Banque : 512000 « Banque » → 512100 « Banque A »')
  })

  // sql-plan#1 (relecture du 01/01/2027) : la base refuse tout réglage d'un dossier qui porte des à-nouveaux ; la carte les lit
  // en entier et le dit avant le clic, au lieu d'offrir « Régler le plan » pour un refus certain.
  it('refuse avant le clic un plan à changer sur un dossier qui porte déjà des à-nouveaux, et sans les avoir lus', () => {
    const propositions = planDepuisLaBalance(DEUX_BANQUES, PLAN_LU_PAR_DEFAUT, [])
    const deux = etatDuPlanPropose(propositions, { banque: '512100' }, PLAN_LU_PAR_DEFAUT, [], 2, true)
    expect(deux).toEqual({ etat: 'refus', refus: refusDuPlanSousDesANouveaux(2, true) })
    expect(refusDuPlanSousDesANouveaux(2, true)).toMatch(/^Le plan comptable de ce dossier ne se change plus : il porte déjà 2 à-nouveaux, qui resteraient sur les anciens comptes\. Retirez d’abord les à-nouveaux/)
    expect(refusDuPlanSousDesANouveaux(1, true)).toContain('il porte déjà 1 à-nouveau, qui')
    expect(etatDuPlanPropose(propositions, { banque: '512100' }, PLAN_LU_PAR_DEFAUT, [], null, true)).toEqual({ etat: 'refus', refus: REFUS_SANS_LES_A_NOUVEAUX_LUS })
    // Un plan à jour n'est pas un réglage : les à-nouveaux n'y changent rien.
    expect(etatDuPlanPropose(propositions, { banque: null, exploitant: null }, PLAN_LU_PAR_DEFAUT, [], 2, true)).toEqual({ etat: 'a_jour' })
    expect(etatDuPlanPropose(propositions, {}, PLAN_LU_PAR_DEFAUT, [], 2, true)).toEqual({ etat: 'a_choisir', roles: ['banque'] })
  })

  // jourd-1#1 (01/01/2027) : des à-nouveaux pas encore revenus ne sont pas une lecture partielle — l'attente se dit, sans geste.
  it('les à-nouveaux en lecture : l’attente, jamais le refus d’une lecture partielle', () => {
    const propositions = planDepuisLaBalance(DEUX_BANQUES, PLAN_LU_PAR_DEFAUT, [])
    expect(etatDuPlanPropose(propositions, { banque: '512100' }, PLAN_LU_PAR_DEFAUT, [], 'a_lire', true))
      .toEqual({ etat: 'lecture', phrase: LECTURE_DES_A_NOUVEAUX })
    expect(LECTURE_DES_A_NOUVEAUX).toBe('Lecture des à-nouveaux du dossier…')
  })

  // jourd-1#2 et jourd-4#1 (01/01/2027) : un exercice validé fige l'ouverture, la carte n'offre pas « Retirer les à-nouveaux » :
  // le remède ne le nomme pas, il ne garde que le plan du dossier.
  it('le retrait non offert : le remède ne renvoie pas à un bouton absent', () => {
    const propositions = planDepuisLaBalance(DEUX_BANQUES, PLAN_LU_PAR_DEFAUT, [])
    const fige = etatDuPlanPropose(propositions, { banque: '512100' }, PLAN_LU_PAR_DEFAUT, [], 3, false)
    expect(fige).toEqual({ etat: 'refus', refus: refusDuPlanSousDesANouveaux(3, false) })
    expect(refusDuPlanSousDesANouveaux(3, false)).toBe('Le plan comptable de ce dossier ne se change plus : il porte déjà 3 à-nouveaux, '
      + 'qui resteraient sur les anciens comptes. Gardez le plan du dossier pour chaque rôle (décochez les comptes proposés, gardez '
      + 'celui du plan là où la balance en offre plusieurs).')
    expect(refusDuPlanSousDesANouveaux(3, true)).toContain('Retirez d’abord les à-nouveaux (« Retirer les à-nouveaux », plus haut), ou gardez le plan du dossier')
  })

  it('garder le compte du plan (null) et refuser les propositions laissent le plan à jour', () => {
    const propositions = planDepuisLaBalance(DEUX_BANQUES, PLAN_LU_PAR_DEFAUT, [])
    expect(etatDuPlanPropose(propositions, { banque: null, exploitant: null }, PLAN_LU_PAR_DEFAUT, [], 0, true)).toEqual({ etat: 'a_jour' })
  })

  it('un rôle réglé hors de la lecture du plan (le personnel, B7) retient le clic qui le remettrait au catalogue', () => {
    const propositions = planDepuisLaBalance(DEUX_BANQUES, PLAN_LU_PAR_DEFAUT, [])
    const personnel = { role: 'personnel', compte: '421100', regle: true }
    // `regler_plan_du_dossier` retire toute ligne du dossier avant d'écrire la liste, qui ne nomme pas le personnel.
    expect(etatDuPlanPropose(propositions, { banque: '512100' }, PLAN_LU_PAR_DEFAUT, [personnel], 0, true))
      .toEqual({ etat: 'refus', refus: refusDesRolesHorsDeLaLecture([personnel]) })
    expect(refusDesRolesHorsDeLaLecture([personnel])).toContain('le rôle « personnel » (421100), que cette carte ne lit pas')
    // Au catalogue, il n'y a rien à perdre : le clic part. Et un plan gardé ne règle rien : il reste à jour.
    expect(etatDuPlanPropose(propositions, { banque: '512100' }, PLAN_LU_PAR_DEFAUT, [{ ...personnel, compte: '421000', regle: false }], 0, true).etat)
      .toBe('a_regler')
    expect(etatDuPlanPropose(propositions, { banque: null, exploitant: null }, PLAN_LU_PAR_DEFAUT, [personnel], 0, true)).toEqual({ etat: 'a_jour' })
  })

  it('dit le refus du module, à ses mots, sur un choix qui n’est pas un candidat', () => {
    const propositions = planDepuisLaBalance(DEUX_BANQUES, PLAN_LU_PAR_DEFAUT, [])
    const etat = etatDuPlanPropose(propositions, { banque: '512900' }, PLAN_LU_PAR_DEFAUT, [], 0, true)
    expect(etat).toEqual({ etat: 'refus', refus: 'Le compte « 512900 » n’est pas l’un des comptes de la balance proposés pour le rôle « banque ».' })
  })
})

describe('changementsDuPlan', () => {
  it('un rôle absent revient au catalogue : rien ne change sous le plan par défaut', () => {
    expect(changementsDuPlan([], PLAN_LU_PAR_DEFAUT)).toEqual([])
    expect(nomDuRole('resultat_perte')).toBe('Résultat de l’exercice (perte)')
  })
})

describe('phraseDesBanquesReunies', () => {
  const an = (compte: string, compteOrigine: string, montant: number, sens: 'debit' | 'credit' = 'debit'): LigneANouveau =>
    ({ compte, compteOrigine, libelle: `Banque ${compteOrigine}`, sens, montant })

  it('se tait sans banque, dit une banque seule, et renvoie à la carte « Comptes bancaires » dès deux', () => {
    expect(phraseDesBanquesReunies([an('108000', '108', 10, 'credit')], '512000')).toBeNull()
    expect(phraseDesBanquesReunies([an('512000', '5121', 10)], '512000')).toBe('La banque de la balance (5121 Banque 5121) s’ouvre sur la banque du plan (512000).')
    const deux = phraseDesBanquesReunies([an('512000', '5121', 10), an('512000', '5122', 2.5, 'credit')], '512000')!
    expect(deux).toMatch(/^Les 2 comptes bancaires de la balance \(5121 Banque 5121, 5122 Banque 5122\) s’ouvrent réunis/)
    expect(deux).toContain('carte « Comptes bancaires »')
    expect(deux).toContain('7,50')
  })
})
