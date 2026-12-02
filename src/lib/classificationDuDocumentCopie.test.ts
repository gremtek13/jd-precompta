import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { beforeAll, describe, expect, it } from 'vitest'
import * as module from './classificationDuDocument'
import { diagnosticsSepares, executerModule } from '../test/compilationSeparee'

// LA COPIE DU BLOC classificationDuDocument DANS extract-piece (GARD-Q2 (A), 02/12/2026). La classification propre d'un document
// lu — ses marqueurs, son seuil de codes d'opération bancaire, l'ordre de ses essais — vivait dans extract-piece hors de tout
// bloc copié : rien ne gardait que le seuil `occurrencesOperationsBancaires >= 3` fût celui qu'on croyait. Elle vit dans
// src/lib/classificationDuDocument.ts, et la fonction en porte une COPIE, après le bloc `titreDeFacture` dont elle se sert.
// Quatre questions (CLAUDE.md, « Une Edge Function auto-portée duplique du code ») :
//   1. La copie est-elle AU CARACTÈRE PRÈS le bloc de src/lib ?
//   2. Le bloc se suffit-il, compilé seul avec le titre d'une facture ?
//   3. EXÉCUTÉE seule, rend-elle ce que rend le module, sur une grille de textes ?
//   4. La fonction s'en SERT-elle ? Et le garde mord-il — sur le seuil d'abord ?

const MODULE = readFileSync(new URL('./classificationDuDocument.ts', import.meta.url), 'utf8')
const TITRE = readFileSync(new URL('./titreDeFacture.ts', import.meta.url), 'utf8')
const FONCTION = readFileSync(new URL('../../supabase/functions/extract-piece/index.ts', import.meta.url), 'utf8')
const DEBUT = '// ── DÉBUT COPIE classificationDuDocument '
const FIN = '// ── FIN COPIE classificationDuDocument '
const IMPORT = "import { titreDeFacture } from './titreDeFacture'\n\n"

function blocDe(source: string, ou: string): string {
  const d = source.indexOf(DEBUT)
  const f = source.indexOf(FIN)
  expect(d, `bornes du bloc classificationDuDocument introuvables dans ${ou}`).toBeGreaterThan(-1)
  expect(source.indexOf(DEBUT, d + 1), `le bloc classificationDuDocument est présent deux fois dans ${ou}`).toBe(-1)
  expect(f, `le bloc classificationDuDocument n'est pas refermé dans ${ou}`).toBeGreaterThan(d)
  return source.slice(d, source.indexOf('\n', f) + 1)
}

const ORIGINE = blocDe(MODULE, 'classificationDuDocument.ts')
// Le bloc du titre d'une facture, que la classification appelle : le module l'importe, la fonction le porte juste avant.
const BLOC_DU_TITRE = TITRE

type Copie = Pick<typeof module, 'classifieDocument' | 'OCCURRENCES_D_UN_RELEVE'>
const executer = (bloc: string) => executerModule<Copie>(`${BLOC_DU_TITRE}\n${bloc}`)

const COMPILES = {
  origine: `${BLOC_DU_TITRE}\n${ORIGINE}`,
  emprunte: `${BLOC_DU_TITRE}\n${ORIGINE.replace('export const OCCURRENCES_D_UN_RELEVE = 3\n', '')}`,
}

// La grille : des codes d'opération bancaire de zéro à cinq, sous des titres et des marqueurs qui s'opposent — chaque branche
// de la classification, et l'ordre de ses essais.
const OPERATIONS = ['VIR SEPA LOYER', 'PRLV EDF', 'vir sepa honoraires', 'PRLV SEPA URSSAF', 'VIR SEPA RETOUR']
const TETES = [[], ['FACTURE N° 12', 'Total TTC 120,00'], ['Relevé de compte'], ['Solde précédent 1 200,00'],
  ['BORDEREAU DE TELETRANSMISSION'], ['Appel de cotisations URSSAF'], ['Relevé individuel d’activité'], ['Attestation de présence'],
  ['Épargne retraite — relevé annuel de situation'], ['Note d’honoraires', 'Montant 75.00'], ['Prélèvement PRLVX']]

function lire(m: Copie): unknown[] {
  const rendus: unknown[] = [m.OCCURRENCES_D_UN_RELEVE]
  for (const tete of TETES) {
    for (let n = 0; n <= OPERATIONS.length; n++) rendus.push(m.classifieDocument([...tete, ...OPERATIONS.slice(0, n)]))
  }
  return rendus
}

describe('la copie du bloc classificationDuDocument dans extract-piece', () => {
  let compiles: Record<keyof typeof COMPILES, string[]>
  beforeAll(() => {
    compiles = diagnosticsSepares(COMPILES, {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, strict: true, noEmit: true, noUnusedLocals: true,
      noUnusedParameters: true, lib: ['lib.es2022.d.ts'], types: [],
    })
  }, 60_000)

  it('extract-piece : au caractère près le bloc de src/lib/classificationDuDocument.ts', () => {
    expect(blocDe(FONCTION, 'extract-piece')).toBe(ORIGINE)
  })

  it('le module n’a rien hors de ses bornes, sauf l’import du titre d’une facture', () => {
    expect(MODULE).toBe(IMPORT + ORIGINE)
  })

  it('se compile seul avec le titre d’une facture, sans rien emprunter — et le garde voit un emprunt', () => {
    expect(compiles.origine).toEqual([])
    expect(compiles.emprunte.join('\n')).toMatch(/OCCURRENCES_D_UN_RELEVE/)
  })

  it('exécutée seule, la copie rend ce que rend le module, sur toute la grille', () => {
    expect(lire(executer(blocDe(FONCTION, 'extract-piece')))).toEqual(lire(module))
  })

  it('la grille n’est pas aveugle : chaque classe paraît, et le seuil y passe', () => {
    const rendus = lire(module).slice(1)
    for (const classe of ['releve_bancaire', 'cotisation', 'attestation', 'autre', 'facture', 'facture_vente']) expect(rendus, classe).toContain(classe)
    expect(module.classifieDocument(OPERATIONS.slice(0, 2))).toBe('facture')
    expect(module.classifieDocument(OPERATIONS.slice(0, 3))).toBe('releve_bancaire')
  })

  it('extract-piece s’en sert : après le bloc du titre, sans autre copie de ses marqueurs, et l’appel de la lecture le vise', () => {
    const horsBloc = FONCTION.replace(ORIGINE, '')
    for (const nom of ['classifieDocument', 'MARQUEURS_RELEVE_BANCAIRE', 'MARQUEURS_SOLDE', 'MARQUEURS_RELEVE_ACTIVITE',
      'MARQUEURS_SITUATION_EPARGNE', 'MARQUEURS_RECETTE', 'ORGANISMES_SOCIAUX', 'APPEL_OU_ECHEANCIER', 'COTISATIONS_SOCIALES',
      'OCCURRENCES_D_UN_RELEVE', 'ClassificationDocument']) {
      expect(horsBloc, nom).not.toMatch(new RegExp(`(?:function|const|let|var|type) ${nom}\\b`))
    }
    expect(horsBloc).not.toMatch(/occurrencesOperationsBancaires/)
    expect(FONCTION.indexOf(DEBUT)).toBeGreaterThan(FONCTION.indexOf('// ── FIN COPIE titreDeFacture '))
    expect(horsBloc).toMatch(/\bclassifieDocument\(/)
  })

  it('le garde mord : le seuil changé, d’un côté ou de l’autre, se voit — en texte et à l’exécution', () => {
    const copie = blocDe(FONCTION, 'extract-piece')
    for (const seuil of ['2', '4']) {
      const mutee = copie.replace('export const OCCURRENCES_D_UN_RELEVE = 3\n', `export const OCCURRENCES_D_UN_RELEVE = ${seuil}\n`)
      expect(mutee, seuil).not.toBe(ORIGINE)
      expect(lire(executer(mutee)).slice(1), seuil).not.toEqual(lire(module).slice(1))
    }
    const strict = copie.replace('>= OCCURRENCES_D_UN_RELEVE', '> OCCURRENCES_D_UN_RELEVE')
    expect(strict).not.toBe(copie)
    expect(lire(executer(strict))).not.toEqual(lire(module))
    const sansPrlv = copie.replace('/VIR SEPA|PRLV\\b/g', '/VIR SEPA/g')
    expect(sansPrlv).not.toBe(copie)
    expect(lire(executer(sansPrlv))).not.toEqual(lire(module))
  })
})
