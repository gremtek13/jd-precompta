import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  AFFECTATIONS_HORS_PERIMETRE, AVIS_APRES_LA_SAUVEGARDE, AVIS_AVANT_LA_SAUVEGARDE, AVIS_A_LA_RESTAURATION, affectationsNonPortees,
  auteurDeLaSauvegarde, marqueDesAffectations,
} from './affectationsHorsDeLaSauvegarde'

const RACINE = resolve(__dirname, '../..')

describe('les affectations des membres, hors d’une sauvegarde faite par un membre de l’équipe', () => {
  it('l’auteur vient du rôle : le chef ou le super-administrateur lisent les affectations, un membre non', () => {
    expect(auteurDeLaSauvegarde({ estChef: true, isSuperAdmin: false })).toBe('chef_ou_super_administrateur')
    expect(auteurDeLaSauvegarde({ estChef: false, isSuperAdmin: true })).toBe('chef_ou_super_administrateur')
    expect(auteurDeLaSauvegarde({ estChef: true, isSuperAdmin: true })).toBe('chef_ou_super_administrateur')
    expect(auteurDeLaSauvegarde({ estChef: false, isSuperAdmin: false })).toBe('membre_de_l_equipe')
  })

  it('la marque : posée pour un membre seul, relue par sa seule valeur ; un manifeste d’avant ne la porte pas', () => {
    expect(marqueDesAffectations('membre_de_l_equipe')).toEqual({ affectationsDesMembres: 'non_portees' })
    expect(marqueDesAffectations('chef_ou_super_administrateur')).toEqual({})
    expect(affectationsNonPortees({ affectationsDesMembres: 'non_portees' })).toBe(true)
    expect(affectationsNonPortees({})).toBe(false)
    expect(affectationsNonPortees({ affectationsDesMembres: 'autre' })).toBe(false)
  })

  it('les mots : la table nommée, le chef et l’écran « Équipe » ; le cabinet vouvoyé avant le clic', () => {
    expect(AFFECTATIONS_HORS_PERIMETRE).toContain('`dossier_assignations`')
    for (const phrase of [AFFECTATIONS_HORS_PERIMETRE, AVIS_APRES_LA_SAUVEGARDE, AVIS_AVANT_LA_SAUVEGARDE, AVIS_A_LA_RESTAURATION]) {
      expect(phrase).toContain('dans Équipe')
    }
    expect(AVIS_AVANT_LA_SAUVEGARDE).toMatch(/^Vous n’êtes pas chef du cabinet/)
    expect(AVIS_A_LA_RESTAURATION).toMatch(/^Les affectations des membres ne seront pas restaurées/)
  })

  it('la policy qui fonde la règle : la table ne s’ouvre qu’au chef du cabinet du dossier', () => {
    const migration = readFileSync(resolve(RACINE, 'supabase/schema/20260907171225_hierarchie_comptables.sql'), 'utf8')
    expect(migration).toMatch(/create policy dossier_assignations_all on public\.dossier_assignations for all\s+using \(est_chef_du_cabinet\(/i)
  })

  it('l’onglet passe le rôle d’AuthContext, jamais un compte de lignes', () => {
    const onglet = readFileSync(resolve(RACINE, 'src/pages/dossier/InformationsTab.tsx'), 'utf8')
    expect(onglet).toContain('auteur={auteurDeLaSauvegarde({ estChef, isSuperAdmin })}')
  })
})
