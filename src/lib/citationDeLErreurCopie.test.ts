import { readFileSync, readdirSync } from 'node:fs'
import ts from 'typescript'
import { beforeAll, describe, expect, it } from 'vitest'
import * as module from './citationDeLErreur'
import { citationDeLErreur } from './citationDeLErreur'
import { diagnosticsSepares, executerModule } from '../test/compilationSeparee'

// LA COPIE DU BLOC citationDeLErreur DANS LES EDGE FUNCTIONS (25/12/2026). Les fonctions qui citent une erreur reçue — de la base,
// du stockage, de l'auth, du modèle — le font par une COPIE du bloc de src/lib/citationDeLErreur.ts (CLAUDE.md, « Une Edge Function
// auto-portée duplique du code ») :
//   1. les fonctions qui portent le bloc sont-elles celles qui s'en servent — et chacune le porte-t-elle AU CARACTÈRE PRÈS ?
//   2. le bloc se suffit-il, compilé seul — et le garde voit-il un emprunt ?
//   3. EXÉCUTÉE seule, chaque copie rend-elle ce que rend le module, sur toute la grille ?
//   4. la grille elle-même : jamais un message, une valeur ni un mot d'une autre forme dans ce qui se cite.

const MODULE = readFileSync(new URL('./citationDeLErreur.ts', import.meta.url), 'utf8')
const RACINE = new URL('../../supabase/functions/', import.meta.url)
const DEBUT = '// ── DÉBUT COPIE citationDeLErreur '
const FIN = '// ── FIN COPIE citationDeLErreur '
const TOUTES = readdirSync(RACINE, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()
const SOURCE = Object.fromEntries(TOUTES.map((f) => [f, readFileSync(new URL(`${f}/index.ts`, RACINE), 'utf8')]))
/** Les fonctions qui s'en servent : celles-ci, et elles seules, portent le bloc. */
const FONCTIONS = [
  'agent-comptable', 'evaluer-extraction', 'extract-piece', 'plateforme-agreee', 'proposer-categorie', 'send-email',
  'superpdp-credentials', 'superpdp-emit', 'superpdp-sync',
] as const

function blocDe(source: string, ou: string): string {
  const d = source.indexOf(DEBUT)
  const f = source.indexOf(FIN)
  expect(d, `bornes du bloc introuvables dans ${ou}`).toBeGreaterThan(-1)
  expect(source.indexOf(DEBUT, d + 1), `le bloc est présent deux fois dans ${ou}`).toBe(-1)
  expect(f, `le bloc n'est pas refermé dans ${ou}`).toBeGreaterThan(d)
  return source.slice(d, source.indexOf('\n', f) + 1)
}

const ORIGINE = blocDe(MODULE, 'citationDeLErreur.ts')
type Copie = Pick<typeof module, 'citationDeLErreur'>

const SECRET = 'duplicate key value violates unique constraint "pieces_pkey" — Key (id)=(Quarzbuch Zelintor)'
const ERREURS: unknown[] = [
  null, undefined, '', 'refus', 42, true, [], {}, new Error(SECRET), new TypeError(SECRET), Object.assign(new Error(SECRET), { name: 'AbortError' }),
  { message: SECRET }, { code: '23505', message: SECRET, details: SECRET, hint: SECRET }, { code: 'PGRST116', status: 406, message: SECRET },
  { code: 'validation_failed', status: 400, message: SECRET }, { statusCode: 429, message: SECRET }, { status: 503 }, { status: 99 },
  { status: 600 }, { status: 200.5 }, { code: 'code avec des espaces', message: SECRET }, { code: 'é'.repeat(3) }, { code: 'x'.repeat(41) },
  { code: 57014 }, { name: 'NoSuchKey', message: SECRET }, { name: 'Quarzbuch Zelintor' }, { code: '42501', statusCode: 403 },
]
const lire = (m: Copie) => ERREURS.map((e) => m.citationDeLErreur(e))

describe('la copie du bloc citationDeLErreur dans les Edge Functions', () => {
  let compiles: Record<'origine' | 'emprunte', string[]>
  beforeAll(() => {
    compiles = diagnosticsSepares({
      origine: ORIGINE,
      emprunte: ORIGINE.replace('if (parties.length > 0) return', 'if (parties.length > 0 && trace(parties)) return'),
    }, {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, strict: true, noEmit: true, noUnusedLocals: true,
      noUnusedParameters: true, lib: ['lib.es2022.d.ts'], types: [],
    })
  }, 60_000)

  it('se compile seul, sans rien emprunter — et le garde voit un emprunt', () => {
    expect(compiles.origine).toEqual([])
    expect(compiles.emprunte.join('\n')).toMatch(/trace/)
  })

  it('ne cite jamais un message, ni une valeur : le code, le statut ou le nom, d’une forme fermée', () => {
    const rendus = lire(module)
    for (const r of rendus) {
      expect(r).not.toMatch(/duplicate|Quarzbuch|Zelintor|espaces/)
      expect(r).toMatch(/^(?:aucune erreur rendue|erreur sans code|erreur [A-Za-z0-9_]+|code [A-Za-z0-9_]+(?:, statut \d{3})?|statut \d{3})$/)
    }
    expect(citationDeLErreur({ code: '23505', message: SECRET })).toBe('code 23505')
    expect(citationDeLErreur({ code: 'PGRST116', status: 406 })).toBe('code PGRST116, statut 406')
    expect(citationDeLErreur({ statusCode: 429 })).toBe('statut 429')
    expect(citationDeLErreur(new TypeError(SECRET))).toBe('erreur TypeError')
    expect(citationDeLErreur(new Error(SECRET))).toBe('erreur sans code')
    expect(citationDeLErreur(null)).toBe('aucune erreur rendue')
  })

  it('le portent les fonctions qui s’en servent, et elles seules', () => {
    const porteuses = TOUTES.filter((f) => SOURCE[f].includes(DEBUT))
    expect(porteuses).toEqual([...FONCTIONS])
    for (const f of TOUTES) {
      const horsBloc = SOURCE[f].includes(DEBUT) ? SOURCE[f].replace(blocDe(SOURCE[f], f), '') : SOURCE[f]
      expect(/\bcitationDeLErreur\(/.test(horsBloc), f).toBe(porteuses.includes(f))
      expect(horsBloc, f).not.toMatch(/function citationDeLErreur\b/)
    }
  })

  for (const fonction of FONCTIONS) {
    describe(fonction, () => {
      it('au caractère près le bloc de src/lib/citationDeLErreur.ts', () => {
        expect(blocDe(SOURCE[fonction], fonction)).toBe(ORIGINE)
      })

      it('exécutée seule, la copie rend ce que rend le module, sur toute la grille', () => {
        expect(lire(executerModule<Copie>(blocDe(SOURCE[fonction], fonction)))).toEqual(lire(module))
      })
    })
  }
})
