// Deux clés étrangères relient `facture_lignes` à `factures_emises` depuis l'acompte d'un devis (`facture_id`, et
// `reprise_facture_id`) : PostgREST refuse alors un embarquement qui ne nomme pas sa relation (« more than one
// relationship was found »), et la lecture rend zéro ligne avec une erreur — la 2035 ne se calculait plus (constaté
// en production le 16/11/2026). Toute lecture des lignes d'une facture qui embarque sa facture nomme donc la clé.
//
// LE SCANNER PART DE TOUT (contrôle des gardiens du 02/12/2026). Sa première forme ne lisait que les LIGNES qui portaient
// à la fois `prix_unitaire_ht` et `factures_emises(` collé : un embarquement sur plusieurs lignes, ou avec une espace
// avant la parenthèse, ou sans `prix_unitaire_ht` dans sa liste, passait — comme le sens inverse (`factures_emises`
// qui embarque `facture_lignes`), et toute AUTRE paire de tables que deux clés relient. Désormais :
//   - les paires AMBIGUËS se tirent de l'export du schéma (deux `references` ou plus d'une table vers une autre) ;
//   - chaque lecture `.from('t')` de `src/` et des Edge Functions est lue jusqu'au `.from(` suivant, sa liste de colonnes
//     prise dans le littéral (même sur plusieurs lignes) ou dans la constante du fichier qu'elle nomme ;
//   - un embarquement de l'autre table d'une paire, dans un sens ou dans l'autre, doit nommer sa relation (un indice qui
//     n'est ni `inner` ni `left`) ; une liste qu'il ne sait pas lire, sur une table d'une paire, est une faute.
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

function fichiers(dossier: string, extensions = /\.tsx?$/): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) return fichiers(chemin, extensions)
    return extensions.test(nom) && !/\.test\.tsx?$/.test(nom) ? [chemin] : []
  })
}

/** Les paires de tables que deux clés étrangères (ou plus) relient, lues dans l'export, sans ses commentaires. */
export function pairesAmbigues(sql: string): Set<string> {
  // Une clé se compte UNE fois, par sa colonne : le socle redit en entier des tables que l'export a ensuite modifiées.
  const cles = new Map<string, Set<string>>()
  const instructions = sql.replace(/--[^\n]*/g, '').split(';')
  for (const instruction of instructions) {
    const tete = /^\s*(?:create\s+table(?:\s+if\s+not\s+exists)?|alter\s+table(?:\s+if\s+exists)?(?:\s+only)?)\s+(?:public\.)?"?(\w+)"?/i.exec(instruction)
    if (!tete) continue
    for (const ref of instruction.matchAll(/references\s+(?:public\.)?"?(\w+)"?/gi)) {
      if (ref[1] === tete[1]) continue
      const element = instruction.slice(0, ref.index).split(/[,(]/).pop() ?? ''
      const colonne = /foreign\s+key\s*\(\s*"?(\w+)/i.exec(element)?.[1]
        ?? /add\s+column\s+(?:if\s+not\s+exists\s+)?"?(\w+)/i.exec(element)?.[1]
        ?? /^\s*"?(\w+)/.exec(element)?.[1] ?? '?'
      const cle = [tete[1], ref[1]].sort().join(' ')
      ;(cles.get(cle) ?? cles.set(cle, new Set()).get(cle)!).add(`${tete[1]}.${colonne}`)
    }
  }
  return new Set([...cles].filter(([, colonnes]) => colonnes.size >= 2).map(([cle]) => cle))
}

/** Les embarquements ambigus d'une source : `fichier : table › embarquement`, ou la liste qu'il ne sait pas lire. */
/** Les constantes de texte (`const NOM = '…'`) des sources : une liste de colonnes nommée, même importée. */
export function constantesDe(sources: string[]): Map<string, string> {
  const m = new Map<string, string>()
  for (const s of sources) for (const c of s.matchAll(/\bconst\s+([A-Za-z_$][\w$]*)\s*(?::\s*string\s*)?=\s*(['"`])([\s\S]*?)\2/g)) m.set(c[1], c[3])
  return m
}

export function embarquementsAmbigus(chemin: string, source: string, paires: Set<string>, constantes: Map<string, string>): string[] {
  const fautes: string[] = []
  const departs = [...source.matchAll(/\.from\(\s*['"`](\w+)['"`]\s*\)/g)]
  for (const [i, depart] of departs.entries()) {
    const table = depart[1]
    const autres = [...paires].map((p) => p.split(' ')).filter((p) => p.includes(table)).map((p) => (p[0] === table ? p[1] : p[0]))
    if (autres.length === 0) continue
    const corps = source.slice(depart.index + depart[0].length, departs[i + 1]?.index ?? source.length)
    const ouverture = corps.search(/\.select\(/)
    if (ouverture === -1) continue
    // L'argument entier de `.select(`, parenthèses équilibrées : un littéral, une constante, un ternaire de deux listes.
    let fin = ouverture + '.select('.length
    for (let profondeur = 0; fin < corps.length; fin++) {
      if (corps[fin] === '(') profondeur++
      else if (corps[fin] === ')') { if (profondeur === 0) break; profondeur-- }
    }
    const argument = corps.slice(ouverture + '.select('.length, fin).split(/,\s*\{/)[0]
    const morceaux = [...argument.matchAll(/(['"`])([\s\S]*?)\1/g)].map((m) => m[2])
    for (const nom of argument.replace(/(['"`])[\s\S]*?\1/g, '').match(/[A-Za-z_$][\w$]*/g) ?? []) {
      const valeur = constantes.get(nom)
      if (valeur !== undefined) morceaux.push(valeur)
    }
    if (morceaux.length === 0) { fautes.push(`${chemin} : ${table} › liste de colonnes illisible (${argument.trim()})`); continue }
    const colonnes = morceaux.join(',')
    for (const autre of autres) {
      for (const emb of colonnes.matchAll(new RegExp(String.raw`(?<![\w.])${autre}((?:\s*!\s*\w+)*)\s*\(`, 'g'))) {
        const indices = [...emb[1].matchAll(/!\s*(\w+)/g)].map((m) => m[1]).filter((n) => n !== 'inner' && n !== 'left')
        if (indices.length === 0) fautes.push(`${chemin} : ${table} › ${emb[0].replace(/\s+/g, '')}`)
      }
    }
  }
  return fautes
}

// L'export (les migrations, à la racine de supabase/schema) et le socle (les objets créés hors migration) ; jamais
// `reprise/`, qui REDIT des objets de l'export pour une base rebâtie et doublerait leurs clés.
const SCHEMA = [
  ...readdirSync('supabase/schema').filter((n) => n.endsWith('.sql')).map((n) => join('supabase/schema', n)),
  ...fichiers('supabase/schema/socle', /\.sql$/),
].map((c) => readFileSync(c, 'utf8')).join(';\n')
const PAIRES = pairesAmbigues(SCHEMA)
const SOURCES = [...fichiers('src'), ...fichiers('supabase/functions')].map((chemin) => ({ chemin, texte: readFileSync(chemin, 'utf8') }))
const CONSTANTES = constantesDe(SOURCES.map((s) => s.texte))

describe('un embarquement entre deux tables que deux clés relient nomme sa relation', () => {
  it('tire de l’export la paire connue (un plancher : sans elle, le scanner serait aveugle)', () => {
    expect(PAIRES.has('facture_lignes factures_emises')).toBe(true)
  })

  it('voit les lectures connues (un plancher : zéro site serait un scanner aveugle)', () => {
    const sites = SOURCES.flatMap(({ texte }) => [...texte.matchAll(/factures_emises\s*!\s*facture_lignes_facture_id_fkey/g)])
    expect(sites.length).toBeGreaterThanOrEqual(5)
  })

  it('n’en laisse aucun sans le nom de sa relation', () => {
    expect(SOURCES.flatMap(({ chemin, texte }) => embarquementsAmbigus(chemin, texte, PAIRES, CONSTANTES))).toEqual([])
  })

  // LE JOUR OÙ UNE PRÉPARÉE SE COLLE (24/12/2026, BANQUE-NEUF) : une clé qu'elle pose peut faire une paire ambiguë avec une clé de
  // l'export — la n° 69 pose la seconde entre le brouillon et les comptes bancaires —, et PostgREST refuserait dès le collage
  // (PGRST201) un embarquement que rien ne nomme encore. Les paires se tirent donc aussi de l'export ET des préparées (pas leurs
  // retours) ; lues ainsi, elles sont celles du catalogue d'une réplique à 334 où la 69 est appliquée (relevé le 24/12/2026 :
  // les trois de l'export, plus `comptes_bancaires ecritures_brouillon`). Le plancher : cette paire, tant que la 69 est préparée
  // ou rangée.
  it('n’en laisse aucun qu’une préparée rendrait ambigu le jour de son collage', () => {
    const preparees = readdirSync('supabase/preparees').filter((n) => n.endsWith('.sql'))
      .map((n) => readFileSync(join('supabase/preparees', n), 'utf8'))
    const paires = pairesAmbigues([SCHEMA, ...preparees].join(';\n'))
    expect(paires.has('comptes_bancaires ecritures_brouillon')).toBe(true)
    expect(SOURCES.flatMap(({ chemin, texte }) => embarquementsAmbigus(chemin, texte, paires, CONSTANTES))).toEqual([])
    // Le défaut planté : l'embarquement de l'ouverture éclatée, dans l'assistant, sans le nom de sa relation.
    const assistant = SOURCES.find((s) => s.chemin.endsWith(join('agent-comptable', 'index.ts')))!.texte
    const plante = assistant.replaceAll(', comptes_bancaires!ecritures_brouillon_ouverture_compte_bancaire(compte)', ', comptes_bancaires(compte)')
    expect(plante).not.toBe(assistant)
    expect(embarquementsAmbigus('plante.ts', plante, paires, CONSTANTES).length).toBeGreaterThan(0)
  })

  it('voit le défaut planté sous ses formes : repliée, espacée, sens inverse, constante, et se tait sur la forme nommée', () => {
    const paires = new Set(['facture_lignes factures_emises'])
    const juger = (texte: string) => embarquementsAmbigus('plante.ts', texte, paires, constantesDe([texte]))
    expect(juger("supabase.from('facture_lignes').select('id, factures_emises!inner(id)')")).toHaveLength(1)
    expect(juger("supabase\n  .from('facture_lignes')\n  .select(`id,\n    factures_emises (\n      id\n    )`)")).toHaveLength(1)
    expect(juger("supabase.from('factures_emises').select('id, facture_lignes(id)')")).toHaveLength(1)
    expect(juger("const COLS = 'id, factures_emises(id)'\nsupabase.from('facture_lignes').select(COLS)")).toHaveLength(1)
    expect(juger("supabase.from('facture_lignes').select(colonnesInconnues)")).toHaveLength(1)
    expect(juger("supabase.from('facture_lignes').select('id, factures_emises!facture_lignes_facture_id_fkey!inner(id)')")).toEqual([])
    expect(juger("supabase.from('pieces').select('id, factures_emises!inner(id)')")).toEqual([])
  })

  it('tire une paire de deux clés, et pas d’une seule, en ignorant les commentaires', () => {
    expect(pairesAmbigues('create table a (x uuid references b(id), y uuid references public.b (id));')).toEqual(new Set(['a b']))
    expect(pairesAmbigues('create table a (x uuid references b(id));\n-- references b\n')).toEqual(new Set())
    expect(pairesAmbigues('create table a (x uuid references b(id));\nalter table public.a add column y uuid references public.b (id);'))
      .toEqual(new Set(['a b']))
  })
})
