import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { beforeAll, describe, expect, it } from 'vitest'
import { VEHICULES_AU_REEL_PREVUS } from './vehiculesAuReelEnBase'

// AUCUN APPELANT DE L'APPLICATION NE TAIT LES VÉHICULES AUX FRAIS RÉELS UNE FOIS LEUR DRAPEAU LEVÉ (conception 65, § 8, point 2).
// La 2035 les reçoit en DERNIER paramètre, sans défaut (le nombre d'arguments, ecrituresLibresAppelants.test.ts le garde déjà) :
// `VEHICULES_AU_REEL_ABSENTS` tant que `VEHICULES_AU_REEL_PREVUS` est baissé — aucune lecture n'existe encore (la table est celle
// de la préparée 28, pas appliquée) —, puis la lecture du dossier. Ce scanner part de TOUTES les sources de l'application (hors des
// tests et de leurs fabriques) ; chaque appel qui passe l'absence en dur est une exception comptée, et le drapeau ne se lève pas
// tant qu'il en reste une : le calcul levé, une 2035 déduirait l'amortissement d'une berline au-delà du plafond.
const RACINE = join(__dirname, '..')

// Aucune depuis le 04/12/2026 : Clôture (ses deux appels) passe la lecture des véhicules (`vehiculesAuReelPourLesMoteurs`), la revue
// analytique celle de la Vue d'ensemble (`vehiculesAuReelDeLaRevue`), reçue en paramètre obligatoire de `declarationPourLaRevue`.
const EXCEPTIONS: Record<string, number> = {}

function sources(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) return nom === 'test' ? [] : sources(chemin)
    return /\.tsx?$/.test(nom) && !/\.test\.tsx?$/.test(nom) ? [chemin] : []
  })
}

function appels(): { fichier: string; ligne: number; dernier: string }[] {
  const trouves: { fichier: string; ligne: number; dernier: string }[] = []
  for (const chemin of sources(RACINE)) {
    const texte = readFileSync(chemin, 'utf8')
    if (!texte.includes('calculerDeclaration2035')) continue
    const f = ts.createSourceFile(chemin, texte, ts.ScriptTarget.Latest, true, chemin.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const visiter = (noeud: ts.Node) => {
      if (ts.isCallExpression(noeud) && ts.isIdentifier(noeud.expression) && noeud.expression.text === 'calculerDeclaration2035') {
        // Les véhicules : le dix-huitième argument de la forme à dix-neuf, que les parts professionnelles des biens ferment (conception
        // 71, partProfessionnelleDesBiensAppelants.test.ts) ; le dernier des formes d'hier, que l'application n'appelle plus.
        const dernier = noeud.arguments.length === 19 ? noeud.arguments[17] : noeud.arguments[noeud.arguments.length - 1]
        trouves.push({
          fichier: relative(RACINE, chemin), ligne: f.getLineAndCharacterOfPosition(noeud.getStart()).line + 1,
          dernier: dernier ? dernier.getText(f) : '',
        })
      }
      ts.forEachChild(noeud, visiter)
    }
    visiter(f)
  }
  return trouves
}

describe('les véhicules aux frais réels passés par chaque appelant de la 2035 (conception 65)', () => {
  let tous: ReturnType<typeof appels>
  beforeAll(() => { tous = appels() }, 120_000)

  it('le scanner voit les appels de l’écran de Clôture et de la revue', () => {
    // Le plancher : sans lui, « zéro faute » serait « aveugle ».
    expect(tous.length).toBeGreaterThanOrEqual(3)
    expect(tous.filter((a) => a.fichier === 'pages/dossier/useClotureDuDossier.ts').map((a) => a.dernier))
      .toEqual(['vehiculesAuReel', 'vehiculesAuReel'])
    expect(tous.filter((a) => a.fichier === 'lib/revueAnalytiqueEcran.ts').map((a) => a.dernier)).toEqual(['vehiculesAuReel'])
  })

  it('aucun appel ne passe les véhicules absents en dur, hors des exceptions comptées', () => {
    const enDur = new Map<string, number>()
    for (const a of tous.filter((x) => x.dernier === 'VEHICULES_AU_REEL_ABSENTS')) enDur.set(a.fichier, (enDur.get(a.fichier) ?? 0) + 1)
    expect(Object.fromEntries(enDur)).toEqual(EXCEPTIONS)
  })

  it('le drapeau ne se lève pas tant qu’une exception demeure (aucune depuis le 04/12/2026)', () => {
    expect(EXCEPTIONS).toEqual({})
    expect(VEHICULES_AU_REEL_PREVUS && Object.keys(EXCEPTIONS).length > 0).toBe(false)
  })
})
