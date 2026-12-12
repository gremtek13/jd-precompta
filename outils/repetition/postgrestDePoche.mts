// UN POSTGREST DE POCHE — le client de src/lib/supabase.ts remplacé, pour la répétition en base seulement (lancer.mjs le
// substitue au module à la résolution), par un client qui traduit les requêtes que l'application compose en SQL joué par psql
// sur la RÉPLIQUE, sous la session d'un compte, comme PostgREST les joue : une requête, une transaction ; le rôle
// `authenticated` et les revendications du jeton posés en local ; les lignes rendues par `json_agg` (la sérialisation de
// PostgREST), le compte exact du filtre sans la tranche ; une insertion par `json_populate_recordset` sur les seules colonnes
// nommées (ce que fait `columns=`), sans RETURNING quand l'appelant ne lit rien (`return=minimal`). Une erreur rend l'objet nu
// de PostgREST (`message`, `code`), jamais une exception.
//
// Il ne couvre que ce que la sauvegarde et la restauration demandent (`exporterDossier`, `restaurerSauvegarde`,
// `verifierRestauration`, lib/sauvegardeDonnees.ts) : `select` d'une liste de colonnes sans embarquement, `eq`, `neq`, `in`,
// `is`, un `or` de ces filtres, `order`, `range`, `limit`, `maybeSingle`, `single`, `insert`, `update`, `delete`. Toute autre
// forme LÈVE : un appel que le client ne sait pas traduire ne se devine pas. Le stockage n'est pas branché (une erreur rendue,
// que la lecture et le dépôt des logos disent comme un refus) ; `rpc` et `auth` lèvent.
import { spawnSync } from 'node:child_process'

let adresse: string | null = null
let compte: string | null = null

/** La base et le compte sous lequel les requêtes suivantes partent (le `sub` du jeton) ; `null` : aucune session. */
export function brancherLaPoche(base: string, sous: string | null): void {
  adresse = base
  compte = sous
}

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

/** Un filtre de PostgREST (`colonne.op.valeur`) d'un `or`, en SQL. */
function filtreDeLOu(f: string): Filtre {
  const m = /^([a-z_][a-z0-9_]*)\.(eq|neq|is)\.(.*)$/.exec(f)
  if (!m) throw new Error(`postgrestDePoche : filtre de « or » non traduit « ${f} »`)
  const [, col, op, val] = m
  if (op === 'is') {
    if (val !== 'null') throw new Error(`postgrestDePoche : « is.${val} » non traduit`)
    return `${ident(col)} is null`
  }
  return `${ident(col)} ${op === 'eq' ? '=' : '<>'} ${litteral(val)}`
}

class Requete implements PromiseLike<Reponse> {
  private operation: 'select' | 'insert' | 'update' | 'delete' = 'select'
  private colonnes = '*'
  private compter = false
  private filtres: Filtre[] = []
  private ordres: string[] = []
  private debut: number | null = null
  private fin: number | null = null
  private unique: 'aucun' | 'peut_etre' | 'exactement' = 'aucun'
  private corps: unknown = null
  private retour = false

  private readonly table: string

  constructor(table: string) { this.table = table; ident(table) }

  select(colonnes = '*', options?: { count?: string; head?: boolean }) {
    if (options?.head) throw new Error('postgrestDePoche : « head » non traduit')
    if (this.operation !== 'select') this.retour = true
    const liste = colonnes.split(',').map((c) => c.trim()).filter((c) => c !== '')
    if (liste.includes('*') && liste.length > 1) throw new Error('postgrestDePoche : « * » mêlé à des colonnes')
    this.colonnes = liste.length === 0 || liste[0] === '*' ? '*' : liste.map(ident).join(', ')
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
  update(valeurs: Record<string, unknown>) { this.operation = 'update'; this.corps = valeurs; return this }
  delete() { this.operation = 'delete'; return this }
  eq(col: string, v: unknown) { this.filtres.push(`${ident(col)} = ${litteral(v)}`); return this }
  neq(col: string, v: unknown) { this.filtres.push(`${ident(col)} <> ${litteral(v)}`); return this }
  is(col: string, v: null) {
    if (v !== null) throw new Error('postgrestDePoche : « is » non nul non traduit')
    this.filtres.push(`${ident(col)} is null`)
    return this
  }
  in(col: string, valeurs: readonly unknown[]) {
    this.filtres.push(valeurs.length === 0 ? 'false' : `${ident(col)} in (${valeurs.map(litteral).join(', ')})`)
    return this
  }
  or(expression: string) {
    this.filtres.push(`(${expression.split(',').map(filtreDeLOu).join(' or ')})`)
    return this
  }
  order(col: string, options?: { ascending?: boolean; nullsFirst?: boolean }) {
    const sens = options?.ascending === false ? 'desc' : 'asc'
    const nuls = options?.nullsFirst === undefined ? '' : options.nullsFirst ? ' nulls first' : ' nulls last'
    this.ordres.push(`${ident(col)} ${sens}${nuls}`)
    return this
  }
  range(debut: number, fin: number) { this.debut = debut; this.fin = fin; return this }
  limit(n: number) { this.debut = 0; this.fin = n - 1; return this }
  maybeSingle() { this.unique = 'peut_etre'; return this }
  single() { this.unique = 'exactement'; return this }

  private sql(): string {
    const t = `public.${ident(this.table)}`
    const ou = this.filtres.length === 0 ? '' : ` where ${this.filtres.join(' and ')}`
    if (this.operation === 'select') {
      const tri = this.ordres.length === 0 ? '' : ` order by ${this.ordres.join(', ')}`
      const tranche = this.debut === null ? '' : ` offset ${this.debut} limit ${this.fin! - this.debut + 1}`
      const lignes = `(select coalesce(json_agg(x), '[]') from (select ${this.colonnes} from ${t}${ou}${tri}${tranche}) x)`
      const compte = this.compter ? `(select count(*) from ${t}${ou})` : 'null'
      return `select json_build_object('data', ${lignes}, 'count', ${compte})`
    }
    const rendu = (requete: string) => this.retour
      ? `with r as (${requete} returning ${this.colonnes}) select json_build_object('data', (select coalesce(json_agg(r), '[]') from r), 'count', null)`
      : `${requete};\nselect json_build_object('data', null, 'count', null)`
    if (this.operation === 'insert') {
      const lignes = this.corps as Record<string, unknown>[]
      if (lignes.length === 0) return `select json_build_object('data', ${this.retour ? `'[]'::json` : 'null'}, 'count', null)`
      const noms = [...new Set(lignes.flatMap((l) => Object.keys(l).filter((k) => l[k] !== undefined)))].map(ident).join(', ')
      return rendu(`insert into ${t} (${noms}) select ${noms} from json_populate_recordset(null::${t}, ${dollar(JSON.stringify(lignes))}::json)`)
    }
    if (this.operation === 'update') {
      const valeurs = this.corps as Record<string, unknown>
      const noms = Object.keys(valeurs).filter((k) => valeurs[k] !== undefined)
      if (noms.length === 0) throw new Error('postgrestDePoche : mise à jour sans colonne')
      return rendu(`update ${t} set ${noms.map((n) => `${ident(n)} = (json_populate_record(null::${t}, ${dollar(JSON.stringify(valeurs))}::json)).${ident(n)}`).join(', ')}${ou}`)
    }
    return rendu(`delete from ${t}${ou}`)
  }

  then<A = Reponse, B = never>(ok?: ((r: Reponse) => A | PromiseLike<A>) | null, ko?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return Promise.resolve().then(() => this.executer()).then(ok, ko)
  }

  private executer(): Reponse {
    const { sortie, erreur } = jouer(this.sql())
    if (erreur) return { data: null, error: erreur, count: null, status: 400 }
    // La seule sortie du script : l'objet de la requête (`json_agg` sépare ses éléments par des fins de ligne, du blanc pour JSON).
    const { data, count } = JSON.parse(sortie) as { data: unknown; count: number | null }
    if (this.unique === 'aucun') return { data, error: null, count, status: 200 }
    const lignes = (data ?? []) as unknown[]
    if (lignes.length > 1 || (this.unique === 'exactement' && lignes.length === 0)) {
      return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116', details: `${lignes.length} rows`, hint: null }, count: null, status: 406 }
    }
    return { data: lignes[0] ?? null, error: null, count, status: 200 }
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
  rpc: () => { throw new Error('postgrestDePoche : « rpc » non traduit') },
  get auth(): never { throw new Error('postgrestDePoche : « auth » non traduit') },
  get functions(): never { throw new Error('postgrestDePoche : « functions » non traduit') },
}
