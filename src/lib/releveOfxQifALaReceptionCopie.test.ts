import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { beforeAll, describe, expect, it } from 'vitest'
import * as module from './releveOfxQifDuPraticien'
import { diagnosticsSepares, executerModule } from '../test/compilationSeparee'

// LA RECONNAISSANCE D'UN RELEVÉ OFX OU QIF DANS receive-email (PRATOFX-Q2 (A), décision du cabinet du 21/12/2026 : « par la même
// règle (extension et contenu) » que le dépôt du praticien, PRAT-OFX-Q1). La fonction est auto-portée : elle reconnaît un relevé
// par une COPIE de deux blocs, `formatOfxQif` (lib/formatOfxQif.ts, la règle de l'import de l'onglet Banque) et `releveOfxQif`
// (lib/releveOfxQifDuPraticien.ts, l'extension, le début du contenu et le type du dépôt). Une copie qui dériverait rangerait en
// relevé par e-mail ce que « Mes pièces » refuse, ou l'inverse — et l'onglet Banque lirait autrement ce que la réception a rangé.
// Quatre questions, comme bornesDesPiecesCopie.test.ts :
//   1. Chaque copie est-elle AU CARACTÈRE PRÈS le bloc de src/lib ?
//   2. Les deux blocs se suffisent-ils, compilés seuls ?
//   3. EXÉCUTÉS seuls, rendent-ils ce que rend le module, sur une grille de noms et de contenus ?
//   4. La fonction s'en sert-elle pour décider du type, avant le dépôt, et sans lecture ? Et le garde mord-il ?

const FORMAT = readFileSync(new URL('./formatOfxQif.ts', import.meta.url), 'utf8')
const RELEVE = readFileSync(new URL('./releveOfxQifDuPraticien.ts', import.meta.url), 'utf8')
const FONCTION = readFileSync(new URL('../../supabase/functions/receive-email/index.ts', import.meta.url), 'utf8')

function blocDe(source: string, nom: string, ou: string): string {
  const debut = `// ── DÉBUT COPIE ${nom} `
  const fin = `// ── FIN COPIE ${nom} `
  const d = source.indexOf(debut)
  const f = source.indexOf(fin)
  expect(d, `bornes du bloc ${nom} introuvables dans ${ou}`).toBeGreaterThan(-1)
  expect(source.indexOf(debut, d + 1), `le bloc ${nom} est présent deux fois dans ${ou}`).toBe(-1)
  expect(f, `le bloc ${nom} n'est pas refermé dans ${ou}`).toBeGreaterThan(d)
  return source.slice(d, source.indexOf('\n', f) + 1)
}

const ORIGINE_FORMAT = blocDe(FORMAT, 'formatOfxQif', 'formatOfxQif.ts')
const ORIGINE_RELEVE = blocDe(RELEVE, 'releveOfxQif', 'releveOfxQifDuPraticien.ts')
const copieDe = (fonction: string) => blocDe(fonction, 'formatOfxQif', 'receive-email') + blocDe(fonction, 'releveOfxQif', 'receive-email')

type Copie = Pick<typeof module, 'porteLExtensionDUnReleveOfxQif' | 'aLaFormeDUnReleveOfxQif' | 'TYPE_D_UN_RELEVE_OFX_QIF' | 'OCTETS_LUS_POUR_LE_FORMAT'>

const COMPILES = {
  origine: ORIGINE_FORMAT + ORIGINE_RELEVE,
  // Le bloc du relevé sans celui du format : il emprunte `formatOfxQif`, que le garde doit voir.
  emprunte: ORIGINE_RELEVE + 'export {}\n',
}

// ── La grille ─────────────────────────────────────────────────────────────────────────────────────────────────────

const NOMS = [
  'releve.ofx', 'releve.OFX', 'releve.qif', 'RELEVE.QIF', 'releve.ofx.txt', 'releve.txt', 'releve.csv', 'releve', '.ofx', 'a.',
  'releve.qfx', 'releve.xml', 'a.constructor', 'a.__proto__', 'piece-pj-0',
]
const octets = (texte: string) => new TextEncoder().encode(texte)
function utf16(texte: string, boutisme: 'le' | 'be'): Uint8Array {
  const rendu = new Uint8Array(2 + texte.length * 2)
  rendu.set(boutisme === 'le' ? [0xff, 0xfe] : [0xfe, 0xff], 0)
  for (let i = 0; i < texte.length; i += 1) {
    const code = texte.charCodeAt(i)
    rendu.set(boutisme === 'le' ? [code & 0xff, code >> 8] : [code >> 8, code & 0xff], 2 + i * 2)
  }
  return rendu
}
const OFX_SGML = 'OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\n\r\n<OFX></OFX>'
const OFX_XML = '<?xml version="1.0"?>\n<!-- export fictif -->\n<?OFX OFXHEADER="200" VERSION="220"?>\n<OFX></OFX>'
const QIF = '!Type:Bank\nD05/11/2026\nT-12,50\n^\n'
const CONTENUS: Uint8Array[] = [
  octets(OFX_SGML), octets(OFX_XML), octets(QIF), octets(`  \r\n${OFX_SGML}`), new Uint8Array([0xef, 0xbb, 0xbf, ...octets(QIF)]),
  utf16(OFX_SGML, 'le'), utf16(QIF, 'be'), octets('!Account\nNCompte\n^\n'), octets('!Option:AutoSwitch\n'), octets('!Clear:AutoSwitch\n'),
  octets('Date;Libellé;Montant\n02/06/2025;OFXHEADER:100;-1,00'), octets('%PDF-1.7\n'), octets('<?xml version="1.0"?><OFX></OFX>'),
  octets('<!DOCTYPE html><html>OFX</html>'), octets('!Typ:Bank'), octets('OFXHEADER:10'), new Uint8Array(),
  new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), octets(`<?xml version="1.0"?><!--${'x'.repeat(20_000)}--><?OFX?>`),
]

const lire = (m: Copie) => [
  m.TYPE_D_UN_RELEVE_OFX_QIF, m.OCTETS_LUS_POUR_LE_FORMAT,
  ...NOMS.map((nom) => m.porteLExtensionDUnReleveOfxQif(nom)),
  ...CONTENUS.map((c) => m.aLaFormeDUnReleveOfxQif(c.subarray(0, m.OCTETS_LUS_POUR_LE_FORMAT))),
]

describe('la copie des blocs formatOfxQif et releveOfxQif dans receive-email', () => {
  let compiles: Record<keyof typeof COMPILES, string[]>
  beforeAll(() => {
    compiles = diagnosticsSepares(COMPILES, {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, strict: true, noEmit: true, noUnusedLocals: true,
      noUnusedParameters: true, lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'], types: [],
    })
  }, 60_000)

  it('receive-email : chaque bloc au caractère près celui de src/lib', () => {
    expect(blocDe(FONCTION, 'formatOfxQif', 'receive-email')).toBe(ORIGINE_FORMAT)
    expect(blocDe(FONCTION, 'releveOfxQif', 'receive-email')).toBe(ORIGINE_RELEVE)
  })

  it('les blocs commencent et finissent à leurs bornes : rien de ce que les modules importent n’y entre', () => {
    for (const bloc of [ORIGINE_FORMAT, ORIGINE_RELEVE]) expect(bloc).not.toMatch(/^import /m)
  })

  it('se compilent seuls, sans rien emprunter — et le garde voit un emprunt', () => {
    expect(compiles.origine).toEqual([])
    expect(compiles.emprunte.join('\n')).toMatch(/formatOfxQif/)
  })

  it('exécutée seule, la copie rend ce que rend le module, sur toute la grille', () => {
    expect(lire(executerModule<Copie>(copieDe(FONCTION)))).toEqual(lire(module))
  })

  it('la copie exécutée juge une suite de commentaires en temps linéaire (nl-11#1, relecture du 01/01/2027)', () => {
    // Quarante commentaires non suivis de « <?OFX » ne se jugeaient pas en une minute sous le motif d'hier ; deux mille, puis la
    // déclaration, tiennent dans les 16 Kio que lit la réception.
    const copie = executerModule<Copie>(copieDe(FONCTION))
    const octets = (texte: string) => new TextEncoder().encode(texte)
    const debut = performance.now()
    expect(copie.aLaFormeDUnReleveOfxQif(octets('<!--a-->'.repeat(40) + 'x'))).toBe(false)
    const declare = octets('<!--a-->'.repeat(2_000) + '<?OFX OFXHEADER="200"?>')
    expect(declare.length).toBeLessThanOrEqual(copie.OCTETS_LUS_POUR_LE_FORMAT)
    expect(copie.aLaFormeDUnReleveOfxQif(declare)).toBe(true)
    expect(performance.now() - debut).toBeLessThan(1_000)
  })

  it('la grille n’est pas aveugle : des noms et des contenus reconnus, d’autres non', () => {
    const lus = lire(module).slice(2)
    expect(lus.filter((v) => v === true).length).toBeGreaterThanOrEqual(12)
    expect(lus.filter((v) => v === false).length).toBeGreaterThanOrEqual(15)
  })

  it('receive-email s’en sert : le type décidé sur 16 Kio du début, avant le dépôt, le relevé rangé sans lecture', () => {
    const horsBlocs = FONCTION.replace(ORIGINE_FORMAT, '').replace(ORIGINE_RELEVE, '')
    expect(horsBlocs).toContain('  if (porteLExtensionDUnReleveOfxQif(nom) && aLaFormeDUnReleveOfxQif(debut)) return TYPE_D_UN_RELEVE_OFX_QIF\n')
    expect(horsBlocs).toContain('const type = typeDeLaPieceJointe(nomFichier, bytes.subarray(0, OCTETS_LUS_POUR_LE_FORMAT))')
    expect(horsBlocs).toContain('const releveSansLecture = type === "text/csv" || type === TYPE_D_UN_RELEVE_OFX_QIF\n')
    expect(horsBlocs).toContain('      if (!releveSansLecture) {\n')
    expect(horsBlocs).toContain('const classification = releveSansLecture ? "releve_bancaire" : (extraction?.classification ?? "facture")')
    // Ni une règle à elle (une extension en dur, un en-tête cherché à la main) hors des blocs.
    for (const nom of ['formatOfxQif', 'porteLExtensionDUnReleveOfxQif', 'aLaFormeDUnReleveOfxQif', 'texteDuDebut', 'EXTENSIONS_D_UN_RELEVE_OFX_QIF']) {
      expect(horsBlocs, nom).not.toMatch(new RegExp(`(?:function|const|let|var) ${nom}\\b`))
    }
    expect(horsBlocs).not.toMatch(/OFXHEADER|\.ofx"|'ofx'|"ofx"|\.qif"|'qif'|"qif"/)
    // Le type décidé avant le dépôt, le choix de la lecture avant l'appel d'extract-piece.
    const depot = horsBlocs.indexOf('.upload(path')
    expect(horsBlocs.indexOf('typeDeLaPieceJointe(nomFichier')).toBeLessThan(depot)
    expect(horsBlocs.indexOf('const releveSansLecture')).toBeLessThan(horsBlocs.indexOf('lecture = await classifierEtExtraire('))
  })

  it('le garde mord : un caractère changé dans une copie, une extension de plus, un en-tête de moins, se voient — en texte et à l’exécution', () => {
    const qfx = FONCTION.replace("new Set(['ofx', 'qif'])", "new Set(['ofx', 'qif', 'qfx'])")
    expect(qfx).not.toBe(FONCTION)
    expect(blocDe(qfx, 'releveOfxQif', 'receive-email')).not.toBe(ORIGINE_RELEVE)
    expect(lire(executerModule<Copie>(copieDe(qfx)))).not.toEqual(lire(module))
    const sansQif = FONCTION.replace("if (/^!(Type|Account|Option|Clear)\\b/i.test(t)) return 'qif'\n", '')
    expect(sansQif).not.toBe(FONCTION)
    expect(lire(executerModule<Copie>(copieDe(sansQif)))).not.toEqual(lire(module))
    const borne = FONCTION.replace('export const OCTETS_LUS_POUR_LE_FORMAT = 16 * 1024', 'export const OCTETS_LUS_POUR_LE_FORMAT = 16')
    expect(borne).not.toBe(FONCTION)
    expect(lire(executerModule<Copie>(copieDe(borne)))).not.toEqual(lire(module))
    const xml = FONCTION.replace("export const TYPE_D_UN_RELEVE_OFX_QIF = 'text/plain'", "export const TYPE_D_UN_RELEVE_OFX_QIF = 'application/xml'")
    expect(xml).not.toBe(FONCTION)
    expect(lire(executerModule<Copie>(copieDe(xml)))).not.toEqual(lire(module))
  })
})
