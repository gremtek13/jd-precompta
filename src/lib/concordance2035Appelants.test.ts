import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { beforeAll, describe, expect, it } from 'vitest'

// AUCUN APPELANT DE L'APPLICATION NE TAIT LES SORTIES À LA CONCORDANCE (conception 63, 10/12/2026). `concordance2035` les reçoit
// en DERNIER paramètre, sans défaut (le compilateur compte les arguments) : `sortiesDeLaConcordance(…)` sur les sorties lues, ou
// `SORTIES_ABSENTES_DE_LA_CONCORDANCE`, qui la rend aveugle à la sortie d'un bien — la dotation du bien sans écriture, la ligne de
// dotation de la sortie et le 657 sans justificatif, trois faux écarts qui retiendraient la validation (`concordance`). Ce scanner
// part de TOUTES les sources de l'application (hors des tests et de leurs fabriques) ; une exception porte sa raison et son nombre.
// Le patron : dotationsDuRegistreAppelants.test.ts. L'assistant ne recopie pas la concordance (aucun bloc dans
// supabase/functions/agent-comptable/index.ts) : rien à garder de ce côté.
const RACINE = join(__dirname, '..')

const EXCEPTIONS: Record<string, number> = {}

function sources(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) return nom === 'test' ? [] : sources(chemin)
    return /\.tsx?$/.test(nom) && !/\.test\.tsx?$/.test(nom) ? [chemin] : []
  })
}

interface Appel { fichier: string; ligne: number; arguments: number; dernier: string }

function appels(): Appel[] {
  const trouves: Appel[] = []
  for (const chemin of sources(RACINE)) {
    const texte = readFileSync(chemin, 'utf8')
    if (!texte.includes('concordance2035(')) continue
    const f = ts.createSourceFile(chemin, texte, ts.ScriptTarget.Latest, true, chemin.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const visiter = (noeud: ts.Node) => {
      if (ts.isCallExpression(noeud) && ts.isIdentifier(noeud.expression) && noeud.expression.text === 'concordance2035') {
        const dernier = noeud.arguments[noeud.arguments.length - 1]
        trouves.push({
          fichier: relative(RACINE, chemin), ligne: f.getLineAndCharacterOfPosition(noeud.getStart()).line + 1,
          arguments: noeud.arguments.length, dernier: dernier ? dernier.getText(f).replace(/\s+/g, ' ') : '',
        })
      }
      ts.forEachChild(noeud, visiter)
    }
    visiter(f)
  }
  return trouves
}

describe('les sorties du registre passées par chaque appelant de la concordance', () => {
  let tous: Appel[]
  beforeAll(() => { tous = appels() }, 120_000)

  it('le scanner voit l’appel de Clôture, qui sert aussi les préalables de la validation et la Révision', () => {
    // Le plancher : sans lui, « zéro faute » serait « aveugle ».
    expect(tous.length).toBeGreaterThanOrEqual(1)
    expect(tous.filter((a) => a.fichier === 'pages/dossier/useClotureDuDossier.ts').map((a) => a.dernier))
      .toEqual(['sortiesDeLaConcordance(sorties, immobilisations, modele.plan, frontiereDeValidation(anneesValidees))'])
  })

  it('chaque appel passe ses cinq arguments', () => {
    expect(tous.filter((a) => a.arguments !== 5)).toEqual([])
  })

  it('aucun appel ne passe les sorties absentes en dur, hors des exceptions comptées', () => {
    const enDur = new Map<string, number>()
    for (const a of tous.filter((x) => x.dernier === 'SORTIES_ABSENTES_DE_LA_CONCORDANCE')) enDur.set(a.fichier, (enDur.get(a.fichier) ?? 0) + 1)
    expect(Object.fromEntries(enDur)).toEqual(EXCEPTIONS)
  })
})
