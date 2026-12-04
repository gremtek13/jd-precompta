import { describe, expect, it } from 'vitest'
import { jugerLeRegimeSpecial, phraseDuRegimeSpecial, SEUILS_DU_REGIME_SPECIAL_BNC, type EntreesDuRegimeSpecial } from './regimeSpecialBnc'

// BNC-138 : le régime de N se lit des recettes de N-1, puis de N-2 (CGI, art. 102 ter) ; muet sur ce qu'il ne sait pas.

const recettes = (parAnnee: Record<number, number>) => (debut: string) => parAnnee[Number(debut.slice(0, 4))] ?? 0

const entrees = (e: Partial<EntreesDuRegimeSpecial>): EntreesDuRegimeSpecial => ({
  annee: 2026, mode: 'tresorerie', chiffreDAffaires: recettes({ 2024: 5_000_000, 2025: 6_000_000 }),
  moisRecu: () => true, releve: [], ...e,
})

describe('BNC-138 — le seuil du régime déclaratif spécial', () => {
  it('une table par millésime : 77 700 € de 2023 à 2025, 83 600 € de 2026 à 2028', () => {
    expect([2023, 2024, 2025].map((a) => SEUILS_DU_REGIME_SPECIAL_BNC[a])).toEqual([77_700, 77_700, 77_700])
    expect([2026, 2027, 2028].map((a) => SEUILS_DU_REGIME_SPECIAL_BNC[a])).toEqual([83_600, 83_600, 83_600])
  })

  it('N-1 sous le seuil, au centime près : micro', () => {
    expect(jugerLeRegimeSpecial(entrees({}))).toMatchObject({ etat: 'juge', verdict: 'micro', seuil: 83_600 })
    expect(jugerLeRegimeSpecial(entrees({ chiffreDAffaires: recettes({ 2024: 9_000_000, 2025: 8_360_000 }) }))).toMatchObject({ verdict: 'micro' })
  })

  it('N-1 au-dessus, N-2 sous : micro après dépassement ; les deux au-dessus : hors', () => {
    expect(jugerLeRegimeSpecial(entrees({ chiffreDAffaires: recettes({ 2024: 8_000_000, 2025: 8_360_001 }) }))).toMatchObject({ verdict: 'micro_apres_depassement' })
    expect(jugerLeRegimeSpecial(entrees({ chiffreDAffaires: recettes({ 2024: 9_000_000, 2025: 9_500_000 }) }))).toMatchObject({ verdict: 'hors' })
  })

  it('muet en engagement, sur un millésime sans seuil, un mois non couvert ou un crédit à traiter', () => {
    expect(jugerLeRegimeSpecial(entrees({ mode: 'engagement' }))).toEqual({ etat: 'muet' })
    expect(jugerLeRegimeSpecial(entrees({ annee: 2029 }))).toEqual({ etat: 'muet' })
    expect(jugerLeRegimeSpecial(entrees({ moisRecu: (m) => m !== '2024-07' }))).toEqual({ etat: 'muet' })
    expect(jugerLeRegimeSpecial(entrees({ releve: [{ date: '2025-03-02', montant: 120, statut: 'non_rapprochee' }] }))).toEqual({ etat: 'muet' })
    // Un débit à traiter ne change pas les recettes ; un crédit d'une autre année non plus.
    expect(jugerLeRegimeSpecial(entrees({ releve: [{ date: '2025-03-02', montant: -120, statut: 'non_rapprochee' }] })).etat).toBe('juge')
    expect(jugerLeRegimeSpecial(entrees({ releve: [{ date: '2026-03-02', montant: 120, statut: 'non_rapprochee' }] })).etat).toBe('juge')
  })

  it('des mots au conditionnel, à vérifier avec le client, jamais un conseil', () => {
    const micro = jugerLeRegimeSpecial(entrees({}))
    const hors = jugerLeRegimeSpecial(entrees({ chiffreDAffaires: recettes({ 2024: 9_000_000, 2025: 9_500_000 }) }))
    const apres = jugerLeRegimeSpecial(entrees({ chiffreDAffaires: recettes({ 2024: 8_000_000, 2025: 9_000_000 }) }))
    if (micro.etat !== 'juge' || hors.etat !== 'juge' || apres.etat !== 'juge') throw new Error('jugé attendu')
    expect(phraseDuRegimeSpecial(micro)).toMatch(/relèverait du micro-BNC\. Sauf option pour la déclaration contrôlée.*À vérifier avec le client\.$/)
    expect(phraseDuRegimeSpecial(hors)).toMatch(/relèverait de la déclaration contrôlée de plein droit\. À vérifier avec le client\.$/)
    expect(phraseDuRegimeSpecial(apres)).toMatch(/ferait sortir du régime en 2027/)
    for (const p of [micro, hors, apres].map((r) => phraseDuRegimeSpecial(r as Extract<typeof r, { etat: 'juge' }>))) {
      expect(p).not.toMatch(/conseill|devriez|il faut/i)
    }
  })
})
