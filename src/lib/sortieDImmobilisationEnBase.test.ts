import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REFUS_DE_LA_GARDE_DES_SORTIES, SORTIE_D_IMMOBILISATION_PREVUE } from './sortieDImmobilisationEnBase'

// LA SORTIE D'UNE IMMOBILISATION, EN BASE (conception 63) : le drapeau, la pureté du module, et ses mots confrontés au texte de
// la migration. Ce que la base fait de la garde, l'essai le joue : supabase/essais/sortiesDImmobilisations.sql.
const RACINE = process.cwd()
const NOM = 'sorties_d_immobilisations'
// La migration vit dans `supabase/preparees/` tant qu'elle n'est pas appliquée, puis dans l'export sous la version de sa ligne
// d'historique (07/12/2026) : on la cherche aux deux endroits, et elle n'est qu'à un.
const LA_MIGRATION = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261204220100_retour_${NOM}.sql`), 'utf8')
const MODULE = readFileSync(resolve(RACINE, 'src/lib/sortieDImmobilisationEnBase.ts'), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/sortiesDImmobilisations.sql'), 'utf8')
/** Un texte de l'application tel qu'une chaîne SQL l'écrit : l'apostrophe droite doublée. */
const enSql = (texte: string) => texte.replace(/'/g, "''")

describe('la sortie d’une immobilisation, en base : le drapeau', () => {
  it('se lève avec la migration dans l’export (07/12/2026), qui n’est plus préparée ; son retour et son essai restent', () => {
    const exportee = readdirSync(resolve(RACINE, 'supabase/schema')).some((f) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(f))
    expect(SORTIE_D_IMMOBILISATION_PREVUE).toBe(exportee)
    expect(SORTIE_D_IMMOBILISATION_PREVUE).toBe(true)
    expect(LA_MIGRATION).toHaveLength(1)
    expect(LA_MIGRATION[0]).toMatch(/^supabase\/schema\//)
    expect(RETOUR).toMatch(/drop table public\.sorties_d_immobilisations;/i)
    expect(existsSync(resolve(RACINE, 'supabase/essais/sortiesDImmobilisations.sql'))).toBe(true)
  })

  it('le module n’importe rien, et ne sort nulle part', () => {
    const code = MODULE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    expect(code).not.toMatch(/^import\b/m)
    expect(code).not.toMatch(/supabase|\bfetch\s*\(|\bconsole\s*\.|\bDate\b|localStorage|\bimport\s*\(/)
  })
})

describe('la sortie d’une immobilisation, en base : les mots de la garde', () => {
  const garde = MIGRATION.slice(MIGRATION.search(/create function public\.garder_sorties_d_immobilisations\(\)/i),
    MIGRATION.search(/create trigger sorties_d_immobilisations_garde/i))
  const refusDeLaGarde = [...garde.matchAll(/raise exception '((?:[^']|'')*)'/g)].map((m) => m[1])

  it('chaque refus de la garde est redit mot pour mot, et rien d’autre', () => {
    expect(garde.length).toBeGreaterThan(1000)
    expect(refusDeLaGarde.length).toBe(10)
    expect([...refusDeLaGarde].sort()).toEqual(Object.values(REFUS_DE_LA_GARDE_DES_SORTIES).map(enSql).sort())
  })

  it('chaque refus est éprouvé par l’essai, sous ses mots (l’exercice figé lu sous « L’exercice 2025 est validé »)', () => {
    for (const mot of Object.values(REFUS_DE_LA_GARDE_DES_SORTIES)) {
      const attendu = enSql(mot).replace('%', "L''exercice 2025 est validé")
      const sansSuite = attendu.replace(/ : (il serait|retirez-la).*$/, '')
      expect(ESSAI.includes(attendu) || ESSAI.includes(sansSuite), mot).toBe(true)
    }
  })
})
