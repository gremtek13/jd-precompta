// LE DOCUMENT DES VALEURS À GUETTER NE DÉRIVE PAS DU CODE (MILL2027-Q1, décision du cabinet du 19/12/2026 : « la session, à chaque
// reprise, sur une liste datée »). docs/valeurs-a-guetter.md nomme, pour chaque valeur que l'application attend année après année,
// le fichier où elle se saisit et sa constante. Un fichier déplacé ou une constante renommée ferait relire à la session un endroit
// qui n'existe plus : ce test refuse l'un et l'autre.
//
// La règle du scanner : il part de TOUTES les lignes « **Où :** » du document, jamais d'une liste tenue ici. Sur une telle ligne,
// chaque texte entre accents graves qui contient une barre oblique est un chemin, relatif à la racine du dépôt, qui doit exister ;
// chaque autre est un identifiant, qui doit se lire comme un mot entier dans l'un des fichiers de la même ligne. Une forme non
// reconnue (ni chemin ni identifiant) est une faute. Des planchers distinguent « zéro faute » d'« aveugle » : un document vidé, ou
// des lignes « Où » qu'on n'aurait plus su lire, ne passent pas pour justes.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const RACINE = new URL('../../', import.meta.url).pathname
const DOCUMENT = 'docs/valeurs-a-guetter.md'

// Les planchers, relevés le 19/12/2026 : 21 entrées, 29 lignes « Où », 36 identifiants. Ils ne montent qu'à la main.
const PLANCHER_DES_ENTREES = 21
const PLANCHER_DES_LIGNES_OU = 29
const PLANCHER_DES_IDENTIFIANTS = 36

const texte = readFileSync(join(RACINE, DOCUMENT), 'utf8')
const lignes = texte.split('\n')

/** Une ligne « Où » avec ce qu'elle nomme, entre accents graves. */
interface LigneOu { numero: number; chemins: string[]; identifiants: string[]; inconnus: string[] }

const CHEMIN = /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+$/
const IDENTIFIANT = /^[A-Za-z_][A-Za-z0-9_]*$/

function lireLesLignesOu(): LigneOu[] {
  const rendu: LigneOu[] = []
  lignes.forEach((ligne, i) => {
    if (!/^- \*\*Où :\*\*/.test(ligne)) return
    const nommes = [...ligne.matchAll(/`([^`]+)`/g)].map((m) => m[1])
    const chemins: string[] = []
    const identifiants: string[] = []
    const inconnus: string[] = []
    for (const n of nommes) {
      if (n.includes('/')) (CHEMIN.test(n) ? chemins : inconnus).push(n)
      else (IDENTIFIANT.test(n) ? identifiants : inconnus).push(n)
    }
    rendu.push({ numero: i + 1, chemins, identifiants, inconnus })
  })
  return rendu
}

const lignesOu = lireLesLignesOu()

describe('docs/valeurs-a-guetter.md', () => {
  it('porte la règle de relecture et la date de la dernière relecture', () => {
    expect(texte).toMatch(/à chaque\s+reprise/)
    expect(texte).toMatch(/\*\*Dernière relecture : \d{2}\/\d{2}\/\d{4}\*\*/)
  })

  it('a au moins ses entrées et ses lignes « Où » (sinon le scanner serait aveugle)', () => {
    const entrees = lignes.filter((l) => /^### \d+\. /.test(l))
    expect(entrees.length).toBeGreaterThanOrEqual(PLANCHER_DES_ENTREES)
    expect(lignesOu.length).toBeGreaterThanOrEqual(PLANCHER_DES_LIGNES_OU)
    expect(lignesOu.flatMap((l) => l.identifiants).length).toBeGreaterThanOrEqual(PLANCHER_DES_IDENTIFIANTS)
    // Chaque entrée dit où sa valeur se saisit, et son état.
    const blocs = texte.split(/\n(?=### \d+\. )/).slice(1)
    for (const bloc of blocs) {
      expect(bloc, bloc.split('\n')[0]).toMatch(/^- \*\*Où :\*\*/m)
      expect(bloc, bloc.split('\n')[0]).toMatch(/^- \*\*État au \d{2}\/\d{2}\/\d{4} :\*\*/m)
    }
  })

  it('chaque ligne « Où » nomme au moins un fichier, et rien d’une forme inconnue', () => {
    for (const l of lignesOu) {
      expect(l.chemins.length, `ligne ${l.numero}`).toBeGreaterThan(0)
      expect(l.inconnus, `ligne ${l.numero}`).toEqual([])
    }
  })

  it('chaque fichier nommé existe', () => {
    const manquants = lignesOu.flatMap((l) => l.chemins.filter((c) => !existsSync(join(RACINE, c))).map((c) => `ligne ${l.numero} : ${c}`))
    expect(manquants).toEqual([])
  })

  it('chaque constante nommée se lit encore dans l’un des fichiers de sa ligne', () => {
    const fautes: string[] = []
    for (const l of lignesOu) {
      const contenus = l.chemins
        .map((c) => join(RACINE, c))
        .filter((c) => existsSync(c) && statSync(c).isFile() && !c.endsWith('.pdf'))
        .map((c) => readFileSync(c, 'utf8'))
      for (const id of l.identifiants) {
        const mot = new RegExp(`(^|[^A-Za-z0-9_])${id}([^A-Za-z0-9_]|$)`)
        if (!contenus.some((c) => mot.test(c))) fautes.push(`ligne ${l.numero} : ${id}`)
      }
    }
    expect(fautes).toEqual([])
  })

  it('le scanner mord : un identifiant planté introuvable serait une faute', () => {
    const mot = new RegExp('(^|[^A-Za-z0-9_])PLAFONDS_SECURITE_SOCIALE_2099([^A-Za-z0-9_]|$)')
    const contenu = readFileSync(join(RACINE, 'src/lib/voletSocialPamc.ts'), 'utf8')
    expect(mot.test(contenu)).toBe(false)
    expect(CHEMIN.test('src/lib/inexistant.ts') && !existsSync(join(RACINE, 'src/lib/inexistant.ts'))).toBe(true)
  })
})
