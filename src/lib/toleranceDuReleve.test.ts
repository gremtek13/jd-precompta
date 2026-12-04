import { describe, expect, it } from 'vitest'
import { jugerLaDateDuReleve, phraseDeLaDateDuReleve, SEUILS_DE_LA_DATE_DU_RELEVE, type EntreesDeLaDateDuReleve } from './toleranceDuReleve'

// BNC-136 : la date du relevé au livre-journal n'est permise que sous le seuil de l'art. 99, al. 3, du CGI (CIBS, art. L. 162-4, 2° :
// BOI-BAREME-000036, § 10). Le module ne dit que le cas que les deux lectures de « l'année civile ou l'année civile précédente »
// tranchent de même : les deux années au-delà du plus haut des deux seuils.

const recettes = (parAnnee: Record<number, number>) => (debut: string) => parAnnee[Number(debut.slice(0, 4))] ?? 0
const entrees = (e: Partial<EntreesDeLaDateDuReleve>): EntreesDeLaDateDuReleve => ({
  annee: 2026, mode: 'tresorerie', chiffreDAffaires: recettes({ 2025: 30_000_000, 2026: 29_000_000 }), ...e,
})
const sansEspacesInsecables = (t: string) => t.replace(/[  ]/g, ' ')

describe('BNC-136 — le seuil de la date du relevé (CGI, art. 99)', () => {
  it('la table du barème : 254 000 € de 2023 à 2025, 286 000 € pour 2026, rien au-delà', () => {
    expect([2023, 2024, 2025, 2026].map((a) => SEUILS_DE_LA_DATE_DU_RELEVE[a])).toEqual([254_000, 254_000, 254_000, 286_000])
    expect(SEUILS_DE_LA_DATE_DU_RELEVE[2027]).toBeUndefined()
    expect(jugerLaDateDuReleve(entrees({ annee: 2027, chiffreDAffaires: recettes({ 2026: 40_000_000, 2027: 40_000_000 }) }))).toEqual({ etat: 'muet' })
  })

  it('les deux années au-delà du plus haut des deux seuils, au centime : dépassée', () => {
    expect(jugerLaDateDuReleve(entrees({}))).toEqual({ etat: 'depassee', annee: 2026, seuil: 286_000, recettesN: 29_000_000, recettesN1: 30_000_000 })
    // 2025 au-delà de son seuil (254 000 €) mais pas de 286 000 € : une lecture le permettrait encore, rien ne se dit.
    expect(jugerLaDateDuReleve(entrees({ chiffreDAffaires: recettes({ 2025: 28_600_000, 2026: 29_000_000 }) }))).toEqual({ etat: 'muet' })
    expect(jugerLaDateDuReleve(entrees({ chiffreDAffaires: recettes({ 2025: 28_600_001, 2026: 28_600_001 }) })).etat).toBe('depassee')
    expect(jugerLaDateDuReleve(entrees({ chiffreDAffaires: recettes({ 2025: 28_600_001, 2026: 28_600_000 }) }))).toEqual({ etat: 'muet' })
    // Une seule année au-delà : rien (l'une des deux lectures garde la date du relevé).
    expect(jugerLaDateDuReleve(entrees({ chiffreDAffaires: recettes({ 2025: 30_000_000, 2026: 10_000_000 }) }))).toEqual({ etat: 'muet' })
    expect(jugerLaDateDuReleve(entrees({ chiffreDAffaires: recettes({ 2025: 10_000_000, 2026: 30_000_000 }) }))).toEqual({ etat: 'muet' })
  })

  it('rien en engagement ; 2024 jugée contre 254 000 €', () => {
    expect(jugerLaDateDuReleve(entrees({ mode: 'engagement' }))).toEqual({ etat: 'muet' })
    // 2023 : l'année précédente n'a pas de seuil dans la table, rien ne se juge.
    expect(jugerLaDateDuReleve(entrees({ annee: 2023, chiffreDAffaires: recettes({ 2022: 40_000_000, 2023: 40_000_000 }) }))).toEqual({ etat: 'muet' })
    expect(jugerLaDateDuReleve(entrees({ annee: 2024, chiffreDAffaires: recettes({ 2023: 25_400_001, 2024: 25_400_001 }) }))).toMatchObject({ etat: 'depassee', seuil: 254_000 })
  })

  it('la phrase : les deux années, l’article, ce que fait l’application, au conditionnel, jamais un conseil', () => {
    const d = jugerLaDateDuReleve(entrees({}))
    if (d.etat !== 'depassee') throw new Error('dépassée attendue')
    const p = sansEspacesInsecables(phraseDeLaDateDuReleve(d))
    expect(p).toMatch(/^Recettes hors taxes encaissées : 300 000,00 € en 2025, 290 000,00 € en 2026 à ce jour, au-delà de 286 000,00 € les deux années\./)
    expect(p).toContain('(CGI, art. 99) ne vaudrait plus pour 2026')
    expect(p).toContain('L’application date chaque mouvement au relevé')
    expect(p).toMatch(/À vérifier avec le client\.$/)
    expect(p).not.toMatch(/conseill|devriez|il faut/i)
  })
})
