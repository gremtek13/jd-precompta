// LES DÉPENDANCES ENTRE MIGRATIONS PRÉPARÉES, ET LES GARDES DE TÊTE DE LEURS RETOURS (06/12/2026).
//
// Le corps d'une fonction — PL/pgSQL, ou SQL entre dollars — ne laisse aucune dépendance au catalogue (`pg_depend`) : le retour
// d'une préparée A qui retire une table, une colonne ou une fonction que lit une préparée B appliquée après elle passe sans un
// mot, et laisse les fonctions de B lever à leur premier appel (42P01, 42703, 42883) — sous INV3, qui remplace
// `valider_exercice`, toute validation. Ce que B pose sur une table de A (une colonne, un déclencheur, un index, une policy)
// part avec elle, en silence aussi. Ce module relève, du texte seul, ce que chaque préparée crée et ce que les définitions
// persistantes des autres en citent, puis lit la garde de tête de chaque retour : elle doit se refuser tant qu'une préparée
// qui dépend de la sienne est en base (retoursDesPreparees.test.ts).
//
// Une préparée B qui REMPLACE une fonction qu'une préparée A pose, et part du corps que A pose (sa garde de tête en exige
// l'empreinte : la 205 sur les trois corps de la 141, 28/12/2026), dépend d'elle sans rien citer de ce qu'elle crée : appliquée sans
// A, elle se refuse ; le retour de A, appliqué sous B, rendrait à la production un corps que B a repris. Le relevé la lit aussi —
// le corps que A pose, à son empreinte, nommé par la garde de tête de B —, et la garde du retour de A la tient quand elle exige,
// pour chacune de ces fonctions, le corps que A a posé (`empreintes`) : sous B, le corps est un autre, et elle se refuse.
//
// Ce qui ne se lit pas : un bloc `do` ne laisse en base que ce qu'il crée, et creationsDansLesBlocs.test.ts n'y admet que
// quatre cas nommés (la restrictive de la double authentification, la contrainte d'une paire de sources du brouillon, que les
// deux retours de la paire nomment, le balayage de C7, la porte des préparées) ; un commentaire ne cite rien ; un littéral ne
// cite qu'un nom qualifié (`'public.provisions'`, comme `to_regclass` le lit), jamais un nom nu, que les messages emploient.

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { instructions, type Morceau, morceaux } from './blocsSql'

export interface PrepareeDuTableau {
  no: string; nom: string; fichier: string; retour: string; apres: string[]; statut: string
  /** Les migrations de l'export qu'elle suppose, dont le retour est resté sous supabase/preparees/retour/ (01/01/2027). */
  suppose_en_production?: { migration: string; retour: string }[]
}
export interface TableauDuBanc { preparees: PrepareeDuTableau[]; ordre_de_la_chaine: string[] }

/** Le tableau des préparées que rejoue le banc (outils/preparees/tableau.json), sa seule source. */
export function lireLeTableau(): TableauDuBanc {
  return JSON.parse(readFileSync(new URL('../../outils/preparees/tableau.json', import.meta.url), 'utf8')) as TableauDuBanc
}

/** Le texte d'un fichier de supabase/preparees (`retour/…` pour un retour). */
export const textePrepare = (chemin: string): string =>
  readFileSync(new URL(`../../supabase/preparees/${chemin}`, import.meta.url), 'utf8')

/** Une préparée telle que le relevé la lit : son numéro au tableau, ses deux textes, les préparées qu'elle suppose. */
export interface PrepareeLue { no: string; texte: string; retour: string; apres: string[] }

export function prepareesDuTableau(tableau: TableauDuBanc = lireLeTableau()): PrepareeLue[] {
  return tableau.preparees.map((p) => ({ no: p.no, texte: textePrepare(p.fichier), retour: textePrepare(`retour/${p.retour}`), apres: p.apres }))
}

/** Une forme que le relevé ne sait pas lire : une faute, jamais un silence. */
export class FormeIllisible extends Error {}

// ── Le texte d'une instruction ────────────────────────────────────────────────────────────────────────────────────────────

/** Une instruction en texte : son code, chaque littéral entre apostrophes, chaque corps remplacé par `$corps$`. */
function enTexte(ins: Morceau[]): string {
  return ins.map((m) => (m.genre === 'code' ? m.texte : m.genre === 'litteral' ? `'${m.texte}'` : ' $corps$ ')).join('').replace(/\s+/g, ' ').trim()
}

/** Le code et les littéraux d'un corps, ceux de ses corps imbriqués (un `execute $q$ … $q$`) compris, sans ses commentaires. */
function lectureDuCorps(corps: string): { code: string; litteraux: string[] } {
  const code: string[] = []
  const litteraux: string[] = []
  for (const m of morceaux(corps)) {
    if (m.genre === 'code') code.push(m.texte)
    else if (m.genre === 'litteral') litteraux.push(m.texte)
    else {
      const l = lectureDuCorps(m.texte)
      code.push(l.code)
      litteraux.push(...l.litteraux)
    }
  }
  return { code: code.join(' '), litteraux }
}

/** Le texte découpé à `sep` hors des parenthèses et des apostrophes (une liste d'arguments, une disjonction). */
function auNiveauZero(texte: string, sep: RegExp): string[] {
  const parts: string[] = []
  let profondeur = 0
  let cite = false
  let debut = 0
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i]
    if (c === "'") cite = !cite
    else if (cite) continue
    else if (c === '(') profondeur++
    else if (c === ')') profondeur--
    else if (profondeur === 0) {
      sep.lastIndex = i
      const m = sep.exec(texte)
      if (m && m.index === i) {
        parts.push(texte.slice(debut, i))
        debut = i + m[0].length
        i = debut - 1
      }
    }
  }
  parts.push(texte.slice(debut))
  return parts.map((p) => p.trim())
}

/** La parenthèse fermante qui répond à celle ouverte en `ouvrante`, les apostrophes sautées. */
function fermante(texte: string, ouvrante: number): number {
  let profondeur = 0
  let cite = false
  for (let i = ouvrante; i < texte.length; i++) {
    const c = texte[i]
    if (c === "'") cite = !cite
    else if (cite) continue
    else if (c === '(') profondeur++
    else if (c === ')' && --profondeur === 0) return i
  }
  throw new FormeIllisible(`parenthèse jamais refermée : ${texte.slice(ouvrante, ouvrante + 80)}`)
}

// ── La signature d'une fonction ───────────────────────────────────────────────────────────────────────────────────────────

const TYPES_EN_PLUSIEURS_MOTS: [RegExp, string][] = [
  [/^timestamp(?: ?\(\d+\))? with time zone$/, 'timestamp with time zone'],
  [/^timestamp(?: ?\(\d+\))? without time zone$/, 'timestamp without time zone'],
  [/^time(?: ?\(\d+\))? with time zone$/, 'time with time zone'],
  [/^time(?: ?\(\d+\))? without time zone$/, 'time without time zone'],
  [/^double precision$/, 'double precision'],
  [/^character varying(?: ?\(\d+\))?$/, 'character varying'],
  [/^bit varying(?: ?\(\d+\))?$/, 'bit varying'],
]
const ALIAS_DES_TYPES: Record<string, string> = {
  int: 'integer', int4: 'integer', int8: 'bigint', int2: 'smallint', bool: 'boolean', float8: 'double precision', float4: 'real',
  decimal: 'numeric', varchar: 'character varying', char: 'character', bpchar: 'character', timestamptz: 'timestamp with time zone',
  timestamp: 'timestamp without time zone', timetz: 'time with time zone', time: 'time without time zone',
}

/** Un type d'argument sous son nom canonique (`int4` → `integer`, `timestamptz` → `timestamp with time zone`), nul s'il ne se lit pas. */
export function typeCanonique(type: string): string | null {
  let t = type.toLowerCase().replace(/\s+/g, ' ').replace(/ ?\( ?/g, '(').replace(/ ?, ?/g, ',').replace(/ ?\)/g, ')').trim()
  let tableau = ''
  const crochets = /^(.*?)((?: ?\[\d*\])+)$/.exec(t)
  if (crochets) {
    t = crochets[1].trim()
    tableau = '[]'.repeat((crochets[2].match(/\[/g) ?? []).length)
  }
  for (const [motif, nom] of TYPES_EN_PLUSIEURS_MOTS) if (motif.test(t)) return nom + tableau
  const simple = /^((?:[a-z_]\w*\.)?[a-z_]\w*)(?:\(\d+(?:,\d+)?\))?$/.exec(t)
  if (!simple) return null
  const nom = simple[1].replace(/^(?:public|pg_catalog)\./, '')
  return (ALIAS_DES_TYPES[nom] ?? nom) + tableau
}

/** Les types d'entrée d'une liste d'arguments (`p_id uuid, p_n integer default 0, out x text` → `uuid,integer`). */
export function typesDEntree(liste: string): string {
  const types: string[] = []
  for (const brut of auNiveauZero(liste, /,/y)) {
    if (!brut) continue
    const arg = brut.replace(/\s*(?:\bdefault\b|=)[\s\S]*$/i, '').trim()
    const mots = arg.split(/\s+/)
    const mode = /^(in|out|inout|variadic)$/i.test(mots[0]) ? mots.shift()!.toLowerCase() : 'in'
    if (mode === 'out') continue
    // Le type seul (`uuid`, `timestamp with time zone`), sinon un nom puis le type.
    const type = typeCanonique(mots.join(' ')) ?? (mots.length > 1 ? typeCanonique(mots.slice(1).join(' ')) : null)
    if (type === null) throw new FormeIllisible(`argument illisible : « ${brut} »`)
    types.push(type)
  }
  return types.join(',')
}

/** L'identité d'une fonction écrite comme `to_regprocedure` la lit (`public.f(uuid, integer)`), sous sa forme canonique. */
export function identiteCanonique(ecrite: string): string {
  const m = /^\s*(?:(\w+)\.)?(\w+)\s*\(([\s\S]*)\)\s*$/.exec(ecrite)
  if (!m) throw new FormeIllisible(`identité de fonction illisible : « ${ecrite} »`)
  return `${(m[1] ?? 'public').toLowerCase()}.${m[2].toLowerCase()}(${typesDEntree(m[3])})`
}

// ── Ce qu'une préparée crée ───────────────────────────────────────────────────────────────────────────────────────────────

export interface ObjetsCrees {
  tables: string[]
  colonnes: { table: string; colonne: string }[]
  /** Chaque fonction créée (`create function`, jamais `create or replace`, qui remplace) : son nom, son identité canonique. */
  fonctions: { nom: string; identite: string }[]
  /** Chaque fonction REMPLACÉE (`create or replace`), sous la même forme. Elles ne sont pas à la préparée, et rien ne s'y cite ;
   *  mais une préparée qui ne crée rien et ne fait que remplacer (la 50, SORTIE-MSG, le corps du filet de la 33) n'est jamais en
   *  base sans elles : leur présence est le seul marqueur qu'un retour puisse tester (`dependances`, 14/12/2026). */
  remplacees: { nom: string; identite: string }[]
}

const CREATION_DE_TABLE = /^create\s+table\s+(?:if\s+not\s+exists\s+)?public\.(\w+)/i
const CREATION_DE_FONCTION = /^create\s+function\s+public\.(\w+)\s*\(/i
const REMPLACEMENT_DE_FONCTION = /^create\s+or\s+replace\s+function\s+public\.(\w+)\s*\(/i
const DEFINITION_DE_FONCTION = /^create\s+(?:or\s+replace\s+)?function\s+public\.(\w+)\s*\(/i
const MODIFICATION_DE_TABLE = /^alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?public\.(\w+)\s([\s\S]*)$/i

/** Ce que crée un texte de migration, hors des blocs `do` (voir l'en-tête). */
export function objetsCrees(sql: string): ObjetsCrees {
  const objets: ObjetsCrees = { tables: [], colonnes: [], fonctions: [], remplacees: [] }
  for (const ins of instructions(sql)) {
    const texte = enTexte(ins)
    let m: RegExpExecArray | null
    if ((m = CREATION_DE_TABLE.exec(texte))) objets.tables.push(m[1].toLowerCase())
    else if ((m = CREATION_DE_FONCTION.exec(texte))) {
      const ouvrante = m[0].length - 1
      objets.fonctions.push({ nom: m[1].toLowerCase(), identite: `public.${m[1].toLowerCase()}(${typesDEntree(texte.slice(ouvrante + 1, fermante(texte, ouvrante)))})` })
    } else if ((m = REMPLACEMENT_DE_FONCTION.exec(texte))) {
      const ouvrante = m[0].length - 1
      objets.remplacees.push({ nom: m[1].toLowerCase(), identite: `public.${m[1].toLowerCase()}(${typesDEntree(texte.slice(ouvrante + 1, fermante(texte, ouvrante)))})` })
    } else if ((m = MODIFICATION_DE_TABLE.exec(texte))) {
      for (const a of m[2].matchAll(/\badd\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?(\w+)/gi)) {
        if (!/^(constraint|primary|unique|check|foreign|exclude)$/i.test(a[1])) objets.colonnes.push({ table: m[1].toLowerCase(), colonne: a[1].toLowerCase() })
      }
    }
  }
  return objets
}

// ── Ce que les définitions persistantes d'une préparée citent ─────────────────────────────────────────────────────────────

/**
 * Une définition qui reste en base après la migration : le corps d'une fonction (créée ou remplacée), l'expression d'une
 * policy, ou toute autre pose (une colonne, un déclencheur, un index, une contrainte, un droit, une policy sur sa table) ; lue
 * en mots — ceux de son code, les noms qualifiés de ses littéraux, et les mots de chaque littéral —, comme `\bnom\b` les lirait.
 */
export interface DefinitionPersistante {
  genre: 'corps' | 'expression' | 'pose'
  quoi: string
  mots: Set<string>
  qualifies: Set<string>
  motsDesLitteraux: Set<string>[]
}

const SANS_TRACE = /^(?:do|comment|select|insert|update|delete|with|set|reset|drop|notify|lock|analyze|vacuum|begin|commit)\b/i
const motsDe = (texte: string) => new Set(texte.toLowerCase().match(/\w+/g) ?? [])

function definition(genre: DefinitionPersistante['genre'], quoi: string, code: string, litteraux: string[]): DefinitionPersistante {
  return {
    genre,
    quoi,
    mots: motsDe(code),
    qualifies: new Set(litteraux.flatMap((l) => [...l.matchAll(/\bpublic\.(\w+)/gi)].map((m) => m[1].toLowerCase()))),
    motsDesLitteraux: litteraux.map(motsDe),
  }
}

export function definitionsPersistantes(sql: string): DefinitionPersistante[] {
  const res: DefinitionPersistante[] = []
  for (const ins of instructions(sql)) {
    const texte = enTexte(ins)
    if (SANS_TRACE.test(texte)) continue
    const haut = ins.filter((m) => m.genre === 'code').map((m) => m.texte).join(' ')
    const litteraux = ins.filter((m) => m.genre === 'litteral').map((m) => m.texte)
    const corps = ins.filter((m) => m.genre === 'corps').map((m) => lectureDuCorps(m.texte))
    const code = [haut, ...corps.map((c) => c.code)].join(' ')
    const tousLesLitteraux = [...litteraux, ...corps.flatMap((c) => c.litteraux)]
    const fonction = DEFINITION_DE_FONCTION.exec(texte)
    if (fonction) {
      res.push(definition('corps', `fonction ${fonction[1].toLowerCase()}`, code, tousLesLitteraux))
      continue
    }
    const policy = /^(create|alter)\s+policy\s+("[^"]+"|\w+)\s+on\s+((?:\w+\.)?\w+)\s/i.exec(texte)
    if (policy) {
      // La pose (sa table) et l'expression (ce qu'elle lit) se jugent à part : le catalogue garde l'expression, pas la pose ;
      // `alter policy` ne pose rien, il récrit l'expression d'une policy déjà là.
      const quoi = `policy ${policy[2]} sur ${policy[3]}`
      if (policy[1].toLowerCase() === 'create') res.push(definition('pose', quoi, policy[0], []))
      res.push(definition('expression', quoi, texte.slice(policy[0].length).replace(/'(?:[^']|'')*'/g, ' '), litteraux))
      continue
    }
    res.push(definition('pose', texte.split(' ').slice(0, 4).join(' '), code, tousLesLitteraux))
  }
  return res
}

/** Les objets de `objets` qu'une définition cite : leurs noms au relevé (`table …`, `colonne ….…`, `fonction …(…)`). */
export function objetsCites(def: DefinitionPersistante, objets: ObjetsCrees): { nom: string; mot: string }[] {
  const cites: { nom: string; mot: string }[] = []
  for (const t of objets.tables) {
    if (def.mots.has(t) || def.qualifies.has(t)) cites.push({ nom: `table public.${t}`, mot: t })
  }
  for (const f of objets.fonctions) {
    if (def.mots.has(f.nom) || def.qualifies.has(f.nom)) cites.push({ nom: `fonction ${f.identite}`, mot: f.nom })
  }
  for (const c of objets.colonnes) {
    // Dans un corps, le nom de la colonne suffit (un déclencheur lit `new.colonne` sans nommer sa table) ; dans une pose, sa table
    // aussi ; dans un littéral (du SQL dynamique), la colonne et sa table.
    const dansLeCode = def.mots.has(c.colonne) && (def.genre === 'corps' || def.mots.has(c.table))
    if (dansLeCode || def.motsDesLitteraux.some((m) => m.has(c.colonne) && m.has(c.table))) {
      cites.push({ nom: `colonne public.${c.table}.${c.colonne}`, mot: c.colonne })
    }
  }
  return cites
}

// ── La garde de tête d'un retour ──────────────────────────────────────────────────────────────────────────────────────────

export interface LectureDeLaGarde {
  /** La garde est la première instruction du retour : rien ne s'est défait avant qu'elle se refuse. */
  enTete: boolean
  /** Ce dont la seule présence fait refuser la garde : des fonctions (`to_regprocedure`) et des tables (`to_regclass`). */
  marqueurs: Set<string>
  /** Les noms dont la garde cherche la mention dans le catalogue : les corps des fonctions (`strpos(p.prosrc, …)`), les policies. */
  catalogue: { corps: Set<string>; policies: Set<string> }
  /** Les corps que la garde exige, par fonction (son identité canonique) : `select … into v from (values (fonction, empreinte), …)
   *  as c(…) where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.' || c.f)) is
   *  distinct from c.empreinte`, puis `if v is not null then raise exception` — elle se refuse dès qu'un corps n'est pas l'un d'eux. */
  empreintes: Map<string, Set<string>>
}

/** Le texte de la garde, normalisé : le code en minuscules, chaque littéral entre apostrophes, les blancs réduits. */
function gardeNormalisee(corps: string): string {
  return morceaux(corps).map((m) => (m.genre === 'code' ? m.texte.toLowerCase() : m.genre === 'litteral' ? `'${m.texte}'` : ' $corps$ '))
    .join('').replace(/\s+/g, ' ').trim()
}

const PRESENCE = /^\(?\s*(to_regprocedure|to_regclass)\s*\(\s*'([^']+)'\s*\)\s+is\s+not\s+null\s*\)?$/
/** Le corps d'une seule fonction exigé : `(select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid =
 *  to_regprocedure('public.f()')) is distinct from '<empreinte>'` (le retour de la 50, sur le corps qu'elle pose). */
const EMPREINTE_SEULE = /^\(\s*select\s+md5\s*\(\s*replace\s*\(\s*\w+\.prosrc\s*,\s*chr\s*\(\s*13\s*\)\s*,\s*''\s*\)\s*\)\s+from\s+(?:pg_catalog\.)?pg_proc\s+\w+\s+where\s+\w+\.oid\s*=\s*to_regprocedure\s*\(\s*'([^']+)'\s*\)\s*\)\s+is\s+distinct\s+from\s+'([0-9a-f]{32})'$/
const identiteDe = (fonction: string, ecrite: string) =>
  fonction === 'to_regprocedure' ? identiteCanonique(ecrite) : `public.${ecrite.replace(/^public\./i, '').toLowerCase()}`

export function lireLaGarde(retour: string): LectureDeLaGarde {
  const lecture: LectureDeLaGarde = { enTete: false, marqueurs: new Set(), catalogue: { corps: new Set(), policies: new Set() }, empreintes: new Map() }
  const premiere = instructions(retour)[0] ?? []
  const code = premiere.filter((m) => m.genre === 'code').map((m) => m.texte).join(' ').trim()
  const corps = premiere.filter((m) => m.genre === 'corps')
  if (!/^do(?:\s+language\s+plpgsql)?$/i.test(code) || corps.length !== 1) return lecture
  lecture.enTete = true
  const garde = gardeNormalisee(corps[0].texte)
  // Chaque `if … then raise exception` : ses disjonctions de premier niveau, une à une.
  // La condition s'arrête au premier `then` : une branche sans refus ne prête pas sa condition au refus qui la suit.
  for (const si of garde.matchAll(/\bif\s+((?:(?!\bthen\b|;)[\s\S])+?)\s+then\s+raise\s+exception\b/g)) {
    for (const terme of auNiveauZero(si[1], /\bor\b/y)) {
      const presence = PRESENCE.exec(terme)
      const empreinte = EMPREINTE_SEULE.exec(terme)
      if (presence) lecture.marqueurs.add(identiteDe(presence[1], presence[2]))
      else if (empreinte) {
        const identite = identiteCanonique(empreinte[1])
        if (!lecture.empreintes.has(identite)) lecture.empreintes.set(identite, new Set())
        lecture.empreintes.get(identite)!.add(empreinte[2])
      }
      else if (/^exists\s*\(\s*select\b[\s\S]*\bfrom\s+(?:pg_catalog\.)?pg_proc\b/.test(terme)) {
        for (const s of terme.matchAll(/\bstrpos\s*\(\s*\w+\.prosrc\s*,\s*'(\w+)'\s*\)\s*>\s*0/g)) lecture.catalogue.corps.add(s[1].toLowerCase())
      } else if (/^exists\s*\(\s*select\b[\s\S]*\bfrom\s+(?:pg_catalog\.)?pg_policies\b/.test(terme)) {
        for (const s of terme.matchAll(/\bstrpos\s*\([^,]+,\s*'(\w+)'\s*\)\s*>\s*0/g)) lecture.catalogue.policies.add(s[1].toLowerCase())
        // `qual ~ '(a|b|''c'')'` : chaque nom de l'alternative, un littéral entre apostrophes doublées écarté.
        for (const s of terme.matchAll(/~\s*'((?:[^']|'')*)'/g)) {
          for (const n of s[1].replace(/^\(|\)$/g, '').split('|')) if (/^\w+$/.test(n)) lecture.catalogue.policies.add(n.toLowerCase())
        }
      }
    }
  }
  // Une liste de marqueurs : `select … into v from (values (…), …) as x(…, fonction) where to_regprocedure(x.fonction) is not null`,
  // puis `if v is not null then raise exception`.
  const LISTE = /\binto\s+(\w+)\s+from\s+\(\s*values\s+([\s\S]+?)\)\s+as\s+(\w+)\s*\(([^)]*)\)\s+where\s+(to_regprocedure|to_regclass)\s*\(\s*\3\s*\.\s*(\w+)\s*\)\s+is\s+not\s+null\b/g
  for (const l of garde.matchAll(LISTE)) {
    const suite = garde.slice(l.index + l[0].length)
    if (!new RegExp(`^[^;]*;\\s*if\\s+${l[1]}\\s+is\\s+not\\s+null\\s+then\\s+raise\\s+exception\\b`).test(suite)) continue
    const rang = l[4].split(',').map((c) => c.trim()).indexOf(l[6])
    if (rang < 0) continue
    for (const n of l[2].matchAll(/\(((?:\s*'(?:[^']|'')*'\s*,?)+)\s*\)/g)) {
      const valeurs = [...n[1].matchAll(/'((?:[^']|'')*)'/g)].map((v) => v[1])
      if (valeurs[rang] !== undefined) lecture.marqueurs.add(identiteDe(l[5], valeurs[rang]))
    }
  }
  // Une liste d'empreintes exigées (voir `empreintes`) : la colonne de la fonction et celle de l'empreinte, nommées par la
  // condition ; le refus suit, sur la variable que la sélection remplit. Une condition de sens contraire (`= c.empreinte`), ou une
  // branche « rien à défaire » (`if not exists (… is distinct from …) then`), n'en sont pas.
  const EMPREINTES = /\binto\s+(\w+)\s+from\s+\(\s*values\s+([\s\S]+?)\)\s+as\s+(\w+)\s*\(([^)]*)\)\s+where\s+\(\s*select\s+md5\s*\(\s*replace\s*\(\s*\w+\.prosrc\s*,\s*chr\s*\(\s*13\s*\)\s*,\s*''\s*\)\s*\)\s+from\s+(?:pg_catalog\.)?pg_proc\s+\w+\s+where\s+\w+\.oid\s*=\s*to_regprocedure\s*\(\s*'public\.'\s*\|\|\s*\3\s*\.\s*(\w+)\s*\)\s*\)\s+is\s+distinct\s+from\s+\3\s*\.\s*(\w+)\s*;/g
  for (const l of garde.matchAll(EMPREINTES)) {
    const suite = garde.slice(l.index + l[0].length)
    if (!new RegExp(`^\\s*if\\s+${l[1]}\\s+is\\s+not\\s+null\\s+then\\s+raise\\s+exception\\b`).test(suite)) continue
    const colonnes = l[4].split(',').map((c) => c.trim())
    const rangF = colonnes.indexOf(l[5])
    const rangE = colonnes.indexOf(l[6])
    if (rangF < 0 || rangE < 0) continue
    for (const n of l[2].matchAll(/\(((?:\s*'(?:[^']|'')*'\s*,?)+)\s*\)/g)) {
      const valeurs = [...n[1].matchAll(/'((?:[^']|'')*)'/g)].map((v) => v[1])
      if (valeurs[rangF] === undefined || !/^[0-9a-f]{32}$/.test(valeurs[rangE] ?? '')) continue
      const identite = identiteCanonique(`public.${valeurs[rangF]}`)
      if (!lecture.empreintes.has(identite)) lecture.empreintes.set(identite, new Set())
      lecture.empreintes.get(identite)!.add(valeurs[rangE])
    }
  }
  return lecture
}

// ── Les corps qu'une préparée pose, et ceux que sa garde de tête exige ───────────────────────────────────────────────────

/** Chaque fonction qu'un texte crée ou remplace, sous son identité canonique : l'empreinte du corps qu'il pose (`md5` de
 *  `prosrc`, les retours chariot écartés, comme les gardes la calculent). */
export function corpsPoses(sql: string): Map<string, string> {
  const poses = new Map<string, string>()
  for (const ins of instructions(sql)) {
    const texte = enTexte(ins)
    const m = DEFINITION_DE_FONCTION.exec(texte)
    const corps = ins.filter((x) => x.genre === 'corps')
    if (!m || corps.length !== 1) continue
    const ouvrante = m[0].length - 1
    const identite = `public.${m[1].toLowerCase()}(${typesDEntree(texte.slice(ouvrante + 1, fermante(texte, ouvrante)))})`
    poses.set(identite, createHash('md5').update(corps[0].texte.replace(/\r/g, ''), 'utf8').digest('hex'))
  }
  return poses
}

/** Les empreintes que nomme la garde de tête d'une migration (sa première instruction, un bloc `do`) : ses littéraux de
 *  trente-deux chiffres hexadécimaux, ceux qu'elle compare aux corps en base. */
export function empreintesDeLaGardeDeTete(sql: string): Set<string> {
  const premiere = instructions(sql)[0] ?? []
  const code = premiere.filter((m) => m.genre === 'code').map((m) => m.texte).join(' ').trim()
  const corps = premiere.filter((m) => m.genre === 'corps')
  if (!/^do(?:\s+language\s+plpgsql)?$/i.test(code) || corps.length !== 1) return new Set()
  return new Set(lectureDuCorps(corps[0].texte).litteraux.filter((l) => /^[0-9a-f]{32}$/.test(l)))
}

// ── Le relevé ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Une dépendance : B (`b`) cite ce que A (`a`) crée ; le retour de A doit se refuser tant que B est en base. */
export interface Dependance {
  a: string
  b: string
  /** Ce que B cite de A, définition par définition. */
  citations: string[]
  /** La forme sous laquelle la garde du retour de A se refuse devant B, nulle si elle ne le fait pas : la présence de ce que B
   *  crée (`marqueurs`), les noms que B cite cherchés au catalogue (`catalogue`), ou, quand B remplace une fonction sur le corps
   *  que A pose, ce corps exigé (`empreintes`). */
  forme: 'marqueurs' | 'catalogue' | 'empreintes' | null
  /** Sans forme : les marqueurs de B que la garde ne teste pas (toutes les fonctions que B crée, sinon ses tables). */
  manquants: string[]
}

/** Une lecture par texte : un défaut planté ne relit que la préparée qu'il change. */
function retenue<T>(lire: (texte: string) => T): (texte: string) => T {
  const lus = new Map<string, T>()
  return (texte) => {
    if (!lus.has(texte)) lus.set(texte, lire(texte))
    return lus.get(texte)!
  }
}
const objetsLus = retenue(objetsCrees)
const definitionsLues = retenue(definitionsPersistantes)
const gardesLues = retenue(lireLaGarde)
const corpsLus = retenue(corpsPoses)
const gardesDeTeteLues = retenue(empreintesDeLaGardeDeTete)

export function dependances(preparees: PrepareeLue[]): Dependance[] {
  const objets = new Map(preparees.map((p) => [p.no, objetsLus(p.texte)]))
  const definitions = new Map(preparees.map((p) => [p.no, definitionsLues(p.texte)]))
  const gardes = new Map(preparees.map((p) => [p.no, gardesLues(p.retour)]))
  const res: Dependance[] = []
  for (const a of preparees) {
    for (const b of preparees) {
      if (a.no === b.no) continue
      const deA = objets.get(a.no)!
      const lues = definitions.get(b.no)!.map((d) => ({ d, cites: objetsCites(d, deA) })).filter((x) => x.cites.length > 0)
      // Les fonctions que B remplace sur le corps que A pose : sa garde de tête en nomme l'empreinte.
      const posesParA = corpsLus(a.texte)
      const exigeesParB = gardesDeTeteLues(b.texte)
      const remplacements = objets.get(b.no)!.remplacees.map((f) => ({ identite: f.identite, empreinte: posesParA.get(f.identite) }))
        .filter((r): r is { identite: string; empreinte: string } => r.empreinte !== undefined && exigeesParB.has(r.empreinte))
      if (lues.length === 0 && remplacements.length === 0) continue
      const garde = gardes.get(a.no)!
      const deB = objets.get(b.no)!
      // Ses fonctions créées, sinon ses tables ; une préparée qui ne crée ni l'une ni l'autre, les fonctions qu'elle remplace.
      const attendus = deB.fonctions.length > 0 ? deB.fonctions.map((f) => f.identite)
        : deB.tables.length > 0 ? deB.tables.map((t) => `public.${t}`)
          : deB.remplacees.map((f) => f.identite)
      const manquants = garde.enTete ? attendus.filter((x) => !garde.marqueurs.has(x)) : ['(la garde n’est pas la première instruction du retour)']
      if (attendus.length === 0) manquants.push('(B ne crée ni fonction ni table, ni ne remplace de fonction : aucun marqueur possible)')
      // Le catalogue : chaque nom cité par un corps, la garde le cherche dans les corps ; par une expression, dans les policies ;
      // une pose sur ce que A crée ne se lit pas au catalogue.
      const parCatalogue = garde.enTete && lues.length > 0 && (garde.catalogue.corps.size + garde.catalogue.policies.size > 0) && lues.every(({ d, cites }) =>
        d.genre === 'corps' ? cites.every((c) => garde.catalogue.corps.has(c.mot.toLowerCase()))
          : d.genre === 'expression' ? cites.every((c) => garde.catalogue.policies.has(c.mot.toLowerCase())) : false)
      // Les remplacements : la garde exige, pour chaque fonction, le corps que A a posé (sous B, c'est un autre).
      const parEmpreintes = garde.enTete && remplacements.length > 0
        && remplacements.every((r) => garde.empreintes.get(r.identite)?.has(r.empreinte) === true)
      res.push({
        a: a.no,
        b: b.no,
        citations: [
          ...lues.map(({ d, cites }) => `${d.quoi} → ${cites.map((c) => c.nom).join(', ')}`),
          ...remplacements.map((r) => `garde de tête → le corps de fonction ${r.identite} que pose ${a.no} (${r.empreinte.slice(0, 8)}…)`),
        ],
        forme: manquants.length === 0 ? 'marqueurs' : parCatalogue ? 'catalogue' : parEmpreintes ? 'empreintes' : null,
        manquants: manquants.length === 0 || parCatalogue || parEmpreintes ? [] : manquants,
      })
    }
  }
  return res
}
