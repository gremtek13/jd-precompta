import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// L'ORGANISME QU'UN FICHIER NE NOMME PAS, SOUS UNE SEULE FORME (parcours de la démonstration, 04/12/2026) : `ORGANISME_NON_DIT`
// (lib/regimesAssuranceMaladie.ts). Le scanner part de TOUS les modules et écrans de l'assurance maladie (leur nom le dit) et y
// relève chaque littéral qui écrit « non dit » ; une forme hors de la constante est une faute, sauf les exceptions nommées et
// comptées ci-dessous, qui ne disent pas un organisme.
const EXCEPTIONS: Readonly<Record<string, number>> = {
  // Un des deux codes d'un organisme manque, pas l'organisme : l'accord suit le nom (lib/duContrePayeVue.ts,
  // lib/factureAssuranceMaladieVue.ts).
  'régime non dit': 2,
  'caisse non dite': 1,
  // Le nombre de rejets qu'un export ne donne pas (lib/paiementsAssuranceMaladieVue.ts) : pas un organisme.
  'non dit par le fichier': 2,
}

const RACINE = join(__dirname, '..')
const fichiers = ['lib', 'components', 'pages', 'pages/dossier']
  .flatMap((d) => readdirSync(join(RACINE, d)).map((f) => join(d, f)))
  .filter((f) => /assuranceMaladie|duContrePaye|regimesAssurance/i.test(f) && /\.tsx?$/.test(f) && !/\.test\./.test(f))

function litterauxNonDits(texte: string): string[] {
  const sansCommentaires = texte.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
    .replace(/\s\/\/.*$/gm, '')
  const relevés: string[] = []
  for (const m of sansCommentaires.matchAll(/(['`])((?:(?!\1)[^\\\n]|\\.)*)\1/g)) {
    for (const n of m[2].matchAll(/[^'`«»]*?\bnon dite?s?\b[^'`«»:,)]*/gi)) relevés.push(n[0].trim())
  }
  return relevés
}

describe('« organisme non dit » : une seule forme dans les écrans de l’assurance maladie', () => {
  it('lit assez de fichiers pour juger (plancher)', () => {
    expect(fichiers.length).toBeGreaterThanOrEqual(10)
  })

  it('aucun littéral « non dit » hors de la constante, sauf les exceptions comptées', () => {
    const compte = new Map<string, number>()
    const fautes: string[] = []
    for (const f of fichiers) {
      for (const r of litterauxNonDits(readFileSync(join(RACINE, f), 'utf8'))) {
        if (f.endsWith('regimesAssuranceMaladie.ts') && r === 'organisme non dit') continue
        if (r in EXCEPTIONS) compte.set(r, (compte.get(r) ?? 0) + 1)
        else fautes.push(`${f} : « ${r} »`)
      }
    }
    expect(fautes).toEqual([])
    expect(Object.fromEntries(compte)).toEqual(EXCEPTIONS)
  })

  it('attrape une forme plantée, et pas la constante', () => {
    expect(litterauxNonDits("return 'organisme complémentaire non dit'")).toEqual(['organisme complémentaire non dit'])
    expect(litterauxNonDits("  // un organisme non dit\nreturn ORGANISME_NON_DIT")).toEqual([])
  })
})
