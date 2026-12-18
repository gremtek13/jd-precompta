// UN POSTGREST DE POCHE — le client de src/lib/supabase.ts remplacé, pour la répétition en base seulement (lancer.mjs le
// substitue au module à la résolution), par un client qui traduit les requêtes que l'application compose en SQL joué par psql
// sur la RÉPLIQUE, sous la session d'un compte, comme PostgREST les joue : une requête, une transaction ; le rôle
// `authenticated` et les revendications du jeton posés en local ; les lignes rendues par `json_agg` (la sérialisation de
// PostgREST), le compte exact du filtre sans la tranche ; une insertion par `json_populate_recordset` sur les seules colonnes
// nommées (ce que fait `columns=`), sans RETURNING quand l'appelant ne lit rien (`return=minimal`). Une erreur rend l'objet nu
// de PostgREST (`message`, `code`), jamais une exception.
//
// Il couvre ce que la sauvegarde et la restauration demandent (`exporterDossier`, `restaurerSauvegarde`, `verifierRestauration`,
// lib/sauvegardeDonnees.ts), et, depuis le 12/12/2026, ce que les modules de LECTURE des écrans composent (lecturesParProfil.mts) :
// `select` d'une liste de colonnes, avec ses embarquements (`table(…)`, `alias:table(…)`, `table!clé(…)`, `!inner`), jugés comme
// PostgREST les juge — la relation tirée des clés étrangères du catalogue, AMBIGUË (PGRST201) quand deux clés relient les deux
// tables sans que la requête nomme la sienne, INTROUVABLE (PGRST200) sans clé ; `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `like`,
// `ilike`, `in`, `is`, `not`, `filter`, `match`, un `or` de ces filtres, un filtre sur une colonne embarquée (`table.colonne`),
// `order`, `range`, `limit`, `maybeSingle`, `single`, `head`, `insert`, `update`, `delete` ; et `rpc`, la fonction appelée par
// ses arguments nommés, sous le même rôle et le même jeton (un ensemble rendu en tableau, une valeur en valeur). Toute autre
// forme LÈVE : un appel que le client ne sait pas traduire ne se devine pas. Le stockage n'est pas branché (une erreur rendue,
// que la lecture et le dépôt des logos disent comme un refus) ; `auth` et `functions` lèvent.
import { spawnSync } from 'node:child_process'

let adresse: string | null = null
let compte: string | null = null

/** La base et le compte sous lequel les requêtes suivantes partent (le `sub` du jeton) ; `null` : aucune session. */
export function brancherLaPoche(base: string, sous: string | null): void {
  adresse = base
  compte = sous
}

/** Chaque requête jouée : sa cible, son texte SQL, le nombre de lignes rendues ou l'erreur — que lecturesParProfil.mts confronte
 *  d'un profil à l'autre (une RLS qui tait rend zéro ligne sans erreur). */
export const journal: { cible: string; sql: string; lignes: number | null; code: string | null; message: string | null }[] = []

interface Erreur { message: string; code: string; details: string | null; hint: string | null }
interface Reponse { data: unknown; error: Erreur | null; count: number | null; status: number }

const ident = (n: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(n)) throw new Error(`postgrestDePoche : identifiant non traduit « ${n} »`)
  return `"${n}"`
}
const litteral = (v: unknown) => {
  if (v === null || v === undefined) return 'null'
  if (typeof v === 'boolean' || typeof v === 'number') return `'${String(v)}'`
  if (typeof v === 'string') return `'${v.replaceAll("'", "''")}'`
  throw new Error(`postgrestDePoche : valeur de filtre non traduite ${JSON.stringify(v)}`)
}
const dollar = (texte: string) => {
  let balise = 'p'
  while (texte.includes(`$${balise}$`)) balise += 'p'
  return `$${balise}$${texte}$${balise}$`
}

/** Une valeur d'argument de `rpc` : un tableau de scalaires en tableau de Postgres, un objet en JSON, le reste en littéral. */
const argument = (v: unknown) => {
  if (Array.isArray(v) && v.every((x) => typeof x !== 'object' || x === null)) {
    return litteral(`{${v.map((x) => (x === null ? 'NULL' : `"${String(x).replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`)).join(',')}}`)
  }
  if (typeof v === 'object' && v !== null) return dollar(JSON.stringify(v))
  return litteral(v)
}

function jouer(sql: string): { sortie: string; erreur: Erreur | null } {
  if (adresse === null) throw new Error('postgrestDePoche : aucune base branchée (brancherLaPoche).')
  const tete = compte === null ? '' : `set local role authenticated;\nset local request.jwt.claims = ${litteral(JSON.stringify({ sub: compte, role: 'authenticated', aal: 'aal2' }))};\n`
  const script = `set timezone = 'UTC';\nbegin;\n${tete}${sql};\ncommit;\n`
  const r = spawnSync('psql', [adresse, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { input: script, encoding: 'utf8', maxBuffer: 1 << 30 })
  if (r.status === 0) return { sortie: r.stdout.trim(), erreur: null }
  const m = /ERROR: {2}([0-9A-Z]{5}): (.*)/.exec(r.stderr)
  const detail = /DETAIL: {2}(.*)/.exec(r.stderr)
  const hint = /HINT: {2}(.*)/.exec(r.stderr)
  return { sortie: '', erreur: { message: m?.[2] ?? r.stderr.trim(), code: m?.[1] ?? 'XX000', details: detail?.[1] ?? null, hint: hint?.[1] ?? null } }
}

type Filtre = string

const OPERATEURS: Record<string, string> = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'like', ilike: 'ilike' }

/** Un filtre de PostgREST (une colonne, un opérateur, une valeur), en SQL ; `colonne` déjà citée. */
function filtre(colonne: string, op: string, val: unknown): Filtre {
  if (op === 'is') {
    const v = val === null ? 'null' : String(val)
    if (!['null', 'true', 'false'].includes(v)) throw new Error(`postgrestDePoche : « is.${v} » non traduit`)
    return `${colonne} is ${v}`
  }
  if (op === 'in') {
    const valeurs = Array.isArray(val) ? val : String(val).replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, ''))
    return valeurs.length === 0 ? 'false' : `${colonne} in (${valeurs.map(litteral).join(', ')})`
  }
  const sql = OPERATEURS[op]
  if (!sql) throw new Error(`postgrestDePoche : opérateur « ${op} » non traduit`)
  const v = op === 'like' || op === 'ilike' ? String(val).replaceAll('*', '%') : val
  return `${colonne} ${sql} ${litteral(v)}`
}

/** Un filtre de PostgREST (`colonne.op.valeur`, `colonne.not.op.valeur`) d'un `or`, en SQL. */
function filtreDeLOu(f: string): Filtre {
  const m = /^([a-z_][a-z0-9_]*)\.(not\.)?(eq|neq|is|gt|gte|lt|lte|like|ilike|in)\.(.*)$/.exec(f)
  if (!m) throw new Error(`postgrestDePoche : filtre de « or » non traduit « ${f} »`)
  const [, col, non, op, val] = m
  const f2 = filtre(`x0.${ident(col)}`, op, val)
  return non ? `not (${f2})` : f2
}

/** Les morceaux d'une liste séparée par des virgules, hors des parenthèses. */
function morceaux(liste: string): string[] {
  const rendu: string[] = []
  let profondeur = 0
  let courant = ''
  for (const c of liste) {
    if (c === '(') profondeur++
    if (c === ')') profondeur--
    if (c === ',' && profondeur === 0) { rendu.push(courant.trim()); courant = '' } else courant += c
  }
  if (courant.trim() !== '') rendu.push(courant.trim())
  return rendu
}

// Les clés étrangères à une colonne du schéma public, lues une fois au catalogue (sous le rôle de la session : le catalogue
// est public). PostgREST ne connaît pas d'autre relation.
interface Cle { nom: string; enfant: string; colonne: string; parent: string; reference: string }
let cles: Cle[] | null = null
function lesCles(): Cle[] {
  if (cles === null) {
    const { sortie, erreur } = jouer(`select coalesce(json_agg(json_build_object('nom', c.conname, 'enfant', e.relname, 'colonne', a.attname, 'parent', p.relname, 'reference', b.attname)), '[]')
      from pg_constraint c join pg_class e on e.oid = c.conrelid join pg_class p on p.oid = c.confrelid
      join pg_namespace n on n.oid = e.relnamespace join pg_namespace m on m.oid = p.relnamespace
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      join pg_attribute b on b.attrelid = c.confrelid and b.attnum = c.confkey[1]
      where c.contype = 'f' and n.nspname = 'public' and m.nspname = 'public' and cardinality(c.conkey) = 1`)
    if (erreur) throw new Error(`postgrestDePoche : clés étrangères illisibles (${erreur.message})`)
    cles = JSON.parse(sortie) as Cle[]
  }
  return cles
}

class Refus extends Error {
  readonly erreur: Erreur
  constructor(erreur: Erreur) { super(erreur.message); this.erreur = erreur }
}

/** La liste de colonnes d'un `select`, embarquements compris, en SQL sur l'alias `alias` de `table`. `filtresEmbarques` : les
 *  filtres posés sur une colonne embarquée (`relation.colonne`), par relation. */
function colonnesEnSql(table: string, alias: string, liste: string, filtresEmbarques: Map<string, Filtre[]>, inners: string[]): string {
  const elements = morceaux(liste)
  if (elements.length === 0 || (elements.length === 1 && elements[0] === '*')) return `${alias}.*`
  return elements.map((el) => {
    if (el === '*') return `${alias}.*`
    const emb = /^(?:([a-z_][a-z0-9_]*):)?\s*([a-z_][a-z0-9_]*)((?:![a-z_0-9]+)*)\s*\(([\s\S]*)\)$/.exec(el)
    if (emb) {
      const [, renomme, relation, marques, dedans] = emb
      const indices = marques.split('!').filter((x) => x !== '')
      const interne = indices.includes('inner')
      const nommee = indices.find((x) => x !== 'inner' && x !== 'left')
      const candidates = lesCles().filter((c) => ((c.enfant === table && c.parent === relation) || (c.enfant === relation && c.parent === table))
        && (nommee === undefined || c.nom === nommee || c.colonne === nommee))
      if (candidates.length === 0) throw new Refus({ message: `Could not find a relationship between '${table}' and '${relation}' in the schema cache`, code: 'PGRST200', details: null, hint: null })
      if (candidates.length > 1) throw new Refus({ message: `Could not embed because more than one relationship was found for '${table}' and '${relation}'`, code: 'PGRST201', details: candidates.map((c) => c.nom).join(', '), hint: null })
      const cle = candidates[0]
      const sous = `${alias}_${relation}`
      const lien = cle.enfant === table
        ? `${sous}.${ident(cle.reference)} = ${alias}.${ident(cle.colonne)}`
        : `${sous}.${ident(cle.colonne)} = ${alias}.${ident(cle.reference)}`
      const propres = filtresEmbarques.get(renomme ?? relation) ?? []
      const ou = [lien, ...propres.map((f) => f.replaceAll('§', sous))].join(' and ')
      const champs = colonnesEnSql(relation, sous, dedans, new Map(), [])
      if (interne) inners.push(`exists (select 1 from public.${ident(relation)} ${sous} where ${ou})`)
      const valeur = cle.enfant === table
        ? `(select row_to_json(e) from (select ${champs} from public.${ident(relation)} ${sous} where ${ou} limit 1) e)`
        : `(select coalesce(json_agg(e), '[]') from (select ${champs} from public.${ident(relation)} ${sous} where ${ou}) e)`
      return `${valeur} as ${ident(renomme ?? relation)}`
    }
    const simple = /^(?:([a-z_][a-z0-9_]*):)?\s*([a-z_][a-z0-9_]*)(::[a-z_0-9]+)?$/.exec(el)
    if (!simple) throw new Error(`postgrestDePoche : colonne non traduite « ${el} »`)
    const [, renomme, colonne, conversion] = simple
    return `${alias}.${ident(colonne)}${conversion ?? ''}${renomme || conversion ? ` as ${ident(renomme ?? colonne)}` : ''}`
  }).join(', ')
}

class Requete implements PromiseLike<Reponse> {
  private operation: 'select' | 'insert' | 'update' | 'delete' = 'select'
  private colonnes = '*'
  protected liste = '*'
  protected tete = false
  private embarques = new Map<string, Filtre[]>()
  private compter = false
  protected filtres: Filtre[] = []
  protected ordres: string[] = []
  protected debut: number | null = null
  protected fin: number | null = null
  protected unique: 'aucun' | 'peut_etre' | 'exactement' = 'aucun'
  private corps: unknown = null
  private retour = false
  /** Les colonnes de la contrainte que vise un `upsert` (son `onConflict`), nulles pour une insertion simple. */
  private conflit: string[] | null = null

  private readonly table: string

  constructor(table: string) { this.table = table; ident(table) }

  select(colonnes = '*', options?: { count?: string; head?: boolean }) {
    if (options?.head) this.tete = true
    if (this.operation !== 'select') this.retour = true
    this.liste = colonnes.replace(/\s+/g, ' ').trim()
    const liste = morceaux(this.liste)
    this.colonnes = liste.length === 0 || liste[0] === '*' ? '*' : liste.every((c) => /^[a-z_][a-z0-9_]*$/.test(c)) ? liste.map(ident).join(', ') : '§'
    if (options?.count !== undefined) {
      if (options.count !== 'exact') throw new Error(`postgrestDePoche : compte « ${options.count} » non traduit`)
      this.compter = true
    }
    return this
  }
  insert(lignes: unknown, options?: object) {
    if (options && Object.keys(options).length > 0) throw new Error('postgrestDePoche : options d’insertion non traduites')
    this.operation = 'insert'
    this.corps = Array.isArray(lignes) ? lignes : [lignes]
    return this
  }
  /** `upsert(lignes, { onConflict })` de PostgREST : l'insertion, et sur un conflit de la contrainte nommée, la mise à jour des
   *  colonnes envoyées (`Prefer: resolution=merge-duplicates`). Seule l'option `onConflict` se traduit, et elle est exigée : la
   *  clé primaire implicite de PostgREST n'est pas devinée ici. */
  upsert(lignes: unknown, options?: { onConflict?: string }) {
    const autres = Object.keys(options ?? {}).filter((k) => k !== 'onConflict')
    if (autres.length > 0 || !options?.onConflict) throw new Error('postgrestDePoche : upsert sans onConflict, ou options non traduites')
    this.operation = 'insert'
    this.corps = Array.isArray(lignes) ? lignes : [lignes]
    this.conflit = options.onConflict.split(',').map((c) => c.trim())
    this.conflit.forEach(ident)
    return this
  }
  update(valeurs: Record<string, unknown>) { this.operation = 'update'; this.corps = valeurs; return this }
  delete() { this.operation = 'delete'; return this }
  /** Un filtre sur une colonne de la table, ou d'une relation embarquée (`relation.colonne`, jugé dans son embarquement). */
  private poser(col: string, op: string, v: unknown, non = false) {
    const point = /^([a-z_][a-z0-9_]*)\.([a-z_][a-z0-9_]*)$/.exec(col)
    const f = filtre(point ? `§.${ident(point[2])}` : `x0.${ident(col)}`, op, v)
    const g = non ? `not (${f})` : f
    if (point) this.embarques.set(point[1], [...(this.embarques.get(point[1]) ?? []), g])
    else this.filtres.push(g)
    return this
  }
  eq(col: string, v: unknown) { return this.poser(col, 'eq', v) }
  neq(col: string, v: unknown) { return this.poser(col, 'neq', v) }
  gt(col: string, v: unknown) { return this.poser(col, 'gt', v) }
  gte(col: string, v: unknown) { return this.poser(col, 'gte', v) }
  lt(col: string, v: unknown) { return this.poser(col, 'lt', v) }
  lte(col: string, v: unknown) { return this.poser(col, 'lte', v) }
  like(col: string, v: unknown) { return this.poser(col, 'like', v) }
  ilike(col: string, v: unknown) { return this.poser(col, 'ilike', v) }
  is(col: string, v: null | boolean) { return this.poser(col, 'is', v) }
  in(col: string, valeurs: readonly unknown[]) { return this.poser(col, 'in', valeurs) }
  not(col: string, op: string, v: unknown) { return this.poser(col, op, v, true) }
  filter(col: string, op: string, v: unknown) {
    const non = /^not\./.test(op)
    return this.poser(col, op.replace(/^not\./, ''), v, non)
  }
  match(valeurs: Record<string, unknown>) { for (const [k, v] of Object.entries(valeurs)) this.poser(k, 'eq', v); return this }
  or(expression: string) {
    this.filtres.push(`(${expression.split(',').map(filtreDeLOu).join(' or ')})`)
    return this
  }
  order(col: string, options?: { ascending?: boolean; nullsFirst?: boolean; foreignTable?: string; referencedTable?: string }) {
    if (options?.foreignTable || options?.referencedTable) throw new Error('postgrestDePoche : tri d’une relation embarquée non traduit')
    const sens = options?.ascending === false ? 'desc' : 'asc'
    const nuls = options?.nullsFirst === undefined ? '' : options.nullsFirst ? ' nulls first' : ' nulls last'
    this.ordres.push(`${ident(col)} ${sens}${nuls}`)
    return this
  }
  range(debut: number, fin: number) { this.debut = debut; this.fin = fin; return this }
  limit(n: number) { this.debut = 0; this.fin = n - 1; return this }
  maybeSingle() { this.unique = 'peut_etre'; return this }
  single() { this.unique = 'exactement'; return this }

  protected sql(): string {
    const t = `public.${ident(this.table)}`
    if (this.operation === 'select') {
      const inners: string[] = []
      const champs = colonnesEnSql(this.table, 'x0', this.liste, this.embarques, inners)
      for (const r of this.embarques.keys()) {
        if (!new RegExp(`(^|[ ,:])${r}(![a-z_0-9]+)*\\s*\\(`).test(this.liste)) throw new Error(`postgrestDePoche : filtre sur « ${r} », qui n’est pas embarquée`)
      }
      const conditions = [...this.filtres, ...inners]
      const ou = conditions.length === 0 ? '' : ` where ${conditions.join(' and ')}`
      const tri = this.ordres.length === 0 ? '' : ` order by ${this.ordres.map((o) => `x0.${o}`).join(', ')}`
      const tranche = this.debut === null ? '' : ` offset ${this.debut} limit ${this.fin! - this.debut + 1}`
      const lignes = this.tete ? 'null' : `(select coalesce(json_agg(x), '[]') from (select ${champs} from ${t} x0${ou}${tri}${tranche}) x)`
      const compte = this.compter ? `(select count(*) from ${t} x0${ou})` : 'null'
      return `select json_build_object('data', ${lignes}, 'count', ${compte})`
    }
    const ou = this.filtres.length === 0 ? '' : ` where ${this.filtres.join(' and ')}`
    if (this.colonnes === '§') throw new Error('postgrestDePoche : retour embarqué d’une écriture non traduit')
    const rendu = (requete: string) => this.retour
      ? `with r as (${requete} returning ${this.colonnes}) select json_build_object('data', (select coalesce(json_agg(r), '[]') from r), 'count', null)`
      : `${requete};\nselect json_build_object('data', null, 'count', null)`
    if (this.operation === 'insert') {
      const lignes = this.corps as Record<string, unknown>[]
      if (lignes.length === 0) return `select json_build_object('data', ${this.retour ? `'[]'::json` : 'null'}, 'count', null)`
      const cles = [...new Set(lignes.flatMap((l) => Object.keys(l).filter((k) => l[k] !== undefined)))]
      const noms = cles.map(ident).join(', ')
      const insertion = `insert into ${t} (${noms}) select ${noms} from json_populate_recordset(null::${t}, ${dollar(JSON.stringify(lignes))}::json)`
      if (this.conflit === null) return rendu(insertion)
      const conflit = this.conflit
      const misesAJour = cles.filter((c) => !conflit.includes(c)).map((c) => `${ident(c)} = excluded.${ident(c)}`)
      return rendu(`${insertion} on conflict (${conflit.map(ident).join(', ')}) do ${misesAJour.length ? `update set ${misesAJour.join(', ')}` : 'nothing'}`)
    }
    if (this.operation === 'update') {
      const valeurs = this.corps as Record<string, unknown>
      const noms = Object.keys(valeurs).filter((k) => valeurs[k] !== undefined)
      if (noms.length === 0) throw new Error('postgrestDePoche : mise à jour sans colonne')
      return rendu(`update ${t} x0 set ${noms.map((n) => `${ident(n)} = (json_populate_record(null::${t}, ${dollar(JSON.stringify(valeurs))}::json)).${ident(n)}`).join(', ')}${ou}`)
    }
    return rendu(`delete from ${t} x0${ou}`)
  }

  then<A = Reponse, B = never>(ok?: ((r: Reponse) => A | PromiseLike<A>) | null, ko?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return Promise.resolve().then(() => this.executer()).then(ok, ko)
  }

  protected cible(): string { return this.table }

  private executer(): Reponse {
    let sql: string
    try { sql = this.sql() } catch (e) {
      if (e instanceof Refus) {
        journal.push({ cible: this.cible(), sql: this.liste, lignes: null, code: e.erreur.code, message: e.erreur.message })
        return { data: null, error: e.erreur, count: null, status: 400 }
      }
      throw e
    }
    const { sortie, erreur } = jouer(sql)
    if (erreur) {
      journal.push({ cible: this.cible(), sql, lignes: null, code: erreur.code, message: erreur.message })
      return { data: null, error: erreur, count: null, status: 400 }
    }
    // La seule sortie du script : l'objet de la requête (`json_agg` sépare ses éléments par des fins de ligne, du blanc pour JSON).
    const { data, count } = JSON.parse(sortie) as { data: unknown; count: number | null }
    journal.push({ cible: this.cible(), sql, lignes: Array.isArray(data) ? data.length : data === null ? 0 : 1, code: null, message: null })
    if (this.unique === 'aucun') return { data, error: null, count, status: 200 }
    if (data !== null && !Array.isArray(data)) return { data, error: null, count, status: 200 }
    const lignes = (data ?? []) as unknown[]
    if (lignes.length > 1 || (this.unique === 'exactement' && lignes.length === 0)) {
      return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116', details: `${lignes.length} rows`, hint: null }, count: null, status: 406 }
    }
    return { data: lignes[0] ?? null, error: null, count, status: 200 }
  }
}

// `rpc` : la fonction de public appelée par ses arguments nommés ; un ensemble (setof, table) rendu en tableau, filtrable,
// triable et tranché comme une table ; une valeur rendue en valeur.
class Appel extends Requete {
  private readonly fonction: string
  private readonly args: Record<string, unknown>
  private readonly options?: { count?: string; head?: boolean }
  constructor(fonction: string, args: Record<string, unknown>, options?: { count?: string; head?: boolean }) {
    super('rpc')
    this.fonction = fonction
    this.args = args
    this.options = options
    ident(fonction)
    if (options?.count !== undefined && options.count !== 'exact') throw new Error(`postgrestDePoche : compte « ${options.count} » non traduit`)
  }
  protected source(): string {
    const noms = Object.entries(this.args).filter(([, v]) => v !== undefined)
    return `public.${ident(this.fonction)}(${noms.map(([k, v]) => `${ident(k)} => ${argument(v)}`).join(', ')})`
  }
  protected cible(): string { return `rpc:${this.fonction}` }
  protected sql(): string {
    const tranche = this.debut === null ? '' : ` offset ${this.debut} limit ${this.fin! - this.debut + 1}`
    return this.sqlDeLAppel(this.filtres, this.ordres, tranche)
  }
  private sqlDeLAppel(filtres: string[], ordres: string[], tranche: string): string {
    const { sortie, erreur } = jouer(`select coalesce(bool_or(p.proretset), false)::text || '/' || coalesce(bool_or(t.typtype = 'c'), false)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_type t on t.oid = p.prorettype where n.nspname = 'public' and p.proname = ${litteral(this.fonction)}`)
    if (erreur) throw new Error(`postgrestDePoche : fonction illisible (${erreur.message})`)
    const [ensemble, composite] = sortie.split('/').map((x) => x === 'true')
    if (!ensemble && composite) return `select json_build_object('data', (select row_to_json(x0) from ${this.source()} x0), 'count', null)`
    if (!ensemble) return `select json_build_object('data', to_json(${this.source()}), 'count', null)`
    const ou = filtres.length === 0 ? '' : ` where ${filtres.join(' and ')}`
    const tri = ordres.length === 0 ? '' : ` order by ${ordres.join(', ')}`
    const champs = this.liste === '*' || this.liste === '' ? '*' : morceaux(this.liste).map(ident).join(', ')
    const lignes = this.options?.head ? 'null' : `(select coalesce(json_agg(x), '[]') from (select ${champs} from ${this.source()} x0${ou}${tri}${tranche}) x)`
    const compte = this.options?.count === 'exact' ? `(select count(*) from ${this.source()} x0${ou})` : 'null'
    return `select json_build_object('data', ${lignes}, 'count', ${compte})`
  }
}

const sansStockage = { message: 'Le stockage n’est pas branché sur la réplique (postgrestDePoche).', code: 'XX000', details: null, hint: null }

export const supabase = {
  from: (table: string) => new Requete(table),
  storage: {
    from: () => ({
      download: async () => ({ data: null, error: sansStockage }),
      upload: async () => ({ data: null, error: sansStockage }),
      list: async () => ({ data: null, error: sansStockage }),
      remove: async () => ({ data: null, error: sansStockage }),
    }),
  },
  rpc: (fonction: string, args: Record<string, unknown> = {}, options?: { count?: string; head?: boolean }) => new Appel(fonction, args, options),
  get auth(): never { throw new Error('postgrestDePoche : « auth » non traduit') },
  get functions(): never { throw new Error('postgrestDePoche : « functions » non traduit') },
}
