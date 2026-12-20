import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// LA GARDE DE LA SUPPRESSION D'UN MOUVEMENT LIÉ (MOUV-SUPPR-Q1, la n° 62 `mouvement_lie_ne_se_supprime_pas`, préparée le
// 19/12/2026, collée le 20/12/2026, 332). Ce que la base fait, l'essai le joue sur une réplique (supabase/essais/mouvementLieNeSeSupprimePas.sql) ;
// ici, le texte : son jugement est celui de la préparée 61 (MOUV-DATE-Q1) à la lettre — deux fonctions à part, que le cabinet peut
// accepter l'une sans l'autre, et qui disent la même chose d'un mouvement —, la cascade du dossier passe sous la forme que le
// contrôle 141 de validationExercice.sql reconnaît, le refus de la base est celui que l'essai attend, son rang tient par son nom,
// le texte se pose par l'outil, et le retour ne retire que ce qu'elle pose.
const RACINE = new URL('../../', import.meta.url).pathname
const trouver = (nom: string) => ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${nom}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const LA_MIGRATION = trouver('mouvement_lie_ne_se_supprime_pas')
const LA_61 = trouver('mouvement_ecrit_garde_sa_date')
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR_CHEMIN = 'supabase/preparees/retour/20261219180100_retour_mouvement_lie_ne_se_supprime_pas.sql'
const ESSAI_CHEMIN = 'supabase/essais/mouvementLieNeSeSupprimePas.sql'
const sansCommentaires = (sql: string) => sql.replace(/--.*$/gm, '')
/** Le jugement : de `v_raison := case` à son `end;`, tel que la fonction le porte. */
const jugement = (sql: string) => {
  const m = /v_raison := case\n[\s\S]*?\n {2}end;/.exec(sansCommentaires(sql))
  return m ? m[0] : null
}

describe('la garde de la suppression d’un mouvement lié (la préparée n° 62)', () => {
  it('une seule migration, préparée (puis rangée dans l’export sous sa version) ; son retour et son essai existent', () => {
    expect(LA_MIGRATION).toHaveLength(1)
    expect(LA_MIGRATION[0]).toMatch(/^supabase\/(preparees\/20261219180000|schema\/\d{14})_mouvement_lie_ne_se_supprime_pas\.sql$/)
    expect(existsSync(resolve(RACINE, RETOUR_CHEMIN)) || LA_MIGRATION[0].startsWith('supabase/schema/')).toBe(true)
    expect(existsSync(resolve(RACINE, ESSAI_CHEMIN))).toBe(true)
  })

  it('son jugement est celui de la préparée 61, à la lettre', () => {
    expect(LA_61).toHaveLength(1)
    const le62 = jugement(MIGRATION)
    const le61 = jugement(readFileSync(resolve(RACINE, LA_61[0]), 'utf8'))
    expect(le62).not.toBeNull()
    // Les sept raisons, dans l'ordre : le statut, le virement personnel, puis les cinq tables qui écrivent ou classent.
    expect(le62!.match(/\bwhen\b/g)).toHaveLength(7)
    expect(le62).toBe(le61)
  })

  it('la cascade du dossier passe d’abord, sous la forme que le contrôle 141 reconnaît', () => {
    const code = sansCommentaires(MIGRATION)
    const cascade = code.indexOf('if not exists (select 1 from public.dossiers where id = old.dossier_id) then\n    return old;')
    expect(cascade).toBeGreaterThan(0)
    expect(cascade).toBeLessThan(code.indexOf('v_raison := case'))
    expect(code).toContain('security definer\nset search_path = public')
    expect(code).toContain('revoke all on function public.garder_suppression_d_un_mouvement_lie() from public, anon, authenticated, service_role;')
  })

  it('le refus que la base rend est celui que l’essai attend, et il vouvoie', () => {
    const gabarit = /raise exception '(Le mouvement du relevé du % \(% €\) est déjà % : [^']*(?:''[^']*)*)',/.exec(MIGRATION)
    expect(gabarit).not.toBeNull()
    const attendu = /refus constant text := 'l''appel : 23514 ((?:[^']|'')*)';/.exec(readFileSync(resolve(RACINE, ESSAI_CHEMIN), 'utf8'))
    expect(attendu).not.toBeNull()
    const rendu = gabarit![1].replace('%', '05/03/2025').replace('%', '-100,00').replace('%', '{RAISON}')
    expect(rendu).toBe(attendu![1])
    expect(rendu).toContain("Retirez d''abord")
  })

  it('son rang tient par son nom : après le gel, avant la garde de la caisse, celle de la 61 et le changement de dossier', () => {
    const noms = ['lignes_bancaires_figees_par_la_validation', 'lignes_bancaires_liees_ne_se_suppriment_pas',
      'lignes_bancaires_sur_la_caisse_depuis_l_ouverture', 'lignes_bancaires_une_fois_ecrites_gardent_date_et_montant',
      'lignes_bancaires_vers_un_autre_dossier']
    // L'ordre des noms de la base, octet par octet (`collate "C"`).
    expect([...noms].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))).toEqual(noms)
    expect(MIGRATION).toContain('create trigger lignes_bancaires_liees_ne_se_suppriment_pas\n  before delete on public.lignes_bancaires\n  for each row\n')
  })

  it('le texte se pose par l’outil : aucune instruction de retrait ni de vidage, aucune barre oblique inverse', () => {
    expect(MIGRATION).not.toMatch(/\bdrop\b|\btruncate\b|\bdelete\s+from\b/i)
    expect(MIGRATION).not.toContain('\\')
  })

  it('le retour ne retire que le déclencheur et la fonction qu’elle pose', () => {
    if (!existsSync(resolve(RACINE, RETOUR_CHEMIN))) return
    const retour = sansCommentaires(readFileSync(resolve(RACINE, RETOUR_CHEMIN), 'utf8'))
    expect(retour.match(/\bdrop\b[^;]*;/gi)).toEqual([
      'drop trigger lignes_bancaires_liees_ne_se_suppriment_pas on public.lignes_bancaires;',
      'drop function public.garder_suppression_d_un_mouvement_lie();',
    ])
    expect(retour).not.toMatch(/\btruncate\b|\bdelete\s+from\b|\balter\b/i)
  })
})
