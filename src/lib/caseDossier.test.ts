import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  AUCUN_DROIT_A_CHANGER_A_NEUF, CASE_DOSSIER_PREVUE, CASES_QUI_SUPPOSENT_LE_DOSSIER, REFUS_EMPREINTE_DU_FICHIER, REFUS_RIEN_A_COMPARER,
  REFUS_SANS_LA_CASE_DOSSIER, demandeDeChangementANeuf, demandeDuDoublonAuDepot, empreinteDuFichierRecevable,
  ligneDAvantLaCaseDossier, refusDeLaCaseDossier, type CasesDeLaGarde,
} from './caseDossier'
import { sansLaCaseDossier } from '../test/essaiSql'

// LA CASE « DOSSIER » (espace client, étape B6a ; conception 61) : le drapeau, la pureté du module, et ses mots confrontés au
// texte de la migration (dans l'export depuis son collage, 296) et de son retour. Ce que la base fait de la case, de sa
// garde, du prédicat et du doublon, l'essai le joue : supabase/essais/caseDossier.sql.
const RACINE = process.cwd()
const NOM = 'case_dossier_de_l_acces'
const MIGRATION = readFileSync(resolve(RACINE, `supabase/schema/20261205180000_${NOM}.sql`), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261204164100_retour_${NOM}.sql`), 'utf8')
const MODULE = readFileSync(resolve(RACINE, 'src/lib/caseDossier.ts'), 'utf8')
/** Un texte de l'application tel qu'une chaîne SQL l'écrit : l'apostrophe typographique du module, droite et doublée. */
const enSql = (texte: string) => texte.replace(/’/g, "''")

describe('la case « Dossier » : le drapeau', () => {
  it('est levé avec la migration dans l’export (296), qui n’est plus parmi les préparées', () => {
    const exportee = readdirSync(resolve(RACINE, 'supabase/schema')).some((f) => new RegExp(`^\\d{14}_${NOM}\\.sql$`).test(f))
    expect(CASE_DOSSIER_PREVUE).toBe(exportee)
    expect(CASE_DOSSIER_PREVUE).toBe(true)
    expect(readdirSync(resolve(RACINE, 'supabase/preparees')).filter((f) => f.endsWith(`_${NOM}.sql`))).toEqual([])
    expect(existsSync(resolve(RACINE, 'supabase/essais/caseDossier.sql'))).toBe(true)
  })

  it('le module n’importe qu’un type, et ne sort nulle part', () => {
    const code = MODULE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    expect([...code.matchAll(/^import\b.*$/gm)].map((m) => m[0])).toEqual(["import type { Domaine } from './droitsAcces'"])
    expect(code).not.toMatch(/supabase|\bfetch\s*\(|\bconsole\s*\.|\bDate\b|localStorage|\bimport\s*\(/)
  })
})

describe('la case « Dossier » : la garde redite', () => {
  const acces = (cases: Partial<CasesDeLaGarde> = {}): CasesDeLaGarde => ({
    droit_dossier: false, droit_banque: false, droit_caisse: false, droit_achats: false, ...cases,
  })

  it('« Banque », « Caisse » et « Achats », elles seules, supposent « Dossier »', () => {
    expect(CASES_QUI_SUPPOSENT_LE_DOSSIER).toEqual(['banque', 'caisse', 'achats'])
    expect(MIGRATION).toContain('if new.droit_dossier or not (new.droit_banque or new.droit_caisse or new.droit_achats) then')
    expect(MIGRATION).toContain('after insert or update of droit_dossier, droit_banque, droit_caisse, droit_achats on public.memberships')
  })

  it('une case qui arrive sans « Dossier » se refuse ; avec elle, ou sans case, rien', () => {
    for (const c of CASES_QUI_SUPPOSENT_LE_DOSSIER) {
      expect(refusDeLaCaseDossier(acces(), acces({ [`droit_${c}`]: true }), false), c).toBe(REFUS_SANS_LA_CASE_DOSSIER)
      expect(refusDeLaCaseDossier(acces({ droit_dossier: true }), acces({ droit_dossier: true, [`droit_${c}`]: true }), false)).toBeNull()
      // le super-administrateur ne coche pas non plus : seule son insertion passe
      expect(refusDeLaCaseDossier(acces(), acces({ [`droit_${c}`]: true }), true), c).toBe(REFUS_SANS_LA_CASE_DOSSIER)
    }
    expect(refusDeLaCaseDossier(acces({ droit_dossier: true }), acces(), false)).toBeNull()
  })

  it('« Dossier » décochée sous une des trois se refuse, pour tout auteur', () => {
    expect(refusDeLaCaseDossier(acces({ droit_dossier: true, droit_caisse: true }), acces({ droit_caisse: true }), true))
      .toBe(REFUS_SANS_LA_CASE_DOSSIER)
  })

  it('l’insertion : refusée sans « Dossier », sauf celle du super-administrateur (la restauration)', () => {
    expect(refusDeLaCaseDossier(null, acces({ droit_banque: true }), false)).toBe(REFUS_SANS_LA_CASE_DOSSIER)
    expect(refusDeLaCaseDossier(null, acces({ droit_banque: true }), true)).toBeNull()
    expect(refusDeLaCaseDossier(null, acces(), false)).toBeNull()
  })

  it('un accès restauré qui porte déjà une des trois sans « Dossier » : ce qui n’arrive pas ne se juge pas', () => {
    const restaure = acces({ droit_banque: true, droit_caisse: true })
    expect(refusDeLaCaseDossier(restaure, acces({ droit_banque: true }), false)).toBeNull()
    expect(refusDeLaCaseDossier(restaure, acces({ droit_banque: true, droit_caisse: true, droit_achats: true }), false))
      .toBe(REFUS_SANS_LA_CASE_DOSSIER)
  })

  it('ses mots sont ceux de la garde, au caractère près', () => {
    expect(MIGRATION).toContain(`raise exception '${enSql(REFUS_SANS_LA_CASE_DOSSIER)}'\n    using errcode = '23514';`)
  })
})

describe('la case « Dossier » : la forme à neuf', () => {
  it('ses neuf paramètres partent toujours, dans l’ordre de la signature, le seul cliqué non nul', () => {
    const signature = /create function public\.changer_droits_acces\(([^)]*)\)/i.exec(MIGRATION)?.[1]
    expect(signature, 'la forme à neuf de la migration').toBeDefined()
    const noms = signature!.split(',').map((p) => p.trim().split(/\s+/)[0])
    expect(noms).toHaveLength(9)
    const demande = demandeDeChangementANeuf('m1', 'dossier', true)
    expect(Object.keys(demande)).toEqual(noms)
    expect(demande).toEqual({
      p_membership_id: 'm1', p_ventes: null, p_banque: null, p_caisse: null, p_comptes: null, p_achats: null, p_frais: null,
      p_documents: null, p_dossier: true,
    })
    expect(demandeDeChangementANeuf('m1', 'banque', false)).toMatchObject({ p_banque: false, p_dossier: null })
  })

  it('le refus d’une demande vide nomme les huit cases, aux mots de la migration', () => {
    expect(MIGRATION).toContain(`raise exception '${enSql(AUCUN_DROIT_A_CHANGER_A_NEUF)}' using errcode = '22023';`)
  })
})

describe('la case « Dossier » : le doublon au dépôt', () => {
  const sha = 'ab'.repeat(32)

  it('l’empreinte d’un fichier : un SHA-256 en hexadécimal minuscule, la forme que la fonction juge', () => {
    expect(MIGRATION).toContain("p_empreinte_fichier !~ '^[0-9a-f]{64}$'")
    expect(empreinteDuFichierRecevable(sha)).toBe(true)
    for (const e of [sha.toUpperCase(), sha.slice(1), `${sha}0`, `${sha.slice(2)} z`, '']) expect(empreinteDuFichierRecevable(e), e).toBe(false)
  })

  it('la demande part avec le texte tel quel ; ses deux refus dits avant l’appel, aux mots de la fonction', () => {
    expect(demandeDuDoublonAuDepot('d1', sha, '  Facture  ')).toEqual({
      demande: { p_dossier_id: 'd1', p_empreinte_fichier: sha, p_texte_lu: '  Facture  ' },
    })
    expect(demandeDuDoublonAuDepot('d1', null, 'Facture')).toEqual({
      demande: { p_dossier_id: 'd1', p_empreinte_fichier: null, p_texte_lu: 'Facture' },
    })
    expect(demandeDuDoublonAuDepot('d1', 'AB', null)).toEqual({ refus: REFUS_EMPREINTE_DU_FICHIER })
    expect(demandeDuDoublonAuDepot('d1', null, null)).toEqual({ refus: REFUS_RIEN_A_COMPARER })
    expect(demandeDuDoublonAuDepot('d1', null, '')).toEqual({ refus: REFUS_RIEN_A_COMPARER })
    expect(MIGRATION).toContain(`raise exception '${enSql(REFUS_EMPREINTE_DU_FICHIER)}' using errcode = '22023';`)
    expect(MIGRATION).toContain(`raise exception '${enSql(REFUS_RIEN_A_COMPARER)}' using errcode = '22023';`)
    expect(MIGRATION).toContain('create function public.doublon_au_depot(p_dossier_id uuid, p_empreinte_fichier text, p_texte_lu text) returns boolean')
  })
})

describe('la case « Dossier » : une sauvegarde d’avant B6a restaurée après elle', () => {
  it('un accès sans la clé reçoit « Dossier », un document sans la sienne un déposant nul ; le reste tel quel', () => {
    const acces = { id: 'm1', droit_banque: true }
    expect(ligneDAvantLaCaseDossier('memberships', acces)).toEqual({ id: 'm1', droit_banque: true, droit_dossier: true })
    expect(ligneDAvantLaCaseDossier('memberships', { id: 'm2', droit_dossier: false })).toEqual({ id: 'm2', droit_dossier: false })
    expect(ligneDAvantLaCaseDossier('documents_divers', { id: 'x' })).toEqual({ id: 'x', deposant: null })
    expect(ligneDAvantLaCaseDossier('documents_divers', { id: 'y', deposant: 'u1' })).toEqual({ id: 'y', deposant: 'u1' })
    expect(ligneDAvantLaCaseDossier('pieces', { id: 'p' })).toEqual({ id: 'p' })
    const rendue = ligneDAvantLaCaseDossier('memberships', acces)
    expect(rendue).not.toBe(acces)
    expect(acces).toEqual({ id: 'm1', droit_banque: true })
  })

  it('les deux colonnes s’ajoutent comme le module le suppose : la case vraie sur l’existant, le déposant sans valeur', () => {
    expect(MIGRATION).toContain('alter table public.memberships add column droit_dossier boolean not null default true;')
    expect(MIGRATION).toContain('alter table public.memberships alter column droit_dossier set default false;')
    expect(MIGRATION).toContain('alter table public.documents_divers add column deposant uuid;')
    expect(MIGRATION).toContain('alter table public.documents_divers alter column deposant set default auth.uid();')
  })
})

describe('la case « Dossier » : le rejeu d’un essai lit l’insertion d’hier', () => {
  const bloc = (avec: string, sans: string) => `do $b6a$ begin\n        -- un commentaire\n        if exists (select from pg_attribute`
    + ` where attrelid = 'public.memberships'::regclass and attname = 'droit_dossier' and not attisdropped) then\n          ${avec}\n`
    + `        else\n          ${sans}\n        end if;\n      end $b6a$;`
  const hier = "insert into memberships (id, droit_caisse) values ('{A}', true);"
  const avec = "insert into memberships (id, droit_caisse, droit_dossier) values ('{A}', true, true);"

  it('rend l’insertion d’hier, et tout autre texte tel quel', () => {
    expect(sansLaCaseDossier(`select 1; ${bloc(avec, hier)}\n      insert into a_nouveaux (id) values ('{X}')`))
      .toBe(`select 1; ${hier}\n      insert into a_nouveaux (id) values ('{X}')`)
    expect(sansLaCaseDossier('select 1')).toBe('select 1')
  })

  it('lève sur un bloc dont les branches ne sont pas deux insertions d’accès, la case dans la première seulement', () => {
    expect(() => sansLaCaseDossier(bloc(hier, hier))).toThrow(/illisible/)
    expect(() => sansLaCaseDossier(bloc(avec, avec))).toThrow(/illisible/)
    expect(() => sansLaCaseDossier(bloc("update memberships set droit_dossier = true where id = '{A}';", hier))).toThrow(/illisible/)
  })

  it('caisse.sql : chaque bloc de ses étapes est lu, aucun ne reste', () => {
    const essai = readFileSync(resolve(RACINE, 'supabase/essais/caisse.sql'), 'utf8')
    const blocs = essai.match(/do \$b6a\$ begin/g) ?? []
    expect(blocs.length).toBeGreaterThanOrEqual(4)
    expect(sansLaCaseDossier(essai)).not.toContain('$b6a$')
  })
})

describe('la case « Dossier » : le retour', () => {
  it('retire la forme à neuf, le prédicat, le doublon, la garde et les deux colonnes', () => {
    for (const ligne of [
      'drop function public.changer_droits_acces(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean);',
      'drop function public.lit_le_dossier(uuid);',
      'drop function public.doublon_au_depot(uuid, text, text);',
      'drop trigger memberships_droit_dossier on public.memberships;',
      'drop function public.garder_droit_dossier();',
      'alter table public.documents_divers drop column deposant;',
      'alter table public.memberships drop column droit_dossier;',
    ]) expect(RETOUR, ligne).toContain(ligne)
  })
})
