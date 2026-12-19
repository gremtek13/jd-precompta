import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { policiesDuSchema, type PolicyDuSchema } from '../test/policiesDuSchema'
import { fichiersDuSchema, fichiersPrepares, migrationRangee } from '../test/schema'

// LES POLICIES D'AVANT AUX SEULS COMPTES CONNECTÉS (la n° 58 `policies_anciennes_aux_seuls_connectes`, préparée le 19/12/2026 ;
// POLPUB-Q1 (A) ; en production depuis le 19/12/2026, 328, sous la version 20261219134926, par l'outil, POLPUB-migration (A) :
// le fichier rangé dans l'export, les cas qui suivent jugent alors l'export). Une policy sans clause `to` vise le rôle public,
// donc l'anonyme : la relecture du 19/12/2026
// en a nommé trois, le catalogue en compte cinquante-trois, toutes d'avant la règle (CLAUDE.md, « Un prédicat de policy ne
// doit JAMAIS pouvoir être vrai sans session »). La migration les passe à `authenticated` par `alter policy`, leur prédicat
// inchangé. Ce que la base fait, la copie de réplique l'a joué (le banc des préparées, outils/preparees/, et le bloc PU de
// supabase/essais/rls.sql) ; ici, le texte : la liste de la garde de tête est celle de l'export, une à une, son empreinte se
// tient entre la migration, son retour et rls.sql, les cinquante-trois changements sont ceux de la liste et rien d'autre, et
// le texte passe par l'outil (aucune instruction qui retire, ni barre oblique inverse ni retour chariot).
const RACINE = new URL('../../', import.meta.url).pathname
const NOM = 'policies_anciennes_aux_seuls_connectes'
const LA_MIGRATION = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const lire = (chemin: string) => readFileSync(resolve(RACINE, chemin), 'utf8')
const MIGRATION = lire(LA_MIGRATION[0])
const CHEMIN_DU_RETOUR = `supabase/preparees/retour/20261219120100_retour_${NOM}.sql`
const RETOUR = lire(CHEMIN_DU_RETOUR)
const RLS = lire('supabase/essais/rls.sql')
const BLOC_PU = /^do \$pu\$[\s\S]*?^end \$pu\$;/m.exec(RLS)?.[0] ?? ''
// L'empreinte des cinquante-trois lignes de la liste, jointes d'un saut de ligne, dans l'ordre « C » : celle que la garde de fin,
// le retour et le bloc PU attendent — relevée en production et sur une copie de réplique à 327, le 19/12/2026.
const EMPREINTE = '46022df49c29495476c0621916c5bb4f'
const md5 = (texte: string) => createHash('md5').update(texte, 'utf8').digest('hex')
const sansCommentaires = (sql: string) => sql.replace(/--.*$/gm, '')
const rangee = migrationRangee(NOM)

/** La liste d'une garde de tête : « schéma.table|policy|commande|md5(using|with check) », dans l'ordre du texte. */
const listeDe = (texte: string) => {
  const m = /v_attendues constant text\[\] := array\[([\s\S]*?)\];/.exec(texte)
  return m ? [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]) : []
}
const ATTENDUES = listeDe(MIGRATION)
/** `schéma.table|policy|commande` d'une ligne de la liste. */
const identite = (ligne: string) => ligne.split('|').slice(0, 3).join('|')
const LETTRE: Record<PolicyDuSchema['commande'], string> = { all: '*', select: 'r', insert: 'a', update: 'w', delete: 'd' }
const identiteDe = (p: PolicyDuSchema) => `${p.table}|${p.nom}|${LETTRE[p.commande]}`
/** Les instructions du texte hors des deux blocs DO (la garde de tête, la garde de fin) et des commentaires. */
const horsDesGardes = (texte: string) =>
  sansCommentaires(texte).replace(/^do \$(garde|fin)\$[\s\S]*?^\$\1\$;/gm, '').split('\n').map((l) => l.trim()).filter(Boolean)
const changements = (texte: string) =>
  horsDesGardes(texte).map((l) => /^alter policy (\w+) on (public|storage)\.(\w+) to (\w+);$/i.exec(l))
const auRolePublic = (p: PolicyDuSchema) =>
  /^(public|storage)\./.test(p.table) && p.roles.includes('public')

describe('les policies d’avant aux seuls comptes connectés (la préparée n° 58)', () => {
  it('une seule migration, préparée (puis rangée dans l’export sous sa version) ; son retour, son bloc PU et sa ligne au banc', () => {
    expect(LA_MIGRATION).toHaveLength(1)
    expect(LA_MIGRATION[0]).toMatch(new RegExp(`^supabase/(preparees/20261219120000|schema/\\d{14})_${NOM}\\.sql$`))
    expect(existsSync(resolve(RACINE, CHEMIN_DU_RETOUR))).toBe(true)
    expect(BLOC_PU).toContain(`'${EMPREINTE}'`)
    const tableau = JSON.parse(lire('outils/preparees/tableau.json')) as { preparees: { fichier: string; essais: string[] }[] }
    const ligne = tableau.preparees.find((p) => p.fichier.endsWith(`_${NOM}.sql`))
    if (rangee) expect(ligne).toBeUndefined()
    else expect(ligne?.essais.length).toBeGreaterThanOrEqual(8)
  })

  it('cinquante-trois lignes, uniques, dans l’ordre « C », dont l’empreinte est celle de la garde de fin, du retour et de rls.sql', () => {
    expect(ATTENDUES).toHaveLength(53)
    expect(new Set(ATTENDUES).size).toBe(53)
    for (const l of ATTENDUES) expect(l).toMatch(/^(public|storage)\.\w+\|\w+\|[*rawd]\|[0-9a-f]{32}$/)
    // Des lignes en ASCII : l'ordre des unités de code de JavaScript est celui de `collate "C"`.
    expect([...ATTENDUES].sort()).toEqual(ATTENDUES)
    expect(md5(ATTENDUES.join('\n'))).toBe(EMPREINTE)
    expect(sansCommentaires(MIGRATION)).toContain(`v_empreinte is distinct from '${EMPREINTE}'`)
    expect(sansCommentaires(RETOUR)).toContain(`v_empreinte is distinct from '${EMPREINTE}'`)
    expect(listeDe(RETOUR)).toEqual(ATTENDUES)
    // Les trois que la relecture a nommées sont dans la liste.
    for (const nom of ['controles_releves_bancaires|controles_releves_bancaires_all|*', 'pieces|pieces_update|w', 'pieces|pieces_delete|d']) {
      expect(ATTENDUES.map(identite)).toContain(`public.${nom}`)
    }
  })

  it('cinquante-trois `alter policy … to authenticated`, un par ligne de la liste, et rien d’autre ; le retour, les mêmes `to public`', () => {
    for (const [texte, role] of [[MIGRATION, 'authenticated'], [RETOUR, 'public']] as const) {
      const lus = changements(texte)
      expect(lus.every((m) => m !== null), role).toBe(true)
      expect(lus.map((m) => `${m![2]}.${m![3]}|${m![1]}`)).toEqual(ATTENDUES.map((l) => l.split('|').slice(0, 2).join('|')))
      expect(new Set(lus.map((m) => m![4]))).toEqual(new Set([role]))
    }
    // Les deux gardes, et aucune autre instruction qui crée ou change un objet.
    for (const texte of [MIGRATION, RETOUR]) {
      expect(sansCommentaires(texte).match(/^do \$(garde|fin)\$$/gm)).toEqual(['do $garde$', 'do $fin$'])
      expect(sansCommentaires(texte)).not.toMatch(/\b(create|grant|revoke|comment on)\b/i)
    }
  })

  it('dans l’export, les policies de public et de storage au rôle public sont les cinquante-trois de la liste ; après elle, aucune', () => {
    const exportSeul = [...policiesDuSchema(fichiersDuSchema()).policies.values()]
    const demain = [...policiesDuSchema([...fichiersDuSchema(), ...fichiersPrepares()]).policies.values()]
    const attendues = ATTENDUES.map(identite).sort()
    const apres = rangee ? exportSeul : demain
    if (!rangee) {
      const publiques = exportSeul.filter(auRolePublic)
      expect(publiques.map(identiteDe).sort()).toEqual(attendues)
      // Chacune au seul rôle public, permissive : ce que la garde de tête exige avant de rien changer.
      for (const p of publiques) expect([p.roles, p.permissive], identiteDe(p)).toEqual([['public'], true])
    }
    expect(apres.filter(auRolePublic).map(identiteDe)).toEqual([])
    const passees = apres.filter((p) => attendues.includes(identiteDe(p)))
    expect(passees).toHaveLength(53)
    for (const p of passees) expect([p.roles, p.permissive], identiteDe(p)).toEqual([['authenticated'], true])
  })

  it('les gardes : la tête refuse un écart et une seconde application, la fin relit les mêmes identifiants à authenticated seul', () => {
    const code = sansCommentaires(MIGRATION)
    expect(code).toContain('est déjà en base : elle ne s\'\'applique pas deux fois.')
    expect(code).toContain('rien n\'\'est changé, la relire avant de l\'\'appliquer.')
    expect(code).toContain('(p.polroles <> array[0]::oid[] or not p.polpermissive)')
    expect(code.match(/set_config\('jd\.policies_anciennes'/g)).toHaveLength(1)
    expect(code).toContain("current_setting('jd.policies_anciennes', true)")
    expect(code).toMatch(/p\.polpermissive\s+and p\.polroles = array\[to_regrole\('authenticated'\)\]::oid\[\]\) l;/)
    expect(code).toContain('v_nombre <> 53')
    const retour = sansCommentaires(RETOUR)
    expect(retour).toContain('n\'\'est pas en base : rien n\'\'est rendu.')
    expect(retour).toContain('v_publiques <> 0')
    expect(retour).toContain('p.polroles = array[0]::oid[]) l;')
  })

  it('le délai d’attente d’un verrou est la première instruction de la garde de tête, dans la migration comme dans son retour', () => {
    // Trente-six relations sous verrou exclusif jusqu'à la fin de la transaction : sans ce délai, une transaction qui tient
    // l'une d'elles fait attendre la migration, et l'application derrière elle, jusqu'à l'abandon de PostgREST (8 s). Joué sur
    // une copie de réplique le 19/12/2026 : l'échec vers 3 s, rien de changé, la requête de l'application servie.
    for (const [nom, texte] of [['la migration', MIGRATION], ['le retour', RETOUR]] as const) {
      const code = sansCommentaires(texte)
      // La garde de tête est la première instruction du texte : rien ne prend un verrou avant le délai.
      expect(code.trimStart().startsWith('do $garde$\n'), nom).toBe(true)
      const garde = /^do \$garde\$\n[\s\S]*?^\$garde\$;$/m.exec(code)?.[0] ?? ''
      const debut = /^begin$/m.exec(garde)
      expect(debut, nom).not.toBeNull()
      const corps = garde.slice((debut?.index ?? garde.length) + 'begin'.length)
      expect(corps.split('\n').map((l) => l.trim()).find(Boolean), nom).toBe("perform set_config('lock_timeout', '3s', true);")
      // Posé une fois, local à la transaction (`true`), et nulle part ailleurs.
      expect(code.match(/lock_timeout/gi), nom).toHaveLength(1)
    }
  })

  it('le bloc PU de rls.sql : en attente avant elle, jugé après, et deux mutations', () => {
    expect(BLOC_PU).toContain('EN ATTENTE de la migration policies_anciennes_aux_seuls_connectes')
    expect(BLOC_PU).toContain('elsif n = 53 and empreinte = empreinte_d_hier then')
    expect(BLOC_PU.match(/'M-PU[12] — /g)).toHaveLength(2)
    expect(BLOC_PU).toContain('create policy rls_essai_sans_clause_to on public.controles_releves_bancaires for select using (false);')
    expect(BLOC_PU).toContain('alter policy pieces_update on public.pieces to public;')
    expect(BLOC_PU).toContain('alter policy pieces_update on public.pieces to authenticated;')
  })

  it('le texte passe par l’outil : aucune instruction qui retire, ni barre oblique inverse ni retour chariot', () => {
    for (const texte of [MIGRATION, RETOUR]) {
      expect(texte).not.toMatch(/\\/)
      expect(texte).not.toMatch(/\r/)
      // Commentaires compris : le détecteur de l'outil lit tout le texte.
      expect(texte).not.toMatch(/\b(drop|truncate)\b/i)
      expect(texte).not.toMatch(/\bdelete\s+from\b/i)
      // Le mot anglais de la suppression ne paraît qu'en fin d'un nom de policy.
      expect(texte.match(/delete/gi)?.length ?? 0).toBe(texte.match(/\w+_delete\b/g)?.length ?? 0)
    }
    expect(MIGRATION).toContain('L\'outil l\'applique')
    expect(RETOUR).toContain('À ACCORDER\n-- PAR LE CABINET')
  })
})
