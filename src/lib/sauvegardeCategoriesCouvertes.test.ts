import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CATEGORIES_COUVERTES_PREVUES, TABLES_DES_CATEGORIES_COUVERTES } from './categoriesCouvertesEnBase'
import {
  auPlanAujourdHui, auPlanDesCategoriesCouvertes, CHEMINS_DOSSIER, CHEMINS_DOSSIER_PREVUS, CLES_PRIMAIRES, CLES_PRIMAIRES_PREVUES,
  LIENS_GARDES, ORDRE_RESTAURATION, ORDRE_RESTAURATION_PREVU, planExportDossier, RELATIONS, RELATIONS_PREVUES,
  TABLES_AUTO_REFERENCEES_PAR_VAGUES, TABLES_AUTO_REFERENCEES_PAR_VAGUES_PREVUES, tablesSansChemin, violationsOrdre,
} from './sauvegarde'

// LES CATÉGORIES COUVERTES PAR LES 2 % AU PLAN DE SAUVEGARDE (conception 67, § 6, point 2, MEDS3). Leur migration,
// `categories_couvertes_par_les_2_pourcent` (la préparée 36), est en production depuis le 08/12/2026 (304), son drapeau levé :
// le plan effectif porte sa table. Baissé, il n'en disait RIEN — une sauvegarde aurait lu une table absente et échoué —, l'état
// que rejoue `auPlanDesCategoriesCouvertes` sous ses deux valeurs ; le plan PRÉVU, confronté aux clés de la migration.

const TABLES: readonly string[] = TABLES_DES_CATEGORIES_COUVERTES
// La migration vit dans `supabase/preparees/` tant qu'elle n'est pas appliquée, puis dans l'export sous la version de sa ligne
// d'historique : on la cherche aux deux endroits, et elle n'est qu'à un.
const LA_MIGRATION = ['../../supabase/schema/', '../../supabase/preparees/'].map((d) => new URL(d, import.meta.url).pathname)
  .flatMap((d) => readdirSync(d).filter((n) => /^\d{14}_categories_couvertes_par_les_2_pourcent\.sql$/.test(n)).map((n) => d + n))
const MIGRATION = readFileSync(LA_MIGRATION[0], 'utf8')

/** Les clés étrangères de la table de la migration, à leur action : `colonne → parent (action)`. */
function clesDeLaTable(table: string): string[] {
  const corps = new RegExp(`create table public\\.${table} \\(([\\s\\S]*?)\\n\\);`, 'i').exec(MIGRATION)![1]
  return [...corps.matchAll(/^\s+([a-z_]+) uuid[^,\n]* references public\.([a-z_]+)\(id\)( on delete (cascade|set null))?/gm)]
    .map(([, colonne, parent, , action]) => `${colonne} → ${parent} (${action === 'cascade' ? 'cascade' : action === 'set null' ? 'met_a_null' : 'bloque'})`)
    .sort()
}

describe('le filtre du plan, côté catégories couvertes par les 2 %', () => {
  it('la migration se trouve à un seul endroit', () => {
    expect(LA_MIGRATION).toHaveLength(1)
  })

  it('la table n’est au plan que le drapeau levé ; toute autre l’est toujours', () => {
    for (const table of TABLES) {
      expect(auPlanDesCategoriesCouvertes(table, false), table).toBe(false)
      expect(auPlanDesCategoriesCouvertes(table, true), table).toBe(true)
      expect(auPlanAujourdHui(table), table).toBe(CATEGORIES_COUVERTES_PREVUES)
    }
    for (const table of ['dossiers', 'categories', 'deductions_du_medecin', 'documents_divers']) {
      expect(auPlanDesCategoriesCouvertes(table, false), table).toBe(true)
    }
  })

  it('le plan effectif ne nomme la table que le drapeau levé (baissé, nulle part)', () => {
    const nommees = new Set([
      ...RELATIONS.flatMap((r) => [r.enfant, r.parent]), ...ORDRE_RESTAURATION, ...Object.keys(CHEMINS_DOSSIER),
      ...TABLES_AUTO_REFERENCEES_PAR_VAGUES.map((a) => a.table), ...Object.keys(CLES_PRIMAIRES),
    ])
    for (const table of TABLES) expect(nommees.has(table), table).toBe(CATEGORIES_COUVERTES_PREVUES)
  })
})

describe('le plan prévu, catégories couvertes comprises', () => {
  it('la table y entre une fois : l’ordre, le chemin direct ; ni vague ni clé à part', () => {
    for (const table of TABLES) {
      expect(ORDRE_RESTAURATION_PREVU.filter((t) => t === table), table).toHaveLength(1)
      expect(CHEMINS_DOSSIER_PREVUS[table], table).toEqual({ acces: 'direct' })
      expect(TABLES_AUTO_REFERENCEES_PAR_VAGUES_PREVUES.filter((a) => a.table === table), table).toEqual([])
      expect(Object.keys(CLES_PRIMAIRES_PREVUES), table).not.toContain(table)
    }
    expect(MIGRATION).toContain('  id uuid primary key default gen_random_uuid(),')
  })

  it('ses relations sont les clés étrangères de la migration, à leur action', () => {
    const siennes = RELATIONS_PREVUES.filter((r) => r.enfant === 'categories_couvertes_par_les_2_pourcent')
      .map((r) => `${r.colonne} → ${r.parent} (${r.aLaSuppression})`).sort()
    expect(siennes).toEqual(clesDeLaTable('categories_couvertes_par_les_2_pourcent'))
    expect(siennes).toEqual(['categorie_id → categories (cascade)', 'dossier_id → dossiers (cascade)'])
    expect(RELATIONS_PREVUES.some((r) => r.parent === 'categories_couvertes_par_les_2_pourcent')).toBe(false)
    expect(LIENS_GARDES.some((r) => r.enfant === 'categories_couvertes_par_les_2_pourcent')).toBe(false)
  })

  it('après le dossier et les catégories, juste avant `documents_divers` ; l’ordre respecte toutes les dépendances', () => {
    const rang = (t: string) => ORDRE_RESTAURATION_PREVU.indexOf(t)
    const table = 'categories_couvertes_par_les_2_pourcent'
    expect(rang('dossiers')).toBeLessThan(rang(table))
    expect(rang('categories')).toBeLessThan(rang(table))
    // L'ancre de son bloc dans restauration.sql : la table qui la suit, qu'aucun autre bloc ne déplace.
    expect(ORDRE_RESTAURATION_PREVU[rang(table) + 1]).toBe('documents_divers')
    // Celle des déductions du médecin reste juste avant `volet_social_pamc`.
    expect(ORDRE_RESTAURATION_PREVU[rang('deductions_du_medecin') + 1]).toBe('volet_social_pamc')
    expect(violationsOrdre(ORDRE_RESTAURATION_PREVU, [...RELATIONS_PREVUES, ...LIENS_GARDES])).toEqual([])
    expect(tablesSansChemin(ORDRE_RESTAURATION_PREVU, CHEMINS_DOSSIER_PREVUS)).toEqual([])
    expect(planExportDossier(ORDRE_RESTAURATION_PREVU, CHEMINS_DOSSIER_PREVUS).map((e) => e.table)).toEqual(expect.arrayContaining([...TABLES]))
  })

  it('un défaut planté se voit : la marque avant la catégorie qu’elle cite', () => {
    const table = 'categories_couvertes_par_les_2_pourcent'
    const sans = ORDRE_RESTAURATION_PREVU.filter((t) => t !== table)
    const avant = sans.indexOf('categories')
    const plante = [...sans.slice(0, avant), table, ...sans.slice(avant)]
    expect(violationsOrdre(plante, [...RELATIONS_PREVUES, ...LIENS_GARDES]).length).toBeGreaterThan(0)
  })
})
