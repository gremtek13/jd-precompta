import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { RECETTES_D_AVANT_LA_REPRISE_PREVUES, TABLES_DES_RECETTES_D_AVANT_LA_REPRISE } from './recettesDAvantLaReprise'
import {
  auPlanAujourdHui, auPlanDesRecettesDAvantLaReprise, CHEMINS_DOSSIER, CHEMINS_DOSSIER_PREVUS, CLES_PRIMAIRES, CLES_PRIMAIRES_PREVUES,
  LIENS_GARDES, ORDRE_RESTAURATION, ORDRE_RESTAURATION_PREVU, planExportDossier, RELATIONS, RELATIONS_PREVUES,
  TABLES_AUTO_REFERENCEES_PAR_VAGUES, TABLES_AUTO_REFERENCEES_PAR_VAGUES_PREVUES, tablesSansChemin, violationsOrdre,
} from './sauvegarde'

// LES RECETTES D'AVANT LA REPRISE AU PLAN DE SAUVEGARDE (SORTIE151-Q1 (A)). Leur migration, `recettes_d_avant_la_reprise` (la
// préparée 68), n'est pas appliquée : tant que la base ne la porte pas, le plan effectif ne dit RIEN de sa table — une sauvegarde
// lirait une table absente et échouerait —, et le plan PRÉVU est déjà juste, confronté aux clés de la migration, pour que lever le
// drapeau suffise. Données FICTIVES.

const TABLES: readonly string[] = TABLES_DES_RECETTES_D_AVANT_LA_REPRISE
// La migration vit dans `supabase/preparees/` tant qu'elle n'est pas appliquée, puis dans l'export sous la version de sa ligne
// d'historique : on la cherche aux deux endroits, et elle n'est qu'à un.
const LA_MIGRATION = ['../../supabase/schema/', '../../supabase/preparees/'].map((d) => new URL(d, import.meta.url).pathname)
  .flatMap((d) => readdirSync(d).filter((n) => /^\d{14}_recettes_d_avant_la_reprise\.sql$/.test(n)).map((n) => d + n))
const MIGRATION = readFileSync(LA_MIGRATION[0], 'utf8')

/** Les clés étrangères de la table de la migration, à leur action : `colonne → parent (action)`. */
function clesDeLaTable(table: string): string[] {
  const corps = new RegExp(`create table public\\.${table} \\(([\\s\\S]*?)\\n\\);`, 'i').exec(MIGRATION)![1]
  return [...corps.matchAll(/^\s+([a-z_]+) uuid[^,\n]* references public\.([a-z_]+)\(id\)( on delete (cascade|set null))?/gm)]
    .map(([, colonne, parent, , action]) => `${colonne} → ${parent} (${action === 'cascade' ? 'cascade' : action === 'set null' ? 'met_a_null' : 'bloque'})`)
    .sort()
}

describe('le filtre du plan, côté recettes d’avant la reprise', () => {
  it('la migration est à un seul endroit', () => {
    expect(LA_MIGRATION).toHaveLength(1)
  })

  it('la table n’est au plan que le drapeau levé ; toute autre l’est toujours', () => {
    for (const table of TABLES) {
      expect(auPlanDesRecettesDAvantLaReprise(table, false), table).toBe(false)
      expect(auPlanDesRecettesDAvantLaReprise(table, true), table).toBe(true)
      expect(auPlanAujourdHui(table), table).toBe(RECETTES_D_AVANT_LA_REPRISE_PREVUES)
    }
    for (const table of ['dossiers', 'debuts_d_activite', 'saisies_2035', 'exercices_valides']) {
      expect(auPlanDesRecettesDAvantLaReprise(table, false), table).toBe(true)
    }
  })

  it('drapeau baissé, le plan effectif ne nomme la table nulle part', () => {
    const nommees = new Set([
      ...RELATIONS.flatMap((r) => [r.enfant, r.parent]), ...ORDRE_RESTAURATION, ...Object.keys(CHEMINS_DOSSIER),
      ...TABLES_AUTO_REFERENCEES_PAR_VAGUES.map((a) => a.table), ...Object.keys(CLES_PRIMAIRES),
    ])
    for (const table of TABLES) expect(nommees.has(table), table).toBe(RECETTES_D_AVANT_LA_REPRISE_PREVUES)
  })
})

describe('le plan prévu, recettes d’avant la reprise comprises', () => {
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

  it('ses relations sont les clés étrangères de la migration, à leur action', () => {
    const siennes = RELATIONS_PREVUES.filter((r) => r.enfant === 'recettes_d_avant_la_reprise')
      .map((r) => `${r.colonne} → ${r.parent} (${r.aLaSuppression})`).sort()
    expect(siennes).toEqual(clesDeLaTable('recettes_d_avant_la_reprise'))
    expect(siennes).toEqual(['dossier_id → dossiers (cascade)'])
    expect(RELATIONS_PREVUES.some((r) => r.parent === 'recettes_d_avant_la_reprise')).toBe(false)
    expect(LIENS_GARDES.some((r) => r.enfant === 'recettes_d_avant_la_reprise')).toBe(false)
  })

  it('après le dossier, juste avant `debuts_d_activite`, avant les exercices validés ; l’ordre respecte toutes les dépendances', () => {
    const rang = (t: string) => ORDRE_RESTAURATION_PREVU.indexOf(t)
    expect(rang('dossiers')).toBeLessThan(rang('recettes_d_avant_la_reprise'))
    // L'ancre de son bloc dans restauration.sql : la table qui la suit, qu'aucun autre bloc ne déplace.
    expect(ORDRE_RESTAURATION_PREVU[rang('recettes_d_avant_la_reprise') + 1]).toBe('debuts_d_activite')
    expect(rang('recettes_d_avant_la_reprise')).toBeLessThan(rang('exercices_valides'))
    expect(violationsOrdre(ORDRE_RESTAURATION_PREVU, [...RELATIONS_PREVUES, ...LIENS_GARDES])).toEqual([])
    expect(tablesSansChemin(ORDRE_RESTAURATION_PREVU, CHEMINS_DOSSIER_PREVUS)).toEqual([])
    expect(planExportDossier(ORDRE_RESTAURATION_PREVU, CHEMINS_DOSSIER_PREVUS).map((e) => e.table)).toEqual(expect.arrayContaining([...TABLES]))
    // La garde le dit : une ligne dont les deux exercices qui la lisent sont validés ne se pose plus — d'où son rang avant eux.
    expect(MIGRATION).toContain("raise exception 'Les recettes de % ne se saisissent plus : les exercices % et %, les seuls qui les lisent, sont validés.'")
    // Et la restauration (l'insertion du super-administrateur) passe les refus de l'année : elle redonne ses lignes telles quelles.
    expect(MIGRATION).toContain("v_restauration := tg_op = 'INSERT' and public.is_super_admin();")
    expect(MIGRATION).toContain('  if not v_restauration then\n    select d.premiere_annee_tenue into v_premiere')
  })

  it('un défaut planté se voit : la ligne avant le dossier qu’elle cite', () => {
    const sans = ORDRE_RESTAURATION_PREVU.filter((t) => t !== 'recettes_d_avant_la_reprise')
    const avant = sans.indexOf('dossiers')
    const plante = [...sans.slice(0, avant), 'recettes_d_avant_la_reprise', ...sans.slice(avant)]
    expect(violationsOrdre(plante, [...RELATIONS_PREVUES, ...LIENS_GARDES]).length).toBeGreaterThan(0)
  })
})
