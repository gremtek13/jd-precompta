import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as nir from './numeroDeSecuriteSociale'
import { CODE_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU } from './refusDesNumerosDeSecuriteSociale'
import { executerModule } from '../test/compilationSeparee'

// LA COPIE DU NUMÉRO DE SÉCURITÉ SOCIALE DANS extract-piece (PATIENT-DOC-Q1 (A), préparé le 24/12/2026) : la règle
// (`numeroDeSecuriteSociale`, de src/lib/numeroDeSecuriteSociale.ts) qui juge la LECTURE de Textract avant que rien ne parte au
// modèle de citation ni ne revienne à l'appelant. La fonction est auto-portée : le bloc est-il AU CARACTÈRE PRÈS celui de src/lib,
// exécuté seul rend-il ce que rend le module, une mutation du bloc se voit-elle, et la fonction s'en sert-elle au bon endroit,
// sous sa constante ? Le comportement en HTTP (baissée, la lecture d'hier ; levée, 422 sans modèle) : edgeNumerosDeSecuriteSociale.test.ts.

const FONCTION = readFileSync(new URL('../../supabase/functions/extract-piece/index.ts', import.meta.url), 'utf8')
const SOURCE = readFileSync(new URL('./numeroDeSecuriteSociale.ts', import.meta.url), 'utf8')

function blocDe(source: string, ou: string): string {
  const debut = '// ── DÉBUT COPIE numeroDeSecuriteSociale '
  const fin = '// ── FIN COPIE numeroDeSecuriteSociale '
  const d = source.indexOf(debut)
  const f = source.indexOf(fin)
  expect(d, `bornes du bloc introuvables dans ${ou}`).toBeGreaterThan(-1)
  expect(source.indexOf(debut, d + 1), `le bloc est présent deux fois dans ${ou}`).toBe(-1)
  expect(f, `le bloc n'est pas refermé dans ${ou}`).toBeGreaterThan(d)
  return source.slice(d, source.indexOf('\n', f) + 1)
}

type CopieNir = Pick<typeof nir, 'nombreDeNumerosDeSecuriteSociale' | 'porteUnNumeroDeSecuriteSociale'>

// Des lectures comme Textract les rend, des numéros FICTIFS (l'exemple de l'INSEE, et des communes 999) : chaque disposition, la
// Corse, un numéro provisoire, des faux-semblants (un IBAN, un SIRET suivi de chiffres, un montant, une clé fausse).
const LECTURES: string[][] = [
  ['FEUILLE DE SOINS', 'N° d’immatriculation 1 21 12 77 131 232 50'],
  ['Assuré : 121127713123250', 'Bénéficiaire : 2 85 07 2A 999 456 22'],
  ['1 2 1 1 2 7 7 1 3 1 2 3 2 5 0'],
  ['7 85 07 75 999 123 48 (numéro provisoire)'],
  ['IBAN FR76 3000 6000 0112 3456 7890 189', 'SIRET 12345678900012 12', 'Total 121127713123250,00 €'],
  ['1 21 12 77 131 232 51'],
  [],
]

describe('la copie du numéro de sécurité sociale dans extract-piece', () => {
  it('au caractère près le bloc de src/lib', () => {
    expect(blocDe(FONCTION, 'extract-piece')).toBe(blocDe(SOURCE, 'numeroDeSecuriteSociale.ts'))
  })

  it('exécutée seule, elle rend ce que rend le module — et le garde mord', () => {
    const copie = executerModule<CopieNir>(blocDe(FONCTION, 'extract-piece'))
    const verdicts = (m: CopieNir) => LECTURES.map((lignes) => [m.porteUnNumeroDeSecuriteSociale(lignes), m.nombreDeNumerosDeSecuriteSociale(lignes)])
    expect(verdicts(nir)).toEqual([[true, 1], [true, 2], [true, 1], [true, 1], [false, 0], [false, 0], [false, 0]])
    expect(verdicts(copie)).toEqual(verdicts(nir))
    // La clé ôtée du jugement : tout corps bien formé passerait, la clé fausse comprise.
    const mutee = executerModule<CopieNir>(blocDe(FONCTION, 'extract-piece').replace('return Number(cle) === 97 - reste', 'return reste >= 0'))
    expect(verdicts(mutee)).not.toEqual(verdicts(nir))
  })

  it('extract-piece s’en sert sur sa lecture, sous sa constante, après le bordereau et avant le modèle, sous le code du navigateur', () => {
    const horsBloc = FONCTION.replace(blocDe(FONCTION, 'extract-piece'), '')
    expect(horsBloc).not.toMatch(/function porteUnNumeroDeSecuriteSociale\b/)
    const lecture = horsBloc.indexOf('const lignes = lignesOcr(blocks)')
    const bordereau = horsBloc.indexOf('if (porteLaFormeDUnBordereau([{ lignes }])) {')
    const jugement = horsBloc.indexOf('if (REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE && porteUnNumeroDeSecuriteSociale(lignes)) {')
    expect(lecture).toBeGreaterThan(-1)
    expect(bordereau).toBeGreaterThan(lecture)
    expect(jugement).toBeGreaterThan(bordereau)
    expect(jugement).toBeLessThan(horsBloc.indexOf('await citerChamps(lignes.join("\\n")'))
    expect(horsBloc.split('porteUnNumeroDeSecuriteSociale(').length - 1).toBe(1)
    expect(horsBloc).toContain('return json({ error: REFUS_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU, code: CODE_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU }, 422)')
    // Le même code que lib/refusDesNumerosDeSecuriteSociale.ts, que lectureAuDepot.test.ts lit.
    expect(horsBloc).toContain(`const CODE_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU = "${CODE_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU}"`)
  })
})
