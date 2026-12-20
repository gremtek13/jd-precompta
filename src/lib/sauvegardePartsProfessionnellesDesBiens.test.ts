import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PART_PROFESSIONNELLE_DES_BIENS_PREVUE, TABLES_DES_PARTS_PROFESSIONNELLES } from './partProfessionnelleDesBiens'
import {
  auPlanAujourdHui, auPlanDesPartsProfessionnelles, CHEMINS_DOSSIER, CHEMINS_DOSSIER_PREVUS, CLES_PRIMAIRES, CLES_PRIMAIRES_PREVUES,
  LIENS_GARDES, ORDRE_RESTAURATION, ORDRE_RESTAURATION_PREVU, planExportDossier, RELATIONS, RELATIONS_PREVUES,
  TABLES_AUTO_REFERENCEES_PAR_VAGUES, TABLES_AUTO_REFERENCEES_PAR_VAGUES_PREVUES, tablesSansChemin, violationsOrdre,
} from './sauvegarde'

// LES PARTS PROFESSIONNELLES DES BIENS AU PLAN DE SAUVEGARDE (conception 71, § 5). Leur migration, `part_professionnelle_des_biens`
// (la préparée 65), n'est pas appliquée : tant que la base ne la porte pas, le plan effectif ne dit RIEN de sa table — une
// sauvegarde lirait une table absente et échouerait —, et le plan PRÉVU est déjà juste, confronté aux clés de la migration, pour
// que lever le drapeau suffise.

const TABLES: readonly string[] = TABLES_DES_PARTS_PROFESSIONNELLES
const TABLE = 'parts_professionnelles_des_biens'
// La migration vit dans `supabase/preparees/` tant qu'elle n'est pas appliquée, puis dans l'export sous la version de sa ligne
// d'historique : on la cherche aux deux endroits, et elle n'est qu'à un.
const LA_MIGRATION = ['../../supabase/schema/', '../../supabase/preparees/'].map((d) => new URL(d, import.meta.url).pathname)
  .flatMap((d) => readdirSync(d).filter((n) => /^\d{14}_part_professionnelle_des_biens\.sql$/.test(n)).map((n) => d + n))
const MIGRATION = readFileSync(LA_MIGRATION[0], 'utf8')

/** Les clés étrangères de la table de la migration, à leur action : `colonne → parent (action)`. */
function clesDeLaTable(table: string): string[] {
  const corps = new RegExp(`create table public\\.${table} \\(([\\s\\S]*?)\\n\\);`, 'i').exec(MIGRATION)![1]
  return [...corps.matchAll(/^\s+([a-z_]+) uuid[^,\n]* references public\.([a-z_]+)\(id\)( on delete (cascade|set null))?/gim)]
    .map(([, colonne, parent, , action]) => `${colonne} → ${parent} (${action === 'cascade' ? 'cascade' : action === 'set null' ? 'met_a_null' : 'bloque'})`)
    .sort()
}

describe('le filtre du plan, côté parts professionnelles des biens', () => {
  it('la migration est à un seul endroit', () => {
    expect(LA_MIGRATION).toHaveLength(1)
  })

  it('la table n’est au plan que le drapeau levé ; toute autre l’est toujours', () => {
    expect(TABLES).toEqual([TABLE])
    for (const table of TABLES) {
      expect(auPlanDesPartsProfessionnelles(table, false), table).toBe(false)
      expect(auPlanDesPartsProfessionnelles(table, true), table).toBe(true)
      expect(auPlanAujourdHui(table), table).toBe(PART_PROFESSIONNELLE_DES_BIENS_PREVUE)
    }
    for (const table of ['dossiers', 'immobilisations', 'vehicules_au_reel', 'exercices_valides']) {
      expect(auPlanDesPartsProfessionnelles(table, false), table).toBe(true)
    }
  })

  it('drapeau baissé, le plan effectif ne nomme la table nulle part', () => {
    const nommees = new Set([
      ...RELATIONS.flatMap((r) => [r.enfant, r.parent]), ...ORDRE_RESTAURATION, ...Object.keys(CHEMINS_DOSSIER),
      ...TABLES_AUTO_REFERENCEES_PAR_VAGUES.map((a) => a.table), ...Object.keys(CLES_PRIMAIRES),
    ])
    for (const table of TABLES) expect(nommees.has(table), table).toBe(PART_PROFESSIONNELLE_DES_BIENS_PREVUE)
  })
})

describe('le plan prévu, parts professionnelles des biens comprises', () => {
  it('la table y entre une fois : l’ordre, le chemin direct ; ni vague ni clé à part', () => {
    for (const table of TABLES) {
      expect(ORDRE_RESTAURATION_PREVU.filter((t) => t === table), table).toHaveLength(1)
      expect(CHEMINS_DOSSIER_PREVUS[table], table).toEqual({ acces: 'direct' })
      expect(TABLES_AUTO_REFERENCEES_PAR_VAGUES_PREVUES.filter((a) => a.table === table), table).toEqual([])
      expect(Object.keys(CLES_PRIMAIRES_PREVUES), table).not.toContain(table)
    }
  })

  it('ses relations sont les clés étrangères de la migration, à leur action', () => {
    const siennes = RELATIONS_PREVUES.filter((r) => r.enfant === TABLE).map((r) => `${r.colonne} → ${r.parent} (${r.aLaSuppression})`).sort()
    expect(siennes).toEqual(clesDeLaTable(TABLE))
    expect(siennes).toEqual(['dossier_id → dossiers (cascade)', 'immobilisation_id → immobilisations (cascade)'])
    expect(RELATIONS_PREVUES.some((r) => r.parent === TABLE)).toBe(false)
    expect(LIENS_GARDES.some((r) => r.enfant === TABLE)).toBe(false)
  })

  it('après le bien et sa sortie, juste avant `vehicules_au_reel`, avant les exercices validés ; l’ordre respecte toutes les dépendances', () => {
    const rang = (t: string) => ORDRE_RESTAURATION_PREVU.indexOf(t)
    expect(rang('immobilisations')).toBeLessThan(rang(TABLE))
    expect(rang('sorties_d_immobilisations')).toBeLessThan(rang(TABLE))
    // L'ancre de son bloc dans restauration.sql : la table qui la suit.
    expect(ORDRE_RESTAURATION_PREVU[rang(TABLE) + 1]).toBe('vehicules_au_reel')
    expect(rang(TABLE)).toBeLessThan(rang('exercices_valides'))
    expect(violationsOrdre(ORDRE_RESTAURATION_PREVU, [...RELATIONS_PREVUES, ...LIENS_GARDES])).toEqual([])
    expect(tablesSansChemin(ORDRE_RESTAURATION_PREVU, CHEMINS_DOSSIER_PREVUS)).toEqual([])
    expect(planExportDossier(ORDRE_RESTAURATION_PREVU, CHEMINS_DOSSIER_PREVUS).map((e) => e.table)).toEqual(expect.arrayContaining([...TABLES]))
    // La garde le dit : une part au plus tard à la frontière ne se pose plus.
    expect(MIGRATION).toContain("raise exception '% : la part professionnelle d''un bien ne s''y pose plus.'")
  })

  it('un défaut planté se voit : la part avant le bien qu’elle cite', () => {
    const sans = ORDRE_RESTAURATION_PREVU.filter((t) => t !== TABLE)
    const avant = sans.indexOf('immobilisations')
    const plante = [...sans.slice(0, avant), TABLE, ...sans.slice(avant)]
    expect(violationsOrdre(plante, [...RELATIONS_PREVUES, ...LIENS_GARDES]).length).toBeGreaterThan(0)
  })
})
