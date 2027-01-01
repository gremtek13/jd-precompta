import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { clesPrimairesDuSchema, definitionsSql, fichiersDuSchema } from '../test/schema'

// LE REGISTRE DES TRAITEMENTS NOMME CHAQUE TABLE DE LA BASE (28/11/2026, avant le premier dossier réel).
//
// RGPD.md décrit la FORME de ce que l'application stocke. Jusqu'à ce jour, rien ne le confrontait au schéma : relu contre
// l'export, il ne nommait que 56 des 120 tables — les paiements de l'assurance maladie, les écritures libres, les comptes
// bancaires, les lettres de mission, les copies des fichiers, les options des cabinets n'y paraissaient pas. Une liste tenue
// à la main ne contient que ce à quoi quelqu'un a pensé ; ce test part donc de TOUT l'export (`supabase/schema/`, les
// migrations puis le socle, une table supprimée retirée), comme `sauvegardeTables.test.ts`, par la même lecture
// (`clesPrimairesDuSchema`, `src/test/schema.ts`) : une table créée demain fait échouer la suite tant que le registre ne la
// nomme pas, entre accents graves, au moins une fois (le §4 bis les range toutes, avec leurs données, leurs lecteurs et
// leurs sous-traitants).
//
// Ce que ce test ne garantit pas, annoncé : que ce que RGPD.md dit d'une table soit VRAI. Il garde qu'elle y est nommée ;
// la relecture de son contenu reste un travail d'humain, au premier dossier réel (§4).

const REGISTRE = readFileSync(new URL('../../RGPD.md', import.meta.url), 'utf8')

// Une table de l'export que le registre n'a pas à nommer : sa raison, et leur nombre tenu à l'unité près. Aucune au
// 28/11/2026 — même `taux_change_bce` ou `roles_comptables`, sans donnée personnelle, sont nommées au §4 bis : dire qu'une
// table n'en porte pas est une affirmation du registre, pas un silence.
const EXCEPTIONS: Readonly<Record<string, string>> = {}
const NOMBRE_D_EXCEPTIONS = 0

// Le plancher : le compte du 28/11/2026. Un scanner qui ne trouverait plus rien passerait pour un registre complet.
const PLANCHER_DES_TABLES = 120
const PLANCHER_DES_SEAUX = 4

type Fichier = { chemin: string; texte: string }

export function tablesDeLExport(fichiers: Fichier[]): string[] {
  return [...clesPrimairesDuSchema(fichiers).keys()].sort()
}

/** Les seaux du stockage que l'export crée (`insert into storage.buckets (…) values ('<id>', …)`), lignes de commentaire
 *  écartées. Aucun seau n'est supprimé par l'export ; un `delete from storage.buckets` serait une forme à apprendre. */
export function seauxDeLExport(fichiers: Fichier[]): string[] {
  const seaux = new Set<string>()
  for (const { chemin, texte } of fichiers) {
    const sql = texte.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n')
    if (/delete\s+from\s+storage\.buckets/i.test(sql)) throw new Error(`${chemin} : un seau supprimé, forme jamais rencontrée`)
    for (const m of sql.matchAll(/insert\s+into\s+storage\.buckets\s*\([^)]*\)\s*values\s*\(\s*'([^']+)'/gi)) seaux.add(m[1])
  }
  return [...seaux].sort()
}

/** Les noms que le registre ne nomme pas entre accents graves, moins les exceptions. */
export function absentsDuRegistre(noms: readonly string[], registre: string, exceptions: Readonly<Record<string, string>>): string[] {
  const nommes = new Set([...registre.matchAll(/`([a-z0-9_-]+)`/g)].map((m) => m[1]))
  return noms.filter((n) => !nommes.has(n) && !(n in exceptions))
}

describe('RGPD.md nomme chaque table et chaque seau de l’export', () => {
  const fichiers = fichiersDuSchema()
  const tables = tablesDeLExport(fichiers)
  const seaux = seauxDeLExport(fichiers)

  it('le balayage voit tout l’export (plancher)', () => {
    expect(tables.length).toBeGreaterThanOrEqual(PLANCHER_DES_TABLES)
    expect(seaux.length).toBeGreaterThanOrEqual(PLANCHER_DES_SEAUX)
    // Une table du socle (créée hors migration) et une des migrations récentes : les deux racines sont lues.
    expect(tables).toEqual(expect.arrayContaining(['lignes_bancaires', 'ecritures_libres', 'copies_des_fichiers']))
    expect(tables).not.toContain('pack_pieces')
  })

  it('aucune table de l’export n’est absente du registre', () => {
    expect(
      absentsDuRegistre(tables, REGISTRE, EXCEPTIONS),
      'Table de l’export que RGPD.md ne nomme pas : la ranger au §4 bis (ses données personnelles, de qui, qui la lit, '
      + 'si elle part chez un sous-traitant), et au §2 si elle porte un traitement nouveau.',
    ).toEqual([])
  })

  it('aucun seau de l’export n’est absent du registre', () => {
    expect(absentsDuRegistre(seaux, REGISTRE, {})).toEqual([])
  })

  it('les exceptions sont comptées, et chacune est vivante', () => {
    expect(Object.keys(EXCEPTIONS).length).toBe(NOMBRE_D_EXCEPTIONS)
    for (const [table, raison] of Object.entries(EXCEPTIONS)) {
      expect(raison.trim().length, `l’exception ${table} porte sa raison`).toBeGreaterThan(20)
      expect(tables, `l’exception ${table} désigne une table de l’export`).toContain(table)
      expect(REGISTRE.includes(`\`${table}\``), `l’exception ${table} est nommée par le registre : la retirer`).toBe(false)
    }
  })

  it('LE SCANNER VOIT UN DÉFAUT PLANTÉ', () => {
    const synthetique: Fichier[] = [
      { chemin: 'supabase/schema/00_a.sql', texte: 'create table public.nommee (\n  id uuid primary key\n);\n'
        + "insert into storage.buckets (id, name, public) values ('seau-nomme', 'seau-nomme', false);" },
      { chemin: 'supabase/schema/01_b.sql', texte: 'create table if not exists oubliee (id uuid primary key);\n'
        + 'create table public.jetee (id uuid primary key);\ndrop table public.jetee;\n'
        + "insert into storage.buckets (id, name, public, file_size_limit)\nvalues ('seau-oublie', 'seau-oublie', false, 1);" },
      // Une ligne de commentaire qui CITE la forme ne crée rien.
      { chemin: 'supabase/schema/02_c.sql', texte: '-- create table public.fantome (id uuid);\n-- insert into storage.buckets (id) values (\'fantome\');' },
    ]
    // Un nom cité sans accents graves, ou comme partie d'un autre nom, ne compte pas.
    const registre = 'Le registre nomme `nommee` et `seau-nomme` ; il parle d’oubliee sans la nommer, et de `oubliee_bis`.'
    expect(tablesDeLExport(synthetique)).toEqual(['nommee', 'oubliee'])
    expect(seauxDeLExport(synthetique)).toEqual(['seau-nomme', 'seau-oublie'])
    expect(absentsDuRegistre(tablesDeLExport(synthetique), registre, {})).toEqual(['oubliee'])
    expect(absentsDuRegistre(seauxDeLExport(synthetique), registre, {})).toEqual(['seau-oublie'])
    // Une exception la couvre…
    expect(absentsDuRegistre(['oubliee'], registre, { oubliee: 'raison' })).toEqual([])
    // … et le vrai registre, privé d'une table qu'il nomme, la voit manquer.
    const ampute = REGISTRE.replaceAll('`taux_change_bce`', 'taux_change_bce')
    expect(absentsDuRegistre(tables, ampute, EXCEPTIONS)).toEqual(['taux_change_bce'])
    // Un seau supprimé est une forme à apprendre, pas un silence.
    expect(() => seauxDeLExport([{ chemin: 'x.sql', texte: "delete from storage.buckets where id = 'packs';" }])).toThrow()
  })
})

describe('le §4 bis ne dit pas « aucun accès client » d’une famille qu’une fonction ouvre au client (docs-rgpd#2)', () => {
  // La ligne des honoraires disait « aucun accès client » alors que `lettres_de_mission_du_client`, accordée à
  // `authenticated` et gardée par `client_du_dossier(…, 'documents')`, rend au client ses lettres proposées depuis le
  // 03/12/2026. La fonction est lue dans l'export, jamais supposée.
  // La DERNIÈRE définition, celle que la base exécute (`definitionsSql` ne distingue pas les capitales), et le fichier
  // qui la porte, pour son `grant`.
  const derniere = definitionsSql('lettres_de_mission_du_client', fichiersDuSchema()).at(-1)
  const fichier = fichiersDuSchema().find((f) => f.chemin === derniere?.chemin)

  it('l’export ouvre les lettres de mission au client « Documents », et la ligne des honoraires le dit', () => {
    expect(derniere, 'lettres_de_mission_du_client absente de l’export').toBeDefined()
    expect(derniere!.definition).toMatch(/client_du_dossier\(p_dossier_id, 'documents'\)/)
    expect(fichier!.texte).toMatch(/grant execute on function public\.lettres_de_mission_du_client\([^)]*\) to authenticated/i)
    const ligne = REGISTRE.split('\n').find((l) => l.startsWith('| **Les honoraires du cabinet**'))
    expect(ligne).toBeDefined()
    expect(ligne).not.toMatch(/aucun accès client/)
    expect(ligne).toContain('`lettres_de_mission_du_client`')
    expect(ligne).toContain('accès « Documents »')
  })
})
