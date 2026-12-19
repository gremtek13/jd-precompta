import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// LE MORCEAU D'ENTRÉE NE TIRE AUCUN MODULE LOURD (19/12/2026). Le premier écran d'un iPhone attendait le morceau d'entrée et ce
// qu'index.html précharge : 417 Ko gzip, dont plus de la moitié de logique métier que la coque ne lisait que pour un drapeau ou un
// prédicat de trois lignes — `App.tsx` et `Layout.tsx` importaient `VENTES_DU_CLIENT_EXPORTEES` du registre des encaissements,
// `maTresorerieOuverte` de la trésorerie (et, par elle, la 2035 et la CA3), `AuthContext.tsx` `droitsParDossier` du module des
// droits (et, par lui, les devis, l'estimation, les cases de la 2035), `ongletsDossier.ts` les drapeaux de la caisse et de
// l'inventaire. Ces symboles vivent désormais dans des feuilles (`lib/<module>Drapeau.ts`, `lib/droitsAccesParDossier.ts`),
// que leurs modules d'origine réexportent sous le même nom ; mesuré sur le build de production : 181 Ko gzip au lieu de 417.
//
// Ce garde part de `src/main.tsx` et suit TOUS les imports statiques — `import type` et `export type` exceptés, qui s'effacent ;
// un `import()` dynamique non plus, c'est un morceau à part — et refuse qu'un module lourd y entre, par quelque chemin que ce
// soit : la faute nomme le chemin. `import { type X }` compte : sous `verbatimModuleSyntax`, il reste un import du module.

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** Les modules qu'aucun fichier du démarrage ne doit tirer : chacun, ou ce qu'il importe, pèse des dizaines de kilo-octets. */
const MODULES_LOURDS = [
  'src/lib/encaissementsFactures.ts', 'src/lib/espaceVentes.ts', 'src/lib/banqueClient.ts', 'src/lib/caisseClient.ts',
  'src/lib/situationsPubliees.ts', 'src/lib/lettresDuClient.ts', 'src/lib/documentsEtDemandesVue.ts', 'src/lib/achatsClientVue.ts',
  'src/lib/notesDeFraisVue.ts', 'src/lib/notesDeFrais.ts', 'src/lib/analyseClient.ts', 'src/lib/tresorerieClient.ts',
  'src/lib/caisse.ts', 'src/lib/inventaire.ts', 'src/lib/droitsAcces.ts',
] as const

/** Les exceptions, chacune avec sa raison : aucune aujourd'hui. */
const EXCEPTIONS: Readonly<Record<string, string>> = {}

/** Les feuilles que lit le démarrage à leur place : aucun import, sinon elles cesseraient d'en être. */
const FEUILLES = [
  'src/lib/encaissementsFacturesDrapeau.ts', 'src/lib/espaceVentesDrapeau.ts', 'src/lib/banqueClientDrapeau.ts',
  'src/lib/caisseClientDrapeau.ts', 'src/lib/situationsPublieesDrapeau.ts', 'src/lib/lettresDuClientDrapeau.ts',
  'src/lib/documentsEtDemandesVueDrapeau.ts', 'src/lib/achatsClientVueDrapeau.ts', 'src/lib/notesDeFraisVueDrapeau.ts',
  'src/lib/notesDeFraisDrapeau.ts', 'src/lib/analyseClientDrapeau.ts', 'src/lib/tresorerieClientDrapeau.ts',
  'src/lib/caisseDrapeau.ts', 'src/lib/inventaireDrapeau.ts', 'src/lib/droitsAccesParDossier.ts',
] as const

// Une déclaration d'import ou de réexport : sa clause ne porte que des noms, des accolades, des virgules, `*` et des espaces —
// jamais `=`, une parenthèse ni un guillemet, ce qui empêche une déclaration `export type X = …` d'avaler l'import qui la suit.
const DECLARATION = /^[ \t]*(import|export)[ \t]+(type[ \t]+)?([\w\s{},*$]+?)[ \t\n]+from[ \t]+['"]([^'"]+)['"]|^[ \t]*import[ \t]+['"]([^'"]+)['"]/gm

/** Les modules que tire un texte source : `[spécificateur]`, sans les imports de type. */
function importsStatiques(source: string): string[] {
  const specs: string[] = []
  for (const m of source.matchAll(DECLARATION)) {
    if (m[5] !== undefined) { specs.push(m[5]); continue }
    if (m[2] !== undefined) continue
    specs.push(m[4])
  }
  return specs
}

type Lecteur = (chemin: string) => string | null

function resoudre(de: string, spec: string, lire: Lecteur): string | null {
  if (!spec.startsWith('.')) return null
  const base = join(dirname(de), spec)
  for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
    if (/\.tsx?$/.test(c) && lire(c) !== null) return c
  }
  return null
}

/** La fermeture des imports statiques depuis `depart`, chaque module avec celui qui l'a tiré (`null` pour le départ). */
function fermeture(depart: string, lire: Lecteur): Map<string, string | null> {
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
function chemin(parent: Map<string, string | null>, cible: string): string[] {
  const etapes: string[] = []
  for (let c: string | null | undefined = cible; c != null; c = parent.get(c)) etapes.unshift(c)
  return etapes
}

/** Les modules lourds que tire le démarrage, chacun avec son chemin. */
function fautes(parent: Map<string, string | null>, lourds: readonly string[], exceptions: Readonly<Record<string, string>>): string[] {
  return lourds.filter((m) => parent.has(m) && !(m in exceptions)).map((m) => chemin(parent, m).join(' → '))
}

const lireLeDepot: Lecteur = (chemin) => {
  const absolu = resolve(RACINE, chemin)
  return existsSync(absolu) && statSync(absolu).isFile() ? readFileSync(absolu, 'utf8') : null
}

describe('le morceau d’entrée ne tire aucun module lourd', () => {
  const parent = fermeture('src/main.tsx', lireLeDepot)

  it('suit le démarrage entier : la coque, la session et chaque feuille (le plancher, contre un garde aveugle)', () => {
    for (const m of ['src/App.tsx', 'src/components/Layout.tsx', 'src/context/AuthContext.tsx', 'src/lib/ongletsDossier.ts', ...FEUILLES]) {
      expect(parent.has(m), m).toBe(true)
    }
    expect(parent.size).toBeGreaterThanOrEqual(60)
    for (const m of [...MODULES_LOURDS, ...FEUILLES]) expect(existsSync(resolve(RACINE, m)), m).toBe(true)
  })

  it('aucun module lourd n’y entre, par aucun chemin (aucune exception)', () => {
    expect(Object.keys(EXCEPTIONS)).toHaveLength(0)
    expect(fautes(parent, MODULES_LOURDS, EXCEPTIONS)).toEqual([])
  })

  it('chaque feuille reste une feuille : aucun import', () => {
    for (const f of FEUILLES) expect(importsStatiques(lireLeDepot(f)!), f).toEqual([])
  })

  it('un import planté dans App.tsx se voit, avec son chemin', () => {
    const plante: Lecteur = (c) => c === 'src/App.tsx'
      ? `${lireLeDepot(c)}\nimport { REFUS_ENREGISTREMENT } from './lib/encaissementsFactures'\n`
      : lireLeDepot(c)
    expect(fautes(fermeture('src/main.tsx', plante), MODULES_LOURDS, EXCEPTIONS))
      .toEqual(['src/main.tsx → src/App.tsx → src/lib/encaissementsFactures.ts'])
  })

  it('un import planté dans une feuille, ou dans un module que la coque lit, se voit aussi', () => {
    const dansLaFeuille: Lecteur = (c) => c === 'src/lib/caisseDrapeau.ts' ? `import { refus } from './caisse'\n${lireLeDepot(c)}` : lireLeDepot(c)
    expect(fautes(fermeture('src/main.tsx', dansLaFeuille), MODULES_LOURDS, EXCEPTIONS)).toEqual([
      expect.stringMatching(/src\/lib\/caisseDrapeau\.ts → src\/lib\/caisse\.ts$/),
    ])
    expect(importsStatiques(dansLaFeuille('src/lib/caisseDrapeau.ts')!)).toEqual(['./caisse'])
    const dansLesOnglets: Lecteur = (c) => c === 'src/lib/ongletsDossier.ts'
      ? lireLeDepot(c)!.replace("from './inventaireDrapeau'", "from './inventaire'")
      : lireLeDepot(c)
    expect(fautes(fermeture('src/main.tsx', dansLesOnglets), MODULES_LOURDS, EXCEPTIONS)).toEqual([
      expect.stringMatching(/src\/lib\/ongletsDossier\.ts → src\/lib\/inventaire\.ts$/),
    ])
  })
})

describe('la lecture des imports', () => {
  const virtuel = (fichiers: Record<string, string>): Lecteur => (c) => fichiers[c] ?? null

  it('compte un import sur plusieurs lignes, un réexport, un import d’effet et `import { type X }`', () => {
    expect(importsStatiques([
      "import {\n  a,\n  b,\n} from './multi'",
      "export { c } from './reexport'",
      "export * from './tout'",
      "import './effet'",
      "import { type T } from './typeEnLigne'",
      "import D, { e } from './defaut'",
    ].join('\n'))).toEqual(['./multi', './reexport', './tout', './effet', './typeEnLigne', './defaut'])
  })

  it('ne compte ni `import type`, ni `export type … from`, ni un import dynamique, ni un commentaire', () => {
    expect(importsStatiques([
      "import type { T } from './type'",
      "export type { U } from './typeReexporte'",
      "const m = () => import('./dynamique')",
      "// import { x } from './commentaire'",
      " * import { y } from './bloc'",
    ].join('\n'))).toEqual([])
  })

  it('une déclaration `export type X = …` n’avale pas le réexport qui la suit', () => {
    expect(importsStatiques("export type X = Y\nexport { a } from './apres'")).toEqual(['./apres'])
    expect(importsStatiques("export const X = 1\nexport { a } from './apres'")).toEqual(['./apres'])
  })

  it('suit les chemins relatifs, ignore les paquets, et nomme le chemin d’une faute', () => {
    const lire = virtuel({
      'src/main.tsx': "import App from './App'\nimport { createRoot } from 'react-dom/client'",
      'src/App.tsx': "import { a } from './lib/feuille'\nimport { b } from './lib/milieu'",
      'src/lib/feuille.ts': 'export const a = 1',
      'src/lib/milieu.ts': "export { c } from './lourd'\nexport const b = 2",
      'src/lib/lourd.ts': 'export const c = 3',
    })
    const p = fermeture('src/main.tsx', lire)
    expect([...p.keys()].sort()).toEqual(['src/App.tsx', 'src/lib/feuille.ts', 'src/lib/lourd.ts', 'src/lib/milieu.ts', 'src/main.tsx'])
    expect(fautes(p, ['src/lib/lourd.ts'], {})).toEqual(['src/main.tsx → src/App.tsx → src/lib/milieu.ts → src/lib/lourd.ts'])
    expect(fautes(p, ['src/lib/lourd.ts'], { 'src/lib/lourd.ts': 'pour l’essai' })).toEqual([])
  })
})
