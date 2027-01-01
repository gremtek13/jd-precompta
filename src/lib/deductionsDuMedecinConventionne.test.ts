import { describe, expect, it } from 'vitest'
import {
  BAREME_DU_GROUPE_III,
  CATEGORIES_DU_GROUPE_III,
  deductionDuGroupeIII,
  deductionsDuMedecinConventionne,
  pourcentArrondi,
  type CategorieDuGroupeIII,
  type EntreeDesDeductions,
  type ResultatDesDeductions,
} from './deductionsDuMedecinConventionne'

// Les déductions du médecin conventionné de secteur I (conception 67). Le BOFiP (BOI-BNC-SECT-40, version du 28/08/2024) ne donne
// aucun exemple chiffré : les attendus du groupe III se confrontent au barème BOI-BAREME-000025 (version du 05/08/2015), recopié
// ICI une seconde fois, en euros et dans les mots de la page, pour qu'une faute de recopie du module ne se confirme pas
// elle-même ; les 2 % et les 3 % se recomptent à la main, en centimes. Données FICTIVES.

// [catégorie, bornes hautes des huit premières tranches en euros, montants des neuf tranches en euros]
const BAREME_LU: Record<CategorieDuGroupeIII, [number[], number[]]> = {
  // « Omnipraticiens »
  omnipraticien: [[9_100, 12_150, 15_200, 18_250, 21_300, 24_350, 27_400, 30_450], [770, 920, 1_220, 1_530, 1_830, 2_140, 2_440, 2_750, 3_050]],
  // « Spécialistes médicaux »
  specialiste_medical: [[9_100, 12_150, 16_750, 19_800, 22_850, 25_900, 28_950, 32_000], [770, 920, 1_220, 1_530, 1_830, 2_140, 2_440, 2_750, 3_050]],
  // « Chirurgiens et spécialistes médicaux » (sic)
  chirurgien: [[9_100, 15_200, 18_250, 22_850, 27_400, 30_450, 33_500, 36_550], [770, 920, 1_220, 1_530, 1_830, 2_140, 2_440, 2_750, 3_050]],
  // « Electro-radiologistes qualifiés »
  electroradiologiste_qualifie: [[15_200, 24_350, 33_500, 41_150, 48_750, 51_800, 57_900, 64_000], [770, 920, 1_220, 1_530, 1_830, 2_140, 2_440, 2_750, 3_050]],
}

const entree = (p: Partial<EntreeDesDeductions> = {}): EntreeDesDeductions => ({
  annee: 2025,
  secteur: 'secteur_1',
  regime: 'declaration_controlee',
  exercice: 'individuel',
  depot: 'deposee_dans_le_delai',
  categorie: 'omnipraticien',
  option2Pourcent: true,
  fraisCouvertsEnChargesCentimes: 0,
  recettesBrutesCentimes: 9_000_000,
  honorairesConventionnelsCentimes: 8_000_000,
  ...p,
})

const deductions = (r: ResultatDesDeductions) => {
  if (!r.ok) throw new Error(`refusé : ${r.refus.join(' ; ')}`)
  return r.deductions
}

describe('le barème du groupe III (BOI-BAREME-000025)', () => {
  it('le module porte les quatre barèmes lus, tranche par tranche', () => {
    expect(CATEGORIES_DU_GROUPE_III).toHaveLength(4)
    for (const categorie of CATEGORIES_DU_GROUPE_III) {
      const [bornes, montants] = BAREME_LU[categorie]
      expect(BAREME_DU_GROUPE_III[categorie]).toEqual([
        ...bornes.map((b, i) => ({ jusqua: b * 100, deduction: montants[i] * 100 })),
        { jusqua: null, deduction: montants[8] * 100 },
      ])
    }
  })

  it('chaque borne (« n’excédant pas », « compris entre ») appartient à la tranche qu’elle ferme ; un centime de plus, à la suivante', () => {
    for (const categorie of CATEGORIES_DU_GROUPE_III) {
      const [bornes, montants] = BAREME_LU[categorie]
      bornes.forEach((borne, i) => {
        expect(deductionDuGroupeIII(categorie, borne * 100), `${categorie} à ${borne} €`).toBe(montants[i] * 100)
        expect(deductionDuGroupeIII(categorie, borne * 100 + 1), `${categorie} à ${borne} € et un centime`).toBe(montants[i + 1] * 100)
      })
    }
  })

  it('aux deux bouts : zéro honoraire rend la première tranche, un très gros montant la dernière', () => {
    expect(deductionDuGroupeIII('omnipraticien', 0)).toBe(77_000)
    expect(deductionDuGroupeIII('electroradiologiste_qualifie', 1_000_000_000)).toBe(305_000)
  })

  it('les catégories se distinguent : 16 000 € d’honoraires', () => {
    // Omnipraticien : entre 15 200 et 18 250 € ; spécialiste médical : entre 12 150 et 16 750 € ; chirurgien : entre 15 200 et
    // 18 250 € ; électroradiologiste : entre 15 200 et 24 350 €.
    expect(deductionDuGroupeIII('omnipraticien', 1_600_000)).toBe(153_000)
    expect(deductionDuGroupeIII('specialiste_medical', 1_600_000)).toBe(122_000)
    expect(deductionDuGroupeIII('chirurgien', 1_600_000)).toBe(122_000)
    expect(deductionDuGroupeIII('electroradiologiste_qualifie', 1_600_000)).toBe(92_000)
  })
})

describe('l’arrondi des pourcentages', () => {
  it('au centime le plus proche, la moitié vers le haut', () => {
    expect(pourcentArrondi(9_000_000, 2)).toBe(180_000)
    // 2 % de 12 345 centimes = 246,9 → 247 ; 3 % de 12 345 = 370,35 → 370 ; 2 % de 25 = 0,5 → 1 ; 3 % de 50 = 1,5 → 2.
    expect(pourcentArrondi(12_345, 2)).toBe(247)
    expect(pourcentArrondi(12_345, 3)).toBe(370)
    expect(pourcentArrondi(25, 2)).toBe(1)
    expect(pourcentArrondi(50, 3)).toBe(2)
    expect(pourcentArrondi(0, 3)).toBe(0)
  })
})

describe('les trois déductions d’un médecin de secteur I en déclaration contrôlée', () => {
  it('un omnipraticien : 2 % des recettes brutes en DF, 3 % des honoraires conventionnels en DG, le barème en DH', () => {
    const d = deductions(deductionsDuMedecinConventionne(entree()))
    // 2 % de 90 000 € = 1 800 € ; 3 % de 80 000 € = 2 400 € ; 80 000 € > 30 450 € : 3 050 €.
    expect(d.df).toEqual({ retenue: true, centimes: 180_000 })
    expect(d.dg).toEqual({ retenue: true, centimes: 240_000 })
    expect(d.dh).toEqual({ retenue: true, centimes: 305_000 })
    expect(d.avertissements).toEqual([])
  })

  it('les deux assiettes sont distinctes : les 2 % ne lisent pas les honoraires conventionnels, ni les 3 % les recettes brutes', () => {
    const d = deductions(deductionsDuMedecinConventionne(entree({ recettesBrutesCentimes: 5_000_000, honorairesConventionnelsCentimes: 2_000_000 })))
    expect(d.df).toEqual({ retenue: true, centimes: 100_000 })
    expect(d.dg).toEqual({ retenue: true, centimes: 60_000 })
    // 20 000 € : entre 18 250 et 21 300 €, 1 830 €.
    expect(d.dh).toEqual({ retenue: true, centimes: 183_000 })
  })

  it('sans l’option des 2 %, DF se tait et dit pourquoi ; DG et DH restent', () => {
    const d = deductions(deductionsDuMedecinConventionne(entree({ option2Pourcent: false })))
    expect(d.df.retenue).toBe(false)
    if (!d.df.retenue) expect(d.df.raison).toMatch(/montant réel/)
    expect(d.dg.retenue).toBe(true)
    expect(d.dh.retenue).toBe(true)
  })

  it('un seul centime de frais couverts inscrit en charges vaut renoncement aux 2 % (§ 130)', () => {
    const d = deductions(deductionsDuMedecinConventionne(entree({ fraisCouvertsEnChargesCentimes: 1 })))
    expect(d.df.retenue).toBe(false)
    if (!d.df.retenue) expect(d.df.raison).toMatch(/renoncement/)
    expect(d.dg).toEqual({ retenue: true, centimes: 240_000 })
  })

  it('la 2035 pas encore déposée : tout se calcule, l’avertissement du délai se dit', () => {
    const d = deductions(deductionsDuMedecinConventionne(entree({ depot: 'pas_encore_deposee' })))
    expect(d.dh.retenue).toBe(true)
    expect(d.avertissements).toHaveLength(1)
    expect(d.avertissements[0]).toMatch(/délai légal/)
  })

  it('2026 se calcule, mais se dit à confirmer ; 2023 se calcule sans avertissement', () => {
    const d2026 = deductions(deductionsDuMedecinConventionne(entree({ annee: 2026 })))
    expect(d2026.dg.retenue).toBe(true)
    expect(d2026.avertissements.some((a) => /loi de finances pour 2026/.test(a))).toBe(true)
    expect(deductions(deductionsDuMedecinConventionne(entree({ annee: 2023 }))).avertissements).toEqual([])
  })

  it('des honoraires conventionnels sous la première tranche : le barème rend plus qu’eux, et le dit', () => {
    const d = deductions(deductionsDuMedecinConventionne(entree({ honorairesConventionnelsCentimes: 50_000 })))
    expect(d.dh).toEqual({ retenue: true, centimes: 77_000 })
    expect(d.avertissements.some((a) => /plancher/.test(a))).toBe(true)
    // À égalité, rien ne se dit.
    const egal = deductions(deductionsDuMedecinConventionne(entree({ honorairesConventionnelsCentimes: 77_000 })))
    expect(egal.avertissements).toEqual([])
  })
})

// Trois cas refaits à la main le 05/12/2026 (DEDMED), contre les pages relues le même jour : BOI-BAREME-000025 (version du
// 05/08/2015) pour DH, BOI-BNC-SECT-40 (version du 28/08/2024) § 120 pour l'assiette des 2 % (« recettes brutes », dépassements DE
// ou DP compris) et § 160 pour les 3 % (« sur la même assiette » que le groupe III : les honoraires conventionnels, que le barème
// nomme en tête de ses colonnes). Le cas de 98 500 € est celui que l'écran affichait au banc (DH = 3 050 €).
describe('trois cas de référence refaits à la main (DEDMED, 05/12/2026)', () => {
  it('un omnipraticien à 98 500 € : DF 1 970,00 €, DG 2 955,00 €, DH 3 050 € (au-delà de 30 450 €, la dernière tranche)', () => {
    const d = deductions(deductionsDuMedecinConventionne(entree({
      recettesBrutesCentimes: 9_850_000, honorairesConventionnelsCentimes: 9_850_000,
    })))
    expect(d.df).toEqual({ retenue: true, centimes: 197_000 })
    expect(d.dg).toEqual({ retenue: true, centimes: 295_500 })
    expect(d.dh).toEqual({ retenue: true, centimes: 305_000 })
  })

  it('un spécialiste médical à 16 750 € tout juste, 18 000 € de recettes brutes : DF 360,00 €, DG 502,50 €, DH 1 220 € (« compris entre 12 150 et 16 750 € »)', () => {
    const d = deductions(deductionsDuMedecinConventionne(entree({
      categorie: 'specialiste_medical', recettesBrutesCentimes: 1_800_000, honorairesConventionnelsCentimes: 1_675_000,
    })))
    expect(d.df).toEqual({ retenue: true, centimes: 36_000 })
    expect(d.dg).toEqual({ retenue: true, centimes: 50_250 })
    expect(d.dh).toEqual({ retenue: true, centimes: 122_000 })
  })

  it('un électroradiologiste qualifié à 45 000,37 €, 47 812,45 € de recettes brutes : DF 956,25 €, DG 1 350,01 €, DH 1 830 €', () => {
    // 2 % de 4 781 245 c = 95 624,9 c → 95 625 c ; 3 % de 4 500 037 c = 135 001,11 c → 135 001 c ; entre 41 150 et 48 750 € : 1 830 €.
    const d = deductions(deductionsDuMedecinConventionne(entree({
      categorie: 'electroradiologiste_qualifie', recettesBrutesCentimes: 4_781_245, honorairesConventionnelsCentimes: 4_500_037,
    })))
    expect(d.df).toEqual({ retenue: true, centimes: 95_625 })
    expect(d.dg).toEqual({ retenue: true, centimes: 135_001 })
    expect(d.dh).toEqual({ retenue: true, centimes: 183_000 })
  })
})

describe('les conditions qui écartent les trois déductions, chacune avec sa raison', () => {
  const ecartees = (p: Partial<EntreeDesDeductions>, motif: RegExp) => {
    const d = deductions(deductionsDuMedecinConventionne(entree(p)))
    for (const x of [d.df, d.dg, d.dh]) {
      expect(x.retenue).toBe(false)
      if (!x.retenue) expect(x.raison).toMatch(motif)
    }
    expect(d.avertissements).toEqual([])
  }

  it('le secteur II (§ 30)', () => ecartees({ secteur: 'secteur_2' }, /secteur II/))
  it('le médecin non conventionné', () => ecartees({ secteur: 'non_conventionne' }, /non conventionné/))
  it('le micro-BNC (§ 90 à 110)', () => ecartees({ regime: 'micro_bnc' }, /micro-BNC/))
  it('la 2035 déposée hors délai (§ 180)', () => ecartees({ depot: 'deposee_hors_delai' }, /délai légal/))
  it('l’exercice en société (§ 150, § 220)', () => ecartees({ exercice: 'societe_de_personnes' }, /associé par associé/))
  it('écartées, elles ne disent pas l’année à confirmer', () => ecartees({ annee: 2026, secteur: 'secteur_2' }, /secteur II/))
})

describe('aucun défaut silencieux : une entrée absente ou fausse refuse tout, et le dit', () => {
  const cas: [string, Partial<Record<keyof EntreeDesDeductions, unknown>>, RegExp][] = [
    ['l’année absente', { annee: undefined }, /année de l’exercice manque/],
    ['une année non entière', { annee: 2025.5 }, /année de l’exercice manque/],
    ['2022, avant les années jugées', { annee: 2022 }, /2022 n’est pas jugée/],
    ['2027, après les années jugées', { annee: 2027 }, /2027 n’est pas jugée/],
    ['le secteur absent', { secteur: undefined }, /secteur/],
    ['un secteur inconnu', { secteur: 'secteur_3' }, /secteur/],
    ['le régime absent', { regime: undefined }, /régime/],
    ['le mode d’exercice absent', { exercice: undefined }, /mode d’exercice/],
    ['le dépôt absent', { depot: undefined }, /dépôt/],
    ['la catégorie absente', { categorie: undefined }, /catégorie/],
    ['une catégorie hors barème (biologiste)', { categorie: 'biologiste' }, /catégorie/],
    ['l’option absente', { option2Pourcent: undefined }, /2 % manque/],
    ['l’option en texte', { option2Pourcent: 'oui' }, /2 % manque/],
    ['les frais couverts absents', { fraisCouvertsEnChargesCentimes: undefined }, /frais couverts/],
    ['des recettes négatives', { recettesBrutesCentimes: -1 }, /recettes brutes/],
    ['des recettes en euros décimaux', { recettesBrutesCentimes: 900.5 }, /recettes brutes/],
    ['des honoraires absents', { honorairesConventionnelsCentimes: undefined }, /honoraires conventionnels/],
    ['des honoraires non finis', { honorairesConventionnelsCentimes: Number.POSITIVE_INFINITY }, /honoraires conventionnels/],
  ]
  for (const [nom, p, motif] of cas) {
    it(nom, () => {
      const r = deductionsDuMedecinConventionne({ ...entree(), ...p } as EntreeDesDeductions)
      expect(r.ok).toBe(false)
      if (!r.ok) {
        expect(r.refus).toHaveLength(1)
        expect(r.refus[0]).toMatch(motif)
      }
    })
  }

  it('plusieurs manques se disent tous ; une entrée absente en entier aussi', () => {
    const r = deductionsDuMedecinConventionne({ ...entree(), secteur: undefined, depot: undefined } as unknown as EntreeDesDeductions)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.refus).toHaveLength(2)
    const vide = deductionsDuMedecinConventionne(undefined as unknown as EntreeDesDeductions)
    expect(vide.ok).toBe(false)
    if (!vide.ok) expect(vide.refus).toHaveLength(10)
  })
})

describe('Filet du 01/01/2027 — l’avertissement du délai de dépôt sur des déductions écartées', () => {
  // BOI-BNC-SECT-40 § 180 : l'avertissement « perdues si… » ne se dit que de déductions qu'un dépôt dans le délai garderait.
  it.each([
    ['le secteur II', { secteur: 'secteur_2' } as const, /secteur II/],
    ['le micro-BNC', { regime: 'micro_bnc' } as const, /micro-BNC/],
    ['l’exercice en société', { exercice: 'societe_de_personnes' } as const, /associé par associé/],
  ])('%s, 2035 pas encore déposée : les trois écartées, aucun avertissement', (_nom, p, motif) => {
    const d = deductions(deductionsDuMedecinConventionne(entree({ ...p, depot: 'pas_encore_deposee' })))
    for (const x of [d.df, d.dg, d.dh]) {
      expect(x.retenue).toBe(false)
      if (!x.retenue) expect(x.raison).toMatch(motif)
    }
    expect(d.avertissements).toEqual([])
  })
})
