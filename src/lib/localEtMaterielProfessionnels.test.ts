import { describe, expect, it } from 'vitest'
import { phraseDuLocalEtDuMateriel } from './localEtMaterielProfessionnels'

// FRA-029 et FRA-033 (comparaison n° 8) : les mots du BOI-BNC-BASE-40-60-30, relus le 07/12/2026.
describe('phraseDuLocalEtDuMateriel', () => {
  const phrase = phraseDuLocalEtDuMateriel('tresorerie')!

  it('le local du propriétaire : amortissement et frais, jamais la valeur locative (§ 1)', () => {
    expect(phrase).toContain('Un local professionnel dont le praticien est propriétaire et qu’il inscrit au registre s’amortit, et '
      + 'ses frais (assurance, réparation et entretien, chauffage, électricité) se déduisent ; sa valeur locative ne se déduit jamais')
    expect(phrase).toContain('conservé dans le patrimoine privé, il admet sous certaines conditions la déduction d’un loyer à '
      + 'soi-même (BOI-BNC-BASE-40-60-30, § 1)')
  })

  it('le matériel loué et le crédit-bail (§ 100 et 110)', () => {
    expect(phrase).toContain('Un matériel ou un mobilier loué ne s’amortit pas : son loyer se déduit (§ 100)')
    expect(phrase).toContain('pour un crédit-bail, le § 110 renvoie aux règles des BIC.')
  })

  it('l’entretien se déduit, l’amélioration s’amortit (§ 120 et 130)', () => {
    expect(phrase).toContain('une dépense qui améliore ou aménage le bien ne se déduit pas, elle s’amortit (§ 120 et 130)')
    expect(phrase).toContain('L’application ne juge pas la nature de la dépense.')
  })

  it('se tait hors de la trésorerie', () => {
    expect(phraseDuLocalEtDuMateriel('engagement')).toBeUndefined()
  })

  it('dit, sans tutoiement ni conseil, et sans affirmer un vide', () => {
    expect(phrase).not.toMatch(/\b(tu|ton|ta|tes|vous devez|il faut|aucun|aucune)\b/i)
  })
})
