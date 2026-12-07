import { describe, expect, it } from 'vitest'
import { CASES_2035, casesDansLOrdreDAffichage, casesDu2035 } from './cases2035'

// L'ORDRE D'AFFICHAGE DES CASES DE LA 2035 (04/12/2026, parcours de la démonstration) : chaque « dont » sous sa porteuse, l'ordre
// du formulaire (celui des calculs et du PDF) intact.
describe('casesDansLOrdreDAffichage', () => {
  const codes = (cases: readonly { code: string }[]) => cases.map((c) => c.code)

  it('pose BT, BZ et BU juste sous BK, dans leur ordre du formulaire, et chaque autre « dont » sous sa porteuse', () => {
    const affichees = codes(casesDansLOrdreDAffichage(CASES_2035))
    const bk = affichees.indexOf('BK')
    expect(affichees.slice(bk, bk + 4)).toEqual(['BK', 'BT', 'BZ', 'BU'])
    expect(affichees.slice(affichees.indexOf('BG'), affichees.indexOf('BG') + 2)).toEqual(['BG', 'BW'])
    expect(affichees.slice(affichees.indexOf('BM'), affichees.indexOf('BM') + 2)).toEqual(['BM', 'BY'])
    expect(affichees.slice(affichees.indexOf('CH'), affichees.indexOf('CH') + 2)).toEqual(['CH', 'BE'])
    // Les douze « dont » de CL, sous CL, dans leur ordre.
    const avecCL = casesDu2035(true, true)
    const dontDeCL = avecCL.filter((c) => c.sousCaseDe === 'CL').map((c) => c.code)
    const toutes = codes(casesDansLOrdreDAffichage(avecCL))
    expect(toutes.slice(toutes.indexOf('CL') + 1, toutes.indexOf('CL') + 1 + dontDeCL.length)).toEqual(dontDeCL)
  })

  it('ne perd ni n’ajoute aucune case, et ne change pas le tableau du formulaire', () => {
    const avant = codes(CASES_2035)
    const affichees = codes(casesDansLOrdreDAffichage(CASES_2035))
    expect([...affichees].sort()).toEqual([...avant].sort())
    expect(codes(CASES_2035)).toEqual(avant)
    expect(avant.indexOf('BT')).toBeLessThan(avant.indexOf('BK'))
  })

  it('laisse à sa place un « dont » dont la porteuse n’est pas affichée', () => {
    const sansBK = CASES_2035.filter((c) => c.code !== 'BK' && ['BJ', 'BT', 'BM'].includes(c.code))
    expect(codes(casesDansLOrdreDAffichage(sansBK))).toEqual(['BJ', 'BT', 'BM'])
  })
})
