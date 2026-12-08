import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  CATEGORIES_COUVERTES_PREVUES, CONTRAINTES_DES_CATEGORIES_COUVERTES, REFUS_DE_LA_GARDE_DES_CATEGORIES_COUVERTES, REFUS_DEJA_MARQUEE,
  TABLES_DES_CATEGORIES_COUVERTES, refusDeLaPose,
} from './categoriesCouvertesEnBase'

// LES CATÉGORIES DU DOSSIER QUE COUVRENT LES 2 %, EN BASE (conception 67, MEDS3, MEDS1-Q9 (A) ; la préparée 36, 304) : le drapeau,
// la pureté du module, ses mots confrontés au texte de la migration et à son essai, la forme de la table, et le refus que
// l'écran redira avant le clic. Ce que la base fait de la garde, l'essai le joue : supabase/essais/categoriesCouvertesParLes2Pourcent.sql.
const RACINE = process.cwd()
const NOM = 'categories_couvertes_par_les_2_pourcent'
// La migration vit dans `supabase/preparees/` tant qu'elle n'est pas appliquée, puis dans l'export sous la version de sa ligne
// d'historique : on la cherche aux deux endroits, et elle n'est qu'à un.
const LA_MIGRATION = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261207200100_retour_${NOM}.sql`), 'utf8')
const MODULE = readFileSync(resolve(RACINE, 'src/lib/categoriesCouvertesEnBase.ts'), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/categoriesCouvertesParLes2Pourcent.sql'), 'utf8')
/** Un texte de l'application tel qu'une chaîne SQL l'écrit : l'apostrophe droite doublée. */
const enSql = (texte: string) => texte.replace(/'/g, "''")
/** Le même, tel que le format d'un RAISE de plpgsql l'écrit : le signe « % » doublé (sinon un paramètre attendu). */
const enRaise = (texte: string) => enSql(texte).replace(/%/g, '%%')
const TABLE = MIGRATION.slice(MIGRATION.search(new RegExp(`create table public\\.${NOM} \\(`, 'i')),
  MIGRATION.search(new RegExp(`alter table public\\.${NOM} enable`, 'i')))

describe('les catégories couvertes par les 2 %, en base : le drapeau', () => {
  it('se lève avec la migration dans l’export (304, 08/12/2026), qui n’est plus préparée ; son retour et son essai restent', () => {
    const exportee = readdirSync(resolve(RACINE, 'supabase/schema')).some((f) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(f))
    expect(CATEGORIES_COUVERTES_PREVUES).toBe(exportee)
    expect(CATEGORIES_COUVERTES_PREVUES).toBe(true)
    expect(LA_MIGRATION).toEqual([`supabase/schema/20261208052947_${NOM}.sql`])
    expect(RETOUR).toMatch(new RegExp(`drop table public\\.${NOM};`, 'i'))
    expect(RETOUR).toMatch(/drop function public\.garder_categories_couvertes_par_les_2_pourcent\(\);/i)
    expect(existsSync(resolve(RACINE, 'supabase/essais/categoriesCouvertesParLes2Pourcent.sql'))).toBe(true)
    expect([...TABLES_DES_CATEGORIES_COUVERTES]).toEqual([NOM])
  })

  it('le module n’importe rien, et ne sort nulle part', () => {
    const code = MODULE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    expect(code).not.toMatch(/^import\b/m)
    expect(code).not.toMatch(/supabase|\bfetch\s*\(|\bconsole\s*\.|\bDate\b|localStorage|\bimport\s*\(/)
  })
})

describe('les catégories couvertes par les 2 %, en base : les mots de la garde', () => {
  const garde = MIGRATION.slice(MIGRATION.search(/create function public\.garder_categories_couvertes_par_les_2_pourcent\(\)/i),
    MIGRATION.search(/create trigger categories_couvertes_par_les_2_pourcent_garde/i))
  const refusDeLaGarde = [...garde.matchAll(/raise exception '((?:[^']|'')*)'/g)].map((m) => m[1])

  it('chaque refus de la garde est redit mot pour mot, et rien d’autre (le « % » doublé dans le format du RAISE)', () => {
    expect(garde.length).toBeGreaterThan(1000)
    expect(refusDeLaGarde.length).toBe(2)
    expect([...refusDeLaGarde].sort()).toEqual(Object.values(REFUS_DE_LA_GARDE_DES_CATEGORIES_COUVERTES).map(enRaise).sort())
    // Un « % » seul y serait un paramètre que le RAISE réclamerait : chaque « % » de la garde est doublé.
    for (const refus of refusDeLaGarde) expect(refus.replace(/%%/g, ''), refus).not.toContain('%')
  })

  it('chaque refus est éprouvé par l’essai, sous ses mots entiers, tels que la base les rend', () => {
    for (const mot of Object.values(REFUS_DE_LA_GARDE_DES_CATEGORIES_COUVERTES)) expect(ESSAI, mot).toContain(enSql(mot))
  })
})

describe('les catégories couvertes par les 2 %, en base : la table', () => {
  it('ses colonnes : la marque, sa catégorie et son dossier, sa trace ; aucune année (COUV-Q1 (A))', () => {
    const colonnes = [...TABLE.matchAll(/^ {2}([a-z_0-9]+) (?:uuid|integer|text|boolean|timestamptz|bigint)\b/gm)].map((m) => m[1])
    expect(colonnes).toEqual(['id', 'dossier_id', 'categorie_id', 'cree_par', 'cree_le'])
    expect(TABLE).toMatch(/categorie_id uuid not null references public\.categories\(id\) on delete cascade/)
    expect(TABLE).toMatch(/dossier_id uuid not null references public\.dossiers\(id\) on delete cascade/)
  })

  it('chaque contrainte nommée de la table est au module, et éprouvée par l’essai sous son nom', () => {
    const nommees = [...TABLE.matchAll(/constraint (\w+) (?:check|unique)\b/g)].map((m) => m[1])
    expect(nommees).toEqual([...CONTRAINTES_DES_CATEGORIES_COUVERTES])
    for (const c of CONTRAINTES_DES_CATEGORIES_COUVERTES) expect(ESSAI.includes(`constraint "${c}"`), c).toBe(true)
  })

  it('aucune branche client : une seule policy permissive, au cabinet du dossier', () => {
    // La restrictive `deux_facteurs` posée sous condition (deuxFacteursDesTablesNeuves.test.ts) n'ouvre rien : elle resserre.
    const toutes = [...MIGRATION.matchAll(new RegExp(`create policy (\\w+) on public\\.${NOM}\\b([^;]*)`, 'gi'))]
    expect(toutes.filter((p) => p[1] === 'deux_facteurs').every((p) => /^ as restrictive /.test(p[2]))).toBe(true)
    const policies = toutes.filter((p) => p[1] !== 'deux_facteurs')
    expect(policies.map((p) => p[1])).toEqual([`${NOM}_cabinet`])
    expect(policies[0][2]).toMatch(/for all to authenticated using \(public\.admin_du_dossier\(dossier_id\)\) with check \(public\.admin_du_dossier\(dossier_id\)\)/)
    expect(MIGRATION).not.toMatch(/client_du_dossier|droits_sur_le_dossier|gere_les_ventes|gere_la_banque|lit_le_dossier/)
  })

  it('la garde lit la catégorie : elle suppose celle des catégories du dossier, à l’empreinte, que sa garde de tête vérifie', () => {
    const tete = MIGRATION.slice(MIGRATION.indexOf('do $garde$'), MIGRATION.indexOf('$garde$;'))
    for (const f of ['admin_du_dossier(uuid)', 'is_super_admin()', 'acces_avant_les_gardes()', 'garder_categorie_du_dossier()'])
      expect(tete, f).toMatch(new RegExp(`\\('${f.replace(/[()]/g, '\\$&')}', '[0-9a-f]{32}'\\)`))
    expect(tete).toContain("t.tgname = 'categories_du_dossier'")
  })
})

describe('les catégories couvertes par les 2 %, en base : le refus redit avant le clic', () => {
  const DA = 'c0e32000-0000-4000-8000-0000000000d1'
  const DS = 'c0e32000-0000-4000-8000-0000000000d2'
  const aucune = new Set<string>()
  const { categorieHorsDuDossier } = REFUS_DE_LA_GARDE_DES_CATEGORIES_COUVERTES

  it('une catégorie du dossier se marque', () => {
    expect(refusDeLaPose(DA, { id: 'ca', dossier_id: DA }, aucune)).toBeNull()
    expect(refusDeLaPose(DA, { id: 'ca', dossier_id: DA }, new Set(['cb']))).toBeNull()
  })

  it('une catégorie commune, celle d’un autre dossier ou une catégorie inconnue se refusent, comme la base les refuse', () => {
    expect(refusDeLaPose(DA, { id: 'cc', dossier_id: null }, aucune)).toBe(categorieHorsDuDossier)
    expect(refusDeLaPose(DA, { id: 'cs', dossier_id: DS }, aucune)).toBe(categorieHorsDuDossier)
    expect(refusDeLaPose(DA, undefined, aucune)).toBe(categorieHorsDuDossier)
  })

  it('une catégorie déjà marquée se refuse en français, avant la contrainte d’unicité ; la règle de la garde passe d’abord', () => {
    expect(refusDeLaPose(DA, { id: 'ca', dossier_id: DA }, new Set(['ca']))).toBe(REFUS_DEJA_MARQUEE)
    expect(refusDeLaPose(DA, { id: 'cs', dossier_id: DS }, new Set(['cs']))).toBe(categorieHorsDuDossier)
  })
})
