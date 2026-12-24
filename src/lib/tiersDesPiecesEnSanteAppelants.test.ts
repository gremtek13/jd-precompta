import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { beforeAll, describe, expect, it } from 'vitest'
import { TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU } from './tiersDesPiecesEnSante'

// AUCUN ÉCRAN NE COMPOSE NI N'EXPORTE LES ÉCRITURES D'UNE PIÈCE SANS LA RÈGLE DU TIERS EN SANTÉ, UNE FOIS SON DRAPEAU LEVÉ
// (PATIENT-FEC-Q1, lib/tiersDesPiecesEnSante.ts). La règle est le paramètre obligatoire de la préparation de la pièce
// (`pieceAuxEcritures`, `piecesAuxEcritures`), pas des compositions elles-mêmes : ce scanner part de TOUTES les sources de
// l'application (hors des tests et de leurs fabriques) et relève chaque fichier qui appelle une ENTRÉE — ce qui compose le libellé
// d'une pièce ou son auxiliaire, ou les reçoit d'un appelant — hors des modules qui les définissent. Un fichier qui n'appelle jamais
// la préparation est une exception comptée ; le drapeau ne se lève pas tant qu'il en reste une : levé, ce fichier écrirait encore
// le tiers d'une pièce « autre » au brouillon, au FEC ou à la piste.
const RACINE = join(__dirname, '..')

const ENTREES = new Set([
  'ecrituresAGenerer', 'lignesPourPiece', 'lignesEngagementPourPiece', 'lignesChargeProduitPourPiece', 'ligneContrepartieBanque',
  'ligneContrepartieCaisse', 'ligneContrepartieDuPaiement', 'ligneContrepartieDirigeant', 'lignesFactureEngagement',
  'lignesReglementEngagement', 'synchroniserContrepartieBanque', 'numeroterFec', 'genererFec', 'pisteAudit', 'prealablesDeValidation',
  'libelleDUnePiece', 'tiersAuFec',
])
// Les modules qui définissent les entrées ou les reçoivent de leurs appelants, pièces comprises : la règle se pose avant eux.
const MODULES_DES_ENTREES = new Set([
  'lib/ecritures.ts', 'lib/engagement.ts', 'lib/fec.ts', 'lib/pisteAudit.ts', 'lib/libellesDesVentes.ts', 'lib/contrepartieBanque.ts',
  'lib/ecartsDeReglement.ts', 'lib/prealablesValidation.ts',
])
const PREPARATION = /\bpieces?AuxEcritures\(/

// Les fichiers qui composent ou exportent encore sans la règle (24/12/2026, la règle préparée, le drapeau baissé) : chacun lit les
// pièces du dossier et doit recevoir le code NAF et les imports de l'assurance maladie (`regleDuTiersDesPieces`) avant que le drapeau
// se lève — l'onglet Écritures (la génération, « Régénérer », le FEC, la piste et le paquet d'archive qu'elle nourrit), Banque (la
// contrepartie d'un rapprochement), Immobilisations (l'acquisition d'un bien) et Clôture (les colonnes du FEC que la validation fige).
const EXCEPTIONS: Record<string, number> = {
  'pages/dossier/EcrituresTab.tsx': 1,
  'pages/dossier/BanqueTab.tsx': 1,
  'pages/dossier/ImmobilisationsTab.tsx': 1,
  'pages/dossier/useClotureDuDossier.ts': 1,
}

function sources(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) return nom === 'test' ? [] : sources(chemin)
    return /\.tsx?$/.test(nom) && !/\.test\.tsx?$/.test(nom) ? [chemin] : []
  })
}

/** Les entrées qu'un fichier IMPORTE et appelle (un identifiant appelé, jamais un mot d'un commentaire, ni une propriété du même
 *  nom : le paquet d'archive reçoit de l'onglet Écritures une fonction `pisteAudit`, que l'onglet compose). */
const NOMME_UNE_ENTREE = new RegExp(`\\b(${[...ENTREES].join('|')})\\(`)
function entreesAppelees(fichier: string, texte: string): string[] {
  // Le filtre bon marché d'abord : seuls les textes qui nomment une entrée suivie d'une parenthèse s'analysent.
  if (!NOMME_UNE_ENTREE.test(texte)) return []
  const f = ts.createSourceFile(fichier, texte, ts.ScriptTarget.Latest, true, fichier.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const importees = new Set<string>()
  for (const d of f.statements) {
    const liaisons = ts.isImportDeclaration(d) ? d.importClause?.namedBindings : undefined
    if (liaisons && ts.isNamedImports(liaisons)) for (const e of liaisons.elements) importees.add(e.name.text)
  }
  const trouvees = new Set<string>()
  const visiter = (noeud: ts.Node) => {
    if (ts.isCallExpression(noeud) && ts.isIdentifier(noeud.expression) && ENTREES.has(noeud.expression.text)
      && importees.has(noeud.expression.text)) trouvees.add(noeud.expression.text)
    ts.forEachChild(noeud, visiter)
  }
  visiter(f)
  return [...trouvees]
}

function fautes(): Record<string, number> {
  const releve: Record<string, number> = {}
  for (const chemin of sources(RACINE)) {
    const fichier = relative(RACINE, chemin).split('\\').join('/')
    if (MODULES_DES_ENTREES.has(fichier)) continue
    const texte = readFileSync(chemin, 'utf8')
    if (entreesAppelees(fichier, texte).length > 0 && !PREPARATION.test(texte)) releve[fichier] = 1
  }
  return releve
}

let releve: Record<string, number>
beforeAll(() => { releve = fautes() })

describe('PATIENT-FEC-Q1 : les appelants des compositions et des exports d’une pièce', () => {
  it('chaque fichier qui compose ou exporte sans la règle est une exception comptée, et aucune n’est de trop', () => {
    expect(releve).toEqual(EXCEPTIONS)
  })

  it('le scanner voit : un appel planté sans la préparation est relevé, un commentaire ne l’est pas', () => {
    const importe = "import { numeroterFec } from './fec'\n"
    expect(entreesAppelees('x.ts', `${importe}const n = numeroterFec(a, b)`)).toEqual(['numeroterFec'])
    expect(entreesAppelees('x.ts', 'const n = numeroterFec(a, b)')).toEqual([])
    expect(entreesAppelees('x.ts', `${importe}// numeroterFec(a, b)\nconst y = 1`)).toEqual([])
    expect(PREPARATION.test('const p = piecesAuxEcritures(pieces, regle)')).toBe(true)
  })

  it('le drapeau ne se lève pas tant qu’un appelant compose sans la règle', () => {
    if (TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU) expect(EXCEPTIONS).toEqual({})
    else expect(Object.keys(EXCEPTIONS).length).toBeGreaterThan(0)
  })
})
