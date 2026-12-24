import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { beforeAll, describe, expect, it } from 'vitest'
import { PART_NON_DEDUCTIBLE_PREVUE } from './partNonDeductible'

// AUCUN APPELANT DE L'APPLICATION NE TAIT LA PART PERSONNELLE DES PIÈCES (conception 64, § 8, point 2). La 2035, la situation
// intermédiaire, les repères de l'estimation et la CA3 la reçoivent sans défaut : `PARTS_PERSONNELLES_ABSENTES` le drapeau baissé,
// sinon `partsPersonnellesPourLesMoteurs`. La 2035 garde une seconde forme, sans les parts (la 2035 d'hier), pour les tests d'un
// autre lot : ce scanner exige que l'APPLICATION n'appelle que la première. Il part de TOUTES les sources de l'application (hors des
// tests et de leurs fabriques) ; une forme sans les parts, ou les parts absentes en dur, calculerait le drapeau levé une 2035 qui
// déduit une dépense personnelle. Une exception porte sa raison et son nombre, et le drapeau ne se lève pas tant qu'il en reste une.
const RACINE = join(__dirname, '..')

// Aucune : la revue analytique (lib/revueAnalytiqueEcran.ts), la dernière, lit les parts sur les pièces que Clôture passe (07/12/2026).
const EXCEPTIONS: Record<string, number> = {}
// La position de la part dans chaque moteur, et le nombre d'arguments de la forme qui la porte.
const MOTEURS: Record<string, { position: number; arguments: number }> = {
  // Dix-neuf arguments : les véhicules aux frais réels (conception 65), puis les parts professionnelles des biens (conception 71),
  // ferment la forme qui porte la part.
  calculerDeclaration2035: { position: 15, arguments: 19 },
  calculerSituationIntermediaire: { position: 15, arguments: 16 },
  chargesParPostePourAnnee: { position: 10, arguments: 11 },
  // Les écritures d'une pièce (§ 8, point 3) : la génération, l'analyse du brouillon, la composition, la charge seule (qui garde
  // une forme sans les parts pour un test d'un autre lot).
  ecrituresAGenerer: { position: 8, arguments: 9 },
  analyserEcritures: { position: 8, arguments: 9 },
  lignesPourPiece: { position: 7, arguments: 8 },
  lignesChargeProduitPourPiece: { position: 6, arguments: 7 },
  // La piste d'audit (§ 8, point 3) : elle cite la part sur les lignes de sa pièce ; sans les parts, elle la tairait.
  pisteAudit: { position: 5, arguments: 6 },
}
const ABSENTES = /^(PARTS_PERSONNELLES_ABSENTES|\{\s*etat:\s*'absentes'\s*\})$/

function sources(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) return nom === 'test' ? [] : sources(chemin)
    return /\.tsx?$/.test(nom) && !/\.test\.tsx?$/.test(nom) ? [chemin] : []
  })
}

interface Appel { fichier: string; ligne: number; moteur: string; parts: string | null }

function appels(): Appel[] {
  const trouves: Appel[] = []
  for (const chemin of sources(RACINE)) {
    const texte = readFileSync(chemin, 'utf8')
    if (!/calculerDeclaration2035|calculerSituationIntermediaire|chargesParPostePourAnnee|pieceIdsImmobilisees|ecrituresAGenerer|analyserEcritures|lignesPourPiece|lignesChargeProduitPourPiece|pisteAudit/.test(texte)) continue
    const f = ts.createSourceFile(chemin, texte, ts.ScriptTarget.Latest, true, chemin.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const ajouter = (noeud: ts.Node, moteur: string, parts: string | null) => trouves.push({
      fichier: relative(RACINE, chemin), ligne: f.getLineAndCharacterOfPosition(noeud.getStart()).line + 1, moteur, parts,
    })
    // `pisteAudit` est aussi le nom d'une prop du bouton du paquet d'archive (un rappel sans argument) : seul l'appel de la
    // fonction de lib/pisteAudit.ts compte, dans un fichier qui l'importe (ou le module lui-même).
    const importeLaPiste = /import\s*\{[^}]*\bpisteAudit\b[^}]*\}\s*from\s*'[^']*\/pisteAudit'/.test(texte) || chemin.endsWith('pisteAudit.ts')
    const visiter = (noeud: ts.Node) => {
      if (ts.isCallExpression(noeud) && ts.isIdentifier(noeud.expression) && Object.hasOwn(MOTEURS, noeud.expression.text)
        && (noeud.expression.text !== 'pisteAudit' || importeLaPiste)) {
        const m = MOTEURS[noeud.expression.text]
        // Une autre forme (la 2035 d'hier, un appel tronqué) est une faute : `parts` nul.
        ajouter(noeud, noeud.expression.text, noeud.arguments.length === m.arguments ? noeud.arguments[m.position].getText(f) : null)
      }
      // Les données de la CA3 (`DonneesTva`) : un littéral qui porte les pièces immobilisées, le relevé et la caisse.
      if (ts.isObjectLiteralExpression(noeud)) {
        const proprietes = new Map(noeud.properties.flatMap((p) => (p.name && ts.isIdentifier(p.name) ? [[p.name.text, p] as const] : [])))
        if (['pieceIdsImmobilisees', 'releve', 'caisse'].every((k) => proprietes.has(k))) {
          const parts = proprietes.get('partsPersonnelles')
          ajouter(noeud, 'DonneesTva', parts === undefined ? null
            : ts.isShorthandPropertyAssignment(parts) ? parts.name.text
              : ts.isPropertyAssignment(parts) ? parts.initializer.getText(f) : null)
        }
      }
      ts.forEachChild(noeud, visiter)
    }
    visiter(f)
  }
  return trouves
}

describe('la part personnelle passée par chaque appelant des moteurs (conception 64, § 8, point 2)', () => {
  let tous: Appel[]
  beforeAll(() => { tous = appels() }, 120_000)

  it('le scanner voit les appels de Clôture, de la revue, de Financement, de l’Estimation et de l’onglet TVA', () => {
    // Le plancher : sans lui, « zéro faute » serait « aveugle ».
    expect(tous.length).toBeGreaterThanOrEqual(9)
    expect(tous.filter((a) => a.fichier === 'pages/dossier/useClotureDuDossier.ts').map((a) => [a.moteur, a.parts]))
      .toEqual([['calculerDeclaration2035', 'partsPersonnelles'], ['calculerDeclaration2035', 'partsPersonnelles']])
    for (const fichier of ['pages/dossier/FinancementTab.tsx', 'pages/dossier/EstimationTab.tsx', 'pages/dossier/TvaTab.tsx']) {
      expect([fichier, tous.some((a) => a.fichier === fichier)]).toEqual([fichier, true])
    }
    // Les écritures (§ 8, point 3) : l'onglet Écritures (la génération, l'analyse, la piste d'audit, « Régénérer »), les préalables, la Vue
    // d'ensemble ; lib/ecritures.ts lui-même passe les parts qu'il reçoit. La génération deux fois (PATIENT-FEC-Q1, 24/12/2026) : celle que
    // l'onglet dit, sur les pièces lues, et celle que « Générer » écrit, sur les mêmes pièces préparées par `pieceAuxEcritures` (leur
    // tiers tu en santé) — chacune avec les mêmes parts.
    expect(tous.filter((a) => a.fichier === 'pages/dossier/EcrituresTab.tsx').map((a) => [a.moteur, a.parts]))
      .toEqual([['ecrituresAGenerer', 'parts'], ['ecrituresAGenerer', 'parts'], ['analyserEcritures', 'parts'], ['pisteAudit', 'partsDesPieces'], ['lignesPourPiece', 'parts']])
    expect(tous.filter((a) => a.fichier === 'lib/prealablesValidation.ts').map((a) => [a.moteur, a.parts]))
      .toEqual([['analyserEcritures', 'partsDesPieces']])
    expect(tous.filter((a) => a.fichier === 'lib/pointsDeLaChecklist.ts').map((a) => a.moteur)).toEqual(['analyserEcritures'])
    expect(tous.filter((a) => a.fichier === 'lib/ecritures.ts').every((a) => a.parts === 'parts')).toBe(true)
  })

  it('chaque appel prend la forme qui porte la part : jamais la 2035 d’hier dans l’application', () => {
    expect(tous.filter((a) => a.parts === null).map((a) => `${a.fichier}:${a.ligne} ${a.moteur}`)).toEqual([])
  })

  it('aucun appel ne passe les parts absentes en dur, hors des exceptions comptées', () => {
    const enDur = new Map<string, number>()
    for (const a of tous.filter((x) => x.parts !== null && ABSENTES.test(x.parts))) enDur.set(a.fichier, (enDur.get(a.fichier) ?? 0) + 1)
    expect(Object.fromEntries(enDur)).toEqual(EXCEPTIONS)
  })

  it('le drapeau ne se lève pas tant qu’une exception demeure', () => {
    expect(PART_NON_DEDUCTIBLE_PREVUE && Object.keys(EXCEPTIONS).length > 0).toBe(false)
  })
})
