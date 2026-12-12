import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { CODES_2035E } from './declaration2035E'
import { ancragesDesCases, ancragesDesCodes } from './gabarit2035'
import type { FiletVertical, FragmentTexte, PageFormulaire } from './gabarit2035'
import { decouperAdresse, planDeRemplissage2035E } from './gabarit2035E'
import type { EnteteAnnexe2035E } from './gabarit2035E'

const ENTETE: EnteteAnnexe2035E = { nom: 'Cabinet Test', siret: '12345678901234', adresse: '12 rue des Lilas\n75011 Paris', annee: 2025 }

describe('decouperAdresse — l’adresse se lit à sa forme', () => {
  it('range code postal et commune dans leurs cases quand la dernière ligne les porte', () => {
    expect(decouperAdresse('12 rue des Lilas\n75011 Paris')).toEqual({ voie: '12 rue des Lilas', codePostal: '75011', ville: 'Paris' })
    expect(decouperAdresse('Bâtiment A\r\n12 rue des Lilas\n97400 Saint-Denis'))
      .toEqual({ voie: 'Bâtiment A, 12 rue des Lilas', codePostal: '97400', ville: 'Saint-Denis' })
  })

  it('ramène les blancs multiples à une espace', () => {
    expect(decouperAdresse('  12  rue des Lilas \n 75011   Paris ')).toEqual({ voie: '12 rue des Lilas', codePostal: '75011', ville: 'Paris' })
  })

  it('laisse tout sur la ligne de l’adresse quand la forme n’y est pas', () => {
    // Une seule ligne, un code postal à quatre chiffres, une commune absente : rien n'est découpé au hasard.
    expect(decouperAdresse('12 rue des Lilas 75011 Paris')).toEqual({ voie: '12 rue des Lilas 75011 Paris', codePostal: null, ville: null })
    // Une adresse d'une seule ligne ne se découpe jamais, même quand elle commence par cinq chiffres : rien n'y dit où
    // finit la commune (« 75011 Paris 12 rue des Lilas » rangerait la voie dans la case de la ville).
    expect(decouperAdresse('75011 Paris')).toEqual({ voie: '75011 Paris', codePostal: null, ville: null })
    expect(decouperAdresse('75011 Paris 12 rue des Lilas')).toEqual({ voie: '75011 Paris 12 rue des Lilas', codePostal: null, ville: null })
    expect(decouperAdresse('12 rue des Lilas\n7501 Paris')).toEqual({ voie: '12 rue des Lilas, 7501 Paris', codePostal: null, ville: null })
    expect(decouperAdresse('12 rue des Lilas\n75011')).toEqual({ voie: '12 rue des Lilas, 75011', codePostal: null, ville: null })
  })

  it('ne rend rien d’une adresse absente ou blanche', () => {
    expect(decouperAdresse(null)).toBeNull()
    expect(decouperAdresse(' \n  ')).toBeNull()
  })
})

// LE FORMULAIRE OFFICIEL LIVRÉ DANS LE DÉPÔT, LU POUR DE BON : la page 3 de la liasse BNC 2026 (empreinte identique à
// celle que publie impots.gouv.fr, 2035-sd_5384.pdf). Ce que les données synthétiques ne verraient pas : une case qui
// n'a pas l'ancre attendue, un libellé d'en-tête qui a changé de mots.
async function lirePage(numero: number): Promise<PageFormulaire> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync('public/formulaires/2035-sd-2026.pdf')) }).promise
  const page = await doc.getPage(numero)
  const fragments: FragmentTexte[] = (await page.getTextContent()).items
    .filter((i) => 'str' in i)
    .map((i) => {
      const t = i as { str: string; transform: number[]; width: number; height: number }
      return { texte: t.str, x: t.transform[4], y: t.transform[5], largeur: t.width, hauteur: t.height }
    })
  const ops = await page.getOperatorList()
  const filets: FiletVertical[] = []
  for (let i = 0; i < ops.fnArray.length; i++) {
    if (ops.fnArray[i] !== pdfjs.OPS.constructPath) continue
    const boite = ops.argsArray[i][2] as number[] | undefined
    if (!boite) continue
    const [x0, y0, x1, y1] = boite
    if (x1 - x0 <= 2 && y1 - y0 > 4) filets.push({ x: (x0 + x1) / 2, y0, y1 })
  }
  return { fragments, filets }
}

describe('sur la page 3 du formulaire officiel', () => {
  it('ancre chacune des dix-huit lignes de montant au bord droit de la colonne des montants, dans l’ordre imprimé', async () => {
    const ancrages = ancragesDesCodes([await lirePage(3)], new Set(CODES_2035E))
    expect(CODES_2035E.filter((code) => !ancrages.has(code))).toEqual([])
    for (const code of CODES_2035E) expect(ancrages.get(code)!.xDroite, code).toBeCloseTo(566.3, 0)
    // De haut en bas : chaque ligne sous la précédente.
    const hauteurs = CODES_2035E.map((code) => ancrages.get(code)!.y)
    for (let i = 1; i < hauteurs.length; i++) expect(hauteurs[i], CODES_2035E[i]).toBeLessThan(hauteurs[i - 1])
  })

  it('ne prend jamais la case des effectifs pour la ligne 25 de la 2035-A', async () => {
    // « BK » est imprimé sur les deux pages. Lu avec les codes de la 2035, la page 3 n'apporte rien que la page 1 n'ait déjà
    // ancré ; lu avec ceux de la 2035-E, il n'est pas reconnu du tout.
    const page1 = await lirePage(1)
    const page3 = await lirePage(3)
    expect(ancragesDesCases([page1, page3]).get('BK')?.page).toBe(1)
    expect(ancragesDesCodes([page3], new Set(CODES_2035E)).has('BK')).toBe(false)
  })

  it('remplit les montants sur la page 3, sans écrire une ligne à zéro, une valeur ajoutée négative avec son signe', async () => {
    const valeurs = new Map([['EF', 178_000], ['EG', 1_200], ['EH', 0], ['EI', 179_200], ['EX', -40_000], ['JU', 0]])
    const { inscriptions, codesSansAncrage } = planDeRemplissage2035E(await lirePage(3), 3, valeurs, { ...ENTETE, nom: null, siret: null, adresse: null }, null)
    expect(codesSansAncrage).toEqual([])
    const montants = inscriptions.filter((i) => i.alignement === 'droite')
    expect(montants.map((i) => i.texte)).toEqual(['178 000', '1 200', '179 200', '-40 000'])
    for (const i of inscriptions) expect(i.page).toBe(3)
  })

  it('porte le SIRET dans sa grille de quatorze cases, le nom et l’adresse dans leurs zones', async () => {
    const page = await lirePage(3)
    const { inscriptions } = planDeRemplissage2035E(page, 3, new Map(), ENTETE, null)
    const chiffres = inscriptions.filter((i) => i.alignement === 'centre')
    expect(chiffres.map((i) => i.texte).join('')).toBe('12345678901234')
    // Grille de 20,7 points de pas, de 276,6 à 566,3 : le premier chiffre au centre de la première case.
    expect(chiffres[0].x).toBeCloseTo((276.6 + 297.3) / 2, 0)
    const texte = (t: string) => inscriptions.find((i) => i.texte === t)!
    // Chacun s'ouvre après le filet qui suit son libellé : 214,6 pour le nom, 131,8 pour l'adresse, 111,1 pour le code
    // postal, 255,9 pour la commune — jamais sur le libellé ni sur ses deux-points.
    expect(texte('Cabinet Test').x).toBeCloseTo(214.6 + 3, 0)
    expect(texte('12 rue des Lilas').x).toBeCloseTo(131.8 + 3, 0)
    expect(texte('75011').x).toBeCloseTo(111.1 + 3, 0)
    expect(texte('Paris').x).toBeCloseTo(255.9 + 3, 0)
  })

  it('borne le nom et l’adresse au filet qui ferme leur zone : un nom long ne sort plus de la page (relecture du 12/12/2026)', async () => {
    const nom = 'Société civile professionnelle des chirurgiens-dentistes associés Montgolfier-Brédart-Lacassagne-Vandenbroucke'
    const { inscriptions } = planDeRemplissage2035E(await lirePage(3), 3, new Map(), { ...ENTETE, nom, siret: null }, null)
    const texte = (t: string) => inscriptions.find((i) => i.texte === t)!
    // La zone du nom et celle de l'adresse se ferment au filet du bord droit du cadre (x ≈ 566,3), comme la grille du SIRET.
    for (const t of [nom, '12 rue des Lilas', 'Paris']) {
      const i = texte(t)
      expect(i.largeurMax, t).toBeDefined()
      expect(i.x + i.largeurMax!, t).toBeCloseTo(566.3 - 4, 0)
    }
    // Le code postal, dans sa case, s'arrête au filet qui la ferme, bien avant la commune.
    expect(texte('75011').x + texte('75011').largeurMax!).toBeLessThan(255.9)
  })

  it('complète l’année après le « 20 » imprimé de la ligne des renseignements', async () => {
    const { inscriptions } = planDeRemplissage2035E(await lirePage(3), 3, new Map(), { ...ENTETE, nom: null, siret: null, adresse: null }, null)
    expect(inscriptions).toHaveLength(1)
    expect(inscriptions[0].texte).toBe('25')
    // « 20 » est imprimé à x = 194,9, large de 9 points.
    expect(inscriptions[0].x).toBeCloseTo(194.9 + 9 + 1, 0)
    expect(inscriptions[0].y).toBeCloseTo(663, 0)
  })

  it('n’écrit rien dans le cadre réservé aux mono-établissements', async () => {
    // Même avec toutes les lignes remplies, et même quand les valeurs reçues portent ce que le cadre recevrait (AJ, le
    // chiffre d'affaires de référence de `cadreMonoEtablissement`) : AJ, BO, BK, KA, LA, MA et la case AH restent vides —
    // leurs ordonnées (de 125 à 212) ne reçoivent aucune inscription —, et AJ n'est pas une ligne qu'on aurait dû placer.
    const valeurs = new Map([...CODES_2035E.map((code): [string, number] => [code, 1_000]), ['AJ', 179_200]])
    const { inscriptions, aSaisir, codesSansAncrage } = planDeRemplissage2035E(await lirePage(3), 3, valeurs, ENTETE, { etat: 'non' })
    expect(inscriptions.filter((i) => i.y > 120 && i.y < 215)).toEqual([])
    expect(aSaisir).toEqual([])
    expect(codesSansAncrage).toEqual([])
    expect(inscriptions.filter((i) => i.alignement === 'droite')).toHaveLength(CODES_2035E.length)
  })
})

describe('planDeRemplissage2035E sur une page sans ancre', () => {
  it('remonte les lignes sans ancre au lieu de les dessiner au jugé', () => {
    const vide: PageFormulaire = { fragments: [], filets: [] }
    const { inscriptions, codesSansAncrage } = planDeRemplissage2035E(vide, 3, new Map([['EF', 160_000], ['JU', 128_000]]), ENTETE, null)
    expect(inscriptions).toEqual([])
    expect(codesSansAncrage).toEqual(['EF', 'JU'])
  })

  it('remonte aussi une ligne « à saisir » et le cadre non dit, sans rien dessiner', () => {
    const vide: PageFormulaire = { fragments: [], filets: [] }
    const { inscriptions, aSaisir, codesSansAncrage } = planDeRemplissage2035E(vide, 3, new Map([['EN', null]]), ENTETE, { etat: 'a_dire' })
    expect([...inscriptions, ...aSaisir]).toEqual([])
    expect(codesSansAncrage).toEqual(['EN', 'AH'])
  })
})

// « À SAISIR » SUR LE FORMULAIRE (48S-Q2, 13/11/2026) : une ligne `null` porte les mots dans SA case, alignés à droite comme un
// montant ; une ligne absente ou à zéro reste vide comme hier. Le cadre : AH non dit, juste à droite de sa case à cocher ; BK
// manquant sous un cadre coché, dans sa case ; coché et complet, ou non coché, rien.
describe('planDeRemplissage2035E — les lignes « à saisir »', () => {
  const sansEntete = { ...ENTETE, nom: null, siret: null, adresse: null }

  it('porte « à saisir » dans la case de chaque ligne `null`, et seulement elle', async () => {
    const page = await lirePage(3)
    const ancrages = ancragesDesCodes([page], new Set(CODES_2035E))
    const valeurs = new Map<string, number | null>([['EF', 160_000], ['EN', null], ['EI', null], ['EK', 0], ['EW', null]])
    const { inscriptions, aSaisir, codesSansAncrage } = planDeRemplissage2035E(page, 3, valeurs, sansEntete, null)
    expect(codesSansAncrage).toEqual([])
    expect(aSaisir.map((i) => i.texte)).toEqual(['à saisir', 'à saisir', 'à saisir'])
    for (const [i, code] of [[0, 'EN'], [1, 'EI'], [2, 'EW']] as const) {
      expect(aSaisir[i].alignement).toBe('droite')
      expect(aSaisir[i].x).toBeCloseTo(ancrages.get(code)!.xDroite - 4, 5)
      expect(aSaisir[i].y).toBe(ancrages.get(code)!.y)
    }
    // Ni « 0 » pour EK, ni « à saisir » parmi les montants bleus.
    expect(inscriptions.map((i) => i.texte)).toEqual(['160 000', '25'])
  })

  it('AH non dit : « à saisir » à droite de sa case à cocher, dans la zone libre de sa ligne', async () => {
    const { aSaisir } = planDeRemplissage2035E(await lirePage(3), 3, new Map(), sansEntete, { etat: 'a_dire' })
    expect(aSaisir).toHaveLength(1)
    // La case de AH va de 255,9 à 276,6 ; le filet de la case AJ est à 400,8.
    expect(aSaisir[0]).toMatchObject({ texte: 'à saisir', alignement: 'gauche', page: 3 })
    expect(aSaisir[0].x).toBeCloseTo(276.6 + 4, 0)
    expect(aSaisir[0].y).toBeCloseTo(211.2, 0)
  })

  it('cadre coché sans effectif : « à saisir » dans la case BK ; coché et complet, ou non coché : rien à saisir', async () => {
    const page = await lirePage(3)
    const coche = { etat: 'coche' as const, chiffreDeReference: 160_000, du: '2025-01-01', au: '2025-12-31' }
    const { aSaisir } = planDeRemplissage2035E(page, 3, new Map(), sansEntete, { ...coche, effectif: null })
    expect(aSaisir).toHaveLength(1)
    expect(aSaisir[0]).toMatchObject({ texte: 'à saisir', alignement: 'droite' })
    expect(aSaisir[0].x).toBeCloseTo(566.3 - 4, 0)
    expect(aSaisir[0].y).toBeCloseTo(165.4, 0)
    expect(planDeRemplissage2035E(page, 3, new Map(), sansEntete, { ...coche, effectif: 2 }).aSaisir).toEqual([])
    expect(planDeRemplissage2035E(page, 3, new Map(), sansEntete, { etat: 'non' }).aSaisir).toEqual([])
    expect(planDeRemplissage2035E(page, 3, new Map(), sansEntete, null).aSaisir).toEqual([])
  })
})

// LE CADRE COCHÉ, REMPLI (48S-Q3 (A), 15/11/2026), sur le vrai formulaire : chaque position se lit sur la page — la case AH
// entre les filets 255,9 et 276,6, AJ et BK au bord de 566,3, les grilles de KA (de 131,8 à 338,7) et de LA (de 359,4 à
// 566,3), leurs « / » imprimés sautés. BO et MA restent vides.
describe('planDeRemplissage2035E — le cadre des mono-établissements coché', () => {
  const sansEntete = { ...ENTETE, nom: null, siret: null, adresse: null }
  const coche = { etat: 'coche' as const, chiffreDeReference: 160_000, du: '2025-01-01', au: '2025-12-31', effectif: 0 }
  const dansLeCadre = (inscriptions: { y: number }[]) => inscriptions.filter((i) => i.y > 120 && i.y < 215)

  it('la croix au centre de la case AH, AJ et BK (zéro compris) au bord de leur case', async () => {
    const { inscriptions, aSaisir, codesSansAncrage } = planDeRemplissage2035E(await lirePage(3), 3, new Map(), sansEntete, coche)
    expect(codesSansAncrage).toEqual([])
    expect(aSaisir).toEqual([])
    const croix = inscriptions.find((i) => i.texte === 'X')!
    expect(croix).toMatchObject({ alignement: 'centre', page: 3 })
    expect(croix.x).toBeCloseTo((255.9 + 276.6) / 2, 1)
    expect(croix.y).toBeCloseTo(211.2, 0)
    const aj = inscriptions.find((i) => i.texte === '160 000')!
    expect(aj).toMatchObject({ alignement: 'droite' })
    expect(aj.x).toBeCloseTo(566.3 - 4, 0)
    expect(aj.y).toBeCloseTo(198.4, 0)
    const bk = inscriptions.find((i) => i.texte === '0' && Math.abs(i.y - 165.4) < 1)!
    expect(bk.x).toBeCloseTo(566.3 - 4, 0)
    // Rien sur la ligne de BO (181,9) ni sur celle de MA (125,7).
    expect(dansLeCadre(inscriptions).filter((i) => Math.abs(i.y - 181.9) < 1 || Math.abs(i.y - 125.7) < 1)).toEqual([])
  })

  it('la période sur l’année civile, chiffre par chiffre, dans les grilles de KA et de LA', async () => {
    const { inscriptions } = planDeRemplissage2035E(await lirePage(3), 3, new Map(), sansEntete, coche)
    const periode = inscriptions.filter((i) => Math.abs(i.y - 138.5) < 1).sort((a, b) => a.x - b.x)
    expect(periode.map((i) => i.texte).join('')).toBe('0101202531122025')
    for (const i of periode) expect(i.alignement).toBe('centre')
    // Les cases de KA : 131,8 et 152,5, puis le « / » (173,2 à 193,9), 193,9 et 214,6, le « / », de 255,9 à 318,0 ; de même
    // pour LA, de 359,4 à 545,6. Aucun chiffre sur un « / » imprimé, aucun dans la cellule d'un code.
    const pas = 20.7
    const ka = [131.8, 152.5, 193.9, 214.6, 255.9, 276.6, 297.3, 318.0]
    const la = [359.4, 380.1, 421.5, 442.2, 483.6, 504.3, 524.9, 545.6]
    ;[...ka, ...la].forEach((gauche, k) => expect(periode[k].x, String(k)).toBeCloseTo(gauche + pas / 2, 0))
  })

  it('BK non dit : « à saisir » dans sa case, et le reste du cadre rempli', async () => {
    const { inscriptions, aSaisir } = planDeRemplissage2035E(await lirePage(3), 3, new Map(), sansEntete, { ...coche, effectif: null })
    expect(aSaisir.map((i) => i.texte)).toEqual(['à saisir'])
    expect(inscriptions.map((i) => i.texte)).toContain('X')
    expect(inscriptions.map((i) => i.texte)).toContain('160 000')
    expect(inscriptions.filter((i) => Math.abs(i.y - 165.4) < 1)).toEqual([])
  })

  it('une position qui ne se lit pas remonte son code, rien n’est dessiné au jugé', async () => {
    const vide: PageFormulaire = { fragments: [], filets: [] }
    const { inscriptions, codesSansAncrage } = planDeRemplissage2035E(vide, 3, new Map(), sansEntete, coche)
    expect(inscriptions).toEqual([])
    expect(codesSansAncrage).toEqual(['AH', 'AJ', 'BK', 'KA', 'LA'])
    // Une grille dont un « / » manque n'est plus « JJ / MM / AAAA » : KA se refuse, LA reste lue.
    const page = await lirePage(3)
    const sansBarre: PageFormulaire = {
      ...page, fragments: page.fragments.filter((f) => !(f.texte.trim() === '/' && Math.abs(f.x - 182.1) < 1)),
    }
    const plan = planDeRemplissage2035E(sansBarre, 3, new Map(), sansEntete, coche)
    expect(plan.codesSansAncrage).toEqual(['KA'])
    expect(plan.inscriptions.filter((i) => Math.abs(i.y - 138.5) < 1)).toHaveLength(8)
  })

  it('une date d’une autre forme ne s’écrit pas', async () => {
    const { codesSansAncrage } = planDeRemplissage2035E(await lirePage(3), 3, new Map(), sansEntete, { ...coche, au: '31/12/2025' })
    expect(codesSansAncrage).toEqual(['LA'])
  })
})
