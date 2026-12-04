import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { CASES_2035, incoherencesDesCases, valeursDesCases } from './cases2035'
import { POSTE_AMORTISSEMENTS } from './declaration2035'
import type { Declaration2035, LigneDeclaration } from './declaration2035'
import { ancragesDesCodes } from './gabarit2035'
import type { PageFormulaire } from './gabarit2035'
import {
  AUCUNE_SAISIE_2035, CASES_SAISIES_2035, CASES_SCM_ET_ETABLISSEMENT_PREVUES, casesSaisies2035, CODES_SAISISSABLES_2035,
  CODES_SCM_ET_ETABLISSEMENT, lireSaisie2035,
} from './saisies2035'
import type { CodeSaisie2035, Saisie2035 } from './saisies2035'

// QUATRE CASES DE LA 2035-B OUVERTES À LA SAISIE (conception 66, docs/conceptions/66-cases-de-la-2035-a-saisir.md) : CD et CM,
// la quote-part d'une société civile de moyens (notice 2035-NOT-SD 2026, renvoi (18)), CG, les frais d'établissement étalés
// (renvoi (19)), BE, le « dont » de CH (renvoi (20)). Leur migration est préparée
// (supabase/preparees/20261204235500_cases_scm_et_etablissement.sql) et leur drapeau baissé : la 2035 d'hier, puis, levé, la
// 2035 qui les compte aux bons totaux.

const PRODUCTION = readFileSync('supabase/schema/20261107172059_saisies_2035.sql', 'utf8')
const PREPAREE = readFileSync('supabase/preparees/20261204235500_cases_scm_et_etablissement.sql', 'utf8')
const codesDeLaContrainte = (texte: string) =>
  [...(/constraint saisies_2035_code check \(code in \(([^)]*)\)\)/.exec(texte)?.[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1])

const ligne = (o: Partial<LigneDeclaration>): LigneDeclaration =>
  ({ poste: 'Achats', nature: 'depense', montant: 100, nbPieces: 1, nbMouvements: 0, nbEncaissements: 0, ...o })

const declaration = (o: Partial<Declaration2035>): Declaration2035 => ({
  annee: 2025, recettes: [], depenses: [], totalRecettes: 0, totalDepenses: 0, resultat: 0,
  exclusions: {
    sansPoste: [], sansDate: [], sansMontant: [], mouvementsSansPoste: [], mouvementsHorsResultat: [], exemplairesDeFacturesSources: [],
    ventesFactureesEcartees: [], fraisSansPoste: [], recettesDeCaisseSansPoste: [], recettesDeCaisseSansProduit: [],
  },
  sansPaiementConnu: [], indemnitesKilometriques: null, contributions: [], ventesFactureesEnExcedent: [], ...o,
})

// UN PRATICIEN EN SOCIÉTÉ CIVILE DE MOYENS : 80 000 € de recettes ; 12 000 € versés à la société pour sa part des charges
// communes, ventilés selon leur nature comme la notice le veut (renvoi (18) : loyer, énergie, secrétariat et fournitures, lignes 15,
// 17 à 22 et 26 à 30) ; 9 000 € de cotisations personnelles ; 2 000 € de dotation aux amortissements. La 2036 de la société lui
// attribue en outre 300 € de bénéfice (des produits qu'elle a reçus de tiers, au-delà de ses charges).
const EN_SCM = declaration({
  recettes: [ligne({ poste: 'Recettes', nature: 'recette', montant: 80_000 })],
  depenses: [
    ligne({ poste: 'Loyer et charges locatives', montant: 7_000 }),
    ligne({ poste: 'Chauffage, eau, gaz, électricité', montant: 2_000 }),
    ligne({ poste: 'Fournitures de bureau', montant: 3_000 }),
    ligne({ poste: 'Charges sociales personnelles', montant: 9_000 }),
    ligne({ poste: POSTE_AMORTISSEMENTS, montant: 2_000 }),
  ],
})

const s = (code: CodeSaisie2035, centimes: number): Saisie2035 => ({ code, centimes, noteAnnexe: null })
const chiffres = (saisies: readonly Saisie2035[]) => {
  const { valeurs } = valeursDesCases(EN_SCM, saisies)
  return Object.fromEntries(['AG', 'BR', 'CA', 'CD', 'CE', 'CG', 'BE', 'CH', 'CM', 'CN', 'CP', 'CR', 'DD'].map((c) => [c, valeurs.get(c)]))
}

describe('le drapeau baissé : la 2035, le PDF et le FEC d’hier', () => {
  it('le drapeau est baissé, et la liste des cases saisies est celle de la contrainte en production, dans son ordre', () => {
    expect(CASES_SCM_ET_ETABLISSEMENT_PREVUES).toBe(false)
    expect(casesSaisies2035(false).map((c) => c.code)).toEqual(codesDeLaContrainte(PRODUCTION))
    expect(CASES_SAISIES_2035.map((c) => c.code)).toEqual(codesDeLaContrainte(PRODUCTION))
  })

  it('une ligne lue de CD, CG, BE ou CM n’est pas crue : la lecture se dit incomplète, aucun calcul ne s’en sert', () => {
    for (const code of CODES_SCM_ET_ETABLISSEMENT) {
      expect(lireSaisie2035({ annee: 2025, code, centimes: 30000, note_annexe: null }), code).toBeNull()
    }
  })

  it('sans saisie, la 2035 est celle d’hier au centime : les quatre cases à zéro, les totaux inchangés', () => {
    expect(chiffres(AUCUNE_SAISIE_2035)).toEqual({
      AG: 80_000, BR: 21_000, CA: 59_000, CD: 0, CE: 59_000, CG: 0, BE: 0, CH: 2_000, CM: 0, CN: 2_000, CP: 57_000, CR: 0,
      DD: 66_000,
    })
  })

  it('le FEC ne lit aucune saisie de la 2035 : aucun module de ses exports n’importe les saisies ni les cases', () => {
    const modules = readdirSync('src/lib').filter((n) => /^(fec|champsBncDuFec|profil|ecrituresLibresDesExports|ventesFactureesDesExports|pisteDAudit)/.test(n) && n.endsWith('.ts') && !n.includes('.test.'))
    expect(modules.length).toBeGreaterThan(3)
    for (const n of modules) {
      const texte = readFileSync(`src/lib/${n}`, 'utf8')
      expect(texte, n).not.toMatch(/from '\.\/saisies2035'|valeursDesCases/)
    }
  })
})

describe('le drapeau levé : les quatre cases, à leur place', () => {
  it('la liste est celle de la contrainte de la préparée, dans l’ordre du formulaire : CC, CD, CG, BE, CL et ses « dont », CM, DE, DB', () => {
    const codes = casesSaisies2035(true).map((c) => c.code)
    expect(codes).toEqual(codesDeLaContrainte(PREPAREE))
    expect(codes.filter((c) => !CODES_SCM_ET_ETABLISSEMENT.includes(c))).toEqual(codesDeLaContrainte(PRODUCTION))
    expect(codes.slice(0, 5)).toEqual(['CC', 'CD', 'CG', 'BE', 'CL'])
    expect(codes.slice(-3)).toEqual(['CM', 'DE', 'DB'])
    for (const c of casesSaisies2035(true).filter((x) => CODES_SCM_ET_ETABLISSEMENT.includes(x.code))) {
      expect(c.noteAnnexe, c.code).toBe(false)
      expect(c.phrase.length, c.code).toBeGreaterThan(40)
      expect(['(18)', '(19)', '(20)'], c.code).toContain(c.renvoi)
    }
  })

  it('chacune est au tableau des cases, « saisie du cabinet » ; BE est le « dont » de CH', () => {
    for (const code of CODES_SCM_ET_ETABLISSEMENT) {
      expect(CASES_2035.find((c) => c.code === code), code).toMatchObject({ saisieCabinet: true, formulaire: '2035-B', cadre: 'resultat' })
    }
    expect(CASES_2035.find((c) => c.code === 'BE')?.sousCaseDe).toBe('CH')
  })

  it('CB et CK ne se saisissent pas : la sortie d’une immobilisation les calcule, et une saisie s’y ajouterait', () => {
    expect(CODES_SAISISSABLES_2035.has('CB')).toBe(false)
    expect(CODES_SAISISSABLES_2035.has('CK')).toBe(false)
    expect(PREPAREE).not.toMatch(/'CB'|'CK'/)
    expect(() => valeursDesCases(EN_SCM, [{ code: 'CB' as CodeSaisie2035, centimes: 100, noteAnnexe: null }])).toThrow(/CB/)
    expect(() => valeursDesCases(EN_SCM, [{ code: 'CK' as CodeSaisie2035, centimes: 100, noteAnnexe: null }])).toThrow(/CK/)
  })
})

describe('le moteur les compte aux bons totaux (renvois 18 à 20 ; lignes 38, 45 et 46)', () => {
  it('300 € de bénéfice de la SCM en CD : la ligne 38 et le bénéfice en gagnent 300, les 12 000 € de charges restent au cadre 3', () => {
    expect(chiffres([s('CD', 30_000)])).toEqual({
      AG: 80_000, BR: 21_000, CA: 59_000, CD: 300, CE: 59_300, CG: 0, BE: 0, CH: 2_000, CM: 0, CN: 2_000, CP: 57_300, CR: 0,
      // Le revenu brut social part de CE − CN (renvoi (26)) : il suit, 66 000 + 300.
      DD: 66_300,
    })
  })

  it('300 € de déficit de la SCM en CM : la ligne 45 en gagne 300, le bénéfice en perd 300', () => {
    expect(chiffres([s('CM', 30_000)])).toMatchObject({ CE: 59_000, CM: 300, CN: 2_300, CP: 56_700, DD: 65_700 })
  })

  it('un déficit de SCM plus fort que le résultat fait passer au déficit (CR), jamais un bénéfice négatif', () => {
    expect(chiffres([s('CM', 6_000_000)])).toMatchObject({ CN: 62_000, CP: 0, CR: 3_000 })
  })

  it('CG, la part de l’année des frais d’établissement étalés (5 000 € sur cinq ans), se retranche à la ligne 45', () => {
    expect(chiffres([s('CG', 100_000)])).toMatchObject({ CE: 59_000, CG: 1_000, CN: 3_000, CP: 56_000, DD: 65_000 })
  })

  it('BE détaille CH sans changer aucun total ; plus forte que CH, elle se dit incohérente (et retient la validation)', () => {
    const { valeurs } = valeursDesCases(EN_SCM, [s('BE', 40_000)])
    expect(Object.fromEntries(['BE', 'CH', 'CN', 'CP'].map((c) => [c, valeurs.get(c)]))).toEqual({ BE: 400, CH: 2_000, CN: 2_000, CP: 57_000 })
    expect(incoherencesDesCases(valeurs)).toEqual([])
    const trop = valeursDesCases(EN_SCM, [s('BE', 250_000)]).valeurs
    expect(incoherencesDesCases(trop).map((i) => i.porteuse.code)).toEqual(['CH'])
  })

  it('les quatre ensemble : chacune à son total, une fois', () => {
    expect(chiffres([s('CD', 30_000), s('CG', 100_000), s('BE', 40_000), s('CM', 20_000)]))
      .toMatchObject({ CE: 59_300, CN: 3_200, CP: 56_100, DD: 65_100 })
  })
})

describe('le PDF les imprime à leur place, sur le modèle 2026', () => {
  // Relevé sur le modèle le 04/12/2026 : BE n'est pas dans une colonne intérieure, comme les « dont » de la 2035-A ou de CL ; elle a
  // sa rangée à elle, sous CH et au-dessus de CK, dans la colonne des montants. Une case « dont » quand même (renvoi (20)) : la
  // ligne 45 totalise les lignes 39 à 44, et BE est dans la ligne 41.
  it('CD, CG et CM dans la colonne des montants de la 2035-B ; BE aussi, sur sa rangée, entre CH et CK', async () => {
    const donnees = new Uint8Array(readFileSync('public/formulaires/2035-sd-2026.pdf'))
    const doc = await pdfjs.getDocument({ data: donnees }).promise
    const pages: PageFormulaire[] = []
    for (let n = 1; n <= 2; n++) {
      const page = await doc.getPage(n)
      const fragments = (await page.getTextContent()).items.filter((i) => 'str' in i).map((i) => {
        const t = i as { str: string; transform: number[]; width: number; height: number }
        return { texte: t.str, x: t.transform[4], y: t.transform[5], largeur: t.width, hauteur: t.height }
      })
      const ops = await page.getOperatorList()
      const filets = []
      for (let i = 0; i < ops.fnArray.length; i++) {
        if (ops.fnArray[i] !== pdfjs.OPS.constructPath) continue
        const boite = ops.argsArray[i][2] as number[] | undefined
        if (!boite) continue
        const [x0, y0, x1, y1] = boite
        if (x1 - x0 <= 2 && y1 - y0 > 4) filets.push({ x: (x0 + x1) / 2, y0, y1 })
      }
      pages.push({ fragments, filets })
    }
    // Le jeu de codes du tableau des cases, comme `planDeRemplissage` le lit (`ancragesDesCases`).
    const ancrages = ancragesDesCodes(pages, new Set(CASES_2035.map((c) => c.code)))
    const ch = ancrages.get('CH')!
    expect(ch.page).toBe(2)
    for (const code of ['CD', 'CG', 'CM']) {
      const a = ancrages.get(code)
      expect(a, code).toBeDefined()
      expect(a!.page, code).toBe(2)
      expect(Math.abs(a!.xDroite - ch.xDroite), code).toBeLessThan(2)
    }
    const be = ancrages.get('BE')
    const ck = ancrages.get('CK')!
    expect(be?.page).toBe(2)
    expect(Math.abs(be!.xDroite - ch.xDroite)).toBeLessThan(2)
    expect(be!.y).toBeLessThan(ch.y)
    expect(be!.y).toBeGreaterThan(ck.y)
  })
})
