import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { beforeAll, describe, expect, it } from 'vitest'
import * as module from './empreinteUniqueAuDossier'
import { diagnosticsSepares, executerModule } from '../test/compilationSeparee'

// LA COPIE DU BLOC empreinteUniqueAuDossier DANS receive-email (COURSES-BASE-Q1 (A), 24/12/2026). La réception par e-mail reconnaît
// le refus de la préparée 72 — un 23505 au NOM de l'une de ses deux contraintes, jamais au code seul — par une COPIE du bloc de
// src/lib/empreinteUniqueAuDossier.ts (CLAUDE.md, « Une Edge Function auto-portée duplique du code ») :
//   1. la copie est-elle AU CARACTÈRE PRÈS le bloc de src/lib ?
//   2. le bloc se suffit-il, compilé seul — et le garde voit-il un emprunt ?
//   3. EXÉCUTÉE seule, la copie rend-elle ce que rend le module, sur toute la grille, les deux états de la migration ?
//   4. la fonction ne la redéfinit-elle nulle part ailleurs ?

const MODULE = readFileSync(new URL('./empreinteUniqueAuDossier.ts', import.meta.url), 'utf8')
const RECEPTION = readFileSync(new URL('../../supabase/functions/receive-email/index.ts', import.meta.url), 'utf8')
const DEBUT = '// ── DÉBUT COPIE empreinteUniqueAuDossier '
const FIN = '// ── FIN COPIE empreinteUniqueAuDossier '

function blocDe(source: string, ou: string): string {
  const d = source.indexOf(DEBUT)
  const f = source.indexOf(FIN)
  expect(d, `bornes du bloc introuvables dans ${ou}`).toBeGreaterThan(-1)
  expect(source.indexOf(DEBUT, d + 1), `le bloc est présent deux fois dans ${ou}`).toBe(-1)
  expect(f, `le bloc n'est pas refermé dans ${ou}`).toBeGreaterThan(d)
  return source.slice(d, source.indexOf('\n', f) + 1)
}

const ORIGINE = blocDe(MODULE, 'empreinteUniqueAuDossier.ts')
type Copie = Pick<typeof module, 'estLeDoublonDeLEmpreinte' | 'CONTRAINTE_DES_PIECES' | 'CONTRAINTE_DES_DOCUMENTS'>

const message = (nom: string) => `duplicate key value violates unique constraint "${nom}"`
// Ce que PostgREST rend (relevé sur une réplique le 24/12/2026 : le nom au message, les valeurs au détail), et ce qui lui ressemble.
const ERREURS: unknown[] = [
  null, undefined, '', '23505', 42, [], {},
  { code: '23505', message: message('pieces_empreinte_unique_au_dossier'), details: 'Key (dossier_id, storage_hash)=(d, h) already exists.', hint: null },
  { code: '23505', message: message('documents_divers_empreinte_unique_au_dossier') },
  { code: '23505', message: message('pieces_flux_unique') }, { code: '23505', message: message('pieces_pkey') },
  { code: '23505', message: message('pieces_empreinte_unique_au_dossier_bis') }, { code: '23505', message: 'pieces_empreinte_unique_au_dossier' },
  { code: '23505', details: message('pieces_empreinte_unique_au_dossier') }, { code: '23505' }, { code: 23505, message: message('pieces_empreinte_unique_au_dossier') },
  { code: '23514', message: message('pieces_empreinte_unique_au_dossier') }, { code: '', message: message('pieces_empreinte_unique_au_dossier') },
  { code: '23505', message: ['pieces_empreinte_unique_au_dossier'] },
]
const lire = (m: Copie) => [m.CONTRAINTE_DES_PIECES, m.CONTRAINTE_DES_DOCUMENTS,
  ...[true, false].flatMap((enBase) => ERREURS.map((e) => m.estLeDoublonDeLEmpreinte(e, enBase)))]

describe('la copie du bloc empreinteUniqueAuDossier dans receive-email', () => {
  let compiles: Record<'origine' | 'emprunte', string[]>
  beforeAll(() => {
    compiles = diagnosticsSepares({
      origine: ORIGINE,
      emprunte: ORIGINE.replace('AU_NOM_D_UNE_CONTRAINTE.test(message)', 'auNom(message)'),
    }, {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, strict: true, noEmit: true, noUnusedLocals: true,
      noUnusedParameters: true, lib: ['lib.es2022.d.ts'], types: [],
    })
  }, 60_000)

  it('au caractère près le bloc de src/lib/empreinteUniqueAuDossier.ts', () => {
    expect(blocDe(RECEPTION, 'receive-email')).toBe(ORIGINE)
  })

  it('se compile seul, sans rien emprunter — et le garde voit un emprunt', () => {
    expect(compiles.origine).toEqual([])
    expect(compiles.emprunte.join('\n')).toMatch(/auNom/)
  })

  it('exécutée seule, la copie rend ce que rend le module, sur toute la grille', () => {
    expect(lire(executerModule<Copie>(blocDe(RECEPTION, 'receive-email')))).toEqual(lire(module))
  })

  it('la grille n’est pas aveugle : les deux contraintes reconnues sous la migration, et elles seules ; rien la migration absente', () => {
    const rendus = lire(module).slice(2)
    expect(rendus.slice(0, ERREURS.length).filter((r) => r === true)).toHaveLength(2)
    expect(rendus.slice(ERREURS.length).some((r) => r === true)).toBe(false)
  })

  it('receive-email ne redéfinit rien du bloc hors de lui', () => {
    const horsBloc = RECEPTION.replace(ORIGINE, '')
    for (const nom of ['estLeDoublonDeLEmpreinte', 'CONTRAINTE_DES_PIECES', 'CONTRAINTE_DES_DOCUMENTS', 'AU_NOM_D_UNE_CONTRAINTE']) {
      expect(horsBloc, nom).not.toMatch(new RegExp(`(?:function|const|let|var) ${nom}\\b`))
    }
    expect(horsBloc).not.toMatch(/_empreinte_unique_au_dossier/)
  })
})
