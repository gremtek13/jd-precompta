import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { definitionsSql, fichiersDuSchema, migrationRangee } from '../test/schema'
import { referenceDeLEcritureLibre } from './ecrituresLibresDesExports'
import {
  refusDeSuppressionParLesEcrituresLibres, remplacementDuFichierRetenu, type CitationDUneEcritureLibre,
  type CitationsDesEcrituresLibres,
} from './pieceCiteeParUneEcritureLibre'

// LA PIÈCE QU'UNE ÉCRITURE LIBRE FIGÉE CITE GARDE SON FICHIER ET SON IDENTITÉ, EN BASE (fiche P3-INTEG, option A1 ; la migration
// n° 63 `piece_citee_par_une_ecriture_libre_figee`, préparée le 19/12/2026, en production depuis le 25/12/2026, collée par le
// cabinet, 335). Ses refus disent, mot pour mot, ceux que l'écran dit avant le clic (lib/pieceCiteeParUneEcritureLibre.ts) ; sa
// règle du gel est celle de `contre_passer_ecriture_libre` ; elle tire à son rang, sous le verrou partagé de la validation, que
// l'essai ne juge pas à une session. Ce que la base en fait, l'essai le joue : supabase/essais/pieceCiteeParUneEcritureLibreFigee.sql
// (sur une réplique).
const RACINE = new URL('../../', import.meta.url).pathname
const NOM = 'piece_citee_par_une_ecriture_libre_figee'
/** La version de sa ligne d'historique, sous laquelle l'export la range (préparée sous 20261219190000). */
const VERSION = '20261220140000'
/** Le fichier de la migration, cherché dans l'export et parmi les préparées : il ne doit être qu'à un endroit. */
const LES_FICHIERS = ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const FICHIER = LES_FICHIERS[0]
const MIGRATION = readFileSync(resolve(RACINE, FICHIER), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261219190100_retour_${NOM}.sql`), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/pieceCiteeParUneEcritureLibreFigee.sql'), 'utf8')
const VALIDATION = readFileSync(resolve(RACINE, 'supabase/essais/validationExercice.sql'), 'utf8')
/** Le texte d'une migration sans ses commentaires de ligne. */
const sansCommentaires = (sql: string) => sql.replace(/--.*$/gm, '')
const md5 = (texte: string) => createHash('md5').update(texte.replace(/\r/g, ''), 'utf8').digest('hex')
/** Le corps tel que la base le garde (`prosrc`) : ce qui suit le délimiteur ouvrant, jusqu'au délimiteur fermant exclu. */
const prosrc = (definition: string) => {
  const ouverture = /\$(\w*)\$/.exec(definition)!
  return definition.slice(ouverture.index + ouverture[0].length)
}
const LES_GARDES = definitionsSql('garder_piece_citee_par_une_ecriture_libre_figee', [{ chemin: FICHIER, texte: MIGRATION }])
const LA_GARDE = LES_GARDES[0].definition
const CODE = sansCommentaires(LA_GARDE)

/** Une constante texte de l'essai (`nom constant text := '…';`), l'apostrophe droite dédoublée. */
function constanteDeLEssai(nom: string): string {
  const m = new RegExp(`\\b${nom} constant text := '((?:[^']|'')*)';`).exec(ESSAI)
  if (!m) throw new Error(`Constante ${nom} introuvable dans l'essai.`)
  return m[1].replace(/''/g, "'")
}

const D = 'da000000-0000-4000-8000-000000000001'
const PIECE = 'f1000000-0000-4000-8000-000000000001'
const citation = (exercice: number, numero: number, figee: boolean): CitationDUneEcritureLibre =>
  ({ exercice, numero, piece_citee_id: PIECE, figee })
const lues = (...citations: CitationDUneEcritureLibre[]): CitationsDesEcrituresLibres => ({ dossierId: D, etat: 'lues', citations })

// La garde compose ses phrases en SQL ; on les recompose ici des mêmes fragments, que le test suivant exige dans son code.
const enumeration = (r: readonly string[]) => (r.length === 1 ? r[0] : `${r.slice(0, -1).join(', ')} et ${r[r.length - 1]}`)
function phrasesDeLaGarde(citations: readonly CitationDUneEcritureLibre[]) {
  const triees = [...citations].sort((a, b) => a.exercice - b.exercice || a.numero - b.numero)
  const toutes = triees.map(referenceDeLEcritureLibre)
  const figees = triees.filter((c) => c.figee).map(referenceDeLEcritureLibre)
  const qui = toutes.length === 1 ? 'l’écriture libre ' + toutes[0] : 'les écritures libres ' + enumeration(toutes)
  const validees = figees.length === 1
    ? 'L’écriture ' + figees[0] + ' est d’un exercice validé : sa citation ne se retire plus'
    : 'Les écritures ' + enumeration(figees) + ' sont d’exercices validés : leur citation ne se retire plus'
  return {
    suppression: 'Cette pièce est citée par ' + qui + ' : elle ne se supprime plus, sauf avec son dossier. ' + validees
      + ', et la pièce reste au dossier.',
    fichier: 'Son fichier ne se remplace plus : ' + qui + (toutes.length === 1 ? ' cite' : ' citent') + ' ce fichier-là. ' + validees
      + ', et le fichier reste celui-ci.',
    identite: 'Cette pièce est citée par ' + qui + ' : le nom de son fichier, sa date de dépôt, son déposant et son dossier ne changent plus. '
      + validees + ', et la pièce reste telle qu’elle a été déposée.',
  }
}

describe('la pièce qu’une écriture libre figée cite, en base (la migration 63)', () => {
  it('rangée dans l’export sous sa version, sortie du tableau du banc et de la chaîne ; son retour et son essai existent', () => {
    expect(LES_GARDES).toHaveLength(1)
    expect(LES_FICHIERS).toEqual([`supabase/schema/${VERSION}_${NOM}.sql`])
    expect(migrationRangee(NOM)).toBe(true)
    expect(existsSync(resolve(RACINE, 'supabase/essais/pieceCiteeParUneEcritureLibreFigee.sql'))).toBe(true)
    const tableau = JSON.parse(readFileSync(resolve(RACINE, 'outils/preparees/tableau.json'), 'utf8')) as {
      ordre_de_la_chaine: string[]; preparees: { no: string; fichier: string }[]
    }
    expect(tableau.preparees.some((x) => x.no === '63' || x.fichier.endsWith(`_${NOM}.sql`))).toBe(false)
    expect(tableau.ordre_de_la_chaine).not.toContain('63')
  })

  it('les phrases que l’essai attend sont celles de l’écran, au singulier et au pluriel, dans l’ordre des exercices puis des numéros', () => {
    const pf = lues(citation(2024, 1, true))
    expect(constanteDeLEssai('suppression_pf')).toBe(refusDeSuppressionParLesEcrituresLibres(PIECE, pf))
    expect(constanteDeLEssai('fichier_pf')).toBe(remplacementDuFichierRetenu(D, PIECE, pf))
    // Données dans le désordre : l'écran et la garde trient.
    const pm = lues(citation(2025, 1, false), citation(2024, 3, true), citation(2024, 2, true))
    expect(constanteDeLEssai('suppression_pm')).toBe(refusDeSuppressionParLesEcrituresLibres(PIECE, pm))
    expect(constanteDeLEssai('fichier_pm')).toBe(remplacementDuFichierRetenu(D, PIECE, pm))
    const px = lues(citation(2025, 3, false), citation(2024, 4, true))
    expect(constanteDeLEssai('suppression_px')).toBe(refusDeSuppressionParLesEcrituresLibres(PIECE, px))
    const pb = lues(citation(2025, 1, true))
    expect(constanteDeLEssai('fichier_pb')).toBe(remplacementDuFichierRetenu(D, PIECE, pb))
    // Le reste de l'identité, que l'écran n'écrit jamais : la phrase de la suppression, sa fin dite pour l'identité.
    expect(constanteDeLEssai('identite_pf')).toBe(phrasesDeLaGarde([citation(2024, 1, true)]).identite)
    expect(constanteDeLEssai('identite_pm')).toBe(phrasesDeLaGarde(pm.etat === 'lues' ? pm.citations : []).identite)
  })

  it('la garde compose les phrases de l’écran : ses fragments, et les phrases recomposées, pour une, deux ou trois écritures', () => {
    for (const fragment of [
      "v_qui := case when cardinality(v_toutes) = 1 then 'l’écriture libre ' || v_toutes[1]",
      "else 'les écritures libres ' || array_to_string(v_toutes[1:cardinality(v_toutes) - 1], ', ') || ' et '\n                       || v_toutes[cardinality(v_toutes)] end;",
      "then 'L’écriture ' || v_figees[1] || ' est d’un exercice validé : sa citation ne se retire plus'",
      "else 'Les écritures ' || array_to_string(v_figees[1:cardinality(v_figees) - 1], ', ') || ' et '\n                            || v_figees[cardinality(v_figees)] || ' sont d’exercices validés : leur citation ne se retire plus' end;",
      "raise exception '%', 'Cette pièce est citée par ' || v_qui || ' : elle ne se supprime plus, sauf avec son dossier. '\n      || v_validees || ', et la pièce reste au dossier.' using errcode = '23514';",
      "raise exception '%', 'Son fichier ne se remplace plus : ' || v_qui\n      || case when cardinality(v_toutes) = 1 then ' cite' else ' citent' end || ' ce fichier-là. '\n      || v_validees || ', et le fichier reste celui-ci.' using errcode = '23514';",
      "raise exception '%', 'Cette pièce est citée par ' || v_qui\n    || ' : le nom de son fichier, sa date de dépôt, son déposant et son dossier ne changent plus. '\n    || v_validees || ', et la pièce reste telle qu’elle a été déposée.' using errcode = '23514';",
    ]) expect(CODE, fragment).toContain(fragment)
    expect(CODE.match(/raise exception/g)).toHaveLength(3)
    for (const cas of [
      [citation(2024, 1, true)],
      [citation(2024, 2, true), citation(2025, 1, false)],
      [citation(2025, 3, false), citation(2024, 4, true), citation(2024, 2, true)],
      [citation(2024, 7, true), citation(2024, 5, true)],
    ]) {
      const phrases = phrasesDeLaGarde(cas)
      expect(phrases.suppression).toBe(refusDeSuppressionParLesEcrituresLibres(PIECE, lues(...cas)))
      expect(phrases.fichier).toBe(remplacementDuFichierRetenu(D, PIECE, lues(...cas)))
    }
  })

  it('la référence de la garde est celle de l’écran et du FEC, sans tronquer un numéro de plus de quatre chiffres', () => {
    expect(CODE).toContain("'EL' || e.exercice || '-' || case when e.numero < 1000 then lpad(e.numero::text, 4, '0') else e.numero::text end")
    // `lpad` tronque une chaîne plus longue que sa largeur ; d'où la branche, au-delà de 999.
    const commeLaGarde = (exercice: number, numero: number) =>
      `EL${exercice}-${numero < 1000 ? String(numero).padStart(4, '0').slice(0, 4) : String(numero)}`
    for (const numero of [1, 42, 999, 1000, 9999, 12345]) {
      expect(commeLaGarde(2024, numero)).toBe(referenceDeLEcritureLibre({ exercice: 2024, numero }))
    }
  })

  it('la règle du gel est celle de la contre-passation : la date à la frontière de la validation, ou une ligne du brouillon validée', () => {
    const contrePassation = definitionsSql('contre_passer_ecriture_libre', fichiersDuSchema()).at(-1)!.definition
    expect(contrePassation).toContain('v_frontiere := public.frontiere_validation(v_dossier_id);')
    expect(contrePassation).toContain('(v_frontiere is not null and v_origine.date <= v_frontiere)')
    expect(contrePassation).toContain("or exists (select 1 from public.ecritures_brouillon b where b.ecriture_libre_id = p_id and b.statut <> 'proposee')")
    expect(CODE).toContain('(public.frontiere_validation(e.dossier_id) is not null and e.date <= public.frontiere_validation(e.dossier_id))')
    expect(CODE).toContain("or exists (select 1 from public.ecritures_brouillon b where b.ecriture_libre_id = e.id and b.statut <> 'proposee')")
    expect(CODE).toContain('from public.ecritures_libres e\n           where e.piece_citee_id = old.id) c;')
  })

  it('elle garde les sept colonnes de l’identité, le fichier en trois, et rend la main sans rien lire quand elles sont gardées', () => {
    const sept = ['storage_path', 'storage_hash', 'lisible_path', 'nom_fichier', 'created_at', 'uploaded_by', 'dossier_id']
    expect(CODE).toContain(`if (${sept.map((c) => `new.${c}`).join(', ')})\n       is not distinct from\n       (${sept.map((c) => `old.${c}`).join(', ')}) then\n      return new;`)
    expect(CODE).toContain('if (new.storage_path, new.storage_hash, new.lisible_path) is distinct from (old.storage_path, old.storage_hash, old.lisible_path) then')
    // Ni les montants, ni la date, ni le tiers, ni la catégorie, ni le statut : une pièce « à valider » citée se valide.
    for (const libre of ['montant_', 'date_piece', 'tiers', 'categorie_id', 'statut']) {
      expect(CODE.replace(/b\.statut <> 'proposee'/g, ''), libre).not.toMatch(new RegExp(`(new|old)\\.${libre}`, 'i'))
    }
  })

  it('la cascade d’un dossier passe, puis le verrou partagé de la validation, avant toute lecture du gel', () => {
    const sortie = CODE.indexOf('if not exists (select 1 from public.dossiers where id = old.dossier_id) then\n    return public.retour_declencheur(tg_op, old, new);')
    const verrou = CODE.indexOf('perform pg_advisory_xact_lock_shared(public.cle_validation(old.dossier_id));')
    const lecture = CODE.indexOf('from public.ecritures_libres e')
    expect(sortie).toBeGreaterThan(-1)
    expect(verrou).toBeGreaterThan(sortie)
    expect(lecture).toBeGreaterThan(verrou)
    // La forme que le contrôle 141 de validationExercice.sql reconnaît (la sortie « dossier »), et sa ligne au contrôle.
    expect(CODE).toMatch(/not exists \(select 1 from public\.dossiers( [a-z_]+)? where ([a-z_]+\.)?id = old\.dossier_id\)/i)
    expect(VALIDATION).toContain("'pieces.pieces_citees_par_une_ecriture_libre_figee:garder_piece_citee_par_une_ecriture_libre_figee:dossier:O'")
  })

  it('elle tire sur toute mise à jour et toute suppression, sans liste de colonnes, après la porte et la 260, avant la dernière', () => {
    const code = sansCommentaires(MIGRATION)
    expect(code).toContain('create trigger pieces_citees_par_une_ecriture_libre_figee\n  before delete or update on public.pieces\n'
      + '  for each row execute function public.garder_piece_citee_par_une_ecriture_libre_figee();')
    const noms = ['_acces_avant_les_gardes', 'pieces_citees_par_une_ecriture_libre', 'pieces_citees_par_une_ecriture_libre_figee',
      'pieces_figees_par_la_validation', 'pieces_vers_un_autre_dossier']
    expect([...noms].sort()).toEqual(noms)
    expect(code).toContain("'^_acces_avant_les_gardes,(.*,)?pieces_citees_par_une_ecriture_libre,(.*,)?pieces_citees_par_une_ecriture_libre_figee,(.*,)?pieces_vers_un_autre_dossier$'")
  })

  it('les fonctions que sa garde de tête suppose sont, à l’empreinte de leur corps, celles de l’export qui la précède', () => {
    // L'export tel qu'elle l'a trouvé : les migrations d'une version plus petite que la sienne, et le socle. Une migration plus
    // récente qui remplacerait l'une d'elles ne la rend pas fausse : elle s'est appliquée avant.
    const avantElle = fichiersDuSchema().filter((f) => {
      const version = /\/(\d{14})_[^/]+\.sql$/.exec(f.chemin)?.[1]
      return version === undefined || version < VERSION
    })
    expect(avantElle.some((f) => f.chemin.endsWith(`_${NOM}.sql`))).toBe(false)
    const tete = /\bdo\s+\$garde\$([\s\S]*?)\$garde\$/.exec(sansCommentaires(MIGRATION))![1]
    const supposees = [...tete.matchAll(/\('public\.(\w+)\(([^)]*)\)', '([0-9a-f]{32})'\)/g)]
    expect(supposees.map((m) => m[1])).toEqual(['acces_avant_les_gardes', 'garder_piece_d_une_ecriture_libre',
      'contre_passer_ecriture_libre', 'frontiere_validation', 'cle_validation', 'retour_declencheur'])
    for (const [, nom, , empreinte] of supposees) {
      expect(md5(prosrc(definitionsSql(nom, avantElle).at(-1)!.definition)), nom).toBe(empreinte)
    }
  })

  it('par l’outil : ni retrait, ni vidage, ni barre oblique inverse, ni fonction remplacée ; la suppression ne paraît que dans l’évènement et `tg_op`', () => {
    expect(MIGRATION).not.toMatch(/\b(drop|truncate)\b/i)
    expect(MIGRATION).not.toMatch(/delete\s+from/i)
    expect(MIGRATION).not.toContain('\\')
    const code = sansCommentaires(MIGRATION)
    const sansLesEvenements = code
      .replace('before delete or update on public.pieces', '')
      .replace("if tg_op = 'DELETE' then", '')
      .replace('BEFORE DELETE OR UPDATE ON public.pieces', '')
    expect(sansLesEvenements).not.toMatch(/delete/i)
    expect(code).not.toMatch(/create or replace/i)
    expect(code.match(/create function/gi)).toHaveLength(1)
    expect(code).toContain('create function public.garder_piece_citee_par_une_ecriture_libre_figee() returns trigger\n'
      + 'language plpgsql security definer set search_path = public as $$')
    expect(code).toContain('revoke all on function public.garder_piece_citee_par_une_ecriture_libre_figee() from public, anon, authenticated, service_role;')
  })

  it('l’empreinte du corps que la garde de fin, le retour et l’essai attendent est celle du corps écrit', () => {
    const empreinte = md5(prosrc(LA_GARDE))
    expect(MIGRATION).toContain(`md5(replace(p.prosrc, chr(13), '')) = '${empreinte}'`)
    expect(RETOUR).toContain(`is distinct from '${empreinte}'`)
    expect(ESSAI).toContain(empreinte)
  })

  it('le retour ne retire que la garde et son déclencheur, et ne crée rien', () => {
    const code = sansCommentaires(RETOUR)
    expect(code.match(/\bdrop\b/gi)).toHaveLength(2)
    expect(code).toContain('drop trigger pieces_citees_par_une_ecriture_libre_figee on public.pieces;')
    expect(code).toContain('drop function public.garder_piece_citee_par_une_ecriture_libre_figee();')
    expect(code).not.toMatch(/\bcreate\b/i)
    expect(RETOUR).not.toContain('\\')
  })
})
