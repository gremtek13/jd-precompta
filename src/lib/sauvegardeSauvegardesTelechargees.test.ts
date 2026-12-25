import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SAUVEGARDES_TELECHARGEES_PREVUES, TABLES_DES_SAUVEGARDES_TELECHARGEES } from './sauvegardesTelechargees'
import {
  auPlanAujourdHui,
  auPlanDesSauvegardesTelechargees,
  CHEMINS_DOSSIER,
  CHEMINS_DOSSIER_PREVUS,
  CLES_PRIMAIRES,
  ORDRE_RESTAURATION,
  ORDRE_RESTAURATION_PREVU,
  RELATIONS,
  RELATIONS_PREVUES,
  TABLES_AUTO_REFERENCEES_PAR_VAGUES_PREVUES,
} from './sauvegarde'

// LES SAUVEGARDES TÉLÉCHARGÉES AU PLAN DE SAUVEGARDE (SAUVQ1-Q1 (A)). Leur migration, `sauvegardes_telechargees`, est en
// production depuis le 29/11/2026 (269) : le drapeau levé, le plan effectif nomme la table ; baissé (son retour), il ne la nomme
// plus. Une table HORS de l'export d'un dossier, comme l'en-tête de la migration le dit : une sauvegarde ne porte pas sa propre
// trace, et un dossier restauré repart sans elle.

const TABLE = 'sauvegardes_telechargees'
const MIGRATION = readFileSync(
  new URL('../../supabase/schema/20261129140356_sauvegardes_telechargees.sql', import.meta.url), 'utf8')

describe('le filtre du plan, côté sauvegardes téléchargées', () => {
  it('la table n’est au plan que le drapeau levé ; toute autre l’est toujours', () => {
    expect(TABLES_DES_SAUVEGARDES_TELECHARGEES).toEqual([TABLE])
    expect(auPlanDesSauvegardesTelechargees(TABLE, false)).toBe(false)
    expect(auPlanDesSauvegardesTelechargees(TABLE, true)).toBe(true)
    for (const table of ['cabinets', 'dossiers', 'consommations_de_l_assistant', 'copies_des_fichiers']) {
      expect(auPlanDesSauvegardesTelechargees(table, false), table).toBe(true)
    }
    expect(SAUVEGARDES_TELECHARGEES_PREVUES).toBe(true)
    expect(auPlanAujourdHui(TABLE)).toBe(SAUVEGARDES_TELECHARGEES_PREVUES)
  })

  it('le drapeau levé, le plan effectif nomme la table partout où le plan prévu la nomme', () => {
    const nommees = new Set([
      ...RELATIONS.flatMap((r) => [r.enfant, r.parent]), ...ORDRE_RESTAURATION, ...Object.keys(CHEMINS_DOSSIER),
    ])
    expect(nommees.has(TABLE)).toBe(SAUVEGARDES_TELECHARGEES_PREVUES)
    // La clé commune, `id` : la table n'a pas d'entrée propre.
    expect(Object.keys(CLES_PRIMAIRES)).not.toContain(TABLE)
  })
})

describe('le plan prévu, sauvegardes téléchargées comprises', () => {
  it('une table du cabinet : après son dossier, hors de l’export d’un dossier, la clé commune, sa relation, aucune vague', () => {
    const rang = ORDRE_RESTAURATION_PREVU.indexOf(TABLE)
    expect(ORDRE_RESTAURATION_PREVU.slice(rang - 1, rang + 2)).toEqual(['consommations_de_l_assistant', TABLE, 'retraits_d_imports_de_releve'])
    // La trace des imports retirés (IMPORT-COMPTE-Q1, la préparée 128) précède les contrôles de relevé depuis le 25/12/2026.
    expect(ORDRE_RESTAURATION_PREVU[rang + 2]).toBe('controles_releves_bancaires')
    expect(ORDRE_RESTAURATION_PREVU.indexOf('dossiers')).toBeLessThan(rang)
    expect(CHEMINS_DOSSIER_PREVUS[TABLE]).toEqual({ acces: 'cabinet' })
    expect(RELATIONS_PREVUES.filter((r) => r.enfant === TABLE || r.parent === TABLE)).toEqual([
      { enfant: TABLE, parent: 'dossiers', colonne: 'dossier_id', aLaSuppression: 'cascade' },
    ])
    expect(TABLES_AUTO_REFERENCEES_PAR_VAGUES_PREVUES.some((a) => a.table === TABLE)).toBe(false)
  })

  it('le plan redit la migration : le dossier en cascade, l’auteur sans clé étrangère, la clé `id`', () => {
    const corps = /create table public\.sauvegardes_telechargees \(([\s\S]*?)\n\);/i.exec(MIGRATION)?.[1] ?? ''
    expect(corps).toMatch(/id uuid primary key default gen_random_uuid\(\),/)
    expect(corps).toMatch(/dossier_id uuid not null references public\.dossiers \(id\) on delete cascade,/)
    expect(corps).toMatch(/faite_par uuid not null,/)
    expect([...corps.matchAll(/references public\.(\w+)/g)].map((m) => m[1])).toEqual(['dossiers'])
    // L'en-tête dit la place choisie : hors de la sauvegarde d'un dossier.
    expect(MIGRATION).toContain("hors de la sauvegarde d'un dossier (`acces: 'cabinet'`, src/lib/sauvegarde.ts)")
  })
})
