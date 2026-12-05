import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { planDuCadre1 } from './gabaritCadre1'
import type { FiletVertical, FragmentTexte, PageFormulaire } from './gabarit2035'
import { CADRE_1_SANS_CASE } from './casesDeduites2035'
import type { Cadre1ARemplir } from './casesDeduites2035'

// OÙ S'ÉCRIVENT AK, CV, AT ET DA (conception 66, § 9) : sur des pages construites, puis sur la page 1 du vrai formulaire.

const code = (texte: string, x: number, y: number): FragmentTexte => ({ texte, x, y, largeur: 11, hauteur: 8 })
const filet = (x: number, y0 = 600, y1 = 700): FiletVertical => ({ x, y0, y1 })

// Une page du cadre 1 réduite à l'essentiel, aux cotes du modèle 2026.
function page(o: { fragments?: FragmentTexte[]; filets?: FiletVertical[] } = {}): PageFormulaire {
  return {
    fragments: o.fragments ?? [code('AK', 292.9, 674.2), code('CV', 172.9, 661.4), code('AT', 477.4, 661.4), code('DA', 309.7, 631.9)],
    filets: o.filets ?? [filet(188.8), filet(209.6), filet(308.7), filet(328.5), filet(389.8), filet(493.2), filet(513.9)],
  }
}

const TOUT: Cadre1ARemplir = { recettesDepenses: true, comptabiliteTenue: 'hors_taxe', montantDesImmobilisations: 1234.6, codeDuPraticien: null, dureeDeLaPeriode: null }

describe('planDuCadre1, sur une page construite', () => {
  it('une croix au centre de chaque case cochée, sur la ligne de base de son code ; DA à droite de sa cellule, à l’euro', () => {
    const { inscriptions, codesSansAncrage } = planDuCadre1(page(), 1, TOUT)
    expect(codesSansAncrage).toEqual([])
    expect(inscriptions).toEqual([
      { page: 1, texte: 'X', x: expect.closeTo(318.6, 6), y: 674.2, alignement: 'centre', taille: 9 },
      { page: 1, texte: 'X', x: expect.closeTo(199.2, 6), y: 661.4, alignement: 'centre', taille: 9 },
      { page: 1, texte: '1 235', x: expect.closeTo(385.8, 6), y: 631.9, alignement: 'droite', taille: 9 },
    ])
  })

  it('AT pour la franchise ; rien sans case déduite ; un DA nul ne s’écrit pas', () => {
    const franchise = planDuCadre1(page(), 2, { recettesDepenses: false, comptabiliteTenue: 'non_assujetti', montantDesImmobilisations: 0.4, codeDuPraticien: null, dureeDeLaPeriode: null })
    expect(franchise.inscriptions).toEqual([{ page: 2, texte: 'X', x: expect.closeTo(503.55, 6), y: 661.4, alignement: 'centre', taille: 9 }])
    expect(planDuCadre1(page(), 1, CADRE_1_SANS_CASE)).toEqual({ inscriptions: [], aSaisir: [], codesSansAncrage: [] })
  })

  it('un code absent ou imprimé deux fois, une case trop large ou trop étroite : rien d’écrit, le code rendu sans ancrage', () => {
    const sansCV = page({ fragments: [code('AK', 292.9, 674.2), code('DA', 309.7, 631.9)] })
    expect(planDuCadre1(sansCV, 1, TOUT).codesSansAncrage).toEqual(['CV'])
    const deuxAK = page({ fragments: [code('AK', 292.9, 674.2), code('AK', 20, 674.2), code('CV', 172.9, 661.4), code('DA', 309.7, 631.9)] })
    expect(planDuCadre1(deuxAK, 1, TOUT).codesSansAncrage).toEqual(['AK'])
    // Sans le filet 209,6, la « case » de CV irait jusqu'à 308,7 : une cellule, pas un carré à cocher.
    const large = page({ filets: [filet(188.8), filet(308.7), filet(328.5), filet(389.8)] })
    expect(planDuCadre1(large, 1, TOUT).codesSansAncrage).toEqual(['CV'])
    // Une cellule de DA de 30 points : trop étroite pour un montant.
    const etroite = page({ filets: [filet(188.8), filet(209.6), filet(308.7), filet(328.5), filet(358.5)] })
    expect(planDuCadre1(etroite, 1, TOUT).codesSansAncrage).toEqual(['DA'])
    expect(planDuCadre1(page({ filets: [] }), 1, TOUT)).toEqual({ inscriptions: [], aSaisir: [], codesSansAncrage: ['AK', 'CV', 'DA'] })
  })
})

describe('planDuCadre1, sur la page 1 du modèle 2026', () => {
  let page1: PageFormulaire
  beforeAll(async () => {
    const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync('public/formulaires/2035-sd-2026.pdf')) }).promise
    const p = await doc.getPage(1)
    const fragments = (await p.getTextContent()).items.flatMap((i) => ('str' in i
      ? [{ texte: i.str, x: i.transform[4], y: i.transform[5], largeur: i.width, hauteur: i.height }] : []))
    const ops = await p.getOperatorList()
    const filets: FiletVertical[] = []
    for (let i = 0; i < ops.fnArray.length; i++) {
      if (ops.fnArray[i] !== pdfjs.OPS.constructPath) continue
      const boite = ops.argsArray[i][2] as number[] | undefined
      if (!boite) continue
      const [x0, y0, x1, y1] = boite
      if (x1 - x0 <= 2 && y1 - y0 > 4) filets.push({ x: (x0 + x1) / 2, y0, y1 })
    }
    page1 = { fragments, filets }
  })

  it('repère les quatre cases aux cotes relevées le 04/12/2026', () => {
    const redevable = planDuCadre1(page1, 1, TOUT)
    expect(redevable.codesSansAncrage).toEqual([])
    expect(redevable.inscriptions.map((i) => [i.texte, Math.round(i.x * 10) / 10, Math.round(i.y * 10) / 10]))
      .toEqual([['X', 318.6, 674.2], ['X', 199.2, 661.4], ['1 235', 385.8, 631.9]])
    const franchise = planDuCadre1(page1, 1, { ...TOUT, comptabiliteTenue: 'non_assujetti' })
    expect(franchise.inscriptions.map((i) => [i.texte, Math.round(i.x * 10) / 10, Math.round(i.y * 10) / 10]))
      .toEqual([['X', 318.6, 674.2], ['X', 503.6, 661.4], ['1 235', 385.8, 631.9]])
  })

  it('le code du praticien et AJ (NOT-061, NOT-060) : le peigne de deux cellules retrouvé à droite de leur libellé, « à saisir » après lui', () => {
    const c3 = planDuCadre1(page1, 1, { ...CADRE_1_SANS_CASE, codeDuPraticien: 'C3' })
    expect(c3.codesSansAncrage).toEqual([])
    expect(c3.aSaisir).toEqual([])
    expect(c3.inscriptions.map((i) => [i.texte, Math.round(i.x * 10) / 10, Math.round(i.y * 10) / 10]))
      .toEqual([['C', 524.3, 707.7], ['3', 545, 707.7]])
    const aSaisir = planDuCadre1(page1, 1, { ...CADRE_1_SANS_CASE, codeDuPraticien: 'a_saisir', dureeDeLaPeriode: 'a_saisir' })
    expect(aSaisir.inscriptions).toEqual([])
    expect(aSaisir.aSaisir.map((i) => [i.texte, Math.round(i.x * 10) / 10, Math.round(i.y * 10) / 10, i.alignement]))
      // Jamais dans le peigne, que le filet du milieu barrait (relecture à l'œil du 05/12/2026) : après son filet de droite (555,3)
      // pour le code, dans la marge ; après « mois » (309,7 + 18,3), collé au peigne de AJ.
      .toEqual([['à saisir', 558.3, 707.7, 'gauche'], ['à saisir', 331, 742.7, 'gauche']])
  })
})

describe('planDuCadre1, le peigne sur une page construite', () => {
  const libelle = (texte: string, x: number, y: number, largeur: number): FragmentTexte => ({ texte, x, y, largeur, hauteur: 7 })
  const peigne = (o: { fragments?: FragmentTexte[]; filets?: FiletVertical[] }) => planDuCadre1(
    { fragments: o.fragments ?? [libelle('Code activité pour les', 435.3, 712, 74.4), code('AJ', 254.8, 742.7)],
      filets: o.filets ?? [filet(513.9, 690, 720), filet(534.6, 690, 720), filet(555.3, 690, 720), filet(269, 738, 752), filet(288.9, 738, 752), filet(308.7, 738, 752)] },
    1, { ...CADRE_1_SANS_CASE, codeDuPraticien: 'C3', dureeDeLaPeriode: 'a_saisir' })

  it('sans libellé, imprimé deux fois, ou des cellules hors de 14 à 30 points : rien d’écrit, la case dite sans ancrage', () => {
    expect(peigne({}).codesSansAncrage).toEqual([])
    expect(peigne({ fragments: [code('AJ', 254.8, 742.7)] }).codesSansAncrage).toEqual(['code du praticien médical'])
    const deux = [libelle('Code activité pour les', 435.3, 712, 74.4), libelle('Code activité pour les', 30, 712, 74.4), code('AJ', 254.8, 742.7)]
    expect(peigne({ fragments: deux }).codesSansAncrage).toEqual(['code du praticien médical'])
    // Une seule cellule de 41 points : pas un peigne de deux caractères.
    const large = peigne({ filets: [filet(513.9, 690, 720), filet(555.3, 690, 720), filet(269, 738, 752), filet(288.9, 738, 752), filet(308.7, 738, 752)] })
    expect(large.codesSansAncrage).toEqual(['code du praticien médical'])
    expect(large.inscriptions).toEqual([])
    expect(peigne({ filets: [] })).toEqual({ inscriptions: [], aSaisir: [], codesSansAncrage: ['code du praticien médical', 'AJ'] })
  })

  it('« à saisir » après le peigne : après son filet de droite, ou après le texte imprimé qui le suit de près, jamais un texte plus loin', () => {
    const seul = peigne({}).aSaisir.map((i) => [Math.round(i.x * 10) / 10, i.alignement])
    expect(seul).toEqual([[311.7, 'gauche']])
    const mois = peigne({ fragments: [libelle('Code activité pour les', 435.3, 712, 74.4), code('AJ', 254.8, 742.7), libelle('mois', 309.7, 742.7, 18.3)] })
    expect(mois.aSaisir.map((i) => Math.round(i.x * 10) / 10)).toEqual([331])
    // Un texte à plus de 8 points du peigne ne le suit pas : « à saisir » reste collé au filet.
    const loin = peigne({ fragments: [libelle('Code activité pour les', 435.3, 712, 74.4), code('AJ', 254.8, 742.7), libelle('mois', 330, 742.7, 18.3)] })
    expect(loin.aSaisir.map((i) => Math.round(i.x * 10) / 10)).toEqual([311.7])
  })
})
