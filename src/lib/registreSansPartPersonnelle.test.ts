import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REFUS_DES_FONCTIONS_DE_LA_PART } from './partNonDeductibleVue'
import {
  MOTIF_D_UNE_CANDIDATE_A_PART_PERSONNELLE, REGISTRE_SANS_PART_EN_BASE_PREVU, refusDesPairesALaRestauration,
} from './registreSansPartPersonnelle'

// LE REGISTRE SANS PART PERSONNELLE, EN BASE (PARTNDR-Q1 (A), la préparée n° 40, 308) : le drapeau suit le fichier de la migration ; les
// deux refus que l'écran dit avant le clic sont, mot pour mot, ceux de ses deux déclencheurs ; la restauration consulte son refus
// avant toute écriture, sous le drapeau. Ce que la base fait des deux gardes, l'essai le joue :
// supabase/essais/registreSansPartPersonnelle.sql.
const RACINE = process.cwd()
const NOM = 'registre_sans_part_personnelle'
const LA_MIGRATION = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261208100100_retour_${NOM}.sql`), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/registreSansPartPersonnelle.sql'), 'utf8')
const SAUVEGARDE = readFileSync(resolve(RACINE, 'src/lib/sauvegardeDonnees.ts'), 'utf8')
const ECRAN = readFileSync(resolve(RACINE, 'src/pages/dossier/ImmobilisationsTab.tsx'), 'utf8')
/** Le texte d'une migration sans ses commentaires de ligne. */
const sansCommentaires = (sql: string) => sql.replace(/--.*$/gm, '')
/** Un texte tel qu'un littéral SQL l'écrit : l'apostrophe droite doublée. */
const enSql = (texte: string) => texte.replace(/'/g, "''")
/** Le corps d'une fonction de la migration, de son `create function` à la fin de son corps. */
const corps = (fonction: string) => {
  const code = sansCommentaires(MIGRATION)
  const debut = code.search(new RegExp(`create function public\\.${fonction}\\(\\)`, 'i'))
  expect(debut, fonction).toBeGreaterThan(-1)
  return code.slice(debut, code.indexOf('$$;', code.indexOf('$$', debut) + 2))
}

describe('le registre sans part personnelle, en base : le drapeau et les fichiers', () => {
  it('se lève avec la migration dans l’export (308, 09/12/2026), qui n’est plus préparée ; son retour et son essai restent', () => {
    const exportee = readdirSync(resolve(RACINE, 'supabase/schema')).some((f) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(f))
    expect(REGISTRE_SANS_PART_EN_BASE_PREVU).toBe(exportee)
    expect(REGISTRE_SANS_PART_EN_BASE_PREVU).toBe(true)
    expect(LA_MIGRATION).toEqual([`supabase/schema/20261209124107_${NOM}.sql`])
    expect(existsSync(resolve(RACINE, 'supabase/essais/registreSansPartPersonnelle.sql'))).toBe(true)
  })

  it('la migration pose deux gardes, chacune sous le refus que l’écran dit, et n’en remplace aucune', () => {
    const code = sansCommentaires(MIGRATION)
    expect(code.match(/create function/gi)).toHaveLength(2)
    expect(code.match(/^create trigger/gim)).toHaveLength(2)
    expect(code).not.toMatch(/create or replace/i)
    // Le côté du registre : l'inscription d'une pièce, ou un bien qui change de pièce ; la pièce lue sous son verrou partagé, qui
    // attend une pose en cours (la course de 299 fermée).
    expect(code).toContain('before insert or update of piece_id on public.immobilisations')
    const registre = corps('garder_piece_du_registre_sans_part')
    expect(registre).toContain(`raise exception '${enSql(MOTIF_D_UNE_CANDIDATE_A_PART_PERSONNELLE)}'\n      using errcode = '23514';`)
    expect(registre).toMatch(/from public\.pieces p where p\.id = new\.piece_id for share;/)
    // Le côté de la pièce : toute écriture d'une pièce qui porte une part, devant un bien qui la cite — les mots de la fonction
    // de pose, que la fiche d'une pièce dit déjà avant le clic.
    expect(code).toContain('before update on public.pieces')
    expect(corps('garder_part_hors_du_registre'))
      .toContain(`raise exception '${enSql(REFUS_DES_FONCTIONS_DE_LA_PART.immobilisee)}'\n      using errcode = '23514';`)
    // Deux gardes `security definer` (une lecture que la RLS filtrerait laisserait passer), qu'aucun rôle de l'API n'exécute.
    expect(code.match(/language plpgsql security definer set search_path = public as \$\$/g)).toHaveLength(2)
    for (const f of ['garder_piece_du_registre_sans_part', 'garder_part_hors_du_registre']) {
      expect(code).toContain(`revoke all on function public.${f}() from public, anon, authenticated, service_role;`)
    }
    // Par l'outil : aucun des mots qui retiennent l'outil d'application.
    expect(code).not.toMatch(/\b(drop|delete|truncate)\b/i)
  })

  it('le retour ne retire que ces deux gardes ; l’essai attend leurs deux refus', () => {
    const code = sansCommentaires(RETOUR)
    expect(code.match(/\bdrop\b/g)).toHaveLength(4)
    expect(code).toContain('drop trigger immobilisations_tient_sa_piece_sans_part on public.immobilisations;')
    expect(code).toContain('drop function public.garder_piece_du_registre_sans_part();')
    expect(code).toContain('drop trigger pieces_part_personnelle_hors_du_registre on public.pieces;')
    expect(code).toContain('drop function public.garder_part_hors_du_registre();')
    expect(ESSAI).toContain(`'${enSql(MOTIF_D_UNE_CANDIDATE_A_PART_PERSONNELLE)}'`)
    expect(ESSAI).toContain(`'${enSql(REFUS_DES_FONCTIONS_DE_LA_PART.immobilisee)}'`)
  })

  it('l’écran lit le refus du module, sans le recopier ; la restauration le consulte avant toute écriture, sous le drapeau', () => {
    expect(ECRAN).toContain("import { MOTIF_D_UNE_CANDIDATE_A_PART_PERSONNELLE } from '../../lib/registreSansPartPersonnelle'")
    expect(ECRAN).not.toContain('Cette pièce porte une part personnelle')
    expect(SAUVEGARDE).toContain('refus.push(...refusDesPairesALaRestauration(contenu, REGISTRE_SANS_PART_EN_BASE_PREVU))')
  })
})

describe('le registre sans part personnelle, en base : la restauration', () => {
  const contenu = {
    pieces: [
      { id: 'p-part', part_personnelle_raison: 'usage_mixte' },
      { id: 'p-repas', part_personnelle_raison: 'repas' },
      { id: 'p-sans', part_personnelle_raison: null },
      { id: 'p-avant' },
    ],
    immobilisations: [
      { id: 'b1', piece_id: 'p-part', libelle: 'Ordinateur' },
      { id: 'b2', piece_id: 'p-sans', libelle: 'Fauteuil' },
      { id: 'b3', piece_id: 'p-avant', libelle: 'Table' },
      { id: 'b4', piece_id: null, libelle: 'Bien repris' },
    ],
  }

  it('se refuse sous la migration seulement, et nomme le bien qui cite une pièce à part', () => {
    expect(refusDesPairesALaRestauration(contenu, false)).toEqual([])
    expect(refusDesPairesALaRestauration(contenu, true)).toEqual([
      'La sauvegarde porte 1 bien du registre qui cite une pièce portant une part personnelle (« Ordinateur ») : la base ne le'
        + ' réinsère plus (PARTNDR-Q1). La restauration s’arrêterait à lui, le dossier à moitié écrit ; elle se refuse donc avant'
        + ' toute écriture.',
    ])
  })

  it('s’accorde au pluriel', () => {
    const deux = { ...contenu, immobilisations: [...contenu.immobilisations, { id: 'b5', piece_id: 'p-repas', libelle: 'Écran' }] }
    const [refus] = refusDesPairesALaRestauration(deux, true)
    expect(refus).toContain('2 biens du registre qui citent une pièce portant une part personnelle (« Ordinateur », « Écran ») : la base'
      + ' ne les réinsère plus')
    expect(refus).toContain('s’arrêterait à eux')
  })

  it('passe une sauvegarde sans couple : une pièce à part hors du registre, une sauvegarde d’avant la part, vide', () => {
    expect(refusDesPairesALaRestauration({ ...contenu, immobilisations: contenu.immobilisations.slice(1) }, true)).toEqual([])
    expect(refusDesPairesALaRestauration({ pieces: [{ id: 'p-avant' }], immobilisations: [{ piece_id: 'p-avant' }] }, true)).toEqual([])
    expect(refusDesPairesALaRestauration({}, true)).toEqual([])
  })
})
