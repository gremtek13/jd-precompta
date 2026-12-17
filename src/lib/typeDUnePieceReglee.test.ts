import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { definitionsSql, fichiersDuSchema, migrationRangee } from '../test/schema'
import {
  refusDuTypeDUnePieceReglee, TYPE_D_UNE_PIECE_CAISSE_ILLISIBLE, TYPE_D_UNE_PIECE_PAYEE_PAR_LA_CAISSE, TYPE_D_UNE_PIECE_RAPPROCHEE,
} from './typeDUnePieceReglee'

// PIECE-TYPE-Q1 (A), 14/12/2026 : le type d'une pièce rapprochée ou payée par la caisse ne change pas, à l'écran.
describe('le type d’une pièce réglée', () => {
  const base = { typeEnregistre: 'achat' as const, typeSaisi: 'vente' as const, rapprochee: false, paiementsDeCaisse: 'aucun' as const }
  it('rien quand le type ne change pas, ni quand rien ne règle la pièce', () => {
    expect(refusDuTypeDUnePieceReglee({ ...base, typeSaisi: 'achat', rapprochee: true, paiementsDeCaisse: 'au_moins_un' })).toBeNull()
    expect(refusDuTypeDUnePieceReglee(base)).toBeNull()
  })
  it('la pièce rapprochée d’abord, puis le paiement de la caisse, puis la caisse illisible', () => {
    expect(refusDuTypeDUnePieceReglee({ ...base, rapprochee: true, paiementsDeCaisse: 'au_moins_un' })).toBe(TYPE_D_UNE_PIECE_RAPPROCHEE)
    expect(refusDuTypeDUnePieceReglee({ ...base, paiementsDeCaisse: 'au_moins_un' })).toBe(TYPE_D_UNE_PIECE_PAYEE_PAR_LA_CAISSE)
    expect(refusDuTypeDUnePieceReglee({ ...base, paiementsDeCaisse: 'inconnus' })).toBe(TYPE_D_UNE_PIECE_CAISSE_ILLISIBLE)
    expect(refusDuTypeDUnePieceReglee({ ...base, typeSaisi: 'autre', rapprochee: true })).toBe(TYPE_D_UNE_PIECE_RAPPROCHEE)
  })
})

// LA GARDE EN BASE (PIECETYPEQ1-Q1 (A), la n° 54 `type_d_une_piece_reglee`, préparée le 17/12/2026, appliquée par l'outil le même
// jour sur l'accord du cabinet, PIECETYPE-migration (A), 325, et rangée dans l'export sous la version de sa ligne d'historique) :
// ses deux refus sont, mot pour mot, ceux de ce module, sous le même code et dans le même ordre ; ses prédicats sont ceux que
// l'écran lit ; elle se range après les gardes que la fiche dit avant ce module. Ce que la base en fait, l'essai le joue :
// supabase/essais/typeDUnePieceReglee.sql (et l'étape 214c de caisse.sql, jugée dans les deux états : le retour peut la défaire).
const RACINE = new URL('../../', import.meta.url).pathname
const NOM = 'type_d_une_piece_reglee'
const LA_MIGRATION = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261217104600_retour_${NOM}.sql`), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/typeDUnePieceReglee.sql'), 'utf8')
const CAISSE = readFileSync(resolve(RACINE, 'supabase/essais/caisse.sql'), 'utf8')
const FICHE = readFileSync(resolve(RACINE, 'src/pages/dossier/FichePiece.tsx'), 'utf8')
const RATTACHEMENT = readFileSync(resolve(RACINE, 'src/lib/rattachement.ts'), 'utf8')
/** Le texte d'une migration sans ses commentaires de ligne. */
const sansCommentaires = (sql: string) => sql.replace(/--.*$/gm, '')
/** Un texte tel qu'un littéral SQL l'écrit : l'apostrophe droite doublée. */
const enSql = (texte: string) => texte.replace(/'/g, "''")
const md5 = (texte: string) => createHash('md5').update(texte.replace(/\r/g, ''), 'utf8').digest('hex')
/** Le corps tel que la base le garde (`prosrc`) : ce qui suit le délimiteur ouvrant, jusqu'au délimiteur fermant exclu. */
const prosrc = (definition: string) => {
  const ouverture = /\$(\w*)\$/.exec(definition)!
  return definition.slice(ouverture.index + ouverture[0].length)
}
/** La garde posée par la migration, de son `create function` à son délimiteur fermant exclu (la seule définition du fichier). */
const LES_GARDES = definitionsSql('garder_type_d_une_piece_reglee', [{ chemin: LA_MIGRATION[0], texte: MIGRATION }])
const LA_GARDE = LES_GARDES[0].definition

describe('le type d’une pièce réglée, en base (la n° 54, en production depuis 325)', () => {
  it('rangée dans l’export sous la version de sa ligne d’historique, une seule fois, à son texte d’hier ; plus préparée ni au tableau du banc ; son retour et son essai restent', () => {
    expect(LA_MIGRATION).toEqual([`supabase/schema/20261217170000_${NOM}.sql`])
    expect(LES_GARDES).toHaveLength(1)
    expect(migrationRangee(NOM)).toBe(true)
    // Le texte appliqué, à l'octet : l'empreinte du fichier préparé, égale à celle de la ligne d'historique (relevée le 17/12/2026).
    expect(createHash('md5').update(MIGRATION, 'utf8').digest('hex')).toBe('409175cbe967c5a5ebded3dfc8de2064')
    expect(existsSync(resolve(RACINE, 'supabase/essais/typeDUnePieceReglee.sql'))).toBe(true)
    expect(existsSync(resolve(RACINE, `supabase/preparees/retour/20261217104600_retour_${NOM}.sql`))).toBe(true)
    const tableau = JSON.parse(readFileSync(resolve(RACINE, 'outils/preparees/tableau.json'), 'utf8')) as {
      ordre_de_la_chaine: string[]; preparees: { no: string; fichier: string }[]
    }
    expect(tableau.preparees.filter((p) => p.no === '54' || p.fichier.endsWith(`_${NOM}.sql`))).toEqual([])
    expect(tableau.ordre_de_la_chaine).not.toContain('54')
  })

  it('la garde dit les deux refus du module, mot pour mot, sous 23514, la pièce rapprochée d’abord ; la caisse illisible reste à l’écran', () => {
    const code = sansCommentaires(LA_GARDE)
    const rapprochee = code.indexOf(`raise exception '${enSql(TYPE_D_UNE_PIECE_RAPPROCHEE)}'\n      using errcode = '23514';`)
    const payee = code.indexOf(`raise exception '${enSql(TYPE_D_UNE_PIECE_PAYEE_PAR_LA_CAISSE)}'\n      using errcode = '23514';`)
    expect(rapprochee).toBeGreaterThan(-1)
    expect(payee).toBeGreaterThan(rapprochee)
    expect(code.match(/raise exception/g)).toHaveLength(2)
    expect(MIGRATION).not.toContain(TYPE_D_UNE_PIECE_CAISSE_ILLISIBLE.slice(0, 40))
  })

  it('ses prédicats sont ceux que l’écran lit : le mouvement rapproché, la part d’un mouvement rapproché et marqué, le paiement non retiré', () => {
    const code = sansCommentaires(LA_GARDE)
    // `paiementsDesPieces` (lib/rattachement.ts), que la fiche lit par `piecesRapprochees` de l'onglet Pièces.
    expect(RATTACHEMENT).toContain("if (ligne.statut !== 'rapprochee' || !ligne.piece_id) continue")
    expect(code).toContain("from public.lignes_bancaires l where l.piece_id = old.id and l.statut = 'rapprochee')")
    expect(RATTACHEMENT).toContain("if (!mouvement || mouvement.statut !== 'rapprochee' || !mouvement.reglement_groupe) continue")
    expect(code).toContain("where g.piece_id = old.id and l.statut = 'rapprochee' and l.reglement_groupe)")
    // Le paiement de la caisse, tel que la fiche le cherche.
    expect(FICHE).toContain("o.genre === 'paiement' && o.piece_id === pieceMarquee.id && o.retire_le == null")
    expect(code).toContain("from public.operations_caisse o where o.piece_id = old.id and o.genre = 'paiement' and o.retire_le is null)")
    // Le virement mixte (`encaissees`) n'a pas de prédicat ici : sa pièce est l'exemplaire désigné de sa facture, dont la garde de
    // l'exemplaire refuse tout changement de type — elle tire avant (le rang, plus bas), et la garde de tête la relit à l'empreinte.
    expect(RATTACHEMENT).toContain("if (!mouvement || mouvement.statut !== 'rapprochee' || !mouvement.encaissements_de_factures) continue")
    expect(code).not.toContain('encaissements_de_factures')
    expect(prosrc(definitionsSql('garder_exemplaire_facture', fichiersDuSchema()).at(-1)!.definition))
      .toContain('elle reste une pièce de vente — défaire d\'\'abord la désignation.')
  })

  it('elle tire quand le type change, sans liste de colonnes, après l’exemplaire et la caisse que la fiche dit avant ce module, avant la dernière', () => {
    const code = sansCommentaires(MIGRATION)
    expect(code).toContain('create trigger pieces_reglees_gardent_leur_type\n  before update on public.pieces\n'
      + '  for each row when (old.type_piece is distinct from new.type_piece) execute function public.garder_type_d_une_piece_reglee();')
    // L'ordre de la fiche : l'exemplaire, puis la caisse, puis ce module…
    const exemplaire = FICHE.indexOf('refusDuFormulaireDeLaPiece(pieceMarquee')
    const caisse = FICHE.indexOf('refusDuTypeDeLaPiece(pieceMarquee')
    const reglee = FICHE.indexOf('refusDuTypeDUnePieceReglee({')
    expect(exemplaire).toBeGreaterThan(-1)
    expect(caisse).toBeGreaterThan(exemplaire)
    expect(reglee).toBeGreaterThan(caisse)
    // … celui des déclencheurs, rangés par leur nom (l'ordre « C », celui de PostgreSQL et du tri d'un tableau de JavaScript), que
    // la garde de fin relit.
    const noms = ['pieces_exemplaire_de_facture', 'pieces_payees_par_la_caisse', 'pieces_reglees_gardent_leur_type', 'pieces_vers_un_autre_dossier']
    expect([...noms].sort()).toEqual(noms)
    expect(code).toContain(`'^_acces_avant_les_gardes,(.*,)?${noms.join(',(.*,)?')}$'`)
  })

  it('les fonctions que sa garde de tête suppose sont, à l’empreinte de leur corps, celles de l’export (d’avant elle, une fois rangée)', () => {
    const tete = /\bdo\s+\$garde\$([\s\S]*?)\$garde\$/.exec(sansCommentaires(MIGRATION))![1]
    const supposees = [...tete.matchAll(/\('public\.(\w+)\(([^)]*)\)', '([0-9a-f]{32})'\)/g)]
    expect(supposees.map((m) => m[1])).toEqual(['acces_avant_les_gardes', 'garder_exemplaire_facture', 'defaire_exemplaire_facture',
      'garder_piece_payee_par_la_caisse', 'regler_piece_par_la_caisse', 'remplacer_paiement_par_la_caisse'])
    // Préparée, elle s'appliquera sur la base que l'export décrit en entier ; rangée, elle s'est appliquée sur celle d'avant elle,
    // et une migration plus récente qui changerait l'une de ces fonctions ne la rend pas fausse après coup.
    const rangee = migrationRangee(NOM)
    const avant = fichiersDuSchema().filter((f) => !rangee || f.chemin < LA_MIGRATION[0])
    for (const [, nom, , empreinte] of supposees) {
      expect(md5(prosrc(definitionsSql(nom, avant).at(-1)!.definition)), nom).toBe(empreinte)
    }
  })

  it('par l’outil : ni mot qui retienne l’outil, ni barre oblique inverse, ni fonction remplacée ; une garde qu’aucun rôle de l’API n’exécute', () => {
    expect(MIGRATION).not.toMatch(/\b(drop|delete|truncate)\b/i)
    expect(MIGRATION).not.toContain('\\')
    const code = sansCommentaires(MIGRATION)
    expect(code).not.toMatch(/create or replace/i)
    expect(code.match(/create function/gi)).toHaveLength(1)
    expect(code).toContain('create function public.garder_type_d_une_piece_reglee() returns trigger\nlanguage plpgsql security definer set search_path = public as $$')
    expect(code).toContain('revoke all on function public.garder_type_d_une_piece_reglee() from public, anon, authenticated, service_role;')
  })

  it('l’empreinte du corps que la garde de fin, le retour et l’essai attendent est celle du corps écrit', () => {
    const empreinte = md5(prosrc(LA_GARDE))
    expect(MIGRATION).toContain(`md5(replace(p.prosrc, chr(13), '')) = '${empreinte}'`)
    expect(RETOUR).toContain(`is distinct from '${empreinte}'`)
    expect(ESSAI).toContain(empreinte)
  })

  it('le retour ne retire que la garde et son déclencheur ; l’essai attend les deux refus, et caisse.sql le refus du paiement', () => {
    const code = sansCommentaires(RETOUR)
    expect(code.match(/\bdrop\b/gi)).toHaveLength(2)
    expect(code).toContain('drop trigger pieces_reglees_gardent_leur_type on public.pieces;')
    expect(code).toContain('drop function public.garder_type_d_une_piece_reglee();')
    expect(ESSAI).toContain(`'${enSql(TYPE_D_UNE_PIECE_RAPPROCHEE)}'`)
    expect(ESSAI).toContain(`'${enSql(TYPE_D_UNE_PIECE_PAYEE_PAR_LA_CAISSE)}'`)
    expect(CAISSE).toContain(`sqlerrm <> '${enSql(TYPE_D_UNE_PIECE_PAYEE_PAR_LA_CAISSE)}'`)
  })
})
