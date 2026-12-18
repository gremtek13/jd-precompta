import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { definitionsSql, fichiersDuSchema, migrationRangee } from '../test/schema'
import { CONVENTION_AUX_SEULS_VOISINS_PREVUE } from './conventionAuxSeulsVoisins'

// LA CONVENTION DU SOLDE D'UN RELEVÉ LUE AU CHAÎNAGE DE SES SEULS VOISINS (REL-BQ1-Q9, posée au cabinet le 18/12/2026 ; la
// n° 56 `convention_du_solde_aux_seuls_voisins`, appliquée par l'outil le 18/12/2026, rangée dans l'export sous 20261218202731,
// 327). Ce que le module en fait, lib/conventionAuxSeulsVoisins.test.ts le
// joue dans les deux états du drapeau ; ce que la base en fait, l'essai (supabase/essais/conventionDuSoldeAuxSeulsVoisins.sql) ;
// ici, le texte : le corps posé est celui de la n° 55 moins le seul chaînage du compte, le module tombe le même recours sous le
// drapeau, les empreintes se tiennent, le retour rend le corps de la n° 55, et le drapeau ne se lève qu'avec la migration rangée.
const RACINE = new URL('../../', import.meta.url).pathname
const NOM = 'convention_du_solde_aux_seuls_voisins'
const LA_MIGRATION = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261218190100_retour_${NOM}.sql`), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/conventionDuSoldeAuxSeulsVoisins.sql'), 'utf8')
const MODULE = readFileSync(resolve(RACINE, 'src/lib/couvertureRelue.ts'), 'utf8')
const sansCommentaires = (sql: string) => sql.replace(/--.*$/gm, '')
const md5 = (texte: string) => createHash('md5').update(texte.replace(/\r/g, ''), 'utf8').digest('hex')
/** Le corps tel que la base le garde (`prosrc`) : ce qui suit le délimiteur ouvrant, jusqu'au délimiteur fermant exclu. */
const prosrc = (definition: string) => {
  const ouverture = /\$(\w*)\$/.exec(definition)!
  return definition.slice(ouverture.index + ouverture[0].length)
}
const LA_FONCTION = definitionsSql('couverture_du_releve', [{ chemin: LA_MIGRATION[0], texte: MIGRATION }])
const CELLE_DU_RETOUR = definitionsSql('couverture_du_releve', [{ chemin: 'retour', texte: RETOUR }])
const rangee = migrationRangee(NOM)
/** L'export d'avant elle : en entier tant qu'elle est préparée ; rangée, ce qui la précède. */
const AVANT = fichiersDuSchema().filter((f) => !rangee || f.chemin < LA_MIGRATION[0])
/** Le corps qu'elle remplace : celui de la n° 55, le dernier de l'export d'avant elle. */
const HIER = prosrc(definitionsSql('couverture_du_releve', AVANT).at(-1)!.definition)
/** Le code seul, ses espaces réduits : deux corps qui ne diffèrent que par leurs commentaires et leur mise en page sont égaux. */
const code = (sql: string) => sansCommentaires(sql).replace(/\s+/g, ' ').trim()

describe('la convention du solde lue aux seuls voisins, en base (la n° 56)', () => {
  it('une seule migration, préparée (puis rangée dans l’export sous sa version) ; son retour et son essai existent', () => {
    expect(LA_MIGRATION).toHaveLength(1)
    expect(LA_MIGRATION[0]).toMatch(new RegExp(`^supabase/(preparees/20261218190000|schema/\\d{14})_${NOM}\\.sql$`))
    expect(LA_FONCTION).toHaveLength(1)
    expect(CELLE_DU_RETOUR).toHaveLength(1)
    expect(existsSync(resolve(RACINE, 'supabase/essais/conventionDuSoldeAuxSeulsVoisins.sql'))).toBe(true)
  })

  it('le drapeau ne se lève qu’avec la migration rangée dans l’export', () => {
    expect(CONVENTION_AUX_SEULS_VOISINS_PREVUE).toBe(rangee)
  })

  it('le corps posé est celui de la n° 55 moins le chaînage du compte, et rien d’autre', () => {
    const avant = code(HIER)
    // Les trois endroits où la n° 55 lit le compte : sa CTE, sa jointure, son recours dans la convention.
    const cte = /\), du_compte as \( select j\.compte, case when count\(distinct j\.propre\) = 1 then min\(j\.propre\) end as dite from jonctions j where j\.propre in \('matin', 'veille_au_soir'\) group by j\.compte /
    expect(avant).toMatch(cte)
    expect(avant.match(/coalesce\(s\.dite, c\.dite\)/g)).toHaveLength(2)
    expect(avant.match(/ left join du_compte c on c\.compte = j\.compte/g)).toHaveLength(1)
    const attendu = avant.replace(cte, '').replace(/coalesce\(s\.dite, c\.dite\)/g, 's.dite')
      .replace(' left join du_compte c on c.compte = j.compte', '')
    expect(code(prosrc(LA_FONCTION[0].definition))).toBe(attendu)
    expect(code(prosrc(LA_FONCTION[0].definition))).not.toMatch(/du_compte|c\.dite/)
  })

  it('le module tombe le même recours sous le drapeau, et garde le précédent puis les suivants', () => {
    expect(MODULE).toContain('const duCompte = !CONVENTION_AUX_SEULS_VOISINS_PREVUE && votes.size === 1 ? [...votes][0] : null')
    expect(MODULE).toContain("else if (propre === 'pas_le_soir') conventions.set(k, (duSuivant ?? duCompte) === 'matin' ? 'matin' : null)")
    expect(MODULE).toContain("import { CONVENTION_AUX_SEULS_VOISINS_PREVUE } from './conventionAuxSeulsVoisins'")
    const corps = code(prosrc(LA_FONCTION[0].definition))
    expect(corps).toContain("when j.propre = 'pas_le_soir' then case when s.dite = 'matin' then 'matin' end else s.dite end) as convention")
  })

  it('les fonctions que sa garde de tête suppose sont, à l’empreinte de leur corps, celles de l’export d’avant elle', () => {
    const tete = /\bdo\s+\$garde\$([\s\S]*?)\$garde\$/.exec(sansCommentaires(MIGRATION))![1]
    const supposees = [...tete.matchAll(/\('public\.(\w+)\(([^)]*)\)', '([0-9a-f]{32})'\)/g)]
    expect(supposees.map((m) => m[1])).toEqual(['couverture_du_releve', 'admin_du_dossier', 'client_du_dossier'])
    for (const [, nom, , empreinte] of supposees) expect(md5(prosrc(definitionsSql(nom, AVANT).at(-1)!.definition)), nom).toBe(empreinte)
  })

  it('l’empreinte du corps posé est celle que les deux gardes, le retour et l’essai attendent', () => {
    const empreinte = md5(prosrc(LA_FONCTION[0].definition))
    expect(MIGRATION).toContain(`if v_corps = '${empreinte}' then`)
    expect(MIGRATION).toContain(`is distinct from '${empreinte}'`)
    expect(RETOUR).toContain(`is distinct from '${empreinte}' then`)
    expect(ESSAI).toContain(`is not distinct from '${empreinte}'`)
    expect(ESSAI).toContain(`= '${empreinte}'`)
  })

  it('le retour rend le corps de la n° 55 à l’empreinte, et ne retire rien', () => {
    const hier = md5(HIER)
    expect(md5(prosrc(CELLE_DU_RETOUR[0].definition))).toBe(hier)
    expect(RETOUR).toContain(`is distinct from '${hier}'`)
    expect(sansCommentaires(RETOUR)).not.toMatch(/\b(drop|delete|truncate)\b/i)
  })

  it('par l’outil : ni mot qui retienne l’outil, ni barre oblique inverse ; aucun droit, aucune policy', () => {
    for (const [texte, quoi] of [[MIGRATION, 'migration'], [RETOUR, 'retour']] as const) {
      expect(texte, quoi).not.toMatch(/\b(drop|delete|truncate)\b/i)
      expect(texte, quoi).not.toContain('\\')
      const c = sansCommentaires(texte)
      expect(c.match(/create or replace function/gi), quoi).toHaveLength(1)
      expect(c, quoi).not.toMatch(/\b(grant|revoke)\b|create policy|alter policy|comment on/i)
    }
  })
})
