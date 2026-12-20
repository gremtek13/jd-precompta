import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { beforeAll, describe, expect, it } from 'vitest'
import { SORTIE_D_IMMOBILISATION_PREVUE } from './sortieDImmobilisationEnBase'

// AUCUN APPELANT DE L'APPLICATION NE TAIT LES SORTIES DU REGISTRE (conception 63, SORTIE3). La 2035 les reçoit en DERNIER
// paramètre, sans défaut (le nombre d'arguments, ecrituresLibresAppelants.test.ts le garde déjà) : `SORTIES_ABSENTES` le drapeau
// baissé, sinon la lecture de lib/sortiesDImmobilisationsLecture.ts. Ce scanner part de TOUTES les sources de l'application (hors
// des tests et de leurs fabriques) : un appel qui passerait `SORTIES_ABSENTES` en dur calculerait, le drapeau levé, une 2035 qui
// amortit un bien vendu et tait sa plus-value. Une exception porte sa raison et son nombre, et le drapeau ne se lève pas tant
// qu'il en reste une.
const RACINE = join(__dirname, '..')

// Aucune depuis SORTIE6 (04/12/2026) : la revue analytique (lib/revueAnalytiqueEcran.ts) reçoit les sorties de la lecture de la Vue
// d'ensemble (`LecturesDuDossierPourLaRevue.sorties`).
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
        // L'avant-dernier : les véhicules aux frais réels ferment les deux formes de l'appel (conception 65,
        // vehiculesAuReelAppelants.test.ts) ; le dix-septième de la forme à dix-neuf, que les parts professionnelles des biens
        // ferment après eux (conception 71, partProfessionnelleDesBiensAppelants.test.ts).
        const dernier = noeud.arguments.length === 19 ? noeud.arguments[16] : noeud.arguments[noeud.arguments.length - 2]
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

describe('les sorties du registre passées par chaque appelant de la 2035 (SORTIE3)', () => {
  let tous: ReturnType<typeof appels>
  beforeAll(() => { tous = appels() }, 120_000)

  it('le scanner voit les appels de l’écran de Clôture et de la revue', () => {
    // Le plancher : sans lui, « zéro faute » serait « aveugle ».
    expect(tous.length).toBeGreaterThanOrEqual(3)
    expect(tous.filter((a) => a.fichier === 'pages/dossier/useClotureDuDossier.ts').map((a) => a.dernier)).toEqual(['sorties', 'sorties'])
    expect(tous.filter((a) => a.fichier === 'lib/revueAnalytiqueEcran.ts').map((a) => a.dernier)).toEqual(['d.sorties'])
  })

  it('aucun appel ne passe les sorties absentes en dur, hors des exceptions comptées', () => {
    const enDur = new Map<string, number>()
    for (const a of tous.filter((x) => x.dernier === 'SORTIES_ABSENTES')) enDur.set(a.fichier, (enDur.get(a.fichier) ?? 0) + 1)
    expect(Object.fromEntries(enDur)).toEqual(EXCEPTIONS)
  })

  it('le drapeau ne se lève pas tant qu’une exception demeure', () => {
    expect(SORTIE_D_IMMOBILISATION_PREVUE && Object.keys(EXCEPTIONS).length > 0).toBe(false)
  })
})
