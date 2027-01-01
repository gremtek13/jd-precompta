import { describe, expect, it } from 'vitest'
import { planAmortissement, type BienAmortissable } from './amortissements'
import {
  cinqAnsDActivite, cumulAvecSortieCentimes, dotationDeLExerciceAvecSortie, planAmortissementAvecSortie, deuxAnsApres, ENTIER, plusEtMoinsValuesDeLExercice, propositionDe151Septies, refusDeLaSortie, sortieDUnBien,
  type SortieAJuger, type SortieDUnBien,
} from './sortieDImmobilisation'

const bien = (o: Partial<BienAmortissable> = {}): BienAmortissable => ({
  valeur: 10_000, duree_annees: 5, date_acquisition: '2020-01-01', date_mise_en_service: null, cumul_repris: null, cumul_repris_au: null, ...o,
})

const sortie = (o: Partial<SortieAJuger> = {}): SortieAJuger => ({
  bien: bien(), nature: 'cession', date: '2023-01-01', prixCentimes: 900_000, quotePart: ENTIER, baseDeductibleCentimes: null,
  anneesSousBareme: [], deduitsDuCumulReprisCentimes: null, ...o,
})

const juge = (o: Partial<SortieAJuger> = {}): SortieDUnBien => {
  const j = sortieDUnBien(sortie(o))
  if (j.refus !== null) throw new Error(j.refus)
  return j.sortie
}

// L'EXEMPLE DU BOFiP, BOI-BNC-BASE-30-20, § 90 (version du 02/11/2016) : un véhicule acquis 30 000 € le 10 décembre N, revendu 18 000 € le
// 1er juin N+3, durée d'utilisation cinq ans, base amortissable fiscalement limitée à 9 900 €. Amortissements effectivement déduits : 110 +
// 1 980 + 1 980 + 825 = 4 895 € ; amortissements à retenir : 333,33 + 6 000 + 6 000 + 2 500 = 14 833,33 € ; valeur comptable 15 166,67 € ;
// plus-value 2 833,33 €. Le BOFiP compte vingt jours en décembre N : la convention de l'application compte le jour de mise en service
// (`amortissementCumuleCentimes`), la mise en service est donc posée au 11 décembre pour retrouver ses vingt jours. Il compte cinq mois en
// N+3 pour une cession au 1er juin : le jour de sortie n'est pas amorti (H1).
const VEHICULE_DU_BOFIP = bien({ valeur: 30_000, duree_annees: 5, date_acquisition: '2020-12-10', date_mise_en_service: '2020-12-11' })

describe('la sortie d’un bien — l’exemple du BOFiP (BOI-BNC-BASE-30-20, § 90 et § 100)', () => {
  it('§ 90 : les amortissements sans limitation, la valeur comptable, la plus-value, les déduits', () => {
    const s = juge({ bien: VEHICULE_DU_BOFIP, date: '2023-06-01', prixCentimes: 1_800_000, baseDeductibleCentimes: 990_000 })
    expect(s.amortissementsPratiques).toBe(1_483_333)
    expect(s.dotationDeLAnnee).toBe(250_000)
    expect(s.valeurNette).toBe(1_516_667)
    expect(s.resultat).toBe(283_333)
    expect(s.amortissementsDeduits).toBe(489_500)
    // Détenu plus de deux ans : à court terme à hauteur des 4 895 € déduits, soit toute la plus-value.
    expect(s.detenuDepuisDeuxAnsAuMoins).toBe(true)
    expect([s.courtTerme, s.longTerme]).toEqual([283_333, 0])
  })

  it('§ 100 : un usage professionnel des deux tiers — 1 888,89 € (le BOFiP imprime 1 888,88, tronqué)', () => {
    const s = juge({
      bien: VEHICULE_DU_BOFIP, date: '2023-06-01', prixCentimes: 1_800_000, baseDeductibleCentimes: 990_000,
      quotePart: { numerateur: 2, denominateur: 3 },
    })
    expect(s.resultatDuBien).toBe(283_333)
    expect(s.resultat).toBe(188_889)
    // 7 333 + 132 000 + 132 000 + 55 000 : chaque dotation × 9 900 / 30 000 × 2/3, au centime.
    expect(s.amortissementsDeduits).toBe(326_333)
    expect(s.courtTerme).toBe(188_889)
  })

  it('§ 110 : une moins-value suit les mêmes règles, à court terme', () => {
    const s = juge({ bien: VEHICULE_DU_BOFIP, date: '2023-06-01', prixCentimes: 1_000_000, baseDeductibleCentimes: 990_000 })
    expect(s.resultat).toBe(1_000_000 - 1_516_667)
    expect([s.courtTerme, s.longTerme]).toEqual([-516_667, 0])
  })
})

describe('court et long terme (CGI art. 39 duodecies ; BOI-BNC-BASE-30-30-10, § 20 à 70)', () => {
  it('détenu deux ans au moins : court terme à hauteur des amortissements déduits, long terme au-delà', () => {
    // 10 000 € sur cinq ans depuis le 01/01/2020, sortie le 01/01/2023 : 6 000 € amortis, valeur nette 4 000 €.
    const s = juge({ prixCentimes: 1_200_000 })
    expect([s.amortissementsPratiques, s.valeurNette, s.resultat]).toEqual([600_000, 400_000, 800_000])
    expect([s.courtTerme, s.longTerme]).toEqual([600_000, 200_000])
  })

  it('acquis depuis moins de deux ans : toute la plus-value à court terme ; deux ans de date à date', () => {
    const b = bien({ date_acquisition: '2022-03-15' })
    expect(juge({ bien: b, date: '2024-03-14', prixCentimes: 1_000_000 }).detenuDepuisDeuxAnsAuMoins).toBe(false)
    // Revendu plus cher qu'acheté : la plus-value dépasse les amortissements, et reste pourtant entière à court terme.
    const avant = juge({ bien: b, date: '2024-03-14', prixCentimes: 1_500_000 })
    expect(avant.resultat).toBeGreaterThan(avant.amortissementsPratiques)
    expect([avant.courtTerme, avant.longTerme]).toEqual([avant.resultat, 0])
    expect(juge({ bien: b, date: '2024-03-15', prixCentimes: 1_000_000 }).detenuDepuisDeuxAnsAuMoins).toBe(true)
    expect(deuxAnsApres('2024-02-29')).toBe('2026-03-01')
    expect(deuxAnsApres('2023-02-28')).toBe('2025-02-28')
  })

  it('la mise au rebut sans rien : une moins-value égale à la valeur nette, à court terme', () => {
    const s = juge({ nature: 'mise_au_rebut', prixCentimes: 0 })
    expect([s.courtTerme, s.longTerme]).toEqual([-400_000, 0])
  })

  it('l’année de sortie s’amortit jusqu’à la veille ; une sortie au 1er janvier n’a pas de dotation, un 31 décembre en a 359 jours', () => {
    expect(juge({ date: '2023-01-01' }).dotationDeLAnnee).toBe(0)
    // 10 000 € × 359 / 1 800 = 1 994,44 €.
    expect(juge({ date: '2023-12-31' }).dotationDeLAnnee).toBe(199_444)
    expect(juge({ date: '2024-01-01' }).dotationDeLAnnee).toBe(0)
  })

  it('un bien entièrement amorti : la valeur nette est nulle, le prix est la plus-value', () => {
    const s = juge({ date: '2026-06-01', prixCentimes: 150_000 })
    expect([s.valeurNette, s.courtTerme, s.longTerme]).toEqual([0, 150_000, 0])
  })
})

describe('le barème kilométrique et le cumul repris', () => {
  it('une année sous le barème : l’amortissement y est réputé déduit en entier (H3)', () => {
    const b = bien({ valeur: 30_000, date_acquisition: '2020-01-01' })
    const sans = juge({ bien: b, date: '2023-01-01', prixCentimes: 2_500_000, baseDeductibleCentimes: 1_800_000 })
    const avec = juge({ bien: b, date: '2023-01-01', prixCentimes: 2_500_000, baseDeductibleCentimes: 1_800_000, anneesSousBareme: [2021, 2022] })
    // Sans barème : 3 × 6 000 × 18 / 30 = 10 800 € déduits ; avec, 3 600 + 6 000 + 6 000.
    expect(sans.amortissementsDeduits).toBe(1_080_000)
    expect(avec.amortissementsDeduits).toBe(1_560_000)
    expect(sans.resultat).toBe(1_300_000)
    expect([sans.courtTerme, sans.longTerme]).toEqual([1_080_000, 220_000])
    expect([avec.courtTerme, avec.longTerme]).toEqual([1_300_000, 0])
  })

  it('un cumul repris sans limitation : il compte pour déduit (H4) ; limité, sa part déduite se dit, sinon la sortie se refuse', () => {
    const b = bien({ valeur: 10_000, date_acquisition: '2019-01-01', cumul_repris: 3_000, cumul_repris_au: '2021-12-31' })
    const s = juge({ bien: b, date: '2023-01-01', prixCentimes: 1_050_000 })
    // 7 000 € restants sur les deux années du plan → 3 500 € en 2022, cumul 6 500 €, valeur nette 3 500 €, plus-value 7 000 €.
    expect([s.amortissementsPratiques, s.amortissementsDeduits]).toEqual([650_000, 650_000])
    expect([s.courtTerme, s.longTerme]).toEqual([650_000, 50_000])

    const limite = sortieDUnBien(sortie({ bien: b, date: '2023-01-01', prixCentimes: 1_000_000, baseDeductibleCentimes: 500_000 }))
    expect(limite.refus).toMatch(/part déduite/)
    const dite = juge({ bien: b, date: '2023-01-01', prixCentimes: 1_000_000, baseDeductibleCentimes: 500_000, deduitsDuCumulReprisCentimes: 150_000 })
    expect(dite.amortissementsDeduits).toBe(150_000 + 175_000)
    // Une moins-value n'a pas besoin des déduits : le cumul repris limité ne retient rien.
    expect(sortieDUnBien(sortie({ bien: b, date: '2023-01-01', prixCentimes: 100_000, baseDeductibleCentimes: 500_000 })).refus).toBeNull()
  })
})

describe('les refus : un doute ne se devine pas', () => {
  it('le prix manquant, selon la nature', () => {
    expect(refusDeLaSortie(sortie({ nature: 'retrait', prixCentimes: null }))).toMatch(/valeur vénale/)
    expect(refusDeLaSortie(sortie({ nature: 'cession', prixCentimes: null }))).toMatch(/prix de cession/)
    expect(refusDeLaSortie(sortie({ nature: 'mise_au_rebut', prixCentimes: null }))).toMatch(/0 si rien/)
  })
  it('les dates, la quote-part, la base, le cumul repris', () => {
    expect(refusDeLaSortie(sortie({ date: '2019-12-31' }))).toMatch(/précède l’acquisition/)
    expect(refusDeLaSortie(sortie({ quotePart: { numerateur: 4, denominateur: 3 } }))).toMatch(/quote-part/)
    expect(refusDeLaSortie(sortie({ quotePart: { numerateur: 0, denominateur: 3 } }))).toMatch(/quote-part/)
    expect(refusDeLaSortie(sortie({ baseDeductibleCentimes: 0 }))).toMatch(/base amortissable/)
    expect(refusDeLaSortie(sortie({ prixCentimes: 10.5 }))).toMatch(/centimes entiers/)
    expect(refusDeLaSortie(sortie({ deduitsDuCumulReprisCentimes: 100 }))).toMatch(/pas de cumul repris/)
    const repris = bien({ cumul_repris: 3_000, cumul_repris_au: '2021-12-31' })
    expect(refusDeLaSortie(sortie({ bien: repris, date: '2021-12-31' }))).toMatch(/avant la reprise/)
    expect(refusDeLaSortie(sortie({ bien: repris, deduitsDuCumulReprisCentimes: 300_001 }))).toMatch(/de zéro au cumul repris/)
  })
})

describe('l’exercice : la compensation, le report, le cadre II', () => {
  const ligne = (libelle: string, s: SortieDUnBien) => ({ libelle, dateAcquisition: '2020-01-01', sortie: s })
  const SANS_151_SEPTIES = { debutActivite: null, recettesDesDeuxAnnees: [null, null] as const }

  it('les courts termes se compensent : une plus-value nette en CB, une moins-value nette en CK ; le long terme à part', () => {
    const plus = juge({ prixCentimes: 1_200_000 }) // +6 000 CT, +2 000 LT
    const moins = juge({ nature: 'mise_au_rebut', prixCentimes: 0, date: '2023-03-01' }) // −VNC
    const r = plusEtMoinsValuesDeLExercice(2023, [ligne('Ordinateur', moins), ligne('Fauteuil', plus)], SANS_151_SEPTIES)
    if (r.refus !== null) throw new Error(r.refus)
    expect(r.resultat.courtTermeNet).toBe(600_000 + moins.courtTerme)
    expect(r.resultat.report2035B).toEqual({ case: 'CB', montant: 600_000 + moins.courtTerme })
    expect(r.resultat.longTermeAvantExoneration).toBe(200_000)
    expect(r.resultat.cadreII.map((l) => l.libelle)).toEqual(['Fauteuil', 'Ordinateur'])
    expect(r.resultat.cadreII[0]).toMatchObject({ valeurOrigine: 1_000_000, amortissements: 600_000, valeurResiduelle: 400_000, prix: 1_200_000 })

    const seule = plusEtMoinsValuesDeLExercice(2023, [ligne('Ordinateur', moins)], SANS_151_SEPTIES)
    expect(seule.resultat?.report2035B).toEqual({ case: 'CK', montant: -moins.courtTerme })
    expect(plusEtMoinsValuesDeLExercice(2024, [ligne('Ordinateur', moins)], SANS_151_SEPTIES).refus).toMatch(/hors de l’exercice 2024/)
  })
})

describe('l’exonération de l’article 151 septies se PROPOSE (BOI-BIC-PVMV-40-10-10-20 et -30)', () => {
  const DEBUT = '2015-04-01'
  it('§ 130 de BOI-BIC-PVMV-40-10-10-30 : 40 000 € de plus-value, 120 000 € de recettes → 1/6 exonéré, 6 666,67 € (le BOFiP, taux arrondi à 16,67 %, imprime 6 668)', () => {
    const p = propositionDe151Septies(2026, 4_000_000, 0, { debutActivite: DEBUT, recettesDesDeuxAnnees: [12_000_000, 12_000_000] })
    expect(p).toEqual({ proposee: true, totale: false, taux: { numerateur: 1, denominateur: 6 }, courtTermeExonere: 666_667, longTermeExonere: 0 })
  })
  it('totale jusqu’à 90 000 € de moyenne, rien dès 126 000 €, la moyenne sans arrondi', () => {
    const totale = propositionDe151Septies(2026, 100_000, 50_000, { debutActivite: DEBUT, recettesDesDeuxAnnees: [8_000_000, 10_000_000] })
    expect(totale).toMatchObject({ proposee: true, totale: true, courtTermeExonere: 100_000, longTermeExonere: 50_000 })
    // 90 000,005 € de moyenne : déjà partielle, au taux (126 000 − 90 000,005) / 36 000.
    const juste = propositionDe151Septies(2026, 100_000, 0, { debutActivite: DEBUT, recettesDesDeuxAnnees: [9_000_000, 9_000_001] })
    expect(juste).toMatchObject({ proposee: true, totale: false, courtTermeExonere: 100_000 })
    expect(propositionDe151Septies(2026, 100_000, 0, { debutActivite: DEBUT, recettesDesDeuxAnnees: [12_600_000, 12_600_000] }))
      .toMatchObject({ proposee: false })
  })
  it('se tait, en le disant : sans plus-value, sans début d’activité, avant cinq ans, sans recettes', () => {
    const recettes = [5_000_000, 5_000_000] as const
    expect(propositionDe151Septies(2026, -1, 0, { debutActivite: DEBUT, recettesDesDeuxAnnees: recettes })).toMatchObject({ proposee: false })
    expect(propositionDe151Septies(2026, 1, 0, { debutActivite: null, recettesDesDeuxAnnees: recettes })).toMatchObject({ motif: /début d’activité/ })
    expect(propositionDe151Septies(2026, 1, 0, { debutActivite: '2022-01-01', recettesDesDeuxAnnees: recettes })).toMatchObject({ motif: /cinq ans/ })
    expect(propositionDe151Septies(2026, 1, 0, { debutActivite: DEBUT, recettesDesDeuxAnnees: [5_000_000, null] })).toMatchObject({ motif: /recettes/ })
    expect(cinqAnsDActivite('2021-12-31', 2026)).toBe(true)
    expect(cinqAnsDActivite('2022-01-01', 2026)).toBe(false)
  })
})

// 12/12/2026 : l'onglet Immobilisations montrait le plan entier d'un bien sorti — l'annuité pleine l'année de la sortie, des
// dotations après. Le plan qu'il montre s'arrête à la veille de la sortie, la dotation de l'année étant celle de la 2035.
describe('planAmortissementAvecSortie', () => {
  it('sans sortie, le plan d’hier ; avec, les années d’avant telles quelles, l’année de sortie à la veille, rien après', () => {
    const b = bien()
    expect(planAmortissementAvecSortie(b, null)).toEqual(planAmortissement(b))
    const plan = planAmortissementAvecSortie(b, '2022-06-01')
    expect(plan.map((a) => a.annee)).toEqual([2020, 2021, 2022])
    expect(plan.slice(0, 2)).toEqual(planAmortissement(b).slice(0, 2))
    // Cinq mois de 2022 (BOI-BNC-BASE-30-20, § 90) : 10 000 / 5 × 5/12 = 833,33.
    expect(plan[2]).toEqual({ annee: 2022, dotation: 833.33, cumul: 4833.33, valeurNette: 5166.67 })
    expect(plan[2].dotation).toBe(dotationDeLExerciceAvecSortie(b, 2022, '2022-06-01'))
    expect(plan[2].cumul * 100).toBe(Number(cumulAvecSortieCentimes(b, '2022-12-31', '2022-06-01')))
  })

  it('sorti le 1er janvier : l’année de sortie à zéro ; sorti après la fin du plan : le plan entier', () => {
    const plan = planAmortissementAvecSortie(bien(), '2023-01-01')
    expect(plan.at(-1)).toEqual({ annee: 2023, dotation: 0, cumul: 6000, valeurNette: 4000 })
    expect(planAmortissementAvecSortie(bien(), '2030-03-01')).toEqual(planAmortissement(bien()))
  })

  it('un cumul repris : le plan continue de lui, et s’arrête à la veille de la sortie', () => {
    const b = bien({ cumul_repris: 4000, cumul_repris_au: '2021-12-31' })
    const plan = planAmortissementAvecSortie(b, '2023-07-01')
    expect(plan.map((a) => a.annee)).toEqual([2022, 2023])
    expect(plan[1].dotation).toBe(dotationDeLExerciceAvecSortie(b, 2023, '2023-07-01'))
    expect(plan[1].cumul + plan[1].valeurNette).toBeCloseTo(10_000, 6)
  })
})

describe('Filet du 01/01/2027 — les bornes de la sortie (CGI art. 39 duodecies ; BOI-BNC-BASE-30-30-10)', () => {
  it('les deux ans se comptent depuis l’ACQUISITION, pas depuis la mise en service', () => {
    // 10 000 € sur 5 ans, acquis le 15/03/2024, mis en service le 01/04/2024, cédé le 20/03/2026 pour 12 000 €. En 30/360, du
    // 01/04/2024 à la veille de la sortie : 270 + 360 + 79 = 709 jours ; 1 000 000 × 709 / 1 800 = 393 888,9 → 393 889 c.
    // Valeur nette 606 111 ; plus-value 593 889 ; détenu depuis le 15/03/2026 : court terme 393 889, long terme 200 000.
    const b = bien({ valeur: 10_000, duree_annees: 5, date_acquisition: '2024-03-15', date_mise_en_service: '2024-04-01' })
    const s = juge({ bien: b, date: '2026-03-20', prixCentimes: 1_200_000 })
    expect(s.detenuDepuisDeuxAnsAuMoins).toBe(true)
    expect([s.amortissementsPratiques, s.valeurNette, s.resultat, s.amortissementsDeduits]).toEqual([393_889, 606_111, 593_889, 393_889])
    expect([s.courtTerme, s.longTerme]).toEqual([393_889, 200_000])
    // La borne : le 15/03/2026 détenu deux ans, le 14 non.
    expect(juge({ bien: b, date: '2026-03-15', prixCentimes: 1_200_000 }).detenuDepuisDeuxAnsAuMoins).toBe(true)
    const avant = juge({ bien: b, date: '2026-03-14', prixCentimes: 1_200_000 })
    expect(avant.detenuDepuisDeuxAnsAuMoins).toBe(false)
    expect(avant.longTerme).toBe(0)
  })

  it('une part déduite du cumul repris ÉGALE au cumul repris se juge (« de zéro au cumul repris »)', () => {
    const b = bien({ valeur: 10_000, date_acquisition: '2019-01-01', cumul_repris: 3_000, cumul_repris_au: '2021-12-31' })
    expect(refusDeLaSortie(sortie({ bien: b, deduitsDuCumulReprisCentimes: 300_000 }))).toBeNull()
    // Aux deux tiers : 650 000 amortis, valeur nette 350 000, plus-value 700 000 × 2/3 = 466 666,7 → 466 667 ; déduits
    // 300 000 + 350 000 × 2/3 = 533 333,3 → 533 333 ; court terme min(466 667, 533 333) = 466 667, long terme 0.
    const s = juge({
      bien: b, date: '2023-01-01', prixCentimes: 1_050_000, quotePart: { numerateur: 2, denominateur: 3 }, deduitsDuCumulReprisCentimes: 300_000,
    })
    expect([s.amortissementsDeduits, s.resultat, s.courtTerme, s.longTerme]).toEqual([533_333, 466_667, 466_667, 0])
  })
})
