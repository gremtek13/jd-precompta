import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { definitionsSql, fichiersDuSchema, migrationRangee } from '../test/schema'

// LA PIÈCE RÉGLÉE SOUS LE VERROU PARTAGÉ DE SA LIGNE (la n° 57 `verrou_de_la_piece_reglee`, préparée le 18/12/2026, collée par
// le cabinet le 24/12/2026, 333, rangée dans l'export sous 20261220120000) : la course entre le règlement d'une pièce par le relevé et le changement de son type, que la garde de la n° 54
// (`type_d_une_piece_reglee`, 325) ne fermait pas seule. La course se rejoue à deux sessions sur une copie de réplique (l'en-tête
// de la migration) ; ce que la base fait, l'essai le joue (supabase/essais/verrouDeLaPieceReglee.sql) ; ici, le texte : le verrou
// est PARTAGÉ (un `for key share` ne heurterait pas la mise à jour du type), le virement groupé est celui de la production à une
// instruction près, prise avant ses lectures, les empreintes se tiennent entre la migration, son retour et son essai, et le
// retour rend la fonction d'hier.
const RACINE = new URL('../../', import.meta.url).pathname
const NOM = 'verrou_de_la_piece_reglee'
const LA_MIGRATION = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261218200100_retour_${NOM}.sql`), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/verrouDeLaPieceReglee.sql'), 'utf8')
const sansCommentaires = (sql: string) => sql.replace(/--.*$/gm, '')
const md5 = (texte: string) => createHash('md5').update(texte.replace(/\r/g, ''), 'utf8').digest('hex')
/** Le corps tel que la base le garde (`prosrc`) : ce qui suit le délimiteur ouvrant, jusqu'au délimiteur fermant exclu. */
const prosrc = (definition: string) => {
  const ouverture = /\$(\w*)\$/.exec(definition)!
  return definition.slice(ouverture.index + ouverture[0].length)
}
const rangee = migrationRangee(NOM)
/** L'export d'avant elle : en entier tant qu'elle est préparée ; rangée, ce qui la précède. */
const AVANT = fichiersDuSchema().filter((f) => !rangee || f.chemin < LA_MIGRATION[0])
const LE_VERROU = definitionsSql('verrouiller_la_piece_reglee', [{ chemin: LA_MIGRATION[0], texte: MIGRATION }])
const LE_VIREMENT = definitionsSql('regler_pieces_par_mouvement', [{ chemin: LA_MIGRATION[0], texte: MIGRATION }])
const CELUI_DU_RETOUR = definitionsSql('regler_pieces_par_mouvement', [{ chemin: 'retour', texte: RETOUR }])
const HIER = prosrc(definitionsSql('regler_pieces_par_mouvement', AVANT).at(-1)!.definition)
/** Les définitions rendues (`pg_get_triggerdef`) que la garde de fin et l'essai comparent, dans l'ordre de leurs noms. */
const rendus = (texte: string) =>
  [...texte.matchAll(/CREATE TRIGGER (\w+) AFTER (INSERT|UPDATE) ON public\.(\w+) FOR EACH ROW WHEN (.*?) EXECUTE FUNCTION verrouiller_la_piece_reglee\(\)/gi)]
    .map((m) => m[0])

describe('le verrou partagé de la pièce réglée, en base (la préparée n° 57)', () => {
  it('une seule migration, préparée (puis rangée dans l’export sous sa version) ; son retour et son essai existent', () => {
    expect(LA_MIGRATION).toHaveLength(1)
    expect(LA_MIGRATION[0]).toMatch(new RegExp(`^supabase/(preparees/20261218200000|schema/\\d{14})_${NOM}\\.sql$`))
    expect(LE_VERROU).toHaveLength(1)
    expect(LE_VIREMENT).toHaveLength(1)
    expect(CELUI_DU_RETOUR).toHaveLength(1)
    expect(existsSync(resolve(RACINE, 'supabase/essais/verrouDeLaPieceReglee.sql'))).toBe(true)
  })

  it('le verrou est partagé, pris hors de la RLS, par aucun rôle de l’API exécuté', () => {
    const code = sansCommentaires(prosrc(LE_VERROU[0].definition))
    // La pièce citée et celles des parts (`for share of p`, deux fois), le mouvement d'une part (`for share of l`) : un verrou que
    // la mise à jour du type (`for no key update`) heurte. Un `for key share` ne la heurterait pas — la course resterait ouverte.
    expect(code.match(/\bfor share of p;/g)).toHaveLength(2)
    expect(code.match(/\bfor share of l;/g)).toHaveLength(1)
    expect(code).not.toMatch(/\bkey share\b|\bnowait\b|\bskip locked\b|\braise\b/i)
    expect(code).toContain('order by p.id')
    expect(LE_VERROU[0].definition).toMatch(/returns trigger\s+language plpgsql security definer set search_path = public as \$\$/)
    expect(sansCommentaires(MIGRATION)).toContain(
      'revoke all on function public.verrouiller_la_piece_reglee() from public, anon, authenticated, service_role;')
  })

  it('quatre déclencheurs AFTER par ligne, aucun BEFORE : ils ne jugent rien et ne tirent qu’une fois la policy passée', () => {
    const code = sansCommentaires(MIGRATION)
    const poses = [...code.matchAll(/^create trigger (\w+)\s+(before|after) (insert|update|delete)[^;]*?for each row when \(/gim)]
    expect(poses.map((m) => `${m[1]}:${m[2]}:${m[3]}`)).toEqual([
      'lignes_bancaires_verrou_de_la_piece_reglee_insertion:after:insert',
      'lignes_bancaires_verrou_de_la_piece_reglee_modification:after:update',
      'reglements_groupes_verrou_de_la_piece_reglee_insertion:after:insert',
      'reglements_groupes_verrou_de_la_piece_reglee_modification:after:update',
    ])
    expect(code.match(/^create trigger/gim)).toHaveLength(4)
    expect(code).not.toMatch(/\bdeferrable\b|create constraint trigger/i)
    // La garde de fin et l'essai comparent les mêmes quatre définitions rendues.
    expect(rendus(MIGRATION)).toHaveLength(4)
    expect(rendus(ESSAI)).toEqual(rendus(MIGRATION))
  })

  it('le virement groupé est celui de la production à une instruction près : le verrou de ses pièces, avant leurs lectures', () => {
    const neuf = prosrc(LE_VIREMENT[0].definition)
    const debut = neuf.indexOf('  -- Le verrou partagé de chaque pièce des parts')
    const fin = neuf.indexOf('     for share of p;\n', debut) + '     for share of p;\n'.length
    expect(debut).toBeGreaterThan(0)
    expect(neuf.slice(0, debut) + neuf.slice(fin)).toBe(HIER)
    // Pris avant de lire le dossier des pièces, leur montant et leur type : ces lectures suivent un type changé et validé.
    expect(debut).toBeLessThan(neuf.indexOf('Cette pièce n\'\'existe pas pour ce dossier.'))
    expect(debut).toBeLessThan(neuf.indexOf('va dans le mauvais sens'))
    expect(sansCommentaires(neuf.slice(debut, fin)).match(/\bfor share of p;/g)).toHaveLength(1)
    // Sous les droits de l'appelant, comme hier.
    expect(LE_VIREMENT[0].definition).toMatch(/language plpgsql\s+security invoker\s+set search_path = public/)
  })

  it('les fonctions que sa garde de tête suppose sont, à l’empreinte de leur corps, celles de l’export d’avant elle', () => {
    const tete = /\bdo\s+\$garde\$([\s\S]*?)\$garde\$/.exec(sansCommentaires(MIGRATION))![1]
    const supposees = [...tete.matchAll(/to_regprocedure\('public\.(\w+)\(([^)]*)\)'\)\) is distinct from '([0-9a-f]{32})'/g)]
    expect(supposees.map((m) => m[1])).toEqual(['garder_type_d_une_piece_reglee', 'regler_pieces_par_mouvement'])
    for (const [, nom, , empreinte] of supposees) expect(md5(prosrc(definitionsSql(nom, AVANT).at(-1)!.definition)), nom).toBe(empreinte)
  })

  it('les empreintes des corps posés sont celles que la garde de fin, le retour et l’essai attendent', () => {
    for (const empreinte of [md5(prosrc(LE_VERROU[0].definition)), md5(prosrc(LE_VIREMENT[0].definition))]) {
      expect(sansCommentaires(MIGRATION)).toContain(`'${empreinte}'`)
      expect(RETOUR).toContain(`is distinct from '${empreinte}'`)
      expect(ESSAI).toContain(empreinte)
    }
  })

  it('le retour rend le virement groupé d’hier et ne retire que le verrou et ses déclencheurs ; les deux se collent', () => {
    expect(md5(prosrc(CELUI_DU_RETOUR[0].definition))).toBe(md5(HIER))
    expect(RETOUR).toContain(`is distinct from '${md5(HIER)}'`)
    const code = sansCommentaires(RETOUR)
    expect(code.match(/\bdrop\b/gi)).toHaveLength(5)
    expect(code.match(/^drop trigger \w+_verrou_de_la_piece_reglee_(insertion|modification) on public\.(lignes_bancaires|reglements_groupes);$/gim))
      .toHaveLength(4)
    expect(code).toContain('drop function public.verrouiller_la_piece_reglee();')
    // Le corps du virement groupé retire des lignes (`delete`) : la migration et son retour se collent, l'outil les retiendrait.
    expect(MIGRATION).toMatch(/\bdelete\b/)
    expect(MIGRATION).toContain('À COLLER')
    expect(RETOUR).toContain('À COLLER')
    // Aucun échappement que les outils décoderaient (`\u` suivi de quatre chiffres) ; le `\s+` du corps d'hier reste tel quel.
    expect(MIGRATION).not.toMatch(/\\u[0-9a-f]{4}/i)
  })
})
