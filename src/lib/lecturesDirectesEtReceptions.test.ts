import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  BORNE_DU_PLAFOND, FONCTIONS_DES_LECTURES_ET_RECEPTIONS, MINUTES_AVANT_REPRISE, PLAFOND_DES_LECTURES_DIRECTES_EN_BASE,
  PLAFOND_DES_LECTURES_DIRECTES_PAR_JOUR, RECEPTIONS_RESERVEES_EN_BASE, TABLES_DES_LECTURES_ET_RECEPTIONS,
} from './lecturesDirectesEtReceptions'
import { fichiersDuSchema } from '../test/schema'

// LE MODULE D'EDGE-Q1 ET D'EDGE-Q2, CONFRONTÉ À SA MIGRATION PRÉPARÉE, À SON RETOUR ET À SES ESSAIS. La migration
// `lectures_directes_et_receptions_reservees` pose deux journaux que les fonctions écrivent seules ; ce module redit leurs noms,
// le plafond et les deux drapeaux. Les essais de la base (lecturesDirectesEtReceptionsReservees.sql, le bloc LR de rls.sql, le
// contrôle 141 de validationExercice.sql) se jouent sur une base ; leur HTTP, dans edgeLecturesDirectesEtReceptions.test.ts.

const lire = (chemin: string) => readFileSync(new URL(`../../${chemin}`, import.meta.url), 'utf8')
const MIGRATION = lire('supabase/preparees/20261202160000_lectures_directes_et_receptions_reservees.sql')
const RETOUR = lire('supabase/preparees/retour/20261202160100_retour_lectures_directes_et_receptions_reservees.sql')
const ESSAI = lire('supabase/essais/lecturesDirectesEtReceptionsReservees.sql')
const RLS = lire('supabase/essais/rls.sql')
const VALIDATION = lire('supabase/essais/validationExercice.sql')
const sansCommentaires = (t: string) => t.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n')
const rangee = fichiersDuSchema().some((f) => /\/\d{14}_lectures_directes_et_receptions_reservees\.sql$/.test(f.chemin))

describe('le module redit la migration', () => {
  it('les deux tables et les trois fonctions', () => {
    expect(TABLES_DES_LECTURES_ET_RECEPTIONS).toEqual(['lectures_directes_d_extract_piece', 'receptions_reservees'])
    for (const t of TABLES_DES_LECTURES_ET_RECEPTIONS) expect(MIGRATION).toContain(`create table public.${t} (`)
    expect(MIGRATION).toContain(`create function public.${FONCTIONS_DES_LECTURES_ET_RECEPTIONS.compter}(p_compte uuid, p_plafond integer) returns integer`)
    expect(MIGRATION).toContain(`create function public.${FONCTIONS_DES_LECTURES_ET_RECEPTIONS.reserver}(p_dossier uuid, p_empreinte text) returns boolean`)
    expect(MIGRATION).toContain(`create function public.${FONCTIONS_DES_LECTURES_ET_RECEPTIONS.achever}(p_empreinte text) returns boolean`)
  })

  it('le plafond tient sous la borne de la table et de la fonction ; la reprise après quatre minutes, aux deux endroits', () => {
    expect(PLAFOND_DES_LECTURES_DIRECTES_PAR_JOUR).toBeGreaterThanOrEqual(1)
    expect(PLAFOND_DES_LECTURES_DIRECTES_PAR_JOUR).toBeLessThanOrEqual(BORNE_DU_PLAFOND)
    expect(MIGRATION).toContain(`check (nombre between 1 and ${BORNE_DU_PLAFOND})`)
    expect(MIGRATION).toContain(`p_plafond not between 1 and ${BORNE_DU_PLAFOND} then`)
    const reprises = MIGRATION.match(new RegExp(`reservee_le < now\\(\\) - interval '${MINUTES_AVANT_REPRISE} minutes'`, 'g')) ?? []
    expect(reprises).toHaveLength(2)
  })

  it('aucune colonne de texte libre : ni identifiant de Resend, ni objet, ni expéditeur, ni nom de fichier', () => {
    const colonnes = (t: string) => {
      const corps = new RegExp(`create table public\\.${t} \\(([\\s\\S]*?)\\n\\);`, 'i').exec(MIGRATION)?.[1] ?? ''
      return [...corps.matchAll(/^\s{2}(\w+) (\w+)/gm)].map((m) => `${m[1]} ${m[2]}`).filter((c) => !c.startsWith('constraint '))
    }
    expect(colonnes('lectures_directes_d_extract_piece')).toEqual(['compte uuid', 'jour date', 'nombre integer'])
    expect(colonnes('receptions_reservees')).toEqual(['empreinte text', 'dossier_id uuid', 'reservee_le timestamptz', 'achevee_le timestamptz'])
    expect(MIGRATION).toContain("check (empreinte ~ '^[0-9a-f]{64}$')")
  })

  it('aucune policy permissive, aucun droit aux rôles de l’API, aucune fonction security definer ; le service seul exécute', () => {
    const texte = sansCommentaires(MIGRATION)
    for (const t of TABLES_DES_LECTURES_ET_RECEPTIONS) {
      expect(texte).toContain(`alter table public.${t} enable row level security;`)
      expect(texte).toContain(`revoke all on public.${t} from anon, authenticated;`)
      expect(texte).not.toMatch(new RegExp(`grant\\s+[^;]*\\bon\\s+(?:table\\s+)?public\\.${t}\\b`, 'i'))
    }
    expect([...texte.matchAll(/create policy (\w+) on public\.(\w+) as (\w+)/gi)].map((m) => `${m[1]}:${m[2]}:${m[3]}`))
      .toEqual(['deux_facteurs:lectures_directes_d_extract_piece:restrictive', 'deux_facteurs:receptions_reservees:restrictive'])
    expect(texte).not.toMatch(/security\s+definer/i)
    const accordes = [...texte.matchAll(/grant execute on function public\.(\w+)\([^)]*\) to (\w+);/g)].map((m) => `${m[1]}:${m[2]}`)
    expect(accordes).toEqual(Object.values(FONCTIONS_DES_LECTURES_ET_RECEPTIONS).map((f) => `${f}:service_role`))
  })

  it('par l’outil : aucun mot qui retient l’application ; le retour, lui, se colle et retire tout', () => {
    expect(MIGRATION).not.toMatch(/\b(?:drop|truncate)\b/i)
    expect(MIGRATION).not.toMatch(/\bdelete\s+from\b/i)
    expect(MIGRATION).not.toMatch(/[\\\r]/)
    for (const t of TABLES_DES_LECTURES_ET_RECEPTIONS) expect(RETOUR).toMatch(new RegExp(`drop table public\\.${t};`, 'i'))
    for (const f of Object.values(FONCTIONS_DES_LECTURES_ET_RECEPTIONS)) expect(RETOUR).toMatch(new RegExp(`drop function public\\.${f}\\(`, 'i'))
  })

  it('les essais l’attendent : l’essai et le bloc LR de rls.sql EN ATTENTE sans elle, le contrôle 141 compte ses deux gardes', () => {
    expect(ESSAI).toContain('EN ATTENTE de la migration lectures_directes_et_receptions_reservees')
    expect(RLS).toContain('do $lr$')
    expect(RLS).toContain('LR. les journaux des lectures directes et des réceptions réservées : EN ATTENTE de la migration lectures_directes_et_receptions_reservees')
    expect(VALIDATION).toContain("|| case when to_regclass('public.lectures_directes_d_extract_piece') is null then array[]::text[] else "
      + "array['lectures_directes_d_extract_piece.lectures_directes_d_extract_piece_garde:garder_lectures_directes_d_extract_piece:parent:aucun:O'] end")
    expect(VALIDATION).toContain("|| case when to_regclass('public.receptions_reservees') is null then array[]::text[] else "
      + "array['receptions_reservees.receptions_reservees_garde:garder_receptions_reservees:dossier:O'] end")
  })
})

describe('les drapeaux', () => {
  it('ne se lèvent qu’avec la migration rangée dans l’export, et ensemble', () => {
    expect(PLAFOND_DES_LECTURES_DIRECTES_EN_BASE).toBe(rangee)
    expect(RECEPTIONS_RESERVEES_EN_BASE).toBe(rangee)
  })
})
