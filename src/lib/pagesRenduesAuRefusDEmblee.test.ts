import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BORNE_DU_PLAFOND_DES_PAGES, PAGES_AU_PIRE_D_UN_PDF, PLAFOND_DES_PAGES_PAR_JOUR, TABLE_DES_PAGES_DU_JOUR } from './pagesLuesALaReception'
import {
  COLONNE_DES_PAGES_RENDUES, FONCTION_DES_PAGES_RENDUES, PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE, PLAFOND_DES_PAGES_RENDUES_PAR_JOUR,
  REFUS_D_EMBLEE_DE_TEXTRACT,
} from './pagesRenduesAuRefusDEmblee'

// LE MODULE DE PAGES-Q3 (B), CONFRONTÉ À SA MIGRATION (la préparée 67, `pages_rendues_au_refus_d_emblee`), À SON RETOUR, À SON ESSAI
// ET À LA CONSTANTE D'EXTRACT-PIECE. L'essai de la base (pagesRenduesAuRefusDEmblee.sql) se joue sur une base ; le HTTP de la
// fonction, dans edgePagesRenduesAuRefusDEmblee.test.ts. La migration se lit où elle est : l'export, ou les préparées.

const lire = (chemin: string) => readFileSync(new URL(`../../${chemin}`, import.meta.url), 'utf8')
const NOM = '_pages_rendues_au_refus_d_emblee.sql'
const dans = (dossier: string) => readdirSync(new URL(`../../${dossier}`, import.meta.url)).filter((f) => f.endsWith(NOM))
const rangee = dans('supabase/schema').length === 1
const MIGRATION = rangee ? lire(`supabase/schema/${dans('supabase/schema')[0]}`) : lire(`supabase/preparees/${dans('supabase/preparees')[0]}`)
const RETOUR = lire('supabase/preparees/retour/20261220151800_retour_pages_rendues_au_refus_d_emblee.sql')
const ESSAI = lire('supabase/essais/pagesRenduesAuRefusDEmblee.sql')
const MIGRATION_322 = lire('supabase/schema/20261214161447_pages_lues_a_la_reception.sql')
const EXTRACT = lire('supabase/functions/extract-piece/index.ts')
const sansCommentaires = (t: string) => t.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n')
const md5 = (t: string) => createHash('md5').update(t.replace(/\r/g, ''), 'utf8').digest('hex')
/** Le corps d'une fonction tel que la base le garde (`prosrc`) : entre les deux `$$` qui suivent son en-tête. */
const corps = (texte: string, entete: string) => {
  const debut = texte.indexOf(entete)
  expect(debut, entete).toBeGreaterThanOrEqual(0)
  const ouverture = texte.indexOf('$$', debut) + 2
  return texte.slice(ouverture, texte.indexOf('$$', ouverture))
}

describe('le module redit la migration', () => {
  it('une seule migration ; la colonne et la fonction', () => {
    expect(dans('supabase/schema').length + dans('supabase/preparees').length).toBe(1)
    expect(MIGRATION).toContain(
      `alter table public.${TABLE_DES_PAGES_DU_JOUR} add column ${COLONNE_DES_PAGES_RENDUES} integer not null default 0;`)
    expect(MIGRATION).toContain(
      `create function public.${FONCTION_DES_PAGES_RENDUES}(p_dossier uuid, p_jour date, p_reserve integer, p_plafond integer) returns boolean`)
  })

  it('les bornes : le réservé celui d’un PDF au plus, le plafond sous la borne de 322 ; le rendu sous le plafond, sous le verrou de la ligne', () => {
    expect(MIGRATION).toContain(`p_reserve not between 1 and ${PAGES_AU_PIRE_D_UN_PDF} then`)
    expect(MIGRATION).toContain(`p_plafond not between 1 and ${BORNE_DU_PLAFOND_DES_PAGES} then`)
    expect(PLAFOND_DES_PAGES_RENDUES_PAR_JOUR).toBeGreaterThanOrEqual(PAGES_AU_PIRE_D_UN_PDF)
    expect(PLAFOND_DES_PAGES_RENDUES_PAR_JOUR).toBeLessThanOrEqual(PLAFOND_DES_PAGES_PAR_JOUR)
    expect(MIGRATION).toContain('set pages = greatest(p.pages - p_reserve, 0), pages_rendues = p.pages_rendues + p_reserve\n'
      + '   where p.dossier_id = p_dossier and p.jour = p_jour and p.pages_rendues + p_reserve <= p_plafond')
    expect(MIGRATION).toContain(`new.pages_rendues - old.pages_rendues > ${PAGES_AU_PIRE_D_UN_PDF}`)
  })

  it('les trois erreurs du document, citées par la migration et par la fonction', () => {
    for (const nom of REFUS_D_EMBLEE_DE_TEXTRACT) expect(MIGRATION).toContain(nom)
    expect(EXTRACT).toContain(`const REFUS_D_EMBLEE_DE_TEXTRACT: readonly string[] = [${REFUS_D_EMBLEE_DE_TEXTRACT.map((n) => `"${n}"`).join(', ')}]`)
    // La source du risque, que la migration et la fonction citent : AWS facture les pages « traitées ».
    for (const t of [MIGRATION, EXTRACT]) expect(t).toContain('the number of pages and images processed')
  })

  it('sa garde de tête part du corps de la garde que 322 pose ; sa garde de fin, des corps qu’elle pose', () => {
    const garde322 = md5(corps(MIGRATION_322, 'create function public.garder_pages_du_jour()'))
    expect(garde322).toBe('4b91471ad0b1b6b4054dcdc06b80c85e')
    const tete = /do \$garde\$([\s\S]*?)\$garde\$;/.exec(MIGRATION)?.[1] ?? ''
    expect(tete).toContain(`'${garde322}'`)
    const fin = /do \$fin\$([\s\S]*?)\$fin\$;/.exec(MIGRATION)?.[1] ?? ''
    expect(fin).toContain(`'${md5(corps(MIGRATION, 'create or replace function public.garder_pages_du_jour()'))}'`)
    expect(fin).toContain(`'${md5(corps(MIGRATION, `create function public.${FONCTION_DES_PAGES_RENDUES}(`))}'`)
  })

  it('aucune fonction aux droits du propriétaire ; la fonction au rôle du service seul ; aucune policy ni droit de table', () => {
    const texte = sansCommentaires(MIGRATION)
    expect(texte).not.toMatch(/security\s+definer/i)
    expect(texte).not.toMatch(/create\s+policy/i)
    expect(texte).not.toMatch(/grant\s+[^;]*\bon\s+(?:table\s+)?public\./i)
    expect([...texte.matchAll(/grant execute on function public\.(\w+)\([^)]*\) to (\w+);/g)].map((m) => `${m[1]}:${m[2]}`))
      .toEqual([`${FONCTION_DES_PAGES_RENDUES}:service_role`])
    expect(texte).toContain(`revoke execute on function public.${FONCTION_DES_PAGES_RENDUES}(uuid, date, integer, integer) from public, anon, authenticated;`)
  })

  it('par l’outil : aucun mot qui retient l’application ; le retour, lui, se colle, et rend la garde de 322 mot pour mot', () => {
    expect(MIGRATION).not.toMatch(/\b(?:drop|truncate)\b/i)
    expect(MIGRATION).not.toMatch(/\bdelete\s+from\b/i)
    expect(MIGRATION).not.toMatch(/[\\\r]/)
    expect(RETOUR).not.toMatch(/[\\\r]/)
    expect(RETOUR).toContain(`drop function public.${FONCTION_DES_PAGES_RENDUES}(uuid, date, integer, integer);`)
    expect(RETOUR).toContain(`alter table public.${TABLE_DES_PAGES_DU_JOUR} drop column ${COLONNE_DES_PAGES_RENDUES};`)
    expect(md5(corps(RETOUR, 'create or replace function public.garder_pages_du_jour()'))).toBe('4b91471ad0b1b6b4054dcdc06b80c85e')
    expect(RETOUR).toContain('AVANT le retour de 322')
  })

  it('l’essai l’attend : EN ATTENTE sans elle', () => {
    expect(ESSAI).toContain('EN ATTENTE de la migration pages_rendues_au_refus_d_emblee')
    expect(ESSAI).toContain(`to_regprocedure('public.${FONCTION_DES_PAGES_RENDUES}(uuid, date, integer, integer)') is null`)
  })
})

describe('la fonction et le drapeau redisent le module', () => {
  it('extract-piece : le plafond des pages rendues et l’appel, sous la clé du service', () => {
    expect(EXTRACT).toContain(
      `\nconst PLAFOND_DES_PAGES_RENDUES_PAR_JOUR = ${PLAFOND_DES_PAGES_RENDUES_PAR_JOUR.toLocaleString('en-US').replace(/,/g, '_')}\n`)
    // Le client du service vient d'une fabrique, appelée dans le `try` du rendu : un rendu ne lève jamais, même à sa création.
    expect(EXTRACT).toContain(`admin().rpc("${FONCTION_DES_PAGES_RENDUES}", {`)
  })

  it('le drapeau ne se lève qu’avec la migration rangée dans l’export, et redit la constante d’extract-piece', () => {
    expect(PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE).toBe(rangee)
    expect(EXTRACT).toContain(`\nconst PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE = ${PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE}\n`)
  })
})
