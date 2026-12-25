import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { espaces, instructions, litterauxReunis, type Morceau, morceaux, nomsDesListes } from '../test/blocsSql'
import { fichiersDuSchema, fichiersPrepares } from '../test/schema'

// LES OBJETS CRÉÉS DANS UN BLOC `do`, QUE L'INVENTAIRE DE L'EXPORT NE VOIT PAS (22/11/2026, la relecture d'EL8).
//
// supabase/essais/inventaire.py, le troisième contrôle de l'export (supabase/schema/README.md), tire des FICHIERS les objets
// que chaque instruction crée ou retire, et les compare à ceux de la base. Le corps d'un bloc `do $…$ … $…$` est une seule
// instruction, qu'il ne lit pas : un déclencheur, une policy, un index ou une contrainte qu'une migration pose dans un bloc
// (par un `execute`, ou par une instruction du bloc) existe en base sans exister dans l'export, et le contrôle diverge après
// le collage. Relevé le 22/11/2026 sur une réplique égale à la production (249), chaque préparée appliquée puis les deux
// moitiés de l'inventaire comparées : la porte d'accès (`_acces_avant_les_gardes`), posée « si sa fonction est en base »
// alors qu'elle y est depuis le 15/11/2026, échappait à l'inventaire dans sept préparées — onze déclencheurs (INAL5 trois,
// INV2, LIA2, EXD2, INV4, AFF2 deux, INV3, et EL2 avant EL8). Elles la posent désormais en clair (HISTORIQUE.md, « LES
// PORTES POSÉES EN CLAIR DANS LES PRÉPARÉES »).
//
// LA RÈGLE, sur l'export et les préparées (hors de leurs retours) : aucun objet ne se crée dans un bloc `do` — create
// [constraint] trigger, create policy, create [unique] index, add constraint ; et create table, add column, create
// function, create view, la RLS activée, que le relevé ne sait même pas lire dans un bloc —, sauf les cas NOMMÉS ci-dessous,
// chacun sa raison et son nombre. Un mot de création dans le corps d'une fonction (que la migration n'exécute pas, mais qu'un
// appel exécuterait hors de l'inventaire) est une forme non reconnue : une faute. Ce qui n'est pas une création : le rendu
// du catalogue comparé dans une garde (`CREATE TRIGGER …` en capitales, dans un bloc qui lit `pg_get_triggerdef`,
// `pg_get_indexdef` ou `pg_get_constraintdef`), compté à part.
//
// Il part de TOUT : chaque instruction de chaque fichier, découpée hors des littéraux, des identifiants et des corps ; un bloc
// `do` d'une autre forme que `do $balise$ … $balise$` est une faute ; une table qu'il ne sait pas nommer (`%s`, `%I` sans
// liste) aussi. Les planchers : le nombre de fichiers, de blocs, de créations de chaque cas nommé, relevés le 22/11/2026.

type Fichier = { chemin: string; texte: string }

/** Un texte relu sans commentaires, ses littéraux remis entre quotes : ce qu'un bloc exécute, tel que les motifs le lisent. */
const recompose = (ms: Morceau[]) => ms.map((m) => (m.genre === 'code' ? m.texte : m.genre === 'litteral' ? `'${m.texte}'` : `$x$${m.texte}$x$`)).join('')

/** Les mots de création : tous ceux que le relevé juge, ceux qu'il sait lire et les autres. */
const MOT = /\b(create\s+(?:or\s+replace\s+)?(?:constraint\s+)?trigger|create\s+policy|create\s+(?:unique\s+)?index|add\s+constraint|create\s+(?:or\s+replace\s+)?function|create\s+(?:or\s+replace\s+)?view|create\s+(?:\w+\s+){0,2}?table|add\s+column|enable\s+row\s+level\s+security)\b/gi
const CIBLE = String.raw`(?:only\s+)?(?:"?(\w+)"?\.)?"?([\w%]+)"?`
const LECTURES = [
  { genre: 'declencheur', motif: new RegExp(String.raw`^create\s+(?:or\s+replace\s+)?(?:constraint\s+)?trigger\s+"?(\w+)"?\s+(?:before|after|instead\s+of)\s[^;']*?\bon\s+${CIBLE}`, 'i') },
  { genre: 'policy', motif: new RegExp(String.raw`^create\s+policy\s+"?(\w+)"?\s+on\s+${CIBLE}`, 'i') },
  { genre: 'index', motif: new RegExp(String.raw`^create\s+(?:unique\s+)?index\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?"?(\w+)"?\s+on\s+${CIBLE}`, 'i') },
] as const
/** La table d'une contrainte : l'`alter table` qui la précède dans le même littéral ou la même instruction du bloc. */
const ALTER = new RegExp(String.raw`alter\s+table\s+(?:if\s+exists\s+)?${CIBLE}\s[^;']*$`, 'i')

const CONDITION_DF = "if to_regprocedure('public.deux_facteurs_satisfaits()') is not null then"
const EXPRESSION_DF = 'as restrictive for all to authenticated using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))'
const BALAYAGE_DF = "for t in select c.oid::regclass from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')"
const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** La pose de la boucle de `deux_facteurs_exiges` : sur `%s`, à l'expression exacte (les blancs ramenés, toute casse). */
const BOUCLE_DF = new RegExp(String.raw`^create\s+policy\s+deux_facteurs\s+on\s+%s\s+` + echapper(EXPRESSION_DF).replace(/ /g, String.raw`\s+`), 'i')
const CONDITION_PAIRE = /if exists \(select 1 from pg_attribute a where a\.attrelid = 'public\.ecritures_brouillon'::regclass and a\.attname = '(\w+)' and not a\.attisdropped\) then/g
const GARDE_DES_PREPAREES = "where t.tgrelid = to_regclass('public.' || v_table) and not t.tgisinternal and t.tgtype & 3 = 3 and t.tgtype & 20 <> 0 and p.prosecdef) then"
const RENDU_DU_CATALOGUE = /\bpg_get_(?:trigger|index|constraint)def\s*\(/i

/** Les douze tables du socle (supabase/schema/socle/1_tables_sans_migration.sql) : socle.sql rend leurs contraintes, index
 *  et policies du catalogue — jamais leurs déclencheurs —, et le socle se régénère après toute migration qui les touche. */
const TABLES_DU_SOCLE = ['cotisations_declarees', 'documents_divers', 'ecritures_brouillon', 'immobilisations', 'informations_dossier',
  'lignes_bancaires', 'natures_immobilisation', 'references_annuelles', 'references_postes_annuels', 'regles_bancaires_ignorees',
  'sous_dossiers', 'tiers_categories']

/** Les cas nommés : des créations dans un bloc que la règle admet, chacune sa raison ; leur nombre est épinglé plus bas. */
export const CAS_NOMMES = {
  restrictive: 'la restrictive `deux_facteurs` sous la condition que `deux_facteurs_satisfaits()` soit en base, sur une table que le fichier '
    + 'crée : `deux_facteurs_exiges` est préparée (deuxFacteursDesTablesNeuves.test.ts exige la pose sous condition) ; rien ne se crée avant '
    + 'elle, et l’inventaire la compte comme la base depuis le 23/11/2026 (DF-INV-Q1 (A)) : effective seulement si la fonction est déjà là au '
    + 'point du rejeu, `deux_facteurs_exiges` rejouée avant dans l’ordre des fichiers (éprouvé plus bas, par l’inventaire lui-même)',
  paire: 'la contrainte d’une paire de sources neuves du brouillon (`ecritures_brouillon`, une table du socle), posée par la seconde de la '
    + 'paire à se coller : socle.sql rend les contraintes du brouillon du catalogue, et le socle se régénère au collage — l’inventaire les compte',
  balayage: 'la boucle `$policies$` de `deux_facteurs_exiges`, la restrictive sur chaque table de public présente : l’inventaire la compte '
    + 'depuis le 23/11/2026 (DF-INV-Q1 (A)) sur les tables que l’export a créées à ce point du rejeu — 108 sur la production du jour, 125 avec '
    + 'les préparées, comme la base —, celle des douze du socle venant du socle rendu du catalogue, `as restrictive` (socle.sql) ; éprouvé plus bas',
  porteDesPreparees: 'le bloc `$preparees$` de la porte (en production depuis le 15/11/2026) : la porte sur la table d’une préparée qui portait '
    + 'déjà sa garde ; aucune ne l’était, rien ne s’est créé, et toute préparée exige désormais la porte en tête',
} as const
type CasNomme = keyof typeof CAS_NOMMES

export type Releve = {
  fautes: string[]
  blocs: number
  cas: Record<CasNomme, number>
  verifications: number
}

/** La fin de la branche ouverte par le `if` en `debut` (un texte normalisé) : son `end if`, les `if` imbriqués comptés. */
function finDeLaBranche(bloc: string, debut: number): number {
  let profondeur = 0
  for (const m of bloc.slice(debut).matchAll(/\bend if\b|\bif\b/g)) {
    profondeur += m[0] === 'if' ? 1 : -1
    if (profondeur === 0) return debut + m.index
  }
  return bloc.length
}
const dansLaBranche = (bloc: string, condition: number, position: number) =>
  condition >= 0 && position > condition && position < finDeLaBranche(bloc, condition)

/** Les tables de public qu'un fichier crée, en instruction de premier niveau. */
function tablesCreees(ins: Morceau[][]): Set<string> {
  const tables = new Set<string>()
  for (const i of ins) {
    const tete = espaces(i.filter((m) => m.genre === 'code').map((m) => m.texte).join(' ')).toLowerCase()
    const t = /^create\s+table\s+(?:if\s+not\s+exists\s+)?(?:"?public"?\.)?"?(\w+)"?/i.exec(tete)
    if (t) tables.add(t[1])
  }
  return tables
}

/** Le relevé d'un fichier : ses fautes, ses blocs, ses cas nommés et ses vérifications du catalogue. */
export function releveDUnFichier(f: Fichier): Releve {
  const r: Releve = { fautes: [], blocs: 0, cas: { restrictive: 0, paire: 0, balayage: 0, porteDesPreparees: 0 }, verifications: 0 }
  const ins = instructions(f.texte)
  const creees = tablesCreees(ins)
  for (const i of ins) {
    const code = i.filter((m) => m.genre === 'code').map((m) => m.texte).join(' ')
    const corps = i.filter((m) => m.genre === 'corps')
    if (/^\s*do\b/i.test(code)) {
      // `do $balise$ … $balise$`, rien d'autre : ni `language`, ni un second corps.
      if (!(corps.length === 1 && i.length === 2 && i[0].genre === 'code' && /^\s*do\s*$/i.test(i[0].texte))) {
        r.fautes.push(`${f.chemin} : un bloc do de forme non reconnue (« ${espaces(recompose(i)).slice(0, 60)} ») : le relevé ne le lit pas`)
        continue
      }
      r.blocs++
      releveDUnBloc(f, corps[0].texte, creees, r)
      continue
    }
    // Hors d'un bloc : un mot de création dans le corps d'une fonction s'exécuterait à son appel, hors de l'inventaire.
    for (const c of corps) {
      for (const m of recompose(morceaux(c.texte)).matchAll(MOT)) {
        r.fautes.push(`${f.chemin} : « ${espaces(m[0]).toLowerCase()} » dans le corps d'une fonction : une forme non reconnue (son appel créerait hors de l'inventaire)`)
      }
    }
  }
  return r
}

function releveDUnBloc(f: Fichier, corpsDuBloc: string, creees: Set<string>, r: Releve): void {
  // Le bloc relu sans ses commentaires, ses littéraux consécutifs réunis (`'a' || 'b'`, `'a'` puis `'b'` à la ligne).
  const bloc = espaces(litterauxReunis(recompose(morceaux(corpsDuBloc))))
  const minuscule = bloc.toLowerCase()
  const listes = nomsDesListes(bloc).map((n) => n.toLowerCase())
  const conditionDF = minuscule.indexOf(CONDITION_DF)
  const conditionsPaire = [...minuscule.matchAll(CONDITION_PAIRE)].map((m) => ({ debut: m.index, colonne: m[1] }))
  for (const m of bloc.matchAll(MOT)) {
    const suite = bloc.slice(m.index)
    // Le rendu du catalogue, comparé : en capitales, dans un bloc qui lit la définition du catalogue.
    if (m[0] === m[0].toUpperCase() && /^CREATE /.test(m[0]) && RENDU_DU_CATALOGUE.test(bloc)) {
      r.verifications++
      continue
    }
    let genre: string | undefined
    let nom = ''
    let schema: string | undefined
    let table = ''
    for (const l of LECTURES) {
      const x = l.motif.exec(suite)
      if (x) {
        genre = l.genre
        ;[, nom, schema, table] = x
        break
      }
    }
    if (!genre && /^add\s+constraint/i.test(m[0])) {
      const avant = bloc.slice(Math.max(bloc.lastIndexOf("'", m.index - 1), bloc.lastIndexOf(';', m.index - 1)) + 1, m.index)
      const alter = ALTER.exec(avant)
      const n = /^add\s+constraint\s+"?(\w+)"?/i.exec(suite)
      if (alter && n) {
        genre = 'contrainte'
        nom = n[1]
        ;[, schema, table] = alter
      }
    }
    if (!genre) {
      r.fautes.push(`${f.chemin} : « ${espaces(m[0]).toLowerCase()} » dans un bloc do : une forme que le relevé ne lit pas (« ${suite.slice(0, 70)} »)`)
      continue
    }
    nom = nom.toLowerCase()
    table = table.toLowerCase()
    const position = m.index
    // Les cas nommés.
    if (genre === 'policy' && nom === 'deux_facteurs' && table === '%s' && minuscule.includes(BALAYAGE_DF)
      && BOUCLE_DF.test(bloc.slice(position))) {
      r.cas.balayage++
      continue
    }
    const cibles = table === '%i' ? listes : [table]
    if (table === '%s' || cibles.length === 0 || (schema !== undefined && schema.toLowerCase() !== 'public')) {
      r.fautes.push(`${f.chemin} : ${genre} ${nom} sur une table que le relevé ne sait pas nommer (« ${schema ? schema + '.' : ''}${table} ») dans un bloc do`)
      continue
    }
    for (const t of cibles) {
      if (genre === 'policy' && nom === 'deux_facteurs' && creees.has(t) && dansLaBranche(minuscule, conditionDF, position)
        && minuscule.slice(position).includes(EXPRESSION_DF)) {
        r.cas.restrictive++
        continue
      }
      if (genre === 'contrainte' && t === 'ecritures_brouillon' && /^ecritures_brouillon_\w+_hors_\w+$/.test(nom)
        && conditionsPaire.some((c) => dansLaBranche(minuscule, c.debut, position) && minuscule.slice(position, position + 400).includes(c.colonne))) {
        r.cas.paire++
        continue
      }
      if (genre === 'declencheur' && nom === '_acces_avant_les_gardes' && table === '%i' && /\d{14}_acces_avant_les_gardes\.sql$/.test(f.chemin)
        && minuscule.includes(GARDE_DES_PREPAREES)) {
        r.cas.porteDesPreparees++
        continue
      }
      const ou = creees.has(t) ? 'une table que le fichier crée'
        : TABLES_DU_SOCLE.includes(t) ? `une table du socle${genre === 'declencheur' ? ', dont le socle ne rend pas les déclencheurs' : ''}`
          : 'une table d’hier'
      r.fautes.push(`${f.chemin} : ${genre} ${nom} sur ${t} (${ou}), créé dans un bloc do : l’inventaire de l’export ne le compterait pas — le poser en clair`)
    }
  }
}

/** Le relevé de tous les fichiers. */
export function releve(fichiers: Fichier[]): Releve {
  const total: Releve = { fautes: [], blocs: 0, cas: { restrictive: 0, paire: 0, balayage: 0, porteDesPreparees: 0 }, verifications: 0 }
  for (const f of fichiers) {
    const r = releveDUnFichier(f)
    total.fautes.push(...r.fautes)
    total.blocs += r.blocs
    total.verifications += r.verifications
    for (const k of Object.keys(r.cas) as CasNomme[]) total.cas[k] += r.cas[k]
  }
  return total
}

const SCHEMA = fichiersDuSchema()
const PREPAREES = fichiersPrepares()

describe('aucun objet ne se crée dans un bloc do, que l’inventaire de l’export ne verrait pas (22/11/2026)', () => {
  it('le plancher : l’export et les préparées se lisent entiers, et chaque cas nommé compte ses créations', () => {
    // Le 27/11/2026 : trois préparées rangées dans l'export (255 à 257, OPT6, MCB6Q2-Q1, DOCF-Q1-B), puis les deux de MCB5g
    // (258, 259) ; le plancher des préparées descend à 17, celui de l'export monte à 259 — leur somme ne baisse pas, ni les
    // blocs réunis. Le même soir, quatre préparées de plus (SECU4-Q1, MCBR-Q2, NOE4R-Q1, NOE4R-Q2), puis deux rangées dans
    // l'export (260, 261 : SECU4-Q1 et MCBR-Q2) : 19 préparées, l'export à 261. Le 28/11/2026, trois rangées de plus (262 à
    // 264 : NOE4R-Q1, SECU4-Q2, MCBR2-Q2), après ASSIST-Q1 et `honoraires_restaures_avant_la_designation` : 20 préparées,
    // l'export à 264 ; puis ASSIST-Q1 rangée à son tour (265, `consommations_de_l_assistant`) : 19 préparées, l'export à 265.
    // Le 29/11/2026, NOE4R-Q2 rangée (266, `remplacement_des_journees_assurance_maladie`, collée) : 18 préparées, l'export à 266 ;
    // puis `honoraires_restaures_avant_la_designation` rangée (267, HR-Q1, par l'outil) : 17 préparées, l'export à 267.
    // puis `un_jour_de_forfait_pour_toute_la_chaine` (LM7R-Q1) et trois préparées de plus (VERS-Q1, SAUVQ1-Q1, RGPD5-Q1 et Q2) : 21 ;
    // puis LM7R-Q1 et SAUVQ1-Q1 rangées (268, 269, par l'outil) : 19 préparées, l'export à 269 ;
    // puis `message_de_l_import_apres_la_purge` (RGPD5Q1-Q1) : 20 ; puis `purges_de_minimisation` (270, collée, 29/11/2026) et
    // `version_tenue_par_la_base` (271, par l'outil, 30/11/2026) rangées : 18 préparées, l'export à 271 ; puis
    // `message_de_l_import_apres_la_purge` (272, par l'outil, 30/11/2026) : 17 préparées, l'export à 272 ; puis
    // `version_tenue_des_reperes_et_du_previsionnel` (RETVERS-Q1, préparée le 30/11/2026) : 18 ; puis
    // `continuation_des_forfaits` (LM7RR-Q1, préparée le 30/11/2026) : 19 ; puis
    // `paiements_identiques_dans_un_exercice_valide` (NOEAM-Q1, préparée le 30/11/2026, à coller) : 20 ; puis
    // `version_tenue_des_reperes_et_du_previsionnel` (273, par l'outil, 30/11/2026) rangée : 19 préparées, l'export à 273 ;
    // puis `continuation_des_forfaits` (274, par l'outil, 01/12/2026) et `paiements_identiques_dans_un_exercice_valide` (275,
    // collée le même jour) rangées : 17 préparées, l'export à 275 ; puis `orphelin_du_depot_du_client` (DEPOT-CLIENT-Q1) et
    // `transmission_d_ailleurs_introuvable` (ODA-Q1), préparées le 01/12/2026 : 19 ; puis `orphelin_du_depot_du_client` (276,
    // collée le 01/12/2026) rangée : 18 préparées, l'export à 276 ; puis `transmission_d_ailleurs_introuvable` (277, par
    // l'outil, le même jour) rangée : 17 préparées, l'export à 277 ; puis `trois_cases_de_l_acces`, `documents_et_demandes`,
    // `achats_du_client`, `notes_de_frais` et `lettres_du_client` (B1, B2, B4, B7, LM6 ; 285 à 289, par l'outil, le
    // 03/12/2026) rangées : 12 préparées, l'export à 289 ; puis `relance_des_demandes_par_email` (B3b, 290, collée le
    // 04/12/2026) rangée : 11 préparées, l'export à 290 ; puis `depart_du_client` (INAL5, 291, collée le même jour) rangée :
    // 10 préparées, l'export à 291 ; puis `adresse_de_collecte_sans_accents` (CODEMAIL) et `acces_ouverts_par_la_fonction_seule`
    // (ACCES1), préparées le même jour : 12 ; puis la première (292, par l'outil) rangée : 11 préparées, l'export à 292 ;
    // puis la seconde (293, par l'outil) rangée : 10 préparées, l'export à 293 ; puis `refus_libere_le_justificatif` (NDFREF)
    // et `case_dossier_de_l_acces` (B6a), préparées : 12 ; puis `plan_depuis_la_balance` (PC6, 294, collée le 04/12/2026)
    // rangée : 11 préparées, l'export à 294 ; puis `refus_libere_le_justificatif` (NDFREF, 295, par l'outil, le même jour)
    // rangée : l'export à 295 ; puis `case_dossier_de_l_acces` (B6a, 296, collée par le cabinet sous 20261205180000) rangée :
    // l'export à 296 ; puis 297 à 300 rangées (la 301 en production, son fichier gardé parmi les préparées jusqu'à la levée des
    // sorties) ; puis `compte_au_plan_general`, `achats_regles_par_le_releve` et `categories_couvertes_par_les_2_pourcent` (302
    // à 304, par l'outil, le 08/12/2026) rangées : 17 préparées, l'export à 303 fichiers ; puis 305 à 307 rangées ; puis
    // `registre_sans_part_personnelle` et `justificatif_au_nom_de_l_entreprise` (308, 309, par l'outil, le 09/12/2026) rangées :
    // 15 préparées, l'export à 308 fichiers (le fichier de la 301 toujours parmi les préparées) ; puis `nature_taxable_des_recettes`
    // et `remises_des_lignes` (310, 311, collées par le cabinet le 10/12/2026) rangées : 14 préparées, l'export à 310 fichiers.
    expect(PREPAREES.length).toBeGreaterThanOrEqual(10)
    expect(SCHEMA.length).toBeGreaterThanOrEqual(310)
    // Relevé le 22/11/2026, l'export et les préparées RÉUNIS (une préparée rangée dans l'export au collage ne change rien) :
    // 220 blocs ; quarante-quatre restrictives sous condition (vingt-six dans l'export, dix-huit dans onze préparées), vingt
    // contraintes de paire (MCB5g, INV2, LIA2, AFF2, EL2 : quatre chacune), la boucle de la double authentification, le bloc
    // `$preparees$` de la porte (ses dix tables) ; vingt et un rendus du catalogue comparés (dix-sept dans l'export, quatre
    // dans INV3 et DOCF-Q1-B). Un nombre qui change est un cas à relire, puis à épingler ici avec sa raison. Le 24/11/2026,
    // quarante-six restrictives : celle de `reglages_d_export` (EXP-Q4, préparée), et celle de `codes_des_clients` (EXP58-Q2,
    // préparée) sur son compteur, chacune sous sa condition, sur la table qu'elle crée. Le 27/11/2026, vingt-quatre rendus
    // comparés : les deux déclencheurs de `piece_d_une_ecriture_libre_dans_son_dossier` (SECU4-Q1, en production depuis le
    // 27/11/2026, 260), relus par sa garde de fin, et celui du déclencheur différé de MCBR-Q2 (`ouverture_suivante_a_la_validation`,
    // en production depuis le 27/11/2026, 261), sa condition sur le rôle comprise ; et quarante-sept restrictives : celle de
    // `remplacements_assurance_maladie` (NOE4R-Q2, préparée, rangée dans l'export depuis sa mise en production le 29/11/2026,
    // 266), sous sa condition, sur la table qu'elle crée.
    // Le même soir, vingt-sept rendus comparés : les deux déclencheurs de
    // `ni_piece_ni_document_ne_change_de_dossier` (SECU4-Q2, en production depuis le 28/11/2026, 263) et celui du filet
    // différé de MCBR2-Q2 (`banque_partagee_a_la_validation`, en production depuis le 28/11/2026, 264), relus par leurs
    // gardes de fin.
    // Quarante-huit restrictives ensuite : celle de `consommations_de_l_assistant` (préparée, rangée dans l'export depuis que
    // ASSIST-Q1 est en production, le 29/11/2026), sous sa condition, sur la table qu'elle crée. Quarante-neuf le 29/11/2026 :
    // celle de `sauvegardes_telechargees` (SAUVQ1-Q1, préparée, rangée dans l'export depuis sa mise en production le 29/11/2026,
    // 269), sous sa condition, sur la table qu'elle crée. Cinquante et une le 02/12/2026 : les deux de
    // `lectures_directes_et_receptions_reservees` (EDGE-Q1 et EDGE-Q2, préparée), sous leur condition, sur les deux tables
    // qu'elle crée. Vingt-huit rendus comparés le 04/12/2026 : le déclencheur `trg_generate_code_email`, que la garde de tête
    // d'`adresse_de_collecte_sans_accents` (CODEMAIL, en production depuis le même jour, 292) relit avant de remplacer sa fonction.
    // Cinquante-deux restrictives le même soir : celle de `sorties_d_immobilisations` (conception 63, préparée), sous sa
    // condition, sur la table qu'elle crée. Cinquante-trois ensuite : celle de `vehicules_au_reel` (conception 65, la préparée
    // 28), sous sa condition, sur la table qu'elle crée. Cinquante-quatre : celle de `exports_vers_un_logiciel` (EXP-Q3 (A), le
    // journal des exports, la préparée 32), sous sa condition, sur la table qu'elle crée.
    // Cinquante-cinq ensuite : celle de `deductions_du_medecin` (conception 67, MEDS2, la préparée 31), sous sa condition, sur la
    // table qu'elle crée.
    // Cinquante-six le 07/12/2026 : celle de `categories_couvertes_par_les_2_pourcent` (conception 67, MEDS3, MEDS1-Q9 (A), la
    // préparée 36), sous sa condition, sur la table qu'elle crée.
    // Cinquante-huit le 08/12/2026 : les deux de `natures_de_recette_et_seuils_propres` (TVA4-Q1 (A), TVA3-Q1 (A), la préparée
    // 39), dans un même bloc sous sa condition, une sur chacune des deux tables qu'elle crée.
    // Trente et un rendus comparés le 05/12/2026 : celui du filet différé de SORTIE8 (`sorties_a_la_validation`, la préparée 33)
    // et les deux déclencheurs des biens sortis de SORTIE9 (`biens_sortis_figes`, la préparée 34), relus par leurs gardes de fin.
    // Vingt-six contraintes de paire le 07/12/2026 (vingt-trois relevées avant : la n° 30, SORTIE3, posait déjà les trois
    // siennes envers INV2, LIA2 et AFF2) : INV2, LIA2 et AFF2 posent chacune la paire envers `sortie_id` quand la n° 30 les
    // précède en base — elle peut désormais se coller avant elles, la sortie d'un bien étant d'un BNC —, au nom et au texte
    // que la n° 30 pose quand elle vient après.
    // Trente-trois rendus comparés le 08/12/2026 : les deux déclencheurs du registre sans part (`registre_sans_part_personnelle`,
    // PARTNDR-Q1, la préparée 40), relus par sa garde de fin.
    // Trente-quatre le 17/12/2026 : le déclencheur qui garde le type d'une pièce réglée (`type_d_une_piece_reglee`,
    // PIECETYPEQ1-Q1 (A), la préparée 54, rangée dans l'export le même jour : 325, par l'outil), relu par sa garde de fin.
    // Trente-huit le 18/12/2026 : les quatre déclencheurs du verrou de la pièce réglée (`verrou_de_la_piece_reglee`, la course du
    // type, la préparée 57), relus par sa garde de fin.
    // Trente-neuf le 19/12/2026 : le filet différé des cotisations (`cotisations_a_la_validation`, VALID-COTIS-Q1, la préparée 59),
    // relu par sa garde de fin.
    // Quarante le même jour : la garde de la date et du montant d'un mouvement écrit (`mouvement_ecrit_garde_sa_date`,
    // MOUV-DATE-Q1, la préparée 61), relue par sa garde de fin.
    // Quarante et un le même jour : la garde de la suppression d'un mouvement lié (`mouvement_lie_ne_se_supprime_pas`,
    // MOUV-SUPPR-Q1, la préparée 62), relue par sa garde de fin.
    // Quarante-deux le même jour : la garde de la pièce qu'une écriture libre figée cite
    // (`piece_citee_par_une_ecriture_libre_figee`, P3-INTEG, option A1, la préparée 63), relue par sa garde de fin.
    // Cinquante-neuf restrictives le 14/12/2026 : celle du compteur des envois d'e-mails (`envois_du_jour`, MAIL-PLAFOND-Q1 (A), la
    // préparée 51), sous sa condition, sur la table qu'elle crée.
    // Soixante le même jour : celle du compteur des pages lues à la réception (`pages_du_jour`, EXTRACT-PAGES-Q1 (B), la préparée
    // 53), sous sa condition, sur la table qu'elle crée.
    // Soixante et une le 20/12/2026 : celle des parts professionnelles des biens (`parts_professionnelles_des_biens`, MIXTE-Q1 (A),
    // conception 71, la préparée 65), sous sa condition, sur la table qu'elle crée. Et quarante-cinq rendus comparés : les trois
    // déclencheurs qu'elle pose (la porte et la garde de sa table, la garde inverse sur `vehicules_au_reel`), relus par sa garde de fin.
    // Soixante-deux le même jour : celle des recettes d'avant la reprise (`recettes_d_avant_la_reprise`, SORTIE151-Q1 (A), la
    // préparée 68), sous sa condition, sur la table qu'elle crée.
    // Quarante-six rendus comparés le 22/12/2026 : le quatrième déclencheur de la préparée 65, sa seconde garde inverse sur
    // `sorties_d_immobilisations` (MIXTE3-Q2 (A)), relu par sa garde de fin.
    // Trente-deux contraintes de paire le 22/12/2026 : la préparée 69 (le solde d'ouverture d'un compte ajouté, BANQUE-NEUF-Q1 (A),
    // `compte_bancaire_ajoute_id`) pose sous condition ses trois paires envers INV2, LIA2 et AFF2, et chacune d'elles la sienne envers
    // la 69 quand celle-ci la précède en base, au même nom et au même texte. Et quarante-neuf rendus comparés : les trois déclencheurs
    // de sa garde, relus par sa garde de fin.
    // Cinquante-deux rendus comparés le 24/12/2026 : la préparée 73 (MIXTE5-Q1 (A), `acquisition_avant_les_parts_des_biens`) relit
    // le déclencheur de la garde des parts de la 65 à sa garde de tête, puis le sien et celui-là à sa garde de fin.
    // Cinquante-trois le 25/12/2026 : la préparée 75 (VALID-RAPP-Q1, `rapprochements_des_pieces_a_la_validation`) relit son
    // déclencheur à sa garde de fin. Le même jour, la 63, la 76 et la 75 rangées dans l'export (335 à 337) : `tout` lit l'export et
    // les préparées ensemble, ses comptes ne changent pas.
    // Soixante-trois restrictives le même jour : celle de la trace des imports retirés (`retraits_d_imports_de_releve`,
    // IMPORT-COMPTE-Q1 (A), la préparée 128), sous sa condition, sur la table qu'elle crée.
    const tout = releve([...SCHEMA, ...PREPAREES])
    expect(tout.cas).toEqual({ restrictive: 63, paire: 32, balayage: 1, porteDesPreparees: 10 })
    expect(tout.verifications).toBe(53)
    expect(tout.blocs).toBeGreaterThanOrEqual(220)
    // 37 blocs dans les préparées le 27/11/2026, trois préparées rangées dans l'export (255 à 257) : le plancher à 35 ; puis
    // 32, les cinq blocs de MCB5g (258 : sa garde, la paire de ses sœurs, sa garde de fin ; 259 : sa garde et sa garde de fin)
    // rangés dans l'export : le plancher à 32. Le même soir, 41 (les neuf blocs des quatre préparées de plus), puis 37 : les
    // quatre de SECU4-Q1 et MCBR-Q2 (260, 261 : chacune sa garde de tête et sa garde de fin) rangés dans l'export. Le
    // 28/11/2026, 46 (les blocs d'ASSIST-Q1 et de `honoraires_restaures_avant_la_designation`), puis 40 : les six de NOE4R-Q1,
    // SECU4-Q2 et MCBR2-Q2 (262 à 264 : chacune sa garde de tête et sa garde de fin) rangés dans l'export ; puis 37 : les trois
    // d'ASSIST-Q1 (265 : sa garde de tête, la restrictive sous condition, sa garde de fin) rangés dans l'export. Le 29/11/2026,
    // 34 : les trois de NOE4R-Q2 (266 : sa garde de tête, la restrictive sous condition, sa garde de fin) rangés dans l'export ;
    // puis 32 : les deux de `honoraires_restaures_avant_la_designation` (267 : sa garde de tête, sa garde de fin) rangés à leur tour.
    // puis 41 : les deux de `un_jour_de_forfait_pour_toute_la_chaine` et les sept des trois préparées de VERS-Q1, SAUVQ1-Q1 et RGPD5
    // (chacune sa garde de tête et sa garde de fin, et la restrictive sous condition de `sauvegardes_telechargees`) ; puis 36 :
    // les deux de `un_jour_de_forfait_pour_toute_la_chaine` (268) et les trois de `sauvegardes_telechargees` (269) rangés dans l'export ;
    // puis 38 : les deux de `message_de_l_import_apres_la_purge` (RGPD5Q1-Q1 : sa garde de tête et sa garde de fin) ; puis 34 :
    // les deux de `purges_de_minimisation` (270) et les deux de `version_tenue_par_la_base` (271) rangés dans l'export ; puis 32 :
    // les deux de `message_de_l_import_apres_la_purge` (272) rangés à leur tour ; puis 34 : les deux de
    // `version_tenue_des_reperes_et_du_previsionnel` (RETVERS-Q1 : sa garde de tête et sa garde de fin, aucune création dedans).
    // Puis 36 : les deux de `continuation_des_forfaits` (LM7RR-Q1 : sa garde de tête et sa garde de fin ; ses créations en clair).
    // Puis 38 : les deux de `paiements_identiques_dans_un_exercice_valide` (NOEAM-Q1 : sa garde de tête et sa garde de fin).
    // Puis 36 : les deux de `version_tenue_des_reperes_et_du_previsionnel` (273, 30/11/2026) rangés dans l'export.
    // Puis 34 : les deux d'`orphelin_du_depot_du_client` (DEPOT-CLIENT-Q1 : sa garde de tête et sa garde de fin).
    // Puis 32 : les deux de `continuation_des_forfaits` (274, 01/12/2026) et les deux de
    // `paiements_identiques_dans_un_exercice_valide` (275, le même jour) rangés à leur tour.
    // Puis 34 : les deux de `transmission_d_ailleurs_introuvable` (ODA-Q1 : sa garde de tête et sa garde de fin, aucune
    // création dedans).
    // Les deux préparées du 01/12/2026 réunies : 36. Puis 34 : les deux d'`orphelin_du_depot_du_client` (276, collée le
    // 01/12/2026) rangés dans l'export. Puis 32 : les deux de `transmission_d_ailleurs_introuvable` (277, par l'outil, le même
    // jour) rangés à leur tour. Puis 24 le 03/12/2026 : les huit blocs de B1, B2, B4, B7 et LM6 (285 à 289, par l'outil) rangés
    // dans l'export. Puis 23 le 04/12/2026 : la garde de tête de B3b (290, collée) rangée dans l'export. Puis 21 le même
    // jour : la garde de tête et la restrictive sous condition d'INAL5 (291, collée) rangées à leur tour. Puis 24 : CODEMAIL
    // (sa garde de tête et sa garde de fin) et ACCES1 (sa garde de tête) préparées ; puis 22 : les deux de CODEMAIL (292, par
    // l'outil) rangés dans l'export ; puis 21 : la garde de tête d'ACCES1 (293, par l'outil) rangée à son tour. Puis 24 :
    // NDFREF et B6a préparées ; puis 23 : la garde de tête de PC6 (294, collée le 04/12/2026) rangée dans l'export. La garde de
    // tête de B6a (296, collée) rangée à son tour : le plancher reste à 23, les préparées du 04 et du 05/12/2026 l'excédant.
    // Puis 21 : les blocs des quatre migrations de la sortie d'un bien (26, 30, 33, 34) rangés dans l'export avec leur
    // application, les préparées qui l'excédaient rangées avant elles (302 à 311). Le 14/12/2026, 25 après le rangement des
    // préparées 51 et 53 dans l'export (321, 322) : le plancher reste à 21. Puis 23 le même jour : la garde de tête et la garde
    // de fin de la 52 (323, par l'outil) rangées à leur tour ; le plancher reste à 21. Puis 21 le 15/12/2026 : la garde de tête
    // et la garde de fin de la 48 (324, collée par le cabinet) rangées à leur tour.
    expect(releve(PREPAREES).blocs).toBeGreaterThanOrEqual(21)
  })

  it('aucune préparée ne crée dans un bloc un objet hors des cas nommés', () => {
    expect(releve(PREPAREES).fautes).toEqual([])
  })

  it('aucune migration de l’export non plus', () => {
    expect(releve(SCHEMA).fautes).toEqual([])
  })

  describe('le relevé, éprouvé par des défauts plantés', () => {
    const TABLE = 'create table public.neuve (id uuid primary key);\nalter table public.neuve enable row level security;\n'
    const juger = (texte: string) => releveDUnFichier({ chemin: 'supabase/preparees/x.sql', texte })
    // La forme des sept préparées d'avant le 22/11/2026 : la porte sous condition, dans un bloc.
    const PORTE_SOUS_CONDITION = `do $porte$
declare
  v_table text;
begin
  if to_regprocedure('public.acces_avant_les_gardes()') is not null then
    foreach v_table in array array['neuve'] loop
      if not exists (select 1 from pg_catalog.pg_trigger t where t.tgrelid = ('public.' || v_table)::regclass and t.tgname = '_acces_avant_les_gardes') then
        execute format('create trigger _acces_avant_les_gardes before insert or update on public.%I for each row execute function public.acces_avant_les_gardes()', v_table);
      end if;
    end loop;
  end if;
end
$porte$;`
    const RESTRICTIVE = (condition = CONDITION_DF) => `do $deux_facteurs$
begin
  ${condition}
    execute 'create policy deux_facteurs on public.neuve as restrictive for all to authenticated '
      || 'using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))';
  end if;
end
$deux_facteurs$;`
    const PAIRE = (table = 'ecritures_brouillon') => `do $autres_sources$
begin
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass
               and a.attname = 'stock_de_cloture_id' and not a.attisdropped) then
    execute 'alter table public.${table} add constraint ecritures_brouillon_neuve_hors_des_stocks '
      || 'check (neuve_id is null or stock_de_cloture_id is null)';
  end if;
end
$autres_sources$;`

    it('la porte sous condition dans un bloc, sur la table que le fichier crée : la faute du 22/11/2026', () => {
      expect(juger(TABLE + PORTE_SOUS_CONDITION).fautes).toEqual([
        'supabase/preparees/x.sql : declencheur _acces_avant_les_gardes sur neuve (une table que le fichier crée), créé dans un bloc do : l’inventaire de l’export ne le compterait pas — le poser en clair',
      ])
      // Posée en clair : aucune faute.
      expect(juger(TABLE + 'create trigger _acces_avant_les_gardes before insert or update on public.neuve for each row execute function public.acces_avant_les_gardes();').fautes).toEqual([])
    })

    it('sur une table d’hier ou du socle, la même faute : un déclencheur que le socle ne rend pas', () => {
      expect(juger(PORTE_SOUS_CONDITION.replace("'neuve'", "'memberships'")).fautes).toEqual([
        'supabase/preparees/x.sql : declencheur _acces_avant_les_gardes sur memberships (une table d’hier), créé dans un bloc do : l’inventaire de l’export ne le compterait pas — le poser en clair',
      ])
      expect(juger(PORTE_SOUS_CONDITION.replace("'neuve'", "'ecritures_brouillon'")).fautes[0]).toMatch(/une table du socle, dont le socle ne rend pas les déclencheurs/)
    })

    it('une instruction du bloc, sans execute, une policy, un index ou une contrainte : vus de même', () => {
      expect(juger(TABLE + 'do $$ begin create index neuve_x on public.neuve (id); end $$;').fautes).toHaveLength(1)
      expect(juger(TABLE + "do $$ begin execute 'create unique index if not exists neuve_x on public.neuve (id)'; end $$;").fautes).toHaveLength(1)
      expect(juger(TABLE + "do $$ begin execute 'create policy neuve_lecture on public.neuve for select to authenticated using (true)'; end $$;").fautes).toHaveLength(1)
      expect(juger(TABLE + "do $$ begin execute 'alter table public.neuve add constraint neuve_c check (true)'; end $$;").fautes).toHaveLength(1)
      expect(juger(TABLE + "do $$ begin execute 'create constraint trigger neuve_t after insert on public.neuve deferrable initially deferred for each row execute function f()'; end $$;").fautes).toHaveLength(1)
    })

    it('ce que le relevé ne sait pas lire est une faute : une table qu’il ne nomme pas, une forme de bloc, un mot sans sa lecture', () => {
      expect(juger(TABLE + "do $$ declare t regclass; begin execute format('create index neuve_x on %s (id)', t); end $$;").fautes[0]).toMatch(/ne sait pas nommer/)
      expect(juger(TABLE + "do $$ declare t text; begin execute format('create index neuve_x on public.%I (id)', t); end $$;").fautes[0]).toMatch(/ne sait pas nommer/)
      expect(juger(TABLE + 'do language plpgsql $$ begin null; end $$;').fautes[0]).toMatch(/bloc do de forme non reconnue/)
      expect(juger("do $$ begin execute 'create table public.cachee (id int)'; end $$;").fautes[0]).toMatch(/une forme que le relevé ne lit pas/)
      expect(juger(TABLE + "do $$ begin execute 'alter table public.neuve add column x int'; end $$;").fautes[0]).toMatch(/une forme que le relevé ne lit pas/)
      expect(juger(TABLE + "do $$ begin execute 'add constraint neuve_c check (true)'; end $$;").fautes[0]).toMatch(/une forme que le relevé ne lit pas/)
      expect(juger("create function public.f() returns void language plpgsql as $f$ begin execute 'create index x on public.neuve (id)'; end $f$;").fautes[0])
        .toMatch(/dans le corps d'une fonction/)
    })

    it('la restrictive sous sa condition, sur la table que le fichier crée : un cas nommé ; sans la condition, ou sur une autre table, une faute', () => {
      expect(juger(TABLE + RESTRICTIVE())).toMatchObject({ fautes: [], cas: { restrictive: 1 } })
      expect(juger(TABLE + RESTRICTIVE('if true then')).fautes).toHaveLength(1)
      expect(juger(RESTRICTIVE()).fautes[0]).toMatch(/sur neuve \(une table d’hier\)/)
      // Une autre expression que l'exacte : une faute.
      expect(juger(TABLE + RESTRICTIVE().replace('as restrictive', 'as permissive')).fautes).toHaveLength(1)
    })

    it('la contrainte de paire sur le brouillon, sous la condition de la colonne sœur : un cas nommé ; sur une autre table, une faute', () => {
      expect(juger(PAIRE())).toMatchObject({ fautes: [], cas: { paire: 1 } })
      expect(juger(PAIRE('lignes_bancaires')).fautes).toHaveLength(1)
      expect(juger(PAIRE().replace("a.attname = 'stock_de_cloture_id'", "a.attname = 'autre_id'")).fautes).toHaveLength(1)
    })

    it('le rendu du catalogue comparé dans une garde n’est pas une création ; en capitales sans la lecture du catalogue, une faute', () => {
      const comparaison = (lecture: string) => `do $fin$ begin
  if not exists (select 1 from pg_trigger t where t.tgname = 'neuve_garde'
                   and ${lecture} = 'CREATE TRIGGER neuve_garde BEFORE INSERT ON public.neuve FOR EACH ROW EXECUTE FUNCTION f()') then
    raise exception 'non';
  end if;
end $fin$;`
      expect(juger(comparaison('pg_get_triggerdef(t.oid)'))).toMatchObject({ fautes: [], verifications: 1 })
      expect(juger(comparaison('t.tgname')).fautes).toHaveLength(1)
    })

    it('les commentaires ne comptent pas, ni hors du bloc ni dedans', () => {
      expect(juger(TABLE + PORTE_SOUS_CONDITION.replace(/^/gm, '-- ')).fautes).toEqual([])
      expect(juger(TABLE + "do $$ begin\n  -- execute 'create index neuve_x on public.neuve (id)';\n  null;\nend $$;").fautes).toEqual([])
      expect(juger(TABLE + "do $$ begin /* create index neuve_x on public.neuve (id) */ null; end $$;").fautes).toEqual([])
    })
  })
})

// ─── L'INVENTAIRE COMPTE LES DEUX CAS DE LA RESTRICTIVE COMME LA BASE LES JOUERA (DF-INV-Q1, 23/11/2026) ───────────
//
// Le cabinet a tranché (A) le 23/11/2026 : corriger le contrôle avant de coller `deux_facteurs_exiges`. supabase/essais/inventaire.py
// lit désormais trois formes de bloc, et elles seules (son en-tête) : le balayage de la migration (la restrictive sur chaque table
// que l'export a créée à ce point du rejeu), la pose sous condition (effective seulement si `deux_facteurs_satisfaits()` est déjà
// là), et le retrait de son retour. Ce bloc lance l'inventaire LUI-MÊME (python3, son fichier importé, sans bytecode écrit) :
//   1. chaque fichier de l'export et des préparées : ce qu'il reconnaît égale, fichier par fichier, ce que le relevé ci-dessus range
//      sous « balayage » et « restrictive » — une pose que le relevé admet et que l'inventaire ne lirait pas le fait échouer ;
//   2. l'export d'aujourd'hui : l'inventaire avec ces règles égale celui où aucun bloc ne se lit (rien n'est encore en base) ;
//   3. la migration rejouée la dernière, une table neuve avant ou après elle, son retour : ce que la base aurait ;
//   4. des défauts plantés — la boucle, l'expression, la condition ou la branche changées — ne se lisent plus (ignorés, comme
//      tout autre bloc), et une pose sur une table que rien n'a créée arrête le rejeu.
// La preuve contre une base (réplique égale à la production, les trois ordres de collage) : HISTORIQUE.md, « DF-INV-Q1 ».

const RACINE_DU_DEPOT = new URL('../../', import.meta.url).pathname
const INVENTAIRE_PY = RACINE_DU_DEPOT + 'supabase/essais/inventaire.py'
/** Le lanceur : l'inventaire importé de son fichier ; chaque travail rend l'inventaire (neutre : aucun bloc lu), ou les formes
 *  reconnues fichier par fichier, ou l'arrêt du rejeu. */
const LANCEUR = String.raw`
import importlib.util, json, sys
sys.dont_write_bytecode = True
from pathlib import Path
spec = importlib.util.spec_from_file_location('inventaire_essaye', sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
forme = m.forme_deux_facteurs
res = {}
for nom, t in json.loads(sys.stdin.read()).items():
    fichiers = [Path(p) for p in t['fichiers']]
    try:
        if t['quoi'] == 'formes':
            res[nom] = {str(f): m.formes_deux_facteurs([f]) for f in fichiers}
        else:
            m.forme_deux_facteurs = (lambda brute: None) if t['quoi'] == 'neutre' else forme
            res[nom] = sorted(m.inventaire(fichiers))
    except SystemExit as e:
        res[nom] = {'arret': str(e)}
print(json.dumps(res))
`
type Formes = { balayage: number; sous_condition: number; retrait: number }
type Travail = { quoi: 'inventaire' | 'neutre' | 'formes'; fichiers: string[] }

function lancer(travaux: Record<string, Travail>): Record<string, unknown> {
  const sortie = execFileSync('python3', ['-I', '-B', '-c', LANCEUR, INVENTAIRE_PY],
    { input: JSON.stringify(travaux), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  return JSON.parse(sortie) as Record<string, unknown>
}

describe('l’inventaire de l’export compte la restrictive deux_facteurs comme la base la posera (DF-INV-Q1, 23/11/2026)', () => {
  const abs = (chemin: string) => RACINE_DU_DEPOT + chemin
  const MIGRATIONS = SCHEMA.filter((f) => !f.chemin.includes('/socle/')).map((f) => abs(f.chemin))
  const SOCLE = SCHEMA.filter((f) => f.chemin.includes('/socle/')).map((f) => abs(f.chemin))
  const RETOURS = readdirSync(abs('supabase/preparees/retour')).filter((n) => n.endsWith('.sql')).sort()
    .map((n) => ({ chemin: `supabase/preparees/retour/${n}`, texte: readFileSync(abs(`supabase/preparees/retour/${n}`), 'utf8') }))
  const DF = PREPAREES.find((f) => /\d{14}_deux_facteurs_exiges\.sql$/.test(f.chemin))
  const RETOUR_DF = RETOURS.find((f) => /\d{14}_retour_deux_facteurs_exiges\.sql$/.test(f.chemin))
  const expression = "as restrictive for all to authenticated '\n      || 'using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))'"
  const POSE = (table: string, condition = "if to_regprocedure('public.deux_facteurs_satisfaits()') is not null then", branche = '') =>
    `do $deux_facteurs$
begin
  ${condition}
    execute 'create policy deux_facteurs on public.${table} ${expression};${branche}
  end if;
end
$deux_facteurs$;
`
  const NEUVE = (pose: string) => `create table public.neuve (
  id uuid primary key default gen_random_uuid()
);
alter table public.neuve enable row level security;
${pose}`
  /** Le texte de la migration, sa boucle `$policies$` seule transformée (le reste, gardes comprises, intact). */
  const bouclePlantee = (texte: string, de: string, en: string) => {
    const debut = texte.indexOf('do $policies$')
    const fin = texte.indexOf('$policies$;', debut + 13)
    const boucle = texte.slice(debut, fin)
    expect(boucle).toContain(de)
    return texte.slice(0, debut) + boucle.replace(de, en) + texte.slice(fin)
  }
  let dossier = ''
  let r: Record<string, unknown> = {}
  const inventaire = (nom: string) => r[nom] as string[]
  const deuxFacteurs = (inv: string[]) => inv.filter((x) => x.startsWith('policy|') && x.endsWith('.deux_facteurs')).sort()

  beforeAll(() => {
    if (!DF || !RETOUR_DF) throw new Error('deux_facteurs_exiges ou son retour introuvable')
    dossier = mkdtempSync(join(tmpdir(), 'inventaire-deux-facteurs-'))
    const planter = (nom: string, texte: string) => {
      const chemin = join(dossier, nom)
      writeFileSync(chemin, texte)
      return chemin
    }
    const df = planter('20261124100000_deux_facteurs_exiges.sql', DF.texte)
    const retour = planter('20261124100100_retour_deux_facteurs_exiges.sql', RETOUR_DF.texte)
    const neuve = planter('20261124100200_neuve.sql', NEUVE(POSE('neuve')))
    const sans = (...apres: string[]) => [...MIGRATIONS, ...apres, ...SOCLE]
    r = lancer({
      formes: { quoi: 'formes', fichiers: [...SCHEMA, ...PREPAREES, ...RETOURS].map((f) => abs(f.chemin)) },
      aujourdhui: { quoi: 'inventaire', fichiers: sans() },
      aujourdhuiNeutre: { quoi: 'neutre', fichiers: sans() },
      df: { quoi: 'inventaire', fichiers: sans(df) },
      dfPuisNeuve: { quoi: 'inventaire', fichiers: sans(df, neuve) },
      neuvePuisDf: { quoi: 'inventaire', fichiers: sans(neuve, df) },
      neuveSeule: { quoi: 'inventaire', fichiers: sans(neuve) },
      dfRetourNeuve: { quoi: 'inventaire', fichiers: sans(df, retour, neuve) },
      boucleSansP: { quoi: 'inventaire', fichiers: sans(planter('20261124100000_df_relkind.sql',
        bouclePlantee(DF.texte, "c.relkind in ('r', 'p')", "c.relkind in ('r')"))) },
      bouclePermissive: { quoi: 'inventaire', fichiers: sans(planter('20261124100000_df_permissive.sql',
        bouclePlantee(DF.texte, 'as restrictive', 'as permissive'))) },
      conditionChangee: { quoi: 'inventaire', fichiers: sans(df, planter('20261124100200_neuve_condition.sql', NEUVE(POSE('neuve', 'if true then')))) },
      brancheImpure: { quoi: 'inventaire', fichiers: sans(df, planter('20261124100200_neuve_branche.sql',
        NEUVE(POSE('neuve', undefined, "\n    execute 'create index neuve_id on public.neuve (id)';")))) },
      fantome: { quoi: 'inventaire', fichiers: sans(df, planter('20261124100200_fantome.sql', POSE('fantome'))) },
    })
  }, 120_000)

  afterAll(() => {
    if (dossier) rmSync(dossier, { recursive: true, force: true })
  })

  it('fichier par fichier, l’inventaire reconnaît ce que le relevé range sous « balayage » et « restrictive » ; le retrait, dans le seul retour de la migration', () => {
    const formes = r.formes as Record<string, Formes>
    const ecarts: string[] = []
    for (const f of [...SCHEMA, ...PREPAREES]) {
      const releveDuFichier = releveDUnFichier(f).cas
      const lu = formes[abs(f.chemin)]
      if (lu.balayage !== releveDuFichier.balayage || lu.sous_condition !== releveDuFichier.restrictive || lu.retrait !== 0) {
        ecarts.push(`${f.chemin} : l’inventaire lit ${JSON.stringify(lu)}, le relevé ${JSON.stringify(releveDuFichier)}`)
      }
    }
    expect(ecarts).toEqual([])
    const total = (fichiers: { chemin: string }[]) => fichiers.reduce((t, f) => {
      const lu = formes[abs(f.chemin)]
      return { balayage: t.balayage + lu.balayage, sous_condition: t.sous_condition + lu.sous_condition, retrait: t.retrait + lu.retrait }
    }, { balayage: 0, sous_condition: 0, retrait: 0 })
    // Les nombres du relevé épinglé plus haut : un balayage, quarante-six tables sous condition (vingt-sept dans l'export,
    // dix-sept dans les préparées depuis qu'EL2 est rangée, le 23/11/2026, et deux de plus le 24/11/2026 : `reglages_d_export`, puis
    // le compteur des codes des fiches, `codes_des_clients` ; le 27/11/2026, quarante-sept : la trace des remplacements, NOE4R-Q2 ;
    // puis quarante-huit : le journal de consommation de l'assistant, ASSIST-Q1 ; le 29/11/2026, quarante-neuf : la trace des
    // sauvegardes téléchargées, SAUVQ1-Q1 ; le 02/12/2026, cinquante et une : les deux journaux d'EDGE-Q1 et d'EDGE-Q2 ; le 04/12/2026, cinquante-deux : les
    // sorties d'immobilisations, conception 63 ; cinquante-trois : les véhicules aux frais réels, conception 65, la préparée 28 ;
    // cinquante-quatre : le journal des exports vers un logiciel, EXP-Q3 (A), la préparée 32 ; cinquante-cinq : les données des
    // déductions du médecin, conception 67, la préparée 31 ; le 07/12/2026, cinquante-six : les catégories couvertes par les 2 %,
    // conception 67, MEDS3, la préparée 36 ; le 08/12/2026, cinquante-huit : la case « profession à seuils propres » et les natures
    // de recette, TVA4-Q1 (A), TVA3-Q1 (A), la préparée 39 ; le 14/12/2026, cinquante-neuf : le compteur des envois d'e-mails,
    // MAIL-PLAFOND-Q1 (A), la préparée 51 ; soixante : le compteur des pages lues à la réception, EXTRACT-PAGES-Q1 (B), la préparée 53 ;
    // le 20/12/2026, soixante et une : les parts professionnelles des biens, MIXTE-Q1 (A), conception 71, la préparée 65).
    // Soixante-deux le même jour : les recettes d'avant la reprise, SORTIE151-Q1 (A), la préparée 68. Soixante-trois le
    // 25/12/2026 : la trace des imports retirés, IMPORT-COMPTE-Q1 (A), la préparée 128.
    expect(total([...SCHEMA, ...PREPAREES])).toEqual({ balayage: 1, sous_condition: 63, retrait: 0 })
    expect(RETOURS.filter((f) => formes[abs(f.chemin)].retrait > 0).map((f) => f.chemin)).toEqual([RETOUR_DF?.chemin])
    expect(total(RETOURS)).toEqual({ balayage: 0, sous_condition: 0, retrait: 1 })
  })

  it('l’export d’aujourd’hui : aucune restrictive, et le même inventaire que si aucun bloc ne se lisait', () => {
    expect(deuxFacteurs(inventaire('aujourdhui'))).toEqual([])
    expect(inventaire('aujourdhui')).toEqual(inventaire('aujourdhuiNeutre'))
    // Le plancher : l'inventaire de l'export entier, pas un fragment (3 468 objets le 23/11/2026).
    expect(inventaire('aujourdhui').length).toBeGreaterThanOrEqual(3400)
  })

  it('la migration rejouée la dernière : la restrictive sur chaque table que l’export a créée, ses deux tables comprises, et sur storage.objects ; les douze du socle l’attendent de leur rendu', () => {
    const inv = inventaire('df')
    const tables = inv.filter((x) => x.startsWith('rls|')).map((x) => x.slice(4))
    const attendues = tables.filter((t) => !TABLES_DU_SOCLE.includes(t)).map((t) => `policy|${t}.deux_facteurs`)
    expect(deuxFacteurs(inv)).toEqual([...attendues, 'policy|objects.deux_facteurs'].sort())
    expect(attendues).toEqual(expect.arrayContaining(['policy|exigences_deux_facteurs.deux_facteurs', 'policy|retraits_deux_facteurs.deux_facteurs']))
    // Toutes les tables de l'export d'aujourd'hui moins les douze du socle, plus les deux de la migration : 108 le 23/11/2026.
    expect(attendues.length).toBe(inventaire('aujourdhui').filter((x) => x.startsWith('rls|')).length - TABLES_DU_SOCLE.length + 2)
    expect(attendues.length).toBeGreaterThanOrEqual(108)
  })

  it('une table neuve : posée par sa migration si la fonction est déjà là, par la boucle si elle vient avant ; sans la migration, ni l’une ni l’autre', () => {
    expect(inventaire('dfPuisNeuve')).toContain('policy|neuve.deux_facteurs')
    expect(inventaire('neuvePuisDf')).toContain('policy|neuve.deux_facteurs')
    // Les deux ordres de collage laissent le même inventaire, comme la base (HISTORIQUE.md, « DF-INV-Q1 »).
    expect(inventaire('neuvePuisDf')).toEqual(inventaire('dfPuisNeuve'))
    expect(inventaire('neuveSeule')).toContain('rls|neuve')
    expect(deuxFacteurs(inventaire('neuveSeule'))).toEqual([])
  })

  it('le retour retire toutes les restrictives et la fonction : une pose sous condition jouée après lui ne crée rien', () => {
    const inv = inventaire('dfRetourNeuve')
    expect(deuxFacteurs(inv)).toEqual([])
    expect(inv).not.toContain('fonction|deux_facteurs_satisfaits/0')
    expect(inv).toContain('rls|neuve')
    expect(inv).toEqual(inventaire('neuveSeule'))
  })

  it('les défauts plantés : une boucle, une expression, une condition ou une branche changées ne se lisent plus ; une table que rien n’a créée arrête le rejeu', () => {
    // La boucle qui ne balaierait plus que les tables ordinaires, ou poserait une permissive : ignorée — seule la restrictive de
    // storage.objects, posée en clair, reste.
    expect(deuxFacteurs(inventaire('boucleSansP'))).toEqual(['policy|objects.deux_facteurs'])
    expect(deuxFacteurs(inventaire('bouclePermissive'))).toEqual(['policy|objects.deux_facteurs'])
    // La pose sous une autre condition, ou d'une branche qui fait autre chose : ignorée, la table neuve sans restrictive.
    expect(inventaire('conditionChangee')).toContain('rls|neuve')
    expect(inventaire('conditionChangee')).not.toContain('policy|neuve.deux_facteurs')
    expect(inventaire('brancheImpure')).not.toContain('policy|neuve.deux_facteurs')
    expect(deuxFacteurs(inventaire('conditionChangee'))).toEqual(deuxFacteurs(inventaire('df')))
    expect(r.fantome).toEqual({ arret: expect.stringMatching(/la restrictive deux_facteurs posée sur fantome, qu'aucune instruction n'a créée/) })
  })

  it('socle.sql rend une restrictive `as restrictive`, après la table et avant `for` : la base rebâtie du socle ne la pose pas permissive', () => {
    // Le texte de la requête, ses commentaires retirés : la clause entre le nom de la table et `for`, une fois. Le rendu lui-même se
    // prouve sur une réplique (le socle rendu du catalogue porte `as restrictive` sur les douze tables, HISTORIQUE.md, « DF-INV-Q1 »).
    const socle = readFileSync(abs('supabase/essais/socle.sql'), 'utf8').replace(/--[^\n]*/g, '')
    const rendu = espaces(socle.slice(socle.search(/select 'create policy "'/i), socle.indexOf('from pg_policies p join manquantes m')))
    expect(rendu).toBe(`select 'create policy "' || p.policyname || '" on public.' || p.tablename || case when p.permissive = 'RESTRICTIVE' then ' as restrictive' else '' end || E'\\n for ' || lower(p.cmd) || ' to ' || array_to_string(p.roles, ', ') || coalesce(E'\\n using (' || p.qual || ')', '') || coalesce(E'\\n with check (' || p.with_check || ')', '') || ';'`)
  })
})
