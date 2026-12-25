import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { beforeAll, describe, expect, it } from 'vitest'
import * as module from './sectionAssuranceMaladie'
import { diagnosticsSepares, executerModule } from '../test/compilationSeparee'

// LA COPIE DU BLOC sectionAssuranceMaladie DANS agent-comptable (PATIENT-Q3 (A), 02/12/2026). L'assistant est auto-porté : il
// juge qu'un dossier est de SANTÉ — une pièce « autre » et l'écriture d'un crédit qui cite une pièce ne nomment alors plus
// personne au modèle — par une COPIE de la règle de la section de l'assurance maladie (src/lib/sectionAssuranceMaladie.ts), celle
// que les écrans appliquent. Une copie qui dériverait tiendrait pour un dossier ordinaire le dossier qu'un écran dit de santé.
// Quatre questions (CLAUDE.md, « Une Edge Function auto-portée duplique du code ») :
//   1. La copie est-elle AU CARACTÈRE PRÈS le bloc de src/lib ?
//   2. Le bloc se suffit-il, compilé seul ?
//   3. EXÉCUTÉE seule, rend-elle ce que rend le module, sur une grille de codes et de comptes ?
//   4. La fonction s'en SERT-elle, avant le premier outil ? Et le garde mord-il ?

const MODULE = readFileSync(new URL('./sectionAssuranceMaladie.ts', import.meta.url), 'utf8')
const FONCTION = readFileSync(new URL('../../supabase/functions/agent-comptable/index.ts', import.meta.url), 'utf8')
const DEBUT = '// ── DÉBUT COPIE sectionAssuranceMaladie '
const FIN = '// ── FIN COPIE sectionAssuranceMaladie '

function blocDe(source: string, ou: string): string {
  const d = source.indexOf(DEBUT)
  const f = source.indexOf(FIN)
  expect(d, `bornes du bloc sectionAssuranceMaladie introuvables dans ${ou}`).toBeGreaterThan(-1)
  expect(source.indexOf(DEBUT, d + 1), `le bloc sectionAssuranceMaladie est présent deux fois dans ${ou}`).toBe(-1)
  expect(f, `le bloc sectionAssuranceMaladie n'est pas refermé dans ${ou}`).toBeGreaterThan(d)
  return source.slice(d, source.indexOf('\n', f) + 1)
}

const ORIGINE = blocDe(MODULE, 'sectionAssuranceMaladie.ts')

type Copie = Pick<typeof module, 'sectionAssuranceMaladie' | 'codeNafLu' | 'importsDesComptes' | 'dossierDeSanteAuModele'
  | 'CODES_HORS_DE_LA_DIVISION' | 'DIVISION_DE_LA_SANTE'>

const COMPILES = {
  origine: ORIGINE,
  emprunte: ORIGINE.replace('const FORME_DU_CODE = /^(\\d{2})\\.?(\\d{2})([A-Z])$/\n', ''),
}

// La grille : des codes de santé, de la liste fermée, voisins, mal formés, absents, pas lus ; des comptes d'imports lus,
// nuls, refusés, non annoncés.
const CODES: (string | null | undefined)[] = ['86.23Z', '8690D', ' 86.10z ', '47.73Z', '47.74Z', '47.78A', '49.32Z', '47.78B',
  '49.31Z', '62.01Z', '85.59A', '69.20Z', '7112b', '86.2', 'santé', '', '   ', null, undefined]
const ERREUR = { message: 'refusé' }
const COMPTES: { count: number | null; error: unknown }[][] = [
  [], [{ count: 0, error: null }], [{ count: 0, error: null }, { count: 0, error: null }], [{ count: 2, error: null }, { count: 0, error: null }],
  [{ count: 0, error: null }, { count: 1, error: null }], [{ count: null, error: null }, { count: 0, error: null }],
  [{ count: 0, error: ERREUR }, { count: 0, error: null }], [{ count: 3, error: ERREUR }, { count: 0, error: null }],
  [{ count: 1, error: null }, { count: null, error: ERREUR }],
]

function lire(m: Copie): unknown[] {
  const rendus: unknown[] = [m.CODES_HORS_DE_LA_DIVISION, m.DIVISION_DE_LA_SANTE]
  for (const comptes of COMPTES) {
    const imports = m.importsDesComptes(comptes)
    rendus.push(imports)
    for (const code of CODES) {
      rendus.push(code === undefined ? null : m.codeNafLu(code ?? ''), m.sectionAssuranceMaladie(code, imports), m.dossierDeSanteAuModele(code, imports))
    }
  }
  return rendus
}

describe('la copie du bloc sectionAssuranceMaladie dans agent-comptable', () => {
  let compiles: Record<keyof typeof COMPILES, string[]>
  beforeAll(() => {
    compiles = diagnosticsSepares(COMPILES, {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, strict: true, noEmit: true, noUnusedLocals: true,
      noUnusedParameters: true, lib: ['lib.es2022.d.ts'], types: [],
    })
  }, 60_000)

  it('agent-comptable : au caractère près le bloc de src/lib/sectionAssuranceMaladie.ts', () => {
    expect(blocDe(FONCTION, 'agent-comptable')).toBe(ORIGINE)
  })

  it('se compile seul, sans rien emprunter — et le garde voit un emprunt', () => {
    expect(compiles.origine).toEqual([])
    expect(compiles.emprunte.join('\n')).toMatch(/FORME_DU_CODE/)
  })

  it('exécutée seule, la copie rend ce que rend le module, sur toute la grille', () => {
    expect(lire(executerModule<Copie>(blocDe(FONCTION, 'agent-comptable')))).toEqual(lire(module))
  })

  it('la grille n’est pas aveugle : des dossiers de santé, d’autres qui ne le sont pas, les trois états des imports', () => {
    const rendus = lire(module)
    expect(rendus.filter((r) => r === true).length).toBeGreaterThan(40)
    expect(rendus.filter((r) => r === false).length).toBeGreaterThan(10)
    for (const etat of ['aucun', 'au-moins-un', 'inconnu']) expect(rendus, etat).toContain(etat)
  })

  it('agent-comptable s’en sert : le code NAF lu avec le dossier, les deux imports comptés, le dossier de santé au contexte des outils', () => {
    const horsBloc = FONCTION.replace(ORIGINE, '')
    for (const nom of ['sectionAssuranceMaladie', 'codeNafLu', 'importsDesComptes', 'dossierDeSanteAuModele', 'regleDuCode']) {
      expect(horsBloc, nom).not.toMatch(new RegExp(`(?:function|const|let|var) ${nom}\\b`))
    }
    expect(horsBloc).toMatch(/\.from\("dossiers"\)\s*\.select\("[^"]*\bcode_naf\b[^"]*"\)/)
    expect(horsBloc).toContain('admin.from("imports_assurance_maladie").select("id", { count: "exact", head: true }).eq("dossier_id", dossierId)')
    expect(horsBloc).toContain('admin.from("imports_factures_assurance_maladie").select("id", { count: "exact", head: true }).eq("dossier_id", dossierId)')
    expect(horsBloc.split('const sante = dossierDeSanteAuModele(dossierRow.code_naf, importsDesComptes(comptesDesImports))').length - 1).toBe(1)
    // Lu avant le premier outil, et passé à leur contexte.
    expect(horsBloc.indexOf('const sante = ')).toBeLessThan(horsBloc.indexOf('const ctx: OutilContexte = {'))
    expect(horsBloc).toMatch(/const ctx: OutilContexte = \{[\s\S]*?\n {4}sante,\n[\s\S]*?\n {2}\}/)
  })

  it('le garde mord : le côté fermé retiré, ou un code de la liste oublié, se voit — en texte et à l’exécution', () => {
    const copie = blocDe(FONCTION, 'agent-comptable')
    const ouvert = copie.replace(".offerte || imports === 'inconnu'", '.offerte')
    expect(ouvert).not.toBe(copie)
    expect(lire(executerModule<Copie>(ouvert))).not.toEqual(lire(module))
    const sansTaxi = copie.replace(", '49.32Z']", ']')
    expect(sansTaxi).not.toBe(copie)
    expect(lire(executerModule<Copie>(sansTaxi))).not.toEqual(lire(module))
    const refusCompte = copie.replace('c.error == null && c.count === 0', 'c.count === 0')
    expect(refusCompte).not.toBe(copie)
    expect(lire(executerModule<Copie>(refusCompte))).not.toEqual(lire(module))
  })
})

// LA MÊME COPIE DANS proposer-categorie (PATIENT-CAT-Q1 (A), préparée le 24/12/2026 derrière `REFUS_DES_PIECES_AUTRES_EN_SANTE`,
// levée le 25/12/2026) : la fonction juge par elle qu'une pièce « autre » est d'un dossier de santé, au côté fermé de l'assistant. Les mêmes
// questions : au caractère près, exécutée seule contre le module, et servie par la fonction sans rien redéfinir hors du bloc (le
// refus lui-même se joue en HTTP, edgeRefusDesPiecesAutresEnSante.test.ts).
describe('la copie du bloc sectionAssuranceMaladie dans proposer-categorie', () => {
  const PROPOSER = readFileSync(new URL('../../supabase/functions/proposer-categorie/index.ts', import.meta.url), 'utf8')

  it('au caractère près le bloc de src/lib/sectionAssuranceMaladie.ts', () => {
    expect(blocDe(PROPOSER, 'proposer-categorie')).toBe(ORIGINE)
  })

  it('exécutée seule, la copie rend ce que rend le module, sur toute la grille ; un côté fermé retiré se voit', () => {
    const copie = blocDe(PROPOSER, 'proposer-categorie')
    expect(lire(executerModule<Copie>(copie))).toEqual(lire(module))
    const ouvert = copie.replace(".offerte || imports === 'inconnu'", '.offerte')
    expect(ouvert).not.toBe(copie)
    expect(lire(executerModule<Copie>(ouvert))).not.toEqual(lire(module))
  })

  it('proposer-categorie s’en sert, sans rien redéfinir hors du bloc : le code NAF et les deux imports au jeton de l’appelant', () => {
    const horsBloc = PROPOSER.replace(ORIGINE, '')
    for (const nom of ['sectionAssuranceMaladie', 'codeNafLu', 'importsDesComptes', 'dossierDeSanteAuModele', 'regleDuCode']) {
      expect(horsBloc, nom).not.toMatch(new RegExp(`(?:function|const|let|var) ${nom}\\b`))
    }
    expect(horsBloc).toContain('supabaseAsCaller.from("imports_assurance_maladie").select("id", { count: "exact", head: true }).eq("dossier_id", piece.dossier_id)')
    expect(horsBloc).toContain('supabaseAsCaller.from("imports_factures_assurance_maladie").select("id", { count: "exact", head: true }).eq("dossier_id", piece.dossier_id)')
    expect(horsBloc.split('dossierDeSanteAuModele(codeNaf, importsDesComptes(comptesDesImports))').length - 1).toBe(1)
  })
})
