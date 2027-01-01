import { describe, expect, it } from 'vitest'
import type { BienAmortissable } from './amortissements'
import { dotationDeLExerciceAvecSortie } from './sortieDImmobilisation'
import {
  baseAdmise,
  fractionDesKilometres,
  moisDeDisposition,
  montantDesLoyers,
  partAnnuelleDuLoyer,
  partDuLoyerDeLAnnee,
  partsDeLaDotation,
  partsDesFrais,
  partsDuLoyer,
  plafondDuVehicule,
  refusDeLaFraction,
  type CaracteristiquesDuVehicule,
  type FractionProfessionnelle,
} from './plafondDuVehicule'

// Le plafond et les parts d'un véhicule de tourisme (conception 65). Les exemples chiffrés du BOFiP sont retrouvés AU CENTIME
// quand le BOFiP compte au centime (BOI-BNC-BASE-30-20, § 90), à l'euro le plus proche quand il arrondit à l'euro
// (BOI-BIC-AMT-20-40-50, § 150, § 160, § 300) ; le seul écart, celui de § 310 (6 525,00 contre 6 524), vient de l'arrondi
// intermédiaire du BOFiP, et le test le dit.

const vp = (e: Partial<CaracteristiquesDuVehicule>): CaracteristiquesDuVehicule => ({
  genre: 'voiture_particuliere',
  norme: 'wltp',
  co2: 120,
  premiereMiseEnCirculation: '2024-03-01',
  dateAcquisition: '2024-03-01',
  ...e,
})

const plafondEnEuros = (e: Partial<CaracteristiquesDuVehicule>): number | string => {
  const p = plafondDuVehicule(vp(e))
  return p.sorte === 'plafond' ? p.centimes / 100 : p.sorte
}

const bien = (e: Partial<BienAmortissable>): BienAmortissable => ({
  valeur: 26000,
  duree_annees: 4,
  date_acquisition: '2024-03-01',
  date_mise_en_service: null,
  cumul_repris: null,
  cumul_repris_au: null,
  ...e,
})

const TOUT: FractionProfessionnelle = { numerateur: 1, denominateur: 1 }

function parts(b: BienAmortissable, plafond: number | null, annee: number, partPro: FractionProfessionnelle = TOUT, sortieLe: string | null = null) {
  const r = partsDeLaDotation(b, plafond, annee, partPro, sortieLe)
  if ('refus' in r) throw new Error(r.refus)
  return r
}

describe('le plafond selon le CO2 et la date d’acquisition', () => {
  it('le nouveau dispositif (WLTP), première immatriculation depuis le 1er mars 2020 : 20 g, 50 g, puis 165 g ou 160 g', () => {
    expect(plafondEnEuros({ co2: 0 })).toBe(30000)
    expect(plafondEnEuros({ co2: 19 })).toBe(30000)
    expect(plafondEnEuros({ co2: 20 })).toBe(20300)
    expect(plafondEnEuros({ co2: 49 })).toBe(20300)
    expect(plafondEnEuros({ co2: 50 })).toBe(18300)
    expect(plafondEnEuros({ co2: 160 })).toBe(18300)
    expect(plafondEnEuros({ co2: 161 })).toBe(9900)
    // Acquis avant le 1er janvier 2021 : le seuil de 165 g.
    expect(plafondEnEuros({ co2: 165, premiereMiseEnCirculation: '2020-03-01', dateAcquisition: '2020-12-31' })).toBe(18300)
    expect(plafondEnEuros({ co2: 166, premiereMiseEnCirculation: '2020-03-01', dateAcquisition: '2020-12-31' })).toBe(9900)
    expect(plafondEnEuros({ co2: 161, premiereMiseEnCirculation: '2020-06-15', dateAcquisition: '2021-01-01' })).toBe(9900)
  })

  it('l’ancienne norme : 20 g, 60 g, puis le seuil de l’année d’acquisition (155, 150, 140, 135, 130)', () => {
    const ancienne = (co2: number, dateAcquisition: string) =>
      plafondEnEuros({ norme: 'nedc', co2, premiereMiseEnCirculation: '2016-05-10', dateAcquisition })
    expect(ancienne(19, '2017-06-01')).toBe(30000)
    expect(ancienne(20, '2017-06-01')).toBe(20300)
    expect(ancienne(59, '2017-06-01')).toBe(20300)
    expect(ancienne(60, '2017-06-01')).toBe(18300)
    for (const [annee, seuil] of [[2017, 155], [2018, 150], [2019, 140], [2020, 135], [2021, 130], [2026, 130]] as const) {
      expect(ancienne(seuil, `${annee}-07-01`), `${annee}, ${seuil} g`).toBe(18300)
      expect(ancienne(seuil + 1, `${annee}-07-01`), `${annee}, ${seuil + 1} g`).toBe(9900)
    }
  })

  it('hors du plafond : un utilitaire, un taxi, une ambulance, une auto-école (BOI-BIC-AMT-20-40-50, § 20 et § 50)', () => {
    expect(plafondDuVehicule(vp({ genre: 'hors_du_plafond', co2: null, norme: null })).sorte).toBe('sans_plafond')
  })

  it('refuse ce qu’il ne sait pas, jamais un défaut', () => {
    expect(plafondEnEuros({ co2: null })).toBe('refus')
    expect(plafondEnEuros({ norme: null })).toBe('refus')
    expect(plafondEnEuros({ co2: 120.5 })).toBe('refus')
    expect(plafondEnEuros({ co2: -1 })).toBe('refus')
    expect(plafondEnEuros({ premiereMiseEnCirculation: null })).toBe('refus')
    // La norme contredit la date de première immatriculation, dans les deux sens.
    expect(plafondEnEuros({ norme: 'nedc' })).toBe('refus')
    expect(plafondEnEuros({ premiereMiseEnCirculation: '2020-02-29', dateAcquisition: '2020-04-01' })).toBe('refus')
    expect(plafondEnEuros({ norme: 'nedc', premiereMiseEnCirculation: '2020-02-29', dateAcquisition: '2020-04-01' })).toBe(18300)
    // Hors des tableaux : acquis avant 2017, mis en circulation avant le 2 juin 2004.
    expect(plafondEnEuros({ norme: 'nedc', premiereMiseEnCirculation: '2015-01-01', dateAcquisition: '2016-12-31' })).toBe('refus')
    expect(plafondEnEuros({ norme: 'nedc', premiereMiseEnCirculation: '2004-06-01', dateAcquisition: '2018-01-01' })).toBe('refus')
    expect(plafondEnEuros({ norme: 'nedc', premiereMiseEnCirculation: '2004-06-02', dateAcquisition: '2018-01-01' })).toBe(18300)
  })
})

describe('la dotation partagée : hors du plafond, puis la part personnelle', () => {
  it('BOI-BIC-AMT-20-40-50, § 150 : 25 000 €, plafond 18 300 €, cinq ans depuis le 1er janvier — 1 340 € par an', () => {
    const b = bien({ valeur: 25000, duree_annees: 5, date_acquisition: '2021-01-01' })
    for (let annee = 2021; annee <= 2025; annee++) {
      expect(parts(b, 1830000, annee)).toEqual({ dotation: 500000, horsPlafond: 134000, partPersonnelle: 0, deductible: 366000 })
    }
    expect(parts(b, 1830000, 2026)).toEqual({ dotation: 0, horsPlafond: 0, partPersonnelle: 0, deductible: 0 })
  })

  it('§ 160, véhicule 1 : 26 000 € au 1er mars, plafond 18 300 € — le tableau du BOFiP, arrondi à l’euro', () => {
    const b = bien({ valeur: 26000, duree_annees: 4, date_acquisition: '2022-03-01' })
    const lignes = [2022, 2023, 2024, 2025, 2026].map((a) => parts(b, 1830000, a))
    // BOFiP : dotations 5 417, 6 500, 6 500, 6 500, 1 083 ; limite 3 813, 4 575, 4 575, 4 575, 762 ; réintégration 1 604,
    // 1 925, 1 925, 1 925, 321.
    expect(lignes.map((l) => l.dotation)).toEqual([541667, 650000, 650000, 650000, 108333])
    expect(lignes.map((l) => l.deductible)).toEqual([381250, 457500, 457500, 457500, 76250])
    expect(lignes.map((l) => l.horsPlafond)).toEqual([160417, 192500, 192500, 192500, 32083])
    expect(lignes.map((l) => Math.round(l.horsPlafond / 100))).toEqual([1604, 1925, 1925, 1925, 321])
    expect(lignes.reduce((s, l) => s + l.horsPlafond, 0)).toBe(2600000 - 1830000)
  })

  it('§ 160, véhicule 2 : 35 000 € à 210 g, plafond 9 900 € — le tableau du BOFiP, arrondi à l’euro', () => {
    const b = bien({ valeur: 35000, duree_annees: 4, date_acquisition: '2022-03-01' })
    const lignes = [2022, 2023, 2024, 2025, 2026].map((a) => parts(b, 990000, a))
    // BOFiP : limite 2 063, 2 475, 2 475, 2 475, 412 ; réintégration 5 229, 6 275, 6 275, 6 275, 1 046.
    expect(lignes.map((l) => l.deductible)).toEqual([206250, 247500, 247500, 247500, 41250])
    expect(lignes.map((l) => Math.round(l.horsPlafond / 100))).toEqual([5229, 6275, 6275, 6275, 1046])
    expect(lignes.reduce((s, l) => s + l.horsPlafond, 0)).toBe(3500000 - 990000)
  })

  it('BOI-BNC-BASE-30-20, § 90 : 30 000 €, plafond 9 900 €, cédé le 1er juin N+3 — 110,00, 1 980,00, 1 980,00, 825,00', () => {
    // Le BOFiP compte 20 jours en décembre N pour un véhicule acquis le 10 : le moteur compte le jour de mise en service, et la
    // mise en service au 11 redonne les 20 jours du BOFiP (conception 65, H7).
    const b = bien({ valeur: 30000, duree_annees: 5, date_acquisition: '2022-12-10', date_mise_en_service: '2022-12-11' })
    const lignes = [parts(b, 990000, 2022), parts(b, 990000, 2023), parts(b, 990000, 2024), parts(b, 990000, 2025, TOUT, '2025-06-01')]
    expect(lignes.map((l) => l.deductible)).toEqual([11000, 198000, 198000, 82500])
    expect(lignes.reduce((s, l) => s + l.deductible, 0)).toBe(489500)
    expect(lignes.reduce((s, l) => s + l.dotation, 0)).toBe(1483333)
    // Un bien sorti l'année d'avant n'a plus de dotation ; sorti le 1er janvier, une dotation nulle.
    expect(partsDeLaDotation(b, 990000, 2026, TOUT, '2025-06-01')).toHaveProperty('refus')
    expect(parts(b, 990000, 2025, TOUT, '2025-01-01').dotation).toBe(0)
    expect(parts(b, 990000, 2025, TOUT, '2026-03-01')).toEqual(parts(b, 990000, 2025))
  })

  it('la part professionnelle s’applique ensuite, sur la fraction admise, la moitié vers le personnel', () => {
    const b = bien({ valeur: 25000, duree_annees: 5, date_acquisition: '2021-01-01' })
    expect(parts(b, 1830000, 2021, { numerateur: 12000, denominateur: 20000 }))
      .toEqual({ dotation: 500000, horsPlafond: 134000, partPersonnelle: 146400, deductible: 219600 })
    // L'ordre ne change pas ce qui reste déduit : dotation × part × plafond / prix, au centime près.
    const r = parts(b, 1830000, 2021, { numerateur: 7, denominateur: 9 })
    expect(Math.abs(r.deductible - (500000 * 7 * 1830000) / (9 * 2500000))).toBeLessThanOrEqual(1)
    expect(r.horsPlafond + r.partPersonnelle + r.deductible).toBe(r.dotation)
  })

  it('le demi-centime de la part admise va au non déductible', () => {
    // Neuf jours en 2023 : un cumul de 162,50 €, dont 162,50 × 18 300 / 26 000 = 114,375 € admis.
    const b = bien({ valeur: 26000, duree_annees: 4, date_acquisition: '2023-12-22' })
    expect(parts(b, 1830000, 2023)).toEqual({ dotation: 16250, horsPlafond: 4813, partPersonnelle: 0, deductible: 11437 })
  })

  it('sans plafond, ou un prix sous le plafond : rien hors du plafond', () => {
    const b = bien({ valeur: 15000, duree_annees: 5, date_acquisition: '2021-01-01' })
    expect(parts(b, 1830000, 2021).horsPlafond).toBe(0)
    expect(parts(bien({}), null, 2023).horsPlafond).toBe(0)
  })

  it('refuse une part ou un plafond illisibles', () => {
    expect(partsDeLaDotation(bien({}), 0, 2023, TOUT, null)).toHaveProperty('refus')
    expect(partsDeLaDotation(bien({}), 1830000, 2023, { numerateur: 0, denominateur: 10 }, null)).toHaveProperty('refus')
    expect(partsDeLaDotation(bien({}), 1830000, 2023, TOUT, '2023-13-01x')).toHaveProperty('refus')
  })
})

describe('la base admise, que la sortie attend (conception 63)', () => {
  it('le plafond quand le prix le passe ; nulle sinon', () => {
    const p = plafondDuVehicule(vp({ co2: 120 }))
    expect(baseAdmise(2600000, p)).toBe(1830000)
    expect(baseAdmise(1830000, p)).toBeNull()
    expect(baseAdmise(2600000, plafondDuVehicule(vp({ genre: 'hors_du_plafond' })))).toBeNull()
    expect(baseAdmise(2600000, plafondDuVehicule(vp({ co2: null })))).toBeNull()
  })
})

describe('le loyer d’un véhicule loué (CGI art. 39, 4, 2°)', () => {
  it('§ 300, exemple 1 : 2 340 € par an, 1 365 € pour une location prise le 1er juin', () => {
    const annuelle = partAnnuelleDuLoyer({
      annuiteDuBailleurCentimes: 500000, prixTtcCentimes: 3000000, plafondCentimes: 1830000, tva: { numerateur: 20, denominateur: 100 },
    })
    expect(annuelle).toBe(234000)
    expect(moisDeDisposition('2024-06-01', null, 2024)).toBe(7)
    expect(partDuLoyerDeLAnnee(234000, 7)).toBe(136500)
  })

  it('§ 310, exemple 2 : 6 525,00 € — le BOFiP arrondit à l’euro en chemin (5 437 puis 6 524), le module une fois', () => {
    const annuelle = partAnnuelleDuLoyer({
      annuiteDuBailleurCentimes: 750000, prixTtcCentimes: 3600000, plafondCentimes: 990000, tva: { numerateur: 20, denominateur: 100 },
    })
    expect(annuelle).toBe(652500)
    expect(moisDeDisposition('2024-03-01', null, 2024)).toBe(10)
    expect(partDuLoyerDeLAnnee(652500, 10)).toBe(543750)
  })

  it('les mois de disposition : un mois commencé compte pour un mois (BOI-BNC-BASE-40-60-40-20, § 210)', () => {
    expect(moisDeDisposition('2024-06-30', '2024-07-01', 2024)).toBe(2)
    expect(moisDeDisposition('2023-02-01', null, 2024)).toBe(12)
    expect(moisDeDisposition('2023-02-01', '2024-01-15', 2024)).toBe(1)
    expect(moisDeDisposition('2023-02-01', '2023-12-31', 2024)).toBe(0)
    expect(moisDeDisposition('2025-01-01', null, 2024)).toBe(0)
    expect(moisDeDisposition('2024-05-01', '2024-04-01', 2024)).toHaveProperty('refus')
    expect(partDuLoyerDeLAnnee(234000, 13)).toHaveProperty('refus')
  })

  it('un prix sous le plafond : rien ; la moitié d’un centime va au non déductible', () => {
    expect(partAnnuelleDuLoyer({
      annuiteDuBailleurCentimes: 500000, prixTtcCentimes: 1500000, plafondCentimes: 1830000, tva: { numerateur: 20, denominateur: 100 },
    })).toBe(0)
    expect(partDuLoyerDeLAnnee(6, 1)).toBe(1)
  })

  it('les loyers de l’année : la part hors du plafond entière, puis la part professionnelle sur le reste', () => {
    expect(partsDuLoyer(900000, 136500, { numerateur: 3, denominateur: 4 }))
      .toEqual({ horsPlafond: 136500, partPersonnelle: 190875, deductible: 572625 })
    expect(partsDuLoyer(100000, 136500, TOUT)).toHaveProperty('refus')
  })

  it('VEHLOC2-Q1 (B) : les loyers se tiennent au montant que leurs pièces retiennent en charge — TTC pour une voiture particulière', () => {
    // CGI, ann. II, art. 206, IV-2-6° et 10° : la TVA de la location d'une voiture particulière ne se déduit pas ; hors du plafond,
    // hors taxe ou TTC selon que le dossier déduit la TVA de ces loyers, ce que la base ne sait pas : le libellé le dit.
    expect(montantDesLoyers('voiture_particuliere')).toBe('ttc')
    expect(montantDesLoyers('hors_du_plafond')).toBe('selon_la_deduction')
    // Le calcul ne convertit rien : les mêmes loyers donnent les mêmes parts, quel que soit le montant qu'ils tiennent.
    expect(partsDuLoyer(600000, 0, { numerateur: 70, denominateur: 100 })).toEqual({ horsPlafond: 0, partPersonnelle: 180000, deductible: 420000 })
  })
})

describe('les frais réels et la fraction', () => {
  it('la part déductible arrondie vers le bas, la part personnelle prend le demi-centime', () => {
    expect(partsDesFrais(101, { numerateur: 1, denominateur: 2 })).toEqual({ deductible: 50, partPersonnelle: 51 })
    expect(partsDesFrais(100001, { numerateur: 1, denominateur: 3 })).toEqual({ deductible: 33334, partPersonnelle: 66667 })
    expect(partsDesFrais(100000, TOUT)).toEqual({ deductible: 100000, partPersonnelle: 0 })
  })

  it('une fraction se dit en entiers, plus que rien et au plus le tout', () => {
    expect(fractionDesKilometres(12000, 20000)).toEqual({ numerateur: 12000, denominateur: 20000 })
    expect(fractionDesKilometres(0, 20000)).toHaveProperty('refus')
    expect(fractionDesKilometres(21000, 20000)).toHaveProperty('refus')
    expect(refusDeLaFraction({ numerateur: 1, denominateur: 1_000_001 })).not.toBeNull()
    expect(refusDeLaFraction({ numerateur: 0.5, denominateur: 1 })).not.toBeNull()
    expect(refusDeLaFraction({ numerateur: 1_000_000, denominateur: 1_000_000 })).toBeNull()
  })
})

describe('Filet du 01/01/2027 — les bornes du véhicule de tourisme (CGI art. 39, 4 ; BOI-BNC-BASE-40-60-40-20, § 210)', () => {
  it('une location qui finit une année suivante : les mois de chaque année, un mois commencé comptant pour un mois', () => {
    // Une LLD du 1er septembre 2025 au 31 août 2027 : 4 mois en 2025 (septembre à décembre), 12 en 2026, 8 en 2027.
    expect(moisDeDisposition('2025-09-01', '2027-08-31', 2025)).toBe(4)
    expect(moisDeDisposition('2025-09-01', '2027-08-31', 2026)).toBe(12)
    expect(moisDeDisposition('2025-09-01', '2027-08-31', 2027)).toBe(8)
    // Prise le 15 mars 2026, rendue le 28 février 2027 : mars à décembre 2026, 10 mois.
    expect(moisDeDisposition('2026-03-15', '2027-02-28', 2026)).toBe(10)
    // § 300 : 2 340 € par an, 12 mois en 2026 → 2 340,00 € ; 4 mois en 2025 → 2 340 × 4 / 12 = 780,00 €.
    expect(partDuLoyerDeLAnnee(234000, 12)).toBe(234000)
    expect(partDuLoyerDeLAnnee(234000, 4)).toBe(78000)
  })

  it('une sortie au 31 décembre n’amortit que jusqu’à la veille (BOI-BNC-BASE-30-20, § 90), comme le moteur', () => {
    // 25 000 € sur 5 ans depuis le 1er janvier 2021, cédé le 31/12/2025 : en 30/360, le 31 ramené au 30, la veille au rang 1 799.
    // Cumul de fin : 2 500 000 × 1 799 / 1 800 = 2 498 611,1 → 2 498 611 c ; au 31/12/2024, 2 000 000 c ; dotation 498 611 c.
    // Admis (plafond 18 300 €) : 2 498 611 × 18 300 / 25 000 = 1 828 983,25 → 1 828 983 ; 2 000 000 × 0,732 = 1 464 000.
    // Déductible 1 828 983 − 1 464 000 = 364 983 ; hors du plafond (2 498 611 − 1 828 983) − (2 000 000 − 1 464 000) = 133 628.
    const b = bien({ valeur: 25000, duree_annees: 5, date_acquisition: '2021-01-01' })
    const p = parts(b, 1830000, 2025, TOUT, '2025-12-31')
    expect(p).toEqual({ dotation: 498611, horsPlafond: 133628, partPersonnelle: 0, deductible: 364983 })
    expect(p.dotation).toBe(Math.round(dotationDeLExerciceAvecSortie(b, 2025, '2025-12-31') * 100))
  })

  it('un véhicule acquis le 1er janvier 2017 est dans le texte : le seuil de 155 g de l’année 2017 (CGI art. 39, 4, 1°, b)', () => {
    expect(plafondEnEuros({ norme: 'nedc', co2: 120, premiereMiseEnCirculation: '2016-05-10', dateAcquisition: '2017-01-01' })).toBe(18300)
    expect(plafondEnEuros({ norme: 'nedc', co2: 156, premiereMiseEnCirculation: '2016-05-10', dateAcquisition: '2017-01-01' })).toBe(9900)
  })
})
