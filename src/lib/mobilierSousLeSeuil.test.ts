import { describe, expect, it } from 'vitest'
import {
  exercicesDuMobilierAExaminer, LIMITE_DES_ACQUISITIONS_DE_MOBILIER_CENTIMES, petitOutillageAExaminer, phraseDuMobilierSousLeSeuil,
  type DeclarationDuMobilier,
} from './mobilierSousLeSeuil'

// FRA-060 et FRA-061 (BOI-BNC-BASE-40-60-30, § 180 et 190) : les cas chiffrés à la main.
const depense = (poste: string, montant: number) => ({ poste, nature: 'depense' as const, montant })
const declaration = (annee: number, depenses: DeclarationDuMobilier['depenses']): DeclarationDuMobilier => ({ annee, depenses })

describe('le mobilier sous le seuil des 500 € (FRA-060, FRA-061)', () => {
  it('la limite est celle du § 190 : 500 € HT', () => {
    expect(LIMITE_DES_ACQUISITIONS_DE_MOBILIER_CENTIMES).toBe(50_000)
  })

  it('un poste « Petit outillage » de 500 € pile n’est pas examiné (« n’excède pas cette limite ») ; 500,01 € l’est', () => {
    expect(petitOutillageAExaminer(declaration(2026, [depense('Petit outillage', 500)]))).toBeNull()
    expect(petitOutillageAExaminer(declaration(2026, [depense('Petit outillage', 500.01)]))).toEqual({ annee: 2026, centimes: 50_001 })
  })

  it('les lignes du poste s’additionnent en centimes, les autres postes et les recettes non : 189,90 + 229,00 + 99,99 = 518,89 €', () => {
    const d = declaration(2026, [
      depense('Petit outillage', 189.9), depense('Petit outillage', 229), depense('Petit outillage', 99.99),
      depense('Fournitures de bureau', 900), { poste: 'Petit outillage', nature: 'recette', montant: 1_000 },
    ])
    expect(petitOutillageAExaminer(d)).toEqual({ annee: 2026, centimes: 51_889 })
  })

  it('le poste se reconnaît par sa clé (casse, accents, espaces), comme la 2035', () => {
    expect(petitOutillageAExaminer(declaration(2025, [depense(' petit  OUTILLAGE ', 650)]))).toEqual({ annee: 2025, centimes: 65_000 })
  })

  it('un avoir négatif fait baisser le poste : 620 − 150 = 470 €, non examiné', () => {
    expect(petitOutillageAExaminer(declaration(2026, [depense('Petit outillage', 620), depense('Petit outillage', -150)]))).toBeNull()
  })

  it('un montant illisible tait le module, jamais un examen sur un total faux', () => {
    expect(petitOutillageAExaminer(declaration(2026, [depense('Petit outillage', 900), depense('Petit outillage', Number.NaN)]))).toBeNull()
  })

  it('les exercices à examiner gardent l’ordre reçu ; la phrase nomme chaque montant et la règle, en vouvoyant personne', () => {
    const liste = exercicesDuMobilierAExaminer([
      declaration(2025, [depense('Petit outillage', 1_234.5)]),
      declaration(2026, [depense('Petit outillage', 300)]),
      declaration(2027, [depense('Petit outillage', 501)]),
    ], null)
    expect(liste).toEqual([{ annee: 2025, centimes: 123_450 }, { annee: 2027, centimes: 50_100 }])
    const phrase = phraseDuMobilierSousLeSeuil(liste)!
    expect(phrase.replace(/\s/g, ' ')).toContain('Le poste « Petit outillage » compte 1 234,50 € en 2025, 501,00 € en 2027.')
    expect(phrase).toContain('ni l’équipement initial en mobilier ni son renouvellement complet n’en relèvent')
    expect(phrase).toContain('n’excède pas 500 € HT (BOI-BNC-BASE-40-60-30, § 180 et 190)')
    expect(phrase).not.toMatch(/\btu\b|\bton\b|\bta\b/)
  })

  it('rien à examiner : aucune phrase', () => {
    expect(phraseDuMobilierSousLeSeuil([])).toBeUndefined()
    expect(exercicesDuMobilierAExaminer([declaration(2026, [])], null)).toEqual([])
  })

  it('le début d’activité connu : l’exercice du début et le suivant seulement (RELU55-Q2 (A))', () => {
    const trois = [2025, 2026, 2027].map((a) => declaration(a, [depense('Petit outillage', 800)]))
    expect(exercicesDuMobilierAExaminer(trois, '2025-09-14').map((x) => x.annee)).toEqual([2025, 2026])
    expect(exercicesDuMobilierAExaminer(trois, '2019-03-01')).toEqual([])
    expect(exercicesDuMobilierAExaminer(trois, null).map((x) => x.annee)).toEqual([2025, 2026, 2027])
    // RELU55Q2-Q1 (A), 08/12/2026 : chaque année tant que la date manque — une date illisible ne vaut pas mieux qu'une absente.
    expect(exercicesDuMobilierAExaminer(trois, '2025').map((x) => x.annee)).toEqual([2025, 2026, 2027])
  })
})
