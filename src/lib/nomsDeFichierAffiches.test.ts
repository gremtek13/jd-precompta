import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

// UN NOM DE FICHIER AFFICHÉ PORTE `.nom-fichier` (relecture du 12/12/2026 ; CLAUDE.md, « Conventions de développement » : « un
// nom de fichier porte `.nom-fichier` »). Un nom de fichier est un seul « mot » sans espace — « releve_compte_courant_2025_
// definitif_signe.pdf » — que le navigateur ne coupe pas : dans une cellule ou une carte étroite, il élargit le tableau ou
// déborde du téléphone. `.nom-fichier` (index.css) le laisse passer à la ligne n'importe où. La règle n'était gardée par rien :
// la relecture du matin en a trouvé neuf oubliés, à la main.
//
// LE SCANNER PART DE TOUT : chaque fichier `.tsx` de src/ hors des tests, lu par le compilateur (jamais la ligne). Chaque
// expression ENFANT d'un élément JSX — ce qui s'affiche, pas un attribut (`title`, `aria-label`, une prop) — qui lit
// `nom_fichier`, `nomFichier` ou le `.name` d'un `file` ou d'un `fichier` (`file.name`, `f.file.name`) (hors de la condition d'un `? :` ou de la gauche d'un `&&`, qui ne s'affichent pas)
// doit vivre dans un élément, lui-même ou un ancêtre, dont la classe porte `nom-fichier`. Une exception porte sa raison et son
// nombre ; un plancher distingue « zéro faute » d'« aveugle » ; un défaut planté prouve que le scanner mord.

const RACINE = new URL('../', import.meta.url).pathname

function sources(dossier: string): { chemin: string; texte: string }[] {
  const resultat: { chemin: string; texte: string }[] = []
  for (const entree of readdirSync(dossier, { withFileTypes: true })) {
    const chemin = join(dossier, entree.name)
    if (entree.isDirectory()) resultat.push(...sources(chemin))
    else if (entree.name.endsWith('.tsx') && !entree.name.endsWith('.test.tsx')) {
      resultat.push({ chemin: chemin.slice(RACINE.length), texte: readFileSync(chemin, 'utf8') })
    }
  }
  return resultat
}

const estJsx = (n: ts.Node) => ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n)

/** `file`, `fichier`, ou une propriété de ce nom (`f.file`) : un `File` du navigateur, dont `.name` est le nom du fichier. */
const estUnFichier = (n: ts.Expression): boolean => {
  const nom = ts.isIdentifier(n) ? n.text : ts.isPropertyAccessExpression(n) ? n.name.text : null
  return nom === 'file' || nom === 'fichier'
}

/** L'expression lit-elle un nom de fichier, là où elle s'affiche ? Ne descend ni dans un JSX imbriqué (jugé à part), ni dans
 * une condition (`a ? b : c` : `a` ; `a && b` : `a`), qui choisit ce qui s'affiche sans s'afficher. */
function litUnNomDeFichier(expression: ts.Node): boolean {
  let trouve = false
  const visiter = (n: ts.Node): void => {
    // Une fonction à corps de bloc (`map((r) => { const nom = r.nom_fichier; return <li>…</li> })`) : ses déclarations ne
    // s'affichent pas, et ce qu'elle rend en JSX est jugé à part. Seule une flèche à expression (`map((p) => p.nom_fichier)`)
    // rend ce qu'elle lit.
    if (trouve || estJsx(n)) return
    if ((ts.isArrowFunction(n) || ts.isFunctionExpression(n)) && ts.isBlock(n.body)) return
    if (ts.isIdentifier(n) && (n.text === 'nom_fichier' || n.text === 'nomFichier')) { trouve = true; return }
    if (ts.isPropertyAccessExpression(n) && n.name.text === 'name' && estUnFichier(n.expression)) {
      trouve = true
      return
    }
    if (ts.isConditionalExpression(n)) { visiter(n.whenTrue); visiter(n.whenFalse); return }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) { visiter(n.right); return }
    ts.forEachChild(n, visiter)
  }
  visiter(expression)
  return trouve
}

/** La classe d'un élément porte-t-elle `nom-fichier` (un texte, un gabarit ou une expression qui la nomme) ? */
function porteLaClasse(ouvrant: ts.JsxOpeningElement | ts.JsxSelfClosingElement): boolean {
  return ouvrant.attributes.properties.some((a) => ts.isJsxAttribute(a) && a.name.getText() === 'className'
    && a.initializer !== undefined && /(^|[^\w-])nom-fichier([^\w-]|$)/.test(a.initializer.getText()))
}

/** L'expression vit-elle dans un élément — elle-même enfant, ou un ancêtre — qui porte la classe ? */
function sousLaClasse(n: ts.Node): boolean {
  for (let p: ts.Node | undefined = n.parent; p !== undefined; p = p.parent) {
    if (ts.isJsxElement(p) && porteLaClasse(p.openingElement)) return true
  }
  return false
}

/** L'élément JSX le plus proche qui contient le nœud : son nom de balise (`option`, `td`, `Composant`…). */
function baliseLaPlusProche(n: ts.Node): string | null {
  for (let p: ts.Node | undefined = n.parent; p !== undefined; p = p.parent) {
    if (ts.isJsxElement(p)) return p.openingElement.tagName.getText()
  }
  return null
}

/**
 * Ce que le scanner lit d'une source : les noms de fichier affichés (`affiches`, le plancher), ceux qui vivent dans un `<option>`
 * (`options` : le navigateur rend la liste déroulante lui-même, une classe n'y fait rien — comptés à part, jamais des fautes),
 * et ceux qui ne vivent sous aucune `.nom-fichier` (`fautes`, en `ligne: texte`).
 */
export function nomsDeFichier(texte: string, nom = 'source.tsx'): { affiches: number; options: number; fautes: string[] } {
  const source = ts.createSourceFile(nom, texte, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const bilan = { affiches: 0, options: 0, fautes: [] as string[] }
  const visiter = (n: ts.Node): void => {
    if (ts.isJsxExpression(n) && n.expression !== undefined && (ts.isJsxElement(n.parent) || ts.isJsxFragment(n.parent))
      && litUnNomDeFichier(n.expression)) {
      bilan.affiches += 1
      if (baliseLaPlusProche(n) === 'option') bilan.options += 1
      else if (!sousLaClasse(n)) {
        const ligne = source.getLineAndCharacterOfPosition(n.getStart()).line + 1
        bilan.fautes.push(`${ligne}: ${n.getText().replace(/\s+/g, ' ').slice(0, 90)}`)
      }
    }
    ts.forEachChild(n, visiter)
  }
  visiter(source)
  return bilan
}

// Les exceptions, chacune avec sa raison et son nombre exact (un nombre qui change est une faute : à relire).
const EXCEPTIONS: Record<string, { nombre: number; raison: string }> = {
  'pages/DerniersEnvoisAccueil.tsx': {
    nombre: 1,
    raison: '`.feed-fichier` tient le nom sur une ligne et le coupe en points de suspension (index.css) : le fil choisit de tronquer, rien ne déborde',
  },
  'pages/DossiersList.tsx': { nombre: 1, raison: 'le même fil, sous `.feed-fichier`' },
  'pages/dossier/DocumentsTab.tsx': {
    nombre: 1,
    raison: 'le libellé de « Retrouver le texte lu » pendant la relecture : un `.btn` (une ligne, `white-space: nowrap`), où la classe ne ferait rien',
  },
  'pages/dossier/PiecesTab.tsx': { nombre: 1, raison: 'le même libellé de bouton, pendant la relecture des pièces' },
}

// Les noms dans un `<option>` : toutes les listes déroulantes de l'application qui proposent un fichier, au nombre près.
const OPTIONS_ATTENDUES = 5

describe('un nom de fichier affiché porte `.nom-fichier`', () => {
  const lus = sources(RACINE).map(({ chemin, texte }) => ({ chemin, ...nomsDeFichier(texte, chemin) }))

  it('partout dans src/, hors des exceptions comptées', () => {
    const fautes = Object.fromEntries(lus.filter((l) => l.fautes.length > 0).map((l) => [l.chemin, l.fautes]))
    const restantes = Object.entries(fautes).filter(([chemin, f]) => EXCEPTIONS[chemin]?.nombre !== f.length)
    expect(Object.fromEntries(restantes)).toEqual({})
    for (const [chemin, { nombre }] of Object.entries(EXCEPTIONS)) expect(fautes[chemin]?.length ?? 0, chemin).toBe(nombre)
  })

  it('compte les noms des listes déroulantes, au nombre près', () => {
    expect(lus.reduce((s, l) => s + l.options, 0)).toBe(OPTIONS_ATTENDUES)
  })

  it('n’est pas aveugle : il voit les noms affichés de l’application', () => {
    expect(lus.reduce((s, l) => s + l.affiches, 0)).toBeGreaterThanOrEqual(40)
  })

  it('mord sur un défaut planté, et laisse passer la classe sur l’élément ou un ancêtre', () => {
    const plante = `export function A({ p, file, f, liste }) {
  return <table><tbody><tr>
    <td>{p.tiers ?? p.nom_fichier}</td>
    <td title={p.nom_fichier}>{file.name}</td>
    <td className="nom-fichier">{p.nom_fichier}</td>
    <td className={\`x nom-fichier\`}><span>{nomFichier}</span></td>
    <td>{p.nom_fichier ? 'oui' : 'non'}</td>
    <td>{file && <b className="nom-fichier">{file.name}</b>}</td>
    <td className="nom-fichiers">{p.nom_fichier}</td>
    <td>{f.fichier.name}</td>
    <td><select><option>{p.nom_fichier}</option></select></td>
    <td>{liste.map((x) => x.nom_fichier).join(', ')}</td>
    <td>{liste.map((x) => { const n = x.nom_fichier; return <i className="nom-fichier">{n}</i> })}</td>
  </tr></tbody></table>
}`
    const bilan = nomsDeFichier(plante)
    expect(bilan.fautes.map((f) => f.split(':')[0])).toEqual(['3', '4', '9', '10', '12'])
    expect(bilan.options).toBe(1)
    expect(bilan.affiches).toBe(9)
  })
})
