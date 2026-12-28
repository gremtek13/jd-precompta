import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { BanquesDuDossier } from './banqueDuMouvement'
import {
  compteRefuseDeLaBanquePropre, motifDuRefusDeLaContrepartie, phraseDuRefusALaContrepartie, phraseDuRefusALaGeneration,
  phraseDuRefusALaRegeneration,
} from './refusDeLaBanquePropre'

// Le refus de la garde des lignes de pièce au 512 propre d'un second compte (VALID-RAPP-Q3), reconnu et lui seul. Comptes FICTIFS.
const PAR_COMPTE: BanquesDuDossier = {
  cas: 'par_compte', role: '512000',
  comptes: new Map([
    ['cb-p', { principal: true, compte: null, compte_propre_depuis: null }],
    ['cb-s', { principal: false, compte: '512100', compte_propre_depuis: '2026-01-01' }],
  ]),
}
const refus = (compte: string, role = 'banque', duRole = '512000', code: unknown = '23514') => ({
  code, message: `Une ligne de pièce au compte « ${compte} » : sous cette racine, le plan de ce dossier tient le rôle « ${role} » au compte « ${duRole} ».`,
})

describe('refusDeLaBanquePropre', () => {
  it('la forme reconnue est celle du raise exception de la garde, dans l’export', () => {
    const sql = readFileSync('supabase/schema/20261110143003_regler_le_plan_du_dossier.sql', 'utf8')
    expect(sql).toContain("raise exception 'Une ligne de pièce au compte « % » : sous cette racine, le plan de ce dossier tient le rôle « % » au compte « % ».',\n    new.compte, v_role, v_compte using errcode = '23514';")
  })

  it('reconnaît le 512 propre d’un compte bancaire du dossier, sous le rôle banque et le code 23514', () => {
    expect(compteRefuseDeLaBanquePropre(refus('512100'), PAR_COMPTE)).toBe('512100')
  })

  it('ne reconnaît rien d’autre : un autre code, un autre rôle, un compte qui n’est le 512 d’aucun compte, le compte du rôle, des comptes non lus', () => {
    expect(compteRefuseDeLaBanquePropre(refus('512100', 'banque', '512000', null), PAR_COMPTE)).toBeNull()
    expect(compteRefuseDeLaBanquePropre(refus('512100', 'banque', '512000', 'P0001'), PAR_COMPTE)).toBeNull()
    expect(compteRefuseDeLaBanquePropre(refus('445620', 'tva_deductible', '445660'), PAR_COMPTE)).toBeNull()
    // Le 512 d'un plan qui vient de changer : le texte de la base reste vrai.
    expect(compteRefuseDeLaBanquePropre(refus('512900'), PAR_COMPTE)).toBeNull()
    expect(compteRefuseDeLaBanquePropre(refus('512000', 'banque', '512010'), PAR_COMPTE)).toBeNull()
    expect(compteRefuseDeLaBanquePropre(refus('512100'), { cas: 'role', compte: '512000', connus: null })).toBeNull()
    expect(compteRefuseDeLaBanquePropre(refus('512100'), { cas: 'retenu', raison: 'en cours' })).toBeNull()
    expect(compteRefuseDeLaBanquePropre({ code: '23514', message: `${refus('512100').message} De plus.` }, PAR_COMPTE)).toBeNull()
    expect(compteRefuseDeLaBanquePropre('texte', PAR_COMPTE)).toBeNull()
    expect(compteRefuseDeLaBanquePropre(null, PAR_COMPTE)).toBeNull()
  })

  // BANQUEPROPRE-MSG-Q1 (A), 27/12/2026 : depuis la 76, le seul cas qui reste sans son retour est une liste des comptes lue avant qu'une
  // autre session change la date du 512 propre d'un compte — la phrase le dit, jamais « une mise à jour de l'application ».
  it('les phrases disent que les comptes ont changé depuis la lecture, et de recharger la page, sans « mise à jour de l’application »', () => {
    const cause = 'la base refuse une ligne de banque au compte « 512100 », le compte propre du compte bancaire qui a payé cette pièce : les comptes bancaires du dossier ont changé depuis la lecture de cette page (la date depuis laquelle un compte tient son propre compte du plan) ; rechargez la page'
    expect(phraseDuRefusALaGeneration(refus('512100'), PAR_COMPTE)).toBe(`Rien n’a été écrit : ${cause}. Les écritures partant `
      + 'ensemble, celles des autres pièces de ce clic sont retenues avec elle.')
    expect(phraseDuRefusALaRegeneration(refus('512100'), PAR_COMPTE)).toBe('L’écriture d’avant de cette pièce est retirée, mais la '
      + `nouvelle n’a pas pu s’écrire : ${cause}. L’écran est relu : cette pièce reste sans écriture ; la page rechargée, « Générer les `
      + 'écritures manquantes » l’écrira.')
    expect(phraseDuRefusALaContrepartie(refus('512100'), PAR_COMPTE, 'l’écriture de règlement')).toBe('Le rapprochement est '
      + `enregistré, mais l’écriture de règlement n’a pas pu être créée : ${cause}.`)
    expect(phraseDuRefusALaContrepartie(refus('512900'), PAR_COMPTE, 'l’écriture de règlement')).toBeNull()
    expect(motifDuRefusDeLaContrepartie(refus('512100'), PAR_COMPTE, 'raison inconnue')).toBe(cause)
    for (const p of [phraseDuRefusALaGeneration(refus('512100'), PAR_COMPTE), phraseDuRefusALaRegeneration(refus('512100'), PAR_COMPTE)]) {
      expect(p).not.toMatch(/mise à jour de l’application|n’accepte pas encore/)
    }
  })

  it('tout autre refus : nul pour les phrases, le message de la base pour le motif, comme hier', () => {
    expect(phraseDuRefusALaGeneration(refus('512900'), PAR_COMPTE)).toBeNull()
    expect(phraseDuRefusALaRegeneration({ message: 'autre' }, PAR_COMPTE)).toBeNull()
    expect(motifDuRefusDeLaContrepartie({ message: 'Autre refus.' }, PAR_COMPTE, 'raison inconnue')).toBe('Autre refus.')
    expect(motifDuRefusDeLaContrepartie({}, PAR_COMPTE, 'raison inconnue')).toBe('raison inconnue')
  })
})
