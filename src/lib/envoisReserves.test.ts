import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  BORNE_DU_PLAFOND_DES_ENVOIS, COLONNE_DE_L_ISSUE_INCONNUE, DEBUT_DE_L_ISSUE_INCONNUE, ENVOIS_RESERVES_EN_BASE, FONCTIONS_DES_ENVOIS,
  issueDeLEnvoiInconnue, PLAFOND_DES_ENVOIS_PAR_JOUR,
  TABLE_DES_ENVOIS_DU_JOUR,
} from './envoisReserves'

// LE MODULE DE MAIL-PLAFOND-Q1 ET DE MAIL-ISSUE-Q1, CONFRONTÉ À SA MIGRATION (la préparée 51, en production depuis le 14/12/2026,
// 321, rangée dans l'export), À SON RETOUR, À SES ESSAIS ET À LA CONSTANTE DE SEND-EMAIL. Les essais de la base
// (envoisReservesEtIssueInconnue.sql, le bloc ER de rls.sql, le contrôle 141 de validationExercice.sql) se jouent sur une base ; le
// HTTP de la fonction, dans edgeEnvoisReserves.test.ts. La migration se lit où elle est : l'export, ou les préparées au retour.

const lire = (chemin: string) => readFileSync(new URL(`../../${chemin}`, import.meta.url), 'utf8')
const NOM = '_envois_reserves_et_issue_inconnue.sql'
const dans = (dossier: string) => readdirSync(new URL(`../../${dossier}`, import.meta.url)).filter((f) => f.endsWith(NOM))
const rangee = dans('supabase/schema').length === 1
const MIGRATION = rangee ? lire(`supabase/schema/${dans('supabase/schema')[0]}`) : lire(`supabase/preparees/${dans('supabase/preparees')[0]}`)
const RETOUR = lire('supabase/preparees/retour/20261214163100_retour_envois_reserves_et_issue_inconnue.sql')
const ESSAI = lire('supabase/essais/envoisReservesEtIssueInconnue.sql')
const RLS = lire('supabase/essais/rls.sql')
const VALIDATION = lire('supabase/essais/validationExercice.sql')
const SEND_EMAIL = lire('supabase/functions/send-email/index.ts')
const sansCommentaires = (t: string) => t.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n')

describe('le module redit la migration', () => {
  it('une seule migration, dans l’export ou parmi les préparées ; la table, les deux fonctions et la colonne', () => {
    expect(dans('supabase/schema').length + dans('supabase/preparees').length).toBe(1)
    expect(MIGRATION).toContain(`create table public.${TABLE_DES_ENVOIS_DU_JOUR} (`)
    expect(MIGRATION).toContain(`create function public.${FONCTIONS_DES_ENVOIS.reserver}(p_dossier uuid, p_plafond integer) returns date`)
    expect(MIGRATION).toContain(`create function public.${FONCTIONS_DES_ENVOIS.rendre}(p_dossier uuid, p_jour date) returns boolean`)
    expect(MIGRATION).toContain(`alter table public.emails_envoyes add column ${COLONNE_DE_L_ISSUE_INCONNUE} boolean not null default false;`)
    expect(MIGRATION).toContain(`check (not ${COLONNE_DE_L_ISSUE_INCONNUE} or resend_id is null)`)
  })

  it('le plafond, celui de send-email, sous la borne de la table et de la fonction ; le verrou est la ligne du jour', () => {
    expect(SEND_EMAIL).toContain(`\nconst PLAFOND_CLIENT_PAR_JOUR = ${PLAFOND_DES_ENVOIS_PAR_JOUR}\n`)
    expect(PLAFOND_DES_ENVOIS_PAR_JOUR).toBeLessThanOrEqual(BORNE_DU_PLAFOND_DES_ENVOIS)
    expect(MIGRATION).toContain(`check (nombre between 0 and ${BORNE_DU_PLAFOND_DES_ENVOIS})`)
    expect(MIGRATION).toContain(`p_plafond not between 1 and ${BORNE_DU_PLAFOND_DES_ENVOIS} then`)
    expect(MIGRATION).toContain('on conflict (dossier_id, jour) do update set nombre = e.nombre + 1 where p_plafond is null or e.nombre < p_plafond')
  })

  it('aucune colonne de texte : ni destinataire, ni objet', () => {
    const corps = new RegExp(`create table public\\.${TABLE_DES_ENVOIS_DU_JOUR} \\(([\\s\\S]*?)\\n\\);`, 'i').exec(MIGRATION)?.[1] ?? ''
    const colonnes = [...corps.matchAll(/^\s{2}(\w+) (\w+)/gm)].map((m) => `${m[1]} ${m[2]}`).filter((c) => !c.startsWith('constraint '))
    expect(colonnes).toEqual(['dossier_id uuid', 'jour date', 'nombre integer'])
  })

  it('aucune policy permissive, aucun droit aux rôles de l’API, aucune fonction security definer ; le service seul exécute', () => {
    const texte = sansCommentaires(MIGRATION)
    expect(texte).toContain(`alter table public.${TABLE_DES_ENVOIS_DU_JOUR} enable row level security;`)
    expect(texte).toContain(`revoke all on public.${TABLE_DES_ENVOIS_DU_JOUR} from anon, authenticated;`)
    expect(texte).not.toMatch(new RegExp(`grant\\s+[^;]*\\bon\\s+(?:table\\s+)?public\\.${TABLE_DES_ENVOIS_DU_JOUR}\\b`, 'i'))
    expect([...texte.matchAll(/create policy (\w+) on public\.(\w+) as (\w+)/gi)].map((m) => `${m[1]}:${m[2]}:${m[3]}`))
      .toEqual([`deux_facteurs:${TABLE_DES_ENVOIS_DU_JOUR}:restrictive`])
    expect(texte).not.toMatch(/security\s+definer/i)
    const accordes = [...texte.matchAll(/grant execute on function public\.(\w+)\([^)]*\) to (\w+);/g)].map((m) => `${m[1]}:${m[2]}`)
    expect(accordes).toEqual(Object.values(FONCTIONS_DES_ENVOIS).map((f) => `${f}:service_role`))
  })

  it('par l’outil : aucun mot qui retient l’application ; le retour, lui, se colle et retire tout', () => {
    expect(MIGRATION).not.toMatch(/\b(?:drop|truncate)\b/i)
    expect(MIGRATION).not.toMatch(/\bdelete\s+from\b/i)
    expect(MIGRATION).not.toMatch(/[\\\r]/)
    expect(RETOUR).toContain(`drop table public.${TABLE_DES_ENVOIS_DU_JOUR};`)
    for (const f of Object.values(FONCTIONS_DES_ENVOIS)) expect(RETOUR).toMatch(new RegExp(`drop function public\\.${f}\\(`, 'i'))
    expect(RETOUR).toContain(`alter table public.emails_envoyes drop column ${COLONNE_DE_L_ISSUE_INCONNUE};`)
  })

  it('les essais l’attendent : l’essai et le bloc ER de rls.sql EN ATTENTE sans elle, HR5 le met à part, le contrôle 141 compte sa garde', () => {
    expect(ESSAI).toContain('EN ATTENTE de la migration envois_reserves_et_issue_inconnue')
    expect(RLS).toContain('do $er$')
    expect(RLS).toContain("ER. le compteur des envois d''e-mails : EN ATTENTE de la migration envois_reserves_et_issue_inconnue")
    expect(RLS.match(/and \$1 is distinct from to_regclass\('public\.envois_du_jour'\)::oid/g)).toHaveLength(2)
    expect(VALIDATION).toContain("|| case when to_regclass('public.envois_du_jour') is null then array[]::text[] else "
      + "array['envois_du_jour.envois_du_jour_garde:garder_envois_du_jour:dossier:O'] end")
  })
})

describe('le drapeau', () => {
  it('ne se lève qu’avec la migration rangée dans l’export, et redit la constante de send-email', () => {
    expect(ENVOIS_RESERVES_EN_BASE).toBe(rangee)
    expect(SEND_EMAIL).toContain(`\nconst ENVOIS_RESERVES_EN_BASE = ${ENVOIS_RESERVES_EN_BASE}\n`)
  })
})

// envoyer-email#1 et #2 (relecture adverse du 01/01/2027) : l'écran reconnaît un envoi dont l'issue n'est pas connue.
describe('issueDeLEnvoiInconnue : un envoi qui a pu partir', () => {
  const reponse = (statut: number, error?: string) => ({ context: new Response(error === undefined ? '' : JSON.stringify({ error }), { status: statut }) })

  it('les deux phrases de send-email pour une issue inconnue commencent par le début que l’écran reconnaît', () => {
    const phrases = [...SEND_EMAIL.matchAll(/const ISSUE_DE_L_ENVOI_INCONNUE(?:_NOTEE)? =\s*\n?\s*"([^"]*)"/g)].map((m) => m[1])
    expect(phrases).toHaveLength(2)
    for (const p of phrases) expect(p.startsWith(DEBUT_DE_L_ISSUE_INCONNUE)).toBe(true)
  })

  it.each([
    ['la connexion coupée', Object.assign(new Error('x'), { name: 'FunctionsFetchError' }), true],
    ['le délai (504)', reponse(504), true],
    ['le délai (546)', reponse(546), true],
    ['une passerelle 502 sans phrase', reponse(502), true],
    ['l’issue inconnue de send-email', reponse(502, `${DEBUT_DE_L_ISSUE_INCONNUE}. Il est noté comme tel au journal des envois.`), true],
    ['un refus certain de Resend (502)', reponse(502, 'Échec de l’envoi : le service d’envoi a refusé l’e-mail (code 422). Il n’est pas parti.'), false],
    // Un 503 sans phrase est un relais (erreurs-coupures#1, 5fb221d23) : la fonction a pu envoyer avant qu'il réponde à sa place.
    // Seul le 503 d'une fonction qui n'a pas démarré (BOOT_ERROR) ne laisse rien partir.
    ['un 503 sans phrase, du relais', reponse(503), true],
    ['un 503 d’une fonction qui n’a pas démarré (le corps)', { context: new Response('{"code":"BOOT_ERROR"}', { status: 503 }) }, false],
    ['un 503 d’une fonction qui n’a pas démarré (l’en-tête)', { context: new Response('', { status: 503, headers: { 'sb-error-code': 'BOOT_ERROR' } }) }, false],
    ['un 52x du relais sans phrase', reponse(522), true],
    ['le plafond (429)', reponse(429, 'Ce dossier a déjà envoyé 30 e-mails aujourd’hui : celui-ci n’est pas parti.'), false],
    ['aucune erreur', null, false],
  ])('%s', async (_cas, erreur, attendu) => {
    expect(await issueDeLEnvoiInconnue(erreur)).toBe(attendu)
  })
})
