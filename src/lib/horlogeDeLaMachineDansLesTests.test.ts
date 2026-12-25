import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it, beforeAll } from 'vitest'

// UN TEST NE TIRE PAS L'ANNÉE, LE MOIS NI LE JOUR DE L'HORLOGE DE LA MACHINE (24/12/2026).
//
// L'application compte au jour de PARIS (`lib/format.ts` : `aujourdHuiAParis`, `anneeEtMoisEcoules` ; `lib/jourDeParis.ts`), et
// `datesUtc.test.ts` le garde dans les sources. Mais il écarte les tests et `src/test/` : un test qui posait son jeu d'essai sur
// `new Date().getFullYear()` lisait l'année de la MACHINE, dans son fuseau. Le 24/12/2026, la suite rejouée sous `faketime` au
// 31/12/2026 à 23 h 30 en UTC (déjà le 01/01/2027 à Paris, l'heure où la CI en deux fuseaux tourne encore sous 2026) a rendu
// 39 cas rouges dans six fichiers d'écran, puis deux autres fichiers en portaient encore, verts aux dates jouées seulement.
//
// CE QUE LE SCANNER REGARDE : une lecture civile de « maintenant » — `new Date()` sans argument, ou `new Date(Date.now() …)` —
// par un accesseur LOCAL (`getFullYear`, `getMonth`, `getDate`, `getDay`), par une troncature de `toISOString()` à dix
// caractères (le jour UTC, pas celui de Paris), ou par `toLocale…String` sans `timeZone` ; directement sur l'expression, ou sur
// un nom qui la reçoit (`const d = new Date()` puis `d.getFullYear()`). Il part de TOUS les fichiers de test de `src/` et de
// toutes les fabriques de `src/test/`. Il LIT L'EXPRESSION : un lexeur retire les commentaires et le texte des chaînes (en
// gardant le code des `${…}`), parce que ces tests citent la forme fautive en toutes lettres pour en planter le défaut ailleurs
// — et une expression coupée sur plusieurs lignes reste vue.
//
// LA FORME PERMISE : le jour de Paris par les fonctions du dépôt, une date fixe, ou une horloge figée nommée en exception.
// Une lecture innocente (sous `vi.setSystemTime`, ou UTC de bout en bout) est une exception nommée par FICHIER, avec sa raison
// ET son nombre : une de plus est une rechute, une de moins une raison morte. Une horloge figée ne dispense jamais un fichier
// en bloc : un fichier qui fige l'horloge dans un `describe` peut lire la vraie dans le suivant.
const LECTURES_ADMISES: Record<string, { nombre: number; raison: string }> = {
  'src/lib/format.test.ts': {
    nombre: 2,
    raison:
      '`comptesParMois` range des instants de dépôt par mois LOCAL (exception déclarée de `datesUtc.test.ts`) : le test pose ' +
      'un dépôt au 1er du mois local de la machine pour juger ce repère-là, celui de la fonction, jamais un jour de Paris',
  },
  'src/lib/tauxChange.test.ts': {
    nombre: 3,
    raison:
      '`dateCivileLocale` rend volontairement le jour de l\'APPAREIL pour prouver que le taux demandé N\'EST PAS celui-là ; ' +
      'elle ne tourne que sous `vi.setSystemTime` posé dans la boucle des vingt-quatre instants et des fuseaux',
  },
  'src/lib/extractPieceDate.test.ts': {
    nombre: 1,
    raison:
      '`hier` est lu en UTC de bout en bout (`getUTCDate`, `getUTCMonth`, `getUTCFullYear`), comme la fonction qui le juge, ' +
      'qui tourne en UTC : la troncature de `toISOString` rend le même jour que les accesseurs UTC qui l\'ont écrit',
  },
}

interface Source {
  chemin: string
  texte: string
}

function sourcesDesTests(): Source[] {
  const racine = new URL('../', import.meta.url)
  const trouves: Source[] = []
  const parcourir = (dossier: URL, prefixe: string) => {
    for (const entree of readdirSync(dossier, { withFileTypes: true })) {
      const suivant = new URL(`${entree.name}${entree.isDirectory() ? '/' : ''}`, dossier)
      if (entree.isDirectory()) { parcourir(suivant, `${prefixe}${entree.name}/`); continue }
      if (!/\.tsx?$/.test(entree.name)) continue
      const chemin = `src/${prefixe}${entree.name}`
      // Tout fichier de test, et toute fabrique de `src/test/` (le reste de `src/` est à `datesUtc.test.ts`).
      if (!/\.test\.tsx?$/.test(entree.name) && !chemin.startsWith('src/test/')) continue
      trouves.push({ chemin, texte: readFileSync(suivant, 'utf8') })
    }
  }
  parcourir(racine, '')
  return trouves
}

/**
 * Le CODE seul : commentaires et texte des chaînes remplacés par des espaces (les retours à la ligne gardés, pour les numéros
 * de ligne), le code des `${…}` d'un gabarit gardé. Une barre oblique après un opérateur ouvre une expression régulière, sautée
 * jusqu'à sa fin : une apostrophe dans `/'/` ne doit pas ouvrir une chaîne qui avalerait la suite — le seul sens dangereux,
 * celui d'un scanner devenu aveugle.
 */
export function codeSeul(texte: string): string {
  const sortie: string[] = []
  const blanc = (c: string) => (c === '\n' ? '\n' : ' ')
  // La pile des contextes : 'code' (avec sa profondeur d'accolades quand il vit dans un `${…}`) ou 'gabarit'.
  const pile: { genre: 'code' | 'gabarit'; accolades: number }[] = [{ genre: 'code', accolades: 0 }]
  let dernierSignificatif = ''
  let i = 0
  while (i < texte.length) {
    const c = texte[i]
    const haut = pile[pile.length - 1]
    if (haut.genre === 'gabarit') {
      if (c === '\\') { sortie.push(' ', blanc(texte[i + 1] ?? '')); i += 2; continue }
      if (c === '`') { pile.pop(); sortie.push(c); dernierSignificatif = '`'; i++; continue }
      if (c === '$' && texte[i + 1] === '{') { pile.push({ genre: 'code', accolades: 0 }); sortie.push('${'); i += 2; dernierSignificatif = '{'; continue }
      sortie.push(blanc(c)); i++; continue
    }
    if (c === '/' && texte[i + 1] === '/') {
      while (i < texte.length && texte[i] !== '\n') { sortie.push(' '); i++ }
      continue
    }
    if (c === '/' && texte[i + 1] === '*') {
      const fin = texte.indexOf('*/', i + 2)
      const bout = fin < 0 ? texte.length : fin + 2
      for (; i < bout; i++) sortie.push(blanc(texte[i]))
      continue
    }
    if (c === '"' || c === "'") {
      sortie.push(c); i++
      while (i < texte.length && texte[i] !== c && texte[i] !== '\n') {
        if (texte[i] === '\\') { sortie.push(' '); i++ }
        sortie.push(blanc(texte[i] ?? '')); i++
      }
      sortie.push(texte[i] ?? ''); i++; dernierSignificatif = c; continue
    }
    if (c === '`') { pile.push({ genre: 'gabarit', accolades: 0 }); sortie.push(c); i++; continue }
    if (c === '/' && (dernierSignificatif === '' || /[(,=:[!&|?{};+\-*%<>~^]/.test(dernierSignificatif) || /\breturn\s*$/.test(sortie.slice(-12).join('')))) {
      // Une expression régulière littérale : sautée jusqu'à sa barre de fin, hors d'une classe `[…]`. Une barre jamais fermée
      // sur sa ligne n'en était pas une (une division) : rien n'est blanchi, la lecture reprend au caractère suivant.
      let j = i + 1
      let classe = false
      while (j < texte.length && texte[j] !== '\n') {
        const r = texte[j]
        if (r === '\\') { j += 2; continue }
        if (r === '[') classe = true
        else if (r === ']') classe = false
        else if (r === '/' && !classe) break
        j++
      }
      if (texte[j] === '/') {
        for (; i <= j; i++) sortie.push(' ')
        dernierSignificatif = ')'; continue
      }
    }
    if (c === '{') haut.accolades++
    if (c === '}') {
      if (pile.length > 1 && haut.accolades === 0) { pile.pop(); sortie.push('}'); i++; dernierSignificatif = '`'; continue }
      haut.accolades--
    }
    sortie.push(c)
    if (!/\s/.test(c)) dernierSignificatif = c
    i++
  }
  return sortie.join('')
}

export interface LectureDeLHorloge {
  chemin: string
  ligne: number
  extrait: string
}

/** Ce qui suit une expression de « maintenant » et en tire une date civile du fuseau de la machine (ou de l'UTC). */
const LECTURE_CIVILE =
  /^\s*\.\s*(?:get(?:FullYear|Month|Date|Day)\s*\(\s*\)|toISOString\s*\(\s*\)\s*\.\s*(?:(?:slice|substring|substr)\s*\(\s*0\s*,\s*10\s*\)|split\s*\(\s*(?:'T'|"T"|`T`|' '|" "|` `)?\s*\)\s*\[\s*0\s*\])|toLocale(?:Date)?String\s*\([^)]*\))/

/** `split('T')` : le lexeur a vidé la chaîne, il n'en reste que ses guillemets. */
const LECTURE_CIVILE_SANS_TEXTE = new RegExp(LECTURE_CIVILE.source.replace("(?:'T'|\"T\"|`T`|' '|\" \"|` `)?", "(?:'\\s*'|\"\\s*\"|`\\s*`)?"))

function lectureCivileApres(code: string, debut: string, texteOriginal: string, index: number): string | null {
  const m = LECTURE_CIVILE_SANS_TEXTE.exec(code.slice(index))
  if (!m) return null
  // `toLocaleDateString` avec `timeZone` nommé dans ses options lit un fuseau choisi, pas celui de la machine.
  const original = texteOriginal.slice(index, index + m[0].length)
  if (/toLocale/.test(m[0]) && /\btimeZone\s*:/.test(original)) return null
  return `${debut}${original}`.replace(/\s+/g, ' ').trim()
}

/** La fin d'un appel `new Date(` : l'indice qui suit sa parenthèse fermante, et ses arguments. */
function appelDeDate(code: string, ouvrante: number): { fin: number; arguments: string } | null {
  let profondeur = 0
  for (let j = ouvrante; j < code.length; j++) {
    if (code[j] === '(') profondeur++
    else if (code[j] === ')') {
      profondeur--
      if (profondeur === 0) return { fin: j + 1, arguments: code.slice(ouvrante + 1, j) }
    }
  }
  return null
}

const NEW_DATE = /\bnew\s+Date\s*\(/g
const estMaintenant = (args: string) => args.trim() === '' || /^\s*Date\s*\.\s*now\s*\(\s*\)/.test(args)

export function lecturesDeLHorloge(sources: Source[]): LectureDeLHorloge[] {
  const trouves: LectureDeLHorloge[] = []
  for (const { chemin, texte } of sources) {
    const code = codeSeul(texte)
    const ligneDe = (index: number) => code.slice(0, index).split('\n').length
    const noms = new Set<string>()
    const global = new RegExp(NEW_DATE.source, 'g')
    let m: RegExpExecArray | null
    while ((m = global.exec(code)) !== null) {
      const appel = appelDeDate(code, m.index + m[0].length - 1)
      if (!appel || !estMaintenant(appel.arguments)) continue
      const extrait = lectureCivileApres(code, texte.slice(m.index, appel.fin), texte, appel.fin)
      if (extrait) { trouves.push({ chemin, ligne: ligneDe(m.index), extrait }); continue }
      // `const d = new Date()` : le nom reçoit « maintenant », ses lectures civiles se cherchent plus bas.
      const avant = /(?:\b(?:const|let|var)\s+)?([A-Za-z_$][\w$]*)\s*(?::\s*Date\s*)?=\s*$/.exec(code.slice(Math.max(0, m.index - 80), m.index))
      if (avant && /^\s*(?:[;\n)]|$)/.test(code.slice(appel.fin, appel.fin + 3))) noms.add(avant[1])
    }
    for (const nom of noms) {
      const usage = new RegExp(`(?<![\\w$.])${nom.replace(/\$/g, '\\$')}(?=\\s*\\.)`, 'g')
      while ((m = usage.exec(code)) !== null) {
        const extrait = lectureCivileApres(code, nom, texte, m.index + nom.length)
        if (extrait) trouves.push({ chemin, ligne: ligneDe(m.index), extrait })
      }
    }
  }
  return trouves.sort((a, b) => a.chemin.localeCompare(b.chemin) || a.ligne - b.ligne)
}

// Le défaut planté : chaque forme, sur une ligne ou coupée, directe ou par un nom.
const FAUTIVES = `
const ANNEE = new Date().getFullYear()
const mois = new Date()
  .getMonth()
const jour = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
const d = new Date()
expect(d.getDate()).toBe(1)
const utc = new Date().toISOString().split('T')[0]
const titre = \`\${new Date().toLocaleDateString('fr-FR')}\`
const apres = /'/.test(s) && new Date().getDate() / 2
`

// Ce qui ne lit pas l'horloge de la machine : une date fixe, le jour de Paris, un fuseau nommé, un instant entier, et la forme
// fautive citée dans un commentaire ou dans le texte d'une chaîne (le défaut planté pour un autre scanner).
const SAINES = `
// const ANNEE = new Date().getFullYear() — exactement ce qu'il ne faut pas faire
const { annee } = anneeEtMoisEcoules()
const fixe = new Date('2026-03-01T12:00:00Z').getUTCFullYear()
const fixeLocale = new Date(2026, 2, 1).getMonth()
const paris = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
const instant = new Date().toISOString()
const plante = 'const a = new Date().getFullYear()'
const regex = /'/.test(x) ? new Date(0).getFullYear() : 0
const gabarit = \`return new Date().getMonth()\`
const ms = Date.now()
`

describe("aucun test ne tire l'année, le mois ni le jour de l'horloge de la machine", () => {
  const trouvees = lecturesDeLHorloge(sourcesDesTests())
  const lister = (l: LectureDeLHorloge[]) => l.map((d) => `${d.chemin}:${d.ligne} — ${d.extrait}`)

  it('ne laisse aucune lecture non déclarée', () => {
    expect(lister(trouvees.filter((d) => !(d.chemin in LECTURES_ADMISES)))).toEqual([])
  })

  it('compte les lectures des fichiers dispensés, au lieu de les dispenser en bloc', () => {
    for (const [chemin, { nombre }] of Object.entries(LECTURES_ADMISES)) {
      expect(lister(trouvees.filter((d) => d.chemin === chemin)), chemin).toHaveLength(nombre)
    }
  })

  it("n'admet que des exceptions réelles et motivées, et voit au moins leurs lectures (plancher)", () => {
    const attendues = Object.values(LECTURES_ADMISES).reduce((s, e) => s + e.nombre, 0)
    // Le plancher : un scanner aveugle rendrait zéro faute ET zéro exception ; celui-ci doit retrouver les six.
    expect(trouvees.length).toBeGreaterThanOrEqual(attendues)
    expect(sourcesDesTests().length).toBeGreaterThan(1000)
    for (const [chemin, { raison }] of Object.entries(LECTURES_ADMISES)) {
      expect(trouvees.some((d) => d.chemin === chemin), `exception inventée : ${chemin}`).toBe(true)
      expect(raison.length).toBeGreaterThan(40)
    }
  })

  it('attrape chaque forme plantée, coupée sur plusieurs lignes ou passée par un nom', () => {
    expect(lecturesDeLHorloge([{ chemin: 'faux.test.ts', texte: FAUTIVES }]).map((f) => `${f.ligne} ${f.extrait}`)).toEqual([
      '2 new Date().getFullYear()',
      '3 new Date() .getMonth()',
      '5 new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)',
      '7 d.getDate()',
      "8 new Date().toISOString().split('T')[0]",
      "9 new Date().toLocaleDateString('fr-FR')",
      '10 new Date().getDate()',
    ])
  })

  // Le lexeur passé sur toutes les sources se paie une fois, dans un `beforeAll` : sous la suite entière, le calcul dépassait le
  // délai d'un test (25/12/2026). Les attentes, elles, restent dans le test.
  let mesures: { chemin: string; longueur: number; lignes: number; longueurDuCode: number; lignesDuCode: number }[] = []
  beforeAll(() => {
    mesures = sourcesDesTests().map(({ chemin, texte }) => {
      const code = codeSeul(texte)
      return { chemin, longueur: texte.length, lignes: texte.split('\n').length, longueurDuCode: code.length, lignesDuCode: code.split('\n').length }
    })
  }, 120_000)

  it('garde chaque fin de ligne de chaque source, et la longueur de chacune (le lexeur ne mange rien)', () => {
    // Plancher : un relevé vide ne prouverait rien.
    expect(mesures.length).toBeGreaterThan(100)
    for (const m of mesures) {
      expect(m.longueurDuCode, m.chemin).toBe(m.longueur)
      expect(m.lignesDuCode, m.chemin).toBe(m.lignes)
    }
  })

  it('laisse passer la date fixe, le jour de Paris, le fuseau nommé, l’instant entier et la forme citée', () => {
    expect(lecturesDeLHorloge([{ chemin: 'sain.test.ts', texte: SAINES }])).toEqual([])
  })
})
