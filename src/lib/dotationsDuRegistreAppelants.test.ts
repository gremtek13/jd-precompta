import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { beforeAll, describe, expect, it } from 'vitest'
import { ECRITURES_DES_SORTIES_PREVUES } from './rolesDeLaSortie'
import { SORTIE_D_IMMOBILISATION_PREVUE } from './sortieDImmobilisationEnBase'

// AUCUN APPELANT DE L'APPLICATION NE TAIT LES SORTIES AUX DOTATIONS DU REGISTRE (conception 63, SORTIE5). `dotationsDuRegistre`
// les reçoit en DERNIER paramètre, sans défaut (le compilateur compte les arguments) : `SORTIES_ABSENTES` tant que la migration
// n° 30 n'est pas en base, sinon les sorties lues (lib/sortiesDImmobilisationsLecture.ts, `sortiesPourLesDotations` ;
// lib/sortiesDeLaValidation.ts, `sortiesDesDotations`). Ce scanner part de TOUTES les sources de l'application (hors des tests et
// de leurs fabriques) : un appel qui passerait `SORTIES_ABSENTES` en dur réclamerait, le drapeau levé, la dotation du 31 décembre
// d'un bien vendu, que la base refuse — et `dotations-a-ecrire` retiendrait la validation pour toujours. Une exception porte sa
// raison et son nombre, et le drapeau ne se lève pas tant qu'il en reste une. Le patron : sortiesDImmobilisationsAppelants.test.ts.
const RACINE = join(__dirname, '..')

// Aucune depuis SORTIE6 (04/12/2026) : la Vue d'ensemble (lib/checklistLecture.ts, `sorties`) et la preuve du compte 28 de la
// Révision les lisent.
const EXCEPTIONS: Record<string, number> = {}

// L'assistant recopie `dotationsDuRegistre` (bloc AMORTISSEMENT de supabase/functions/agent-comptable/index.ts) avec les sorties en
// dernier paramètre, lues sous sa constante jumelle de `ECRITURES_DES_SORTIES_PREVUES` (`lireLesSortiesDuRegistre` ; le garde de la
// copie : agentComptableAmortissement.test.ts) : il ne réclame plus la dotation du 31 décembre d'un bien vendu.
const COPIE_DE_L_ASSISTANT = join(RACINE, '..', 'supabase', 'functions', 'agent-comptable', 'index.ts')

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
    if (!texte.includes('dotationsDuRegistre')) continue
    const f = ts.createSourceFile(chemin, texte, ts.ScriptTarget.Latest, true, chemin.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const visiter = (noeud: ts.Node) => {
      if (ts.isCallExpression(noeud) && ts.isIdentifier(noeud.expression) && noeud.expression.text === 'dotationsDuRegistre') {
        const dernier = noeud.arguments[noeud.arguments.length - 1]
        trouves.push({
          fichier: relative(RACINE, chemin), ligne: f.getLineAndCharacterOfPosition(noeud.getStart()).line + 1,
          arguments: noeud.arguments.length, dernier: dernier ? dernier.getText(f) : '',
        })
      }
      ts.forEachChild(noeud, visiter)
    }
    visiter(f)
  }
  return trouves
}

describe('les sorties du registre passées par chaque appelant des dotations (SORTIE5)', () => {
  let tous: Appel[]
  beforeAll(() => { tous = appels() }, 120_000)

  it('le scanner voit les appels de l’onglet, de la validation, de la Vue d’ensemble et de la Révision', () => {
    // Le plancher : sans lui, « zéro faute » serait « aveugle ».
    expect(tous.length).toBeGreaterThanOrEqual(4)
    const dernier = (fichier: string) => tous.filter((a) => a.fichier === fichier).map((a) => a.dernier)
    expect(dernier('pages/dossier/ImmobilisationsTab.tsx')).toEqual(['sortiesDesDotations ?? SORTIES_ABSENTES'])
    expect(dernier('lib/prealablesValidation.ts')).toEqual(['sortiesDesDotations(d.sorties)'])
    expect(dernier('lib/pointsDeLaChecklist.ts')).toEqual(['sortiesDesBiens'])
    expect(dernier('lib/revisionPreuves.ts')).toEqual(['d.sorties'])
  })

  it('chaque appel passe ses huit arguments', () => {
    expect(tous.filter((a) => a.arguments !== 8)).toEqual([])
  })

  it('aucun appel ne passe les sorties absentes en dur, hors des exceptions comptées', () => {
    const enDur = new Map<string, number>()
    for (const a of tous.filter((x) => x.dernier === 'SORTIES_ABSENTES')) enDur.set(a.fichier, (enDur.get(a.fichier) ?? 0) + 1)
    expect(Object.fromEntries(enDur)).toEqual(EXCEPTIONS)
  })

  it('la copie de l’assistant reçoit les sorties en dernier paramètre, et son seul appel lui passe celles qu’il a lues', () => {
    const texte = readFileSync(COPIE_DE_L_ASSISTANT, 'utf8')
    const debut = texte.indexOf('function dotationsDuRegistre(')
    expect(debut).toBeGreaterThan(-1)
    const signature = texte.slice(debut, texte.indexOf('\n): ', debut))
    expect(signature).toMatch(/plan: PlanComptable,\n\s*sorties: SortiesDuRegistre,$/)
    const appels = [...texte.matchAll(/\bdotationsDuRegistre\(([^)]*)\)/g)].map((m) => m[1]).filter((a) => !a.includes(':'))
    expect(appels).toEqual(['rImmobilisations.lignes, rNatures.lignes, ecrituresTyped, ouverture, anneeCourante, frontiere, plan, lectureDesSorties.sorties'])
  })

  it('aucun des deux drapeaux ne se lève tant qu’une exception demeure', () => {
    expect((SORTIE_D_IMMOBILISATION_PREVUE || ECRITURES_DES_SORTIES_PREVUES) && Object.keys(EXCEPTIONS).length > 0).toBe(false)
  })
})
