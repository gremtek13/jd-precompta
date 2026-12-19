import { describe, expect, it } from 'vitest'
import { depassementDesFacultatives, messageDuDepassementDesFacultatives, plafondsDesFacultatives } from './plafondDesFacultatives'
import { PLAFONDS_SECURITE_SOCIALE } from './voletSocialPamc'

// MADELIN-Q2 (A) : les trois plafonds de l'article 154 bis, II du CGI, aux bornes. PASS 2026 : 48 060 € (4 806 000 centimes).
// Chaque attendu se recompte à la main, en centimes. Données FICTIVES.
const PASS = 4_806_000

describe('les plafonds de l’article 154 bis, II', () => {
  it('un bénéfice nul (ou négatif) : les trois planchers — 10 % du PASS, 7 % du PASS, 2,5 % du PASS', () => {
    const attendu = { pass: PASS, benefice: 0, retraite: 480_600, prevoyance: 336_420, perteDEmploi: 120_150, total: 937_170 }
    expect(plafondsDesFacultatives(0, PASS)).toEqual(attendu)
    expect(plafondsDesFacultatives(-1_000_000, PASS)).toEqual(attendu)
  })

  it('un PASS de bénéfice : la retraite reste à son plancher, rien encore à 15 %', () => {
    const p = plafondsDesFacultatives(PASS, PASS)
    expect(p.retraite).toBe(480_600)
    // 3,75 % de 4 806 000 = 180 225, plus 336 420.
    expect(p.prevoyance).toBe(516_645)
    // 1,875 % du PASS (90 112,5) reste sous le plancher de 2,5 %.
    expect(p.perteDEmploi).toBe(120_150)
  })

  it('la perte d’emploi quitte son plancher à 4/3 du PASS, la prévoyance atteint son plafond vers 4,53 PASS', () => {
    // 1,875 % × 6 408 000 = 120 150 : le plancher, atteint exactement ; un centime de plus le passe.
    expect(plafondsDesFacultatives(6_408_000, PASS).perteDEmploi).toBe(120_150)
    expect(plafondsDesFacultatives(6_408_100, PASS).perteDEmploi).toBe(120_152)
    // 3 % de 8 PASS = 1 153 440 ; 3,75 % × B + 336 420 l'atteint à B = 21 787 200 (4,533… PASS) ; 2 000 centimes plus tôt,
    // 817 012,5 + 336 420 = 1 153 432,5, arrondi à 1 153 433.
    expect(plafondsDesFacultatives(21_787_200, PASS).prevoyance).toBe(1_153_440)
    expect(plafondsDesFacultatives(21_787_000, PASS).prevoyance).toBe(1_153_433)
    expect(plafondsDesFacultatives(30_000_000, PASS).prevoyance).toBe(1_153_440)
  })

  it('huit PASS et au-delà : la retraite et la perte d’emploi plafonnées, la prévoyance à 3 % de 8 PASS', () => {
    const huit = plafondsDesFacultatives(8 * PASS, PASS)
    // 10 % de 38 448 000 = 3 844 800, plus 15 % de 7 PASS (33 642 000) = 5 046 300.
    expect(huit).toMatchObject({ retraite: 8_891_100, prevoyance: 1_153_440, perteDEmploi: 720_900, total: 10_765_440 })
    const dix = plafondsDesFacultatives(10 * PASS, PASS)
    expect({ ...dix, benefice: 0 }).toEqual({ ...huit, benefice: 0 })
    expect(dix.benefice).toBe(10 * PASS)
  })

  it('arrondit chaque plafond au centime', () => {
    // Retraite : 10 % de 4 806 001 + 15 % de 1 = 480 600,1 + 0,15 → 480 600 ; perte d'emploi : son plancher.
    const p = plafondsDesFacultatives(PASS + 1, PASS)
    expect(Number.isInteger(p.retraite) && Number.isInteger(p.prevoyance) && Number.isInteger(p.perteDEmploi)).toBe(true)
    expect(p.retraite).toBe(480_600)
  })
})

describe('le dépassement lu dans les cases de la 2035', () => {
  const cases = (v: Record<string, number>) => new Map(Object.entries(v))

  it('2026, un déficit couvert par les cotisations : le bénéfice retenu est nul, la somme des planchers fait le plafond', () => {
    // CP − CR + BZ + BU = 0 − 9 000 + 9 371,70 = 371,70 €.
    expect(depassementDesFacultatives(2026, cases({ CR: 9000, BZ: 9371.70 }))).toBeNull()
    const d = depassementDesFacultatives(2026, cases({ CR: 9000, BZ: 9000, BU: 1000 }))
    // Bénéfice retenu : 0 − 9 000 + 10 000 = 1 000 € ; prévoyance 3,75 % × 100 000 + 336 420 = 340 170.
    expect(d).toEqual({
      annee: 2026, cotisations: 1_000_000,
      plafonds: { pass: PASS, benefice: 100_000, retraite: 480_600, prevoyance: 340_170, perteDEmploi: 120_150, total: 940_920 },
      depassement: 59_080,
    })
  })

  it('la borne : égal à la somme des plafonds, rien ; un centime de plus, le dépassement', () => {
    // Bénéfice retenu : 100 000 € (CP 90 000 + BZ 10 000). Retraite : 10 000 + 15 % de 51 940 = 17 791 € ; prévoyance :
    // 3 750 + 3 364,20 = 7 114,20 € ; perte d'emploi : 1 875 € (au-dessus de 1 201,50). Somme : 26 780,20 €.
    expect(plafondsDesFacultatives(10_000_000, PASS)).toMatchObject({ retraite: 1_779_100, prevoyance: 711_420, perteDEmploi: 187_500, total: 2_678_020 })
    const pile = cases({ CP: 100_000 - 26_780.20, BZ: 26_780.20 })
    expect(depassementDesFacultatives(2026, pile)).toBeNull()
    const auDela = depassementDesFacultatives(2026, cases({ CP: 100_000 - 26_780.21, BZ: 26_780.21 }))
    expect(auDela?.depassement).toBe(1)
  })

  it('muet sans cotisation facultative, et sur une année dont le PASS n’est pas connu', () => {
    expect(depassementDesFacultatives(2026, cases({ CP: 50_000 }))).toBeNull()
    expect(Object.hasOwn(PLAFONDS_SECURITE_SOCIALE, 2024)).toBe(false)
    expect(depassementDesFacultatives(2024, cases({ BZ: 1_000_000 }))).toBeNull()
    // L'année 2025 a le sien (47 100 €) : le même montant s'y dit.
    expect(depassementDesFacultatives(2025, cases({ BZ: 1_000_000 }))?.plafonds.pass).toBe(4_710_000)
    // 2027 a le sien (48 900 €, arrêté du 18/11/2026), avant même les taux de l'estimation de l'Urssaf ; 2028 n'en a pas.
    expect(depassementDesFacultatives(2027, cases({ BZ: 1_000_000 }))?.plafonds.pass).toBe(4_890_000)
    expect(depassementDesFacultatives(2028, cases({ BZ: 1_000_000 }))).toBeNull()
  })

  it('la phrase nomme les montants et dit « à vérifier », jamais un refus', () => {
    const d = depassementDesFacultatives(2026, cases({ CR: 9000, BZ: 9000, BU: 1000 }))!
    const m = messageDuDepassementDesFacultatives(d).replace(/\s/g, ' ')
    for (const montant of ['10 000,00 €', '9 409,20 €', '4 806,00 €', '3 401,70 €', '1 201,50 €', '1 000,00 €', '48 060,00 €', '590,80 €']) {
      expect(m).toContain(montant)
    }
    expect(m).toContain('154 bis, II')
    expect(m).toContain('À vérifier')
    expect(m).toContain('la validation n’en est pas retenue')
  })
})
