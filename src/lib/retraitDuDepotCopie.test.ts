import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { beforeAll, describe, expect, it } from 'vitest'
import * as module from './retraitDuDepot'
import { diagnosticsSepares, executerModule } from '../test/compilationSeparee'

// LA COPIE DU BLOC retraitDuDepot DANS receive-email ET plateforme-agreee (DEPOT-EDGE-Q1 (A), 01/12/2026, tranchée en autonomie
// sur la recommandation, à la demande du cabinet du 30/11/2026). Les écrans ne retirent un fichier déposé que sur un REFUS rendu
// par la base, et vérifient le retrait sur ce que le stockage rend retiré (lib/stockage.ts) ; les deux fonctions qui déposent
// une pièce, auto-portées, suivent la même règle par une COPIE du bloc de src/lib/retraitDuDepot.ts. Quatre questions (CLAUDE.md,
// « Une Edge Function auto-portée duplique du code ») :
//   1. Chaque copie est-elle AU CARACTÈRE PRÈS le bloc de src/lib ?
//   2. Le bloc se suffit-il, compilé seul ?
//   3. EXÉCUTÉE seule, chaque copie rend-elle ce que rend le module, sur toute la grille ?
//   4. Chaque fonction s'en SERT-elle — le refus jugé avant tout retrait, le retrait lu —, sans garder l'ancienne règle ? Et le
//      garde mord-il ?

const MODULE = readFileSync(new URL('./retraitDuDepot.ts', import.meta.url), 'utf8')
const FONCTIONS = ['receive-email', 'plateforme-agreee', 'superpdp-sync'] as const // superpdp-sync : SPDP-Q2 (A), 14/12/2026
const SOURCES = Object.fromEntries(FONCTIONS.map((f) => [
  f, readFileSync(new URL(`../../supabase/functions/${f}/index.ts`, import.meta.url), 'utf8'),
])) as Record<(typeof FONCTIONS)[number], string>
const DEBUT = '// ── DÉBUT COPIE retraitDuDepot '
const FIN = '// ── FIN COPIE retraitDuDepot '

function blocDe(source: string, ou: string): string {
  const d = source.indexOf(DEBUT)
  const f = source.indexOf(FIN)
  expect(d, `bornes du bloc retraitDuDepot introuvables dans ${ou}`).toBeGreaterThan(-1)
  expect(source.indexOf(DEBUT, d + 1), `le bloc retraitDuDepot est présent deux fois dans ${ou}`).toBe(-1)
  expect(f, `le bloc retraitDuDepot n'est pas refermé dans ${ou}`).toBeGreaterThan(d)
  return source.slice(d, source.indexOf('\n', f) + 1)
}

const ORIGINE = blocDe(MODULE, 'retraitDuDepot.ts')

type Copie = Pick<typeof module, 'refusRenduParLaBase' | 'nomsRendusRetires' | 'cheminsRetires'>

const COMPILES = {
  origine: ORIGINE,
  emprunte: ORIGINE.replace("return typeof code === 'string' && code.trim() !== ''", 'return codeLisible(code)'),
}

// ── La grille ───────────────────────────────────────────────────────────────────────────────────────────────────────

// Les erreurs : celles que PostgREST rend (un code), celle que supabase-js rend d'une coupure (un code VIDE), et ce qui n'est
// pas une réponse de la base.
const ERREURS: unknown[] = [
  null, undefined, '', '42501', 42, true, [], {},
  { code: '42501', message: 'refusé' }, { code: 'P0001', message: 'refus' }, { code: '23505', message: 'duplicate key value violates unique constraint "pieces_flux_unique"' },
  { code: '23514' }, { code: 'PGRST116' }, { code: '' }, { code: '  ' }, { code: null }, { code: 42 }, { code: ['42501'] },
  { message: 'TypeError: fetch failed', details: 'connexion réinitialisée', hint: '', code: '' }, { message: 'délai dépassé' },
  new Error('fetch failed'), Object.assign(new Error('refus'), { code: '42501' }),
]

// Les réponses d'un retrait : la liste des objets supprimés (sous leur nom entier), vide, en partie, d'une autre forme.
const DONNEES: unknown[] = [
  null, undefined, 'd1/a.pdf', 42, {}, [], [null], [42], ['d1/a.pdf'], [{}], [{ name: 42 }],
  [{ name: 'd1/a.pdf' }], [{ name: 'd1/b.pdf' }], [{ name: 'd1/a.pdf' }, { name: 'd1/b.pdf' }], [{ name: 'a.pdf' }],
  [{ name: 'd1/a.pdf', id: 'objet-1', bucket_id: 'pieces' }], [null, { name: 'd1/b.pdf' }, 'd1/a.pdf'],
]

const DEMANDES: string[][] = [[], ['d1/a.pdf'], ['d1/a.pdf', 'd1/b.pdf'], ['d1/b.pdf', 'd1/a.pdf', 'd1/c.pdf']]

function lire(m: Copie): unknown[] {
  const rendus: unknown[] = ERREURS.map((e) => m.refusRenduParLaBase(e))
  for (const donnees of DONNEES) {
    const noms = m.nomsRendusRetires(donnees)
    rendus.push(noms)
    for (const demandes of DEMANDES) rendus.push(m.cheminsRetires(demandes, noms))
  }
  return rendus
}

describe('la copie du bloc retraitDuDepot dans receive-email, plateforme-agreee et superpdp-sync', () => {
  let compiles: Record<keyof typeof COMPILES, string[]>
  beforeAll(() => {
    compiles = diagnosticsSepares(COMPILES, {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, strict: true, noEmit: true, noUnusedLocals: true,
      noUnusedParameters: true, lib: ['lib.es2022.d.ts'], types: [],
    })
  }, 60_000)

  it.each(FONCTIONS)('%s : au caractère près le bloc de src/lib/retraitDuDepot.ts', (fonction) => {
    expect(blocDe(SOURCES[fonction], fonction)).toBe(ORIGINE)
  })

  it('le bloc commence et finit à ses bornes : le module n’importe rien', () => {
    expect(ORIGINE.startsWith(DEBUT)).toBe(true)
    expect(MODULE).not.toMatch(/^import /m)
  })

  it('se compile seul, sans rien emprunter — et le garde voit un emprunt', () => {
    expect(compiles.origine).toEqual([])
    expect(compiles.emprunte.join('\n')).toMatch(/codeLisible/)
  })

  it.each(FONCTIONS)('%s : exécutée seule, la copie rend ce que rend le module, sur toute la grille', (fonction) => {
    expect(lire(executerModule<Copie>(blocDe(SOURCES[fonction], fonction)))).toEqual(lire(module))
  })

  it('la grille n’est pas aveugle : un refus et une coupure, un retrait lu, un retrait vide, une réponse illisible', () => {
    expect(module.refusRenduParLaBase({ code: '42501' })).toBe(true)
    expect(module.refusRenduParLaBase({ message: 'TypeError: fetch failed', code: '' })).toBe(false)
    expect(module.refusRenduParLaBase(null)).toBe(false)
    expect(module.cheminsRetires(['d1/a.pdf', 'd1/b.pdf'], module.nomsRendusRetires([{ name: 'd1/a.pdf' }]))).toEqual(['d1/a.pdf'])
    expect(module.cheminsRetires(['d1/a.pdf'], module.nomsRendusRetires([]))).toEqual([])
    expect(module.nomsRendusRetires({ name: 'd1/a.pdf' })).toBeNull()
    expect(module.cheminsRetires(['d1/a.pdf'], null)).toEqual([])
    const lus = lire(module)
    expect(lus.slice(0, ERREURS.length).filter((r) => r === true).length).toBe(6)
  })

  it('les trois fonctions s’en servent : le refus jugé avant tout retrait, le retrait lu, et plus rien de l’ancienne règle', () => {
    const horsBloc = Object.fromEntries(FONCTIONS.map((f) => [f, SOURCES[f].replace(ORIGINE, '')])) as Record<(typeof FONCTIONS)[number], string>
    for (const f of FONCTIONS) {
      for (const nom of ['refusRenduParLaBase', 'nomsRendusRetires', 'cheminsRetires']) {
        expect(horsBloc[f], `${f} : ${nom} redéfini`).not.toMatch(new RegExp(`(?:function|const|let|var) ${nom}\\b`))
      }
      // Un seul retrait du seau des pièces, dans l'aide qui le vérifie.
      expect(horsBloc[f].match(/\.remove\(/g)?.length, f).toBe(1)
      expect(horsBloc[f], f).toMatch(/cheminsRetires\(\[?chemins?\]?, nomsRendusRetires\(data\)\)/)
    }
    // receive-email : le retrait n'est tenté que sous le refus rendu ; l'ancienne compensation sur toute erreur a disparu.
    expect(horsBloc['receive-email']).toMatch(/if \(refusRenduParLaBase\(insertError\)\) \{\n\s+const resultat = await retirerLeFichierDepose\(supabase, path\)/)
    // Et sous le dépôt sans réponse (seconde relecture adverse du 19/12/2026) : avant toute insertion, aucune ligne ne peut désigner
    // le fichier que le stockage a peut-être écrit — le retrait ne laisse aucune pièce sans fichier.
    expect(horsBloc['receive-email']).toMatch(/if \(echecPassagerDuStockage\(uploadError\)\) \{\n(?:\s+\/\/[^\n]*\n)+\s+const resultat = await retirerLeFichierDepose\(supabase, path\)/)
    expect(horsBloc['receive-email'].indexOf('retirerLeFichierDepose(supabase, path)')).toBeLessThan(horsBloc['receive-email'].indexOf('.from("pieces").insert('))
    // Et sous le doublon que la base a vu (COURSES-BASE-Q1 (A), la préparée 72) : un 23505 à son nom, un refus rendu par définition.
    expect(horsBloc['receive-email']).toMatch(/if \(estLeDoublonDeLEmpreinte\(insertError, EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE\)\) \{\n\s+const resultat = await retirerLeFichierDepose\(supabase, path\)/)
    expect(horsBloc['receive-email'].match(/retirerLeFichierDepose\(/g)?.length).toBe(4)
    expect(horsBloc['receive-email']).not.toMatch(/error: erreurRetrait/)
    // plateforme-agreee : sans réponse de la base, la réponse part avant tout retrait.
    const apresLInsertion = horsBloc['plateforme-agreee'].slice(horsBloc['plateforme-agreee'].indexOf('if (erreurPiece || !piece) {'))
    expect(apresLInsertion.indexOf('if (!refusRenduParLaBase(erreurPiece)) {')).toBeGreaterThan(-1)
    expect(apresLInsertion.indexOf('if (!refusRenduParLaBase(erreurPiece)) {')).toBeLessThan(apresLInsertion.indexOf('retirerDeposes('))
    // superpdp-sync (SPDP-Q2 (A)) : sans réponse de la base, le résumé reste ; le retrait ne vient qu'après le refus rendu, et
    // le dépôt n'écrase plus rien.
    const sync = horsBloc['superpdp-sync'].slice(horsBloc['superpdp-sync'].indexOf('if (insertError) {'))
    expect(sync.indexOf('if (!refusRenduParLaBase(insertError)) {')).toBeGreaterThan(-1)
    expect(sync.indexOf('if (!refusRenduParLaBase(insertError)) {')).toBeLessThan(sync.indexOf('retirerLeResume(admin, path)'))
    expect(horsBloc['superpdp-sync'].match(/retirerLeResume\(/g)?.length).toBe(2)
    expect(horsBloc['superpdp-sync']).not.toMatch(/upsert: true/)
    expect(horsBloc['superpdp-sync']).not.toMatch(/insertError\.message|uploadError\.message/)
  })

  it('le garde mord : une copie qui tiendrait une coupure pour un refus, ou un retrait sans erreur pour un retrait, se voit', () => {
    const copie = blocDe(SOURCES['receive-email'], 'receive-email')
    const touteErreur = copie.replace("return typeof code === 'string' && code.trim() !== ''", 'return true')
    expect(touteErreur).not.toBe(copie)
    expect(lire(executerModule<Copie>(touteErreur))).not.toEqual(lire(module))
    const suppose = copie.replace('return demandes.filter((c) => rendus.includes(c))', 'return [...demandes]')
    expect(suppose).not.toBe(copie)
    expect(lire(executerModule<Copie>(suppose))).not.toEqual(lire(module))
  })
})
