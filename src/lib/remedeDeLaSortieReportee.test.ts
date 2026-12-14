import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { REMEDE_DE_LA_SORTIE_REPORTEE_PREVU, sortieReporteeEncoreEcriteSelon } from './etatDeLaSortieEcrite'
import { definitionsSql, fichiersDuSchema, fichiersPrepares, migrationRangee } from '../test/schema'

// SORTIE-MSG (A) ET SORTIE-REPORTEE-Q1 (A) — LA N° 50 (`remede_de_la_sortie_reportee`) CONFRONTÉE À CE QU'ELLE REMPLACE. Le filet
// de la validation (`garder_sorties_a_la_validation`, migration 313) refuse l'exercice où l'écriture d'une sortie reportée après lui
// est encore datée ; la 50 n'en change que le remède, le plus léger d'abord, et l'écran le change avec elle
// (`REMEDE_DE_LA_SORTIE_REPORTEE_PREVU`, levé le 14/12/2026 avec son application par l'outil, 319, SORTIE-MSG-migration (A)). Ce
// test tient : la migration là une fois, rangée dans l'export, et le drapeau sur son rangement ; son corps égal à celui de 313 au
// caractère près hors de ce refus et de son commentaire ; les empreintes de ses gardes et de son retour ; les deux remèdes, en base
// et à l'écran ; l'essai qui la juge (sortiesALaValidation.sql).

const NOM = 'remede_de_la_sortie_reportee'
const LA_50 = new RegExp(`/\\d{14}_${NOM}\\.sql$`)
// Le texte de la migration, où qu'il soit : rangée dans l'export depuis le 14/12/2026 (319), préparée avant.
const MIGRATIONS = [...fichiersDuSchema(), ...fichiersPrepares()]
const MIGRATION_50 = MIGRATIONS.find((f) => LA_50.test(f.chemin))
const EXPORTEE = `supabase/schema/20261214145638_${NOM}.sql`
const FILET = fichiersDuSchema().find((f) => /\/\d{14}_sorties_a_la_validation\.sql$/.test(f.chemin))
const RETOUR = readFileSync(new URL(`../../supabase/preparees/retour/20261214160500_retour_${NOM}.sql`, import.meta.url), 'utf8')
const ESSAI = readFileSync(new URL('../../supabase/essais/sortiesALaValidation.sql', import.meta.url), 'utf8')

const md5 = (s: string) => createHash('md5').update(s.replace(/\r/g, '')).digest('hex')
// `definitionsSql` rend le texte jusqu'au délimiteur fermant exclu : le corps, de `as $$` à lui, est le `prosrc` de la base.
const prosrc = (def: string) => def.slice(def.indexOf('as $$') + 'as $$'.length)
const sansCommentaires = (s: string) => s.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n')
const sql = (s: string) => s.replace(/'/g, "''")
function definition(fichier: { chemin: string; texte: string }): string {
  const lues = definitionsSql('garder_sorties_a_la_validation', [fichier])
  expect(lues, fichier.chemin).toHaveLength(1)
  return lues[0].definition
}
function commentaire(texte: string): string {
  const debut = texte.indexOf('comment on function public.garder_sorties_a_la_validation() is')
  expect(debut).toBeGreaterThan(-1)
  return texte.slice(debut, texte.indexOf("';\n", debut) + 2)
}

const HIER = "retirer la sortie depuis l'onglet Immobilisations, puis la ressaisir"
const ADOUCI = "ramener la sortie à une date passée pour la réécrire, ou la retirer depuis l'onglet Immobilisations puis la ressaisir"
const refus = (remede: string) =>
  `      raise exception '${sql(`L'écriture de la sortie du registre de « % », reportée au %, est encore datée du % : ${remede}, avant la validation de l'exercice %.`)}',\n`

describe('SORTIE-MSG (A) : la n° 50 (319), le remède de la sortie reportée adouci', () => {
  it('rangée dans l’export (319), une seule fois, plus préparée ; son retour et son essai restent ; le drapeau, levé, suit son rangement', () => {
    expect(MIGRATIONS.filter((f) => LA_50.test(f.chemin)).map((f) => f.chemin)).toEqual([EXPORTEE])
    expect(fichiersPrepares().filter((f) => LA_50.test(f.chemin))).toEqual([])
    expect(migrationRangee(NOM)).toBe(true)
    expect(existsSync(new URL(`../../supabase/preparees/retour/20261214160500_retour_${NOM}.sql`, import.meta.url))).toBe(true)
    expect(FILET, 'la migration 313 dans l’export').toBeDefined()
    expect(REMEDE_DE_LA_SORTIE_REPORTEE_PREVU).toBe(true)
    expect(REMEDE_DE_LA_SORTIE_REPORTEE_PREVU).toBe(migrationRangee(NOM))
  })

  it('son corps : celui de la migration 313 au caractère près, sauf le remède de ce seul refus et les commentaires qui le motivent', () => {
    const avant = prosrc(definition(FILET!))
    const apres = prosrc(definition(MIGRATION_50!))
    expect(avant.split(refus(HIER))).toHaveLength(2)
    expect(apres.split(refus(ADOUCI))).toHaveLength(2)
    expect(apres).not.toContain(HIER.replace(/'/g, "''"))
    expect(sansCommentaires(apres.replace(refus(ADOUCI), refus(HIER)))).toBe(sansCommentaires(avant))
    // Le commentaire de la fonction : celui d'hier, la 50 nommée.
    const hier = commentaire(FILET!.texte)
    const neuf = commentaire(MIGRATION_50!.texte)
    expect(neuf).toBe(hier.replace("'Filet de la validation (SORTIE8, conception 63) :",
      "'Filet de la validation (SORTIE8, conception 63 ; le remède de la sortie reportée adouci, SORTIE-MSG, préparée 50) :"))
    expect(neuf).not.toBe(hier)
  })

  it('les empreintes : la garde de tête nomme le corps remplacé et celui qu’elle pose, la garde de fin celui-ci ; le retour, l’inverse', () => {
    const avant = md5(prosrc(definition(FILET!)))
    const apres = md5(prosrc(definition(MIGRATION_50!)))
    expect(avant).toBe('75f7af86290054a930b4c04b62d1f2a2')
    expect(apres).not.toBe(avant)
    const texte = MIGRATION_50!.texte
    const garde = texte.slice(texte.indexOf('do $garde$'), texte.indexOf('$garde$;'))
    expect(garde).toContain(`('public.garder_sorties_a_la_validation()', '${avant}')`)
    expect(garde).toContain(`= '${apres}' then`)
    expect(texte.slice(texte.indexOf('do $fin$'))).toContain(`'${apres}|true|search_path=public|false|false|false'`)
    // Le retour rend le corps d'hier et son commentaire, et ne se joue que sur celui de la 50.
    const rendu = definition({ chemin: 'retour', texte: RETOUR })
    expect(md5(prosrc(rendu))).toBe(avant)
    expect(commentaire(RETOUR)).toBe(commentaire(FILET!.texte))
    expect(RETOUR.slice(RETOUR.indexOf('do $garde$'), RETOUR.indexOf('$garde$;'))).toContain(`is distinct from '${apres}'`)
    expect(RETOUR.slice(RETOUR.indexOf('do $fin$'))).toContain(`'${avant}|true|search_path=public|false|false|false'`)
    // Par l'outil, l'un et l'autre : aucune instruction de retrait ni de vidage, aucune barre oblique inverse.
    for (const t of [texte, RETOUR]) expect(t).not.toMatch(/\b(drop|delete|truncate)\b|\\/i)
  })

  it('l’écran dit le même remède que la base, le plus léger d’abord, dans ses deux états', () => {
    const adouci = sortieReporteeEncoreEcriteSelon(true, '2027-01-15', '2026-07-01')
    const dHier = sortieReporteeEncoreEcriteSelon(false, '2027-01-15', '2026-07-01')
    expect(adouci).toContain('ramenez la sortie à une date passée pour la réécrire, ou retirez-la, puis ressaisissez-la.')
    expect(dHier).toContain('retirez la sortie, puis ressaisissez-la.')
    expect(dHier).not.toContain('date passée')
    // Le geste léger vient avant le retrait, ici comme en base.
    expect(adouci.indexOf('ramenez')).toBeLessThan(adouci.indexOf('retirez'))
    expect(ADOUCI.indexOf('ramener')).toBeLessThan(ADOUCI.indexOf('retirer'))
  })

  it('l’essai attend le remède de la fonction qu’il trouve en base, et sa mutation M11 rend celui d’hier', () => {
    // Le marqueur qui dit la 50 en base : dans le remède neuf, sans apostrophe (le texte source les double), absent d'hier.
    const marqueur = /p\.prosrc like '%([^%']+)%'/.exec(ESSAI.slice(ESSAI.indexOf('avec50 constant boolean')))?.[1]
    expect(marqueur).toBe('ramener la sortie à une date passée pour la réécrire')
    expect(ADOUCI).toContain(marqueur!)
    expect(HIER).not.toContain(marqueur!)
    // Les deux phrases attendues, à l'octet de celles de la base pour le bien de l'essai.
    const phrase = (remede: string) => sql(`L'écriture de la sortie du registre de « ESSAI SORTIE8 ECHOGRAPHE », reportée au 01/03/2026, est encore datée du 01/07/2025 : ${remede}, avant la validation de l'exercice 2025.`)
    expect(ESSAI).toContain(`then '${phrase(ADOUCI)}'`)
    expect(ESSAI).toContain(`else '${phrase(HIER)}'`)
    // M11 cherche le remède neuf dans le texte de la fonction (apostrophes doublées deux fois dans le littéral) et y remet celui d'hier.
    const m11 = ESSAI.slice(ESSAI.indexOf('if avec50 then'), ESSAI.indexOf("'M11 — "))
    const littoral = (s: string) => `'${sql(sql(s))}'`
    expect(m11).toContain(littoral(ADOUCI))
    expect(m11).toContain(littoral(HIER))
    expect(prosrc(definition(MIGRATION_50!)).split(sql(ADOUCI))).toHaveLength(2)
  })
})
