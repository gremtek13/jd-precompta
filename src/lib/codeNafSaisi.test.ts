import { describe, expect, it } from 'vitest'
import {
  PHRASE_DE_CE_QUE_DECIDE_LE_CODE, REFUS_DU_CODE_NAF, ecritureDuCodeNaf, lireLeCodeNafSaisi,
} from './codeNafSaisi'
import { CODES_HORS_DE_LA_DIVISION, sectionAssuranceMaladie } from './sectionAssuranceMaladie'
import { CODES_NAF_DES_MEDECINS } from './deductionsDuMedecinVue'

// LE CODE NAF SAISI PAR LE CABINET (relecture du 12/12/2026). Données FICTIVES.
describe('lireLeCodeNafSaisi — la saisie jugée avant le clic', () => {
  it('vide (ou faite de blancs) : la colonne revient à nul', () => {
    expect(lireLeCodeNafSaisi('')).toEqual({ etat: 'vide' })
    expect(lireLeCodeNafSaisi('   ')).toEqual({ etat: 'vide' })
  })

  it('un code se lit sous la forme que SIRENE rend, avec ou sans point, en minuscule ou non', () => {
    for (const saisie of ['86.90D', '8690D', ' 86.90d ', '8690d']) expect(lireLeCodeNafSaisi(saisie), saisie).toEqual({ etat: 'lu', code: '86.90D' })
  })

  it('le code saisi décide comme celui de SIRENE : la règle de la section le reconnaît', () => {
    const lu = lireLeCodeNafSaisi('8621z')
    expect(lu.etat === 'lu' && sectionAssuranceMaladie(lu.code, 'aucun').raison).toBe('sante')
  })

  it('une forme illisible se refuse aux mots qui disent la forme attendue', () => {
    for (const saisie of ['86', '869D', '86.90', '8690DD', 'A6.90D', '86-90D', '86 90D']) {
      expect(lireLeCodeNafSaisi(saisie), saisie).toEqual({ etat: 'refuse', motif: REFUS_DU_CODE_NAF })
    }
  })
})

describe('ecritureDuCodeNaf — ce qui part en base', () => {
  it('rien quand le code est celui qui est enregistré, ou sous un refus', () => {
    expect(ecritureDuCodeNaf(lireLeCodeNafSaisi('86.90d'), '86.90D')).toBeNull()
    expect(ecritureDuCodeNaf(lireLeCodeNafSaisi(''), null)).toBeNull()
    expect(ecritureDuCodeNaf(lireLeCodeNafSaisi(''), '  ')).toBeNull()
    expect(ecritureDuCodeNaf(lireLeCodeNafSaisi('869D'), null)).toBeNull()
  })

  it('un code changé part sans le libellé de SIRENE, qui n’appartenait qu’à l’ancien', () => {
    expect(ecritureDuCodeNaf(lireLeCodeNafSaisi('8621Z'), '86.90D')).toEqual({ code_naf: '86.21Z', libelle_naf: null })
    expect(ecritureDuCodeNaf(lireLeCodeNafSaisi('8621Z'), null)).toEqual({ code_naf: '86.21Z', libelle_naf: null })
  })

  it('un code d’avant sans son point se réécrit sous la forme lue ; vidé, il part nul', () => {
    expect(ecritureDuCodeNaf(lireLeCodeNafSaisi('8690D'), '8690D')).toEqual({ code_naf: '86.90D', libelle_naf: null })
    expect(ecritureDuCodeNaf(lireLeCodeNafSaisi(''), '86.90D')).toEqual({ code_naf: null, libelle_naf: null })
  })
})

describe('la phrase de ce que le code décide', () => {
  it('nomme la division 86, chaque code de la liste fermée et les codes de médecin', () => {
    expect(PHRASE_DE_CE_QUE_DECIDE_LE_CODE).toContain('division 86')
    for (const code of CODES_HORS_DE_LA_DIVISION) expect(PHRASE_DE_CE_QUE_DECIDE_LE_CODE).toContain(code)
    // Les codes de médecin, dits « 86.21Z, 86.22A à 86.22C » : la liste du module des déductions, ni plus ni moins.
    expect(CODES_NAF_DES_MEDECINS).toEqual(['86.21Z', '86.22A', '86.22B', '86.22C'])
    expect(PHRASE_DE_CE_QUE_DECIDE_LE_CODE).toContain('(86.21Z, 86.22A à 86.22C)')
  })
})
