import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  AUTEUR_DES_CONNEXIONS_PREVU, RAISON_AUTEUR_NON_LU, RAISON_CONNEXION_HORS_DU_CABINET, auteurDeLaConnexionDit,
  ligneDeLaConnexionAvantLaReleve, refusDeLAuteurDitAuClient,
} from './auteurDesConnexions'
import { motsDuCabinet } from './espaceVentes'
import { refusDitAuClient } from './receptionParLeClient'
import { indiceSql } from '../test/schema'

// QUI A ÉCRIT LA CONNEXION À LA PLATEFORME DU CLIENT (B4RS-Q1) : ce que les deux espaces en disent, drapeau levé (la
// migration en production depuis le 15/11/2026) et baissé (l'écran d'hier, joué tant que son code existe) ; la raison du
// refus confrontée à la fonction, et la migration à ses refus.
const RACINE = join(__dirname, '../..')
const FONCTION = readFileSync(join(RACINE, 'supabase/functions/plateforme-agreee/index.ts'), 'utf8')
const MIGRATION = readFileSync(join(RACINE, 'supabase/schema/20261115074709_auteur_des_connexions_plateformes.sql'), 'utf8')

describe('le drapeau de l’auteur des connexions', () => {
  it('est levé depuis que la migration est en base (15/11/2026), et la valeur par défaut le suit', () => {
    expect(AUTEUR_DES_CONNEXIONS_PREVU).toBe(true)
    expect(auteurDeLaConnexionDit({ ecrite_par_le_cabinet: true, ecrite_le: null }, 'cabinet')).toBe('le cabinet')
    expect(refusDeLAuteurDitAuClient(RAISON_CONNEXION_HORS_DU_CABINET)).toBe(refusDeLAuteurDitAuClient(RAISON_CONNEXION_HORS_DU_CABINET, true))
    // Le refus nommé de la fonction se dit au client à ses mots, pas par la phrase du serveur.
    expect(refusDitAuClient('La connexion à la plateforme n’a pas été enregistrée par le cabinet.', RAISON_CONNEXION_HORS_DU_CABINET))
      .toBe(refusDeLAuteurDitAuClient(RAISON_CONNEXION_HORS_DU_CABINET, true))
  })

  it('baissé (l’état d’avant) : rien ne se dit, ni dans la fiche ni dans le refus', () => {
    expect(auteurDeLaConnexionDit({ ecrite_par_le_cabinet: false, ecrite_le: null }, 'cabinet', false)).toBeNull()
    expect(auteurDeLaConnexionDit({ ecrite_par_le_cabinet: true, ecrite_le: '2026-11-13T09:00:00.000Z' }, 'client', false)).toBeNull()
    expect(refusDeLAuteurDitAuClient(RAISON_CONNEXION_HORS_DU_CABINET, false)).toBeNull()
    // Le refus de la fonction se dit alors par sa phrase, comme toute raison que l'écran ne nomme pas.
    expect(refusDitAuClient('La connexion à la plateforme n’a pas été enregistrée par le cabinet.', 'raison_que_l_ecran_ne_nomme_pas'))
      .toBe('Ta plateforme n’a pas pu être relevée : La connexion à la plateforme n’a pas été enregistrée par le cabinet.')
  })
})

describe('l’auteur non lu : la relève par un accès client fermée par la fonction d’aujourd’hui', () => {
  it('se dit au client, drapeau baissé comme levé, à ses mots, sans renvoyer à la phrase du serveur', () => {
    const dit = refusDeLAuteurDitAuClient(RAISON_AUTEUR_NON_LU)
    expect(dit).toMatch(/^La relève depuis ton espace n’est pas encore ouverte : .* Parles-en à ton cabinet\.$/)
    expect(refusDeLAuteurDitAuClient(RAISON_AUTEUR_NON_LU, true)).toBe(dit)
    expect(refusDitAuClient('La relève depuis l’espace client n’est pas encore ouverte.', RAISON_AUTEUR_NON_LU)).toBe(dit)
    expect(motsDuCabinet(dit ?? '')).toEqual([])
  })

  it('la raison est celle que la fonction nomme, une fois, dans la réception par le client', () => {
    expect(FONCTION.split(`raison: "${RAISON_AUTEUR_NON_LU}"`)).toHaveLength(2)
    const debut = FONCTION.indexOf('// ── DÉBUT RÉCEPTION PAR LE CLIENT')
    const fin = FONCTION.indexOf('// ── FIN RÉCEPTION PAR LE CLIENT')
    const ici = FONCTION.indexOf(`raison: "${RAISON_AUTEUR_NON_LU}"`)
    expect(ici > debut && ici < fin).toBe(true)
  })
})

describe('levé : la fiche de la plateforme et le refus de la relève', () => {
  it('écrite par le cabinet : son jour, aux mots de chaque espace ; jamais un compte', () => {
    const vue = { ecrite_par_le_cabinet: true, ecrite_le: '2026-11-13T09:00:00.000Z' }
    expect(auteurDeLaConnexionDit(vue, 'cabinet', true)).toBe('le cabinet, le 13/11/2026')
    expect(auteurDeLaConnexionDit(vue, 'client', true)).toBe('ton cabinet, le 13/11/2026')
    expect(auteurDeLaConnexionDit({ ecrite_par_le_cabinet: true, ecrite_le: null }, 'cabinet', true)).toBe('le cabinet')
  })

  it('pas par le cabinet : la relève depuis l’espace client y est fermée, dit à chacun', () => {
    const vue = { ecrite_par_le_cabinet: false, ecrite_le: null }
    expect(auteurDeLaConnexionDit(vue, 'cabinet', true)).toMatch(/^pas par le cabinet .*reste fermée tant que vous ne l’avez pas enregistrée vous-même$/)
    expect(auteurDeLaConnexionDit(vue, 'client', true)).toBe('pas par ton cabinet : « Relever ma plateforme » attend qu’il l’enregistre')
  })

  it('une vue qui ne porte pas l’auteur (la fonction d’avant) : rien ne se dit', () => {
    expect(auteurDeLaConnexionDit({}, 'cabinet', true)).toBeNull()
  })

  it('le refus nommé, et lui seul', () => {
    expect(refusDeLAuteurDitAuClient(RAISON_CONNEXION_HORS_DU_CABINET, true)).toMatch(/^La connexion à ta plateforme n’a pas été enregistrée par ton cabinet/)
    expect(refusDeLAuteurDitAuClient('sans_plateforme', true)).toBeNull()
    expect(refusDeLAuteurDitAuClient(null, true)).toBeNull()
  })
})

describe('les mots confrontés à la fonction et à la migration', () => {
  it('la raison est celle que la fonction nomme, une fois, dans la réception par le client', () => {
    expect(FONCTION.split(`raison: "${RAISON_CONNEXION_HORS_DU_CABINET}"`)).toHaveLength(2)
    const debut = FONCTION.indexOf('// ── DÉBUT RÉCEPTION PAR LE CLIENT')
    const fin = FONCTION.indexOf('// ── FIN RÉCEPTION PAR LE CLIENT')
    const ici = FONCTION.indexOf(`raison: "${RAISON_CONNEXION_HORS_DU_CABINET}"`)
    expect(ici > debut && ici < fin).toBe(true)
  })

  it('la fonction lit les deux colonnes que la migration pose, et appelle l’attestation qu’elle crée, sous ses paramètres', () => {
    expect(FONCTION).toContain('const COLONNES_DE_L_AUTEUR = ", ecrite_par, ecrite_le"')
    expect(MIGRATION).toContain('add column ecrite_par uuid,\n  add column ecrite_le timestamptz,')
    expect(MIGRATION).toContain('create function public.attester_connexion_plateforme(p_dossier_id uuid, p_version timestamptz)')
    expect(FONCTION).toContain('.rpc("attester_connexion_plateforme", { p_dossier_id: dossierId, p_version: ecrite.updated_at })')
  })

  it('l’attestation ne prend pas d’auteur en paramètre : la base le lit de la session', () => {
    const corps = MIGRATION.slice(indiceSql(MIGRATION, 'create function public.attester_connexion_plateforme'))
    expect(corps).toContain('set ecrite_par = auth.uid(), ecrite_le = pg_catalog.now()')
    expect(corps).toContain("raise exception 'Accès refusé à ce dossier.' using errcode = '42501';")
  })
})

// PLAT-AUTEUR-Q1 (A) : la ligne au-dessus de la relève du cabinet, sans rien refuser.
describe('la ligne de la connexion avant la relève (PLAT-AUTEUR-Q1)', () => {
  it('une connexion que le cabinet n’a pas écrite se dit, datée de sa dernière écriture', () => {
    expect(ligneDeLaConnexionAvantLaReleve({ ecrite_par_le_cabinet: false, ecrite_le: null, version: '2026-12-03' }))
      .toBe('Connexion réglée par le client le 03/12/2026 (ou avant que la base en retienne l’auteur) : la relève part par '
        + 'l’adresse qu’elle porte, que le cabinet n’a pas saisie.')
  })
  it('une version illisible ou absente ne se dit pas comme une date', () => {
    expect(ligneDeLaConnexionAvantLaReleve({ ecrite_par_le_cabinet: false, ecrite_le: null, version: 'v1' }))
      .toMatch(/^Connexion réglée par le client \(ou avant/)
    expect(ligneDeLaConnexionAvantLaReleve({ ecrite_par_le_cabinet: false, ecrite_le: null }))
      .toMatch(/^Connexion réglée par le client \(ou avant/)
  })
  it('écrite par le cabinet, l’auteur non lu, ou le drapeau baissé : rien', () => {
    expect(ligneDeLaConnexionAvantLaReleve({ ecrite_par_le_cabinet: true, ecrite_le: null, version: '2026-12-03' })).toBeNull()
    expect(ligneDeLaConnexionAvantLaReleve({ version: '2026-12-03' })).toBeNull()
    expect(ligneDeLaConnexionAvantLaReleve({ ecrite_par_le_cabinet: false, ecrite_le: null }, false)).toBeNull()
  })
})
