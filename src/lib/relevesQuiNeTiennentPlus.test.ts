import { describe, expect, it } from 'vitest'
import type { ControleARelire, MouvementARelire } from './couvertureRelue'
import { detailDesRelevesQuiNeTiennentPlus, phraseDuReleveQuiNeTientPlus, relevesQuiNeTiennentPlus, relevesQuiRetiennentLaValidation } from './relevesQuiNeTiennentPlus'

// LES RELEVÉS QUI NE TIENNENT PLUS DEPUIS LEUR IMPORT (REL-BQ1-Q4 (A)) : la ligne de l'onglet Banque et le détail de l'attention
// de la Vue d'ensemble. Ce que ces cas gardent : seul un relevé relu `mouvements_changes` est dit, compte après compte, avec son
// écart ; une part illisible tait tout ; un relevé incohérent, inconnu ou qui tient ne se dit pas. Données FICTIVES.

type K = ControleARelire & { source_fichier: string | null }
const m = (date: string, montant: number): MouvementARelire => ({ date, montant })
const k = (id: string, debut: string, fin: string, si: number, somme: number, o: Partial<K> = {}): K => ({
  id, coherent: true, periode_debut: debut, periode_fin: fin, solde_initial: si, solde_final: si + somme, somme_mouvements: somme,
  source_fichier: `${id}.csv`, convention_du_solde: 'matin', ...o,
})
const JANVIER = [m('2026-01-05', 100), m('2026-01-20', -30)]
const FEVRIER = [m('2026-02-05', 200)]

describe('les relevés qui ne tiennent plus (`relevesQuiNeTiennentPlus`)', () => {
  it('seul le relevé dont un mouvement a changé est dit, avec son écart et son compte, rangé par période', () => {
    const principal = { nom: 'Courant', controles: [k('fevrier', '2026-02-01', '2026-02-28', 1070, 200), k('janvier', '2026-01-01', '2026-01-31', 1000, 70)], lignes: [...JANVIER.slice(0, 1), ...FEVRIER] }
    const livret = { nom: 'Livret', controles: [k('livret', '2026-01-01', '2026-03-31', 0, 5)], lignes: [m('2026-02-02', 5), m('2026-03-02', 1)] }
    const dits = relevesQuiNeTiennentPlus([principal, livret])
    expect(dits?.map((r) => [r.controle.id, r.nomDuCompte, r.convention, r.ecartCentimes])).toEqual([
      ['janvier', 'Courant', 'matin', 3000], ['livret', 'Livret', 'matin', 100],
    ])
    expect(phraseDuReleveQuiNeTientPlus(dits![0])).toBe(
      'Le relevé du 01/01/2026 au 31/01/2026 (« janvier.csv »), compte « Courant » ne tient plus depuis son import : les mouvements de sa '
      + 'période font 30,00\u00a0€ de plus qu’à l’import.')
  })

  it('un relevé incohérent, sans convention ou qui tient ne se dit pas ; aucun : une liste vide, pas de détail', () => {
    const controles = [
      k('incoherent', '2026-01-01', '2026-01-31', 1000, 99, { coherent: false }),
      k('inconnu', '2026-03-01', '2026-03-31', 5, 1, { convention_du_solde: null }),
      k('fevrier', '2026-02-01', '2026-02-28', 1070, 200),
    ]
    expect(relevesQuiNeTiennentPlus([{ nom: null, controles, lignes: [...JANVIER, ...FEVRIER] }])).toEqual([])
    expect(detailDesRelevesQuiNeTiennentPlus([])).toBeUndefined()
  })

  it('une part qu’il manque de quoi relire tait tout le calcul, jamais « ne tient plus »', () => {
    const lue = { nom: 'Courant', controles: [k('janvier', '2026-01-01', '2026-01-31', 1000, 70)], lignes: [JANVIER[0]] }
    const sansSomme = { nom: 'Livret', controles: [k('livret', '2026-01-01', '2026-01-31', 0, 5, { somme_mouvements: null })], lignes: [] }
    const sansMontant = { nom: 'Livret', controles: [], lignes: [{ date: '2026-01-02' }] }
    expect(relevesQuiNeTiennentPlus([lue, sansSomme])).toBeNull()
    expect(relevesQuiNeTiennentPlus([lue, sansMontant])).toBeNull()
  })

  it('le détail de l’attention : les trois premiers, le compte nommé dès deux comptes, puis le nombre des autres', () => {
    const quatre = ['01', '02', '03', '04'].map((mm) => k(`r${mm}`, `2026-${mm}-01`, `2026-${mm}-28`, 0, 1))
    const dits = relevesQuiNeTiennentPlus([{ nom: null, controles: quatre, lignes: [] }])
    expect(detailDesRelevesQuiNeTiennentPlus(dits!)).toBe('du 01/01/2026 au 28/01/2026 : 1,00\u00a0€ de moins qu’à l’import ; '
      + 'du 01/02/2026 au 28/02/2026 : 1,00\u00a0€ de moins qu’à l’import ; du 01/03/2026 au 28/03/2026 : 1,00\u00a0€ de moins qu’à l’import ; et 1 autre.')
  })
})

describe('Filet du 01/01/2027 — les bornes de l’exercice que retient un relevé qui ne tient plus (filet-remede#2)', () => {
  it('un relevé qui commence le 31 décembre (au matin) retient l’exercice qui finit ce jour-là, et le suivant', () => {
    // Sommé à 10 à l'import ; en base 10 + 5 = 15 : il ne tient plus. Il couvrirait du 31/12/2025 au 30/01/2026.
    const parts = [{ nom: null, controles: [k('borne', '2025-12-31', '2026-01-30', 0, 10)], lignes: [m('2025-12-31', 10), m('2026-01-05', 5)] }]
    expect(relevesQuiRetiennentLaValidation(parts, 2025)?.map((r) => r.controle.id)).toEqual(['borne'])
    expect(relevesQuiRetiennentLaValidation(parts, 2026)?.map((r) => r.controle.id)).toEqual(['borne'])
  })

  it('un relevé qui finit le 1er janvier retient l’exercice qui commence ce jour-là', () => {
    const parts = [{ nom: null, controles: [k('fin', '2025-12-02', '2026-01-01', 0, 10)], lignes: [m('2025-12-10', 10), m('2026-01-01', 5)] }]
    expect(relevesQuiRetiennentLaValidation(parts, 2026)?.map((r) => r.controle.id)).toEqual(['fin'])
    expect(relevesQuiRetiennentLaValidation(parts, 2025)?.map((r) => r.controle.id)).toEqual(['fin'])
  })
})
