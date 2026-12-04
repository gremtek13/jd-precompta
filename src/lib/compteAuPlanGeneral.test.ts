import { describe, expect, it } from 'vitest'
import {
  avisDuCompteHorsDuPlan, COMPTES_A_DEUX_CHIFFRES_DU_PLAN_GENERAL, comptesHorsDuPlanDuFec, jugerLeCompteAuPlanGeneral,
  phraseDesComptesHorsDuPlan, RACINES_DU_PLAN_GENERAL,
} from './compteAuPlanGeneral'
import { LIBELLES_COMPTES } from './comptes'
import { SUGGESTIONS_COMPTE_PAR_CODE } from './ecritures'
import { PLAN_PAR_DEFAUT } from './planComptable'

const raison = (n: string) => { const j = jugerLeCompteAuPlanGeneral(n); return j.conforme ? j.fondement : j.raison }

describe('la liste relevée du règlement ANC n° 2014-03 (version au 1er janvier 2026)', () => {
  it('compte 261 racines à trois chiffres, sans doublon, et 60 comptes à deux chiffres', () => {
    // Le nombre relevé deux fois, sur deux documents de l'ANC : un chiffre qui bouge est une liste retouchée.
    expect(RACINES_DU_PLAN_GENERAL.size).toBe(261)
    expect(COMPTES_A_DEUX_CHIFFRES_DU_PLAN_GENERAL.size).toBe(60)
    for (const r of RACINES_DU_PLAN_GENERAL) expect(r).toMatch(/^[1-7]\d{2}$/)
    for (const c of COMPTES_A_DEUX_CHIFFRES_DU_PLAN_GENERAL) expect(c).toMatch(/^[1-7]\d$/)
  })

  it('chaque racine descend d’un compte à deux chiffres du cadre', () => {
    const orphelines = [...RACINES_DU_PLAN_GENERAL].filter((r) => !COMPTES_A_DEUX_CHIFFRES_DU_PLAN_GENERAL.has(r.slice(0, 2)))
    expect(orphelines).toEqual([])
  })

  it('les comptes « - » du cadre (art. 1111-1) et les comptes retirés du plan n’y sont pas', () => {
    for (const c of ['19', '24', '25', '30', '54', '55', '56', '57', '73', '79']) expect(COMPTES_A_DEUX_CHIFFRES_DU_PLAN_GENERAL.has(c)).toBe(false)
    // Le 108 (compte de l'exploitant) est bien au plan de 2026 ; le 609 (rabais obtenus) et le 709 aussi.
    for (const r of ['108', '101', '512', '445', '606', '609', '706', '709', '691', '699']) expect(RACINES_DU_PLAN_GENERAL.has(r)).toBe(true)
  })

  it('tout compte que l’application propose ou écrit d’elle-même répond au plan', () => {
    const tous = new Set([
      ...Object.values(PLAN_PAR_DEFAUT), ...Object.keys(LIBELLES_COMPTES),
      ...Object.values(SUGGESTIONS_COMPTE_PAR_CODE).map((s) => s.compte),
    ])
    expect(tous.size).toBeGreaterThan(30)
    expect([...tous].filter((c) => !jugerLeCompteAuPlanGeneral(c).conforme)).toEqual([])
  })
})

describe('jugerLeCompteAuPlanGeneral', () => {
  it('un compte de la liste est conforme, ses subdivisions aussi, lettres comprises après les trois chiffres', () => {
    expect(raison('606400')).toBe('liste')
    expect(raison('6064')).toBe('liste')
    expect(raison('7061100000')).toBe('liste')
    expect(raison('401AE')).toBe('liste')
    expect(raison('606 400')).toBe('liste')
  })

  it('XY0 d’un compte XY du cadre est un compte global (art. 1131-2)', () => {
    expect(raison('530')).toBe('terminaison-zero')
    expect(raison('580000')).toBe('terminaison-zero')
    expect(raison('690000')).toBe('terminaison-zero')
    // Un zéro terminal ne rattrape pas un chapitre absent.
    expect(raison('190000')).toBe('chapitre-absent')
  })

  it('dit la raison d’un compte hors du plan', () => {
    expect(raison('')).toBe('pas-des-chiffres')
    expect(raison('60')).toBe('pas-des-chiffres')
    expect(raison('6A1000')).toBe('pas-des-chiffres')
    expect(raison('012000')).toBe('classe-hors-usage')
    expect(raison('801000')).toBe('classe-hors-usage')
    expect(raison('901000')).toBe('classe-hors-usage')
    expect(raison('199000')).toBe('chapitre-absent')
    expect(raison('731000')).toBe('chapitre-absent')
    expect(raison('791000')).toBe('chapitre-absent')
    expect(raison('415000')).toBe('racine-absente')
    expect(raison('692000')).toBe('racine-absente')
  })

  it('le message nomme la racine, sa source et l’article du LPF', () => {
    const j = jugerLeCompteAuPlanGeneral('692100')
    expect(j.conforme).toBe(false)
    if (j.conforme) return
    expect(j.racine).toBe('692')
    expect(j.message).toContain('692 n’est pas un compte à trois chiffres')
    expect(j.message).toContain('art. 1121-1')
    expect(j.message).toContain('art. 1131-1')
    expect(j.message).toContain('A47 A-1')
    const c = jugerLeCompteAuPlanGeneral('199000')
    expect(c.conforme ? '' : c.message).toContain('Le compte 19 n’existe pas dans le cadre')
    expect(c.conforme ? '' : c.message).toContain('art. 1111-1')
  })
})

describe('avisDuCompteHorsDuPlan', () => {
  it('se tait sur une saisie vide ou conforme, parle sinon', () => {
    expect(avisDuCompteHorsDuPlan('')).toBeNull()
    expect(avisDuCompteHorsDuPlan('  ')).toBeNull()
    expect(avisDuCompteHorsDuPlan('626100')).toBeNull()
    expect(avisDuCompteHorsDuPlan('415')).toContain('415 n’est pas')
  })
})

describe('les comptes d’un FEC hors du plan', () => {
  const entete = 'JournalCode\tJournalLib\tEcritureNum\tEcritureDate\tCompteNum\tCompteLib\tDebit'
  it('lit la colonne par son nom, sans doublon, dans l’ordre du texte', () => {
    const fec = [entete, 'BQ\tBanque\t1\t20260105\t606400\tFournitures\t10,00', 'BQ\tBanque\t1\t20260105\t199000\tX\t0,00',
      'OD\tOD\t2\t20260106\t415000\tY\t1,00', 'OD\tOD\t3\t20260107\t199000\tX\t2,00', ''].join('\r\n')
    expect(comptesHorsDuPlanDuFec(fec)).toEqual(['199000', '415000'])
    // La colonne déplacée se suit par son nom.
    const autre = ['CompteNum\tJournalCode', '415000\tBQ'].join('\n')
    expect(comptesHorsDuPlanDuFec(autre)).toEqual(['415000'])
    expect(comptesHorsDuPlanDuFec(`${String.fromCodePoint(0xfeff)}${autre}`)).toEqual(['415000'])
  })

  it('ne rend rien d’un texte sans colonne CompteNum', () => {
    expect(comptesHorsDuPlanDuFec('a\tb\n199000\tx')).toEqual([])
    expect(comptesHorsDuPlanDuFec('')).toEqual([])
  })

  it('la phrase nomme chaque compte, ou se tait', () => {
    expect(phraseDesComptesHorsDuPlan([])).toBeNull()
    const p = phraseDesComptesHorsDuPlan(['199000', ''])
    expect(p).toMatch(/^Comptes hors du plan général : 199000, \(vide\)\./)
    expect(p).toContain('A47 A-1')
  })
})
