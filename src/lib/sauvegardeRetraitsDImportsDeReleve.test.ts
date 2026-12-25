import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { RETRAIT_D_UN_IMPORT_PREVU, TABLES_DU_RETRAIT_D_UN_IMPORT } from './retraitDUnImport'
import {
  auPlanAujourdHui, auPlanDuRetraitDUnImport, CHEMINS_DOSSIER, CHEMINS_DOSSIER_PREVUS, CLES_PRIMAIRES, CLES_PRIMAIRES_PREVUES,
  LIENS_GARDES, ORDRE_RESTAURATION, ORDRE_RESTAURATION_PREVU, planExportDossier, RELATIONS, RELATIONS_PREVUES,
  TABLES_AUTO_REFERENCEES_PAR_VAGUES, TABLES_AUTO_REFERENCEES_PAR_VAGUES_PREVUES, tablesSansChemin, violationsOrdre,
} from './sauvegarde'

// LA TRACE DES IMPORTS RETIRÉS AU PLAN DE SAUVEGARDE (IMPORT-COMPTE-Q1 (A)). Sa migration, `retrait_d_un_import_de_releve` (la
// préparée 128), n'est pas appliquée : tant que la base ne la porte pas, le plan effectif ne dit RIEN de sa table — une sauvegarde
// lirait une table absente et échouerait —, et le plan PRÉVU est déjà juste, confronté aux clés de la migration, pour que lever le
// drapeau suffise. Données FICTIVES.

const TABLES: readonly string[] = TABLES_DU_RETRAIT_D_UN_IMPORT
// La migration vit dans `supabase/preparees/` tant qu'elle n'est pas appliquée, puis dans l'export sous la version de sa ligne
// d'historique : on la cherche aux deux endroits, et elle n'est qu'à un.
const LA_MIGRATION = ['../../supabase/schema/', '../../supabase/preparees/'].map((d) => new URL(d, import.meta.url).pathname)
  .flatMap((d) => readdirSync(d).filter((n) => /^\d{14}_retrait_d_un_import_de_releve\.sql$/.test(n)).map((n) => d + n))
const MIGRATION = readFileSync(LA_MIGRATION[0], 'utf8')

/** Les clés étrangères de la table de la migration, à leur action : `colonne → parent (action)`. */
function clesDeLaTable(table: string): string[] {
  const corps = new RegExp(`create table public\\.${table} \\(([\\s\\S]*?)\\n\\);`, 'i').exec(MIGRATION)![1]
  return [...corps.matchAll(/^\s+([a-z_]+) uuid[^,\n]* references public\.([a-z_]+)\(id\)( on delete (cascade|set null))?/gm)]
    .map(([, colonne, parent, , action]) => `${colonne} → ${parent} (${action === 'cascade' ? 'cascade' : action === 'set null' ? 'met_a_null' : 'bloque'})`)
    .sort()
}

describe('le filtre du plan, côté retrait d’un import de relevé', () => {
  it('la migration est à un seul endroit', () => {
    expect(LA_MIGRATION).toHaveLength(1)
  })

  it('la table n’est au plan que le drapeau levé ; toute autre l’est toujours', () => {
    for (const table of TABLES) {
      expect(auPlanDuRetraitDUnImport(table, false), table).toBe(false)
      expect(auPlanDuRetraitDUnImport(table, true), table).toBe(true)
      expect(auPlanAujourdHui(table), table).toBe(RETRAIT_D_UN_IMPORT_PREVU)
    }
    for (const table of ['dossiers', 'controles_releves_bancaires', 'lignes_bancaires', 'comptes_bancaires']) {
      expect(auPlanDuRetraitDUnImport(table, false), table).toBe(true)
    }
  })

  it('drapeau baissé, le plan effectif ne nomme la table nulle part', () => {
    const nommees = new Set([
      ...RELATIONS.flatMap((r) => [r.enfant, r.parent]), ...ORDRE_RESTAURATION, ...Object.keys(CHEMINS_DOSSIER),
      ...TABLES_AUTO_REFERENCEES_PAR_VAGUES.map((a) => a.table), ...Object.keys(CLES_PRIMAIRES),
    ])
    for (const table of TABLES) expect(nommees.has(table), table).toBe(RETRAIT_D_UN_IMPORT_PREVU)
  })
})

describe('le plan prévu, trace des imports retirés comprise', () => {
  it('la table y entre une fois : l’ordre, le chemin direct ; ni vague ni clé à part', () => {
    for (const table of TABLES) {
      expect(ORDRE_RESTAURATION_PREVU.filter((t) => t === table), table).toHaveLength(1)
      expect(CHEMINS_DOSSIER_PREVUS[table], table).toEqual({ acces: 'direct' })
      expect(TABLES_AUTO_REFERENCEES_PAR_VAGUES_PREVUES.filter((a) => a.table === table), table).toEqual([])
      expect(Object.keys(CLES_PRIMAIRES_PREVUES), table).not.toContain(table)
    }
    // La clé commune (`id uuid primary key`) : rien à déclarer à part.
    expect(MIGRATION).toContain('  id uuid primary key default gen_random_uuid(),')
  })

  it('ses relations sont les clés étrangères de la migration, à leur action ; le compte n’en est pas une', () => {
    const siennes = RELATIONS_PREVUES.filter((r) => r.enfant === 'retraits_d_imports_de_releve')
      .map((r) => `${r.colonne} → ${r.parent} (${r.aLaSuppression})`).sort()
    expect(siennes).toEqual(clesDeLaTable('retraits_d_imports_de_releve'))
    expect(siennes).toEqual(['dossier_id → dossiers (cascade)'])
    expect(MIGRATION).toContain('  compte_bancaire_id uuid not null,\n')
    expect(RELATIONS_PREVUES.some((r) => r.parent === 'retraits_d_imports_de_releve')).toBe(false)
    expect(LIENS_GARDES.some((r) => r.enfant === 'retraits_d_imports_de_releve')).toBe(false)
  })

  it('après le dossier, juste avant `controles_releves_bancaires` ; l’ordre respecte toutes les dépendances', () => {
    const rang = (t: string) => ORDRE_RESTAURATION_PREVU.indexOf(t)
    expect(rang('dossiers')).toBeLessThan(rang('retraits_d_imports_de_releve'))
    expect(ORDRE_RESTAURATION_PREVU[rang('retraits_d_imports_de_releve') + 1]).toBe('controles_releves_bancaires')
    expect(violationsOrdre(ORDRE_RESTAURATION_PREVU, [...RELATIONS_PREVUES, ...LIENS_GARDES])).toEqual([])
    expect(tablesSansChemin(ORDRE_RESTAURATION_PREVU, CHEMINS_DOSSIER_PREVUS)).toEqual([])
    expect(planExportDossier(ORDRE_RESTAURATION_PREVU, CHEMINS_DOSSIER_PREVUS).map((e) => e.table)).toEqual(expect.arrayContaining([...TABLES]))
    // La restauration (l'insertion du super-administrateur) passe la garde de la trace : elle redonne ses lignes telles quelles.
    expect(MIGRATION).toContain("Le retrait d''un import ne s''écrit que par retirer_import_de_releve.")
    expect(MIGRATION).toMatch(/is_super_admin\(\)/)
  })

  it('un défaut planté se voit : la trace avant le dossier qu’elle cite', () => {
    const sans = ORDRE_RESTAURATION_PREVU.filter((t) => t !== 'retraits_d_imports_de_releve')
    const avant = sans.indexOf('dossiers')
    const plante = [...sans.slice(0, avant), 'retraits_d_imports_de_releve', ...sans.slice(avant)]
    expect(violationsOrdre(plante, [...RELATIONS_PREVUES, ...LIENS_GARDES]).length).toBeGreaterThan(0)
  })
})
