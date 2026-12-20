import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { beforeAll, describe, expect, it } from 'vitest'
import { PART_PROFESSIONNELLE_DES_BIENS_PREVUE } from './partProfessionnelleDesBiens'

// AUCUN APPELANT DE L'APPLICATION NE TAIT LES PARTS PROFESSIONNELLES DES BIENS UNE FOIS LEUR DRAPEAU LEVÉ (conception 71, § 6). La
// 2035 les reçoit en DERNIER paramètre de sa forme à dix-neuf, sans défaut ; les plus et moins-values d'un exercice
// (`plusEtMoinsValuesPourLa2035`), en quatrième. `PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES` tant que
// `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` est baissé — aucune lecture n'existe encore (la table est celle de la préparée 65, pas
// appliquée) —, puis la lecture du dossier. Le jugement d'une sortie sans les parts (`sortieDUnBien`), hors du module de la sortie
// lui-même, compte de même : il tairait la part d'une année. Ce scanner part de TOUTES les sources de l'application (hors des tests
// et de leurs fabriques) ; chaque appel qui passe l'absence en dur est une exception comptée, et le drapeau ne se lève pas tant
// qu'il en reste une : le calcul levé, une 2035 réintégrerait la part d'un bien que l'écran de la sortie ne compterait pas.
const RACINE = join(__dirname, '..')

// La position des parts dans chaque moteur, et le nombre d'arguments de la forme qui les porte.
const MOTEURS: Record<string, { position: number; arguments: number }> = {
  calculerDeclaration2035: { position: 18, arguments: 19 },
  plusEtMoinsValuesPourLa2035: { position: 3, arguments: 4 },
}
// Le jugement d'une sortie qui ne prend pas les parts : son module seul l'appelle (les parts absentes, la sortie d'hier).
const SANS_LES_PARTS = 'sortieDUnBien'
const MODULE_DE_LA_SORTIE = join('lib', 'sortieDImmobilisation.ts')
const ABSENTES = /^(PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES|\{\s*etat:\s*'absentes'(\s+as\s+const)?\s*\})$/

// Depuis MIXTE3 (20/12/2026), Clôture (ses deux 2035), la revue analytique (la 2035 que Clôture montre) et la validation des
// sorties (deux préalables de la Vue d'ensemble) passent la lecture du dossier — l'absence tant que le drapeau est baissé, par
// `partsProfessionnellesPourLesMoteurs` et `partsDesBiensDeLaRevue`, jamais en dur. Depuis MIXTE4 (20/12/2026), l'écran de la sortie
// aussi : l'onglet Immobilisations passe la même lecture, que le jugement avant le clic (`sortieDUnBienAvecSesParts`) et l'exercice
// avec la saisie reçoivent en paramètre obligatoire. Plus aucune exception : le drapeau peut se lever sans qu'un appelant les taise.
const EXCEPTIONS: Record<string, number> = {}

function sources(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) return nom === 'test' ? [] : sources(chemin)
    return /\.tsx?$/.test(nom) && !/\.test\.tsx?$/.test(nom) ? [chemin] : []
  })
}

interface Appel { fichier: string; ligne: number; moteur: string; parts: string | null }

/** Les appels d'un texte : `parts` nul pour un appel d'une autre forme (la 2035 d'hier, un appel tronqué), qui est une faute. */
function appelsDuTexte(fichier: string, texte: string): Appel[] {
  const trouves: Appel[] = []
  if (!/calculerDeclaration2035|plusEtMoinsValuesPourLa2035|sortieDUnBien/.test(texte)) return trouves
  const f = ts.createSourceFile(fichier, texte, ts.ScriptTarget.Latest, true, fichier.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const visiter = (noeud: ts.Node) => {
    if (ts.isCallExpression(noeud) && ts.isIdentifier(noeud.expression)) {
      const nom = noeud.expression.text
      const ligne = f.getLineAndCharacterOfPosition(noeud.getStart()).line + 1
      if (Object.hasOwn(MOTEURS, nom)) {
        const m = MOTEURS[nom]
        trouves.push({ fichier, ligne, moteur: nom, parts: noeud.arguments.length === m.arguments ? noeud.arguments[m.position].getText(f) : null })
      } else if (nom === SANS_LES_PARTS && fichier !== MODULE_DE_LA_SORTIE) {
        // Sans les parts, par construction : l'absence même.
        trouves.push({ fichier, ligne, moteur: nom, parts: 'PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES' })
      }
    }
    ts.forEachChild(noeud, visiter)
  }
  visiter(f)
  return trouves
}

function appels(): Appel[] {
  return sources(RACINE).flatMap((chemin) => appelsDuTexte(relative(RACINE, chemin), readFileSync(chemin, 'utf8')))
}

/** Le décompte des appels qui passent l'absence en dur, par fichier et par moteur. */
function enDur(tous: readonly Appel[]): Record<string, number> {
  const compte = new Map<string, number>()
  for (const a of tous.filter((x) => x.parts !== null && ABSENTES.test(x.parts))) {
    const cle = `${a.fichier} ${a.moteur}`
    compte.set(cle, (compte.get(cle) ?? 0) + 1)
  }
  return Object.fromEntries(compte)
}

describe('les parts professionnelles des biens passées par chaque appelant (conception 71)', () => {
  let tous: Appel[]
  beforeAll(() => { tous = appels() }, 120_000)

  it('le scanner voit Clôture, la revue, la validation des sorties, l’écran de la sortie et la 2035 elle-même', () => {
    // Le plancher : sans lui, « zéro faute » serait « aveugle ».
    expect(tous.length).toBeGreaterThanOrEqual(7)
    expect(tous.filter((a) => a.fichier === 'pages/dossier/useClotureDuDossier.ts').map((a) => [a.moteur, a.parts])).toEqual([
      ['calculerDeclaration2035', 'partsDesBiens'], ['calculerDeclaration2035', 'partsDesBiens'],
    ])
    expect(tous.filter((a) => a.fichier === 'lib/revueAnalytiqueEcran.ts').map((a) => [a.moteur, a.parts])).toEqual([['calculerDeclaration2035', 'partsDesBiens']])
    expect(tous.filter((a) => a.fichier === 'lib/sortiesDeLaValidation.ts').map((a) => [a.moteur, a.parts]))
      .toEqual([['plusEtMoinsValuesPourLa2035', 'partsDesBiens'], ['plusEtMoinsValuesPourLa2035', 'partsDesBiens']])
    // L'écran de la sortie : l'exercice avec la saisie sous les parts reçues, et plus aucun jugement sans elles.
    expect(tous.filter((a) => a.fichier === 'lib/sortieDImmobilisationVue.ts').map((a) => [a.moteur, a.parts]))
      .toEqual([['plusEtMoinsValuesPourLa2035', 'partsDesBiens']])
    // La 2035 passe aux plus-values les parts qu'elle reçoit, jamais l'absence en dur.
    expect(tous.filter((a) => a.fichier === 'lib/declaration2035.ts').map((a) => [a.moteur, a.parts]))
      .toEqual([['plusEtMoinsValuesPourLa2035', 'partsDesBiens']])
  })

  it('chaque appel prend la forme qui porte les parts : jamais la 2035 d’hier dans l’application', () => {
    expect(tous.filter((a) => a.parts === null).map((a) => `${a.fichier}:${a.ligne} ${a.moteur}`)).toEqual([])
  })

  it('aucun appel ne passe les parts absentes en dur, hors des exceptions comptées', () => {
    expect(enDur(tous)).toEqual(EXCEPTIONS)
  })

  it('le drapeau ne se lève pas tant qu’une exception demeure', () => {
    expect(PART_PROFESSIONNELLE_DES_BIENS_PREVUE && Object.keys(EXCEPTIONS).length > 0).toBe(false)
  })

  it('un défaut planté se voit : la forme d’hier, un appel tronqué, l’absence en dur, le jugement sans les parts', () => {
    const plante = [
      "calculerDeclaration2035(a, b, c, d, e, f, g, h, i, j, k, l, m, n, o, p, q, r)",
      "calculerDeclaration2035(a, b, c, d, e, f, g, h, i, j, k, l, m, n, o, p, q, r, { etat: 'absentes' })",
      'plusEtMoinsValuesPourLa2035(a, b, c)',
      'plusEtMoinsValuesPourLa2035(a, b, c, partsLues)',
      'sortieDUnBien(s)',
    ].join('\n')
    const trouves = appelsDuTexte('lib/plante.ts', plante)
    expect(trouves.map((a) => [a.moteur, a.parts])).toEqual([
      ['calculerDeclaration2035', null], ['calculerDeclaration2035', "{ etat: 'absentes' }"], ['plusEtMoinsValuesPourLa2035', null],
      ['plusEtMoinsValuesPourLa2035', 'partsLues'], ['sortieDUnBien', 'PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES'],
    ])
    expect(enDur(trouves)).toEqual({ 'lib/plante.ts calculerDeclaration2035': 1, 'lib/plante.ts sortieDUnBien': 1 })
    // Le module de la sortie, lui, appelle son propre jugement : ce n'est pas un appelant.
    expect(appelsDuTexte(MODULE_DE_LA_SORTIE, 'sortieDUnBien(s)')).toEqual([])
  })
})
