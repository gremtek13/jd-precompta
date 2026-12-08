import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { NATURES_ET_SEUILS_PROPRES_PREVUS, TABLES_DES_NATURES_ET_SEUILS_PROPRES } from './franchiseParNature'
import {
  auPlanAujourdHui, auPlanDesNaturesDeRecette, CHEMINS_DOSSIER, CHEMINS_DOSSIER_PREVUS, clePrimaire, CLES_PRIMAIRES,
  CLES_PRIMAIRES_PREVUES, LIENS_GARDES, ORDRE_RESTAURATION, ORDRE_RESTAURATION_PREVU, planExportDossier, RELATIONS,
  RELATIONS_PREVUES, TABLES_AUTO_REFERENCEES_PAR_VAGUES, TABLES_AUTO_REFERENCEES_PAR_VAGUES_PREVUES, tablesSansChemin,
  violationsOrdre,
} from './sauvegarde'

// LA CASE « PROFESSION À SEUILS PROPRES » ET LES NATURES DE RECETTE AU PLAN DE SAUVEGARDE (TVA4-Q1 (A), TVA3-Q1 (A)). Leur
// migration, `natures_de_recette_et_seuils_propres` (la préparée 39), n'est pas appliquée : tant que la base ne la porte pas, le
// plan effectif ne dit RIEN de ses deux tables — une sauvegarde lirait une table absente et échouerait —, et le plan PRÉVU est déjà
// juste, confronté aux clés de la migration, pour que lever le drapeau suffise.

const TABLES: readonly string[] = TABLES_DES_NATURES_ET_SEUILS_PROPRES
// La migration vit dans `supabase/preparees/` tant qu'elle n'est pas appliquée, puis dans l'export sous la version de sa ligne
// d'historique : on la cherche aux deux endroits, et elle n'est qu'à un.
const LA_MIGRATION = ['../../supabase/schema/', '../../supabase/preparees/'].map((d) => new URL(d, import.meta.url).pathname)
  .flatMap((d) => readdirSync(d).filter((n) => /^\d{14}_natures_de_recette_et_seuils_propres\.sql$/.test(n)).map((n) => d + n))
const MIGRATION = readFileSync(LA_MIGRATION[0], 'utf8')

/** Le corps d'une table de la migration. */
function corpsDeLaTable(table: string): string {
  return new RegExp(`create table public\\.${table} \\(([\\s\\S]*?)\\n\\);`, 'i').exec(MIGRATION)![1]
}

/** Les clés étrangères d'une table de la migration, à leur action : `colonne → parent (action)`. */
function clesDeLaTable(table: string): string[] {
  return [...corpsDeLaTable(table).matchAll(/^\s+([a-z_]+) uuid[^,\n]* references public\.([a-z_]+)\(id\)( on delete (cascade|set null))?/gm)]
    .map(([, colonne, parent, , action]) => `${colonne} → ${parent} (${action === 'cascade' ? 'cascade' : action === 'set null' ? 'met_a_null' : 'bloque'})`)
    .sort()
}

describe('le filtre du plan, côté natures de recette', () => {
  it('la migration se trouve à un seul endroit', () => {
    expect(LA_MIGRATION).toHaveLength(1)
  })

  it('les deux tables ne sont au plan que le drapeau levé ; toute autre l’est toujours', () => {
    for (const table of TABLES) {
      expect(auPlanDesNaturesDeRecette(table, false), table).toBe(false)
      expect(auPlanDesNaturesDeRecette(table, true), table).toBe(true)
      expect(auPlanAujourdHui(table), table).toBe(NATURES_ET_SEUILS_PROPRES_PREVUS)
    }
    for (const table of ['dossiers', 'categories', 'categories_couvertes_par_les_2_pourcent', 'sous_dossiers']) {
      expect(auPlanDesNaturesDeRecette(table, false), table).toBe(true)
    }
  })

  it('drapeau baissé, le plan effectif ne nomme les tables nulle part, et la case garde la clé commune', () => {
    const nommees = new Set([
      ...RELATIONS.flatMap((r) => [r.enfant, r.parent]), ...ORDRE_RESTAURATION, ...Object.keys(CHEMINS_DOSSIER),
      ...TABLES_AUTO_REFERENCEES_PAR_VAGUES.map((a) => a.table), ...Object.keys(CLES_PRIMAIRES),
    ])
    for (const table of TABLES) expect(nommees.has(table), table).toBe(NATURES_ET_SEUILS_PROPRES_PREVUS)
    expect(clePrimaire('professions_a_seuils_propres')).toEqual(NATURES_ET_SEUILS_PROPRES_PREVUS ? ['dossier_id'] : ['id'])
  })
})

describe('le plan prévu, natures de recette comprises', () => {
  it('chaque table y entre une fois : l’ordre, le chemin direct ; aucune vague ; la case sous la clé de son dossier', () => {
    for (const table of TABLES) {
      expect(ORDRE_RESTAURATION_PREVU.filter((t) => t === table), table).toHaveLength(1)
      expect(CHEMINS_DOSSIER_PREVUS[table], table).toEqual({ acces: 'direct' })
      expect(TABLES_AUTO_REFERENCEES_PAR_VAGUES_PREVUES.filter((a) => a.table === table), table).toEqual([])
    }
    // Les clés de la migration : le dossier pour la case (sa ligne EST la case), `id` pour les natures.
    expect(corpsDeLaTable('professions_a_seuils_propres')).toMatch(/^\s+dossier_id uuid primary key references public\.dossiers\(id\) on delete cascade,$/m)
    expect(CLES_PRIMAIRES_PREVUES.professions_a_seuils_propres).toEqual(['dossier_id'])
    expect(corpsDeLaTable('natures_de_recette_pour_la_franchise')).toContain('  id uuid primary key default gen_random_uuid(),')
    expect(Object.keys(CLES_PRIMAIRES_PREVUES)).not.toContain('natures_de_recette_pour_la_franchise')
  })

  it('leurs relations sont les clés étrangères de la migration, à leur action', () => {
    for (const table of TABLES) {
      const siennes = RELATIONS_PREVUES.filter((r) => r.enfant === table).map((r) => `${r.colonne} → ${r.parent} (${r.aLaSuppression})`).sort()
      expect(siennes, table).toEqual(clesDeLaTable(table))
      expect(RELATIONS_PREVUES.some((r) => r.parent === table), table).toBe(false)
      expect(LIENS_GARDES.some((r) => r.enfant === table), table).toBe(false)
    }
    expect(clesDeLaTable('professions_a_seuils_propres')).toEqual(['dossier_id → dossiers (cascade)'])
    expect(clesDeLaTable('natures_de_recette_pour_la_franchise')).toEqual(['categorie_id → categories (cascade)', 'dossier_id → dossiers (cascade)'])
  })

  it('après le dossier et les catégories, la case puis les natures, juste avant `sous_dossiers` ; l’ordre respecte toutes les dépendances', () => {
    const rang = (t: string) => ORDRE_RESTAURATION_PREVU.indexOf(t)
    for (const table of TABLES) {
      expect(rang('dossiers'), table).toBeLessThan(rang(table))
      expect(rang('categories'), table).toBeLessThan(rang(table))
    }
    // L'ancre de leur bloc dans restauration.sql : la table qui les suit, qu'aucun autre bloc ne déplace.
    expect(ORDRE_RESTAURATION_PREVU.slice(rang('sous_dossiers') - 2, rang('sous_dossiers'))).toEqual([...TABLES])
    expect(violationsOrdre(ORDRE_RESTAURATION_PREVU, [...RELATIONS_PREVUES, ...LIENS_GARDES])).toEqual([])
    expect(tablesSansChemin(ORDRE_RESTAURATION_PREVU, CHEMINS_DOSSIER_PREVUS)).toEqual([])
    expect(planExportDossier(ORDRE_RESTAURATION_PREVU, CHEMINS_DOSSIER_PREVUS).map((e) => e.table)).toEqual(expect.arrayContaining([...TABLES]))
  })

  it('un défaut planté se voit : la nature avant la catégorie qu’elle cite', () => {
    const table = 'natures_de_recette_pour_la_franchise'
    const sans = ORDRE_RESTAURATION_PREVU.filter((t) => t !== table)
    const avant = sans.indexOf('categories')
    const plante = [...sans.slice(0, avant), table, ...sans.slice(avant)]
    expect(violationsOrdre(plante, [...RELATIONS_PREVUES, ...LIENS_GARDES]).length).toBeGreaterThan(0)
  })
})
