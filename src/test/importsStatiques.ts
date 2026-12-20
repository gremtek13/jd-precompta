import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// LES IMPORTS STATIQUES D'UN PREMIER ÉCRAN, SUIVIS DEPUIS SON DÉPART (19/12/2026). Deux gardes les partagent : le morceau d'entrée
// (src/lib/coqueSansModuleLourd.test.ts, depuis src/main.tsx) et les premiers écrans des deux espaces
// (src/lib/accueilSansModuleLourd.test.ts, depuis pages/ClientHome.tsx et pages/DossiersList.tsx). Suivis : tous les imports
// statiques — `import type` et `export type` exceptés, qui s'effacent ; un `import()` dynamique non plus, c'est un morceau à part ;
// `import { type X }` compte : sous `verbatimModuleSyntax`, il reste un import du module. La faute nomme le chemin.

export const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

// Une déclaration d'import ou de réexport : sa clause ne porte que des noms, des accolades, des virgules, `*` et des espaces —
// jamais `=`, une parenthèse ni un guillemet, ce qui empêche une déclaration `export type X = …` d'avaler l'import qui la suit.
const DECLARATION = /^[ \t]*(import|export)[ \t]+(type[ \t]+)?([\w\s{},*$]+?)[ \t\n]+from[ \t]+['"]([^'"]+)['"]|^[ \t]*import[ \t]+['"]([^'"]+)['"]/gm

/** Les modules que tire un texte source : `[spécificateur]`, sans les imports de type. */
export function importsStatiques(source: string): string[] {
  const specs: string[] = []
  for (const m of source.matchAll(DECLARATION)) {
    if (m[5] !== undefined) { specs.push(m[5]); continue }
    if (m[2] !== undefined) continue
    specs.push(m[4])
  }
  return specs
}

export type Lecteur = (chemin: string) => string | null

export function resoudre(de: string, spec: string, lire: Lecteur): string | null {
  if (!spec.startsWith('.')) return null
  const base = join(dirname(de), spec)
  for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
    if (/\.tsx?$/.test(c) && lire(c) !== null) return c
  }
  return null
}

/** La fermeture des imports statiques depuis `depart`, chaque module avec celui qui l'a tiré (`null` pour le départ). */
export function fermeture(depart: string, lire: Lecteur): Map<string, string | null> {
  const parent = new Map<string, string | null>([[depart, null]])
  const file = [depart]
  while (file.length > 0) {
    const courant = file.shift()!
    const source = lire(courant)
    if (source === null) continue
    for (const spec of importsStatiques(source)) {
      const cible = resoudre(courant, spec, lire)
      if (cible !== null && !parent.has(cible)) { parent.set(cible, courant); file.push(cible) }
    }
  }
  return parent
}

/** Le chemin de `depart` à `cible`, tel que la fermeture l'a trouvé. */
export function chemin(parent: Map<string, string | null>, cible: string): string[] {
  const etapes: string[] = []
  for (let c: string | null | undefined = cible; c != null; c = parent.get(c)) etapes.unshift(c)
  return etapes
}

/** Les modules lourds que tire le démarrage, chacun avec son chemin. */
export function fautes(parent: Map<string, string | null>, lourds: readonly string[], exceptions: Readonly<Record<string, string>>): string[] {
  return lourds.filter((m) => parent.has(m) && !(m in exceptions)).map((m) => chemin(parent, m).join(' → '))
}

export const lireLeDepot: Lecteur = (chemin) => {
  const absolu = resolve(RACINE, chemin)
  return existsSync(absolu) && statSync(absolu).isFile() ? readFileSync(absolu, 'utf8') : null
}

