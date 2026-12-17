import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { definitionsSql, fichiersDuSchema, migrationRangee } from '../test/schema'
import { COUVERTURE_RELUE_PREVUE, type ConventionDuSolde } from './couvertureRelue'

// LA CONVENTION DU SOLDE D'OUVERTURE GARDÉE AVEC LE CONTRÔLE, ET LA COUVERTURE DU RELEVÉ RELUE EN BASE (REL-BQ1-Q2 et Q3 (A),
// décisions du cabinet du 17/12/2026 ; la préparée n° 55 `convention_du_solde_et_couverture_relue`, pas appliquée). Ce que la
// base en fait, l'essai le joue (supabase/essais/conventionDuSoldeEtCouvertureRelue.sql) et lib/couvertureRelue.test.ts rejoue ses
// cas par le module (« les cas de l'essai en base ») ; ici, le texte : les deux valeurs de la colonne sont celles du module, la
// règle de la base est celle du module, les empreintes se tiennent, le retour rend la fonction d'hier, et le drapeau
// `COUVERTURE_RELUE_PREVUE` ne se lève qu'avec la migration rangée dans l'export (REL-BQ1-Q5 (A)).
const RACINE = new URL('../../', import.meta.url).pathname
const NOM = 'convention_du_solde_et_couverture_relue'
const LA_MIGRATION = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261217180100_retour_${NOM}.sql`), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/conventionDuSoldeEtCouvertureRelue.sql'), 'utf8')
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
/** Les deux valeurs, une fois chacune : un objet que le compilateur refuse si l'union change. */
const VALEURS: Record<ConventionDuSolde, true> = { matin: true, veille_au_soir: true }

describe('la convention du solde d’ouverture, en base (la préparée n° 55)', () => {
  it('une seule migration, préparée (puis rangée dans l’export sous sa version) ; son retour et son essai existent', () => {
    expect(LA_MIGRATION).toHaveLength(1)
    expect(LA_MIGRATION[0]).toMatch(new RegExp(`^supabase/(preparees/20261217180000|schema/\\d{14})_${NOM}\\.sql$`))
    expect(LA_FONCTION).toHaveLength(1)
    expect(CELLE_DU_RETOUR).toHaveLength(1)
    expect(existsSync(resolve(RACINE, 'supabase/essais/conventionDuSoldeEtCouvertureRelue.sql'))).toBe(true)
  })

  it('le drapeau ne se lève qu’avec la migration rangée dans l’export (REL-BQ1-Q5 (A))', () => {
    expect(COUVERTURE_RELUE_PREVUE).toBe(rangee)
  })

  it('la colonne : un texte nullable, sans défaut, aux deux valeurs du module', () => {
    const code = sansCommentaires(MIGRATION)
    const colonne = /add column convention_du_solde text\s+constraint controles_releves_bancaires_convention_du_solde check \(convention_du_solde in \(([^)]*)\)\);/.exec(code)
    expect(colonne).not.toBeNull()
    expect(colonne![1].split(',').map((v) => v.trim().replace(/'/g, ''))).toEqual(Object.keys(VALEURS))
    expect(code).not.toMatch(/convention_du_solde text[^;]*\b(default|not null)\b/i)
  })

  it('la règle de la base est celle du module : la gardée d’abord, le précédent qui va le plus loin, le lendemain la veille au soir', () => {
    const code = sansCommentaires(prosrc(LA_FONCTION[0].definition))
    expect(code).toContain('k.convention_du_solde as gardee')
    expect(code).toContain('coalesce(j.gardee,')
    expect(MODULE).toContain('if (estUneConvention(gardee)) conventions.set(k, gardee)')
    expect(code).toContain('order by a.fin desc, a.rang')
    expect(MODULE).toContain('if (precedent === null || suivant.periode_fin > precedent.periode_fin) precedent = suivant')
    expect(code).toContain("case l.convention when 'matin' then l.debut when 'veille_au_soir' then l.debut + 1 end as du")
    expect(MODULE).toContain("const total = cumul[rang(jours, fin, true)] - cumul[rang(jours, debut, convention === 'veille_au_soir')]")
    expect(code).toContain("when j.propre = 'pas_le_soir' then case when coalesce(s.dite, c.dite) = 'matin' then 'matin' end")
    expect(MODULE).toContain("else if (propre === 'pas_le_soir') conventions.set(k, (duSuivant ?? duCompte) === 'matin' ? 'matin' : null)")
    // Le côté du cabinet, comme hier : le même contrôle d'accès en tête, aucun droit de plus.
    expect(code).toContain("if not (public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'dossier')) then")
  })

  it('les fonctions que sa garde de tête suppose sont, à l’empreinte de leur corps, celles de l’export d’avant elle', () => {
    const tete = /\bdo\s+\$garde\$([\s\S]*?)\$garde\$/.exec(sansCommentaires(MIGRATION))![1]
    const supposees = [...tete.matchAll(/\('public\.(\w+)\(([^)]*)\)', '([0-9a-f]{32})'\)/g)]
    expect(supposees.map((m) => m[1])).toEqual(['couverture_du_releve', 'admin_du_dossier', 'client_du_dossier'])
    for (const [, nom, , empreinte] of supposees) expect(md5(prosrc(definitionsSql(nom, AVANT).at(-1)!.definition)), nom).toBe(empreinte)
  })

  it('l’empreinte du corps posé est celle que la garde de fin, le retour et l’essai attendent', () => {
    const empreinte = md5(prosrc(LA_FONCTION[0].definition))
    expect(MIGRATION).toContain(`'${empreinte}'`)
    expect(RETOUR).toContain(`is distinct from '${empreinte}'`)
    expect(ESSAI).toContain(empreinte)
  })

  it('le retour rend la fonction d’hier à l’empreinte de son corps, et ne retire que la colonne', () => {
    const hier = md5(prosrc(definitionsSql('couverture_du_releve', AVANT).at(-1)!.definition))
    expect(md5(prosrc(CELLE_DU_RETOUR[0].definition))).toBe(hier)
    expect(RETOUR).toContain(`= '${hier}'`)
    const code = sansCommentaires(RETOUR)
    expect(code.match(/\bdrop\b/gi)).toHaveLength(1)
    expect(code).toContain('alter table public.controles_releves_bancaires drop column convention_du_solde;')
  })

  it('par l’outil : ni mot qui retienne l’outil, ni barre oblique inverse ; la fonction reste du cabinet et du client « Dossier »', () => {
    expect(MIGRATION).not.toMatch(/\b(drop|delete|truncate)\b/i)
    expect(MIGRATION).not.toContain('\\')
    const code = sansCommentaires(MIGRATION)
    expect(code.match(/create or replace function/gi)).toHaveLength(1)
    // Aucun droit changé ni policy posée : la fonction garde ses droits (`create or replace`), la table ses policies.
    expect(code).not.toMatch(/\b(grant|revoke)\b|create policy|alter policy/i)
  })
})
