import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { beforeAll, describe, expect, it } from 'vitest'
import * as module from './refusDeLaReservation'
import { REFUS_DE_LA_GARDE_DES_TRANSMISSIONS } from './refusDeLaReservation'
import { diagnosticsSepares, executerModule } from '../test/compilationSeparee'

// LA COPIE DU BLOC refusDeLaReservation DANS superpdp-emit ET plateforme-agreee (25/12/2026). Les deux fonctions qui réservent une
// transmission disent le refus de la garde de sa table par une COPIE du bloc de src/lib/refusDeLaReservation.ts (CLAUDE.md, « Une
// Edge Function auto-portée duplique du code ») :
//   1. chaque copie est-elle AU CARACTÈRE PRÈS le bloc de src/lib ?
//   2. le bloc se suffit-il, compilé seul — et le garde voit-il un emprunt ?
//   3. EXÉCUTÉE seule, chaque copie rend-elle ce que rend le module, sur toute la grille ?
//   4. la fonction s'en SERT-elle à sa réservation, et ne rend-elle plus nulle part le message de la base qui la refuse ?

const MODULE = readFileSync(new URL('./refusDeLaReservation.ts', import.meta.url), 'utf8')
const FONCTIONS = ['superpdp-emit', 'plateforme-agreee'] as const
const SOURCE = Object.fromEntries(FONCTIONS.map((f) => [f, readFileSync(new URL(`../../supabase/functions/${f}/index.ts`, import.meta.url), 'utf8')]))
const DEBUT = '// ── DÉBUT COPIE refusDeLaReservation '
const FIN = '// ── FIN COPIE refusDeLaReservation '

function blocDe(source: string, ou: string): string {
  const d = source.indexOf(DEBUT)
  const f = source.indexOf(FIN)
  expect(d, `bornes du bloc introuvables dans ${ou}`).toBeGreaterThan(-1)
  expect(source.indexOf(DEBUT, d + 1), `le bloc est présent deux fois dans ${ou}`).toBe(-1)
  expect(f, `le bloc n'est pas refermé dans ${ou}`).toBeGreaterThan(d)
  return source.slice(d, source.indexOf('\n', f) + 1)
}

const ORIGINE = blocDe(MODULE, 'refusDeLaReservation.ts')
type Copie = Pick<typeof module, 'refusDeLaReservation' | 'REFUS_DE_LA_GARDE_DES_TRANSMISSIONS'>

const ERREURS: unknown[] = [
  null, undefined, '', '23514', 42, [], {},
  ...REFUS_DE_LA_GARDE_DES_TRANSMISSIONS.flatMap(({ raison }) => [
    { code: '23514', message: raison, details: null, hint: null }, { code: '23514', message: raison.toUpperCase() },
    { code: 'P0001', message: raison }, { code: 23514, message: raison }, { code: '23514', details: raison },
  ]),
  { code: '23514', message: 'new row violates check constraint "transmissions_factures_hote"' },
  { code: '23503', message: 'insert or update violates foreign key constraint' }, { code: '57014', message: 'canceling statement' },
  { code: 'abc', message: 'x' }, { message: 'Failed to fetch' },
]
const lire = (m: Copie) => [m.REFUS_DE_LA_GARDE_DES_TRANSMISSIONS, ...ERREURS.map((e) => m.refusDeLaReservation(e))]

describe('la copie du bloc refusDeLaReservation dans les deux fonctions qui réservent une transmission', () => {
  let compiles: Record<'origine' | 'emprunte', string[]>
  beforeAll(() => {
    compiles = diagnosticsSepares({
      origine: ORIGINE,
      emprunte: ORIGINE.replace('if (connu) return', 'if (connu && trace(connu)) return'),
    }, {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, strict: true, noEmit: true, noUnusedLocals: true,
      noUnusedParameters: true, lib: ['lib.es2022.d.ts'], types: [],
    })
  }, 60_000)

  it('se compile seul, sans rien emprunter — et le garde voit un emprunt', () => {
    expect(compiles.origine).toEqual([])
    expect(compiles.emprunte.join('\n')).toMatch(/trace/)
  })

  it('la grille n’est pas aveugle : les quatre refus connus en 409, et eux seuls', () => {
    const rendus = lire(module).slice(1) as { statut: number }[]
    expect(rendus.filter((r) => r.statut === 409)).toHaveLength(4)
  })

  for (const fonction of FONCTIONS) {
    describe(fonction, () => {
      it('au caractère près le bloc de src/lib/refusDeLaReservation.ts', () => {
        expect(blocDe(SOURCE[fonction], fonction)).toBe(ORIGINE)
      })

      it('exécutée seule, la copie rend ce que rend le module, sur toute la grille', () => {
        expect(lire(executerModule<Copie>(blocDe(SOURCE[fonction], fonction)))).toEqual(lire(module))
      })

      it('la réservation passe par le bloc, et plus rien ne rend le message de la base qui la refuse', () => {
        const horsBloc = SOURCE[fonction].replace(ORIGINE, '')
        for (const nom of ['refusDeLaReservation', 'REFUS_DE_LA_GARDE_DES_TRANSMISSIONS']) {
          expect(horsBloc, nom).not.toMatch(new RegExp(`(?:function|const|let|var) ${nom}\\b`))
        }
        expect(horsBloc.match(/refusDeLaReservation\(erreurReservation\)/g) ?? []).toHaveLength(1)
        expect(horsBloc).not.toMatch(/erreurReservation\??\.message/)
        expect(horsBloc).not.toMatch(/pas pu être réservée/)
      })
    })
  }
})
