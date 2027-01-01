import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  BORNE_DU_PLAFOND_DES_PAGES, CODE_DU_PLAFOND_DES_PAGES, EN_TETE_DU_DOSSIER_DE_LA_RECEPTION, FONCTIONS_DES_PAGES, PAGES_AU_PIRE_D_UN_PDF,
  PAGES_AU_PIRE_D_UNE_IMAGE, PAGES_LUES_A_LA_RECEPTION_EN_BASE, PLAFOND_DES_PAGES_PAR_JOUR, TABLE_DES_PAGES_DU_JOUR,
} from './pagesLuesALaReception'
import { COLONNE_DES_PAGES_RENDUES, FONCTION_DES_PAGES_RENDUES } from './pagesRenduesAuRefusDEmblee'

// LE MODULE D'EXTRACT-PAGES-Q1, CONFRONTÉ À SA MIGRATION (la préparée 53, en production depuis le 14/12/2026, 322, rangée dans
// l'export), À SON RETOUR, À SES ESSAIS ET AUX CONSTANTES D'EXTRACT-PIECE ET DE RECEIVE-EMAIL. Les essais de la base
// (pagesLuesALaReception.sql, le bloc PJ de rls.sql, le contrôle 141 de validationExercice.sql) se jouent sur une base ; le HTTP des
// deux fonctions, dans edgePagesLuesALaReception.test.ts. La migration se lit où elle est : l'export, ou les préparées au retour.

const lire = (chemin: string) => readFileSync(new URL(`../../${chemin}`, import.meta.url), 'utf8')
const NOM = '_pages_lues_a_la_reception.sql'
const dans = (dossier: string) => readdirSync(new URL(`../../${dossier}`, import.meta.url)).filter((f) => f.endsWith(NOM))
const rangee = dans('supabase/schema').length === 1
const MIGRATION = rangee ? lire(`supabase/schema/${dans('supabase/schema')[0]}`) : lire(`supabase/preparees/${dans('supabase/preparees')[0]}`)
const RETOUR = lire('supabase/preparees/retour/20261214163500_retour_pages_lues_a_la_reception.sql')
const ESSAI = lire('supabase/essais/pagesLuesALaReception.sql')
const RLS = lire('supabase/essais/rls.sql')
const VALIDATION = lire('supabase/essais/validationExercice.sql')
const EXTRACT = lire('supabase/functions/extract-piece/index.ts')
const RECEPTION = lire('supabase/functions/receive-email/index.ts')
const sansCommentaires = (t: string) => t.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n')

describe('le module redit la migration', () => {
  it('une seule migration, dans l’export ou parmi les préparées ; la table et les deux fonctions', () => {
    expect(dans('supabase/schema').length + dans('supabase/preparees').length).toBe(1)
    expect(MIGRATION).toContain(`create table public.${TABLE_DES_PAGES_DU_JOUR} (`)
    expect(MIGRATION).toContain(
      `create function public.${FONCTIONS_DES_PAGES.reserver}(p_dossier uuid, p_pire integer, p_plafond integer) returns date`)
    expect(MIGRATION).toContain(
      `create function public.${FONCTIONS_DES_PAGES.regler}(p_dossier uuid, p_jour date, p_reserve integer, p_lues integer) returns boolean`)
  })

  it('les bornes : le pire d’un PDF celui d’AWS, une image une page, le plafond sous la borne ; le verrou est la ligne du jour', () => {
    expect(PAGES_AU_PIRE_D_UNE_IMAGE).toBe(1)
    expect(MIGRATION).toContain(`p_pire not between 1 and ${PAGES_AU_PIRE_D_UN_PDF} then`)
    expect(MIGRATION).toContain(`p_plafond not between 1 and ${BORNE_DU_PLAFOND_DES_PAGES} then`)
    expect(MIGRATION).toContain(`p_reserve not between 1 and ${PAGES_AU_PIRE_D_UN_PDF} or p_lues is null or p_lues not between 0 and ${PAGES_AU_PIRE_D_UN_PDF} then`)
    expect(MIGRATION).toContain(`new.pages not between 1 and ${PAGES_AU_PIRE_D_UN_PDF} then`)
    expect(MIGRATION).toContain(`abs(new.pages - old.pages) > ${PAGES_AU_PIRE_D_UN_PDF} then`)
    expect(PLAFOND_DES_PAGES_PAR_JOUR).toBeGreaterThanOrEqual(1)
    expect(PLAFOND_DES_PAGES_PAR_JOUR).toBeLessThanOrEqual(BORNE_DU_PLAFOND_DES_PAGES)
    expect(MIGRATION).toContain('on conflict (dossier_id, jour) do update set pages = p.pages + p_pire where p.pages < p_plafond')
    expect(MIGRATION).toContain('set pages = greatest(p.pages - p_reserve + p_lues, 0)')
    // La source de la borne d'AWS, citée par la migration et par la fonction.
    for (const t of [MIGRATION, EXTRACT]) expect(t).toContain('a limit of 3,000 pages')
  })

  it('aucune colonne de texte : ni fichier, ni expéditeur', () => {
    const corps = new RegExp(`create table public\\.${TABLE_DES_PAGES_DU_JOUR} \\(([\\s\\S]*?)\\n\\);`, 'i').exec(MIGRATION)?.[1] ?? ''
    const colonnes = [...corps.matchAll(/^\s{2}(\w+) (\w+)/gm)].map((m) => `${m[1]} ${m[2]}`).filter((c) => !c.startsWith('constraint '))
    expect(colonnes).toEqual(['dossier_id uuid', 'jour date', 'pages integer'])
  })

  it('aucune policy permissive, aucun droit aux rôles de l’API, aucune fonction security definer ; le service seul exécute', () => {
    const texte = sansCommentaires(MIGRATION)
    expect(texte).toContain(`alter table public.${TABLE_DES_PAGES_DU_JOUR} enable row level security;`)
    expect(texte).toContain(`revoke all on public.${TABLE_DES_PAGES_DU_JOUR} from anon, authenticated;`)
    expect(texte).not.toMatch(new RegExp(`grant\\s+[^;]*\\bon\\s+(?:table\\s+)?public\\.${TABLE_DES_PAGES_DU_JOUR}\\b`, 'i'))
    expect([...texte.matchAll(/create policy (\w+) on public\.(\w+) as (\w+)/gi)].map((m) => `${m[1]}:${m[2]}:${m[3]}`))
      .toEqual([`deux_facteurs:${TABLE_DES_PAGES_DU_JOUR}:restrictive`])
    expect(texte).not.toMatch(/security\s+definer/i)
    const accordes = [...texte.matchAll(/grant execute on function public\.(\w+)\([^)]*\) to (\w+);/g)].map((m) => `${m[1]}:${m[2]}`)
    expect(accordes).toEqual(Object.values(FONCTIONS_DES_PAGES).map((f) => `${f}:service_role`))
  })

  it('par l’outil : aucun mot qui retient l’application ; le retour, lui, se colle et retire tout', () => {
    expect(MIGRATION).not.toMatch(/\b(?:drop|truncate)\b/i)
    expect(MIGRATION).not.toMatch(/\bdelete\s+from\b/i)
    expect(MIGRATION).not.toMatch(/[\\\r]/)
    expect(RETOUR).toContain(`drop table public.${TABLE_DES_PAGES_DU_JOUR};`)
    for (const f of Object.values(FONCTIONS_DES_PAGES)) expect(RETOUR).toMatch(new RegExp(`drop function public\\.${f}\\(`, 'i'))
    expect(RETOUR).toContain('drop function public.garder_pages_du_jour();')
  })

  it('le retour se refuse tant que la préparée 67 est en base : sa fonction ou sa colonne sur le compteur (prep-67#1)', () => {
    // Le corps de `rendre_des_pages` nomme le compteur sans que le catalogue l'y lie : joué sous la 67, le retour emporterait la
    // colonne des pages rendues et laisserait la fonction orpheline, que ni la 67 ni son retour ne reprendraient. Sa garde de tête
    // le refuse avant tout retrait (le banc le rejoue : « suppose_en_production » de la 67) ; sa garde de fin compte la fonction.
    const garde = RETOUR.slice(RETOUR.indexOf('do $garde$'), RETOUR.indexOf('$garde$;'))
    expect(RETOUR.indexOf('do $garde$')).toBeGreaterThan(0)
    expect(RETOUR.indexOf('do $garde$')).toBeLessThan(RETOUR.indexOf('\ndrop '))
    expect(garde).toContain(`if to_regprocedure('public.${FONCTION_DES_PAGES_RENDUES}(uuid, date, integer, integer)') is not null\n`
      + `     or exists (select 1 from pg_attribute a where a.attrelid = 'public.${TABLE_DES_PAGES_DU_JOUR}'::regclass and a.attname = '${COLONNE_DES_PAGES_RENDUES}'\n`
      + `                 and not a.attisdropped) then\n`
      + `    raise exception 'Le retour de pages_lues_a_la_reception ne se joue pas : la préparée 67 (pages_rendues_au_refus_d_emblee) est en base ; jouer d''abord son retour.';`)
    expect(RETOUR).toContain(`p.proname in ('reserver_des_pages', 'regler_des_pages', 'garder_pages_du_jour', '${FONCTION_DES_PAGES_RENDUES}')`)
  })

  it('les essais l’attendent : l’essai et le bloc PJ de rls.sql EN ATTENTE sans elle, HR5 le met à part, le contrôle 141 compte sa garde', () => {
    expect(ESSAI).toContain('EN ATTENTE de la migration pages_lues_a_la_reception')
    expect(RLS).toContain('do $pj$')
    expect(RLS).toContain('PJ. le compteur des pages lues à la réception : EN ATTENTE de la migration pages_lues_a_la_reception')
    expect(RLS.match(/and \$1 is distinct from to_regclass\('public\.pages_du_jour'\)::oid/g)).toHaveLength(2)
    expect(VALIDATION).toContain("|| case when to_regclass('public.pages_du_jour') is null then array[]::text[] else "
      + "array['pages_du_jour.pages_du_jour_garde:garder_pages_du_jour:dossier:O'] end")
  })
})

describe('les deux fonctions redisent le module', () => {
  it('extract-piece : le plafond, les deux pires, l’en-tête et le code', () => {
    expect(EXTRACT).toContain(`\nconst PLAFOND_DES_PAGES_PAR_JOUR = ${PLAFOND_DES_PAGES_PAR_JOUR.toLocaleString('en-US').replace(/,/g, '_')}\n`)
    expect(EXTRACT).toContain(`\nconst PAGES_AU_PIRE_D_UN_PDF = ${PAGES_AU_PIRE_D_UN_PDF.toLocaleString('en-US').replace(/,/g, '_')}\n`)
    expect(EXTRACT).toContain(`\nconst PAGES_AU_PIRE_D_UNE_IMAGE = ${PAGES_AU_PIRE_D_UNE_IMAGE}\n`)
    expect(EXTRACT).toContain(`\nconst EN_TETE_DU_DOSSIER_DE_LA_RECEPTION = "${EN_TETE_DU_DOSSIER_DE_LA_RECEPTION}"\n`)
    expect(EXTRACT).toContain(`\nconst CODE_DU_PLAFOND_DES_PAGES = "${CODE_DU_PLAFOND_DES_PAGES}"\n`)
    for (const f of Object.values(FONCTIONS_DES_PAGES)) expect(EXTRACT).toContain(`admin.rpc("${f}", {`)
  })

  it('receive-email : le même en-tête', () => {
    expect(RECEPTION).toContain(`\nconst EN_TETE_DU_DOSSIER_DE_LA_RECEPTION = "${EN_TETE_DU_DOSSIER_DE_LA_RECEPTION}"\n`)
  })
})

describe('le drapeau', () => {
  it('ne se lève qu’avec la migration rangée dans l’export, et redit les constantes des deux fonctions', () => {
    expect(PAGES_LUES_A_LA_RECEPTION_EN_BASE).toBe(rangee)
    expect(EXTRACT).toContain(`\nconst PAGES_LUES_A_LA_RECEPTION_EN_BASE = ${PAGES_LUES_A_LA_RECEPTION_EN_BASE}\n`)
    expect(RECEPTION).toContain(`\nconst PAGES_LUES_A_LA_RECEPTION_EN_BASE = ${PAGES_LUES_A_LA_RECEPTION_EN_BASE}\n`)
  })
})
