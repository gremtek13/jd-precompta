import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fichiersDuSchema, fichiersPrepares, migrationRangee } from '../test/schema'
import {
  ACCES_CLIENT_HORS_DE_L_EQUIPE_PREVU, REFUS_D_UN_COMPTE_D_EQUIPE, estLeRefusDUnCompteDEquipe, refusDeLAccesClient,
  type EcritureDUnAcces,
} from './accesClientHorsDeLEquipe'

// LE COMPTE D'UNE ÉQUIPE NE REÇOIT PAS D'ACCÈS CLIENT (ACCEQ, la n° 46, en production depuis le 14/12/2026, 315) : la règle du
// module, puis ses mots et sa forme confrontés au texte de la migration, à son essai et à la phrase de `create-client-access`. La
// base elle-même se juge par supabase/essais/accesClientHorsDeLEquipe.sql, sur une réplique (ses mutations y mordent). Données
// FICTIVES.

const NOM = 'acces_client_hors_de_l_equipe'
const EXPORTEE = `supabase/schema/20261214083443_${NOM}.sql`
// Le texte de la migration, où qu'il soit : rangée dans l'export depuis le 14/12/2026, préparée avant.
const MIGRATION = [...fichiersDuSchema(), ...fichiersPrepares()].find((f) => new RegExp(`/\\d{14}_${NOM}\\.sql$`).test(f.chemin))
const racine = new URL('../../', import.meta.url).pathname
const lire = (chemin: string) => readFileSync(racine + chemin, 'utf8')
const enSql = (texte: string) => texte.replace(/'/g, "''")

const ecriture = (e: Partial<EcritureDUnAcces>): EcritureDUnAcces => ({
  operation: 'insertion', changeDeCompteOuDeDossier: false, sousLaSessionDUnSuperAdministrateur: false,
  compteDUneEquipe: false, compteSuperAdministrateur: false, ...e,
})

describe('la règle de la garde', () => {
  it('refuse l’insertion d’un accès au compte d’une équipe ou d’un super-administrateur, hors de la session d’un super-administrateur', () => {
    expect(refusDeLAccesClient(ecriture({ compteDUneEquipe: true }))).toBe(REFUS_D_UN_COMPTE_D_EQUIPE)
    expect(refusDeLAccesClient(ecriture({ compteSuperAdministrateur: true }))).toBe(REFUS_D_UN_COMPTE_D_EQUIPE)
    expect(refusDeLAccesClient(ecriture({ compteDUneEquipe: true, compteSuperAdministrateur: true }))).toBe(REFUS_D_UN_COMPTE_D_EQUIPE)
    expect(refusDeLAccesClient(ecriture({}))).toBeNull()
  })

  it('laisse l’insertion du super-administrateur sous sa session (la restauration, l’accès dormant compris), jamais sa mise à jour', () => {
    expect(refusDeLAccesClient(ecriture({ sousLaSessionDUnSuperAdministrateur: true, compteDUneEquipe: true }))).toBeNull()
    expect(refusDeLAccesClient(ecriture({
      operation: 'mise_a_jour', changeDeCompteOuDeDossier: true, sousLaSessionDUnSuperAdministrateur: true, compteDUneEquipe: true,
    }))).toBe(REFUS_D_UN_COMPTE_D_EQUIPE)
  })

  it('une mise à jour ne se juge que si elle change le compte ou le dossier : les cases d’un accès dormant passent', () => {
    expect(refusDeLAccesClient(ecriture({ operation: 'mise_a_jour', compteDUneEquipe: true }))).toBeNull()
    expect(refusDeLAccesClient(ecriture({ operation: 'mise_a_jour', changeDeCompteOuDeDossier: true, compteDUneEquipe: true })))
      .toBe(REFUS_D_UN_COMPTE_D_EQUIPE)
    expect(refusDeLAccesClient(ecriture({ operation: 'mise_a_jour', changeDeCompteOuDeDossier: true }))).toBeNull()
  })

  it('reconnaît le refus de la base à son code et à ses mots, jamais au seul code', () => {
    expect(estLeRefusDUnCompteDEquipe({ code: '23514', message: REFUS_D_UN_COMPTE_D_EQUIPE })).toBe(true)
    expect(estLeRefusDUnCompteDEquipe({ code: '23514', message: 'Le dossier du cabinet ne reçoit aucun accès client.' })).toBe(false)
    expect(estLeRefusDUnCompteDEquipe({ code: 'P0001', message: REFUS_D_UN_COMPTE_D_EQUIPE })).toBe(false)
    expect(estLeRefusDUnCompteDEquipe(null)).toBe(false)
    expect(estLeRefusDUnCompteDEquipe(undefined)).toBe(false)
  })
})

describe('la migration n° 46, son essai et la fonction qui ouvre un accès disent la même chose', () => {
  it('rangée dans l’export (315), plus préparée, le drapeau levé avec elle ; son retour et son essai restent', () => {
    expect(fichiersPrepares().filter((f) => f.chemin.endsWith(`_${NOM}.sql`))).toEqual([])
    expect(fichiersDuSchema().filter((f) => f.chemin.endsWith(`_${NOM}.sql`)).map((f) => f.chemin)).toEqual([EXPORTEE])
    expect(MIGRATION?.chemin).toBe(EXPORTEE)
    expect(ACCES_CLIENT_HORS_DE_L_EQUIPE_PREVU).toBe(migrationRangee(NOM))
    expect(ACCES_CLIENT_HORS_DE_L_EQUIPE_PREVU).toBe(true)
    expect(existsSync(`${racine}supabase/preparees/retour/20261212143100_retour_${NOM}.sql`)).toBe(true)
    expect(existsSync(`${racine}supabase/essais/accesClientHorsDeLEquipe.sql`)).toBe(true)
  })

  it('la garde lève les mots du module, une fois, en 23514', () => {
    const texte = MIGRATION!.texte.replace(/\s+/g, ' ')
    const leve = `raise exception '${enSql(REFUS_D_UN_COMPTE_D_EQUIPE)}' using errcode = '23514';`
    expect(texte.split(leve)).toHaveLength(2)
  })

  it('dans l’ordre du module : la mise à jour qui ne change rien, l’insertion du super-administrateur, puis les deux tables', () => {
    const texte = MIGRATION!.texte.replace(/\s+/g, ' ')
    const sansChangement = texte.indexOf("if tg_op = 'UPDATE' and new.user_id = old.user_id and new.dossier_id = old.dossier_id then return null; end if;")
    const superAdministrateur = texte.indexOf("if tg_op = 'INSERT' and public.is_super_admin() then return null; end if;")
    const equipe = texte.indexOf('if exists (select 1 from public.cabinet_admins c where c.user_id = new.user_id) '
      + 'or exists (select 1 from public.super_admins s where s.user_id = new.user_id) then')
    expect(sansChangement).toBeGreaterThan(0)
    expect(superAdministrateur).toBeGreaterThan(sansChangement)
    expect(equipe).toBeGreaterThan(superAdministrateur)
    expect(texte.indexOf(`raise exception '${enSql(REFUS_D_UN_COMPTE_D_EQUIPE)}'`)).toBeGreaterThan(equipe)
  })

  it('une garde security definer, search_path fixé, qu’aucun rôle de l’API n’exécute, sur un déclencheur AFTER du compte et du dossier', () => {
    const texte = MIGRATION!.texte.replace(/\s+/g, ' ')
    expect(texte).toContain("create function public.garder_acces_hors_de_l_equipe() returns trigger language plpgsql security definer set search_path to 'public'")
    expect(texte).toContain('revoke execute on function public.garder_acces_hors_de_l_equipe() from public, anon, authenticated;')
    expect(texte).toContain('create trigger memberships_hors_de_l_equipe after insert or update of user_id, dossier_id on public.memberships '
      + 'for each row execute function public.garder_acces_hors_de_l_equipe();')
    // Après les quatre gardes AFTER de la table (leurs refus passent avant le sien : PostgreSQL les tire dans l'ordre de leurs
    // noms), avant les traces.
    const declencheur = /create trigger (\w+) after insert/i.exec(texte)?.[1] ?? ''
    expect(declencheur).toBe('memberships_hors_de_l_equipe')
    for (const avant of ['memberships_dossier_du_cabinet', 'memberships_droit_caisse', 'memberships_droit_dossier', 'memberships_droit_ventes']) {
      expect(declencheur > avant, avant).toBe(true)
    }
    expect(declencheur < 'memberships_trace_des_droits').toBe(true)
    // Ni mot qui retire, ni barre oblique inverse, ni retour chariot : l'outil l'applique.
    expect(MIGRATION!.texte).not.toMatch(/\b(drop|delete|truncate)\b/i)
    expect(MIGRATION!.texte).not.toMatch(/[\\\r]/)
  })

  it('l’essai exige les mêmes mots, et `create-client-access` dit son refus 409 par les mêmes', () => {
    const essai = lire('supabase/essais/accesClientHorsDeLEquipe.sql')
    expect(essai).toContain(`refus_equipe constant text := '${enSql(REFUS_D_UN_COMPTE_D_EQUIPE)}';`)
    const fonction = lire('supabase/functions/create-client-access/index.ts')
    // La phrase de la voie normale, une constante depuis ACCEQ-Q3 (A), que la garde de la n° 46 redit après une course.
    expect(fonction).toContain(`const REFUS_D_UN_COMPTE_D_EQUIPE_A_L_ECRAN =\n  "${REFUS_D_UN_COMPTE_D_EQUIPE.replace(/\.$/, '')}, et rien n'y a été changé.`)
    expect(fonction).toContain('      return json({ error: REFUS_D_UN_COMPTE_D_EQUIPE_A_L_ECRAN }, 409)\n')
  })
})
